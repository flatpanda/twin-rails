// Frame time of a moderately built park (a --pw script for tools/shot.mjs):
//   node tools/shot.mjs --gpu --pw tools/perf-park.mjs
// 64 x 64 sandbox with the integration-test park, every flat ride type and a
// row of stalls running, generated vegetation, a street grid and 2000 demo
// walkers; prints fps and draw cost per zoom level (compare ARCHITECTURE.md 14).
//
// Art skins (docs/fusion/PLAN.md 4.6):
//   PERF_SKINS=flat,classic   instead of the zoom table above: per zoom and
//                             rotation, the skins measured in turn (PERF_RUNS
//                             rounds, default 3, each skin warmed for
//                             PERF_WARM ms, default 5000, first) and
//                             the median draw CPU ms of each with the ratio
//                             to the first; then the memory each skin holds
//                             (sprite cache, the classic terrain sprites,
//                             terrain cells) against G.sprites.budgetMB;
//                             PERF_ZOOMS=2,1 measures those zoom levels only
//   PERF_SWITCH=1             cold switches on the park: from a warm picture,
//                             the art skin (flat <-> classic, PERF_SWITCH_ZOOMS,
//                             default 1,2), the shell skin and the presets,
//                             each followed frame by frame for 3 s: the time
//                             until nothing waits (no sprite queued, no fresh
//                             terrain cell for 10 frames), the longest frame
//                             (draw CPU ms, and the gap between two frames,
//                             which includes the switch itself)
//   PERF_SPEED=4              the game speed of the two modes above (default 1;
//                             a faster clock makes more new figure frames a second)
//   PERF_GATE=1               the frame gate of PLAN 4.6 (fails the run): with four
//                             ride windows open, at game speed PERF_SPEED (default
//                             4 here) and each zoom of PERF_GATE_ZOOMS (default
//                             1,2), the 2 s after each art, shell and preset switch
//                             and PERF_GATE_SECS (default 20) s of steady classic
//                             art: any frame that draws for more than 50 ms fails
//                             (the gaps between frames are printed, not judged: the
//                             machine's other work shows there)
//   PERF_TRACE=1              CPU profiles (Chromium only) of the 2 s after
//                             PERF_TRACE_RUNS (default 6) switches through the
//                             sequence of the gate, at PERF_GATE_ZOOMS: every
//                             frame that draws for more than PERF_TRACE_MS
//                             (default 30) is printed with its heaviest
//                             functions (self time, and time under each
//                             function the frame called), garbage collection
//                             in the frame counted apart; with
//                             PERF_TRACE_ALLOC=1 also the canvases and pixel
//                             buffers made in those 2 s, by caller
import { buildPark } from '../test/integration.test.mjs';
export default async (page, api) => {
  const info = await api.evalJs(`
    G.debug.play(); G.newGame({ seed: 7, sandbox: true, scenario: { cash: 100000000 } }); G.debug.onNewGame && G.debug.onNewGame();
    var info = (${buildPark.toString()})(G);
    var M = G.map, P = G.paths, R = G.rides, X = info.X, Y = info.Y, z = info.z, built = [], failed = [];
    // a flat plaza south of the test park with a street grid
    // (four streets, owned: every flat ride type and every stall of the build is built, the ported ones too)
    M.batch(function () { for (var y = Y + 15; y < Y + 46; y++) for (var x = X - 16; x < X + 18; x++) { M.water[y * M.W + x] = 0; M.own[y * M.W + x] = 1; M.setShape(x, y, z, 0, { force: true }); } });
    for (var y = Y + 12; y < Y + 46; y++) P.place({ x: X, y: y, style: 'tarmac' }, { free: true });
    for (var row = 0; row < 4; row++) for (var x = X - 16; x < X + 18; x++) P.place({ x: x, y: Y + 16 + row * 8, style: 'brick' }, { free: true });
    // every flat ride type along the streets, each with huts, opened
    var types = R.types().filter(function (d) { return d.kind === 'flat'; }), cx = X - 15, row = 0;
    types.forEach(function (d) {
      if (cx + d.w > X - 1 && cx < X + 2) cx = X + 2;
      if (cx + d.w > X + 18) { cx = X - 15; row++; }
      var y0 = Y + 16 + row * 8 + 2;
      var r = R.build({ type: d.id, x: cx, y: y0, dir: 0 }, { free: true });
      if (!r.ok) { failed.push(d.id + ':' + r.err); cx += d.w + 1; return; }
      var ride = R.get(r.id);
      R.placeHut({ id: ride.id, role: 'entrance', x: ride.x, y: ride.y - 1 });
      R.placeHut({ id: ride.id, role: 'exit', x: ride.x + ride.w - 1, y: ride.y - 1 });
      var o = R.setStatus({ id: ride.id, status: 'open' });
      for (var g = 1; g <= 40; g++) R.join(ride, ride.id * 100 + g);
      built.push(d.id + (o.ok ? '' : '!' + o.err));
      cx += d.w + 1;
    });
    // stalls on the far side of each street
    var shops = R.types().filter(function (d) { return d.kind === 'shop' || d.kind === 'facility'; });
    var spots = [];
    for (var sr = 0; sr < 3; sr++) for (var sx = X - 15; sx < X + 17; sx += 2) if (sx < X - 1 || sx > X + 1) spots.push({ x: sx, y: Y + 15 + sr * 8 });
    shops.forEach(function (d, i) { var r = R.build({ type: d.id, x: spots[i].x, y: spots[i].y, dir: 2 }, { free: true }); if (!r.ok) failed.push(d.id + ':' + r.err); });
    var planted = G.scenery.plantStyle('forest', { seed: 3, density: 1, ownedFactor: 1 });
    // a crew, or every ride that breaks down stays broken
    if (G.staff) ['handyman', 'handyman', 'handyman', 'handyman', 'mechanic', 'mechanic'].forEach(function (type) { G.staff.hire({ type: type }, { free: true }); });
    var walkers = G.debug.walkers(2000);
    G.debug.speed(1); G.weather.setFixed('fair'); G.debug.cam(X, Y + 20, z);
    return { built: built, failed: failed, planted: planted, walkers: walkers, paths: P.count(), rides: R.list().length, elements: G.debug.summary().elements };
  `);
  console.log('[perf-park] scene ' + JSON.stringify(info));
  await page.waitForTimeout(1500);
  if (process.env.PERF_TRACE) return trace(page, api);
  if (process.env.PERF_GATE) return gate(page, api);
  if (process.env.PERF_SWITCH) return switches(page, api);
  if (process.env.PERF_SKINS) return skins(page, api);
  for (const zoom of [2, 1, 0.5, 0.25]) {
    for (const rot of [0, 1]) {
      await api.evalJs(`G.debug.zoom(${zoom}); G.debug.rot(${rot}); G.debug.cam(G.paths.entrances()[0].x, G.paths.entrances()[0].y + 20)`);
      await page.waitForTimeout(400);
      const m = await api.evalJs(`G.debug.measure(2500)`);
      const p = await api.evalJs(`G.debug.perf()`);
      const b = await api.evalJs(`G.debug.bench(40)`);
      console.log(`[perf-park] zoom ${zoom} rot ${rot}: fps ${m.fps}  drawCpuMs ${m.frameMs}  backToBackMs ${b}  worstFrameMs ${m.worstFrameMs}  ` +
        `tickMs ${m.tickMs} | tiles ${p.tiles} ops ${p.ops} ents ${p.ents} sprites ${p.sprites} spriteMB ${p.spriteMB} cellMB ${p.cellMB}`);
    }
  }
  await api.evalJs(`G.debug.zoom(1); G.debug.rot(0); G.debug.speed(8)`);
  await page.waitForTimeout(300);
  console.log('[perf-park] zoom 1 at 8x speed: ' + JSON.stringify(await api.evalJs(`G.debug.measure(2500)`)));
  await api.evalJs(`G.debug.speed(1); G.debug.zoom(0.5)`);
  await api.shot('.tmp/shots/perf-park-zoom05.png');
  await api.evalJs(`G.debug.zoom(1)`);
  await api.shot('.tmp/shots/perf-park-zoom1.png');
  console.log('[perf-park] errors ' + (await api.evalJs(`G.errors.count + ' ' + G.errors.last`)));
};

