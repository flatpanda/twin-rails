// The tracked ride types ported from Lift Hill Tycoon in wave 2B (track
// G-COASTERS, src/49-tracktypes-more.js): each built-in layout is built,
// test-run, opened and ridden for a month, with its ratings in a stated band;
// and the rules each type brings with it.
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains, M = G.map, C = G.C;
  const U = { unlocked: true };
  const newGame = (o) => {
    G.newGame(Object.assign({ seed: 21, mapSize: 64, generator: G.mapgen.flat, noMoney: true }, o || {}));
    G.rides.autoService = true;
  };
  const place = (design, x, y, dir, z) => {
    const a = { design, x: x === undefined ? 24 : x, y: y === undefined ? 30 : y, dir: dir === undefined ? 1 : dir };
    if (z !== undefined) a.z = z;
    const r = T.placeDesign(a, U);
    if (!r.ok) throw new Error('placeDesign ' + JSON.stringify(design) + ': ' + r.err);
    return R.get(r.id);
  };
  // Guests as plain ids, handed over one at a time as the queue empties (no queue line here).
  const feed = (ride, first, ticks) => {
    let next = first;
    G.sim.step(1);
    for (let i = 0; i < ticks; i++) {
      if (!ride.queue.length && ride.status === 'open' && !ride.broken) { ride.queue.push(next++); ride.queueT.push(G.state.clock.tick); }
      G.sim.step(1);
    }
  };
  const MORE = G.trackTypesMore;
  t.ok(MORE && MORE.list.length >= 1, 'the ported types are there');

  // ---------------------------------------------- the type rows
  for (const d of MORE.list) {
    const type = R.type(d.id);
    t.ok(type && type.kind === 'tracked', d.id + ' is a tracked type');
    t.ok(type.research && type.research.tier >= 1, d.id + ' is researched');
    t.eq(type.parkgen, false, d.id + ' is not drawn by the park generator unless a spec lists it');
    t.ok(type.rate && type.rate.e > 0 && type.rate.i > 0 && type.rate.n > 0, d.id + ' has a rate row');
    t.ok(T.designs(d.id).length >= 2, d.id + ' has two built-in layouts');
    for (const lang of ['en', 'zh']) {
      G.i18n.setLang(lang, { noPersist: true });
      t.ok(G.t(type.nameKey) !== type.nameKey && G.t(type.descKey) !== type.descKey, d.id + ' is named in ' + lang);
    }
    G.i18n.setLang('en', { noPersist: true });
  }

  // ---------------------------------------------- every layout: built, tested, opened, ridden for a month
  // [excitement lo, hi, intensity lo, hi, nausea lo, hi]
  const BAND = {
    tallStory: [6.5, 8, 7, 8.5, 4, 5.5], kneeKnocker: [6, 7.8, 6.5, 8, 3.5, 5],
    cobwebLane: [2, 3, 0.1, 0.6, 0.05, 0.4], creakingStair: [2, 3, 0.1, 0.6, 0.05, 0.4],
    owlSwoop: [6.3, 7.8, 7, 8.5, 4, 5.3], roostRun: [6.8, 8.3, 6.8, 8.2, 4, 5.3],
    pendulumRun: [4.6, 6, 3.2, 4.5, 2, 3.2], sycamoreSpin: [4.8, 6.2, 3.2, 4.5, 1.8, 3],
    ridgeLine: [2, 3, 0.1, 0.5, 0.05, 0.3], treetopLoop: [1.8, 2.8, 0.1, 0.5, 0.05, 0.3],
  };
  for (const ds of MORE.designs) {
    newGame();
    const ride = place(ds.id), type = R.typeOf(ride);
    t.ok(ride.entrance && ride.exit, ds.id + ' has its huts');
    t.ok(TR.testRun(ride, 9000).ok, ds.id + ' completes a test lap');
    const m = ride.tk.meas, q = ride.ratings, b = BAND[ds.id];
    t.ok(b, ds.id + ' has a band');
    t.ok(q.excitement >= b[0] && q.excitement <= b[1], ds.id + ' excitement ' + q.excitement);
    t.ok(q.intensity >= b[2] && q.intensity <= b[3], ds.id + ' intensity ' + q.intensity);
    t.ok(q.nausea >= b[4] && q.nausea <= b[5], ds.id + ' nausea ' + q.nausea);
    // (riders whose feet hang free may float a little more over a crest: owlSwoop -1.3 g as it leaves its helix)
    if (type.category === 'coaster') t.ok(m.gp <= 4.6 && m.gn >= (type.hang ? -1.4 : -1) && m.gl <= 1.5, ds.id + ' g ' + m.gp + ' ' + m.gn + ' ' + m.gl);
    t.eq(m.inv, ds.stats.inv, ds.id + ' inversions');
    t.ok(Math.abs(TR.estimate(ride).lap / m.time - 1) <= 0.25, ds.id + ' lap estimate ' + TR.estimate(ride).lap.toFixed(1) + ' s against ' + m.time);
    const out = [];
    let on = 0;
    R.setGuestHandler({ onBoard: () => { on++; return true; }, onExit: (id, rr, info) => out.push(info.reason) });
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok); G.sim.step(5);
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok, ds.id + ' opens');
    feed(ride, 1000, C.TICKS_PER_DAY * C.DAYS_PER_MONTH);
    G.sim.step(3000);
    t.ok(on >= 20, ds.id + ' carried guests in a month: ' + on);
    t.ok(out.length >= on - R.capacity(ride) && out.every((x) => x === 'done' || x === 'breakdown'), ds.id + ' let them off: ' + out.length + ' of ' + on + ' ' + JSON.stringify(out.filter((x) => x !== 'done')));
    t.ok(!ride.tk.fail && !ride.tk.wreck, ds.id + ' ran without a stall or a crash');
    R.setGuestHandler(null);
  }
  // ---------------------------------------------- the ghost train: indoors, and its doors can jam
  {
    newGame();
    const ride = place('cobwebLane');
    t.eq(T.shelteredShare(ride), 1, 'all of it is under a roof');
    t.eq(R.exposureOf(ride), 0, 'rain does not reach it');
    const kinds = R.kindOf(ride).breakdownKinds(ride, R.typeOf(ride));
    t.ok(kinds.indexOf('doorsShut') >= 0 && kinds.indexOf('doorsOpen') >= 0 && kinds.indexOf('brakes') < 0, 'its doors may jam: ' + kinds.join(' '));
    R.autoService = false;
    t.ok(TR.testRun(ride, 9000).ok);           // (and it goes on testing: the cars keep going round empty)
    for (const kind of ['doorsShut', 'doorsOpen']) {
      t.ok(R.breakDown(ride, kind), kind + ' breaks it down');
      G.sim.step(30);
      const n = R.startRepair(ride, 0);
      t.eq(n, R.BREAKDOWNS[kind].fix, kind + ': the repair takes its time');
      G.sim.step(n + 31);
      t.eq(ride.broken, null, kind + ': fixed within ' + n + ' ticks');
      G.sim.step(200);
      t.ok(ride.tk.trains.some((q) => q.st === 'run' && q.v > 0), kind + ': the cars run again');
    }
    R.autoService = true;
  }

  // ---------------------------------------------- hanging coasters: the rail above, the riders on the centreline
  // A footpath fits under a hanging coaster where the riders' feet clear it by two land steps (the headroom a
  // path keeps, 4 zu), so the rail is hangDepth (3 zu) higher than an upright coaster's at the same place.
  for (const d of MORE.list.filter((q) => q.hang)) {
    newGame();
    const type = R.type(d.id), g = M.minZ(30, 30), s00 = T.piece('s00');
    t.ok(G.paths.place({ x: 30, y: 30, style: 'tarmac' }, { free: true }).ok, 'a footpath');
    t.ok(type.hangDepth * C.ZU_M + 0.45 <= T.CLEAR * C.ZU_M, d.id + ': rail and beam lie inside what the piece claims above the riders');
    for (let dir = 0; dir < 4; dir++) {
      t.ok(T.checkAt(type, s00, { x: 30, y: 30, z: g + 2 * C.LAND_STEP, d: dir }, 0, {}).ok, d.id + ' passes over the path with two land steps for the riders\' feet, direction ' + dir);
      t.ok(!T.checkAt(type, s00, { x: 30, y: 30, z: g + 2 * C.LAND_STEP - 1, d: dir }, 0, {}).ok, d.id + ' does not with less, direction ' + dir);
    }
  }

  // ---------------------------------------------- swinging cars: the riders feel no sideways force
  for (const d of MORE.list.filter((q) => q.swing && !q.cable)) {
    for (const ds of MORE.designs.filter((q) => q.type === d.id)) {
      newGame();
      const ride = place(ds.id), rt = T.rt(ride);
      t.ok(TR.testRun(ride, 9000).ok);
      t.ok(ride.tk.meas.gl < 0.3, ds.id + ': lateral g at the riders ' + ride.tk.meas.gl);
      // the same lap with the cars held rigid would throw them sideways: the turns are real
      let most = 0, out = 0;
      R.setStatus({ id: ride.id, status: 'testing' });
      for (let i = 0; i < 3000; i++) {
        G.sim.step(1);
        const tr = ride.tk.trains[0], k = T.segAt(rt, ((tr.s - ride.op.cars * d.car.len / 2) % rt.L + rt.L) % rt.L);
        const gl = (tr.v * tr.v * rt.KR[k] + 9.81 * rt.RZ[k]) / 9.81;
        if (Math.abs(gl) > most) most = Math.abs(gl);
        if (Math.abs(gl) > 0.5 && tr.sw * gl < 0) out++;              // swung out of the turn, against its pull
      }
      t.ok(most > 0.8, ds.id + ': rigid cars would feel ' + most.toFixed(2) + ' g sideways');
      t.ok(out > 30, ds.id + ': the cars swing out of the turns (' + out + ' ticks)');
      t.ok(ride.tk.trains.every((tr) => Math.abs(tr.sw || 0) <= d.swing + 1e-9), ds.id + ': never past the stop');
    }
  }
  // ...but a turn too tight for the arm pins it on its stop, and the riders feel the rest sideways
  // (a fast drop into radius-2 turns leans the felt force past the 1.05 rad stop)
  {
    newGame();
    const tight = 'stn*3 s0u+ suU+ sUU+ sUu+ su0+ s0d sdD sDd sd0 tr2 tr2 s0d sd0 s0u su0 s0d sdd sd0 s0d sd0 brk*3 tr2 tr2';
    const ride = place({ type: 'swingCoaster', pieces: tight }, 30, 40, 1);
    t.ok(TR.testRun(ride, 20000).ok);
    let stop = 0;
    R.setStatus({ id: ride.id, status: 'testing' });
    for (let i = 0; i < 3000; i++) { G.sim.step(1); if (ride.tk.trains[0].sws) stop++; }
    t.ok(stop > 20, 'tight turns: the arm rests on its stop (' + stop + ' ticks)');
    t.ok(ride.tk.meas.gl > 0.3, 'tight turns: lateral g at the riders on the stop ' + ride.tk.meas.gl);
  }

  // ---------------------------------------------- a cable never stops: no dispatch options it would ignore
  for (const ds of MORE.designs.filter((q) => R.type(q.type).cable)) {
    newGame();
    const ride = place(ds.id), spec = R.options(ride);
    t.ok(spec.trains, ds.id + ': the number of chairs can be set');
    for (const k of ['cars', 'minWait', 'maxWait', 'load', 'laps']) {
      t.ok(!spec[k], ds.id + ': no ' + k + ' option');
      t.eq(R.setOption({ id: ride.id, key: k, value: k === 'load' ? 'full' : 1 }).err, 'err.badValue', ds.id + ': ' + k + ' refused');
    }
  }

  // ---------------------------------------------- a shuttle's boosters brake it as it rolls back over them
  // (Lift Hill Tycoon's booster pushes anything slower than its speed, a backward roll too; here only down to
  // TR.BOOST_BACK, so that the train still comes home)
  {
    const back = {};
    for (const [name, mid] of [['plain', 's00'], ['booster', 'bst']]) {
      newGame();
      const ride = place({ type: 'launchShuttle', pieces: 'sDD*3 sDd Ld0 stn*3 ' + mid + ' pho loop L0u suU sUU*3', lift: 24, entrance: [5, -1], exit: [7, -1] }, 24, 30, 1, M.minZ(24, 30) + 24);
      const rt = T.rt(ride), pc = rt.P[8];          // the piece after the station
      t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
      let v = 0, low = 0;
      for (let i = 0; i < 4000 && !ride.tk.meas; i++) {
        G.sim.step(1);
        const tr = ride.tk.trains[0], s = tr.s - ride.op.cars * R.typeOf(ride).car.len / 2;
        if (tr.v < 0 && s < pc.s0 && s > pc.s0 - 2 && !v) v = tr.v;          // just past it, rolling back
        if (tr.v < 0 && s >= pc.s0 && s <= pc.s1) low = Math.max(low || -99, tr.v);
      }
      t.ok(ride.tk.meas && !ride.tk.fail && !ride.tk.wreck, name + ': the shuttle comes home');
      back[name] = { v, low };
    }
    console.log('      shuttle rolling back past the piece after its station: ' + back.plain.v.toFixed(2) + ' m/s over plain track, ' + back.booster.v.toFixed(2) + ' m/s over a booster');
    t.ok(back.booster.v > back.plain.v + 1, 'rolling back, it leaves the booster slower than plain track: ' + back.booster.v.toFixed(2) + ' against ' + back.plain.v.toFixed(2) + ' m/s');
    t.ok(back.booster.v <= -TR.BOOST_BACK + 1e-9, 'but still rolling home: ' + back.booster.v.toFixed(2));
  }

  t.eq(G.errors.count, 0, 'no errors: ' + JSON.stringify(G.errors.last));
}
