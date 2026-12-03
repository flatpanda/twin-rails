// Regression tests of the sim-balance pass: the remaining findings of the sim
// and journey reviews (marketing targets, bench refund, forced closures, the
// path tool on water) and the rules added for guest mood, word of mouth and
// demand. Each block names what it pins down.
import { loadSim } from './harness.mjs';

const DAY = 75;
const must = (r, what) => { if (!r || !r.ok) throw new Error(what + ': ' + (r && r.err)); return r; };
const FREE = { free: true, unlocked: true };

/** A flat 64 x 64 sandbox park: rows 0 to 5 are outside, the gate is at (33, 5) and opens south. */
function flatPark(G, seed, stub) {
  G.newGame({ seed, mapSize: 64, generator: G.mapgen.flat, sandbox: true, scenario: { entrance: 'none' } });
  const M = G.map;
  for (let y = 0; y < 6; y++) for (let x = 0; x < M.W; x++) M.own[y * M.W + x] = G.C.OWN_NONE;
  must(G.paths.installEntrance({ x: 33, y: 5, dir: 2, stub: stub === undefined ? 3 : stub }), 'entrance');
  return G.paths.entrances()[0];
}
const lay = (G, x, y) => { if (!G.paths.at(x, y)) must(G.paths.place({ x, y, style: 'tarmac' }, FREE), 'path ' + x + ',' + y); };
/** A flat ride with both huts on free spots, a footpath tile in front of each, open. */
function openRide(G, type, x, y) {
  const R = G.rides, M = G.map, ride = R.get(must(R.build({ type, x, y, dir: 0 }, FREE), type).id);
  for (const role of ['entrance', 'exit']) {
    const spot = R.hutSpots(ride, role).find((sp) => !M.elementsAt(sp.x, sp.y).length);
    must(R.placeHut({ id: ride.id, role, x: spot.x, y: spot.y }, FREE), role);
    lay(G, spot.x + G.DX[spot.dir], spot.y + G.DY[spot.dir]);
  }
  must(R.setStatus({ id: ride.id, status: 'open' }), 'open');
  return ride;
}

/**
 * A flat ride east of the street on column sx, open: the entrance on its first row with `gap`
 * queue tiles to the street, the exit on its last row with a footpath to the street.
 */
function rideBy(G, type, sx, y, gap = 2) {
  const R = G.rides, ride = R.get(must(R.build({ type, x: sx + gap + 2, y, dir: 0 }, FREE), type).id), top = y + ride.h - 1;
  must(R.placeHut({ id: ride.id, role: 'entrance', x: sx + gap + 1, y, dir: 3 }, FREE), 'entrance of ' + type);
  must(R.placeHut({ id: ride.id, role: 'exit', x: sx + gap + 1, y: top, dir: 3 }, FREE), 'exit of ' + type);
  for (let k = 1; k <= gap; k++) {
    must(G.paths.place({ x: sx + k, y, style: 'queueBlue', from: 3 }, FREE), 'queue');
    lay(G, sx + k, top);
  }
  // (the tests below were measured with tickets at the fair price, whatever a new ride starts at)
  if (G.park.canChargeRides()) must(R.setPrice({ id: ride.id, price: R.fairPrice(ride) }), 'price of ' + type);
  must(R.setStatus({ id: ride.id, status: 'open' }), 'open ' + type);
  return ride;
}
/** A street from the gate `n` tiles into the park. */
function streetFrom(G, gate, n) { for (let y = gate.y + 1; y <= gate.y + n; y++) lay(G, gate.x, y); }

