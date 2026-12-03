// Map: slopes, corner heights, interpolation, terrain primitives, elements.
export default async function (G, t) {
  G.newGame({ seed: 5, mapSize: 32, generator: G.mapgen.flat });
  const M = G.map;
  t.eq(M.W, 32); t.eq(M.H, 32);
  t.eq(M.minZ(4, 4), 6); t.eq(M.maxZ(4, 4), 6);
  t.ok(M.isFlat(4, 4));
  t.eq(M.surfaceZ(4.5, 4.5), 6);

  // Corner raise: one corner up.
  let r = M.raiseCorner(4, 4, 0, +1);
  t.ok(r.ok, 'raise corner'); t.eq(r.steps, 1);
  t.deepEq(M.corners(4, 4), [8, 6, 6, 6]);
  t.near(M.surfaceZ(4.0, 4.0), 8, 1e-9);
  t.near(M.surfaceZ(4.999, 4.999), 6, 0.01);
  t.near(M.surfaceZ(4.25, 4.25), 7, 1e-9, 'half-way up the raised corner triangle');
  // Second raise of the same corner drags the neighbours: steep diagonal.
  r = M.raiseCorner(4, 4, 0, +1);
  t.ok(r.ok);
  t.deepEq(M.corners(4, 4), [10, 8, 6, 8]);
  t.ok((M.slope[M.idx(4, 4)] & M.SLOPE_STEEP) !== 0, 'steep flag set');
  // Lowering only moves the other corners as far as validity requires.
  M.raiseCorner(4, 4, 0, -1);
  t.deepEq(M.corners(4, 4), [8, 8, 6, 8]);
  M.raiseCorner(4, 4, 0, -1);
  t.deepEq(M.corners(4, 4), [6, 8, 6, 8], 'saddle');
  M.raiseCorner(4, 4, 2, -1);
  t.deepEq(M.corners(4, 4), [6, 6, 4, 6], 'neighbours follow the lowered corner');
  t.ok(M.flattenTile(4, 4, 6).ok);
  t.deepEq(M.corners(4, 4), [6, 6, 6, 6]);

  // Edge slope is planar: interpolation is linear along the slope.
  M.raiseCorner(6, 6, 0, +1); M.raiseCorner(6, 6, 1, +1);   // north edge up
  t.deepEq(M.corners(6, 6), [8, 8, 6, 6]);
  t.near(M.surfaceZ(6.3, 6.5), 7, 1e-9);
  t.near(M.surfaceZ(6.9, 6.25), 7.5, 1e-9);

  // Every slope code round-trips through shapeFromCorners.
  for (let s = 0; s < 32; s++) {
    const res = M.setShape(10, 10, 6, s, { force: true });
    const bits = s & 15, n = [0, 1, 2, 3].filter((c) => bits >> c & 1).length;
    const valid = (s & 16) ? n === 3 : bits !== 15;
    t.eq(res.ok, valid, 'validity of slope ' + s);
    if (valid) {
      const c = M.corners(10, 10);
      t.deepEq(M.shapeFromCorners(c[0], c[1], c[2], c[3]), { base: 6, slope: s });
    }
  }
  M.setShape(10, 10, 6, 0);

  // Bounds, test mode, ownership.
  t.eq(M.raiseTile(-1, 0, 1).err, 'err.offMap');
  r = M.raiseTile(8, 8, +1, { test: true });
  t.ok(r.ok); t.eq(M.minZ(8, 8), 6, 'test mode does not mutate');
  M.setOwnership(9, 9, G.C.OWN_NONE);
  t.eq(M.raiseTile(9, 9, 1).err, 'err.notOwned');
  t.ok(M.raiseTile(9, 9, 1, { ignoreOwnership: true }).ok);
  t.eq(M.setShape(8, 8, 200, 0).err, 'err.tooHigh');
  t.eq(M.setShape(8, 8, -2, 0).err, 'err.tooLow');

  // Elements: sorted insert, occupancy, events.
  let events = 0;
  G.events.on('mapChanged', () => events++);
  M.registerElementType('t.block', { category: 'scenery' });
  M.registerElementType('t.ghost', { solid: false });
  M.registerElementType('t.friendly', { coexist: (el, q) => q.t === 't.friend' });
  const hi = M.addElement(12, 12, { t: 't.block', z: 14, top: 18 });
  const lo = M.addElement(12, 12, { t: 't.block', z: 6, top: 10 });
  t.ok(events >= 2, 'mapChanged emitted');
  t.eq(M.elementsAt(12, 12)[0], lo, 'sorted by z'); t.eq(M.elementsAt(12, 12)[1], hi);
  t.ok(!M.isFree(12, 12, 6, 8), 'ground slot taken');
  t.ok(M.isFree(12, 12, 10, 14), 'gap between the two is free');
  t.ok(!M.isFree(12, 12, 10, 15), 'overlaps upper element');
  t.ok(M.isFree(12, 12, 18, 22), 'above everything');
  t.ok(M.isFree(12, 12, 6, 8, { ignore: lo }), 'ignore option');
  t.eq(M.checkFree(12, 12, 2, 4).err, 'err.terrainInWay');
  t.ok(M.checkFree(12, 12, 2, 4, { underground: true }).ok, 'tunnel below ground allowed on request');
  t.eq(M.checkFree(12, 12, 120, 130).err, 'err.tooHigh');
  t.eq(M.checkFree(99, 0, 6, 8).err, 'err.offMap');
  M.addElement(13, 12, { t: 't.ghost', z: 6, top: 10 });
  t.ok(M.isFree(13, 12, 6, 8), 'non-solid does not block');
  M.addElement(14, 12, { t: 't.friendly', z: 6, top: 10 });
  t.ok(!M.isFree(14, 12, 6, 8)); t.ok(M.isFree(14, 12, 6, 8, { t: 't.friend' }), 'coexist hook');
  t.eq(M.findElement(12, 12, 't.block', 14), hi);
  t.eq(M.findElements(12, 12, 't.block').length, 2);

  // Terrain cannot change under a resting element, but may below a bridge.
  t.eq(M.raiseTile(12, 12, 1).err, 'err.terrainSupports');
  t.ok(M.removeElement(12, 12, lo));
  t.ok(M.raiseTile(12, 12, 1).ok, 'land may rise below the elevated element');
  t.eq(M.raiseTile(12, 12, 4).err, 'err.obstructed');
  t.ok(M.removeElement(12, 12, hi));
  t.eq(M.elementsAt(12, 12).length, 0);

  // Water.
  t.ok(M.setWater(20, 20, 9).ok);
  t.eq(M.waterZ(20, 20), 9);
  t.eq(M.checkFree(20, 20, 6, 8).err, 'err.water');
  t.ok(M.checkFree(20, 20, 6, 8, { allowWater: true }).ok);
  t.ok(M.checkFree(20, 20, 9, 12).ok, 'at the water surface is fine');

  // Multi-tile footprint helpers.
  const parts = M.addRect(22, 22, 3, 2, { t: 't.block', z: 6, top: 12, id: 77 });
  t.eq(parts.length, 6);
  const p = M.findElement(24, 23, 't.block');
  t.eq(p.ox, 2); t.eq(p.oy, 1); t.eq(p.fw, 3); t.eq(p.fh, 2);
  t.eq(M.checkFreeRect(21, 21, 3, 3, 6, 8).err, 'err.obstructed');
  t.eq(M.removeRect(24, 23, p, (e) => e.id === 77), 6);
  t.ok(M.checkFreeRect(21, 21, 4, 4, 6, 8).ok);
  t.deepEq(M.rotSize(3, 2, 1), { w: 2, h: 3 });

  // Column strips of a rectangle: for every rotation the tiles on the two
  // camera-facing sides own one half column each, the front corner owns both,
  // and exactly one left strip / one right strip extends to the sprite edge.
  {
    const tiles = [];
    for (let oy = 0; oy < 3; oy++) for (let ox = 0; ox < 4; ox++) tiles.push({ x: 5 + ox, y: 9 + oy });
    const strips = M.footprintStrips(tiles);
    for (let rot = 0; rot < 4; rot++) {
      const tus = tiles.map((q) => M.viewTu(q.x, q.y, rot)), tvs = tiles.map((q) => M.viewTv(q.x, q.y, rot));
      const u0 = Math.min(...tus), u1 = Math.max(...tus), v0 = Math.min(...tvs), v1 = Math.max(...tvs);
      let halves = 0, extL = 0, extR = 0;
      tiles.forEach((q, i) => {
        const b = (strips[i] >> (rot * 4)) & 15;
        const want = (tvs[i] === v1 ? 1 : 0) | (tus[i] === u1 ? 2 : 0) |
          (tvs[i] === v1 && tus[i] === u0 ? 4 : 0) | (tus[i] === u1 && tvs[i] === v0 ? 8 : 0);
        t.eq(b, want, 'strip bits rot ' + rot + ' tile ' + i);
        halves += (b & 1) + ((b >> 1) & 1); extL += (b >> 2) & 1; extR += (b >> 3) & 1;
      });
      t.eq(halves, 4 + 3, 'one strip per half column'); t.eq(extL, 1); t.eq(extR, 1);
    }
    // L-shaped footprint: every half column is still owned exactly once.
    const L = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }];
    const ls = M.footprintStrips(L);
    for (let rot = 0; rot < 4; rot++) {
      const cols = new Set();
      L.forEach((q) => { const c = M.viewTu(q.x, q.y, rot) - M.viewTv(q.x, q.y, rot); cols.add(c - 1); cols.add(c); });
      let owned = 0;
      ls.forEach((v) => { const b = (v >> (rot * 4)) & 15; owned += (b & 1) + ((b >> 1) & 1); });
      t.eq(owned, cols.size, 'L shape strips, rot ' + rot);
    }
    const lp = M.addFootprint(L.map((q) => ({ x: q.x + 26, y: q.y + 2 })), { t: 't.block', z: 6, top: 9, id: 5 });
    t.eq(lp.length, 5); t.eq(lp[2].ox, 2); t.eq(lp[4].oy, 2); t.eq(lp[0].fw, 3); t.eq(lp[0].fh, 3);
    t.ok(M.isFree(27, 3, 6, 9), 'the notch of the L stays free');
    t.eq(M.removeRect(26, 2, lp[0], (e) => e.id === 5), 5);
  }

  // Batch coalesces events.
  events = 0;
  M.batch(() => { M.setSurface(1, 1, 2); M.setSurface(3, 2, 2); M.setEdge(2, 5, 1); });
  t.eq(events, 1, 'one coalesced event');

  // Property setters honour test mode and ownership, validate ids.
  {
    G.newGame({ seed: 5, mapSize: 16, generator: G.mapgen.flat });
    const M2 = G.map, C = G.C;
    t.ok(M2.setSurface(3, 3, 2, { test: true }).changed, 'test mode reports the change');
    t.eq(M2.surf[M2.idx(3, 3)], 0, 'setSurface test mode does not mutate');
    t.ok(M2.setEdge(3, 3, 2, { test: true }).ok); t.eq(M2.edge[M2.idx(3, 3)], 0);
    t.ok(M2.setOwnership(3, 3, C.OWN_NONE, { test: true }).ok); t.eq(M2.own[M2.idx(3, 3)], C.OWN_OWNED);
    t.eq(M2.setSurface(3, 3, 99).err, 'err.badValue'); t.eq(M2.setEdge(3, 3, 99).err, 'err.badValue');
    t.eq(M2.setOwnership(3, 3, 7).err, 'err.badValue');
    t.ok(M2.setOwnership(3, 3, C.OWN_NONE).changed);
    t.eq(M2.setSurface(3, 3, 2).err, 'err.notOwned'); t.eq(M2.setEdge(3, 3, 1).err, 'err.notOwned');
    t.ok(M2.setSurface(3, 3, 2, { ignoreOwnership: true }).ok); t.eq(M2.surf[M2.idx(3, 3)], 2);
    let rr = M2.setOwnershipRect(2, 2, 5, 5, C.OWN_FOR_SALE, { test: true });
    t.ok(rr.ok); t.eq(rr.changed, 16); t.eq(M2.own[M2.idx(4, 4)], C.OWN_OWNED, 'rect test mode does not mutate');
    rr = M2.setOwnershipRect(-3, -3, 1, 1, C.OWN_FOR_SALE);
    t.eq(rr.changed, 4, 'rect is clamped to the map'); t.eq(M2.own[M2.idx(1, 1)], C.OWN_FOR_SALE);

    // Zero-height elements are normalised and protected like any other.
    M2.registerElementType('t.flat', { category: 'misc' });
    const fe = M2.addElement(8, 8, { t: 't.flat', z: 6 });
    t.eq(fe.top, 7, 'missing top becomes z + 1');
    t.eq(M2.addElement(9, 8, { t: 't.flat', z: 6, top: 6 }).top, 7, 'top === z becomes z + 1');
    t.eq(M2.raiseTile(8, 8, 2).err, 'err.terrainSupports', 'land cannot rise through a thin element');
    t.eq(M2.raiseTile(8, 8, -1).err, 'err.terrainSupports');
    t.eq(M2.setWater(8, 8, 10).err, 'err.obstructed', 'water cannot flood a thin element');
    t.eq(M2.checkFree(8, 8, 6, 6).err, 'err.obstructed', 'zero-height query at the base of an element');
    M2.addElement(10, 8, { t: 't.flat', z: 6, top: 10 });
    t.eq(M2.checkFree(10, 8, 6, 6).err, 'err.obstructed'); t.eq(M2.checkFree(10, 8, 8, 8).err, 'err.obstructed');
    t.ok(M2.checkFree(10, 8, 10, 10).ok, 'the level above the element is free');
    // An element someone flattened in place (top === z) still counts.
    fe.top = fe.z;
    t.eq(M2.raiseTile(8, 8, 2).err, 'err.terrainSupports'); t.eq(M2.setWater(8, 8, 10).err, 'err.obstructed');
    t.eq(M2.checkFree(8, 8, 6, 8).err, 'err.obstructed');
  }

  // Sandbox generator: deterministic, valid shapes, water and owned land.
  G.newGame({ seed: 42, mapSize: 64 });
  const a = JSON.stringify(G.state.map);
  const G2 = t.fresh();
  G2.newGame({ seed: 42, mapSize: 64 });
  t.eq(JSON.stringify(G2.state.map), a, 'same seed, same map');
  G2.newGame({ seed: 43, mapSize: 64 });
  t.ne(JSON.stringify(G2.state.map), a, 'different seed, different map');
  const s = G.debug.summary();
  t.ok(s.waterTiles > 20, 'has a lake: ' + s.waterTiles);
  t.ok(s.ownedTiles > 1000, 'has owned land: ' + s.ownedTiles);
  let hills = 0;
  for (let i = 0; i < 64 * 64; i++) if (G.map.slope[i]) hills++;
  t.ok(hills > 100, 'has slopes: ' + hills);
  // Neighbouring tiles share corner heights (no cliffs in generated maps).
  for (let y = 0; y < 63; y++) {
    for (let x = 0; x < 63; x++) {
      if (G.map.cornerZ(x, y, 1) !== G.map.cornerZ(x + 1, y, 0)) t.fail('cliff at ' + x + ',' + y);
      if (G.map.cornerZ(x, y, 2) !== G.map.cornerZ(x, y + 1, 1)) t.fail('cliff (S) at ' + x + ',' + y);
    }
  }
  // 96 is the maximum size.
  G.newGame({ seed: 1, mapSize: 200 });
  t.eq(G.map.W, 96);

  // The fusion's extra surfaces (red soil, checkerboard, grass tufts, ice) and the ice face: registered
  // with names in both languages, paintable through the land tool's action, and kept by a save.
  {
    G.newGame({ seed: 5, mapSize: 16, generator: G.mapgen.flat });
    const M3 = G.map, S = M3.SURF, E = M3.EDGE;
    const surfs = [['redsoil', S.REDSOIL], ['checker', S.CHECKER], ['clumps', S.CLUMPS], ['ice', S.ICE]];
    t.deepEq(surfs.map(([, id]) => id), [6, 7, 8, 9], 'new surface ids append to the old ones');
    for (const [name, id] of surfs) {
      const def = M3.surfaceTypes[id];
      t.ok(def && def.name === name, name + ' is registered');
      t.ne(G.t(def.key), def.key, name + ' has a name');
    }
    t.eq(E.ICE, 4); t.eq(M3.edgeTypes[4].name, 'ice'); t.ne(G.t('edge.ice'), 'edge.ice');
    t.ok(G.terrain.paint({ x: 2, y: 2, size: 1, surface: S.REDSOIL }).ok, 'red soil paints');
    t.ok(G.terrain.paint({ x: 3, y: 2, size: 1, surface: S.CHECKER }).ok, 'checkerboard paints');
    t.ok(G.terrain.paint({ x: 4, y: 2, size: 1, surface: S.CLUMPS }).ok, 'grass tufts paint');
    t.ok(G.terrain.paint({ x: 5, y: 2, size: 1, surface: S.ICE, edge: E.ICE }).ok, 'ice and its face paint');
    const before = JSON.stringify([M3.surf, M3.edge]);
    const G4 = t.fresh();
    t.ok(G4.save.load(G.save.serialize()).ok, 'a save with the new surfaces loads');
    t.eq(JSON.stringify([G4.map.surf, G4.map.edge]), before, 'and keeps them');
    t.deepEq([6, 7, 8, 9].map((v) => G4.map.surf[G4.map.idx(2 + v - 6, 2)]), [6, 7, 8, 9]);
    t.eq(G4.map.edge[G4.map.idx(5, 2)], 4);
  }
}
