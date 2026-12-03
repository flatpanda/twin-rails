// Go-kart races in the browser (track G-KARTS): a kart track races with
// riders until one kart is halfway through a lane change beside or just
// behind another, then the view is put on them at zoom 2 in all four
// rotations, plus one shot with the Races tab open. Checks that karts were
// drawn and no missing-art colour shows.
//
//   node tools/shot.mjs --pw tools/ui-karts.mjs
//
// Screenshots: .tmp/shots/uik-<what>-r<rot>.png (UIK_OUT sets the folder; UIK_LANG=zh in Chinese)
export default async function (page, api) {
  const js = (code) => api.evalJs(code);
  const out = process.env.UIK_OUT || '.tmp/shots';
  const shot = (name) => api.shot(`${out}/uik-${name}.png`);
  const fails = [];
  const check = (ok, msg) => { console.log((ok ? 'ok    ' : 'FAIL  ') + msg); if (!ok) fails.push(msg); };
  const magenta = () => js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) n++; return n; })()`);
  if (process.env.UIK_LANG) await js(`G.i18n.setLang('${process.env.UIK_LANG}', { noPersist: true }); true`);
  const info = await js(`(function () {
    G.debug.play(); G.newGame({ seed: 5, sandbox: true, noMoney: false, generator: G.mapgen.flat, mapSize: 64 });
    G.debug.unlockAll(); G.debug.speed(0); G.weather.setFixed('fair'); G.rides.autoService = true; G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel();
    G.rides.setGuestHandler({ onBoard: function () { return true; }, onExit: function () {} });
    var r = G.track.placeDesign({ design: 'hairpinCircuit', x: 30, y: 36, dir: 1 }, { free: true }), ride = G.rides.get(r.id);
    if (!ride) return { err: r.err };
    G.rides.setOption({ id: ride.id, key: 'mode', value: 'race' }); G.trains.testRun(ride, 9000); G.rides.setStatus({ id: ride.id, status: 'open' });
    window.__uikFeed = function (ride) { while (ride.queue.length < 12) { ride.queue.push(window.__uikNext = (window.__uikNext || 900000) + 1); ride.queueT.push(G.state.clock.tick); } };
    window.__uik = ride.id;
    return { id: ride.id, mode: ride.op.mode, karts: ride.tk.trains.length }; })()`);
  check(!info.err && info.mode === 'race' && info.karts === 6, 'a kart track with six karts racing: ' + JSON.stringify(info));
  // kind 'change': a kart halfway into the other lane with another one close by; kind 'abreast': two karts
  // side by side in the two lanes, both at speed, out on the circuit, at least ten seconds after the start
  // (one getting past the other, not the field leaving the grid). During a race in both cases.
  const seek = (minTick, kind) => js(`(function () { var ride = G.rides.get(window.__uik), rt = G.track.rt(ride), L = rt.L;
    for (var i = 0; i < 30000; i++) {
      window.__uikFeed(ride); G.sim.step(1);
      if (i < ${minTick} || !ride.tk.kr || !ride.tk.kr.cur) continue;
      if ('${kind}' === 'abreast' && G.state.clock.tick - ride.tk.kr.cur.t0 < 300) continue;
      var trs = ride.tk.trains;
      for (var a = 0; a < trs.length; a++) {
        var A = trs[a];
        if (A.st !== 'run' || A.v < 3) continue;
        if ('${kind}' === 'change' && Math.abs(A.ln) > 0.5) continue;
        if (rt.P[rt.PI[G.track.segAt(rt, A.s)]].def.special === 'station') continue;
        for (var b = 0; b < trs.length; b++) {
          var B = trs[b];
          if (b === a || B.st !== 'run' || B.v < 3) continue;
          var d = (B.s - A.s + L) % L; if (d > L / 2) d -= L;
          if ('${kind}' === 'change' ? Math.abs(d) < 7 : Math.abs(d) < 1.5 && Math.abs(A.ln - B.ln) >= 1.9) return { a: a, b: b, d: d, ln: A.ln, lb: B.ln, i: i, ov: ride.tk.kr.ov };
        }
      }
    }
    return null; })()`);
  // the view on the middle of karts a and b
  const cam = (a, b, rot) => js(`(function () { var ride = G.rides.get(window.__uik), rt = G.track.rt(ride), trs = ride.tk.trains, o = {}, p = {};
    G.trains.pose(rt, trs[${a}].s - 1, o); G.trains.pose(rt, trs[${b}].s - 1, p);
    G.debug.zoom(2); G.debug.rot(${rot}); G.debug.cam((o.x + p.x) / 2, (o.y + p.y) / 2, (o.z + p.z) / 2); G.render.main.draw(); return G.render.main.eN; })()`);
  for (const kind of ['change', 'abreast']) {
    const hit = await seek(200, kind);
    check(!!hit, kind + ': ' + JSON.stringify(hit));
    if (!hit) continue;
    for (let rot = 0; rot < 4; rot++) {
      const n = await cam(hit.a, hit.b, rot);
      check(n > 0, kind + ' rotation ' + rot + ': ' + n + ' entities drawn');
      check((await magenta()) === 0, kind + ' rotation ' + rot + ': no missing art');
      await shot(kind + '-r' + rot);
    }
  }
  // another overtake later on, with the Races tab open
  const hit = await seek(600, 'change');
  if (hit) {
    await cam(hit.a, hit.b, 0);
    const tab = await js(`(function () { var w = G.rides.ui.open(window.__uik, 'race'); return !!w; })()`);
    await api.frames(3);
    check(tab, 'the Races tab opens');
    await shot('tab');
  }
  // the grid before a start
  const grid = await js(`(function () { var ride = G.rides.get(window.__uik);
    for (var i = 0; i < 20000; i++) { window.__uikFeed(ride); G.sim.step(1); if (ride.tk.trains.every(function (t) { return t.st === 'load'; }) && ride.tk.trains.filter(function (t) { return t.n.length; }).length >= 4) return true; }
    return false; })()`);
  check(grid, 'the field on the grid');
  if (grid) { await js(`G.ui.closeAllWindows()`); await cam(2, 3, 0); await shot('grid-r0'); }
  if (fails.length) throw new Error(fails.length + ' check(s) failed');
}