const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
const camJs = (zoom, rot) => `G.debug.zoom(${zoom}); G.debug.rot(${rot}); G.debug.cam(G.paths.entrances()[0].x, G.paths.entrances()[0].y + 20); 1`;
const memJs = `(function () {
  var s = G.sprites.stats(), t = G.classic && G.classic.terrain && G.skins.id() === 'classic' ? G.classic.terrain.stats() : { px: 0, sprites: 0 };
  var spriteMB = s.bytes / 1048576, terrMB = t.px * 4 / 1048576, cellMB = G.render.cellStats().bytes / 1048576;
  return { sprites: s.sprites, spriteMB: +spriteMB.toFixed(1), classicTerrainMB: +terrMB.toFixed(1), totalMB: +(spriteMB + terrMB).toFixed(1), cellMB: +cellMB.toFixed(1), budgetMB: G.sprites.budgetMB };
})()`;

// steady-state frame time of each art skin on the same picture
async function skins(page, api) {
  const js = (c) => api.evalJs(c);
  const list = process.env.PERF_SKINS.split(',').filter(Boolean), runs = Number(process.env.PERF_RUNS || 3), WARM = Number(process.env.PERF_WARM || 5000);
  await js(`G.debug.speed(${Number(process.env.PERF_SPEED || 1)}); 1`);
  const rows = [], zooms = (process.env.PERF_ZOOMS || '2,1,0.5,0.25').split(',').filter(Boolean).map(Number);
  for (const zoom of zooms) {
    for (const rot of [0, 1]) {
      const res = {};
      for (let n = 0; n < runs; n++) {
        for (const skin of list) {
          // (a switch empties the sprite cache: the skin is measured once its picture is complete again)
          await js(`G.skins.set(${JSON.stringify(skin)}, { keep: true }); ${camJs(zoom, rot)}`);
          await page.waitForTimeout(WARM);
          const m = await js(`G.debug.measure(2000)`);
          (res[skin] || (res[skin] = [])).push(m.frameMs);
        }
      }
      const base = med(res[list[0]]);
      const line = list.map((k) => `${k} ${med(res[k]).toFixed(2)}` + (k === list[0] ? '' : ` (${((med(res[k]) / base - 1) * 100).toFixed(1)} %)`)).join('  ');
      console.log(`[perf-park] zoom ${zoom} rot ${rot}: drawCpuMs ${line}   runs ${list.map((k) => k + ' ' + res[k].join('/')).join(' ')}`);
      rows.push({ zoom, rot, res });
    }
  }
  // memory after a tour of every zoom and rotation in each skin
  for (const skin of list) {
    await js(`G.skins.set(${JSON.stringify(skin)}, { keep: true }); 1`);
    for (const zoom of [2, 1, 0.5, 0.25]) for (const rot of [0, 1, 2, 3]) { await js(camJs(zoom, rot)); await page.waitForTimeout(250); }
    await js(camJs(1, 0));
    await page.waitForTimeout(500);
    console.log(`[perf-park] memory ${skin} after every zoom and rotation: ${JSON.stringify(await js(memJs))}`);
  }
  console.log('[perf-park] errors ' + (await js(`G.errors.count + ' ' + G.errors.last`)));
}

