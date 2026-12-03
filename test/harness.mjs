// Headless sim harness: loads every src/*.js that is NOT a *.ui.js file into
// a fresh node:vm context (no window, document, canvas, localStorage, ...)
// and returns the resulting global G. Each file is run in its own try/catch
// so one broken module does not hide the others.
//
//   import { loadSim } from './harness.mjs';
//   const { G, errors } = loadSim();
//   G.newGame({ seed: 1 });
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SRC = path.join(ROOT, 'src');

export function simFiles() {
  return fs.readdirSync(SRC)
    .filter((f) => f.endsWith('.js') && !f.endsWith('.ui.js'))
    .sort();
}

/**
 * @param {object} [opts]
 * @param {(name: string) => boolean} [opts.filter]  only load matching files
 * @param {boolean} [opts.quiet]  do not print load errors
 * @returns {{G: any, errors: {file: string, error: Error}[], context: object}}
 */
export function loadSim(opts = {}) {
  // Deliberately minimal sandbox: only `console`. Standard ECMAScript globals
  // (Math, JSON, Date, typed arrays, ...) exist in every vm context.
  const sandbox = { console };
  const context = vm.createContext(sandbox);
  const errors = [];
  for (const f of simFiles()) {
    if (opts.filter && !opts.filter(f)) continue;
    const code = fs.readFileSync(path.join(SRC, f), 'utf8');
    try {
      vm.runInContext(code, context, { filename: 'src/' + f });
    } catch (error) {
      errors.push({ file: f, error });
      if (!opts.quiet) console.error(`[harness] load error in src/${f}: ${error && error.stack || error}`);
    }
  }
  const G = vm.runInContext('typeof G === "undefined" ? undefined : G', context);
  return { G, errors, context };
}

/**
 * Asserts that note a failure and go on, for the long balance plays: `t` the runner's asserts (which
 * throw), `fails` the array that collects the messages. The test fails at its end with the list.
 */
export function gathering(t, fails) {
  const soft = {};
  for (const k of ['ok', 'eq', 'ne', 'near', 'deepEq']) soft[k] = (...a) => { try { t[k](...a); } catch (e) { fails.push(e.message); } };
  return soft;
}

/** Assert helpers handed to every test. They throw on failure. */
export function makeAsserts() {
  let count = 0;
  const fail = (msg) => { throw new Error(msg); };
  const j = (v) => JSON.stringify(v);
  return {
    get count() { return count; },
    ok(v, msg) { count++; if (!v) fail(msg || 'expected truthy, got ' + j(v)); },
    eq(a, b, msg) { count++; if (a !== b) fail((msg ? msg + ': ' : '') + 'expected ' + j(b) + ', got ' + j(a)); },
    ne(a, b, msg) { count++; if (a === b) fail((msg ? msg + ': ' : '') + 'expected values to differ, both ' + j(a)); },
    near(a, b, eps, msg) {
      count++;
      if (!(Math.abs(a - b) <= (eps === undefined ? 1e-6 : eps))) {
        fail((msg ? msg + ': ' : '') + 'expected ' + b + ' +- ' + eps + ', got ' + a);
      }
    },
    // Structural equality through JSON (objects created inside the vm context
    // have foreign prototypes, so node:assert deepStrictEqual does not work).
    deepEq(a, b, msg) {
      count++;
      const ja = j(a), jb = j(b);
      if (ja !== jb) {
        fail((msg ? msg + ': ' : '') + 'deep mismatch\n  got      ' + String(ja).slice(0, 300) +
          '\n  expected ' + String(jb).slice(0, 300));
      }
    },
    throws(fn, msg) {
      count++;
      let threw = false;
      try { fn(); } catch (e) { threw = true; }
      if (!threw) fail(msg || 'expected function to throw');
    },
    fail,
    /** A second, independent sim instance (e.g. for determinism tests). */
    fresh() { return loadSim({ quiet: true }).G; },
  };
}
