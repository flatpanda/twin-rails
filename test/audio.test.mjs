// Audio: the core (src/84-audio.ui.js) and the sound module
// (src/92-sound.ui.js) run here on a fake WebAudio in the headless sim's
// context. Nothing can be heard, but everything that is logic can be
// checked: which sounds exist, that every sound builds a valid graph and
// starts no more sources than it declares, the voice limits, the tunes, the
// scene read from a real game, mute / pause, the money-out rule and that the
// sim is left alone. The audible side is checked in the browser by
// tools/audio-check.mjs.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadSim, SRC } from './harness.mjs';

/** A fake WebAudio that validates arguments the way a browser would and counts source nodes. */
export function fakeAudio() {
  const log = { contexts: [], badCalls: [] };
  const fin = (v, what) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError('non-finite ' + what + ': ' + v); };
  class Param {
    constructor(v) { this.value = v; this.n = 0; }
    setValueAtTime(v, t) { fin(v, 'value'); fin(t, 'time'); if (t < 0) throw new RangeError('negative time'); this.value = v; this.n++; return this; }
    linearRampToValueAtTime(v, t) { return this.setValueAtTime(v, t); }
    exponentialRampToValueAtTime(v, t) { if (!(Math.abs(v) > 0)) throw new RangeError('exponential ramp to zero'); return this.setValueAtTime(v, t); }
    setTargetAtTime(v, t, tc) { fin(tc, 'time constant'); if (tc < 0) throw new RangeError('negative time constant'); return this.setValueAtTime(v, t); }
    cancelScheduledValues(t) { fin(t, 'time'); return this; }
    cancelAndHoldAtTime(t) { fin(t, 'time'); return this; }
  }
  class Node {
    constructor(ctx) { this.context = ctx; this.outs = []; }
    connect(dest) { if (!(dest instanceof Node) && !(dest instanceof Param)) throw new TypeError('connect to a non-node'); this.outs.push(dest); return dest; }
    disconnect() { this.outs.length = 0; }
  }
  class Source extends Node {
    constructor(ctx) { super(ctx); this.started = false; this.stopAt = Infinity; ctx.sources.push(this); }
    start(when, offset) {
      if (this.started) throw new Error('InvalidStateError: started twice');
      if (when !== undefined) { fin(when, 'start time'); if (when < 0) throw new RangeError('negative start'); }
      if (offset !== undefined) { fin(offset, 'offset'); if (offset < 0) throw new RangeError('negative offset'); }
      this.started = true; this.context.startCount++;
    }
    stop(when) {
      if (!this.started) throw new Error('InvalidStateError: stop before start');
      if (when !== undefined) fin(when, 'stop time');
      this.stopAt = when === undefined ? this.context.currentTime : when;
    }
  }
  class Osc extends Source {
    constructor(ctx) { super(ctx); this.frequency = new Param(440); this.detune = new Param(0); this.type = 'sine'; }
    setPeriodicWave(w) { if (!w || !w.isWave) throw new TypeError('not a PeriodicWave'); this.type = 'custom'; }
  }
  class BufSrc extends Source {
    constructor(ctx) { super(ctx); this.playbackRate = new Param(1); this.loop = false; this._buffer = null; }
    set buffer(b) { if (!(b instanceof AudioBuffer)) throw new TypeError('not an AudioBuffer'); this._buffer = b; }
    get buffer() { return this._buffer; }
    start(when, offset) { if (!this._buffer) throw new Error('source without a buffer'); super.start(when, offset); }
  }
  class AudioBuffer {
    constructor(o) {
      if (!(o.length > 0) || !(o.sampleRate >= 3000)) throw new RangeError('bad buffer');
      this.length = o.length; this.sampleRate = o.sampleRate; this.numberOfChannels = o.numberOfChannels || 1;
      this.duration = o.length / o.sampleRate; this.data = [];
      for (let i = 0; i < this.numberOfChannels; i++) this.data.push(new Float32Array(o.length));
    }
    getChannelData(c) { return this.data[c]; }
  }
  class Ctx {
    constructor() {
      this.currentTime = 0; this.sampleRate = 48000; this.state = 'running'; this.baseLatency = 0.005;
      this.sources = []; this.startCount = 0; this.destination = new Node(this);
      log.contexts.push(this);
    }
    createGain() { const n = new Node(this); n.gain = new Param(1); return n; }
    createOscillator() { return new Osc(this); }
    createBufferSource() { return new BufSrc(this); }
    createBiquadFilter() { const n = new Node(this); n.frequency = new Param(350); n.Q = new Param(1); n.gain = new Param(0); n.type = 'lowpass'; return n; }
    createStereoPanner() { const n = new Node(this); n.pan = new Param(0); return n; }
    createDynamicsCompressor() { const n = new Node(this); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new Param(0); return n; }
    createWaveShaper() { const n = new Node(this); n.curve = null; return n; }
    createPeriodicWave(re, im) { if (re.length !== im.length || re.length < 2) throw new RangeError('bad wave'); return { isWave: true }; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    /** Source nodes that are started and not yet stopped at the current time. */
    live() { let n = 0; for (const s of this.sources) if (s.started && s.stopAt > this.currentTime) n++; return n; }
  }
  return { Ctx, AudioBuffer, log };
}

