#!/usr/bin/env node
// Low-end machine harness: the game in Chromium with the main thread slowed
// down by CDP (Emulation.setCPUThrottlingRate), at 1920 x 1080, DPR 1, to
// stand in for a laptop with a fifth of the dev machine's single-core speed
// (an Intel N50 against an Apple M4 Max). docs/perf-lowend.md has the
// targets, the method and the measured figures.
//
//   node tools/perf-lowend.mjs [options]
//
// What it measures, every figure with the throttle on:
//   boot      page load to the first painted title screen (fresh profile),
//             median of --boots runs (default 3)
//   steady    per scene x art skin x shell skin x zoom x rotation x speed:
//             --runs windows (default 3) of --secs seconds of real frames
//             each; per window the frame interval (rAF to rAF: what the
//             player sees) as median / p95 / max, the main-thread ms per
//             frame of the game's own work (sim, render, UI, input and the
//             save pump: per frame, median and p95), the sim ticks run
//             against the ticks real time asks for (1.00 = the sim keeps
//             real time), the long tasks the browser reported, and the load
//             average of the machine. A row reports the MEDIAN of its runs,
//             never the best one. Busy 1x rows run again with the crowd
//             detail set to Full ("full" columns).
//   ui        busy park, zoom 1, 1x, steady windows with the UI in use: the
//             ride list open (both shells), the Silver Arrow coaster design
//             following a moving pointer, and the pointer moving with no tool
//             (the hover pick); plus the input delay of the pointer moves
//             (the event to the end of the next frame drawn after it; Event
//             Timing leaves continuous events out) and of keys (Event Timing)
//   simTick   per scene: ms per sim tick of G.sim.step (paused game, no
//             drawing), so the sim's own cost is seen apart from the frame
//   hitches   one-off costs, each group in a FRESH page (the scene loaded
//             from its save, so the caches of the action are cold): art skin
//             switch both ways (also after a rotation), shell skin switch,
//             rotation, zoom to the minimum and back, opening the big windows
//             (guest list, ride list, finances, staff, park; the first two
//             again in the classic look), a manual save, loading it, a month
//             rollover with the autosave, and the rotate keys pressed every
//             0.4 s for 4 s while the pointer moves (at 4x busy, 8x stress):
//             the time the action took itself and the longest frame interval
//             after it
//
// Verdicts (the targets of docs/perf-lowend.md section 1): frames come at
// multiples of the 60 Hz vsync, so a frame that needs 34 ms shows at 33 or
// at 50 ms by chance; a row is judged on the main-thread ms per frame of
// the game's own work instead, against 30 / 45 ms (busy 1x: median <= 30,
// p95 <= 45 and sim/real >= 0.97; busy 2x: sim/real; stress 1x: median <=
// 45 and sim/real; stress at the top speed: no frame interval > 250 ms).
// The frame-interval verdict (33 / 50 ms with 0.5 ms of vsync slack) is
// shown beside it. The game's own work leaves out the browser's own
// main-thread work (raster recording, compositing), which the interval
// includes.
//
// Scenes (each made once per run, unthrottled, and saved; every page that
// measures a scene loads that save, as a player loads a park):
//   busy      a generated 96 x 96 park: 30 attractions (7 coasters, a water
//             ride, a railway), 17 stalls, lush scenery, 50 staff, topped up
//             to 1,500 guests; camera on the middle of the attractions
//   stress    the same park topped up to 3,000 guests
//   colossus  the management scenario Colossus Fields, 4 months in (about
//             1,500 guests), seen from its saved camera (the park gate)
//   goldspire the management scenario Goldspire, 4 months in
// The guest count of busy and stress is topped up again before every window.
//
// Options:
//   --throttle n        CPU slow-down rate (default 5; 1 = none)
//   --size WxH          viewport (default 1920x1080)   --dpr n (default 1)
//   --html path         page to measure (default: a release build of this tree
//                       made into .tmp/perf-lowend/index.html)
//   --no-build          use --html (or .tmp/perf-lowend/index.html) as it is
//   --scenes a,b        busy,stress,colossus,goldspire (default all four)
//   --skins a,b         flat,classic        --shells a,b   modern,classic
//   --zooms a,b         default 1,0.25      --rots a,b     default 0,1
//   --speeds-busy a,b   default 1,2         --speeds-stress a,b   default 1,8
//                       (colossus and goldspire use the busy speeds)
//   --secs n            length of each steady window (default 5)
//   --runs n            steady windows per row; the row reports their median (default 3)
//   --no-full           leave out the Full crowd detail runs of busy 1x
//   --preroll ms        frames run at the window's speed before it is measured
//                       (default 2500), so that the frame loop and the automatic
//                       low detail (they adapt to slow frames) have settled
//   --max-load x        before every window wait (up to --load-wait s, default
//                       120) until the 1-minute load average is <= x (default 8);
//                       a window measured above it is flagged "loaded"
//   --only a,b          parts to run: boot,steady,ui,simtick,hitches (default all)
//   --quick             one shell (modern), rotation 0 only, 3 s windows, 1 run
//   --profile           instead of the parts above: CPU profiles of the cases
//                       of --profile-cases (default
//                       busy:flat:modern:1:0:1,busy:classic:modern:1:0:1,
//                       busy:flat:modern:0.25:0:1,stress:flat:modern:1:0:8,
//                       i.e. scene:art:shell:zoom:rot:speed; scene:sim profiles
//                       the sim alone, G.sim.step with the game paused), --profile-secs
//                       each (default 6): writes .tmp/perf-lowend/<case>.cpuprofile
//                       and prints the top --top (default 25) functions by self
//                       time, split into sim / render / ui / save / input /
//                       other (GC, the browser's own frame work, idle), in ms
//                       per frame, and for the sim also per tick; then the top
//                       functions by inclusive time inside a phase
//   --detail mode       the crowd detail of the profiled cases: auto (default), full, low
//   --gpu / --no-gpu    full Chromium with GPU raster and vsync (default), or
//                       the headless shell with software raster (a pessimistic
//                       bound for a weak GPU: every blit on the CPU)
//   --json path         where the JSON goes (default .tmp/perf-lowend/result.json)
//   --headed
//
// The throttle slows the renderer's main thread only: GPU raster and the
// compositor run at the dev machine's speed, so a weak integrated GPU is not
// modelled (--no-gpu bounds it from the other side). Frames are paced by
// vsync (60 Hz) as on a real display.
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, '.pw-browsers');
const OUT_DIR = path.join(ROOT, '.tmp', 'perf-lowend');

