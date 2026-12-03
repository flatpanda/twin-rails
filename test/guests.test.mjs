// Guests: an end-to-end park (paths, two rides, stalls, a bench and a bin)
// visited by real guests for four game months. Checks arrivals, rides,
// purchases and departures, the money trail, the ride protocol invariants,
// liveness, strings, the player actions, demolition under the guests'
// feet, a closed park, determinism, save / load in mid-simulation, and the
// tick time with 3000 guests in a larger park.
import { buildPark } from './integration.test.mjs';

const TICKS = 9000;       // 120 game days
const hashOf = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
const sum = (a) => a.reduce((x, y) => x + y, 0);

/** Watches every guest: one who neither moves nor queues, rides or sits for `bound` ticks is reported. */
function makeWatch(G, bound) {
  const GU = G.guests, ST = GU.ST, seen = new Map(), stuck = [];
  const exempt = new Set([ST.QUEUE, ST.RIDE, ST.SIT, ST.TOILET, ST.AID, ST.HELD]);
  return {
    stuck,
    look(tick) {
      for (const g of GU.list()) {
        let m = seen.get(g.id);
        if (!m) seen.set(g.id, m = { x: g.x, y: g.y, at: tick, told: false });
        if (exempt.has(g.s) || g.x !== m.x || g.y !== m.y) { m.x = g.x; m.y = g.y; m.at = tick; continue; }
        if (tick - m.at > bound && !m.told) { m.told = true; stuck.push({ id: g.id, s: g.s, x: g.x, y: g.y, tx: g.tx, ty: g.ty, tz: g.tz, at: tick }); }
      }
    },
  };
}

/** Ride protocol invariants: queues and riders match the guests' states. */
function checkProtocol(G, t, what) {
  const GU = G.guests, ST = GU.ST, R = G.rides;
  for (const ride of R.list()) {
    if (!R.isAttraction(ride)) continue;
    for (const id of ride.queue) { const g = GU.get(id); t.ok(g && g.s === ST.QUEUE && g.tg === ride.id, what + ': queue of ' + ride.type + ' holds a queuing guest (' + id + ', ' + (g && g.s) + ')'); }
    for (const id of ride.riders) { const g = GU.get(id); t.ok(g && g.s === ST.RIDE && g.tg === ride.id, what + ': rider of ' + ride.type + ' is riding (' + id + ')'); }
  }
  for (const g of GU.list()) {
    if (g.s === ST.QUEUE) { const r = R.get(g.tg); t.ok(r && r.queue.indexOf(g.id) >= 0, what + ': queuing guest ' + g.id + ' is in the queue'); }
    if (g.s === ST.RIDE) { const r = R.get(g.tg); t.ok(r && r.riders.indexOf(g.id) >= 0, what + ': riding guest ' + g.id + ' is on the ride'); }
  }
  t.eq(G.state.park.guests, GU.list().filter((g) => g.in).length, what + ': park.guests matches the guests inside');
}

/** One whole run of the test park. reloadAt: tick at which the state goes through JSON and G.loadState. */
function play(G, opts) {
  G.newGame({ seed: 7, sandbox: true, scenario: { guests: { stayMin: 2600, stayMax: 5200 } } });   // short visits: more turnover
  G.rides.autoService = true;      // this park hires no mechanics: keep the self-service fallback
  const info = buildPark(G);
  const watch = makeWatch(G, 400);
  let maxGuests = 0;
  for (let i = 0; i < TICKS; i++) {
    if (opts && opts.reloadAt === i) G.loadState(JSON.parse(JSON.stringify(G.state)));
    G.sim.step(1);
    if (i % 25 === 0) watch.look(i);
    if (G.state.park.guests > maxGuests) maxGuests = G.state.park.guests;
  }
  return { info, watch, maxGuests, hash: hashOf(JSON.stringify(G.state)) };
}

