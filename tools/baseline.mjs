#!/usr/bin/env node
// Baseline recorder: the numbers a port may move, in one JSON file, so a
// change can be judged by its deltas (docs/fusion/PLAN.md section 2.5 item 4).
//
//   node tools/baseline.mjs <name> [-j N] [--only designs,classic,manage,perf] [--manage-seeds 1,2,...]
//       measure and write test/baselines/<name>.json
//   node tools/baseline.mjs --diff <name> [-j N] [--only ...] [--perf-gate]
//       measure and print every value that differs from test/baselines/<name>.json;
//       exit code 1 when a deterministic value differs (with --perf-gate, for
//       integration steps, also when a perf value is outside its tolerance)
//
// What is recorded (headless, through test/harness.mjs):
//   designs  the built-in track designs, each placed on level ground and given
//            a test lap as test/rides-designs.test.mjs does: excitement,
//            intensity, nausea, lap time, length, top speed, highest and
//            lowest vertical g, lateral g, drops, inversions
//   classic  every classic scenario played to its deadline by the scripted
//            player (test/balance-scenarios.player.mjs): sensible play and the
//            neglect styles, with status, the verdict values the EXPECT bands
//            of test/balance-scenarios.test.mjs check (over, points, by, least
//            cash, most owed), the final month and the game's state hash; meadow
//            also played by the small `modest` park, a scenario with a `spare`
//            band also with a bank that lends two thirds (tightBank)
//   manage   every management scenario on layouts 1-6 (one part per scenario
//            and layout; --manage-seeds 1,2 measures and compares fewer): the
//            manager and the park left untouched (test/manage-balance.test.mjs),
//            the same fields plus the decline markers maxBroken6 and maxDirty12
//   perf     the "ms per tick" lines the perf-printing tests write (guests,
//            staff, trains, walk), compared with a +-15 % tolerance and
//            printed separately as "perf (indicative)"
// designs, classic and manage are deterministic and compared exactly.
// Perf is measured after everything else, with nothing else running; judge
// it on a quiet machine only (median of three runs at integration steps).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadSim, ROOT } from '../test/harness.mjs';
import { play, verdict } from '../test/balance-scenarios.player.mjs';
import { EXPECT } from '../test/balance-scenarios.test.mjs';

const SELF = fileURLToPath(import.meta.url);
const OUT_DIR = path.join(ROOT, 'test', 'baselines');
const PERF_TESTS = ['guests.test.mjs', 'staff.test.mjs', 'trains.test.mjs', 'walk.test.mjs'];
const PERF_TOL = 0.15;
const GROUPS = ['designs', 'classic', 'manage', 'perf'];
const MANAGE_SEEDS = '1,2,3,4,5,6';          // the layouts of test/manage-balance.test.mjs (PLAY_ALL)

const argv = process.argv.slice(2);
const opt = {};
const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '-j' || a === '--only' || a === '--part' || a === '--diff' || a === '--manage-seeds') opt[a] = argv[++i];
  else if (/^-j\d+$/.test(a)) opt['-j'] = a.slice(2);
  else if (a.startsWith('--')) opt[a] = true;
  else pos.push(a);
}

const r4 = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 1e4) / 1e4 : v);

// ---------------------------------------------------------------- the parts
function measureDesigns() {
  const G = loadSim({ quiet: true }).G;
  const out = {};
  for (const ds of G.track.designs()) {
    G.newGame({ seed: 9, mapSize: 64, generator: G.mapgen.flat, noMoney: true });
    G.rides.autoService = true;
    const r = G.track.placeDesign({ design: ds.id, x: 24, y: 30, dir: 1 }, { unlocked: true });
    if (!r.ok) { out[ds.id] = { err: 'placeDesign ' + r.err }; continue; }
    const ride = G.rides.get(r.id), type = G.rides.typeOf(ride);
    const run = G.trains.testRun(ride, 9000);
    if (!run.ok) { out[ds.id] = { err: 'testRun ' + run.err }; continue; }
    const m = ride.tk.meas, b = G.rides.kindOf(ride).baseRatings(ride, type);
    out[ds.id] = {
      e: r4(b.excitement), i: r4(b.intensity), n: r4(b.nausea), time: r4(m.time), len: r4(m.len), vmax: r4(m.vmax),
      gp: r4(m.gp), gn: r4(m.gn), gl: r4(m.gl), drops: m.drops, inv: m.inv,
    };
  }
  return out;
}

// minCash: the least month-end cash ("never deep in the red"); maxLoan: the
// most owed up to the win (or the end), the `spare` band of a scenario;
// attractions and staff at the end: the small-park bounds of `modest`.
function summarise(G, run) {
  const v = verdict(G, run), ms = run.months, last = ms[ms.length - 1] || {};
  return {
    status: run.status, reason: run.reason || null, wonIn: run.wonIn || null,
    over: r4(v.over), points: r4(v.points), by: r4(v.by), text: v.text,
    minCash: ms.length ? Math.min(...ms.map((m) => m.cash)) : null,
    maxLoan: ms.length ? Math.max(...ms.slice(0, run.wonIn || ms.length).map((m) => m.loan)) : null,
    attractions: G.rides.list().filter(G.rides.isAttraction).length, staff: G.staff.count(),
    final: { guests: last.guests, rating: last.rating, cash: last.cash, loan: last.loan, value: last.value, rides: last.rides },
    errors: run.errors.length, refused: run.log.length, hash: G.debug.hash(),
  };
}

