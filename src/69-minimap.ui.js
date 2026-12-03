// 69-minimap.ui.js -- overview map (G.minimap): a north-up picture of the
// terrain, water, paths, rides, park boundary and people, with the main
// view's outline; click or drag moves the camera. The same renderer draws
// the scenario thumbnails from a detached map object. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, h = UI.h, W = G.w, C = G.C;

  var SURF = ['#6cc24a', '#a9c84c', '#ecd58a', '#b98a56', '#9a9ca6', '#f1f6fb',   // grass meadow sand dirt rock snow
    '#c0623f', '#e9e4d6', '#5aa43e', '#cfe8f4'];                                     // red soil, checkerboard, grass tufts, ice
  var COL = {
    water: [69, 174, 230], deep: [44, 134, 207], path: [226, 214, 196], queue: [96, 150, 232], gate: [232, 72, 63],
    ride: [240, 110, 48], track: [158, 84, 214], shop: [246, 201, 58], tree: [47, 127, 71], scenery: [224, 120, 170],
  };
  function rgb(hex) { return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; }
  var SURF_RGB = SURF.map(rgb);
  // The flat art skin's minimap colours (72-skins.ui.js): surf by surface id, the others by name, as
  // [r, g, b]. paint() reads the active skin's through G.skins.resolve('minimap', name).
  var MINI = { surf: SURF_RGB };
  for (var ck in COL) MINI[ck] = COL[ck];
  G.skins.register('flat', { minimap: MINI });
  function palette() {
    var S = G.skins, p = {};
    for (var n in MINI) p[n] = S.resolve('minimap', n);
    return p;
  }

  // Layers the window can switch: land ownership, paths, rides, scenery, people.
  var layers = { own: true, paths: true, rides: true, scenery: true, people: true };

  /**
   * Paint one pixel per tile into an ImageData.
   * map: {w, h, base, slope, water, surf, own, els} (G.state.map or a preview)
   * o: {own, paths, rides, scenery} layer switches (default all on)
   */
  function paint(img, map, o) {
    var w = map.w, hh = map.h, d = img.data, i, p = 0, x, y;
    var lo = 99, hi = 0, COL = palette(), SURF_RGB = COL.surf;
    for (i = 0; i < w * hh; i++) { if (map.base[i] < lo) lo = map.base[i]; if (map.base[i] > hi) hi = map.base[i]; }
    var span = Math.max(8, hi - lo);
    for (y = 0; y < hh; y++) {
      for (x = 0; x < w; x++, p += 4) {
        i = y * w + x;
        var c, b = map.base[i], wet = map.water[i] > b, k = 1;
        if (wet) c = map.water[i] - b > 3 ? COL.deep : COL.water;
        else {
          c = SURF_RGB[map.surf[i]] || SURF_RGB[0];
          // higher is lighter; a tile lower than its north-west neighbours lies in their shade
          k = 0.8 + 0.34 * (b - lo) / span;
          var nb = x > 0 && y > 0 ? map.base[i - w - 1] : b;
          if (nb > b + 1) k -= 0.1; else if (nb < b - 1) k += 0.06;
          if (map.slope[i]) k += 0.03;
        }
        var els = map.els[i];
        if (els) {
          for (var n = 0; n < els.length; n++) {
            var el = els[n], t = el.t;
            if (t === 'path') {
              if (o.paths === false || (el.top <= b && el.top > el.z)) continue;      // (a footpath in a tunnel is not on the map, like track)
              c = el.gate ? COL.gate : el.kind === 'queue' ? COL.queue : COL.path; k = 1;
            } else if (t === 'ride' || t === 'ride.hut') {
              if (o.rides !== false) { c = COL.ride; k = 1; }
            } else if (t === 'track') {
              // track in a tunnel is not on the map (the renderer's own test for "below ground")
              if (o.rides !== false && !(el.top <= b && el.top > el.z)) { c = COL.track; k = 1; }
            } else if (t === 'shop') {
              if (o.rides !== false) { c = COL.shop; k = 1; }
            } else if (t === 'scenery' || t === 'scenery.big') {
              if (o.scenery === false || wet) continue;
              if (t === 'scenery.big' || (el.k && el.k.indexOf('tree') !== 0)) { c = COL.scenery; k = 0.95; }
              else { c = COL.tree; k = el.n ? 1.12 : 0.95; }
            }
          }
        }
        // (land for sale and construction-rights land, for sale or held, keep more of their colour than land nobody sells)
        if (o.own !== false && map.own[i] !== C.OWN_OWNED) k *= map.own[i] === C.OWN_RIGHTS ? 0.9 : map.own[i] === C.OWN_NONE ? 0.64 : 0.8;
        d[p] = Math.min(255, c[0] * k); d[p + 1] = Math.min(255, c[1] * k); d[p + 2] = Math.min(255, c[2] * k); d[p + 3] = 255;
      }
    }
  }
  /**
   * Park boundary: a light line along every edge between owned and other land; construction rights
   * held get a violet line (the colour of the land overlay's rights) along their outer edges.
   */
  function boundary(ctx, map, s) {
    var w = map.w, hh = map.h, x, y, own = map.own, O = C.OWN_OWNED, Rh = C.OWN_RIGHTS;
    var t = Math.max(1, Math.round(s / 3));
    function out(v, kind) { return kind === O ? v !== O : v !== O && v !== Rh; }
    [[O, 'rgba(255,255,255,0.85)'], [Rh, 'rgba(150,95,235,0.9)']].forEach(function (k) {
      var kind = k[0];
      ctx.fillStyle = k[1];
      for (y = 0; y < hh; y++) {
        for (x = 0; x < w; x++) {
          if (own[y * w + x] !== kind) continue;
          if (x === 0 || out(own[y * w + x - 1], kind)) ctx.fillRect(x * s, y * s, t, s);
          if (x === w - 1 || out(own[y * w + x + 1], kind)) ctx.fillRect((x + 1) * s - t, y * s, t, s);
          if (y === 0 || out(own[(y - 1) * w + x], kind)) ctx.fillRect(x * s, y * s, s, t);
          if (y === hh - 1 || out(own[(y + 1) * w + x], kind)) ctx.fillRect(x * s, (y + 1) * s - t, s, t);
        }
      }
    });
  }

  var scratch = null;
  /**
   * Draw a map into a canvas, filling it (the map is square).
   * o: layer switches plus {gate: {x, y}} to mark a gate that is not built yet.
   */
  function draw(canvas, map, o) {
    o = o || {};
    if (!scratch) scratch = document.createElement('canvas');
    if (scratch.width !== map.w || scratch.height !== map.h) { scratch.width = map.w; scratch.height = map.h; }
    var sc = scratch.getContext('2d'), img = sc.createImageData(map.w, map.h);
    paint(img, map, o);
    sc.putImageData(img, 0, 0);
    var ctx = canvas.getContext('2d'), s = canvas.width / map.w;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(scratch, 0, 0, canvas.width, canvas.height);
    if (o.own !== false) boundary(ctx, map, s);
    if (o.gate) {
      ctx.fillStyle = '#e8483f'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, s / 2);
      var r = Math.max(2.5, s * 1.4);
      ctx.beginPath(); ctx.arc((o.gate.x + 0.5) * s, (o.gate.y + 0.5) * s, r, 0, 6.3); ctx.fill(); ctx.stroke();
    }
    return s;
  }

  var MM = G.minimap = {
    layers: layers,
    draw: draw,
    /** A new canvas of `px` CSS pixels showing a (preview) map. */
    thumb: function (map, px, o) {
      var dpr = Math.min(2, window.devicePixelRatio || 1), c = document.createElement('canvas');
      c.width = c.height = Math.round(px * dpr);
      c.style.width = c.style.height = px + 'px';
      draw(c, map, G.util.assign({ gate: map.gate }, o));
      return c;
    },
    open: function () { return UI.openWindow(winDef); },
    toggle: function () { return UI.toggleWindow(winDef); },
  };

  // ------------------------------------------------------------------ window
  var SIZE = 264;
  function people(ctx, s) {
    var i, l, g;
    if (G.guests) {
      l = G.guests.list();
      ctx.fillStyle = '#1d2433';
      var d = Math.max(1.5, s * 0.5);
      for (i = 0; i < l.length; i++) {
        g = l[i];
        if (G.guests.isHidden(g)) continue;
        ctx.fillRect(g.x * s - d / 2, g.y * s - d / 2, d, d);
      }
    }
    if (G.staff && G.staff.list) {
      l = G.staff.list();
      ctx.fillStyle = '#19e0d0'; ctx.strokeStyle = '#0b3b46'; ctx.lineWidth = 1;
      var e = Math.max(2.5, s * 0.8);
      for (i = 0; i < l.length; i++) {
        g = l[i];
        if (typeof g.x !== 'number') continue;
        ctx.fillRect(g.x * s - e / 2, g.y * s - e / 2, e, e);
        ctx.strokeRect(g.x * s - e / 2, g.y * s - e / 2, e, e);
      }
    }
  }
  function viewRect(ctx, s) {
    var v = G.render.main;
    if (!v) return;
    var z = v.cam.z || 0, pts = [v.screenToPlane(0, 0, z), v.screenToPlane(v.w, 0, z), v.screenToPlane(v.w, v.h, z), v.screenToPlane(0, v.h, z)];
    ctx.beginPath();
    for (var i = 0; i < 4; i++) ctx[i ? 'lineTo' : 'moveTo'](pts[i].wx * s, pts[i].wy * s);
    ctx.closePath();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(30,34,48,0.55)'; ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
  }
  function legend(key, col) {
    return h('span.mm-key', null, h('i', { style: { background: col } }), h('span', { text: G.t(key) }));
  }
  var winDef = {
    id: 'minimap', title: 'mm.title', icon: 'map', w: SIZE + 22,
    build: function (body) {
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var canvas = h('canvas.mm-canvas', { style: { width: SIZE + 'px', height: SIZE + 'px' } });
      canvas.width = canvas.height = Math.round(SIZE * dpr);
      var dragging = false;
      function go(ev) {
        var r = canvas.getBoundingClientRect(), m = G.map;
        var x = (ev.clientX - r.left) / r.width * m.W, y = (ev.clientY - r.top) / r.height * m.H;
        x = Math.max(0, Math.min(m.W - 0.01, x)); y = Math.max(0, Math.min(m.H - 0.01, y));
        G.render.main.centerOn(x, y);
        paintNow();
      }
      canvas.addEventListener('pointerdown', function (ev) {
        dragging = true;
        try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic events have no capture */ }
        go(ev); ev.preventDefault();
      });
      canvas.addEventListener('pointermove', function (ev) { if (dragging) go(ev); });
      canvas.addEventListener('pointerup', function () { dragging = false; });
      canvas.addEventListener('pointercancel', function () { dragging = false; });
      function paintNow() {
        var s = draw(canvas, G.state.map, layers), ctx = canvas.getContext('2d');
        if (layers.people) people(ctx, s);
        viewRect(ctx, s);
      }
      body.appendChild(canvas);
      var tog = function (id) {
        return W.toggle({ label: 'mm.layer.' + id, get: function () { return layers[id]; }, set: function (v) { layers[id] = v; paintNow(); } });
      };
      body.appendChild(h('div.mm-toggles', null, tog('own'), tog('paths'), tog('rides'), tog('scenery'), tog('people')));
      body.appendChild(h('div.mm-legend', null,
        legend('mm.key.path', '#e2d6c4'), legend('mm.key.queue', '#6096e8'), legend('mm.key.ride', '#f06e30'),
        legend('mm.key.track', '#9e54d6'), legend('mm.key.shop', '#f6c93a'), legend('mm.key.gate', '#e8483f'),
        legend('mm.key.guest', '#1d2433'), legend('mm.key.staff', '#19e0d0')));
      UI.bind(paintNow);
    },
  };

  UI.toolbar.add({
    id: 'minimap', group: 'info', order: 10, icon: 'map', tip: 'mm.title', key: 'Tab',
    onClick: function () { MM.toggle(); },
    active: function () { return !!UI.getWindow('minimap'); },
  });
  G.keys.register({ id: 'minimap', key: 'Tab', label: 'mm.title', fn: function () { MM.toggle(); } });

  var css = document.createElement('style');
  css.textContent =
    '.mm-canvas{display:block;border-radius:var(--thumb-radius);border:1px solid var(--frame);cursor:crosshair;image-rendering:pixelated;touch-action:none}' +
    '.mm-toggles{display:flex;flex-wrap:wrap;gap:4px 12px}' +
    '.mm-legend{display:flex;flex-wrap:wrap;gap:3px 10px;font-size:11px;color:var(--ink-soft)}' +
    '.mm-key{display:inline-flex;align-items:center;gap:4px}.mm-key i{width:9px;height:9px;border-radius:var(--dot-radius);display:inline-block;border:1px solid var(--swatch-edge)}';
  document.head.appendChild(css);

  G.i18n.add({
    en: {
      'mm.title': 'Map',
      'mm.layer.own': 'Park land', 'mm.layer.paths': 'Paths', 'mm.layer.rides': 'Rides and shops',
      'mm.layer.scenery': 'Scenery', 'mm.layer.people': 'People',
      'mm.key.path': 'Path', 'mm.key.queue': 'Queue', 'mm.key.ride': 'Ride', 'mm.key.track': 'Track',
      'mm.key.shop': 'Shop', 'mm.key.gate': 'Gate', 'mm.key.guest': 'Guest', 'mm.key.staff': 'Staff',
    },
    zh: {
      'mm.title': '地图',
      'mm.layer.own': '乐园用地', 'mm.layer.paths': '步道', 'mm.layer.rides': '设施与商店',
      'mm.layer.scenery': '景观', 'mm.layer.people': '人物',
      'mm.key.path': '步道', 'mm.key.queue': '排队道', 'mm.key.ride': '设施', 'mm.key.track': '轨道',
      'mm.key.shop': '商店', 'mm.key.gate': '大门', 'mm.key.guest': '游客', 'mm.key.staff': '员工',
    },
  });
})();
