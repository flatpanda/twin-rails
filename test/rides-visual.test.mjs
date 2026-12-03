// Track below the surface (src/46-track.js): cuttings and tunnels, what they
// cost, what the land may still do around them, trains running through, and
// the rule that whole layouts stay above ground unless asked to dig.
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains, M = G.map;
  const FREE = { free: true, unlocked: true }, TEST = { test: true }, UN = { unlocked: true };
  const newGame = (g, o) => {
    g.newGame(Object.assign({ seed: 5, mapSize: 64, generator: g.mapgen.flat, noMoney: false }, o || {}));
    g.rides.autoService = true;
    g.finance.setCash(50000000);
  };
  const classes = (ride) => T.rt(ride).P.map((pp) => (pp.ug ? pp.ug.join('') : '0'.repeat(pp.def.tiles.length))).join(' ');

  // ---------------------------------------------- a dive into level ground and out again
  newGame(G);
  const type = R.type('steelCoaster'), g0 = M.maxZ(20, 20);
  t.ok(g0 >= 6, 'the test map lies high enough to dig 6 zu down: ' + g0);
  const ride = R.get(T.start({ type: type.id, x: 20, y: 20, dir: 1 }, UN).id);
  const add = (piece, opts) => T.add({ id: ride.id, piece }, opts);
  t.ok(add('stn').ok && add('stn').ok);
  // s0d: 0 -> -1, sdd: -1 -> -3, sdd: -3 -> -5, sd0: -5 -> -6, then level at -6
  const cash0 = G.finance.cash();
  const a = add('s0d'), b = add('sdd'), c = add('sdd');
  t.ok(a.ok && b.ok && c.ok, 'track may run down into the ground: ' + [a.err, b.err, c.err]);
  t.deepEq([a.ug, b.ug, c.ug], [T.CUT, T.CUT, T.CUT], 'the first tiles are a cutting: the clearance still reaches above the land');
  t.eq(a.cost, T.priceOf(type, T.piece('s0d'), 0, 1), 'a cutting is priced by its depth: one zu');
  t.eq(b.cost, T.priceOf(type, T.piece('sdd'), 0, 3)); t.eq(c.cost, T.priceOf(type, T.piece('sdd'), 0, 5));
  const d = add('sd0'), e = add('s00');
  t.ok(d.ok && e.ok); t.deepEq([d.ug, e.ug], [T.TUNNEL, T.TUNNEL], 'four zu of clearance below the lowest corner: a tunnel');
  t.eq(e.cost, T.priceOf(type, T.piece('s00'), 0, 10), 'a tunnel tile costs a flat ten zu of support');
  t.eq(cash0 - G.finance.cash(), a.cost + b.cost + c.cost + d.cost + e.cost, 'and all of it is paid');
  t.eq(classes(ride), '0 0 0 1 1 1 2 2', 'the layout knows which tiles lie how');
  const rt = T.rt(ride);
  t.ok(rt.UG && rt.UG.length === rt.n && rt.UG[0] === 0 && rt.UG[rt.n - 1] === T.TUNNEL, 'and so does every sample of the centreline');
  // the elements: a tunnel lies wholly below the tile, a cutting reaches out of it
  const elAt = (x, y) => M.findElement(x, y, (el) => el.t === 'track' && el.id === ride.id);
  const cut = elAt(23, 20), tun = elAt(27, 20);
  t.ok(cut && cut.z < M.minZ(23, 20) && cut.top > M.minZ(23, 20), 'cutting element');
  t.ok(tun && tun.top <= M.minZ(27, 20) && tun.z === g0 - 6, 'tunnel element: ' + JSON.stringify(tun));
  // the land: nothing moves under a cutting; over a tunnel it may rise, and sink only down to the tunnel's roof
  t.eq(M.raiseTile(23, 20, -1, {}).err, 'err.terrainSupports'); t.eq(M.raiseTile(23, 20, 1, {}).err, 'err.terrainSupports');
  t.ok(M.raiseTile(27, 20, 1, {}).ok, 'land rises over a tunnel'); t.ok(M.raiseTile(27, 20, -1, {}).ok);
  t.ok(M.raiseTile(27, 20, -1, {}).ok, 'down to the roof of the tunnel (2 zu of rock left over it)');
  t.eq(M.raiseTile(27, 20, -1, {}).err, 'err.obstructed', 'and no further');
  t.ok(M.raiseTile(27, 20, 1, {}).ok);
  // other things: a path crosses over a tunnel, not over a cutting
  if (G.paths) {
    const style = G.content.list('path').filter((q) => q.kind === 'path')[0].id;
    t.ok(!G.paths.place({ x: 23, y: 20, style }, TEST).ok, 'no path across an open cutting');
    t.ok(G.paths.place({ x: 27, y: 20, style }, TEST).ok, 'a path over a tunnel');
  }
  // out again the same way
  for (const p of ['s00', 's0u', 'suu', 'suu', 'su0', 's00', 'tr2', 'tr2']) t.ok(add(p).ok, 'out: ' + p);
  t.eq(T.rt(ride).P.filter((pp) => pp.ug && pp.ug[0] === T.TUNNEL).length, 4, 'four tunnel tiles in all');
  t.eq(T.rt(ride).P.filter((pp) => pp.ug && pp.ug[0] === T.CUT).length, 6, 'and three tiles of cutting at either end');

  // ---------------------------------------------- a closed circuit through a ridge, trains included
  newGame(G);
  // a ridge two land steps (4 zu) high across the straight after the station
  for (let x = 30; x <= 33; x++) for (let y = 20; y <= 24; y++) t.ok(M.raiseTile(x, y, 2, {}).ok);
  const z = M.maxZ(20, 20);
  const oval = T.placeDesign({ design: { type: 'miniRailway', pieces: 'stn*3 s00*14 tr3 tr3 s00*17 tr3 tr3' }, x: 20, y: 22, dir: 1 }, FREE);
  t.eq(oval.err, 'err.terrainInWay', 'a whole layout is not dug in: the ridge is in its way');
  const dug = T.placeDesign({ design: { type: 'miniRailway', pieces: 'stn*3 s00*14 tr3 tr3 s00*17 tr3 tr3' }, x: 20, y: 22, dir: 1, dig: true }, FREE);
  t.ok(dug.ok, 'unless digging is asked for: ' + dug.err);
  const rail = R.get(dug.id), rr = T.rt(rail);
  const under = rr.P.filter((pp) => pp.ug && pp.ug[0] === T.TUNNEL), cuts = rr.P.filter((pp) => pp.ug && pp.ug.indexOf(T.CUT) >= 0);
  t.ok(under.length === 4 && cuts.length === 0, 'straight through the ridge in tunnels, no cutting needed at a cliff: ' + under.length + ' / ' + cuts.length);
  t.ok(under.every((pp) => pp.z === z && M.minZ(pp.x, pp.y) >= z + 4));
  const run = TR.testRun(rail, 9000);
  t.ok(run.ok && Math.abs(run.meas.len - rr.L) < 0.6, 'the train comes round through the tunnels');
  // save and load: the classes come back with the layout
  const before = classes(rail);
  t.ok(G.save.load(G.save.serialize()).ok);
  t.eq(classes(R.get(rail.id)), before, 'classes after a load');
  // demolishing takes the buried elements along
  t.ok(R.demolish({ id: rail.id }).ok);
  let left = 0;
  M.forEachElement((el) => { if (el.t === 'track') left++; });
  t.eq(left, 0, 'nothing stays buried');
  t.ok(M.raiseTile(31, 22, -2, {}).ok, 'and the land is free again');

  // ---------------------------------------------- stations stay above ground; rules per piece
  newGame(G);
  const st = R.get(T.start({ type: 'loopCoaster', x: 20, y: 20, dir: 1 }, UN).id);
  t.ok(M.raiseTile(21, 20, 1, {}).ok);
  t.eq(T.add({ id: st.id, piece: 'stn' }, TEST).err, 'track.err.stationBelow', 'no station in a cutting');
  t.ok(T.add({ id: st.id, piece: 's00' }, TEST).ok, 'plain track may');
  t.ok(M.raiseTile(21, 20, -1, {}).ok);
  for (const p of ['stn', 's00']) t.ok(T.add({ id: st.id, piece: p }).ok);
  // a corkscrew needs air below it: not in a cutting, but well in a tunnel
  for (let x = 23; x <= 25; x++) t.ok(M.raiseTile(x, 20, 1, {}).ok);
  t.eq(T.add({ id: st.id, piece: 'cork' }, TEST).err, 'track.err.under');
  for (let x = 23; x <= 25; x++) t.ok(M.raiseTile(x, 20, 2, {}).ok);
  const cork = T.add({ id: st.id, piece: 'cork' }, TEST);
  t.ok(cork.ok && cork.ug === T.TUNNEL, 'corkscrew inside the hill: ' + cork.err);
  // below the bottom of the map there is nothing to dig
  newGame(G);
  const deep = R.get(T.start({ type: 'steelCoaster', x: 20, y: 20, dir: 1 }, UN).id);
  let err = null, n = 0;
  for (const p of ['s0d', 'sdD', 'sDD', 'sDD', 'sDD', 'sDD']) { const r = T.add({ id: deep.id, piece: p }); if (!r.ok) { err = r.err; break; } n++; }
  t.ok(err === 'err.tooLow' && n >= 2, 'the map has a floor: ' + err + ' after ' + n);

  // ---------------------------------------------- the flume soaks its riders
  {
    const own = R.guestHandler();          // (the guests module's; put back below)
    newGame(G);
    const flume = R.get(T.placeDesign({ design: 'millRace', x: 20, y: 30, dir: 1 }, FREE).id);
    t.ok(TR.testRun(flume, 9000).ok);
    const off = [];
    R.setGuestHandler({ onBoard: () => true, onExit: (id, r, info) => off.push([id, info.reason, G.state.clock.tick]) });
    t.ok(R.setStatus({ id: flume.id, status: 'open' }).ok);
    t.ok(!flume.tk.wet, 'a test run soaks nobody');
    let next = 1, sawWet = false;
    for (let i = 0; i < 6000 && off.length < 4; i++) {
      if (flume.queue.length < 4 && next <= 4) { flume.queue.push(next++); flume.queueT.push(G.state.clock.tick); }
      G.sim.step(1);
      if (flume.tk.trains.some((x) => x.wet && x.n.length)) sawWet = true;
    }
    t.ok(sawWet, 'the boat goes through the splash with riders on board');
    t.eq(off.length, 4); t.ok(off.every((o) => o[1] === 'done'));
    const wet = flume.tk.wet;
    t.ok(wet && wet.length === 8, 'every rider is remembered as soaked: ' + JSON.stringify(wet));
    for (const o of off) { const k = wet.indexOf(o[0]); t.ok(k >= 0 && k % 2 === 0 && wet[k + 1] === o[2] + TR.SOAK, 'dry again ' + TR.SOAK + ' ticks after getting off'); }
    G.sim.step(2);
    t.ok(flume.tk.trains.every((x) => !x.wet), 'the boat is not wet for its next riders by itself');
    t.ok(G.save.load(G.save.serialize()).ok, 'the list is plain data');
    const again = R.get(flume.id);
    t.deepEq(again.tk.wet, wet);
    R.setGuestHandler({ onBoard: () => true, onExit: () => {} });
    G.sim.step(TR.SOAK + 40);
    t.ok(!again.tk.wet, 'and they dry');
    R.setGuestHandler(own);
    // real guests say so
    if (G.guests && G.guests.spawnAt && G.paths) {
      newGame(G);
      const fl = R.get(T.placeDesign({ design: 'millRace', x: 20, y: 30, dir: 1 }, FREE).id), style = G.content.list('path').filter((q) => q.kind === 'path')[0].id;
      t.ok(TR.testRun(fl, 9000).ok);
      for (const h of [fl.entrance, fl.exit]) for (let k = 1; k <= 4; k++) G.paths.place({ x: h.x + G.DX[h.dir] * k, y: h.y + G.DY[h.dir] * k, style }, FREE);
      t.ok(R.setStatus({ id: fl.id, status: 'open' }).ok);
      const e = R.entryPoint(fl), said = () => G.guests.list().filter((g) => g.th.some((th) => th[0] === 'splashed' && th[1] === fl.id));
      for (let i = 0; i < 9000 && !said().length; i++) { if (e && fl.queue.length < 3 && G.guests.count() < 8 && i % 30 === 0) G.guests.spawnAt(e.x, e.y, e.z); G.sim.step(1); }
      t.ok(said().length > 0, 'a guest who came through the splash thinks about it');
      const th = said()[0].th.find((x) => x[0] === 'splashed');
      for (const lang of ['en', 'zh']) { G.i18n.setLang(lang); const text = G.tv(G.guests.thought(th)); t.ok(text && text.indexOf('guest.th') < 0 && text.indexOf('{') < 0, lang + ': ' + text); }
      G.i18n.setLang('en');
    }
    // a ride without a splash never soaks
    newGame(G);
    const dryRide = R.get(T.placeDesign({ design: 'pebbleRun', x: 20, y: 30, dir: 1 }, FREE).id);
    t.ok(TR.testRun(dryRide, 9000).ok);
    R.setGuestHandler({ onBoard: () => true, onExit: () => {} });
    R.setStatus({ id: dryRide.id, status: 'open' });
    for (let i = 0; i < 3000; i++) { if (dryRide.queue.length < 4) { dryRide.queue.push(100 + i); dryRide.queueT.push(G.state.clock.tick); } G.sim.step(1); }
    t.ok(dryRide.st.cust > 4 && !dryRide.tk.wet && dryRide.tk.trains.every((x) => !x.wet), 'a coaster keeps its riders dry');
    R.setGuestHandler(own);
  }

  // ---------------------------------------------- determinism of the classes (a second instance)
  const A = t.fresh();
  newGame(A);
  for (let x = 30; x <= 33; x++) for (let y = 20; y <= 24; y++) A.map.raiseTile(x, y, 2, {});
  const ra = A.track.placeDesign({ design: { type: 'miniRailway', pieces: 'stn*3 s00*14 tr3 tr3 s00*17 tr3 tr3' }, x: 20, y: 22, dir: 1, dig: true }, FREE);
  t.eq(A.track.rt(A.rides.get(ra.id)).P.map((pp) => (pp.ug ? pp.ug.join('') : '0'.repeat(pp.def.tiles.length))).join(' '), before, 'the same classes on another instance');
}
