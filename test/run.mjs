#!/usr/bin/env node
// Test runner. Runs every test/*.test.mjs; each file default-exports
//   async function (G, t) { ... }
// receiving a FRESH headless sim (see harness.mjs) and assert helpers.
//
// Usage: node test/run.mjs [filter ...] [-j N] [--fast] [--no-load-check] [--verbose]
//   filter           only run test files whose name contains one of the filters
//   -j N             run N test files at a time, one child process per file;
//                    the output still comes in file order (default: 1, in
//                    this process; -j without N: one per CPU)
//   --fast           skip the long plays (FAST_SKIP below)
//   --no-load-check  do not fail the run when a sim file throws while loading
//   --only FILE      (internal, used by -j) run exactly this one test file
//                    and leave out the sim-load check
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { loadSim, makeAsserts, ROOT } from './harness.mjs';

// The long plays --fast leaves out (the scripted scenario and manager plays,
// the six-guest and guest-life runs, the playthrough).
const FAST_SKIP = ['guests-6.test.mjs', 'guests-life.test.mjs', 'manage.test.mjs',
  'manage-balance.test.mjs', 'playthrough.test.mjs', 'balance-scenarios.test.mjs', 'exploits.test.mjs'];

const argv = process.argv.slice(2);
const valued = new Set(['-j', '--only']);
const filters = [];
const opts = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const m = a.match(/^(-j|--only)=?(.*)$/);
  if (m && valued.has(m[1])) {
    if (m[2] !== '') opts[m[1]] = m[2];
    else if (m[1] === '-j' && !/^\d+$/.test(argv[i + 1] || '')) opts['-j'] = String(os.cpus().length);
    else opts[m[1]] = argv[++i];
    continue;
  }
  if (/^-j\d+$/.test(a)) { opts['-j'] = a.slice(2); continue; }
  if (a.startsWith('-')) { opts[a] = true; continue; }
  filters.push(a);
}
const noLoadCheck = !!opts['--no-load-check'];
const verbose = !!opts['--verbose'];
const fast = !!opts['--fast'];
const only = opts['--only'];
const jobs = Math.max(1, parseInt(opts['-j'] || '1', 10) || 1);
const dir = path.join(ROOT, 'test');

let files = fs.readdirSync(dir)
  .filter((f) => f.endsWith('.test.mjs'))
  .filter((f) => (only ? f === only : !filters.length || filters.some((s) => f.includes(s))))
  .sort();
const skipped = fast ? files.filter((f) => FAST_SKIP.includes(f)) : [];
files = files.filter((f) => !skipped.includes(f));

let failed = 0;
let passed = 0;
const t0 = Date.now();

// Synthetic check: every sim-layer file must load headless without throwing.
if (!only) {
  const { errors } = loadSim({ quiet: true });
  if (errors.length) {
    for (const e of errors) {
      console.log(`${noLoadCheck ? 'WARN' : 'FAIL'}  sim-load  src/${e.file}: ${e.error && e.error.message}`);
      if (verbose) console.log(e.error && e.error.stack);
    }
    if (!noLoadCheck) failed++;
  } else {
    console.log('ok    sim-load');
    passed++;
  }
}

async function runOne(f) {
  const t = makeAsserts();
  const started = Date.now();
  try {
    const mod = await import(pathToFileURL(path.join(dir, f)).href);
    if (typeof mod.default !== 'function') throw new Error('test file has no default export function');
    const { G } = loadSim({ quiet: true });
    if (!G) throw new Error('sim layer did not define G');
    await mod.default(G, t);
    passed++;
    console.log(`ok    ${f}  (${t.count} asserts, ${Date.now() - started} ms)`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${f}: ${e && e.message}`);
    const stack = String(e && e.stack || '').split('\n').slice(1, verbose ? 30 : 4).join('\n');
    if (stack) console.log(stack);
  }
}

// One child process per file; its whole output is printed when every file
// before it has been printed, so the log reads as in a serial run.
function runChild(f) {
  return new Promise((resolve) => {
    const args = [fileURLToPath(import.meta.url), '--only', f];
    if (verbose) args.push('--verbose');
    const child = spawn(process.execPath, args, { cwd: ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      const okLine = new RegExp('^ok    ' + f.replace(/[.]/g, '\\.') + ' ', 'm').test(out);
      if (code !== 0 && okLine) out += `FAIL  ${f}: child exited with code ${code}\n`;
      if (!okLine && !/^FAIL  /m.test(out)) out += `FAIL  ${f}: child exited with code ${code} and no result\n`;
      resolve({ out, ok: code === 0 && okLine });
    });
  });
}

if (skipped.length) console.log(`skip  ${skipped.join(', ')}  (--fast)`);
if (jobs > 1 && files.length > 1) {
  const results = new Array(files.length);
  let next = 0, printed = 0;
  const flush = () => {
    while (printed < files.length && results[printed]) {
      const r = results[printed++];
      process.stdout.write(r.out);
      if (r.ok) passed++; else failed++;
    }
  };
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      results[i] = await runChild(files[i]);
      flush();
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, files.length) }, worker));
  flush();
} else {
  for (const f of files) await runOne(f);
}

if (!only) console.log(`\n${passed} passed, ${failed} failed  (${Date.now() - t0} ms)`);
process.exit(failed ? 1 : 0);
