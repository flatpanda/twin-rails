#!/usr/bin/env node
// Balance statistics (PLAN 5.1): every scenario played over many draws, so a
// band is set from a distribution and not from one play that a hash salt
// can flip.
//
//   node tools/balance-stats.mjs [-j 8] [--draws 10] [--seeds 100] [--only id,id]
//       [--classic] [--manage] [--no-premise] [--no-prices] [--variants manager,sensible,...]
//       [--from n] [--list n,n] [--patch '{"id": {"cash": 2000000, "goals": {...}}}'] [--raw file] [--write]
//   node tools/balance-stats.mjs --from-raw a.json,b.json [--write]
//       the summary of saved plays (a later file's plays replace the same plays of an earlier one)
//   (--variants, --from, --list, --patch: only those plays, only the draws or layouts from n on or in the list, catalogue
//   fields changed for the run: for tuning, never with --write)
//
//   classic  each classic scenario played by the scripted player
//            (test/balance-scenarios.player.mjs) on `draws` draws of the sim's
//            random stream (simSeed 0 .. draws-1; 0 is the scenario's own):
//            sensible play, the neglect styles (`unkept`, and `idle` where the
//            scenario hands over a park), and on draw 0 the four price
//            variants (ride prices or gate fee at 78 % and 82 % of the fair
//            price) and, for a scenario with a `spare` band, the bank that
//            lends two thirds
//   manage   each management scenario on layouts 1 .. seeds (more where LAYOUTS says): the manager, the
//            park left untouched and, for a scenario with a premise
//            (test/manage-balance.test.mjs PREMISE), the manager who leaves the
//            fix undone and the one who does the fix and nothing else
//   (neither flag: both)
//
// Every play also records what each ride and shop type earned (for the
// dominance check of tools/money.mjs --dominance) and the inventions made.
// The plays run in child processes, `-j` at a time. --raw keeps every play
// (default .tmp/balance-plays.json); --write puts the summary into
// test/baselines/balance-stats.json, which test/balance-stats.test.mjs holds
// to the targets. The summary is printed either way.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..');
export const STATS_FILE = path.join(ROOT, 'test/baselines/balance-stats.json');

// The targets of PLAN 5.1.
export const TARGET = {
  managerWins: 0.95,       // share of layouts the manager wins
  untouchedLoses: 0.95,    // share of layouts the park left alone loses
  premiseLoses: 0.95,      // share of layouts lost with the fix undone, and with the fix alone
  classicWins: 0.9,        // share of the draws sensible play wins (and the bank of two thirds, where it is played)
  classicOwn: 1,           // ... on the scenario's own draw (simSeed 0), and every price variant there
  neglectLoses: 1,         // share of draws neglect loses
  dominance: 0.5,          // no single ride or stall, and no type taken together, the top earner in more
                           // than this share of the winning plays, in each group (classic, management)
  pace: [24, 45],          // days per invention at normal funding
  // A management scenario where the manager misses 95 %, held at what was measured (less a few
  // layouts) so that it cannot slip further unnoticed: none since v1.0. The five that were open
  // (gullwing, driftwood, goldspire, grubby, highcrest: docs/fusion-ports.md s5-bal-open,
  // s5-bal-heldout) were retuned and are recorded over layouts 1-200 (s5-bal-five).
  open: {},
  // Open at v1.0 (docs/fusion-ports.md s5-bal-dominance): the dominance target is missed in these groups
  // and readings (`perUnit`: a single ride or stall; `top`: all of a type together). Held at what was
  // measured plus a little, so that it cannot grow unnoticed; not a target met.
  openDominance: { classic: { perUnit: 0.7, top: 0.8 }, manage: { top: 0.98 } },
};

// Management scenarios played on more layouts than --seeds asks for: the five retuned at v1.0 are held
// over layouts 1-200, the hundred their targets were first set on and the hundred held out then
// (docs/fusion-ports.md s5-bal-five).
export const LAYOUTS = { gullwing: 200, driftwood: 200, goldspire: 200, grubby: 200, highcrest: 200 };

