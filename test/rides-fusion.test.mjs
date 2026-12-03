// The ride-system ports of track G-RIDECORE (docs/fusion/PLAN.md section 3.2):
// boosters, the breakdown kinds and their reactions, brake-failure risk, track
// feature tags, the physics2 train step and rating terms, shelter and rain
// exposure, the duplicate-type price, design borrowing, the design source
// stamp and the fine telemetry chart.
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains, F = G.fusion;
  const U = { unlocked: true };
  const DT = 1 / G.C.TICKS_PER_SEC, ZM = G.C.ZU_M;
  const newGame = () => {
    G.newGame({ seed: 9, mapSize: 64, generator: G.mapgen.flat, noMoney: true });
    R.autoService = false;          // repairs are started by hand below (R.startRepair: what a mechanic does)
  };
  const place = (design, x, y, dir) => {
    const r = T.placeDesign({ design, x: x === undefined ? 20 : x, y: y === undefined ? 30 : y, dir: dir === undefined ? 1 : dir }, U);
    if (!r.ok) throw new Error('placeDesign ' + (design.id || design) + ': ' + r.err);
    return R.get(r.id);
  };
  const layout = (type, pieces) => ({ type, pieces, entrance: [0, -1], exit: [1, -1] });
  const frontPiece = (ride, tr) => { const rt = T.rt(ride); return rt.P[rt.PI[T.segAt(rt, tr.s)]]; };

  // ------------------------------------------------------------- boosters
  {
    t.ok(T.piece('bst') && T.piece('bst').special === 'booster', 'the booster piece');
    t.deepEq(T.piece('bst').feat, ['booster']);
    for (const id of ['loopCoaster', 'steelCoaster', 'launchShuttle']) t.eq(T.allowed(R.type(id), T.piece('bst'), 0), null, id + ' may have boosters');
    t.eq(T.allowed(R.type('timberCoaster'), T.piece('bst'), 0), 'track.err.special', 'the timber coaster has none');
    for (const kmh of [30, 40]) {
      newGame();
      const ride = place(layout('steelCoaster', 'stn*3 bst*4 s00 tr3 tr3 s00*8 tr3 tr3'));
      t.eq(ride.op.boosterSpeed, TR.BOOST_KMH[2], 'a ride that may have boosters starts at the standard booster speed');
      t.ok(R.options(ride).boosterSpeed, 'and offers the setting');
      t.ok(R.setOption({ id: ride.id, key: 'boosterSpeed', value: kmh }).ok);
      const r = TR.testRun(ride, 8000);
      t.ok(r.ok, 'a level circuit driven by boosters completes its lap at ' + kmh + ' km/h: ' + r.err);
      t.near(ride.tk.meas.vmax, kmh / 3.6, 0.06, 'boosters accelerate to the set speed and no further: ' + ride.tk.meas.vmax);
    }
    // a launched loop: no lift, the boosters give the speed for the loop
    newGame();
    const L = T.piece('loop').ex[0];
    const loop = place(layout('loopCoaster', 'stn*3 bst*8 loop tr3 tr3 s00*' + (11 + L) + ' tr3 tr3'));
    t.ok(R.setOption({ id: loop.id, key: 'boosterSpeed', value: 70 }).ok);
    const lr = TR.testRun(loop, 8000);
    t.ok(lr.ok && loop.tk.meas.inv === 1, 'a launched loop on boosters completes: ' + lr.err + ' ' + loop.tk.fail);
    t.ok(TR.estimate(loop).lap > 0 && Math.abs(TR.estimate(loop).lap / loop.tk.meas.time - 1) < 0.25, 'the lap estimate knows boosters: ' + TR.estimate(loop).lap + ' s against ' + loop.tk.meas.time);
    // the fine telemetry chart: four values a point, a point a metre or more apart; an output only
    const m = loop.tk.meas;
    t.ok(m.f && m.f.length >= m.c.length && m.f.length % 4 === 0 && m.fs >= 1, 'a finer chart beside the 96 points: ' + (m.f.length / 4) + ' points');
    const before = JSON.stringify(R.kindOf(loop).baseRatings(loop, R.typeOf(loop)));
    const keep = m.f; delete m.f;
    t.eq(JSON.stringify(R.kindOf(loop).baseRatings(loop, R.typeOf(loop))), before, 'nothing is rated by it');
    m.f = keep;
  }

  // ------------------------------------------------------------- breakdown kinds and their reactions
  {
    const B = R.BREAKDOWNS;
    const want = { safety: [240, false], restraint: [300, true], drive: [420, false], control: [330, false], brakes: [420, true],
      restraintOpen: [300, false], doorsShut: [300, true], doorsOpen: [300, false], vehicle: [480, true], lift: [480, true], pump: [540, true] };
    for (const k in want) t.ok(B[k] && B[k].fix === want[k][0] && B[k].hold === want[k][1] && B[k].react, 'breakdown ' + k + ' as the contract fixes it');
    for (const k in want) for (const lang of ['en', 'zh']) t.ok(G.i18n.tables[lang]['ride.bd.' + k], lang + ' name of ' + k);
    t.eq(R.reactionOf('lift'), 'lift'); t.eq(R.reactionOf('safety'), 'stop'); t.eq(R.reactionOf('nope'), 'stop');
    for (const d of R.types().filter((q) => q.kind === 'tracked')) t.ok(d.breakdowns && d.breakdowns.every((k) => B[k]), d.id + ' lists its breakdowns');

    // fix: the mechanic starts, and the ride runs again within the kind's repair time (and a slow update)
    const fixIt = (ride, kind) => {
      const n = R.startRepair(ride, 0);
      t.eq(n, B[kind].fix, kind + ': the repair takes its time');
      G.sim.step(n + 31);
      t.eq(ride.broken, null, kind + ': fixed within ' + n + ' ticks');
    };
    // lift: trains on the lift stop and are held there
    newGame();
    let ride = place('firstLoop');
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    let tr = null;
    for (let i = 0; i < 3000 && !tr; i++) { G.sim.step(1); tr = ride.tk.trains.find((q) => q.st === 'run' && (frontPiece(ride, q).fl & 1) && q.s > frontPiece(ride, q).s0 + 2); }
    t.ok(tr, 'a train climbs the lift');
    t.ok(R.kindOf(ride).breakdownKinds(ride, R.typeOf(ride)).indexOf('lift') >= 0, 'a ride with a lift can lose it');
    t.ok(R.breakDown(ride, 'lift'));
    G.sim.step(150);
    const s1 = tr.s;
    G.sim.step(200);
    t.ok(tr.v === 0 && Math.abs(tr.s - s1) < 1e-9 && (frontPiece(ride, tr).fl & 1), 'lift: the train on the lift stops and is held there');
    t.ok(!ride.tk.fail && ride.broken && ride.broken.kind === 'lift', 'no stall is made of it');
    fixIt(ride, 'lift');
    G.sim.step(60);
    t.ok(tr.s > s1 + 1, 'the chain pulls again');

    // pump: the boats drift to the lowest point and stop
    newGame();
    ride = place('millRace');
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    G.sim.step(700);
    t.ok(ride.tk.trains.some((q) => q.st === 'run' && q.v > 0.5), 'boats on their way');
    t.ok(R.breakDown(ride, 'pump'));
    G.sim.step(1500);
    t.ok(ride.tk.trains.every((q) => q.st !== 'run' || Math.abs(q.v) < 1e-6), 'pump: every boat out on the water has come to a stop: ' + ride.tk.trains.map((q) => q.st + ' ' + q.v.toFixed(2)).join(', '));
    t.ok(!ride.tk.fail && ride.broken.kind === 'pump', 'and lies there for the mechanic');
    fixIt(ride, 'pump');
    t.ok(ride.tk.trains.every((q) => !q.smk), 'boats brought in');

    // vehicle: one train stops where it is, smoking; the others stop at their blocks, nothing crashes
    newGame();
    ride = place('firstLoop');
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 2 }).ok);
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    let crash = 0;
    G.events.on('rideCrash', () => crash++);
    for (let i = 0; i < 3000 && !ride.tk.trains.some((q) => q.st === 'run' && q.v > 5); i++) G.sim.step(1);
    t.ok(R.breakDown(ride, 'vehicle'));
    const bad = ride.tk.trains[ride.broken.tr], sb = bad.s;
    t.ok(bad && bad.smk === 1 && bad.st === 'run', 'vehicle: the train out on the line is the one that broke down');
    G.sim.step(600);
    t.ok(bad.s === sb && bad.v === 0, 'it stands where it is');
    t.eq(crash, 0, 'nothing runs into it');
    t.ok(ride.tk.trains.every((q) => q === bad || q.st === 'load' || q.v === 0), 'the other train waits');
    fixIt(ride, 'vehicle');
    t.ok(ride.tk.trains.every((q) => !q.smk) && ride.tk.trains[0].s !== sb, 'the trains are brought back to the station');

    // restraintOpen: riders get off at the station, no train leaves
    newGame();
    ride = place('pebbleRun');
    const out = [];
    const own = R.guestHandler();
    R.setGuestHandler({ onBoard: () => true, onExit: (id, r, info) => out.push(info.reason) });
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    let next = 1, at = null;
    for (let i = 0; i < 6000 && !at; i++) {
      if (ride.queue.length < 10) { ride.queue.push(next++); ride.queueT.push(G.state.clock.tick); }
      G.sim.step(1);
      at = ride.tk.trains.find((q) => q.st === 'load' && q.n.length >= 2 && !q.ul);
    }
    t.ok(at, 'riders board');
    t.ok(R.breakDown(ride, 'restraintOpen'));
    G.sim.step(120);
    t.eq(at.n.length, 0, 'restraintOpen: the riders get off at the station');
    t.ok(at.st === 'load', 'and the train does not leave');
    G.sim.step(300);
    t.ok(at.st === 'load' && at.n.length === 0, 'nor does anybody board');
    fixIt(ride, 'restraintOpen');
    R.setGuestHandler(own);
  }

  // ------------------------------------------------------------- brake failure only on neglected rides
  {
    newGame();
    const ride = place('firstLoop');
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 3 }).ok);
    t.ok(R.kindOf(ride).canFailBrakes(ride, R.typeOf(ride)), 'three trains: the brakes can fail');
    const picks = (n) => { const c = {}; for (let i = 0; i < n; i++) { const k = R.pickBreakdown(ride); c[k] = (c[k] || 0) + 1; } return c; };
    ride.rel = 90; ride.inspected = G.state.clock.tick;
    t.ok(!R.brakeRisk(ride));
    let c = picks(10000);
    t.ok(!c.brakes, 'never above 50 % reliability with the inspection on time (10,000 picks): ' + JSON.stringify(c));
    t.ok(c.safety > 1500 && c.lift > 300 && c.vehicle > 800, 'the other kinds by their weights');
    ride.rel = 51; t.ok(!picks(10000).brakes, 'nor at 51 %');
    ride.rel = 45; t.ok(R.brakeRisk(ride));
    c = picks(10000);
    t.ok(c.brakes > 1000, 'under 50 % they can: ' + c.brakes);
    ride.rel = 90; ride.op.inspect = 10;
    G.sim.step(31 * G.C.TICKS_PER_DAY);
    ride.rel = 90;
    t.ok(R.inspectionOverdue(ride) && R.brakeRisk(ride) && picks(2000).brakes > 0, 'and with the inspection three intervals overdue');
    const st = R.statusInfo(ride);
    t.ok(st.warn && st.warn.key === 'ride.warn.brakesOverdue', 'the status line warns: ' + JSON.stringify(st.warn));
    G.sim.step(31);
    t.ok(G.state.news.items.some((n) => n.key === 'ride.news.brakesOverdue' || n.key === 'ride.news.brakesRel'), 'and the news, once');
    // never where the blocks are fail-safe, nor with one train
    const hop = place('chalkSquares', 20, 8);
    hop.rel = 10;
    t.ok(!R.brakeRisk(hop), 'a fail-safe ride is never at risk');
    let n = 0;
    for (let i = 0; i < 10000; i++) if (R.pickBreakdown(hop) === 'brakes') n++;
    t.eq(n, 0, 'never on a fail-safe ride');
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 1 }).ok);
    ride.rel = 10;
    n = 0;
    for (let i = 0; i < 10000; i++) if (R.pickBreakdown(ride) === 'brakes') n++;
    t.eq(n, 0, 'never on a single-train ride');
  }

  // ------------------------------------------------------------- track features
  {
    newGame();
    for (const p of T.pieces()) t.ok(Array.isArray(p.feat) && p.feat.length > 0, p.id + ' lists its features');
    t.deepEq(T.piece('sUU').feat, ['steep']); t.deepEq(T.piece('Bu0l').feat, ['gentle', 'banked']);
    t.deepEq(T.piece('Hr2u').feat, ['slopedTurn', 'helix', 'gentle', 'banked']); t.deepEq(T.piece('qr2u').feat, ['steepTurn', 'steep']);
    t.deepEq(T.piece('scl').feat, ['cork']); t.deepEq(T.piece('hlu').feat, ['halfLoop']);
    const steel = R.type('steelCoaster'), loop = R.type('loopCoaster');
    t.ok(T.typeFeatures(loop).loop && T.typeFeatures(loop).steep && T.typeFeatures(loop).halfLoop && T.typeFeatures(loop).cork, 'a looping coaster brings loops and what they need');
    const all = T.designs().length;
    const RS = G.research || (G.research = {}), had = RS.hasFeature;
    RS.hasFeature = () => false;                   // nothing researched
    try {
      t.eq(T.allowed(steel, T.piece('sUU'), 0), 'track.why.research', 'steep track needs its feature');
      t.eq(T.allowed(steel, T.piece('Tl3'), 0), 'track.why.research', 'so does banking');
      t.eq(T.allowed(steel, T.piece('tl3'), 0), null, 'a level turn is always there');
      t.eq(T.allowed(loop, T.piece('loop'), 0), null, 'inventing the looping coaster makes its loops available');
      t.eq(T.allowed(loop, T.piece('sUU'), 0), null, '... and the steep track they need');
      t.eq(T.allowed(loop, T.piece('Tl3'), 0), 'track.why.research', 'but not banking');
      const left = T.designs();
      t.ok(left.length < all && !left.some((d) => d.id === 'silverArrow') && left.some((d) => d.id === 'firstLoop'), 'designs that need a locked feature are left out: ' + left.map((d) => d.id).join(' '));
      for (const d of left) t.ok(d.list.every((p) => !T.missingFeature(R.type(d.type), T.piece(p.p))), d.id + ' uses only what is there');
      t.eq(T.placeDesign({ design: 'silverArrow', x: 20, y: 30, dir: 1 }, U).err, 'track.why.research', 'and cannot be placed');
      const st = T.start({ type: 'steelCoaster', x: 20, y: 40, dir: 1 }, U);
      t.ok(st.ok);
      t.ok(T.add({ id: st.id, piece: 's0u' }, { test: true }).ok, 'gentle slopes are always there');
      t.eq(T.add({ id: st.id, piece: 'b0l' }, { test: true }).err, 'track.why.research', 'piece by piece too');
    } finally { if (had) RS.hasFeature = had; else delete RS.hasFeature; }
    t.eq(T.designs().length, all, 'with everything invented every design is back');
  }

  // ------------------------------------------------------------- physics2: substeps keep the energy
  // A frictionless single car round the Pebble Run: between the lift and the brakes its energy may change only
  // by what the integration gets wrong. Measured against B's own step at an eighth of the tick, from the same
  // start, at the same places along the track.
  {
    newGame();
    const base = R.type('pocketCoaster');
    R.defineType(Object.assign({}, base, { id: 'fusionTestFree', friction: 0, drag: 0, minCars: 1, maxCars: 1, cars: 1, maxTrains: 1, research: null }));
    const run = (p2) => {
      newGame();
      F.set('physics2', p2);
      const ride = place(Object.assign({}, T.design('pebbleRun'), { id: undefined, type: 'fusionTestFree' }));
      const rt = T.rt(ride), clen = R.typeOf(ride).car.len;
      t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
      const pts = [];
      let left = false;
      for (let i = 0; i < 4000; i++) {
        G.sim.step(1);
        const tr = ride.tk.trains[0];
        if (tr.st !== 'run') { if (left) break; continue; }
        const pc = frontPiece(ride, tr), back = rt.P[rt.PI[T.segAt(rt, tr.s - clen)]];
        if ((pc.fl & 1) || pc.def.special || (back.fl & 1) || back.def.special) { if (left) break; continue; }
        left = true;
        pts.push([tr.s, tr.v]);
      }
      F.set('physics2', undefined);
      return { pts, rt, clen };
    };
    const p2 = run(true), b = run(false), rt = p2.rt, clen = p2.clen, h = DT / 8, lo = Math.min(...Array.from(rt.Z)), o = {};
    const wr = (s) => (s % rt.L + rt.L) % rt.L;
    // energy per kg (m2/s2) above the lowest rails, and B's step at h from the first point
    const energy = (s, v) => { TR.pose(rt, wr(s - clen / 2), o); return v * v / 2 + 9.81 * (o.z - lo) * ZM; };
    const compare = (pts) => {
      let s = p2.pts[0][0], v = p2.pts[0][1], k = 1, worst = 0;
      const e0 = energy(s, v);
      for (let i = 0; i < 8 * 4000 && k < pts.length; i++) {
        const sOld = s, vOld = v;
        v -= 9.81 * rt.TZ[T.segAt(rt, wr(s - clen / 2))] * h;
        s += v * h;
        while (k < pts.length && pts[k][0] >= sOld && pts[k][0] < s) {
          const f = (pts[k][0] - sOld) / (s - sOld), vr = vOld + (v - vOld) * f;
          worst = Math.max(worst, Math.abs(pts[k][1] * pts[k][1] - vr * vr) / 2 / e0);
          k++;
        }
      }
      return { worst, n: k };
    };
    const a = compare(p2.pts), c = compare(b.pts.filter((q) => q[0] >= p2.pts[0][0]));
    console.log('      frictionless circuit, energy against B\'s step at 1/8 tick: physics2 ' + (a.worst * 100).toFixed(2) + ' % (' + a.n + ' points), B step ' + (c.worst * 100).toFixed(2) + ' %');
    t.ok(p2.pts.length > 100 && a.n > 100, 'the car coasts a good way: ' + p2.pts.length + ' ticks');
    t.ok(a.worst < 0.01, 'physics2 keeps the energy within 1 % of B\'s step at an eighth of the tick: ' + (a.worst * 100).toFixed(3) + ' %');
  }

  // ------------------------------------------------------------- rating terms (physics2) on the built-in designs
  {
    F.set('physics2', true);
    for (const ds of T.designs()) {
      newGame();
      const ride = place(ds.id);
      t.ok(TR.testRun(ride, 9000).ok, ds.id + ' runs with physics2');
      const q = TR.ratingTerms(ride);
      t.ok(q.bonus >= 0 && q.bonus <= TR.TERMS_MAX + 1e-9, ds.id + ' terms add at most 10 %: ' + JSON.stringify(q));
      t.ok(q.req === true, ds.id + ' meets its type\'s requirements');
    }
    F.set('physics2', undefined);
  }

  // ------------------------------------------------------------- shelter and rain exposure
  {
    newGame();
    const M = G.map, x0 = 14, y0 = 30;
    // a plateau 20 zu high with a notch for the station: the rest of the circuit runs in a tunnel
    for (let y = 20; y < 46; y++) for (let x = 8; x < 40; x++) M.flattenTile(x, y, 20, { free: true });
    // (the station's three tiles, heading east from x0, lie at the foot)
    for (let x = x0; x < x0 + 3; x++) M.flattenTile(x, y0, 0, { free: true });
    const st = T.start({ type: 'steelCoaster', x: x0, y: y0, dir: 1, z: 0 }, U);
    if (!st.ok) t.ok(false, 'start ' + st.err);
    else {
      const ride = R.get(st.id);
      let ok = true;
      for (const p of T.parse('stn*2 s00 tr3 tr3 s00*4 tr3 tr3')) { const r = T.add({ id: ride.id, piece: p.p }, U); if (!r.ok) { ok = false; t.ok(false, 'add ' + p.p + ': ' + r.err); break; } }
      if (ok) {
        t.ok(ride.tk.closed, 'a closed circuit');
        t.near(T.shelteredShare(ride), 1, 1e-9, 'all of it in the tunnel or the station');
        t.eq(R.exposureOf(ride), 0, 'a fully tunnelled coaster: no rain reaches its riders');
      }
    }
    const open = place('pebbleRun', 20, 50);
    const share = T.shelteredShare(open);
    t.ok(share > 0 && share < 0.2, 'an open-air coaster: only its station is covered: ' + share);
    t.near(R.exposureOf(open), 1 - share, 1e-9);
  }

  // ------------------------------------------------------------- duplicate-type price, design source, borrowing
  {
    newGame();
    F.set('dupPrice', true);              // (the duplicate price has its own flag, off since the 2A BALANCE step)
    const a = place('pebbleRun', 20, 20), b = place('pebbleRun', 20, 44);
    for (const r of [a, b]) t.ok(TR.testRun(r, 8000).ok);
    t.ok(R.setStatus({ id: a.id, status: 'open' }).ok);
    const alone = R.fairPrice(a), aloneB = R.fairPrice(b);
    t.ok(!R.duplicated(a), 'one open ride of its type: no competition');
    t.ok(R.duplicated(b), 'a second ride of the type (closed) has the open one to compete with');
    t.ok(R.setStatus({ id: b.id, status: 'open' }).ok);
    G.sim.step(1);
    t.ok(R.duplicated(a) && R.duplicated(b), 'two open: both compete');
    t.near(R.fairPrice(a) / alone, R.DUPLICATE, 0.03, 'the fair price is a quarter less: ' + R.fairPrice(a) + ' against ' + alone);
    t.eq(R.fairPrice(b), R.fairPrice(a)); t.ok(aloneB < alone + 10);
    t.eq(R.fairPrice(a, true), alone, 'the price a guest judges by (the park rating\'s) leaves the duplicate out');
    F.set('dupPrice', false);
    t.ok(!R.duplicated(a) && R.fairPrice(a) === alone, 'with the flag off the price is B\'s');
    F.set('dupPrice', undefined);

    t.eq(a.tk.src, 'builtin', 'a built-in design is stamped builtin');
    const st = T.start({ type: 'pocketCoaster', x: 40, y: 10, dir: 1 }, U);
    t.eq(R.get(st.id).tk.src, 'built', 'a track laid piece by piece: built');
    // A built-in layout kept in the library, by saving a placed ride or through the export
    // text, is still built-in; only a layout of the player's own is 'library'.
    const sv = T.library.save(a, 'Test oval', { replace: true });
    t.ok(sv.ok, 'saved: ' + sv.err);
    const c = place(sv.id, 40, 30);
    t.eq(c.tk.src, 'builtin', 'a built-in ride saved to the library stays built-in');
    const text = T.library.exportText('pebbleRun');
    const im = T.library.importText(text);
    t.ok(im.ok, 'imported: ' + im.err);
    t.eq(place(im.id, 40, 50).tk.src, 'builtin', 'so does a built-in design taken in through its export text');
    const o = JSON.parse(text);
    o.pieces = o.pieces.replace('brk*2', 'brk s00');
    const own = T.library.importText(JSON.stringify(o));
    t.ok(own.ok, 'a changed layout imported: ' + own.err);
    t.eq(place(own.id, 8, 56).tk.src, 'library', 'a layout of the player\'s own from the library: library');

    const borrow = T.designs('steelCoaster', { borrow: true }).filter((d) => d.borrowed);
    t.ok(borrow.some((d) => d.id === 'pebbleRun@steelCoaster'), 'a steel coaster may run the pocket coaster\'s layouts: ' + borrow.map((d) => d.id).join(' '));
    t.ok(borrow.every((d) => R.type(T.design(d.borrowed).type).family === 'steel'), 'only of its own track family');
    t.ok(!T.designs('pocketCoaster', { borrow: true }).some((d) => d.id === 'silverArrow@pocketCoaster'), 'not a layout with slopes it cannot take');
    t.eq(T.designs('steelCoaster').filter((d) => d.borrowed).length, 0, 'only when asked for');
    const d = place('pebbleRun@steelCoaster', 20, 8);
    t.eq(d.type, 'steelCoaster'); t.eq(d.tk.src, 'builtin');
    t.ok(TR.testRun(d, 8000).ok, 'and it runs');
  }
}
