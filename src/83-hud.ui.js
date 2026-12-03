// 83-hud.ui.js -- top toolbar, bottom status bar and the news ticker.
// Buttons and status items are registered through an API so feature modules
// add their own. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, h = UI.h, R = G.render;

  // ------------------------------------------------------------------ toolbar
  var groups = {}, buttons = {}, tbEl = null, tbBinds = [], dirty = false;
  var TB = UI.toolbar = {
    /**
     * Define (or re-define) a toolbar group.
     * @param {string} id
     * @param {object} o {order, align: 'left' | 'right'}
     * Built-in groups: system (0), view (10), build (20), manage (30),
     * info (40) on the left; speed (80), misc (90) on the right.
     */
    group: function (id, o) { groups[id] = { id: id, order: o.order || 0, align: o.align || 'left' }; schedule(); },
    /**
     * Add (or replace) a toolbar button.
     * @param {object} b
     *   id        unique
     *   icon      icon name            text()   optional getter: short text shown instead of / next to the icon
     *   tip       i18n key or getter   order    position inside the group
     *   group     group id (default 'build')
     *   onClick(buttonEl)
     *   active()  optional getter: highlighted state (tool active, window open)
     *   hidden()  optional getter: button is not shown while true
     *   key       optional shortcut shown in the tooltip (register it with G.keys)
     */
    add: function (b) { buttons[b.id] = b; schedule(); return b; },
    remove: function (id) { delete buttons[id]; schedule(); },
    /** Every registered button definition. */
    list: function () { return Object.keys(buttons).map(function (k) { return buttons[k]; }); },
    /** Button element by id (after the next rebuild), or null. */
    el: function (id) { return tbEl ? tbEl.querySelector('[data-tb="' + id + '"]') : null; },
    rebuild: rebuildToolbar,
  };
  TB.group('system', { order: 0 });
  TB.group('view', { order: 10 });
  TB.group('build', { order: 20 });
  TB.group('manage', { order: 30 });
  TB.group('info', { order: 40 });
  TB.group('speed', { order: 80, align: 'right' });
  TB.group('misc', { order: 90, align: 'right' });

  function schedule() {
    if (dirty || !tbEl) return;
    dirty = true;
    setTimeout(rebuildToolbar, 0);
  }
  function rebuildToolbar() {
    dirty = false;
    if (!tbEl) return;
    UI.clear(tbEl);
    tbBinds.length = 0;
    var left = h('div.tb-side.tb-left'), right = h('div.tb-side.tb-right');
    var gl = Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return a.order - b.order; });
    UI.withBinds(tbBinds, function () {
      gl.forEach(function (g) {
        var list = Object.keys(buttons).map(function (k) { return buttons[k]; })
          .filter(function (b) { return (b.group || 'build') === g.id; })
          .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
        if (!list.length) return;
        var ge = h('div.tb-group', { attrs: { 'data-group': g.id } });
        list.forEach(function (b) {
          var textEl = b.text ? h('span.tb-text') : null;
          var el = h('button.tb-btn' + (b.text && !b.icon ? '.tb-textonly' : ''), {
            attrs: { 'data-tb': b.id },
            tip: b.tip,
            on: { click: function (ev) {
              G.sfx('ui.click');
              // A button pressed with the mouse must not keep the keyboard
              // (Chromium and Firefox leave the focus on it; Safari does
              // not): Enter and Space are tool keys, and on a focused button
              // they would press it again and put the tool away.
              if (ev && ev.detail > 0 && document.activeElement === el && G.input.canvas) G.input.canvas.focus({ preventScroll: true });
              try { b.onClick(el); } catch (e) { G.reportError(e, 'toolbar:' + b.id); }
              UI.refresh();
            } },
          }, b.icon ? G.icons.el(b.icon, 20) : null, textEl);
          el.setAttribute('aria-label', UI.str(b.tip));
          if (b.key) el._tipKey = function () { return keyText(b.key); };
          if (textEl) UI.bindText(textEl, b.text);
          if (b.active) UI.bind(function () { el.classList.toggle('active', !!b.active()); });
          if (b.hidden) UI.bind(function () { el.style.display = b.hidden() ? 'none' : ''; });
          ge.appendChild(el);
        });
        if (b_allHidden(list)) UI.bind(function () { ge.style.display = list.every(function (b) { return b.hidden && b.hidden(); }) ? 'none' : ''; });
        (g.align === 'right' ? right : left).appendChild(ge);
      });
    });
    tbEl.appendChild(left);
    tbEl.appendChild(right);
    measureToolbar();
  }
  // The toolbar wraps to more rows on narrow pages: windows, the window
  // cascade and the toasts all start below its real bottom edge.
  function measureToolbar() {
    if (!tbEl || !tbEl.offsetHeight) return;      // hidden (title screen): keep the last value
    UI.setSafeTop(tbEl.getBoundingClientRect().bottom + 2);
  }
  function b_allHidden(list) { return list.some(function (b) { return !!b.hidden; }); }
  /** A button's shortcut as shown in its tooltip: every key of the registered shortcut ('+ / ='). */
  function keyText(key) {
    var list = G.keys.list();
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return G.keys.displayAll(list[i]);
    return G.keys.display(key);
  }

  // --------------------------------------------------------------- status bar
  var items = {}, sbEl = null, sbBinds = [], sbDirty = false, tickerEl = null;
  var SB = UI.status = {
    /**
     * Add (or replace) a status bar item.
     * @param {object} it {id, order, icon, text() getter, tip, onClick, cls, hidden(), tone()}
     *   hidden()  optional getter: the item is not shown while true
     *   tone()    optional getter: '' | 'warn' | 'bad' colours the item
     *   meter()   optional getter: {v: 0..1, tone: 'good' | 'warn' | 'bad'} draws
     *             a small bar after the text (null: no bar); `text` may then be left out
     * Built-in ids: cash, guests, rating, date, weather. Re-adding an id
     * replaces the placeholder (e.g. the weather module replaces "weather").
     */
    add: function (it) { items[it.id] = it; scheduleSb(); return it; },
    remove: function (id) { delete items[id]; scheduleSb(); },
    rebuild: rebuildStatus,
  };
  function scheduleSb() {
    if (sbDirty || !sbEl) return;
    sbDirty = true;
    setTimeout(rebuildStatus, 0);
  }
  function rebuildStatus() {
    sbDirty = false;
    if (!sbEl) return;
    UI.clear(sbEl);
    sbBinds.length = 0;
    var list = Object.keys(items).map(function (k) { return items[k]; }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    UI.withBinds(sbBinds, function () {
      list.forEach(function (it) {
        var txt = h('span.sb-text');
        var el = h((it.onClick ? 'button' : 'div') + '.sb-item' + (it.cls ? '.' + it.cls : ''), {
          attrs: { 'data-sb': it.id }, tip: it.tip,
          on: it.onClick ? { click: function () { G.sfx('ui.click'); it.onClick(el); UI.refresh(); } } : undefined,
        }, it.icon ? G.icons.el(typeof it.icon === 'function' ? it.icon() : it.icon, 16) : null, it.text ? txt : null);
        if (it.text) UI.bindText(txt, it.text);
        if (it.meter) el.appendChild(meterEl(it.meter));
        if (typeof it.icon === 'function') {
          var cur = it.icon();
          UI.bind(function () {
            var n = it.icon();
            if (n !== cur) { cur = n; el.replaceChild(G.icons.el(n, 16), el.firstChild); }
          });
        }
        if (it.hidden) UI.bind(function () { var d = it.hidden() ? 'none' : ''; if (el.style.display !== d) el.style.display = d; });
        if (it.tone) {
          var tone = '';
          UI.bind(function () {
            var t = it.tone() || '';
            if (t === tone) return;
            if (tone) el.classList.remove('sb-' + tone);
            if (t) el.classList.add('sb-' + t);
            tone = t;
          });
        }
        sbEl.appendChild(el);
      });
      sbEl.appendChild(advEl || (advEl = h('div#advisor')));
    });
    renderAdvisor(true);
    measureBottom();
  }
  // A status item's bar: its fill and colour follow the getter (colours
  // are tokens, so a shell skin recolours it).
  function meterEl(get) {
    var fill = h('i'), bar = h('span.sb-meter', null, fill), w = -1, tone = '';
    UI.bind(function () {
      var m = get(), v = m ? Math.round(Math.max(0, Math.min(1, m.v)) * 200) / 2 : -1, t = m ? m.tone || 'good' : '';
      if (v !== w) { w = v; bar.style.display = v < 0 ? 'none' : ''; fill.style.width = Math.max(0, v) + '%'; }
      if (t !== tone) { if (tone) bar.classList.remove('sb-meter-' + tone); if (t) bar.classList.add('sb-meter-' + t); tone = t; }
    });
    return bar;
  }
  // The status bar's height is reserved: windows stay above it.
  function measureBottom() {
    if (!sbEl || !sbEl.offsetHeight) return;      // hidden (title screen): keep the last value
    UI.setSafeBottom(window.innerHeight - sbEl.getBoundingClientRect().top + 4);
  }

  // ------------------------------------------------------------------ advisor
  // Warnings the player must not miss, as chips at the end of the status
  // bar. Each check runs about once a second and returns null (all well) or
  // what to show; a chip stays for as long as its check keeps reporting.
  var advisors = {}, advEl = null, advSig = '', advAt = -1e9, advNow = [];
  UI.advisor = {
    /**
     * Add (or replace) a warning.
     * @param {object} a {id, order, icon, check() -> null | {text, tip, tone, onClick}}
     *   text / tip are rendered strings (use G.t); tone 'warn' (default) | 'bad'.
     */
    add: function (a) { advisors[a.id] = a; advAt = -1e9; return a; },
    remove: function (id) { delete advisors[id]; advAt = -1e9; },
    /** What is being shown: [{id, text, tip, tone}]. */
    current: function () { return advNow.map(function (w) { return { id: w.id, text: w.text, tip: w.tip, tone: w.tone || 'warn' }; }); },
    /** Run the checks now (they otherwise run about once a second). */
    refresh: function () { renderAdvisor(true); },
  };
  function renderAdvisor(force) {
    if (!advEl) return;
    var now = G.platform.now();
    if (!force && now - advAt < 1000) return;
    advAt = now;
    var list = [], ids = Object.keys(advisors).sort(function (a, b) { return (advisors[a].order || 0) - (advisors[b].order || 0); });
    if (G.state && !(UI.title && UI.title.visible)) {
      ids.forEach(function (id) {
        var w = null;
        try { w = advisors[id].check(); } catch (e) { G.reportError(e, 'advisor:' + id); }
        if (w && w.text) { w.id = id; w.icon = w.icon || advisors[id].icon || 'warn'; list.push(w); }
      });
    }
    advNow = list;
    var sig = G.i18n.lang + list.map(function (w) { return w.id + '\u0001' + w.text + '\u0001' + (w.tip || '') + '\u0001' + (w.tone || ''); }).join('\u0002');
    if (sig === advSig && !force) return;
    advSig = sig;
    UI.clear(advEl);
    advEl.style.display = list.length ? '' : 'none';
    list.forEach(function (w) {
      var el = h('button.adv-chip.adv-' + (w.tone || 'warn'), {
        attrs: { 'data-adv': w.id }, tip: function () { return w.tip || w.text; },
        on: { click: function () { G.sfx('ui.click'); var cur = advNow.filter(function (c) { return c.id === w.id; })[0] || w; if (cur.onClick) cur.onClick(); UI.refresh(); } },
      }, G.icons.el(w.icon, 15), h('span', { text: w.text }));
      advEl.appendChild(el);
    });
    measureBottom();
  }

  // ------------------------------------------------------------------- ticker
  // The newest message, shown above the status bar for a few seconds (longer
  // while the pointer rests on it). A click goes to the place it is about,
  // or opens the message history when it has no place.
  var tickerItem = null, tickerUntil = 0, tickerHeld = false;
  var KIND_ICON = { info: 'info', good: 'check', bad: 'warn', award: 'trophy', research: 'flask', guest: 'guest', ride: 'ride' };
  /** News kind -> icon name; modules may add their own kinds here. */
  UI.newsIcons = KIND_ICON;
  function showTicker(item) {
    if (!tickerEl) return;
    tickerItem = item;
    UI.clear(tickerEl);
    if (!item) { tickerEl.className = ''; return; }
    var text = UI.newsText(item), where = !!G.news.locate(item);
    // long enough to read: 5 seconds plus the reading time of the text
    tickerUntil = G.platform.now() + Math.min(14000, 5000 + text.length * 45);
    tickerEl.className = 'show kind-' + item.kind;
    tickerEl._tip = where ? 'news.tip.locate' : 'news.tip.history';
    tickerEl.appendChild(G.icons.el(KIND_ICON[item.kind] || 'info', 16));
    tickerEl.appendChild(h('span.ticker-text', { text: text }));
    tickerEl.appendChild(h('span.ticker-go', null, G.icons.el(where ? 'target' : 'bell', 14)));
  }
  G.events.on('news', function (item) { if (G.settingUp) return; showTicker(item); G.sfx('ui.news'); });      // (not the news of a generated park's warm-up)
  // Live references (Lift Hill Tycoon's news, `n-live-refs`). B's messages
  // already point at a ride, guest or staff member by id (focus {kind, id},
  // resolved when clicked); on top of that a message shows the subject's
  // name as it is now (a renamed ride is named by its new name), and a
  // click opens the subject's window as well as going there, while the
  // subject is still in the park. Modules may add kinds here.
  UI.newsSubjects = {
    ride: {
      name: function (id) { var r = G.rides && G.rides.get(id); return r ? G.rides.nameOf(r) : undefined; },
      open: function (id) { if (G.rides && G.rides.ui && G.rides.ui.open && G.rides.get(id)) { G.rides.ui.open(id); return true; } return false; },
    },
    guest: { open: function (id) { if (G.guests && G.guests.ui && G.guests.ui.open) { G.guests.ui.open(id); return true; } return false; } },
    staff: { open: function (id) { if (G.staff && G.staff.ui && G.staff.ui.open) { G.staff.ui.open(id); return true; } return false; } },
  };
  function subjectOf(item) {
    var f = item && item.focus;
    return f && f.kind && f.id !== undefined ? UI.newsSubjects[f.kind] || null : null;
  }
  /** The text of a news item, with its subject's current name. */
  UI.newsText = function (item) {
    var sub = subjectOf(item), p = item.params;
    if (sub && sub.name && p && p.name !== undefined) {
      var now = sub.name(item.focus.id);
      if (now !== undefined) {
        var q = {};
        for (var k in p) q[k] = p[k];
        q.name = now;
        return G.t(item.key, q);
      }
    }
    return G.news.text(item);
  };
  /**
   * Follow a news item: go to its place and, when it is about a ride,
   * guest or staff member still in the park, open their window.
   * @returns {boolean} it had a place
   */
  UI.followNews = function (item) {
    if (!UI.locateNews(item)) return false;
    var sub = subjectOf(item);
    if (sub && sub.open) { try { sub.open(item.focus.id); } catch (e) { G.reportError(e, 'news:' + item.focus.kind); } }
    return true;
  };
  /** Move the main camera to a news item's focus, if it has one. */
  UI.locateNews = function (item) {
    var p = G.news.locate(item);
    if (p) R.main.centerOn(p.x, p.y, p.z);
    return !!p;
  };
  /** Centre the main view on a world position. */
  UI.goTo = function (x, y, z) { R.main.centerOn(x, y, z); };

  // ------------------------------------------------------------ construction
  var pauseEl = null;
  UI.onInit(function () {
    tbEl = h('div#toolbar');
    sbEl = h('div#statusbar');
    tickerEl = h('button#ticker', { on: {
      click: function () { if (tickerItem && !UI.followNews(tickerItem) && UI.openNews) UI.openNews(true); },
      pointerenter: function () { tickerHeld = true; },
      pointerleave: function () { tickerHeld = false; tickerUntil = Math.max(tickerUntil, G.platform.now() + 2500); },
    } });
    // A clear sign that time stands still; a click (or Space) resumes.
    pauseEl = h('button#paused', { tip: 'tb.resume', on: { click: function () { G.sfx('ui.click'); G.sim.togglePause(); UI.refresh(); } } },
      G.icons.el('pause', 15), h('span'));
    pauseEl._tipKey = function () { return keyText(' '); };
    UI.layer.hud.appendChild(tbEl);
    UI.layer.hud.appendChild(pauseEl);
    UI.layer.hud.appendChild(h('div#bottombar', null, tickerEl, sbEl));
    rebuildToolbar();
    rebuildStatus();
    window.addEventListener('resize', function () { measureToolbar(); measureBottom(); });
    var pausedShown = null;
    UI.bind(function () {
      runList(tbBinds); runList(sbBinds);
      measureToolbar();     // buttons may have appeared / disappeared (hidden())
      renderAdvisor(false);
      measureBottom();
      if (tickerItem && !tickerHeld && G.platform.now() > tickerUntil) showTicker(null);
      else if (tickerItem && tickerEl.children[1]) {
        var tt = UI.newsText(tickerItem);           // the subject renamed meanwhile, or the language changed
        if (tickerEl.children[1].textContent !== tt) tickerEl.children[1].textContent = tt;
      }
      var paused = G.sim.speed === 0;
      if (paused !== pausedShown) {
        pausedShown = paused;
        pauseEl.style.display = paused ? '' : 'none';
        pauseEl.style.top = (UI.safeTop + 4) + 'px';
        pauseEl.lastChild.textContent = G.t('hud.paused');
        UI.root.classList.toggle('is-paused', paused);
      }
      if (paused) pauseEl.style.top = (UI.safeTop + 4) + 'px';
    });
    G.events.on('uiRebuild', function () {
      pausedShown = null;
      pauseEl.replaceChild(G.icons.el('pause', 15), pauseEl.firstChild);      // (a shell skin may have changed the icon set)
    });
  });
  function runList(l) { for (var i = 0; i < l.length; i++) { try { l[i](); } catch (e) { G.reportError(e, 'hud'); } } }
  G.events.on('uiRebuild', function () { rebuildToolbar(); rebuildStatus(); if (tickerItem) showTicker(tickerItem); });
  G.events.on('gameLoaded', function () { showTicker(null); advAt = -1e9; });
  /** Show or hide the whole HUD (title screen). */
  UI.setHudVisible = function (v) {
    if (!UI.layer.hud) return;
    UI.layer.hud.style.display = v ? '' : 'none';
    if (v) { measureToolbar(); measureBottom(); }
  };

  // --------------------------------------------------------- starter buttons
  var SPEED_CYCLE = [2, 4, 8];
  TB.add({ id: 'zoomOut', group: 'view', order: 1, icon: 'zoomOut', tip: 'tb.zoomOut', key: '-', onClick: function () { R.main.zoomStep(-1); } });
  TB.add({ id: 'zoomIn', group: 'view', order: 2, icon: 'zoomIn', tip: 'tb.zoomIn', key: '+', onClick: function () { R.main.zoomStep(1); } });
  TB.add({ id: 'rotCCW', group: 'view', order: 3, icon: 'rotCCW', tip: 'tb.rotCCW', key: 'q', onClick: function () { R.main.rotate(-1); } });
  TB.add({ id: 'rotCW', group: 'view', order: 4, icon: 'rotCW', tip: 'tb.rotCW', key: 'e', onClick: function () { R.main.rotate(1); } });
  TB.add({
    id: 'pause', group: 'speed', order: 1, icon: 'pause', tip: 'tb.pause', key: ' ',
    // the word as well while paused: the toolbar is never covered by a window (the sign under it can be)
    text: function () { return G.sim.speed === 0 ? G.t('hud.paused') : ''; },
    onClick: function () { G.sim.togglePause(); }, active: function () { return G.sim.speed === 0; },
  });
  TB.add({
    id: 'play', group: 'speed', order: 2, icon: 'play', tip: 'tb.play', key: '1',
    onClick: function () { G.sim.setSpeed(1); }, active: function () { return G.sim.speed === 1; },
  });
  TB.add({
    id: 'fast', group: 'speed', order: 3, icon: 'fast', tip: 'tb.fast', key: '2',
    text: function () { return (G.sim.speed > 1 ? G.sim.speed : (G.sim.lastFast || 2)) + '×'; },
    onClick: function () {
      var i = SPEED_CYCLE.indexOf(G.sim.speed);
      var s = i < 0 ? (G.sim.lastFast || 2) : SPEED_CYCLE[(i + 1) % SPEED_CYCLE.length];
      G.sim.lastFast = s;
      G.sim.setSpeed(s);
    },
    active: function () { return G.sim.speed > 1; },
  });
  TB.add({
    id: 'lang', group: 'misc', order: 9, text: function () { return G.i18n.lang === 'zh' ? '中文' : 'EN'; }, icon: 'globe',
    tip: 'tb.lang', onClick: function () { G.i18n.toggle(); },
  });

  G.keys.register({ id: 'zoomIn', key: '+', alt: ['='], group: 'view', label: 'tb.zoomIn', fn: function () { R.main.zoomStep(1); } });
  G.keys.register({ id: 'zoomOut', key: '-', alt: ['_'], group: 'view', label: 'tb.zoomOut', fn: function () { R.main.zoomStep(-1); } });
  G.keys.register({ id: 'rotCCW', key: 'q', group: 'view', label: 'tb.rotCCW', fn: function () { R.main.rotate(-1); } });
  G.keys.register({ id: 'rotCW', key: 'e', group: 'view', label: 'tb.rotCW', fn: function () { R.main.rotate(1); } });
  // (G for the grid and the other view option keys: 86-syswin.ui.js)
  G.keys.register({ id: 'pause', key: ' ', group: 'time', label: 'key.pause', fn: function () { G.sim.togglePause(); } });
  G.keys.register({ id: 'speed1', key: '1', group: 'time', label: 'tb.play', fn: function () { G.sim.setSpeed(1); } });
  G.keys.register({ id: 'speed2', key: '2', group: 'time', label: 'key.speed2', fn: function () { G.sim.setSpeed(2); } });
  G.keys.register({ id: 'speed4', key: '3', group: 'time', label: 'key.speed4', fn: function () { G.sim.setSpeed(4); } });
  G.keys.register({ id: 'speed8', key: '4', group: 'time', label: 'key.speed8', fn: function () { G.sim.setSpeed(8); } });

  // ------------------------------------------------------ starter status items
  SB.add({
    id: 'cash', order: 10, icon: 'coin', tip: 'sb.cash', cls: 'sb-cash',
    text: function () { return G.state ? (G.finance.noMoney() ? G.t('sb.noMoney') : G.fmt.money(G.finance.cash())) : ''; },
  });
  SB.add({ id: 'guests', order: 20, icon: 'guests', tip: 'sb.guests', text: function () { return G.state ? G.fmt.int(G.state.park.guests) : ''; } });
  SB.add({ id: 'rating', order: 30, icon: 'star', tip: 'sb.rating', text: function () { return G.state ? String(Math.round(G.state.park.rating)) : ''; } });
  // The park rating as a bar beside its number (Lift Hill Tycoon's status
  // meter): red below 300, where the park starts to warn about its rating,
  // amber below 600, else green.
  SB.add({
    id: 'ratingMeter', order: 31, tip: function () { return G.state ? G.t('sb.ratingMeter', { n: Math.round(G.state.park.rating) }) : ''; },
    meter: function () {
      if (!G.state) return null;
      var r = G.state.park.rating;
      return { v: r / 999, tone: r < 300 ? 'bad' : r < 600 ? 'warn' : 'good' };
    },
    onClick: function () { if (G.park.openWindow) G.park.openWindow('rating'); },
  });
  var meterCss = document.createElement('style');
  meterCss.textContent = [
    '.sb-item[data-sb="ratingMeter"]{padding-left:2px;margin-left:-8px}',
    '.sb-meter{display:inline-block;position:relative;width:54px;height:9px;border-radius:var(--key-radius);overflow:hidden;background:var(--paper-3);box-shadow:inset 0 0 0 1px var(--meter-edge)}',
    '.sb-meter i{position:absolute;left:0;top:0;bottom:0;border-radius:var(--key-radius);background:var(--ok);box-shadow:var(--swatch-hi);transition:width .4s ease-out}',
    '.sb-meter.sb-meter-warn i{background:var(--warn)}.sb-meter.sb-meter-bad i{background:var(--bad)}',
  ].join('\n');
  document.head.appendChild(meterCss);
  SB.add({ id: 'date', order: 40, icon: 'calendar', tip: 'sb.date', text: function () { return G.state ? G.clock.dateString() : ''; } });
  SB.add({ id: 'weather', order: 50, icon: 'sun', tip: 'sb.weather', text: function () { return G.t('sb.weatherFair'); } });

  G.i18n.add({
    en: {
      'tb.zoomIn': 'Zoom in', 'tb.zoomOut': 'Zoom out', 'tb.rotCW': 'Rotate view clockwise', 'tb.rotCCW': 'Rotate view counter-clockwise',
      'tb.pause': 'Pause', 'tb.play': 'Normal speed', 'tb.fast': 'Fast forward (click to cycle)', 'tb.lang': 'Language: English / 中文',
      'key.speed2': 'Speed 2×', 'key.speed4': 'Speed 4×', 'key.speed8': 'Speed 8×', 'key.pause': 'Pause or resume',
      'tb.resume': 'Resume the game', 'hud.paused': 'Paused',
      'news.tip.locate': 'Click to go there and see more', 'news.tip.history': 'Click for the message history',
      'sb.cash': 'Cash', 'sb.guests': 'Guests in the park', 'sb.rating': 'Park rating', 'sb.date': 'Date', 'sb.weather': 'Weather',
      'sb.noMoney': 'No money', 'sb.weatherFair': 'Fair', 'sb.ratingMeter': 'Park rating: {n} of 999 (click for details)',
    },
    zh: {
      'tb.zoomIn': '放大', 'tb.zoomOut': '缩小', 'tb.rotCW': '顺时针旋转视角', 'tb.rotCCW': '逆时针旋转视角',
      'tb.pause': '暂停', 'tb.play': '正常速度', 'tb.fast': '快进（点击切换倍速）', 'tb.lang': '语言：English / 中文',
      'key.speed2': '2 倍速', 'key.speed4': '4 倍速', 'key.speed8': '8 倍速', 'key.pause': '暂停或继续',
      'tb.resume': '继续游戏', 'hud.paused': '已暂停',
      'news.tip.locate': '点击前往事发地点并查看详情', 'news.tip.history': '点击查看消息记录',
      'sb.cash': '现金', 'sb.guests': '园内游客', 'sb.rating': '乐园评价', 'sb.date': '日期', 'sb.weather': '天气',
      'sb.noMoney': '无资金限制', 'sb.weatherFair': '晴朗', 'sb.ratingMeter': '乐园评价：{n} / 999（点击查看详情）',
    },
  });
})();
