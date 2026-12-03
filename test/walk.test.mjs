// Walker kinematics: steps between tile centres, lanes, heights on slopes
// and bridges, free walking, look codes, demo walkers (determinism, save
// round trip, tick cost at 3000).
export default async function (G, t) {
  const P = G.paths, Wk = G.walk, N = G.nav, L = G.peepLook, M = G.map;
  G.newGame({ seed: 1, mapSize: 32, generator: G.mapgen.flat });
  const lay = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) P.place({ x, y, style: 'tarmac' }, { free: true }); };
  lay(4, 4, 10, 4);
  P.place({ x: 11, y: 4, style: 'paving', z: 6, slope: 1 }, { free: true });
  P.place({ x: 12, y: 4, style: 'paving', z: 8, slope: 1 }, { free: true });
  for (let x = 13; x <= 16; x++) P.place({ x, y: 4, style: 'paving', z: 10 }, { free: true });

  const w = Wk.init({}, { lane: 0.2, off: 0, speed: 0.05 });
  t.ok(!Wk.placeOnPath(w, 1, 1), 'no path there');
  t.ok(Wk.placeOnPath(w, 4, 4, undefined, 1));
  t.near(w.x, 4.5, 1e-9); t.near(w.y, 4.7, 1e-9, 'lane is to the right of the heading');
  t.eq(w.z, 6);
  t.eq(Wk.step(w), Wk.STANDING);
  t.ok(!Wk.go(w, 0), 'no link north');
  t.ok(Wk.go(w, 1));
  t.eq(w.n, 20, 'one tile at 0.05 per tick');
  let ticks = 0;
  while (Wk.step(w) === Wk.MOVING) ticks++;
  t.eq(ticks, 19);
  t.near(w.x, 5.5, 1e-9); t.near(w.y, 4.7, 1e-9);
  t.deepEq([w.tx, w.ty, w.tz], [5, 4, 6]);
  // walk on up the ramp to the deck: z follows the slope and never jumps
  let maxJump = 0, lastZ = w.z, arrived = 0;
  while (w.tx < 16) {
    t.ok(Wk.go(w, 1), 'step east from ' + w.tx);
    let s;
    do { s = Wk.step(w); maxJump = Math.max(maxJump, Math.abs(w.z - lastZ)); lastZ = w.z; } while (s === Wk.MOVING);
    arrived++;
    const el = P.at(w.tx, w.ty, w.tz);
    t.near(w.z, P.heightAt(el, w.x, w.y), 1e-9, 'on the surface at tile ' + w.tx);
  }
  t.eq(arrived, 11);
  t.eq(w.z, 10, 'on the deck');
  t.ok(maxJump <= 0.11, 'height changes smoothly (max ' + maxJump.toFixed(3) + ' zu per tick)');
  t.ok(Wk.onPath(w));
  // turning round moves the walker to the other lane
  t.ok(Wk.go(w, 3));
  while (Wk.step(w) === Wk.MOVING);
  t.near(w.y, 4.3, 1e-9, 'walking back on the other side');
  // flow-field helper
  N.setTarget('home', 4, 4, 6);
  let guard = 0, r;
  while ((r = Wk.toward(w, 'home', 1)) === 1 && guard++ < 50) while (Wk.step(w) === Wk.MOVING);
  t.eq(r, 0, 'toward() reports arrival');
  t.deepEq([w.tx, w.ty], [4, 4]);
  // the path disappears under the walker
  P.remove({ x: 4, y: 4 }, { free: true });
  t.ok(!Wk.onPath(w));
  t.ok(!Wk.go(w, 1));
  t.eq(Wk.toward(w, 'home', 1), -1);

  // ---- free walking over open ground, following the land
  M.setShape(20, 20, 6, 6);                 // a ramp tile
  const f = Wk.init({}, { speed: 0.1 });
  Wk.placeFree(f, 19.5, 20.5);
  t.eq(f.tz, -1);
  Wk.walkTo(f, 20.9, 20.5);
  t.eq(f.dir, 1);
  while (Wk.step(f) === Wk.MOVING) t.near(f.z, M.surfaceZ(f.x, f.y), 1e-9, 'on the ground');
  t.near(f.x, 20.9, 1e-9); t.near(f.z, M.surfaceZ(20.9, 20.5), 1e-9);
  // a step aside with a fixed end height (into a ride entrance, onto a bench)
  Wk.placeOnPath(f, 6, 4);
  Wk.walkTo(f, 6.5, 3.6, { z: 7, keep: true });
  t.deepEq([f.tx, f.ty, f.tz], [6, 4, 6], 'keep: still registered on the path tile');
  while (Wk.step(f) === Wk.MOVING);
  t.eq(f.z, 7);
  Wk.walkTo(f, 6.5, 4.5, { z: 6, keep: true });
  while (Wk.step(f) === Wk.MOVING);
  t.ok(Wk.go(f, 1), 'and carries on along the path');
  Wk.placeFree(f, 7.4, 4.4);
  t.ok(Wk.joinPath(f), 'joinPath registers a free walker on the path under its feet');
  t.deepEq([f.tx, f.ty, f.tz], [7, 4, 6]);

  // ---- look codes
  const o = { shirt: 7, trousers: 3, skin: 2, hair: 5, hat: 2, hatCol: 3, item: 4, itemCol: 6, staff: 0, child: 1 };
  t.deepEq(L.unpack(L.pack(o)), o, 'pack / unpack');
  const lk = L.random(G.makeRng(3));
  t.eq(L.itemOf(lk), 0);
  t.eq(L.itemOf(L.withItem(lk, L.ITEM.BALLOON, 2)), L.ITEM.BALLOON);
  t.eq(L.withItem(L.withItem(lk, 1, 2), 0, 0) & ~(7 << 19), lk & ~(7 << 19), 'item can be taken away again');
  t.eq(L.unpack(L.staff(L.STAFF.MECHANIC, 5)).staff, L.STAFF.MECHANIC);
  t.eq(L.FRAMES.length, Object.keys(L.POSE).length);

  // ---- demo walkers: none in a normal game, deterministic, survive a save
  t.eq(G.state.walk.demo.length, 0, 'no demo walkers in a normal game');
  const scene = (g) => {
    g.newGame({ seed: 9, mapSize: 48, generator: g.mapgen.flat });
    for (let k = 0; k < 6; k++) {
      for (let i = 4; i < 44; i++) {
        g.paths.place({ x: i, y: 4 + k * 7, style: 'tarmac' }, { free: true });
        g.paths.place({ x: 4 + k * 7, y: i, style: 'paving' }, { free: true });
      }
    }
    g.paths.place({ x: 20, y: 20, style: 'paving', z: 6, slope: 1 }, { free: true });
    return g.debug.walkers(400);
  };
  t.eq(scene(G), 400);
  const G2 = t.fresh();
  scene(G2);
  G.sim.step(300); G2.sim.step(300);
  t.eq(G.debug.hash(), G2.debug.hash(), 'two runs agree');
  const moved = G.state.walk.demo.filter((d) => d.n > 0).length;
  t.ok(moved > 200, 'most walkers are under way (' + moved + ')');
  let offPath = 0;
  for (const d of G.state.walk.demo) {
    const el = P.at(Math.floor(d.x), Math.floor(d.y), d.z);
    if (!el || Math.abs(P.heightAt(el, d.x, d.y) - d.z) > 0.26) offPath++;
  }
  t.eq(offPath, 0, 'every walker stands on a path surface');
  const text = G.save.serialize();
  G.sim.step(200);
  const h1 = G.debug.hash();
  t.ok(G.save.load(text).ok);
  G.sim.step(200);
  t.eq(G.debug.hash(), h1, 'load and play on = never saved');
  // editing paths under walking feet does not break anything
  for (let i = 10; i < 30; i++) P.remove({ x: i, y: 11 }, { free: true });
  G.sim.step(200);
  t.eq(G.errors.count, 0, 'no errors after removing paths under walkers');
  t.eq(G.debug.walkers(0), 0);
  t.eq(G.state.walk.demo.length, 0);

  // ---- cost at 3000 walkers (informative; the budget is about 0.3 ms per tick)
  G.newGame({ seed: 4, mapSize: 96, generator: G.mapgen.flat });
  for (let k = 0; k < 12; k++) for (let i = 4; i < 92; i++) { P.place({ x: i, y: 4 + k * 8, style: 'tarmac' }, { free: true }); P.place({ x: 4 + k * 8, y: i, style: 'tarmac' }, { free: true }); }
  G.debug.walkers(3000);
  G.sim.step(100);
  const t0 = G.platform.now();
  G.sim.step(600);
  const ms = (G.platform.now() - t0) / 600;
  console.log('      3000 walkers on ' + P.count() + ' path tiles: ' + ms.toFixed(3) + ' ms per tick (' + JSON.stringify(N.stats()) + ')');
  t.ok(ms < 1.5, 'tick cost at 3000 walkers is ' + ms.toFixed(3) + ' ms');
}
