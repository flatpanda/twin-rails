#!/usr/bin/env node
// Every scenario played to its deadline by the scripted player of the balance test, without the
// test's bands: the table to read before and after a change to objectives or balance numbers.
//   node tools/replay.mjs [id ...] [--neglect] [--months]
// One line per scenario: sensible play (won or lost, the verdict, the margin the test's EXPECT
// bands go by); with --neglect the park left to itself as well; with --months the month by month
// guests, rating and cash of the sensible play.
import { loadSim } from '../test/harness.mjs';
import { play, verdict } from '../test/balance-scenarios.player.mjs';

const args = process.argv.slice(2), ids = args.filter((a) => !a.startsWith('--'));
const G0 = loadSim({ quiet: true }).G;
for (const d of G0.scenarios.list()) {
  if (ids.length && !ids.includes(d.id)) continue;
  const t0 = Date.now(), H = loadSim({ quiet: true }).G, run = play(H, d.id, 'sensible'), v = verdict(H, run);
  const last = run.months[run.months.length - 1];
  let line = d.id.padEnd(12) + ' t' + d.tier + '  ' + run.status.padEnd(5) + ' ' + v.text +
    (v.over ? '  x' + v.over.toFixed(2) : '') + (v.points !== undefined ? '  rating ' + (v.points >= 0 ? '+' : '') + v.points : '') + (v.by ? '  by ' + v.by.toFixed(2) : '') +
    '  | end: ' + last.guests + ' guests, rating ' + last.rating + ', $' + last.cash + ', ' + last.rides + ' rides' +
    (run.log.length ? '  | refused: ' + run.log.length + ' (' + run.log[0] + ')' : '') + (run.errors.length ? '  | ERRORS ' + run.errors[0] : '');
  if (args.includes('--neglect')) {
    for (const style of ['unkept'].concat(d.build ? ['idle'] : [])) {
      const N = loadSim({ quiet: true }).G, bad = play(N, d.id, style);
      line += '  | ' + style + ': ' + bad.status + ' (' + verdict(N, bad).text + ')';
    }
  }
  console.log(line + '  [' + ((Date.now() - t0) / 1000).toFixed(1) + ' s]');
  if (args.includes('--months')) for (const m of run.months) console.log('    m' + m.m + ' guests ' + m.guests + ' rating ' + m.rating + ' cash ' + m.cash + ' loan ' + m.loan + ' rides ' + m.rides + ' ' + m.status);
}
