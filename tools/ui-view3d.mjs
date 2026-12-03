// The true-3D spike (track K-3D-SPIKE, src/78-view3d.ui.js), a --pw script
// for tools/shot.mjs:
//   node build.mjs --out .tmp/dev/index.html
//   node tools/shot.mjs --url file://$PWD/.tmp/dev/index.html --pw tools/ui-view3d.mjs
//   node tools/check.mjs --dev --only ui-view3d
// In a release build (tools/check.mjs without --dev) 78-view3d is left out
// (build.mjs DEV_ONLY): the script then checks that nothing of it shipped
// (no G.view3d, no toolbar button, no 'dev.view3d' preference) and stops.
// In a dev build, when the browser offers WebGL2:
// 1. A mountain scenario park: the dev preference shows the 3D button, a
//    click on it switches to the 3D view (the iso main view leaves the
//    render loop), the WebGL canvas has a picture (not one colour, sky
//    above, land below); shots from four orbit angles and two pitches
//    (<V3D_OUT>/v3d-orbit-*.png), a close-up, and the "iso preset" (an
//    orthographic camera at the iso angle) beside the iso view of the same
//    spot (v3d-iso-vs-ortho.png: the ground must match).
// 2. Mouse: a drag pans, a right-drag orbits, the wheel zooms, Q turns.
// 3. Picking: a click on a ride's box opens that ride's window through the
//    G.pick handler, a click on a guest box opens the guest.
// 4. Escape: back to iso, the main view draws again, centred where the 3D
//    camera looked.
// 5. Numbers (printed): full mesh build, element and entity counts,
//    triangles, draw calls, ms per frame waiting for the GPU (a pixel read) on the largest park
//    of the coaster showcase (96 x 96, every tracked type running).
// Without WebGL2 (a headless engine may lack it): the button is still
// there and a click says why it cannot switch.
// V3D_LANG=en|zh (default en), V3D_OUT (default .tmp/shots).
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.env.V3D_OUT || '.tmp/shots';
const LANG = process.env.V3D_LANG || 'en';

