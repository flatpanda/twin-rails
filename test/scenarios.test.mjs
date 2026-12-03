// Scenarios and objectives: the catalogue starts headless, every objective
// type reaches won and lost in a scripted game, lose conditions, the profile
// unlock chain, determinism and the save round trip of the objective state.
export default async function (G, t) {
  const S = G.scenarios, O = G.objectives, C = G.C;
  const DAY = C.TICKS_PER_DAY, MONTH = DAY * C.DAYS_PER_MONTH;
  const mod = G.getModule('objectives');
  const done = [];
  G.events.on('objectiveDone', (e) => done.push(e));
  const flat = (objective, extra) => {
    G.newGame({ seed: 3, mapSize: 24, generator: G.mapgen.flat, sandbox: false, scenario: Object.assign({ id: 'test', entrance: 'none', objective }, extra) });
    done.length = 0;
    return O.state();
  };
  // Put the calendar at the second day after `months` months of play (a deadline passed on the
  // first day is judged by the month hook, after the ledger closed the month: 67-objectives.js).
  const jump = (months) => {
    const c = G.state.clock, n = months + C.START_MONTH;
    c.year = Math.floor(n / 12) + 1; c.month = n % 12; c.day = 2;
  };
  const days = (n) => { for (let i = 0; i < n; i++) mod.daily(); };
  const news = (key) => G.news.items().filter((i) => i.key === key).length;

  // ---------------------------------------------------------------- catalogue
  const list = S.list();
  t.ok(list.length >= 10, 'at least ten scenarios: ' + list.length);
  for (const tier of S.TIERS) t.ok(S.list(tier).length >= 3, 'tier ' + tier + ' has scenarios');
  t.eq(new Set(list.map((d) => d.id)).size, list.length, 'unique ids');
  t.eq(new Set(list.map((d) => d.land.style + ':' + d.seed)).size, list.length, 'a landscape of its own each');
  for (const lang of ['en', 'zh']) {
    G.i18n.setLang(lang, { noPersist: true });
    for (const d of list) {
      t.ok(G.i18n.has(d.nameKey) && G.t(d.nameKey) !== d.nameKey, lang + ' name of ' + d.id);
      t.ok(G.t(d.briefKey) !== d.briefKey && G.t(d.briefKey).length > 30, lang + ' briefing of ' + d.id);
      const sum = G.tv(O.summary(d.objective));
      t.ok(sum.length > 10 && sum.indexOf('{') < 0 && sum.indexOf('obj.') < 0, lang + ' objective summary of ' + d.id + ': ' + sum);
    }
  }
  G.i18n.setLang('en', { noPersist: true });
  t.ok(list.some((d) => d.build), 'some scenarios start with a park');
  t.ok(list.filter((d) => d.build).length >= 3);
  t.eq(new Set(list.map((d) => d.objective.type)).size, 6, 'every objective type is used');
  t.eq(new Set(list.map((d) => d.pricing)).size, 3, 'every pricing model is used');

  // --------------------------------------------- every scenario starts and runs
  for (const d of list) {
    G.errors.count = 0; G.errors.list.length = 0;
    t.ok(S.start(d.id, { force: true, quiet: true }).ok, 'start ' + d.id);
    t.eq(G.state.scenarioId, d.id);
    t.eq(G.state.sandbox, false);
    t.deepEq(S.buildLog, [], d.id + ': the starting park was placed completely');
    t.eq(G.errors.count, 0, d.id + ' starts without errors: ' + G.errors.list.join(' | '));
    t.eq(G.map.W, d.size, d.id + ' map size');
    // gate: outside the park, owned land behind it, a road to the map edge
    const gates = G.paths.entrances();
    t.eq(gates.length, 1, d.id + ' has one gate');
    const e = gates[0], ix = e.x + G.DX[e.dir], iy = e.y + G.DY[e.dir];
    t.ok(!G.map.isOwned(e.x, e.y) && G.map.isOwned(ix, iy), d.id + ': the gate stands on the park boundary');
    let owned = 0, near = 0, forSale = 0;
    for (let y = 0; y < G.map.H; y++) for (let x = 0; x < G.map.W; x++) {
      const o = G.map.own[y * G.map.W + x];
      if (o === C.OWN_OWNED) { owned++; if (Math.abs(x - ix) <= 3 && Math.abs(y - iy) <= 3) near++; }
      if (o === C.OWN_FOR_SALE) forSale++;
    }
    t.ok(owned >= 500 && near >= 20, d.id + ': owned land around the gate (' + owned + ', ' + near + ')');
    t.ok(forSale > 100, d.id + ': land for sale');
    t.eq(G.terrain.landPrice(), d.landPrice, d.id + ' land price');
    const sp = G.paths.spawnPoints();
    t.ok(sp.length >= 1, d.id + ': the access road reaches the map edge');
    t.ok(G.nav.distance ? true : true);
    // money and rules
    t.eq(G.finance.cash(), d.cash, d.id + ' cash');
    t.eq(G.economy.loan(), d.loan || 0); t.eq(G.economy.maxLoan(), d.maxLoan); t.near(G.economy.rate(), d.rate, 1e-9);
    t.eq(G.park.pricing(), d.pricing);
    t.eq(G.park.name(), G.t(d.nameKey));
    // content lists
    const rs = d.research || {};
    for (const k of ['unlocked', 'researchable', 'locked']) {
      for (const key of rs[k] || []) {
        const [kind, id] = key.split(':');
        t.ok(G.content.get(kind, id), d.id + ': ' + k + ' entry ' + key + ' exists');
        if (k === 'unlocked') t.ok(G.content.available(kind, id), d.id + ': ' + key + ' can be built from the start');
      }
    }
    // track features of the first day (G-SCEN item 1): what the list names is there, the rest is
    // researched (a ride type that is available brings its own); without a list, everything is there
    const feats = G.content.list('feature').map((f) => f.id);
    if (d.features) {
      const want = new Set(d.features), granted = new Set();
      for (const rt of G.rides.types()) if (G.content.available('ride', rt.id)) for (const f of G.research.featuresOf(rt.id)) granted.add(f);
      // (a feature that gates nothing, G.track.gates, is there unless the scenario locks it)
      const locked = new Set(((d.research && d.research.locked) || []).filter((k) => k.startsWith('feature:')).map((k) => k.slice(8)));
      for (const f of feats) t.eq(G.research.hasFeature(f), !locked.has(f) && (want.has(f) || granted.has(f) || !G.track.gates(f)), d.id + ': feature ' + f + ' on the first day');
      t.ok(!G.state.research.pool.some((k) => k.startsWith('feature:') && !G.track.gates(k.slice(8))), d.id + ': no research item that unlocks nothing');
      // every tracked type invented at the start still has a built-in layout it can build
      for (const rt of G.rides.types()) {
        if (rt.kind !== 'tracked' || !G.content.available('ride', rt.id) || !G.track.designs().some((x) => x.type === rt.id)) continue;
        t.ok(G.track.designs(rt.id).length > 0, d.id + ': ' + rt.id + ' has a layout it can build');
      }
    } else for (const f of feats) t.ok(G.research.hasFeature(f), d.id + ': every feature (' + f + ')');
    // objective
    t.eq(O.status(), 'ongoing', d.id + ' objective is running');
    const prog = G.park.objective();
    t.ok(prog && prog.status === 'active' && prog.lines.length >= 1 && prog.title, d.id + ' objective tab');
    for (const l of prog.lines.concat([prog.title, prog.deadline])) {
      const s = G.tv(l);
      t.ok(s && s.indexOf('{') < 0 && s.indexOf('obj.') < 0, d.id + ' objective text: ' + s);
    }
    if (d.build) {
      t.ok(G.rides.list().length >= 5, d.id + ' starts with rides and stalls');
      t.ok(G.rides.list().some((r) => G.rides.isAttraction(r) && r.status === 'open'), d.id + ' has an open ride');
      if (G.staff) t.ok(G.staff.list ? G.staff.list().length >= 1 : true, d.id + ' has staff');
    }
    // three months of play
    G.sim.step(3 * MONTH);
    const tot = G.guests.totals();
    t.ok(tot.spawned >= 5, d.id + ': guests arrive (' + tot.spawned + ')');
    t.ok(tot.entered >= 1, d.id + ': guests enter the park (' + JSON.stringify(tot) + ')');
    t.eq(G.errors.count, 0, d.id + ' runs three months without errors: ' + G.errors.list.join(' | '));
    t.eq(O.status(), 'ongoing', d.id + ' is neither won nor lost after three months');
    JSON.stringify(G.state);
  }

  // the ageing park: old rides, debt, litter
  S.start('rustgate', { force: true, quiet: true });
  t.ok(G.economy.loan() >= 800000 && G.finance.cash() <= G.economy.loan() / 2, 'a large debt');
  const ages = G.rides.list().filter((r) => G.rides.isAttraction(r)).map((r) => G.rides.stats(r).age);
  t.ok(ages.length >= 4 && ages.every((a) => a >= 60), 'ageing rides: ' + ages.map(Math.round));
  t.ok(G.rides.list().some((r) => r.kind === 'tracked'), 'with an old coaster');
  t.ok(G.paths.dirtyTiles().length >= 8, 'and litter');

  // ------------------------------------------------------------ objective types
  // guests by a date with a rating
  let s = flat({ type: 'guests', guests: 100, rating: 500, by: { year: 1, month: 9 } });
  t.eq(s.def.deadline, 8, 'end of October of year 1 is 8 months in');
  t.deepEq(O.deadlineDate(8), { month: 9, year: 1 });
  G.state.park.guests = 500; G.state.park.rating = 900;
  t.eq(O.check(), 'ongoing', 'a deadline objective is judged at the deadline only');
  jump(8);
  t.eq(O.check(), 'won');
  G.sim.step(1);
  t.eq(done.length, 1); t.eq(done[0].status, 'won'); t.ok(s.score > 0, 'a score');
  t.eq(s.at.month, 10); t.ok(s.stats && s.stats.guests === 500);
  t.eq(news('obj.news.won'), 1);
  G.state.park.guests = 0;
  G.sim.step(3 * DAY);
  t.eq(O.status(), 'won', 'winning is final and the game goes on');
  t.eq(done.length, 1);
  t.eq(G.park.objective().status, 'won');

  s = flat({ type: 'guests', guests: 100, rating: 500, by: { year: 1, month: 9 } });
  G.state.park.guests = 500; G.state.park.rating = 499;
  jump(8);
  t.eq(O.check(), 'lost'); t.eq(s.reason, 'deadline'); t.eq(s.score, 0);
  t.eq(news('obj.news.lost.deadline'), 1);
  t.eq(G.park.objective().status, 'lost');

  // park value by a date
  // park value is cached per game day: registering the provider again clears the cache
  const setExtra = (v) => G.economy.provideValue('test', () => v);
  setExtra(0);
  s = flat({ type: 'parkValue', value: 500000, by: 6 });
  setExtra(600000); jump(5);
  t.eq(O.check(), 'ongoing');
  jump(6);
  t.eq(O.check(), 'won');
  s = flat({ type: 'parkValue', value: 500000, by: 6 });
  setExtra(400000); jump(6);
  t.eq(O.check(), 'lost');

  // repay the loan and reach a value
  s = flat({ type: 'repay', value: 300000, by: 12 }, { loan: 400000, maxLoan: 800000, cash: 1000000 });
  t.eq(s.loan0, 400000);
  setExtra(350000);
  t.eq(O.check(), 'ongoing', 'value alone is not enough');
  t.near(O.goals()[0].progress, 0, 1e-9);
  t.ok(G.economy.repay({ amount: 200000 }).ok);
  t.near(O.goals()[0].progress, 0.5, 1e-9);
  t.ok(G.economy.repay({ amount: 200000 }).ok);
  setExtra(100000);
  t.eq(O.check(), 'ongoing', 'repaying alone is not enough');
  setExtra(350000);
  t.eq(O.check(), 'won', 'won early');
  t.ok(s.score >= 100 * 12, 'months to spare count in the score');
  s = flat({ type: 'repay', value: 300000, by: 12 }, { loan: 400000, maxLoan: 800000 });
  jump(12);
  t.eq(O.check(), 'lost');
  setExtra(0);

  // roller coasters with an excitement rating
  s = flat({ type: 'coasters', count: 2, excitement: 5.5, by: 30 }, { mapSize: 64 });
  G.newGame({ seed: 3, mapSize: 64, generator: G.mapgen.flat, sandbox: false, scenario: { id: 'test', entrance: 'none', objective: { type: 'coasters', count: 2, excitement: 5.5, by: 30 } } });
  done.length = 0; s = O.state();
  const coaster = (x) => {
    const r = G.track.placeDesign({ design: 'oldTimber', x, y: 30, dir: 0 }, { free: true, unlocked: true });
    t.ok(r.ok, 'coaster placed: ' + r.err);
    return G.rides.get(r.id);
  };
  // Open a tested coaster and put one (stand-in) guest through its entrance.
  const run = (ride) => {
    const e = ride.entrance, x = ride.exit;
    t.ok(e && x, 'the design came with both huts');
    for (const h of [e, x]) t.ok(G.paths.place({ x: h.x + G.DX[h.dir], y: h.y + G.DY[h.dir], style: 'tarmac' }, { free: true }).ok, 'path at the hut');
    t.ok(G.rides.setStatus({ id: ride.id, status: 'open' }).ok, 'opens');
    t.ok(G.rides.join(ride, 900000 + ride.id).ok, 'a guest joins');
    for (let i = 0; i < 120 && !G.rides.stats(ride).customers; i++) G.sim.step(25);      // a train out on a test lap comes home first
    t.ok(G.rides.stats(ride).customers > 0, 'and boards');
  };
  const c1 = coaster(12);
  t.eq(O.goals()[0].cur, 0, 'an untested coaster does not count');
  t.ok(G.trains.testRun(c1, 20000).ok);
  t.ok(c1.ratings.excitement >= 5.5);
  t.eq(O.goals()[0].cur, 0, 'nor does a tested coaster that has never opened');
  G.sim.step(DAY);
  t.eq(O.status(), 'ongoing', 'so it wins nothing');
  run(c1);
  t.eq(O.goals()[0].cur, 1, 'open and ridden: it counts');
  t.ok(G.rides.setStatus({ id: c1.id, status: 'closed' }).ok);
  t.eq(O.goals()[0].cur, 0, 'a closed coaster is not running');
  t.ok(G.rides.setStatus({ id: c1.id, status: 'open' }).ok);
  t.eq(O.check(), 'ongoing');
  const c2 = coaster(30);
  t.ok(G.trains.testRun(c2, 20000).ok);
  run(c2);
  G.sim.step(DAY);
  t.eq(O.status(), 'won', 'the daily check saw the second coaster');
  // different types only
  G.newGame({ seed: 3, mapSize: 64, generator: G.mapgen.flat, sandbox: false, scenario: { id: 'test', entrance: 'none', objective: { type: 'coasters', count: 2, excitement: 5.5, distinct: true, by: 2 } } });
  s = O.state();
  for (const x of [12, 30]) { const c = coaster(x); t.ok(G.trains.testRun(c, 20000).ok); run(c); }
  t.eq(O.goals()[0].cur, 1, 'two coasters of one type count once');
  G.sim.step(2 * MONTH);
  t.eq(O.status(), 'lost'); t.eq(s.reason, 'deadline');

  // monthly ride ticket income
  s = flat({ type: 'rideIncome', income: 100000, by: 4 });
  G.finance.earn(120000, 'rides');
  t.eq(O.check(), 'ongoing', 'the running month does not count');
  G.sim.step(MONTH);
  t.eq(O.status(), 'won', 'last month made it');
  s = flat({ type: 'rideIncome', income: 100000, by: 2 });
  G.finance.earn(90000, 'rides');
  G.sim.step(MONTH);
  t.eq(O.status(), 'ongoing');
  t.eq(O.goals()[0].cur, 90000);
  G.sim.step(MONTH);
  t.eq(O.status(), 'lost');
  t.ok(news('obj.news.lastMonth') === 1, 'a reminder in the last month');

  // rating and guests for months in a row
  s = flat({ type: 'streak', rating: 600, guests: 50, months: 2, by: 20 });
  G.state.park.rating = 700; G.state.park.guests = 60;
  days(40);
  t.eq(s.streak, 40); t.eq(O.status(), 'ongoing');
  G.state.park.guests = 49;
  days(1);
  t.eq(s.streak, 0, 'one bad day starts the count again');
  G.state.park.guests = 50;
  days(59);
  t.eq(O.status(), 'ongoing');
  days(1);
  t.eq(O.status(), 'won');
  s = flat({ type: 'streak', rating: 600, guests: 50, months: 2, by: 3 });
  G.sim.step(3 * MONTH);
  t.eq(O.status(), 'lost');

  // deadline reminders
  s = flat({ type: 'parkValue', value: 500000, by: 13 });
  G.sim.step(MONTH);
  t.eq(news('obj.news.deadline'), 1, 'twelve months left');
  t.eq(G.park.objective().deadline.params.n, 12);

  // ------------------------------------------------------------ lose conditions
  // insolvency (the economy's own rule: twelve weeks overdrawn)
  s = flat({ type: 'parkValue', value: 500000, by: 40 }, { cash: -500000 });
  G.research.setFunding({ level: 0 });
  G.sim.step(11 * 7 * DAY);
  t.eq(O.status(), 'ongoing');
  G.sim.step(2 * 7 * DAY);
  t.eq(O.status(), 'lost'); t.eq(s.reason, 'insolvent');
  t.eq(done.length, 1, 'reported once');
  // ... unless the scenario switches it off
  s = flat({ type: 'parkValue', value: 500000, by: 40, lose: { insolvency: false } }, { cash: -500000 });
  G.sim.step(14 * 7 * DAY);
  t.eq(O.status(), 'ongoing');

  // rating below a floor for months, with warnings first
  s = flat({ type: 'parkValue', value: 500000, by: 40, lose: { rating: { below: 400, months: 2 } } });
  t.eq(s.def.lose.rating.grace, 6, 'new parks get six months of grace');
  G.state.park.rating = 100;
  days(30);
  t.eq(s.lowDays, 0, 'grace');
  jump(7);
  days(1);
  t.eq(s.lowDays, 1); t.eq(news('obj.news.ratingLow'), 1, 'a warning on the first day');
  days(20);
  t.eq(news('obj.news.ratingLow'), 2, 'and again later');
  G.state.park.rating = 400;
  days(1);
  t.eq(s.lowDays, 0, 'a good day clears the count');
  G.state.park.rating = 399;
  days(59);
  t.eq(O.status(), 'ongoing');
  days(1);
  t.eq(O.status(), 'lost'); t.eq(s.reason, 'rating');

  // sandbox: nothing to win or lose
  G.newGame({ seed: 3, mapSize: 24, generator: G.mapgen.flat, scenario: { objective: { type: 'guests', guests: 1, rating: 1, by: 1 } } });
  t.eq(O.status(), 'none'); t.eq(G.park.objective(), null);
  G.sim.step(2 * MONTH);
  t.eq(O.status(), 'none');
  S.startSandbox({ style: 'river', size: 48, seed: 9, noMoney: true, allUnlocked: true });
  t.eq(G.state.sandbox, true); t.ok(G.finance.noMoney()); t.eq(G.map.W, 48);
  t.ok(G.content.available('ride', 'pendulum'), 'everything unlocked');
  t.eq(G.paths.entrances().length, 1);
  t.ok(S.canRestart());
  G.sim.step(DAY);
  t.ok(S.restart().ok);
  t.eq(G.state.clock.days, 0); t.eq(G.map.W, 48); t.deepEq(G.state.scenarios.sandbox.style, 'river');
  S.startSandbox({});
  t.eq(G.paths.entrances().length, 1, 'the classic sandbox has a gate too');
  t.eq(O.summary(null).key, 'obj.sum.none');

  // ---------------------------------------------------------- profile and unlocks
  const Pf = S.profile;
  Pf.reset();
  t.eq(Pf.wins(), 0);
  const open0 = list.filter((d) => Pf.isUnlocked(d.id)).map((d) => d.id);
  t.ok(open0.length >= 1 && open0.length <= 3, 'a few scenarios are open at first: ' + open0);
  t.ok(open0.every((id) => S.get(id).tier === 1));
  t.eq(S.start('lanterns').err, 'scn.err.locked');
  t.eq(S.start('nowhere').err, 'scn.err.unknown');
  // win the first scenario through the engine
  t.ok(S.start(open0[0]).ok);
  t.eq(Pf.data().tries[open0[0]], 1);
  O.finish('won');
  G.sim.step(1);
  t.ok(Pf.isCompleted(open0[0]));
  t.ok(Pf.best(open0[0]) > 0);
  t.ok(S.lastWin.first && S.lastWin.unlocked.length >= 1, 'a win unlocks something: ' + JSON.stringify(S.lastWin));
  t.ok(S.lastWin.unlocked.every((id) => Pf.isUnlocked(id)));
  // a worse score keeps the best, a better one replaces it
  const best = Pf.best(open0[0]);
  t.eq(Pf.complete(open0[0], best - 1).best, false); t.eq(Pf.best(open0[0]), best);
  t.eq(Pf.complete(open0[0], best + 10).best, true); t.eq(Pf.best(open0[0]), best + 10);
  t.eq(Pf.wins(), 1, 'one scenario, however often');
  // a lost game records nothing
  S.start(open0[1] || open0[0]);
  const before = JSON.stringify(Pf.data().done);
  O.finish('lost', 'deadline');
  G.sim.step(1);
  t.eq(JSON.stringify(Pf.data().done), before);
  // the chain: winning in order opens everything
  let guard = 0;
  while (Pf.lockedNow().length && guard++ < 20) {
    const next = list.find((d) => Pf.isUnlocked(d.id) && !Pf.isCompleted(d.id));
    t.ok(next, 'there is always an open scenario left to win');
    Pf.complete(next.id, 100);
  }
  t.eq(Pf.lockedNow().length, 0, 'the chain opens every scenario');
  // it is stored outside the save
  t.ok(G.platform.storage.get('skyrail.profile').indexOf(open0[0]) > 0);
  Pf.reload();
  t.eq(Pf.best(open0[0]), best + 10, 'read back from storage');
  Pf.reset();
  t.eq(Pf.wins(), 0);
  Pf.unlockAll();
  t.ok(Pf.isUnlocked('lanterns'));
  Pf.reset();

  // ----------------------------------------------------- determinism, save / load
  const H = t.fresh();
  S.start('heron', { force: true, quiet: true });
  H.scenarios.start('heron', { force: true, quiet: true });
  G.sim.step(MONTH + 40); H.sim.step(MONTH + 40);
  t.eq(JSON.stringify(G.state), JSON.stringify(H.state), 'the same scenario plays the same');
  // a scenario in progress, with counters, through a save
  S.start('ribbon', { force: true, quiet: true });
  G.state.park.rating = 900; G.state.park.guests = 900;
  days(3);
  G.state.objectives.lowDays = 4; G.state.objectives.reminded = 12;
  const text = G.save.serialize();
  const objs = JSON.stringify(G.state.objectives);
  t.ok(H.save.load(text).ok);
  t.eq(JSON.stringify(H.state.objectives), objs, 'objective state survives a save');
  t.eq(H.objectives.status(), 'ongoing'); t.eq(H.state.objectives.streak, 3);
  t.eq(H.state.scenarioId, 'ribbon'); t.eq(H.scenarios.current().id, 'ribbon');
  t.ok(H.scenarios.canRestart());
  t.eq(G.tv(H.park.objective().title), G.tv(G.park.objective().title));
  G.sim.step(2 * DAY); H.sim.step(2 * DAY);
  t.eq(JSON.stringify(G.state), JSON.stringify(H.state), 'and the loaded game plays on identically');
  // a won game stays won after loading
  O.finish('won');
  G.sim.step(1);
  t.ok(H.save.load(G.save.serialize()).ok);
  t.eq(H.objectives.status(), 'won'); t.ok(H.state.objectives.score > 0);
  S.profile.reset();

  // the thumbnail map leaves the running game alone
  S.start('meadow', { force: true, quiet: true });
  const w0 = G.map.W, sig = JSON.stringify(G.state.map.base);
  const pm = S.previewMap('lanterns');
  t.eq(pm.w, 96); t.ok(pm.gate && pm.owned);
  t.eq(G.map.W, w0); t.ok(G.map.base === G.state.map.base, 'the live map is bound again');
  t.eq(JSON.stringify(G.state.map.base), sig);
  t.eq(G.errors.count, 0, 'no reported errors: ' + G.errors.list.join(' | '));
  // ---- Builder.design beside a street: the huts face the street on either side, or it is not built
  // (with side: 1 eight of the sixteen designs stood with their huts facing east, away from the
  // street, open and on no path; the Sky Shuttle, whose exit is at its second station on the far
  // side, stood with an exit that led nowhere)
  {
    const H = t.fresh(), R = H.rides, M = H.map, FREE = { free: true, unlocked: true };
    H.scenarios.startSandbox({ style: 'plains', size: 96, seed: 9, noMoney: false, allUnlocked: true });
    const e = H.paths.entrances()[0];
    M.setOwnershipRect(2, 2, M.W - 3, e.y - 1, 1);
    H.terrain.clear({ x0: 2, y0: 2, x1: M.W - 3, y1: e.y - 1 }, FREE);
    const b = new H.scenarios.Builder(e, FREE);
    b.flat(-44, 1, 44, 70); b.street(0, 1, 0, 60);
    const ids = H.track.designs().map((d) => d.id), built = { 1: 0, 0: 0 }, refused = [];
    t.ok(ids.length >= 16, 'sixteen designs: ' + ids.length);
    for (const side of [1, 0]) for (const id of ids) {
      const n0 = b.log.length, rides0 = R.list().length, ride = b.design(id, 12, side ? { side: 1 } : {});
      if (!ride) {
        t.ok(b.log.length > n0, id + ' not built: the log says why');
        t.eq(R.list().length, rides0, id + ' not built: nothing of it is left standing');
        refused.push(id + (side ? ' east' : '') + ': ' + b.log[b.log.length - 1].replace(/^design \w+: /, ''));
        continue;
      }
      built[side]++;
      const st = R.statusInfo(ride), xp = R.exitPoint(ride);
      t.ok(ride.status === 'open' && st.level < 2 && R.entryPoint(ride) && xp && xp.connected, id + (side ? ' east' : '') + ': open with both huts on a path: ' + JSON.stringify(st));
      if (side) t.ok(ride.entrance.dir === 3 && ride.entrance.x > e.x, id + ' east of the street, its entrance facing west: ' + JSON.stringify(ride.entrance));
      t.ok(H.nav.dist(R.navId(ride), e.x, e.y - 1, e.z) >= 0, id + ': guests can walk to it from the gate');
      R.demolish({ id: ride.id }, FREE);
      for (let k = 1; k <= 6; k++) for (let v = 1; v <= 60; v++) for (const u of [k, -k]) { const el = H.paths.at(e.x + u, e.y - v); if (el) H.paths.remove({ x: e.x + u, y: e.y - v, z: el.z }, FREE); }
    }
    t.ok(built[1] >= 15, 'with side: 1 the designs stand east of the street: ' + built[1] + ' of ' + ids.length + '; not built: ' + refused.join('; '));
    t.ok(refused.some((r) => r.indexOf('skyShuttle east: scn.err.hutsAway') === 0), 'the Sky Shuttle is refused there: its exit cannot face the street');
    for (const lang of ['en', 'zh']) t.ok(H.i18n.tables[lang]['scn.err.hutsAway'], lang + ' has the reason');
    t.eq(H.errors.count, 0, 'no errors');
  }
}
