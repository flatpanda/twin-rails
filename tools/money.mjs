#!/usr/bin/env node
// Late-game money probe (headless, Node): what a large park earns and where
// the money goes, month by month, on the sim of the working tree.
//
//   node tools/money.mjs                    the big park for 24 months, plain
//   node tools/money.mjs --months 36 --seed 5
//   node tools/money.mjs --variants         also: park advertising all the time, every campaign
//                                           all the time, the loan at its limit, research at full funding
//   node tools/money.mjs --rows             print the monthly ledger rows as well
//   node tools/money.mjs --dominance [file] the dominance check of PLAN 5.1 over the plays of
//                                           tools/balance-stats.mjs (default .tmp/balance-plays.json):
//                                           which ride or shop type earned most in each winning play
//                                           (the manager's and sensible play's), and how often: the
//                                           single ride or stall (held: no type on top in more than
//                                           half of them) and all of a type together (reported)
//
// The park: a 96 x 96 plain, the main street with all fourteen flat rides
// and twenty stalls, four side streets with the built-in track designs that
// fit, 19 staff, a $15 gate with ride tickets on top (the layout of the
// completeness critic's 54-ride park). Everything is built free and
// unlocked; the run starts with $10,000.
//
// It answers the balance questions of critic gap 9: how fast cash piles up,
// what each cost line takes of the income, whether marketing pays at this
// size, what a loan and research cost against the monthly surplus. The
// numbers of the day this was written are in docs/api-economy.md
// ("Late-game money").
import { loadSim } from '../test/harness.mjs';

const argv = process.argv.slice(2);
const num = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 ? Number(argv[i + 1]) : dflt; };
const MONTHS = num('--months', 24), SEED = num('--seed', 3);
const usd = (c) => Math.round(c / 100);
const pad = (v, n) => String(v).padStart(n);

function build(G) {
  G.scenarios.startSandbox({ style: 'plains', size: 96, seed: SEED, noMoney: false, allUnlocked: true });
  const M = G.map, e = G.paths.entrances()[0], B = G.scenarios.Builder, FREE = { free: true, unlocked: true };
  M.setOwnershipRect(2, 2, M.W - 3, e.y - 1, 1);
  G.terrain.clear({ x0: 2, y0: 2, x1: M.W - 3, y1: e.y - 1 }, FREE);
  const b = new B(e, FREE), U = Math.min(40, e.x - 4, M.W - 5 - e.x), V = Math.min(64, e.y - 4);
  b.flat(-U, 1, U, V);
  b.street(0, 1, 0, 42);
  b.street(-34, 1, 34, 1);
  b.street(-34, 29, 34, 29, 'paving');
  [['carousel', 4], ['cups', 9], ['bumper', 14], ['maze', 19], ['haunted', 25], ['swing', 31], ['spinner', 36]].forEach((a) => b.ride(a[0], -1, a[1], { gap: 3 }));
  [['slide', 4], ['ferris', 8], ['lookout', 12], ['ship', 16], ['simulator', 20], ['drop', 24], ['pendulum', 31]].forEach((a) => b.ride(a[0], 1, a[1], { gap: 3 }));
  [['burgerBar', -1, 5], ['sodaStand', -1, 10], ['iceCreamStall', -1, 15], ['infoKiosk', -1, 20], ['restroom', -1, 21], ['fryShack', -1, 26],
    ['lemonadeStand', -1, 32], ['balloonStall', -1, 37], ['popcornCart', 1, 32], ['coffeeStall', 1, 6], ['firstAid', 1, 10], ['candyFlossStall', 1, 14],
    ['noodleBar', 1, 18], ['souvenirShop', 1, 22], ['cashMachine', 1, 26], ['bubbleTeaStall', 1, 7], ['restroom', 1, 11], ['restroom', 1, 38], ['burgerBar', 1, 39], ['sodaStand', -1, 40]]
    .forEach((a) => b.shop(a[0], a[1], a[2]));
  b.furnish(0, 2, 0, 42, 2);
  const designs = G.track.designs ? G.track.designs().map((d) => d.id) : ['pebbleRun', 'oldTimber', 'firstLoop', 'millRace', 'parkLine', 'silverArrow', 'hayWagon', 'copperGulch', 'ringMaster', 'skyShuttle', 'hairpinCircuit', 'countryLane'];
  let k = 0;
  [-20, 20, -34, 34].forEach((u) => {
    const sb = new B({ x: e.x + u, y: e.y }, FREE);
    sb.street(0, 1, 0, 56);
    [10, 38].forEach((v) => {
      for (let side = 0; side < 2 && k < designs.length; side++) {
        const r = sb.design(designs[k], v, side ? { side: 1 } : {});
        if (r && r.entrance && r.exit) k++;
        else if (r) G.rides.demolish({ id: r.id }, FREE);
      }
    });
    sb.furnish(0, 2, 0, 56, 3);
    sb.shop('burgerBar', 1, 30); sb.shop('sodaStand', -1, 30); sb.shop('restroom', 1, 31);
  });
  for (let v = 3; v < 42; v += 3) { b.scenery('bed.tulip', -2, v + 1); b.scenery('tree.maple', 2, v + 1); }
  b.scenery('fountain.jet', -2, 2); b.scenery('statue.bronze', 2, 2);
  const hires = { handyman: 10, mechanic: 5, security: 2, entertainer: 2 };
  for (const t of Object.keys(hires)) for (let i = 0; i < hires[t]; i++) G.staff.hire({ type: t }, FREE);
  G.park.setEntryFee({ fee: 1500 });
  G.finance.setCash(1000000);
  return { designs: k };
}

