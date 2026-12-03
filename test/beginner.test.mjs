// The first scenario played as a careful beginner plays it (the play of the stage 6 verification):
// a street, three rides and three stalls on opening day, a handyman and a mechanic, then one thing a
// month when the cash covers it with $1,500 to spare; no loan, no scenery, every price as the game
// set it, a second handyman only when the sixth ride stands. The target of `meadow` is set against
// this play: it must win with room to spare, and the same opening day left to itself must lose.
// Also: what G.park.ratingParts and ratingAdvice say about such a park (the advisor chip reads them).
import { loadSim } from './harness.mjs';

function careful(G, opt) {
  const o = opt || {};
  if (!G.scenarios.start('meadow', { force: true, quiet: true }).ok) throw new Error('meadow does not start');
  const e = G.paths.entrances()[0], b = new G.scenarios.Builder(e, {}), q = { gap: 3 }, R = G.rides;
  const attractions = () => R.list().filter(R.isAttraction);
  b.street(0, 1, 0, 30);
  b.ride('carousel', -1, 3, q); b.design('chalkSquares', 9, {}); b.ride('cups', 1, 4, q);
  b.shop('burgerBar', 1, 8); b.shop('sodaStand', -1, 8); b.shop('restroom', 1, 9);
  b.furnish(0, 2, 0, 12, 3);
  if (o.staff !== false) for (const type of ['handyman', 'mechanic']) G.staff.hire({ type });
  const plan = [['ride', 'swing', -1, 14], ['shop', 'iceCreamStall', 1, 13], ['design', 'pebbleRun', 20], ['ride', 'ferris', 1, 16], ['shop', 'infoKiosk', -1, 13],
    ['ride', 'ship', -1, 24], ['ride', 'slide', 1, 24], ['shop', 'balloonStall', 1, 19], ['ride', 'spinner', -1, 28], ['ride', 'bumper', 1, 28],
    ['shop', 'burgerBar', -1, 19], ['shop', 'restroom', 1, 20]];
  const RESERVE = 150000, out = { status: 'ongoing', least: G.finance.cash(), days: [], advice: {} };
  let second = false;
  for (let m = 1; m <= 20; m++) {
    for (let d = 0; d < 30; d++) {
      G.debug.ff(75);
      out.least = Math.min(out.least, G.finance.cash());
      if (m >= 15) { const a = G.park.ratingAdvice(), k = a ? a.part : 'none'; out.advice[k] = (out.advice[k] || 0) + 1; out.days.push(G.park.ratingParts()); }
    }
    if (out.status === 'ongoing') out.status = G.objectives.status();
    for (let i = 0; o.grow !== false && i < plan.length; i++) {
      const p = plan[i], n0 = R.list().length, price = p[0] === 'design' ? 180000 : p[0] === 'shop' ? 40000 : 60000;
      if (G.finance.cash() < price + RESERVE) continue;
      if (p[0] === 'ride' && (R.list().some((r) => r.type === p[1]) || !G.content.available('ride', p[1]) || attractions().length >= 8)) continue;
      if (p[0] === 'ride') b.ride(p[1], p[2], p[3], q); else if (p[0] === 'shop') b.shop(p[1], p[2], p[3]); else b.design(p[1], p[2], {});
      if (R.list().length > n0) { plan.splice(i, 1); break; }
    }
    if (o.staff !== false && !second && attractions().length >= 6) { G.staff.hire({ type: 'handyman' }); second = true; }
  }
  out.guests = G.objectives.guestsAvg(); out.rating = G.objectives.ratingAvg();
  out.rides = attractions().length; out.stalls = R.list().length - out.rides; out.staff = G.staff.list().length;
  return out;
}

export default async function (G, t) {
  const run = careful(G), def = G.objectives.def();
  t.eq(G.errors.count, 0, 'no errors in the beginner\'s park');
  t.ok(run.rides <= 6 && run.stalls <= 7 && run.staff <= 3, 'a small park: ' + run.rides + ' rides, ' + run.stalls + ' stalls, ' + run.staff + ' staff');
  t.eq(G.economy.loan(), 0, 'no loan');
  t.ok(run.least > 300000, 'never short of cash: least $' + Math.round(run.least / 100));
  t.eq(run.status, 'won', 'the careful beginner wins the first scenario: ' + run.guests + ' guests at ' + run.rating + ' against ' + def.guests + ' at ' + def.rating);
  t.ok(run.guests >= 1.15 * def.guests, 'with 15 % of the guests to spare: ' + run.guests + ' against ' + def.guests);
  t.ok(run.rating >= def.rating + 30, 'and 30 rating points: ' + run.rating + ' against ' + def.rating);
  console.log('      careful beginner: ' + run.guests + ' guests at ' + run.rating + ' (' + (run.guests / def.guests).toFixed(2) + ' times the target, rating ' + (run.rating - def.rating) + ' over), least cash $' + Math.round(run.least / 100));

  // ---- what holds its rating down: the parts add up, and the advice names the dirt
  const P = G.park, i = P.inputs(), parts = P.ratingParts(i);
  t.eq(parts.rating, P.computeRating(i), 'ratingParts gives the rating of computeRating');
  const clean = Object.assign({}, i, { litter: 0 }), dirty = Object.assign({}, i, { litter: 0.4 });
  t.eq(P.computeRating(clean) - P.computeRating(dirty), Math.round(P.ratingParts(dirty).lost.tidy), 'the points of `tidy` are the points litter costs');
  t.deepEq(P.ratingAdvice(dirty), { part: 'tidy', points: 56 }, 'litter on four tiles in ten: the advice is to tidy up');
  const thirsty = Object.assign({}, clean, { guests: 100, thirsty: 30, hungry: 5, rideBroken: 0, vandalism: 0, needToilet: 0, lost: 0, sick: 0 });
  t.deepEq(P.ratingAdvice(thirsty), { part: 'thirsty', points: 48 }, 'thirty thirsty guests in a hundred: drinks');
  const fine = Object.assign({}, thirsty, { thirsty: 0, hungry: 0 });
  t.eq(P.ratingAdvice(fine).part, 'rides', 'nothing wrong in a park of six small rides: more rides');
  t.eq(P.ratingAdvice(Object.assign({}, fine, { rideCount: 30, rideVariety: 22, rideQuality: 7 })).part, 'scenery', 'plenty of rides and no scenery: scenery');
  t.eq(P.ratingAdvice(Object.assign({}, fine, { rideCount: 30, rideVariety: 22, rideQuality: 7, scenery: 0.8 })), null, 'and nothing to say about a park that has it all');
  const mean = (k) => run.days.reduce((s, d) => s + d.lost[k], 0) / run.days.length;
  t.ok(mean('tidy') > 30 && mean('tidy') > mean('thirsty') && mean('tidy') > mean('broken'), 'in the beginner\'s park litter costs most of what is wrong: ' + Math.round(mean('tidy')) + ' points a day');
  t.ok((run.advice.tidy || 0) > 0.6 * run.days.length, 'and the advice says so on most days: ' + JSON.stringify(run.advice));

  // ---- neglect still loses: the same opening day with nobody hired and nothing added
  const bad = careful(loadSim({ quiet: true }).G, { staff: false, grow: false });
  t.eq(bad.status, 'lost', 'the same opening day left to itself loses: ' + bad.guests + ' guests at ' + bad.rating);
}
