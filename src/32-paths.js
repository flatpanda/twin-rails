// 32-paths.js -- footpaths, queue lines, path items, litter and the park
// entrance (G.paths). Sim half; drawing and tools live in 32-paths.ui.js,
// routing in 33-nav.js, walker movement in 34-walk.js.
// SIM LAYER: no DOM access.
//
// A path element (one per tile and level, stored in the tile's element list):
//   { t: 'path', z, top,
//     kind: 'path' | 'queue',
//     style: <content id, kind 'path'>,
//     slope: -1 flat, or 0..3: the path rises toward that direction and z is
//            its LOW end (the high end is z + 2),
//     con:   bits 0..3  connected to the path in direction d (walkable link)
//            bits 4..7  visual link to a non-path thing (ride entrance hut)
//            bits 8..11 corner c is paved (plaza fill; drawing only)
//     gate, gd:   entrance id and inward direction (park entrance tiles only)
//     item, side: path item content id and the edge it stands at
//     broken: 1   the item is vandalised      fill: n   litter in a bin
//     occ: bits   occupied bench seats        lit, vom: litter / vomit amount
//   }
// Optional fields are absent when unused, so saves stay small.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, C = G.C, DX = G.DX, DY = G.DY;
  var STEP = C.LAND_STEP;
  var CLEAR = 4;                 // clearance above a flat path (zu)
  var GATE_CLEAR = 10;           // clearance kept for the entrance arch
  var SUPPORT_COST = 300;        // cents per zu of support under a raised tile
  var BORE_COST = 2400;          // cents for the bore of a tile in a tunnel; a cutting: SUPPORT_COST per zu dug
  var OPEN = 0, CUT = 1, TUNNEL = 2;      // how a path tile lies to the land (P.landClass), as track has it
  var REFUND = 0.5;
  var LITTER_MAX = 4, VOMIT_MAX = 2, BIN_CAP = 10;
  var SLOPE_DIR = { 3: 0, 6: 1, 12: 2, 9: 3 };   // terrain slope code -> rise direction
  var DIR_SLOPE = [3, 6, 12, 9];
  var QUEUE = 'queue';

  // ------------------------------------------------------------------ content
  function style(id, kind, cost, col, kerb, pattern, research) {
    var d = { id: id, kind: kind, nameKey: 'path.style.' + id, cost: cost, col: col, kerb: kerb, pattern: pattern };
    if (research) d.research = research;
    G.content.register('path', d);
  }
  style('tarmac', 'path', 1200, '#7d8590', '#5f6670', 'plain');
  style('paving', 'path', 1500, '#d9cfb8', '#a99f8a', 'slabs');
  style('gravel', 'path', 900, '#c9a877', '#9c7f55', 'dots');
  style('brick', 'path', 1800, '#c8684e', '#8f4635', 'bricks');
  style('boardwalk', 'path', 1600, '#b98d5a', '#86623b', 'planks', { category: 'scenery', tier: 1 });
  style('mosaic', 'path', 2400, '#6fb7c9', '#3d7f93', 'checks', { category: 'scenery', tier: 2 });
  style('queueBlue', QUEUE, 1300, '#4f86e0', '#2f5cae', 'queue');
  style('queueRed', QUEUE, 1300, '#e0584f', '#a8362f', 'queue');
  style('queueGreen', QUEUE, 1300, '#4fb26a', '#2f8048', 'queue', { category: 'scenery', tier: 1 });
  style('queueGold', QUEUE, 1700, '#e6b63c', '#a87f1e', 'queue', { category: 'scenery', tier: 2 });

  G.content.register('pathItem', { id: 'bench', nameKey: 'path.item.bench', cost: 5000, seats: 2 });
  G.content.register('pathItem', { id: 'bin', nameKey: 'path.item.bin', cost: 3000, capacity: BIN_CAP });
  G.content.register('pathItem', { id: 'lamp', nameKey: 'path.item.lamp', cost: 4500 });
  // Signs. A signpost tells the guests who pass of rides they cannot see from there (G.guests.signRides);
  // a queue-time board stands where a queue line meets the footpath and shows the wait (P.boardAt).
  G.content.register('pathItem', { id: 'sign', nameKey: 'path.item.sign', cost: 6000 });
  G.content.register('pathItem', { id: 'board', nameKey: 'path.item.board', cost: 9000, atQueue: true });
  // A no-entry sign stands on a side of its tile where the footpath leads on, and guests do not step
  // onto the tile across that side (they may leave it that way; staff ignore it): a one-way link in
  // G.nav (P.banOf). The game refuses a sign that would shut guests in or cut part of the park off.
  G.content.register('pathItem', { id: 'noentry', nameKey: 'path.item.noentry', cost: 4000, barrier: true });

  // ----------------------------------------------------------------- geometry
  /** Height at which el meets its edge d, or -1 when it cannot connect there. */
  function exitZ(el, d) {
    var s = el.slope;
    if (s < 0) return (el.gate && (d & 1) !== (el.gd & 1)) ? -1 : el.z;
    if (d === s) return el.z + STEP;
    if (d === (s ^ 2)) return el.z;
    return -1;
  }
  /**
   * Path element of tile (x, y): the one whose surface is at about z; without z the lowest one that is not in
   * a tunnel (the path a pointer on the land means), and the tunnel only when nothing else is there.
   */
  function at(x, y, z) {
    if (x < 0 || y < 0 || x >= M.W || y >= M.H) return null;
    var i = y * M.W + x, l = M.els[i], deep = null;
    if (!l) return null;
    for (var k = 0; k < l.length; k++) {
      var e = l[k];
      if (e.t !== 'path') continue;
      if (z === undefined || z === null) {
        if (e.top <= M.base[i] && e.z < M.base[i]) { if (!deep) deep = e; continue; }
        return e;
      }
      if (z >= e.z - 0.75 && z <= e.z + (e.slope < 0 ? 0 : STEP) + 0.75) return e;
    }
    return deep;
  }
  /** The path element across edge d of el that meets it at the same height. */
  function nbEl(x, y, el, d) {
    var ez = exitZ(el, d);
    if (ez < 0) return null;
    var nx = x + DX[d], ny = y + DY[d];
    if (nx < 0 || ny < 0 || nx >= M.W || ny >= M.H) return null;
    var l = M.els[ny * M.W + nx];
    if (!l) return null;
    for (var k = 0; k < l.length; k++) if (l[k].t === 'path' && exitZ(l[k], d ^ 2) === ez) return l[k];
    return null;
  }
  /** Surface height of el at world position (wx, wy) inside its tile. */
  function heightAt(el, wx, wy) {
    var s = el.slope;
    if (s < 0) return el.z;
    var fx = wx - Math.floor(wx), fy = wy - Math.floor(wy);
    return el.z + STEP * (s === 0 ? 1 - fy : s === 1 ? fx : s === 2 ? fy : 1 - fx);
  }
  /** Does el lie exactly on the terrain of its tile (no deck, no supports)? */
  function onGround(el, x, y) {
    var i = y * M.W + x, sl = M.slope[i];
    if (el.z !== M.base[i]) return false;
    return el.slope < 0 ? sl === 0 : SLOPE_DIR[sl] === el.slope;
  }

  /**
   * How el lies to the land of its tile: OPEN (on it or above), CUT (in a cutting: below the surface, open
   * to the sky) or TUNNEL (the whole tile, headroom included, below the lowest corner of the land). It
   * cannot change afterwards: the map refuses to move land a path rests in or lies under.
   */
  function landClass(el, x, y) {
    var i = y * M.W + x;
    if (el.gate || el.z >= M.maxZ(x, y) || onGround(el, x, y)) return OPEN;
    return el.top <= M.base[i] ? TUNNEL : CUT;
  }

  // -------------------------------------------------------------- derived data
  var nPaths = 0, dirty = {}, nDirty = 0, items = {}, nItems = 0, nBroken = 0, spawnCache = null;
  var linkProviders = [];
  function key(x, y, z) { return (z * 128 + y) * 128 + x; }
  function unkey(k) { return { x: k % 128, y: Math.floor(k / 128) % 128, z: Math.floor(k / 16384) }; }
  function touch(x, y) {
    spawnCache = null;
    if (G.nav && G.nav.touch) G.nav.touch(x, y);
  }
  function setDirty(x, y, el) {
    var k = key(x, y, el.z), d = (el.lit | 0) + (el.vom | 0) > 0;
    if (d && !dirty[k]) { dirty[k] = 1; nDirty++; } else if (!d && dirty[k]) { delete dirty[k]; nDirty--; }
  }
  function rebuildIndex() {
    nPaths = 0; dirty = {}; nDirty = 0; items = {}; nItems = 0; nBroken = 0; spawnCache = null; parkTiles = -1;
    M.forEachElement(function (el, x, y) {
      if (el.t !== 'path') return;
      nPaths++;
      if (el.lit || el.vom) { dirty[key(x, y, el.z)] = 1; nDirty++; }
      if (el.item) { items[key(x, y, el.z)] = 1; nItems++; if (el.broken) nBroken++; }
    });
  }

  // ------------------------------------------------------------- connectivity
  // Footpaths connect to every neighbour that meets them at the same height.
  // A queue tile keeps at most two links, so parallel queue lanes laid side
  // by side stay separate lines (the order of building decides, as players
  // of the genre expect). Links are therefore state, kept in el.con.
  function conCount(el) {
    var c = (el.con | (el.con >> 4)) & 15;
    return (c & 1) + ((c >> 1) & 1) + ((c >> 2) & 1) + ((c >> 3) & 1);
  }
  function mayLink(a, b) {
    return !(a.kind === QUEUE && conCount(a) >= 2) && !(b.kind === QUEUE && conCount(b) >= 2);
  }
  function link(x, y, el, d, nb) {
    el.con |= 1 << d;
    nb.con |= 1 << (d ^ 2);
    touch(x, y); touch(x + DX[d], y + DY[d]);
  }
  /** Give el every link it may have. prefer: direction tried first (drag predecessor). */
  function fill(x, y, el, prefer) {
    var cands = [], d;
    for (d = 0; d < 4; d++) if (!((el.con >> d) & 1) && nbEl(x, y, el, d)) cands.push(d);
    while (cands.length) {
      var best = 0, bestR = 1e9, first = -1;
      for (d = 0; d < 4; d++) if ((el.con >> d) & 1) { first = d; break; }
      for (var k = 0; k < cands.length; k++) {
        d = cands[k];
        var r = d * 0.1;
        if (el.kind === QUEUE) {
          r += d === prefer ? 0 : nbEl(x, y, el, d).kind === QUEUE ? 10 : 20;
          if (first >= 0 && d === (first ^ 2)) r -= 5;      // straight on before a turn
        }
        if (r < bestR) { bestR = r; best = k; }
      }
      d = cands[best];
      cands.splice(best, 1);
      var nb = nbEl(x, y, el, d);
      if (mayLink(el, nb)) link(x, y, el, d, nb);
    }
  }
  /**
   * A queue line is being continued from the queue tile in direction `prefer`
   * of the new tile el. When that tile is full and one of its two links goes
   * to a plain footpath that merely lay beside it, that link gives way to the
   * line: of two footpath links the one straight behind stays. Without this a
   * line laid past an existing path stopped there, and the rest of it led
   * nowhere. Returns the tile the footpath stood on ({x, y}) or null.
   */
  function makeRoom(x, y, el, prefer) {
    if (el.kind !== QUEUE || prefer === undefined || prefer < 0) return null;
    var a = nbEl(x, y, el, prefer);
    if (!a || a.kind !== QUEUE || conCount(a) < 2) return null;
    var ax = x + DX[prefer], ay = y + DY[prefer], drop = -1;
    for (var d = 0; d < 4; d++) {
      if (!((a.con >> d) & 1)) continue;
      var o = nbEl(ax, ay, a, d);
      if (!o || o.kind === QUEUE) continue;            // the line itself
      if (drop < 0 || d !== prefer) drop = d;          // `prefer` seen from a: straight on behind it
    }
    if (drop < 0) return null;
    var f = nbEl(ax, ay, a, drop);
    a.con &= ~(1 << drop);
    f.con &= ~(1 << (drop ^ 2));
    touch(ax, ay); touch(ax + DX[drop], ay + DY[drop]);
    return { x: ax + DX[drop], y: ay + DY[drop] };
  }
  /** Drop all links of el; returns the former neighbours [{x, y, el}]. */
  function unlinkAll(x, y, el) {
    var out = [];
    for (var d = 0; d < 4; d++) {
      if (!((el.con >> d) & 1)) continue;
      var nb = nbEl(x, y, el, d);
      if (nb) {
        nb.con &= ~(1 << (d ^ 2));
        out.push({ x: x + DX[d], y: y + DY[d], el: nb });
        touch(x + DX[d], y + DY[d]);
      }
    }
    el.con &= ~15;
    touch(x, y);
    return out;
  }
  /**
   * Path elements put on the map behind our back (M.addElement in tests or
   * hand-made scenario data) have no links yet: adopt them all.
   */
  function adoptAll() {
    var raw = [];
    M.forEachElement(function (el, x, y) {
      if (el.t !== 'path' || el.con !== undefined) return;
      el.con = 0;
      if (el.slope === undefined) el.slope = -1;
      if (!el.kind) el.kind = 'path';
      nPaths++;
      raw.push({ x: x, y: y, el: el });
    });
    M.batch(function () {
      for (var i = 0; i < raw.length; i++) fill(raw[i].x, raw[i].y, raw[i].el, -1);
      for (i = 0; i < raw.length; i++) derive(raw[i].x, raw[i].y);
    });
    return raw.length;
  }
  function linkAt(x, y, z, d) {
    for (var i = 0; i < linkProviders.length; i++) if (linkProviders[i](x, y, z, d)) return true;
    return false;
  }
  /** Bits 4..7 of el.con: edges that a link provider (ride hut) accepts. */
  function linkBits(x, y, el) {
    var lnk = 0;
    for (var d = 0; d < 4 && linkProviders.length; d++) {
      if ((el.con >> d) & 1) continue;
      var ez = exitZ(el, d);
      if (ez >= 0 && linkAt(x + DX[d], y + DY[d], ez, d ^ 2)) lnk |= 1 << d;
    }
    return lnk;
  }
  function flatPath(e) { return e && e.slope < 0 && e.kind !== QUEUE && !e.gate; }
  /** Recompute the link and corner bits (and item sides) of the 3 x 3 block around (cx, cy). */
  function derive(cx, cy) {
    for (var y = cy - 1; y <= cy + 1; y++) {
      for (var x = cx - 1; x <= cx + 1; x++) {
        if (x < 0 || y < 0 || x >= M.W || y >= M.H) continue;
        var l = M.els[y * M.W + x];
        if (!l) continue;
        for (var k = 0; k < l.length; k++) {
          var el = l[k];
          if (el.t !== 'path') continue;
          var c = el.con & 15, lnk = linkBits(x, y, el), cor = 0, d, cc;
          if (flatPath(el)) {
            for (cc = 0; cc < 4; cc++) {
              var e1 = (cc + 3) & 3, e2 = cc;
              if (!((c >> e1) & 1) || !((c >> e2) & 1)) continue;
              var a = nbEl(x, y, el, e1), b = nbEl(x, y, el, e2);
              if (flatPath(a) && flatPath(b) && ((a.con >> e2) & 1) && ((b.con >> e1) & 1)) cor |= 1 << cc;
            }
          }
          el.con = c | (lnk << 4) | (cor << 8);
          if (el.item && (((c | lnk) >> el.side) & 1)) {
            for (d = 0; d < 4; d++) if (!(((c | lnk) >> d) & 1)) { el.side = d; break; }
          }
        }
      }
    }
    M.changed(Math.max(0, cx - 1), Math.max(0, cy - 1), Math.min(M.W - 1, cx + 1), Math.min(M.H - 1, cy + 1), false, true);
  }

  // ------------------------------------------------------------------- module
  var P = G.paths = {
    STEP: STEP, CLEAR: CLEAR, LITTER_MAX: LITTER_MAX, VOMIT_MAX: VOMIT_MAX, BIN_CAP: BIN_CAP,
    at: at,
    exitZ: exitZ,
    heightAt: heightAt,
    onGround: onGround,
    OPEN: OPEN, CUT: CUT, TUNNEL: TUNNEL,
    landClass: landClass,
    /** Is a person at height z on tile (x, y) inside a tunnel (out of sight unless the underground view is on)? */
    hidden: function (x, y, z) {
      if (x < 0 || y < 0 || x >= M.W || y >= M.H) return false;
      return z + CLEAR <= M.base[y * M.W + x] + 0.75;
    },
    /** The linked neighbour of el in direction d (or null). */
    neighbour: function (x, y, el, d) { return ((el.con >> d) & 1) ? nbEl(x, y, el, d) : null; },
    /** Linked neighbours of the path at (x, y, z): [{x, y, z, dir, el}]. */
    neighbours: function (x, y, z) {
      var el = at(x, y, z), out = [];
      if (!el) return out;
      if (el.con === undefined) adoptAll();
      for (var d = 0; d < 4; d++) {
        if (!((el.con >> d) & 1)) continue;
        var nb = nbEl(x, y, el, d);
        if (nb) out.push({ x: x + DX[d], y: y + DY[d], z: nb.z, dir: d, el: nb });
      }
      return out;
    },
    /** Style definitions of one kind ('path' | 'queue') the player may build now. */
    styles: function (kind) {
      return G.content.list('path').filter(function (d) { return d.kind === kind && G.content.available('path', d.id); });
    },
    count: function () { return nPaths; },
    /**
     * Other modules make path edges look connected to their own things (ride
     * entrance and exit huts): fn(x, y, z, dir) -> true when the thing in tile
     * (x, y) accepts a path at height z on its edge dir. Call P.refresh(x, y)
     * after placing or removing such a thing.
     */
    addLinkProvider: function (fn) { linkProviders.push(fn); },
    refresh: function (x, y) { derive(x, y); },
    /** Link up path elements that were added with M.addElement directly; returns how many. */
    adoptAll: adoptAll,
  };

  /**
   * The queue line that starts at queue tile (x, y, z) (the tile next to a
   * ride entrance) and runs to its far end.
   * @returns {{tiles: [{x, y, z, dir}], path: {x, y, z} | null}}  tiles in
   *   order from the ride outward (dir: direction toward the previous tile,
   *   -1 for the first); path: the footpath tile joined to the far end.
   */
  P.queueInfo = function (x, y, z) {
    var el = at(x, y, z), tiles = [], seen = {}, from = -1, join = null;
    if (!el || el.kind !== QUEUE) return { tiles: tiles, path: null };
    if (el.con === undefined) adoptAll();
    while (el && tiles.length < 400) {
      var k = key(x, y, el.z);
      if (seen[k]) break;
      seen[k] = 1;
      tiles.push({ x: x, y: y, z: el.z, dir: from });
      var next = null, nd = -1;
      join = null;
      for (var d = 0; d < 4; d++) {
        if (d === from || !((el.con >> d) & 1)) continue;
        var nb = nbEl(x, y, el, d);
        if (!nb) continue;
        if (nb.kind === QUEUE) { if (!next) { next = nb; nd = d; } }
        else if (!join) join = { x: x + DX[d], y: y + DY[d], z: nb.z };
      }
      if (!next) break;
      x += DX[nd]; y += DY[nd]; from = nd ^ 2; el = next;
    }
    return { tiles: tiles, path: join };
  };
  P.queueChain = function (x, y, z) { return P.queueInfo(x, y, z).tiles; };

  // ------------------------------------------------------------------ actions
  function supportCost(x, y, z, slope) {
    var h = z - M.minZ(x, y);
    return h > 0 ? h * SUPPORT_COST : 0;
  }
  /**
   * Lay one path tile. args: {x, y, style, z?, slope?, from?}
   *   no z: ground mode, the path follows the terrain (flat or evenly sloped);
   *   with z: a tile at that height (slope -1 or 0..3), raised on supports
   *   unless it happens to lie on the ground. from: direction toward the tile
   *   laid just before (queue lines link to it first).
   * An existing path at the same place is restyled. opts.ignoreOwnership for
   * setup code.
   */
  P.place = G.defineAction('path.place', M.clearsScenery({
    category: 'construction',
    check: function (a, opts) {
      var def = G.content.get('path', a.style);
      if (!def) return G.fail('err.badValue');
      if (!opts.free && !G.content.available('path', def.id)) return G.fail('path.err.locked');
      var x = a.x, y = a.y;
      if (!M.inBounds(x, y)) return G.fail('err.offMap');
      var i = y * M.W + x, base = M.base[i], sl = M.slope[i], z, slope, ground = true, ug = OPEN;
      if (a.z === undefined || a.z === null) {
        if (M.water[i] > base) return G.fail('err.water');      // before the slope test: a lake bed is seldom even
        if (sl === 0) slope = -1;
        else if (SLOPE_DIR[sl] !== undefined) slope = SLOPE_DIR[sl];
        else return G.fail('path.err.slope');
        z = base;
      } else {
        z = a.z | 0;
        slope = a.slope === undefined || a.slope === null || a.slope < 0 ? -1 : a.slope & 3;
        ground = z === base && (slope < 0 ? sl === 0 : SLOPE_DIR[sl] === slope);
        if (z < 0) return G.fail('err.tooLow');
        // below the surface: in a tunnel when the headroom too is under the lowest corner, else in a cutting
        if (!ground && z < M.maxZ(x, y)) ug = z + CLEAR + (slope < 0 ? 0 : STEP) <= base ? TUNNEL : CUT;
      }
      var top = z + CLEAR + (slope < 0 ? 0 : STEP);
      if (top > C.MAX_Z) return G.fail('err.tooHigh');
      var l = M.elementsAt(x, y), old = null;
      for (var k = 0; k < l.length; k++) {
        var e = l[k];
        if (e.t === 'path' && e.z < top && e.top > z) {
          if (e.z !== z || e.slope !== slope) return G.fail('err.obstructed', null, { blocker: e });
          old = e;
        }
      }
      if (old) {
        if (old.style === def.id) return G.fail('path.err.already');
        if (old.gate && def.kind === QUEUE) return G.fail('path.err.entrance');
        if (!opts.ignoreOwnership && !M.mayAlter(x, y, old)) return M.ownFail(x, y);
        var od = G.content.get('path', old.style);
        return G.ok(Math.max(0, def.cost - Math.round((od ? od.cost : 0) * REFUND)), { z: z, slope: slope, top: old.top, ground: ground, replace: old });
      }
      // (a cutting is open to the sky: nothing may stand on the land it is dug out of)
      var r = ug === TUNNEL ? M.checkFree(x, y, z, top, { underground: true, ignoreOwnership: !!opts.ignoreOwnership, t: 'path' })
        : M.checkFree(x, y, z, ug === CUT ? Math.max(top, M.maxZ(x, y)) : top, { ignoreTerrain: true, allowWater: false, ignoreOwnership: !!opts.ignoreOwnership, t: 'path' });
      if (!r.ok) return r;
      if (ug === CUT && M.water[i] > base) return G.fail('err.water');
      var extra = ground ? 0 : ug === TUNNEL ? BORE_COST : ug === CUT ? Math.max(1, M.maxZ(x, y) - z) * SUPPORT_COST : supportCost(x, y, z, slope);
      return G.ok(def.cost + extra, { z: z, slope: slope, top: top, ground: ground, replace: null, ug: ug });
    },
    apply: function (a, r) {
      var def = G.content.get('path', a.style), x = a.x, y = a.y, el = r.replace;
      M.batch(function () {
        if (el) {
          el.style = def.id;
          if (el.kind !== def.kind) {
            var nbs = unlinkAll(x, y, el);
            el.kind = def.kind;
            if (def.kind === QUEUE && el.item) dropItem(x, y, el);
            fill(x, y, el, a.from === undefined ? -1 : a.from);
            for (var k = 0; k < nbs.length; k++) fill(nbs[k].x, nbs[k].y, nbs[k].el, -1);
          }
        } else {
          el = M.addElement(x, y, { t: 'path', z: r.z, top: r.top, kind: def.kind, style: def.id, slope: r.slope, con: 0 });
          nPaths++;
          el.con = linkBits(x, y, el) << 4;          // a hut next to a new queue tile takes one of its two links
          var freed = makeRoom(x, y, el, a.from);
          fill(x, y, el, a.from === undefined ? -1 : a.from);
          if (freed) derive(freed.x, freed.y);
        }
        touch(x, y);
        derive(x, y);
      });
      r.el = el;
      G.sfx('build', { x: x + 0.5, y: y + 0.5 });
    },
    where: function (a, r) { return { x: a.x + 0.5, y: a.y + 0.5, z: r.z + 1 }; },
  }));

  function dropItem(x, y, el) {
    if (items[key(x, y, el.z)]) { nItems--; if (el.broken) nBroken--; }
    delete items[key(x, y, el.z)];
    delete el.item; delete el.side; delete el.broken; delete el.fill; delete el.occ;
  }
  /** Remove a path tile. args: {x, y, z?} (z: any height on its surface; default: the lowest path). */
  P.remove = G.defineAction('path.remove', {
    category: 'construction',
    check: function (a, opts) {
      var el = at(a.x, a.y, a.z);
      if (!el) return G.fail('err.nothingHere');
      if (el.gate && !opts.force) return G.fail('path.err.entrance');
      if (!opts.ignoreOwnership && !opts.force && !M.mayAlter(a.x, a.y, el)) return M.ownFail(a.x, a.y);
      var def = G.content.get('path', el.style), cost = def ? def.cost : 0;
      if (el.item && !el.broken) { var idef = G.content.get('pathItem', el.item); cost += idef ? idef.cost : 0; }      // as path.removeItem: a smashed item is worth nothing
      return G.ok(-Math.round(cost * REFUND), { el: el, z: el.z });
    },
    apply: function (a, r) {
      var x = a.x, y = a.y, el = r.el;
      M.batch(function () {
        var nbs = unlinkAll(x, y, el);
        if (el.item) dropItem(x, y, el);
        if (el.lit || el.vom) { el.lit = 0; el.vom = 0; setDirty(x, y, el); }
        if (el.gate) forgetEntrance(el.gate);
        M.removeElement(x, y, el);
        nPaths--;
        for (var k = 0; k < nbs.length; k++) fill(nbs[k].x, nbs[k].y, nbs[k].el, -1);
        derive(x, y);
      });
      G.sfx('remove', { x: x + 0.5, y: y + 0.5 });
    },
    where: function (a, r) { return { x: a.x + 0.5, y: a.y + 0.5, z: r.z + 1 }; },
  });

  M.registerElementType('path', {
    category: 'path',
    nameKey: 'path.name',
    remove: function (x, y, el, opts) { return P.remove({ x: x, y: y, z: el.z }, opts); },
  });

  // --------------------------------------------------------------- path items
  /**
   * Place a bench, bin, lamp, signpost or queue-time board on a flat footpath tile. args: {x, y, z?, item, side?}.
   * A board only where a queue line meets the footpath ('path.err.boardQueue').
   */
  P.placeItem = G.defineAction('path.placeItem', {
    category: 'construction',
    check: function (a, opts) {
      var def = G.content.get('pathItem', a.item);
      if (!def) return G.fail('err.badValue');
      if (!opts.free && !G.content.available('pathItem', def.id)) return G.fail('path.err.locked');
      var el = at(a.x, a.y, a.z);
      if (!el) return G.fail('path.err.noPath');
      if (el.kind === QUEUE || el.slope >= 0 || el.gate) return G.fail('path.err.itemFlat');
      if (el.item) return G.fail('path.err.itemHere');
      if (landClass(el, a.x, a.y) === TUNNEL) return G.fail('path.err.itemTunnel');
      if (!opts.ignoreOwnership && !M.mayAlter(a.x, a.y, el)) return M.ownFail(a.x, a.y);
      var c = (el.con | (el.con >> 4)) & 15, side = -1, d;
      if (def.barrier) {
        // on a side where a footpath (not a queue line) leads on: the one asked for, else the first there is
        var ways = 0, nb;
        for (d = 0; d < 4; d++) if (((c >> d) & 1) && (nb = P.neighbour(a.x, a.y, el, d)) && nb.kind !== QUEUE) ways |= 1 << d;
        if (a.side !== undefined && a.side !== null) { if ((ways >> (a.side & 3)) & 1) side = a.side & 3; }
        else for (d = 0; d < 4; d++) if ((ways >> d) & 1) { side = d; break; }
        if (side < 0) return G.fail('path.err.signWay');
        var cut = G.nav && G.nav.wouldCut ? G.nav.wouldCut(a.x, a.y, el.z, side) : 0;
        if (cut) return G.fail(cut === 1 ? 'path.err.signShutsIn' : 'path.err.signCutsOff');
        return G.ok(def.cost, { el: el, side: side, z: el.z });
      }
      for (d = 0; d < 4; d++) if (!((c >> d) & 1)) { side = d; break; }
      if (a.side !== undefined && a.side !== null && !((c >> (a.side & 3)) & 1)) side = a.side & 3;
      if (side < 0) return G.fail('path.err.itemRoom');
      if (def.atQueue && !queuesAt(a.x, a.y, el.z).length) return G.fail('path.err.boardQueue');
      return G.ok(def.cost, { el: el, side: side, z: el.z });
    },
    apply: function (a, r) {
      var el = r.el;
      el.item = a.item; el.side = r.side;
      if (a.item === 'bin') el.fill = 0;
      if (a.item === 'bench') el.occ = 0;
      items[key(a.x, a.y, el.z)] = 1;
      nItems++;
      touch(a.x, a.y);
      M.changed(a.x, a.y, a.x, a.y, false, true);
      G.sfx('build', { x: a.x + 0.5, y: a.y + 0.5 });
    },
    where: function (a, r) { return { x: a.x + 0.5, y: a.y + 0.5, z: r.z + 2 }; },
  });
  /** Remove the item of a path tile. args: {x, y, z?} */
  P.removeItem = G.defineAction('path.removeItem', {
    category: 'construction',
    check: function (a, opts) {
      var el = at(a.x, a.y, a.z);
      if (!el || !el.item) return G.fail('err.nothingHere');
      if (!opts.ignoreOwnership && !M.mayAlter(a.x, a.y, el)) return M.ownFail(a.x, a.y);
      var def = G.content.get('pathItem', el.item);
      return G.ok(-Math.round((def && !el.broken ? def.cost : 0) * REFUND), { el: el, z: el.z });
    },
    apply: function (a, r) {
      dropItem(a.x, a.y, r.el);
      touch(a.x, a.y);
      M.changed(a.x, a.y, a.x, a.y, false, true);
      G.sfx('remove', { x: a.x + 0.5, y: a.y + 0.5 });
    },
    where: function (a, r) { return { x: a.x + 0.5, y: a.y + 0.5, z: r.z + 2 }; },
  });

  /** The rides whose queue line begins at this footpath tile (it is their nav point, G.rides.navPoint). */
  function queuesAt(x, y, z) {
    var R = G.rides, out = [];
    if (!R || !R.list) return out;
    var list = R.list();
    for (var i = 0; i < list.length; i++) {
      var ride = list[i];
      if (!R.isAttraction(ride) || !R.hasQueue(ride)) continue;
      var np = R.navPoint(ride);
      if (np && np.x === x && np.y === y && Math.abs(np.z - z) < 1) out.push(ride);
    }
    return out;
  }
  /**
   * What the queue-time board on this tile shows: for each ride whose queue line begins here
   * {id, line (guests waiting), room (places in the line), wait (ticks until a guest who joins
   * now is on board, by the ride's capacity an hour)}; null when no whole board stands here.
   */
  P.boardAt = function (x, y, z) {
    var el = itemEl(x, y, z, 'board');
    if (!el || el.broken) return null;
    var R = G.rides;
    return queuesAt(x, y, el.z).map(function (ride) {
      var line = R.queueLength(ride), perHour = R.capacityPerHour(ride);
      return { id: ride.id, line: line, room: R.queueCapacity(ride), wait: perHour > 0 ? Math.round(line * R.HOUR / perHour) : 0 };
    });
  };
  /** Does a whole item `id` stand on this tile? */
  P.hasItem = function (x, y, z, id) { var el = itemEl(x, y, z, id); return !!el && !el.broken; };
  function itemEl(x, y, z, id) {
    var el = at(x, y, z);
    return el && el.item === id ? el : null;
  }
  /** The path element here looks different (litter, a bin's fill, a smashed or mended item): nothing else changed. */
  function repaint(x, y) { M.changed(x, y, x, y, false, true, true); }
  /** Item id on the path at (x, y, z), or null. */
  P.itemAt = function (x, y, z) { var el = at(x, y, z); return el && el.item ? el.item : null; };
  /** Free seats (0..2) of the bench here; 0 when there is none or it is broken. */
  P.freeSeats = function (x, y, z) {
    var el = itemEl(x, y, z, 'bench');
    if (!el || el.broken) return 0;
    return 2 - (el.occ & 1) - ((el.occ >> 1) & 1);
  };
  /** Take a seat: returns the seat index (0 | 1) or -1. Pair with stand(). */
  P.sit = function (x, y, z) {
    var el = itemEl(x, y, z, 'bench');
    if (!el || el.broken) return -1;
    var s = !(el.occ & 1) ? 0 : !(el.occ & 2) ? 1 : -1;
    if (s >= 0) el.occ |= 1 << s;
    return s;
  };
  P.stand = function (x, y, z, seat) {
    var el = itemEl(x, y, z, 'bench');
    if (el) el.occ &= ~(1 << seat);
  };
  /** Where a guest sits on seat 0 | 1: {x, y, z, dir} (dir: the way he faces). */
  P.seatPos = function (x, y, z, seat) {
    var el = itemEl(x, y, z, 'bench');
    if (!el) return null;
    var d = el.side, o = seat ? 0.17 : -0.17, px = DX[(d + 1) & 3], py = DY[(d + 1) & 3];
    return { x: x + 0.5 + DX[d] * 0.33 + px * o, y: y + 0.5 + DY[d] * 0.33 + py * o, z: el.z, dir: d ^ 2 };
  };
  /** Drop one piece of litter into the bin here: true when it fitted. */
  P.binUse = function (x, y, z) {
    var el = itemEl(x, y, z, 'bin');
    if (!el || el.broken || el.fill >= BIN_CAP) return false;
    el.fill++;
    if (el.fill === BIN_CAP || el.fill === (BIN_CAP >> 1)) repaint(x, y);
    return true;
  };
  /** Bin fill level 0..1 (or -1: no usable bin). */
  P.binLevel = function (x, y, z) {
    var el = itemEl(x, y, z, 'bin');
    return !el || el.broken ? -1 : el.fill / BIN_CAP;
  };
  /** Staff: empty the bin; returns the amount removed. */
  P.binEmpty = function (x, y, z) {
    var el = itemEl(x, y, z, 'bin');
    if (!el) return 0;
    var n = el.fill;
    el.fill = 0;
    if (n) repaint(x, y);
    return n;
  };
  /**
   * Sides (bit mask 1 << d) across which guests may not step onto this path element: the side its
   * no-entry sign stands on. (A smashed sign still stands in the way: what the game accepted when
   * the sign was placed holds until the sign is removed.)
   */
  P.banOf = function (el) { return el.item === 'noentry' ? 1 << (el.side & 3) : 0; };
  /** Vandalise the item here: true when something was broken. */
  P.breakItem = function (x, y, z) {
    var el = at(x, y, z);
    if (!el || !el.item || el.broken) return false;
    el.broken = 1;
    nBroken++;
    if (el.item === 'bench') el.occ = 0;
    repaint(x, y);
    G.events.emit('pathItemBroken', { x: x, y: y, z: el.z, item: el.item });
    return true;
  };
  /** Staff: repair the item here: true when it was broken. */
  P.repairItem = function (x, y, z) {
    var el = at(x, y, z);
    if (!el || !el.item || !el.broken) return false;
    delete el.broken;
    nBroken--;
    repaint(x, y);
    return true;
  };
  /**
   * Every path item: fn(el, x, y) (return false to stop). Use el.item,
   * el.broken, el.fill, el.occ; do not mutate.
   */
  P.forEachItem = function (fn) {
    var ks = Object.keys(items);
    for (var i = 0; i < ks.length; i++) {
      var p = unkey(+ks[i]), el = at(p.x, p.y, p.z);
      if (el && el.item && fn(el, p.x, p.y) === false) return;
    }
  };
  /**
   * How much of the path furniture is smashed, for the park rating: 0 (all whole) .. 1. A park
   * with a handful of items is judged as if it had SMALL_SET, so one broken bench of three is
   * not a third of the park in ruins.
   */
  P.brokenShare = function () { return nBroken > 0 ? Math.min(1, nBroken / Math.max(SMALL_SET, nItems)) : 0; };
  var SMALL_SET = 12;
  /** Counts for the park rating: {total, broken, benches, bins, lamps, signs, boards, fullBins}. */
  P.itemStats = function () {
    var s = { total: 0, broken: 0, benches: 0, bins: 0, lamps: 0, signs: 0, boards: 0, fullBins: 0 };
    P.forEachItem(function (el) {
      s.total++;
      if (el.broken) s.broken++;
      if (el.item === 'bench') s.benches++; else if (el.item === 'bin') { s.bins++; if (el.fill >= BIN_CAP) s.fullBins++; }
      else if (el.item === 'sign') s.signs++; else if (el.item === 'board') s.boards++; else s.lamps++;
    });
    return s;
  };

  // --------------------------------------------------------- litter and vomit
  /** Drop litter (kind 'litter', default) or vomit (kind 'vomit') on the path here. */
  P.addLitter = function (x, y, z, kind) {
    var el = at(x, y, z);
    if (!el) return false;
    if (kind === 'vomit') el.vom = Math.min(VOMIT_MAX, (el.vom | 0) + 1);
    else el.lit = Math.min(LITTER_MAX, (el.lit | 0) + 1);
    setDirty(x, y, el);
    repaint(x, y);
    return true;
  };
  /** Dirt on the path here: litter pieces + 2 per vomit (0 = clean or no path). */
  P.dirt = function (x, y, z) {
    var el = at(x, y, z);
    return el ? (el.lit | 0) + 2 * (el.vom | 0) : 0;
  };
  /** Staff: sweep the tile; returns the dirt removed. */
  P.clean = function (x, y, z) {
    var el = at(x, y, z);
    if (!el || !(el.lit || el.vom)) return 0;
    var n = (el.lit | 0) + 2 * (el.vom | 0);
    delete el.lit; delete el.vom;
    setDirty(x, y, el);
    repaint(x, y);
    return n;
  };
  /** Positions of all dirty path tiles: [{x, y, z}] (new array). */
  P.dirtyTiles = function () {
    var ks = Object.keys(dirty), out = [];
    for (var i = 0; i < ks.length; i++) out.push(unkey(+ks[i]));
    return out;
  };
  /**
   * Park-wide litter for the park rating: 0 (spotless) .. 1 (a third of all path tiles are dirty).
   * A small park is judged as if it had SMALL_PARK tiles more: six dirty tiles of thirty are a job
   * for a broom (0.26), not a filthy park (0.6 by the bare share).
   */
  P.litterLevel = function () { var c = inPark(); return c.tiles ? Math.min(1, 3 * c.dirty / (c.tiles + SMALL_PARK)) : 0; };
  var SMALL_PARK = 40;
  /** Park-wide cleanliness in detail: {tiles, dirty, ratio (0 = spotless)}; only footpaths on owned land count. */
  P.dirtiness = function () {
    var c = inPark();
    return { tiles: c.tiles, dirty: c.dirty, ratio: c.tiles ? c.dirty / c.tiles : 0 };
  };
  // The access road is not the park's to sweep: tiles outside the park's land (owned, or held
  // with construction rights) are left out.
  var parkTiles = -1;              // derived: path tiles on the park's land, -1 = count again
  function inPark() {
    if (parkTiles < 0) {
      parkTiles = 0;
      M.forEachElement(function (el, x, y) { if (el.t === 'path' && M.inPark(x, y)) parkTiles++; });
    }
    var d = 0;
    for (var k in dirty) { var q = unkey(+k); if (M.inPark(q.x, q.y)) d++; }
    return { tiles: parkTiles, dirty: d };
  }
  G.events.on('mapChanged', function () { parkTiles = -1; });
  G.events.on('mapReset', function () { parkTiles = -1; });

  // ----------------------------------------------------------- park entrance
  function forgetEntrance(id) {
    var list = G.state.paths.entrances;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { list.splice(i, 1); break; }
    if (G.nav && G.nav.reset) G.nav.reset();
  }
  /**
   * Put the park gate on tile (x, y); dir points INTO the park. The tile gets
   * a flat footpath (style, default tarmac) unless it has one. Normally the
   * tile is the first one outside the owned land. args: {x, y, dir, style?}
   * Free of charge; meant for setup code and scenario editors.
   */
  P.placeEntrance = G.defineAction('path.placeEntrance', {
    category: 'construction',
    check: function (a) {
      var x = a.x, y = a.y;
      if (!M.inBounds(x, y)) return G.fail('err.offMap');
      var el = at(x, y), z = M.minZ(x, y);
      if (el) {
        if (el.gate) return G.fail('path.err.itemHere');
        if (el.slope >= 0 || !onGround(el, x, y)) return G.fail('path.err.gateSpot');
      } else if (!M.isFlat(x, y) || M.waterZ(x, y)) return G.fail('path.err.gateSpot');
      var r = M.checkFree(x, y, z, z + GATE_CLEAR, { ignoreTerrain: true, ignoreOwnership: true, ignore: el, t: 'path' });
      if (!r.ok) return r;
      if (!G.content.get('path', a.style || 'tarmac')) return G.fail('err.badValue');
      return G.ok(0, { z: z, el: el });
    },
    apply: function (a, r) {
      var x = a.x, y = a.y, el = r.el, dir = a.dir & 3, id = G.newId();
      M.batch(function () {
        var nbs = [];
        if (el) { nbs = unlinkAll(x, y, el); if (el.item) dropItem(x, y, el); el.kind = 'path'; el.top = r.z + GATE_CLEAR; }
        else {
          el = M.addElement(x, y, { t: 'path', z: r.z, top: r.z + GATE_CLEAR, kind: 'path', style: a.style || 'tarmac', slope: -1, con: 0 });
          nPaths++;
        }
        el.gate = id; el.gd = dir;
        touch(x, y);
        fill(x, y, el, -1);
        for (var k = 0; k < nbs.length; k++) fill(nbs[k].x, nbs[k].y, nbs[k].el, -1);
        derive(x, y);
      });
      G.state.paths.entrances.push({ id: id, x: x, y: y, z: r.z, dir: dir });
      if (G.nav && G.nav.reset) G.nav.reset();
      r.id = id; r.el = el;
    },
  });
  /** Entrances: [{id, x, y, z, dir}] (dir points into the park). Do not mutate. */
  P.entrances = function () { return G.state.paths.entrances; };
  P.entranceAt = function (x, y) {
    var el = at(x, y);
    if (!el || !el.gate) return null;
    var list = G.state.paths.entrances;
    for (var i = 0; i < list.length; i++) if (list[i].id === el.gate) return list[i];
    return null;
  };
  /**
   * Where guests appear and leave: footpath tiles on the map edge outside the
   * owned land: [{x, y, z, dir}] (dir points into the map). Cached.
   */
  P.spawnPoints = function () {
    if (spawnCache) return spawnCache;
    var out = [], W = M.W, H = M.H;
    function probe(x, y, dir) {
      if (M.inParkI(y * W + x)) return;
      var el = at(x, y);
      if (el && el.slope < 0 && el.kind !== QUEUE) out.push({ x: x, y: y, z: el.z, dir: dir });
    }
    for (var x = 0; x < W; x++) { probe(x, 0, 2); probe(x, H - 1, 0); }
    for (var y = 1; y < H - 1; y++) { probe(0, y, 1); probe(W - 1, y, 3); }
    spawnCache = out;
    return out;
  };

  function clearTile(x, y) {
    var l = M.elementsAt(x, y).slice();
    for (var k = 0; k < l.length; k++) {
      if (l[k].t === 'path') continue;
      var r = M.demolish(x, y, l[k], { free: true, ignoreOwnership: true });
      if (!r || !r.ok) M.removeElement(x, y, l[k]);
    }
  }
  var FORCE = { ignoreOwnership: true, force: true };
  /**
   * Build the access road from an entrance tile to the map edge, straight
   * out of the park. The land under the road is reshaped to carry it (flat
   * tiles and gentle ramps that follow the terrain), cleared of scenery and
   * taken off the market. args: {x, y, dir, style?}: the entrance tile and
   * its inward direction. Free; for setup code.
   * @returns {{ok, tiles, edge: {x, y}}}  edge: the spawn tile on the map edge
   */
  P.buildAccessRoad = function (a) {
    var o = (a.dir & 3) ^ 2, st = a.style || 'tarmac', gate = at(a.x, a.y);
    if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
    var prev = gate ? gate.z : M.minZ(a.x, a.y), n = 0, last = { x: a.x, y: a.y };
    var x = a.x + DX[o], y = a.y + DY[o], cA = o, cB = (o + 1) & 3;
    M.batch(function () {
      M.setOwnership(a.x, a.y, C.OWN_NONE);
      while (M.inBounds(x, y)) {
        var i = y * M.W + x, wl = M.water[i];
        var e = Math.round((M.cornerZ(x, y, cA) + M.cornerZ(x, y, cB)) / 2 / STEP) * STEP;
        while (wl > 0 && e <= wl) e += STEP;                  // stay above the water
        e = Math.max(prev - STEP, Math.min(prev + STEP, e));
        if (!M.inBounds(x + DX[o], y + DY[o])) e = prev;        // the tile on the map edge is flat: guests appear there
        clearTile(x, y);
        var low = Math.min(prev, e);
        M.setShape(x, y, low, e === prev ? 0 : DIR_SLOPE[e > prev ? o : o ^ 2], FORCE);
        if (M.water[i] > low) M.setWater(x, y, 0, FORCE);
        M.setOwnership(x, y, C.OWN_NONE);
        P.place({ x: x, y: y, style: st }, { free: true, ignoreOwnership: true });
        prev = e; n++; last = { x: x, y: y };
        x += DX[o]; y += DY[o];
      }
    });
    return G.ok(0, { tiles: n, edge: last });
  };

  /**
   * Choose a good spot on the park boundary, then place the gate, the access
   * road and a short stretch of path inside. Used for sandbox games; a
   * scenario can call it too. opts: {style, stub: tiles of path inside (3)}.
   * @returns {{ok, id, x, y, dir}}
   */
  P.autoEntrance = function (opts) {
    opts = opts || {};
    var W = M.W, H = M.H, best = null, x, y, o, sx = 0, sy = 0, n = 0;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (M.own[y * W + x] === 1) { sx += x; sy += y; n++; }
    if (!n) return G.fail('path.err.gateSpot');
    sx /= n; sy /= n;
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        if (M.own[y * W + x] !== 1 || M.waterZ(x, y)) continue;
        for (o = 0; o < 4; o++) {
          var ex = x + DX[o], ey = y + DY[o];
          if (!M.inBounds(ex, ey) || M.own[ey * W + ex] === 1) continue;
          var z0 = M.minZ(x, y), s = (M.isFlat(x, y) ? 0 : 8) + 0.3 * ((o & 1) ? Math.abs(y - sy) : Math.abs(x - sx));
          var tx = ex, ty = ey, k, bad = false;
          for (k = 0; M.inBounds(tx, ty); k++, tx += DX[o], ty += DY[o]) {
            if (M.own[ty * W + tx] === 1) { bad = true; break; }
            s += 1 + Math.abs(M.minZ(tx, ty) - z0) * 0.5 + (M.waterZ(tx, ty) ? 6 : 0) + (M.isFlat(tx, ty) ? 0 : 0.5);
          }
          if (bad) continue;
          if (k < 2) s += 20;                                   // keep some road in front of the gate
          for (k = 1; k <= 3; k++) {
            tx = x - DX[o] * k; ty = y - DY[o] * k;
            if (!M.inBounds(tx, ty) || M.own[ty * W + tx] !== 1) { s += 6; continue; }
            s += (M.waterZ(tx, ty) ? 10 : 0) + (M.isFlat(tx, ty) ? 0 : 2) + Math.abs(M.minZ(tx, ty) - z0);
          }
          if (!best || s < best.s) best = { s: s, x: ex, y: ey, ix: x, iy: y, o: o };
        }
      }
    }
    if (!best) return G.fail('path.err.gateSpot');
    return P.installEntrance({ x: best.x, y: best.y, dir: best.o ^ 2, style: opts.style, stub: opts.stub });
  };
  /**
   * The whole arrival area at a chosen spot: levels the gate tile with the
   * park tile behind it, places the gate, builds the access road to the map
   * edge and lays a few tiles of path inside. args: {x, y, dir, style?,
   * stub?}: gate tile (just outside the owned land), inward direction, tiles
   * of path inside the park (default 3). Free; for setup code.
   * @returns {{ok, id, x, y, dir}}
   */
  P.installEntrance = function (a) {
    var dir = a.dir & 3, st = a.style || 'tarmac', ix = a.x + DX[dir], iy = a.y + DY[dir], res = null;
    if (!M.inBounds(a.x, a.y) || !M.inBounds(ix, iy)) return G.fail('err.offMap');
    M.batch(function () {
      var z = M.minZ(ix, iy), wz = M.waterZ(ix, iy);
      while (wz && z <= wz) z += STEP;
      if (!at(ix, iy) && (!M.isFlat(ix, iy) || M.minZ(ix, iy) !== z)) { clearTile(ix, iy); M.setShape(ix, iy, z, 0, FORCE); }
      if (!at(a.x, a.y)) { clearTile(a.x, a.y); M.setShape(a.x, a.y, z, 0, FORCE); }
      if (M.water[a.y * M.W + a.x] > z) M.setWater(a.x, a.y, 0, FORCE);
      if (M.water[iy * M.W + ix] > z) M.setWater(ix, iy, 0, FORCE);
      res = P.placeEntrance({ x: a.x, y: a.y, dir: dir, style: st }, { free: true });
      if (!res.ok) return;
      P.buildAccessRoad({ x: a.x, y: a.y, dir: dir, style: st });
      var stub = a.stub === undefined ? 3 : a.stub;
      for (var k = 0; k < stub; k++) {
        if (!P.place({ x: ix + DX[dir] * k, y: iy + DY[dir] * k, style: st }, { free: true, ignoreOwnership: true }).ok) break;
      }
    });
    if (!res.ok) return res;
    return G.ok(0, { id: res.id, x: a.x, y: a.y, dir: dir });
  };

  G.registerModule({
    name: 'paths',
    init: function (state) { state.paths = { entrances: [] }; },
    load: function (state) {
      if (!state.paths) this.init(state);
      rebuildIndex();
    },
    // Starting content. scenario.entrance: false / 'none' = no gate (the
    // scenario places its own); {x, y, dir, style?, stub?} = P.installEntrance
    // there; 'auto' or a sandbox game = P.autoEntrance().
    setup: function (state, scenario) {
      var e = scenario ? scenario.entrance : undefined;
      if (e === false || e === 'none') return;
      if (e && typeof e === 'object') P.installEntrance(e);
      else if (e === 'auto' || (e === undefined && state.sandbox)) {
        P.autoEntrance();
      }
    },
  });

  G.i18n.add({
    en: {
      'path.name': 'Footpath',
      'path.style.tarmac': 'Tarmac path', 'path.style.paving': 'Stone paving', 'path.style.gravel': 'Gravel path',
      'path.style.brick': 'Brick path', 'path.style.boardwalk': 'Boardwalk', 'path.style.mosaic': 'Mosaic tiles',
      'path.style.queueBlue': 'Blue queue line', 'path.style.queueRed': 'Red queue line',
      'path.style.queueGreen': 'Green queue line', 'path.style.queueGold': 'Golden queue line',
      'path.item.bench': 'Bench', 'path.item.bin': 'Litter bin', 'path.item.lamp': 'Lamp',
      'path.item.sign': 'Signpost', 'path.item.board': 'Queue time board', 'path.item.noentry': 'No-entry sign',
      'path.err.signWay': 'A no-entry sign stands on a side where the footpath leads on to the next tile',
      'path.err.signShutsIn': 'With a sign here guests in part of the park could not get back to the exit',
      'path.err.signCutsOff': 'With a sign here guests could no longer reach part of the park',
      'path.err.boardQueue': 'A queue time board stands where a queue line meets the footpath',
      'path.err.slope': 'A path cannot follow this slope; level the land or build a raised path',
      'path.err.already': 'This path is already here',
      'path.err.entrance': 'The park entrance cannot be changed',
      'path.err.locked': 'This has not been invented yet',
      'path.err.noPath': 'There is no path here',
      'path.err.itemFlat': 'Path items need a flat footpath',
      'path.err.itemHere': 'There is already something on this path',
      'path.err.itemTunnel': 'Nothing can stand on a path in a tunnel',
      'path.err.itemRoom': 'No free side on this path tile',
      'path.err.gateSpot': 'The park entrance does not fit here',
    },
    zh: {
      'path.name': '步道',
      'path.style.tarmac': '柏油路', 'path.style.paving': '石板路', 'path.style.gravel': '碎石路',
      'path.style.brick': '红砖路', 'path.style.boardwalk': '木栈道', 'path.style.mosaic': '马赛克地砖',
      'path.style.queueBlue': '蓝色排队道', 'path.style.queueRed': '红色排队道',
      'path.style.queueGreen': '绿色排队道', 'path.style.queueGold': '金色排队道',
      'path.item.bench': '长椅', 'path.item.bin': '垃圾桶', 'path.item.lamp': '路灯',
      'path.item.sign': '指路牌', 'path.item.board': '排队时间牌', 'path.item.noentry': '禁止通行牌',
      'path.err.signWay': '禁止通行牌要立在步道通向相邻一格的那一侧',
      'path.err.signShutsIn': '在这里立牌，乐园里有一部分地方的游客就走不回出口了',
      'path.err.signCutsOff': '在这里立牌，游客就到不了乐园的一部分地方了',
      'path.err.boardQueue': '排队时间牌要立在排队道与步道相接的那一格步道上',
      'path.err.slope': '步道无法沿这种坡面铺设；请先平整地面，或改建高架步道',
      'path.err.already': '这里已经有同样的步道',
      'path.err.entrance': '乐园大门不能改动',
      'path.err.locked': '这种步道尚未研发出来',
      'path.err.noPath': '这里没有步道',
      'path.err.itemFlat': '步道物件只能放在平坦的步道上',
      'path.err.itemHere': '这格步道上已经有东西了',
      'path.err.itemTunnel': '隧道里的步道上不能放东西',
      'path.err.itemRoom': '这格步道没有空着的一侧',
      'path.err.gateSpot': '这里放不下乐园大门',
    },
  });
})();