export default async function (G, t) {
  const R = G.rides, MK = G.marketing;

  // ---- review-sim 7: a ride campaign needs a ride, and ends with it
  {
    flatPark(G, 31);
    G.park.setOpen(false);
    G.finance.setCash(5000000);
    const ride = openRide(G, 'carousel', 20, 20), other = openRide(G, 'cups', 40, 20);
    const stall = R.get(must(R.build({ type: 'burgerBar', x: 30, y: 30, dir: 0 }, FREE), 'stall').id);
    const cash = G.finance.cash();
    for (const type of ['adRide', 'rideFree']) {
      const r = MK.start({ type, weeks: 2, target: stall.id });
      t.ok(!r.ok && r.err === 'mkt.err.needRide', type + ' refuses a stall: ' + JSON.stringify(r).slice(0, 80));
      t.ok(!MK.start({ type, weeks: 2, target: 424242 }).ok, type + ' refuses an id that is no ride');
    }
    t.eq(G.finance.cash(), cash, 'nothing was charged');
    must(MK.start({ type: 'adRide', weeks: 8, target: ride.id }), 'ad');
    must(MK.start({ type: 'rideFree', weeks: 8, target: ride.id }), 'vouchers');
    must(MK.start({ type: 'adPark', weeks: 8 }), 'park ad');
    t.eq(MK.active().length, 3);
    t.eq(MK.advertisedRide(), ride.id);
    const boost = MK.demandBoost();
    must(R.demolish({ id: other.id }, FREE), 'demolish another ride');
    t.eq(MK.active().length, 3, 'somebody else’s ride does not matter');
    must(R.demolish({ id: ride.id }, FREE), 'demolish the advertised ride');
    t.deepEq(MK.active().map((c) => c.type), ['adPark'], 'both campaigns for the ride ended with it');
    t.eq(MK.advertisedRide(), null, 'no ride is advertised any more');
    t.ok(MK.demandBoost() < boost && Math.abs(MK.demandBoost() - MK.TYPES.adPark.boost) < 1e-9, 'their demand boost is gone');
    for (let i = 0; i < 200; i++) { const v = MK.rollVoucher(); t.ok(!v || v.target !== ride.id, 'no voucher for the ride that is gone'); if (v) break; }
    const news = G.news.items().filter((n) => n.key === 'mkt.news.rideGone');
    t.eq(news.length, 2, 'the player is told, once per campaign');
    for (const lang of ['en', 'zh']) {
      G.i18n.setLang(lang);
      const text = G.news.text(news[0]);
      t.ok(text && text.indexOf('{') < 0 && text.indexOf('mkt.') < 0, lang + ' text: ' + text);
    }
    G.i18n.setLang('en');
    G.sim.step(3 * DAY);
    t.deepEq(G.errors.list, [], 'no errors');
  }

  // ---- review-sim 8: a smashed bench is worth nothing, whichever way it is removed
  {
    const gate = flatPark(G, 32), P = G.paths, x = gate.x, y = gate.y + 2;
    G.park.setOpen(false);
    const path = G.content.get('path', P.at(x, y).style).cost, bench = G.content.get('pathItem', 'bench').cost;
    must(P.placeItem({ x, y, item: 'bench' }, FREE), 'bench');
    t.eq(P.removeItem({ x, y }, { test: true }).cost, -bench / 2, 'a whole bench: half its price back');
    t.eq(P.remove({ x, y }, { test: true }).cost, -(path + bench) / 2, 'with the path tile: half of both');
    t.ok(P.breakItem(x, y), 'vandalised');
    t.eq(P.removeItem({ x, y }, { test: true }).cost, 0, 'a smashed bench: nothing');
    t.eq(P.remove({ x, y }, { test: true }).cost, -path / 2, 'and nothing for it when the tile goes either');
    const cash = G.finance.cash();
    must(P.remove({ x, y }), 'remove');
    t.eq(G.finance.cash() - cash, path / 2, 'the refund paid is that of the path alone');
  }

  // ---- review-journey 2: on water the path tool says water, whatever the lake bed looks like
  {
    flatPark(G, 33);
    const M = G.map, P = G.paths;
    // a pond over a bed with every kind of slope: a graded pit around (41, 41), filled to the brim
    const z = M.maxZ(38, 38);
    must(G.terrain.adjust({ x: 41, y: 41, size: 1, delta: -1, mode: 'hill' }, FREE), 'dig');
    for (let yy = 40; yy <= 42; yy++) for (let xx = 40; xx <= 42; xx++) M.setWater(xx, yy, z, { force: true, ignoreOwnership: true });
    const seen = {};
    let wet = 0;
    for (let yy = 40; yy <= 42; yy++) for (let xx = 40; xx <= 42; xx++) {
      if (!M.waterZ(xx, yy)) continue;
      wet++;
      const r = P.place({ x: xx, y: yy, style: 'tarmac' }, { test: true });
      seen[M.slope[yy * M.W + xx]] = 1;
      t.ok(!r.ok && r.err === 'err.water', 'water tile ' + xx + ',' + yy + ' (slope code ' + M.slope[yy * M.W + xx] + '): ' + r.err);
    }
    t.eq(wet, 9, 'the whole pit is under water');
    t.ok(Object.keys(seen).length >= 5, 'its bed is flat, evenly sloped and uneven: slope codes ' + Object.keys(seen));
    const dry = P.place({ x: 20, y: 20, style: 'tarmac' }, { test: true });
    t.ok(dry.ok, 'dry level land takes a path');
  }

  // ---- review-sim 11 (rides): no ride, no fare: closing a ride on riders who have just paid gives the money back
  {
    const gate = flatPark(G, 34, 12), GU = G.guests, F = G.finance;
    G.park.setEntryFee({ fee: 0 });
    G.rides.autoService = true;
    streetFrom(G, gate, 12);
    const ride = rideBy(G, 'carousel', gate.x, gate.y + 5, 1);
    must(R.setPrice({ id: ride.id, price: 150 }), 'price');
    const spent = () => GU.totals().spent, rideLedger = () => F.months().reduce((a, m) => a + (m.v.rides || 0), 0);
    for (let k = 0; k < 16; k++) GU.spawnAt(gate.x, gate.y + 3 + (k % 6));
    let n = 0;
    for (; n < 1500 && !(ride.ph === 'load' && ride.riders.length >= 2); n++) G.sim.step(1);
    t.ok(ride.ph === 'load' && ride.riders.length >= 2, 'guests have boarded and paid, the ride has not started: ' + ride.riders.length + ' after ' + n + ' ticks');
    const riders = ride.riders.map((id) => GU.get(id));
    t.ok(riders.every((g) => g.sp[GU.CAT.RIDES] === 150 && g.cash === g.c0 - 150), 'each paid his $1.50');
    t.eq(rideLedger(), 150 * riders.length); t.eq(R.stats(ride).income, 150 * riders.length); t.eq(R.stats(ride).customers, riders.length);
    must(R.setStatus({ id: ride.id, status: 'closed' }), 'close');
    G.sim.step(40);
    t.eq(ride.riders.length, 0, 'everybody is let off');
    t.ok(riders.every((g) => g.sp[GU.CAT.RIDES] === 0 && g.cash === g.c0), 'and has his money back');
    t.ok(riders.every((g) => g.th.some((th) => th[0] === 'rideShut' && th[1] === ride.id) && g.nr === 0), 'they know why, and have not had the ride');
    t.eq(rideLedger(), 0, 'the ledger shows no ride income'); t.eq(R.stats(ride).income, 0); t.eq(R.stats(ride).customers, 0, 'nor does the ride');
    t.eq(spent(), 0, 'guest spending and park income still agree');
    // reopened: a ride that runs its course is paid for and stays paid
    must(R.setStatus({ id: ride.id, status: 'open' }), 'open');
    for (n = 0; n < 3000 && !(GU.totals().rides >= 2); n++) G.sim.step(1);
    t.ok(GU.totals().rides >= 2, 'the ride runs with riders: ' + GU.totals().rides);
    t.ok(rideLedger() >= 300 && rideLedger() === R.stats(ride).income && rideLedger() === spent(), 'and earns its fares: ' + rideLedger());
    // a breakdown that lets riders off: the same rule
    for (n = 0; n < 3000 && !(ride.ph === 'load' && ride.riders.length >= 1); n++) G.sim.step(1);
    const before = rideLedger(), on = ride.riders.length;
    t.ok(on >= 1 && R.breakDown(ride, 'drive'), 'broken down with ' + on + ' riders aboard');
    G.sim.step(40);
    t.eq(ride.riders.length, 0); t.eq(rideLedger(), before - 150 * on, 'their fares go back as well');
    t.deepEq(G.errors.list, [], 'no errors');
  }

  // ---- review-sim 11 (park): a guest sent home early gets the unused part of his ticket back and tells his friends
  {
    const gate = flatPark(G, 35, 12), GU = G.guests, F = G.finance, P = G.park;
    G.rides.autoService = true;
    streetFrom(G, gate, 14);
    rideBy(G, 'carousel', gate.x, gate.y + 4); rideBy(G, 'cups', gate.x, gate.y + 9);
    must(P.setEntryFee({ fee: 300 }), 'fee');
    G.sim.step(25 * DAY);
    const inside = GU.list().filter((g) => g.in && g.s !== GU.ST.LEAVE);
    t.ok(inside.length >= 4, 'paying guests in the park: ' + inside.length);
    t.ok(inside.every((g) => g.sp[GU.CAT.ENTRY] === 300), 'each paid $3 at the gate');
    const adm = () => F.months().reduce((a, m) => a + (m.v.admission || 0), 0), adm0 = adm(), income0 = P.stats().admissionIncome, word0 = P.wordOfMouth();
    t.eq(adm0, income0);
    const now = G.state.clock.tick, share = (g, at) => Math.max(0, 1 - (at - g.t0) / g.stay);
    P.setOpen(false);
    let waited = 0;                                            // walkers notice within 64 ticks, riders when they get off
    for (; waited < 2000 && inside.some((g) => g.s !== GU.ST.LEAVE && g.s !== GU.ST.GONE); waited++) G.sim.step(1);
    t.ok(inside.every((g) => g.s === GU.ST.LEAVE || g.s === GU.ST.GONE), 'everybody is on his way out after ' + waited + ' ticks');
    let back = 0;
    for (const g of inside) {
      const got = 300 - g.sp[GU.CAT.ENTRY], most = Math.floor(300 * share(g, now) / 10) * 10, least = Math.floor(300 * share(g, now + waited) / 10) * 10;
      back += got;
      t.ok(got >= least && got <= most && got % 10 === 0, 'the unused part of the ticket: $' + got / 100 + ' (between $' + least / 100 + ' and $' + most / 100 + ')');
      t.eq(g.cash, g.c0 - g.sp.reduce((a, b) => a + b, 0), 'his purse adds up');
    }
    t.ok(back > 0); t.eq(GU.totals().refunded, back, 'the refunds are counted');
    t.eq(adm(), adm0 - back, 'and come off the admission income'); t.eq(P.stats().admissionIncome, income0 - back);
    t.ok(inside.every((g) => g.s === GU.ST.GONE || g.th.some((th) => th[0] === 'closed')), 'they know the park closed on them');
    t.ok(P.wordOfMouth() < word0 - 0.04, 'and the park has a worse name for it: ' + word0 + ' -> ' + P.wordOfMouth());
    t.deepEq(G.errors.list, [], 'no errors');
  }

  // ---- a gate nobody can get past costs the park its name: rating and demand, not just the day's takings
  {
    const gate = flatPark(G, 36, 12), GU = G.guests, P = G.park;
    G.rides.autoService = true;
    streetFrom(G, gate, 18);
    rideBy(G, 'carousel', gate.x, gate.y + 4); rideBy(G, 'cups', gate.x, gate.y + 9); rideBy(G, 'ship', gate.x, gate.y + 14);
    P.setEntryFee({ fee: 0 });
    G.sim.step(30 * DAY);
    const target0 = P.targetGuests(), word0 = P.wordOfMouth();
    t.ok(P.guests() >= 15 && target0 >= 30, 'a going concern: ' + P.guests() + ' guests, drawing ' + target0);
    must(G.paths.remove({ x: gate.x, y: gate.y + 1 }, FREE), 'cut the street behind the gate');
    const turned0 = GU.totals().why.noWayIn | 0;
    let leaked = 0;
    for (let k = 0; k < 40 * 3; k++) {
      G.sim.step(DAY / 3);
      for (const g of GU.list()) if (g.in && g.s !== GU.ST.LEAVE && !G.map.isOwned(Math.floor(g.x), Math.floor(g.y))) leaked++;
    }
    t.eq(leaked, 0, 'the guests inside stay inside: nobody strolls out over the gap');
    const turned = (GU.totals().why.noWayIn | 0) - turned0;
    t.ok(turned >= 10, 'arrivals are turned away: ' + turned);
    t.ok(P.wordOfMouth() < 0.35 && P.wordOfMouth() < word0 - 0.2, 'word gets round: ' + word0 + ' -> ' + P.wordOfMouth());
    const inputs = P.inputs(), fair = P.computeRating(Object.assign({}, inputs, { reputation: P.WORD_NEUTRAL }));
    t.ok(P.targetRating() <= fair - 30, 'the rating suffers: ' + P.targetRating() + ' against ' + fair + ' with a clean name');
    t.ok(P.demand().factors.word < 0.75 && P.targetGuests() < 0.6 * target0, 'and far fewer people set out for the park: ' + P.targetGuests() + ' against ' + target0);
    // the guests inside still get out: over the one tile of grass and through the gate, nobody is lost
    const insideNow = GU.list().filter((g) => g.in && !GU.isHidden(g)).slice(0, 6);
    for (const g of insideNow) GU.sendHome(g, 'home');
    for (let k = 0; k < 2500 && insideNow.some((g) => g.s !== GU.ST.GONE); k++) G.sim.step(1);
    t.ok(insideNow.length >= 3 && insideNow.every((g) => g.s === GU.ST.GONE), 'guests inside walk out past the cut: ' + insideNow.length);
    t.eq(GU.totals().why.lost | 0, 0, 'none of them was lost');
    t.deepEq(G.errors.list, [], 'no errors');
  }

  // ---- leaving guests whose way out is cut: across a short gap on foot, round by the gate when it is too wide
  {
    const gate = flatPark(G, 37, 3), GU = G.guests, P = G.paths, M = G.map, x = gate.x;
    G.park.setOpen(false);
    G.state.park.open = true;                                  // no arrivals, but nobody is sent home either
    for (let y = gate.y + 1; y <= gate.y + 40; y++) lay(G, x, y);
    const far = [gate.y + 30, gate.y + 33, gate.y + 36, gate.y + 39].map((y) => GU.spawnAt(x, y));
    for (let y = gate.y + 10; y <= gate.y + 12; y++) must(P.remove({ x, y }, FREE), 'cut');      // three tiles of grass
    for (const g of far) GU.sendHome(g, 'home');
    let offStreet = 0;
    for (let k = 0; k < 2600 && far.some((g) => g.s !== GU.ST.GONE); k++) {
      G.sim.step(1);
      for (const g of far) if (g.s !== GU.ST.GONE && Math.floor(g.x) !== x) offStreet++;
    }
    t.ok(far.every((g) => g.s === GU.ST.GONE), 'all four walked out of the park');
    t.eq(offStreet, 0, 'straight over the gap, not round about');
    t.eq(GU.totals().why.lost | 0, 0, 'nobody was lost');
    // A gap wider than that. (Until stage 5a each was put at the gate after forty steps up and down the
    // stub, counted as lost. Nobody is carried now: they look about for a while, then cross the lawn.)
    const stuck = [gate.y + 30, gate.y + 34, gate.y + 38].map((y) => GU.spawnAt(x, y));
    for (let y = gate.y + 8; y <= gate.y + 24; y++) if (P.at(x, y)) must(P.remove({ x, y }, FREE), 'cut wide');
    for (const g of stuck) GU.sendHome(g, 'home');
    let onGrass = 0, jump = 0, lost = 0;
    const was = stuck.map((g) => ({ x: g.x, y: g.y }));
    for (let k = 0; k < 6000 && stuck.some((g) => g.s !== GU.ST.GONE); k++) {
      G.sim.step(1);
      stuck.forEach((g, i) => {
        if (g.s === GU.ST.GONE) return;
        jump = Math.max(jump, Math.abs(g.x - was[i].x) + Math.abs(g.y - was[i].y));
        was[i].x = g.x; was[i].y = g.y;
        if (M.isOwned(Math.floor(g.x), Math.floor(g.y)) && !P.at(Math.floor(g.x), Math.floor(g.y))) onGrass++;
        if (g.th.some((th) => th[0] === 'lost') && !g.saidLost) { g.saidLost = 1; lost++; }
      });
    }
    t.ok(stuck.every((g) => g.s === GU.ST.GONE), 'the three behind the wide gap are gone in the end');
    t.ok(jump < 0.5, 'on foot every step of the way: the longest step was ' + jump.toFixed(2) + ' tiles');
    t.ok(onGrass >= 3 * 17 * 10 && onGrass < 3 * 17 * 60, 'straight across the seventeen tiles of lawn: ' + onGrass + ' ticks on grass');
    t.eq(lost, 3, 'each of them thinking he is lost');
    t.eq(GU.totals().why.lost | 0, 0, 'but none is counted as a guest who never found the way out');
    t.deepEq(G.errors.list, [], 'no errors');
  }

  // ---- mood: dirt, nothing to do and broken rides cost happiness; a park with things to do keeps it
  {
    const mean = (list) => list.reduce((a, g) => a + g.hap, 0) / list.length;
    const street = (H, seed, dirty, rides) => {
      const gate = flatPark(H, seed, 3);
      H.park.setOpen(false); H.state.park.open = true;
      H.rides.autoService = true;
      H.park.setEntryFee({ fee: 0 });
      streetFrom(H, gate, 24);
      if (dirty) for (let y = gate.y + 2; y <= gate.y + 24; y++) for (let k = 0; k < 2; k++) H.paths.addLitter(gate.x, y, H.paths.at(gate.x, y).z, 'litter');
      if (rides) for (const [type, dy] of [['carousel', 5], ['cups', 11], ['slide', 17]]) must(H.rides.setPrice({ id: rideBy(H, type, gate.x, gate.y + dy, 3).id, price: 50 }), 'price');
      const list = [];
      for (let k = 0; k < 24; k++) { const g = H.guests.spawnAt(gate.x, gate.y + 2 + k % 20); g.hap = 62; g.hun = g.thi = g.bat = 0; g.stay = 99999; list.push(g); }
      return list;
    };
    const A = loadSim({ quiet: true }).G, B = loadSim({ quiet: true }).G, C = loadSim({ quiet: true }).G;
    const clean = street(A, 41, false, true), filthy = street(B, 41, true, true), empty = street(C, 41, false, false);
    for (const H of [A, B, C]) H.sim.step(1500);
    t.ok(mean(clean) >= 62, 'three rides and a clean street: guests are no less happy than they came: ' + mean(clean).toFixed(1));
    t.ok(mean(filthy) <= mean(clean) - 5, 'the same park under litter: ' + mean(filthy).toFixed(1));
    t.ok(B.guests.list().filter((g) => g.th.some((th) => th[0] === 'litter')).length >= 18, 'and they say why');
    t.ok(mean(empty) <= 62 - 2 && mean(empty) <= mean(clean) - 6, 'a street with nothing on it is dull: ' + mean(empty).toFixed(1));
    t.ok(C.guests.list().some((g) => g.th.some((th) => th[0] === 'bored')), 'bored');
    t.ok(A.guests.totals().rides >= 12, 'the guests of the first park rode: ' + A.guests.totals().rides);
    // left to it, the dull park loses its guests early and gets a bad name; the dirty one stays the unhappier of the two with rides
    for (let k = 0; k < 9; k++) for (const H of [A, B, C]) {      // (there are no stalls: needs are kept out of it)
      for (const g of H.guests.list()) g.hun = g.thi = g.bat = 0;
      H.sim.step(500);
    }
    const leftEarly = (H) => (H.guests.totals().why.unhappy | 0);
    t.ok(leftEarly(C) >= 20 && leftEarly(A) <= 6, 'guests walk out of the dull park: ' + [leftEarly(A), leftEarly(B), leftEarly(C)]);
    t.ok(C.park.wordOfMouth() < 0.4 && C.park.wordOfMouth() < A.park.wordOfMouth() - 0.1, 'and talk: ' + [A.park.wordOfMouth(), C.park.wordOfMouth()]);
    t.ok(mean(B.guests.list()) <= mean(A.guests.list()) - 4 && leftEarly(B) >= leftEarly(A), 'the dirty park stays the unhappier one: ' + mean(B.guests.list()).toFixed(1) + ' against ' + mean(A.guests.list()).toFixed(1));
    // a broken ride: walking up to it is a let-down
    const D = loadSim({ quiet: true }).G, hopeful = street(D, 41, false, true);
    D.rides.autoService = false;
    for (const r of D.rides.list()) D.rides.breakDown(r);
    D.sim.step(1500);
    t.ok(mean(hopeful) <= mean(clean) - 8 && D.guests.totals().rides === undefined, 'nothing runs, and it shows: ' + mean(hopeful).toFixed(1));
    t.ok(D.guests.list().some((g) => g.th.some((th) => th[0] === 'rideBroke')), 'they see the rides standing still');
    for (const H of [A, B, C, D]) t.deepEq(H.errors.list, [], 'no errors');
    for (const lang of ['en', 'zh']) { G.i18n.setLang(lang); t.ok(G.t('guest.th.bored') !== 'guest.th.bored', lang + ' string for bored'); }
    G.i18n.setLang('en');
  }

  // ---- lost in a maze of paths: forty guests sent home from the far end of 233 tiles of winding footpath
  // with blind stubs, of the same land laid out as streets and blocks, and of the maze with a park map each
  {
    const through = (kind, map) => {
      const H = t.fresh(), GU = H.guests, P = H.paths;
      flatPark(H, 21, 3);
      const rows = [9, 12, 15, 18, 21, 24, 27, 30];
      for (let y = 6; y <= 9; y++) lay(H, 33, y);
      if (kind === 'maze') {
        rows.forEach((y, k) => {
          for (let x = 10; x <= 40; x++) lay(H, x, y);
          if (k < rows.length - 1) {
            const end = k % 2 ? 40 : 10;                        // the rows hang together at alternate ends
            lay(H, end, y + 1); lay(H, end, y + 2);
            for (let x = 13; x <= 37; x += 3) lay(H, x, y + 1);       // blind stubs: a fork every three tiles
          }
        });
      } else {
        for (const y of rows) for (let x = 10; x <= 40; x++) lay(H, x, y);
        for (let x = 10; x <= 40; x += 6) for (let y = 9; y <= 30; y++) lay(H, x, y);
        for (let y = 9; y <= 30; y++) lay(H, 33, y);
      }
      H.park.setOpen(false);
      H.state.park.open = true;                                 // no arrivals, nobody sent home
      const from = kind === 'maze' ? { x: 10, y: 30 } : { x: 40, y: 30 }, walk = H.nav.dist('park.entrance', from.x, from.y);
      const gs = [];
      for (let i = 0; i < 40; i++) { const g = GU.spawnAt(from.x, from.y); if (map) g.inv.map = 1; gs.push(g); }
      for (const g of gs) GU.sendHome(g, 'home');
      const said = new Set();
      let most = 0, ticks = 0, input = 0;
      while (gs.some((g) => g.s !== GU.ST.GONE) && ticks < 20000) {
        H.sim.step(16); ticks += 16;
        GU.refresh();
        input = Math.max(input, H.park.input('lost'));          // (what the rating and the advisor see: these forty and whoever else is in the park)
        most = Math.max(most, gs.filter((g) => g.in && g.lo >= 4).length);
        for (const g of gs) if (g.th.some((th) => th[0] === 'lost')) said.add(g.id);
      }
      t.deepEq(H.errors.list, [], 'no errors');
      return { walk, ticks, most, said: said.size, out: gs.filter((g) => g.s === GU.ST.GONE).length, lostHome: GU.totals().why.lost | 0, input };
    };
    const maze = through('maze', false), streets = through('streets', false), mapped = through('maze', true);
    t.ok(maze.walk > 200 && streets.walk < 60, 'the way to the gate: ' + maze.walk + ' tiles through the maze, ' + streets.walk + ' by the streets');
    t.eq(maze.out, 40, 'everybody gets out of the maze in the end (' + maze.ticks + ' ticks)');
    t.ok(maze.said >= 20, 'most of them having thought "I am lost": ' + maze.said);
    t.ok(maze.most >= 4 && maze.input >= maze.most, 'several at a time, enough for the advisor (3 guests and one in twenty): ' + maze.most + ' of 40');
    t.eq(maze.lostHome, 0, 'none of them is a guest who never found the way');
    t.deepEq([streets.out, streets.said, streets.most], [40, 0, 0], 'in streets and blocks nobody loses his way');
    t.deepEq([mapped.out, mapped.said, mapped.most], [40, 0, 0], 'nor does anybody with a park map');
    t.ok(mapped.ticks < maze.ticks, 'who is out sooner: ' + mapped.ticks + ' against ' + maze.ticks + ' ticks');
  }
}
