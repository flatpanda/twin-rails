// Wave A integration: one sandbox park built through the public actions of
// every module (terrain, paths, rides, shops, scenery, economy, research,
// marketing, weather), visited by simulated guests for a game year.
// Checks: no errors, no bad values in G.state, a ledger that adds up, JSON
// round trip, and determinism (twice the same, and the same again when the
// game is saved and loaded half way).

/** Build the park. Everything is derived from the entrance the sandbox made. */
export function buildPark(G) {
  const M = G.map, T = G.terrain, P = G.paths, R = G.rides, S = G.shops, SC = G.scenery;
  const must = (r, what) => { if (!r || !r.ok) throw new Error(what + ': ' + (r && r.err) + ' ' + JSON.stringify(r && { x: r.x, y: r.y })); return r; };
  const e = P.entrances()[0];
  if (!e || e.dir !== 2) throw new Error('expected a gate on the north side, got ' + JSON.stringify(e));
  const X = e.x, Y = e.y, z = e.z;      // gate (X, Y); the park lies to the south
  const info = { X, Y, z, cash0: G.finance.cash() };

  // --- terrain: grade the ride site, dig a pond, paint its shore, buy land
  must(T.level({ x: X + 5, y: Y + 8, size: 5, z, mode: 'hill' }), 'level ride site');
  must(T.level({ x: X - 3, y: Y + 7, size: 3, z, mode: 'hill' }), 'level slide site');
  must(T.adjust({ x: X + 9, y: Y + 4, size: 2, delta: -1 }), 'dig pond');
  must(T.setWater({ x: X + 9, y: Y + 4, size: 2, level: z }), 'fill pond');
  must(T.paint({ x: X + 9, y: Y + 4, size: 4, surface: M.SURF.SAND }), 'paint shore');
  must(T.adjust({ x: X + 12, y: Y + 9, corner: 0, delta: 1 }), 'raise a corner');
  must(T.adjust({ x: X + 1, y: Y + 13, size: 2, delta: 1, mode: 'hill' }), 'a low hill at the end of the street');   // the start field is flat
  must(T.buyLand({ x0: X - 6, y0: Y - 2, x1: X - 4, y1: Y - 1 }), 'buy land');
  info.landscaping = -(G.finance.current().v.landscaping || 0);

  // --- paths: main street south from the stub, a side street, queue lines
  const path = (x, y, style, from) => must(P.place({ x, y, style: style || 'tarmac', from }), 'path ' + x + ',' + y);
  for (let y = Y + 1; y <= Y + 11; y++) if (!P.at(X, y)) path(X, y);
  for (let x = X + 1; x <= X + 8; x++) path(x, Y + 5, 'paving');
  // up the hill east of the street (auto-slope)
  for (const [dx, dy] of [[-1, 11], [-1, 12], [-1, 13], [0, 13], [1, 13], [2, 13]]) path(X + dx, Y + dy, 'gravel');
  info.hillPath = { x: X + 2, y: Y + 13, z: P.at(X + 2, Y + 13).z };
  info.rampSlope = P.at(X, Y + 13).slope;

  // --- carousel east of the street: entrance west with a 2-tile queue, exit north
  const car = R.get(must(R.build({ type: 'carousel', x: X + 4, y: Y + 7, dir: 0 }), 'carousel').id);
  must(R.placeHut({ id: car.id, role: 'entrance', x: X + 3, y: Y + 8 }), 'carousel entrance');
  must(R.placeHut({ id: car.id, role: 'exit', x: X + 5, y: Y + 6 }), 'carousel exit');
  path(X + 1, Y + 8, 'queueBlue', 3); path(X + 2, Y + 8, 'queueBlue', 3);
  must(R.setPrice({ id: car.id, price: 120 }), 'price');
  must(R.setStatus({ id: car.id, status: 'open' }), 'open carousel');

  // --- slide west of the street: entrance and exit on its east side
  const sl = R.get(must(R.build({ type: 'slide', x: X - 4, y: Y + 7, dir: 0 }), 'slide').id);
  must(R.placeHut({ id: sl.id, role: 'entrance', x: X - 2, y: Y + 7 }), 'slide entrance');
  must(R.placeHut({ id: sl.id, role: 'exit', x: X - 2, y: Y + 8 }), 'slide exit');
  path(X - 1, Y + 7, 'queueRed', 1);
  path(X - 1, Y + 8);
  must(R.setPrice({ id: sl.id, price: 80 }), 'price');
  must(R.setStatus({ id: sl.id, status: 'open' }), 'open slide');

  // --- stalls along the street, counters facing it
  const shop = (type, x, y, dir) => R.get(must(R.build({ type, x, y, dir }), type).id);
  const shops = [shop('burgerBar', X + 1, Y + 3, 3), shop('sodaStand', X + 1, Y + 2, 3), shop('restroom', X - 1, Y + 3, 1), shop('infoKiosk', X - 1, Y + 2, 1)];

  // --- path furniture
  must(P.placeItem({ x: X, y: Y + 6, item: 'bench' }), 'bench');
  must(P.placeItem({ x: X, y: Y + 4, item: 'bin' }), 'bin');
  must(P.placeItem({ x: X, y: Y + 9, item: 'lamp' }), 'lamp');

  // --- scenery around the carousel
  const before = SC.scoreAt(X + 5.5, Y + 8.5, 4);
  must(SC.place({ id: 'tree.oak', x: X + 7, y: Y + 7 }), 'oak');
  must(SC.place({ id: 'tree.maple', x: X + 7, y: Y + 9 }), 'maple');
  must(SC.place({ id: 'bed.tulip', x: X + 7, y: Y + 8 }), 'tulips');
  must(SC.place({ id: 'fountain.jet', x: X + 5, y: Y + 10 }), 'fountain');
  for (let q = 0; q < 4; q++) must(SC.place({ id: 'shrub.box', x: X + 3, y: Y + 9, q }), 'shrub ' + q);
  must(SC.place({ id: 'statue.bronze', x: X + 3, y: Y + 7, q: 2 }), 'statue');
  for (let x = X + 4; x <= X + 6; x++) must(SC.place({ id: 'fence.picket', x, y: Y + 10, e: 2 }), 'fence');
  must(SC.place({ id: 'tree.fir', x: X + 8, y: Y + 10 }), 'fir');
  must(T.clear({ x0: X + 8, y0: Y + 10, x1: X + 8, y1: Y + 10 }), 'bulldoze the fir');
  info.sceneryGain = SC.scoreAt(X + 5.5, Y + 8.5, 4) - before;
  R.computeRatings(car);

  // --- money matters
  must(G.economy.borrow({ amount: 500000 }), 'borrow');
  const fee = Math.max(100, Math.floor(G.park.entranceValue() / 50) * 50);
  must(G.park.setEntryFee({ fee }), 'entry fee');
  must(G.research.setFunding({ level: 2 }), 'research funding');
  must(G.marketing.start({ type: 'adPark', weeks: 2 }), 'campaign');
  must(G.marketing.start({ type: 'rideFree', weeks: 4, target: car.id }), 'voucher campaign');

  info.car = car.id; info.slide = sl.id; info.shops = shops.map((s) => s.id); info.fee = fee;
  return info;
}

