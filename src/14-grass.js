// 14-grass.js -- grass length (G.grass): lawns of the park grow long and
// handymen mow them (55-staff.js, duty 'mow'). SIM LAYER: no DOM access.
//
// Contract (docs/fusion/PLAN.md 3.0, "Grass"): G.state.grass.len holds one
// length 0..255 per map tile (index y * W + x, saved). Grass grows only on
// owned tiles of surface 'grass' (not 'meadow', which is meant to look wild),
// not under water and not under anything standing on the ground (a path, a
// ride, a shop, a track at ground level, scenery; an edge piece such as a
// wall leaves the lawn free). A tile that stops growing goes back to 0.
//
// Growth is A's rule (Lift Hill Tycoon, src/03_world.js:59-75): A adds 12
// to every tile once per 900 of its ticks (22.5 s). It is converted by the
// seconds rule (900 * 30 / 40 = 675 ticks), not the months rule (211
// ticks), because the work that answers it, a handyman pushing the mower,
// runs in real seconds: by the months rule grass grew 3.2 times faster in
// real time than in A and a crew that also sweeps could not keep up (the
// stage-3 BALANCE step, docs/fusion-ports.md bal-3a-grass). So a lawn is
// long (LONG) after about 4.5 months and fully grown after about 6.5.
// Tile i grows in the ticks with tick % CYCLE === i % CYCLE, so the sweep
// needs no state of its own and is the same after a load.
//
// Everything that changes the game is behind fusion flag 'grass' (on since
// the stage-3 integration, when the renderer draws grass): with the flag off
// nothing grows and untidy() is 0. G.grass.mow works either way.
//
// Event 'grassChanged' {x0, y0, x1, y1} (inclusive tile rect) whenever a
// tile's length class (G.grass.cls: 0 short, 1 medium, 2 long) changes: one
// event per tile while a tick changes up to MARKS tiles, else one for the
// rectangle round them all. (The tiles of one growth sweep lie all over the
// map: their rectangle was the whole map, and the renderer repainted every
// terrain cell for it, every tick in which a lawn changed its class.)
(function () {
  'use strict';
  var G = globalThis.G, M = G.map;

  var GROW = 12, CYCLE = 675, MAX = 255;        // CYCLE: A's 900 ticks by the seconds rule
  var SHORT = 48, LONG = 170;        // class bounds: short < SHORT <= medium < LONG <= long
  var MOW_AT = 100;                  // a handyman with the duty mows a lawn from this length on (A: MOW_AT)
  var NEAR = 2;                      // untidy(): long grass within this many tiles of a path
  var untidyN = 0;
  var dirty = null, marks = [], MARKS = 32;

  function on() { return G.fusion.on('grass'); }
  function arr() { return G.state.grass.len; }
  function cls(v) { return v < SHORT ? 0 : v < LONG ? 1 : 2; }
  function mark(x, y) {
    if (marks.length <= MARKS * 2) marks.push(x, y);
    if (!dirty) { dirty = { x0: x, y0: y, x1: x, y1: y }; return; }
    if (x < dirty.x0) dirty.x0 = x; if (x > dirty.x1) dirty.x1 = x;
    if (y < dirty.y0) dirty.y0 = y; if (y > dirty.y1) dirty.y1 = y;
  }
  function flush() {
    if (!dirty) return;
    var d = dirty, m = marks;
    dirty = null;
    marks = [];
    if (m.length > MARKS * 2) { G.events.emit('grassChanged', d); return; }
    for (var k = 0; k < m.length; k += 2) G.events.emit('grassChanged', { x0: m[k], y0: m[k + 1], x1: m[k], y1: m[k + 1] });
  }
  /** Does something stand on the ground of tile index i? */
  function covered(i) {
    var l = M.els[i];
    if (!l) return false;
    var top = M.maxZ(i % M.W, (i / M.W) | 0) + 1;
    for (var k = 0; k < l.length; k++) {
      var e = l[k];
      if (e.t === 'scenery.wall') continue;
      if (e.top <= M.base[i] && e.z < M.base[i]) continue;          // in a tunnel under the lawn
      if (e.z <= top) return true;
    }
    return false;
  }
  /** Can grass grow on tile index i? */
  function grows(i) {
    if (M.own[i] !== 1 || M.surf[i] !== M.SURF.GRASS) return false;
    if (M.water[i] > M.base[i]) return false;
    return !covered(i);
  }
  function put(i, v) {
    var a = arr(), old = a[i];
    if (old === v) return false;
    a[i] = v;
    if (cls(old) !== cls(v)) mark(i % M.W, (i / M.W) | 0);
    return true;
  }

  function tick() {
    if (!on()) return;
    var n = M.W * M.H, a = arr();
    if (!n || a.length !== n) return;
    for (var i = G.state.clock.tick % CYCLE; i < n; i += CYCLE) {         // every tile once in CYCLE ticks
      var v = a[i];
      if (grows(i)) { if (v < MAX) put(i, Math.min(MAX, v + GROW)); }
      else if (v) put(i, 0);
    }
    flush();
  }

  /** Long grass within NEAR tiles of a footpath: what guests see and mind. */
  function count() {
    if (!on() || !G.state || !G.state.grass) return 0;
    var a = arr(), W = M.W, H = M.H, P = G.paths, n = 0;
    if (!P || a.length !== W * H) return 0;
    for (var i = 0; i < a.length; i++) {
      if (a[i] < LONG || !grows(i)) continue;
      var x = i % W, y = (i / W) | 0, near = false;
      for (var dy = -NEAR; dy <= NEAR && !near; dy++) {
        for (var dx = -NEAR; dx <= NEAR; dx++) {
          var px = x + dx, py = y + dy;
          if (px < 0 || py < 0 || px >= W || py >= H || !M.els[py * W + px]) continue;
          if (P.at(px, py)) { near = true; break; }
        }
      }
      if (near) n++;
    }
    return n;
  }

  var GR = G.grass = {
    GROW: GROW, CYCLE: CYCLE, MAX: MAX, SHORT: SHORT, LONG: LONG, MOW_AT: MOW_AT, NEAR: NEAR,
    /** Is fusion flag 'grass' on (growth, mowing, the rating term)? */
    on: on,
    /** Length class of a length: 0 short, 1 medium, 2 long. */
    cls: cls,
    /** Length 0..255 of the grass on tile (x, y); 0 off the map. */
    length: function (x, y) {
      if (!M.inBounds(x, y) || !G.state || !G.state.grass) return 0;
      return arr()[y * M.W + x] | 0;
    },
    /** Can grass grow on tile (x, y) (an owned lawn with nothing on it)? */
    grows: function (x, y) { return M.inBounds(x, y) && grows(y * M.W + x); },
    /** Cut the grass of tile (x, y) to 0. Returns true when there was any. */
    mow: function (x, y) {
      if (!M.inBounds(x, y)) return false;
      var cut = put(y * M.W + x, 0);
      flush();
      return cut;
    },
    /** Set a length (tests, debugging). */
    set: function (x, y, v) {
      if (!M.inBounds(x, y)) return;
      put(y * M.W + x, Math.max(0, Math.min(MAX, v | 0)));
      flush();
    },
    /**
     * Owned lawn tiles with grass of length LONG or more within NEAR tiles of
     * a footpath, as counted at the start of the day (0 while flag 'grass' is
     * off). G-ECON turns it into the "long grass" rating part.
     */
    untidy: function () { return untidyN; },
    /** Count untidy() again now (tests; the game counts once a day). */
    refresh: function () { untidyN = count(); return untidyN; },
  };

  function fresh(n) { var a = new Array(n); for (var i = 0; i < n; i++) a[i] = 0; return a; }

  G.registerModule({
    name: 'grass',
    // Version 1. A save from before this module has no slice: load() starts
    // every tile at 0, which is the whole migration.
    version: 1,
    init: function (state) { state.grass = { len: fresh(state.map.w * state.map.h) }; },
    load: function (state) {
      var n = state.map.w * state.map.h, g = state.grass;
      if (!g || !g.len || g.len.length !== n) state.grass = { len: fresh(n) };
      dirty = null;
      untidyN = count();
    },
    tick: tick,
    daily: function () { untidyN = count(); },
  });
})();
