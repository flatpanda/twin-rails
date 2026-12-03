#!/usr/bin/env node
// Makes a save fixture from the sim of ANOTHER commit, for the test that old
// saves still load (test/save-compat.shell-finance.test.mjs). The sources of
// that commit are read from a directory, never from the working tree:
//
//   git archive 418a90b src | tar -x -C .tmp/base418
//   node test/fixtures/make-save.mjs .tmp/base418/src test/fixtures/save-418a90b.txt
//
// The park is the pre-built scenario "ribbon" played for about four months
// through public actions only: guests in the park and on rides, staff at
// work, a coaster from the design library, a queue, scenery, landscaping,
// a loan, a campaign, research half way, awards and news. The output is the
// compressed slot format ("Z1:..."), as the game stores it.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const [srcDir, outFile] = process.argv.slice(2);
if (!srcDir || !outFile) { console.error('usage: make-save.mjs <src dir of the old commit> <out file>'); process.exit(2); }
const context = vm.createContext({ console });
for (const f of fs.readdirSync(srcDir).filter((n) => n.endsWith('.js') && !n.endsWith('.ui.js')).sort()) {
  vm.runInContext(fs.readFileSync(path.join(srcDir, f), 'utf8'), context, { filename: 'old/' + f });
}
const G = vm.runInContext('G', context);
const must = (r, what) => { if (!r || r.ok === false) throw new Error(what + ': ' + JSON.stringify(r && r.err)); return r; };
const MONTH = G.C.TICKS_PER_DAY * G.C.DAYS_PER_MONTH;

G.scenarios.start('ribbon', { force: true, quiet: true });
G.sim.step(MONTH);
// a coaster from the library on a side street, with its queue and paths
const gate = G.paths.entrances()[0], FREE = { free: true, unlocked: true };
const b = new G.scenarios.Builder(gate, FREE);
// the main street goes on north of the plaza (the scenario's park ends at row 16)
G.map.setOwnershipRect(gate.x - 16, gate.y - 36, gate.x + 16, gate.y - 17, 1);
G.terrain.clear({ x0: gate.x - 16, y0: gate.y - 36, x1: gate.x + 16, y1: gate.y - 17 }, FREE);
b.flat(-16, 17, 16, 36);
b.street(0, 17, 0, 34);
let coaster = null;
for (const id of ['pebbleRun', 'oldTimber', 'hayWagon']) {
  for (const v of [22, 26, 30]) {
    const r = b.design(id, v, {});
    if (r && r.entrance && r.exit) { coaster = r; break; }
    if (r) G.rides.demolish({ id: r.id }, FREE);
  }
  if (coaster) break;
}
if (!coaster) throw new Error('no coaster placed: ' + b.log.join('; '));
b.furnish(0, 18, 0, 33, 3);
must(G.economy.setLoan({ amount: Math.min(G.economy.maxLoan(), 900000) }), 'loan');
must(G.research.setFunding({ level: 3 }), 'funding');
G.research.setPriority({ category: 'scenery', on: false });
for (const type of ['handyman', 'mechanic', 'security', 'entertainer']) must(G.staff.hire({ type }), 'hire ' + type);
G.park.setName('Fixture Park 存档');
G.sim.step(MONTH * 2);
// campaigns that are still running when the save is made
const flat = G.rides.list().find((r) => r.kind === 'flat');
must(G.marketing.start({ type: 'adPark', weeks: 8 }), 'park advertising');
must(G.marketing.start({ type: 'adRide', weeks: 8, target: flat.id }), 'ride advertising');
G.sim.step(MONTH + 913);           // not on a day boundary: guests in the middle of things

const text = G.save.pack();
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, text);
const s = G.state;
console.log(JSON.stringify({
  out: outFile, chars: text.length, version: s.version, app: G.VERSION, tick: s.clock.tick, date: G.clock.dateString(),
  rides: G.rides.list().length, tracked: G.rides.list().filter((r) => r.kind === 'tracked').length, coaster: coaster ? coaster.id : null,
  guests: s.park.guests, staff: G.staff.list().length, cash: G.finance.cash(), loan: G.economy.loan(),
  campaigns: G.marketing.active().length, researchDone: s.research.done, news: s.news.items.length, keys: Object.keys(s).sort(),
  hash: G.debug.hash(), errors: G.errors.count,
}, null, 1));
