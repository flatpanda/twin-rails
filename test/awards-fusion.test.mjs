// The award subjects ported from Lift Hill Tycoon (G-ECON item 3, aw-a):
// coasters, staff, toilets, water rides, rides of the player's own design,
// ride colours and gentle rides. Each is won by a park built for it and
// lost (not given, or left to lapse) by the same park one step short.
// The parks are made of ride records (G.rides.create, no map elements), so
// the judging is tested without the rest of the sim moving.
export default async function (G, t) {
  const A = G.awards, R = G.rides;
  const NEW = ['coasterCrown', 'staffPride', 'restroomStar', 'splashCup', 'drawingBoard', 'paintBox', 'gentleGrove'];
  for (const id of NEW) {
    t.ok(A.get(id) && A.get(id).positive, id + ' is a positive award');
    t.ok(G.i18n.has('award.' + id + '.name') && G.i18n.has('award.' + id + '.desc'), 'strings for ' + id);
  }

  let x = 0;
  const park = () => {
    G.newGame({ seed: 7, mapSize: 32, generator: G.mapgen.flat });
    G.state.park.guests = 0;
    x = 0;
  };
  const ride = (type, o = {}) => {
    const r = R.create(type, { x: (x++ % 30) + 1, y: 1, z: 0, colors: o.colors });
    r.status = o.status || 'open';
    if (R.isAttraction(r)) {
      r.tested = true;
      r.ratings = { excitement: o.ex === undefined ? 3 : o.ex, intensity: 3, nausea: 2 };
      r.mods = null;               // no weather, age or scenery adjustment: the excitement is the rating
      r.st.cust = o.cust === undefined ? 50 : o.cust;
      if (o.src) r.tk.src = o.src;
    }
    return r;
  };
  // (the park's ride aggregates are cached for a tick: each look is a tick later)
  const has = (id) => { G.state.clock.tick++; return A.eligible().indexOf(id) >= 0; };
  // the monthly judging: with only this award due it is the one given
  const judge = () => G.getModule('awards').monthly();

  // ---- coasters: four open coasters with excitement 6 or more, ridden by guests
  park();
  const cs = [];
  for (let i = 0; i < 4; i++) cs.push(ride(i % 2 ? 'loopCoaster' : 'steelCoaster', { ex: 6.4 }));
  t.ok(has('coasterCrown'), 'four thrilling coasters');
  cs[0].ratings.excitement = 5.9;
  t.ok(!has('coasterCrown'), 'one of them too tame');
  cs[0].ratings.excitement = 4.5; cs[0].mods = { fair: 6.5 };
  t.ok(has('coasterCrown'), 'judged in fair weather: rain does not take it away');
  cs[1].st.cust = 0;
  t.ok(!has('coasterCrown'), 'a coaster nobody has ridden does not count');
  cs[1].st.cust = 9; cs[2].status = 'closed';
  t.ok(!has('coasterCrown'), 'nor a closed one');
  cs[2].status = 'open';
  t.ok(!has('splashCup') && !has('drawingBoard'), 'coasters are not water rides, and no design source means not the player\'s');
  judge();
  t.ok(A.active().some((a) => a.id === 'coasterCrown'), 'won at the monthly judging');
  t.ok(G.news.items().some((n) => n.kind === 'award' && n.params && n.params.name && n.params.name.key === 'award.coasterCrown.name'), 'with news');

  // ---- staff: one on the payroll for every 25 guests, clean paths, nothing broken
  park();
  G.state.park.guests = 200;
  const style = G.content.list('path').find((d) => d.kind === 'path').id;
  t.ok(G.paths.place({ x: 10, y: 20, style }, { free: true }).ok, 'a path to hire staff on');
  const hire = (type) => t.ok(G.staff.hire({ type, x: 10, y: 20 }, { free: true }).ok, 'hire ' + type);
  for (let i = 0; i < 7; i++) hire(i % 2 ? 'handyman' : 'mechanic');
  t.ok(!has('staffPride'), '7 staff for 200 guests is not enough');
  hire('security');
  t.ok(has('staffPride'), '8 staff for 200 guests');
  const flat = ride('carousel');
  flat.broken = 'safety';
  t.ok(!has('staffPride'), 'not with a ride left broken');
  flat.broken = null;
  G.state.park.guests = 100;
  t.ok(!has('staffPride'), 'nor in a park of a hundred guests');

  // ---- toilets: four or more open, no more than 128 guests each, 200 guests or more
  park();
  G.state.park.guests = 400;
  const loos = [ride('restroom'), ride('restroom'), ride('restroom')];
  t.ok(!has('restroomStar'), 'three toilets for 400 guests');
  loos.push(ride('restroom'));
  t.ok(has('restroomStar'), 'four for 400');
  G.state.park.guests = 520;
  t.ok(!has('restroomStar'), 'four for 520 is too few');
  G.state.park.guests = 190;
  t.ok(!has('restroomStar'), 'nor a park of 190 guests');
  G.state.park.guests = 400; loos[2].status = 'closed';
  t.ok(!has('restroomStar'), 'a closed toilet does not count');
  loos[2].status = 'open';
  G.park.provide('needToilet', () => 40);
  t.ok(!has('restroomStar'), 'not while a tenth of the guests need one');
  G.park.provide('needToilet', () => 12);
  t.ok(has('restroomStar'), 'a few always do');

  // ---- water rides: three open, ridden, in a park with a crowd
  park();
  G.state.park.guests = 150;
  ride('logFlume'); ride('logFlume');
  t.ok(!has('splashCup'), 'two water rides');
  const raft = ride('raftRide');
  t.ok(has('splashCup'), 'three');
  raft.status = 'testing';
  t.ok(!has('splashCup'), 'a ride still in testing is not open');
  raft.status = 'open'; raft.st.cust = 0;
  t.ok(!has('splashCup'), 'a ride nobody has ridden does not count (it would be refunded in full)');
  raft.st.cust = 5; G.state.park.guests = 90;
  t.ok(!has('splashCup'), 'nor does an empty park win it');

  // ---- the player's own designs: three exciting tracked rides built or loaded by the player
  park();
  const ds = [ride('steelCoaster', { src: 'built', ex: 5.8 }), ride('logFlume', { src: 'library', ex: 6.2 }), ride('timberCoaster', { src: 'builtin', ex: 7 })];
  t.ok(!has('drawingBoard'), 'a built-in design is not the player\'s');
  ds.push(ride('mineTrain', { src: 'built', ex: 5.4 }));
  t.ok(!has('drawingBoard'), 'nor is a tame ride');
  ds[3].ratings.excitement = 5.6;
  t.ok(has('drawingBoard'), 'three of their own with excitement 5.5 or more');
  ds[3].st.cust = 0;
  t.ok(!has('drawingBoard'), 'one nobody has ridden does not count');
  ds[3].st.cust = 3;
  delete ds[0].tk.src;
  t.ok(!has('drawingBoard'), 'a ride from before the design source was recorded does not count');

  // ---- ride colours: six different main colours chosen by the player, among ten open rides
  park();
  G.state.park.guests = 150;
  const COL = ['#101010', '#202020', '#303030', '#404040', '#505050', '#606060', '#707070'];
  const painted = [];
  for (let i = 0; i < 10; i++) painted.push(ride(i % 2 ? 'carousel' : 'ship'));
  t.ok(!has('paintBox'), 'every ride in its own type\'s colours');
  for (let i = 0; i < 6; i++) painted[i].colors[0] = COL[Math.min(i, 4)];
  t.ok(!has('paintBox'), 'five colours');
  painted[5].colors[0] = COL[5];
  t.ok(has('paintBox'), 'six colours');
  painted[5].st.cust = 0;
  t.ok(!has('paintBox'), 'the colour of a ride nobody has ridden does not count');
  painted[5].st.cust = 8; G.state.park.guests = 90;
  t.ok(!has('paintBox'), 'nor in an empty park');
  G.state.park.guests = 150;
  painted[5].colors[0] = R.type(painted[5].type).colors[0];
  t.ok(!has('paintBox'), 'a ride painted back in its type\'s colours is no choice');
  painted[5].colors[0] = COL[6];
  painted[9].status = 'closed';
  t.ok(!has('paintBox'), 'nine open rides are too few');
  t.ok(!has('gentleGrove'), 'five gentle rides are not ten');

  // ---- gentle rides: ten open, of seven kinds
  park();
  G.state.park.guests = 150;
  const KINDS = ['carousel', 'ferris', 'cups', 'maze', 'slide', 'bumper', 'haunted'], gentle = [];
  for (let i = 0; i < 10; i++) gentle.push(ride(KINDS[i % 6]));
  t.ok(!has('gentleGrove'), 'ten gentle rides of six kinds');
  gentle[9].status = 'closed';
  gentle.push(ride(KINDS[6]));
  t.ok(has('gentleGrove'), 'ten of seven kinds');
  gentle[10].st.cust = 0;
  t.ok(!has('gentleGrove'), 'a ride nobody has ridden is no kind of its own');
  gentle[10].st.cust = 4; G.state.park.guests = 90;
  t.ok(!has('gentleGrove'), 'nor in an empty park');
  G.state.park.guests = 150;
  gentle[0].status = 'closed';
  t.ok(!has('gentleGrove'), 'nine');
  ride('ship');
  t.ok(!has('gentleGrove'), 'a thrill ride is not gentle');
  gentle[0].status = 'open';

  // ---- lost: an award in force lapses once the park stops deserving it
  judge();
  t.ok(A.active().some((a) => a.id === 'gentleGrove'), 'given');
  const until = A.active().find((a) => a.id === 'gentleGrove').until;
  gentle[1].status = 'closed'; gentle[2].status = 'closed';
  G.state.clock.days = until - 10;
  judge();
  t.eq(A.active().find((a) => a.id === 'gentleGrove').until, until, 'not kept on: the park no longer deserves it');
  G.state.clock.days = until;
  G.getModule('awards').daily();
  t.ok(!A.active().some((a) => a.id === 'gentleGrove'), 'and it lapses');

  // ---- B's judging rule still holds: one positive at a time, and the cooldown
  park();
  G.state.park.guests = 150;
  // (B's own awards for a clean, fairly priced park of this size are kept out by their cooldown)
  for (let i = 0; i < 10; i++) ride(KINDS[i % 7]);
  ride('logFlume'); ride('logFlume'); ride('raftRide');
  G.state.clock.tick++;
  for (const id of A.eligible()) if (NEW.indexOf(id) < 0) G.state.awards.given[id] = G.clock.monthsElapsed();
  t.ok(has('gentleGrove') && has('splashCup'));
  judge();
  t.eq(A.active().length, 1, 'one positive award a month');
  const first = A.active()[0].id;
  judge();
  t.eq(A.active().length, 2, 'the other one next month');
  t.ok(A.active()[1].id !== first);
  A.active().length = 0;
  judge();
  t.eq(A.active().length, 0, 'neither again within twelve months');
}
