// 81-table.ui.js -- a sortable table for management windows (G.ui.table,
// also G.w.table) and a resize grip for the windows that hold one
// (G.ui.resizable). The table is virtualised (only the rows in view exist in
// the DOM), follows the game state like every other widget (~4x per second
// through G.ui.bind), keeps its row order still while the pointer is on it,
// and lets a cell hold ordinary widgets (a price spinner, a button).
// Brings its own style element. UI LAYER.
//
// This file loads before 81-widgets.ui.js (file name order), so it lives on
// G.ui and is copied to G.w once the UI starts.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, h = UI.h;

  var CSS = [
    '.wtb { display: flex; flex-direction: column; min-height: 0; border: 1px solid var(--line); border-radius: var(--box-radius); background: var(--inset-bg); overflow-x: auto; overflow-y: hidden; }',
    '.wtb-in { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }',
    '.wtb-head, .wtb-foot, .wtb-row { display: grid; align-items: center; column-gap: 6px; padding: 0 8px; box-sizing: border-box; }',
    '.wtb-head { flex: none; min-height: 28px; background: var(--paper-2); border-bottom: 1px solid var(--line); font-size: 11px; font-weight: 800; color: var(--ink-soft); letter-spacing: 0.01em; }',
    '.wtb-foot { flex: none; min-height: 26px; background: var(--paper-2); border-top: 1px solid var(--line); font-weight: 700; font-variant-numeric: tabular-nums; }',
    '.wtb-h { display: flex; align-items: center; gap: 2px; min-width: 0; height: 28px; line-height: 1.1; white-space: normal; overflow: hidden; user-select: none; -webkit-user-select: none; }',
    '.wtb-h.sortable { cursor: pointer; }',
    '.wtb-h.sortable:hover { color: var(--accent-dark); }',
    '.wtb-h.sorted { color: var(--teal-dark); }',
    '.wtb-h.right { justify-content: flex-end; text-align: right; }',
    '.wtb-h.center { justify-content: center; text-align: center; }',
    '.wtb-l { min-width: 0; }',
    '.wtb-arrow { font-size: 9px; line-height: 1; white-space: nowrap; }',
    '.wtb-body { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; }',
    '.wtb-space { position: relative; }',
    '.wtb-row { position: absolute; left: 0; right: 0; top: 0; }',
    '.wtb-row.odd { background: var(--row-odd); }',
    '.wtb.clickable .wtb-row { cursor: pointer; }',
    '.wtb.clickable .wtb-row:hover { background: var(--row-hover); }',
    '.wtb-row.sel, .wtb.clickable .wtb-row.sel:hover { background: var(--row-sel); }',
    '.wtb-c { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }',
    // a text cell that may take two lines of smaller type instead of ending in an ellipsis
    // (one line: only the sides clip, so a CJK fallback font taller than the line box is not cut; see .ell in style.css)
    '@supports (overflow: clip) { .wtb-c { overflow: clip visible; } }',
    // (two lines clip below the second; the padding is room for that taller CJK box)
    '.wtb-c.wrap { white-space: normal; font-size: 11px; line-height: 1.08; max-height: 100%; overflow: hidden; padding: 2px 0; text-overflow: clip; overflow-wrap: break-word; }',
    '.wtb-c.right { text-align: right; }',
    '.wtb-c.center { text-align: center; }',
    '.wtb-c.widget { overflow: visible; display: flex; align-items: center; }',
    '.wtb-c.widget.right { justify-content: flex-end; }',
    '.wtb-c.widget.center { justify-content: center; }',
    '.wtb-c .w-spin { border-radius: var(--row-radius); }',
    '.wtb-c .w-spin-btn { width: 20px; height: 20px; }',
    '.wtb-c .w-spin-val { min-width: 46px; padding: 0 4px; font-size: 12px; }',
    '.wtb-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--ink-soft); pointer-events: none; }',
    '.wtb-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; flex: none; }',
    '.win-grip { position: absolute; right: 0; bottom: 0; width: 18px; height: 18px; cursor: nwse-resize; touch-action: none; z-index: 2;',
    '  background: linear-gradient(135deg, transparent 0 50%, var(--grip-ink) 50% 57%, transparent 57% 68%, var(--grip-ink) 68% 75%, transparent 75% 86%, var(--grip-ink) 86% 93%, transparent 93%); }',
    '.win-grip:hover { filter: brightness(0.6); }',
    '@media (hover: none) { .wtb.clickable .wtb-row:hover:not(.sel) { background: none; } .wtb.clickable .wtb-row.odd:hover:not(.sel) { background: var(--row-odd); } }',
  ].join('\n');
  var styled = false;
  function style() {
    if (styled) return;
    styled = true;
    document.head.appendChild(h('style', { id: 'wtb-style', text: CSS }));
  }

  function cmp(a, b) {
    var na = typeof a === 'number', nb = typeof b === 'number';
    if (na && nb) return a - b;
    if (na !== nb) return na ? -1 : 1;             // numbers before texts
    a = String(a); b = String(b);
    return a < b ? -1 : a > b ? 1 : 0;
  }

  /**
   * Sortable table.
   * @param {object} o
   *   columns   [{ id, label, tip, width (px) | flex (share of the spare width) with min (px),
   *                align: 'left' | 'right' | 'center',
   *                value(row) -> number | string    what the column sorts by (omit: not sortable)
   *                text(row) -> string              what the cell shows (default: the value)
   *                color(row) -> css colour | ''    text colour (optional)
   *                tipOf(row) -> string             tooltip of the cell (optional)
   *                make(cell)                       a widget cell: build its content once. Widgets made here
   *                                                 (G.w.price, G.w.button ...) are kept live by the table;
   *                                                 their getters read cell._row, the row now shown in it
   *                update(cell, row)                called for every shown cell on every refresh (optional)
   *                wrap: true                       a long text takes two lines of smaller type instead of being cut
   *                desc: true                       the first click sorts from high to low
   *                total(rows) -> string            text in the totals row (optional) }]
   *             label and tip are i18n keys or functions returning text
   *   rows()    -> the rows now: any objects. Called on every refresh; return a NEW array (the table sorts it in place)
   *   key(row)  -> a stable id per row (keeps selection and frozen order across refreshes)
   *   sort      { col, dir (1 | -1) } to begin with; onSort(col, dir) hears of changes
   *   rowH      px (default 26)
   *   height    px of the body; without it the table fills its (flex column) container
   *   minHeight px (default 3 rows) when it fills
   *   onClick(row, ev), selected(row), totals (true: a totals row), empty (i18n key)
   * @returns {HTMLElement} with .refresh(), .rows() -> the rows as shown, .sort() -> {col, dir},
   *                        .sortBy(col, dir?), .rowAt(key) -> row element or null (scrolls it into view)
   */
  UI.table = function (o) {
    style();
    var cols = o.columns, rowH = o.rowH || 26, sort = { col: o.sort ? o.sort.col : null, dir: o.sort && o.sort.dir < 0 ? -1 : 1 };
    var byId = {}, i;
    for (i = 0; i < cols.length; i++) byId[cols[i].id] = cols[i];
    var grid = cols.map(function (c) { return c.flex ? 'minmax(' + (c.min || 80) + 'px, ' + c.flex + 'fr)' : (c.width || 60) + 'px'; }).join(' ');
    var minW = 16 + 6 * (cols.length - 1);
    for (i = 0; i < cols.length; i++) minW += cols[i].flex ? (cols[i].min || 80) : (cols[i].width || 60);

    var head = h('div.wtb-head'), foot = h('div.wtb-foot'), space = h('div.wtb-space'), empty = h('div.wtb-empty', { text: UI.str(o.empty || 'ui.empty') });
    var body = h('div.wtb-body', null, space, empty), inner = h('div.wtb-in', null, head, body, o.totals ? foot : null);
    // (a table wider than its window scrolls sideways on purpose: the window can be made wider with its grip)
    var box = h('div.wtb' + (o.onClick ? '.clickable' : ''), { attrs: { 'data-scroll': 'x' } }, inner);
    head.style.gridTemplateColumns = foot.style.gridTemplateColumns = grid;
    inner.style.minWidth = minW + 'px';
    if (o.height) { body.style.height = o.height + 'px'; body.style.flex = 'none'; }
    else { box.style.flex = '1 1 auto'; body.style.minHeight = (o.minHeight || rowH * 3) + 'px'; }

    // ---- header
    var heads = [], arrows = [];
    cols.forEach(function (c) {
      var arrow = h('span.wtb-arrow'), el = h('div.wtb-h' + (c.value ? '.sortable' : '') + (c.align ? '.' + c.align : ''), { tip: c.tip },
        // (the arrow is part of the heading's text: it stays beside the words when a heading takes two lines)
        h('span.wtb-l', null, c.align === 'right' ? arrow : null, UI.bindText(h('span'), c.label === undefined ? '' : c.label), c.align === 'right' ? null : arrow));
      el.setAttribute('data-col', c.id);
      if (c.value) {
        el.addEventListener('click', function () {
          G.sfx('ui.click');
          box.sortBy(c.id, sort.col === c.id ? -sort.dir : (c.desc ? -1 : 1));
        });
      }
      heads.push(el); arrows.push(arrow);
      head.appendChild(el);
    });
    var foots = cols.map(function (c) { var el = h('div.wtb-c' + (c.align ? '.' + c.align : '')); foot.appendChild(el); return el; });

    // ---- rows
    var shown = [], order = null, orderSig = '', frozen = false, pool = [], lastN = -1, lastSb = -1;
    function keyOf(row) { return o.key ? o.key(row) : row; }
    function sorted(list) {
      var c = byId[sort.col];
      if (!c || !c.value) return list;
      var vals = new Map();
      for (var k = 0; k < list.length; k++) vals.set(list[k], c.value(list[k]));
      list.sort(function (a, b) {
        var d = cmp(vals.get(a), vals.get(b)) * sort.dir;
        return d || cmp(keyOf(a), keyOf(b));
      });
      return list;
    }
    // The rows in the order shown. While the pointer is on the table the order stands still (a row must not
    // slide away under a finger on its price button): new values go into the rows where they are.
    function arrange(list) {
      var sig = sort.col + '/' + sort.dir + '/' + list.length, k;
      if (frozen && order && sig === orderSig) {
        var at = new Map(), out = [], extra = [];
        for (k = 0; k < list.length; k++) at.set(keyOf(list[k]), list[k]);
        if (order.every(function (key) { return at.has(key); })) {
          for (k = 0; k < order.length; k++) { out.push(at.get(order[k])); at.delete(order[k]); }
          at.forEach(function (row) { extra.push(row); });
          return out.concat(extra);
        }
      }
      sorted(list);
      orderSig = sig;
      order = list.map(keyOf);
      return list;
    }
    function makeRow() {
      var el = h('div.wtb-row');
      el.style.height = rowH + 'px';
      el.style.gridTemplateColumns = grid;
      el._cells = cols.map(function (c) {
        var cell = h('div.wtb-c' + (c.align ? '.' + c.align : '') + (c.make ? '.widget' : '') + (c.wrap ? '.wrap' : ''));
        cell._row = null; cell._binds = null;
        el.appendChild(cell);
        return cell;
      });
      space.appendChild(el);
      return el;
    }
    function fill(el, row) {
      for (var k = 0; k < cols.length; k++) {
        var c = cols[k], cell = el._cells[k];
        cell._row = row;
        if (c.make) {
          if (!cell._binds) {
            cell._binds = [];
            UI.withBinds(cell._binds, function () { c.make(cell); });     // (runs each new binding once: cell._row is set)
          } else for (var b = 0; b < cell._binds.length; b++) cell._binds[b]();
        } else {
          var s = c.text ? c.text(row) : String(c.value ? c.value(row) : '');
          if (cell._s !== s) { cell._s = s; cell.textContent = s; }
        }
        if (c.color) { var col = c.color(row) || ''; if (cell._col !== col) { cell._col = col; cell.style.color = col; } }
        if (c.tipOf) cell._tip = c.tipOf(row);
        if (c.update) c.update(cell, row);
      }
    }
    function render() {
      var list = arrange(o.rows() || []), n = list.length, k;
      shown = list;
      if (n !== lastN) { space.style.height = (n * rowH) + 'px'; lastN = n; empty.style.display = n ? 'none' : ''; }
      // the head and the totals line up with the rows beside a scroll bar
      var sb = body.offsetWidth - body.clientWidth;
      if (sb !== lastSb) { lastSb = sb; head.style.paddingRight = foot.style.paddingRight = (8 + sb) + 'px'; }
      var viewH = body.clientHeight || o.height || rowH * 8;
      var first = Math.max(0, Math.floor(body.scrollTop / rowH) - 1), last = Math.min(n - 1, first + Math.ceil(viewH / rowH) + 2), need = Math.max(0, last - first + 1);
      while (pool.length < need) pool.push(makeRow());
      for (k = 0; k < pool.length; k++) {
        var el = pool[k];
        if (k >= need) { if (el.style.display !== 'none') el.style.display = 'none'; el._row = null; continue; }
        var idx = first + k, row = list[idx];
        if (el.style.display === 'none') el.style.display = '';
        if (el._idx !== idx) { el._idx = idx; el.style.transform = 'translateY(' + (idx * rowH) + 'px)'; el.classList.toggle('odd', (idx & 1) === 1); }
        el._row = row;
        el.classList.toggle('sel', !!(o.selected && o.selected(row)));
        try { fill(el, row); } catch (e) { G.reportError(e, 'table row'); }
      }
      for (k = 0; k < cols.length; k++) {
        var on = sort.col === cols[k].id, right = cols[k].align === 'right', mark = on ? (right ? '' : '\u00a0') + (sort.dir > 0 ? '▲' : '▼') + (right ? '\u00a0' : '') : '';
        if (arrows[k].textContent !== mark) { arrows[k].textContent = mark; heads[k].classList.toggle('sorted', on); }
        if (o.totals) { var tt = cols[k].total ? cols[k].total(list) : ''; if (foots[k]._s !== tt) { foots[k]._s = tt; foots[k].textContent = tt; } }
      }
    }
    body.addEventListener('scroll', render);
    box.addEventListener('pointerenter', function () { frozen = true; });
    box.addEventListener('pointerleave', function () { frozen = false; });
    if (o.onClick) {
      body.addEventListener('click', function (ev) {
        var t = ev.target;
        if (t.closest && t.closest('button, select, input, a')) return;        // a widget in a cell took the click
        while (t && t !== body && !t._cells) t = t.parentNode;
        if (t && t._cells && t._row) { G.sfx('ui.click'); try { o.onClick(t._row, ev); } catch (e) { G.reportError(e, 'table click'); } UI.refresh(); }
      });
    }
    box.refresh = render;
    box.rows = function () { return shown; };
    box.sort = function () { return { col: sort.col, dir: sort.dir }; };
    box.sortBy = function (col, dir) {
      if (!byId[col] || !byId[col].value) return;
      sort.col = col; sort.dir = dir < 0 ? -1 : dir > 0 ? 1 : (byId[col].desc ? -1 : 1);
      order = null;
      if (o.onSort) o.onSort(sort.col, sort.dir);
      render();
    };
    box.rowAt = function (key) {
      for (var k = 0; k < shown.length; k++) {
        if (keyOf(shown[k]) !== key) continue;
        var viewH = body.clientHeight || rowH * 8;
        if (k * rowH < body.scrollTop || (k + 1) * rowH > body.scrollTop + viewH) body.scrollTop = Math.max(0, k * rowH - viewH / 2);
        render();
        for (var p = 0; p < pool.length; p++) if (pool[p]._row === shown[k] && pool[p].style.display !== 'none') return pool[p];
      }
      return null;
    };
    UI.bind(render);
    // laid out only once it is in the page: measure again then (the scroll bar, the rows that fit)
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { if (box.isConnected) render(); });
    return box;
  };
  /** A coloured dot for a status cell: UI.table.dot(colour) -> element. */
  UI.table.dot = function (color) { var d = h('span.wtb-dot'); if (color) d.style.background = color; return d; };

  /**
   * Let the player resize a window by a grip in its bottom right corner. The body then fills the
   * window, so a table (or anything with flex: 1) inside it grows and shrinks with it.
   * Call from the window's build function: UI.resizable(win, { w, h, minW, minH, maxW, maxH, onResize(w, h) }).
   * w / h: the size to begin with (px of the whole window); it is kept inside the page.
   * @returns {{w: number, h: number}} the size applied
   */
  UI.resizable = function (win, o) {
    style();
    o = o || {};
    var el = win.el, minW = o.minW || 260, minH = o.minH || 180;
    function room() {
      return { w: Math.max(minW, Math.min(o.maxW || 1e9, window.innerWidth - 8)), h: Math.max(minH, Math.min(o.maxH || 1e9, window.innerHeight - (UI.safeTop || 0) - (UI.safeBottom || 0) - 6)) };
    }
    function apply(w, hh) {
      var r = room();
      w = Math.round(Math.max(minW, Math.min(r.w, w))); hh = Math.round(Math.max(minH, Math.min(r.h, hh)));
      el.style.width = w + 'px'; el.style.height = hh + 'px';
      win.body.style.flex = '1 1 auto';
      win.sizeW = w; win.sizeH = hh;
      return { w: w, h: hh };
    }
    var size = apply(win.sizeW || o.w || el.offsetWidth || 400, win.sizeH || o.h || el.offsetHeight || 300);
    if (!win._grip) {
      var grip = win._grip = h('div.win-grip'), id = null, sx = 0, sy = 0, w0 = 0, h0 = 0;
      grip.addEventListener('pointerdown', function (ev) {
        if (ev.button !== 0) return;
        id = ev.pointerId; sx = ev.clientX; sy = ev.clientY; w0 = el.offsetWidth; h0 = el.offsetHeight;
        try { grip.setPointerCapture(id); } catch (e) { /* ignore */ }
        ev.preventDefault(); ev.stopPropagation();
      });
      grip.addEventListener('pointermove', function (ev) {
        if (id !== ev.pointerId) return;
        // (the window may not grow past the page edge it is anchored against)
        var maxW = window.innerWidth - 4 - win.x, maxH = window.innerHeight - (UI.safeBottom || 0) - 2 - win.y;
        var s = apply(Math.min(maxW, w0 + ev.clientX - sx), Math.min(maxH, h0 + ev.clientY - sy));
        win.refresh();
        if (win._onResize) win._onResize(s.w, s.h);
      });
      var end = function (ev) { if (id === ev.pointerId) id = null; };
      grip.addEventListener('pointerup', end);
      grip.addEventListener('pointercancel', end);
      el.appendChild(grip);
      // the page shrank: the window follows
      var onPage = function () { if (UI.getWindow(win.id) === win) { apply(win.sizeW, win.sizeH); win.place(); } };
      window.addEventListener('resize', onPage);
      var close = win.close;
      win.close = function () { window.removeEventListener('resize', onPage); return close.apply(win, arguments); };
    }
    win._onResize = o.onResize || null;
    return size;
  };

  UI.onInit(function () { if (G.w) { G.w.table = UI.table; } });
})();
