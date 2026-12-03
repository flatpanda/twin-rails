// Seams between modules that the integration pass closed: test runs before
// the huts stand, the per-kind option hook, queue trimming on the tick after
// a map change, item values against default prices in any weather, the
// default entry fee against an empty park's value, litter counted and
// dropped inside the park only, vandalism by guests on their way out.
const FREE = { free: true }, U = { unlocked: true, free: true };

function flat(G, opts) {
  G.newGame(Object.assign({ seed: 4, mapSize: 48, generator: G.mapgen.flat, noMoney: true }, opts || {}));
  G.rides.autoService = true;
}
/** A carousel at (10,10), entrance hut at (11,13) with a 3-tile queue, exit hut at (13,11) with a street. */
function carousel(G) {
  const R = G.rides, P = G.paths;
  const ride = R.get(R.build({ type: 'carousel', x: 10, y: 10, dir: 0 }, U).id);
  R.placeHut({ id: ride.id, role: 'entrance', x: 11, y: 13 });
  R.placeHut({ id: ride.id, role: 'exit', x: 13, y: 11 });
  for (const y of [14, 15, 16]) P.place({ x: 11, y, style: 'queueBlue' }, FREE);
  P.place({ x: 11, y: 17, style: 'tarmac' }, FREE);
  for (let x = 14; x <= 22; x++) P.place({ x, y: 11, style: 'tarmac' }, FREE);
  return ride;
}

