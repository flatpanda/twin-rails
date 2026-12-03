// Navigation: flow-field distances, incremental invalidation, wander rules,
// nearest search, components, LRU bound.
export default async function (G, t) {
  const P = G.paths, N = G.nav, M = G.map;
  G.newGame({ seed: 1, mapSize: 32, generator: G.mapgen.flat });
  const lay = (x0, y0, x1, y1, style) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) P.place({ x, y, style: style || 'tarmac' }, { free: true });
  };
  // A ring 4..12 x 4..12 with a spur to the east.
  lay(4, 4, 12, 4); lay(4, 12, 12, 12); lay(4, 5, 4, 11); lay(12, 5, 12, 11); lay(13, 8, 18, 8);
  t.eq(N.stats().nodes, P.count(), 'one node per path tile');
  t.eq(N.components(), 1);

  N.setTarget('a', 4, 4, 6);
  t.eq(N.dist('a', 4, 4, 6), 0);
  t.eq(N.next('a', 4, 4, 6), N.ARRIVED);
  t.eq(N.dist('a', 12, 12, 6), 16, 'opposite corner of the ring');
  t.eq(N.dist('a', 18, 8, 6), 18, 'end of the spur');
  t.eq(N.next('a', 18, 8, 6), 3, 'head west along the spur');
  t.eq(N.next('a', 8, 4, 6), 3);
  t.eq(N.dist('a', 20, 20), -1, 'no path there');
  t.eq(N.next('a', 20, 20), N.NONE);
  t.eq(N.next('nope', 4, 4, 6), N.NONE, 'unknown target');
  // a target on a tile without a path reaches nothing, until a path is laid on that very tile
  // (the field was left empty for good: a ride that broke down before its exit was joined to a
  // footpath was never repaired afterwards, the mechanics found no route to it)
  N.setTarget('later', 19, 8, 6);
  t.eq(N.dist('later', 4, 4, 6), -1, 'no path on the target tile: no route');
  lay(19, 8, 19, 8);
  t.eq(N.dist('later', 4, 4, 6), 19, 'a path laid on the target tile gives the field its route');
  P.remove({ x: 19, y: 8, z: 6 }, { free: true });
  t.eq(N.dist('later', 4, 4, 6), -1, 'and taking it away takes the route');
  N.removeTarget('later');
  // two equally short ways from the far corner: the salt picks one of them
  const ways = new Set();
  for (let s = 0; s < 8; s++) ways.add(N.next('a', 12, 12, 6, s));
  t.deepEq([...ways].sort(), [0, 3], 'both shortest ways are used');
  // every step along the field shortens the distance by one
  let x = 18, y = 8, steps = 0;
  while (N.next('a', x, y, 6, 7) >= 0 && steps < 100) { const d = N.next('a', x, y, 6, 7); x += G.DX[d]; y += G.DY[d]; steps++; }
  t.eq(steps, 18, 'following the field reaches the target in dist steps');

  // ---- invalidation: only fields that reach the change are recomputed
  lay(24, 24, 28, 24);                               // a separate island
  N.setTarget('island', 28, 24, 6);
  t.eq(N.dist('island', 24, 24, 6), 4);
  t.eq(N.dist('island', 4, 4, 6), -1, 'other component is unreachable');
  t.eq(N.components(), 2);
  N.dist('a', 4, 4, 6);
  const c0 = N.stats().computed;
  P.remove({ x: 8, y: 4 }, { free: true });          // cut the ring's north side
  t.eq(N.dist('a', 9, 4, 6), 27, 'the long way round after the cut');
  t.eq(N.dist('island', 24, 24, 6), 4);
  t.eq(N.stats().computed, c0 + 1, 'the island field was not recomputed');
  P.place({ x: 8, y: 4, style: 'tarmac' }, { free: true });
  t.eq(N.dist('a', 9, 4, 6), 5, 'restored');
  lay(19, 8, 24, 8); lay(24, 9, 24, 23);             // join the island to the spur
  t.eq(N.components(), 1);
  t.eq(N.dist('island', 4, 4, 6), N.dist('a', 28, 24, 6), 'symmetric distance once joined');
  t.ok(N.dist('island', 4, 4, 6) > 0);

  P.place({ x: 2, y: 28, style: 'tarmac' }, { free: true });
  t.ok(N.has(2, 28, 6), 'a lone tile laid after the graph was built is a node');
  t.eq(N.wander(2, 28, 6, -1, 0), -1, 'with nowhere to go');
  P.remove({ x: 2, y: 28 }, { free: true });
  t.ok(!N.has(2, 28, 6));

  // ---- multi-position and function targets, moving a target
  N.setTarget('multi', [{ x: 4, y: 4, z: 6 }, { x: 18, y: 8, z: 6 }]);
  t.eq(N.dist('multi', 16, 8, 6), 2, 'nearest of several');
  let where = { x: 4, y: 12, z: 6 };
  N.setTarget('fn', function () { return [where]; });
  t.eq(N.dist('fn', 4, 4, 6), 8);
  N.setTarget('a', 12, 12, 6);
  t.eq(N.dist('a', 12, 12, 6), 0, 'target moved');
  N.removeTarget('a');
  t.ok(!N.hasTarget('a'));

  // ---- stacked levels and slopes
  for (let yy = 6; yy <= 10; yy++) P.place({ x: 8, y: yy, style: 'paving', z: 10 }, { free: true });
  P.place({ x: 8, y: 5, style: 'paving', z: 8, slope: 2 }, { free: true });    // rises toward south
  t.eq(P.place({ x: 8, y: 4, style: 'paving', z: 6, slope: 2 }, { free: true }).err, 'err.obstructed', 'the ring tile is in the way');
  P.remove({ x: 8, y: 5, z: 8 }, { free: true });
  // approach from the north instead: ramp tiles at y = 2..3 would miss the ring, so ramp inside the ring from the south
  P.place({ x: 8, y: 11, style: 'paving', z: 8, slope: 0 }, { free: true });   // rises toward north, from 8 to 10
  t.eq(P.place({ x: 8, y: 12, style: 'paving', z: 6, slope: 0 }, { free: true }).err, 'err.obstructed');
  t.ok(!N.connected(8, 8, 10, 8, 12, 6), 'deck without a ramp to the ground is its own component');
  t.eq(N.dist('multi', 8, 8, 10), -1);
  // a full ramp on fresh tiles: ground (9,13) -> up to z 10 at (9,11)... build it beside the ring
  P.remove({ x: 8, y: 11, z: 8 }, { free: true });
  for (let yy = 6; yy <= 10; yy++) P.remove({ x: 8, y: yy, z: 10 }, { free: true });
  lay(20, 2, 20, 2);
  P.place({ x: 21, y: 2, style: 'paving', z: 6, slope: 1 }, { free: true });
  P.place({ x: 22, y: 2, style: 'paving', z: 8, slope: 1 }, { free: true });
  for (let xx = 23; xx <= 26; xx++) P.place({ x: xx, y: 2, style: 'paving', z: 10 }, { free: true });
  N.setTarget('deck', 26, 2, 10);
  t.eq(N.dist('deck', 20, 2, 6), 6, 'distance up the ramp onto the deck');
  t.eq(N.dist('deck', 21, 2, 7), 5, 'a z anywhere on the slope finds the ramp tile');
  lay(24, 1, 24, 3);                                  // a ground path crossing under the deck
  t.eq(N.dist('deck', 24, 2, 6), -1, 'the tile under the deck is not linked to it');
  t.eq(N.dist('deck', 24, 2, 10), 2);

  // ---- wander: no turning back, no queues, dead ends turn round
  for (let r = 0; r < 6; r++) t.eq(N.wander(15, 8, 6, 1, r), 1, 'straight on along the spur');
  lay(30, 30, 31, 30);
  t.eq(N.wander(31, 30, 6, 1, 3), 3, 'dead end: turn back');
  t.eq(N.wander(2, 2, 6, 0, 0), -1, 'not on a path');
  P.place({ x: 15, y: 9, style: 'queueBlue' }, { free: true });
  P.place({ x: 15, y: 10, style: 'queueBlue' }, { free: true });
  const seen = new Set();
  for (let r = 0; r < 12; r++) seen.add(N.wander(15, 8, 6, 1, r));
  t.deepEq([...seen], [1], 'strollers do not enter the queue');
  t.eq(N.wander(15, 9, 6, 2, 0), 2, 'inside a queue all links are allowed');
  t.eq(N.wander(15, 8, 6, 1, 1, { all: true }) >= 0, true);

  // ---- nearest
  P.placeItem({ x: 17, y: 8, item: 'bin' }, { free: true });
  const nb = N.nearest(13, 8, 6, (el) => el.item === 'bin');
  t.ok(nb && nb.x === 17 && nb.dist === 4 && nb.dir === 1, 'nearest bin along the paths');
  t.eq(N.nearest(13, 8, 6, (el) => el.item === 'bin', 3), null, 'search radius');
  t.eq(N.nearest(17, 8, 6, (el) => el.item === 'bin').dir, -1, 'already there');

  // ---- LRU bound
  for (let i = 0; i < 150; i++) { N.setTarget('t' + i, 4 + (i % 9), 4, 6); N.dist('t' + i, 12, 12, 6); }
  t.ok(N.stats().fields <= 96, 'field cache is bounded');
  t.ok(N.dist('t0', 12, 12, 6) > 0, 'an evicted field is recomputed on demand');

  // ---- determinism of the graph after a save round trip
  const d1 = N.dist('deck', 20, 2, 6);
  t.ok(G.save.load(G.save.serialize()).ok);
  t.ok(!N.hasTarget('deck'), 'targets are not saved: owners register them again in load');
  N.setTarget('deck', 26, 2, 10);
  t.eq(N.dist('deck', 20, 2, 6), d1);
}
