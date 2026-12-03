#!/usr/bin/env node
// tools/pixel-compare.mjs -- does the world look the same? Renders the
// perf-lowend busy park (tools/perf-lowend.mjs) in two builds of the game
// and compares the main canvas pixel by pixel.
//
//   node tools/pixel-compare.mjs                      # main's release page against a build of this tree
//   node tools/pixel-compare.mjs --a old.html --b new.html
//   node tools/pixel-compare.mjs --skins classic --zooms 1 --rots 0,1 --ticks 0,37
//   node tools/pixel-compare.mjs --eval-b "G.prefs.set('detail','low')"   # a page in another mode
//
// Both pages build the same park with the park generator (the sim is
// deterministic, so both hold the same state), pause the game, freeze the
// clock the renderer animates by (G.platform.now) and draw until no sprite
// or terrain cell is waiting; then the main canvas is read back
// (getImageData) for every art skin x zoom x rotation x sim tick asked for.
// Reported per shot: pixels that differ, the largest difference of one
// channel, and the box they lie in. --out dir writes the differing shots as
// PPM images (a, b and an amplified difference) for a look.
// Exit code 1 when any shot differs (--tolerance n: channel differences up
// to n do not count).
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, '.tmp', 'pixel-compare');
const argv = process.argv.slice(2);
const cfg = { a: null, b: null, build: true, skins: ['flat', 'classic'], zooms: [1, 0.25, 0.5, 2], rots: [0, 1], ticks: [0, 37],
  size: [1920, 1080], dpr: 1, guests: 1500, tolerance: 0, out: null, evalA: '', evalB: '', gpu: false, stable: true };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], v = () => argv[++i];
  if (a === '--a') cfg.a = v();
  else if (a === '--b') cfg.b = v();
  else if (a === '--no-build') cfg.build = false;
  else if (a === '--skins') cfg.skins = v().split(',');
  else if (a === '--zooms') cfg.zooms = v().split(',').map(Number);
  else if (a === '--rots') cfg.rots = v().split(',').map(Number);
  else if (a === '--ticks') cfg.ticks = v().split(',').map(Number);
  else if (a === '--size') cfg.size = v().split('x').map(Number);
  else if (a === '--dpr') cfg.dpr = Number(v());
  else if (a === '--guests') cfg.guests = Number(v());
  else if (a === '--tolerance') cfg.tolerance = Number(v());
  else if (a === '--out') cfg.out = v();
  else if (a === '--gpu') cfg.gpu = true;
  else if (a === '--unstable') cfg.stable = false;
  else if (a === '--eval-a') cfg.evalA = v();
  else if (a === '--eval-b') cfg.evalB = v();
  else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0]); process.exit(0); }
  else { console.error('pixel-compare: unknown option ' + a); process.exit(2); }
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

