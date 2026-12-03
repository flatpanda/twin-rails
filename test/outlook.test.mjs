// Trouble seen coming: E.outlook() from the last complete month, the news
// line when running costs and wages exceeded the month's income, and the
// months the cash lasts.
export default async function (G, t) {
  const MONTH = G.C.DAYS_PER_MONTH * G.C.TICKS_PER_DAY;
  G.newGame({ seed: 3, mapSize: 16, generator: G.mapgen.flat, scenario: { cash: 1000000, loan: 0, interestRate: 0 } });
  const E = G.economy, F = G.finance;
  if (G.research) G.research.setFunding({ level: 0 });
  const news = (key) => G.news.items().filter((n) => n.key.indexOf(key) === 0);
  t.eq(E.outlook(), null, 'no outlook before a month has ended');

  // month 1: costs above income, but the opening month is not reported
  F.spend(50000, 'wages'); F.spend(30000, 'running'); F.earn(20000, 'rides'); F.spend(400000, 'construction');
  G.sim.step(MONTH);
  let o = E.outlook();
  t.ok(o && o.short, 'the first month was short');
  t.eq(o.costs, 80000); t.eq(o.income, 20000);
  t.eq(o.net, -60000, 'construction is not part of the rate');
  t.eq(o.months, Math.floor(F.cash() / 60000), 'cash divided by the monthly loss');
  t.ok(o.warn, 'and the cash is gone within the year: a warning');
  t.eq(news('econ.news.costs').length, 0, 'no news after the opening month');

  // month 2: the same, now with a news line that carries the figures
  F.spend(50000, 'wages'); F.spend(30000, 'running'); F.earn(20000, 'rides');
  G.sim.step(MONTH);
  o = E.outlook();
  let n = news('econ.news.costs');
  t.eq(n.length, 1, 'one news line for the month');
  t.eq(n[0].key, 'econ.news.costsMonths'); t.eq(n[0].kind, 'bad');
  t.eq(n[0].params.months, o.months);
  for (const lang of ['en', 'zh']) {
    G.i18n.setLang(lang);
    const text = G.news.text(n[0]);
    t.ok(text.indexOf('$800') >= 0 && text.indexOf('$200') >= 0 && text.indexOf(String(o.months)) >= 0 && text.indexOf('{') < 0, lang + ': the line has the figures: ' + text);
  }
  G.i18n.setLang('en');

  // month 3: income covers running costs and wages, but marketing makes a loss: no news, still a runway
  F.spend(50000, 'wages'); F.earn(60000, 'rides'); F.spend(40000, 'marketing');
  G.sim.step(MONTH);
  o = E.outlook();
  t.ok(!o.short, 'costs covered'); t.eq(o.net, -30000); t.eq(o.months, Math.floor(F.cash() / 30000));
  t.eq(news('econ.news.costs').length, 1, 'no second line');

  // month 4: a profit: nothing to say
  F.earn(90000, 'admission'); F.spend(50000, 'wages');
  G.sim.step(MONTH);
  o = E.outlook();
  t.ok(!o.short); t.eq(o.months, null, 'a month that made money has no runway');

  // short and already without cash
  F.setCash(-5000); F.spend(50000, 'wages');
  G.sim.step(MONTH);
  o = E.outlook();
  t.eq(o.months, 0, 'no cash left');

  // a rich park that is short month after month: an outlook, but no warning and no message
  // (the chip and the red line came every month to a park whose cash would last 182 months)
  G.newGame({ seed: 3, mapSize: 16, generator: G.mapgen.flat, scenario: { cash: 10000000, loan: 0, interestRate: 0 } });
  if (G.research) G.research.setFunding({ level: 0 });
  for (let m = 0; m < 3; m++) { G.finance.spend(50000, 'wages'); G.finance.spend(30000, 'running'); G.finance.earn(20000, 'rides'); G.sim.step(MONTH); }
  o = G.economy.outlook();
  t.ok(o.short && o.months > 100 && !o.warn, 'short, with cash for ' + o.months + ' months: no warning');
  t.eq(G.news.items().filter((n) => n.key.indexOf('econ.news.costs') === 0).length, 0, 'and no message in three months');
  // the same losses with cash for a year or less: the warning
  G.finance.setCash(60000 * G.economy.WARN_MONTHS + 59999);
  o = G.economy.outlook();
  t.ok(o.warn && o.months === G.economy.WARN_MONTHS, 'cash for twelve months: a warning');
  G.finance.setCash(60000 * (G.economy.WARN_MONTHS + 1));
  t.ok(!G.economy.outlook().warn, 'for thirteen: none');
  G.finance.setCash(400000);
  G.finance.spend(50000, 'wages'); G.finance.spend(30000, 'running'); G.finance.earn(20000, 'rides'); G.sim.step(MONTH);
  t.eq(G.news.items().filter((n) => n.key === 'econ.news.costsMonths').length, 1, 'and the message of the month');

  // a park without money has no outlook
  G.newGame({ seed: 3, mapSize: 16, generator: G.mapgen.flat, scenario: { noMoney: true } });
  G.sim.step(MONTH * 2);
  t.eq(G.economy.outlook(), null);
}
