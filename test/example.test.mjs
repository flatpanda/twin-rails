// Example feature: actions, multi-tile footprint, refunds, wandering dots.
export default async function (G, t) {
  G.newGame({ seed: 3, mapSize: 32, generator: G.mapgen.flat });
  const M = G.map, EX = G.example;
  t.eq(G.state.example.enabled, false, 'off by default');
  G.debug.example(true);
  t.eq(G.state.example.enabled, true);

  // Marker: test mode prices without mutating, real mode charges.
  const cash0 = G.finance.cash();
  let r = EX.placeMarker({ x: 5, y: 5, color: '#e8483f' }, { test: true });
  t.ok(r.ok); t.eq(r.cost, 1500); t.eq(M.elementsAt(5, 5).length, 0); t.eq(G.finance.cash(), cash0);
  r = EX.placeMarker({ x: 5, y: 5, color: '#e8483f' });
  t.ok(r.ok); t.eq(G.finance.cash(), cash0 - 1500);
  t.eq(M.elementsAt(5, 5)[0].t, 'ex.marker');
  t.eq(EX.placeMarker({ x: 5, y: 5 }).err, 'err.obstructed');
  M.raiseCorner(7, 7, 0, 1);
  t.eq(EX.placeMarker({ x: 7, y: 7 }).err, 'ex.err.needFlat');
  t.eq(EX.placeMarker({ x: -3, y: 7 }).err, 'err.offMap');

  // Pavilion: 3x2 footprint, rotated footprint is 2x3, parts carry offsets.
  r = EX.placePavilion({ x: 10, y: 10, dir: 0 });
  t.ok(r.ok); t.eq(r.parts.length, 6); t.eq(r.cost, 12000);
  t.eq(M.findElement(12, 11, 'ex.pavilion').ox, 2);
  t.eq(M.findElement(12, 11, 'ex.pavilion').oy, 1);
  r = EX.placePavilion({ x: 20, y: 10, dir: 1 }, { test: true });
  t.deepEq([r.rect.w, r.rect.h], [2, 3]);
  t.eq(EX.placePavilion({ x: 11, y: 11, dir: 0 }).err, 'err.obstructed');
  // Uneven ground: platform sits at the highest corner and pays for supports.
  M.raiseTile(16, 20, 1);
  r = EX.placePavilion({ x: 15, y: 20, dir: 0 }, { test: true });
  t.ok(r.ok); t.eq(r.z, 8); t.eq(r.supports, 5 * 2); t.eq(r.cost, 12000 + 10 * 400);

  // Removal through the generic demolish hook refunds half.
  const c1 = G.finance.cash();
  const part = M.findElement(11, 10, 'ex.pavilion');
  r = M.demolish(11, 10, part);
  t.ok(r.ok); t.eq(r.cost, -6000); t.eq(G.finance.cash(), c1 + 6000);
  for (let y = 10; y < 12; y++) for (let x = 10; x < 13; x++) t.eq(M.elementsAt(x, y).length, 0);
  t.eq(EX.remove({ x: 10, y: 10 }).err, 'err.nothingHere');

  // Dots: spawn, walk, stay on the map, deterministic.
  EX.spawnDots(50);
  t.eq(G.state.example.dots.length, 50);
  const before = JSON.stringify(G.state.example.dots.map((d) => [d.x, d.y]));
  G.sim.step(300);
  t.ne(JSON.stringify(G.state.example.dots.map((d) => [d.x, d.y])), before, 'dots moved');
  for (const d of G.state.example.dots) {
    if (!(d.x >= 0 && d.y >= 0 && d.x < M.W && d.y < M.H)) t.fail('dot left the map');
  }
  const run = () => {
    const GG = t.fresh();
    GG.newGame({ seed: 3, mapSize: 32, generator: GG.mapgen.flat });
    GG.debug.example(true);
    GG.example.spawnDots(50);
    GG.sim.step(400);
    return GG.debug.hash();
  };
  t.eq(run(), run(), 'example sim is deterministic');

  // Stress scene builds without charging; state survives a save round trip.
  const c2 = G.finance.cash();
  const s = G.debug.stress(200, 120);
  t.ok(s.elements >= 100, 'placed ' + s.elements); t.eq(G.finance.cash(), c2);
  const hash = G.debug.hash();
  const G2 = t.fresh();
  t.ok(G2.save.load(G.save.serialize()).ok);
  t.eq(G2.debug.hash(), hash);
  G.sim.step(50); G2.sim.step(50);
  t.eq(G2.debug.hash(), G.debug.hash());
}