/** A flat park with a street grid, 12 rides with queue lines and 12 stalls, for the crowd test. */
export function buildBigPark(G) {
  const M = G.map, P = G.paths, R = G.rides;
  const must = (r, what) => { if (!r || !r.ok) throw new Error(what + ': ' + (r && r.err)); return r; };
  G.newGame({ seed: 11, mapSize: 64, generator: G.mapgen.flat, sandbox: true, noMoney: true, scenario: { entrance: 'none' } });
  for (let y = 0; y < 6; y++) for (let x = 0; x < M.W; x++) M.own[y * M.W + x] = G.C.OWN_NONE;
  must(P.installEntrance({ x: 33, y: 5, dir: 2, stub: 1 }), 'entrance');
  const free = { free: true };
  const lay = (x, y, style, from) => { if (!P.at(x, y)) must(P.place({ x, y, style: style || 'tarmac', from }, free), 'path ' + x + ',' + y); };
  const xs = [12, 19, 26, 33, 40, 47], ys = [6, 13, 20, 27, 34];
  for (const x of xs) for (let y = ys[0]; y <= ys[ys.length - 1]; y++) lay(x, y);
  for (const y of ys) for (let x = xs[0]; x <= xs[xs.length - 1]; x++) lay(x, y);
  const types = ['carousel', 'cups', 'haunted', 'swing', 'spinner', 'pendulum', 'slide', 'lookout', 'drop', 'carousel', 'haunted', 'swing'];
  const stalls = ['burgerBar', 'sodaStand', 'restroom', 'infoKiosk', 'iceCreamStall', 'fryShack', 'lemonadeStand', 'firstAid', 'balloonStall', 'coffeeStall', 'restroom', 'burgerBar'];
  let n = 0;
  for (let by = 0; by < ys.length - 1 && n < types.length; by++) {
    for (let bx = 0; bx < xs.length - 1 && n < types.length; bx++, n++) {
      const X = xs[bx], Y = ys[by];
      const ride = R.get(must(R.build({ type: types[n], x: X + 4, y: Y + 2, dir: 0 }, { free: true, unlocked: true }), types[n]).id);
      const west = (role) => R.hutSpots(ride, role).filter((s) => s.dir === 3).sort((a, b) => a.y - b.y);
      const en = west('entrance')[0];
      must(R.placeHut({ id: ride.id, role: 'entrance', x: en.x, y: en.y, dir: 3 }), 'entrance hut');
      const ex = west('exit').filter((s) => s.y !== en.y).pop();
      must(R.placeHut({ id: ride.id, role: 'exit', x: ex.x, y: ex.y, dir: 3 }), 'exit hut');
      for (let x = X + 1; x < en.x; x++) lay(x, en.y, 'queueBlue', 3);
      for (let x = X + 1; x < ex.x; x++) lay(x, ex.y);
      must(R.setPrice({ id: ride.id, price: Math.round(R.fairPrice(ride) * 0.7 / 10) * 10 }), 'price');
      must(R.setStatus({ id: ride.id, status: 'open' }), 'open ' + types[n]);
      must(R.build({ type: stalls[n], x: X + 1, y: Y + 6, dir: 3 }, { free: true, unlocked: true }), stalls[n]);
      for (const [dx, dy, item] of [[0, 1, 'bench'], [0, 5, 'bin'], [4, 0, 'bench'], [2, 0, 'bin']]) P.placeItem({ x: X + dx, y: Y + dy, item }, free);
    }
  }
  return { rides: n };
}

