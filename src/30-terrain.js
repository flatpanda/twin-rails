// 30-terrain.js -- priced landscaping actions on top of the map's terrain
// primitives (G.terrain): raise / lower land by tile or corner with brush
// sizes, a smoothing "hill" mode, levelling, water, surface and cliff-face
// painting, land purchase and the area bulldozer. SIM LAYER: no DOM access.
//
// NEIGHBOUR POLICY. Every tile owns its four corner heights, so two tiles
// may disagree at a shared lattice point (that is a cliff). Corners of
// different tiles that currently sit at the same height at the same lattice
// point are called WELDED.
//   sharp, tile brush:  the lowest corners of the brush area go up one step
//                       (the highest go down); only brush tiles change, so
//                       cliffs form at the brush border.
//   sharp, one corner:  that corner and the corners welded to it move one
//                       step; inside each touched tile the other corners
//                       follow only as far as a valid shape needs.
//   hill:               the same start, then everything that would end up
//                       more than one step from a moved corner is dragged
//                       along, through welds, as far as it takes: no new
//                       cliff appears and existing cliffs stay cliffs.
//   level:              brush tiles become flat at height z (sharp), or with
//                       mode 'hill' the surroundings are graded towards it.
// A valid tile shape is exactly one whose neighbouring corners differ by at
// most one step, which is the only constraint the solver enforces.
// A SHARP operation is all or nothing: if any tile it would change is not
// owned, carries something, or would leave the height range, the whole
// action fails. A HILL operation stops at such tiles instead: they stay as
// they are (a cliff forms beside them), the rest moves, and the result
// lists them in `stopped`. It only fails when nothing at all can move.
//
// WATER POLICY. Water never stands above its surroundings. Raising or
// filling floods every tile the new level reaches across open tile edges
// (the bank holds where the neighbour's ground along the shared edge is at
// least as high as the water, or where the neighbour holds water at least
// as high); lowering or draining takes the whole connected body of water at
// that level. Water that would run across more than MAX_FLOOD dry tiles is
// refused (terrain.err.spill: no hollow here). Land that is dug beside or
// under water lets it in (result.flood, free of charge), and is refused when
// the water would pour out across the land (terrain.err.breach).
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, C = G.C, STEP = C.LAND_STEP;

  /** Prices in cents. step: per corner per land step; water: per tile per 2 zu. */
  var PRICE = { step: 200, water: 300, surface: 200, edge: 150, land: 9000 };
  var MAX_BRUSH = 5, MAX_FLOOD = 256;
  // Land gets dearer as the park grows: every tile bought raises the price of
  // the next by LAND_GROW times its share of the park's starting area, so the
  // price has doubled when the park has grown by half (LAND_GROW = 2). Parks
  // that start smaller than LAND_REF tiles are measured against LAND_REF. The
  // rise is rounded to LAND_ROUND cents, so the first tiles cost the base price.
  var LAND_GROW = 2, LAND_REF = 400, LAND_ROUND = 500;
  // Construction rights cost this share of the base land price unless the scenario names a
  // price (A's scenarios ask 40-45 %, A src/02_data.js:928-1243).
  var RIGHTS_SHARE = 0.4;
  var VX = [0, 1, 1, 0], VY = [0, 0, 1, 1];        // lattice offset of corner c

  /** Inclusive tile rectangle of a square brush centred on (x, y), clamped to the map. */
  function brushRect(x, y, size) {
    size = Math.max(1, Math.min(MAX_BRUSH, size | 0 || 1));
    var x0 = x - ((size - 1) >> 1), y0 = y - ((size - 1) >> 1);
    return { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(M.W - 1, x0 + size - 1), y1: Math.min(M.H - 1, y0 + size - 1) };
  }
  // args -> rectangle: {x0, y0, x1, y1} (any corner order) or a brush {x, y, size}.
  function areaOf(a) {
    if (a.x0 !== undefined) {
      var r = {
        x0: Math.max(0, Math.min(a.x0, a.x1)), y0: Math.max(0, Math.min(a.y0, a.y1)),
        x1: Math.min(M.W - 1, Math.max(a.x0, a.x1)), y1: Math.min(M.H - 1, Math.max(a.y0, a.y1)),
      };
      return r.x0 <= r.x1 && r.y0 <= r.y1 ? r : null;
    }
    return M.inBounds(a.x, a.y) ? brushRect(a.x, a.y, a.size) : null;
  }

  // ------------------------------------------------------------------- water
  // A height field the water code reads: low(i, e) = lowest corner of edge e
  // of tile i, wet(i) = visible water level of tile i (0 = dry), bed(i) =
  // lowest corner. LIVE reads the map; planned() overlays the tile shapes
  // and water levels an action is about to set.
  var LIVE = {
    low: function (i, e) { var r = M.RISE[M.slope[i]]; return M.base[i] + Math.min(r[e], r[(e + 1) & 3]) * STEP; },
    wet: function (i) { return M.water[i] > M.base[i] ? M.water[i] : 0; },
    bed: function (i) { return M.base[i]; },
  };
  function planned(shape, wat) {
    return {
      low: function (i, e) {
        var t = shape[i];
        if (!t) return LIVE.low(i, e);
        var r = M.RISE[t.slope];
        return t.base + Math.min(r[e], r[(e + 1) & 3]) * STEP;
      },
      wet: function (i) { var w = wat[i] !== undefined ? wat[i] : M.water[i], b = shape[i] ? shape[i].base : M.base[i]; return w > b ? w : 0; },
      bed: function (i) { return shape[i] ? shape[i].base : M.base[i]; },
    };
  }
  /**
   * Every tile that water standing at `level` in the seed tiles reaches
   * across open tile edges: an edge is closed where the ground on either
   * side of it is at least as high as the water, or where the neighbour
   * holds water at least as high. The map edge is closed.
   * @returns {number[]|null} tile indices, seeds first; null when the water
   *   would run across more than MAX_FLOOD dry tiles (no hollow)
   */
  function floodFrom(seeds, level, F) {
    var W = M.W, H = M.H, seen = {}, list = [], dry = 0, n, d;
    for (n = 0; n < seeds.length; n++) if (!seen[seeds[n]]) { seen[seeds[n]] = 1; list.push(seeds[n]); }
    for (n = 0; n < list.length; n++) {
      var i = list[n], x = i % W, y = (i - x) / W;
      for (d = 0; d < 4; d++) {
        if (F.low(i, d) >= level) continue;                    // this side of the tile is above the water
        var bx = x + G.DX[d], by = y + G.DY[d], j = by * W + bx;
        if (bx < 0 || by < 0 || bx >= W || by >= H || seen[j]) continue;
        var wj = F.wet(j);
        if (wj >= level || F.low(j, (d + 2) & 3) >= level) continue;      // held by water at least as high, or by a bank
        seen[j] = 1;
        list.push(j);
        if (!wj && ++dry > MAX_FLOOD) return null;
      }
    }
    return list;
  }
  /** The connected body of water (tiles at one level joined across open edges) of each seed tile. */
  function bodyOf(seeds, F) {
    var W = M.W, H = M.H, seen = {}, list = [], n, d;
    for (n = 0; n < seeds.length; n++) if (!seen[seeds[n]]) { seen[seeds[n]] = 1; list.push(seeds[n]); }
    for (n = 0; n < list.length; n++) {
      var i = list[n], x = i % W, y = (i - x) / W, wl = F.wet(i);
      for (d = 0; d < 4; d++) {
        if (F.low(i, d) >= wl) continue;
        var bx = x + G.DX[d], by = y + G.DY[d], j = by * W + bx;
        if (bx < 0 || by < 0 || bx >= W || by >= H || seen[j]) continue;
        if (F.wet(j) !== wl || F.low(j, (d + 2) & 3) >= wl) continue;
        seen[j] = 1;
        list.push(j);
      }
    }
    return list;
  }
  // M.setWater as a test, for water that rises: what stands in water by its
  // nature (a lily pad, a lake jet: G.scenery.floats) is not in its way, it
  // rises with it. r.floats tells the caller to set this tile with force.
  function waterTest(x, y, level, so) {
    var r = M.setWater(x, y, level, so);
    if (r.ok || r.err !== 'err.obstructed' || !G.scenery || !G.scenery.floats) return r;
    var i = y * M.W + x, l = M.els[i] || [], b = M.base[i];
    for (var k = 0; k < l.length; k++) {
      if (l[k].z < level && (l[k].top > b || l[k].z >= b) && !G.scenery.floats(l[k])) return r;
    }
    r = M.setWater(x, y, level, { test: true, ignoreOwnership: so.ignoreOwnership, force: true });
    if (r.ok) r.floats = true;
    return r;
  }
  function settleScenery(tiles) { if (tiles.length && G.scenery && G.scenery.settle) G.scenery.settle(tiles); }
  // Does tile i hold something, and nothing but pieces that stand in water?
  function floatsOnly(i) {
    var l = M.els[i];
    if (!l || !l.length || !G.scenery || !G.scenery.floats) return false;
    for (var k = 0; k < l.length; k++) if (!G.scenery.floats(l[k])) return false;
    return true;
  }
  // Land that moves beside or under water: the water follows. For the tiles
  // of a checked land action (res.tiles), work out where water now flows in
  // from a neighbour, or out of a moved tile into lower land, and add the
  // new levels as res.flood = [{x, y, level}] (free of charge). Fails with
  // terrain.err.breach when that water would not stay in a hollow.
  function settleWater(res, opts) {
    var W = M.W, H = M.H, shape = {}, wat = {}, ids = [], n, d, any = false;
    for (n = 0; n < res.tiles.length; n++) {
      var t = res.tiles[n], i = t.y * W + t.x;
      shape[i] = t;
      ids.push(i);
      if (M.water[i]) any = true;
      for (d = 0; d < 4 && !any; d++) {
        var qx = t.x + G.DX[d], qy = t.y + G.DY[d];
        if (qx >= 0 && qy >= 0 && qx < W && qy < H && M.water[qy * W + qx]) any = true;
      }
    }
    res.flood = [];
    if (!any) return res;
    var F = planned(shape, wat), again = true, guard = 0;
    while (again && guard++ < 12) {
      again = false;
      for (n = 0; n < ids.length; n++) {
        var a = ids[n], ax = a % W, ay = (a - ax) / W, L = F.wet(a);
        for (d = 0; d < 4; d++) {                              // water of a neighbour that now reaches into this tile
          var nx = ax + G.DX[d], ny = ay + G.DY[d];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          var b = ny * W + nx, wb = F.wet(b);
          if (wb > L && F.low(b, (d + 2) & 3) < wb && F.low(a, d) < wb) L = wb;
        }
        if (!L) continue;
        if (L > F.wet(a)) { wat[a] = L; again = true; }
        var reach = floodFrom([a], L, F);                      // and on from here into whatever lies lower
        if (!reach) return G.fail('terrain.err.breach', null, { x: ax, y: ay });
        for (var k = 1; k < reach.length; k++) { wat[reach[k]] = L; again = true; }
      }
    }
    var so = { test: true, ignoreOwnership: !!opts.ignoreOwnership, force: !!opts.force };
    for (var key in wat) {
      var j = +key, x = j % W, y = (j - x) / W;
      if (wat[j] === M.water[j]) continue;
      var r = waterTest(x, y, wat[j], so);
      if (!r.ok) {
        r.x = x; r.y = y;
        if (r.err === 'err.notOwned' || r.err === 'err.rightsOnly') r.err = 'terrain.err.waterBeyond';
        return r;
      }
      res.flood.push({ x: x, y: y, level: wat[j] });
    }
    return res;
  }

  // ------------------------------------------------------------------ solver
  // Working copy of corner heights: h[tileIndex] = [z0, z1, z2, z3]; start =
  // the same at the beginning of the current step (decides what is welded);
  // pin = corners that must keep their value; q = flat work queue.
  // block = tiles that must not change at all (hill operations stop there).
  function Work(block) { this.h = {}; this.start = {}; this.pin = {}; this.bad = false; this.q = []; this.block = block || null; }
  function cur(wk, i) { return wk.h[i] || (wk.h[i] = M.cornersInto(i, [0, 0, 0, 0])); }
  function begin(wk, i) { return wk.start[i] || (wk.start[i] = cur(wk, i).slice()); }
  function put(wk, i, c, h, weld) {
    if (wk.block && wk.block[i]) return;
    var a = cur(wk, i);
    begin(wk, i);
    if (a[c] === h) return;
    var pin = wk.pin[i * 4 + c];
    if (pin !== undefined && pin !== h) { wk.bad = true; return; }
    a[c] = h;
    wk.q.push(i, c, weld ? 1 : 0);
  }
  function run(wk, spread) {
    var q = wk.q, n = 0, W = M.W, H = M.H;
    while (n < q.length) {
      if (q.length > 900000) { wk.bad = true; break; }
      var i = q[n], c = q[n + 1], weld = q[n + 2];
      n += 3;
      var a = cur(wk, i), h = a[c];
      for (var s = 1; s <= 3; s += 2) {            // the two neighbouring corners of this tile
        var ac = (c + s) & 3;
        if (a[ac] < h - STEP) put(wk, i, ac, h - STEP, spread);
        else if (a[ac] > h + STEP) put(wk, i, ac, h + STEP, spread);
      }
      if (!weld) continue;
      var x = i % W, y = (i - x) / W, vx = x + VX[c], vy = y + VY[c], h0 = begin(wk, i)[c];
      for (var k = 0; k < 4; k++) {                // the other tiles meeting at this lattice point
        var tx = vx - VX[k], ty = vy - VY[k];
        if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
        var j = ty * W + tx;
        if (j !== i && begin(wk, j)[k] === h0) put(wk, j, k, h, spread);
      }
    }
    q.length = 0;
  }
  // Lowest corners of the area up one step (dir > 0) or highest down one step.
  function seedArea(wk, rc, dir, weld) {
    var ext = dir > 0 ? Infinity : -Infinity, x, y, c, a;
    for (y = rc.y0; y <= rc.y1; y++) {
      for (x = rc.x0; x <= rc.x1; x++) {
        if (wk.block && wk.block[y * M.W + x]) continue;
        a = cur(wk, y * M.W + x);
        for (c = 0; c < 4; c++) ext = dir > 0 ? Math.min(ext, a[c]) : Math.max(ext, a[c]);
      }
    }
    for (y = rc.y0; y <= rc.y1; y++) {
      for (x = rc.x0; x <= rc.x1; x++) {
        if (wk.block && wk.block[y * M.W + x]) continue;
        a = cur(wk, y * M.W + x);
        for (c = 0; c < 4; c++) if (a[c] === ext) put(wk, y * M.W + x, c, ext + dir * STEP, weld);
      }
    }
  }
  // Working copy -> validated, priced action result {tiles: [{x, y, base, slope}], steps}.
  // soft: tiles that may not change do not fail the result; they come back
  // as {retry: [{i, r}]} for solveSoft to block.
  function collect(wk, opts, soft) {
    if (wk.bad) return G.fail('err.badShape');
    var tiles = [], steps = 0, W = M.W, so = { test: true, ignoreOwnership: !!opts.ignoreOwnership, force: !!opts.force }, retry = null;
    for (var key in wk.h) {
      var i = +key, a = wk.h[i], x = i % W, y = (i - x) / W;
      var s = M.shapeFromCorners(a[0], a[1], a[2], a[3]);
      if (!s) return G.fail('err.badShape', null, { x: x, y: y });
      if (s.base === M.base[i] && s.slope === M.slope[i]) continue;
      var r = M.setShape(x, y, s.base, s.slope, so), fl = false;
      // what stands in water by its nature does not hold the land: it moves with it
      if (!r.ok && (r.err === 'err.obstructed' || r.err === 'err.terrainSupports') && floatsOnly(i)) {
        r = M.setShape(x, y, s.base, s.slope, { test: true, ignoreOwnership: so.ignoreOwnership, force: true });
        fl = true;
      }
      if (!r.ok) {
        r.x = x; r.y = y;
        if (!soft) return r;
        (retry || (retry = [])).push({ i: i, r: r });
        continue;
      }
      steps += r.steps;
      tiles.push(fl ? { x: x, y: y, base: s.base, slope: s.slope, floats: true } : { x: x, y: y, base: s.base, slope: s.slope });
    }
    if (retry) return { retry: retry };
    return settleWater(G.ok(steps * PRICE.step, { tiles: tiles, steps: steps }), opts);
  }
  // Hill operations: solve, block every tile that may not change, solve
  // again, until what is left is allowed. build(wk) seeds and runs a fresh
  // working copy. The moved set only shrinks from pass to pass, so this ends.
  function solveSoft(opts, build) {
    var block = {}, stopped = [], first = null;
    for (var pass = 0; pass < 40; pass++) {
      var wk = new Work(block);
      build(wk);
      var r = collect(wk, opts, true);
      if (!r.retry) {
        if (r.ok) {
          if (!r.tiles.length && first) return first;        // nothing can move: say why
          r.stopped = stopped;
        }
        return r;
      }
      for (var n = 0; n < r.retry.length; n++) {
        var b = r.retry[n];
        block[b.i] = 1;
        stopped.push({ x: b.r.x, y: b.r.y, err: b.r.err });
        if (!first) first = b.r;
      }
    }
    return first || G.fail('err.badShape');
  }
  function applyTiles(res, opts) {
    var so = { ignoreOwnership: !!opts.ignoreOwnership, force: !!opts.force }, tiles = res.tiles, flood = res.flood || [];
    var wo = { ignoreOwnership: true, force: true }, fo = { ignoreOwnership: !!opts.ignoreOwnership, force: true }, n;
    M.batch(function () {
      for (n = 0; n < tiles.length; n++) M.setShape(tiles[n].x, tiles[n].y, tiles[n].base, tiles[n].slope, tiles[n].floats ? fo : so);
      for (n = 0; n < flood.length; n++) M.setWater(flood[n].x, flood[n].y, flood[n].level, wo);
      // water the land has risen above is gone, not hidden: it must not come back when the land is dug again
      for (n = 0; n < tiles.length; n++) {
        var i = tiles[n].y * M.W + tiles[n].x;
        if (M.water[i] && M.water[i] <= M.base[i]) M.setWater(tiles[n].x, tiles[n].y, 0, wo);
      }
    });
    settleScenery(tiles);
    settleScenery(flood);
  }
  function centre(a, r) {
    var rc = areaOf(a);
    return rc ? { x: (rc.x0 + rc.x1 + 1) / 2, y: (rc.y0 + rc.y1 + 1) / 2 } : null;
  }

  function ownedTiles(state) {
    var own = state.map ? state.map.own : null, n = 0;
    if (own) for (var i = 0; i < own.length; i++) if (own[i] === C.OWN_OWNED) n++;
    return n;
  }
  // Price in cents of one tile when the park has already bought k tiles.
  function tilePrice(k) {
    var st = G.state.terrain, base = st.landPrice;
    var rise = base * LAND_GROW * k / Math.max(LAND_REF, st.area0 | 0);
    return base + Math.round(rise / LAND_ROUND) * LAND_ROUND;
  }

  var T = G.terrain = {
    PRICE: PRICE,
    MAX_BRUSH: MAX_BRUSH,
    MAX_FLOOD: MAX_FLOOD,
    LAND_GROW: LAND_GROW,
    brushRect: brushRect,
    /**
     * Price in cents of the next for-sale tile. It starts at the base price
     * (scenario.landPrice or the default) and rises with the land the park
     * has bought: see landCost.
     */
    landPrice: function () { return tilePrice(G.state.terrain.bought | 0); },
    /** The price of land at the start of the game, in cents per tile. */
    landBasePrice: function () { return G.state.terrain.landPrice; },
    /**
     * What the next n tiles cost together, in cents. Every tile bought makes
     * the next one dearer by LAND_GROW times its share of the park's starting
     * area (the price has doubled when the park has grown by half), in steps
     * of $5; a rectangle is priced tile by tile, so one big purchase costs
     * the same as many small ones.
     */
    landCost: function (n) {
      var k = G.state.terrain.bought | 0, sum = 0;
      for (var i = 0; i < n; i++) sum += tilePrice(k + i);
      return sum;
    },
    /** How far the price of land has risen above the base price: 0 = not at all, 1 = doubled. */
    landRise: function () { var b = G.state.terrain.landPrice; return b > 0 ? T.landPrice() / b - 1 : 0; },
    /**
     * Price in cents of the construction rights to one tile (scenario.rightsPrice, else
     * RIGHTS_SHARE of the base land price). It does not rise: rights do not make the park
     * larger, so they leave the price of land alone too.
     */
    rightsPrice: function () { return G.state.terrain.rightsPrice; },
    /**
     * Tiles of each kind still for sale: {land, rights}.
     */
    forSale: function () {
      var o = M.own, land = 0, rights = 0;
      for (var i = 0; i < o.length; i++) { if (o[i] === C.OWN_FOR_SALE) land++; else if (o[i] === C.OWN_RIGHTS_SALE) rights++; }
      return { land: land, rights: rights };
    },
    /**
     * Put construction rights up for sale beside the park (setup code, scenarios): strips
     * 2-3 tiles deep and 5-10 long on land nobody sells (C.OWN_NONE) that borders the park's
     * land or the land for sale, kept off the map edge and two tiles clear of any footpath
     * outside the park (the access road stays public). Strips are added until there are at
     * least opts.min tiles (default 30), never more than opts.max (90). Draws from its own
     * generator (opts.seed), so nothing else in the game moves. After A src/08_mapgen.js:400-430.
     * @returns {number} tiles put up for sale
     */
    offerRights: function (opts) {
      opts = opts || {};
      var W = M.W, H = M.H, min = opts.min === undefined ? 30 : opts.min, max = opts.max === undefined ? 90 : opts.max;
      var rng = G.makeRng(((opts.seed | 0) ^ 0x52494748) >>> 0), x, y, d, i;
      var near = [];                                  // tiles within two of a footpath outside the park
      M.forEachElement(function (el, ex, ey) {
        if (el.t !== 'path' || M.inPark(ex, ey)) return;
        for (var oy = -2; oy <= 2; oy++) for (var ox = -2; ox <= 2; ox++) if (M.inBounds(ex + ox, ey + oy)) near[(ey + oy) * W + ex + ox] = 1;
      });
      function free(tx, ty) { return tx > 0 && ty > 0 && tx < W - 1 && ty < H - 1 && M.own[ty * W + tx] === C.OWN_NONE && !near[ty * W + tx]; }
      function park(tx, ty) { var o = M.own[ty * W + tx]; return o === C.OWN_OWNED || o === C.OWN_FOR_SALE; }
      // free tiles beside park land or land for sale, by the side of the park they lie on (d: outward)
      var edge = [[], [], [], []];
      for (y = 1; y < H - 1; y++) {
        for (x = 1; x < W - 1; x++) {
          if (!free(x, y)) continue;
          for (d = 0; d < 4; d++) if (park(x - G.DX[d], y - G.DY[d])) { edge[d].push(x, y); break; }
        }
      }
      var side0 = rng.int(4), n = 0;
      M.batch(function () {
        for (var k = 0; k < 16 && n < max && (k < 3 || n < min); k++) {
          var dd = (side0 + k) & 3, list = edge[dd];
          if (!list.length) continue;
          var j = rng.int(list.length / 2) * 2, sx = list[j], sy = list[j + 1];
          var len = 5 + rng.int(6), dep = 2 + rng.int(2), ax = G.DX[(dd + 1) & 3], ay = G.DY[(dd + 1) & 3], a0 = -(len >> 1);
          for (var s = a0; s < a0 + len; s++) {
            for (var o = 0; o < dep; o++) {
              var tx = sx + ax * s + G.DX[dd] * o, ty = sy + ay * s + G.DY[dd] * o;
              if (n < max && free(tx, ty)) { M.setOwnership(tx, ty, C.OWN_RIGHTS_SALE); n++; }
            }
          }
        }
      });
      return n;
    },

    /**
     * Raise or lower land. args: {x, y, size = 1, corner?, delta, mode?}
     *   corner  0..3: move that corner of tile (x, y) (size is ignored);
     *           omitted: move the size x size brush centred on (x, y)
     *   delta   signed number of land steps (+1 = up one step)
     *   mode    'sharp' (default) | 'hill'   (see the policy at the top)
     * Result: {tiles: [{x, y, base, slope}], steps} plus cost; on failure x, y
     * name the offending tile. Hill mode adds stopped: [{x, y, err}], the
     * tiles it had to leave alone. opts.ignoreOwnership / opts.force as in setShape.
     */
    adjust: G.defineAction('terrain.adjust', {
      category: 'landscaping',
      check: function (a, opts) {
        if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
        var n = Math.abs(a.delta | 0), dir = a.delta > 0 ? 1 : -1, spread = a.mode === 'hill';
        if (!n) return G.fail('err.badValue');
        var corner = a.corner !== undefined && a.corner !== null && a.corner >= 0;
        var rc = brushRect(a.x, a.y, a.size), i = a.y * M.W + a.x;
        function build(wk) {
          for (var s = 0; s < n; s++) {
            wk.start = {};
            if (corner) put(wk, i, a.corner & 3, cur(wk, i)[a.corner & 3] + dir * STEP, true);
            else seedArea(wk, rc, dir, spread);
            run(wk, spread);
          }
          return wk;
        }
        return spread ? solveSoft(opts, build) : collect(build(new Work()), opts);
      },
      apply: function (a, r, opts) { applyTiles(r, opts); G.sfx('terrain.dig', { x: a.x + 0.5, y: a.y + 0.5 }); },
      where: centre,
    }),

    /**
     * Flatten the brush at height z. args: {x, y, size = 1, z?, mode?}; z in zu
     * (default: the lowest corner of tile (x, y)); mode 'hill' grades the
     * surroundings instead of leaving cliffs and stops at tiles that may not
     * change (result.stopped). Nothing to do = ok with cost 0.
     */
    level: G.defineAction('terrain.level', {
      category: 'landscaping',
      check: function (a, opts) {
        if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
        var z = a.z === undefined ? M.minZ(a.x, a.y) : Math.round(a.z / STEP) * STEP;
        var rc = brushRect(a.x, a.y, a.size), spread = a.mode === 'hill';
        function build(wk) {
          var x, y, c, i;
          for (y = rc.y0; y <= rc.y1; y++) {
            for (x = rc.x0; x <= rc.x1; x++) {
              i = y * M.W + x;
              if (wk.block && wk.block[i]) continue;
              for (c = 0; c < 4; c++) wk.pin[i * 4 + c] = z;
            }
          }
          for (y = rc.y0; y <= rc.y1; y++) for (x = rc.x0; x <= rc.x1; x++) for (c = 0; c < 4; c++) put(wk, y * M.W + x, c, z, spread);
          run(wk, spread);
          return wk;
        }
        var r = spread ? solveSoft(opts, build) : collect(build(new Work()), opts);
        r.z = z;
        return r;
      },
      apply: function (a, r, opts) {
        applyTiles(r, opts);
        if (r.tiles.length) G.sfx('terrain.dig', { x: a.x + 0.5, y: a.y + 0.5 });
      },
      where: centre,
    }),

    /**
     * Raise or lower water (see the water policy at the top).
     * args: {x, y, size = 1, delta} or {x, y, size, level}.
     *   delta  +n: the highest water in the brush rises by 2 zu per unit; a dry
     *          brush is filled to 1 zu above its lowest ground. -n: lowers it.
     *   level  the new level in zu; 0 drains.
     * Rising water floods everything it reaches across open tile edges, also
     * outside the brush; falling water takes the whole connected body with
     * it. Result: {tiles: [{x, y, level}], level, from}; on failure x, y name
     * the tile where it went wrong: terrain.err.spill (no hollow: the water
     * would run off across the land), terrain.err.waterBeyond (the water
     * reaches land the park does not own), err.obstructed (it would flood
     * something), terrain.err.nothing.
     */
    setWater: G.defineAction('terrain.water', {
      category: 'landscaping',
      check: function (a, opts) {
        if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
        var rc = brushRect(a.x, a.y, a.size), W = M.W, x, y, i, n;
        var io = !!opts.ignoreOwnership, mine = 0, ref = 0, low = Infinity, rights = 0;
        for (y = rc.y0; y <= rc.y1; y++) {
          for (x = rc.x0; x <= rc.x1; x++) {
            i = y * W + x;
            if (io || M.own[i] === 1) mine++;
            else if (M.own[i] === C.OWN_RIGHTS) rights++;
            if (M.water[i] > M.base[i] && M.water[i] > ref) ref = M.water[i];
            if (M.base[i] < low) low = M.base[i];
          }
        }
        if (!mine) return G.fail(rights ? 'err.rightsOnly' : 'err.notOwned');
        var level = a.level;
        if (level === undefined) level = (ref || low - 1) + (a.delta > 0 ? 2 : -2) * Math.max(1, Math.abs(a.delta | 0));
        level = Math.max(0, Math.round(level));
        var seeds = [], list, inBrush = function (tx, ty) { return tx >= rc.x0 && tx <= rc.x1 && ty >= rc.y0 && ty <= rc.y1; };
        if (level >= ref) {
          // Rising: flood at the new level from the brush tiles below it.
          for (y = rc.y0; y <= rc.y1; y++) for (x = rc.x0; x <= rc.x1; x++) if (M.base[y * W + x] < level) seeds.push(y * W + x);
          list = floodFrom(seeds, level, LIVE);
          if (!list) return G.fail('terrain.err.spill', null, { x: a.x, y: a.y });
        } else {
          // Falling: the connected body of every brush tile with water above the new level.
          for (y = rc.y0; y <= rc.y1; y++) for (x = rc.x0; x <= rc.x1; x++) if (LIVE.wet(y * W + x) > level) seeds.push(y * W + x);
          list = bodyOf(seeds, LIVE);
        }
        var tiles = [], units = 0, so = { test: true, ignoreOwnership: io, force: !!opts.force };
        for (n = 0; n < list.length; n++) {
          i = list[n]; x = i % W; y = (i - x) / W;
          var b = M.base[i], was = M.water[i] > b ? M.water[i] : 0, now = level > b ? level : 0;
          if (was === now) continue;
          var r = waterTest(x, y, now, so);
          if (!r.ok) {
            r.x = x; r.y = y;
            if ((r.err === 'err.notOwned' || r.err === 'err.rightsOnly') && !inBrush(x, y)) r.err = 'terrain.err.waterBeyond';
            return r;
          }
          units += Math.max(1, Math.ceil(Math.abs((now || b) - (was || b)) / 2));
          tiles.push(r.floats ? { x: x, y: y, level: now, floats: true } : { x: x, y: y, level: now });
        }
        if (!tiles.length) return G.fail('terrain.err.nothing');
        return G.ok(units * PRICE.water, { tiles: tiles, level: level, from: ref });
      },
      apply: function (a, r, opts) {
        var so = { ignoreOwnership: !!opts.ignoreOwnership, force: !!opts.force }, fo = { ignoreOwnership: !!opts.ignoreOwnership, force: true };
        M.batch(function () { for (var n = 0; n < r.tiles.length; n++) M.setWater(r.tiles[n].x, r.tiles[n].y, r.tiles[n].level, r.tiles[n].floats ? fo : so); });
        settleScenery(r.tiles);
        G.sfx('terrain.splash', { x: a.x + 0.5, y: a.y + 0.5 });
      },
      where: centre,
    }),

    /**
     * Paint the ground surface and / or the cliff-face type. args: a brush
     * {x, y, size} or a rectangle {x0, y0, x1, y1}, plus {surface?, edge?}
     * (registered ids). Tiles the park does not own are skipped; painting
     * nothing new is ok with cost 0. Result: {tiles: [{x, y}], changed}.
     */
    paint: G.defineAction('terrain.paint', {
      category: 'landscaping',
      check: function (a, opts) {
        var rc = areaOf(a);
        if (!rc) return G.fail('err.offMap');
        var hasS = a.surface !== undefined && a.surface !== null, hasE = a.edge !== undefined && a.edge !== null;
        if ((hasS && !M.surfaceTypes[a.surface]) || (hasE && !M.edgeTypes[a.edge]) || (!hasS && !hasE)) return G.fail('err.badValue');
        var tiles = [], cost = 0, owned = 0, rights = 0;
        for (var y = rc.y0; y <= rc.y1; y++) {
          for (var x = rc.x0; x <= rc.x1; x++) {
            var i = y * M.W + x, ch = false;
            if (!opts.ignoreOwnership && M.own[i] !== 1) { if (M.own[i] === C.OWN_RIGHTS) rights++; continue; }
            owned++;
            if (hasS && M.surf[i] !== a.surface) { cost += PRICE.surface; ch = true; }
            if (hasE && M.edge[i] !== a.edge) { cost += PRICE.edge; ch = true; }
            if (ch) tiles.push({ x: x, y: y });
          }
        }
        if (!owned) return G.fail(rights ? 'err.rightsOnly' : 'err.notOwned');
        return G.ok(cost, { tiles: tiles, changed: tiles.length });
      },
      apply: function (a, r) {
        var hasS = a.surface !== undefined && a.surface !== null, hasE = a.edge !== undefined && a.edge !== null;
        var so = { ignoreOwnership: true };
        M.batch(function () {
          for (var n = 0; n < r.tiles.length; n++) {
            if (hasS) M.setSurface(r.tiles[n].x, r.tiles[n].y, a.surface, so);
            if (hasE) M.setEdge(r.tiles[n].x, r.tiles[n].y, a.edge, so);
          }
        });
      },
      where: centre,
    }),

    /**
     * Buy every for-sale tile of a rectangle {x0, y0, x1, y1} (or a brush
     * {x, y, size}) for G.terrain.landCost(n) together. Result: {tiles,
     * changed, first, last}: the price of the first and of the last tile.
     * args.mode 'rights': buy the construction rights for sale in the
     * rectangle instead (C.OWN_RIGHTS_SALE -> C.OWN_RIGHTS), each tile at
     * G.terrain.rightsPrice(), which does not rise; result mode: 'rights'.
     */
    buyLand: G.defineAction('terrain.buy', {
      category: 'land',
      check: function (a, opts) {
        var rc = areaOf(a);
        if (!rc) return G.fail('err.offMap');
        // a scenario may forbid buying land (rule noLand): construction rights as well
        if (!(opts && opts.free) && G.scenarios && G.scenarios.rule && G.scenarios.rule('noLand')) return G.fail('scn.err.noLand');
        var rights = a.mode === 'rights', want = rights ? C.OWN_RIGHTS_SALE : C.OWN_FOR_SALE;
        var tiles = [], owned = 0, other = 0;
        for (var y = rc.y0; y <= rc.y1; y++) {
          for (var x = rc.x0; x <= rc.x1; x++) {
            var o = M.own[y * M.W + x];
            if (o === want) tiles.push({ x: x, y: y });
            else if (o === C.OWN_OWNED || (rights && o === C.OWN_RIGHTS)) owned++;
            else if (o === (rights ? C.OWN_FOR_SALE : C.OWN_RIGHTS_SALE)) other++;
          }
        }
        if (!tiles.length) {
          if (owned) return G.fail('terrain.err.owned');
          // (the other kind is for sale here: say which tool buys it)
          if (other) return G.fail(rights ? 'terrain.err.landNotRights' : 'terrain.err.rightsNotLand');
          return G.fail(rights ? 'terrain.err.rightsNotForSale' : 'terrain.err.notForSale');
        }
        if (rights) {
          var each = T.rightsPrice();
          return G.ok(each * tiles.length, { tiles: tiles, changed: tiles.length, first: each, last: each, mode: 'rights' });
        }
        var k = G.state.terrain.bought | 0;
        return G.ok(T.landCost(tiles.length), { tiles: tiles, changed: tiles.length, first: tilePrice(k), last: tilePrice(k + tiles.length - 1) });
      },
      apply: function (a, r) {
        var to = r.mode === 'rights' ? C.OWN_RIGHTS : C.OWN_OWNED, st = G.state.terrain;
        M.batch(function () { for (var n = 0; n < r.tiles.length; n++) M.setOwnership(r.tiles[n].x, r.tiles[n].y, to); });
        if (r.mode === 'rights') st.rightsBought = (st.rightsBought | 0) + r.tiles.length;
        else st.bought = (st.bought | 0) + r.tiles.length;
        G.sfx('cash', centre(a));
      },
      where: centre,
    }),

    /**
     * Bulldozer: remove every element of the given categories inside a
     * rectangle {x0, y0, x1, y1} (or brush {x, y, size}) through its type's
     * remove hook (G.map.demolish), so any element type opts in by having
     * one. args.cats: element categories, default ['scenery']; 'path' takes
     * footpaths and queue lines with whatever stands on them. args.items:
     * true also clears the benches, bins and lamps of paths that stay. What
     * may not be removed (the park gate, things on foreign land) is skipped.
     * The cost is the sum of the single costs (normally negative: refunds),
     * booked once. Result: {list: [{x, y, el, item?}], count, parts:
     * {scenery, path, item, ...}} (pieces per category).
     */
    clear: G.defineAction('terrain.clear', {
      category: 'landscaping',
      check: function (a) {
        var rc = areaOf(a);
        if (!rc) return G.fail('err.offMap');
        var cats = a.cats || ['scenery'], list = [], total = 0, seen = {}, parts = {}, r;
        var items = !!a.items && cats.indexOf('path') < 0 && G.paths && G.paths.removeItem;
        if (!cats.length && !items) return G.fail('terrain.err.noKind');
        for (var y = rc.y0; y <= rc.y1; y++) {
          for (var x = rc.x0; x <= rc.x1; x++) {
            var l = M.elementsAt(x, y);
            for (var k = 0; k < l.length; k++) {
              var el = l[k], def = M.elementType(el.t);
              if (items && el.t === 'path' && el.item) {
                r = G.paths.removeItem({ x: x, y: y, z: el.z }, { test: true });
                if (!r || !r.ok) continue;
                total += r.cost;
                parts.item = (parts.item || 0) + 1;
                list.push({ x: x, y: y, el: el, item: true });
                continue;
              }
              if (!def || !def.remove || cats.indexOf(def.category) < 0) continue;
              if (el.id !== undefined) {
                if (seen[el.t + '#' + el.id]) continue;
                seen[el.t + '#' + el.id] = 1;
              }
              r = M.demolish(x, y, el, { test: true });
              if (!r || !r.ok) continue;
              total += r.cost;
              parts[def.category] = (parts[def.category] || 0) + 1;
              list.push({ x: x, y: y, el: el });
            }
          }
        }
        if (!list.length) return G.fail('err.nothingHere');
        return G.ok(total, { list: list, count: list.length, parts: parts });
      },
      apply: function (a, r) {
        M.batch(function () {
          for (var n = 0; n < r.list.length; n++) {
            var it = r.list[n];
            if (M.elementsAt(it.x, it.y).indexOf(it.el) < 0) continue;
            if (it.item) G.paths.removeItem({ x: it.x, y: it.y, z: it.el.z }, { free: true });
            else M.demolish(it.x, it.y, it.el, { free: true });
          }
        });
        G.sfx('remove', centre(a));
      },
      where: centre,
    }),
  };

  function rightsPriceOf(scenario, landPrice) {
    if (scenario && typeof scenario.rightsPrice === 'number' && scenario.rightsPrice >= 0) return Math.round(scenario.rightsPrice);
    return Math.round(landPrice * RIGHTS_SHARE / LAND_ROUND) * LAND_ROUND;
  }
  G.registerModule({
    name: 'terrain',
    // state.terrain = {
    //   landPrice:    cents per for-sale tile at the start (the base price)
    //   bought:       tiles the park has bought since
    //   area0:        tiles the park owned at the start: what `bought` is measured against
    //   rightsPrice:  cents per tile of construction rights (version 2)
    //   rightsBought: tiles of construction rights bought (version 2)
    // }
    // Version 2: construction rights (mg-rights). Older saves have none on the map.
    version: 2,
    migrate: {
      1: function (state) {
        if (!state.terrain) return;
        state.terrain.rightsPrice = rightsPriceOf(null, state.terrain.landPrice | 0);
        state.terrain.rightsBought = 0;
      },
    },
    init: function (state, scenario) {
      var lp = scenario && typeof scenario.landPrice === 'number' && scenario.landPrice >= 0 ? Math.round(scenario.landPrice) : PRICE.land;
      state.terrain = { landPrice: lp, bought: 0, area0: ownedTiles(state), rightsPrice: rightsPriceOf(scenario, lp), rightsBought: 0 };
    },
    // Saves from before the rising price: the park as it stands is the start.
    load: function (state) {
      if (!state.terrain) this.init(state, null);
      if (state.terrain.bought === undefined) state.terrain.bought = 0;
      if (state.terrain.area0 === undefined) state.terrain.area0 = ownedTiles(state);
      if (state.terrain.rightsPrice === undefined) state.terrain.rightsPrice = rightsPriceOf(null, state.terrain.landPrice | 0);
      if (state.terrain.rightsBought === undefined) state.terrain.rightsBought = 0;
    },
  });

  G.i18n.add({
    en: {
      'terrain.err.nothing': 'Nothing to change here',
      'terrain.err.spill': 'The water would run off here: it needs a hollow or higher banks',
      'terrain.err.waterBeyond': 'This water reaches land the park does not own',
      'terrain.err.breach': 'The water beside this land would pour out',
      'terrain.err.noKind': 'Choose what the bulldozer should clear',
      'terrain.err.notForSale': 'This land is not for sale',
      'terrain.err.rightsNotForSale': 'No construction rights are for sale here',
      'terrain.err.landNotRights': 'Only the land itself is for sale here: buy it with the land tool',
      'terrain.err.rightsNotLand': 'Only construction rights are for sale here: switch to buying rights',
      'terrain.err.owned': 'The park already owns this land',
    },
    zh: {
      'terrain.err.nothing': '这里没有可改动的地方',
      'terrain.err.spill': '这里蓄不住水：需要先挖出洼地或加高岸边',
      'terrain.err.waterBeyond': '这片水域延伸到了乐园以外的土地',
      'terrain.err.breach': '旁边的水会从这里涌出来',
      'terrain.err.noKind': '请先选择推土机要清除的种类',
      'terrain.err.notForSale': '这块土地不出售',
      'terrain.err.rightsNotForSale': '这里没有出售建造权',
      'terrain.err.landNotRights': '这里出售的是土地本身：请用购买土地工具',
      'terrain.err.rightsNotLand': '这里只出售建造权：请切换到购买建造权',
      'terrain.err.owned': '这块土地已经属于乐园',
    },
  });
})();
