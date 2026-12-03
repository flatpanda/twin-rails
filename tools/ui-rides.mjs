// Browser regression of rides, flat ride pictures and the track design
// library, with real mouse and keyboard input (a --pw script for
// tools/shot.mjs; exits non-zero with --strict):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/ui-rides.mjs
//   UIR_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-rides.mjs
// Covers: every part of a ride's footprint draws its own strip of the moving
// parts; a hut in front of a ride covers the ride's fence in every rotation;
// riders are figures of the person kit wearing what their guests wear, from a
// bounded set of sprites; the operation tab changes the options, each ride
// type shows its own, and its figures follow; the list window (a sortable
// table: sort, filter, prices in the row, a row opens and locates the ride,
// totals, the stalls item by item, resizing, 60 rides); figures by the month
// in every window; the maintenance tab (what a broken ride waits for, call a
// mechanic, inspect now, refurbish); the Guests tab with its click-through;
// the design library: save a ride's layout from its
// window, replace on request, the picker with built-in and own designs,
// export, delete, a refused and an accepted import, placing an own design
// for its listed price; the running preview of a ride type in the New ride
// window, the mode line of the operating tab and what a breakdown does.
// Screenshots go to .tmp/shots/uir-<lang>-<width>-*.png
// (UIR_OUT=dir puts them elsewhere). Leaves no design in the browser storage.
// Runs against the release build as well as a dev build.
export default async (page, api) => {
  const lang = process.env.UIR_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uir-${lang}-${size.width}`;
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-rides: ' + msg); console.log('[ui-rides] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIR_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const L = (en, zh) => (lang === 'zh' ? zh : en);
  const newGame = () => js(`G.debug.play(); G.newGame({ seed: 4, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 64 });
    G.debug.unlockAll(); G.debug.speed(0); G.debug.lang('${lang}'); G.weather.setFixed('fair'); G.debug.zoom(1); G.debug.rot(0); G.finance.setCash(5000000); G.rides.autoService = true; 1`);

  // ------------------------------------------------ painter order of a flat ride
  await newGame();
  const ride = await js(`(function () { var R = G.rides, r = R.build({ type: 'carousel', x: 30, y: 30, dir: 2 }, { free: true }), ride = R.get(r.id);
    // fence and hut walls pure magenta, the hut's roof green: the fence is the only thing drawn in the exact colour
    R.setColors({ id: ride.id, colors: ['#00c000', '#f6c93a', '#ff00ff'] });
    for (var i = 0; i < 16; i++) ride.riders.push(7000 + i);
    ride.ph = 'run'; ride.runT = G.flatRides.runTicks(ride, R.typeOf(ride)); ride.pt = G.state.clock.tick - 120;
    G.debug.zoom(2); G.debug.cam(31.5, 32.5, 3);
    return { id: ride.id, w: ride.w, h: ride.h }; })()`);
  await api.frames(4);
  // the moving parts are drawn once per strip-owning part: w + h - 1 times a frame
  const calls = await js(`(function () { var g = G.rides.gfx.get('carousel'), anim = g.anim, n = 0; g.anim = function () { n++; return anim.apply(this, arguments); };
    G.render.main.draw(); g.anim = anim; return n; })()`);
  check(calls === ride.w + ride.h - 1, 'the moving parts are drawn in ' + calls + ' strips, one per front tile of the footprint');
  // exact-magenta pixels inside the screen box of a hut spot, with and without the hut
  const magenta = (x, y) => js(`(function () { var v = G.render.main; v.draw(); var p = G.debug.screen(${x} + 0.5, ${y} + 0.5, G.map.surfaceZ(${x} + 0.5, ${y} + 0.5) + 2.6), c = v.canvas.getBoundingClientRect(), d = v.dpr || 1;
    var x0 = Math.round((p.x - c.left - 30) * d), y0 = Math.round((p.y - c.top - 34) * d), w = Math.round(60 * d), h = Math.round(64 * d), px = v.ctx.getImageData(x0, y0, w, h).data, n = 0;
    for (var i = 0; i < px.length; i += 4) if (px[i] === 255 && px[i + 1] === 0 && px[i + 2] === 255) n++;
    return n; })()`);
  let judged = 0;
  for (let rot = 0; rot < 4; rot++) {
    await js(`G.debug.rot(${rot}); G.debug.cam(31.5, 32.5, 3); 1`);
    await api.frames(2);
    // a hut in the middle of each side; the fence behind it must not show through it
    for (const [hx, hy] of [[31, 33], [33, 31], [31, 29], [29, 31]]) {
      const bare = await magenta(hx, hy);
      const ok = await js(`G.rides.placeHut({ id: ${ride.id}, role: 'entrance', x: ${hx}, y: ${hy} }).ok`);
      check(ok, 'hut at ' + hx + ',' + hy);
      const hut = await magenta(hx, hy);
      if (bare >= 12) {              // the fence runs through this box: the hut stands in front of it here
        judged++;
        if (hut > bare * 0.15) await shot('order-fail-r' + rot);
        check(hut <= bare * 0.15, `rotation ${rot}, hut at ${hx},${hy}: the fence stays behind the hut (${hut} of ${bare} fence pixels show)`);
      }
    }
    if (rot === 0) await shot('order');
  }
  check(judged >= 6, 'the fence was judged against a hut in front of it ' + judged + ' times');
  await js(`G.rides.removeHut({ id: ${ride.id}, role: 'entrance' }); 1`);

  // ------------------------------------------------ riders are the guests
  const look = await js(`(function () { var R = G.rides, P = G.paths, GU = G.guests, PG = G.peepGfx, L = G.peepLook, style = G.content.list('path').filter(function (d) { return d.kind === 'path'; })[0].id;
    P.place({ x: 40, y: 40, style: style }, { free: true });
    var g = GU.spawnAt(40, 40, G.map.maxZ(40, 40)), hd = R.gfx.head(g.id).slice(), rl = L.unpack(R.gfx.riderLook(g.id)), gl = L.unpack(g.look);
    return { shirt: R.gfx.shirt(g.id), want: PG.SHIRT[(g.look & 15) % PG.SHIRT.length], skin: hd[0], wantSkin: PG.SKIN[(g.look >> 7) & 3], top: hd[1],
      wantTop: (g.look >> 12) & 3 ? PG.HATC[(g.look >> 14) & 3] : PG.HAIR[((g.look >> 9) & 7) % PG.HAIR.length], other: R.gfx.shirt(987654321),
      kit: rl.shirt === gl.shirt % L.SHIRTS && rl.skin === gl.skin && (gl.hat ? rl.hat === 1 && rl.hatCol === gl.hatCol : rl.hat === 0 && rl.hair === gl.hair % L.HAIRS) && rl.child === gl.child && rl.item === 0 }; })()`);
  check(look.shirt === look.want && look.skin === look.wantSkin && look.top === look.wantTop, 'a rider wears his guest\'s shirt, skin and hair or hat');
  check(look.kit, 'and is drawn as that guest by the person kit (shirt, skin, hair or cap, adult or child)');
  check(/^#[0-9a-f]{6}$/i.test(look.other), 'an id that is no guest still gets a colour');
  // near: figures of the kit (cached sprites, a bounded set); far away: the plain bar
  const kit = await js(`(function () { var R = G.rides, GF = R.gfx, v = G.render.main, out = {};
    G.debug.zoom(2); G.debug.cam(31.5, 32.5, 3);
    for (var rot = 0; rot < 4; rot++) { G.debug.rot(rot); v.draw(); }
    out.near = GF.riderSprites();                    // (the painter-order check above drew them at zoom 2 already)
    G.debug.zoom(1); v.draw(); out.z1 = GF.riderSprites() - out.near;
    var n1 = GF.riderSprites(); G.debug.zoom(0.5); v.draw(); out.far = GF.riderSprites() - n1;
    for (var k = 0; k < 40; k++) { G.rides.get(${ride.id}).pt -= 7; G.debug.zoom(k & 1 ? 2 : 1); v.draw(); }
    out.total = GF.riderSprites(); G.debug.zoom(2); G.debug.rot(0);
    return out; })()`);
  check(kit.near >= 8 && kit.z1 >= 4, 'riders at zoom 2 and 1 are sprites of the person kit (' + kit.near + ' and ' + kit.z1 + ' made for 16 riders)');
  check(kit.far === 0, 'at zoom 0.5 they are the plain figure: no sprite is made');
  check(kit.total <= 2 * 16 * 4, 'and the set stays bounded while the ride turns: ' + kit.total + ' sprites for 16 riders at two zooms');
  await api.frames(2);
  await shot('riders');

  // ------------------------------------------------ the operation tab
  await newGame();
  const ship = await js(`(function () { var R = G.rides, r = R.build({ type: 'ship', x: 30, y: 30, dir: 2 }, { free: true }); R.placeHut({ id: r.id, role: 'entrance', x: 30, y: 32 }); R.placeHut({ id: r.id, role: 'exit', x: 34, y: 32 });
    G.debug.cam(32, 33); G.rides.ui.open(r.id, 'op'); return r.id; })()`);
  await api.frames(4);
  const shipWin = '#win-ride_' + ship;
  const op0 = JSON.parse(await js(`JSON.stringify(G.rides.get(${ship}).op)`)), perMonth0 = await js(`G.rides.capacityPerMonth(G.rides.get(${ship}))`);
  check(op0.load !== 'any' && op0.maxWait > 0 && op0.minWait >= 60, 'a new ride waits for a load, but not for ever: ' + JSON.stringify(op0));
  const text0 = await page.locator(shipWin + ' .win-body').innerText();
  check(text0.indexOf(L('Swings per ride', '每次摆动次数')) >= 0 && text0.indexOf(L('Ride mode', '运行模式')) >= 0, 'the ship counts swings and has a ride mode');
  const plus = page.locator(shipWin + ' .w-spin-val + .w-spin-btn');
  check((await plus.count()) === 3, 'three spinners: minimum wait, maximum wait, swings');
  for (let i = 0; i < 3; i++) { await plus.nth(i).click(); await api.frames(2); }
  await page.mouse.move(size.width * 0.6, size.height * 0.7);
  const op1 = JSON.parse(await js(`JSON.stringify(G.rides.get(${ship}).op)`));
  check(op1.minWait === op0.minWait + 30 && op1.maxWait === op0.maxWait + 30 && op1.cycles === op0.cycles + 1, 'each + raises its option');
  check((await js(`G.rides.capacityPerMonth(G.rides.get(${ship}))`)) < perMonth0, 'and the capacity of a month falls');
  check((await page.locator(shipWin + ' select').count()) === 2, 'two choices: the load and the mode');
  await page.locator(shipWin + ' select').nth(0).selectOption({ index: 3 });
  await api.frames(3);
  check((await js(`G.rides.get(${ship}).op.load`)) === 'full', 'the first dropdown sets the load');
  const before = JSON.parse(await js(`(function () { var r = G.rides.get(${ship}); return JSON.stringify({ i: r.ratings.intensity, run: G.flatRides.runTicks(r, G.rides.typeOf(r)) }); })()`));
  await page.locator(shipWin + ' select').nth(1).selectOption({ index: 2 });
  await api.frames(3);
  const wild = JSON.parse(await js(`(function () { var r = G.rides.get(${ship}); return JSON.stringify({ mode: r.op.mode, i: r.ratings.intensity, run: G.flatRides.runTicks(r, G.rides.typeOf(r)) }); })()`));
  check(wild.mode === 'wild' && wild.i > before.i && wild.run < before.run, 'the second the mode: wild is more intense and swings faster');
  check((await page.locator(shipWin + ' .win-body').innerText()) !== text0, 'the figures in the window follow');
  await shot('operation');
  // other types, other options: a carousel turns either way, a slide has nothing to count
  const others = await js(`(function () { var R = G.rides, a = R.build({ type: 'carousel', x: 20, y: 30, dir: 2 }, { free: true }), b = R.build({ type: 'slide', x: 40, y: 30, dir: 2 }, { free: true }); return { carousel: a.id, slide: b.id }; })()`);
  await js(`G.ui.closeAllWindows(); G.rides.ui.open(${others.carousel}, 'op').moveTo(10, 64); G.rides.ui.open(${others.slide}, 'op').moveTo(356, 64); 1`);
  await api.frames(4);
  const carText = await page.locator('#win-ride_' + others.carousel + ' .win-body').innerText();
  check(carText.indexOf(L('Rounds per ride', '每次转动圈数')) >= 0 && carText.indexOf(L('Direction', '运行方向')) >= 0 && carText.indexOf(L('Ride mode', '运行模式')) < 0, 'the carousel counts rounds and has a direction, no mode');
  check((await page.locator('#win-ride_' + others.slide + ' .w-spin').count()) === 2 && (await page.locator('#win-ride_' + others.slide + ' select').count()) === 1, 'the slide has its waits and its load: nothing with one value only is shown');
  await page.locator('#win-ride_' + others.carousel + ' select').nth(1).selectOption({ index: 1 });
  await api.frames(3);
  check((await js(`G.rides.get(${others.carousel}).op.dir`)) === 'backward', 'the carousel is set to run backwards');
  await shot('options');

  // ------------------------------------------------ the list window
  await newGame();
  const lp = await js(`(function () { var R = G.rides, P = G.paths, S = G.shops, st = G.content.list('path'), path = st.filter(function (d) { return d.kind === 'path'; })[0].id, queue = st.filter(function (d) { return d.kind === 'queue'; })[0].id, F = { free: true }, out = {};
    for (var x = 18; x <= 46; x++) P.place({ x: x, y: 38, style: path }, F);
    [['carousel', 20], ['ship', 25], ['drop', 33]].forEach(function (a) {
      var d = R.type(a[0]), x = a[1], r = R.get(R.build({ type: a[0], x: x, y: 35 - d.h, dir: 0 }, F).id);
      R.placeHut({ id: r.id, role: 'entrance', x: x, y: 35 }); R.placeHut({ id: r.id, role: 'exit', x: x + d.w - 1, y: 35 });
      P.place({ x: x, y: 36, style: queue, from: 0 }, F); P.place({ x: x, y: 37, style: queue, from: 0 }, F);
      P.place({ x: x + d.w - 1, y: 36, style: path }, F); P.place({ x: x + d.w - 1, y: 37, style: path }, F);
      R.setStatus({ id: r.id, status: 'open' });
      out[a[0]] = r.id;
    });
    out.burger = R.build({ type: 'burgerBar', x: 22, y: 39, dir: 0 }, F).id; out.kiosk = R.build({ type: 'infoKiosk', x: 24, y: 39, dir: 0 }, F).id;
    // some trade: the carousel earns most, the tower has had nobody
    R.bookSale(R.get(out.carousel), 9000, 60); R.bookSale(R.get(out.ship), 4000, 10);
    for (var k = 0; k < 9; k++) { S.sell(R.get(out.burger), 'burger', 900 + k); if (k < 4) S.sell(R.get(out.kiosk), 'map', 950 + k); if (k < 2) S.sell(R.get(out.kiosk), 'umbrella', 970 + k); }
    G.sim.step(5 * G.C.TICKS_PER_DAY); G.debug.speed(0);
    G.prefs.set('rideListSize', '');
    G.debug.cam(32, 30); G.debug.zoom(1);
    return out; })()`);
  await page.keyboard.press('o');
  await api.frames(5);
  const lw = '#win-ride_list', rowsSel = lw + ' .wtb-row:visible';
  check((await page.locator(lw).count()) === 1, 'the O key opens the list');
  const names = async () => page.locator(rowsSel + ' .wtb-c:first-child').allInnerTexts();
  const tableRows = () => js(`G.ui.getWindow('ride.list').table.rows().map(function (q) { return q.rid; })`);
  check((await page.locator(rowsSel).count()) === 3, 'three rides, three rows');
  const byName = await js(`G.rides.list().filter(G.rides.isAttraction).map(function (r) { return [G.tv(G.rides.nameOf(r)).toLowerCase(), r.id]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }).map(function (a) { return a[1]; })`);
  check(JSON.stringify(await tableRows()) === JSON.stringify(byName), 'sorted by name to begin with: ' + (await names()).join(', '));
  const heads = await page.locator(lw + ' .wtb-h').count();
  check(heads === 13, 'thirteen columns: name, status, three ratings, guests, queue, wait, ticket, profit, reliability, satisfaction, age');
  // A cell is cut off when its text is wider than it, or taller where the cell clips below: a
  // one-line cell clips only its sides (overflow: clip visible, 81-table.ui.js), so a CJK fallback
  // font taller than the line box (Firefox reports it as scrollHeight) is cut only when the text
  // leaves the row or footer the cell stands in.
  const CUT_OFF = `function cutOff(el) {
    if (el.scrollWidth > el.clientWidth + 1) return true;
    if (getComputedStyle(el).overflowY !== 'visible') return el.scrollHeight > el.clientHeight + 1;
    var rg = document.createRange(); rg.selectNodeContents(el);
    var t = rg.getBoundingClientRect(), p = el.parentNode.getBoundingClientRect();
    return t.height > 0 && (t.top < p.top - 0.5 || t.bottom > p.bottom + 0.5);
  }`;
  const cut = await js(`(function () { ${CUT_OFF} var bad = []; document.querySelectorAll('#win-ride_list .wtb-h, #win-ride_list .wtb-foot .wtb-c').forEach(function (el) { if (cutOff(el)) bad.push(el.textContent); }); var t = document.querySelector('#win-ride_list .wtb'); if (t.scrollWidth > t.clientWidth + 1) bad.push('the table is wider than its window'); return bad; })()`);
  check(cut.length === 0, 'no heading or total is cut off' + (cut.length ? ': ' + cut.join(' | ') : ''));
  const lbox = await page.locator(lw).boundingBox();
  check(lbox.x >= 0 && lbox.y >= 0 && lbox.x + lbox.width <= size.width && lbox.y + lbox.height <= size.height, 'the window fits the page: ' + Math.round(lbox.width) + ' x ' + Math.round(lbox.height));
  await shot('list');
  // sort: a click on a heading, a second click the other way round
  await page.locator(lw + ' .wtb-h[data-col="profit"]').click(); await api.frames(3);
  check(JSON.stringify(await tableRows()) === JSON.stringify([lp.carousel, lp.ship, lp.drop]), 'a click on Profit: the best earner first');
  await page.locator(lw + ' .wtb-h[data-col="profit"]').click(); await api.frames(3);
  check(JSON.stringify(await tableRows()) === JSON.stringify([lp.drop, lp.ship, lp.carousel]), 'a second click: the worst first');
  await page.locator(lw + ' .wtb-h[data-col="excitement"]').click(); await api.frames(3);
  check((await tableRows())[0] === lp.drop, 'a click on Excitement: the most exciting ride first');
  const foot = (await page.locator(lw + ' .wtb-foot').innerText()).replace(/\s+/g, ' ');
  const totals = await js(`(function () { var R = G.rides, c = 0, p = 0; R.list().filter(R.isAttraction).forEach(function (r) { var s = R.stats(r); c += s.customersPerMonth; p += s.profitPerMonth; }); return { c: G.fmt.int(c), p: G.fmt.money(p) }; })()`);
  check(/3/.test(foot) && foot.indexOf(totals.c) >= 0 && foot.indexOf(totals.p) >= 0, 'the totals row adds up the rides, their guests and their profit of the month: ' + foot);
  // the price in the row; the row itself opens the ride and shows it
  const price0 = await js(`G.rides.get(${lp.drop}).price`);
  await page.locator(rowsSel).first().locator('.w-spin-btn').nth(1).click(); await api.frames(3);
  check((await js(`G.rides.get(${lp.drop}).price`)) === price0 + 10, 'the + in a row raises that ride\'s ticket');
  check((await page.locator('#win-ride_' + lp.drop).count()) === 0, 'without opening it');
  check((await tableRows())[0] === lp.drop, 'and the row stays where it is under the pointer');
  await js(`G.debug.cam(10, 10); 1`);
  await page.locator(rowsSel).first().locator('.wtb-c').first().click(); await api.frames(4);
  const cam = await js(`(function () { var c = G.render.main.cam, r = G.rides.get(${lp.drop}); return Math.abs(c.x - r.x - r.w / 2) + Math.abs(c.y - r.y - r.h / 2); })()`);
  check((await page.locator('#win-ride_' + lp.drop).count()) === 1 && cam < 1.5, 'a click on the row opens the ride and moves the view to it');
  await js(`G.ui.closeWindow('ride:${lp.drop}'); 1`);
  // filter
  await page.locator(lw + ' select').selectOption({ index: 3 }); await api.frames(3);
  check((await page.locator(rowsSel).count()) === 2, 'the filter Thrill rides leaves two');
  await page.locator(lw + ' select').selectOption({ index: 1 }); await api.frames(3);
  check((await page.locator(rowsSel).count()) === 0, 'Needing attention: none');
  await js(`G.rides.breakDown(G.rides.get(${lp.ship}), 'drive'); G.rides.autoService = false; 1`); await api.frames(3);
  const problem = (await page.locator(rowsSel).allInnerTexts()).join(' ').replace(/\s+/g, ' ');
  check((await page.locator(rowsSel).count()) === 1 && problem.indexOf(L('Broken down', '故障')) >= 0 && problem.indexOf(L('employs no mechanic', '没有雇用机械师')) >= 0, 'a broken ride is listed there with its status and what it waits for: ' + problem.slice(0, 90));
  await shot('list-problem');
  await js(`G.rides.fix(G.rides.get(${lp.ship})); G.rides.autoService = true; 1`);
  await page.locator(lw + ' select').selectOption({ index: 0 }); await api.frames(3);
  // the stalls, item by item
  await page.locator(lw + ' .w-tab').nth(1).click(); await api.frames(4);
  const shopRows = (await page.locator(rowsSel).allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
  check(shopRows.length === 3, 'the Shops tab: a row per item sold (' + shopRows.length + ')');
  check(shopRows.some((t) => t.indexOf(L('Park map', '乐园地图')) >= 0) && shopRows.some((t) => t.indexOf(L('Umbrella', '雨伞')) >= 0) && shopRows.some((t) => t.indexOf(L('Burger', '汉堡')) >= 0), 'with what it sells');
  // every item says what it earns, the stall what it makes; no heading or total of this table is cut either
  const earn = await js(`(function () { var S = G.shops, k = G.rides.get(${lp.kiosk}), f = G.fmt.money; return { map: f(S.earnsPerMonth(k, 'map')), umb: f(S.earnsPerMonth(k, 'umbrella')), profit: f(G.rides.stats(k).profitPerMonth), n: S.soldPerMonth(k, 'map') }; })()`);
  const mapRow = shopRows.find((t) => t.indexOf(L('Park map', '乐园地图')) >= 0), umbRow = shopRows.find((t) => t.indexOf(L('Umbrella', '雨伞')) >= 0);
  check(earn.n > 0 && mapRow.indexOf(earn.map) >= 0 && umbRow.indexOf(earn.umb) >= 0, 'each row with what its item earns a month: ' + earn.map + ', ' + earn.umb);
  check(mapRow.indexOf(earn.profit) >= 0 !== umbRow.indexOf(earn.profit) >= 0, 'and the stall\'s profit of the month once, in its first row: ' + earn.profit);
  const shopHeads = (await page.locator(lw + ' .wtb-h').allInnerTexts()).join(' | ').replace(/\s+/g, ' ');
  check(shopHeads.indexOf(L('Earns a month', '每月毛利')) >= 0 && shopHeads.indexOf(L('Shop profit a month', '商店每月利润')) >= 0 && shopHeads.indexOf(L('Sold a month', '每月售出')) >= 0, 'columns: ' + shopHeads);
  const cutS = await js(`(function () { ${CUT_OFF} var bad = []; document.querySelectorAll('#win-ride_list .wtb-h, #win-ride_list .wtb-foot .wtb-c').forEach(function (el) { if (cutOff(el)) bad.push(el.textContent); }); return bad; })()`);
  check(cutS.length === 0, 'no heading or total of the shop table is cut off' + (cutS.length ? ': ' + cutS.join(' | ') : ''));
  const up0 = await js(`G.shops.priceOf(G.rides.get(${lp.kiosk}), 'umbrella')`);
  const umb = page.locator(rowsSel).filter({ hasText: L('Umbrella', '雨伞') });
  await umb.locator('.w-spin-btn').nth(0).click(); await api.frames(3);
  check((await js(`G.shops.priceOf(G.rides.get(${lp.kiosk}), 'umbrella')`)) === up0 - 10, 'the - in a row lowers the price of that item');
  await page.mouse.move(size.width - 30, size.height - 80);
  await shot('list-shops');
  await page.locator(lw + ' .w-tab').nth(0).click(); await api.frames(3);
  // resizing by the corner
  const g0 = await page.locator(lw + ' .win-grip').boundingBox(), w0 = await page.locator(lw).boundingBox();
  await page.mouse.move(g0.x + 9, g0.y + 9); await page.mouse.down(); await page.mouse.move(g0.x + 9 - 180, g0.y + 9 - 120, { steps: 4 }); await page.mouse.up(); await api.frames(3);
  const w1 = await page.locator(lw).boundingBox();
  check(Math.abs(w1.width - (w0.width - 180)) <= 2 && Math.abs(w1.height - (w0.height - 120)) <= 2, 'dragging the corner resizes the window: ' + Math.round(w1.width) + ' x ' + Math.round(w1.height));
  check((await js(`G.prefs.get('rideListSize')`)) === Math.round(w1.width) + 'x' + Math.round(w1.height), 'and the size is remembered');
  await js(`G.ui.closeWindow('ride.list'); G.rides.ui.openList(); 1`); await api.frames(4);
  const w2 = await page.locator(lw).boundingBox();
  check(Math.abs(w2.width - w1.width) <= 2 && Math.abs(w2.height - w1.height) <= 2, 'it opens at that size again');
  await js(`G.prefs.set('rideListSize', ''); G.ui.closeWindow('ride.list'); 1`);
  // sixty rides: only the rows in view exist, and a refresh costs next to nothing
  const big = await js(`(function () { var R = G.rides, made = [];
    for (var i = 0; i < 57; i++) { var r = R.create(i % 2 ? 'cups' : 'pendulum', { x: 2, y: 2, w: 3, h: 3, dir: 0, z: G.map.maxZ(2, 2), cost: 1000 }); R.bookSale(r, 100 * i, i); made.push(r); }
    var w = R.ui.openList(), t0 = performance.now();
    for (var k = 0; k < 100; k++) w.refresh();
    var ms = (performance.now() - t0) / 100, out = { rows: w.table.rows().length, dom: w.el.querySelectorAll('.wtb-row').length, ms: ms };
    w.table.sortBy('customers', -1); out.first = w.table.rows()[0].s.customers;
    made.forEach(function (r) { R.destroy(r); });
    return out; })()`);
  check(big.rows === 60 && big.dom < 40, 'sixty rides: ' + big.dom + ' rows in the page for ' + big.rows + ' in the table');
  check(big.ms < 4, 'a refresh of the whole list takes ' + big.ms.toFixed(2) + ' ms');
  check(big.first === 60, 'and it sorts');
  await api.frames(3);
  check((await page.locator(rowsSel).count()) === 3, 'the rows of rides that are gone go');

  // ------------------------------------------------ by the month, in every window
  const hourly = /per hour|\/ ?h\b|an hour|小时/;
  let texts = [(await page.locator(lw).innerText())];
  for (const tab of ['main', 'op', 'maint', 'guests', 'stats', 'income']) { await js(`G.rides.ui.open(${lp.carousel}, '${tab}'); 1`); await api.frames(2); texts.push(await page.locator('#win-ride_' + lp.carousel).innerText()); }
  for (const tab of ['main', 'sales']) { await js(`G.rides.ui.open(${lp.kiosk}, '${tab}'); 1`); await api.frames(2); texts.push(await page.locator('#win-ride_' + lp.kiosk).innerText()); }
  await js(`G.rides.ui.openNew('gentle'); 1`); await api.frames(3);
  await page.locator('#win-ride_new button canvas').first().hover(); await api.frames(3);
  texts.push(await page.locator('#win-ride_new').innerText());
  const bad = texts.filter((t) => hourly.test(t)).map((t) => (t.match(new RegExp('.{0,24}(' + hourly.source + ').{0,10}')) || [''])[0].replace(/\s+/g, ' '));
  check(bad.length === 0, 'no window of a ride or a stall speaks of hours' + (bad.length ? ': ' + bad.join(' | ') : ''));
  const monthly = texts.join('\n');
  check(monthly.indexOf(L('Income a month', '每月收入')) >= 0 && monthly.indexOf(L('Customers a month', '每月游客')) >= 0 && monthly.indexOf(L('Sold a month', '每月售出')) >= 0 && monthly.indexOf(L('a month at best', '每月最多接待')) >= 0 && monthly.indexOf(L(' a month', '每月 $')) >= 0, 'income, customers, sales, capacity and running costs are per month');
  check(monthly.indexOf(L('Too dear for', '嫌贵的游客')) >= 0, 'the income tab says how many guests find the ticket too dear');
  await js(`G.ui.closeAllWindows(); G.tools.cancel && G.tools.cancel(); 1`);

  // ------------------------------------------------ maintenance: waiting, calling, inspecting, refurbishing
  await js(`(function () { var R = G.rides; R.autoService = false; R.breakDown(R.get(${lp.carousel}), 'drive'); R.ui.open(${lp.carousel}, 'maint'); })(); 1`);
  await api.frames(4);
  const mw = '#win-ride_' + lp.carousel, mbtn = (t) => page.locator(mw + ' button.w-btn', { hasText: t });
  const mtext = async () => (await page.locator(mw + ' .win-body').innerText()).replace(/\s+/g, ' ');
  check((await mtext()).indexOf(L('the park employs no mechanic', '乐园没有雇用机械师')) >= 0, 'a broken ride says what it waits for: nobody is employed');
  check(await mbtn(L('Inspect now', '立即检查')).isDisabled(), 'no inspection of a broken ride');
  await mbtn(L('Call mechanic', '呼叫机械师')).click(); await api.frames(3);
  const said = (await page.locator('.cursor-note, .toast').allInnerTexts()).join(' ');
  check((await js(`!!G.rides.get(${lp.carousel}).broken.call`)) === false && said.indexOf(L('employs no mechanic', '没有雇用机械师')) >= 0, 'calling a mechanic who does not exist says so at the pointer: ' + said.trim());
  const mech = await js(`(function () { var S = G.staff, r = S.hire({ type: 'mechanic', x: 40, y: 38 }, { free: true }), m = S.get(r.id); S.setZone({ id: m.id, rect: [40, 36, 46, 40], on: true }); return { id: m.id, name: G.tv(S.nameOf(m)) }; })()`);
  await api.frames(3);
  check((await mtext()).indexOf(L('patrol zone reaches the exit', '巡逻区域覆盖出口')) >= 0, 'with a mechanic whose patrol area leaves the ride out, it says that');
  await mbtn(L('Call mechanic', '呼叫机械师')).click(); await api.frames(3);
  check((await js(`G.rides.get(${lp.carousel}).broken.call > 0 && G.rides.jobs()[0].urgent > 0`)) === true, 'Call mechanic makes the repair an urgent job');
  await js(`G.staff.setZone({ id: ${mech.id}, clear: true }); G.sim.step(30); 1`); await api.frames(3);
  const coming = await mtext();
  check(coming.indexOf(mech.name) >= 0 || coming.indexOf(L('Being repaired', '正在修理')) >= 0, 'once he has the job the ride names him: ' + mech.name);
  await shot('maintenance');
  await js(`(function () { var R = G.rides, r = R.get(${lp.carousel}); for (var i = 0; i < 2000 && r.broken; i++) G.sim.step(1); })(); 1`); await api.frames(3);
  check((await js(`!G.rides.get(${lp.carousel}).broken`)) === true, 'and he repairs it');
  const insp0 = await js(`G.rides.get(${lp.carousel}).inspected`);
  await js(`G.sim.step(3 * G.C.TICKS_PER_DAY); 1`); await api.frames(3);
  await mbtn(L('Inspect now', '立即检查')).click(); await api.frames(3);
  check((await js(`!!G.rides.get(${lp.carousel}).inspNow`)) === true && (await mbtn(L('Inspect now', '立即检查')).isDisabled()), 'Inspect now asks for an inspection, once');
  await js(`(function () { var R = G.rides, r = R.get(${lp.carousel}); for (var i = 0; i < 3000 && r.inspNow; i++) G.sim.step(1); })(); 1`); await api.frames(3);
  check((await js(`G.rides.get(${lp.carousel}).inspected`)) > insp0 + 3 * 75 - 1 && (await js(`!G.rides.get(${lp.carousel}).inspNow`)), 'and the mechanic comes and does it, long before the interval');
  // wear and refurbishment
  await js(`(function () { var R = G.rides, r = R.get(${lp.carousel}); r.built -= 30 * R.MONTH; r.inspected = G.state.clock.tick; G.sim.step(400); if (r.broken) R.fix(r); G.finance.setCash(5000000); })(); 1`); await api.frames(4);
  const worn = await mtext(), rcost = await js(`G.rides.refurbishCost(G.rides.get(${lp.carousel}))`), cash0 = await js(`G.finance.cash()`);
  check(L(/2\.[5-7] years/, /2\.[5-7] 年/).test(worn), 'the maintenance tab shows the age: two and a half years');
  check(worn.indexOf(L('Refurbish', '翻新')) >= 0 && worn.indexOf((rcost / 100).toFixed(2)) >= 0, 'and what a refurbishment costs: $' + (rcost / 100).toFixed(2));
  await mbtn(L('Refurbish', '翻新')).click(); await api.frames(3);
  check((await page.locator('.modal-box').count()) === 1, 'Refurbish asks first');
  await shot('refurbish');
  await page.keyboard.press('Enter'); await api.frames(4);
  const rf = JSON.parse(await js(`(function () { var r = G.rides.get(${lp.carousel}); return JSON.stringify({ rf: !!r.rf, status: r.status, paid: ${cash0} - G.finance.cash() }); })()`));
  check(rf.rf && rf.status === 'closed' && rf.paid === rcost, 'then closes the ride for the works and charges the price');
  check((await mtext()).indexOf(L('Being refurbished', '正在翻新')) >= 0 && (await mbtn(L('Refurbish', '翻新')).isDisabled()), 'the tab says so');
  await js(`G.sim.step(G.rides.REFURB_TICKS + 60); 1`); await api.frames(4);
  const done = JSON.parse(await js(`(function () { var R = G.rides, r = R.get(${lp.carousel}); return JSON.stringify({ rf: !!r.rf, status: r.status, wear: R.wear(r), rel: r.rel, type: R.typeOf(r).reliability }); })()`));
  check(!done.rf && done.status === 'open' && done.wear < 0.2 && done.rel >= done.type - 1, 'eight days later it is open again, without its wear');
  await js(`G.ui.closeAllWindows(); G.staff.fire({ id: ${mech.id} }); G.rides.autoService = true; 1`);

  // ------------------------------------------------ the Guests tab
  const crowd = await js(`(function () { var R = G.rides, GU = G.guests, ride = R.get(${lp.carousel}), ids = [];
    for (var k = 0; k < 12; k++) { var g = GU.spawnAt(18 + k, 38); if (g) ids.push(g.id); }
    ids.slice(0, 5).forEach(function (id) { GU.say(GU.get(id), 'great', ride.id); });
    ids.slice(5, 7).forEach(function (id) { GU.say(GU.get(id), 'dear', ride.id); });
    ids.slice(0, 3).forEach(function (id) { GU.get(id).fav = ride.id; });
    GU.say(GU.get(ids[8]), 'great', ${lp.ship});          // about another ride: not counted here
    G.debug.speed(0);
    R.ui.open(ride.id, 'guests').moveTo(10, 64);
    return ids; })()`);
  await api.frames(5);
  const gw = '#win-ride_' + lp.carousel, lists = page.locator(gw + ' .w-list');
  const thoughts = (await lists.nth(0).locator('.w-list-row:visible').allInnerTexts()).map((t) => t.trim());
  check(thoughts.length === 2 && /^5 × /.test(thoughts[0]) && /^2 × /.test(thoughts[1]), 'the Guests tab counts the thoughts about this ride: ' + thoughts.join(' | '));
  check(thoughts[0].indexOf(L('was great', '太棒了')) >= 0, 'the most common first, in the guests\' words');
  const fav = (await page.locator(gw + ' [data-group="favourite"]').innerText()).replace(/\s+/g, ' ');
  check(/3$/.test(fav.trim()), 'three guests call it their favourite: ' + fav);
  check((await page.locator(gw + ' [data-group]').count()) === 4, 'with the guests queueing, riding and on their way');
  await lists.nth(0).locator('.w-list-row:visible').first().click(); await api.frames(4);
  const who = await lists.nth(1).locator('.w-list-row:visible').count();
  check(who === 5, 'a click on a thought lists the five guests who think it');
  await shot('guests');
  await lists.nth(1).locator('.w-list-row:visible').first().click(); await api.frames(4);
  check((await page.locator('[id^="win-guest_"]').count()) === 1, 'and a click on one of them opens that guest');
  await page.locator(gw + ' [data-group="favourite"]').click(); await api.frames(4);
  check((await lists.nth(1).locator('.w-list-row:visible').count()) === 3, 'a click on a figure lists those guests instead');
  await js(`G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------ the design library
  await js(`localStorage.removeItem(G.track.library.KEY); G.track.library.reload(); 1`);
  await newGame();
  const mine = L('My Silver Arrow', '我的银箭'), saveLabel = L('Save design', '保存设计');
  const id = await js(`(function () { var r = G.track.placeDesign({ design: 'silverArrow', x: 24, y: 30, dir: 1 }); G.trains.testRun(G.rides.get(r.id), 9000); G.rides.setStatus({ id: r.id, status: 'closed' }); G.sim.step(300); return r.id; })()`);
  await js(`G.debug.cam(32, 34); G.rides.ui.open(${id}, 'track'); 1`);
  await api.frames(4);
  const win = '#win-ride_' + id;
  const input = page.locator(win + ' input.w-text');
  await input.click(); await input.fill(mine);
  await page.locator(win + ' button.w-btn.small', { hasText: saveLabel }).click();
  await api.frames(4);
  check((await js(`G.track.library.list().length`)) === 1, 'Save design puts the layout into the library');
  check((await js(`JSON.parse(localStorage.getItem(G.track.library.KEY)).list[0].name`)) === mine, 'under its name, in the browser storage');
  check((await js(`G.save.serialize().indexOf(${JSON.stringify(mine)})`)) < 0, 'and not in the save game');
  await shot('saved');
  await page.locator(win + ' button.w-btn.small', { hasText: saveLabel }).click();
  await api.frames(3);
  check((await page.locator('.modal-box').count()) === 1, 'a second save under the same name asks first');
  await shot('replace');
  await page.keyboard.press('Enter');
  await api.frames(3);
  check((await js(`G.track.library.list().length`)) === 1, 'and replaces');
  await js(`(function () { var r = G.track.placeDesign({ design: 'hayWagon', x: 24, y: 44, dir: 1 }); G.track.library.save(G.rides.get(r.id), 'Untested Wagon'); G.ui.closeAllWindows(); })(); 1`);
  // the picker
  await js(`G.rides.trackUi.startBuild(G.rides.type('steelCoaster')); 1`);
  await page.mouse.move(size.width * 0.62, size.height * 0.45);
  await api.frames(4);
  const pick = '#win-track_start';
  check((await page.locator(pick + ' [data-design]').count()) === 2, 'the picker lists the built-in layout and my design of this ride type');
  check((await page.locator(pick + ' canvas').count()) === 2, 'each with a thumbnail');
  const card = await page.locator(pick + ' [data-design="my1"]').innerText();
  check(card.indexOf(mine) >= 0 && /189/.test(card) && /62/.test(card) && /\$/.test(card), 'and its figures: ' + card.replace(/\s+/g, ' '));
  const box = await page.locator(pick).boundingBox();
  check(box.y >= 0 && box.y + box.height <= size.height && box.x + box.width <= size.width, 'the picker fits the page');
  await shot('picker');
  await page.locator(pick + ' [data-design="my1"]').click();
  await page.mouse.move(size.width * 0.62, size.height * 0.45);
  await api.frames(4);
  check((await js(`G.rides.trackUi.startState.design.id`)) === 'my1', 'a click selects my design');
  // export
  // (the card's buttons are found by what they do, not by their place: the card got a third one)
  const cardButton = async (tip) => {
    const i = await page.locator(pick + ' [data-design="my1"] button').evaluateAll((els, t) => els.findIndex((el) => el._tip === t), tip);
    check(i >= 0, 'the card of my design has a button for ' + tip);
    await page.locator(pick + ' [data-design="my1"] button').nth(i).click();
  };
  await cardButton('track.lib.export');
  await api.frames(4);
  const text = await page.locator('#win-track_io textarea').inputValue();
  check(text.indexOf('"format":"skyrail-track"') >= 0 && text.indexOf(mine) >= 0, 'Export shows the design as text');
  await shot('export');
  await page.locator('#win-track_io button.primary').click();
  await api.frames(3);
  await js(`G.ui.closeWindow('track.io'); 1`);
  // delete
  await cardButton('track.lib.delete');
  await api.frames(3);
  check((await page.locator('.modal-box').count()) === 1, 'Delete asks first');
  await page.locator('.modal-box button.primary').click();
  await api.frames(4);
  check((await js(`G.track.library.list('steelCoaster').length`)) === 0 && (await js(`G.rides.trackUi.startState.design`)) === null, 'deleted and no longer selected');
  check((await page.locator(pick + ' [data-design]').count()) === 1, 'the picker shows it gone');
  // import: a bad text, then the exported one
  await page.locator(pick + ' button.w-btn.small').click();
  await api.frames(3);
  await page.locator('#win-track_io textarea').fill('this is not a design');
  await page.locator('#win-track_io button.primary').click();
  await api.frames(3);
  check((await page.locator('#win-track_io').count()) === 1 && (await js(`G.track.library.list('steelCoaster').length`)) === 0, 'a text that is no design is refused, the window stays');
  await shot('import-refused');
  await page.locator('#win-track_io textarea').fill(text);
  await page.locator('#win-track_io button.primary').click();
  await api.frames(4);
  check((await page.locator('#win-track_io').count()) === 0 && (await js(`G.track.library.list('steelCoaster').length`)) === 1, 'the exported text is taken back');
  check((await page.locator(pick + ' [data-design]').count()) === 2, 'and listed again');
  // place it
  const my = await js(`G.track.library.list('steelCoaster')[0].id`);
  await page.locator(`${pick} [data-design="${my}"]`).click();
  await js(`G.debug.cam(38, 14); 1`); await api.frames(2);
  const spot = await js(`G.debug.screen(40.5, 12.5, G.map.surfaceZ(40.5, 12.5))`);
  await page.mouse.move(spot.x, spot.y); await api.frames(3);
  await page.keyboard.press('r'); await api.frames(3);
  await shot('place');
  const n0 = await js(`G.rides.list().length`), cash = await js(`G.finance.cash()`), price = await js(`G.track.designInfo(G.track.library.get('${my}')).cost`);
  await page.mouse.down(); await page.mouse.up(); await api.frames(5);
  check((await js(`G.rides.list().length`)) === n0 + 1, 'a click builds my design');
  check((await js(`G.finance.cash()`)) === cash - price, 'for the price the picker listed');
  const built = await js(`(function () { var l = G.rides.list(), r = l[l.length - 1]; return { closed: G.track.rt(r).closed, huts: !!(r.entrance && r.exit) }; })()`);
  check(built.closed && built.huts, 'a complete circuit with both huts');
  await api.frames(4);
  await shot('built');
  await js(`localStorage.removeItem(G.track.library.KEY); G.track.library.reload(); 1`);

  // ------------------------------------------------ a ride without a path at its exit: opened with a word, loud once it breaks down
  await newGame();
  const nx = await js(`(function () { var R = G.rides, r = R.build({ type: 'ship', x: 30, y: 30, dir: 2 }, { free: true }); R.placeHut({ id: r.id, role: 'entrance', x: 30, y: 32 }); R.placeHut({ id: r.id, role: 'exit', x: 34, y: 32 });
    G.paths.place({ x: 30, y: 33, style: 'tarmac' }, { free: true }); G.rides.autoService = false;
    G.staff.hire({ type: 'mechanic', x: 30, y: 33 }, { free: true }); G.debug.cam(32, 33); R.ui.open(r.id); return { id: r.id, name: G.tv(R.nameOf(R.get(r.id))), mechanics: G.staff.count('mechanic') }; })()`);
  await api.frames(4);
  check(nx.mechanics === 1, 'a park with a mechanic');
  const cutWin = '#win-ride_' + nx.id, noExit = await js(`G.t('ride.warn.noExitPath')`);
  await page.locator(cutWin + ' .w-tabs .w-tab').nth(2).click(); await api.frames(3);
  const warned = (await page.locator('.cursor-note, .toast').allInnerTexts()).join(' ');
  check((await js(`G.rides.get(${nx.id}).status`)) === 'open' && warned.indexOf(noExit) >= 0, 'the ride opens, and the pointer says its exit does not lead onto a path: ' + warned.trim());
  check((await page.locator(cutWin + ' .win-body').innerText()).indexOf(noExit) >= 0, 'and so does its window');
  await js(`G.rides.breakDown(G.rides.get(${nx.id}), 'drive'); G.sim.step(40); G.ui.invalidate(); G.ui.advisor.refresh(); 1`); await api.frames(4);
  const cchip = (await js(`G.ui.advisor.current()`)).filter((c) => c.id === 'broken')[0];
  check(cchip && cchip.tone === 'bad' && cchip.text === (await js(`G.t('adv.broken.noPath')`)) && cchip.tip.indexOf(nx.name) >= 0, 'at once a red chip says there is no path to the exit: ' + JSON.stringify(cchip));
  const chipBox = await js(`(function () { var e = document.querySelector('#advisor [data-adv="broken"]'), r = e.getBoundingClientRect(), sp = e.querySelector('span'); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && sp.scrollWidth <= sp.clientWidth + 1; })()`);
  check(chipBox, 'the chip is in the status bar, whole');
  const cutNews = await js(`(function () { var l = G.news.items(), n = l[l.length - 1]; return { key: n.key, text: G.news.text(n), place: !!G.news.locate(n) }; })()`);
  check(cutNews.key === 'ride.news.brokenNoPath' && cutNews.text.indexOf(nx.name) >= 0 && cutNews.place, 'the message says so and leads to the ride: ' + cutNews.text);
  const waitText = await js(`G.t('ride.wait.noExitPath')`);
  check((await page.locator(cutWin + ' .win-body').innerText()).replace(/\s+/g, ' ').indexOf(waitText) >= 0, 'the status line of the broken ride: ' + waitText);
  check((await js(`(function () { var w = document.querySelector('${cutWin}'), r = w.getBoundingClientRect(); return [].every.call(w.querySelectorAll('.win-body *'), function (e) { var q = e.getBoundingClientRect(); return !q.width || q.right <= r.right + 0.5; }); })()`)), 'nothing in the window reaches outside it');
  await shot('no-exit-path');
  await js(`G.ui.closeAllWindows(); 1`);
  await page.locator('#advisor [data-adv="broken"]').click(); await api.frames(4);
  check((await page.locator(cutWin).count()) === 1, 'a click on the chip opens the ride');
  // a path at the exit: the mechanic comes and the chip goes
  await js(`G.paths.place({ x: 34, y: 33, style: 'tarmac' }, { free: true }); G.paths.place({ x: 33, y: 33, style: 'tarmac' }, { free: true }); G.paths.place({ x: 32, y: 33, style: 'tarmac' }, { free: true }); G.paths.place({ x: 31, y: 33, style: 'tarmac' }, { free: true });
    (function () { var r = G.rides.get(${nx.id}); for (var i = 0; i < 3000 && r.broken; i++) G.sim.step(1); })(); G.ui.advisor.refresh(); 1`); await api.frames(3);
  check((await js(`!G.rides.get(${nx.id}).broken`)) === true && (await js(`G.ui.advisor.current().filter(function (c) { return c.id === 'broken'; }).length`)) === 0, 'with a path to the exit the mechanic repairs it and the chip goes');
  await js(`G.ui.closeAllWindows(); 1`);
  // ------------------------------------------------ P-RIDE-UI: previews, modes, breakdown lines
  // The New ride window: the type under the pointer has a preview that runs (flat ride) or shows a stretch
  // of its first design (tracked); a mode dropdown says what the mode makes of the ride; the maintenance tab
  // of a broken ride says what its breakdown does.
  await newGame();
  // (no tool left over from the checks above: while a ride is being placed the detail panel keeps its type)
  await js(`if (G.tools.active) G.tools.cancel(); G.ui.closeAllWindows(); G.rides.ui.openNew('thrill'); 1`);
  await api.frames(3);
  // (the card is pointed at by its event: a hover that scrolls the grid may land on its neighbour)
  await page.locator('#win-ride_new [data-type="topSpin"]').dispatchEvent('pointerenter');
  for (let i = 0; i < 20; i++) { await api.frames(2); if (await page.locator('#win-ride_new canvas.ride-preview[data-type="topSpin"]').count()) break; }
  const f0 = await js(`(function () { var c = document.querySelector('#win-ride_new canvas.ride-preview[data-type="topSpin"]'); return c ? c.frames || 0 : -1; })()`);
  await page.waitForTimeout(500);
  const f1 = await js(`(function () { var c = document.querySelector('#win-ride_new canvas.ride-preview[data-type="topSpin"]'); return c ? c.frames || 0 : -1; })()`);
  check(f0 >= 0 && f1 > f0, `the preview of the ride under the pointer runs (${f0} -> ${f1} frames)`);
  await shot('preview-flat');
  await js(`G.ui.closeAllWindows(); G.rides.ui.openNew('coaster'); 1`);
  await api.frames(3);
  await page.locator('#win-ride_new [data-type="invertedCoaster"]').dispatchEvent('pointerenter');
  for (let i = 0; i < 20; i++) { await api.frames(2); if (await page.locator('#win-ride_new canvas.ride-preview[data-type="invertedCoaster"]').count()) break; }
  const inked = await js(`(function () { var c = document.querySelector('#win-ride_new canvas.ride-preview[data-type="invertedCoaster"]'); if (!c) return 0;
    var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = 0; for (var i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n / (d.length / 4); })()`);
  check(inked > 0.2, 'a tracked type shows a stretch of its design (' + Math.round(inked * 100) + ' % of the preview drawn)');
  await shot('preview-tracked');
  await js(`G.ui.closeAllWindows(); 1`);
  const spin = await js(`(function () { var r = G.rides.build({ type: 'topSpin', x: 30, y: 30, dir: 2 }, { free: true }); G.rides.ui.open(r.id, 'op'); return r.id; })()`);
  await api.frames(4);
  const sw = '#win-ride_' + spin, rates = () => page.locator(sw + ' [data-mode-rates]').innerText();
  const r0 = await rates();
  const m0 = await js(`G.rides.get(${spin}).op.mode`);
  await page.locator(sw + ' select').last().selectOption({ index: 0 });
  await api.frames(2);
  check((await js(`G.rides.get(${spin}).op.mode`)) !== m0, 'another mode is chosen');
  await api.frames(4);
  const r1 = await rates();
  check(r0 !== r1 && r1.length > 0, `the mode line follows the mode: "${r0}" -> "${r1}"`);
  await js(`(function () { var r = G.rides.get(${spin}); G.rides.breakDown(r, 'control'); G.rides.ui.open(${spin}, 'maint'); })(); 1`);
  await api.frames(4);
  const bd = await page.locator(sw + ' [data-bd-now]').innerText();
  check(bd.indexOf(await js(`G.t('ride.bd.control')`)) >= 0 && bd.indexOf(await js(`G.t('ride.bdx.control')`)) >= 0, 'the maintenance tab says what the breakdown does: ' + bd);
  await shot('breakdown-now');
  await js(`G.ui.closeAllWindows(); 1`);
  check((await js(`G.errors.count`)) === 0, 'no errors reported');
};
