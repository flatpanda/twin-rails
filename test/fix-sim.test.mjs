// Regression tests for the exploits and defects the sim review found in the
// park, guest, path, marketing and objective rules (fix-sim pass). Each block
// names the finding it pins down.
import { loadSim } from './harness.mjs';

const DAY = 75;
const must = (r, what) => { if (!r || !r.ok) throw new Error(what + ': ' + (r && r.err)); return r; };
const FREE = { free: true, unlocked: true };

/** A flat 64 x 64 sandbox park: rows 0 to 5 are outside, the gate is at (33, 5) and opens south. */
function flatPark(G, seed, stub) {
  G.newGame({ seed, mapSize: 64, generator: G.mapgen.flat, sandbox: true, scenario: { entrance: 'none' } });
  const M = G.map;
  for (let y = 0; y < 6; y++) for (let x = 0; x < M.W; x++) M.own[y * M.W + x] = G.C.OWN_NONE;
  must(G.paths.installEntrance({ x: 33, y: 5, dir: 2, stub }), 'entrance');
  return G.paths.entrances()[0];
}
const lay = (G, x, y) => { if (!G.paths.at(x, y)) must(G.paths.place({ x, y, style: 'tarmac' }, FREE), 'path ' + x + ',' + y); };
const builtOn = (G, x, y) => G.map.elementsAt(x, y).some((el) => el.t !== 'path');

