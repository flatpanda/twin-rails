// A save made during normal play stays in step with the running game: a
// copy loaded from it and the game it was saved from hash equal for 300
// ticks after the save. The saves are taken every 1000 ticks (so at many
// points of a month) in a park the scripted player built over a year, with
// several handymen at work. Two causes of drift were found by the stage-3
// verifier: a handyman's job claim held twice (55-staff.js beginHere) and
// the guests' survey of the rides, made afresh on load (50-guests.js).
import { play } from './balance-scenarios.player.mjs';

export default function (G, t) {
  for (const sc of ['ribbon', 'meadow']) {
    const L = t.fresh();
    play(L, sc, 'sensible', { months: 12 });
    const handymen = L.staff.list().filter((m) => m.type === 'handyman').length;
    t.ok(handymen >= 2, sc + ': several handymen at work (' + handymen + ')');
    const bad = [];
    for (let k = 0; k < 16; k++) {
      L.sim.step(700);
      const text = L.save.serialize(), at = L.state.clock.tick;
      const C = t.fresh();
      t.ok(C.save.load(text).ok, sc + ': the save loads');
      C.rides.autoService = L.rides.autoService;
      t.eq(C.debug.hash(), L.debug.hash(), sc + ': equal right after the load');
      L.sim.step(300); C.sim.step(300);
      if (C.debug.hash() !== L.debug.hash()) bad.push(at);
    }
    t.eq(bad.join(', '), '', sc + ': no save drifts from the running game within 300 ticks (saves at ticks listed)');
  }
}
