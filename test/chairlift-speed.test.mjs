// The operator's cable speed of a chairlift (ride.op.cableSpeed, tenths of
// a m/s; src/47-trains.js): option range, default, lap time, re-measure,
// save round trip and the migration of older saves.
export default async function (G, t) {
  const U = { unlocked: true };
  const start = (g) => {
    g.newGame({ seed: 9, mapSize: 64, generator: g.mapgen.flat, noMoney: true });
    g.rides.autoService = true;
    const r = g.track.placeDesign({ design: 'ridgeLine', x: 20, y: 30, dir: 1 }, U);
    if (!r.ok) throw new Error('placeDesign ridgeLine: ' + r.err);
    return g.rides.get(r.id);
  };
  const ride = start(G), type = G.rides.typeOf(ride);
  t.ok(type.cable, 'ridgeLine is a cable ride');
  const o = G.rides.options(ride);
  t.ok(o.cableSpeed && o.cableSpeed.min === 15 && o.cableSpeed.max === 35, 'the cable speed is an operating option');
  t.eq(ride.op.cableSpeed, Math.round(type.powered * 10), 'it starts at the type speed');
  const slow = G.trains.estimate(ride).lap;
  t.ok(G.trains.testRun(ride, 12000).ok, 'a test lap at the type speed');
  const t0 = ride.tk.meas.time;
  t.near(ride.tk.meas.vmax, type.powered, 0.05, 'the chairs move at the cable speed');
  t.ok(!G.rides.setOption({ id: ride.id, key: 'cableSpeed', value: 40 }).ok, 'above the range is refused');
  t.ok(G.rides.setOption({ id: ride.id, key: 'cableSpeed', value: 35 }).ok, 'faster cable');
  t.ok(ride.tk.rem, 'the next lap is measured again');
  t.near(G.trains.estimate(ride).lap, slow * type.powered / 3.5, 0.5, 'the estimate follows the cable speed');
  for (let i = 0; i < 12000 && ride.tk.rem; i++) G.sim.step(1);
  t.ok(!ride.tk.rem, 'measured again');
  t.near(ride.tk.meas.vmax, 3.5, 0.05, 'the chairs move at the new speed');
  t.ok(ride.tk.meas.time < t0 * 0.7, 'and the lap is shorter: ' + ride.tk.meas.time + ' < ' + t0);

  // save round trip, and an older save without the option
  const text = G.save.serialize();
  const C = t.fresh();
  t.ok(C.save.load(text).ok);
  t.eq(C.rides.get(ride.id).op.cableSpeed, 35, 'the cable speed is saved');
  const doc = JSON.parse(text);
  delete doc.state.rides.list.find((r) => r.id === ride.id).op.cableSpeed;
  doc.state.mv = Object.assign({}, doc.state.mv, { trains: 2 });
  const D = t.fresh();
  t.ok(D.save.load(JSON.stringify(doc)).ok, 'an older save loads');
  t.eq(D.rides.get(ride.id).op.cableSpeed, Math.round(type.powered * 10), 'its chairlift runs at the type speed');
}