// ------------------------------------------------------------------ options
const argv = process.argv.slice(2);
const cfg = {
  throttle: 5, size: [1920, 1080], dpr: 1, html: '', build: true,
  scenes: ['busy', 'stress', 'colossus', 'goldspire'], skins: ['flat', 'classic'], shells: ['modern', 'classic'],
  zooms: [1, 0.25], rots: [0, 1], speedsBusy: [1, 2], speedsStress: [1, 8], secs: 5, runs: 3, full: true, preroll: 2500,
  maxLoad: 8, loadWait: 120,
  only: ['boot', 'steady', 'ui', 'simtick', 'hitches'], boots: 3,
  profile: false, profileCases: 'busy:flat:modern:1:0:1,busy:classic:modern:1:0:1,busy:flat:modern:0.25:0:1,stress:flat:modern:1:0:8',
  profileSecs: 6, top: 25, detail: 'auto', gpu: true, json: path.join(OUT_DIR, 'result.json'), headed: false,
};
const list = (s) => s.split(',').filter(Boolean);
const nums = (s) => list(s).map(Number);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], next = () => { if (i + 1 >= argv.length) { console.error('perf-lowend: missing value for ' + a); process.exit(2); } return argv[++i]; };
  if (a === '--throttle') cfg.throttle = Number(next());
  else if (a === '--size') cfg.size = next().split(/[x,]/).map(Number);
  else if (a === '--dpr') cfg.dpr = Number(next());
  else if (a === '--html') cfg.html = path.resolve(next());
  else if (a === '--no-build') cfg.build = false;
  else if (a === '--scenes') cfg.scenes = list(next());
  else if (a === '--skins') cfg.skins = list(next());
  else if (a === '--shells') cfg.shells = list(next());
  else if (a === '--zooms') cfg.zooms = nums(next());
  else if (a === '--rots') cfg.rots = nums(next());
  else if (a === '--speeds-busy') cfg.speedsBusy = nums(next());
  else if (a === '--speeds-stress') cfg.speedsStress = nums(next());
  else if (a === '--secs') cfg.secs = Number(next());
  else if (a === '--runs') cfg.runs = Math.max(1, Number(next()) | 0);
  else if (a === '--no-full') cfg.full = false;
  else if (a === '--preroll') cfg.preroll = Number(next());
  else if (a === '--max-load') cfg.maxLoad = Number(next());
  else if (a === '--load-wait') cfg.loadWait = Number(next());
  else if (a === '--only') cfg.only = list(next());
  else if (a === '--boots') cfg.boots = Number(next());
  else if (a === '--quick') { cfg.shells = ['modern']; cfg.rots = [0]; cfg.secs = 3; cfg.runs = 1; }
  else if (a === '--profile') cfg.profile = true;
  else if (a === '--profile-cases') cfg.profileCases = next();
  else if (a === '--profile-secs') cfg.profileSecs = Number(next());
  else if (a === '--top') cfg.top = Number(next());
  else if (a === '--detail') cfg.detail = next();
  else if (a === '--gpu') cfg.gpu = true;
  else if (a === '--no-gpu') cfg.gpu = false;
  else if (a === '--json') cfg.json = path.resolve(next());
  else if (a === '--headed') cfg.headed = true;
  else if (a === '--help' || a === '-h') {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
    process.exit(0);
  } else { console.error('perf-lowend: unknown option ' + a); process.exit(2); }
}

// Targets (owner, 2026-12-03; docs/perf-lowend.md). Frames come at multiples of the 60 Hz vsync
// (16.7, 33.3, 50 ms, give or take 0.1 ms of jitter): VSYNC_SLACK lets "33 ms" mean "every second
// vsync", i.e. 30 fps, and "50 ms" every third. The verdict itself is on the main-thread ms of the
// game's work (MAIN), which does not jump by vsync steps.
const VSYNC_SLACK = 0.5;
const TARGET = {
  busy: { median: 33, p95: 50, simRatio: 0.97, mainMedian: 30, mainP95: 45 },
  stress: { median: 50, simRatio: 0.97, maxFrameTop: 250, mainMedian: 45 },
  hitch: 250, boot: 4000,
};
const kindOf = (scene) => (scene === 'stress' ? 'stress' : 'busy');

// ------------------------------------------------------------------ page
fs.mkdirSync(OUT_DIR, { recursive: true });
let html = cfg.html || path.join(OUT_DIR, 'index.html');
if (cfg.build && !cfg.html) execFileSync(process.execPath, [path.join(ROOT, 'build.mjs'), '--release', '--quiet', '--out', html], { stdio: 'inherit' });
if (!fs.existsSync(html)) { console.error('perf-lowend: no page at ' + html); process.exit(2); }
const URL = pathToFileURL(html).href;

const { chromium } = await import('playwright');
const launchOpts = { headless: !cfg.headed, args: [] };
if (cfg.gpu) {
  launchOpts.channel = 'chromium';
  launchOpts.args.push('--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-accelerated-2d-canvas');
}
const browser = await chromium.launch(launchOpts);
const load1 = () => Math.round(os.loadavg()[0] * 10) / 10;
const result = {
  at: new Date().toISOString(), browser: browser.version(), page: path.relative(ROOT, html), bytes: fs.statSync(html).size,
  build: null, cfg: { throttle: cfg.throttle, size: cfg.size.join('x'), dpr: cfg.dpr, gpu: cfg.gpu, secs: cfg.secs, runs: cfg.runs, maxLoad: cfg.maxLoad, cores: os.cpus().length },
  load: { start: os.loadavg().map((v) => Math.round(v * 10) / 10), end: null, max: 0, flagged: 0 },
  targets: TARGET, boot: null, scenes: {}, steady: [], ui: [], simTick: {}, hitches: [], profiles: [], errors: [],
};
const log = (s) => console.log('[perf-lowend] ' + s);

async function newPage() {
  const context = await browser.newContext({ viewport: { width: cfg.size[0], height: cfg.size[1] }, deviceScaleFactor: cfg.dpr });
  const page = await context.newPage();
  page.on('pageerror', (e) => { result.errors.push(String(e && e.message || e)); console.log('[pageerror] ' + (e && e.message)); });
  page.on('console', (m) => { if (m.type() === 'error') { result.errors.push(m.text()); console.log('[console.error] ' + m.text()); } });
  const cdp = await context.newCDPSession(page);
  return { context, page, cdp };
}
const throttle = (cdp, rate) => cdp.send('Emulation.setCPUThrottlingRate', { rate });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The machine's load before a window: wait for it to come down to --max-load (up to --load-wait s).
async function quiet() {
  const t0 = Date.now();
  let l = load1();
  while (l > cfg.maxLoad && Date.now() - t0 < cfg.loadWait * 1000) { await sleep(3000); l = load1(); }
  if (l > result.load.max) result.load.max = l;
  return { load: l, waited: Math.round((Date.now() - t0) / 1000), loaded: l > cfg.maxLoad };
}

// ------------------------------------------------------------------ in-page recorder
// Named wrappers round the phases of the boot loop (99-boot.ui.js): they time each phase per
// frame, and they name the phase in a CPU profile. A frame ends in a rAF callback that runs after
// the game's own (both re-register every frame, the game's first). Event Timing entries (an input
// event to the paint after it) are kept while L.on.
const RECORDER = `(function () {
  if (window.__LE) return 1;
  var now = performance.now.bind(performance), cur = { sim: 0, ticks: 0, render: 0, ui: 0, save: 0, input: 0 };
  function wrap(obj, key, name, field, counts) {
    var orig = obj[key];
    // (a function made from source, so that a CPU profile names it: V8 takes the name it sees in the source)
    obj[key] = new Function('orig', 'cur', 'now', 'field', 'counts',
      'return function ' + name + '() { var a = now(); try { var r = orig.apply(this, arguments); if (counts) cur.ticks += r | 0; return r; } finally { cur[field] += now() - a; } };')(orig, cur, now, field, counts);
  }
  wrap(G.sim, 'advance', '__leSim', 'sim', true);
  wrap(G.render, 'frame', '__leRender', 'render');
  wrap(G.ui, 'frame', '__leUi', 'ui');
  if (G.ui.titleFrame) wrap(G.ui, 'titleFrame', '__leTitle', 'ui');
  wrap(G.save, 'pump', '__leSave', 'save');
  wrap(G.input, 'update', '__leInput', 'input');
  var L = window.__LE = { frames: [], long: [], events: [], on: false };
  try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { L.long.push([e.startTime, e.duration]); }); }).observe({ type: 'longtask', buffered: false }); } catch (e) { L.noLong = true; }
  try { new PerformanceObserver(function (l) { if (L.on) l.getEntries().forEach(function (e) { L.events.push([e.name, e.startTime, e.duration, e.processingStart - e.startTime]); }); }).observe({ type: 'event', durationThreshold: 16, buffered: false }); } catch (e) { L.noEvents = true; }
  // pointer moves (Event Timing leaves continuous events out): the time from the event to the end of
  // the next frame drawn after it (this loop runs after the game's frame callback)
  var moves = [];
  window.addEventListener('pointermove', function (e) { if (L.on) moves.push(e.timeStamp); }, { capture: true, passive: true });
  var prev = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (moves.length) { var tn = now(); for (var m = 0; m < moves.length; m++) L.events.push(['pointermove', moves[m], tn - moves[m], 0]); moves.length = 0; }
    if (L.on) L.frames.push([t, prev ? t - prev : 0, cur.sim, cur.ticks, cur.render, cur.ui, cur.save, cur.input, now()]);
    prev = t;
    cur.sim = cur.ticks = cur.render = cur.ui = cur.save = cur.input = 0;
    if (L.frames.length > 100000) L.frames.splice(0, 50000);
  }
  requestAnimationFrame(loop);
  return 1;
})()`;

