// The balance targets of PLAN 5.1, held on statistics rather than on one play
// (a single draw sat inside seed noise: one hash salt flipped four
// management scenarios). tools/balance-stats.mjs plays every classic scenario
// on ten draws of the sim's random stream and every management scenario on a
// hundred layouts (five of them, retuned at v1.0, on two hundred), and writes
// the summary to test/baselines/balance-stats.json.
//
// Default run (fast, no play): the committed summary covers every scenario
// and meets the targets (TARGET in tools/balance-stats.mjs): the manager wins
// >= 95 % of the layouts (TARGET.open would hold a scenario below that at what
// was measured; none is) and the park left alone loses >= 95 %, and so do
// the premise checks (the fix left undone, the fix alone); sensible play wins
// the scenario's own draw, every price variant there and >= 90 % of the ten
// draws, each win inside its EXPECT band, and neglect loses every draw; the
// median manager margin lies in its BAND; in each group (classic,
// management) neither a single ride or stall nor all of a type together is
// the top earner in more than half the winning plays, except where
// TARGET.openDominance holds a missed reading at its measured level (the
// classic pirate ship, the burger bar by type: waived by the owner for v1.0,
// docs/fusion-ports.md s5-bal-dominance); research at
// normal funding brings an invention every 24 to 45 days in every scenario
// (measured here, live).
//
// BALANCE_STATS=1 node test/run.mjs balance-stats   (about 1.5 hours at -j 8)
//   plays all of it again (BALANCE_J=n plays at a time, default 4) and holds
//   the fresh figures to the same targets; it fails when they differ from the
//   committed summary (re-run `node tools/balance-stats.mjs -j 8 --write`).
// PLAY_ALL=1 of balance-scenarios and manage-balance replays the first draw
// and layouts 1-6 and checks each against the play recorded here, so a sim
// change that leaves these statistics stale is caught there too.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './harness.mjs';
import { TARGET, misses, summarise, loadStats } from '../tools/balance-stats.mjs';
import { EXPECT } from './balance-scenarios.test.mjs';
import { BAND, PREMISE } from './manage-balance.test.mjs';

/** Everything the summary `sum` misses: the targets of tools/balance-stats.mjs plus the bands of the tests. */
export function check(sum) {
  const out = misses(sum);
  for (const id in sum.scenarios) {
    const s = sum.scenarios[id];
    if (s.kind === 'classic') {
      const e = EXPECT[id];
      if (!e) { out.push(id + ': no EXPECT band'); continue; }
      for (const name in s.variants) {
        if (name === 'unkept' || name === 'idle') continue;
        const v = s.variants[name];
        for (const f of ['over', 'points', 'by']) {
          if (!e[f] || !v[f] || (name === 'tightLoan' && f === 'by')) continue;
          if (v[f].min < e[f][0] || v[f].max > e[f][1]) out.push(`${id} ${name}: ${f} ${v[f].min}..${v[f].max} over ${v.n} plays, band ${e[f]}`);
        }
      }
    } else {
      const b = BAND[id], v = s.variants.manager;
      if (!b) { out.push(id + ': no BAND'); continue; }
      if (v && (v.q.p50 < b[0] || v.q.p50 > b[1])) out.push(`${id}: the median manager margin ${v.q.p50} is outside its band ${b}`);
      if (PREMISE[id] && !(s.variants.withoutFix && s.variants.fixOnly)) out.push(id + ': no premise plays');
    }
  }
  return out;
}

export default async function (G, t) {
  const stats = loadStats();
  t.ok(!!stats, 'test/baselines/balance-stats.json is there (node tools/balance-stats.mjs -j 8 --write)');
  if (!stats) return;
  const S = G.scenarios, classic = S.list().map((d) => d.id), manage = S.list('manage').map((d) => d.id);
  t.deepEq(Object.keys(stats.scenarios).sort(), classic.concat(manage).sort(), 'the statistics cover every scenario');
  t.ok(stats.draws >= 10 && stats.seeds >= 100, 'ten draws of each classic scenario, a hundred layouts of each management one: ' + stats.draws + ', ' + stats.seeds);
  for (const id of classic) t.ok(stats.scenarios[id].variants.sensible.n >= stats.draws, id + ': every draw was played');
  for (const id of manage) t.ok(stats.scenarios[id].variants.manager.n >= stats.seeds && stats.scenarios[id].variants.untouched.n >= stats.seeds, id + ': every layout was played');
  const miss = check(stats);
  t.deepEq(miss, [], 'the committed statistics meet every target');
  // dominance, per group (check() above holds it, open groups at their TARGET.openDominance level)
  t.ok(stats.dominance.byKind && stats.dominance.byKind.classic && stats.dominance.byKind.manage, 'dominance is counted per group');
  for (const kind in stats.dominance.byKind) {
    const g = stats.dominance.byKind[kind], f = (d) => d.top.slice(0, 3).map((x) => x.type + ' ' + (x.share * 100).toFixed(0) + ' %').join(', ');
    console.log('      ' + kind + ', top earner of ' + g.wins + ' winning plays: all of a type ' + f(g) + '; a single ride or stall ' + f(g.perUnit));
  }

  // ---- research pace, live: an invention every 24 to 45 days at normal funding, every field switched on
  S.profile.unlockAll(true);
  const paces = [];
  for (const d of S.list().concat(S.list('manage'))) {
    t.ok(S.start(d.id, { force: true, quiet: true }).ok, 'start ' + d.id);
    const r = G.state.research;
    if (!r || r.allUnlocked || !r.pool.length) continue;
    for (const c of G.research.CATEGORIES) G.research.setPriority({ category: c, on: true });
    const p = G.research.pace(2);
    paces.push(p);
    t.ok(p >= TARGET.pace[0] && p <= TARGET.pace[1], d.id + ': an invention every ' + p.toFixed(1) + ' days at normal funding');
  }
  t.ok(paces.length >= 25, paces.length + ' scenarios with research');
  console.log('      research pace at normal funding: ' + Math.min(...paces).toFixed(1) + ' to ' + Math.max(...paces).toFixed(1) + ' days per invention');

  if (!process.env.BALANCE_STATS) return;
  // ---- the full statistics, played again
  const raw = path.join(ROOT, '.tmp/balance-stats-test.json');
  const res = spawnSync(process.execPath, [path.join(ROOT, 'tools/balance-stats.mjs'), '-j', String(process.env.BALANCE_J || 4), '--raw', raw], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  t.eq(res.status, 0, 'tools/balance-stats.mjs ran');
  const fresh = summarise(JSON.parse(fs.readFileSync(raw, 'utf8')));
  t.deepEq(check(fresh), [], 'the fresh statistics meet every target');
  const stale = [];
  for (const id in fresh.scenarios) for (const name in fresh.scenarios[id].variants) {
    const a = fresh.scenarios[id].variants[name], b = stats.scenarios[id] && stats.scenarios[id].variants[name];
    if (!b || JSON.stringify(a.margins) !== JSON.stringify(b.margins)) stale.push(id + ' ' + name);
  }
  t.deepEq(stale, [], 'the committed statistics are those of this sim (node tools/balance-stats.mjs -j 8 --write)');
}
