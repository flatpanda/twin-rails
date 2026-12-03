// The tool rule across every feature module (a --pw script for tools/shot.mjs):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/toolrule.mjs
// A tool and its options window are one thing: Escape or a right-click ends
// both, another tool taking over closes the first tool's window, closing the
// window ends the tool, and no build button of the toolbar stays lit without
// its tool or window. Inspector windows (a ride, a staff member) that only
// start a tool stay open when it ends.
export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('toolrule: ' + msg); console.log('[toolrule] ok  ' + msg); };
  const size = page.viewportSize();
  const state = () => js(`({ tool: G.tools.active ? G.tools.active.id : null, wins: Object.keys(G.ui.windows).sort(),
    lit: [].filter.call(document.querySelectorAll('#toolbar [data-group="build"] .tb-btn.active'), function (b) { return b.style.display !== 'none'; }).map(function (b) { return b.getAttribute('data-tb'); }) })`);
  const clean = async (what) => {
    const s = await state();
    check(s.tool === null && s.lit.length === 0, what + ': no tool, no lit build button ' + JSON.stringify(s));
    return s;
  };
  const mid = [Math.round(size.width * 0.62), Math.round(size.height * 0.55)];

  await js(`G.debug.play(); G.debug.newSandbox({ seed: 7, noMoney: true }); G.debug.speed(0); G.debug.zoom(1); G.debug.rot(0);
    if (G.research && G.research.setAllUnlocked) G.research.setAllUnlocked({ on: true });
    var e = G.paths.entrances()[0]; G.debug.cam(e.x + 1, e.y + 8, e.z); 1`);
  await api.frames(3);
  await page.mouse.move(mid[0], mid[1]);

  // every linked tool names a window that exists while the tool is active
  const cases = [
    { name: 'land', key: 'l', tool: 'terrain.land', win: 'terrain' },
    { name: 'bulldozer', key: 'b', tool: 'terrain.clear', win: 'terrain' },
    { name: 'paths', key: 'p', tool: 'paths', win: 'paths' },
  ];
  for (const c of cases) {
    await page.keyboard.press(c.key);
    await api.frames(2);
    let s = await state();
    check(s.tool === c.tool && s.wins.includes(c.win), c.name + ': the key starts the tool with its window ' + JSON.stringify(s));
    check((await js(`G.tools.windowOf(G.tools.active)`)) === c.win, c.name + ': the tool is linked to its window');
    // the preview does not stay behind when the pointer leaves the map for a window
    await page.mouse.move(mid[0], mid[1]);
    await api.frames(3);
    const wb = await page.locator('.win .win-head').first().boundingBox();
    await page.mouse.move(wb.x + 60, wb.y + 14);
    await api.frames(3);
    check((await js(`G.render.ghostCount() + (document.getElementById('tooltip-tool').style.visibility === 'hidden' || document.getElementById('tooltip-tool').style.display === 'none' ? 0 : 100)`)) === 0, c.name + ': no preview or label is left on the map when the pointer is over a window');
    await page.mouse.move(mid[0], mid[1]);
    await api.frames(2);
    await page.keyboard.press('Escape');
    await api.frames(2);
    s = await clean(c.name + ' after Escape');
    check(!s.wins.includes(c.win), c.name + ': Escape closes the window with the tool');
    await page.keyboard.press(c.key);
    await api.frames(2);
    await page.mouse.click(mid[0], mid[1], { button: 'right' });
    await api.frames(2);
    s = await clean(c.name + ' after a right-click');
    check(!s.wins.includes(c.win), c.name + ': a right-click closes the window with the tool');
  }

  // scenery: the window, a piece, Escape
  await page.keyboard.press('c');
  await api.frames(3);
  check((await state()).wins.includes('scenery'), 'scenery: C opens the window');
  await page.locator('#win-scenery .win-body button:has(canvas)').first().click();
  await api.frames(2);
  let s = await state();
  check(s.tool === 'scenery.place' && (await js(`G.tools.windowOf(G.tools.active)`)) === 'scenery', 'scenery: a piece arms the tool of that window');
  await page.mouse.move(mid[0], mid[1]);
  await page.keyboard.press('Escape');
  await api.frames(2);
  s = await clean('scenery after Escape');
  check(!s.wins.includes('scenery'), 'scenery: Escape closes the window with the tool');
  // Escape also closes the window while no piece has been chosen (or the tool it armed by itself)
  await page.keyboard.press('c');
  await api.frames(3);
  await page.keyboard.press('Escape');
  await api.frames(2);
  check(!(await state()).wins.includes('scenery'), 'scenery: Escape closes a freshly opened window');

  // one tool at a time: every pair of build tools, the first window goes
  const starters = { land: 'l', paths: 'p' };
  for (const [a, b] of [['paths', 'land'], ['land', 'paths']]) {
    await page.keyboard.press(starters[a]);
    await api.frames(2);
    await page.keyboard.press(starters[b]);
    await api.frames(2);
    s = await state();
    check(s.lit.length === 1 && s.wins.length === 1, a + ' then ' + b + ': one tool, one window, one lit button ' + JSON.stringify(s));
    await page.keyboard.press('Escape');
    await api.frames(2);
  }
  await page.keyboard.press('p');
  await api.frames(2);
  await page.keyboard.press('c');
  await api.frames(3);
  s = await state();
  if (s.tool === 'paths') {
    // the scenery window has no tool until a piece is chosen: choosing one takes over
    await page.locator('#win-scenery .win-body button:has(canvas)').first().click();
    await api.frames(2);
    s = await state();
  }
  check(s.tool === 'scenery.place' && !s.wins.includes('paths'), 'paths then scenery: the path window goes when the scenery tool starts ' + JSON.stringify(s));
  await page.keyboard.press('Escape');
  await api.frames(2);
  await clean('after paths then scenery');

  // one tool window at a time, also for a catalogue that has no tool yet
  await page.keyboard.press('n');
  await api.frames(3);
  await page.keyboard.press('l');
  await api.frames(3);
  s = await state();
  check(s.tool === 'terrain.land' && s.wins.join() === 'terrain' && s.lit.join() === 'terrain.land', 'catalogue then land: starting a tool closes the open catalogue ' + JSON.stringify(s));
  await page.click('[data-tb="rides.new"]');
  await api.frames(3);
  s = await state();
  check(s.tool === null && s.wins.join() === 'ride.new' && s.lit.join() === 'rides.new', 'land then catalogue: opening a tool window puts the other tool and its window away ' + JSON.stringify(s));
  await page.keyboard.press('c');
  await api.frames(3);
  s = await state();
  check(!s.wins.includes('ride.new') && s.wins.includes('scenery') && s.lit.join() === 'scenery', 'catalogue then scenery: one tool window, one lit button ' + JSON.stringify(s));
  await page.keyboard.press('Escape');
  await api.frames(2);
  if ((await state()).wins.length) { await page.keyboard.press('Escape'); await api.frames(2); }
  await clean('after the catalogue sequence');

  // rides: the catalogue, a flat ride, Escape
  await page.keyboard.press('n');
  await api.frames(3);
  check((await state()).wins.includes('ride.new'), 'rides: N opens the catalogue');
  await page.locator('#win-ride_new .win-body button:has(canvas)').first().click();
  await api.frames(2);
  s = await state();
  check(s.tool === 'ride.build', 'rides: a card starts the placement tool');
  await page.mouse.move(mid[0], mid[1]);
  await api.frames(3);
  const g0 = await js(`G.render.ghostCount()`);
  const rb = await page.locator('#win-ride_new .win-head').boundingBox();
  await page.mouse.move(rb.x + 60, rb.y + 14);
  await api.frames(3);
  check(g0 > 0 && (await js(`G.render.ghostCount()`)) === 0, 'rides: the ghost goes when the pointer leaves the map (' + g0 + ' -> 0)');
  await page.mouse.move(mid[0], mid[1]);
  await api.frames(3);
  check((await js(`G.render.ghostCount()`)) === g0, 'rides: and comes back with the pointer');
  await page.keyboard.press('Escape');
  await api.frames(2);
  s = await clean('rides after Escape');
  check(!s.wins.includes('ride.new'), 'rides: Escape closes the catalogue with the tool');

  // tracked rides: the start window and its tool
  await page.keyboard.press('n');
  await api.frames(3);
  const coasterTab = await js(`(function () { var t = document.querySelectorAll('#win-ride_new .win-tab'); return t.length; })()`);
  let started = false;
  for (let i = 0; i < coasterTab && !started; i++) {
    await page.locator('#win-ride_new .win-tab').nth(i).click();
    await api.frames(2);
    const n = await page.locator('#win-ride_new .win-body button:has(canvas)').count();
    for (let k = 0; k < n && !started; k++) {
      await page.locator('#win-ride_new .win-body button:has(canvas)').nth(k).click();
      await api.frames(2);
      s = await state();
      if (s.tool === 'track.start') started = true;
      else if (s.tool) { await page.keyboard.press('Escape'); await api.frames(2); await page.keyboard.press('n'); await api.frames(2); await page.locator('#win-ride_new .win-tab').nth(i).click(); await api.frames(2); }
    }
  }
  if (started) {
    s = await state();
    check(s.wins.includes('track.start') && !s.wins.includes('ride.new'), 'track: choosing a tracked ride swaps the catalogue for the start window ' + JSON.stringify(s));
    await page.mouse.move(mid[0], mid[1]);
    await page.keyboard.press('Escape');
    await api.frames(2);
    s = await clean('track start after Escape');
    check(!s.wins.includes('track.start'), 'track: Escape closes the start window with the tool');
  } else console.log('[toolrule] --  no tracked ride in the catalogue: track checks skipped');
  await js(`G.ui.closeAllWindows(); G.tools.cancel(); 1`);

  // inspectors stay: the hut tool started from a ride window
  const ride = await js(`(function () {
    var e = G.paths.entrances()[0], id = G.rides.type('carousel') ? 'carousel' : G.rides.types()[0].id;
    for (var y = e.y + 3; y < e.y + 20; y++) for (var x = e.x + 2; x < e.x + 16; x++) {
      var r = G.rides.build({ type: id, x: x, y: y, dir: 0 }, { free: true });
      if (r.ok) return r.id;
    }
    return 0; })()`);
  check(ride > 0, 'a ride to inspect is built');
  await js(`G.rides.ui.open(${ride}); G.rides.ui.placeHuts(${ride}, 'entrance'); 1`);
  await api.frames(2);
  s = await state();
  check(s.tool === 'ride.hut' && s.wins.includes('ride:' + ride), 'ride window: the hut tool starts with the ride window open');
  await page.mouse.move(mid[0], mid[1]);
  await page.keyboard.press('Escape');
  await api.frames(2);
  s = await state();
  check(s.tool === null && s.wins.includes('ride:' + ride), 'ride window: Escape ends the hut tool and the inspector stays ' + JSON.stringify(s));
  await page.keyboard.press('Escape');
  await api.frames(2);
  check(!(await state()).wins.includes('ride:' + ride), 'ride window: the next Escape closes the inspector');

  // staff: the patrol zone tool of a staff window
  if (await js(`!!(G.staff && G.staff.ui && G.staff.ui.editZone)`)) {
    const m = await js(`(function () { var r = G.staff.hire({ type: 'handyman' }, { free: true }); return r.ok ? (r.id || G.staff.list()[G.staff.list().length - 1].id) : 0; })()`);
    await js(`G.staff.ui.open(${m}); G.staff.ui.editZone(${m}); 1`);
    await api.frames(2);
    s = await state();
    check(s.tool === 'staff.zone' && s.wins.includes('staff:' + m), 'staff: the zone tool starts from the staff window');
    await page.keyboard.press('Escape');
    await api.frames(2);
    s = await state();
    check(s.tool === null && s.wins.includes('staff:' + m), 'staff: Escape ends the zone tool and the inspector stays');
    await js(`G.ui.closeAllWindows(); 1`);
  }
  check((await js(`G.errors.count`)) === 0, 'no errors reported');
};