// As test/balance-scenarios.test.mjs plays them: sensible and the neglect
// styles; meadow also by the small `modest` park; a scenario whose band has
// `spare` also with a bank that lends two thirds of its credit (tightBank).
function measureClassic(id) {
  const G0 = loadSim({ quiet: true }).G, d = G0.scenarios.get(id);
  const out = {};
  for (const style of ['sensible', 'unkept'].concat(d.build ? ['idle'] : [], id === 'meadow' ? ['modest'] : [])) {
    const G = loadSim({ quiet: true }).G;
    out[style] = summarise(G, play(G, id, style));
  }
  if (EXPECT[id] && EXPECT[id].spare) {
    const G = loadSim({ quiet: true }).G, td = G.scenarios.get(id);
    td.maxLoan = Math.round(d.maxLoan * 2 / 3);
    out.tightBank = Object.assign({ bankLends: td.maxLoan / 100 }, summarise(G, play(G, id, 'sensible')));
  }
  return out;
}

// One layout (seed) of a management scenario, as test/manage-balance.test.mjs
// plays it: the manager and the park left untouched, with the decline markers
// its DECLINE checks (rides broken in the last half year, the dirty share of
// the paths in the last year).
function measureManage(id, seed) {
  const out = {};
  for (const style of ['sensible', 'untouched']) {
    const G = loadSim({ quiet: true }).G, run = play(G, id, style, { seed });
    out[style] = Object.assign(summarise(G, run), {
      maxBroken6: Math.max(0, ...run.months.slice(-6).map((m) => m.broken)),
      maxDirty12: r4(Math.max(0, ...run.months.slice(-12).map((m) => m.dirty))),
    });
  }
  return out;
}

function runPart(part) {
  const [kind, id, seed] = part.split(':');
  if (kind === 'designs') return measureDesigns();
  if (kind === 'classic') return measureClassic(id);
  if (kind === 'manage') return measureManage(id, +seed);
  throw new Error('unknown part ' + part);
}

// A child process per part (-j): its JSON comes back on stdout.
function child(args) {
  return new Promise((resolve, reject) => {
    const c = spawn(process.execPath, [SELF].concat(args), { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(args.join(' ') + ' exited ' + code + ': ' + err.slice(0, 2000)))));
  });
}

// The perf lines of the perf-printing tests, run serially in one child.
// A line is keyed by its test file and its text with the numbers taken out
// ("guests.test.mjs: # guests, # path tiles, ..."): the counts come out of the
// sim, so a port that spawns one guest more must not lose the comparison.
// The counts are kept beside the value, for information only.
async function measurePerf() {
  const text = await new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(ROOT, 'test', 'run.mjs')].concat(PERF_TESTS), { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    c.on('close', () => resolve(out));
  });
  const out = {};
  let pending = [];
  for (const line of text.split('\n')) {
    // (a test's own lines come before its "ok <file>" line)
    const done = /^(?:ok|FAIL)\s+(\S+\.test\.mjs)/.exec(line);
    if (done) {
      for (const p of pending) out[done[1] + ': ' + p.label.replace(/\d+(\.\d+)?/g, '#')] = { ms: p.ms, counts: p.label };
      pending = [];
      continue;
    }
    const m = /([\d.]+) ms per tick/.exec(line);
    if (m) pending.push({ label: line.slice(0, m.index).trim().replace(/[:,\s]+$/, ''), ms: +m[1] });
  }
  return out;
}

async function measure(groups, jobs, seeds) {
  const G0 = loadSim({ quiet: true }).G;
  const parts = [];
  if (groups.includes('designs')) parts.push('designs');
  if (groups.includes('classic')) for (const d of G0.scenarios.list()) parts.push('classic:' + d.id);
  if (groups.includes('manage')) for (const d of G0.scenarios.list('manage')) for (const s of seeds) parts.push('manage:' + d.id + ':' + s);
  const res = {};
  let next = 0;
  const t0 = Date.now();
  const worker = async () => {
    while (next < parts.length) {
      const p = parts[next++];
      const t1 = Date.now();
      res[p] = jobs > 1 ? JSON.parse(await child(['--part', p])) : runPart(p);
      process.stderr.write('  ' + p + ' (' + ((Date.now() - t1) / 1000).toFixed(1) + ' s)\n');
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, Math.max(1, parts.length)) }, worker));
  const out = { meta: { at: new Date().toISOString(), node: process.version, seconds: 0 } };
  if (groups.includes('designs')) out.designs = res.designs;
  if (groups.includes('classic')) { out.classic = {}; for (const p of parts) if (p.startsWith('classic:')) out.classic[p.slice(8)] = res[p]; }
  if (groups.includes('manage')) {
    out.manage = {};
    for (const p of parts) if (p.startsWith('manage:')) { const [, id, s] = p.split(':'); (out.manage[id] = out.manage[id] || {})[s] = res[p]; }
  }
  if (groups.includes('perf')) { process.stderr.write('  perf (serial, nothing else running)\n'); out.perf = await measurePerf(); }
  out.meta.seconds = Math.round((Date.now() - t0) / 1000);
  return out;
}

