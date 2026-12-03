// Browser regression of the landscaping and scenery tools with real mouse and
// keyboard input (a --pw script for tools/shot.mjs; exits non-zero with --strict):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/ui-world.mjs
//   UIW_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-world.mjs
// Covers: the scenery window arms its tool and shows the true state (six
// tabs, a recent row, themed sets one at a time); water pieces that stand in
// a pond and follow its level; an arch over a street; land whose price
// climbs and says so before buying; the park name in both languages; the
// water tool refuses a flat lawn and fills a pit; land and water by click,
// Shift+click, keys and drag, with the height in the tip; a hill that stops
// at the park border; level mode; the bulldozer's options with one total;
// the scenery inspect window; a planted sandbox map with its start field;
// every scenery sprite inside the box it declares. Screenshots go to
// .tmp/shots/uiw-<lang>-<width>-*.png (UIW_OUT=dir puts them elsewhere).
// Runs against the release build as well as a dev build.
export default async (page, api) => {
  const lang = process.env.UIW_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uiw-${lang}-${size.width}`;
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-world: ' + msg); console.log('[ui-world] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIW_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const state = () => js(`({ tool: G.tools.active ? G.tools.active.id : null, wins: Object.keys(G.ui.windows), cash: G.finance.cash(),
    tip: (document.getElementById('tooltip-tool') || {}).innerText || '' })`);
  // Page position of a point of tile (x, y); fails when a window covers it.
  const at = async (x, y, o) => {
    const p = await js(`(function () { var z = ${o && o.z !== undefined ? o.z : `G.map.surfaceZ(${x} + 0.5, ${y} + 0.5)`}; var p = G.debug.screen(${x} + 0.5, ${y} + 0.5, z);
      var el = document.elementFromPoint(p.x, p.y); return { x: p.x, y: p.y, on: el ? el.id || el.className : null }; })()`);
    if (p.on !== 'game') throw new Error(`ui-world: tile ${x},${y} at ${Math.round(p.x)},${Math.round(p.y)} is covered by "${p.on}"`);
    return p;
  };
  const hover = async (x, y, o) => { const p = await at(x, y, o); await page.mouse.move(p.x, p.y); await api.frames(3); return p; };
  const click = async (x, y, o) => { await hover(x, y, o); await page.mouse.down(); await page.mouse.up(); await api.frames(3); };
  const dragBy = async (x, y, dy, o) => { const p = await hover(x, y, o); await page.mouse.down(); await page.mouse.move(p.x, p.y + dy, { steps: 6 }); await api.frames(1); await page.mouse.up(); await api.frames(3); };
  const key = async (k) => { await page.keyboard.press(k); await api.frames(3); };

  // ------------------------------------------------ the first scenario
  await js(`G.debug.play(); G.scenarios.start('meadow', { force: true, quiet: true }); 1`);
  await api.frames(6);
  await js(`G.ui.closeAllWindows(); G.debug.speed(0); G.debug.lang('${lang}'); G.weather.setFixed('fair'); G.debug.zoom(1); G.debug.rot(0); 1`);
  const e = await js(`G.paths.entrances()[0]`);
  const X = e.x, Y = e.y, Z = e.z;
  await js(`G.debug.cam(${X} + 4, ${Y} - 7, ${Z}); 1`);
  await api.frames(4);
  // the start field: a street and plots on both sides without earthworks
  check(await js(`(function () { var m = G.map; for (var y = ${Y - 12}; y <= ${Y - 1}; y++) for (var x = ${X - 9}; x <= ${X + 9}; x++) if (!m.isFlat(x, y) || m.minZ(x, y) !== ${Z} || m.waterZ(x, y) || !m.isOwned(x, y)) return false; return true; })()`),
    'the start field at the gate is flat, dry park land (19 x 12 tiles)');
  const count = () => js(`G.scenery.totals().count`);

  // ------------------------------------------------ scenery: the window arms its tool
  await key('c');
  let s = await state();
  check(s.tool === 'scenery.place' && s.wins.includes('scenery'), 'C opens the scenery window with the tool armed');
  const shown = await js(`G.scenery.ui.state.id`);
  check(await js(`(function () { var d = G.content.get('scenery', '${shown}'), w = document.querySelector('#win-scenery .win-body'); return w.innerText.indexOf(G.t(d.nameKey)) >= 0 && w.innerText.indexOf(G.fmt.money(d.cost)) >= 0; })()`), 'the window names the armed piece and its price');
  const n0 = await count();
  await click(X + 3, Y - 3);
  check((await count()) === n0 + 1, 'the first click on the land places it');
  await shot('1-scenery');
  await key('Escape');
  s = await state();
  check(s.tool === null && !s.wins.includes('scenery'), 'Escape puts the tool and its window away together');
  await key('c');
  await page.locator('#win-scenery .win-body button:has(canvas)').nth(3).click();
  await api.frames(2);
  const picked = await js(`G.scenery.ui.state.id`);
  await page.locator('#win-scenery .win-close').click();
  await api.frames(3);
  check((await state()).tool === null, 'closing the window cancels the tool');
  await page.locator('[data-tb="scenery"]').click();
  await api.frames(3);
  s = await state();
  check(s.tool === 'scenery.place' && (await js(`G.scenery.ui.state.id`)) === picked && picked !== shown, 'reopened, it is armed with the piece chosen last');
  await click(X + 4, Y - 3);
  check((await count()) === n0 + 2, 'and places at once');
  await key('Delete');
  await hover(X + 4, Y - 3, { z: Z + 4 });
  s = await state();
  check(/\+/.test(s.tip), 'remove mode shows the refund at the pointer: ' + s.tip);
  await key('Delete');
  await key('Escape');

  // ------------------------------------------------ land: click, Shift+click, keys, drag
  await key('l');
  const lx = X + 6, ly = Y - 5, zOf = () => js(`G.map.minZ(${lx}, ${ly})`);
  await hover(lx, ly);
  s = await state();
  check(s.tool === 'terrain.land' && s.tip.indexOf(String(Z / 2)) >= 0 && s.tip.indexOf('▲') >= 0, 'the land tip shows the height and both prices: ' + s.tip);
  check(await js(`document.querySelector('#win-terrain .win-body').innerText.indexOf('${Z / 2}') >= 0`), 'and so does the window');
  await click(lx, ly);
  check((await zOf()) === Z + 2, 'a click raises the tile one step');
  await hover(lx, ly);
  await page.keyboard.down('Shift'); await page.mouse.down(); await page.mouse.up(); await page.keyboard.up('Shift'); await api.frames(3);
  check((await zOf()) === Z, 'Shift+click lowers it');
  await hover(lx, ly);
  await key('t'); await key('t');
  check((await zOf()) === Z + 4, 'T raises, twice on the same tile while the pointer rests');
  await key('v'); await key('PageDown');
  check((await zOf()) === Z, 'V and Page Down lower');
  await dragBy(lx, ly, 36);
  check((await zOf()) === Z - 4, 'a drag digs two steps');
  // a hill at the park border stops there
  const own = await js(`(function () { var x = ${X}; while (G.map.isOwned(x + 1, ${Y - 6})) x++; return x; })()`);
  await js(`G.debug.cam(${own} - 2, ${Y} - 6, ${Z}); 1`);
  await api.frames(3);
  await page.locator('#win-terrain .w-col:visible .w-tabs >> nth=0 >> .w-tab').nth(1).click();
  for (let i = 0; i < 4; i++) await page.keyboard.press(']');
  const before = await js(`JSON.stringify([G.map.corners(${own + 1}, ${Y - 6}), G.map.minZ(${own - 1}, ${Y - 6})])`);
  await click(own - 1, Y - 6);
  check((await js(`JSON.stringify([G.map.corners(${own + 1}, ${Y - 6}), G.map.minZ(${own - 1}, ${Y - 6}) - 2])`)) === before, 'a hill at the park border rises inside and leaves foreign land alone');
  await shot('2-hill-border');
  for (let i = 0; i < 4; i++) await page.keyboard.press('[');
  // level mode: Enter flattens the spot under the pointer
  await js(`G.debug.cam(${X} + 4, ${Y} - 7, ${Z}); G.terrain.adjust({ x: ${X + 8}, y: ${Y - 3}, corner: 0, delta: 1 }, { free: true }); 1`);
  await api.frames(3);
  await page.locator('#win-terrain .w-col:visible .w-tabs >> nth=0 >> .w-tab').nth(2).click();
  await hover(X + 8, Y - 3);
  await key('Enter');
  check(await js(`G.map.isFlat(${X + 8}, ${Y - 3})`), 'level mode: Enter flattens the tile under the pointer');
  await page.locator('#win-terrain .w-col:visible .w-tabs >> nth=0 >> .w-tab').nth(0).click();

  // ------------------------------------------------ water: only in hollows
  await page.locator('[data-tb="terrain.water"]').click();
  await api.frames(3);
  await dragBy(X + 3, Y - 8, -20);
  await click(X + 3, Y - 8);
  s = await state();
  check((await js(`G.map.waterZ(${X + 3}, ${Y - 8})`)) === 0 && s.tip.length > 12 && s.tip.indexOf('▲') < 0, 'a flat lawn holds no water and the pointer says why: ' + s.tip);
  await shot('3-water-refused');
  // the floor of a pit two steps deep is hidden behind its near rim: aim at its far wall
  await hover(lx, ly - 0.5, { z: Z - 1 });
  await page.mouse.down(); await page.mouse.up(); await api.frames(3);
  check((await js(`G.map.waterZ(${lx}, ${ly})`)) === Z - 3, 'a click on the wall of the pit floods the pit');
  await key('t');
  check((await js(`G.map.waterZ(${lx}, ${ly})`)) === Z - 1, 'T raises the pond to just below its rim');
  await key('t');
  check((await js(`G.map.waterZ(${lx}, ${ly})`)) === Z - 1, 'and no further');
  s = await state();
  check(s.tip.indexOf(String((Z - 1) / 2)) >= 0, 'the tip shows the water level: ' + s.tip);
  await shot('4-pond');
  await key('v');
  check((await js(`G.map.waterZ(${lx}, ${ly})`)) === Z - 3, 'V lowers it');
  await key('Escape');
  s = await state();
  check(s.tool === null && !s.wins.includes('terrain'), 'Escape closes the landscaping window with its tool');

  // ------------------------------------------------ bulldozer: options, one total
  await js(`(function () { var P = G.paths, o = { free: true }; for (var x = ${X + 2}; x <= ${X + 6}; x++) P.place({ x: x, y: ${Y - 2}, style: 'tarmac' }, o);
    P.placeItem({ x: ${X + 4}, y: ${Y - 2}, item: 'bench' }, o); P.placeItem({ x: ${X + 5}, y: ${Y - 2}, item: 'bin' }, o); return 1; })()`);
  const sweep = async () => {
    const a = await at(X + 2, Y - 3), b = await at(X + 6, Y - 2);
    await page.mouse.move(a.x, a.y); await api.frames(2); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await api.frames(3);
    return js(`G.terrain.ui.tools.clear.state.res`);
  };
  const letGo = async () => { await page.keyboard.press('Escape'); await page.mouse.up(); await api.frames(2); await page.keyboard.press('b'); await api.frames(3); };
  await key('b');
  let r = await sweep();
  check(r.ok && r.count === 2 && r.parts.scenery === 2, 'the bulldozer takes scenery only by default');
  await letGo();
  await page.locator('#win-terrain .w-toggle:visible').nth(2).click();
  await api.frames(2);
  r = await sweep();
  check(r.count === 4 && r.parts.item === 2, 'with path furniture switched on: two trees, two items');
  await letGo();
  await page.locator('#win-terrain .w-toggle:visible').nth(1).click();
  await api.frames(2);
  r = await sweep();
  s = await state();
  check(r.count === 7 && r.parts.path === 5 && s.tip.indexOf(G_money(-r.cost)) >= 0, 'with paths switched on: two trees and five paths, one total at the pointer: ' + s.tip);
  await shot('5-bulldozer');
  const cash = s.cash;
  await page.mouse.up();
  await api.frames(3);
  s = await state();
  check(s.cash === cash - r.cost && (await js(`!G.paths.at(${X + 4}, ${Y - 2})`)), 'letting go clears the lot for one refund');
  await key('Escape');

  // ------------------------------------------------ inspect a standing piece
  await js(`(function () { var S = G.scenery, o = { free: true, unlocked: true };
    S.place({ id: 'urn', x: ${X + 3}, y: ${Y - 5}, q: 2 }, o); S.place({ id: 'statue.bronze', x: ${X + 4}, y: ${Y - 5}, q: 2 }, o);
    S.place({ id: 'story.cottage', x: ${X + 6}, y: ${Y - 9} }, o); return 1; })()`);
  await api.frames(3);
  const poke = async (wx, wy, dz) => {
    const p = await js(`G.debug.screen(${wx}, ${wy}, G.map.surfaceZ(${wx}, ${wy}) + ${dz})`);
    await page.mouse.move(p.x, p.y); await api.frames(4); await page.mouse.down(); await page.mouse.up(); await api.frames(4);
  };
  await poke(X + 3.75, Y - 4.25, 2);
  s = await state();
  check(s.wins.includes('scenery.inspect') && s.tool === null, 'a click on a piece opens its inspect window');
  await page.locator('#win-scenery_inspect .w-swatch').nth(5).click();
  await api.frames(3);
  check(!!(await js(`G.map.elementsAt(${X + 3}, ${Y - 5})[0].col`)), 'a swatch repaints it');
  await shot('6-inspect');
  await poke(X + 4.75, Y - 4.25, 3);
  const d0 = await js(`G.map.elementsAt(${X + 4}, ${Y - 5})[0].dir | 0`);
  await page.locator('#win-scenery_inspect .w-btn.small').first().click();
  await api.frames(3);
  check((await js(`G.map.elementsAt(${X + 4}, ${Y - 5})[0].dir | 0`)) === ((d0 + 1) & 3), 'Turn rotates the statue');
  await poke(X + 7, Y - 8, 4);
  const cash2 = (await state()).cash;
  await page.locator('#win-scenery_inspect .w-btn.danger').click();
  await api.frames(3);
  s = await state();
  check(!s.wins.includes('scenery.inspect') && s.cash === cash2 + 12000 && (await js(`!G.map.elementsAt(${X + 6}, ${Y - 9}).length`)), 'Remove refunds half the price and closes the window');
  await poke(X + 3.75, Y - 4.25, 2);
  await page.locator('#win-scenery_inspect .w-btn.small').last().click();
  await api.frames(3);
  s = await state();
  check(s.tool === 'scenery.place' && (await js(`G.scenery.ui.state.id`)) === 'urn' && s.wins.includes('scenery') && !s.wins.includes('scenery.inspect'), 'Build more takes up the scenery tool with that piece');
  await key('Escape');

  // ------------------------------------------------ the larger catalogue: water pieces, recents, themed sets
  await js(`(function () { var T = G.terrain, o = { free: true };
    T.clear({ x0: ${X + 7}, y0: ${Y - 11}, x1: ${X + 11}, y1: ${Y - 7} }, o);
    T.adjust({ x: ${X + 9}, y: ${Y - 9}, size: 3, delta: -2 }, o);
    return T.setWater({ x: ${X + 9}, y: ${Y - 9}, level: ${Z - 1} }, o).ok && G.debug.unlockAll(true); })()`);
  await api.frames(3);
  const locked = await js(`G.scenery.list().filter(function (d) { return !G.scenery.available(d.id); }).length`);
  check(locked === 0, 'with everything developed every piece is offered, companions included');
  await js(`G.scenery.ui.open('water'); 1`);
  await api.frames(3);
  // (six until the landmarks got a tab of their own in stage 6)
  check((await page.locator('#win-scenery .win-tab').count()) === 7, 'the scenery window has seven tabs: fountains and water have their own, and so have the landmarks');
  // an edge piece fills its button: the picture is fitted to what the piece covers, not to its sprite box
  await js(`G.scenery.ui.open('wall'); 1`);
  await api.frames(3);
  const ink = await page.evaluate(() => [...document.querySelectorAll('#win-scenery [data-piece]')].filter((b) => b.offsetParent).map((b) => {
    const cv = b.querySelector('canvas'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let x0 = cv.width, x1 = -1, y0 = cv.height, y1 = -1;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { id: b.getAttribute('data-piece'), fill: Math.max((x1 - x0 + 1) / cv.width, (y1 - y0 + 1) / cv.height) };
  }));
  const small = ink.filter((c) => c.fill < 0.7).map((c) => c.id + ' ' + c.fill.toFixed(2));
  check(ink.length >= 14 && !small.length, 'the pictures of the edge pieces fill their buttons: ' + ink.length + ' pieces' + (small.length ? ', small: ' + small.join(', ') : ''));
  await js(`G.scenery.ui.open('water'); 1`);
  await api.frames(3);
  await page.locator('#win-scenery [data-piece="water.lily"]:visible').first().click();
  await api.frames(2);
  await hover(X + 5, Y - 6);
  s = await state();
  const needWater = await js(`G.t('scenery.err.needWater')`);
  check(s.tip === needWater, 'a lily over the lawn says that it stands in water: ' + s.tip);
  const n1 = await count();
  await click(X + 9, Y - 9, { z: Z - 1 });
  check((await count()) === n1 + 1 && (await js(`G.map.findElement(${X + 9}, ${Y - 9}, 'scenery').z`)) === Z - 1, 'a click on the pond plants it at the water level');
  await page.locator('#win-scenery [data-piece="water.jet"]:visible').first().click();
  await click(X + 10, Y - 8, { z: Z - 1 });
  check((await count()) === n1 + 2, 'and a lake jet beside it');
  const valueKey = await js(`G.t('scenery.value')`);
  // (a backslash in this template literal must be doubled: `\d` alone reaches the page as `d`)
  const shownValue = await js(`(function () { var t = document.querySelector('#win-scenery .win-body').innerText, i = t.indexOf(${JSON.stringify(valueKey)}), p = G.input.pointer();
    var m = i >= 0 ? /(\\d+)/.exec(t.slice(i + ${JSON.stringify(valueKey)}.length, i + 60)) : null;
    return { shown: m ? +m[1] : null, sim: p && p.onMap ? Math.round(G.scenery.scoreAt(p.x, p.y, 2)) : null }; })()`);
  check(shownValue.shown !== null && shownValue.shown === shownValue.sim && shownValue.sim > 0,
    `the window shows the scenery value where the pointer is, as the guests feel it: ${shownValue.shown} (sim ${shownValue.sim})`);
  // the pond is dug two steps deep (bed at Z - 4): the water falls and rises under them, they go with it
  const jetZ = () => js(`G.map.findElement(${X + 10}, ${Y - 8}, 'scenery').z`);
  await js(`G.terrain.setWater({ x: ${X + 9}, y: ${Y - 9}, level: ${Z - 3} }, { free: true }); 1`);
  check((await jetZ()) === Z - 3, 'they follow the water down');
  await js(`G.terrain.setWater({ x: ${X + 9}, y: ${Y - 9}, level: 0 }, { free: true }); 1`);
  check((await jetZ()) === Z - 4 && (await js(`G.map.findElement(${X + 9}, ${Y - 9}, 'scenery').z`)) === Z - 4, 'a drained pond leaves them on its bed, not in the air or under it');
  // ... where the jet stops playing: the picture of the dry bed has none of the pale spray of its water
  // (white in flat; light blue in classic, whose one-pixel jet the zoom-1 scaling blends)
  await api.frames(4);
  const white = async (z) => page.evaluate(([px, py]) => {
    const cv = document.createElement('canvas'), src = document.querySelector('canvas');
    cv.width = 40; cv.height = 90;
    const k = src.width / src.getBoundingClientRect().width;
    cv.getContext('2d').drawImage(src, (px - 20) * k, (py - 88) * k, 40 * k, 90 * k, 0, 0, 40, 90);
    const d = cv.getContext('2d').getImageData(0, 0, 40, 90).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] > 195 && d[i + 2] > 225) n++;
    return n;
  }, await js(`(function () { var p = G.debug.screen(${X + 10.5}, ${Y - 7.5}, ${z}); return [p.x, p.y]; })()`));
  const dryWhite = await white(Z - 4);
  await shot('8a-pond-drained');
  check((await js(`G.scenery.tileScore(${X + 10}, ${Y - 8})`)) === (await js(`G.content.get('scenery', 'water.jet').score * G.scenery.DRY_FACTOR`)), 'a dry lake jet counts for a quarter');
  await js(`G.terrain.setWater({ x: ${X + 9}, y: ${Y - 9}, level: ${Z - 1} }, { free: true }); 1`);
  check((await jetZ()) === Z - 1, 'and up again when it fills');
  await api.frames(8);
  const wetWhite = await white(Z - 1);
  check(dryWhite < 4 && wetWhite > 20, `the lake jet plays in water and stands dry without it: ${wetWhite} spray pixels wet, ${dryWhite} dry`);
  await shot('8-pond-pieces');
  // the pieces placed last wait in a row on every tab
  await js(`G.scenery.ui.open('tree'); 1`);
  await api.frames(3);
  const recent = await page.locator('#win-scenery [data-recent]:visible [data-piece]').evaluateAll((l) => l.map((e) => e.getAttribute('data-piece')));
  check(recent[0] === 'water.jet' && recent[1] === 'water.lily', 'the recent row holds what was placed last, newest first: ' + recent.join(' '));
  await page.locator('#win-scenery [data-recent]:visible [data-piece="water.lily"]').click();
  await api.frames(2);
  check((await js(`G.scenery.ui.state.id`)) === 'water.lily' && (await state()).tool === 'scenery.place', 'a click there takes the piece up again');
  // themed sets: one at a time, nine pieces each
  await js(`G.scenery.ui.open('theme'); 1`);
  await api.frames(3);
  await page.locator('#win-scenery [data-set="story"]').click();
  await api.frames(3);
  const setCells = await page.locator('#win-scenery [data-piece^="story."]:visible').count();
  check(setCells === 9 && (await page.locator('#win-scenery [data-piece^="gear."]:visible').count()) === 0, 'the Storybook set shows its nine pieces and no other set: ' + setCells);
  const fit = await js(`(function () { var r = document.querySelector('#win-scenery').getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth; })()`);
  check(fit, 'the window fits the screen on its tallest tab');
  // an arch stands on the edge of a path tile; the path stays, and guests keep their way
  await page.locator('#win-scenery [data-piece="story.gate"]:visible').click();
  await api.frames(2);
  const street = await js(`(function () { var e = G.paths.entrances()[0], y = e.y - 2; return G.paths.at(e.x, y) ? { x: e.x, y: y } : null; })()`);
  check(!!street, 'the street inside the gate is there');
  const walls0 = await js(`G.map.findElements(${street ? street.x : 0}, ${street ? street.y : 0}, 'scenery.wall').length`);
  await click(street.x, street.y);
  const arch = await js(`(function () { var l = G.map.findElements(${street.x}, ${street.y}, 'scenery.wall'), e = G.paths.entrances()[0];
    return { n: l.length, k: l.length ? l[l.length - 1].k : null, path: !!G.paths.at(${street.x}, ${street.y}), reach: G.nav.reachable('park.exit', ${street.x}, ${street.y} - 1, G.paths.at(${street.x}, ${street.y} - 1) ? G.paths.at(${street.x}, ${street.y} - 1).z : 0) }; })()`);
  check(arch.n === walls0 + 1 && arch.k === 'story.gate' && arch.path, 'a bramble arch goes up over the street: ' + JSON.stringify(arch));
  await shot('9-themed-tab');
  await key('Escape');

  // ------------------------------------------------ land for sale: the price climbs, and says so first
  const sale = await js(`(function () { var m = G.map, e = G.paths.entrances()[0];
    for (var x = e.x + 3; x < m.W - 6; x++) if (m.own[(e.y - 6) * m.W + x] === 2 && m.own[(e.y - 6) * m.W + x + 5] === 2) return { x: x, y: e.y - 6 };
    return null; })()`);
  check(!!sale, 'there is land for sale east of the park');
  await js(`G.finance.setCash(5e7); G.debug.cam(${sale ? sale.x : 0} + 2, ${sale ? sale.y : 0} - 2, ${Z}); G.terrain.ui.activate('buy'); 1`);
  await api.frames(4);
  const base = await js(`G.terrain.landBasePrice()`);
  check((await js(`G.terrain.landPrice()`)) === base && (await js(`document.querySelector('#win-terrain .win-body').innerText.indexOf(G.fmt.money(${base})) >= 0`)), 'the window shows the price of the next tile: the base price at first');
  // one tile: its price; a block: the total and how the price climbs inside it
  await hover(sale.x, sale.y);
  s = await state();
  check(s.tip.indexOf(G_money(base)) >= 0, 'one tile shows its price at the pointer: ' + s.tip);
  await js(`G.terrain.buyLand({ x0: ${sale.x}, y0: ${sale.y} - 12, x1: ${sale.x} + 5, y1: ${sale.y} + 12 }); 1`);
  await api.frames(3);
  const now = await js(`({ p: G.terrain.landPrice(), rise: Math.round(G.terrain.landRise() * 100), b: G.state.terrain.bought })`);
  check(now.p > base && now.b >= 60, 'after ' + now.b + ' tiles the next one is dearer: ' + G_money(now.p) + ' against ' + G_money(base));
  check(await js(`(function () { var t = document.querySelector('#win-terrain .win-body').innerText; return t.indexOf(G.fmt.money(${now.p})) >= 0 && t.indexOf('+${now.rise}') >= 0; })()`), 'the window shows the new price and the rise of ' + now.rise + ' %');
  const blk = await js(`(function () { var m = G.map; for (var y = 2; y < m.H - 4; y++) for (var x = 2; x < m.W - 4; x++) { var ok = true; for (var b = 0; b < 3 && ok; b++) for (var a = 0; a < 3 && ok; a++) if (m.own[(y + b) * m.W + x + a] !== 2 || m.waterZ(x + a, y + b)) ok = false; if (ok) return { x: x, y: y }; } return null; })()`);
  check(!!blk, 'a block of nine tiles is still for sale');
  await js(`G.debug.cam(${blk ? blk.x : 0} + 1, ${blk ? blk.y : 0} + 1); 1`);
  await api.frames(4);
  const pa = await at(blk.x, blk.y), pb = await at(blk.x + 2, blk.y + 2);
  await page.mouse.move(pa.x, pa.y); await api.frames(2); await page.mouse.down(); await page.mouse.move(pb.x, pb.y, { steps: 6 }); await api.frames(3);
  const pre = await js(`(function () { var r = G.terrain.ui.tools.buy.state.res; return r && r.ok ? { cost: r.cost, n: r.changed, first: r.first, last: r.last, sum: G.terrain.landCost(r.changed) } : null; })()`);
  s = await state();
  check(pre && pre.n === 9 && pre.cost === pre.sum && s.tip.indexOf(G_money(pre.cost)) >= 0, 'a dragged block shows its total before the button is let go: ' + s.tip);
  await shot('10-buy-land');
  const cashB = s.cash;
  await page.mouse.up();
  await api.frames(3);
  check((await state()).cash === cashB - pre.cost, 'and that is what it costs');
  await key('Escape');

  // ------------------------------------------------ the park's name follows the language
  const other = lang === 'zh' ? 'en' : 'zh';
  const names = await js(`(function () { var a = G.park.name(); G.debug.lang('${other}'); var b = G.park.name(); G.debug.lang('${lang}'); return { a: a, b: b, c: G.park.name(), key: G.state.park.nameKey }; })()`);
  check(names.a !== names.b && names.c === names.a && !!names.key, 'the park is called ' + names.a + ' here and ' + names.b + ' in the other language');
  await js(`G.park.setName('Gull Rock'); G.debug.lang('${other}'); 1`);
  check((await js(`G.park.name()`)) === 'Gull Rock', 'a name the player gave stays in every language');
  await js(`G.debug.lang('${lang}'); G.park.setName(''); 1`);
  check((await js(`G.park.name()`)) === names.a, 'and clearing it brings the scenario name back');

  // ------------------------------------------------ the sandbox map: planted, with its start field
  await js(`G.scenarios.startSandbox({ style: 'classic', size: 64, seed: 5 }); 1`);
  await api.frames(6);
  const sb = await js(`(function () { var n = 0, on = 0, f = G.mapgen.sandboxField(G.map.W), e = G.paths.entrances()[0], m = G.map, flat = true;
    m.forEachElement(function (el, x, y) { if (G.scenery.isScenery(el)) { n++; if (x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1) on++; } });
    for (var y = f.y0; y <= f.y1; y++) for (var x = f.x0; x <= f.x1; x++) if (!m.isFlat(x, y) || m.waterZ(x, y)) flat = false;
    return { trees: n, onField: on, flat: flat, gate: e, field: f }; })()`);
  check(sb.trees > 150 && sb.flat && sb.onField < 30 && sb.gate.dir === 2 && sb.gate.y === sb.field.y0 - 1, 'a sandbox park is planted and its gate stands at the flat start field: ' + JSON.stringify({ trees: sb.trees, onField: sb.onField }));
  await js(`G.ui.closeAllWindows(); G.debug.speed(0); G.debug.zoom(0.5); G.debug.cam(${sb.gate.x}, ${sb.gate.y + 10}, 6); 1`);
  await api.frames(4);
  await shot('7-sandbox');

  // ------------------------------------------------ every scenery sprite stays inside its box
  const art = await js(`(function () {
    var SC = G.scenery, bad = [], n = 0, M = 60;
    SC.list().forEach(function (d) {
      var a = SC.ui.art[d.id] || {}, vars = a.vars || 1, frames = d.anim || 1, slopes = d.place === 'wall' ? [-1, 0, 1] : [0], states = d.garden ? [0, 1, 2] : [0];
      for (var rot = 0; rot < (a.sym ? 1 : 4); rot++) for (var v = 0; v < vars; v++) for (var si = 0; si < slopes.length; si++) for (var st = 0; st < states.length; st++) for (var f = 0; f < frames; f += Math.max(1, frames - 1)) {
        var sp = SC.ui.spec(d, d.col, rot, v, states[st], f, slopes[si]);
        var cv = document.createElement('canvas'); cv.width = Math.ceil(sp.w) + 2 * M; cv.height = Math.ceil(sp.h) + 2 * M;
        var c = cv.getContext('2d'); c.translate(sp.ax + M, sp.ay + M); c.lineJoin = c.lineCap = 'round';
        sp.draw(c);
        var px = c.getImageData(0, 0, cv.width, cv.height).data, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
        for (var y = 0; y < cv.height; y++) for (var x = 0; x < cv.width; x++) if (px[(y * cv.width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        n++;
        if (x1 < 0) bad.push(d.id + ' rot ' + rot + ': draws nothing');
        else if (Math.max(M - x0, x1 + 1 - (M + sp.w), M - y0, y1 + 1 - (M + sp.h)) > 0.5) bad.push(d.id + ' rot ' + rot + ' variant ' + v + ': outside its box');
      }
    });
    return { n: n, bad: bad };
  })()`);
  check(art.n > 200 && art.bad.length === 0, art.n + ' scenery sprites (every rotation, variant, slope and garden state in use) stay inside their boxes ' + JSON.stringify(art.bad));
  check((await js(`G.errors.count`)) === 0, 'no errors reported');

  function G_money(cents) { return (cents / 100).toFixed(2); }
};
