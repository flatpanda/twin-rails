// 30-terrain.ui.js -- landscaping tools (UI half of G.terrain): land (raise /
// lower by click, vertical drag or keys, tile brush or corner, sharp / hill /
// level modes), water level, surface and cliff-face paint, land purchase and
// the area bulldozer (scenery, optionally paths and path furniture), with
// highlight overlays, cost and height tips, the options window and five
// toolbar buttons (group 'build', order 10..14). UI LAYER.
//
// One window, one tool at a time: the window is open exactly while one of
// the five tools is armed. Every tool names it (`window: 'terrain'`), so the
// tool rule of 73-input.ui.js does the rest: Escape, a right-click or another
// module's tool closes the window; closing it cancels the tool.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, R = G.render, UI = G.ui, W = G.w, X = G.gfx, T = G.terrain, h = UI.h;
  var STEP = G.C.LAND_STEP;

  var ui = {
    size: 1, mode: 'sharp', what: 'surface', surface: M.SURF.GRASS, edge: M.EDGE.EARTH, hillLevel: false,
    clear: { scenery: true, path: false, item: false },      // what the bulldozer takes
    buy: 'land',                                             // what the buy tool buys: 'land' | 'rights'
  };
  var OK_FILL = 'rgba(80,220,140,0.26)', OK_LINE = '#2fbf71', BAD_FILL = 'rgba(240,70,60,0.3)', BAD_LINE = '#e0443c';
  var SOFT_FILL = 'rgba(255,255,255,0.13)', WET_FILL = 'rgba(70,170,240,0.34)', WET_LINE = '#2c86cf';
  // The surfaces and the cliff face the fusion added (ported from Lift Hill Tycoon, flat-look colours):
  // registered with the renderer here, and offered in the swatch rows by their own colour.
  // `alt` is the occasional variation the renderer mixes in. The checkerboard carries its second
  // colour as `check` (the renderer paints alternate tiles with it); `deco` names a decoration the
  // renderer paints on the surface (G.render.surfaceDeco: tufts of grass, cracks and glints on ice).
  var EXTRA_SURF = {
    6: { color: '#c0623f', alt: '#a9573a' },                          // red soil
    7: { color: '#e9e4d6', alt: '#d6cfbd', checker: true, check: '#5b6070' },   // checkerboard
    8: { color: '#5aa43e', alt: '#8cc052', deco: 'tufts' },           // grass tufts
    9: { color: '#cfe8f4', alt: '#b4d9ee', deco: 'glint' },           // ice
  };
  var EXTRA_EDGE = { 4: { color: '#9cc9e3' } };   // ice face
  (function () {
    var id;
    for (id in EXTRA_SURF) R.setSurfaceStyle(+id, EXTRA_SURF[id]);
    for (id in EXTRA_EDGE) R.setEdgeStyle(+id, EXTRA_EDGE[id]);
  })();

  function money(c) { return G.fmt.money(Math.abs(c)); }
  /** A height in zu as the number the height marks show (land steps). */
  function hz(z) { return G.fmt.num(z / STEP, z % STEP ? 1 : 0); }
  function sizeKey(ev) {
    if (ev.key === '[' || ev.key === ',') { ui.size = Math.max(1, ui.size - 1); return true; }
    if (ev.key === ']' || ev.key === '.') { ui.size = Math.min(T.MAX_BRUSH, ui.size + 1); return true; }
    return false;
  }
  /** +1 / -1 for the raise and lower keys (T / V, Page Up / Page Down), else 0. */
  function stepKey(ev) {
    var k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return 0;
    return k === 't' || k === 'PageUp' ? 1 : k === 'v' || k === 'PageDown' ? -1 : 0;
  }
  function rehover(tool) { var p = G.input.pointer(); if (p && tool.onHover) tool.onHover(p); }
  // A step moves the land (or the water) under a pointer that stands still,
  // so the same pixel may then hit a neighbour or a corner. The selection of
  // the last click or key step therefore sticks until the pointer moves.
  var stick = null;             // {px, py, sel}
  function stuck(p) {
    if (stick && p && Math.abs(p.px - stick.px) + Math.abs(p.py - stick.py) <= 2) return stick.sel;
    stick = null;
    return null;
  }
  function hold(sel) { var p = G.input.pointer(); stick = p ? { px: p.px, py: p.py, sel: sel } : null; }
  function markArea(view, ctx, rc, ok) {
    view.markRect(ctx, rc.x0, rc.y0, rc.x1, rc.y1, ok ? OK_FILL : BAD_FILL, ok ? OK_LINE : BAD_LINE, 1.5);
  }
  // Vertical drag -> whole steps. fn(dir) performs one step and returns its
  // result. A step needs 16 px at zoom 1 and never less than 10 px, so that a
  // plain click (drag.used stays false) is told from a drag at any zoom.
  function dragSteps(drag, p, fn) {
    var px = Math.max(10, 16 * R.main.zoom), want = Math.round((drag.py - p.py) / px);
    while (drag.done !== want) {
      drag.used = true;
      var dir = want > drag.done ? 1 : -1, r = fn(dir);
      if (!r.ok) {
        if (drag.err !== r.err) { drag.err = r.err; UI.toastResult(r); }
        drag.py = p.py + drag.done * px;          // re-anchor: try again after another full step
        break;
      }
      drag.err = null;
      drag.done += dir;
    }
  }
  // Cursor tip of an up / down tool: what is there now, and what a step costs either way.
  function updownTip(key, now, up, down) {
    if (!up.ok && !down.ok) { G.tools.setTip(G.tErr(up), 'error'); return; }
    G.tools.setTip(G.t(key, { h: now, up: up.ok ? money(up.cost) : '–', down: down.ok ? money(down.cost) : '–' }), 'cost');
  }
  // Tiles an operation would touch (hill mode and water reach past the brush).
  function markPlan(view, ctx, pv) {
    var n;
    if (!pv || !pv.ok) return;
    if (pv.tiles && pv.tiles.length < 500) {
      for (n = 0; n < pv.tiles.length; n++) view.markTile(ctx, pv.tiles[n].x, pv.tiles[n].y, pv.tiles[n].level !== undefined ? WET_FILL : SOFT_FILL, null);
    }
    if (pv.flood) for (n = 0; n < pv.flood.length; n++) view.markTile(ctx, pv.flood[n].x, pv.flood[n].y, WET_FILL, null);
    if (pv.stopped) for (n = 0; n < pv.stopped.length && n < 80; n++) view.markTile(ctx, pv.stopped[n].x, pv.stopped[n].y, null, BAD_LINE, 1);
  }

  // ---------------------------------------------------------------- land tool
  var land = { sel: null, up: null, down: null, drag: null };
  function landSel(p) {
    if (ui.mode !== 'level' && ui.size === 1 && !p.center && p.face === undefined) return { x: p.x, y: p.y, corner: p.corner, size: 1 };
    return { x: p.x, y: p.y, size: ui.size };
  }
  function landArgs(sel, delta) {
    return { x: sel.x, y: sel.y, size: sel.size, corner: sel.corner, delta: delta, mode: ui.mode === 'hill' ? 'hill' : 'sharp' };
  }
  /** Height of what the land tool points at: "4" or "3 – 5" (land steps). */
  function landHeight(sel) {
    if (!sel || !M.inBounds(sel.x, sel.y)) return '';
    if (sel.corner !== undefined) return hz(M.cornerZ(sel.x, sel.y, sel.corner));
    var rc = T.brushRect(sel.x, sel.y, sel.size), lo = Infinity, hi = -Infinity;
    for (var y = rc.y0; y <= rc.y1; y++) for (var x = rc.x0; x <= rc.x1; x++) { lo = Math.min(lo, M.minZ(x, y)); hi = Math.max(hi, M.maxZ(x, y)); }
    return lo === hi ? hz(lo) : hz(lo) + ' – ' + hz(hi);
  }
  function levelArgs(x, y, z) { return { x: x, y: y, size: ui.size, z: z, mode: ui.hillLevel ? 'hill' : 'sharp' }; }
  // The window's height line follows the pointer: refresh it when its text changes.
  var shownLine = '';
  function syncLine() { var l = heightLine(); if (l !== shownLine) { shownLine = l; UI.invalidate(); } }
  function landPreview(sel) {
    land.sel = sel;
    landPreview2(sel);
    syncLine();
  }
  function landPreview2(sel) {
    if (ui.mode === 'level') {
      land.z = land.drag ? land.drag.z : sel.z;
      land.up = T.level(levelArgs(sel.x, sel.y, land.z), { test: true });
      land.down = null;
      G.tools.setTip(land.up.ok ? G.t('terrain.tip.level', { h: hz(land.z), cost: money(land.up.cost) }) : G.tErr(land.up), land.up.ok ? 'cost' : 'error');
      return;
    }
    land.up = T.adjust(landArgs(sel, 1), { test: true });
    land.down = T.adjust(landArgs(sel, -1), { test: true });
    updownTip('terrain.tip.land', landHeight(sel), land.up, land.down);
  }
  // One step up or down where the tool points (click, Shift+click, keys).
  function landStep(dir) {
    var sel = land.sel;
    if (!sel || ui.mode === 'level') return;
    UI.toastResult(T.adjust(landArgs(sel, dir)));
    hold(sel);
    landPreview(sel);
    UI.invalidate();
  }
  var landTool = {
    id: 'terrain.land', window: 'terrain', cursor: 'ns-resize', water: false,
    onHover: function (p) {
      if (land.drag) return;
      var held = ui.mode === 'level' ? null : stuck(p);
      if (held) { landPreview(held); return; }
      if (!p.onMap) { land.sel = null; G.tools.setTip(null); return; }
      var sel = landSel(p);
      sel.z = Math.round(p.z / STEP) * STEP;
      landPreview(sel);
    },
    onDown: function (p) {
      var held = ui.mode === 'level' ? null : stuck(p);
      if (!p.onMap && !held) return;
      var sel = held || landSel(p);
      land.drag = { py: p.py, done: 0, err: null, used: false, shift: p.shift, z: Math.round(p.z / STEP) * STEP, last: '' };
      landPreview(sel);
      if (ui.mode === 'level') landTool.onDrag(p);
    },
    onDrag: function (p) {
      var d = land.drag;
      if (!d) return;
      if (ui.mode === 'level') {
        if (!p.onMap || d.last === p.x + ',' + p.y) return;
        d.last = p.x + ',' + p.y;
        var r = T.level(levelArgs(p.x, p.y, d.z));
        if (!r.ok && d.err !== r.err) { d.err = r.err; UI.toastResult(r); }
        landPreview({ x: p.x, y: p.y, size: ui.size });
        return;
      }
      var sel = land.sel;
      dragSteps(d, p, function (dir) { return T.adjust(landArgs(sel, dir)); });
      landPreview(sel);
    },
    onUp: function () {
      var d = land.drag;
      land.drag = null;
      // a press without a drag: one step up, or down with Shift
      if (d && !d.used && ui.mode !== 'level') landStep(d.shift ? -1 : 1);
      rehover(landTool);
    },
    onKey: function (ev) {
      if (sizeKey(ev)) { stick = null; rehover(landTool); UI.invalidate(); return true; }
      var dir = stepKey(ev);
      if (dir && !land.drag) {
        if (ui.mode !== 'level') landStep(dir);
        return true;
      }
      if (ev.key === 'Enter' && ui.mode === 'level' && land.sel && !land.drag) {
        if (!ev.repeat) { UI.toastResult(T.level(levelArgs(land.sel.x, land.sel.y, land.z))); rehover(landTool); }
        return true;
      }
      return false;
    },
    onCancel: function () { land.sel = land.drag = stick = null; },
    drawOverlay: function (view, ctx) {
      var s = land.sel;
      if (!s) return;
      var ok = (land.up && land.up.ok) || (land.down && land.down.ok), pv = land.up && land.up.ok ? land.up : land.down;
      markPlan(view, ctx, pv);
      var bad = !ok && land.up && land.up.x !== undefined ? land.up : null;
      if (bad) view.markTile(ctx, bad.x, bad.y, BAD_FILL, BAD_LINE, 2);
      if (s.corner !== undefined) {
        view.markTile(ctx, s.x, s.y, null, ok ? OK_LINE : BAD_LINE, 1);
        view.markCorner(ctx, s.x, s.y, s.corner, ok ? OK_LINE : BAD_LINE, 6);
      } else markArea(view, ctx, T.brushRect(s.x, s.y, s.size), ok);
    },
  };

  // --------------------------------------------------------------- water tool
  var water = { sel: null, up: null, down: null, drag: null };
  function waterArgs(sel, delta) { return { x: sel.x, y: sel.y, size: sel.size, delta: delta }; }
  /** Water level under the brush ("3.5"), or '' when it is dry. */
  function waterHeight(sel) {
    if (!sel || !M.inBounds(sel.x, sel.y)) return '';
    var rc = T.brushRect(sel.x, sel.y, sel.size), hi = 0;
    for (var y = rc.y0; y <= rc.y1; y++) for (var x = rc.x0; x <= rc.x1; x++) hi = Math.max(hi, M.waterZ(x, y));
    return hi ? hz(hi) : '';
  }
  function waterPreview(sel) {
    water.sel = sel;
    water.up = T.setWater(waterArgs(sel, 1), { test: true });
    water.down = T.setWater(waterArgs(sel, -1), { test: true });
    var now = waterHeight(sel);
    updownTip(now ? 'terrain.tip.water' : 'terrain.tip.dry', now, water.up, water.down);
    syncLine();
  }
  function waterStep(dir) {
    var sel = water.sel;
    if (!sel) return;
    UI.toastResult(T.setWater(waterArgs(sel, dir)));
    hold(sel);
    waterPreview(sel);
    UI.invalidate();
  }
  // What the water tool points at. On the wall of a pit (a cliff face) that
  // is the hollow in front of the wall, not the land the wall belongs to.
  function waterSel(p) {
    var x = p.x, y = p.y;
    if (p.face !== undefined && M.inBounds(x + G.DX[p.face], y + G.DY[p.face])) { x += G.DX[p.face]; y += G.DY[p.face]; }
    return { x: x, y: y, size: ui.size };
  }
  var waterTool = {
    id: 'terrain.water', window: 'terrain', cursor: 'ns-resize',
    onHover: function (p) {
      if (water.drag) return;
      var held = stuck(p);
      if (held) { waterPreview(held); return; }
      if (!p.onMap) { water.sel = null; G.tools.setTip(null); return; }
      waterPreview(waterSel(p));
    },
    onDown: function (p) {
      var held = stuck(p);
      if (!p.onMap && !held) return;
      water.drag = { py: p.py, done: 0, err: null, used: false, shift: p.shift };
      waterPreview(held || waterSel(p));
    },
    onDrag: function (p) {
      var d = water.drag, sel = water.sel;
      if (!d) return;
      dragSteps(d, p, function (dir) { return T.setWater(waterArgs(sel, dir)); });
      waterPreview(sel);
    },
    onUp: function () {
      var d = water.drag;
      water.drag = null;
      if (d && !d.used) waterStep(d.shift ? -1 : 1);
      rehover(waterTool);
    },
    onKey: function (ev) {
      if (sizeKey(ev)) { stick = null; rehover(waterTool); UI.invalidate(); return true; }
      var dir = stepKey(ev);
      if (dir && !water.drag) { waterStep(dir); return true; }
      return false;
    },
    onCancel: function () { water.sel = water.drag = stick = null; },
    drawOverlay: function (view, ctx) {
      var s = water.sel;
      if (!s) return;
      var rc = T.brushRect(s.x, s.y, s.size), ok = water.up.ok || water.down.ok;
      markPlan(view, ctx, water.up.ok ? water.up : water.down);
      // where it goes wrong: the tile the water would escape to, flood or belong to
      var bad = !ok && water.up.x !== undefined ? water.up : null;
      if (bad && (bad.x < rc.x0 || bad.x > rc.x1 || bad.y < rc.y0 || bad.y > rc.y1)) view.markTile(ctx, bad.x, bad.y, BAD_FILL, BAD_LINE, 2);
      view.markRect(ctx, rc.x0, rc.y0, rc.x1, rc.y1, ok ? null : BAD_FILL, ok ? WET_LINE : BAD_LINE, 1.5);
    },
  };

  // --------------------------------------------------------------- paint tool
  var paint = { sel: null, res: null, last: '' };
  function paintArgs(x, y) {
    var a = { x: x, y: y, size: ui.size };
    if (ui.what === 'surface') a.surface = ui.surface; else a.edge = ui.edge;
    return a;
  }
  function paintHover(p) {
    if (!p.onMap) { paint.sel = null; G.tools.setTip(null); return; }
    paint.sel = { x: p.x, y: p.y, size: ui.size };
    paint.res = T.paint(paintArgs(p.x, p.y), { test: true });
    G.tools.setTip(paint.res.ok ? money(paint.res.cost) : G.tErr(paint.res), paint.res.ok ? 'cost' : 'error');
  }
  function paintApply(p) {
    if (!p.onMap || paint.last === p.x + ',' + p.y) return;
    paint.last = p.x + ',' + p.y;
    var r = T.paint(paintArgs(p.x, p.y));
    if (!r.ok && r.err !== 'err.notOwned' && r.err !== 'err.rightsOnly') UI.toastResult(r);
    paintHover(p);
  }
  var paintTool = {
    id: 'terrain.paint', window: 'terrain', cursor: 'crosshair', water: false,
    onHover: paintHover,
    onDown: function (p) { paint.last = ''; paintApply(p); },
    onDrag: paintApply,
    onKey: function (ev) { if (sizeKey(ev)) { rehover(paintTool); UI.invalidate(); return true; } return false; },
    onCancel: function () { paint.sel = null; },
    drawOverlay: function (view, ctx) {
      var s = paint.sel;
      if (s) markArea(view, ctx, T.brushRect(s.x, s.y, s.size), paint.res && paint.res.ok);
    },
  };

  // ------------------------------------------------- rectangle tools: buy, clear
  function rectTool(id, action, tipText, overlay) {
    var st = { a: null, b: null, res: null }, tool;
    function preview() {
      if (!st.a) { G.tools.setTip(null); return; }
      st.res = action({ x0: st.a.x, y0: st.a.y, x1: st.b.x, y1: st.b.y }, { test: true });
      G.tools.setTip(st.res.ok ? tipText(st.res) : G.tErr(st.res), st.res.ok ? 'cost' : 'error');
    }
    tool = {
      id: id, window: 'terrain', cursor: 'crosshair', water: id !== 'terrain.buy',
      state: st,
      preview: preview,
      onHover: function (p) {
        if (st.dragging) return;
        st.a = st.b = p.onMap ? { x: p.x, y: p.y } : null;
        preview();
      },
      onDown: function (p) {
        if (!p.onMap) return;
        st.dragging = true;
        st.a = st.b = { x: p.x, y: p.y };
        preview();
      },
      onDrag: function (p) {
        if (!st.dragging || !p.onMap) return;
        st.b = { x: p.x, y: p.y };
        preview();
      },
      onUp: function (p) {
        if (!st.dragging) return;
        st.dragging = false;
        UI.toastResult(action({ x0: st.a.x, y0: st.a.y, x1: st.b.x, y1: st.b.y }));
        st.a = st.b = p && p.onMap ? { x: p.x, y: p.y } : null;
        preview();
      },
      onCancel: function () { st.a = st.b = null; st.dragging = false; if (tool.onDeactivate) tool.onDeactivate(); },
      drawOverlay: function (view, ctx) {
        if (!st.a) return;
        var ok = st.res && st.res.ok;
        if (overlay && ok) overlay(view, ctx, st.res);
        view.markRect(ctx, st.a.x, st.a.y, st.b.x, st.b.y, null, ok ? OK_LINE : BAD_LINE, 1.5);
      },
    };
    return tool;
  }
  // "12 tiles: $1,100.00 ($90.00 to $95.00 a tile)": the total, and how the price climbs inside the purchase.
  function buyAction(a, opts) { if (ui.buy === 'rights') a.mode = 'rights'; return T.buyLand(a, opts); }
  var buyTool = rectTool('terrain.buy', buyAction,
    function (r) {
      if (r.mode === 'rights') return G.t('terrain.tip.buyRights', { n: r.changed, cost: money(r.cost) });
      if (r.last === r.first) return G.t('terrain.tip.buy', { n: r.changed, cost: money(r.cost) });
      return G.t('terrain.tip.buyRise', { n: r.changed, cost: money(r.cost), first: money(r.first), last: money(r.last) });
    },
    function (view, ctx, r) { for (var n = 0; n < r.tiles.length; n++) view.markTile(ctx, r.tiles[n].x, r.tiles[n].y, OK_FILL, null); });
  // The ownership overlay is on while the tool is active.
  var hadOwnership = false;
  buyTool.onActivate = function () { hadOwnership = !!R.opt.ownership; if (!hadOwnership) R.setOption('ownership', true); };
  buyTool.onDeactivate = function () { if (!hadOwnership) R.setOption('ownership', false); };
  // The bulldozer takes what is ticked in its options; everything in the
  // rectangle is priced as one total.
  function clearAction(a, opts) {
    a.cats = [];
    if (ui.clear.scenery) a.cats.push('scenery');
    if (ui.clear.path) a.cats.push('path');
    a.items = !!ui.clear.item;
    return T.clear(a, opts);
  }
  // "2 scenery · 5 paths · 2 path items: +$101.50": what goes, and one total.
  function clearTip(r) {
    var cost = (r.cost <= 0 ? '+' : '-') + money(r.cost), kinds = ['scenery', 'path', 'item'], list = [];
    for (var i = 0; i < kinds.length; i++) if (r.parts[kinds[i]]) list.push(G.t('terrain.tip.clear.' + kinds[i], { n: r.parts[kinds[i]] }));
    return list.length > 1 ? G.t('terrain.tip.clearMix', { list: list.join(' · '), cost: cost }) : G.t('terrain.tip.clear', { n: r.count, cost: cost });
  }
  var clearTool = rectTool('terrain.clear', clearAction, clearTip,
    function (view, ctx, r) { for (var n = 0; n < r.list.length; n++) view.markTile(ctx, r.list[n].x, r.list[n].y, BAD_FILL, null); });

  var TOOLS = { land: landTool, water: waterTool, paint: paintTool, buy: buyTool, clear: clearTool };
  var NAMES = ['land', 'water', 'paint', 'buy', 'clear'];
  var ICONS = { land: 'terrain', water: 'water', paint: 'roller', buy: 'land', clear: 'bulldoze' };
  function activeName() {
    var a = G.tools.active;
    return a && a.id.indexOf('terrain.') === 0 ? a.id.slice(8) : null;
  }

  // ------------------------------------------------------------------- window
  function show(el, fn) { UI.bind(function () { var on = !!fn(); if (el._on !== on) { el._on = on; el.style.display = on ? '' : 'none'; } }); return el; }
  // A swatch row of surface or cliff types, each in the colour the active art skin paints it
  // (table: 'terrain.surfaces' or 'terrain.edges'; the colours follow a skin switch).
  function palette(names, table, keyPrefix, get, set) {
    var row = h('div.w-swatches'), btns = [], ver = -1;
    function colour(id) { var st = G.skins.resolve(table, id); return (st && st.color) || '#888'; }
    names.forEach(function (def, id) {
      if (!def) return;
      var b = h('button.w-swatch', { on: { click: function () { set(id); UI.invalidate(); } } });
      b.style.width = b.style.height = '26px';
      W.tip(b, def.key);
      btns.push({ b: b, id: id });
      row.appendChild(b);
    });
    UI.bind(function () {
      var v = G.skins.version(), i;
      if (v !== ver) { ver = v; for (i = 0; i < btns.length; i++) btns[i].b.style.background = colour(btns[i].id); }
      for (i = 0; i < btns.length; i++) btns[i].b.classList.toggle('active', btns[i].id === get());
    });
    return row;
  }
  function clearToggle(key) {
    return W.toggle({
      label: 'terrain.clear.' + key,
      // furniture goes with its path anyway
      get: function () { return ui.clear[key] || (key === 'item' && ui.clear.path); },
      set: function (v) { ui.clear[key] = v; if (G.tools.isActive('terrain.clear')) clearTool.preview(); },
      disabled: function () { return key === 'item' && ui.clear.path; },
    });
  }
  // What the pointer is on, for the window: the land height, or the water level.
  function heightLine() {
    var n = activeName();
    if (n === 'land') {
      if (ui.mode === 'level' && land.sel && land.z !== undefined) return G.t('terrain.height.level', { h: hz(land.z) });
      return land.sel ? landHeight(land.sel) : '–';
    }
    if (n === 'water') return water.sel ? (waterHeight(water.sel) || G.t('terrain.height.dry')) : '–';
    return '';
  }
  // The colours of the ownership overlay (71-render.ui.js R.OWN_FILL), one swatch each.
  function ownLegend() {
    var row = h('div.terrain-legend');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;margin-top:4px';
    [[2, 'terrain.legend.land'], [3, 'terrain.legend.rights'], [4, 'terrain.legend.rightsHeld'], [0, 'terrain.legend.none']].forEach(function (e) {
      var sw = h('i');
      sw.style.cssText = 'display:inline-block;width:12px;height:12px;border-radius:2px;margin-right:5px;vertical-align:-2px;background:' + (R.OWN_FILL ? R.OWN_FILL[e[0]] : '#888');
      if (e[0] === 4) sw.style.outline = '1.5px dashed ' + (R.OWN_RIM || '#6e3cbe');
      var item = h('span', null, sw);
      item.appendChild(document.createTextNode(''));
      UI.bind(function () { item.lastChild.nodeValue = G.t(e[1]); });
      row.appendChild(item);
    });
    return row;
  }
  var winDef = {
    id: 'terrain', title: 'terrain.win.title', icon: 'terrain', w: 272,
    build: function (body) {
      body.appendChild(W.tabs({
        tabs: NAMES.map(function (n) { return { id: n, icon: ICONS[n], tip: 'terrain.tool.' + n }; }),
        get: activeName, set: activate,
      }));
      var is = function (a, b) { return function () { var n = activeName(); return n === a || n === b; }; };
      body.appendChild(show(W.row(W.label('terrain.brush'), W.spacer(),
        W.spinner({ min: 1, max: T.MAX_BRUSH, step: 1, get: function () { return ui.size; }, set: function (v) { ui.size = v; }, format: function (v) { return v + ' × ' + v; } })),
      function () { var n = activeName(); return n === 'land' || n === 'water' || n === 'paint'; }));
      body.appendChild(show(W.col(
        W.tabs({
          tabs: [{ id: 'sharp', label: 'terrain.mode.sharp', tip: 'terrain.mode.sharp.tip' }, { id: 'hill', label: 'terrain.mode.hill', tip: 'terrain.mode.hill.tip' },
            { id: 'level', label: 'terrain.mode.level', tip: 'terrain.mode.level.tip' }],
          get: function () { return ui.mode; }, set: function (v) { ui.mode = v; land.sel = stick = null; },
        }),
        show(W.toggle({ label: 'terrain.levelSmooth', get: function () { return !!ui.hillLevel; }, set: function (v) { ui.hillLevel = v; } }), function () { return ui.mode === 'level'; })
      ), is('land')));
      body.appendChild(show(W.col(
        W.tabs({
          tabs: [{ id: 'surface', label: 'terrain.paint.surface' }, { id: 'edge', label: 'terrain.paint.edge' }],
          get: function () { return ui.what; }, set: function (v) { ui.what = v; },
        }),
        show(palette(M.surfaceTypes, 'terrain.surfaces', 'surface.', function () { return ui.surface; }, function (v) { ui.surface = v; }), function () { return ui.what === 'surface'; }),
        show(palette(M.edgeTypes, 'terrain.edges', 'edge.', function () { return ui.edge; }, function (v) { ui.edge = v; }), function () { return ui.what === 'edge'; }),
        W.label(function () { return G.t(ui.what === 'surface' ? M.surfaceTypes[ui.surface].key : M.edgeTypes[ui.edge].key); })
      ), is('paint')));
      var buyIs = function (m) { return function () { return activeName() === 'buy' && ui.buy === m; }; };
      body.appendChild(show(W.col(
        W.tabs({
          tabs: [{ id: 'land', label: 'terrain.buy.land', tip: 'terrain.buy.land.tip' }, { id: 'rights', label: 'terrain.buy.rights', tip: 'terrain.buy.rights.tip' }],
          get: function () { return ui.buy; }, set: function (v) { ui.buy = v; buyTool.preview(); },
        }),
        show(W.kv('terrain.landPrice', function () { return G.fmt.money(T.landPrice()); }), buyIs('land')),
        show(W.kv('terrain.landRise', function () {
          var r = T.landRise();
          return r > 0 ? G.t('terrain.landRise.v', { pct: Math.round(r * 100), base: G.fmt.money(T.landBasePrice()) }) : G.t('terrain.landRise.none');
        }), buyIs('land')),
        show(W.kv('terrain.rightsPrice', function () { return G.fmt.money(T.rightsPrice()); }), buyIs('rights')),
        W.kv('terrain.forSale', function () { var c = T.forSale(); return G.t('terrain.forSale.v', { land: c.land, rights: c.rights }); }),
        ownLegend()
      ), is('buy')));
      body.appendChild(show(W.col(clearToggle('scenery'), clearToggle('path'), clearToggle('item')), is('clear')));
      body.appendChild(show(W.kv('terrain.height.land', heightLine), is('land')));
      body.appendChild(show(W.kv('terrain.height.water', heightLine), is('water')));
      body.appendChild(W.label(function () {
        var n = activeName();
        return G.t('terrain.hint.' + (n === 'land' && ui.mode === 'level' ? 'level' : n === 'buy' && ui.buy === 'rights' ? 'buyRights' : n || 'none'));
      }, 'w-note'));
    },
  };
  function activate(name) {
    if (!G.tools.isActive('terrain.' + name)) G.tools.activate(TOOLS[name]);
    if (!UI.getWindow('terrain')) UI.openWindow(winDef);
  }
  function toggle(name) {
    if (G.tools.isActive('terrain.' + name)) UI.closeWindow('terrain'); else activate(name);
  }

  T.ui = { state: ui, activate: activate, toggle: toggle, tools: TOOLS };

  // ------------------------------------------------- toolbar, shortcuts, sound
  G.icons.register('roller', '<rect x="3" y="4" width="14" height="6" rx="1.5"/><path d="M17 7h4v5h-9v3"/><rect x="10" y="15" width="4" height="6" rx="1"/>');
  NAMES.forEach(function (n, i) {
    UI.toolbar.add({
      id: 'terrain.' + n, group: 'build', order: 10 + i, icon: ICONS[n], tip: 'terrain.tool.' + n, key: n === 'land' ? 'l' : n === 'clear' ? 'b' : undefined,
      onClick: function () { toggle(n); },
      active: function () { return G.tools.isActive('terrain.' + n); },
    });
  });
  G.keys.register({ id: 'terrain.land', key: 'l', group: 'build', label: 'terrain.tool.land', fn: function () { toggle('land'); } });
  G.keys.register({ id: 'terrain.clear', key: 'b', group: 'build', label: 'terrain.tool.clear', fn: function () { toggle('clear'); } });
  // keys the tools handle themselves, for the shortcut list
  G.keys.note({ id: 'terrain.step', keys: ['t', 'v', 'PageUp', 'PageDown'], label: 'terrain.key.step', tool: 'terrain.win.title' });
  G.keys.note({ id: 'terrain.level', keys: ['Enter'], label: 'terrain.key.level', tool: 'terrain.win.title' });
  G.keys.note({ id: 'terrain.brush', keys: ['[', ']'], label: 'terrain.key.brush', tool: 'terrain.win.title' });
  // terrain.dig and terrain.splash (asked for by the actions) are in 92-sound.ui.js.

  G.i18n.add({
    en: {
      'terrain.win.title': 'Landscaping',
      'terrain.tool.land': 'Raise or lower land', 'terrain.tool.water': 'Water level', 'terrain.tool.paint': 'Paint ground and cliffs',
      'terrain.tool.buy': 'Buy land', 'terrain.tool.clear': 'Bulldozer',
      'terrain.brush': 'Brush size',
      'terrain.mode.sharp': 'Terrace', 'terrain.mode.hill': 'Hill', 'terrain.mode.level': 'Level',
      'terrain.mode.sharp.tip': 'Move only the selected land; cliffs form at its border',
      'terrain.mode.hill.tip': 'Drag the surrounding land along so that no cliffs appear; stops at land that cannot move',
      'terrain.mode.level.tip': 'Flatten land to the height you click on',
      'terrain.levelSmooth': 'Grade the surroundings',
      'terrain.paint.surface': 'Ground', 'terrain.paint.edge': 'Cliff faces',
      'terrain.landPrice': 'Price of the next tile',
      'terrain.buy.land': 'Land', 'terrain.buy.rights': 'Construction rights',
      'terrain.buy.land.tip': 'Buy land: the park may build on it and reshape it',
      'terrain.buy.rights.tip': 'Buy construction rights: the park may build over or under the land, not on it',
      'terrain.rightsPrice': 'Rights, per tile',
      'terrain.forSale': 'For sale', 'terrain.forSale.v': '{land} land, {rights} rights',
      'terrain.legend.land': 'Land for sale', 'terrain.legend.rights': 'Rights for sale', 'terrain.legend.rightsHeld': 'Rights held', 'terrain.legend.none': 'Not for sale',
      'terrain.landRise': 'Since the start', 'terrain.landRise.none': 'no rise yet', 'terrain.landRise.v': '+{pct} % (was {base})',
      'terrain.clear.scenery': 'Scenery', 'terrain.clear.path': 'Footpaths and queue lines', 'terrain.clear.item': 'Benches, bins and lamps',
      'terrain.height.land': 'Land height', 'terrain.height.water': 'Water level', 'terrain.height.dry': 'dry',
      'terrain.height.level': 'levelling to {h}',
      'terrain.key.step': 'raise or lower the land or the water under the pointer',
      'terrain.key.level': 'in the Level mode, flatten the spot under the pointer',
      'terrain.key.brush': 'smaller or larger brush (land, water, paint)',
      'terrain.tip.land': 'Height {h}   ▲ {up}   ▼ {down}',
      'terrain.tip.water': 'Water at {h}   ▲ {up}   ▼ {down}',
      'terrain.tip.dry': 'No water   ▲ {up}   ▼ {down}',
      'terrain.tip.level': 'Level at height {h}: {cost}',
      'terrain.tip.buy': '{n} {n:tile|tiles}: {cost}',
      'terrain.tip.buyRights': 'Construction rights, {n} {n:tile|tiles}: {cost}',
      'terrain.tip.buyRise': '{n} tiles: {cost}   ({first} to {last} a tile)',
      'terrain.tip.clear': '{n} {n:piece|pieces}: {cost}',
      'terrain.tip.clear.scenery': '{n} scenery', 'terrain.tip.clear.path': '{n} {n:path|paths}', 'terrain.tip.clear.item': '{n} path {n:item|items}',
      'terrain.tip.clearMix': '{list}: {cost}',
      'terrain.hint.none': 'Pick a tool above.',
      'terrain.hint.land': 'Click to raise the land one step, Shift+click to lower it, or press and drag up or down. T and V (or Page Up and Page Down) do the same where the pointer is. With brush 1, aim near a corner to move just that corner. [ and ] change the brush.',
      'terrain.hint.level': 'Click land of the height you want, or press there and drag across the area, to flatten it. Enter levels the spot under the pointer.',
      'terrain.hint.water': 'Water needs a hollow: lower the land first. Click to raise the water one step, Shift+click to lower it, or drag up or down; T and V work too. A whole pond rises and falls together.',
      'terrain.hint.paint': 'Click or drag to paint.',
      'terrain.hint.buy': 'Yellow land is for sale. Click a tile or drag a rectangle to buy it. Land gets dearer as the park grows: every tile bought raises the price of the next, and the price has doubled once the park is half as large again as at the start. The pointer shows what a purchase costs before you let go.',
      'terrain.hint.buyRights': 'Violet land sells construction rights: the park may then run track, paths and bridges above it, more than one land step over the ground, or tunnels below it, but build nothing on the ground and leave the land as it is. Rights keep their price however much you buy. Click a tile or drag a rectangle to buy.',
      'terrain.hint.clear': 'Click a tile or drag a rectangle to clear what is switched on above. The pointer shows the total refund before you let go.',
    },
    zh: {
      'terrain.win.title': '地形改造',
      'terrain.tool.land': '升高或降低地面', 'terrain.tool.water': '水位', 'terrain.tool.paint': '粉刷地表与崖壁',
      'terrain.tool.buy': '购买土地', 'terrain.tool.clear': '推土机',
      'terrain.brush': '笔刷大小',
      'terrain.mode.sharp': '台地', 'terrain.mode.hill': '山丘', 'terrain.mode.level': '整平',
      'terrain.mode.sharp.tip': '只移动选中的地面，边缘会形成崖壁',
      'terrain.mode.hill.tip': '带动周围地面一起升降，不产生崖壁；遇到不能改动的土地就停下',
      'terrain.mode.level.tip': '把地面整平到点击处的高度',
      'terrain.levelSmooth': '顺接周围地形',
      'terrain.paint.surface': '地表', 'terrain.paint.edge': '崖壁',
      'terrain.landPrice': '下一格的价格',
      'terrain.buy.land': '土地', 'terrain.buy.rights': '建造权',
      'terrain.buy.land.tip': '购买土地：可以在上面建造，也可以改造地形',
      'terrain.buy.rights.tip': '购买建造权：可以在这块地的上方或地下建造，但不能建在地面上',
      'terrain.rightsPrice': '建造权每格',
      'terrain.forSale': '在售', 'terrain.forSale.v': '土地 {land} 格，建造权 {rights} 格',
      'terrain.legend.land': '待售土地', 'terrain.legend.rights': '待售建造权', 'terrain.legend.rightsHeld': '已有建造权', 'terrain.legend.none': '不出售',
      'terrain.landRise': '开园以来', 'terrain.landRise.none': '尚未上涨', 'terrain.landRise.v': '+{pct}%（原价 {base}）',
      'terrain.clear.scenery': '景观', 'terrain.clear.path': '步道与排队道', 'terrain.clear.item': '长椅、垃圾桶和路灯',
      'terrain.height.land': '地面高度', 'terrain.height.water': '水位', 'terrain.height.dry': '无水',
      'terrain.height.level': '整平到 {h}',
      'terrain.key.step': '升高或降低指针所在的地面或水位',
      'terrain.key.level': '在整平模式下，整平指针所在的位置',
      'terrain.key.brush': '缩小或放大笔刷（地形、水面、粉刷）',
      'terrain.tip.land': '高度 {h}　▲ {up}　▼ {down}',
      'terrain.tip.water': '水位 {h}　▲ {up}　▼ {down}',
      'terrain.tip.dry': '无水　▲ {up}　▼ {down}',
      'terrain.tip.level': '整平到高度 {h}：{cost}',
      'terrain.tip.buy': '{n} 格：{cost}',
      'terrain.tip.buyRights': '建造权 {n} 格：{cost}',
      'terrain.tip.buyRise': '{n} 格：{cost}　（每格 {first} 至 {last}）',
      'terrain.tip.clear': '{n} 件：{cost}',
      'terrain.tip.clear.scenery': '景观 {n} 件', 'terrain.tip.clear.path': '步道 {n} 格', 'terrain.tip.clear.item': '步道物件 {n} 件',
      'terrain.tip.clearMix': '{list}：{cost}',
      'terrain.hint.none': '请在上方选择工具。',
      'terrain.hint.land': '点击把地面升高一级，按住 Shift 点击则降低一级；也可以按住上下拖动。按 T 和 V（或 Page Up 和 Page Down）可以升降指针所在的位置。笔刷为 1 时，靠近格子的角可以只移动那个角。按 [ 和 ] 调整笔刷。',
      'terrain.hint.level': '点击目标高度的地面，或在那里按下后拖过要整平的区域。按 Enter 可整平指针所在的位置。',
      'terrain.hint.water': '水只能蓄在洼地里：请先把地面挖低。点击把水位升高一级，按住 Shift 点击则降低一级，也可以上下拖动，或按 T 和 V。整片池塘会一起涨落。',
      'terrain.hint.paint': '点击或拖动进行粉刷。',
      'terrain.hint.buy': '黄色的土地可以购买。点击一格或拖出矩形来买下。乐园越大，土地越贵：每买一格，下一格就涨一点；乐园比开园时大出一半时，价格翻倍。松开鼠标之前，指针旁会显示这次购买的总价。',
      'terrain.hint.buyRights': '紫色的土地出售建造权：买下后，可以在高出地面一级以上的地方铺设轨道、步道和桥梁，也可以在地下挖隧道，但不能在地面上建造，也不能改动地形。建造权的价格不会因购买而上涨。点击一格或拖出矩形来购买。',
      'terrain.hint.clear': '点击一格或拖出矩形，清除上面打开的各类物件。松开鼠标之前，指针旁会显示返还的总金额。',
    },
  });
})();
