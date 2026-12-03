// Browser regression of the guests' and staff's corner of the game with real mouse and keyboard
// input (a --pw script for tools/shot.mjs; exits non-zero with --strict):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/ui-guests.mjs
//   UIG_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-guests.mjs
// Covers: the signpost and the queue-time board as path items (the item tabs of the footpath
// window, the refusal of a board away from a queue line, both placed by click, their windows
// opened by a click on the item with no tool active: the rides a signpost lists, the live wait of
// a board, a smashed sign, removal with the refund); the signs at four rotations and three zooms;
// staff: the Hire button arms a tool and a click on a footpath hires there, the switch that shows
// every patrol zone in a colour per member, with the colours in the list; the note on each hiring
// page that says how many of that kind the park can keep busy.
// Screenshots go to .tmp/shots/uig-<lang>-<width>-*.png (UIG_OUT=dir puts them elsewhere).
// Runs against the release build as well as a dev build.
export default async (page, api) => {
  const lang = process.env.UIG_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uig-${lang}-${size.width}`;
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-guests: ' + msg); console.log('[ui-guests] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIG_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const T = (key, params) => js(`G.t(${JSON.stringify(key)}, ${JSON.stringify(params || null)})`);
  const at = async (x, y, z) => {
    const p = await js(`(function () { var p = G.debug.screen(${x} + 0.5, ${y} + 0.5, ${z === undefined ? `G.map.surfaceZ(${x} + 0.5, ${y} + 0.5)` : z});
      var el = document.elementFromPoint(p.x, p.y); return { x: p.x, y: p.y, on: el ? el.id || el.className : null }; })()`);
    if (p.on !== 'game') throw new Error(`ui-guests: tile ${x},${y} at ${Math.round(p.x)},${Math.round(p.y)} is covered by "${p.on}"`);
    return p;
  };
  const hover = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await api.frames(3); return p; };
  const click = async (x, y) => { await hover(x, y); await page.mouse.down(); await page.mouse.up(); await api.frames(3); };
  const key = async (k) => { await page.keyboard.press(k); await api.frames(3); };
  const tip = () => js(`(document.getElementById('tooltip-tool') || {}).innerText || ''`);
  const winText = (id) => js(`(function () { var w = document.getElementById('win-${id}'); return w ? w.innerText : null; })()`);
  // Centre of the n-th button of the first visible tab row of a window that has `count` tabs.
  const tabOf = (win, count, n) => js(`(function () { var rows = [].slice.call(document.querySelectorAll('#win-${win} .w-tabs')).filter(function (e) { return e.offsetParent && e.children.length === ${count}; });
    if (!rows.length) return null; var r = rows[0].children[${n}].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const press = async (p) => { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); await api.frames(3); };

  // ------------------------------------------------ a street, a ride behind a queue line, a ride out of sight
  await js(`G.debug.play(); G.scenarios.startSandbox({ style: 'plains', size: 64, seed: 9, noMoney: false, allUnlocked: true }); 1`);
  await api.frames(6);
  await js(`G.ui.closeAllWindows(); G.debug.speed(0); G.debug.lang('${lang}'); G.weather.setFixed('fair'); G.debug.zoom(1); G.debug.rot(0); 1`);
  const park = await js(`(function () {
    var e = G.paths.entrances()[0], FREE = { free: true, unlocked: true };
    G.map.setOwnershipRect(2, 2, G.map.W - 3, e.y - 1, 1);
    G.terrain.clear({ x0: 2, y0: 2, x1: G.map.W - 3, y1: e.y - 1 }, { free: true });
    var b = new G.scenarios.Builder(e, FREE);
    b.flat(-14, 1, 14, 44); b.street(0, 1, 0, 42);
    var swing = b.ride('swing', 1, 6, { gap: 4 }), far = b.ride('haunted', -1, 38, { gap: 4 }), near = b.ride('carousel', -1, 5, { gap: 3 });
    G.park.setOpen(false);
    var np = G.rides.navPoint(swing);
    return { e: e, swing: swing.id, far: far.id, near: near.id, np: np, log: b.log, cash: G.finance.cash() };
  })()`);
  check(park.log.length === 0 && park.np, 'the test park stands: a swing behind four queue tiles, a haunted house 32 tiles up the street');
  const X = park.e.x, Y = park.e.y, signAt = { x: X, y: Y - 2 }, np = park.np;
  await js(`G.debug.cam(${X} + 3, ${Y} - 6); 1`);
  await api.frames(4);

  // ------------------------------------------------ the item tabs
  await key('p');
  await press(await tabOf('paths', 4, 2));
  const items = await js(`G.content.list('pathItem').map(function (d) { return d.id; })`);
  check(items.join() === 'bench,bin,lamp,sign,board,noentry', 'six path items: ' + items);
  check(!!(await tabOf('paths', 6, 3)), 'the Items page has a tab for each');
  await press(await tabOf('paths', 6, 3));
  let w = await winText('paths');
  check(w.includes(await T('path.item.sign')) && w.includes(await js(`G.fmt.money(G.content.get('pathItem', 'sign').cost)`)) && w.includes(await T('path.hint.item.sign')), 'the signpost tab names it, prices it and says what it does');
  await shot('1-items-sign');
  // a signpost on the street
  await hover(signAt.x, signAt.y);
  check((await tip()).includes(await js(`G.fmt.money(G.content.get('pathItem', 'sign').cost)`)), 'the pointer shows its price');
  await click(signAt.x, signAt.y);
  check(await js(`G.paths.itemAt(${signAt.x}, ${signAt.y}) === 'sign' && G.finance.cash() === ${park.cash} - G.content.get('pathItem', 'sign').cost`), 'a click puts the signpost on the footpath and takes its price');
  // a board: refused away from a queue line, placed where the line begins
  await press(await tabOf('paths', 6, 4));
  w = await winText('paths');
  check(w.includes(await T('path.item.board')) && w.includes(await T('path.hint.item.board')), 'the board tab names it and says where it goes');
  await hover(X, Y - 3);
  check((await tip()) === (await T('path.err.boardQueue')), 'away from a queue line the pointer says where a board stands: "' + (await tip()) + '"');
  await click(X, Y - 3);
  check(await js(`G.paths.itemAt(${X}, ${Y - 3}) === null`), 'and a click places nothing');
  await hover(np.x, np.y);
  check((await tip()).includes(await js(`G.fmt.money(G.content.get('pathItem', 'board').cost)`)), "at the end of the swing's queue line it shows the price");
  await click(np.x, np.y);
  check(await js(`G.paths.itemAt(${np.x}, ${np.y}) === 'board'`), 'and a click puts the board there');
  await shot('2-items-board');
  await key('Escape');
  check(await js(`!G.tools.active && !G.ui.getWindow('paths')`), 'Escape puts the tool and its window away');

  // ------------------------------------------------ reading a signpost
  await click(signAt.x, signAt.y);
  w = await winText('path_sign');
  const farName = await js(`G.tv(G.rides.nameOf(G.rides.get(${park.far})))`), swingName = await js(`G.tv(G.rides.nameOf(G.rides.get(${park.swing})))`);
  check(w !== null && w.includes(await T('path.item.sign')) && w.includes(await T('path.sign.note')), 'a click on the signpost opens its window');
  check(w.includes(farName) && !w.includes(swingName), 'it lists the ride out of sight (' + farName + ') and not the one beside it');
  check(await js(`JSON.stringify(G.guests.signRides(${signAt.x}, ${signAt.y})) === JSON.stringify([${park.far}])`), 'which is what the guests read');
  await shot('3-sign-window');
  // a click on the row goes to the ride and opens its window
  const row = await js(`(function () { var b = document.querySelector('#win-path_sign .w-btn.small'); var r = b.getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; })()`);
  await press(row);
  check(await js(`!!G.ui.getWindow('ride:' + ${park.far}) || Object.keys(G.ui.windows).some(function (k) { return k.indexOf('ride') === 0; })`), 'a click on the ride in the list opens the ride');
  await js(`G.ui.closeAllWindows(); G.debug.cam(${X} + 3, ${Y} - 6); 1`);
  await api.frames(4);
  // smashed: it says so, and tells the guests nothing
  await js(`G.paths.breakItem(${signAt.x}, ${signAt.y}); 1`);
  await click(signAt.x, signAt.y);
  w = await winText('path_sign');
  check(w.includes(await T('path.sign.broken')) && !w.includes(farName), 'a smashed signpost says it is smashed and lists nothing');
  await shot('4-sign-smashed');
  await js(`G.paths.repairItem(${signAt.x}, ${signAt.y}); G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------ the board shows the live wait
  await js(`(function () { var r = G.rides.get(${park.swing}); for (var i = 0; i < 9; i++) G.rides.join(r, 900000 + i); })()`);
  await api.frames(40);                                   // (the board's text is looked up twice a second)
  await click(np.x, np.y);
  w = await winText('path_sign');
  const shown = await js(`G.paths.boardAt(${np.x}, ${np.y})`);
  check(shown.length === 1 && shown[0].id === park.swing && shown[0].line === 9 && shown[0].wait > 0, 'nine guests in line: the board has a wait to show (' + shown[0].wait + ' ticks)');
  const waitText = await T('path.board.wait', { n: Math.round(shown[0].wait / 30), line: 9, room: shown[0].room });
  check(w.includes(await T('path.item.board')) && w.includes(swingName) && w.includes(waitText), 'a click on the board opens its window with the ride and "' + waitText + '"');
  await shot('5-board-window');
  // the look of both, all round and at three zooms
  await js(`G.ui.closeAllWindows(); G.debug.cam(${X} + 1, ${Y} - 4); 1`);
  for (const rot of [0, 1, 2, 3]) { await js(`G.debug.rot(${rot}); G.debug.zoom(2); G.debug.cam(${X} + 1, ${Y} - 4); 1`); await api.frames(4); await shot('6-signs-rot' + rot); }
  for (const zoom of [0.5, 1]) { await js(`G.debug.rot(0); G.debug.zoom(${zoom}); G.debug.cam(${X} + 1, ${Y} - 4); 1`); await api.frames(4); await shot('7-signs-zoom' + zoom); }
  await js(`G.debug.zoom(1); G.debug.rot(0); G.debug.cam(${X} + 3, ${Y} - 6); 1`);
  await api.frames(4);
  // removal from the window, with the refund
  await click(np.x, np.y);
  const before = await js(`G.finance.cash()`);
  const rm = await js(`(function () { var b = document.querySelector('#win-path_sign .w-btn.danger'); var r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: b.innerText }; })()`);
  check(rm.text.includes(await js(`G.fmt.money(Math.round(G.content.get('pathItem', 'board').cost / 2))`)), 'the window offers to remove it and names the refund: "' + rm.text.trim() + '"');
  await press(rm);
  check(await js(`G.paths.itemAt(${np.x}, ${np.y}) === null && G.finance.cash() === ${before} + Math.round(G.content.get('pathItem', 'board').cost / 2) && !G.ui.getWindow('path.sign')`), 'the board is gone, half its price is back, the window has closed');

  // ------------------------------------------------ a no-entry sign: refused where it would cut the park, placed on a loop
  {
    const loop = await js(`(function () { var P = G.paths, F = { free: true, unlocked: true }, ok = true;
      [[1, 1], [2, 1], [2, 2], [2, 3], [1, 3]].forEach(function (t) { ok = P.place({ x: ${X} + t[0], y: ${Y} - t[1], style: 'tarmac' }, F).ok && ok; }); return ok; })()`);
    check(loop, 'a loop of footpath beside the street');
    await js(`G.ui.closeAllWindows(); G.debug.zoom(2); G.debug.cam(${X} + 1, ${Y} - 3); 1`);
    await api.frames(4);
    await key('p');
    await press(await tabOf('paths', 4, 2));
    await press(await tabOf('paths', 6, 5));
    let pw = await winText('paths');
    check(pw.includes(await T('path.item.noentry')) && pw.includes(await T('path.hint.item.noentry')), 'the no-entry tab names the sign and says what it does');
    // the pointer near a side of the tile picks that side (0 north, 1 east, 2 south, 3 west)
    const edge = async (x, y, side) => {
      const fx = x + 0.5 + [0, 0.36, 0, -0.36][side], fy = y + 0.5 + [-0.36, 0, 0.36, 0][side];
      const q = await js(`(function () { var q = G.debug.screen(${fx}, ${fy}, G.map.surfaceZ(${fx}, ${fy})); var el = document.elementFromPoint(q.x, q.y); return { x: q.x, y: q.y, on: el ? el.id || el.className : null }; })()`);
      if (q.on !== 'game') throw new Error('ui-guests: the side of tile ' + x + ',' + y + ' is covered by "' + q.on + '"');
      await page.mouse.move(q.x, q.y); await api.frames(3);
      return q;
    };
    await edge(X, Y - 5, 0);
    check((await tip()) === (await T('path.err.signShutsIn')), 'on the street, shut from the north: "' + (await tip()) + '"');
    await edge(X, Y - 5, 2);
    check((await tip()) === (await T('path.err.signCutsOff')), 'shut from the south: "' + (await tip()) + '"');
    await edge(X, Y - 5, 1);
    check((await tip()) === (await T('path.err.signWay')), 'on a side with no footpath: "' + (await tip()) + '"');
    const cashNo = await js(`G.finance.cash()`);
    await edge(X + 2, Y - 2, 2);
    check((await tip()).includes(await js(`G.fmt.money(G.content.get('pathItem', 'noentry').cost)`)), 'on the loop the pointer shows the price');
    await page.mouse.down(); await page.mouse.up(); await api.frames(4);
    check(await js(`G.paths.itemAt(${X} + 2, ${Y} - 2) === 'noentry' && G.paths.at(${X} + 2, ${Y} - 2).side === 2 && G.finance.cash() === ${cashNo} - G.content.get('pathItem', 'noentry').cost`), 'a click puts the sign on the south side of the tile');
    check(await js(`G.nav.banAt(${X} + 2, ${Y} - 2) === 4 && G.nav.dist('park.exit', ${X} + 2, ${Y} - 2) > 0`), 'guests no longer step onto it from the south, and can still leave');
    await key('Escape');
    for (const rot of [0, 1, 2, 3]) { await js(`G.debug.rot(${rot}); G.debug.zoom(2); G.debug.cam(${X} + 1, ${Y} - 3); 1`); await api.frames(4); await shot('8-noentry-rot' + rot); }
    for (const zoom of [0.5, 1]) { await js(`G.debug.rot(0); G.debug.zoom(${zoom}); G.debug.cam(${X} + 1, ${Y} - 3); 1`); await api.frames(4); await shot('9-noentry-zoom' + zoom); }
    await js(`G.paths.removeItem({ x: ${X} + 2, y: ${Y} - 2 }, { free: true }); [[1, 1], [2, 1], [2, 2], [2, 3], [1, 3]].forEach(function (t) { G.paths.remove({ x: ${X} + t[0], y: ${Y} - t[1] }, { free: true }); });
      G.ui.closeAllWindows(); G.debug.zoom(1); G.debug.rot(0); G.debug.cam(${X} + 3, ${Y} - 6); 1`);
    await api.frames(4);
  }

  // ------------------------------------------------ staff: a new hire starts where the player clicks
  await js(`G.ui.closeAllWindows(); G.debug.cam(${X} + 3, ${Y} - 8); 1`);
  await api.frames(4);
  await js(`G.staff.ui.openList('handyman'); 1`);
  await api.frames(4);
  const hireBtn = () => js(`(function () { var b = document.querySelector('#win-staff .w-btn.primary'); var r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: b.innerText.trim() }; })()`);
  let hb = await hireBtn();
  check(hb.text === (await T('staff.hire')), 'the staff window has its Hire button: "' + hb.text + '"');
  await press(hb);
  hb = await hireBtn();
  check(await js(`G.tools.active && G.tools.active.id === 'staff.hire' && G.staff.count() === 0`), 'Hire hires nobody yet: it arms a tool');
  check(hb.text === (await T('staff.hire.where')), 'and the button says what to do next: "' + hb.text + '"');
  await hover(X + 5, Y - 12);
  check((await tip()) === (await T('staff.err.needPath')), 'on the grass the pointer says where staff can stand: "' + (await tip()) + '"');
  await click(X + 5, Y - 12);
  check(await js(`G.staff.count() === 0 && G.tools.active && G.tools.active.id === 'staff.hire'`), 'a click there hires nobody and the tool stays');
  await hover(X, Y - 14);
  check((await tip()) === (await T('staff.hire.tip', { type: await T('staff.type.handyman') })), 'on a footpath it says who starts here: "' + (await tip()) + '"');
  await shot('8-hire-tool');
  await click(X, Y - 14);
  const hired = await js(`(function () { var m = G.staff.list()[0]; return m ? { n: G.staff.count(), type: m.type, x: m.tx, y: m.ty, tool: G.tools.active ? G.tools.active.id : null } : null; })()`);
  check(hired && hired.n === 1 && hired.type === 'handyman' && hired.x === X && hired.y === Y - 14 && hired.tool === null, 'a click on the footpath hires one handyman on that very tile, fourteen tiles from the gate, and the tool is done');
  check((await hireBtn()).text === (await T('staff.hire')), 'the button is Hire again');
  check((await winText('staff')).includes(await js(`G.tv(G.staff.nameOf(G.staff.list()[0]))`)), 'and the list has him');
  // Escape gives the tool up without a hire
  await press(await hireBtn());
  await key('Escape');
  check(await js(`G.staff.count() === 1 && !G.tools.active && !!G.ui.getWindow('staff')`), 'Escape gives up without a hire; the staff window stays');

  // ------------------------------------------------ staff: all patrol zones at once
  const crew = await js(`(function () {
    var S = G.staff, FREE = { free: true }, a = S.list()[0];
    var b = S.get(S.hire({ type: 'handyman', x: ${X}, y: ${Y - 20} }, FREE).id), c = S.get(S.hire({ type: 'mechanic', x: ${X}, y: ${Y - 8} }, FREE).id), d = S.get(S.hire({ type: 'handyman', x: ${X}, y: ${Y - 4} }, FREE).id);
    var blk = function (x, y) { return S.blockAt(x, y); };
    S.setZone({ id: a.id, blocks: [blk(${X}, ${Y - 14}), blk(${X}, ${Y - 10}), blk(${X + 4}, ${Y - 14})], on: true });
    S.setZone({ id: b.id, blocks: [blk(${X}, ${Y - 20}), blk(${X - 4}, ${Y - 20}), blk(${X}, ${Y - 24})], on: true });
    S.setZone({ id: c.id, blocks: [blk(${X}, ${Y - 10}), blk(${X}, ${Y - 6}), blk(${X + 4}, ${Y - 6})], on: true });
    return { a: a.id, b: b.id, c: c.id, d: d.id, zones: [a, b, c, d].map(function (m) { return S.hasZone(m) ? m.zone.length : 0; }) };
  })()`);
  check(crew.zones.join() === '3,3,3,0', 'three of four members have a patrol zone of three blocks: ' + crew.zones);
  await api.frames(24);
  const sw = () => js(`(function () { var l = [].slice.call(document.querySelectorAll('#win-staff .w-toggle')).filter(function (e) { return e.offsetParent; }); var b = l[l.length - 1]; var r = b.getBoundingClientRect();
    return { x: r.left + 14, y: r.top + r.height / 2, text: b.innerText.trim(), on: b.classList.contains('on') }; })()`);
  let z = await sw();
  check(z.text === (await T('staff.zone.all')) && !z.on && !(await js(`G.staff.ui.zonesShown()`)), 'the staff window has the switch "' + z.text + '", off');
  const swatches = () => js(`[].slice.call(document.querySelectorAll('#win-staff .staff-zone-sw')).filter(function (e) { return e.style.display !== 'none' && e.offsetParent; }).map(function (e) { return e.style.background; })`);
  check((await swatches()).length === 0, 'no colours in the list while it is off');
  await js(`G.debug.cam(${X} + 2, ${Y} - 14); 1`);
  await api.frames(4);
  await shot('9-zones-off');
  // what the map looks like under the first zone, before and after
  const px = await at(X + 2, Y - 13);
  const pixel = async () => { const b = await page.screenshot({ clip: { x: Math.round(px.x) - 2, y: Math.round(px.y) - 2, width: 4, height: 4 } }); return b.toString('base64'); };
  const before2 = await pixel();
  await press(z);
  await api.frames(24);
  z = await sw();
  check(z.on && (await js(`G.staff.ui.zonesShown()`)), 'a click switches it on');
  const cols = await js(`[${crew.a}, ${crew.b}, ${crew.c}, ${crew.d}].map(function (id) { return G.staff.ui.zoneColor(id); })`);
  check(cols[0] && cols[1] && cols[2] && cols[3] === null && new Set(cols.slice(0, 3)).size === 3, 'each member with a zone has a colour of his own: ' + cols);
  const after2 = await pixel();
  check(after2 !== before2, 'the map is tinted where the first zone lies');
  check((await swatches()).length === 2, 'the handymen with a zone carry their colour in the list (the mechanic is on another tab): ' + (await swatches()).length);
  await shot('10-zones-on');
  for (const rot of [1, 2, 3]) { await js(`G.debug.rot(${rot}); G.debug.cam(${X} + 2, ${Y} - 14); 1`); await api.frames(4); await shot('11-zones-rot' + rot); }
  await js(`G.debug.rot(0); G.debug.zoom(0.5); G.debug.cam(${X} + 2, ${Y} - 14); 1`);
  await api.frames(4);
  await shot('12-zones-zoom0.5');
  await js(`G.debug.zoom(1); G.debug.cam(${X} + 2, ${Y} - 14); 1`);
  // painting one member's zone with the others in view
  await js(`G.staff.ui.editZone(${crew.d}); 1`);
  await api.frames(4);
  check(await js(`G.tools.active && G.tools.active.id === 'staff.zone' && G.staff.ui.zonesShown()`), 'the zone tool of the fourth member works with all zones in view');
  await click(X + 6, Y - 18);
  check(await js(`G.staff.hasZone(G.staff.get(${crew.d})) && !!G.staff.ui.zoneColor(${crew.d})`), 'his new zone gets a colour at once');
  await api.frames(24);
  await shot('13-zones-painting');
  await key('Escape');
  // closing the window with the switch puts the zones away
  await js(`G.ui.closeWindow('staff'); 1`);
  await api.frames(4);
  check(!(await js(`G.staff.ui.zonesShown()`)), 'closing the staff window switches the zones off');
  const gone = await pixel();
  check(gone === before2, 'and the map is as it was');
  // ------------------------------------------------ staff: what the park can keep busy, said on the hiring page
  for (const type of ['handyman', 'mechanic', 'security', 'entertainer']) {
    await js(`G.staff.ui.openList('${type}'); 1`);
    await api.frames(6);
    const note = await js(`(function () { var w = document.getElementById('win-staff'), r = w.getBoundingClientRect(), e = [].slice.call(w.querySelectorAll('.staff-load')).filter(function (x) { return x.offsetParent; })[0];
      if (!e) return null; var q = e.getBoundingClientRect(); return { text: e.innerText, fits: q.right <= r.right && q.left >= r.left && e.scrollWidth <= e.clientWidth + 1, inView: r.bottom <= innerHeight && r.right <= innerWidth }; })()`);
    const wl = await js(`G.staff.workload('${type}')`);
    const verdict = await T(wl.have < wl.need ? 'staff.load.short' : wl.have > wl.need ? (wl.need ? 'staff.load.over' : 'staff.load.none') : (wl.need ? 'staff.load.enough' : 'staff.load.none'), { n: wl.need });
    check(note && note.text.startsWith(verdict) && note.fits && note.inView, 'the ' + type + ' page says what the park can keep busy: "' + (note && note.text) + '"');
    // and what the job is (an entertainer: where he performs, what it does, when he earns his wage)
    const does = await js(`(function () { var w = document.getElementById('win-staff'), r = w.getBoundingClientRect(), e = [].slice.call(w.querySelectorAll('.staff-does')).filter(function (x) { return x.offsetParent; })[0];
      if (!e) return null; var q = e.getBoundingClientRect(); return { text: e.innerText, fits: q.right <= r.right && q.left >= r.left && q.bottom <= r.bottom && e.scrollWidth <= e.clientWidth + 1 }; })()`);
    check(does && does.text === (await T('staff.does.' + type)) && does.fits, 'the ' + type + ' page says what the job is: "' + (does && does.text) + '"');
  }
  await shot('14-staff-workload');
  await js(`G.ui.closeWindow('staff'); 1`);
  check(await js(`G.errors.count === 0`), 'no errors reported by the game: ' + (await js(`G.errors.list.join(' | ')`)));
};
