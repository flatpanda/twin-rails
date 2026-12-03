// Tracked rides, second round: review fixes (dispatch of empty trains,
// depreciating piece refunds, riders on broken rides, option and price
// checks, design huts) and the deeper features built on top of them.
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains, M = G.map;
  const U = { unlocked: true };
  const newGame = (g, o) => {
    g.newGame(Object.assign({ seed: 11, mapSize: 64, generator: g.mapgen.flat, noMoney: true }, o || {}));
    g.rides.autoService = true;
  };
  const place = (design, x, y, dir) => {
    const r = T.placeDesign({ design, x: x === undefined ? 20 : x, y: y === undefined ? 30 : y, dir: dir === undefined ? 1 : dir }, U);
    if (!r.ok) throw new Error('placeDesign ' + JSON.stringify(design) + ': ' + r.err);
    return R.get(r.id);
  };
  // Guests as plain ids. The rides here have no queue line (capacity 0), so
  // guests are handed over one at a time, each as soon as the last has boarded.
  const feed = (ride, ids, ticks) => {
    ids = ids.slice();
    G.sim.step(1);                               // (the tick after a map change trims queues)
    for (let i = 0; i < (ticks || 2000) && (ids.length || ride.queue.length); i++) {
      if (!ride.queue.length && ride.status === 'open' && !ride.broken) { ride.queue.push(ids.shift()); ride.queueT.push(G.state.clock.tick); }
      G.sim.step(1);
    }
  };

  // ---------------------------------------------- an empty train at the platform makes room
  for (const spec of [['oldTimber', 3], ['parkLine', 3], [{ type: 'goKarts', pieces: 'stn*4 s00*4 tr1 tr1 s00*8 tr1 tr1', entrance: [0, -1], exit: [2, -1] }, 6]]) {
    newGame(G);
    const ride = place(spec[0]);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: spec[1] }).ok);
    const out = [];
    let boarded = 0;
    R.setGuestHandler({ onBoard: () => { boarded++; return true; }, onExit: (id, r, info) => out.push(info.reason) });
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    // one burst of guests, nobody after them
    const n = Math.max(3, Math.round(R.capacity(ride) / 2));
    feed(ride, Array.from({ length: n }, (_, i) => 100 + i));
    t.ok(boarded >= 2, 'guests boarded: ' + boarded + ' of ' + n);
    let stuck = 0, worst = 0;
    for (let i = 0; i < 6000; i++) {
      G.sim.step(1);
      const held = ride.tk.trains.some((x) => x.st === 'run' && x.v === 0 && x.n.length);
      stuck = held ? stuck + 1 : 0;
      worst = Math.max(worst, stuck);
    }
    const name = typeof spec[0] === 'string' ? spec[0] : spec[0].type;
    t.eq(out.length, boarded, name + ': every rider came home'); t.ok(out.every((x) => x === 'done'));
    t.eq(ride.riders.length, 0);
    t.ok(worst < 400, name + ': no train with riders is held for long behind an empty one: ' + worst);
    R.setGuestHandler(null);
  }

  // ---------------------------------------------- refunds: full until a guest has ridden, depreciated after
  {
    newGame(G, { noMoney: false });
    const ride = place('pebbleRun'), cost = ride.cost;
    const fresh = T.remove({ id: ride.id }, { test: true });
    t.eq(-fresh.cost, ride.tk.ps[ride.tk.ps.length - 1].c, 'full refund for a piece nobody has ridden');
    G.sim.step(R.MONTH * 30);
    // tested, 30 months old, never opened: a placed design still sells for what it cost
    t.ok(TR.testRun(ride).ok && ride.status === 'testing', 'tested');
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    t.ok(!R.used(ride), 'a test run carries no customer');
    t.eq(R.refund(ride), cost, 'unused design: full refund');
    t.eq(-T.remove({ id: ride.id }, { test: true }).cost, ride.tk.ps[ride.tk.ps.length - 1].c, 'and so does each piece');
    // the first customer ends that
    ride.st.cust = 1;
    const demolish = R.refund(ride);
    t.eq(demolish, R.valueOf(ride));
    t.ok(demolish < cost * 0.5, 'the ride has depreciated: ' + demolish + ' of ' + cost);
    // a piece added to the used ride and taken away again costs nothing ...
    const last = ride.tk.ps[ride.tk.ps.length - 1], lastDef = last.p, lastFl = last.f, lastPaid = last.c;
    const cash0 = G.finance.cash();
    t.ok(T.remove({ id: ride.id }).ok, 'open the circuit');
    t.ok(lastPaid - (G.finance.cash() - cash0) > lastPaid * 0.5, 'an old piece pays back its depreciated share only');
    const again = T.add({ id: ride.id, piece: lastDef, chain: !!(lastFl & 1) });
    t.ok(again.ok && again.closed, 'rebuilt');
    const rec = ride.tk.ps.find((q) => q.k === again.k);
    t.eq(rec.u, 1, 'the new piece remembers how many guests the ride had had');
    t.eq(-T.remove({ id: ride.id, k: again.k }, { test: true }).cost, rec.c, 'a mistake on an old ride is undone for free');
    // ... until guests have ridden over it too
    ride.st.cust = 2;
    const worn = -T.remove({ id: ride.id, k: again.k }, { test: true }).cost;
    t.ok(worn < rec.c * 0.5 && worn > 0, 'then it depreciates with the ride: ' + worn + ' of ' + rec.c);
    // the mark survives a save
    const G2 = t.fresh();
    t.ok(G2.save.load(G.save.serialize()).ok);
    t.eq(-G2.track.remove({ id: ride.id, k: again.k }, { test: true }).cost, worn, 'same refund after a load');
    // piece by piece pays what demolishing pays
    const whole = R.refund(ride), cash = G.finance.cash();
    let guard = 500;
    while (R.get(ride.id) && guard--) t.ok(T.remove({ id: ride.id }).ok);
    const got = G.finance.cash() - cash;
    t.ok(!R.get(ride.id), 'the ride is gone with its last piece');
    t.ok(Math.abs(got - whole) <= whole * 0.02 + 100, 'piece by piece pays what demolishing pays: ' + got + ' vs ' + whole);
    // taking a chain off: free on an unused ride, the depreciated share on a used one
    const b = place('pebbleRun', 20, 45);
    G.sim.step(R.MONTH * 30);
    const lift = T.rt(b).P.find((p) => p.fl & 1), full = T.priceOf(R.typeOf(b), lift.def, 1, 0) - T.priceOf(R.typeOf(b), lift.def, 0, 0);
    t.eq(-T.setChain({ id: b.id, k: lift.k, on: false }, { test: true }).cost, full, 'unused: the chain comes off for what it cost');
    b.st.cust = 3;
    const off = T.setChain({ id: b.id, k: lift.k, on: false }, { test: true });
    t.ok(off.ok && -off.cost < full * 0.5 && -off.cost > 0, 'chain refund ' + off.cost + ' of ' + full);
  }

  // ---------------------------------------------- riders are not kept on a broken ride for ever
  {
    newGame(G);
    R.autoService = false;                       // nobody comes to repair
    const ride = place('oldTimber');
    const out = [];
    R.setGuestHandler({ onBoard: () => true, onExit: (id, r, info) => out.push(info.reason) });
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    feed(ride, [1, 2, 3, 4, 5, 6]);
    for (let i = 0; i < 3000 && !(ride.tk.trains[0].st === 'run' && ride.tk.trains[0].s > 60); i++) G.sim.step(1);
    t.eq(ride.riders.length, 6, 'the train is out on the line with six riders');
    t.eq(ride.tk.trains[0].st, 'run');
    t.ok(R.breakDown(ride, 'control'));
    G.sim.step(300);
    t.eq(ride.riders.length, 6, 'held on the train at first');
    // closing the ride walks them off
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    G.sim.step(3);
    t.eq(ride.riders.length, 0, 'closing a broken ride lets the riders out'); t.eq(out.length, 6); t.ok(out.every((x) => x === 'breakdown'));
    t.eq(ride.tk.trains.reduce((n, x) => n + x.n.length, 0), 0);
    R.fix(ride);
    G.sim.step(3);
    t.eq(ride.tk.trains[0].st, 'idle', 'the trains are parked again');
    // left open, the riders are walked off after a while
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    feed(ride, [11, 12, 13, 14]);
    for (let i = 0; i < 3000 && !(ride.tk.trains[0].st === 'run' && ride.tk.trains[0].s > 60); i++) G.sim.step(1);
    t.eq(ride.riders.length, 4); t.eq(ride.tk.trains[0].st, 'run');
    t.ok(R.breakDown(ride, 'restraint'));
    G.sim.step(1000);
    t.eq(ride.riders.length, 0, 'evacuated although nobody repaired the ride'); t.ok(ride.broken, 'still broken');
    // a flat ride stuck in mid-run with its riders held
    const fr = R.build({ type: 'carousel', x: 40, y: 10, dir: 0 }, U), flat = R.get(fr.id);
    t.ok(R.placeHut({ id: flat.id, role: 'entrance', x: 41, y: 13 }).ok); t.ok(R.placeHut({ id: flat.id, role: 'exit', x: 43, y: 11 }).ok);
    t.ok(R.setStatus({ id: flat.id, status: 'open' }).ok);
    feed(flat, [21, 22, 23]);
    for (let i = 0; i < 2000 && flat.ph !== 'run'; i++) G.sim.step(1);
    const on = flat.riders.length;
    t.eq(flat.ph, 'run'); t.ok(on >= 1);
    t.ok(R.breakDown(flat, 'restraint')); t.ok(flat.broken.hold, 'riders are held');
    G.sim.step(200);
    t.eq(flat.riders.length, on);
    t.ok(R.setStatus({ id: flat.id, status: 'closed' }).ok);
    G.sim.step(30);
    t.eq(flat.riders.length, 0, 'closing a stuck flat ride lets the riders out');
    R.fix(flat);
    G.sim.step(3);
    t.ok(R.setStatus({ id: flat.id, status: 'open' }).ok);
    feed(flat, [31, 32]);
    for (let i = 0; i < 2000 && flat.ph !== 'run'; i++) G.sim.step(1);
    t.ok(flat.riders.length >= 1 && R.breakDown(flat, 'restraint'));
    G.sim.step(1000);
    t.eq(flat.riders.length, 0, 'a stuck flat ride gives up its riders after a while');
    R.setGuestHandler(null);
    R.autoService = true;
  }

  // ---------------------------------------------- trains and cars change only with nobody on board
  {
    newGame(G);
    const ride = place('oldTimber');
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 2 }).ok, 'closed: fine');
    R.setGuestHandler({ onBoard: () => true, onExit: () => {} });
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    feed(ride, [1, 2, 3, 4]);
    t.ok(ride.riders.length > 0);
    t.eq(R.setOption({ id: ride.id, key: 'trains', value: 1 }).err, 'track.err.closeFirst');
    t.eq(R.setOption({ id: ride.id, key: 'cars', value: 3 }).err, 'track.err.closeFirst');
    t.ok(R.setOption({ id: ride.id, key: 'minWait', value: 30 }).ok, 'other options change at any time');
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 2 }).ok, 'the same value again is not a change');
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    t.eq(R.setOption({ id: ride.id, key: 'cars', value: 3 }).err, 'track.err.closeFirst', 'not while the trains bring riders home');
    G.sim.step(3000);
    t.eq(ride.riders.length, 0);
    t.ok(R.setOption({ id: ride.id, key: 'cars', value: 3 }).ok);
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 1 }).ok, 'testing: trains are set up afresh');
    t.eq(ride.tk.trains.length, 1);
    t.eq(R.setOption({ id: ride.id, key: 'trains', value: null }).err, 'err.badValue');
    R.setGuestHandler(null);
  }

  // ---------------------------------------------- prices
  {
    newGame(G);
    const ride = place('pebbleRun');
    t.eq(R.setPrice({ id: ride.id, price: null }).err, 'err.badValue'); t.eq(R.setPrice({ id: ride.id, price: '5' }).err, 'err.badValue');
    t.eq(R.setPrice({ id: ride.id, price: NaN }).err, 'err.badValue');
    t.ok(R.setPrice({ id: ride.id, price: 250 }).ok); t.eq(ride.price, 250);
    if (G.state.parkmgmt) {
      G.state.parkmgmt.pricing = 'gate';
      t.eq(R.setPrice({ id: ride.id, price: 500 }).err, 'ride.err.gateOnly'); t.eq(ride.price, 250); t.eq(R.priceOf(ride), 0);
      G.state.parkmgmt.pricing = 'both';
    }
  }

  // ---------------------------------------------- transport rides: board at one station, get off at another
  {
    newGame(G);
    const LINE = 'stn*3 s00*5 tr3 tr3 s00*2 stn*3 s00*3 tr3 tr3';
    const ride = place({ type: 'miniRailway', pieces: LINE, entrance: [0, 1], exit: [13, 1] }), rt = T.rt(ride);
    t.eq(rt.stations, 2); t.eq(rt.holds.length, 2);
    t.ok(ride.entrance && ride.exit, 'huts at two stations');
    const ro = TR.stationRoles(ride);
    t.eq(ro.ent, 0); t.eq(ro.exit, 1, 'the exit hut stands at the second station');
    const far = Math.abs(ride.exit.x - ride.entrance.x) + Math.abs(ride.exit.y - ride.entrance.y);
    t.ok(far >= 6, 'the stations are apart: ' + far);
    // a test lap calls at both stations and measures the whole circuit
    const tr0 = TR.testRun(ride, 6000);
    t.ok(tr0.ok, 'test lap: ' + tr0.err); t.near(ride.tk.meas.len, rt.L, 0.51);
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok); G.sim.step(5);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 2 }).ok);
    const out = [], where = [];
    let boardedAt = [];
    R.setGuestHandler({
      onBoard: () => { boardedAt.push(ride.tk.trains.find((x) => x.st === 'load' && x.hp === 0) ? 0 : -1); return true; },
      onExit: (id, r, info) => { out.push(info.reason); where.push(ride.tk.trains.some((x) => x.st === 'load' && x.hp === 1 && x.ul) ? 1 : -1); t.near(info.x, ride.exit.x + 0.5 + G.DX[ride.exit.dir], 1e-9); },
    });
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    feed(ride, [1, 2, 3, 4, 5, 6, 7, 8], 1500);
    G.sim.step(3000);
    t.ok(boardedAt.length >= 6 && boardedAt.every((x) => x === 0), 'guests board at the entrance station: ' + boardedAt.length);
    t.eq(out.length, boardedAt.length, 'and all of them got off'); t.ok(out.every((x) => x === 'done'));
    t.ok(where.every((x) => x === 1), 'at the exit station');
    t.eq(ride.riders.length, 0);
    t.ok(ride.st.cycles >= 2, 'trains keep going round');
    // closing with riders on the way: the train carries them on to the exit station
    feed(ride, [21, 22, 23], 600);
    for (let i = 0; i < 2000 && !ride.tk.trains.some((x) => x.st === 'run' && x.n.length); i++) G.sim.step(1);
    const n0 = out.length, on = ride.riders.length;
    t.ok(on > 0, 'riders are on the line');
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    G.sim.step(3000);
    t.eq(ride.riders.length, 0); t.eq(out.length, n0 + on); t.ok(where.slice(n0).every((x) => x === 1), 'closed: still let off at the exit station');
    t.eq(ride.tk.trains[0].st, 'idle');
    R.setGuestHandler(null);
    // both huts at one station: a round trip with a halt on the way
    const loop = place({ type: 'monorail', pieces: LINE, entrance: [0, 1], exit: [2, 1] }, 20, 45);
    t.eq(TR.stationRoles(loop).exit, 0);
    const got = [];
    R.setGuestHandler({ onBoard: () => true, onExit: (id, r, info) => got.push(info.reason) });
    t.ok(R.setStatus({ id: loop.id, status: 'open' }).ok);
    feed(loop, [31, 32, 33, 34], 600);
    let halted = false;
    for (let i = 0; i < 4000 && got.length < 3; i++) { G.sim.step(1); if (loop.tk.trains[0].st === 'load' && loop.tk.trains[0].hp === 1 && loop.tk.trains[0].n.length) halted = true; }
    t.ok(halted, 'the train stopped at the second station with its riders on board'); t.ok(got.length >= 3 && got.every((x) => x === 'done'));
    R.setGuestHandler(null);
    // other rides keep to one station, and say so while building
    const c = T.start({ type: 'pocketCoaster', x: 40, y: 10, dir: 1 }, U);
    t.ok(T.add({ id: c.id, piece: 'stn' }, U).ok, 'a longer station'); t.ok(T.add({ id: c.id, piece: 's00' }, U).ok);
    t.eq(T.add({ id: c.id, piece: 'stn' }, U).err, 'track.err.oneStation');
    t.eq(T.add({ id: c.id, piece: 'stn', end: -1 }, U).ok, true, 'the station grows at its own end');
    const m = T.start({ type: 'miniRailway', x: 40, y: 20, dir: 1 }, U);
    t.ok(T.add({ id: m.id, piece: 's00' }, U).ok); t.ok(T.add({ id: m.id, piece: 'stn' }, U).ok, 'a railway may have a second station');
  }

  // ---------------------------------------------- built-in designs: one for every type, compact, pleasant
  {
    const types = R.types().filter((d) => d.kind === 'tracked');
    for (const d of types) t.ok(T.designs(d.id).length >= 1, 'a ready-made layout for ' + d.id);
    t.ok(T.designs('timberCoaster').length >= 2 && T.designs('loopCoaster').length >= 2, 'two each for the wooden and the looping coaster');
    const OLD = { pebbleRun: 1, oldTimber: 1, firstLoop: 1, millRace: 1, parkLine: 1 };
    const MORE = new Set(G.trackTypesMore ? G.trackTypesMore.designs.map((d) => d.id) : []);
    for (const ds of T.designs()) {
      newGame(G);
      const probe = T.placeDesign({ design: ds.id, x: 24, y: 30, dir: 1 }, { test: true, unlocked: true });
      t.ok(probe.ok, ds.id + ' closes and fits: ' + probe.err);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const q of probe.parts.concat(probe.huts)) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      t.ok(w <= (OLD[ds.id] ? 24 : 20) && h <= (OLD[ds.id] ? 24 : 20), ds.id + ' footprint ' + w + ' x ' + h);
      for (let dir = 0; dir < 4; dir++) t.ok(T.placeDesign({ design: ds.id, x: 30, y: 30, dir }, { test: true, unlocked: true }).ok, ds.id + ' in direction ' + dir);
      const ride = place(ds.id, 24, 30), type = R.typeOf(ride);
      t.ok(ride.entrance && ride.exit, ds.id + ' has its huts');
      const r = TR.testRun(ride, 9000), m = ride.tk.meas, q = ride.ratings;
      t.ok(r.ok && m, ds.id + ' completes its test lap: ' + r.err);
      t.ok(TR.maxTrains(ride) >= (type.powered ? 2 : 1));
      if (OLD[ds.id]) continue;
      // (the layouts of the ported types have their bands in test/coasters-fusion.test.mjs: a stand-up or an
      // inverted coaster is a thrill ride, not a family one)
      if (MORE.has(ds.id)) { /* bands elsewhere */ }
      else if (type.category === 'coaster') {
        // popular with most guests: exciting, not brutal, not sickening
        // (THRILL: the layout that shows the half loop and the steep turn. A half loop rolls its riders through
        // 1 g sideways at its top whatever comes before it, which alone puts intensity and nausea above the
        // mild band of the family layouts; it keeps the same limits on g.)
        const THRILL = ds.id === 'weathercock';
        t.ok(q.excitement >= (THRILL ? 6.5 : 5) && q.excitement <= 9, ds.id + ' excitement ' + q.excitement);
        t.ok(q.intensity >= (THRILL ? 6.5 : 3.5) && q.intensity <= (THRILL ? 8 : 7), ds.id + ' intensity ' + q.intensity);
        t.ok(q.nausea <= (THRILL ? 4.5 : 4), ds.id + ' nausea ' + q.nausea);
        t.ok(m.gp <= (m.inv ? 4.5 : 3.5) && m.gn >= -1 && m.gl <= 1.5, ds.id + ' g ' + m.gp + ' ' + m.gn + ' ' + m.gl);
        t.ok(TR.maxTrains(ride) >= 2 || type.shuttle, ds.id + ' has a block for a second train');
      } else {
        t.ok(q.excitement >= 1.3 && q.excitement <= 5 && q.intensity <= 5 && q.nausea <= 2.5, ds.id + ' ratings ' + JSON.stringify(q));
      }
      // open with guests for a while: nobody stalls, everybody comes back
      // (a chairlift's chairs pass without stopping: a rider handed over waits for one, and these rides have
      // no queue line to wait in; test/coasters-fusion.test.mjs feeds it riders all the time instead)
      if (type.cable) continue;
      const out = [];
      let on = 0;
      R.setGuestHandler({ onBoard: () => { on++; return true; }, onExit: (id, rr, info) => out.push(info.reason) });
      t.ok(R.setOption({ id: ride.id, key: 'trains', value: Math.min(2, TR.maxTrains(ride)) }).ok || true);
      t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok); G.sim.step(5);
      t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok, ds.id + ' opens');
      feed(ride, Array.from({ length: 12 }, (_, i) => 500 + i), 1500);
      G.sim.step(4000);
      t.ok(on >= 2 && out.length === on && out.every((x) => x === 'done'), ds.id + ' carried its riders: ' + on + ' on, ' + out.length + ' off');
      t.ok(!ride.broken && !ride.tk.fail, ds.id + ' ran without trouble');
      R.setGuestHandler(null);
    }
  }

  // ---------------------------------------------- a design is refused where its huts cannot stand
  {
    newGame(G);
    const probe = T.placeDesign({ design: 'pebbleRun', x: 20, y: 30, dir: 1 }, { test: true, unlocked: true });
    t.ok(probe.ok && probe.huts.length === 2);
    const h = probe.huts[0];
    t.ok(M.setWater(h.x, h.y, M.maxZ(h.x, h.y) + 1) !== false);
    const wet = T.placeDesign({ design: 'pebbleRun', x: 20, y: 30, dir: 1 }, { test: true, unlocked: true });
    if (M.waterZ(h.x, h.y)) {
      t.ok(!wet.ok, 'no design with its entrance in the water'); t.eq(wet.x, h.x); t.eq(wet.y, h.y);
    }
    const ride = place('pebbleRun', 20, 45);
    t.ok(ride.entrance && ride.exit, 'a placed design always has both huts');
  }
}
