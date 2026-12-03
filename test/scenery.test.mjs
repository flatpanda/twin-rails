// Scenery: catalogue, placement rules, removal and refunds, bulldozer,
// score cache, gardens, scatter determinism, save round trip.
export default async function (G, t) {
  const M = G.map, SC = G.scenery, T = G.terrain, C = G.C;
  const def = (id) => G.content.get('scenery', id);
  const newFlat = (size) => {
    G.newGame({ seed: 2, mapSize: size || 24, generator: G.mapgen.flat });
    G.finance.setCash(5e7);
  };
  // Research and weather belong to other modules: pin them for this test.
  G.content.available = () => true;
  if (!G.weather) G.weather = {};
  G.weather.get = () => ({ kind: 'sunny', rain: 0, temp: 20 });
  newFlat();
  const Z = M.minZ(5, 5);

  // ---- catalogue
  const all = SC.list();
  t.ok(all.length >= 95, 'at least 95 pieces: ' + all.length);
  t.ok(SC.list('tree').length >= 10, 'ten tree species');
  t.ok(SC.list('wall').length >= 6);
  const ids = {};
  for (const d of all) {
    t.ok(!ids[d.id], 'unique id ' + d.id); ids[d.id] = 1;
    t.ok(SC.CATS.includes(d.cat), d.id + ' category');
    t.ok(['tile', 'quad', 'wall', 'big'].includes(d.place), d.id + ' place');
    t.ok(d.cost > 0 && d.h > 0 && d.score > 0, d.id + ' numbers');
    for (const lang of ['en', 'zh']) {
      G.i18n.setLang(lang);
      t.ne(G.t(d.nameKey), d.nameKey, d.id + ' name in ' + lang);
    }
    // (up to 3 x 3 until the landmarks came: the Palm House is 4 x 3, drawn through the same column strips as a ride of that size)
    if (d.place === 'big') t.ok(d.w >= 2 && d.d >= 2 && d.w <= 4 && d.d <= 3, d.id + ' footprint');
    if (d.research) { t.eq(d.research.category, 'scenery'); t.ok(d.research.tier > 0); }
    // a piece that comes with another is not an invention of its own: the lead piece is, or is free
    if (d.unlock) {
      const lead = def(d.unlock);
      t.ok(lead && !lead.unlock && !d.research, d.id + ' comes with ' + d.unlock);
      if (d.set) t.eq(lead.set, d.set, d.id + ': the lead piece is of the same set');
    }
    if (d.water) t.ok(d.place === 'tile' || d.place === 'quad', d.id + ': water pieces are single pieces');
  }
  G.i18n.setLang('en');
  // B's four sets; the stage-3 sets (6 pieces, 2 inventions each) are checked
  // in scenery-more.test.mjs.
  for (const set of ['gear', 'reef', 'story', 'star']) {
    const s = all.filter((d) => d.set === set);
    t.ok(s.some((d) => d.place === 'big') && s.some((d) => d.place !== 'big'), set + ' has small and large pieces');
    t.ok(s.every((d) => d.research || d.unlock), set + ' is researched');
    // enough for a themed corner: a fence, a gateway to walk through, ground cover, something tall, a centre piece
    t.ok(s.length >= 8, set + ' has eight pieces or more: ' + s.length);
    t.ok(s.some((d) => d.place === 'wall' && d.h <= 4), set + ': a wall or fence');
    t.ok(s.some((d) => d.place === 'wall' && d.h >= 8), set + ': a gate or arch');
    t.ok(s.some((d) => d.place === 'tile' && d.flat && d.h <= 2), set + ': ground cover');
    t.ok(s.some((d) => d.place === 'tile' && d.h >= 7), set + ': a roof or tower piece');
    t.ok(s.some((d) => d.place === 'big' && d.w === 2 && d.d === 2), set + ': a centre piece');
    t.eq(s.filter((d) => d.research).length, 4, set + ': four inventions, as before the set grew');
    t.ne(G.t('scenery.set.' + set), 'scenery.set.' + set);
  }
  t.ok(!def('tree.oak').research && !def('hedge.low').research && !def('bed.tulip').research, 'basics need no research');
  // the research pool is what it was: 25 pieces of scenery, the new ones ride along
  t.eq(all.filter((d) => d.research && d.research.tier < 7).length, 25, 'no new inventions before tier 7');
  t.eq(all.filter((d) => d.research && d.research.tier === 7).length, 8, 'the P-SCENERY inventions sit in tier 7');
  t.ok(SC.CATS.includes('water') && SC.list('water').length >= 9, 'fountains and lake pieces have a tab of their own');
  t.ok(SC.list('wall').length >= 12 && SC.list('plant').length >= 10 && SC.list('ornament').length >= 12);

  // ---- whole-tile piece
  let cash = G.finance.cash();
  let r = SC.place({ id: 'tree.oak', x: 5, y: 5 }, { test: true });
  t.ok(r.ok); t.eq(r.cost, def('tree.oak').cost); t.eq(M.elementsAt(5, 5).length, 0); t.eq(G.finance.cash(), cash);
  r = SC.place({ id: 'tree.oak', x: 5, y: 5 });
  t.ok(r.ok); t.eq(G.finance.cash(), cash - 3500);
  t.deepEq(r.el, { t: 'scenery', z: Z, top: Z + 12, k: 'tree.oak', at: G.state.clock.tick });
  t.eq(G.finance.current().v.landscaping, -3500);
  t.eq(SC.place({ id: 'tree.oak', x: 5, y: 5 }).err, 'err.obstructed');
  t.eq(SC.place({ id: 'shrub.box', x: 5, y: 5, q: 1 }).err, 'err.obstructed', 'a centre piece owns the tile');
  t.eq(SC.place({ id: 'nope', x: 5, y: 5 }).err, 'err.badValue');
  t.eq(SC.place({ id: 'tree.oak', x: 99, y: 5 }).err, 'err.offMap');
  t.eq(T.adjust({ x: 5, y: 5, delta: 1 }).err, 'err.terrainSupports', 'land under scenery cannot move');

  // ---- quadrant pieces share a tile
  for (let q = 0; q < 4; q++) t.ok(SC.place({ id: q & 1 ? 'shrub.box' : 'tree.pine', x: 7, y: 5, q }).ok, 'quadrant ' + q);
  t.eq(M.findElements(7, 5, 'scenery').length, 4);
  t.eq(SC.place({ id: 'shrub.fern', x: 7, y: 5, q: 2 }).err, 'err.obstructed');
  t.eq(SC.place({ id: 'tree.oak', x: 7, y: 5 }).err, 'err.obstructed');
  r = SC.place({ id: 'shrub.rose', x: 8, y: 5, q: 3, col: '#3f7fe0', dir: 2 });
  t.eq(r.el.col, '#3f7fe0'); t.eq(r.el.dir, 2); t.eq(r.el.q, 3);
  t.eq(SC.place({ id: 'shrub.rose', x: 8, y: 5, q: 0, col: 'javascript:1' }).el.col, undefined, 'bad colours are dropped');
  t.eq(SC.place({ id: 'shrub.box', x: 8, y: 5, q: 1, col: '#3f7fe0' }).el.col, undefined, 'not recolourable');
  // on a slope the piece stands on the ground under its quadrant
  M.raiseCorner(10, 5, 2, 1);
  t.eq(SC.place({ id: 'tree.pine', x: 10, y: 5, q: 0 }).el.z, Z);
  t.eq(SC.place({ id: 'tree.pine', x: 10, y: 5, q: 2 }).el.z, Z + 1);
  t.eq(SC.place({ id: 'tree.oak', x: 10, y: 5 }).err, 'err.obstructed');
  M.raiseCorner(11, 5, 2, 1);
  t.eq(SC.place({ id: 'bed.tulip', x: 11, y: 5 }).err, 'scenery.err.needFlat');

  // ---- walls on tile edges
  r = SC.place({ id: 'hedge.low', x: 5, y: 8, e: 1 });
  t.ok(r.ok); t.deepEq(r.el, { t: 'scenery.wall', z: Z, top: Z + 2, k: 'hedge.low', e: 1, at: G.state.clock.tick });
  t.eq(SC.place({ id: 'fence.timber', x: 5, y: 8, e: 1 }).err, 'err.obstructed', 'same edge');
  t.eq(SC.place({ id: 'fence.timber', x: 6, y: 8, e: 3 }).err, 'err.obstructed', 'same edge from the neighbour');
  for (const e of [0, 2, 3]) t.ok(SC.place({ id: 'fence.picket', x: 5, y: 8, e }).ok, 'edge ' + e);
  t.ok(SC.place({ id: 'tree.oak', x: 5, y: 8 }).ok, 'scenery inside a fenced tile');
  t.ok(SC.place({ id: 'wall.brick', x: 5, y: 5, e: 0 }).ok, 'a wall next to an existing tree');
  M.raiseCorner(13, 8, 1, 1);
  r = SC.place({ id: 'wall.stone', x: 13, y: 8, e: 0 });
  t.eq(r.el.z, Z); t.eq(r.el.top, Z + 2 + 2, 'a wall on a sloping edge reaches its high end');

  // ---- multi-tile pieces
  r = SC.place({ id: 'gear.boiler', x: 15, y: 15, dir: 0 });
  t.ok(r.ok); t.eq(r.parts.length, 4); t.eq(r.cost, 22000);
  t.eq(M.findElement(16, 16, 'scenery.big').id, r.id); t.eq(M.findElement(16, 16, 'scenery.big').ox, 1);
  t.eq(SC.place({ id: 'gear.boiler', x: 16, y: 16 }).err, 'err.obstructed');
  t.deepEq(SC.place({ id: 'reef.wreck', x: 2, y: 15, dir: 0 }, { test: true }).rect, { x: 2, y: 15, w: 3, h: 2 });
  t.deepEq(SC.place({ id: 'reef.wreck', x: 2, y: 15, dir: 1 }, { test: true }).rect, { x: 2, y: 15, w: 2, h: 3 });
  t.eq(SC.place({ id: 'gear.engine', x: 22, y: 22 }).err, 'err.offMap');
  t.eq(SC.place({ id: 'gear.boiler', x: 10, y: 4 }).err, 'scenery.err.needLevel');
  t.eq(SC.place({ id: 'gear.boiler', x: 4, y: 7 }).err, 'err.obstructed', 'walls give way to nothing');

  // ---- removal and refunds
  cash = G.finance.cash();
  r = SC.remove({ x: 16, y: 15, id: M.findElement(16, 15, 'scenery.big').id });
  t.ok(r.ok); t.eq(r.cost, -11000); t.eq(G.finance.cash(), cash + 11000);
  for (const [x, y] of [[15, 15], [16, 15], [15, 16], [16, 16]]) t.eq(M.elementsAt(x, y).length, 0);
  t.eq(SC.remove({ x: 7, y: 5, q: 1 }, { test: true }).el.k, 'shrub.box');
  t.eq(SC.remove({ x: 7, y: 5, q: 0 }, { test: true }).el.k, 'tree.pine');
  t.eq(SC.remove({ x: 5, y: 8, e: 1 }, { test: true }).el.k, 'hedge.low');
  t.eq(SC.remove({ x: 5, y: 8, q: 2 }, { test: true }).el.k, 'tree.oak', 'q also finds the centre piece');
  t.ok(M.demolish(5, 8, M.findElement(5, 8, 'scenery.wall')).ok, 'the map-level remove hook');
  t.eq(SC.remove({ x: 20, y: 20 }).err, 'err.nothingHere');
  M.setOwnership(7, 5, C.OWN_NONE);
  t.eq(SC.remove({ x: 7, y: 5, q: 0 }).err, 'err.notOwned');
  t.eq(SC.place({ id: 'tree.oak', x: 7, y: 6 }).ok, true);
  M.setOwnership(7, 7, C.OWN_NONE);
  t.eq(SC.place({ id: 'tree.oak', x: 7, y: 7 }).err, 'err.notOwned');
  t.ok(SC.place({ id: 'tree.oak', x: 7, y: 7 }, { free: true, ignoreOwnership: true }).ok);
  T.adjust({ x: 20, y: 3, delta: -1 });
  T.setWater({ x: 20, y: 3, delta: 1 });
  t.eq(SC.place({ id: 'tree.oak', x: 20, y: 3 }).err, 'err.water');
  t.eq(SC.place({ id: 'hedge.low', x: 20, y: 3, e: 0 }).err, 'err.water');

  // ---- research gate
  const avail = G.content.available;
  G.content.available = (kind, id) => id !== 'story.shroom';
  t.eq(SC.place({ id: 'story.shroom', x: 20, y: 8, q: 0 }).err, 'scenery.err.locked');
  t.ok(SC.place({ id: 'story.shroom', x: 20, y: 8, q: 0 }, { free: true }).ok, 'setup may place anything');
  // a companion piece arrives with its lead piece
  G.content.available = (kind, id) => id !== 'gear.cogs' && id !== 'hedge.tall';
  t.ok(!SC.available('gear.fence') && !SC.available('gear.plates') && !SC.available('hedge.arch'), 'locked while the lead piece is');
  t.ok(SC.available('gear.arch') && SC.available('tree.oak') && !SC.available('no.such.piece'));
  t.eq(SC.place({ id: 'gear.fence', x: 20, y: 9, e: 0 }).err, 'scenery.err.locked');
  t.ok(SC.place({ id: 'gear.arch', x: 20, y: 9, e: 1 }).ok, 'gear.arch comes with the steam vent');
  G.content.available = avail;
  t.ok(SC.place({ id: 'gear.fence', x: 20, y: 9, e: 0 }).ok);

  // ---- pieces that stand in water
  {
    newFlat();
    // a pond: 3 x 3 dug two steps, one step of water short of the brim; a shore tile sloping into it
    t.ok(T.adjust({ x: 10, y: 10, size: 3, delta: -2 }).ok);
    t.ok(T.setWater({ x: 10, y: 10, level: Z - 1 }).ok);
    const W0 = Z - 1;
    t.eq(M.waterZ(10, 10), W0);
    t.eq(SC.place({ id: 'water.lily', x: 5, y: 5, q: 0 }).err, 'scenery.err.needWater', 'a lily needs water');
    t.eq(SC.place({ id: 'water.jet', x: 5, y: 5 }).err, 'scenery.err.needWater');
    t.eq(SC.place({ id: 'tree.oak', x: 10, y: 10 }).err, 'err.water', 'and a tree does not stand in it');
    r = SC.place({ id: 'water.jet', x: 10, y: 10 });
    t.ok(r.ok, 'a lake jet in the pond'); t.eq(r.el.z, W0, 'it stands at the water level'); t.eq(r.el.top, W0 + def('water.jet').h);
    t.ok(SC.floats(r.el) && !SC.floats(M.elementsAt(20, 9)[0]));
    const jetEl = r.el;
    for (const q of [0, 1, 2, 3]) t.ok(SC.place({ id: 'water.lily', x: 9, y: 9, q }).ok, 'four lily pads to a tile');
    t.eq(SC.place({ id: 'water.lily', x: 9, y: 9, q: 0 }).err, 'err.obstructed');
    t.eq(SC.place({ id: 'water.ducks', x: 10, y: 10 }).err, 'err.obstructed', 'one centre piece per tile');
    r = SC.place({ id: 'water.reeds', x: 11, y: 9, q: 1 }); t.ok(r.ok); t.eq(r.el.z, W0, 'reeds stand in the water');
    r = SC.place({ id: 'water.reeds', x: 5, y: 5, q: 1 }); t.ok(r.ok, '... or on land'); t.eq(r.el.z, Z);
    // a lily scores, on top of the water it lies on
    t.eq(SC.tileScore(9, 9), SC.WATER_SCORE + 4 * def('water.lily').score);
    // the water rises: what floats goes up with it (a tree on the brim would refuse)
    r = T.setWater({ x: 10, y: 10, delta: -1 });
    t.ok(r.ok, 'lowering: ' + r.err); t.eq(M.waterZ(10, 10), W0 - 2); t.eq(jetEl.z, W0 - 2, 'the jet follows the water down'); t.eq(jetEl.top, W0 - 2 + def('water.jet').h);
    r = T.setWater({ x: 10, y: 10, delta: 1 });
    t.ok(r.ok, 'raising under floating pieces: ' + r.err); t.eq(jetEl.z, W0, '... and up again');
    t.eq(M.findElement(9, 9, 'scenery').z, W0);
    t.eq(M.elementsAt(9, 9).map((e) => e.z).join(), [W0, W0, W0, W0].join());
    // drained: bought pieces come to rest on the bed, and go back up when the pond is filled again
    t.ok(T.setWater({ x: 10, y: 10, level: 0 }).ok);
    t.eq(jetEl.z, Z - 4, 'on the bed of the drained pond'); t.eq(M.findElements(9, 9, 'scenery').length, 4, 'bought lilies stay');
    t.eq(SC.tileScore(9, 9), 4 * def('water.lily').score * SC.DRY_FACTOR, 'dry, they are worth a quarter and the water is gone');
    t.eq(SC.tileScore(10, 10), def('water.jet').score * SC.DRY_FACTOR, 'a lake jet on a dry bed too');
    t.ok(T.setWater({ x: 10, y: 10, level: W0 }).ok); t.eq(jetEl.z, W0);
    t.eq(SC.tileScore(10, 10), SC.WATER_SCORE + def('water.jet').score, 'refilled: the full score again');
    // land raised under a floating piece takes it along instead of refusing
    r = T.adjust({ x: 9, y: 9, delta: 2 });
    t.ok(r.ok, 'filling in under lily pads: ' + r.err); t.eq(M.waterZ(9, 9), 0); t.eq(M.minZ(9, 9), Z);
    t.eq(M.elementsAt(9, 9).map((e) => e.z).join(), [Z, Z, Z, Z].join(), 'they lie on the new ground');
    // wild water plants do not outlive their water; wild reeds do
    t.ok(SC.scatter({ ids: ['water.lily'], density: 1, perTile: 4, water: true, rect: { x0: 10, y0: 11, x1: 11, y1: 11 }, seed: 4 }) >= 2, 'lilies scatter into the water');
    t.eq(SC.scatter({ ids: ['water.lily'], density: 1, perTile: 4, rect: { x0: 2, y0: 2, x1: 4, y1: 4 }, seed: 4 }), 0, 'and nowhere else');
    t.eq(SC.scatter({ ids: ['tree.oak'], density: 1, water: true, rect: { x0: 10, y0: 11, x1: 11, y1: 11 } }), 0, 'a tree is not planted in water');
    const wild = M.findElements(10, 11, 'scenery').length;
    t.ok(wild >= 1);
    t.ok(T.adjust({ x: 10, y: 11, delta: 2 }).ok, 'the land tool is not stopped by wild lilies');
    t.eq(M.findElements(10, 11, 'scenery').length, 0, 'the wild lilies are gone with their water');
    // deeper water than the shallows is left alone by the wild planting
    t.ok(T.adjust({ x: 20, y: 20, delta: -3 }).ok); t.ok(T.setWater({ x: 20, y: 20, level: Z - 1 }).ok);
    t.eq(SC.scatter({ ids: ['water.reeds'], density: 1, perTile: 4, water: true, maxDepth: 3, rect: { x0: 20, y0: 20, x1: 20, y1: 20 } }), 0, 'too deep');
    // a save keeps the pieces afloat
    const hsh = G.debug.hash();
    t.ok(G.save.load(G.save.serialize()).ok); t.eq(G.debug.hash(), hsh);
    t.ok(SC.floats(M.findElement(10, 10, 'scenery')));
  }

  // ---- bulldozer over an area: one booking, half the price back
  newFlat();
  SC.place({ id: 'tree.oak', x: 3, y: 3 }); SC.place({ id: 'shrub.box', x: 4, y: 3, q: 0 }); SC.place({ id: 'shrub.box', x: 4, y: 3, q: 2 });
  SC.place({ id: 'hedge.low', x: 3, y: 4, e: 2 }); SC.place({ id: 'story.cottage', x: 5, y: 3 });
  const expect = -Math.round((3500 + 1500 + 1500 + 1200 + 24000) / 2);
  r = T.clear({ x0: 3, y0: 3, x1: 5, y1: 4 }, { test: true });
  t.ok(r.ok); t.eq(r.count, 5, 'the cottage counts once'); t.eq(r.cost, expect);
  cash = G.finance.cash();
  t.ok(T.clear({ x0: 3, y0: 3, x1: 5, y1: 4 }).ok);
  t.eq(G.finance.cash(), cash - expect);
  let left = 0;
  M.forEachElement((el) => { if (SC.isScenery(el)) left++; });
  t.eq(left, 0, 'the part of the cottage outside the rectangle went too');

  // ---- score
  newFlat();
  t.eq(SC.scoreAt(12, 12, 5), 0);
  SC.place({ id: 'tree.oak', x: 12, y: 12 });
  t.eq(SC.scoreAt(12, 12, 0), 5); t.eq(SC.scoreAt(12.7, 12.2, 0), 5, 'fractional positions');
  t.eq(SC.scoreAt(14, 12, 1), 0); t.eq(SC.scoreAt(14, 12, 2), 5); t.eq(SC.scoreAt(12, 12), 5);
  t.eq(SC.tileScore(12, 12), 5);
  SC.place({ id: 'fountain.jet', x: 13, y: 12 }); SC.place({ id: 'hedge.low', x: 13, y: 12, e: 0 });
  t.eq(SC.scoreAt(12, 12, 1), 5 + 18 + 1.5);
  SC.place({ id: 'story.keep', x: 0, y: 0 });
  t.near(SC.scoreAt(1, 1, 1), 95, 1e-6, 'a big piece spreads its score over its tiles');
  t.near(SC.scoreAt(0, 0, 0), 95 / 9, 1e-6);
  t.eq(SC.scoreAt(0, 0, 40), SC.totals().score, 'clamped to the map');
  SC.remove({ x: 12, y: 12 });
  t.eq(SC.scoreAt(12, 12, 0), 0, 'cache follows removals');
  T.adjust({ x: 20, y: 20, delta: -1 }); T.setWater({ x: 20, y: 20, delta: 1 });
  t.eq(SC.scoreAt(20, 20, 0), 1.5, 'water is scenery too');
  t.eq(SC.tileScore(19, 20), 1, 'and so is its shore'); t.eq(SC.tileScore(20, 21), 1); t.eq(SC.tileScore(19, 19), 0, 'diagonal neighbours are not shore');
  t.eq(SC.scoreAt(20, 20, 1), 1.5 + 4 * SC.SHORE_SCORE);
  T.setWater({ x: 20, y: 20, level: 0 });
  t.eq(SC.scoreAt(20, 20, 1), 0, 'the shore goes with the water');
  T.setWater({ x: 20, y: 20, delta: 1 });
  M.registerElementType('t.lamp', {});
  SC.registerScore('t.lamp', () => 3);
  M.addElement(22, 22, { t: 't.lamp', z: Z, top: Z + 4 });
  t.eq(SC.scoreAt(22, 22, 0), 3);
  // totals: player-built pieces on owned land
  let tot = SC.totals();
  t.eq(tot.value, 9000 + 1200 + 56000);
  // the park value: what the pieces would sell for, phased in over a month after they were bought
  // (a park that bought its value target on credit in the deadline month must not win on it)
  const tick0 = G.state.clock.tick;
  t.eq(SC.parkValue(), 0, 'bought this moment: nothing in the park value yet');
  G.state.clock.tick = tick0 + SC.VALUE_PHASE_IN / 2;
  t.eq(SC.parkValue(), Math.round(tot.value * 0.5 / 2), 'half of the sale price after half the phase-in');
  G.state.clock.tick = tick0 + SC.VALUE_PHASE_IN * 3;
  t.eq(SC.parkValue(), tot.value * 0.5, 'then the sale price, no more');
  G.state.clock.tick = tick0;
  r = SC.place({ id: 'tree.oak', x: 20, y: 5 }, { free: true });
  t.ok(r.ok && r.el.at === undefined, 'a piece a scenario set up has no purchase date');
  t.eq(SC.parkValue(), def('tree.oak').cost * def('tree.oak').refund, 'and counts at once');
  SC.remove({ x: 20, y: 5 });
  t.eq(SC.parkValue(), 0);
  SC.scatter({ ids: ['tree.pine'], density: 1, seed: 3, rect: { x0: 2, y0: 16, x1: 5, y1: 19 } });
  t.eq(SC.totals().value, tot.value, 'natural vegetation has no value');
  t.eq(SC.scoreAt(3, 17, 0), 4, 'but it scores');
  r = SC.remove({ x: 3, y: 17 });
  t.ok(r.ok); t.eq(r.cost, 0, 'and it refunds nothing');

  // ---- gardens dry out, score less, can be watered
  newFlat();
  const bed = SC.place({ id: 'bed.tulip', x: 6, y: 6 }).el, lav = SC.place({ id: 'bed.lavender', x: 9, y: 6, q: 1 }).el;
  t.eq(bed.w, 100); t.eq(SC.gardens().length, 2); t.ok(!SC.needsWater(bed));
  t.eq(SC.nearestThirsty(6, 6), null);
  t.eq(SC.scoreAt(6, 6, 0), 9);
  G.debug.ff(C.TICKS_PER_DAY * 3);
  t.ok(bed.w < 100 && bed.w >= 100 - 3 * 10, 'three dry days: ' + bed.w);
  G.debug.ff(C.TICKS_PER_DAY * 9);
  t.ok(SC.needsWater(bed), 'thirsty after twelve days: ' + bed.w);
  t.ok(SC.scoreAt(6, 6, 0) < 9, 'a dry bed scores less');
  const near = SC.nearestThirsty(6.5, 6.5, 10);
  t.eq(near.el, bed); t.eq(near.x, 6);
  t.eq(SC.nearestThirsty(20, 20, 3), null);
  t.ok(SC.water(bed, 6, 6)); t.eq(bed.w, 100); t.eq(SC.scoreAt(6, 6, 0), 9);
  t.ok(!SC.water(bed)); t.ok(!SC.needsWater(SC.place({ id: 'tree.oak', x: 2, y: 2 }).el));
  G.debug.ff(C.TICKS_PER_DAY * 30);
  t.eq(lav.w, 0, 'never below zero');
  t.near(SC.scoreAt(9, 6, 0), 1, 1e-9, 'wilted: a quarter');
  G.weather.get = () => ({ kind: 'rain', rain: 0.8, temp: 14 });
  G.debug.ff(C.TICKS_PER_DAY * 2);
  t.eq(lav.w, 100, 'rain waters the gardens');
  G.weather.get = () => ({ kind: 'sunny', rain: 0, temp: 20 });

  // ---- save round trip
  G.debug.ff(C.TICKS_PER_DAY * 8);
  SC.place({ id: 'star.dish', x: 12, y: 12, dir: 1 });
  const before = JSON.stringify([SC.totals(), SC.scoreAt(10, 10, 6), G.state.scenery]);
  t.ok(G.save.load(G.save.serialize()).ok);
  t.eq(JSON.stringify([SC.totals(), SC.scoreAt(10, 10, 6), G.state.scenery]), before);
  t.eq(SC.gardens().length, 2, 'garden index rebuilt');
  t.ok(SC.remove({ x: 6, y: 6 }).ok);
  t.eq(SC.gardens().length, 1);

  // ---- scatter and style planting: deterministic, natural
  const sigOf = (map) => {
    let h = 7, n = 0;
    map.forEachElement((el, x, y) => { const s = x + ',' + y + JSON.stringify(el); n++; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; });
    return n + ':' + h;
  };
  const sig = () => sigOf(M);
  const G2 = t.fresh();
  G2.content.available = () => true;
  for (const style of G.mapgen.STYLES) {
    const plan = G.mapgen.plan({ style, seed: 6, size: 40 });
    G.newGame({ seed: 6, mapSize: 40, scenario: { generator: plan.generator } });
    const base = sig();
    const n = plan.setup();
    t.ok(n > 15, style + ' gets vegetation: ' + n);
    const a = sig();
    t.ne(a, base);
    let natural = 0, wet = 0, deep = 0, wrong = 0;
    M.forEachElement((el, x, y) => {
      if (!SC.isScenery(el)) return;
      if (el.n === 1) natural++;
      if (!M.waterZ(x, y)) return;
      wet++;
      if (!SC.floats(el)) wrong++;
      if (M.waterZ(x, y) - M.minZ(x, y) > 3) deep++;
    });
    t.eq(natural, n, style + ': all natural'); t.eq(wrong, 0, style + ': only water plants in water'); t.eq(deep, 0, style + ': in the shallows');
    if (style === 'lakeland' || style === 'river') t.ok(wet >= 8, style + ': reeds and lilies along the banks: ' + wet);
    if (style === 'island' || style === 'coast' || style === 'mesa' || style === 'hills') t.eq(wet, 0, style + ': none in the sea or where the style has no fresh water');
    t.eq(SC.parkValue(), 0);
    t.eq(M.elementsAt(plan.info.plaza.x, plan.info.plaza.y).filter(SC.isScenery).length, 0, style + ': plaza kept clear');
    const plan2 = G2.mapgen.plan({ style, seed: 6, size: 40 });
    G2.newGame({ seed: 6, mapSize: 40, scenario: { generator: plan2.generator } });
    t.eq(plan2.setup(), n, style + ': same count in a second sim');
    t.eq(sigOf(G2.map), a, style + ': deterministic');
  }
  newFlat(32);
  const c1 = SC.scatter({ ids: [{ id: 'tree.oak', w: 3 }, { id: 'tree.pine', w: 1 }], density: 0.3, seed: 11, clump: 0.8, own: 'owned' });
  t.ok(c1 > 20 && c1 < 32 * 32 * 0.6, 'clumped scatter count ' + c1);
  let oaks = 0, pines = 0;
  M.forEachElement((el) => { if (el.k === 'tree.oak') oaks++; if (el.k === 'tree.pine') pines++; });
  t.ok(oaks > pines, 'weights are honoured: ' + oaks + ' vs ' + pines);
  t.eq(SC.scatter({ ids: ['hedge.low', 'gear.boiler'], density: 1 }), 0, 'only single-tile pieces scatter');
  t.eq(SC.scatter({ ids: ['shrub.box'], density: 1, perTile: 4, seed: 2, rect: { x0: 0, y0: 0, x1: 31, y1: 31 }, surf: [M.SURF.SAND] }), 0, 'surface filter');

  // ---- repaint and turn a piece where it stands (the inspect window)
  newFlat();
  const urn = SC.place({ id: 'urn', x: 4, y: 4, q: 1 }).el, oak = SC.place({ id: 'tree.oak', x: 6, y: 4 }).el;
  cash = G.finance.cash();
  r = SC.recolour({ x: 4, y: 4, el: urn, col: '#3f7fe0' }, { test: true });
  t.ok(r.ok); t.eq(r.cost, 0); t.eq(urn.col, undefined, 'test mode paints nothing');
  t.ok(SC.recolour({ x: 4, y: 4, q: 1, col: '#3f7fe0' }).ok); t.eq(urn.col, '#3f7fe0'); t.eq(G.finance.cash(), cash, 'repainting is free');
  t.ok(SC.recolour({ x: 4, y: 4, el: urn, col: def('urn').col }).ok); t.eq(urn.col, undefined, 'the default colour is not stored');
  t.eq(SC.recolour({ x: 6, y: 4, el: oak, col: '#3f7fe0' }).err, 'scenery.err.noColour');
  t.eq(SC.recolour({ x: 4, y: 4, el: urn, col: 'blue' }).err, 'err.badValue');
  t.eq(SC.recolour({ x: 8, y: 8, col: '#3f7fe0' }).err, 'err.nothingHere');
  const statue = SC.place({ id: 'statue.bronze', x: 8, y: 4, q: 0, dir: 3 }).el;
  t.eq(statue.dir, 3);
  r = SC.rotate({ x: 8, y: 4, el: statue });
  t.ok(r.ok); t.eq(r.dir, 0); t.eq(statue.dir, undefined, 'facing north is not stored');
  t.ok(SC.rotate({ x: 8, y: 4, q: 0 }).ok); t.eq(statue.dir, 1); t.eq(G.finance.cash() < cash, true, 'only the statue cost money');
  // an edge piece moves round its tile, past edges that are taken
  const w0 = SC.place({ id: 'fence.picket', x: 10, y: 4, e: 0, col: '#3f7fe0' }).el;
  SC.place({ id: 'hedge.low', x: 10, y: 4, e: 1 });
  SC.place({ id: 'hedge.low', x: 10, y: 5, e: 0 });                 // the south edge, placed from the tile below
  r = SC.rotate({ x: 10, y: 4, el: w0 });
  t.ok(r.ok); t.eq(w0.e, 3, 'east and south are taken: on to the west edge'); t.eq(w0.col, '#3f7fe0', 'it keeps its colour');
  SC.place({ id: 'hedge.low', x: 10, y: 4, e: 0 });
  t.eq(SC.rotate({ x: 10, y: 4, el: w0 }).err, 'scenery.err.noEdge');
  T.adjust({ x: 13, y: 4, corner: 1, delta: 1 });
  const w1 = SC.place({ id: 'wall.brick', x: 13, y: 4, e: 3 }).el;
  const flatTop = w1.top;
  t.ok(SC.rotate({ x: 13, y: 4, el: w1 }).ok); t.eq(w1.e, 0); t.eq(w1.top, flatTop + C.LAND_STEP, 'on a sloping edge the wall reaches higher');
  // big pieces: a square footprint turns a quarter, an oblong one half way round; all parts agree
  const boiler = SC.place({ id: 'gear.boiler', x: 4, y: 8, dir: 0, col: undefined });
  t.ok(boiler.ok);
  t.ok(SC.rotate({ x: 5, y: 9, id: boiler.id }).ok);
  for (let y = 8; y <= 9; y++) for (let x = 4; x <= 5; x++) t.eq(M.findElement(x, y, 'scenery.big').dir, 1);
  const wreck = SC.place({ id: 'reef.wreck', x: 8, y: 8, dir: 1 });
  t.ok(wreck.ok); t.eq(wreck.rect.w, 2); t.eq(wreck.rect.h, 3);
  t.ok(SC.rotate({ x: 8, y: 8, id: wreck.id }).ok);
  for (let y = 8; y <= 10; y++) for (let x = 8; x <= 9; x++) { const p = M.findElement(x, y, 'scenery.big'); t.ok(p && p.dir === 3 && p.fw === 2 && p.fh === 3); }
  M.setOwnership(4, 4, C.OWN_FOR_SALE);
  t.eq(SC.rotate({ x: 4, y: 4, el: urn }).err, 'err.notOwned'); t.eq(SC.recolour({ x: 4, y: 4, el: urn, col: '#3f7fe0' }).err, 'err.notOwned');
  t.ok(G.save.load(G.save.serialize()).ok, 'turned and repainted pieces survive a save');
  t.eq(M.findElement(10, 4, (o) => o.t === 'scenery.wall' && o.e === 3).col, '#3f7fe0');

  // ---- the default sandbox map is bare unless the scenario asks for vegetation
  G.newGame({ seed: 7, mapSize: 64, sandbox: true });
  let trees = 0;
  M.forEachElement((el) => { if (SC.isScenery(el)) trees++; });
  t.eq(trees, 0, 'no flora field: bare land');
  G.newGame({ seed: 7, mapSize: 64, sandbox: true, scenario: { flora: 1 } });
  const f = G.mapgen.sandboxField(64), gate = G.paths.entrances()[0];
  let onField = 0, natural = 0, wetTrees = 0, wetPlants = 0, onRoad = 0, inPark = 0;
  trees = 0;
  M.forEachElement((el, x, y) => {
    if (!SC.isScenery(el)) return;
    trees++;
    if (el.n === 1) natural++;
    if (M.waterZ(x, y)) { if (SC.floats(el)) wetPlants++; else wetTrees++; }
    if (M.isOwned(x, y)) inPark++;
    if (x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1) onField++;
    if (G.paths.at(x, y)) onRoad++;
  });
  t.ok(trees > 250, 'the sandbox map is planted: ' + trees); t.eq(natural, trees); t.eq(wetTrees, 0); t.eq(onRoad, 0);
  t.ok(wetPlants >= 10, 'reeds and water lilies in the shallows of its lake: ' + wetPlants);
  t.ok(inPark > 40, 'inside the park too: ' + inPark);
  t.ok(onField <= 25, 'the start field stays open: ' + onField + ' pieces on ' + ((f.x1 - f.x0 + 1) * (f.y1 - f.y0 + 1)) + ' tiles');
  t.ok(gate && G.paths.at(gate.x, gate.y + 3), 'the path stub inside the gate is whole');
  t.eq(SC.parkValue(), 0, 'wild growth is worth nothing');
  const sigA = sig();
  G2.newGame({ seed: 7, mapSize: 64, sandbox: true, scenario: { flora: 1 } });
  t.eq(sigOf(G2.map), sigA, 'deterministic');
  G.newGame({ seed: 8, mapSize: 64, sandbox: true, scenario: { flora: 1 } });
  t.ne(sig(), sigA, 'the seed changes it');
  // a generated landscape plants itself: the scenario field does not plant it twice
  const pl = G.mapgen.plan({ style: 'plains', flora: 1 });
  G.newGame({ seed: 6, mapSize: 40, scenario: { generator: pl.generator, flora: 1 } });
  trees = 0;
  M.forEachElement((el) => { if (SC.isScenery(el)) trees++; });
  t.eq(trees, 0, 'only plan.setup plants a generated landscape');

  // ---- a save of the first release (56 pieces, no water pieces, no companions) keeps its scenery
  const fs = await import('node:fs'), path = await import('node:path'), { ROOT } = await import('./harness.mjs');
  const G3 = t.fresh();
  G3.newGame({ seed: 1, mapSize: 16 });
  t.ok(G3.save.load(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'save-418a90b.txt'), 'utf8')).ok, 'the old save loads');
  let old = 0, unknown = 0, afloat = 0, bought = 0;
  G3.map.forEachElement((el, x, y) => {
    if (!G3.scenery.isScenery(el)) return;
    old++;
    const d = G3.scenery.defOf(el);
    if (!d) { unknown++; return; }
    if (!el.n) bought++;
    if (el.t === 'scenery' && el.top !== el.z + d.h) afloat++;
  });
  t.ok(old > 100, 'it holds scenery: ' + old); t.eq(unknown, 0, 'every piece of it is still in the catalogue'); t.eq(afloat, 0, 'at the height it was saved with');
  const tot3 = G3.scenery.totals();
  t.ok(tot3.score > 0 && isFinite(tot3.score), "and the score is counted: " + Math.round(tot3.score));
  t.eq(tot3.count, bought, 'what the park bought is what the totals count');
  t.eq(G3.errors.count, 0);
}
