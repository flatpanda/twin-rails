// 62-marketing.ui.js -- marketing window (running campaigns, start a new
// one) and its toolbar button. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, W = G.w, h = UI.h, MK = G.marketing;

  var ui = { type: 'adPark', weeks: 2, ride: null, item: null };
  var ICON = { parkFree: 'ticket', parkHalf: 'ticket', rideFree: 'ride', foodFree: 'food', adPark: 'megaphone', adRide: 'megaphone' };

  function money(v) { return G.fmt.money(v, { whole: true }); }
  function rideOptions() {
    var R = G.rides, list = R && typeof R.list === 'function' ? R.list() : [], out = [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (R.isAttraction && !R.isAttraction(r)) continue;
      out.push({ value: r.id, label: (function (r) { return function () { return G.tv(R.nameOf ? R.nameOf(r) : String(r.id)); }; })(r) });
    }
    return out;
  }
  function itemOptions() {
    var S = G.shops, list = S && typeof S.items === 'function' ? S.items() : [], out = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].kind !== 'food' && list[i].kind !== 'drink') continue;
      out.push({ value: list[i].id, label: list[i].nameKey });
    }
    return out;
  }
  function targetKind(type) { return MK.TYPES[type].target || null; }
  function targetOf(type) { var k = targetKind(type); return k === 'ride' ? ui.ride : k === 'item' ? ui.item : null; }
  /** Display name of a campaign target (ride or shop item), '' when it has none. */
  function targetName(c) {
    var k = targetKind(c.type);
    if (k === 'ride') {
      var r = G.rides && G.rides.get ? G.rides.get(c.target) : null;
      return r ? G.tv(G.rides.nameOf(r)) : G.t('mkt.gone');
    }
    if (k === 'item') {
      var it = G.shops && G.shops.item ? G.shops.item(c.target) : null;
      return it ? G.t(it.nameKey) : String(c.target);
    }
    return '';
  }
  function args() { return { type: ui.type, weeks: ui.weeks, target: targetOf(ui.type) }; }

  function build(body) {
    // a scenario without advertising says so first (the Start button answers with the same words)
    if (G.scenarios && G.scenarios.rule && G.scenarios.rule('noMarketing')) body.appendChild(h('div.w-note', { attrs: { 'data-rule': 'noMarketing' }, text: G.t('scn.rule.noMarketing'), style: { color: 'var(--rule-ink)', fontWeight: '600' } }));
    // ---- running campaigns
    var box = h('div.w-col', { style: { gap: '4px' } }), sig = null;
    UI.bind(function () {
      var list = MK.active(), s = G.i18n.lang + list.map(function (c) { return c.type + ':' + c.target + ':' + MK.daysLeft(c) + ':' + targetName(c); }).join('|');
      if (s === sig) return;
      sig = s;
      UI.clear(box);
      if (!list.length) { box.appendChild(h('div.w-note', { text: G.t('mkt.noneRunning') })); return; }
      list.forEach(function (c) {
        var t = targetName(c);
        box.appendChild(h('div.w-row', { style: { flexWrap: 'nowrap' } },
          h('span', { style: { color: 'var(--teal-dark)', flex: 'none', display: 'inline-flex' } }, G.icons.el(ICON[c.type] || 'megaphone', 16)),
          h('span', { text: G.t('mkt.type.' + c.type) + (t ? ': ' + t : ''), style: { flex: '1', fontWeight: '600' } }),
          h('span.w-note', { text: G.t('mkt.daysLeft', { n: MK.daysLeft(c) }), style: { flex: 'none' } })));
      });
    });
    body.appendChild(W.group('mkt.running', box,
      W.kv('mkt.boost', function () { return '+' + Math.round((MK.demandBoost() - 1) * 100) + '%'; })));

    // ---- new campaign
    var rideRow = W.row(W.label('mkt.ride'), W.spacer(), W.dropdown({
      width: 190, options: rideOptions,
      get: function () { return ui.ride; }, set: function (v) { ui.ride = v; },
    }));
    var itemRow = W.row(W.label('mkt.item'), W.spacer(), W.dropdown({
      width: 190, options: itemOptions,
      get: function () { return ui.item; }, set: function (v) { ui.item = v; },
    }));
    var err = h('div.w-error');
    UI.bind(function () {
      // Keep the chosen targets valid as rides come and go.
      var ro = rideOptions(), io = itemOptions(), k = targetKind(ui.type);
      if (!ro.some(function (o) { return o.value === ui.ride; })) ui.ride = ro.length ? ro[0].value : null;
      if (!io.some(function (o) { return o.value === ui.item; })) ui.item = io.length ? io[0].value : null;
      rideRow.style.display = k === 'ride' ? '' : 'none';
      itemRow.style.display = k === 'item' ? '' : 'none';
      var r = MK.start(args(), { test: true }), s = r.ok ? '' : G.tErr(r);
      if (err.textContent !== s) { err.textContent = s; err.style.display = s ? '' : 'none'; }
    });
    body.appendChild(W.group('mkt.new',
      W.row(W.label('mkt.kind'), W.spacer(), W.dropdown({
        width: 190,
        options: MK.ORDER.map(function (t) { return { value: t, label: 'mkt.type.' + t }; }),
        get: function () { return ui.type; }, set: function (v) { ui.type = v; },
      })),
      h('div.w-note', null, UI.bindText(h('span'), function () { return G.t('mkt.desc.' + ui.type); })),
      rideRow, itemRow,
      W.row(W.label('mkt.weeks'), W.spacer(), W.spinner({
        min: 1, max: MK.MAX_WEEKS, width: 30, get: function () { return ui.weeks; }, set: function (v) { ui.weeks = v; },
      })),
      W.kv('mkt.cost', function () { return G.t('mkt.costValue', { total: money(MK.weeklyCost(ui.type) * ui.weeks), week: money(MK.weeklyCost(ui.type)) }); }),
      err,
      W.row(W.spacer(), W.button({
        label: 'mkt.start', icon: 'megaphone', primary: true,
        disabled: function () { return !MK.start(args(), { test: true }).ok; },
        onClick: function () {
          var r = UI.toastResult(MK.start(args()));
          if (r.ok) UI.toast('mkt.started', { kind: 'good', params: { name: { key: 'mkt.type.' + ui.type } } });
        },
      }))));
  }

  var winDef = { id: 'marketing', title: 'mkt.win.title', icon: 'megaphone', w: 360, build: build };
  /** Open the marketing window. */
  MK.openWindow = function () { return UI.openWindow(winDef); };

  /** First candidate key no other shortcut uses yet (other modules load before this file). */
  function freeKey(cands) {
    var used = {};
    G.keys.list().forEach(function (s) { used[String(s.key).toLowerCase()] = 1; });
    for (var i = 0; i < cands.length; i++) if (!used[cands[i]]) return cands[i];
    return undefined;
  }
  var KEY = freeKey(['m', 'n', 'u']);
  UI.toolbar.add({
    id: 'marketing', group: 'manage', order: 60, icon: 'megaphone', tip: 'mkt.win.title', key: KEY,
    onClick: function () { UI.toggleWindow(winDef); },
    active: function () { return !!UI.getWindow('marketing'); },
  });
  if (KEY) G.keys.register({ id: 'marketing', key: KEY, label: 'mkt.win.title', fn: function () { UI.toggleWindow(winDef); } });

  G.i18n.add({
    en: {
      'mkt.win.title': 'Marketing', 'mkt.running': 'Running campaigns', 'mkt.noneRunning': 'No campaign is running.',
      'mkt.daysLeft': '{n} {n:day|days} left', 'mkt.boost': 'Extra visitors drawn', 'mkt.gone': '(removed)',
      'mkt.new': 'New campaign', 'mkt.kind': 'Campaign', 'mkt.ride': 'Ride', 'mkt.item': 'Food or drink', 'mkt.weeks': 'Weeks',
      'mkt.cost': 'Cost', 'mkt.costValue': '{total} ({week} a week)', 'mkt.start': 'Start campaign', 'mkt.started': 'Campaign started: {name}',
      'mkt.desc.parkFree': 'Some visitors arrive with a voucher and enter without paying. Draws a crowd; they still spend inside.',
      'mkt.desc.parkHalf': 'Many visitors arrive with a voucher for half-price entry.',
      'mkt.desc.rideFree': 'Visitors arrive with a voucher for one free go on the chosen ride.',
      'mkt.desc.foodFree': 'Visitors arrive with a voucher for one free helping of the chosen food or drink.',
      'mkt.desc.adPark': 'Posters and radio spots for the whole park. The strongest pull, and the dearest.',
      'mkt.desc.adRide': 'Adverts built around one ride. Brings visitors who head straight for it.',
    },
    zh: {
      'mkt.win.title': '市场营销', 'mkt.running': '进行中的活动', 'mkt.noneRunning': '当前没有进行中的活动。',
      'mkt.daysLeft': '剩余 {n} 天', 'mkt.boost': '额外吸引的游客', 'mkt.gone': '（已拆除）',
      'mkt.new': '新活动', 'mkt.kind': '活动类型', 'mkt.ride': '游乐设施', 'mkt.item': '餐饮', 'mkt.weeks': '周数',
      'mkt.cost': '费用', 'mkt.costValue': '{total}（每周 {week}）', 'mkt.start': '开始活动', 'mkt.started': '活动已开始：{name}',
      'mkt.desc.parkFree': '部分游客持券免费入园。能吸引大量人流，他们在园内仍会消费。',
      'mkt.desc.parkHalf': '许多游客持半价入园券前来。',
      'mkt.desc.rideFree': '游客持券可免费体验一次所选设施。',
      'mkt.desc.foodFree': '游客持券可免费领取一份所选餐饮。',
      'mkt.desc.adPark': '为整个乐园投放海报和电台广告。效果最强，也最贵。',
      'mkt.desc.adRide': '围绕某个设施投放广告，吸引专程而来的游客。',
    },
  });
})();
