// Late money sinks: ride upgrades (G.rides.upgrade) and landmarks
// (G.scenery landmark pieces, SC.parkScore).
export default async function (G, t) {
  const R = G.rides, SC = G.scenery, M = G.map, F = G.finance;
  const MONTH = G.C.DAYS_PER_MONTH * G.C.TICKS_PER_DAY;
  G.content.available = () => true;
  G.newGame({ seed: 4, mapSize: 32, generator: G.mapgen.flat, scenario: { cash: 50000000 } });
  if (G.weather && G.weather.setFixed) G.weather.setFixed('fair');
  const build = (type, x, y) => { const r = R.build({ type, x, y, dir: 0 }, { free: true }); t.ok(r.ok, 'built ' + type + ' ' + (r.err || '')); return R.get(r.id); };

  // ---- ride upgrades
  const car = build('carousel', 4, 4), slide = build('slide', 10, 4);
  const type = R.typeOf(car);
  t.eq(Object.keys(R.UPGRADES).sort().join(), 'drive,gates,lights');
  for (const u of ['drive', 'lights', 'gates']) {
    t.ok(R.upgradeFits(car, u), 'a carousel can have ' + u);
    t.eq(R.upgradeCost(car, u), R.UPGRADES[u].base + Math.round(type.cost * R.UPGRADES[u].share / 100) * 100, u + ': a sum plus a share of the building cost');
  }
  G.i18n.setLang('en');
  t.ok(!R.upgradeFits(slide, 'drive'), 'a ride that cannot break down has no drive to better');
  t.eq(R.upgrade({ id: slide.id, upgrade: 'drive' }).err, 'ride.err.noUpgrade');
  t.eq(R.upgrade({ id: car.id, upgrade: 'wings' }).err, 'ride.err.noUpgrade');
  t.eq(R.upgrade({ id: 9999, upgrade: 'drive' }).err, 'ride.err.noRide');

  // test mode costs nothing and changes nothing
  let cash = F.cash(), cost0 = car.cost;
  let r = R.upgrade({ id: car.id, upgrade: 'lights' }, { test: true });
  t.ok(r.ok); t.eq(r.cost, R.upgradeCost(car, 'lights')); t.eq(F.cash(), cash); t.ok(!R.hasUpgrade(car, 'lights'));

  // lights: excitement times 1.06, paid from cash, added to the ride's cost
  R.computeRatings(car);
  const e0 = car.ratings.excitement;
  r = R.upgrade({ id: car.id, upgrade: 'lights' });
  t.ok(r.ok); t.eq(F.cash(), cash - r.cost, 'paid'); t.eq(car.cost, cost0 + r.cost, 'the ride is worth more');
  t.near(car.ratings.excitement, e0 * 1.06, 0.011, 'excitement +6 %');
  t.eq(R.upgrade({ id: car.id, upgrade: 'lights' }).err, 'ride.err.upgraded', 'once only');
  t.eq(F.recent('construction', 1), -r.cost, 'booked as construction');

  // gates: boards and unloads in half the time, so more rides a month
  const cap0 = R.capacityPerMonth(car);
  t.ok(R.upgrade({ id: car.id, upgrade: 'gates' }).ok);
  const cap1 = R.capacityPerMonth(car);
  t.ok(cap1 > cap0 * 1.05 && cap1 < cap0 * 1.3, 'more guests a month: ' + cap0 + ' -> ' + cap1);
  t.eq(R.capacity(car), type.capacity, 'the same seats');

  // drive: more reliable now, and half the loss to wear later (against a twin without it)
  const twin = build('carousel', 4, 10);
  t.ok(R.upgrade({ id: car.id, upgrade: 'drive' }).ok);
  car.built = twin.built;
  G.sim.step(MONTH * 12);
  // (reliability is recomputed with the ride's statistics bucket: step until both have been)
  G.sim.step(MONTH);
  car.inspected = twin.inspected = G.state.clock.tick - 1;
  G.sim.step(MONTH / 2);
  t.ok(car.rel > twin.rel + 8, 'a year on the upgraded ride is the more reliable: ' + car.rel + ' against ' + twin.rel);

  // a save keeps the upgrades; a ride without any has no field
  const save = JSON.parse(JSON.stringify(G.state));
  t.eq(JSON.stringify(save.rides.list.find((q) => q.id === car.id).up), '{"lights":1,"gates":1,"drive":1}');
  t.eq(save.rides.list.find((q) => q.id === twin.id).up, undefined);

  // ---- landmarks
  G.newGame({ seed: 4, mapSize: 32, generator: G.mapgen.flat, scenario: { cash: 500000000 } });
  const lms = SC.list('landmark');
  t.eq(lms.length, 3, 'three landmarks');
  for (const d of lms) {
    t.ok(d.cost >= 300000, d.id + ' costs thousands: ' + d.cost);
    t.ok(d.landmark && d.place === 'big' && d.score >= 200, d.id);
  }
  t.eq(SC.parkScore(), 0, 'an empty park');
  // ordinary scenery: the figure the park rating always read
  for (let i = 0; i < 20; i++) t.ok(SC.place({ id: 'fountain.tiered', x: 2 + i, y: 28 }).ok);
  const base = 1 - Math.exp(-SC.totals().value / 1500000);
  t.near(SC.parkScore(), base, 1e-9, 'without a landmark: what was spent, as before');
  t.near(G.park.input('scenery'), SC.parkScore(), 1e-9, 'the park rating reads it');
  // one landmark: half of what is missing; the same kind twice counts once; a second kind half again
  cash = F.cash();
  r = SC.place({ id: 'landmark.beacon', x: 4, y: 4, dir: 0 });
  t.ok(r.ok, 'placed ' + (r.err || '')); t.eq(F.cash(), cash - 480000);
  const b1 = 1 - Math.exp(-SC.totals().value / 1500000);
  t.eq(SC.totals().landmarks, 1);
  t.near(SC.parkScore(), b1 + (1 - b1) * 0.5, 1e-9);
  t.ok(SC.place({ id: 'landmark.beacon', x: 10, y: 4, dir: 0 }).ok);
  t.eq(SC.totals().landmarks, 1, 'two of a kind are one kind');
  t.ok(SC.place({ id: 'landmark.glasshouse', x: 16, y: 4, dir: 0 }).ok, 'a 4 x 3 piece');
  t.eq(SC.totals().landmarks, 2);
  const b2 = 1 - Math.exp(-SC.totals().value / 1500000);
  t.near(SC.parkScore(), b2 + (1 - b2) * 0.75, 1e-9);
  t.ok(SC.scoreAt(5, 5, 3) >= 260, 'a ride beside it has the scenery: ' + SC.scoreAt(5, 5, 3));
  // removed: the kind is gone, half the price comes back
  cash = F.cash();
  t.ok(SC.remove({ x: 17, y: 5 }).ok);
  t.eq(SC.totals().landmarks, 1); t.eq(F.cash(), cash + 700000);
}
