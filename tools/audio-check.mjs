// Browser check of the sound (a --pw script for tools/shot.mjs). Build a
// private copy first, then:
//   node build.mjs --quiet --out .tmp/audio/index.html
//   node tools/shot.mjs --url file://$PWD/.tmp/audio/index.html --strict --pw tools/audio-check.mjs
// It checks, in a real Chromium: nothing sounds before a gesture; the graph
// builds after a click; the effects set is complete; the scene of a scenario
// park drives the voices; muted means silent and paused means no ambience
// and no music (node gains AND the signal, measured with analysers on the
// live buses); the title tune plays over a game left for the title screen
// and stops when the game goes on; a hidden tab suspends; the mixer rows
// work in both languages;
// and a few seconds of the mix rendered offline are sane (no clipping, no
// silence, no DC). Prints peak and RMS per bus. Screenshots go to .tmp/audio/.
// AUDIO_PERF=1 adds the load test: 3000 guests and ten running coasters.
const REQUIRED = ['build', 'remove', 'cash', 'ui.click', 'ui.error', 'ui.news', 'terrain.dig', 'terrain.splash', 'ride.start',
  'ride.breakdown', 'ride.fixed', 'ride.crash', 'research.done', 'award.won', 'award.lost', 'obj.won', 'obj.lost', 'weather.thunder', 'money.out'];

// Analysers on the live buses: __meter(ms) resolves {bus: {peak, rms}} of what really flowed.
const METER = `(function () {
  var A = G.audio, ac = A.context(), taps = {};
  ['sfx', 'amb', 'music', 'world', 'guard'].forEach(function (k) { var an = ac.createAnalyser(); an.fftSize = 2048; A.bus(k).connect(an); taps[k] = an; });
  window.__meter = function (ms) {
    return new Promise(function (resolve) {
      var buf = new Float32Array(2048), acc = {}, n = 0, t0 = performance.now();
      Object.keys(taps).forEach(function (k) { acc[k] = { peak: 0, sum: 0 }; });
      (function tick() {
        Object.keys(taps).forEach(function (k) {
          taps[k].getFloatTimeDomainData(buf);
          for (var i = 0; i < buf.length; i++) { var a = Math.abs(buf[i]); if (a > acc[k].peak) acc[k].peak = a; acc[k].sum += a * a; }
        });
        n += buf.length;
        if (performance.now() - t0 < ms) setTimeout(tick, 43);
        else { var out = {}; Object.keys(acc).forEach(function (k) { out[k] = { peak: +acc[k].peak.toFixed(4), rms: +Math.sqrt(acc[k].sum / n).toFixed(4) }; }); resolve(out); }
      })();
    });
  };
})()`;

const fmt = (b) => `peak ${b.peak.toFixed(3)}  rms ${b.rms.toFixed(4)}` + (b.dc !== undefined ? `  dc ${b.dc.toFixed(5)}` : '');

