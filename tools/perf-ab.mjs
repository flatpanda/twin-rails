#!/usr/bin/env node
// tools/perf-ab.mjs -- what one frame of the renderer costs, build A against
// build B, measured in turns in one browser so that both see the same load
// on the machine (a loaded dev machine moves the frame intervals of
// tools/perf-lowend.mjs by a vsync step or two; this measures CPU time).
//
//   node tools/perf-ab.mjs                         # main's release page against a build of this tree
//   node tools/perf-ab.mjs --a old.html --b new.html --cases flat:1:0,classic:0.25:1
//   node tools/perf-ab.mjs --throttle 5 --speed 1  # throttled, with the sim running
//   node tools/perf-ab.mjs --eval-b "G.prefs.set('detail','low')"
//
// Both pages build the busy park of tools/perf-lowend.mjs (--guests, default
// 1500). Per case (art:zoom:rot) and round, each page draws --frames frames
// back to back: G.render.frame() (JavaScript time only; with --flush also a
// 1 x 1 getImageData of the main canvas, which makes the browser flush the
// frame's drawing and wait for the GPU, so it measures the GPU's work too, at
// the dev machine's speed). Reported: the median
// over rounds of ms per frame, for A and B, and canvas calls per frame.
// With --speed n the sim runs between frames (n ticks per frame / 2), so that
// people walk and new composites are made as in a real frame.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, '.tmp', 'perf-ab');
const argv = process.argv.slice(2);
const cfg = { a: null, b: null, build: true, cases: ['flat:1:0', 'classic:1:0', 'flat:0.25:0', 'classic:0.25:0'], rounds: 5, frames: 30,
  guests: 1500, throttle: 1, speed: 0, evalA: '', evalB: '', size: [1920, 1080], flush: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], v = () => argv[++i];
  if (a === '--a') cfg.a = v();
  else if (a === '--b') cfg.b = v();
  else if (a === '--no-build') cfg.build = false;
  else if (a === '--cases') cfg.cases = v().split(',');
  else if (a === '--rounds') cfg.rounds = Number(v());
  else if (a === '--frames') cfg.frames = Number(v());
  else if (a === '--guests') cfg.guests = Number(v());
  else if (a === '--throttle') cfg.throttle = Number(v());
  else if (a === '--speed') cfg.speed = Number(v());
  else if (a === '--eval-a') cfg.evalA = v();
  else if (a === '--flush') cfg.flush = true;
  else if (a === '--eval-b') cfg.evalB = v();
  else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0]); process.exit(0); }
  else { console.error('perf-ab: unknown option ' + a); process.exit(2); }
}
fs.mkdirSync(OUT_DIR, { recursive: true });
if (!cfg.a) {
  cfg.a = path.join(OUT_DIR, 'main.html');
  fs.writeFileSync(cfg.a, execFileSync('git', ['-C', ROOT, 'show', 'main:index.html'], { maxBuffer: 64 << 20 }));
}
if (!cfg.b) {
  cfg.b = path.join(OUT_DIR, 'tree.html');
  if (cfg.build) execFileSync(process.execPath, [path.join(ROOT, 'build.mjs'), '--release', '--quiet', '--out', cfg.b], { stdio: 'inherit' });
}

