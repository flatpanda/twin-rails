// Economy: loan and interest maths, ledger consistency, insolvency, park
// value; marketing timing and vouchers; weather determinism; awards; save
// round trip of all of them.
export default async function (G, t) {
  const WEEK = 7 * G.C.TICKS_PER_DAY, DAY = G.C.TICKS_PER_DAY;
  // Something to research, so that research funding is actually spent.
  for (let i = 0; i < 12; i++) {
    G.content.register('ride', { id: 'test.econ' + i, nameKey: 'research.unknown', research: { category: 'gentle', tier: 1 } });
  }
  G.newGame({
    seed: 5, mapSize: 16, generator: G.mapgen.flat,
    scenario: { cash: 2000000, loan: 500000, maxLoan: 1500000, interestRate: 9 },
  });
  const E = G.economy, F = G.finance, MK = G.marketing;
  G.research.setFunding({ level: 0 });
  t.eq(E.loan(), 500000); t.eq(E.maxLoan(), 1500000); t.near(E.rate(), 9, 1e-9);

  // ---- loan steps
  let r = E.borrow({ amount: 300000 }, { test: true });
  t.ok(r.ok); t.eq(E.loan(), 500000, 'test mode does not borrow');
  r = E.borrow({ amount: 300000 });
  t.ok(r.ok); t.eq(E.loan(), 800000); t.eq(F.cash(), 2300000);
  t.eq(E.borrow({ amount: 800000 }).err, 'econ.err.loanLimit');
  t.ok(E.repay({ amount: 100000 }).ok);
  t.eq(E.loan(), 700000); t.eq(F.cash(), 2200000);
  t.eq(E.repay({ amount: 900000 }).err, 'err.badValue', 'cannot repay more than the loan');
  t.ok(E.borrow().ok); t.eq(E.loan(), 700000 + E.LOAN_STEP, 'default amount is one step');
  t.ok(E.setLoan({ amount: 700000 }).ok); t.eq(E.loan(), 700000);
  t.eq(F.monthTotal(F.current()), 0, 'loans never touch the ledger');
  t.eq(E.companyValue(), E.parkValue() + F.cash() - E.loan());

  // ---- weekly interest
  const interest = Math.round(700000 * 0.09 * 7 / 360);
  t.eq(E.weeklyInterest(), interest);
  t.eq(E.weeklyInterest(3600000), 6300);
  const cash0 = F.cash();
  G.sim.step(WEEK);
  t.eq(F.cash(), cash0 - interest, 'one week of interest');
  t.eq(F.recent('interest', 2), -interest);
  t.eq(E.lastWeekProfit(), -interest);
  t.eq(E.history().cash.length, 2, 'start sample + one weekly sample');
  t.eq(E.history().cash[1], F.cash());
  t.eq(E.history().profit[1], -interest);

  // ---- ledger consistency: cash = start + ledger + loan changes
  const start = { cash: 2000000, loan: 500000 };
  G.research.setFunding({ level: 3 });
  t.ok(MK.start({ type: 'adPark', weeks: 2 }).ok);
  F.earn(4321, 'rides'); F.spend(999, 'wages'); F.spend(50000, 'construction');
  const before = E.weekProfit();
  t.eq(before, 4321 - 999 - 2 * MK.weeklyCost('adPark'), 'construction is not an operating cost, marketing is');
  G.sim.step(WEEK * 6 + 11);
  let ledger = 0;
  for (const m of F.months()) ledger += F.monthTotal(m);
  t.eq(F.cash(), start.cash + ledger + (E.loan() - start.loan), 'ledger consistent with cash');
  t.ok(F.months().length >= 2);
  t.ok(F.recent('research', 3) < 0, 'research is charged');
  t.eq(F.recent('research', 3), -42 * G.research.monthlyCost(3) / 30, 'max funding costs $200 a month, charged daily: 42 days');
  t.eq(G.research.monthlyCost(3), 20000);

  // ---- park value providers
  E.provideValue('testThing', () => 12345);
  t.eq(E.valueParts().testThing, 12345);
  t.ok(E.parkValue() >= 12345);
  E.provideValue('testThing', () => 0);

  // ---- insolvency
  let insolvent = 0;
  const onIns = G.events.on('insolvent', () => { insolvent++; });
  F.setCash(-100000000);
  G.sim.step(WEEK * 11);
  t.eq(E.debtWeeks(), 11); t.eq(insolvent, 0); t.ok(!E.isInsolvent());
  G.sim.step(WEEK * 2);
  t.eq(insolvent, 1, 'event fires once'); t.ok(E.isInsolvent());
  t.ok(G.news.items().some((n) => n.key === 'econ.news.insolvent'));
  F.setCash(100000000);
  G.sim.step(WEEK);
  t.eq(E.debtWeeks(), 0); t.ok(!E.isInsolvent());
  G.events.off('insolvent', onIns);

  // ---- marketing timing and vouchers
  t.eq(MK.active().length, 0, 'the two-week campaign is long over');
  t.ok(G.news.items().some((n) => n.key === 'mkt.news.ended'));
  t.eq(MK.demandBoost(), 1);
  G.sim.step(DAY - (G.state.clock.tick % DAY) + 3);   // just after a day boundary
  const cashM = F.cash();
  r = MK.start({ type: 'parkHalf', weeks: 2 });
  t.ok(r.ok); t.eq(r.cost, 2 * MK.weeklyCost('parkHalf')); t.eq(F.cash(), cashM - r.cost);
  t.eq(MK.start({ type: 'parkHalf', weeks: 1 }).err, 'mkt.err.running');
  t.eq(MK.start({ type: 'adRide', weeks: 1 }).err, 'mkt.err.needRide');
  t.eq(MK.start({ type: 'adPark', weeks: 9 }).err, 'err.badValue');
  t.near(MK.demandBoost(), 1.15, 1e-9);
  t.eq(MK.daysLeft(MK.campaign('parkHalf')), 14);
  let got = 0;
  for (let i = 0; i < 400; i++) { const v = MK.rollVoucher(); if (v) { got++; t.eq(v.type, 'parkHalf'); } }
  t.ok(got > 120 && got < 240, 'about 45% of arrivals carry the voucher: ' + got);
  t.eq(MK.entryPrice(1000, { type: 'parkHalf' }), 500);
  t.eq(MK.entryPrice(1000, { type: 'parkFree' }), 0);
  t.eq(MK.entryPrice(1000, null), 1000);
  t.eq(MK.ridePrice(7, 300, { type: 'rideFree', target: 7 }), 0);
  t.eq(MK.ridePrice(8, 300, { type: 'rideFree', target: 7 }), 300);
  t.eq(MK.itemPrice('cola', 150, { type: 'foodFree', target: 'cola' }), 0);
  G.sim.step(13 * DAY);
  t.ok(MK.isActive('parkHalf'), 'still running on day 13');
  G.sim.step(DAY);
  t.ok(!MK.isActive('parkHalf'), 'ends after exactly 14 days');
  t.eq(MK.rollVoucher(), null);
  G.state.park.entryFee = 0;
  t.eq(MK.start({ type: 'parkFree', weeks: 1 }).err, 'mkt.err.entryFree');
  G.state.park.entryFee = 1000;

  // ---- awards
  const A = G.awards;
  t.eq(A.demandFactor(), 1); t.eq(A.ratingBonus(), 0);
  A.grant('tidiest'); A.grant('worstValue');
  t.eq(A.active().length, 2);
  t.near(A.demandFactor(), 0.98, 1e-9); t.eq(A.ratingBonus(), -4);
  t.ok(G.news.items().some((n) => n.kind === 'award' && n.key === 'award.news.won'));
  for (const d of A.DEFS) {
    t.ok(G.i18n.has('award.' + d.id + '.name') && G.i18n.has('award.' + d.id + '.desc'), 'strings for ' + d.id);
  }

  // ---- save round trip (loan, campaign, research in progress, weather, awards)
  t.ok(MK.start({ type: 'adPark', weeks: 3 }).ok);
  G.sim.step(200);
  const text = G.save.serialize();
  t.deepEq(JSON.parse(JSON.stringify(G.state.economy)), G.state.economy, 'economy state is plain JSON');
  G.sim.step(WEEK * 5);
  const played = G.debug.hash();
  t.ok(G.save.load(text).ok);
  t.eq(E.loan(), 700000);
  t.eq(A.active().length, 2);
  G.sim.step(WEEK * 5);
  t.eq(G.debug.hash(), played, 'loading and playing on equals never having saved');
  G.sim.step(DAY * 130);
  t.eq(A.active().length, 0, 'awards lapse after four months');

  // ---- no-money games have no loan
  const G2 = t.fresh();
  G2.newGame({ seed: 5, mapSize: 16, generator: G2.mapgen.flat, noMoney: true, scenario: { loan: 500000 } });
  t.eq(G2.economy.loan(), 0);
  t.eq(G2.economy.borrow({ amount: 100000 }).err, 'econ.err.noMoney');
  G2.sim.step(WEEK * 2);
  t.eq(G2.economy.debtWeeks(), 0);

  // ---- weather: deterministic, seasonal, forecastable
  const W = G2.weather, G3 = t.fresh();
  G3.newGame({ seed: 5, mapSize: 16, generator: G3.mapgen.flat });
  G3.sim.step(WEEK * 2);   // catch up with G2
  const seen = {};
  for (let i = 0; i < 400; i++) {
    G2.sim.step(37); G3.sim.step(37);
    const a = W.get(), b = G3.weather.get();
    if (a.kind !== b.kind || a.temp !== b.temp || a.rain !== b.rain) t.fail('weather differs between two runs of one seed');
    if (W.KINDS.indexOf(a.kind) < 0) t.fail('unknown weather kind ' + a.kind);
    if (!(a.rain >= 0 && a.rain <= 1 && a.cloud >= 0 && a.cloud <= 1)) t.fail('weather out of range');
    seen[a.kind] = (seen[a.kind] || 0) + 1;
  }
  t.ok(Object.keys(seen).length >= 4, 'a temperate year shows varied weather: ' + JSON.stringify(seen));
  const f = W.forecast(3);
  G2.sim.step(3 * DAY);
  t.deepEq({ kind: W.get().kind, temp: W.get().temp }, { kind: f.kind, temp: f.temp }, 'forecast comes true');
  let diff = 0, jul = 0, jan = 0, rainWet = 0, rainDry = 0;
  for (let d = 0; d < 360; d++) {
    if (W.at(d, 'temperate', 1).kind !== W.at(d, 'temperate', 2).kind) diff++;
    if (W.at(d, 'wet', 1).rain > 0.03) rainWet++;
    if (W.at(d, 'dry', 1).rain > 0.03) rainDry++;
  }
  // The year starts in March: July is days 120..149, January days 300..329.
  for (let d = 0; d < 30; d++) { jul += W.at(120 + d, 'temperate', 1).temp; jan += W.at(300 + d, 'temperate', 1).temp; }
  t.ok(diff > 60, 'different seeds give different weather');
  t.ok(jul / 30 > jan / 30 + 10, 'summer is warmer than winter');
  t.ok(rainWet > rainDry * 2 && rainWet > 60, 'climates differ in rain: ' + rainWet + ' / ' + rainDry);
  // ---- the outlook: five days, each named after its wettest part, and it comes true
  const out = W.outlook(), c0 = G2.state.clock, day0 = c0.days;
  t.eq(out.length, 5); t.eq(W.outlook(40).length, 14, 'at most two weeks');
  t.deepEq(out.map((d) => d.days), [1, 2, 3, 4, 5]);
  const dayNo = (c) => (c.year - 1) * 360 + c.month * 30 + c.day;
  t.deepEq(out.map((d) => dayNo(d) - dayNo(c0)), [1, 2, 3, 4, 5], 'dated day by day, across the month end');
  for (const d of out) {
    if (W.KINDS.indexOf(d.kind) < 0 || !(d.demand > 0.4 && d.demand < 1.2) || !(d.high >= d.temp - 0.05)) t.fail('odd outlook day ' + JSON.stringify(d));
  }
  t.deepEq(W.outlook(5), out, 'the same all day');
  G2.sim.step(DAY - c0.dayTick);                  // midnight: the first forecast day begins
  for (let i = 0; i < 5; i++) {
    // The outlook read the day at three hours; here it is watched every five ticks.
    let wettest = 0, warm = 0;
    for (let k = 0; k < DAY / 5; k++) { G2.sim.step(5); wettest = Math.max(wettest, W.get().rain); warm += W.get().temp; }
    t.ok(wettest >= out[i].rain - 0.03, 'day ' + (i + 1) + ' gets as wet as forecast: ' + wettest + ' / ' + out[i].rain);
    t.near(warm / (DAY / 5), out[i].temp, 1.5, 'and about as warm');
  }
  t.eq(G2.state.clock.days, day0 + 6);
  // ---- what an outlook means for the park
  const day = (kind, temp, high) => ({ kind, temp, high: high === undefined ? temp + 2 : high, rain: kind === 'storm' ? 0.9 : kind === 'rain' ? 0.3 : 0, demand: W.demandOf({ kind, temp, rain: kind === 'rain' ? 0.3 : 0 }) });
  const adv = (days) => W.advice(days);
  t.deepEq([adv([day('sunny', 20), day('rain', 15), day('storm', 16), day('fair', 18), day('fair', 18)]).kind, adv([day('sunny', 20), day('rain', 15), day('storm', 16)]).at], ['storm', 2], 'a storm comes first, with its day');
  t.eq(adv([day('rain', 15), day('rain', 15), day('rain', 14), day('cloudy', 15), day('fair', 18)]).kind, 'wet');
  t.deepEq(adv([day('fair', 18), day('fair', 18), day('rain', 14), day('cloudy', 15), day('fair', 18)]), { kind: 'showers', at: 2, demand: adv([day('fair', 18), day('fair', 18), day('rain', 14), day('cloudy', 15), day('fair', 18)]).demand });
  t.deepEq([adv([day('sunny', 24), day('sunny', 27, 30), day('fair', 25), day('fair', 22), day('sunny', 23)]).kind, adv([day('sunny', 24), day('sunny', 27, 30)]).at], ['hot', 1]);
  t.eq(adv([day('cloudy', 6), day('fair', 8), day('cloudy', 7), day('cloudy', 5), day('fair', 9)]).kind, 'cold');
  t.eq(adv([day('sunny', 20), day('fair', 19), day('fair', 21), day('cloudy', 18), day('sunny', 20)]).kind, 'fine');
  t.eq(adv([day('cloudy', 16), day('cloudy', 15), day('fair', 17), day('cloudy', 16), day('cloudy', 15)]).kind, 'dull');
  t.ok(adv([day('rain', 15), day('rain', 15), day('rain', 14)]).demand < 0.9 && adv([day('sunny', 20), day('fair', 19)]).demand > 1.03, 'and what it does to the crowd');
  t.ok(['storm', 'wet', 'showers', 'hot', 'cold', 'fine', 'dull'].includes(W.advice().kind), 'the verdict of the live outlook');
  W.setFixed('storm');
  t.eq(W.get().kind, 'storm'); t.ok(W.demandFactor() < 0.6);
  t.ok(W.outlook().every((d) => d.kind === 'storm') && W.advice().kind === 'storm', 'a pinned storm is forecast for every day');
  W.setFixed('sunny');
  t.ok(W.demandFactor() > 0.8);
  t.eq(W.demandOf(W.get()), W.demandFactor());
  W.setFixed(null);
}