/** Isometric view stub: the engine's projection at rotation 0. */
export function fakeView(w, h) {
  return {
    w, h, zoom: 1, rot: 0, cam: { x: 0, y: 0, z: 0 },
    worldToScreen(x, y, z) {
      const k = this.zoom, c = this.cam, cx = (c.x - c.y) * 32, cy = (c.x + c.y) * 16 - c.z * 8;
      return { x: w / 2 + ((x - y) * 32 - cx) * k, y: h / 2 + ((x + y) * 16 - (z || 0) * 8 - cy) * k };
    },
  };
}

/** A fresh sim with the two audio files loaded on fakes. */
export function loadAudio() {
  const { G, context, errors } = loadSim({ quiet: true });
  const fa = fakeAudio(), listeners = {}, timers = [], inits = [], options = [], toolbar = [];
  const env = { G, fa, listeners, timers, inits, options, toolbar, now: 1000, errors, context };
  context.window = {
    AudioContext: fa.Ctx,
    addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
  };
  context.document = { hidden: false, addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); } };
  context.AudioBuffer = fa.AudioBuffer;
  context.setInterval = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  context.clearInterval = () => {};
  G.platform.now = () => env.now;
  G.ui = {
    onInit(fn) { inits.push(fn); }, addOption(o) { options.push(o); }, toolbar: { add(b) { toolbar.push(b); } },
    title: { visible: false },
  };
  env.view = fakeView(1280, 720);
  G.render = { main: env.view };
  for (const f of ['84-audio.ui.js', '92-sound.ui.js']) {
    vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), context, { filename: 'src/' + f });
  }
  for (const fn of inits) fn();
  /** The first user gesture: builds the graph. */
  env.gesture = () => { for (const fn of listeners.pointerdown || []) fn({}); return fa.log.contexts[fa.log.contexts.length - 1]; };
  /** Advance wall and audio time and run the timers that are due (the scene pass and the core's policy). */
  env.run = (seconds, ctx) => {
    const steps = Math.round(seconds * 10);
    for (let i = 0; i < steps; i++) {
      env.now += 100;
      if (ctx && ctx.state === 'running') ctx.currentTime += 0.1;
      for (const tm of timers) tm.fn();
    }
  };
  return env;
}

const REQUIRED = ['build', 'remove', 'cash', 'ui.click', 'ui.error', 'ui.news', 'terrain.dig', 'terrain.splash', 'ride.start',
  'ride.breakdown', 'ride.fixed', 'ride.crash', 'research.done', 'award.won', 'award.lost', 'obj.won', 'obj.lost', 'weather.thunder', 'money.out'];

