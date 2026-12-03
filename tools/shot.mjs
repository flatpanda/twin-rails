#!/usr/bin/env node
// Playwright screenshot / driver tool for visual verification.
//
// Steps are executed IN THE ORDER GIVEN on the command line, so one run can
// take several screenshots:
//
//   node tools/shot.mjs --eval "G.debug.newSandbox({seed:7})" --out .tmp/shots/a.png \
//                       --eval "G.debug.rot(1)" --out .tmp/shots/b.png
//
// Step options (repeatable, ordered):
//   --eval "<js>"        run JS in the page (expression or statements, may use
//                        await / return); the result is printed as JSON
//   --out <file.png>     take a screenshot now
//   --wait <ms>          sleep
//   --frames <n>         wait for n animation frames
//   --click x,y          left click at page coordinates (CSS px)
//   --rclick x,y         right click
//   --move x,y           move the mouse
//   --drag x1,y1,x2,y2   left-button drag (add ",right" for right button)
//   --key <Key>          press a key (Playwright key names, e.g. Escape, r)
//   --wheel x,y,dy       mouse wheel at a position
//   --pw <script.mjs>    run a Playwright script: export default async (page, api) => {}
//                        api = { shot(file), evalJs(code), frames(n), root, browser,
//                        reopen(): close the tab, open the page again, returns the new page }
// Global options:
//   --browser <engine>   chromium (default), firefox or webkit; the environment
//                        variable SHOT_BROWSER sets the default
//   --size WxH           viewport size (default 1400x900)
//   --dpr <n>            device scale factor (default 1)
//   --clip x,y,w,h       clip rectangle applied to following --out steps ("--clip off" resets)
//   --hash <text>        URL hash, e.g. --hash dev
//   --url <url>          page to open (default: file://<repo>/index.html)
//   --build              run "node build.mjs" first
//   --no-ready           do not wait for window.G.ready
//   --gpu                use the full Chromium binary with GPU rasterisation
//                        (new headless mode); use this for performance numbers
//   --touch              emulate a touch screen (page.touchscreen, CDP touch events)
//   --headed             show the browser window
//   --lang en|zh         browser locale (en-US or zh-CN), which a fresh profile's
//                        game boots in; SHOT_LANG sets the default
//   --skin <preset>      look preset applied once the page first booted (a reopen
//                        keeps what the game stored):
//                        classic, modern or mixed (G.ui.setSkinPreset);
//                        SHOT_SKIN sets the default
//   --strict             exit 1 when console errors or page errors occurred
//   --quiet              do not echo eval results
//
// Console errors, warnings from the page's error badge and uncaught page
// errors are ALWAYS printed.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Must be set before Playwright is imported.
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, '.pw-browsers');

const argv = process.argv.slice(2);
const steps = [];
const cfg = {
  size: [1400, 900], dpr: 1, hash: '', url: '', build: false, ready: true,
  gpu: false, headed: false, strict: false, quiet: false, touch: false,
  browser: process.env.SHOT_BROWSER || 'chromium',
  lang: process.env.SHOT_LANG || '', skin: process.env.SHOT_SKIN || '',
};
const STEP_FLAGS = new Set(['--eval', '--out', '--wait', '--frames', '--click', '--rclick', '--move',
  '--drag', '--key', '--wheel', '--pw', '--clip']);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const next = () => {
    if (i + 1 >= argv.length) { console.error(`shot: missing value for ${a}`); process.exit(2); }
    return argv[++i];
  };
  if (STEP_FLAGS.has(a)) steps.push({ kind: a.slice(2), value: next() });
  else if (a === '--size') cfg.size = next().split(/[x,]/).map(Number);
  else if (a === '--dpr') cfg.dpr = Number(next());
  else if (a === '--browser') cfg.browser = next();
  else if (a === '--hash') cfg.hash = next();
  else if (a === '--lang') cfg.lang = next();
  else if (a === '--skin') cfg.skin = next();
  else if (a === '--url') cfg.url = next();
  else if (a === '--build') cfg.build = true;
  else if (a === '--no-ready') cfg.ready = false;
  else if (a === '--gpu') cfg.gpu = true;
  else if (a === '--headed') cfg.headed = true;
  else if (a === '--touch') cfg.touch = true;
  else if (a === '--strict') cfg.strict = true;
  else if (a === '--quiet') cfg.quiet = true;
  else if (a === '--help' || a === '-h') {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n')
      .filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
    process.exit(0);
  } else { console.error(`shot: unknown option ${a}`); process.exit(2); }
}

