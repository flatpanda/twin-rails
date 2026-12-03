// Browser regression of what stage 5b joined across modules, with real mouse and keyboard input
// (a --pw script for tools/shot.mjs; exits non-zero with --strict):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/ui-cross.mjs
//   UIX_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-cross.mjs
// Covers: building clears small scenery (a path dragged through trees, a ride and its hut on
// trees, a track piece and a whole design: the pointer's price names what goes and what comes
// back, amber marks under the pieces, the option that switches it off); on-ride photos (the
// income page of a ride with a photo point, the buyer's inventory and thought); transport (a
// monorail between two stations in a long park: a second pair of huts placed with the mouse,
// riders from both ends, journeys, its price, the guest's thought; the main view follows a train);
// scenario rules (the briefing line of each of the three, the protected tree, the height limit
// at the ride tool, the marketing window without advertising).
// Screenshots go to .tmp/shots/uix-<lang>-<width>-*.png (UIX_OUT=dir puts them elsewhere).
// Runs against the release build as well as a dev build.
export default async (page, api) => {
  const lang = process.env.UIX_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uix-${lang}-${size.width}`;
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-cross: ' + msg); console.log('[ui-cross] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIX_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const T = (key, params) => js(`G.t(${JSON.stringify(key)}, ${JSON.stringify(params || null)})`);
  const at = async (x, y, z) => {
    const p = await js(`(function () { var p = G.debug.screen(${x} + 0.5, ${y} + 0.5, ${z === undefined ? `G.map.surfaceZ(${x} + 0.5, ${y} + 0.5)` : z});
      var el = document.elementFromPoint(p.x, p.y); return { x: p.x, y: p.y, on: el ? el.id || el.className : null }; })()`);
    if (p.on !== 'game') throw new Error(`ui-cross: tile ${x},${y} at ${Math.round(p.x)},${Math.round(p.y)} is covered by "${p.on}"`);
    return p;
  };
  const hover = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await api.frames(3); return p; };
  const click = async (x, y) => { await hover(x, y); await page.mouse.down(); await page.mouse.up(); await api.frames(3); };
  const key = async (k) => { await page.keyboard.press(k); await api.frames(3); };
  const tip = () => js(`(document.getElementById('tooltip-tool') || {}).innerText || ''`);
  const money = (c) => js(`G.fmt.money(${c})`);
  const trees = (x, y) => js(`G.map.elementsAt(${x}, ${y}).filter(function (e) { return e.t === 'scenery'; }).length`);

  // ================================================================= building clears small scenery
  await js(`G.debug.play(); G.scenarios.startSandbox({ style: 'plains', size: 64, seed: 9, noMoney: false, allUnlocked: true }); 1`);
  await api.frames(6);
  await js(`G.ui.closeAllWindows(); G.debug.speed(0); G.debug.lang('${lang}'); G.weather.setFixed('fair'); G.debug.zoom(1); G.debug.rot(0); G.prefs.set('clearScenery', true); 1`);
  const park = await js(`(function () {
    var e = G.paths.entrances()[0], FREE = { free: true, unlocked: true }, SC = G.scenery;
    G.map.setOwnershipRect(2, 2, G.map.W - 3, e.y - 1, 1);
    G.terrain.clear({ x0: 2, y0: 2, x1: G.map.W - 3, y1: e.y - 1 }, { free: true });
    var b = new G.scenarios.Builder(e, FREE);
    b.flat(-14, 1, 14, 30); b.street(0, 1, 0, 4);
    // a row of the player's own trees across the way of a path, a grove where a ride will stand
    var X = e.x, Y = e.y, log = b.log.slice();
    [[1, 4, 'tree.oak'], [2, 4, 'tree.birch', 0], [2, 4, 'shrub.rose', 2], [3, 4, 'bed.tulip']].forEach(function (s) {
      var r = SC.place({ id: s[2], x: X + s[0], y: Y - s[1], q: s[3] }); if (!r.ok) log.push(s[2] + ': ' + r.err); });
    [[5, 9, 'tree.fir'], [6, 10, 'tree.maple'], [7, 9, 'tree.pine', 1]].forEach(function (s) {
      var r = SC.place({ id: s[2], x: X + s[0], y: Y - s[1], q: s[3] }); if (!r.ok) log.push(s[2] + ': ' + r.err); });
    return { x: X, y: Y, log: log, cash: G.finance.cash(), back: -SC.remove({ x: X + 1, y: Y - 4 }, { test: true }).cost,
      path: G.paths.place({ x: X + 4, y: Y - 4, style: 'tarmac' }, { test: true }).cost };
  })()`);
  check(park.log.length === 0 && park.back > 0, 'the test park stands, with trees of the player in the way');
  const X = park.x, Y = park.y;
  await js(`G.debug.cam(${X} + 4, ${Y} - 7); 1`);
  await api.frames(4);

  // ---- a path dragged through them
  await key('p');
  await hover(X + 1, Y - 4);
  let tp = await tip();
  check(tp.includes(await money(Math.abs(park.path - park.back))) && tp.includes((await T('tool.clears.back', { n: 1, cost: await money(park.back) })).trim()),
    'over the oak the pointer gives the price with the refund in it and says what goes: "' + tp + '"');
  check(await js(`!!(G.tools.clearing && G.tools.clearing.length === 1)`), 'and the oak is marked');
  await shot('1-path-tip');
  let p0 = await at(X + 1, Y - 4), p1 = await at(X + 3, Y - 4);
  await page.mouse.move(p0.x, p0.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(p0.x + (p1.x - p0.x) * i / 8, p0.y + (p1.y - p0.y) * i / 8); await api.frames(1); }
  await page.mouse.up(); await api.frames(3);
  const laid = await js(`[1, 2, 3].map(function (u) { return G.paths.at(${X} + u, ${Y} - 4) ? 1 : 0; }).join('')`);
  check(laid === '111', 'the drag lays all three tiles: ' + laid);
  check((await trees(X + 1, Y - 4)) + (await trees(X + 2, Y - 4)) + (await trees(X + 3, Y - 4)) === 0, 'the oak, the birch, the rose and the tulips are gone');
  const spent = await js(`${park.cash} - G.finance.cash()`);
  const due = await js(`(function () { var SC = G.scenery, c = function (id) { var d = G.content.get('scenery', id); return Math.round(d.cost * d.refund); };
    return 3 * ${park.path} - c('tree.oak') - c('tree.birch') - c('shrub.rose') - c('bed.tulip'); })()`);
  check(spent === due, 'the park paid three tiles less four refunds: ' + spent);
  await key('Escape');

  // ---- a ride on the grove, and its hut on a tree
  await js(`G.rides.ui.startBuild('carousel'); 1`);
  await api.frames(3);
  await hover(X + 6, Y - 10);
  tp = await tip();
  const rb = await js(`(function () { var t = G.rides.type('carousel'); return { cost: t.cost, n: (G.tools.clearing || []).length }; })()`);
  check(rb.n === 3 && tp.includes((await T('tool.clears', { n: 3 })).trim().split(/[(（]/)[0].trim().slice(0, 6)), 'the ride ghost marks three pieces and the pointer names them: "' + tp + '"');
  await shot('2-ride-tip');
  await click(X + 6, Y - 10);
  const ride = await js(`(function () { var r = G.rides.list()[0]; return r ? { id: r.id, cost: r.cost, x: r.x, y: r.y, w: r.w, h: r.h } : null; })()`);
  check(ride && ride.cost === rb.cost, 'the carousel stands and is worth its own price');
  check((await trees(X + 5, Y - 9)) + (await trees(X + 6, Y - 10)) + (await trees(X + 7, Y - 9)) === 0, 'the grove is cleared');
  // (the hut tool is armed after the build: plant a shrub on a spot and put the entrance there)
  const spot = await js(`(function () { var r = G.rides.get(${ride.id}), s = G.rides.hutSpots(r, 'entrance').filter(function (q) { return G.rides.placeHut({ id: r.id, role: 'entrance', x: q.x, y: q.y, dir: q.dir }, { test: true }).ok; })[0];
    G.scenery.place({ id: 'shrub.box', x: s.x, y: s.y, q: 0 }); return s; })()`);
  await hover(spot.x, spot.y);
  tp = await tip();
  check(tp.includes((await T('tool.clears.back', { n: 1, cost: 'X' })).trim().split(/[(（]/)[0].trim()), 'the hut tool says the shrub goes: "' + tp + '"');
  await click(spot.x, spot.y);
  check(await js(`(function () { var r = G.rides.get(${ride.id}); return !!r.entrance && r.entrance.x === ${spot.x} && r.entrance.y === ${spot.y}; })()`) && (await trees(spot.x, spot.y)) === 0, 'the entrance stands where the shrub was');
  await key('Escape'); await key('Escape');
  await js(`G.ui.closeAllWindows(); 1`);

  // ---- track: the first piece on a tree, the next piece on another, a whole design over a wood
  await js(`(function () { var SC = G.scenery; SC.place({ id: 'tree.oak', x: ${X} - 8, y: ${Y} - 8 }); SC.place({ id: 'tree.oak', x: ${X} - 7, y: ${Y} - 8 });
    G.debug.cam(${X} - 6, ${Y} - 9); G.rides.trackUi.startBuild(G.rides.type('pocketCoaster')); G.rides.trackUi.chooseDesign(null); })(); 1`);
  await api.frames(4);
  const sdir = await js(`G.rides.trackUi.startState.dir`);
  await hover(X - 8, Y - 8);
  tp = await tip();
  check(/1/.test(tp) && (await js(`(G.tools.clearing || []).length`)) === 1, 'a station piece on an oak: "' + tp + '"');
  await click(X - 8, Y - 8);
  const tr = await js(`(function () { var r = G.rides.list().filter(function (q) { return q.kind === 'tracked'; })[0]; return r ? { id: r.id, n: r.tk.ps.length } : null; })()`);
  check(tr && tr.n === 1 && (await trees(X - 8, Y - 8)) === 0, 'the station piece stands, the oak is gone');
  await js(`G.ui.closeAllWindows(); 1`);

  // ---- the option
  await js(`G.ui.openMenu('options'); 1`);
  await api.frames(4);
  const row = page.locator('#win-sys_menu [data-opt="clearScenery"]');
  check((await row.count()) === 1 && (await row.innerText()).includes(await T('menu.clearScenery')), 'the options have the switch: ' + (await T('menu.clearScenery')));
  check(await js(`(function () { var w = document.getElementById('win-sys_menu'), r = w.getBoundingClientRect(); return r.bottom <= window.innerHeight && r.right <= window.innerWidth; })()`), 'the options window still fits the screen');
  await shot('3-options');
  await row.click(); await api.frames(3);
  check((await js(`G.prefs.get('clearScenery')`)) === false, 'a click switches it off');
  await js(`G.ui.closeAllWindows(); G.scenery.place({ id: 'tree.oak', x: ${X} + 4, y: ${Y} - 4 }); G.debug.cam(${X} + 4, ${Y} - 7); 1`);
  await key('p');
  await hover(X + 4, Y - 4);
  check((await tip()) === (await T('err.obstructed')), 'now the oak is in the way: "' + (await tip()) + '"');
  await click(X + 4, Y - 4);
  check(!(await js(`!!G.paths.at(${X} + 4, ${Y} - 4)`)) && (await trees(X + 4, Y - 4)) === 1, 'and nothing is built or cleared');
  await key('Escape');
  await js(`G.prefs.set('clearScenery', true); G.ui.closeAllWindows(); 1`);
  void sdir;

  // ================================================================= on-ride photos and souvenirs
  await js(`G.scenarios.startSandbox({ style: 'plains', size: 80, seed: 9, noMoney: false, allUnlocked: true }); 1`);
  await api.frames(6);
  const pp = await js(`(function () {
    var e = G.paths.entrances()[0], FREE = { free: true, unlocked: true }, q = { gap: 5 };
    G.ui.closeAllWindows(); G.debug.speed(0); G.debug.lang('${lang}');
    G.terrain.clear({ x0: e.x - 30, y0: e.y - 50, x1: e.x + 30, y1: e.y - 1 }, FREE);
    var b = new G.scenarios.Builder(e, FREE);
    b.flat(-30, 1, 30, 48); b.street(0, 1, 0, 40);
    b.ride('carousel', -1, 3, q); b.ride('ship', 1, 3, q); b.ride('swing', -1, 8, q); b.ride('pendulum', 1, 9, q);
    var coaster = b.design('weathercock', 22, { gap: 5 });
    b.shop('burgerBar', -1, 14); b.shop('sodaStand', 1, 14); b.shop('restroom', -1, 16); b.shop('cashMachine', -1, 18);
    var shop = b.shop('souvenirShop', 1, 16);
    b.furnish(0, 2, 0, 40, 2);
    ['handyman', 'handyman', 'mechanic', 'mechanic'].forEach(function (s) { G.staff.hire({ type: s }, FREE); });
    G.park.setEntryFee({ fee: 500 }); G.weather.setFixed('sunny');
    G.sim.step(5 * 30 * G.C.TICKS_PER_DAY);
    var holder = G.guests.list().filter(function (g) { return g.inv.photo && g.in; })[0];
    var hat = G.guests.list().filter(function (g) { return g.inv.hat && g.in; })[0];
    return { log: b.log, coaster: coaster.id, sold: coaster.st.ph | 0, holder: holder ? holder.id : 0, hat: hat ? hat.id : 0, hats: G.shops.soldOf(shop, 'hat'), x: e.x, y: e.y };
  })()`);
  check(pp.log.length === 0 && pp.sold > 0 && pp.holder > 0, 'five months of a park with a photo point: ' + pp.sold + ' photos sold, ' + pp.hats + ' hats in the sun');
  await js(`G.debug.cam(${pp.x} + 6, ${pp.y} - 16); G.rides.ui.open(${pp.coaster}, 'income').moveTo(10, 64); 1`);
  await api.frames(4);
  let rw = await page.locator('#win-ride_' + pp.coaster).innerText();
  const soldNow = await js(`G.rides.get(${pp.coaster}).st.ph`);
  check(rw.includes(await T('ride.photos')) && rw.includes(await T('ride.photos.val', { n: soldNow, amount: await money(soldNow * (await js(`G.guests.PHOTO_PRICE`))) })),
    'the income page of the coaster counts them with what they brought in');
  check(await js(`(function () { var w = document.getElementById('win-ride_${pp.coaster}'), r = w.getBoundingClientRect(); return r.bottom <= window.innerHeight && r.right <= window.innerWidth && w.querySelector('.win-body').scrollHeight <= w.querySelector('.win-body').clientHeight + 1; })()`), 'the page fits its window');
  await js(`G.guests.ui.open(${pp.holder}, 'inventory').moveTo(380, 64); 1`);
  await api.frames(4);
  const gw = await js(`[].map.call(document.querySelectorAll('.win'), function (w) { return w.innerText; }).join(' | ')`);
  check(gw.includes(await T('guest.inv.photo')), 'a buyer carries his photo (inventory of the guest window)');
  check(await js(`G.guests.list().some(function (g) { return g.th.some(function (th) { return th[0] === 'photo' && G.tv(G.guests.thought(th)).indexOf(G.tv(G.rides.nameOf(G.rides.get(${pp.coaster})))) >= 0; }); })`), 'and thinks of it by the name of the ride');
  await shot('4-photos');
  await js(`G.ui.closeAllWindows(); 1`);

  // ================================================================= transport between stations
  await js(`G.scenarios.startSandbox({ style: 'plains', size: 112, seed: 9, noMoney: false, allUnlocked: true }); 1`);
  await api.frames(6);
  const lp = await js(`(function () {
    var e = G.paths.entrances()[0], FREE = { free: true, unlocked: true }, q = { gap: 4 };
    G.ui.closeAllWindows(); G.debug.speed(0); G.debug.lang('${lang}');
    G.map.setOwnershipRect(2, 2, G.map.W - 3, e.y - 1, 1);
    G.terrain.clear({ x0: 2, y0: 2, x1: G.map.W - 3, y1: e.y - 1 }, FREE);
    var b = new G.scenarios.Builder(e, FREE);
    b.flat(-30, 1, 30, 75); b.street(0, 1, 0, 74);
    b.ride('carousel', -1, 3, q); b.ride('cups', 1, 3, q); b.ride('ship', -1, 8, q); b.ride('swing', 1, 8, q); b.ride('ferris', -1, 12, q); b.ride('spinner', 1, 13, q);
    b.ride('pendulum', -1, 63, q); b.ride('drop', 1, 63, q); b.ride('haunted', -1, 69, q); b.ride('bumper', 1, 69, q);
    b.shop('burgerBar', -1, 16); b.shop('sodaStand', 1, 16); b.shop('restroom', -1, 17); b.shop('infoKiosk', 1, 17);
    b.shop('burgerBar', -1, 52); b.shop('sodaStand', 1, 52); b.shop('restroom', -1, 53);
    b.furnish(0, 2, 0, 74, 3);
    var r = G.track.placeDesign({ design: { type: 'monorail', pieces: 'stn*3 s00*34 stn*3 tr3 tr3 s00*40 tr3 tr3', entrance: [0, -1], exit: [37, -1] }, x: e.x + 6, y: e.y - 19, dir: 0 }, FREE);
    var line = G.rides.get(r.id), en = line.entrance, ex = line.exit;
    // where a second exit (beside the entrance) and a second entrance (beside the exit) go: two platform pieces along
    var spots = G.rides.hutSpots(line, 'exit'), near = function (h) { return spots.filter(function (s) { return s.dir === h.dir && Math.abs(s.x - h.x) + Math.abs(s.y - h.y) === 2; })[0]; };
    var s1 = near(en), s2 = near(ex);
    [en, ex, s1, s2].forEach(function (h, i) { for (var k = 1; k <= 4; k++) b.path(k, e.y - h.y, i === 0 || i === 3 ? 'queueRed' : 'tarmac', 3); });
    ['handyman', 'handyman', 'handyman', 'handyman', 'mechanic', 'mechanic', 'mechanic'].forEach(function (s) { G.staff.hire({ type: s }, FREE); });
    G.park.setEntryFee({ fee: 700 }); G.weather.setFixed('fair');
    return { log: b.log, line: line.id, x: e.x, y: e.y, s1: s1, s2: s2, en: en, ex: ex };
  })()`);
  check(lp.log.length === 0, 'the long park stands: ' + lp.log.join('; '));
  // ---- a second exit at the station of the entrance, a second entrance at the station of the exit: with the mouse
  await js(`G.debug.zoom(1); G.debug.rot(0); G.rides.ui.open(${lp.line}).moveTo(10, 64); 1`);
  await api.frames(4);
  // (a tracked ride has nine tabs since the Upgrades tab: all of them inside the window's frame)
  const strip = await js(`(function () { var w = document.getElementById('win-ride_${lp.line}'), r = w.getBoundingClientRect(), tabs = w.querySelectorAll('.win-tabs .win-tab');
    return { n: tabs.length, out: [].filter.call(tabs, function (t) { var b = t.getBoundingClientRect(); return b.right > r.right + 0.5 || b.left < r.left - 0.5 || b.width < 24; }).length }; })()`);
  check(strip.n >= 9 && strip.out === 0, 'the ' + strip.n + ' tabs of a tracked ride window all lie inside its frame: ' + strip.out + ' outside');
  const hint = await T('track.stations.hint');
  check((await page.locator('#win-ride_' + lp.line).innerText()).includes(hint), 'the ride window says that every station takes its own huts: "' + hint.slice(0, 60) + '..."');
  for (const [role, spot] of [['exit', lp.s1], ['entrance', lp.s2]]) {
    await js(`G.debug.cam(${spot.x} - 6, ${spot.y}); 1`);
    await api.frames(4);
    await page.locator('#win-ride_' + lp.line + ' button', { hasText: await T('ride.hut.' + role) }).first().click();
    await api.frames(3);
    await click(spot.x, spot.y);
    await api.frames(3);
    if (role === 'entrance') { await key('Escape'); await api.frames(2); }       // (the entrance button goes on to the exit while there is none; here there is one)
  }
  const huts = await js(`(function () { var R = G.rides, line = R.get(${lp.line}), ps = R.platforms(line);
    return { n: ps.length, second: ps.slice(1).map(function (p) { return [p.entrance ? 'entrance' : '', p.exit ? 'exit' : ''].join(''); }).join(','), level: R.statusInfo(line).level,
      own: line.entrance.x === ${lp.en.x} && line.entrance.y === ${lp.en.y} && line.exit.x === ${lp.ex.x} && line.exit.y === ${lp.ex.y},
      els: [${lp.s1.x}, ${lp.s1.y}, ${lp.s2.x}, ${lp.s2.y}].length && !!G.map.findElement(${lp.s1.x}, ${lp.s1.y}, function (e) { return e.t === 'ride.hut' && e.role === 1; }) && !!G.map.findElement(${lp.s2.x}, ${lp.s2.y}, function (e) { return e.t === 'ride.hut' && e.role === 0; }) }; })()`);
  check(huts.n === 3 && huts.second === 'exit,entrance' && huts.own && huts.els, 'clicked beside the other station, a hut is one more and the first pair stays: ' + JSON.stringify(huts));
  await js(`G.debug.cam(${lp.s2.x} - 4, ${lp.s2.y} + 2); 1`);
  await api.frames(4);
  await shot('5-transport-huts');
  const run = await js(`(function () {
    var R = G.rides, line = R.get(${lp.line}), far = R.platforms(line)[2], board = { gate: 0, far: 0 }, h = R.guestHandler(), ob = h.onBoard;
    h.onBoard = function (id, ride) { var res = ob.apply(this, arguments); if (ride === line && res !== false) board[G.guests.get(id).hi ? 'far' : 'gate']++; return res; };
    R.setStatus({ id: line.id, status: 'open' });
    G.sim.step(4 * 30 * G.C.TICKS_PER_DAY);
    h.onBoard = ob;
    var hopper = G.guests.list().filter(function (g) { return g.in && g.th.some(function (th) { return th[0] === 'hop'; }); })[0], s = R.stats(line);
    return { hops: G.guests.totals().hops | 0, riders: s.customers, profit: s.profit, hopper: hopper ? hopper.id : 0, trains: line.tk.trains.length, board: board,
      fair: R.fairPrice(line), len: R.lineLength(line), queue: R.queueLength(line), farQueue: far.queue.length, level: R.statusInfo(line).level };
  })()`);
  Object.assign(lp, run);
  check(lp.trains === 3 && lp.riders >= 60 && lp.hops >= 20 && lp.hopper > 0, 'four months of a long park: the monorail carried ' + lp.riders + ', ' + lp.hops + ' of them walked on to what they took it for');
  check(lp.level === 0, 'all four huts are on their paths');
  check(lp.board.gate >= 20 && lp.board.far >= 15, 'guests board at both ends: ' + JSON.stringify(lp.board));
  await js(`G.debug.cam(${lp.x} + 8, ${lp.y} - 24); G.debug.zoom(1); G.rides.ui.open(${lp.line}, 'income').moveTo(10, 64); G.guests.ui.open(${lp.hopper}, 'thoughts').moveTo(380, 64); 1`);
  await api.frames(4);
  rw = await page.locator('#win-ride_' + lp.line).innerText();
  check(rw.includes(await money(lp.fair)) && lp.fair >= 4 * lp.len, 'the fair price of the line has its length in it: ' + (await money(lp.fair)) + ' for ' + lp.len + ' tiles');
  const hopText = await js(`G.tv(G.guests.thought(['hop', ${lp.line}, 0]))`);
  const gw2 = await js(`[].map.call(document.querySelectorAll('.win'), function (w) { return w.innerText; }).join(' | ')`);
  check(gw2.includes(hopText) || (await js(`!G.guests.get(${lp.hopper}).th.some(function (th) { return th[0] === 'hop'; })`)), 'a guest on his way says so: "' + hopText + '"');
  await shot('5-transport');
  // ---- the main view follows a train: the button under the picture, Escape lets go
  // (train 1 must be under way, not standing at a platform for its riders or broken down, when the
  // view is asked to move with it: where it is after four months depends on who took the line)
  await js(`(function () { var r = G.rides.get(${lp.line}), tr = r.tk.trains[0]; if (r.broken) G.rides.fix(r); for (var i = 0; i < 4000 && (tr.st !== 'run' || r.broken); i++) { G.sim.step(1); if (r.broken) G.rides.fix(r); } G.sim.step(40); })(); 1`);
  await js(`G.ui.closeAllWindows(); G.rides.ui.open(${lp.line}).moveTo(10, 64); G.debug.speed(1); 1`);
  await api.frames(4);
  const fbtn = page.locator('#win-ride_' + lp.line + ' button', { hasText: lang === 'zh' ? /跟随/ : /Follow/ }).first();        // (its label changes while it follows)
  await fbtn.click();
  await api.frames(3);
  const f0 = await js(`(function () { var v = G.render.main, tr = G.rides.get(${lp.line}).tk.trains[0]; return { on: !!v.follow, x: v.cam.x, y: v.cam.y, label: document.querySelector('#win-ride_${lp.line}').innerText }; })()`);
  check(f0.on && f0.label.includes(await T('track.follow.on', { n: 1 })), 'a click on "' + (await T('track.follow')) + '": the main view follows train 1 and the button says so');
  await page.waitForTimeout(1500);
  const f1 = await js(`(function () { var v = G.render.main, o = {}, p = G.trains.follow(${lp.line}, 0)(o, 0); return { on: !!v.follow, x: v.cam.x, y: v.cam.y, tx: p.x, ty: p.y }; })()`);
  check(f1.on && Math.abs(f1.x - f1.tx) < 1.5 && Math.abs(f1.y - f1.ty) < 1.5 && Math.abs(f1.x - f0.x) + Math.abs(f1.y - f0.y) > 0.5, 'the view moves with the train: from ' + f0.x.toFixed(1) + ',' + f0.y.toFixed(1) + ' to ' + f1.x.toFixed(1) + ',' + f1.y.toFixed(1));
  await shot('5-follow');
  await fbtn.click();
  await api.frames(3);
  check((await page.locator('#win-ride_' + lp.line).innerText()).includes(await T('track.follow.on', { n: 2 })), 'a second click moves on to train 2');
  await key('Escape');
  const f2 = await js(`({ on: !!G.render.main.follow, win: !!document.querySelector('#win-ride_${lp.line}') })`);
  check(!f2.on && f2.win, 'Escape lets go of the train and leaves the window open');
  await fbtn.click();
  await api.frames(2);
  await js(`G.ui.goTo(${lp.x}, ${lp.y} - 5); 1`);
  await api.frames(2);
  check(await js(`!G.render.main.follow`), 'and so does a jump of the view to another place');
  await js(`G.debug.speed(0); G.ui.closeAllWindows(); 1`);

  // ================================================================= scenario rules
  for (const [id, rule, params] of [['ribbon', 'keepTrees', null], ['foghorn', 'maxHeight', { n: 20 }], ['frostfall', 'noMarketing', null]]) {
    await js(`G.scenarios.start('${id}', { force: true, quiet: true }); 1`);
    await api.frames(6);
    await js(`G.ui.closeAllWindows(); G.debug.speed(0); G.debug.lang('${lang}'); G.scenarios.ui.showBriefing(true); 1`);
    await api.frames(4);
    const line = await T('scn.rule.' + rule, params);
    const bw = await js(`(function () { var w = [].filter.call(document.querySelectorAll('.win'), function (e) { return e.querySelector('.scn-rule'); })[0];
      if (!w) return null; var r = w.getBoundingClientRect(), b = w.querySelector('.win-body');
      return { text: w.innerText, rules: w.querySelectorAll('.scn-rule').length, fits: r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, scroll: b.scrollHeight - b.clientHeight }; })()`);
    check(bw && bw.rules === 1 && bw.text.includes(line), id + ': the briefing states the rule: "' + line + '"');
    check(bw.fits, id + ': the briefing fits the screen (it scrolls by ' + bw.scroll + ' px)');
    if (id === 'foghorn') await shot('6-briefing-' + id);
    await js(`G.ui.closeAllWindows(); 1`);
    if (rule === 'keepTrees') {
      // the bulldozer over a wild tree: nothing to clear there; a path over it: the tree is in the way
      const tree = await js(`(function () { var M = G.map; for (var i = 0; i < M.W * M.H; i++) if (M.own[i] === 1) { var l = M.els[i] || []; for (var k = 0; k < l.length; k++) if (l[k].t === 'scenery' && l[k].n && G.content.get('scenery', l[k].k).cat === 'tree' && l.length === 1 && M.isFlat(i % M.W, (i / M.W) | 0)) return { x: i % M.W, y: (i / M.W) | 0 }; } return null; })()`);
      check(!!tree, 'a wild tree on level park land');
      await js(`G.debug.zoom(1); G.debug.rot(0); G.debug.cam(${tree.x}, ${tree.y}); 1`);
      await api.frames(4);
      await key('p');
      await hover(tree.x, tree.y);
      const tp2 = await tip();
      check(tp2 === (await T('scn.err.keepTrees')), 'the path tool is refused at the protected tree, with the reason: "' + tp2 + '"');
      await click(tree.x, tree.y);
      check((await trees(tree.x, tree.y)) >= 1 && !(await js(`!!G.paths.at(${tree.x}, ${tree.y})`)), 'a click leaves the tree standing');
      await key('Escape');
      check((await js(`G.scenery.remove({ x: ${tree.x}, y: ${tree.y} }).err`)) === 'scn.err.keepTrees' && (await T('scn.err.keepTrees')).length > 4, 'removing it is refused with the rule\'s own words: "' + (await T('scn.err.keepTrees')) + '"');
    }
    if (rule === 'maxHeight') {
      const site = await js(`(function () { var M = G.map, R = G.rides; for (var i = 0; i < M.W * M.H; i++) { var x = i % M.W, y = (i / M.W) | 0; if (R.build({ type: 'ferris', x: x, y: y, dir: 0 }, { test: true, free: true, unlocked: true }).ok && R.build({ type: 'ferris', x: x + 1, y: y + 1, dir: 0 }, { test: true, free: true, unlocked: true }).ok) return { x: x + 1, y: y + 1 }; } return null; })()`);
      await js(`G.debug.unlockAll(true); G.debug.zoom(1); G.debug.rot(0); G.debug.cam(${site.x}, ${site.y}); G.rides.ui.startBuild('ferris'); 1`);
      await api.frames(4);
      await hover(site.x, site.y);
      const tp3 = await tip();
      check(tp3 === (await T('scn.err.maxHeight', { n: 20 })), 'a Ferris wheel is refused with the limit: "' + tp3 + '"');
      await shot('7-height');
      await key('Escape'); await js(`G.ui.closeAllWindows(); 1`);
    }
    if (rule === 'noMarketing') {
      await js(`G.ui.openWindow && G.keys.list().filter(function (k) { return k.id === 'marketing'; })[0].fn(); 1`);
      await api.frames(4);
      const mw = await js(`(function () { var w = document.getElementById('win-marketing'); if (!w) return null; var b = [].filter.call(w.querySelectorAll('button'), function (e) { return e.innerText.indexOf(G.t('mkt.start')) >= 0; })[0];
        return { text: w.innerText, note: !!w.querySelector('[data-rule="noMarketing"]'), disabled: b ? b.disabled || b.classList.contains('disabled') : null }; })()`);
      check(mw && mw.note && mw.text.includes(line) && mw.disabled === true, 'the marketing window says so and its Start button is off');
      await shot('8-marketing');
      await js(`G.ui.closeAllWindows(); 1`);
    }
  }

  check(await js(`G.errors.count === 0`), 'no errors reported by the game: ' + (await js(`G.errors.list.join(' | ')`)));
};