// --stable (default on): both pages are patched so that a sprite's pixels do not depend on where
// in its atlas page it lands. The game rasterises a vector sprite straight into its slot; the
// slot's offset changes the float rounding of every path (Skia works in float32 device
// coordinates), so the antialiased edges of the same sprite differ with its place in the atlas,
// and the place differs with the order sprites are made in (a page against itself differed in
// about 1,400 edge pixels of people, by up to 7 units in software raster, 5,000 and 39 in GPU
// raster). The patch paints each sprite at the origin of a scratch canvas and copies it into
// its slot. Off (--unstable) the pages are compared as built.
function stabilise(file) {
  const src = fs.readFileSync(file, 'utf8');
  const from = 'var ctx = slot.ctx;\nctx.save();\nctx.setTransform(1, 0, 0, 1, 0, 0);\nctx.beginPath();\nctx.rect(slot.x, slot.y, cw, ch);\nctx.clip();\nctx.clearRect(slot.x, slot.y, cw, ch);\nctx.setTransform(k, 0, 0, k, slot.x + axd, slot.y + ayd);';
  const to = 'var ctx = window.__pcScratch(cw, ch);\nctx.save();\nctx.setTransform(1, 0, 0, 1, 0, 0);\nctx.clearRect(0, 0, cw, ch);\nctx.setTransform(k, 0, 0, k, axd, ayd);\n\n\n';
  const end = "try { spec.draw(ctx); } catch (e) { G.reportError(e, 'sprite:' + s.key); }\nctx.restore();";
  const endTo = "try { spec.draw(ctx); } catch (e) { G.reportError(e, 'sprite:' + s.key); }\nctx.restore(); window.__pcCopy(slot, cw, ch);";
  if (src.split(from).length !== 2 || src.split(end).length !== 2) throw new Error('pixel-compare: cannot stabilise ' + file);
  const helper = '<script>window.__pcScratch = function (w, h) { var c = window.__pcCv || (window.__pcCv = document.createElement("canvas")); if (c.width < w) c.width = w; if (c.height < h) c.height = h; return c.getContext("2d"); };' +
    'window.__pcCopy = function (slot, w, h) { var c = slot.ctx; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(slot.x, slot.y, w, h); c.drawImage(window.__pcCv, 0, 0, w, h, slot.x, slot.y, w, h); c.restore(); };</script>';
  const out = file.replace(/\.html$/, '.stable.html');
  fs.writeFileSync(out, src.replace(from, to).replace(end, endTo).replace('<script', helper + '<script'));
  return out;
}
if (cfg.stable) { cfg.a = stabilise(cfg.a); cfg.b = stabilise(cfg.b); }

const { chromium } = await import('playwright');
// (software raster by default: GPU raster does not paint the same sprite to the same pixels twice
// in a row, measured: a page against itself differed in a few thousand antialiased pixels of
// people and trees. --gpu to see it.)
const browser = await chromium.launch(cfg.gpu ? { headless: true, channel: 'chromium',
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-accelerated-2d-canvas'] } : { headless: true });

// the park of tools/perf-lowend.mjs
const PARK = {
  id: 'perfLowend', seed: 7301, land: { style: 'plains', relief: 0.5, water: 0.5, flora: 0.9 },
  cash: 5000000, maxLoan: 5000000, rate: 5, landPrice: 10000, pricing: 'both', research: { allUnlocked: true },
  park: { rides: 30, coasters: 7, water: 1, transport: 1, scenery: 'lush', staff: { handyman: 24, mechanic: 12, guard: 6, entertainer: 8 }, age: [2, 4], prices: 'fair' },
};

async function open(html, extra) {
  const context = await browser.newContext({ viewport: { width: cfg.size[0], height: cfg.size[1] }, deviceScaleFactor: cfg.dpr });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror ' + path.basename(html) + '] ' + (e && e.message)));
  await page.goto(pathToFileURL(html).href);
  await page.waitForFunction(() => window.G && G.ready, null, { timeout: 60000 });
  const info = await page.evaluate(([def, n, extra]) => {
    G.debug.play();
    var res = G.parkgen.start(def, 1);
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
    window.__PCcentre = { x: x / k, y: y / k };
    // the renderer's clock stands still: water, flashes and other real-time effects hold one picture
    G.platform.now = function () { return 500000; };
    if (extra) (0, eval)(extra);
    return { ok: res.ok, guests: G.state.park.guests, tick: G.state.clock.tick, hash: G.parkgen.hash() };
  }, [PARK, cfg.guests, extra]);
  return { context, page, info };
}

const settle = (page) => page.evaluate(() => new Promise(function (done) {
  var quiet = 0, n = 0;
  (function f() {
    var p = G.render.perf;
    quiet = p.queued === 0 && p.cellsRendered === 0 && G.sprites.pending() === 0 ? quiet + 1 : 0;
    if (quiet >= 8 || ++n > 2000) done(n); else requestAnimationFrame(f);
  })();
}));
async function shot(page, art, zoom, rot, tick) {
  await page.evaluate(([a, z, r, t]) => {
    G.skins.set(a, { keep: true });
    G.debug.zoom(z); G.debug.rot(r);
    var c = window.__PCcentre; G.debug.cam(c.x, c.y);
    if (t > G.state.clock.tick - window.__PCtick0) G.sim.step(t - (G.state.clock.tick - window.__PCtick0));
  }, [art, zoom, rot, tick]);
  await settle(page);
  const b64 = await page.evaluate(() => {
    var cv = G.render.main.canvas, d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, s = '';
    for (var i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return { w: cv.width, h: cv.height, data: btoa(s) };
  });
  return { w: b64.w, h: b64.h, px: Buffer.from(b64.data, 'base64') };
}
function ppm(file, w, h, rgba, f) {
  const out = Buffer.alloc(w * h * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) { out[j] = f(i, 0); out[j + 1] = f(i, 1); out[j + 2] = f(i, 2); }
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), out]));
}