// cold switches: frame by frame after G.skins.set / G.shellSkin.set
async function switches(page, api) {
  const js = (c) => api.evalJs(c);
  await js(`(function () {
    window.__psw = function (what) {
      return new Promise(function (resolve) {
        var R = G.render, P = R.perf, frames = [], t0 = 0, setMs = 0, last = 0, quiet = 0, settled = -1, orig = R.frame;
        function wrapped() {
          var a = performance.now();
          orig();
          var b = performance.now();
          frames.push({ t: +(b - t0).toFixed(1), draw: +(b - a).toFixed(1), gap: +(b - last).toFixed(1), queued: P.queued, cells: P.cellsRendered, built: P.built });
          last = b;
          if (P.queued === 0 && P.cellsRendered === 0) { if (++quiet >= 10 && settled < 0) settled = frames[frames.length - 10].t; } else quiet = 0;
          if (b - t0 >= 3000) {
            R.frame = orig;
            var worstDraw = 0, worstGap = 0, over = 0, wf = null;
            frames.forEach(function (f) { if (f.draw > worstDraw) { worstDraw = f.draw; wf = f; } worstGap = Math.max(worstGap, f.gap); if (f.gap > 50) over++; });
            resolve({ what: what, setMs: +setMs.toFixed(1), settleMs: settled, frames: frames.length, worstDrawMs: worstDraw, worstGapMs: worstGap, framesOver50: over, worst: wf ? 'at ' + wf.t + ' ms: built ' + wf.built + ' cells ' + wf.cells + ' queued ' + wf.queued : '',
              first: frames.slice(0, 6).map(function (f) { return f.draw + '/' + f.gap + ' q' + f.queued + ' c' + f.cells; }).join(', ') });
          }
        }
        // the switch, in a frame callback like a click handler; the frames are followed from then on
        requestAnimationFrame(function () {
          R.frame = wrapped;
          t0 = last = performance.now();
          var s = performance.now();
          if (what === 'art:classic') G.skins.set('classic');
          else if (what === 'art:flat') G.skins.set('flat');
          else if (what === 'shell:classic') G.shellSkin.set('classic');
          else if (what === 'shell:modern') G.shellSkin.set('modern');
          else if (what === 'preset:classic') G.ui.setSkinPreset('classic');
          else if (what === 'preset:modern') G.ui.setSkinPreset('modern');
          setMs = performance.now() - s;
        });
      });
    };
    return 1;
  })()`);
  const zooms = (process.env.PERF_SWITCH_ZOOMS || '1,2').split(',').map(Number);
  await js(`G.debug.speed(${Number(process.env.PERF_SPEED || 1)}); 1`);
  for (const zoom of zooms) {
    await js(`G.skins.set('flat'); G.shellSkin.set('modern'); ${camJs(zoom, 0)}`);
    await page.waitForTimeout(2500);
    for (const what of ['art:classic', 'art:flat', 'art:classic', 'art:flat', 'shell:classic', 'shell:modern', 'preset:classic', 'preset:modern']) {
      // each switch from a warm picture of the skin before it; the new skin's sprite cache is empty
      // (the cache is emptied on every art switch, and the classic terrain sprites with it)
      await page.waitForTimeout(1500);
      const r = await js(`__psw(${JSON.stringify(what)})`);
      const mem = await js(memJs);
      console.log(`[perf-park] switch zoom ${zoom} ${what}: set ${r.setMs} ms, settled after ${r.settleMs} ms, worst frame draw ${r.worstDrawMs} ms, worst gap ${r.worstGapMs} ms (worst frame ${r.worst}), ${r.framesOver50} gaps > 50 ms, ${r.frames} frames | first frames draw/gap: ${r.first} | ${JSON.stringify(mem)}`);
    }
  }
  console.log('[perf-park] errors ' + (await js(`G.errors.count + ' ' + G.errors.last`)));
}