// ------------------------------------------------------------------ scenes
const PARK = {
  id: 'perfLowend', seed: 7301, land: { style: 'plains', relief: 0.5, water: 0.5, flora: 0.9 },
  cash: 5000000, maxLoan: 5000000, rate: 5, landPrice: 10000, pricing: 'both', research: { allUnlocked: true },
  park: { rides: 30, coasters: 7, water: 1, transport: 1, scenery: 'lush', staff: { handyman: 24, mechanic: 12, guard: 6, entertainer: 8 }, age: [2, 4], prices: 'fair' },
};
const GUESTS = { busy: 1500, stress: 3000 };
const SCENARIO_TICKS = 9000;           // about four months of the scenario's own play
const centreJs = `(function () { var x = 0, y = 0, k = 0;
  G.rides.list().forEach(function (r) { var t = G.rides.typeOf(r); if (t.kind !== 'shop' && t.kind !== 'facility') { x += r.x + r.w / 2; y += r.y + r.h / 2; k++; } });
  return { x: x / k, y: y / k }; })()`;
const infoJs = `(function () { var cats = {};
  G.rides.list().forEach(function (r) { var t = G.rides.typeOf(r); cats[t.kind + '/' + t.category] = (cats[t.kind + '/' + t.category] || 0) + 1; });
  return { map: G.map.W + 'x' + G.map.H, guests: G.state.park.guests, rides: G.rides.list().length, kinds: cats, staff: G.staff ? G.staff.list().length : 0, paths: G.paths.count(), elements: G.debug.summary().elements,
    coasters: G.rides.list().filter(function (r) { return G.rides.typeOf(r).category === 'coaster' && r.status === 'open'; }).length, date: G.clock.dateString() }; })()`;
// The generated park, in a page of its own (also what --profile measures).
async function buildScene(page, scene) {
  return page.evaluate(([def, n, centreJs, infoJs]) => {
    var t0 = performance.now();
    G.debug.play();
    var res = G.parkgen.start(def, 1);
    if (G.ui.title.visible) G.ui.title.hide();
    G.ui.closeAllWindows();
    G.weather && G.weather.setFixed && G.weather.setFixed('fair');
    G.save.autosave = false;                       // the autosave is measured as a hitch of its own
    // (G.debug.guests(0) sends everybody home: never call it with 0)
    if (n > G.state.park.guests) G.debug.guests(n - G.state.park.guests);
    G.sim.step(150);
    if (n > G.state.park.guests + 5) G.debug.guests(n - G.state.park.guests);
    G.sim.step(1);
    var c = window.__LEcentre = (0, eval)(centreJs);
    G.debug.zoom(1); G.debug.rot(0); G.debug.cam(c.x, c.y);
    return Object.assign({ ok: res.ok, err: res.err, buildMs: Math.round(performance.now() - t0), parkHash: G.parkgen.hash(), centre: c }, (0, eval)(infoJs));
  }, [PARK, GUESTS[scene], centreJs, infoJs]);
}
async function buildScenario(page, id) {
  return page.evaluate(([id, ticks, centreJs, infoJs]) => {
    var t0 = performance.now();
    G.debug.play();
    var res = G.scenarios.start(id, { force: true, quiet: true });
    if (G.ui.title.visible) G.ui.title.hide();
    G.ui.closeAllWindows();
    G.save.autosave = false;
    G.sim.step(ticks);
    var c = (0, eval)(centreJs), v = G.render.main;
    return Object.assign({ ok: res.ok, err: res.err, buildMs: Math.round(performance.now() - t0), centre: c, camera: { x: +v.cam.x.toFixed(1), y: +v.cam.y.toFixed(1), zoom: v.zoom, rot: v.rot } }, (0, eval)(infoJs));
  }, [id, SCENARIO_TICKS, centreJs, infoJs]);
}
// Every scene once, unthrottled: built, then saved (G.save.serialize, the text G.save.load takes).
const SAVES = {};
async function prepScenes(scenes) {
  for (const scene of scenes) {
    const { context, page } = await newPage();
    await page.goto(URL);
    await page.waitForFunction(() => window.G && G.ready, null, { timeout: 60000 });
    const info = GUESTS[scene] ? await buildScene(page, scene) : await buildScenario(page, scene);
    if (!info.ok) throw new Error('scene ' + scene + ': ' + info.err);
    const text = await page.evaluate(() => G.save.serialize());
    SAVES[scene] = { text, centre: info.centre, info };
    result.scenes[scene] = Object.assign({ saveBytes: text.length }, info);
    log(`scene ${scene}: ${JSON.stringify(result.scenes[scene])}`);
    await context.close();
  }
}
// A fresh page with the scene loaded from its save, as the player loads a park. The camera: busy and
// stress on the middle of the attractions, a scenario where its save left it.
async function scenePage(scene, rec = true) {
  const p = await newPage();
  await p.page.goto(URL);
  await p.page.waitForFunction(() => window.G && G.ready, null, { timeout: 60000 });
  const r = await p.page.evaluate(([text, c, gen]) => {
    G.debug.play();
    var r = G.save.load(text);
    if (G.ui.title.visible) G.ui.title.hide();
    G.ui.closeAllWindows();
    G.weather && G.weather.setFixed && G.weather.setFixed('fair');
    G.save.autosave = false;
    window.__LEcentre = gen ? c : { x: G.render.main.cam.x, y: G.render.main.cam.y };
    G.sim.setSpeed(1);
    return { ok: r.ok, err: r.err, guests: G.state.park.guests };
  }, [SAVES[scene].text, SAVES[scene].centre, !!GUESTS[scene]]);
  if (!r.ok) throw new Error('load ' + scene + ': ' + r.err);
  if (rec) await p.page.evaluate(RECORDER);
  return p;
}
const topUp = (page, n) => (n ? page.evaluate((n) => { var d = n - G.state.park.guests; if (d > n * 0.02) G.debug.guests(d); return G.state.park.guests; }, n) : null);
const setLook = (page, art, shell) => page.evaluate(([a, s]) => { G.skins.set(a, { keep: true }); G.shellSkin.set(s, { persist: false }); return G.skins.id() + '/' + G.shellSkin.id(); }, [art, shell]);
const setView = (page, zoom, rot) => page.evaluate(([z, r]) => { var c = window.__LEcentre; G.debug.rot(r); G.debug.zoom(z); G.debug.cam(c.x, c.y); return G.debug.view(); }, [zoom, rot]);
// until the picture is complete: no sprite queued and no fresh terrain cell for 15 frames in a row
const settle = (page, maxMs) => page.evaluate((maxMs) => new Promise(function (done) {
  var t0 = performance.now(), quiet = 0;
  (function f() { var p = G.render.perf; quiet = p.queued === 0 && p.cellsRendered === 0 ? quiet + 1 : 0; var t = performance.now() - t0; if (quiet >= 15 || t > maxMs) done(Math.round(t)); else requestAnimationFrame(f); })();
}), maxMs);