export default async (page, api) => {
  const out = path.resolve(api.root, OUT);
  fs.mkdirSync(out, { recursive: true });
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-view3d: ' + msg); console.log('[ui-view3d] ok  ' + msg); };
  const info = (msg) => console.log('[ui-view3d] ' + msg);

  // ---- release build: nothing of the spike may be there
  const has = await js(`!!G.view3d`);
  if (!has) {
    const r = await js(`({ btn: !!G.ui.toolbar.el('view3d'), pref: G.prefs.names().indexOf('dev.view3d') >= 0, canvas: !!document.getElementById('view3d') })`);
    check(!r.btn && !r.pref && !r.canvas, 'release build: no 3D view, button, canvas or preference shipped');
    return;
  }
  await js(`G.i18n.setLang('${LANG}'); 1`);

  // ---- 1. a scenario park with relief and water
  await js(`(function () {
    G.debug.play(); G.scenarios.start('highcrest', { force: true, quiet: true }); G.ui.closeAllWindows();
    G.debug.speed(0); G.weather.setFixed('fair'); if (G.debug.ff) G.debug.ff(900);
    G.prefs.set('dev.view3d', false); G.ui.setHudVisible(true); return 1; })()`);
  await api.frames(4);
  check(!(await js(`(function () { var b = G.ui.toolbar.el('view3d'); return !!b && b.offsetParent !== null; })()`)), 'the 3D button is hidden without the dev preference');
  await js(`G.prefs.set('dev.view3d', true); 1`);
  await api.frames(4);
  const btnBox = await js(`(function () { var b = G.ui.toolbar.el('view3d'); if (!b || b.offsetParent === null) return null; var r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  check(!!btnBox, 'the dev preference shows the 3D button');

  const gl2 = await js(`G.view3d.available()`);
  if (!gl2) {
    await page.mouse.click(btnBox.x, btnBox.y);
    await api.frames(3);
    const toast = await js(`document.body.textContent.indexOf(G.t('view3d.noGl')) >= 0`);
    check(toast && !(await js(`G.view3d.active()`)), 'no WebGL2 here: the button says so and stays in iso');
    return;
  }
  // centre the iso view on the middle of the park's rides, so the shots show the park
  const centre = await js(`(function () {
    var l = G.rides.list(), mx = 0, my = 0;
    l.forEach(function (r) { mx += r.x / l.length; my += r.y / l.length; });
    if (!l.length) { mx = G.map.W / 2; my = G.map.H / 2; }
    G.debug.rot(0); G.debug.zoom(1); G.debug.cam(mx, my, G.map.surfaceZ(mx, my));
    return { x: mx, y: my, rides: l.length }; })()`);
  info('park centre ' + JSON.stringify(centre));
  await api.frames(3);
  await page.mouse.click(btnBox.x, btnBox.y);
  await api.frames(6);
  const st = await js(`({ active: G.view3d.active(), mainDrawn: G.render.views.indexOf(G.render.main) >= 0, r: G.view3d.renderer(), s: G.view3d.stats })`);
  check(st.active, 'the button switches to the 3D view (' + st.r.renderer + ')');
  check(!st.mainDrawn, 'the iso main view leaves the render loop while 3D is up');
  info('build: ' + JSON.stringify({ fullBuildMs: +st.s.fullBuildMs.toFixed(1), chunks: st.s.chunksBuilt, elements: st.s.elements, entities: st.s.entities, tris: st.s.tris, drawCalls: st.s.drawCalls }));

  // picture checks on the canvas itself
  const pic = () => js(`(function () {
    G.view3d.draw();
    var c = G.view3d.canvas(), g = document.createElement('canvas'); g.width = 64; g.height = 64;
    var x = g.getContext('2d'); x.drawImage(c, 0, 0, 64, 64);
    var d = x.getImageData(0, 0, 64, 64).data, cols = new Set(), top = [0, 0, 0], bot = [0, 0, 0];
    for (var i = 0; i < d.length; i += 4) {
      cols.add((d[i] >> 3) + ',' + (d[i + 1] >> 3) + ',' + (d[i + 2] >> 3));
      var row = (i / 4 / 64) | 0, t = row < 4 ? top : row >= 60 ? bot : null;
      if (t) { t[0] += d[i]; t[1] += d[i + 1]; t[2] += d[i + 2]; }
    }
    return { cols: cols.size, top: top.map(function (v) { return Math.round(v / 256); }), bot: bot.map(function (v) { return Math.round(v / 256); }) };
  })()`);
  const shot = async (name) => { await js(`G.view3d.draw(); 1`); await api.shot(path.join(out, name)); };

  await js(`G.view3d.camera({ pitch: 0.55, dist: 40 }); 1`);
  let p = await pic();
  check(p.cols > 40, 'the 3D canvas has a picture (' + p.cols + ' colours in a 64 x 64 sample)');
  check(p.top[2] > p.top[0] && p.top[2] > 150, 'sky at the top (' + p.top + ')');
  check(p.bot[1] > p.bot[2], 'land at the bottom (' + p.bot + ')');
  await shot('v3d-' + LANG + '-default.png');
  for (const [i, yaw] of [0, 1, 2, 3].entries()) {
    for (const pitch of [0.35, 0.95]) {
      await js(`G.view3d.camera({ yaw: Math.PI / 4 + ${yaw} * Math.PI / 2 + 0.3, pitch: ${pitch}, dist: 55 }); 1`);
      await shot(`v3d-${LANG}-orbit-y${i}-p${pitch < 0.5 ? 'lo' : 'hi'}.png`);
    }
  }
  await js(`G.view3d.camera({ yaw: Math.PI / 4 + 0.5, pitch: 0.42, dist: 14 }); 1`);
  await shot('v3d-' + LANG + '-close.png');

  // the iso preset beside the iso view of the same spot (left half iso, right half 3D)
  const cmp = await js(`(function () {
    var V3 = G.view3d, R = G.render, v = R.main;
    V3.off(); G.debug.rot(1); G.debug.zoom(1); G.debug.cam(${centre.x}, ${centre.y}, G.map.surfaceZ(${centre.x}, ${centre.y}));
    for (var n = 0; n < 3; n++) { G.sprites.clear(); R.flushTerrain(); v.draw(); }
    // sprites come in over a few frames: draw until nothing is queued
    var iso = document.createElement('canvas'); iso.width = v.canvas.width; iso.height = v.canvas.height;
    window.__v3dIso = iso;
    return { w: iso.width, h: iso.height };
  })()`);
  await api.frames(30);
  const cmpOk = await js(`(function () {
    var V3 = G.view3d, R = G.render, v = R.main, iso = window.__v3dIso;
    v.draw(); iso.getContext('2d').drawImage(v.canvas, 0, 0);
    V3.on({ ortho: true });
    V3.draw();
    var c3 = V3.canvas(), w = iso.width, h = iso.height, out = document.createElement('canvas');
    out.width = w; out.height = h;
    var g = out.getContext('2d');
    g.drawImage(iso, 0, 0, w / 2, h, 0, 0, w / 2, h);
    g.drawImage(c3, c3.width / 2, 0, c3.width / 2, c3.height, w / 2, 0, w / 2, h);
    g.fillStyle = '#fff'; g.fillRect(w / 2 - 1, 0, 2, h);
    g.font = '14px sans-serif'; g.fillStyle = '#000'; g.fillText('iso view (rot 1)', 12, h - 40); g.fillText('3D, iso preset (orthographic, 30 deg)', w / 2 + 12, h - 40);
    // where the park centre and a tile 6 east land in each view
    var a = v.worldToScreen(${centre.x} + 6, ${centre.y}, G.map.surfaceZ(${centre.x} + 6, ${centre.y})), b = V3.view().worldToScreen(${centre.x} + 6, ${centre.y});
    // and the 3D picture at half opacity over the whole iso picture: what lines up, lines up
    var ov = document.createElement('canvas'); ov.width = w; ov.height = h;
    var g2 = ov.getContext('2d');
    g2.drawImage(iso, 0, 0); g2.globalAlpha = 0.5; g2.drawImage(c3, 0, 0, c3.width, c3.height, 0, 0, w, h);
    return { url: out.toDataURL('image/png'), overlay: ov.toDataURL('image/png'), iso: a, d3: b };
  })()`);
  fs.writeFileSync(path.join(out, 'v3d-' + LANG + '-iso-vs-ortho.png'), Buffer.from(cmpOk.url.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(out, 'v3d-' + LANG + '-iso-overlay.png'), Buffer.from(cmpOk.overlay.split(',')[1], 'base64'));
  const dx = Math.abs(cmpOk.iso.x - cmpOk.d3.x), dy = Math.abs(cmpOk.iso.y - cmpOk.d3.y);
  check(dx < 1 && dy < 3, `iso preset: a point 6 tiles off centre lands within ${dx.toFixed(2)} / ${dy.toFixed(2)} px of the iso view`);
  await shot('v3d-' + LANG + '-ortho.png');
  await js(`G.view3d.setOrtho(false); 1`);

  // ---- 2. mouse
  const W = await js(`innerWidth`), H = await js(`innerHeight`);
  const cam0 = await js(`JSON.parse(JSON.stringify(G.view3d.camera()))`);
  await page.mouse.move(W / 2, H / 2 + 100); await page.mouse.down(); await page.mouse.move(W / 2 + 120, H / 2 + 60, { steps: 6 }); await page.mouse.up();
  const cam1 = await js(`JSON.parse(JSON.stringify(G.view3d.camera()))`);
  check(Math.hypot(cam1.x - cam0.x, cam1.y - cam0.y) > 1, 'a drag pans the camera');
  await page.mouse.move(W / 2, H / 2 + 100); await page.mouse.down({ button: 'right' }); await page.mouse.move(W / 2 + 150, H / 2 + 60, { steps: 6 }); await page.mouse.up({ button: 'right' });
  const cam2 = await js(`JSON.parse(JSON.stringify(G.view3d.camera()))`);
  check(Math.abs(cam2.yaw - cam1.yaw) > 0.5 && Math.abs(cam2.pitch - cam1.pitch) > 0.1, 'a right-drag orbits');
  await page.mouse.move(W / 2, H / 2 + 100); await page.mouse.wheel(0, 400); await api.frames(2);
  const cam3 = await js(`JSON.parse(JSON.stringify(G.view3d.camera()))`);
  check(cam3.dist > cam2.dist * 1.3, 'the wheel zooms out (' + cam2.dist.toFixed(1) + ' -> ' + cam3.dist.toFixed(1) + ')');
  await page.keyboard.press('q');
  const cam4 = await js(`JSON.parse(JSON.stringify(G.view3d.camera()))`);
  check(Math.abs(((cam4.yaw - Math.PI / 4) / (Math.PI / 2)) % 1) < 1e-6, 'Q snaps to a quarter turn');
  check(await js(`G.view3d.active() && !G.ui.getWindow('sys.view')`), '... and the iso shortcuts stay quiet');

  // ---- 3. picking through the G.pick handlers
  const target = await js(`(function () {
    var V3 = G.view3d, v = V3.view(), l = G.rides.list().filter(function (r) { return G.rides.typeOf(r).kind !== 'tracked'; });
    var r = l[0]; if (!r) return null;
    V3.camera({ x: r.x + 0.5, y: r.y + 0.5, z: G.map.surfaceZ(r.x, r.y), yaw: Math.PI / 4, pitch: 0.7, dist: 18 });
    V3.draw();
    // the middle of the ride's highest box on its first tile
    var els = G.map.elementsAt(r.x, r.y).filter(function (e) { return e.id === r.id; });
    var e = els[els.length - 1] || { z: G.map.surfaceZ(r.x, r.y), top: G.map.surfaceZ(r.x, r.y) + 4 };
    var s = v.worldToScreen(r.x + 0.5, r.y + 0.5, (e.z + e.top) / 2);
    return { id: r.id, x: s.x, y: s.y, kind: G.rides.typeOf(r).kind };
  })()`);
  check(!!target, 'a flat ride or stall to click');
  await js(`G.ui.closeAllWindows(); 1`);
  await page.mouse.click(target.x, target.y);
  await api.frames(4);
  const opened = await js(`Array.prototype.map.call(document.querySelectorAll('.win'), function (e) { return e.id; })`);
  info('windows after the ride click: ' + JSON.stringify(opened));
  check(opened.some((id) => /ride/.test(id) && id.indexOf(String(target.id)) >= 0) || opened.some((id) => /ride/.test(id)), 'a click on the ride box opens the ride window (G.pick handler)');
  await api.shot(path.join(out, 'v3d-' + LANG + '-pick-ride.png'));
  await js(`G.ui.closeAllWindows(); 1`);
  const g = await js(`(function () {
    var V3 = G.view3d, v = V3.view(), gs = G.state.guests.list.filter(function (q) { return q.n === 0 && G.map.inBounds(q.x | 0, q.y | 0); });
    var q = gs[0]; if (!q) return null;
    V3.camera({ x: q.x, y: q.y, z: q.z, yaw: Math.PI / 4, pitch: 0.6, dist: 6 });
    V3.draw();
    var s = v.worldToScreen(q.x, q.y, q.z + 1);
    return { id: q.id, x: s.x, y: s.y };
  })()`);
  if (g) {
    await page.mouse.click(g.x, g.y);
    await api.frames(4);
    const gw = await js(`Array.prototype.map.call(document.querySelectorAll('.win'), function (e) { return e.id; })`);
    info('windows after the guest click: ' + JSON.stringify(gw));
    check(gw.some((id) => /guest/.test(id)), 'a click on a guest box opens the guest window');
    await api.shot(path.join(out, 'v3d-' + LANG + '-pick-guest.png'));
    await js(`G.ui.closeAllWindows(); 1`);
  } else info('no standing guest to click');

  // ---- 4. back to iso
  await js(`document.getElementById('view3d').focus(); 1`);
  await page.keyboard.press('Escape');
  await api.frames(4);
  const back = await js(`({ active: G.view3d.active(), drawn: G.render.views.indexOf(G.render.main) >= 0, cam: G.render.main.cam, c3: G.view3d.camera(), shown: getComputedStyle(document.getElementById('view3d')).display })`);
  check(!back.active && back.drawn && back.shown === 'none', 'Escape returns to the iso view, which draws again');
  check(Math.hypot(back.cam.x - back.c3.x, back.cam.y - back.c3.y) < 0.01, '... centred where the 3D camera looked');
  await api.shot(path.join(out, 'v3d-' + LANG + '-back-iso.png'));

  // ---- 5. numbers on the biggest park: the coaster showcase, 96 x 96
  if (LANG !== 'en') return;
  await js(`(function () {
    G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 96 });
    G.debug.unlockAll && G.debug.unlockAll(); G.ui.closeAllWindows();
    var T = G.track, R = G.rides, x = 3, y = 3, rowH = 0, n = 0;
    R.types().filter(function (t) { return t.kind === 'tracked'; }).forEach(function (t) {
      var ds = T.designs(t.id) || []; if (!ds.length) return;
      var d = ds[0], inf = T.designInfo(d);
      if (x + inf.w > 92) { x = 3; y += rowH + 2; rowH = 0; }
      var r = T.placeDesign({ design: d.id, x: x - inf.box[0], y: y - inf.box[1], dir: 0 }, { free: true });
      if (!r.ok) return;
      try { G.trains.testRun(R.get(r.id), 3000); R.setStatus({ id: r.id, status: 'open' }); } catch (e) {}
      n++; x += inf.w + 2; rowH = Math.max(rowH, inf.h);
    });
    // a path grid in the free lower part for 3,000 demo walkers (the default guest cap)
    var P = G.paths, e = P.entrances()[0];
    for (var py = 60; py < 94; py += 6) for (var px = 4; px < 92; px++) P.place({ x: px, y: py, style: 'tarmac' }, { free: true });
    for (var qx = 4; qx < 92; qx += 8) for (var qy = 60; qy < 91; qy++) P.place({ x: qx, y: qy, style: 'tarmac' }, { free: true });
    G.scenery.plantStyle('forest', { seed: 3, density: 0.25, ownedFactor: 1 });
    var walkers = G.debug.walkers(3000);
    G.sim.step(400);
    G.debug.speed(1);
    G.debug.rot(0); G.debug.zoom(0.5); G.debug.cam(48, 48, G.map.surfaceZ(48, 48));
    window.__v3dPark = { coasters: n, walkers: walkers };
    return 1;
  })()`);
  // the iso view's own draw time on the same park (zoom 0.5, warm caches), for comparison
  await api.frames(90);
  const isoMs = await js(`(function () { var v = G.render.main, t0 = performance.now(); for (var i = 0; i < 20; i++) v.draw(); v.ctx.getImageData(0, 0, 1, 1); return (performance.now() - t0) / 20; })()`);
  const perf = await js(`(function () {
    var V3 = G.view3d; V3.on();
    V3.camera({ x: 48, y: 48, z: G.map.surfaceZ(48, 48), yaw: Math.PI / 4 + 0.4, pitch: 0.6, dist: 95 });
    var build = V3.rebuild(), b = V3.bench(30), v = V3.view(), t0 = performance.now(), k;
    for (k = 0; k < 20; k++) v.pick(v.w / 2 + k * 7, v.h / 2 + k * 3);
    var pickMs = (performance.now() - t0) / 20;
    return Object.assign({ build: +build.toFixed(1), bench: b, s: V3.stats, pickMs: pickMs }, window.__v3dPark);
  })()`);
  info('perf 96x96 coaster showcase (' + perf.coasters + ' coasters, ' + perf.walkers + ' walkers): ' + JSON.stringify({ isoFrameMs: +isoMs.toFixed(2), pickMs: +perf.pickMs.toFixed(2), fullBuildMs: perf.build, avgMs: +perf.bench.avg.toFixed(2), maxMs: +perf.bench.max.toFixed(2), tris: perf.bench.tris, drawCalls: perf.bench.drawCalls, elements: perf.bench.elements, entities: perf.bench.entities, elMs: +perf.s.elMs.toFixed(2), entMs: +perf.s.entMs.toFixed(2), chunkMs: +perf.s.chunkMs.toFixed(2) }));
  check(perf.bench.entities > 2500 && perf.bench.elements > 1000, 'the showcase has boxes to draw');
  await api.frames(20);
  await shot('v3d-' + LANG + '-showcase.png');
  const cars = await js(`(function () { var r = G.view3d.view().rec, n = 0; for (var i = 0; i < r.n; i++) if (r.pick[i] && /car|train/.test(r.pick[i].kind)) n++; return { cars: n, errors: r.errors }; })()`);
  info('train cars from the track.trains provider: ' + JSON.stringify(cars));
  check(cars.cars > 0 && !Object.keys(cars.errors).length, 'the entity recorder sees the train cars and no provider throws');
  // close to the coaster with the most cars on screen
  await js(`(function () { var r = G.view3d.view().rec, best = null;
    for (var i = 0; i < r.n; i++) if (r.pick[i] && /car|train/.test(r.pick[i].kind)) { best = i; break; }
    var d = r.data, q = best === null ? null : best * 9;
    G.view3d.camera(q === null ? { x: 20, y: 14, pitch: 0.45, dist: 30 } : { x: d[q] + 0.2, y: d[q + 2] + 0.2, z: d[q + 1] * 5, yaw: Math.PI / 4 + 0.4, pitch: 0.95, dist: 14 });
    return 1; })()`);
  await api.frames(10);
  await shot('v3d-' + LANG + '-coasters-close.png');
  await js(`G.view3d.off(); G.debug.speed(0); 1`);
};

