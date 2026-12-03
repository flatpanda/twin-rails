// Load test of the sound (a --pw script for tools/shot.mjs, also run by
// tools/audio-check.mjs when AUDIO_PERF=1):
//   node tools/shot.mjs --url file://$PWD/.tmp/audio/index.html --strict --pw tools/audio-perf.mjs
// A flat 96 x 96 map with ten coasters running several trains each (test
// mode: they never wait for riders), a few flat rides with music and 3000
// guests on a plaza. Reports, per camera: the scene, the number of running
// source nodes against the caps, the cost of the scene pass on the main
// thread, the frame rate with sound on and muted, and how long the same
// scene takes to render offline (the audio thread's share of one core).
export default async (page, api) => {
  const js = (code) => api.evalJs(code);
  const wait = (ms) => page.waitForTimeout(ms);
  const check = (cond, msg) => { if (!cond) throw new Error('audio-perf: ' + msg); console.log('[perf] ok  ' + msg); };

  if ((await js(`G.audio.stats().state`)) === 'none') { await page.mouse.click(660, 20); await wait(300); }
  const info = await js(`
    G.debug.play();
    G.newGame({ seed: 12, mapSize: 96, generator: G.mapgen.flat, sandbox: true, noMoney: true });
    if (G.debug.onNewGame) G.debug.onNewGame();
    var P = G.paths, R = G.rides, T = G.track, U = { free: true, unlocked: true }, built = [], failed = [], flats = [];
    // a plaza: streets every third tile
    for (var y = 38; y <= 58; y++) for (var x = 28; x <= 68; x++) if (y % 3 === 2 || x % 3 === 1) P.place({ x: x, y: y, style: 'tarmac' }, U);
    // flat rides with music in the blocks north of it
    ['carousel', 'cups', 'ferris', 'swing', 'ship', 'bumper'].forEach(function (type, i) {
      var d = R.type(type), x = 30 + i * 6, y = 32, r = R.build({ type: type, x: x, y: y, dir: 0 }, U);
      if (!r.ok) { failed.push(type + ':' + r.err); return; }
      var ride = R.get(r.id);
      R.placeHut({ id: ride.id, role: 'entrance', x: ride.x, y: ride.y + ride.h }); R.placeHut({ id: ride.id, role: 'exit', x: ride.x + ride.w - 1, y: ride.y + ride.h });
      var o = R.setStatus({ id: ride.id, status: 'open' });
      flats.push(type + (o.ok ? '' : '!' + o.err));
    });
    // ten coasters wherever they fit, nearest to the plaza first
    var designs = ['pebbleRun', 'oldTimber', 'firstLoop', 'silverArrow', 'hayWagon', 'copperGulch', 'ringMaster', 'pebbleRun', 'silverArrow', 'hayWagon'], spots = [];
    for (var gy = 3; gy < 92; gy += 3) for (var gx = 3; gx < 92; gx += 3) spots.push([gx, gy, Math.abs(gx - 48) + Math.abs(gy - 48)]);
    spots.sort(function (a, b) { return a[2] - b[2]; });
    designs.forEach(function (id) {
      for (var i = 0; i < spots.length; i++) for (var dir = 0; dir < 4; dir++) {
        var a = { design: id, x: spots[i][0], y: spots[i][1], dir: dir };
        if (!T.placeDesign(a, { test: true, unlocked: true }).ok) continue;
        var r = T.placeDesign(a, U);
        if (r.ok) { built.push(r.id); return; }
      }
      failed.push(id);
    });
    var trains = 0;
    built.forEach(function (id) {
      var ride = R.get(id);
      R.setOption({ id: id, key: 'trains', value: G.trains.maxTrains(ride) });
      var o = R.setStatus({ id: id, status: 'testing' });
      if (!o.ok) failed.push(ride.type + ':' + o.err);
      trains += ride.op.trains;
    });
    R.autoService = true;
    var guests = G.debug.guests(3000);
    G.debug.speed(1); G.weather.setFixed('fair');
    return { coasters: built.length, trains: trains, flats: flats, failed: failed, guests: guests, paths: P.count() };`);
  console.log('[perf] scene ' + JSON.stringify(info));
  check(info.coasters === 10 && info.guests >= 3000, 'ten coasters and ' + info.guests + ' guests');
  await js(`G.debug.ff(600)`);      // let the trains spread out over their circuits

  const cams = [
    ['whole park, zoom 0.25', `G.debug.zoom(0.25); G.debug.cam(48, 48)`],
    ['plaza and rides, zoom 0.5', `G.debug.zoom(0.5); G.debug.cam(48, 44)`],
    ['plaza, zoom 1', `G.debug.zoom(1); G.debug.cam(48, 46)`],
    ['a coaster, zoom 1', `G.debug.zoom(1); var c = G.rides.list().filter(function (r) { return r.kind === 'tracked'; })[0]; G.debug.cam(c.x + 4, c.y + 4)`],
    ['music row, zoom 2', `G.debug.zoom(2); G.debug.cam(38, 34)`],
  ];
  const rows = [];
  for (const [label, code] of cams) {
    await js(code);
    await wait(700);
    await js(`G.sound.resetStats()`);
    const on = await js(`G.debug.measure(6000)`);
    const st = await js(`G.debug.sound()`);
    const sc = await js(`(function () { var s = G.sound.scene(); return { rumble: s.rumble.map(function (r) { return +r.gain.toFixed(2); }), chain: s.chain.length, organ: s.organ.map(function (o) { return o.tune + ' ' + o.gain.toFixed(2); }), crowd: +s.crowd.toFixed(2), guests: Math.round(s.guests), trains: s.trains, water: +s.water.toFixed(2), wind: +s.wind.toFixed(2) }; })()`);
    const off = await js(`G.sound.renderMix(10, { scene: 'live', shots: [] })`);
    rows.push({ label, on, st, sc, off });
    console.log(`[perf] ${label}: scene ${JSON.stringify(sc)}`);
    console.log(`[perf]   persistent sources ${st.sound.persistent} (most ${st.sound.peakPersistent}, cap ${st.sound.cap}); scene pass ${st.sound.passMs} ms average, ${st.sound.passMaxMs} ms worst over ${st.sound.passes} passes = ${(st.sound.passMs * st.sound.passesPerSecond / 10).toFixed(3)} % of the main thread`);
    console.log(`[perf]   frames ${on.fps} fps, draw ${on.frameMs} ms, worst frame ${on.worstFrameMs} ms, sim ${on.tickMs} ms per tick`);
    console.log(`[perf]   offline: 10 s of this scene's persistent voices render in ${off.renderMs} ms = ${(off.load * 100).toFixed(2)} % of one core; ambience ${off.amb.peak}/${off.amb.rms}, music ${off.music.peak}/${off.music.rms}, output ${off.out.peak}/${off.out.rms}`);
    check(st.sound.peakPersistent <= st.sound.cap && !st.sound.broken, label + ': within the cap');
  }
  // One-shot pressure: several minutes of play compressed (8x speed) with every coaster dispatching.
  await js(`G.debug.zoom(0.5); G.debug.cam(48, 44); G.debug.speed(8)`);
  const a0 = await js(`G.audio.stats()`);
  await wait(15000);
  const a1 = await js(`G.audio.stats()`);
  await js(`G.debug.speed(1)`);
  console.log(`[perf] 15 s at 8x speed: ${a1.plays - a0.plays} one-shots played, ${a1.dropped - a0.dropped} dropped by the voice limit, ${a1.gapped - a0.gapped} skipped as repeats; most one-shot sources at once ${a1.peakShotWeight} of ${a1.maxShotWeight}`);
  check(a1.peakShotWeight <= a1.maxShotWeight, 'the one-shot limit held');

  // The same view with sound on and with sound muted (voices released): what does sound cost a frame?
  await js(`G.debug.zoom(0.5); G.debug.cam(48, 44)`);
  await wait(500);
  const withSound = await js(`G.debug.measure(5000)`);
  await js(`G.audio.setMuted(true)`);
  await wait(5000);
  const without = await js(`G.debug.measure(5000)`);
  const rel = await js(`G.sound.stats().persistent`);
  await js(`G.audio.setMuted(false)`);
  console.log(`[perf] same view, sound on: ${withSound.fps} fps (worst frame ${withSound.worstFrameMs} ms); muted, ${rel} persistent sources left: ${without.fps} fps (worst frame ${without.worstFrameMs} ms)`);
  // Worst case for the audio thread: every slot busy plus a steady stream of one-shots.
  const full = await js(`G.sound.renderMix(10, { scene: 'full' })`);
  console.log(`[perf] worst case offline: ${full.persistent} persistent sources and ${full.shots.count} one-shots (${full.shots.sources} sources) in 10 s render in ${full.renderMs} ms = ${(full.load * 100).toFixed(2)} % of one core; output peak ${full.out.peak}, rms ${full.out.rms}`);
  check((await js(`G.errors.count`)) === 0, 'no errors reported by the game');
  await api.shot('.tmp/audio/perf.png');
};