export default async function (G, t) {
  const GU = G.guests, P = G.paths, Wk = G.walk, M = G.map;

  // ---- review-sim 2: a gate with nothing behind it sells no tickets
  {
    const gate = flatPark(G, 21, 0);
    t.ok(!P.at(gate.x, gate.y + 1), 'no path behind the gate');
    G.sim.step(40 * DAY);
    const tot = GU.totals();
    t.ok(tot.spawned >= 5, 'guests still turn up: ' + tot.spawned);
    t.eq(tot.entered, 0, 'nobody enters a park without a path behind the gate');
    t.eq(G.park.stats().admissions, 0, 'and nobody is charged');
    t.eq(G.park.stats().admissionIncome, 0, 'no admission income');
    t.ok(tot.why.noWayIn >= 3 && !tot.why.lost, 'they are turned away at the gate: ' + JSON.stringify(tot.why));
    const told = G.news.items().filter((n) => n.key === 'guest.news.noWayIn').length;
    t.ok(told >= 1 && told <= 2, 'the player is told, at most once a month: ' + told);
    t.ok(G.park.wordOfMouth() < G.park.WORD_NEUTRAL, 'and the park gets a bad name for it: ' + G.park.wordOfMouth());
    t.ok(G.t('guest.th.noWayIn') !== 'guest.th.noWayIn' && G.t('guest.news.noWayIn') !== 'guest.news.noWayIn', 'strings exist');
    for (let k = 1; k <= 6; k++) lay(G, gate.x, gate.y + k);
    G.sim.step(20 * DAY);
    t.ok(GU.totals().entered >= 3, 'with a street behind the gate they come in: ' + GU.totals().entered);
    t.eq(GU.totals().entered, G.park.stats().admissions, 'each of them through the turnstile');
    t.deepEq(G.errors.list, [], 'no errors');
  }

  // ---- review-sim 4: a stranded guest walks round what is built, never through it, and never across the boundary
  {
    const gate = flatPark(G, 22, 3);
    G.park.setOpen(false);                                    // no arrivals: only the guests placed below
    G.state.park.open = true;
    G.park.setEntryFee({ fee: 0 });
    const def = G.rides.type('carousel'), x0 = 20 - (def.w >> 1), y0 = 21;
    must(G.rides.build({ type: 'carousel', x: x0, y: y0, dir: 0 }, FREE), 'carousel');
    const row = y0 + def.h;                                   // a street right behind the ride, three tiles wider on both sides
    for (let x = x0 - 3; x < x0 + def.w + 3; x++) lay(G, x, row);
    t.ok(builtOn(G, 20, y0) && !builtOn(G, 20, 20), 'the ride lies between the guest and the street');
    const g = GU.spawnAt(x0 - 3, row);
    Wk.placeFree(g, 20.5, 20.5);
    let through = 0, joined = -1;
    for (let i = 0; i < 1200 && joined < 0; i++) {
      G.sim.step(1);
      if (builtOn(G, Math.floor(g.x), Math.floor(g.y))) through++;
      if (Wk.onPath(g)) joined = i;
    }
    t.eq(through, 0, 'he never walks through the ride');
    t.ok(joined > 0 && g.ty === row && g.in === 1, 'he walks round it to the street: ' + joined + ' ticks, at ' + g.tx + ',' + g.ty);

    // walled in by water: no walk over the pond
    const h = GU.spawnAt(x0 - 3, row);
    for (let y = 38; y <= 42; y++) for (let x = 38; x <= 42; x++) if (x !== 40 || y !== 40) M.setWater(x, y, M.minZ(x, y) + 2, { force: true, ignoreOwnership: true });
    lay(G, 40, 44);
    t.ok(M.waterZ(40, 41) > 0, 'the pond is there');
    Wk.placeFree(h, 40.5, 40.5);
    let wet = 0;
    for (let i = 0; i < 300; i++) { G.sim.step(1); if (M.waterZ(Math.floor(h.x), Math.floor(h.y))) wet++; }
    t.eq(wet, 0, 'he does not wade through the pond');
    // (Until stage 5a he was put at the gate. Nobody is carried now: he stays, the player is told and can fetch him.)
    for (let i = 0; i < 400; i++) G.sim.step(1);
    t.ok(h.s === GU.ST.LEAVE && h.in === 1 && Math.floor(h.x) === 40 && Math.floor(h.y) === 40, 'he wants to go home and stays where he is: nobody carries him to the gate');
    t.ok(h.th.some((th) => th[0] === 'lost') && GU.totals().why.lost === 1, 'lost, and counted once');
    const told = G.news.items().filter((n) => n.key === 'guest.news.trapped');
    t.eq(told.length, 1, 'the player is told, once');
    t.deepEq(told[0].focus, { kind: 'guest', id: h.id }, 'with the guest to look at');
    GU.refresh();
    t.ok(GU.stats().lost >= 1 && G.park.input('lost') >= 1 && GU.activityId(h) === 'leave', 'he counts as a lost guest for the rating and the advisor');
    for (const lang of ['en', 'zh']) { G.i18n.setLang(lang); t.ok(G.t('guest.news.trapped') !== 'guest.news.trapped', lang + ' text of the news'); }
    G.i18n.setLang('en');
    for (let i = 0; i < 1500; i++) G.sim.step(1);
    t.ok(h.s === GU.ST.LEAVE && Math.floor(h.x) === 40 && Math.floor(h.y) === 40 && GU.totals().why.lost === 1, 'three weeks later he is still there, counted once');
    t.eq(G.news.items().filter((n) => n.key === 'guest.news.trapped').length, 1, 'and the news was not repeated within the month');
    // the hand fetches him: put on a footpath he walks out by himself
    t.ok(GU.pickUp({ id: h.id }).ok && GU.drop({ id: h.id, x: gate.x, y: gate.y + 2 }).ok, 'picked up and put down behind the gate');
    for (let i = 0; i < 600 && h.s !== GU.ST.GONE; i++) G.sim.step(1);
    t.eq(h.s, GU.ST.GONE, 'he leaves through the gate');

    // outside the park: the nearest path is inside, one tile away; the only way in is the gate
    const before = GU.totals().entered, adm = G.park.stats().admissions;
    lay(G, 30, 6); lay(G, 30, 7);
    const a = GU.spawn();
    t.ok(a && !a.in, 'an arriving guest');
    Wk.placeFree(a, 30.5, 5.5);
    let inside = 0, viaGate = false;
    for (let i = 0; i < 600 && a.s !== GU.ST.GONE; i++) {
      G.sim.step(1);
      if (Math.floor(a.x) === gate.x && Math.floor(a.y) === gate.y) viaGate = true;
      if (!viaGate && M.isOwned(Math.floor(a.x), Math.floor(a.y))) inside++;
    }
    t.eq(inside, 0, 'he does not slip in over the lawn');
    t.ok(viaGate && a.in === 1, 'he walks along the boundary to the gate');
    t.eq(GU.totals().entered - before, G.park.stats().admissions - adm, 'and is counted at the turnstile');
    t.deepEq(G.errors.list, [], 'no errors');
  }

  // ---- review-sim 5: rides nobody has ridden are no park value; a ride's worth is phased in over a week
  {
    flatPark(G, 23, 3);
    G.park.setOpen(false);
    const R = G.rides, E = G.economy, O = G.objectives;
    O.set({ type: 'parkValue', value: 100000, by: 1 });
    const idle = [];
    for (let k = 0; k < 4; k++) idle.push(R.get(must(R.build({ type: 'ship', x: 8 + 8 * k, y: 40, dir: 0 }, FREE), 'ship').id));
    const cost = idle.reduce((a, r) => a + r.cost, 0), worth = idle.reduce((a, r) => a + R.valueOf(r), 0);
    t.ok(worth > 100000, 'four ships would have met the target on paper: ' + worth);
    t.eq(E.parkValue(), 0, 'rides without huts that never opened add nothing');
    t.eq(E.assetValue(idle[0]), 0);
    G.sim.step(30 * DAY);
    t.eq(O.status(), 'lost', 'so building them on the last day wins nothing');
    t.eq(E.parkValue(), 0, 'not even after a month of standing there');
    t.ok(idle.reduce((a, r) => a + R.refund(r), 0) <= cost, 'and selling them pays back no more than they cost');

    // a working ride: huts, a path, open, one rider
    const ride = R.get(must(R.build({ type: 'carousel', x: 20, y: 20, dir: 0 }, FREE), 'carousel').id);
    for (const role of ['entrance', 'exit']) {
      const spot = R.hutSpots(ride, role).find((sp) => !M.elementsAt(sp.x, sp.y).length);
      must(R.placeHut({ id: ride.id, role, x: spot.x, y: spot.y }, FREE), role);
      lay(G, spot.x + G.DX[spot.dir], spot.y + G.DY[spot.dir]);
    }
    must(R.setStatus({ id: ride.id, status: 'open' }), 'open');
    t.eq(E.assetValue(ride), 0, 'open but not ridden yet');
    must(R.join(ride, 987654), 'join');
    for (let i = 0; i < 40 && !R.stats(ride).customers; i++) G.sim.step(10);
    t.ok(R.stats(ride).customers > 0, 'a rider');
    const early = E.assetValue(ride);
    t.ok(early >= 0 && early < R.valueOf(ride) * 0.5, 'a new ride counts for little: ' + early + ' of ' + R.valueOf(ride));
    G.sim.step(7 * DAY);
    t.eq(E.assetValue(ride), R.valueOf(ride), 'and in full after a week');
    t.eq(E.parkValue(), R.valueOf(ride), 'which is then the park value');
    t.deepEq(G.errors.list, [], 'no errors');
  }
}
