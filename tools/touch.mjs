// Touch input through CDP touch events, or synthetic pointer events outside
// Chromium (a --pw script for tools/shot.mjs; needs --touch):
//   node tools/shot.mjs --touch --url file://<repo>/.tmp/x/index.html --strict --pw tools/touch.mjs
// One finger drags the view, two fingers move and pinch-zoom it, a tap uses
// the tool, a pinch with a tool active builds nothing, windows drag by the
// head, and a pinch on a window leaves the page alone.
export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('touch: ' + msg); console.log('[touch] ok  ' + msg); };
  // Chromium takes real touch points through CDP. The other engines have no
  // such channel: there the fingers are pointer events of type "touch" sent
  // to the element under each point (what the game listens to), which
  // exercises the game's handlers but not the engine's own gesture handling.
  let touch;
  if (api.browser === 'chromium' || !api.browser) {
    const cdp = await page.context().newCDPSession(page);
    touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i + 1 })) });
  } else {
    let down = [];
    touch = async (type, pts) => {
      const evs = [];
      if (type === 'touchStart') pts.forEach((p, i) => { if (!down[i]) evs.push(['pointerdown', i, p]); });
      else if (type === 'touchMove') pts.forEach((p, i) => { if (down[i] && (down[i][0] !== p[0] || down[i][1] !== p[1])) evs.push(['pointermove', i, p]); });
      else down.forEach((p, i) => { if (p && !pts[i]) evs.push(['pointerup', i, p]); });
      down = pts.slice();
      await page.evaluate((list) => {
        const targets = (window.__touchTargets = window.__touchTargets || {});
        for (const [name, i, p] of list) {
          // like a real finger: later events go to the element the finger went down on
          if (name === 'pointerdown') targets[i] = document.elementFromPoint(p[0], p[1]);
          const el = targets[i] || document.body;
          const send = (type) => el.dispatchEvent(new PointerEvent(type, { pointerId: 100 + i, pointerType: 'touch', isPrimary: i === 0, clientX: p[0], clientY: p[1], bubbles: true, cancelable: true, composed: true }));
          if (name === 'pointerdown') send('pointerover');        // a finger arrives over the element first
          el.dispatchEvent(new PointerEvent(name, { pointerId: 100 + i, pointerType: 'touch', isPrimary: i === 0, clientX: p[0], clientY: p[1], button: name === 'pointermove' ? -1 : 0, buttons: name === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, composed: true }));
          if (name === 'pointerup') { send('pointerout'); delete targets[i]; }
        }
      }, evs);
    };
  }
  await js(`G.debug.play(); G.debug.newSandbox({seed: 7}); G.debug.speed(0); G.debug.zoom(1); 1`);
  const e = await js(`G.paths.entrances()[0]`);
  await js(`G.debug.cam(${e.x} + 1, ${e.y} + 6, ${e.z}); 1`);
  await api.frames(3);
  const v0 = await js(`G.debug.view()`);
  // one finger drags the view
  await touch('touchStart', [[700, 450]]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [[700 - i * 10, 450 - i * 5]]); await api.frames(1); }
  await touch('touchEnd', []);
  await api.frames(2);
  const s0 = await js(`G.debug.screen(${v0.x}, ${v0.y}, ${v0.z})`);
  check(Math.abs(s0.x - (700 - 80)) <= 3 && Math.abs(s0.y - (450 - 40)) <= 3, 'one finger drags the view 1:1: ' + JSON.stringify(s0));
  // pinch out zooms in, pinch in zooms out, about the fingers
  const z0 = await js(`G.render.main.zoom`);
  await touch('touchStart', [[650, 450]]);
  await touch('touchStart', [[650, 450], [750, 450]]);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [[650 - i * 8, 450], [750 + i * 8, 450]]); await api.frames(1); }
  await touch('touchEnd', []);
  await api.frames(3);
  const z1 = await js(`G.render.main.zoom`);
  check(z1 === z0 * 2, 'spreading two fingers zooms in one level: ' + z0 + ' -> ' + z1);
  await touch('touchStart', [[570, 450]]);
  await touch('touchStart', [[570, 450], [830, 450]]);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [[570 + i * 10, 450], [830 - i * 10, 450]]); await api.frames(1); }
  await touch('touchEnd', []);
  await api.frames(3);
  const z2 = await js(`G.render.main.zoom`);
  check(z2 <= z0, 'pinching zooms out again: ' + z1 + ' -> ' + z2);
  await js(`G.debug.zoom(1); G.debug.cam(${e.x} + 1, ${e.y} + 6, ${e.z}); 1`);
  await api.frames(3);
  // two fingers move the view without zooming
  const a = await js(`G.debug.screen(${e.x} + 1, ${e.y} + 6, ${e.z})`);
  await touch('touchStart', [[600, 400]]);
  await touch('touchStart', [[600, 400], [700, 400]]);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [[600 + i * 10, 400 + i * 10], [700 + i * 10, 400 + i * 10]]); await api.frames(1); }
  await touch('touchEnd', []);
  await api.frames(3);
  const b = await js(`G.debug.screen(${e.x} + 1, ${e.y} + 6, ${e.z})`);
  check(Math.abs(b.x - a.x - 60) <= 3 && Math.abs(b.y - a.y - 60) <= 3 && (await js(`G.render.main.zoom`)) === 1, 'two fingers move the view: ' + JSON.stringify([a, b]));
  // a tap on the toolbar starts a tool; a tap on the land builds; the window's close button ends the tool
  const tb = await page.locator('[data-tb="paths"]').boundingBox();
  await page.touchscreen.tap(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await api.frames(3);
  check(await js(`G.tools.isActive('paths') && !!G.ui.getWindow('paths')`), 'a tap on the toolbar starts the path tool');
  const free = await js(`(function () { for (var y = ${e.y} + 1; y < ${e.y} + 14; y++) if (!G.paths.at(${e.x}, y)) return y; return -1; })()`);
  const p = await js(`G.debug.screen(${e.x} + 0.5, ${free} + 0.5)`);
  await page.touchscreen.tap(p.x, p.y);
  await api.frames(3);
  check(await js(`!!G.paths.at(${e.x}, ${free})`), 'a tap on the land builds a path tile');
  // a pinch while a tool is active must not build
  const n0 = await js(`G.paths.count()`);
  const q = await js(`G.debug.screen(${e.x} + 4.5, ${free} + 3.5)`);
  await touch('touchStart', [[q.x, q.y]]);
  await touch('touchStart', [[q.x, q.y], [q.x + 120, q.y]]);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [[q.x - i * 4, q.y], [q.x + 120 + i * 4, q.y]]); await api.frames(1); }
  await touch('touchEnd', []);
  await api.frames(3);
  const n1 = await js(`G.paths.count()`);
  check(n1 === n0, 'a pinch with a tool active builds nothing: ' + n0 + ' / ' + n1);
  const cb = await page.locator('#win-paths .win-close').boundingBox();
  await page.touchscreen.tap(cb.x + cb.width / 2, cb.y + cb.height / 2);
  await api.frames(3);
  check(await js(`G.tools.active === null && !G.ui.getWindow('paths')`), 'the close button ends the tool on a touch screen');
  // window dragging by touch
  await js(`G.economy.openWindow(); 1`);
  await api.frames(3);
  const hd = await page.locator('#win-finance .win-head').boundingBox();
  await touch('touchStart', [[hd.x + 80, hd.y + 16]]);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [[hd.x + 80 + i * 20, hd.y + 16 + i * 10]]); await api.frames(1); }
  await touch('touchEnd', []);
  await api.frames(3);
  const hd2 = await page.locator('#win-finance .win-head').boundingBox();
  check(Math.abs(hd2.x - hd.x - 120) <= 3 && Math.abs(hd2.y - hd.y - 60) <= 3, 'a window is dragged by its head with a finger');
  // a finger resting on a toolbar button shows its name; a tap leaves no tooltip behind
  const zb = await page.locator('[data-tb="grid"], [data-tb="viewOptions"]').first().boundingBox();
  await touch('touchStart', [[zb.x + zb.width / 2, zb.y + zb.height / 2]]);
  await page.waitForTimeout(700);
  const held = await js(`(function () { var t = document.getElementById('tooltip'); return t.style.display + '|' + t.textContent; })()`);
  await touch('touchEnd', []);
  await api.frames(3);
  check(held.indexOf('block|' + (await js(`G.t('view.title')`))) === 0 && (await js(`document.getElementById('tooltip').style.display`)) === 'none', 'a resting finger shows the tooltip and lifting it hides it: ' + held);
  await page.touchscreen.tap(zb.x + zb.width / 2, zb.y + zb.height / 2);
  await page.waitForTimeout(700);
  check((await js(`document.getElementById('tooltip').style.display`)) === 'none', 'a tap leaves no tooltip behind');
  await js(`G.ui.closeWindow('sys.view'); 1`);
  // a pinch that starts on a window must not zoom the whole page
  const wb = await page.locator('#win-finance .win-body').boundingBox();
  const fx = wb.x + wb.width / 2, fy = wb.y + wb.height / 2;
  await touch('touchStart', [[fx, fy]]);
  await touch('touchStart', [[fx, fy], [fx + 60, fy]]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [[fx - i * 8, fy], [fx + 60 + i * 12, fy]]); await api.frames(1); }
  await touch('touchEnd', []);
  await api.frames(3);
  const vv = await js(`({ scale: window.visualViewport ? window.visualViewport.scale : 1, left: window.visualViewport ? window.visualViewport.offsetLeft : 0, zoom: G.render.main.zoom })`);
  check(Math.abs(vv.scale - 1) < 0.001 && vv.left === 0, 'a pinch on a window does not zoom the page: ' + JSON.stringify(vv));
  await api.shot((process.env.SMOKE_OUT || '.tmp/shots') + '/touch.png');
  check((await js(`G.errors.count`)) === 0, 'no errors');
};
