// Trains on tracked rides: physics, blocks, stations, failures, measurements
// and ratings (src/47-trains.js), built-in designs (src/48-tracktypes.js).
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains;
  const U = { unlocked: true };
  const newGame = (g, o) => {
    g.newGame(Object.assign({ seed: 9, mapSize: 64, generator: g.mapgen.flat, noMoney: true }, o || {}));
    g.rides.autoService = true;    // no mechanics here: keep the self-service fallback
  };
  const place = (g, design, x, y, dir) => {
    const ds = typeof design === 'string' && g.track.design(design) ? design : design;
    const r = g.track.placeDesign({ design: ds, x: x === undefined ? 20 : x, y: y === undefined ? 30 : y, dir: dir === undefined ? 1 : dir }, U);
    if (!r.ok) throw new Error('placeDesign ' + JSON.stringify(design) + ': ' + r.err);
    return g.rides.get(r.id);
  };
  const fwd = (a, b, L) => { const d = (b - a) % L; return d < 0 ? d + L : d; };

  // ---------------------------------------------- types
  const types = R.types().filter((d) => d.kind === 'tracked');
  t.ok(types.length >= 8, 'at least eight tracked ride types: ' + types.length);
  for (const d of types) {
    t.ok(d.track && d.car && d.car.len > 0 && d.car.seats > 0 && d.pieceCost > 0 && d.maxHeight > 0, 'numbers of ' + d.id);
    t.ok(d.powered > 0 || (d.chainSpeed > 0 && d.track.chain) || (d.shuttle && d.launch[2] >= d.launch[0] && d.launch[2] <= d.launch[1]), d.id + ' moves somehow');
  }
  t.ok(types.some((d) => d.category === 'coaster' && d.research.tier === 0), 'a coaster to start with');
  t.ok(types.some((d) => d.track.special.indexOf('loop') >= 0) && types.some((d) => d.powered) && types.some((d) => d.family === 'flume'));

  // ---------------------------------------------- built-in designs: run and rate
  const RANGE = {       // [excitement lo, hi, intensity lo, hi, nausea lo, hi]
    pebbleRun: [2, 5, 1.5, 4.5, 0.8, 3], oldTimber: [5, 8.5, 4, 8, 2, 5], firstLoop: [6, 9.5, 5.5, 9.5, 3, 6.5],
    millRace: [3.5, 6.5, 1.2, 4, 0.5, 2.5], parkLine: [1, 3, 0.1, 1, 0.05, 0.8],
    weathercock: [6.5, 9, 6.5, 8, 3.2, 4.5],
  };
  const MORE = new Set(G.trackTypesMore ? G.trackTypesMore.designs.map((d) => d.id) : []);
  for (const ds of T.designs()) {
    newGame(G);
    const ride = place(G, ds.id), type = R.typeOf(ride), rt = T.rt(ride);
    t.ok(!ride.tk.meas && Math.abs(ride.ratings.excitement / type.rate.e - 1) < 0.2, 'provisional ratings before the first lap');
    const r = TR.testRun(ride, 8000);
    t.ok(r.ok, ds.id + ' completes a test lap: ' + r.err + ' ' + ride.tk.fail);
    const m = ride.tk.meas, q = ride.ratings, lim = RANGE[ds.id];
    t.near(m.len, rt.L, 0.51); t.ok(m.time > 15 && m.time < 120, ds.id + ' time ' + m.time);
    t.ok(m.vmax >= m.vavg && m.vavg > 0);
    // (the layouts of the ported types, 49-tracktypes-more.js, list their inversions in their stats)
    t.eq(m.inv, MORE.has(ds.id) ? ds.stats.inv : ds.id === 'firstLoop' || ds.id === 'thereAndBack' || ds.id === 'brambleTwist' ? 2 : ds.id === 'ringMaster' || ds.id === 'weathercock' ? 1 : 0);
    t.eq(m.c.length, 96 * 4, 'chart samples');
    if (type.powered) { t.ok(m.vmax <= type.powered * (1 + (type.speedVar || 0) / 2) + 0.05 && m.vmax >= type.powered * 0.85, ds.id + ' cruises: ' + m.vmax); t.ok(m.drops <= 1 || type.cable, ds.id + ' drops: ' + m.drops); }      // (a chairlift's cable goes over the hills at its one speed)
    else if (type.shuttle) {
      t.near(m.vmax, type.launch[2] / 3.6, 0.06, ds.id + ' reaches its launch speed and no more');
      t.ok(m.trip > rt.L && m.drops >= 2 && m.inv === 2, ds.id + ' ran out and back: ' + m.trip + ' m on ' + rt.L + ' m of track');
    } else {
      // a train never goes faster than the height it fell from allows (chain speed at the top)
      const top = Math.max(...Array.from(rt.Z)), low = Math.min(...Array.from(rt.Z));
      t.ok(m.vmax <= Math.sqrt(type.chainSpeed * type.chainSpeed + 2 * 9.81 * (top - low) * 0.8) + 0.01, ds.id + ' top speed is bounded by its drop');
      t.ok(m.drops >= 1 && m.hdrop > 4 && m.gp > 1.5, ds.id + ' has drops');
    }
    if (lim) {
      t.ok(q.excitement >= lim[0] && q.excitement <= lim[1], ds.id + ' excitement ' + q.excitement);
      t.ok(q.intensity >= lim[2] && q.intensity <= lim[3], ds.id + ' intensity ' + q.intensity);
      t.ok(q.nausea >= lim[4] && q.nausea <= lim[5], ds.id + ' nausea ' + q.nausea);
    }
    t.ok(ride.price > 0 && ride.tested, 'priced after the test');
    t.ok(R.capacity(ride) > 0 && R.capacityPerHour(ride) > 0);
    // testing keeps lapping: trains come back to the station every time
    const c0 = ride.st.cycles;
    G.sim.step(Math.round(m.time * 30 * 2.5));
    t.ok(ride.st.cycles >= c0 + 1, ds.id + ' keeps running laps');
    if (ride.broken) R.fix(ride);                 // (a slow ride may break down by chance during a long test)
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    G.sim.step(2);
    t.eq(ride.tk.trains[0].st, 'idle'); t.eq(ride.ph, 'idle');
  }

  // ---------------------------------------------- energy: nothing is gained without a drop or a lift
  {
    newGame(G);
    const ride = place(G, 'oldTimber'), rt = T.rt(ride), type = R.typeOf(ride), clen = type.car.len, cars = ride.op.cars;
    R.setStatus({ id: ride.id, status: 'testing' });
    const tr = ride.tk.trains[0];
    let e0 = null, worst = -1e9, free = 0;
    for (let i = 0; i < 2500; i++) {
      G.sim.step(1);
      let z = 0, driven = false;
      for (let c = 0; c < cars; c++) {
        const k = T.segAt(rt, fwd(0, tr.s - (c + 0.5) * clen, rt.L)), pp = rt.P[rt.PI[k]];
        z += rt.Z[k] / cars;
        if ((pp.fl & 1) || pp.def.special) driven = true;
      }
      const e = tr.v * tr.v / 2 + 9.81 * z * 0.8;       // J per kg
      if (driven || tr.st !== 'run') { e0 = null; continue; }
      if (e0 === null) { e0 = e; continue; }
      free++;
      worst = Math.max(worst, e - e0);                  // gain since the train was last pushed
    }
    t.ok(free > 300, 'the train coasted for a while: ' + free);
    t.ok(worst < 2.5, 'coasting never gains energy (worst ' + worst.toFixed(2) + ' J/kg, the sampling of z allows a little)');
  }

  // ---------------------------------------------- stalls
  {
    newGame(G);
    // level circuit without a lift: the train rolls out of the station and stops
    const flat = place(G, { type: 'pocketCoaster', pieces: 'stn*3 s00*5 tr3 tr3 s00*8 tr3 tr3' });
    const r = TR.testRun(flat, 3000);
    t.eq(r.err, 'track.err.testFailed'); t.eq(flat.tk.fail, 'stall'); t.eq(flat.status, 'closed', 'a stalled test closes the ride');
    t.eq(flat.tk.trains[0].st, 'idle'); t.near(flat.tk.trains[0].s, T.rt(flat).holds[0].s, 1e-9, 'the train is back in the station');
    t.ok(G.news.list ? true : true);
    // a hill higher than the lift: the train rolls back into the valley
    const hill = place(G, { type: 'timberCoaster', pieces: 'stn*4 s0u+ suu+*2 su0+ s0d sdd*2 sd0 s0u suu*4 su0 s0d sdd*4 sd0 tl3 tl3 s00*24 tl3 tl3' }, 20, 45);
    t.eq(TR.testRun(hill, 4000).err, 'track.err.testFailed'); t.eq(hill.tk.fail, 'stall');
    // open with riders on board: a stall is a breakdown and the riders are let out
    // (the ride has no queue tiles, so the next queue check sends whoever has not boarded yet away: count
    // those who did board, which depends on where in its round of checks the ride is)
    const exits = [];
    let boarded = 0;
    R.setGuestHandler({ onBoard: () => { boarded++; return true; }, onExit: (id, ride, info) => exits.push(info.reason) });
    hill.tk.meas = null;
    t.ok(R.setStatus({ id: hill.id, status: 'open' }).ok);
    for (let i = 1; i <= 6; i++) { hill.queue.push(1000 + i); hill.queueT.push(G.state.clock.tick); }
    for (let i = 0; i < 3000 && !hill.broken; i++) G.sim.step(1);
    t.eq(R.statusOf(hill), 'broken'); t.eq(hill.broken.kind, 'safety'); t.eq(hill.riders.length, 0);
    t.ok(boarded >= 3, 'riders boarded: ' + boarded); t.eq(exits.length, boarded); t.ok(exits.every((x) => x === 'breakdown'));
    R.fix(hill);
    t.eq(hill.broken, null); t.eq(hill.tk.trains[0].st, 'load', 'trains are reset by the repair');
    R.setGuestHandler(null);
  }

  // ---------------------------------------------- several trains: blocks, stations, guests
  {
    newGame(G);
    const ride = place(G, 'oldTimber'), rt = T.rt(ride), type = R.typeOf(ride);
    t.eq(TR.maxTrains(ride), 3, 'station, lift and two brake runs make room for three trains');
    t.eq(R.options(ride).trains.max, 3); t.ok(R.options(ride).cars.max >= 5);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 3 }).ok);
    t.ok(R.setOption({ id: ride.id, key: 'cars', value: 4 }).ok);
    const log = { board: 0, exit: [], paid: 0 };
    R.setGuestHandler({ onBoard: (id, r, price) => { log.board++; log.paid += price; return true; }, onExit: (id, r, info) => log.exit.push(info.reason) });
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    t.eq(ride.tk.trains.length, 3);
    const len = 4 * type.car.len, cash = G.finance.cash();
    let next = 1, minGap = 1e9, maxOn = 0;
    for (let i = 0; i < 9000; i++) {
      if (i % 20 === 0 && ride.queue.length < 30) { ride.queue.push(next++); ride.queueT.push(G.state.clock.tick); }
      G.sim.step(1);
      const tr = ride.tk.trains;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) minGap = Math.min(minGap, fwd(tr[b].s, tr[a].s - len, rt.L));
      maxOn = Math.max(maxOn, ride.riders.length);
    }
    t.ok(minGap > 0.5, 'trains never touch: closest ' + minGap.toFixed(2) + ' m');
    t.ok(log.board > 60, 'guests boarded: ' + log.board); t.ok(maxOn > 16, 'more than one train carried riders: ' + maxOn);
    // (a chance breakdown lets the riders of the train at the platform off again)
    t.ok(log.exit.filter((x) => x === 'done').length > 40 && log.exit.every((x) => x === 'done' || x === 'breakdown'), 'riders get off: ' + JSON.stringify(log.exit.reduce((o, x) => { o[x] = (o[x] || 0) + 1; return o; }, {})));
    t.eq(log.board, log.exit.length + ride.riders.length, 'everybody is on a train or out');
    t.eq(ride.tk.trains.reduce((n, x) => n + x.n.length, 0), ride.riders.length);
    t.eq(R.stats(ride).customers, log.board); t.ok(ride.st.cycles > 8);
    // closing: trains bring their riders home, then park
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    G.sim.step(3000);
    t.eq(ride.riders.length, 0); t.eq(ride.tk.trains[0].st, 'idle');
    t.ok(log.exit.every((x) => x === 'done' || x === 'closed' || x === 'breakdown'));
    R.setGuestHandler(null);

    // powered vehicles keep their distance and share a long station (karts: those in the same lane, in both
    // kinds of run; they race two abreast, see karts-fusion.test.mjs)
    for (const mode of ['continuous', 'race']) {
      const karts = place(G, { type: 'goKarts', pieces: 'stn*4 s00*4 tr1 tr1 s00*8 tr1 tr1', entrance: [0, -1], exit: [2, -1] }, 20, mode === 'race' ? 45 : 5);
      t.ok(R.setOption({ id: karts.id, key: 'mode', value: mode }).ok);
      t.ok(R.setOption({ id: karts.id, key: 'trains', value: 6 }).ok); t.ok(R.setOption({ id: karts.id, key: 'laps', value: 2 }).ok);
      t.ok(R.setStatus({ id: karts.id, status: 'testing' }).ok);
      const kl = T.rt(karts).L, klen = R.typeOf(karts).car.len;
      let kmin = 1e9;
      for (let i = 0; i < 4000; i++) {
        G.sim.step(1);
        const tr = karts.tk.trains;
        for (let a = 0; a < tr.length; a++) {
          for (let b = 0; b < tr.length; b++) {
            if (a === b || Math.abs(tr[a].ln - tr[b].ln) >= 1.5) continue;
            const f = fwd(tr[a].s, tr[b].s, kl);
            if (f < kl / 2) kmin = Math.min(kmin, f - klen);
          }
        }
      }
      t.ok(kmin > 0.3, mode + ': karts in one lane never touch: ' + kmin.toFixed(2)); t.ok(karts.st.cycles >= 6 && karts.tk.meas, mode + ': karts ran their laps');
      R.setStatus({ id: karts.id, status: 'closed' });
    }
  }

  // ---------------------------------------------- brake failure ends in a station crash
  // Run a two-train timber coaster until its brakes fail with one train out on the course and the other in the station.
  const crashRun = (g, hooks) => {
    newGame(g);
    const ride = place(g, 'oldTimber'), rt = g.track.rt(ride), R2 = g.rides;
    R2.setOption({ id: ride.id, key: 'trains', value: 2 });
    const out = [], crashes = [];
    const own = R2.guestHandler();
    R2.setGuestHandler({ onBoard: () => true, onExit: (id, r, info) => out.push(info.reason) });
    g.events.on('rideCrash', (r, info) => crashes.push(info));
    // two onlookers: one on a path beside the station, one far away
    let near = null, far = null;
    if (hooks && g.guests && g.guests.spawnAt && g.paths) {
      const style = g.content.list('path').filter((q) => q.kind === 'path')[0].id;
      for (const [x, y] of [[22, 33], [22, 34], [50, 50], [50, 51]]) g.paths.place({ x, y, style }, { free: true });
    }
    t.ok(R2.setStatus({ id: ride.id, status: 'open' }).ok);
    let next = 1, broke = false;
    for (let i = 0; i < 12000 && !crashes.length; i++) {
      if (ride.status === 'open' && ride.queue.length < 20) { ride.queue.push(next++); ride.queueT.push(g.state.clock.tick); }
      g.sim.step(1);
      const tr = ride.tk.trains, a = tr.find((x) => x.st === 'run' && x.s > rt.holds[1].s + 30 && x.s < rt.holds[2].s0), b = tr.find((x) => x.st === 'load');
      if (!broke && a && b && a.n.length && i > 2000) {
        broke = true; t.ok(R2.breakDown(ride, 'brakes'));
        if (hooks) { near = g.guests.spawnAt(22, 33, g.map.maxZ(22, 33)); far = g.guests.spawnAt(50, 50, g.map.maxZ(50, 50)); if (near) near.hap = 80; if (far) far.hap = 80; }
      }
    }
    R2.setGuestHandler(own);
    return { ride, out, crashes, broke, near, far };
  };
  {
    const { ride, out, crashes, broke, near, far } = crashRun(G, true);
    if (near && far) {
      t.ok(near.th.some((x) => x[0] === 'sawCrash' && x[1] === ride.id) && near.hap < 80, 'a guest beside the station saw the crash and is shaken');
      t.ok(!far.th.some((x) => x[0] === 'sawCrash'), 'one at the other end of the park did not');
      for (const lang of ['en', 'zh']) { G.i18n.setLang(lang); const text = G.tv(G.guests.thought(near.th.find((x) => x[0] === 'sawCrash'))); t.ok(text.indexOf('guest.th') < 0 && text.indexOf('{') < 0, lang + ': ' + text); }
      G.i18n.setLang('en');
    }
    // (its brakes can fail, but only once it is neglected: R.brakeRisk, tested in rides-fusion)
    t.ok(R.kindOf(ride).canFailBrakes(ride, R.typeOf(ride)));
    t.eq(R.kindOf(ride).breakdownKinds(ride, R.typeOf(ride)).indexOf('brakes') >= 0, R.brakeRisk(ride));
    t.ok(broke, 'the situation came up');
    t.eq(crashes.length, 1, 'the trains collided in the station');
    t.ok(crashes[0].casualties > 0); t.eq(out.filter((x) => x === 'crash').length, crashes[0].casualties);
    // (the wreck replaces the brake failure: nothing is left for a mechanic, only the rebuild below)
    t.eq(ride.status, 'closed'); t.eq(ride.riders.length, 0); t.eq(R.statusOf(ride), 'closed'); t.eq(ride.broken, null, 'the breakdown is over');
    t.ok(G.state.news.items.some((n) => n.key === 'track.news.crash'));
    if (G.park.accidents) t.ok(G.park.accidents() > 0, 'the park rating hears about it');
    // the wreck: the cars of both trains leave the track, tumble, come down and lie still
    const wk = ride.tk.wreck, ZM = G.C.ZU_M, len = (v) => Math.hypot(v[0], v[1], v[2]);
    t.ok(wk && wk.cars.length === 2 * ride.op.cars, 'every car of the two trains is part of the wreck');
    t.eq(ride.tk.trains.length, 0, 'no train is left on the track');
    t.eq(wk.t, G.state.clock.tick - 1, 'it starts on the tick of the collision');
    const p0 = wk.cars.map((c) => c.p.slice());
    G.sim.step(12);
    t.ok(wk.cars.every((c, i) => Math.hypot(c.p[0] - p0[i][0], c.p[1] - p0[i][1]) > 0.05), 'the cars are thrown on');
    t.ok(wk.cars.some((c, i) => c.p[2] > p0[i][2] + 0.3), 'some of them into the air');
    t.ok(wk.cars.every((c) => Math.abs(len(c.t) - 1) < 1e-9 && Math.abs(len(c.u) - 1) < 1e-9 && Math.abs(c.t[0] * c.u[0] + c.t[1] * c.u[1] + c.t[2] * c.u[2]) < 1e-9), 'tumbling as rigid bodies');
    G.sim.step(TR.WRECK - 40);
    t.ok(ride.tk.wreck === wk && wk.cars.every((c) => c.r === 1) && wk.s === 1, 'all of them have come to rest');
    let onGround = 0;
    for (const c of wk.cars) {
      const gz = G.map.surfaceZ(c.p[0], c.p[1]) + TR.BODY / ZM;
      t.ok(c.p[2] >= gz - 1e-9, 'not in the ground');
      if (Math.abs(c.p[2] - gz) < 1e-9) onGround++;
      t.ok(c.t[2] === 0 && (c.u[2] === 1 || c.u[2] === 0 || c.u[2] === -1), 'on its wheels, its side or its roof');
      t.ok(c.v.every((x) => x === 0) && c.w.every((x) => x === 0));
    }
    t.ok(onGround >= wk.cars.length - 2, 'on the ground (or on another car): ' + onGround + ' of ' + wk.cars.length);
    t.ok(wk.cars.filter((c) => Math.abs(c.p[1] - 30.5) > 0.4).length >= wk.cars.length / 2, 'most of them beside the track');
    // no car lies inside another: each is two balls on its long axis, and no ball of one reaches into a ball of another
    const TMm = G.C.TILE_M, balls = (c) => [-1, 1].map((sg) => [c.p[0] * TMm + c.t[0] * sg * wk.half, c.p[1] * TMm + c.t[1] * sg * wk.half, c.p[2] * ZM + c.t[2] * sg * wk.half]);
    let closest = 1e9;
    wk.cars.forEach((a, i) => wk.cars.forEach((b, j) => { if (j > i) for (const p of balls(a)) for (const q of balls(b)) closest = Math.min(closest, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); }));
    t.ok(closest >= 2 * TR.CAR_R - 0.12, 'wrecked cars rest against each other, not inside each other: closest ' + closest.toFixed(2) + ' m');
    t.deepEq(JSON.parse(JSON.stringify(wk)), wk, 'plain numbers that survive a save');
    // the consequences: the ride has to be rebuilt before it runs again
    t.eq(R.setStatus({ id: ride.id, status: 'open' }).err, 'track.err.rebuild', 'no reopening before the rebuild');
    t.eq(R.setStatus({ id: ride.id, status: 'testing' }).err, 'track.err.rebuild', 'and no test run');
    G.sim.step(TR.WRECK * 3);
    t.ok(ride.tk.wreck === wk, 'the wreck lies there until then');
    const fee = TR.rebuildCost(ride);
    t.ok(fee >= ride.cost * 0.08 && fee <= ride.cost * 0.12, 'the rebuild costs about a tenth of the ride: ' + fee + ' of ' + ride.cost);
    t.eq(TR.rebuild({ id: ride.id }, { test: true }).cost, fee);
    t.ok(R.refund(ride) < ride.cost && T.remove({ id: ride.id }, { test: true }).cost > -ride.tk.ps[ride.tk.ps.length - 1].c, 'a crashed ride does not sell as new any more');
    t.ok(TR.rebuild({ id: ride.id }).ok);
    t.eq(TR.rebuildCost(ride), 0); t.eq(TR.rebuild({ id: ride.id }).err, 'err.nothingHere');
    t.ok(!ride.tk.wreck && ride.tk.trains.length === 2 && ride.tk.trains.every((x) => x.st === 'idle'), 'then the trains stand at the station again');
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    // the same crash again: on another instance, and through a save in the middle of the tumble
    const A = t.fresh(), B = t.fresh();
    const ra = crashRun(A).ride, rb = crashRun(B).ride;
    A.sim.step(60);
    B.sim.step(15);
    t.ok(B.save.load(B.save.serialize()).ok, 'load in the middle of a wreck');
    B.sim.step(45);
    const wa = JSON.stringify(A.rides.get(ra.id).tk.wreck), wb = JSON.stringify(B.rides.get(rb.id).tk.wreck);
    t.ok(wa.length > 200 && wa === wb, 'a wreck is the same on every run and across a save');
    t.eq(JSON.stringify(A.state.rng), JSON.stringify(B.state.rng), 'and the random stream is alike');
    // editing the track clears the wreck at once (the trains are reset), but not the bill
    t.ok(A.track.remove({ id: ra.id }, U).ok);
    t.ok(!A.rides.get(ra.id).tk.wreck, 'removing a piece clears the wreck');
    t.ok(A.trains.rebuildCost(A.rides.get(ra.id)) > 0, 'the rebuild is still to be paid');
    // a save from before the rebuild fee, loaded with a wreck lying there: it gets its price
    delete B.rides.get(rb.id).tk.rb;
    t.ok(B.save.load(B.save.serialize()).ok);
    t.ok(B.trains.rebuildCost(B.rides.get(rb.id)) > 0 && B.rides.canOpen(B.rides.get(rb.id)) !== null, 'an old save with a wreck: the fee is due');
  }

  // ---------------------------------------------- operating modes: circuits per ride, lift speed
  {
    const base = (ride) => R.kindOf(ride).baseRatings(ride, R.typeOf(ride));
    for (const ds of T.designs()) {
      newGame(G);
      const ride = place(G, ds.id), type = R.typeOf(ride), o = R.options(ride), rt = T.rt(ride);
      t.eq(!!o.laps, rt.stations < 2 && !type.cable, ds.id + ': circuits per ride on a layout with one station (a cable lets its riders off when they come round)');
      if (o.laps) { t.eq(o.laps.min, 1); t.ok(o.laps.max >= 2 && o.laps.max === type.maxLaps); t.eq(ride.op.laps, type.laps || 1); }
      t.eq(!!o.lift, !!type.track.chain, ds.id + ': a lift speed where there are lifts');
      if (o.lift) { t.ok(o.lift.min < ride.op.lift && ride.op.lift < o.lift.max && ride.op.lift === Math.round(type.chainSpeed * 10)); t.near(TR.liftSpeed(ride), type.chainSpeed, 1e-9); }
      t.eq(!!o.launch, !!type.shuttle);
    }
    newGame(G);
    const ride = place(G, 'pebbleRun'), type = R.typeOf(ride);
    t.ok(TR.testRun(ride, 8000).ok);
    const lap = ride.tk.meas.time, e1 = base(ride);
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok); G.sim.step(5);
    // lift speed: within the type's limits, faster is shorter and a little less exciting
    t.eq(R.setOption({ id: ride.id, key: 'lift', value: 40 }).err, 'err.badValue', 'not beyond the type\'s fastest lift');
    t.eq(R.setOption({ id: ride.id, key: 'lift', value: 10 }).err, 'err.badValue');
    const lapAt = (v) => {
      t.ok(R.setOption({ id: ride.id, key: 'lift', value: v }).ok);
      t.eq(ride.tk.rem, 1, 'the old measurements are due to be replaced');
      t.ok(TR.testRun(ride, 8000).ok && !ride.tk.rem);
      const out = [ride.tk.meas.time, base(ride).excitement];
      R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(5);
      return out;
    };
    const slow = lapAt(16), fast = lapAt(32), std = lapAt(24);
    t.near(std[0], lap, 0.11, 'the standard speed gives the first lap again');
    t.ok(fast[0] < std[0] - 3 && slow[0] > std[0] + 5, 'a faster lift shortens the ride: ' + [slow[0], std[0], fast[0]].join(' / ') + ' s');
    t.ok(fast[1] < std[1] && fast[1] > std[1] * 0.93 && slow[1] > std[1] && slow[1] < std[1] * 1.06, 'and costs a little excitement: ' + [slow[1], std[1], fast[1]].map((v) => v.toFixed(2)).join(' / '));
    t.near(std[1], e1.excitement, 0.02);
    // circuits: riders stay on for two rounds, ratings rise a little, the hourly capacity falls
    const cap1 = R.capacityPerHour(ride);
    t.eq(R.setOption({ id: ride.id, key: 'laps', value: 9 }).err, 'err.badValue');
    t.ok(R.setOption({ id: ride.id, key: 'laps', value: 2 }).ok); t.eq(TR.circuits(ride), 2);
    const e2 = base(ride);
    t.ok(e2.excitement > e1.excitement && e2.excitement < e1.excitement * 1.15 && e2.intensity > e1.intensity && e2.nausea > e1.nausea, 'two circuits rate a little higher');
    t.ok(R.capacityPerHour(ride) < cap1 * 0.65, 'and carry fewer guests an hour');
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 2 }).ok);
    const on = {}, rides = [], reasons = [];
    const own = R.guestHandler();
    R.setGuestHandler({ onBoard: (id) => { on[id] = G.state.clock.tick; return true; }, onExit: (id, r, info) => { rides.push(G.state.clock.tick - on[id]); reasons.push(info.reason); } });
    const crashes = [];
    G.events.on('rideCrash', (r) => crashes.push(r.id));
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    const c0 = ride.st.cycles;
    let next = 1, through = 0;
    for (let i = 0; i < 9000; i++) {
      if (ride.queue.length < 4) { ride.queue.push(next++); ride.queueT.push(G.state.clock.tick); }
      G.sim.step(1);
      // a train with riders in the station that is not loading: on its way through
      if (ride.tk.trains.some((x) => x.st === 'run' && x.n.length && x.lap === 1 && x.s < T.rt(ride).holds[0].s - 1)) through++;
    }
    if (ride.broken) R.fix(ride);
    t.ok(rides.length >= 16 && reasons.every((x) => x === 'done'), rides.length + ' riders came back');
    t.ok(Math.min(...rides) >= 2 * lap * 30 - 60 && Math.min(...rides) < 2.6 * lap * 30, 'each rode two circuits: ' + Math.min(...rides) + ' ticks against a lap of ' + Math.round(lap * 30));
    t.ok(through > 100, 'trains run through the station between their circuits');
    t.ok(ride.st.cycles - c0 >= 4 && ride.st.cycles - c0 <= rides.length, 'a ride of two circuits counts once: ' + (ride.st.cycles - c0));
    t.eq(crashes.length, 0, 'two trains, two circuits each: the blocks keep them apart');
    t.near(ride.tk.meas.time, lap, 0.11, 'the measured lap is still one circuit');
    R.setGuestHandler(own);
    // a save from before the operating modes gets the standard values
    delete ride.op.laps; delete ride.op.lift;
    t.ok(G.save.load(G.save.serialize()).ok);
    const again = R.list().find((r) => r.tk);
    t.eq(again.op.laps, 1); t.eq(again.op.lift, Math.round(type.chainSpeed * 10));
    // karts keep their two laps, and one lap is a duller ride
    newGame(G);
    const karts = place(G, 'hairpinCircuit');
    t.eq(karts.op.laps, 2); TR.testRun(karts, 8000);
    const k2 = base(karts);
    R.setStatus({ id: karts.id, status: 'closed' }); G.sim.step(5);
    t.ok(R.setOption({ id: karts.id, key: 'laps', value: 1 }).ok && base(karts).excitement < k2.excitement, 'fewer laps than standard: less');
  }

  // ---------------------------------------------- any meeting at speed is a crash
  {
    newGame(G);
    const ride = place(G, 'oldTimber'), type = R.typeOf(ride), rt = T.rt(ride);
    R.setOption({ id: ride.id, key: 'trains', value: 2 });
    const info = [];
    G.events.on('rideCrash', (r, i) => { if (r.id === ride.id) info.push(i); });
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    for (let i = 0; i < 4000 && !ride.tk.trains.some((x) => x.st === 'run' && x.v > 6 && x.s > rt.holds[1].s + 20 && x.s < rt.holds[2].s0 - 30); i++) G.sim.step(1);
    const a = ride.tk.trains.find((x) => x.st === 'run' && x.v > 6), b = ride.tk.trains.find((x) => x !== a), len = ride.op.cars * type.car.len;
    t.ok(a && b && !ride.broken);
    // the other train appears right in front of it, a little slower: no harm
    b.st = 'run'; b.s = a.s + len + 0.3; b.v = a.v - TR.CRASH_V + 1.5; b.hp = a.hp;
    G.sim.step(3);
    t.eq(info.length, 0, 'a nudge below ' + TR.CRASH_V + ' m/s is no crash');
    // and now standing still: the brakes are fine, but the trains meet at speed
    b.s = a.s + len + 0.3; b.v = 0; a.v = Math.max(a.v, 8);
    G.sim.step(3);
    t.eq(info.length, 1, 'trains that meet at speed crash, whatever let them meet');
    t.ok(!info[0].off && info[0].casualties === 0 && !ride.broken);
    t.eq(ride.status, 'closed'); t.eq(ride.tk.fail, 'crash');
    t.ok(ride.tk.wreck && ride.tk.wreck.cars.length === 2 * ride.op.cars && TR.rebuildCost(ride) > 0);
    t.eq(R.canOpen(ride, 'testing'), 'track.err.rebuild');
    t.ok(G.state.news.items.some((n) => n.key === 'track.news.crash0'), 'the news says that nobody was on board');
    for (const lang of ['en', 'zh']) {
      G.i18n.setLang(lang);
      for (const key of ['track.news.crash', 'track.news.crash1', 'track.news.crash0', 'track.news.off', 'track.news.off1', 'track.news.off0', 'track.err.rebuild', 'track.err.shuttleShort', 'track.err.openOnly', 'ride.op.lift', 'ride.op.launch', 'ride.op.laps']) {
        const text = G.t(key, { name: 'X', n: 3 });
        t.ok(text !== key && text.indexOf('{') < 0, lang + ' ' + key + ': ' + text);
      }
    }
    G.i18n.setLang('en');
  }

  // ---------------------------------------------- the launched shuttle
  {
    const SH = 'launchShuttle', ST = R.type(SH);
    t.ok(ST && ST.shuttle && !ST.track.chain && ST.maxTrains === 1 && G.i18n.has(ST.nameKey) && G.i18n.has(ST.descKey));
    const hand = (pieces, rear, kmh) => {
      newGame(G);
      const r = T.start({ type: SH, x: 40, y: 30, dir: 1 }, U);
      for (const q of T.parse(pieces).slice(1)) { const a = T.add({ id: r.id, piece: q.p }, U); if (!a.ok) throw new Error(q.p + ': ' + a.err); }
      for (const p of rear || []) { const a = T.add({ id: r.id, piece: p, end: -1 }, U); if (!a.ok) throw new Error('rear ' + p + ': ' + a.err); }
      const ride = R.get(r.id);
      if (kmh) t.ok(R.setOption({ id: ride.id, key: 'launch', value: kmh }).ok);
      return ride;
    };
    // no circuit, and none wanted
    {
      const ride = hand('stn*3 s00');
      t.eq(R.canOpen(ride, 'testing'), 'track.err.shuttleShort', 'a station alone has nowhere to launch to');
      t.ok(T.add({ id: ride.id, piece: 's00' }, U).ok);
      t.eq(R.canOpen(ride, 'testing'), null, 'an open track is enough');
      t.eq(R.canOpen(ride), 'ride.err.noEntrance');
      for (const p of ['tr2', 'tr2', 's00', 's00', 's00', 's00', 's00', 'tr2']) t.ok(T.add({ id: ride.id, piece: p }, U).ok, p);
      t.eq(T.add({ id: ride.id, piece: 'tr2' }, { test: true, unlocked: true }).err, 'track.err.openOnly', 'the last piece of a circuit is refused');
      t.ok(!ride.tk.closed);
      t.eq(R.setOption({ id: ride.id, key: 'launch', value: ST.launch[1] + 5 }).err, 'err.badValue');
      t.eq(R.setOption({ id: ride.id, key: 'trains', value: 2 }).err, 'err.badValue', 'one train');
    }
    // a shuttle's train stands on its track while that is still being built: it grows with the station
    // until the operator chooses a length
    {
      const ride = hand('stn');
      t.eq(ride.op.cars, ST.minCars, 'one platform piece: the shortest train');
      for (let i = 0; i < 3; i++) t.ok(T.add({ id: ride.id, piece: 'stn' }, U).ok);
      t.eq(ride.op.cars, ST.cars, 'four pieces: the standard train');
      t.ok(R.setOption({ id: ride.id, key: 'cars', value: 4 }).ok);
      t.ok(T.add({ id: ride.id, piece: 's00' }, U).ok);
      t.eq(ride.op.cars, 4, 'what the operator chose stays');
    }
    const FRONT = 'stn*4 s00*3 L0u LuU sUU*3';
    const runOf = (ride) => {
      // one test run, watched: how far behind and ahead of the station the train got
      const rt = T.rt(ride), h = rt.holds[0], len = ride.op.cars * ST.car.len;
      let back = 1e9, ahead = 0, phases = '';
      t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
      for (let i = 0; i < 4000 && ride.status === 'testing' && !ride.tk.meas; i++) {
        G.sim.step(1);
        const tr = ride.tk.trains[0];
        if (!tr) break;
        back = Math.min(back, tr.s - len); ahead = Math.max(ahead, tr.s);
        if (tr.sh && phases.slice(-1) !== String(tr.sh)) phases += tr.sh;
      }
      return { back, ahead, phases, h, rt };
    };
    // nothing behind the station: out, back, and stopped on the way in
    {
      const ride = hand(FRONT);
      const q = runOf(ride), m = ride.tk.meas;
      t.ok(m && ride.tested && !ride.tk.fail, 'the test run comes home');
      t.eq(q.phases, '125', 'launched, out, stopped on the way back');
      t.ok(q.back >= -1e-9 && q.ahead < q.rt.L && q.ahead > q.h.s + 30, 'it stayed on its track: ' + q.ahead.toFixed(1) + ' of ' + q.rt.L.toFixed(1) + ' m');
      t.near(ride.tk.trains[0].s, q.h.s, 1e-9, 'and stands at the platform again'); t.eq(ride.tk.trains[0].st, 'load');
      t.near(m.vmax, ST.launch[2] / 3.6, 0.06); t.eq(m.len, Math.round(q.rt.L)); t.eq(m.c.length, 96 * 4);
      t.ok(m.trip > 2 * (q.ahead - q.h.s) - 2 && m.trip < 2 * (q.ahead - q.h.s) + 2, 'the trip is out and back: ' + m.trip + ' m');
      t.ok(m.drops === 1 && m.hdrop > 8 && m.inv === 0 && m.time > 6 && m.time < 30);
      const b = R.kindOf(ride).baseRatings(ride, ST);
      t.ok(b.excitement > 3.5 && b.excitement < 7 && b.intensity > 3 && b.intensity < 7, 'ratings from the run: ' + JSON.stringify(b));
      // a weaker launch: a shorter, duller ride, but a ride
      R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(3);
      t.ok(R.setOption({ id: ride.id, key: 'launch', value: ST.launch[0] }).ok); ride.tk.meas = null;
      const w = runOf(ride), bw = R.kindOf(ride).baseRatings(ride, ST);
      t.ok(ride.tk.meas && w.ahead < q.ahead - 10 && ride.tk.meas.trip < m.trip * 0.7, 'a weak launch does not get far');
      t.ok(bw.excitement < b.excitement - 1, 'and rates lower: ' + bw.excitement.toFixed(2));
    }
    // too strong: off the end of the track, which is a crash like any other
    {
      const ride = hand(FRONT, null, 85), info = [];
      G.events.on('rideCrash', (r, i) => { if (r.id === ride.id) info.push(i); });
      const q = runOf(ride);
      t.eq(info.length, 1, 'a launch too strong ends beyond the end of the track');
      t.ok(info[0].off && info[0].casualties === 0);
      t.eq(ride.status, 'closed'); t.eq(ride.tk.fail, 'crash'); t.ok(!ride.tk.meas);
      const wk = ride.tk.wreck;
      t.ok(wk && wk.cars.length === ride.op.cars && ride.tk.trains.length === 0, 'the whole train is the wreck');
      t.ok(G.state.news.items.some((n) => n.key === 'track.news.off0'));
      G.sim.step(2 * TR.WRECK);
      t.ok(wk.cars.every((c) => c.r === 1) && wk.cars.every((c) => c.p[0] > 40 + 13), 'its cars lie beyond the spike');
      t.eq(R.canOpen(ride, 'testing'), 'track.err.rebuild');
      t.ok(TR.rebuild({ id: ride.id }).ok && ride.tk.trains.length === 1 && !ride.tk.wreck);
      // with guests on board they are the casualties
      for (const role of ['entrance', 'exit']) t.ok(R.placeHut({ id: ride.id, role, x: T.hutSpots(ride)[role === 'exit' ? 2 : 0].x, y: T.hutSpots(ride)[role === 'exit' ? 2 : 0].y }).ok, role);
      const out = [];
      const own = R.guestHandler();
      R.setGuestHandler({ onBoard: () => true, onExit: (id, r, i) => out.push(i.reason) });
      t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok, 'rebuilt, it opens: ' + R.canOpen(ride));
      for (let i = 0; i < 2000 && info.length < 2; i++) { if (ride.queue.length < 6 && ride.status === 'open') { ride.queue.push(500 + i); ride.queueT.push(G.state.clock.tick); } G.sim.step(1); }
      R.setGuestHandler(own);
      t.eq(info.length, 2); t.ok(info[1].off && info[1].casualties > 0 && out.filter((x) => x === 'crash').length === info[1].casualties, info[1].casualties + ' casualties');
      t.ok(G.state.news.items.some((n) => n.key === 'track.news.off' || n.key === 'track.news.off1'));
      // a level dead end is no better
      const flat = hand('stn*4 s00*8', null, 50);
      runOf(flat);
      t.eq(flat.tk.fail, 'crash', 'level track does not bring a train back');
    }
    // track that rises behind the station: the train runs back through the platforms and up it
    {
      const REAR = ['s00', 'Ld0', 'LDd', 'sDD', 'sDD'];
      const ride = hand(FRONT, REAR), q = runOf(ride), m = ride.tk.meas;
      t.ok(m && !ride.tk.fail);
      t.eq(q.phases, '12345', 'launched, out, back, behind the station, stopped');
      t.ok(q.back < q.h.s0 - 8 && q.back > 0, 'it went up the rear end: ' + (q.h.s0 - q.back).toFixed(1) + ' m behind the station');
      t.near(ride.tk.trains[0].s, q.h.s, 1e-9);
      t.ok(m.drops === 2 && m.trip > 150, 'two drops, ' + m.trip + ' m');
      // a level stub behind the station is not a place to go: the train is stopped on its way in
      const stub = hand(FRONT, ['s00', 's00']), qs = runOf(stub);
      t.eq(qs.phases, '125'); t.ok(qs.back >= qs.h.s0 - 0.01 && stub.tk.meas);
      // too strong for the rear end: off it backwards
      const over = hand('stn*4 s00*3 L0u LuU sUU*4', ['s00', 'Ld0', 'sdd'], 72), info = [];
      G.events.on('rideCrash', (r, i) => { if (r.id === over.id) info.push(i); });
      runOf(over);
      t.ok(info.length === 1 && info[0].off && over.tk.wreck.cars.every((c) => c.p[0] < 40), 'a rear end too low: the train leaves it backwards');
    }
    // the built-in layout: a loop between two spikes
    {
      newGame(G);
      const ride = place(G, 'thereAndBack'), rt = T.rt(ride);
      t.ok(!rt.closed && rt.stn && rt.P[0].def.special !== 'station' && ride.entrance && ride.exit, 'placed whole, open, with its huts');
      t.eq(ride.op.launch, ST.launch[2]);
      const q = runOf(ride), m = ride.tk.meas;
      t.ok(m && m.inv === 2 && q.phases === '12345', 'through the loop twice and behind the station');
      // launched too weakly it gets through the loop once and not back: stuck, which closes a test run
      R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(3);
      t.ok(R.setOption({ id: ride.id, key: 'launch', value: 55 }).ok); ride.tk.meas = null;
      runOf(ride);
      t.eq(ride.tk.fail, 'stall'); t.eq(ride.status, 'closed'); t.ok(!ride.tk.wreck && !TR.rebuildCost(ride), 'stuck between loop and spike: a stall, no crash');
      t.eq(ride.tk.trains[0].s, rt.holds[0].s, 'the train is brought back');
      // weaker still it never gets through the loop: a short ride there and back
      t.ok(R.setOption({ id: ride.id, key: 'launch', value: 45 }).ok); ride.tk.meas = null;
      runOf(ride);
      t.ok(ride.tk.meas && ride.tk.meas.inv === 0 && !ride.tk.fail, 'it falls back out of the loop and comes home');
      // open with guests at the standard speed
      R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(3);
      t.ok(R.setOption({ id: ride.id, key: 'launch', value: ST.launch[2] }).ok);
      const out = [], own = R.guestHandler();
      R.setGuestHandler({ onBoard: () => true, onExit: (id, r, i) => out.push(i.reason) });
      t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
      for (let i = 0; i < 6000; i++) { if (ride.queue.length < 8 && ride.status === 'open') { ride.queue.push(900 + i); ride.queueT.push(G.state.clock.tick); } G.sim.step(1); }
      if (ride.broken) R.fix(ride);
      R.setGuestHandler(own);
      t.ok(out.length >= 40 && out.every((x) => x === 'done') && ride.st.cycles >= 4, out.length + ' guests rode and came back');
      t.ok(ride.tk.meas && ride.tk.meas.inv === 2 && ride.tested && ride.price > 0);
      // its layout can be kept, sent and placed again
      const d = T.describe(ride);
      t.ok(d.ok && d.design.lift === 24 && d.design.pieces === T.design('thereAndBack').pieces, 'described: ' + d.err);
      const text = T.library.exportText('thereAndBack'), imp = T.library.importText(text);
      t.ok(imp.ok, 'imported: ' + imp.err);
      t.eq(imp.design.pieces, T.design('thereAndBack').pieces); t.eq(imp.design.lift, 24); t.deepEq(imp.design.entrance, [5, -1]);
      t.ok(T.placeDesign({ design: imp.id, x: 30, y: 50, dir: 1 }, U).ok, 'and built from the library');
      const bad = JSON.parse(text);
      bad.pieces = 'stn*3 s00*2 tr2 tr2 s00*5 tr2 tr2'; bad.lift = 0;
      t.eq(T.library.importText(JSON.stringify(bad)).err, 'track.lib.err.pieces', 'a circuit is no layout for a shuttle');
      bad.pieces = 's00*4 L0u'; t.eq(T.library.importText(JSON.stringify(bad)).err, 'track.lib.err.pieces', 'nor is track without a station');
      bad.type = 'steelCoaster'; bad.pieces = 'stn*3 s00*4';
      t.eq(T.library.importText(JSON.stringify(bad)).err, 'track.lib.err.pieces', 'other rides still need their circuit');
    }
    // the same run on two instances, one of them saved and loaded in mid-air
    {
      const run = (g, load) => {
        newGame(g);
        const ride = place(g, 'thereAndBack');
        g.rides.setStatus({ id: ride.id, status: 'testing' });
        g.sim.step(200);
        if (load) t.ok(g.save.load(g.save.serialize()).ok, 'load in the middle of a shuttle run');
        g.sim.step(900);
        const r = g.rides.list().find((x) => x.tk);
        return JSON.stringify([r.tk.trains, r.tk.meas, r.st.cycles]);
      };
      const A = t.fresh(), B = t.fresh(), a = run(A, false), b = run(B, true);
      t.ok(a.length > 300 && a === b, 'a shuttle runs the same on every instance and across a save');
    }
  }

  // ---------------------------------------------- determinism, save and load in mid-ride
  {
    const run = (g, load) => {
      newGame(g);
      const ride = place(g, 'firstLoop');
      g.rides.setOption({ id: ride.id, key: 'trains', value: 2 });
      g.rides.setStatus({ id: ride.id, status: 'open' });
      let next = 1;
      const feed = (n) => { for (let i = 0; i < n; i++) { const r = g.rides.get(ride.id); if (i % 15 === 0 && r.queue.length < 24) { r.queue.push(next++); r.queueT.push(g.state.clock.tick); } g.sim.step(1); } };
      feed(1700);
      if (load) { const text = g.save.serialize(); t.ok(g.save.load(text).ok, 'load in mid-ride'); }
      const mid = g.rides.get(ride.id);
      if (load) t.ok(mid.tk.trains.some((x) => x.st === 'run' && x.n.length > 0), 'a train with riders was out on the track');
      feed(1500);
      const r = g.rides.get(ride.id);
      return JSON.stringify({ tr: r.tk.trains, riders: r.riders, st: r.st, meas: r.tk.meas, cash: g.finance.cash() });
    };
    const a = run(G, false), b = run(t.fresh(), false), c = run(t.fresh(), true);
    t.eq(a, b, 'two sims run the same laps');
    t.eq(a, c, 'saving and loading in mid-ride changes nothing');
  }

  // ---------------------------------------------- brakes on a slope
  {
    // Silver Arrow with brakes on the rise of its second hill: a block there, three trains.
    newGame(G);
    const ride = place(G, { type: 'steelCoaster', pieces: 'stn*3 s0u+ suU+ sUU+*2 sUu+ su0+ tl3 tl3 s0d sdD sDd sd0 s0u bku su0 s0d sdD sDD sDd sd0 brk*2 tl3 tl3 brk*5', entrance: [0, 1], exit: [1, 1] });
    const rt = T.rt(ride), bk = rt.P.filter((p) => p.def.id === 'bku')[0], type = R.typeOf(ride);
    t.ok(rt.holds.some((h) => h.kind === 'brake'), 'the brakes on the rise are a block like any brakes');
    t.ok(TR.testRun(ride, 6000).ok, 'a lap over the hill: ' + ride.tk.fail);
    R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(300);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 3 }).ok);
    R.setGuestHandler({ onBoard: () => true, onExit: () => {} });
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    let back = 0, held = 0, next = 1;
    for (let i = 0; i < 9000; i++) {
      if (ride.queue.length < 40) { ride.queue.push(next++); ride.queueT.push(G.state.clock.tick); }
      G.sim.step(1);
      for (const tr of ride.tk.trains) {
        if (tr.st !== 'run' || tr.s < bk.s0 || tr.s > bk.s1) continue;
        if (tr.v < 0) back++;
        if (tr.v === 0) held++;
      }
    }
    R.setGuestHandler(null);
    t.eq(back, 0, 'no train rolls back off the brakes on the rise'); t.eq(ride.tk.fail, null); t.ok(ride.st.cycles > 6, 'rides: ' + ride.st.cycles);
    // a train that stands on the rise with no speed at all (as after a hold) is pushed on up, at once
    R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(1500);
    { const o = R.setOption({ id: ride.id, key: 'trains', value: 1 }); t.ok(o.ok, 'one train: ' + o.err + ' riders ' + ride.riders.length + ' ' + ride.tk.trains.map((x) => x.st + ' ' + x.n.length).join(',')); }
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    for (let i = 0; i < 3000 && !(ride.tk.trains[0].st === 'run' && ride.tk.trains[0].s > bk.s0 + 1.5); i++) G.sim.step(1);
    const tr = ride.tk.trains[0];
    t.ok(tr.s > bk.s0 && tr.s < bk.s1, 'the front is on the brakes');
    tr.v = 0;
    let ticks = 0, low = 0;
    while (tr.s < bk.s1 + 2 && ticks < 600) { G.sim.step(1); ticks++; low = Math.min(low, tr.v); }
    t.ok(ticks < 120 && low === 0, 'from a stand it is over the rise in ' + ticks + ' ticks, never rolling back');
    void held;
    // Weathercock has a trim brake on a descent: the train leaves it at the brakes' speed, not faster
    newGame(G);
    const wc = place(G, 'weathercock'), wr = T.rt(wc), bd = wr.P.filter((p) => p.def.id === 'bkd')[0], wt = R.typeOf(wc);
    R.setStatus({ id: wc.id, status: 'testing' });
    let vOut = 0, vIn = 0;
    for (let i = 0; i < 4000 && !wc.tk.meas; i++) {
      G.sim.step(1);
      const tr = wc.tk.trains[0], mid = tr.s - wc.op.cars * wt.car.len / 2;
      if (tr.s >= bd.s0 && tr.s - tr.v / 30 < bd.s0) vIn = tr.v;
      if (mid >= bd.s0 && mid <= bd.s1) vOut = tr.v;
    }
    t.ok(vIn > wt.brakeSpeed + 1 && Math.abs(vOut - wt.brakeSpeed) < 0.3, 'on a descent the brakes bring ' + (vIn * 3.6).toFixed(0) + ' km/h down to ' + (vOut * 3.6).toFixed(0) + ' and hold it');
  }

  // ---------------------------------------------- the photo point
  {
    newGame(G);
    const pho = T.piece('pho');
    t.eq(pho.special, 'photo'); t.eq(pho.s0, 0); t.eq(pho.s1, 0); t.eq(pho.len, 4);
    for (const d of R.types().filter((x) => x.kind === 'tracked')) {
      const want = d.category === 'coaster' || d.family === 'flume';
      t.eq(T.allowed(d, pho, 0), want ? null : 'track.err.special', d.id + (want ? ' has' : ' has no') + ' photo point');
    }
    t.eq(T.allowed(R.type('loopCoaster'), pho, T.CHAIN), 'track.err.chainHere', 'no chain under the camera');
    // Silver Arrow with a camera at the foot of its second drop, two trains
    const ride = place(G, { type: 'steelCoaster', pieces: 'stn*3 s0u+ suU+ sUU+*2 sUu+ su0+ tl3 tl3 s0d sdD sDd sd0 L0u su0 s0d sdD LDd Ld0 pho tl3 tl3 brk*5', entrance: [0, 1], exit: [1, 1] });
    const rt = T.rt(ride);
    t.eq(ride.photo, 1, 'the ride records that it has a camera'); t.eq(rt.photos.length, 1);
    t.eq(place(G, 'pebbleRun', 20, 50).photo, 0);
    const shots = [], own = R.guestHandler();
    G.events.on('ridePhoto', (r, info) => { if (r === ride) shots.push({ t: G.state.clock.tick, info, mid: r.tk.trains[info.train].s - r.op.cars * R.typeOf(r).car.len / 2, n: r.tk.trains[info.train].n.slice() }); });
    R.setGuestHandler({ onBoard: () => true, onExit: () => {} });
    t.ok(TR.testRun(ride, 9000).ok);
    t.eq(shots.length, 1, 'the test train was photographed once'); t.deepEq(shots[0].info.guests, [], 'with nobody on board');
    t.eq(rt.P[shots[0].info.piece].def.id, 'pho'); t.eq(shots[0].info.k, rt.P[shots[0].info.piece].k);
    t.ok(Math.abs(shots[0].info.x - (rt.P[shots[0].info.piece].x + 0.5)) < 0.01 && Math.abs(shots[0].info.y - (rt.P[shots[0].info.piece].y + 0.5)) < 0.01, 'where the camera stands');
    R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(300);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 2 }).ok);
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok, 'open: ' + R.canOpen(ride));
    shots.length = 0;
    let next = 1;
    for (let i = 0; i < 6000; i++) { if (ride.queue.length < 30) { ride.queue.push(next++); ride.queueT.push(G.state.clock.tick); } G.sim.step(1); }
    const laps = ride.st.cycles;
    t.ok(shots.length >= 4 && Math.abs(shots.length - laps) <= 2, 'one picture per train and lap: ' + shots.length + ' pictures, ' + laps + ' rides');
    t.ok(shots.every((p) => p.info.guests.length > 0 && p.info.guests.join() === p.n.join()), 'with the ids of the riders of that train');
    t.ok(shots.some((p) => p.info.train === 0) && shots.some((p) => p.info.train === 1), 'both trains');
    // the middle of the train is at the camera when the picture is taken
    t.ok(shots.every((p) => fwd(p.mid, rt.photos[0].s, rt.L) < 1.2), 'taken as the middle of the train passes');
    // a save keeps the record; the layout finds the camera again
    const text = G.save.serialize(), g2 = t.fresh();
    t.ok(g2.save.load(text).ok);
    const r2 = g2.rides.get(ride.id);
    t.eq(r2.photo, 1); t.eq(g2.track.rt(r2).photos.length, 1);
    // taking the piece out takes the record with it
    R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(600);
    t.ok(T.remove({ id: ride.id, k: rt.P[rt.photos[0].i].k }, U).ok);
    t.eq(ride.photo, 0);
    R.setGuestHandler(own);
    // a shuttle is photographed on its way out, not as it rolls back
    newGame(G);
    const sh = place(G, { type: 'launchShuttle', pieces: 'stn*3 s00 pho s00 L0u suU sUU*3', entrance: [0, 1], exit: [1, 1] });
    let n = 0;
    G.events.on('ridePhoto', (r) => { if (r === sh) n++; });
    t.ok(TR.testRun(sh, 6000).ok, 'the shuttle runs: ' + sh.tk.fail);
    t.eq(n, 1, 'one picture for the run out and back');
  }

  // ---------------------------------------------- tick time with ten running coasters
  {
    newGame(G, { mapSize: 96 });
    const ids = ['firstLoop', 'oldTimber'];
    for (let i = 0; i < 10; i++) {
      const ride = place(G, ids[i % 2], 8 + (i % 2) * 44, 10 + (i >> 1) * 17, 1);
      R.setOption({ id: ride.id, key: 'trains', value: 3 });
      t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    }
    G.sim.step(600);
    const t0 = G.platform.now(), N = 3000;
    G.sim.step(N);
    const ms = (G.platform.now() - t0) / N;
    console.log('      ten coasters, 30 trains, ' + R.list().reduce((n, r) => n + r.tk.ps.length, 0) + ' pieces: ' + ms.toFixed(4) + ' ms per tick');
    t.ok(ms < 1.5, 'tick time ' + ms);
    t.ok(R.list().every((r) => r.tk.meas && r.st.cycles > 3), 'all ten ran laps');
  }
}
