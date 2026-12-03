// 60-research.ui.js -- research window (current project, funding,
// priorities, known / pending lists) and its toolbar button. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, W = G.w, h = UI.h, RS = G.research;

  var ui = { list: 'pending' };
  var CAT_ICON = { gentle: 'smile', thrill: 'ride', coaster: 'coaster', water: 'water', transport: 'path', shop: 'shop', scenery: 'tree' };

  function nameOf(e) { return e && e.def ? G.t(e.def.nameKey) : G.t('research.unknown'); }
  function catName(c) { return G.i18n.has('research.cat.' + c) ? G.t('research.cat.' + c) : c; }
  /** Calendar date `days` from today as {day, month, year}. */
  function dateIn(days) {
    var c = G.state.clock, C = G.C, perYear = C.DAYS_PER_MONTH * C.MONTHS_PER_YEAR;
    var n = (c.year - 1) * perYear + c.month * C.DAYS_PER_MONTH + (c.day - 1) + days;
    return { year: Math.floor(n / perYear) + 1, month: Math.floor(n % perYear / C.DAYS_PER_MONTH), day: n % C.DAYS_PER_MONTH + 1 };
  }

  function buildNow(body) {
    var s = function () { return G.state.research; };
    body.appendChild(W.group('research.current',
      h('div', { style: { fontWeight: '700', minHeight: '18px' } }, UI.bindText(h('span'), function () {
        var c = RS.current();
        if (s().allUnlocked) return G.t('research.allUnlockedNote');
        if (!c) return G.t(RS.waiting() ? 'research.starting' : s().pool.length ? 'research.noneEnabled' : 'research.finished');
        // Revealed as the work goes on: first only that ideas are explored, then the field, then the thing.
        var rv = RS.reveal ? RS.reveal(c) : (c.stage === 0 ? 'category' : 'name');
        if (rv === 'none') return G.t('research.exploringAny');
        return rv === 'category' ? G.t('research.exploring', { category: catName(c.category) }) : nameOf(c);
      })),
      W.row(
        W.bar({ get: function () { var c = RS.current(); return c ? c.progress : 0; }, color: 'var(--teal)', width: 210 }),
        W.spacer(),
        W.label(function () { var c = RS.current(); return c ? G.t('research.stage.' + c.stage) : ''; }, 'soft')),
      W.kv('research.expected', function () {
        var d = RS.eta();
        if (d < 0) return G.t(RS.current() && RS.funding() === 0 ? 'research.unfunded' : 'ui.none');
        return G.fmt.date(dateIn(d));
      }),
      W.kv('research.last', function () { var l = RS.last(); return l ? nameOf(l) : G.t('ui.none'); })));

    body.appendChild(W.group('research.funding',
      W.tabs({
        tabs: [{ id: 0, label: 'research.fund.0' }, { id: 1, label: 'research.fund.1' }, { id: 2, label: 'research.fund.2' }, { id: 3, label: 'research.fund.3' }],
        get: function () { return RS.funding(); }, set: function (v) { UI.toastResult(RS.setFunding({ level: v })); },
      }),
      W.kv('research.cost', function () { return G.t('research.costValue', { amount: G.fmt.money(RS.monthlyCost(), { whole: true }) }); }),
      // what the money buys: how often something new comes, and when the list will be through
      W.kv('research.pace', function () {
        var d = RS.pace();
        return d > 0 ? G.t('research.paceValue', { n: Math.round(d) }) : G.t('ui.none');
      }),
      W.kv('research.allBy', function () {
        var d = RS.etaAll();
        if (d < 0) return G.t(s().pool.length && RS.funding() === 0 ? 'research.unfunded' : 'ui.none');
        var at = dateIn(d);
        return G.fmt.monthYear(at.month, at.year);
      })));

    var counts = {};
    UI.bind(function () {
      var p = RS.pending();
      counts = {};
      for (var i = 0; i < p.length; i++) counts[p[i].category] = (counts[p[i].category] || 0) + 1;
    });
    var grid = h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px 10px' } });
    RS.CATEGORIES.forEach(function (c) {
      grid.appendChild(W.toggle({
        label: function () { return catName(c) + ' (' + (counts[c] || 0) + ')'; },
        get: function () { return RS.priority(c); },
        set: function (v) { RS.setPriority({ category: c, on: v }); },
      }));
    });
    body.appendChild(W.group('research.priorities', grid, h('div.w-note', { text: G.t('research.prioNote') })));
    if (G.state.sandbox) {
      body.appendChild(W.toggle({
        label: 'research.allUnlocked', tip: 'research.allUnlockedTip',
        get: function () { return s().allUnlocked; }, set: function (v) { UI.toastResult(RS.setAllUnlocked({ on: v })); },
      }));
    }
  }

  function buildLists(body) {
    var items = [];
    UI.bind(function () { items = ui.list === 'pending' ? RS.pending() : RS.known(); });
    body.appendChild(W.row(
      W.tabs({
        tabs: [{ id: 'pending', label: 'research.pending' }, { id: 'known', label: 'research.known' }],
        get: function () { return ui.list; }, set: function (v) { ui.list = v; },
      }),
      W.spacer(), W.label(function () { return String(items.length); }, 'soft')));
    body.appendChild(W.list({
      height: 264, rowH: 24, empty: 'research.listEmpty',
      count: function () { return items.length; },
      row: function (i, el) {
        var e = items[i], sig = e.key + G.i18n.lang;
        if (el._sig === sig) return;
        el._sig = sig;
        UI.clear(el);
        // The list toggles the row's own display, so the flex box goes inside.
        el.appendChild(h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px', height: '100%' } },
          h('span', { style: { color: 'var(--teal-dark)', flex: 'none', display: 'inline-flex' } }, G.icons.el(CAT_ICON[e.category] || 'flask', 15)),
          h('span', { text: nameOf(e), style: { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis' } }),
          h('span.w-note', { text: e.kind === 'feature' ? G.t('research.kind.feature') : catName(e.category), style: { flex: 'none' } })));
      },
    }));
    body.appendChild(h('div.w-note', { text: G.t('research.listNote') }));
  }

  var winDef = {
    id: 'research', title: 'research.win.title', icon: 'flask', w: 360,
    tabs: [
      { id: 'now', icon: 'flask', title: 'research.tab.now', build: buildNow },
      { id: 'lists', icon: 'check', title: 'research.tab.lists', build: buildLists },
    ],
  };
  /** Open the research window, optionally on a tab ('now' | 'lists'). */
  RS.openWindow = function (tab) {
    var w = UI.openWindow(winDef);
    if (tab) w.setTab(tab);
    return w;
  };

  /** First candidate key no other shortcut uses yet (other modules load before this file). */
  function freeKey(cands) {
    var used = {};
    G.keys.list().forEach(function (s) { used[String(s.key).toLowerCase()] = 1; });
    for (var i = 0; i < cands.length; i++) if (!used[cands[i]]) return cands[i];
    return undefined;
  }
  var KEY = freeKey(['i', 'y', 'j']);
  UI.toolbar.add({
    id: 'research', group: 'manage', order: 50, icon: 'flask', tip: 'research.win.title', key: KEY,
    onClick: function () { UI.toggleWindow(winDef); },
    active: function () { return !!UI.getWindow('research'); },
  });
  if (KEY) G.keys.register({ id: 'research', key: KEY, label: 'research.win.title', fn: function () { UI.toggleWindow(winDef); } });
  // Build menus list what is available: refresh them when an invention lands.
  G.events.on('researchDone', function () { UI.invalidate(); });
  // research.done (asked for by the sim) is in 92-sound.ui.js.

  G.i18n.add({
    en: {
      'research.win.title': 'Research', 'research.tab.now': 'Current research', 'research.tab.lists': 'Inventions',
      'research.current': 'Current project', 'research.exploring': 'Exploring ideas: {category}', 'research.exploringAny': 'Exploring new ideas',
      'research.stage.0': 'Idea', 'research.stage.1': 'Design', 'research.stage.2': 'Prototype',
      'research.expected': 'Expected', 'research.last': 'Last invention', 'research.unfunded': 'Not funded',
      'research.noneEnabled': 'Nothing left in the chosen fields', 'research.starting': 'A project is chosen at the end of the day', 'research.finished': 'Everything has been invented',
      'research.allUnlockedNote': 'Everything is unlocked',
      'research.funding': 'Funding', 'research.fund.0': 'None', 'research.fund.1': 'Low', 'research.fund.2': 'Normal', 'research.fund.3': 'Maximum',
      'research.cost': 'Cost', 'research.costValue': '{amount} a month',
      'research.pace': 'Something new', 'research.paceValue': 'about every {n} {n:day|days}', 'research.allBy': 'Everything invented by',
      'research.priorities': 'Fields of research', 'research.prioNote': 'The number in brackets is what is still to be invented.',
      'research.allUnlocked': 'Sandbox: everything unlocked', 'research.allUnlockedTip': 'Make every ride, shop and scenery piece available at once',
      'research.pending': 'To invent', 'research.known': 'Invented', 'research.listEmpty': 'Nothing here',
      'research.listNote': 'Lower-tier designs are researched first.',
    },
    zh: {
      'research.win.title': '研发', 'research.tab.now': '当前研发', 'research.tab.lists': '研发成果',
      'research.current': '当前课题', 'research.exploring': '探索创意：{category}', 'research.exploringAny': '正在探索新创意',
      'research.stage.0': '创意', 'research.stage.1': '设计', 'research.stage.2': '样机',
      'research.expected': '预计完成', 'research.last': '最近的研发成果', 'research.unfunded': '未拨款',
      'research.noneEnabled': '所选领域已无可研发内容', 'research.starting': '今天结束时选定研发课题', 'research.finished': '所有内容均已研发完成',
      'research.allUnlockedNote': '全部内容已解锁',
      'research.funding': '研发经费', 'research.fund.0': '无', 'research.fund.1': '低', 'research.fund.2': '正常', 'research.fund.3': '最高',
      'research.cost': '花费', 'research.costValue': '每月 {amount}',
      'research.pace': '新成果', 'research.paceValue': '大约每 {n} 天一项', 'research.allBy': '全部研发完成于',
      'research.priorities': '研发领域', 'research.prioNote': '括号内为该领域尚待研发的数量。',
      'research.allUnlocked': '沙盒：全部解锁', 'research.allUnlockedTip': '立即解锁所有游乐设施、商店和景观',
      'research.pending': '待研发', 'research.known': '已研发', 'research.listEmpty': '这里什么都没有',
      'research.listNote': '低层级的设计会优先研发。',
    },
  });
})();
