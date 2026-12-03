// The world's look in the browser (track P-WORLD, a --pw script for
// tools/shot.mjs; exits non-zero with --strict when a check fails):
//   node tools/shot.mjs --strict --pw tools/ui-pworld.mjs
//   UIPW_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-pworld.mjs
// Checks: water moves (two frames of a lake differ on the water and only
// there); the park fence shows on edges in all four map directions in all
// four rotations, and opens at the gate; height marks on track and paths
// draw when switched on; the lawn's length looks different mown and long;
// litter of several kinds; the fusion's surfaces and ice cliffs at every
// zoom and rotation without magenta placeholders; construction rights in
// the world and under the overlay. UIPW_SHEET=1 only takes the zoom sheet
// of the first scenario (also against an older build, for a before/after
// comparison). Screenshots: .tmp/shots/uipw-<lang>-<width>-*.png
// (UIPW_OUT=dir puts them elsewhere).
export default async (page, api) => {
  const lang = process.env.UIPW_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uipw-${lang}-${size.width}`;
  const out = process.env.UIPW_OUT || '.tmp/shots';
  const js = (c) => api.evalJs(c);
  const fails = [];
  const check = (ok, msg) => { console.log('[ui-pworld] ' + (ok ? 'ok    ' : 'FAIL  ') + msg); if (!ok) fails.push(msg); };
  const shot = (name) => api.shot(`${out}/${tag}-${name}.png`);
  const settle = async (ms) => { await page.waitForTimeout(ms || 900); await api.frames(3); };
  // count of magenta placeholder pixels in the main view
  const magenta = () => js(`(function () { var v = G.render.main, c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) n++; return n; })()`);
  await js(`G.debug.play(); G.debug.lang('${lang}'); 1`);

  // ------------------------------------------------ zoom sheet of the first scenario
  await js(`G.scenarios.start('meadow', { force: true, quiet: true }); G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair');
    var e = G.paths.entrances()[0]; G.debug.rot(0); G.debug.cam(e.x + 0.5, e.y - 6); 1`);
  for (const z of [0.25, 0.5, 1, 2]) {
    await js(`G.debug.zoom(${z}); 1`);
    await settle(1200);
    await shot(`sheet-z${z}`);
  }
  if (process.env.UIPW_SHEET) {
    if (fails.length) throw new Error('ui-pworld: ' + fails.length + ' check(s) failed');
    return;
  }

  // ------------------------------------------------ the park fence
  // For every rotation and map direction: a fence edge near the gate, drawn with and without the
  // fence; the pixels round the middle of that edge must change.
  const fence = await js(`(function () {
    var M = G.map, W = M.W, H = M.H, e = G.paths.entrances()[0], per = [0, 0, 0, 0], best = [null, null, null, null];
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var b = G.render.fenceAt(x, y);
      for (var d = 0; d < 4; d++) if (b & (1 << d)) {
        per[d]++;
        var dd = Math.abs(x - e.x) + Math.abs(y - e.y);
        if (M.water[y * W + x] <= M.base[y * W + x] && (!best[d] || dd < best[d].dd)) best[d] = { x: x, y: y, dd: dd };
      }
    }
    var ix = e.x + G.DX[e.dir], iy = e.y + G.DY[e.dir];
    return { per: per, best: best, gate: (G.render.fenceAt(ix, iy) >> (e.dir ^ 2)) & 1 };
  })()`);
  check(fence.per.every((n) => n > 0), 'fence edges in all four map directions: ' + JSON.stringify(fence.per));
  check(fence.gate === 0, 'the fence opens at the gate');
  const DXS = [0, 1, 0, -1], DYS = [-1, 0, 1, 0];
  for (let rot = 0; rot < 4; rot++) {
    const seen = [];
    for (let d = 0; d < 4; d++) {
      const t = fence.best[d];
      if (!t) { seen.push(false); continue; }
      // middle of the edge, a little above the land, on screen; pixels with and without the fence
      const diff = await js(`(function () {
        var R = G.render, v = R.main, x = ${t.x}, y = ${t.y}, d = ${d};
        G.debug.zoom(1); G.debug.rot(${rot}); G.debug.cam(x + 0.5, y + 0.5);
        for (var n = 0; n < 40; n++) R.frame();
        var mx = x + 0.5 + ${JSON.stringify(DXS)}[d] * 0.47, my = y + 0.5 + ${JSON.stringify(DYS)}[d] * 0.47;
        var p = v.worldToScreen(mx, my, G.map.surfaceZ(mx, my) + 1), dpr = v.dpr;
        var px = Math.round(p.x * dpr) - 12, py = Math.round(p.y * dpr) - 12;
        function grab() { v.draw(); return v.ctx.getImageData(px, py, 24, 24).data; }
        // (scenery hidden while measuring: a tree on the edge hides the fence it stands by, e.g. the
        // birch on the east corner of meadow in rotation 1 under the classic art, whose trees are wider)
        var hid = !!(R.opt.hide && R.opt.hide.scenery); R.setOption('hide.scenery', true);
        var a = grab(); R.fence.show = false; var b = grab(); R.fence.show = true;
        R.setOption('hide.scenery', hid);
        var n2 = 0; for (var i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n2++;
        return n2;
      })()`);
      seen.push(diff > 15);
    }
    check(seen.every(Boolean), `rotation ${rot}: the fence shows on edges facing all four map directions ` + JSON.stringify(seen));
    await js(`(function () { var e = G.paths.entrances()[0]; G.debug.zoom(0.5); G.debug.rot(${rot}); G.debug.cam(e.x + 0.5, e.y + 0.5); return 1; })()`);
    await settle(900);
    await shot(`fence-rot${rot}`);
  }
  await js(`(function () { var e = G.paths.entrances()[0]; G.debug.zoom(2); G.debug.rot(0); G.debug.cam(e.x + 0.5, e.y + 0.5); return 1; })()`);
  await settle(900);
  await shot('fence-gate-z2');

  // ------------------------------------------------ water moves
  await js(`G.scenarios.startSandbox({ style: 'lakeland', seed: 4, size: 96 }); G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair');
    G.debug.zoom(1); G.debug.rot(0); G.debug.cam(76.5, 16.5); 1`);
  await settle(1500);
  const water = await js(`(function () {
    var R = G.render, v = R.main, c = v.canvas, per = R.water.periodMs / R.water.frames, t0 = G.platform.now();
    function frameAt(t) { var now = G.platform.now; G.platform.now = function () { return t; }; try { R.frame(); } finally { G.platform.now = now; } return v.ctx.getImageData(0, 0, c.width, c.height).data; }
    var a = frameAt(t0), b = frameAt(t0 + per * 1.01);
    // the pixels that changed, and how many of them lie where the terrain picks no water
    var n = 0, dry = 0, step = 4 * 3;
    for (var i = 0; i < a.length; i += step) {
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) <= 6) continue;
      n++;
      var px = (i / 4) % c.width, py = Math.floor(i / 4 / c.width), hit = v.screenToTile(px / v.dpr, py / v.dpr);
      if (!hit || !hit.water) dry++;
    }
    return { changed: n, dry: dry, stats: R.waterStats(), frames: R.water.frames };
  })()`);
  check(water.changed > 300, 'two frames of the lake differ: ' + JSON.stringify(water));
  check(water.dry <= water.changed * 0.05, 'and the change lies on the water (' + water.dry + ' of ' + water.changed + ' elsewhere)');
  await shot('water-frame-a');
  await page.waitForTimeout(500);
  await api.frames(2);
  await shot('water-frame-b');
  for (const z of [0.25, 2]) {
    await js(`G.debug.zoom(${z}); 1`);
    await settle(1200);
    await shot(`water-z${z}`);
  }

  // ------------------------------------------------ height marks on track and paths, litter
  const built = await js(`(function () {
    G.scenarios.startSandbox({ style: 'plains', seed: 2, size: 64 }); G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair');
    var ds = G.track.designs(), placed = null;
    for (var n = 0; n < ds.length && !placed; n++) if (G.track.placeDesign({ design: ds[n].id, x: 30, y: 30, dir: 1 }, { free: true }).ok) placed = ds[n].id;
    for (var x = 24; x < 40; x++) {
      G.paths.place({ x: x, y: 26, style: 'tarmac' }, { free: true });
      var z = G.map.minZ(x, 26);
      for (var k = 0; k < x % 5; k++) G.paths.addLitter(x, 26, z);
      if (x % 4 === 0) G.paths.addLitter(x, 26, z, 'vomit');
    }
    G.debug.zoom(1); G.debug.rot(0); G.debug.cam(32, 29);
    return { design: placed };
  })()`);
  check(!!built.design, 'a coaster design stands for the height marks: ' + built.design);
  const marks = await js(`(function () {
    var R = G.render, v = R.main, c = v.canvas;
    function grab() { for (var n = 0; n < 30; n++) R.frame(); return v.ctx.getImageData(0, 0, c.width, c.height).data; }
    var a = grab(); R.setOption('marksTrack', true); R.setOption('marksPath', true); var b = grab();
    var n = 0; for (var i = 0; i < a.length; i += 8) if (a[i] !== b[i] || a[i + 1] !== b[i + 1]) n++;
    return n;
  })()`);
  check(marks > 200, 'height marks draw on track and paths: ' + marks + ' px');
  await settle(600);
  await shot('marks');
  await js(`G.render.setOption('marksTrack', false); G.render.setOption('marksPath', false); G.debug.zoom(2); G.debug.cam(32, 26.5); 1`);
  await settle(1000);
  await shot('litter-z2');

  // ------------------------------------------------ grass: mown, medium, long
  const grass = await js(`(function () {
    G.fusion.set('grass', true);
    G.scenarios.startSandbox({ style: 'plains', seed: 2, size: 64 }); G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair');
    var M = G.map, F = { force: true, ignoreOwnership: true, free: true }, x, y, n;
    M.batch(function () {
      for (y = 24; y < 40; y++) for (x = 18; x < 46; x++) {
        var l = (M.elementsAt(x, y) || []).slice();
        for (n = 0; n < l.length; n++) M.demolish(x, y, l[n], F);
        M.setWater(x, y, 0, F); M.setShape(x, y, 8, 0, F); M.setSurface(x, y, 0, F); M.setOwnership(x, y, 1);
      }
    });
    for (y = 24; y < 40; y++) for (x = 18; x < 46; x++) G.grass.set(x, y, x < 27 ? 0 : x < 36 ? 120 : 230);
    G.debug.zoom(1); G.debug.rot(0); G.debug.cam(32, 32);
    var R = G.render, v = R.main;
    for (n = 0; n < 40; n++) R.frame();
    // spread of the pixel values over a patch: stripes and tufts are both busier than a plain lawn, and differ from each other
    function patch(tx, ty) {
      var p = v.worldToScreen(tx + 0.5, ty + 0.5, 8), d = v.ctx.getImageData(Math.round(p.x * v.dpr) - 30, Math.round(p.y * v.dpr) - 15, 60, 30).data, s = 0, s2 = 0, g = 0, k = 0;
      for (var i = 0; i < d.length; i += 4) { var l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; s += l; s2 += l * l; g += d[i + 1] - d[i]; k++; }
      return { mean: +(s / k).toFixed(1), sd: +Math.sqrt(s2 / k - (s / k) * (s / k)).toFixed(1), green: +(g / k).toFixed(1) };
    }
    return { mown: patch(22, 31), medium: patch(31, 31), long: patch(41, 31), on: G.grass.on() };
  })()`);
  check(grass.on && grass.mown.sd > 3 && grass.long.sd > 3 && Math.abs(grass.mown.green - grass.long.green) > 8,
    'mown and long grass look different: ' + JSON.stringify(grass));
  for (const z of [0.5, 1, 2]) {
    await js(`G.debug.zoom(${z}); G.debug.cam(32, 32); 1`);
    await settle(1000);
    await shot(`grass-z${z}`);
  }
  await js(`G.debug.zoom(1); G.debug.rot(1); 1`);
  await settle(1000);
  await shot('grass-rot1');
  await js(`G.fusion.set('grass', undefined); G.debug.rot(0); 1`);

  // ------------------------------------------------ the fusion's surfaces and the ice cliff
  await js(`(function () {
    G.scenarios.startSandbox({ style: 'plains', seed: 2, size: 64 }); G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair');
    var M = G.map, F = { force: true, ignoreOwnership: true, free: true }, x, y, n, ids = [6, 7, 8, 9];
    M.batch(function () {
      for (y = 20; y < 44; y++) for (x = 16; x < 48; x++) {
        var l = (M.elementsAt(x, y) || []).slice();
        for (n = 0; n < l.length; n++) M.demolish(x, y, l[n], F);
        M.setWater(x, y, 0, F); M.setShape(x, y, 8, 0, F); M.setSurface(x, y, 0, F);
      }
      for (n = 0; n < 4; n++) {
        var x0 = 18 + n * 7;
        for (y = 23; y < 40; y++) for (x = x0; x < x0 + 6; x++) {
          M.setShape(x, y, y >= 27 && y < 33 ? 14 : 8, 0, F);
          M.setSurface(x, y, ids[n], F);
          M.setEdge(x, y, n === 3 ? 4 : n, F);
        }
        for (x = x0; x < x0 + 6; x++) { M.raiseCorner(x, 37, 2, 2, F); M.raiseCorner(x, 37, 3, 2, F); }
      }
    });
    return 1;
  })()`);
  let pink = 0;
  for (const z of [0.25, 0.5, 1, 2]) {
    for (let rot = 0; rot < 4; rot++) {
      await js(`G.debug.zoom(${z}); G.debug.rot(${rot}); G.debug.cam(32, 31, 10); 1`);
      await settle(z === 2 || rot === 0 ? 900 : 300);
      pink += await magenta();
      if (rot === 0 || z === 1) await shot(`surfaces-z${z}-rot${rot}`);
    }
  }
  check(pink === 0, 'no magenta placeholder on the surfaces at any zoom or rotation (' + pink + ')');

  // ------------------------------------------------ construction rights
  const rights = await js(`(function () {
    G.scenarios.start('ribbon', { force: true, quiet: true }); G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair'); G.finance.setCash(5e7);
    var m = G.map, W = m.W, best = null;
    for (var y = 1; y < m.H - 2 && !best; y++) for (var x = 1; x < W - 5; x++) {
      var ok = true;
      for (var b = 0; b < 2 && ok; b++) for (var a = 0; a < 4 && ok; a++) if (m.own[(y + b) * W + x + a] !== 3) ok = false;
      if (ok) { best = { x: x, y: y }; break; }
    }
    if (!best) return { ok: false };
    var r = G.terrain.buyLand({ x0: best.x, y0: best.y, x1: best.x + 2, y1: best.y + 1, mode: 'rights' });
    G.debug.zoom(1); G.debug.rot(0); G.debug.cam(best.x + 2, best.y + 1);
    return { ok: r.ok, spot: best };
  })()`);
  check(rights.ok, 'construction rights bought for the look: ' + JSON.stringify(rights));
  await settle(1200);
  await shot('rights-world');
  await js(`G.render.setOption('ownership', true); 1`);
  await settle(1000);
  await shot('rights-overlay');
  await js(`G.render.setOption('ownership', false); 1`);

  if (fails.length) throw new Error('ui-pworld: ' + fails.length + ' check(s) failed: ' + fails.join(' | '));
};
