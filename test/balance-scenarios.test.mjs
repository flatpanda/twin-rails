// Every catalogue scenario, from its first day to its deadline.
//
// Default run (fast): each scenario starts sound (the gate leads into the
// park, a pre-built park works: rides connected and not broken, stalls
// reachable, staff on the payroll, the briefing says what the objective
// asks) and the scripted player of balance-scenarios.player.mjs gets its
// first three months through without an error or a refused step.
//
// PLAY_ALL=1 node test/run.mjs balance-scenarios   (about a minute)
//   plays every scenario to its deadline at the skill its tier asks for and
//   left to itself: sensible play wins all eighteen inside the margins the
//   objectives were set to (EXPECT), neglect loses all eighteen. The bands
//   cover ten draws of the sim's random stream (tools/balance-stats.mjs,
//   test/balance-stats.test.mjs); this run plays the first and checks it is
//   the game the statistics recorded.
// node tools/replay.mjs [--neglect] [--months] prints what each play reaches without the bands.
// PLAY_ALL=1 PLAY_TABLE=1 ...  also prints the results table of docs/api-scenarios.md.
// A PLAY_ALL run does not stop at the first failed check: it lists them all at the end.
import { loadSim, gathering } from './harness.mjs';
import { play, verdict } from './balance-scenarios.player.mjs';
import { loadStats, recorded } from '../tools/balance-stats.mjs';

const ALL = !!process.env.PLAY_ALL, TABLE = !!process.env.PLAY_TABLE;

// What sensible play reaches (measured when the objectives were set, in brackets), as bands:
//   over:   guests or park value at the deadline, times the target
//   points: park rating at the deadline (for a `guests` objective its thirty-day average), points over the bar
//   by:     month of the win as a share of the months allowed (objectives that are won early)
// Tier 1 has room to spare, tier 3 little. Five price variants of the player all win (see the doc).
// Stage 5 (docs/fusion-ports.md s5-bal-classic): each band covers the won plays of ten draws of the sim and
// the four price variants (test/baselines/balance-stats.json, held by test/balance-stats.test.mjs); the
// bracketed figures after `stage 5` are that range.
export const EXPECT = {
  // (the first scenario is set against a careful beginner's park of six rides, test/beginner.test.mjs,
  // which the old target of 250 at 600 defeated; the scripted player's fifteen rides are far above it)
  meadow: { over: [2.2, 3.1], points: [150, 250] },         // 399 guests at 702 against 150 at 500
  heron: { over: [1.2, 1.9], points: [50, 180] },           // 661 at 800 against 420 at 650 (stage 5: 1.52-1.81, +128-178)
  // (1.38 until the 2A fixes: the wave 2A stalls and circus of research tier 2 reach the park, and the
  // scripted player builds them; without them it is 1.28. docs/fusion-ports.md bal-2a-reach)
  pinewhistle: { over: [1.08, 1.75] },                      // $21,077 against $13,000
  saltwind: { by: [0.3, 0.7] },                             // month 12 of 32
  coppermesa: { by: [0.5, 0.92] },                          // month 22 of 32
  ribbon: { by: [0.5, 0.92] },                              // month 32 of 44
  rustgate: { by: [0.5, 0.92] },                            // month 29 of 44
  // (832 at 767 until wave 2A: the covered stations of R.exposureOf (shelter port, docs/fusion-ports.md)
  // move the rainy island's guests, 639 at 684; with the station share left out it is 846 at 777 again)
  // (13 over until the stage-3 grass port: the long grass of the rainy island costs a few points)
  // (620 at 670 until stage 5: three draws in ten fell short; s5-bal-classic)
  foghorn: { over: [1.0, 1.6], points: [5, 135] },          // stage 5: 1.07-1.55, +18-126 against 570 at 650
  // (the coaster scenario of tier 3 is thin in money, not in time: the scripted player has its fourth
  // coaster in month 8 with $19,000 of the $30,000 the bank lends; `spare` holds it to a third of the
  // credit unused, and the test plays it again with a bank that lends $20,000)
  cauldron: { by: [0.2, 1], spare: 0.3 },                   // month 8 of 32
  frostfall: { by: [0.3, 1] },                              // month 20 of 44
  lanterns: { over: [1.03, 1.4] },                          // $63,321 against $50,000 (draws from 1.037)
  // Tier 4: the premises from the other game (G-SCEN item 2), played at the skill of tier 2, set
  // with room between the two outer tiers.
  // (targets of tier 4 lowered at stage 5, s5-bal-classic: 700, 760 guests, $18,000)
  maple: { over: [1.05, 1.55], points: [30, 150] },         // stage 5: 1.07-1.47, +38-85 against 600 at 650
  kingfisher: { over: [1.03, 1.5], points: [15, 120] },     // stage 5: 1.23-1.42, +61-110 against 660 at 630
  rollingridge: { over: [1.05, 1.6] },                      // stage 5: 1.09-1.51 against $14,500
  // (like cauldron, thin in money: four coasters by month 6 with the credit at the player's limit)
  sundial: { by: [0.1, 0.6] },                              // month 6 of 32
  coralcay: { by: [0.35, 0.85] },                           // month 18 of 32
  ironwood: { by: [0.5, 0.92] },                            // month 30 of 44
  // (650 at 701 before the scripted player built the wave 2B types: the ghost train is there from the start)
  // (719 at 713 until the stage-3 grass port, 1.28 times: the mowers the scripted player hires for
  // the long grass leave its sweepers to the paths, docs/fusion-ports.md bal-3a-grass)
  // (560 at 660 with $15,000 to start until stage 5: half the draws stalled at eight rides; s5-bal-classic)
  emerald: { over: [1.03, 1.75], points: [15, 120] },       // stage 5: 1.09-1.65, +22-86 against 480 at 640, $25,000
};
// The briefing names the number of coasters: it has to be the objective's.
const COUNT = { 3: { en: 'three', zh: '三座' }, 4: { en: 'four', zh: '四座' }, 5: { en: 'five', zh: '五座' } };

