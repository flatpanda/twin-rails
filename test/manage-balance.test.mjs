// The management scenarios, played: a manager (the scripted player of
// balance-scenarios.player.mjs with the upkeep of a built park: zones, calls
// to the mechanic, refurbishment, bins, a crew of the right size, fair
// prices, new rides when the money is there) and a park nobody touches.
//
// Default run (fast): every scenario, one layout, the manager's first two
// months without an error or a refused step.
//
// PLAY_ALL=1 node test/run.mjs manage-balance   (about a quarter of an hour)
//   every scenario over SEEDS layouts to its deadline: the manager wins, the
//   untouched park loses, each in the way its briefing says, and a scenario
//   built with a named flaw is lost by a manager who leaves its fix undone and
//   by one who does the fix alone (PREMISE). The targets are statistical
//   (PLAN 5.1: >= 95 % of a hundred layouts, test/balance-stats.test.mjs
//   with test/baselines/balance-stats.json), so each layout is held to the
//   outcome the statistics recorded for it, and to the very same game: a
//   play that differs means the statistics are stale. BAND holds the median
//   margin of the hundred layouts. PLAY_TABLE=1 also prints the table of
//   docs/api-scenarios.md (worst and best layout of each scenario).
//   PLAY_ONLY=id,id  PLAY_SEEDS=1,2,3
//   A long run does not stop at the first failed check: it gathers them
//   all and fails at the end with the full list.
import { loadSim, gathering } from './harness.mjs';
import { play, verdict, styleFor, DUTIES } from './balance-scenarios.player.mjs';
import { loadStats, recorded } from '../tools/balance-stats.mjs';

const ALL = !!process.env.PLAY_ALL, TABLE = !!process.env.PLAY_TABLE;
const SEEDS = (process.env.PLAY_SEEDS || '1,2,3,4,5,6').split(',').map(Number);
const ONLY = process.env.PLAY_ONLY ? process.env.PLAY_ONLY.split(',') : null;

// How a park left alone gets worse, as its briefing says: checked on the untouched plays.
//   dirty: in its last year the share of dirty path tiles reaches this (the advisor says "dirty paths"
//   from 0.05); broken: rides out of order in the last half year, at least; owes: the loan is still
//   there; red: the cash is below zero at the end or the park is insolvent
const DECLINE = {
  timberline: { broken: 3 },
  grubby: { dirty: 0.08 },
  borrowedcrown: { owes: true },
  colossus: { red: true },
};

// The premise check (G-SCEN item 4, after the other game's management bot): the duties
// (test/balance-scenarios.player.mjs DUTIES) whose skipping loses the scenario on every layout. Each
// is the fix the briefing points at: fair prices on the promenade sold for pocket money, a crew big
// enough for the crowds of the resort and for the neglected fair, stalls on the boardwalk, new rides
// on the worn-out hilltop, the loan of the grand valley park paid back. (The overstaffed crews of
// gullwing and goldspire are no premise of their own here: the manager who left them alone did as
// well as the one who cut them; docs/fusion-ports.md bal-mgmt-bot.)
// The other side of the premise (2B verification): the fix alone does not win either. A "lazy" manager
// does the named duty and nothing else (every other duty skipped) and loses on every layout, so the
// goals ask for running the park, not for one click (Goldspire was won by repaying the loan alone).
export const lazyStyle = (G, id) => ({ ...styleFor(G, id, 'sensible'), skip: DUTIES.filter((d) => PREMISE[id].indexOf(d) < 0) });
export const PREMISE = {
  gullwing: ['prices'],
  willowmere: ['staff'],
  driftwood: ['needs'],
  thistledown: ['staff'],
  highcrest: ['grow'],
  goldspire: ['money'],
};
// The median margin over the hundred layouts of tools/balance-stats.mjs, as margin() measures it
// (> 1: won with room): [low, high]. Low keeps a scenario from being a coin toss, high from being
// trivial. (Until stage 5 this was the thinnest win of six layouts, which sat inside seed noise:
// docs/fusion-ports.md s5-bal-stats.) The comments keep what the targets were set against.
export const BAND = {
  // [low, high] round the median margin of the hundred layouts (stage 5); the comment: the target, then
  // the median and the 5th percentile of the margin over the hundred layouts
  marigold: [2.0, 2.8],             // 450 guests at 580: median 2.44, p05 1.07
  lullaby: [1.4, 2.0],              // 650 at 690: 1.70, 1.31
  brassanchor: [1.6, 2],            // $900 of tickets in a month: won in month 1 (1.97), 1.97
  timberline: [1.02, 1.4],          // 62 % happy with 450 guests: 1.20, 1.06
  grubby: [1.4, 1.95],              // rating 540 with 330 guests for 3 months: 1.81 median of layouts 1-200 (lush, v1.0)
  borrowedcrown: [1.2, 1.7],        // loan repaid, value $8,000: 1.45 median of layouts 1-100
  colossus: [1.35, 1.85],           // $2,500 a month for 4 months: 1.60, 1.50
  gullwing: [1.4, 2.0],             // $1,400 a month over three months, 550 guests: 1.71 median of layouts 1-200 (v1.0)
  willowmere: [1.0, 1.36],          // 950 guests, 72 % happy: 1.18, 1.06
  driftwood: [1.0, 1.35],           // $650 shop profit, 50 %, value $12,000: 1.20 median of layouts 1-200 (v1.0)
  thistledown: [1.0, 1.34],         // 900 guests, 76 %, rating 650: 1.16, 1.05
  highcrest: [1.4, 2.0],            // $450 of tickets, value $16,000: 1.72 median of layouts 1-200 (lush, v1.0)
  goldspire: [1.05, 1.45],          // no loan, value $19,000: 1.29 median of layouts 1-200 ($20,000 loan, v1.0)
};