function run(label, tweak) {
  const { G } = loadSim({ quiet: false });
  const info = build(G);
  const each = tweak ? tweak(G) : null;
  const rows = [];
  let guestMonths = 0;
  for (let m = 1; m <= MONTHS; m++) {
    if (each) each(m);
    for (let d = 0; d < 30; d++) { G.debug.ff(75); guestMonths += G.state.park.guests / 30; }
    const ms = G.finance.months(), v = ms[ms.length - 2].v;
    rows.push({ m, cash: G.finance.cash(), guests: G.state.park.guests, rating: Math.round(G.park.rating()), v, net: G.finance.monthTotal(ms[ms.length - 2]) });
  }
  const sum = {};
  for (const r of rows) for (const c in r.v) sum[c] = (sum[c] || 0) + r.v[c];
  const income = (sum.admission || 0) + (sum.rides || 0) + (sum.shops || 0);
  const costs = -((sum.running || 0) + (sum.wages || 0) + (sum.stock || 0) + (sum.marketing || 0) + (sum.research || 0) + (sum.interest || 0));
  const rides = G.rides.list();
  return {
    label, G, rows, sum, income, costs, info, guestMonths,
    attractions: rides.filter((r) => G.rides.isAttraction(r)).length, stalls: rides.filter((r) => !G.rides.isAttraction(r)).length, staff: G.staff.list().length,
    cashEnd: G.finance.cash(), value: G.economy.parkValue(),
  };
}

function report(r, withRows) {
  const s = r.sum, per = (v) => usd(v / MONTHS), share = (v) => (r.income ? (-v / r.income * 100).toFixed(0) + ' %' : '-');
  console.log(`\n== ${r.label}: ${r.attractions} rides (${r.info.designs} tracked), ${r.stalls} stalls, ${r.staff} staff, ${MONTHS} months ==`);
  if (withRows) {
    for (const x of r.rows) {
      const v = x.v;
      console.log('  M' + pad(x.m, 2), 'cash', pad(usd(x.cash), 7), 'guests', pad(x.guests, 4), 'rating', x.rating,
        '| adm', pad(usd(v.admission || 0), 5), 'rides', pad(usd(v.rides || 0), 5), 'shops', pad(usd(v.shops || 0), 5),
        '| run', pad(usd(v.running || 0), 6), 'wages', pad(usd(v.wages || 0), 6), 'stock', pad(usd(v.stock || 0), 5), 'mkt', pad(usd(v.marketing || 0), 6), 'res', pad(usd(v.research || 0), 5), 'int', pad(usd(v.interest || 0), 5),
        '| net', pad(usd(x.net), 6));
    }
  }
  console.log(`  cash $10,000 -> $${usd(r.cashEnd).toLocaleString('en')}  (+$${per(r.cashEnd - 1000000).toLocaleString('en')} a month); park value $${usd(r.value).toLocaleString('en')}`);
  console.log(`  a month: income $${per(r.income)} (gate ${per(s.admission || 0)}, ride tickets ${per(s.rides || 0)}, stalls ${per(s.shops || 0)}); costs $${per(r.costs)}; margin ${(100 - r.costs / r.income * 100).toFixed(0)} %`);
  console.log(`  costs as a share of income: running ${share(s.running || 0)}, wages ${share(s.wages || 0)}, stock ${share(s.stock || 0)}, marketing ${share(s.marketing || 0)}, research ${share(s.research || 0)}, interest ${share(s.interest || 0)}`);
  console.log(`  mean guests ${Math.round(r.guestMonths / MONTHS)}; a guest in the park brings $${(r.income / r.guestMonths / 100).toFixed(2)} a month; a ride or stall costs $${(-(s.running || 0) / MONTHS / (r.attractions + r.stalls) / 100).toFixed(2)} a month to run, a member of staff $${(-(s.wages || 0) / MONTHS / r.staff / 100).toFixed(2)}`);
}

