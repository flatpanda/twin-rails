// The ground of the Classic art skin (track K-CL-TERRAIN), a --pw script
// for tools/shot.mjs:
//   node tools/shot.mjs --size 1280x720 --pw tools/ui-classic-terrain.mjs
// Builds a test ground on a flat sandbox map: every surface id on a small
// pyramid (every slope shape, both diagonals), a raised block per cliff
// type, a lake with sloped and cliffed shores, a map-edge cut and land the
// park does not own behind the park fence. Draws it flat, then classic
// (switched at runtime with G.skins.set), then flat again, at zoom 0.5, 1
// and 2 in two rotations (.tmp/shots/uct-<skin>-z<zoom>-r<rot>.png), and two
// frames of the water (uct-water-f0.png, -f1.png).
// Checks: classic answers the terrain natively (paintTile, water, fence,
// every surface and cliff id), its terrain sprites are made, nothing shows
// the missing-art magenta, classic differs from flat, the water moves (two
// frames differ), and flat drawn again after classic is the same picture as
// flat before it (up to the run-to-run noise of a few levels).
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.env.UCT_OUT || '.tmp/shots';

export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const out = path.resolve(api.root, OUT);
  fs.mkdirSync(out, { recursive: true });
  const check = (cond, msg) => { if (!cond) throw new Error('ui-classic-terrain: ' + msg); console.log('[ui-classic-terrain] ok  ' + msg); };

  const info = await js(`(function () {
    G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 64 });
    G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair');
    var M = G.map, W = M.W, H = M.H, STEP = G.C.LAND_STEP, z0 = M.base[32 * W + 32];
    function shape(x, y, hf) {
      var s = M.shapeFromCorners(hf(x, y), hf(x + 1, y), hf(x + 1, y + 1), hf(x, y + 1));
      if (s) M.setShape(x, y, s.base, s.slope, { force: true, ignoreOwnership: true });
      return !!s;
    }
    var bad = 0;
    M.batch(function () {
      // every surface on a Chebyshev pyramid two steps high (corner apex), 5 x 5 tiles
      var n = M.surfaceTypes.length;
      for (var s = 0; s < n; s++) {
        var px = 4 + (s % 5) * 7, py = 4 + Math.floor(s / 5) * 7;
        var hf = function (cx, cy) { return z0 + STEP * Math.max(0, 2 - Math.max(Math.abs(cx - px - 2), Math.abs(cy - py - 2))); };
        for (var ty = py; ty < py + 5; ty++) for (var tx = px; tx < px + 5; tx++) {
          if (!shape(tx, ty, hf)) bad++;
          M.surf[ty * W + tx] = s;
        }
      }
      // a raised block per cliff type, three steps up, with a sloped rim on its back
      for (var e = 0; e < M.edgeTypes.length; e++) {
        var bx = 4 + e * 7, by = 20;
        for (var y = by; y < by + 4; y++) for (var x = bx; x < bx + 4; x++) {
          M.setShape(x, y, z0 + 3 * STEP, 0, { force: true, ignoreOwnership: true });
          M.edge[y * W + x] = e; M.surf[y * W + x] = e % 2 ? 4 : 0;
        }
      }
      // a lake: a bowl two steps deep, water at the old ground level; the near side cut by a cliff
      var lx0 = 6, ly0 = 30, lx1 = 26, ly1 = 44;
      var bowl = function (cx, cy) {
        var d = Math.min(cx - lx0, lx1 - cx, cy - ly0, ly1 - cy);
        return z0 - STEP * Math.max(0, Math.min(2, d));
      };
      for (var y2 = ly0; y2 < ly1; y2++) for (var x2 = lx0; x2 < lx1; x2++) {
        if (!shape(x2, y2, bowl)) bad++;
        M.surf[y2 * W + x2] = 2;
      }
      for (var y3 = ly0 + 4; y3 < ly0 + 8; y3++) for (var x3 = lx0 + 14; x3 < lx0 + 17; x3++) {
        M.setShape(x3, y3, z0 + 2 * STEP, 0, { force: true, ignoreOwnership: true });
        M.edge[y3 * W + x3] = 1; M.surf[y3 * W + x3] = 4;
      }
      for (var y4 = ly0; y4 < ly1; y4++) for (var x4 = lx0; x4 < lx1; x4++) {
        var i4 = y4 * W + x4;
        if (M.base[i4] < z0) M.water[i4] = z0;
      }
      // land the park does not own (the fence runs along it)
      for (var y5 = 0; y5 < H; y5++) for (var x5 = 44; x5 < W; x5++) M.own[y5 * W + x5] = 2;
      M.changed(0, 0, W - 1, H - 1, true, true);
    });
    return { z0: z0, bad: bad, surfaces: M.surfaceTypes.length, edges: M.edgeTypes.length };
  })()`);
  check(info.bad === 0, 'the test ground is built (' + info.surfaces + ' surfaces, ' + info.edges + ' cliff types)');

  // the page side: one frame drawn complete from empty caches at a fixed time and random source
  await js(`(function () {
    window.__uct = function (t) {
      var P = G.platform, now = P.now, rnd = Math.random, s = 12345, R = G.render, v = R.main;
      P.now = function () { return t; };
      Math.random = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
      try {
        R.time = t; R.simTime = G.state.clock.tick; R.ambient.tint = null; R.ambient.rain = 0;
        for (var n = 0; n < 3; n++) { G.sprites.clear(); R.flushTerrain(); v.draw(); }
        return v.canvas.toDataURL('image/png');
      } finally { P.now = now; Math.random = rnd; }
    };
    window.__uctKeep = {};
    // differing pixels and the largest channel difference between the picture now and a kept one
    window.__uctCmp = function (name, keep) {
      var d = __uctPix(), o = __uctKeep[name], n = 0, mx = 0;
      if (keep) { __uctKeep[name] = d; return null; }
      if (!o || o.length !== d.length) return { n: -1, max: 255 };
      var w = G.render.main.canvas.width, bx0 = 1e9, by0 = 1e9, bx1 = -1, by1 = -1, big = 0, last = -1;
      for (var i = 0; i < d.length; i++) {
        var e = Math.abs(d[i] - o[i]);
        if (e > 4 && (i >> 2) !== last) { big++; last = i >> 2; }
        if (e) { n++; if (e > mx) mx = e; var p = i >> 2, x = p % w, y = (p - x) / w; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
      }
      if (n && window.__uctDiff) {
        var c = document.createElement('canvas'); c.width = w; c.height = d.length / 4 / w; var x2 = c.getContext('2d'), D = x2.createImageData(c.width, c.height);
        for (var j = 0; j < d.length; j += 4) { var dd = Math.abs(d[j] - o[j]) + Math.abs(d[j + 1] - o[j + 1]) + Math.abs(d[j + 2] - o[j + 2]); D.data[j] = dd ? 255 : d[j] >> 2; D.data[j + 1] = dd ? 0 : d[j + 1] >> 2; D.data[j + 2] = dd ? 255 : d[j + 2] >> 2; D.data[j + 3] = 255; }
        x2.putImageData(D, 0, 0); window.__uctDiff[name] = c.toDataURL('image/png');
      }
      return { n: n, max: mx, big: big, box: [bx0, by0, bx1, by1] };
    };
    window.__uctPix = function () { var v = G.render.main, c = v.canvas; return v.ctx.getImageData(0, 0, c.width, c.height).data; };
    window.__uctMagenta = function () { var d = __uctPix(), n = 0; for (var i = 0; i < d.length; i += 4) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) n++; return n; };
    return 1;
  })()`);
  const save = (name, url) => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  const views = [[0.5, 0], [1, 0], [1, 1], [2, 0], [2, 3]];
  let first = true, worst = 0;
  const draw = async (skin) => {
    const pics = {};
    // (flat's moving water is left out of the flat pictures: its glints differ from one draw to the next
    // even without a skin switch, so the before / after comparison looks at the cells and what stands on them)
    await js(`G.skins.set('${skin}'); G.render.water.alpha = ${skin === 'flat' ? 0 : 1}; G.skins.touch(); 1`);
    for (const [z, r] of views) {
      await js(`G.debug.zoom(${z}); G.debug.rot(${r}); G.debug.cam(${z === 2 ? 16 : 22}, ${z === 2 ? 34 : 28}, ${info.z0}); 1`);
      const url = await js(`__uct(1000000)`);
      pics[z + '-' + r] = url;
      save(`uct-${skin}${skin === "flat" && !first ? "-again" : ""}-z${z}-r${r}`, url);
      if (skin === 'flat') {
        const c = await js(`__uctCmp('${z}-${r}', ${first})`);
        if (c) { console.log(`[ui-classic-terrain] flat again z${z} r${r}: ${c.n} px differ, max ${c.max} in ${c.box}, ${c.big} px by more than 4`); worst = Math.max(worst, c.big); }
      }
      if (skin === 'classic') check((await js(`__uctMagenta()`)) === 0, `classic z${z} r${r}: no missing-art magenta`);
    }
    return pics;
  };

  const flat1 = await draw('flat');
  first = false;
  const classic = await draw('classic');
  const nat = await js(`(function () {
    var S = G.skins, M = G.map, bad = [];
    [['terrain', 'paintTile'], ['terrain', 'background'], ['terrain.water', 'paint'], ['terrain.fence', 'sprite'], ['minimap', 'surf']].forEach(function (p) {
      if (S.source(p[0], p[1]) !== 'native') bad.push(p.join(':'));
    });
    M.surfaceTypes.forEach(function (d, id) { if (S.source('terrain.surfaces', id) !== 'native') bad.push('surface ' + id); });
    M.edgeTypes.forEach(function (d, id) { if (S.source('terrain.edges', id) !== 'native') bad.push('edge ' + id); });
    return { bad: bad, stats: G.classic.terrain.stats() };
  })()`);
  check(nat.bad.length === 0, 'classic answers the ground natively ' + JSON.stringify(nat.bad));
  check(nat.stats.sprites > 20, 'classic terrain sprites are made (' + nat.stats.sprites + ', ' + nat.stats.px + ' px)');
  check(Object.keys(classic).every((k) => classic[k] !== flat1[k]), 'classic looks different from flat in every view');

  // the water moves: two frames of the animation differ, inside the lake only
  await js(`G.debug.zoom(1); G.debug.rot(0); G.debug.cam(16, 37, ${info.z0}); 1`);
  const w0 = await js(`__uct(1000000)`);
  const w1 = await js(`__uct(1000000 + 200)`);
  save('uct-water-f0', w0); save('uct-water-f1', w1);
  const wst = await js(`(function () { var a = G.render.waterStats(), f = G.render.waterFrame(); return { cells: a.cells, tiles: a.tiles, frame: f }; })()`);
  check(w0 !== w1, 'the water moves between frames (frame ' + wst.frame + ', ' + wst.cells + ' cells, ' + wst.tiles + ' water tiles)');

  if (process.env.UCT_DIFF) await js(`window.__uctDiff = {}; 1`);
  const flat2 = await draw('flat');
  if (process.env.UCT_DIFF) { const dd = await js(`window.__uctDiff`); for (const k in dd) save('uct-flat-diff-' + k, dd[k]); }
  // (edge pixels of sprites and cells differ a little from one draw to the next, see tools/skin-shots.mjs:
  // by at most 4 levels, and a few dozen anti-aliased edge pixels by more)
  check(worst <= 100, 'flat after classic is the same picture as flat before it (at most ' + worst + ' edge px by more than 4 levels)');
  void flat2;
  await js(`G.render.water.alpha = 1; G.skins.touch(); 1`);
  console.log('[ui-classic-terrain] pictures in ' + out);
};
