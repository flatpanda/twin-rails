// Browser regression for what the verification pass fixed in the UI (a --pw
// script for tools/shot.mjs, found by tools/check.mjs):
//   VFY_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-verify.mjs
// Screenshots go to VFY_OUT (default .tmp/shots) as vfy-<lang>-<width>-*.png.
//   * the cost of a dragged row is one summed label, not a pile of them
//   * a queue line laid click by click beside a footpath is one line
//   * a dragged path that skips a tile (a tree in the way) says so at the tile
//   * a right-click removes a path tile, a path item or a piece of scenery
//     and keeps the tool; on bare land it puts the tool away
//   * the toolbar button of a window lights with the window, not later
//   * a number of one takes the singular in English
//   * the shortcut list carries the tool keys of every module, each once
export default async (page, api) => {
  const lang = process.env.VFY_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `vfy-${lang}-${size.width}`;
  const js = (code) => api.evalJs(code);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-verify: ' + msg); console.log('[ui-verify] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.VFY_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const at = async (x, y) => {
    const p = await js(`(function () { var p = G.debug.screen(${x} + 0.5, ${y} + 0.5); var el = document.elementFromPoint(p.x, p.y); return { x: p.x, y: p.y, on: el ? el.id || el.className : null }; })()`);
    if (p.on !== 'game') throw new Error(`ui-verify: tile ${x},${y} is covered by "${p.on}"`);
    return p;
  };
  const click = async (x, y, button) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await api.frames(2); await page.mouse.click(p.x, p.y, { button: button || 'left' }); await api.frames(3); };
  const drag = async (x0, y0, x1, y1) => {
    const a = await at(x0, y0), b = await at(x1, y1);
    await page.mouse.move(a.x, a.y); await api.frames(1); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 12 }); await api.frames(1); await page.mouse.up(); await api.frames(2);
  };
  const state = () => js(`({ tool: G.tools.active ? G.tools.active.id : null, wins: Object.keys(G.ui.windows).sort(),
    lit: [].filter.call(document.querySelectorAll('#toolbar [data-group="build"] .tb-btn.active'), function (b) { return b.style.display !== 'none'; }).map(function (b) { return b.getAttribute('data-tb'); }) })`);

  await js(`G.debug.play(); G.newGame({ seed: 7, sandbox: true, generator: G.mapgen.flat, scenario: { cash: 5000000 } }); G.debug.onNewGame(); G.debug.speed(0); G.debug.lang('${lang}');
    G.debug.zoom(1); G.debug.rot(0); G.debug.cam(31, 30); 1`);
  await api.frames(4);

  // ---- a queue line clicked tile by tile along a footpath
  await page.keyboard.press('p');
  await api.frames(2);
  await drag(30, 26, 30, 34);                                           // the footpath
  const labels = await js(`G.ui.floatCount()`);
  check(labels >= 1 && labels <= 2, 'a dragged path shows one summed cost label, not one per tile (' + labels + ')');
  await shot('0-drag-label');
  const kind = (i) => page.locator('#win-paths .w-tabs').nth(1).locator('.w-tab').nth(i).click();
  await kind(1);
  await api.frames(2);
  for (let y = 33; y >= 27; y--) await click(31, y);                    // seven queue tiles beside it, one click each
  let chain = await js(`G.paths.queueChain(31, 27, G.paths.at(31, 27).z).length`);
  check(chain === 7, 'seven queue tiles clicked one by one beside a footpath are one line (' + chain + ')');
  // the same in two drags, the second going on where the first stopped, round a corner
  await drag(33, 33, 33, 30);
  await drag(33, 29, 33, 27);
  await click(34, 27); await click(35, 27);
  chain = await js(`G.paths.queueChain(35, 27, G.paths.at(35, 27).z).length`);
  check(chain === 9, 'two drags and two clicks make one line of nine (' + chain + ')');
  // a tile clicked on its own beside the middle of a line starts a lane of its own
  await click(32, 30);
  check((await js(`G.paths.queueChain(31, 27, G.paths.at(31, 27).z).length`)) === 7, 'a tile clicked beside the middle of a line leaves that line alone');
  await shot('1-queues');

  // ---- a dragged path that has to skip a tile says so at that tile
  await kind(0);
  await api.frames(2);
  // (with the option "building clears small scenery" switched off; with it on, as it is by default, the
  // oak gives way: stage 5b, tools/ui-cross.mjs covers that side)
  check(await js(`G.prefs.set('clearScenery', false) && G.scenery.place({ x: 28, y: 36, id: 'tree.oak' }, { free: true }).ok`), 'an oak stands in the way');
  await page.waitForTimeout(1500);                                      // the cost labels of the strokes above are gone
  const f0 = await js(`G.ui.floatCount()`);
  await drag(26, 36, 30, 36);
  const gap = await js(`[26, 27, 28, 29, 30].map(function (x) { return G.paths.at(x, 36) ? 1 : 0; }).join('')`);
  check(gap === '11011' && (await js(`G.ui.floatCount()`)) >= f0 + 2, 'a path dragged across a tree skips its tile and a label at that tile says why (' + gap + ')');
  await shot('1b-skipped');
  await js(`G.prefs.set('clearScenery', true); 1`);
  await drag(27, 36, 29, 36);
  check(await js(`!!G.paths.at(28, 36) && !G.map.elementsAt(28, 36).some(function (e) { return e.t === 'scenery'; })`), 'with the option on again the same drag takes the oak out and lays the tile');

  // ---- right-click: remove what the tool is about, else put the tool away
  await click(30, 30, 'right');
  let s = await state();
  check(!(await js(`!!G.paths.at(30, 30)`)) && s.tool === 'paths' && s.wins.includes('paths'), 'a right-click on a footpath removes that tile and keeps the tool');
  await click(30, 30);
  await js(`G.paths.placeItem({ x: 30, y: 28, item: 'bench' }); 1`);
  await page.locator('#win-paths .win-body > .w-tabs .w-tab').nth(2).click();
  await api.frames(2);
  await click(30, 28, 'right');
  check(!(await js(`G.paths.itemAt(30, 28)`)) && !!(await js(`!!G.paths.at(30, 28)`)), 'in the items mode it removes the bench and leaves the path');
  await click(26, 30, 'right');
  s = await state();
  check(s.tool === null && !s.wins.includes('paths') && !s.lit.length, 'on bare land it puts the tool and its window away');
  await page.keyboard.press('c');
  await api.frames(3);
  const n0 = await js(`G.scenery.totals().count`);
  await click(26, 30);
  check((await js(`G.scenery.totals().count`)) === n0 + 1, 'the scenery tool plants a piece');
  await click(26, 30, 'right');
  s = await state();
  check((await js(`G.scenery.totals().count`)) === n0 && s.tool === 'scenery.place', 'a right-click on it removes it and keeps the tool');
  await click(26, 33, 'right');
  check((await state()).tool === null, 'and on bare land the scenery tool goes away');

  // ---- the toolbar follows a window at once
  await page.keyboard.press('n');
  await api.frames(2);
  s = await state();
  check(s.wins.includes('ride.new') && s.lit.join() === 'rides.new', 'the New ride button is lit two frames after N ' + JSON.stringify(s.lit));
  await page.keyboard.press('Escape');
  await api.frames(2);
  check(!(await state()).lit.length, 'and dark again after Escape');

  // ---- one of a thing
  const one = await js(`(function () { var l = G.i18n.lang; G.i18n.setLang('en', { noPersist: true });
    var o = [G.t('ride.fmt.months', { n: 1 }), G.t('ride.fmt.months', { n: 2 }), G.t('ride.ph.run', { n: 1 }), G.t('track.total.val', { n: 1, len: 4, cost: '$54' }), G.t('terrain.tip.clear', { n: 1, cost: '$5' }), G.t('guest.days', { n: 1 })];
    G.i18n.setLang(l, { noPersist: true }); return o; })()`);
  check(one.join(' | ') === '1 month | 2 months | running with 1 rider | 1 piece, 4 m, $54 | 1 piece: $5 | 1 day', 'singular and plural: ' + one.join(' | '));

  // ---- the shortcut list: every module describes the keys of its own tools
  const notes = await js(`G.keys.notes().map(function (n) { return n.id; })`);
  for (const id of ['terrain.step', 'terrain.level', 'terrain.brush', 'path.build', 'scenery.remove', 'track.start', 'track.build', 'rotate']) check(notes.includes(id), 'tool keys described: ' + id);
  check(new Set(notes).size === notes.length, 'each once');
  await js(`G.ui.openMenu('keys'); 1`);
  await api.frames(3);
  const text = await page.evaluate(() => { const w = document.querySelector('#win-sys_menu'); return w ? w.innerText : ''; });
  check(text.includes(lang === 'zh' ? '轨道施工' : 'Track construction') && !/help\.key|track\.key|path\.key/.test(text), 'the list names them in words');
  await shot('2-keys');
  await js(`G.ui.closeAllWindows(); 1`);
  check((await js(`G.errors.count`)) === 0, 'no errors');
};
