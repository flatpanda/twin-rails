// G.trains.follow (src/47-trains.js): the target a camera polls to follow a train. A train on the open
// line, in a tunnel, in a wreck and after the rebuild, a train that was taken off, a ride that was removed.
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains, M = G.map;
  const FREE = { free: true, unlocked: true };
  const newGame = () => { G.newGame({ seed: 9, mapSize: 64, generator: G.mapgen.flat, noMoney: true }); R.autoService = true; };

  // ---------------------------------------------- nothing to follow
  newGame();
  t.eq(typeof TR.follow(999, 0), 'function'); t.eq(TR.follow(999, 0)(), null, 'no such ride');
  const flat = R.build({ type: 'carousel', x: 40, y: 40, dir: 0 }, FREE);
  t.ok(flat.ok, flat.err); t.eq(TR.follow(flat.id, 0)(), null, 'a ride without track');

  // ---------------------------------------------- on the line and through a tunnel
  // a ridge two land steps high across the straight after the station; the railway is dug through it
  for (let x = 30; x <= 33; x++) for (let y = 20; y <= 24; y++) t.ok(M.raiseTile(x, y, 2, {}).ok);
  const dug = T.placeDesign({ design: { type: 'miniRailway', pieces: 'stn*3 s00*14 tr3 tr3 s00*17 tr3 tr3' }, x: 20, y: 22, dir: 1, dig: true }, FREE);
  t.ok(dug.ok, dug.err);
  {
    const ride = R.get(dug.id), rt = T.rt(ride), type = R.typeOf(ride), len = ride.op.cars * type.car.len, z0 = rt.P[0].z;
    t.ok(rt.UG, 'the layout has track below the surface');
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    const f = TR.follow(ride.id, 0), g = TR.follow(ride.id, 1), o = {}, o2 = {}, pose = {};
    t.eq(f(o), o, 'the object given is filled and returned');
    t.eq(o.state, 'train'); t.eq(o.under, false);
    let under = 0, open = 0, jump = 0, prev = null, enter = null, leave = null;
    for (let i = 0; i < 2600; i++) {
      G.sim.step(1);
      const p = f(o), tr = ride.tk.trains[0];
      t.ok(p === o && p.state === 'train');
      TR.pose(rt, ((tr.s - len / 2) % rt.L + rt.L) % rt.L, pose);
      if (Math.abs(p.x - pose.x) + Math.abs(p.y - pose.y) + Math.abs(p.z - pose.z) > 1e-9) t.fail('not at the middle of the train at tick ' + i);
      if (prev) jump = Math.max(jump, Math.hypot(p.x - prev[0], p.y - prev[1]) * 4);
      if (p.under) { under++; if (!enter) enter = [p.x, p.y, p.z]; leave = [p.x, p.y, p.z]; } else open++;
      prev = [p.x, p.y];
      if (i === 300) {
        // half a tick on: between this tick's place and the next one's
        const a = f(o2, 0.5), ax = a.x, ay = a.y;
        t.near(Math.hypot(ax - p.x, ay - p.y) * 4, tr.st === 'run' ? tr.v / 60 : 0, 1e-6, 'alpha moves the point on by half a tick of travel');
      }
    }
    t.ok(under > 20 && open > 500, 'the train was followed through the tunnel: ' + under + ' ticks under, ' + open + ' in the open');
    t.ok(enter[2] === z0 && leave[2] === z0 && M.surfaceZ(enter[0], enter[1]) >= z0 + 3.9, 'under the hill the point keeps to the rails: z ' + enter[2] + ' below land at ' + M.surfaceZ(enter[0], enter[1]));
    t.ok(jump > 0.05 && jump <= type.powered / 30 + 1e-6, 'it never jumps: at most ' + jump.toFixed(3) + ' m a tick');
    t.ok(Math.abs(Math.hypot(o.tx, o.ty) - 1) < 1e-9, 'a heading on the map');
    // the second train is another point
    const q = g();
    t.ok(q && q.state === 'train' && Math.hypot(q.x - o.x, q.y - o.y) > 1, 'train 1 is followed on its own');

    // ---------------------------------------------- a train that is taken off, a ride that is removed
    t.ok(TR.follow(ride.id, 5)() === null, 'no train of that number');
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    G.sim.step(3000);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 1 }).ok, 'one train only');
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    G.sim.step(5);
    t.eq(ride.tk.trains.length, 1);
    t.eq(g(), null, 'train 1 was taken off: nothing to follow');
    const again = f();
    t.ok(again && again.state === 'train', 'train 0 was replaced by a new one and is found again by its number');
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    G.sim.step(3000);
    t.ok(R.demolish({ id: ride.id }, FREE).ok);
    t.eq(f(), null, 'the ride was removed'); t.eq(f(o), null, 'and stays gone');
  }

  // ---------------------------------------------- a wreck
  {
    newGame();
    const r = T.placeDesign({ design: 'oldTimber', x: 20, y: 30, dir: 1 }, FREE), ride = R.get(r.id), rt = T.rt(ride);
    t.ok(R.setOption({ id: ride.id, key: 'trains', value: 2 }).ok);
    R.setGuestHandler({ onBoard: () => true, onExit: () => {} });
    let crashed = null;
    G.events.on('rideCrash', (rd) => { if (rd === ride) crashed = G.state.clock.tick; });
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    const f0 = TR.follow(ride.id, 0), f1 = TR.follow(ride.id, 1), a = {}, b = {};
    let broke = false, last = null;
    for (let i = 0; i < 12000 && !crashed; i++) {
      G.sim.step(1);
      last = [Object.assign({}, f0(a)), Object.assign({}, f1(b))];
      const tr = ride.tk.trains, out = tr.find((x) => x.st === 'run' && x.s > rt.holds[1].s + 30 && x.s < rt.holds[2].s0), home = tr.find((x) => x.st === 'load');
      if (!broke && out && home && i > 600) { broke = true; t.ok(R.breakDown(ride, 'brakes')); }
    }
    t.ok(crashed && ride.tk.wreck && ride.tk.trains.length === 0, 'two trains met: a wreck');
    const wk = ride.tk.wreck, p0 = f0(a), p1 = f1(b);
    t.ok(p0 && p1 && p0.state === 'wreck' && p1.state === 'wreck', 'both followers are at the wreck now');
    // (the tick before, the trains stood within a train's length of each other, and the wreck is there)
    for (const [p, was] of [[p0, last[0]], [p1, last[1]]]) t.ok(Math.hypot(p.x - was.x, p.y - was.y) < 6, 'the view has no far jump to make: ' + Math.hypot(p.x - was.x, p.y - was.y).toFixed(1) + ' tiles');
    t.ok(Math.hypot(p0.x - wk.x, p0.y - wk.y) < 4, 'at the place of the crash');
    const xs = wk.cars.map((c) => c.p[0]), ys = wk.cars.map((c) => c.p[1]);
    t.ok(p0.x >= Math.min(...xs) && p0.x <= Math.max(...xs) && p0.y >= Math.min(...ys) && p0.y <= Math.max(...ys), 'among the cars');
    G.sim.step(TR.WRECK * 4);
    const rest = f0(a);
    t.ok(rest && rest.state === 'wreck' && wk.s === 1, 'the wreck lies there, and the follower with it');
    const rx = rest.x, ry = rest.y;
    G.sim.step(100);
    t.ok(f0(a).x === rx && a.y === ry, 'at rest');
    // a follower that starts now (a view opened later, a saved game loaded) finds the wreck too
    t.eq(TR.follow(ride.id, 0)().state, 'wreck');
    // rebuilt: the new train 0 stands in the station
    if (ride.broken) R.fix(ride);
    t.ok(TR.rebuild({ id: ride.id }, FREE).ok);
    const back = f0(a), stn = rt.P[0];
    t.ok(back && back.state === 'train' && Math.hypot(back.x - stn.x, back.y - stn.y) < 6 && back.v === 0, 'after the rebuild the new train is followed, in the station');
    t.ok(f1(b) && b.state === 'train', 'and train 1 where it waits');
  }
  t.eq(G.errors.count, 0, 'no errors: ' + JSON.stringify(G.errors.last));
}
