// The ride types of stage 6 (src/48-tracktypes.js): the single-car coaster and the raft ride, their pieces,
// their built-in designs run and rated.
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains;
  const U = { unlocked: true };
  const newGame = (o) => { G.newGame(Object.assign({ seed: 9, mapSize: 64, generator: G.mapgen.flat, noMoney: true }, o || {})); R.autoService = true; };
  const place = (design, x, y, dir) => {
    const r = T.placeDesign({ design, x: x === undefined ? 20 : x, y: y === undefined ? 30 : y, dir: dir === undefined ? 1 : dir }, U);
    if (!r.ok) throw new Error('placeDesign ' + JSON.stringify(design) + ': ' + r.err);
    return R.get(r.id);
  };
  const fwd = (a, b, L) => { const d = (b - a) % L; return d < 0 ? d + L : d; };
  // run a ride and watch its trains: -> the smallest gap between two of them (m), or a failure
  const watch = (ride, ticks) => {
    const rt = T.rt(ride), L = rt.L, len = ride.op.cars * R.typeOf(ride).car.len;
    let gap = 1e9;
    for (let i = 0; i < ticks; i++) {
      G.sim.step(1);
      if (ride.broken) { R.fix(ride); continue; }
      if (ride.tk.fail) return { fail: ride.tk.fail + ' at tick ' + i };
      const trains = ride.tk.trains;
      for (let a = 0; a < trains.length; a++) for (let b = 0; b < trains.length; b++) if (a !== b) gap = Math.min(gap, fwd(trains[b].s, trains[a].s - len, L));
    }
    return { gap };
  };

  // ---------------------------------------------- the single-car coaster
  {
    const type = R.type('hopCoaster'), ds = T.design('chalkSquares');
    t.ok(type.failSafe && type.research.tier === 1, 'fail-safe blocks, an early invention');
    t.eq(R.type('raftRide').research.tier, 4, 'the raft ride comes in the middle of the research');
    t.ok(type && type.kind === 'tracked' && type.category === 'coaster' && !type.powered, 'a coaster type');
    t.eq(type.minCars, 1); t.eq(type.maxCars, 1); t.eq(type.car.seats, 4, 'one car for four');
    t.ok(type.maxTrains >= 5, 'many cars');
    t.eq(T.allowed(type, T.piece('tr1'), 0), null, 'turns of radius one');
    t.eq(T.allowed(type, T.piece('Tr2'), 0), 'track.err.bank', 'no banking');
    t.eq(T.allowed(type, T.piece('sDD'), 0), null, 'steep slopes');
    t.eq(T.allowed(type, T.piece('tr3'), 0), 'track.err.radius', 'no wide turns');
    t.eq(T.allowed(type, T.piece('loop'), 0), 'track.err.special');
    // small and cheap: the smallest footprint of the circuits and the lowest price of the coaster designs
    const coasters = T.designs().filter((d) => R.type(d.type).category === 'coaster' && d.id !== ds.id);
    const info = T.designInfo(ds);
    t.ok(info.w * info.h <= 50, 'footprint ' + info.w + ' x ' + info.h);
    for (const o of coasters) {
      const oi = T.designInfo(o);
      if (!R.type(o.type).shuttle) t.ok(info.w * info.h < oi.w * oi.h, 'smaller than ' + o.id + ' (' + oi.w + ' x ' + oi.h + ')');
      t.ok(info.cost + type.cost < oi.cost + R.type(o.type).cost, 'cheaper than ' + o.id);
    }
    t.ok(type.cost < R.type('pocketCoaster').cost && type.pieceCost < R.type('pocketCoaster').pieceCost, 'the cheapest coaster type');
    newGame();
    const ride = place('chalkSquares'), rt = T.rt(ride);
    t.eq(ride.op.cars, 1); t.eq(ride.op.trains, 3, 'three cars to begin with');
    t.eq(TR.maxTrains(ride), 5, 'six blocks: five cars');
    t.eq(R.capacity(ride), 12);
    // every hairpin is entered at walking pace
    const r = TR.testRun(ride, 9000), m = ride.tk.meas, q = ride.ratings;
    t.ok(r.ok && m, 'the test lap: ' + r.err + ' ' + ride.tk.fail);
    t.ok(m.gl >= 0.6 && m.gl <= 1.3, 'the hairpins pull to the side, not too hard: ' + m.gl);
    t.ok(m.gp <= 3.2 && m.gn >= -0.8 && m.hdrop >= 7 && m.drops >= 2, 'short steep drops: ' + m.gp + ' ' + m.gn + ' ' + m.hdrop + ' ' + m.drops);
    t.ok(q.excitement >= 4.8 && q.excitement <= 6.2, 'excitement ' + q.excitement);
    t.ok(q.intensity >= 4 && q.intensity <= 5.6, 'intensity ' + q.intensity);
    t.ok(q.nausea >= 2 && q.nausea <= 3.4, 'nausea ' + q.nausea);
    // five cars in blocks, 20,000 ticks: nobody meets, nobody stalls (a car let go from any block gets home)
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    G.sim.step(400);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 5 }).ok, 'five cars');
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    t.eq(ride.tk.trains.length, 5);
    const c0 = ride.st.cycles, w = watch(ride, 20000);
    t.ok(!w.fail && w.gap > 0.5, 'five cars keep apart: ' + JSON.stringify(w));
    t.ok(ride.st.cycles - c0 >= 40, 'and keep coming home: ' + (ride.st.cycles - c0) + ' departures');
    let held = 0;
    for (const h of rt.holds) if (h.kind === 'brake') held++;
    t.eq(held, 4, 'four brake runs, one before every hairpin and one in the home lane');
  }

  // ---------------------------------------------- the raft ride
  {
    const M = G.map, type = R.type('raftRide'), ds = T.design('heronWater'), flume = R.type('logFlume');
    t.ok(type && type.kind === 'tracked' && type.category === 'water' && type.family === 'flume' && type.wide, 'a second water ride, on a wide channel');
    t.eq(type.car.seats, 6, 'rafts for six'); t.eq(type.maxCars, 1); t.ok(type.flow > 0 && !type.powered);
    const rap = T.piece('rap'), wfl = T.piece('wfl');
    t.ok(rap && rap.special === 'rapids' && wfl && wfl.special === 'fall', 'rapids and a waterfall');
    t.eq(T.allowed(type, rap, 0), null); t.eq(T.allowed(type, wfl, 0), null); t.eq(T.allowed(type, T.piece('brk'), 0), null, 'gates');
    t.eq(T.allowed(flume, rap, 0), 'track.err.special', 'the log flume has no rapids'); t.eq(T.allowed(R.type('steelCoaster'), wfl, 0), 'track.err.special');
    t.eq(T.allowed(type, T.piece('sUU'), 0), 'track.err.slope', 'gentle slopes only'); t.eq(T.allowed(type, T.piece('spl'), 0), 'track.err.special');
    for (const lang of ['en', 'zh']) {
      G.i18n.setLang(lang);
      for (const k of ['ride.type.raftRide', 'ride.desc.raftRide', 'track.design.heronWater', 'ride.type.hopCoaster', 'ride.desc.hopCoaster', 'track.design.chalkSquares'])
        t.ok(G.t(k) && G.t(k) !== k, lang + ': ' + k);
    }
    G.i18n.setLang('en');

    // on level ground
    newGame();
    const dry = place('heronWater');
    t.eq(TR.maxTrains(dry), 3, 'four blocks: three rafts'); t.eq(dry.op.trains, 3); t.eq(R.capacity(dry), 18);
    let r = TR.testRun(dry, 9000), m = dry.tk.meas, q = dry.ratings;
    t.ok(r.ok && m, 'the test lap: ' + r.err + ' ' + dry.tk.fail);
    t.ok(q.excitement >= 4.3 && q.excitement <= 6, 'excitement ' + q.excitement);
    t.ok(q.intensity >= 0.8 && q.intensity <= 2.2, 'intensity ' + q.intensity);
    t.ok(q.nausea >= 0.3 && q.nausea <= 1.2, 'nausea ' + q.nausea);
    t.ok(m.vmax < 10 && m.gp < 2 && m.gl < 0.4, 'a gentle ride: ' + m.vmax + ' m/s, ' + m.gp + ' g');
    // white water counts: the same course without rapids and waterfall is duller
    newGame();
    const plain = place({ type: 'raftRide', pieces: ds.pieces.replace(/rap|wfl/g, 's00'), entrance: [0, -1], exit: [2, -1] });
    t.ok(TR.testRun(plain, 9000).ok);
    t.ok(q.excitement - plain.ratings.excitement > 0.6, 'rapids and the waterfall are worth ' + (q.excitement - plain.ratings.excitement).toFixed(2) + ' of excitement');
    t.ok(plain.tk.meas.time > m.time + 1, 'and rapids are faster water: ' + plain.tk.meas.time + ' s without, ' + m.time + ' s with');

    // on a lake shore: the level reach and the last turn lie over the water, a step above it
    newGame();
    const at = { design: 'heronWater', x: 26, y: 30, dir: 1 }, probe = T.placeDesign(at, { test: true, unlocked: true });
    t.ok(probe.ok);
    const Z0 = M.maxZ(26, 30), keep = {}, lake = {}, LAKE = ds.list.length - 4;      // the gate, the reach and the last turn
    for (const p of probe.parts) if (p.i < LAKE) keep[p.x + ',' + p.y] = 1;
    for (const h of probe.huts) keep[h.x + ',' + h.y] = 1;
    for (const p of probe.parts) if (p.i >= LAKE) for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) { const k = (p.x + dx) + ',' + (p.y + dy); if (!keep[k]) lake[k] = [p.x + dx, p.y + dy]; }
    for (const k in lake) M.setShape(lake[k][0], lake[k][1], Z0 - 3, 0, { force: true, ignoreOwnership: true });
    for (const k in lake) t.ok(M.setWater(lake[k][0], lake[k][1], Z0 - 1, { force: true }).ok);
    const onLake = probe.parts.filter((p) => M.waterZ(p.x, p.y) > 0);
    t.ok(onLake.length >= 6 && onLake.every((p) => p.i >= LAKE && p.z === Z0), onLake.length + ' tiles of the course lie over the lake');
    r = T.placeDesign(at, U);
    t.ok(r.ok, 'the design stands on a lake shore: ' + r.err);
    const ride = R.get(r.id), rt = T.rt(ride);
    t.ok(r.cost >= probe.cost && r.cost < probe.cost * 1.05, 'for about the same price (the posts reach the bed of the lake): ' + r.cost + ' / ' + probe.cost);
    // riders: wet from the rapids on, and they say so when they get off
    const said = [], off = [];
    R.setGuestHandler({ onBoard: () => true, onExit: (rd, id, why) => { off.push([id, why]); } });
    const say = G.guests.say;
    G.guests.say = function (g, key) { said.push(key); return say.apply(this, arguments); };
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    G.sim.step(60);
    const tr = ride.tk.trains[0];
    t.eq(tr.st, 'run');
    tr.n.push(7001, 7002, 7003);
    let wetAt = null, gap = 1e9;
    for (let i = 0; i < 4000 && off.length < 3; i++) {
      G.sim.step(1);
      if (!wetAt && tr.wet) wetAt = rt.P[rt.PI[T.segAt(rt, tr.s)]].def.id;
      for (const a of ride.tk.trains) for (const b of ride.tk.trains) if (a !== b) gap = Math.min(gap, fwd(b.s, a.s - type.car.len, rt.L));
    }
    G.guests.say = say;
    t.eq(wetAt, 'rap', 'the first rapids soak the riders');
    t.eq(off.length, 3, 'the riders get off at the station');
    t.ok(ride.tk.wet && ride.tk.wet.length === 6, 'and drip for a while: ' + JSON.stringify(ride.tk.wet));
    t.ok(gap > 0.3, 'three rafts keep apart: ' + gap.toFixed(1) + ' m');
    const w = watch(ride, 12000);
    t.ok(!w.fail && w.gap > 0.3, 'three rafts for 12,000 ticks: ' + JSON.stringify(w));
    t.ok(ride.st.cycles >= 12, 'departures: ' + ride.st.cycles);
  }

  // ---------------------------------------------- photo points in the built-in designs
  {
    // (the ported types' layouts, 49-tracktypes-more.js, are counted in test/coasters-fusion.test.mjs)
    const more = new Set(G.trackTypesMore ? G.trackTypesMore.designs.map((d) => d.id) : []);
    const withCam = T.designs().filter((d) => !more.has(d.id) && d.list.some((p) => p.p === 'pho')).map((d) => d.id);
    t.eq(withCam.sort().join(' '), 'brambleTwist chalkSquares heronWater otterFalls thereAndBack weathercock', 'six designs have a camera (two of them the stage-5 layouts)');
    for (const id of ['chalkSquares', 'heronWater', 'thereAndBack']) {
      newGame();
      const ride = place(id), rt = T.rt(ride), shots = [];
      t.eq(ride.photo, 1, id + ': one camera');
      const on = G.events.on('ridePhoto', (rd, info) => { if (rd === ride) shots.push(ride.tk.trains[info.train].v); });
      t.ok(TR.testRun(ride, 9000).ok);
      G.sim.step(600);
      G.events.off('ridePhoto', on);
      t.ok(shots.length >= 1, id + ': trains are photographed');
      // where the picture is worth having: at speed, just after the way down (or the launch)
      const cam = rt.P[rt.photos[0].i], before = rt.P[cam.i - 1].def, fast = R.typeOf(ride).flow ? 4 : 11;
      t.ok(Math.min(...shots) >= fast, id + ': at ' + (Math.min(...shots) * 3.6).toFixed(0) + ' km/h');
      t.ok(before.s0 < 0 || R.typeOf(ride).shuttle, id + ': the camera stands at the foot of a drop (after ' + before.id + ')');
    }
  }

  // ---------------------------------------------- capacity before the test run: estimated from the layout
  {
    let worst = 0, worstOld = 0, n = 0;
    for (const ds of T.designs()) {
      newGame();
      const ride = place(ds.id), type = R.typeOf(ride), rt = T.rt(ride), e = TR.estimate(ride);
      const cyc0 = R.kindOf(ride).cycleTicks(ride, type), cap0 = R.capacityPerMonth(ride);
      t.ok(e.lap > 5 && cyc0 > 0 && cap0 > 0, ds.id + ': an estimate before any train has run');
      t.ok(TR.testRun(ride, 9000).ok);
      const m = ride.tk.meas, err = Math.abs(e.lap / m.time - 1), old = Math.abs(rt.L / (type.powered || 8) / m.time - 1);
      t.ok(err <= 0.25, ds.id + ': estimated lap ' + e.lap.toFixed(1) + ' s, measured ' + m.time + ' s');
      if (!type.powered) { worst = Math.max(worst, err); worstOld = Math.max(worstOld, old); n++; t.ok(err < old, ds.id + ': nearer than length / 8 m/s (' + old.toFixed(2) + ')'); }
      const cap1 = R.capacityPerMonth(ride);
      t.ok(cap0 >= cap1 * 0.7 && cap0 <= cap1 * 1.3, ds.id + ': capacity a month ' + cap0 + ' before the test, ' + cap1 + ' after');
    }
    console.log('      lap estimate of ' + n + ' gravity designs: worst ' + (worst * 100).toFixed(0) + ' % off (length / 8 m/s: ' + (worstOld * 100).toFixed(0) + ' %)');
    // lift and trains count
    newGame();
    const ride = place('silverArrow'), type = R.typeOf(ride), ctl = R.kindOf(ride);
    const a = TR.estimate(ride).lap;
    t.ok(R.setOption({ id: ride.id, key: 'lift', value: 18 }).ok);
    const b = TR.estimate(ride).lap;
    t.ok(b > a + 3, 'a slower lift, a longer lap: ' + a.toFixed(1) + ' -> ' + b.toFixed(1) + ' s');
    t.ok(R.setOption({ id: ride.id, key: 'lift', value: 30 }).ok);
    const c1 = R.capacityPerMonth(ride), cy1 = ctl.cycleTicks(ride, type);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 2 }).ok);
    const c2 = R.capacityPerMonth(ride), g = TR.estimate(ride).gap;
    t.ok(c2 > c1 * 1.3 && c2 <= c1 * 2 + 1, 'a second train carries more, at most twice as many: ' + c1 + ' -> ' + c2);
    t.ok(g > 5 && ctl.cycleTicks(ride, type) >= Math.max(cy1, 2 * g * 30) - 1, 'the trains keep the longest block apart: ' + g.toFixed(1) + ' s');
    // a short oval with a long block: the block, not the lap, sets the pace of two trains
    newGame();
    const oval = place({ type: 'steelCoaster', pieces: 'stn*3 s0u+ suu+ su0+ s00*2 tl3 tl3 s0d sdd sd0 brk*2 s00*3 tl3 tl3', entrance: [0, 1], exit: [1, 1] });
    oval.op.minWait = 0;
    t.ok(R.setOption({ id: oval.id, key: 'trains', value: 2 }).ok, 'two trains: ' + TR.maxTrains(oval));
    const eo = TR.estimate(oval), one = eo.lap * 30 + oval.op.cars * type.car.seats * 7;
    t.near(ctl.cycleTicks(oval, type), Math.max(one, 2 * eo.gap * 30), 1.5, 'the cycle of two trains is the lap or twice the longest block, whichever is longer');
    t.ok(eo.gap > 0 && eo.gap < eo.lap, 'cycle ' + ctl.cycleTicks(oval, type) + ' ticks, lap and boarding ' + Math.round(one) + ', longest block ' + eo.gap.toFixed(1) + ' s');
  }
  t.eq(G.errors.count, 0, 'no errors: ' + JSON.stringify(G.errors.last));
}
