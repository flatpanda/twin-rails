// Regressions pinned by the verification pass over the three reviews
// (verify-integrate): what the re-run repro steps still found, and review
// fixes that had no test of their own.
const must = (r, what) => { if (!r || !r.ok) throw new Error(what + ': ' + (r && r.err)); return r; };

export default async function (G, t) {
  const R = G.rides, T = G.track, TR = G.trains;

  // ---- review-journey 5 and its kind ("1 days ago"): a word that follows a number has two forms
  {
    G.i18n.add({ en: { 'vi.t.days': '{n} {n:day|days} left', 'vi.t.two': '{a} {a:ride|rides}, {b} {b:shop|shops}' }, zh: { 'vi.t.days': '剩余 {n} 天', 'vi.t.two': '{a} 座设施，{b} 家商店' } });
    const lang = G.i18n.lang;
    G.i18n.setLang('en', { noPersist: true });
    t.eq(G.t('vi.t.days', { n: 1 }), '1 day left');
    t.eq(G.t('vi.t.days', { n: 2 }), '2 days left');
    t.eq(G.t('vi.t.days', { n: 0 }), '0 days left');
    t.eq(G.t('vi.t.days', { n: '1' }), '1 day left', 'a number handed over as text');
    t.eq(G.t('vi.t.days', { n: '1,001' }), '1,001 days left');
    t.eq(G.t('vi.t.two', { a: 1, b: 3 }), '1 ride, 3 shops');
    t.eq(G.t('obj.news.deadline', { n: 1 }), '1 month left to meet the park objective.');
    t.eq(G.t('obj.sum.coasters', { n: 1, ex: 6 }), 'Run 1 roller coaster with an excitement rating of 6 or more');
    t.eq(G.t('obj.sum.coasters', { n: 3, ex: 6 }), 'Run 3 roller coasters, each with an excitement rating of 6 or more');
    t.eq(G.t('obj.goal.streak', { n: 3, cur: 1, days: 1 }), '3 months in a row (so far 1 month and 1 day)');
    G.i18n.setLang('zh', { noPersist: true });
    t.eq(G.t('vi.t.days', { n: 1 }), '剩余 1 天');
    // no English form marker may leak into any string of either language once the numbers are in
    for (const l of ['en', 'zh']) {
      G.i18n.setLang(l, { noPersist: true });
      const leaks = Object.keys(G.i18n.tables.en).filter((k) => /[{|}]/.test(G.t(k, new Proxy({}, { get: () => 2, has: () => true }))));
      t.eq(leaks.length, 0, l + ': strings with a brace or bar left after substitution: ' + leaks.slice(0, 6).join(', '));
    }
    G.i18n.setLang(lang, { noPersist: true });
  }

  // ---- an award and its opposite are never in force together (seen by the completeness critic)
  {
    G.newGame({ seed: 3, mapSize: 32, generator: G.mapgen.flat, sandbox: true });
    const ids = () => G.awards.active().map((a) => a.id).sort().join();
    G.awards.grant('tidiest'); G.awards.grant('bestFood');
    t.eq(ids(), 'bestFood,tidiest');
    G.awards.grant('untidiest');
    t.eq(ids(), 'bestFood,untidiest', 'the untidy award replaces the tidy one');
    G.awards.grant('tidiest');
    t.eq(ids(), 'bestFood,tidiest', 'and the other way round');
    G.awards.grant('worstFood'); G.awards.grant('disappointing'); G.awards.grant('topRated');
    t.eq(ids(), 'tidiest,topRated,worstFood');
    t.eq(G.awards.history().length, 7, 'the history keeps them all');
  }

  // ---- review-sim 9: "no value" is not a price of nothing
  {
    G.newGame({ seed: 3, mapSize: 32, generator: G.mapgen.flat, sandbox: true });
    must(G.park.setEntryFee({ fee: 300 }), 'fee');
    for (const bad of [null, undefined, '300', NaN, -1, {}]) {
      t.eq(G.park.setEntryFee({ fee: bad }).err, 'err.badValue', 'entry fee ' + String(bad) + ' is refused');
    }
    t.eq(G.park.entryFee(), 300, 'and the fee stays');
    t.ok(G.park.setEntryFee({ fee: 0 }).ok && G.park.entryFee() === 0, 'a free gate has to be asked for with 0');
    must(G.economy.borrow({ amount: 100000 }), 'borrow');
    const loan = G.economy.loan();
    for (const bad of [null, undefined, '0', NaN, -5]) t.eq(G.economy.setLoan({ amount: bad }).err, 'err.badValue', 'loan ' + String(bad) + ' is refused');
    t.eq(G.economy.loan(), loan, 'and the loan stays');
    t.ok(G.economy.setLoan({ amount: 0 }).ok && G.economy.loan() === 0, 'repaying everything has to be asked for with 0');
  }

  // ---- found by the review-sim repro (f): a starting park is not a pile of cash.
  // Rides, stalls and track that come with a scenario were never paid for, so
  // they sell at their depreciated worth from the first day.
  for (const id of ['rustgate', 'heron', 'ribbon']) {
    must(G.scenarios.start(id, { force: true, quiet: true }), 'start ' + id);
    const rides = R.list().slice();
    t.ok(rides.length >= 5, id + ' starts with rides: ' + rides.length);
    let full = 0, worth = 0;
    for (const r of rides) {
      t.ok(R.used(r) && r.st.cust === 0, id + ': ' + r.type + ' came with the park');
      t.ok(R.refund(r) <= R.valueOf(r), id + ': ' + r.type + ' sells for no more than it is worth');
      full += r.cost; worth += R.refund(r);
    }
    t.ok(worth < full * 0.8, id + ': selling the whole park on day one brings ' + worth + ' of ' + full);
    const coaster = rides.find((r) => r.tk);
    if (coaster) {
      // piece by piece pays no more than the demolition
      const whole = R.refund(coaster), cash0 = G.finance.cash();
      if (coaster.status !== 'closed') must(R.setStatus({ id: coaster.id, status: 'closed' }), 'close');
      let n = 0;
      while (R.get(coaster.id) && n++ < 400) must(T.remove({ id: coaster.id }), 'remove piece');
      t.ok(!R.get(coaster.id), id + ': the coaster is gone after ' + n + ' pieces');
      t.ok(G.finance.cash() - cash0 <= whole * 1.02 + 100, id + ': piece by piece pays ' + (G.finance.cash() - cash0) + ', demolishing ' + whole);
    }
    // what the player builds himself is still his to undo at no loss
    const type = R.types().find((d) => d.kind === 'flat' && G.content.available('ride', d.id));
    let own = null;
    for (let y = 2; y < G.map.H - 6 && !own; y++) for (let x = 2; x < G.map.W - 6 && !own; x++) {
      const r = R.build({ type: type.id, x, y, dir: 0 });
      if (r.ok) own = R.get(r.id);
    }
    if (own) t.ok(!R.used(own) && R.refund(own) === own.cost, id + ': a ride the player builds refunds in full until it is ridden');
    else t.ok(id !== 'rustgate', id + ': no room or money for a ride of the player (fine outside rustgate)');
  }

  // ---- review-coaster 5: trains that touch gently after a brake failure bump, they do not crash
  {
    G.newGame({ seed: 9, mapSize: 64, generator: G.mapgen.flat, noMoney: true });
    R.autoService = true;
    const d = must(T.placeDesign({ design: 'oldTimber', x: 20, y: 30, dir: 1 }, { unlocked: true }), 'design');
    const ride = R.get(d.id), type = R.typeOf(ride), rt = T.rt(ride), len = ride.op.cars * type.car.len;
    must(R.setOption({ id: ride.id, key: 'trains', value: 2 }), 'two trains');
    const own = R.guestHandler();
    R.setGuestHandler({ onBoard: () => true, onExit: () => {} });
    const crashes = [];
    const onCrash = (r, info) => crashes.push(info);
    G.events.on('rideCrash', onCrash);
    must(R.setStatus({ id: ride.id, status: 'testing' }), 'testing');
    const wrap = (s) => { s %= rt.L; return s < 0 ? s + rt.L : s; };
    // one train at the platform, the other out on the line
    const find = () => {
      for (let i = 0; i < 8000; i++) {
        G.sim.step(1);
        const tr = ride.tk.trains, b = tr.find((x) => x.st === 'load'), a = tr.find((x) => x.st === 'run');
        if (a && b) return { a, b };
      }
      return null;
    };
    const touch = (dv) => {
      const p = find();
      if (!p) return null;
      t.ok(R.breakDown(ride, 'brakes'), 'the brakes fail');
      p.a.s = wrap(p.b.s - len - 0.02); p.a.v = p.b.v + dv;       // right behind the standing train, closing at dv
      G.sim.step(2);
      return p;
    };
    const slow = touch(TR.CRASH_V !== undefined ? TR.CRASH_V - 1.5 : 2.5);
    t.ok(slow, 'two trains, one at the platform');
    t.eq(crashes.length, 0, 'closing at walking pace is a bump, not a disaster');
    t.ok(!ride.tk.wreck && ride.tk.trains.length === 2, 'both trains are still on the track');
    if (slow) t.ok(slow.a.v <= slow.b.v + 0.01, 'the follower is held behind the train in front: ' + slow.a.v);
    R.fix(ride);
    const fast = touch(9);
    t.ok(fast, 'the same situation again');
    t.eq(crashes.length, 1, 'closing at speed is a crash');
    t.ok(!!ride.tk.wreck, 'and leaves a wreck');
    G.events.off('rideCrash', onCrash);
    R.setGuestHandler(own);
  }

  // ---- a coaster opened without a test run rates itself: one empty lap, then the measured ratings
  {
    G.newGame({ seed: 9, mapSize: 64, generator: G.mapgen.flat, noMoney: true });
    R.autoService = true;
    const d = must(T.placeDesign({ design: 'firstLoop', x: 20, y: 30, dir: 1 }, { unlocked: true }), 'design');
    const ride = R.get(d.id), type = R.typeOf(ride);
    t.ok(!ride.tk.meas && !ride.tested, 'never run');
    const before = ride.ratings.excitement;
    must(R.setStatus({ id: ride.id, status: 'open' }), 'open untested');
    G.sim.step(60 * 30);
    t.ok(ride.tk.meas && ride.tested, 'a lap was measured although nobody queued');
    t.ok(ride.ratings.excitement > before + 1, 'the ride has its own ratings now: ' + before + ' -> ' + ride.ratings.excitement);
    t.eq(ride.status, 'open', 'and stays open');
    const laps = ride.st.cycles;
    G.sim.step(60 * 30);
    t.ok(ride.st.cycles <= laps + 1 && ride.tk.trains[0].st === 'load', 'no more empty laps after that: ' + laps + ' -> ' + ride.st.cycles);
    t.ok(type.rate && Math.abs(before / type.rate.e - 1) < 0.25, 'before the lap it had the provisional value of its type');
  }

  // ---- a coaster objective does not come and go with the rain
  {
    G.newGame({ seed: 3, mapSize: 64, generator: G.mapgen.flat, sandbox: false, scenario: { id: 'test', entrance: 'none', objective: { type: 'coasters', count: 1, excitement: 5.5, by: 30 } } });
    R.autoService = true;
    G.weather.setFixed('sunny');
    const d = must(T.placeDesign({ design: 'oldTimber', x: 12, y: 30, dir: 0 }, { free: true, unlocked: true }), 'design');
    const ride = R.get(d.id);
    must(TR.testRun(ride, 20000), 'test run');
    for (const h of [ride.entrance, ride.exit]) must(G.paths.place({ x: h.x + G.DX[h.dir], y: h.y + G.DY[h.dir], style: 'tarmac' }, { free: true }), 'path at the hut');
    must(R.setStatus({ id: ride.id, status: 'open' }), 'open');
    must(R.join(ride, 900001), 'join');
    for (let i = 0; i < 120 && !R.stats(ride).customers; i++) G.sim.step(25);
    R.computeRatings(ride);
    const dry = ride.ratings.excitement;
    t.ok(dry >= 5.5 && G.objectives.goals()[0].cur === 1, 'counted in the sun at ' + dry);
    G.weather.setFixed('storm');
    G.sim.step(400);
    R.computeRatings(ride);
    t.ok(ride.ratings.excitement < dry - 0.5, 'a storm takes the fun out of an open-air coaster: ' + ride.ratings.excitement);
    t.ok(Math.abs(ride.mods.fair - dry) < 0.05, 'its fair-weather rating is kept beside it: ' + ride.mods.fair);
    t.eq(G.objectives.goals()[0].cur, 1, 'and it still counts towards the objective');
    G.weather.setFixed(null);
  }
}
