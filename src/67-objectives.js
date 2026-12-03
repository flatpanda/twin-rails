// 67-objectives.js -- scenario objective engine (G.objectives): objective
// types with parameters, deadlines, lose conditions, result and score.
// The result is state (saved with the game); winning or losing never ends
// the game by itself: the UI shows a dialog and the player may play on.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, C = G.C, K = G.clock;

  // state.objectives = {
  //   def: null | { type, ...params, deadline: months elapsed | 0,
  //                 lose: { insolvency: bool, rating: null | { below, months, grace } } },
  //   status: 'none' | 'ongoing' | 'won' | 'lost',
  //   reason: null | 'goal' | 'deadline' | 'insolvent' | 'rating',
  //   at: null | { day, month, year },     date of the result
  //   score: int,                          0 unless won
  //   streak: days, lowDays: days,         running counters
  //   loan0: cents,                        loan at the start (repay progress)
  //   reminded: months left at the last deadline reminder (0 = none yet)
  //   hap: [percent]                       daily samples of the guests' happiness, thirty kept (`satisfaction`)
  //   m0: months elapsed when the objective was set (the profit types count months from there)
  //   stats: null | { guests, rating, parkValue, companyValue, cash, loan, months, admissions }
  // }
  function st() { return G.state.objectives; }
  function money(c) { return G.fmt.money(c, { whole: true }); }
  function guests() { return G.state.park.guests | 0; }
  /**
   * Guests in the park, averaged over the last thirty days (the daily samples of G.park.history;
   * fewer while the park is younger, today's count before the first). A `guests` objective is judged
   * on this: one good or bad day (a storm on the last evening, a crowd that happens to arrive) does
   * not decide a scenario of three years.
   */
  function guestsAvg() { return ofLate('guests', guests()); }
  /**
   * The park rating averaged over the same thirty days: the rating a `guests` objective is judged
   * on. (The rating of a small park swings by sixty points from day to day, one ride out of order
   * among six costs 42, so the rating of the deadline day alone made a lottery of a first scenario.)
   */
  function ratingAvg() { return ofLate('rating', rating()); }
  function ofLate(what, now) {
    var h = G.park.history ? G.park.history() : null, l = h && h[what], n = l ? Math.min(GUEST_DAYS, l.length) : 0, sum = 0;
    if (!n) return now;
    for (var i = l.length - n; i < l.length; i++) sum += l[i];
    return Math.round(sum / n);
  }
  var GUEST_DAYS = 30;
  function rating() { return Math.round(G.state.park.rating); }
  function parkValue() { return G.economy ? G.economy.parkValue() : 0; }
  function companyValue() { return G.economy ? G.economy.companyValue() : G.finance.cash(); }
  function loan() { return G.economy ? G.economy.loan() : 0; }

  /** Ride ticket income (cents) of the last completed calendar month. */
  function lastMonthRides() {
    var c = G.state.clock, m = c.month - 1, y = c.year, ms = G.finance.months();
    if (m < 0) { m = 11; y--; }
    for (var i = ms.length - 1; i >= 0 && i >= ms.length - 3; i--) {
      if (ms[i].y === y && ms[i].m === m) return Math.max(0, ms[i].v.rides || 0);
    }
    return 0;
  }
  /**
   * Running roller coasters with at least the given excitement: tested, open
   * (a breakdown does not close a ride), with both huts, and ridden by at
   * least one guest. With `distinct` only one per ride type counts.
   */
  function coasterCount(minEx, distinct) {
    if (!G.rides) return 0;
    var R = G.rides, l = R.list(), n = 0, seen = {};
    for (var i = 0; i < l.length; i++) {
      var r = l[i], t = R.type(r.type);
      if (!t || t.category !== 'coaster' || !r.tested || !r.ratings) continue;
      if (r.status !== 'open' || !r.entrance || !r.exit || !(R.stats(r).customers > 0)) continue;
      // Judged in fair weather (ride.mods.fair): rain takes up to a third off
      // an open-air ride's excitement for the hour, and the count must not
      // come and go with it.
      var ex = r.mods && r.mods.fair !== undefined ? r.mods.fair : r.ratings.excitement;
      if (ex < minEx || (distinct && seen[r.type])) continue;
      seen[r.type] = 1;
      n++;
    }
    return n;
  }
  /**
   * How happy the guests in the park are, in percent, averaged over the last thirty days (the
   * objective's own daily samples; today's figure before the first). An empty park has no happy guests.
   */
  function happinessNow() {
    var a = G.guests && G.guests.stats ? G.guests.stats() : null;
    return a && a.n > 0 && a.hap >= 0 ? Math.round(a.hap * 100) : 0;
  }
  function happinessAvg(s) {
    var l = s && s.hap, n = l ? l.length : 0, sum = 0;
    if (!n) return happinessNow();
    for (var i = 0; i < n; i++) sum += l[i];
    return Math.round(sum / n);
  }
  // Operating profit of a ledger month: everything but what was built or bought (as G.economy.outlook).
  function opNet(rec) {
    var n = 0, v = rec.v;
    for (var k in v) if (k !== 'construction' && k !== 'landscaping' && k !== 'land') n += v[k];
    return n;
  }
  function monthOf(rec) { return (rec.y - 1) * C.MONTHS_PER_YEAR + rec.m - C.START_MONTH; }
  /** Complete calendar months in a row, up to the last one, that each made at least `x` (months of this objective only). */
  function profitRun(x, s) {
    var ms = G.finance.months(), run = 0, m0 = (s && s.m0) || 0;
    for (var i = ms.length - 2; i >= 0 && monthOf(ms[i]) >= m0; i--) { if (opNet(ms[i]) >= x) run++; else break; }
    return run;
  }
  /** Operating profit since the objective began, the running month included. */
  function profitSince(s) {
    var ms = G.finance.months(), sum = 0, m0 = (s && s.m0) || 0;
    for (var i = ms.length - 1; i >= 0 && monthOf(ms[i]) >= m0; i--) sum += opNet(ms[i]);
    return sum;
  }
  function goal(key, params, cur, target, lowerIsBetter) {
    var done = lowerIsBetter ? cur <= target : cur >= target;
    var p = lowerIsBetter ? (done ? 1 : 0) : (target > 0 ? cur / target : 1);
    return { key: key, params: params, cur: cur, target: target, done: done, progress: Math.max(0, Math.min(1, p)) };
  }

  // An objective type:
  //   mode   'deadline': judged once, when the deadline arrives (needs one)
  //          'early':    won on the first day every goal is met; a deadline,
  //                      when given, loses the game
  //   goals(def, state) -> [goal]      live, pure
  //   summary(def) -> {key, params}    one line, usable without a game
  var TYPES = {
    guests: {
      mode: 'deadline',
      goals: function (d) {
        var avg = guestsAvg(), ra = ratingAvg();
        return [goal('obj.goal.guests', { n: d.guests, cur: avg, days: GUEST_DAYS }, avg, d.guests),
          goal('obj.goal.ratingAvg', { n: d.rating, cur: ra, days: GUEST_DAYS }, ra, d.rating)];
      },
      summary: function (d) { return { key: 'obj.sum.guests', params: { n: d.guests, rating: d.rating } }; },
    },
    parkValue: {
      mode: 'deadline',
      goals: function (d) {
        return [goal('obj.goal.value', { n: money(d.value), cur: money(parkValue()) }, parkValue(), d.value)];
      },
      summary: function (d) { return { key: 'obj.sum.value', params: { n: money(d.value) } }; },
    },
    repay: {
      mode: 'early',
      goals: function (d, s) {
        var l = loan(), g = goal('obj.goal.loan', { cur: money(l) }, l, 0, true);
        if (!g.done && s && s.loan0 > 0) g.progress = Math.max(0, Math.min(1, 1 - l / s.loan0));
        return [g, goal('obj.goal.value', { n: money(d.value), cur: money(parkValue()) }, parkValue(), d.value)];
      },
      summary: function (d) { return { key: 'obj.sum.repay', params: { n: money(d.value) } }; },
    },
    coasters: {
      mode: 'early',
      goals: function (d) {
        var n = coasterCount(d.excitement, d.distinct);
        return [goal(d.distinct ? 'obj.goal.coastersD' : 'obj.goal.coasters', { n: d.count, ex: G.fmt.num(d.excitement, 1), cur: n }, n, d.count)];
      },
      summary: function (d) { return { key: d.distinct ? 'obj.sum.coastersD' : 'obj.sum.coasters', params: { n: d.count, ex: G.fmt.num(d.excitement, 1) } }; },
    },
    rideIncome: {
      mode: 'early',
      goals: function (d) {
        var v = lastMonthRides();
        return [goal('obj.goal.rideIncome', { n: money(d.income), cur: money(v) }, v, d.income)];
      },
      summary: function (d) { return { key: 'obj.sum.rideIncome', params: { n: money(d.income) } }; },
    },
    streak: {
      mode: 'early',
      // One good day: rating and guest count both at or above the floor.
      daily: function (d, s) {
        if (rating() >= d.rating && guests() >= d.guests) s.streak++; else s.streak = 0;
      },
      goals: function (d, s) {
        var need = d.months * C.DAYS_PER_MONTH, cur = s ? s.streak : 0;
        var g = goal('obj.goal.streak', { n: d.months, cur: Math.floor(cur / C.DAYS_PER_MONTH), days: cur % C.DAYS_PER_MONTH }, cur, need);
        var a = goal('obj.goal.ratingNow', { n: d.rating, cur: rating() }, rating(), d.rating);
        var b = goal('obj.goal.guestsNow', { n: d.guests, cur: guests() }, guests(), d.guests);
        a.live = b.live = true;      // shown, but only the streak decides
        return [g, a, b];
      },
      summary: function (d) { return { key: 'obj.sum.streak', params: { n: d.months, rating: d.rating, guests: d.guests } }; },
    },
    // The business figures of the management scenarios (68-scenarios.manage.js).
    // satisfaction: { happiness (percent), guests, by }: judged at the deadline on the thirty-day
    // averages of the guests' happiness and of their number (an empty park is not a happy one).
    satisfaction: {
      mode: 'deadline',
      daily: function (d, s) {
        if (!s.hap) s.hap = [];
        s.hap.push(happinessNow());
        if (s.hap.length > GUEST_DAYS) s.hap.splice(0, s.hap.length - GUEST_DAYS);
      },
      goals: function (d, s) {
        var h = happinessAvg(s), avg = guestsAvg();
        return [goal('obj.goal.happiness', { n: d.happiness, cur: h, days: GUEST_DAYS }, h, d.happiness),
          goal('obj.goal.guests', { n: d.guests, cur: avg, days: GUEST_DAYS }, avg, d.guests)];
      },
      summary: function (d) { return { key: 'obj.sum.satisfaction', params: { n: d.happiness, guests: d.guests } }; },
    },
    // profit: { profit (cents), months, by? }: won at the end of the first calendar month that is
    // the `months`-th in a row with an operating profit of at least `profit`.
    profit: {
      mode: 'early',
      goals: function (d, s) {
        var run = profitRun(d.profit, s), ms = G.finance.months(), now = ms.length ? opNet(ms[ms.length - 1]) : 0;
        var g = goal('obj.goal.profitRun', { n: d.months, x: money(d.profit), cur: run }, run, d.months);
        var a = goal('obj.goal.profitMonth', { n: money(d.profit), cur: money(now) }, now, d.profit);
        a.live = true;               // shown, but only whole months decide
        return [g, a];
      },
      summary: function (d) { return { key: 'obj.sum.profit', params: { n: money(d.profit), months: d.months } }; },
    },
    // profitTotal: { profit (cents), by }: the operating profit of the whole period, judged at the deadline.
    profitTotal: {
      mode: 'deadline',
      goals: function (d, s) {
        var v = profitSince(s);
        return [goal('obj.goal.profitTotal', { n: money(d.profit), cur: money(v) }, v, d.profit)];
      },
      summary: function (d) { return { key: 'obj.sum.profitTotal', params: { n: money(d.profit) } }; },
    },
  };

  // goals: { goals: {metric: target, ...}, by }: any combination of the park's business figures,
  // all judged at the end of the deadline month (guests, rating and happiness on their thirty-day
  // averages, as the other types; operating profit on the mean of the last three complete calendar
  // months, ride income and shop profit on the last one). `loan`
  // is a ceiling (0 = repaid), every other figure a floor. Ported from Lift Hill Tycoon's goal
  // metrics (e-goals-metrics, docs/fusion-ports.md).
  TYPES.goals = {
    mode: 'deadline',
    daily: function (d, s) {
      if (!d.goals || d.goals.happiness === undefined) return;
      if (!s.hap) s.hap = [];
      s.hap.push(happinessNow());
      if (s.hap.length > GUEST_DAYS) s.hap.splice(0, s.hap.length - GUEST_DAYS);
    },
    goals: function (d, s) {
      var out = [], g = d.goals || {};
      for (var i = 0; i < METRIC_ORDER.length; i++) {
        var id = METRIC_ORDER[i];
        if (g[id] === undefined) continue;
        var m = METRICS[id], cur = m.value(s), money = m.money;
        // (a loan ceiling of 0 reads as repaying the loan, not as "a loan of no more than $0")
        out.push(goal('obj.goal.m.' + id + (m.ceiling && !g[id] ? '0' : ''), { n: money ? moneyOf(g[id]) : g[id], cur: money ? moneyOf(cur) : cur, days: GUEST_DAYS, months: PROFIT_MONTHS }, cur, g[id], !!m.ceiling));
      }
      return out;
    },
    summary: function (d) {
      var g = d.goals || {}, n = 0;
      for (var k in g) if (METRICS[k]) n++;
      return { key: 'obj.sum.goals', params: { n: n } };
    },
  };
  function moneyOf(c) { return money(c); }
  /**
   * Open attractions that guests have ridden (as coasterCount): a ride nobody
   * has ridden is refunded in full, so counting it would let a goal be met by
   * building on the last day and selling back after the verdict.
   */
  function openRides() {
    if (!G.rides) return 0;
    var R = G.rides, l = R.list(), n = 0;
    for (var i = 0; i < l.length; i++) {
      if (R.isAttraction(l[i]) && R.statusOf(l[i]) === 'open' && R.stats(l[i]).customers > 0) n++;
    }
    return n;
  }
  // A goal of operating profit reads the mean of the last PROFIT_MONTHS complete calendar months, as
  // guests, rating and happiness read thirty-day means. One month's result carries the lumpy costs
  // whole (a refurbishment in `running`, a four-week campaign in `marketing`): in Gullwing Promenade
  // the same park swung by $2,600 between neighbouring months and lost on a month of -$683 between
  // two of +$2,222 and +$1,193 (docs/fusion-ports.md s5-bal-five). Ride income and shop profit
  // carry no such costs and stay on the last month.
  var PROFIT_MONTHS = 3;
  function profitAvg() {
    var ms = G.finance.months(), n = 0, sum = 0;
    for (var i = ms.length - 2; i >= 0 && n < PROFIT_MONTHS; i--, n++) sum += opNet(ms[i]);
    return n ? Math.round(sum / n) : 0;
  }
  // The figures a `goals` objective can ask for: value(objective state); money: shown as money;
  // ceiling: the goal is to stay at or below the target.
  var METRICS = {
    guests: { value: function () { return guestsAvg(); } },
    happiness: { value: function (s) { return happinessAvg(s); } },
    rating: { value: function () { return ratingAvg(); } },
    monthlyProfit: { money: true, value: function () { return profitAvg(); } },
    rideIncome: { money: true, value: function () { return lastMonthRides(); } },
    shopProfit: { money: true, value: function () { return G.economy && G.economy.shopProfit ? G.economy.shopProfit() : 0; } },
    parkValue: { money: true, value: function () { return parkValue(); } },
    companyValue: { money: true, value: function () { return companyValue(); } },
    cash: { money: true, value: function () { return G.finance.cash(); } },
    loan: { money: true, ceiling: true, value: function () { return loan(); } },
    openRides: { value: function () { return openRides(); } },
  };
  var METRIC_ORDER = ['guests', 'happiness', 'rating', 'monthlyProfit', 'rideIncome', 'shopProfit', 'parkValue', 'companyValue', 'cash', 'loan', 'openRides'];

  /** by: {year, month (0..11)} = "by the end of that month" -> months elapsed since the start. */
  function deadlineOf(by) {
    if (!by) return 0;
    if (typeof by === 'number') return Math.max(0, by | 0);
    return Math.max(1, (by.year - 1) * C.MONTHS_PER_YEAR + by.month + 1 - C.START_MONTH);
  }
  /** Last month of play {month, year} of a deadline given in months elapsed. */
  function deadlineDate(dl) {
    var n = dl - 1 + C.START_MONTH;
    return { month: ((n % 12) + 12) % 12, year: Math.floor(n / 12) + 1 };
  }
  function normalise(o) {
    if (!o || !o.type || !TYPES[o.type]) return null;
    var d = G.util.clone(o), lose = d.lose || {};
    d.deadline = deadlineOf(d.by !== undefined ? d.by : d.deadline);
    delete d.by;
    if (TYPES[d.type].mode === 'deadline' && !d.deadline) return null;
    if (d.type === 'goals') {
      // only the figures this build knows, with a number for a target; at least one
      var gs = {}, any = false;
      for (var k in d.goals || {}) if (METRICS[k] && typeof d.goals[k] === 'number' && isFinite(d.goals[k])) { gs[k] = d.goals[k]; any = true; }
      if (!any) return null;
      d.goals = gs;
    }
    d.lose = {
      insolvency: lose.insolvency !== false,
      rating: lose.rating && lose.rating.below > 0 ? {
        below: lose.rating.below | 0, months: Math.max(1, lose.rating.months | 0 || 3),
        grace: lose.rating.grace === undefined ? 6 : Math.max(0, lose.rating.grace | 0),
      } : null,
    };
    return d;
  }
  function blank() {
    return { def: null, status: 'none', reason: null, at: null, score: 0, streak: 0, lowDays: 0, loan0: 0, reminded: 0, stats: null };
  }

  function snapshot() {
    var ps = G.park.stats ? G.park.stats() : null;
    return {
      guests: guests(), rating: rating(), parkValue: parkValue(), companyValue: companyValue(),
      cash: G.finance.cash(), loan: loan(), months: K.monthsElapsed(),
      admissions: ps ? ps.admissions : 0, rides: G.rides ? G.rides.list().length : 0,
    };
  }
  function scoreNow(s) {
    var v = Math.round(Math.max(0, companyValue()) / 10000) + rating() + 2 * guests();
    var d = s.def;
    if (d && d.deadline && TYPES[d.type].mode === 'early') v += 100 * Math.max(0, d.deadline - K.monthsElapsed());
    return v;
  }
  function finish(status, reason) {
    var s = st(), c = G.state.clock;
    if (s.status !== 'ongoing') return;
    s.status = status;
    s.reason = reason;
    s.at = { day: c.day, month: c.month, year: c.year };
    s.stats = snapshot();
    s.score = status === 'won' ? scoreNow(s) : 0;
    G.news.post(status === 'won' ? { kind: 'award', key: 'obj.news.won' } : { kind: 'bad', key: 'obj.news.lost.' + reason });
    G.sfx(status === 'won' ? 'obj.won' : 'obj.lost');
    var info = { status: status, reason: reason, score: s.score, scenarioId: G.state.scenarioId };
    // Listeners may pause, save a profile or replace the game: end of tick.
    G.sim.defer(function () { G.events.emit('objectiveDone', info); });
  }
  function allMet(s) {
    var gs = TYPES[s.def.type].goals(s.def, s);
    for (var i = 0; i < gs.length; i++) if (!gs[i].done && !gs[i].live) return false;
    return true;
  }
  function monthsLeft(s) { return s.def && s.def.deadline ? s.def.deadline - K.monthsElapsed() : -1; }

  /** Daily evaluation: counters, lose conditions, early wins, the deadline. */
  /**
   * Win or lose now if the objective says so. A deadline passes on the first day of a month, and the
   * day hooks run before the month hooks: the verdict then waits for the month hook (monthEnd), after
   * the ledger has closed the deadline month, so the month figures judged are those of that month.
   */
  function evaluate(monthEnd) {
    var s = st();
    if (!s || s.status !== 'ongoing' || !s.def) return s ? s.status : 'none';
    var d = s.def, type = TYPES[d.type];
    if (d.lose.insolvency && G.economy && G.economy.isInsolvent()) { finish('lost', 'insolvent'); return s.status; }
    if (type.mode === 'early' && allMet(s)) { finish('won', 'goal'); return s.status; }
    if (d.deadline && K.monthsElapsed() >= d.deadline && (monthEnd === true || G.state.clock.day !== 1)) {
      if (type.mode === 'deadline' && allMet(s)) finish('won', 'goal');
      else finish('lost', 'deadline');
    }
    return s.status;
  }

  var O = G.objectives = {
    TYPES: TYPES,
    /** Add an objective type: {mode, goals(def, state), summary(def), daily?(def, state)}. */
    registerType: function (id, def) { TYPES[id] = def; },
    state: function () { return st(); },
    def: function () { return st().def; },
    /** Guests in the park, averaged over the last thirty days: what a `guests` objective is judged on. */
    guestsAvg: guestsAvg,
    /** The park rating averaged over the same thirty days: the rating a `guests` objective is judged on. */
    ratingAvg: ratingAvg,
    /** The guests' happiness in percent over the last thirty days (a `satisfaction` objective), and today's. */
    happinessAvg: function () { return happinessAvg(st()); },
    happinessNow: happinessNow,
    /** Months in a row with an operating profit of at least `cents`, and the operating profit since the objective began. */
    profitRun: function (cents) { return profitRun(cents, st()); },
    profitSince: function () { return profitSince(st()); },
    /** 'none' | 'ongoing' | 'won' | 'lost' */
    status: function () { return st() ? st().status : 'none'; },
    /** Live goals of the running objective: [{key, params, cur, target, done, progress}] */
    goals: function () {
      var s = st();
      return s && s.def ? TYPES[s.def.type].goals(s.def, s) : [];
    },
    /** Months until the deadline is judged; -1 without a deadline. */
    monthsLeft: function () { return monthsLeft(st()); },
    deadlineOf: deadlineOf,
    deadlineDate: deadlineDate,
    /**
     * One-line description of an objective definition (scenario cards). Works
     * without a game; money is formatted now, so render it at once.
     * @returns {{key, params} | null}
     */
    summary: function (def) {
      if (!def || !TYPES[def.type]) return { key: 'obj.sum.none' };
      var d = normalise(def) || def, s = TYPES[def.type].summary(d);
      if (!d.deadline) return s;
      var dd = deadlineDate(d.deadline);
      return { key: 'obj.sum.by', params: { what: s, month: { key: 'month.' + dd.month }, year: dd.year } };
    },
    /**
     * The targets of a `goals` definition, one reference per figure, without today's value (the
     * scenario picker, before a game runs); [] for any other type, whose summary names its target.
     */
    targetLines: function (def) {
      var d = normalise(def), out = [];
      if (!d || d.type !== 'goals' || !d.goals) return out;
      for (var i = 0; i < METRIC_ORDER.length; i++) {
        var id = METRIC_ORDER[i], m = METRICS[id], v = d.goals[id];
        if (v === undefined) continue;
        out.push({ key: 'obj.goal.t.' + id + (m.ceiling && !v ? '0' : ''), params: { n: m.money ? moneyOf(v) : v, days: GUEST_DAYS, months: PROFIT_MONTHS } });
      }
      return out;
    },
    /** Lose conditions of a definition as references (cards, briefing). */
    loseLines: function (def) {
      var d = normalise(def), out = [];
      if (!d) return out;
      if (d.lose.insolvency) out.push({ key: 'obj.lose.insolvency' });
      if (d.lose.rating) out.push({ key: 'obj.lose.rating', params: { n: d.lose.rating.below, months: d.lose.rating.months } });
      return out;
    },
    /** The figures a `goals` objective can ask for, in the order its rows are shown. */
    METRICS: METRIC_ORDER,
    /** Today's value of one of those figures (the thirty-day averages for guests, rating, happiness). */
    metric: function (id) { return METRICS[id] ? METRICS[id].value(st()) : undefined; },
    /** Install an objective in the running game (scenario start, scripts, tests). */
    set: function (def) {
      var s = G.state.objectives = blank();
      s.def = normalise(def);
      if (s.def) { s.status = 'ongoing'; s.loan0 = loan(); s.m0 = Math.max(0, K.monthsElapsed()); }
      return s;
    },
    /** Evaluate now (the daily hook does this). @returns status */
    check: evaluate,
    /** End the objective by hand (cheats, tests). */
    finish: function (status, reason) { finish(status === 'won' ? 'won' : 'lost', reason || 'goal'); },
    /**
     * The provider for the park window's objective tab (G.park.setObjective):
     * null in a game without an objective.
     */
    progress: function () {
      var s = st();
      if (!s || !s.def) return null;
      var d = s.def, type = TYPES[d.type], lines = [], gs = type.goals(d, s), i;
      for (i = 0; i < gs.length; i++) lines.push({ key: gs[i].key, params: gs[i].params, done: gs[i].done, progress: gs[i].progress });
      if (s.status === 'ongoing') {
        if (d.lose.rating) {
          var left = d.lose.rating.months * C.DAYS_PER_MONTH - s.lowDays;
          lines.push({ key: s.lowDays ? 'obj.lose.ratingNow' : 'obj.lose.rating', params: { n: d.lose.rating.below, months: d.lose.rating.months, days: left }, done: !s.lowDays });
        }
        if (d.lose.insolvency) lines.push({ key: 'obj.lose.insolvency', done: !(G.economy && G.economy.debtWeeks && G.economy.debtWeeks() > 0) });
      }
      var out = { status: s.status === 'ongoing' ? 'active' : s.status, title: O.summary(d), lines: lines };
      if (s.status !== 'ongoing' && s.at) {
        out.deadline = { key: s.status === 'won' ? 'obj.result.won' : 'obj.result.lost.' + s.reason, params: { date: G.fmt.date(s.at), score: s.score } };
      } else if (d.deadline) {
        var dd = deadlineDate(d.deadline);
        out.deadline = { key: 'obj.deadline', params: { month: { key: 'month.' + dd.month }, year: dd.year, n: Math.max(0, monthsLeft(s)) } };
      } else out.deadline = { key: 'obj.noDeadline' };
      return out;
    },
  };

  G.registerModule({
    name: 'objectives',
    init: function (state, scenario) {
      state.objectives = blank();
      var def = normalise(scenario && scenario.objective);
      if (def && !state.sandbox) { state.objectives.def = def; state.objectives.status = 'ongoing'; }
    },
    load: function (state) {
      if (!state.objectives) state.objectives = blank();
    },
    // The loan is only known once the economy module's state exists.
    setup: function (state) { state.objectives.loan0 = loan(); },
    daily: function () {
      var s = st();
      if (!s || s.status !== 'ongoing') return;
      var d = s.def, type = TYPES[d.type];
      if (type.daily) type.daily(d, s);
      if (d.lose.rating) {
        var lr = d.lose.rating, limit = lr.months * C.DAYS_PER_MONTH;
        // A new park starts with a low rating: the floor only counts after the grace months.
        if (rating() < lr.below && K.monthsElapsed() >= lr.grace) {
          s.lowDays++;
          if (s.lowDays >= limit) { finish('lost', 'rating'); return; }
          if (s.lowDays === 1 || s.lowDays % 15 === 0) {
            G.news.post({ kind: 'bad', key: 'obj.news.ratingLow', params: { n: lr.below, days: limit - s.lowDays } });
          }
        } else s.lowDays = 0;
      }
      evaluate();
    },
    monthly: function () {
      var s = st();
      if (!s || s.status !== 'ongoing' || !s.def.deadline) return;
      if (K.monthsElapsed() >= s.def.deadline) { evaluate(true); return; }
      var left = monthsLeft(s);
      if ((left === 12 || left === 6 || left === 3 || left === 1) && s.reminded !== left) {
        s.reminded = left;
        G.news.post({ kind: left <= 3 ? 'bad' : 'info', key: left === 1 ? 'obj.news.lastMonth' : 'obj.news.deadline', params: { n: left } });
      }
    },
  });

  // An insolvency declared by the bank loses the game the same day.
  G.events.on('insolvent', function () {
    var s = G.state && st();
    if (s && s.status === 'ongoing' && s.def.lose.insolvency) finish('lost', 'insolvent');
  });
  if (G.park && G.park.setObjective) G.park.setObjective(O.progress);

  G.i18n.add({
    en: {
      'obj.sum.none': 'No objective: build whatever you like',
      'obj.sum.by': '{what} by the end of {month}, Year {year}',
      'obj.sum.guests': 'Have {n} guests in the park and a park rating of {rating}, both on average over the last month',
      'obj.sum.value': 'Reach a park value of {n}',
      'obj.sum.repay': 'Repay the whole loan and reach a park value of {n}',
      'obj.sum.coasters': 'Run {n} roller {n:coaster|coasters}{n: with|, each with} an excitement rating of {ex} or more',
      'obj.sum.coastersD': 'Run {n} roller coasters of different types, each with an excitement rating of {ex} or more',
      'obj.goal.coastersD': '{n} open roller coasters of different types that guests have ridden, with excitement {ex} or more (now {cur})',
      'obj.sum.rideIncome': 'Earn {n} from ride tickets in one month',
      'obj.sum.streak': 'Keep the park rating at {rating} or more with {guests} guests for {n} {n:month|months} in a row',
      'obj.sum.satisfaction': 'Have guests who are {n}% happy on average over the last month, with {guests} of them in the park',
      'obj.sum.profit': 'Make an operating profit of {n} or more in each of {months} months in a row',
      'obj.sum.profitTotal': 'Make an operating profit of {n} in total',
      'obj.goal.happiness': 'Guest happiness of {n}% or more, averaged over the last {days} days (now {cur}%)',
      'obj.sum.goals': 'Meet {n} park {n:target|targets} at once',
      'obj.goal.t.guests': 'At least {n} guests in the park, averaged over {days} days',
      'obj.goal.t.happiness': 'Guest happiness of {n}% or more, averaged over {days} days',
      'obj.goal.t.rating': 'Park rating of {n} or more, averaged over {days} days',
      'obj.goal.t.monthlyProfit': 'Operating profit of {n} or more a month, averaged over {months} months',
      'obj.goal.t.rideIncome': 'Ride ticket income of {n} or more in the last month',
      'obj.goal.t.shopProfit': 'Shop and stall profit of {n} or more in the last month',
      'obj.goal.t.parkValue': 'Park value of {n} or more',
      'obj.goal.t.companyValue': 'Company value of {n} or more',
      'obj.goal.t.cash': 'Cash of {n} or more in the bank',
      'obj.goal.t.loan': 'A loan of no more than {n}',
      'obj.goal.t.loan0': 'Repay the whole loan',
      'obj.goal.t.openRides': 'At least {n} open rides in use',
      'obj.goal.m.guests': 'At least {n} guests in the park, averaged over the last {days} days (now {cur})',
      'obj.goal.m.happiness': 'Guest happiness of {n}% or more, averaged over the last {days} days (now {cur}%)',
      'obj.goal.m.rating': 'Park rating of {n} or more, averaged over the last {days} days (now {cur})',
      'obj.goal.m.monthlyProfit': 'Operating profit of {n} or more a month, averaged over the last {months} months (now {cur})',
      'obj.goal.m.rideIncome': 'Ride ticket income of {n} or more last month (now {cur})',
      'obj.goal.m.shopProfit': 'Shop and stall profit of {n} or more last month (now {cur})',
      'obj.goal.m.parkValue': 'Park value of {n} or more (now {cur})',
      'obj.goal.m.companyValue': 'Company value of {n} or more (now {cur})',
      'obj.goal.m.cash': 'Cash of {n} or more in the bank (now {cur})',
      'obj.goal.m.loan': 'A loan of no more than {n} (now {cur})',
      'obj.goal.m.loan0': 'Repay the whole loan (now {cur})',
      'obj.goal.m.openRides': 'At least {n} open rides in use (now {cur})',
      'obj.goal.profitRun': '{n} {n:month|months} in a row with an operating profit of {x} or more (so far {cur})',
      'obj.goal.profitMonth': 'This month: an operating profit of {n} or more (so far {cur})',
      'obj.goal.profitTotal': 'Operating profit of {n} or more since the start (now {cur})',
      'obj.goal.guests': 'At least {n} guests in the park, averaged over the last {days} days (now {cur})',
      'obj.goal.rating': 'Park rating of {n} or more (now {cur})',
      'obj.goal.ratingAvg': 'Park rating of {n} or more, averaged over the last {days} days (now {cur})',
      'obj.goal.value': 'Park value of {n} or more (now {cur})',
      'obj.goal.loan': 'Loan fully repaid (still owed: {cur})',
      'obj.goal.coasters': '{n} open roller {n:coaster|coasters} that guests have ridden, with excitement {ex} or more (now {cur})',
      'obj.goal.rideIncome': 'Ride ticket income of {n} in a calendar month (last month {cur})',
      'obj.goal.streak': '{n} {n:month|months} in a row (so far {cur} {cur:month|months} and {days} {days:day|days})',
      'obj.goal.ratingNow': 'Today: park rating {n} or more (now {cur})',
      'obj.goal.guestsNow': 'Today: {n} guests or more (now {cur})',
      'obj.lose.insolvency': 'The park must not be declared insolvent',
      'obj.lose.rating': 'The park rating must not stay below {n} for {months} {months:month|months}',
      'obj.lose.ratingNow': 'Park rating below {n}: {days} {days:day|days} left to raise it',
      'obj.deadline': 'Deadline: the end of {month}, Year {year} ({n} {n:month|months} left)',
      'obj.noDeadline': 'No deadline',
      'obj.result.won': 'Objective achieved on {date}. Score: {score}',
      'obj.result.lost.deadline': 'Objective failed on {date}: the deadline passed',
      'obj.result.lost.insolvent': 'Objective failed on {date}: the park went insolvent',
      'obj.result.lost.rating': 'Objective failed on {date}: the park rating stayed too low',
      'obj.result.lost.goal': 'Objective failed on {date}',
      'obj.news.won': 'Congratulations! The park has achieved its objective.',
      'obj.news.lost.deadline': 'The deadline has passed and the objective was not met.',
      'obj.news.lost.insolvent': 'The park is insolvent: the objective has failed.',
      'obj.news.lost.rating': 'The park rating stayed too low for too long: the objective has failed.',
      'obj.news.lost.goal': 'The objective has failed.',
      'obj.news.deadline': '{n} {n:month|months} left to meet the park objective.',
      'obj.news.lastMonth': 'Last month! The park objective is judged at the end of this month.',
      'obj.news.ratingLow': 'The park rating is below {n}. Raise it within {days} {days:day|days} or the park will be closed down.',
    },
    zh: {
      'obj.sum.none': '没有目标：随心所欲地建造',
      'obj.sum.by': '在第{year}年{month}底之前，{what}',
      'obj.sum.guests': '最近一个月园内游客平均达到 {n} 人、乐园评价平均达到 {rating}',
      'obj.sum.value': '让乐园价值达到 {n}',
      'obj.sum.repay': '还清全部贷款，并让乐园价值达到 {n}',
      'obj.sum.coasters': '运营 {n} 座过山车，每座的兴奋度不低于 {ex}',
      'obj.sum.coastersD': '运营 {n} 座不同类型的过山车，每座的兴奋度不低于 {ex}',
      'obj.goal.coastersD': '{n} 座开放中、已有游客乘坐、类型各不相同且兴奋度不低于 {ex} 的过山车（当前 {cur}）',
      'obj.sum.rideIncome': '单月设施门票收入达到 {n}',
      'obj.sum.streak': '连续 {n} 个月保持乐园评价不低于 {rating}、游客不少于 {guests} 人',
      'obj.sum.satisfaction': '最近一个月游客的平均快乐度达到 {n}%，且园内游客平均不少于 {guests} 人',
      'obj.sum.profit': '连续 {months} 个月，每月的经营利润不低于 {n}',
      'obj.sum.profitTotal': '经营利润累计达到 {n}',
      'obj.goal.happiness': '最近 {days} 天游客的平均快乐度不低于 {n}%（当前 {cur}%）',
      'obj.sum.goals': '同时达成 {n} 项乐园指标',
      'obj.goal.t.guests': '{days} 天内园内游客平均不少于 {n} 人',
      'obj.goal.t.happiness': '{days} 天内游客的平均快乐度不低于 {n}%',
      'obj.goal.t.rating': '{days} 天内乐园评价平均不低于 {n}',
      'obj.goal.t.monthlyProfit': '{months} 个月内月均经营利润不低于 {n}',
      'obj.goal.t.rideIncome': '上月设施门票收入不低于 {n}',
      'obj.goal.t.shopProfit': '上月商店与小摊利润不低于 {n}',
      'obj.goal.t.parkValue': '乐园价值不低于 {n}',
      'obj.goal.t.companyValue': '公司价值不低于 {n}',
      'obj.goal.t.cash': '银行存款不低于 {n}',
      'obj.goal.t.loan': '贷款不超过 {n}',
      'obj.goal.t.loan0': '还清全部贷款',
      'obj.goal.t.openRides': '至少 {n} 座开放且有人乘坐的设施',
      'obj.goal.m.guests': '最近 {days} 天园内游客平均不少于 {n} 人（当前 {cur}）',
      'obj.goal.m.happiness': '最近 {days} 天游客的平均快乐度不低于 {n}%（当前 {cur}%）',
      'obj.goal.m.rating': '最近 {days} 天乐园评价平均不低于 {n}（当前 {cur}）',
      'obj.goal.m.monthlyProfit': '最近 {months} 个月月均经营利润不低于 {n}（当前 {cur}）',
      'obj.goal.m.rideIncome': '上月设施门票收入不低于 {n}（当前 {cur}）',
      'obj.goal.m.shopProfit': '上月商店与小摊利润不低于 {n}（当前 {cur}）',
      'obj.goal.m.parkValue': '乐园价值不低于 {n}（当前 {cur}）',
      'obj.goal.m.companyValue': '公司价值不低于 {n}（当前 {cur}）',
      'obj.goal.m.cash': '银行存款不低于 {n}（当前 {cur}）',
      'obj.goal.m.loan': '贷款不超过 {n}（当前 {cur}）',
      'obj.goal.m.loan0': '还清全部贷款（当前 {cur}）',
      'obj.goal.m.openRides': '至少 {n} 座开放且有人乘坐的设施（当前 {cur}）',
      'obj.goal.profitRun': '连续 {n} 个月经营利润不低于 {x}（已持续 {cur} 个月）',
      'obj.goal.profitMonth': '本月：经营利润不低于 {n}（目前 {cur}）',
      'obj.goal.profitTotal': '开局以来的经营利润不低于 {n}（当前 {cur}）',
      'obj.goal.guests': '最近 {days} 天园内游客平均不少于 {n} 人（当前 {cur}）',
      'obj.goal.rating': '乐园评价不低于 {n}（当前 {cur}）',
      'obj.goal.ratingAvg': '最近 {days} 天乐园评价平均不低于 {n}（当前 {cur}）',
      'obj.goal.value': '乐园价值不低于 {n}（当前 {cur}）',
      'obj.goal.loan': '还清全部贷款（尚欠 {cur}）',
      'obj.goal.coasters': '{n} 座开放中、已有游客乘坐且兴奋度不低于 {ex} 的过山车（当前 {cur}）',
      'obj.goal.rideIncome': '单个自然月的设施门票收入达到 {n}（上月 {cur}）',
      'obj.goal.streak': '连续 {n} 个月（已持续 {cur} 个月 {days} 天）',
      'obj.goal.ratingNow': '今日：乐园评价不低于 {n}（当前 {cur}）',
      'obj.goal.guestsNow': '今日：游客不少于 {n} 人（当前 {cur}）',
      'obj.lose.insolvency': '乐园不能被宣告破产',
      'obj.lose.rating': '乐园评价不能连续 {months} 个月低于 {n}',
      'obj.lose.ratingNow': '乐园评价低于 {n}：还有 {days} 天时间把它提上来',
      'obj.deadline': '期限：第{year}年{month}底（还剩 {n} 个月）',
      'obj.noDeadline': '没有期限',
      'obj.result.won': '已于{date}达成目标。得分：{score}',
      'obj.result.lost.deadline': '目标于{date}失败：期限已过',
      'obj.result.lost.insolvent': '目标于{date}失败：乐园破产',
      'obj.result.lost.rating': '目标于{date}失败：乐园评价长期过低',
      'obj.result.lost.goal': '目标于{date}失败',
      'obj.news.won': '恭喜！乐园已达成目标。',
      'obj.news.lost.deadline': '期限已过，目标未能达成。',
      'obj.news.lost.insolvent': '乐园已破产：目标失败。',
      'obj.news.lost.rating': '乐园评价长期过低：目标失败。',
      'obj.news.lost.goal': '目标失败。',
      'obj.news.deadline': '距离乐园目标的期限还有 {n} 个月。',
      'obj.news.lastMonth': '最后一个月！本月底将评定乐园目标。',
      'obj.news.ratingLow': '乐园评价低于 {n}。请在 {days} 天内把它提上来，否则乐园将被关闭。',
    },
  });
})();