const pct = (a, p) => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const median = (a) => pct(a, 0.5);
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
function summarise(frames, long, events, t0, t1, ticks, speed) {
  const iv = frames.map((f) => f[1]).filter((v) => v > 0), n = frames.length || 1;
  const sum = (k) => frames.reduce((s, f) => s + f[k], 0) / n;
  // the game's own main-thread work per frame: sim + render + UI + save pump + input
  const main = frames.map((f) => f[2] + f[4] + f[5] + f[6] + f[7]);
  const secs = (t1 - t0) / 1000;
  const ptr = events.filter((e) => e[0] === 'pointermove').map((e) => e[2]);
  return {
    frames: frames.length, fps: r1(frames.length / secs),
    median: r1(pct(iv, 0.5)), p95: r1(pct(iv, 0.95)), p99: r1(pct(iv, 0.99)), max: r1(Math.max(0, ...iv)),
    mainMed: r1(pct(main, 0.5)), mainP95: r1(pct(main, 0.95)), mainMax: r1(Math.max(0, ...main)),
    simMs: r2(sum(2)), ticksPerFrame: r2(sum(3)), renderMs: r2(sum(4)), uiMs: r2(sum(5)), saveMs: r2(sum(6)), inputMs: r2(sum(7)),
    simRatio: speed ? r2(ticks / (secs * 30 * speed)) : null,
    simMsPerTick: ticks ? r2(frames.reduce((s, f) => s + f[2], 0) / ticks) : null,
    longTasks: long.length, longMax: r1(Math.max(0, ...long.map((l) => l[1]))),
    // pointer moves: the event to the end of the next frame drawn (every move, the recorder's own measure)
    inputEvents: ptr.length, inputMed: r1(pct(ptr, 0.5)), inputP95: r1(pct(ptr, 0.95)), inputMax: r1(Math.max(0, ...ptr)),
    // discrete events of 16 ms or more (Event Timing: keys, clicks; the event to the paint after it)
    keyMax: r1(Math.max(0, ...events.filter((e) => !/move/.test(e[0])).map((e) => e[2]))),
  };
}
// One steady window. during(): what node does meanwhile (moves the pointer), resolved with the window.
// (o.q: the load gate already passed by the caller; o.pre: the pre-roll in ms instead of --preroll.
// --profile passes both, so that the profile it starts first holds the measured frames only.)
async function window_(page, speed, secs, during, o) {
  const q = o && o.q ? o.q : await quiet();
  let stop = false;
  const side = during ? during(() => stop) : null;
  const r = await page.evaluate(([speed, ms, pre]) => new Promise(function (done) {
    G.sim.setSpeed(speed);
    // (a pre-roll at the speed of the window, so that what adapts to the frame time -- the frame
    // loop's sim-first frames, the automatic low detail -- has settled before it is measured)
    setTimeout(function () { requestAnimationFrame(function () {
      var L = __LE; L.frames = []; L.long = []; L.events = []; L.on = true;
      var t0 = performance.now(), k0 = G.state.clock.tick, s0 = G.frameLoop ? G.frameLoop.skipped : 0;
      setTimeout(function () {
        L.on = false;
        // (the low detail mode, where the build has one: on at the end of the window, and the frame loop's skipped frames)
        var ld = G.render.lowDetail, fl = G.frameLoop;
        done({ frames: L.frames.slice(), long: L.long.filter(function (l) { return l[0] >= t0; }), events: L.events.slice(), t0: t0, t1: performance.now(), ticks: G.state.clock.tick - k0, guests: G.state.park.guests,
          lowDetail: ld ? (ld.on ? 'on' : 'off') : '-', skipped: fl ? fl.skipped - s0 : 0 });
      }, ms);
    }); }, pre);
  }), [speed, secs * 1000, o && o.pre != null ? o.pre : cfg.preroll]);
  stop = true;
  if (side) await side;
  const work = await page.evaluate(() => { var p = G.debug.perf(), S = G.sprites, st = S.stats(), g = G.render.groupStats ? G.render.groupStats() : {}, c = G.render.cellStats ? G.render.cellStats() : {};
    return { tiles: p.tiles, ops: p.ops, ents: p.ents, cells: p.cells, sprites: p.sprites, spriteMB: p.spriteMB, pages: st.pages, scales: st.scales, built: S.built, remade: S.remade, moved: S.moved, compactions: S.compactions,
      groups: g.made + '/' + g.resets + '/' + Math.round((g.bytes || 0) / 1048576), cellCount: c.cells, cellMB: Math.round((c.bytes || 0) / 1048576) }; });
  return Object.assign(summarise(r.frames, r.long, r.events, r.t0, r.t1, r.ticks, speed), { guests: r.guests, lowDetail: r.lowDetail, skipped: r.skipped, work, load: q.load, loaded: q.loaded });
}
// --runs windows; the row holds the median of each figure over the runs (and every run under `runs`)
const AGG = ['median', 'p95', 'p99', 'max', 'mainMed', 'mainP95', 'mainMax', 'simMs', 'ticksPerFrame', 'renderMs', 'uiMs', 'saveMs', 'inputMs', 'simRatio', 'simMsPerTick', 'longTasks', 'longMax', 'fps', 'inputEvents', 'inputMed', 'inputP95', 'inputMax', 'keyMax', 'load'];
async function windows(page, speed, during) {
  const runs = [];
  for (let i = 0; i < cfg.runs; i++) runs.push(await window_(page, speed, cfg.secs, during));
  const row = {};
  for (const k of AGG) { const v = runs.map((r) => r[k]).filter((x) => x !== null && x !== undefined); row[k] = v.length ? median(v) : null; }
  row.lowDetail = runs.map((r) => r.lowDetail).join('/');
  row.ldOn = runs.filter((r) => r.lowDetail === 'on').length;
  row.skipped = median(runs.map((r) => r.skipped));
  row.guests = runs[runs.length - 1].guests; row.work = runs[runs.length - 1].work;
  row.loaded = runs.some((r) => r.loaded);
  if (row.loaded) result.load.flagged++;
  row.runs = runs.map((r) => ({ median: r.median, p95: r.p95, max: r.max, mainMed: r.mainMed, mainP95: r.mainP95, simRatio: r.simRatio, lowDetail: r.lowDetail, load: r.load, inputP95: r.inputP95, inputMax: r.inputMax }));
  return row;
}
// Verdicts: `pass` on the game's main-thread ms per frame, `passFrames` on the frame intervals.
function judge(row, scene, speed, top) {
  const T = TARGET[kindOf(scene)];
  if (kindOf(scene) === 'busy') {
    row.pass = speed === 1 ? row.mainMed <= T.mainMedian && row.mainP95 <= T.mainP95 && row.simRatio >= T.simRatio : row.simRatio >= T.simRatio;
    row.passFrames = speed === 1 ? row.median <= T.median + VSYNC_SLACK && row.p95 <= T.p95 + VSYNC_SLACK && row.simRatio >= T.simRatio : row.simRatio >= T.simRatio;
  } else {
    row.pass = speed === 1 ? row.mainMed <= T.mainMedian && row.simRatio >= T.simRatio : top ? row.max <= T.maxFrameTop : true;
    row.passFrames = speed === 1 ? row.median <= T.median + VSYNC_SLACK && row.simRatio >= T.simRatio : top ? row.max <= T.maxFrameTop : true;
  }
  return row;
}
const fmtRow = (r) => `median ${r.median} p95 ${r.p95} max ${r.max} ms | main ${r.mainMed}/${r.mainP95} ms (sim ${r.simMs} render ${r.renderMs} ui ${r.uiMs}) | sim/real ${r.simRatio} | long ${r.longTasks} | low detail ${r.lowDetail} | load ${r.load}${r.loaded ? ' LOADED' : ''}${r.inputEvents ? ` | input p95 ${r.inputP95} max ${r.inputMax} (${r.inputEvents})` : ''} ${r.pass ? 'ok' : 'MISS'}${r.passFrames === r.pass ? '' : r.passFrames ? ' (frames ok)' : ' (frames MISS)'}`;

