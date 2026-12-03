// Guests, fusion ports (docs/fusion/PLAN.md, track G-GUESTS): the thoughts
// taken over from Lift Hill Tycoon fire in scripted situations and read in
// both languages; the same thought never comes twice in a game day; a
// dirty park is vandalised more than a clean one; the sight of sick raises
// a queasy guest's nausea; the warnings reach the news; a T-shirt changes
// the shirt and a souvenir is held; costume ids survive the look; the rain
// exposure follows R.exposureOf; a version 1 save gains the dirt counter.
import { buildPark } from './integration.test.mjs';

const NEW_THOUGHTS = ['scaryFun', 'rideView', 'rideShort', 'wantGentle', 'wantThrill', 'wantCoaster', 'nothingNew', 'fewRides',
  'entryFair', 'relief', 'feelBetter', 'fountain', 'wowScenery', 'guardsSafe', 'noExit', 'longWalk', 'tooHot', 'tooCold', 'thunder',
  'stuckOnRide', 'rideDoors'];

/** A sandbox park (buildPark) with its guests sent home: the scripted guests are the only ones. */
function park(H, seed) {
  H.newGame({ seed: seed || 5, sandbox: true });
  H.rides.autoService = false;
  const info = buildPark(H);
  H.park.spawnRate = () => 0;
  return info;
}
/** A guest standing on footpath tile (x, y), strolling, with nothing pressing and no plan due for a while. */
function guestAt(H, x, y, set) {
  const GU = H.guests, g = GU.spawnAt(x, y, H.paths.at(x, y).z);
  g.hun = 0; g.thi = 0; g.bat = 0; g.nau = 0; g.en = 90; g.hap = 70; g.cash = 50000; g.tk = H.state.clock.tick + 100000;
  if (set) Object.assign(g, set);
  return g;
}
/** The same, standing still (watching, as long as the test lasts): his mood updates go on. */
function still(H, x, y, set) {
  const g = guestAt(H, x, y, set);
  g.s = H.guests.ST.WATCH; g.w = H.state.clock.tick + 100000;
  return g;
}
const has = (g, code) => g.th.some((th) => th[0] === code);
/** Run until fn() is true (at most n ticks); returns whether it came true. */
function until(H, n, fn) { for (let i = 0; i < n; i++) { if (fn()) return true; H.sim.step(1); } return fn(); }