export default async function (G0, t) {
  // ------------------------------------------------ load, nothing before a gesture
  let env = loadAudio(), G = env.G, A = G.audio, S = G.sound;
  t.eq(env.errors.length, 0, 'sim loads');
  t.ok(A && S, 'G.audio and G.sound exist');
  t.eq(env.fa.log.contexts.length, 0, 'no AudioContext before a gesture');
  t.eq(A.stats().state, 'none');
  t.eq(A.play('build'), false, 'nothing plays before a gesture');
  t.ok(env.toolbar.some((b) => b.id === 'sound'), 'toolbar button');
  t.deepEq(env.options.map((o) => o.id), ['audio.sfx', 'audio.amb', 'audio.music', 'audio.mute'], 'mixer rows in the option registry');
  t.ok(env.options.every((o) => o.order > 30 && o.order < 60), 'the rows sort right below the master slider');

  // ------------------------------------------------ the effects set
  for (const name of REQUIRED) {
    t.ok(A.has(name), 'sound ' + name + ' is registered');
    const info = A.info(name);
    t.ok(info.weight >= 1 && info.dur > 0 && info.minGap > 0, name + ' declares weight and length');
  }
  for (const name of ['scream', 'ride.splash', 'bird', 'train.whistle', 'ride.brake', 'guest.sick', 'shop.sale', 'shop.flush']) t.eq(A.info(name).bus, 'amb', name + ' is ambience');
  t.ok(A.info('ride.crash').priority && A.info('obj.won').priority && A.info('obj.lost').priority, 'the big moments are never dropped');
  // Every sound builds a valid graph on a fresh context and starts no more sources than it declares.
  for (const name of A.names()) {
    for (let k = 0; k < 12; k++) {
      const ctx = new env.fa.Ctx(), dest = ctx.createGain(), info = A.info(name);
      t.ok(A.render(name, ctx, dest, 0.5, { gain: 0.3 + (k % 4) * 0.2, n: 1 + (k % 3), kind: k % 5 }), name + ' renders');
      t.ok(ctx.startCount >= 1, name + ' starts a source');
      t.ok(ctx.startCount <= info.weight, name + ' starts ' + ctx.startCount + ' sources but declares ' + info.weight);
      let end = 0;
      for (const s of ctx.sources) { t.ok(s.started && s.stopAt < Infinity, name + ': every source is stopped'); end = Math.max(end, s.stopAt); }
      t.ok(end - 0.5 <= info.dur + 0.75, name + ' rings ' + (end - 0.5).toFixed(2) + ' s but declares ' + info.dur);
    }
  }

  // ------------------------------------------------ tunes: at least four, well formed, in key
  const tunes = S.tunes();
  t.ok(tunes.length >= 4, 'at least four tunes: ' + tunes.length);
  const PCS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  for (const info of tunes) {
    const tu = S.TUNES[info.id];
    t.eq(tu.melBeats, tu.total, info.id + ': melody and chords have the same length');
    tu.barBeats.forEach((b, i) => t.near(b, tu.meter, 1e-9, info.id + ' bar ' + (i + 1)));
    t.eq(tu.barBeats.length, tu.bars, info.id + ': one melody bar per chord');
    t.ok(info.seconds > 12 && info.seconds < 60, info.id + ' lasts ' + info.seconds + ' s');
    let onChord = 0, all = 0, last = -1;
    for (const e of tu.ev) {
      t.ok(e.b >= last, 'events sorted'); last = e.b;
      t.ok(e.f > 60 && e.f < 2200 && e.d > 0, info.id + ': note in range');
      if (e.v !== 0) continue;
      t.ok(e.m >= 55 && e.m <= 96, info.id + ': melody note ' + e.m + ' in the organ range');
      const bar = Math.min(tu.bars - 1, Math.floor(e.b / tu.meter)), halves = tu.chords[bar].split('/');
      const sym = halves[Math.min(halves.length - 1, Math.floor((e.b - bar * tu.meter) / tu.meter * halves.length))];
      const m = /^([A-G])([#b]?)(m7|dim|m|7)?$/.exec(sym), q = m[3] || '';
      const root = (PCS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + tu.tr + 120) % 12;
      const tones = [0, q === 'm' || q === 'm7' || q === 'dim' ? 3 : 4, q === 'dim' ? 6 : 7].concat(q === '7' || q === 'm7' ? [10] : []).map((x) => (root + x) % 12);
      all += e.d;
      if (tones.includes(e.m % 12)) onChord += e.d;
    }
    t.ok(onChord / all >= 0.7, info.id + ': ' + Math.round(onChord / all * 100) + '% of the melody sits on chord tones');
  }
  // No two tunes share their opening (a copy-paste slip would): compare interval sequences.
  const openings = tunes.map((info) => S.TUNES[info.id].ev.filter((e) => e.v === 0).slice(0, 10).map((e, i, a) => (i ? e.m - a[i - 1].m : 0) + ':' + e.d).join(' '));
  t.eq(new Set(openings).size, openings.length, 'every tune opens differently');
  for (const type of Object.keys(S.rideMusic)) {
    const m = S.rideMusic[type];
    t.ok(G.rides.type(type) && G.rides.type(type).kind === 'flat', type + ' is a flat ride type');
    t.ok(S.PRESETS[m.preset], type + ': preset');
    m.tunes.forEach((id) => t.ok(S.TUNES[id], type + ': tune ' + id));
  }
  t.ok(new Set(Object.values(S.rideMusic).flatMap((m) => m.tunes)).size >= 4, 'ride music uses at least four tunes');
  t.eq(S.musicOf({ type: 'carousel', id: 4 }).tune, 'ponies'); t.eq(S.musicOf({ type: 'carousel', id: 5 }).tune, 'brassRing');
  t.eq(S.musicOf({ type: 'maze', id: 5 }), null);

  // ------------------------------------------------ first gesture: the graph
  G.newGame({ seed: 5, mapSize: 64, generator: G.mapgen.flat, noMoney: true });
  G.rides.autoService = true;
  const made = env.fa.log.contexts.length, ctx = env.gesture();
  t.eq(env.fa.log.contexts.length, made + 1, 'the first gesture creates the context');
  t.eq(A.stats().state, 'running');
  t.ok(A.bus('sfx') && A.bus('amb') && A.bus('music'), 'three buses');
  env.gesture(); t.eq(env.fa.log.contexts.length, made + 1, 'only one context');
  t.eq(env.timers.length, 2, 'the policy timer and the scene pass');
  t.ok(S.stats().started);
  t.eq(S.CAP, 30, 'persistent voice cap');

  // ------------------------------------------------ one-shot voice limit
  let played = 0;
  const p0 = A.stats().plays;
  for (let i = 0; i < 40; i++) { env.now += 60; if (A.play('build')) played++; }
  t.ok(played >= 5 && played <= Math.floor(A.MAX_SHOT_WEIGHT / A.info('build').weight), 'voice limit holds: ' + played + ' of 40 builds');
  t.ok(A.stats().shotWeight <= A.MAX_SHOT_WEIGHT, 'weight ' + A.stats().shotWeight);
  t.ok(A.stats().dropped > 0, 'the rest was dropped');
  t.ok(A.play('ride.crash'), 'a priority sound still plays at the limit');
  env.now += 5000;
  t.ok(A.play('obj.won'), 'and so does the fanfare of a won scenario on top of it');
  t.ok(A.info('ride.crash').weight + A.info('obj.won').weight <= A.MAX_PRIORITY_WEIGHT, 'the priority pool holds a crash and a fanfare');
  t.ok(A.stats().shotWeight <= A.MAX_SHOT_WEIGHT && A.stats().priorityWeight <= A.MAX_PRIORITY_WEIGHT);
  t.ok(ctx.live() <= A.MAX_SHOT_WEIGHT + A.MAX_PRIORITY_WEIGHT, 'sources alive: ' + ctx.live());
  env.run(4, ctx);
  t.eq(A.stats().shotWeight + A.stats().priorityWeight, 0, 'all rung out');
  t.eq(ctx.live(), S.stats().persistent, 'only persistent voices are left');
  t.ok(A.play('ui.click') && !A.play('ui.click'), 'the gap rule drops an immediate repeat');
  t.ok(A.stats().plays > p0);

  // ------------------------------------------------ the scene of a real park
  const M = G.map, R = G.rides, T = G.track, U = { free: true, unlocked: true };
  const car = R.get(R.build({ type: 'carousel', x: 30, y: 30, dir: 0 }, U).id);
  R.placeHut({ id: car.id, role: 'entrance', x: 29, y: 31 }); R.placeHut({ id: car.id, role: 'exit', x: 33, y: 31 });
  t.ok(R.setStatus({ id: car.id, status: 'open' }).ok, 'carousel open');
  const co = R.get(T.placeDesign({ design: 'pebbleRun', x: 10, y: 44, dir: 1 }, U).id);
  t.ok(R.setStatus({ id: co.id, status: 'testing' }).ok, 'coaster testing');
  for (let x = 20; x < 44; x++) G.paths.place({ x, y: 36, style: 'tarmac' }, U);
  G.scenery.place({ id: 'fountain.jet', x: 31, y: 34 }, U);
  for (let i = 0; i < 12; i++) G.scenery.place({ id: 'tree.oak', x: 50 + (i % 4), y: 50 + Math.floor(i / 4) }, U);
  const before = JSON.stringify(G.state.rng);
  env.now += 2000;                      // (the scenery scan is at most every 1.5 s)
  G.debug.guests(60);
  const rngAfterGuests = JSON.stringify(G.state.rng);
  t.ne(before, rngAfterGuests);
  const view = env.view;
  view.cam = { x: 31.5, y: 31.5, z: M.surfaceZ(31.5, 31.5) };
  let sc = S.analyse(view, 0.1);
  t.ok(sc.crowd > 0.1 && sc.guests > 5, 'guests in view murmur: ' + sc.crowd.toFixed(2));
  t.eq(sc.organ.length, 1); t.eq(sc.organ[0].key, car.id); t.eq(sc.organ[0].tune, S.musicOf(car).tune, 'the carousel plays its tune');
  t.ok(sc.organ[0].gain > 0.8, 'at full level in the middle of the view');
  t.ok(sc.water > 0.3 && sc.waterTone > 0.9, 'the fountain is heard');
  t.eq(JSON.stringify(G.state.rng), rngAfterGuests, 'the scene pass does not touch the sim RNG');
  // a flat ride in motion is heard working
  let moving = null;
  R.setStatus({ id: car.id, status: 'testing' });          // (nobody can reach it here: a test run turns it empty)
  for (let i = 0; i < 900 && !moving; i++) { G.sim.step(1); if (car.ph === 'run') moving = S.analyse(view, 0.1); }
  t.ok(moving && moving.machine && moving.machine.gain > 0.1 && moving.machine.tone > 100 && moving.machine.rate === 0, 'the turning carousel hums: ' + JSON.stringify(moving && moving.machine));
  t.eq(moving.organ.length, 0, 'but a test run plays no music');
  t.eq(moving.shots.filter((s) => s.name === 'scream').length, 0, 'and nobody screams on a carousel');
  R.setStatus({ id: car.id, status: 'open' });
  // zoomed out: the same things, quieter
  view.zoom = 0.25;
  const far = S.analyse(view, 0.1);
  t.ok(far.organ[0].gain < sc.organ[0].gain * 0.5 && far.zoomGain === 0.4, 'zoomed out is quieter');
  t.ok(far.wind > sc.wind, 'more wind from high up');
  view.zoom = 1;
  // far away: nothing
  view.cam = { x: 62, y: 2, z: 0 };
  let none = S.analyse(view, 0.1);
  t.eq(none.organ.length, 0); t.eq(none.crowd, 0); t.eq(none.water, 0); t.eq(none.rumble.length, 0, 'out of earshot');
  // a closed or broken ride is silent
  view.cam = { x: 31.5, y: 31.5, z: 0 };
  R.setStatus({ id: car.id, status: 'closed' });
  t.eq(S.analyse(view, 0.1).organ.length, 0, 'a closed ride plays no music');
  R.setStatus({ id: car.id, status: 'open' });
  // trees: birds where it is green and quiet
  view.cam = { x: 52, y: 51, z: 0 };
  sc = S.analyse(view, 0.1);
  t.ok(sc.green > 0.5 && sc.birds > 0.1, 'birds in the green corner: ' + sc.birds.toFixed(2));
  G.weather.setFixed('storm'); G.sim.step(6);
  sc = S.analyse(view, 0.1);
  t.ok(sc.rain > 0.5 && sc.wind > 0.7 && sc.birds === 0, 'storm: rain and wind, no birds');
  G.weather.setFixed('sunny'); G.sim.step(6);
  t.eq(S.analyse(view, 0.1).rain, 0);
  // the coaster: chain on the lift, rumble at speed
  let sawChain = false, sawRumble = 0, sawFast = 0;
  for (let i = 0; i < 2400 && !(sawChain && sawFast > 5); i++) {
    G.sim.step(1);
    if (i % 3) continue;
    const tr = co.tk.trains[0], rt = T.rt(co), ps = G.trains.pose(rt, tr.s, {});
    view.cam = { x: ps.x, y: ps.y, z: ps.z };
    sc = S.analyse(view, 0.1);
    if (sc.chain.length) { sawChain = true; t.ok(sc.chain[0].rate >= 0.7 && sc.chain[0].rate <= 1.4); }
    if (sc.rumble.length) { sawRumble++; if (sc.rumble[0].v > 7) { sawFast++; t.ok(sc.rumble[0].gain > 0.12, 'a fast train is loud: ' + sc.rumble[0].gain); } }
    t.ok(sc.rumble.length <= 3 && sc.chain.length <= 2 && sc.organ.length <= 2, 'candidates fit the slots');
  }
  t.ok(sawChain, 'chain lift heard'); t.ok(sawFast > 5 && sawRumble > 30, 'train rumble heard: ' + sawFast + ' / ' + sawRumble);
  // riders scream on the drop: put two guests' ids on the train (no ride protocol involved: only the scene reads them)
  let screams = 0;
  for (let i = 0; i < 2400 && !screams; i++) {
    G.sim.step(1);
    const tr = co.tk.trains[0];
    if (tr.st !== 'run') continue;
    const saved = tr.n; tr.n = [1, 2, 3];
    const ps = G.trains.pose(T.rt(co), tr.s, {});
    view.cam = { x: ps.x, y: ps.y, z: ps.z };
    env.now += 33;
    sc = S.analyse(view, 0.033);
    tr.n = saved;
    screams += sc.shots.filter((s) => s.name === 'scream').length;
  }
  t.ok(screams > 0, 'riders scream on a drop');
  // the miniature railway whistles as it pulls out; a coaster hisses into its brakes
  const rail = R.get(T.placeDesign({ design: 'parkLine', x: 40, y: 6, dir: 1 }, U).id);
  t.ok(R.setStatus({ id: rail.id, status: 'testing' }).ok, 'railway testing');
  let whistles = 0, hisses = 0;
  for (let i = 0; i < 1500; i++) {
    G.sim.step(1);
    env.now += 33;
    for (const ride of [rail, co]) {
      const tr = ride.tk.trains[0], ps = G.trains.pose(T.rt(ride), tr.s, {});
      view.cam = { x: ps.x, y: ps.y, z: ps.z };
      sc = S.analyse(view, 0.033);
      whistles += sc.shots.filter((s) => s.name === 'train.whistle').length;
      hisses += sc.shots.filter((s) => s.name === 'ride.brake').length;
    }
  }
  t.ok(whistles >= 1 && whistles <= 12, 'the engine whistles when it leaves the station: ' + whistles);
  t.ok(hisses >= 1, 'the coaster hisses into its brake run: ' + hisses);

  // a stall in earshot rings up its sales (read from its customer count), a restroom flushes
  const stall = R.get(R.build({ type: 'burgerBar', x: 28, y: 37, dir: 0 }, U).id), loo = R.get(R.build({ type: 'restroom', x: 30, y: 37, dir: 0 }, U).id);
  view.cam = { x: 29.5, y: 36.5, z: 0 };
  S.analyse(view, 0.1);
  t.eq(S.analyse(view, 0.1).shots.length, 0, 'no sale, no sound');
  R.bookSale(stall, 0, 1); R.bookSale(loo, 0, 1);
  t.deepEq(S.analyse(view, 0.1).shots.map((s) => s.name).sort(), ['shop.flush', 'shop.sale'], 'a sale and a flush');
  t.eq(S.analyse(view, 0.1).shots.length, 0, 'once each');
  view.cam = { x: 62, y: 2, z: 0 };
  R.bookSale(stall, 0, 1);
  t.eq(S.analyse(view, 0.1).shots.length, 0, 'not from out of earshot');

  // ------------------------------------------------ the rig: slots, cap, release
  view.cam = { x: 31.5, y: 31.5, z: 0 };
  env.run(1, ctx);
  let st = S.stats();
  t.ok(st.persistent > 0 && st.persistent <= S.CAP, 'persistent sources ' + st.persistent);
  t.ok(st.organs.length === 1 && st.crowd > 0, 'the pass sees the carousel and the crowd');
  // a full scene on the rig itself
  const rig = new S._Rig(ctx, A.bus('amb'), A.bus('music'), false), P = S.PROFILES;
  const full = (n) => ({
    zoom: 1, zoomGain: 1, close: 0.7, crowd: 1, crowdPan: 0, rain: 1, wind: 1, water: 1, waterPan: 0, waterTone: 1,
    machine: { gain: 1, pan: 0, tone: 400 + n, rate: n % 20 ? 0.8 : 0 },
    rumble: [0, 1, 2].map((i) => ({ key: n + i, gain: 1, pan: 0, v: 20, prof: P.steel })),
    chain: [0, 1].map((i) => ({ key: n + i, gain: 1, pan: 0, rate: 1 })),
    organ: [{ key: n, gain: 1, pan: 0, tune: 'ponies', preset: 'band' }, { key: n + 1, gain: 1, pan: 0, tune: 'rag', preset: 'reed' }], shots: [],
  });
  for (let k = 0; k < 60; k++) {           // slots change hands every few passes
    ctx.currentTime += 0.1;
    rig.apply(full(Math.floor(k / 7) * 10), ctx.currentTime, 0.1);
    t.ok(rig.live <= S.CAP, 'never above the cap: ' + rig.live);
  }
  t.eq(rig.peak, S.CAP, 'a full scene uses every slot: ' + rig.peak);
  const quiet = { zoom: 1, zoomGain: 1, close: 0.7, crowd: 0, crowdPan: 0, rain: 0, wind: 0, water: 0, waterPan: 0, waterTone: 1, rumble: [], chain: [], organ: [], shots: [] };
  for (let k = 0; k < 50; k++) { ctx.currentTime += 0.1; rig.apply(quiet, ctx.currentTime, 0.1); }
  t.eq(rig.live, 0, 'silent voices give their nodes back');
  rig.dispose();

  // ------------------------------------------------ muted means silent
  A.setMuted(true);
  t.eq(A.stats().goals.master, 0, 'master gain goes to zero');
  t.eq(A.play('build'), false, 'no one-shots while muted');
  t.eq(A.level('amb'), 0); t.eq(A.level('music'), 0); t.eq(A.level('sfx'), 0);
  env.run(5, ctx);
  t.eq(S.stats().persistent, 0, 'muted: the persistent voices are released');
  A.setMuted(false);
  t.eq(A.stats().goals.master, A.mix().master);
  env.run(0.5, ctx);
  t.ok(S.stats().persistent > 0, 'and come back');
  // one bus off: its voices rest, the other bus plays on
  A.set('music', 0);
  env.run(5, ctx);
  st = S.stats();
  t.eq(st.organs.length, 0, 'music off: no organ'); t.ok(st.persistent > 0 && st.crowd > 0, 'ambience still there');
  A.set('music', 0.6);
  // saved with the UI settings
  const saved = JSON.parse(G.platform.storage.get('skyrail.audio'));
  t.deepEq(saved, { master: 0.5, sfx: 0.9, amb: 0.7, music: 0.6, muted: false });

  // ------------------------------------------------ pause: world silent, context suspended after the fade
  env.run(0.5, ctx);
  G.sim.setSpeed(0);
  t.eq(A.stats().goals.world, 0, 'paused: the world bus goes to zero');
  t.eq(A.worldActive(), false); t.eq(A.level('amb'), 0); t.eq(A.play('scream'), false, 'no ambience one-shots while paused');
  t.eq(ctx.state, 'running', 'the context keeps running for the fade');
  const passes = S.stats().passes;
  env.run(1, ctx);
  t.eq(ctx.state, 'suspended', 'then it is suspended');
  t.eq(S.stats().passes, passes, 'no scene pass while paused');
  t.ok(A.play('ui.click'), 'interface sounds still play while paused');
  t.eq(ctx.state, 'running');
  env.run(1.5, ctx);
  t.eq(ctx.state, 'suspended');
  G.sim.setSpeed(1);
  t.eq(ctx.state, 'running'); t.eq(A.stats().goals.world, 1, 'running again');
  // hidden tab: everything stops
  const vis = env.listeners.visibilitychange;
  t.ok(vis && vis.length, 'listens for visibility');
  env.context.document.hidden = true; vis.forEach((fn) => fn());
  t.eq(ctx.state, 'suspended', 'a hidden tab suspends the context');
  t.eq(A.play('build'), false); t.eq(A.level('sfx'), 0); t.eq(A.worldActive(), false);
  env.context.document.hidden = false; vis.forEach((fn) => fn());
  t.eq(ctx.state, 'running', 'and wakes it when shown again');
  t.eq(await S.renderMix(1), null, 'no offline context here: renderMix resolves null');

  // ------------------------------------------------ money out, cash in
  const heard = [];
  G.events.on('sfx', (name, where) => heard.push(name + (where ? '@' : '')));
  const act = (cost, fn) => { if (fn) fn(); G.events.emit('money', -cost, 'wages', { x: 1, y: 1 }); G.events.emit('action', 'x', {}, { ok: true, cost }); };
  heard.length = 0; act(5000);
  t.deepEq(heard, ['money.out@'], 'paying through an action that made no sound');
  heard.length = 0; act(5000, () => G.sfx('build', { x: 1, y: 1 }));
  t.deepEq(heard, ['build@'], 'a building sound is enough');
  heard.length = 0; G.events.emit('money', -300, 'wages', null); G.events.emit('money', -200, 'running', null); G.events.emit('money', -50, 'stock', null);
  env.now += 500; G.events.emit('action', 'rides.setPrice', {}, { ok: true, cost: 0 });
  t.deepEq(heard, [], 'daily bills are silent');
  heard.length = 0; G.events.emit('money', -900, 'interest', null);
  t.deepEq(heard, ['money.out'], 'the monthly interest is heard');
  heard.length = 0; G.events.emit('money', 700, 'admission', { x: 3, y: 3 }); G.events.emit('money', 300, 'rides', null);
  t.deepEq(heard, ['cash.in@'], 'a ticket at the gate');
  heard.length = 0; G.events.emit('loanChanged', 100000); G.events.emit('loanChanged', 200000); G.events.emit('loanChanged', 150000);
  t.deepEq(heard.slice(-2), ['cash', 'money.out'], 'borrowing and repaying');

  // ------------------------------------------------ a game being built makes no sound
  const plays = A.stats().plays;
  env.now += 5000;
  G.newGame({ seed: 6, mapSize: 48, generator: G.mapgen.flat, noMoney: true, scenario: { setup() { for (let i = 0; i < 5; i++) G.sfx('build'); } } });
  t.eq(A.stats().plays, plays, 'setup actions are not heard');
  env.now += 100;
  G.sfx('build');
  t.eq(A.stats().plays, plays + 1, 'the next one is');

  // ------------------------------------------------ a title screen plays its own tune
  G.ui.title.visible = true;
  G.newGame({ seed: 5, mapSize: 64, generator: G.mapgen.flat, noMoney: true });
  sc = S.analyse(view, 0.1);
  t.eq(sc.organ.length, 1); t.eq(sc.organ[0].tune, 'march', 'title tune');
  // ... also over a game that stands still behind it ("back to title"): a
  // title screen is not a paused game. The frozen park makes no noise.
  G.debug.guests && G.debug.guests(40);
  G.sim.setSpeed(0);
  G.events.emit('titleShown');
  t.eq(A.stats().paused, false, 'the pause rule does not apply to the title screen');
  t.ok(A.level('music') > 0 && A.level('amb') > 0, 'the world buses stay open');
  if (A.stats().goals) t.eq(A.stats().goals.world, 1);
  sc = S.analyse(view, 0.1);
  t.deepEq(sc.organ.map((o) => o.tune), ['march'], 'the title tune over a game left for the title');
  t.deepEq([sc.crowd, sc.water, sc.wind, sc.rain, sc.rumble.length, sc.chain.length, sc.shots.length, sc.machine], [0, 0, 0, 0, 0, 0, 0, null], 'and nothing of the park that stands still');
  // ... and falls silent when the title leaves: for a game that stays paused at once,
  G.ui.title.visible = false;
  G.events.emit('titleHidden');
  t.eq(A.stats().paused, true); t.eq(A.level('music'), 0, 'paused game behind no title: silent');
  if (A.stats().goals) t.eq(A.stats().goals.world, 0);
  // for a game that runs because the tune is no longer in the scene.
  G.sim.setSpeed(1);
  sc = S.analyse(view, 0.1);
  t.ok(sc.organ.every((o) => o.key !== 'title'), 'no title tune in a running game');

  // ------------------------------------------------ old single-volume setting is still read
  env = loadAudio(); G = env.G;
  G.platform.storage.remove('skyrail.audio'); G.platform.storage.set('skyrail.volume', '0');
  for (const fn of env.inits) fn();
  t.eq(G.audio.muted(), true, 'an old volume of 0 means muted');
  G.platform.storage.set('skyrail.audio', JSON.stringify({ master: 0.8, sfx: 0.2, amb: 2, music: 'x', muted: false }));
  for (const fn of env.inits) fn();
  t.deepEq(G.audio.mix(), { master: 0.8, sfx: 0.2, amb: 1, music: 0.6, muted: false }, 'saved values are clamped, bad ones ignored');
}
