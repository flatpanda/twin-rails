// 97-example.ui.js -- EXAMPLE FEATURE (dev only), UI half. Template for:
//   * element drawers with cached procedural sprites (single and multi-tile)
//   * an entity provider pushing thousands of sprites per frame
//   * pick handlers (clicking things in the world)
//   * a tool with ghost preview, cost tip, rotation key and drag painting
//   * a window with tabs, widgets, a virtual list and an embedded viewport
//   * a toolbar button, a shortcut and i18n strings
// UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, R = G.render, UI = G.ui, W = G.w, X = G.gfx, h = UI.h;
  var EX = G.example;

  // ------------------------------------------------------------------ sprites
  // Sprites are described in L-px (zoom-1 pixels) and cached per key and
  // scale; include everything that changes the picture in the key.
  function markerSprite(view, color) {
    return view.sprite('ex.marker:' + color, function () {
      return {
        w: 40, h: 92, ax: 20, ay: 84,
        draw: function (c) {
          var p = G.iso.pen(c, 0);            // the marker looks the same from all sides
          p.shadow(0, 0, 0, 0.26);
          p.cyl(0, 0, 0.16, 0, 1.2, X.PAL.grey, 8);
          p.cyl(0, 0, 0.045, 1.2, 8.6, X.PAL.cream, 6);
          p.ball(0, 0, 8.9, 0.07, X.PAL.yellow);
          // pennant, drawn directly in L-px
          c.beginPath(); c.moveTo(1, -70); c.lineTo(17, -64); c.lineTo(1, -57); c.closePath();
          c.fillStyle = color; c.fill();
          c.strokeStyle = X.PAL.outline; c.lineWidth = 0.7; c.stroke();
        },
      };
    });
  }
  // Pavilion: one sprite for the whole footprint, anchored at the footprint
  // centre. The pen applies the view rotation, so the key includes it.
  function pavilionSprite(view, el) {
    var fw = el.fw, fh = el.fh, rot = view.rot;
    return view.sprite('ex.pav:' + el.color + ':' + fw + 'x' + fh + ':' + el.dir + ':' + rot, function () {
      var half = (fw + fh) / 2;
      return {
        w: half * 64 + 24, h: half * 32 + 110, ax: half * 32 + 12, ay: half * 16 + 100,
        draw: function (c) {
          var p = G.iso.pen(c, rot), hx = fw / 2, hy = fh / 2, i;
          p.box(-hx + 0.04, -hy + 0.04, 0, hx - 0.04, hy - 0.04, 0.9, X.PAL.cream);
          // the entrance step on side `dir`
          var d = el.dir, sx = G.DX[d], sy = G.DY[d];
          p.box(sx * hx - 0.3 - Math.abs(sy) * 0.2, sy * hy - 0.3 - Math.abs(sx) * 0.2, 0,
            sx * hx + 0.3 + Math.abs(sy) * 0.2, sy * hy + 0.3 + Math.abs(sx) * 0.2, 0.5, X.PAL.orange);
          // posts, drawn back to front for this rotation
          var posts = [[-hx + 0.2, -hy + 0.2], [hx - 0.2, -hy + 0.2], [-hx + 0.2, hy - 0.2], [hx - 0.2, hy - 0.2]];
          posts.sort(function (a, b) { return (G.iso.u(a[0], a[1], rot) + G.iso.v(a[0], a[1], rot)) - (G.iso.u(b[0], b[1], rot) + G.iso.v(b[0], b[1], rot)); });
          for (i = 0; i < 4; i++) p.box(posts[i][0] - 0.07, posts[i][1] - 0.07, 0.9, posts[i][0] + 0.07, posts[i][1] + 0.07, 6.5, X.PAL.white);
          // hip roof: four flat-shaded faces, back to front
          var e = 0.18, z0 = 6.5, z1 = 9.8, rx = Math.max(0, hx - hy), ry = Math.max(0, hy - hx);
          var A = [-hx - e, -hy - e, z0], B = [hx + e, -hy - e, z0], Cc = [hx + e, hy + e, z0], D = [-hx - e, hy + e, z0];
          var R1 = [-rx, -ry, z1], R2 = [rx, ry, z1];
          var faces = [A.concat(B, R2, R1), B.concat(Cc, R2), Cc.concat(D, R1, R2), D.concat(A, R1)];
          if (ry > 0) faces = [A.concat(B, R1), B.concat(Cc, R2, R1), Cc.concat(D, R2), D.concat(A, R1, R2)];
          faces.forEach(function (f) {
            var n = f.length / 3, su = 0;
            for (var k = 0; k < n; k++) su += G.iso.u(f[k * 3], f[k * 3 + 1], rot) + G.iso.v(f[k * 3], f[k * 3 + 1], rot);
            f.depth = su / n;
          });
          faces.sort(function (a, b) { return a.depth - b.depth; });
          p.outline = X.PAL.outline;
          for (i = 0; i < 4; i++) p.face(faces[i], el.color);
          p.outline = null;
          p.ball(0, 0, z1 + 0.5, 0.09, X.PAL.yellow);
        },
      };
    });
  }
  // Hot path (thousands per frame): keep sprite references in a small
  // per-scale table instead of building a cache key for every entity.
  var dotSprites = {};
  function dotSprite(view, ci) {
    var set = dotSprites[view.k] || (dotSprites[view.k] = []);
    if (set[ci]) return set[ci];
    var color = EX.COLORS[ci], small = view.k < 0.75;      // cheaper look when zoomed out
    set[ci] = view.sprite('ex.dot:' + ci, function () {
      if (small) {
        return {
          w: 8, h: 16, ax: 4, ay: 14,
          draw: function (c) { c.fillStyle = color; c.fillRect(-2.5, -11, 5, 9); c.fillStyle = '#f3c9a5'; c.fillRect(-2, -14, 4, 4); },
        };
      }
      return {
        w: 14, h: 22, ax: 7, ay: 19,
        draw: function (c) {
          var p = G.iso.pen(c, 0);
          p.shadow(0, 0, 0, 0.1);
          p.cone(0, 0, 0.1, 0, 1.6, color, 6);
          p.ball(0, 0, 1.75, 0.062, '#f3c9a5');
        },
      };
    });
    return set[ci];
  }

  // ------------------------------------------------------------------ drawers
  // draw(view, ctx, el, x, y, sx, sy): (sx, sy) is the tile centre at el.z.
  R.registerElementDrawer('ex.marker', function (view, ctx, el, x, y, sx, sy) {
    view.blit(ctx, markerSprite(view, el.color), sx, sy);
  });
  R.registerElementDrawer('ex.pavilion', {
    draw: function (view, ctx, el, x, y, sx, sy) {
      // Support column where the ground is lower than the platform: plain
      // vector drawing works too (and is pickable like sprites).
      var gap = el.z - M.minZ(x, y);
      if (gap > 0) {
        ctx.fillStyle = '#8d939c';
        ctx.fillRect(sx - 3, sy, 6, gap * 8);
        ctx.fillStyle = '#6f757e';
        ctx.fillRect(sx, sy, 3, gap * 8);
      }
      // Every part calls drawFootprint; each draws only its own column strip.
      view.drawFootprint(ctx, pavilionSprite(view, el), el, x, y);
    },
  });

  // ---------------------------------------------------------- entity provider
  R.registerEntityProvider('ex.dots', function (view) {
    var st = G.state.example;
    if (!st || !st.enabled) return;
    var d = st.dots, alpha = G.sim.speed ? G.sim.alpha : 0;
    for (var i = 0; i < d.length; i++) {
      var o = d[i];
      // Extrapolate by the fraction of the next tick for smooth 60 fps motion.
      // kind + id make the sprite clickable through G.pick.register('ex.dot').
      view.addSprite(dotSprite(view, o.color), o.x + o.dx * alpha, o.y + o.dy * alpha, o.z, 'ex.dot', o.id);
    }
  }, { category: 'guest' });

  // ------------------------------------------------------------ pick handlers
  var selected = { dot: 0 };
  G.pick.register('ex.dot', {
    click: function (t) { selected.dot = t.id; openWindow('dots'); },
  });
  G.pick.register('ex.marker', {
    click: function (t) { UI.toast('ex.clicked', { params: { name: G.t('ex.marker'), x: t.x, y: t.y } }); },
  });
  G.pick.register('ex.pavilion', {
    click: function (t) { UI.toast('ex.clicked', { params: { name: G.t('ex.pavilion'), x: t.x, y: t.y } }); },
  });

  // --------------------------------------------------------------------- tool
  var ui = { mode: 'marker', color: EX.COLORS[0], dir: 0, paint: true };
  var hover = null, lastPaint = '';
  function previewAt(p) {
    // Returns {action, args, result, ghosts} for the tile under the pointer.
    if (!p || !p.onMap) return null;
    if (ui.mode === 'remove') {
      var args = { x: p.x, y: p.y }, hit = p.pick({ entities: false });
      if (hit && hit.type === 'element') args = { x: hit.x, y: hit.y, id: hit.el.id };
      return { action: EX.remove, args: args, result: EX.remove(args, { test: true }), ghosts: [] };
    }
    if (ui.mode === 'marker') {
      var a = { x: p.x, y: p.y, color: ui.color }, r = EX.placeMarker(a, { test: true });
      var z = r.ok ? r.z : M.maxZ(p.x, p.y);
      return { action: EX.placeMarker, args: a, result: r, ghosts: [{ x: p.x, y: p.y, el: { t: 'ex.marker', z: z, top: z + 9, color: ui.color } }] };
    }
    // pavilion: centre the footprint on the pointer
    var s = M.rotSize(EX.PAV_W, EX.PAV_H, ui.dir);
    var pa = { x: p.x - Math.floor((s.w - 1) / 2), y: p.y - Math.floor((s.h - 1) / 2), dir: ui.dir, color: ui.color };
    var pr = EX.placePavilion(pa, { test: true }), ghosts = [], pz = pr.ok ? pr.z : 0, ox, oy;
    if (!pr.ok) for (oy = 0; oy < s.h; oy++) for (ox = 0; ox < s.w; ox++) if (M.inBounds(pa.x + ox, pa.y + oy)) pz = Math.max(pz, M.maxZ(pa.x + ox, pa.y + oy));
    for (oy = 0; oy < s.h; oy++) {
      for (ox = 0; ox < s.w; ox++) {
        ghosts.push({ x: pa.x + ox, y: pa.y + oy, el: { t: 'ex.pavilion', z: pz, top: pz + 10, dir: ui.dir, color: ui.color, ox: ox, oy: oy, fw: s.w, fh: s.h } });
      }
    }
    return { action: EX.placePavilion, args: pa, result: pr, ghosts: ghosts, rect: { x: pa.x, y: pa.y, w: s.w, h: s.h } };
  }
  function refresh(p) {
    hover = previewAt(p);
    if (!hover) { R.clearGhosts(); G.tools.setTip(null); return; }
    R.setGhosts(hover.ghosts);
    var r = hover.result;
    if (r.ok) G.tools.setTip((r.cost < 0 ? '+' : '') + G.fmt.money(Math.abs(r.cost)), 'cost');
    else G.tools.setTip(G.tErr(r), 'error');
  }
  function commit() {
    if (!hover) return;
    var r = hover.action(hover.args);
    if (!r.ok) UI.toastResult(r);
    return r;
  }
  var tool = {
    id: 'ex.build',
    cursor: 'crosshair',
    window: 'example',      // the tool rule: this window closes with the tool and the tool ends with it
    onHover: function (p) { refresh(p); },
    onDown: function (p) { refresh(p); lastPaint = p.x + ',' + p.y; commit(); refresh(p); },
    onDrag: function (p) {
      refresh(p);
      // Drag painting for markers and removal: one action per new tile.
      if (!p.onMap || ui.mode === 'pavilion' || !ui.paint) return;
      var key = p.x + ',' + p.y;
      if (key === lastPaint) return;
      lastPaint = key;
      if (hover && hover.result.ok) { hover.action(hover.args); refresh(p); }
    },
    onKey: function (ev) {
      if (ev.key === 'r' || ev.key === 'R') {
        ui.dir = (ui.dir + 1) & 3;
        refresh(G.input.pointer());
        return true;
      }
      return false;
    },
    onCancel: function () { hover = null; },
    // drawOverlay runs in L-px space after the world: highlight the footprint.
    drawOverlay: function (view, ctx) {
      if (!hover) return;
      var ok = hover.result.ok, fill = ok ? 'rgba(80,220,140,0.28)' : 'rgba(240,70,60,0.32)', line = ok ? '#2fbf71' : '#e0443c';
      if (hover.rect) view.markRect(ctx, hover.rect.x, hover.rect.y, hover.rect.x + hover.rect.w - 1, hover.rect.y + hover.rect.h - 1, fill, line, 1.5);
      else view.markTile(ctx, hover.args.x, hover.args.y, fill, line, 2);
    },
  };
  function setMode(m) {
    ui.mode = m;
    if (!G.tools.isActive('ex.build')) G.tools.activate(tool);
    else refresh(G.input.pointer());
  }

  // ------------------------------------------------------------------- window
  var demo = { price: 250, level: 40, choice: 'b', text: 'Skyrail', on: true, swatch: X.SWATCHES[2], history: [] };
  var winDef = {
    id: 'example', title: 'ex.win.title', icon: 'cube', w: 330,
    tabs: [
      {
        id: 'build', icon: 'coaster', title: 'ex.tab.build',
        build: function (body) {
          body.appendChild(W.tabs({
            tabs: [{ id: 'marker', label: 'ex.marker', icon: 'land' }, { id: 'pavilion', label: 'ex.pavilion', icon: 'shop' }, { id: 'remove', label: 'ex.remove', icon: 'bulldoze' }],
            get: function () { return G.tools.isActive('ex.build') ? ui.mode : null; },
            set: setMode,
          }));
          body.appendChild(W.group('ex.colour', W.swatches({ colors: EX.COLORS, get: function () { return ui.color; }, set: function (c) { ui.color = c; } })));
          body.appendChild(W.row(
            W.label('ex.direction'), W.spacer(),
            W.iconButton({ icon: 'rotCW', tip: 'ex.rotate', onClick: function () { ui.dir = (ui.dir + 1) & 3; } }),
            W.label(function () { return G.t('ex.dir.' + ui.dir); })));
          body.appendChild(W.toggle({ label: 'ex.paint', get: function () { return ui.paint; }, set: function (v) { ui.paint = v; } }));
          body.appendChild(W.kv('ex.built', function () { return String(G.state.example.built); }));
          body.appendChild(h('div.w-note', { text: G.t('ex.hint') }));
        },
      },
      {
        id: 'dots', icon: 'guests', title: 'ex.tab.dots',
        build: function (body) {
          var dots = function () { return G.state.example.dots; };
          body.appendChild(W.row(
            W.button({ label: 'ex.spawn10', small: true, onClick: function () { EX.spawnDots(10); } }),
            W.button({ label: 'ex.spawn500', small: true, onClick: function () { EX.spawnDots(500); } }),
            W.button({ label: 'ex.clear', small: true, danger: true, onClick: function () { UI.confirm({ text: 'ex.confirmClear', danger: true, onYes: EX.clearDots }); } }),
            W.spacer(), W.label(function () { return G.fmt.int(dots().length); })));
          body.appendChild(W.list({
            height: 132, rowH: 22, empty: 'ex.noDots',
            count: function () { return dots().length; },
            row: function (i, el) {
              var d = dots()[i], s = G.t('ex.dotRow', { id: d.id, x: d.x.toFixed(1), y: d.y.toFixed(1) });
              if (el.textContent !== s) el.textContent = s;
            },
            selected: function (i) { return dots()[i].id === selected.dot; },
            onClick: function (i) { selected.dot = dots()[i].id; },
          }));
          // Embedded live viewport following the selected dot. It is destroyed
          // with this window (close, tab switch, rebuild) automatically.
          body.appendChild(W.row(
            W.viewport({
              w: 150, h: 110, zoom: 1,
              follow: function () { var d = EX.dotById(selected.dot) || dots()[0]; return d ? { x: d.x, y: d.y, z: d.z } : null; },
            }),
            W.col(
              W.kv('ex.selected', function () { return selected.dot ? '#' + selected.dot : G.t('ui.none'); }),
              W.button({ label: 'ex.locate', icon: 'target', small: true, disabled: function () { return !EX.dotById(selected.dot); }, onClick: function () { var d = EX.dotById(selected.dot); UI.goTo(d.x, d.y, d.z); } }))));
        },
      },
      {
        id: 'widgets', icon: 'gear', title: 'ex.tab.widgets',
        build: function (body) {
          body.appendChild(W.row(W.label('ex.w.price'), W.spacer(), W.price({ get: function () { return demo.price; }, set: function (v) { demo.price = v; }, max: 2000 })));
          body.appendChild(W.row(W.label('ex.w.slider'), W.spacer(), W.slider({ min: 0, max: 100, step: 5, width: 120, get: function () { return demo.level; }, set: function (v) { demo.level = v; }, format: function (v) { return v + '%'; } })));
          body.appendChild(W.bar({ label: 'ex.w.bar', get: function () { return demo.level / 100; }, color: function (v) { return v > 0.66 ? '#3fa55b' : v > 0.33 ? '#f6b93b' : '#d8433b'; } }));
          body.appendChild(W.row(W.label('ex.w.dropdown'), W.spacer(), W.dropdown({
            options: [{ value: 'a', label: 'ex.w.optA' }, { value: 'b', label: 'ex.w.optB' }, { value: 'c', label: 'ex.w.optC' }],
            get: function () { return demo.choice; }, set: function (v) { demo.choice = v; },
          })));
          body.appendChild(W.row(W.label('ex.w.text'), W.spacer(), W.textInput({ width: 130, get: function () { return demo.text; }, set: function (v) { demo.text = v; } })));
          body.appendChild(W.row(W.toggle({ label: 'ex.w.toggle', get: function () { return demo.on; }, set: function (v) { demo.on = v; } }), W.spacer(),
            W.button({ label: 'ex.w.toast', small: true, onClick: function () { UI.toast('ex.w.toastText', { kind: demo.on ? 'good' : 'error', params: { text: demo.text } }); } })));
          body.appendChild(W.swatches({ get: function () { return demo.swatch; }, set: function (c) { demo.swatch = c; } }));
          body.appendChild(W.chart({
            w: 306, h: 110, zeroLine: true, format: function (v) { return G.fmt.money(v, { whole: true }); },
            series: function () { return [{ color: demo.swatch, label: 'sb.cash', data: demo.history }, { color: '#17a398', label: 'ex.w.dots', data: demo.history.map(function (v, i) { return v * 0.5 + i * 900; }) }]; },
          }));
        },
      },
    ],
    update: function () {
      // Called ~4x per second while open: feed the demo chart.
      demo.history.push(G.finance.cash() + Math.round(Math.sin(demo.history.length / 3) * 30000));
      if (demo.history.length > 40) demo.history.shift();
    },
  };
  function openWindow(tab) {
    var w = UI.openWindow(winDef);
    if (tab) w.setTab(tab);
    return w;
  }
  EX.openWindow = openWindow;

  // ------------------------------------------------------- toolbar + shortcut
  function enabled() { return !!(G.state && G.state.example && G.state.example.enabled); }
  UI.toolbar.add({
    id: 'example', group: 'build', order: 99, icon: 'cube', tip: 'ex.win.title', key: 'x',
    onClick: function () { UI.toggleWindow(winDef); },
    active: function () { return !!UI.getWindow('example') || G.tools.isActive('ex.build'); },
    hidden: function () { return !enabled(); },
  });
  G.keys.register({ id: 'example', key: 'x', group: 'build', label: 'ex.win.title', when: enabled, fn: function () { UI.toggleWindow(winDef); } });
  G.events.on('gameLoaded', function () { selected.dot = 0; });
  G.events.on('exampleToggled', function (on) { if (!on) { UI.closeWindow('example'); if (G.tools.isActive('ex.build')) G.tools.cancel(); } });

  G.i18n.add({
    en: {
      'ex.win.title': 'Example feature', 'ex.tab.build': 'Build', 'ex.tab.dots': 'Dots', 'ex.tab.widgets': 'Widget gallery',
      'ex.remove': 'Remove', 'ex.colour': 'Colour', 'ex.direction': 'Direction', 'ex.rotate': 'Rotate (R)',
      'ex.dir.0': 'North', 'ex.dir.1': 'East', 'ex.dir.2': 'South', 'ex.dir.3': 'West',
      'ex.paint': 'Drag to paint', 'ex.built': 'Objects placed', 'ex.hint': 'Pick a mode, then click the land. R rotates, Esc or right-click cancels.',
      'ex.spawn10': '+10 dots', 'ex.spawn500': '+500 dots', 'ex.clear': 'Clear', 'ex.confirmClear': 'Remove all dots?', 'ex.noDots': 'No dots yet',
      'ex.dotRow': 'Dot #{id} at {x}, {y}', 'ex.selected': 'Selected', 'ex.locate': 'Locate',
      'ex.clicked': '{name} at tile {x}, {y}',
      'ex.w.price': 'Price spinner', 'ex.w.slider': 'Slider', 'ex.w.bar': 'Stat bar', 'ex.w.dropdown': 'Dropdown',
      'ex.w.optA': 'Gentle', 'ex.w.optB': 'Thrilling', 'ex.w.optC': 'Extreme', 'ex.w.text': 'Text input', 'ex.w.toggle': 'Toggle',
      'ex.w.toast': 'Show toast', 'ex.w.toastText': 'Hello from {text}', 'ex.w.dots': 'Second series',
    },
    zh: {
      'ex.win.title': '示例功能', 'ex.tab.build': '建造', 'ex.tab.dots': '小点', 'ex.tab.widgets': '控件一览',
      'ex.remove': '拆除', 'ex.colour': '颜色', 'ex.direction': '朝向', 'ex.rotate': '旋转 (R)',
      'ex.dir.0': '北', 'ex.dir.1': '东', 'ex.dir.2': '南', 'ex.dir.3': '西',
      'ex.paint': '拖动连续放置', 'ex.built': '已放置物体', 'ex.hint': '选择模式后点击地面。按 R 旋转，按 Esc 或右键取消。',
      'ex.spawn10': '+10 个小点', 'ex.spawn500': '+500 个小点', 'ex.clear': '清空', 'ex.confirmClear': '要移除所有小点吗？', 'ex.noDots': '还没有小点',
      'ex.dotRow': '小点 #{id} 位于 {x}, {y}', 'ex.selected': '当前选中', 'ex.locate': '定位',
      'ex.clicked': '{name}，位于格子 {x}, {y}',
      'ex.w.price': '价格调节', 'ex.w.slider': '滑块', 'ex.w.bar': '状态条', 'ex.w.dropdown': '下拉框',
      'ex.w.optA': '温和', 'ex.w.optB': '刺激', 'ex.w.optC': '极限', 'ex.w.text': '文本输入', 'ex.w.toggle': '开关',
      'ex.w.toast': '显示提示', 'ex.w.toastText': '来自 {text} 的问候', 'ex.w.dots': '第二条曲线',
    },
  });
})();
