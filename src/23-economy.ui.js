// 23-economy.ui.js -- finance window (summary, ledger, graphs), the toolbar
// button and the clickable cash item of the status bar. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, W = G.w, h = UI.h, E = G.economy, F = G.finance;

  var LEDGER_MONTHS = 4;
  var WEEK = 7 * G.C.TICKS_PER_DAY;
  var ui = { graph: 'cash', ledgerOff: 0, earners: 'top' };

  function money(v) { return G.fmt.money(v, { whole: true }); }
  function signed(v) { return G.fmt.money(v, { whole: true, sign: Math.round(v) >= 100 }); }
  function noMoney() { return F.noMoney(); }
  function tone(el, v) {
    var c = v < 0 ? 'var(--bad)' : v > 0 ? 'var(--good)' : '';
    if (el.style.color !== c) el.style.color = c;
  }
  /** A "label ..... value" line whose value is coloured by its sign. */
  function kvSigned(label, get) {
    var el = W.kv(label, function () { return signed(get()); });
    UI.bind(function () { tone(el.lastChild, get()); });
    return el;
  }

  function buildSummary(body) {
    if (noMoney()) { body.appendChild(h('div.w-note', { text: G.t('econ.noMoneyNote') })); return; }
    var cash = W.kv('econ.cash', function () { return money(F.cash()); });
    UI.bind(function () { tone(cash.lastChild, F.cash() < 0 ? -1 : 0); });
    body.appendChild(cash);
    body.appendChild(W.row(
      W.label('econ.loan'), W.spacer(),
      W.spinner({
        get: function () { return E.loan(); },
        set: function (v) { UI.toastResult(E.setLoan({ amount: v })); },
        min: 0, max: E.maxLoan(), step: E.LOAN_STEP, width: 74, format: money,
      })));
    body.appendChild(h('div.w-note', null, UI.bindText(h('span'), function () {
      // interest in cents: a week of a small loan costs less than a dollar
      return G.t('econ.loanTermsValue', { rate: G.fmt.num(E.rate(), 1), max: money(E.maxLoan()), week: G.fmt.money(E.weeklyInterest()) });
    })));
    body.appendChild(W.group('econ.worth',
      W.kv('econ.parkValue', function () { return money(E.parkValue()); }),
      W.kv('econ.companyValue', function () { return money(E.companyValue()); })));
    body.appendChild(W.group('econ.profit',
      kvSigned('econ.lastWeek', function () { return E.lastWeekProfit(); }),
      kvSigned('econ.thisWeek', function () { return E.weekProfit(); }),
      kvSigned('econ.thisMonth', function () { return F.monthTotal(F.current()); })));
    // where last month's figures lead: only shown when the month lost money
    var runway = h('div.w-note.econ-runway');
    UI.bind(function () {
      var o = E.outlook(), s = '';
      if (o && o.net < 0) {
        s = G.t(o.months > 0 ? 'econ.runway' : 'econ.runway.none', { months: o.months, net: money(-o.net) });
        if (o.short) s += (G.i18n.lang === 'zh' ? '' : ' ') + G.t('econ.runway.costs', { costs: money(o.costs), income: money(o.income) });
      }
      if (runway.textContent !== s) { runway.textContent = s; runway.style.display = s ? '' : 'none'; }
      runway.style.color = o && (o.warn || o.months === 0) ? 'var(--bad)' : '';
    });
    body.appendChild(runway);
    var warn = h('div.w-error');
    UI.bind(function () {
      var w = E.debtWeeks(), s = E.isInsolvent() ? G.t('econ.insolvent')
        : w > 0 ? G.t('econ.overdrawn', { weeks: Math.max(0, G.state.economy.bankruptWeeks - w) }) : '';
      if (warn.textContent !== s) { warn.textContent = s; warn.style.display = s ? '' : 'none'; }
    });
    body.appendChild(warn);
    body.appendChild(h('div.w-note', { text: G.t('econ.profitNote') }));
  }

  // Ledger: one row per category, one column per month (newest on the right)
  // and the total of the game year the newest month shown belongs to: "this
  // year" on the first page, the years before as the arrows page back, four
  // months a step, through every month the game keeps.
  function buildLedger(body) {
    if (noMoney()) { body.appendChild(h('div.w-note', { text: G.t('econ.noMoneyNote') })); return; }
    var cols = '1fr' + new Array(LEDGER_MONTHS + 1).join(' 58px') + ' 68px';
    function maxOff() { return Math.max(0, F.months().length - LEDGER_MONTHS); }
    function off() { return Math.min(ui.ledgerOff, maxOff()); }
    function rec(col) {       // col 0 = oldest shown
      var ms = F.months(), i = ms.length - LEDGER_MONTHS + col - off();
      return i >= 0 ? ms[i] : null;
    }
    /** The game year of the newest month shown. */
    function yearShown() { var r = rec(LEDGER_MONTHS - 1); return r ? r.y : G.state.clock.year; }
    /** Sum of get(record) over the kept months of that year. */
    function year(get) {
      var ms = F.months(), y = yearShown(), sum = 0;
      for (var i = 0; i < ms.length; i++) if (ms[i].y === y) sum += get(ms[i]) || 0;
      return sum;
    }
    function cellText(el, v) {
      var s = v === null || v === undefined ? '' : typeof v === 'string' ? v : v === 0 ? '-' : signed(v);
      if (el.textContent !== s) el.textContent = s;
      if (typeof v === 'number') tone(el, v);
    }
    function row(label, get, cls) {
      var el = h('div', { style: { display: 'grid', gridTemplateColumns: cols, gap: '4px', alignItems: 'center', minHeight: '19px' } });
      el.appendChild(typeof label === 'string' ? h('span.ell', { text: label }) : label);
      for (var c = 0; c <= LEDGER_MONTHS; c++) {
        (function (c) {
          var cell = h('span', { style: { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } });
          if (cls === 'head') cell.className = 'w-label soft';
          if (c === LEDGER_MONTHS) { cell.style.borderLeft = '1px solid var(--line)'; cell.style.fontWeight = '700'; cell.setAttribute('data-ledger', cls === 'head' ? 'year-head' : 'year'); }
          UI.bind(function () {
            if (c === LEDGER_MONTHS) { cellText(cell, cls === 'head' ? G.t('econ.ledger.year', { year: yearShown() }) : year(get)); return; }
            var r = rec(c);
            cellText(cell, r ? get(r) : null);
          });
          el.appendChild(cell);
        })(c);
      }
      return el;
    }
    var table = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '1px', fontSize: '12px' } });
    var pager = h('span', { style: { display: 'flex', gap: '3px' } },
      W.iconButton({
        icon: 'left', size: 13, tip: 'econ.ledger.older', disabled: function () { return off() >= maxOff(); },
        onClick: function () { ui.ledgerOff = Math.min(maxOff(), off() + LEDGER_MONTHS); },
      }),
      W.iconButton({
        icon: 'right', size: 13, tip: 'econ.ledger.newer', disabled: function () { return off() <= 0; },
        // back onto whole pages, so that the last step lands on the present
        onClick: function () { ui.ledgerOff = Math.max(0, Math.floor((off() - 1) / LEDGER_MONTHS) * LEDGER_MONTHS); },
      }));
    pager.className = 'econ-pager';
    table.appendChild(row(pager, function (r) { return G.t('econ.ledgerHead', { month: G.t('month.short.' + r.m), year: r.y }); }, 'head'));
    function section(kind) {
      F.categoryOrder.forEach(function (id) {
        var cat = F.categories[id];
        if ((cat.kind === 'income') !== (kind === 'income')) return;
        table.appendChild(row(G.t(cat.key), function (r) { return r.v[id] || 0; }));
      });
    }
    section('income');
    table.appendChild(h('div', { style: { borderTop: '1px solid var(--line)', margin: '2px 0' } }));
    section('expense');
    table.appendChild(h('div', { style: { borderTop: '2px solid var(--line)', margin: '2px 0' } }));
    var total = row(G.t('econ.monthTotal'), function (r) { return F.monthTotal(r); });
    total.style.fontWeight = '700';
    table.appendChild(total);
    body.appendChild(table);
    body.appendChild(h('div.w-note', null, UI.bindText(h('span'), function () {
      var ms = F.months(), y = yearShown(), n = 0, kept = ms.length;
      for (var i = 0; i < ms.length; i++) if (ms[i].y === y) n++;
      return G.t(y === G.state.clock.year ? 'econ.ledger.noteNow' : 'econ.ledger.notePast', { year: y, n: n, kept: kept });
    })));
  }

  // What earns and what costs: every ride and shop by its recent profit, as
  // a monthly rate so that it compares with the ledger. The first view is
  // the five best and the five worst, the second the whole ranking; a click
  // on a line goes to the ride and opens its window.
  var TOP = 5;
  function buildEarners(body) {
    var R = G.rides, rows = [];
    if (!R || !R.list || !R.stats) { body.appendChild(h('div.w-note', { text: G.t('econ.e.empty') })); return; }
    UI.bind(function () {
      rows = R.list().map(function (r) {
        var st = R.stats(r);
        return {
          id: r.id, name: G.tv(R.nameOf(r)), shop: R.isAttraction ? !R.isAttraction(r) : false,
          income: st.incomePerMonth, costs: st.costPerMonth, profit: st.profitPerMonth,
        };
      }).sort(function (a, b) { return b.profit - a.profit || a.id - b.id; });
    });
    function open(r) {
      var ride = r && R.get(r.id), p = ride && G.news.locate({ focus: { kind: 'ride', id: r.id } });
      if (p) UI.goTo(p.x, p.y, p.z);
      if (ride && R.ui && R.ui.open) R.ui.open(r.id);
    }
    function tipOf(r) { return G.t('econ.e.tip', { name: r.name, income: money(r.income), costs: money(r.costs) }); }
    /** Fill a row element for entry r at rank n (1-based). */
    function fill(el, r, n) {
      var sig = r.id + '|' + r.name + '|' + Math.round(r.profit) + '|' + Math.round(r.income) + '|' + n + '|' + G.fmt.money(0);
      if (el._sig === sig) return;
      el._sig = sig;
      UI.clear(el);
      var v = h('span', { text: signed(r.profit), style: { flex: 'none', fontWeight: '700', fontVariantNumeric: 'tabular-nums' } });
      tone(v, Math.round(r.profit));
      el.appendChild(h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', height: '100%' } },
        h('span', { text: n + '.', style: { flex: 'none', width: '22px', color: 'var(--ink-soft)', textAlign: 'right' } }),
        h('span', { style: { flex: 'none', display: 'inline-flex', color: 'var(--teal-dark)' } }, G.icons.el(r.shop ? 'shop' : 'ride', 14)),
        h('span.ell', { text: r.name, style: { flex: '1' } }), v));
      el._tip = function () { return tipOf(r); };
    }
    body.appendChild(W.row(
      W.tabs({
        tabs: [{ id: 'top', label: 'econ.e.top' }, { id: 'all', label: 'econ.e.all' }],
        get: function () { return ui.earners; }, set: function (v) { ui.earners = v; },
      }),
      W.spacer(),
      W.label(function () {
        var sum = 0;
        for (var i = 0; i < rows.length; i++) sum += rows[i].profit;
        return rows.length ? G.t('econ.e.total', { amount: signed(sum) }) : '';
      }, 'soft')));

    // ---- the five best and the five worst (a park of fewer than ten shares them out: no line twice)
    var topBox = h('div', { attrs: { 'data-earners': 'top' }, style: { display: 'flex', flexDirection: 'column', gap: '8px' } });
    function group(title, which) {
      var list = h('div.econ-rank', { attrs: { 'data-rank': which } }), els = [];
      for (var i = 0; i < TOP; i++) {
        (function (i) {
          var el = h('button.econ-rank-row', { on: { click: function () { G.sfx('ui.click'); open(el._row); UI.refresh(); } } });
          els.push(el);
          list.appendChild(el);
        })(i);
      }
      var empty = h('div.w-note', { text: G.t('econ.e.none') });
      list.appendChild(empty);
      UI.bind(function () {
        var n = rows.length, best = Math.min(TOP, Math.ceil(n / 2)), worst = Math.min(TOP, n - best), count = which === 'best' ? best : worst;
        for (var i = 0; i < TOP; i++) {
          var el = els[i], show = i < count;
          if ((el.style.display === 'none') === show) el.style.display = show ? '' : 'none';
          if (!show) continue;
          var at = which === 'best' ? i : n - 1 - i;
          el._row = rows[at];
          fill(el, rows[at], at + 1);
        }
        var none = count === 0 ? '' : 'none';
        if (empty.style.display !== none) empty.style.display = none;
      });
      return W.group(title, list);
    }
    topBox.appendChild(group('econ.e.best', 'best'));
    topBox.appendChild(group('econ.e.worst', 'worst'));
    body.appendChild(topBox);

    // ---- the whole ranking
    var allBox = h('div', { attrs: { 'data-earners': 'all' } }, W.list({
      height: 318, rowH: 26, empty: 'econ.e.empty',
      count: function () { return rows.length; },
      row: function (i, el) { fill(el, rows[i], i + 1); },
      onClick: function (i) { open(rows[i]); },
    }));
    body.appendChild(allBox);
    UI.bind(function () {
      var top = ui.earners !== 'all';
      if ((topBox.style.display === 'none') === top) topBox.style.display = top ? 'flex' : 'none';
      if ((allBox.style.display === 'none') !== top) allBox.style.display = top ? 'none' : '';
    });
    body.appendChild(h('div.w-note', { text: G.t('econ.e.note') }));
  }

  function buildGraphs(body) {
    body.appendChild(W.tabs({
      tabs: [{ id: 'cash', label: 'econ.g.cash' }, { id: 'value', label: 'econ.g.value' }, { id: 'profit', label: 'econ.g.profit' }],
      get: function () { return ui.graph; }, set: function (v) { ui.graph = v; },
    }));
    body.appendChild(W.chart({
      w: 416, h: 190, zeroLine: true, minStep: 100,
      // one sample per week; cash and value also show today as the last point
      time: function () { return { every: WEEK, live: ui.graph !== 'profit' }; },
      format: function (v) {
        var a = Math.abs(v) / 100;
        return a >= 1000000 ? (v < 0 ? '-' : '') + G.fmt.currency(G.fmt.num(a / 1000000, a >= 10000000 ? 1 : 2) + 'M') : money(v);
      },
      series: function () {
        var hi = E.history();
        if (ui.graph === 'cash') {
          return [{ color: 0, label: 'econ.cash', data: hi.cash.concat([F.cash()]) },
            { color: 4, label: 'econ.g.debt', data: hi.cash.map(function () { return -E.loan(); }).concat([-E.loan()]) }];
        }
        if (ui.graph === 'value') {
          return [{ color: 1, label: 'econ.parkValue', data: hi.park.concat([E.parkValue()]) },
            { color: 2, label: 'econ.companyValue', data: hi.company.concat([E.companyValue()]) }];
        }
        return [{ color: 3, label: 'econ.g.profit', data: hi.profit.slice(1) }];
      },
    }));
    body.appendChild(h('div.w-note', { text: G.t('econ.g.note') }));
  }

  var winDef = {
    id: 'finance', title: 'econ.win.title', icon: 'bank', w: 440,
    tabs: [
      { id: 'summary', icon: 'coin', title: 'econ.tab.summary', build: buildSummary },
      { id: 'ledger', icon: 'calendar', title: 'econ.tab.ledger', build: buildLedger },
      { id: 'graphs', icon: 'chart', title: 'econ.tab.graphs', build: buildGraphs },
      { id: 'earners', icon: 'ride', title: 'econ.tab.earners', build: buildEarners },
    ],
  };
  /** Open the finance window, optionally on a tab ('summary' | 'ledger' | 'graphs' | 'earners'). */
  E.openWindow = function (tab) {
    var w = UI.openWindow(winDef);
    if (tab) w.setTab(tab);
    return w;
  };

  UI.toolbar.add({
    id: 'finance', group: 'manage', order: 20, icon: 'bank', tip: 'econ.win.title', key: 'f',
    onClick: function () { UI.toggleWindow(winDef); },
    active: function () { return !!UI.getWindow('finance'); },
  });
  G.keys.register({ id: 'finance', key: 'f', label: 'econ.win.title', fn: function () { UI.toggleWindow(winDef); } });
  G.events.on('gameLoaded', function () { ui.ledgerOff = 0; });
  var css = document.createElement('style');
  css.textContent = [
    '.econ-pager .w-ibtn{width:20px;height:18px;border-radius:var(--swatch-radius)}',
    '.econ-rank{display:flex;flex-direction:column;gap:2px}',
    '.econ-rank-row{display:block;width:100%;height:25px;padding:0 6px;border:0;border-radius:var(--row-radius);background:var(--soft-row-bg);font:inherit;color:inherit;text-align:left;cursor:pointer}',
    '.econ-rank-row:hover{background:var(--hover-bg)}',
  ].join('\n');
  document.head.appendChild(css);

  // The cash item of the status bar opens the window and turns red when overdrawn.
  UI.status.add({
    id: 'cash', order: 10, icon: 'coin', tip: 'econ.cashTip', cls: 'sb-cash',
    text: function () { return G.state ? (F.noMoney() ? G.t('sb.noMoney') : G.fmt.money(F.cash())) : ''; },
    tone: function () { return G.state && !F.noMoney() && F.cash() < 0 ? 'bad' : ''; },
    onClick: function () { E.openWindow(); },
  });

  G.i18n.add({
    en: {
      'econ.win.title': 'Finances', 'econ.tab.summary': 'Summary', 'econ.tab.ledger': 'Monthly ledger', 'econ.tab.graphs': 'Graphs',
      'econ.cashTip': 'Cash (click for finances)',
      'econ.cash': 'Cash', 'econ.loan': 'Loan',
      'econ.loanTermsValue': 'Interest {rate}% a year, {week} a week at the moment. The bank lends up to {max}.',
      'econ.worth': 'Worth', 'econ.parkValue': 'Park value', 'econ.companyValue': 'Company value',
      'econ.profit': 'Operating profit', 'econ.lastWeek': 'Last week', 'econ.thisWeek': 'This week so far',
      'econ.thisMonth': 'This month, everything',
      'econ.runway': 'Last month lost {net}: at this rate the cash lasts {months} {months:month|months}.',
      'econ.runway.none': 'Last month lost {net}, and there is no cash left.',
      'econ.runway.costs': 'Running costs and wages were {costs}, income {income}.',
      'econ.profitNote': 'Operating profit leaves out construction, landscaping and land. Company value is park value plus cash minus the loan.',
      'econ.noMoneyNote': 'This park is run without money.',
      'econ.overdrawn': 'Overdrawn: {weeks} {weeks:week|weeks} until the bank steps in.', 'econ.insolvent': 'The bank has declared the park insolvent.',
      'econ.monthTotal': 'Month total', 'econ.ledgerHead': '{month} Y{year}',
      'econ.ledger.year': 'Year {year}', 'econ.ledger.older': 'Four months back', 'econ.ledger.newer': 'Four months on',
      'econ.ledger.noteNow': 'The last column is this year so far (Year {year}, {n} {n:month|months}). The arrows page back through the {kept} {kept:month|months} on record.',
      'econ.ledger.notePast': 'The last column is the whole of Year {year} ({n} {n:month|months} on record). The arrows page through the {kept} {kept:month|months} on record.',
      'econ.tab.earners': 'Best and worst earners', 'econ.e.total': 'All together {amount} a month',
      'econ.e.top': 'Best and worst', 'econ.e.all': 'All', 'econ.e.best': 'The five best', 'econ.e.worst': 'The five worst',
      'econ.e.none': 'Nothing to rank yet',
      'econ.e.empty': 'No rides or shops yet', 'econ.e.tip': '{name}: income {income}, running costs {costs} a month\nClick to go there',
      'econ.e.note': 'Profit a month at the recent rate, rides and shops together. Click a line to go to it and open its window.',
      'econ.g.cash': 'Cash', 'econ.g.value': 'Value', 'econ.g.profit': 'Weekly profit', 'econ.g.debt': 'Loan (owed)',
      'econ.g.note': 'One point per week. Point at the graph to read a week.',
    },
    zh: {
      'econ.win.title': '财务', 'econ.tab.summary': '概览', 'econ.tab.ledger': '月度账目', 'econ.tab.graphs': '图表',
      'econ.cashTip': '现金（点击查看财务）',
      'econ.cash': '现金', 'econ.loan': '贷款',
      'econ.loanTermsValue': '年利率 {rate}%，目前每周利息 {week}。银行最多可贷 {max}。',
      'econ.worth': '资产', 'econ.parkValue': '乐园价值', 'econ.companyValue': '公司价值',
      'econ.profit': '经营利润', 'econ.lastWeek': '上周', 'econ.thisWeek': '本周至今',
      'econ.thisMonth': '本月全部收支',
      'econ.runway': '上个月亏损 {net}：照这样下去，现金只够维持 {months} 个月。',
      'econ.runway.none': '上个月亏损 {net}，现金已经用完。',
      'econ.runway.costs': '运营成本和工资共 {costs}，收入 {income}。',
      'econ.profitNote': '经营利润不含建造、地形与景观、购地的支出。公司价值 = 乐园价值 + 现金 − 贷款。',
      'econ.noMoneyNote': '本乐园不使用资金。',
      'econ.overdrawn': '账户透支：{weeks} 周后银行将介入。', 'econ.insolvent': '银行已宣布乐园破产。',
      'econ.monthTotal': '当月合计', 'econ.ledgerHead': '第{year}年{month}',
      'econ.ledger.year': '第{year}年', 'econ.ledger.older': '往前四个月', 'econ.ledger.newer': '往后四个月',
      'econ.ledger.noteNow': '最后一列是今年至今的合计（第{year}年，共 {n} 个月）。用箭头可以翻看有记录的全部 {kept} 个月。',
      'econ.ledger.notePast': '最后一列是第{year}年全年的合计（有记录的 {n} 个月）。用箭头可以翻看有记录的全部 {kept} 个月。',
      'econ.tab.earners': '盈利最多与最少', 'econ.e.total': '合计每月 {amount}',
      'econ.e.top': '最多与最少', 'econ.e.all': '全部', 'econ.e.best': '盈利最多的五个', 'econ.e.worst': '盈利最少的五个',
      'econ.e.none': '还没有可排名的内容',
      'econ.e.empty': '还没有设施或商店', 'econ.e.tip': '{name}：每月收入 {income}，运营成本 {costs}\n点击前往',
      'econ.e.note': '按近期水平折算的每月利润，设施与商店一起排名。点击某一行可前往并打开它的窗口。',
      'econ.g.cash': '现金', 'econ.g.value': '价值', 'econ.g.profit': '每周利润', 'econ.g.debt': '贷款（负债）',
      'econ.g.note': '每周一个数据点。把指针移到图表上可查看某一周的数值。',
    },
  });
})();