const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, channel: 'chromium',
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-accelerated-2d-canvas'] });
const PARK = {
  id: 'perfLowend', seed: 7301, land: { style: 'plains', relief: 0.5, water: 0.5, flora: 0.9 },
  cash: 5000000, maxLoan: 5000000, rate: 5, landPrice: 10000, pricing: 'both', research: { allUnlocked: true },
  park: { rides: 30, coasters: 7, water: 1, transport: 1, scenery: 'lush', staff: { handyman: 24, mechanic: 12, guard: 6, entertainer: 8 }, age: [2, 4], prices: 'fair' },
};
async function open(html, extra) {
  const context = await browser.newContext({ viewport: { width: cfg.size[0], height: cfg.size[1] }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror ' + path.basename(html) + '] ' + (e && e.message)));
  const cdp = await context.newCDPSession(page);
  await page.goto(pathToFileURL(html).href);
  await page.waitForFunction(() => window.G && G.ready, null, { timeout: 60000 });
  await page.evaluate(([def, n, extra]) => {
    G.debug.play();
    G.parkgen.start(def, 1);
    if (G.ui.title.visible) G.ui.title.hide();
    G.ui.closeAllWindows();
    G.weather && G.weather.setFixed && G.weather.setFixed('fair');
    G.save.autosave = false;
    if (n > G.state.park.guests) G.debug.guests(n - G.state.park.guests);
    G.sim.step(150);
    if (n > G.state.park.guests + 5) G.debug.guests(n - G.state.park.guests);
    G.sim.step(1);
    G.sim.setSpeed(0);
    var x = 0, y = 0, k = 0;
    G.rides.list().forEach(function (r) { var t = G.rides.typeOf(r); if (t.kind !== 'shop' && t.kind !== 'facility') { x += r.x + r.w / 2; y += r.y + r.h / 2; k++; } });
    window.__ABcentre = { x: x / k, y: y / k };
    if (extra) (0, eval)(extra);
  }, [PARK, cfg.guests, extra]);
  return { page, cdp };
}
const A = await open(cfg.a, cfg.evalA), B = await open(cfg.b, cfg.evalB);
const CALLS = ['drawImage', 'putImageData', 'fill', 'stroke', 'fillRect', 'clip', 'save'];
async function setCase(p, c) {
  const [art, zoom, rot] = c.split(':');
  await p.page.evaluate(([a, z, r]) => new Promise(function (done) {
    G.skins.set(a, { keep: true }); G.debug.zoom(z); G.debug.rot(r);
    var cc = window.__ABcentre; G.debug.cam(cc.x, cc.y);
    var quiet = 0, n = 0;
    (function f() { var q = G.render.perf; quiet = q.queued === 0 && q.cellsRendered === 0 ? quiet + 1 : 0; if (quiet >= 15 || ++n > 1500) done(); else requestAnimationFrame(f); })();
  }), [art, +zoom, +rot]);
}
async function run(p, frames, count) {
  await p.cdp.send('Emulation.setCPUThrottlingRate', { rate: cfg.throttle });
  const r = await p.page.evaluate(([frames, speed, names, count, flush]) => new Promise(function (done) {
    // between rAF callbacks, so that the game's own loop is not inside the measurement
    requestAnimationFrame(function () {
      setTimeout(function () {
        var cv = G.render.main.canvas, cx = cv.getContext('2d'), P = CanvasRenderingContext2D.prototype, orig = {}, c = {};
        if (count) names.forEach(function (k) { orig[k] = P[k]; c[k] = 0; P[k] = function () { c[k]++; return orig[k].apply(this, arguments); }; });
        var t0 = performance.now(), tick = 0;
        for (var i = 0; i < frames; i++) {
          if (speed) { tick += speed / 2; while (tick >= 1) { G.sim.step(1); tick--; } }
          G.render.frame();
          if (flush) cx.getImageData(0, 0, 1, 1);
        }
        var ms = (performance.now() - t0) / frames;
        if (count) names.forEach(function (k) { P[k] = orig[k]; c[k] = +(c[k] / frames).toFixed(0); });
        done({ ms: ms, calls: c, ents: G.render.perf.ents, groups: G.render.groupStats ? G.render.groupStats() : null });
      }, 0);
    });
  }), [frames, cfg.speed, CALLS, count, cfg.flush]);
  await p.cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  return r;
}
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
console.log(`[perf-ab] a ${path.relative(ROOT, cfg.a)}  b ${path.relative(ROOT, cfg.b)}  throttle ${cfg.throttle}  speed ${cfg.speed}  flush ${cfg.flush}  ${cfg.rounds} rounds x ${cfg.frames} frames`);
const out = [];
for (const c of cfg.cases) {
  await setCase(A, c); await setCase(B, c);
  // warm-up (and the call counts)
  const ca = await run(A, 10, true), cb = await run(B, 10, true);
  const ta = [], tb = [];
  for (let r = 0; r < cfg.rounds; r++) {
    if (r & 1) { tb.push((await run(B, cfg.frames)).ms); ta.push((await run(A, cfg.frames)).ms); }
    else { ta.push((await run(A, cfg.frames)).ms); tb.push((await run(B, cfg.frames)).ms); }
  }
  const ma = med(ta), mb = med(tb);
  const row = { case: c, a: +ma.toFixed(2), b: +mb.toFixed(2), change: +((mb / ma - 1) * 100).toFixed(1), callsA: ca.calls, callsB: cb.calls, entsA: ca.ents, entsB: cb.ents, groupsB: cb.groups };
  out.push(row);
  const fmt = (o) => CALLS.filter((k) => o[k]).map((k) => k + ' ' + o[k]).join(', ');
  console.log(`[perf-ab] ${c.padEnd(16)} A ${row.a.toFixed(2).padStart(6)} ms  B ${row.b.toFixed(2).padStart(6)} ms  (${row.change > 0 ? '+' : ''}${row.change} %)   A: ${fmt(ca.calls)}   B: ${fmt(cb.calls)}`);
}
fs.writeFileSync(path.join(OUT_DIR, 'result.json'), JSON.stringify({ at: new Date().toISOString(), cfg, rows: out }, null, 1));
await browser.close();