export default async function (G, t) {
  const L = G.peepLook;

  // ---- strings: every new thought in both languages
  for (const lang of ['en', 'zh']) {
    G.i18n.setLang(lang);
    for (const c of NEW_THOUGHTS) {
      const s = G.t('guest.th.' + c, { name: 'X' });
      t.ok(s && s !== 'guest.th.' + c && s.indexOf('{') < 0, lang + ': guest.th.' + c + ' = ' + s);
    }
    for (const k of ['guest.news.unfixed', 'guest.news.noToilets', 'guest.adv.noToilets', 'guest.adv.noToilets.tip']) t.ok(G.t(k, { n: 3, name: 'X' }).indexOf('{') < 0, lang + ': ' + k);
  }
  G.i18n.setLang('en');
  const en = NEW_THOUGHTS.map((c) => G.t('guest.th.' + c));
  G.i18n.setLang('zh');
  NEW_THOUGHTS.forEach((c, k) => t.ok(G.t('guest.th.' + c) !== en[k], 'zh differs from en: ' + c));
  G.i18n.setLang('en');

  // ---- the thoughts fire
  {
    const H = t.fresh(), info = park(H), GU = H.guests, ST = GU.ST, R = H.rides, X = info.X, Y = info.Y;
    const car = R.get(info.car), slide = R.get(info.slide), h = R.guestHandler();
    const exit = (g, ride, rt, extra) => { g.s = ST.RIDE; g.tg = ride.id; h.onExit(g.id, ride, Object.assign({ reason: 'done', ratings: rt, connected: false, x: X + 0.5, y: Y + 5.5, z: info.z, dir: 2 }, extra)); };
    // after a ride
    let g = guestAt(H, X, Y + 5, { p0: 1, p1: 8, lp: 100000 });
    g.t = H.state.clock.tick - 1000;
    exit(g, car, { excitement: 8, intensity: 6, nausea: 0 });
    t.eq(g.th[0][0], 'scaryFun', 'a wild ride he loved');
    g = guestAt(H, X, Y + 5, { p0: 1, p1: 8, lp: 100000 });
    g.t = H.state.clock.tick;
    exit(g, car, { excitement: 1, intensity: 0.5, nausea: 0 });
    t.eq(g.th[0][0], 'rideShort', 'a so-so ride that was over at once');
    // a ride with a view: the tallest type there is, built for the purpose
    let tallRide = null;
    H.research.unlock('ride', 'ferris', true);
    for (let y = Y + 16; y < Y + 40 && !tallRide; y++) for (let x = X - 10; x < X + 20 && !tallRide; x++) {
      const r = R.build({ type: 'ferris', x, y, dir: 0 });
      if (r.ok) tallRide = R.get(r.id);
    }
    t.ok(!!tallRide && R.def(tallRide).height >= 24, 'a big wheel built');
    g = guestAt(H, X, Y + 5, { p0: 5, p1: 8, lp: 100000 });
    g.t = H.state.clock.tick - 1000;
    exit(g, tallRide, { excitement: 2, intensity: 1, nausea: 0 });
    t.eq(g.th[0][0], 'rideView', 'a gentle ride high above the park');

    // looking for a ride and finding nothing: what he misses (said at one plan in four, by id and tick)
    const misses = (set, code) => { const q = guestAt(H, X, Y + 5, Object.assign({ hap: 45, tk: 0 }, set)); until(H, 1000, () => has(q, code)); return q; };
    { const q = misses({ p0: 0, p1: -3 }, 'wantGentle'); t.ok(has(q, 'wantGentle'), 'every ride too wild: wantGentle ' + JSON.stringify(q.th) + ' s=' + q.s); }
    t.ok(has(misses({ p0: 40, p1: 45 }, 'wantThrill'), 'wantThrill'), 'every ride too tame: wantThrill');
    t.ok(has(misses({ p0: 1, p1: 8, cash: 0, sp: [0, 0, 0, 0, 0, 0], c0: 0 }, 'wantCoaster'), 'wantCoaster'), 'no roller coaster for a guest who likes them: wantCoaster');
    const rode = []; for (let k = 0; k < 10; k++) rode.push(car.id, slide.id);
    t.ok(has(misses({ p0: 0, p1: 5, rd: rode, nr: 20 }, 'nothingNew'), 'nothingNew'), 'been on everything, again and again: nothingNew');
    R.setStatus({ id: slide.id, status: 'closed' });
    GU.refresh();
    t.ok(has(misses({ p0: 0, p1: -3 }, 'fewRides'), 'fewRides'), 'one ride open: fewRides');
    R.setStatus({ id: slide.id, status: 'open' });

    // a restroom, first aid
    g = guestAt(H, X - 1 + 1, Y + 3);
    g.s = ST.TOILET; g.it = 'restroom'; g.w = 0;
    H.sim.step(1);
    t.eq(g.th[0] && g.th[0][0], 'relief', 'out of the restroom');
    g = guestAt(H, X, Y + 3);
    g.s = ST.AID; g.it = 'firstaid'; g.w = 0;
    H.sim.step(1);
    t.eq(g.th[0] && g.th[0][0], 'feelBetter', 'out of first aid');

    // weather and the park around him (one mood update in eight says something)
    const wx = H.weather.get;
    const remarks = (w, code) => { H.weather.get = () => Object.assign({ kind: 'fair', rain: 0, temp: 18, cloud: 0.2 }, w); const q = still(H, X, Y + 6); q.inv.umb = 0; until(H, 64 * 9, () => has(q, code)); H.weather.get = wx; return has(q, code) || JSON.stringify(q.th) + ' s=' + q.s + ' in=' + q.in + ' xy=' + q.x + ',' + q.y; };
    t.eq(remarks({ kind: 'storm', rain: 0.6, temp: 14 }, 'thunder'), true, 'a thunderstorm');
    t.eq(remarks({ kind: 'sunny', temp: 34 }, 'tooHot'), true, 'a hot day');
    t.eq(remarks({ kind: 'cloudy', temp: 3 }, 'tooCold'), true, 'a cold day');
    // a fountain beside the street (one that stands on its own: no other scenery thought in the way)
    let spot = null;
    for (let y = Y + 9; y <= Y + 11 && !spot; y++) for (const dx of [1, 2, -2]) if (!spot && H.scenery.place({ id: 'fountain.pool', x: X + dx, y }).ok) spot = { x: X, y };
    t.ok(!!spot, 'a fountain placed beside the street');
    g = still(H, spot.x, spot.y);
    H.weather.get = () => ({ kind: 'fair', rain: 0, temp: 18, cloud: 0.2 });
    t.ok(until(H, 64 * 9, () => has(g, 'fountain')), 'a fountain nearby: ' + JSON.stringify(g.th));
    H.weather.get = wx;
    // security
    const hire = H.staff.hire({ type: 'security', x: X, y: Y + 10, z: info.z });
    t.ok(hire.ok, 'a guard hired: ' + hire.err);
    H.weather.get = () => ({ kind: 'fair', rain: 0, temp: 18, cloud: 0.2 });
    g = still(H, X, Y + 10);
    t.ok(until(H, 64 * 9, () => has(g, 'guardsSafe') || has(g, 'fountain')), 'thoughts near the guard: ' + JSON.stringify(g.th));
    H.weather.get = wx;

    // tired, with the only bench smashed: his feet hurt
    H.paths.breakItem(X, Y + 6, info.z);
    g = guestAt(H, X, Y + 9, { en: 16, rs: 0 });
    g.tk = H.state.clock.tick;
    until(H, 200, () => has(g, 'longWalk'));
    t.ok(has(g, 'longWalk'), 'no bench for weary legs: ' + JSON.stringify(g.th));

    // the entrance fee: fair, not a bargain (half its worth or less) and not too dear
    {
      const H2 = t.fresh();
      H2.newGame({ seed: 9, sandbox: true });
      buildPark(H2);
      const value = H2.park.entranceValue() * 1.05;
      H2.park.setEntryFee({ fee: Math.round(value * 0.65 / 10) * 10 });
      let fair = 0, entered = 0;
      for (let k = 0; k < 1500; k++) {
        H2.sim.step(1);
        for (const q of H2.guests.list()) if (q.in && !q.fairSeen) { q.fairSeen = 1; entered++; if (has(q, 'entryFair')) fair++; }
      }
      // (pt 75..135: the fee is fair for guests with pt 59..115, a bargain or too dear for the rest)
      t.ok(entered > 5 && fair > 0, 'some guests find the fee fair: ' + fair + ' of ' + entered);
    }

    // a breakdown that holds the riders: restraints (stuck) and doors (contract "Breakdown kinds")
    R.BREAKDOWNS.doorsShut = R.BREAKDOWNS.doorsShut || { id: 'doorsShut', fix: 300, hold: true };
    R.BREAKDOWNS.doorsOpen = R.BREAKDOWNS.doorsOpen || { id: 'doorsOpen', fix: 300, hold: false };
    for (const [kind, code] of [['restraint', 'stuckOnRide'], ['doorsShut', 'rideDoors']]) {
      const q = guestAt(H, X, Y + 5);
      q.s = ST.RIDE; q.tg = car.id;
      car.broken = { kind, since: H.state.clock.tick, mech: 0, fixAt: 0, hold: true };
      until(H, 70, () => has(q, code));
      t.ok(has(q, code), kind + ' holds him on board: ' + code + ' ' + JSON.stringify(q.th));
      car.broken = null; q.s = ST.WALK; q.tg = 0;
    }
    g = guestAt(H, X, Y + 5);
    g.s = ST.RIDE; g.tg = car.id;
    car.broken = { kind: 'doorsOpen', since: H.state.clock.tick, mech: 0, fixAt: 0, hold: false };
    h.onExit(g.id, car, { reason: 'breakdown', connected: false, x: X + 0.5, y: Y + 5.5, z: info.z, dir: 2 });
    car.broken = null;
    t.eq(g.th[0][0], 'rideDoors', 'let off by doors that would not shut');

    // a leaving guest on a footpath that leads nowhere, far from any other: the way out is lost
    {
      const P = H.paths, M = H.map;
      let spot = null;
      for (let y = Y + 30; y < M.H - 2 && !spot; y++) for (let x = 2; x < M.W - 4 && !spot; x++) {
        if (!M.isOwned(x, y) || !M.isOwned(x + 3, y)) continue;
        let ok = true;
        for (let k = 0; k < 4 && ok; k++) ok = P.place({ x: x + k, y, style: 'tarmac' }, { test: true }).ok;
        if (ok) spot = { x, y };
      }
      t.ok(!!spot, 'room for a lost stretch of path');
      if (spot) {
        for (let k = 0; k < 4; k++) P.place({ x: spot.x + k, y: spot.y, style: 'tarmac' });
        // (more than OUT_REACH tiles of grass from any path that leads out: he walks it up and down)
        const q = guestAt(H, spot.x + 1, spot.y);
        q.s = ST.LEAVE; q.tg = 0; q.inv.map = 0;
        until(H, 1200, () => has(q, 'noExit') || !q.in || q.s !== ST.LEAVE);
        t.ok(has(q, 'noExit'), 'a guest with no way out says so: ' + JSON.stringify(q.th) + ' s=' + q.s);
      }
    }

    // wonderful scenery: whatever fits round a tile of the street, until the spot is gorgeous
    {
      const sx = X, sy = Y + 10, SC = H.scenery;
      for (const id of ['fountain.tiered', 'statue.bronze', 'fountain.ring', 'bed.tulip', 'tree.oak', 'shrub.box']) {
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (SC.scoreAt(sx, sy, 2) < 100) SC.place({ id, x: sx + dx, y: sy + dy });
      }
      const q = still(H, sx, sy);
      H.weather.get = () => ({ kind: 'fair', rain: 0, temp: 18, cloud: 0.2 });
      until(H, 64 * 9, () => has(q, 'wowScenery'));
      H.weather.get = wx;
      t.ok(has(q, 'wowScenery'), 'a gorgeous spot (score ' + SC.scoreAt(sx, sy, 2) + '): ' + JSON.stringify(q.th));
    }
    t.eq(H.errors.count, 0, 'no errors: ' + H.errors.list.join(' | '));
  }

  // ---- the same thought not twice in a game day
  {
    const H = t.fresh(), info = park(H), GU = H.guests, DAY = H.C.TICKS_PER_DAY;
    const g = guestAt(H, info.X, info.Y + 5);
    GU.say(g, 'tooHot'); GU.say(g, 'tooCold'); GU.say(g, 'tooHot');
    t.deepEq(g.th.map((th) => th[0]), ['tooCold', 'tooHot'], 'tooHot again at once: nothing new');
    for (let i = 0; i < DAY; i++) H.sim.step(1);
    GU.say(g, 'tooHot');
    t.eq(g.th[0][0], 'tooHot', 'a day later he may think it again');
    t.eq(GU.THOUGHTS, 8, 'eight thoughts kept');
    // a whole park for two months: no guest holds two thoughts of one kind less than a day apart
    const H2 = t.fresh();
    H2.newGame({ seed: 7, sandbox: true });
    buildPark(H2);
    let bad = null, most = 0;
    for (let i = 0; i < 4500 && !bad; i++) {
      H2.sim.step(1);
      if (i % 10) continue;
      for (const q of H2.guests.list()) {
        most = Math.max(most, q.th.length);
        for (let a = 0; a < q.th.length && !bad; a++) for (let b = a + 1; b < q.th.length; b++) {
          if (q.th[a][0] === q.th[b][0] && Math.abs(q.th[a][2] - q.th[b][2]) < DAY) { bad = { id: q.id, th: q.th }; break; }
        }
      }
    }
    t.ok(!bad, 'cooldown holds: ' + JSON.stringify(bad));
    t.ok(most > 6 && most <= 8, 'guests fill up to eight thoughts: ' + most);
  }

  // ---- vomit sight
  {
    const H = t.fresh(), info = park(H), GU = H.guests, ST = GU.ST, X = info.X, Y = info.Y;
    H.paths.addLitter(X, Y + 8, info.z, 'vomit');
    const queasy = guestAt(H, X, Y + 7, { nau: 45, dir: 2 }), calm = guestAt(H, X, Y + 7, { nau: 10, dir: 2 }), far = guestAt(H, X, Y + 2, { nau: 45, dir: 2 });
    for (const q of [queasy, calm, far]) { q.s = ST.WALK; q.w = 0; }
    H.sim.step(1);
    t.ok(queasy.nau > 45 && queasy.nau <= 51, 'the sight of sick ahead turns a queasy stomach: ' + queasy.nau);
    t.ok(calm.nau > 10 && calm.nau <= 27, 'and a calm one a little: ' + calm.nau);
    t.ok(far.nau <= 45, 'nothing to see, nothing felt: ' + far.nau);
  }

  // ---- a dirty park is vandalised more than a clean one
  {
    const run = (dirty) => {
      const H = t.fresh();
      H.newGame({ seed: 11, sandbox: true, scenario: { guests: { happiness: 34 } } });
      const info = buildPark(H), P = H.paths, X = info.X, Y = info.Y;
      // furniture on every tile of the main street and the side street
      for (let y = Y + 1; y <= Y + 11; y++) if (!P.at(X, y).item) P.placeItem({ x: X, y, item: y & 1 ? 'lamp' : 'bin' });
      for (let x = X + 1; x <= X + 8; x++) if (!P.at(x, Y + 5).item) P.placeItem({ x, y: Y + 5, item: x & 1 ? 'lamp' : 'bench' });
      const tiles = [];
      for (let y = Y + 1; y <= Y + 11; y++) tiles.push([X, y]);
      for (let x = X + 1; x <= X + 8; x++) tiles.push([x, Y + 5]);
      let seen = 0, n = 0;
      for (let i = 0; i < 6000; i++) {
        if (dirty && i % 50 === 0) for (const [x, y] of tiles) if (!(P.at(x, y).lit > 1)) P.addLitter(x, y, P.at(x, y).z, i % 100 ? 'litter' : 'vomit');
        if (!dirty && i % 50 === 0) for (const [x, y] of tiles) { const el = P.at(x, y); el.lit = 0; el.vom = 0; }
        // what is smashed is mended at once (the park stays as furnished as it was)
        if (i % 25 === 0) for (const [x, y] of tiles) { const el = P.at(x, y); if (el.broken) delete el.broken; }
        H.sim.step(1);
        if (i % 100 === 0) for (const q of H.guests.list()) { n++; if (q.dt >= 16) seen++; }
      }
      return { v: H.guests.totals().vandalism, seen: seen / Math.max(1, n) };
    };
    const clean = run(false), dirty = run(true);
    console.log('      vandalism: clean ' + clean.v + ', dirty ' + dirty.v + '; guests with dt >= 16: ' + dirty.seen.toFixed(2));
    t.ok(dirty.v >= 2 * Math.max(1, clean.v), 'a dirty park is vandalised at least twice as much: ' + dirty.v + ' against ' + clean.v);
    t.ok(dirty.seen > 0.2 && clean.seen === 0, 'guests in the dirty park have seen a lot of dirt: ' + dirty.seen.toFixed(2) + ' / ' + clean.seen);
  }

  // ---- warnings: a ride nobody mends, a park without a restroom
  {
    const H = t.fresh(), info = park(H), GU = H.guests, R = H.rides, X = info.X, Y = info.Y;
    const car = R.get(info.car);
    for (let k = 0; k < 40; k++) guestAt(H, X, Y + 1 + (k % 11));
    R.breakDown(car, 'safety');
    for (let i = 0; i < 7 * H.C.TICKS_PER_DAY; i++) H.sim.step(1);
    const keys = () => H.news.items().map((m) => m.key);
    t.ok(car.broken && keys().includes('guest.news.unfixed'), 'a ride broken for days with no mechanic: in the news');
    t.ok(GU.toiletsOpen() >= 1, 'the street has a restroom');
    R.setStatus({ id: info.shops[2], status: 'closed' });
    for (const g of GU.list()) g.bat = 95;
    for (let i = 0; i < 2 * H.C.TICKS_PER_DAY; i++) H.sim.step(1);
    t.eq(GU.toiletsOpen(), 0, 'no restroom open');
    t.ok(keys().includes('guest.news.noToilets'), 'guests who need a restroom and none open: in the news');
    const n = keys().filter((k) => k === 'guest.news.noToilets').length;
    for (let i = 0; i < 5 * H.C.TICKS_PER_DAY; i++) H.sim.step(1);
    t.eq(keys().filter((k) => k === 'guest.news.noToilets').length, n, 'not again within the month');
  }

  // ---- worn and held things (contract "Shop carry items")
  {
    const H = t.fresh(), info = park(H), GU = H.guests, ST = GU.ST, R = H.rides, S = H.shops, L2 = H.peepLook, X = info.X, Y = info.Y;
    S.defineItem({ id: 'testTee', kind: 'souvenir', stockCost: 100, defaultPrice: 500, effects: { happiness: 4 }, carry: 'tshirt' });
    S.defineItem({ id: 'testKeepsake', kind: 'souvenir', stockCost: 100, defaultPrice: 300, effects: { happiness: 4 }, carry: 'souvenir' });
    const kiosk = R.get(info.shops[3]);
    R.typeOf(kiosk).items.push('testTee', 'testKeepsake');
    kiosk.colors[0] = '#3f7fe0';
    const want = L2.shirtNear('#3f7fe0');
    t.eq(L2.SHIRT_HEX[want], '#3f7fe0', 'a palette colour maps onto itself');
    t.eq(L2.shirtNear('#3a7ae4'), want, 'and a near one onto it');
    const buy = (item) => {
      const g = guestAt(H, X, Y + 2);
      g.look = L2.withShirt(g.look, (want + 3) % L2.SHIRTS);
      g.s = ST.GOSHOP; g.tg = kiosk.id; g.it = item; g.w = 0;
      until(H, 200, () => g.s === ST.BUY);
      return g;
    };
    let g = buy('testTee');
    t.eq(g.s, ST.BUY, 'bought the T-shirt');
    t.eq(g.look & 15, want, 'and wears it in the stall\'s colour');
    t.eq(g.inv.tshirt, 1);
    g = buy('testKeepsake');
    t.eq(g.inv.souvenir, 1, 'a souvenir in the inventory');
    t.eq(L2.itemOf(g.look), L2.ITEM.SOUVENIR, 'and in his hand');
    // (the look is refreshed when he buys or finishes something: a plush toy counts as a souvenir)
    g = still(H, X, Y + 4);
    g.inv.plush = 1; g.inv.f = 'soda'; g.inv.ft = 1;
    for (let i = 0; i < 70; i++) H.sim.step(1);
    t.eq(L2.itemOf(g.look), L2.ITEM.SOUVENIR, 'a plush toy is held as a souvenir: ' + L2.itemOf(g.look));
  }

  // ---- costumes and poses (contracts "Costumes", "Guest poses and items")
  for (let c = 0; c < L.COSTUMES; c++) {
    const look = L.withShirt(L.staff(L.STAFF.ENTERTAINER, 5), c), back = JSON.parse(JSON.stringify({ look })).look;
    t.eq(L.costumeOf(back), c, 'costume ' + c + ' survives the look');
    t.eq(L.pack(L.unpack(look)), look, 'pack / unpack round trip of costume ' + c);
  }
  t.eq(L.costumeOf(L.staff(L.STAFF.HANDYMAN, 3)), -1, 'only an entertainer wears a costume');
  t.deepEq([L.POSE.EAT, L.POSE.DRINK, L.POSE.WAVE, L.POSE.JUMP, L.POSE.JUGGLE, L.ITEM.SOUVENIR], [10, 11, 12, 13, 14, 6], 'contract values');
  t.deepEq(L.FRAMES.slice(10), [2, 2, 2, 2, 2]);

  // ---- rain exposure (contract "Shelter and rain exposure")
  {
    const H = t.fresh(), info = park(H), GU = H.guests, R = H.rides, car = R.get(info.car);
    const own = R.def(car).exposure === undefined ? 1 : R.def(car).exposure;
    t.eq(GU.exposureOf(car), own, 'without R.exposureOf: the type\'s exposure');
    R.exposureOf = (r) => (r === car ? 0.25 : 1);
    t.eq(GU.exposureOf(car), 0.25, 'with it: the sheltered share counts');
    R.exposureOf = () => NaN;
    t.eq(GU.exposureOf(car), own, 'a bad value: back to the type');
    delete R.exposureOf;
  }

  // ---- a save from before the dirt counter (guests module version 1)
  {
    const H = t.fresh();
    H.newGame({ seed: 7, sandbox: true });
    buildPark(H);
    for (let i = 0; i < 600; i++) H.sim.step(1);
    const s = JSON.parse(JSON.stringify(H.state));
    t.ok(s.guests.list.length > 0 && s.mv && s.mv.guests === 3, 'guests module at version 3 (2: dirt, 3: the survey kept)');
    delete s.mv.guests;
    for (const g of s.guests.list) delete g.dt;
    H.loadState(s);
    t.ok(H.guests.list().every((g) => g.dt === 0), 'every guest of the old save gets dt = 0');
    for (let i = 0; i < 300; i++) H.sim.step(1);
    t.eq(H.errors.count, 0, 'and plays on: ' + H.errors.list.join(' | '));
  }
}