// Canvas calls per frame (every 2D context of the page), over n frames: the prototype methods are
// wrapped for those frames only (the wrappers cost time of their own, so nothing else is measured then)
const CALLS = ['drawImage', 'putImageData', 'getImageData', 'fill', 'stroke', 'fillRect', 'clip', 'save', 'createLinearGradient', 'createRadialGradient'];
const countCalls = (page, n) => page.evaluate(([names, n]) => new Promise(function (done) {
  var P = CanvasRenderingContext2D.prototype, orig = {}, c = {};
  names.forEach(function (k) { orig[k] = P[k]; c[k] = 0; P[k] = function () { c[k]++; return orig[k].apply(this, arguments); }; });
  var left = n + 1, made = 0, ce = document.createElement;
  document.createElement = function (t) { if (String(t).toLowerCase() === 'canvas') made++; return ce.apply(this, arguments); };
  requestAnimationFrame(function f() {
    if (left === n + 1) { names.forEach(function (k) { c[k] = 0; }); made = 0; }
    if (--left > 0) { requestAnimationFrame(f); return; }
    names.forEach(function (k) { P[k] = orig[k]; });
    document.createElement = ce;
    var out = { canvasesMade: +(made / n).toFixed(1) };
    names.forEach(function (k) { out[k] = +(c[k] / n).toFixed(1); });
    done(out);
  });
}), [CALLS, n]);
// An action in a frame callback (as a click handler would run), then every frame of the followMs after it.
async function hitch(page, what, js, followMs = 2000) {
  const q = await quiet();
  const r = await page.evaluate(([js, ms]) => new Promise(function (done) {
    requestAnimationFrame(function () {
      var L = __LE; L.frames = []; L.long = []; L.events = []; L.on = true;
      var t0 = performance.now(), out;
      try { out = (0, eval)(js); } catch (e) { out = 'ERROR ' + e.message; }
      var setMs = performance.now() - t0;
      setTimeout(function () {
        L.on = false;
        var f = L.frames.slice(), worst = 0;
        // the first interval after the action spans the action itself (it ran inside the frame before)
        for (var i = 0; i < f.length; i++) worst = Math.max(worst, f[i][1]);
        var first = f.length ? f[0][1] : 0;
        var ev = L.events.filter(function (e) { return e[0] !== 'pointermove'; }).map(function (e) { return e[2]; });
        done({ eventMax: Math.max.apply(null, [0].concat(ev)), setMs: setMs, worst: worst, first: first, frames: f.length, longMax: Math.max.apply(null, [0].concat(L.long.filter(function (l) { return l[0] >= t0 - 1; }).map(function (l) { return l[1]; }))), out: typeof out === 'object' ? JSON.stringify(out) : String(out) });
      }, ms);
    });
  }), [js, followMs]);
  const row = { what, setMs: r1(r.setMs), worstFrame: r1(r.worst), firstFrame: r1(r.first), longMax: r1(r.longMax), eventMax: r1(r.eventMax), frames: r.frames, out: r.out.slice(0, 120), load: q.load, loaded: q.loaded };
  row.pass = row.worstFrame <= TARGET.hitch;
  log(`hitch ${what}: action ${row.setMs} ms, first frame ${row.firstFrame} ms, worst frame ${row.worstFrame} ms in ${followMs} ms, longest task ${row.longMax} ms, longest key/click event ${row.eventMax} ms, load ${row.load}${row.loaded ? ' LOADED' : ''} ${row.pass ? '' : 'OVER'}  ${row.out}`);
  return row;
}

// ------------------------------------------------------------------ parts
async function boot() {
  const runs = [];
  for (let i = 0; i < cfg.boots; i++) {
    const q = await quiet();
    const { context, page, cdp } = await newPage();
    await throttle(cdp, cfg.throttle);
    await page.addInitScript(() => {
      var iv = setInterval(function () { if (window.G && G.ready) { window.__LEready = performance.now(); clearInterval(iv); } }, 2);
    });
    await page.goto(URL);
    await page.waitForFunction(() => window.G && G.ready && G.ui && G.ui.title && G.ui.title.visible, null, { timeout: 120000, polling: 50 });
    const t = await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const n = performance.getEntriesByType('navigation')[0];
      done({ ready: window.__LEready, title: performance.now(), dcl: n ? n.domContentLoadedEventEnd : 0, scriptsEnd: n ? n.domInteractive : 0 });
    }))));
    t.load = q.load;
    runs.push(t);
    log(`boot ${i + 1}: html parsed ${r1(t.scriptsEnd)} ms, DOMContentLoaded done ${r1(t.dcl)} ms, G.ready ${r1(t.ready)} ms, title painted ${r1(t.title)} ms (load ${q.load})`);
    await context.close();
  }
  const med = (k) => r1(pct(runs.map((r) => r[k]), 0.5));
  result.boot = { runs, parsed: med('scriptsEnd'), ready: med('ready'), title: med('title'), pass: med('title') <= TARGET.boot };
}

async function steady(scene) {
  const { context, page, cdp } = await scenePage(scene);
  const N = GUESTS[scene] || 0;
  const speeds = scene === 'stress' ? cfg.speedsStress : cfg.speedsBusy;
  if (cfg.only.includes('simtick')) {
    await throttle(cdp, cfg.throttle);
    const st = await page.evaluate(() => { G.sim.setSpeed(0); G.sim.step(30); var best = 1e9; for (var k = 0; k < 3; k++) { var t0 = performance.now(); G.sim.step(150); best = Math.min(best, (performance.now() - t0) / 150); } return { msPerTick: Math.round(best * 1000) / 1000, guests: G.state.park.guests }; });
    st.msPerSecondAt1x = r1(st.msPerTick * 30);
    result.simTick[scene] = st;
    log(`simTick ${scene}: ${st.msPerTick} ms per tick throttled (${st.msPerSecondAt1x} ms of every second at 1x), ${st.guests} guests`);
    await throttle(cdp, 1);
    // (the ticks just run moved the scenario on: load it again so that every row sees the same park)
    if (!N) { await context.close(); return steadyRows(scene, await scenePage(scene), speeds, N); }
  }
  if (!cfg.only.includes('steady')) { await context.close(); return; }
  return steadyRows(scene, { context, page, cdp }, speeds, N);
}
async function steadyRows(scene, { context, page, cdp }, speeds, N) {
  for (const art of cfg.skins) for (const shell of cfg.shells) {
    await throttle(cdp, 1);
    await setLook(page, art, shell);
    for (const zoom of cfg.zooms) for (const rot of cfg.rots) {
      await throttle(cdp, 1);
      await topUp(page, N);
      await setView(page, zoom, rot);
      await page.evaluate(() => { G.sim.setSpeed(1); G.prefs.set('detail', 'auto'); });
      await settle(page, 8000);
      await throttle(cdp, cfg.throttle);
      await settle(page, 6000);                // what the throttle leaves unmade
      await page.waitForTimeout(500);
      for (const speed of speeds) {
        const top = speed === Math.max(...speeds) && speed > 2;
        const row = judge(Object.assign({ scene, art, shell, zoom, rot, speed }, await windows(page, speed)), scene, speed, top);
        // the same at 1x with the crowd detail at Full (the automatic low detail kept off)
        if (cfg.full && speed === 1 && kindOf(scene) === 'busy') {
          await page.evaluate(() => G.prefs.set('detail', 'full'));
          row.full = judge({}, scene, 1, false);
          Object.assign(row.full, await windows(page, 1));
          judge(row.full, scene, 1, false);
          await page.evaluate(() => G.prefs.set('detail', 'auto'));
        }
        result.steady.push(row);
        log(`${scene} ${art}/${shell} zoom ${zoom} rot ${rot} ${speed}x: ${fmtRow(row)}${row.full ? '\n    full detail: ' + fmtRow(row.full) : ''}`);
      }
      await page.evaluate(() => G.sim.setSpeed(1));
    }
  }
  await context.close();
}

