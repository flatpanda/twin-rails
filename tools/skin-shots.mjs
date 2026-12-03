// The art-skin screenshot matrix (track K-ART-SEAM, a --pw script for tools/shot.mjs):
//   node tools/shot.mjs --size 1280x720 --pw tools/skin-shots.mjs
//   SKS_OUT=.tmp/sks/after SKS_REF=.tmp/sks/before node tools/shot.mjs --size 1280x720 --strict --pw tools/skin-shots.mjs
//   node tools/shot.mjs --url file:///abs/old/index.html --pw tools/skin-shots.mjs   (an older build, for the "before" set)
// Renders the main view of several parks (a built showcase with every flat
// ride, stall and tracked type, management parks and classic scenarios) at
// every zoom and rotation, plus the underground view, a storm (tint and
// rain), a sheet of people and a contact sheet of ride previews and scenery
// thumbnails. Every picture is drawn with the clock and Math.random fixed and
// outside a budgeted frame (no stand-ins) from empty caches, so the same
// build gives the same pixels. Writes <SKS_OUT>/<name>.png (default .tmp/sks/cur). With SKS_REF
// the pictures are compared with the PNGs of that directory: differing
// pixels and the largest channel difference per picture, a diff picture
// <name>.diff.png where they differ; with --strict any difference fails.
// SKS_TOL=<n>: differences of at most n per channel count as noise (reported,
// not failed). Measured noise of one build from run to run (headless
// Chromium; it depends on what the page drew before, so compare full runs):
// a few pictures differ, by at most 4 per channel, in edge pixels of
// sprites and terrain cells.
// SKS_SKIN=<id> switches the art skin (G.skins.set) before drawing;
// SKS_ONLY=<scene,...> limits the scenes; SKS_QUICK=1 takes zoom 1 only.
// Every picture is also searched for the missing-art magenta (#ff00ff, the
// placeholder of G.skins): any such pixel fails the run, in every skin.
import fs from 'node:fs';
import path from 'node:path';

