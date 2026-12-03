// The wave 2A rides and stalls can be invented inside a classic scenario.
// They came in at research tiers 3 and 4, behind the whole of B's pool, so
// in most classic scenarios not one of the thirteen arrived before the
// deadline at the scenario's own funding (2A verification). Four of them now
// sit in tier 2: the hot dog cart and pizza oven beside B's early food
// stalls, the T-shirt stall and the circus. (More in tiers 1-2 pushed B's
// coasters out of reach in lanterns, and a new tier-1 item reshuffles tier 1
// for every scenario: docs/fusion-ports.md bal-2a-reach.)
//
// For each classic scenario with research, the month each new type would be
// invented is read from G.research.etaAll() over the pool up to that type
// (funding as the scenario sets it, every field switched on).
export default async function (G, t) {
  const NEW = ['crookedHouse', 'spaceRings', 'circus', 'twist', 'scrambler', 'inverterShip', 'cinema3d', 'enterprise', 'topSpin', 'launchTower', 'hotDogCart', 'pizzaOven', 'teeShirtStall'];
  const EARLY = ['hotDogCart', 'pizzaOven', 'teeShirtStall', 'circus'];
  const C = G.C, count = {};
  G.scenarios.profile.unlockAll(true);
  let scenarios = 0;
  for (const sc of G.scenarios.list()) {
    if (sc.park) continue;                     // (the management scenarios set their own lists)
    t.ok(G.scenarios.start(sc.id).ok, 'start ' + sc.id);
    const r = G.state.research;
    if (!r || r.allUnlocked || !r.pool.length || G.research.etaAll() < 0) continue;      // (no research: funding 0)
    const by = sc.objective.by, deadline = (by.year - 1) * 12 + by.month - C.START_MONTH, full = r.pool.slice(), got = [];
    for (let i = 0; i < full.length; i++) {
      const id = full[i].split(':').pop();
      if (NEW.indexOf(id) < 0) continue;
      r.pool = full.slice(0, i + 1);
      const month = G.clock.monthsElapsed() + G.research.etaAll() / C.DAYS_PER_MONTH;
      if (month <= deadline) { got.push(id); count[id] = (count[id] || 0) + 1; }
    }
    r.pool = full;
    scenarios++;
    // (the first scenario lasts 19 months on low funding: it is won with the starting rides)
    if (deadline >= 30) t.ok(got.length >= 3, sc.id + ': new types invented before month ' + deadline + ': ' + got.join(', '));
  }
  t.ok(scenarios >= 8, scenarios + ' classic scenarios with research');
  for (const id of EARLY) t.ok((count[id] || 0) >= 7, id + ' arrives before the deadline in ' + (count[id] || 0) + ' of ' + scenarios + ' scenarios');

  // The five wave 2B tracked types sit in research tier 6, behind everything (docs/fusion-ports.md
  // bal-2b-tiers-final), so research alone brings them nowhere in time: classic scenarios hand them out
  // in their start sets. Each must be at hand before the deadline (at the start, or invented in time at
  // the scenario's own funding) in at least one classic scenario.
  const W2B = ['standUpCoaster', 'ghostTrain', 'invertedCoaster', 'swingCoaster', 'chairlift'], where = {};
  for (const sc of G.scenarios.list()) {
    if (sc.park) continue;
    t.ok(G.scenarios.start(sc.id).ok, 'start ' + sc.id);
    const r = G.state.research, by = sc.objective.by, deadline = (by.year - 1) * 12 + by.month - C.START_MONTH;
    for (const id of W2B) {
      let ok = G.content.available('ride', id);
      const i = r && !r.allUnlocked ? r.pool.indexOf('ride:' + id) : -1;
      if (!ok && i >= 0) {
        const full = r.pool.slice();
        r.pool = full.slice(0, i + 1);
        const eta = G.research.etaAll();              // (-1: research is not funded)
        ok = eta >= 0 && G.clock.monthsElapsed() + eta / C.DAYS_PER_MONTH <= deadline;
        r.pool = full;
      }
      if (ok) (where[id] = where[id] || []).push(sc.id);
    }
  }
  for (const id of W2B) t.ok((where[id] || []).length >= 1, id + ' at hand before the deadline in: ' + (where[id] || []).join(', '));
}