// The UI in use: a big window open, the coaster design tool with a moving pointer, the hover pick.
async function uiCases() {
  const scene = 'busy';
  const { context, page, cdp } = await scenePage(scene);
  // the pointer goes round a circle of 220 px about the middle of the view, a step every 40 ms
  const circle = (isStop) => (async () => { let a = 0; while (!isStop()) { a += 0.21; await page.mouse.move(960 + Math.cos(a) * 220, 560 + Math.sin(a) * 160); await sleep(40); } })();
  const CASES = [
    { id: 'ride list open', shells: cfg.shells, setup: `G.ui.toolbar.el('rides.list').click()`, during: null },
    { id: 'finance open', shells: ['classic'], setup: `G.ui.toolbar.el('finance').click()`, during: null },
    { id: 'coaster design following the pointer', shells: ['modern'], setup: `(function () { G.rides.ui.startBuild('steelCoaster'); var ds = G.track.designs('steelCoaster').filter(function (d) { return d.id === 'silverArrow'; })[0]; G.rides.trackUi.chooseDesign(ds); return G.tools.active && G.tools.active.id; })()`, during: circle },
    { id: 'pointer moving, no tool (hover)', shells: ['modern'], setup: `1`, during: circle },
  ];
  for (const art of cfg.skins) for (const c of CASES) for (const shell of c.shells) {
    await throttle(cdp, 1);
    await setLook(page, art, shell);
    await topUp(page, GUESTS[scene]);
    await setView(page, 1, 0);
    await page.evaluate(() => { G.tools.active && G.tools.cancel(); G.ui.closeAllWindows(); G.sim.setSpeed(1); G.prefs.set('detail', 'auto'); });
    await page.mouse.move(960, 560);
    const out = await page.evaluate((js) => { try { return String((0, eval)(js)); } catch (e) { return 'ERROR ' + e.message; } }, c.setup);
    await settle(page, 8000);
    await throttle(cdp, cfg.throttle);
    await settle(page, 6000);
    await page.waitForTimeout(500);
    const row = judge(Object.assign({ scene, case: c.id, art, shell, zoom: 1, rot: 0, speed: 1, setup: out }, await windows(page, 1, c.during)), scene, 1, false);
    result.ui.push(row);
    log(`ui ${c.id} ${art}/${shell}: ${fmtRow(row)}`);
  }
  await page.evaluate(() => { G.tools.active && G.tools.cancel(); G.ui.closeAllWindows(); });
  await context.close();
}

// Hitches, each group in a fresh page loaded from the scene's save (the caches the action needs are cold).
async function hitches(scene) {
  const N = GUESTS[scene] || 0;
  const H = async (page, what, js, ms) => { const row = await hitch(page, scene + ' ' + what, js, ms); row.scene = scene; result.hitches.push(row); return row; };
  const fresh = async (prep) => {
    const p = await scenePage(scene);
    await throttle(p.cdp, 1);
    await topUp(p.page, N);
    await setLook(p.page, 'flat', 'modern');
    await setView(p.page, 1, 0);
    if (prep) await p.page.evaluate(prep);
    await settle(p.page, 8000);
    await throttle(p.cdp, cfg.throttle);
    await settle(p.page, 6000);
    await p.page.waitForTimeout(800);
    return p;
  };
  const calm = async (page) => { await settle(page, 8000); await page.waitForTimeout(500); };
  let p;
  p = await fresh();
  await H(p.page, 'art flat->classic (cold)', `G.skins.set('classic', { keep: true })`, 3000); await calm(p.page);
  await H(p.page, 'art classic->flat (cold)', `G.skins.set('flat', { keep: true })`, 3000);
  await p.context.close();
  p = await fresh(`G.debug.rot(1)`);
  await H(p.page, 'art flat->classic (cold, rotation 1)', `G.skins.set('classic', { keep: true })`, 3000);
  await p.context.close();
  p = await fresh();
  await H(p.page, 'shell modern->classic (cold)', `G.shellSkin.set('classic', { persist: false })`); await calm(p.page);
  await H(p.page, 'shell classic->modern', `G.shellSkin.set('modern', { persist: false })`);
  await p.context.close();
  p = await fresh();
  await H(p.page, 'rotate (cold)', `G.render.main.rotate(1), G.render.main.rot`, 3000); await calm(p.page);
  await H(p.page, 'rotate back', `G.render.main.rotate(-1), G.render.main.rot`, 3000);
  await p.context.close();
  p = await fresh();
  await H(p.page, 'zoom 1->0.25 (cold)', `G.render.main.setZoom(0.25), G.render.main.zoom`, 3000); await calm(p.page);
  await H(p.page, 'zoom 0.25->1', `G.render.main.setZoom(1), G.render.main.zoom`, 3000);
  await p.context.close();
  const openJs = (id) => `(function () { var b = G.ui.toolbar.el(${JSON.stringify(id)}); if (!b) return 'no button'; b.click(); return Object.keys(G.ui.windows).join(','); })()`;
  for (const look of ['modern', 'classic']) {
    p = await fresh(look === 'classic' ? `G.skins.set('classic', { keep: true }); G.shellSkin.set('classic', { persist: false })` : null);
    for (const id of look === 'classic' ? ['guests', 'rides.list'] : ['guests', 'rides.list', 'finance', 'staff', 'park']) {
      await H(p.page, 'open window ' + id + (look === 'classic' ? ' (classic, cold)' : ' (cold)'), openJs(id));
      await p.page.waitForTimeout(1000);
      await p.page.evaluate(() => G.ui.closeAllWindows());
      await p.page.waitForTimeout(300);
    }
    await p.context.close();
  }
  p = await fresh();
  // (the way the game's menu and Ctrl+S save: G.save.toSlotSoon where the build has it, a background
  // compression over the next frames; the window after it is long enough for the slot to be written)
  await H(p.page, 'save to a slot', `(function () { var f = G.save.toSlotSoon ? 'toSlotSoon' : 'toSlot'; var r = G.save[f]('perflow', {}); return { via: f, ok: r.ok, err: r.err, bytes: r.bytes, pending: !!r.pending }; })()`, 5000);
  await calm(p.page);
  // (as the menu loads: G.ui.loadSoon where the build has it, the park put in place a frame later)
  await H(p.page, 'load the slot', `(function () { if (G.ui.loadSoon) { G.ui.loadSoon('perflow', function (r) { window.__LEload = r.ok; }); return { via: 'loadSoon' }; } var r = G.save.fromSlot('perflow'); return { ok: r.ok, err: r.err, guests: G.state.park.guests }; })()`, 3000);
  await p.page.evaluate(() => { G.debug.zoom(1); G.debug.rot(0); var c = window.__LEcentre; G.debug.cam(c.x, c.y); G.save.autosave = false; G.ui.closeAllWindows(); });
  await calm(p.page);
  // the month rollover: monthly hooks of every module and the autosave (snapshot in the tick, compressed by the pump)
  await throttle(p.cdp, 1);
  // (the autosave is compressed 3 ms a frame by G.save.pump: on a slow machine that takes seconds, so the
  // frames are followed for 12 s and the time until the slot is written is reported)
  await p.page.evaluate(() => { var c = G.state.clock, left = (30 - c.day) * 75 + (75 - c.dayTick); G.sim.step(Math.max(0, left - 45)); G.save.autosave = true; G.sim.setSpeed(1); window.__LEsaved = 0; window.__LEt0 = performance.now(); G.events.on('saved', function () { if (!window.__LEsaved++) window.__LEsavedAt = performance.now() - window.__LEt0; }); });
  await throttle(p.cdp, cfg.throttle);
  await H(p.page, 'month rollover + autosave (1x)', `(function () { return G.clock.dateString(); })()`, 12000);
  const saved = await p.page.evaluate(() => ({ saved: window.__LEsaved, writtenAfterMs: Math.round(window.__LEsavedAt || -1), date: G.clock.dateString() }));
  result.hitches[result.hitches.length - 1].out += ' -> ' + JSON.stringify(saved);
  await p.page.evaluate(() => { G.save.autosave = false; try { G.save.deleteSlot('perflow'); G.save.deleteSlot('auto'); } catch (e) { /* ignore */ } });
  await p.context.close();
  // the rotate keys pressed every 0.4 s while the pointer moves, at the top speed (each rotation is cold)
  const top = scene === 'stress' ? Math.max(...cfg.speedsStress) : 4;
  p = await fresh(`G.sim.setSpeed(${top})`);
  await p.page.mouse.move(900, 500);
  const keys = (async () => { for (let i = 0; i < 10; i++) { await p.page.keyboard.press(i % 3 === 2 ? 'q' : 'e'); for (let k = 0; k < 4; k++) { await p.page.mouse.move(900 + ((i * 4 + k) % 7) * 20, 500 + k * 10); await sleep(100); } } })();
  await H(p.page, `rotate keys x10, pointer moving (${top}x)`, `G.sim.speed`, 4600);
  await keys;
  await p.context.close();
}

