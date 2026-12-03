// 80-ui.ui.js -- DOM UI core (G.ui): element helper, live bindings, window
// manager, toasts, tooltips, confirm dialog, floating world text, tool tip
// label and the error badge. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G;
  var UI = G.ui = {};

  // ------------------------------------------------------------- dom helper
  /**
   * Create an element: h('div.cls1.cls2', props, ...children).
   * props: {text, html, class, style: {}, on: {event: fn}, tip, attrs: {}} and
   * any other key is assigned as a DOM property. Children may be nodes,
   * strings, arrays or null.
   */
  function h(spec, props) {
    var parts = spec.split('.'), tag = parts[0], hash = tag.indexOf('#'), id = null, i;
    if (hash >= 0) { id = tag.slice(hash + 1); tag = tag.slice(0, hash); }
    var el = document.createElement(tag || 'div');
    if (id) el.id = id;
    if (parts.length > 1) el.className = parts.slice(1).join(' ');
    if (props && (props.nodeType || typeof props === 'string' || Array.isArray(props))) {
      append(el, props);
      props = null;
    }
    if (props) {
      for (var k in props) {
        var v = props[k];
        if (v === undefined || v === null) continue;
        if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
        else if (k === 'style') for (var s in v) el.style[s] = v[s];
        else if (k === 'on') for (var e in v) el.addEventListener(e, v[e]);
        else if (k === 'tip') el._tip = v;
        else if (k === 'attrs') for (var a in v) el.setAttribute(a, v[a]);
        else el[k] = v;
      }
    }
    for (i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { for (var i = 0; i < c.length; i++) append(el, c[i]); return; }
    el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  UI.h = h;
  UI.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); };
  /** Resolve a label: functions are called, strings go through G.t. */
  UI.str = function (v, params) { return typeof v === 'function' ? v() : (v === undefined || v === null ? '' : G.t(String(v), params)); };

  // ----------------------------------------------------------------- binds
  // A binding is a function re-run ~4x per second while its owner (a window,
  // or the global HUD) is alive. Widgets register them through UI.bind so
  // their DOM follows the game state without rebuilding.
  var globalBinds = [], bindTarget = null;
  /** Register fn as a live binding of the window being built (or globally) and run it once. */
  UI.bind = function (fn) {
    (bindTarget || globalBinds).push(fn);
    try { fn(); } catch (e) { G.reportError(e, 'bind'); }
  };
  /** Bind an element's text to a getter (or set a static translated string). */
  UI.bindText = function (el, v, params) {
    if (typeof v !== 'function') { el.textContent = UI.str(v, params); return el; }
    var last = null;
    UI.bind(function () {
      var s = v();
      if (s !== last) { el.textContent = s === undefined || s === null ? '' : s; last = s; }
    });
    return el;
  };
  function runBinds(list) {
    for (var i = 0; i < list.length; i++) {
      try { list[i](); } catch (e) { G.reportError(e, 'bind'); }
    }
  }
  /** Run build() collecting its bindings into `list` instead of the current target. */
  UI.withBinds = function (list, build) {
    var prev = bindTarget;
    bindTarget = list;
    try { return build(); } finally { bindTarget = prev; }
  };

  // ---------------------------------------------------------------- windows
  var wins = {}, zTop = 100, remembered = {}, rememberedKind = {}, cascade = 0, obstacles = [];
  UI.windows = wins;
  /** 'ride' for 'ride:17': inspectors of one kind share where a new one opens. */
  function kindOf(id) { var s = String(id), i = s.indexOf(':'); return i > 0 ? s.slice(0, i) : null; }
  /**
   * Keep new windows off a HUD element (a tip card, a panel): automatic
   * placement treats it like an open window. The player may still drag a
   * window over it.
   */
  UI.avoid = function (el) { if (obstacles.indexOf(el) < 0) obstacles.push(el); return el; };

  /**
   * Open (or focus) a window.
   * @param {object} def
   *   id        unique key; opening the same id again focuses the window.
   *             'kind:subject' ('ride:17') for the inspector of one thing
   *   title     i18n key or function returning text
   *   icon      icon name (optional)
   *   w, h      width / fixed body height in px (h optional: auto)
   *   x, y      initial position (optional; see "Where a window opens")
   *   center    true: open in the middle of the page (dialogs)
   *   tabs      [{id, icon, title, build(body, win)}] optional tab strip
   *   build(body, win)   fills the body (used when there are no tabs)
   *   update(win)        called on every refresh (~4x per second)
   *   onClose(win)
   *   keepAcrossGames    true: stay open when a new game starts or a save is
   *                      loaded (default: every window closes on gameUnload,
   *                      because its args and bindings refer to the old game)
   * @param {*} [args]  stored as win.args (e.g. the id of the inspected guest)
   * @returns {object} win: {id, el, body, args, tab, setTab, rebuild, refresh,
   *                         close, focus, moveTo, center, onDestroy(fn)}
   *
   * Where a window opens: where the player left it earlier in this session;
   * else def.x / def.y or the centre (def.center); else the first free place
   * down the left edge of the page, then down the right edge, so that the
   * middle stays free for building; else cascading from the top left.
   * Windows never cover the toolbar or the status bar.
   */
  UI.openWindow = function (def, args) {
    var w = wins[def.id];
    if (w) {
      if (args !== undefined && args !== w.args) { w.args = args; w.rebuild(); }
      w.focus();
      return w;
    }
    // Inspectors of one kind pile up (every guest clicked opens one, each
    // with a live view): beyond the limit the one longest out of use goes.
    var kind = kindOf(def.id);
    if (kind) {
      var same = [];
      for (var id in wins) if (kindOf(id) === kind) same.push(wins[id]);
      same.sort(function (a, b) { return (Number(a.el.style.zIndex) || 0) - (Number(b.el.style.zIndex) || 0); });
      while (same.length >= UI.maxInspectors) same.shift().close();
    }
    w = new Win(def, args);
    wins[def.id] = w;
    G.events.emit('windowOpened', w);
    return w;
  };
  /** How many inspector windows of one kind ('guest:*', 'ride:*') stay open; opening one more closes the one longest out of use. */
  UI.maxInspectors = 5;
  UI.closeWindow = function (id) { if (wins[id]) wins[id].close(); };
  UI.getWindow = function (id) { return wins[id] || null; };
  /** Open the window, or close it if it is already open. */
  UI.toggleWindow = function (def, args) {
    if (wins[def.id]) { wins[def.id].close(); return null; }
    return UI.openWindow(def, args);
  };
  UI.closeAllWindows = function () { for (var id in wins) wins[id].close(); };

  // ------------------------------------------------------- window colours
  // Adapted from Lift Hill Tycoon (MIT), src/00_core.js:124-153 (parseColor,
  // shade, mix) and src/06_ui.js:849-860 (the per-window colour variables).
  function parseColor(c) {
    c = String(c);
    if (c[0] === '#') {
      return c.length === 4 ? [1, 2, 3].map(function (i) { return parseInt(c[i] + c[i], 16); })
        : [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    }
    var m = /rgba?(([^)]+))/.exec(c);
    return m ? m[1].split(',').slice(0, 3).map(Number) : [128, 128, 128];
  }
  function rgb(r, g, b) { return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')'; }
  UI.color = {
    /** Multiply a colour's brightness by f (f > 1 lightens toward white). */
    shade: function (c, f) {
      var p = parseColor(c);
      return f <= 1 ? rgb(p[0] * f, p[1] * f, p[2] * f)
        : rgb(p[0] + (255 - p[0]) * (f - 1), p[1] + (255 - p[1]) * (f - 1), p[2] + (255 - p[2]) * (f - 1));
    },
    /** Blend c1 toward c2 by t (0..1). */
    mix: function (c1, c2, t) {
      var a = parseColor(c1), b = parseColor(c2);
      return rgb(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
    },
    /**
     * The colour variables of a window with accent colour c: title (--wc,
     * --wc-hi, --wc-lo), body and its bevel (--wb, --wb-hi, --wb-lo), buttons
     * (--wbtn) and tabs (--wtab). A shell skin's stylesheet decides whether
     * and how it shows them (the modern skin does not).
     */
    windowVars: function (c) {
      var S = UI.color.shade, M = UI.color.mix;
      return {
        '--wc': c, '--wc-hi': S(c, 1.35), '--wc-lo': S(c, 0.6),
        '--wb': M(c, '#e9e2d2', 0.8), '--wb-hi': M(c, '#ffffff', 0.9), '--wb-lo': M(c, '#6a6254', 0.62),
        '--wbtn': M(c, '#efe8da', 0.7), '--wtab': M(c, '#b8b0a0', 0.55),
      };
    },
  };

  /**
   * Accent colours of window kinds, for defs without their own `accent`
   * (A's per-kind window colours, docs/fusion/PLAN.md 4.2). Looked up by
   * the window id, then its kind ('ride:12' -> 'ride'), then the part before
   * the first dot ('track.build' -> 'track'). Only shell skins that show
   * accents (html[data-win-accent]) make them visible.
   */
  UI.accents = {
    ride: '#8c3a2a', track: '#5a5a8c', guest: '#5a4a8c', guests: '#5a4a8c', staff: '#5a4a8c',
    finance: '#6a7a2a', park: '#3a7a3a', research: '#2a6a7a', 'sys.news': '#4a5a7a', sys: '#5a6e8c',
  };
  UI.accentOf = function (id) {
    var s = String(id), A = UI.accents, k = kindOf(s), d = s.indexOf('.');
    return A[s] || (k && A[k]) || (d > 0 && A[s.slice(0, d)]) || null;
  };

  function Win(def, args) {
    var self = this;
    this.def = def;
    this.id = def.id;
    this.args = args;
    this.binds = [];
    this.cleanups = [];
    this.tab = def.tabs && def.tabs.length ? def.tabs[0].id : null;
    this.titleEl = h('span.win-title');
    this.iconEl = h('span.win-icon');
    var closeBtn = this.closeBtn = h('button.win-close', { tip: 'ui.close', attrs: { 'aria-label': G.t('ui.close') }, on: { click: function (ev) { ev.stopPropagation(); self.close(); } } },
      G.icons.el('close', 14));
    this.head = h('div.win-head', null, this.iconEl, this.titleEl, closeBtn);
    this.tabsEl = h('div.win-tabs');
    this.body = h('div.win-body');
    this.el = h('div.win', { id: 'win-' + String(def.id).replace(/[^\w-]/g, '_') }, this.head, this.tabsEl, this.body);
    this.el.style.width = (def.w || 320) + 'px';
    // def.accent: the window's own colour (rides, track, guests ...), shown by shell skins that use it;
    // a def without one takes the colour of its kind from UI.accents
    var accent = def.accent || UI.accentOf(def.id);
    if (accent) {
      var wv = UI.color.windowVars(accent);
      for (var vk in wv) this.el.style.setProperty(vk, wv[vk]);
      this.el.setAttribute('data-accent', '');
    }
    if (def.h) this.body.style.height = def.h + 'px';
    UI.layer.windows.appendChild(this.el);
    this.el.addEventListener('pointerdown', function () { self.focus(); });
    dragHandle(this);
    this.rebuild();
    var pos = remembered[def.id];
    if (!pos) {
      var kind = kindOf(def.id), kp = kind && rememberedKind[kind];
      if (def.x !== undefined || def.y !== undefined) pos = { x: def.x !== undefined ? def.x : 16, y: def.y !== undefined ? def.y : (UI.safeTop || 56) + 8 };
      else if (def.center) pos = centerPos(this);
      else if (kp) {
        // the next inspector of a kind opens where the last one was left, stepping aside while that one is still there
        pos = { x: kp.x, y: kp.y };
        for (var guard = 0; guard < 8 && taken(pos, this); guard++) pos = { x: pos.x + 26, y: pos.y + 26 };
      } else { pos = autoPlace(this); this.autoAt = G.platform.now(); this.autoH = this.el.offsetHeight; }
    }
    this.wantAt(pos.x, pos.y);
    this.place();
    this.focus();
    if (sizeWatch) sizeWatch.observe(this.el);
  }
  function rectOf(el) { var r = el.getBoundingClientRect(); return r.width && r.height ? r : null; }
  function taken(pos, self) {
    for (var id in wins) if (wins[id] !== self && Math.abs(wins[id].x - pos.x) < 12 && Math.abs(wins[id].y - pos.y) < 12) return true;
    return false;
  }
  function centerPos(win) {
    var w = win.el.offsetWidth || win.def.w || 320;
    return { x: Math.max(8, (window.innerWidth - w) / 2), y: Math.max((UI.safeTop || 56) + 8, window.innerHeight * 0.14) };
  }
  /** First free place down the left edge, then down the right edge; else the cascade. */
  function autoPlace(win) {
    var vw = window.innerWidth, vh = window.innerHeight, w = win.el.offsetWidth || win.def.w || 320, hh = win.el.offsetHeight || 120;
    var top = (UI.safeTop || 56) + 6, bottom = vh - (UI.safeBottom || 0) - 6, gap = 8, id, i, r;
    var rects = [];
    for (id in wins) if (wins[id] !== win && (r = rectOf(wins[id].el))) rects.push(r);
    for (i = obstacles.length - 1; i >= 0; i--) {
      if (!document.body.contains(obstacles[i])) { obstacles.splice(i, 1); continue; }
      if ((r = rectOf(obstacles[i]))) rects.push(r);
    }
    var cols = [10, vw - w - 10];
    for (var c = 0; c < cols.length; c++) {
      var x = cols[c], y = top, moved = true, guard = 0;
      if (x < 4) continue;
      while (moved && guard++ < 40) {
        moved = false;
        for (i = 0; i < rects.length; i++) {
          r = rects[i];
          if (r.right + gap > x && r.left - gap < x + w && r.bottom + gap > y && r.top - gap < y + hh) { y = r.bottom + gap; moved = true; }
        }
      }
      if (y + hh <= bottom) return { x: x, y: y };
    }
    // (a window keeps its step of the cascade when it is placed again)
    var n = win.cascadeN !== undefined ? win.cascadeN : (win.cascadeN = cascade++ % 8);
    return { x: 24 + n * 26, y: top + 8 + n * 26 };
  }
  // A window that grows (a section appears, a list fills) is moved back
  // inside the page. One that grows in the moment it opens (its module set
  // a mode right after opening it) is given its place again for its real size.
  var sizeWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(function (entries) {
    for (var i = 0; i < entries.length; i++) {
      for (var id in wins) {
        var w = wins[id];
        if (w.el !== entries[i].target) continue;
        if (w.autoAt && G.platform.now() - w.autoAt < 400 && Math.abs(w.el.offsetHeight - w.autoH) > 2) {
          var p = autoPlace(w);
          w.wantAt(p.x, p.y); w.autoH = w.el.offsetHeight;
        }
        w.place();
        break;
      }
    }
  }) : null;
  var WP = Win.prototype;
  /**
   * The place the window was put (by the player, a module or the automatic
   * placing): this.wantX / this.wantY. this.x / this.y is where it is shown,
   * which place() may have pulled inside the page; the wanted place is kept,
   * so a window squeezed by a resize, a taller toolbar or another shell skin
   * goes back to it when there is room again.
   */
  WP.wantAt = function (x, y) { this.wantX = this.x = x; this.wantY = this.y = y; };
  /**
   * Show the window at its wanted place, kept inside the page: below the
   * toolbar, above the status bar and within the left and right edges (the
   * window's max-height makes sure it fits).
   */
  WP.place = function () {
    var vw = window.innerWidth, vh = window.innerHeight, w = this.el.offsetWidth || this.def.w || 320, hh = this.el.offsetHeight || 100;
    var top = UI.safeTop || 0, bottom = vh - (UI.safeBottom || 0);
    // (code that set this.x / this.y itself wants the window there)
    if (this.wantX === undefined || this.x !== this.shownX) this.wantX = this.x;
    if (this.wantY === undefined || this.y !== this.shownY) this.wantY = this.y;
    this.x = this.shownX = Math.max(4, Math.min(this.wantX, vw - w - 4));
    this.y = this.shownY = Math.max(top, Math.min(this.wantY, bottom - hh - 2));
    var l = Math.round(this.x) + 'px', t = Math.round(this.y) + 'px';
    if (this.el.style.left !== l) this.el.style.left = l;
    if (this.el.style.top !== t) this.el.style.top = t;
  };
  /** Move the window (kept inside the page). */
  WP.moveTo = function (x, y) { this.autoAt = 0; this.wantAt(x, y); this.place(); };
  /** Move the window to the middle of the page. */
  WP.center = function () { var p = centerPos(this); this.moveTo(p.x, p.y); };
  /** The player put the window somewhere: it (and the next inspector of its kind) opens there again this session. */
  WP.remember = function () {
    this.autoAt = 0;
    remembered[this.id] = { x: this.x, y: this.y };
    var kind = kindOf(this.id);
    if (kind) rememberedKind[kind] = { x: this.x, y: this.y };
  };
  WP.focus = function () {
    if (this.el.style.zIndex !== String(zTop)) this.el.style.zIndex = String(++zTop);
    for (var id in wins) wins[id].el.classList.toggle('focused', wins[id] === this);
    this.el.classList.add('focused');
  };
  WP.onDestroy = function (fn) { this.cleanups.push(fn); };
  WP._cleanup = function () {
    var c = this.cleanups;
    this.cleanups = [];
    for (var i = 0; i < c.length; i++) { try { c[i](); } catch (e) { G.reportError(e, 'window cleanup'); } }
  };
  /** Rebuild title, tabs and body from scratch (also on language change). */
  WP.rebuild = function () {
    var self = this, def = this.def;
    this._cleanup();
    this.binds = [];
    UI.clear(this.iconEl);
    if (def.icon) this.iconEl.appendChild(G.icons.el(def.icon, 16));
    UI.clear(this.tabsEl);
    UI.clear(this.body);
    var prevBuilding = building;
    building = this;
    try { UI.withBinds(this.binds, buildAll); } finally { building = prevBuilding; }
    function buildAll() {
      UI.bindText(self.titleEl, typeof def.title === 'function' ? function () { return def.title(self); } : def.title);
      var build = def.build;
      if (def.tabs && def.tabs.length) {
        self.tabsEl.style.display = '';
        var cur = null;
        def.tabs.forEach(function (t) {
          if (t.id === self.tab) cur = t;
          var b = h('button.win-tab' + (t.id === self.tab ? '.active' : ''), {
            tip: t.title, on: { click: function () { self.setTab(t.id); } },
          }, t.icon ? G.icons.el(t.icon, 16) : null, t.icon ? null : h('span', { text: UI.str(t.title) }));
          self.tabsEl.appendChild(b);
        });
        if (!cur) { cur = def.tabs[0]; self.tab = cur.id; }
        build = cur.build;
      } else self.tabsEl.style.display = 'none';
      try { if (build) build(self.body, self); }
      catch (e) { G.reportError(e, 'window:' + def.id); self.body.appendChild(h('div.w-error', { text: String(e.message || e) })); }
    }
  };
  var building = null;
  /** The window whose body is being built right now (inside a build callback), else null. */
  UI.currentWindow = function () { return building; };
  WP.setTab = function (id) {
    if (this.tab === id) return;
    this.tab = id;
    this.rebuild();
    this.place();
  };
  /** Run the live bindings and def.update. */
  WP.refresh = function () {
    runBinds(this.binds);
    if (this.def.update) { try { this.def.update(this); } catch (e) { G.reportError(e, 'window:' + this.id); } }
  };
  WP.close = function () {
    if (!wins[this.id]) return;
    delete wins[this.id];
    this._cleanup();
    if (this.def.onClose) { try { this.def.onClose(this); } catch (e) { G.reportError(e, 'window:' + this.id); } }
    if (sizeWatch) sizeWatch.unobserve(this.el);
    if (this.el.parentNode) this.el.parentNode.removeChild(this.el);
    G.events.emit('windowClosed', this);
  };
  /** The frontmost window, or null. */
  UI.topWindow = function () {
    var best = null, bz = -1;
    for (var id in wins) { var z = Number(wins[id].el.style.zIndex) || 0; if (z > bz) { bz = z; best = wins[id]; } }
    return best;
  };
  /** Close the frontmost window (Escape with no tool active). Returns true when one was closed. */
  UI.closeTopWindow = function () {
    var w = UI.topWindow();
    if (!w) return false;
    w.close();
    var next = UI.topWindow();
    if (next) next.focus();
    return true;
  };
  function dragHandle(win) {
    var sx = 0, sy = 0, ox = 0, oy = 0, id = null, moved = false;
    win.head.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 || (ev.target.closest && ev.target.closest('button'))) return;
      id = ev.pointerId; sx = ev.clientX; sy = ev.clientY; ox = win.x; oy = win.y; moved = false;
      win.autoAt = 0;         // the player has taken hold of it: no more automatic placing
      try { win.head.setPointerCapture(id); } catch (e) { /* ignore */ }
      ev.preventDefault();
    });
    win.head.addEventListener('pointermove', function (ev) {
      if (id !== ev.pointerId) return;
      win.wantAt(ox + ev.clientX - sx, oy + ev.clientY - sy);
      moved = true;
      win.place();
    });
    function end(ev) {
      if (id !== ev.pointerId) return;
      id = null;
      if (moved) win.remember();
    }
    win.head.addEventListener('pointerup', end);
    win.head.addEventListener('pointercancel', end);
  }

  // ----------------------------------------------------------------- toasts
  var lastToast = '', lastToastAt = 0;
  // Where the player's pointer is (anywhere on the page, not only the map).
  var ptr = { x: 0, y: 0, at: -1e9, seen: false };
  function trackPointer(ev) { ptr.x = ev.clientX; ptr.y = ev.clientY; ptr.at = G.platform.now(); ptr.seen = true; }
  /** Last known pointer position on the page {x, y, at (ms), seen}. */
  UI.pointer = ptr;
  var noteEl = null, noteTimer = 0;
  /**
   * A short message beside the pointer that rises and fades: the answer to
   * what the player just tried there. kind: 'error' | 'good' | 'info'.
   * Returns false (nothing shown) when the pointer position is not known.
   */
  UI.cursorNote = function (text, kind) {
    if (!ptr.seen || !UI.layer.notes) return false;
    if (noteEl && noteEl.parentNode) noteEl.parentNode.removeChild(noteEl);
    clearTimeout(noteTimer);
    var el = noteEl = h('div.cursor-note.cn-' + (kind || 'error'), null, G.icons.el(kind === 'good' ? 'check' : kind === 'info' ? 'info' : 'warn', 14), h('span', { text: text }));
    UI.layer.notes.appendChild(el);
    var w = el.offsetWidth, hh = el.offsetHeight, vw = window.innerWidth;
    var x = Math.max(6, Math.min(vw - w - 6, ptr.x + 12)), y = ptr.y - hh - 14;
    if (y < (UI.safeTop || 0) + 2) y = ptr.y + 26;
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    noteTimer = setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); if (noteEl === el) noteEl = null; }, 2300);
    return true;
  };
  /**
   * Transient message. text is an i18n key (or plain text).
   * @param {object} [o] {kind: 'error' | 'good' | 'info', params, ms, top, slot}
   *   slot: a name; a toast takes the place of the one still showing under
   *   the same name (the answers to a key pressed several times).
   * A refusal (kind 'error') is shown beside the pointer when the player has
   * just used it (the last 6 seconds), because that is where they are
   * looking; otherwise, and always with {top: true}, as a toast under the
   * toolbar.
   */
  UI.toast = function (text, o) {
    o = o || {};
    var s = G.t(text, o.params), now = G.platform.now();
    if (s === lastToast && now - lastToastAt < 900) return;
    lastToast = s; lastToastAt = now;
    if (o.kind === 'error') G.sfx('ui.error');
    if (o.kind === 'error' && !o.top) {
      // The tool's own label already says it at the pointer: make that one jump instead of saying it twice.
      var tt = G.tools && G.tools.tip;
      if (tt && tt.kind === 'error' && tt.text === s && toolTipEl && toolTipEl.style.display === 'block' && toolTipEl.style.visibility !== 'hidden') {
        toolTipEl.classList.remove('tt-flash');
        void toolTipEl.offsetWidth;        // restart the animation
        toolTipEl.classList.add('tt-flash');
        return;
      }
      if (now - ptr.at < 6000 && UI.cursorNote(s, 'error')) return;
    }
    var el = h('div.toast.toast-' + (o.kind || 'info'), null,
      G.icons.el(o.kind === 'error' ? 'warn' : o.kind === 'good' ? 'check' : 'info', 16), h('span', { text: s }));
    if (o.slot) {
      var kids = UI.layer.toasts.childNodes;
      for (var k = kids.length - 1; k >= 0; k--) if (kids[k]._slot === o.slot) UI.layer.toasts.removeChild(kids[k]);
      el._slot = o.slot;
    }
    UI.layer.toasts.appendChild(el);
    while (UI.layer.toasts.childNodes.length > 4) UI.layer.toasts.removeChild(UI.layer.toasts.firstChild);
    setTimeout(function () { el.classList.add('out'); }, (o.ms || 2600));
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, (o.ms || 2600) + 350);
  };
  /** Take down the toast shown with {slot} (a progress note whose action failed), if it is up. */
  UI.dropToast = function (slot) {
    var kids = UI.layer.toasts.childNodes;
    for (var k = kids.length - 1; k >= 0; k--) if (kids[k]._slot === slot) UI.layer.toasts.removeChild(kids[k]);
  };
  /** Show a failed action result (its reason) to the player; returns r for chaining. */
  UI.toastResult = function (r) {
    if (r && !r.ok && r.err) UI.toast(r.err, { kind: 'error', params: r.params });
    return r;
  };

  // ---------------------------------------------------------------- tooltip
  var tipEl = null, tipTimer = 0, tipFor = null;
  function findTip(t) {
    while (t && t !== document.body) { if (t._tip) return t; t = t.parentNode; }
    return null;
  }
  function showTip(el) {
    var text = UI.str(el._tip), key = el._tipKey ? (typeof el._tipKey === 'function' ? el._tipKey() : el._tipKey) : '';
    if (!text) return;
    UI.clear(tipEl);
    tipEl.appendChild(h('span', { text: text }));
    // the shortcut of a toolbar button, shown as a key cap after its name
    if (key) String(key).split(' / ').forEach(function (k) { tipEl.appendChild(h('kbd.tip-key', { text: k })); });
    tipEl.style.display = 'block';
    var r = el.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    var x = Math.max(6, Math.min(window.innerWidth - tw - 6, r.left + r.width / 2 - tw / 2));
    var y = r.bottom + 8;
    if (y + th > window.innerHeight - 6) y = r.top - th - 8;
    tipEl.style.left = Math.round(x) + 'px';
    tipEl.style.top = Math.round(y) + 'px';
  }
  function hideTip() {
    clearTimeout(tipTimer);
    tipFor = null;
    if (tipEl) tipEl.style.display = 'none';
  }
  /** Attach a tooltip (i18n key, text or function) to an element; `key` adds a shortcut key cap. */
  UI.tip = function (el, tip, key) { el._tip = tip; if (key !== undefined) el._tipKey = key; return el; };

  // --------------------------------------------------------- confirm dialog
  /**
   * Modal confirmation.
   * @param {object} o {title, text, params, yes, no, danger, onYes, onNo}
   *        title/text/yes/no are i18n keys (or functions).
   */
  // Keyboard: focus moves INTO the dialog (the Cancel button for dangerous
  // questions, the confirming button otherwise), Enter / Space activate the
  // focused dialog button, Escape cancels, Tab stays inside. While a dialog
  // is open no key reaches anything else (shortcuts, tools, the button that
  // opened it), and auto-repeat never activates anything.
  var modals = [], swallowRepeat = false;
  /** True while a modal dialog is open. */
  UI.modalOpen = function () { return modals.length > 0; };
  function isActivate(ev) { return ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar'; }
  function modalKey(ev) {
    if (!modals.length) {
      // A key that just closed a dialog must not auto-repeat into whatever has focus now.
      if (swallowRepeat && ev.repeat && isActivate(ev)) { ev.preventDefault(); ev.stopPropagation(); }
      return;
    }
    var m = modals[modals.length - 1];
    ev.stopPropagation();
    if (ev.key === 'Escape') { ev.preventDefault(); if (!ev.repeat) m.close(false); return; }
    if (ev.key === 'Tab') {
      ev.preventDefault();
      var at = m.buttons.indexOf(document.activeElement);
      m.buttons[(at + (ev.shiftKey ? m.buttons.length - 1 : 1)) % m.buttons.length].focus();
      return;
    }
    if (isActivate(ev)) {
      if (ev.repeat) { ev.preventDefault(); return; }
      swallowRepeat = true;
      // Focus on a dialog button: the browser's default action clicks it.
      if (m.buttons.indexOf(document.activeElement) < 0) { ev.preventDefault(); m.dflt.focus(); }
      return;
    }
    // Every other key is swallowed, except inside a text field of the dialog.
    if (!m.box.contains(ev.target) || !/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) ev.preventDefault();
  }
  // The questions a player may switch off in the options: {pref: 'confirmDemolish'}
  // on a dialog means "ask only while that preference is on".
  G.prefs.define('confirmDemolish', true, function (v) { return typeof v === 'boolean'; });
  UI.confirm = function (o) {
    if (o.pref && G.prefs.get(o.pref) === false) {
      // The player does not want to be asked: the answer is yes.
      if (o.onYes) o.onYes();
      return { close: function () {} };
    }
    var overlay = h('div.modal'), prevFocus = document.activeElement, closed = false;
    function close(yes) {
      if (closed) return;
      closed = true;
      G.util.remove(modals, m);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (prevFocus && prevFocus !== document.body && document.contains(prevFocus) && prevFocus.focus) {
        try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }
      var fn = yes ? o.onYes : o.onNo;
      if (fn) fn();
    }
    // o.alert: something to read, not a question: one button.
    var noBtn = o.alert ? null : h('button.w-btn', { text: UI.str(o.no || 'ui.cancel'), on: { click: function () { close(false); } } });
    var yesBtn = h('button.w-btn.primary' + (o.danger ? '.danger' : ''), { text: UI.str(o.yes || 'ui.ok'), on: { click: function () { close(true); } } });
    var box = h('div.modal-box', { attrs: { role: o.alert ? 'alertdialog' : 'dialog', 'aria-modal': 'true' } },
      h('div.modal-title', { text: UI.str(o.title || (o.alert ? 'ui.notice' : 'ui.confirm')) }),
      h('div.modal-text', { text: UI.str(o.text, o.params) }),
      h('div.modal-buttons', null, noBtn, yesBtn));
    overlay.appendChild(box);
    overlay.addEventListener('pointerdown', function (ev) { if (ev.target === overlay) close(false); });
    var m = { close: close, box: box, buttons: noBtn ? [noBtn, yesBtn] : [yesBtn], dflt: o.danger && noBtn ? noBtn : yesBtn };
    modals.push(m);
    UI.layer.modal.appendChild(overlay);
    m.dflt.focus({ preventScroll: true });
    return { close: close };
  };
  /**
   * A message the player has to see and dismiss (a save that cannot be
   * loaded): {title, text, params, yes, onYes}. Same dialog as UI.confirm
   * with a single button; Escape and a click beside it close it too.
   */
  UI.alert = function (o) {
    var a = { alert: true };
    for (var k in o) a[k] = o[k];
    return UI.confirm(a);
  };

  // --------------------------------------------------- floating world text
  var floats = [];
  /**
   * Text that rises from a world position and fades (costs, income, errors).
   * @param {{x, y, z}} where  world position (z optional: ground)
   * @param {string} text
   * @param {object} [o] {color, life (ms), size}
   */
  UI.floatText = function (where, text, o) {
    if (!where) return;
    o = o || {};
    if (floats.length > 60) floats.shift();
    floats.push({
      x: where.x, y: where.y, z: where.z !== undefined && where.z !== null ? where.z : G.map.surfaceZ(where.x, where.y),
      text: String(text), color: o.color || '#ffffff', t0: G.platform.now(), life: o.life || 1300, size: o.size || 13,
    });
  };
  G.render.addOverlay('floats', function (view, ctx) {
    if (!floats.length || !view.main) return;
    var now = G.platform.now(), inv = 1 / view.zoom;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    for (var i = floats.length - 1; i >= 0; i--) {
      var f = floats[i], a = (now - f.t0) / f.life;
      if (a >= 1) { floats.splice(i, 1); continue; }
      var lx = view.lx(f.x, f.y), ly = view.ly(f.x, f.y, f.z) - (12 + a * 34) * inv;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.scale(inv, inv);
      ctx.globalAlpha = a < 0.7 ? 1 : (1 - a) / 0.3;
      ctx.font = '700 ' + f.size + 'px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(40,28,20,0.85)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }, 90);
  // Money changes that carry a position float automatically. Amounts that
  // follow each other closely in time and on the screen add up in one label
  // (a dragged path, track built with Enter held down): one sum per stroke
  // instead of a staircase of labels on top of each other.
  var MERGE_MS = 450, MERGE_PX = 70;
  G.events.on('money', function (amount, cat, where) {
    if (!where || !amount || G.settingUp) return;      // (a generated park's warm-up is not shown)
    var now = G.platform.now(), last = floats.length ? floats[floats.length - 1] : null, v = G.render.main;
    var z = where.z !== undefined && where.z !== null ? where.z : G.map.surfaceZ(where.x, where.y);
    if (last && last.sum !== undefined && now - last.t0 < MERGE_MS && v) {
      var a = v.worldToScreen(last.x, last.y, last.z), b = v.worldToScreen(where.x, where.y, z);
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < MERGE_PX) {
        last.sum += amount;
        last.x = where.x; last.y = where.y; last.z = z; last.t0 = now;
        last.text = G.fmt.money(last.sum, { sign: true });
        last.color = last.sum < 0 ? '#ffd9a8' : '#b9f5a0';
        return;
      }
    }
    UI.floatText(where, G.fmt.money(amount, { sign: true }), { color: amount < 0 ? '#ffd9a8' : '#b9f5a0' });
    floats[floats.length - 1].sum = amount;
  });
  /** Floating labels on screen now (scripted checks). */
  UI.floatCount = function () { return floats.length; };

  // -------------------------------------------------------------- lifecycle
  UI.layer = {};
  var badge = null, toolTipEl = null, lastTick = 0, inited = false;
  var initHooks = [];
  /** Run fn once the UI layers exist (immediately if they already do). */
  UI.onInit = function (fn) { if (inited) fn(); else initHooks.push(fn); };

  /** Build the root layers. Called once by boot. */
  UI.init = function () {
    var root = UI.root = document.getElementById('ui');
    var L = UI.layer;
    L.hud = h('div#hud', { class: G.shellSkin ? 'hud-' + G.shellSkin.hud() : null });
    L.windows = h('div#windows');
    L.toasts = h('div#toasts');
    L.notes = h('div#notes');
    L.title = h('div#title');
    L.modal = h('div#modals');
    tipEl = h('div#tooltip');
    toolTipEl = h('div#tooltip-tool');
    badge = h('div#errbadge', { on: { click: function () { badge.classList.toggle('open'); } } });
    [L.hud, L.windows, L.toasts, L.notes, L.title, L.modal, toolTipEl, tipEl, badge].forEach(function (el) { root.appendChild(el); });
    document.addEventListener('pointermove', trackPointer, true);
    document.addEventListener('pointerdown', trackPointer, true);
    document.addEventListener('pointerover', function (ev) {
      var el = findTip(ev.target);
      if (el === tipFor) return;
      hideTip();
      // a finger shows the tip while it rests on the button (a tap is over before that)
      if (el) { tipFor = el; tipTimer = setTimeout(function () { if (tipFor === el && document.body.contains(el)) showTip(el); }, ev.pointerType === 'touch' ? 480 : 380); }
    });
    document.addEventListener('pointerdown', function (ev) { if (ev.pointerType !== 'touch') hideTip(); }, true);
    function fingerUp(ev) { if (ev.pointerType === 'touch') hideTip(); }
    document.addEventListener('pointerup', fingerUp, true);
    document.addEventListener('pointercancel', fingerUp, true);
    window.addEventListener('keydown', modalKey, true);
    window.addEventListener('keyup', function () { swallowRepeat = false; }, true);
    window.addEventListener('resize', function () { for (var id in wins) wins[id].place(); });
    inited = true;
    for (var i = 0; i < initHooks.length; i++) {
      try { initHooks[i](); } catch (e) { G.reportError(e, 'ui.init'); }
    }
    updateBadge();
  };

  function updateBadge() {
    if (!badge) return;
    var early = window.__errs || { count: 0, list: [], last: '' };
    var n = G.errors.count + early.count;
    badge.style.display = n ? 'block' : 'none';
    if (!n) return;
    var list = early.list.concat(G.errors.list).slice(-8);
    UI.clear(badge);
    badge.appendChild(h('div.errbadge-head', null, G.icons.el('warn', 14), h('span', { text: ' ' + n })));
    badge.appendChild(h('div.errbadge-last', { text: G.errors.last || early.last }));
    badge.appendChild(h('div.errbadge-list', null, list.map(function (m) { return h('div', { text: m }); })));
  }
  G.events.on('error', updateBadge);

  G.events.on('toolTip', function (tip) {
    if (!toolTipEl) return;
    if (!tip) { toolTipEl.style.display = 'none'; return; }
    if (toolTipEl.textContent !== tip.text) toolTipEl.textContent = tip.text;
    var cls = 'tt-' + tip.kind;
    if (toolTipEl.className.indexOf(cls) !== 0) toolTipEl.className = cls;
    toolTipEl.style.display = 'block';
  });

  /** Refresh every open window and the global bindings now. */
  UI.refresh = function () {
    runBinds(globalBinds);
    for (var id in wins) wins[id].refresh();
  };
  /** Per-frame hook from the boot loop; refreshes ~4x per second. */
  UI.frame = function (t) {
    if (toolTipEl && toolTipEl.style.display === 'block') {
      var lp = G.input.lastPointer;
      // beside the mouse pointer; above a finger, which would cover it
      if (lp) {
        var finger = G.input.pointerType === 'touch';
        toolTipEl.style.left = Math.max(4, finger ? lp.x - toolTipEl.offsetWidth / 2 : lp.x + 18) + 'px';
        toolTipEl.style.top = (finger ? Math.max((UI.safeTop || 0) + 2, lp.y - 58) : lp.y + 20) + 'px';
        toolTipEl.style.visibility = 'visible';
      }
      else toolTipEl.style.visibility = 'hidden';
    }
    if (t - lastTick < 250 && !stale) return;
    lastTick = t;
    stale = false;
    UI.refresh();
  };
  var stale = false;
  /** Ask for a refresh on the next frame instead of waiting for the 250 ms tick. */
  UI.invalidate = function () { stale = true; };
  // (windows too: a toolbar button is lit while its window is open)
  ['action', 'toolChanged', 'speed', 'viewOptions', 'parkChanged', 'saved', 'windowOpened', 'windowClosed'].forEach(function (name) {
    G.events.on(name, UI.invalidate);
  });
  /** Rebuild everything text-bearing after a language change. */
  /**
   * Rebuild every window and the HUD after a shell skin switch
   * (G.shellSkin.set): new icons, and sizes that depend on the stylesheet.
   * The 'uiRebuild' event rebuilds the toolbar, the status bar (both measure
   * the safe areas again), the ticker and the title screen.
   */
  UI.reskin = function () {
    if (!inited) return;
    if (UI.layer.hud && G.shellSkin) UI.layer.hud.className = 'hud-' + G.shellSkin.hud();
    for (var id in wins) {
      var w = wins[id];
      UI.clear(w.closeBtn);
      w.closeBtn.appendChild(G.icons.el('close', 14));
      w.rebuild();
    }
    updateBadge();
    G.events.emit('uiRebuild');
    for (id in wins) wins[id].place();
  };
  UI.relang = function () {
    document.documentElement.lang = G.i18n.lang === 'zh' ? 'zh-CN' : 'en';
    setPageTitle();
    for (var id in wins) { wins[id].rebuild(); wins[id].place(); }
    G.events.emit('uiRebuild');
  };
  // The browser tab names the park being played.
  function setPageTitle() {
    var park = G.state && G.park && !(UI.title && UI.title.visible) ? G.park.name() : '';
    var s = (park ? park + ' \u00b7 ' : '') + G.t('app.title');
    if (document.title !== s) document.title = s;
  }
  ['gameLoaded', 'parkChanged', 'titleShown', 'titleHidden'].forEach(function (name) { G.events.on(name, function () { if (inited) setPageTitle(); }); });
  G.events.on('lang', function () { if (inited) UI.relang(); });
  G.events.on('gameLoaded', function () { if (inited) UI.refresh(); });
  // Windows belong to the game they were opened in: their args hold ids and
  // their bindings read objects of the old state.
  G.events.on('gameUnload', function () {
    for (var id in wins) if (!wins[id].def.keepAcrossGames) wins[id].close();
    while (modals.length) modals[modals.length - 1].close(false);
  });
  /**
   * Height in CSS px taken by the toolbar: windows are kept below it, the
   * cascade and the toasts start there. Set by the HUD whenever the toolbar
   * is rebuilt or the page is resized.
   */
  UI.safeTop = 56;
  UI.setSafeTop = function (px) {
    px = Math.round(px);
    if (!(px > 0) || px === UI.safeTop) return;
    UI.safeTop = px;
    applySafe();
    if (UI.layer.toasts) UI.layer.toasts.style.top = (px + 6) + 'px';
    for (var id in wins) wins[id].place();
  };
  /**
   * Height in CSS px taken by the status bar at the bottom of the page:
   * windows stay above it. Set by the HUD.
   */
  UI.safeBottom = 48;
  UI.setSafeBottom = function (px) {
    px = Math.round(px);
    if (!(px >= 0) || px === UI.safeBottom) return;
    UI.safeBottom = px;
    applySafe();
    for (var id in wins) wins[id].place();
  };
  function applySafe() {
    var st = document.documentElement.style;
    st.setProperty('--safe-top', UI.safeTop + 'px');
    st.setProperty('--safe-bottom', UI.safeBottom + 'px');
  }
  G.events.on('titleHidden', function () { UI.refresh(); });

  G.i18n.add({
    en: {
      'ui.close': 'Close', 'ui.ok': 'OK', 'ui.cancel': 'Cancel', 'ui.confirm': 'Are you sure?',
      'ui.yes': 'Yes', 'ui.no': 'No', 'ui.none': 'None', 'ui.empty': 'Nothing here yet', 'ui.notice': 'Please note',
    },
    zh: {
      'ui.close': '关闭', 'ui.ok': '确定', 'ui.cancel': '取消', 'ui.confirm': '确定要这样做吗？',
      'ui.yes': '是', 'ui.no': '否', 'ui.none': '无', 'ui.empty': '这里还什么都没有', 'ui.notice': '请注意',
    },
  });
})();
