// 97-example.js -- EXAMPLE FEATURE (dev only), sim half. A template showing
// how a feature module plugs into the engine:
//   * a module with its own slice of G.state and tick / monthly hooks
//   * two element types (single-tile "marker", multi-tile "pavilion")
//   * player actions built with G.defineAction (test mode, pricing, refunds)
//   * simple wandering entities ("dots") driven by the seeded RNG
// The drawing, tool, window and toolbar button live in 97-example.ui.js.
// Enable it in the browser with G.debug.example(true) or the #dev URL hash.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map;

  var MARKER_COST = 1500;        // cents
  var PAVILION_COST = 12000;
  var SUPPORT_COST = 400;        // per zu of support column
  var PAV_W = 3, PAV_H = 2, PAV_HEIGHT = 10, MARKER_HEIGHT = 9;
  var COLORS = ['#e8483f', '#f6c93a', '#3f7fe0', '#9a55d4', '#27b3a7', '#ef6aa8'];

  // state.example = {
  //   enabled: bool,
  //   dots: [{id, x, y, z, tx, ty, dx, dy, speed, wait, color}],   positions in tiles, z in zu
  //   built: int       objects placed so far (shown in the window)
  // }
  var EX = G.example = {
    COLORS: COLORS,
    PAV_W: PAV_W, PAV_H: PAV_H,
    state: function () { return G.state.example; },
    /** Footprint rectangle of a pavilion whose min corner is (x, y), facing dir. */
    pavilionRect: function (x, y, dir) {
      var s = M.rotSize(PAV_W, PAV_H, dir);
      return { x: x, y: y, w: s.w, h: s.h };
    },
    dotById: function (id) {
      var d = G.state.example.dots;
      for (var i = 0; i < d.length; i++) if (d[i].id === id) return d[i];
      return null;
    },
  };

  // ---------------------------------------------------------- element types
  M.registerElementType('ex.marker', {
    category: 'scenery',
    nameKey: 'ex.marker',
    remove: function (x, y, el, opts) { return EX.remove({ x: x, y: y, id: el.id }, opts); },
  });
  M.registerElementType('ex.pavilion', {
    category: 'ride',
    nameKey: 'ex.pavilion',
    remove: function (x, y, el, opts) { return EX.remove({ x: x, y: y, id: el.id }, opts); },
  });

  // ----------------------------------------------------------------- actions
  /** Place a marker. args: {x, y, color} */
  EX.placeMarker = G.defineAction('example.placeMarker', {
    category: 'landscaping',
    check: function (a) {
      if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
      if (!M.isFlat(a.x, a.y)) return G.fail('ex.err.needFlat');
      var z = M.minZ(a.x, a.y);
      var r = M.checkFree(a.x, a.y, z, z + MARKER_HEIGHT, { t: 'ex.marker' });
      return r.ok ? G.ok(MARKER_COST, { z: z }) : r;
    },
    apply: function (a, r) {
      r.el = M.addElement(a.x, a.y, { t: 'ex.marker', z: r.z, top: r.z + MARKER_HEIGHT, id: G.newId(), color: a.color || COLORS[0] });
      G.state.example.built++;
      G.sfx('build', { x: a.x + 0.5, y: a.y + 0.5 });
    },
    where: function (a, r) { return { x: a.x + 0.5, y: a.y + 0.5, z: r.z + MARKER_HEIGHT }; },
  });

  /** Place a pavilion. args: {x, y, dir, color}; (x, y) is the footprint's min corner. */
  EX.placePavilion = G.defineAction('example.placePavilion', {
    category: 'construction',
    check: function (a) {
      var f = EX.pavilionRect(a.x, a.y, a.dir | 0), z = 0, tx, ty, supports = 0;
      for (ty = f.y; ty < f.y + f.h; ty++) {
        for (tx = f.x; tx < f.x + f.w; tx++) {
          if (!M.inBounds(tx, ty)) return G.fail('err.offMap');
          z = Math.max(z, M.maxZ(tx, ty));
        }
      }
      var r = M.checkFreeRect(f.x, f.y, f.w, f.h, z, z + PAV_HEIGHT, { t: 'ex.pavilion' });
      if (!r.ok) return r;
      for (ty = f.y; ty < f.y + f.h; ty++) for (tx = f.x; tx < f.x + f.w; tx++) supports += z - M.minZ(tx, ty);
      return G.ok(PAVILION_COST + supports * SUPPORT_COST, { z: z, rect: f, supports: supports });
    },
    apply: function (a, r) {
      var f = r.rect;
      r.id = G.newId();
      r.parts = M.addRect(f.x, f.y, f.w, f.h, {
        t: 'ex.pavilion', z: r.z, top: r.z + PAV_HEIGHT, id: r.id, dir: a.dir | 0, color: a.color || COLORS[2],
      });
      G.state.example.built++;
      G.sfx('build', { x: f.x + f.w / 2, y: f.y + f.h / 2 });
    },
    where: function (a, r) { return { x: r.rect.x + r.rect.w / 2, y: r.rect.y + r.rect.h / 2, z: r.z + PAV_HEIGHT }; },
  });

  /** Remove an example object. args: {x, y, id?}; refunds half the base price. */
  EX.remove = G.defineAction('example.remove', {
    category: 'landscaping',
    check: function (a) {
      var el = M.findElement(a.x, a.y, function (e) {
        return (e.t === 'ex.marker' || e.t === 'ex.pavilion') && (a.id === undefined || e.id === a.id);
      });
      if (!el) return G.fail('err.nothingHere');
      return G.ok(-(el.t === 'ex.marker' ? MARKER_COST : PAVILION_COST) / 2, { el: el });
    },
    apply: function (a, r) {
      var el = r.el;
      if (el.t === 'ex.pavilion') M.removeRect(a.x, a.y, el, function (e) { return e.id === el.id; });
      else M.removeElement(a.x, a.y, el);
      G.sfx('remove', { x: a.x + 0.5, y: a.y + 0.5 });
    },
  });

  // -------------------------------------------------------------------- dots
  function walkable(x, y) {
    return M.inBounds(x, y) && M.own[y * M.W + x] === 1 && !M.waterZ(x, y);
  }
  /** Spawn n wandering dots on owned land. */
  EX.spawnDots = function (n) {
    var st = G.state.example, tries = 0;
    for (var i = 0; i < n && tries < n * 30; tries++) {
      var x = G.rng.int(M.W), y = G.rng.int(M.H);
      if (!walkable(x, y)) continue;
      var px = x + 0.2 + G.rng.float() * 0.6, py = y + 0.2 + G.rng.float() * 0.6;
      st.dots.push({
        id: G.newId(), x: px, y: py, z: M.surfaceZ(px, py), tx: px, ty: py, dx: 0, dy: 0,
        speed: 0.02 + G.rng.float() * 0.02, wait: G.rng.int(40), color: G.rng.int(COLORS.length),
      });
      i++;
    }
    return st.dots.length;
  };
  EX.clearDots = function () { G.state.example.dots.length = 0; };

  function tickDot(d) {
    if (d.wait > 0) { d.wait--; d.dx = d.dy = 0; return; }
    var ex = d.tx - d.x, ey = d.ty - d.y, dist = Math.sqrt(ex * ex + ey * ey);
    if (dist < d.speed) {
      // Arrived: pick a new target a few tiles away, or rest for a moment.
      d.x = d.tx; d.y = d.ty; d.dx = d.dy = 0;
      if (G.rng.chance(0.3)) { d.wait = 20 + G.rng.int(60); return; }
      for (var k = 0; k < 4; k++) {
        var nx = Math.floor(d.x) + G.rng.range(-3, 3), ny = Math.floor(d.y) + G.rng.range(-3, 3);
        if (walkable(nx, ny)) { d.tx = nx + 0.2 + G.rng.float() * 0.6; d.ty = ny + 0.2 + G.rng.float() * 0.6; break; }
      }
      return;
    }
    d.dx = ex / dist * d.speed;
    d.dy = ey / dist * d.speed;
    d.x += d.dx; d.y += d.dy;
    d.z = M.surfaceZ(d.x, d.y);
  }

  /**
   * Stress scene for performance measurements: n dots plus about `elements`
   * scattered markers / pavilions on owned land. Free of charge.
   */
  EX.stress = function (n, elements) {
    var st = G.state.example, placed = 0, tries = 0;
    st.enabled = true;
    elements = elements === undefined ? 1500 : elements;
    while (placed < elements && tries++ < elements * 40) {
      var x = G.rng.int(M.W), y = G.rng.int(M.H), r;
      if (G.rng.chance(0.04)) {
        r = EX.placePavilion({ x: x, y: y, dir: G.rng.int(4), color: G.rng.pick(COLORS) }, { free: true });
        if (r.ok) placed += r.parts.length;
      } else {
        r = EX.placeMarker({ x: x, y: y, color: G.rng.pick(COLORS) }, { free: true });
        if (r.ok) placed++;
      }
    }
    EX.spawnDots(n);
    return { dots: st.dots.length, elements: placed };
  };

  /** Dev switch: survives new games (state.example.enabled is per game). */
  EX.dev = false;
  /** G.debug.example(true) turns the example feature on (toolbar button, dots). */
  G.debug.example = function (on) {
    EX.dev = on !== false;
    if (G.state && G.state.example) G.state.example.enabled = EX.dev;
    G.events.emit('exampleToggled', EX.dev);
    return EX.dev;
  };
  /** G.debug.stress(3000, 1500): the performance stress scene. */
  G.debug.stress = function (n, elements) {
    G.debug.example(true);
    return EX.stress(n === undefined ? 3000 : n, elements);
  };

  G.registerModule({
    name: 'example',
    init: function (state) { state.example = { enabled: EX.dev, dots: [], built: 0 }; },
    load: function (state) { if (!state.example) this.init(state); },
    tick: function () {
      var st = G.state.example;
      if (!st.enabled) return;
      var d = st.dots;
      for (var i = 0; i < d.length; i++) tickDot(d[i]);
    },
    monthly: function () {
      var st = G.state.example;
      if (st.enabled && st.dots.length) G.news.post({ kind: 'info', key: 'ex.news.month', params: { n: st.dots.length } });
    },
  });

  G.i18n.add({
    en: {
      'ex.marker': 'Example marker', 'ex.pavilion': 'Example pavilion',
      'ex.err.needFlat': 'Markers need flat ground',
      'ex.news.month': 'A new month begins with {n} example dots wandering the park',
    },
    zh: {
      'ex.marker': '示例标记', 'ex.pavilion': '示例凉亭',
      'ex.err.needFlat': '标记只能放在平地上',
      'ex.news.month': '新的一个月开始了，园内有 {n} 个示例小点在闲逛',
    },
  });
})();
