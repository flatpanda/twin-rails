// A save written by the first release (commit 418a90b, save format 1) still
// loads: the park is the one that was saved, every module finds or makes its
// state, and the game runs on from there. The fixture is a compressed slot
// text made by test/fixtures/make-save.mjs from the sources of that commit.
//
// Whoever adds a field to a module's state: give it a default in the
// module's `load` hook (or a migration step, G.registerModule({version,
// migrate})), or this test fails where the field is first read.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './harness.mjs';

export default async function (G, t) {
  const text = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'save-418a90b.txt'), 'utf8');
  const MONTH = G.C.TICKS_PER_DAY * G.C.DAYS_PER_MONTH;
  const errors = () => G.errors.count + (G.errors.count ? ': ' + G.errors.list.slice(0, 4).join(' | ') : '');

  // ---- it is a version 1 document
  const raw = JSON.parse(G.lz.unpackJson(text.slice(3)));
  t.eq(text.slice(0, 3), 'Z1:'); t.eq(raw.format, 'skyrail-park-save');
  t.eq(raw.version, 1); t.eq(raw.state.version, 1); t.eq(raw.app, '0.1.0'); t.eq(raw.state.mv, undefined);
  t.ok(G.SAVE_VERSION >= 2, 'this build writes a later format');

  // ---- it loads
  G.newGame({ seed: 1, mapSize: 16 });
  let loaded = null;
  G.events.on('gameLoaded', (e) => { loaded = e; });
  const r = G.save.load(text);
  t.ok(r.ok, 'the old save loads: ' + r.err);
  t.ok(loaded && loaded.isNew === false);
  t.eq(G.errors.count, 0, 'no error while loading: ' + errors());
  t.eq(G.state.version, G.SAVE_VERSION, 'stamped with the current format');
  t.deepEq(G.state.mv, G.moduleVersions(), 'and with the module versions');

  // ---- the park that was saved
  const c = G.state.clock;
  t.deepEq([c.tick, c.day, c.month, c.year], [9913, 13, 6, 1], 'July 13, Year 1');
  t.eq(G.state.scenarioId, 'ribbon'); t.eq(G.state.sandbox, false);
  t.eq(G.park.name(), 'Fixture Park 存档', 'a name the player typed stays as typed');
  t.eq(G.finance.cash(), 1205100); t.eq(G.economy.loan(), 900000); t.eq(G.economy.rate(), 7);
  t.eq(G.state.park.guests, 312); t.eq(G.guests.list().filter((g) => g.in).length, 312);
  const rides = G.rides.list();
  t.eq(rides.length, 11);
  const coaster = rides.find((x) => x.kind === 'tracked');
  t.ok(coaster && coaster.status === 'open' && coaster.tk.ps.length > 10, 'the coaster with its track');
  t.eq(G.staff.list().length, 7);
  t.deepEq(G.marketing.active().map((x) => x.type).sort(), ['adPark', 'adRide']);
  t.eq(G.research.funding(), 3); t.eq(G.state.research.done, 5); t.ok(!G.research.priority('scenery'));
  t.ok(G.research.current() && G.research.eta() > 0, 'a project under way');
  t.eq(G.objectives.status(), 'ongoing');
  t.eq(G.map.W, 72); t.ok(G.paths.entrances().length === 1);
  t.eq(G.finance.months().length, 5, 'the ledger of five months');
  t.ok(G.news.items().length >= 10 && G.news.text(G.news.items()[0]).length > 5);
  t.ok(G.weather.KINDS.indexOf(G.weather.get().kind) >= 0);
  // every module has its slice, whether the old save had it or not
  for (const m of G.modules) {
    if (m.init && m.name !== 'save' && G.state[m.name] === undefined && raw.state[m.name] !== undefined) t.fail('lost the state of ' + m.name);
  }
  t.eq(JSON.stringify(JSON.parse(JSON.stringify(G.state))), JSON.stringify(G.state), 'still plain JSON');

  // ---- and plays on: two months without an error, with guests, rides and money moving
  const riders0 = G.rides.stats(coaster).customers, adm0 = G.park.stats().admissions, tick0 = c.tick;
  G.sim.step(MONTH * 2);
  t.eq(G.errors.count, 0, 'two months of play without an error: ' + errors());
  t.eq(G.state.clock.tick, tick0 + MONTH * 2);
  t.ok(G.park.stats().admissions > adm0 + 50, 'guests keep coming: ' + (G.park.stats().admissions - adm0));
  t.ok(G.rides.stats(coaster).customers > riders0, 'the coaster carries riders: ' + (G.rides.stats(coaster).customers - riders0));
  t.ok(G.state.park.guests > 50 && G.park.rating() > 200, 'a living park: ' + G.state.park.guests + ' guests, rating ' + Math.round(G.park.rating()));
  t.ok(G.state.research.done > 5, 'research went on');
  const led = G.finance.months();
  t.eq(led.length, 7);
  const last = led[led.length - 2].v;
  t.ok(last.admission > 0 && last.wages < 0 && last.running < 0 && last.interest < 0 && last.research < 0, 'a full month in the ledger: ' + JSON.stringify(last));

  // ---- saved again it is a current save, and loading that one continues identically
  const again = G.save.serialize(), doc2 = JSON.parse(again);
  t.eq(doc2.version, G.SAVE_VERSION); t.eq(doc2.app, G.VERSION);
  const G2 = t.fresh();
  t.ok(G2.save.load(again).ok);
  t.eq(G2.debug.hash(), G.debug.hash(), 'same state in a fresh game');
  G.sim.step(900); G2.sim.step(900);
  t.eq(G2.debug.hash(), G.debug.hash(), 'and the two stay in step');
  t.eq(G2.errors.count, 0, errors());

  // ---- the other way round is refused with a reason: what this build writes, the old one must not open
  t.ok(doc2.version > raw.version, 'a build of the first release sees a higher version and says "newer"');
}
