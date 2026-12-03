// Browser regression of footpaths below ground and of raised paths laid in one stroke, with real
// mouse input (a --pw script for tools/shot.mjs; exits non-zero with --strict):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/ui-paths.mjs
//   UIP_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-paths.mjs
// Covers: the piece-by-piece mode of the footpath window started at a path end beside a hill (the
// tip names the tunnel, the underground view comes on by itself and goes off again), a stroke
// dragged through the hill (one tip with the sum and the number of pieces, tunnel tiles and
// their price, the mouths), a bridge laid in one stroke at a height chosen with the two height
// buttons, a ramp down into a cutting; the tunnel at four rotations and three zooms with guests
// walking through it (nobody is drawn inside); the hand pointer over a signpost.
// Screenshots go to .tmp/shots/uip-<lang>-<width>-*.png (UIP_OUT=dir puts them elsewhere).
export default async (page, api) => {
  const lang = process.env.UIP_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uip-${lang}-${size.width}`;
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-paths: ' + msg); console.log('[ui-paths] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIP_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const T = (key, params) => js(`G.t(${JSON.stringify(key)}, ${JSON.stringify(params || null)})`);
  const scr = async (x, y, z) => {
    const p = await js(`(function () { var p = G.debug.screen(${x}, ${y}, ${z}); var el = document.elementFromPoint(p.x, p.y); return { x: p.x, y: p.y, on: el ? el.id || el.className : null }; })()`);
    if (p.on !== 'game') throw new Error(`ui-paths: ${x},${y} at ${Math.round(p.x)},${Math.round(p.y)} is covered by "${p.on}"`);
    return p;
  };
  const tip = () => js(`(document.getElementById('tooltip-tool') || {}).innerText || ''`);
  const clickAt = async (p) => { await page.mouse.move(p.x, p.y); await api.frames(2); await page.mouse.down(); await page.mouse.up(); await api.frames(4); };
  const dragTo = async (a, b) => {
    await page.mouse.move(a.x, a.y); await api.frames(2); await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await api.frames(4);
  };
  const money = (cents) => js(`G.fmt.money(${cents})`);

  await js(`G.debug.play(); G.scenarios.startSandbox({ style: 'plains', size: 64, seed: 9, noMoney: false, allUnlocked: true }); 1`);
  await api.frames(6);
  const o = await js(`(function () {
    G.ui.closeAllWindows(); G.debug.speed(0); G.weather.setFixed('fair'); G.debug.lang('${lang}'); G.debug.zoom(1); G.debug.rot(0);
    var e = G.paths.entrances()[0], FREE = { free: true, unlocked: true }, P = G.paths, M = G.map;
    G.terrain.clear({ x0: e.x - 12, y0: e.y - 22, x1: e.x + 12, y1: e.y - 1 }, { free: true });
    var b = new G.scenarios.Builder(e, FREE);
    b.flat(-10, 1, 10, 20); b.street(0, 1, 0, 6);
    var y = e.y - 6, z = P.at(e.x, y).z, u, v;
    for (u = 3; u <= 5; u++) for (v = -1; v <= 1; v++) M.setShape(e.x + u, y + v, z + 4, 0);
    M.changed(e.x, y - 2, e.x + 12, y + 2, true, true);
    for (u = 6; u <= 8; u++) P.place({ x: e.x + u, y: y, style: 'tarmac' }, FREE);
    G.park.setOpen(false);
    G.debug.cam(e.x + 5, y - 3);
    return { e: e, y: y, z: z, tar: G.content.get('path', 'tarmac').cost };
  })()`);
  const X = o.e.x, y = o.y, z = o.z;
  await api.frames(4);

  // ------------------------------------------------ into the hill from a path end
  await js(`G.paths.openWindow('build'); 1`);
  await api.frames(4);
  await clickAt(await scr(X + 6.2, y + 0.5, z));          // the west side of the path end: the cursor goes to the hill tile
  const t1 = await tip(), cost1 = await js(`G.paths.place({ x: ${X} + 5, y: ${y}, z: ${z}, style: 'tarmac' }, { test: true }).cost`);
  check(cost1 > o.tar && t1.includes(await money(cost1)) && t1.includes(await T('path.ug.tunnel')), 'the piece into the hill is priced as a tunnel and the tip says so: "' + t1 + '"');
  check(await js(`G.render.getOption('underground') === true`), 'the underground view comes on by itself');
  await shot('01-into-the-hill');
  // ------------------------------------------------ a stroke through the hill
  const cash0 = await js(`G.finance.cash()`);
  await dragTo(await scr(X + 5.5, y + 0.5, z), await scr(X + 1.5, y + 0.5, z));
  const t2 = await tip(), sum = 3 * cost1 + 2 * o.tar;
  check(t2.includes(await money(sum)) && t2.includes(await T('path.run.n', { n: 5 })), 'a drag of five tiles shows one price for the stroke: "' + t2 + '"');
  await shot('02-stroke');
  await page.mouse.up();
  await api.frames(4);
  const cls = await js(`[1, 2, 3, 4, 5].map(function (u) { var el = G.paths.at(${X} + u, ${y}, ${z}); return el ? G.paths.landClass(el, ${X} + u, ${y}) : -1; }).join(',')`);
  check(cls === '0,0,2,2,2' && (await js(`G.finance.cash()`)) === cash0 - sum, 'released: three tiles in the tunnel, two in the open, paid as shown');
  check(await js(`G.nav.connected(${X}, ${y}, ${z}, ${X} + 8, ${y}, ${z}) && G.render.getOption('underground') === false`), 'the tunnel joins the street, and the land is solid again once the cursor is out');
  await page.keyboard.press('Escape');
  await api.frames(4);

  // ------------------------------------------------ guests walk through; four rotations, three zooms
  await js(`(function () { G.park.setOpen(true); G.debug.guests(50); G.guests.list().forEach(function (g) { g.stay = 1e9; }); G.debug.speed(3); })(); 1`);
  await api.frames(200);
  await js(`G.debug.speed(0); 1`);
  for (const rot of [0, 1, 2, 3]) { await js(`G.debug.rot(${rot}); G.debug.cam(${X} + 4, ${y}); 1`); await api.frames(5); await shot('03-tunnel-rot' + rot); }
  for (const zoom of [0.5, 2]) { await js(`G.debug.rot(0); G.debug.zoom(${zoom}); G.debug.cam(${X} + 4, ${y}); 1`); await api.frames(5); await shot('04-tunnel-zoom' + zoom); }
  await js(`G.debug.zoom(1); G.render.setOption('underground', true); G.debug.cam(${X} + 4, ${y}); 1`);
  await api.frames(5);
  await shot('05-underground-view');
  await js(`G.render.setOption('underground', false); G.debug.cam(${X} + 5, ${y} - 3); 1`);
  await api.frames(4);

  // ------------------------------------------------ a bridge in one stroke, at a chosen height
  await js(`G.paths.openWindow('build'); 1`);
  await api.frames(4);
  const by = y - 6;
  await clickAt(await scr(X + 2.5, by + 0.5, z));
  const up = await js(`(function () { var b = [].slice.call(document.querySelectorAll('#win-paths button')).filter(function (e) { return e.offsetParent && e._tip === 'path.build.higher'; })[0];
    if (!b) return null; var r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  check(up, 'the window has a button that raises the starting height');
  await clickAt(up); await clickAt(up);
  const cashB = await js(`G.finance.cash()`);
  await dragTo(await scr(X + 2.5, by + 0.5, z + 4), await scr(X + 6.5, by + 0.5, z + 4));
  const t3 = await tip(), one = await js(`G.paths.place({ x: ${X} + 2, y: ${by}, z: ${z} + 4, style: 'tarmac' }, { test: true }).cost`);
  check(t3.includes(await money(5 * one)) && t3.includes(await T('path.run.n', { n: 5 })), 'a bridge of five tiles two levels up, one price: "' + t3 + '"');
  await shot('06-bridge-stroke');
  await page.mouse.up();
  await api.frames(4);
  check(await js(`[2, 3, 4, 5, 6].every(function (u) { var el = G.paths.at(${X} + u, ${by}, ${z} + 4); return el && el.z === ${z} + 4 && !G.paths.onGround(el, ${X} + u, ${by}); }) && G.finance.cash() === ${cashB} - ${5 * one}`), 'released: the bridge stands, paid as shown');
  // a ramp down from the plain into a cutting: two pieces down, by the keyboard
  await clickAt(await scr(X + 2.5, by + 3.5, z));
  await page.keyboard.press('v'); await api.frames(3);
  const t4 = await tip();
  check(t4.includes(await T('path.ug.cut')), 'a piece down from the plain lies in a cutting: "' + t4 + '"');
  await page.keyboard.press('Enter'); await api.frames(3);
  await page.keyboard.press('Enter'); await api.frames(3);
  await page.keyboard.press('f'); await api.frames(3);
  const t5 = await tip();
  check(t5.includes(await T('path.ug.tunnel')) && (await js(`G.render.getOption('underground') === true`)), 'two pieces down the next level piece is a tunnel: "' + t5 + '"');
  await page.keyboard.press('Enter'); await api.frames(3);
  await page.keyboard.press('Escape'); await api.frames(4);
  check(await js(`G.render.getOption('underground') === false`), 'putting the tool away gives the land back');
  await shot('07-bridge-and-cutting');
  for (const rot of [1, 2, 3]) { await js(`G.debug.rot(${rot}); G.debug.cam(${X} + 4, ${by} + 2); 1`); await api.frames(5); await shot('08-cutting-rot' + rot); }
  await js(`G.debug.rot(0); G.debug.cam(${X} + 5, ${y} - 3); 1`);
  await api.frames(4);

  // ------------------------------------------------ the pointer over a signpost
  await js(`G.paths.placeItem({ x: ${X} + 7, y: ${y}, item: 'sign', side: 2 }, { free: true }); 1`);
  const cur = async (wx, wy) => { const p = await scr(wx, wy, z); await page.mouse.move(p.x - 3, p.y); await api.frames(3); await page.mouse.move(p.x, p.y); await page.waitForTimeout(260); await api.frames(4); return js(`G.input.canvas.style.cursor`); };
  check((await cur(X + 7.5, y + 0.5)) === 'pointer', 'the pointer is a hand over a signpost that can be clicked');
  check((await cur(X + 8.5, y + 0.5)) !== 'pointer', 'and an arrow over a plain path tile');
  check((await cur(X + 7.5, y + 0.5)) === 'pointer', 'a hand again back on the signpost');
  await page.mouse.down(); await page.mouse.up(); await api.frames(6);
  check(await js(`!!document.getElementById('win-path_sign')`), 'the click opens its window');
  await js(`G.ui.closeAllWindows(); 1`);
  check(await js(`G.errors.count === 0`), 'no errors reported by the game: ' + (await js(`G.errors.list.join(' | ')`)));
};
