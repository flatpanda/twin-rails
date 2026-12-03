// Frame time over open water (a --pw script for tools/shot.mjs):
//   node tools/shot.mjs --gpu --pw tools/perf-lake.mjs
// A lakeland sandbox with the camera on the tile whose 9 x 9 neighbourhood
// holds the most water; prints fps and draw cost per zoom level and two
// rotations, the same lines as tools/perf-park.mjs, plus the number of
// visible water tiles (the per-frame water pass of 71-render.ui.js draws
// those). PERF_LAKE_SEED picks another map.
export default async (page, api) => {
  const seed = +(process.env.PERF_LAKE_SEED || 4);
  const info = await api.evalJs(`
    G.debug.play(); G.scenarios.startSandbox({ style: 'lakeland', seed: ${seed}, size: 96 });
    G.ui.closeAllWindows();
    var M = G.map, W = M.W, H = M.H, best = -1, bx = 0, by = 0, wet = 0;
    for (var y = 16; y < H - 16; y += 2) for (var x = 16; x < W - 16; x += 2) {
      var n = 0;
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) { var i = (y + dy) * W + x + dx; if (M.water[i] > M.base[i]) n++; }
      if (n > best) { best = n; bx = x; by = y; }
    }
    for (var i = 0; i < W * H; i++) if (M.water[i] > M.base[i]) wet++;
    G.debug.speed(1); G.weather.setFixed('fair'); G.debug.cam(bx + 0.5, by + 0.5);
    return { x: bx, y: by, waterNear: best, waterTiles: wet, size: W };
  `);
  console.log('[perf-lake] scene ' + JSON.stringify(info));
  await page.waitForTimeout(1500);
  for (const zoom of [2, 1, 0.5, 0.25]) {
    for (const rot of [0, 1]) {
      await api.evalJs(`G.debug.zoom(${zoom}); G.debug.rot(${rot}); G.debug.cam(${info.x} + 0.5, ${info.y} + 0.5)`);
      await page.waitForTimeout(400);
      const m = await api.evalJs(`G.debug.measure(2500)`);
      const p = await api.evalJs(`G.debug.perf()`);
      const b = await api.evalJs(`G.debug.bench(40)`);
      const w = await api.evalJs(`G.render.waterStats ? G.render.waterStats() : null`);
      console.log(`[perf-lake] zoom ${zoom} rot ${rot}: fps ${m.fps}  drawCpuMs ${m.frameMs}  backToBackMs ${b}  worstFrameMs ${m.worstFrameMs}  ` +
        `| tiles ${p.tiles} ops ${p.ops} cells ${p.cells} cellMB ${p.cellMB}` + (w ? ` water ${w.tiles}` : ''));
    }
  }
  await api.evalJs(`G.debug.zoom(1); G.debug.rot(0)`);
  await page.waitForTimeout(300);
  await api.shot('.tmp/shots/perf-lake-zoom1.png');
};