export default async (page, api) => {
  const check = (cond, msg) => { if (!cond) throw new Error('audio-check: ' + msg); console.log('[audio] ok  ' + msg); };
  const js = (code) => api.evalJs(code);
  const wait = (ms) => page.waitForTimeout(ms);

  // ---- A. before any gesture
  let st = await js(`G.debug.sound()`);
  check(st.audio.state === 'none' && !st.sound.started, 'no AudioContext before a gesture');
  const names = await js(`G.audio.names()`);
  const missing = REQUIRED.filter((n) => !names.includes(n));
  check(missing.length === 0, 'all ' + REQUIRED.length + ' effect names are registered' + (missing.length ? ' (missing ' + missing + ')' : '') + '; ' + names.length + ' sounds in all');

  // ---- B. the first click builds the graph
  await page.mouse.click(660, 20);
  await wait(400);
  st = await js(`G.debug.sound()`);
  check(st.audio.state === 'running' && st.sound.started, 'a click builds the graph: context ' + st.audio.state + ', ' + st.audio.sampleRate + ' Hz');
  check(Math.abs(st.audio.gains.master - 0.5) < 0.01 && st.audio.gains.world === 1, 'bus gains ' + JSON.stringify(st.audio.gains));
  await js(METER);
  await wait(1500);
  st = (await js(`G.debug.sound()`)).sound;
  check(st.organs.length === 1 && st.organs[0] === 'march', 'the title screen plays its tune (' + st.persistent + ' persistent sources)');
  let m = await js(`__meter(1500)`);
  check(m.music.rms > 0.003 && m.guard.rms > 0.003, 'and it is really heard: music ' + fmt(m.music) + ', output ' + fmt(m.guard));

  // ---- C. a scenario park: the scene drives the voices
  await js(`G.scenarios.start('rustgate', { force: true, quiet: true }); G.debug.play(); G.debug.speed(1); G.debug.guests(250);
    var r = G.rides.list().filter(function (r) { return r.type === 'carousel'; })[0]; G.debug.zoom(2); G.debug.cam(r.x + 1.5, r.y + 1.5); return r.id;`);
  await wait(2500);
  let sc = await js(`G.sound.scene()`);
  check(sc.crowd > 0.2 && sc.organ.length >= 1 && /ponies|brassRing/.test(sc.organ[0].tune), 'at the carousel: crowd ' + sc.crowd.toFixed(2) + ', organ plays "' + sc.organ[0].tune + '"' + (sc.organ[1] ? ' over "' + sc.organ[1].tune + '" at ' + sc.organ[1].gain.toFixed(2) : ''));
  m = await js(`__meter(2000)`);
  check(m.amb.rms > 0.003 && m.music.rms > 0.003, 'live levels at the carousel: ambience ' + fmt(m.amb) + ', music ' + fmt(m.music) + ', output ' + fmt(m.guard));
  check(m.guard.peak < 0.99, 'output below full scale');
  await api.shot('.tmp/audio/check-carousel.png');
  // follow the coaster train for a lap: chain, rumble, screams
  const seen = await js(`
    var co = G.rides.list().filter(function (r) { return r.kind === 'tracked'; })[0], T = G.track, out = { chain: 0, rumble: 0, maxGain: 0, screams: 0, maxV: 0, passes: 0, riders: 0 };
    G.debug.zoom(1); G.debug.speed(4);
    var plays0 = G.audio.stats().plays;
    await new Promise(function (resolve) {
      var n = 0, id = setInterval(function () {
        var tr = co.tk.trains[0], ps = G.trains.pose(T.rt(co), tr.s, {}), sc = G.sound.scene();
        G.render.main.centerOn(ps.x, ps.y, ps.z);
        out.passes++; out.riders = Math.max(out.riders, tr.n.length);
        if (sc.chain.length) out.chain++;
        if (sc.rumble.length) { out.rumble++; out.maxGain = Math.max(out.maxGain, sc.rumble[0].gain); out.maxV = Math.max(out.maxV, sc.rumble[0].v); }
        out.screams += sc.shots.filter(function (s) { return s.name === 'scream'; }).length;
        if (++n >= 240) { clearInterval(id); resolve(); }
      }, 100);
    });
    G.debug.speed(1);
    out.plays = G.audio.stats().plays - plays0; out.maxGain = +out.maxGain.toFixed(2); out.maxV = +out.maxV.toFixed(1);
    return out;`);
  check(seen.chain > 0 && seen.rumble > 0, 'following the coaster for 24 s at 4x: ' + JSON.stringify(seen));
  check(seen.riders === 0 || seen.screams > 0, seen.riders ? 'riders screamed on a drop (' + seen.screams + ' times)' : 'no riders boarded in that time (screams are covered by test/audio.test.mjs)');
  st = await js(`G.debug.sound()`);
  check(st.sound.persistent <= st.sound.cap && st.sound.peakPersistent <= st.sound.cap, 'persistent sources ' + st.sound.persistent + ' now, ' + st.sound.peakPersistent + ' at most, cap ' + st.sound.cap);
  check(st.audio.peakShotWeight <= st.audio.maxShotWeight, 'one-shot sources at most ' + st.audio.peakShotWeight + ' of ' + st.audio.maxShotWeight + ' (' + st.audio.plays + ' plays, ' + st.audio.dropped + ' dropped, ' + st.audio.gapped + ' too soon)');

  // ---- D. rain, wind and thunder; birds in a quiet green corner
  await js(`G.weather.setFixed('storm')`);
  await wait(1500);
  sc = await js(`G.sound.scene()`);
  check(sc.rain > 0.5 && sc.wind > 0.5, 'storm: rain ' + sc.rain + ', wind ' + sc.wind.toFixed(2));
  m = await js(`__meter(1500)`);
  check(m.amb.rms > 0.01, 'the rain is heard: ambience ' + fmt(m.amb));
  await js(`G.weather.setFixed('sunny')`);
  await wait(1700);                 // (the storm's own lightning may just have thundered: the gap rule)
  check(await js(`G.audio.play('weather.thunder', { gain: 0.9 })`), 'thunder plays');
  const green = await js(`
    var M = G.map, best = null, tries = 0;
    G.debug.zoom(1);
    for (var y = 6; y < M.H - 6; y += 4) for (var x = 6; x < M.W - 6; x += 4) {
      G.render.main.centerOn(x, y);
      var s = G.sound.analyse();
      if (!best || s.birds > best.birds) best = { x: x, y: y, birds: s.birds, green: s.green, crowd: s.crowd };
    }
    G.render.main.centerOn(best.x, best.y);
    return best;`);
  await wait(1200);
  check(green.birds > 0.2, 'the greenest quiet corner: bird calls ' + green.birds.toFixed(2) + ' per second (trees ' + green.green.toFixed(1) + ', crowd ' + green.crowd.toFixed(2) + ')');
  const birds = await js(`var n = 0, p = G.audio.play; G.audio.play = function (name, o) { if (name === 'bird') n++; return p.call(G.audio, name, o); };
    await new Promise(function (r) { setTimeout(r, 12000); }); G.audio.play = p; return n;`);
  check(birds > 1, birds + ' bird calls in 12 s there');
  await api.shot('.tmp/audio/check-green.png');

  // ---- E. muted means silent
  await js(`var r = G.rides.list().filter(function (r) { return r.type === 'carousel'; })[0]; G.debug.zoom(2); G.debug.cam(r.x + 1.5, r.y + 1.5);`);
  await wait(1500);
  const loud = await js(`__meter(800)`);
  await js(`G.audio.setMuted(true)`);
  await wait(500);
  st = await js(`G.debug.sound()`);
  check(st.audio.gains.master < 0.0005 && st.audio.goals.master === 0, 'muted: master gain node reads ' + st.audio.gains.master.toExponential(1));
  check((await js(`G.audio.play('build')`)) === false, 'muted: one-shots are refused');
  m = await js(`__meter(800)`);
  check(loud.guard.rms > 0.003 && m.guard.rms < 0.00002, 'muted: output rms ' + m.guard.rms + ' (was ' + loud.guard.rms + ')');
  await wait(4800);
  st = await js(`G.debug.sound()`);
  check(st.sound.persistent === 0, 'muted: the persistent voices are released after a few seconds (' + st.sound.persistent + ' running)');
  check((await js(`JSON.parse(localStorage.getItem('skyrail.audio')).muted`)) === true, 'the mute flag is saved with the UI settings');
  await js(`G.audio.setMuted(false)`);
  await wait(1500);
  m = await js(`__meter(800)`);
  check(m.guard.rms > 0.003, 'un-muted: sound is back, output ' + fmt(m.guard));

  // ---- F. pausing silences ambience and music, the interface still clicks
  await js(`G.debug.speed(0)`);
  await wait(250);
  st = await js(`G.debug.sound()`);
  check(st.audio.goals.world === 0 && st.audio.state === 'running', 'paused: world bus heads for 0, the context still runs for the fade (world gain ' + st.audio.gains.world.toFixed(3) + ')');
  await wait(900);
  st = await js(`G.debug.sound()`);
  check(st.audio.state === 'suspended', 'paused: then the context is suspended');
  const passes = st.sound.passes;
  check(await js(`G.audio.play('ui.news')`), 'paused: an interface sound still plays');
  m = await js(`__meter(600)`);
  st = await js(`G.debug.sound()`);
  check(st.audio.gains.world < 0.001 && m.world.rms < 0.00002 && m.sfx.rms > 0.0005, 'paused: ambience and music are silent (world rms ' + m.world.rms + ') while the effect sounds (sfx ' + fmt(m.sfx) + ')');
  check(st.sound.passes === passes, 'paused: no scene pass runs');
  check((await js(`G.audio.play('scream')`)) === false, 'paused: ambience one-shots are refused');
  await wait(1700);
  check((await js(`G.audio.stats().state`)) === 'suspended', 'paused: suspended again when the effect has rung out');
  await js(`G.debug.speed(1)`);
  await wait(1200);
  m = await js(`__meter(800)`);
  st = await js(`G.debug.sound()`);
  check(st.audio.state === 'running' && st.audio.gains.world > 0.99 && m.world.rms > 0.003, 'running again: world ' + fmt(m.world));

  // ---- F2. back to title: its tune plays over the game that stands still, and stops when the game goes on
  await js(`G.ui.title.show()`);
  await wait(1600);
  st = await js(`G.debug.sound()`);
  check((await js(`G.sim.speed`)) === 0 && st.audio.paused === false && st.audio.state === 'running' && st.audio.gains.world > 0.99,
    'back to title: the game stands still, the world bus stays open (a title screen is not a paused game)');
  check(st.sound.organs.length === 1 && st.sound.organs[0] === 'march', 'the title tune plays over it');
  m = await js(`__meter(1500)`);
  check(m.music.rms > 0.003 && m.amb.rms < 0.0006, 'heard: music ' + fmt(m.music) + '; the frozen park is silent: ambience ' + fmt(m.amb));
  await api.shot('.tmp/audio/check-title-again.png');
  await js(`G.ui.title.hide(); var r = G.rides.list().filter(function (r) { return r.type === 'carousel'; })[0]; G.debug.zoom(2); G.debug.cam(r.x + 1.5, r.y + 1.5);`);
  await wait(1500);
  st = await js(`G.debug.sound()`);
  check((await js(`G.sim.speed`)) === 1 && st.sound.organs.indexOf('march') < 0 && st.sound.organs.length >= 1, 'the game goes on: the title tune is gone, the park plays its own (' + st.sound.organs.join(', ') + ')');
  // a game that was paused by hand before the title came up is silent the moment the title leaves
  await js(`G.debug.speed(0)`);
  await wait(1300);
  await js(`G.ui.title.show()`);
  await wait(1300);
  st = await js(`G.debug.sound()`);
  check(st.audio.state === 'running' && st.sound.organs[0] === 'march', 'title over a game paused by hand: the context wakes and the tune plays');
  await js(`G.ui.title.hide()`);
  await wait(1500);
  st = await js(`G.debug.sound()`);
  m = await js(`__meter(500)`);
  check((await js(`G.sim.speed`)) === 0 && st.audio.goals.world === 0 && m.world.rms < 0.00002, 'and leaving it: paused again and silent (world rms ' + m.world.rms + ')');
  await js(`G.debug.speed(1)`);
  await wait(1200);

  // ---- G. a hidden tab suspends everything
  await js(`Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))`);
  await wait(300);
  check((await js(`G.audio.stats().state`)) === 'suspended' && (await js(`G.audio.play('build')`)) === false, 'hidden tab: context suspended, nothing plays');
  await js(`Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))`);
  await wait(300);
  check((await js(`G.audio.stats().state`)) === 'running', 'shown again: running');

  // ---- H. the mixer rows in the options tab
  for (const size of [[1280, 720], [1400, 900]]) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    for (const lang of ['en', 'zh']) {
      await js(`G.debug.lang('${lang}'); G.ui.closeAllWindows(); G.ui.openMenu('sound')`);
      await api.frames(4);
      const rows = await js(`Array.prototype.map.call(document.querySelectorAll('#win-sys_menu [data-audio]'), function (el) { var r = el.getBoundingClientRect(); return el.getAttribute('data-audio') + '|' + el.textContent.replace(/\\s+/g, ' ').trim() + '|' + Math.round(r.right) + '|' + Math.round(r.bottom); })`);
      check(rows.length === 4 && rows.every((r) => { const q = r.split('|'); return +q[2] <= size[0] && +q[3] <= size[1] && q[1].length > 1; }), `${size.join('x')} ${lang}: ` + rows.map((r) => r.split('|')[1]).join(' / '));
      await api.shot(`.tmp/audio/check-options-${lang}-${size[0]}.png`);
    }
  }
  const moved = await js(`
    var out = {};
    ['sfx', 'amb', 'music'].forEach(function (k, i) {
      var inp = document.querySelector('#win-sys_menu [data-audio="' + k + '"] input');
      inp.value = 20 + i * 10; inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
    out.mix = G.audio.mix(); out.saved = JSON.parse(localStorage.getItem('skyrail.audio'));
    out.goals = G.audio.stats().goals;
    return out;`);
  check(moved.mix.sfx === 0.2 && moved.mix.amb === 0.3 && moved.mix.music === 0.4 && moved.saved.amb === 0.3 && Math.abs(moved.goals.music - 0.4) < 1e-6, 'sliders set the buses and are saved: ' + JSON.stringify(moved.saved));
  await page.click('#win-sys_menu [data-audio="mute"]');
  check((await js(`G.audio.muted()`)) === true, 'the mute switch mutes');
  await api.shot('.tmp/audio/check-options-muted.png');
  await page.click('#win-sys_menu [data-audio="mute"]');
  check((await js(`G.audio.muted()`)) === false, 'and un-mutes');
  await js(`G.audio.set('sfx', 0.9); G.audio.set('amb', 0.7); G.audio.set('music', 0.6); G.audio.setVolume(0.5); G.ui.closeAllWindows(); G.debug.lang('en')`);

  // ---- I. the mix rendered offline: no clipping, no silence, no DC
  console.log('[audio] offline renders at the default mixer (master 0.5, effects 0.9, ambience 0.7, music 0.6); buses before their faders, output after master and limiter');
  for (const kind of ['typical', 'full', 'live']) {
    const r = await js(`G.sound.renderMix(8, { scene: '${kind}' })`);
    console.log(`[audio]   ${kind.padEnd(8)} effects ${fmt(r.sfx)} | ambience ${fmt(r.amb)} | music ${fmt(r.music)} | OUTPUT ${fmt(r.out)} clipped ${r.out.clipped} | ${r.persistent} persistent + ${r.shots.count} one-shots (${r.shots.sources} sources), rendered in ${r.renderMs} ms = ${(r.load * 100).toFixed(1)} % of real time`);
    check(r.out.peak < 0.98 && r.out.clipped === 0, kind + ': no clipping (output peak ' + r.out.peak + ')');
    check(r.out.rms > 0.01 && r.sfx.rms > 0.002 && r.amb.rms > 0.002 && r.music.rms > 0.002, kind + ': no bus is silent');
    check([r.sfx, r.amb, r.music, r.out].every((b) => Math.abs(b.dc) < 0.003), kind + ': no DC offset');
  }
  const loudMix = await js(`G.sound.renderMix(8, { scene: 'full', mix: { master: 1, sfx: 1, amb: 1, music: 1, muted: false } })`);
  check(loudMix.out.peak < 0.99 && loudMix.out.clipped === 0, 'everything at once with every fader at 100 %: output ' + fmt(loudMix.out) + ', the limiter holds');
  const mutedMix = await js(`G.sound.renderMix(3, { scene: 'full', mix: { master: 0.5, sfx: 0.9, amb: 0.7, music: 0.6, muted: true } })`);
  check(mutedMix.out.peak === 0, 'the same render muted is digital silence');

  // ---- the organ plays the written notes, in time and in tune
  // Offline: for every melody note of the first bars, the power at its pitch
  // (Goertzel, in the note's own time window) against a quarter tone off.
  const tuned = await js(`
    var S = G.sound, out = [];
    function power(d, sr, a, b, f) { var w = 2 * Math.cos(2 * Math.PI * f / sr), s1 = 0, s2 = 0, n = b - a; for (var i = a; i < b; i++) { var x = d[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i - a) / n)), s0 = x + w * s1 - s2; s2 = s1; s1 = s0; } return (s1 * s1 + s2 * s2 - w * s1 * s2) / n; }
    var cases = [['ponies', 'band'], ['bigWheel', 'musicbox'], ['hornpipe', 'calliope'], ['rag', 'reed'], ['cobweb', 'crypt'], ['march', 'band']];
    for (var c = 0; c < cases.length; c++) {
      var tu = S.TUNES[cases[c][0]], secs = 9, sr = 44100, oc = new OfflineAudioContext(1, sr * secs, sr);
      var rig = new S._Rig(oc, oc.destination, oc.destination, true);
      rig.apply({ zoom: 1, zoomGain: 1, close: 1, crowd: 0, crowdPan: 0, rain: 0, wind: 0, water: 0, waterPan: 0, waterTone: 1, rumble: [], chain: [], organ: [{ key: 1, gain: 1, pan: 0, tune: tu.id, preset: cases[c][1] }], shots: [] }, 0, 0.1);
      rig.schedule(secs);
      var d = (await oc.startRendering()).getChannelData(0), ok = 0, all = 0, worst = 1e9;
      tu.ev.forEach(function (e) {
        var T = 0.03 + e.b * tu.beat, len = e.d * tu.beat;
        if (e.v !== 0 || len < 0.3 || T + len > secs - 0.1) return;
        var a = Math.round((T + 0.03) * sr), b = Math.round((T + len - 0.07) * sr), on = power(d, sr, a, b, e.f);
        var off = (power(d, sr, a, b, e.f * Math.pow(2, 0.5 / 12)) + power(d, sr, a, b, e.f * Math.pow(2, -0.5 / 12))) / 2, r = on / (off + 1e-12);
        all++; if (r > 4) ok++; if (r < worst) worst = r;
      });
      out.push({ tune: tu.id, notes: all, inTune: ok, worst: +worst.toFixed(1), events: rig.notes });
    }
    return out;`);
  for (const r of tuned) check(r.notes >= 8 && r.inTune === r.notes, `"${r.tune}": ${r.inTune} of ${r.notes} long melody notes sound at their pitch at their time (weakest ${r.worst}x over a quarter tone off; ${r.events} events in 9 s)`);
  // Live: the look-ahead scheduler neither skips nor doubles (events per second of the tunes in earshot).
  await js(`G.ui.closeAllWindows(); var r = G.rides.list().filter(function (r) { return r.type === 'carousel'; })[0]; G.debug.zoom(2); G.debug.cam(r.x + 1.5, r.y + 1.5); G.debug.speed(1);`);
  await wait(2500);
  await js(`G.sound.resetStats()`);
  // (Which organs are in earshot can change within the ten seconds: a ride at the edge of hearing
  // breaks down or closes. The score is therefore summed over what plays in each half second; it
  // used to be taken from the organs heard at the end, and a tune that stopped half way through
  // made the count look a quarter too high, one run in two.)
  const live = { notes: 0, expect: 0, organs: [] };
  for (let k = 0; k < 20; k++) {
    await wait(500);
    const part = await js(`(function () { var s = G.sound.stats(), e = 0; s.organs.forEach(function (id) { var t = G.sound.TUNES[id]; e += t.ev.length / (t.total * t.beat) * 0.5; }); return { notes: s.notes, expect: e, organs: s.organs }; })()`);
    live.notes = part.notes; live.expect += part.expect;
    for (const id of part.organs) if (!live.organs.includes(id)) live.organs.push(id);
  }
  check(live.organs.length >= 1 && Math.abs(live.notes - live.expect) <= live.expect * 0.15, 'live: ' + live.notes + ' music events scheduled in 10 s of ' + live.organs.join(' + ') + ', the scores have ' + live.expect.toFixed(0));

  // ---- J. every one-shot on its own
  const shots = await js(`
    var A = G.audio, out = [], names = A.names();
    for (var i = 0; i < names.length; i++) { var q = A.info(names[i]), r = await A.measure(names[i], { gain: 1, n: 3 }, q.dur + 0.3); out.push({ name: names[i], bus: q.bus, weight: q.weight, dur: q.dur, peak: r.peak, rms: r.rms, dc: r.dc }); }
    return out;`);
  console.log('[audio] one-shots at full gain (peak / rms over their length / sources / seconds):');
  for (const s of shots) console.log(`[audio]   ${s.name.padEnd(16)} ${s.bus.padEnd(4)} peak ${s.peak.toFixed(3)}  rms ${s.rms.toFixed(4)}  ${String(s.weight).padStart(2)} src  ${s.dur} s`);
  check(shots.every((s) => s.peak > 0.02 && s.peak < 1 && Math.abs(s.dc) < 0.003), 'every one-shot is audible, below full scale and free of DC (loudest: ' + shots.slice().sort((a, b) => b.peak - a.peak)[0].name + ')');

  check((await js(`G.errors.count`)) === 0, 'no errors reported by the game');
  if (process.env.AUDIO_PERF) await (await import('./audio-perf.mjs')).default(page, api);
};
