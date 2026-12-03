// Browser look of the tracked ride types ported in wave 2B (track G-COASTERS,
// src/49-tracktypes-more.js), a --pw script for tools/shot.mjs:
//   node tools/shot.mjs --strict --pw tools/ui-coasters.mjs
//   UIC_ONLY=tallStory,cobwebLane node tools/shot.mjs --pw tools/ui-coasters.mjs
// For every built-in layout of those types: the ride is placed, tested and
// opened with riders on board; the view follows a train and takes it in all
// four rotations at zoom 1 and 2, and once more where a layout turns its
// riders over, with the train upside down in the loop (or twist). Checks that
// the cars are drawn (entities in the frame) and that no sprite fell back to
// the missing-art colour. Screenshots: .tmp/shots/uic-<design>-<what>-z<zoom>-r<rot>.png
// (UIC_OUT=dir puts them elsewhere).
export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-coasters: ' + msg); console.log('[ui-coasters] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIC_OUT || '.tmp/shots'}/uic-${name}.png`);
  const only = (process.env.UIC_ONLY || '').split(',').filter(Boolean);
  const designs = await js(`G.trackTypesMore ? G.trackTypesMore.designs.map(function (d) { return d.id; }) : []`);
  check(designs.length > 0, 'the ported layouts: ' + designs.join(', '));
  // share of magenta pixels in the main view (the missing-art colour)
  const magenta = () => js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) n++; return n; })()`);
  for (const id of designs) {
    if (only.length && only.indexOf(id) < 0) continue;
    const info = await js(`(function () {
      G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 64 });
      G.debug.unlockAll(); G.debug.speed(0); G.weather.setFixed('fair'); G.rides.autoService = true; G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel();
      G.rides.setGuestHandler({ onBoard: function () { return true; }, onExit: function () {} });
      var T = G.track, R = G.rides, r = T.placeDesign({ design: '${id}', x: 30, y: 36, dir: 1 }, { free: true }), ride = R.get(r.id);
      if (!ride) return { err: r.err };
      G.trains.testRun(ride, 9000); R.setStatus({ id: ride.id, status: 'open' });
      // (riders as plain ids, topped up every tick: the queue is trimmed of ids that are no guests)
      window.__uicFeed = function (ride) { if (ride.queue.length < 20) { ride.queue.push(window.__uicNext = (window.__uicNext || 900000) + 1); ride.queueT.push(G.state.clock.tick); } };
      window.__uic = ride.id;
      var rt = T.rt(ride), inv = rt.P.some(function (p) { return p.def.inv; });
      return { id: ride.id, inv: inv, trains: ride.tk.trains.length, type: ride.type }; })()`);
    check(!info.err, id + ' placed ' + (info.err || ''));
    // a train out on the line, riders on board
    const moving = await js(`(function () { var ride = G.rides.get(window.__uic), tr;
      for (var i = 0; i < 6000; i++) { window.__uicFeed(ride); G.sim.step(1); tr = ride.tk.trains.filter(function (t) { return t.st === 'run' && t.n.length && t.v > 1; })[0]; if (tr && i > 300) break; }
      return !!tr; })()`);
    check(moving, id + ': a train with riders runs');
    const views = [['run', null]];
    if (info.inv) views.push(['inv', `(function () { var ride = G.rides.get(window.__uic), T = G.track, rt = T.rt(ride), o = {}, half = ride.op.cars * G.rides.typeOf(ride).car.len / 2;
      for (var i = 0; i < 9000; i++) { window.__uicFeed(ride); G.sim.step(1); var tr = ride.tk.trains.filter(function (t) { return t.st === 'run' && t.n.length; })[0]; if (!tr) continue;
        G.trains.pose(rt, tr.s - half, o); var p = rt.P[rt.PI[o.i]]; if (p.def.inv && o.uz < -0.6) return true; }
      return false; })()`]);
    for (const [what, seek] of views) {
      if (seek) check(await js(seek), id + ': a train upside down in an inversion');
      for (const zoom of [1, 2]) {
        for (let rot = 0; rot < 4; rot++) {
          const n = await js(`(function () { var ride = G.rides.get(window.__uic), T = G.track, rt = T.rt(ride), o = {}, half = ride.op.cars * G.rides.typeOf(ride).car.len / 2;
            var tr = ride.tk.trains.filter(function (t) { return t.st === 'run' && t.n.length; })[0] || ride.tk.trains.filter(function (t) { return t.st === 'run'; })[0] || ride.tk.trains[0];
            G.debug.zoom(${zoom}); G.debug.rot(${rot}); G.trains.pose(rt, tr.s - half, o); G.debug.cam(o.x, o.y, o.z); G.render.main.draw(); return G.render.main.eN; })()`);
          await api.frames(2);
          check(n > 0, `${id} ${what} zoom ${zoom} rotation ${rot}: ${n} entities drawn`);
          check((await magenta()) === 0, `${id} ${what} zoom ${zoom} rotation ${rot}: no missing art`);
          await shot(`${id}-${what}-z${zoom}-r${rot}`);
        }
      }
    }
  }
};
