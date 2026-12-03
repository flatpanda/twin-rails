// Close-ups of the tracked rides' art (track P-RIDE-UI), a --pw script for tools/shot.mjs:
//   node tools/shot.mjs --dpr 2 --strict --pw tools/ui-ride-art.mjs
//   URA_ONLY=owlSwoop,ridgeLine node tools/shot.mjs --dpr 2 --pw tools/ui-ride-art.mjs
// For each layout: placed on a flat map, tested, opened with riders fed into the queue; the camera
// follows a train at zoom 2 and a 560 x 380 px box round it is saved in all four rotations, once
// on the way ("run") and, where the layout turns its riders over, once more upside down ("inv"),
// and for the ghost train and the chairlift also at the station ("stn"). Checks that cars are
// drawn and that nothing fell back to the missing-art colour.
// Screenshots: .tmp/shots/ura-<design>-<what>-r<rot>.png (URA_OUT=dir puts them elsewhere).
const DESIGNS = ['owlSwoop', 'roostRun', 'pendulumRun', 'sycamoreSpin', 'ridgeLine', 'treetopLoop', 'cobwebLane', 'creakingStair', 'tallStory'];
export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-ride-art: ' + msg); console.log('[ui-ride-art] ok  ' + msg); };
  const only = (process.env.URA_ONLY || '').split(',').filter(Boolean);
  const out = process.env.URA_OUT || '.tmp/shots';
  const magenta = () => js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) n++; return n; })()`);
  const vp = page.viewportSize();
  const clip = { x: Math.round(vp.width / 2 - 280), y: Math.round(vp.height / 2 - 190), width: 560, height: 380 };
  for (const id of DESIGNS) {
    if (only.length && only.indexOf(id) < 0) continue;
    const info = await js(`(function () {
      G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 64 });
      G.debug.unlockAll(); G.debug.speed(0); G.weather.setFixed('fair'); G.rides.autoService = true; G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel();
      G.rides.setGuestHandler({ onBoard: function () { return true; }, onExit: function () {} });
      var T = G.track, R = G.rides, r = T.placeDesign({ design: '${id}', x: 30, y: 36, dir: 1 }, { free: true }), ride = R.get(r.id);
      if (!ride) return { err: r.err };
      G.trains.testRun(ride, 9000); R.setStatus({ id: ride.id, status: 'open' });
      window.__uraFeed = function (ride) { if (ride.queue.length < 20) { ride.queue.push(window.__uraNext = (window.__uraNext || 900000) + 1); ride.queueT.push(G.state.clock.tick); } };
      window.__ura = ride.id;
      var rt = T.rt(ride);
      return { id: ride.id, inv: rt.P.some(function (p) { return p.def.inv; }), type: ride.type }; })()`);
    check(!info.err, id + ' placed ' + (info.err || ''));
    const seeks = [['run', `(function () { var ride = G.rides.get(window.__ura), tr;
      for (var i = 0; i < 6000; i++) { window.__uraFeed(ride); G.sim.step(1); tr = ride.tk.trains.filter(function (t) { return t.st === 'run' && t.n.length && t.v > 1; })[0]; if (tr && i > 400) return true; }
      return false; })()`]];
    if (info.inv) seeks.push(['inv', `(function () { var ride = G.rides.get(window.__ura), T = G.track, rt = T.rt(ride), o = {}, half = ride.op.cars * G.rides.typeOf(ride).car.len / 2;
      for (var i = 0; i < 9000; i++) { window.__uraFeed(ride); G.sim.step(1); var tr = ride.tk.trains.filter(function (t) { return t.st === 'run' && t.n.length; })[0]; if (!tr) continue;
        G.trains.pose(rt, tr.s - half, o); var p = rt.P[rt.PI[o.i]]; if (p.def.inv && o.uz < -0.6) return true; }
      return false; })()`]);
    if (info.type === 'ghostTrain' || info.type === 'chairlift') seeks.push(['stn', `(function () { var ride = G.rides.get(window.__ura);
      for (var i = 0; i < 6000; i++) { window.__uraFeed(ride); G.sim.step(1); if (ride.tk.trains.some(function (t) { return t.st !== 'run' && t.n.length; })) return true; }
      return true; })()`]);
    for (const [what, seek] of seeks) {
      check(await js(seek), `${id}: ${what} found`);
      for (let rot = 0; rot < 4; rot++) {
        const n = await js(`(function () { var ride = G.rides.get(window.__ura), T = G.track, rt = T.rt(ride), o = {}, half = ride.op.cars * G.rides.typeOf(ride).car.len / 2;
          var tr = '${what}' === 'stn' ? (ride.tk.trains.filter(function (t) { return t.st !== 'run' && t.n.length; })[0] || ride.tk.trains[0])
            : ride.tk.trains.filter(function (t) { return t.st === 'run' && t.n.length; })[0] || ride.tk.trains[0];
          G.debug.zoom(2); G.debug.rot(${rot}); G.trains.pose(rt, tr.s - half, o); G.debug.cam(o.x, o.y, o.z); G.render.main.draw(); return G.render.main.eN; })()`);
        await api.frames(2);
        check(n > 0, `${id} ${what} rotation ${rot}: ${n} entities drawn`);
        check((await magenta()) === 0, `${id} ${what} rotation ${rot}: no missing art`);
        await page.screenshot({ path: `${api.root}/${out}/ura-${id}-${what}-r${rot}.png`.replace(api.root + '//', '/'), clip });
      }
    }
  }
};