/** Minimal guests: walk in, pay, ride, buy, walk out. Plain data + G.rng only. */
export function makeGuests(G) {
  const P = G.paths, R = G.rides, S = G.shops, Wk = G.walk, DX = G.DX, DY = G.DY;
  const list = new Map();
  const log = { spawned: 0, entered: 0, refused: 0, left: 0, boarded: 0, exits: 0, sales: 0, kicked: 0, stuck: 0, badSlot: 0, vouchers: 0, steppedIn: 0, items: {} };
  let nextId = 1;
  const gone = (g) => { list.delete(g.id); if (g.inPark) G.state.park.guests--; };

  function install() {
    R.setGuestHandler({
      onBoard(id, ride, price) {
        const g = list.get(id);
        if (!g) return false;
        const pay = G.marketing.ridePrice(ride.id, price, g.voucher);
        if (pay !== price && G.marketing.voucherUsedBy(g.voucher, 'ride', ride.id)) { g.voucher = null; log.vouchers++; }
        if (pay > g.cash) return false;
        g.cash -= pay; g.state = 'riding'; log.boarded++;
        return pay;
      },
      onExit(id, ride, info) {
        const g = list.get(id);
        if (!g) return;
        log.exits++;
        if (!info.connected || !Wk.placeOnPath(g, Math.floor(info.x), Math.floor(info.y), info.z, info.dir)) { log.stuck++; gone(g); return; }
        g.state = 'idle'; g.todo--;
        R.noteSatisfaction(ride, 0.5 + ((id * 7) % 5) / 10);
      },
      onKick(id) { const g = list.get(id); if (g) { g.state = 'idle'; log.kicked++; } },
    });
  }

  function spawn() {
    const sp = P.spawnPoints()[0];
    if (!sp) return;
    const g = Wk.init({ id: nextId++, state: 'arrive', cash: 3000 + G.rng.int(4000), todo: 3 + G.rng.int(5), wait: 0, since: 0, goal: 0, item: null, inPark: false, voucher: G.marketing.rollVoucher() });
    Wk.vary(g, G.rng);
    if (!Wk.placeOnPath(g, sp.x, sp.y, sp.z, sp.dir)) { log.stuck++; return; }
    list.set(g.id, g); log.spawned++;
  }

  function choose(g) {
    if (g.todo <= 0 || g.cash < 300) { g.state = 'leave'; return; }
    if (G.rng.chance(0.65)) {
      const rides = R.list().filter((r) => R.isAttraction(r) && R.canJoin(r) && R.navPoint(r));
      const ride = G.rng.pick(rides);
      if (ride) {
        const liked = R.priceOf(ride) <= R.rideValue(ride) * 1.3;
        R.noteInterest(ride, liked);
        if (liked) { g.goal = ride.id; g.state = 'toRide'; return; }
      }
    }
    const open = S.list().filter((s) => s.status === 'open' && S.front(s).connected);
    const shop = G.rng.pick(open);
    if (shop) {
      const item = G.rng.pick(S.itemsOf(shop));
      if (S.canSell(shop, item) && S.priceOf(shop, item) <= g.cash) { g.goal = shop.id; g.item = item; g.state = 'toShop'; return; }
    }
    g.todo--;
  }

  function step(g, tick) {
    if (g.state === 'riding') return;
    if (g.state === 'queue') {
      const ride = R.get(g.goal);
      if ((tick + g.id) % 40 === 0) {
        const slot = ride && R.queueSlot(ride, R.queueIndex(ride, g.id));
        if (!slot || !P.at(Math.floor(slot.x), Math.floor(slot.y), slot.z)) log.badSlot++;
      }
      if (tick - g.since > 1500 && ride) { R.leaveQueue(ride, g.id); g.state = 'idle'; g.todo--; }
      return;
    }
    if (g.wait > 0) { g.wait--; return; }
    if (Wk.step(g) === Wk.MOVING) return;
    let r;
    switch (g.state) {
      case 'arrive':
        r = Wk.toward(g, 'park.entrance', g.id);
        if (r < 0) { log.stuck++; gone(g); } else if (r === 0) {
          const gate = P.entranceAt(g.tx, g.ty);
          const tolerance = 0.9 + ((g.id * 13) % 7) / 10;
          if (!gate || G.park.entryFee() > G.park.entranceValue() * tolerance) { log.refused++; g.state = 'leave'; break; }
          g.cash -= G.park.payEntry(g.voucher, { x: g.x, y: g.y, z: g.z });
          g.inPark = true; G.state.park.guests++; log.entered++;
          if (!Wk.go(g, gate.dir)) { log.stuck++; gone(g); }
          g.state = 'idle';
        }
        break;
      case 'idle':
        choose(g);
        break;
      case 'toRide': {
        const ride = R.get(g.goal);
        if (!ride || !R.canJoin(ride) || !R.navPoint(ride)) { g.state = 'idle'; g.todo--; break; }
        r = Wk.toward(g, R.navId(ride), g.id);
        if (r < 0) { log.stuck++; g.state = 'idle'; g.todo--; } else if (r === 0) {
          const ep = R.entryPoint(ride);
          if (ep && (ep.x !== g.tx || ep.y !== g.ty)) {
            let dir = -1;
            for (let d = 0; d < 4; d++) if (g.tx + DX[d] === ep.x && g.ty + DY[d] === ep.y) dir = d;
            if (dir < 0 || !Wk.go(g, dir)) { log.stuck++; g.state = 'idle'; g.todo--; break; }
            log.steppedIn++;
          }
          g.state = 'join';
        }
        break;
      }
      case 'join': {
        const ride = R.get(g.goal), j = ride && R.join(ride, g.id);
        if (j && j.ok) { g.state = 'queue'; g.since = tick; } else { g.state = 'idle'; g.todo--; }
        break;
      }
      case 'toShop': {
        const shop = R.get(g.goal);
        if (!shop || shop.status !== 'open') { g.state = 'idle'; g.todo--; break; }
        r = Wk.toward(g, R.navId(shop), g.id);
        if (r < 0) { log.stuck++; g.state = 'idle'; g.todo--; } else if (r === 0) {
          const sale = S.sell(shop, g.item, g.id, G.marketing.itemPrice(g.item, S.priceOf(shop, g.item), g.voucher));
          if (sale.ok) {
            g.cash -= sale.price; log.sales++; log.items[g.item] = (log.items[g.item] || 0) + 1;
            if (sale.effects && sale.effects.cash) g.cash += sale.effects.cash;
            if (sale.litter && !P.binUse(g.tx, g.ty, g.tz) && G.rng.chance(0.4)) P.addLitter(g.tx, g.ty, g.tz, 'litter');
            g.wait = Math.min(60, sale.time | 0);
          }
          g.state = 'idle'; g.todo--;
        }
        break;
      }
      case 'leave':
        r = Wk.toward(g, 'park.exit', g.id);
        if (r < 0) { log.stuck++; gone(g); } else if (r === 0) { log.left++; gone(g); }
        break;
    }
  }

  return {
    list, log, install,
    tick(tick) {
      if (G.rng.chance(G.park.spawnRate())) spawn();
      for (const g of list.values()) step(g, tick);
    },
    // Stand-in for the staff module: sweep, empty bins, water the gardens.
    chores() {
      for (const d of P.dirtyTiles()) P.clean(d.x, d.y, d.z);
      P.forEachItem((el, x, y) => { if (el.item === 'bin') P.binEmpty(x, y, el.z); });
      for (const g of G.scenery.gardens()) if (G.scenery.needsWater(g.el)) G.scenery.water(g.el, g.x, g.y);
    },
    snapshot() { return JSON.stringify([...list.values()]) + JSON.stringify(log); },
  };
}