export default async function (G, t) {
  const R = G.rides, P = G.paths, M = G.map;

  // ---------------------------------------- a test run needs no huts
  {
    flat(G);
    const flatRide = R.get(R.build({ type: 'carousel', x: 10, y: 10, dir: 0 }, U).id);
    t.eq(R.setStatus({ id: flatRide.id, status: 'open' }).err, 'ride.err.noEntrance', 'opening needs the huts');
    t.ok(R.setStatus({ id: flatRide.id, status: 'testing' }).ok, 'a flat ride tests without huts');
    const r = G.track.placeDesign({ design: G.track.designs('pocketCoaster')[0].id, x: 24, y: 30, dir: 1 }, U);
    t.ok(r.ok, 'design placed: ' + r.err);
    const co = R.get(r.id);
    R.removeHut({ id: co.id, role: 'entrance' }, FREE);
    R.removeHut({ id: co.id, role: 'exit' }, FREE);
    t.ok(!co.entrance && !co.exit, 'the coaster has no huts');
    t.eq(R.canOpen(co, 'open'), 'ride.err.noEntrance');
    t.eq(R.canOpen(co, 'testing'), null, 'a track is test-run before the huts stand');
    t.ok(R.setStatus({ id: co.id, status: 'testing' }).ok);
    G.sim.step(1500);
    t.ok(G.trains.measurements(co), 'and the lap is measured');
    for (let i = 0; i < 40000 && !co.broken; i += 500) G.sim.step(500);
    t.ok(!co.broken, 'a ride without an exit hut does not break down (no mechanic could reach it)');

    // the option hook: trains are set up afresh by the action, not a tick later
    const cars = co.op.cars === 2 ? 3 : 2;
    t.ok(R.setOption({ id: co.id, key: 'cars', value: cars }).ok);
    t.eq(co.tk.tc, co.op.trains * 100 + cars, 'the kind hears of a changed option at once');
  }

  // ---------------------------------------- queue trimmed on the next tick
  {
    flat(G);
    const ride = carousel(G);
    t.ok(R.setStatus({ id: ride.id, status: 'open' }).ok);
    // pick a tick on which the slow update is far away, fill the queue, then cut it
    while ((G.state.clock.tick + ride.id) % 30 !== 3) G.sim.step(1);
    let n = 0;
    while (R.join(ride, 900 + n).ok) n++;
    t.ok(n >= 6, 'the queue holds ' + n);
    const before = ride.queue.length;
    t.ok(P.remove({ x: 11, y: 15 }, FREE).ok, 'queue tile removed');
    G.sim.step(1);
    t.ok(ride.queue.length < before, 'the surplus is sent away on the next tick, not up to 30 later (' + before + ' -> ' + ride.queue.length + ')');
  }

  // ---------------------------------------- item values and the entry fee
  {
    flat(G);
    const S = G.shops, get = G.weather.get;
    for (const temp of [-5, 5, 12, 20, 30, 38]) {
      for (const rain of [0, 1]) {
        G.weather.get = () => ({ rain, temp, cloud: rain, kind: 'x' });
        for (const it of S.items()) {
          const v = S.itemValue(it.id);
          t.ok(v > 0, it.id + ' is worth something');
          t.ok(v >= it.defaultPrice, it.id + ' at its default price is never dear (' + temp + ' C, value ' + v + ')');
        }
      }
    }
    G.weather.get = get;
    t.ok(S.itemValue('restroom') >= 50 && S.itemValue('firstaid') >= 50, 'services have a value');

    G.newGame({ seed: 11 });
    t.eq(G.state.park.entryFee, 200, 'a new park asks $2');
    t.ok(G.park.entryFee() <= G.park.entranceValue(), 'which is no more than an empty park is worth: ' + G.park.entranceValue());
  }

  // ---------------------------------------- litter: only the park counts
  {
    flat(G);
    for (let x = 4; x <= 23; x++) P.place({ x, y: 20, style: 'tarmac' }, FREE);
    M.setOwnershipRect(0, 0, 9, 47, 0);                   // x 0..9 is the access road now
    t.ok(!M.isOwned(5, 20) && M.isOwned(12, 20));
    t.eq(P.dirtiness().tiles, 14, 'only footpaths on owned land are counted');
    P.addLitter(5, 20); P.addLitter(6, 20);
    t.eq(P.litterLevel(), 0, 'litter on the access road is not the park\'s');
    P.addLitter(12, 20);
    t.eq(P.dirtiness().dirty, 1);
    t.near(P.litterLevel(), 3 / (14 + 40), 1e-9, 'one dirty tile of fourteen: a small park is judged as if it had forty tiles more');
    // six dirty tiles of thirty (a fifth of a small park): a job for the handyman, not a filthy park
    {
      const H = t.fresh();
      flat(H);
      for (let x = 4; x <= 33; x++) H.paths.place({ x, y: 20, style: 'tarmac' }, FREE);
      for (let x = 10; x < 16; x++) H.paths.addLitter(x, 20);
      const lv = H.paths.litterLevel(), clean = H.park.computeRating(Object.assign(H.park.inputs(), { litter: 0 })), dirty = H.park.computeRating(H.park.inputs());
      t.deepEq([H.paths.dirtiness().dirty, H.paths.dirtiness().tiles], [6, 30]);
      t.ok(lv > 0.2 && lv < 0.3, 'six dirty tiles of thirty read as ' + lv.toFixed(2) + ': under 0.4, where the advisor says "dirty paths" and the judges hand out the untidy award');
      t.ok(clean - dirty >= 25 && clean - dirty <= 45, 'and cost ' + (clean - dirty) + ' rating points of the 140 that litter can cost');
      for (let x = 16; x < 24; x++) H.paths.addLitter(x, 20);
      t.ok(H.paths.litterLevel() >= 0.4, 'fourteen of thirty do read as dirty: ' + H.paths.litterLevel().toFixed(2));
    }
    M.setOwnershipRect(0, 0, 9, 47, 1);
    t.eq(P.dirtiness().tiles, 20, 'bought land counts at once');
    t.eq(P.dirtiness().dirty, 3);

    // a guest with a wrapper keeps it while outside the park
    M.setOwnershipRect(0, 0, 9, 47, 0);
    const dirtyOutside = () => [4, 5, 6, 7, 8, 9].filter((x) => { const el = P.at(x, 20); return el && el.lit; }).length;
    const base = dirtyOutside();
    const g = G.guests.spawnAt(7, 20);
    g.stay = 1e9; g.tk = 1e9;
    for (let i = 0; i < 400; i++) { g.inv.tr = 1; g.s = G.guests.ST.WALK; G.walk.placeOnPath(g, 7, 20); G.sim.step(1); }
    t.eq(dirtyOutside(), base, 'nothing is dropped on the access road');
    G.guests.remove(g);
  }

  // ---------------------------------------- vandals on their way out
  {
    flat(G);
    for (let x = 4; x <= 23; x++) P.place({ x, y: 20, style: 'tarmac' }, FREE);
    t.ok(P.placeItem({ x: 12, y: 20, item: 'bench' }, FREE).ok);
    const g = G.guests.spawnAt(12, 20), ST = G.guests.ST;
    g.stay = 1e9; g.tk = 1e9;
    for (let i = 0; i < 64 * 60 && !P.at(12, 20).broken; i++) { g.hap = 5; g.s = ST.LEAVE; g.lo = 0; G.walk.placeOnPath(g, 12, 20); G.sim.step(1); }   // (no gate here: kept from giving up)
    t.ok(P.at(12, 20).broken, 'a furious guest walking home smashes a bench too');
    t.eq(G.guests.totals().vandalism, 1);
  }
}