export default async function (G, tt) {
  // (a PLAY_ALL run gathers its failed checks and fails at the end with all of them)
  const fails = [], t = ALL ? gathering(tt, fails) : tt;
  const R = G.rides, P = G.paths, S = G.scenarios;
  const list = S.list(), rows = [];
  // the first draw is the one test/baselines/balance-stats.json recorded (ten draws, test/balance-stats.test.mjs):
  // the same game, or the statistics are stale
  const stats = ALL ? loadStats() : null;
  const same = (H, id, name) => {
    const rec = recorded(stats, id, name, 0);
    if (rec && rec.hash) t.eq(H.debug.hash(), rec.hash, id + ' ' + name + ': the play the statistics recorded (else re-run node tools/balance-stats.mjs -j 8 --write)');
  };
  t.eq(Object.keys(EXPECT).length, list.length, 'a band for every scenario');

  for (const d of list) {
    G.errors.count = 0; G.errors.list.length = 0;
    t.ok(S.start(d.id, { force: true, quiet: true }).ok, 'start ' + d.id);
    const def = G.objectives.def();

    // ---- the gate: a road from the map edge to it, a footpath of the park behind it
    const gate = P.entrances()[0], ix = gate.x + G.DX[gate.dir], iy = gate.y + G.DY[gate.dir], inside = P.at(ix, iy);
    t.ok(inside && G.map.isOwned(ix, iy), d.id + ': a footpath behind the gate');
    const sp = P.spawnPoints()[0];
    t.ok(sp && G.nav.reachable('park.entrance', sp.x, sp.y, sp.z), d.id + ': arrivals can walk to the gate');
    t.ok(G.nav.connected(sp.x, sp.y, sp.z, ix, iy, inside.z), d.id + ': and through it into the park');
    t.ok(G.nav.reachable('park.exit', ix, iy, inside.z), d.id + ': and out again');

    // ---- a pre-built park works on its first day
    const rides = R.list().filter(R.isAttraction), stalls = R.list().filter((r) => !R.isAttraction(r));
    if (d.build) {
      t.ok(rides.length >= 3 && stalls.length >= 3, d.id + ': rides and stalls stand');
      for (const r of rides) {
        t.ok(r.entrance && r.exit && R.canOpen(r) === null, d.id + ': ' + r.type + ' has its huts and can open');
        t.ok(!r.broken, d.id + ': ' + r.type + ' is not broken down on day one');
        const nav = R.navPoint(r);
        t.ok(nav && G.nav.connected(ix, iy, inside.z, nav.x, nav.y, nav.z), d.id + ': the queue line of ' + r.type + ' joins the streets');
        const svc = R.servicePoint(r);
        t.ok(P.at(svc.x, svc.y, svc.z) && G.nav.connected(ix, iy, inside.z, svc.x, svc.y, svc.z), d.id + ': the exit of ' + r.type + ' joins the streets');
      }
      const shut = rides.filter((r) => r.status !== 'open').map((r) => r.type);
      t.deepEq(shut, d.id === 'rustgate' ? ['ship'] : [], d.id + ': rides are open (the run-down park has one shut)');
      for (const s of stalls) t.ok(G.shops.front(s).connected, d.id + ': ' + s.type + ' has a path at its counter');
      t.ok(G.staff.count() >= 1, d.id + ': staff on the payroll');
      if (d.id !== 'rustgate') t.ok(G.staff.count('handyman') >= 1 && G.staff.count('mechanic') >= 1, d.id + ': a handyman and a mechanic');
      t.eq(P.itemStats().broken, 0, d.id + ': no smashed benches or bins');
      t.ok(G.park.rating() >= 350, d.id + ': the park opens with a rating of its own: ' + G.park.rating());
    } else t.eq(R.list().length, 0, d.id + ': an empty site');

    // ---- the briefing matches the objective
    for (const lang of ['en', 'zh']) {
      G.i18n.setLang(lang, { noPersist: true });
      const brief = G.t(d.briefKey), sum = G.tv(G.objectives.summary(d.objective));
      if (def.type === 'coasters') {
        t.ok(brief.toLowerCase().indexOf(COUNT[def.count][lang]) >= 0, d.id + ' (' + lang + '): the briefing asks for ' + def.count + ' coasters: ' + brief);
        t.ok(sum.indexOf(String(def.count)) >= 0, d.id + ' (' + lang + '): and so does the objective: ' + sum);
      }
      if (def.type === 'guests' || def.type === 'streak') t.ok(sum.indexOf(String(def.guests)) >= 0 && sum.indexOf(String(def.rating)) >= 0, d.id + ' (' + lang + '): the objective names its numbers: ' + sum);
    }
    G.i18n.setLang('en', { noPersist: true });
    if (d.pricing === 'gate') t.ok(!G.park.canChargeRides() && G.park.canChargeEntry(), d.id + ': only the gate charges');
    if (d.pricing === 'rides') t.ok(G.park.canChargeRides() && !G.park.canChargeEntry(), d.id + ': only the rides charge');
    if (d.loan) t.ok(G.economy.loan() === d.loan && G.economy.weeklyInterest() > 0, d.id + ': the loan is running');
    t.eq(G.errors.count, 0, d.id + ': no errors at the start');

    // ---- played: three months by default, to the deadline with PLAY_ALL
    const H = loadSim({ quiet: true }).G;
    const run = play(H, d.id, 'sensible', ALL ? {} : { months: 3 });
    t.deepEq(run.errors.map(String), [], d.id + ': sensible play raises no errors');
    t.deepEq(run.log, [], d.id + ': every step of the player was accepted');
    const m3 = run.months[2];
    t.ok(m3.guests >= 30, d.id + ': guests are in the park after three months: ' + m3.guests);
    t.ok(m3.rides >= 4, d.id + ': at least four rides: ' + m3.rides);
    t.ok(m3.cash > 0, d.id + ': money left: $' + m3.cash);
    t.ok(m3.rating >= 450, d.id + ': a rating to build on: ' + m3.rating);
    // everything that stands is joined to the streets and in use (a pre-built ride that was shut is open
    // again); in a park of seventy rides one at the far end may still be waiting for its first guest
    const hg = H.paths.entrances()[0], old = H.rides.list().filter((r) => H.rides.isAttraction(r) && H.rides.stats(r).age >= 1.5);
    for (const r of old) t.ok(H.nav.dist(H.rides.navId(r), hg.x + H.DX[hg.dir], hg.y + H.DY[hg.dir], hg.z) >= 0, d.id + ': guests can walk from the gate to ' + r.type);
    const unused = old.filter((r) => !(H.rides.stats(r).customers > 0)).map((r) => r.type);
    t.ok(unused.length <= (ALL ? 1 : 0), d.id + ': guests have been on every ride: ' + unused);
    // ---- the first scenario is won by a small park too: eight rides, six stalls, a crew of three,
    // research left low and every price as the game set it (the `modest` style)
    if (d.id === 'meadow') {
      const B = loadSim({ quiet: true }).G, small = play(B, d.id, 'modest'), sv = verdict(B, small);
      t.deepEq(small.errors.map(String), [], 'meadow, a small park: no errors');
      t.eq(small.status, 'won', 'meadow is won by a small park with a crew of three at the prices the game set (' + sv.text + ')');
      t.ok(B.rides.list().filter(B.rides.isAttraction).length <= 8 && B.staff.count() <= 3, 'eight rides and three staff at most');
      t.ok(small.months.every((m) => m.cash > 1000 && m.loan === 0), 'it never borrows and never runs short: least $' + Math.min(...small.months.map((m) => m.cash)));
      console.log('      meadow, small park: ' + sv.text + ' (' + sv.over.toFixed(2) + ' times the target, rating ' + sv.points + ' over), least cash $' + Math.min(...small.months.map((m) => m.cash)));
    }
    if (!ALL) { t.eq(run.status, 'ongoing', d.id + ' is neither won nor lost after three months'); continue; }

    // ---- the whole scenario: sensible play wins inside its band, neglect loses
    const v = verdict(H, run), e = EXPECT[d.id];
    same(H, d.id, 'sensible');
    t.eq(run.status, 'won', d.id + ': sensible play wins (' + v.text + ')');
    if (e.over) t.ok(v.over >= e.over[0] && v.over <= e.over[1], d.id + ': ' + v.text + ' is ' + v.over.toFixed(2) + ' times the target, band ' + e.over);
    if (e.points) t.ok(v.points >= e.points[0] && v.points <= e.points[1], d.id + ': rating ' + v.points + ' over the bar, band ' + e.points);
    if (e.by) t.ok(v.by >= e.by[0] && v.by <= e.by[1], d.id + ': won ' + v.text + ', band ' + e.by);
    t.ok(run.months.every((m) => m.cash > -2000), d.id + ': never deep in the red: ' + Math.min(...run.months.map((m) => m.cash)));
    if (e.spare) {
      // a margin in money: won with part of the credit unused, and won again with a third less of it
      const owed = Math.max(...run.months.slice(0, run.wonIn).map((m) => m.loan)) * 100, limit = d.maxLoan;
      t.ok(owed <= limit * (1 - e.spare), d.id + ': won owing $' + owed / 100 + ' of the $' + limit / 100 + ' the bank lends');
      const T = loadSim({ quiet: true }).G, td = T.scenarios.get(d.id);
      td.maxLoan = Math.round(limit * 2 / 3);
      const tight = play(T, d.id, 'sensible');
      t.eq(tight.status, 'won', d.id + ': and won with a bank that lends $' + td.maxLoan / 100 + ' (' + verdict(T, tight).text + ')');
    }
    const neglect = [['unkept', 'left to itself']].concat(d.build ? [['idle', 'not touched at all']] : []), lost = [];
    for (const [style, what] of neglect) {
      const N = loadSim({ quiet: true }).G, bad = play(N, d.id, style), nv = verdict(N, bad);
      same(N, d.id, style);
      t.deepEq(bad.errors.map(String), [], d.id + ' ' + what + ': no errors');
      t.eq(bad.status, 'lost', d.id + ' ' + what + ' loses (' + nv.text + ')');
      lost.push(what + ': ' + nv.text);
    }
    rows.push('| `' + d.id + '` | ' + d.tier + ' | ' + G.tv(G.objectives.summary(d.objective)) + ' | won: ' + v.text +
      (v.over ? ' (' + v.over.toFixed(2) + ' times the target' + (e.points ? ', rating ' + v.points + ' over' : '') + ')' : '') + ' | lost. ' + lost.join('; ') + ' |');
  }
  if (!ALL) return;

  // ---- the same play gives the same game (one of the longer ones)
  const A = loadSim({ quiet: true }).G, B = loadSim({ quiet: true }).G;
  play(A, 'rustgate', 'sensible'); play(B, 'rustgate', 'sensible');
  t.eq(A.debug.hash(), B.debug.hash(), 'a replay of a scenario is the same game');
  if (TABLE) console.log('\n| Scenario | Tier | Objective | Sensible play | Neglect |\n| --- | --- | --- | --- | --- |\n' + rows.join('\n') + '\n');
  tt.eq(fails.length, 0, fails.length + ' checks failed:\n  ' + fails.join('\n  ') + '\n ');
}
