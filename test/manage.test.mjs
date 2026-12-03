// The management scenarios (src/68-scenarios.manage.js): each one starts in a
// park generated for a layout seed. Here: the catalogue, the seed (start,
// restart, save), and for every scenario and several seeds the park itself.
//   MANAGE_SEEDS=n   layout seeds per scenario, each with a year of play (100 for the full run);
//                    the default run takes one seed and plays three months
//   MANAGE_YEAR=0    skip the play (the slow part)
//   MANAGE_ONLY=id   one scenario
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './harness.mjs';
import { structure } from './parkgen.test.mjs';

export default async function (G, t) {
  const S = G.scenarios, PG = G.parkgen, R = G.rides, O = G.objectives, C = G.C;
  const MONTH = C.TICKS_PER_DAY * C.DAYS_PER_MONTH;
  const FULL = !!process.env.MANAGE_SEEDS, SEEDS = +(process.env.MANAGE_SEEDS || 1), YEAR = process.env.MANAGE_YEAR !== '0';
  const list = S.list('manage').filter((d) => !process.env.MANAGE_ONLY || d.id === process.env.MANAGE_ONLY);
  const clean = () => { G.errors.count = 0; G.errors.list.length = 0; };

  // ---------------------------------------------------------------- catalogue
  t.ok(S.list('manage').length >= 1, 'management scenarios: ' + S.list('manage').length);
  t.ok(S.list().every((d) => !d.park) && S.list('manage').every((d) => d.park), 'a group of their own');
  S.profile.reset();
  for (const d of S.list('manage')) {
    t.ok(S.profile.isUnlocked(d.id), d.id + ' is open from the start');
    t.deepEq(PG.normalise(d.park).errors, [], d.id + ': the spec is sound');
    for (const lang of ['en', 'zh']) {
      G.i18n.setLang(lang, { noPersist: true });
      t.ok(G.i18n.has(d.nameKey) && G.t(d.briefKey).length > 30, lang + ' name and briefing of ' + d.id);
      const sum = G.tv(O.summary(d.objective));
      t.ok(sum.length > 10 && sum.indexOf('{') < 0 && sum.indexOf('obj.') < 0, lang + ' objective of ' + d.id + ': ' + sum);
    }
    G.i18n.setLang('en', { noPersist: true });
  }

  // ------------------------------------------- the facts of a park, the rules
  // (B's seven and the six with a named flaw from the other game, G-SCEN item 3)
  t.eq(S.list('manage').length, 13, 'thirteen management scenarios');
  for (const id of ['gullwing', 'willowmere', 'driftwood', 'thistledown', 'highcrest', 'goldspire']) {
    const d = S.get(id);
    t.eq(d.objective.type, 'goals', id + ': a goals objective');
    t.ok(Object.keys(d.objective.goals).length >= 2, id + ': several figures at once');
    // (highcrest's trouble is age and wear, which the condition and age facts tell)
    if (id !== 'highcrest') t.ok(S.parkFacts(d).some((r) => r[0] === 'scn.pf.flaws'), id + ': the facts name its problems');
  }
  t.deepEq([1, 2, 3].map((n) => S.list('manage').filter((d) => d.tier === n).length > 0), [true, true, true], 'spread over the three tiers');
  t.ok(new Set(S.list('manage').map((d) => d.objective.type)).size >= 6, 'each a business problem of its own');
  for (const lang of ['en', 'zh']) {
    G.i18n.setLang(lang, { noPersist: true });
    for (const d of S.list('manage')) {
      const rows = S.parkFacts(d);
      t.ok(rows.length >= 8, d.id + ': facts');
      for (const r of rows) {
        const text = G.t(r[0]) + ': ' + r[1];
        t.ok(r[1].length > 0 && text.indexOf('{') < 0 && text.indexOf('scn.') < 0 && text.indexOf('ride.') < 0 && text.indexOf('staff.') < 0 && text.indexOf('undefined') < 0, lang + ' ' + d.id + ': ' + text);
        if (lang === 'zh' && /[A-Za-z]{3,}/.test(text)) t.fail('English left in ' + d.id + ': ' + text);
      }
      for (const l of S.ruleLines(d.rules || {})) t.ok(G.tv(l).indexOf('{') < 0 && G.tv(l).indexOf('scn.') < 0, lang + ' rule of ' + d.id + ': ' + G.tv(l));
    }
  }
  G.i18n.setLang('en', { noPersist: true });
  {
    const tl = S.get('timberline'), facts = S.parkFacts(tl).map((r) => G.t(r[0]) + ': ' + r[1]);
    t.ok(facts.indexOf('Rides: 20') >= 0 && facts.indexOf('Roller coasters: 4, all of them: Timber Coaster') >= 0, 'the example reads as it was asked for: ' + facts.join(' | '));
    t.deepEq(PG.normalise(tl.park).spec.cats.coaster, { min: 4, max: 4, types: ['timberCoaster'], open: false });
    // rule: only timber coasters may be built there
    S.start('timberline', { seed: 5, quiet: true });
    const land = PG.last.land, at = { x: land.x0 + 3, y: land.y0 + 3 };
    const steel = G.track.placeDesign({ design: 'silverArrow', x: at.x, y: at.y, dir: 0 }, { test: true, unlocked: true });
    t.eq(steel.err, 'scn.err.coasterTypes', 'no steel coaster in the timber park');
    t.eq(G.track.start({ type: 'loopCoaster', x: at.x, y: at.y, dir: 0 }, { test: true, unlocked: true }).err, 'scn.err.coasterTypes');
    t.ne(G.track.placeDesign({ design: 'hayWagon', x: at.x, y: at.y, dir: 0 }, { test: true, unlocked: true }).err, 'scn.err.coasterTypes', 'a timber coaster may be built');
    t.ne(G.track.placeDesign({ design: 'millRace', x: at.x, y: at.y, dir: 0 }, { test: true, unlocked: true }).err, 'scn.err.coasterTypes', 'the rule is about coasters only');
    t.ne(G.track.placeDesign({ design: 'silverArrow', x: at.x, y: at.y, dir: 0 }, { test: true, free: true }).err, 'scn.err.coasterTypes', 'the setup is not bound');
    // rule: no land may be bought, and none is offered
    S.start('colossus', { seed: 5, quiet: true });
    const M = G.map;
    let sale = 0;
    for (let y = 0; y < G.paths.entrances()[0].y; y++) for (let x = 0; x < M.W; x++) if (M.own[y * M.W + x] === C.OWN_FOR_SALE) sale++;
    t.eq(sale, 0, 'no land for sale round the park');
    M.setOwnership(2, 2, C.OWN_FOR_SALE);
    t.eq(G.terrain.buyLand({ x: 2, y: 2, size: 1 }, { test: true }).err, 'scn.err.noLand', 'and what is for sale cannot be bought');
    // elsewhere land is for sale round the park, with room inside it
    S.start('marigold', { seed: 5, quiet: true });
    sale = 0;
    for (let i = 0; i < M.W * M.H; i++) if (M.own[i] === C.OWN_FOR_SALE) sale++;
    t.ok(sale > 200, 'land for sale: ' + sale);
    const gl = PG.last.land;
    t.ok(G.terrain.buyLand({ x: gl.x0 - 2, y: gl.y0 + 4, size: 1 }, { test: true }).ok, 'and it can be bought');
  }

  // --------------------------------------------------- the seed of the layout
  {
    const id = list[0].id;
    clean();
    let r = S.start(id, { seed: 48213, quiet: true });
    t.ok(r.ok && r.seed === 48213, 'started with the seed asked for');
    t.eq(G.state.scenarios.seed, 48213, 'the seed is in the game state');
    t.eq(S.layoutSeed(), 48213);
    t.eq(S.current().id, id);
    t.eq(O.status(), 'ongoing', 'the objective runs from the first day');
    t.eq(G.clock.monthsElapsed(), 0);
    const h1 = PG.hash(), day1 = G.save.serialize();
    // the same layout again, and another one
    t.ok(S.restart().ok);
    t.eq(PG.hash(), h1, 'restart: the same layout');
    t.eq(G.save.serialize().length, day1.length, 'and the same game');
    t.ok(S.restart({ seed: 48214 }).ok);
    t.eq(S.layoutSeed(), 48214);
    t.ne(PG.hash(), h1, 'restart with a new seed: another layout');
    t.ok(S.start(id, { seed: 48213, quiet: true }).ok);
    t.eq(PG.hash(), h1, 'same seed, same park');
    // a start without a seed is the entry's own layout, every time
    S.start(id, { quiet: true });
    const own = PG.hash(), ownSeed = S.layoutSeed();
    S.start(id, { quiet: true });
    t.ok(PG.hash() === own && S.layoutSeed() === ownSeed && ownSeed >= 1 && ownSeed <= 99999, 'the default seed');
    // the profile remembers the layout last played
    S.start(id, { seed: 512 });
    t.eq(S.profile.lastSeed(id), 512);
    S.profile.reset();
    // a save made on the first day loads to the same state and plays on the same way
    S.start(id, { seed: 48213, quiet: true });
    const text = G.save.serialize();
    G.sim.step(3 * MONTH);
    const after3 = JSON.stringify(G.state);
    t.ok(G.save.load(text).ok, 'the save of day one loads');
    t.eq(S.layoutSeed(), 48213, 'with its seed');
    t.eq(G.save.serialize(), text, 'to the same state');
    G.sim.step(3 * MONTH);
    t.eq(JSON.stringify(G.state), after3, 'and plays on as the game it was saved from');
    // ... and one made after six months
    G.sim.step(3 * MONTH);
    const text6 = G.save.serialize(), G2 = t.fresh();
    t.ok(G2.save.load(text6).ok, 'a save after six months loads in a fresh game');
    t.eq(G2.save.serialize(), text6, 'to the same state');
    t.eq(G2.scenarios.layoutSeed(), 48213);
    G.sim.step(MONTH); G2.sim.step(MONTH);
    t.eq(JSON.stringify(G2.state), JSON.stringify(G.state), 'and the two play on alike');
    t.eq(G.errors.count, 0, 'no errors: ' + G.errors.list.join(' | '));
    // old saves know no layout seed
    for (const f of fs.readdirSync(path.join(ROOT, 'test', 'fixtures')).filter((n) => n.endsWith('.txt'))) {
      t.ok(G.save.load(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', f), 'utf8')).ok, f + ' still loads');
      t.eq(S.layoutSeed(), 0, f + ': no layout seed');
      G.sim.step(200);
    }
    t.eq(G.errors.count, 0, 'old saves run: ' + G.errors.list.join(' | '));
  }

  // ------------------------------------------- every scenario, several seeds
  const finite = (v, where) => {
    if (typeof v === 'number') { if (!isFinite(v)) t.fail('not a number at ' + where); return; }
    if (v && typeof v === 'object') for (const k in v) finite(v[k], where + '.' + k);
  };
  for (const d of list) {
    const times = [], tries = [], hashes = new Set(), waiting = [];
    const spec = PG.normalise(d.park).spec;
    for (let i = 0; i < SEEDS; i++) {
      const seed = 1 + i * 37, what = d.id + ' layout ' + seed;
      clean();
      const r = S.start(d.id, { seed, quiet: true });
      t.ok(r.ok, what + ': ' + (r.gen && r.gen.err) + ' ' + JSON.stringify(r.gen && r.gen.fails));
      times.push(r.gen.ms); tries.push(r.gen.tries);
      hashes.add(PG.hash());
      t.eq(G.errors.count, 0, what + ' without errors: ' + G.errors.list.join(' | '));
      t.deepEq(PG.verify(spec), [], what + ' meets its spec');
      // (a park with the long_queues flaw has lines of one tile in front of its popular rides)
      structure(G, t, what, { minQueue: (d.park.flaws || []).includes('long_queues') ? 1 : 3 });
      t.eq(G.finance.cash(), d.cash, what + ': cash');
      t.eq(G.economy.loan(), d.loan || 0, what + ': loan');
      t.deepEq(G.scenarios.rules(), d.rules || {}, what + ': rules');
      t.eq(O.status(), 'ongoing');
      // A year of play (the first seed in the default run, every seed when MANAGE_SEEDS is set).
      // For the first three months the park is looked after as a manager would (what is broken is
      // mended, a mechanic for every seven rides): every ride must find riders then.
      if (!YEAR) continue;
      for (const ride of R.list()) if (ride.broken) R.fix(ride);
      while (G.staff.count('mechanic') < Math.ceil(d.park.rides / 7)) G.staff.hire({ type: 'mechanic' }, { free: true });
      // (a park priced far too dear is repriced as the manager does, at 80 % of the fair price: at
      // its own prices Driftwood keeps 40 to 100 guests in three months, and on 7 layouts of 100
      // a coaster or two rides found no rider; repriced, none, and the idle rides of Borrowed Crown
      // (15 layouts of 100, one ride each) are gone too)
      if (d.park.prices === 'dear') {
        for (const ride of R.list()) if (R.isAttraction(ride) && G.park.canChargeRides()) R.setPrice({ id: ride.id, price: Math.min(R.MAX_PRICE, Math.round(R.fairPrice(ride) * 0.8 / 10) * 10) });
        if (G.park.canChargeEntry()) G.park.setEntryFee({ fee: Math.max(100, Math.round(G.park.entranceValue() * 0.8 / 50) * 50) });
      }
      G.sim.step(3 * MONTH);
      // (in a park of ten rides or more one may still wait for its first rider, as in the replays
      // of section 4: a drop tower few dare, old cars nobody walks far for; never two, and a
      // coaster only in a park of thirty rides or more, where the far corner is eighty tiles from
      // the gate. The run prints on how many layouts that was so.)
      // (a ride that stood broken for a quarter of its time is the spec's doing: Timberline's coasters
      // are unreliable by its briefing, and one of them out of order for months finds no rider)
      const idle = R.list().filter((ride) => R.isAttraction(ride) && !(R.stats(ride).customers > 0) && !(R.stats(ride).downtime >= 0.25)).map((ride) => ride.type);
      t.ok(idle.length <= (d.park.rides >= 10 ? 1 : 0), what + ': every ride has had riders after three months, idle: ' + idle);
      if (d.park.rides < 30) t.ok(!idle.some((type) => R.type(type).category === 'coaster'), what + ': every coaster has had riders: ' + idle);
      if (idle.length) waiting.push(seed + ' ' + idle[0]);
      if (FULL) G.sim.step(9 * MONTH);
      t.eq(G.errors.count, 0, what + ': ' + (FULL ? 'a year' : 'three months') + ' without errors: ' + G.errors.list.join(' | '));
      finite(G.state.finance, 'finance'); finite(G.state.park, 'park'); finite(G.state.parkmgmt, 'parkmgmt'); finite(G.state.economy, 'economy');
      finite(G.state.objectives, 'objectives'); finite(G.state.rides, 'rides'); finite(G.state.guests.list, 'guests');
    }
    if (SEEDS > 1) t.eq(hashes.size, SEEDS, d.id + ': every seed its own park');
    console.log('      ' + d.id + ': ' + SEEDS + ' layouts, ' + Math.round(times.reduce((a, b) => a + b, 0) / times.length) + ' ms each (worst ' + Math.max(...times) + ' ms), most tries ' + Math.max(...tries) + (waiting.length ? ', a ride without riders on ' + waiting.length + ' (' + waiting.slice(0, 6).join(', ') + ')' : ''));
  }
}
