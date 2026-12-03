// Performance stress scene for tools/shot.mjs:
//   node tools/shot.mjs --gpu --pw tools/perf.mjs [--dpr 2]
// 96x96 map, 3000 example dots, ~1500 example elements; prints fps and draw
// cost for every zoom level, then the same load with 1500 DISTINCT entity
// sprites (guest variety), then on a terraced map full of cliffs (clip
// masks), and the cache sizes. See ARCHITECTURE.md section 14.
// It uses the example module's stress scene, so it needs a dev build
// (node build.mjs --out .tmp/x/index.html, then --url); for a park of real
// rides and guests on the release build use tools/perf-park.mjs.
export default async (page, api) => {
  if (!(await api.evalJs(`typeof G.debug.stress === 'function'`))) throw new Error('perf: this is a release build; tools/perf.mjs needs a dev build (the example stress scene)');
  const info = await api.evalJs(`
    G.debug.newSandbox({seed: 11, size: 96, noMoney: true});
    var s = G.debug.stress(3000, 1500);
    G.debug.cam(48, 48); G.debug.speed(1);
    return {stress: s, view: G.debug.view(), renderer: (function () {
      try {
        var gl = document.createElement('canvas').getContext('webgl');
        return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
      } catch (e) { return 'n/a'; }
    })()};
  `);
  console.log('[perf] scene ' + JSON.stringify(info));
  for (const zoom of [2, 1, 0.5, 0.25]) {
    for (const rot of [0, 1]) {
      await api.evalJs(`G.debug.zoom(${zoom}); G.debug.rot(${rot}); G.debug.cam(48, 48)`);
      await page.waitForTimeout(400);
      const m = await api.evalJs(`G.debug.measure(2500)`);
      const p = await api.evalJs(`G.debug.perf()`);
      const b = await api.evalJs(`G.debug.bench(40)`);
      console.log(`[perf] zoom ${zoom} rot ${rot}: fps ${m.fps}  drawCpuMs ${m.frameMs}  backToBackMs ${b}  worstFrameMs ${m.worstFrameMs}  ` +
        `tickMs ${m.tickMs} | tiles ${p.tiles} ops ${p.ops} ents ${p.ents} cells ${p.cells} clips ${p.clips} sprites ${p.sprites} spriteMB ${p.spriteMB} cellMB ${p.cellMB}`);
    }
  }
  await api.evalJs(`G.debug.zoom(1); G.debug.rot(0); G.debug.cam(48, 48); G.debug.speed(8)`);
  await page.waitForTimeout(300);
  console.log('[perf] zoom 1 at 8x speed: ' + JSON.stringify(await api.evalJs(`G.debug.measure(2500)`)));
  await api.evalJs(`G.debug.speed(1); G.debug.zoom(0.5)`);
  await api.shot('.tmp/shots/perf-zoom05.png');

  // Sprite variety: every second dot gets a sprite of its own.
  await api.evalJs(`
    var COLS = G.example.COLORS, tab = {};
    G.render.registerEntityProvider('ex.dots', function (view) {
      var d = G.state.example.dots, set = tab[view.k] || (tab[view.k] = []);
      for (var i = 0; i < d.length; i++) {
        var o = d[i], ci = i % 1500, s = set[ci];
        if (!s) s = set[ci] = view.sprite('perf.dot:' + ci, function () {
          return {w: 14, h: 22, ax: 7, ay: 19, draw: function (c) { var p = G.iso.pen(c, 0); p.shadow(0, 0, 0, 0.1); p.cone(0, 0, 0.1, 0, 1.6, COLS[ci % 6], 6); p.ball(0, 0, 1.75, 0.062, '#f3c9a5'); }};
        });
        view.addSprite(s, o.x, o.y, o.z, 'ex.dot', o.id);
      }
    }, {category: 'guest'});`);
  for (const zoom of [1, 0.5, 0.25]) {
    await api.evalJs(`G.debug.zoom(${zoom}); G.debug.rot(0); G.debug.cam(48, 48)`);
    await page.waitForTimeout(300);
    const b = await api.evalJs(`G.debug.bench(40)`);
    const p = await api.evalJs(`G.debug.perf()`);
    console.log(`[perf] 1500 distinct sprites, zoom ${zoom}: backToBackMs ${b} | ents ${p.ents} sprites ${p.sprites} spriteMB ${p.spriteMB}`);
  }

  // Terraced map: 4 x 4 tile blocks at three heights, so cliffs everywhere.
  await api.evalJs(`
    G.debug.newSandbox({seed: 11, size: 96, noMoney: true});
    var M = G.map;
    M.batch(function () {
      for (var y = 0; y < 96; y++) for (var x = 0; x < 96; x++) {
        M.water[y * 96 + x] = 0;
        M.setShape(x, y, 6 + 4 * (((x >> 2) * 7 + (y >> 2) * 13) % 3), 0, {ignoreOwnership: true, force: true});
        M.setOwnership(x, y, 1);
      }
    });
    G.debug.stress(3000, 1500); G.debug.speed(1);`);
  for (const zoom of [1, 0.5, 0.25]) {
    await api.evalJs(`G.debug.zoom(${zoom}); G.debug.rot(0); G.debug.cam(48, 48)`);
    await page.waitForTimeout(300);
    const m = await api.evalJs(`G.debug.measure(1500)`);
    const b = await api.evalJs(`G.debug.bench(40)`);
    const p = await api.evalJs(`G.debug.perf()`);
    console.log(`[perf] terraced, zoom ${zoom}: fps ${m.fps}  drawCpuMs ${m.frameMs}  backToBackMs ${b} | tiles ${p.tiles} ops ${p.ops} ents ${p.ents} clips ${p.clips} cellMB ${p.cellMB}`);
  }
  await api.evalJs(`G.debug.zoom(1)`);
  await api.shot('.tmp/shots/perf-terraced.png');
};
