// Guest objects keep one shape (src/50-guests.js, "guest objects"): every guest has every field
// from the start, the late ones undefined while unset, so V8 keeps one hidden class for all of
// them and the guest code stays fast. What a guest saves (and the state hash) must not change for
// it: the late fields are written after the others in the order they were set, as an object that
// gained and lost them one by one listed them. tools/baseline.mjs --diff checks the hashes of
// whole games; this test checks the mechanism.
const PARK = {
  id: 'guestShape', seed: 7301, land: { style: 'plains', relief: 0.5, water: 0.5, flora: 0.9 },
  cash: 5000000, maxLoan: 5000000, rate: 5, landPrice: 10000, pricing: 'both', research: { allUnlocked: true },
  park: { rides: 14, coasters: 3, water: 1, transport: 1, scenery: 'lush', staff: { handyman: 8, mechanic: 4, guard: 3, entertainer: 3 }, age: [1, 2], prices: 'fair' },
};

export default async function (G, t) {
  const res = G.parkgen.start(PARK, 1);
  t.ok(res.ok, 'the park is built: ' + JSON.stringify(res.err));
  G.debug.guests(500);
  G.sim.step(1500);
  const list = G.guests.list();
  t.ok(list.length > 300, 'a crowd: ' + list.length);

  // One shape: the same fields in the same order on every guest, set or not.
  const keys = Object.keys(list[0]).join();
  t.eq(list.filter((g) => Object.keys(g).join() !== keys).length, 0, 'every guest has the fields of the first, in its order');
  for (const k of ['sg', 'ate', 'vd', 'hl', 'name']) t.ok(keys.split(',').includes(k), 'late field ' + k + ' is there from the start');
  t.ok(list.some((g) => g.sg !== undefined) && list.some((g) => g.sg === undefined), 'some guests have read a signpost, some not');

  // What is saved: unset late fields not at all, set ones last, in the order they were set.
  const g = list.find((x) => x.in && x.s === G.guests.ST.LEAVE && x.name === undefined && x.hl === undefined);
  t.ok(g, 'a guest on his way out, unnamed (picked up, he is marked hl)');
  const tail = (o) => Object.keys(JSON.parse(JSON.stringify(o))).slice(-2).join();
  const plain = Object.keys(JSON.parse(JSON.stringify(g)));
  t.eq(plain.includes('name') || plain.includes('hl'), false, 'unset late fields are not saved');
  t.ok(G.guests.rename({ id: g.id, name: 'Ada' }).ok);
  t.ok(G.guests.pickUp({ id: g.id }).ok);
  t.eq(tail(g), 'name,hl', 'renamed, then picked up: name before hl (unlike their order in the object)');
  t.ok(G.guests.drop({ id: g.id }).ok);
  t.eq(tail(g).split(',')[1], 'name', 'put down: hl is gone'); t.ok(!('hl' in JSON.parse(JSON.stringify(g))));
  t.ok(G.guests.rename({ id: g.id, name: '' }).ok);
  t.ok(G.guests.rename({ id: g.id, name: 'Bea' }).ok);
  t.eq(tail(g).split(',')[1], 'name', 'unnamed and named again: last again');
  t.ok(G.guests.pickUp({ id: g.id }).ok);
  t.ok(G.guests.rename({ id: g.id, name: 'Cy' }).ok);
  t.eq(tail(g), 'name,hl', 'renamed while held: the name keeps its place');
  t.ok(G.guests.drop({ id: g.id }).ok);

  // A save loads into guests of the same one shape, and saves the same again.
  G.sim.step(200);
  const before = JSON.stringify(G.state), hash = G.debug.hash();
  const G2 = t.fresh();
  t.ok(G2.save.load(G.save.serialize()).ok, 'loaded');
  t.eq(JSON.stringify(G2.state), before, 'the loaded game saves byte for byte the same');
  t.eq(G2.debug.hash(), hash);
  t.eq(G2.guests.list().filter((x) => Object.keys(x).join() !== keys).length, 0, 'loaded guests have the one shape');
  G.sim.step(600); G2.sim.step(600);
  t.eq(G2.debug.hash(), G.debug.hash(), 'and both games go on alike');

  // A guest of an older save whose fields are in another order is kept as he was read.
  const old = JSON.parse(before);
  const o = old.guests.list[0], rs = o.rs;
  delete o.rs; o.sg = 5; o.rs = rs;                  // (a late field before one of the others)
  const text = JSON.stringify(old);
  const G3 = t.fresh();
  G3.loadState(JSON.parse(text));
  t.eq(JSON.stringify(G3.state), text, 'saved as read');
  G3.sim.step(300);
  t.eq(G3.errors ? G3.errors.count || 0 : 0, 0);
}