const A = await open(cfg.a, cfg.evalA), B = await open(cfg.b, cfg.evalB);
console.log('[pixel-compare] a ' + path.relative(ROOT, cfg.a) + ' ' + JSON.stringify(A.info));
console.log('[pixel-compare] b ' + path.relative(ROOT, cfg.b) + ' ' + JSON.stringify(B.info));
if (A.info.hash !== B.info.hash || A.info.tick !== B.info.tick || A.info.guests !== B.info.guests) {
  console.log('[pixel-compare] the two parks differ: no comparison'); await browser.close(); process.exit(2);
}
for (const p of [A, B]) await p.page.evaluate(() => { window.__PCtick0 = G.state.clock.tick; });
let bad = 0, n = 0;
const rows = [];
for (const tick of cfg.ticks) for (const art of cfg.skins) for (const zoom of cfg.zooms) for (const rot of cfg.rots) {
  const [a, b] = [await shot(A.page, art, zoom, rot, tick), await shot(B.page, art, zoom, rot, tick)];
  let diff = 0, max = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  const grid = new Map();
  for (let i = 0; i < a.px.length; i += 4) {
    const d = Math.max(Math.abs(a.px[i] - b.px[i]), Math.abs(a.px[i + 1] - b.px[i + 1]), Math.abs(a.px[i + 2] - b.px[i + 2]));
    if (d > cfg.tolerance) {
      diff++; if (d > max) max = d;
      const p = i >> 2, x = p % a.w, y = (p - x) / a.w;
      if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
      const g = (y >> 7) * 64 + (x >> 7); grid.set(g, (grid.get(g) || 0) + 1);
    }
  }
  n++;
  const name = `${art}-z${zoom}-r${rot}-t${tick}`;
  const cells = [...grid].sort((p, q) => q[1] - p[1]).slice(0, 6).map(([g, c]) => `${(g % 64) * 128},${(g >> 6) * 128}:${c}`);
  const row = { name, pixels: a.w * a.h, diff, max, box: diff ? [x0, y0, x1, y1] : null, cells };
  rows.push(row);
  console.log(`[pixel-compare] ${name.padEnd(22)} ${diff ? 'DIFF ' + diff + ' px (max ' + max + ') in ' + JSON.stringify(row.box) + ', most in 128 px cells ' + cells.join(' ') : 'identical'}`);
  if (diff) {
    bad++;
    if (cfg.out) {
      fs.mkdirSync(cfg.out, { recursive: true });
      ppm(path.join(cfg.out, name + '-a.ppm'), a.w, a.h, a.px, (i, c) => a.px[i + c]);
      ppm(path.join(cfg.out, name + '-b.ppm'), b.w, b.h, b.px, (i, c) => b.px[i + c]);
      ppm(path.join(cfg.out, name + '-d.ppm'), a.w, a.h, a.px, (i, c) => Math.min(255, Math.abs(a.px[i + c] - b.px[i + c]) * 16));
    }
  }
}
fs.writeFileSync(path.join(OUT_DIR, 'result.json'), JSON.stringify({ a: cfg.a, b: cfg.b, at: new Date().toISOString(), rows }, null, 1));
console.log(`[pixel-compare] ${n - bad} of ${n} shots identical` + (cfg.tolerance ? ` (tolerance ${cfg.tolerance})` : ''));
await browser.close();
process.exit(bad ? 1 : 0);
