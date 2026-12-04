// 34-walk.js -- walker kinematics (G.walk), the compact "look" code of a
// person (G.peepLook) and the demo walkers behind G.debug.walkers(n).
// SIM LAYER: no DOM access.
//
// A walker is plain data; G.walk.init(obj) adds these fields to any object
// (a guest, a staff member), so they are saved with it:
//   x, y, z     position (tiles, zu); z is the height of the feet
//   dir         heading 0..3
//   vx, vy      velocity in tiles per tick (render: x + vx * G.sim.alpha)
//   n, m        ticks left / total ticks of the current move (n 0: standing)
//   gx, gy      where the current move ends
//   zm, za, ze, zb   height mode (0 level, 1 profile start-edge-end, 2 follow the land)
//   tx, ty, tz  the path tile the walker is on or stepping onto (tz = the
//               path element's z; -1: not on the path network)
//   lane, off   personal offset inside a path tile: to the right of the
//               heading and along it, so crowds spread over the path width
//   speed       tiles per tick
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, DX = G.DX, DY = G.DY;

  var Wk = G.walk = {
    MOVING: 0, ARRIVED: 1, STANDING: 2,

    /** Add (or reset) the walker fields on w. opts: {lane, off, speed}. */
    init: function (w, opts) {
      opts = opts || {};
      w.x = 0; w.y = 0; w.z = 0; w.dir = 0;
      w.vx = 0; w.vy = 0; w.n = 0; w.m = 0; w.gx = 0; w.gy = 0;
      w.zm = 0; w.za = 0; w.ze = 0; w.zb = 0;
      w.tx = -1; w.ty = -1; w.tz = -1;
      w.lane = opts.lane !== undefined ? opts.lane : 0.15;
      w.off = opts.off !== undefined ? opts.off : 0;
      w.speed = opts.speed || 0.03;
      return w;
    },
    /** Random lane / offset / speed values for a crowd member (uses the given rng). */
    vary: function (w, rng) {
      w.lane = 0.05 + rng.float() * 0.27;
      w.off = (rng.float() - 0.5) * 0.3;
      w.speed = 0.024 + rng.float() * 0.014;
      return w;
    },

    /** Stand the walker on the path tile (x, y, z?) facing dir; false when there is no path. */
    placeOnPath: function (w, x, y, z, dir) {
      var el = G.paths.at(x, y, z);
      if (!el) return false;
      if (dir !== undefined) w.dir = dir & 3;
      var r = (w.dir + 1) & 3;
      w.x = x + 0.5 + DX[r] * w.lane + DX[w.dir] * w.off;
      w.y = y + 0.5 + DY[r] * w.lane + DY[w.dir] * w.off;
      w.z = G.paths.heightAt(el, w.x, w.y);
      w.tx = x; w.ty = y; w.tz = el.z;
      w.n = 0; w.vx = 0; w.vy = 0; w.zm = 0;
      return true;
    },
    /** Stand the walker on open ground at world position (fx, fy); z defaults to the land surface. */
    placeFree: function (w, fx, fy, z) {
      w.x = fx; w.y = fy; w.z = z === undefined ? M.surfaceZ(fx, fy) : z;
      w.tx = Math.floor(fx); w.ty = Math.floor(fy); w.tz = -1;
      w.n = 0; w.vx = 0; w.vy = 0; w.zm = 0;
    },

    /**
     * Start walking to the linked path tile in direction dir. Returns false
     * (and changes nothing) when the walker is not on a path or there is no
     * link that way.
     */
    go: function (w, dir) {
      if (w.tz < 0) return false;
      var P = G.paths, el = P.at(w.tx, w.ty, w.tz);
      if (!el || !((el.con >> dir) & 1)) return false;
      var nb = P.neighbour(w.tx, w.ty, el, dir);
      if (!nb) return false;
      var nx = w.tx + DX[dir], ny = w.ty + DY[dir], r = (dir + 1) & 3;
      var gx = nx + 0.5 + DX[r] * w.lane + DX[dir] * w.off, gy = ny + 0.5 + DY[r] * w.lane + DY[dir] * w.off;
      move(w, gx, gy, w.speed);
      w.dir = dir;
      if (el.slope < 0 && nb.slope < 0) { w.zm = 0; w.z = nb.z; }
      else { w.zm = 1; w.za = w.z; w.ze = P.exitZ(el, dir); w.zb = P.heightAt(nb, gx, gy); }
      w.tx = nx; w.ty = ny; w.tz = nb.z;
      return true;
    },
    /**
     * Walk in a straight line to world position (fx, fy), off the path grid:
     * staff on the grass, a guest stepping to a bench or into a ride entrance.
     * opts.z: end height (the walker's z changes evenly); default: follow the
     *         land surface.
     * opts.keep: stay registered on the current path tile (a step aside).
     * opts.onto: {x, y, z} path tile the walker stands on afterwards.
     * opts.speed: tiles per tick (default: w.speed).
     */
    walkTo: function (w, fx, fy, opts) {
      opts = opts || {};
      var dx = fx - w.x, dy = fy - w.y;
      if (dx !== 0 || dy !== 0) w.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
      move(w, fx, fy, opts.speed || w.speed);
      if (opts.z !== undefined) { w.zm = 1; w.za = w.z; w.zb = opts.z; w.ze = (w.z + opts.z) / 2; }
      else w.zm = 2;
      if (opts.onto) { w.tx = opts.onto.x; w.ty = opts.onto.y; w.tz = opts.onto.z; }
      else if (!opts.keep) { w.tx = Math.floor(fx); w.ty = Math.floor(fy); w.tz = -1; }
    },
    /** Stop where the walker is. */
    stop: function (w) { w.n = 0; w.vx = 0; w.vy = 0; },

    /**
     * Advance one tick. Returns Wk.MOVING (0) while under way, Wk.ARRIVED (1)
     * in the tick the move ends (the walker is exactly at its goal: decide
     * what to do next), Wk.STANDING (2) when it was not moving.
     */
    step: function (w) {
      var n = w.n;
      if (n <= 0) return 2;
      w.n = --n;
      if (n === 0) {
        w.x = w.gx; w.y = w.gy; w.vx = 0; w.vy = 0;
        if (w.zm === 1) w.z = w.zb; else if (w.zm === 2) w.z = M.surfaceZ(w.x, w.y);
        return 1;
      }
      w.x += w.vx; w.y += w.vy;
      var zm = w.zm;
      if (zm === 1) {
        var m = w.m, k = (m - n) * 2;
        w.z = k <= m ? w.za + (w.ze - w.za) * k / m : w.ze + (w.zb - w.ze) * (k - m) / m;
      } else if (zm === 2) w.z = M.surfaceZ(w.x, w.y);
      return 0;
    },

    /** Is the walker registered on a path tile that still exists? */
    onPath: function (w) { return w.tz >= 0 && !!G.paths.at(w.tx, w.ty, w.tz); },
    /** Register the walker on the path under its feet (after free walking); false when there is none. */
    joinPath: function (w) {
      var x = Math.floor(w.x), y = Math.floor(w.y), el = G.paths.at(x, y, w.z);
      if (!el) return false;
      w.tx = x; w.ty = y; w.tz = el.z;
      return true;
    },
    /** Apply a direction already returned by G.nav.next / G.nav.stepFor. */
    towardDir: function (w, d) {
      if (d >= 0) return Wk.go(w, d) ? 1 : -1;
      return d === -1 ? 0 : -1;
    },
    /**
     * One step along the flow field of nav target `id`. Returns 1 when a step
     * was started, 0 when the walker stands on the target, -1 when there is
     * no route (or the walker is off the paths). free: no-entry signs do not count (staff).
     */
    toward: function (w, id, salt, free) {
      return Wk.towardDir(w, G.nav.next(id, w.tx, w.ty, w.tz, salt, free));
    },
    /** One random stroll step (G.nav.wander); r: random integer. Returns true when a step was started. */
    stroll: function (w, r, opts) {
      var d = G.nav.wander(w.tx, w.ty, w.tz, w.n === 0 && w.m === 0 ? -1 : w.dir, r, opts);
      return d >= 0 && Wk.go(w, d);
    },
  };
  function move(w, gx, gy, speed) {
    var dx = gx - w.x, dy = gy - w.y, n = Math.round(Math.sqrt(dx * dx + dy * dy) / speed);
    if (n < 1) n = 1;
    w.vx = dx / n; w.vy = dy / n; w.n = n; w.m = n; w.gx = gx; w.gy = gy;
  }

  // -------------------------------------------------------------------- looks
  // The appearance of a person is one integer of palette indices, so guests
  // and staff store a single number and the sprite kit (G.peepGfx, UI layer)
  // can key its cache on it.
  //   bits 0-3 shirt   4-6 trousers   7-8 skin   9-11 hair   12-13 hat type
  //   14-15 hat colour   16-18 item   19-21 item colour   22-24 staff   25 child
  // An entertainer (staff 4) keeps his costume id 0..COSTUMES-1 in the shirt bits.
  var L = G.peepLook = {
    SHIRTS: 12, TROUSERS: 6, SKINS: 4, HAIRS: 6, HATS: 4, HAT_COLS: 4, ITEM_COLS: 8, COSTUMES: 9,
    /** Shirt colours by shirt index (the sprite kit draws with these; a T-shirt bought at a stall takes the nearest). */
    SHIRT_HEX: ['#e8483f', '#f28a2e', '#f6c93a', '#9bd13e', '#3fae5a', '#27b3a7', '#3cc4e8', '#3f7fe0', '#9a55d4', '#ef6aa8', '#fbfaf5', '#5b6070'],
    HAT: { NONE: 0, CAP: 1, SUNHAT: 2, BEANIE: 3 },
    ITEM: { NONE: 0, BALLOON: 1, UMBRELLA: 2, FOOD: 3, DRINK: 4, MAP: 5, SOUVENIR: 6 },
    STAFF: { NONE: 0, HANDYMAN: 1, MECHANIC: 2, SECURITY: 3, ENTERTAINER: 4 },
    POSE: { STAND: 0, WALK: 1, SIT: 2, QUEUE: 3, CHEER: 4, SICK: 5, SWEEP: 6, FIX: 7, WATER: 8, MOW: 9, EAT: 10, DRINK: 11, WAVE: 12, JUMP: 13, JUGGLE: 14 },
    /** Animation frames per pose (index = pose). */
    FRAMES: [1, 4, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
    pack: function (o) {
      return (o.shirt & 15) | ((o.trousers & 7) << 4) | ((o.skin & 3) << 7) | ((o.hair & 7) << 9) |
        ((o.hat & 3) << 12) | ((o.hatCol & 3) << 14) | ((o.item & 7) << 16) | ((o.itemCol & 7) << 19) |
        ((o.staff & 7) << 22) | (o.child ? 1 << 25 : 0);
    },
    unpack: function (c) {
      return {
        shirt: c & 15, trousers: (c >> 4) & 7, skin: (c >> 7) & 3, hair: (c >> 9) & 7, hat: (c >> 12) & 3,
        hatCol: (c >> 14) & 3, item: (c >> 16) & 7, itemCol: (c >> 19) & 7, staff: (c >> 22) & 7, child: (c >> 25) & 1,
      };
    },
    /** A random guest look (no item); rng: G.rng or a G.makeRng. */
    random: function (rng) {
      var r = rng.next(), r2 = rng.next();
      return L.pack({
        shirt: r % L.SHIRTS, trousers: (r >>> 4) % L.TROUSERS, skin: (r >>> 8) % L.SKINS, hair: (r >>> 12) % L.HAIRS,
        hat: (r2 & 7) < 3 ? 1 + ((r2 >>> 3) % 3) : 0, hatCol: (r2 >>> 6) & 3, item: 0, itemCol: (r2 >>> 8) & 7,
        staff: 0, child: ((r2 >>> 12) & 7) === 0,
      });
    },
    /** A staff look: type from L.STAFF; variant picks skin / hair (and the entertainer's costume). */
    staff: function (type, variant) {
      variant = variant | 0;
      return L.pack({ shirt: variant % 4, trousers: 0, skin: variant % L.SKINS, hair: (variant >> 2) % L.HAIRS, hat: 0, hatCol: 0, item: 0, itemCol: 0, staff: type, child: 0 });
    },
    /** The same person holding item (L.ITEM) of colour index col (0..7). */
    withItem: function (code, item, col) {
      code &= ~(63 << 16);
      return code | ((item & 7) << 16) | (((col === undefined ? (code >> 19) : col) & 7) << 19);
    },
    itemOf: function (code) { return (code >> 16) & 7; },
    /** Costume id 0..COSTUMES-1 of an entertainer's look (shirt bits 0-3), -1 for anybody else. */
    costumeOf: function (code) { return ((code >> 22) & 7) === L.STAFF.ENTERTAINER ? code & 15 : -1; },
    /** The same person in shirt colour `shirt` (0..SHIRTS-1). */
    withShirt: function (code, shirt) { return (code & ~15) | (shirt & 15); },
    /** Shirt index whose colour is nearest to the CSS hex colour `hex` ('#rrggbb'); 0 for anything else. */
    shirtNear: function (hex) {
      var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
      if (!m) return 0;
      var v = parseInt(m[1], 16), r = v >> 16, gr = (v >> 8) & 255, b = v & 255, best = 0, bd = Infinity;
      for (var i = 0; i < L.SHIRTS; i++) {
        var w = parseInt(L.SHIRT_HEX[i].slice(1), 16), dr = (w >> 16) - r, dg = ((w >> 8) & 255) - gr, db = (w & 255) - b;
        var d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    },
  };

  // ------------------------------------------------------------- demo walkers
  // G.debug.walkers(n): n walkers strolling over the path network, some of
  // them heading for one of a few demo targets, to exercise nav + walk + the
  // sprite kit at scale. state.walk.demo is empty in normal games.
  var GOALS = 8, goalIds = [];
  for (var gi = 0; gi < GOALS; gi++) goalIds.push('demo:' + gi);
  function pathTiles() {
    var out = [];
    M.forEachElement(function (el, x, y) { if (el.t === 'path' && el.kind !== 'queue') out.push({ x: x, y: y, z: el.z }); });
    return out;
  }
  function registerGoals() {
    var g = G.state.walk.goals;
    for (var i = 0; i < g.length; i++) G.nav.setTarget(goalIds[i], g[i].x, g[i].y, g[i].z);
  }
  G.debug.walkers = function (n) {
    var st = G.state.walk, tiles = pathTiles(), i, t;
    st.demo.length = 0; st.goals.length = 0;
    if (!n || !tiles.length) return 0;
    for (i = 0; i < GOALS; i++) { t = tiles[G.rng.int(tiles.length)]; st.goals.push({ x: t.x, y: t.y, z: t.z }); }
    registerGoals();
    for (i = 0; i < n; i++) {
      t = tiles[G.rng.int(tiles.length)];
      var w = Wk.vary(Wk.init({ id: G.newId(), look: L.random(G.rng), goal: -1, wait: 0 }), G.rng);
      if ((w.id & 7) === 0) w.look = L.withItem(w.look, 1 + G.rng.int(5), G.rng.int(8));
      if ((w.id % 41) === 0) w.look = L.staff(1 + G.rng.int(4), G.rng.int(16));
      Wk.placeOnPath(w, t.x, t.y, t.z, G.rng.int(4));
      st.demo.push(w);
    }
    return st.demo.length;
  };
  /**
   * G.debug.poses(x, y): a still-life of every pose in all four facings (and
   * the staff uniforms) on the open ground around (x, y), for looking at the
   * sprite kit. Adds to the demo walkers; G.debug.walkers(0) removes them.
   * With the UI loaded it delegates to G.debug.peepSheet('poses', x, y).
   */
  G.debug.poses = function (x, y) {
    // The presentation layer's fuller still life (adult and child, every
    // costume, every held item) supersedes this one when it is loaded.
    if (G.debug.peepSheet) return G.debug.peepSheet('poses', x, y).n;
    var st = G.state.walk, P = L.POSE, n = 0;
    function put(col, row, look, pose, dir) {
      var w = Wk.init({ id: G.newId(), look: look, goal: -1, wait: 0, pose: pose });
      Wk.placeFree(w, x + col * 0.55, y + row * 0.55);
      w.dir = dir;
      st.demo.push(w); n++;
    }
    var rng = G.makeRng(12345);
    for (var pose = 0; pose < L.FRAMES.length; pose++) {
      for (var dir = 0; dir < 4; dir++) {
        var look = pose === P.SWEEP || pose === P.WATER || pose === P.MOW ? L.staff(1, dir) : pose === P.FIX ? L.staff(2, dir) : L.random(rng);
        if (pose === P.JUGGLE) look = L.withShirt(L.staff(L.STAFF.ENTERTAINER, dir), 2 * dir + (dir > 1 ? 1 : 0));   // costumes 0, 2, 5, 7
        else if (pose === P.EAT || pose === P.DRINK) look = L.withItem(look, pose === P.EAT ? L.ITEM.FOOD : L.ITEM.DRINK, dir);
        put(pose, dir, look, pose, dir);
      }
    }
    for (var k = 0; k < 10; k++) {
      put(k, 5, k < 6 ? L.withItem(L.random(rng), k + 1, k) : L.staff(k < 7 ? 3 : 4, k), k < 6 ? (k & 1 ? P.WALK : P.STAND) : P.WALK, 1 + (k & 1));
      put(k, 6, k < 5 ? L.withItem(L.random(rng), k + 1, k + 3) : L.staff(k < 7 ? 3 : 4, k), P.STAND, (k & 1) ? 0 : 3);
    }
    return n;
  };
  function tickDemo(w, st) {
    if (w.pose !== undefined || !Wk.step(w)) return;
    if (w.wait > 0) { w.wait--; return; }
    if (w.goal >= 0) {
      if (Wk.toward(w, goalIds[w.goal], w.id) === 1) return;
      w.goal = -1; w.wait = 10 + G.rng.int(40);
      return;
    }
    var r = G.rng.next();
    if ((r & 63) === 0) { w.goal = (r >>> 8) % st.goals.length; return; }
    if (Wk.stroll(w, r >>> 8)) return;
    if (!Wk.onPath(w)) {                       // the path was removed under its feet
      var tiles = pathTiles();
      if (tiles.length) { var t = tiles[G.rng.int(tiles.length)]; Wk.placeOnPath(w, t.x, t.y, t.z); }
    }
    w.wait = 20;
  }

  G.registerModule({
    name: 'walk',
    init: function (state) { state.walk = { demo: [], goals: [] }; },
    load: function (state) {
      if (!state.walk) this.init(state);
      registerGoals();
    },
    tick: function () {
      var st = G.state.walk, d = st.demo;
      for (var i = 0; i < d.length; i++) tickDemo(d[i], st);
    },
  });
})();
