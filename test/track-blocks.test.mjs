// Blocks of gravity rides (src/47-trains.js): hold points closer together than a train is long, and a
// randomised run of many layouts with two to four trains: nothing deadlocks, no two trains ever meet.
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains;
  const U = { unlocked: true };
  const fwd = (a, b, L) => { const d = (b - a) % L; return d < 0 ? d + L : d; };
  const build = (type, pieces) => {
    G.newGame({ seed: 9, mapSize: 64, generator: G.mapgen.flat, noMoney: true });
    R.autoService = true;
    const r = T.placeDesign({ design: { type, pieces, entrance: [0, 1], exit: [1, 1] }, x: 14, y: 30, dir: 1 }, U);
    if (!r.ok) throw new Error('placeDesign ' + pieces + ': ' + r.err);
    return R.get(r.id);
  };
  // Run a ride in test mode. -> null, or what went wrong: a standstill of all trains (longer than any stop
  // at a platform), two trains in the same place, a crash or a stall.
  const run = (ride, ticks) => {
    const rt = T.rt(ride), L = rt.L, len = ride.op.cars * R.typeOf(ride).car.len;
    let still = 0, last = '';
    for (let i = 0; i < ticks; i++) {
      G.sim.step(1);
      if (ride.broken) { R.fix(ride); continue; }
      if (ride.tk.fail) return ride.tk.fail + ' at tick ' + i;
      const trains = ride.tk.trains;
      let key = '';
      for (let a = 0; a < trains.length; a++) {
        key += trains[a].s.toFixed(2) + ' ';
        for (let b = 0; b < trains.length; b++) {
          if (a !== b && fwd(trains[b].s - len, trains[a].s, L) < len - 0.02) return 'trains ' + a + ' and ' + b + ' meet at ' + trains[a].s.toFixed(1) + ' m, tick ' + i;
        }
      }
      still = key === last ? still + 1 : 0;
      last = key;
      if (still > 600) return 'standstill at tick ' + i + ': ' + trains.map((q) => q.st + ' ' + q.s.toFixed(1) + ' hp' + q.hp).join(' | ');
    }
    return null;
  };

  // ---------------------------------------------- the deadlock of stage 5: chain, brake, chain
  {
    const OVAL = 'stn*3 s0u+ suu+ bku suu+ su0+ s00 tl3 tl3 s0d sdd*3 sd0 s00*4 tl3 tl3';
    const ride = build('steelCoaster', OVAL), rt = T.rt(ride), type = R.typeOf(ride);
    t.eq(rt.holds.map((h) => h.kind).join(' '), 'station chain brake chain', 'four hold points');
    // hold points 8.4 m, 4.3 m and 8.4 m apart: a train of five cars (11.5 m) held at the second chain
    // would still stand in the block behind the first
    t.ok(rt.holds[3].s - rt.holds[1].s > 5 * type.car.len && rt.holds[1].s - rt.holds[0].s < 5 * type.car.len);
    ride.op.cars = 5;
    t.eq(TR.maxTrains(ride), 1, 'five cars: one hold point besides the station holds a train, so one train');
    ride.op.cars = 3;
    t.eq(TR.maxTrains(ride), 2, 'three cars (6.9 m): station, first chain and second chain hold; two trains');
    for (const cars of [3, 4, 5, 6]) {
      ride.op.cars = cars; ride.op.trains = 3;
      t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
      const n = ride.tk.trains.length, bad = run(ride, 12000);
      t.ok(!bad, cars + ' cars, ' + n + ' trains on chain, brake, chain: ' + bad);
      t.ok(ride.st.cycles >= 8, 'laps are run: ' + ride.st.cycles);
      t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
      G.sim.step(3000);
      t.eq(ride.tk.trains[0].st, 'idle', 'the trains come home when the ride closes');
    }
  }

  // ---------------------------------------------- random ovals
  // An oval: the station and a climb of chain, brake and plain pieces in random order on one side, the way
  // down with brakes and chains on the other, a half turn at either end. Gravity types only.
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const pick = (a) => a[rnd(a.length)];
  const layout = (flume) => {
    // level pieces: a brake, a chain, or plain (never more than two plain ones in a row on a coaster)
    let plain = 0;
    const level = (driven) => {
      const p = flume ? pick(['s00+', 's00', 's00']) : pick(driven || plain >= 2 ? ['brk', 's00+'] : ['brk', 's00+', 's00', 's00']);
      plain = p === 's00' ? plain + 1 : 0;
      return p;
    };
    const out = [], back = [];
    let rise = 0;
    for (let i = 2 + rnd(4); i > 0; i--) out.push('stn');
    for (let u = 1 + rnd(3); u > 0; u--) {
      for (let i = rnd(3); i > 0; i--) out.push(level());
      out.push('s0u+');
      for (let i = rnd(3); i > 0; i--) { out.push(!flume && rnd(3) === 0 ? 'bku' : 'suu+'); rise += 2; }
      out.push('su0+'); rise += 2; plain = 0;
    }
    out.push(level(true));
    let left = rise;
    back.push(level(true));
    while (left > 0) {
      const mid = Math.min((left - 2) / 2, rnd(3));
      back.push('s0d');
      for (let i = 0; i < mid; i++) back.push(!flume && rnd(4) === 0 ? 'bkd' : 'sdd');
      back.push('sd0'); left -= 2 + 2 * mid; plain = 0;
      for (let i = rnd(3); i > 0; i--) back.push(level());
    }
    while (back.length < out.length) back.push(level());
    while (out.length < back.length) out.splice(out.lastIndexOf('stn') + 1, 0, level());
    // the pieces next to the turns are driven on a coaster: a train must not stop in a plain turn
    if (!flume) { if (back[back.length - 1] === 's00') back[back.length - 1] = 'brk'; if (out[out.length - 1] === 's00') out[out.length - 1] = 'brk'; }
    return out.join(' ') + ' tl3 tl3 ' + back.join(' ') + ' tl3 tl3';
  };
  let ran = 0, multi = 0, most = 0, skipped = 0;
  const N = +process.env.BLOCK_LAYOUTS || 60;
  for (let k = 0; k < N; k++) {
    const flume = k % 3 === 2, pieces = layout(flume);
    const ride = build(flume ? 'logFlume' : 'steelCoaster', pieces), type = R.typeOf(ride), rt = T.rt(ride);
    ride.op.cars = flume ? 1 : 3 + rnd(6);
    ride.op.trains = 2 + rnd(3);
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok, pieces);
    const n = ride.tk.trains.length;
    t.ok(n >= 1 && n <= TR.maxTrains(ride));
    if (n < 2) { skipped++; continue; }
    const what = pieces + ' (' + ride.op.cars + ' cars, ' + n + ' trains, holds ' + rt.holds.map((h) => h.kind[0] + h.s.toFixed(0)).join(' ') + ')';
    const bad = run(ride, 20000);
    t.ok(!bad, what + ': ' + bad);
    t.ok(ride.st.cycles >= 10, what + ': ' + ride.st.cycles + ' departures in 20,000 ticks');
    ran++; if (n > 2) multi++; most = Math.max(most, n);
  }
  console.log('      random ovals: ' + ran + ' layouts with two or more trains (' + multi + ' with three or four, most ' + most + '), ' + skipped + ' with room for one only');
  t.ok(ran >= N / 3 && multi >= 5 && most >= 4, 'enough layouts with several trains: ' + ran + ', ' + multi + ', ' + most);
}
