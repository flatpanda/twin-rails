// The pixelise post of the Classic art skin (track K-CLASSIC-CORE), a --pw
// script for tools/shot.mjs:
//   node tools/shot.mjs --pw tools/ui-classic-core.mjs
// 1. A gallery of flat builders (scenery pieces, flat rides, stalls, a ride
//    hut, a park fence piece) drawn as they are and through
//    G.classic.pixelise, at zoom 1 and 2 (.tmp/shots/ucc-gallery-z1.png,
//    -z2.png).
// 2. The same management park in the world, once flat and once in the
//    classic art skin, switched at runtime with G.skins.set('classic')
//    (.tmp/shots/ucc-world-flat-z<z>.png, -classic-z<z>.png): what classic
//    inherits from flat wears the pixelise finish (track excluded).
// Checks: every builder pixelises without an error, the result keeps its
// anchor box (+1 L-px a side), has pixels, uses only palette-ramp colours
// on its opaque pixels, and the world shows no missing-art magenta.
const OUT = process.env.UCC_OUT || '.tmp/shots';
const SCN = process.env.UCC_SCN || 'marigold';

export default async (page, api) => {
  let js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-classic-core: ' + msg); console.log('[ui-classic-core] ok  ' + msg); };
  const magenta = () => js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) n++; return n; })()`);
  const scene = (zoom) => js(`(function () {
    G.debug.play(); G.scenarios.start('${SCN}', { seed: 7, quiet: true }); G.ui.closeAllWindows(); G.debug.speed(0);
    G.weather.setFixed('fair');
    // the flat ride or stall nearest the middle of the park's rides
    var l = G.rides.list().filter(function (r) { return G.rides.typeOf(r).kind !== 'tracked'; }), mx = 0, my = 0;
    l.forEach(function (r) { mx += r.x / l.length; my += r.y / l.length; });
    l.sort(function (a, b) { return Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my); });
    var r = l[0] || G.rides.list()[0];
    G.debug.rot(0); G.debug.zoom(${zoom});
    if (r) G.debug.cam(r.x + 2, r.y + 2, G.map.surfaceZ(r.x, r.y)); return { ride: r && r.type, rides: G.rides.list().length }; })()`);

  // ---- 1. the gallery
  const gal = await js(`(function () {
    var C = G.classic, I = G.iso, RG = G.rides.gfx, out = { n: 0, bad: [], cols: 0 };
    var cv = document.createElement('canvas'), W = innerWidth, H = innerHeight;
    cv.width = W; cv.height = H; cv.id = 'ucc'; cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99999';
    document.body.appendChild(cv);
    var g = cv.getContext('2d');
    // the builders: scenery pieces, flat rides and stalls (base + front, as the world draws them), a hut, the fence
    var specs = [];
    var scn = ['tree.oak', 'tree.palm', 'tree.fir', 'fountain.tiered', 'statue.bronze', 'lamp.globe', 'bed.tulip', 'pirate.cannon', 'story.shroom', 'topiary.spiral'].map(function (id) { return G.content.get('scenery', id); }).filter(Boolean);
    if (scn.length < 4) scn = G.content.list('scenery').filter(function (d) { return d.place !== 'wall'; }).slice(0, 6);
    scn.slice(0, 10).forEach(function (d) { specs.push({ id: d.id, spec: G.scenery.ui.spec(d, d.col, 0, 0, 0, 2, 0) }); });
    function rideSpec(t) {
      var o = RG.optsFor(null, { type: t.id, dir: 0, colors: t.colors, fw: t.w, fh: t.h }), g2 = RG.get(t.id);
      var half = (o.fw + o.fh) / 2, up = o.type.height * 8 + 20;
      return { w: half * 64 + 32, h: up + half * 16 + 14, ax: half * 32 + 16, ay: up, draw: function (c) {
        var p = I.pen(c, 0); o.rot = 0;
        if (g2.platform !== false) RG.platform(p, o, g2.platform);
        if (g2.fence !== false) RG.fence(p, o, false, o.c2);
        if (g2.base) g2.base(p, o);
        if (g2.front) g2.front(p, o);
        if (g2.fence !== false) RG.fence(p, o, true, o.c2);
      } };
    }
    ['carousel', 'cups', 'haunted', 'slide', 'burgerBar', 'iceCreamStall', 'balloonStall', 'restroom'].map(function (id) { return G.rides.type(id); }).filter(Boolean).forEach(function (t) { specs.push({ id: t.id, spec: rideSpec(t), big: true, half: (t.w + t.h) / 4 }); });
    var groups = [specs.filter(function (s) { return !s.big; }), specs.filter(function (s) { return s.big; })];
    var q = C.quantiser(), pal = new Set();
    // the ramp colours and the two outline tones of each
    Array.from(q.E).forEach(function (v) { pal.add(v & 0xffffff); pal.add(C.dk(v, 0) & 0xffffff); pal.add(C.dk(v, 1) & 0xffffff); });
    function ground(x, y, z, half) {
      g.fillStyle = '#5b9a3c'; g.beginPath(); g.moveTo(x, y - 16 * half * z); g.lineTo(x + 32 * half * z, y); g.lineTo(x, y + 16 * half * z); g.lineTo(x - 32 * half * z, y); g.closePath(); g.fill();
    }
    function put(spec, k, x, y) {
      var s = G.sprites.raster(spec, k);
      g.drawImage(s.img, s.sx, s.sy, s.sw, s.sh, Math.round(x - s.ax * k), Math.round(y - s.ay * k), s.sw, s.sh);
      return s;
    }
    window.__uccPage = function (z) {
      out = { n: 0, bad: [] };
      g.fillStyle = '#2f5a24'; g.fillRect(0, 0, W, H);
      g.font = '12px monospace'; g.fillStyle = '#fff';
      g.fillText('flat builders at zoom ' + z + ': as drawn, and through G.classic.pixelise (below / to the right)', 12, 18);
      var y = 40;
      function one(it, sp, px, py, half, check) {
        ground(px, py, z, half);
        var s = put(sp, z, px, py);
        if (check) {
          out.n++;
          if (sp.w !== it.spec.w + 2 || sp.h !== it.spec.h + 2 || sp.ax !== it.spec.ax + 1 || sp.ay !== it.spec.ay + 1) out.bad.push(it.id + ': box');
          var d = s.img.getContext('2d').getImageData(s.sx, s.sy, s.sw, s.sh).data, op = 0, off = 0;
          for (var i = 0; i < d.length; i += 4) if (d[i + 3] === 255) { op++; if (!pal.has(d[i] | (d[i + 1] << 8) | (d[i + 2] << 16))) off++; }
          if (!op) out.bad.push(it.id + ': empty');
          // EPX (k 4) and filtered downscales add colours; at k 2 every opaque pixel is a ramp colour
          if (z === 2 && off) out.bad.push(it.id + ': ' + off + ' of ' + op + ' pixels off the palette');
        }
      }
      groups.forEach(function (list) {
        var x = 20, rowH = 0, big = list[0] && list[0].big;
        // at zoom 2 only the stalls fit the page
        if (big && z === 2) list = list.filter(function (it) { return it.spec.w < 140; });
        list.forEach(function (it) { rowH = Math.max(rowH, it.spec.h * z + 8); });
        list.forEach(function (it) {
          var w = Math.max(it.spec.w * z, 96), half = it.half || 0.5, ay = it.spec.ay * z;
          if (big) {
            // a pair side by side; wrap when it does not fit
            if (x + 2 * w + 24 > W) { x = 20; y += rowH + 30; }
            var py = y + ay;
            one(it, it.spec, x + it.spec.ax * z, py, half, false);
            one(it, C.pixelise(it.spec), x + w + 12 + it.spec.ax * z, py, half, true);
            g.fillStyle = '#fff'; g.fillText(it.id, x, py + 16 * half * z + 14);
            x += 2 * w + 36;
            return;
          }
          [0, 1].forEach(function (row) {
            var py = y + ay + row * (rowH + 18);
            one(it, row ? C.pixelise(it.spec) : it.spec, x + it.spec.ax * z, py, half, row === 1);
            g.fillStyle = '#fff'; g.fillText(it.id, x, py + 16 * half * z + 12);
          });
          x += w + 12;
        });
        y += big ? rowH + 30 : 2 * (rowH + 18) + 24;
      });
      return out;
    };
    // a zoom-1 page magnified 4x without filtering: the pixel grid as the player sees it
    window.__uccZoom = function () {
      __uccPage(1);
      var t = document.createElement("canvas"); t.width = 280; t.height = 180;
      t.getContext('2d').drawImage(cv, 0, 175, 280, 180, 0, 0, 280, 180);
      g.fillStyle = '#2f5a24'; g.fillRect(0, 0, W, H);
      g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, 280, 180, 0, 0, 1120, 720); g.imageSmoothingEnabled = true;
      return out;
    };
    return { scenery: scn.map(function (d) { return d.id; }), rides: specs.filter(function (s) { return s.big; }).map(function (s) { return s.id; }) };
  })()`);
  console.log('[ui-classic-core] gallery: ' + JSON.stringify(gal));
  for (const z of [1, 2]) {
    const r = await js(`window.__uccPage(${z})`);
    check(r.n > 0 && !r.bad.length, `gallery zoom ${z}: ${r.n} builders pixelised ${r.bad.length ? r.bad.join('; ') : 'fine'}`);
    await api.shot(`${OUT}/ucc-gallery-z${z}.png`);
  }
  await js(`window.__uccZoom()`);
  await api.shot(`${OUT}/ucc-gallery-z1x4.png`);
  await js(`document.getElementById('ucc').remove(); 1`);

  // ---- 2. the world, flat
  for (const z of [1, 2]) {
    const s = await scene(z);
    check(s.rides > 0, `world: ${s.rides} rides in ${SCN}`);
    await api.frames(30);
    check((await magenta()) === 0, `world flat zoom ${z}: no missing art`);
    await api.shot(`${OUT}/ucc-world-flat-z${z}.png`);
  }
  // ---- ... and classic, switched without a reload
  for (const z of [1, 2]) {
    await scene(z);
    check(await js(`G.skins.set('classic') && G.skins.id() === 'classic'`), `world: G.skins.set('classic')`);
    for (let i = 0; i < 40; i++) {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
      if (!(await js('G.sprites.pending()'))) break;
    }
    await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
    check((await magenta()) === 0, `world classic zoom ${z}: no missing art`);
    const n = await js(`G.sprites.count()`);
    check(n > 50, `world classic zoom ${z}: ${n} sprites`);
    await page.screenshot({ path: `${api.root}/${OUT}/ucc-world-classic-z${z}.png` });
    console.log(`[shot] wrote ${OUT}/ucc-world-classic-z${z}.png`);
  }
  check(await js(`G.skins.set('flat') && G.skins.id() === 'flat'`), 'back to flat');
};
