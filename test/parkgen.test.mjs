// The park generator (src/68-parkgen.js): what a spec may say, the rides a
// spec asks for, and the parks it builds: every constraint met, everything
// joined to the gate, nothing on top of anything else, the same park for the
// same seed. test/manage.test.mjs runs the management scenarios themselves.
//   PARKGEN_SEEDS=n  seeds per spec (default 2)
export function structure(G, t, what, o = {}) {
  // Checked on the map itself, not through the generator's own bookkeeping.
  const M = G.map, R = G.rides, gate = G.paths.entrances()[0];
  let paths = 0;
  for (let y = 0; y < M.H; y++) for (let x = 0; x < M.W; x++) {
    const els = M.els[y * M.W + x];
    if (!els || !els.length) continue;
    const ids = new Set();
    let path = false, built = false;
    for (const el of els) {
      if (el.t === 'path') { path = true; paths++; }
      if (el.t === 'ride' || el.t === 'shop' || el.t === 'ride.hut' || el.t === 'track') { built = true; if (el.id) ids.add(el.t === 'track' ? 't' + el.id : el.id); }
    }
    if (!path && !built) continue;
    if (y >= gate.y) continue;                              // the gate and the road to it lie outside the park
    if (ids.size > 1) t.fail(what + ': two rides share tile ' + x + ',' + y);
    if (path && built) t.fail(what + ': a path under a ride at ' + x + ',' + y);
    if (!M.isOwned(x, y)) t.fail(what + ': built on land the park does not own at ' + x + ',' + y);
    if (M.waterZ(x, y)) t.fail(what + ': built on water at ' + x + ',' + y);
  }
  t.ok(paths > 20, what + ': streets');
  // footprints of the flat rides and stalls do not overlap each other
  const taken = new Map();
  for (const r of R.list()) {
    if (r.kind === 'tracked') continue;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const k = x + ',' + y;
      if (taken.has(k)) t.fail(what + ': ' + r.type + ' overlaps ' + taken.get(k));
      taken.set(k, r.type);
    }
    for (const role of ['entrance', 'exit']) {
      const h = r[role];
      if (!h) continue;
      const k = h.x + ',' + h.y;
      if (taken.has(k)) t.fail(what + ': a hut of ' + r.type + ' stands in ' + taken.get(k));
      taken.set(k, r.type + ' hut');
    }
  }
  for (const r of R.list()) {
    if (!R.isAttraction(r)) continue;
    t.ok(r.entrance && r.exit, what + ': ' + r.type + ' has both huts');
    t.ok(R.entryPoint(r) && R.navPoint(r), what + ': the entrance of ' + r.type + ' is on a path');
    t.ok(R.exitPoint(r) && R.exitPoint(r).connected, what + ': the exit of ' + r.type + ' is on a path');
    t.ok(R.queueTiles(r).length >= (o.minQueue || 3), what + ': ' + r.type + ' has a queue line of ' + R.queueTiles(r).length);
    if (r.kind === 'tracked') t.ok(r.tested && r.ratings && r.ratings.excitement > 0, what + ': ' + r.type + ' is tested and rated');
    t.eq(r.status, 'open', what + ': ' + r.type + ' is open');
    t.eq(r.pre, 1, what + ': ' + r.type + ' came with the park');
  }
}

