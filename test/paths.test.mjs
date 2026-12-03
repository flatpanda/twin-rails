// Paths: building rules, connectivity (slopes, bridges, queues), items,
// litter, entrance and access road, save round trip.
export default async function (G, t) {
  const P = G.paths, M = G.map;
  G.newGame({ seed: 1, mapSize: 32, generator: G.mapgen.flat });
  t.eq(P.entrances().length, 0, 'a fully owned map gets no automatic entrance');

  // ---- ground paths, pricing, test mode
  const cash = G.finance.cash();
  const pr = P.place({ x: 5, y: 5, style: 'tarmac' }, { test: true });
  t.ok(pr.ok && pr.cost === 1200, 'test mode prices a tile');
  t.eq(G.finance.cash(), cash, 'test mode is free');
  t.eq(P.at(5, 5), null, 'test mode builds nothing');
  for (let x = 5; x <= 9; x++) t.ok(P.place({ x, y: 5, style: 'tarmac' }).ok);
  t.eq(G.finance.cash(), cash - 5 * 1200);
  t.eq(P.at(5, 5).con & 15, 2, 'end tile links east');
  t.eq(P.at(7, 5).con & 15, 10, 'middle tile links east and west');
  t.eq(P.place({ x: 7, y: 5, style: 'tarmac' }).err, 'path.err.already');
  t.ok(P.place({ x: 7, y: 5, style: 'brick' }).ok, 'restyle');
  t.eq(P.at(7, 5).style, 'brick');
  t.eq(P.at(7, 5).con & 15, 10, 'restyle keeps links');
  t.eq(P.neighbours(7, 5).length, 2);

  // ---- plaza corners
  for (let x = 5; x <= 6; x++) P.place({ x, y: 6, style: 'tarmac' });
  t.ok((P.at(5, 5).con >> 8) & 4, 'SE corner of a 2 x 2 block is paved');
  t.ok((P.at(6, 6).con >> 8) & 1, 'NW corner of the opposite tile is paved');

  // ---- slopes follow the land; awkward shapes are refused
  M.setShape(12, 5, 6, 6);              // rises toward east (corners 1 and 2 up)
  M.setShape(13, 5, 8, 0);
  M.setShape(14, 5, 8, 0);
  for (let x = 10; x <= 14; x++) t.ok(P.place({ x, y: 5, style: 'tarmac' }).ok, 'path over the ramp ' + x);
  t.eq(P.at(12, 5).slope, 1, 'auto slope toward east');
  t.eq(P.at(12, 5).con & 15, 10, 'slope links along its axis');
  t.eq(P.at(13, 5).z, 8);
  t.eq(P.heightAt(P.at(12, 5), 12.5, 5.5), 7, 'mid slope height');
  M.setShape(20, 20, 6, 1);
  t.eq(P.place({ x: 20, y: 20, style: 'tarmac' }).err, 'path.err.slope');
  M.setShape(12, 7, 6, 6);
  P.place({ x: 12, y: 7, style: 'tarmac' });
  P.place({ x: 12, y: 6, style: 'tarmac' });
  t.eq(P.at(12, 6).con & 15, 0, 'no sideways link into a slope (its height differs along the edge)');

  // ---- raised paths: a bridge over a path, supports priced, stacked levels
  const br = P.place({ x: 7, y: 4, style: 'paving', z: 10 }, { test: true });
  t.eq(br.cost, 1500 + 4 * 300, 'supports are priced by height');
  for (let y = 3; y <= 7; y++) t.ok(P.place({ x: 8, y, style: 'paving', z: 10 }).ok, 'bridge tile ' + y);
  t.eq(M.findElements(8, 5, 'path').length, 2, 'two levels in one tile');
  t.eq(P.at(8, 5).z, 6, 'at() without z is the lowest path');
  t.eq(P.at(8, 5, 10).z, 10, 'at() with z finds the bridge');
  t.eq(P.at(8, 5, 10).con & 15, 5, 'bridge links north and south only');
  t.eq(P.at(8, 5).con & 15, 10, 'the path below is not linked to the bridge');
  t.eq(P.place({ x: 8, y: 5, style: 'paving', z: 8 }).err, 'err.obstructed', 'no room between the levels');
  // (until stage 6 a piece below the land was refused with err.terrainInWay; it is a cutting or a tunnel now)
  t.eq(P.place({ x: 3, y: 3, style: 'paving', z: 4 }, { test: true }).ug, P.CUT, 'a piece below the land lies in a cutting');
  t.eq(P.place({ x: 3, y: 3, style: 'paving', z: 2 }, { test: true }).ug, P.TUNNEL, 'deeper down in a tunnel');
  // ramp down from the bridge to the ground: slope 0 means "rises toward north"
  t.ok(P.place({ x: 8, y: 8, style: 'paving', z: 8, slope: 0 }).ok, 'ramp upper half');
  t.ok(P.place({ x: 8, y: 9, style: 'paving', z: 6, slope: 0 }).ok, 'ramp lower half');
  t.ok(P.place({ x: 8, y: 10, style: 'paving' }).ok);
  t.eq(P.at(8, 9, 6).con & 15, 5, 'ramp links to the ground path and the upper ramp');
  t.eq(P.at(8, 7, 10).con & 15, 5, 'bridge end links to the ramp');
  t.ok(G.nav.connected(8, 10, 6, 8, 3, 10), 'ground and bridge are one network through the ramp');
  t.ok(!G.nav.connected(8, 5, 6, 8, 5, 10), 'but not through the crossing');

  // ---- removal with refund; neighbours lose the link
  const c2 = G.finance.cash();
  t.ok(P.remove({ x: 6, y: 5 }).ok);
  t.eq(G.finance.cash(), c2 + 600, 'half the price comes back');
  t.eq(P.at(5, 5).con & 15, 4, 'neighbour dropped the link (keeps the one to the south)');
  t.ok(G.map.demolish(5, 6, P.at(5, 6)).ok, 'demolish hook');
  t.eq(P.remove({ x: 25, y: 25 }).err, 'err.nothingHere');

  // ---- queue lines: at most two links, lanes side by side stay apart
  for (let x = 16; x <= 20; x++) P.place({ x, y: 12, style: 'tarmac' });
  let from;
  const q = (x, y, f) => t.ok(P.place({ x, y, style: 'queueBlue', from: f }).ok, 'queue ' + x + ',' + y);
  q(18, 13); q(18, 14, 0); q(19, 14, 3); q(20, 14, 3); q(20, 15, 0); q(19, 15, 1); q(18, 15, 1); q(17, 15, 1);
  t.eq(P.at(18, 13).con & 15, 5, 'queue head links to the footpath and the next queue tile');
  t.eq(P.at(19, 15).con & 15, 10, 'second lane links only along itself');
  t.eq(P.at(19, 14).con & 15, 10, 'first lane does not link to the second');
  const chain = P.queueInfo(17, 15);
  t.eq(chain.tiles.length, 8, 'queue chain length');
  t.deepEq([chain.tiles[0].x, chain.tiles[0].y], [17, 15]);
  t.deepEq([chain.tiles[7].x, chain.tiles[7].y], [18, 13]);
  t.deepEq(chain.path, { x: 18, y: 12, z: 6 }, 'the chain ends at the footpath');
  t.eq(P.queueChain(17, 15, 6).length, 8);
  t.eq(P.queueChain(18, 12).length, 0, 'a footpath is not a queue');
  // link providers (ride entrance huts) show as bits 4..7
  P.addLinkProvider(function (x, y, z, d) { return x === 16 && y === 15 && z === 6 && d === 1; });
  P.refresh(17, 15);
  t.eq((P.at(17, 15).con >> 4) & 15, 8, 'visual link toward the hut on the west');

  // ---- path items
  t.eq(P.placeItem({ x: 18, y: 14, item: 'bench' }).err, 'path.err.itemFlat', 'no items on queues');

  // ---- a queue line continued past a footpath that lies beside it stays one line
  {
    const H = t.fresh(), Q = H.paths;
    H.newGame({ seed: 1, mapSize: 32, generator: H.mapgen.flat });
    const foot = (x, y) => t.ok(Q.place({ x, y, style: 'tarmac' }).ok), qq = (x, y, f) => t.ok(Q.place({ x, y, style: 'queueBlue', from: f }).ok);
    for (let x = 5; x <= 15; x++) foot(x, 10);
    foot(9, 12);                                        // a path beside what will be the second queue tile
    qq(10, 11, 0); qq(10, 12, 0);
    t.eq(Q.at(10, 12).con & 15, 9, 'a queue end takes the footpath beside it');
    qq(10, 13, 0); qq(10, 14, 0);
    t.eq(Q.at(10, 12).con & 15, 5, 'and gives it up when the line goes on');
    t.eq(Q.at(9, 12).con & 15, 0, 'the footpath is no longer linked to the line');
    const line = Q.queueInfo(10, 14);
    t.eq(line.tiles.length, 4, 'the whole line from the ride end');
    t.deepEq(line.path, { x: 10, y: 10, z: Q.at(10, 10).z }, 'joined to the street it started at');
    // the street straight behind stays, the path at the side goes
    foot(21, 11);
    foot(20, 10); qq(20, 11, 0);
    t.eq(Q.at(20, 11).con & 15, 3, 'the first tile: the street behind and a path beside it');
    qq(20, 12, 0);
    t.eq(Q.at(20, 11).con & 15, 5, 'continued: the street behind is kept, the side path dropped');
    t.eq(Q.queueInfo(20, 12).tiles.length, 2);
    // a tile in the middle of a line has no footpath link to give: a branch stays apart
    qq(11, 13, 3);
    t.eq(Q.at(11, 13).con & 15, 0, 'no third link for a tile of a complete line');
    t.eq(Q.at(10, 13).con & 15, 5);
  }
  t.eq(P.placeItem({ x: 2, y: 2, item: 'bench' }).err, 'path.err.noPath');
  t.ok(P.placeItem({ x: 17, y: 12, item: 'bench' }).ok);
  t.eq(P.placeItem({ x: 17, y: 12, item: 'bin' }).err, 'path.err.itemHere');
  t.ok(P.placeItem({ x: 19, y: 12, item: 'bin' }).ok);
  t.ok(P.placeItem({ x: 20, y: 12, item: 'lamp' }).ok);
  t.eq(P.at(17, 12).side, 0, 'bench stands at a side without a link');
  t.eq(P.freeSeats(17, 12), 2);
  t.eq(P.sit(17, 12), 0); t.eq(P.sit(17, 12), 1); t.eq(P.sit(17, 12), -1, 'two seats');
  P.stand(17, 12, undefined, 0);
  t.eq(P.freeSeats(17, 12), 1);
  const sp = P.seatPos(17, 12, undefined, 1);
  t.ok(sp && sp.dir === 2 && Math.floor(sp.x) === 17 && Math.floor(sp.y) === 12, 'seat position inside the tile, facing the path');
  for (let i = 0; i < P.BIN_CAP; i++) t.ok(P.binUse(19, 12));
  t.ok(!P.binUse(19, 12), 'bin is full');
  t.eq(P.binLevel(19, 12), 1);
  t.eq(P.itemStats().fullBins, 1);
  t.eq(P.binEmpty(19, 12), P.BIN_CAP);
  t.ok(P.breakItem(17, 12));
  t.eq(P.freeSeats(17, 12), 0, 'a broken bench cannot be used');
  t.eq(P.itemStats().broken, 1);
  t.ok(P.repairItem(17, 12));
  let nItems = 0; P.forEachItem(() => { nItems++; });
  t.eq(nItems, 3);
  t.ok(P.removeItem({ x: 20, y: 12 }).ok);
  t.eq(P.itemAt(20, 12), null);
  // signs: a signpost goes on any flat footpath, a queue-time board only where a queue line begins
  {
    const cash = G.finance.cash(), sign = G.content.get('pathItem', 'sign'), board = G.content.get('pathItem', 'board');
    t.ok(sign && board && sign.cost > 0 && board.cost > sign.cost, 'two more path items in the catalogue');
    t.ok(P.placeItem({ x: 20, y: 12, item: 'sign' }).ok, 'a signpost');
    t.eq(G.finance.cash(), cash - sign.cost, 'at its price');
    t.eq(P.itemAt(20, 12), 'sign');
    t.ok(P.hasItem(20, 12, undefined, 'sign') && !P.hasItem(20, 12, undefined, 'board') && !P.hasItem(2, 2, undefined, 'sign'));
    t.deepEq([P.itemStats().signs, P.itemStats().boards, P.itemStats().lamps], [1, 0, 0], 'counted as a sign, not as a lamp');
    t.ok(P.breakItem(20, 12) && !P.hasItem(20, 12, undefined, 'sign'), 'a smashed signpost is none');
    t.ok(P.repairItem(20, 12) && P.hasItem(20, 12, undefined, 'sign'));
    t.eq(P.removeItem({ x: 20, y: 12 }, { test: true }).cost, -Math.round(sign.cost * 0.5), 'half of its price comes back');
    t.ok(P.removeItem({ x: 20, y: 12 }).ok);
    t.eq(P.placeItem({ x: 20, y: 12, item: 'board' }).err, 'path.err.boardQueue', 'no queue line begins here: no board');
    t.eq(P.boardAt(20, 12), null, 'and nothing to show');
    t.eq(P.placeItem({ x: 18, y: 14, item: 'sign' }).err, 'path.err.itemFlat', 'no signs on queue lines');
    for (const lang of ['en', 'zh']) { G.i18n.setLang(lang); for (const k of ['path.item.sign', 'path.item.board', 'path.err.boardQueue', 'path.err.itemFlat']) t.ok(G.t(k) !== k, lang + ': ' + k); }
    G.i18n.setLang('en');
  }

  // ---- litter and vomit
  t.ok(P.addLitter(16, 12)); t.ok(P.addLitter(16, 12)); t.ok(P.addLitter(17, 12, 6, 'vomit'));
  t.ok(!P.addLitter(1, 1), 'no litter off the paths');
  t.eq(P.dirt(16, 12), 2); t.eq(P.dirt(17, 12), 2);
  t.eq(P.dirtyTiles().length, 2);
  t.near(P.dirtiness().ratio, 2 / P.count(), 1e-9);
  t.eq(P.clean(16, 12), 2);
  t.eq(P.dirtyTiles().length, 1);

  // ---- save / load round trip
  t.eq(P.sit(17, 12), 0);
  const before = G.debug.hash(), count = P.count();
  const text = G.save.serialize();
  t.ok(G.save.load(text).ok, 'load');
  t.eq(G.debug.hash(), before, 'state survives the round trip');
  t.eq(P.count(), count, 'indexes are rebuilt');
  t.eq(P.dirtyTiles().length, 1);
  t.eq(P.freeSeats(17, 12), 1, 'bench occupancy is saved');
  t.ok(G.nav.connected(8, 10, 6, 8, 3, 10), 'nav graph is rebuilt after loading');

  // ---- entrance and access road on a map with a park boundary
  G.newGame({ seed: 5, mapSize: 48 });           // sandbox generator: owned centre, hills, a lake
  t.eq(P.entrances().length, 1, 'a sandbox game gets one entrance');
  const e = P.entrances()[0], gate = P.at(e.x, e.y);
  t.ok(gate && gate.gate === e.id, 'the gate tile carries the entrance id');
  t.ok(!M.isOwned(e.x, e.y), 'the gate stands just outside the owned land');
  t.ok(M.isOwned(e.x + G.DX[e.dir], e.y + G.DY[e.dir]), 'and faces into the park');
  const sps = P.spawnPoints();
  t.eq(sps.length, 1, 'one spawn point on the map edge');
  const s0 = sps[0];
  t.ok(s0.x === 0 || s0.y === 0 || s0.x === M.W - 1 || s0.y === M.H - 1, 'spawn point is on the edge');
  t.ok(G.nav.connected(s0.x, s0.y, s0.z, e.x, e.y, e.z), 'the access road reaches the gate');
  t.ok(G.nav.dist('park.entrance', s0.x, s0.y, s0.z) > 0, 'built-in entrance target');
  t.eq(G.nav.dist('park.exit', s0.x, s0.y, s0.z), 0, 'built-in exit target');
  t.ok(P.at(e.x + G.DX[e.dir], e.y + G.DY[e.dir]), 'a stub of path inside the park');
  t.eq(P.remove({ x: e.x, y: e.y }).err, 'path.err.entrance', 'the gate cannot be bulldozed');
  t.eq(P.remove({ x: s0.x, y: s0.y }).err, 'err.notOwned', 'nor the road outside the park');
  const G2 = t.fresh();
  G2.newGame({ seed: 5, mapSize: 48 });
  t.eq(G2.debug.hash(), G.debug.hash(), 'entrance placement is deterministic');
  for (const seed of [1, 2, 3, 7, 11, 42]) {
    G.newGame({ seed, mapSize: 64 });
    const en = P.entrances()[0], spn = P.spawnPoints()[0];
    t.ok(en && spn && G.nav.connected(spn.x, spn.y, spn.z, en.x, en.y, en.z), 'entrance and road, seed ' + seed);
  }

  // ---- an access road over rough land: every tile is linked, the edge tile is a spawn point
  {
    G.newGame({ seed: 7, mapSize: 64, scenario: { entrance: false } });
    let worst = null;
    for (let y = 0; y < M.H; y++) for (let x = 0; x < M.W; x++) {
      if (!M.isOwned(x, y)) continue;
      for (let o = 0; o < 4; o++) {
        const ex = x + G.DX[o], ey = y + G.DY[o];
        if (!M.inBounds(ex, ey) || M.isOwned(ex, ey)) continue;
        let s = 0, tx = ex, ty = ey, bad = false;
        while (M.inBounds(tx, ty)) { if (M.isOwned(tx, ty)) { bad = true; break; } s += Math.abs(M.minZ(tx, ty) - M.minZ(x, y)); tx += G.DX[o]; ty += G.DY[o]; }
        if (!bad && (!worst || s > worst.s)) worst = { s, x: ex, y: ey, dir: o ^ 2 };
      }
    }
    const r = P.installEntrance({ x: worst.x, y: worst.y, dir: worst.dir, style: 'brick' });
    t.ok(r.ok, 'entrance on the roughest side');
    const sp = P.spawnPoints();
    t.eq(sp.length, 1, 'the road ends in a spawn point');
    let ramps = 0, x = worst.x, y = worst.y, n = 0;
    while (M.inBounds(x, y)) { const el = P.at(x, y); t.ok(!!el, 'road tile ' + x + ',' + y); if (el && el.slope >= 0) ramps++; x -= G.DX[worst.dir]; y -= G.DY[worst.dir]; n++; }
    t.ok(ramps > 0, 'the road climbs with the land (' + ramps + ' ramps)');
    t.eq(G.nav.dist('park.entrance', sp[0].x, sp[0].y, sp[0].z), n - 1, 'and is walkable end to end');
  }

  // ---- explicit entrance from a scenario
  G.newGame({ seed: 2, mapSize: 32, generator: function (state, sc) { G.mapgen.flat(state, sc); G.map.setOwnershipRect(0, 0, 31, 5, 0); },
    scenario: { entrance: { x: 10, y: 5, dir: 2, style: 'brick' } } });
  t.eq(P.entrances().length, 1);
  t.deepEq(P.spawnPoints(), [{ x: 10, y: 0, z: 6, dir: 2 }], 'road runs straight to the north edge');
  t.eq(P.at(10, 3).style, 'brick');
  t.ok(P.at(10, 6) && P.at(10, 8) && !P.at(10, 9), 'three tiles of path inside the park');
  G.newGame({ seed: 2, mapSize: 32, scenario: { entrance: false } });
  t.eq(P.entrances().length, 0, 'scenario.entrance false: no gate');
}