// ------------------------------------------------------------------ profile
// A profile names the page and its line (the release build drops the sourceURL comments with the
// other whole-line comments); each source file is one <script data-src="file"> whose first line is
// the line after the tag, and the build keeps every line, so page line - tag line = source line.
let scriptStarts = null;
function srcOf(url, line) {
  if (!/\.html$/.test(url.split('#')[0])) return { file: url.replace(/^.*\//, ''), line };
  if (!scriptStarts) {
    scriptStarts = [];
    fs.readFileSync(html, 'utf8').split('\n').forEach((l, i) => { const m = /<script data-src="([^"]+)">/.exec(l); if (m) scriptStarts.push([i + 1, m[1]]); });
  }
  let best = null;
  for (const s of scriptStarts) if (s[0] < line) best = s; else break;
  return best ? { file: best[1], line: line - best[0] } : { file: 'page', line };
}
function classify(stack) {
  for (const nd of stack) {
    const f = nd.callFrame.functionName;
    if (f === '__leSim') return 'sim';
    if (f === '__leRender') return 'render';
    if (f === '__leUi' || f === '__leTitle') return 'ui';
    if (f === '__leSave') return 'save';
    if (f === '__leInput') return 'input';
  }
  return 'other';
}
async function profileCase(spec) {
  const [scene, art, shell, zoom, rot, speed] = spec.split(':');
  if (!SAVES[scene]) await prepScenes([scene]);
  const { context, page, cdp } = await scenePage(scene);
  log(`profile scene ${scene}: ${JSON.stringify(result.scenes[scene])}`);
  const simOnly = art === 'sim';
  let m, calls = null;
  if (simOnly) {
    // the sim alone: the game paused, ticks run back to back (G.sim.step) inside a function named like the
    // phase wrapper; ms per tick only (there are no frames)
    const n = Math.max(30, Math.round(cfg.profileSecs * 30));
    await page.evaluate(() => { G.sim.setSpeed(0); G.sim.step(60); });
    await throttle(cdp, cfg.throttle);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    const ms = await page.evaluate((n) => { var f = new Function('n', 'return function __leSim() { G.sim.step(n); };')(n), t0 = performance.now(); f(); return performance.now() - t0; }, n);
    m = { frames: 1, ticksPerFrame: n, msPerTick: r2(ms / n), guests: await page.evaluate(() => G.state.park.guests) };
  } else {
    await topUp(page, GUESTS[scene] || 0);
    await page.evaluate((d) => G.prefs.set('detail', d), cfg.detail);
    await setLook(page, art, shell);
    await setView(page, Number(zoom), Number(rot));
    await page.evaluate((s) => G.sim.setSpeed(s), Number(speed));
    await settle(page, 8000);
    await throttle(cdp, cfg.throttle);
    await settle(page, 6000);
    await page.waitForTimeout(500);
    // (the load gate and the pre-roll before the profiler starts: the per-frame figures below divide
    // the profile's time by the window's frames, so the profile must span the window and no more;
    // once a gate that waited a minute inside the profile gave 600 render ms "per frame")
    const q = await quiet();
    await page.evaluate((s) => G.sim.setSpeed(s), Number(speed));
    await page.waitForTimeout(Math.min(cfg.preroll, 3000));
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    m = await window_(page, Number(speed), cfg.profileSecs, null, { q, pre: 0 });
  }
  const { profile } = await cdp.send('Profiler.stop');
  await cdp.send('Profiler.disable');
  if (!simOnly) {
    calls = await countCalls(page, 20);
    log(`profile ${spec}: canvas calls per frame ${JSON.stringify(calls)}; work ${JSON.stringify(m.work)}`);
  } else log(`profile ${spec}: the sim alone, ${m.ticksPerFrame} ticks, ${m.msPerTick} ms per tick, ${m.guests} guests`);
  const name = spec.replace(/:/g, '-');
  const file = path.join(OUT_DIR, name + '.cpuprofile');
  fs.writeFileSync(file, JSON.stringify(profile));
  // self time per function and per category; the category is the phase wrapper the sample runs under
  const byId = new Map(), parent = new Map();
  for (const nd of profile.nodes) { byId.set(nd.id, nd); for (const c of nd.children || []) parent.set(c, nd.id); }
  const catOf = new Map();
  const cat = (id) => { if (catOf.has(id)) return catOf.get(id); const s = []; let k = id; while (k != null) { s.push(byId.get(k)); k = parent.get(k); } const c = classify(s); catOf.set(id, c); return c; };
  const self = {}, cats = {}, files = {}, incl = {};
  let total = 0;
  const label = (cf) => { const at = cf.url ? srcOf(cf.url, cf.lineNumber + 1) : null; return (cf.functionName || '(anonymous)') + '\t' + (at ? at.file + ':' + at.line : ''); };
  profile.samples.forEach((id, i) => {
    const dt = (profile.timeDeltas[i + 1] || 0) / 1000;
    const nd = byId.get(id), cf = nd.callFrame;
    let c = cat(id);
    // inclusive time: every distinct function on the stack, below the phase wrapper
    if (c !== 'other' && c !== 'idle') {
      const seen = new Set();
      for (let k = id; k != null; k = parent.get(k)) {
        const f = byId.get(k).callFrame;
        if (/^__le/.test(f.functionName)) break;
        const lk = c + '\t' + label(f);
        if (!seen.has(lk)) { seen.add(lk); incl[lk] = (incl[lk] || 0) + dt; }
      }
    }
    const fn = cf.functionName || '(anonymous)';
    if (fn === '(idle)') c = 'idle';
    const at = cf.url ? srcOf(cf.url, cf.lineNumber + 1) : null, url = at ? at.file : '';
    const key = c + '\t' + fn + '\t' + (at ? at.file + ':' + at.line : '');
    self[key] = (self[key] || 0) + dt;
    cats[c] = (cats[c] || 0) + dt;
    const fk = c + '\t' + (url || fn);
    files[fk] = (files[fk] || 0) + dt;
    total += dt;
  });
  const frames = m.frames || 1, ticks = Math.round(m.ticksPerFrame * frames) || 1;
  const spanMs = (profile.endTime - profile.startTime) / 1000;
  if (!simOnly && spanMs > cfg.profileSecs * 1000 * 1.25 + 1000) log(`profile ${spec}: WARNING the profile spans ${r1(spanMs)} ms for a ${cfg.profileSecs} s window: per-frame figures are too high`);
  const top = Object.entries(self).filter(([k]) => !k.startsWith('idle')).sort((a, b) => b[1] - a[1]).slice(0, cfg.top).map(([k, v]) => {
    const [c, fn, where] = k.split('\t');
    return { cat: c, fn, where, msTotal: r1(v), msPerFrame: r2(v / frames), msPerTick: c === 'sim' ? Math.round(v / ticks * 1000) / 1000 : undefined };
  });
  const byFile = Object.entries(files).filter(([k]) => !k.startsWith('idle')).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, v]) => { const [c, f] = k.split('\t'); return { cat: c, file: f, msPerFrame: r2(v / frames) }; });
  const inclTop = Object.entries(incl).sort((a, b) => b[1] - a[1]).slice(0, cfg.top).map(([k, v]) => {
    const [c, fn, where] = k.split('\t');
    return { cat: c, fn, where, msPerFrame: r2(v / frames), msPerTick: c === 'sim' ? Math.round(v / ticks * 1000) / 1000 : undefined };
  });
  const split = Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, r2(v / frames)]));
  const out = { case: spec, file: path.relative(ROOT, file), steady: m, calls, sampledMs: r1(total), frames, ticks, splitMsPerFrame: split, top, inclusive: inclTop, byFile };
  result.profiles.push(out);
  log(`profile ${spec}: ${frames} frames, ${ticks} ticks, median frame ${m.median} ms; ms per frame by phase ${JSON.stringify(split)}`);
  console.log('    cat     ms/frame  ms/tick  function  where');
  for (const t of top) console.log(`    ${t.cat.padEnd(7)} ${String(t.msPerFrame).padStart(8)} ${t.msPerTick !== undefined ? String(t.msPerTick).padStart(8) : '        '}  ${t.fn}  ${t.where}`);
  console.log('    inclusive (time under the function, inside a phase):');
  for (const t of inclTop) console.log(`    ${t.cat.padEnd(7)} ${String(t.msPerFrame).padStart(8)} ${t.msPerTick !== undefined ? String(t.msPerTick).padStart(8) : '        '}  ${t.fn}  ${t.where}`);
  console.log('    by file: ' + byFile.map((f) => `${f.cat}:${f.file} ${f.msPerFrame}`).join(' | '));
  await context.close();
}

