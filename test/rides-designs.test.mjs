// The player's own track designs (G.track.library in src/46-track.js):
// taking a design from a ride, the library in G.platform.storage, placing a
// saved design in every direction, the text format and its round trip, what
// an import refuses, and the figures the design picker shows.
export default async function (G, t) {
  const T = G.track, R = G.rides, TR = G.trains, M = G.map, LB = T.library;
  const U = { unlocked: true };
  const newGame = (g, o) => {
    g.newGame(Object.assign({ seed: 9, mapSize: 64, generator: g.mapgen.flat, noMoney: true }, o || {}));
    g.rides.autoService = true;
  };
  const place = (g, design, x, y, dir, z) => {
    const a = { design, x: x === undefined ? 20 : x, y: y === undefined ? 30 : y, dir: dir === undefined ? 1 : dir };
    if (z !== undefined) a.z = z;
    const r = g.track.placeDesign(a, U);
    if (!r.ok) throw new Error('placeDesign ' + (design.id || design.name || design) + ': ' + r.err);
    return g.rides.get(r.id);
  };
  const stored = (g) => JSON.parse(g.platform.storage.get(LB.KEY) || 'null');
  const bbox = (parts) => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const q of parts) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    return { w: x1 - x0 + 1, h: y1 - y0 + 1 };
  };

  // ---------------------------------------------- piece strings: format is the inverse of parse
  for (const ds of T.designs()) {
    const text = T.format(ds.list);
    t.deepEq(T.parse(text), ds.list, ds.id + ' survives format and parse');
    t.ok(text.length <= ds.pieces.length + 8, ds.id + ' is written with repeat counts');
  }
  t.eq(T.format(T.parse('stn stn stn s0u+ suu+ suu+ su0 s00')), 'stn*3 s0u+ suu+*2 su0 s00');
  t.eq(T.format([]), '');
  t.throws(() => T.parse('stn*9999', 600), 'a repeat count beyond the limit');
  t.throws(() => T.parse('stn*99999999'), 'an absurd repeat count is no piece');
  t.throws(() => T.parse('constructor'), 'an inherited property name is no piece');
  t.throws(() => T.parse('toString*2'));

  // ---------------------------------------------- save a ride's layout, place it again in all four directions
  newGame(G);
  t.deepEq(LB.list(), [], 'the library starts empty');
  const first = place(G, 'silverArrow');
  t.eq(LB.save({ tk: null }, 'x').err, 'ride.err.noRide');
  const untested = T.describe(first);
  t.ok(untested.ok && untested.design.stats.len > 0 && untested.design.stats.e === undefined, 'an untested ride has a length but no ratings');
  t.ok(TR.testRun(first, 9000).ok, 'test run');
  t.ok(R.setStatus({ id: first.id, status: 'closed' }).ok); G.sim.step(400);
  R.setColors({ id: first.id, colors: ['#3fae5a', '#f6c93a', '#20222b'] });
  const hash = G.debug.hash(), before = G.save.serialize();
  const sv = LB.save(first, '  Green   Arrow ');
  t.ok(sv.ok && !sv.replaced, 'saved: ' + sv.err);
  t.eq(sv.design.name, 'Green Arrow', 'the name is tidied');
  t.eq(G.debug.hash(), hash, 'saving a design does not touch the game state');
  t.eq(G.save.serialize(), before, 'and nothing of it is in the save game');
  t.ok(before.indexOf('Green Arrow') < 0);
  t.eq(LB.list().length, 1); t.eq(LB.list('steelCoaster').length, 1); t.eq(LB.list('pocketCoaster').length, 0);
  const mine = LB.get(sv.id), builtin = T.design('silverArrow');
  t.ok(mine.user && !mine.builtin);
  t.eq(mine.type, 'steelCoaster');
  t.eq(mine.pieces, T.format(builtin.list), 'the same pieces as the layout it was built from');
  t.deepEq(mine.entrance, builtin.entrance, 'entrance: station piece and side');
  t.deepEq(mine.exit, builtin.exit, 'exit: station piece and side');
  t.deepEq(mine.colors, ['#3fae5a', '#f6c93a', '#20222b'], 'the colours of the ride');
  t.eq(mine.lift, undefined, 'nothing dips below the station');
  const m0 = first.tk.meas;
  t.eq(mine.stats.len, m0.len); t.eq(mine.stats.vmax, m0.vmax); t.eq(mine.stats.gp, m0.gp); t.eq(mine.stats.drops, m0.drops);
  t.ok(mine.stats.e > 4 && mine.stats.i > 3 && mine.stats.n > 1, 'the ratings of the test run: ' + JSON.stringify(mine.stats));
  // what is in the storage: one key, plain records, no working data
  const raw = stored(G);
  t.eq(raw.list.length, 1); t.eq(raw.list[0].id, sv.id); t.eq(raw.list[0].list, undefined); t.eq(raw.list[0].info, undefined);
  t.ok(G.platform.storage.keys().indexOf('skyrail.designs') >= 0, 'stored under its own key');
  // the storage is the truth: forget the cache and read it again
  const again = LB.reload();
  t.eq(again.length, 1);
  t.deepEq(JSON.parse(LB.exportText(sv.id)), JSON.parse(LB.exportText(again[0].id)));
  const ds = LB.get(sv.id);
  t.eq(ds.pieces, mine.pieces); t.deepEq(ds.stats, mine.stats); t.deepEq(ds.entrance, mine.entrance);

  const info = T.designInfo(ds);
  t.eq(info.pieces, builtin.list.length); t.near(info.len, m0.len, 1);
  for (let dir = 0; dir < 4; dir++) {
    newGame(G);
    const probe = T.placeDesign({ design: ds, x: 30, y: 30, dir }, { test: true, unlocked: true });
    t.ok(probe.ok, 'saved design fits in direction ' + dir + ': ' + probe.err);
    t.eq(probe.cost, info.cost, 'the price the picker shows is the price on level ground');
    t.eq(T.placeDesign({ design: ds.id, x: 30, y: 30, dir }, { test: true, unlocked: true }).cost, probe.cost, 'by library id as well');
    const b = bbox(probe.parts.concat(probe.huts));
    t.eq(b.w + 'x' + b.h, dir & 1 ? info.h + 'x' + info.w : info.w + 'x' + info.h, 'footprint in direction ' + dir);
    const ride = place(G, ds, 30, 30, dir), rt = T.rt(ride);
    t.ok(rt.closed && ride.tk.ps.length === info.pieces, 'a complete circuit');
    t.eq(rt.P[0].d, dir, 'heading ' + dir); t.eq(rt.P[0].x, 30); t.eq(rt.P[0].y, 30);
    t.ok(ride.entrance && ride.exit, 'with both huts');
    t.deepEq(ride.colors, ds.colors, 'in its own colours');
    t.eq(T.format(ride.tk.ps.map((q) => ({ p: q.p, f: q.f }))), ds.pieces);
    const r = TR.testRun(ride, 9000), m = ride.tk.meas;
    t.ok(r.ok, 'test lap in direction ' + dir + ': ' + r.err);
    t.eq(m.len, m0.len); t.near(m.vmax, m0.vmax, 0.05); t.near(m.gp, m0.gp, 0.05); t.eq(m.drops, m0.drops);
    // saved again from the copy it is the same design
    const d2 = T.describe(ride).design;
    t.eq(d2.pieces, ds.pieces); t.deepEq(d2.entrance, ds.entrance); t.deepEq(d2.exit, ds.exit);
  }
  t.eq(T.placeDesign({ design: 'my999', x: 10, y: 10, dir: 0 }, { test: true }).err, 'ride.err.noType', 'an unknown id');
  t.eq(LB.list().length, 1, 'a new game leaves the library alone');

  // ---------------------------------------------- the same name again: refused, replaced on request
  {
    newGame(G);
    const other = place(G, 'ringMaster');
    t.ok(LB.save(other, 'green arrow').ok, 'another ride type may use the name');
    const steel = place(G, 'silverArrow', 20, 45);
    const clash = LB.save(steel, 'GREEN ARROW');
    t.eq(clash.err, 'track.lib.err.exists'); t.eq(clash.id, sv.id); t.eq(G.tErr(clash).indexOf('{'), -1);
    t.eq(LB.list().length, 2);
    const rep = LB.save(steel, 'GREEN ARROW', { replace: true });
    t.ok(rep.ok && rep.replaced && rep.id === sv.id, 'replaced in place');
    t.eq(LB.list().length, 2);
    t.eq(LB.get(sv.id).name, 'GREEN ARROW'); t.eq(LB.get(sv.id).stats.e, undefined, 'the new copy was not tested');
    t.eq(LB.rename(sv.id, 'Green Arrow').ok, true);
    t.eq(LB.rename(sv.id, '').err, 'err.badValue');
    t.eq(LB.save(steel, '').design.name, G.tv(R.nameOf(steel)), 'without a name: the name of the ride');
    t.eq(stored(G).list.length, 3);
    // an open circuit is no design
    t.ok(T.remove({ id: steel.id }).ok);
    t.eq(LB.save(steel, 'open').err, 'track.err.notClosed');
    t.eq(LB.list().length, 3);
  }

  // ---------------------------------------------- text: export, import into another game, export again
  const text = LB.exportText(sv.id);
  {
    t.ok(typeof text === 'string' && text.length > 80 && text.length < 2000, 'a short text: ' + text.length);
    const o = JSON.parse(text);
    t.eq(o.format, 'skyrail-track'); t.eq(o.version, 1); t.eq(o.id, undefined); t.eq(o.name, 'Green Arrow');
    const G2 = t.fresh();
    newGame(G2);
    t.deepEq(G2.track.library.list(), [], 'the other game has no designs');
    const imp = G2.track.library.importText('  ' + text + '\n');
    t.ok(imp.ok, 'import: ' + imp.err);
    const got = G2.track.library.get(imp.id), src = LB.get(sv.id);
    for (const k of ['name', 'type', 'pieces', 'lift']) t.eq(got[k], src[k], 'round trip of ' + k);
    for (const k of ['entrance', 'exit', 'colors', 'stats']) t.deepEq(got[k], src[k], 'round trip of ' + k);
    t.eq(G2.track.library.exportText(imp.id), text, 'exporting the import gives the same text');
    for (let dir = 0; dir < 4; dir++) {
      const ride = place(G2, got, 30, 30, dir);
      t.ok(ride.entrance && ride.exit && G2.track.rt(ride).closed, 'the import places in direction ' + dir);
      t.ok(G2.rides.demolish({ id: ride.id }).ok);
    }
    // importing it a second time keeps both
    const twice = G2.track.library.importText(text);
    t.ok(twice.ok && twice.id !== imp.id); t.eq(G2.track.library.get(twice.id).name, 'Green Arrow (2)');
    t.eq(G2.track.library.importText(text).design.name, 'Green Arrow (3)');
    // a built-in design can be exported too, and comes back as the player's own
    const bt = LB.exportText('skyShuttle'), bo = JSON.parse(bt);
    t.eq(bo.type, 'monorail'); t.deepEq(bo.exit, [21, -1], 'the second station keeps the exit');
    const bi = G2.track.library.importText(bt);
    t.ok(bi.ok && G2.track.library.get(bi.id).user);
    const shuttle = place(G2, G2.track.library.get(bi.id), 20, 20, 1);
    const roles = G2.trains.stationRoles(shuttle);
    t.ok(roles.ent !== roles.exit, 'boarding and leaving at different stations');
    t.eq(LB.exportText('nope'), '');
  }

  // ---------------------------------------------- what an import refuses (and the library stays as it is)
  {
    const n0 = LB.list().length, good = JSON.parse(text);
    const tryText = (o) => LB.importText(typeof o === 'string' ? o : JSON.stringify(o));
    const With = (patch) => Object.assign({}, good, patch);
    t.eq(tryText('').err, 'track.lib.err.format');
    t.eq(tryText('hello world').err, 'track.lib.err.format');
    t.eq(tryText('[1,2,3]').err, 'track.lib.err.format');
    t.eq(tryText('null').err, 'track.lib.err.format');
    t.eq(LB.importText(undefined).err, 'track.lib.err.format');
    t.eq(LB.importText({ format: 'skyrail-track' }).err, 'track.lib.err.format', 'text only');
    t.eq(tryText(With({ format: 'skyrail-park-save' })).err, 'track.lib.err.format');
    t.eq(tryText(With({ pieces: 42 })).err, 'track.lib.err.format');
    t.eq(tryText(With({ version: 2 })).err, 'track.lib.err.newer');
    t.eq(tryText(With({ type: 'carousel' })).err, 'track.lib.err.type', 'not a tracked ride');
    t.eq(tryText(With({ type: 'warpDrive' })).err, 'track.lib.err.type');
    t.eq(tryText(With({ type: 'constructor' })).err, 'track.lib.err.type');
    t.eq(tryText(With({ type: null })).err, 'track.lib.err.type');
    t.eq(tryText(With({ pieces: 'stn*3 zzz' })).err, 'track.lib.err.pieces', 'unknown piece');
    t.eq(tryText(With({ pieces: '' })).err, 'track.lib.err.pieces');
    t.eq(tryText(With({ pieces: 'stn*4 s00*3' })).err, 'track.lib.err.pieces', 'not a circuit');
    t.eq(tryText(With({ pieces: 's00*3 tr2 tr2 stn*3 tr2 tr2' })).err, 'track.lib.err.pieces', 'must start with the station');
    t.eq(tryText(With({ pieces: 'stn*3 s0u tr2 tr2 s00*4 tr2 tr2' })).err, 'track.lib.err.pieces', 'slopes that do not join');
    t.eq(tryText(With({ pieces: 'stn*3 tr2 tr2 s00*3 tr2 tr2' })).ok, true, 'a plain oval is fine');
    t.eq(tryText(With({ type: 'pocketCoaster', pieces: 'stn*4 loop tr2 tr2 s00*8 tr2 tr2' })).err, 'track.lib.err.pieces', 'a piece the ride type does not have');
    t.eq(tryText(With({ type: 'miniRailway', pieces: 'stn*3 s0u+ su0+ s0d sd0 tr2 tr2 s00*7 tr2 tr2' })).err, 'track.lib.err.pieces', 'a chain on a ride without one');
    t.eq(tryText(With({ type: 'pocketCoaster', pieces: 'stn*2 s00 stn*2 tr2 tr2 s00*5 tr2 tr2' })).err, 'track.lib.err.pieces', 'more stations than the type allows');
    t.eq(tryText(With({ type: 'miniRailway', pieces: 'stn*2 s00 stn*2 tr2 tr2 s00*5 tr2 tr2' })).ok, true, 'but a railway may have two');
    t.eq(tryText(With({ pieces: 'stn*700 tr2 tr2 s00*700 tr2 tr2' })).err, 'track.lib.err.pieces', 'too many pieces');
    t.eq(tryText(With({ pieces: 'stn*99999999999' })).err, 'track.lib.err.pieces');
    // a figure of eight on one level crosses itself
    const eight = 'stn*2 tr2*3 tl2*3 s00*2 tl2*3 tr2*3 s00*2';
    let endPose = { x: 0, y: 0, z: 0, d: 0 };
    for (const q of T.parse(eight)) endPose = T.exitPose(endPose, T.piece(q.p));
    t.deepEq(endPose, { x: 0, y: 0, z: 0, d: 0 }, 'the figure of eight closes');
    t.eq(tryText(With({ pieces: eight })).err, 'track.lib.err.pieces', 'but on one level it crosses itself');
    t.eq(LB.importText('x'.repeat(70000)).err, 'track.lib.err.format', 'far too long');
    t.eq(LB.list().length, n0 + 2, 'only the two valid texts were taken');
    for (const k of ['format', 'newer', 'type', 'pieces', 'exists', 'full', 'storage']) {
      for (const lang of ['en', 'zh']) { G.i18n.setLang(lang, { noPersist: true }); t.ok(G.i18n.has('track.lib.err.' + k) && G.t('track.lib.err.' + k, { name: 'A', n: 3 }).indexOf('track.lib') < 0, k + ' in ' + lang); }
    }
    G.i18n.setLang('en', { noPersist: true });

    // nothing in the text is trusted: names, colours, numbers and hut spots are cleaned
    const odd = LB.importText(JSON.stringify(With({
      name: '  <b>Evil</b>\n\t' + 'x'.repeat(100), colors: ['red', '#12345', '#ABCDEF', '#ffffff'], lift: 'high',
      stats: { len: '189', vmax: 1e99, e: NaN, i: 5.123456, n: null, hack: 7, gp: -1e9 }, entrance: [5, 1], exit: ['0', 1], at: 'never', id: 'my1', user: false, list: [1], info: { cost: 0 },
    })));
    t.ok(odd.ok, 'import of an odd text: ' + odd.err);
    const od = LB.get(odd.id), type = R.type('steelCoaster');
    t.ok(od.id !== 'my1' && /^my\d+$/.test(od.id), 'ids are given by the library');
    t.eq(od.name.length, 40); t.eq(od.name.indexOf('\n'), -1); t.ok(od.name.indexOf('<b>Evil</b> x') === 0);
    t.deepEq(od.colors, [type.colors[0], type.colors[1], '#abcdef'], 'bad colours fall back to the ride type');
    t.deepEq(od.stats, { vmax: 99999, gp: -99, i: 5.12 }, 'only finite numbers of known figures');
    t.eq(od.lift, undefined); t.eq(od.entrance, undefined, 'a hut at a piece that is no station: the default spot'); t.eq(od.exit, undefined);
    t.ok(od.user && Array.isArray(od.list) && od.list.length === T.parse(good.pieces).length);
    t.ok(T.designInfo(od).cost > 0, 'figures come from the pieces, not from the text');
    newGame(G);
    t.ok(place(G, od).tk.closed, 'and it can be built');
  }

  // ---------------------------------------------- delete; a full library; a storage that refuses
  {
    const n0 = LB.list().length, victim = LB.list()[n0 - 1];
    t.eq(LB.remove(victim.id), true); t.eq(LB.remove(victim.id), false); t.eq(LB.get(victim.id), null);
    t.eq(LB.reload().length, n0 - 1, 'gone from the storage too');
    t.ok(stored(G).list.every((d) => d.id !== victim.id));
    const ids = LB.list().map((d) => d.id);
    t.eq(new Set(ids).size, ids.length, 'ids are unique');
    const next = LB.importText(text);
    t.ok(ids.indexOf(next.id) < 0 && next.id !== victim.id, 'the id of a deleted design is not used again');
    // storage refuses: nothing changes
    const st = G.platform.storage, set = st.set, snap = st.get(LB.KEY), count = LB.list().length;
    st.set = () => false;
    t.eq(LB.importText(text).err, 'track.lib.err.storage');
    newGame(G);
    const ride = place(G, 'pebbleRun');
    t.eq(LB.save(ride, 'no room').err, 'track.lib.err.storage');
    t.eq(LB.rename(next.id, 'other').err, 'track.lib.err.storage'); t.ne(LB.get(next.id).name, 'other');
    st.set = set;
    t.eq(LB.list().length, count); t.eq(st.get(LB.KEY), snap);
    t.ok(LB.save(ride, 'room again').ok); t.eq(LB.reload().length, count + 1);
    // full
    let guard = 200, last = null;
    while (LB.list().length < LB.MAX && guard--) last = LB.importText(text);
    t.eq(LB.list().length, LB.MAX); t.ok(last.ok);
    t.eq(LB.importText(text).err, 'track.lib.err.full');
    t.eq(LB.save(ride, 'one too many').err, 'track.lib.err.full');
    t.ok(LB.save(ride, 'room again', { replace: true }).ok, 'replacing is still possible');
    t.eq(LB.reload().length, LB.MAX);
    t.ok(st.get(LB.KEY).length < 200000, 'a full library stays small: ' + st.get(LB.KEY).length + ' characters');
    // a damaged store starts empty; a record that is no valid design is dropped
    st.set(LB.KEY, '{not json');
    t.deepEq(LB.reload(), []);
    st.set(LB.KEY, JSON.stringify({ v: 1, next: 7, list: [{ id: 'my3', name: 'ok', type: 'pocketCoaster', pieces: 'stn*3 tr2 tr2 s00*3 tr2 tr2' }, { id: 'my4', type: 'pocketCoaster', pieces: 'stn loop' }, 5, null, { id: 'my9', name: 'gone', type: 'noSuchRide', pieces: 'stn' }] }));
    t.deepEq(LB.reload().map((d) => d.id), ['my3'], 'only the valid record survives');
    t.eq(LB.importText(text).id, 'my7', 'the id counter is kept');
    st.remove(LB.KEY);
    t.deepEq(LB.reload(), []);
    t.eq(LB.importText(text).id, 'my1');
  }

  // ---------------------------------------------- a layout that dips below its station carries its lift
  {
    newGame(G);
    const dip = { type: 'pocketCoaster', pieces: 'stn*2 s0d sd0 tr2 tr2 s0u+ su0+ brk*2 tr2 tr2' };      // (the brakes' drive tyres carry it round the last turn)
    const g0 = M.maxZ(20, 30);
    t.eq(T.placeDesign({ design: dip, x: 20, y: 30, dir: 1 }, { test: true, unlocked: true }).err, 'err.terrainInWay', 'on the ground it would dig in');
    const ride = place(G, dip, 20, 30, 1, g0 + 2);
    R.removeHut({ id: ride.id, role: 'entrance' }); R.removeHut({ id: ride.id, role: 'exit' });
    t.ok(!ride.entrance && !ride.exit);
    const sv2 = LB.save(ride, 'Dipper');
    t.ok(sv2.ok, 'saved without huts: ' + sv2.err);
    const dd = LB.get(sv2.id);
    t.eq(dd.lift, 2, 'the station stands one land step above the lowest rails');
    t.ok(dd.entrance && dd.exit && (dd.entrance[0] !== dd.exit[0] || dd.entrance[1] !== dd.exit[1]), 'huts get free spots beside the station: ' + JSON.stringify([dd.entrance, dd.exit]));
    t.eq(JSON.parse(LB.exportText(sv2.id)).lift, 2);
    const di = T.designInfo(dd);
    t.eq(di.lift, 2);
    for (let dir = 0; dir < 4; dir++) {
      newGame(G);
      const z = M.maxZ(30, 30);
      t.eq(T.placeDesign({ design: dd, x: 30, y: 30, dir, z }, { test: true, unlocked: true }).err, 'err.terrainInWay', 'with its station on the land it would dig in');
      const pr = T.placeDesign({ design: dd, x: 30, y: 30, dir, z: z + dd.lift }, { test: true, unlocked: true });
      t.eq(T.placeDesign({ design: dd, x: 30, y: 30, dir }, { test: true, unlocked: true }).cost, pr.cost, 'without a height it stands as low as it can: its lift above the land');
      t.ok(pr.ok, 'lifted it fits in direction ' + dir + ': ' + pr.err);
      t.eq(pr.cost, di.cost, 'supports under the lifted station are in the price');
      const again = place(G, dd, 30, 30, dir, z + dd.lift);
      t.ok(again.entrance && again.exit, 'huts placed');
      t.ok(TR.testRun(again, 6000).ok, 'and it runs');
    }
  }

  // ---------------------------------------------- built-in designs: figures for the picker
  for (const ds of T.designs()) {
    newGame(G);
    const info = T.designInfo(ds);
    const probe = T.placeDesign({ design: ds.id, x: 30, y: 30, dir: 0 }, { test: true, unlocked: true });
    t.ok(probe.ok); t.eq(info.cost, probe.cost, ds.id + ': listed price = price on level ground');
    const b = bbox(probe.parts.concat(probe.huts));
    t.eq(info.w + 'x' + info.h, b.w + 'x' + b.h, ds.id + ' footprint');
    t.eq(info.pieces, ds.list.length); t.ok(info.top >= 0 && info.top <= R.type(ds.type).maxHeight * 0.8 + 4);
    const ride = place(G, ds.id, 24, 30, 1), type = R.typeOf(ride);
    t.ok(TR.testRun(ride, 9000).ok);
    const m = ride.tk.meas, base = R.kindOf(ride).baseRatings(ride, type), s = ds.stats, loose = type.speedVar ? 0.8 : 0.15;
    // DESIGN_STATS=1 node test/run.mjs rides-designs prints the table for src/48-tracktypes.js (after a change of the physics)
    if (process.env.DESIGN_STATS) {
      const r1 = (v) => Math.round(v * 10) / 10;
      console.log('    ' + ds.id + ': [' + [m.len, r1(m.time), r1(m.vmax), r1(m.gp), r1(m.gn), r1(m.gl), m.drops, r1(m.hdrop), m.inv, r1(base.excitement), r1(base.intensity), r1(base.nausea)].join(', ') + '],');
      continue;
    }
    t.eq(s.len, m.len, ds.id + ' length'); t.eq(s.inv, m.inv); t.eq(s.drops, m.drops);
    t.near(s.vmax, m.vmax, loose, ds.id + ' top speed'); t.near(s.gp, m.gp, 0.1, ds.id + ' g');
    t.near(s.e, base.excitement, loose, ds.id + ' listed excitement'); t.near(s.i, base.intensity, loose, ds.id + ' listed intensity'); t.near(s.n, base.nausea, loose, ds.id + ' listed nausea');
    t.near(info.len, m.len, 1);
  }
  t.eq(G.errors.count, 0, 'no errors: ' + JSON.stringify(G.errors.last));
}
