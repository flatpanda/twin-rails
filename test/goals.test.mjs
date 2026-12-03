// The `goals` objective type (G-ECON item 4, e-goals-metrics): any
// combination of the park's figures, judged at the end of the deadline
// month. Each figure is reached and won, missed and lost, in a scripted
// game; the rows read in both languages.
export default async function (G, t) {
  const O = G.objectives, C = G.C, E = G.economy, F = G.finance;
  const mod = G.getModule('objectives');
  t.deepEq(O.METRICS.slice().sort(), ['cash', 'companyValue', 'guests', 'happiness', 'loan', 'monthlyProfit', 'openRides', 'parkValue', 'rating', 'rideIncome', 'shopProfit']);
  t.ok(O.TYPES.goals && O.TYPES.goals.mode === 'deadline', 'registered, judged at the deadline');

  const game = (goals, by) => {
    G.newGame({ seed: 3, mapSize: 24, generator: G.mapgen.flat, sandbox: false, scenario: { id: 'test', entrance: 'none', cash: 1000000, loan: 500000, maxLoan: 2000000, objective: { type: 'goals', goals, by: by || 3 } } });
    return O.state();
  };
  // (the second day after `months` months: a deadline passed on the first day is judged by the month hook)
  const jump = (months) => { const c = G.state.clock, n = months + C.START_MONTH; c.year = Math.floor(n / 12) + 1; c.month = n % 12; c.day = 2; };
  const days = (n) => { for (let i = 0; i < n; i++) mod.daily(); };
  // close the running ledger month with these figures and open the next
  const month = (v) => {
    const c = G.state.clock, rec = F.current();
    Object.assign(rec.v, v);
    c.month++; if (c.month > 11) { c.month = 0; c.year++; }
    c.day = 1;
    G.getModule('finance').monthly();
  };
  const crowd = (n, hap, rating) => {
    G.state.park.guests = n; G.state.guests.agg = Object.assign(G.state.guests.agg || {}, { n, hap });
    const h = G.state.parkmgmt.hist; h.guests = Array(30).fill(n); h.rating = Array(30).fill(rating === undefined ? 500 : rating);
  };
  const texts = (what) => {
    for (const lang of ['en', 'zh']) {
      G.i18n.setLang(lang, { noPersist: true });
      const p = O.progress(), all = [G.tv(p.title), G.tv(p.deadline)].concat(p.lines.map((l) => G.tv(l)));
      for (const s of all) t.ok(s.length > 6 && s.indexOf('{') < 0 && s.indexOf('obj.') < 0 && s.indexOf('undefined') < 0 && s.indexOf('NaN') < 0, what + ' ' + lang + ': ' + s);
      if (lang === 'zh') for (const s of all) t.ok(/[一-鿿]/.test(s), what + ' in Chinese: ' + s);
    }
    G.i18n.setLang('en', { noPersist: true });
  };
  // judge at the deadline (month 3): the month figures are those of the month just closed
  const judge = (s) => { jump(3); days(1); return s.status; };

  // One case per figure: arrange(true) reaches the target, arrange(false) falls short.
  const rides = [];
  const cases = {
    guests: [400, (ok) => crowd(ok ? 420 : 380, 0.7)],
    happiness: [70, (ok) => { crowd(300, ok ? 0.75 : 0.65); days(30); }],
    rating: [650, (ok) => crowd(300, 0.7, ok ? 660 : 640)],
    monthlyProfit: [200000, (ok) => month({ rides: ok ? 260000 : 180000, wages: -50000, construction: -900000 })],
    rideIncome: [150000, (ok) => month({ rides: ok ? 150000 : 149000 })],
    shopProfit: [80000, (ok) => month({ shops: 120000, stock: ok ? -30000 : -50000 })],
    parkValue: [3000000, (ok) => E.provideValue('test', () => (ok ? 3100000 : 2000000))],
    companyValue: [4000000, (ok) => { E.provideValue('test', () => 3000000); F.setCash(ok ? 1600000 : 1400000); }],
    cash: [2500000, (ok) => F.setCash(ok ? 2500000 : 2499999)],
    loan: [100000, (ok) => E.setLoan({ amount: ok ? 100000 : 200000 })],
    openRides: [3, (ok) => {
      for (let i = 0; i < 3; i++) { const r = G.rides.create('carousel', { x: 2 + 4 * i, y: 2, z: 0 }); r.status = 'open'; G.rides.bookSale(r, 0, 1); rides.push(r); }
      if (!ok) rides[rides.length - 1].broken = 'safety';
      // a fourth, open but never ridden (it would be refunded in full): it does not count
      const idle = G.rides.create('carousel', { x: 2, y: 8, z: 0 }); idle.status = 'open'; rides.push(idle);
    }],
  };
  for (const id of O.METRICS) {
    for (const ok of [true, false]) {
      const [target, arrange] = cases[id];
      const s = game({ [id]: target });
      t.eq(s.status, 'ongoing', id);
      t.eq(O.goals().length, 1);
      arrange(ok);
      days(1);
      t.eq(s.status, 'ongoing', id + ': judged at the deadline only');
      t.eq(O.goals()[0].done, ok, id + ' ' + (ok ? 'reached' : 'missed') + ': ' + O.metric(id) + ' against ' + target);
      if (ok) texts(id);
      if (id === 'monthlyProfit' || id === 'rideIncome' || id === 'shopProfit') {
        // the ledger month that is judged is the last complete one: move the closed month to the deadline
        const ms = F.months(), last = ms[ms.length - 2], cur = ms[ms.length - 1];
        jump(3); last.y = G.state.clock.year; last.m = (G.state.clock.month + 11) % 12;
        if (last.m === 11) last.y--;
        cur.y = G.state.clock.year; cur.m = G.state.clock.month;
        days(1);
      } else judge(s);
      t.eq(s.status, ok ? 'won' : 'lost', id + ' ' + (ok ? 'wins' : 'loses'));
      if (!ok) t.eq(s.reason, 'deadline');
    }
  }

  // ---- combinations: every figure must hold
  let s = game({ cash: 1500000, loan: 0, openRides: 0 });
  t.eq(O.goals().length, 3);
  // (a ceiling of 0 is the whole loan repaid, and says so)
  const repay = O.goals().find((g) => g.key.indexOf('obj.goal.m.loan') === 0);
  t.eq(repay.key, 'obj.goal.m.loan0');
  t.ok(G.t(repay.key, repay.params).indexOf('$0') < 0 && G.t(repay.key, repay.params).indexOf('$5,000') >= 0, 'repay the loan: ' + G.t(repay.key, repay.params));
  E.setLoan({ amount: 0 }); F.setCash(1600000);
  t.ok(O.goals().every((g) => g.done));
  judge(s);
  t.eq(s.status, 'won', 'all three');
  s = game({ cash: 1500000, loan: 0, guests: 100 });
  E.setLoan({ amount: 0 }); F.setCash(1600000); crowd(90, 0.7);
  judge(s);
  t.eq(s.status, 'lost', 'one short is a loss');
  t.ok(s.score === 0 && s.stats && s.stats.cash >= 0);

  // ---- definitions: unknown figures are left out, none at all is no objective; deadline needed
  s = game({ cash: 10, nonsense: 5, guests: 'many' });
  t.deepEq(Object.keys(s.def.goals), ['cash'], 'only known figures with a number');
  s = game({ nonsense: 5 });
  t.eq(s.def, null, 'nothing to judge: no objective'); t.eq(s.status, 'none');
  // the picker's lines: one per target, no game needed, every catalogue scenario with goals (i18n.test checks zh)
  t.deepEq(O.targetLines({ type: 'goals', goals: { cash: 150000, loan: 0 }, by: 12 }).map((l) => G.t(l.key, l.params)), ['Cash of $1,500 or more in the bank', 'Repay the whole loan']);
  t.deepEq(O.targetLines({ type: 'guests', guests: 100, rating: 500, by: 12 }), [], 'other types name their target in the summary');
  for (const d of G.scenarios.list().concat(G.scenarios.list('manage')).filter((q) => q.objective.type === 'goals')) {
    const lines = O.targetLines(d.objective);
    t.eq(lines.length, Object.keys(d.objective.goals).length, d.id + ': a line per target');
    for (const l of lines) t.ok(G.i18n.has(l.key) && !/\{/.test(G.t(l.key, l.params)), d.id + ': ' + G.t(l.key, l.params));
  }
  t.eq(O.summary({ type: 'goals', goals: { cash: 1, loan: 0 } }).key, 'obj.sum.goals');
  const sum = O.summary({ type: 'goals', goals: { cash: 1, loan: 0 }, by: 12 });
  t.ok(G.tv(sum).indexOf('2 park targets') >= 0, G.tv(sum));
  G.i18n.setLang('zh', { noPersist: true });
  t.ok(/指标/.test(G.tv(sum)), G.tv(sum));
  G.i18n.setLang('en', { noPersist: true });
  s = game({ guests: 100, rating: 500, happiness: 60, monthlyProfit: 1, rideIncome: 1, shopProfit: 1, parkValue: 1, companyValue: 1, cash: 1, loan: 1, openRides: 1 });
  t.eq(O.goals().length, 11, 'every figure at once');
  t.deepEq(O.goals().map((g) => g.key), O.METRICS.map((id) => 'obj.goal.m.' + id), 'in the order of the list');
  texts('all eleven');
  // a save keeps the objective and its samples
  days(3);
  const text = G.save.serialize();
  t.ok(G.save.load(text).ok);
  t.deepEq(O.state().def.goals.loan, 1); t.eq(O.state().hap.length, 3);

  // ---- on the running clock: the month judged is the deadline month itself. The day hooks run
  // before the month hooks, so a verdict given by the day hook on the first day after the deadline
  // read the ledger before it closed the deadline month, and judged the month before it.
  // (ride income: a figure of the last month alone; operating profit is a mean of three, below)
  for (const ok of [true, false]) {
    s = game({ rideIncome: 100000 });
    const MONTH = C.TICKS_PER_DAY * C.DAYS_PER_MONTH;
    while (G.clock.monthsElapsed() < 2) G.sim.step(C.TICKS_PER_DAY);          // into the deadline month (the third)
    const ms = F.months();
    Object.assign(ms[ms.length - 2].v, { rides: ok ? 0 : 500000 });             // the month before: the other way round
    Object.assign(F.current().v, { rides: ok ? 500000 : 0 });
    G.sim.step(MONTH);
    t.eq(s.status, ok ? 'won' : 'lost', 'the clock runs past the deadline: judged on the deadline month (' + (ok ? 'a good' : 'a poor') + ' one)');
  }

  // ---- operating profit: the mean of the last three complete months, so one month of lumpy costs (a
  // refurbishment, a campaign paid at once) neither wins nor loses it (docs/fusion-ports.md s5-bal-five)
  s = game({ monthlyProfit: 100000 }, 6);
  month({ rides: 900000 });                                      // the fourth month back: not counted
  month({ rides: 150000 }); month({ rides: 200000, running: -250000 }); month({ rides: 150000 });
  t.eq(O.metric('monthlyProfit'), Math.round((150000 - 50000 + 150000) / 3), 'the mean of the last three months');
  t.ok(!O.goals()[0].done, 'a mean of $833 is short of $1,000, though two of the three months made $1,500');
  month({ rides: 200000 });
  t.ok(O.goals()[0].done, 'a mean of $1,000 meets it, though one of the three months lost $500');
  for (const lang of ['en', 'zh']) {
    G.i18n.setLang(lang, { noPersist: true });
    const line = G.tv(O.progress().lines[0]);
    t.ok(line.indexOf('3') >= 0 && line.indexOf('{') < 0, 'says over how many months: ' + line);
  }
  G.i18n.setLang('en', { noPersist: true });
}
