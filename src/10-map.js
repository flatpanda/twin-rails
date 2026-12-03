// 10-map.js -- tile grid: heights, slopes, water, surfaces, ownership and the
// per-tile element stacks, plus validated terrain-mutation primitives and
// occupancy queries. SIM LAYER: no DOM access. See ARCHITECTURE.md section 4.
(function () {
  'use strict';
  var G = globalThis.G;
  var C = G.C;
  var STEP = C.LAND_STEP;

  var M = G.map = {};
  var EMPTY = Object.freeze([]);

  // Live references into G.state.map (rebound by bind()).
  var W = 0, H = 0, base = [], slope = [], water = [], surf = [], edge = [], own = [], els = [];

  // ----------------------------------------------------------- slope tables
  // slope bits 0..3: corner c is raised one land step.
  //   corner 0 = (x, y)      NW      corner 1 = (x+1, y)    NE
  //   corner 3 = (x, y+1)    SW      corner 2 = (x+1, y+1)  SE
  // bit 4 (16): steep diagonal; only valid with exactly three corner bits
  // set, and the corner opposite the unraised one is raised TWO steps.
  var RISE = [], MAXRISE = [], VALID = [];
  (function () {
    for (var s = 0; s < 32; s++) {
      var bits = s & 15, n = (bits & 1) + (bits >> 1 & 1) + (bits >> 2 & 1) + (bits >> 3 & 1);
      var steep = (s & 16) !== 0;
      VALID[s] = steep ? n === 3 : bits !== 15;
      var r = [0, 0, 0, 0], mx = 0;
      for (var c = 0; c < 4; c++) {
        r[c] = (bits >> c) & 1;
        if (steep && ((bits >> ((c + 2) & 3)) & 1) === 0) r[c] = 2;
        if (r[c] > mx) mx = r[c];
      }
      RISE[s] = r;
      MAXRISE[s] = mx;
    }
  })();
  M.SLOPE_STEEP = 16;
  /** Corner rise (in land steps) lookup: M.RISE[slope][corner]. */
  M.RISE = RISE;

  /** Encode four absolute corner heights (zu) as {base, slope}; null if not a valid shape. */
  M.shapeFromCorners = function (h0, h1, h2, h3) {
    var b = Math.min(h0, h1, h2, h3);
    var r = [(h0 - b) / STEP, (h1 - b) / STEP, (h2 - b) / STEP, (h3 - b) / STEP];
    var bits = 0, two = -1;
    for (var c = 0; c < 4; c++) {
      if (r[c] !== 0 && r[c] !== 1 && r[c] !== 2) return null;
      if (r[c] > 0) bits |= 1 << c;
      if (r[c] === 2) { if (two >= 0) return null; two = c; }
    }
    if (two >= 0) {
      if (r[(two + 2) & 3] !== 0 || r[(two + 1) & 3] !== 1 || r[(two + 3) & 3] !== 1) return null;
      bits |= 16;
    }
    return { base: b, slope: bits };
  };

  // ------------------------------------------------------------- allocation
  /** Create a flat map of size w x h inside `state` (replaces state.map). */
  M.create = function (state, w, h, opts) {
    opts = opts || {};
    w = Math.max(8, Math.min(C.MAX_MAP, w | 0));
    h = Math.max(8, Math.min(C.MAX_MAP, (h || w) | 0));
    var n = w * h, m = { w: w, h: h, base: [], slope: [], water: [], surf: [], edge: [], own: [], els: [] };
    var b = opts.base !== undefined ? opts.base : 6;
    for (var i = 0; i < n; i++) {
      m.base[i] = b; m.slope[i] = 0; m.water[i] = 0; m.surf[i] = 0; m.edge[i] = 0;
      m.own[i] = opts.own !== undefined ? opts.own : 0;
      m.els[i] = null;
    }
    state.map = m;
    bind(state);
    return m;
  };

  function bind(state) {
    var m = state.map;
    W = m.w; H = m.h;
    base = m.base; slope = m.slope; water = m.water; surf = m.surf; edge = m.edge; own = m.own; els = m.els;
    M.W = W; M.H = H;
    M.base = base; M.slope = slope; M.water = water; M.surf = surf; M.edge = edge; M.own = own; M.els = els;
    // Derived: highest z in use, for render margins. Only ever grows until reload.
    var top = 0, n = W * H;
    for (var i = 0; i < n; i++) {
      var z = base[i] + MAXRISE[slope[i]] * STEP;
      if (water[i] > z) z = water[i];
      if (z > top) top = z;
      var l = els[i];
      if (l) for (var k = 0; k < l.length; k++) if (l[k].top > top) top = l[k].top;
    }
    M.maxTop = top;
  }
  M.W = 0; M.H = 0; M.maxTop = 0;

  // ---------------------------------------------------------------- queries
  M.idx = function (x, y) { return y * W + x; };
  M.inBounds = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H; };

  /** Height (zu) of corner c (0..3) of tile (x, y). No bounds check. */
  M.cornerZ = function (x, y, c) {
    var i = y * W + x;
    return base[i] + RISE[slope[i]][c] * STEP;
  };
  /** Fill out[0..3] with the four corner heights of tile index i; returns out. */
  M.cornersInto = function (i, out) {
    var b = base[i], r = RISE[slope[i]];
    out[0] = b + r[0] * STEP; out[1] = b + r[1] * STEP; out[2] = b + r[2] * STEP; out[3] = b + r[3] * STEP;
    return out;
  };
  M.corners = function (x, y) { return M.cornersInto(y * W + x, [0, 0, 0, 0]); };
  /** Lowest corner height of the tile (= base). */
  M.minZ = function (x, y) { return base[y * W + x]; };
  /** Highest corner height of the tile. */
  M.maxZ = function (x, y) { var i = y * W + x; return base[i] + MAXRISE[slope[i]] * STEP; };
  M.isFlat = function (x, y) { return slope[y * W + x] === 0; };
  /** Water level (zu) if the tile actually shows water, else 0. */
  M.waterZ = function (x, y) { var i = y * W + x; return water[i] > base[i] ? water[i] : 0; };
  M.isOwned = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && own[y * W + x] === 1; };

  // ------------------------------------------------------ construction rights
  // A tile the park holds construction rights for (C.OWN_RIGHTS, bought apart
  // from the land: C.OWN_RIGHTS_SALE) may carry what passes over or under its
  // ground, never anything on it: an element fits when it lies entirely below
  // the lowest corner (a tunnel) or starts more than one land step above the
  // highest one (a bridge, elevated track). The land itself stays the
  // neighbour's: no landscaping, painting or water, no scenery on the ground.
  // Ported from Lift Hill Tycoon (A src/03_world.js:218-237), see
  // docs/fusion-ports.md mg-rights.
  function rightsFit(i, z0, z1) {
    return z1 <= base[i] || z0 > base[i] + MAXRISE[slope[i]] * STEP + STEP;
  }
  /** Is the tile part of the park: owned land, or land the park holds construction rights for? */
  M.inPark = function (x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    var o = own[y * W + x];
    return o === 1 || o === 4;
  };
  /** inPark by tile index (no bounds check). */
  M.inParkI = function (i) { var o = own[i]; return o === 1 || o === 4; };
  /** Does the park hold only construction rights here (C.OWN_RIGHTS)? */
  M.isRights = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H && own[y * W + x] === 4; };
  /**
   * May the park build something that occupies [z0, z1) in tile (x, y)? Owned land: yes;
   * construction rights: only over or under the ground (see rightsFit); any other land: no.
   */
  M.canBuildAt = function (x, y, z0, z1) {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    var i = y * W + x, o = own[i];
    return o === 1 || (o === 4 && rightsFit(i, z0, z1));
  };
  /**
   * The failure for land the park may not touch: 'err.rightsOnly' on construction-rights
   * land (the park may only build over or under it), 'err.notOwned' elsewhere.
   */
  M.ownFail = function (x, y) {
    return G.fail(M.inBounds(x, y) && own[y * W + x] === 4 ? 'err.rightsOnly' : 'err.notOwned');
  };
  /**
   * May the player change or remove element el of tile (x, y)? On owned land always; on
   * construction-rights land only what could have been built there (clear of the ground:
   * a bridge, a tunnel), not what stands on the neighbour's ground.
   */
  M.mayAlter = function (x, y, el) {
    if (!M.inBounds(x, y)) return false;
    var i = y * W + x, o = own[i];
    if (o === 1) return true;
    if (o !== 4) return false;
    return rightsFit(i, el.z, el.top > el.z ? el.top : el.z + 0.001);
  };
  /** Result form of mayAlter: ok, or the failure (ownFail). */
  M.checkAlter = function (x, y, el) { return M.mayAlter(x, y, el) ? G.ok(0) : M.ownFail(x, y); };

  /**
   * Which diagonal splits a tile into its two surface triangles.
   * @returns {number} 0 = split along corners 0-2, 1 = split along corners 1-3
   */
  M.splitDiag = function (z0, z1, z2, z3) {
    if (z0 + z2 === z1 + z3) return 0;             // planar
    if (z1 === z3) return z0 === z2 ? (z1 > z0 ? 1 : 0) : 1;
    return 0;
  };

  /**
   * Interpolated ground height (zu, float) at fractional world position.
   * Out-of-map positions are clamped to the nearest tile.
   */
  M.surfaceZ = function (fx, fy) {
    var x = Math.floor(fx), y = Math.floor(fy);
    if (x < 0) { x = 0; fx = 0; } else if (x >= W) { x = W - 1; fx = W; }
    if (y < 0) { y = 0; fy = 0; } else if (y >= H) { y = H - 1; fy = H; }
    var i = y * W + x, s = slope[i], b = base[i];
    if (s === 0) return b;
    var r = RISE[s];
    var z0 = r[0] * STEP, z1 = r[1] * STEP, z2 = r[2] * STEP, z3 = r[3] * STEP;
    var a = fx - x, c = fy - y;
    if (M.splitDiag(z0, z1, z2, z3) === 0) {
      if (a >= c) return b + z0 + (z1 - z0) * a + (z2 - z1) * c;
      return b + z0 + (z2 - z3) * a + (z3 - z0) * c;
    }
    if (a + c <= 1) return b + z0 + (z1 - z0) * a + (z3 - z0) * c;
    return b + z2 + (z3 - z2) * (1 - a) + (z1 - z2) * (1 - c);
  };

  // ----------------------------------------------------------- change events
  var batchDepth = 0, batchRect = null;
  /**
   * Announce a change so renderers / caches can invalidate.
   * Emits "mapChanged" {x0, y0, x1, y1, terrain, els, look} (inclusive tile rect). look: only
   * how things look changed (litter, a full bin, a smashed bench): where paths lead, what stands
   * where and how high are as they were, so caches of those (G.rides' queue geometry) hold.
   */
  M.changed = function (x0, y0, x1, y1, terrain, elements, look) {
    if (batchDepth > 0) {
      if (!batchRect) batchRect = { x0: x0, y0: y0, x1: x1, y1: y1, terrain: !!terrain, els: !!elements, look: !!look };
      else {
        batchRect.look = batchRect.look && !!look;
        if (x0 < batchRect.x0) batchRect.x0 = x0;
        if (y0 < batchRect.y0) batchRect.y0 = y0;
        if (x1 > batchRect.x1) batchRect.x1 = x1;
        if (y1 > batchRect.y1) batchRect.y1 = y1;
        batchRect.terrain = batchRect.terrain || !!terrain;
        batchRect.els = batchRect.els || !!elements;
      }
      return;
    }
    G.events.emit('mapChanged', { x0: x0, y0: y0, x1: x1, y1: y1, terrain: !!terrain, els: !!elements, look: !!look });
  };
  /** Run fn with change events coalesced into one bounding-rect event. */
  M.batch = function (fn) {
    batchDepth++;
    try { return fn(); } finally {
      batchDepth--;
      if (batchDepth === 0 && batchRect) {
        var r = batchRect;
        batchRect = null;
        G.events.emit('mapChanged', r);
      }
    }
  };

  // ------------------------------------------------------ surface/edge types
  M.surfaceTypes = [];
  M.edgeTypes = [];
  /** Register a ground surface type. id is a small stable integer stored per tile. */
  M.registerSurface = function (id, def) { def.id = id; M.surfaceTypes[id] = def; return def; };
  /** Register a cliff-face (edge) type. */
  M.registerEdge = function (id, def) { def.id = id; M.edgeTypes[id] = def; return def; };
  M.SURF = { GRASS: 0, MEADOW: 1, SAND: 2, DIRT: 3, ROCK: 4, SNOW: 5, REDSOIL: 6, CHECKER: 7, CLUMPS: 8, ICE: 9 };
  M.EDGE = { EARTH: 0, ROCK: 1, BRICK: 2, TIMBER: 3, ICE: 4 };
  M.registerSurface(0, { name: 'grass', key: 'surface.grass' });
  M.registerSurface(1, { name: 'meadow', key: 'surface.meadow' });
  M.registerSurface(2, { name: 'sand', key: 'surface.sand' });
  M.registerSurface(3, { name: 'dirt', key: 'surface.dirt' });
  M.registerSurface(4, { name: 'rock', key: 'surface.rock' });
  M.registerSurface(5, { name: 'snow', key: 'surface.snow' });
  // (fusion, ported from Lift Hill Tycoon's extra surfaces: ids are stored per tile, so new ones only append)
  M.registerSurface(6, { name: 'redsoil', key: 'surface.redsoil' });
  M.registerSurface(7, { name: 'checker', key: 'surface.checker' });
  M.registerSurface(8, { name: 'clumps', key: 'surface.clumps' });
  M.registerSurface(9, { name: 'ice', key: 'surface.ice' });
  M.registerEdge(0, { name: 'earth', key: 'edge.earth' });
  M.registerEdge(1, { name: 'rock', key: 'edge.rock' });
  M.registerEdge(2, { name: 'brick', key: 'edge.brick' });
  M.registerEdge(3, { name: 'timber', key: 'edge.timber' });
  M.registerEdge(4, { name: 'ice', key: 'edge.ice' });

  // ------------------------------------------------------ terrain primitives
  // Low-level, validated, UNPRICED. They follow the action result convention
  // ({ok, cost: 0, err}) and honour opts.test (validate only, never mutate),
  // opts.ignoreOwnership and opts.force (skip the element checks). Tools and
  // pricing are built on top.

  /**
   * Set the shape of one tile.
   * @returns {{ok, err, changed, steps}} steps = total corner movement in land steps
   */
  M.setShape = function (x, y, nb, ns, opts) {
    opts = opts || {};
    if (!M.inBounds(x, y)) return G.fail('err.offMap');
    if (ns < 0 || ns > 31 || !VALID[ns]) return G.fail('err.badShape');
    var i = y * W + x;
    if (nb === base[i] && ns === slope[i]) return G.ok(0, { changed: false, steps: 0 });
    if (nb < 0) return G.fail('err.tooLow');
    var newMax = nb + MAXRISE[ns] * STEP;
    if (newMax > C.MAX_LAND_Z) return G.fail('err.tooHigh');
    if (!opts.ignoreOwnership && own[i] !== 1) return M.ownFail(x, y);
    var oldMax = base[i] + MAXRISE[slope[i]] * STEP, oldMin = base[i];
    var l = els[i];
    if (l && !opts.force) {
      for (var k = 0; k < l.length; k++) {
        var e = l[k];
        if (e.top <= oldMin && e.z < oldMin) {       // underground element
          if (e.top > nb) return G.fail('err.obstructed', null, { blocker: e });
        } else if (e.z <= oldMax) {                  // rests on the surface
          return G.fail('err.terrainSupports', null, { blocker: e });
        } else if (e.z < newMax) {                   // elevated, land would rise into it
          return G.fail('err.obstructed', null, { blocker: e });
        }
      }
    }
    var ro = RISE[slope[i]], rn = RISE[ns], steps = 0;
    for (var c = 0; c < 4; c++) steps += Math.abs((nb + rn[c] * STEP) - (oldMin + ro[c] * STEP)) / STEP;
    if (opts.test) return G.ok(0, { changed: true, steps: steps });
    base[i] = nb;
    slope[i] = ns;
    if (newMax > M.maxTop) M.maxTop = newMax;
    M.changed(x, y, x, y, true, false);
    return G.ok(0, { changed: true, steps: steps });
  };

  /**
   * Shape a tile would have after moving corner c by `delta` land steps
   * (+1 / -1), dragging the other corners along only as far as needed to
   * keep the tile a valid shape. Does not mutate.
   * @returns {{base, slope}}
   */
  M.shapeAfterCorner = function (x, y, c, delta) {
    var i = y * W + x, h = M.cornersInto(i, [0, 0, 0, 0]);
    var a1 = (c + 1) & 3, a2 = (c + 3) & 3, o = (c + 2) & 3;
    h[c] += delta * STEP;
    if (delta > 0) {
      if (h[a1] < h[c] - STEP) h[a1] = h[c] - STEP;
      if (h[a2] < h[c] - STEP) h[a2] = h[c] - STEP;
      if (h[o] < h[c] - 2 * STEP) h[o] = h[c] - 2 * STEP;
    } else {
      if (h[a1] > h[c] + STEP) h[a1] = h[c] + STEP;
      if (h[a2] > h[c] + STEP) h[a2] = h[c] + STEP;
      if (h[o] > h[c] + 2 * STEP) h[o] = h[c] + 2 * STEP;
    }
    var s = M.shapeFromCorners(h[0], h[1], h[2], h[3]);
    if (!s) {
      // Opposite corner two steps away without both neighbours in between:
      // pull the opposite corner one step closer.
      h[o] += delta > 0 ? STEP : -STEP;
      s = M.shapeFromCorners(h[0], h[1], h[2], h[3]);
    }
    return s || { base: base[i], slope: slope[i] };
  };

  /**
   * Raise (delta > 0) or lower (delta < 0) one corner of one tile by ONE land
   * step; only the sign of delta is used. Call it again for more steps.
   */
  M.raiseCorner = function (x, y, c, delta, opts) {
    if (!M.inBounds(x, y)) return G.fail('err.offMap');
    var s = M.shapeAfterCorner(x, y, c, delta > 0 ? 1 : -1);
    return M.setShape(x, y, s.base, s.slope, opts);
  };
  /** Raise or lower a whole tile by `delta` land steps, keeping its slope. */
  M.raiseTile = function (x, y, delta, opts) {
    if (!M.inBounds(x, y)) return G.fail('err.offMap');
    var i = y * W + x;
    return M.setShape(x, y, base[i] + delta * STEP, slope[i], opts);
  };
  /** Flatten a tile at height z (zu). */
  M.flattenTile = function (x, y, z, opts) { return M.setShape(x, y, z, 0, opts); };

  /** Set the water level (zu; 0 removes water). Water shows where level > base. */
  M.setWater = function (x, y, level, opts) {
    opts = opts || {};
    if (!M.inBounds(x, y)) return G.fail('err.offMap');
    var i = y * W + x;
    if (level < 0 || level > C.MAX_LAND_Z) return G.fail('err.tooHigh');
    if (!opts.ignoreOwnership && own[i] !== 1) return M.ownFail(x, y);
    if (water[i] === level) return G.ok(0, { changed: false });
    var l = els[i];
    if (l && level > base[i] && !opts.force) {
      for (var k = 0; k < l.length; k++) {
        if (l[k].z < level && (l[k].top > base[i] || l[k].z >= base[i])) return G.fail('err.obstructed', null, { blocker: l[k] });
      }
    }
    if (opts.test) return G.ok(0, { changed: true });
    water[i] = level;
    if (level > M.maxTop) M.maxTop = level;
    M.changed(x, y, x, y, true, false);
    return G.ok(0, { changed: true });
  };

  // Shared body of the per-tile property setters. `owned`: the tile must be
  // owned (unless opts.ignoreOwnership); `valid(v)`: is v an acceptable value.
  function setProp(arr, x, y, v, opts, owned, valid) {
    if (!M.inBounds(x, y)) return G.fail('err.offMap');
    if (!valid(v)) return G.fail('err.badValue');
    var i = y * W + x;
    if (owned && !(opts && opts.ignoreOwnership) && own[i] !== 1) return M.ownFail(x, y);
    if (arr[i] === v) return G.ok(0, { changed: false });
    if (opts && opts.test) return G.ok(0, { changed: true });
    arr[i] = v;
    M.changed(x, y, x, y, true, false);
    return G.ok(0, { changed: true });
  }
  function validSurface(v) { return !!M.surfaceTypes[v]; }
  function validEdge(v) { return !!M.edgeTypes[v]; }
  function validOwn(v) { return v === 0 || v === 1 || v === 2 || v === 3 || v === 4; }
  /** Set the surface type of an owned tile (a registered surface id). */
  M.setSurface = function (x, y, id, opts) { return setProp(surf, x, y, id, opts, true, validSurface); };
  /** Set the cliff-face type of an owned tile (a registered edge id). */
  M.setEdge = function (x, y, id, opts) { return setProp(edge, x, y, id, opts, true, validEdge); };
  /** Ownership: G.C.OWN_NONE / OWN_OWNED / OWN_FOR_SALE / OWN_RIGHTS_SALE / OWN_RIGHTS. No ownership check (it IS the ownership). */
  M.setOwnership = function (x, y, v, opts) { return setProp(own, x, y, v, opts, false, validOwn); };
  /**
   * Ownership of an inclusive tile rectangle (clamped to the map).
   * @returns {{ok, err, changed: number}} changed = tiles whose value changes
   */
  M.setOwnershipRect = function (x0, y0, x1, y1, v, opts) {
    if (!validOwn(v)) return G.fail('err.badValue');
    var n = 0;
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1);
    M.batch(function () {
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) if (setProp(own, x, y, v, opts, false, validOwn).changed) n++;
    });
    return G.ok(0, { changed: n });
  };

  // ---------------------------------------------------------------- elements
  // An element is a plain object {t, z, top, ...} stored in the tile's list,
  // which is kept sorted by z. `t` is the registered type name, z the base
  // height and top the clearance top (exclusive), both in zu.
  M.elementTypes = {};
  /**
   * Register an element type.
   * @param {string} t  type name, e.g. "path", "ex.marker"
   * @param {object} def
   * @param {string} [def.category]  "scenery" | "path" | "ride" | "shop" | "misc";
   *        drives the see-through / hide view options and generic tools
   * @param {boolean} [def.solid=true]  false: never blocks other elements
   * @param {(el, query) => boolean} [def.coexist]  return true to allow the
   *        queried placement {t, z0, z1, x, y} to overlap this element
   * @param {(x, y, el, opts) => {ok, cost, err}} [def.remove]  player-style
   *        removal (handles siblings of multi-tile objects and refunds); used
   *        by G.map.demolish
   * @param {string} [def.nameKey]  i18n key of a human-readable name
   */
  M.registerElementType = function (t, def) {
    def = def || {};
    def.t = t;
    if (def.solid === undefined) def.solid = true;
    if (!def.category) def.category = 'misc';
    M.elementTypes[t] = def;
    return def;
  };
  M.elementType = function (t) { return M.elementTypes[t] || null; };

  /** Elements of a tile (shared frozen empty array when none). Do not mutate. */
  M.elementsAt = function (x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return EMPTY;
    return els[y * W + x] || EMPTY;
  };
  /**
   * Insert el into tile (x, y), keeping the list sorted by z. No validation.
   * An element always occupies at least one zu: a missing top, or top <= z,
   * becomes z + 1 (so terrain, water and occupancy checks all see it).
   */
  M.addElement = function (x, y, el) {
    if (!M.inBounds(x, y)) throw new Error('addElement: off map ' + x + ',' + y);
    if (el.top === undefined || el.top <= el.z) el.top = el.z + 1;
    var i = y * W + x, l = els[i];
    if (!l) l = els[i] = [];
    var k = l.length;
    while (k > 0 && l[k - 1].z > el.z) k--;
    l.splice(k, 0, el);
    if (el.top > M.maxTop) M.maxTop = el.top;
    M.changed(x, y, x, y, false, true);
    return el;
  };
  /** Remove el from tile (x, y). Structural only (no hooks). Returns true if found. */
  M.removeElement = function (x, y, el) {
    if (!M.inBounds(x, y)) return false;
    var i = y * W + x, l = els[i];
    if (!l) return false;
    var k = l.indexOf(el);
    if (k < 0) return false;
    l.splice(k, 1);
    if (!l.length) els[i] = null;
    M.changed(x, y, x, y, false, true);
    return true;
  };
  /** Call after changing el.z so the tile list stays sorted. */
  M.resortTile = function (x, y) {
    var l = els[y * W + x];
    if (l) l.sort(function (a, b) { return a.z - b.z; });
    M.changed(x, y, x, y, false, true);
  };
  /**
   * First element in the tile matching `match` (type name or predicate) and,
   * if given, base height z.
   */
  M.findElement = function (x, y, match, z) {
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    var l = els[y * W + x];
    if (!l) return null;
    var isFn = typeof match === 'function';
    for (var k = 0; k < l.length; k++) {
      var e = l[k];
      if (z !== undefined && e.z !== z) continue;
      if (isFn ? match(e) : e.t === match) return e;
    }
    return null;
  };
  /** All elements in the tile matching type name or predicate (new array). */
  M.findElements = function (x, y, match) {
    var out = [], l = M.elementsAt(x, y), isFn = typeof match === 'function';
    for (var k = 0; k < l.length; k++) if (isFn ? match(l[k]) : l[k].t === match) out.push(l[k]);
    return out;
  };
  /** Visit every element: fn(el, x, y). Return false from fn to stop. */
  M.forEachElement = function (fn) {
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var l = els[y * W + x];
        if (!l) continue;
        for (var k = 0; k < l.length; k++) if (fn(l[k], x, y) === false) return;
      }
    }
  };

  function ignored(ig, e) {
    if (!ig) return false;
    if (ig === e) return true;
    if (typeof ig === 'function') return !!ig(e);
    if (ig.length !== undefined) return ig.indexOf(e) >= 0;
    return false;
  }
  /**
   * Can the vertical range [z0, z1) of tile (x, y) be occupied? (z1 <= z0
   * asks about the single level z0.)
   * @param {object} [opts]
   * @param {boolean} [opts.ignoreOwnership]  allow unowned land (else owned land, or construction
   *        rights land when the range lies under its ground or clear above it: M.canBuildAt)
   * @param {boolean} [opts.ignoreTerrain]    skip the ground check (things that
   *        follow the surface, such as paths on slopes, pass z0 = tile base)
   * @param {boolean} [opts.underground]      allow ranges entirely below ground
   * @param {boolean} [opts.allowWater]       allow z0 below the water level
   * @param {object|object[]|function} [opts.ignore]  element(s) to disregard
   * @param {string} [opts.t]                 type being placed (for coexist hooks)
   * @returns {{ok, err, blocker?}}  action-style result (cost 0)
   */
  M.checkFree = function (x, y, z0, z1, opts) {
    opts = opts || {};
    if (x < 0 || y < 0 || x >= W || y >= H) return G.fail('err.offMap');
    var i = y * W + x;
    if (!opts.ignoreOwnership && own[i] !== 1 && own[i] !== 4) return G.fail('err.notOwned');
    if (z0 < 0) return G.fail('err.tooLow');
    if (z1 > C.MAX_Z) return G.fail('err.tooHigh');
    // A zero-height query still occupies its own level.
    if (z1 <= z0) z1 = z0 + 0.001;
    // construction rights: over or under the ground only
    if (!opts.ignoreOwnership && own[i] === 4 && !rightsFit(i, z0, z1)) return G.fail('err.rightsOnly');
    if (!opts.ignoreTerrain) {
      var top = base[i] + MAXRISE[slope[i]] * STEP;
      if (z0 < top && !(opts.underground && z1 <= base[i])) return G.fail('err.terrainInWay');
    }
    if (!opts.allowWater && water[i] > base[i] && z0 < water[i] && z1 > base[i]) return G.fail('err.water');
    var l = els[i];
    if (l) {
      var query = null;
      for (var k = 0; k < l.length; k++) {
        var e = l[k];
        if (e.top <= z0 || e.z >= z1) {
          // Zero-height elements still block their own level.
          if (!(e.top === e.z && e.z >= z0 && e.z < z1)) continue;
        }
        if (ignored(opts.ignore, e)) continue;
        var def = M.elementTypes[e.t];
        if (def) {
          if (def.solid === false) continue;
          if (def.coexist) {
            if (!query) query = { t: opts.t || null, z0: z0, z1: z1, x: x, y: y };
            if (def.coexist(e, query)) continue;
          }
        }
        if (clearing) {
          if (yields(x, y, e, def)) continue;
          // (a piece that would give way but may not be removed: its own reason, e.g. a scenario's protected tree)
          if (clearing.why) { var why = clearing.why; clearing.why = null; return G.fail(why.err, why.params, { blocker: e, x: x, y: y }); }
        }
        return G.fail('err.obstructed', null, { blocker: e, x: x, y: y });
      }
    }
    return G.ok(0);
  };
  // ------------------------------------------------- building clears small scenery
  // While the check of a building action runs (M.clearsScenery below), an element whose type says
  // `yields(el)` (small scenery: tile and quarter pieces) and whose own removal is allowed does not
  // block: it is noted in `clearing`, with what its removal costs, and removed when the action is
  // carried out. Walls, big pieces and whatever its remove hook refuses stay blockers.
  var clearing = null;
  G.prefs.define('clearScenery', true, function (v) { return typeof v === 'boolean'; });
  function yields(x, y, e, def) {
    clearing.why = null;
    if (!def || !def.yields || !def.remove || !def.yields(e)) return false;
    for (var n = 0; n < clearing.list.length; n++) if (clearing.list[n].el === e) return true;
    var r = def.remove(x, y, e, { test: true, free: clearing.free, ignoreOwnership: clearing.io });
    if (!r || !r.ok) { if (r && r.err && r.err !== 'err.notOwned' && r.err !== 'err.rightsOnly' && r.err !== 'err.noMoney') clearing.why = r; return false; }
    clearing.list.push({ x: x, y: y, el: e, cost: r.cost || 0 });
    clearing.cost += r.cost || 0;
    return true;
  }
  /**
   * Make a building action clear small scenery: wraps the `check` and `apply` of an action
   * definition (use: G.defineAction(name, M.clearsScenery({...}))). A check that passes only
   * because scenery gives way returns its cost with the removals in it, plus
   *   r.cleared: [{x, y, el, cost}]   what will be removed, with the cost of each (a refund is negative)
   *   r.clearCost                     their sum
   * Off with the player's option `clearScenery` (G.prefs) or with opts.noClear.
   */
  M.clearsScenery = function (def) {
    var check = def.check, apply = def.apply;
    def.check = function (a, opts) {
      if (opts.noClear || !G.prefs.get('clearScenery')) return check(a, opts);
      var prev = clearing, mine = clearing = { list: [], cost: 0, io: !!opts.ignoreOwnership, free: !!opts.free }, r;
      try { r = check(a, opts); } finally { clearing = prev; }
      if (r && r.ok && mine.list.length) { r.cost += mine.cost; r.cleared = mine.list; r.clearCost = mine.cost; }
      return r;
    };
    def.apply = function (a, r, opts) {
      if (r.cleared) M.clearList(r.cleared);
      return apply(a, r, opts);
    };
    return def;
  };
  /** Remove what a check noted in r.cleared (already paid for by the action that asked). */
  M.clearList = function (list) {
    for (var n = 0; n < list.length; n++) {
      var it = list[n];
      if (M.elementsAt(it.x, it.y).indexOf(it.el) >= 0) M.demolish(it.x, it.y, it.el, { free: true, ignoreOwnership: true });
    }
  };
  /** Boolean form of checkFree. */
  M.isFree = function (x, y, z0, z1, opts) { return M.checkFree(x, y, z0, z1, opts).ok; };
  /** checkFree over a rectangle of tiles; returns the first failure (with x, y). */
  M.checkFreeRect = function (x0, y0, w, h, z0, z1, opts) {
    for (var y = y0; y < y0 + h; y++) {
      for (var x = x0; x < x0 + w; x++) {
        var r = M.checkFree(x, y, z0, z1, opts);
        if (!r.ok) { r.x = x; r.y = y; return r; }
      }
    }
    return G.ok(0);
  };

  /**
   * Player-style removal of an element through its type's `remove` hook
   * (bulldozer tools, auto-clearing). Returns {ok, cost, err}; cost may be
   * negative (refund). Honours opts.test.
   */
  M.demolish = function (x, y, el, opts) {
    var def = M.elementTypes[el.t];
    if (!def || !def.remove) return G.fail('err.notRemovable');
    return def.remove(x, y, el, opts || {});
  };

  // ------------------------------------------------------ multi-tile helpers
  /**
   * Footprint size after rotating a w x h object to face `dir` (0..3):
   * odd directions swap the sides.
   */
  M.rotSize = function (w, h, dir) { return (dir & 1) ? { w: h, h: w } : { w: w, h: h }; };
  /** View-space tile coordinates of map tile (x, y) under view rotation rot (0..3). */
  M.viewTu = function (x, y, rot) { return rot === 0 ? x : rot === 1 ? y : rot === 2 ? -x - 1 : -y - 1; };
  M.viewTv = function (x, y, rot) { return rot === 0 ? y : rot === 1 ? -x - 1 : rot === 2 ? -y - 1 : x; };

  /**
   * Column-strip ownership for a multi-tile object, for all four rotations.
   * A big sprite is drawn as vertical strips, one per half tile column; each
   * strip is drawn by the footprint tile nearest the camera in that column.
   * @param {{x, y}[]} tiles  the footprint (any shape)
   * @returns {number[]} one 16-bit value per tile: 4 bits per rotation r at
   *   bit offset 4r: 1 = draws its left half column, 2 = draws its right half
   *   column, 4 = that left strip extends to the sprite's left edge, 8 = the
   *   right strip extends to the sprite's right edge.
   */
  M.footprintStrips = function (tiles) {
    var out = [], n = tiles.length, i, rot;
    for (i = 0; i < n; i++) out.push(0);
    for (rot = 0; rot < 4; rot++) {
      var best = {}, cmin = Infinity, cmax = -Infinity, c;
      for (i = 0; i < n; i++) {
        var tu = M.viewTu(tiles[i].x, tiles[i].y, rot), tv = M.viewTv(tiles[i].x, tiles[i].y, rot), d = tu + tv;
        for (var side = 0; side < 2; side++) {
          c = tu - tv - 1 + side;                  // side 0 = left half, 1 = right half
          if (!best[c] || d > best[c].d) best[c] = { i: i, d: d, side: side };
          if (c < cmin) cmin = c;
          if (c > cmax) cmax = c;
        }
      }
      for (var key in best) {
        var b = best[key], bits = b.side === 0 ? 1 : 2;
        if (Number(key) === cmin) bits |= 4;
        if (Number(key) === cmax) bits |= 8;
        out[b.i] |= bits << (rot * 4);
      }
    }
    return out;
  };

  /**
   * Place one part element per footprint tile. Each part is a shallow copy
   * of `proto` plus the standard multi-tile fields used by view.drawFootprint:
   *   ox, oy   offset of this tile from the footprint's bounding min corner
   *   fw, fh   size of the footprint's bounding rectangle in map tiles
   *   strips   column-strip ownership (see footprintStrips)
   * A tile entry may carry its own z / top: {x, y, z, top}; such parts also
   * get fz = proto.z so the sprite keeps one common anchor height.
   * @param {{x, y, z?, top?}[]} tiles  footprint tiles (any shape)
   * @returns {object[]} the parts, in the order of `tiles`
   */
  M.addFootprint = function (tiles, proto) {
    var parts = [], x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, i;
    for (i = 0; i < tiles.length; i++) {
      if (tiles[i].x < x0) x0 = tiles[i].x;
      if (tiles[i].y < y0) y0 = tiles[i].y;
      if (tiles[i].x > x1) x1 = tiles[i].x;
      if (tiles[i].y > y1) y1 = tiles[i].y;
    }
    var strips = M.footprintStrips(tiles);
    M.batch(function () {
      for (i = 0; i < tiles.length; i++) {
        var t = tiles[i], el = G.util.assign({}, proto);
        el.ox = t.x - x0; el.oy = t.y - y0; el.fw = x1 - x0 + 1; el.fh = y1 - y0 + 1; el.strips = strips[i];
        if (t.z !== undefined) { el.fz = proto.z; el.z = t.z; el.top = t.top !== undefined ? t.top : t.z + (proto.top - proto.z); }
        parts.push(M.addElement(t.x, t.y, el));
      }
    });
    return parts;
  };
  /** addFootprint for the full rectangle [x0, x0+w) x [y0, y0+h). */
  M.addRect = function (x0, y0, w, h, proto) {
    var tiles = [];
    for (var oy = 0; oy < h; oy++) for (var ox = 0; ox < w; ox++) tiles.push({ x: x0 + ox, y: y0 + oy });
    return M.addFootprint(tiles, proto);
  };
  /**
   * Remove every element matching `match` (predicate) inside the bounding
   * rectangle of the footprint that the given part belongs to (match on the
   * object's id). Returns the number removed.
   */
  M.removeRect = function (x, y, part, match) {
    var x0 = x - (part.ox || 0), y0 = y - (part.oy || 0), w = part.fw || 1, h = part.fh || 1, n = 0;
    M.batch(function () {
      for (var ty = y0; ty < y0 + h; ty++) {
        for (var tx = x0; tx < x0 + w; tx++) {
          var l = M.elementsAt(tx, ty);
          for (var k = l.length - 1; k >= 0; k--) {
            if (match(l[k])) { M.removeElement(tx, ty, l[k]); n++; }
          }
        }
      }
    });
    return n;
  };

  // ------------------------------------------------------------------ module
  G.registerModule({
    name: 'map',
    init: function (state, scenario) {
      // A scenario may supply a ready-made map object (same shape as
      // state.map) or a generator(state, scenario) function; otherwise the
      // default sandbox generator from 16-mapgen.js is used.
      if (scenario && scenario.map) {
        state.map = G.util.clone(scenario.map);
        bind(state);
      } else if (scenario && typeof scenario.generator === 'function') {
        scenario.generator(state, scenario);
        bind(state);
      } else if (G.mapgen && G.mapgen.sandbox) {
        G.mapgen.sandbox(state, scenario || {});
        bind(state);
      } else {
        M.create(state, (scenario && scenario.mapSize) || C.DEFAULT_MAP, 0, { own: 1 });
      }
    },
    load: function (state) {
      bind(state);
      G.events.emit('mapReset');
    },
  });

  G.i18n.add({
    en: {
      'surface.grass': 'Grass', 'surface.meadow': 'Meadow', 'surface.sand': 'Sand',
      'surface.dirt': 'Dirt', 'surface.rock': 'Rock', 'surface.snow': 'Snow',
      'edge.earth': 'Earth', 'edge.rock': 'Rock face', 'edge.brick': 'Brick wall', 'edge.timber': 'Timber wall',
      'surface.redsoil': 'Red soil', 'surface.checker': 'Checkerboard', 'surface.clumps': 'Grass tufts', 'surface.ice': 'Ice',
      'edge.ice': 'Ice face',
    },
    zh: {
      'surface.grass': '草地', 'surface.meadow': '草甸', 'surface.sand': '沙地',
      'surface.dirt': '泥土', 'surface.rock': '岩石', 'surface.snow': '雪地',
      'edge.earth': '土坡', 'edge.rock': '岩壁', 'edge.brick': '砖墙', 'edge.timber': '木墙',
      'surface.redsoil': '红土', 'surface.checker': '棋盘格', 'surface.clumps': '草丛', 'surface.ice': '冰面',
      'edge.ice': '冰崖',
    },
  });
})();
