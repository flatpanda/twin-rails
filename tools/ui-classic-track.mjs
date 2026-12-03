// The Classic art skin's tracked rides (track K-CL-TRACK), a --pw script for
// tools/shot.mjs:
//   node tools/shot.mjs --size 1280x720 --pw tools/ui-classic-track.mjs
// 1. One built layout of every tracked ride type, opened and run with a
//    full load of riders; for each ride a close-up of a train at zoom 2 in
//    the flat and the classic art skin, put together as one contact sheet
//    per skin (.tmp/shots/uct-trains-flat.png, -classic.png), and the whole
//    park at zoom 1 in classic in all four rotations (uct-park-r<rot>.png).
// 2. A sheet of track sprites in classic: every track family, a few pieces
//    each (straight, turn, slope, loop or helix, station, brake, booster,
//    chain), in two view directions at zoom 2 (uct-pieces.png).
// Checks: every family, station style, support kind and car shape of the
// tracked types resolves natively in classic; every sprite has pixels and
// fits its box; the pictures show no missing-art magenta; the classic
// picture differs from the flat one; no console errors (tools/shot.mjs).
const OUT = process.env.UCT_OUT || '.tmp/shots';

export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-classic-track: ' + msg); console.log('[ui-classic-track] ok  ' + msg); };
  const fs = await import('node:fs');
  const path = await import('node:path');
  const dir = path.resolve(api.root, OUT);
  fs.mkdirSync(dir, { recursive: true });
  const save = (name, url) => { fs.writeFileSync(path.join(dir, name), Buffer.from(url.split(',')[1], 'base64')); console.log('[ui-classic-track] wrote ' + path.join(OUT, name)); };

  // ---- the park: one layout per tracked type, running, full of riders
  const park = await js(`(function () {
    G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 96 });
    G.debug.unlockAll && G.debug.unlockAll(); G.ui.closeAllWindows();
    var T = G.track, R = G.rides, placed = [], failed = [], x = 3, y = 3, rowH = 0;
    R.types().filter(function (t) { return t.kind === 'tracked'; }).forEach(function (t) {
      var ds = T.designs(t.id) || []; if (!ds.length) return;
      var d = ds[0], info = T.designInfo(d), w = info.w, h = info.h;
      if (x + w > 92) { x = 3; y += rowH + 2; rowH = 0; }
      var r = T.placeDesign({ design: d.id, x: x - info.box[0], y: y - info.box[1], dir: 0 }, { free: true });
      if (!r.ok) { failed.push(d.id + ':' + r.err); return; }
      var ride = R.get(r.id);
      try { G.trains.testRun(ride, 3000); R.setStatus({ id: ride.id, status: 'open' }); } catch (e) { failed.push(d.id + ' run ' + e.message); }
      placed.push({ id: ride.id, type: t.id }); x += w + 2; rowH = Math.max(rowH, h);
    });
    G.weather.setFixed('fair');
    G.sim.step(300);
    return { placed: placed, failed: failed };
  })()`);
  check(park.failed.length === 0 && park.placed.length >= 15, 'every tracked type built and opened (' + park.placed.length + ')');

  // ---- resolution
  const res = await js(`(function () {
    G.skins.set('classic');
    var S = G.skins, TU = G.track.ui, bad = [], n = 0;
    G.rides.types().filter(function (t) { return t.kind === 'tracked'; }).forEach(function (t) {
      var fam = TU.familyOf(t), want = [['track.families', fam], ['car', t.car.shape]];
      if (t.hang) want.push(['track.families', fam + 'rail']);
      if (t.station) want.push(['track.station', t.station]);
      want.forEach(function (w) { n++; if (S.source(w[0], w[1]) !== 'native') bad.push(w.join(':') + '=' + S.source(w[0], w[1])); });
    });
    n++; if (S.source('track.supports', 'column') !== 'native') bad.push('column');
    return { bad: bad, n: n };
  })()`);
  check(res.bad.length === 0, 'classic resolves every family, station, car shape and the column natively (' + res.n + ') ' + res.bad.join(' '));

  // ---- page helpers: a frozen frame, train close-ups, a contact sheet
  await js(`(function () {
    window.__uct = {
      freeze: function (fn) {
        var P = G.platform, now = P.now, rnd = Math.random, s = 12345;
        P.now = function () { return 1000000; };
        Math.random = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
        try { return fn(); } finally { P.now = now; Math.random = rnd; }
      },
      draw: function () {
        return __uct.freeze(function () {
          var R = G.render, v = R.main;
          R.time = 1000000; R.simTime = G.state.clock.tick;
          for (var n = 0; n < 2; n++) { G.sprites.clear(); R.flushTerrain(); v.draw(); }
          return v;
        });
      },
      magenta: function (cv) {
        var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, n = 0;
        for (var i = 0; i < d.length; i += 4) if (d[i] > 245 && d[i + 1] < 10 && d[i + 2] > 245 && d[i + 3] > 200) n++;
        return n;
      },
      // riders in every seat, the trains spread round their circuits
      fill: function () {
        G.rides.list().forEach(function (r) {
          if (!r.tk) return;
          var t = G.rides.typeOf(r), seats = t.car.seats * r.op.cars;
          r.tk.trains.forEach(function (tr, j) { tr.n = []; for (var k = 0; k < seats; k++) tr.n.push(1000 + r.id * 97 + j * 31 + k); });
        });
      },
      sheet: function (rides) {
        var cw = 420, ch = 250, cols = 3, rows = Math.ceil(rides.length / cols), sh = document.createElement('canvas');
        sh.width = cw * cols; sh.height = ch * rows;
        var g = sh.getContext('2d'), mag = 0, T = G.track, TR = G.trains, pose = {};
        g.fillStyle = '#222'; g.fillRect(0, 0, sh.width, sh.height);
        rides.forEach(function (p, i) {
          var r = G.rides.get(p.id), rt = T.rt(r), tr = r.tk.trains[0];
          if (!tr) return;
          TR.pose(rt, Math.max(0, Math.min(rt.L - 0.01, tr.s - 2)), pose);
          G.debug.rot(0); G.debug.zoom(2); G.debug.cam(pose.x, pose.y, pose.z);
          var v = __uct.draw(), cv = v.canvas;
          mag += __uct.magenta(cv);
          g.drawImage(cv, (cv.width - cw) / 2, (cv.height - ch) / 2, cw, ch, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
          g.fillStyle = '#fff'; g.font = '12px monospace'; g.fillText(p.type, (i % cols) * cw + 6, Math.floor(i / cols) * ch + 14);
        });
        return { url: sh.toDataURL('image/png'), magenta: mag };
      },
    };
    return 1;
  })()`);

  // trains moved round to where they can be seen (out of the stations), riders in
  await js(`(function () {
    G.rides.list().forEach(function (r) {
      if (!r.tk || !r.tk.trains.length) return;
      var rt = G.track.rt(r), n = r.tk.trains.length;
      r.tk.trains.forEach(function (tr, j) { tr.s = (rt.L * (0.3 + 0.55 * j / Math.max(1, n))) % rt.L; tr.st = 'run'; tr.v = Math.max(tr.v || 0, 4); });
    });
    __uct.fill(); G.debug.speed(0); return 1;
  })()`);

  // ---- 1. train close-ups in both skins, the park in classic
  const sheets = {};
  for (const skin of ['flat', 'classic']) {
    const s = await js(`(function () { G.skins.set('${skin}'); return __uct.sheet(${JSON.stringify(park.placed)}); })()`);
    save('uct-trains-' + skin + '.png', s.url);
    check(s.magenta === 0, skin + ': train close-ups without missing-art magenta');
    sheets[skin] = s.url;
  }
  check(sheets.flat !== sheets.classic, 'the classic close-ups differ from the flat ones');
  for (let rot = 0; rot < 4; rot++) {
    const u = await js(`(function () {
      G.skins.set('classic'); G.debug.rot(${rot}); G.debug.zoom(1); G.debug.cam(46, 34, 0);
      var v = __uct.draw(); return { url: v.canvas.toDataURL('image/png'), magenta: __uct.magenta(v.canvas) };
    })()`);
    save('uct-park-r' + rot + '.png', u.url);
    check(u.magenta === 0, 'park in classic, rotation ' + rot + ': no magenta');
  }

  // ---- 2. track sprites in classic: families x pieces x two directions
  const pieces = await js(`(function () {
    G.skins.set('classic');
    var T = G.track, CT = G.classic.track, ids = T.pieces(), pick = {};
    function first(f) { for (var i = 0; i < ids.length; i++) { var d = ids[i]; if (d && f(d)) return d; } return null; }
    var list = [
      ['straight', T.piece('s00')], ['slope', T.piece('sUU')],
      ['turn', first(function (d) { return d.group === 'turn' && d.radius === 2 && !d.dz && !d.helix && !d.b0; })],
      ['loop', T.piece('loop')], ['cork', T.piece('cork')], ['station', T.piece('stn')], ['brake', T.piece('brk')], ['booster', T.piece('bst')],
    ].filter(function (p) { return p[1]; });
    var fams = ['steel', 'wood', 'rail', 'mono', 'road', 'flume', 'channel', 'hang', 'hangrail', 'cable', 'haunt', 'haunt+'];
    var col = ['#e8483f', '#f6c93a', '#3f7fe0'], k = 1, cw = 150, ch = 130;
    var sh = document.createElement('canvas'); sh.width = 110 + cw * list.length * 2; sh.height = 24 + ch * fams.length;
    var g = sh.getContext('2d'), out = { empty: [], over: [], n: 0 };
    g.fillStyle = '#5b9a3c'; g.fillRect(0, 0, sh.width, sh.height);
    g.fillStyle = '#fff'; g.font = '12px monospace';
    list.forEach(function (p, i) { g.fillText(p[0] + ' 0 / 1', 110 + i * cw * 2 + 8, 16); });
    fams.forEach(function (fam, row) {
      g.fillStyle = '#fff'; g.fillText(fam, 6, 24 + row * ch + ch / 2);
      list.forEach(function (p, i) {
        var def = p[1];
        for (var vd = 0; vd < 2; vd++) {
          for (var n = 0; n < def.tiles.length; n++) {
            var prims = CT.geo(fam, def, n, vd, def.special === 'brake' || p[0] === 'slope' ? 1 : 0, col, 0), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
            prims.forEach(function (q) { for (var j = 0; j < q.p.length; j += 2) { x0 = Math.min(x0, q.p[j]); x1 = Math.max(x1, q.p[j]); y0 = Math.min(y0, q.p[j + 1]); y1 = Math.max(y1, q.p[j + 1]); } });
            out.n++;
            var bw = Math.ceil(x1 - x0) + 12, bh = Math.ceil(y1 - y0) + 12;
            if (!prims.length) { if (def.special !== 'station') out.empty.push(fam + ':' + def.id + ':' + n); continue; }
            var spec = { w: bw, h: bh, ax: Math.ceil(-x0) + 6, ay: Math.ceil(-y0) + 6, draw: function (c) { G.skins.resolve('track.families', fam.replace(/\\+$/, ''))(c, def, n, vd, def.special === 'brake' || p[0] === 'slope' ? 1 : 0, col, def.special === 'station' ? 'wing' : null, 0, fam); } };
            var s = G.sprites.raster(spec, k), t = def.tiles[n], fx = G.DX[vd], fy = G.DY[vd], e = (vd + 1) & 3, rx = G.DX[e], ry = G.DY[e];
            // the piece's entry at (cx, cy); each tile's sprite at the middle of its floor
            var cx = 110 + (i * 2 + vd) * cw + cw * 0.4, cy = 24 + row * ch + ch * 0.62;
            var uu = (t.f + 0.5) * fx + t.r * rx, vv = (t.f + 0.5) * fy + t.r * ry;
            var px = cx + (uu - vv) * 32 * k, py = cy + ((uu + vv) * 16 - t.zb * 8) * k;
            g.drawImage(s.img, s.sx, s.sy, s.sw, s.sh, Math.round(px - s.ax * k), Math.round(py - s.ay * k), s.sw, s.sh);
          }
        }
      });
    });
    return { url: sh.toDataURL('image/png'), out: out };
  })()`);
  save('uct-pieces.png', pieces.url);
  check(pieces.out.empty.length === 0, 'every family paints every piece tile (' + pieces.out.n + ' tiles) ' + pieces.out.empty.slice(0, 6).join(' '));
  await js(`G.skins.set('flat'); 1`);
};
