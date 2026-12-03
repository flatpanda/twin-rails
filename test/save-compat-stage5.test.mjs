// A save written by the release of stage 5 (commit 4b91747, save format 2)
// still loads after stage 6: rides without `up` or `halts`, guests without
// a wish (`wi`, `wt`) or rests (`rs`), a park without a measured visit
// length (`parkmgmt.stay`), staff totals without the vandalism counters.
// The fixture is made by test/fixtures/make-save.mjs from the sources of
// that commit (the same park as the fixture of the first release).
//
// Whoever adds a field to a module's state: give it a default where it is
// read or in the module's `load` hook, or this test fails where the field
// is first used.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './harness.mjs';

export default async function (G, t) {
  const text = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'save-4b91747.txt'), 'utf8');
  const MONTH = G.C.TICKS_PER_DAY * G.C.DAYS_PER_MONTH;
  const errors = () => G.errors.count + (G.errors.count ? ': ' + G.errors.list.slice(0, 4).join(' | ') : '');
  const raw = JSON.parse(G.lz.unpackJson(text.slice(3)));
  t.eq(raw.version, 2); t.eq(raw.app, '0.2.0');

  G.newGame({ seed: 1, mapSize: 16 });
  const r = G.save.load(text);
  t.ok(r.ok, 'the save of stage 5 loads: ' + r.err);
  t.eq(G.errors.count, 0, 'no error while loading: ' + errors());
  t.eq(G.state.park.guests, 245); t.eq(G.rides.list().length, 11); t.eq(G.staff.list().length, 7);
  t.eq(G.finance.cash(), 1120856);
  const R = G.rides, rides = R.list(), flat = rides.find((x) => x.kind === 'flat'), coaster = rides.find((x) => x.kind === 'tracked');
  t.ok(rides.every((x) => x.up === undefined && x.halts === undefined), 'rides of before the upgrades and the halts');
  t.eq(R.platforms(coaster).length, 1, 'a ride without halts is its own only platform');
  t.ok(!R.hasUpgrade(flat, 'drive'), 'no upgrade on an old ride');

  // ---- the features of stage 6 work on the old park
  const cash = G.finance.cash(), up = R.upgrade({ id: flat.id, upgrade: 'drive' });
  t.ok(up.ok && G.finance.cash() === cash - up.cost && R.hasUpgrade(flat, 'drive'), 'an old ride takes an upgrade: ' + up.err);
  t.ok(typeof G.park.visitLength() === 'number' && G.park.visitLength() > 0, 'a visit has a length before one was measured');
  t.ok(G.scenery.parkScore() >= 0 && G.scenery.parkScore() <= 1, 'the park scenery score');
  t.ok(typeof G.objectives.guestsAvg() === 'number', 'the thirty-day average of guests');
  const sm = G.staff.workload('handyman');
  t.ok(sm && typeof sm.need === 'number', 'the hiring page has its workload figure');

  // ---- and it plays on: three months, guests leave for a reason and wish for treats
  G.sim.step(MONTH * 3);
  t.eq(G.errors.count, 0, 'three months of play without an error: ' + errors());
  const tot = G.guests.totals();
  t.ok(tot.why && (tot.why.tiredHome || 0) + (tot.why.seenAll || 0) > 0, 'guests go home for a reason: ' + JSON.stringify(tot.why));
  t.ok(G.guests.list().every((g) => typeof g.rs === 'number' && typeof g.wi === 'string'), 'every guest has the fields of stage 6');
  t.ok(G.state.park.guests > 50 && R.stats(coaster).customers > 0, 'a living park: ' + G.state.park.guests + ' guests');
  const o = G.economy.outlook();
  t.ok(o && typeof o.income === 'number' && typeof o.costs === 'number', 'the outlook reads the old ledger');

  // ---- saved again and loaded in a fresh game it continues identically
  const again = G.save.serialize();
  const G2 = t.fresh();
  t.ok(G2.save.load(again).ok);
  t.eq(G2.debug.hash(), G.debug.hash(), 'same state in a fresh game');
  G.sim.step(900); G2.sim.step(900);
  t.eq(G2.debug.hash(), G.debug.hash(), 'and the two stay in step');
  t.eq(G2.errors.count, 0, errors());
}
