// Staff: handymen keep a littered park clean, mechanics repair and inspect,
// guards stop vandalism, entertainers cheer, patrol zones, wages, rescue,
// determinism, save / load in mid-job and the tick time of a big crew.
import { buildBigPark } from './guests.test.mjs';

const FREE = { free: true };

/** A flat all-owned map with a grid of footpaths: rows and columns every 6 tiles. */
function gridPark(G, opts) {
  G.newGame(Object.assign({ seed: 5, mapSize: 40, generator: G.mapgen.flat, noMoney: true }, opts || {}));
  const P = G.paths, tiles = [];
  const lay = (x, y) => { if (!P.at(x, y)) { const r = P.place({ x, y, style: 'tarmac' }, FREE); if (!r.ok) throw new Error('path ' + x + ',' + y + ': ' + r.err); tiles.push({ x, y }); } };
  for (const y of [6, 12, 18, 24]) for (let x = 6; x <= 30; x++) lay(x, y);
  for (const x of [6, 12, 18, 24, 30]) for (let y = 6; y <= 24; y++) lay(x, y);
  return tiles;
}
/** A straight footpath from (x0, y) to (x1, y). */
function street(G, x0, x1, y, opts) {
  G.newGame(Object.assign({ seed: 5, mapSize: 40, generator: G.mapgen.flat, noMoney: true }, opts || {}));
  for (let x = x0; x <= x1; x++) if (!G.paths.place({ x, y, style: 'tarmac' }, FREE).ok) throw new Error('street');
}
/** A carousel at (10,10) with its exit hut at (13,11) and a footpath from (14,11) to (22,11). */
function ridePark(G, opts) {
  G.newGame(Object.assign({ seed: 3, mapSize: 32, generator: G.mapgen.flat, noMoney: true }, opts || {}));
  const R = G.rides, P = G.paths;
  const ride = R.get(R.build({ type: 'carousel', x: 10, y: 10, dir: 0 }, { unlocked: true, free: true }).id);
  R.placeHut({ id: ride.id, role: 'entrance', x: 11, y: 13 });
  R.placeHut({ id: ride.id, role: 'exit', x: 13, y: 11 });
  for (const y of [14, 15, 16]) P.place({ x: 11, y, style: 'queueBlue' }, FREE);
  P.place({ x: 11, y: 17, style: 'tarmac' }, FREE);
  for (let x = 14; x <= 22; x++) P.place({ x, y: 11, style: 'tarmac' }, FREE);
  R.setStatus({ id: ride.id, status: 'open' });
  return ride;
}
function hire(G, type, x, y) {
  const r = G.staff.hire({ type, x, y }, FREE);
  if (!r.ok) throw new Error('hire ' + type + ': ' + r.err);
  return G.staff.get(r.id);
}
const newsCount = (G, key) => G.news.items().filter((n) => n.key === key).length;
const wagesBooked = (G) => G.finance.months().reduce((s, m) => s + (m.v.wages || 0), 0);

/** The scripted park of the determinism and save / load checks. */
function scene(G) {
  const ride = ridePark(G, { noMoney: false }), S = G.staff, P = G.paths;
  for (let x = 14; x <= 22; x++) { P.addLitter(x, 11, undefined, x & 1 ? 'litter' : 'vomit'); }
  P.placeItem({ x: 18, y: 11, item: 'bin' }, FREE);
  for (let i = 0; i < 9; i++) P.binUse(18, 11);
  hire(G, 'handyman', 22, 11); hire(G, 'mechanic', 21, 11); hire(G, 'security', 20, 11); hire(G, 'entertainer', 19, 11);
  for (let i = 0; i < 12; i++) G.guests.spawnAt(15 + (i % 6), 11);
  return { ride, S };
}
function playScene(G, from, to, ride) {
  for (let i = from; i < to; i++) {
    if (i === 300) G.rides.breakDown(ride, 'drive');
    if (i % 90 === 0) G.paths.addLitter(14 + (i / 90) % 9, 11);
    G.sim.step(1);
  }
}