// ------------------------------------------------------------------ run
try {
  result.build = await (async () => { const { context, page } = await newPage(); await page.goto(URL); await page.waitForFunction(() => window.G && G.ready); const b = await page.evaluate(() => window.__BUILD || null); await context.close(); return b; })();
  log(`page ${result.page} (${result.bytes} bytes, build ${JSON.stringify(result.build)}), Chromium ${result.browser}, throttle ${cfg.throttle}x, ${cfg.size.join('x')} DPR ${cfg.dpr}, ${cfg.gpu ? 'GPU raster, vsync' : 'software raster'}, ${cfg.runs} run(s) a row, load ${result.load.start.join(' ')} (max ${cfg.maxLoad})`);
  if (cfg.profile) {
    for (const spec of list(cfg.profileCases)) await profileCase(spec);
  } else {
    if (cfg.only.includes('boot')) await boot();
    const need = new Set(cfg.scenes);
    if (cfg.only.includes('ui')) need.add('busy');
    if (cfg.only.some((p) => p === 'steady' || p === 'simtick' || p === 'hitches' || p === 'ui')) await prepScenes([...need]);
    for (const scene of cfg.scenes) {
      if (cfg.only.includes('steady') || cfg.only.includes('simtick')) await steady(scene);
    }
    if (cfg.only.includes('ui')) await uiCases();
    for (const scene of cfg.scenes) if (cfg.only.includes('hitches') && GUESTS[scene]) await hitches(scene);
  }
} finally {
  result.load.end = os.loadavg().map((v) => Math.round(v * 10) / 10);
  fs.mkdirSync(path.dirname(cfg.json), { recursive: true });
  fs.writeFileSync(cfg.json, JSON.stringify(result, null, 1));
  await browser.close();
}

// ------------------------------------------------------------------ table
if (!cfg.profile) {
  console.log('\n== perf-lowend: throttle ' + cfg.throttle + 'x, ' + cfg.size.join('x') + ' DPR ' + cfg.dpr + ', ' + (cfg.gpu ? 'GPU raster' : 'software raster') + ', median of ' + cfg.runs + ' run(s) a row ==');
  console.log(`load average: start ${result.load.start.join(' ')}, end ${result.load.end.join(' ')}, highest at a window ${result.load.max}; ${result.load.flagged} row(s) measured above ${cfg.maxLoad} (marked !)`);
  if (result.boot) console.log(`boot: title painted ${result.boot.title} ms (G.ready ${result.boot.ready} ms; target ${TARGET.boot}) ${result.boot.pass ? 'ok' : 'MISS'}`);
  for (const [s, v] of Object.entries(result.simTick)) console.log(`sim alone, ${s}: ${v.msPerTick} ms per tick = ${v.msPerSecondAt1x} ms per second at 1x`);
  const line = (r, label) => `${label} | ${String(r.median).padStart(5)} ${String(r.p95).padStart(5)} ${String(r.max).padStart(5)} | ${String(r.mainMed).padStart(5)} ${String(r.mainP95).padStart(5)} | ${String(r.simRatio).padStart(5)} | ${String(r.ldOn + '/' + cfg.runs).padStart(4)} | ${String(r.load).padStart(4)}${r.loaded ? '!' : ' '} | ${r.pass ? 'ok  ' : 'MISS'} ${r.passFrames ? 'ok  ' : 'MISS'}`;
  if (result.steady.length) {
    console.log('\nscene     art/shell        zoom rot speed |   med   p95   max |  main   p95 | sim/r |  lod | load  | main frames');
    for (const r of result.steady) {
      const label = `${r.scene.padEnd(9)} ${(r.art + '/' + r.shell).padEnd(16)} ${String(r.zoom).padStart(4)} ${String(r.rot).padStart(3)} ${String(r.speed).padStart(4)}x`;
      console.log(line(r, label));
      if (r.full) console.log(line(r.full, ' '.repeat(label.length - 13) + '(full detail)'));
    }
  }
  if (result.ui.length) {
    console.log('\nui case                                   art/shell        |   med   p95   max |  main   p95 | sim/r |  lod | load  | main frames | input p95 / max');
    for (const r of result.ui) console.log(line(r, `${r.case.padEnd(41)} ${(r.art + '/' + r.shell).padEnd(16)}`) + ` | ${r.inputP95} / ${r.inputMax} (${r.inputEvents})`);
  }
  if (result.hitches.length) {
    console.log('\nhitch                                                  action  first  worst frame (ms) | load | ok');
    for (const h of result.hitches) console.log(`${h.what.padEnd(54)} ${String(h.setMs).padStart(6)} ${String(h.firstFrame).padStart(6)} ${String(h.worstFrame).padStart(6)} | ${String(h.load).padStart(4)}${h.loaded ? '!' : ' '} | ${h.pass ? 'ok' : 'MISS'}`);
  }
  if (result.errors.length) console.log('\npage errors: ' + result.errors.length + ': ' + result.errors.slice(0, 5).join(' | '));
  console.log('\nJSON: ' + path.relative(ROOT, cfg.json));
}
