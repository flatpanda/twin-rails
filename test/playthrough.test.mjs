// The first scenario played through public actions only by the scripted
// player of test/balance-scenarios.player.mjs, the way a sensible beginner
// would (a few flat rides with huts and queue lines, a first coaster, food,
// drink and a restroom, handymen and a mechanic, fair prices, research on,
// one new thing a month), up to its deadline. The same park run badly (no
// staff, no food, absurd prices) must do clearly worse. Asserts plausible
// ranges, no errors, no NaN in the state and determinism: this is the
// yardstick of the economy. The other ten scenarios are replayed by
// test/balance-scenarios.test.mjs. `PLAY_VERBOSE=1 node test/run.mjs
// playthrough` prints the month by month figures used for balancing.
import { loadSim } from './harness.mjs';
import { play as playAny, STYLES } from './balance-scenarios.player.mjs';

export { STYLES };
const VERBOSE = !!process.env.PLAY_VERBOSE;

/** Play scenario `id` to its deadline in one of STYLES (a beginner's skill whatever the tier). */
export function play(G, id, style) {
  return playAny(G, id, typeof style === 'string' ? STYLES[style] : style, { verbose: VERBOSE });
}

/** Every number in the state is finite. */
function findBad(v, path, out) {
  if (typeof v === 'number') { if (!Number.isFinite(v)) out.push(path); return out; }
  if (!v || typeof v !== 'object' || out.length > 5) return out;
  if (ArrayBuffer.isView(v)) { for (let i = 0; i < v.length; i++) if (!Number.isFinite(v[i])) { out.push(path + '[' + i + ']'); break; } return out; }
  for (const k of Object.keys(v)) findBad(v[k], path + '.' + k, out);
  return out;
}

/** Ledger of months m0..m1 (1-based, inclusive) added up, in dollars. */
function ledger(run, m0, m1) {
  const v = {};
  for (const m of run.months) if (m.m >= m0 && m.m <= m1) for (const k in m.v) v[k] = (v[k] || 0) + m.v[k] / 100;
  v.income = (v.admission || 0) + (v.rides || 0) + (v.shops || 0);
  v.upkeep = -((v.wages || 0) + (v.running || 0) + (v.research || 0) + (v.stock || 0));
  return v;
}

