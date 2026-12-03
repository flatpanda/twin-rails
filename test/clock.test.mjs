// Sim clock: calendar rollovers, hook order, speeds, determinism, RNG, events.
export default async function (G, t) {
  const log = [];
  G.registerModule({
    name: 'test.probe',
    init(state) { state.probe = { ticks: 0, rolls: [] }; },
    load(state) { if (!state.probe) this.init(state); log.push('load'); },
    tick() { G.state.probe.ticks++; if (G.state.probe.ticks % 10 === 0) G.state.probe.rolls.push(G.rng.int(1000)); },
    daily() { log.push('d'); },
    weekly() { log.push('w'); },
    monthly() { log.push('m'); },
    yearly() { log.push('y'); },
  });
  G.newGame({ seed: 9, mapSize: 16, generator: G.mapgen.flat });
  const c = G.state.clock;
  t.eq(c.day, 1); t.eq(c.month, 2, 'starts in March'); t.eq(c.year, 1);
  t.eq(G.fmt.date(c), 'March 1, Year 1');
  t.deepEq(log, ['load']);

  G.sim.step(74);
  t.eq(c.day, 1, 'still day 1 after 74 ticks');
  G.sim.step(1);
  t.eq(c.day, 2); t.eq(c.dayTick, 0); t.eq(c.tick, 75);
  t.deepEq(log, ['load', 'd']);

  // Finish the first week and the first month.
  G.sim.step(75 * 6);
  t.eq(c.days, 7);
  t.eq(log[log.length - 1], 'w', 'weekly after daily on day 7');
  G.sim.step(75 * 23);
  t.eq(c.day, 1); t.eq(c.month, 3, 'April');
  t.eq(log[log.length - 1], 'm');
  t.eq(G.clock.monthsElapsed(), 1);
  t.eq(G.finance.months().length, 2, 'ledger rolled over');

  // Year rollover: 10 months from March -> January of year 2.
  let dayEvents = 0, monthEvents = 0, yearEvents = 0;
  G.events.on('day', () => dayEvents++);
  G.events.on('month', () => monthEvents++);
  const yearFn = G.events.on('year', () => yearEvents++);
  G.sim.step(75 * 30 * 9);
  t.eq(c.month, 0); t.eq(c.year, 2);
  t.eq(log[log.length - 1], 'y', 'yearly runs last');
  t.eq(dayEvents, 270); t.eq(monthEvents, 9); t.eq(yearEvents, 1);
  G.events.off('year', yearFn);
  G.sim.step(75 * 30 * 12);
  t.eq(yearEvents, 1, 'off() unsubscribes');
  t.eq(G.state.probe.ticks, c.tick);
  t.eq(G.clock.ticks({ days: 2 }), 150);

  // Frame driver honours speed and pause.
  G.sim.setSpeed(0);
  t.eq(G.sim.advance(1000, 50), 0, 'paused');
  G.sim.setSpeed(1);
  const before = c.tick;
  let n = 0;
  for (let i = 0; i < 30; i++) n += G.sim.advance(1000 / 60, 50);
  t.ok(n >= 14 && n <= 16, 'about 15 ticks in half a second at 1x, got ' + n);
  t.eq(c.tick - before, n);
  G.sim.setSpeed(8);
  n = 0;
  for (let i = 0; i < 30; i++) n += G.sim.advance(1000 / 60, 50);
  t.ok(n >= 118 && n <= 122, 'about 120 ticks in half a second at 8x, got ' + n);
  // A slow frame: at most speed x 4 ticks are owed (or maxTicks), the rest is let go and counted.
  G.sim.setSpeed(1);
  t.eq(G.sim.advance(250, 1000), 4, 'a 250 ms gap at 1x: 4 ticks by default');
  t.eq(G.sim.ticksDropped, 3, 'and 3.5 let go');
  t.eq(G.sim.advance(250, 1000, 9), 7, 'with maxTicks 9 the 7.5 ticks of 250 ms run (with the half left over)');
  t.eq(G.sim.ticksDropped, 0);
  t.eq(G.sim.advance(1000 / 30, 1000), 1, 'the half and a frame of 1/30 s');
  G.sim.advance(1000 / 60, 1000);
  t.eq(G.sim.advance(1000, -1, 100), 1, 'a budget already spent: one tick, the rest let go');
  t.eq(G.sim.ticksDropped, 29);
  G.sim.setSpeed(3);
  t.eq(G.sim.speed, 1, 'invalid speeds fall back to 1x');
  G.sim.togglePause(); t.eq(G.sim.speed, 0);
  G.sim.togglePause(); t.eq(G.sim.speed, 1);

  // Determinism: same seed and same steps -> identical state hash.
  const run = (GG, seed) => {
    GG.registerModule(G.getModule('test.probe'));
    GG.newGame({ seed, mapSize: 16, generator: GG.mapgen.flat });
    GG.sim.step(1000);
    return GG.debug.hash();
  };
  // The probe module closes over this G, so use plain fresh instances with
  // their own probe for the comparison.
  const mk = () => {
    const GG = t.fresh();
    GG.registerModule({
      name: 'probe2',
      init(state) { state.p = { r: [] }; },
      tick() { if (GG.state.clock.tick % 7 === 0) GG.state.p.r.push(GG.rng.int(100000)); },
    });
    return GG;
  };
  void run;
  const A = mk(), B = mk(), D = mk();
  A.newGame({ seed: 77, mapSize: 16 }); B.newGame({ seed: 77, mapSize: 16 }); D.newGame({ seed: 78, mapSize: 16 });
  A.sim.step(900); B.sim.step(900); D.sim.step(900);
  t.eq(A.debug.hash(), B.debug.hash(), 'deterministic for equal seeds');
  t.ne(A.debug.hash(), D.debug.hash(), 'different seeds diverge');

  // RNG helpers stay in range.
  const r = G.makeRng(3);
  for (let i = 0; i < 2000; i++) {
    const v = r.range(3, 9), f = r.float(), k = r.int(5);
    if (v < 3 || v > 9 || f < 0 || f >= 1 || k < 0 || k > 4) t.fail('rng out of range');
  }
  t.eq(r.int(0), 0);
  const arr = r.shuffle([1, 2, 3, 4, 5, 6]);
  t.eq(arr.slice().sort().join(''), '123456');

  // G.sim.defer runs after the whole tick, including calendar hooks and events.
  {
    const log = [];
    G.registerModule({
      name: 'test.defer',
      monthly() { log.push('m'); G.sim.defer(() => log.push('deferred@' + G.state.clock.tick)); },
      yearly() { log.push('y'); },
    });
    G.events.on('month', () => log.push('M'));
    G.events.on('year', () => log.push('Y'));
    G.sim.defer(() => log.push('now'));
    t.deepEq(log, ['now'], 'outside a tick defer runs immediately');
    log.length = 0;
    const c = G.state.clock;
    while (!(c.month === 11 && c.day === 30 && c.dayTick === 74)) G.sim.tick();
    log.length = 0;
    G.sim.tick();   // December 30 -> January 1: month and year roll over
    t.deepEq(log, ['m', 'M', 'y', 'Y', 'deferred@' + c.tick], 'deferred work follows every hook and event');
    G.registerModule({ name: 'test.defer' });
  }

  // New games: module setup hooks and scenario.setup run after every load hook.
  {
    const order = [];
    G.registerModule({
      name: 'test.setup',
      init(state) { state.tsetup = { built: 0 }; order.push('init'); },
      load() { order.push('load'); },
      setup(state, sc) { order.push('setup:' + sc.id); },
    });
    G.events.on('gameLoaded', (e) => order.push('loaded:' + e.isNew));
    G.newGame({
      seed: 9, mapSize: 16, generator: G.mapgen.flat,
      scenario: { id: 'sc1', setup(state) { state.tsetup.built++; order.push('scenario.setup'); } },
    });
    t.deepEq(order, ['init', 'load', 'setup:sc1', 'scenario.setup', 'loaded:true']);
    t.eq(G.state.tsetup.built, 1, 'scenario.setup sees other modules state');
    order.length = 0;
    t.ok(G.save.load(G.save.serialize()).ok);
    t.deepEq(order, ['load', 'loaded:false'], 'setup does not run when loading a save');
    G.registerModule({ name: 'test.setup' });
  }

  // A throwing hook or listener is isolated and reported.
  const errsBefore = G.errors.count;
  G.registerModule({ name: 'test.bad', tick() { throw new Error('boom'); } });
  G.events.on('day', () => { throw new Error('listener boom'); });
  G.sim.step(75);
  t.ok(G.errors.count > errsBefore, 'errors were reported');
  t.ok(G.state.probe.ticks > 0, 'other modules kept running');
}
