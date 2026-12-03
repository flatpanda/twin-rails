// Research: invention pool order, funding, staged progress, project sizes
// and pacing, unlocks, news, priorities, scenario overrides, sandbox
// "everything unlocked", save; track features (G.research.hasFeature,
// contract 3.0 of docs/fusion/PLAN.md), the reveal rule, the scenario
// research focus and an old save with looping coasters.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './harness.mjs';

export default async function (G, t) {
  const DAY = G.C.TICKS_PER_DAY, RS = G.research, C = G.content;
  const reg = (kind, id, category, tier) => C.register(kind, { id, nameKey: 'research.unknown', research: tier === null ? undefined : { category, tier } });
  // Test content next to whatever the real modules registered.
  reg('ride', 't.basic', 'gentle', 0);
  reg('ride', 't.plain', 'gentle', null);
  for (let i = 0; i < 8; i++) reg('ride', 't.one' + i, i % 2 ? 'thrill' : 'gentle', 1);
  for (let i = 0; i < 5; i++) reg('scenery', 't.two' + i, 'scenery', 2);
  reg('ride', 't.late', 'coaster', 7);

  G.newGame({ seed: 11, mapSize: 16, generator: G.mapgen.flat });
  const s = G.state.research;
  const tier = (key) => { const i = key.indexOf(':'); return C.get(key.slice(0, i), key.slice(i + 1)).research.tier; };

  // ---- pool: every tier >= 1 definition, lower tiers first
  t.ok(s.pool.length >= 14);
  t.ok(s.pool.indexOf('ride:t.one3') >= 0 && s.pool.indexOf('scenery:t.two4') >= 0 && s.pool.indexOf('ride:t.late') >= 0);
  t.eq(s.pool.indexOf('ride:t.basic'), -1); t.eq(s.pool.indexOf('ride:t.plain'), -1);
  for (let i = 1; i < s.pool.length; i++) if (tier(s.pool[i]) < tier(s.pool[i - 1])) t.fail('pool not ordered by tier at ' + i);
  t.eq(new Set(s.pool).size, s.pool.length, 'no duplicates');
  // inside a tier flat rides and stalls lead, scenery and tracked ride types are spread between them
  const cat = (key) => { const i = key.indexOf(':'); return C.get(key.slice(0, i), key.slice(i + 1)).research.category; };
  const cls = (key) => (cat(key) === 'scenery' ? 'c' : ['coaster', 'water', 'transport'].includes(cat(key)) ? 'b' : 'a');
  const tier1 = s.pool.filter((k) => tier(k) === 1), n1 = { a: 0, b: 0, c: 0 };
  for (const k of tier1) n1[cls(k)]++;
  t.ok(n1.a >= 8, 'tier 1 has flat rides and stalls: ' + JSON.stringify(n1));
  t.deepEq(tier1.slice(0, 2).map(cls), ['a', 'a'], 'the first two inventions are flat rides or stalls');
  if (n1.c >= 2 && n1.a >= 4) t.deepEq(tier1.slice(0, 4).map(cls), ['a', 'a', 'c', 'a'], 'then scenery, then another');
  for (let i = 3; i < tier1.length && n1.a > i; i++) t.ok(tier1.slice(i - 3, i + 1).some((k) => cls(k) === 'a'), 'never four in a row without a flat ride or stall while there are some left (' + i + ')');
  t.ok(RS.projectSize('scenery') < RS.projectSize('shop') && RS.projectSize('shop') < RS.projectSize('gentle') && RS.projectSize('gentle') < RS.projectSize('coaster'), 'small projects are less work');
  const pool0 = s.pool.slice();
  const GA = t.fresh(), GB = t.fresh();
  for (const g of [GA, GB]) {
    for (const kind of C.kinds()) for (const d of C.list(kind)) g.content.register(kind, { id: d.id, nameKey: d.nameKey, research: d.research && { category: d.research.category, tier: d.research.tier } });
  }
  GA.newGame({ seed: 11, mapSize: 16, generator: GA.mapgen.flat });
  GB.newGame({ seed: 12, mapSize: 16, generator: GB.mapgen.flat });
  t.deepEq(GA.state.research.pool, pool0, 'same seed, same order');
  t.ne(JSON.stringify(GB.state.research.pool), JSON.stringify(pool0), 'the shuffle depends on the seed');
  t.deepEq(GB.state.research.pool.slice().sort(), pool0.slice().sort(), 'same items');

  // ---- availability
  t.ok(RS.isAvailable('ride', 't.basic')); t.ok(RS.isAvailable('ride', 't.plain'));
  t.ok(!RS.isAvailable('ride', 't.one0')); t.ok(!RS.isAvailable('ride', 't.late'));
  t.ok(!RS.isAvailable('ride', 'no.such.thing'));
  t.eq(C.available('ride', 't.one0'), false, 'the content registry asks research');

  // ---- funding and staged progress
  t.eq(RS.funding(), 2); t.eq(RS.monthlyCost(), 10000); t.eq(RS.monthlyCost(3), 20000); t.eq(RS.monthlyCost(0), 0);
  t.eq(RS.setFunding({ level: 7 }).err, 'err.badValue');
  t.eq(RS.current(), null, 'nothing picked before the first day');
  t.ok(RS.waiting(), 'but one will be: the window says so, not "nothing left"');
  const cash0 = G.finance.cash();
  G.sim.step(DAY);
  const cur = RS.current();
  t.eq(cur.key, pool0[0], 'first project is the head of the pool');
  t.eq(cur.stage, 0); t.ok(cur.progress > 0 && cur.progress < 0.05);
  t.eq(G.finance.cash(), cash0 - 333, 'one day of normal funding');
  const size = RS.projectSize(cur.category), flat = RS.eta() / size;
  t.ok(flat > 36 && flat < 50, 'a flat ride takes about six weeks at normal funding: ' + RS.eta() + ' days for a project of size ' + size);
  t.ok(RS.setFunding({ level: 0 }).ok);
  const frozen = RS.current().progress;
  G.sim.step(DAY * 5);
  t.eq(RS.current().progress, frozen, 'no funding, no progress');
  t.eq(G.finance.cash(), cash0 - 333, 'and no cost');
  t.eq(RS.eta(), -1);
  t.ok(RS.setFunding({ level: 3 }).ok);
  const eta = RS.eta();
  t.ok(eta / size > 22 && eta / size < 30, 'max funding: ' + eta);
  const half = Math.floor(eta / 2);
  G.sim.step(DAY * half);
  t.ok(RS.current().stage >= 1, 'stages advance');
  t.eq(s.done, 0);
  G.sim.step(DAY * (eta - half + Math.ceil(eta * 0.25)));
  t.eq(s.done, 1, 'first invention is finished about on time');
  const [k0, id0] = [pool0[0].slice(0, pool0[0].indexOf(':')), pool0[0].slice(pool0[0].indexOf(':') + 1)];
  t.ok(RS.isAvailable(k0, id0), 'invented item is available');
  t.eq(RS.last().key, pool0[0]);
  t.eq(s.pool.indexOf(pool0[0]), -1);
  const news = G.news.items().filter((n) => n.kind === 'research');
  t.eq(news.length, 1); t.eq(news[0].key, 'research.news.invented');
  t.ok(G.news.text(news[0]).length > 10);
  t.eq(RS.current().key, pool0[1], 'next project follows the pool order');
  let events = 0;
  const on = G.events.on('researchDone', () => { events++; });
  let days = 0;
  for (; days < 200 && s.done < 3; days++) G.sim.step(DAY);
  t.eq(s.done, 3); t.eq(events, 2);
  t.ok(s.known[pool0[1]] && s.known[pool0[2]], 'completion follows the pool order');
  const work = pool0.slice(1, 3).reduce((a, k) => a + RS.projectSize(cat(k)), 0);
  t.ok(days > work * 20 && days < work * 34, 'two more inventions take as long as their sizes say: ' + days + ' days for ' + work);
  G.events.off('researchDone', on);

  // ---- pacing: a normally funded park sees an invention every month or two, the first ones flat rides and stalls
  {
    const GP = t.fresh();
    GP.newGame({ seed: 5, mapSize: 16, generator: GP.mapgen.flat });
    const got = [];
    GP.events.on('researchDone', (e) => { if (e) got.push({ day: GP.state.clock.days, category: e.category }); });
    GP.sim.step(DAY * 30 * 12);
    t.ok(got.length >= 8 && got.length <= 16, 'a year of normal funding: ' + got.length + ' inventions');
    const gaps = got.map((g, i) => g.day - (i ? got[i - 1].day : 0));
    t.ok(Math.max(...gaps) <= 70, 'never more than about two months apart: ' + Math.max(...gaps) + ' days');
    t.ok(got.slice(0, 5).filter((g) => g.category !== 'scenery').length >= 3, 'rides and stalls among the first five: ' + got.slice(0, 5).map((g) => g.category));
    const rides = got.filter((g) => ['gentle', 'thrill', 'shop'].includes(g.category));
    t.ok(rides.length >= 5 && rides[0].day <= 50, 'flat rides and stalls come early: ' + rides.length + ', the first on day ' + (rides[0] && rides[0].day));
    t.eq(-GP.finance.months().reduce((a, m) => a + (m.v.research || 0), 0), 12 * GP.research.monthlyCost(2), 'at the price shown');
  }

  // ---- the whole catalogue of the build: an invention every month to six weeks at normal funding,
  // everything within four and a half years at full funding (wave 2B added five coaster types);
  // what the window says about it holds
  {
    const run = (level, off) => {
      const GC = t.fresh();
      GC.newGame({ seed: 9, mapSize: 16, generator: GC.mapgen.flat });
      GC.research.setFunding({ level });
      for (const c of off || []) GC.research.setPriority({ category: c, on: false });
      const n = GC.research.pending().filter((e) => !(off || []).includes(e.category)).length;
      GC.sim.step(DAY);                                  // the first project is picked
      const pace = GC.research.pace(), all = GC.research.etaAll(), low = GC.research.pace(1);
      let last = 0, done = 0;
      GC.events.on('researchDone', (e) => { if (e) { done++; last = GC.state.clock.days; } });
      for (let d = 0; d < 360 * 12 && GC.research.current(); d += 30) GC.sim.step(DAY * 30);
      return { n, done, last, pace, all, low, G: GC };
    };
    const normal = run(2), full = run(3);
    t.ok(normal.n >= 50, 'the catalogue: ' + normal.n + ' inventions');
    t.eq(normal.done, normal.n); t.eq(full.done, full.n);
    const gap = normal.last / normal.n;
    t.ok(gap >= 24 && gap <= 45, 'normal funding: one invention every ' + gap.toFixed(1) + ' days on average');
    t.ok(full.last <= 360 * 4.5, 'full funding: the whole catalogue in ' + (full.last / 360).toFixed(2) + ' years');
    t.ok(full.last >= 360 * 1.5, 'and not at once: ' + (full.last / 360).toFixed(2) + ' years');
    t.near(normal.pace, gap, gap * 0.06, 'the pace the window shows is the pace that happens');
    t.near(normal.all, normal.last, normal.last * 0.05, 'and so is the date for the whole list: ' + normal.all + ' / ' + normal.last);
    t.near(full.all, full.last, full.last * 0.05);
    t.ok(full.pace < normal.pace && normal.low > normal.pace, 'more funding, faster: ' + [normal.low, normal.pace, full.pace].map((v) => v.toFixed(1)));
    t.eq(normal.G.research.pace(), -1, 'nothing left: no pace'); t.eq(normal.G.research.etaAll(), -1);
    // fields switched off are left out of both figures
    const rides = run(3, ['scenery', 'shop']);
    t.eq(rides.done, rides.n); t.ok(rides.n < full.n && rides.last < full.last);
    t.near(rides.all, rides.last, rides.last * 0.06, 'rides only: ' + rides.all + ' / ' + rides.last);
    t.ok(rides.pace > full.pace, 'rides alone are the bigger projects');
    const none = t.fresh();
    none.newGame({ seed: 9, mapSize: 16, generator: none.mapgen.flat });
    none.research.setFunding({ level: 0 });
    none.sim.step(DAY);
    t.eq(none.research.pace(), -1); t.eq(none.research.etaAll(), -1); t.ok(none.research.pace(2) > 0, 'what a level would buy can be asked');
  }

  // ---- priorities
  for (const c of RS.CATEGORIES) if (c !== 'scenery') RS.setPriority({ category: c, on: false });
  t.ok(!RS.priority('thrill')); t.ok(RS.priority('scenery'));
  G.sim.step(DAY * 45);
  t.eq(RS.current().category, 'scenery', 'only enabled categories are researched');
  const firstScenery = s.pool.find((k) => C.get(k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)).research.category === 'scenery');
  t.eq(RS.current().key, firstScenery, 'first pending item of an enabled category');
  RS.setPriority({ category: 'scenery', on: false });
  G.sim.step(DAY * 45);
  const idle = G.finance.cash();
  t.ok(!RS.waiting(), 'every field off: nothing is waiting to start');
  if (RS.current() === null) { G.sim.step(DAY * 3); t.eq(G.finance.cash(), idle, 'idle research costs nothing'); }
  for (const c of RS.CATEGORIES) RS.setPriority({ category: c, on: true });

  // ---- direct unlock, pending / known lists
  t.ok(RS.unlock('ride', 't.late'));
  t.ok(RS.isAvailable('ride', 't.late'));
  t.ok(RS.known().some((e) => e.key === 'ride:t.late'));
  t.ok(!RS.pending().some((e) => e.key === 'ride:t.late'));

  // ---- save round trip
  G.sim.step(DAY * 3 + 17);
  const text = G.save.serialize();
  G.sim.step(DAY * 100);
  const played = JSON.stringify(G.state.research);
  t.ok(G.save.load(text).ok);
  G.sim.step(DAY * 100);
  t.eq(JSON.stringify(G.state.research), played, 'research survives a save and continues identically');

  // ---- sandbox option and scenario overrides
  t.ok(!RS.isAvailable('scenery', 't.two0') || G.state.research.known['scenery:t.two0']);
  t.ok(RS.setAllUnlocked({ on: true }).ok);
  t.ok(RS.isAvailable('ride', 't.one7') && RS.isAvailable('scenery', 't.two0'), 'everything unlocked');
  t.ok(RS.setAllUnlocked({ on: false }).ok);

  G.newGame({
    seed: 3, mapSize: 16, generator: G.mapgen.flat, sandbox: false,
    scenario: { research: { unlocked: ['ride:t.one1', { kind: 'ride', id: 't.late' }], researchable: ['ride:t.one2', 'scenery:t.two1', 'ride:t.one1'], locked: ['ride:t.basic'], funding: 1 } },
  });
  const s2 = G.state.research;
  t.deepEq(s2.pool.slice().sort(), ['ride:t.one2', 'scenery:t.two1']);
  t.eq(s2.pool[0], 'ride:t.one2', 'tier order holds for scenario lists');
  t.ok(RS.isAvailable('ride', 't.one1') && RS.isAvailable('ride', 't.late'), 'scenario unlocks');
  t.ok(!RS.isAvailable('ride', 't.basic'), 'scenario lock beats tier 0');
  t.ok(!RS.isAvailable('ride', 't.one5'), 'not researchable in this scenario');
  t.eq(RS.funding(), 1);
  t.eq(RS.setAllUnlocked({ on: true }).err, 'research.err.sandboxOnly');
  G.sim.step(DAY * 260);
  t.eq(s2.done, 2); t.eq(s2.pool.length, 0); t.eq(RS.current(), null, 'pool exhausted');
  const c2 = G.finance.cash();
  G.sim.step(DAY * 5);
  t.eq(G.finance.cash(), c2, 'finished research costs nothing');

  G.newGame({ seed: 3, mapSize: 16, generator: G.mapgen.flat, scenario: { research: { allUnlocked: true } } });
  t.ok(RS.isAvailable('ride', 't.late'));
  // Content that appears after a game was saved joins the pool on load.
  const text2 = G.save.serialize();
  reg('ride', 't.new', 'water', 2);
  t.ok(G.save.load(text2).ok);
  t.ok(G.state.research.pool.indexOf('ride:t.new') >= 0);

  features(t);
}