// PLAN 4.6 frame gate: no frame over 50 ms after a switch or in steady classic art
async function gate(page, api) {
  const js = (c) => api.evalJs(c);
  const LIMIT = 50, speed = Number(process.env.PERF_SPEED || 4), secs = Number(process.env.PERF_GATE_SECS || 20);
  const zooms = (process.env.PERF_GATE_ZOOMS || '1,2').split(',').map(Number);
  const fails = [];
  // every rendered frame: when it ended, how long it drew, sprites made in it
  await js(`(function () {
    var R = G.render, orig = R.frame;
    window.__pg = [];
    var mem = performance.memory;
    R.frame = function () { var h0 = mem ? mem.usedJSHeapSize : 0, m0 = G.sprites.moved, a = performance.now(); orig(); var b = performance.now(); __pg.push([b, b - a, R.perf.built, mem ? mem.usedJSHeapSize - h0 : 0, G.sprites.moved - m0]); if (__pg.length > 20000) __pg.splice(0, 10000); };
    window.__pgAfter = function (t0, ms) {
      var f = __pg.filter(function (q) { return q[0] >= t0 && q[0] <= t0 + ms; }), worst = 0, gap = 0, prev = t0, over = [];
      f.forEach(function (q) { worst = Math.max(worst, q[1]); gap = Math.max(gap, q[0] - prev); prev = q[0]; if (q[1] > ${LIMIT}) over.push(q[1].toFixed(1) + ' ms (' + q[2] + ' made, ' + q[4] + ' moved' + (q[3] ? ', heap ' + (q[3] / 1048576).toFixed(1) + ' MB' : '') + ') at ' + (q[0] - t0).toFixed(0)); });
      return { frames: f.length, worst: +worst.toFixed(1), gap: +gap.toFixed(1), over: over };
    };
    return 1;
  })()`);
  const openRides = `(function () { G.ui.closeAllWindows(); G.rides.list().filter(function (r) { return G.rides.typeOf(r).kind === 'flat'; }).slice(0, 4).forEach(function (r) { G.rides.ui.open(r.id); }); return Object.keys(G.ui.windows).length; })()`;
  for (const zoom of zooms) {
    await js(`G.skins.set('flat'); G.shellSkin.set('modern'); G.debug.speed(${speed}); ${camJs(zoom, 0)}`);
    const nWin = await js(openRides);
    await page.waitForTimeout(3000);
    for (const what of ['art:classic', 'art:flat', 'shell:classic', 'shell:modern', 'preset:classic', 'preset:mixed', 'preset:modern', 'art:classic']) {
      await page.waitForTimeout(1500);
      const t0 = await js(`new Promise(function (done) { requestAnimationFrame(function () {
        var t = performance.now(), w = ${JSON.stringify(what)}, k = w.split(':');
        if (k[0] === 'art') G.skins.set(k[1]); else if (k[0] === 'shell') G.shellSkin.set(k[1]); else G.ui.setSkinPreset(k[1]);
        done(t);
      }); })`);
      await page.waitForTimeout(2300);
      const r = await js(`__pgAfter(${t0}, 2000)`), mem = await js(memJs);
      console.log(`[perf-park] gate zoom ${zoom} speed ${speed} ${nWin} ride windows, 2 s after ${what}: ${r.frames} frames, worst draw ${r.worst} ms, worst gap ${r.gap} ms` + (r.over.length ? ' FAIL ' + r.over.join(', ') : '') + ` | ${JSON.stringify(mem)}`);
      if (r.over.length) fails.push(`zoom ${zoom} after ${what}: ${r.over.join(', ')}`);
    }
    // steady classic art (the last switch above was to classic art)
    await page.waitForTimeout(2000);
    const t1 = await js(`performance.now()`);
    await page.waitForTimeout(secs * 1000);
    const r = await js(`__pgAfter(${t1}, ${secs * 1000})`);
    console.log(`[perf-park] gate zoom ${zoom} speed ${speed} ${nWin} ride windows, ${secs} s of steady classic art: ${r.frames} frames, worst draw ${r.worst} ms, worst gap ${r.gap} ms` + (r.over.length ? ' FAIL ' + r.over.join(', ') : ''));
    if (r.over.length) fails.push(`zoom ${zoom} steady classic: ${r.over.join(', ')}`);
  }
  await js(`G.skins.set('flat'); G.shellSkin.set('modern'); G.ui.closeAllWindows(); 1`);
  const errs = await js(`G.errors.count + ' ' + G.errors.last`);
  console.log('[perf-park] errors ' + errs);
  if (fails.length) throw new Error('perf-park gate: ' + fails.length + ' frame(s) over ' + LIMIT + ' ms: ' + fails.join('; '));
  console.log('[perf-park] gate ok: no frame over ' + LIMIT + ' ms');
}

