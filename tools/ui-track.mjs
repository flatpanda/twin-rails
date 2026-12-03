// Browser regression of how tracked rides are run and built (a --pw script
// for tools/shot.mjs; exits non-zero with --strict):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/ui-track.mjs
//   UIT_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-track.mjs
// Covers: the operation page of a coaster (circuits, lift speed with its
// unit, what they do to the ride); a launched shuttle built by hand with
// mouse and keys on an open-ended track, launched too weak, right and too
// strong; its built-in design and its sound; the live telemetry of a test
// lap in the Track tab (the chart grows on the axis of the whole lap) and a
// shuttle's run charted by time.
// Screenshots go to .tmp/shots/uit-<lang>-<width>-*.png (UIT_OUT=dir puts
// them elsewhere). Runs against the release build as well as a dev build.
export default async (page, api) => {
  const lang = process.env.UIT_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uit-${lang}-${size.width}`;
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-track: ' + msg); console.log('[ui-track] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIT_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const L = (en, zh) => (lang === 'zh' ? zh : en);
  const newGame = (extra) => js(`G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 64 });
    G.debug.unlockAll(); G.debug.speed(0); G.debug.lang('${lang}'); G.weather.setFixed('fair'); G.debug.zoom(1); G.debug.rot(0); G.finance.setCash(9000000); G.rides.autoService = true;
    G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel(); G.render.setOption('underground', false); ${extra || ''} 1`);
  const STUB = `G.rides.setGuestHandler({ onBoard: function () { return true; }, onExit: function () {} });`;
  const tipText = () => js(`(function () { var t = document.getElementById('tooltip'); return t && t.style.display === 'block' ? t.textContent : ''; })()`);
  // nothing inside a window is cut off: no element with text is wider than its box, and the window is on the page
  const clipped = (sel) => js(`(function () { var w = document.querySelector('${sel}'), out = []; if (!w) return ['no window ${sel}'];
    var r = w.getBoundingClientRect(); if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push('window off the page');
    Array.prototype.forEach.call(w.querySelectorAll('button, label, span, div'), function (e) {
      if (!e.offsetParent || !e.textContent.trim()) return;
      var own = Array.prototype.some.call(e.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); });
      if (!own) return;
      var cs = getComputedStyle(e);
      if (e.scrollWidth > e.clientWidth + 1 && cs.overflow !== 'visible' && cs.display !== 'inline') out.push(e.textContent.trim().slice(0, 30) + ' (' + e.scrollWidth + ' > ' + e.clientWidth + ')');
      var b = e.getBoundingClientRect(); if (b.right > r.right + 1 || b.left < r.left - 1) out.push(e.textContent.trim().slice(0, 30) + ' leaves the window');
    });
    return out; })()`);
  check((await js(`(function () { window.__own = G.rides.guestHandler(); return !!G.rides.trackUi; })()`)) === true, 'page ready');

  // ------------------------------------------------ circuits and lift speed
  await newGame(STUB);
  const co = await js(`(function () { var r = G.track.placeDesign({ design: 'silverArrow', x: 24, y: 30, dir: 1 }, { free: true }), ride = G.rides.get(r.id);
    G.trains.testRun(ride, 9000); G.rides.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(300);
    G.debug.cam(34, 34); G.rides.ui.open(ride.id, 'op').moveTo(10, 64);
    var t = G.rides.typeOf(ride); return { id: ride.id, time: ride.tk.meas.time, cycle: G.rides.kindOf(ride).cycleTicks(ride, t), e: ride.ratings.excitement, lift: ride.op.lift, laps: ride.op.laps, lim: t.lift, maxLaps: t.maxLaps, perHour: G.rides.capacityPerHour(ride) }; })()`);
  await api.frames(4);
  const win = '#win-ride_' + co.id, row = (k) => page.locator(`${win} [data-op="${k}"]`);
  check((await row('laps').count()) === 1 && (await row('lift').count()) === 1 && (await row('launch').count()) === 0, 'the operation page of a coaster has circuits and lift speed, no launch');
  const liftText = (await row('lift').locator('.w-spin-val').innerText()).trim();
  check(liftText === L(`${(co.lift / 10).toFixed(1)} m/s`, `${(co.lift / 10).toFixed(1)} 米/秒`), 'the lift speed is shown in metres a second: ' + liftText);
  await row('laps').hover(); await page.waitForTimeout(700);
  check((await tipText()).indexOf(L('before its riders get off', '才让乘客下车')) >= 0, 'pointing at circuits says what they do: ' + await tipText());
  await row('lift').hover(); await page.waitForTimeout(700);
  check((await tipText()).indexOf(L('chain', '链条')) >= 0, 'and at the lift speed: ' + await tipText());
  await shot('operation');
  check((await clipped(win)).length === 0, 'nothing on the page is cut off: ' + (await clipped(win)).join('; '));
  // two circuits: a ride about twice as long (the measured lap stays one lap), fewer guests an hour, a little more excitement
  await row('laps').locator('.w-spin-btn').nth(1).click(); await api.frames(2);
  const two = await js(`(function () { var ride = G.rides.get(${co.id}); var r = G.trains.testRun(ride, 12000); G.rides.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(300);
    return { laps: ride.op.laps, ok: r.ok, time: ride.tk.meas.time, cycle: G.rides.kindOf(ride).cycleTicks(ride, G.rides.typeOf(ride)), e: ride.ratings.excitement, perHour: G.rides.capacityPerHour(ride) }; })()`);
  check(two.laps === 2 && two.ok && two.cycle > co.cycle * 1.5 && two.perHour < co.perHour && two.e > co.e,
    `two circuits: a ride of ${two.cycle} ticks for ${co.cycle}, ${two.perHour} guests an hour for ${co.perHour}, excitement ${two.e} for ${co.e}`);
  await row('laps').locator('.w-spin-btn').nth(0).click(); await api.frames(2);
  // the fastest lift: a shorter lap
  for (let i = 0; i < 40 && !(await row('lift').locator('.w-spin-btn').nth(1).isDisabled()); i++) await row('lift').locator('.w-spin-btn').nth(1).click();
  await api.frames(2);
  const fast = await js(`(function () { var ride = G.rides.get(${co.id}); var r = G.trains.testRun(ride, 12000); G.rides.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(300);
    return { laps: ride.op.laps, lift: ride.op.lift, ok: r.ok, time: ride.tk.meas.time, e: ride.ratings.excitement }; })()`);
  check(fast.laps === 1 && fast.lift === co.lim[1] * 10 && fast.ok && fast.time < co.time - 1 && fast.e < co.e,
    `the lift at ${fast.lift / 10} m/s, the type's limit: ${fast.time} s for ${co.time} s, excitement ${fast.e} for ${co.e}`);
  check(await row('lift').locator('.w-spin-btn').nth(1).isDisabled(), 'and the spinner stops there');
  await js(`G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------ a shuttle built by hand
  await newGame(STUB);
  await js(`G.debug.cam(36, 30, 8); G.rides.trackUi.startBuild(G.rides.type('launchShuttle')); G.rides.trackUi.chooseDesign(null); 1`);
  await api.frames(4);
  const at = await js(`G.debug.screen(30.5, 30.5, G.map.maxZ(30, 30))`);
  await page.mouse.move(at.x, at.y); await api.frames(2);
  await page.mouse.click(at.x, at.y); await api.frames(4);
  const bw = '#win-track_build';
  check((await page.locator(bw).count()) === 1, 'a click starts the station and opens the construction window');
  const hint = await page.locator(bw).innerText();
  check(hint.indexOf(L('needs no circuit', '不需要闭合')) >= 0, 'which says that this ride needs no circuit');
  await page.keyboard.press('Enter'); await api.frames(2);
  await page.locator(bw + ' button.w-tab', { hasText: new RegExp('^\\s*' + L('None', '无') + '\\s*$') }).last().click(); await api.frames(2);
  // two level pieces, into the slope, into the steep slope (long transitions are on), three steep pieces
  for (const k of ['Enter', 'Enter', 'u', 'Enter', 'u', 'Enter', 'Enter', 'Enter', 'Enter']) { await page.keyboard.press(k); await api.frames(2); }
  const built = await js(`(function () { var ride = G.rides.list()[0], rt = G.track.rt(ride); window.__sh = ride.id;
    return { id: ride.id, ps: G.track.format(ride.tk.ps), closed: ride.tk.closed, open: G.rides.canOpen(ride), top: rt.Z[rt.n - 1] - rt.Z[0] }; })()`);
  check(built.ps === 'stn*2 s00*2 L0u LuU sUU*3' && !built.closed, 'keys build the track: ' + built.ps);
  // (all that is missing are the huts: a test run needs none)
  check(built.open !== null && !/^track\./.test(built.open), `an open-ended track that rises ${(built.top * 0.8).toFixed(1)} m is accepted as it is: only ${built.open} is left to do`);
  await shot('shuttle-built');
  check((await clipped(bw)).length === 0, 'nothing in the construction window is cut off: ' + (await clipped(bw)).join('; '));
  await js(`G.ui.closeWindow('track.build'); if (G.tools.active) G.tools.cancel(); G.rides.ui.open(${built.id}, 'op').moveTo(10, 64); 1`);
  await api.frames(4);
  const sw = '#win-ride_' + built.id, srow = (k) => page.locator(`${sw} [data-op="${k}"]`);
  check((await srow('launch').count()) === 1 && (await srow('lift').count()) === 0, 'its operation page has the launch speed and no lift');
  const lt = (await srow('launch').locator('.w-spin-val').innerText()).trim();
  check(lt === L('60 km/h', '60 公里/小时'), 'in kilometres an hour: ' + lt);
  await srow('launch').hover(); await page.waitForTimeout(700);
  check((await tipText()).indexOf(L('leaves the end of the track', '冲出轨道尽头')) >= 0, 'with a warning: ' + await tipText());
  await shot('shuttle-operation');
  check((await clipped(sw)).length === 0, 'nothing on the page is cut off: ' + (await clipped(sw)).join('; '));
  const run = (kmh) => js(`(function () { var R = G.rides, ride = R.get(${built.id}), n0 = G.news.items().length;
    if (ride.status !== 'closed') { R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(60); }
    var far = 0, rt = G.track.rt(ride), home = rt.holds[0].s, set = R.setOption({ id: ride.id, key: 'launch', value: ${kmh} });
    var st = R.setStatus({ id: ride.id, status: 'testing' }), m0 = ride.tk.meas;
    for (var i = 0; i < 3000 && ride.status === 'testing' && ride.tk.meas === m0; i++) { G.sim.step(1); if (ride.tk.trains[0]) far = Math.max(far, ride.tk.trains[0].s - home); }
    var tr = ride.tk.trains[0];
    return { set: set.ok, st: st.ok ? null : st.err, status: ride.status, fail: ride.tk.fail || null, far: Math.round(far), meas: ride.tk.meas && ride.tk.meas !== m0 ? { trip: ride.tk.meas.trip, vmax: Math.round(ride.tk.meas.vmax * 3.6) } : null,
      home: tr ? Math.abs(tr.s - home) < 0.01 && tr.v === 0 : false, fee: G.trains.rebuildCost(ride), wreck: !!ride.tk.wreck, news: G.news.items().slice(n0).map(function (n) { return n.key; }) }; })()`);
  // too weak: a short ride that rolls back and stops in the station
  for (let i = 0; i < 12 && !(await srow('launch').locator('.w-spin-btn').nth(0).isDisabled()); i++) await srow('launch').locator('.w-spin-btn').nth(0).click();
  await api.frames(2);
  check((await srow('launch').locator('.w-spin-val').innerText()).trim() === L('30 km/h', '30 公里/小时') && (await srow('launch').locator('.w-spin-btn').nth(0).isDisabled()), 'the spinner goes down to 30 km/h in steps of five');
  const weak = await run(30);
  check(weak.status === 'testing' && weak.meas && weak.meas.vmax === 30 && weak.far < 30 && weak.fee === 0, `launched at 30 km/h the train gets ${weak.far} m up the track and rolls back`);
  await js(`G.sim.step(30); 1`);
  const right = await run(60);
  check(right.status === 'testing' && right.meas && right.meas.vmax === 60 && right.far > weak.far + 8 && right.fee === 0, `at 60 km/h it gets ${right.far} m and comes back`);
  // the train in mid-run: drawn, followed and heard
  const mid = await js(`(function () { var R = G.rides, ride = R.get(${built.id}), rt = G.track.rt(ride), o = {};
    for (var i = 0; i < 900; i++) { G.sim.step(1); var tr = ride.tk.trains[0]; if (tr.st === 'run' && tr.s - rt.holds[0].s > 14 && tr.v > 4) break; }
    var tr = ride.tk.trains[0]; G.trains.pose(rt, tr.s - 4, o); G.debug.zoom(2); G.debug.cam(o.x, o.y, o.z); G.render.main.draw();
    return { ents: G.render.main.eN, cars: ride.op.cars, v: tr.v, s: tr.s - rt.holds[0].s }; })()`);
  check(mid.ents >= mid.cars && mid.cars >= 3, `on its way up at ${Math.round(mid.v * 3.6)} km/h the train is drawn (${mid.ents} entities)`);
  await api.frames(2);
  await shot('shuttle-run');
  await page.mouse.click(at.x, at.y + 200); await page.keyboard.press('Escape');      // a gesture lets the sound start
  await js(`G.debug.speed(1); 1`); await page.waitForTimeout(400);
  const heard = await js(`(function () { var ride = G.rides.get(${built.id}), rt = G.track.rt(ride), o = {}, n = 0, on = !!(G.sound && G.sound.stats().started);
    return new Promise(function (resolve) { var k = 0, id = setInterval(function () {
      var tr = ride.tk.trains[0]; if (tr) { G.trains.pose(rt, Math.max(0.1, tr.s - 4), o); G.render.main.centerOn(o.x, o.y, o.z); }
      var sc = G.sound.scene(); if (sc && sc.rumble.length && tr && Math.abs(tr.v) > 3) n++;
      if (++k >= 60) { clearInterval(id); G.debug.speed(0); resolve({ on: on, n: n }); } }, 100); }); })()`);
  check(heard.n > 0, `the train of the shuttle is heard on its open track (${heard.n} passes with its rumble)`);
  await js(`G.debug.zoom(1); G.debug.cam(36, 30, 8); G.sim.step(600); 1`);
  // too strong: off the end of the track, which is a crash with its fee
  const strong = await run(90);
  check(strong.status === 'closed' && strong.fail === 'crash' && strong.wreck && strong.fee > 0 && strong.news.some((k) => /^track\.news\.off/.test(k)), `at 90 km/h it leaves the end of the track: ${strong.news.join(' ')}, rebuild ${strong.fee / 100}`);
  await js(`G.sim.step(40); G.rides.ui.open(${built.id}, 'main'); 1`); await api.frames(4);
  check((await page.locator(sw + ' [data-rebuild] button').innerText()).indexOf(await js(`G.fmt.money(${strong.fee})`)) >= 0, 'and the ride window asks for the rebuild');
  await shot('shuttle-crash');
  await page.locator(sw + ' [data-rebuild] button').click(); await api.frames(3);
  const again = await run(60);
  check(again.status === 'testing' && again.meas && again.fee === 0, 'rebuilt, it runs again at 60 km/h');
  await js(`G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------ the shuttle's design
  await newGame(STUB);
  await js(`G.debug.cam(34, 32, 8); G.rides.trackUi.startBuild(G.rides.type('launchShuttle')); 1`);
  await api.frames(6);
  const name = L('There and Back', '有去有回');
  const picker = await js(`(function () { var w = Array.prototype.filter.call(document.querySelectorAll('[id^="win-"]'), function (e) { return e.textContent.indexOf('${name}') >= 0; })[0]; return w ? { id: w.id, text: w.innerText.replace(/\\s+/g, ' ') } : null; })()`);
  check(picker && picker.text.indexOf(L('Build it yourself', '自己设计')) >= 0, 'the picker of the shuttle lists its design beside building it yourself: ' + (picker ? picker.text.slice(0, 200) : 'no window'));
  await shot('shuttle-picker');
  const ds = await js(`(function () { var r = G.track.placeDesign({ design: 'thereAndBack', x: 26, y: 32, dir: 1 }, { free: true }); if (!r.ok) return { err: r.err };
    if (G.tools.active) G.tools.cancel(); G.ui.closeAllWindows();
    var ride = G.rides.get(r.id), t = G.trains.testRun(ride, 6000), m = ride.tk.meas;
    return { ok: t.ok, inv: m && m.inv, trip: m && m.trip, len: m && m.len, e: ride.ratings.excitement, open: G.rides.setStatus({ id: ride.id, status: 'open' }).ok, huts: !!(ride.entrance && ride.exit) }; })()`);
  check(ds.ok && ds.inv === 2 && ds.trip > ds.len * 1.5 && ds.huts && ds.open, `the design places with its huts, runs out and back through its loop (${ds.trip} m on ${ds.len} m of track, excitement ${ds.e}) and opens`);
  await js(`G.debug.zoom(1); G.debug.cam(34, 32, 12); 1`); await api.frames(3);
  await shot('shuttle-design');

  // ------------------------------------------------ hut spots inside a circuit
  await newGame(STUB);
  const hut = await js(`(function () { var T = G.track, R = G.rides, s = T.start({ type: 'miniRailway', x: 28, y: 28, dir: 1 }, { free: true }), ride = R.get(s.id);
    T.parse('stn*3 s00*5 tr3 tr3 s00*8 tr3 tr3').slice(1).forEach(function (q) { T.add({ id: ride.id, piece: q.p }, { free: true }); });
    var sp = T.hutSpots(ride), ins = sp.filter(function (p) { return p.inside; })[0], out = sp[0];
    G.debug.zoom(2); G.debug.cam(31, 30, ride.z); R.ui.placeHuts(ride.id, 'entrance');
    return { id: ride.id, closed: ride.tk.closed, first: !sp[0].inside, n: sp.length, ins: G.debug.screen(ins.x + 0.5, ins.y + 0.5, ins.z), out: G.debug.screen(out.x + 0.5, out.y + 0.5, out.z) }; })()`);
  check(hut.closed && hut.first && hut.n === 6, 'the first hut spot of an oval on the ground is one a path can reach');
  await api.frames(3);
  await page.mouse.move(hut.out.x, hut.out.y); await api.frames(3);
  const tipOut = await js(`G.tools.tip ? G.tools.tip.kind : ''`);
  await page.mouse.move(hut.ins.x, hut.ins.y); await api.frames(3);
  const tipIn = await js(`G.tools.tip ? G.tools.tip.kind + ': ' + G.tools.tip.text : ''`);
  check(tipOut === 'info' && tipIn.indexOf('error') === 0 && tipIn.indexOf(L('shuts this spot in', '围在里面')) > 0, 'pointing at a spot inside the oval says that no path reaches it: ' + tipIn);
  await shot('hut-inside');
  await page.mouse.click(hut.out.x, hut.out.y); await api.frames(3);
  check((await js(`(function () { var r = G.rides.get(${hut.id}); return !!r.entrance; })()`)) === true, 'a click on the outside spot places the entrance');
  await js(`if (G.tools.active) G.tools.cancel(); G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------ rename in the design library
  await js(`localStorage.removeItem(G.track.library.KEY); G.track.library.reload(); 1`);
  await newGame(STUB);
  const names = [L('First Draft', '初稿'), L('Second Draft', '第二稿'), L('Morning Express', '晨光快车')];
  await js(`(function () { var T = G.track, a = T.placeDesign({ design: 'pebbleRun', x: 10, y: 10, dir: 1 }, { free: true }), b = T.placeDesign({ design: 'pebbleRun', x: 10, y: 34, dir: 1 }, { free: true });
    T.library.save(G.rides.get(a.id), ${JSON.stringify(names[0])}); T.library.save(G.rides.get(b.id), ${JSON.stringify(names[1])});
    G.debug.cam(40, 30); G.rides.trackUi.startBuild(G.rides.type('pocketCoaster')); })(); 1`);
  await api.frames(6);
  const mine = await js(`G.track.library.list('pocketCoaster').map(function (d) { return d.id; })`);
  check(mine.length === 2, 'two designs of my own in the picker');
  const card = (id) => page.locator(`[data-design="${id}"]`);
  await card(mine[0]).locator('button').nth(0).hover(); await page.waitForTimeout(700);
  check((await tipText()) === L('Rename design', '重命名设计'), 'a card of my own has a rename button: ' + await tipText());
  await card(mine[0]).locator('button').nth(0).click(); await api.frames(4);
  const rn = '#win-track_io', field = page.locator(rn + ' input.w-text');
  check((await field.inputValue()) === names[0], 'it opens a window with the old name in the field');
  await field.fill(names[1]); await page.keyboard.press('Enter'); await api.frames(3);
  const taken = await page.locator(rn).innerText();
  check(taken.indexOf(names[1]) >= 0 && (await js(`G.track.library.get('${mine[0]}').name`)) === names[0], 'a name that another design has is refused, with the reason: ' + taken.split('\n').filter((l) => l.indexOf(names[1]) >= 0).join(' '));
  await field.fill('   '); await page.keyboard.press('Enter'); await api.frames(3);
  check((await page.locator(rn).innerText()).indexOf(L('needs a name', '需要一个名字')) >= 0, 'and so is an empty one');
  await shot('rename');
  check((await clipped(rn)).length === 0, 'nothing in the rename window is cut off: ' + (await clipped(rn)).join('; '));
  await field.fill(names[2]); await page.keyboard.press('Enter'); await api.frames(4);
  check((await page.locator(rn).count()) === 0 && (await card(mine[0]).innerText()).indexOf(names[2]) >= 0, 'a new name renames: the window closes and the card shows ' + names[2]);
  check((await js(`JSON.parse(localStorage.getItem(G.track.library.KEY)).list[0].name`)) === names[2], 'and the library in the browser storage has it');
  check((await js(`G.rides.trackUi.startState.design`)) === null, 'the rename button does not select the design');
  await js(`if (G.tools.active) G.tools.cancel(); G.ui.closeAllWindows(); localStorage.removeItem(G.track.library.KEY); G.track.library.reload(); 1`);

  // ------------------------------------------------ the photo point
  await newGame(STUB);
  const offer = await js(`(function () { var T = G.track, R = G.rides, out = {};
    ['steelCoaster', 'logFlume', 'miniRailway'].forEach(function (id, i) {
      var r = T.start({ type: id, x: 12, y: 10 + i * 6, dir: 1 }, { free: true }); R.trackUi.openBuild(r.id);
      out[id] = Array.prototype.map.call(document.querySelectorAll('#win-track_build button.w-tab'), function (b) { return b.textContent.trim(); });
      G.ui.closeWindow('track.build'); if (G.tools.active) G.tools.cancel(); R.demolish({ id: r.id }, { free: true });
    });
    return out; })()`);
  const photo = L('Photo point', '拍照点');
  check(offer.steelCoaster.indexOf(photo) >= 0 && offer.logFlume.indexOf(photo) >= 0 && offer.miniRailway.indexOf(photo) < 0, 'coasters and the flume offer the photo point, the railway does not');
  const cam = await js(`(function () { var T = G.track, R = G.rides;
    var r = T.placeDesign({ design: { type: 'steelCoaster', pieces: 'stn*3 s0u+ suU+ sUU+*2 sUu+ su0+ tl3 tl3 s0d sdD sDd sd0 L0u su0 s0d sdD LDd Ld0 pho tl3 tl3 brk*5' }, x: 26, y: 36, dir: 1 }, { free: true });
    if (!r.ok) return { err: r.err };
    var ride = R.get(r.id), rt = T.rt(ride), o = {}, hit = [];
    G.events.on('ridePhoto', function (rd, info) { if (rd === ride) hit.push(info.guests.length); });
    G.trains.testRun(ride, 9000); R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(300);
    R.placeHut({ id: ride.id, role: 'entrance', x: T.hutSpots(ride)[0].x, y: T.hutSpots(ride)[0].y }); R.placeHut({ id: ride.id, role: 'exit', x: T.hutSpots(ride)[1].x, y: T.hutSpots(ride)[1].y });
    R.setStatus({ id: ride.id, status: 'open' });
    for (var k = 0; k < 20; k++) { ride.queue.push(500 + k); ride.queueT.push(G.state.clock.tick); }
    G.trains.pose(rt, rt.photos[0].s, o); G.debug.zoom(2); G.debug.cam(o.x, o.y, o.z);
    hit.length = 0;
    for (var i = 0; i < 6000 && !hit.length; i++) G.sim.step(1);
    // the flash: white discs drawn in this frame, and none once it has died down
    function discs() { var proto = Object.getPrototypeOf(G.render.main.ctx), f = proto.fill, n = 0; proto.fill = function () { if (this.fillStyle === '#ffffff') n++; return f.apply(this, arguments); };
      try { G.render.main.draw(); } finally { proto.fill = f; } return n; }
    return { photo: ride.photo, riders: hit[0], status: ride.status, lit: discs(), id: ride.id }; })()`);
  check(cam.photo === 1 && cam.status === 'open' && cam.riders > 0, `a train with ${cam.riders} riders passes the camera of an open coaster and is photographed`);
  check(cam.lit >= 1, 'the flash goes off');
  await shot('photo-flash');
  await page.waitForTimeout(450);
  const dark = await js(`(function () { var proto = Object.getPrototypeOf(G.render.main.ctx), f = proto.fill, n = 0; proto.fill = function () { if (this.fillStyle === '#ffffff') n++; return f.apply(this, arguments); };
    try { G.render.main.draw(); } finally { proto.fill = f; } return n; })()`);
  check(dark === 0, 'and has died down half a second later');
  await js(`G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------ steep turn, sloped brakes, banked slope, half loop from the window
  await newGame(STUB);
  await js(`(function () { var T = G.track, r = T.start({ type: 'loopCoaster', x: 30, y: 30, dir: 1, z: G.map.maxZ(30, 30) + 34 }, { free: true });
    ['stn', 's00', 's0d', 'sdD'].forEach(function (p) { T.add({ id: r.id, piece: p }, { free: true }); }); window.__pc = r.id; G.debug.cam(36, 30, 20); G.rides.trackUi.openBuild(r.id); })(); 1`);
  await api.frames(5);
  const bwin = '#win-track_build';
  const pend = () => js(`(function () { var s = G.rides.trackUi.state, r = G.rides.get(window.__pc); return { id: s.pv && s.pv.id, ok: !!(s.pv && s.pv.result.ok), err: s.pv && !s.pv.result.ok ? G.tErr(s.pv.result) : '', dir: s.sel.dir, ps: G.track.format(r.tk.ps) }; })()`);
  const tab = (text) => page.locator(bwin + ' button.w-tab', { hasText: new RegExp('^\\s*' + text + '\\s*$') });
  const infoBox = async () => (await page.locator(bwin).innerText());
  // on steep track a turn is the steep turn
  for (let i = 0; i < 6 && (await pend()).dir !== 'l2'; i++) { await page.keyboard.press('j'); await api.frames(2); }
  let pv = await pend();
  check(pv.dir === 'l2' && pv.id === 'ql2d' && pv.ok, 'on steep track the left turn of radius 2 is the steep turn: ' + pv.id);
  await shot('steep-turn');
  await page.keyboard.press('Enter'); await api.frames(3);
  for (let i = 0; i < 6 && (await pend()).dir !== 's'; i++) { await page.keyboard.press('l'); await api.frames(2); }
  // banking on steep track: dimmed, with the reason
  const bankBtn = tab(L('Left', '向左')).first();
  await bankBtn.hover(); await page.waitForTimeout(700);
  check((await tipText()).indexOf(L('gentle slopes only', '缓坡可以倾斜')) >= 0, 'banking on steep track is refused with its reason: ' + await tipText());
  // level out to the gentle slope (a long transition: they are on), then: brakes follow the slope
  await page.keyboard.press('u'); await api.frames(2);
  await page.keyboard.press('Enter'); await api.frames(3);
  await tab(L('Brakes', '刹车')).click(); await api.frames(3);
  pv = await pend();
  check(pv.id === 'bkd' && pv.ok, 'on a descent the brakes are the brakes for that slope: ' + pv.id);
  check((await infoBox()).indexOf(L('Brakes, down', '刹车，下坡')) >= 0, 'named "' + L('Brakes, down', '刹车，下坡') + '"');
  await page.keyboard.press('Enter'); await api.frames(3);
  await tab(L('None', '无')).last().click(); await api.frames(2);
  // a banked slope: bank to the right while the track falls gently
  await tab(L('Right', '向右')).first().click(); await api.frames(3);
  pv = await pend();
  check(pv.id === 'Bd0r' && pv.ok, 'banking on a gentle descent is a banked slope: ' + pv.id);
  await page.keyboard.press('Enter'); await api.frames(3);
  // level out with the bank kept, a banked turn
  await page.keyboard.press('u'); await api.frames(2);
  pv = await pend();
  check(pv.id === 'Srd0' && pv.ok, 'levelling out keeps the bank: ' + pv.id);
  await page.keyboard.press('Enter'); await api.frames(3);
  check((await pend()).ps === 'stn*2 s00 s0d sdD ql2d LDd bkd Bd0r Srd0', 'built: ' + (await pend()).ps);
  await shot('new-pieces');
  await js(`G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel(); 1`);
  // the half loop
  await newGame(STUB);
  await js(`(function () { var T = G.track, r = T.start({ type: 'loopCoaster', x: 30, y: 30, dir: 1 }, { free: true });
    ['stn', 's00', 's00'].forEach(function (p) { T.add({ id: r.id, piece: p }, { free: true }); }); window.__pc = r.id; G.debug.cam(36, 30, 8); G.rides.trackUi.openBuild(r.id); })(); 1`);
  await api.frames(5);
  const half = tab(L('Half loop up', '上行半回环'));
  check((await half.count()) === 1 && (await tab(L('Half loop down', '下行半回环')).count()) === 1, 'the looping coaster offers the half loop up and down');
  await half.hover(); await page.waitForTimeout(700);
  check((await tipText()).indexOf(L('heading back the way it came', '掉头往回走')) >= 0, 'with a word on what it does: ' + await tipText());
  await half.click(); await api.frames(3);
  await page.keyboard.press('Enter'); await api.frames(3);
  await page.keyboard.press('Enter'); await api.frames(3);
  const hl = await js(`(function () { var r = G.rides.get(window.__pc), rt = G.track.rt(r); return { ps: G.track.format(r.tk.ps), dz: rt.end.z - rt.P[0].z, back: rt.end.d === ((rt.P[0].d + 2) & 3), x: rt.end.x - rt.P[3].x, y: rt.end.y - rt.P[3].y }; })()`);
  check(hl.ps === 'stn*2 s00*2 hlu s00' && hl.dz === 14 && hl.back, 'built, and the next piece goes on 14 zu higher, heading back: ' + hl.ps);
  await shot('half-loop');
  await js(`G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel(); 1`);
  // the layout that shows them, in all four rotations with its trains out
  await newGame(STUB);
  const wc = await js(`(function () { var T = G.track, R = G.rides, r = T.placeDesign({ design: 'weathercock', x: 34, y: 34, dir: 1 }, { free: true }); if (!r.ok) return { err: r.err };
    var ride = R.get(r.id), t = G.trains.testRun(ride, 9000); R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(600);
    R.setOption({ id: ride.id, key: 'trains', value: 2 }); R.setStatus({ id: ride.id, status: 'open' });
    for (var i = 0; i < 40; i++) { ride.queue.push(7000 + i); ride.queueT.push(G.state.clock.tick); }
    G.sim.step(900);
    var out = { ok: t.ok, e: ride.ratings.excitement, i: ride.ratings.intensity, n: ride.ratings.nausea, photo: ride.photo, ents: [] };
    G.debug.zoom(1);
    for (var rot = 0; rot < 4; rot++) { G.debug.rot(rot); G.debug.cam(ride.x - 2, ride.y - 6, ride.z + 10); G.render.main.draw(); out.ents.push(G.render.main.eN); }
    G.debug.rot(0); G.debug.cam(ride.x - 2, ride.y - 6, ride.z + 10); return out; })()`);
  check(wc.ok && wc.photo === 1 && wc.e > 6.5 && wc.i < 8, `Weathercock runs: excitement ${wc.e}, intensity ${wc.i}, nausea ${wc.n}`);
  check(wc.ents.every((n) => n >= 5), 'its trains are drawn in every rotation: ' + wc.ents.join(' '));
  await api.frames(3);
  await shot('weathercock');
  await js(`G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------ the construction window: every label, both sizes, both languages
  // (the type with the most options: slopes, banking, every special piece)
  for (const sz of [[1280, 720], [1400, 900]]) {
    for (const lg of ['en', 'zh']) {
      await page.setViewportSize({ width: sz[0], height: sz[1] });
      await newGame(STUB);
      await js(`(function () { G.debug.lang('${lg}'); var T = G.track, r = T.start({ type: 'loopCoaster', x: 30, y: 30, dir: 1, z: G.map.maxZ(30, 30) + 4 }, { free: true });
        ['stn', 's00', 's0u'].forEach(function (p) { T.add({ id: r.id, piece: p }, { free: true }); }); G.debug.cam(32, 30, 8); G.rides.trackUi.openBuild(r.id); })(); 1`);
      await api.frames(5);
      const cw = await js(`(function () { var w = document.querySelector('#win-track_build'), r = w.getBoundingClientRect(), b = w.querySelector('.win-body') || w;
        var tabs = Array.prototype.map.call(w.querySelectorAll('button.w-tab'), function (t) { return { text: t.textContent.trim(), cut: t.scrollWidth > t.clientWidth + 1, h: t.offsetHeight }; });
        return { top: r.top, bottom: r.bottom, right: r.right, scroll: b.scrollHeight - b.clientHeight, tabs: tabs }; })()`);
      const bad = (await clipped('#win-track_build')).concat(cw.tabs.filter((t) => t.cut).map((t) => t.text + ' (tab)'));
      const tall = Math.max(...cw.tabs.map((t) => t.h)), low = Math.min(...cw.tabs.filter((t) => t.text).map((t) => t.h));
      check(bad.length === 0 && tall === low, `${sz[0]}x${sz[1]} ${lg}: no label of the construction window is cut off or wrapped (${cw.tabs.filter((t) => t.text).length} named options)` + (bad.length ? ': ' + bad.join('; ') : ''));
      check(cw.top >= 0 && cw.bottom <= sz[1] && cw.right <= sz[0] && cw.scroll <= 0, `${sz[0]}x${sz[1]} ${lg}: the window fits the page without scrolling (${Math.round(cw.bottom - cw.top)} px high, top ${Math.round(cw.top)}, scroll ${cw.scroll})`);
      await api.shot(`${process.env.UIT_OUT || '.tmp/shots'}/uit-build-${lg}-${sz[0]}.png`);
      await js(`G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel(); 1`);
    }
  }
  await page.setViewportSize(size);
  await js(`G.debug.lang('${lang}'); 1`);

  // ------------------------------------------------ live telemetry (P-RIDE-UI item 1)
  // A test lap's chart grows on the axis of the whole lap while the lap is measured, under a live line; the
  // finished lap is charted afterwards; the ratings are bars. Window shots: <tag>-telemetry-1/-2/-done.
  const winShot = async (sel, name) => {
    await api.frames(3);
    const dir = process.env.UIT_OUT || '.tmp/shots', f = (dir.startsWith('/') ? dir : api.root + '/' + dir) + `/${tag}-${name}.png`;
    await page.locator(sel).screenshot({ path: f });
    console.log('[shot] wrote ' + f);
  };
  // (the window's figures follow at the next refresh of the interface: a few frames)
  const chartOf = async (sel, want) => {
    let c = null;
    for (let i = 0; i < 40; i++) {
      c = await js(`(function () { var cv = document.querySelector('${sel} canvas[data-telemetry]'); return cv && cv.chartInfo ? cv.chartInfo() : null; })()`);
      if (c && c.n > 0 && (!want || want(c))) break;
      await api.frames(2);
    }
    return c;
  };
  await newGame(STUB);
  const tc = await js(`(function () { var T = G.track, R = G.rides, r = T.placeDesign({ design: 'silverArrow', x: 24, y: 30, dir: 1 }, { free: true }), ride = R.get(r.id);
    R.setStatus({ id: ride.id, status: 'testing' }); G.debug.cam(30, 34); G.rides.ui.open(ride.id, 'track').moveTo(20, 70); return { id: ride.id }; })()`);
  const tw = '#win-ride_' + tc.id;
  const lapTo = (share) => js(`(function () { var ride = G.rides.get(${tc.id}), L = G.track.rt(ride).L;
    for (var i = 0; i < 30000; i++) { var m = ride.tk.m; if (m && m.f && m.d >= ${share} * L) return { pts: m.f.length / 4, d: Math.round(m.d), L: Math.round(L) }; G.sim.step(1); }
    return null; })()`);
  const t1 = await lapTo(0.3);
  check(!!t1, 'a test lap is being measured: ' + JSON.stringify(t1));
  await api.frames(4);
  const k1 = await chartOf(tw);
  check(k1 && k1.n > t1.pts * 2, `the chart's axis is the whole lap (${k1 && k1.n} points) while ${t1.pts} are recorded`);
  const live = await page.locator(tw + ' .track-live').innerText();
  check(live.indexOf(L('Measuring the lap', '正在测量本圈')) >= 0, 'the live line says the lap is being measured: ' + live);
  await winShot(tw, 'telemetry-1');
  const t2 = await lapTo(0.75);
  await api.frames(4);
  const k2 = await chartOf(tw, (c) => c.n === k1.n);
  check(t2.pts > t1.pts && k2.n === k1.n, `the chart grows on the same axis: ${t1.pts} -> ${t2.pts} points of ${k2.n}`);
  await winShot(tw, 'telemetry-2');
  const fin = await js(`(function () { var ride = G.rides.get(${tc.id}); for (var i = 0; i < 30000 && !ride.tk.meas; i++) G.sim.step(1); G.rides.setStatus({ id: ride.id, status: 'closed' }); return ride.tk.meas && ride.tk.meas.f ? ride.tk.meas.f.length / 4 : 0; })()`);
  await api.frames(4);
  const k3 = await chartOf(tw, (c) => c.n === fin);
  check(fin > 0 && k3.n === fin, 'the finished lap is charted: ' + fin + ' points');
  check(!(await page.locator(tw + ' .track-live').isVisible()), 'the live line is gone');
  check((await page.locator(tw + ' .w-bar').count()) >= 3, 'the ratings are shown as bars');
  const tbad = await clipped(tw);
  check(tbad.length === 0, 'nothing in the Track tab is cut off' + (tbad.length ? ': ' + tbad.join('; ') : ''));
  await winShot(tw, 'telemetry-done');
  // a shuttle's run is charted by time
  await newGame(STUB);
  const ts = await js(`(function () { var T = G.track, R = G.rides, ds = T.designs('launchShuttle')[0], r = T.placeDesign({ design: ds.id, x: 24, y: 30, dir: 1 }, { free: true }), ride = R.get(r.id);
    R.setStatus({ id: ride.id, status: 'testing' }); G.rides.ui.open(ride.id, 'track').moveTo(20, 70);
    for (var i = 0; i < 20000; i++) { if (ride.tk.m && ride.tk.m.f && ride.tk.m.f.length > 600) break; G.sim.step(1); } return ride.id; })()`);
  await api.frames(4);
  const ks = await chartOf('#win-ride_' + ts);
  check(ks && ks.n > 0, 'a shuttle run is charted live by time: ' + JSON.stringify(ks));
  await winShot('#win-ride_' + ts, 'telemetry-shuttle');
  await js(`G.ui.closeAllWindows(); 1`);
  // the swing of a swinging coaster's cars on the overview page, and the operating tab of a booster coaster:
  // its speed spinner, every spinner the same width
  await newGame(STUB);
  const swi = await js(`(function () { var T = G.track, R = G.rides, r = T.placeDesign({ design: 'sycamoreSpin', x: 24, y: 30, dir: 1 }, { free: true }), ride = R.get(r.id);
    R.setStatus({ id: ride.id, status: 'testing' });
    for (var i = 0; i < 9000; i++) { G.sim.step(1); if (ride.tk.trains.some(function (t) { return Math.abs(t.sw || 0) > 0.2; })) break; }
    G.rides.ui.open(ride.id).moveTo(20, 70); return ride.id; })()`);
  let swt = '';
  for (let i = 0; i < 20 && !swt; i++) { await api.frames(2); swt = await page.locator('#win-ride_' + swi + ' .track-swing').innerText().catch(() => ''); }
  check(/[1-9]\d*°/.test(swt.split('(')[0].split('（')[0]), 'the overview page shows how far the cars swing: ' + swt);
  await winShot('#win-ride_' + swi, 'swing');
  await newGame(STUB);
  const bo = await js(`(function () { var T = G.track, lay = { type: 'loopCoaster', pieces: 'stn*3 bst*4 s00 tr3 tr3 s00*8 tr3 tr3', entrance: [0, -1], exit: [1, -1] };
    var r = T.placeDesign({ design: lay, x: 16, y: 34, dir: 1 }, { free: true }); G.rides.ui.open(r.id, 'op').moveTo(20, 70); return r.id; })()`);
  await api.frames(4);
  const bow = '#win-ride_' + bo;
  check((await page.locator(bow + ' [data-op="boosterSpeed"]').count()) === 1, 'a coaster with boosters has the booster speed on its operating tab');
  const widths = await js(`Array.prototype.map.call(document.querySelectorAll('${bow} .w-spin'), function (e) { return Math.round(e.getBoundingClientRect().width); })`);
  check(widths.length >= 4 && widths.every((v) => v === widths[0]), 'its spinners line up: ' + widths.join(', ') + ' px');
  await winShot(bow, 'booster-op');
  await js(`G.ui.closeAllWindows(); 1`);
  // the standings of a go-kart race under way, in the Races tab (src/47-kartsboard.ui.js)
  await newGame(STUB);
  const ka = await js(`(function () { var r = G.track.placeDesign({ design: 'hairpinCircuit', x: 30, y: 36, dir: 1 }, { free: true }), ride = G.rides.get(r.id);
    G.rides.setOption({ id: ride.id, key: 'mode', value: 'race' }); G.trains.testRun(ride, 9000); G.rides.setStatus({ id: ride.id, status: 'open' });
    for (var i = 0; i < 30000; i++) {
      while (ride.queue.length < 12) { ride.queue.push(window.__uitK = (window.__uitK || 900000) + 1); ride.queueT.push(G.state.clock.tick); }
      G.sim.step(1);
      if (ride.tk.kr && ride.tk.kr.cur && G.state.clock.tick - ride.tk.kr.cur.t0 > 600) break;
    }
    G.rides.ui.open(ride.id, 'race').moveTo(20, 70); return { id: ride.id, on: !!(ride.tk.kr && ride.tk.kr.cur), karts: ride.tk.trains.length }; })()`);
  check(ka.on, 'a kart race is under way: ' + JSON.stringify(ka));
  let rows = 0;
  for (let i = 0; i < 20 && !rows; i++) { await api.frames(2); rows = await page.locator('#win-ride_' + ka.id + ' .race-board [data-kart]').count(); }
  const board = rows ? await page.locator('#win-ride_' + ka.id + ' .race-board').innerText() : '';
  check(rows >= 2 && /^1\./m.test(board.split('\n')[1] || ''), `the Races tab lists the karts by place (${rows} rows): ` + board.replace(/\n/g, ' | '));
  await winShot('#win-ride_' + ka.id, 'kart-standings');
  await js(`G.ui.closeAllWindows(); 1`);

  await js(`G.rides.setGuestHandler(window.__own); G.ui.closeAllWindows(); 1`);
  console.log('[ui-track] all checks passed (' + tag + ')');
};
