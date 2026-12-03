// Construction rights in the browser (track G-RIGHTS): the Ribbon scenario
// with its rights for sale, the land window switched to rights, the
// ownership overlay showing land for sale, rights for sale and rights held
// (after buying a block of them), and a footbridge and an elevated railway
// across the rights land. Checks that the window names the rights price,
// that the overlay draws, and that no missing-art colour shows.
//
//   node tools/shot.mjs --pw tools/ui-rights.mjs
//
// Screenshots: .tmp/shots/uir-<what>.png (UIR_OUT sets the folder; UIR_LANG=zh in Chinese)
export default async function (page, api) {
  const js = (code) => api.evalJs(code);
  const out = process.env.UIR_OUT || '.tmp/shots';
  const shot = (name) => api.shot(`${out}/uir-${name}.png`);
  const fails = [];
  const check = (ok, msg) => { console.log((ok ? 'ok    ' : 'FAIL  ') + msg); if (!ok) fails.push(msg); };
  const magenta = () => js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) n++; return n; })()`);
  if (process.env.UIR_LANG) await js(`G.i18n.setLang('${process.env.UIR_LANG}', { noPersist: true }); true`);

  // a block of rights for sale that is 2 deep and at least 4 long, and the camera on it
  const spot = await js(`(function () {
    G.debug.play(); var r = G.scenarios.start('ribbon', { force: true, quiet: true });
    G.debug.speed(0); G.weather.setFixed('fair'); G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel();
    G.finance.setCash(5e7);
    var m = G.map, W = m.W, best = null;
    for (var y = 1; y < m.H - 2; y++) for (var x = 1; x < W - 5; x++) {
      var ok = true;
      for (var b = 0; b < 2 && ok; b++) for (var a = 0; a < 4 && ok; a++) if (m.own[(y + b) * W + x + a] !== 3) ok = false;
      if (ok) { best = { x: x, y: y }; break; }
    }
    return { ok: r && r.ok, spot: best, n: G.terrain.forSale().rights };
  })()`);
  check(spot.ok && spot.spot && spot.n >= 30, 'Ribbon sells construction rights: ' + JSON.stringify(spot));
  const s = spot.spot;
  await js(`G.debug.zoom(1); G.debug.rot(0); G.debug.cam(${s.x} + 2, ${s.y} + 1); G.terrain.ui.activate('buy'); 1`);
  await api.frames(4);
  // switch the window to rights through its tab
  await page.locator('#win-terrain button', { hasText: await js(`G.t('terrain.buy.rights')`) }).first().click();
  await api.frames(3);
  const win = await js(`(function () { var t = document.querySelector('#win-terrain .win-body').innerText;
    return { mode: G.terrain.ui.state.buy, price: t.indexOf(G.fmt.money(G.terrain.rightsPrice())) >= 0, legend: t.indexOf(G.t('terrain.legend.rightsHeld')) >= 0, hint: t.indexOf(G.t('terrain.hint.buyRights').slice(0, 12)) >= 0 }; })()`);
  check(win.mode === 'rights' && win.price && win.legend && win.hint, 'the window in rights mode names the price, the legend and the hint: ' + JSON.stringify(win));
  check(await js(`!!G.render.opt.ownership`), 'the ownership overlay is on');
  // buy part of the strip: the overlay then shows rights held beside rights for sale
  const buy = await js(`(function () { var r = G.terrain.buyLand({ x0: ${s.x}, y0: ${s.y}, x1: ${s.x} + 2, y1: ${s.y} + 1, mode: 'rights' }); return { ok: r.ok, n: r.changed, err: r.err }; })()`);
  check(buy.ok && buy.n === 6, 'six tiles of rights bought: ' + JSON.stringify(buy));
  await api.frames(3);
  check((await magenta()) === 0, 'no missing art');
  await shot('window');

  // a footbridge from the park across the rights land, and an elevated railway beside it
  const built = await js(`(function () {
    var m = G.map, x0 = ${s.x}, y = ${s.y}, z = m.maxZ(x0, y), k;
    for (k = 0; k < 3; k++) z = Math.max(z, m.maxZ(x0 + k, y), m.maxZ(x0 + k, y + 1));
    var hz = z + 5, n = 0, errs = [];
    for (k = -1; k <= 3; k++) { if (!m.inPark(x0 + k, y)) continue; var r = G.paths.place({ x: x0 + k, y: y, style: 'paving', z: hz }); if (r.ok) n++; else errs.push(r.err); }
    var ground = G.paths.place({ x: x0 + 1, y: y + 1, style: 'paving' }, { test: true }).err;
    return { bridge: n, errs: errs, ground: ground };
  })()`);
  check(built.bridge >= 3 && built.ground === 'err.rightsOnly', 'a footbridge over rights land, and no path on its ground: ' + JSON.stringify(built));
  await js(`G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel(); G.render.setOption('ownership', true); G.debug.zoom(2); 1`);
  for (let rot = 0; rot < 4; rot++) {
    await js(`G.debug.rot(${rot}); G.debug.cam(${s.x} + 1.5, ${s.y} + 1); G.render.main.draw(); 1`);
    await api.frames(2);
    check((await magenta()) === 0, 'overlay rotation ' + rot + ': no missing art');
    await shot('overlay-r' + rot);
  }
  if (fails.length) throw new Error(fails.length + ' check(s) failed');
}
