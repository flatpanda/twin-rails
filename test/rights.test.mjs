// Construction rights (track G-RIGHTS, mg-rights in docs/fusion-ports.md):
// land the park may build over or under but not on, sold apart from the land.
// One block per build action: track (open, elevated, cutting, tunnel), paths
// (ground, bridge, cutting, tunnel, furniture, restyle, removal), scenery,
// flat rides, shops, ride huts, terrain edits (raise, level, water, paint),
// guests and staff on a bridge over rights land, the purchase, the overlay
// counts, the save round trip, an older save, and the classic scenarios that
// sell rights.
export default async function (G, t) {
  const M = G.map, C = G.C, T = G.terrain, P = G.paths, R = G.rides, TK = G.track, SC = G.scenery;
  const U = { unlocked: true }, F = { free: true };
  const STEP = C.LAND_STEP;

  // A 32 x 32 flat park, all owned, with a strip x = 14..17 of construction rights for sale.
  G.newGame({ seed: 9, mapSize: 32, generator: G.mapgen.flat });
  M.setOwnershipRect(0, 0, 31, 31, C.OWN_OWNED);
  M.setOwnershipRect(14, 0, 17, 31, C.OWN_RIGHTS_SALE);
  M.setOwnershipRect(28, 0, 31, 31, C.OWN_NONE);
  const Z = M.minZ(15, 5), HIGH = Z + 2 * STEP + 1;       // more than one land step above the ground

  // ---------------------------------------------- the predicates
  t.eq(C.OWN_RIGHTS_SALE, 3); t.eq(C.OWN_RIGHTS, 4);
  t.ok(!M.inPark(15, 5) && !M.canBuildAt(15, 5, HIGH, HIGH + 4), 'rights for sale: nothing yet');
  t.eq(T.forSale().rights, 4 * 32); t.eq(T.forSale().land, 0);
  t.eq(T.rightsPrice(), Math.round(T.landBasePrice() * 0.4 / 500) * 500, 'rights cost 40 % of the base land price by default');

  // ---------------------------------------------- buying rights
  t.eq(T.buyLand({ x: 15, y: 5 }).err, 'terrain.err.rightsNotLand', 'the land tool does not buy rights');
  t.eq(T.buyLand({ x: 5, y: 5, mode: 'rights' }).err, 'terrain.err.owned');
  t.eq(T.buyLand({ x: 29, y: 5, mode: 'rights' }).err, 'terrain.err.rightsNotForSale');
  M.setOwnership(29, 6, C.OWN_FOR_SALE);
  t.eq(T.buyLand({ x: 29, y: 6, mode: 'rights' }).err, 'terrain.err.landNotRights');
  M.setOwnership(29, 6, C.OWN_NONE);
  // building on rights for sale is refused like any land the park does not own, even above it
  t.eq(P.place({ x: 15, y: 5, style: 'tarmac', z: HIGH }).err, 'err.notOwned');
  const cash0 = G.finance.cash(), land0 = T.landPrice();
  let r = T.buyLand({ x0: 14, y0: 0, x1: 17, y1: 31, mode: 'rights' }, { test: true });
  t.ok(r.ok && r.mode === 'rights' && r.changed === 128 && r.cost === 128 * T.rightsPrice(), 'one price a tile: ' + JSON.stringify([r.changed, r.cost]));
  t.eq(G.finance.cash(), cash0, 'a test purchase pays nothing');
  r = T.buyLand({ x0: 14, y0: 0, x1: 17, y1: 31, mode: 'rights' });
  t.ok(r.ok, 'rights bought');
  t.eq(G.finance.cash(), cash0 - 128 * T.rightsPrice());
  t.eq(M.own[5 * 32 + 15], C.OWN_RIGHTS); t.eq(G.state.terrain.rightsBought, 128); t.eq(G.state.terrain.bought, 0);
  t.eq(T.landPrice(), land0, 'rights leave the price of land alone');
  t.eq(T.buyLand({ x: 15, y: 5, mode: 'rights' }).err, 'terrain.err.owned', 'and are not sold twice');
  t.eq(T.forSale().rights, 0);
  t.ok(M.inPark(15, 5) && M.isRights(15, 5) && !M.isOwned(15, 5), 'rights land is part of the park but not owned');
  t.ok(!M.canBuildAt(15, 5, Z, Z + 4), 'not on the ground');
  t.ok(!M.canBuildAt(15, 5, Z + STEP, Z + STEP + 4), 'not one step above it');
  t.ok(M.canBuildAt(15, 5, HIGH, HIGH + 4), 'over it');
  t.ok(M.canBuildAt(15, 5, Z - 6, Z), 'under it');
  t.ok(M.canBuildAt(5, 5, Z, Z + 4) && !M.canBuildAt(29, 5, HIGH, HIGH + 4), 'owned: anywhere; not owned: nowhere');

  // ---------------------------------------------- terrain edits: the land stays the neighbour's
  t.eq(T.adjust({ x: 15, y: 12, delta: 1 }).err, 'err.rightsOnly', 'raise');
  t.eq(T.adjust({ x: 15, y: 12, delta: -1 }).err, 'err.rightsOnly', 'lower');
  t.eq(T.level({ x: 15, y: 12, z: Z + 2 }).err, 'err.rightsOnly', 'level');
  t.eq(T.setWater({ x: 15, y: 12, delta: 1 }).err, 'err.rightsOnly', 'water');
  t.eq(T.paint({ x: 15, y: 12, surface: M.SURF.SAND }).err, 'err.rightsOnly', 'paint');
  t.eq(M.setSurface(15, 12, M.SURF.SAND).err, 'err.rightsOnly');
  t.ok(T.adjust({ x: 12, y: 12, delta: 1 }).ok && T.adjust({ x: 12, y: 12, delta: -1 }).ok, 'owned land next to it still moves');
  t.eq(T.adjust({ x: 13, y: 12, size: 3, delta: 1 }).err, 'err.rightsOnly', 'a brush reaching rights land is refused there');

  // ---------------------------------------------- scenery: nothing on the ground
  t.eq(SC.place({ id: 'tree.oak', x: 15, y: 7 }, F).err, 'err.rightsOnly', 'a tree');
  t.eq(SC.place({ id: 'fence.timber', x: 15, y: 7, e: 0 }, F).err, 'err.rightsOnly', 'a fence');
  t.ok(SC.place({ id: 'tree.oak', x: 15, y: 7 }, { free: true, ignoreOwnership: true }).ok, '(a tree that grew there)');
  t.eq(SC.remove({ x: 15, y: 7 }).err, 'err.rightsOnly', 'is not the park\'s to fell');
  t.eq(SC.rotate({ x: 15, y: 7 }).err, 'err.rightsOnly', 'nor to turn');
  const bd = T.clear({ x: 15, y: 7, cats: ['scenery'] });
  t.ok(!bd.ok || bd.count === 0, 'the bulldozer leaves it');
  t.ok(SC.place({ id: 'tree.oak', x: 12, y: 7 }, F).ok, 'owned land takes trees');

  // ---------------------------------------------- flat rides, shops, huts
  t.eq(R.build({ type: 'carousel', x: 15, y: 20, dir: 0 }, U).err, 'err.rightsOnly', 'a flat ride');
  t.eq(R.build({ type: 'carousel', x: 13, y: 20, dir: 0 }, U).err, 'err.rightsOnly', 'a flat ride reaching onto rights land');
  t.eq(R.build({ type: 'burgerBar', x: 15, y: 24, dir: 0 }, U).err, 'err.rightsOnly', 'a shop');
  t.ok(R.build({ type: 'burgerBar', x: 12, y: 24, dir: 0 }, U).ok, 'a shop on owned land');
  const car = R.build({ type: 'carousel', x: 11, y: 16, dir: 0 }, U);
  t.ok(car.ok, 'a carousel beside the strip');
  const ride = R.get(car.id), spots = R.hutSpots(ride, 'entrance');
  const onRights = spots.filter((s) => M.isRights(s.x, s.y)), onOwned = spots.filter((s) => M.isOwned(s.x, s.y));
  t.ok(onRights.length > 0 && onOwned.length > 0, 'it has hut spots on both kinds of land');
  t.eq(R.placeHut({ id: ride.id, role: 'entrance', x: onRights[0].x, y: onRights[0].y, dir: onRights[0].dir }).err, 'err.rightsOnly', 'no hut on rights land');
  t.ok(R.placeHut({ id: ride.id, role: 'entrance', x: onOwned[0].x, y: onOwned[0].y, dir: onOwned[0].dir }).ok, 'a hut on owned land');

  // ---------------------------------------------- track: over and under, not on
  {
    const st = TK.start({ type: 'miniRailway', x: 8, y: 3, dir: 1 }, U);
    t.ok(st.ok, 'a railway on the ground');
    const id = st.id;
    for (let x = 9; x < 14; x++) t.ok(TK.add({ id, piece: 's00' }, U).ok, 'straight at ' + x);
    t.eq(TK.add({ id, piece: 's00' }, U).err, 'err.rightsOnly', 'track on the ground of rights land');
    const up = TK.start({ type: 'miniRailway', x: 8, y: 9, dir: 1, z: HIGH }, U);
    t.ok(up.ok, 'a railway on stilts');
    let ok = true;
    for (let x = 9; x <= 19; x++) ok = TK.add({ id: up.id, piece: 's00' }, U).ok && ok;
    t.ok(ok, 'crosses the rights land above it');
    t.ok(M.findElement(16, 9, (e) => e.t === 'track' && e.id === up.id), 'its rails stand there');
    const low = TK.start({ type: 'miniRailway', x: 8, y: 11, dir: 1, z: Z + STEP }, U);
    t.ok(low.ok);
    for (let x = 9; x < 14; x++) TK.add({ id: low.id, piece: 's00' }, U);
    t.eq(TK.add({ id: low.id, piece: 's00' }, U).err, 'err.rightsOnly', 'one step up is still on the ground');
    // a hill on the rights land (it was there before): the railway runs through it in a tunnel ...
    for (let x = 14; x <= 17; x++) t.ok(M.raiseTile(x, 13, 6, { ignoreOwnership: true }).ok);
    t.ok(M.raiseTile(16, 14, 1, { ignoreOwnership: true }).ok);
    const tun = TK.start({ type: 'miniRailway', x: 8, y: 13, dir: 1 }, U);
    t.ok(tun.ok);
    for (let x = 9; x < 14; x++) TK.add({ id: tun.id, piece: 's00' }, U);
    r = TK.add({ id: tun.id, piece: 's00' }, { unlocked: true, test: true });
    t.ok(r.ok && r.ug === TK.TUNNEL, 'a tunnel under rights land: ' + JSON.stringify([r.err, r.ug]));
    // ... but a cutting opens the ground
    const cut = TK.start({ type: 'miniRailway', x: 8, y: 14, dir: 1 }, U);
    for (let x = 9; x < 16; x++) TK.add({ id: cut.id, piece: 's00' }, U);
    r = TK.add({ id: cut.id, piece: 's00' }, { unlocked: true, test: true });
    t.eq(r.err, 'err.rightsOnly', 'no cutting through rights land');
  }

  // ---------------------------------------------- paths: bridges and tunnels
  t.eq(P.place({ x: 15, y: 5, style: 'tarmac' }).err, 'err.rightsOnly', 'a path on the ground');
  t.eq(P.place({ x: 15, y: 5, style: 'tarmac', z: Z + STEP }).err, 'err.rightsOnly', 'a path one step up');
  let ok = true;
  for (let x = 12; x <= 19; x++) ok = P.place({ x, y: 5, style: 'tarmac', z: HIGH }).ok && ok;
  t.ok(ok, 'a footbridge across');
  t.ok(P.place({ x: 15, y: 5, style: 'paving', z: HIGH }).ok, 'a bridge tile over rights land takes another surface');
  t.ok(P.placeItem({ x: 15, y: 5, z: HIGH, item: 'bench' }).ok, 'a bench on the bridge');
  t.ok(P.removeItem({ x: 15, y: 5, z: HIGH }).ok, 'and off again');
  // the park's paths include the bridge (cleanliness, guests, staff)
  t.ok(G.nav && G.nav.wander, 'nav');
  t.eq(G.nav.wander(13, 5, HIGH, 1, 0), 1, 'a guest on the bridge walks on over the rights land');
  t.eq(G.nav.wander(15, 5, HIGH, 1, 0), 1, 'and on');
  t.ok(P.spawnPoints().every((s) => !M.inPark(s.x, s.y)), 'nobody arrives on the park\'s land');
  const guest = G.guests.spawnAt(12, 5, HIGH);
  t.ok(guest, 'a guest on the bridge');
  t.ok(G.guests.pickUp({ id: guest.id }).ok, 'pick a guest up');
  t.ok(G.guests.drop({ id: guest.id, x: 16, y: 5, z: HIGH }).ok, 'put him down on the bridge over rights land');
  t.eq(G.guests.drop({ id: guest.id, x: 29, y: 5 }).err !== undefined, true);
  const hire = G.staff.hire({ type: 'handyman', x: 16, y: 5, z: HIGH });
  t.ok(hire.ok, 'a handyman can start on the bridge: ' + hire.err);
  t.ok(P.remove({ x: 16, y: 5, z: HIGH }).ok, 'a bridge tile over rights land can go again');
  // a tunnel under the hill of the rights land, and a cutting into it
  r = P.place({ x: 15, y: 13, style: 'tarmac', z: Z }, { test: true });
  t.ok(r.ok, 'a path tunnel under rights land: ' + r.err);
  r = P.place({ x: 16, y: 14, style: 'tarmac', z: Z }, { test: true });
  t.eq(r.err, 'err.rightsOnly', 'a path cutting into rights land');

  // ---------------------------------------------- land nobody sells stays shut
  t.eq(P.place({ x: 29, y: 5, style: 'tarmac', z: HIGH }).err, 'err.notOwned');
  t.eq(TK.start({ type: 'miniRailway', x: 29, y: 20, dir: 1, z: HIGH }, U).err, 'err.notOwned');

  // ---------------------------------------------- the rule noLand covers rights
  M.setOwnership(17, 30, C.OWN_RIGHTS_SALE);
  const sc0 = G.state.scenarios;
  G.state.scenarios = Object.assign({}, sc0 || {}, { rules: { noLand: true } });
  t.eq(T.buyLand({ x: 17, y: 30, mode: 'rights' }).err, 'scn.err.noLand', 'a park that may buy no land buys no rights');
  G.state.scenarios = sc0;

  // ---------------------------------------------- strings
  for (const lang of ['en', 'zh']) {
    G.i18n.setLang(lang, { noPersist: true });
    for (const k of ['err.rightsOnly', 'terrain.err.rightsNotForSale', 'terrain.err.landNotRights', 'terrain.err.rightsNotLand']) t.ok(G.t(k) !== k && G.t(k).length > 3, k + ' in ' + lang);
  }
  G.i18n.setLang('en', { noPersist: true });

  // ---------------------------------------------- save round trip
  for (let i = 0; i < 300; i++) G.sim.step(1);
  const text = G.save.serialize(), doc = JSON.parse(text);
  t.eq(doc.state.mv.terrain, 2, 'the terrain slice is at version 2');
  const B = t.fresh();
  t.ok(B.save.load(text).ok, 'the save loads');
  t.eq(B.map.own[5 * 32 + 15], C.OWN_RIGHTS); t.eq(B.map.own[30 * 32 + 17], C.OWN_RIGHTS_SALE);
  t.eq(B.terrain.rightsPrice(), T.rightsPrice()); t.eq(B.state.terrain.rightsBought, 128);
  t.eq(B.map.canBuildAt(15, 5, HIGH, HIGH + 4), true);
  for (let i = 0; i < 600; i++) { G.sim.step(1); B.sim.step(1); }
  t.eq(B.debug.hash(), G.debug.hash(), 'and runs on exactly as before');

  // ---------------------------------------------- a save from before construction rights
  {
    const old = JSON.parse(text);
    old.state.map.own = old.state.map.own.map((o) => (o === 3 || o === 4 ? 0 : o));
    delete old.state.terrain.rightsPrice; delete old.state.terrain.rightsBought;
    old.state.mv = Object.assign({}, old.state.mv); delete old.state.mv.terrain;
    const D = t.fresh();
    t.ok(D.save.load(JSON.stringify(old)).ok, 'an older save loads');
    t.eq(D.state.mv.terrain, 2);
    t.ok(D.state.map.own.every((o) => o !== 3 && o !== 4), 'with no rights land');
    t.eq(D.terrain.rightsPrice(), Math.round(D.terrain.landBasePrice() * 0.4 / 500) * 500, 'and the default price of rights');
    t.eq(D.state.terrain.rightsBought, 0);
    t.eq(D.terrain.forSale().rights, 0);
  }

  // ---------------------------------------------- classic scenarios that sell rights
  {
    const S = t.fresh();
    const withRights = S.scenarios.list().filter((d) => d.rights);
    t.ok(withRights.length >= 3, 'some classic scenarios sell rights: ' + withRights.map((d) => d.id).join(' '));
    for (const def of withRights) {
      const res = S.scenarios.start(def.id, { quiet: true, force: true });
      t.ok(!res || res.ok !== false, def.id + ' starts');
      const MM = S.map, own = MM.own, W = MM.W;
      let n = 0, beside = 0, nearRoad = 0, edge = 0;
      for (let i = 0; i < own.length; i++) {
        if (own[i] !== C.OWN_RIGHTS_SALE) continue;
        n++;
        const x = i % W, y = (i / W) | 0;
        if (x === 0 || y === 0 || x === W - 1 || y === MM.H - 1) edge++;
        for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
          if (MM.findElement && MM.inBounds(x + ox, y + oy) && MM.findElement(x + ox, y + oy, (e) => e.t === 'path')) nearRoad++;
        }
        for (let d = 0; d < 4; d++) {
          const nx = x - S.DX[d], ny = y - S.DY[d];
          if (MM.inBounds(nx, ny) && (own[ny * W + nx] === C.OWN_OWNED || own[ny * W + nx] === C.OWN_FOR_SALE || own[ny * W + nx] === C.OWN_RIGHTS_SALE)) { beside++; break; }
        }
      }
      t.ok(n >= 30 && n <= 90, def.id + ': 30-90 tiles of rights for sale: ' + n);
      t.eq(beside, n, def.id + ': every one beside the park, the land for sale or another');
      t.eq(nearRoad, 0, def.id + ': none near the road');
      t.eq(edge, 0, def.id + ': none on the map edge');
      t.eq(S.terrain.rightsPrice(), def.rights.price, def.id + ': its price');
    }
    const plain = S.scenarios.list().find((d) => !d.rights && !d.park);
    S.scenarios.start(plain.id, { quiet: true, force: true });
    t.eq(S.terrain.forSale().rights, 0, plain.id + ' sells none');
  }
}
