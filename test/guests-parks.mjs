// Parks for the guest tests (not a test: the runner takes *.test.mjs).
//   hubAndFar(G, vFar, o)  six flat rides at the gate and the park's two best rides on the same
//                          street: beside the hub (vFar 18) or forty tiles up the street (the
//                          completeness critic's p4)
//   bigPark(G, o)          a main street of fourteen flat rides and twenty stalls, four side
//                          streets with built-in track designs behind queue lines of `o.queue`
//                          tiles, a crew (the critic's 54-ride park, with queue lines a player
//                          would build)
const FREE = { free: true, unlocked: true };

export function hubAndFar(G, vFar, o = {}) {
  G.scenarios.startSandbox({ style: 'plains', size: 80, seed: o.seed || 9, noMoney: false, allUnlocked: true });
  const e = G.paths.entrances()[0];
  G.terrain.clear({ x0: e.x - 20, y0: e.y - 50, x1: e.x + 20, y1: e.y - 1 }, FREE);
  const b = new G.scenarios.Builder(e, FREE), q = { gap: 5 };
  b.flat(-18, 1, 18, 48);
  b.street(0, 1, 0, 46);
  b.ride('carousel', -1, 3, q); b.ride('cups', 1, 3, q); b.ride('ship', -1, 8, q); b.ride('swing', 1, 8, q); b.ride('ferris', -1, 12, q); b.ride('bumper', 1, 13, q);
  const pendulum = b.ride('pendulum', 1, vFar, q), drop = b.ride('drop', -1, vFar, q);
  b.shop('burgerBar', -1, 16); b.shop('sodaStand', 1, 4); b.shop('restroom', -1, 6);
  if (o.kiosk) b.shop('infoKiosk', 1, 6);
  if (o.firstAid) b.shop('firstAid', 1, 17);
  b.shop('burgerBar', -1, vFar + 5); b.shop('sodaStand', 1, vFar + 5);
  b.furnish(0, 2, 0, 46, 2);
  for (const t of o.staff || ['handyman', 'handyman', 'handyman', 'mechanic', 'mechanic']) G.staff.hire({ type: t }, FREE);
  G.park.setEntryFee({ fee: o.fee || 600 });
  G.weather.setFixed('fair');
  return { gate: e, pendulum, drop, hub: G.rides.list().filter((r) => r.kind === 'flat' && r !== pendulum && r !== drop), log: b.log, builder: b };
}

/**
 * A built-in design beside the street in column sx, its station at row y, the entrance hut facing
 * the street behind `gap` tiles of queue line. Returns the ride, or null when the design does not
 * fit there (its huts do not face the street, the land is taken).
 */
function designAt(G, sx, y, id, gap, log) {
  const R = G.rides, P = G.paths, TK = G.track;
  const fits = (r) => r && r.entrance && r.exit && (r.entrance.dir === 1 || r.entrance.dir === 3) && r.exit.dir === r.entrance.dir;
  // where the hut ends up depends on the design: place it, look, and place it again shifted
  let x = sx - 4, ride = null;
  for (let pass = 0; pass < 4; pass++) {
    const r = TK.placeDesign({ design: id, x, y, dir: 0 }, FREE);
    if (!r.ok) { log.push(id + ' at ' + x + ',' + y + ': ' + r.err); return null; }
    ride = R.get(r.id);
    if (!fits(ride)) { R.demolish({ id: ride.id }, FREE); log.push(id + ': huts do not face a street'); return null; }
    const e = ride.entrance, between = e.dir === 1 ? sx - e.x - 1 : e.x - sx - 1;
    if (between === gap) break;
    R.demolish({ id: ride.id }, FREE);
    ride = null;
    x += e.dir === 1 ? between - gap : gap - between;
  }
  if (!ride) { log.push(id + ': no place'); return null; }
  const e = ride.entrance, ex = ride.exit, d = e.dir === 1 ? 1 : -1;      // d: from the hut towards the street
  let ok = true;
  for (let k = 1; k <= gap; k++) ok = P.place({ x: sx - d * k, y: e.y, style: 'queueRed', from: e.dir === 1 ? 1 : 3 }, FREE).ok && ok;
  for (let xx = ex.x + d; xx !== sx; xx += d) ok = (P.at(xx, ex.y) || P.place({ x: xx, y: ex.y, style: 'tarmac' }, FREE).ok) && ok;
  if (!ok || !R.navPoint(ride)) { R.demolish({ id: ride.id }, FREE); log.push(id + ': no room for its paths'); return null; }
  R.setPrice({ id: ride.id, price: Math.round(R.fairPrice(ride) * 0.7 / 10) * 10 });
  R.setStatus({ id: ride.id, status: 'open' });
  return ride;
}