/** The committed summary, or null. */
export function loadStats() {
  try { return JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')); } catch (e) { return null; }
}

/**
 * The play the statistics recorded for scenario `id`, variant `name` (manager, untouched, withoutFix,
 * fixOnly; sensible, unkept, idle, ...) on layout or draw `key`: {status, margin, hash} (hash only for
 * the first draw and layouts 1-6), or null when it was not played.
 */
export function recorded(stats, id, name, key) {
  const s = stats && stats.scenarios[id], v = s && s.variants[name];
  if (!v) return null;
  const i = s.kind === 'manage' ? key - 1 : key;
  if (i < 0 || i >= v.margins.length) return null;
  return { status: v.lostOn.indexOf(key) >= 0 ? 'lost' : 'won', margin: v.margins[i], hash: v.hash ? v.hash[key] : undefined };
}

/** How far a play is from the line: > 1 won with room, < 1 lost (as test/manage-balance.test.mjs measures it). */
export function marginOf(def, v, wonIn) {
  if (v.over) return def.type === 'guests' || def.type === 'satisfaction' ? Math.min(v.over, 1 + v.points / 100) : v.over;
  return wonIn ? 2 - v.by : 0;
}

/** One play, in this process. job: {id, style, seed?, simSeed?, over?, tightLoan?, lazy?, skip?} */
async function runJob(job) {
  const { loadSim } = await import(path.join(ROOT, 'test/harness.mjs'));
  const { play, verdict, styleFor } = await import(path.join(ROOT, 'test/balance-scenarios.player.mjs'));
  const G = loadSim({ quiet: true }).G;
  if (job.patch) {
    // (tuning: fields of the catalogue entry replaced before the start; objective fields merge)
    const d = G.scenarios.get(job.id);
    for (const k in job.patch) {
      if (k === 'objective' || k === 'park') d[k] = { ...d[k], ...job.patch[k] };
      else if (k === 'goals') d.objective.goals = { ...d.objective.goals, ...job.patch[k] };
      else d[k] = job.patch[k];
    }
  }
  // (the style after the patch: a patched tier is the skill the scenario is played at)
  let style = job.style;
  if (job.over) style = { ...styleFor(G, job.id, job.style), ...job.over };
  if (job.skip) style = { ...styleFor(G, job.id, 'sensible'), skip: job.skip };
  if (job.tightLoan) { const d = G.scenarios.get(job.id); d.maxLoan = Math.round(d.maxLoan * 2 / 3); }
  const t0 = Date.now();
  const run = play(G, job.id, style, { seed: job.seed, simSeed: job.simSeed });
  const v = verdict(G, run), R = G.rides;
  const earn = {}, count = {};
  for (const r of R.list()) {
    const inc = R.stats(r).income || 0;
    if (inc > 0) earn[r.type] = (earn[r.type] || 0) + Math.round(inc / 100);
    count[r.type] = (count[r.type] || 0) + 1;
  }
  let gate = 0;
  for (const rec of G.finance.months()) gate += rec.v.admission || 0;
  const rs = G.state.research;
  const net = (v) => { let n = 0; for (const k in v || {}) if (k !== 'construction' && k !== 'landscaping' && k !== 'land') n += v[k]; return n; };
  return {
    ...job, status: run.status, reason: run.reason || null, wonIn: run.wonIn || 0, months: run.months.length,
    over: +(v.over || 0).toFixed(4), points: v.points || 0, by: +(v.by || 0).toFixed(4), margin: +marginOf(run.def, v, run.wonIn).toFixed(4), text: v.text,
    errors: run.errors.length, log: run.log.length, minCash: Math.min(...run.months.map((m) => m.cash)),
    maxLoan: Math.max(...run.months.slice(0, run.wonIn || run.months.length).map((m) => m.loan)),
    earn, count, gate: Math.round(gate / 100), inventions: rs ? rs.done : 0, research: rs && !rs.allUnlocked ? rs.funding : -1,
    judged: run.judged || null, def: run.def,
    // (month by month, for re-banding offline: the figures the objectives read)
    mo: run.months.map((m) => [m.avg === undefined ? m.guests : m.avg, m.ravg === undefined ? m.rating : m.ravg, m.hap, m.cash, m.loan, m.value, Math.round(((m.v && m.v.rides) || 0) / 100), m.run || 0, m.goals || null, Math.round(net(m.v) / 100), m.dirty, m.broken, m.rides]),
    hash: G.debug.hash(), ms: Date.now() - t0,
  };
}

/** The plays to make. */
export async function jobsFor(opt) {
  const { loadSim } = await import(path.join(ROOT, 'test/harness.mjs'));
  const { PREMISE } = await import(path.join(ROOT, 'test/manage-balance.test.mjs'));
  const { EXPECT } = await import(path.join(ROOT, 'test/balance-scenarios.test.mjs'));
  const { DUTIES } = await import(path.join(ROOT, 'test/balance-scenarios.player.mjs'));
  const S = loadSim({ quiet: true }).G.scenarios, jobs = [];
  const want = (d) => !opt.only || opt.only.includes(d.id);
  if (opt.classic) for (const d of S.list().filter(want)) {
    for (let k = 0; k < opt.draws; k++) {
      jobs.push({ id: d.id, kind: 'classic', variant: 'sensible', style: 'sensible', simSeed: k });
      jobs.push({ id: d.id, kind: 'classic', variant: 'unkept', style: 'unkept', simSeed: k });
      if (d.build) jobs.push({ id: d.id, kind: 'classic', variant: 'idle', style: 'idle', simSeed: k });
      if (EXPECT[d.id] && EXPECT[d.id].spare) jobs.push({ id: d.id, kind: 'classic', variant: 'tightLoan', style: 'sensible', simSeed: k, tightLoan: true });
    }
    if (opt.prices) for (const [key, f] of [['price', 0.78], ['price', 0.82], ['fee', 0.78], ['fee', 0.82]])
      jobs.push({ id: d.id, kind: 'classic', variant: key + f, style: 'sensible', simSeed: 0, over: { [key]: f } });
  }
  if (opt.manage) for (const d of S.list('manage').filter(want)) {
    for (let seed = 1, n = Math.max(opt.seeds, LAYOUTS[d.id] || 0); seed <= n; seed++) {
      jobs.push({ id: d.id, kind: 'manage', variant: 'manager', style: 'sensible', seed });
      jobs.push({ id: d.id, kind: 'manage', variant: 'untouched', style: 'untouched', seed });
      if (opt.premise && PREMISE[d.id]) {
        jobs.push({ id: d.id, kind: 'manage', variant: 'withoutFix', style: 'sensible', seed, skip: PREMISE[d.id] });
        jobs.push({ id: d.id, kind: 'manage', variant: 'fixOnly', style: 'sensible', seed, skip: DUTIES.filter((x) => PREMISE[d.id].indexOf(x) < 0) });
      }
    }
  }
  if (opt.patch) for (const j of jobs) if (opt.patch[j.id]) j.patch = opt.patch[j.id];
  if (opt.variants) jobs.splice(0, jobs.length, ...jobs.filter((j) => opt.variants.includes(j.variant)));
  if (opt.from) jobs.splice(0, jobs.length, ...jobs.filter((j) => (j.kind === 'manage' ? j.seed : j.simSeed) >= opt.from));
  if (opt.list) jobs.splice(0, jobs.length, ...jobs.filter((j) => opt.list.includes(j.kind === 'manage' ? j.seed : j.simSeed)));
  // the longest first, so the pool ends together
  const cost = (j) => (j.kind === 'classic' ? 3 : 1) * (j.variant === 'untouched' ? 0.6 : 1);
  return jobs.sort((a, b) => cost(b) - cost(a));
}

function runPool(jobs, n, onDone) {
  return new Promise((resolve) => {
    let next = 0, active = 0, done = 0;
    const results = new Array(jobs.length);
    const launch = () => {
      while (active < n && next < jobs.length) {
        const i = next++, job = jobs[i];
        active++;
        const ch = spawn(process.execPath, [fileURLToPath(import.meta.url), '--job', JSON.stringify(job)], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '', err = '';
        ch.stdout.on('data', (b) => (out += b));
        ch.stderr.on('data', (b) => (err += b));
        ch.on('close', (code) => {
          active--; done++;
          const line = out.trim().split('\n').pop();
          try { results[i] = JSON.parse(line); } catch (e) { results[i] = { ...job, status: 'crashed', text: (err || out).slice(-400), errors: 1, code }; }
          onDone(done, jobs.length, results[i]);
          if (done === jobs.length) resolve(results); else launch();
        });
      }
    };
    if (!jobs.length) resolve(results); else launch();
  });
}

const q = (xs, p) => { if (!xs.length) return null; const s = xs.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
const r3 = (x) => (x === null ? null : Math.round(x * 1000) / 1000);

/** Summary of a list of plays: per scenario and variant, and the dominance count over the winning plays. */
export function summarise(plays) {
  const by = {};
  for (const p of plays) {
    const s = (by[p.id] = by[p.id] || { kind: p.kind, variants: {} });
    const v = (s.variants[p.variant] = s.variants[p.variant] || { n: 0, won: 0, lost: 0, crashed: 0, errors: 0, margin: [], over: [], points: [], by: [], lostOn: [] });
    v.n++;
    if (p.status === 'won') v.won++; else if (p.status === 'lost') v.lost++; else v.crashed++;
    v.errors += p.errors ? 1 : 0;
    const key = p.kind === 'manage' ? p.seed : p.simSeed;
    if (p.status !== 'won') v.lostOn.push(key);
    v.margin.push([key, p.margin]);
    // (the plays PLAY_ALL replays, the first draw and layouts 1-6: their state hash at the end)
    if (p.kind === 'classic' ? key === 0 : key <= 6) (v.hash = v.hash || {})[key] = p.hash;
    // (the figures the EXPECT bands hold, of the plays that were won)
    if (p.status === 'won') { if (p.over) v.over.push(p.over); if (p.points) v.points.push(p.points); if (p.by) v.by.push(p.by); }
  }
  for (const id in by) for (const name in by[id].variants) {
    const v = by[id].variants[name], m = v.margin.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    v.winShare = r3(v.won / v.n); v.lossShare = r3(v.lost / v.n);
    v.margins = m.map(r3);
    v.q = { min: r3(q(m, 0)), p05: r3(q(m, 0.05)), p50: r3(q(m, 0.5)), p95: r3(q(m, 0.95)), max: r3(q(m, 1)) };
    for (const f of ['over', 'points', 'by']) { const xs = v[f]; v[f] = xs.length ? { min: r3(Math.min(...xs)), p50: r3(q(xs, 0.5)), max: r3(Math.max(...xs)) } : null; }
    delete v.margin; v.lostOn.sort((a, b) => a - b);
  }
  // dominance: in each winning play (the manager's and sensible play's), the ride or shop type that
  // took the most (all of its rides or stalls together: `top`), and the one whose single ride or stall
  // took the most on average (`perUnit`, the best thing to build)
  const count = (key, kind) => {
    const top = {}, share = {};
    let wins = 0;
    for (const p of plays) {
      if (p.status !== 'won' || !(p.variant === 'manager' || p.variant === 'sensible') || !p.earn) continue;
      if (kind && p.kind !== kind) continue;
      if (key === 'perUnit' && !p.count) continue;
      const types = Object.keys(p.earn);
      if (!types.length) continue;
      wins++;
      const val = (t) => (key === 'perUnit' ? p.earn[t] / Math.max(1, p.count[t] || 1) : p.earn[t]);
      const total = types.reduce((a, t) => a + p.earn[t], 0), t = types.sort((a, b) => val(b) - val(a))[0];
      top[t] = (top[t] || 0) + 1;
      (share[t] = share[t] || []).push(p.earn[t] / total);
    }
    return { wins, top: Object.keys(top).sort((a, b) => top[b] - top[a]).map((t) => ({ type: t, plays: top[t], share: r3(top[t] / wins), meanShareOfIncome: r3(share[t].reduce((a, b) => a + b, 0) / share[t].length) })) };
  };
  // (pooled, and per group: the 1,200 management plays outnumber the classic ones, and pooled they hid
  // the classic group's single pirate ship on top in most plays)
  const dominance = { ...count('top'), perUnit: count('perUnit'), byKind: {} };
  for (const kind of ['classic', 'manage']) {
    const c = count('top', kind);
    if (c.wins) dominance.byKind[kind] = { ...c, perUnit: count('perUnit', kind) };
  }
  return { scenarios: by, dominance };
}

/** Which targets a summary misses: a list of sentences (empty: all met). */
export function misses(sum) {
  const out = [];
  for (const id in sum.scenarios) {
    const s = sum.scenarios[id], V = s.variants;
    const chk = (name, field, want, what) => { const v = V[name]; if (v && v[field] < want) out.push(`${id}: ${what} ${(v[field] * 100).toFixed(0)} % (target ${(want * 100).toFixed(0)} %)` + (field === 'winShare' ? ', lost on ' + v.lostOn.join(',') : '')); if (v && v.crashed) out.push(`${id}: ${name} crashed ${v.crashed} times`); if (v && v.errors) out.push(`${id}: ${name} raised errors in ${v.errors} plays`); };
    if (s.kind === 'manage') {
      chk('manager', 'winShare', TARGET.open[id] === undefined ? TARGET.managerWins : TARGET.open[id], 'the manager wins');
      chk('untouched', 'lossShare', TARGET.untouchedLoses, 'left alone loses');
      chk('withoutFix', 'lossShare', TARGET.premiseLoses, 'without the fix loses');
      chk('fixOnly', 'lossShare', TARGET.premiseLoses, 'the fix alone loses');
    } else {
      for (const name in V) {
        if (name === 'unkept' || name === 'idle') chk(name, 'lossShare', TARGET.neglectLoses, name + ' loses');
        else if (name === 'sensible' || name === 'tightLoan') {
          chk(name, 'winShare', TARGET.classicWins, name + ' wins');
          if (V[name].lostOn.indexOf(0) >= 0) out.push(`${id}: ${name} loses on the scenario's own draw`);
        } else chk(name, 'winShare', TARGET.classicOwn, name + ' wins');
      }
    }
  }
  // (held in each group on both readings: the single ride or stall, `perUnit`, and all of a type
  // together, `top`; where TARGET.openDominance lists a group and reading, at that level instead)
  for (const kind in (sum.dominance && sum.dominance.byKind) || {}) {
    const g = sum.dominance.byKind[kind], open = TARGET.openDominance[kind] || {};
    for (const [key, what] of [['perUnit', 'a single'], ['top', 'all of a type together:']]) {
      const d = key === 'top' ? g : g.perUnit, want = open[key] === undefined ? TARGET.dominance : open[key];
      if (d && d.top.length && d.top[0].share > want) out.push(`dominance (${kind}): ${what} ${d.top[0].type} earns most in ${(d.top[0].share * 100).toFixed(0)} % of ${d.wins} winning plays (target at most ${(want * 100).toFixed(0)} %${open[key] === undefined ? '' : ', open'})`);
    }
  }
  return out;
}

function table(sum) {
  const lines = [];
  for (const id in sum.scenarios) {
    const s = sum.scenarios[id];
    const parts = Object.keys(s.variants).map((name) => {
      const v = s.variants[name];
      return `${name} ${v.won}/${v.n} won (margin ${v.q.min}..${v.q.p50}..${v.q.max})`;
    });
    lines.push(`${id.padEnd(13)} ${parts.join('; ')}`);
  }
  lines.push('top earner over ' + sum.dominance.wins + ' winning plays, by type: ' + sum.dominance.top.slice(0, 6).map((t) => `${t.type} ${(t.share * 100).toFixed(0)} %`).join(', '));
  lines.push('  by single ride or stall: ' + sum.dominance.perUnit.top.slice(0, 6).map((t) => `${t.type} ${(t.share * 100).toFixed(0)} %`).join(', '));
  for (const kind in sum.dominance.byKind || {}) {
    const g = sum.dominance.byKind[kind], f = (d) => d.top.slice(0, 4).map((t) => `${t.type} ${(t.share * 100).toFixed(0)} %`).join(', ');
    lines.push(`  ${kind} (${g.wins} wins): by type ${f(g)}; single ${f(g.perUnit)}`);
  }
  return lines.join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === '--job') { process.stdout.write(JSON.stringify(await runJob(JSON.parse(argv[1]))) + '\n'); return; }
  const num = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? Number(argv[i + 1]) : d; };
  const str = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  let classic = argv.includes('--classic'), manage = argv.includes('--manage');
  if (!classic && !manage) classic = manage = true;
  const opt = {
    classic, manage, draws: num('--draws', 10), seeds: num('--seeds', 100), only: str('--only') ? str('--only').split(',') : null,
    premise: !argv.includes('--no-premise'), prices: !argv.includes('--no-prices'),
    variants: str('--variants') ? str('--variants').split(',') : null, from: num('--from', 0), list: str('--list') ? str('--list').split(',').map(Number) : null,
    patch: str('--patch') ? JSON.parse(str('--patch')) : null,
  };
  if (str('--from-raw')) {
    // a summary from saved plays: later files replace the plays of earlier ones (same scenario, variant
    // and draw or layout), so one scenario can be played again after a change without the rest
    const keyOf = (p) => [p.id, p.variant, p.kind === 'manage' ? p.seed : p.simSeed].join(' '), byKey = new Map();
    for (const f of str('--from-raw').split(',')) for (const p of JSON.parse(fs.readFileSync(f, 'utf8'))) byKey.set(keyOf(p), p);
    return report([...byKey.values()], opt, argv);
  }
  if ((opt.patch || opt.list) && argv.includes('--write')) { console.log('--patch plays are for tuning: not written'); process.exit(2); }
  const jn = num('-j', Math.min(8, os.cpus().length));
  const jobs = await jobsFor(opt), t0 = Date.now();
  console.log(`${jobs.length} plays, ${jn} at a time`);
  const raw = str('--raw') || path.join(ROOT, '.tmp/balance-plays.json');
  fs.mkdirSync(path.dirname(raw), { recursive: true });
  fs.writeFileSync(raw + 'l', '');                 // (each play as it ends, one JSON line: <raw>l)
  const plays = await runPool(jobs, jn, (done, n, r) => {
    fs.appendFileSync(raw + 'l', JSON.stringify(r) + '\n');
    if (r.status === 'crashed' || r.errors) console.log(`  ${r.id} ${r.variant} ${r.seed || r.simSeed}: ${r.status} ${r.text}`);
    if (done % 50 === 0 || done === n) console.log(`  ${done}/${n} (${Math.round((Date.now() - t0) / 1000)} s)`);
  });
  fs.writeFileSync(raw, JSON.stringify(plays));
  report(plays, opt, argv);
  console.log('raw plays: ' + raw);
}

function report(plays, opt, argv) {
  const sum = summarise(plays);
  console.log(table(sum));
  const miss = misses(sum);
  console.log(miss.length ? 'targets missed:\n  ' + miss.join('\n  ') : 'every target met');
  if (argv.includes('--write')) {
    const out = { measured: new Date().toISOString().slice(0, 10), draws: opt.draws, seeds: opt.seeds, target: TARGET, ...sum };
    fs.writeFileSync(STATS_FILE, JSON.stringify(out, null, 1) + '\n');
    console.log('wrote ' + path.relative(ROOT, STATS_FILE));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
