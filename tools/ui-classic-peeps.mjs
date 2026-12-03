// The Classic person kit (track K-CL-PEOPLE), a --pw script for tools/shot.mjs:
//   node tools/shot.mjs --size 1280x800 --pw tools/ui-classic-peeps.mjs
// 1. Contact sheets drawn through the classic table peep.draw at 1 and 2
//    device px per L-px (.tmp/shots/ucp-sheet-z1.png, -z2.png): every pose
//    in four facings as an adult and as a child, the staff in their work
//    poses with default and custom uniforms, the nine costumes standing,
//    walking and juggling, and every held item.
// 2. A park full of walkers (UCP_N, default 3000, G.debug.walkers) in the
//    classic art skin at zoom 1 and 2 in all four rotations, a few frames
//    each (.tmp/shots/ucp-world-z<z>-r<r>.png): no magenta, no errors, and
//    the number of person sprites the classic kit holds stays bounded
//    (G.classic.peeps.stats(), printed and checked against UCP_MAX).
// 3. The flat skin again afterwards: add() is the flat kit's.
const OUT = process.env.UCP_OUT || '.tmp/shots';
const NW = Number(process.env.UCP_N || 3000);
const MAX = Number(process.env.UCP_MAX || 40000);

export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const fs = await import('node:fs');
  const path = await import('node:path');
  const out = path.resolve(api.root, OUT);
  fs.mkdirSync(out, { recursive: true });
  const check = (cond, msg) => { if (!cond) throw new Error('ui-classic-peeps: ' + msg); console.log('[ui-classic-peeps] ok  ' + msg); };
  const save = (name, url) => fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));

  await js(`(function () {
    G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 64 });
    G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair'); return 1; })()`);
  check(await js(`G.skins.set('classic')`), 'G.skins.set(classic)');
  check(await js(`G.skins.source('peep', 'add') === 'native' && G.skins.source('peep', 'draw') === 'native'`), 'classic draws people natively');

  // ---- 1. contact sheets
  for (const z of [1, 2]) {
    const url = await js(`(function () {
      var L = G.peepLook, P = L.POSE, draw = G.skins.resolve('peep', 'draw'), rows = [], z = ${z};
      var rng = G.makeRng(77);
      function guest(i) { return L.random(rng) & ~(63 << 16); }
      var base = []; for (var i = 0; i < 8; i++) base.push(guest(i));
      for (var p = 0; p < L.FRAMES.length; p++) rows.push((function (p) { return function (col) {
        var look = col < 4 ? base[col] & ~(1 << 25) : base[col] | (1 << 25);
        if (p >= P.SWEEP && p <= P.MOW) look = L.staff(p === P.FIX ? 2 : 1, col);
        if (p === P.JUGGLE) look = L.withShirt(L.staff(4, col), col);
        if (p === P.EAT || p === P.DRINK) look = L.withItem(look, p === P.EAT ? L.ITEM.FOOD : L.ITEM.DRINK, col);
        return [look, p, col >> 2, col & 3];
      }; })(p));
      [1, 2, 3].forEach(function (s) { rows.push(function (col) { return [L.withShirt(L.staff(s, col), col ? 8 + col - 1 : 0), col & 1 ? P.WALK : P.STAND, col >> 1, col & 3]; }); });
      for (var c = 0; c < L.COSTUMES; c++) rows.push((function (c) { return function (col) { var lk = L.withShirt(L.staff(4, c), c); return col < 4 ? [lk, P.STAND, 0, col] : col < 6 ? [lk, P.WALK, col - 4, 1 + (col & 1)] : [lk, col < 7 ? P.JUGGLE : P.WAVE, 1, 2]; }; })(c));
      for (var it = 1; it <= 6; it++) rows.push((function (it) { return function (col) { return [L.withItem(base[col] & ~(1 << 25) | (col >= 6 ? 1 << 25 : 0), it, col), col & 1 ? P.WALK : P.STAND, 1, col & 3]; }; })(it));
      var cols = 8, cw = 30, ch = 34, cv = document.createElement('canvas');
      cv.width = cols * cw * z; cv.height = rows.length * ch * z;
      var g = cv.getContext('2d'); g.fillStyle = '#5f9a48'; g.fillRect(0, 0, cv.width, cv.height);
      rows.forEach(function (fn, r) { for (var col = 0; col < cols; col++) {
        var a = fn(col); g.save(); g.setTransform(z, 0, 0, z, (col * cw + cw / 2) * z, (r * ch + ch - 4) * z);
        draw(g, a[0], a[1], a[2], a[3]); g.restore(); } });
      return cv.toDataURL('image/png');
    })()`);
    save('ucp-sheet-z' + z, url);
    console.log('[ui-classic-peeps] wrote ucp-sheet-z' + z);
  }
  // riders as flat rides draw them (R.gfx.rider through a pen): seated, bust,
  // standing, walking, four facings; the top row in flat, the bottom in classic
  const riders = await js(`(function () {
    var GF = G.rides.gfx, z = 3, cw = 28, cv = document.createElement('canvas'), kinds = [GF.SIT, GF.BUST, GF.STAND, GF.WALK];
    cv.width = 16 * cw * z; cv.height = 2 * 34 * z;
    var g = cv.getContext('2d'); g.fillStyle = '#c9c2b0'; g.fillRect(0, 0, cv.width, cv.height);
    ['flat', 'classic'].forEach(function (skin, row) {
      G.skins.set(skin);
      for (var i = 0; i < 16; i++) {
        g.save(); g.setTransform(z, 0, 0, z, (i * cw + cw / 2) * z, (row * 34 + 28) * z);
        GF.rider(G.iso.pen(g, 0), 0, 0, 0, 1000 + i * 7, false, i & 3, kinds[i >> 2], 0);
        g.restore();
      }
    });
    return cv.toDataURL('image/png');
  })()`);
  save('ucp-riders', riders);
  console.log('[ui-classic-peeps] wrote ucp-riders');

  // ---- 2. a crowd in the world
  const cam = await js(`(function () {
    G.debug.play(); G.scenarios.start(${JSON.stringify(process.env.UCP_SCN || 'marigold')}, { seed: 7, quiet: true }); G.ui.closeAllWindows();
    G.weather.setFixed('fair'); var n = G.debug.walkers(${NW}); G.debug.speed(1);
    var d = G.state.walk.demo, sx = 0, sy = 0; d.forEach(function (w) { sx += w.x; sy += w.y; });
    return { n: n, x: sx / d.length, y: sy / d.length }; })()`);
  check(cam.n === NW, NW + ' walkers on the paths');
  await js(`G.classic.peeps.clear(); G.skins.set('classic'); 1`);
  let magenta = 0;
  for (const z of [1, 2]) {
    for (let r = 0; r < 4; r++) {
      await js(`G.debug.zoom(${z}); G.debug.rot(${r}); G.debug.cam(${cam.x}, ${cam.y}, G.map.surfaceZ(${cam.x | 0}, ${cam.y | 0})); 1`);
      await api.frames(40);
      const res = await js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
        for (var i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i + 1] < 16 && d[i + 2] > 240) n++; return { m: n, url: c.toDataURL('image/png') }; })()`);
      magenta += res.m;
      save(`ucp-world-z${z}-r${r}`, res.url);
    }
  }
  // the walkers keep walking: a while longer at zoom 2 so more frames and facings are seen
  await api.frames(240);
  const st = await js(`G.classic.peeps.stats()`);
  console.log('[ui-classic-peeps] ' + NW + ' walkers: ' + JSON.stringify(st) + ', G.sprites.count ' + (await js(`G.sprites.count ? G.sprites.count() : -1`)));
  check(magenta === 0, 'no missing-art magenta in the world');
  check(st.parts > 0 && st.parts <= MAX, `person part sprites bounded (${st.parts} <= ${MAX})`);
  await js(`G.debug.speed(0); 1`);

  // ---- 3. back to flat
  check(await js(`G.skins.set('flat') && G.skins.resolve('peep', 'add') === G.peepGfx.add`), 'flat uses the flat kit again');
};
