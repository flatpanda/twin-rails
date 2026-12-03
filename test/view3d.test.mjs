// view3d: the true-3D spike (track K-3D-SPIKE, src/78-view3d.ui.js), the
// parts that need no GPU. Terrain chunk meshes follow the sim's own height
// function (same triangle split as M.surfaceZ, upward top faces, cliffs and
// the map-edge skirt, water planes); element boxes cover what is above
// ground; the orthographic "iso preset" camera reproduces the iso view's
// projection of the ground exactly and its heights within 2 %; screen ->
// tile -> screen and pick round trips hold; the entity recorder replays
// providers. The WebGL half is checked in the browser (tools/ui-view3d.mjs).
import { loadArt } from './skins.test.mjs';

export default async function (G0, t) {
  const { G, errors } = loadArt(['78-view3d.ui.js']);
  t.deepEq(errors, [], 'the drawing files and 78-view3d load');
  const V3 = G.view3d, M = G.map;
  t.ok(V3 && typeof V3.buildChunk === 'function', 'G.view3d is there');
  t.eq(G.prefs.get('dev.view3d'), false, 'the 3D view is off unless the dev preference says so');

  // ---- terrain on a generated (hilly) map
  G.newGame({ seed: 20260315, mapSize: 64 });
  let slopes = 0;
  for (let i = 0; i < M.W * M.H; i++) if (M.slope[i]) slopes++;
  t.ok(slopes > 50, 'the generated map has slopes (' + slopes + ')');
  let area = 0, bad = 0, down = 0, cliffs = 0, unit = 0;
  for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
    const m = V3.buildChunk(cx, cy), a = m.terrain;
    t.eq(a.length % 27, 0, 'whole triangles');
    for (let o = 0; o < a.length; o += 27) {
      const nx = a[o + 3], ny = a[o + 4], nz = a[o + 5];
      if (Math.abs(Math.hypot(nx, ny, nz) - 1) > 1e-4) unit++;
      if (Math.abs(ny) < 1e-6) { cliffs++; continue; }
      if (ny < 0) { down++; continue; }
      const ax = a[o], az = a[o + 2], bx = a[o + 9], bz = a[o + 11], qx = a[o + 18], qz = a[o + 20];
      area += Math.abs((bx - ax) * (qz - az) - (qx - ax) * (bz - az)) / 2;
      // the triangle's height at its centroid is the sim's ground height there
      const gx = (ax + bx + qx) / 3, gz = (az + bz + qz) / 3, gy = (a[o + 1] + a[o + 10] + a[o + 19]) / 3;
      if (Math.abs(gy * 5 - M.surfaceZ(gx, gz)) > 1e-3) bad++;
    }
  }
  t.eq(unit, 0, 'normals are unit length');
  t.eq(down, 0, 'every top face winds upwards');
  t.ok(Math.abs(area - 64 * 64) < 1e-3, 'the top faces cover each tile once (area ' + area.toFixed(3) + ')');
  t.eq(bad, 0, 'top faces follow M.surfaceZ (the same diagonal as M.splitDiag)');
  t.ok(cliffs > 0, 'cliff faces and the map-edge skirt (' + cliffs + ' triangles)');

  // ---- a flat map: exact counts, water, elements, picking
  G.newGame({ seed: 5, sandbox: true, generator: G.mapgen.flat, mapSize: 64 });
  const z0 = M.base[0];
  const c00 = V3.buildChunk(0, 0);
  // 16 x 16 tiles x 2 triangles, plus the skirt along the two map edges of chunk (0, 0) when the land is raised
  const skirt = z0 > 0 ? 2 * 16 * 2 : 0;
  t.eq(c00.terrain.length / 27, 512 + skirt, 'flat chunk: two triangles a tile plus the skirt');
  t.eq(c00.water.length, 0, 'no water');
  for (let y = 4; y < 6; y++) for (let x = 4; x < 7; x++) M.water[y * M.W + x] = z0 + 2;
  t.eq(V3.buildChunk(0, 0).water.length / 27, 12, 'water: a quad per wet tile');
  for (let y = 4; y < 6; y++) for (let x = 4; x < 7; x++) M.water[y * M.W + x] = 0;
  // one raised tile: four cliff faces (two triangles each)
  M.base[20 * M.W + 20] = z0 + 4;
  const c11 = V3.buildChunk(1, 1);
  t.eq(c11.terrain.length / 27, 512 + 8, 'a raised tile adds four cliff faces');
  M.base[20 * M.W + 20] = z0;

  // elements: what is above ground becomes a box
  const path = M.addElement(30, 30, { t: 'path', z: z0, top: z0 + 1 });
  M.addElement(31, 30, { t: 'path', z: z0 - 6, top: z0 - 2 });   // a tunnel: not drawn
  const els = V3.buildElements();
  let want = 0;
  M.forEachElement((el, x, y) => { if (el.top > M.base[y * M.W + x]) want++; });
  t.eq(els.n, want, 'one box per element above the ground (' + want + ')');
  const at = els.pick.findIndex((p) => p.el === path);
  t.ok(at >= 0, 'the path has a box');
  t.ok(els.pick.every((p) => p.el.top > z0 - 2 || p.el.z >= z0), 'no box for the tunnel');
  t.eq(V3.catOf(path), 'path', 'boxes are coloured by view category');

  // ---- maths
  const cam = V3.makeCamera({ x: 32, y: 32, z: z0, dist: 25 });
  const vp = V3.viewProj(cam, 800, 600), inv = V3.mat.invert(vp), id = V3.mat.mul(vp, inv);
  let off = 0;
  for (let i = 0; i < 16; i++) off = Math.max(off, Math.abs(id[i] - (i % 5 === 0 ? 1 : 0)));
  t.ok(off < 1e-4, 'invert(vp) * vp = I (' + off.toExponential(1) + ')');
  t.ok(V3.slab([0, 5, 0], [0, -1, 0], [-1, 0, -1], [2, 1, 2]) === 4, 'ray-box slab test');
  t.eq(V3.slab([0, 5, 0], [1, 0, 0], [-1, 0, -1], [2, 1, 2]), -1, 'a ray that misses');

  // the iso preset: an orthographic camera at the iso view's angle and scale
  for (let rot = 0; rot < 4; rot++) for (const zoom of [0.5, 1, 2]) {
    const c = V3.makeCamera({ x: 32, y: 32, z: z0, yaw: V3.yawOfRot(rot), pitch: V3.ISO_PITCH, ortho: true, scale: 32 * Math.SQRT2 * zoom });
    const m = V3.viewProj(c, 1000, 800), I = G.iso;
    let err = 0;
    for (const [x, y] of [[35, 30], [28, 40], [32.5, 31.25], [40, 40]]) {
      const p = V3.project(m, 1000, 800, x, y, z0);
      const lx = (I.u(x, y, rot) - I.v(x, y, rot) - (I.u(32, 32, rot) - I.v(32, 32, rot))) * 32 * zoom;
      const ly = (I.u(x, y, rot) + I.v(x, y, rot) - (I.u(32, 32, rot) + I.v(32, 32, rot))) * 16 * zoom;
      err = Math.max(err, Math.abs(p.x - 500 - lx), Math.abs(p.y - 400 - ly));
    }
    t.ok(err < 1e-2, 'iso preset rot ' + rot + ' zoom ' + zoom + ': the ground lands where the iso view puts it (' + err.toExponential(1) + ' px)');
  }
  {
    const c = V3.makeCamera({ x: 32, y: 32, z: z0, yaw: V3.yawOfRot(0), pitch: V3.ISO_PITCH, ortho: true, scale: 32 * Math.SQRT2 });
    const m = V3.viewProj(c, 1000, 800);
    const a = V3.project(m, 1000, 800, 32, 32, z0), b = V3.project(m, 1000, 800, 32, 32, z0 + 10);
    const ratio = (a.y - b.y) / 80;   // the iso view: 8 px per zu
    t.ok(Math.abs(ratio - 0.9798) < 0.001, 'heights: 3D (1 tile = 5 zu at 30 degrees) shows ' + (ratio * 100).toFixed(2) + ' % of the iso view\'s 8 px per zu');
  }

  // round trips on the flat map, perspective camera
  const view = new V3.View3D(800, 600);
  view.centerOn(32, 32, z0);
  view.cam.yaw = V3.yawOfRot(1); view.cam.pitch = 0.7; view.cam.dist = 30;
  let miss = 0, n = 0;
  for (let y = 22; y < 42; y += 2) for (let x = 22; x < 42; x += 2) {
    const s = view.worldToScreen(x + 0.3, y + 0.6, z0);
    if (!s || s.x < 0 || s.y < 0 || s.x > 800 || s.y > 600) continue;
    n++;
    const h = view.screenToTile(s.x, s.y);
    if (!h || h.x !== x || h.y !== y || Math.abs(h.fx - 0.3) > 0.01 || Math.abs(h.fy - 0.6) > 0.01) miss++;
  }
  t.ok(n > 60, 'round trip sample: ' + n + ' tiles on screen');
  t.eq(miss, 0, 'screenToTile(worldToScreen(p)) = p');
  const pl = view.screenToPlane(400, 300, z0 + 10);
  t.ok(pl && pl.inMap && Math.abs(pl.z - (z0 + 10)) < 1e-9, 'screenToPlane meets the plane');
  // pick: the path's box, from the screen point over its middle
  view.elements = els;
  const sp = view.worldToScreen(30.5, 30.5, z0 + 0.5);
  const hit = view.pick(sp.x, sp.y);
  t.ok(hit && hit.type === 'element' && hit.el === path, 'pick finds the element box under the pointer');
  t.eq(hit.tile && hit.tile.x, 30, '... with the tile under it');
  const sg = view.worldToScreen(36.5, 27.5, z0);
  t.eq(view.pick(sg.x, sg.y).type, 'tile', 'empty ground picks as a tile');

  // entity recorder: providers registered after this file are seen
  G.render.registerEntityProvider('test3d', (v) => { v.addSprite(v.sprite('k', () => null), 10.5, 11.5, z0, 'guest', 7); v.addSpriteSorted(null, 12, 12, z0, 12, 12, z0, 'ride.car', 9); });
  t.ok(V3.providers().includes('test3d'), 'the provider registry is mirrored');
  const rec = new V3.Recorder().collect();
  const mine = rec.pick.filter((p) => p && (p.id === 7 || p.id === 9));
  t.eq(mine.length, 2, 'the recorder keeps entity kinds and ids');
  view.rec = rec;
  const sgst = view.worldToScreen(10.5, 11.5, z0 + 1);
  const ph = view.pick(sgst.x, sgst.y);
  t.ok(ph && ph.type === 'entity' && ph.kind === 'guest' && ph.id === 7, 'pick finds an entity box');

  // iso camera -> 3D camera
  const iso = { cam: { x: 20, y: 25, z: z0 }, rot: 2, zoom: 1 };
  view.fromIso(iso, true);
  t.deepEq([view.cam.x, view.cam.y, view.cam.ortho], [20, 25, true], 'fromIso takes the centre');
  t.ok(Math.abs(view.cam.yaw - V3.yawOfRot(2)) < 1e-9 && Math.abs(view.cam.pitch - V3.ISO_PITCH) < 1e-9, '... the rotation and the iso angle');
}