if (argv.includes('--dominance')) {
  const fs = await import('node:fs'), path = await import('node:path');
  const { summarise, TARGET } = await import('./balance-stats.mjs');
  const i = argv.indexOf('--dominance'), file = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : path.resolve(path.dirname(new URL(import.meta.url).pathname), '../.tmp/balance-plays.json');
  const plays = JSON.parse(fs.readFileSync(file, 'utf8')), d = summarise(plays).dominance;
  console.log(`the single ride or stall that took most, by type, over ${d.perUnit.wins} winning plays (target: no type above ${TARGET.dominance * 100} %):`);
  for (const t of d.perUnit.top) console.log(`  ${t.type.padEnd(16)} top in ${String(t.plays).padStart(4)} plays (${(t.share * 100).toFixed(1)} %)`);
  console.log(`all the rides or stalls of a type together, over ${d.wins} winning plays (reported, not held):`);
  for (const t of d.top) console.log(`  ${t.type.padEnd(16)} top in ${String(t.plays).padStart(4)} plays (${(t.share * 100).toFixed(1)} %), ${(t.meanShareOfIncome * 100).toFixed(0)} % of the rides' and stalls' takings when on top`);
  // and by scenario: the type most often on top
  const by = {};
  for (const p of plays) {
    if (p.status !== 'won' || !(p.variant === 'manager' || p.variant === 'sensible') || !p.earn || !Object.keys(p.earn).length) continue;
    const top = Object.keys(p.earn).sort((a, b) => p.earn[b] - p.earn[a])[0], s = (by[p.id] = by[p.id] || {});
    s[top] = (s[top] || 0) + 1;
  }
  for (const id in by) console.log('  ' + id.padEnd(14) + Object.keys(by[id]).sort((a, b) => by[id][b] - by[id][a]).map((t) => t + ' ' + by[id][t]).join(', '));
  process.exit(d.perUnit.top.length && d.perUnit.top[0].share > TARGET.dominance ? 1 : 0);
}

const base = run('plain');
report(base, argv.includes('--rows'));
if (argv.includes('--variants')) {
  const against = (r) => console.log(`  against the plain park: ${r.cashEnd >= base.cashEnd ? '+' : '-'}$${Math.abs(usd(r.cashEnd - base.cashEnd)).toLocaleString('en')} of cash after ${MONTHS} months`);
  let r = run('park advertising all the time', (G) => (m) => { if (!G.marketing.isActive('adPark')) G.marketing.start({ type: 'adPark', weeks: 8 }); });
  report(r); against(r);
  r = run('every campaign all the time', (G) => (m) => {
    const ride = G.rides.list().find((x) => x.kind === 'tracked' && x.status === 'open') || G.rides.list().find((x) => G.rides.isAttraction(x));
    for (const type of G.marketing.ORDER) {
      const t = G.marketing.TYPES[type].target;
      if (!G.marketing.isActive(type)) G.marketing.start({ type, weeks: 8, target: t === 'ride' ? ride.id : t === 'item' ? 'soda' : undefined });
    }
  });
  report(r); against(r);
  r = run('the loan at its limit, never repaid', (G) => { G.economy.setLoan({ amount: G.economy.maxLoan() }); return null; });
  report(r);
  console.log(`  the bank lends $${usd(r.G.economy.maxLoan()).toLocaleString('en')} at ${r.G.economy.rate()} %: $${usd(r.G.economy.weeklyInterest() * 30 / 7)} of interest a month`);
  against(r);
  r = run('research at full funding (a sandbox with nothing unlocked)', (G) => { G.state.research.allUnlocked = false; G.research.setFunding({ level: 3 }); return null; });
  report(r);
  console.log(`  research: $${usd(r.G.research.monthlyCost(3))} a month at full funding, ${r.G.state.research.done} inventions in ${MONTHS} months, ${r.G.research.pending().length} to go`);
}
