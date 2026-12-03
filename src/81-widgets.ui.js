// 81-widgets.ui.js -- widget helpers (G.w). Every widget returns a DOM
// element. Options named get / count / disabled / active / series are
// getters re-evaluated ~4x per second through G.ui.bind, so widgets follow
// the game state without rebuilding the window. Labels and tips are i18n
// keys (or functions returning text). UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, h = UI.h;

  var W = G.w = {};

  function bindDisabled(el, fn) {
    if (!fn) return;
    UI.bind(function () { var d = !!fn(); if (el.disabled !== d) el.disabled = d; });
  }
  function click(fn) {
    return function (ev) {
      G.sfx('ui.click');
      try { fn(ev); } catch (e) { G.reportError(e, 'widget'); }
      UI.refresh();
    };
  }

  // ----------------------------------------------------------------- layout
  /** Horizontal flex row. */
  W.row = function () { return h('div.w-row', null, Array.prototype.slice.call(arguments)); };
  /** Vertical stack. */
  W.col = function () { return h('div.w-col', null, Array.prototype.slice.call(arguments)); };
  /** Titled section. */
  W.group = function (title) {
    return h('div.w-group', null, h('div.w-group-title', { text: UI.str(title) }), Array.prototype.slice.call(arguments, 1));
  };
  /** Flexible gap inside a row. */
  W.spacer = function () { return h('div.w-spacer'); };
  /** Text; `text` may be an i18n key or a getter. */
  W.label = function (text, cls) { return UI.bindText(h('span.w-label' + (cls ? '.' + cls : '')), text); };
  /** "Label ........ value" line with a live value. */
  W.kv = function (label, value) {
    return h('div.w-kv', null, h('span.w-kv-k', { text: UI.str(label) }), UI.bindText(h('span.w-kv-v'), value));
  };
  /** Inline SVG icon element. */
  W.icon = function (name, size) { return G.icons.el(name, size || 16); };

  // ---------------------------------------------------------------- buttons
  /** @param {object} o {label, icon, tip, onClick, disabled, primary, danger, small} */
  W.button = function (o) {
    var el = h('button.w-btn' + (o.primary ? '.primary' : '') + (o.danger ? '.danger' : '') + (o.small ? '.small' : ''),
      { tip: o.tip, on: { click: click(o.onClick) } }, o.icon ? G.icons.el(o.icon, 16) : null);
    if (o.label !== undefined) el.appendChild(UI.bindText(h('span'), o.label));
    bindDisabled(el, o.disabled);
    return el;
  };
  /** Square icon-only button. @param {object} o {icon, tip, onClick, active, disabled, size} */
  W.iconButton = function (o) {
    var el = h('button.w-ibtn', { tip: o.tip, on: { click: click(o.onClick) } }, G.icons.el(o.icon, o.size || 18));
    if (o.active) UI.bind(function () { el.classList.toggle('active', !!o.active()); });
    bindDisabled(el, o.disabled);
    return el;
  };
  /** Switch. @param {object} o {label, get, set, tip, disabled} */
  W.toggle = function (o) {
    var knob = h('span.w-switch', null, h('span.w-switch-knob'));
    var el = h('button.w-toggle', { tip: o.tip, on: { click: click(function () { o.set(!o.get()); }) } },
      knob, o.label !== undefined ? UI.bindText(h('span'), o.label) : null);
    UI.bind(function () { el.classList.toggle('on', !!o.get()); });
    bindDisabled(el, o.disabled);
    return el;
  };
  /** Segmented control. @param {object} o {tabs: [{id, label, icon, tip}], get, set} */
  W.tabs = function (o) {
    var el = h('div.w-tabs'), btns = [];
    o.tabs.forEach(function (t) {
      var b = h('button.w-tab', { tip: t.tip, on: { click: click(function () { o.set(t.id); }) } },
        t.icon ? G.icons.el(t.icon, 16) : null, t.label !== undefined ? h('span', { text: UI.str(t.label) }) : null);
      btns.push(b);
      el.appendChild(b);
    });
    UI.bind(function () {
      var cur = o.get();
      for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', o.tabs[i].id === cur);
    });
    return el;
  };

  // ------------------------------------------------------------------ inputs
  /** @param {object} o {options: [{value, label}] | getter, get, set, width} */
  W.dropdown = function (o) {
    // Blur after a choice so the keyboard goes back to the game.
    var sel = h('select.w-select', { on: { change: function () { o.set(opts[sel.selectedIndex].value); sel.blur(); UI.refresh(); } } });
    if (o.width) sel.style.width = o.width + 'px';
    var opts = [], sig = null;
    UI.bind(function () {
      var list = typeof o.options === 'function' ? o.options() : o.options;
      var s = list.map(function (p) { return p.value + '\u0001' + UI.str(p.label); }).join('\u0002');
      if (s !== sig) {
        sig = s; opts = list;
        UI.clear(sel);
        list.forEach(function (p) { sel.appendChild(h('option', { text: UI.str(p.label) })); });
      }
      var cur = o.get();
      for (var i = 0; i < opts.length; i++) if (opts[i].value === cur) { if (sel.selectedIndex !== i) sel.selectedIndex = i; break; }
    });
    return sel;
  };
  /**
   * Numeric spinner with press-and-hold repeat.
   * @param {object} o {get, set, min, max, step, format, width, disabled}
   */
  W.spinner = function (o) {
    var step = o.step || 1, val = h('span.w-spin-val'), timer = 0, delay = 0;
    if (o.width) val.style.minWidth = o.width + 'px';
    function nudge(dir) {
      var v = o.get() + dir * step;
      if (o.min !== undefined && v < o.min) v = o.min;
      if (o.max !== undefined && v > o.max) v = o.max;
      // avoid float drift for fractional steps
      v = Math.round(v / step) * step;
      if (v !== o.get()) o.set(v);
      UI.refresh();
    }
    function hold(dir) {
      return {
        pointerdown: function (ev) {
          if (ev.button !== 0) return;
          G.sfx('ui.click');
          nudge(dir);
          delay = 380;
          (function again() { timer = setTimeout(function () { nudge(dir); delay = Math.max(40, delay * 0.8); again(); }, delay); })();
        },
        pointerup: stop, pointerleave: stop, pointercancel: stop,
      };
    }
    function stop() { clearTimeout(timer); }
    var minus = h('button.w-spin-btn', { on: hold(-1) }, G.icons.el('minus', 12));
    var plus = h('button.w-spin-btn', { on: hold(1) }, G.icons.el('plus', 12));
    UI.bind(function () {
      var v = o.get(), s = o.format ? o.format(v) : String(v);
      if (val.textContent !== s) val.textContent = s;
      var dis = o.disabled ? !!o.disabled() : false;
      minus.disabled = dis || (o.min !== undefined && v <= o.min);
      plus.disabled = dis || (o.max !== undefined && v >= o.max);
    });
    return h('div.w-spin', null, minus, val, plus);
  };
  /** Money spinner (cents). @param {object} o {get, set, min, max, step} */
  W.price = function (o) {
    return W.spinner({
      get: o.get, set: o.set, min: o.min !== undefined ? o.min : 0, max: o.max !== undefined ? o.max : 20000,
      step: o.step || 10, width: o.width || 58, disabled: o.disabled,
      format: function (v) { return v === 0 && o.freeLabel !== false ? G.t('w.free') : G.fmt.money(v); },
    });
  };
  /** @param {object} o {get, set, min, max, step, format, width} */
  W.slider = function (o) {
    var inp = h('input.w-slider', { type: 'range', min: o.min || 0, max: o.max === undefined ? 100 : o.max, step: o.step || 1 });
    var out = h('span.w-slider-val');
    if (o.width) inp.style.width = o.width + 'px';
    inp.addEventListener('input', function () { o.set(Number(inp.value)); UI.refresh(); });
    // Released: give the keyboard back to the game (camera keys, shortcuts).
    inp.addEventListener('change', function () { inp.blur(); });
    UI.bind(function () {
      var v = o.get();
      if (document.activeElement !== inp || Number(inp.value) !== v) inp.value = v;
      out.textContent = o.format ? o.format(v) : '';
    });
    return h('div.w-slider-wrap', null, inp, o.format ? out : null);
  };
  /** @param {object} o {get, set, maxLength, placeholder, width, onEnter() (after the value is set)} */
  W.textInput = function (o) {
    var inp = h('input.w-text', { type: 'text', maxLength: o.maxLength || 40, placeholder: UI.str(o.placeholder || '') });
    if (o.width) inp.style.width = o.width + 'px';
    function commit() { if (inp.value !== o.get()) { o.set(inp.value); UI.refresh(); } }
    inp.addEventListener('change', commit);
    inp.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { commit(); inp.blur(); if (o.onEnter && !ev.repeat) { try { o.onEnter(); } catch (e) { G.reportError(e, 'widget'); } UI.refresh(); } }
      // Escape gives up the edit and hands the keyboard back to the game
      else if (ev.key === 'Escape') { var v = o.get(); inp.value = v === undefined || v === null ? '' : v; inp.blur(); }
      ev.stopPropagation();
    });
    UI.bind(function () { if (document.activeElement !== inp) { var v = o.get(); if (inp.value !== v) inp.value = v === undefined || v === null ? '' : v; } });
    return inp;
  };
  /** Colour swatch picker. @param {object} o {colors, get, set} */
  W.swatches = function (o) {
    var colors = o.colors || G.gfx.SWATCHES, el = h('div.w-swatches'), btns = [];
    colors.forEach(function (c) {
      var b = h('button.w-swatch', { on: { click: click(function () { o.set(c); }) } });
      b.style.background = c;
      btns.push(b);
      el.appendChild(b);
    });
    UI.bind(function () {
      var cur = o.get();
      for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', colors[i] === cur);
    });
    return el;
  };

  // ----------------------------------------------------------------- display
  /**
   * Stat bar. @param {object} o {get (0..1), color (string | getter), label, width}
   */
  W.bar = function (o) {
    var fill = h('div.w-bar-fill'), el = h('div.w-bar', null, fill);
    if (o.width) el.style.width = o.width + 'px';
    UI.bind(function () {
      var v = Math.max(0, Math.min(1, o.get() || 0));
      fill.style.width = (v * 100).toFixed(1) + '%';
      fill.style.background = typeof o.color === 'function' ? o.color(v) : (o.color || '');
    });
    if (o.label === undefined) return el;
    return h('div.w-kv', null, h('span.w-kv-k', { text: UI.str(o.label) }), el);
  };
  /**
   * Virtualised list: only visible rows exist in the DOM, so 3000+ rows are fine.
   * @param {object} o
   *   height, rowH        px
   *   wrap: true          rows may take two lines of smaller type (give a rowH of 30) instead of being cut
   *   count()             number of rows
   *   row(i, el)          fill the row element (called on scroll and refresh)
   *   onClick(i, ev)      optional
   *   selected(i)         optional highlight
   *   empty               i18n key shown when count() is 0
   */
  W.list = function (o) {
    var rowH = o.rowH || 24, height = o.height || 200;
    var inner = h('div.w-list-inner'), empty = h('div.w-list-empty', { text: UI.str(o.empty || 'ui.empty') });
    var box = h('div.w-list', null, inner, empty), pool = [], lastCount = -1;
    box.style.height = height + 'px';
    function render() {
      var n = o.count();
      if (n !== lastCount) { inner.style.height = (n * rowH) + 'px'; lastCount = n; empty.style.display = n ? 'none' : ''; }
      var first = Math.max(0, Math.floor(box.scrollTop / rowH) - 1);
      var last = Math.min(n - 1, first + Math.ceil(height / rowH) + 2), need = Math.max(0, last - first + 1), i;
      while (pool.length < need) {
        var r = h('div.w-list-row');
        r.style.height = rowH + 'px';
        if (o.wrap) r.classList.add('wrap'); else r.style.lineHeight = rowH + 'px';
        inner.appendChild(r);
        pool.push(r);
      }
      for (i = 0; i < pool.length; i++) {
        var el = pool[i];
        if (i >= need) { if (el.style.display !== 'none') el.style.display = 'none'; continue; }
        var idx = first + i;
        if (el.style.display === 'none') el.style.display = '';
        el.style.transform = 'translateY(' + (idx * rowH) + 'px)';
        el._idx = idx;
        el.classList.toggle('sel', !!(o.selected && o.selected(idx)));
        el.classList.toggle('odd', (idx & 1) === 1);
        try { o.row(idx, el); } catch (e) { G.reportError(e, 'list row'); }
      }
    }
    box.addEventListener('scroll', render);
    if (o.onClick) {
      box.addEventListener('click', function (ev) {
        var t = ev.target;
        while (t && t !== box && t._idx === undefined) t = t.parentNode;
        if (t && t._idx !== undefined) { o.onClick(t._idx, ev); UI.refresh(); }
      });
      box.classList.add('clickable');
    }
    UI.bind(render);
    box.scrollToRow = function (i) { box.scrollTop = Math.max(0, i * rowH - height / 2); render(); };
    return box;
  };
  /**
   * Line chart on a canvas with readable axes: round value ticks, month
   * labels when the samples are calendar time, a legend and a read-out of
   * the sample under the pointer.
   * @param {object} o
   *   w, h            size in CSS px
   *   series()        -> [{color, data: number[], label}]  (label: i18n key or text;
   *                   color: a CSS colour, or a number = index into the shell
   *                   skin's chart palette, G.shellSkin.chart().series)
   *   min, max        fixed ends of the value axis (default: from the data)
   *   minStep         smallest sensible tick step (100 for whole dollars in cents, 1 for head counts)
   *   format(v)       value text for the axis and the read-out
   *   zeroLine        mark zero when the range spans it
   *   time            {every, live} or a getter: the samples are calendar
   *                   time, taken every `every` sim ticks (counted from the
   *                   start of the game); with `live` the last point is "now".
   *                   The axis then shows months, the read-out the date.
   *   xLabel(k, n)    read-out heading of sample k for other series (optional)
   */
  W.chart = function (o) {
    var w = o.w || 280, hh = o.h || 120, dpr = Math.min(3, window.devicePixelRatio || 1);
    var cv = h('canvas.w-chart');
    cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
    cv.style.width = w + 'px'; cv.style.height = hh + 'px';
    var FONT = 'px system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    // colours from the shell skin (G.shellSkin.chart()), read again at every draw
    var P = G.shellSkin.chart(), INK = P.ink, GRID = P.grid;
    var sig = '', cur = null, hover = -1;      // cur: what the last draw laid out

    /** A round step (1, 2, 2.5 or 5 times a power of ten) giving about `want` ticks over `span`. */
    function niceStep(span, want, minStep) {
      var raw = span / Math.max(1, want), mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / mag;
      var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
      if (minStep && step < minStep) step = minStep;
      if (minStep && minStep >= 1 && step % 1) step = Math.ceil(step);
      return step;
    }
    function fmt(v) { return o.format ? o.format(v) : String(Math.round(v * 100) / 100); }
    /** A series' colour: a CSS colour, or a number = index into the skin's series palette (none: the first). */
    function color(s) { return typeof s.color === 'number' ? G.shellSkin.seriesColor(s.color) : (s.color || P.series[0]); }
    /** Sim tick of every sample (oldest first) for calendar series. */
    function sampleTicks(n, tm) {
      var now = G.state.clock.tick, whole = Math.floor(now / tm.every) * tm.every, out = [];
      for (var k = 0; k < n; k++) out.push(tm.live ? (k === n - 1 ? now : whole - (n - 2 - k) * tm.every) : whole - (n - 1 - k) * tm.every);
      return out;
    }
    /** Calendar date of a sim tick, counted back from today's date. */
    function dateOf(tick) {
      var c = G.state.clock, C = G.C, perYear = C.DAYS_PER_MONTH * C.MONTHS_PER_YEAR;
      var abs = (c.year - 1) * perYear + c.month * C.DAYS_PER_MONTH + (c.day - 1) - (Math.floor(c.tick / C.TICKS_PER_DAY) - Math.floor(tick / C.TICKS_PER_DAY));
      if (abs < 0) abs = 0;
      return { year: Math.floor(abs / perYear) + 1, month: Math.floor(abs % perYear / C.DAYS_PER_MONTH), day: abs % C.DAYS_PER_MONTH + 1, abs: abs };
    }
    function monthShort(m) { return G.t('month.short.' + m); }

    function draw() {
      var series = cur.series, ctx = cv.getContext('2d'), i, k, n = 0;
      P = G.shellSkin.chart(); INK = P.ink; GRID = P.grid;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, hh);
      var lo = o.min !== undefined ? o.min : Infinity, hi = o.max !== undefined ? o.max : -Infinity;
      for (i = 0; i < series.length; i++) {
        var d = series[i].data;
        n = Math.max(n, d.length);
        for (k = 0; k < d.length; k++) {
          if (o.min === undefined && d[k] < lo) lo = d[k];
          if (o.max === undefined && d[k] > hi) hi = d[k];
        }
      }
      cur.n = n;
      ctx.textBaseline = 'middle';
      if (!n) {
        ctx.font = '12' + FONT; ctx.fillStyle = P.muted; ctx.textAlign = 'center';
        ctx.fillText(G.t('w.chart.empty'), w / 2, hh / 2);
        return;
      }
      if (!isFinite(lo)) lo = 0;
      if (!isFinite(hi)) hi = lo + 1;
      if (o.zeroLine && o.min === undefined && lo > 0 && lo < (hi - lo) * 1.5) lo = 0;      // nearly at zero: show the base line
      if (hi - lo < 1e-9) { hi = lo + (o.minStep || 1); if (o.min === undefined && lo - (o.minStep || 1) >= 0) lo -= (o.minStep || 1); }
      // Round ticks: the axis ends are widened to whole steps unless fixed.
      var step = niceStep(hi - lo, 4, o.minStep);
      var a0 = o.min !== undefined ? o.min : Math.floor(lo / step + 1e-9) * step;
      var a1 = o.max !== undefined ? o.max : Math.ceil(hi / step - 1e-9) * step;
      if (a1 - a0 < step) a1 = a0 + step;
      var ticks = [];
      for (var tv = Math.ceil(a0 / step - 1e-9) * step; tv <= a1 + step * 1e-6; tv += step) ticks.push(Math.abs(tv) < step * 1e-6 ? 0 : tv);
      ctx.font = '10' + FONT;
      var lw = 0;
      for (i = 0; i < ticks.length; i++) lw = Math.max(lw, ctx.measureText(fmt(ticks[i])).width);
      var tm = cur.time, legend = series.some(function (q) { return !!q.label; });
      var L = Math.max(30, Math.ceil(lw) + 10), Rr = 10, T = legend ? 20 : 8, B = tm ? 18 : 8, pw = w - L - Rr, ph = hh - T - B;
      function Y(v) { return T + ph * (1 - (v - a0) / (a1 - a0)); }
      // x of sample k: by time for calendar series, by index otherwise
      var st = tm ? sampleTicks(n, tm) : null, t0 = st ? st[0] : 0, t1 = st ? st[n - 1] : 0;
      function X(k) {
        if (n < 2) return L + pw / 2;
        if (st && t1 > t0) return L + pw * (st[k] - t0) / (t1 - t0);
        return L + pw * k / (n - 1);
      }
      cur.X = X; cur.st = st; cur.L = L; cur.T = T; cur.pw = pw; cur.ph = ph; cur.Y = Y;

      // value axis
      for (i = 0; i < ticks.length; i++) {
        var gy = Math.round(Y(ticks[i])) + 0.5;
        ctx.strokeStyle = ticks[i] === 0 && o.zeroLine && a0 < 0 ? P.axis : GRID;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(L, gy); ctx.lineTo(w - Rr, gy); ctx.stroke();
        ctx.fillStyle = INK; ctx.textAlign = 'right';
        ctx.fillText(fmt(ticks[i]), L - 5, gy);
      }
      // time axis: a tick at every month start, labels as dense as they fit
      if (st && n > 1 && t1 > t0) {
        var C = G.C, perMonth = C.DAYS_PER_MONTH * C.TICKS_PER_DAY, d0 = dateOf(t0), d1 = dateOf(t1);
        var m0 = Math.floor(d0.abs / C.DAYS_PER_MONTH), m1 = Math.floor(d1.abs / C.DAYS_PER_MONTH);
        var pxPerMonth = pw * perMonth / (t1 - t0), every = pxPerMonth >= 30 ? 1 : pxPerMonth >= 15 ? 2 : pxPerMonth >= 10 ? 3 : pxPerMonth >= 5 ? 6 : 12;
        var dayStart = Math.floor(t0 / C.TICKS_PER_DAY) * C.TICKS_PER_DAY, lastRight = -1e9;
        ctx.textAlign = 'left';
        for (var m = m0; m <= m1 + 1; m++) {
          // sim tick at which calendar month m begins
          var tk = dayStart + (m * C.DAYS_PER_MONTH - d0.abs) * C.TICKS_PER_DAY;
          if (tk < t0 - 1 || tk > t1 + 1) continue;
          var mx = Math.round(L + pw * (tk - t0) / (t1 - t0)) + 0.5, mon = ((m % C.MONTHS_PER_YEAR) + C.MONTHS_PER_YEAR) % C.MONTHS_PER_YEAR;
          var newYear = mon === 0;
          ctx.strokeStyle = newYear ? P.year : GRID;
          ctx.beginPath(); ctx.moveTo(mx, T); ctx.lineTo(mx, T + ph + (mon % every === 0 ? 4 : 2)); ctx.stroke();
          if (mon % every !== 0) continue;
          var text = newYear ? G.t('w.chart.year', { year: Math.floor(m / C.MONTHS_PER_YEAR) + 1 }) : monthShort(mon), tw = ctx.measureText(text).width;
          if (mx + 2 < lastRight + 4 || mx + 2 + tw > w - 1) continue;
          ctx.fillStyle = INK;
          ctx.fillText(text, mx + 2, T + ph + 10);
          lastRight = mx + 2 + tw;
        }
        // a short series (within one month) still says when it is
        if (lastRight < 0) { ctx.fillStyle = INK; ctx.fillText(G.fmt.dateShort(d0), L, T + ph + 10); }
      }
      // lines; a shorter series ends with the others (calendar) or starts with them
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (i = 0; i < series.length; i++) {
        var data = series[i].data, off = st ? n - data.length : 0;
        if (!data.length) continue;
        ctx.strokeStyle = ctx.fillStyle = color(series[i], i);
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (k = 0; k < data.length; k++) {
          var px = X(k + off), py = Y(data[k]);
          if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        }
        ctx.stroke();
        if (data.length === 1) { ctx.beginPath(); ctx.arc(X(off), Y(data[0]), 2.5, 0, 6.3); ctx.fill(); }
      }
      // legend, above the plot
      if (legend) {
        var lx = L;
        ctx.textAlign = 'left'; ctx.font = '10' + FONT;
        for (i = 0; i < series.length; i++) {
          if (!series[i].label) continue;
          var name = UI.str(series[i].label);
          ctx.fillStyle = color(series[i], i);
          ctx.fillRect(lx, 9, 10, 3);
          ctx.fillStyle = INK;
          ctx.fillText(name, lx + 14, 10);
          lx += 26 + ctx.measureText(name).width;
        }
      }
      if (hover >= 0 && hover < n) readout(ctx, hover);
    }

    /** The sample under the pointer: a rule, a dot per series and a box with the numbers. */
    function readout(ctx, k) {
      var series = cur.series, n = cur.n, st = cur.st, x = cur.X(k), i, rows = [];
      var head = st ? G.fmt.date(dateOf(st[k])) : (o.xLabel ? o.xLabel(k, n) : '');
      ctx.strokeStyle = P.rule; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, cur.T); ctx.lineTo(Math.round(x) + 0.5, cur.T + cur.ph); ctx.stroke();
      for (i = 0; i < series.length; i++) {
        var data = series[i].data, at = k - (st ? n - data.length : 0);
        if (at < 0 || at >= data.length) continue;
        ctx.fillStyle = P.dot; ctx.strokeStyle = color(series[i], i); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, cur.Y(data[at]), 3.2, 0, 6.3); ctx.fill(); ctx.stroke();
        rows.push({ color: color(series[i], i), text: (series[i].label ? UI.str(series[i].label) + '  ' : '') + fmt(data[at]) });
      }
      ctx.font = '700 10' + FONT;
      var bw = head ? ctx.measureText(head).width : 0;
      ctx.font = '10' + FONT;
      for (i = 0; i < rows.length; i++) bw = Math.max(bw, ctx.measureText(rows[i].text).width + 12);
      bw = Math.ceil(bw) + 12;
      var bh = (head ? 14 : 0) + rows.length * 13 + 7, bx = x + 10 + bw > w - 2 ? x - 10 - bw : x + 10, by = cur.T + 2;
      bx = Math.max(2, Math.min(w - bw - 2, bx));
      ctx.fillStyle = P.tipBg;
      roundRect(ctx, bx, by, bw, bh, 6); ctx.fill();
      ctx.textAlign = 'left';
      var ty = by + 10;
      if (head) { ctx.font = '700 10' + FONT; ctx.fillStyle = P.tipInk; ctx.fillText(head, bx + 6, ty); ty += 14; }
      ctx.font = '10' + FONT;
      for (i = 0; i < rows.length; i++) {
        ctx.fillStyle = rows[i].color; ctx.fillRect(bx + 6, ty - 3, 7, 7);
        ctx.fillStyle = P.tipInk; ctx.fillText(rows[i].text, bx + 18, ty + 0.5);
        ty += 13;
      }
    }
    function roundRect(ctx, x, y, bw, bh, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.lineTo(x + bw - r, y); ctx.quadraticCurveTo(x + bw, y, x + bw, y + r);
      ctx.lineTo(x + bw, y + bh - r); ctx.quadraticCurveTo(x + bw, y + bh, x + bw - r, y + bh);
      ctx.lineTo(x + r, y + bh); ctx.quadraticCurveTo(x, y + bh, x, y + bh - r);
      ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
    function point(ev) {
      if (!cur || !cur.n || !cur.X) return;
      var r = cv.getBoundingClientRect(), mx = (ev.clientX - r.left) * w / (r.width || w), best = -1, bd = 1e9;
      for (var k = 0; k < cur.n; k++) { var dd = Math.abs(cur.X(k) - mx); if (dd < bd) { bd = dd; best = k; } }
      if (best !== hover) { hover = best; draw(); }
    }
    cv.addEventListener('pointermove', point);
    cv.addEventListener('pointerdown', point);
    cv.addEventListener('pointerleave', function () { if (hover >= 0) { hover = -1; if (cur) draw(); } });
    /** For scripted checks: what the chart shows ({n, ticks of the value axis are not kept}). */
    cv.chartInfo = function () { return cur ? { n: cur.n, hover: hover, time: !!cur.st } : null; };

    UI.bind(function () {
      var series = o.series() || [], tm = typeof o.time === 'function' ? o.time() : (o.time || null);
      var s = JSON.stringify(series) + G.i18n.lang + G.shellSkin.id() + (tm && G.state ? '|' + tm.every + '|' + (tm.live ? Math.floor(G.state.clock.tick / G.C.TICKS_PER_DAY) : Math.floor(G.state.clock.tick / tm.every)) : '');
      if (s === sig) return;
      sig = s;
      cur = { series: series, time: tm && tm.every > 0 && G.state ? tm : null };
      if (hover >= 0) { var n = 0; series.forEach(function (q) { n = Math.max(n, q.data.length); }); if (hover >= n) hover = -1; }
      draw();
    });
    return cv;
  };
  /**
   * Embedded live viewport (ride / guest windows). Destroyed automatically:
   * with the window it is built in (closing, tab switch, rebuild), and in any
   * other place as soon as its canvas has left the document.
   * @param {object} o {w, h, x, y, z, zoom, rot, follow, onClick}
   *   follow: () => {x, y, z}
   * @returns {HTMLElement} wrapper; wrapper.view is the G.render view
   */
  W.viewport = function (o) {
    var w = o.w || 200, hh = o.h || 140, cv = h('canvas.w-viewport');
    cv.style.width = w + 'px'; cv.style.height = hh + 'px';
    var view = G.render.createViewport(cv, { x: o.x, y: o.y, z: o.z, zoom: o.zoom || 1, rot: o.rot === undefined ? G.render.main.rot : o.rot, follow: o.follow, w: w, h: hh });
    var wrap = h('div.w-viewport-wrap', null, cv);
    wrap.view = view;
    var win = o.win || UI.currentWindow();
    if (win) win.onDestroy(function () { view.destroy(); });
    if (o.onClick) cv.addEventListener('click', function () { o.onClick(view); });
    return wrap;
  };
  /** Shortcut for G.ui.confirm. */
  W.confirm = function (o) { return UI.confirm(o); };
  /** Attach a tooltip to any element. */
  W.tip = function (el, tip) { el._tip = tip; return el; };

  G.i18n.add({
    en: { 'w.free': 'Free', 'w.chart.empty': 'Nothing to show yet', 'w.chart.year': 'Y{year}' },
    zh: { 'w.free': '免费', 'w.chart.empty': '暂无数据', 'w.chart.year': '第{year}年' },
  });
})();