export default async (page, api) => {
  const out = path.resolve(api.root, process.env.SKS_OUT || '.tmp/sks/cur');
  const ref = process.env.SKS_REF ? path.resolve(api.root, process.env.SKS_REF) : null;
  const only = (process.env.SKS_ONLY || '').split(',').filter(Boolean);
  const quick = !!process.env.SKS_QUICK;
  const skin = process.env.SKS_SKIN || '';
  const tol = Number(process.env.SKS_TOL || 0);
  fs.mkdirSync(out, { recursive: true });
  const js = (c) => api.evalJs(c);
  const results = [];

  // The page side: a frozen clock and random source while a picture is drawn.
  await js(`(function () {
    window.__sks = {
      freeze: function (fn) {
        var P = G.platform, now = P.now, rnd = Math.random, s = 12345;
        P.now = function () { return 1000000; };
        Math.random = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
        try { return fn(); } finally { P.now = now; Math.random = rnd; }
      },
      // draw the main view once, complete (no budget, no stand-ins)
      // (ambient: the weather module only writes it when the weather changes, so it is set here)
      view: function (tint, rain) {
        return __sks.freeze(function () {
          var R = G.render, v = R.main;
          R.time = 1000000; R.simTime = G.state ? G.state.clock.tick : 0;
          R.ambient.tint = tint || null; R.ambient.rain = rain || 0;
          // empty caches, three times: the first picture drawn after the game's own
          // frames differs from the next ones in a few edge pixels, the
          // following ones are the same from run to run
          for (var n = 0; n < 3; n++) { G.sprites.clear(); R.flushTerrain(); v.draw(); }
          return v.canvas.toDataURL('image/png');
        });
      },
      canvas: function (cv) { return cv.toDataURL('image/png'); },
      // pixels of the missing-art magenta in a picture (data URL)
      magenta: function (u) {
        return new Promise(function (res, rej) {
          var im = new Image();
          im.onload = function () {
            var c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
            var x = c.getContext('2d'); x.drawImage(im, 0, 0);
            var d = x.getImageData(0, 0, c.width, c.height).data, n = 0;
            for (var i = 0; i < d.length; i += 4) if (d[i] > 245 && d[i + 1] < 10 && d[i + 2] > 245 && d[i + 3] > 200) n++;
            res(n);
          };
          im.onerror = rej; im.src = u;
        });
      },
      // compare the current picture (data URL) with a reference PNG (data URL)
      compare: function (a, b) {
        function load(u) { return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = u; }); }
        return Promise.all([load(a), load(b)]).then(function (ims) {
          var w = ims[0].width, h = ims[0].height;
          if (ims[1].width !== w || ims[1].height !== h) return { size: [w, h, ims[1].width, ims[1].height] };
          function data(im) { var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, w, h); }
          var A = data(ims[0]).data, B = data(ims[1]), Bd = B.data, n = 0, mx = 0, i;
          var dc = document.createElement('canvas'); dc.width = w; dc.height = h; var dx = dc.getContext('2d'), D = dx.createImageData(w, h), Dd = D.data;
          for (i = 0; i < A.length; i += 4) {
            var d = Math.max(Math.abs(A[i] - Bd[i]), Math.abs(A[i + 1] - Bd[i + 1]), Math.abs(A[i + 2] - Bd[i + 2]), Math.abs(A[i + 3] - Bd[i + 3]));
            if (d) { n++; if (d > mx) mx = d; Dd[i] = 255; Dd[i + 1] = 0; Dd[i + 2] = 255; Dd[i + 3] = 255; }
            else { Dd[i] = A[i] >> 2; Dd[i + 1] = A[i + 1] >> 2; Dd[i + 2] = A[i + 2] >> 2; Dd[i + 3] = 255; }
          }
          var r = { n: n, max: mx };
          if (n) { dx.putImageData(D, 0, 0); r.diff = dc.toDataURL('image/png'); }
          return r;
        });
      },
    };
    return 1;
  })()`);

  const save = async (name, dataUrl) => {
    const file = path.join(out, name + '.png');
    fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
    const row = { name };
    if (ref) {
      const rf = path.join(ref, name + '.png');
      if (!fs.existsSync(rf)) row.missing = true;
      else {
        const refUrl = 'data:image/png;base64,' + fs.readFileSync(rf).toString('base64');
        const r = await page.evaluate(([a, b]) => window.__sks.compare(a, b), [dataUrl, refUrl]);
        Object.assign(row, r);
        if (r.diff) { fs.writeFileSync(path.join(out, name + '.diff.png'), Buffer.from(r.diff.split(',')[1], 'base64')); delete row.diff; }
      }
    }
    row.magenta = await page.evaluate((a) => window.__sks.magenta(a), dataUrl);
    results.push(row);
    if (row.n && row.max <= tol) row.noise = true;
    const tag = row.missing ? 'NOREF' : row.size ? 'SIZE ' : row.noise ? 'noise' : row.n ? 'DIFF ' : ref ? 'same ' : 'wrote';
    console.log(`[skin-shots] ${tag} ${name}` + (row.n ? ` (${row.n} px, max ${row.max})` : '') + (row.magenta ? ` MAGENTA ${row.magenta} px` : ''));
  };
  const view = async (name, amb) => save(name, await js(`__sks.view(${amb ? "'rgba(36,46,74,0.33)', 1" : ''})`));

  // ---------------------------------------------------------------- scenes
  const setSkin = async () => {
    if (!skin) return;
    const r = await js(`(function () { if (!G.skins) return 'no G.skins'; G.skins.set(${JSON.stringify(skin)}); return G.skins.id(); })()`);
    console.log('[skin-shots] skin ' + r);
  };
  const scenes = [
    { id: 'showcase', setup: `(function () {
      G.debug.play(); G.newGame({ seed: 7, sandbox: true, scenario: { cash: 100000000 } }); G.debug.onNewGame && G.debug.onNewGame();
      G.debug.unlockAll && G.debug.unlockAll();
      var M = G.map, P = G.paths, R = G.rides, e = P.entrances()[0], X = e.x, Y = e.y, z = e.z, failed = [];
      M.batch(function () { for (var y = Y + 2; y < Y + 44; y++) for (var x = X - 20; x < X + 22; x++) { if (!M.inBounds(x, y)) continue; M.water[y * M.W + x] = 0; M.setShape(x, y, z, 0, { force: true }); } });
      for (var y = Y + 1; y < Y + 44; y++) P.place({ x: X, y: y, style: 'tarmac' }, { free: true });
      for (var row = 0; row < 4; row++) for (var x = X - 19; x < X + 21; x++) P.place({ x: x, y: Y + 4 + row * 10, style: row & 1 ? 'brick' : 'paving' }, { free: true });
      var types = R.types().filter(function (d) { return d.kind === 'flat'; }), cx = X - 18; row = 0;
      types.forEach(function (d) {
        if (cx + d.w > X - 1 && cx < X + 2) cx = X + 2;
        if (cx + d.w > X + 21) { cx = X - 18; row++; }
        var y0 = Y + 4 + row * 10 + 2;
        var r = R.build({ type: d.id, x: cx, y: y0, dir: 0 }, { free: true });
        if (!r.ok) { failed.push(d.id + ':' + r.err); cx += d.w + 1; return; }
        var ride = R.get(r.id);
        R.placeHut({ id: ride.id, role: 'entrance', x: ride.x, y: ride.y - 1 }, { free: true });
        R.placeHut({ id: ride.id, role: 'exit', x: ride.x + ride.w - 1, y: ride.y - 1 }, { free: true });
        R.setStatus({ id: ride.id, status: 'open' });
        for (var g = 1; g <= 30; g++) R.join(ride, ride.id * 100 + g);
        cx += d.w + 1;
      });
      var shops = R.types().filter(function (d) { return d.kind === 'shop' || d.kind === 'facility'; });
      shops.forEach(function (d, i) { var r = R.build({ type: d.id, x: X - 18 + (i % 18) * 2, y: Y + 3 + (i >= 18 ? 20 : 0), dir: 2 }, { free: true }); if (!r.ok) failed.push(d.id + ':' + r.err); });
      G.scenery.plantStyle('forest', { seed: 3, density: 1, ownedFactor: 1 });
      if (G.staff) ['handyman', 'mechanic', 'security', 'entertainer'].forEach(function (type) { G.staff.hire({ type: type }, { free: true }); });
      G.debug.walkers(600);
      G.weather.setFixed('fair'); G.ui.closeAllWindows();
      return { cam: [X + 1, Y + 16, z], failed: failed };
    })()` },
    { id: 'coasters', setup: `(function () {
      G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 96 });
      G.debug.unlockAll && G.debug.unlockAll(); G.ui.closeAllWindows();
      var T = G.track, R = G.rides, placed = [], failed = [], x = 3, y = 3, rowH = 0;
      R.types().filter(function (t) { return t.kind === 'tracked'; }).forEach(function (t) {
        var ds = T.designs(t.id) || []; if (!ds.length) return;
        var d = ds[0], id = d.id, info = T.designInfo(d), w = info.w, h = info.h;
        if (x + w > 92) { x = 3; y += rowH + 2; rowH = 0; }
        var r = T.placeDesign({ design: id, x: x - info.box[0], y: y - info.box[1], dir: 0 }, { free: true });
        if (!r.ok) { failed.push(id + ':' + r.err); return; }
        var ride = R.get(r.id);
        try { G.trains.testRun(ride, 3000); R.setStatus({ id: ride.id, status: 'open' }); } catch (e) { failed.push(id + ' run ' + e.message); }
        placed.push(id); x += w + 2; rowH = Math.max(rowH, h);
      });
      G.sim.step(400);
      G.weather.setFixed('fair');
      var sx = 0, sy = 0, n = 0;
      R.list().forEach(function (rd) { if (rd.x !== undefined) { sx += rd.x; sy += rd.y; n++; } });
      return { cam: n ? [Math.round(sx / n), Math.round(sy / n), 0] : [48, 40, 0], placed: placed, failed: failed };
    })()` },
    { id: 'highcrest', scenario: 'highcrest' },
    { id: 'colossus', scenario: 'colossus' },
    { id: 'kingfisher', scenario: 'kingfisher' },
    { id: 'frostfall', scenario: 'frostfall' },
  ];
  const zooms = quick ? [1] : [0.25, 0.5, 1, 2];
  for (const sc of scenes) {
    if (only.length && !only.includes(sc.id)) continue;
    let info;
    if (sc.scenario) {
      info = await js(`(function () {
        G.debug.play(); G.scenarios.start('${sc.scenario}', { force: true, quiet: true }); G.ui.closeAllWindows();
        G.debug.speed(0); G.weather.setFixed('fair');
        if (G.debug.ff) G.debug.ff(900);
        var e = G.paths.entrances()[0];
        return { cam: e ? [e.x + 0.5, e.y + 8 * (e.dir === 2 ? 1 : e.dir === 0 ? -1 : 0) + 0.5, e.z] : [G.map.W / 2, G.map.H / 2, 0] };
      })()`);
    } else {
      info = await js(sc.setup);
      await js(`G.debug.speed(0); 1`);
    }
    console.log(`[skin-shots] scene ${sc.id} ${JSON.stringify(info)}`);
    await setSkin();
    await js(`G.debug.speed(0); 1`);
    const cam = info.cam;
    for (const z of zooms) {
      for (let r = 0; r < 4; r++) {
        await js(`G.debug.zoom(${z}); G.debug.rot(${r}); G.debug.cam(${cam[0]}, ${cam[1]}, ${cam[2] || 0}); 1`);
        await view(`${sc.id}-z${z}-r${r}`);
      }
    }
    // underground view, two rotations
    await js(`G.render.setOption('underground', true); G.debug.zoom(1); 1`);
    for (const r of [0, 3]) { await js(`G.debug.rot(${r}); G.debug.cam(${cam[0]}, ${cam[1]}, ${cam[2] || 0}); 1`); await view(`${sc.id}-under-r${r}`); }
    await js(`G.render.setOption('underground', false); 1`);
    // a storm: cloud tint and rain (lightning off: a fixed flash would be chance)
    for (const r of [0, 2]) { await js(`G.debug.rot(${r}); G.debug.zoom(${r ? 0.5 : 1}); G.debug.cam(${cam[0]}, ${cam[1]}, ${cam[2] || 0}); 1`); await view(`${sc.id}-storm-r${r}`, true); }
  }

  // ---------------------------------------------------------------- sheets
  if (!only.length || only.includes('sheets')) {
    await js(`(function () {
      G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 64 });
      G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair'); G.debug.peepSheet('poses', 32, 32); return 1;
    })()`);
    await setSkin();
    for (const z of [2, 1, 0.5]) for (const r of [0, 1]) {
      await js(`G.debug.zoom(${z}); G.debug.rot(${r}); G.debug.cam(32, 32, G.map.surfaceZ(32, 32)); 1`);
      await view(`peeps-z${z}-r${r}`);
    }
    await js(`(function () { G.state.walk.demo.length = 0; G.debug.peepSheet('costumes', 32, 32); G.debug.peepSheet('items', 32, 44); return 1; })()`);
    for (const z of [2, 1]) {
      await js(`G.debug.zoom(${z}); G.debug.rot(0); G.debug.cam(32, 36, G.map.surfaceZ(32, 32)); 1`);
      await view(`costumes-z${z}`);
    }
    // ride previews (New ride window) and scenery thumbnails
    const contact = await js(`__sks.freeze(function () {
      var types = G.rides.types(), cols = 10, cw = 120, ch = 96, cv = document.createElement('canvas');
      var rows = Math.ceil(types.length / cols); cv.width = cols * cw; cv.height = rows * ch;
      var c = cv.getContext('2d'); c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height);
      types.forEach(function (t, i) {
        var p = document.createElement('canvas'); p.width = cw; p.height = ch;
        G.rides.ui.paintType(p, t.id, cw, ch, { ground: true, t: 0 });
        c.drawImage(p, (i % cols) * cw, Math.floor(i / cols) * ch);
      });
      return cv.toDataURL('image/png');
    })`);
    await save('previews', contact);
    const thumbs = await js(`__sks.freeze(function () {
      var list = G.scenery.list(), cols = 16, s = 64, cv = document.createElement('canvas'), SU = G.scenery.ui, I = G.iso;
      cv.width = cols * s; cv.height = Math.ceil(list.length / cols) * s;
      var c = cv.getContext('2d'); c.fillStyle = '#eef3ea'; c.fillRect(0, 0, cv.width, cv.height);
      list.forEach(function (d, i) {
        for (var rot = 0; rot < 1; rot++) {
          var sp = SU.spec(d, d.col, d.place === 'wall' ? 2 : 0, 0, 0, 2, 0), k = Math.min(1, (s - 4) / Math.max(sp.w, sp.h));
          c.save(); c.translate((i % cols) * s + s / 2, Math.floor(i / cols) * s + s - 4); c.scale(k, k);
          c.translate(-sp.w / 2 + sp.ax, -sp.h + sp.ay); c.lineJoin = c.lineCap = 'round';
          try { sp.draw(c); } catch (e) {}
          c.restore();
        }
      });
      return cv.toDataURL('image/png');
    })`);
    await save('thumbs', thumbs);
  }

  const bad = results.filter((r) => r.missing || r.size || (r.n && !r.noise));
  console.log(`[skin-shots] ${results.length} pictures in ${path.relative(api.root, out)}` + (ref ? `, ${bad.length} differ from ${path.relative(api.root, ref)}` : ''));
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 1));
  const mag = results.filter((r) => r.magenta);
  if (mag.length) throw new Error('skin-shots: missing-art magenta in ' + mag.map((r) => r.name + ' (' + r.magenta + ' px)').join(', '));
  if (ref && bad.length) throw new Error('skin-shots: ' + bad.length + ' picture(s) differ: ' + bad.map((r) => r.name).join(', '));
};
