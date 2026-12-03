#!/usr/bin/env node
// Build script: inlines src/shell.html, src/*.css and src/*.js into a single
// self-contained index.html. One <script> tag is emitted PER SOURCE FILE so a
// syntax or load error in one module cannot stop the others from loading.
//
// Load order = filename sort order, with ONE exception: a feature's UI half
// (any *.ui.js whose numeric prefix is below 70) is loaded after the engine's
// rendering, UI and audio files (70-89) and before 90-99, because it
// registers drawers, toolbar buttons, sounds etc. at load time. Sim files
// are unaffected.
//
// Usage: node build.mjs [--release] [--strict] [--out path] [--quiet] [--exclude substr,...]
//   --release  the build that ships: without the dev example module
//              (src/97-example*), strict, slimmed (whole-line comments
//              and indentation dropped, line numbers kept) and held to
//              the size budget of docs/fusion/PLAN.md 5.2 (3.2 MB,
//              decimal: 3,200,000 bytes)
//   --strict   exit non-zero when any source file fails the syntax check
//   --out      output path (default: index.html next to this script)
//   --exclude  comma separated substrings; matching src files are left out
// A dev build (no --release) carries the example feature; "index.html#dev"
// switches it on.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, 'src');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : dflt;
};
const release = flag('--release');
const strict = flag('--strict') || release;
// Dev-only source files, left out of a release build. 78-view3d is the
// optional true-3D spike of the fusion plan (stage 4), which never ships.
const DEV_ONLY = ['97-example', '78-view3d'];
const quiet = flag('--quiet');
// PLAN 5.2: the built index.html is at most 3.2 MB (B's was 2.24 MB =
// 2,244,763 bytes, so the plan's MB is decimal).
const SIZE_BUDGET = 3200000;
const outPath = path.resolve(ROOT, opt('--out', 'index.html'));
const excludes = (opt('--exclude', '') || '').split(',').filter(Boolean).concat(release ? DEV_ONLY : []);

