// Save/load: JSON-only state, round trip, slots, compression, migrations,
// finance and action helpers surviving a reload.
import fs from 'node:fs';

export default async function (G, t) {
  G.newGame({ seed: 11, mapSize: 48 });
  // the version the title screen shows and every save records is the release's
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  t.eq(G.VERSION, pkg.version, 'G.VERSION matches package.json');
  // Modules that have left version 1 in this build (wave 2A: guests,
  // research, staff); every module-version expectation below adds them.
  const BASE = G.moduleVersions();
  const M = G.map;
  M.registerElementType('t.thing', { category: 'scenery' });
  let x0 = -1, y0 = -1;
  for (let y = 10; y < 40 && x0 < 0; y++) for (let x = 10; x < 40; x++) if (M.isOwned(x, y) && M.isFlat(x, y) && !M.waterZ(x, y)) { x0 = x; y0 = y; break; }
  t.ok(x0 >= 0, 'found a flat owned tile');
  const z = M.minZ(x0, y0);
  M.addElement(x0, y0, { t: 't.thing', z, top: z + 4, name: '摩天轮 Ferris "quoted"' });

  // Action helper: test mode, charge, refusal.
  const place = G.defineAction('t.place', {
    category: 'landscaping',
    check(a) {
      const r = M.checkFree(a.x, a.y, a.z, a.z + 4);
      return r.ok ? G.ok(2500, { note: 'fine' }) : r;
    },
    apply(a, r) { r.el = M.addElement(a.x, a.y, { t: 't.thing', z: a.z, top: a.z + 4 }); },
  });
  const cash0 = G.finance.cash();
  let r = place({ x: x0, y: y0, z }, { test: true });
  t.eq(r.ok, false); t.eq(r.err, 'err.obstructed');
  r = place({ x: x0, y: y0, z: z + 4 }, { test: true });
  t.ok(r.ok); t.eq(r.cost, 2500); t.eq(G.finance.cash(), cash0, 'test mode is free');
  t.eq(M.elementsAt(x0, y0).length, 1, 'test mode does not mutate');
  let moneyEvt = null;
  G.events.on('money', (amount, cat, where) => { moneyEvt = { amount, cat, where }; });
  r = place({ x: x0, y: y0, z: z + 4 });
  t.ok(r.ok && r.el); t.eq(G.finance.cash(), cash0 - 2500);
  t.eq(moneyEvt.amount, -2500); t.eq(moneyEvt.cat, 'landscaping'); t.near(moneyEvt.where.x, x0 + 0.5, 1e-9);
  t.eq(G.finance.current().v.landscaping, -2500);
  G.finance.setCash(100);
  r = place({ x: x0, y: y0, z: z + 8 });
  t.eq(r.err, 'err.noMoney'); t.eq(M.elementsAt(x0, y0).length, 2);
  r = place({ x: x0, y: y0, z: z + 8 }, { free: true });
  t.ok(r.ok); t.eq(G.finance.cash(), 100, 'free execution');
  G.finance.earn(5000, 'rides');
  t.eq(G.finance.current().v.rides, 5000);
  t.eq(G.finance.monthTotal(G.finance.current()), 2500);
  t.eq(G.fmt.money(123456), '$1,234.56'); t.eq(G.fmt.money(-5), '-$0.05'); t.eq(G.fmt.money(250000, { whole: true }), '$2,500');

  G.news.post({ kind: 'good', key: 'park.defaultName', params: { n: 3 }, focus: { x: 5, y: 6, z: 7 } });
  G.park.setName('测试乐园 Test');
  G.sim.step(200);

  // State must be pure JSON: a parse/stringify round trip is lossless.
  const json = JSON.stringify(G.state);
  t.eq(JSON.stringify(JSON.parse(json)), json, 'state is plain JSON');
  const hash = G.debug.hash();

  // Text round trip into a fresh instance.
  const text = G.save.serialize();
  const G2 = t.fresh();
  G2.map.registerElementType('t.thing', { category: 'scenery' });
  let loaded = 0;
  G2.events.on('gameLoaded', (e) => { if (!e.isNew) loaded++; });
  r = G2.save.load(text);
  t.ok(r.ok, 'load ok'); t.eq(loaded, 1);
  t.eq(G2.debug.hash(), hash, 'identical state after load');
  t.eq(G2.map.W, 48); t.eq(G2.map.elementsAt(x0, y0).length, 3);
  t.eq(G2.map.elementsAt(x0, y0)[0].name, '摩天轮 Ferris "quoted"');
  t.eq(G2.park.name(), '测试乐园 Test');
  t.eq(G2.news.items().length, 1);
  // Both instances continue identically (RNG state was saved).
  G.sim.step(300); G2.sim.step(300);
  t.eq(G2.debug.hash(), G.debug.hash(), 'sims stay in lockstep after load');

  // Compressed slots.
  const packed = G.save.pack();
  t.ok(packed.length < G.save.serialize().length / 3, 'compression helps: ' + packed.length + ' vs ' + G.save.serialize().length);
  for (let i = 0; i < packed.length; i++) {
    const c = packed.charCodeAt(i);
    if (i >= 3 && (c < 32 || c > 32799)) t.fail('packed char out of the safe range');
  }
  r = G.save.toSlot('slot1');
  t.ok(r.ok && r.bytes > 0);
  t.ok(G.save.hasSlot('slot1')); t.eq(G.save.slots()[0].slot, 'slot1'); t.eq(G.save.latestSlot(), 'slot1');
  const h2 = G.debug.hash();
  G.newGame({ seed: 1, mapSize: 16 });
  t.ne(G.debug.hash(), h2);
  t.ok(G.save.fromSlot('slot1').ok);
  t.eq(G.debug.hash(), h2, 'slot round trip');
  G.save.deleteSlot('slot1');
  t.ok(!G.save.hasSlot('slot1')); t.eq(G.save.fromSlot('slot1').err, 'save.err.missing');

  // LZ round trip on awkward input, including a dictionary reset.
  const samples = ['', 'a', 'aaaaaaaaaaaaaaaaaaaaaa', 'abababababababab', 'TOBEORNOTTOBEORTOBEORNOT#'];
  let big = '';
  const rng = G.makeRng(4);
  for (let i = 0; i < 400000; i++) big += String.fromCharCode(32 + rng.int(90));
  samples.push(big);
  samples.push(JSON.stringify({ name: '中文名称', list: [1, 2, 3], deep: { a: 'é' } }));
  for (const s of samples) {
    const ascii = G.lz.toAscii(s);
    t.eq(G.lz.unpack(G.lz.pack(ascii)), ascii, 'lz round trip (' + s.length + ' chars)');
  }
  t.deepEq(JSON.parse(G.lz.unpackJson(G.lz.packJson('{"名":"值"}'))), { 名: '值' });

  // Invalid input and migrations.
  t.eq(G.save.load('not json').err, 'save.err.invalid');
  t.eq(G.save.load('{"format":"other"}').err, 'save.err.invalid');
  t.eq(G.save.load('Z1:一丁not a packed save').err, 'save.err.invalid');
  t.eq(G.save.load('{"format":"skyrail-park-save","state":7}').err, 'save.err.invalid');
  const doc = JSON.parse(G.save.serialize());
  t.eq(doc.version, G.SAVE_VERSION); t.eq(doc.app, G.VERSION); t.eq(doc.state.version, G.SAVE_VERSION);
  t.deepEq(doc.state.mv, BASE, 'the module versions of this build');
  t.eq(Object.keys(BASE).sort().map((k) => k + ':' + BASE[k]).join(' '), 'guests:3 research:2 staff:2 terrain:2 trains:3', 'the modules wave 2A (and G-KARTS: trains, G-RIGHTS: terrain) moved to version 2; trains 3: chairlift cable speed; guests 3: the survey kept in the save');
  // A save from a newer version is refused before the running game is touched,
  // and the refusal says which version wrote it when the document tells.
  {
    const before = G.debug.hash();
    let unloads = 0;
    const off = G.events.on('gameUnload', () => { unloads++; });
    doc.state.version = 999;
    let res = G.save.load(JSON.stringify(doc));
    t.eq(res.err, 'save.err.newerPlain', 'same app version, newer format'); t.ok(G.save.isNewer(res));
    doc.app = '9.4.0';
    res = G.save.load(JSON.stringify(doc));
    t.eq(res.err, 'save.err.newer'); t.deepEq(res.params, { theirs: '9.4.0', ours: G.VERSION }); t.ok(G.save.isNewer(res));
    t.ok(G.tErr(res).indexOf('9.4.0') > 0 && G.tErr(res).indexOf(G.VERSION) > 0 && G.tErr(res).indexOf('{') < 0, G.tErr(res));
    G.i18n.setLang('zh');
    t.ok(G.tErr(res).indexOf('9.4.0') > 0 && G.tErr(res).indexOf('{') < 0, G.tErr(res));
    G.i18n.setLang('en');
    t.throws(() => G.save.deserialize(JSON.stringify(doc)));
    t.eq(G.save.toSlot('fromTheFuture').ok, true);
    G.platform.storage.set('skyrail.save.fromTheFuture', 'Z1:' + G.lz.packJson(JSON.stringify(doc)));
    t.ok(G.save.isNewer(G.save.fromSlot('fromTheFuture')), 'the same from a slot');
    G.save.deleteSlot('fromTheFuture');
    // one module's slice from a newer build is enough
    doc.state.version = G.SAVE_VERSION;
    doc.state.mv = { news: 4 };
    t.ok(G.save.isNewer(G.save.load(JSON.stringify(doc))), 'a newer module version');
    t.eq(G.debug.hash(), before, 'the game in progress is untouched'); t.eq(unloads, 0);
    t.ok(!G.save.isNewer(G.save.load('nonsense')) && !G.save.isNewer(G.ok(0)));
    // a module this build does not have is no reason to refuse
    doc.state.mv = { 'not.in.this.build': 7 };
    t.ok(G.save.load(JSON.stringify(doc)).ok);
    t.deepEq(G.state.mv, { ...BASE, 'not.in.this.build': 7 }, 'and its version is kept as written');
    G.events.off('gameUnload', off);
    doc.app = G.VERSION; delete doc.state.mv;
  }
  const old = G.SAVE_VERSION;
  G.SAVE_VERSION = old + 1;
  G.save.registerMigration(old, (state) => { state.migrated = true; });
  doc.state.version = old;
  t.ok(G.save.load(JSON.stringify(doc)).ok);
  t.eq(G.state.migrated, true); t.eq(G.state.version, old + 1);
  G.SAVE_VERSION = old;
  // The first format (no state.mv, version 1) loads and is stamped.
  doc.state.version = 1; delete doc.state.mv; delete doc.state.migrated;
  t.ok(G.save.load(JSON.stringify(doc)).ok);
  t.eq(G.state.version, G.SAVE_VERSION); t.deepEq(G.state.mv, BASE);

  // A module's own version and migration steps.
  {
    const ran = [];
    const def = G.registerModule({
      name: 'zz.shape', version: 3,
      migrate: {
        1(state) { ran.push(1); if (state.shape) { state.shape.list = [state.shape.one]; delete state.shape.one; } },
        2(state) { ran.push(2); if (state.shape) state.shape.n = state.shape.list.length; },
      },
      init(state) { state.shape = { list: [], n: 0 }; },
      load(state) { if (!state.shape) this.init(state); ran.push('load'); },
    });
    t.deepEq(G.moduleVersions(), { ...BASE, 'zz.shape': 3 });
    G.newGame({ seed: 3, mapSize: 16 });
    t.deepEq(G.state.mv, { ...BASE, 'zz.shape': 3 }); t.deepEq(ran, ['load'], 'a new game needs no migration');
    const d3 = JSON.parse(G.save.serialize());
    const as = (mv, shape) => { ran.length = 0; const d = JSON.parse(JSON.stringify(d3)); if (mv === null) delete d.state.mv; else d.state.mv = mv; if (shape === null) delete d.state.shape; else d.state.shape = shape; return G.save.load(JSON.stringify(d)); };
    t.ok(as(null, { one: 'a' }).ok);
    t.deepEq(ran, [1, 2, 'load'], 'from version 1: every step in order, before load');
    t.deepEq(G.state.shape, { list: ['a'], n: 1 }); t.deepEq(G.state.mv, { ...BASE, 'zz.shape': 3 });
    t.ok(as({ 'zz.shape': 2 }, { list: ['a', 'b'] }).ok);
    t.deepEq(ran, [2, 'load'], 'from version 2: the last step only'); t.eq(G.state.shape.n, 2);
    t.ok(as({ 'zz.shape': 3 }, { list: [], n: 0 }).ok);
    t.deepEq(ran, ['load'], 'current: nothing to do');
    t.ok(as(null, null).ok);
    t.deepEq(G.state.shape, { list: [], n: 0 }, 'a save without the slice: the steps cope, load creates it');
    t.ok(G.save.isNewer(as({ 'zz.shape': 4 }, { list: [], n: 0 })), 'a newer slice is refused');
    // a throwing step is reported and the other modules still load
    def.migrate[2] = () => { throw new Error('step failed'); };
    const errs = G.errors.count;
    t.ok(as({ 'zz.shape': 2 }, { list: [] }).ok);
    t.eq(G.errors.count, errs + 1); t.ok(G.errors.last.indexOf('zz.shape.migrate.2') >= 0, G.errors.last);
    G.errors.count = errs;
    G.registerModule({ name: 'zz.shape' });
    t.deepEq(G.moduleVersions(), BASE);
  }

  // Modules added after a save was made get their state through load().
  const doc2 = JSON.parse(text);
  delete doc2.state.news; delete doc2.state.park;
  t.ok(G.save.load(JSON.stringify(doc2)).ok);
  t.ok(G.state.news && G.state.park, 'missing slices are re-created');

  // Autosave: taken after the whole rollover, so loading it loses nothing.
  {
    G.registerModule({
      name: 'zz.late',     // registered after 'save': its monthly() runs later in the chain
      init(state) { state.late = { months: 0, years: 0, evt: 0 }; },
      load(state) { if (!state.late) this.init(state); },
      monthly() { G.state.late.months++; G.finance.spend(1000, 'running'); },
      yearly() { G.state.late.years++; },
    });
    const onMonth = G.events.on('month', () => { G.state.late.evt++; });
    G.newGame({ seed: 21, mapSize: 16, generator: G.mapgen.flat });
    G.save.autosave = true;
    const toRollover = G.clock.ticks({ months: 10 });     // March -> January: crosses a year
    G.sim.step(toRollover);
    t.deepEq(G.state.late, { months: 10, years: 1, evt: 10 });
    const auto = G.save.slots().find((e) => e.slot === 'auto');
    t.ok(auto, 'autosave written'); t.eq(auto.tick, toRollover);
    t.ok(auto.at > 1.5e12, 'slot timestamp is wall-clock time: ' + auto.at);
    const liveAtRollover = t.fresh();
    G.sim.step(500);
    const liveHash = G.debug.hash(), liveLate = JSON.stringify(G.state.late);
    t.ok(G.save.fromSlot('auto').ok);
    t.deepEq(G.state.late, { months: 10, years: 1, evt: 10 }, 'the autosave holds the finished rollover');
    G.save.autosave = false;
    G.sim.step(500);
    t.eq(JSON.stringify(G.state.late), liveLate);
    t.eq(G.debug.hash(), liveHash, 'loaded autosave + N ticks == uninterrupted run');
    void liveAtRollover;

    // Background mode: the snapshot is taken at the rollover, compressed in
    // slices, and is the same save.
    G.save.deleteSlot('auto');
    G.save.autosave = true;
    G.save.background = true;
    let savedEvents = 0;
    const onSaved = G.events.on('saved', (slot) => { if (slot === 'auto') savedEvents++; });
    const atMonthStart = () => G.state.clock.day === 1 && G.state.clock.dayTick === 0;
    while (!atMonthStart()) G.sim.tick();
    const hashAtRollover = G.debug.hash(), tickAtRollover = G.state.clock.tick;
    t.eq(savedEvents, 0, 'nothing written yet: the job is pending');
    G.sim.step(40);                                    // the game moves on while the job is pending
    t.eq(savedEvents, 0, 'still pending while the game runs');
    let guard = 0;
    while (G.save.pump(0) && guard++ < 10000) { /* slices */ }
    t.eq(savedEvents, 1, 'the job finishes through pump');
    t.eq(G.save.slots()[0].tick, tickAtRollover, 'the entry describes the snapshot, not the present');
    t.ok(G.save.fromSlot('auto').ok);
    t.eq(G.debug.hash(), hashAtRollover, 'background autosave == state at the end of the rollover tick');
    // A pending job is flushed by any slot function.
    G.sim.tick();
    while (!atMonthStart()) G.sim.tick();
    t.eq(G.save.slots()[0].tick, G.state.clock.tick, 'slots() flushes the pending autosave');
    G.events.off('saved', onSaved);
    // A save the player asked for (toSlotSoon): the snapshot now, the slot after the slices,
    // done() with toSlot's result; without background it is toSlot.
    {
      G.save.autosave = false;
      const hashNow = G.debug.hash(), tickNow = G.state.clock.tick;
      let got = null, n = 0;
      const r = G.save.toSlotSoon('soon', { thumb: null }, (res) => { got = res; n++; });
      t.ok(r.ok && r.pending, 'toSlotSoon in the background is pending');
      t.eq(G.save.pending(), 'soon');
      G.sim.step(30);
      t.eq(got, null, 'nothing written while it is pending');
      let g2 = 0;
      while (G.save.pump(0) && g2++ < 10000) { /* slices */ }
      t.ok(got && got.ok && got.bytes > 0, 'done() gets the result once the slot is written');
      t.eq(n, 1); t.eq(G.save.pending(), null);
      t.eq(G.save.slots().find((e) => e.slot === 'soon').tick, tickNow, 'the slot holds the moment of the request');
      t.ok(G.save.fromSlot('soon').ok);
      t.eq(G.debug.hash(), hashNow, 'and loads as that moment');
      // slotText + load (the menu's two halves) == fromSlot
      G.sim.step(10);
      const txt = G.save.slotText('soon');
      t.ok(typeof txt === 'string' && txt.charAt(0) === '{', 'slotText is the uncompressed JSON');
      t.ok(G.save.load(txt).ok);
      t.eq(G.debug.hash(), hashNow, 'slotText + load == fromSlot');
      t.eq(G.save.slotText('no such slot'), null);
      // a slot function before the slices are done finishes it at once
      got = null;
      G.save.toSlotSoon('soon', {}, (res) => { got = res; });
      t.ok(G.save.hasSlot('soon') && got && got.ok, 'hasSlot() flushes it');
      G.save.background = false;
      got = null;
      const r2 = G.save.toSlotSoon('soon', {}, (res) => { got = res; });
      t.ok(r2.ok && !r2.pending && got === r2, 'headless: written at once, done() called before it returns');
      G.save.deleteSlot('soon');
      G.save.autosave = true;
    }
    G.save.background = false;
    {
      const text = G.lz.toAscii(G.save.serialize()), pk = G.lz.packer(text);
      let steps = 0;
      while (!pk.step(499)) steps++;
      t.ok(steps > 3, 'packer ran in slices: ' + steps);
      t.eq(pk.result(), G.lz.pack(text), 'sliced packing == one-shot packing');
      t.eq(G.lz.packer('').step(10), true); t.eq(G.lz.pack(''), '');
    }

    // Suspended (title screen): nothing is written.
    G.save.autosave = true;
    G.save.suspended = true;
    const before = JSON.stringify(G.save.slots());
    t.eq(G.save.toSlot('quick').err, 'save.err.suspended');
    G.sim.step(G.clock.ticks({ months: 2 }));
    t.eq(JSON.stringify(G.save.slots()), before, 'no autosave while suspended');
    G.save.suspended = false;
    G.sim.step(G.clock.ticks({ months: 1 }));
    t.ne(JSON.stringify(G.save.slots()), before, 'autosave resumes');
    G.save.autosave = false;
    G.events.off('month', onMonth);
    G.registerModule({ name: 'zz.late' });
    G.save.deleteSlot('auto');
  }

  // Autosave interval (a preference): every month, every third month or once a year.
  {
    G.newGame({ seed: 22, mapSize: 16, generator: G.mapgen.flat });
    G.save.autosave = true;
    const saves = [];
    const on = G.events.on('saved', (slot) => { if (slot === 'auto') saves.push(G.clock.monthsElapsed()); });
    t.eq(G.prefs.get('autosaveEvery'), 1);
    t.eq(G.prefs.set('autosaveEvery', 2), false, 'not an interval on offer');
    t.ok(G.prefs.set('autosaveEvery', 3));
    G.sim.step(G.clock.ticks({ months: 13 }));
    t.deepEq(saves, [3, 6, 9, 12]);
    saves.length = 0;
    G.prefs.set('autosaveEvery', 12);
    G.sim.step(G.clock.ticks({ months: 12 }));
    t.deepEq(saves, [24]);
    saves.length = 0;
    G.prefs.set('autosaveEvery', 1);
    G.sim.step(G.clock.ticks({ months: 2 }));
    t.deepEq(saves, [26, 27]);
    G.events.off('saved', on);
    G.save.autosave = false;
    G.save.deleteSlot('auto');
    t.eq(JSON.parse(G.platform.storage.get('skyrail.prefs')).autosaveEvery, 1, 'kept with the settings, not with a game');
  }

  // No-money games never charge.
  G.newGame({ seed: 2, mapSize: 16, noMoney: true });
  const c0 = G.finance.cash();
  G.finance.spend(999999999, 'construction');
  t.eq(G.finance.cash(), c0); t.ok(G.finance.canAfford(1e12));
}
