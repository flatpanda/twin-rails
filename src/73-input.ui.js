// 73-input.ui.js -- tool system (G.tools), keyboard shortcut registry
// (G.keys) and pointer / wheel / touch / keyboard camera control (G.input).
// UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, R = G.render;

  // -------------------------------------------------------------------- tools
  // A tool is a plain object:
  //   {id, cursor, water,
  //    onHover(p), onDown(p), onDrag(p, start), onUp(p, start),
  //    onRightClick(p) -> true if handled (else the right-click cancels the tool),
  //    onCancel(), onKey(ev) -> true if handled, drawOverlay(view, ctx),
  //    window: id of the tool's options window (see the tool rule below)}
  // `p` is a pointer record, see makePointer below. One tool is active at a
  // time; Escape or a right-click cancels it.
  //
  // THE TOOL RULE (one rule for every tool and window):
  //   * A tool and its options window are one thing. The window is named by
  //     `tool.window` (a window id) or by G.tools.link(toolIdOrPrefix, windowId).
  //   * When the tool ends -- Escape, right-click, another tool taking over,
  //     the tool finishing by itself -- its window closes, unless a tool of
  //     the same window is active once the current handler has returned
  //     (switching between the tools of one window keeps it open).
  //   * When the window closes, its tool is cancelled.
  //   * One tool window at a time: starting a tool closes every other tool
  //     window (also a catalogue that has no tool yet), and opening a tool
  //     window puts another window's tool away.
  //   * Escape cancels the active tool; with no tool active it closes the
  //     frontmost window.
  // Inspector windows (a ride, a guest, a staff member) that merely start a
  // tool are not tool windows: they are not linked and stay open.
  var links = [], orphans = {}, settling = false, toolWins = {};
  function orphan(windowId) {
    orphans[windowId] = true;
    if (!settling) { settling = true; Promise.resolve().then(T.settle); }
  }
  var T = G.tools = {
    active: null,
    /** Activate a tool (cancels the previous one). */
    activate: function (tool) {
      if (T.active) T.cancel();
      T.active = tool;
      // one tool window at a time: the others go (once this handler has returned)
      var own = T.windowOf(tool), id;
      if (own) toolWins[own] = true;
      for (id in toolWins) if (id !== own && G.ui && G.ui.getWindow && G.ui.getWindow(id)) orphan(id);
      if (I.canvas) I.canvas.style.cursor = tool.cursor || 'crosshair';
      if (tool.onActivate) tool.onActivate();
      G.events.emit('toolChanged', tool);
      if (I.lastPointer && tool.onHover) safe(tool, 'onHover', refreshPointer());
    },
    /** Cancel the active tool (calls its onCancel, clears ghosts and the tip; its window closes, see the tool rule). */
    cancel: function () {
      var tool = T.active;
      if (!tool) return;
      T.active = null;
      // A drag in progress belongs to the cancelled tool: drop it.
      if (drag && drag.kind === 'tool') drag.kind = 'dead';
      R.clearGhosts();
      T.setTip(null);
      if (I.canvas) I.canvas.style.cursor = 'default';
      if (tool.onCancel) { try { tool.onCancel(); } catch (e) { G.reportError(e, 'tool:' + tool.id); } }
      G.events.emit('toolChanged', null);
      var w = T.windowOf(tool);
      if (w) orphan(w);
    },
    /** Activate, or cancel if a tool with the same id is already active. */
    toggle: function (tool) {
      if (T.active && T.active.id === tool.id) T.cancel(); else T.activate(tool);
    },
    isActive: function (id) { return !!T.active && T.active.id === id; },
    /**
     * Declare the options window of a tool: `id` is a tool id, or a prefix
     * ending in '.' for a family of tools sharing one window ('terrain.').
     * A `window` property on the tool object itself takes precedence
     * (a window id, or false for "none").
     */
    link: function (id, windowId) {
      for (var i = 0; i < links.length; i++) if (links[i].id === id) { links.splice(i, 1); break; }
      if (windowId) { links.push({ id: id, win: windowId, prefix: id.charAt(id.length - 1) === '.' }); toolWins[windowId] = true; }
    },
    /** True for a window known to belong to a tool (linked, or named by a tool that has been active). */
    isToolWindow: function (windowId) { return !!toolWins[windowId]; },
    /** Id of the window that belongs to a tool, or null. */
    windowOf: function (tool) {
      if (!tool) return null;
      if (tool.window !== undefined) return tool.window || null;
      for (var i = 0; i < links.length; i++) {
        var l = links[i];
        if (l.prefix ? String(tool.id).indexOf(l.id) === 0 : l.id === tool.id) return l.win;
      }
      return null;
    },
    /**
     * Close the windows of tools that have ended and were not replaced by a
     * tool of the same window. Runs by itself once the current handler has
     * returned; call it to have the windows gone at once.
     */
    settle: function () {
      settling = false;
      var ids = Object.keys(orphans), keep = T.windowOf(T.active);
      orphans = {};
      for (var i = 0; i < ids.length; i++) if (ids[i] !== keep && G.ui && G.ui.closeWindow) G.ui.closeWindow(ids[i]);
    },
    /**
     * Small label that follows the cursor while a tool is active (costs,
     * errors). kind: 'cost' | 'error' | 'info'. Pass null to hide.
     */
    setTip: function (text, kind) {
      T.tip = text ? { text: text, kind: kind || 'info' } : null;
      T.clearing = null;
      G.events.emit('toolTip', T.tip);
    },
    tip: null,
    /**
     * The price of what a building tool is about to do, as words: the cost of the tested action
     * `r` and, when small scenery gives way for it (r.cleared, see G.map.clearsScenery), how many
     * pieces, with their refund when there is one. The price itself has the removals in it.
     */
    costText: function (r) {
      var s = (r.cost < 0 ? '+' : '') + G.fmt.money(Math.abs(r.cost)), n = r.cleared ? r.cleared.length : 0;
      if (!n) return s;
      return s + (r.clearCost < 0 ? G.t('tool.clears.back', { n: n, cost: G.fmt.money(-r.clearCost) })
        : r.clearCost > 0 ? G.t('tool.clears.cost', { n: n, cost: G.fmt.money(r.clearCost) }) : G.t('tool.clears', { n: n }));
    },
    /** The cost tip of a tested building action (costText plus `more`), and amber marks on what it clears. */
    showCost: function (r, more) {
      T.setTip(T.costText(r) + (more || ''), 'cost');
      T.clearing = r.cleared && r.cleared.length ? r.cleared : null;
    },
    /** [{x, y, el}] the scenery the previewed action would clear, or null. */
    clearing: null,
  };
  // What the action in preview clears is marked on the land (the pieces themselves stay as they are until
  // the click).
  if (G.render && G.render.addOverlay) {
    G.render.addOverlay('tool.clearing', function (view, ctx) {
      var l = T.active && T.clearing;
      for (var i = 0; l && i < l.length; i++) view.markFlat(ctx, l[i].x, l[i].y, l[i].el.z, 'rgba(255,170,40,0.38)', '#e08a00', 1.5);
    }, 34);
  }
  G.i18n.add({
    en: {
      'tool.clears': ' · clears {n} scenery {n:piece|pieces}',
      'tool.clears.back': ' · clears {n} scenery {n:piece|pieces} ({cost} back)',
      'tool.clears.cost': ' · clears {n} scenery {n:piece|pieces} ({cost})',
    },
    zh: {
      'tool.clears': ' · 清除 {n} 件景观',
      'tool.clears.back': ' · 清除 {n} 件景观（返还 {cost}）',
      'tool.clears.cost': ' · 清除 {n} 件景观（{cost}）',
    },
  });
  // The other half of the rule: a tool does not outlive its window.
  G.events.on('windowClosed', function (win) {
    if (T.active && T.windowOf(T.active) === win.id) T.cancel();
  });
  // A tool window that opens while the tool of another window is active
  // takes over (the ride catalogue opened in the middle of landscaping).
  G.events.on('windowOpened', function (win) {
    if (toolWins[win.id] && T.active && T.windowOf(T.active) && T.windowOf(T.active) !== win.id) T.cancel();
    if (toolWins[win.id]) for (var id in toolWins) if (id !== win.id && id !== T.windowOf(T.active) && G.ui.getWindow(id)) orphan(id);
  });
  function safe(tool, name, a, b) {
    if (!tool[name]) return undefined;
    try { return tool[name](a, b); } catch (e) { G.reportError(e, 'tool:' + tool.id + '.' + name); return undefined; }
  }
  R.addOverlay('tool', function (view, ctx) {
    if (view.main && T.active && T.active.drawOverlay) T.active.drawOverlay(view, ctx);
  }, 50);

  // ------------------------------------------------- "can / cannot" colours
  // Every tool marks tiles through view.markTile / markRect / markFlat, green
  // for "can be built here" and red for "cannot". The option "Colour-blind
  // friendly markers" (preference `signals` = 'cb') swaps the pair for blue
  // and orange, which stay apart for red-green colour blindness, and adds a
  // second cue that needs no colour at all: a cross over every "cannot"
  // tile. The marks keep the opacity the tool gave them; other colours (a
  // yellow selection, a white hint) pass unchanged.
  G.prefs.define('signals', 'default', function (v) { return v === 'default' || v === 'cb'; });
  var SIGNAL = { ok: [0, 114, 220], bad: [230, 126, 0] }, sigCache = {}, sigOn = false;
  /** 'ok' | 'bad' | null for a CSS colour as the tools write them (#rrggbb or rgba()). */
  function signalKind(color) {
    var r, g, b, m;
    if (color.charAt(0) === '#' && color.length === 7) {
      r = parseInt(color.slice(1, 3), 16); g = parseInt(color.slice(3, 5), 16); b = parseInt(color.slice(5, 7), 16);
    } else if ((m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(color))) { r = +m[1]; g = +m[2]; b = +m[3]; } else return null;
    if (g > r + 60 && g > b + 30) return 'ok';          // the greens of "can"
    if (r > g + 100 && r > b + 100) return 'bad';       // the reds of "cannot"
    return null;
  }
  function signalOf(color) {
    var hit = sigCache[color];
    if (hit !== undefined) return hit;
    var kind = typeof color === 'string' ? signalKind(color) : null, out = { color: color, bad: false };
    if (kind) {
      var c = SIGNAL[kind], a = /^rgba\(/.test(color) ? /,\s*([\d.]+)\s*\)$/.exec(color) : null;
      out = { color: a ? 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a[1] + ')' : 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')', bad: kind === 'bad' };
    }
    return (sigCache[color] = out);
  }
  /**
   * The colour a tool's "can" / "cannot" colour is drawn in under the
   * current setting (the same colour unless the colour-blind pair is on).
   */
  T.signal = function (color) { return sigOn && color ? signalOf(color).color : color; };
  /** True while the colour-blind friendly pair is in use. */
  T.signalsAlt = function () { return sigOn; };
  (function () {
    var P = R.View && R.View.prototype;
    if (!P || !P.markTile || !P.markFlat) return;
    var markTile = P.markTile, markFlat = P.markFlat;
    // The cross of a "cannot" tile: an X through the middle of the diamond
    // just drawn, its strokes running with the tile's edges.
    function cross(view, ctx, x, y, z, color) {
      var m = view.lx(x + 0.5, y + 0.5), n = view.ly(x + 0.5, y + 0.5, z);
      ctx.beginPath();
      ctx.moveTo(m - 13, n - 6.5); ctx.lineTo(m + 13, n + 6.5);
      ctx.moveTo(m - 13, n + 6.5); ctx.lineTo(m + 13, n - 6.5);
      ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.stroke();
    }
    P.markTile = function (ctx, x, y, fill, stroke, lineWidth) {
      if (!sigOn) return markTile.call(this, ctx, x, y, fill, stroke, lineWidth);
      var f = fill ? signalOf(fill) : null, s = stroke ? signalOf(stroke) : null;
      markTile.call(this, ctx, x, y, f && f.color, s && s.color, lineWidth);
      if ((f && f.bad) || (s && s.bad)) cross(this, ctx, x, y, G.map.inBounds(x, y) ? G.map.surfaceZ(x + 0.5, y + 0.5) : 0, SIGNAL_LINE);
    };
    P.markFlat = function (ctx, x, y, z, fill, stroke, lineWidth) {
      if (!sigOn) return markFlat.call(this, ctx, x, y, z, fill, stroke, lineWidth);
      var f = fill ? signalOf(fill) : null, s = stroke ? signalOf(stroke) : null;
      markFlat.call(this, ctx, x, y, z, f && f.color, s && s.color, lineWidth);
      if ((f && f.bad) || (s && s.bad)) cross(this, ctx, x, y, z, SIGNAL_LINE);
    };
  })();
  var SIGNAL_LINE = 'rgb(' + SIGNAL.bad.join(',') + ')';
  G.events.on('pref', function (name, v) {
    if (name !== 'signals') return;
    sigOn = v === 'cb';
    if (typeof document !== 'undefined' && document.documentElement) document.documentElement.classList.toggle('signals-cb', sigOn);
  });

  // ---------------------------------------------------------------- shortcuts
  var shortcuts = [], notes = [];
  var KEY_NAMES = { ' ': 'Space', Escape: 'Esc', ArrowLeft: '\u2190', ArrowRight: '\u2192', ArrowUp: '\u2191', ArrowDown: '\u2193', Delete: 'Del' };
  var K = G.keys = {
    /**
     * Register a keyboard shortcut.
     * @param {object} s {id, key, alt, label, fn, repeat, group, when}
     *   key   e.g. 'r', 'Shift+r', 'Ctrl+s', 'Escape', 'F2', '+', ' ' (space);
     *         letters are case-insensitive. Arrow keys and W A S D are
     *         reserved for camera scrolling.
     *   alt   further keys for the same command, e.g. ['='] beside '+'
     *   label i18n key shown in the shortcut list
     *   repeat  true: also fire while the key is held (default: once per press)
     *   group 'view' | 'time' | 'build' | 'manage' | 'system': heading in the
     *         shortcut list (default: 'manage')
     *   when  optional getter: the shortcut is listed (and fires) only while true
     */
    register: function (s) {
      for (var i = 0; i < shortcuts.length; i++) if (shortcuts[i].id === s.id) { shortcuts.splice(i, 1); break; }
      s.combo = normCombo(s.key);
      s.combos = [s.combo].concat((s.alt || []).map(normCombo));
      shortcuts.push(s);
    },
    list: function () { return shortcuts.slice(); },
    /**
     * Describe a key that a tool handles itself (tool.onKey), so that the
     * shortcut list is complete: {id, keys: 'R' | ['T', 'F', 'V'], label, tool}.
     * `tool` is the i18n key of the tool or window the key belongs to.
     */
    note: function (n) {
      for (var i = 0; i < notes.length; i++) if (notes[i].id === n.id) { notes.splice(i, 1); break; }
      notes.push(n);
    },
    notes: function () { return notes.slice(); },
    /** Human readable form of a key: 'Ctrl+s' -> 'Ctrl+S', ' ' -> 'Space', 'Escape' -> 'Esc'. */
    display: function (key) {
      var c = splitCombo(String(key)), k = c.key;
      k = KEY_NAMES[k] || (k.length === 1 ? k.toUpperCase() : k);
      return c.mods.map(function (m) { return m.charAt(0).toUpperCase() + m.slice(1).toLowerCase(); }).concat([k]).join('+');
    },
    /** All keys of a registered shortcut for display, e.g. '+ / ='. */
    displayAll: function (s) {
      return [s.key].concat(s.alt || []).map(K.display).join(' / ');
    },
    /**
     * True while the keyboard does not belong to the game: the title screen
     * is up or a modal dialog is open. Shortcuts, tool keys and camera keys
     * are all ignored then.
     */
    blocked: function () {
      var u = G.ui;
      return !!(u && ((u.title && u.title.visible) || (u.modalOpen && u.modalOpen())));
    },
  };
  function splitCombo(key) {
    var parts = key.split('+'), k = parts.pop();
    if (k === '' && key.charAt(key.length - 1) === '+') { k = '+'; parts.pop(); }
    return { mods: parts, key: k };
  }
  function normCombo(key) {
    var c = splitCombo(key), k = c.key;
    var mods = c.mods.map(function (m) { return m.toLowerCase(); });
    return (mods.indexOf('ctrl') >= 0 ? 'ctrl+' : '') + (mods.indexOf('alt') >= 0 ? 'alt+' : '') +
      (mods.indexOf('shift') >= 0 ? 'shift+' : '') + (k.length === 1 ? k.toLowerCase() : k);
  }
  function eventCombo(ev) {
    var k = ev.key, single = k.length === 1, letter = single && k.toLowerCase() !== k.toUpperCase();
    return (ev.ctrlKey || ev.metaKey ? 'ctrl+' : '') + (ev.altKey ? 'alt+' : '') +
      (ev.shiftKey && (!single || letter) ? 'shift+' : '') + (single ? k.toLowerCase() : k);
  }
  // Only text-like fields take the keyboard away from the game; sliders,
  // checkboxes and buttons do not (dropdowns and sliders also blur on change).
  var TEXT_TYPES = { text: 1, number: 1, search: 1, password: 1, email: 1, url: 1, tel: 1, date: 1, time: 1 };
  // a field that takes typed text (Backspace deletes in it)
  function editsText(ev) {
    var t = ev.target, tag = t && t.tagName;
    if (tag === 'INPUT') return !!TEXT_TYPES[(t.type || 'text').toLowerCase()];
    return tag === 'TEXTAREA' || !!(t && t.isContentEditable);
  }
  function isTyping(ev) {
    var t = ev.target;
    return editsText(ev) || !!(t && t.tagName === 'SELECT');
  }

  // -------------------------------------------------------------------- input
  var CAM_KEYS = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
  var held = {};
  var I = G.input = {
    canvas: null,
    /** Last pointer position over the canvas in CSS px, or null. */
    lastPointer: null,
    /** 'mouse' | 'touch' | 'pen': what moved last over the canvas. */
    pointerType: 'mouse',
    /**
     * Pixels per second of keyboard / edge scrolling: 900 at the middle
     * setting. The option "Scroll speed" (preference `scrollSpeed`, a factor
     * of 0.5 to 2) sets it.
     */
    scrollSpeed: 900,
    attach: attach,
    update: update,
    /** True while the user is dragging the view. */
    panning: false,
    /** Two-finger scrolling on a trackpad moves the view (true) or zooms (false). */
    padPan: true,
    /** Fresh pointer record at the last known pointer position, or null. */
    pointer: function () { return I.lastPointer ? refreshPointer() : null; },
    /** Forget held camera keys (the page lost the keyboard: blur, hidden tab). */
    release: function () { held = {}; },
  };

  /**
   * Pointer record handed to tools.
   *   onMap            false when the pointer is not over terrain
   *   x, y             tile          z      ground (or water) height at the hit
   *   wx, wy           world position        fx, fy   position inside the tile
   *   corner, edge     nearest corner / edge (map numbering)
   *   center           hit is in the middle half of the tile
   *   water            the water surface was hit
   *   px, py           canvas position in CSS px
   *   shift, ctrl, alt modifier keys        button   0 left, 1 middle, 2 right
   *   face             set when a cliff face was hit: map direction of that edge
   *   pick()           topmost entity / element / tile under the pointer
   *   atHeight(z)      the pointer on the horizontal plane z (elevated building):
   *                    {x, y, wx, wy, fx, fy, z, inMap}
   */
  function makePointer(px, py, ev) {
    var view = R.main, tool = T.active;
    var hit = view.screenToTile(px, py, tool && tool.water === false ? { water: false } : undefined);
    var p = hit || {};
    p.onMap = !!hit;
    p.px = px; p.py = py;
    p.shift = !!(ev && ev.shiftKey); p.ctrl = !!(ev && (ev.ctrlKey || ev.metaKey)); p.alt = !!(ev && ev.altKey);
    p.button = ev && ev.button !== undefined ? ev.button : 0;
    p.pick = function (o) { return view.pick(px, py, o); };
    p.atHeight = function (z) { return view.screenToPlane(px, py, z); };
    return p;
  }
  /** Pointer record for "the pointer is not over the map". */
  function offMapPointer(ev) {
    return {
      onMap: false, px: -1, py: -1,
      shift: !!(ev && ev.shiftKey), ctrl: !!(ev && (ev.ctrlKey || ev.metaKey)), alt: !!(ev && ev.altKey), button: 0,
      pick: function () { return null; },
      atHeight: function (z) { return { x: -1, y: -1, wx: -1, wy: -1, fx: 0, fy: 0, z: z, inMap: false }; },
    };
  }
  var SCROLL_BASE = 900;
  G.prefs.define('scrollSpeed', 1, function (v) { return typeof v === 'number' && v >= 0.5 && v <= 2; });
  G.events.on('pref', function (name, v) { if (name === 'scrollSpeed') I.scrollSpeed = SCROLL_BASE * v; });
  var lastMods = null;
  function refreshPointer() {
    var lp = I.lastPointer;
    return makePointer(lp.x, lp.y, lastMods);
  }

  // Pinch: the zoom follows the spread of the fingers. A level is a factor
  // of two, so after a step the reference spread is doubled (halved); the
  // two thresholds leave a dead band between zooming in and back out.
  var PINCH_IN = 1.45, PINCH_OUT = 0.66;
  var drag = null;            // {kind: 'pan' | 'tool' | 'maybe', x0, y0, lx, ly, moved, start, button}
  var touches = {}, pinch = null;
  var hoverDirty = false, hoverPickAt = 0;
  var wheelAcc = 0, wheelEvAt = -1e9, wheelStepAt = -1e9, gestureScale = 1;

  function pos(ev) {
    var r = I.canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }
  function touchCount() { var n = 0; for (var k in touches) n++; return n; }
  function touchPair() {
    var a = null, b = null;
    for (var k in touches) { if (!a) a = touches[k]; else if (!b) b = touches[k]; }
    return [a, b];
  }

  function onDown(ev) {
    var p = pos(ev);
    if (ev.pointerType !== 'touch') I.canvas.focus({ preventScroll: true });
    try { I.canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    I.lastPointer = p;
    I.pointerType = ev.pointerType || 'mouse';
    lastMods = ev;
    if (ev.pointerType === 'touch') {
      touches[ev.pointerId] = { x: p.x, y: p.y };
      if (touchCount() === 2) {
        // A second finger turns the gesture into moving / zooming the view.
        // A tool that has not been told about the first finger never is.
        if (drag && drag.kind === 'tool' && T.active === drag.tool && !drag.pending) safe(T.active, 'onUp', makePointer(p.x, p.y, ev), drag.start);
        drag = null;
        var tp = touchPair();
        pinch = { d: Math.hypot(tp[0].x - tp[1].x, tp[0].y - tp[1].y), mx: (tp[0].x + tp[1].x) / 2, my: (tp[0].y + tp[1].y) / 2 };
        return;
      }
    }
    var button = ev.pointerType === 'touch' ? 0 : ev.button;
    if (button === 1 || button === 2) {
      drag = { kind: 'pan', x0: p.x, y0: p.y, lx: p.x, ly: p.y, moved: 0, button: button };
      ev.preventDefault();
      return;
    }
    if (button !== 0) return;
    if (T.active) {
      var ptr = makePointer(p.x, p.y, ev);
      // A finger may be the first of two (pan, pinch): the tool hears of it
      // once it has moved a little or has been lifted (a tap).
      drag = { kind: 'tool', x0: p.x, y0: p.y, lx: p.x, ly: p.y, moved: 0, start: ptr, button: 0, tool: T.active, pending: ev.pointerType === 'touch' };
      if (!drag.pending) safe(T.active, 'onDown', ptr);
    } else {
      drag = { kind: 'maybe', x0: p.x, y0: p.y, lx: p.x, ly: p.y, moved: 0, button: 0 };
    }
  }
  function onMove(ev) {
    if (!I.canvas) return;
    var p = pos(ev);
    I.lastPointer = p;
    I.pointerType = ev.pointerType || 'mouse';
    lastMods = ev;
    if (ev.pointerType === 'touch' && touches[ev.pointerId]) {
      touches[ev.pointerId].x = p.x; touches[ev.pointerId].y = p.y;
      if (pinch && touchCount() >= 2) {
        var tp = touchPair();
        var d = Math.hypot(tp[0].x - tp[1].x, tp[0].y - tp[1].y), mx = (tp[0].x + tp[1].x) / 2, my = (tp[0].y + tp[1].y) / 2;
        R.main.panPx(pinch.mx - mx, pinch.my - my);
        pinch.mx = mx; pinch.my = my;
        if (d > pinch.d * PINCH_IN) { R.main.zoomStep(1, mx, my); pinch.d *= 2; }
        else if (d < pinch.d * PINCH_OUT) { R.main.zoomStep(-1, mx, my); pinch.d /= 2; }
        return;
      }
    }
    if (!drag) { hoverDirty = true; return; }
    var dx = p.x - drag.lx, dy = p.y - drag.ly;
    drag.lx = p.x; drag.ly = p.y;
    drag.moved = Math.max(drag.moved, Math.abs(p.x - drag.x0) + Math.abs(p.y - drag.y0));
    if (drag.kind === 'maybe' && drag.moved > 5) {
      drag.kind = 'pan';
      dx = p.x - drag.x0; dy = p.y - drag.y0;
    }
    if (drag.kind === 'pan') {
      if (drag.moved > 3) {
        I.panning = true;
        I.canvas.style.cursor = 'grabbing';
        R.main.panPx(-dx, -dy);
      }
    } else if (drag.kind === 'tool' && T.active === drag.tool) {
      // Only the tool that received onDown gets the rest of the drag.
      if (drag.pending) {
        if (drag.moved <= 6) return;
        drag.pending = false;
        safe(T.active, 'onDown', drag.start);
        if (T.active !== drag.tool) return;
      }
      safe(T.active, 'onDrag', makePointer(p.x, p.y, ev), drag.start);
    }
  }
  function onUp(ev) {
    if (!I.canvas) return;
    var p = pos(ev);
    if (ev.pointerType === 'touch') {
      delete touches[ev.pointerId];
      if (pinch) { if (touchCount() < 2) pinch = null; drag = null; return; }
    }
    var dg = drag;
    drag = null;
    if (!dg) return;
    if (I.panning) {
      I.panning = false;
      I.canvas.style.cursor = T.active ? (T.active.cursor || 'crosshair') : 'default';
    }
    if (dg.kind === 'tool') {
      if (T.active === dg.tool && dg.pending) safe(T.active, 'onDown', dg.start);       // a tap
      if (T.active === dg.tool) safe(T.active, 'onUp', makePointer(p.x, p.y, ev), dg.start);
    } else if (dg.kind === 'maybe') {
      G.pick.click(p.x, p.y, ev);
    } else if (dg.kind === 'pan' && dg.button === 2 && dg.moved <= 3) {
      // A right-click belongs to the tool first (onRightClick returning true,
      // e.g. "remove the thing of my kind under the pointer"); otherwise it
      // puts the tool away.
      var rp = makePointer(p.x, p.y, ev);
      if (!T.active) G.events.emit('worldRightClick', rp);
      else if (safe(T.active, 'onRightClick', rp) !== true) { T.cancel(); T.settle(); }
    }
  }
  // Wheel input comes from two kinds of device. A wheel reports whole
  // notches: one notch, one zoom level about the cursor. A touch surface
  // (trackpad, touch mouse) reports pixels on two axes: scrolling pans the
  // view like a map, pinching (which browsers deliver as ctrl + wheel) zooms.
  // macOS hands the notch of a plain mouse wheel to the page in pixels: a
  // tenth of a 40 px line, which as a float is 4.000244140625, times the
  // system's wheel acceleration. A touch surface sends whole and half
  // pixels, which are never a multiple of that. (WebKit reports such a notch
  // with wheelDelta = -3 x delta, like a pad; this is what tells them apart.)
  var MAC_NOTCH = 4.000244140625;
  function macNotch(ev) {
    if (ev.deltaMode !== 0 || ev.deltaX !== 0 || ev.deltaY === 0) return false;
    var q = Math.abs(ev.deltaY) / MAC_NOTCH;
    return q > 0.999 && Math.abs(q - Math.round(q)) < 1e-6;
  }
  function fromPad(ev) {
    if (ev.deltaMode !== 0) return false;                // lines or pages: a wheel
    if (ev.deltaX !== 0) return true;                    // a wheel has one axis
    if (macNotch(ev)) return false;
    var w = ev.wheelDeltaY;
    // Blink and WebKit report pixel-precise deltas as wheelDelta = -3 x delta
    // and wheel notches as multiples of 120; elsewhere pixel mode means a pad.
    if (typeof w === 'number' && w !== 0) return Math.abs(w + 3 * ev.deltaY) < 1;
    return true;
  }
  function zoomWheel(amount, threshold, gapMs, p, now) {
    if (now - wheelEvAt > 350 || (amount < 0) !== (wheelAcc < 0)) wheelAcc = 0;      // a new gesture or a change of direction
    wheelEvAt = now;
    wheelAcc += amount;
    if (Math.abs(wheelAcc) < threshold || now - wheelStepAt < gapMs) return;
    R.main.zoomStep(wheelAcc < 0 ? 1 : -1, p.x, p.y);
    wheelAcc = 0;
    wheelStepAt = now;
    hoverDirty = true;
  }
  function onWheel(ev) {
    ev.preventDefault();
    var now = G.platform.now(), p = pos(ev);
    // deltaMode is read BEFORE the deltas on purpose: Firefox reports a mouse
    // wheel in lines only to a page that asks for the mode first.
    var unit = ev.deltaMode === 1 ? 30 : ev.deltaMode === 2 ? 300 : 1, dx = ev.deltaX * unit, dy = ev.deltaY * unit;
    if (ev.ctrlKey || ev.metaKey) { zoomWheel(dy, 40, 160, p, now); return; }           // pinch, or ctrl + wheel
    if (fromPad(ev)) {
      if (I.padPan) { R.main.panPx(dx, dy); hoverDirty = true; } else zoomWheel(dy, 60, 160, p, now);
      return;
    }
    // A wheel: wheelDelta counts notches (120 each, fractions from a
    // high-resolution wheel); without a usable one, an event is a notch.
    var w = ev.wheelDeltaY, notches;
    if (macNotch(ev)) notches = G.util.sign(dy);          // however small its wheelDelta: an event is a notch
    // In lines (Firefox): a line is a notch on macOS (wheelDelta 48), three
    // lines are one elsewhere (wheelDelta 120); fractions of a line come
    // from a high-resolution wheel and add up.
    else if (ev.deltaMode === 1) notches = G.util.sign(dy) * Math.max(Math.abs(ev.deltaY), typeof w === 'number' ? Math.abs(w) / 120 : 0);
    else if (typeof w === 'number' && w !== 0 && (w < 0) === (dy > 0)) notches = -w / 120;
    else notches = G.util.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / 100));
    zoomWheel(notches * 50, 50, 90, p, now);
  }
  function onKeyDown(ev) {
    // Backspace is a building key (undo a path piece, remove a track piece). Outside a text
    // field it must never be the browser's "back", which some browsers (WebKit) still take
    // it for and leave the page, and the game with it: not with the tool gone, not on the
    // title screen or under a dialog (where no shortcut runs), not on a focused dropdown.
    if (ev.key === 'Backspace' && !editsText(ev)) ev.preventDefault();
    if (isTyping(ev) || K.blocked()) return;
    var combo = eventCombo(ev);
    // The tool sees auto-repeat too (ev.repeat) so it can nudge with held keys.
    if (T.active && safe(T.active, 'onKey', ev) === true) { ev.preventDefault(); used[ev.code] = true; return; }
    if (combo === 'Escape') {
      // The tool rule: Escape ends the tool (and with it its window); with
      // no tool it closes the frontmost window.
      ev.preventDefault();
      if (ev.repeat) return;
      if (T.active) { T.cancel(); T.settle(); }
      else if (R.main && R.main.follow) R.main.unfollow();       // (a view that follows a train lets go first)
      else if (G.ui && G.ui.closeTopWindow) G.ui.closeTopWindow();
      return;
    }
    for (var i = 0; i < shortcuts.length; i++) {
      var sc = shortcuts[i];
      if (sc.combos.indexOf(combo) >= 0) {
        if (sc.when && !sc.when()) continue;
        ev.preventDefault();
        used[ev.code] = true;
        if (ev.repeat && !sc.repeat) return;     // once per key press
        try { sc.fn(ev); } catch (e) { G.reportError(e, 'key:' + sc.id); }
        return;
      }
    }
    var k = ev.key.toLowerCase();
    if (CAM_KEYS[k] && !ev.ctrlKey && !ev.metaKey && !ev.altKey) { held[k] = true; ev.preventDefault(); }
  }
  // A key the game used must not also press the button that happens to have
  // the focus when it is released (Space and Enter do that in some browsers).
  var used = {};
  function onKeyUp(ev) {
    delete held[ev.key.toLowerCase()];
    if (used[ev.code]) { delete used[ev.code]; ev.preventDefault(); }
  }

  /** Wire the main canvas. Called once by boot. */
  function attach(canvas) {
    I.canvas = canvas;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', function (ev) { delete touches[ev.pointerId]; drag = null; pinch = null; I.panning = false; });
    // The pointer left the map (it is over a window or the toolbar now): the
    // tool is told "not on the map", so that it takes its preview away
    // instead of leaving a ghost where the pointer last was.
    canvas.addEventListener('pointerleave', function (ev) {
      if (drag) return;
      I.lastPointer = null;
      if (T.active && T.active.onHover) safe(T.active, 'onHover', offMapPointer(ev));
      T.setTip(T.tip ? T.tip.text : null, T.tip ? T.tip.kind : undefined);
    });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    // Safari reports a trackpad pinch as gesture events (touch screens are
    // handled by the pointer code above, which wins while two fingers are down).
    canvas.addEventListener('gesturestart', function (ev) { ev.preventDefault(); gestureScale = 1; });
    canvas.addEventListener('gesturechange', function (ev) {
      ev.preventDefault();
      if (touchCount() >= 2 || !(ev.scale > 0)) return;
      var r = ev.scale / gestureScale, p = pos(ev);
      if (r > PINCH_IN) { R.main.zoomStep(1, p.x, p.y); gestureScale *= 2; }
      else if (r < PINCH_OUT) { R.main.zoomStep(-1, p.x, p.y); gestureScale /= 2; }
    });
    canvas.addEventListener('gestureend', function (ev) { ev.preventDefault(); });
    canvas.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', I.release);
  }

  /** Per-frame input work: camera keys, edge scrolling, coalesced hover. */
  function update(dtMs) {
    var view = R.main;
    if (!view) return;
    var vx = 0, vy = 0, k;
    if (K.blocked()) held = {};
    for (k in held) { vx += CAM_KEYS[k][0]; vy += CAM_KEYS[k][1]; }
    var lp = I.lastPointer;
    if (R.opt.edgeScroll && lp && !drag && document.hasFocus()) {
      var m = 12;
      if (lp.x < m) vx -= 1; else if (lp.x > view.w - m) vx += 1;
      if (lp.y < m) vy -= 1; else if (lp.y > view.h - m) vy += 1;
    }
    if (vx || vy) {
      var sp = I.scrollSpeed * Math.min(50, dtMs) / 1000;
      view.panPx(vx * sp, vy * sp);
      hoverDirty = true;
    }
    if (hoverDirty && lp && !drag) {
      hoverDirty = false;
      if (T.active) {
        safe(T.active, 'onHover', refreshPointer());
      } else {
        // Throttled hover pick: show a hand over clickable things.
        var now = G.platform.now();
        if (now - hoverPickAt > 110) {
          hoverPickAt = now;
          var t = view.pick(lp.x, lp.y, { filter: function (c) { return !!G.pick.handlerFor(c); } });
          var h = G.pick.handlerFor(t);
          I.canvas.style.cursor = h ? 'pointer' : 'default';
          G.events.emit('worldHover', h ? t : null, lp);
        } else hoverDirty = true;
      }
    }
  }
})();
