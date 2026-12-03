// Terrain tools (pricing, neighbour policy, shape validity, ownership, water,
// paint, land purchase, bulldozer) and the parametric map generators.
export default async function (G, t) {
  const M = G.map, T = G.terrain, C = G.C, STEP = C.LAND_STEP, P = T.PRICE;
  G.newGame({ seed: 4, mapSize: 24, generator: G.mapgen.flat });
  const Z0 = M.minZ(5, 5);

  // Every tile is a valid shape inside the height range.
  function allValid(label) {
    for (let y = 0; y < M.H; y++) {
      for (let x = 0; x < M.W; x++) {
        const c = M.corners(x, y), s = M.shapeFromCorners(c[0], c[1], c[2], c[3]);
        if (!s || s.base < 0 || Math.max(...c) > C.MAX_LAND_Z || s.base !== M.minZ(x, y)) {
          t.fail(label + ': invalid tile ' + x + ',' + y + ' ' + JSON.stringify(c));
        }
      }
    }
    t.ok(true);
  }
  // Number of shared edges whose two tiles disagree in height (cliffs).
  function cliffs() {
    let n = 0;
    for (let y = 0; y < M.H; y++) {
      for (let x = 0; x < M.W; x++) {
        if (x + 1 < M.W && (M.cornerZ(x, y, 1) !== M.cornerZ(x + 1, y, 0) || M.cornerZ(x, y, 2) !== M.cornerZ(x + 1, y, 3))) n++;
        if (y + 1 < M.H && (M.cornerZ(x, y, 3) !== M.cornerZ(x, y + 1, 0) || M.cornerZ(x, y, 2) !== M.cornerZ(x, y + 1, 1))) n++;
      }
    }
    return n;
  }
  const snapshot = () => JSON.stringify([G.state.map.base, G.state.map.slope, G.state.map.water]);

  // ---- pricing, test mode
  let cash = G.finance.cash();
  let r = T.adjust({ x: 5, y: 5, delta: 1 }, { test: true });
  t.ok(r.ok); t.eq(r.steps, 4); t.eq(r.cost, 4 * P.step); t.eq(M.minZ(5, 5), Z0, 'test mode does not mutate');
  t.eq(G.finance.cash(), cash);
  r = T.adjust({ x: 5, y: 5, delta: 1 });
  t.ok(r.ok); t.eq(M.minZ(5, 5), Z0 + STEP); t.ok(M.isFlat(5, 5));
  t.eq(G.finance.cash(), cash - 4 * P.step);
  t.eq(G.finance.current().v.landscaping, -4 * P.step, 'booked as landscaping');
  t.ok(cliffs() > 0, 'sharp tile raise leaves cliffs');
  t.eq(M.minZ(4, 5), Z0, 'neighbour untouched');
  // delta: 2 = two steps in one action; lowering back costs the same per step
  r = T.adjust({ x: 5, y: 5, delta: -1 });
  t.ok(r.ok); t.eq(r.cost, 4 * P.step); t.eq(cliffs(), 0);
  r = T.adjust({ x: 8, y: 8, size: 3, delta: 2 }, { test: true });
  t.eq(r.steps, 9 * 4 * 2); t.eq(r.tiles.length, 9);
  t.eq(T.adjust({ x: 5, y: 5, delta: 0 }).err, 'err.badValue');
  t.eq(T.adjust({ x: -1, y: 5, delta: 1 }).err, 'err.offMap');

  // ---- single corner: welded neighbours follow, a small pyramid, no cliff
  r = T.adjust({ x: 10, y: 10, corner: 0, delta: 1 });
  t.ok(r.ok); t.eq(r.tiles.length, 4); t.eq(r.steps, 4); t.eq(cliffs(), 0);
  t.eq(M.cornerZ(9, 9, 2), Z0 + STEP); t.eq(M.cornerZ(10, 9, 3), Z0 + STEP); t.eq(M.cornerZ(9, 10, 1), Z0 + STEP);
  // second sharp step: the four tiles become steep, cracks open around them
  r = T.adjust({ x: 10, y: 10, corner: 0, delta: 1 });
  t.ok(r.ok); t.eq(r.tiles.length, 4); t.eq(r.steps, 12);
  t.eq(M.slope[10 * M.W + 10] & 16, 16, 'steep diagonal');
  t.ok(cliffs() > 0);
  allValid('corner sharp');
  T.adjust({ x: 10, y: 10, corner: 0, delta: -2 });
  T.adjust({ x: 10, y: 10, corner: 0, delta: 0 });
  t.eq(M.cornerZ(10, 10, 0), Z0);

  // ---- hill mode: no cliff appears, slopes spread one step per tile
  G.newGame({ seed: 4, mapSize: 24, generator: G.mapgen.flat });
  G.finance.setCash(5e7);
  for (let k = 0; k < 4; k++) t.ok(T.adjust({ x: 12, y: 12, corner: 0, delta: 1, mode: 'hill' }).ok);
  t.eq(M.cornerZ(12, 12, 0), Z0 + 4 * STEP); t.eq(cliffs(), 0);
  t.eq(M.cornerZ(15, 12, 0), Z0 + STEP, 'three tiles away: one step');
  t.eq(M.cornerZ(16, 12, 0), Z0, 'four tiles away: untouched');
  allValid('hill corner');
  for (let k = 0; k < 3; k++) t.ok(T.adjust({ x: 5, y: 5, size: 3, delta: -1, mode: 'hill' }).ok);
  t.eq(M.minZ(5, 5), Z0 - 3 * STEP); t.ok(M.isFlat(5, 5)); t.eq(cliffs(), 0);
  // hill mode costs more than sharp for the same brush (it moves the surroundings)
  const sharp = T.adjust({ x: 18, y: 18, delta: 2 }, { test: true }), hill = T.adjust({ x: 18, y: 18, delta: 2, mode: 'hill' }, { test: true });
  t.ok(hill.cost > sharp.cost);

  // ---- level
  r = T.level({ x: 12, y: 12, size: 5, z: Z0 + 2 * STEP });
  t.ok(r.ok);
  for (let y = 10; y <= 14; y++) for (let x = 10; x <= 14; x++) { t.ok(M.isFlat(x, y)); t.eq(M.minZ(x, y), Z0 + 2 * STEP); }
  t.eq(T.level({ x: 12, y: 12, size: 5, z: Z0 + 2 * STEP }).cost, 0, 'already level: free no-op');
  allValid('level sharp');
  r = T.level({ x: 5, y: 5, size: 2, z: Z0 + 2 * STEP, mode: 'hill' });
  t.ok(r.ok); t.eq(M.minZ(5, 5), Z0 + 2 * STEP);
  allValid('level hill');

  // ---- fuzz: whatever the tools do, every tile stays a valid shape; and a
  // map shaped only by hill-mode operations never gets a cliff
  G.newGame({ seed: 9, mapSize: 20, generator: G.mapgen.flat, noMoney: true });
  const rng = G.makeRng(1234);
  let okOps = 0;
  for (let n = 0; n < 500; n++) {
    const a = { x: rng.int(20), y: rng.int(20), size: 1 + rng.int(5), delta: rng.chance(0.6) ? 1 : -1, mode: 'hill' };
    if (rng.chance(0.4)) a.corner = rng.int(4);
    r = rng.chance(0.15) ? T.level({ x: a.x, y: a.y, size: a.size, z: rng.int(12) * STEP, mode: 'hill' }) : T.adjust(a);
    if (r.ok) okOps++;
    if (n % 25 === 0 || cliffs()) { allValid('fuzz hill #' + n); t.eq(cliffs(), 0, 'hill op #' + n + ' made a cliff'); }
  }
  t.ok(okOps > 300, 'most hill operations succeed: ' + okOps);
  for (let n = 0; n < 700; n++) {
    const a = { x: rng.int(20), y: rng.int(20), size: 1 + rng.int(5), delta: rng.chance(0.5) ? 1 : -1, mode: rng.chance(0.5) ? 'hill' : 'sharp' };
    if (rng.chance(0.5)) a.corner = rng.int(4);
    const before = snapshot();
    r = rng.chance(0.2) ? T.level({ x: a.x, y: a.y, size: a.size, z: rng.int(14) * STEP, mode: a.mode }) : T.adjust(a);
    if (!r.ok && snapshot() !== before) t.fail('a failed operation changed the map (#' + n + ')');
    if (n % 20 === 0) allValid('fuzz mixed #' + n);
  }
  allValid('fuzz end');

  // ---- ownership and things in the way
  G.newGame({ seed: 4, mapSize: 24, generator: G.mapgen.flat });
  G.finance.setCash(5e7);
  M.setOwnershipRect(0, 0, 9, 23, C.OWN_FOR_SALE);
  t.eq(T.adjust({ x: 5, y: 5, delta: 1 }).err, 'err.notOwned');
  t.eq(T.adjust({ x: 9, y: 5, size: 3, delta: 1 }).err, 'err.notOwned', 'brush reaching outside the park');
  // sharp operations are all or nothing; a hill stops at land it may not move
  let before = snapshot();
  r = T.adjust({ x: 10, y: 5, size: 3, delta: 1 });
  t.eq(r.err, 'err.notOwned', 'a sharp brush reaching foreign land is refused'); t.eq(r.x, 9);
  t.eq(snapshot(), before, 'all or nothing');
  const foreign = () => JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((y) => M.corners(x, y))));
  const foreign0 = foreign();
  r = T.adjust({ x: 11, y: 5, delta: 2, mode: 'hill' });
  t.ok(r.ok, 'a hill beside foreign land is built as far as the park reaches');
  t.eq(M.minZ(11, 5), Z0 + 2 * STEP); t.ok(M.isFlat(11, 5));
  t.eq(foreign(), foreign0, 'foreign land is not touched');
  t.ok(r.stopped.length >= 3 && r.stopped.every((s) => s.x === 9 && s.err === 'err.notOwned'), 'the result names where it stopped: ' + JSON.stringify(r.stopped));
  t.ok(r.tiles.every((q) => q.x >= 10), 'only park tiles moved');
  t.eq(M.cornerZ(10, 5, 0), Z0 + STEP, 'the park side of the border rose'); t.eq(M.cornerZ(9, 5, 1), Z0, 'a cliff at the border');
  allValid('hill stopped at the border');
  t.eq(r.cost, r.steps * P.step);
  // a brush that lies half outside: the park half moves
  r = T.adjust({ x: 10, y: 14, size: 3, delta: 1, mode: 'hill' });
  t.ok(r.ok); t.eq(M.minZ(10, 14), Z0 + STEP); t.eq(M.minZ(11, 14), Z0 + STEP); t.eq(M.minZ(9, 14), Z0, 'the foreign brush tile stays');
  t.ok(T.adjust({ x: 10, y: 14, size: 3, delta: -1, mode: 'hill' }).ok);
  // nothing at all can move: the reason comes back
  r = T.adjust({ x: 5, y: 12, size: 3, delta: 1, mode: 'hill' });
  t.eq(r.err, 'err.notOwned'); t.ok(r.x !== undefined);
  r = T.level({ x: 4, y: 12, size: 1, z: Z0 + 2 * STEP, mode: 'hill' });
  t.eq(r.err, 'err.notOwned', 'level, hill: a blocked brush tile is the reason');
  // level with graded surroundings stops the same way
  r = T.level({ x: 11, y: 18, size: 1, z: Z0 + 3 * STEP, mode: 'hill' });
  t.ok(r.ok); t.eq(M.minZ(11, 18), Z0 + 3 * STEP); t.ok(r.stopped.length > 0); t.eq(foreign(), foreign0);
  allValid('level stopped at the border');
  for (let y = 0; y < M.H; y++) for (let x = 0; x < M.W; x++) M.setShape(x, y, Z0, 0, { force: true, ignoreOwnership: true });
  t.ok(snapshot() === before, 'flat again for the rest of the test');
  t.ok(T.adjust({ x: 5, y: 5, delta: 1 }, { free: true, ignoreOwnership: true }).ok, 'scenario setup may ignore ownership');
  M.registerElementType('t.thing', {
    category: 'scenery',
    remove: function (x, y, el, opts) { if (!opts.test) M.removeElement(x, y, el); return G.ok(-250); },
  });
  M.addElement(15, 15, { t: 't.thing', z: M.minZ(15, 15), top: M.minZ(15, 15) + 4 });
  t.eq(T.adjust({ x: 15, y: 15, delta: 1 }).err, 'err.terrainSupports');
  t.eq(T.adjust({ x: 16, y: 16, corner: 0, delta: 1 }).err, 'err.terrainSupports', 'a welded corner under a thing');
  t.eq(T.level({ x: 15, y: 14, size: 3, z: 0 }).err, 'err.terrainSupports');
  t.eq(T.adjust({ x: 15, y: 15, delta: 1, mode: 'hill' }).err, 'err.terrainSupports', 'hill: the tile itself may not move');
  // a hill next to the thing: the land under it stays, the hill is built around it
  r = T.adjust({ x: 15, y: 13, delta: 2, mode: 'hill' });
  t.ok(r.ok); t.eq(M.minZ(15, 13), Z0 + 2 * STEP); t.ok(M.isFlat(15, 15) && M.minZ(15, 15) === Z0, 'the land under the thing did not move');
  t.ok(r.stopped.some((s) => s.x === 15 && s.y === 15 && s.err === 'err.terrainSupports'));
  allValid('hill around a thing');
  for (let y = 0; y < M.H; y++) for (let x = 0; x < M.W; x++) M.setShape(x, y, Z0, 0, { force: true, ignoreOwnership: true });
  t.ok(T.adjust({ x: 17, y: 17, delta: 1 }).ok);

  // ---- water: only in hollows, never above its surroundings
  const wet = () => { let n = 0; for (let i = 0; i < M.W * M.H; i++) if (M.water[i] > M.base[i]) n++; return n; };
  // no water body may stand above a neighbour's ground or lower water
  function contained(label) {
    for (let y = 0; y < M.H; y++) for (let x = 0; x < M.W; x++) {
      const wl = M.waterZ(x, y);
      if (!wl) continue;
      for (let d = 0; d < 4; d++) {
        if (Math.min(M.cornerZ(x, y, d), M.cornerZ(x, y, (d + 1) & 3)) >= wl) continue;
        const nx = x + G.DX[d], ny = y + G.DY[d];
        if (!M.inBounds(nx, ny) || M.waterZ(nx, ny) >= wl) continue;
        const e = (d + 2) & 3;
        if (Math.min(M.cornerZ(nx, ny, e), M.cornerZ(nx, ny, (e + 1) & 3)) < wl) t.fail(label + ': water at ' + x + ',' + y + ' (level ' + wl + ') stands above ' + nx + ',' + ny);
      }
    }
    t.ok(true);
  }
  t.eq(T.setWater({ x: 20, y: 20, delta: -1 }).err, 'terrain.err.nothing');
  before = snapshot();
  r = T.setWater({ x: 20, y: 20, delta: 1 });
  t.eq(r.err, 'terrain.err.spill', 'a flat lawn holds no water'); t.eq(r.x, 20);
  t.eq(T.setWater({ x: 20, y: 20, size: 5, delta: 2 }).err, 'terrain.err.spill');
  t.eq(T.setWater({ x: 20, y: 20, level: Z0 + 1 }).err, 'terrain.err.spill', 'nor with an explicit level');
  t.eq(snapshot(), before); t.eq(wet(), 0);
  T.adjust({ x: 20, y: 20, size: 3, delta: -2 });
  cash = G.finance.cash();
  r = T.setWater({ x: 20, y: 20, size: 3, delta: 1 });
  t.ok(r.ok); t.eq(r.level, Z0 - 2 * STEP + 1); t.eq(r.tiles.length, 9); t.eq(r.cost, 9 * P.water); t.eq(r.from, 0);
  t.eq(G.finance.cash(), cash - 9 * P.water);
  t.eq(M.waterZ(20, 20), Z0 - 2 * STEP + 1);
  r = T.setWater({ x: 20, y: 20, size: 5, delta: 1 });
  t.ok(r.ok); t.eq(r.level, Z0 - 1); t.eq(r.tiles.length, 9, 'the higher rim stays dry'); t.eq(M.waterZ(18, 18), 0);
  contained('pond');
  // one tile of the pond is enough: the whole body follows
  r = T.setWater({ x: 19, y: 19, delta: -1 });
  t.ok(r.ok); t.eq(r.tiles.length, 9, 'lowering takes the whole pond'); t.eq(M.waterZ(21, 21), Z0 - 3); t.eq(r.from, Z0 - 1);
  r = T.setWater({ x: 21, y: 21, delta: 1 });
  t.ok(r.ok); t.eq(r.tiles.length, 9, 'and so does raising'); t.eq(M.waterZ(19, 19), Z0 - 1);
  r = T.setWater({ x: 20, y: 20, delta: 1 });
  t.eq(r.err, 'terrain.err.spill', 'a full pond does not rise over its banks'); t.eq(wet(), 9);
  t.ok(T.setWater({ x: 20, y: 20, level: Z0 }).ok, 'an explicit level may fill it to the brim'); t.eq(M.waterZ(20, 20), Z0);
  contained('brim');
  t.ok(T.setWater({ x: 20, y: 20, level: Z0 - 1 }).ok); t.eq(wet(), 9, 'and back');
  // a hill-mode hollow has sloping shores: the water lies against them
  T.adjust({ x: 12, y: 20, size: 2, delta: -2, mode: 'hill' });
  r = T.setWater({ x: 12, y: 20, delta: 1 });
  t.ok(r.ok); t.eq(r.tiles.length, 16, 'the floor of the hollow and the foot of the slopes around it'); contained('hollow 1');
  t.ok(r.tiles.some((q) => q.x < 12 || q.x > 13 || q.y < 20 || q.y > 21), 'outside the brush too');
  r = T.setWater({ x: 12, y: 20, delta: 1 });
  t.ok(r.ok); t.ok(r.tiles.length > 16, 'the next step reaches the upper slopes: ' + r.tiles.length); contained('hollow 2');
  r = T.setWater({ x: 12, y: 20, level: 0 });
  t.ok(r.ok); t.eq(wet(), 9, 'drained to the last shore tile');
  // two pits with a bank between them are two bodies
  for (let y = 16; y < M.H; y++) for (let x = 10; x < 17; x++) M.setShape(x, y, Z0, 0, { force: true });      // fill the hollow in
  T.adjust({ x: 12, y: 12, delta: -1 }); T.adjust({ x: 14, y: 12, delta: -1 });
  t.ok(T.setWater({ x: 12, y: 12, delta: 1 }).ok);
  t.eq(M.waterZ(12, 12), Z0 - 1); t.eq(M.waterZ(14, 12), 0, 'the bank holds');
  t.ok(T.setWater({ x: 14, y: 12, delta: 1 }).ok);
  t.ok(T.setWater({ x: 12, y: 12, level: 0 }).ok);
  t.eq(M.waterZ(12, 12), 0); t.eq(M.waterZ(14, 12), Z0 - 1, 'draining one leaves the other');
  // dig the bank away: the water of the full pit runs into the trench and on into the empty pit
  r = T.adjust({ x: 13, y: 12, delta: -1 }, { test: true });
  t.ok(r.ok); t.deepEq(r.flood.map((q) => [q.x, q.y, q.level]).sort(), [[12, 12, Z0 - 1], [13, 12, Z0 - 1]], 'the preview says where water will flow');
  t.eq(M.waterZ(13, 12), 0, 'test mode floods nothing');
  cash = G.finance.cash();
  r = T.adjust({ x: 13, y: 12, delta: -1 });
  t.ok(r.ok); t.eq(G.finance.cash(), cash - 4 * P.step, 'the water that follows is free');
  t.eq(M.waterZ(12, 12), Z0 - 1); t.eq(M.waterZ(13, 12), Z0 - 1); t.eq(M.waterZ(14, 12), Z0 - 1);
  contained('trench');
  // land raised out of the water is dry for good: digging it again lets the pond back in, not a ghost of old water
  t.ok(T.adjust({ x: 13, y: 12, delta: 2 }).ok);
  t.eq(G.state.map.water[12 * M.W + 13], 0, 'no hidden water under raised land');
  t.ok(T.setWater({ x: 12, y: 12, level: 0 }).ok); t.eq(M.waterZ(14, 12), Z0 - 1, 'two bodies again');
  t.ok(T.adjust({ x: 13, y: 12, delta: -1 }).ok);
  t.eq(M.waterZ(13, 12), 0, 'level with the bank: dry');
  r = T.setWater({ x: 14, y: 12, level: 0 });
  t.eq(r.tiles.length, 1);
  contained('two pits');
  // something on the shore: the flood is refused there
  T.adjust({ x: 16, y: 20, delta: -1 });
  M.addElement(16, 20, { t: 't.thing', z: Z0 - STEP, top: Z0 - STEP + 4 });
  r = T.setWater({ x: 16, y: 20, delta: 1 });
  t.eq(r.err, 'err.obstructed'); t.eq(r.x, 16); t.eq(r.y, 20);
  M.removeElement(16, 20, M.elementsAt(16, 20)[0]);
  // water that reaches beyond the park cannot be changed from inside
  t.eq(T.setWater({ x: 3, y: 20, delta: 1 }).err, 'err.notOwned');
  T.adjust({ x: 9, y: 22, size: 3, delta: -2 }, { free: true, ignoreOwnership: true });       // a pit across the border: x 8..12
  T.adjust({ x: 11, y: 22, size: 3, delta: -2 }, { free: true, ignoreOwnership: true });
  t.ok(T.setWater({ x: 10, y: 22, size: 5, delta: 1 }, { free: true, ignoreOwnership: true }).ok);
  t.eq(M.waterZ(8, 22), Z0 - 3); t.eq(M.waterZ(12, 22), Z0 - 3);
  r = T.setWater({ x: 12, y: 22, delta: -1 });
  t.eq(r.err, 'terrain.err.waterBeyond'); t.ok(r.x <= 9);
  r = T.setWater({ x: 12, y: 22, delta: 1 });
  t.eq(r.err, 'terrain.err.waterBeyond', 'nor raised');
  // cut it off with a bank and the park's part can go
  for (const y of [21, 22, 23]) t.ok(T.adjust({ x: 10, y, delta: 2 }).ok);
  r = T.setWater({ x: 12, y: 22, delta: 1 });
  t.ok(r.ok); t.eq(r.tiles.length, 6); t.eq(M.waterZ(11, 21), Z0 - 1); t.eq(M.waterZ(9, 22), Z0 - 3, 'the foreign half keeps its level');
  r = T.setWater({ x: 12, y: 22, level: 0 });
  t.ok(r.ok); t.eq(M.waterZ(11, 22), 0); t.eq(M.waterZ(9, 22), Z0 - 3);
  contained('border pond');
  t.ok(T.setWater({ x: 20, y: 20, size: 3, level: 0 }).ok);
  t.eq(M.waterZ(20, 20), 0);
  // a pond above low land: its bank cannot be dug away
  {
    G.newGame({ seed: 4, mapSize: 24, generator: G.mapgen.flat, noMoney: true });
    for (let y = 0; y < 12; y++) for (let x = 0; x < 24; x++) M.setShape(x, y, Z0 - 2 * STEP, 0, { force: true });      // a low plain in the north
    t.ok(T.adjust({ x: 12, y: 15, size: 3, delta: -1 }).ok);
    t.ok(T.setWater({ x: 12, y: 15, delta: 1 }).ok); t.eq(M.waterZ(12, 14), Z0 - 1);
    t.ok(T.adjust({ x: 12, y: 13, delta: -1 }).ok, 'towards the plain: the pond grows');
    t.eq(M.waterZ(12, 13), Z0 - 1);
    const b4 = snapshot();
    r = T.adjust({ x: 12, y: 12, delta: -1 });
    t.eq(r.err, 'terrain.err.breach', 'the last tile of the bank stays'); t.eq(r.x, 12); t.eq(r.y, 12);
    t.eq(T.adjust({ x: 12, y: 12, size: 3, delta: -2, mode: 'hill' }).err, 'terrain.err.breach');
    t.eq(T.level({ x: 12, y: 12, size: 1, z: Z0 - 2 * STEP }).err, 'terrain.err.breach');
    t.eq(snapshot(), b4, 'nothing changed');
    // water that would follow the dig onto something that stands lower is refused there
    {
      M.setShape(15, 16, Z0 - STEP, 0, { force: true });                 // a low tile east of the pond, behind a bank at x = 14
      M.addElement(15, 16, { t: 't.thing', z: Z0 - STEP, top: Z0 - STEP + 4 });
      const b5 = snapshot();
      r = T.adjust({ x: 14, y: 16, delta: -1 });
      t.eq(r.err, 'err.obstructed', 'the pond would drown the thing'); t.eq(r.x, 15); t.eq(r.y, 16);
      t.eq(snapshot(), b5);
      M.removeElement(15, 16, M.elementsAt(15, 16)[0]);
      r = T.adjust({ x: 14, y: 16, delta: -1 });
      t.ok(r.ok); t.eq(M.waterZ(14, 16), Z0 - 1); t.eq(M.waterZ(15, 16), Z0 - 1, 'with the thing gone the water runs on');
    }
    // deepening the pond or building in it is fine
    t.ok(T.adjust({ x: 12, y: 15, delta: -1 }).ok); t.eq(M.waterZ(12, 15), Z0 - 1);
    t.ok(T.adjust({ x: 12, y: 15, delta: 3 }).ok); t.eq(M.waterZ(12, 15), 0, 'an island');
    contained('pond above a plain');
    // fuzz: whatever land and water tools do, water stays contained
    const rng2 = G.makeRng(77);
    for (let n = 0; n < 600; n++) {
      const a = { x: rng2.int(24), y: 12 + rng2.int(12), size: 1 + rng2.int(4), delta: rng2.chance(0.5) ? 1 : -1 };
      const k = rng2.int(5);
      if (k === 0) T.setWater(a);
      else if (k === 1) T.level({ x: a.x, y: a.y, size: a.size, z: Z0 + (rng2.int(5) - 3) * STEP, mode: rng2.chance(0.5) ? 'hill' : 'sharp' });
      else { a.mode = rng2.chance(0.5) ? 'hill' : 'sharp'; if (rng2.chance(0.3)) a.corner = rng2.int(4); T.adjust(a); }
      if (n % 40 === 0) { contained('water fuzz #' + n); allValid('water fuzz #' + n); }
    }
    contained('water fuzz end');
    t.ok(wet() > 0, 'the fuzz left some water: ' + wet());
    G.newGame({ seed: 4, mapSize: 24, generator: G.mapgen.flat });
    G.finance.setCash(5e7);
    M.setOwnershipRect(0, 0, 9, 23, C.OWN_FOR_SALE);
    M.addElement(15, 15, { t: 't.thing', z: M.minZ(15, 15), top: M.minZ(15, 15) + 4 });
  }

  // ---- paint
  cash = G.finance.cash();
  r = T.paint({ x: 12, y: 3, size: 3, surface: M.SURF.SAND });
  t.ok(r.ok); t.eq(r.changed, 9); t.eq(r.cost, 9 * P.surface); t.eq(M.surf[3 * M.W + 12], M.SURF.SAND);
  t.eq(T.paint({ x: 12, y: 3, size: 3, surface: M.SURF.SAND }).cost, 0, 'repainting is free');
  r = T.paint({ x0: 8, y0: 3, x1: 11, y1: 3, surface: M.SURF.ROCK, edge: M.EDGE.BRICK });
  t.eq(r.changed, 2, 'foreign tiles are skipped'); t.eq(r.cost, 2 * (P.surface + P.edge));
  t.eq(M.surf[3 * M.W + 9], M.SURF.GRASS); t.eq(M.edge[3 * M.W + 10], M.EDGE.BRICK);
  t.eq(T.paint({ x: 3, y: 3, surface: M.SURF.SAND }).err, 'err.notOwned');
  t.eq(T.paint({ x: 12, y: 3, surface: 99 }).err, 'err.badValue');

  // ---- land purchase
  t.eq(T.landPrice(), P.land);
  cash = G.finance.cash();
  r = T.buyLand({ x0: 8, y0: 0, x1: 10, y1: 1 });
  t.ok(r.ok); t.eq(r.changed, 4, 'two of the six tiles were already owned'); t.eq(r.cost, 4 * P.land);
  t.eq(G.finance.cash(), cash - 4 * P.land); t.eq(G.finance.current().v.land, -4 * P.land);
  t.ok(M.isOwned(8, 0)); t.ok(!M.isOwned(7, 0));
  t.eq(T.buyLand({ x: 12, y: 12 }).err, 'terrain.err.owned');
  M.setOwnership(2, 2, C.OWN_NONE);
  t.eq(T.buyLand({ x: 2, y: 2 }).err, 'terrain.err.notForSale');
  G.finance.setCash(100);
  t.eq(T.buyLand({ x: 3, y: 3 }).err, 'err.noMoney');
  G.finance.setCash(1000000);

  // ---- bulldozer: goes through the type's remove hook, books one refund
  M.addElement(16, 15, { t: 't.thing', z: M.minZ(16, 15), top: M.minZ(16, 15) + 4, id: 77 });
  M.addElement(16, 16, { t: 't.thing', z: M.minZ(16, 16), top: M.minZ(16, 16) + 4, id: 77 });
  cash = G.finance.cash();
  r = T.clear({ x0: 14, y0: 14, x1: 17, y1: 17 }, { test: true });
  t.ok(r.ok); t.eq(r.count, 2, 'parts sharing an id count once'); t.eq(r.cost, -500);
  t.ok(T.clear({ x0: 17, y0: 17, x1: 14, y1: 14 }).ok);
  t.eq(G.finance.cash(), cash + 500);
  t.eq(M.elementsAt(15, 15).length, 0);
  t.eq(T.clear({ x0: 14, y0: 14, x1: 15, y1: 15 }).err, 'err.nothingHere');
  t.eq(T.clear({ x0: 14, y0: 14, x1: 17, y1: 17, cats: ['path'] }).err, 'err.nothingHere', 'other categories are left alone');
  // paths and path furniture are an option; one refund for the lot
  {
    const Pt = G.paths, FREE = { free: true };
    for (let x = 12; x <= 16; x++) t.ok(Pt.place({ x, y: 6, style: 'tarmac' }, FREE).ok);
    t.ok(Pt.place({ x: 13, y: 7, style: 'queueBlue' }, FREE).ok);
    t.ok(Pt.placeItem({ x: 13, y: 6, item: 'bench' }, FREE).ok); t.ok(Pt.placeItem({ x: 15, y: 6, item: 'bin' }, FREE).ok);
    t.ok(G.scenery.place({ id: 'tree.oak', x: 14, y: 7 }, FREE).ok);
    const area = { x0: 11, y0: 5, x1: 17, y1: 8 };
    const one = (a) => T.clear(Object.assign({}, area, a), { test: true });
    const tree = one({}), items = one({ cats: [], items: true }), paths = one({ cats: ['path'] }), all = one({ cats: ['scenery', 'path'], items: true });
    t.eq(tree.count, 1, 'by default only scenery'); t.deepEq(tree.parts, { scenery: 1 });
    t.eq(items.count, 2); t.deepEq(items.parts, { item: 2 }); t.ok(items.cost < 0);
    t.eq(items.cost, Pt.removeItem({ x: 13, y: 6 }, { test: true }).cost + Pt.removeItem({ x: 15, y: 6 }, { test: true }).cost);
    t.eq(paths.count, 6); t.deepEq(paths.parts, { path: 6 });
    t.ok(paths.cost < items.cost, 'a path goes with what stands on it: ' + paths.cost + ' against ' + items.cost);
    t.eq(all.count, 7); t.eq(all.cost, tree.cost + paths.cost, 'one total');
    t.eq(one({ cats: [] }).err, 'terrain.err.noKind', 'nothing chosen');
    cash = G.finance.cash();
    t.ok(T.clear(Object.assign({}, area, { cats: [], items: true })).ok);
    t.eq(G.finance.cash(), cash - items.cost); t.eq(Pt.itemAt(13, 6), null); t.ok(Pt.at(13, 6), 'the path stays');
    t.eq(one({ cats: [], items: true }).err, 'err.nothingHere');
    cash = G.finance.cash();
    r = T.clear(Object.assign({}, area, { cats: ['scenery', 'path'], items: true }));
    t.ok(r.ok); t.eq(r.count, 7); t.ok(!Pt.at(13, 6) && !Pt.at(13, 7) && !G.scenery.totals().count);
    t.eq(G.finance.cash(), cash - r.cost);
    // the park gate is not for the bulldozer
    const g = Pt.installEntrance({ x: 9, y: 2, dir: 1 });
    t.ok(g.ok);
    r = T.clear({ x0: 0, y0: 2, x1: 14, y1: 2, cats: ['path'] });
    t.ok(r.ok && r.count >= 1, 'the stub inside the park goes'); t.ok(Pt.at(9, 2) && Pt.at(9, 2).gate, 'the gate stays'); t.ok(Pt.at(5, 2), 'and so does the road outside');
  }

  // ---- scenario land price, save round trip
  G.newGame({ seed: 1, mapSize: 16, scenario: { landPrice: 12345, generator: G.mapgen.flat } });
  t.eq(T.landPrice(), 12345);
  t.ok(G.save.load(G.save.serialize()).ok);
  t.eq(T.landPrice(), 12345);

  // ---- land gets dearer as the park grows
  {
    // 40 x 40 map: the park owns the west half (800 tiles), the east half is for sale
    G.newGame({ seed: 1, mapSize: 40, scenario: { landPrice: 10000, cash: 100000000, entrance: 'none', generator: (st) => {
      M.create(st, 40, 40, { base: 6, own: C.OWN_OWNED });
      for (let y = 0; y < 40; y++) for (let x = 20; x < 40; x++) st.map.own[y * 40 + x] = C.OWN_FOR_SALE;
    } } });
    t.eq(G.state.terrain.area0, 800, 'the starting area is recorded'); t.eq(G.state.terrain.bought, 0);
    t.eq(T.landPrice(), 10000, 'the first tile costs the base price'); t.eq(T.landBasePrice(), 10000); t.eq(T.landRise(), 0);
    t.eq(T.landCost(1), 10000); t.eq(T.landCost(0), 0);
    // one tile raises the next by 2 / 800 of the base price, booked in steps of $5
    const price = (k) => 10000 + Math.round(10000 * 2 * k / 800 / 500) * 500;
    let sum = 0;
    for (let k = 0; k < 200; k++) sum += price(k);
    t.eq(T.landCost(200), sum);
    t.ok(sum > 200 * 10000 * 1.2 && sum < 200 * 10000 * 1.3, '200 tiles on 800 cost about a quarter more than the flat price: ' + sum);
    // shown before buying: the total, the first and the last tile
    r = T.buyLand({ x0: 20, y0: 0, x1: 29, y1: 19 }, { test: true });
    t.ok(r.ok); t.eq(r.changed, 200); t.eq(r.cost, sum); t.eq(r.first, 10000); t.eq(r.last, price(199));
    t.eq(G.state.terrain.bought, 0, 'a test buys nothing');
    // one big purchase costs what many small ones cost
    const c0 = G.finance.cash();
    for (let y = 0; y < 20; y++) t.ok(T.buyLand({ x0: 20, y0: y, x1: 29, y1: y }).ok);
    t.eq(c0 - G.finance.cash(), sum, 'twenty rows of ten = one block of 200');
    t.eq(G.state.terrain.bought, 200); t.eq(T.landPrice(), price(200)); t.near(T.landRise(), 0.5, 1e-9);
    // grown by half its starting area: the price has doubled
    t.ok(T.buyLand({ x0: 20, y0: 20, x1: 29, y1: 39 }).ok);
    t.eq(G.state.terrain.bought, 400); t.eq(T.landPrice(), 20000, 'half as large again: twice the price');
    // the count survives a save
    const txt = G.save.serialize();
    t.ok(G.save.load(txt).ok);
    t.eq(G.state.terrain.bought, 400); t.eq(G.state.terrain.area0, 800); t.eq(T.landPrice(), 20000);
    // a save from before the rule: the park as it stands is the start
    const old = JSON.parse(txt);
    old.state.terrain = { landPrice: 10000 };
    t.ok(G.save.load(JSON.stringify(old)).ok);
    t.eq(G.state.terrain.bought, 0); t.eq(G.state.terrain.area0, 1200); t.eq(T.landPrice(), 10000);
    // small parks are measured against 400 tiles, so a first field does not double the price
    G.newGame({ seed: 1, mapSize: 16, scenario: { landPrice: 10000, cash: 100000000, entrance: 'none', generator: (st) => {
      M.create(st, 16, 16, { base: 6, own: C.OWN_FOR_SALE });
      for (let i = 0; i < 16; i++) st.map.own[i] = C.OWN_OWNED;
    } } });
    t.eq(G.state.terrain.area0, 16);
    t.ok(T.buyLand({ x0: 0, y0: 1, x1: 15, y1: 5 }).ok);
    t.eq(T.landPrice(), 10000 + Math.round(10000 * 2 * 80 / 400 / 500) * 500);
  }

  // ---- generators: deterministic, valid, distinct
  t.ok(G.mapgen.STYLES.length >= 8);
  const G2 = t.fresh();
  const seen = {};
  const sig = (m) => { const s = JSON.stringify([m.w, m.h, m.base, m.slope, m.water, m.surf, m.edge, m.own]); let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return s.length + ':' + h; };
  for (const style of G.mapgen.STYLES) {
    const gen = { style, seed: 21, size: 40 };
    const info = G.mapgen.generate(G.state, gen), a = sig(G.state.map);
    G.mapgen.generate(G.state, { style, seed: 22, size: 40 });
    t.ne(sig(G.state.map), a, style + ': seed changes the map');
    G.mapgen.generator({ style })(G.state, { seed: 21, mapSize: 40 });
    t.eq(sig(G.state.map), a, style + ': generator() takes seed and size from the scenario');
    const s2 = {};
    G2.mapgen.generate(s2, gen);
    t.eq(sig(s2.map), a, style + ': deterministic across sims');
    t.ok(!seen[a], style + ': differs from the other styles');
    seen[a] = true;
    allValid('mapgen ' + style);
    t.eq(info.style, style); t.eq(info.size, 40);
    let owned = 0, sale = 0, wet = 0;
    for (let i = 0; i < 1600; i++) { if (M.own[i] === 1) owned++; if (M.own[i] === 2) sale++; if (M.water[i] > M.base[i]) wet++; }
    t.eq(owned, 24 * 24, style + ': owned rectangle'); t.ok(sale > 0);
    t.ok(M.isFlat(info.plaza.x, info.plaza.y) && !M.waterZ(info.plaza.x, info.plaza.y), style + ': plaza flat and dry');
    t.eq(M.minZ(info.plaza.x, info.plaza.y), info.groundZ);
    for (let y = info.plaza.y; y < 40; y++) t.ok(!M.waterZ(info.plaza.x, y), style + ': dry approach');
    if (style === 'island' || style === 'lakeland') t.ok(wet > 300, style + ' has water: ' + wet);
    // the start field: flat dry park land at ground level, north of the plaza
    const f = info.field;
    t.ok(f && f.x1 - f.x0 + 1 >= 12 && f.y1 - f.y0 + 1 >= 9, style + ': start field ' + JSON.stringify(f));
    t.ok(info.plaza.x >= f.x0 && info.plaza.x <= f.x1 && f.y1 >= info.plaza.y - 1);
    for (let y = f.y0; y <= f.y1; y++) for (let x = f.x0; x <= f.x1; x++) {
      if (!M.isFlat(x, y) || M.minZ(x, y) !== info.groundZ || M.waterZ(x, y) || !M.isOwned(x, y)) t.fail(style + ': start field tile ' + x + ',' + y + ' is not buildable');
    }
  }
  // full-size maps get the full field, whatever the relief; an explicit round plaza still works
  for (const [style, size, relief] of [['hills', 64, 1.7], ['island', 72, 0.9], ['coast', 64, 0.8], ['lakeland', 96, 1], ['river', 48, 1.2]]) {
    const info = G.mapgen.generate(G.state, { style, seed: 3, size, relief }), f = info.field;
    t.ok(f.x1 - f.x0 + 1 >= (size < 56 ? 16 : G.mapgen.FIELD_W - 2) && f.y1 - f.y0 + 1 >= (size < 56 ? 10 : G.mapgen.FIELD_D - 2), style + ' ' + size + ': ' + JSON.stringify(f));
    for (let y = f.y0; y <= f.y1; y++) for (let x = f.x0; x <= f.x1; x++) {
      if (!M.isFlat(x, y) || M.minZ(x, y) !== info.groundZ || M.waterZ(x, y) || !M.isOwned(x, y)) t.fail(style + ' ' + size + ': start field tile ' + x + ',' + y + ' is not buildable');
    }
    allValid('field ' + style);
  }
  r = G.mapgen.generate(G.state, { style: 'hills', seed: 5, size: 64, plaza: { x: 0.5, y: 0.68, r: 0.24 } });
  t.ok(r.field.x1 - r.field.x0 >= 8);
  for (let y = r.field.y0; y <= r.field.y1; y++) for (let x = r.field.x0; x <= r.field.x1; x++) t.ok(M.isFlat(x, y) && M.minZ(x, y) === r.groundZ && !M.waterZ(x, y));
  r = G.mapgen.generate(G.state, { style: 'plains', seed: 5, size: 64, plaza: { x: 0.4, y: 0.7, w: 9, d: 6 } });
  t.ok(r.field.x1 - r.field.x0 + 1 <= 9 && r.field.y1 - r.field.y0 + 1 <= 6, 'plaza.w / plaza.d: ' + JSON.stringify(r.field));
  // the classic sandbox map: a field in the middle of the north side, and the gate goes there
  for (const size of [32, 48, 64, 80, 96]) {
    for (const seed of [1, 7, 23, 99]) {
      G.newGame({ seed, mapSize: size, sandbox: true });
      const f = G.mapgen.sandboxField(size), e = G.paths.entrances()[0];
      const tag = 'classic ' + size + ' seed ' + seed;
      for (let y = f.y0; y <= f.y1; y++) for (let x = f.x0; x <= f.x1; x++) {
        if (!M.isFlat(x, y) || M.minZ(x, y) !== 6 || M.waterZ(x, y) || !M.isOwned(x, y)) t.fail(tag + ': start field tile ' + x + ',' + y + ' is not buildable');
      }
      t.ok(e && e.dir === 2 && e.y === f.y0 - 1 && e.x >= f.x0 + 3 && e.x <= f.x1 - 3, tag + ': the gate stands at the field, looking south: ' + JSON.stringify(e));
      allValid(tag);
    }
  }
  r = G.mapgen.generate(G.state, { style: 'hills', seed: 5, size: 32, relief: 0, water: 0, owned: 'all', forSale: 0, plaza: false });
  t.eq(r.plaza, null);
  for (let i = 0; i < 32 * 32; i++) { if (M.slope[i] || M.water[i] || M.own[i] !== 1) t.fail('relief 0 / water 0 / owned all not honoured at ' + i); }
  // the styles ported from Lift Hill Tycoon keep their character over seeds
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    let info = G.mapgen.generate(G.state, { style: 'canyon', seed, size: 64 }), floor = 0, wall = 0, red = 0;
    for (let y = 1; y < 63; y++) for (let x = 1; x < 63; x++) {
      const i = y * 64 + x;
      if (M.surf[i] === M.SURF.REDSOIL) red++;
      if (M.base[i] === info.groundZ && !M.slope[i] && M.minZ(x - 1, y) >= info.groundZ + 6) { floor++; if (M.edge[i - 1] === M.EDGE.ROCK) wall++; }
    }
    t.ok(floor >= 20 && wall === floor, 'canyon ' + seed + ': a gorge with rock walls, ' + floor + ' floor tiles at its west wall');
    t.ok(red > 64 * 64 / 4, 'canyon ' + seed + ': a red plateau: ' + red);
    info = G.mapgen.generate(G.state, { style: 'desert', seed, size: 64 });
    let sand = 0, butte = 0;
    for (let i = 0; i < 64 * 64; i++) {
      if (M.surf[i] === M.SURF.SAND) sand++;
      if (!M.slope[i] && M.base[i] >= info.groundZ + 6 && (M.surf[i] === M.SURF.REDSOIL || M.surf[i] === M.SURF.ROCK)) butte++;
    }
    t.ok(sand > 64 * 64 / 2, 'desert ' + seed + ': mostly sand: ' + sand);
    t.ok(butte >= 15, 'desert ' + seed + ': flat-topped buttes: ' + butte);
    info = G.mapgen.generate(G.state, { style: 'valley', seed, size: 64 });
    const mid = info.plaza.x, rowZ = (x) => { let z = 0; for (let y = 4; y < 20; y++) z += M.base[y * 64 + x]; return z / 16; };
    t.ok(rowZ(2) > rowZ(mid) + 16 && rowZ(61) > rowZ(mid) + 16, 'valley ' + seed + ': steep sides east and west of the way in');
    let wet = 0;
    for (let i = 0; i < 64 * 64; i++) if (M.water[i] > M.base[i]) wet++;
    t.ok(wet > 40, 'valley ' + seed + ': a stream: ' + wet);
  }
  const plan = G.mapgen.plan({ style: 'mesa', flora: 0 });
  G.newGame({ seed: 8, mapSize: 32, scenario: { generator: plan.generator, setup: plan.setup } });
  t.eq(plan.info.style, 'mesa');
  allValid('plan');
}
