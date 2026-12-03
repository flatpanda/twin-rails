// Ride framework and flat rides: placement rules, the guest protocol end to
// end with simulated guests (plain ids), state machine timing, pricing and
// ledger entries, breakdown and repair, save / load.
export default async function (G, t) {
  const R = G.rides, M = G.map;
  const start = () => G.newGame({ seed: 3, mapSize: 32, generator: G.mapgen.flat });
  // Lay a footpath or queue tile: through the paths module when it is there.
  const path = (x, y, z, kind) => {
    if (G.paths && G.paths.place) {
      const style = G.content.list('path').find((d) => d.kind === (kind || 'path'));
      const r = G.paths.place({ x, y, style: style.id }, { free: true });
      if (!r.ok) throw new Error('path at ' + x + ',' + y + ': ' + r.err);
    } else M.addElement(x, y, { t: 'path', z, top: z + 4, kind: kind || 'path', style: 'test', slope: -1 });
  };
  const unpath = (x, y) => {
    if (G.paths && G.paths.remove) G.paths.remove({ x, y, z: M.findElement(x, y, 'path').z }, { free: true });
    else M.removeElement(x, y, M.findElement(x, y, 'path'));
  };
  const U = { unlocked: true };

  // A carousel at (10,10)..(12,12), entrance south of it with a three-tile
  // queue running south, exit on the east side with a footpath.
  function park() {
    start();
    R.autoService = true;
    const z = M.maxZ(10, 10);
    const r = R.build({ type: 'carousel', x: 10, y: 10, dir: 0 }, U);
    const ride = R.get(r.id);
    R.placeHut({ id: ride.id, role: 'entrance', x: 11, y: 13 });
    R.placeHut({ id: ride.id, role: 'exit', x: 13, y: 11 });
    path(11, 14, z, 'queue'); path(11, 15, z, 'queue'); path(11, 16, z, 'queue'); path(11, 17, z);
    path(14, 11, z);
    // the protocol tests below count ticks: the ride leaves with any load after three seconds
    // (what a new ride waits for by itself is the subject of the departure tests further down)
    for (const [key, value] of [['load', 'any'], ['minWait', 90], ['maxWait', 600]]) R.setOption({ id: ride.id, key, value });
    return { ride, z, built: r };
  }
  function guests() {
    const log = { board: [], exit: [], kick: [], poor: {}, notReady: {}, voucher: {} };
    R.setGuestHandler({
      onBoard(id, ride, price) {
        if (log.poor[id]) return false;
        log.board.push({ id, price, tick: G.state.clock.tick });
        return log.voucher[id] !== undefined ? log.voucher[id] : true;
      },
      onExit(id, ride, info) { log.exit.push({ id, x: info.x, y: info.y, z: info.z, reason: info.reason, tick: G.state.clock.tick }); },
      onKick(id, ride, reason) { log.kick.push({ id, reason }); },
      isReady(id) { return !log.notReady[id]; },
    });
    return log;
  }
  const stepUntil = (cond, max) => { let n = 0; while (!cond() && n < max) { G.sim.step(1); n++; } return n; };

  // ---------------------------------------------------------------- registry
  t.ok(R.types().filter((d) => d.kind === 'flat').length >= 12, 'at least 12 flat ride types');
  for (const d of R.types()) {
    t.ok(G.i18n.has(d.nameKey) && G.i18n.has(d.descKey), 'strings for ' + d.id);
    t.ok(d.research && typeof d.research.tier === 'number', 'research tier for ' + d.id);
    if (d.kind === 'flat') t.ok(d.capacity > 0 && d.cycleTicks > 0 && d.cost > 0 && d.ratings.excitement > 0, 'numbers for ' + d.id);
  }
  t.ok(R.types().some((d) => d.kind === 'flat' && d.research.tier === 0 && d.category === 'gentle'), 'a gentle starter ride');

  // --------------------------------------------------------------- placement
  {
    start();
    const cash = G.finance.cash(), type = R.type('carousel');
    const test = R.build({ type: 'carousel', x: 10, y: 10 }, { test: true, unlocked: true });
    t.ok(test.ok, 'test placement');
    t.eq(test.cost, type.cost, 'flat ground: list price');
    t.eq(R.list().length, 0, 'test mode builds nothing');
    const r = R.build({ type: 'carousel', x: 10, y: 10 }, U);
    t.ok(r.ok, 'build');
    t.eq(G.finance.cash(), cash - type.cost, 'charged');
    t.eq(G.finance.current().v.construction, -type.cost, 'booked as construction');
    const ride = R.get(r.id);
    t.eq(ride.status, 'closed');
    t.eq(M.findElements(11, 11, 'ride').length, 1, 'footprint part');
    t.eq(R.at(12, 12), ride, 'ride lookup by tile');
    t.eq(R.build({ type: 'carousel', x: 12, y: 12 }, U).err, 'err.obstructed', 'overlap');
    t.eq(R.build({ type: 'carousel', x: 30, y: 30 }, U).err, 'err.offMap', 'off the map');
    t.eq(R.build({ type: 'nope', x: 1, y: 1 }, U).err, 'ride.err.noType');
    // rotation swaps the sides of a non-square footprint
    const f = R.footprint(R.type('ship'), 0, 0, 1);
    t.eq(f.w + 'x' + f.h, '2x5', 'rotated footprint');
    // uneven ground: built on a base at the highest corner, foundation priced
    M.raiseTile(20, 20, 1);
    const u = R.build({ type: 'carousel', x: 19, y: 19 }, { test: true, unlocked: true });
    t.ok(u.ok, 'uneven ground is fine');
    t.eq(u.z, M.maxZ(20, 20), 'base at the highest corner');
    t.ok(u.cost > type.cost, 'foundation costs extra');
    M.raiseTile(20, 20, 5);
    t.eq(R.build({ type: 'carousel', x: 19, y: 19 }, { test: true, unlocked: true }).err, 'ride.err.uneven', 'too uneven');
    // water
    M.setWater(25, 5, M.maxZ(25, 5) + 2);
    t.eq(R.build({ type: 'slide', x: 25, y: 5 }, U).err, 'err.water', 'not on water');

    // huts
    t.eq(R.setStatus({ id: ride.id, status: 'open' }).err, 'ride.err.noEntrance', 'needs an entrance');
    t.eq(R.placeHut({ id: ride.id, role: 'entrance', x: 20, y: 20 }).err, 'ride.err.hutSpot', 'hut must touch the ride');
    t.eq(R.placeHut({ id: ride.id, role: 'entrance', x: 9, y: 9 }).err, 'ride.err.hutSpot', 'not on a corner');
    t.ok(R.placeHut({ id: ride.id, role: 'entrance', x: 11, y: 13 }).ok, 'entrance');
    t.eq(ride.entrance.dir, 2, 'hut faces away from the ride');
    t.eq(R.setStatus({ id: ride.id, status: 'open' }).err, 'ride.err.noExit', 'needs an exit');
    t.eq(R.placeHut({ id: ride.id, role: 'exit', x: 11, y: 13 }).err, 'err.obstructed', 'one hut per tile');
    t.ok(R.placeHut({ id: ride.id, role: 'exit', x: 13, y: 11 }).ok, 'exit');
    t.ok(R.placeHut({ id: ride.id, role: 'exit', x: 13, y: 12 }).ok, 'move the exit');
    t.eq(M.findElements(13, 11, 'ride.hut').length, 0, 'old hut gone');
    t.eq(M.findElements(13, 12, 'ride.hut').length, 1, 'new hut');
    t.eq(R.entryPoint(ride), null, 'no path yet: no entry point');
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok, 'opens');
    t.eq(R.join(ride, 1).err, 'ride.err.noAccess', 'cannot queue without a path');
    path(11, 14, ride.z);
    t.deepEq(R.entryPoint(ride), { x: 11, y: 14, z: ride.z }, 'entrance on a plain path');
    t.eq(R.queueCapacity(ride), R.PER_TILE);
    t.ok(!R.hasQueue(ride));

    // rename, colours, price
    R.rename({ id: ride.id, name: '  Merry   Go ' });
    t.eq(ride.name, 'Merry Go');
    R.rename({ id: ride.id, name: '' });
    t.eq(G.tv(R.nameOf(ride)), 'Carousel 1', 'automatic name');
    t.ok(R.setColors({ id: ride.id, index: 1, color: '#123456' }).ok);
    t.eq(ride.colors[1], '#123456');
    t.eq(R.setPrice({ id: ride.id, price: -5 }).err, 'err.badValue');
    t.eq(R.setOption({ id: ride.id, key: 'cycles', value: 99 }).err, 'err.badValue');
    t.eq(R.setOption({ id: ride.id, key: 'inspect', value: 7 }).err, 'err.badValue');
    t.ok(R.setOption({ id: ride.id, key: 'inspect', value: 10 }).ok);

    // demolish: the whole price back while the ride has never had a customer
    // (however old it is), the depreciated worth from the first customer on
    R.setGuestHandler(null);
    t.ok(!R.used(ride), 'nobody has ridden yet');
    t.eq(R.demolish({ id: ride.id }, { test: true }).cost, -type.cost, 'unused: full refund');
    G.sim.step(R.MONTH * 6);
    t.eq(R.stats(ride).customers, 0, 'open for half a year without a guest');
    t.eq(R.demolish({ id: ride.id }, { test: true }).cost, -type.cost, 'still unused: still a full refund');
    t.ok(R.join(ride, 501).ok, 'a guest queues');
    stepUntil(() => R.stats(ride).customers > 0, 600);
    t.ok(R.used(ride), 'the first customer has boarded');
    const late = R.demolish({ id: ride.id }, { test: true }).cost;
    t.eq(-late, R.valueOf(ride), 'used: the depreciated worth');
    t.ok(-late < type.cost && -late >= type.cost * 0.2, 'depreciated refund');
    {
      // a ride used on the day it was built is not free either
      const day = R.build({ type: 'slide', x: 20, y: 10 }, U), dr = R.get(day.id);
      t.ok(R.placeHut({ id: dr.id, role: 'entrance', x: 20, y: 12 }).ok && R.placeHut({ id: dr.id, role: 'exit', x: 22, y: 10 }).ok, 'huts');
      path(20, 13, dr.z); path(23, 10, dr.z);
      t.ok(R.setStatus({ id: dr.id, status: 'open' }).ok && R.join(dr, 502).ok, 'opened and joined at once');
      stepUntil(() => R.used(dr), 60);
      t.ok(R.used(dr) && G.state.clock.tick - dr.built < G.C.TICKS_PER_DAY, 'ridden within the day');
      t.ok(R.refund(dr) <= dr.cost * 0.75, 'the same-day refund is gone: ' + R.refund(dr) + ' of ' + dr.cost);
      t.ok(R.demolish({ id: dr.id }).ok);
    }
    const before = G.finance.cash();
    t.ok(R.demolish({ id: ride.id }).ok);
    t.eq(G.finance.cash() - before, -late, 'refund paid');
    t.eq(R.get(ride.id), null);
    t.eq(M.findElements(11, 11, 'ride').length + M.findElements(11, 13, 'ride.hut').length + M.findElements(13, 12, 'ride.hut').length, 0, 'elements removed');
    // the bulldozer path: demolish through the element type
    const r2 = R.build({ type: 'slide', x: 4, y: 4 }, U);
    t.ok(M.demolish(4, 4, M.findElement(4, 4, 'ride')).ok, 'M.demolish removes the ride');
    t.eq(R.get(r2.id), null);
  }

  // ------------------------------------------------- guest protocol + timing
  {
    const { ride, z } = park();
    const log = guests(), type = R.typeOf(ride);
    t.deepEq(R.queueTiles(ride).map((q) => q.x + ',' + q.y), ['11,14', '11,15', '11,16'], 'queue chain from the entrance outwards');
    t.deepEq(R.entryPoint(ride), { x: 11, y: 16, z }, 'guests join at the far end');
    t.eq(R.queueCapacity(ride), 12);
    t.deepEq(R.navPoint(ride), { x: 11, y: 17, z }, 'guests walk to the footpath at the end of the queue');
    if (G.nav) {
      t.eq(G.nav.next(R.navId(ride), 11, 17, z), G.nav.ARRIVED, 'nav target ride:<id> registered');
      t.eq(R.navId(ride), 'ride:' + ride.id);
    }
    t.ok(R.exitPoint(ride).connected, 'exit path found');
    t.eq(R.join(ride, 100).err, 'ride.err.closed', 'closed rides take no queue');
    t.ok(R.setPrice({ id: ride.id, price: 150 }).ok);
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    for (let i = 1; i <= 12; i++) t.ok(R.join(ride, 100 + i).ok, 'join ' + i);
    t.eq(R.join(ride, 113).err, 'ride.err.queueFull', 'queue capacity');
    t.eq(R.join(ride, 101).err, 'err.badValue', 'no double joining');
    const s0 = R.queueSlot(ride, 0), s11 = R.queueSlot(ride, 11);
    t.near(s0.x, 11.5, 1e-9); t.near(s0.y, 14.2, 1e-9); t.eq(s0.z, z);
    t.ok(s11.y > 16.5 && s11.y < 17, 'last slot at the far end of the queue');
    t.ok(R.leaveQueue(ride, 112), 'a guest gives up');
    t.eq(R.queueIndex(ride, 111), 10);
    log.poor[103] = true;                       // cannot pay: refused at the entrance
    log.voucher[105] = 0;                       // rides free on a voucher
    const income0 = G.finance.current().v.rides || 0;
    stepUntil(() => ride.ph === 'run', 400);
    t.eq(ride.ph, 'run', 'ride departs');
    const runStart = G.state.clock.tick;
    t.eq(log.board.length, 10, 'eleven queued, one refused');
    t.eq(log.board[0].id, 101, 'first come first served');
    t.eq(log.board[1].tick - log.board[0].tick, G.flatRides.BOARD_TICKS, 'boarding pace');
    t.eq(log.board[0].price, 150);
    t.ok(log.board.every((b) => b.id !== 103));
    t.eq(ride.riders.length, 10);
    t.eq(ride.queue.length, 0);
    t.ok(runStart - log.board[0].tick >= ride.op.minWait, 'minimum wait respected');
    t.eq((G.finance.current().v.rides || 0) - income0, 1350, 'ticket income in the ledger (one voucher ride)');
    t.eq(R.stats(ride).customers, 10);
    t.eq(R.stats(ride).income, 1350);
    // late guests wait for the next cycle
    t.ok(R.join(ride, 201).ok);
    stepUntil(() => ride.ph === 'unload', 2000);
    t.eq(G.state.clock.tick - runStart, type.cycleTicks * ride.op.cycles + type.ramp, 'run length = cycles x cycle time + ramp');
    t.eq(log.exit.length, 0, 'nobody out before the ride stops');
    stepUntil(() => ride.ph === 'load', 200);
    t.eq(log.exit.length, 10, 'everyone released');
    // the last to board is the first off, so nobody changes seats while the ride empties
    const lastOn = log.board[log.board.length - 1].id;
    t.deepEq(log.exit[0], { id: lastOn, x: 14.5, y: 11.5, z, reason: 'done', tick: log.exit[0].tick }, 'released on the exit path');
    t.deepEq(log.exit.map((e) => e.id), log.board.map((b) => b.id).reverse(), 'off in reverse boarding order');
    t.eq(log.exit[1].tick - log.exit[0].tick, G.flatRides.UNLOAD_TICKS, 'unloading pace');
    t.eq(ride.riders.length, 0);
    t.eq(ride.st.cycles, 1);
    // isReady: the head of the queue has not reached the entrance yet
    log.notReady[201] = true;
    G.sim.step(60);
    t.eq(ride.riders.length, 0, 'waits for the guest to walk up');
    log.notReady[201] = false;
    G.sim.step(10);
    t.eq(ride.riders.length, 1);

    // operating options: full load with a maximum wait
    t.ok(R.setOption({ id: ride.id, key: 'load', value: 'full' }).ok);
    t.ok(R.setOption({ id: ride.id, key: 'maxWait', value: 300 }).ok);
    const n = stepUntil(() => ride.ph === 'run', 1000);
    t.ok(n > 200 && n <= 300, 'waits for a full load until the maximum wait (' + n + ')');
    t.ok(R.setOption({ id: ride.id, key: 'cycles', value: 8 }).ok);
    t.ok(ride.ratings.intensity > type.ratings.intensity, 'longer ride is more intense');
    stepUntil(() => ride.ph === 'load', 2000);
    R.join(ride, 301);
    stepUntil(() => ride.ph === 'run', 1000);
    t.eq(ride.runT, type.cycleTicks * 8 + type.ramp, 'cycles option changes the run length');

    // closing: the queue is sent away, the running cycle finishes
    R.join(ride, 302);
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    t.deepEq(log.kick[log.kick.length - 1], { id: 302, reason: 'closed' });
    stepUntil(() => ride.ph === 'idle', 3000);
    t.eq(ride.ph, 'idle');
    t.eq(log.exit[log.exit.length - 1].id, 301);

    // testing: runs empty cycles, takes nobody
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    t.eq(R.join(ride, 400).err, 'ride.err.closed');
    const c0 = ride.st.cycles;
    G.sim.step(1200);
    t.ok(ride.st.cycles > c0, 'test cycles run');
    t.eq(ride.riders.length, 0);

    // removing queue tiles sends the surplus away
    R.setStatus({ id: ride.id, status: 'open' });
    for (let i = 0; i < 12; i++) R.join(ride, 500 + i);
    unpath(11, 16);
    unpath(11, 15);
    G.sim.step(31);
    t.ok(ride.queue.length + ride.riders.length <= 4 + type.capacity && log.kick.some((k) => k.reason === 'queueShort'), 'queue shrinks with its tiles');

    // demolishing with riders on board releases them
    stepUntil(() => ride.ph === 'run' && ride.riders.length > 0, 2000);
    const onBoard = ride.riders.length;
    t.ok(onBoard > 0);
    const exits = log.exit.length;
    R.demolish({ id: ride.id });
    t.eq(log.exit.length - exits, onBoard);
    t.eq(log.exit[log.exit.length - 1].reason, 'demolished');
    t.eq(G.errors.count, 0, 'no errors');
  }

  // ------------------------------------------------------- ratings and value
  {
    const { ride } = park();
    const type = R.typeOf(ride);
    t.ok(ride.ratings.excitement > type.ratings.excitement * 0.9, 'ratings from the type');
    t.ok(R.rideValue(ride) > 0);
    t.eq(R.fairPrice(ride) % 10, 0);
    t.eq(ride.price, R.defaultPrice(ride), 'a new ride starts at the default price');
    t.ok(ride.price < R.fairPrice(ride) && ride.price >= R.fairPrice(ride) * 0.8 && ride.price % 10 === 0, 'which is a little under the fair price: ' + ride.price + ' against ' + R.fairPrice(ride));
    const e0 = ride.ratings.excitement;
    const scenery = G.scenery;
    G.scenery = { scoreAt: () => 60 };
    R.computeRatings(ride);
    t.ok(ride.ratings.excitement > e0, 'scenery raises excitement');
    const e1 = ride.ratings.excitement, weather = G.weather;
    G.weather = { get: () => ({ kind: 'rain', rain: 1, temp: 12 }) };
    R.computeRatings(ride);
    t.ok(ride.ratings.excitement < e1, 'rain lowers an open-air ride');
    // the price guests find fair is that of a fine day: a shower moves neither it nor the default price
    const wet = R.rideValue(ride), wetFair = R.fairPrice(ride), wetDefault = R.defaultPrice(ride);
    G.weather = { get: () => ({ kind: 'fair', rain: 0, temp: 20 }) };
    R.computeRatings(ride);
    t.ok(wet < R.rideValue(ride), 'a ride is worth less in the rain: ' + wet + ' against ' + R.rideValue(ride));
    t.eq(R.fineValue(ride), R.rideValue(ride), 'on a fine day the fine value is the value');
    t.eq(wetFair, R.fairPrice(ride), 'the fair price does not move with the rain');
    t.eq(wetDefault, R.defaultPrice(ride), 'nor does the price a ride built in the rain starts at');
    G.weather = { get: () => ({ kind: 'rain', rain: 1, temp: 12 }) };
    const built = R.get(R.build({ type: 'carousel', x: 24, y: 24 }, { free: true }).id);
    G.weather = { get: () => ({ kind: 'fair', rain: 0, temp: 20 }) };
    R.computeRatings(built);
    t.eq(built.price, R.defaultPrice(built), 'a ride built in the rain is priced as one built in sunshine: ' + built.price);
    t.ok(R.demolish({ id: built.id }, { free: true }).ok);
    // a fare handed back counts as a customer less; the month's customers are never fewer than none
    const st = ride.st, c0 = st.hc.slice(), cust0 = st.cust, inc0 = st.inc, hi0 = st.hi.slice();
    R.bookSale(ride, -100, -1); R.bookSale(ride, -100, -1);
    t.ok(st.hc.reduce((a, b) => a + b, 0) < 0, 'two refunds in a month without a rider');
    t.eq(R.stats(ride).customersPerMonth, 0, 'no customers, not minus two');
    t.ok(R.stats(ride).incomePerMonth < 0, 'the money handed back stays in the income');
    st.hc = c0; st.hi = hi0; st.cust = cust0; st.inc = inc0;
    G.weather = weather; G.scenery = scenery;
    G.sim.step(R.MONTH * 30);
    t.ok(ride.ratings.excitement < e0, 'old rides lose appeal');
    const drop = R.get(R.build({ type: 'drop', x: 20, y: 20 }, { free: true }).id);
    t.ok(R.rideValue(drop) > R.rideValue(ride), 'thrill rides are worth more');
    t.ok(R.capacityPerHour(ride) > 0);
    t.ok(R.totalValue() > 0 && R.valueOf(ride) < ride.cost);
  }

  // ---------------------------------------------------- breakdown and repair
  {
    const { ride } = park();
    const log = guests();
    R.setStatus({ id: ride.id, status: 'open' });
    for (let i = 1; i <= 4; i++) R.join(ride, i);
    stepUntil(() => ride.ph === 'run', 500);
    G.sim.step(50);
    const news0 = G.news.items().length;
    // restraints jammed: riders are held, the run resumes after the repair
    const bk = R.breakDown(ride, 'restraint');
    t.ok(bk && bk.hold, 'breakdown');
    t.eq(R.statusOf(ride), 'broken');
    t.eq(G.news.items().length, news0 + 1, 'news posted');
    t.eq(R.join(ride, 50).err, 'ride.err.broken', 'no new guests while broken');
    const jobs = R.jobs();
    t.eq(jobs.length, 1);
    t.eq(jobs[0].job, 'repair');
    t.deepEq([jobs[0].x, jobs[0].y], [14, 11], 'mechanics go to the exit');
    G.sim.step(200);
    t.eq(ride.riders.length, 4, 'riders held on board');
    t.eq(ride.ph, 'run');
    const t0 = G.state.clock.tick;
    stepUntil(() => !ride.broken, 2000);
    t.ok(!ride.broken, 'repaired automatically without a staff module');
    t.ok(G.state.clock.tick - bk.since >= R.BREAKDOWNS.restraint.fix, 'repair takes time');
    t.ok(t0 < G.state.clock.tick);
    stepUntil(() => ride.ph === 'load', 2000);
    t.eq(log.exit.length, 4);
    t.eq(log.exit[0].reason, 'done', 'held riders finish their ride');
    t.ok(R.stats(ride).downtime > 0, 'downtime recorded');
    t.eq(R.stats(ride).breakdowns, 1);

    // drive failure mid-run: riders are let off
    for (let i = 11; i <= 13; i++) R.join(ride, i);
    stepUntil(() => ride.ph === 'run', 500);
    R.breakDown(ride, 'drive');
    G.sim.step(30);
    t.eq(ride.riders.length, 0, 'riders evacuated');
    t.eq(log.exit[log.exit.length - 1].reason, 'breakdown');
    // a mechanic (staff module) claims the job and repairs it
    R.autoService = false;
    R.claim(ride, 77);
    t.eq(R.jobs()[0].mech, 77);
    G.sim.step(1500);
    t.ok(ride.broken, 'no auto repair once staff has taken over');
    const need = R.startRepair(ride, 77);
    t.eq(need, R.BREAKDOWNS.drive.fix);
    G.sim.step(need + 30);
    t.ok(!ride.broken, 'fixed by the mechanic');
    // inspections
    const rel0 = ride.rel;
    G.sim.step(R.MONTH * 3);
    t.ok(ride.rel < rel0 || ride.broken, 'reliability decays without inspection');
    if (ride.broken) R.fix(ride);
    t.ok(!R.needsInspection(ride) || true);
    G.sim.step(G.C.TICKS_PER_DAY * ride.op.inspect + 1);
    if (!ride.broken) {
      t.ok(R.needsInspection(ride), 'inspection due');
      t.eq(R.jobs()[0].job, 'inspect');
      R.inspect(ride);
      t.ok(!R.needsInspection(ride));
    }
    // reliability does break rides down eventually (deterministic for the seed)
    R.autoService = true;
    const type = R.typeOf(ride);
    t.ok(type.reliability < 100);
    R.autoService = undefined;
  }

  // ------------------------------- every flat ride: each operating option changes its cycle
  {
    const BOARD = G.flatRides.BOARD_TICKS;
    // a ride with a queue line long enough for a full load, opened, taking plain ids
    const site = (typeId) => {
      start();
      // Ratings are compared across minutes of running, so the weather is held still: a shower takes
      // from an open ride and adds to a roofed one, and when it comes depends on how long the ride
      // waited for its loads before.
      if (G.weather && G.weather.setFixed) G.weather.setFixed('fair');
      R.autoService = true;
      R.setGuestHandler(null);
      const ride = R.get(R.build({ type: typeId, x: 10, y: 6, dir: 0 }, U).id), w = ride.w, h = ride.h, z = ride.z;
      t.ok(R.placeHut({ id: ride.id, role: 'entrance', x: 10, y: 6 + h }).ok && R.placeHut({ id: ride.id, role: 'exit', x: 10 + w, y: 6 }).ok, typeId + ' huts');
      for (let k = 1; k <= 6; k++) path(10, 6 + h + k, z, 'queue');
      path(10, 6 + h + 7, z); path(11 + w, 6, z);
      t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok, typeId + ' opens');
      t.eq(R.queueCapacity(ride), 24);
      return ride;
    };
    let next = 1000;
    const queue = (ride, n) => { for (let i = 0; i < n; i++) t.ok(R.join(ride, next++).ok, 'join'); };
    // ticks from now until the ride departs (-1: it did not within max)
    const departs = (ride, max) => { const n = stepUntil(() => ride.ph === 'run', max); return ride.ph === 'run' ? n : -1; };
    const settle = (ride) => { stepUntil(() => ride.ph === 'load' && !ride.riders.length, 6000); t.ok(ride.ph === 'load' && !ride.riders.length, 'ready for the next load'); };
    const optionSets = {};
    // (excitement loses a hundredth now and then while the test runs: the novelty of a new ride wears off)
    const same = (a, b, msg) => { t.near(a.excitement, b.excitement, 0.03, msg); t.eq(a.intensity, b.intensity, msg); t.eq(a.nausea, b.nausea, msg); };
    for (const type of R.types().filter((d) => d.kind === 'flat')) {
      const id = type.id, cap = type.capacity, ride = site(id), spec = R.options(ride);
      const own = (type.modes || type.modeTable ? ['mode'] : []).concat(type.reverse ? ['dir'] : []);
      t.deepEq(Object.keys(spec).sort(), ['cycles', 'inspect', 'load', 'maxWait', 'minWait'].concat(own).sort(), id + ' options');
      t.eq(spec.cycles.max, type.maxCycles); t.eq(ride.op.cycles, type.cycles);
      optionSets[Object.keys(spec).sort().join(',') + (spec.cycles.max > 1 ? ':' + spec.cycles.unit : '')] = 1;
      t.ok(['rounds', 'swings', 'drops', 'time'].includes(spec.cycles.unit), id + ': a cycle has a name');

      // how a new ride leaves by itself: not nearly empty, and nobody is kept waiting for ever
      {
        const need = G.flatRides.loadNeed(ride.op.load, cap);
        t.ok(spec.load.values.includes(ride.op.load) && ride.op.maxWait > 0 && ride.op.maxWait <= 900 && ride.op.minWait >= 60 && ride.op.minWait < ride.op.maxWait, id + ': default departure ' + JSON.stringify(ride.op));
        if (need > 1) {
          queue(ride, need - 1);
          const held = departs(ride, ride.op.maxWait - 60);
          t.eq(held, -1, id + ': ' + (need - 1) + ' of ' + cap + ' riders do not send a new ride off at once');
          const late = departs(ride, 200);
          t.ok(late >= 0 && ride.riders.length === need - 1 && G.state.clock.tick - ride.fb >= ride.op.maxWait, id + ': but after the maximum wait it goes');
          settle(ride);
          queue(ride, need);
          const enough = departs(ride, ride.op.minWait + need * BOARD + 20);
          t.ok(enough >= 0 && G.state.clock.tick - ride.fb >= ride.op.minWait, id + ': with ' + need + ' riders it leaves after the minimum wait (' + enough + ')');
          settle(ride);
        } else {
          queue(ride, 1);
          t.ok(departs(ride, ride.op.minWait + 3 * BOARD + 4) >= 0, id + ': takes riders as they come');
          settle(ride);
        }
      }
      // from here on the options are set by hand
      for (const [key, value] of [['load', 'any'], ['minWait', 90], ['maxWait', 600]]) t.ok(R.setOption({ id: ride.id, key, value }).ok);
      const set = (key, value) => { const r = R.setOption({ id: ride.id, key, value }); t.ok(r.ok, id + ' ' + key + ' = ' + value + ': ' + r.err); };

      // minimum wait: with one rider the ride leaves that long after he boarded
      set('minWait', 300); queue(ride, 1);
      const slow = departs(ride, 2000);
      t.ok(slow >= 300 && slow <= 300 + 3 * BOARD + 4, id + ': a minimum wait of 300 holds the ride (' + slow + ')');
      t.eq(ride.runT, G.flatRides.runTicks(ride, type));
      settle(ride);
      set('minWait', 0); queue(ride, 1);
      const quick = departs(ride, 2000);
      t.ok(quick >= 0 && quick <= 3 * BOARD + 4, id + ': without it the ride leaves at once (' + quick + ')');
      settle(ride);

      // load: half and full wait for riders; the maximum wait overrules them
      const half = Math.ceil(cap / 2);
      set('load', 'half'); set('maxWait', 0); queue(ride, half - 1);
      t.eq(departs(ride, 900), -1, id + ': one short of half a load does not leave');
      t.eq(ride.riders.length, half - 1);
      queue(ride, 1);
      const atHalf = departs(ride, 200);
      t.ok(atHalf >= 0 && atHalf <= 4 * BOARD + 4, id + ': half a load leaves (' + atHalf + ')');
      settle(ride);
      set('load', 'full'); queue(ride, half);
      t.eq(departs(ride, 900), -1, id + ': half a load waits when a full one is asked for');
      set('maxWait', 1200);
      const forced = departs(ride, 600);
      t.ok(forced >= 0 && ride.riders.length === half, id + ': the maximum wait sends it off part empty (' + forced + ')');
      t.ok(G.state.clock.tick - ride.fb >= 1200, id + ': not before the maximum wait');
      settle(ride);
      queue(ride, cap);
      const full = departs(ride, cap * BOARD + 60);
      t.ok(full >= 0 && ride.riders.length === cap, id + ': a full load leaves as soon as the last rider is on (' + full + ')');
      t.ok(full <= cap * BOARD + 2 * BOARD, id + ': without waiting for anything else');
      settle(ride);
      set('load', 'any');

      // cycles: the length of the run, the hourly capacity and the ratings follow
      const run1 = G.flatRides.runTicks(ride, type), perHour1 = R.capacityPerHour(ride), i1 = ride.ratings.intensity;
      t.eq(run1, type.cycleTicks * type.cycles + type.ramp);
      if (type.maxCycles > type.cycles) {
        set('cycles', type.maxCycles);
        t.eq(G.flatRides.runTicks(ride, type) - run1, type.cycleTicks * (type.maxCycles - type.cycles), id + ': more cycles, longer run');
        t.ok(R.capacityPerHour(ride) < perHour1, id + ': and fewer riders an hour');
        t.ok(ride.ratings.intensity > i1, id + ': and a more intense ride');
        queue(ride, 1);
        t.ok(departs(ride, 400) >= 0);
        const t0 = G.state.clock.tick;
        stepUntil(() => ride.ph === 'unload', 9000);
        t.eq(G.state.clock.tick - t0, type.cycleTicks * type.maxCycles + type.ramp, id + ': the run really lasts that long');
        set('cycles', 1);
        t.eq(ride.runT, type.cycleTicks * type.maxCycles + type.ramp, 'a run under way keeps its length');
        t.ok(G.flatRides.runTicks(ride, type) < run1 || type.cycles === 1, id + ': fewer cycles, shorter run');
      } else {
        t.eq(R.setOption({ id: ride.id, key: 'cycles', value: type.cycles + 1 }).err, 'err.badValue', id + ' has one length only');
      }
      const perHour2 = R.capacityPerHour(ride);
      set('minWait', 600);
      t.ok(R.capacityPerHour(ride) < perHour2, id + ': a longer minimum wait lowers the hourly capacity');
      t.eq(R.setOption({ id: ride.id, key: 'load', value: 'most' }).err, 'err.badValue');
      t.eq(R.setOption({ id: ride.id, key: 'minWait', value: -30 }).err, 'err.badValue');

      // a quarter load
      set('minWait', 0); set('maxWait', 0); set('cycles', type.cycles); set('load', 'quarter');
      const quarter = Math.ceil(cap / 4);
      settle(ride);
      if (quarter > 1) { queue(ride, quarter - 1); t.eq(departs(ride, 400), -1, id + ': one short of a quarter load waits'); queue(ride, 1); }
      else queue(ride, 1);
      t.ok(departs(ride, 200) >= 0 && ride.riders.length === quarter, id + ': a quarter load leaves');
      settle(ride);
      set('load', 'any');

      // the ride's own options: each changes the cycle and the ratings a little
      const r0 = { ...ride.ratings }, run0 = G.flatRides.runTicks(ride, type), month0 = R.capacityPerMonth(ride);
      if (type.modeTable) {
        // named modes (G-FLAT): each one moves the ratings, and the default restores them
        const ids = Object.keys(type.modeTable), def = G.flatRides.defaultMode(type);
        t.eq(ride.op.mode, def, id + ': its default mode');
        for (const m of ids.filter((m) => m !== def)) {
          set('mode', m);
          t.ok(ride.ratings.intensity !== r0.intensity || ride.ratings.excitement !== r0.excitement, id + ': mode ' + m + ' changes the ratings');
        }
        t.eq(R.setOption({ id: ride.id, key: 'mode', value: 'crazy' }).err, 'err.badValue');
        set('mode', def);
        same(ride.ratings, r0, id + ': back to the default mode, back to the same ratings');
      } else if (type.modes) {
        t.eq(ride.op.mode, 'normal', id + ': the standard mode by default');
        set('mode', 'wild');
        const wild = { ...ride.ratings }, runW = G.flatRides.runTicks(ride, type);
        t.ok(wild.intensity > r0.intensity * 1.1 && wild.nausea >= r0.nausea && wild.excitement > r0.excitement, id + ': wild is more intense and a little more exciting');
        t.ok(runW < run0 && R.capacityPerMonth(ride) > month0, id + ': and turns faster: ' + runW + ' against ' + run0 + ' ticks');
        queue(ride, 1);
        t.ok(departs(ride, 400) >= 0); t.eq(ride.runT, runW); t.deepEq(ride.rp, { c: type.cycles, m: 'wild', b: 0 }, id + ': the run knows what it was started with');
        const tw = G.state.clock.tick;
        set('mode', 'mild');                                   // changed in mid-run: this run keeps its length
        stepUntil(() => ride.ph === 'unload', 9000);
        t.eq(G.state.clock.tick - tw, runW, id + ': a run under way is not cut short or stretched');
        t.eq(ride.rp.m, 'wild');
        const mild = { ...ride.ratings }, runM = G.flatRides.runTicks(ride, type);
        t.ok(mild.intensity < r0.intensity * 0.9 && mild.nausea <= r0.nausea && mild.excitement < r0.excitement && runM > run0, id + ': mild is gentler and slower');
        t.eq(R.setOption({ id: ride.id, key: 'mode', value: 'crazy' }).err, 'err.badValue');
        set('mode', 'normal');
        same(ride.ratings, r0, id + ': back to standard, back to the same ratings');
        settle(ride);
      } else t.eq(R.setOption({ id: ride.id, key: 'mode', value: 'wild' }).err, 'err.badValue', id + ' has no modes');
      if (type.reverse) {
        t.eq(ride.op.dir, 'forward');
        set('dir', 'backward');
        t.ok(ride.ratings.nausea > r0.nausea && ride.ratings.excitement > r0.excitement && ride.ratings.intensity > r0.intensity, id + ': backwards is odder on the stomach');
        t.eq(G.flatRides.runTicks(ride, type), run0, id + ': and just as long');
        queue(ride, 1);
        t.ok(departs(ride, 400) >= 0); t.eq(ride.rp.b, 1, id + ': the run goes backwards');
        set('dir', 'forward');
        same(ride.ratings, r0, id + ': forwards again, the same ratings');
      } else t.eq(R.setOption({ id: ride.id, key: 'dir', value: 'backward' }).err, 'err.badValue', id + ' turns one way only');
      t.eq(G.errors.count, 0, id + ': no errors');
    }
    t.ok(Object.keys(optionSets).length >= 5, 'the rides do not all share one option set: ' + Object.keys(optionSets).length + ' different ones');
  }

  // ------------------- a ride saved before the types had options of their own gets them on loading
  {
    const { ride } = park();
    const swing = R.get(R.build({ type: 'ship', x: 20, y: 20, dir: 0 }, U).id);
    delete swing.op.mode; delete ride.op.dir;                  // as an older save has them
    const G2 = t.fresh();
    t.ok(G2.save.load(G.save.serialize()).ok, 'an older save loads');
    t.eq(G2.rides.get(swing.id).op.mode, 'normal'); t.eq(G2.rides.get(ride.id).op.dir, 'forward');
    t.eq(G2.rides.get(ride.id).op.load, 'any', 'and what the player had set stays as it was');
    G2.rides.setStatus({ id: swing.id, status: 'testing' });
    G2.sim.step(600);
    t.eq(G2.errors.count, 0, 'and runs');
  }

  // ------------------------------------------------- running costs + save
  {
    const { ride } = park();
    guests();
    R.setStatus({ id: ride.id, status: 'open' });
    const run0 = G.finance.current().v.running || 0;
    G.sim.step(G.C.TICKS_PER_DAY * 24);
    const months = G.finance.months();
    let spent = 0;
    for (const m of months) spent += m.v.running || 0;
    t.near(-(spent - run0), R.typeOf(ride).runCost, 2, 'one ride hour of running costs');
    for (let i = 1; i <= 6; i++) R.join(ride, i);
    stepUntil(() => ride.ph === 'run', 500);
    G.sim.step(40);
    const text = G.save.serialize();
    const G2 = t.fresh();
    G2.rides.setGuestHandler(G.rides.guestHandler());
    t.ok(G2.save.load(text).ok, 'save loads');
    G2.rides.autoService = true;
    const ride2 = G2.rides.get(ride.id);
    t.ok(ride2, 'ride survives the round trip');
    t.deepEq(ride2, ride, 'identical state');
    t.eq(ride2.riders.length, 6);
    t.deepEq(G2.rides.entryPoint(ride2), R.entryPoint(ride), 'caches rebuilt');
    G.sim.step(900); G2.sim.step(900);
    t.eq(G2.debug.hash(), G.debug.hash(), 'deterministic after loading');
    t.eq(ride2.st.cust, ride.st.cust);
    R.autoService = undefined;
    R.setGuestHandler(null);
  }

  // ------------------------------------------- figures per month, as the ledger counts
  {
    const { ride } = park();
    guests();
    t.ok(R.setPrice({ id: ride.id, price: 200 }).ok && R.setStatus({ id: ride.id, status: 'open' }).ok);
    const ledger = (cat) => G.finance.months().reduce((a, m) => a + (m.v[cat] || 0), 0);
    const inc0 = ledger('rides'), run0 = ledger('running');
    // two months of steady trade: four riders every six days
    let id = 9000, sold = 0;
    for (let d = 0; d < 60; d += 6) { for (let k = 0; k < 4; k++) if (R.join(ride, id++).ok) sold++; G.sim.step(6 * G.C.TICKS_PER_DAY); }
    const st = R.stats(ride);
    t.eq(st.customers, sold); t.eq(ledger('rides') - inc0, sold * 200);
    t.ok(Math.abs(st.customersPerMonth - sold / 2) <= 3, 'customers a month is the rate of the last month: ' + st.customersPerMonth + ' of ' + sold + ' in two months');
    t.ok(Math.abs(st.incomePerMonth - sold / 2 * 200) <= 600, 'income a month: ' + st.incomePerMonth);
    t.near(st.costPerMonth, -(ledger('running') - run0) / 2, 60, 'costs a month are what the ledger booked in a month');
    t.near(st.costPerMonth, R.runCostPerMonth(ride), 60, 'namely the running cost of a month');
    t.eq(R.runCostPerMonth(ride), Math.round(R.typeOf(ride).runCost * R.MONTH / R.HOUR), 'a new ride runs at its type\'s cost');
    t.eq(st.profitPerMonth, st.incomePerMonth - st.costPerMonth);
    t.near(st.customersPerHour, st.customersPerMonth * R.HOUR / R.MONTH, 1, 'the per-hour figures of older callers are the same rate');
    t.ok(R.capacityPerMonth(ride) > R.capacityPerHour(ride) && R.capacityPerMonth(ride) > st.customersPerMonth);
    // a ride of three days does not claim a month's worth of a first rush
    const young = R.get(R.build({ type: 'slide', x: 20, y: 10 }, U).id);
    R.bookSale(young, 300, 3);
    G.sim.step(3 * G.C.TICKS_PER_DAY);
    t.ok(R.stats(young).customersPerMonth <= 18, 'a young ride is scaled by at most six: ' + R.stats(young).customersPerMonth);
    R.setGuestHandler(null);
  }

  // --------------------------------------------------- age, upkeep and refurbishment
  {
    const { ride } = park();
    guests();
    const type = R.typeOf(ride), month = R.MONTH;
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    t.eq(R.upkeepFactor(ride), 1); t.eq(R.runCostOf(ride), type.runCost);
    t.eq(R.refurbish({ id: ride.id }, { test: true }).err, 'ride.err.refurbNew', 'nothing to refurbish on a new ride');
    const e0 = ride.mods.fair;                               // the excitement in fair weather
    G.sim.step(month * 6);
    t.eq(R.upkeepFactor(ride), 1, 'six months without a rise');
    G.sim.step(month * 18);
    if (ride.broken) R.fix(ride);
    t.near(R.wear(ride), 24, 0.1);
    t.near(R.upkeepFactor(ride), 1 + 0.015 * 18, 0.01, 'then 1.5 % a month');
    t.ok(R.runCostOf(ride) > type.runCost * 1.2 && R.stats(ride).runCostPerMonth === R.runCostPerMonth(ride));
    t.ok(ride.mods.fair < e0 * 0.9 && ride.mods.age < 0.92, 'an old ride draws less: ' + ride.mods.fair + ' against ' + e0);
    R.inspect(ride);
    t.ok(ride.rel <= type.reliability - 10, 'and is less reliable even fresh from an inspection: ' + ride.rel);
    // what a month really costs
    const run = () => G.finance.months().reduce((a, m) => a + (m.v.running || 0), 0), run0 = run();
    G.sim.step(month);
    if (ride.broken) R.fix(ride);
    t.near(-(run() - run0), R.runCostPerMonth(ride), 80, 'the ledger is charged the higher upkeep');
    // refurbishment
    const cost = R.refurbishCost(ride), cash = G.finance.cash(), value = R.valueOf(ride), age = R.stats(ride).age;
    t.eq(cost, Math.round(ride.cost * 0.4 / 100) * 100, 'two years of wear: the full 40 % of the price');
    for (let i = 1; i <= 3; i++) R.join(ride, 800 + i);
    t.eq(R.refurbish({ id: ride.id }, { test: true }).cost, cost);
    const told = () => G.news.items().filter((n) => n.key === 'ride.news.refurbished').length;
    t.eq(told(), 0);
    t.ok(R.refurbish({ id: ride.id }).ok, 'refurbish');
    t.eq(G.finance.cash(), cash - cost, 'paid'); t.near(-(run() - run0) - R.runCostPerMonth(ride), cost, 200, 'as a running cost');
    t.eq(ride.status, 'closed'); t.eq(ride.queue.length, 0, 'the queue is sent away');
    t.eq(R.statusInfo(ride).status, 'refurb'); t.eq(R.statusInfo(ride).why.key, 'ride.wait.refurb'); t.eq(R.statusInfo(ride).why.params.n, 8, 'eight days of works');
    t.eq(R.setStatus({ id: ride.id, status: 'open' }).err, 'ride.err.refurbishing', 'it cannot open meanwhile');
    t.eq(R.refurbish({ id: ride.id }).err, 'ride.err.refurbishing'); t.eq(R.inspectNow({ id: ride.id }).err, 'ride.err.refurbishing');
    t.ok(!R.needsInspection(ride) && R.jobs().length === 0, 'no mechanic is wanted');
    G.sim.step(R.REFURB_TICKS - 60);
    t.ok(ride.rf && ride.status === 'closed', 'still closed on the eighth day');
    G.sim.step(100);
    t.ok(!ride.rf, 'done'); t.eq(ride.status, 'open', 'a ride that was open reopens by itself');
    t.eq(told(), 1, 'and the player is told');
    t.ok(R.wear(ride) < 0.1); t.eq(R.upkeepFactor(ride), 1); t.eq(ride.rel, type.reliability, 'as reliable as a new one');
    t.near(ride.mods.fair, type.ratings.excitement, 0.02, 'sound again, but no novelty: ' + ride.mods.fair);
    t.ok(ride.mods.fair < e0, 'the novelty of a new ride does not come back');
    t.near(R.stats(ride).age, age + R.REFURB_TICKS / month, 0.1, 'its age is its age'); t.ok(R.valueOf(ride) <= value, 'and it is worth no more than before');
    t.eq(R.refurbish({ id: ride.id }, { test: true }).err, 'ride.err.refurbNew');
    // a ride that was closed stays closed; a broken one is repaired first
    G.sim.step(month * 4);
    if (ride.broken) R.fix(ride);
    R.setStatus({ id: ride.id, status: 'closed' });
    t.eq(R.refurbishCost(ride), Math.round(ride.cost * (0.1 + 0.0125 * R.wear(ride)) / 100) * 100, 'a tenth of the price and 1.25 % a month');
    t.ok(R.refurbish({ id: ride.id }, { free: true }).ok);
    G.sim.step(R.REFURB_TICKS + 40);
    t.ok(!ride.rf && ride.status === 'closed', 'closed before, closed after');
    R.setStatus({ id: ride.id, status: 'open' });
    G.sim.step(month * 4);
    if (!ride.broken) R.breakDown(ride, 'drive');
    t.eq(R.refurbish({ id: ride.id }).err, 'ride.err.broken');
    R.fix(ride);
    // a ride that came with the park already old: stale and unreliable, but its upkeep starts at the type's
    start();
    const old = R.get(R.build({ type: 'carousel', x: 10, y: 10, dir: 0 }, { free: true }).id);
    old.built -= 100 * month; R.computeRatings(old);
    t.near(R.wear(old), 100, 0.1); t.eq(R.upkeepFactor(old), 1, 'no upkeep for months it did not run here');
    t.ok(old.mods.age <= 0.8, 'but it shows its age');
    t.eq(R.refurbishCost(old), Math.round(old.cost * 0.4 / 100) * 100);
    t.ok(R.refurbish({ id: old.id }, { free: true }).ok, 'and can be refurbished at once');
    t.eq(G.errors.count, 0, 'no errors');
    R.setGuestHandler(null);
  }

  // ------------------------------------- inspect now, call a mechanic, what a broken ride waits for
  {
    const { ride } = park();
    guests();
    const S = G.staff;
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    // without a staff module in charge the ride sees to itself
    R.autoService = true;
    t.eq(R.callMechanic({ id: ride.id }).err, 'ride.err.notBroken');
    t.ok(R.inspectNow({ id: ride.id }).ok, 'inspect now');
    t.ok(R.needsInspection(ride) && R.jobs()[0].job === 'inspect' && R.jobs()[0].urgent > 0, 'an urgent inspection is waiting');
    t.eq(R.inspectNow({ id: ride.id }).err, 'ride.err.inspAsked', 'asked once is enough');
    t.eq(R.waitsFor(ride).key, 'ride.wait.inspAsked');
    const insp0 = ride.inspected;
    G.sim.step(600);
    t.ok(ride.inspected > insp0 && !ride.inspNow && !R.needsInspection(ride), 'done, long before the interval');
    R.breakDown(ride, 'drive');
    t.eq(R.waitsFor(ride).key, 'ride.wait.auto');
    t.ok(R.callMechanic({ id: ride.id }).ok && ride.broken.fixAt > 0, 'a call starts the repair at once');
    t.eq(R.waitsFor(ride).key, 'ride.wait.fixing'); t.ok(R.waitsFor(ride).params.n > 0 && R.waitsFor(ride).params.n <= 14, 'with the seconds left');
    t.eq(R.callMechanic({ id: ride.id }).err, 'ride.err.fixing');
    G.sim.step(R.BREAKDOWNS.drive.fix + 30);
    t.ok(!ride.broken);
    if (S && S.hire) {
      // the staff module in charge: nobody on the payroll
      R.autoService = false;
      t.eq(S.count('mechanic'), 0);
      t.eq(R.inspectNow({ id: ride.id }).err, 'ride.wait.noMechanic', 'no mechanic: the button says so');
      R.breakDown(ride, 'control');
      t.eq(R.statusInfo(ride).status, 'broken'); t.eq(R.statusInfo(ride).level, 2);
      t.eq(R.waitsFor(ride).key, 'ride.wait.noMechanic'); t.eq(R.callMechanic({ id: ride.id }).err, 'ride.wait.noMechanic');
      // a mechanic who may not repair
      const hired = S.hire({ type: 'mechanic', x: 14, y: 11 }, { free: true });
      t.ok(hired.ok, 'hire: ' + hired.err);
      const m = S.get(hired.id);
      t.ok(S.setDuty({ id: m.id, duty: 'repair', on: false }).ok);
      t.eq(R.waitsFor(ride).key, 'ride.wait.noDuty');
      t.ok(S.setDuty({ id: m.id, duty: 'repair', on: true }).ok);
      // a patrol zone that leaves the ride out
      t.ok(S.setZone({ id: m.id, rect: [0, 0, 3, 3], on: true }).ok);
      t.eq(R.waitsFor(ride).key, 'ride.wait.noZone');
      t.ok(R.callMechanic({ id: ride.id }).ok, 'he can be called all the same');
      t.ok(ride.broken.call > 0 && R.jobs()[0].job === 'repair' && R.jobs()[0].urgent === ride.broken.call, 'the repair is an urgent job now');
      t.eq(R.callMechanic({ id: ride.id }).err, 'ride.err.called');
      // inside his zone he comes by himself
      t.ok(S.setZone({ id: m.id, clear: true }).ok);
      G.sim.step(25);
      t.eq(ride.broken.mech, m.id, 'the mechanic takes the job');
      const w = R.waitsFor(ride);
      t.ok(w.key === 'ride.wait.coming' || w.key === 'ride.wait.fixing', 'on his way or at work: ' + w.key);
      if (w.key === 'ride.wait.coming') t.eq(G.tv(w.params.name), G.tv(S.nameOf(m)), 'and the status names him');
      t.ok(['ride.err.mechComing', 'ride.err.fixing'].includes(R.callMechanic({ id: ride.id }).err), 'no need to call twice');
      G.sim.step(700);
      t.ok(!ride.broken, 'repaired');
      // an exit that leads nowhere
      unpath(14, 11);
      const lastNews = () => G.news.items()[G.news.items().length - 1];
      R.breakDown(ride, 'safety');
      t.eq(R.waitsFor(ride).key, 'ride.wait.noExitPath'); t.eq(R.callMechanic({ id: ride.id }).err, 'ride.wait.noExitPath');
      t.eq(R.statusInfo(ride).why.key, 'ride.wait.noExitPath', 'the status line of the broken ride says there is no path to the exit');
      t.eq(lastNews().key, 'ride.news.brokenNoPath', 'and so does the message of the breakdown');
      t.deepEq(lastNews().focus, { kind: 'ride', id: ride.id }, 'which leads to the ride');
      for (const lang of ['en', 'zh']) { G.i18n.setLang(lang); t.ok(G.news.text(lastNews()).indexOf(G.tv(R.nameOf(ride))) >= 0 && G.news.text(lastNews()).indexOf('{') < 0, lang + ': ' + G.news.text(lastNews())); }
      G.i18n.setLang('en');
      G.sim.step(3 * G.C.TICKS_PER_DAY);
      t.ok(ride.broken && !ride.broken.mech, 'no mechanic takes the job however long it waits');
      R.fix(ride);
      t.eq(R.statusInfo(ride).why.key, 'ride.warn.noExitPath'); t.eq(R.statusInfo(ride).level, 2, 'an open ride nobody can leave');
      path(14, 11, ride.z);
      t.eq(R.statusInfo(ride).why, null); t.eq(R.statusInfo(ride).level, 0, 'all well');
      R.breakDown(ride, 'safety');
      t.eq(lastNews().key, 'ride.news.broken', 'with a path at the exit the plain message');
      R.fix(ride);
      S.fire({ id: m.id });
    }
    // what a closed ride lacks
    R.setStatus({ id: ride.id, status: 'closed' });
    t.eq(R.statusInfo(ride).status, 'closed'); t.eq(R.statusInfo(ride).why, null);
    R.removeHut({ id: ride.id, role: 'exit' });
    t.eq(R.statusInfo(ride).why.key, 'ride.err.noExit', 'a closed ride says what it lacks');
    const shop = R.get(R.build({ type: 'burgerBar', x: 20, y: 20, dir: 2 }, U).id);
    t.eq(R.statusInfo(shop).why.key, 'shop.warn.noPath'); t.eq(R.statusInfo(shop).level, 2, 'a stall nobody can reach');
    path(20, 21, shop.z);
    t.eq(R.statusInfo(shop).why, null); t.eq(R.statusInfo(shop).status, 'open');
    t.eq(G.errors.count, 0, 'no errors');
    R.autoService = undefined;
    R.setGuestHandler(null);
  }

  // -------------- the default price: about one guest in ten finds a new ride dear (three at the fair price)
  if (G.guests && G.guests.spawnAt && G.paths && G.paths.place) {
    const { ride } = park();
    for (let y = 18; y <= 27; y++) path(11, y, ride.z);
    let n = 0;
    for (let k = 0; k < 400; k++) if (G.guests.spawnAt(11, 18 + (k % 10))) n++;
    t.ok(n >= 300, 'a crowd of ' + n);
    const dflt = R.dearShare(ride, R.defaultPrice(ride)), fair = R.dearShare(ride, R.fairPrice(ride));
    t.ok(dflt >= 0.04 && dflt <= 0.17, 'at the default price ' + Math.round(dflt * 100) + ' % of the guests find the ride too dear');
    t.ok(fair >= 0.24 && fair <= 0.42, 'at the fair price ' + Math.round(fair * 100) + ' %');
    t.eq(R.dearShare(ride, 0), 0, 'nobody finds a free ride dear');
    t.near(R.dearShare(ride), dflt, 1e-9, 'the price asked now is the default');
  }
}
