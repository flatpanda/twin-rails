// Track G-FLAT (docs/fusion/PLAN.md 3.2): the ten flat rides and three stalls
// ported from Lift Hill Tycoon. Each ride and stall is built in a sandbox
// park and run for a month: guests ride and buy, the ratings sit within 25 %
// of the B-unit targets in docs/fusion-catalogue.md, every mode changes the
// ratings, every listed breakdown that is not a door fault is fixed and the
// ride runs again. B's own flat rides and stalls keep their settings.
const FREE = { free: true, unlocked: true };

// Targets in B units (docs/fusion-catalogue.md): [excitement, intensity, nausea] of the default mode.
const TARGET = {
  crookedHouse: [2.09, 0.79, 2.04], spaceRings: [2.14, 2.82, 7.44], circus: [3.67, 0.3, 0], twist: [3.3, 5.93, 6.34],
  scrambler: [3.14, 3.5, 4.98], inverterShip: [5.34, 7.91, 7.3], cinema3d: [4.22, 2.64, 2.25], enterprise: [5.14, 6.05, 7.31],
  topSpin: [7.86, 10.09, 7.37], launchTower: [5.89, 7.4, 4.09],
};
const MODES = {
  topSpin: { beginner: [6.14, 7.8, 6.69], intense: [7.86, 10.09, 7.37], berserk: [8.86, 12.51, 7.49] },
  cinema3d: { filmCritters: [4.22, 2.64, 2.25], filmStorm: [4.84, 3.36, 2.77], filmOrbit: [4.47, 3.84, 3.29] },
  launchTower: { launchUp: [5.89, 7.4, 4.09], launchDown: [5.31, 6.4, 3.66] },
};
const SHOPS = { hotDogCart: 'hotdog', pizzaOven: 'pizza', teeShirtStall: 'tshirt' };
const CONTRACT_BD = {
  safety: [240, false], restraint: [300, true], drive: [420, false], control: [330, false],
  restraintOpen: [300, false], doorsShut: [300, true], doorsOpen: [300, false],
};
const DOORS = ['doorsShut', 'doorsOpen'];

// B's flat rides and stalls as they were before the port (must not regress)
const B_FLAT = {
  carousel: [42000, 16, null], slide: [28000, 6, ['half', 60, 450]], cups: [39000, 18, null], bumper: [62000, 12, null], ferris: [76000, 24, null],
  maze: [34000, 24, ['quarter', 150, 900]], haunted: [70000, 12, ['quarter', 150, 900]], lookout: [98000, 16, null], ship: [79000, 20, null],
  swing: [69000, 20, null], simulator: [110000, 14, null], spinner: [125000, 16, null], drop: [140000, 12, null], pendulum: [165000, 16, null],
};
const B_ITEMS = {
  burger: 220, fries: 150, noodles: 240, popcorn: 130, icecream: 140, candyfloss: 120, soda: 120, lemonade: 130, coffee: 150,
  bubbletea: 180, balloon: 150, plush: 600, hat: 400, map: 60, umbrella: 300, restroom: 0, firstaid: 0, cash: 0,
};