/** Every bad value in a state tree: non-finite numbers, undefined, functions, non-plain objects. */
function badValues(v, path, out) {
  if (out.length > 20) return out;
  if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(path + ' = ' + v); }
  else if (v === undefined || typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') out.push(path + ' is ' + typeof v);
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) badValues(v[i], path + '[' + i + ']', out);
  else if (v && typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== null && Object.getPrototypeOf(proto) !== null) out.push(path + ' is not a plain object');
    for (const k of Object.keys(v)) badValues(v[k], path + '.' + k, out);
  }
  return out;
}

const hashOf = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };

/** One whole run. reloadAt: tick at which the state goes through JSON and G.loadState. */
function play(G, opts) {
  const YEAR = G.C.TICKS_PER_DAY * G.C.DAYS_PER_MONTH * G.C.MONTHS_PER_YEAR;
  G.newGame({ seed: 7, sandbox: true });
  G.rides.autoService = true;      // this park hires no mechanics: keep the self-service fallback
  const info = buildPark(G);
  const guests = makeGuests(G);
  guests.install();
  const events = { researchDone: 0, award: 0, weatherChanged: 0, news: 0 };
  G.events.on('researchDone', () => { events.researchDone++; });
  G.events.on('award', () => { events.award++; });
  G.events.on('weatherChanged', () => { events.weatherChanged++; });
  let maxGuests = 0;
  for (let i = 0; i < YEAR; i++) {
    if (opts && opts.reloadAt === i) G.loadState(JSON.parse(JSON.stringify(G.state)));
    guests.tick(G.state.clock.tick);
    G.sim.step(1);
    if (i % (G.C.TICKS_PER_DAY * 3) === 0) guests.chores();
    if (G.state.park.guests > maxGuests) maxGuests = G.state.park.guests;
  }
  return { info, guests, events, maxGuests, YEAR, hash: hashOf(JSON.stringify(G.state) + guests.snapshot()) };
}

