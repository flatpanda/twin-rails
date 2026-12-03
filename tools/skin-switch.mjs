// Art skin switching in the browser (track K-ART-SEAM, a --pw script for tools/shot.mjs):
//   node tools/shot.mjs --size 1280x720 --strict --pw tools/skin-switch.mjs
// Registers a probe skin that exists only in this script (its own palette,
// ground colours and sky, one scenery piece of its own, and a finish that
// tints every scenery piece it inherits from 'flat'), then, in one page and
// without a reload: draws a park in 'flat', switches to the probe skin and
// draws it again, lets the game run its own frames in the probe skin, and
// switches back. Checks: the probe picture differs from the flat one and has
// no missing-art magenta, the game reports no errors, the sprite cache and
// terrain cells were rebuilt for the new skin, and the picture after
// switching back is pixel-identical to the first. Screenshots:
// .tmp/shots/sksw-{flat,probe,back}.png (SKSW_OUT=dir puts them elsewhere).
export default async (page, api) => {
  const out = process.env.SKSW_OUT || '.tmp/shots';
  const js = (c) => api.evalJs(c);
  const fails = [];
  const check = (ok, msg) => { console.log('[skin-switch] ' + (ok ? 'ok    ' : 'FAIL  ') + msg); if (!ok) fails.push(msg); };

  await js(`(function () {
    G.debug.play(); G.scenarios.start('highcrest', { force: true, quiet: true }); G.ui.closeAllWindows();
    G.debug.speed(0); G.weather.setFixed('fair'); G.debug.ff(600);
    var e = G.paths.entrances()[0]; G.debug.zoom(1); G.debug.rot(0); G.debug.cam(e.x + 0.5, e.y + 8.5, e.z);
    // a complete picture of the main view: fixed clock and random source, empty caches, no budget
    window.__sksw = function () {
      var P = G.platform, now = P.now, rnd = Math.random, s = 7;
      P.now = function () { return 1000000; };
      Math.random = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
      try {
        var R = G.render, v = R.main;
        R.time = 1000000; R.simTime = G.state.clock.tick; R.ambient.tint = null; R.ambient.rain = 0;
        for (var n = 0; n < 3; n++) { G.sprites.clear(); R.flushTerrain(); v.draw(); }
        var d = v.ctx.getImageData(0, 0, v.canvas.width, v.canvas.height).data, h = 0, mag = 0;
        for (var i = 0; i < d.length; i += 4) {
          h = (h * 31 + d[i] * 7 + d[i + 1] * 3 + d[i + 2]) | 0;
          if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) mag++;
        }
        return { hash: h, magenta: mag, data: Array.prototype.slice.call(d, 0, 0) };
      } finally { P.now = now; Math.random = rnd; }
    };
    window.__skswPix = function () { var v = G.render.main; return v.ctx.getImageData(0, 0, v.canvas.width, v.canvas.height).data; };
    return 1;
  })()`);

  const flat = await js(`__sksw()`);
  await js(`(function () { window.__skswA = __skswPix(); return 1; })()`);
  await api.shot(`${out}/sksw-flat.png`);
  check(flat.magenta === 0, 'flat: no missing-art magenta');

  // ---- the probe skin (test only)
  const reg = await js(`(function () {
    var S = G.skins, X = G.gfx;
    // the finish: the inherited builder drawn as it is, then a violet veil over what it drew
    S.definePost('probeVeil', function (b, o) {
      if (o.table !== 'scenery') return null;
      return { r: b.r, hz: b.hz, sym: b.sym, vars: b.vars, draw: function (p, a, c) {
        b.draw(p, a, c);
        c.save(); c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(120,40,200,' + o.cfg.alpha + ')';
        c.setTransform(1, 0, 0, 1, 0, 0); c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.restore();
      } };
    });
    S.register('probe', {
      fallback: 'flat', post: { probeVeil: { alpha: 0.45 } },
      palette: { wood: '#4a2a10', red: '#2050d0' },
      terrain: {
        surfaces: { 0: { color: '#c8b04a', alt: '#bca444' }, 1: { color: '#d8c060' } },
        edges: { 0: { color: '#5a4a6a' } },
        background: { top: '#30204a', bottom: '#8a6aa8' },
        relief: false,
      },
      scenery: { 'tree.oak': { r: 14, hz: 9, sym: true, vars: 0, draw: function (p) { p.cone(0, 0, 0.3, 0, 9, '#e8e04a', 4); } } },
      minimap: { surf: [[200, 176, 74], [216, 192, 96]] },
    });
    var events = [];
    G.events.on('skinChanged', function (id, prev) { events.push(id + '<' + prev); });
    window.__skswEvents = events;
    var e0 = G.errors.count, s0 = G.sprites.count();
    var ok = S.set('probe');
    return { ok: ok, id: S.id(), prefix: G.sprites.prefix, spritesAfterSwitch: G.sprites.count(), spritesBefore: s0, pal: X.PAL.wood, errors0: e0 };
  })()`);
  check(reg.ok && reg.id === 'probe', 'switched to the probe skin');
  check(reg.prefix === 'probe:' && reg.spritesAfterSwitch === 0, 'sprite cache emptied, keys carry the skin (' + reg.spritesBefore + ' sprites before)');
  check(reg.pal === '#4a2a10', 'G.gfx.PAL follows the skin');

  // the game's own frames, in the new skin (budgeted rasteriser, stand-ins)
  await page.waitForTimeout(800);
  await api.frames(10);
  const live = await js(`({ errors: G.errors.count, sprites: G.sprites.count(), keys: G.sprites.count() > 0 })`);
  check(live.errors === reg.errors0, 'no errors while the game draws in the probe skin (' + (live.errors - reg.errors0) + ')');
  check(live.sprites > 0, 'the game rebuilt its sprites in the new skin: ' + live.sprites);
  const probe = await js(`__sksw()`);
  await api.shot(`${out}/sksw-probe.png`);
  check(probe.hash !== flat.hash, 'the probe skin looks different');
  check(probe.magenta === 0, 'probe: no missing-art magenta');
  const changedPx = await js(`(function () { var a = window.__skswA, b = __skswPix(), n = 0; for (var i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++; return n / (a.length / 4); })()`);
  check(changedPx > 0.3, 'most of the picture changed: ' + Math.round(changedPx * 100) + ' %');

  // ---- back to flat, still the same page
  const back = await js(`(function () { var ok = G.skins.set('flat'); return { ok: ok, prefix: G.sprites.prefix, events: window.__skswEvents.slice(), pref: G.prefs.get('skin.art') }; })()`);
  check(back.ok && back.prefix === 'flat:' && back.pref === 'flat', 'switched back to flat');
  check(JSON.stringify(back.events) === JSON.stringify(['probe<flat', 'flat<probe']), 'skinChanged twice: ' + JSON.stringify(back.events));
  await page.waitForTimeout(400);
  await api.frames(6);
  const again = await js(`__sksw()`);
  await api.shot(`${out}/sksw-back.png`);
  const diff = await js(`(function () { var a = window.__skswA, b = __skswPix(), n = 0, mx = 0; for (var i = 0; i < a.length; i++) { var d = Math.abs(a[i] - b[i]); if (d) { n++; if (d > mx) mx = d; } } return { n: n, max: mx }; })()`);
  check(diff.n === 0, 'flat after the round trip is pixel-identical to flat before it' + (diff.n ? ' (' + diff.n + ' values differ, max ' + diff.max + ')' : ''));
  check(again.hash === flat.hash, 'same picture hash');
  check((await js(`G.errors.count`)) === reg.errors0, 'no errors at all');
  if (fails.length) throw new Error('skin-switch: ' + fails.length + ' check(s) failed');
};