// Release slimming: drops whole-line // comments and line indentation outside
// strings, template literals and regular expressions. Lines are kept (an
// emptied line stays as a newline), so line numbers in error reports still
// match the sources.
const REGEX_AFTER_WORD = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
function slimJs(src) {
  const n = src.length;
  let out = '';
  let i = 0;
  let mark = 0; // start of the pending, unchanged run
  const tpl = []; // brace depth at each open ${ of a template literal
  let depth = 0;
  // what came before a '/': 'op' (or start) means a regex may start, 'val' means division
  let prev = 'op';
  let word = '';
  const flush = (to) => { out += src.slice(mark, to); mark = to; };
  const lineStart = () => {
    // at the start of a line in code: drop indentation and a whole-line // comment
    let j = i;
    while (j < n && (src[j] === ' ' || src[j] === '\t')) j++;
    if (src[j] === '/' && src[j + 1] === '/') { while (j < n && src[j] !== '\n') j++; }
    flush(i);
    i = j; mark = j;
  };
  lineStart();
  while (i < n) {
    const c = src[i];
    if (c === '\n') { i++; lineStart(); continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    if (c === '\'' || c === '"') {
      i++;
      while (i < n && src[i] !== c) { if (src[i] === '\\') i++; i++; }
      i++; prev = 'val'; continue;
    }
    if (c === '`' || (c === '}' && tpl.length && tpl[tpl.length - 1] === depth)) {
      if (c === '}') tpl.pop();
      i++;
      // inside a template literal until the closing backtick or a ${
      for (;;) {
        if (i >= n) break;
        const d = src[i];
        if (d === '\\') { i += 2; continue; }
        if (d === '`') { i++; break; }
        if (d === '$' && src[i + 1] === '{') { i += 2; tpl.push(depth); break; }
        i++;
      }
      prev = src[i - 1] === '{' ? 'op' : 'val';
      continue;
    }
    if (c === '/') {
      if (prev === 'op' || (prev === 'word' && REGEX_AFTER_WORD.has(word))) {
        i++;
        let cls = false;
        while (i < n && src[i] !== '\n') {
          const d = src[i];
          if (d === '\\') { i += 2; continue; }
          if (cls) { if (d === ']') cls = false; } else if (d === '[') cls = true; else if (d === '/') break;
          i++;
        }
        i++;
        while (i < n && /[a-z]/.test(src[i])) i++;
        prev = 'val'; continue;
      }
      i++; prev = 'op'; continue;
    }
    if (/[A-Za-z0-9_$\u0080-￿]/.test(c)) {
      const s = i;
      while (i < n && /[A-Za-z0-9_$.\u0080-￿]/.test(src[i]) && !(src[i] === '.' && !/[0-9]/.test(src[s]))) i++;
      word = src.slice(s, i); prev = 'word'; continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    i++;
    prev = (c === ')' || c === ']' || c === '}') ? 'val' : 'op';
  }
  flush(n);
  return out;
}

function listSrc(ext) {
  return fs.readdirSync(SRC)
    .filter((f) => f.endsWith(ext) && !excludes.some((e) => f.includes(e)))
    .sort();
}

const shell = fs.readFileSync(path.join(SRC, 'shell.html'), 'utf8');

// CSS: style.css first, then every other *.css in filename order.
const cssFiles = listSrc('.css').sort((a, b) =>
  (a === 'style.css' ? -1 : b === 'style.css' ? 1 : a < b ? -1 : a > b ? 1 : 0));
const css = cssFiles
  .map((f) => `/* ---- ${f} ---- */\n` + fs.readFileSync(path.join(SRC, f), 'utf8'))
  .join('\n')
  .replace(/<\/style/gi, '<\\/style');

const isDeferredUi = (f) => f.endsWith('.ui.js') && parseInt(f, 10) < 70;
function loadOrder(files) {
  const early = files.filter((f) => !isDeferredUi(f));
  const deferred = files.filter(isDeferredUi);
  let at = early.findIndex((f) => !(parseInt(f, 10) < 90));
  if (at < 0) at = early.length;
  early.splice(at, 0, ...deferred);
  return early;
}
const jsFiles = loadOrder(listSrc('.js'));
let slimSaved = 0;
let bad = 0;
let totalBytes = 0;
const tags = [];
const rows = [];
for (const f of jsFiles) {
  let code = fs.readFileSync(path.join(SRC, f), 'utf8');
  let status = 'ok';
  if (release) {
    // keep the original when the slimmed text would not parse (it never
    // should; the check below reports the original's own error then)
    const slim = slimJs(code);
    let parses = true;
    try { new vm.Script(slim, { filename: 'src/' + f }); } catch (e) { parses = false; }
    if (parses) { slimSaved += code.length - slim.length; code = slim; }
  }
  try {
    // Syntax check only; the script is never run here.
    new vm.Script(code, { filename: 'src/' + f });
  } catch (e) {
    bad++;
    const line = (e.stack || '').split('\n')[0].replace(/^.*:(\d+)$/, 'line $1');
    status = 'SYNTAX ERROR: ' + e.message + (line ? ' (' + line + ')' : '');
  }
  totalBytes += code.length;
  rows.push({ f, bytes: code.length, status });
  if (status !== 'ok') {
    // A file that does not parse cannot run anyway: ship a stub that reports
    // the error with the real file name (browsers would only name index.html).
    const msg = JSON.stringify('src/' + f + ' ' + status);
    tags.push(`<script data-src="${f}">\nconsole.error(${msg}); if (window.__addErr) window.__addErr(${msg});\n</script>`);
    continue;
  }
  // "</script" inside a JS string would terminate the tag early, and "<!--"
  // followed by "<script" switches the HTML tokenizer into a state in which
  // "</script>" no longer closes the element (every later file would be
  // swallowed silently). Both escapes are no-ops inside strings, templates,
  // regular expressions and comments.
  const safe = code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  if (safe !== code) {
    try {
      new vm.Script(safe, { filename: 'src/' + f });
    } catch (e) {
      bad++;
      status = 'CANNOT INLINE: contains "<!--" or "</script" outside a string, regex or comment';
      rows[rows.length - 1].status = status;
      const msg = JSON.stringify('src/' + f + ' ' + status);
      tags.push(`<script data-src="${f}">\nconsole.error(${msg}); if (window.__addErr) window.__addErr(${msg});\n</script>`);
      continue;
    }
  }
  tags.push(`<script data-src="${f}">\n${safe}\n//# sourceURL=src/${f}\n</script>`);
}

// The MIT licence of Lift Hill Tycoon asks for its notice in every copy of
// the code taken from it. The release slimming drops the per-block
// attribution comments, so the built file carries the notice (from
// LICENSES.md) as an HTML comment after the doctype, in every build.
const licences = fs.readFileSync(path.join(ROOT, 'LICENSES.md'), 'utf8');
const mit = (licences.split('## Lift Hill Tycoon (MIT)')[1] || '').match(/```\n([\s\S]*?)\n```/);
if (!mit || !/^MIT License/.test(mit[1]) || mit[1].includes('--')) {
  console.error('build: LICENSES.md has no Lift Hill Tycoon MIT licence block');
  process.exit(1);
}
// The game's own licence (LICENSE) leads the comment.
const own = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8').trim();
if (!/^MIT License/.test(own) || own.includes('--')) {
  console.error('build: LICENSE is not an MIT licence');
  process.exit(1);
}
const notice = '<!--\nTwin Rails Park Tycoon, released under the MIT licence:\n\n' + own + '\n\n' +
  'Parts of this file are adapted from Lift Hill Tycoon, released under the MIT licence:\n\n' +
  mit[1] + '\n-->\n';

const stamp = new Date().toISOString();
const html = shell.replace(/^(<!doctype html>\r?\n?)?/i, (m) => m + notice)
  .split('/*__STYLE__*/').join(css)
  .split('<!--__SCRIPTS__-->').join(tags.join('\n'))
  .split('__BUILD_STAMP__').join(stamp)
  .split('__BUILD_FILES__').join(String(jsFiles.length))
  .split('__BUILD_KIND__').join(release ? 'release' : 'dev');

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html);

if (!quiet) {
  const w = Math.max(...rows.map((r) => r.f.length), 10);
  for (const r of rows) {
    console.log(`  ${r.f.padEnd(w)}  ${String(r.bytes).padStart(7)} B  ${r.status}${isDeferredUi(r.f) ? '  (feature UI: after 70-89)' : ''}`);
  }
}
const bytes = Buffer.byteLength(html, 'utf8');
const over = release && bytes > SIZE_BUDGET;
console.log(
  `build${release ? ' (release)' : ''}: ${jsFiles.length} js, ${cssFiles.length} css -> ${path.relative(ROOT, outPath)} ` +
  `(${bytes} bytes = ${(bytes / 1e6).toFixed(3)} MB` +
  (release ? `, budget ${(SIZE_BUDGET / 1e6).toFixed(1)} MB, slimmed ${(slimSaved / 1e3).toFixed(0)} kB` : '') + ')' +
  (bad ? `, ${bad} file(s) with syntax errors` : ''));
if (over) console.error(`build: ${bytes} bytes is over the release budget of ${SIZE_BUDGET} bytes (PLAN 5.2)`);
if ((bad && strict) || over) process.exit(1);