export default async function (G, t) {
  const R = G.rides, S = G.shops, FR = G.flatRides;
  const ids = Object.keys(TARGET);
  const rate = (r) => [r.excitement, r.intensity, r.nausea];
  const within = (got, want, tol) => got.every((v, i) => Math.abs(v - want[i]) <= Math.max(tol * want[i], 0.15));

  // ------------------------------------------------------------ catalogue
  for (const id of ids) {
    const type = R.type(id);
    t.ok(type && type.kind === 'flat', id + ' is a flat ride');
    t.ok(G.i18n.has(type.nameKey) && G.i18n.has(type.descKey), id + ' has a name and a description');
    t.ok(type.research && type.research.tier >= 1, id + ' is researched');
    t.ok(type.cost > 0 && type.runCost > 0 && type.capacity > 0 && type.capacity <= 24, id + ' numbers');
    t.ok(within(rate(type.ratings), TARGET[id], 0.001), id + ' base ratings are the catalogue target');
    for (const k of type.breakdowns || []) t.ok(R.BREAKDOWNS[k], id + ' breakdown ' + k + ' is registered');
    if (MODES[id]) t.deepEq(FR.modeIds(type), Object.keys(MODES[id]), id + ' modes');
    for (const m of Object.keys(type.modeTable || {})) t.ok(G.i18n.has(type.modeTable[m].label), 'a label for mode ' + m);
  }
  for (const [k, [fix, hold]] of Object.entries(CONTRACT_BD)) {
    t.ok(R.BREAKDOWNS[k] && R.BREAKDOWNS[k].fix === fix && R.BREAKDOWNS[k].hold === hold, 'breakdown ' + k + ' has the contract values');
    t.ok(G.i18n.has('ride.bd.' + k), 'breakdown ' + k + ' has a name');
  }
  t.ok(!R.type('circus').reliability, 'the circus never breaks down');
  for (const [type, item] of Object.entries(SHOPS)) {
    const d = R.type(type), it = S.item(item);
    t.ok(d && d.kind === 'shop' && d.items.join() === item && d.research.tier >= 1, type + ' sells ' + item);
    t.ok(it && G.i18n.has(it.nameKey) && it.defaultPrice > it.stockCost, item + ' is an item with a margin');
  }
  t.eq(S.item('tshirt').carry, 'tshirt', 'the T-shirt is worn (contract "Shop carry items")');
  t.eq(S.item('tshirt').kind, 'souvenir');

  // ------------------------------------------- B's own rides and stalls are unchanged
  for (const [id, [cost, cap, depart]] of Object.entries(B_FLAT)) {
    const d = R.type(id);
    t.ok(d.cost === cost && d.capacity === cap && !d.modeTable, id + ' as it was');
    t.deepEq(d.depart || null, depart, id + ' departs as it did');
  }
  for (const [id, price] of Object.entries(B_ITEMS)) t.eq(S.item(id).defaultPrice, price, id + ' keeps its price');

  // ------------------------------------------------ a park of the new rides, one month
  G.scenarios.startSandbox({ style: 'plains', size: 80, seed: 9, noMoney: false, allUnlocked: true });
  const e = G.paths.entrances()[0];
  G.terrain.clear({ x0: e.x - 20, y0: e.y - 50, x1: e.x + 20, y1: e.y - 1 }, FREE);
  const b = new G.scenarios.Builder(e, FREE), q = { gap: 4 };
  b.flat(-18, 1, 18, 48);
  b.street(0, 1, 0, 40);
  const rides = {};
  let v = 3;
  for (let i = 0; i < ids.length; i += 2) {
    rides[ids[i]] = b.ride(ids[i], -1, v, q);
    rides[ids[i + 1]] = b.ride(ids[i + 1], 1, v, q);
    v += Math.max(R.type(ids[i]).h, R.type(ids[i + 1]).h) + 2;
  }
  const shops = {};
  shops.hotDogCart = b.shop('hotDogCart', -1, 2); shops.pizzaOven = b.shop('pizzaOven', 1, 2); shops.teeShirtStall = b.shop('teeShirtStall', 1, 36);
  b.shop('sodaStand', -1, 36); b.shop('restroom', -1, 37); b.shop('firstAid', 1, 37);
  b.furnish(0, 2, 0, 40, 2);
  for (const s of ['handyman', 'handyman', 'mechanic', 'mechanic', 'mechanic']) G.staff.hire({ type: s }, FREE);
  G.park.setEntryFee({ fee: 600 });
  G.weather.setFixed('fair');
  t.deepEq(b.log, [], 'the park builds');
  for (const id of ids) t.ok(rides[id] && rides[id].status === 'open', id + ' is open');

  G.debug.guests(400);                // (a park that has been open a while: guests already about)
  G.sim.step(R.MONTH);
  const lines = [];
  for (const id of ids) lines.push(id + ' ' + rides[id].st.cust + ' riders, ' + rate(rides[id].ratings).map((x) => x.toFixed(2)).join('/'));
  for (const [type, item] of Object.entries(SHOPS)) lines.push(type + ' sold ' + S.soldOf(shops[type], item));
  console.log('      ' + G.state.park.guests + ' guests; ' + lines.join('; '));
  for (const id of ids) {
    const r = rides[id], st = R.stats(r);
    t.ok(r.st.cust >= 10, id + ' carried guests in a month: ' + r.st.cust);
    t.ok(within(rate(r.ratings), TARGET[id], 0.25), id + ' ratings ' + rate(r.ratings).map((x) => x.toFixed(2)) + ' within 25 % of ' + TARGET[id]);
    t.ok(st.cycles > 0, id + ' ran');
  }
  for (const [type, item] of Object.entries(SHOPS)) {
    // (the T-shirt is bought on a whim only until the guests track gives it a want rule of its own)
    t.ok(S.soldOf(shops[type], item) >= (item === 'tshirt' ? 1 : 3), type + ' sold ' + item + ': ' + S.soldOf(shops[type], item));
  }
  // the default ticket: few of the guests in the park find it too dear (B's band for a new ride, rides.test.mjs)
  t.ok(G.state.park.guests > 100, 'a crowd: ' + G.state.park.guests);
  for (const id of ids) {
    const r = rides[id], dear = R.dearShare(r, R.defaultPrice(r));
    t.ok(dear >= 0.02 && dear <= 0.2, id + ': ' + Math.round(dear * 100) + ' % find the default ticket dear');
  }
  t.eq(R.stats(rides.circus).breakdowns, 0, 'the circus did not break down');
  t.eq(G.errors.count, 0, 'no errors in a month');

  // ------------------------------------------------------------------ modes
  for (const id of ids) {
    const r = rides[id], type = R.type(id), modes = FR.modeIds(type);
    if (!modes) { t.eq(R.setOption({ id: r.id, key: 'mode', value: 'wild' }).err, 'err.badValue', id + ' has no modes'); continue; }
    const seen = new Set();
    for (const m of modes) {
      t.ok(R.setOption({ id: r.id, key: 'mode', value: m }).ok, id + ' mode ' + m);
      seen.add(rate(r.ratings).map((x) => x.toFixed(3)).join());
      if (MODES[id]) {
        // (the cycle length of the mode, and its ratings relative to the default mode)
        t.eq(FR.cycleTicks(r, type), type.modeTable[m].cycleTicks, id + ' ' + m + ': its own cycle');
        const k = MODES[id][m], d = MODES[id][type.modeDefault];
        R.setOption({ id: r.id, key: 'mode', value: type.modeDefault });
        const base = rate(r.ratings);
        R.setOption({ id: r.id, key: 'mode', value: m });
        t.ok(rate(r.ratings).every((x, i) => Math.abs(x - base[i] * (d[i] ? k[i] / d[i] : 1)) < 0.03), id + ' ' + m + ': ratings in the ratio of the targets');
      }
    }
    t.eq(seen.size, modes.length, id + ': every mode rates differently');
    t.eq(R.setOption({ id: r.id, key: 'mode', value: 'crazy' }).err, 'err.badValue');
    R.setOption({ id: r.id, key: 'mode', value: FR.defaultMode(type) });
  }
  // a run started in a named mode records it, and the next run in another mode is as long as that mode
  {
    const r = rides.topSpin, type = R.type('topSpin');
    R.setOption({ id: r.id, key: 'mode', value: 'berserk' });
    let n = 0;
    while (!(r.ph === 'run' && G.state.clock.tick - r.pt < 2) && n++ < 9000) G.sim.step(1);
    t.ok(r.ph === 'run', 'topSpin runs');
    t.eq(r.rp.m, 'berserk', 'the run knows its mode');
    t.eq(r.runT, type.modeTable.berserk.cycleTicks * r.op.cycles, 'and has its length');
    R.setOption({ id: r.id, key: 'mode', value: 'intense' });
  }

  // ------------------------------------------------------------- breakdowns
  for (const id of ids) {
    const r = rides[id], type = R.type(id), kinds = (type.breakdowns || []).filter((k) => DOORS.indexOf(k) < 0);
    for (const k of kinds) {
      if (r.broken) R.fix(r);
      const bk = R.breakDown(r, k);
      t.ok(bk && r.broken && r.broken.kind === k, id + ' breaks down: ' + k);
      const start = G.state.clock.tick;
      let n = 0;
      while (r.broken && n++ < 6000) G.sim.step(10);
      t.ok(!r.broken, id + ' ' + k + ' fixed by a mechanic after ' + (G.state.clock.tick - start) + ' ticks');
      // (a test run: it goes without waiting for riders, of whom a quiet ride may have none just now)
      const c0 = r.st.cycles;
      R.setStatus({ id: r.id, status: 'testing' });
      n = 0;
      while (r.st.cycles === c0 && n++ < 600) G.sim.step(10);
      t.ok(r.st.cycles > c0, id + ' runs again after ' + k);
      t.ok(R.setStatus({ id: r.id, status: 'open' }).ok, id + ' opens again');
    }
    for (const k of (type.breakdowns || []).filter((x) => DOORS.indexOf(x) >= 0)) {
      if (r.broken) R.fix(r);
      t.ok(R.breakDown(r, k) && r.broken.kind === k, id + ' can break down: ' + k);
      R.fix(r);
    }
  }
  t.eq(G.errors.count, 0, 'no errors');

  // ------------------------------------------------------------------ save
  {
    R.setOption({ id: rides.cinema3d.id, key: 'mode', value: 'filmOrbit' });
    const G2 = t.fresh();
    t.ok(G2.save.load(G.save.serialize()).ok, 'a park with the new rides saves and loads');
    const r2 = G2.rides.get(rides.cinema3d.id);
    t.eq(r2.op.mode, 'filmOrbit', 'the film chosen is kept');
    t.deepEq(rate(r2.ratings), rate(rides.cinema3d.ratings), 'and its ratings');
    G.sim.step(600); G2.sim.step(600);
    t.eq(G2.debug.hash(), G.debug.hash(), 'deterministic after loading');
  }
}
