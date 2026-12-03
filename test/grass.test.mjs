// Grass (14-grass.js) and the handyman's mowing (55-staff.js, duty 'mow'):
// growth only on owned lawns and only with fusion flag 'grass' on, the
// untidy count, one handyman keeping a lawn mown against one who does not,
// save round trip, migration of an old save's staff, determinism.
const FREE = { free: true };
const DAY = 75;

/** A flat owned 40 x 40 map of sand with a 10 x 10 lawn (10..19) ringed by a footpath (9 and 20). */
function lawnPark(G, opts) {
  G.newGame(Object.assign({ seed: 5, mapSize: 40, generator: G.mapgen.flat, noMoney: true }, opts || {}));
  const M = G.map, P = G.paths;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    if (x < 10 || y < 10 || x > 19 || y > 19) M.setSurface(x, y, M.SURF.SAND, FREE);
  }
  const lay = (x, y) => { if (!P.at(x, y)) { const r = P.place({ x, y, style: 'tarmac' }, FREE); if (!r.ok) throw new Error('path ' + x + ',' + y + ': ' + r.err); } };
  for (let i = 9; i <= 20; i++) { lay(i, 9); lay(i, 20); lay(9, i); lay(20, i); }
}
function hire(G, type, x, y) {
  const r = G.staff.hire({ type, x, y }, FREE);
  if (!r.ok) throw new Error('hire ' + type + ': ' + r.err);
  return G.staff.get(r.id);
}
/** {long, sum} over the lawn 10..19. */
function lawn(G) {
  let long = 0, sum = 0;
  for (let y = 10; y <= 19; y++) for (let x = 10; x <= 19; x++) { const v = G.grass.length(x, y); sum += v; if (v >= G.grass.LONG) long++; }
  return { long, sum };
}
/** Play `days` days of a lawn park with one handyman, mowing or not; the lawn after day 220, averaged. */
function playLawn(G, mow, days) {
  lawnPark(G);
  const m = hire(G, 'handyman', 9, 9);
  if (!mow) G.staff.setDuty({ id: m.id, duty: 'mow', on: false });
  let long = 0, sum = 0, n = 0, untidy = 0;
  for (let d = 1; d <= days; d++) {
    G.sim.step(DAY);
    if (d <= 220) continue;
    const l = lawn(G);
    long += l.long; sum += l.sum; untidy += G.grass.untidy(); n++;
  }
  return { long: long / n, avg: sum / n / 100, untidy: untidy / n, mown: m.st.mown | 0, m };
}

