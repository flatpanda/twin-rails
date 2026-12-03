// 23-economy.js -- economy on top of the finance core (G.economy): bank loan
// with weekly interest, park value and company value, weekly operating
// profit, insolvency warnings, and weekly history samples for the graphs.
// State lives in G.state.economy; G.state.finance is left as the engine
// defines it. SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, F = G.finance;

  var STEP = 100000;          // loan step: $1,000
  var HIST_MAX = 120;         // weekly samples kept (about 2.3 years)
  var YEAR_DAYS = G.C.DAYS_PER_MONTH * G.C.MONTHS_PER_YEAR;
  // Money spent on building is an investment, not an operating loss.
  var CAPITAL = { construction: 1, landscaping: 1, land: 1 };

  // state.economy = {
  //   loan: cents, maxLoan: cents, rateBp: annual interest in basis points,
  //   weekAcc: operating profit of the running week, lastWeek: of the last full week,
  //   debtWeeks: consecutive weeks ended with negative cash, bankruptWeeks: limit,
  //   insolvent: bool,
  //   hist: { cash: [], park: [], company: [], profit: [] }   weekly samples, oldest first
  // }
  var valueProviders = {};    // name -> fn() -> cents
  var cache = { tick: -1, state: null, parts: null, total: 0 };

  function st() { return G.state.economy; }

  // Best-effort value of the things other modules own, used until they
  // register a provider with E.provideValue.
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
  // A ride or stall is an asset once it is in service: somebody has used it,
  // and its worth is phased in over its first week. Rides nobody has ridden
  // (no huts, never opened) and rides bought on the last day of a scenario to
  // be sold again the next morning do not make a park valuable.
  var PHASE_IN = 7 * G.C.TICKS_PER_DAY;
  function assetValue(R, r) {
    var v = typeof R.valueOf === 'function' ? num(R.valueOf(r)) : num(r.value !== undefined ? r.value : r.buildCost);
    if (typeof R.stats !== 'function' || typeof r.built !== 'number') return v;      // a rides module without these records
    if (!(num(R.stats(r).customers) > 0)) return 0;
    var age = G.state.clock.tick - r.built;
    return age >= PHASE_IN ? v : v * Math.max(0, age) / PHASE_IN;
  }
  function ridesValue() {
    var R = G.rides, total = 0;
    if (!R) return 0;
    var list = typeof R.list === 'function' ? R.list() : null;
    if (!list || !list.length) return 0;
    for (var i = 0; i < list.length; i++) total += assetValue(R, list[i]);
    return Math.round(total / 100) * 100;
  }
  function sceneryValue() {
    var S = G.scenery;
    if (S && typeof S.parkValue === 'function') return num(S.parkValue());
    if (S && typeof S.totalValue === 'function') return num(S.totalValue());
    return 0;
  }

  function computeParts() {
    var parts = {}, k;
    for (k in valueProviders) {
      try { parts[k] = Math.round(num(valueProviders[k]())); } catch (e) { G.reportError(e, 'economy.value.' + k); parts[k] = 0; }
    }
    if (parts.rides === undefined) parts.rides = Math.round(ridesValue());
    if (parts.scenery === undefined) parts.scenery = Math.round(sceneryValue());
    return parts;
  }
  function refreshCache(force) {
    var tick = G.state.clock.tick;
    if (!force && cache.state === G.state && cache.tick >= 0 && tick - cache.tick < G.C.TICKS_PER_DAY) return;
    var parts = computeParts(), total = 0;
    for (var k in parts) total += parts[k];
    cache.tick = tick; cache.state = G.state; cache.parts = parts; cache.total = total;
  }

  var E = G.economy = {
    LOAN_STEP: STEP,
    /** Outstanding loan in cents. */
    loan: function () { return st().loan; },
    /** Scenario-set loan ceiling in cents. */
    maxLoan: function () { return st().maxLoan; },
    /** Annual interest rate in percent (e.g. 6.5). */
    rate: function () { return st().rateBp / 100; },
    /** Interest in cents charged each week for a loan of `loan` cents (default: the current loan). */
    weeklyInterest: function (loan) {
      var e = st();
      if (loan === undefined) loan = e.loan;
      return Math.round(loan * e.rateBp * 7 / (10000 * YEAR_DAYS));
    },
    /** Scenario / cheat access: change the loan terms. o = {maxLoan, rate (percent), loan}. */
    setTerms: function (o) {
      var e = st();
      if (o.maxLoan !== undefined) e.maxLoan = Math.max(0, Math.round(o.maxLoan));
      if (o.rate !== undefined) e.rateBp = Math.max(0, Math.round(o.rate * 100));
      if (o.loan !== undefined) e.loan = Math.max(0, Math.round(o.loan));
      G.events.emit('loanChanged', e.loan);
    },
    /**
     * Register a contribution to the park value: fn() -> cents (the resale
     * worth of what the module owns). Names 'rides' and 'scenery' replace the
     * built-in guesses; any other name adds to the total.
     */
    provideValue: function (name, fn) { valueProviders[name] = fn; cache.tick = -1; },
    /** Park value by provider name, in cents (cached for one game day). */
    valueParts: function () { refreshCache(false); return cache.parts; },
    /**
     * Park value in cents: the scenery plus every ride and stall that has had
     * a customer (E.assetValue), plus what other modules provide.
     */
    parkValue: function () { refreshCache(false); return cache.total; },
    /** What one ride or stall adds to the park value now, in cents (0 until it has had a customer; phased in over its first week). */
    assetValue: function (ride) { return G.rides ? Math.round(assetValue(G.rides, ride)) : 0; },
    /** Company value: park value plus cash minus the loan. */
    companyValue: function () { return E.parkValue() + F.cash() - st().loan; },
    /**
     * What the shops and stalls made in a ledger month: their sales less the cost of the stock
     * sold, in cents (running costs are booked with the rides' and are not split off). `rec` is
     * a ledger record; default: the last complete month (0 before the first month has ended).
     */
    shopProfit: function (rec) {
      if (!rec) { var ms = F.months(); rec = ms.length > 1 ? ms[ms.length - 2] : null; }
      return rec ? (rec.v.shops || 0) + (rec.v.stock || 0) : 0;
    },
    /** Operating profit (no construction, landscaping, land) of the last complete week. */
    lastWeekProfit: function () { return st().lastWeek; },
    /** Operating profit of the running week so far. */
    weekProfit: function () { return st().weekAcc; },
    /** Weekly samples {cash, park, company, profit}: arrays of cents, oldest first. */
    history: function () { return st().hist; },
    /** Consecutive weeks that ended with negative cash. */
    debtWeeks: function () { return st().debtWeeks; },
    /** True once the park has been overdrawn for `bankruptWeeks` weeks in a row. */
    isInsolvent: function () { return !!st().insolvent; },
  };

  /**
   * Where the money is heading, from the last complete month of the ledger:
   * {y, m, income, costs, net, short, months} in cents. `costs` are running
   * costs plus wages, `short` says they were more than the month's income,
   * `net` is everything but capital spending, and `months` is how long the
   * cash lasts at that rate (null when the month made money, 0 when there is
   * no cash left). `warn`: short, and the cash runs out within WARN_MONTHS at
   * that rate: only then do the advisor chip and the monthly message speak (a
   * new park with its starting capital, or a rich one, is short for a hundred
   * months and more without being in any trouble). Null without money (a
   * sandbox park that plays without it) or before the first month has ended.
   */
  var WARN_MONTHS = 12;
  E.WARN_MONTHS = WARN_MONTHS;
  E.outlook = function () {
    var ms = F.months();
    if (F.noMoney() || ms.length < 2) return null;
    var rec = ms[ms.length - 2], income = 0, net = 0, k;
    for (k in rec.v) {
      if (F.categories[k] && F.categories[k].kind === 'income') income += rec.v[k];
      if (!CAPITAL[k]) net += rec.v[k];
    }
    var costs = -((rec.v.running || 0) + (rec.v.wages || 0)), cash = F.cash();
    var months = net < 0 ? (cash > 0 ? Math.floor(cash / -net) : 0) : null;
    return {
      y: rec.y, m: rec.m, income: income, costs: costs, net: net, short: costs > income,
      months: months, warn: costs > income && months !== null && months <= WARN_MONTHS,
    };
  };


  E.borrow = G.defineAction('econ.borrow', {
    category: 'misc',
    check: function (a) {
      var e = st(), amt = Math.round(a.amount === undefined ? STEP : a.amount);
      if (F.noMoney()) return G.fail('econ.err.noMoney');
      if (!(amt > 0)) return G.fail('err.badValue');
      if (e.loan + amt > e.maxLoan) return G.fail('econ.err.loanLimit', { max: G.fmt.money(e.maxLoan, { whole: true }) });
      return G.ok(0, { amount: amt });
    },
    apply: function (a, r) {
      var e = st();
      e.loan += r.amount;
      F.setCash(F.cash() + r.amount);
      G.events.emit('loanChanged', e.loan);
    },
  });
  /** Pay back `amount` cents of the loan (default: one step, at most the loan). */
  E.repay = G.defineAction('econ.repay', {
    category: 'misc',
    check: function (a) {
      var e = st(), amt = Math.round(a.amount === undefined ? Math.min(STEP, e.loan) : a.amount);
      if (F.noMoney()) return G.fail('econ.err.noMoney');
      if (e.loan <= 0) return G.fail('econ.err.noLoan');
      if (!(amt > 0) || amt > e.loan) return G.fail('err.badValue');
      if (F.cash() < amt) return G.fail('econ.err.repayCash');
      return G.ok(0, { amount: amt });
    },
    apply: function (a, r) {
      var e = st();
      e.loan -= r.amount;
      F.setCash(F.cash() - r.amount);
      G.events.emit('loanChanged', e.loan);
    },
  });
  /** Borrow or repay so that the loan becomes `amount` cents. */
  E.setLoan = function (a, opts) {
    if (typeof a.amount !== 'number' || !(a.amount >= 0)) return G.fail('err.badValue');   // null would read as "repay it all"
    var d = Math.round(a.amount) - st().loan;
    if (d === 0) return G.ok(0);
    return d > 0 ? E.borrow({ amount: d }, opts) : E.repay({ amount: -d }, opts);
  };

  // Operating profit: every ledger posting that is not capital spending.
  G.events.on('money', function (signed, category) {
    if (!category || !signed || !G.state || !G.state.economy) return;
    if (!CAPITAL[category]) G.state.economy.weekAcc += signed;
  });
  G.events.on('action', function () { cache.tick = -1; });

  function push(arr, v) {
    arr.push(v);
    if (arr.length > HIST_MAX) arr.splice(0, arr.length - HIST_MAX);
  }
  function sample() {
    var e = st(), h = e.hist;
    refreshCache(true);
    push(h.cash, F.cash());
    push(h.park, cache.total);
    push(h.company, cache.total + F.cash() - e.loan);
    push(h.profit, e.lastWeek);
  }

  G.registerModule({
    name: 'economy',
    init: function (state, sc) {
      sc = sc || {};
      var noMoney = !!(state.finance && state.finance.noMoney);
      state.economy = {
        loan: noMoney ? 0 : Math.max(0, Math.round(sc.loan || 0)),
        maxLoan: noMoney ? 0 : Math.max(0, Math.round(sc.maxLoan !== undefined ? sc.maxLoan : 3000000)),
        rateBp: Math.max(0, Math.round((sc.interestRate !== undefined ? sc.interestRate : 6) * 100)),
        weekAcc: 0, lastWeek: 0,
        debtWeeks: 0, bankruptWeeks: sc.bankruptWeeks > 0 ? sc.bankruptWeeks | 0 : 12, insolvent: false,
        hist: { cash: [], park: [], company: [], profit: [] },
      };
      if (state.economy.maxLoan < state.economy.loan) state.economy.maxLoan = state.economy.loan;
    },
    load: function (state) {
      if (!state.economy) this.init(state, null);
      cache.tick = -1;
    },
    setup: function () { sample(); },
    // A month that cost more to run than it took, in a park whose cash would
    // not last the year at that rate: say so, with the figures (not after the
    // opening month, which is spent building).
    monthly: function () {
      var o = E.outlook();
      if (!o || !o.warn || F.months().length < 3) return;
      var money = function (c) { return G.fmt.money(c, { whole: true }); };
      G.news.post({
        kind: 'bad', key: o.months === null ? 'econ.news.costs' : 'econ.news.costsMonths',
        params: { costs: money(o.costs), income: money(o.income), months: o.months },
      });
    },
    weekly: function () {
      var e = st();
      if (F.noMoney()) { sample(); return; }
      var interest = E.weeklyInterest();
      if (interest > 0) F.spend(interest, 'interest');
      e.lastWeek = e.weekAcc;
      e.weekAcc = 0;
      sample();
      // Insolvency: weeks in a row that end overdrawn.
      if (F.cash() < 0) {
        e.debtWeeks++;
        var left = e.bankruptWeeks - e.debtWeeks;
        if (left <= 0) {
          if (!e.insolvent) {
            e.insolvent = true;
            G.news.post({ kind: 'bad', key: 'econ.news.insolvent' });
            G.events.emit('insolvent', { weeks: e.debtWeeks });
          }
        } else if (e.debtWeeks === 1) {
          G.news.post({ kind: 'bad', key: 'econ.news.overdrawn', params: { weeks: left } });
        } else if (left <= 2 || e.debtWeeks % 4 === 0) {
          G.news.post({ kind: 'bad', key: 'econ.news.warning', params: { weeks: left } });
        }
      } else {
        if (e.debtWeeks > 1) G.news.post({ kind: 'good', key: 'econ.news.recovered' });
        e.debtWeeks = 0;
        e.insolvent = false;
      }
    },
  });

  G.i18n.add({
    en: {
      'econ.err.noMoney': 'This park does not use money',
      'econ.err.loanLimit': 'The bank will not lend more than {max}',
      'econ.err.noLoan': 'There is no loan to repay',
      'econ.err.repayCash': 'Not enough cash to repay that much',
      'econ.news.overdrawn': 'The park account is overdrawn. Get back into the black within {weeks} {weeks:week|weeks} or the bank will step in.',
      'econ.news.warning': 'Still overdrawn: {weeks} {weeks:week|weeks} left before the bank declares the park insolvent.',
      'econ.news.insolvent': 'The bank has declared the park insolvent.',
      'econ.news.recovered': 'The park account is back in the black.',
      'econ.news.costs': 'Last month the rides and the staff cost {costs} and the park took {income}.',
      'econ.news.costsMonths': 'Last month the rides and the staff cost {costs} and the park took {income}. At this rate the cash lasts {months} {months:month|months}.',
    },
    zh: {
      'econ.err.noMoney': '本乐园不使用资金',
      'econ.err.loanLimit': '银行最多只肯借出 {max}',
      'econ.err.noLoan': '没有需要偿还的贷款',
      'econ.err.repayCash': '现金不足，无法偿还这么多',
      'econ.news.overdrawn': '乐园账户已透支。请在 {weeks} 周内让账户转正，否则银行将介入。',
      'econ.news.warning': '账户仍在透支：距离银行宣布乐园破产还有 {weeks} 周。',
      'econ.news.insolvent': '银行已宣布乐园破产。',
      'econ.news.recovered': '乐园账户已经转正。',
      'econ.news.costs': '上个月设施和员工共花费 {costs}，而乐园收入只有 {income}。',
      'econ.news.costsMonths': '上个月设施和员工共花费 {costs}，而乐园收入只有 {income}。照这样下去，现金只够维持 {months} 个月。',
    },
  });
})();
