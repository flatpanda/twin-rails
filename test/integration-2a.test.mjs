// Wave 2A integration checks (docs/fusion/PLAN.md 3.2a), the parts that need
// several tracks' work together: the door breakdowns of G-RIDECORE's kinds on
// G-FLAT's enclosed rides hold or let off the riders, block the line and are
// fixed by a mechanic (G-STAFF); the riders think G-GUESTS' stuckOnRide and
// rideDoors; G-RIDECORE's shelter share lowers what the rain takes from a
// tunnelled coaster's ratings and from its draw (G-GUESTS' survey exposure).
const FREE = { free: true, unlocked: true };

export default async function (G, t) {
  const R = G.rides;
  const has = (g, code) => !!g && g.th.some((th) => th[0] === code);

  // ------------------------------------------------ door and restraint breakdowns in a park
  {
    t.ok(R.type('crookedHouse') && R.type('cinema3d') && R.type('topSpin'), 'the door rides and topSpin exist');
    t.deepEq(R.type('crookedHouse').breakdowns, ['doorsShut', 'doorsOpen'], 'crookedHouse: door faults only');
    t.ok(['doorsShut', 'doorsOpen'].every((k) => R.type('cinema3d').breakdowns.includes(k)), 'the cinema has door faults');
    t.eq(R.reactionOf('doorsShut'), 'stop'); t.eq(R.reactionOf('doorsOpen'), 'unload');

    G.scenarios.startSandbox({ style: 'plains', size: 80, seed: 9, noMoney: false, allUnlocked: true });
    const e = G.paths.entrances()[0];
    G.terrain.clear({ x0: e.x - 20, y0: e.y - 40, x1: e.x + 20, y1: e.y - 1 }, FREE);
    const b = new G.scenarios.Builder(e, FREE), q = { gap: 4 };
    b.flat(-18, 1, 18, 30);
    b.street(0, 1, 0, 24);
    const rides = { crookedHouse: b.ride('crookedHouse', -1, 3, q), cinema3d: b.ride('cinema3d', 1, 3, q), topSpin: b.ride('topSpin', -1, 9, q) };
    b.shop('sodaStand', 1, 10); b.shop('restroom', 1, 11);
    b.furnish(0, 2, 0, 24, 2);
    for (const s of ['handyman', 'mechanic', 'mechanic']) G.staff.hire({ type: s }, FREE);
    G.park.setEntryFee({ fee: 600 });
    G.weather.setFixed('fair');
    t.deepEq(b.log, [], 'the park builds');
    for (const id in rides) t.ok(rides[id] && rides[id].status === 'open', id + ' is open');
    G.debug.guests(300);
    G.sim.step(R.MONTH / 4);

    /** Run until the ride is in a run with riders on board (fixing any breakdown of its own on the way). */
    const running = (r) => {
      for (let n = 0; n < 20000; n++) {
        if (r.ph === 'run' && r.riders.length && !r.broken && G.state.clock.tick - r.pt < r.runT - 60) return true;
        if (r.broken) R.fix(r);
        G.sim.step(1);
      }
      return false;
    };
    /** Run until a mechanic has fixed it (R.autoService is off once staff exist); ticks taken, or -1. */
    const fixed = (r) => {
      const t0 = G.state.clock.tick;
      let mech = 0;
      for (let n = 0; n < 8000 && r.broken; n++) { mech = r.broken.mech || mech; G.sim.step(1); }
      return r.broken || !mech || R.autoService ? -1 : G.state.clock.tick - t0;
    };
    const log = [];
    const riders = (r) => r.riders.map((id) => G.guests.get(id)).filter(Boolean);

    for (const id of ['crookedHouse', 'cinema3d']) {
      const r = rides[id];
      // doors stuck shut: the riders wait inside, nobody joins, a mechanic opens them, the show goes on
      t.ok(running(r), id + ' runs with riders');
      let on = riders(r), n0 = r.riders.length, c0 = r.st.cycles;
      t.ok(R.breakDown(r, 'doorsShut') && r.broken.hold === true, id + ': doors stuck shut hold the riders');
      G.sim.step(80);
      t.ok(r.broken && r.ph === 'run' && r.riders.length === n0, id + ': still on board while broken (' + r.riders.length + ' of ' + n0 + ')');
      t.ok(!R.canJoin(r), id + ': nobody may join the line of a broken ride');
      t.ok(on.some((g) => has(g, 'rideDoors')), id + ': the riders think rideDoors');
      t.ok(!on.some((g) => has(g, 'stuckOnRide')), id + ': a door fault is not a restraint fault');
      const took = fixed(r);
      t.ok(took >= 0, id + ': a mechanic fixes the doors (' + took + ' more ticks)');
      log.push(id + ' doorsShut: ' + n0 + ' held, fixed in ' + (80 + took) + ' ticks');
      for (let n = 0; n < 3000 && r.st.cycles === c0; n++) G.sim.step(1);
      t.ok(r.st.cycles > c0, id + ': the held run finishes after the repair');

      // doors will not close: the riders are let off with a refund and think rideDoors; the ride waits for a mechanic
      t.ok(running(r), id + ' runs with riders again');
      on = riders(r);
      t.ok(R.breakDown(r, 'doorsOpen') && r.broken.hold === false, id + ': doors that will not close do not hold');
      t.eq(r.ph, 'unload', id + ': the riders are let off');
      for (let n = 0; n < 600 && r.riders.length; n++) G.sim.step(1);
      t.eq(r.riders.length, 0, id + ': everybody is off');
      t.ok(on.length && on.every((g) => has(g, 'rideDoors')), id + ': each of them thinks rideDoors');
      log.push(id + ' doorsOpen: ' + on.length + ' let off');
      G.sim.step(60);
      t.ok(r.broken && r.ph !== 'run' && !R.canJoin(r), id + ': no run and no line until the repair');
      t.ok(fixed(r) >= 0, id + ': a mechanic fixes them');
      for (let n = 0; n < 6000 && r.ph !== 'run'; n++) G.sim.step(1);
      t.eq(r.ph, 'run', id + ': and the ride runs again');
    }
    // restraints jammed shut on a spinning ride: the riders think stuckOnRide
    {
      const r = rides.topSpin;
      t.ok(running(r), 'topSpin runs with riders');
      const on = riders(r);
      t.ok(R.breakDown(r, 'restraint') && r.broken.hold, 'topSpin: restraints jammed hold the riders');
      G.sim.step(80);
      t.ok(on.some((g) => has(g, 'stuckOnRide')), 'topSpin: the riders think stuckOnRide');
      t.ok(fixed(r) >= 0, 'topSpin: a mechanic frees them');
    }
    console.log('      ' + log.join('; '));
    t.eq(G.errors.count, 0, 'no errors: ' + G.errors.list.join(' | '));
  }

  // ------------------------------------------------ shelter: a tunnelled coaster in the rain
  {
    const H = t.fresh(), T = H.track, RR = H.rides, U = { unlocked: true };
    H.newGame({ seed: 9, mapSize: 64, generator: H.mapgen.flat, noMoney: true });
    const M = H.map, x0 = 14, y0 = 20, LAYOUT = 'stn*2 bst tr3 tr3 s00*4 tr3 tr3';
    // a plateau 20 zu high with a notch for the station: the rest of the circuit runs in a tunnel
    for (let y = 10; y < 36; y++) for (let x = 8; x < 40; x++) M.flattenTile(x, y, 20, { free: true });
    for (let x = x0; x < x0 + 3; x++) M.flattenTile(x, y0, 0, { free: true });
    const build = (x, y, z) => {
      const st = T.start({ type: 'steelCoaster', x, y, dir: 1, z }, U);
      if (!st.ok) { t.ok(false, 'start ' + st.err); return null; }
      const ride = RR.get(st.id);
      for (const p of T.parse(LAYOUT)) { const r = T.add({ id: ride.id, piece: p.p }, U); if (!r.ok) { t.ok(false, 'add ' + p.p + ': ' + r.err); return null; } }
      return ride;
    };
    const tun = build(x0, y0, 0), open = build(x0, 48);
    if (tun && open) {
      t.ok(tun.tk.closed && open.tk.closed, 'two closed circuits of the same layout');
      t.near(T.shelteredShare(tun), 1, 1e-9, 'the tunnelled one is all under cover');
      const share = T.shelteredShare(open);
      t.ok(share > 0 && share < 0.5, 'the open one: only its station: ' + share.toFixed(2));
      for (const r of [tun, open]) t.ok(H.trains.testRun(r, 8000).ok, 'a test lap of the ' + (r === tun ? 'tunnelled' : 'open') + ' circuit');

      const wx = H.weather.get;
      const rated = (rain) => {
        H.weather.get = () => ({ kind: rain ? 'rain' : 'fair', rain, temp: 15, cloud: rain ? 1 : 0.2 });
        return [tun, open].map((r) => { RR.computeRatings(r); return { e: r.ratings.excitement, wf: r.mods.weather }; });
      };
      const [tf, of] = rated(0), [tw, ow] = rated(1);
      H.weather.get = wx;
      console.log('      full rain: tunnelled coaster excitement ' + tf.e + ' -> ' + tw.e + ', open ' + of.e + ' -> ' + ow.e);
      t.ok(tw.wf >= 1 && ow.wf < 0.8, 'rain weather factor: tunnelled ' + tw.wf + ', open ' + ow.wf);
      t.ok(tw.e >= tf.e && ow.e < of.e * 0.8, 'in the rain the tunnelled coaster keeps its excitement (' + tf.e + ' -> ' + tw.e + '), the open one loses (' + of.e + ' -> ' + ow.e + ')');
      // the guests' rain draw goes by the same exposure: under cover (at most ROOFED 0.4) a ride gains in the rain
      t.eq(H.guests.exposureOf(tun), 0, 'the guests see the tunnelled coaster as dry');
      t.near(H.guests.exposureOf(open), RR.exposureOf(open), 1e-9, 'and the open one as exposed as the ratings do');
      t.ok(H.guests.exposureOf(open) > 0.4, 'which is too open to count as under cover: ' + H.guests.exposureOf(open).toFixed(2));
    }
  }
}