export default async function (G, t) {
  const S = G.staff, GR = G.grass;
  t.ok(GR && S, 'the grass and staff modules are loaded');
  t.eq(G.fusion.FLAGS.grass, true, 'flag grass is on by default (P-WORLD draws grass; stage-3 BALANCE)');

  // ---------------------------------------------------------- flag off
  {
    G.fusion.set('grass', false);
    lawnPark(G);
    t.eq(G.state.grass.len.length, 40 * 40, 'one length per tile');
    const m = hire(G, 'handyman', 9, 9);
    G.sim.step(140 * DAY);
    t.eq(lawn(G).sum, 0, 'with the flag off nothing grows');
    t.eq(GR.untidy(), 0);
    GR.set(12, 12, 200);
    G.sim.step(10 * DAY);
    t.eq(GR.length(12, 12), 200, 'and nobody mows');
    t.eq(m.st.mown | 0, 0);
  }

  // ---------------------------------------------------------- growth
  {
    G.fusion.set('grass', true);
    lawnPark(G);
    const M = G.map;
    M.setSurface(15, 15, M.SURF.MEADOW, FREE);
    M.setOwnership(25, 25, 0, FREE); M.setSurface(24, 25, M.SURF.GRASS, FREE);
    let changed = 0, rect = null;
    const onChange = G.events.on('grassChanged', (e) => { changed++; rect = e; });
    let longAt = 0, fullAt = 0;
    for (let d = 1; d <= 210; d++) {
      G.sim.step(DAY);
      if (!longAt && GR.length(12, 12) >= GR.LONG) longAt = d;
      if (!fullAt && GR.length(12, 12) >= GR.MAX) fullAt = d;
    }
    G.events.off('grassChanged', onChange);
    t.ok(longAt >= 126 && longAt <= 136, 'a lawn is long after about four and a half months: ' + longAt);
    t.ok(fullAt >= 188 && fullAt <= 200, 'fully grown after about six and a half months: ' + fullAt);
    t.eq(GR.length(15, 15), 0, 'meadow does not grow (it looks wild already)');
    t.eq(GR.length(5, 5), 0, 'sand does not');
    t.eq(GR.length(9, 9), 0, 'nor grass under a footpath');
    t.eq(GR.length(25, 25), 0, 'nor grass outside the park');
    t.ok(GR.length(24, 25) >= GR.LONG, 'a lawn of the park outside the ring grows too');
    t.ok(changed > 0 && rect && rect.x0 <= rect.x1 && rect.y0 <= rect.y1, 'grassChanged reports a dirty rect');
    t.eq(lawn(G).long, 99, 'the rest of the lawn is long');
    // untidy: long grass within 2 tiles of a path
    t.eq(GR.refresh(), 64, 'untidy counts the long grass within 2 tiles of paths (not the middle of the lawn, nor 24,25)');
    GR.mow(10, 10);
    t.eq(GR.length(10, 10), 0, 'mow cuts');
    t.eq(GR.refresh(), 63);
    // a path built over a long lawn: the tile stops counting at once and is cut on the next sweep
    G.paths.place({ x: 14, y: 10, style: 'tarmac' }, FREE);
    t.eq(GR.refresh(), 63 - 1 + 5, 'a covered tile is not counted, five more tiles of the lawn are now near a path');
    G.sim.step(GR.CYCLE + 1);
    t.eq(GR.length(14, 10), 0, 'and is reset by the sweep');
    // save round trip keeps the lengths
    const lens = JSON.stringify(G.state.grass.len), hash = G.debug.hash();
    t.ok(G.save.load(G.save.serialize()).ok, 'save and load');
    t.eq(JSON.stringify(G.state.grass.len), lens, 'lengths survive a save');
    t.eq(G.debug.hash(), hash);
    t.eq(GR.untidy(), 67, 'untidy is counted again on load');
  }

  // ---------------------------------------------------------- mowing
  {
    G.fusion.set('grass', true);
    const lazy = playLawn(G, false, 500);
    const lazyCost = G.park.ratingParts().lost.grass | 0;
    t.eq(lazyCost, Math.floor(GR.untidy() / 16), 'an unmown lawn beside the paths costs a rating point per 16 long tiles: ' + lazyCost);
    t.eq(lazyCost, 4, 'and the 64 tiles round the ring cost 4');
    t.eq(lazy.long, 100, 'without the duty the whole lawn grows long');
    t.eq(lazy.mown, 0);
    const busy = playLawn(G, true, 500);
    t.eq(G.park.ratingParts().lost.grass | 0, 0, 'a mown lawn costs nothing');
    t.ok(busy.mown > 400, 'with it he mows: ' + busy.mown + ' tiles in 500 days');
    t.ok(busy.long < 5, 'and keeps a 10 x 10 lawn short: ' + busy.long.toFixed(1) + ' of 100 tiles long on average');
    t.ok(busy.avg < G.grass.LONG / 2, 'mean length ' + busy.avg.toFixed(0));
    t.ok(busy.untidy < lazy.untidy * 0.1, 'untidy near paths: ' + busy.untidy.toFixed(1) + ' against ' + lazy.untidy.toFixed(1));
    console.log('      one handyman on a 10 x 10 lawn: ' + busy.long.toFixed(1) + ' tiles long on average after day 220 (without mowing ' +
      lazy.long + '), untidy ' + busy.untidy.toFixed(1) + ' / ' + lazy.untidy.toFixed(1) + ', mean length ' + busy.avg.toFixed(0) + ', ' + busy.mown + ' tiles mown in 500 days');
    // the mowing pose while he pushes the mower, and what the staff window says
    const m = busy.m;
    let mowing = 0;
    for (let i = 0; i < 3000 && !mowing; i++) { G.sim.step(1); if (m.job && m.job.k === 'mow') mowing = 1; }
    t.ok(mowing, 'he goes mowing again');
    t.eq(G.tv(S.activity(m)), 'Mowing the lawn');
    // litter comes first: with litter on the ring he sweeps before he mows
    G.paths.addLitter(20, 15);
    G.paths.addLitter(20, 16);
    let swept = m.st.swept;
    G.sim.step(1500);
    t.ok(m.st.swept > swept, 'litter is still swept while lawns need cutting');
    // the duty off mid-job: no new lawns
    S.setDuty({ id: m.id, duty: 'mow', on: false });
    G.sim.step(400);
    const cut = m.st.mown;
    G.sim.step(3000);
    t.eq(m.st.mown, cut, 'with the duty off he leaves the lawns alone');
  }

  // ------------------------------------------- old saves: duty bit, costumes
  {
    G.fusion.set('grass', false);
    lawnPark(G);
    const h = hire(G, 'handyman', 9, 9), h2 = hire(G, 'handyman', 20, 20), e = hire(G, 'entertainer', 9, 15);
    S.setDuty({ id: h2.id, duty: 'water', on: false });
    S.setCostume({ id: e.id, costume: 1 });
    const doc = JSON.parse(G.save.serialize());
    t.eq(doc.state.mv.staff, 2, 'the staff slice is at version 2');
    // as written before the mow duty existed
    delete doc.state.mv.staff; delete doc.state.grass;
    for (const m of doc.state.staff.list) if (m.type === 'handyman') m.duty &= 15;
    const look = doc.state.staff.list.find((m) => m.type === 'entertainer').look;
    t.ok(G.save.load(JSON.stringify(doc)).ok, 'an old save loads');
    const hs = S.list().filter((m) => m.type === 'handyman');
    t.deepEq(hs.map((m) => m.duty), [31, 27], 'old handymen gain the mow duty and keep the others as they were');
    const e2 = S.list().find((m) => m.type === 'entertainer');
    t.eq(e2.cos, 1, 'an old clown stays a clown'); t.eq(e2.look, look);
    t.eq(G.peepLook.unpack(e2.look).shirt, 1);
    t.eq(G.state.grass.len.length, 1600, 'and starts with short grass everywhere');
    t.eq(lawn(G).sum, 0);
  }

  // --------------------------------------------------- dismissal warning
  {
    lawnPark(G);
    const a = hire(G, 'handyman', 9, 9), b = hire(G, 'handyman', 20, 20), c = hire(G, 'mechanic', 9, 12);
    t.eq(S.uncoveredIfFired(a.id), 0, 'the other handyman works the whole park');
    t.eq(S.uncoveredIfFired(c.id), 0, 'only handymen count');
    S.setZone({ id: b.id, rect: [16, 16, 23, 23], on: true });
    const n = S.uncoveredIfFired(a.id);
    t.ok(n > 0 && n < 44, 'firing a leaves the ring outside b\'s zone unswept: ' + n);
    t.eq(S.uncoveredIfFired(b.id), 0, 'a still covers everything');
    S.fire({ id: a.id });
    t.eq(S.uncoveredIfFired(b.id), 44, 'the last handyman: every footpath tile');
  }

  // --------------------------------------------------------- determinism
  {
    const run = (H) => {
      H.fusion.set('grass', true);
      lawnPark(H);
      hire(H, 'handyman', 9, 9); hire(H, 'handyman', 20, 20);
      H.sim.step(80 * DAY);
      const out = JSON.stringify([H.state.grass.len, H.staff.list().map((m) => [m.x, m.y, m.st.mown, m.job])]);
      H.fusion.set('grass', undefined);
      return out;
    };
    t.eq(run(t.fresh()), run(t.fresh()), 'the same park mows the same lawns');
  }
  G.fusion.set('grass', undefined);
}
