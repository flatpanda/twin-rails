// Browser play-through of wave A with real mouse and keyboard input
// (a --pw script for tools/shot.mjs; exits non-zero with --strict):
//   node tools/shot.mjs --build --strict --pw tools/flow.mjs
//   FLOW_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/flow.mjs
// Grades land, lays paths and queues, builds a ride with huts, stalls and
// scenery through the toolbar, windows and tools, opens the ride, then takes
// screenshots at every rotation into .tmp/shots/flow-<lang>-<width>-*.png
// (FLOW_OUT=dir puts them elsewhere). Runs against the release build.
export default async (page, api) => {
  const lang = process.env.FLOW_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `flow-${lang}-${size.width}`;
  const js = (code) => api.evalJs(code);
  const check = (cond, msg) => { if (!cond) throw new Error('flow: ' + msg); console.log('[flow] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.FLOW_OUT || '.tmp/shots'}/${tag}-${name}.png`);

  await js(`G.debug.play(); G.newGame({ seed: 7, sandbox: true }); G.debug.onNewGame && G.debug.onNewGame(); G.debug.speed(0); G.debug.lang('${lang}');
    G.weather.setFixed('fair'); G.debug.zoom(1); G.debug.rot(0); 1`);
  const e = await js(`G.paths.entrances()[0]`);
  check(e && e.dir === 2, 'the sandbox has a park entrance');
  const X = e.x, Y = e.y;
  await js(`G.debug.cam(${X} + 1, ${Y} + 8, ${e.z}); 1`);
  await api.frames(3);

  // Page position of the middle of tile (x, y) on the land; fails when a
  // window or the toolbar covers that spot (a real player could not click it).
  const at = async (x, y, opts) => {
    const p = await js(`(function () { var z = ${opts && opts.z !== undefined ? opts.z : `G.map.surfaceZ(${x} + 0.5, ${y} + 0.5)`}; var p = G.debug.screen(${x} + 0.5, ${y} + 0.5, z);
      var el = document.elementFromPoint(p.x, p.y); return { x: p.x, y: p.y, on: el ? el.id || el.className : null }; })()`);
    if (p.on !== 'game') throw new Error(`flow: tile ${x},${y} at ${Math.round(p.x)},${Math.round(p.y)} is covered by "${p.on}"`);
    return p;
  };
  const click = async (x, y, opts) => { const p = await at(x, y, opts); await page.mouse.move(p.x, p.y); await api.frames(2); await page.mouse.down(); await page.mouse.up(); await api.frames(2); return p; };
  const drag = async (x0, y0, x1, y1) => {
    const a = await at(x0, y0), b = await at(x1, y1), n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 3 + 2;
    await page.mouse.move(a.x, a.y); await api.frames(1); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: n }); await api.frames(1); await page.mouse.up(); await api.frames(2);
  };
  const tool = () => js(`String(G.tools.active && G.tools.active.id)`);
  const nth = (sel, i) => page.locator(sel).nth(i).click();

  // ------------------------------------------------------------------ land
  await page.keyboard.press('l');
  await api.frames(2);
  check((await tool()) === 'terrain.land', 'L starts the land tool');
  const cash0 = await js(`G.finance.cash()`);
  // terrace mode: pull one tile up by a step, then push it back down
  let p = await at(X + 9, Y + 5);
  const z0 = await js(`G.map.minZ(${X + 9}, ${Y + 5})`);
  await page.mouse.move(p.x, p.y); await api.frames(2); await page.mouse.down();
  await page.mouse.move(p.x, p.y - 20, { steps: 5 }); await api.frames(1); await page.mouse.up(); await api.frames(2);
  check((await js(`G.map.minZ(${X + 9}, ${Y + 5})`)) === z0 + 2, 'dragging up raises the tile by one step');
  await shot('1-land');
  p = await at(X + 9, Y + 5);
  await page.mouse.move(p.x, p.y); await api.frames(2); await page.mouse.down();
  await page.mouse.move(p.x, p.y + 20, { steps: 5 }); await api.frames(1); await page.mouse.up(); await api.frames(2);
  check((await js(`G.map.minZ(${X + 9}, ${Y + 5})`)) === z0, 'dragging down lowers it again');
  // level mode with a 5 x 5 brush, grading the surroundings: flatten the ride site
  await nth('#win-terrain .w-col .w-tabs >> nth=0 >> .w-tab', 2);
  await page.locator('#win-terrain .w-toggle').first().click();
  for (let i = 0; i < 4; i++) await page.keyboard.press(']');
  await drag(X + 2, Y + 8, X + 5, Y + 8);
  check(await js(`(function () { for (var y = ${Y + 6}; y <= ${Y + 10}; y++) for (var x = ${X + 1}; x <= ${X + 7}; x++) if (!G.map.isFlat(x, y) || G.map.minZ(x, y) !== ${e.z}) return false; return true; })()`), 'level mode flattens the ride site');
  check((await js(`G.finance.cash()`)) < cash0, 'landscaping costs money');
  await page.keyboard.press('Escape');
  check((await tool()) === 'null', 'Escape leaves the land tool');
  await js(`G.ui.closeAllWindows(); 1`);

  // ----------------------------------------------------------------- paths
  await page.keyboard.press('p');
  await api.frames(2);
  check((await tool()) === 'paths', 'P opens the path tool');
  await drag(X, Y + 3, X, Y + 11);
  check(await js(`(function () { for (var y = ${Y + 1}; y <= ${Y + 11}; y++) if (!G.paths.at(${X}, y)) return false; return true; })()`), 'dragging lays the main street');
  await page.locator('#win-paths .w-btn.small').nth(1).click();   // second surface
  await drag(X + 1, Y + 5, X + 8, Y + 5);
  check((await js(`G.paths.at(${X + 8}, ${Y + 5}).style`)) === 'paving', 'side street in the second style');
  check(await js(`G.nav.reachable('park.exit', ${X + 8}, ${Y + 5}, ${e.z})`), 'the side street leads to the park exit');
  await shot('2-paths');
  await page.keyboard.press('Escape');
  await js(`G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------------------------ ride
  await page.keyboard.press('n');
  await api.frames(3);
  check(await js(`!!G.ui.getWindow('ride.new')`), 'N opens the new ride window');
  await page.locator('#win-ride_new .win-body button:has(canvas)').first().click();
  check((await tool()) === 'ride.build', 'choosing a ride starts the placement tool');
  p = await at(X + 5, Y + 8);
  await page.mouse.move(p.x, p.y); await api.frames(3);
  await shot('3-ride-ghost');
  await page.mouse.down(); await page.mouse.up(); await api.frames(3);
  const ride = await js(`(function () { var r = G.rides.list()[0]; return r && { id: r.id, x: r.x, y: r.y, w: r.w, h: r.h, z: r.z, type: r.type }; })()`);
  check(ride && ride.type === 'carousel', 'clicking the land builds the carousel');
  check((await tool()) === 'ride.hut', 'the hut tool follows');
  // entrance on the west side (towards the street), exit on the north side
  await click(ride.x - 1, ride.y + 1, { z: ride.z });
  await click(ride.x + 1, ride.y - 1, { z: ride.z });
  const huts = await js(`(function () { var r = G.rides.get(${ride.id}); return { en: r.entrance, ex: r.exit, win: !!G.ui.getWindow('ride:' + r.id) }; })()`);
  check(huts.en && huts.en.x === ride.x - 1 && huts.ex && huts.ex.y === ride.y - 1, 'two clicks place the entrance and the exit');
  check(huts.win, 'the ride window opens when both huts stand');
  await shot('4-ride-window');
  await js(`G.ui.closeAllWindows(); 1`);

  // queue line from the street to the entrance, footpath from the exit to the side street
  await page.keyboard.press('p');
  await api.frames(2);
  await page.locator('#win-paths .w-tabs').nth(1).locator('.w-tab').nth(1).click();   // queue line
  await drag(X + 1, ride.y + 1, ride.x - 2, ride.y + 1);
  const q = await js(`(function () { var r = G.rides.get(${ride.id}); return { tiles: G.rides.queueTiles(r).length, nav: G.rides.navPoint(r), cap: G.rides.queueCapacity(r) }; })()`);
  check(q.tiles === ride.x - 2 - X && q.nav && q.nav.x === X, 'the queue line joins the entrance to the street: ' + JSON.stringify(q));
  await page.locator('#win-paths .w-tabs').nth(1).locator('.w-tab').nth(0).click();   // footpath again
  if (ride.y - 2 > Y + 5) await drag(ride.x + 1, ride.y - 2, ride.x + 1, Y + 6);
  check(await js(`(function () { var r = G.rides.get(${ride.id}), x = G.rides.exitPoint(r); return !!x && G.nav.reachable('park.exit', x.x, x.y, x.z); })()`), 'the exit leads back to the paths');
  // path furniture: a bench and a bin on the street
  await nth('#win-paths .win-body > .w-tabs .w-tab', 2);
  await click(X, Y + 6);
  await page.locator('#win-paths .win-body > div').nth(3).locator('.w-tab').nth(1).click();
  await click(X, Y + 4);
  check((await js(`G.paths.itemAt(${X}, ${Y + 6}) + ',' + G.paths.itemAt(${X}, ${Y + 4})`)) === 'bench,bin', 'bench and bin placed');
  await page.keyboard.press('Escape');
  await js(`G.ui.closeAllWindows(); 1`);

  // ----------------------------------------------------------------- stalls
  await page.keyboard.press('n');
  await api.frames(3);
  await page.locator('#win-ride_new .win-tab').last().click();
  await api.frames(2);
  await page.locator('#win-ride_new .win-body button:has(canvas)').nth(0).click();
  await click(X + 1, Y + 3);
  await page.locator('#win-ride_new .win-body button:has(canvas)').nth(1).click();
  await click(X - 1, Y + 3);
  const stalls = await js(`G.rides.list().filter(G.shops.isShop).map(function (s) { return { type: s.type, dir: s.dir, ok: G.shops.front(s).connected, status: s.status }; })`);
  check(stalls.length === 2 && stalls.every((s) => s.ok && s.status === 'open'), 'two stalls face the street and are open: ' + JSON.stringify(stalls));
  await page.keyboard.press('Escape');
  await js(`G.ui.closeAllWindows(); 1`);

  // ---------------------------------------------------------------- scenery
  await page.keyboard.press('c');
  await api.frames(3);
  check(await js(`!!G.ui.getWindow('scenery')`), 'C opens the scenery window');
  await page.locator('#win-scenery .win-body button:has(canvas)').first().click();
  check((await tool()) === 'scenery.place', 'choosing a piece starts the scenery tool');
  await click(ride.x + 3, ride.y);
  await click(ride.x + 3, ride.y + 2);
  await page.locator('#win-scenery .win-tab').nth(1).click();
  await api.frames(2);
  await page.locator('#win-scenery .win-body button:has(canvas)').nth(4).click();
  await drag(ride.x, ride.y + 3, ride.x + 2, ride.y + 3);
  await shot('5-scenery');
  const sc = await js(`({ n: G.scenery.totals().count, score: G.scenery.scoreAt(${ride.x} + 1.5, ${ride.y} + 1.5, 4) })`);
  check(sc.n >= 5 && sc.score > 15, 'trees and plants are planted: ' + JSON.stringify(sc));
  await page.keyboard.press('Escape');
  await js(`G.ui.closeAllWindows(); 1`);

  // ------------------------------- bulldozer, paint, a pond, buying land
  const planted = sc.n;
  await page.keyboard.press('b');
  await api.frames(2);
  check((await tool()) === 'terrain.clear', 'B starts the bulldozer');
  await click(ride.x + 3, ride.y + 2);
  check((await js(`G.scenery.totals().count`)) === planted - 1, 'the bulldozer removes a tree');
  await page.locator('[data-tb="terrain.paint"]').click();
  await api.frames(2);
  check((await tool()) === 'terrain.paint', 'the paint tool starts from the toolbar');
  for (let i = 0; i < 4; i++) await page.keyboard.press('[');
  await page.locator('#win-terrain .w-swatches:visible .w-swatch').nth(2).click();
  const surf = `G.state.map.surf[${Y + 3} * G.state.map.w + ${X + 9}]`;
  const surf0 = await js(surf);
  await drag(X + 9, Y + 3, X + 10, Y + 3);
  check((await js(surf)) !== surf0, 'painting changes the ground surface');
  await page.locator('[data-tb="terrain.land"]').click();
  await api.frames(2);
  await nth('#win-terrain .w-col:visible .w-tabs >> nth=0 >> .w-tab', 0);     // terrace mode again
  p = await at(X + 9, Y + 3);
  await page.mouse.move(p.x, p.y); await api.frames(2); await page.mouse.down();
  await page.mouse.move(p.x, p.y + 20, { steps: 5 }); await api.frames(1); await page.mouse.up(); await api.frames(2);
  check((await js(`G.map.maxZ(${X + 9}, ${Y + 3})`)) === e.z - 2, 'a pit is dug');
  await page.locator('[data-tb="terrain.water"]').click();
  await api.frames(2);
  check((await tool()) === 'terrain.water', 'the water tool starts from the toolbar');
  p = await at(X + 9 - 0.25, Y + 3 - 0.25, { z: e.z - 2 });      // the far half of the pit floor; the rim hides the rest
  await page.mouse.move(p.x, p.y); await api.frames(2); await page.mouse.down();
  await page.mouse.move(p.x, p.y - 20, { steps: 5 }); await api.frames(1); await page.mouse.up(); await api.frames(2);
  check((await js(`G.map.waterZ(${X + 9}, ${Y + 3})`)) === e.z - 1, 'and filled with water to just below its rim');
  await page.locator('[data-tb="terrain.buy"]').click();
  await api.frames(2);
  const owned = await js(`G.debug.summary().ownedTiles`);
  await click(X - 5, Y - 1);
  check((await js(`G.debug.summary().ownedTiles`)) === owned + 1 && (await js(`G.finance.current().v.land`)) < 0, 'a click buys a tile of land');
  await shot('5b-terrain');
  await page.keyboard.press('Escape');
  await js(`G.ui.closeAllWindows(); 1`);

  // ---------------------------------------------- open the ride from its window
  p = await at(ride.x + 1, ride.y + 1, { z: ride.z + 3 });
  await page.mouse.click(p.x, p.y);
  await api.frames(3);
  check(await js(`!!G.ui.getWindow('ride:${ride.id}')`), 'clicking the ride opens its window');
  await js(`G.rides.setStatus({ id: ${ride.id}, status: 'open' }); G.debug.walkers(150); 1`);
  // a mechanic and a handyman, as any park has: without them a broken ride stays broken
  await js(`G.staff.hire({ type: 'mechanic' }, { free: true }); G.staff.hire({ type: 'handyman' }, { free: true }); 1`);
  check((await js(`G.rides.statusOf(G.rides.get(${ride.id}))`)) === 'open', 'the ride opens');
  // a few simulated riders so the ride runs, then let time pass
  await js(`for (var i = 1; i <= 12; i++) G.rides.join(G.rides.get(${ride.id}), 9000 + i); G.debug.ff(400); 1`);
  check((await js(`G.rides.stats(G.rides.get(${ride.id})).customers`)) > 0, 'queued guests get a ride');
  await api.frames(3);
  await shot('6-open');

  // ----------------------------------------------------- management windows
  for (const key of ['f', 'k', 'i', 'm']) { await page.keyboard.press(key); await api.frames(2); }
  await page.locator('[data-tb="rides.list"]').click();
  await api.frames(3);
  const wins = await js(`[].map.call(document.querySelectorAll('.win'), function (w) { var r = w.getBoundingClientRect(); return { id: w.id, x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; })`);
  check(wins.length >= 6, 'finance, park, research, marketing, ride and ride list windows are open');
  for (const w of wins) check(w.x >= 0 && w.y >= 0 && w.r <= size.width && w.b <= size.height, `window ${w.id} is on screen: ${JSON.stringify(w)}`);
  const tb = await js(`(function () { var l = document.querySelector('.tb-left').getBoundingClientRect(), r = document.querySelector('.tb-right').getBoundingClientRect(); return { l: Math.round(l.right), r: Math.round(r.left) }; })()`);
  check(tb.l <= tb.r, 'the toolbar halves do not overlap: ' + JSON.stringify(tb));
  await shot('7-windows');
  // every open window re-renders in the other language
  const titles = () => js(`[].map.call(document.querySelectorAll('.win .win-title'), function (t) { return t.textContent; })`);
  const before = await titles();
  await page.click('[data-tb="lang"]');
  await api.frames(3);
  const other = await titles();
  check(other.length === before.length && other.every((t, i) => t && t !== before[i]), 'window titles change with the language: ' + other.join(' / '));
  await shot('8-other-language');
  await page.click('[data-tb="lang"]');
  await api.frames(2);
  await js(`G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------------- save and load
  const saved = await js(`G.save.toSlot('flow'); return { hash: G.debug.hash(), rides: G.rides.list().length, paths: G.paths.count() }`);
  await js(`G.debug.newSandbox({ seed: 99 }); 1`);
  await api.frames(3);
  check((await js(`G.rides.list().length`)) === 0, 'a new game is empty');
  const loaded = await js(`G.save.fromSlot('flow'); return { hash: G.debug.hash(), rides: G.rides.list().length, paths: G.paths.count() }`);
  await api.frames(4);
  check(loaded.hash === saved.hash && loaded.rides === 3, 'saving and loading restores the park: ' + JSON.stringify(loaded));
  check(await js(`(function () { var r = G.rides.get(${ride.id}); return G.rides.statusOf(r) === 'open' && !!G.rides.navPoint(r) && G.nav.reachable(G.rides.navId(r), ${X}, ${Y}, ${e.z}); })()`), 'the loaded ride is open and reachable');
  await js(`G.debug.ff(300); G.save.deleteSlot('flow'); G.debug.lang('${lang}'); G.weather.setFixed('fair'); 1`);

  // ------------------------------------------------------------- rotations
  for (const rot of [0, 1, 2, 3]) {
    await js(`G.debug.rot(${rot}); G.debug.zoom(1); G.debug.cam(${X} + 2, ${Y} + 7, ${e.z}); 1`);
    await api.frames(4);
    await shot('rot' + rot);
  }
  await js(`G.debug.rot(0); G.debug.zoom(2); G.debug.cam(${ride.x} + 0.5, ${ride.y} + 1, ${e.z}); 1`);
  await api.frames(4);
  await shot('zoom2');
  await js(`G.debug.zoom(0.5); 1`);
  await api.frames(4);
  await shot('zoom05');
  check((await js(`G.errors.count`)) === 0, 'no errors reported');
};