export default async function (G, t) {
  // ---- sensible play: solvent all the way, objective met with room to spare
  // (`def` below is the yardstick of the economy: what the scripted player's park of fifteen rides is held
  // to. It was the target of the scenario until that was set against a careful beginner's park of
  // six rides, test/beginner.test.mjs; the economy did not change, so the yardstick stays.)
  const good = play(G, 'meadow', 'sensible'), target = G.objectives.def(), def = { guests: 250, rating: 600 };
  if (VERBOSE) console.log('      sensible: ' + good.status + ' profit $' + good.profit + ' word ' + good.word + ' log ' + JSON.stringify(good.log) + ' totals ' + JSON.stringify(good.totals));
  t.deepEq(good.errors, [], 'no errors');
  t.deepEq(good.log, [], 'every step of the plan was accepted');
  t.deepEq(findBad(G.state, 'state', []), [], 'no NaN or Infinity anywhere in the state');
  t.eq(target.type, 'guests'); t.eq(target.guests, 150); t.eq(target.rating, 500);
  t.eq(good.status, 'won', 'sensible play wins the first scenario');
  // The objective is judged on one day, and a day can be a bad one (two rides down, a storm): the
  // margin is that of the last half year before the deadline.
  const end = good.months[good.months.length - 2];             // the month the deadline falls in
  const lastHalf = good.months.filter((m) => m.m > end.m - 6 && m.m <= end.m), avg = (k) => lastHalf.reduce((a, m) => a + m[k], 0) / lastHalf.length;
  const dl = { m: end.m, guests: Math.round(avg('guests')), rating: Math.round(avg('rating')) };
  t.ok(dl.guests >= def.guests * 1.1 && dl.guests <= def.guests * 1.8, 'with room to spare in guests: ' + dl.guests + ' on average, ' + end.guests + ' at the deadline');
  t.ok(end.guests >= def.guests * 1.2, 'and on the day: ' + end.guests);
  t.ok(dl.rating >= def.rating + 30 && dl.rating <= def.rating + 130, 'and in rating: ' + dl.rating + ' on average, ' + end.rating + ' at the deadline');
  t.ok(lastHalf.every((m) => m.rating >= def.rating), 'never below the mark in that half year: ' + lastHalf.map((m) => m.rating));
  const first = good.months.find((m) => m.guests >= def.guests && m.rating >= def.rating);
  t.ok(first && first.m >= 10 && first.m <= dl.m - 2, 'the park gets there in its second year, with months to spare: month ' + (first && first.m));
  t.ok(good.built.pocketCoaster === 1 && good.rides.length >= 12, 'a coaster among at least twelve rides: ' + good.rides.length);
  for (const m of good.months) {
    t.ok(m.cash > 150000 / 100 && m.loan === 0, 'solvent without a loan in month ' + m.m + ': $' + m.cash);
    t.ok(m.guests >= 30 && m.guests <= 480, 'guests in month ' + m.m + ': ' + m.guests);
    t.ok(m.rating >= 520 && m.rating <= 900, 'rating in month ' + m.m + ': ' + m.rating);
    t.ok(m.dirty <= 0.12, 'one handyman for every 90 guests keeps the paths clean in month ' + m.m + ': ' + m.dirty);
    t.ok(m.broken <= 3, 'the mechanics keep up in month ' + m.m);
    if (m.m >= 3) {
      const v = m.v, income = (v.admission || 0) + (v.rides || 0) + (v.shops || 0), upkeep = -((v.wages || 0) + (v.running || 0) + (v.research || 0) + (v.stock || 0));
      t.ok(v.rides >= 12000 && v.rides <= 200000, 'ride tickets in month ' + m.m + ': ' + v.rides);
      t.ok(v.shops >= 8000 && v.shops <= 200000, 'stall sales in month ' + m.m + ': ' + v.shops);
      if (m.m >= 4) t.ok(income > upkeep, 'an operating profit in month ' + m.m + ': ' + income + ' against ' + upkeep);      // the first guests are still inside in month 3: few admissions
      // (the upper bound from month 4, like the operating profit: the third handyman is hired for the crowd the
      // park is about to draw, which may be a month before that crowd pays. At 418a90b he came in month 4
      // only because the draw stood at 90 guests, the mark he is hired at, and not at 98.)
      // (judged over this month and the last: one month's takings swing by a fifth with the weather and with
      // who happens to be in the park; month 7 alone read 0.42 of $865 after a change that left the play's
      // profit, its riders and its visitors where they were, and 0.33 of $1,084 before it)
      const pv = good.months[good.months.indexOf(m) - 1].v, both = income + (pv.admission || 0) + (pv.rides || 0) + (pv.shops || 0), paid = -(v.wages + (pv.wages || 0));
      t.ok(paid >= 0.08 * both && paid <= (m.m >= 5 ? 0.4 : 0.5) * both, 'wages are a real but bearable cost in months ' + (m.m - 1) + ' and ' + m.m + ': ' + paid + ' of ' + both);
    }
  }
  // the first year is tight, the second comfortable but not lavish; no single source of income carries the park
  const y1 = ledger(good, 3, 9), y2 = ledger(good, 12, dl.m);
  t.ok(y1.income - y1.upkeep < 0.45 * y1.income, 'a small park earns little: $' + Math.round(y1.income - y1.upkeep) + ' on $' + Math.round(y1.income) + ' in months 3 to 9');
  const margin = (y2.income - y2.upkeep) / y2.income;
  t.ok(margin >= 0.3 && margin <= 0.62, 'operating margin of the grown park: ' + margin.toFixed(2));
  for (const k of ['admission', 'rides', 'shops']) t.ok(y2[k] >= 0.2 * y2.income && y2[k] <= 0.48 * y2.income, k + ' is a real share of the income, none dominates: ' + (y2[k] / y2.income).toFixed(2));
  t.ok(good.final.cash >= 2500 && good.final.cash <= 20000, 'cash at the end: $' + good.final.cash);
  const perGuest = good.totals.spent / good.totals.entered;
  t.ok(perGuest >= 1500 && perGuest <= 6000, 'a guest leaves $15 to $60 in the park: ' + Math.round(perGuest));
  t.ok(good.totals.refused < 0.05 * good.totals.spawned, 'hardly anybody turns away at the gate');
  // guests ride several times a visit, hardly ever walk to a ride for nothing, and go home happy
  const perVisit = good.totals.rides / good.totals.left;
  t.ok(perVisit >= 4 && perVisit <= 9, 'rides per visit: ' + perVisit.toFixed(2));
  t.ok(good.totals.turned < 0.1 * good.totals.rides, 'few walks end at a full queue line: ' + good.totals.turned + ' against ' + good.totals.rides + ' rides');
  // (a visit ends for a reason since stage 6, tired legs first; `content` counts the guests who went home
  // at a happiness of 60 or more whatever sent them, which is what `homeHappy` counted while the clock sent everybody)
  t.ok(good.totals.content >= 0.72 * good.totals.left, 'most guests go home happy: ' + good.totals.content + ' of ' + good.totals.left + ' ' + JSON.stringify(good.totals.why));
  t.ok(good.word >= 0.65, 'and speak well of the park: ' + good.word);
  const hashGood = G.debug.hash();

  // ---- determinism: a second sim, the same script
  const twin = loadSim({ quiet: true }).G;
  play(twin, 'meadow', 'sensible');
  t.eq(twin.debug.hash(), hashGood, 'the same play gives the same park');

  // ---- the same opening day left to itself: no staff, no research, nothing added
  const lazy = loadSim({ quiet: true }).G, unkept = play(lazy, 'meadow', 'unkept'), ul = unkept.months[unkept.months.length - 2];
  t.eq(ul.m, dl.m);
  if (VERBOSE) console.log('      unkept: ' + unkept.status + ' profit $' + unkept.profit + ' word ' + unkept.word + ' log ' + JSON.stringify(unkept.log) + ' totals ' + JSON.stringify(unkept.totals));
  t.deepEq(unkept.errors, [], 'no errors in the unkept park');
  t.deepEq(findBad(lazy.state, 'state', []), [], 'no NaN in the unkept park');
  t.eq(unkept.status, 'lost', 'a park left to itself loses');
  t.ok(ul.dirty >= 0.4, 'its paths are filthy: ' + ul.dirty);
  t.ok(ul.broken >= 2, 'its rides stay broken: ' + ul.broken);
  t.ok(ul.rating <= dl.rating - 250, 'its rating is far lower: ' + ul.rating);
  t.ok(ul.guests <= dl.guests * 0.15, 'and it is all but empty: ' + ul.guests);
  // (while the clock sent guests home, two in three left this park as `unhappy`. Since stage 6 a guest goes when he
  // is tired or has been on everything, which in a park of five rides is early, often before the dirt has got to
  // him: the measure is how few go home content, and that many more than in the kept park go home unhappy)
  t.ok(unkept.totals.content <= 0.5 * unkept.totals.left && unkept.totals.why.unhappy >= 0.15 * unkept.totals.left && unkept.totals.why.unhappy >= 4 * (good.totals.why.unhappy || 1),
    'its guests do not go home content: ' + unkept.totals.content + ' of ' + unkept.totals.left + ' ' + JSON.stringify(unkept.totals.why));
  t.ok(unkept.word <= 0.45, 'and tell their friends: word of mouth ' + unkept.word);
  t.ok(unkept.profit < 0.15 * good.profit, 'it earns a fraction of what the kept park earns: $' + unkept.profit + ' against $' + good.profit);
  const last = ledger(unkept, dl.m - 5, dl.m);
  t.ok(last.income < last.upkeep, 'and loses money in the end: $' + Math.round(last.income) + ' against $' + Math.round(last.upkeep) + ' in the last six months');
  t.ok(unkept.final.cash < unkept.months[8].cash, 'its cash shrinks: $' + unkept.final.cash);

  // ---- the same park with a crew: handymen and a mechanic pay for themselves
  const tidy = loadSim({ quiet: true }).G, kept = play(tidy, 'meadow', 'kept');
  if (VERBOSE) console.log('      kept: ' + kept.status + ' profit $' + kept.profit + ' word ' + kept.word + ' totals ' + JSON.stringify(kept.totals));
  t.deepEq(kept.errors, [], 'no errors in the kept park');
  t.eq(kept.status, 'lost', 'a park that is kept but never added to loses too');
  t.ok(kept.profit > unkept.profit + 1000, 'staff earn more than they cost: $' + kept.profit + ' against $' + unkept.profit);
  t.ok(kept.final.guests >= 3 * Math.max(1, unkept.final.guests), 'and keep the guests coming: ' + kept.final.guests + ' against ' + unkept.final.guests);

  // ---- sensible play with one thing left out: each kind of neglect costs guests, rating and money
  for (const style of ['noHandymen', 'noMechanics', 'noStalls']) {
    const H = loadSim({ quiet: true }).G, run = play(H, 'meadow', style);
    const half = run.months.filter((m) => m.m > dl.m - 6 && m.m <= dl.m), mean = (k) => Math.round(half.reduce((a, m) => a + m[k], 0) / half.length);
    if (VERBOSE) console.log('      ' + style + ': ' + run.status + ' profit $' + run.profit + ' word ' + run.word + ' totals ' + JSON.stringify(run.totals));
    t.deepEq(run.errors, [], style + ': no errors');
    t.deepEq(findBad(H.state, 'state', []), [], style + ': no NaN');
    t.eq(run.status, 'lost', style + ' loses the scenario');
    t.ok(mean('guests') <= 0.6 * dl.guests && mean('rating') <= dl.rating - 60, style + ': fewer guests and a worse rating in the last half year: ' + mean('guests') + ', ' + mean('rating'));
    t.ok(run.profit < 0.5 * good.profit, style + ': and less than half the profit: $' + run.profit);
    // dirt and hunger make every guest unhappy; broken rides cost the guests who came for them, and the park its draw
    if (style === 'noMechanics') t.ok(run.final.broken >= 3 && run.final.fee <= 0.7 * good.final.fee, style + ': rides stand still and the gate is worth less: ' + run.final.broken + ' broken, fee $' + run.final.fee);
    else t.ok(run.word < good.word - 0.2 && run.totals.why.unhappy > 4 * (good.totals.why.unhappy || 1), style + ': the guests leave unhappy and talk: ' + run.word + ', ' + run.totals.why.unhappy);
  }

  // ---- neglect: no staff, no stalls, absurd prices
  const bad = loadSim({ quiet: true }).G, worse = play(bad, 'meadow', 'neglect'), nl = worse.months[worse.months.length - 2];
  if (VERBOSE) console.log('      neglect: ' + worse.status + ' log ' + JSON.stringify(worse.log) + ' totals ' + JSON.stringify(worse.totals));
  t.deepEq(worse.errors, [], 'no errors in the neglected park');
  t.deepEq(findBad(bad.state, 'state', []), [], 'no NaN in the neglected park');
  t.eq(worse.status, 'lost', 'neglect loses');
  t.ok(worse.totals.refused > 0.8 * worse.totals.spawned, 'most visitors turn away at absurd prices');
  t.ok(nl.guests <= 20 && nl.rating <= dl.rating - 100, 'an empty, badly rated park: ' + nl.guests + ' guests, rating ' + nl.rating);
  t.ok(worse.final.cash < worse.months[0].cash && worse.profit < 0, 'that loses money every month: $' + worse.profit);
}
