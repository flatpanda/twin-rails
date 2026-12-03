// Frame cost after a rotation or a zoom change, frame by frame, in the scene
// of tools/perf-park.mjs (a --pw script for tools/shot.mjs):
//   node tools/shot.mjs --gpu --quiet --pw tools/perf-rot.mjs
// For each change it prints the draw time of the frames of the next 4 s
// (median, p95, worst), the first ten frames as draw ms / sprites made /
// terrain cells painted / sprites still waiting, and the worst frame against
// the steady frame that follows ("RATIO"; the aim is 2 or less). ZOOMS=1,0.5
// picks the zoom levels of the rotation runs; BUDGET='{"share":0.5}' changes
// G.render.budget; PRE=<js> runs first (e.g. PRE="G.skins.set('classic');
// G.debug.speed(4)"). The last line is the PLAN 5.2 gate: the worst draw of
// any frame that starts more than one second after a rotation or zoom change
// (budget 50 ms; the exit code stays 0, the line says PASS or FAIL), and the
// longest gap between two frames in the same stretch.
import { buildPark } from '../test/integration.test.mjs';
export default async (page, api) => {
  const src = (await import('node:fs')).readFileSync(new URL('./perf-park.mjs', import.meta.url), 'utf8');
  const m = src.match(/api\.evalJs\(`([\s\S]*?)`\);\n  console\.log\('\[perf-park\] scene/);
  const code = m[1].replace('${buildPark.toString()}', buildPark.toString());
  console.log('scene ' + JSON.stringify(await api.evalJs(code)).slice(0, 200));
  await api.evalJs(`
    window.__rec = function (ms) { return new Promise(function (resolve) {
      var R = G.render, orig = R.frame, t0 = performance.now(), last = t0, fr = [];
      R.frame = function () { var a = performance.now(); orig(); var b = performance.now(); fr.push([+(b - last).toFixed(2), +(b - a).toFixed(2), R.perf.built, R.perf.cellsRendered, R.perf.pages, R.perf.queued, G.sprites.compactions, G.sprites.stats().pages]); last = b;
        if (b - t0 >= ms) { R.frame = orig; resolve(fr); } };
    }); };`);
  if (process.env.PRE) await api.evalJs(process.env.PRE);
  if (process.env.BUDGET) await api.evalJs(`Object.assign(G.render.budget, ${process.env.BUDGET})`);
  await page.waitForTimeout(1500);
  const sum = (name, fr) => {
    const draw = fr.map(f => f[1]).sort((a, b) => a - b), iv = fr.slice(1).map(f => f[0]).sort((a, b) => a - b);
    const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
    const builds = fr.reduce((s, f) => s + f[2], 0), bms = fr.reduce((s, f) => s + f[4], 0) / fr.length;
    const over = (lim) => fr.filter(f => f[1] > lim).length;
    console.log(`${name}: frames ${fr.length} draw med ${q(draw, .5)} p95 ${q(draw, .95)} max ${q(draw, 1)} | interval med ${q(iv, .5)} p95 ${q(iv, .95)} max ${q(iv, 1)} | builds ${builds} pageSwitches/frame ${bms.toFixed(0)} | first 10 (draw/built/cells/queued) ${fr.slice(0, 10).map(f => f[1] + '/' + f[2] + '/' + f[3] + '/' + f[5]).join(' ')}`);
    // frames after the first second of the change (interval sums give each frame's end)
    let at = 0, late = 0, lateGap = 0;
    fr.forEach((f) => { at += f[0]; if (at > 1000) { if (f[1] > late) late = f[1]; if (f[0] > lateGap) lateGap = f[0]; } });
    gate.push([name, late, lateGap]);
    return { med: q(draw, .5), max: q(draw, 1), fr };
  };
  const gate = [];
  const zooms = (process.env.ZOOMS || '1,0.5').split(',').filter(String).map(Number);
  for (const zoom of zooms) {
    await api.evalJs(`G.debug.zoom(${zoom}); G.debug.rot(0); G.debug.cam(G.paths.entrances()[0].x, G.paths.entrances()[0].y + 20)`);
    await page.waitForTimeout(6000);
    const steady = sum(`zoom ${zoom} steady rot0`, await api.evalJs(`__rec(2000)`));
    for (const rot of [1, 2, 3]) {
      const p = api.evalJs(`(G.debug.rot(${rot}), __rec(4000))`);
      const r = sum(`zoom ${zoom} after rot ${rot}`, await p);
      const st = sum(`zoom ${zoom} later rot ${rot}`, await api.evalJs(`__rec(1500)`));
      console.log(`  RATIO worst/steady ${(r.max / st.med).toFixed(2)}  frames over 2x steady: ${r.fr.filter(f => f[1] > 2 * st.med).length}`);
    }
  }
  // zoom change in a rotation whose sprites exist at the old zoom only
  await api.evalJs(`G.debug.zoom(1); G.debug.rot(0)`);
  await page.waitForTimeout(3000);
  for (const z of [2, 0.25, 0.5]) {
    const r = sum(`zoom change to ${z}`, await api.evalJs(`(G.debug.zoom(${z}), __rec(4000))`));
    const st = sum(`zoom ${z} later`, await api.evalJs(`__rec(1500)`));
    console.log(`  RATIO worst/steady ${(r.max / st.med).toFixed(2)}  frames over 2x steady: ${r.fr.filter(f => f[1] > 2 * st.med).length}`);
    console.log('   over: ' + r.fr.map((f, i) => [i, ...f.slice(1)]).filter(f => f[1] > 2 * st.med).slice(0, 40).map(f => f.join('/')).join(' '));
  }
  const changes = gate.filter(([n]) => / after rot |zoom change/.test(n)), worst = changes.reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0]);
  const gap = changes.reduce((a, b) => (b[2] > a[2] ? b : a), ['', 0, 0]);
  console.log(`GATE worst frame after the first second: ${worst[1]} ms (${worst[0]}), budget 50 ms: ${worst[1] <= 50 ? 'PASS' : 'FAIL'}` +
    ` | longest gap between frames after the first second ${gap[2]} ms (${gap[0]}; uncapped runs include the GPU catching up, SHOT_VSYNC=1 paces frames as a display does)`);
  console.log('errors ' + (await api.evalJs(`G.errors.count + ' ' + G.errors.last`)));
};
