// The objective types of the management scenarios (src/67-objectives.js):
// satisfaction, profit, profitTotal. Each is won and lost in a scripted game,
// and says where it stands in both languages.
export default async function (G, t) {
  const O = G.objectives, C = G.C;
  const mod = G.getModule('objectives');
  const done = [];
  G.events.on('objectiveDone', (e) => done.push(e));
  const flat = (objective) => {
    G.newGame({ seed: 3, mapSize: 24, generator: G.mapgen.flat, sandbox: false, scenario: { id: 'test', entrance: 'none', objective } });
    done.length = 0;
    return O.state();
  };
  // (the second day after `months` months: a deadline passed on the first day is judged by the month hook)
  const jump = (months) => { const c = G.state.clock, n = months + C.START_MONTH; c.year = Math.floor(n / 12) + 1; c.month = n % 12; c.day = 2; };
  const days = (n) => { for (let i = 0; i < n; i++) mod.daily(); };
  // the ledger: close the running month with this operating result and open the next
  const month = (net, built) => {
    const c = G.state.clock, rec = G.finance.current();
    rec.v.rides = net; if (built) rec.v.construction = -built;
    c.month++; if (c.month > 11) { c.month = 0; c.year++; }
    c.day = 1;
    G.getModule('finance').monthly();
    mod.monthly();          // (after the ledger, as on the clock: a deadline is judged here)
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
  const crowd = (n, hap) => { G.state.park.guests = n; G.state.guests.agg = Object.assign(G.state.guests.agg || {}, { n, hap }); const h = G.state.parkmgmt.hist; h.guests = Array(30).fill(n); };

  // ------------------------------------------------------------- satisfaction
  let s = flat({ type: 'satisfaction', happiness: 70, guests: 200, by: 6 });
  t.eq(s.status, 'ongoing');
  t.eq(s.def.deadline, 6);
  crowd(250, 0.8);
  t.eq(O.happinessNow(), 80);
  days(40);
  t.eq(s.hap.length, 30, 'thirty daily samples are kept');
  t.eq(O.happinessAvg(), 80);
  let gs = O.goals();
  t.ok(gs.length === 2 && gs[0].done && gs[1].done, 'both goals met');
  t.eq(s.status, 'ongoing', 'but judged at the deadline only');
  texts('satisfaction');
  jump(6); days(1);
  t.eq(s.status, 'won', 'happy guests at the deadline');
  t.ok(s.score > 0 && done.length === 1 && done[0].status === 'won');
  // an unhappy crowd
  s = flat({ type: 'satisfaction', happiness: 70, guests: 200, by: 6 });
  crowd(250, 0.55); days(35);
  t.ok(!O.goals()[0].done && O.goals()[0].progress > 0.7 && O.goals()[0].progress < 0.85, 'progress by the share reached');
  jump(6); days(1);
  t.ok(s.status === 'lost' && s.reason === 'deadline', 'unhappy guests lose');
  // a happy handful is no happy park
  s = flat({ type: 'satisfaction', happiness: 70, guests: 200, by: 6 });
  crowd(40, 0.95); days(35);
  t.ok(O.goals()[0].done && !O.goals()[1].done);
  jump(6); days(1);
  t.eq(s.status, 'lost', 'too few guests');
  // an empty park has no happiness at all
  s = flat({ type: 'satisfaction', happiness: 10, guests: 0, by: 6 });
  crowd(0, 0); days(3);
  t.eq(O.happinessAvg(), 0);
  // one good last day does not decide it: the average of thirty days does
  s = flat({ type: 'satisfaction', happiness: 70, guests: 100, by: 6 });
  crowd(150, 0.5); days(29); crowd(150, 0.95); days(1);
  t.ok(O.happinessAvg() < 60, 'thirty-day average: ' + O.happinessAvg());
  // a save made before the type existed has no samples: today's figure counts
  delete s.hap;
  t.eq(O.happinessAvg(), 95);
  // lose conditions as with every type
  s = flat({ type: 'satisfaction', happiness: 70, guests: 100, by: 24, lose: { rating: { below: 400, months: 2, grace: 0 } } });
  G.state.park.rating = 200; days(60);
  t.ok(s.status === 'lost' && s.reason === 'rating', 'the rating floor applies');

  // ------------------------------------------------------------------- profit
  s = flat({ type: 'profit', profit: 50000, months: 3, by: 12 });
  t.eq(O.profitRun(50000), 0);
  month(60000); days(1);
  t.eq(O.profitRun(50000), 1);
  t.eq(s.status, 'ongoing');
  month(40000); days(1);
  t.eq(O.profitRun(50000), 0, 'a weak month starts the count again');
  month(70000); month(55000); days(1);
  t.eq(O.profitRun(50000), 2);
  gs = O.goals();
  t.ok(gs[0].cur === 2 && !gs[0].done && Math.abs(gs[0].progress - 2 / 3) < 0.01 && gs[1].live, 'two of three, and this month shown');
  texts('profit');
  // what is built does not count against the month
  month(51000, 900000); days(1);
  t.ok(s.status === 'won' && s.reason === 'goal', 'three months in a row win at once');
  t.ok(s.score > 0 && done[0].status === 'won');
  // months before the objective began are no part of the run (a generated park's warm-up)
  s = flat({ type: 'profit', profit: 50000, months: 2, by: 12 });
  G.state.finance.months = [{ y: 1, m: 0, v: { rides: 90000 } }, { y: 1, m: 1, v: { rides: 90000 } }, { y: 1, m: 2, v: {} }];
  days(1);
  t.eq(O.profitRun(50000), 0, 'January and February were before the game');
  t.eq(s.status, 'ongoing');
  month(60000); days(1);
  t.eq(s.status, 'ongoing');
  month(60000); days(1);
  t.eq(s.status, 'won');
  // never enough: the deadline loses
  s = flat({ type: 'profit', profit: 50000, months: 2, by: 3 });
  month(10000); month(60000); month(10000); days(1);
  t.ok(s.status === 'lost' && s.reason === 'deadline', 'no run before the deadline');
  // set in a running game: counted from then
  flat(null); jump(5);
  G.state.finance.months = [{ y: 1, m: 7, v: { rides: 99000 } }, { y: 1, m: 8, v: { rides: 99000 } }, { y: 1, m: 9, v: {} }];      // (month 7 of the year: five months into the game)
  s = O.set({ type: 'profit', profit: 50000, months: 1 });
  t.eq(s.m0, 5);
  t.eq(O.profitRun(50000), 2, 'months from the fifth on count');
  s.m0 = 6;
  t.eq(O.profitRun(50000), 1);

  // -------------------------------------------------------------- profitTotal
  s = flat({ type: 'profitTotal', profit: 200000, by: 4 });
  month(80000, 500000); month(60000);
  G.finance.current().v.rides = 30000;
  t.eq(O.profitSince(), 170000, 'the running month counts, building does not');
  gs = O.goals();
  t.ok(!gs[0].done && Math.abs(gs[0].progress - 0.85) < 0.01);
  texts('profitTotal');
  month(30000); days(1);
  t.eq(s.status, 'ongoing', 'not before the deadline');
  month(40000); days(1);
  t.ok(s.status === 'won', 'the total at the deadline: ' + O.profitSince());
  s = flat({ type: 'profitTotal', profit: 200000, by: 2 });
  month(250000); month(-90000); days(1);
  t.ok(s.status === 'lost' && s.reason === 'deadline', 'a loss in the second month undoes the first');
  // a loss shows as no progress, not as a negative bar
  s = flat({ type: 'profitTotal', profit: 200000, by: 6 });
  month(-50000);
  t.eq(O.goals()[0].progress, 0);
  // the summaries read without a game's figures
  for (const lang of ['en', 'zh']) {
    G.i18n.setLang(lang, { noPersist: true });
    for (const def of [{ type: 'satisfaction', happiness: 72, guests: 400, by: { year: 3, month: 9 } }, { type: 'profit', profit: 150000, months: 4, by: { year: 3, month: 9 } }, { type: 'profitTotal', profit: 2000000, by: { year: 3, month: 9 } }]) {
      const text = G.tv(O.summary(def));
      t.ok(text.length > 20 && text.indexOf('{') < 0 && text.indexOf('obj.') < 0, lang + ': ' + text);
      t.ok(O.loseLines(def).length >= 1);
    }
  }
  G.i18n.setLang('en', { noPersist: true });
}