export default async function (G, t) {
  // ------------------------------------------------- hiring, names, actions
  {
    street(G, 4, 20, 10);
    const S = G.staff, L = G.peepLook;
    t.eq(G.rides.autoService, false, 'the staff module takes the rides over');
    t.deepEq(S.TYPES, ['handyman', 'mechanic', 'security', 'entertainer']);
    t.eq(S.hire({ type: 'janitor' }).err, 'staff.err.type');
    t.eq(S.hire({ type: 'handyman', x: 4, y: 4 }).err, 'staff.err.needPath');
    t.ok(S.lookFor('handyman') > 0 && S.lookFor('handyman') !== S.lookFor('mechanic') && S.lookFor('nobody') === 0, 'the hiring tool can show who is about to be hired');
    t.ok(S.hire({ type: 'handyman' }, { test: true }).ok, 'test mode');
    t.eq(S.count(), 0, 'test mode hires nobody');
    const a = S.get(S.hire({ type: 'handyman' }).id);           // no gate on this map: any park path
    t.ok(a && G.walk.onPath(a), 'a new hire stands on a path');
    t.eq(G.tv(S.nameOf(a)), 'Handyman 1');
    const b = hire(G, 'handyman', 8, 10), c = hire(G, 'entertainer', 9, 10), d = hire(G, 'security', 9, 10);
    t.eq(G.tv(S.nameOf(b)), 'Handyman 2'); t.eq(G.tv(S.nameOf(c)), 'Entertainer 1');
    G.i18n.setLang && G.i18n.setLang('zh');
    if (G.i18n.lang === 'zh') t.eq(G.tv(S.nameOf(b)), '清洁工 2 号');       // spaced like a ride's name (docs/glossary.md)
    G.i18n.setLang && G.i18n.setLang('en');
    t.ok(S.rename({ id: b.id, name: '  Bo  ' }).ok); t.eq(S.nameOf(b), 'Bo');
    t.ok(S.rename({ id: b.id, name: '' }).ok); t.eq(G.tv(S.nameOf(b)), 'Handyman 2');
    t.eq(L.unpack(a.look).staff, L.STAFF.HANDYMAN); t.eq(L.unpack(d.look).staff, L.STAFF.SECURITY);
    // uniforms and costumes
    const look0 = a.look;
    t.ok(S.setUniform({ type: 'handyman', color: 3 }).ok);
    t.ok(a.look !== look0 && L.unpack(a.look).shirt === 8 + 2 && L.unpack(b.look).shirt === 10, 'uniform colour repaints the type');
    t.eq(L.unpack(d.look).shirt, 0, 'other types keep theirs');
    t.eq(L.unpack(hire(G, 'handyman', 10, 10).look).shirt, 10, 'new hires wear it too');
    t.eq(S.setUniform({ type: 'entertainer', color: 1 }).err, 'staff.err.type');
    t.ok(S.setUniform({ type: 'handyman', color: 0 }).ok); t.eq(L.unpack(a.look).shirt, 0);
    t.ok(S.setCostume({ id: c.id, costume: 1 }).ok); t.eq(L.unpack(c.look).shirt & 1, 1);
    t.eq(S.setCostume({ id: a.id, costume: 1 }).err, 'staff.err.type');
    t.ok(S.setCostume({ costume: 1 }).ok); t.eq(hire(G, 'entertainer', 12, 10).cos, 1, 'default costume of new hires');
    t.eq(S.COSTUMES, 9, 'bear, clown and seven more');
    t.ok(S.setCostume({ id: c.id, costume: 8 }).ok); t.eq(c.cos, 8); t.eq(L.unpack(c.look).shirt, 8, 'the costume travels in shirt bits 0-3');
    t.eq(S.setCostume({ id: c.id, costume: 9 }).err, 'staff.err.type');
    t.ok(S.setCostume({ costume: 5 }).ok); t.eq(hire(G, 'entertainer', 12, 10).cos, 5);
    t.eq(L.unpack(S.lookFor('entertainer')).shirt, 5, 'the hiring tool shows the costume of new hires');
    S.setCostume({ costume: 0 });
    // duties (sweep, bins, water, fix, mow)
    t.eq(a.duty, 31); t.eq(d.duty, 0);
    t.ok(S.setDuty({ id: a.id, duty: 'water', on: false }).ok); t.eq(a.duty, 27);
    t.ok(S.setDuty({ id: a.id, duty: 'water', on: true }).ok); t.eq(a.duty, 31);
    t.ok(S.setDuty({ id: a.id, duty: 'mow', on: false }).ok); t.eq(a.duty, 15);
    t.ok(S.setDuty({ id: a.id, duty: 'mow', on: true }).ok); t.eq(a.duty, 31);
    t.eq(S.setDuty({ id: a.id, duty: 'repair', on: true }).err, 'staff.err.duty');
    // pick up, drop
    t.ok(S.pickUp({ id: d.id }).ok); t.ok(S.isHidden(d)); t.eq(S.activity(d).key, 'staff.act.held');
    t.eq(S.pickUp({ id: d.id }).err, 'staff.err.busy');
    t.eq(S.drop({ id: d.id, x: 2, y: 2 }).err, 'staff.err.needPath');
    t.ok(S.drop({ id: d.id, x: 15, y: 10 }).ok); t.deepEq([d.tx, d.ty, d.s], [15, 10, S.ST.WALK]);
    t.eq(S.drop({ id: d.id, x: 15, y: 10 }).err, 'staff.err.notHeld');
    t.ok(S.pickUp({ id: d.id }).ok); t.ok(S.drop({ id: d.id }).ok); t.deepEq([d.tx, d.ty], [15, 10], 'dropped back where he was');
    // fire
    const n = S.count();
    t.ok(S.fire({ id: c.id }).ok); t.eq(S.count(), n - 1); t.eq(S.get(c.id), null);
    t.eq(S.fire({ id: c.id }).err, 'staff.err.gone');
    t.deepEq(G.news.locate({ focus: { kind: 'staff', id: a.id } }), S.position(a), 'news focus resolves a staff member');
    G.sim.step(200);
    t.eq(G.errors.count, 0, 'no errors: ' + G.errors.list.join(' | '));
  }

  // ------------------------------------ a littered park gets and stays clean
  {
    const tiles = gridPark(G), P = G.paths, S = G.staff;
    let seed = 12345;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (const p of tiles) if (rnd(10) < 7) { for (let k = rnd(3); k >= 0; k--) P.addLitter(p.x, p.y); if (rnd(6) === 0) P.addLitter(p.x, p.y, undefined, 'vomit'); }
    const dirty0 = P.dirtiness();
    t.ok(dirty0.ratio > 0.6, 'the park starts filthy: ' + dirty0.dirty + ' of ' + dirty0.tiles);
    const crew = [hire(G, 'handyman', 6, 6), hire(G, 'handyman', 30, 24), hire(G, 'handyman', 18, 12), hire(G, 'handyman', 30, 6)];
    let dup = 0, ticks = 0;
    const run = (n, litterEvery) => {
      for (let i = 0; i < n; i++) {
        if (litterEvery && i % litterEvery === 0) { const p = tiles[rnd(tiles.length)]; P.addLitter(p.x, p.y, undefined, rnd(8) ? 'litter' : 'vomit'); }
        G.sim.step(1); ticks++;
        const busy = crew.filter((m) => m.s === S.ST.WORK).map((m) => m.job.x + ',' + m.job.y);
        if (new Set(busy).size !== busy.length) dup++;
      }
    };
    while (P.dirtiness().dirty > 0 && ticks < 9000) run(100);
    t.eq(P.dirtiness().dirty, 0, 'four handymen sweep ' + dirty0.dirty + ' dirty tiles of ' + dirty0.tiles);
    console.log('      4 handymen swept ' + dirty0.dirty + ' of ' + dirty0.tiles + ' tiles in ' + ticks + ' ticks (' + (ticks / G.C.TICKS_PER_DAY).toFixed(0) + ' days)');
    t.eq(dup, 0, 'never two handymen at work on the same tile');
    t.eq(crew.reduce((s, m) => s + m.st.swept, 0), dirty0.dirty, 'every tile swept once');
    t.ok(crew.every((m) => m.st.swept > dirty0.dirty / 8), 'everybody did a share: ' + crew.map((m) => m.st.swept));
    // new litter keeps arriving: one drop every 60 ticks (37 a month)
    let worst = 0, mean = 0;
    for (let k = 0; k < 60; k++) { run(100, 60); const r = P.dirtiness().ratio; worst = Math.max(worst, r); mean += r / 60; }
    console.log('      litter every 60 ticks for 80 days: ' + (mean * 100).toFixed(1) + ' % of the tiles dirty on average, worst ' + (worst * 100).toFixed(1) + ' %, swept ' + crew.map((m) => m.st.swept));
    t.ok(mean < 0.05 && worst < 0.1, 'and it stays clean while litter keeps falling: mean ' + (mean * 100).toFixed(1) + ' %, worst ' + (worst * 100).toFixed(1) + ' % dirty');
    t.ok(P.litterLevel() < 0.2);
    t.eq(dup, 0);
    // duties: with sweeping off the litter stays, bins still get emptied
    for (const m of crew) S.setDuty({ id: m.id, duty: 'sweep', on: false });
    run(900);                                      // finish what is left
    P.placeItem({ x: 9, y: 6, item: 'bin' }, FREE); P.placeItem({ x: 15, y: 12, item: 'bench' }, FREE);
    for (let i = 0; i < 8; i++) P.binUse(9, 6);
    P.breakItem(15, 12);
    P.addLitter(10, 6); P.addLitter(20, 18);
    const d1 = P.dirtiness().dirty;
    run(1500);
    t.eq(P.dirtiness().dirty, d1, 'nobody sweeps with the duty switched off');
    t.eq(P.binLevel(9, 6), 0, 'the bin was emptied');
    t.ok(!P.at(15, 12).broken, 'the bench was repaired');
    t.eq(crew.reduce((s, m) => s + m.st.bins, 0), 1); t.eq(crew.reduce((s, m) => s + m.st.fixed, 0), 1);
    for (const m of crew) S.setDuty({ id: m.id, duty: 'sweep', on: true });
    run(1500);
    t.eq(P.dirtiness().dirty, 0, 'and they sweep again');
    // a bin under the threshold is left alone
    for (let i = 0; i < 5; i++) P.binUse(9, 6);
    run(600);
    t.near(P.binLevel(9, 6), 0.5, 1e-9, 'a bin that is only half full waits');
    t.eq(G.errors.count, 0, 'no errors: ' + G.errors.list.join(' | '));
  }

  // ------------------------------------------------------------- gardens
  {
    street(G, 4, 20, 10);
    const S = G.staff, SC = G.scenery;
    const bed = SC.place({ id: 'bed.tulip', x: 9, y: 9 }, FREE).el, far = SC.place({ id: 'bed.tulip', x: 12, y: 7 }, FREE).el;
    bed.w = 12; far.w = 12;
    const m = hire(G, 'handyman', 5, 10);
    let off = false;
    for (let i = 0; i < 900 && bed.w < 100; i++) { G.sim.step(1); if (m.job && m.job.k === 'water' && m.y < 10) off = true; }
    t.eq(bed.w, 100, 'the flower bed next to the path is watered');
    t.ok(off, 'by stepping off the path towards it');
    t.eq(m.st.watered, 1);
    G.sim.step(200);
    t.ok(G.walk.onPath(m) && Math.abs(m.y - 10.5) < 0.5, 'and he is back on the path');
    t.ok(far.w <= 12, 'a bed away from any path is out of reach');
    S.setDuty({ id: m.id, duty: 'water', on: false });
    bed.w = 30;
    G.sim.step(700);
    t.ok(bed.w <= 30, 'no watering with the duty off');
  }

  // --------------------------------------------- breakdown, inspection, news
  {
    const ride = ridePark(G), R = G.rides, S = G.staff, DAY = G.C.TICKS_PER_DAY;
    ride.op.inspect = 0;
    // nobody to call: the ride stays broken and the news says so once
    R.breakDown(ride, 'drive');
    G.sim.step(2000);
    t.ok(ride.broken && !ride.broken.fixAt, 'no mechanic: the ride stays broken');
    t.eq(newsCount(G, 'staff.news.noMechanic'), 1, 'one news item per breakdown');
    R.fix(ride);
    G.sim.step(100);
    R.breakDown(ride, 'control');
    G.sim.step(600);
    t.eq(newsCount(G, 'staff.news.noMechanic'), 2, 'and again for the next breakdown');
    // a mechanic whose zone excludes the ride does not help
    const m = hire(G, 'mechanic', 22, 11);
    t.ok(S.setZone({ id: m.id, rect: [20, 8, 23, 11] }).ok);
    G.sim.step(600);
    t.ok(ride.broken && !ride.broken.fixAt, 'the ride is outside his patrol zone');
    t.ok(S.setZone({ id: m.id, clear: true }).ok);
    // end to end: claim, walk to the exit hut, repair
    const fixed0 = newsCount(G, 'ride.news.fixed'), t0 = G.state.clock.tick;
    let claimed = false, atHut = false;
    for (let i = 0; i < 1500 && ride.broken; i++) {
      G.sim.step(1);
      if (ride.broken && ride.broken.mech === m.id) claimed = true;
      if (m.s === S.ST.WORK && m.job && m.job.k === 'repair') { atHut = atHut || (m.tx === 14 && m.ty === 11 && m.dir === 3); }
    }
    t.ok(claimed, 'the mechanic claimed the call');
    t.ok(atHut, 'worked at the exit hut, facing it');
    t.ok(!ride.broken, 'and the ride runs again after ' + (G.state.clock.tick - t0) + ' ticks');
    t.eq(newsCount(G, 'ride.news.fixed'), fixed0 + 1);
    t.eq(newsCount(G, 'staff.news.noMechanic'), 2, 'no more complaints');
    G.sim.step(60);
    t.eq(m.st.repairs, 1); t.eq(m.job, null); t.ok(G.walk.onPath(m));
    t.eq(S.activity(m).key, 'staff.act.patrol');
    // inspections every 10 days
    ride.op.inspect = 10;
    const seen = [];
    let last = ride.inspected, was = m.st.inspections;
    for (let i = 0; i < 45 * DAY; i++) {
      G.sim.step(1);
      if (ride.broken) R.fix(ride);
      if (m.st.inspections > was) { was = m.st.inspections; seen.push(ride.inspected - last); last = ride.inspected; }
    }
    t.ok(seen.length >= 3, 'three or more inspections in 45 days: ' + seen.length);
    t.ok(seen.every((d) => d >= 10 * DAY && d < 10 * DAY + 600), 'each on schedule, intervals in ticks: ' + seen);
    // the duty switches
    S.setDuty({ id: m.id, duty: 'inspect', on: false });
    const insp = m.st.inspections;
    G.sim.step(14 * DAY);
    t.eq(m.st.inspections, insp, 'no inspections with the duty off');
    S.setDuty({ id: m.id, duty: 'repair', on: false });
    if (ride.broken) R.fix(ride);
    G.sim.step(100);
    R.breakDown(ride, 'drive');
    G.sim.step(900);
    t.ok(ride.broken, 'no repairs with the duty off');
    S.setDuty({ id: m.id, duty: 'repair', on: true });
    // the nearer of two mechanics goes
    const m2 = hire(G, 'mechanic', 15, 11);
    S.pickUp({ id: m.id }); S.drop({ id: m.id, x: 22, y: 11 });
    G.sim.step(21);
    t.eq(ride.broken.mech, m2.id, 'the nearest free mechanic takes the call');
    // the ride is demolished while he is on his way
    t.ok(R.demolish({ id: ride.id }).ok);
    G.sim.step(300);
    t.eq(m2.job, null, 'a job for a ride that is gone is dropped');
    t.eq(G.errors.count, 0, 'no errors: ' + G.errors.list.join(' | '));
  }

  // ------------------------------------------------- guards and vandalism
  {
    const run = (withGuard) => {
      const H = t.fresh();
      H.newGame({ seed: 8, mapSize: 32, generator: H.mapgen.flat, noMoney: true });
      for (let y = 10; y <= 13; y++) for (let x = 10; x <= 13; x++) { H.paths.place({ x, y, style: 'tarmac' }, FREE); H.paths.placeItem({ x, y, item: (x + y) & 1 ? 'bench' : 'lamp' }, FREE); }
      const guard = withGuard ? hire(H, 'security', 11, 11) : null;
      for (let i = 0; i < 24; i++) { const g = H.guests.spawnAt(10 + (i % 4), 10 + ((i >> 2) % 4)); g.stay = 1e9; g.tk = 1e9; }   // strolling, never planning
      for (let i = 0; i < 700; i++) { for (const g of H.guests.list()) g.hap = 6; H.sim.step(1); }
      return { broken: H.paths.itemStats().broken, vandalism: H.guests.totals().vandalism, guard, H };
    };
    const a = run(false), b = run(true);
    t.ok(a.vandalism > 2 && a.broken > 2, 'angry guests smash the furniture: ' + a.broken + ' items');
    t.eq(b.vandalism, 0, 'not with a guard around'); t.eq(b.broken, 0);
    t.ok(b.guard.st.deterred > 2, 'the guard counts what he prevented: ' + b.guard.st.deterred);
    t.ok(b.H.staff.guardNear(11.5, 11.5, 5) && !b.H.staff.guardNear(25, 25, 5), 'guardNear');
    b.H.staff.pickUp({ id: b.guard.id });
    t.ok(!b.H.staff.guardNear(11.5, 11.5, 5), 'a guard in the hand guards nothing');
  }

  // ------------------------------------------------------------ entertainers
  {
    const run = (withShow) => {
      const H = t.fresh();
      H.newGame({ seed: 8, mapSize: 32, generator: H.mapgen.flat, noMoney: true });
      for (let y = 10; y <= 13; y++) for (let x = 10; x <= 13; x++) H.paths.place({ x, y, style: 'tarmac' }, FREE);
      const e = withShow ? hire(H, 'entertainer', 12, 12) : null;
      for (let i = 0; i < 20; i++) H.guests.spawnAt(10 + (i % 4), 10 + ((i >> 2) % 4)).hap = 45;
      H.sim.step(800);
      const list = H.guests.list();
      return { hap: list.reduce((s, g) => s + g.hap, 0) / list.length, e };
    };
    const a = run(false), b = run(true);
    t.ok(b.e.st.shows >= 3 && b.e.st.cheered >= 20, 'the entertainer performs for the crowd: ' + JSON.stringify(b.e.st));
    t.ok(b.hap > a.hap + 4, 'guests nearby are happier: ' + b.hap.toFixed(1) + ' against ' + a.hap.toFixed(1));
  }

  // ------------------------------------------------------------ patrol zones
  {
    street(G, 4, 35, 10);
    const S = G.staff, P = G.paths;
    for (let x = 4; x <= 35; x++) P.addLitter(x, 10);
    const m = hire(G, 'handyman', 6, 10), g = hire(G, 'security', 30, 10);
    t.ok(!S.hasZone(m) && S.inZone(m, 30, 30), 'no zone: the whole park');
    t.ok(S.setZone({ id: m.id, rect: [4, 8, 15, 11] }).ok);
    t.deepEq(m.zone, [S.blockAt(4, 8), S.blockAt(8, 8), S.blockAt(12, 8)], 'the rectangle becomes blocks of 4 x 4 tiles');
    t.deepEq(S.blockRect(S.blockAt(13, 9)), { x0: 12, y0: 8, x1: 15, y1: 11 });
    t.ok(S.inZone(m, 15, 10) && !S.inZone(m, 16, 10));
    t.ok(S.setZone({ id: g.id, rect: [8, 8, 11, 11] }).ok);      // the guard starts outside his zone
    let out = 0, gIn = -1;
    for (let i = 0; i < 4000; i++) {
      G.sim.step(1);
      if (!S.inZone(m, Math.floor(m.x), Math.floor(m.y))) out++;
      const gz = S.inZone(g, Math.floor(g.x), Math.floor(g.y));
      if (gIn < 0 && gz) gIn = i; else if (gIn >= 0 && !gz) out++;
    }
    t.eq(out, 0, 'nobody leaves his patrol zone');
    t.ok(gIn > 0 && gIn < 1200, 'a member outside his zone walks to it: ' + gIn + ' ticks');
    let inDirty = 0, outDirty = 0;
    for (let x = 4; x <= 35; x++) if (P.dirt(x, 10)) { if (x <= 15) inDirty++; else outDirty++; }
    t.eq(inDirty, 0, 'the zone is swept'); t.eq(outDirty, 20, 'the rest is not his job');
    t.ok(S.setZone({ id: m.id, blocks: [S.blockAt(4, 8)], on: false }).ok); t.eq(m.zone.length, 2, 'blocks can be taken out');
    t.ok(S.setZone({ id: m.id, clear: true }).ok); t.ok(!S.hasZone(m) && m.zone === undefined);
    G.sim.step(4000);
    t.eq(P.dirtiness().dirty, 0, 'zone cleared: he sweeps everything');
  }

  // --------------------------------------------- paths removed under staff
  {
    street(G, 4, 20, 10);
    const S = G.staff, P = G.paths, Wk = G.walk;
    const m = hire(G, 'handyman', 20, 10), g = hire(G, 'security', 19, 10);
    for (let x = 16; x <= 20; x++) t.ok(P.remove({ x, y: 10 }, FREE).ok);
    t.ok(!Wk.onPath(m));
    G.sim.step(400);
    t.ok(Wk.onPath(m) && m.tx <= 15 && Wk.onPath(g) && g.tx <= 15, 'stranded staff walk to the nearest path');
    for (let x = 4; x <= 15; x++) P.remove({ x, y: 10 }, FREE);
    for (let x = 30; x <= 34; x++) P.place({ x, y: 30, style: 'tarmac' }, FREE);
    G.sim.step(300);
    t.ok(Wk.onPath(m) && m.ty === 30 && Wk.onPath(g), 'with no path in reach they turn up on another one');
    for (let x = 30; x <= 34; x++) P.remove({ x, y: 30 }, FREE);
    G.sim.step(300);
    t.ok(!Wk.onPath(m), 'no paths at all: they wait');
    P.place({ x: m.tx, y: m.ty, style: 'tarmac' }, FREE);
    G.sim.step(200);
    t.ok(Wk.onPath(m), 'and carry on when one appears');
    t.eq(G.errors.count, 0, 'no errors: ' + G.errors.list.join(' | '));
  }

  // -------------------------------------------------------------------- wages
  {
    street(G, 4, 20, 10, { noMoney: false });
    const S = G.staff, MONTH = G.C.TICKS_PER_DAY * G.C.DAYS_PER_MONTH;
    for (const type of S.TYPES) hire(G, type, 10, 10);
    const sum = S.TYPES.reduce((s, k) => s + S.wage(k), 0);
    t.eq(S.monthlyWages(), sum); t.eq(S.stats().count, 4);
    const w0 = wagesBooked(G);
    G.sim.step(MONTH);
    t.near(wagesBooked(G) - w0, -sum, 1.01, 'a month of wages is booked under wages');
    t.near(S.stats().paid, sum, 1.01, 'and counted in the totals');
    t.near(S.list()[0].st.paid, S.wage('handyman'), 0.01);
    S.fire({ id: S.list()[3].id }); S.fire({ id: S.list()[2].id });
    const w1 = wagesBooked(G);
    G.sim.step(MONTH);
    t.near(wagesBooked(G) - w1, -(S.wage('handyman') + S.wage('mechanic')), 1.01, 'fired staff cost nothing');
  }

  // ------------------------------------- determinism, save / load in mid-job
  {
    const a = scene(G);
    playScene(G, 0, 700, a.ride);
    const busy = G.staff.list().filter((m) => m.job).map((m) => m.type + ':' + m.job.k);
    t.ok(busy.some((s) => s.indexOf('mechanic:repair') === 0), 'saved while the mechanic is on a repair job: ' + busy);
    const text = G.save.serialize();
    t.deepEq(JSON.parse(text).state.staff, JSON.parse(JSON.stringify(G.state.staff)), 'the staff state is plain JSON');
    const G2 = t.fresh();
    t.ok(G2.save.load(text).ok, 'save loads');
    const r2 = G2.rides.get(a.ride.id);
    playScene(G, 700, 2600, a.ride); playScene(G2, 700, 2600, r2);
    t.eq(G2.debug.hash(), G.debug.hash(), 'loading in mid-job changes nothing');
    t.ok(!a.ride.broken && G.staff.list()[1].st.repairs === 1, 'the repair was finished after the load');
    const G3 = t.fresh(), c = scene(G3);
    playScene(G3, 0, 2600, c.ride);
    t.eq(G3.debug.hash(), G.debug.hash(), 'two runs are identical');
    t.ok(G.staff.list()[0].st.swept > 8 && G.staff.list()[0].st.bins === 1, 'and the handyman was busy: ' + JSON.stringify(G.staff.list()[0].st));
    t.eq(G.errors.count + G2.errors.count + G3.errors.count, 0, 'no errors');
  }

  // ----------------------------------------- 200 staff and 3000 guests
  {
    const H = t.fresh(), S = H.staff, P = H.paths;
    buildBigPark(H);
    H.sim.step(10);
    H.debug.guests(3000);
    const mod = H.getModule('staff'), orig = mod.tick;
    let acc = 0;
    mod.tick = function () { const t0 = performance.now(); orig.call(mod); acc += performance.now() - t0; };
    const measure = (n) => { acc = 0; const t0 = performance.now(); H.sim.step(n); return { all: (performance.now() - t0) / n, staff: acc / n }; };
    H.sim.step(600);
    const before = measure(900);
    const spots = [];
    H.map.forEachElement((el, x, y) => { if (el.t === 'path' && el.kind !== 'queue' && H.map.isOwned(x, y)) spots.push({ x, y }); });
    const mix = ['handyman', 'handyman', 'mechanic', 'security', 'entertainer'];
    for (let i = 0; i < 200; i++) { const p = spots[(i * 37) % spots.length]; hire(H, mix[i % 5], p.x, p.y); }
    t.eq(S.count(), 200); t.eq(S.count('handyman'), 80);
    H.sim.step(600);
    const after = measure(900), dirtyAfter = P.dirtiness();
    console.log('      200 staff + 3000 guests, ' + P.count() + ' path tiles: ' + after.all.toFixed(3) + ' ms per tick (whole sim), staff module ' + after.staff.toFixed(4) + ' ms; before hiring ' + before.all.toFixed(3) + ' ms, staff module ' + before.staff.toFixed(4) + ' ms');
    console.log('      dirty path tiles: ' + dirtyAfter.dirty + ' of ' + dirtyAfter.tiles + ' with 80 handymen (' + S.list().reduce((n, m) => n + m.st.swept, 0) + ' swept in 1500 ticks)');
    t.ok(after.staff < 1, 'staff tick time: ' + after.staff.toFixed(4) + ' ms');
    // 3000 guests on 378 tiles drop litter on a tile every other tick: what is dirty is what somebody is walking to
    t.ok(dirtyAfter.ratio < 0.2, 'the crowded park is kept in hand: ' + dirtyAfter.dirty + ' dirty tiles');
    t.ok(S.list().every((m) => m.s === S.ST.HELD || H.walk.onPath(m)), 'everybody is on a path');
    t.eq(H.errors.count, 0, 'no errors in the big park: ' + H.errors.list.join(' | '));
    const bytes = JSON.stringify(H.state.staff).length / 200;
    t.ok(bytes < 700, 'about ' + Math.round(bytes) + ' bytes of save per staff member');
  }
}
