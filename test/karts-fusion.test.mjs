// Go-kart races with overtaking (track G-KARTS, A10 in docs/fusion-ports.md,
// src/47-trains.js "go-kart races"): the grid two abreast, a race that starts
// all karts together and ends with its winner, overtakes through the other
// lane, lap and race stats, free laps (continuous mode), the grid limit,
// the mode switch, determinism and the save round trip (with a save from
// before the races).
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains;
  const U = { unlocked: true };
  const newGame = (g) => {
    g.newGame({ seed: 17, mapSize: 64, generator: g.mapgen.flat, noMoney: true });
    g.rides.autoService = true;
  };
  const place = (g, design, x, y) => {
    const r = g.track.placeDesign({ design, x: x === undefined ? 20 : x, y: y === undefined ? 30 : y, dir: 1 }, U);
    if (!r.ok) throw new Error('placeDesign ' + JSON.stringify(design) + ': ' + r.err);
    return g.rides.get(r.id);
  };
  // Guests as plain ids, a queue of up to `q` topped up every tick (no queue line here).
  const feeder = (g, ride, q, first) => {
    let next = first || 1000;
    const f = () => { while (ride.status === 'open' && !ride.broken && ride.queue.length < q) { ride.queue.push(next++); ride.queueT.push(g.state.clock.tick); } };
    f.next = () => next;
    return f;
  };
  const fwd = (a, b, L) => { const d = (b - a) % L; return d < 0 ? d + L : d; };
  const sdiff = (a, b, L) => { const d = fwd(a, b, L); return d > L / 2 ? d - L : d; };

  // ---------------------------------------------- a new kart track runs free laps until it is set to race
  newGame(G);
  const type = R.type('goKarts');
  t.ok(type.race, 'go-karts race');
  const ride = place(G, 'hairpinCircuit');
  const rt = T.rt(ride), L = rt.L, len = type.car.len;
  t.eq(ride.op.mode, 'continuous', 'a new kart track runs free laps, as before');
  t.deepEq(R.options(ride).mode.values, ['race', 'continuous']);
  t.eq(TR.raceTicks(ride), 0, 'free laps hold nobody up');
  t.ok(R.setOption({ id: ride.id, key: 'mode', value: 'race' }).ok, 'set to race');
  t.ok(TR.raceTicks(ride) > 30 * 40, 'a race of two laps takes about a minute: ' + TR.raceTicks(ride));
  t.eq(ride.op.trains, 6, 'the standard field of six karts');
  const info0 = TR.raceInfo(ride);
  t.eq(info0.mode, 'race'); t.eq(info0.grid, 8, 'four rows of two on four platform tiles'); t.eq(info0.races, 0); t.eq(info0.last, null);
  t.eq(TR.raceInfo(place(G, 'countryLane', 20, 50)), null, 'a car ride does not race');
  for (const lang of ['en', 'zh']) {
    G.i18n.setLang(lang, { noPersist: true });
    for (const k of ['ride.op.mode.race', 'ride.op.mode.continuous', 'track.err.closeForMode']) t.ok(G.t(k) !== k && G.t(k).length > 1, k + ' in ' + lang);
  }
  G.i18n.setLang('en', { noPersist: true });

  // ---------------------------------------------- the grid
  const won = [];
  G.events.on('kartRaceWon', (r, last) => {
    if (r !== ride) return;
    const trs = r.tk.trains, w = trs[last.w];
    // the winner has just crossed the line after its laps; nobody else has done them
    won.push({ last: Object.assign({}, last), lapW: w.lap, others: trs.filter((x) => x !== w && x.lap >= r.op.laps).length, s: w.s });
  });
  t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
  G.sim.step(1);
  const grid = ride.tk.trains;
  t.eq(grid.length, 6);
  t.ok(grid.every((x) => x.st === 'load'), 'every kart waits on the platform');
  for (let k = 0; k < 6; k++) {
    t.eq(grid[k].ln, k & 1 ? 1 : -1, 'kart ' + k + ' stands in lane ' + (k & 1 ? '+1' : '-1'));
    t.near(fwd(grid[k].s, rt.holds[0].s, L), (k >> 1) * (len + TR.GAP), 1e-6, 'kart ' + k + ' in row ' + (k >> 1));
  }

  // ---------------------------------------------- racing: everybody starts together, overtakes, a winner
  const out = [];
  let boarded = 0;
  R.setGuestHandler({ onBoard: () => { boarded++; return true; }, onExit: (id, r, info) => out.push(info.reason) });
  const feed = feeder(G, ride, 12);
  let starts = 0, together = 0, abreast = 0, laneChanges = 0, touch = 1e9, prevRun = 0, homeWhileRacing = 0;
  for (let i = 0; i < 30 * 60 * 6; i++) {
    feed();
    const before = ride.tk.trains.map((x) => x.st);
    G.sim.step(1);
    const trs = ride.tk.trains, run = trs.filter((x) => x.st === 'run').length;
    if (prevRun === 0 && run > 0) { starts++; if (run === trs.length && before.every((x) => x === 'load')) together++; }
    prevRun = run;
    for (let a = 0; a < trs.length; a++) {
      if (trs[a].ln !== -1 && trs[a].ln !== 1) laneChanges++;
      for (let b = a + 1; b < trs.length; b++) {
        if (trs[a].st !== 'run' || trs[b].st !== 'run') continue;
        const d = sdiff(trs[a].s, trs[b].s, L);
        if (Math.abs(d) < len && Math.abs(trs[a].ln - trs[b].ln) >= 1.5 && trs[a].v > 2 && trs[b].v > 2) abreast++;
        if (Math.abs(trs[a].ln - trs[b].ln) < 1.5) touch = Math.min(touch, Math.abs(d) - len);
      }
    }
    // (once a race has a winner the others end it at the line: nobody parks while the race is still open)
    if (ride.tk.kr && ride.tk.kr.cur && trs.some((x) => x.st === 'load') && run) homeWhileRacing++;
  }
  const info = TR.raceInfo(ride), kr = ride.tk.kr;
  t.ok(starts >= 4 && together === starts, 'every race starts with the whole field at once: ' + together + ' of ' + starts);
  t.ok(info.races >= 4 && info.finished >= 4, 'races run and finished: ' + info.races + ', ' + info.finished);
  t.eq(won.length, kr.done, 'each finished race had one winner');
  t.ok(won.every((w) => w.lapW === ride.op.laps && w.others === 0), 'the winner is the first kart over the line after its laps');
  t.ok(won.every((w) => w.s < 8), 'it wins at the line');
  t.eq(homeWhileRacing, 0, 'no kart parks before a race has its winner');
  t.ok(info.overtakes >= 4, 'karts overtake: ' + info.overtakes);
  t.ok(won.some((w) => w.last.ov > 0), 'a race with an overtake in it');
  t.ok(laneChanges > 0 && abreast > 0, 'karts change lanes and run side by side: ' + abreast + ' ticks abreast');
  t.ok(touch > 0.3, 'karts in one lane keep their distance: ' + touch.toFixed(2));
  // the stats
  const lap = ride.tk.meas.time;
  t.ok(info.bestLap > 0.7 * lap && info.bestLap < 1.3 * lap, 'the best lap ' + info.bestLap + ' s is a lap: ' + lap + ' s');
  t.ok(info.last.t > ride.op.laps * 0.8 * info.bestLap && info.last.t < ride.op.laps * 2 * lap, 'the winning time is about two laps: ' + info.last.t + ' s');
  t.ok(info.last.winner >= 0 && info.last.winner < 6 && info.last.guest > 0, 'the winner is a kart with its driver');
  t.ok(info.last.bestLap >= info.bestLap);
  t.ok(new Set(won.map((w) => w.last.w)).size >= 2, 'the same kart does not win every race: ' + won.map((w) => w.last.w).join(' '));
  t.ok(boarded > 20, 'guests boarded: ' + boarded);
  // a race under way says who leads
  for (let i = 0; i < 4000 && !(ride.tk.kr.cur && ride.tk.trains.some((x) => x.lap >= 1)); i++) { feed(); G.sim.step(1); }
  const cur = TR.raceInfo(ride).cur;
  t.ok(cur && cur.leader >= 0 && cur.lap === 2 && cur.laps === 2 && cur.t > 0, 'a race under way: ' + JSON.stringify(cur));

  // ---------------------------------------------- the mode is set while the karts are home
  t.eq(R.setOption({ id: ride.id, key: 'mode', value: 'continuous' }).err, 'track.err.closeForMode');
  t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
  for (let i = 0; i < 6000 && ride.riders.length; i++) G.sim.step(1);
  G.sim.step(2);
  t.eq(ride.riders.length, 0); t.ok(out.length === boarded && out.every((x) => x === 'done' || x === 'closed'), 'every driver came home');
  t.ok(R.setOption({ id: ride.id, key: 'mode', value: 'continuous' }).ok);
  t.ok(ride.tk.trains.every((x) => x.ln === undefined), 'free laps: one file down the middle, as before');

  // ---------------------------------------------- free laps: one by one in single file, no races
  const kr0 = JSON.stringify(ride.tk.kr);
  t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
  let lone = 0;
  prevRun = 0;
  for (let i = 0; i < 30 * 60 * 3; i++) {
    feed();
    G.sim.step(1);
    const run = ride.tk.trains.filter((x) => x.st === 'run').length;
    if (run === prevRun + 1) lone++;
    prevRun = run;
  }
  t.ok(lone >= 6, 'karts leave one at a time: ' + lone);
  t.eq(JSON.stringify(ride.tk.kr), kr0, 'no race is started and no stat moves');
  t.ok(ride.tk.trains.every((x) => x.ln === undefined), 'nobody changes lanes');
  R.setGuestHandler(null);

  // ---------------------------------------------- the grid holds the field: a short platform, fewer karts
  {
    newGame(G);
    const small = place(G, { type: 'goKarts', pieces: 'stn*2 s00*6 tr1 tr1 s00*8 tr1 tr1', entrance: [0, -1], exit: [1, -1] });
    t.ok(R.setOption({ id: small.id, key: 'mode', value: 'race' }).ok);
    t.eq(TR.raceInfo(small).grid, 4, 'two platform tiles: two rows');
    t.eq(TR.maxTrains(small), 4, 'no more karts than the grid holds'); t.eq(small.op.trains, 4);
    t.ok(R.setOption({ id: small.id, key: 'mode', value: 'continuous' }).ok);
    t.ok(TR.maxTrains(small) > 4, 'free laps may have more out: ' + TR.maxTrains(small));
    t.ok(TR.testRun(small, 8000).ok, 'a short track test runs in free laps');
    R.setStatus({ id: small.id, status: 'closed' }); G.sim.step(3000);
    t.ok(R.setOption({ id: small.id, key: 'trains', value: TR.maxTrains(small) }).ok);
    t.ok(R.setOption({ id: small.id, key: 'mode', value: 'race' }).ok);
    t.eq(small.op.trains, 4, 'back to races: the field fits the grid again');
    t.ok(TR.testRun(small, 8000).ok, 'and races there');
  }

  // ---------------------------------------------- determinism and the save round trip mid-race
  const run = (g, ticks) => {
    newGame(g);
    const r = place(g, 'hairpinCircuit');
    g.rides.setOption({ id: r.id, key: 'mode', value: 'race' });
    g.rides.setGuestHandler({ onBoard: () => true, onExit: () => {} });
    g.rides.setStatus({ id: r.id, status: 'open' });
    const f = feeder(g, r, 8);
    for (let i = 0; i < ticks; i++) { f(); g.sim.step(1); }
    r.feed = f;
    return r;
  };
  const A = t.fresh(), B = t.fresh();
  const ra = run(A, 5000), rb = run(B, 5000), fa = ra.feed, fb = rb.feed;
  delete ra.feed; delete rb.feed;
  t.eq(A.debug.hash(), B.debug.hash(), 'two sims race alike');
  t.deepEq(ra.tk.kr, rb.tk.kr, 'and keep the same stats');
  t.ok(ra.tk.kr.ov > 0 && ra.tk.kr.done > 0);
  // mid-race (a lane change under way if there is one), saved and loaded: the race goes on as it would have
  for (let i = 0; i < 3000 && !(ra.tk.kr.cur && ra.tk.trains.some((x) => x.ln !== x.lg)); i++) { fa(); fb(); A.sim.step(1); B.sim.step(1); }
  for (let i = 0; i < 3000 && !ra.tk.kr.cur; i++) { fa(); fb(); A.sim.step(1); B.sim.step(1); }
  t.ok(ra.tk.kr.cur, 'a race is on');
  // (the plain ids waiting in line are no guests: a loaded game drops them, so the line is emptied first)
  ra.queue.length = 0; ra.queueT.length = 0;
  const text = A.save.serialize();
  const C = t.fresh();
  t.ok(C.save.load(text).ok, 'the save loads');
  const rc = C.rides.get(ra.id);
  t.deepEq(rc.tk.kr, ra.tk.kr, 'race stats come back');
  t.deepEq(rc.tk.trains.map((x) => [x.ln, x.lg, x.le, x.fl, x.lk]), ra.tk.trains.map((x) => [x.ln, x.lg, x.le, x.fl, x.lk]), 'lanes and laps come back');
  t.eq(rc.op.mode, 'race');
  C.rides.setGuestHandler({ onBoard: () => true, onExit: () => {} });
  C.rides.autoService = true;                        // (as newGame set it in A: not part of a save)
  for (let i = 0; i < 1500; i++) { A.sim.step(1); C.sim.step(1); }
  t.eq(C.debug.hash(), A.debug.hash(), 'and it runs on exactly as before the save');
  t.deepEq(rc.tk.kr, ra.tk.kr);

  // ---------------------------------------------- a save from before the races: free laps in the pit lane
  {
    const doc = JSON.parse(A.save.serialize());
    const old = doc.state.rides.list.find((r) => r.id === ra.id);
    delete old.op.mode; delete old.tk.kr;
    for (const tr of old.tk.trains) { delete tr.ln; delete tr.lg; delete tr.le; delete tr.fl; delete tr.lk; }
    doc.state.mv = Object.assign({}, doc.state.mv); delete doc.state.mv.trains;
    const D = t.fresh();
    t.ok(D.save.load(JSON.stringify(doc)).ok, 'an older save loads');
    const rd = D.rides.get(ra.id);
    t.eq(rd.op.mode, 'continuous', 'its kart track runs free laps');
    t.ok(D.state.mv.trains >= 2, 'migrated to the current trains version');
    D.rides.setGuestHandler({ onBoard: () => true, onExit: () => {} });
    const fd = feeder(D, rd, 8);
    let ran = 0;
    for (let i = 0; i < 3000; i++) { fd(); D.sim.step(1); ran = Math.max(ran, rd.tk.trains.filter((x) => x.st === 'run').length); }
    t.ok(ran > 0 && !rd.tk.kr, 'and they run free laps');
  }
}
