// The park generator's flaws and garden fields (src/68-parkgen.js, ported
// from Lift Hill Tycoon's park generator, docs/fusion-ports.md `pg-flaws`,
// `pg-fill-gardens`): every flawed layout still meets its spec and joins
// every hut to the gate, and each flaw can be measured in the built park.
//   PARKGEN_FLAW_SEEDS=n  layouts per flaw (default 4; the port was accepted on 100)
import { structure } from './parkgen.test.mjs';

export default async function (G, t) {
  const PG = G.parkgen, R = G.rides, P = G.paths, M = G.map;
  const SEEDS = +(process.env.PARKGEN_FLAW_SEEDS || 4);
  const base = { size: 64, land: { style: 'plains', relief: 0.6, flora: 1 }, cash: 1500000, loan: 400000, maxLoan: 2000000, rate: 6, landPrice: 9000, pricing: 'both', seed: 17 };
  const park = { rides: 12, coasters: 1, water: [0, 1], transport: 0, scenery: 'planted', staff: 'fair', age: [2, 5], prices: 'fair' };

  // ------------------------------------------------------------------- specs
  t.deepEq(PG.FLAWS.slice().sort(), ['crowded', 'few_food', 'few_toilets', 'long_queues', 'maze', 'no_benches', 'no_bins', 'overstaffed']);
  t.ok(PG.normalise({ ...park, flaws: ['grumpy'] }).errors.some((e) => /grumpy/.test(e)), 'an unknown flaw is an error');
  t.ok(PG.normalise({ ...park, flaws: 'maze' }).errors.length, 'flaws is a list');
  t.ok(PG.normalise({ ...park, gardens: { fill: 2 } }).errors.length && PG.normalise({ ...park, gardens: { statues: 1.5 } }).errors.length &&
    PG.normalise({ ...park, gardens: { fences: -1 } }).errors.length, 'garden fields are checked');
  const plain = PG.normalise(park).spec;
  t.deepEq(plain.flaws, {}); t.deepEq(plain.gardens, { fill: null, statues: 0, fences: 0 }, 'no flaws, no garden fields: as before');
  let sp = PG.normalise({ ...park, stalls: { food: 4, drink: 3, souvenir: 1, facilities: 2 }, flaws: ['few_food'] }).spec;
  t.deepEq([sp.stalls.food, sp.stalls.drink, sp.stalls.souvenir], [1, 1, 3], 'few_food: one food and one drink stall, a third of the cut as souvenirs');
  sp = PG.normalise({ ...park, staff: { handyman: 3, mechanic: 2 }, flaws: ['overstaffed'] }).spec;
  t.deepEq([sp.staff.handyman, sp.staff.mechanic, sp.staff.security], [11, 8, 2], 'overstaffed: three times the crew and two more');
  t.deepEq([sp.needStaff.handyman, sp.needStaff.mechanic], [3, 2]);

  // ------------------------------------------------------------- the parks
  const density = () => { let n = 0; M.forEachElement((el, x, y) => { if (el.t === 'path' && M.isOwned(x, y)) n++; }); return G.state.park.guests / n; };
  function make(flaws, seed, extra = {}) {
    G.errors.count = 0; G.errors.list.length = 0;
    const def = { ...base, id: 'flaw-' + flaws.join('-'), park: { ...park, ...extra, flaws } };
    const res = PG.start(def, seed), spec = PG.normalise(def.park).spec, what = (flaws.join('+') || 'plain') + ' seed ' + seed;
    t.ok(res.ok, what + ': ' + res.err + ' ' + JSON.stringify(res.fails));
    t.eq(G.errors.count, 0, what + ' without errors: ' + G.errors.list.join(' | '));
    t.deepEq(PG.verify(spec), [], what + ' meets its spec (every hut and counter reachable from the gate)');
    structure(G, t, what, { minQueue: flaws.includes('long_queues') ? 1 : 3 });
    return { res, spec, what };
  }
  const plainDensity = [];
  const times = [];
  let plainSigns = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const t0 = Date.now();
    make([], seed);
    plainDensity.push(density());
    plainSigns += P.itemStats().signs;
    times.push(Date.now() - t0);
  }
  t.ok(plainSigns > 0, 'parks without the maze flaw have signposts: ' + plainSigns);
  plainDensity.sort((a, b) => a - b);
  const median = plainDensity[plainDensity.length >> 1];
  const counts = { food: 0, drink: 0 }, kinds = PG.STALLS;
  let mazeSpurs = 0, mazeDropped = 0;

  for (let seed = 1; seed <= SEEDS; seed++) {
    // long_queues: one-tile queues for the popular rides, one short train on the tracked ones
    let r = make(['long_queues'], seed);
    let popular = 0;
    for (const ride of R.list().filter(R.isAttraction)) {
      const ty = R.type(ride.type), hot = ty.category === 'coaster' || ty.category === 'thrill' || (ride.kind === 'tracked' ? false : ty.ratings.excitement >= 4.5);
      if (!hot) continue;
      popular++;
      if (ride.kind === 'tracked') {
        const o = R.options(ride);
        t.eq(ride.op.trains, o.trains.min, r.what + ': ' + ride.type + ' runs one train');
        t.eq(ride.op.cars, o.cars.min, r.what + ': ' + ride.type + ' of the fewest cars');
      } else t.eq(R.queueTiles(ride).length, 1, r.what + ': ' + ride.type + ' has a queue line of one tile');
    }
    t.ok(popular >= 2, r.what + ': popular rides ' + popular);

    // maze: dead ends kept and spurs added, no signposts, still every hut reachable (verify above)
    r = make(['maze'], seed);
    let ends = 0;
    M.forEachElement((el, x, y) => {
      if (el.t !== 'path' || el.kind === 'queue' || !M.isOwned(x, y)) return;
      const nb = P.neighbours(x, y, el.z).filter((q) => { const e = P.at(q.x, q.y); return e && e.kind !== 'queue'; });
      if (nb.length === 1) ends++;
    });
    t.ok(ends >= 3, r.what + ': dead ends ' + ends);
    t.ok(r.res.maze, r.what + ': maze stats');
    mazeSpurs += r.res.maze.spurs; mazeDropped += r.res.maze.dropped;
    t.eq(P.itemStats().signs, 0, r.what + ': no signposts');

    // overstaffed: the surplus has no patrol zone
    r = make(['overstaffed'], seed);
    for (const type of ['handyman', 'mechanic']) {
      const all = G.staff.list().filter((m) => m.type === type), loose = all.filter((m) => !G.staff.hasZone(m)).length;
      const need = r.spec.needStaff[type], surplus = all.length - need;
      t.eq(all.length, need * 3 + 2, r.what + ': ' + type + 's');
      t.ok(loose >= surplus, r.what + ': ' + loose + ' ' + type + 's without a zone, surplus ' + surplus);
    }

    // crowded: at least 1.5 times as many guests per path tile as the median plain layout
    r = make(['crowded'], seed);
    const d = density();
    t.ok(d >= 1.5 * median, r.what + ': ' + d.toFixed(2) + ' guests per path tile, plain median ' + median.toFixed(2));
    t.ok(G.state.parkmgmt.guestCap >= G.state.park.guests, r.what + ': the guest cap holds them');
    // and the main queue lines start full (G.guests.enqueue, the 2A integration); a ride that
    // is broken down at the end of the warm-up takes nobody into its line
    const lines = PG.last.crowd.lines;
    t.eq(lines.length, 3, r.what + ': the three most exciting rides');
    for (const l of lines.filter((l) => l.open)) {
      t.ok(l.queue >= l.cap, r.what + ': the line of ' + R.get(l.id).type + ' starts full (' + l.queue + ' of ' + l.cap + ', ' + l.joined + ' put in)');
    }

    // no_bins, no_benches, few_toilets, few_food (together: they do not touch each other)
    r = make(['no_bins', 'no_benches', 'few_toilets', 'few_food'], seed, { stalls: { food: 3, drink: 2, souvenir: 1, facilities: 3 } });
    const items = P.itemStats();
    t.eq(items.bins, 0, r.what + ': no bins'); t.eq(items.benches, 0, r.what + ': no benches');
    t.ok(items.lamps > 0, r.what + ': the lamps are still there');
    const shops = R.list().filter((x) => !R.isAttraction(x));
    t.eq(shops.filter((x) => x.type === 'restroom').length, 1, r.what + ': one toilet');
    counts.food = shops.filter((x) => kinds.food.includes(x.type)).length;
    counts.drink = shops.filter((x) => kinds.drink.includes(x.type)).length;
    t.deepEq([counts.food, counts.drink], [1, 1], r.what + ': one food and one drink stall');
  }

  // (B's streets are a tree: a maze can rarely leave a segment out, so it is measured by its
  // spurs and the missing signposts, not by a segment count; docs/fusion-ports.md pg-flaws)
  t.ok(mazeSpurs >= SEEDS, 'maze: dead-end spurs, ' + mazeSpurs + ' in ' + SEEDS + ' layouts (' + mazeDropped + ' loop segments left out)');

  // --------------------------------------------- garden fill, statues, fences
  const verge = () => {
    let n = 0, planted = 0;
    for (let y = 1; y < M.H - 1; y++) for (let x = 1; x < M.W - 1; x++) {
      if (!M.isOwned(x, y) || P.at(x, y) || (M.els[y * M.W + x] || []).some((e) => e.t !== 'scenery')) continue;
      let side = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const e = P.at(x + dx, y + dy); if (e && e.kind !== 'queue') side = true; }
      if (!side) continue;
      n++;
      if ((M.els[y * M.W + x] || []).some((e) => e.t === 'scenery')) planted++;
    }
    return planted / Math.max(1, n);
  };
  make([], 3, { gardens: { fill: 0 } });
  const bare = verge();
  let g = make([], 3, { gardens: { fill: 0.9, statues: 3, fences: 1 } });
  t.ok(verge() > bare + 0.3, 'gardens.fill plants the verges: ' + verge().toFixed(2) + ' vs ' + bare.toFixed(2));
  t.eq(g.res.garden.statues, 3, 'three statues');
  let atCorner = 0;
  M.forEachElement((el, x, y) => {
    if (el.t !== 'scenery' || !/^(statue|fountain|sundial|obelisk|clock)/.test(el.k)) return;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const e = P.at(x + dx, y + dy);
      if (e && P.neighbours(x + dx, y + dy, e.z).length >= 3) { atCorner++; break; }
    }
  });
  t.ok(atCorner >= 3, 'statues stand at street corners: ' + atCorner);
  t.ok(g.res.garden.fences >= 6 && g.res.garden.fenced >= 1, 'fences round flat rides: ' + JSON.stringify(g.res.garden));
  let walls = 0;
  M.forEachElement((el) => { if (el.t === 'scenery.wall') walls++; });
  t.eq(walls, g.res.garden.fences, 'every fence piece is on the map');

  // same seed, same flawed park
  const def = { ...base, id: 'flaw-maze', park: { ...park, flaws: ['maze', 'crowded'], gardens: { statues: 2, fences: 0.5 } } };
  PG.start(def, 5);
  const h1 = PG.hash();
  const G2 = t.fresh();
  G2.parkgen.start(def, 5);
  t.eq(G2.parkgen.hash(), h1, 'same seed, same flawed park');
  console.log('      parkgen-flaws: ' + SEEDS + ' layouts per flaw, plain median ' + median.toFixed(2) + ' guests per path tile, maze ' + mazeSpurs + ' spurs / ' + mazeDropped + ' segments dropped, plain park ' + Math.round(times.reduce((a, b) => a + b, 0) / times.length) + ' ms');
}