export default async function (G, tt) {
  const S = G.scenarios, fails = [], t = ALL ? gathering(tt, fails) : tt;
  const list = S.list('manage').filter((d) => !ONLY || ONLY.includes(d.id)), rows = [];
  const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
  // how far a play is from the line: > 1 won with room, < 1 lost
  const margin = (v, run) => {
    const d = run.def;
    if (v.over) return d.type === 'guests' || d.type === 'satisfaction' ? Math.min(v.over, 1 + v.points / 100) : v.over;
    return run.wonIn ? 2 - v.by : 0;                      // won early: the earlier the more room
  };
  t.deepEq(Object.keys(BAND).sort(), S.list('manage').map((d) => d.id).sort(), 'a band for every management scenario');
  // A layout's outcome as the statistics recorded it (test/balance-stats.test.mjs holds the shares to
  // the targets: >= 95 % of the layouts, not every one), and the same game: a play that differs from the
  // recorded one means the statistics are stale. With no statistics, the outcome `want` on every layout.
  const stats = ALL ? loadStats() : null;
  const expectAs = (H, run, id, name, seed, want, what) => {
    const rec = recorded(stats, id, name, seed);
    if (rec && rec.hash) t.eq(H.debug.hash(), rec.hash, id + ' layout ' + seed + ' ' + name + ': the play the statistics recorded (else re-run node tools/balance-stats.mjs -j 8 --write)');
    t.eq(run.status, rec ? rec.status : want, id + ' layout ' + seed + ': ' + (rec && rec.status !== want ? 'recorded as one of the few layouts that go the other way: ' : '') + what);
  };
  for (const d of list) {
    if (!ALL) {
      const H = loadSim({ quiet: true }).G;
      const run = play(H, d.id, 'sensible', { seed: 1, months: 2 });
      t.deepEq(run.errors.map(String), [], d.id + ': the manager raises no errors');
      t.deepEq(run.log, [], d.id + ': every step of the manager was accepted');
      const m = run.months[1];
      t.ok(m.guests >= 60, d.id + ': guests in the park: ' + m.guests);
      t.ok(m.rides >= Math.ceil(d.park.rides * 0.75), d.id + ': the rides stand: ' + m.rides);
      t.ok(H.staff.count('handyman') >= 2 && H.staff.count('mechanic') >= 1, d.id + ': a crew');
      t.ok(H.staff.list().filter((c) => c.type === 'handyman').every((c) => H.staff.hasZone(c)), d.id + ': every handyman has his patrol zone');
      t.ne(run.status, 'lost', d.id + ' is not lost after two months');
      if (PREMISE[d.id]) {
        const K = loadSim({ quiet: true }).G, lazy = play(K, d.id, { ...styleFor(K, d.id, 'sensible'), skip: PREMISE[d.id] }, { seed: 1, months: 2 });
        t.deepEq(lazy.errors.map(String), [], d.id + ': the manager who skips ' + PREMISE[d.id] + ' raises no errors');
      }
      continue;
    }
    const won = [], lost = [], premise = [];
    for (const seed of SEEDS) {
      const H = loadSim({ quiet: true }).G, run = play(H, d.id, 'sensible', { seed }), v = verdict(H, run);
      t.deepEq(run.errors.map(String), [], d.id + ' layout ' + seed + ': the manager raises no errors');
      expectAs(H, run, d.id, 'manager', seed, 'won', 'the manager wins (' + v.text + ')');
      if (run.status === 'won') won.push({ seed, v, m: margin(v, run) });
      const N = loadSim({ quiet: true }).G, bad = play(N, d.id, 'untouched', { seed }), nv = verdict(N, bad), f = bad.final;
      let want = DECLINE[d.id] || {};
      t.deepEq(bad.errors.map(String), [], d.id + ' layout ' + seed + ' untouched: no errors');
      expectAs(N, bad, d.id, 'untouched', seed, 'lost', 'the park left alone loses (' + nv.text + ')');
      t.eq(bad.final.rides, d.park.rides, d.id + ': nothing was built or sold in the untouched park');
      // (how it declines: checked on the layouts where it lost)
      if (bad.status !== 'lost') want = {};
      if (want.broken) t.ok(Math.max(...bad.months.slice(-6).map((m) => m.broken)) >= want.broken, d.id + ' layout ' + seed + ': rides stand broken in the end');
      if (want.dirty) t.ok(Math.max(...bad.months.slice(-12).map((m) => m.dirty)) >= want.dirty, d.id + ' layout ' + seed + ': the paths are still dirty: ' + bad.months.slice(-12).map((m) => m.dirty).join(' '));
      if (want.owes) t.ok(f.loan * 100 >= d.loan, d.id + ' layout ' + seed + ': the loan is still owed: ' + usd(f.loan));
      if (want.red) t.ok(f.cash < 0 || bad.reason === 'insolvent', d.id + ' layout ' + seed + ': the money is gone: ' + usd(f.cash));
      if (bad.status === 'lost') lost.push({ seed, v: nv, reason: bad.reason });
      if (PREMISE[d.id]) {
        // the same manager, the fix left undone: the goals fail
        const K = loadSim({ quiet: true }).G, lazy = play(K, d.id, { ...styleFor(K, d.id, 'sensible'), skip: PREMISE[d.id] }, { seed }), kv = verdict(K, lazy);
        t.deepEq(lazy.errors.map(String), [], d.id + ' layout ' + seed + ' without ' + PREMISE[d.id] + ': no errors');
        expectAs(K, lazy, d.id, 'withoutFix', seed, 'lost', 'without ' + PREMISE[d.id] + ' the goals fail (' + kv.text + ')');
        premise.push(kv);
        const Z = loadSim({ quiet: true }).G, idle = play(Z, d.id, lazyStyle(Z, d.id), { seed }), zv = verdict(Z, idle);
        t.deepEq(idle.errors.map(String), [], d.id + ' layout ' + seed + ' with only ' + PREMISE[d.id] + ': no errors');
        expectAs(Z, idle, d.id, 'fixOnly', seed, 'lost', PREMISE[d.id] + ' alone does not win (' + zv.text + ')');
      }
    }
    console.log('      ' + d.id + ': margin by layout ' + won.map((w) => w.seed + ':' + w.m.toFixed(2)).join(' '));
    won.sort((a, b) => a.m - b.m);
    if (!won.length || !lost.length) continue;
    const worst = won[0], best = won[won.length - 1];
    const show = (w) => w.v.text + (w.v.over ? ' (' + w.v.over.toFixed(2) + ' times' + (w.v.points ? ', ' + (w.v.points > 0 ? '+' : '') + w.v.points : '') + ')' : '') + ' on layout ' + w.seed;
    const reasons = {};
    for (const l of lost) reasons[l.reason] = (reasons[l.reason] || 0) + 1;
    rows.push('| `' + d.id + '` | ' + d.tier + ' | ' + G.tv(G.objectives.summary(d.objective)) + ' | ' + won.length + ' of ' + SEEDS.length + ' won; worst: ' + show(worst) + '; best: ' + show(best) +
      ' | ' + lost.length + ' of ' + SEEDS.length + ' lost (' + Object.keys(reasons).map((k) => reasons[k] + ' ' + k).join(', ') + '); e.g. ' + lost[0].v.text +
      (premise.length ? '; without ' + PREMISE[d.id] + ': ' + premise.filter((v) => !v.won).length + ' of ' + premise.length + ' lost, e.g. ' + premise[0].text : '') + ' |');
  }
  if (ALL && TABLE) console.log('\n| Scenario | Tier | Objective | The manager, over ' + SEEDS.length + ' layouts | Left alone |\n| --- | --- | --- | --- | --- |\n' + rows.join('\n') + '\n');
  if (ALL) tt.eq(fails.length, 0, fails.length + ' checks failed:\n  ' + fails.join('\n  ') + '\n ');
}