// PERF_TRACE: what the long frames after a switch spend their time on
async function trace(page, api) {
  const js = (c) => api.evalJs(c);
  const speed = Number(process.env.PERF_SPEED || 4), runs = Number(process.env.PERF_TRACE_RUNS || 6), LONG = Number(process.env.PERF_TRACE_MS || 30);
  const zooms = (process.env.PERF_GATE_ZOOMS || '1,2').split(',').map(Number);
  const seq = (process.env.PERF_TRACE_SEQ || 'art:classic,art:flat,shell:classic,shell:modern,preset:classic,preset:mixed,preset:modern').split(',');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  // the frame runs inside a named function, so its samples can be told apart
  await js(`(function () { var R = G.render, orig = R.frame; window.__ptFrames = []; R.frame = function __tracedFrame() { var a = performance.now(); orig(); __ptFrames.push(performance.now() - a); }; return 1; })()`);
  const openRides = `(function () { G.ui.closeAllWindows(); G.rides.list().filter(function (r) { return G.rides.typeOf(r).kind === 'flat'; }).slice(0, 4).forEach(function (r) { G.rides.ui.open(r.id); }); return Object.keys(G.ui.windows).length; })()`;
  if (process.env.PERF_TRACE_ALLOC) await js(`(function () {
    var A = window.__ptAlloc = { on: false, n: {}, b: {} }, ce = document.createElement, P = CanvasRenderingContext2D.prototype, gid = P.getImageData, cid = P.createImageData, ID = window.ImageData;
    function note(what, bytes) { if (!A.on) return; var st = (new Error().stack || '').split('\\n').slice(3, 5).map(function (l) { return l.trim().replace(/^at /, '').replace(/\\(?[^ ]*\\//, '(').replace(/:\\d+\\)?$/, ')'); }).join(' < '), k = what + ' ' + st; A.n[k] = (A.n[k] || 0) + 1; A.b[k] = (A.b[k] || 0) + bytes; }
    document.createElement = function (t) { if (String(t).toLowerCase() === 'canvas') note('canvas', 0); return ce.apply(this, arguments); };
    P.getImageData = function (x, y, w, h) { note('getImageData', w * h * 4); return gid.apply(this, arguments); };
    P.createImageData = function (w, h) { note('createImageData', typeof w === 'number' ? w * h * 4 : 0); return cid.apply(this, arguments); };
    window.ImageData = function (a, b, c) { note('new ImageData', typeof a === 'number' ? a * b * 4 : a.byteLength); return c === undefined ? new ID(a, b) : new ID(a, b, c); };
    window.ImageData.prototype = ID.prototype;
    return 1;
  })()`);
  const where = (cf) => (cf.functionName || '(anon)') + ' ' + (cf.url ? cf.url.replace(/^.*\//, '') : '') + ':' + (cf.lineNumber + 1);
  for (const zoom of zooms) {
    await js(`G.skins.set('flat'); G.shellSkin.set('modern'); G.debug.speed(${speed}); ${camJs(zoom, 0)}`);
    await js(openRides);
    await page.waitForTimeout(3000);
    for (let n = 0; n < runs; n++) {
      const what = seq[n % seq.length];
      await page.waitForTimeout(1500);
      await cdp.send('Profiler.start');
      await js(`new Promise(function (done) { requestAnimationFrame(function () { __ptFrames = []; if (window.__ptAlloc) { __ptAlloc.on = true; __ptAlloc.n = {}; __ptAlloc.b = {}; } var k = ${JSON.stringify(what)}.split(':');
        if (k[0] === 'art') G.skins.set(k[1]); else if (k[0] === 'shell') G.shellSkin.set(k[1]); else G.ui.setSkinPreset(k[1]); done(1); }); })`);
      await page.waitForTimeout(2300);
      const { profile } = await cdp.send('Profiler.stop');
      const drawn = await js(`__ptFrames.slice()`);
      if (process.env.PERF_TRACE_ALLOC) {
        const a = await js(`(function () { __ptAlloc.on = false; return { n: __ptAlloc.n, b: __ptAlloc.b }; })()`);
        const rows = Object.keys(a.n).sort((x, y) => a.n[y] - a.n[x]).slice(0, 12);
        console.log(`  allocations after ${what}: ` + rows.map((k) => `${a.n[k]} x ${k} (${(a.b[k] / 1048576).toFixed(1)} MB)`).join('\n    '));
      }
      const byId = new Map(), parent = new Map();
      for (const nd of profile.nodes) { byId.set(nd.id, nd); for (const c of nd.children || []) parent.set(c, nd.id); }
      // per sample: its node, its time, whether it is inside a frame
      const stackOf = (id) => { const s = []; while (id != null) { s.push(byId.get(id)); id = parent.get(id); } return s; };
      const frames = [];
      let cur = null, t = profile.startTime;
      profile.samples.forEach((id, i) => {
        const dt = (profile.timeDeltas[i + 1] || 0) / 1000; t += profile.timeDeltas[i];
        const st = stackOf(id), fi = st.findIndex((nd) => nd.callFrame.functionName === '__tracedFrame');
        const gc = st[0].callFrame.functionName === '(garbage collector)';
        if (fi < 0 && !gc) { if (cur) { frames.push(cur); cur = null; } return; }
        if (!cur) { if (gc) return; cur = { ms: 0, gc: 0, self: {}, under: {} }; }
        cur.ms += dt;
        if (gc) { cur.gc += dt; return; }
        const self = where(st[0].callFrame); cur.self[self] = (cur.self[self] || 0) + dt;
        // the frame's callees two levels down (the render pass and what it called)
        for (const d of [1, 2, 3]) { const nd = st[fi - d]; if (nd) { const k = d + ' ' + where(nd.callFrame); cur.under[k] = (cur.under[k] || 0) + dt; } }
      });
      if (cur) frames.push(cur);
      const top = (o, k) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, k).map(([f, v]) => f + ' ' + v.toFixed(1)).join(' | ');
      const worst = Math.max(0, ...drawn);
      console.log(`[perf-park] trace zoom ${zoom} ${what}: ${drawn.length} frames, worst draw ${worst.toFixed(1)} ms, frames over ${LONG} ms: ${drawn.filter((d) => d > LONG).map((d) => d.toFixed(1)).join(', ') || 'none'}`);
      frames.filter((f) => f.ms > LONG).forEach((f) => {
        console.log(`  frame ${f.ms.toFixed(1)} ms sampled, gc ${f.gc.toFixed(1)} ms\n    self: ${top(f.self, 12)}\n    under: ${top(f.under, 14)}`);
      });
    }
  }
  await cdp.send('Profiler.disable');
  console.log('[perf-park] errors ' + (await js(`G.errors.count + ' ' + G.errors.last`)));
}
