// The sim budgets of docs/fusion/PLAN.md 5.2, asserted (the scenes are those
// of guests.test.mjs, staff.test.mjs and trains.test.mjs, which print their
// own figures):
//   3,000 guests, 12 rides, 12 stalls          0.30 ms per tick
//   the same with 200 staff                    0.55 ms per tick
//   10 coasters, 30 trains, physics2 substeps  0.03 ms per tick
// Each figure is the best of three windows, so that other work on the machine
// (the suite runs files in parallel) adds as little as it can, and the check
// allows SLACK over the budget for what is left of that noise: a slip of more
// than a tenth fails. The budgets were set on an Apple M4 Max; PERF_SLACK=x
// sets another allowance (a slower machine), PERF_SLACK=0 skips the asserts.
import { buildBigPark } from './guests.test.mjs';

const SLACK = process.env.PERF_SLACK !== undefined ? Number(process.env.PERF_SLACK) : 1.1;
const BUDGET = { guests: 0.30, staff: 0.55, trains: 0.03 };

export default async function (G, t) {
  const best = (H, n, k) => {
    let b = Infinity;
    for (let i = 0; i < k; i++) { const t0 = performance.now(); H.sim.step(n); b = Math.min(b, (performance.now() - t0) / n); }
    return b;
  };
  const check = (what, ms) => {
    console.log('      ' + what + ': ' + ms.toFixed(4) + ' ms per tick, best of three (budget ' + BUDGET[what] + ')');
    if (SLACK > 0) t.ok(ms <= BUDGET[what] * SLACK, what + ': ' + ms.toFixed(4) + ' ms per tick, budget ' + BUDGET[what] + ' (x' + SLACK + ')');
  };

  // ---- 3,000 guests, then 200 staff among them
  {
    const H = t.fresh();
    buildBigPark(H);
    H.sim.step(10);
    H.debug.guests(3000);
    H.sim.step(600);
    t.ok(H.state.park.guests >= 3000, 'guests: ' + H.state.park.guests);
    check('guests', best(H, 600, 3));
    const spots = [];
    H.map.forEachElement((el, x, y) => { if (el.t === 'path' && el.kind !== 'queue' && H.map.isOwned(x, y)) spots.push({ x, y }); });
    const mix = ['handyman', 'handyman', 'mechanic', 'security', 'entertainer'];
    for (let i = 0; i < 200; i++) {
      const p = spots[(i * 37) % spots.length];
      t.ok(H.staff.hire({ type: mix[i % 5], x: p.x, y: p.y }, { free: true }).ok);
    }
    H.sim.step(600);
    check('staff', best(H, 600, 3));
  }

  // ---- ten coasters with three trains each
  {
    const H = t.fresh();
    H.newGame({ seed: 9, mapSize: 96, generator: H.mapgen.flat, noMoney: true });
    H.rides.autoService = true;
    t.ok(H.fusion.on('physics2'), 'measured with the substepped train physics');
    const ids = ['firstLoop', 'oldTimber'];
    for (let i = 0; i < 10; i++) {
      const r = H.track.placeDesign({ design: ids[i % 2], x: 8 + (i % 2) * 44, y: 10 + (i >> 1) * 17, dir: 1 }, { unlocked: true });
      t.ok(r.ok, 'coaster ' + i + ': ' + r.err);
      H.rides.setOption({ id: r.id, key: 'trains', value: 3 });
      t.ok(H.rides.setStatus({ id: r.id, status: 'testing' }).ok);
    }
    H.sim.step(600);
    check('trains', best(H, 2000, 3));
    t.ok(H.rides.list().every((r) => r.tk.meas && r.st.cycles > 3), 'all ten ran laps');
  }
}
