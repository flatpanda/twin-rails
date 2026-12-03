// What the guests make of a park, measured on whole parks over months: the probes of the
// completeness critic (gaps 1, 5, 6 and 21 of its list) as tests.
//   1  rides far from the gate are found (the critic's p4 and its 54-ride park)
//   5  rides that are hard on the stomach leave a trickle of sick guests and first-aid visits
//   6  guards keep the furniture whole, entertainers lift the mood
//   17 signs: a queue-time board and a signpost
//   21 rain: a ticket priced in sunshine is not dear, and a roof is worth walking to
// The parks are in test/guests-parks.mjs. `LIFE_VERBOSE=1 node test/run.mjs guests-life` prints the figures.
import { hubAndFar, bigPark, onMainStreet } from './guests-parks.mjs';

const MONTH = 30 * 75, VERBOSE = !!process.env.LIFE_VERBOSE;
const note = (s) => { if (VERBOSE) console.log('      ' + s); };

export default async function (G, t) {
  const cust = (H, r) => H.rides.stats(r).customers;
  const meanHap = (H) => { const gs = H.guests.list().filter((g) => g.in); return gs.reduce((s, g) => s + g.hap, 0) / Math.max(1, gs.length); };

  // ---- gap 1: the park's two best rides beside the hub, and forty tiles up the street
  {
    const sum = { hub: [0, 0], far: [0, 0], wc: [0, 0] };
    let sick = null;
    for (const seed of [9, 10]) {
      for (const which of ['hub', 'far', 'wc']) {
        const H = t.fresh(), p = hubAndFar(H, which === 'hub' ? 18 : 40, { seed, firstAid: true });
        t.deepEq(p.log, [], 'the park is built as planned');
        if (which === 'wc') p.builder.shop('restroom', -1, 46);          // the critic's park has its only restroom at the gate
        let hap = 0, feel = 0;
        const aid = H.rides.list().find((r) => r.type === 'firstAid'), months = [];
        for (let m = 0; m < 8; m++) {
          const before = { sick: H.guests.totals().sick || 0, aid: cust(H, aid) };
          for (let k = 0; k < 10; k++) { H.debug.ff(MONTH / 10); hap += meanHap(H) / 80; const a = H.guests.stats(); feel = Math.max(feel, a.n ? a.sick / a.n : 0); }
          months.push({ sick: (H.guests.totals().sick || 0) - before.sick, aid: cust(H, aid) - before.aid });
        }
        t.eq(H.errors.count, 0, 'no errors: ' + H.errors.list.join(' | '));
        sum[which][0] += cust(H, p.pendulum); sum[which][1] += cust(H, p.drop);
        if (which === 'hub' && seed === 9) sick = { months, feel, hap, rides: H.guests.totals().rides, guests: H.state.park.guests, H, p };
      }
    }
    const ratio = (a, k) => sum[a][k] / sum.hub[k], both = (a) => (sum[a][0] + sum[a][1]) / (sum.hub[0] + sum.hub[1]);
    note('far rides against the same rides in the hub: pendulum ' + ratio('far', 0).toFixed(2) + ', drop ' + ratio('far', 1).toFixed(2) + '; with a restroom at the far end ' + ratio('wc', 0).toFixed(2) + ', ' + ratio('wc', 1).toFixed(2) + '  ' + JSON.stringify(sum));
    // (at 418a90b: 1 and 2 customers against 147 and 121)
    t.ok(both('far') >= 0.42 && ratio('far', 0) >= 0.36 && ratio('far', 1) >= 0.36, 'forty tiles from the hub the two rides keep close to half their custom: ' + ratio('far', 0).toFixed(2) + ', ' + ratio('far', 1).toFixed(2));
    t.ok(both('wc') >= 0.5 && ratio('wc', 0) >= 0.45 && ratio('wc', 1) >= 0.45, 'and more than half where the far end has a restroom of its own: ' + ratio('wc', 0).toFixed(2) + ', ' + ratio('wc', 1).toFixed(2));
    t.ok(both('far') <= 1 && both('wc') <= 1.05, 'the hub is still the better place');

    // ---- gap 5: three rides that are hard on the stomach (pendulum 5.8, ship 4.6, drop 4.2), 250 guests
    const vomit = sick.months.reduce((s, m) => s + m.sick, 0), aided = sick.months.reduce((s, m) => s + m.aid, 0);
    note('sick on the path / first aid by the month: ' + sick.months.map((m) => m.sick + '/' + m.aid).join(' ') + ', of ' + sick.rides + ' rides; at most ' + (sick.feel * 100).toFixed(1) + ' % feel sick at once');
    t.ok(vomit >= 4 && vomit <= 0.03 * sick.rides, 'now and then a guest is sick on the path: ' + vomit + ' times in ' + sick.rides + ' rides');
    t.ok(aided >= 15 && aided <= 0.08 * sick.rides, 'the first aid room has customers, not a crowd: ' + aided);
    t.ok(sick.months.slice(2).filter((m) => m.aid > 0).length >= 5, 'in nearly every month: ' + sick.months.map((m) => m.aid));
    t.ok(sick.feel <= 0.08, 'never more than a few of the guests feel sick at once: ' + sick.feel.toFixed(3));

    // ---- gap 6: the same park with two entertainers
    const E = t.fresh();
    hubAndFar(E, 18, { seed: 9, firstAid: true, staff: ['handyman', 'handyman', 'handyman', 'mechanic', 'mechanic', 'entertainer', 'entertainer'] });
    let hapE = 0;
    for (let k = 0; k < 80; k++) { E.debug.ff(MONTH / 10); hapE += meanHap(E) / 80; }
    note('mean happiness ' + sick.hap.toFixed(1) + ', with two entertainers ' + hapE.toFixed(1));
    t.ok(hapE >= sick.hap + 3, 'two entertainers lift the mood of the park: ' + hapE.toFixed(1) + ' against ' + sick.hap.toFixed(1));
  }

  // ---- gap 6: nobody sweeps, the guests turn sour: with and without guards
  {
    const run = (staff) => {
      const H = t.fresh();
      hubAndFar(H, 18, { seed: 9, staff });
      H.debug.ff(MONTH * 6);
      const tot = H.guests.totals(), it = H.paths.itemStats();
      return { vandalism: tot.vandalism, deterred: tot.deterred || 0, broken: it.broken, total: it.total, rating: Math.round(H.park.rating()) };
    };
    const none = run(['mechanic', 'mechanic']), two = run(['mechanic', 'mechanic', 'security', 'security']);
    note('no handymen, six months: ' + JSON.stringify(none) + '; with two guards ' + JSON.stringify(two));
    t.ok(none.vandalism >= 5 && none.broken >= 5 && none.deterred === 0, 'without guards a quarter of the furniture is smashed: ' + none.broken + ' of ' + none.total);
    t.ok(two.vandalism <= none.vandalism / 3 && two.deterred >= 5, 'two guards stop nearly all of it: ' + two.vandalism + ' smashed, ' + two.deterred + ' stopped');
    t.ok(two.rating >= none.rating + 40, 'and the rating shows it: ' + two.rating + ' against ' + none.rating);
  }

  // ---- gap 21: rain. Tickets at four fifths of the fair price, which nobody finds dear in sunshine
  {
    const H = t.fresh(), p = hubAndFar(H, 40, { seed: 9 }), R = H.rides, GU = H.guests;
    const haunted = p.builder.ride('haunted', -1, 31, { gap: 5 });          // under a roof, out of sight of the hub
    t.ok(haunted && R.type('haunted').exposure === 0, 'a ride under a roof at the far end');
    const open = p.hub.concat([p.pendulum, p.drop]).filter((r) => { const ex = R.type(r.type).exposure; return ex === undefined || ex >= 0.9; });
    t.ok(open.length >= 5, 'most rides stand in the open: ' + open.length);
    for (const r of open) t.ok(R.setPrice({ id: r.id, price: Math.round(R.fairPrice(r) * 0.8 / 10) * 10 }).ok);
    const thinking = (code, since) => GU.list().filter((g) => g.in && g.th.some((th) => th[0] === code && th[2] >= since)).length;
    H.debug.ff(MONTH * 2);
    const fortnight = () => {
      const since = H.clock.tick(), roof = cust(H, haunted);
      H.debug.ff(MONTH / 2);
      // guests for whom a ticket is above what the ride is worth to them in the weather of the moment
      const hard = GU.list().filter((g) => g.in && open.some((r) => r.price > R.rideValue(r) * g.pt / 100 * (0.8 + g.hap / 250))).length;
      return { dear: thinking('dear', since), shelter: thinking('shelter', since), value: open.reduce((a, r) => a + R.rideValue(r), 0), hard, guests: H.state.park.guests,
        quality: H.park.input('rideQuality'), prices: H.park.input('ridePrices'), roof: cust(H, haunted) - roof };
    };
    const sun = fortnight();
    H.weather.setFixed('storm');
    const wet = fortnight(), fall = wet.value / sun.value;
    note('a storm: rides open to the sky are worth ' + fall.toFixed(2) + ' of their fine-day value, ' + wet.hard + ' of ' + wet.guests + ' guests would find a ticket dear by that (' + sun.hard + ' before); guests who do: ' + sun.dear + ' -> ' + wet.dear + '; heading for the roof ' + wet.shelter + ', riders under it ' + sun.roof + ' -> ' + wet.roof + ' a fortnight');
    t.ok(fall <= 0.85 && wet.hard >= sun.hard + 15, 'a storm takes a good part of what an open ride is worth: ' + fall.toFixed(2) + ', dear by that for ' + wet.hard + ' guests');
    t.ok(sun.dear <= 3 && wet.dear <= sun.dear + 3, 'a ticket priced in sunshine is not too dear when it rains: ' + sun.dear + ' guests, then ' + wet.dear);
    t.ok(Math.abs(wet.prices - sun.prices) <= 0.03 && Math.abs(wet.quality - sun.quality) <= 0.05, 'nor is the gate ticket: the park is judged by its rides on a fine day');
    t.ok(sun.shelter === 0 && wet.shelter >= 3, 'guests without an umbrella make for the roof they cannot see: ' + wet.shelter);
    t.ok(wet.roof >= 5, 'and ride under it: ' + wet.roof);
  }

  // ---- gap 17: a queue-time board. A spinner (16 seats) 49 tiles up the street, out of sight of the gate,
  // behind a queue line of 152 places kept filled with stand-ins; forty bored guests at the gate who know of it
  {
    const FREE = { free: true, unlocked: true };
    const run = (board, loads, near) => {
      const H = t.fresh(), P = H.paths, R = H.rides, GU = H.guests;
      H.scenarios.startSandbox({ style: 'plains', size: 96, seed: 5, noMoney: false, allUnlocked: true });
      const e = P.entrances()[0];
      H.map.setOwnershipRect(2, 2, H.map.W - 3, e.y - 1, 1);
      H.terrain.clear({ x0: 2, y0: 2, x1: H.map.W - 3, y1: e.y - 1 }, { free: true });
      const b = new H.scenarios.Builder(e, FREE);
      b.flat(-42, 1, 42, 60); b.street(0, 1, 0, 56);
      const ride = b.ride('spinner', 1, 52, { gap: 38 }), np = R.navPoint(ride), cap = R.capacity(ride);
      t.deepEq(b.log, [], 'the park is built');
      H.park.setOpen(false); H.state.park.open = true;        // nobody else comes
      H.weather.setFixed('fair');
      t.eq(P.placeItem({ x: np.x, y: np.y - 3, item: 'board' }, FREE).err, 'path.err.boardQueue', 'a board stands only where a queue line begins');
      if (board) t.ok(P.placeItem({ x: np.x, y: np.y, item: 'board' }, FREE).ok, 'the board at the end of the queue line');
      let fake = 900000;
      const fill = () => { while (R.queueLength(ride) < loads * cap && R.join(ride, fake++).ok); };
      fill();
      const gs = [];
      for (let i = 0; i < 40; i++) {
        const g = near ? GU.spawnAt(np.x, np.y - 2 - (i % 3)) : GU.spawnAt(e.x, e.y - 3 - (i % 4));
        Object.assign(g, { hap: 60, p0: 0, p1: 10, tol: 3, hun: 0, thi: 0, bat: 0, en: 100, stay: 1e9, cash: 9000, lf: -2000, kn: [ride.id] });
        if (near) { g.s = GU.ST.GORIDE; g.tg = ride.id; } else g.tk = 0;
        gs.push(g);
      }
      const went = new Set(), joined = new Set();
      for (let k = 0; k < (near ? 240 : 90); k++) {
        H.sim.step(1); fill();
        for (const g of gs) { if (g.s === GU.ST.GORIDE && g.tg === ride.id) went.add(g.id); if (g.s === GU.ST.QUEUE || g.s === GU.ST.JOIN) joined.add(g.id); }
      }
      t.eq(H.errors.count, 0, 'no errors: ' + H.errors.list.join(' | '));
      const shown = P.boardAt(np.x, np.y);
      return { went: went.size, joined: joined.size, tooLong: gs.filter((g) => g.th.some((th) => th[0] === 'queueLong')).length, shown, line: R.queueLength(ride), cap, ride, H, np };
    };
    // from the gate, the line at six and a half loads (a guest of this mood takes four, six with the wait posted)
    const blind = run(false, 6.5, false), posted = run(true, 6.5, false);
    note('a line of 6.5 loads out of sight: ' + blind.went + ' of 40 guests set out for it, ' + posted.went + ' where a board posts the wait (' + JSON.stringify(posted.shown) + ')');
    t.ok(blind.went >= 8, 'without a board guests set out for a ride they cannot see, whatever its line: ' + blind.went + ' of 40');
    t.eq(posted.went, 0, 'with the wait posted nobody walks up to a line beyond his patience');
    t.eq(blind.shown, null, 'no board, nothing shown');
    t.ok(posted.shown.length === 1 && posted.shown[0].id === posted.ride.id && posted.shown[0].line === posted.line && posted.shown[0].room === 152, 'the board shows the line of its ride: ' + JSON.stringify(posted.shown));
    t.near(posted.shown[0].wait, posted.line * posted.H.rides.HOUR / posted.H.rides.capacityPerHour(posted.ride), 1, 'and the wait by what the ride carries an hour');
    // at the end of the line, five loads waiting
    const plain = run(false, 5, true), seen = run(true, 5, true);
    note('at the end of a line of five loads: ' + plain.joined + ' of 40 join, ' + plain.tooLong + ' find it too long; with a board ' + seen.joined + ' and ' + seen.tooLong);
    t.ok(plain.joined === 0 && plain.tooLong >= 30, 'five loads are too long a line for them: ' + plain.tooLong + ' say so');
    t.ok(seen.joined >= 20 && seen.joined + seen.tooLong === 40, 'seeing the wait they join until the line is at six loads: ' + seen.joined + ' join, ' + seen.tooLong + ' turn away');
    // a smashed board shows nothing and counts for nothing
    t.ok(seen.H.paths.breakItem(seen.np.x, seen.np.y) && seen.H.paths.boardAt(seen.np.x, seen.np.y) === null, 'a smashed board shows nothing');
    seen.H.guests.refresh();
    const late = seen.H.guests.spawnAt(seen.np.x, seen.np.y - 2);
    Object.assign(late, { hap: 60, p0: 0, p1: 10, tol: 3, stay: 1e9, cash: 9000, s: seen.H.guests.ST.GORIDE, tg: seen.ride.id });
    for (let k = 0; k < 200; k++) { seen.H.sim.step(1); while (seen.H.rides.queueLength(seen.ride) < 5 * seen.cap && seen.H.rides.join(seen.ride, 990000 + k * 50 + seen.H.rides.queueLength(seen.ride)).ok); }
    t.ok(late.th.some((th) => th[0] === 'queueLong') && late.s !== seen.H.guests.ST.QUEUE, 'and the next guest turns away again');
  }

  // ---- gap 17: a signpost. The haunted house at the far end, out of sight of the hub, as in the rain test
  {
    const run = (sign) => {
      const H = t.fresh(), p = hubAndFar(H, 40, { seed: 9 }), GU = H.guests, P = H.paths;
      const haunted = p.builder.ride('haunted', -1, 31, { gap: 5 }), at = { x: p.gate.x, y: p.gate.y - 1 };
      let listed = [];
      if (sign) {
        t.ok(P.placeItem({ x: at.x, y: at.y, item: 'sign' }, { free: true }).ok, 'a signpost behind the gate');
        listed = GU.signRides(at.x, at.y);
      }
      let thinking = 0;
      for (let k = 0; k < 40; k++) { H.debug.ff(MONTH / 10); thinking = Math.max(thinking, GU.list().filter((g) => g.th.some((th) => th[0] === 'signed')).length); }
      t.eq(H.errors.count, 0, 'no errors: ' + H.errors.list.join(' | '));
      return { H, p, haunted, listed, at, thinking, cust: cust(H, haunted), far: cust(H, p.pendulum) + cust(H, p.drop), know: GU.list().filter((g) => g.in && g.kn.indexOf(haunted.id) >= 0).length, guests: H.state.park.guests };
    };
    const none = run(false), sign = run(true), R = sign.H.rides;
    note('signpost at the gate lists ' + sign.listed.map((id) => R.get(id).type) + '; the haunted house at the far end: ' + none.cust + ' riders in four months, ' + sign.cust + ' with the signpost; guests who know of it ' + none.know + ' of ' + none.guests + ', ' + sign.know + ' of ' + sign.guests);
    t.ok(sign.listed.length >= 1 && sign.listed.length <= 4 && sign.listed.indexOf(sign.haunted.id) >= 0, 'it lists the rides out of sight, the haunted house among them: ' + sign.listed.map((id) => R.get(id).type));
    t.ok(sign.listed.every((id) => { const r = R.get(id), dx = r.x + r.w / 2 - sign.at.x - 0.5, dy = r.y + r.h / 2 - sign.at.y - 0.5; return dx * dx + dy * dy > 16 * 16; }), 'none of them within plain sight');
    t.ok(sign.thinking >= 2, 'guests read it: ' + sign.thinking + ' at a time think of the way it shows');
    t.ok(sign.know >= none.know && sign.cust >= 0.8 * none.cust, 'more of them know of the ride (in a park of nine rides most have heard of it at the gate): ' + sign.know + ' against ' + none.know);
    // twenty guests who have heard of nothing walk past it
    {
      const H = sign.H, GU = H.guests, fresh = [];
      for (let i = 0; i < 20; i++) { const g = GU.spawnAt(sign.at.x, sign.at.y + 1); Object.assign(g, { kn: [], p0: 0, p1: 10, tol: 3, stay: 1e9, hun: 0, thi: 0, bat: 0 }); g.tk = H.clock.tick() + 400; fresh.push(g); }
      for (const g of fresh) H.walk.go(g, 0);                  // north, onto the signpost's tile
      for (let k = 0; k < 60; k++) H.sim.step(1);
      const read = fresh.filter((g) => g.sg !== undefined);
      t.ok(read.length >= 15, 'most of them come past the signpost: ' + read.length);
      t.ok(read.every((g) => sign.listed.every((id) => g.kn.indexOf(id) >= 0)), 'and know every ride on it afterwards');
      t.ok(read.every((g) => g.th.some((th) => th[0] === 'signed' && sign.listed.indexOf(th[1]) >= 0)), 'with a thought for the way it shows');
      t.ok(fresh.filter((g) => g.sg === undefined).every((g) => g.kn.length === 0), 'who did not pass it knows nothing');
    }
    // a guest who has lost his way finds his bearings at a signpost
    const g = sign.H.guests.spawnAt(sign.at.x, sign.at.y + 1);
    g.lo = 9; g.stay = 1e9;
    sign.H.guests.sendHome(g, 'home');
    t.eq(sign.H.guests.activityId(g) === 'leave' && g.lo, 9);
    sign.H.walk.placeOnPath(g, sign.at.x, sign.at.y - 1);
    for (let k = 0; k < 80 && g.lo > 0; k++) sign.H.sim.step(1);
    t.ok(g.lo === 0 && g.sg > 0, 'a lost guest who passes a signpost is lost no more');
    for (const lang of ['en', 'zh']) { sign.H.i18n.setLang(lang); for (const k of ['guest.th.signed', 'path.item.sign', 'path.item.board', 'path.err.boardQueue']) t.ok(sign.H.t(k) !== k, lang + ': ' + k); }
    sign.H.i18n.setLang('en');
  }

  // ---- gap 1: fourteen flat rides on the main street, coasters on four side streets
  {
    const H = t.fresh(), p = bigPark(H, { seed: 3 });
    t.ok(p.tracked.length >= 6, 'six or more track designs stand on the side streets: ' + p.tracked.length + ' ' + JSON.stringify(p.log.filter((l) => !/bed|tree/.test(l))));
    let share = 0;
    for (let k = 0; k < 12; k++) { H.debug.ff(MONTH); if (k >= 6) share += onMainStreet(H, p.gate) / 6; }
    t.eq(H.errors.count, 0, 'no errors: ' + H.errors.list.join(' | '));
    const R = H.rides, flat = R.list().filter((r) => r.kind === 'flat').map((r) => cust(H, r)), tracked = p.tracked.map((r) => cust(H, r));
    const coasters = p.tracked.filter((r) => r.ratings.excitement >= 4.5).map((r) => cust(H, r)), mid = flat.slice().sort((a, b) => a - b)[flat.length >> 1];
    note('big park: ' + H.state.park.guests + ' guests, ' + (share * 100).toFixed(0) + ' % of them on the main street; tracked rides ' + tracked.join('/') + ', flat rides ' + Math.min(...flat) + '..' + Math.max(...flat));
    // (the critic's park at 418a90b: 791 of 826 guests on the first street, 6 to 103 riders per tracked ride in two years)
    t.ok(H.state.park.guests >= 350, 'a busy park: ' + H.state.park.guests);
    t.ok(share <= 0.8, 'the main street holds its fourteen rides\' share of the guests, not nine in ten: ' + share.toFixed(2));
    t.ok(Math.min(...tracked) >= 20, 'every ride on a side street is found: ' + tracked);
    coasters.sort((a, b) => b - a);
    t.ok(coasters.length >= 3 && coasters[2] >= 0.4 * mid, 'and the coasters there carry a fair share: ' + coasters + ' against ' + mid + ' for a flat ride on the main street');
  }
}