const LOCALES = { en: 'en-US', zh: 'zh-CN' };
if (cfg.lang && !LOCALES[cfg.lang]) { console.error(`shot: unknown language ${cfg.lang} (en, zh)`); process.exit(2); }
if (cfg.skin && !/^(classic|modern|mixed)$/.test(cfg.skin)) { console.error(`shot: unknown skin preset ${cfg.skin} (classic, modern, mixed)`); process.exit(2); }

if (cfg.build) {
  execFileSync(process.execPath, [path.join(ROOT, 'build.mjs'), '--quiet'], { stdio: 'inherit' });
}

const engines = await import('playwright');
const engine = { chromium: engines.chromium, firefox: engines.firefox, webkit: engines.webkit }[cfg.browser];
if (!engine) { console.error(`shot: unknown browser ${cfg.browser} (chromium, firefox, webkit)`); process.exit(2); }

// SHOT_ARGS: extra browser command-line switches, space separated (e.g. --enable-precise-memory-info)
// SHOT_VSYNC=1: with --gpu, keep vsync and the frame rate limit (frames paced as on a real display)
const launchOpts = { headless: !cfg.headed, args: (process.env.SHOT_ARGS || '').split(' ').filter(Boolean) };
if (cfg.gpu && cfg.browser === 'chromium') {
  launchOpts.channel = 'chromium';
  launchOpts.args.push('--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-accelerated-2d-canvas');
  // uncapped frames by default (draw costs above 60 fps show); SHOT_VSYNC=1 keeps the display's pace
  if (!process.env.SHOT_VSYNC) launchOpts.args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
}
const browser = await engine.launch(launchOpts);
if (cfg.browser !== 'chromium') console.log(`[shot] ${cfg.browser} ${browser.version()}`);
const context = await browser.newContext({
  viewport: { width: cfg.size[0], height: cfg.size[1] },
  deviceScaleFactor: cfg.dpr,
  hasTouch: cfg.touch,
  locale: cfg.lang ? LOCALES[cfg.lang] : undefined,
});
let page = null, errorCount = 0;
let url = cfg.url || pathToFileURL(path.join(ROOT, 'index.html')).href;
if (cfg.hash) url += '#' + cfg.hash;
let opened = 0;
async function openPage() {
  page = await context.newPage();
  page.on('console', (msg) => {
    const type = msg.type();
    if (type === 'error') { errorCount++; console.log('[console.error] ' + msg.text()); }
    else if (type === 'warning') console.log('[console.warn] ' + msg.text());
  });
  page.on('crash', () => { errorCount++; console.log('[crash] the page crashed'); });
  page.on('pageerror', (err) => {
    errorCount++;
    console.log('[pageerror] ' + (err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n    ') : err));
  });
  await page.goto(url);
  if (cfg.ready) {
    try {
      await page.waitForFunction(() => window.G && window.G.ready === true, null, { timeout: 15000 });
    } catch (e) {
      errorCount++;
      console.log('[shot] WARNING: window.G.ready never became true (boot failed?)');
    }
  }
  if (cfg.lang && !opened) {
    const lang = await page.evaluate(() => window.G && G.i18n ? G.i18n.lang : null);
    if (lang !== cfg.lang) { errorCount++; console.log(`[shot] WARNING: asked for language ${cfg.lang}, the game runs in ${lang}`); }
  }
  if (cfg.skin && !opened) {
    const got = await page.evaluate((p) => window.G && G.ui && G.ui.setSkinPreset ? G.ui.setSkinPreset(p) : null, cfg.skin);
    if (got !== cfg.skin) { errorCount++; console.log(`[shot] WARNING: asked for skin preset ${cfg.skin}, got ${got}`); }
  }
  opened++;
  return page;
}
await openPage();
// "Close the tab and open the file again": the page is closed the way a
// player closes it (its unload handlers run) and a new one is opened in the
// same context, i.e. with the same storage. Returns the new page.
async function reopen() {
  await page.close({ runBeforeUnload: true });
  for (let i = 0; i < 100 && !page.isClosed(); i++) await new Promise((r) => setTimeout(r, 50));
  return openPage();
}

async function frames(n) {
  await page.evaluate((count) => new Promise((resolve) => {
    let left = count;
    const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  }), n);
}

// Accepts an expression ("G.debug.perf()") or statements ("await x; return y").
function wrapJs(code) {
  let isExpr = true;
  try { new Function('return (async () => (' + code + '\n))()'); } catch (e) { isExpr = false; }
  return isExpr ? '(async () => (' + code + '\n))()' : '(async () => {' + code + '\n})()';
}
async function evalJs(code) {
  return page.evaluate(wrapJs(code));
}

let clip = null;
async function shot(file) {
  const out = path.resolve(ROOT, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await frames(2);
  await page.screenshot({ path: out, clip: clip || undefined });
  console.log('[shot] wrote ' + path.relative(ROOT, out));
}
const nums = (s) => s.split(',').map((v) => Number(v));

for (const s of steps) {
  try {
    if (s.kind === 'eval') {
      const r = await evalJs(s.value);
      await frames(2);
      if (!cfg.quiet) console.log('[eval] ' + (r === undefined ? 'undefined' : JSON.stringify(r)));
    } else if (s.kind === 'out') {
      await shot(s.value);
    } else if (s.kind === 'wait') {
      await page.waitForTimeout(Number(s.value));
    } else if (s.kind === 'frames') {
      await frames(Number(s.value));
    } else if (s.kind === 'click' || s.kind === 'rclick') {
      const [x, y] = nums(s.value);
      await page.mouse.click(x, y, { button: s.kind === 'rclick' ? 'right' : 'left' });
      await frames(2);
    } else if (s.kind === 'move') {
      const [x, y] = nums(s.value);
      await page.mouse.move(x, y);
      await frames(2);
    } else if (s.kind === 'drag') {
      const parts = s.value.split(',');
      const button = parts[4] === 'right' ? 'right' : parts[4] === 'middle' ? 'middle' : 'left';
      const [x1, y1, x2, y2] = parts.slice(0, 4).map(Number);
      await page.mouse.move(x1, y1);
      await page.mouse.down({ button });
      await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 });
      await page.mouse.move(x2, y2, { steps: 4 });
      await page.mouse.up({ button });
      await frames(2);
    } else if (s.kind === 'key') {
      await page.keyboard.press(s.value);
      await frames(2);
    } else if (s.kind === 'wheel') {
      const [x, y, dy] = nums(s.value);
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, dy);
      await frames(3);
    } else if (s.kind === 'clip') {
      if (s.value === 'off') clip = null;
      else { const [x, y, width, height] = nums(s.value); clip = { x, y, width, height }; }
    } else if (s.kind === 'pw') {
      const mod = await import(pathToFileURL(path.resolve(ROOT, s.value)).href);
      await mod.default(page, { shot, evalJs, frames, root: ROOT, browser: cfg.browser, reopen });
    }
  } catch (e) {
    errorCount++;
    console.log(`[shot] step --${s.kind} failed: ${e && e.message ? e.message.split('\n')[0] : e}`);
  }
}

// Report what the in-page error badge collected (load errors of single files
// end up here even if the console listener missed them).
try {
  const errs = await page.evaluate(() => (window.__errs ? { count: window.__errs.count, list: window.__errs.list } : null));
  if (errs && errs.count) {
    console.log(`[shot] page error badge: ${errs.count} error(s)`);
    for (const l of errs.list.slice(0, 10)) console.log('    ' + l);
    errorCount += 0; // already counted through pageerror
  }
} catch (e) { /* page may be gone */ }

await browser.close();
if (errorCount === 0) console.log('[shot] no console errors');
process.exit(cfg.strict && errorCount ? 1 : 0);
