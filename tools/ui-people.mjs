// The person sprite kit in the browser (track P-PEOPLE): the still lifes of
// G.debug.peepSheet (every pose in four facings, adult and child; every
// entertainer costume; held items and worn T-shirt colours) at the three
// levels of detail, and the size of the sprite cache with 3,000 guests at
// zoom 2. Checks that people were drawn and no missing-art colour shows.
//
//   node tools/shot.mjs --pw tools/ui-people.mjs
//
// Screenshots: .tmp/shots/uip-<sheet>-z<zoom>[-r<rot>].png (UIP_OUT sets the folder).
// UIP_ONLY=count measures the cache only (works on builds without peepSheet).
export default async function (page, api) {
  const js = (code) => api.evalJs(code);
  const out = process.env.UIP_OUT || '.tmp/shots';
  const shot = (name) => api.shot(`${out}/uip-${name}.png`);
  const fails = [];
  const check = (ok, msg) => { console.log((ok ? 'ok    ' : 'FAIL  ') + msg); if (!ok) fails.push(msg); };
  const magenta = () => js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) n++; return n; })()`);
  const only = process.env.UIP_ONLY || '';

  if (only !== 'count') {
    const ok = await js(`(function () {
      G.debug.play(); G.newGame({ seed: 5, sandbox: true, generator: G.mapgen.flat, mapSize: 64 });
      G.debug.speed(0); G.weather.setFixed('fair'); G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel();
      return typeof G.debug.peepSheet === 'function'; })()`);
    check(ok, 'G.debug.peepSheet exists');
    if (ok) {
      for (const sheet of ['poses', 'costumes', 'items']) {
        const info = await js(`(function () { G.debug.walkers(0); var r = G.debug.peepSheet('${sheet}', 20, 30); G.debug.rot(0); G.debug.zoom(2); G.debug.cam(r.cx, r.cy, r.cz); G.render.main.draw(); return r; })()`);
        check(info.n > 0, sheet + ': ' + info.n + ' people');
        for (const z of [2, 1, 0.5, 0.25]) {
          await js(`G.debug.zoom(${z}); G.render.main.draw(); true`);
          await api.frames(2);
          check((await magenta()) === 0, sheet + ' zoom ' + z + ': no missing art');
          await shot(sheet + '-z' + z);
        }
        if (sheet === 'costumes') {
          for (let rot = 1; rot < 4; rot++) {
            await js(`(function () { var r = G.debug.peepSheet.last; G.debug.zoom(2); G.debug.rot(${rot}); G.debug.cam(r.cx, r.cy, r.cz); G.render.main.draw(); return true; })()`);
            await api.frames(2);
            await shot(sheet + '-z2-r' + rot);
          }
          await js(`G.debug.rot(0); true`);
        }
      }
    }
  }

  // ------------------------------------------------- sprite cache, 3000 guests
  const cnt = await js(`(function () {
    G.debug.play(); G.newGame({ seed: 7, sandbox: true, scenario: { cash: 100000000 } }); G.debug.onNewGame && G.debug.onNewGame();
    G.debug.speed(0); G.weather.setFixed('fair'); G.ui.closeAllWindows();
    var M = G.map, P = G.paths, e = P.entrances()[0], X = e.x, Y = e.y, z = e.z, n = 0;
    M.batch(function () { for (var y = Y + 1; y < Y + 31; y++) for (var x = X - 15; x < X + 16; x++) { M.water[y * M.W + x] = 0; M.setShape(x, y, z, 0, { force: true }); } });
    for (var y = Y + 1; y < Y + 31; y++) for (var x = X - 15; x < X + 16; x++) if (P.place({ x: x, y: y, style: 'tarmac' }, { free: true }).ok) n++;
    var guests = G.debug.guests(3000);
    var list = G.state.guests.list, L = G.peepLook;
    // the held items guests carry in a busy park: a share of them with each kind
    for (var i = 0; i < list.length; i++) if (i % 3 === 0) list[i].look = L.withItem(list[i].look, 1 + (i / 3 | 0) % 6, i & 7);
    if (G.staff) for (var c = 0; c < (L.COSTUMES || 2); c++) {
      var r = G.staff.hire({ type: 'entertainer' }, { free: true });
      if (r && r.ok && G.staff.setCostume) G.staff.setCostume({ id: r.id, costume: c });
    }
    ['handyman', 'mechanic', 'security'].forEach(function (t) { G.staff.hire({ type: t }, { free: true }); });
    G.debug.zoom(2); G.debug.rot(0);
    if (G.peepGfx.clear) G.peepGfx.clear();
    window.__uip = { X: X, Y: Y, z: z };
    return { paths: n, guests: guests, before: G.peepGfx.count() }; })()`);
  console.log('crowd: ' + JSON.stringify(cnt));
  check(cnt.guests >= 3000, '3000 guests on the plaza');
  // pan over the plaza in all four rotations while the crowd moves on
  const samples = [];
  for (let rot = 0; rot < 4; rot++) {
    for (let k = 0; k < 6; k++) {
      const r = await js(`(function () { var o = window.__uip; G.sim.step(45); G.debug.rot(${rot});
        G.debug.cam(o.X - 10 + (${k} % 3) * 10, o.Y + 8 + (${k} / 3 | 0) * 14, o.z); G.render.main.draw();
        return { peep: G.peepGfx.count(), sprites: G.sprites.count(), ents: G.render.main.eN }; })()`);
      samples.push(r);
    }
  }
  const last = samples[samples.length - 1];
  console.log('peep sprites after panning at zoom 2: ' + last.peep + ' (all sprites ' + last.sprites + ')');
  console.log('PEOPLE-COUNT ' + JSON.stringify({ peep: last.peep, sprites: last.sprites, maxEnts: Math.max(...samples.map((s) => s.ents)) }));
  check(last.peep < 8000, 'peep sprite cache bounded (' + last.peep + ')');
  if (only !== 'count') {
    await js(`(function () { var o = window.__uip; G.debug.rot(0); G.debug.cam(o.X, o.Y + 12, o.z); G.render.main.draw(); return true; })()`);
    await api.frames(2);
    await shot('crowd-z2');
  }
  if (fails.length) throw new Error(fails.length + ' check(s) failed');
}