export default async function (G, t) {
  const run = play(G);
  const GU = G.guests, ST = GU.ST, R = G.rides, P = G.paths, S = G.shops, F = G.finance;
  const { info, watch } = run, tot = GU.totals(), list = GU.list();
  const car = R.get(info.car), slide = R.get(info.slide);

  // ---------------------------------------------------------------- lifecycle
  t.eq(G.errors.count, 0, 'no reported errors: ' + G.errors.list.join(' | '));
  t.ok(GU.active(), 'the guests module serves the rides');
  t.ok(tot.entered > 45, 'guests came: ' + JSON.stringify(tot));      // two rides draw thirty to forty guests at a time
  t.ok(tot.left > 20, 'and went home again');
  t.ok(tot.spawned >= tot.entered && tot.entered >= tot.left);
  t.ok(run.maxGuests >= 20 && run.maxGuests <= G.park.targetGuests() * 3 + 40, 'crowd size is plausible: ' + run.maxGuests);
  t.ok(R.stats(car).customers > 15 && R.stats(slide).customers > 15, 'both rides had riders: ' + R.stats(car).customers + ', ' + R.stats(slide).customers);
  const sold = info.shops.map((id) => R.stats(R.get(id)).customers);
  t.ok(sold.every((n) => n > 10), 'every stall and the restroom had customers: ' + sold);
  t.ok(R.stats(car).satisfaction > 0.3 && R.stats(car).popularity > 0, 'rides hear what the guests think');
  // what the guests make of a ride (the ride window's Guests tab)
  for (const ride of [car, slide]) {
    const a = GU.aboutRide(ride.id), id = ride.id, inPark = list.filter((g) => g.s !== ST.GONE);
    t.deepEq(a.heading, inPark.filter((g) => g.tg === id && (g.s === ST.GORIDE || g.s === ST.JOIN)).map((g) => g.id), 'on their way to ' + ride.type);
    t.deepEq(a.queue, ride.queue, 'its queue, first in line first');
    t.deepEq(a.riding, ride.riders || [], 'its riders');
    t.deepEq(a.favourite, inPark.filter((g) => g.in && g.fav === id).map((g) => g.id), 'whose favourite it is');
    const naming = inPark.reduce((n, g) => n + g.th.filter((th) => th[1] === id).length, 0);
    t.deepEq(a.n, { heading: a.heading.length, queue: a.queue.length, riding: a.riding.length, favourite: a.favourite.length, thoughts: naming }, 'the same as counts');
    t.ok(a.thoughts.every((e, i) => e.ids.length > 0 && (i === 0 || e.ids.length <= a.thoughts[i - 1].ids.length)), 'thoughts that name it, the most common first');
    t.ok(a.thoughts.every((e) => e.ids.every((gid) => GU.get(gid).th.some((th) => th[0] === e.code && th[1] === id))), 'each held by the guests listed');
    t.ok(a.thoughts.every((e) => G.i18n.has('guest.th.' + e.code)), 'in words the game has');
  }
  t.ok(GU.aboutRide(car.id).n.favourite + GU.aboutRide(slide.id).n.favourite > 0 && GU.aboutRide(car.id).n.thoughts + GU.aboutRide(slide.id).n.thoughts > 0, 'after a season the two rides have their friends and their thoughts');
  t.deepEq(GU.aboutRide(123456).n, { heading: 0, queue: 0, riding: 0, favourite: 0, thoughts: 0 }, 'a ride that is not there: nothing');
  t.ok(GU.aboutRide(info.shops[0]).n.heading >= 0 && GU.aboutRide(info.shops[0]).queue.length === 0, 'a stall has no queue line');
  t.deepEq(watch.stuck, [], 'nobody stands still for 400 ticks unless queuing, riding or sitting');
  checkProtocol(G, t, 'after four months');
  const why = Object.keys(tot.why);
  t.ok(why.includes('home') || why.includes('homeHappy'), 'guests leave when their day is over: ' + JSON.stringify(tot.why));

  // -------------------------------------------------------------------- money
  const ledger = {};
  for (const m of F.months()) for (const k in m.v) ledger[k] = (ledger[k] || 0) + m.v[k];
  t.eq(tot.spent, ledger.admission + ledger.rides + ledger.shops, 'every cent the guests spent is park income');
  t.ok(ledger.admission > 0 && ledger.rides > 0 && ledger.shops > 0, 'income from gate, rides and stalls');
  for (const g of list) {
    if (g.cash !== g.c0 - sum(g.sp) || g.cash < 0) t.fail('guest ' + g.id + ': cash ' + g.cash + ' != brought ' + g.c0 + ' - spent ' + sum(g.sp));
  }
  t.eq(ledger.rides, R.list().reduce((a, r) => a + (R.isAttraction(r) ? R.stats(r).income : 0), 0), 'ride income = ride statistics');

  // ------------------------------------------------------- attributes, strings
  t.ok(list.length > 10, 'guests in the game: ' + list.length);
  const codes = new Set(), acts = new Set();
  for (const g of list) {
    for (const k of ['hap', 'en', 'hun', 'thi', 'bat', 'nau']) if (!(g[k] >= 0 && g[k] <= 100)) t.fail('guest ' + g.id + ' ' + k + ' out of range: ' + g[k]);
    t.ok(g.th.length <= GU.THOUGHTS && g.rd.length <= 24, 'bounded thought and ride lists');
    for (const th of g.th) codes.add(th[0]);
    const act = GU.activity(g);
    acts.add(act.key);
    if (!G.i18n.has(act.key)) t.fail('no string for ' + act.key);
    if (/[{}]/.test(G.tv(act))) t.fail('unresolved placeholder in ' + G.tv(act));
    for (const th of g.th) { const ref = GU.thought(th); if (!G.i18n.has(ref.key) || /[{}]/.test(G.tv(ref))) t.fail('bad thought ' + JSON.stringify(th) + ' -> ' + G.tv(ref)); }
  }
  t.ok(codes.size >= 6, 'a variety of thoughts: ' + [...codes].join(' '));
  t.ok(acts.size >= 4, 'a variety of activities: ' + [...acts].join(' '));
  const someone = list[0];
  t.eq(G.tv(GU.nameOf(someone)), 'Guest ' + someone.num, 'default name');
  G.i18n.setLang('zh');
  t.eq(G.tv(GU.nameOf(someone)), '游客 ' + someone.num, 'default name follows the language');
  G.i18n.setLang('en');
  t.ok(list.some((g) => g.inv.map || g.inv.umb || g.inv.f || g.inv.bal), 'guests carry things');
  t.ok(list.some((g) => g.nr > 0 && g.fav), 'guests remember their rides');
  t.deepEq(JSON.parse(JSON.stringify(G.state.guests)), G.state.guests, 'guest state is plain JSON');

  // --------------------------------------------------------- rating providers
  GU.refresh();
  const agg = GU.stats();
  t.eq(agg.n, G.state.park.guests, 'census counts the guests in the park');
  t.eq(G.park.input('happiness'), agg.hap, 'happiness feeds the park rating');
  t.ok(agg.hap > 0.3 && agg.hap < 0.95, 'mean happiness is plausible: ' + agg.hap);
  t.eq(G.park.input('hungry'), agg.hungry); t.eq(G.park.input('thirsty'), agg.thirsty);
  t.eq(G.park.input('needToilet'), agg.toilet); t.eq(G.park.input('sick'), agg.sick); t.eq(G.park.input('lost'), agg.lost);
  t.ok(G.park.rating() > 100, 'park rating: ' + G.park.rating());
  // nobody sweeps this park: the complaint reaches the news, with a guest to look at
  const complaint = G.news.items().find((it) => it.kind === 'guest');
  t.ok(complaint && complaint.key === 'guest.news.many' && !/[{}]/.test(G.news.text(complaint)), 'shared complaints make the news: ' + (complaint && G.news.text(complaint)));
  t.ok(G.news.locate({ focus: { kind: 'guest', id: someone.id } }).x === GU.position(someone).x, 'news can point at a guest');
  t.eq(G.news.locate({ focus: { kind: 'guest', id: -1 } }), null, 'or at nobody when he has left');

  // ------------------------------------------------------------ player actions
  const walker = list.find((g) => g.s === ST.WALK && g.in);
  t.ok(walker, 'somebody is strolling');
  t.ok(GU.rename({ id: walker.id, name: '  Ada  ' }).ok);
  t.eq(GU.nameOf(walker), 'Ada', 'renamed');
  t.ok(GU.rename({ id: walker.id, name: '' }).ok && typeof GU.nameOf(walker) === 'object', 'empty name restores the default');
  t.eq(GU.rename({ id: -5, name: 'x' }).err, 'guest.err.gone');
  t.eq(GU.drop({ id: walker.id, x: info.X, y: info.Y + 5 }).err, 'guest.err.notHeld');
  t.ok(GU.pickUp({ id: walker.id }, { test: true }).ok && walker.s === ST.WALK, 'test mode does not pick up');
  t.ok(GU.pickUp({ id: walker.id }).ok && walker.s === ST.HELD && GU.isHidden(walker), 'picked up');
  t.eq(GU.pickUp({ id: walker.id }).err, 'guest.err.busy');
  t.eq(GU.drop({ id: walker.id, x: info.X + 3, y: info.Y + 2 }).err, 'guest.err.needPath', 'only onto a path');
  t.eq(GU.drop({ id: walker.id, x: info.X, y: info.Y - 2 }).err, 'err.notOwned', 'not outside the park');
  G.sim.step(50);
  t.eq(walker.s, ST.HELD, 'a held guest waits');
  t.ok(GU.drop({ id: walker.id, x: info.X + 4, y: info.Y + 5 }).ok && walker.tx === info.X + 4 && walker.ty === info.Y + 5 && walker.s === ST.WALK, 'dropped on the side street');
  const queuer = list.find((g) => g.s === ST.QUEUE);
  if (queuer) {
    const ride = R.get(queuer.tg);
    t.ok(GU.pickUp({ id: queuer.id }).ok && ride.queue.indexOf(queuer.id) < 0, 'picking up a queuing guest takes him out of the line');
    t.ok(GU.drop({ id: queuer.id }).ok && queuer.s === ST.WALK, 'put back');
  }
  // entertainers and neighbours
  const near = GU.near(walker.x, walker.y, 3);
  t.ok(near.includes(walker), 'near() finds guests around a point');
  const before = walker.hap;
  walker.hap = Math.min(before, 50);
  const was = walker.hap;
  t.eq(GU.cheer(walker.x, walker.y, 3, 5), near.filter((g) => !GU.isHidden(g)).length, 'cheer() reaches the same guests');
  t.ok(walker.hap === was + 5 || !walker.in, 'and lifts their mood');
  walker.hap = 90; walker.ch = 0;                 // (one show a tick counts)
  GU.cheer(walker.x, walker.y, 3, 4);
  t.ok(walker.hap === 91 || !walker.in, 'a guest who is happy already gets a quarter of it: ' + walker.hap);
  // vandalism and the guard hook
  const bench = { x: info.X, y: info.Y + 6 };
  if (P.at(bench.x, bench.y).broken) P.repairItem(bench.x, bench.y);      // the park had no guard so far: somebody may have got there first
  const angry = GU.spawnAt(bench.x, bench.y);
  angry.hap = 5; angry.stay = 1e9; angry.tk = 1e9;
  let guard = true, broke = 0;
  const realGuardNear = G.staff.guardNear;        // only the hook is replaced, and put back below
  G.staff.guardNear = () => guard;
  // (only what happens to this bench counts: with the hook off, other glum guests of the park may smash other things)
  const others = tot.vandalism;
  G.events.on('guestVandal', (e) => { if (e.x === bench.x && e.y === bench.y) broke++; });
  // (held on the bench tile, so that his moods strike there)
  const vandal = (n) => { for (let i = 0; i < n * 64 && !P.at(bench.x, bench.y).broken; i++) { angry.hap = 5; angry.s = ST.WALK; G.walk.placeOnPath(angry, bench.x, bench.y); G.sim.step(1); } };
  vandal(40);
  t.ok(!P.at(bench.x, bench.y).broken && broke === 0 && tot.vandalism === others, 'a guard nearby keeps the furniture whole');
  guard = false;
  vandal(200);
  t.ok(P.at(bench.x, bench.y).broken && broke === 1 && tot.vandalism > others, 'without a guard an unhappy guest breaks the bench');
  G.staff.guardNear = realGuardNear;
  GU.remove(angry);
  t.ok(P.repairItem(bench.x, bench.y));

  // --------------------------------------------- things vanish under the guests
  const watch2 = makeWatch(G, 400);
  let tick = 0;
  const runFor = (n) => { for (let i = 0; i < n; i++, tick++) { G.sim.step(1); if (tick % 25 === 0) watch2.look(tick); } };
  // make everybody want the slide, then pull its queue line and the ride itself away
  for (let k = 0; k < 10; k++) {
    const fan = GU.spawnAt(info.X, info.Y + 6 + (k % 4));
    fan.p0 = 0; fan.p1 = 10; fan.tol = 3; fan.pt = 135; fan.cash = fan.c0 = 9000; fan.stay = 9000;      // nothing about the slide puts him off
    fan.s = ST.GORIDE; fan.tg = slide.id;
  }
  for (let k = 0; k < 60 && !(slide.queue.length && slide.riders.length); k++) runFor(20);
  t.ok(slide.queue.length + slide.riders.length > 0, 'the slide is in use');
  t.ok(P.remove({ x: info.X - 1, y: info.Y + 7 }).ok, 'queue tile removed');
  runFor(31);                                   // the ride notices on its slow update
  t.eq(slide.queue.length, 0, 'the queue is sent away');
  checkProtocol(G, t, 'queue removed');
  runFor(300);
  for (let k = 0; k < 60 && !car.riders.length; k++) runFor(20);
  const riders = car.riders.slice(), waiting = car.queue.slice();
  t.ok(riders.length > 0, 'the carousel is turning with riders');
  t.ok(R.demolish({ id: car.id }).ok, 'carousel demolished in mid-ride');
  for (const id of riders.concat(waiting)) { const g = GU.get(id); t.ok(g && g.s !== ST.RIDE && g.s !== ST.QUEUE && !GU.isHidden(g), 'guest ' + id + ' is back on his feet'); }
  runFor(200);
  for (const id of riders) { const g = GU.get(id); t.ok(!g || G.walk.onPath(g) || g.n > 0, 'rider ' + id + ' found a path again'); }
  // a restroom is demolished around its customers, the bench under a sitter
  const rest = R.get(info.shops[2]);
  for (const g of GU.list()) if (g.in && g.s === ST.WALK) g.bat = 90;
  for (let k = 0; k < 60 && !GU.list().some((g) => g.s === ST.TOILET); k++) runFor(10);
  t.ok(GU.list().some((g) => g.s === ST.TOILET), 'somebody is in the restroom');
  t.ok(R.demolish({ id: rest.id }).ok, 'restroom demolished');
  for (const g of GU.list()) if (g.in && g.s === ST.WALK) { g.en = 12; g.tk = 0; }
  for (let k = 0; k < 80 && !GU.list().some((g) => g.s === ST.SIT && g.q === 1); k++) runFor(10);
  const sitter = GU.list().find((g) => g.s === ST.SIT && g.q === 1);
  t.ok(sitter, 'somebody sits on the bench');
  t.ok(P.removeItem({ x: bench.x, y: bench.y }).ok, 'bench removed');
  runFor(140);
  t.ok(!GU.list().some((g) => g.s === ST.SIT || g.s === ST.TOILET), 'nobody keeps sitting on a bench that is gone, or stays in a restroom that is gone');
  // the street is cut: guests in the south who want to leave step over the gap, then it is repaired
  for (const g of GU.list()) { g.en = Math.max(g.en, 60); g.hap = Math.max(g.hap, 60); g.stay = Math.max(g.stay, tickOf(G) - g.t0 + 2500); }
  t.ok(P.remove({ x: info.X, y: info.Y + 5 }).ok, 'main street cut');
  runFor(64);
  const south = GU.list().filter((g) => g.in && g.ty > info.Y + 5 && !GU.isHidden(g)), lostBefore = GU.totals().why.lost | 0;
  t.ok(south.length >= 3, 'guests are cut off in the south: ' + south.length);
  for (const g of south) GU.sendHome(g, 'home');
  let crossed = 0, offLawn = 0;
  for (let k = 0; k < 700; k++) {
    runFor(1);
    for (const g of south) {
      if (g.s === ST.GONE) continue;
      const x = Math.floor(g.x), y = Math.floor(g.y);
      if (x === info.X && y === info.Y + 5 && !g.gap) { g.gap = 1; crossed++; }
      if (!P.at(x, y) && !(x === info.X && y === info.Y + 5)) offLawn++;
    }
  }
  for (const g of south) delete g.gap;
  t.ok(crossed >= south.length - 1, 'they step over the gap in the street: ' + crossed + ' of ' + south.length);
  t.eq(offLawn, 0, 'by the shortest way, not across the lawns');
  t.eq(south.filter((g) => g.s !== ST.GONE && g.in && g.ty > info.Y + 5).length, 0, 'nobody who wanted to leave is still cut off');
  t.eq(GU.totals().why.lost | 0, lostBefore, 'and nobody had to be taken to the gate');
  t.ok(P.place({ x: info.X, y: info.Y + 5, style: 'tarmac' }).ok, 'street repaired');
  runFor(900);
  GU.refresh();
  t.eq(GU.stats().lost, 0, 'nobody is lost afterwards');
  // a guest whose path is removed under his feet walks to the nearest path
  const hill = GU.spawnAt(info.hillPath.x, info.hillPath.y, info.hillPath.z);
  hill.stay = 1e9;
  t.ok(P.remove({ x: info.hillPath.x, y: info.hillPath.y, z: info.hillPath.z }).ok, 'path removed under a guest');
  runFor(150);
  t.ok(G.walk.onPath(hill) || hill.n > 0, 'he relocates to the nearest path: ' + JSON.stringify({ s: hill.s, tx: hill.tx, ty: hill.ty, tz: hill.tz }));
  t.deepEq(watch2.stuck, [], 'nobody got stuck through all of that');
  checkProtocol(G, t, 'after the demolitions');
  t.eq(G.errors.count, 0, 'no errors: ' + G.errors.list.join(' | '));

  // -------------------------------------------------------------- park closed
  G.park.setOpen(false);
  const spawned = tot.spawned;
  runFor(3200);
  t.eq(G.state.park.guests, 0, 'a closed park empties');
  t.eq(GU.count(), 0, 'and the guests are gone from the game');
  t.eq(tot.spawned, spawned, 'nobody arrives at a closed park');
  t.eq(tot.entered, tot.left, 'everyone who entered has left');
  for (const ride of R.list()) if (R.isAttraction(ride)) t.eq(ride.queue.length + ride.riders.length, 0, 'rides are empty');
  // too dear: guests turn round at the gate
  G.park.setOpen(true);
  t.ok(G.park.setEntryFee({ fee: G.park.MAX_FEE }).ok);
  const refused = tot.refused;
  runFor(2500);
  t.ok(tot.refused > refused, 'guests refuse an outrageous entrance fee: ' + (tot.refused - refused));
  t.eq(tot.entered, tot.left + G.state.park.guests);
  t.deepEq(watch2.stuck, [], 'nobody got stuck at the gate');

  // ----------------------------------------------- scenario fields for guests
  {
    const H = t.fresh();
    H.newGame({ seed: 7, sandbox: true, scenario: { guests: { cashMin: 500, cashMax: 600, happiness: 90 } } });
    t.eq(H.guests.config().cashMin, 500);
    const g = H.guests.spawn();
    t.ok(g && g.cash >= 500 && g.cash <= 600 && g.hap >= 82, 'scenario sets the guests\' cash and mood: ' + (g && g.cash));
    t.ok(g.s === H.guests.ST.ARRIVE && !g.in && H.state.park.guests === 0, 'a new guest starts outside the park');
  }

  // ------------------------------------------------ determinism, save and load
  const again = play(t.fresh());
  t.eq(again.hash, run.hash, 'the same seed and actions give the same park and the same guests');
  const reloaded = play(t.fresh(), { reloadAt: 4321 });
  t.eq(reloaded.hash, run.hash, 'saving and loading in mid-simulation changes nothing');

  // ------------------------------------------------------------- 3000 guests
  {
    const H = t.fresh(), HG = H.guests;
    const big = buildBigPark(H);
    t.eq(big.rides, 12);
    H.sim.step(10);
    H.debug.guests(3000);
    t.eq(H.state.park.guests, 3000, '3000 guests in the big park');
    H.sim.step(600);                             // settle: queues fill, needs appear
    const N = 900, t0 = Date.now();
    H.sim.step(N);
    const ms = (Date.now() - t0) / N;
    const by = HG.stats().by;
    console.log('      ' + HG.count() + ' guests, ' + H.paths.count() + ' path tiles, 12 rides, 12 stalls: ' + ms.toFixed(3) + ' ms per tick (whole sim)  ' + JSON.stringify(by));
    t.eq(H.errors.count, 0, 'no errors in the big park: ' + H.errors.list.join(' | '));
    t.ok(ms < 4, 'tick time with 3000 guests: ' + ms.toFixed(3) + ' ms');
    t.ok((by.ride || 0) + (by.queue || 0) > 50 && (by.walk || 0) + (by.goRide || 0) + (by.goShop || 0) > 1000, 'the crowd is busy: ' + JSON.stringify(by));
    checkProtocol(H, t, 'big park');
    t.ok(JSON.stringify(H.state.guests).length / HG.count() < 1000, 'about ' + Math.round(JSON.stringify(H.state.guests).length / HG.count()) + ' bytes of save per guest');
  }
}

function tickOf(G) { return G.state.clock.tick; }