export default async function (G, t) {
  const run = play(G);
  const { info, guests, events } = run, log = guests.log, logAfterYear = JSON.stringify(log);
  const R = G.rides, P = G.paths, F = G.finance, S = G.shops;
  const car = R.get(info.car), slide = R.get(info.slide);

  // ------------------------------------------------------------- no errors
  t.eq(G.errors.count, 0, 'no reported errors: ' + G.errors.list.join(' | '));
  t.deepEq(badValues(G.state, 'state', []), [], 'no NaN, undefined or non-plain values in G.state');
  t.eq(G.state.clock.year, 2, 'a year has passed');

  // -------------------------------------------------------- module contracts
  t.ok(info.landscaping > 0, 'terrain work was booked under landscaping');
  t.ok(info.rampSlope >= 0, 'the path up the hill is a ramp');
  t.eq(info.hillPath.z, info.z + 2, 'and ends one land step higher');
  t.ok(info.sceneryGain > 30, 'scenery raised the score at the carousel: ' + info.sceneryGain);
  t.ok(car.mods.scenery > 0, 'and the ride rating knows it: ' + JSON.stringify(car.mods));
  t.eq(R.queueTiles(car).length, 2, 'carousel queue line');
  t.deepEq(R.navPoint(car), { x: info.X, y: info.Y + 8, z: info.z }, 'guests head for the street end of the queue');
  t.ok(G.nav.reachable(R.navId(car), info.X, info.Y, info.z), 'ride reachable from the gate');
  t.ok(G.nav.reachable('park.exit', info.hillPath.x, info.hillPath.y, info.hillPath.z), 'the hill path leads back out');
  for (const id of info.shops) t.ok(S.front(R.get(id)).connected, 'shop front on the street: ' + R.get(id).type);
  t.ok(G.nav.hasTarget('sells:food') && G.nav.hasTarget('sells:drink'), 'shop nav targets');

  // ------------------------------------------------------------------ guests
  t.ok(log.entered > 150, 'guests came: ' + JSON.stringify(log));
  t.ok(log.left > 100, 'and went home');
  t.eq(log.stuck, 0, 'nobody got stuck');
  t.eq(log.badSlot, 0, 'every queue slot is on a path tile');
  t.ok(log.boarded > 300 && log.exits === log.boarded - car.riders.length - slide.riders.length, 'rides: boarded = left + on board');
  t.ok(log.steppedIn > 100, 'guests step from the street onto the queue line');
  t.ok(log.sales > 100, 'shop sales');
  t.ok(log.vouchers > 0, 'ride vouchers were redeemed');
  t.eq(G.state.park.guests, [...guests.list.values()].filter((g) => g.inPark).length, 'guest count is consistent');
  t.ok(run.maxGuests >= 20 && run.maxGuests <= G.park.targetGuests() * 3 + 50, 'crowd size is plausible: ' + run.maxGuests);
  t.ok(R.stats(car).customers > 100 && R.stats(slide).customers > 50, 'both rides had customers');
  t.ok(R.stats(car).breakdowns >= 0 && !car.broken === (R.statusOf(car) !== 'broken'));

  // ------------------------------------------------------------------ ledger
  const total = {};
  for (const m of F.months()) for (const k in m.v) total[k] = (total[k] || 0) + m.v[k];
  for (const k in total) t.ok(F.categories[k], 'known ledger category: ' + k);
  const net = Object.values(total).reduce((a, b) => a + b, 0);
  t.eq(F.cash(), info.cash0 + net + G.economy.loan(), 'cash = start + ledger + loan');
  const sign = { construction: -1, landscaping: -1, land: -1, running: -1, stock: -1, interest: -1, research: -1, marketing: -1, admission: 1, rides: 1, shops: 1 };
  for (const k in sign) t.ok(total[k] * sign[k] > 0, 'ledger line ' + k + ' has the right sign: ' + total[k]);
  t.eq(total.land, -6 * G.terrain.landPrice(), 'six tiles of land');
  t.ok(total.admission <= log.entered * info.fee && total.admission > 0, 'admission income fits the visitors');
  t.eq(total.rides, R.list().reduce((a, r) => a + (R.isAttraction(r) ? R.stats(r).income : 0), 0), 'ride income = sum of the ride statistics');
  t.ok(total.shops + total.stock > 0, 'stalls sell above stock cost');
  t.near(total.interest, -52 * G.economy.weeklyInterest(), G.economy.weeklyInterest() * 2, 'a year of weekly interest');
  t.eq(total.marketing, -(2 * G.marketing.weeklyCost('adPark') + 4 * G.marketing.weeklyCost('rideFree')), 'campaign cost');
  t.ok(F.months().length >= 12, 'a ledger month per game month');

  // --------------------------------------------- park, research, weather, etc.
  const rating = G.park.rating();
  t.ok(rating > 100 && rating <= 999, 'park rating: ' + rating);
  t.ok(G.economy.parkValue() >= R.totalValue() + G.scenery.parkValue(), 'park value covers rides and scenery');
  t.ok(R.totalValue() > 0 && G.scenery.parkValue() > 0);
  t.ok(events.researchDone >= 2, 'research invented things: ' + events.researchDone);
  t.ok(G.research.known().length > 0 && G.research.pending().length > 0);
  const k = G.research.known()[0];
  t.ok(G.content.available(k.kind, k.id), 'an invention is offered by the content registry');
  t.ok(events.weatherChanged > 20, 'weather changed over the year');
  t.eq(G.marketing.active().length, 0, 'campaigns ended');
  t.ok(G.park.history().rating.length > 100 && G.economy.history().cash.length >= 50, 'history for the graphs');
  t.ok(P.itemStats().total === 3, 'path furniture survived');

  // ------------------------------------------------------- JSON round trip
  const json = JSON.stringify(G.state);
  t.eq(JSON.stringify(JSON.parse(json)), json, 'state is stable through JSON');
  const text = G.save.serialize();
  G.save.load(text);
  t.eq(JSON.stringify(G.state), json, 'save and load restore the same state');
  t.eq(G.errors.count, 0, 'loading reports no errors');
  t.deepEq(R.navPoint(R.get(info.car)), { x: info.X, y: info.Y + 8, z: info.z }, 'ride access is intact after loading');
  t.ok(G.nav.reachable(R.navId(R.get(info.car)), info.X, info.Y, info.z), 'nav targets are registered again after loading');

  // ------------------------------------- what the staff module will build on
  {
    const ride = R.get(info.car), SC = G.scenery;
    R.autoService = false;
    if (ride.broken) R.fix(ride);
    t.ok(R.breakDown(ride, 'drive'), 'break the carousel');
    const job = R.jobs().find((j) => j.ride === ride.id);
    t.ok(job && job.job === 'repair' && job.mech === 0, 'a broken ride posts a repair job');
    t.ok(P.at(job.x, job.y, job.z), 'at a path tile');
    t.ok(G.nav.connected(info.X, info.Y, info.z, job.x, job.y, job.z), 'which a mechanic can reach from the gate');
    R.claim(ride, 77);
    t.eq(R.jobs().find((j) => j.ride === ride.id).mech, 77, 'claimed');
    const ticks = R.startRepair(ride, 77);
    t.ok(ticks > 0 && ride.broken, 'repair takes time');
    G.sim.step(ticks + 30);      // repairs complete on the 30-tick slow update
    t.ok(!ride.broken, 'and the ride works again');
    R.autoService = true;
    t.ok(P.addLitter(info.X, info.Y + 6, undefined, 'litter') && P.dirtyTiles().some((d) => d.x === info.X && d.y === info.Y + 6), 'litter is listed for the handymen');
    t.ok(P.clean(info.X, info.Y + 6) > 0 && P.dirt(info.X, info.Y + 6) === 0, 'and can be swept');
    const bed = SC.gardens()[0];
    bed.el.w = 10;
    const thirsty = SC.nearestThirsty(info.X, info.Y + 8, 20);
    t.ok(thirsty && thirsty.el === bed.el, 'a dry flower bed is found for the gardeners');
    t.ok(SC.water(bed.el, bed.x, bed.y) && bed.el.w === 100, 'and can be watered');
  }

  // ------------------------------------------------------------ determinism
  const again = play(t.fresh());
  t.eq(again.hash, run.hash, 'same seed and commands give the same state');
  const G3 = t.fresh(), reloaded = play(G3, { reloadAt: Math.floor(run.YEAR * 0.45) });
  t.eq(G3.errors.count, 0);
  t.eq(JSON.stringify(reloaded.guests.log), logAfterYear, 'saving and loading half way changes nothing for the guests');
  t.eq(reloaded.hash, run.hash, 'saving and loading half way changes nothing');

  // ------------------- a ride kind plugged in from outside (tracked rides later)
  {
    const H = t.fresh(), R4 = H.rides, P4 = H.paths;
    R4.defineType({ id: 't.loop', kind: 'tracked', category: 'coaster', nameKey: 'ride.el', descKey: 'ride.el', cost: 100000, runCost: 2000, research: { category: 'coaster', tier: 1 } });
    R4.registerKind('tracked', {
      attraction: true,
      create(ride) { ride.train = { at: 0, moving: false }; },
      capacity() { return 4; },
      cycleTicks() { return 120; },
      baseRatings() { return { excitement: 6, intensity: 5, nausea: 3 }; },
      hutSpots(ride, role) { return [{ x: ride.x + (role === 'exit' ? 1 : 0), y: ride.y + 1, dir: 2, z: ride.z }]; },
      tick(ride, tick) {
        if (ride.status !== 'open' || ride.broken) return;
        const tr = ride.train;
        if (!tr.moving) {
          while (ride.riders.length < 4 && R4.boardNext(ride)) { /* next */ }
          if (ride.riders.length) { tr.moving = true; tr.at = tick; }
        } else if (tick - tr.at >= 100) { R4.releaseAll(ride, 'done'); tr.moving = false; }
      },
    });
    H.newGame({ seed: 7, sandbox: true });
    const e = P4.entrances()[0];
    t.ok(H.research.pending().some((k) => k.id === 't.loop'), 'research picks up the new type');
    t.ok(!H.content.available('ride', 't.loop'), 'which is not invented yet');
    const ride = R4.create('t.loop', { x: e.x + 2, y: e.y + 1, w: 2, h: 1, dir: 0, z: e.z, cost: 100000 });
    t.eq(R4.setStatus({ id: ride.id, status: 'open' }).err, 'ride.err.noEntrance', 'needs its huts like any ride');
    t.ok(R4.placeHut({ id: ride.id, role: 'entrance', x: e.x + 2, y: e.y + 2 }).ok, 'entrance at the spot the kind offers');
    t.eq(R4.placeHut({ id: ride.id, role: 'exit', x: e.x + 2, y: e.y + 2 }).err, 'ride.err.hutSpot', 'not elsewhere');
    t.ok(R4.placeHut({ id: ride.id, role: 'exit', x: e.x + 3, y: e.y + 2 }).ok, 'exit');
    for (let x = e.x + 1; x <= e.x + 3; x++) t.ok(P4.place({ x, y: e.y + 3, style: 'tarmac' }).ok, 'path ' + x);
    t.ok(R4.setPrice({ id: ride.id, price: 300 }).ok && R4.setStatus({ id: ride.id, status: 'open' }).ok, 'opens');
    t.deepEq(R4.computeRatings(ride) && [ride.ratings.excitement > 5, ride.ratings.intensity > 3], [true, true], 'ratings come from the kind');
    t.deepEq(R4.navPoint(ride), { x: e.x + 2, y: e.y + 3, z: e.z }, 'guests are sent to its entrance');
    for (let g = 1; g <= 4; g++) t.ok(R4.join(ride, g).ok, 'guest ' + g + ' joins');
    t.eq(R4.join(ride, 5).err, 'ride.err.queueFull', 'four guests without a queue line');
    H.sim.step(150);
    t.eq(R4.stats(ride).customers, 4, 'the kind boards and releases through the framework');
    t.eq(ride.riders.length, 0);
    t.eq(H.finance.current().v.rides, 4 * 300, 'ticket income booked');
    t.ok(H.economy.assetValue(ride) > 0 && H.economy.parkValue() >= H.economy.assetValue(ride), 'counts towards the park value once it has had customers');
    t.ok(R4.demolish({ id: ride.id }).ok && R4.list().length === 0 && !H.map.findElement(e.x + 2, e.y + 2, 'ride.hut'), 'demolished with its huts');
    t.eq(H.errors.count, 0, 'no errors with a foreign kind: ' + H.errors.list.join(' | '));

    // ------------- generated landscapes take a gate at the plaza (scenario recipe)
    for (const style of H.mapgen.STYLES) {
      const plan = H.mapgen.plan({ style, flora: 1 });
      let gate = null;
      H.newGame({ seed: 3, mapSize: 64, sandbox: false, scenario: {
        entrance: 'none', pricing: 'gate', loan: 1000000, maxLoan: 2500000, generator: plan.generator,
        setup() { gate = P4.installEntrance(plan.entrance()); plan.setup(); },
      } });
      t.ok(gate && gate.ok, style + ': gate at the plaza');
      const en = P4.entrances();
      t.eq(en.length, 1, style + ': one gate');
      t.ok(Math.abs(en[0].x - plan.info.plaza.x) <= 1 && en[0].dir === 0, style + ': on the south side');
      t.ok(P4.spawnPoints().length >= 1 && H.nav.reachable('park.exit', en[0].x, en[0].y, en[0].z), style + ': a road to the map edge');
      t.ok(H.scenery.totals().score > 0, style + ': vegetation planted');
      t.ok(!H.park.canChargeRides() && H.economy.loan() === 1000000, style + ': scenario terms applied');
      H.sim.step(300);
      t.eq(H.errors.count, 0, style + ': runs clean');
    }
  }
}
