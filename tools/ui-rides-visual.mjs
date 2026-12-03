// Browser regression of what tracked rides show (a --pw script for
// tools/shot.mjs; exits non-zero with --strict):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/ui-rides-visual.mjs
//   UIV_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-rides-visual.mjs
// Covers: station canopies are drawn after the trains, by half columns, in
// every rotation, and no canopy can overlap the riders; every car shape
// draws, each rider once; a crash leaves a wreck that is drawn and cleared;
// track below the surface: portal, cars hidden in the tunnel and shown by
// the underground view; the flume soaks its riders and they say so; the
// construction window fits the page, says why an option cannot be built,
// and goes below ground with the keyboard. Screenshots go to
// .tmp/shots/uiv-<lang>-<width>-*.png (UIV_OUT=dir puts them elsewhere).
// Runs against the release build as well as a dev build.
export default async (page, api) => {
  const lang = process.env.UIV_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uiv-${lang}-${size.width}`;
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-rides-visual: ' + msg); console.log('[ui-rides-visual] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIV_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const L = (en, zh) => (lang === 'zh' ? zh : en);
  const newGame = (extra, mapSize) => js(`G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: ${mapSize || 64} });
    G.debug.unlockAll(); G.debug.speed(0); G.debug.lang('${lang}'); G.weather.setFixed('fair'); G.debug.zoom(2); G.debug.rot(0); G.finance.setCash(9000000); G.rides.autoService = true;
    G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel(); G.render.setOption('underground', false); ${extra || ''} 1`);
  const STUB = `G.rides.setGuestHandler({ onBoard: function () { return true; }, onExit: function () {} });`;
  // entities pushed and footprint strips drawn in one frame of the main view
  const frame = () => js(`(function () { var v = G.render.main, df = v.drawFootprint, n = 0; v.drawFootprint = function () { n++; return df.apply(this, arguments); };
    v.draw(); v.drawFootprint = df; return { strips: n, ents: v.eN }; })()`);
  // the colour of the main view at a world point
  const pixel = (x, y, z) => js(`(function () { var v = G.render.main; v.draw(); var p = G.debug.screen(${x}, ${y}, ${z}), c = v.canvas.getBoundingClientRect(), d = v.dpr || 1;
    var px = v.ctx.getImageData(Math.round((p.x - c.left) * d), Math.round((p.y - c.top) * d), 1, 1).data; return [px[0], px[1], px[2]]; })()`);
  check((await js(`(function () { window.__own = G.rides.guestHandler(); return !!G.rides.trackUi; })()`)) === true, 'page ready');

  // ------------------------------------------------ stations
  await newGame();
  const st = await js(`(function () { var T = G.track, R = G.rides, r = T.placeDesign({ design: 'hayWagon', x: 26, y: 30, dir: 1 }, { free: true }), ride = R.get(r.id); window.__st = ride.id;
    G.debug.cam(ride.x + ride.w / 2, ride.y + 0.5, ride.z + 2);
    return { id: ride.id, x: ride.x, y: ride.y, z: ride.z, w: ride.w, style: R.typeOf(ride).station }; })()`);
  check(st.style === 'timber', 'the timber coaster has its own station look');
  for (let rot = 0; rot < 4; rot++) {
    await js(`G.debug.rot(${rot}); G.debug.cam(${st.x + st.w / 2}, ${st.y + 0.5}, ${st.z + 2}); 1`);
    await api.frames(2);
    const f = await frame();
    // every station tile draws its own half and the neighbour's: 2 strips, the far end 1
    check(f.strips === st.w * 2 - 1, `rotation ${rot}: the canopy is drawn in ${f.strips} half columns over ${st.w} tiles`);
    const roof = await pixel(st.x + st.w / 2, st.y + 0.5, st.z + 4);
    await js(`G.render.setOption('hide.ride', true); 1`);
    const bare = await pixel(st.x + st.w / 2, st.y + 0.5, st.z + 4);
    await js(`G.render.setOption('hide.ride', false); 1`);
    check(Math.abs(roof[0] - bare[0]) + Math.abs(roof[1] - bare[1]) + Math.abs(roof[2] - bare[2]) > 60, `rotation ${rot}: a roof stands over the platform`);
  }
  await js(`G.debug.rot(0); 1`);
  await shot('station');
  const styles = await js(`(function () { var S = G.rides.trackUi.stations, out = []; for (var k in S) { var s = S[k]; out.push([k, +(s.he - (s.valance || 0) - (s.check || 0) - 0.8 * s.L).toFixed(2)]); } return out; })()`);
  check(styles.length >= 8 && styles.every((s) => s[1] >= 1.3), 'no canopy can overlap the riders on screen: ' + styles.map((s) => s.join(' ')).join(', '));
  check(await js(`G.rides.types().filter(function (d) { return d.kind === 'tracked'; }).every(function (d) { return !!G.rides.trackUi.stations[d.station]; })`), 'every tracked type names a station look that exists');

  // ------------------------------------------------ cars
  // Every built-in design (tools/ui-coasters.mjs covers the wave 2B layouts), packed onto flat maps of 96 (the largest): each design at the first
  // anchor where it fits, a new map when the next one fits nowhere on this one.
  const ids = await js(`G.track.designs().filter(function (ds) { return !G.trackTypesMore || G.trackTypesMore.designs.indexOf(ds) < 0; }).map(function (ds) { return ds.id; })`);
  const shapes = await js(`(function () { var R = G.rides, S = R.trackUi.shapes, miss = []; R.types().forEach(function (d) { if (d.kind === 'tracked' && !S[d.car.shape]) miss.push(d.id); }); return miss; })()`);
  check(shapes.length === 0, 'every car shape of a ride type exists');
  let pocketSeen = false;
  for (let b = 0, left = ids.slice(); left.length; b++) {
    await newGame(STUB, 96);
    const batch = await js(`(function () { var T = G.track, R = G.rides, placed = [];
      ${JSON.stringify(left)}.every(function (id) {
        for (var y = 2; y < 94; y += 3) for (var x = 2; x < 94; x += 3) {
          var ride = R.get(T.placeDesign({ design: id, x: x, y: y, dir: 1 }, { free: true }).id);
          if (!ride) continue;
          G.trains.testRun(ride, 9000); R.setStatus({ id: ride.id, status: 'open' });
          for (var i = 0; i < 40; i++) { ride.queue.push(ride.id * 1000 + i); ride.queueT.push(G.state.clock.tick); }
          placed.push(id);
          return true;
        }
        return false;
      });
      G.sim.step(700);
      return placed; })()`);
    check(batch.length > 0, `every built-in design placed (map ${b + 1}: ${batch.join(' ')})` + (batch.length ? '' : ': ' + left[0] + ' fits on no empty map'));
    left = left.slice(batch.length);
    for (const zoom of [2, 1, 0.5]) {
      const seen = await js(`(function () { var R = G.rides, n = 0, o = {}; G.debug.zoom(${zoom});
        R.list().forEach(function (ride) { var tr = ride.tk.trains[0]; G.trains.pose(G.track.rt(ride), tr.s, o); G.debug.cam(o.x, o.y, o.z); G.render.main.draw(); n += G.render.main.eN; });
        return n; })()`);
      check(seen >= batch.length, `map ${b + 1}, zoom ${zoom}: trains of all ${batch.length} rides drawn (${seen} entities)`);
    }
    // every rider of the two-seat coaster is drawn once (seats that the car does not have stay empty)
    if (await js(`G.rides.list().some(function (r) { return r.type === 'pocketCoaster'; })`)) {
      pocketSeen = true;
      const once = await js(`(function () { var R = G.rides, ride = R.list().filter(function (r) { return r.type === 'pocketCoaster'; })[0], o = {}, tr;
        for (var i = 0; i < 4000; i++) { tr = ride.tk.trains.filter(function (t) { return t.st === 'run' && t.n.length >= 4; })[0]; if (tr) break; if (ride.queue.length < 20) { ride.queue.push(90000 + i); ride.queueT.push(G.state.clock.tick); } G.sim.step(1); }
        if (!tr) return null;
        G.debug.zoom(2); G.trains.pose(G.track.rt(ride), tr.s - 4, o); G.debug.cam(o.x, o.y, o.z);
        var seen = {}, f = R.gfx.shirt; R.gfx.shirt = function (id) { seen[id] = (seen[id] || 0) + 1; return f(id); };
        G.render.main.draw(); R.gfx.shirt = f;
        return tr.n.map(function (id) { return seen[id] || 0; }); })()`);
      check(once && once.length >= 4 && once.every((n) => n === 1), 'each rider of the pocket coaster is drawn once: ' + JSON.stringify(once));
    }
    await shot(b ? 'cars-' + (b + 1) : 'cars');
  }
  check(pocketSeen, 'a built-in design runs the pocket coaster');

  // ------------------------------------------------ a crash
  await newGame(STUB);
  const crash = await js(`(function () { var T = G.track, R = G.rides, r = T.placeDesign({ design: 'oldTimber', x: 20, y: 30, dir: 1 }, { free: true }), ride = R.get(r.id), rt = T.rt(ride);
    G.trains.testRun(ride, 9000); R.setStatus({ id: ride.id, status: 'closed' }); G.sim.step(300);
    R.setOption({ id: ride.id, key: 'trains', value: 2 }); R.setStatus({ id: ride.id, status: 'open' });
    var next = 1, broke = false, hit = false; G.events.on('rideCrash', function () { hit = true; });
    for (var i = 0; i < 14000 && !hit; i++) {
      if (ride.status === 'open' && ride.queue.length < 20) { ride.queue.push(next++); ride.queueT.push(G.state.clock.tick); }
      G.sim.step(1);
      var tr = ride.tk.trains, a = tr.find(function (x) { return x.st === 'run' && x.s > rt.holds[1].s + 30 && x.s < rt.holds[2].s0; }), b = tr.find(function (x) { return x.st === 'load'; });
      if (!broke && a && b && a.n.length && i > 2000) { broke = true; R.breakDown(ride, 'brakes'); }
    }
    window.__cr = ride.id; var wk = ride.tk.wreck;
    if (wk) G.debug.cam(wk.x, wk.y, wk.z + 1);
    return { hit: hit, cars: wk ? wk.cars.length : 0, want: 2 * ride.op.cars }; })()`);
  check(crash.hit && crash.cars === crash.want, `the brakes fail and two trains collide: ${crash.cars} cars come off`);
  await js(`G.sim.step(12); 1`);
  await api.frames(2);
  let f = await frame();
  check(f.ents >= crash.cars, `the tumbling cars are drawn (${f.ents} entities)`);
  await shot('crash-air');
  await js(`G.sim.step(70); 1`);
  await api.frames(2);
  f = await frame();
  check(f.ents >= crash.cars * 2, `at rest every car smokes (${f.ents} entities)`);
  await shot('crash-rest');
  const news = await js(`(function () { var ride = G.rides.get(window.__cr), it = G.news.items().filter(function (n) { return n.focus && n.focus.id === ride.id && /^track\\.news\\.crash/.test(n.key); }).pop();
    return { text: it ? G.tv(G.news.text(it)) : '', status: ride.status }; })()`);
  check(news.text.length > 10 && news.text.indexOf('track.news') < 0 && news.status === 'closed', 'the crash is in the news and the ride is closed: ' + news.text);
  // A crashed ride stays wrecked until it is rebuilt (critic gap 18): the wreck no longer clears by itself
  // after TR.WRECK ticks, and the brake failure that caused it is over: no mechanic is sent for.
  const lies = await js(`(function () { var ride = G.rides.get(window.__cr), n0 = G.news.items().length; G.sim.step(4 * G.trains.WRECK);
    return { wreck: !!ride.tk.wreck, trains: ride.tk.trains.length, open: G.rides.canOpen(ride), broken: !!ride.broken, news: G.news.items().slice(n0).map(function (n) { return n.key; }),
      fee: G.trains.rebuildCost(ride), cost: ride.cost, reb: G.trains.REBUILD }; })()`);
  check(lies.wreck && lies.trains === 0 && !lies.broken && lies.open === 'track.err.rebuild' && lies.news.indexOf('ride.news.fixed') < 0, 'the wreck still lies there long after it has settled, and the ride waits to be rebuilt: ' + lies.open);
  check(lies.fee === Math.max(5000, Math.round(lies.cost * lies.reb / 100) * 100), `the rebuild costs ${lies.fee / 100}, a tenth of ${lies.cost / 100}`);
  await js(`(function () { var ride = G.rides.get(window.__cr), wk = ride.tk.wreck; G.debug.cam(wk.x, wk.y, wk.z + 1); G.rides.ui.open(ride.id); })(); 1`);
  await api.frames(4);
  const rb = await js(`(function () { var row = document.querySelector('[data-rebuild]'); if (!row) return null; var b = row.querySelector('button');
    return { shown: row.style.display !== 'none' && row.offsetHeight > 0, text: row.textContent, btn: b ? b.textContent : '', fee: G.fmt.money(G.trains.rebuildCost(G.rides.get(window.__cr))) }; })()`);
  check(rb && rb.shown && rb.btn.indexOf(rb.fee) >= 0 && rb.text.indexOf(L('Wrecked', '损毁')) >= 0, 'the ride window says it was wrecked and offers the rebuild: ' + (rb ? rb.text : 'no row'));
  await shot('crash-window');
  const cash0 = await js(`G.finance.cash()`);
  await page.locator('[data-rebuild] button').click();
  await api.frames(3);
  const back = await js(`(function () { var ride = G.rides.get(window.__cr), row = document.querySelector('[data-rebuild]');
    var a = { cash: G.finance.cash(), wreck: !!ride.tk.wreck, trains: ride.tk.trains.length, fee: G.trains.rebuildCost(ride), open: G.rides.canOpen(ride), row: row ? row.style.display : 'gone' };
    G.rides.setStatus({ id: ride.id, status: 'open' }); a.status = ride.status; return a; })()`);
  check(cash0 - back.cash === lies.fee && !back.wreck && back.trains === 2 && back.fee === 0 && back.open === null && back.row === 'none',
    `paid ${(cash0 - back.cash) / 100}: the wreck is cleared, the trains are back, the offer is gone`);
  check(back.status === 'open', 'and the ride opens again');
  await js(`G.ui.closeAllWindows(); 1`);

  // ------------------------------------------------ the corkscrew
  // Its frames: two columns where the track runs along the side of the helix and a gallows over the top.
  // (They were once not drawn at all: a second function of the same name had replaced the one that draws a column.)
  await newGame(STUB);
  for (const hand of ['scl', 'scr']) {
    const posts = await js(`(function () { var T = G.track, R = G.rides, r = T.start({ type: 'loopCoaster', x: 30, y: ${hand === 'scl' ? 24 : 40}, dir: 1 }, { free: true });
      ['stn', 's00', '${hand}', 's00'].forEach(function (p) { var a = T.add({ id: r.id, piece: p }, { free: true }); if (!a.ok) throw new Error(p + ' ' + a.err); });
      var rt = T.rt(R.get(r.id)), pc = rt.P[3], o = {}, out = []; G.trains.pose(rt, pc.s0 + pc.def.len / 2, o);
      for (var rot = 0; rot < 4; rot++) {
        G.debug.rot(rot); G.debug.cam(o.x, o.y, o.z - 2);
        var proto = Object.getPrototypeOf(G.render.main.ctx), fr = proto.fillRect, n = 0;
        proto.fillRect = function (x, y, w, h) { if ((w === 3.6 || w === 3.2) && h > 20) n++; return fr.apply(this, arguments); };
        try { G.render.main.draw(); } finally { proto.fillRect = fr; }
        out.push(n);
      }
      G.debug.rot(0); G.debug.cam(o.x, o.y, o.z - 2); return out; })()`);
    check(posts.every((n) => n === 3), `${hand}: two columns and a gallows stand at the corkscrew in every rotation (${posts.join(' ')})`);
    await api.frames(2);
    await shot('corkscrew-' + hand);
  }

  // ------------------------------------------------ track above track
  // No column can stand under rails that run over other track: a bent stands astride the track below, on
  // every other tile. (Once such track had no supports at all: over a half loop, in a helix.)
  await newGame(STUB);
  const bents = await js(`(function () { var T = G.track, R = G.rides, out = { n: [], warm: [], lone: [] }, z = G.map.maxZ(30, 30) + 6;
      var r = T.start({ type: 'loopCoaster', x: 30, y: 30, z: z, dir: 1, piece: 's00' }, { free: true }), rot;
      ['s00', 's00', 's00', 'hlu', 's00', 's00', 's00', 's00'].forEach(function (p) { var a = T.add({ id: r.id, piece: p }, { free: true }); if (!a.ok) throw new Error(p + ' ' + a.err); });
      var q = T.start({ type: 'loopCoaster', x: 52, y: 56, z: z, dir: 1, piece: 's00' }, { free: true });
      ['s00', 's00'].forEach(function (p) { var a = T.add({ id: q.id, piece: p }, { free: true }); if (!a.ok) throw new Error(p + ' ' + a.err); });
      function count(x, y, zz) { G.debug.cam(x, y, zz); var c = R.trackUi.count, n0 = c.bent; G.render.main.draw(); return c.bent - n0; }
      for (var rot = 0; rot < 4; rot++) { G.debug.rot(rot); out.n.push(count(33, 30.5, z + 8)); out.warm.push(count(33, 30.5, z + 8)); out.lone.push(count(53, 56.5, z)); }
      // (the classic skin draws supports from sprites: every draw of one counts its posts again)
      var skin = G.skins.id(); out.cl = []; G.skins.set('classic', { keep: true });
      for (rot = 0; rot < 4; rot++) { G.debug.rot(rot); out.cl.push(count(33, 30.5, z + 8) + '/' + count(33, 30.5, z + 8)); }
      G.skins.set(skin, { keep: true });
      G.debug.rot(0); G.debug.cam(33, 30.5, z + 8); return out; })()`);
  check(bents.n.every((n, i) => n >= 6 && n === bents.n[0] && bents.warm[i] === n) && bents.lone.every((n) => n === 0) &&
    bents.cl.every((c) => c === bents.cl[0] && +c.split('/')[0] >= 6 && c.split('/')[0] === c.split('/')[1]),
    `track over a half loop stands on bents astride the track below in every rotation, cold and warm (${bents.n.join(' ')} / ${bents.warm.join(' ')} posts; classic cold/warm ${bents.cl.join(' ')}; none under track with nothing below: ${bents.lone.join(' ')})`);
  await api.frames(2);
  await shot('bents');

  // ------------------------------------------------ the raft ride
  // A wide channel whose water moves, rapids, a waterfall the rafts go through, round rafts for six, and a
  // reach that lies on a lake as a lane between buoys.
  await newGame(STUB);
  const raft = await js(`(function () { var T = G.track, R = G.rides, M = G.map, at = { design: 'heronWater', x: 26, y: 30, dir: 1 };
      var pr = T.placeDesign(at, { test: true, free: true }), Z0 = M.maxZ(26, 30), keep = {}, lake = {}, k, c;
      pr.parts.forEach(function (q) { if (q.i < 22) keep[q.x + ',' + q.y] = 1; });
      pr.huts.forEach(function (q) { keep[q.x + ',' + q.y] = 1; });
      pr.parts.forEach(function (q) { if (q.i >= 22) for (var dx = -3; dx <= 3; dx++) for (var dy = -3; dy <= 3; dy++) { var key = (q.x + dx) + ',' + (q.y + dy); if (!keep[key]) lake[key] = [q.x + dx, q.y + dy]; } });
      for (k in lake) { c = lake[k]; M.setShape(c[0], c[1], Z0 - 3, 0, { force: true, ignoreOwnership: true }); }
      for (k in lake) { c = lake[k]; M.setWater(c[0], c[1], Z0 - 1, { force: true }); }
      var r = T.placeDesign(at, { free: true }), ride = R.get(r.id), rt = T.rt(ride), sh = R.trackUi.shapes.raft, cnt = R.trackUi.count;
      window.__raft = ride.id;
      // a level piece at the top that no raft stands on while the ride is closed: points on five lines across
      // its water (the foam of the classic channel is sparser than flat's, so one line can miss all of it)
      var pp = rt.P[10], pts = [], o = {};
      for (var s = pp.s0 + 0.25; s < pp.s1; s += 0.5) { G.trains.pose(rt, s, o); [-0.8, -0.4, 0, 0.4, 0.8].forEach(function (m) { pts.push([o.x + rt.RX[o.i] * m / 4, o.y + rt.RY[o.i] * m / 4, o.z + 0.1]); }); }
      var fall = rt.P.filter(function (q) { return q.def.special === 'fall'; })[0], turn = rt.P[rt.P.length - 1];
      G.debug.zoom(2); G.debug.rot(0); G.debug.cam(turn.x, turn.y, Z0);
      var o0 = cnt.open; G.render.main.draw(); var open = cnt.open - o0;
      G.debug.cam(fall.x + 0.5, fall.y + 0.5, fall.z + 1);
      var f0 = cnt.fall; G.render.main.draw();
      return { ok: r.ok, err: r.err, seats: sh.seats, spin: sh.spin, pts: pts, open: open, falls: cnt.fall - f0, piece: pp.def.id, fall: [fall.x + 0.5, fall.y + 0.5, fall.z], top: [pp.x + 0.5, pp.y + 0.5, pp.z],
        names: [G.t('ride.type.raftRide'), G.t('track.sp.rap'), G.t('track.sp.wfl'), G.t('track.design.heronWater')] }; })()`);
  check(raft.ok && raft.seats === 6 && raft.spin === 1, 'the raft ride stands on a lake shore; its raft is round, turns, and seats six: ' + raft.err);
  check(raft.names.every((n) => n && !/^(ride|track)\./.test(n)) && (lang !== 'zh' || raft.names.every((n) => /[\u4e00-\u9fff]/.test(n))), 'named in this language: ' + raft.names.join(', '));
  check(raft.open >= 6, `${raft.open} tiles of its course are drawn as a lane on the lake`);
  check(raft.falls === 1, 'the curtain of the waterfall is drawn once a frame, after the rafts');
  await shot('raft-fall');
  // the water moves: the same points of an empty piece of channel, five ticks apart
  await js(`G.debug.cam(${raft.top[0]}, ${raft.top[1]}, ${raft.top[2]}); 1`);
  const water = async () => { const out = []; for (const p of raft.pts) out.push(await pixel(p[0], p[1], p[2])); return out; };
  const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);      // (the light of the day moves a little too)
  await api.frames(2);
  const w0 = await water();
  await js(`G.sim.step(5); 1`);
  await api.frames(2);            // (the renderer takes the sim time once a frame)
  const w1 = await water();
  await js(`G.sim.step(15); 1`);
  await api.frames(2);            // (the renderer takes the sim time once a frame)
  const w2 = await water();
  check(raft.piece === 's00' && w0.some((c, i) => far(c, w1[i]) > 40) && w0.every((c, i) => far(c, w2[i]) < 16),
    `the water of the channel moves, and is the same again after four phases (${w0.filter((c, i) => far(c, w1[i]) > 40).length} of ${w0.length} points changed, then ${w0.filter((c, i) => far(c, w2[i]) >= 16).length})`);
  // a raft in the curtain: riders on board, the curtain over them
  const inFall = await js(`(function () { var R = G.rides, T = G.track, ride = R.get(window.__raft), rt = T.rt(ride), hit = null;
      R.setStatus({ id: ride.id, status: 'testing' });
      for (var i = 0; i < 4000 && !hit; i++) {
        G.sim.step(1);
        ride.tk.trains.forEach(function (tr) { if (!tr.n.length && tr.st === 'run') for (var k = 0; k < 6; k++) tr.n.push(8100 + k); var pc = rt.P[rt.PI[T.segAt(rt, tr.s - 1.2)]]; if (pc.def.special === 'fall' && tr.wet) hit = tr; });
      }
      G.debug.cam(${raft.fall[0]}, ${raft.fall[1]}, ${raft.fall[2]} + 1);
      return hit ? { wet: hit.wet, n: hit.n.length } : null; })()`);
  check(inFall && inFall.wet === 1 && inFall.n === 6, 'a raft with six riders goes through the curtain, wet since the rapids');
  await api.frames(2);
  await shot('raft-in-fall');
  await js(`G.debug.zoom(1); G.debug.cam(${raft.fall[0]} - 3, ${raft.fall[1]}, ${raft.fall[2]}); 1`);
  await api.frames(2);
  await shot('raft');
  await js(`G.rides.setStatus({ id: window.__raft, status: 'closed' }); G.debug.zoom(2); 1`);

  // ------------------------------------------------ tunnels
  await newGame(STUB);
  const tun = await js(`(function () { var T = G.track, R = G.rides, M = G.map;
    for (var x = 30; x <= 37; x++) for (var y = 20; y <= 24; y++) M.raiseTile(x, y, 2, {});
    var r = T.placeDesign({ design: { type: 'miniRailway', pieces: 'stn*3 s00*18 tr3 tr3 s00*21 tr3 tr3' }, x: 20, y: 22, dir: 1, dig: true }, { free: true }), ride = R.get(r.id);
    if (!ride) return { err: r.err };
    ride.op.trains = 1;        // (one train: a railway starts with two, and the second would be in the open while this one is in the hill)
    G.trains.testRun(ride, 9000); R.setStatus({ id: ride.id, status: 'testing' });
    var rt = T.rt(ride), o = {}, tr = ride.tk.trains[0];
    // the whole train deep inside: its last car more than a car's length past the mouth
    for (var i = 0; i < 9000; i++) { G.sim.step(1); G.trains.pose(rt, tr.s, o); if (tr.st === 'run' && o.tx > 0 && o.x > 30 + ride.op.cars * 0.75 + 1.2 && o.x < 36.5) break; }
    window.__tn = ride.id; G.debug.cam(34, 22.5, o.z + 2);
    return { x: +o.x.toFixed(2), z: o.z, cars: ride.op.cars, under: rt.P.filter(function (pp) { return pp.ug && pp.ug[0] === T.TUNNEL; }).length, ground: M.minZ(34, 22) }; })()`);
  check(!tun.err && tun.under === 8, 'a railway runs through the ridge in a tunnel of ' + tun.under + ' tiles');
  for (let rot = 0; rot < 4; rot++) {
    await js(`G.debug.rot(${rot}); G.debug.cam(34, 22.5, ${tun.z + 2}); 1`);
    await api.frames(2);
    f = await frame();
    check(f.ents === 0, `rotation ${rot}: no car shows while the train is inside the hill`);
  }
  await js(`G.render.setOption('underground', true); G.debug.rot(0); 1`);
  await api.frames(2);
  f = await frame();
  check(f.ents === tun.cars, 'the underground view shows all ' + tun.cars + ' cars');
  await shot('tunnel-under');
  await js(`G.render.setOption('underground', false); 1`);
  // the mouth is dark where the rails go in, on the side of the ridge that looks at the camera (rotation 1 for the west face)
  await js(`G.debug.rot(1); G.debug.cam(30, 22.5, ${tun.z + 2}); 1`);
  await api.frames(2);
  const mouth = await pixel(30.02, 22.5, tun.z + 1.4);
  check(mouth[0] < 60 && mouth[1] < 60 && mouth[2] < 70, 'the portal is dark inside: ' + mouth.join(','));
  await shot('tunnel-portal');
  await js(`G.debug.rot(0); 1`);

  // ------------------------------------------------ the flume
  await js(`G.rides.setGuestHandler(window.__own); 1`);
  await newGame();
  const wet = await js(`(function () { var T = G.track, R = G.rides, P = G.paths, style = G.content.list('path').filter(function (d) { return d.kind === 'path'; })[0].id;
    var r = T.placeDesign({ design: 'millRace', x: 20, y: 30, dir: 1 }, { free: true }), ride = R.get(r.id);
    G.trains.testRun(ride, 9000);
    [ride.entrance, ride.exit].forEach(function (h) { for (var k = 1; k <= 4; k++) P.place({ x: h.x + G.DX[h.dir] * k, y: h.y + G.DY[h.dir] * k, style: style }, { free: true }); });
    R.setStatus({ id: ride.id, status: 'open' });
    var e = R.entryPoint(ride);
    for (var i = 0; i < 9000 && !(ride.tk.wet && ride.tk.wet.length >= 2); i++) { if (e && ride.queue.length < 3 && G.guests.count() < 8 && i % 30 === 0) G.guests.spawnAt(e.x, e.y, e.z); G.sim.step(1); }
    G.sim.step(40);
    var w = ride.tk.wet || [], g = null;
    for (var k = 0; k < w.length; k += 2) { var q = G.guests.get(w[k]); if (q && !G.guests.isHidden(q)) g = q; }
    if (g) G.debug.cam(g.x, g.y, g.z + 1);
    var th = g ? g.th.filter(function (t) { return t[0] === 'splashed'; })[0] : null;
    return { wet: w.length / 2, text: th ? G.tv(G.guests.thought(th)) : '', name: G.tv(R.nameOf(ride)) }; })()`);
  check(wet.wet >= 1, 'the boat soaks its riders (' + wet.wet + ' dripping)');
  check(wet.text && wet.text.indexOf(wet.name) >= 0 && wet.text.indexOf('guest.th') < 0, 'and they say so: ' + wet.text);
  await api.frames(3);
  await shot('wet');

  // ------------------------------------------------ the construction window
  await newGame(`G.debug.zoom(1);`);
  const rid = await js(`(function () { var T = G.track, r = T.start({ type: 'loopCoaster', x: 30, y: 30, dir: 1 });
    T.add({ id: r.id, piece: 'stn' }); T.add({ id: r.id, piece: 'stn' }); T.add({ id: r.id, piece: 's00' });
    G.debug.cam(34, 32, 6); G.rides.trackUi.openBuild(r.id); return r.id; })()`);
  await api.frames(4);
  await page.mouse.move(size.width * 0.72, size.height * 0.72);
  const win = '#win-track_build';
  const fit = async () => js(`(function () { var w = document.querySelector('${win}'), b = w.querySelector('.win-body'), r = w.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, right: r.right, scroll: b.scrollHeight - b.clientHeight, dim: Array.prototype.filter.call(w.querySelectorAll('button'), function (e) { return e.style.opacity === '0.4'; }).length }; })()`);
  const info = () => js(`(function () { var d = Array.prototype.filter.call(document.querySelectorAll('${win} div'), function (e) { return e.style.minHeight === '33px'; })[0]; return d ? d.textContent : ''; })()`);
  let w = await fit();
  check(w.top >= 0 && w.bottom <= size.height && w.right <= size.width && w.scroll === 0, `the construction window fits the page without scrolling (${Math.round(w.bottom - w.top)} px high)`);
  check(/\$\s?60/.test(await info()), 'it names the next piece and its price: ' + await info());
  check(w.dim >= 2, w.dim + ' options that cannot be built here are dimmed');
  // the looping type offers the corkscrew both ways and the in-line twist
  const tabs = await js(`Array.prototype.map.call(document.querySelectorAll('${win} button.w-tab'), function (b) { return b.textContent.trim(); })`);
  check([L('Corkscrew left', '左螺旋翻滚'), L('Corkscrew right', '右螺旋翻滚'), L('Twist', '横滚')].every((t) => tabs.indexOf(t) >= 0), 'the corkscrew to either side and the twist are offered: ' + tabs.join(' | '));
  // the twist needs air below it: its tooltip says so
  const cork = page.locator(win + ' button.w-tab', { hasText: new RegExp('^\\s*' + L('Twist', '横滚') + '\\s*$') });
  await cork.hover();
  await page.waitForTimeout(700);
  const tip = await js(`(function () { var t = document.getElementById('tooltip'); return t && t.style.display === 'block' ? t.textContent : ''; })()`);
  check(/1[.,]6/.test(tip) && tip.length > 30, 'a dimmed option says why: ' + tip);
  await shot('window');
  await page.mouse.move(size.width * 0.72, size.height * 0.72);
  // down into the ground with the keyboard: cutting, then tunnel, and the underground view follows
  await page.keyboard.press('n');
  await api.frames(2);
  check((await info()).indexOf(L('in a cutting', '路堑内')) >= 0, 'sloping down from the ground: ' + await info());
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Enter'); await api.frames(2); }
  check((await info()).indexOf(L('in a tunnel', '隧道内')) >= 0 && (await js(`G.render.getOption('underground')`)) === true, 'two pieces on: ' + await info() + ', and the underground view came on');
  await shot('window-below');
  await page.keyboard.press('Enter');
  await api.frames(2);
  check((await js(`G.track.rt(G.rides.get(${rid})).P.map(function (pp) { return pp.ug ? pp.ug.join('') : '0'; }).join('')`)) === '00001112', 'built: three tiles of cutting, then the tunnel');
  // a selected piece shows what removing it pays back
  await page.keyboard.press('[');
  await api.frames(3);
  check(/\$\s?\d/.test(await info()) && (await info()).indexOf(L('pays back', '可退回')) >= 0, 'a selected piece: ' + await info());
  await js(`G.ui.closeWindow('track.build'); 1`);
  await api.frames(2);
  check((await js(`G.render.getOption('underground')`)) === false, 'closing the window puts the view back above ground');

  const errs = await js('window.__errs ? window.__errs.count : 0');
  check(errs === 0, 'no errors reported');
};
