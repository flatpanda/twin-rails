// 84-audio.ui.js -- WebAudio core (G.audio): the mixer graph, the registry of
// synthesised one-shot sounds played for G.sfx(name, where), voice limits
// and the start / pause policy. The sounds, the ambience and the music live
// in 92-sound.ui.js; any UI file may register more. UI LAYER.
//
//   sfx bus ------------------+
//   amb bus ---+              +--> master --> limiter --> guard --> destination
//   music bus -+--> world ----+
//
// master = master volume (0 while muted); world = 0 while the game is paused
// (the title screen is no paused game: its tune plays whatever stands behind it).
// limiter = a compressor that holds loud passages down; guard = a soft
// clipper that is a straight wire below 0.7 and never lets a peak past 0.98.
// Nothing here makes a sound before the first user gesture: the AudioContext
// does not exist until then. Reference: docs/api-audio.md.
(function () {
  'use strict';
  var G = globalThis.G;

  var KEY = 'skyrail.audio', OLD_KEY = 'skyrail.volume';
  var BUSES = ['sfx', 'amb', 'music'];
  var MAX_SHOT_WEIGHT = 28;     // source nodes of one-shot sounds alive at once
  var MAX_PRIORITY_WEIGHT = 32; // a pool of their own for the few sounds that must not be dropped
  var IDLE_GRACE = 0.5;         // s: a paused game suspends the context this long after the last sound

  var ctx = null, nodes = null, sounds = {}, lastPlayed = {}, shots = [], startHooks = [];
  var hidden = false, busyUntil = 0, timer = 0, loading = 0, failed = false;
  var LOADING_MAX = 5000;       // ms: a game that takes longer to build than this may be heard building
  var WORLD_FADE = 0.3;         // s: the world bus fades in and out over this time
  var PAUSE_FADE = 0.45;        // s: a paused game keeps the context running this long, for that fade
  var mix = { master: 0.5, sfx: 0.9, amb: 0.7, music: 0.6, muted: false };
  var counters = { plays: 0, dropped: 0, gapped: 0, peak: 0 };
  var noiseBufs = {};

  function clamp01(v) { v = +v; return v > 1 ? 1 : v > 0 ? v : 0; }
  // The pause rule silences the world of a game the player has stopped. The
  // title screen is not that: a game left through "back to title" stands
  // still behind it, but the title has a tune of its own to play.
  function titleUp() { return !!(G.ui && G.ui.title && G.ui.title.visible); }
  function paused() { return !!(G.sim && G.sim.speed === 0) && !titleUp(); }
  function nowMs() { return G.platform.now(); }

  function save() {
    G.platform.storage.set(KEY, JSON.stringify({ master: mix.master, sfx: mix.sfx, amb: mix.amb, music: mix.music, muted: mix.muted }));
  }
  function load() {
    var st = G.platform.storage, raw = st.get(KEY), o = null;
    if (raw) { try { o = JSON.parse(raw); } catch (e) { o = null; } }
    if (o && typeof o === 'object') {
      ['master', 'sfx', 'amb', 'music'].forEach(function (k) { if (typeof o[k] === 'number' && !isNaN(o[k])) mix[k] = clamp01(o[k]); });
      mix.muted = !!o.muted;
    } else {
      // Settings of the earlier single volume: 0 meant "sound off".
      var v = parseFloat(st.get(OLD_KEY));
      if (!isNaN(v)) { if (v <= 0) mix.muted = true; else mix.master = clamp01(v); }
    }
    A.volume = mix.master;
  }
  /** Push the mixer values into the gain nodes (short ramps, no clicks). */
  function applyGains() {
    if (!ctx) return;
    var t = ctx.currentTime;
    ramp('master', mix.muted ? 0 : mix.master, t, 0.03);
    ramp('sfx', mix.sfx, t, 0.03);
    ramp('amb', mix.amb, t, 0.03);
    ramp('music', mix.music, t, 0.03);
    // The world bus must be at exactly zero before a paused game suspends
    // the context (what is left would leak into the next click): a straight
    // line, started once per change. Where the line stands is worked out
    // here: not every browser shows a running ramp in param.value.
    var w = nodes.world.gain, goal = paused() ? 0 : 1;
    if (world.goal !== goal) {
      var k = world.t0 < 0 ? 1 : (t - world.t0) / WORLD_FADE, from = world.from + (world.goal - world.from) * (k < 0 ? 0 : k > 1 ? 1 : k);
      w.cancelScheduledValues(t);
      w.setValueAtTime(from, t);
      w.linearRampToValueAtTime(goal, t + WORLD_FADE);
      world.from = from; world.t0 = t; world.goal = goal;
    }
  }
  // Where each bus is heading. Kept here and not as a field on the
  // AudioParam: WebKit collects the script wrapper of a param nobody holds
  // and hands out a new one, without the field, at the next `node.gain`.
  var goals = {}, world = { from: 1, t0: -1, goal: 1 };
  function ramp(bus, v, t, tc) {
    var param = nodes[bus].gain;
    param.cancelScheduledValues(t);
    param.setTargetAtTime(v, t, tc);
    goals[bus] = v;
  }
  function changed() {
    applyGains();
    save();
    policy();
    G.events.emit('volume', mix.muted ? 0 : mix.master);
    G.events.emit('audioMix', A.mix());
  }

  /**
   * Run or suspend the context. It runs while the tab is visible and the
   * game is running; a paused game keeps it alive only while a one-shot
   * sound (a click, a build) is still ringing.
   */
  function policy() {
    if (!ctx) return;
    var want = !hidden && (!paused() || busyUntil > nowMs()), p = null;
    // (A browser may refuse to resume until the page has seen a real
    // activation, e.g. the end of the first touch; the timer asks again.)
    try {
      if (want && ctx.state === 'suspended') p = ctx.resume();
      else if (!want && ctx.state === 'running') p = ctx.suspend();
    } catch (e) { p = null; }
    if (p && p.catch) p.catch(function () { /* asked again by the timer */ });
  }

  // Soft clipper: identity up to GUARD_KNEE, then a smooth bend that tends to
  // GUARD_CEIL. The curve covers inputs up to +-GUARD_RANGE (the shaper is fed
  // through a pad of 1 / GUARD_RANGE, since a curve only spans -1..1).
  var GUARD_KNEE = 0.7, GUARD_CEIL = 0.98, GUARD_RANGE = 4, guardData = null;
  function guardCurve() {
    if (guardData) return guardData;
    var n = 4097, c = new Float32Array(n), span = GUARD_CEIL - GUARD_KNEE;
    for (var i = 0; i < n; i++) {
      var x = (i / (n - 1) * 2 - 1) * GUARD_RANGE, a = x < 0 ? -x : x;
      var y = a <= GUARD_KNEE ? a : GUARD_KNEE + span * tanh((a - GUARD_KNEE) / span);
      c[i] = x < 0 ? -y : y;
    }
    return (guardData = c);
  }
  function tanh(v) { var e = Math.exp(2 * v); return (e - 1) / (e + 1); }
  /**
   * The bus graph on any BaseAudioContext (the live one, or an offline one
   * for measurements): {sfx, amb, music, world, master, limiter, pad,
   * guard}. `to` is where the guard goes (default: the context's destination).
   */
  function graph(ac, m, to) {
    var n = {};
    n.master = ac.createGain();
    n.limiter = ac.createDynamicsCompressor();
    n.limiter.threshold.value = -9; n.limiter.knee.value = 8; n.limiter.ratio.value = 12;
    n.limiter.attack.value = 0.004; n.limiter.release.value = 0.18;
    n.world = ac.createGain();
    n.sfx = ac.createGain(); n.amb = ac.createGain(); n.music = ac.createGain();
    n.sfx.connect(n.master);
    n.amb.connect(n.world); n.music.connect(n.world); n.world.connect(n.master);
    // The compressor reacts in a few milliseconds; what gets past it in that
    // time (and whatever a fully opened mixer adds) is rounded off here.
    n.pad = ac.createGain(); n.pad.gain.value = 1 / GUARD_RANGE;
    n.guard = ac.createWaveShaper(); n.guard.curve = guardCurve();
    n.master.connect(n.limiter); n.limiter.connect(n.pad); n.pad.connect(n.guard); n.guard.connect(to || ac.destination);
    n.master.gain.value = m.muted ? 0 : m.master;
    n.sfx.gain.value = m.sfx; n.amb.gain.value = m.amb; n.music.gain.value = m.music;
    return n;
  }
  function build(AC) {
    ctx = new AC();
    nodes = graph(ctx, mix);
    goals = { master: nodes.master.gain.value, sfx: mix.sfx, amb: mix.amb, music: mix.music };
    nodes.world.gain.value = paused() ? 0 : 1;
    world = { from: nodes.world.gain.value, t0: -1, goal: nodes.world.gain.value };
  }
  function ensure() {
    if (ctx) { policy(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || failed) return;
    // A browser that cannot build the graph gets no sound; say so once.
    try { build(AC); } catch (e) { ctx = null; nodes = null; failed = true; G.reportError(e, 'audio:graph'); return; }
    hidden = !!document.hidden;
    if (!timer) timer = setInterval(policy, 250);
    policy();
    for (var i = 0; i < startHooks.length; i++) {
      try { startHooks[i](ctx); } catch (e2) { G.reportError(e2, 'audio:start'); }
    }
    G.events.emit('audioStarted');
  }

  // Attack, optional hold, exponential fall to nothing at t + o.dur.
  function envelope(param, t, o, attack) {
    var peak = Math.max(0.0002, o.gain === undefined ? 0.2 : o.gain), a = o.attack || attack;
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(peak, t + a);
    if (o.hold > 0 && a + o.hold < o.dur) param.setValueAtTime(peak, t + a + o.hold);
    param.exponentialRampToValueAtTime(0.0001, t + o.dur);
  }

  var A = G.audio = {
    /** Master volume 0..1 (kept for older callers; use mix() / set()). */
    volume: 0.5,
    BUSES: BUSES,
    MAX_SHOT_WEIGHT: MAX_SHOT_WEIGHT,
    MAX_PRIORITY_WEIGHT: MAX_PRIORITY_WEIGHT,
    /** The AudioContext, created by the first user gesture (null before). */
    context: function () { return ctx; },
    /** Effects bus (null before the first gesture); what registered sounds connect to by default. */
    output: function () { return nodes ? nodes.sfx : null; },
    /**
     * Bus node 'sfx' | 'amb' | 'music' (null before the first gesture);
     * also 'world', 'master', 'limiter' and 'guard' (the last node before
     * the speakers) for meters.
     */
    bus: function (name) { return nodes ? nodes[name] || null : null; },
    /** Run fn(audioCtx) once the graph exists (at once when it already does). */
    onStart: function (fn) { startHooks.push(fn); if (ctx) fn(ctx); },
    /**
     * The same bus graph on another context (an OfflineAudioContext for
     * measurements): {sfx, amb, music, world, master, limiter, pad, guard},
     * with the mixer values of `m` (default: the current ones) and the
     * guard connected to `to` (default: that context's destination).
     */
    graph: function (ac, m, to) { return graph(ac, m || mix, to); },
    /**
     * Schedule a registered sound on any context at time t (no voice limit,
     * no gap rule): offline renders. Returns false for an unknown name.
     */
    render: function (name, ac, dest, t, opts) {
      var s = sounds[name];
      if (!s) return false;
      opts = opts || {};
      if (opts.gain === undefined) opts.gain = 1;
      s.fn(ac, dest, t, opts);
      return true;
    },
    /** What a registered sound declared: {bus, weight, dur, minGap, priority} or null. */
    info: function (name) {
      var s = sounds[name];
      return s ? { bus: s.bus, weight: s.weight, dur: s.dur, minGap: s.minGap, priority: s.priority } : null;
    },
    /** A copy of the mixer: {master, sfx, amb, music, muted}. */
    mix: function () { return { master: mix.master, sfx: mix.sfx, amb: mix.amb, music: mix.music, muted: mix.muted }; },
    /** Set one mixer value: 'master' | 'sfx' | 'amb' | 'music', 0..1. Saved. */
    set: function (name, v) {
      if (name !== 'master' && BUSES.indexOf(name) < 0) return;
      mix[name] = clamp01(v);
      if (name === 'master') A.volume = mix.master;
      changed();
    },
    muted: function () { return mix.muted; },
    setMuted: function (b) { mix.muted = !!b; changed(); },
    /** Master volume 0..1 (what the options slider shows); raising it from the slider also un-mutes. */
    setVolume: function (v) {
      mix.master = clamp01(v);
      if (mix.master > 0) mix.muted = false;
      A.volume = mix.master;
      changed();
    },
    /** What reaches the speakers from a bus right now, 0..1 (0 while muted, hidden or not started). */
    level: function (name) {
      if (!ctx || hidden || mix.muted) return 0;
      if (name !== 'sfx' && paused()) return 0;
      return mix.master * (name ? mix[name] : 1);
    },
    /** True while world sound (ambience, music) should be produced at all (a running game, or the title screen). */
    worldActive: function () { return !!ctx && !hidden && !paused() && ctx.state === 'running'; },
    /**
     * Register a one-shot sound: fn(audioCtx, dest, time, opts) schedules its nodes.
     * opts carries {gain} (0..1, distance) and whatever the caller passed.
     * @param {object} [o] {minGap: ms between two plays, bus: 'sfx' | 'amb' | 'music',
     *   weight: source nodes it starts (default 1), dur: seconds they live (default 0.5),
     *   priority: true = counted in a pool of its own (MAX_PRIORITY_WEIGHT), so the
     *   everyday sounds can never crowd it out}
     */
    register: function (name, fn, o) {
      o = o || {};
      sounds[name] = { fn: fn, minGap: o.minGap || 40, bus: o.bus || 'sfx', weight: o.weight || 1, dur: o.dur || 0.5, priority: !!o.priority };
    },
    has: function (name) { return !!sounds[name]; },
    names: function () { return Object.keys(sounds).sort(); },
    /** Play a registered sound now. opts: {gain, pan (-1..1), ...}. Returns true when it was scheduled. */
    play: function (name, opts) {
      var s = sounds[name];
      if (!s || !ctx || hidden || mix.muted) return false;
      if (s.bus !== 'sfx' && paused()) return false;
      if (mix.master <= 0 || mix[s.bus] <= 0) return false;
      var now = nowMs();
      if (lastPlayed[name] && now - lastPlayed[name] < s.minGap) { counters.gapped++; return false; }
      var t = ctx.currentTime, i, w = 0;
      for (i = shots.length - 1; i >= 0; i--) { if (shots[i].end <= t) shots.splice(i, 1); else if (shots[i].pri === s.priority) w += shots[i].w; }
      if (w + s.weight > (s.priority ? MAX_PRIORITY_WEIGHT : MAX_SHOT_WEIGHT)) { counters.dropped++; return false; }
      lastPlayed[name] = now;
      opts = opts || {};
      if (opts.gain === undefined) opts.gain = 1;
      var dest = nodes[s.bus];
      if (opts.pan && ctx.createStereoPanner && Math.abs(opts.pan) > 0.04) {      // (no panning on browsers without the node)
        var p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, opts.pan));
        p.connect(dest);
        dest = p;
      }
      // (the shell skin may voice a sound its own way, G.shellSkin.sound; same signature as register's fn)
      var fn = (G.shellSkin && G.shellSkin.sound(name)) || s.fn;
      try { fn(ctx, dest, t + 0.005, opts); } catch (e) { G.reportError(e, 'audio:' + name); return false; }
      shots.push({ end: t + s.dur, w: s.weight, pri: s.priority });
      if (!s.priority && w + s.weight > counters.peak) counters.peak = w + s.weight;
      counters.plays++;
      // Only the sfx bus is heard through a pause. Ambience and music go
      // through the world bus, which a pause fades out (PAUSE_FADE covers
      // that), so a scream or a bird just before the pause must not keep
      // the context running for its whole length.
      if (s.bus === 'sfx') busyUntil = Math.max(busyUntil, now + (s.dur + IDLE_GRACE) * 1000);
      policy();
      return true;
    },
    /**
     * Where a world position sits in the mix of the main view: {gain 0..1, pan -1..1},
     * or null when it is out of earshot. Full gain inside the middle of the
     * screen, fading to nothing a screen away; quieter the further the view is zoomed out.
     */
    locate: function (x, y, z) {
      var v = G.render && G.render.main;
      if (!v || !v.w) return { gain: 1, pan: 0 };
      if (z === undefined) z = G.map && G.map.inBounds(Math.floor(x), Math.floor(y)) ? G.map.surfaceZ(x, y) : v.cam.z;
      var p = v.worldToScreen(x, y, z), hw = v.w / 2, hh = v.h / 2;
      var dx = (p.x - hw) / hw, dy = (p.y - hh) / hh, d = Math.sqrt(dx * dx + dy * dy);
      if (d >= A.FAR) return null;
      var g = d <= A.NEAR ? 1 : 1 - (d - A.NEAR) / (A.FAR - A.NEAR);
      return { gain: g * A.zoomGain(v.zoom), pan: Math.max(-0.8, Math.min(0.8, dx * 0.7)) };
    },
    NEAR: 0.7, FAR: 1.9,
    /** Loudness of a single source by zoom level: 1 at the closest zoom, 0.4 at the farthest. */
    zoomGain: function (zoom) { return zoom >= 2 ? 1 : zoom >= 1 ? 0.85 : zoom >= 0.5 ? 0.6 : 0.4; },

    // ------------------------------------------------------------- synth kit
    /**
     * One enveloped oscillator note: {freq, freqEnd, dur, type, gain, attack,
     * hold, wave (PeriodicWave), detune}. The level rises in `attack` (5 ms),
     * stays for `hold` seconds (0) and then falls exponentially, so that most
     * of a note is heard in its first quarter: a struck sound. Give `hold`
     * for a body.
     */
    tone: function (ac, dest, t, o) {
      var osc = ac.createOscillator(), g = ac.createGain();
      if (o.wave) osc.setPeriodicWave(o.wave); else osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t);
      if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t + o.dur);
      if (o.detune) osc.detune.value = o.detune;
      envelope(g.gain, t, o, 0.005);
      osc.connect(g); g.connect(dest);
      osc.start(t); osc.stop(t + o.dur + 0.02);
      return osc;
    },
    /**
     * A shared two-second noise buffer: 'white' | 'pink' | 'brown'. Built once,
     * usable in any context (loop it; start at a random offset).
     */
    noiseBuffer: function (kind) {
      kind = kind || 'white';
      if (noiseBufs[kind]) return noiseBufs[kind];
      var sr = 44100, n = sr * 2, buf = new AudioBuffer({ length: n, sampleRate: sr, numberOfChannels: 1 });
      var d = buf.getChannelData(0), i, w, b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (i = 0; i < n; i++) {
        w = Math.random() * 2 - 1;
        if (kind === 'pink') {
          b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913;
          d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
        } else if (kind === 'brown') {
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.2;
        } else d[i] = w * 0.7;
      }
      // Pink and brown noise wander: block the lowest frequencies (below about
      // 30 Hz), which only cost head room, and take out the mean so that a
      // loop of the buffer carries no DC.
      if (kind !== 'white') {
        var xp = 0, yp = 0, x;
        for (i = 0; i < n; i++) { x = d[i]; yp = x - xp + 0.996 * yp; xp = x; d[i] = yp; }
      }
      // Cross-fade the tail into the head so the loop point cannot click.
      var f = 2048, mean = 0;
      for (i = 0; i < f; i++) { var k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
      for (i = 0; i < n; i++) mean += d[i];
      mean /= n;
      for (i = 0; i < n; i++) d[i] -= mean;
      noiseBufs[kind] = buf;
      return buf;
    },
    /**
     * An enveloped noise burst: {dur, gain, kind, attack, hold, filter:
     * 'lowpass' | 'bandpass' | 'highpass', freq, freqEnd, q, rate}; the
     * envelope is that of tone(). Returns the source node.
     */
    noise: function (ac, dest, t, o) {
      var src = ac.createBufferSource(), g = ac.createGain(), buf = A.noiseBuffer(o.kind), last = src;
      src.buffer = buf; src.loop = true;
      if (o.rate) src.playbackRate.value = o.rate;
      if (o.filter) {
        var f = ac.createBiquadFilter();
        f.type = o.filter;
        f.frequency.setValueAtTime(o.freq || 1000, t);
        if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + o.dur);
        f.Q.value = o.q === undefined ? 0.8 : o.q;
        src.connect(f); last = f;
      }
      envelope(g.gain, t, o, 0.004);
      last.connect(g); g.connect(dest);
      src.start(t, Math.random() * (buf.duration - 0.1));
      src.stop(t + o.dur + 0.03);
      return src;
    },

    // ------------------------------------------------------------ inspection
    /**
     * Live numbers for tests and tools: context state, node gains (`gains`
     * as they are now, `goals` where they are heading), one-shot load
     * (source nodes alive in the everyday pool and in the priority pool, the
     * most the everyday pool ever held) and what happened to play requests.
     */
    stats: function () {
      var w = 0, wp = 0, n = 0, t = ctx ? ctx.currentTime : 0;
      for (var i = 0; i < shots.length; i++) if (shots[i].end > t) { if (shots[i].pri) wp += shots[i].w; else w += shots[i].w; n++; }
      return {
        started: !!ctx, state: ctx ? ctx.state : 'none', hidden: hidden, paused: paused(), muted: mix.muted,
        gains: ctx ? { master: nodes.master.gain.value, sfx: nodes.sfx.gain.value, amb: nodes.amb.gain.value, music: nodes.music.gain.value, world: nodes.world.gain.value } : null,
        goals: ctx ? { master: goals.master, sfx: goals.sfx, amb: goals.amb, music: goals.music, world: world.goal } : null,
        shots: n, shotWeight: w, maxShotWeight: MAX_SHOT_WEIGHT, priorityWeight: wp, maxPriorityWeight: MAX_PRIORITY_WEIGHT,
        peakShotWeight: counters.peak, plays: counters.plays, dropped: counters.dropped, gapped: counters.gapped,
        sampleRate: ctx ? ctx.sampleRate : 0, baseLatency: ctx ? ctx.baseLatency || 0 : 0,
      };
    },
    /**
     * Render one registered sound offline and measure it (tools, tests):
     * resolves {peak, rms, seconds}. Works before any gesture.
     */
    measure: function (name, opts, seconds) {
      var s = sounds[name], OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!s || !OC) return Promise.resolve(null);
      seconds = seconds || Math.max(0.3, s.dur + 0.2);
      var sr = 44100, oc = new OC(1, Math.ceil(sr * seconds), sr);
      opts = opts || {};
      if (opts.gain === undefined) opts.gain = 1;
      s.fn(oc, oc.destination, 0.01, opts);
      return oc.startRendering().then(function (buf) {
        var r = A.analyse([buf.getChannelData(0)]);
        r.seconds = seconds;
        return r;
      });
    },
    /**
     * Peak, RMS and DC offset of rendered channels (Float32Arrays of equal
     * length): {peak, rms, dc, clipped (samples at or over full scale)}.
     */
    analyse: function (chans) {
      var peak = 0, sum = 0, dc = 0, clipped = 0, n = 0;
      for (var c = 0; c < chans.length; c++) {
        var d = chans[c];
        for (var i = 0; i < d.length; i++) {
          var v = d[i], a = v < 0 ? -v : v;
          if (a > peak) peak = a;
          if (a >= 0.999) clipped++;
          sum += v * v; dc += v;
        }
        n += d.length;
      }
      n = n || 1;
      return { peak: Math.round(peak * 1000) / 1000, rms: Math.round(Math.sqrt(sum / n) * 10000) / 10000, dc: Math.round(dc / n * 100000) / 100000, clipped: clipped };
    },
    _ensure: ensure,
  };

  // Browsers only allow audio after a user gesture.
  window.addEventListener('pointerdown', ensure, { capture: true });
  window.addEventListener('keydown', ensure, { capture: true });
  document.addEventListener('visibilitychange', function () {
    hidden = !!document.hidden;
    policy();
  });
  // Pausing: the world bus fades first, then the context may be suspended.
  // The title screen coming or going changes what "paused" means, so it
  // goes the same way (a game that was paused by hand before the title came
  // up is silent again the moment the title leaves).
  function worldChanged() {
    applyGains();
    if (paused()) busyUntil = Math.max(busyUntil, nowMs() + PAUSE_FADE * 1000);
    policy();
  }
  G.events.on('speed', worldChanged);
  G.events.on('titleShown', worldChanged);
  G.events.on('titleHidden', worldChanged);
  // A new or loaded game builds its park through the normal actions: none of
  // that may be heard.
  // (The time limit only matters if a game never finishes loading.)
  G.events.on('gameUnload', function () { loading = nowMs(); });
  G.events.on('gameLoaded', function () { loading = 0; });

  // Positional one-shots: quieter away from the middle of the view, panned.
  G.events.on('sfx', function (name, where) {
    if (!ctx || G.settingUp || (loading && nowMs() - loading < LOADING_MAX)) return;
    var at = { gain: 1, pan: 0 };
    if (where && typeof where.x === 'number') {
      at = A.locate(where.x, where.y, where.z);
      if (!at) return;
    }
    A.play(name, at);
  });

  // Fallbacks for the sounds the engine itself asks for; 92-sound.ui.js
  // registers the full set over these.
  A.register('ui.click', function (ac, dest, t, o) { A.tone(ac, dest, t, { freq: 880, freqEnd: 1320, dur: 0.05, type: 'triangle', gain: 0.12 * o.gain }); }, { dur: 0.08 });
  A.register('ui.error', function (ac, dest, t, o) { A.tone(ac, dest, t, { freq: 220, freqEnd: 150, dur: 0.18, type: 'square', gain: 0.08 * o.gain }); }, { minGap: 200, dur: 0.2 });
  A.register('ui.news', function (ac, dest, t, o) {
    A.tone(ac, dest, t, { freq: 660, dur: 0.12, type: 'sine', gain: 0.14 * o.gain });
    A.tone(ac, dest, t + 0.1, { freq: 990, dur: 0.18, type: 'sine', gain: 0.14 * o.gain });
  }, { minGap: 400, weight: 2, dur: 0.3 });
  A.register('build', function (ac, dest, t, o) { A.tone(ac, dest, t, { freq: 300, freqEnd: 520, dur: 0.09, type: 'triangle', gain: 0.18 * o.gain }); }, { dur: 0.12 });
  A.register('remove', function (ac, dest, t, o) { A.tone(ac, dest, t, { freq: 420, freqEnd: 200, dur: 0.11, type: 'triangle', gain: 0.16 * o.gain }); }, { dur: 0.14 });
  A.register('cash', function (ac, dest, t, o) {
    A.tone(ac, dest, t, { freq: 1320, dur: 0.07, type: 'sine', gain: 0.1 * o.gain });
    A.tone(ac, dest, t + 0.06, { freq: 1760, dur: 0.1, type: 'sine', gain: 0.1 * o.gain });
  }, { minGap: 120, weight: 2, dur: 0.2 });

  // Toolbar button: mute / un-mute. The icon follows the state, so the
  // button is re-added (which rebuilds the toolbar) whenever it flips.
  var shownMuted = null;
  function toolbarButton() {
    if (shownMuted === mix.muted) return;
    shownMuted = mix.muted;
    G.ui.toolbar.add({
      id: 'sound', group: 'misc', order: 8, tip: 'tb.sound', icon: mix.muted ? 'mute' : 'sound',
      onClick: function () { A.setMuted(!mix.muted); },
      active: function () { return mix.muted; },
    });
  }
  G.ui.onInit(function () {
    load();
    toolbarButton();
    G.events.on('audioMix', toolbarButton);
  });

  // Mixer rows of the Options tab. The master slider is the engine's own
  // "Sound volume" row; these come right below it.
  function busRow(id, order, label, tip, preview) {
    G.ui.addOption({
      id: 'audio.' + id, order: order,
      build: function () {
        var W = G.w, row = W.row(W.label(label), W.spacer(), W.slider({
          min: 0, max: 100, step: 5, width: 130,
          get: function () { return Math.round(mix[id] * 100); },
          set: function (v) { A.set(id, v / 100); if (preview) A.play(preview); },
          format: function (v) { return v + '%'; },
        }));
        row.setAttribute('data-audio', id);
        return W.tip(row, tip);
      },
    });
  }
  // (The option registry lives in 86-syswin.ui.js, which loads after this file.)
  G.ui.onInit(function () {
    busRow('sfx', 41, 'audio.sfx', 'audio.sfxTip', 'ui.news');
    busRow('amb', 42, 'audio.amb', 'audio.ambTip');
    busRow('music', 43, 'audio.music', 'audio.musicTip');
    G.ui.addOption({
      id: 'audio.mute', order: 44,
      build: function () {
        var el = G.w.toggle({ label: 'audio.mute', tip: 'audio.muteTip', get: function () { return mix.muted; }, set: function (v) { A.setMuted(v); } });
        el.setAttribute('data-audio', 'mute');
        return el;
      },
    });
  });

  G.i18n.add({
    en: {
      'tb.sound': 'Sound on / off',
      'audio.sfx': 'Effects', 'audio.sfxTip': 'Building, money, alerts and interface sounds',
      'audio.amb': 'Park ambience', 'audio.ambTip': 'Crowds, rides, water, weather and birds around the view',
      'audio.music': 'Ride music', 'audio.musicTip': 'Fairground organs of the rides in view, and the title tune',
      'audio.mute': 'Mute all sound', 'audio.muteTip': 'Same as the loudspeaker button in the toolbar',
    },
    zh: {
      'tb.sound': '声音 开 / 关',
      'audio.sfx': '音效', 'audio.sfxTip': '建造、收支、提示和界面的声音',
      'audio.amb': '园区环境音', 'audio.ambTip': '视野内的人群、游乐设施、水声、天气和鸟鸣',
      'audio.music': '设施音乐', 'audio.musicTip': '视野内游乐设施的风琴音乐，以及标题曲',
      'audio.mute': '全部静音', 'audio.muteTip': '与工具栏上的喇叭按钮相同',
    },
  });
})();