// ---------------------------------------------------------------- diff
function flatten(o, pre, acc) {
  for (const k of Object.keys(o || {})) {
    const v = o[k], p = pre ? pre + '.' + k : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, p, acc);
    else acc[p] = v;
  }
  return acc;
}

// The exit code counts the deterministic deltas only; perf is indicative
// (PLAN 2.5 item 4) and counts too only with --perf-gate, for integrators.
function diff(base, cur, groups, perfGate) {
  let bad = 0;
  const det = [], perf = [];
  for (const g of groups.filter((x) => x !== 'perf')) {
    // (fewer layouts measured with --manage-seeds: only those are compared)
    const bg = g === 'manage' ? onlyMeasured(base[g], cur[g]) : base[g];
    const a = flatten(bg, g, {}), b = flatten(cur[g], g, {});
    for (const k of new Set(Object.keys(a).concat(Object.keys(b)))) {
      if (JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
      const d = typeof a[k] === 'number' && typeof b[k] === 'number' ? '  (' + (b[k] - a[k] >= 0 ? '+' : '') + r4(b[k] - a[k]) + ')' : '';
      det.push('  ' + k + ': ' + JSON.stringify(a[k]) + ' -> ' + JSON.stringify(b[k]) + d);
    }
  }
  console.log('deterministic values: ' + det.length + ' delta(s)');
  for (const l of det) console.log(l);
  bad += det.length;
  if (groups.includes('perf')) {
    const a = base.perf || {}, b = cur.perf || {};
    let out = 0;
    console.log('perf (indicative, +-' + PERF_TOL * 100 + ' %):');
    for (const k of new Set(Object.keys(a).concat(Object.keys(b)))) {
      const x = a[k], y = b[k];
      if (x === undefined || y === undefined) { console.log('  ' + k + ': ' + (x && x.ms) + ' -> ' + (y && y.ms) + '  MISSING'); out++; continue; }
      const rel = x.ms ? (y.ms - x.ms) / x.ms : 0, ok = Math.abs(rel) <= PERF_TOL;
      if (!ok) out++;
      perf.push(k);
      console.log('  ' + k + ': ' + x.ms + ' -> ' + y.ms + ' ms/tick  (' + (rel >= 0 ? '+' : '') + (rel * 100).toFixed(1) + ' %)' + (ok ? '' : '  OUTSIDE') +
        (x.counts !== y.counts ? '  [counts: ' + x.counts + ' -> ' + y.counts + ']' : ''));
    }
    console.log('perf: ' + out + ' outside the tolerance' + (perfGate ? ' (gated)' : ' (not gated; --perf-gate counts them)'));
    if (perfGate) bad += out;
  }
  return bad;
}

function onlyMeasured(base, cur) {
  const out = {};
  for (const id of Object.keys(base || {})) {
    if (!cur || !cur[id]) { out[id] = base[id]; continue; }
    out[id] = {};
    for (const seed of Object.keys(base[id])) if (seed in cur[id]) out[id][seed] = base[id][seed];
  }
  return out;
}

// ---------------------------------------------------------------- main
if (opt['--part']) {
  process.stdout.write(JSON.stringify(runPart(opt['--part'])));
} else {
  const groups = opt['--only'] ? String(opt['--only']).split(',').filter((g) => GROUPS.includes(g)) : GROUPS;
  const jobs = Math.max(1, parseInt(opt['-j'] || String(Math.min(8, os.cpus().length)), 10) || 1);
  const name = opt['--diff'] || pos[0];
  if (!name || !/^[\w.-]+$/.test(name)) {
    console.error('usage: node tools/baseline.mjs <name> | --diff <name>  [-j N] [--only ' + GROUPS.join(',') + '] [--manage-seeds 1,2,...] [--perf-gate]');
    process.exit(2);
  }
  const file = path.join(OUT_DIR, name + '.json');
  const seeds = String(opt['--manage-seeds'] || MANAGE_SEEDS).split(',').map(Number).filter((n) => n > 0);
  const cur = await measure(groups, jobs, seeds);
  if (opt['--diff']) {
    const base = JSON.parse(fs.readFileSync(file, 'utf8'));
    console.log('baseline ' + path.relative(ROOT, file) + ' (' + base.meta.at + ') against the working tree, ' + cur.meta.seconds + ' s');
    process.exit(diff(base, cur, groups, !!opt['--perf-gate']) ? 1 : 0);
  } else {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(cur, null, 1) + '\n');
    const n = Object.keys(flatten(cur, '', {})).length;
    console.log('wrote ' + path.relative(ROOT, file) + ': ' + n + ' values in ' + cur.meta.seconds + ' s');
  }
}
