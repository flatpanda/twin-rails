// Screenshots of the flat rides and stalls of track G-FLAT (a --pw script for
// tools/shot.mjs; exits non-zero with --strict):
//   node build.mjs --out .tmp/gflat/index.html
//   node tools/shot.mjs --url file://<repo>/.tmp/gflat/index.html --strict --pw tools/ui-flat-more.mjs
// Builds every new type in a sandbox, seats riders on the rides half way
// through a run, and takes the whole lot in four rotations at zoom 1 and in
// close-ups at zoom 2. Checks that each type has a picture of its own (not
// the framework's fallback box) and that drawing raises no errors.
// Screenshots go to .tmp/shots/gflat-*.png (GFLAT_OUT=dir puts them elsewhere).
// Named ui-*.mjs so tools/check.mjs runs it.
const RIDES = ['crookedHouse', 'spaceRings', 'circus', 'twist', 'scrambler', 'inverterShip', 'cinema3d', 'enterprise', 'topSpin', 'launchTower'];
const SHOPS = ['hotDogCart', 'pizzaOven', 'teeShirtStall'];

export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const out = process.env.GFLAT_OUT || '.tmp/shots';
  const check = (cond, msg) => { if (!cond) throw new Error('ui-flat-more: ' + msg); console.log('[ui-flat-more] ok  ' + msg); };

  await js(`G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 64 });
    G.debug.unlockAll(); G.debug.speed(0); G.weather.setFixed('fair'); G.finance.setCash(90000000); G.rides.autoService = true;
    G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel(); 1`);
  const own = await js(`(function () { var GF = G.rides.gfx, none = GF.get('__none__');
    return ${JSON.stringify(RIDES.concat(SHOPS))}.filter(function (id) { return GF.get(id) === none; }); })()`);
  check(own.length === 0, 'every new type has its own picture' + (own.length ? ': missing ' + own.join(', ') : ''));

  // two rows of rides, the stalls in front of them; every ride caught 40 % into a full run
  const placed = await js(`(function () {
    var R = G.rides, FR = G.flatRides, ids = ${JSON.stringify(RIDES)}, shops = ${JSON.stringify(SHOPS)}, out = [], i, x = 14, y = 20;
    for (i = 0; i < ids.length; i++) {
      if (i === 5) { x = 14; y = 27; }
      var r = R.build({ type: ids[i], x: x, y: y, dir: 2 }, { free: true, unlocked: true });
      if (!r.ok) { out.push(ids[i] + ': ' + r.err); continue; }
      var ride = R.get(r.id), type = R.typeOf(ride), now = G.state.clock.tick;
      ride.riders = []; for (var k = 0; k < type.capacity; k++) ride.riders.push(3 + k * 7);
      ride.runT = FR.runTicks(ride, type); ride.ph = 'run'; ride.pt = now - Math.round(ride.runT * 0.4);
      ride.rp = { c: ride.op.cycles, m: ride.op.mode || 'normal', b: 0 };
      x += ride.w + 2;
    }
    for (i = 0; i < shops.length; i++) { var s = R.build({ type: shops[i], x: 15 + i * 3, y: 33, dir: 2 }, { free: true, unlocked: true }); if (!s.ok) out.push(shops[i] + ': ' + s.err); }
    return out; })()`);
  check(placed.length === 0, 'all built' + (placed.length ? ': ' + placed.join('; ') : ''));

  for (const zoom of [1, 2]) {
    for (let rot = 0; rot < 4; rot++) {
      const views = zoom === 1 ? [[24, 27]] : [[19, 22], [30, 22], [19, 29], [30, 29], [19, 34]];
      for (let v = 0; v < views.length; v++) {
        await js(`G.debug.zoom(${zoom}); G.debug.rot(${rot}); G.debug.cam(${views[v][0]}, ${views[v][1]}, 4); G.render.main.draw(); 1`);
        await api.frames(2);
        await api.shot(`${out}/gflat-z${zoom}-r${rot}${views.length > 1 ? '-' + v : ''}.png`);
      }
    }
  }
  check((await js('G.errors.count')) === 0, 'no errors while drawing');
};
