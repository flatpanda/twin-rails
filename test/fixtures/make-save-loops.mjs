#!/usr/bin/env node
// Makes the save fixture of a park whose coasters use loop and corkscrew
// pieces, from the sim of ANOTHER commit (the sources are read from a
// directory, never from the working tree), for the research save-compat
// test (test/research.test.mjs): a game saved before track features were
// researchable must keep every built piece and offer them all again.
//
//   git archive 4457bd1 src | tar -x -C .tmp/base4457
//   node test/fixtures/make-save-loops.mjs .tmp/base4457/src test/fixtures/save-4457bd1-loops.txt
//
// The park is the pre-built scenario "ribbon" with two looping coasters
// from the design library on a new street, played for a month. The output
// is the compressed slot format ("Z1:..."), as the game stores it.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const [srcDir, outFile] = process.argv.slice(2);
if (!srcDir || !outFile) { console.error('usage: make-save-loops.mjs <src dir of the old commit> <out file>'); process.exit(2); }
const context = vm.createContext({ console });
for (const f of fs.readdirSync(srcDir).filter((n) => n.endsWith('.js') && !n.endsWith('.ui.js')).sort()) {
  vm.runInContext(fs.readFileSync(path.join(srcDir, f), 'utf8'), context, { filename: 'old/' + f });
}
const G = vm.runInContext('G', context);
const MONTH = G.C.TICKS_PER_DAY * G.C.DAYS_PER_MONTH;

G.scenarios.start('ribbon', { force: true, quiet: true });
const gate = G.paths.entrances()[0], FREE = { free: true, unlocked: true };
const b = new G.scenarios.Builder(gate, FREE);
G.map.setOwnershipRect(gate.x - 20, gate.y - 44, gate.x + 20, gate.y - 17, 1);
G.terrain.clear({ x0: gate.x - 20, y0: gate.y - 44, x1: gate.x + 20, y1: gate.y - 17 }, FREE);
b.flat(-20, 17, 20, 44);
b.street(0, 17, 0, 42);
const placed = [];
for (const id of ['firstLoop', 'ringMaster']) {
  for (const v of [20, 24, 28, 32, 36]) {
    const r = b.design(id, v, { side: placed.length ? 1 : -1 });
    if (r && r.entrance && r.exit) { placed.push(r); break; }
    if (r) G.rides.demolish({ id: r.id }, FREE);
  }
}
if (!placed.length) throw new Error('no looping coaster placed: ' + b.log.join('; '));
b.furnish(0, 18, 0, 41, 3);
G.sim.step(MONTH);

const text = G.save.pack();
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, text);
const pieces = {};
for (const r of placed) for (const e of r.tk.ps) pieces[e.p] = (pieces[e.p] || 0) + 1;
console.log(JSON.stringify({
  out: outFile, chars: text.length, version: G.state.version, app: G.VERSION, date: G.clock.dateString(),
  coasters: placed.map((r) => r.type + ' ' + r.id), pieces, guests: G.state.park.guests, hash: G.debug.hash(), errors: G.errors.count,
}, null, 1));