export default async function (G, t) {
  const PG = G.parkgen, R = G.rides;
  const SEEDS = +(process.env.PARKGEN_SEEDS || 2);
  const base = { size: 80, land: { style: 'plains', relief: 0.6, flora: 1 }, cash: 1500000, loan: 400000, maxLoan: 2000000, rate: 6, landPrice: 9000, pricing: 'both' };
  const cats = () => { const n = {}; for (const r of R.list()) if (R.isAttraction(r)) { const c = R.type(r.type).category; n[c] = (n[c] || 0) + 1; } return n; };

  // ------------------------------------------------------------------- specs
  const ok = (park) => PG.normalise(park);
  t.deepEq(ok({ rides: 20, coasters: { count: 4, types: ['timberCoaster'] } }).errors, [], 'the example of the request is a spec');
  t.ok(ok({ rides: 20, coasters: { count: 4, types: ['carousel'] } }).errors.length, 'a carousel is no coaster');
  t.ok(ok({ rides: 5, coasters: 4, gentle: 3 }).errors.length, 'more rides in the classes than in the park');
  t.ok(ok({ rides: 12, coasters: 2, thrill: 3, gentle: 3, water: 0, transport: 0 }).errors.length, 'fewer rides in the classes than in the park');
  t.ok(ok({}).errors.length, 'no ride count');
  t.ok(ok({ rides: 8, scenery: 'jungle' }).errors.length && ok({ rides: 8, prices: 'silly' }).errors.length && ok({ rides: 8, staff: 'huge' }).errors.length);
  t.deepEq(ok({ rides: 8, flat: { thrill: [2, 3], gentle: 5 } }).spec.cats.thrill.min, 2, 'flat: {thrill, gentle} is read too');
  t.deepEq(PG.staffOf({ rides: 20, staff: { handyman: 3, mechanic: 2, guard: 1 } }), { handyman: 3, mechanic: 2, security: 1, entertainer: 0 });
  t.ok(PG.staffOf({ rides: 20, staff: 'thin' }).handyman < PG.staffOf({ rides: 20, staff: 'fair' }).handyman, 'a thin crew is thinner');
  // a spec that cannot be met is an error, not a park
  G.errors.count = 0; G.errors.list.length = 0;
  const bad = PG.start({ ...base, id: 'bad', park: { rides: 6, coasters: { count: 2, types: ['ferris'] } } }, 1);
  t.ok(!bad.ok && /^spec:/.test(bad.err), 'a wrong spec is refused: ' + bad.err);
  t.eq(G.errors.count, 1, 'and reported');
  G.errors.count = 0; G.errors.list.length = 0;

  // ------------------------------------------------------------------ roster
  G.newGame({ seed: 1, mapSize: 24, generator: G.mapgen.flat });
  for (let seed = 1; seed <= 40; seed++) {
    const spec = ok({ rides: 20, coasters: { count: 4, types: ['timberCoaster'] }, thrill: [5, 8], water: [1, 2] }).spec;
    const list = PG.roster(spec, G.makeRng(seed)), n = {};
    for (const e of list) n[e.cat] = (n[e.cat] || 0) + 1;
    t.eq(list.length, 20, 'twenty rides');
    t.eq(n.coaster, 4);
    t.ok(list.filter((e) => e.cat === 'coaster').every((e) => e.type === 'timberCoaster' && e.design), 'all four are timber coasters with a design');
    t.ok(n.thrill >= 5 && n.thrill <= 8 && n.water >= 1 && n.water <= 2, 'ranges are kept: ' + JSON.stringify(n));
    // different designs before a repeat
    const designs = list.filter((e) => e.cat === 'coaster').map((e) => e.design), kinds = PG.designsOf('timberCoaster').length;
    t.eq(new Set(designs).size, Math.min(4, kinds), 'as many different timber designs as there are: ' + designs);
  }

  // ------------------------------------------------------------------- parks
  const SPECS = {
    example: { rides: 20, coasters: { count: 4, types: ['timberCoaster'] } },
    small: { rides: 7, coasters: 1, water: 0, transport: 0, thrill: [1, 3], scenery: 'lush', staff: 'thin', paths: 'loop', prices: 'cheap', age: [0, 1] },
    worn: { rides: 14, coasters: [1, 2], transport: 1, stalls: { food: 3, drink: 2, souvenir: 1, facilities: 2 }, staff: { handyman: 1, mechanic: 1, guard: 1, entertainer: 2 },
      scenery: 'bare', age: [6, 12], prices: 'dear', guests: 300, condition: { litter: 0.8, reliability: 'poor', brokenRides: 2, vandalism: 0.5 } },
  };
  const times = [];
  for (const name in SPECS) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const def = { ...base, id: 'gen-' + name, seed: 11, park: SPECS[name] }, what = name + ' seed ' + seed;
      G.errors.count = 0; G.errors.list.length = 0;
      const res = PG.start(def, seed), spec = PG.normalise(def.park).spec;
      times.push(res.ms);
      t.ok(res.ok, what + ': ' + res.err + ' ' + JSON.stringify(res.fails));
      t.eq(G.errors.count, 0, what + ' without errors: ' + G.errors.list.join(' | '));
      t.deepEq(PG.verify(spec), [], what + ' meets its spec');
      structure(G, t, what);
      const n = cats(), total = Object.values(n).reduce((a, b) => a + b, 0);
      t.eq(total, def.park.rides, what + ': ride count');
      // the first day: the scenario's money, a ledger that is not empty, guests inside, the date
      const c = G.state.clock;
      t.deepEq([c.day, c.month, c.year], [1, G.C.START_MONTH, 1], what + ': the game begins on March 1, Year 1');
      t.eq(G.finance.cash(), def.cash, what + ': cash');
      t.eq(G.economy.loan(), def.loan, what + ': loan');
      const months = G.finance.months();
      t.ok(months.length === 3 && (months[1].v.rides > 0 || months[1].v.admission > 0), what + ': the ledger has the two months before');
      t.ok(G.state.park.guests > 40, what + ': guests in the park on day one: ' + G.state.park.guests);
      t.eq(G.news.items().length, 0, what + ': no old news');
      t.ok(G.rides.list().some((r) => R.stats(r).customers > 0), what + ': the rides have had riders');
      t.ok(G.park.ageMonths() >= spec.age[1] * 12, what + ': an old park draws like one');
      if (name === 'example') {
        t.eq(n.coaster, 4, what + ': four coasters');
        t.ok(R.list().filter((r) => R.type(r.type).category === 'coaster').every((r) => r.type === 'timberCoaster'), what + ': all of them timber coasters');
      }
      if (name === 'worn') {
        t.eq(R.list().filter((r) => r.broken).length, 2, what + ': two rides out of order');
        t.ok(G.paths.dirtiness().dirty > 5, what + ': litter');
        t.ok(G.paths.itemStats().broken > 0, what + ': smashed furniture');
        t.ok(R.list().filter(R.isAttraction).every((r) => R.stats(r).age >= 72), what + ': old rides');
        t.eq(G.staff.count('entertainer'), 2);
      }
      if (name === 'small') t.ok(G.staff.count() === 2, what + ': a thin crew of two');
    }
  }
  console.log('      parkgen: ' + times.length + ' parks, ' + Math.round(times.reduce((a, b) => a + b, 0) / times.length) + ' ms each (worst ' + Math.max(...times) + ' ms), warm-up included');

  // ------------------------------------------------- same seed, same park
  const def = { ...base, id: 'gen-example', seed: 11, park: SPECS.example };
  PG.start(def, 77);
  const h1 = PG.hash(), s1 = JSON.stringify(G.state);
  PG.start(def, 78);
  const h2 = PG.hash();
  const G2 = t.fresh();
  G2.parkgen.start(def, 77);
  t.eq(G2.parkgen.hash(), h1, 'same seed, same park');
  t.eq(JSON.stringify(G2.state), s1, 'and the same state to the last guest');
  t.ne(h2, h1, 'another seed, another park');

  // ------------------------------------------------- short cuts to far rides
  // (goldspire 630: a looping coaster 131 tiles' walk from the gate, 66 as the crow flies, whose street
  // wound round the whole park; colossus 2221: a looper at 135 and the launched shuttle at 142. Each
  // found no rider in three months. A street of their own across free land brings them nearer.)
  for (const [id, seed] of [['goldspire', 630], ['colossus', 2221]]) {
    G.scenarios.start(id, { seed, quiet: true });
    const gate = G.paths.entrances()[0], cut = G.parkgen.last.log.filter((l) => /^short cut/.test(l));
    const walks = G.rides.list().filter((r) => G.rides.isAttraction(r)).map((r) => G.nav.dist('ride:' + r.id, gate.x, gate.y - 1, gate.z));
    t.ok(cut.length >= 1, id + ' ' + seed + ': a short cut is laid: ' + cut.join('; '));
    t.ok(walks.every((w) => w >= 0 && w <= 100), id + ' ' + seed + ': every ride within 100 tiles\' walk of the gate: ' + Math.max(...walks));
    structure(G, t, id + ' ' + seed);
  }
}
