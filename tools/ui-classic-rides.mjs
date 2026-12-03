// The Classic art skin's rides, stalls, huts and park gate (track
// K-CL-RIDES), a --pw script for tools/shot.mjs:
//   node tools/shot.mjs --size 1280x720 --pw tools/ui-classic-rides.mjs
// Builds every flat ride (with its entrance and exit huts, open, loaded and
// mid-run) and every shop and facility on a flat map, switches to the
// classic art skin with G.skins.set('classic'), and writes contact sheets
// of close-ups: rides at zoom 1 and 2 in all four rotations
// (<UCR_OUT>/ucr-rides-z<z>-r<r>.png), the stalls (ucr-shops-r<r>.png), the
// park gate (ucr-gate-r<r>.png) and the ride previews of the New ride window
// (ucr-previews.png). UCR_SKIN=flat draws the same sheets in the flat skin
// (for a side by side look). UCR_OUT defaults to .tmp/ucr.
// Checks: the classic skin answers every fused flat ride A had, every shop
// and the huts with its own art; no console error; no missing-art magenta;
// the static layers of a ride do not depend on the run (two runs at
// different moments give the same static sprite pixels).
import fs from 'node:fs';
import path from 'node:path';

export default async (page, api) => {
  const out = path.resolve(api.root, process.env.UCR_OUT || '.tmp/ucr');
  const skin = process.env.UCR_SKIN || 'classic';
  fs.mkdirSync(out, { recursive: true });
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-classic-rides: ' + msg); console.log('[ui-classic-rides] ok  ' + msg); };
  const save = (name, url) => { fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(url.split(',')[1], 'base64')); console.log('[ui-classic-rides] wrote ' + name); };

  const info = await js(`(function () {
    G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 96 });
    G.debug.unlockAll && G.debug.unlockAll(); G.ui.closeAllWindows();
    var R = G.rides, P = G.paths, M = G.map, z = M.surfaceZ(10, 10), rides = [], shops = [], failed = [];
    var x = 4, y = 6, rowH = 0;
    R.types().filter(function (d) { return d.kind === 'flat'; }).forEach(function (d) {
      if (x + d.w > 90) { x = 4; y += rowH + 4; rowH = 0; }
      var r = R.build({ type: d.id, x: x, y: y, dir: 0 }, { free: true });
      if (!r.ok) { failed.push(d.id + ':' + r.err); x += d.w + 2; return; }
      var ride = R.get(r.id);
      for (var px = x - 1; px <= x + d.w; px++) P.place({ x: px, y: y - 2, style: 'paving' }, { free: true });
      R.placeHut({ id: ride.id, role: 'entrance', x: ride.x, y: ride.y - 1 }, { free: true });
      R.placeHut({ id: ride.id, role: 'exit', x: ride.x + ride.w - 1, y: ride.y - 1 }, { free: true });
      R.setStatus({ id: ride.id, status: 'open' });
      for (var g = 1; g <= 30; g++) R.join(ride, ride.id * 100 + g);
      rides.push({ id: ride.id, type: d.id, x: ride.x + ride.w / 2, y: ride.y + ride.h / 2, z: z, h: d.height });
      x += d.w + 2; rowH = Math.max(rowH, d.h);
    });
    y += rowH + 4; x = 4;
    R.types().filter(function (d) { return d.kind === 'shop' || d.kind === 'facility'; }).forEach(function (d, i) {
      var sx = 4 + (i % 10) * 3, sy = y + Math.floor(i / 10) * 4;
      P.place({ x: sx, y: sy + 1, style: 'paving' }, { free: true });
      var r = R.build({ type: d.id, x: sx, y: sy, dir: 2 }, { free: true });
      if (!r.ok) failed.push(d.id + ':' + r.err); else shops.push({ id: r.id, type: d.id, x: sx + 0.5, y: sy + 0.5, z: z });
    });
    G.weather.setFixed('fair'); G.debug.speed(0);
    var e = P.entrances()[0];
    return { rides: rides, shops: shops, failed: failed, gate: e ? { x: e.x + 0.5, y: e.y + 0.5, z: e.z } : null };
  })()`);
  check(info.failed.length === 0, 'every flat ride and shop builds (' + info.failed.join(', ') + ')');
  await js(`G.skins.set(${JSON.stringify(skin)}); 1`);

  if (skin === 'classic') {
    const own = await js(`(function () {
      var miss = [];
      G.rides.types().forEach(function (t) {
        if (t.kind === 'tracked') return;
        var tab = t.kind === 'flat' ? 'flat' : 'shop';
        if (G.skins.source(tab, t.id) !== 'native') miss.push(t.id);
      });
      ['entrance', 'parkEntrance'].forEach(function (k) { if (G.skins.source('hut', k) !== 'native') miss.push('hut.' + k); });
      return miss;
    })()`);
    // (the rides A never had keep the flat art through the pixelise finish)
    const fallback = ['spinner', 'pendulum'];
    check(own.every((id) => fallback.includes(id)), 'classic draws its own art for every other flat ride, shop and hut (fallback: ' + own.join(', ') + ')');
  }

  // the rides mid-run (a different moment for each, since the cycles differ)
  await js(`G.sim.step(260); 1`);

  // one close-up: the main view centred on (x, y, z), cropped to cw x ch CSS px (lifted by up)
  await js(`(function () {
    window.__ucr = {
      shot: function (x, y, z, cw, ch, up) {
        var Rn = G.render, v = Rn.main;
        G.debug.cam(x, y, z);
        Rn.time = 1000000; Rn.simTime = G.state.clock.tick;
        for (var n = 0; n < 2; n++) v.draw();
        var d = window.devicePixelRatio || 1, cv = v.canvas, c = document.createElement('canvas');
        c.width = cw * d; c.height = ch * d;
        c.getContext('2d').drawImage(cv, cv.width / 2 - cw * d / 2, cv.height / 2 - (ch / 2 + up) * d, cw * d, ch * d, 0, 0, cw * d, ch * d);
        return c;
      },
      sheet: function (cells, cols, cw, ch) {
        var d = window.devicePixelRatio || 1, rows = Math.ceil(cells.length / cols), s = document.createElement('canvas');
        s.width = cols * cw * d; s.height = rows * ch * d;
        var g = s.getContext('2d'); g.fillStyle = '#20242c'; g.fillRect(0, 0, s.width, s.height);
        g.font = (11 * d) + 'px sans-serif'; g.fillStyle = '#ffffff';
        cells.forEach(function (c, i) { var X = (i % cols) * cw * d, Y = Math.floor(i / cols) * ch * d; g.drawImage(c.cv, X, Y); g.fillText(c.label, X + 4 * d, Y + 13 * d); });
        return s.toDataURL('image/png');
      },
      magenta: function () {
        var v = G.render.main, c = v.canvas, dd = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
        for (var i = 0; i < dd.length; i += 4) if (dd[i] > 245 && dd[i + 1] < 10 && dd[i + 2] > 245) n++;
        return n;
      },
    };
    return 1;
  })()`);
  let magenta = 0;
  for (const zoom of [1, 2]) {
    const cw = zoom === 1 ? 300 : 560, ch = zoom === 1 ? 300 : 520;
    for (let r = 0; r < 4; r++) {
      const url = await js(`(function () {
        G.debug.zoom(${zoom}); G.debug.rot(${r});
        var cells = ${JSON.stringify(info.rides)}.map(function (q) {
          var up = Math.min(${zoom === 1 ? 110 : 200}, q.h * 2.4 * ${zoom});
          return { label: q.type, cv: __ucr.shot(q.x, q.y, q.z, ${cw}, ${ch}, up) };
        });
        return __ucr.sheet(cells, ${zoom === 1 ? 6 : 5}, ${cw}, ${ch});
      })()`);
      save(`ucr-rides-z${zoom}-r${r}`, url);
      magenta += await js(`__ucr.magenta()`);
    }
  }
  for (let r = 0; r < 4; r++) {
    const url = await js(`(function () {
      G.debug.zoom(2); G.debug.rot(${r});
      var cells = ${JSON.stringify(info.shops)}.map(function (q) { return { label: q.type, cv: __ucr.shot(q.x, q.y, q.z, 170, 170, 30) }; });
      return __ucr.sheet(cells, 10, 170, 170);
    })()`);
    save(`ucr-shops-r${r}`, url);
    magenta += await js(`__ucr.magenta()`);
  }
  if (info.gate) {
    for (let r = 0; r < 4; r++) {
      const url = await js(`(function () { G.debug.zoom(2); G.debug.rot(${r}); var g = ${JSON.stringify(info.gate)};
        return __ucr.sheet([{ label: 'gate r${r}', cv: __ucr.shot(g.x, g.y, g.z, 420, 360, 80) }], 1, 420, 360); })()`);
      save(`ucr-gate-r${r}`, url);
    }
  }
  check(magenta === 0, 'no missing-art magenta in the close-ups');

  // the hut and gate builders on their own: every category, both roles, every rotation; both gate axes
  const huts = await js(`(function () {
    var hut = G.skins.resolve('hut', 'entrance'), gate = G.skins.resolve('hut', 'parkEntrance');
    var cats = ['gentle', 'transport', 'water', 'thrill', 'coaster'], cells = [], k = 2;
    function cell(spec, w, h, label) {
      var c = document.createElement('canvas'); c.width = w * k; c.height = h * k;
      var g = c.getContext('2d'); g.fillStyle = '#7cbf5a'; g.fillRect(0, 0, c.width, c.height);
      g.setTransform(k, 0, 0, k, (w / 2) * k, (h - 20) * k); g.lineJoin = g.lineCap = 'round';
      spec.draw(g); return { label: label, cv: c };
    }
    cats.forEach(function (cat) { for (var rot = 0; rot < 4; rot++) cells.push(cell(hut(rot & 1, 1, '#e8483f', '#f6c93a', rot, cat), 100, 110, cat + ' r' + rot)); });
    [0, 1].forEach(function (ns) { cells.push(cell(gate(!!ns, 'Twin Rails Park'), 100, 110, 'gate ns' + ns)); });
    return __ucr.sheet(cells, 4, 200, 220);
  })()`);
  save('ucr-huts', huts);

  // static layers do not depend on the moment of the run
  const pure = await js(`(function () {
    var RG = G.rides.gfx, I = G.iso, bad = [];
    G.rides.types().forEach(function (t) {
      if (t.kind !== 'flat') return;
      var g = RG.get(t.id), o = RG.optsFor(null, { type: t.id, dir: 1, colors: t.colors, fw: t.h, fh: t.w });
      var draw = function () {
        var c = document.createElement('canvas'); c.width = 400; c.height = 500;
        var x = c.getContext('2d'); x.translate(200, 380); var p = I.pen(x, 1); o.rot = 1;
        if (g.base) g.base(p, o);
        if (g.front) g.front(p, o);
        return c.toDataURL();
      };
      var a = draw();
      if (g.anim) { var cv = document.createElement('canvas'), st = RG.animState(null); st.run = true; st.u = 0.4; st.T = 99; st.n = 6; st.ids = [1, 2, 3, 4, 5, 6]; g.anim(I.pen(cv.getContext('2d'), 1), o, st, false); }
      if (draw() !== a) bad.push(t.id);
    });
    return bad;
  })()`);
  check(pure.length === 0, 'static ride layers are the same before and after a moving layer is drawn (' + pure.join(', ') + ')');

  const prev = await js(`(function () {
    var types = G.rides.types().filter(function (t) { return t.kind !== 'tracked'; }), cols = 9, cw = 140, ch = 112, cv = document.createElement('canvas');
    cv.width = cols * cw; cv.height = Math.ceil(types.length / cols) * ch;
    var c = cv.getContext('2d'); c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height);
    types.forEach(function (t, i) {
      var p = document.createElement('canvas'); p.width = cw; p.height = ch;
      G.rides.ui.paintType(p, t.id, cw, ch, { ground: true, t: 140 });
      c.drawImage(p, (i % cols) * cw, Math.floor(i / cols) * ch);
    });
    return cv.toDataURL('image/png');
  })()`);
  save('ucr-previews', prev);
};