export function bigPark(G, o = {}) {
  G.scenarios.startSandbox({ style: 'plains', size: 96, seed: o.seed || 3, noMoney: false, allUnlocked: true });
  const M = G.map, e = G.paths.entrances()[0], B = G.scenarios.Builder, log = [];
  M.setOwnershipRect(2, 2, M.W - 3, e.y - 1, 1);
  G.terrain.clear({ x0: 2, y0: 2, x1: M.W - 3, y1: e.y - 1 }, { free: true });
  const b = new B(e, FREE), U = Math.min(40, e.x - 4, M.W - 5 - e.x), V = Math.min(64, e.y - 4);
  b.flat(-U, 1, U, V);
  b.street(0, 1, 0, 42);
  b.street(-34, 1, 34, 1);
  b.street(-34, 29, 34, 29, 'paving');
  for (const [type, v] of [['carousel', 4], ['cups', 9], ['bumper', 14], ['maze', 19], ['haunted', 25], ['swing', 31], ['spinner', 36]]) b.ride(type, -1, v, { gap: 3 });
  for (const [type, v] of [['slide', 4], ['ferris', 8], ['lookout', 12], ['ship', 16], ['simulator', 20], ['drop', 24], ['pendulum', 31]]) b.ride(type, 1, v, { gap: 3 });
  for (const [type, u, v] of [['burgerBar', -1, 5], ['sodaStand', -1, 10], ['iceCreamStall', -1, 15], ['infoKiosk', -1, 20], ['restroom', -1, 21], ['fryShack', -1, 26],
    ['lemonadeStand', -1, 32], ['balloonStall', -1, 37], ['popcornCart', 1, 32], ['coffeeStall', 1, 6], ['firstAid', 1, 10], ['candyFlossStall', 1, 14],
    ['noodleBar', 1, 18], ['souvenirShop', 1, 22], ['cashMachine', 1, 26], ['bubbleTeaStall', 1, 7], ['restroom', 1, 11], ['restroom', 1, 38], ['burgerBar', 1, 39], ['sodaStand', -1, 40]]) b.shop(type, u, v);
  b.furnish(0, 2, 0, 42, 2);
  const designs = (o.designs || ['pebbleRun', 'oldTimber', 'firstLoop', 'millRace', 'parkLine', 'silverArrow', 'hayWagon', 'copperGulch', 'ringMaster', 'skyShuttle', 'hairpinCircuit', 'countryLane']).slice();
  const tracked = [];
  for (const u of [-20, 20, -34, 34]) {
    const sb = new B({ x: e.x + u, y: e.y }, FREE);
    sb.street(0, 1, 0, 56);
    for (const v of [10, 38]) {
      for (let tries = 0; tries < 2 && designs.length; tries++) {
        const ride = designAt(G, e.x + u, e.y - v, designs[0], o.queue || 5, log);
        if (ride) { tracked.push(ride); designs.shift(); } else designs.push(designs.shift());
      }
    }
    sb.furnish(0, 2, 0, 56, 3);
    sb.shop('burgerBar', 1, 30); sb.shop('sodaStand', -1, 30); sb.shop('restroom', 1, 31);
  }
  for (let v = 3; v < 42; v += 3) { b.scenery('bed.tulip', -2, v + 1); b.scenery('tree.maple', 2, v + 1); }
  const crew = Object.assign({ handyman: 10, mechanic: 5, security: 2, entertainer: 2 }, o.crew);
  for (const t in crew) for (let i = 0; i < crew[t]; i++) G.staff.hire({ type: t }, FREE);
  G.park.setEntryFee({ fee: o.fee === undefined ? 1500 : o.fee });
  return { gate: e, tracked, log: log.concat(b.log) };
}

/** Share of the guests in the park who are within `near` tiles of the street running north from the gate. */
export function onMainStreet(G, gate, near = 6) {
  let n = 0, main = 0;
  for (const g of G.guests.list()) { if (!g.in) continue; n++; if (Math.abs(g.x - gate.x - 0.5) < near) main++; }
  return n ? main / n : 0;
}