function features(t) {
  let DAY = 0;
  // ---- every scenario made before features: everything there, nothing to research, the same pool
  {
    const G = t.fresh(), RS = G.research;
    DAY = G.C.TICKS_PER_DAY;
    const ids = G.content.list('feature').map((d) => d.id);
    t.deepEq(ids.slice().sort(), ['banked', 'booster', 'cork', 'halfLoop', 'helix', 'loop', 'photo', 'rapids', 'slopedTurn', 'steep', 'steepTurn'], 'the researchable features of contract 3.0');
    t.ok(RS.hasFeature('loop') && RS.hasFeature('banked'), 'no game: every feature is there');
    G.newGame({ seed: 4, mapSize: 16, generator: G.mapgen.flat });
    for (const f of ids.concat(RS.ALWAYS_FEATURES)) t.ok(RS.hasFeature(f), 'a game without a features list has ' + f);
    t.ok(!G.state.research.pool.some((k) => k.startsWith('feature:')), 'and researches none');
    t.ok(RS.hasFeature('no.such.feature'), 'an id the research module does not know never locks a piece');
    for (const d of G.content.list('feature')) {
      t.eq(d.research.category, 'coaster'); t.ok(d.research.tier >= 1);
      for (const q of d.requires) t.ok(G.content.get('feature', q).research.tier < d.research.tier, d.id + ' comes after ' + q);
    }
  }

  // ---- a scenario that starts without features: they arrive in prerequisite order, the pace holds
  {
    const G = t.fresh(), RS = G.research;
    G.newGame({ seed: 9, mapSize: 16, generator: G.mapgen.flat, sandbox: false, scenario: { research: { features: [] } } });
    const s = G.state.research;
    t.ok(!RS.hasFeature('steep') && !RS.hasFeature('banked') && !RS.hasFeature('helix'), 'locked at the start');
    t.ok(RS.hasFeature('flat') && RS.hasFeature('brakes') && RS.hasFeature('water'), 'the basic ones never are');
    t.ok(RS.hasFeature('photo'), 'a ride type there from the start grants its own pieces (the pocket coaster has a camera)');
    t.ok(!RS.isAvailable('feature', 'steepTurn') && RS.isAvailable('feature', 'photo'), 'isAvailable answers for features too');
    // a feature that gates nothing (only the types whose speciality it is can carry its pieces, and they
    // bring it) takes no research time: it is there as soon as what it requires is (loops need steep slopes)
    for (const f of ['loop', 'halfLoop', 'cork', 'booster', 'rapids', 'photo']) t.ok(!G.track.gates(f), f + ' gates no piece of a type that does not bring it');
    for (const f of ['booster', 'rapids', 'photo']) t.ok(RS.hasFeature(f) && s.pool.indexOf('feature:' + f) < 0, f + ' is there from the start');
    t.ok(!RS.hasFeature('loop') && !RS.hasFeature('cork'), 'loops wait for steep slopes');
    for (const f of ['banked', 'steep', 'slopedTurn', 'helix', 'steepTurn']) t.ok(G.track.gates(f) && s.pool.indexOf('feature:' + f) >= 0, f + ' gates pieces and is researched');
    t.deepEq(RS.featuresOf('loopCoaster').sort(), ['booster', 'cork', 'halfLoop', 'loop', 'photo', 'steep'], 'the looping coaster grants its specialities and what they require');
    const n = RS.pending().length, order = [];
    let last = 0;
    G.events.on('researchDone', (e) => { if (e) { last = G.state.clock.days; if (e.kind === 'feature') order.push(e.id); } });
    G.sim.step(DAY);
    t.near(RS.pace(), 34, 11, 'the pace the window shows with features in the list: ' + RS.pace().toFixed(1));
    const seen = {};
    for (let d = 0; d < 360 * 12 && RS.current(); d += 30) {
      G.sim.step(DAY * 30);
      for (const f of G.content.list('feature')) {
        if (!RS.hasFeature(f.id)) continue;
        seen[f.id] = seen[f.id] || G.state.clock.days;
        for (const q of f.requires) if (!RS.hasFeature(q)) t.fail(f.id + ' before ' + q);
      }
    }
    t.eq(s.pool.length, 0, 'everything invented');
    for (const f of G.content.list('feature')) t.ok(RS.hasFeature(f.id), f.id + ' in the end');
    const gap = last / n;
    t.ok(gap >= 24 && gap <= 45, 'normal funding with the features: one invention every ' + gap.toFixed(1) + ' days');
    for (const f of order) for (const q of G.content.get('feature', f).requires) t.ok(order.indexOf(q) < order.indexOf(f) || seen[q] <= seen[f], f + ' researched after ' + q);
    t.ok(order.indexOf('loop') < 0 || order.indexOf('steep') < order.indexOf('loop'), 'steep slopes before loops: ' + order.join(' '));
    t.ok(!order.some((f) => !G.track.gates(f)), 'a feature that gates nothing never takes research time: ' + order.join(' '));
    const news = G.news.items().filter((x) => x.key === 'research.news.feature');
    t.ok(news.length >= 3 && G.news.text(news[0]).length > 10, 'a feature has its own news: ' + news.length);
  }

  // ---- inventing a ride type grants its features; scenario start sets, locks, a save keeps all of it
  {
    const G = t.fresh(), RS = G.research;
    G.newGame({ seed: 2, mapSize: 16, generator: G.mapgen.flat, sandbox: false, scenario: { research: { features: ['banked'], locked: ['feature:booster'] } } });
    t.ok(RS.hasFeature('banked') && !RS.hasFeature('steep'), 'the start set');
    t.ok(!RS.hasFeature('booster') && G.state.research.pool.indexOf('feature:booster') < 0, 'a locked feature is never researched');
    t.ok(RS.unlock('ride', 'loopCoaster', true));
    t.ok(RS.hasFeature('loop') && RS.hasFeature('steep') && RS.hasFeature('cork'), 'the looping coaster brings loops and steep slopes');
    t.ok(!RS.hasFeature('helix'), 'but not helices');
    G.sim.step(DAY);
    t.ok(G.state.research.pool.indexOf('feature:loop') < 0 && G.state.research.known['feature:steep'], 'granted features leave the list');
    const text = G.save.serialize();
    G.sim.step(DAY * 40);
    const after = JSON.stringify(G.state.research);
    t.ok(G.save.load(text).ok);
    t.ok(RS.hasFeature('loop') && !RS.hasFeature('helix') && !RS.hasFeature('booster'), 'kept by a save');
    G.sim.step(DAY * 40);
    t.eq(JSON.stringify(G.state.research), after, 'and research continues identically');
    t.ok(RS.setAllUnlocked({ on: true }).err, 'not a sandbox');
    G.newGame({ seed: 2, mapSize: 16, generator: G.mapgen.flat, scenario: { research: { features: [], allUnlocked: true } } });
    t.ok(RS.hasFeature('helix'), 'everything unlocked has every feature');
  }

  // ---- the reveal rule: nothing below 20 %, the field below 75 %, then the name
  {
    const G = t.fresh(), RS = G.research;
    t.eq(RS.reveal({ progress: 0.1 }), 'none'); t.eq(RS.reveal({ progress: 0.2 }), 'category');
    t.eq(RS.reveal({ progress: 0.74 }), 'category'); t.eq(RS.reveal({ progress: 0.75 }), 'name');
    G.newGame({ seed: 4, mapSize: 16, generator: G.mapgen.flat });
    t.eq(RS.reveal(), 'none', 'nothing under way');
    G.sim.step(DAY);
    const seen = [];
    for (let d = 0; d < 80 && G.state.research.done === 0; d++) { const rv = RS.reveal(); if (seen[seen.length - 1] !== rv) seen.push(rv); G.sim.step(DAY); }
    t.deepEq(seen, ['none', 'category', 'name'], 'the first project is revealed in three steps');
  }

  // ---- researchFocus: the scenario's field comes first most of the time
  {
    const firsts = (focus) => {
      const G = t.fresh();
      G.newGame({ seed: 6, mapSize: 16, generator: G.mapgen.flat, sandbox: false, scenario: { research: focus ? { researchFocus: focus, funding: 3 } : { funding: 3 } } });
      const got = [];
      G.events.on('researchDone', (e) => { if (e) got.push(e.category); });
      for (let d = 0; d < 360 && got.length < 10; d++) G.sim.step(DAY);
      t.eq(G.research.focus(), focus || null);
      return got.filter((c) => c === 'shop').length;
    };
    const plain = firsts(null), focused = firsts('shop');
    t.ok(focused >= plain + 2, 'shops among the first ten inventions: ' + plain + ' without a focus, ' + focused + ' with one');
    const G = t.fresh();
    G.newGame({ seed: 6, mapSize: 16, generator: G.mapgen.flat, scenario: { research: { researchFocus: 'nonsense' } } });
    t.eq(G.research.focus(), null, 'an unknown field is no focus');
  }

  // ---- a save of stage 1 with loop and corkscrew pieces: every built piece stays, all features there
  {
    const G = t.fresh(), RS = G.research;
    const text = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'save-4457bd1-loops.txt'), 'utf8');
    G.newGame({ seed: 1, mapSize: 16 });
    const r = G.save.load(text);
    t.ok(r.ok, 'the stage 1 save with looping coasters loads: ' + r.err);
    t.eq(G.errors.count, 0, 'no error while loading');
    t.eq(G.state.mv.research, 2, 'research migrated to version 2');
    for (const f of G.content.list('feature')) t.ok(RS.hasFeature(f.id) && G.state.research.known['feature:' + f.id], 'the old game has ' + f.id);
    t.ok(!G.state.research.pool.some((k) => k.startsWith('feature:')), 'no feature to research');
    const T = G.track, coasters = G.rides.list().filter((x) => x.type === 'loopCoaster');
    t.eq(coasters.length, 2);
    const used = new Set();
    for (const c of coasters) {
      for (const e of c.tk.ps) {
        const def = T.piece(e.p);
        used.add(e.p);
        t.ok(def, 'piece ' + e.p + ' exists');
        t.eq(T.allowed(G.rides.type(c.type), def, e.f | 0), null, 'piece ' + e.p + ' is still allowed');
        for (const f of def.feat || []) t.ok(RS.hasFeature(f), 'piece ' + e.p + ' needs ' + f + ', which the old game has');
      }
    }
    t.ok(used.has('loop') && used.has('cork'), 'the fixture has a loop and a corkscrew');
    // the construction window offers them again: every piece of the type, whatever feature it needs
    const type = G.rides.type('loopCoaster');
    for (const id of ['loop', 'cork', 'hlu', 'scl']) {
      const def = T.piece(id);
      t.eq(T.allowed(type, def, 0), null, id + ' offered');
      for (const f of def.feat || []) t.ok(RS.hasFeature(f));
    }
    G.sim.step(DAY * 5);
    t.eq(G.errors.count, 0, 'plays on');
  }
}
