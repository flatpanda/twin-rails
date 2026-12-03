// 92-sound.ui.js -- the game's sound (G.sound). Everything is synthesised
// with WebAudio at run time: no samples, no assets, original tunes only.
//   1. One-shot effects under the names the modules request with G.sfx.
//      This file holds every sound of the game; the feature modules only
//      ask for them. It loads after 84-audio.ui.js, so the six names the
//      engine registers as fallbacks there are replaced here.
//   2. Positional ambience. Ten times a second a scene pass reads the game
//      state and the main view (what is on screen, how far it is zoomed)
//      and steers persistent voices: crowd murmur, coaster rumble, chain
//      lifts, water, rain, wind. Screams, splashes and birds are one-shots.
//   3. Ride music: fairground organ tunes on persistent oscillators whose
//      notes are scheduled a little ahead of the audio clock.
// Persistent voices live in fixed slots, so the number of running source
// nodes is bounded by construction: Rig.CAP here plus the one-shot limit of
// 84-audio.ui.js. Nothing in this file touches the sim RNG or the game
// state. UI LAYER. Reference: docs/api-audio.md.
(function () {
  'use strict';
  var G = globalThis.G, A = G.audio;
  if (!A) return;

  var PASS_MS = 100;            // scene pass interval
  var KEEP = 4;                 // s a silent voice keeps its nodes before they are released
  var AHEAD = 0.6;              // s of music scheduled ahead of the clock
  var START = 0.03;             // s between taking up a tune and its first note
  var NEAR = A.NEAR, FAR = A.FAR;   // earshot in half screens (as G.audio.locate)
  var GUEST_SAMPLES = 800;      // guests looked at per pass
  var RUMBLES = 3, CHAINS = 2, ORGANS = 2;
  var CELL = 8;                 // tiles per side of a scenery cell (trees, open water)

  function rnd(a, b) { return a + Math.random() * (b - a); }       // UI-side variation only
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function ms() { return G.platform.now(); }
  var tone = A.tone, noise = A.noise;

  // =================================================================== kit
  /** A sine that drops in pitch: thuds, booms. One source. */
  function thump(ac, d, t, f0, f1, dur, gain) {
    tone(ac, d, t, { freq: f0, freqEnd: f1, dur: dur, type: 'sine', gain: gain, attack: 0.004 });
  }
  /** A small bell: the note and one inharmonic partial. Two sources. */
  function bell(ac, d, t, f, dur, gain) {
    tone(ac, d, t, { freq: f, dur: dur, type: 'sine', gain: gain, attack: 0.003 });
    tone(ac, d, t, { freq: f * 2.76, dur: dur * 0.45, type: 'sine', gain: gain * 0.28, attack: 0.002 });
  }
  function biquad(ac, type, freq, q) {
    var f = ac.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q === undefined ? 0.7 : q;
    return f;
  }
  /** A held brass-like note: a sawtooth through a low-pass that opens with the attack. One source. */
  function brass(ac, d, t, f, dur, gain) {
    var osc = ac.createOscillator(), lp = biquad(ac, 'lowpass', f * 1.5, 1.1), g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f, t);
    lp.frequency.setValueAtTime(f * 1.5, t);
    lp.frequency.linearRampToValueAtTime(f * 5, t + 0.05);
    lp.frequency.setTargetAtTime(f * 3, t + 0.06, 0.15);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.025);
    g.gain.setValueAtTime(gain, t + Math.max(0.03, dur - 0.07));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp); lp.connect(g); g.connect(d);
    osc.start(t); osc.stop(t + dur + 0.03);
  }
  /** Equal-tempered frequency of a MIDI note number. */
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  // =============================================================== effects
  // Every sound takes o.gain (0..1: distance and zoom, set by the core).
  // `weight` is the number of source nodes a play starts.

  // ---- interface
  A.register('ui.click', function (ac, d, t, o) {
    noise(ac, d, t, { dur: 0.022, gain: 0.34 * o.gain, filter: 'bandpass', freq: 2600, q: 1.3 });
    tone(ac, d, t, { freq: 1480, freqEnd: 920, dur: 0.034, type: 'sine', gain: 0.22 * o.gain, attack: 0.002 });
  }, { weight: 2, dur: 0.06, minGap: 30 });
  A.register('ui.error', function (ac, d, t, o) {
    var lp = biquad(ac, 'lowpass', 2200, 0.7);
    lp.connect(d);
    tone(ac, lp, t, { freq: 233, dur: 0.11, type: 'square', gain: 0.3 * o.gain });
    tone(ac, lp, t + 0.13, { freq: 175, freqEnd: 165, dur: 0.17, type: 'square', gain: 0.3 * o.gain });
  }, { weight: 2, dur: 0.34, minGap: 250 });
  A.register('ui.news', function (ac, d, t, o) {
    bell(ac, d, t, 1174.7, 0.42, 0.15 * o.gain);
    bell(ac, d, t + 0.14, 1568, 0.62, 0.15 * o.gain);
  }, { weight: 4, dur: 0.8, minGap: 400 });

  // ---- construction
  A.register('build', function (ac, d, t, o) {
    var p = rnd(0.93, 1.07), g = o.gain;
    thump(ac, d, t, 150 * p, 62, 0.11, 0.2 * g);
    tone(ac, d, t, { freq: 520 * p, freqEnd: 300 * p, dur: 0.055, type: 'triangle', gain: 0.5 * g, attack: 0.002 });    // the block answers
    noise(ac, d, t, { dur: 0.06, hold: 0.012, gain: 1.2 * g, filter: 'bandpass', freq: 950 * p, q: 1.8 });       // mallet on wood
    noise(ac, d, t + 0.004, { dur: 0.02, gain: 0.25 * g, filter: 'highpass', freq: 3600 });
  }, { weight: 4, dur: 0.14, minGap: 45 });
  A.register('remove', function (ac, d, t, o) {
    var p = rnd(0.92, 1.08), g = o.gain;
    noise(ac, d, t, { dur: 0.24, hold: 0.05, gain: 0.5 * g, filter: 'bandpass', freq: 1900 * p, freqEnd: 420, q: 0.8 });   // crumble
    thump(ac, d, t + 0.03, 120 * p, 50, 0.16, 0.17 * g);
    noise(ac, d, t + 0.08, { dur: 0.09, gain: 0.6 * g, filter: 'bandpass', freq: 720 * p, q: 3 });
  }, { weight: 3, dur: 0.26, minGap: 45 });
  A.register('terrain.dig', function (ac, d, t, o) {
    var p = rnd(0.9, 1.1), g = o.gain;
    noise(ac, d, t, { dur: 0.12, hold: 0.04, gain: 1 * g, filter: 'bandpass', freq: 520 * p, freqEnd: 1500 * p, q: 1.1 });   // spade
    thump(ac, d, t + 0.05, 130 * p, 60, 0.11, 0.18 * g);
    noise(ac, d, t + 0.1, { dur: 0.14, hold: 0.03, gain: 0.2 * g, filter: 'bandpass', freq: 2600, q: 0.7 });   // soil falling
  }, { weight: 3, dur: 0.24, minGap: 60 });
  A.register('terrain.splash', function (ac, d, t, o) {
    var p = rnd(0.9, 1.12), g = o.gain;
    tone(ac, d, t, { freq: 330 * p, freqEnd: 880 * p, dur: 0.07, type: 'sine', gain: 0.4 * g });
    tone(ac, d, t + 0.09, { freq: 520 * p, freqEnd: 1250 * p, dur: 0.05, type: 'sine', gain: 0.2 * g });
    noise(ac, d, t + 0.01, { dur: 0.3, hold: 0.04, gain: 0.3 * g, filter: 'bandpass', freq: 2600, freqEnd: 1200, q: 0.8, attack: 0.015 });
  }, { weight: 3, dur: 0.34, minGap: 60 });

  // ---- money
  A.register('cash', function (ac, d, t, o) {            // a till: latch, bell, coins
    var g = o.gain;
    noise(ac, d, t, { dur: 0.03, gain: 0.3 * g, filter: 'bandpass', freq: 1800, q: 2 });
    bell(ac, d, t + 0.04, 2093, 0.45, 0.2 * g);
    bell(ac, d, t + 0.1, 2637, 0.5, 0.15 * g);
    tone(ac, d, t + 0.17, { freq: 3520, dur: 0.12, type: 'sine', gain: 0.05 * g });
  }, { weight: 6, dur: 0.62, minGap: 150 });
  A.register('money.out', function (ac, d, t, o) {       // coins counted out
    var p = rnd(0.96, 1.04), g = o.gain, f = [2350, 1980, 1570];
    for (var i = 0; i < 3; i++) tone(ac, d, t + i * 0.055, { freq: f[i] * p, dur: 0.09, type: 'triangle', gain: 0.3 * g, attack: 0.002 });
    noise(ac, d, t + 0.17, { dur: 0.05, gain: 0.3 * g, filter: 'lowpass', freq: 520 });
  }, { weight: 4, dur: 0.26, minGap: 300 });
  A.register('cash.in', function (ac, d, t, o) {         // a turnstile and a coin at the gate
    var g = o.gain;
    noise(ac, d, t, { dur: 0.03, gain: 0.6 * g, filter: 'bandpass', freq: 1250, q: 4 });
    tone(ac, d, t + 0.03, { freq: rnd(2600, 3100), dur: 0.07, type: 'sine', gain: 0.16 * g, attack: 0.002 });
  }, { weight: 2, dur: 0.12, minGap: 350 });

  // ---- rides
  A.register('ride.start', function (ac, d, t, o) {      // dispatch bell, brakes hiss open
    var g = o.gain;
    bell(ac, d, t, 1318.5, 0.34, 0.16 * g);
    bell(ac, d, t + 0.16, 1318.5, 0.44, 0.145 * g);
    noise(ac, d, t + 0.3, { dur: 0.3, hold: 0.08, gain: 0.13 * g, filter: 'bandpass', freq: 4500, q: 0.5, attack: 0.02 });
  }, { weight: 5, dur: 0.6, minGap: 250 });
  A.register('ride.breakdown', function (ac, d, t, o) {  // a motor grinds down, a clank, steam
    var g = o.gain, osc = ac.createOscillator(), lfo = ac.createOscillator(), am = ac.createGain(), depth = ac.createGain(), lp = biquad(ac, 'lowpass', 1300, 0.8), e = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(270, t);
    osc.frequency.exponentialRampToValueAtTime(64, t + 0.75);
    lfo.type = 'square'; lfo.frequency.setValueAtTime(24, t); lfo.frequency.linearRampToValueAtTime(7, t + 0.75);
    depth.gain.value = 0.4; am.gain.value = 0.6;
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(0.36 * g, t + 0.03);
    e.gain.setValueAtTime(0.36 * g, t + 0.5);
    e.gain.linearRampToValueAtTime(0.0001, t + 0.8);
    lfo.connect(depth); depth.connect(am.gain);
    osc.connect(lp); lp.connect(am); am.connect(e); e.connect(d);
    osc.start(t); lfo.start(t); osc.stop(t + 0.85); lfo.stop(t + 0.85);
    noise(ac, d, t + 0.05, { dur: 0.09, gain: 0.45 * g, filter: 'bandpass', freq: 1900, q: 6 });
    noise(ac, d, t + 0.44, { dur: 0.11, gain: 0.36 * g, filter: 'bandpass', freq: 1300, q: 6 });
    noise(ac, d, t + 0.62, { dur: 0.6, hold: 0.15, gain: 0.15 * g, filter: 'bandpass', freq: 5000, q: 0.5, attack: 0.05 });
  }, { weight: 5, dur: 1.3, minGap: 800 });
  A.register('ride.fixed', function (ac, d, t, o) {      // a ratchet, then two rising notes
    var g = o.gain;
    for (var i = 0; i < 3; i++) noise(ac, d, t + i * 0.07, { dur: 0.025, gain: 0.3 * g, filter: 'bandpass', freq: 2400, q: 5 });
    bell(ac, d, t + 0.24, 784, 0.3, 0.15 * g);
    bell(ac, d, t + 0.37, 1174.7, 0.5, 0.15 * g);
  }, { weight: 7, dur: 0.9, minGap: 500 });
  A.register('ride.crash', function (ac, d, t, o) {      // impact, boom, ringing metal, debris
    var g = o.gain, f = [820, 1370, 2140, 3300], i;
    noise(ac, d, t, { dur: 1.3, hold: 0.07, gain: 0.55 * g, filter: 'lowpass', freq: 7000, freqEnd: 500, q: 0.5 });
    noise(ac, d, t, { dur: 0.5, hold: 0.06, gain: 0.6 * g, filter: 'bandpass', freq: 1100, freqEnd: 420, q: 0.7 });   // the crunch
    thump(ac, d, t, 150, 45, 0.6, 0.35 * g);
    for (i = 0; i < 4; i++) noise(ac, d, t + 0.012 * i, { dur: 0.5 + 0.22 * i, gain: 0.65 * g, filter: 'bandpass', freq: f[i] * rnd(0.95, 1.05), q: 14 });
    for (i = 0; i < 4; i++) noise(ac, d, t + rnd(0.3, 1.2), { dur: 0.04, gain: 0.4 * g, filter: 'bandpass', freq: 3500, q: 1 });
  }, { weight: 11, dur: 1.7, minGap: 1500, priority: true });
  A.register('ride.splash', function (ac, d, t, o) {     // a boat hits the water
    var g = o.gain;
    noise(ac, d, t, { dur: 1, hold: 0.12, gain: 0.6 * g, filter: 'bandpass', freq: 1900, freqEnd: 650, q: 0.6, attack: 0.03 });
    noise(ac, d, t + 0.05, { dur: 0.6, hold: 0.08, gain: 0.3 * g, filter: 'bandpass', freq: 5500, q: 0.5, attack: 0.04 });
    thump(ac, d, t, 160, 70, 0.25, 0.14 * g);
  }, { bus: 'amb', weight: 3, dur: 1.05, minGap: 400 });
  A.register('scream', function (ac, d, t, o) {          // riders on a drop: o.n voices (1..3)
    var n = clamp(o.n || 2, 1, 3), g = 0.3 * o.gain / Math.sqrt(n);
    for (var i = 0; i < n; i++) {
      var t0 = t + i * rnd(0.03, 0.15), f = rnd(560, 900), dur = rnd(0.7, 1.25);
      var osc = ac.createOscillator(), f1 = biquad(ac, 'bandpass', rnd(950, 1250), 2.5), f2 = biquad(ac, 'bandpass', rnd(2500, 3100), 3.5), e = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.78, t0);
      osc.frequency.linearRampToValueAtTime(f * 1.22, t0 + 0.13);
      osc.frequency.linearRampToValueAtTime(f * 1.05, t0 + dur * 0.55);
      osc.frequency.linearRampToValueAtTime(f * 0.7, t0 + dur);
      e.gain.setValueAtTime(0.0001, t0);
      e.gain.linearRampToValueAtTime(g, t0 + 0.07);
      e.gain.setValueAtTime(g, t0 + dur * 0.5);
      e.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(f1); osc.connect(f2); f1.connect(e); f2.connect(e); e.connect(d);
      osc.start(t0); osc.stop(t0 + dur + 0.03);
    }
    noise(ac, d, t, { dur: 0.9, hold: 0.3, gain: 0.04 * o.gain, kind: 'pink', filter: 'bandpass', freq: 2300, q: 1, attack: 0.08 });
  }, { bus: 'amb', weight: 4, dur: 1.5, minGap: 220 });

  A.register('train.whistle', function (ac, d, t, o) {   // the little engine: toot, toooot
    var g = o.gain, p = rnd(0.97, 1.03), lp = biquad(ac, 'lowpass', 3200, 0.6), k, i;
    lp.connect(d);
    for (k = 0; k < 2; k++) {
      var t0 = t + k * 0.26, dur = k ? 0.62 : 0.17;
      for (i = 0; i < 2; i++) {                          // two pipes a minor third apart
        var osc = ac.createOscillator(), e = ac.createGain(), f = (i ? 880 : 740) * p;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f * 0.94, t0);
        osc.frequency.linearRampToValueAtTime(f, t0 + 0.05);             // the pitch rises as the steam comes on
        osc.frequency.setValueAtTime(f, t0 + dur - 0.06);
        osc.frequency.linearRampToValueAtTime(f * 0.96, t0 + dur);
        e.gain.setValueAtTime(0.0001, t0);
        e.gain.linearRampToValueAtTime(0.11 * g, t0 + 0.03);
        e.gain.setValueAtTime(0.11 * g, t0 + dur - 0.05);
        e.gain.linearRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(e); e.connect(lp);
        osc.start(t0); osc.stop(t0 + dur + 0.02);
      }
      noise(ac, d, t0, { dur: dur + 0.05, hold: dur * 0.6, gain: 0.035 * g, filter: 'bandpass', freq: 2400, q: 0.8, attack: 0.02 });   // steam
    }
  }, { bus: 'amb', weight: 6, dur: 0.95, minGap: 1500 });
  A.register('ride.brake', function (ac, d, t, o) {      // a train runs into the brakes: air, a short squeal
    var g = o.gain;
    noise(ac, d, t, { dur: 0.7, hold: 0.2, gain: 0.3 * g, filter: 'bandpass', freq: 4300, q: 0.5, attack: 0.03 });
    tone(ac, d, t + 0.02, { freq: rnd(2100, 2500), freqEnd: 1700, dur: 0.35, hold: 0.08, type: 'sawtooth', gain: 0.018 * g, attack: 0.03 });
  }, { bus: 'amb', weight: 2, dur: 0.75, minGap: 500 });
  A.register('shop.sale', function (ac, d, t, o) {       // a stall's till: a coin in the tray, a small bell
    var g = o.gain, p = rnd(0.94, 1.06);
    noise(ac, d, t, { dur: 0.03, gain: 0.55 * g, filter: 'bandpass', freq: 1500 * p, q: 3 });
    tone(ac, d, t + 0.035, { freq: 1760 * p, dur: 0.22, type: 'sine', gain: 0.13 * g, attack: 0.003 });
  }, { bus: 'amb', weight: 2, dur: 0.28, minGap: 450 });
  A.register('shop.flush', function (ac, d, t, o) {      // the restroom
    var g = o.gain;
    noise(ac, d, t, { dur: 1.1, hold: 0.35, gain: 0.4 * g, filter: 'bandpass', freq: 1500, freqEnd: 500, q: 0.7, attack: 0.08 });
    noise(ac, d, t + 0.5, { dur: 0.7, hold: 0.2, gain: 0.13 * g, filter: 'bandpass', freq: 3200, q: 1, attack: 0.1 });
  }, { bus: 'amb', weight: 2, dur: 1.25, minGap: 2500 });
  A.register('guest.sick', function (ac, d, t, o) {      // a guest loses his lunch (for G.sfx('guest.sick', guest))
    var g = o.gain, lp = biquad(ac, 'lowpass', 900, 2);
    lp.connect(d);
    tone(ac, lp, t, { freq: 190, freqEnd: 95, dur: 0.3, hold: 0.08, type: 'sawtooth', gain: 0.22 * g, attack: 0.03 });
    noise(ac, d, t + 0.12, { dur: 0.3, hold: 0.06, gain: 0.25 * g, filter: 'bandpass', freq: 700, freqEnd: 300, q: 1.2, attack: 0.02 });
  }, { bus: 'amb', weight: 2, dur: 0.45, minGap: 700 });

  // ---- news of the park
  A.register('research.done', function (ac, d, t, o) {
    var f = [1046.5, 1318.5, 1568, 2093];
    for (var i = 0; i < 4; i++) bell(ac, d, t + i * 0.075, f[i], i === 3 ? 0.8 : 0.3, 0.17 * o.gain);
    tone(ac, d, t + 0.3, { freq: 4186, dur: 0.4, type: 'sine', gain: 0.035 * o.gain });
  }, { weight: 9, dur: 1.15, minGap: 600 });
  // Fanfares: [frequency, start beat, beats]; one brass() voice per note.
  function fanfare(ac, d, t, notes, beat, gain) {
    for (var i = 0; i < notes.length; i++) brass(ac, d, t + notes[i][1] * beat, notes[i][0], notes[i][2] * beat, gain * (notes[i][3] || 1));
  }
  var G4 = 392, A4 = 440, C5 = 523.25, D5 = 587.33, E5 = 659.25, F5 = 698.46, G5 = 783.99, A5 = 880, C6 = 1046.5;
  A.register('award.won', function (ac, d, t, o) {
    fanfare(ac, d, t, [[G4, 0, 1], [C5, 1, 1], [E5, 2, 1], [G5, 3, 2.4], [E5, 5.5, 0.9], [G5, 6.5, 0.9], [C6, 7.5, 5], [E5, 7.5, 5, 0.6], [G5, 7.5, 5, 0.6]], 0.1, 0.23 * o.gain);
  }, { weight: 9, dur: 1.4, minGap: 900 });
  A.register('award.lost', function (ac, d, t, o) {
    var lp = biquad(ac, 'lowpass', 900, 0.7), f = [466.16, 415.3, 349.23];
    lp.connect(d);
    for (var i = 0; i < 3; i++) {
      var osc = ac.createOscillator(), e = ac.createGain(), t0 = t + i * 0.26, dur = i === 2 ? 0.62 : 0.24;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f[i], t0);
      osc.frequency.linearRampToValueAtTime(f[i] * (i === 2 ? 0.93 : 0.985), t0 + dur);
      e.gain.setValueAtTime(0.0001, t0);
      e.gain.linearRampToValueAtTime(0.38 * o.gain, t0 + 0.03);
      e.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(e); e.connect(lp);
      osc.start(t0); osc.stop(t0 + dur + 0.03);
    }
  }, { weight: 3, dur: 1.2, minGap: 900 });
  A.register('obj.won', function (ac, d, t, o) {         // the scenario is won: fanfare, drum, cheer
    var g = o.gain, i;
    fanfare(ac, d, t, [[C5, 0, 1.5], [C5, 1.5, 0.5], [E5, 2, 1], [G5, 3, 1], [C6, 4, 2], [A5, 6, 1], [F5, 7, 1],
      [G5, 8, 1.5], [G5, 9.5, 0.5], [C6, 10, 8], [E5, 10, 8, 0.6], [G5, 10, 8, 0.6], [C5, 10, 8, 0.5]], 0.135, 0.22 * g);
    for (i = 0; i < 3; i++) thump(ac, d, t + [0, 0.54, 1.35][i], 130, 60, 0.3, 0.4 * g);
    noise(ac, d, t + 1.2, { dur: 2.2, hold: 0.7, gain: 0.25 * g, kind: 'pink', filter: 'bandpass', freq: 1300, q: 0.6, attack: 0.5 });   // the crowd
    for (i = 0; i < 2; i++) bell(ac, d, t + 1.4 + i * 0.24, [2093, 3136][i], 0.6, 0.07 * g);
  }, { weight: 21, dur: 3.5, minGap: 4000, priority: true });
  A.register('obj.lost', function (ac, d, t, o) {        // the scenario is lost: a slow fall and a drone
    var g = o.gain, lp = biquad(ac, 'lowpass', 1100, 0.7);
    lp.connect(d);
    lp.frequency.setValueAtTime(1100, t);
    lp.frequency.linearRampToValueAtTime(320, t + 3);
    fanfare(ac, lp, t, [[A4, 0, 1.8], [349.23, 2, 1.8], [293.66, 4, 1.8], [220, 6, 9], [164.81, 6, 9, 0.8], [110, 6, 9, 0.9]], 0.2, 0.26 * g);
    noise(ac, d, t + 1.2, { dur: 1.9, hold: 0.5, gain: 0.3 * g, kind: 'brown', filter: 'lowpass', freq: 220, attack: 0.4 });
  }, { weight: 7, dur: 3.2, minGap: 4000, priority: true });
  A.register('weather.thunder', function (ac, d, t, o) { // near: a crack and a long roll; far: the roll alone
    var g = o.gain, near = g > 0.78, i;
    if (near) noise(ac, d, t, { dur: 0.28, gain: 0.8 * g, filter: 'highpass', freq: 900, attack: 0.002 });
    for (i = 0; i < 3; i++) {
      noise(ac, d, t + [0.04, 0.5, 1.15][i] + rnd(0, 0.1), { dur: 1.5 + 0.5 * i, hold: 0.2 + 0.1 * i, gain: [1.3, 0.9, 0.6][i] * g, kind: 'brown', filter: 'lowpass', freq: (near ? 520 : 330) - 70 * i, q: 0.6, attack: [0.07, 0.22, 0.3][i] });
    }
  }, { weight: 4, dur: 3.2, minGap: 1500 });
  A.register('guest.vandal', function (ac, d, t, o) {    // something is smashed
    var g = o.gain;
    noise(ac, d, t, { dur: 0.06, gain: 1.5 * g, filter: 'bandpass', freq: 1500, q: 2 });
    thump(ac, d, t, 190, 85, 0.1, 0.2 * g);
    for (var i = 0; i < 3; i++) tone(ac, d, t + 0.05 + i * 0.045, { freq: rnd(3000, 4600), dur: 0.08, type: 'sine', gain: 0.1 * g, attack: 0.002 });
  }, { weight: 5, dur: 0.3, minGap: 500 });

  A.register('ride.photo', function (ac, d, t, o) {      // the on-ride camera: shutter, mirror, the whine of the flash
    var g = o.gain;
    noise(ac, d, t, { dur: 0.018, gain: 0.9 * g, filter: 'highpass', freq: 3200, attack: 0.001 });
    noise(ac, d, t + 0.055, { dur: 0.03, gain: 0.6 * g, filter: 'bandpass', freq: 2100, q: 1.5, attack: 0.001 });
    tone(ac, d, t + 0.09, { freq: 5200, dur: 0.22, type: 'sine', gain: 0.035 * g, attack: 0.05 });
  }, { weight: 3, dur: 0.35, minGap: 400 });

  // ---- the fusion's rides (P-AUDIO, docs/fusion-ports.md)
  A.register('ride.boost', function (ac, d, t, o) {      // booster tyres grab the train: a rising whoosh and the drive's whine
    var g = o.gain, p = rnd(0.95, 1.05);
    noise(ac, d, t, { dur: 0.55, hold: 0.12, gain: 0.5 * g, filter: 'bandpass', freq: 380 * p, freqEnd: 2600 * p, q: 1.1, attack: 0.04 });
    tone(ac, d, t + 0.02, { freq: 210 * p, freqEnd: 520 * p, dur: 0.5, hold: 0.15, type: 'sawtooth', gain: 0.03 * g, attack: 0.05 });
  }, { bus: 'amb', weight: 2, dur: 0.6, minGap: 300 });
  A.register('ride.liftFail', function (ac, d, t, o) {  // the lift motor gives out: a metal clank, then the chain rattles to a stop
    var g = o.gain, f = [640, 1120, 1830], i;
    thump(ac, d, t, 120, 48, 0.3, 0.3 * g);
    for (i = 0; i < 3; i++) noise(ac, d, t + 0.006 * i, { dur: 0.35 + 0.12 * i, gain: 0.5 * g, filter: 'bandpass', freq: f[i] * rnd(0.96, 1.04), q: 16 });
    for (i = 0, t += 0.3; i < 6; i++) {                  // ever slower clicks
      noise(ac, d, t, { dur: 0.025, gain: 0.4 * g * (1 - i * 0.12), filter: 'bandpass', freq: 1800 * rnd(0.93, 1.07), q: 6 });
      t += 0.07 + i * 0.035;
    }
  }, { weight: 10, dur: 1.3, minGap: 1500 });
  A.register('ride.doors', function (ac, d, t, o) {     // a door rolls along its track and meets the frame
    var g = o.gain, p = rnd(0.93, 1.07);
    noise(ac, d, t, { dur: 0.42, hold: 0.25, gain: 0.32 * g, filter: 'bandpass', freq: 520 * p, q: 1.6, attack: 0.05 });
    thump(ac, d, t + 0.42, 130 * p, 60, 0.14, 0.24 * g);
    noise(ac, d, t + 0.42, { dur: 0.05, gain: 0.4 * g, filter: 'bandpass', freq: 1300 * p, q: 3 });
  }, { bus: 'amb', weight: 3, dur: 0.6, minGap: 400 });
  A.register('ride.doorsJam', function (ac, d, t, o) {  // a jammed door: somebody bangs on it, it rattles and will not move
    var g = o.gain;
    for (var i = 0; i < 3; i++) {
      thump(ac, d, t + i * 0.19, 105, 55, 0.12, 0.3 * g);
      noise(ac, d, t + i * 0.19, { dur: 0.08, gain: 0.5 * g, filter: 'bandpass', freq: 900 * rnd(0.95, 1.05), q: 2.5 });
    }
    noise(ac, d, t + 0.62, { dur: 0.3, gain: 0.25 * g, filter: 'bandpass', freq: 2300, q: 6, attack: 0.01 });
  }, { weight: 7, dur: 0.95, minGap: 1500 });
  A.register('guest.coin', function (ac, d, t, o) {     // o.n guests (1..2) each drop a coin: two bright notes
    var n = clamp(o.n || 1, 1, 2), g = o.gain;
    for (var i = 0; i < n; i++) {
      var u = t + i * rnd(0.11, 0.16), p = rnd(0.97, 1.03);
      tone(ac, d, u, { freq: 1976 * p, dur: 0.2, type: 'sine', gain: 0.07 * g, attack: 0.002 });
      tone(ac, d, u + 0.06, { freq: 2637 * p, dur: 0.3, type: 'sine', gain: 0.06 * g, attack: 0.002 });
    }
  }, { bus: 'amb', weight: 4, dur: 0.55, minGap: 120 });
  A.register('atm', function (ac, d, t, o) {            // the cash machine: three key beeps, the notes counted out
    var g = o.gain, i;
    for (i = 0; i < 3; i++) tone(ac, d, t + i * 0.12, { freq: 1400, dur: 0.06, type: 'square', gain: 0.025 * g, attack: 0.002 });
    noise(ac, d, t + 0.42, { dur: 0.4, hold: 0.25, gain: 0.25 * g, filter: 'bandpass', freq: 3000, q: 2.5, attack: 0.02 });
  }, { bus: 'amb', weight: 4, dur: 0.85, minGap: 900 });
  A.register('shop.bell', function (ac, d, t, o) {      // a shop door's bell (the first aid room)
    bell(ac, d, t, 2349, 0.35, 0.08 * o.gain);
    bell(ac, d, t + 0.09, 2794, 0.45, 0.07 * o.gain);
  }, { bus: 'amb', weight: 4, dur: 0.6, minGap: 900 });
  // Kart races: the starter's horn, a kart opening its throttle to overtake, the bell for the winner.
  A.register('race.start', function (ac, d, t, o) {
    var g = o.gain, lp = biquad(ac, 'lowpass', 2400, 0.8);
    lp.connect(d);
    tone(ac, lp, t, { freq: 466, dur: 0.6, hold: 0.45, type: 'sawtooth', gain: 0.09 * g, attack: 0.015 });
    tone(ac, lp, t, { freq: 587, dur: 0.6, hold: 0.45, type: 'sawtooth', gain: 0.07 * g, attack: 0.015 });
    tone(ac, lp, t + 0.45, { freq: 70, freqEnd: 190, dur: 0.8, hold: 0.1, type: 'sawtooth', gain: 0.12 * g, attack: 0.05 });   // the field revs away
  }, { bus: 'amb', weight: 3, dur: 1.3, minGap: 2000 });
  A.register('kart.rev', function (ac, d, t, o) {
    var g = o.gain, p = rnd(0.92, 1.08), lp = biquad(ac, 'lowpass', 1100, 1);
    lp.connect(d);
    tone(ac, lp, t, { freq: 95 * p, freqEnd: 230 * p, dur: 0.45, hold: 0.1, type: 'sawtooth', gain: 0.14 * g, attack: 0.03 });
    noise(ac, d, t, { dur: 0.4, hold: 0.1, gain: 0.12 * g, filter: 'bandpass', freq: 300 * p, freqEnd: 700 * p, q: 2, attack: 0.03 });
  }, { bus: 'amb', weight: 2, dur: 0.5, minGap: 350 });
  A.register('race.finish', function (ac, d, t, o) {    // a hand bell rung over the line, and some cheering
    var g = o.gain;
    for (var i = 0; i < 6; i++) tone(ac, d, t + i * 0.11, { freq: i & 1 ? 1760 : 1865, dur: 0.16, type: 'triangle', gain: 0.12 * g, attack: 0.002 });
    noise(ac, d, t + 0.2, { dur: 1.2, hold: 0.4, gain: 0.18 * g, kind: 'pink', filter: 'bandpass', freq: 1400, q: 0.6, attack: 0.25 });
  }, { weight: 7, dur: 1.45, minGap: 2000 });

  // ---- birds: one oscillator sings a short phrase; o.kind picks the species
  function chirp(osc, g, t, f0, f1, len, amp) {
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + Math.min(0.012, len * 0.3));
    g.gain.linearRampToValueAtTime(0, t + len);
  }
  var BIRDS = 5;
  A.register('bird', function (ac, d, t, o) {
    var kind = o.kind === undefined ? Math.floor(Math.random() * BIRDS) : o.kind, osc = ac.createOscillator(), g = ac.createGain();
    var a = 0.09 * o.gain, p = rnd(0.9, 1.12), u = t, i, n;
    osc.type = 'sine';
    g.gain.setValueAtTime(0, t);
    if (kind === 0) {                       // see-saw: high, low, three times
      for (i = 0; i < 3; i++) { chirp(osc, g, u, 4250 * p, 4050 * p, 0.09, a); u += 0.13; chirp(osc, g, u, 3320 * p, 3200 * p, 0.11, a * 0.9); u += 0.18; }
    } else if (kind === 1) {                // a falling run of quick notes
      n = 6 + Math.floor(Math.random() * 4);
      for (i = 0; i < n; i++) { var f = (5300 - i * 210) * p; chirp(osc, g, u, f, f * 0.84, 0.05, a); u += 0.08; }
    } else if (kind === 2) {                // a trill and a long slur down
      for (i = 0; i < 10; i++) { chirp(osc, g, u, 3900 * p, 4450 * p, 0.035, a * 0.8); u += 0.055; }
      chirp(osc, g, u + 0.03, 4700 * p, 2800 * p, 0.2, a); u += 0.25;
    } else if (kind === 3) {                // a dove: three soft coos
      osc.type = 'triangle'; a *= 1.5; p = rnd(0.95, 1.05);
      chirp(osc, g, u, 470 * p, 450 * p, 0.26, a * 0.7); u += 0.36;
      chirp(osc, g, u, 525 * p, 445 * p, 0.46, a); u += 0.58;
      chirp(osc, g, u, 452 * p, 430 * p, 0.3, a * 0.7); u += 0.32;
    } else {                                // cheeps at uneven intervals
      n = 3 + Math.floor(Math.random() * 3);
      for (i = 0; i < n; i++) {
        chirp(osc, g, u, 3000 * p, 4200 * p, 0.035, a);
        chirp(osc, g, u + 0.035, 4200 * p, 3150 * p, 0.04, a * 0.8);
        u += rnd(0.14, 0.3);
      }
    }
    osc.connect(g); g.connect(d);
    osc.start(t); osc.stop(u + 0.05);
  }, { bus: 'amb', weight: 1, dur: 1.5, minGap: 300 });

  // ============================================================= sfx routing
  // Sounds this file starts from events. No module has to call G.sfx for them.
  var BUILD_SOUNDS = { build: 1, remove: 1, cash: 1, 'terrain.dig': 1, 'terrain.splash': 1 };
  var built = 0, paid = null, lastLoan = -1;
  G.events.on('sfx', function (name) { if (BUILD_SOUNDS[name]) built = ms(); });
  // Money out: what the player pays through an action that made no sound of
  // its own (hiring, a campaign), and the monthly interest. Daily bills
  // (wages, running costs, stock, research) stay silent.
  G.events.on('money', function (amount, cat, where) {
    if (!amount) return;
    if (amount < 0) {
      if (cat === 'interest') G.sfx('money.out');
      else paid = { amount: amount, where: where, at: ms() };
    } else if (where && cat === 'admission') G.sfx('cash.in', where);
  });
  G.events.on('action', function (name, args, r) {
    var p = paid, b = built, now = ms();
    paid = null; built = 0;
    if (!p || !r || r.cost !== -p.amount || now - p.at > 60) return;
    if (b && now - b < 60) return;                      // it was heard as a building sound
    G.sfx('money.out', p.where || undefined);
  });
  G.events.on('loanChanged', function (loan) {
    if (lastLoan >= 0 && loan !== lastLoan) G.sfx(loan > lastLoan ? 'cash' : 'money.out');
    lastLoan = loan;
  });
  G.events.on('guestVandal', function (e) { if (e) G.sfx('guest.vandal', e); });
  // A camera on the track takes a train with riders (an empty test train passes in silence).
  G.events.on('ridePhoto', function (ride, e) { if (e && e.guests && e.guests.length) G.sfx('ride.photo', e); });
  // Breakdowns with a sound of their own, heard over the grinding motor
  // that 40-rides.js asks for with every breakdown.
  var BREAKDOWN_SOUND = { lift: 'ride.liftFail', doorsShut: 'ride.doorsJam', doorsOpen: 'ride.doorsJam' };
  G.events.on('rideBreakdown', function (e) {
    var name = e && e.ride && BREAKDOWN_SOUND[e.kind];
    if (name) G.sfx(name, G.rides.centre(e.ride));
  });
  G.events.on('kartRaceWon', function (ride) { if (ride) G.sfx('race.finish', G.rides.centre(ride)); });

  // ================================================================ buffers
  // Three loops are computed once, in plain JS, the first time they are needed.
  function makeBuffer(data, sr) {
    var buf = new AudioBuffer({ length: data.length, sampleRate: sr, numberOfChannels: 1 });
    buf.getChannelData(0).set(data);
    return buf;
  }
  // Band-pass biquad (peak gain 1) as coefficients for the loops below.
  function resonator(f, q, sr) {
    var w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    return { b: al / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - al) / a0 };
  }
  function level(out, rms) {
    var n = out.length, i, m = 0, s = 0;
    for (i = 0; i < n; i++) m += out[i];
    m /= n;
    for (i = 0; i < n; i++) { out[i] -= m; s += out[i] * out[i]; }
    var k = rms / (Math.sqrt(s / n) || 1);
    for (i = 0; i < n; i++) { var v = out[i] * k; out[i] = v > 1 ? 1 : v < -1 ? -1 : v; }
  }
  var VOWELS = [[730, 1090], [270, 2290], [530, 1840], [570, 840], [300, 870], [440, 1020], [660, 1720], [390, 1990]];
  var voiceBufs = {}, clatterBuf = null;
  // One voiced syllable added into a loop: a pulse train at a speaking pitch
  // through two vowel resonances, now and then with a consonant in front.
  function syllable(out, n, at, len, f0, glide, vw, sc, amp, rng, sr) {
    var r1 = resonator(vw[0] * sc, 7, sr), r2 = resonator(vw[1] * sc, 9, sr), ph = rng.float(), i;
    var x1 = 0, x2 = 0, p1 = 0, p2 = 0, q1 = 0, q2 = 0;
    if (rng.float() < 0.35) {                           // s, t, k: a short hiss
      var rc = resonator(rng.uniform(2800, 5200), 2, sr), cl = Math.floor(sr * rng.uniform(0.02, 0.045)), c1 = 0, c2 = 0, d1 = 0, d2 = 0;
      for (i = 0; i < cl; i++) {
        var w = rng.float() * 2 - 1, yc = rc.b * (w - c2) - rc.a1 * d1 - rc.a2 * d2, e = Math.sin(Math.PI * i / cl);
        c2 = c1; c1 = w; d2 = d1; d1 = yc;
        out[(((at - cl + i) % n) + n) % n] += amp * 0.3 * e * yc;
      }
    }
    for (i = 0; i < len; i++) {
      var u = i / len, env = u < 0.15 ? u / 0.15 : u > 0.6 ? (1 - u) / 0.4 : 1;
      ph += f0 * (1 + glide * u) / sr;
      if (ph >= 1) ph -= 1;
      var x = (ph < 0.12 ? 1 - ph / 0.12 : 0) - 0.06 + (rng.float() - 0.5) * 0.08;      // glottal pulses and a little breath
      var y1 = r1.b * (x - x2) - r1.a1 * p1 - r1.a2 * p2;
      var y2 = r2.b * (x - x2) - r2.a1 * q1 - r2.a2 * q2;
      x2 = x1; x1 = x; p2 = p1; p1 = y1; q2 = q1; q1 = y2;
      out[(at + i) % n] += amp * env * (y1 + 0.6 * y2);
    }
  }
  /**
   * A loop of voices: `phrases` speakers, each saying a run of syllables
   * (minSyl..maxSyl) at his or her own pitch, falling towards the end as
   * speech does. No words, but the rhythm and colour of people talking.
   * Seeded, so every run is equal. Two are used: 'chatter' (a few people
   * near by, phrases one can follow) and 'murmur' (many, far away).
   */
  function voices(kind) {
    if (voiceBufs[kind]) return voiceBufs[kind];
    var near = kind === 'chatter', sr = 22050, n = sr * (near ? 6 : 5), out = new Float32Array(n), rng = G.makeRng(near ? 5309 : 7411);
    var phrases = near ? 16 : 150, minSyl = near ? 3 : 1, maxSyl = near ? 7 : 1;
    for (var p = 0; p < phrases; p++) {
      var who = rng.float(), at = rng.int(n), count = minSyl + rng.int(maxSyl - minSyl + 1), amp = rng.uniform(0.3, 1);
      var f0 = who < 0.4 ? rng.uniform(95, 150) : who < 0.85 ? rng.uniform(170, 260) : rng.uniform(260, 340), sc = who < 0.4 ? 1 : who < 0.85 ? 1.16 : 1.3;
      for (var k = 0; k < count; k++) {
        var len = Math.floor(sr * rng.uniform(0.09, near ? 0.24 : 0.3));
        syllable(out, n, at, len, f0 * (1 - 0.035 * k) * rng.uniform(0.95, 1.07), rng.uniform(-0.2, 0.15), VOWELS[rng.int(VOWELS.length)], sc, amp * rng.uniform(0.6, 1), rng, sr);
        at += len + Math.floor(sr * rng.uniform(0.01, 0.07));
      }
    }
    level(out, near ? 0.13 : 0.16);
    return (voiceBufs[kind] = makeBuffer(out, sr));
  }
  /** Chain lift: twelve dog clicks in 1.2 s, each a little different. */
  function clatter() {
    if (clatterBuf) return clatterBuf;
    var sr = 22050, n = Math.round(sr * 1.2), out = new Float32Array(n), rng = G.makeRng(9127);
    for (var k = 0; k < 12; k++) {
      var start = Math.floor(sr * (k * 0.1 + rng.uniform(-0.004, 0.004))) + sr, len = Math.floor(sr * 0.05), amp = rng.uniform(0.7, 1);
      var r1 = resonator(1700 * rng.uniform(0.94, 1.06), 8, sr), r2 = resonator(2900 * rng.uniform(0.94, 1.06), 9, sr);
      var x1 = 0, x2 = 0, p1 = 0, p2 = 0, q1 = 0, q2 = 0;
      for (var i = 0; i < len; i++) {
        var x = (rng.float() * 2 - 1) * Math.exp(-i / (sr * 0.004));
        var y1 = r1.b * (x - x2) - r1.a1 * p1 - r1.a2 * p2;
        var y2 = r2.b * (x - x2) - r2.a1 * q1 - r2.a2 * q2;
        x2 = x1; x1 = x; p2 = p1; p1 = y1; q2 = q1; q1 = y2;
        out[(start + i) % n] += amp * (y1 + 0.7 * y2 + 0.02 * Math.sin(2 * Math.PI * 330 * i / sr) * Math.exp(-i / (sr * 0.012)));
      }
    }
    level(out, 0.12);
    return (clatterBuf = makeBuffer(out, sr));
  }

  // ================================================================== tunes
  // Original tunes, written for this game. Melody tokens are note[:beats]
  // (c4 = middle C, r = rest, one beat when no length is given); "|" marks a
  // bar and is only checked by the test. `chords` has one symbol per bar
  // ("Dm/G7": two in the bar); the accompaniment follows from `pat`. `tr`
  // transposes everything by semitones.
  var TUNE_DEFS = [
    { id: 'ponies', meter: 3, bpm: 172, pat: 'waltz', tr: 0,
      chords: 'C C G7 G7 G7 G7 G7 C  C C7 F F G7 G7 C C  F F C C G7 G7 C C7  F F C Am Dm G7 C C',
      mel: 'e4:2 g4 | c5:2 g4 | b4 a4 b4 | d5:3 | f5:2 d5 | b4:2 g4 | a4 b4 d5 | c5:3 | ' +
        'e4:2 g4 | c5:2 bb4 | a4:2 c5 | f5:3 | f5 e5 d5 | b4:2 d5 | c5:3 | c5 r g4 | ' +
        'a4 c5 f5 | a5:2 f5 | g5 e5 c5 | g4:3 | b4 d5 f5 | a5:2 g5 | e5:3 | e5 c5 bb4 | ' +
        'a4 c5 f5 | a5:2 f5 | g5 e5 c5 | a4:2 c5 | d5 e5 f5 | g5:2 b4 | c5:3 | c5 r:2' },
    { id: 'brassRing', meter: 3, bpm: 180, pat: 'waltz', tr: -7,
      chords: 'F F C7 C7 C7 C7 F F  F F7 Bb Gm C7 C7 F F  Bb Bb F F C7 C7 F F7  Bb Bb F Dm Gm C7 F F',
      mel: 'c5 a4:.5 c5:.5 f5 | a5:2 f5 | e5 d5:.5 e5:.5 g5 | bb5:2 g5 | e5 g5 bb5 | c6:2 bb5 | a5 g5:.5 a5:.5 f5 | c5:3 | ' +
        'c5 a4:.5 c5:.5 f5 | a5:2 c6 | d6:2 bb5 | g5 a5 bb5 | c6:2 e5 | g5 f5 e5 | f5:3 | f5 r:2 | ' +
        'd5 f5 bb5 | d6:2 bb5 | c6 a5 f5 | c5:2 f5 | e5:.5 f5:.5 g5 bb5 | g5:2 e5 | f5:.5 g5:.5 a5 c6 | a5:2 f5 | ' +
        'd5 f5 bb5 | d6:2 bb5 | c6 a5 f5 | d5:2 f5 | bb5 a5 g5 | e5:2 g5 | f5:3 | f5 r:2' },
    { id: 'teacup', meter: 2, bpm: 132, pat: 'polka', tr: -5,
      chords: 'G G D7 D7 D7 D7 G G  G G C C D7 D7 G G  C C G G D7 D7 G G7  C C G Em Am D7 G G',
      mel: 'd5:.5 b4:.5 d5:.5 g5:.5 | b5:.5 g5:.5 d5 | c5:.5 a4:.5 c5:.5 f#5:.5 | a5:.5 f#5:.5 d5 | d5:.5 f#5:.5 a5:.5 c6:.5 | b5:.5 a5:.5 f#5:.5 d5:.5 | g5:.5 b5:.5 d6:.5 b5:.5 | g5 r | ' +
        'd5:.5 b4:.5 d5:.5 g5:.5 | b5:.5 g5:.5 d6 | e6:.5 c6:.5 g5:.5 e5:.5 | c5:.5 e5:.5 g5 | f#5:.5 a5:.5 c6:.5 a5:.5 | f#5:.5 e5:.5 d5:.5 f#5:.5 | g5:.5 d5:.5 b4:.5 d5:.5 | g5 r | ' +
        'e5 g5:.5 e5:.5 | c6 g5 | d5 g5:.5 d5:.5 | b5 g5 | a5:.5 g5:.5 f#5:.5 e5:.5 | d5:.5 f#5:.5 a5 | b5:.5 a5:.5 g5:.5 b5:.5 | d6 b5 | ' +
        'e5 g5:.5 e5:.5 | c6 e6 | d6:.5 b5:.5 g5:.5 b5:.5 | e5 g5:.5 b5:.5 | c6:.5 b5:.5 a5:.5 e5:.5 | f#5:.5 a5:.5 c6:.5 a5:.5 | g5:.5 b5:.5 d6:.5 b5:.5 | g5 r' },
    { id: 'bigWheel', meter: 6, bpm: 190, pat: 'arp', tr: 0,
      chords: 'D D G D Em A7 D A7  D D G D Em A7 D D',
      mel: 'f#5:2 a5 d6:2 a5 | b5:2 a5 f#5:3 | g5:2 b5 d6:2 b5 | a5:3 f#5:3 | g5:2 f#5 e5:2 g5 | a5:2 g5 e5:3 | f#5:2 a5 d6:3 | c#6:2 b5 a5:3 | ' +
        'f#5:2 a5 d6:2 a5 | b5:2 a5 f#5:3 | g5:2 b5 d6:2 e6 | f#6:3 d6:3 | e6:2 d6 b5:2 g5 | a5:2 c#6 e6:3 | d6:3 a5:3 | d6:6' },
    { id: 'galop', meter: 2, bpm: 152, pat: 'polka', tr: -7,
      chords: 'Am Am E7 E7 E7 E7 Am Am  Am Am Dm Dm E7 E7 Am Am  C C G7 G7 G7 G7 C E7',
      mel: 'a4:.5 c5:.5 e5:.5 a5:.5 | c6:.5 b5:.5 a5 | g#5:.5 b5:.5 e5:.5 g#5:.5 | b5 e5 | d5:.5 e5:.5 g#5:.5 b5:.5 | d6:.5 b5:.5 g#5 | a5:.5 e5:.5 c5:.5 e5:.5 | a4 r | ' +
        'a4:.5 c5:.5 e5:.5 a5:.5 | c6:.5 b5:.5 a5 | d5:.5 f5:.5 a5:.5 d6:.5 | f6 d6 | e6:.5 d6:.5 b5:.5 g#5:.5 | e5:.5 g#5:.5 b5 | a5:.5 c6:.5 b5:.5 g#5:.5 | a5 r | ' +
        'e5:.5 g5:.5 c6:.5 e6:.5 | e6:.5 d6:.5 c6 | d5:.5 g5:.5 b5:.5 d6:.5 | f6:.5 d6:.5 b5 | g5:.5 a5:.5 b5:.5 d6:.5 | f6:.5 e6:.5 d6:.5 b5:.5 | c6:.5 g5:.5 e5:.5 g5:.5 | e5:.5 g#5:.5 b5' },
    { id: 'hornpipe', meter: 4, bpm: 150, pat: 'march', tr: -7,
      chords: 'D D G D D Bm E7 A7  D D G D G D A7 D',
      mel: 'd5:.75 e5:.25 f#5:.5 a5:.5 d6 a5 | b5:.5 a5:.5 f#5:.5 a5:.5 d5:2 | b5:.75 c#6:.25 d6:.5 b5:.5 g5 b5 | a5:.5 f#5:.5 d5:.5 f#5:.5 a5:2 | ' +
        'd5:.75 e5:.25 f#5:.5 a5:.5 d6 e6 | d6:.5 b5:.5 f#5:.5 b5:.5 d6:2 | e6:.5 d6:.5 b5:.5 g#5:.5 e5 g#5 | a5:.5 c#6:.5 e6:.5 c#6:.5 a5 r | ' +
        'd5:.75 e5:.25 f#5:.5 a5:.5 d6 a5 | b5:.5 a5:.5 f#5:.5 a5:.5 d5:2 | b5:.75 c#6:.25 d6:.5 b5:.5 g5 e6 | d6:.5 a5:.5 f#5:.5 a5:.5 d6:2 | ' +
        'e6:.5 d6:.5 b5:.5 g5:.5 b5 d6 | a5:.5 f#5:.5 d5:.5 f#5:.5 a5 d6 | c#6:.5 b5:.5 a5:.5 g5:.5 f#5:.5 e5:.5 c#5 | d5 f#5:.5 a5:.5 d6 r' },
    { id: 'rag', meter: 4, bpm: 184, pat: 'march', tr: -7,
      chords: 'C C F C C A7 D7 G7  C C7 F Fm C G7 C C',
      mel: 'e5:.5 g5 e5:.5 c6 g5 | e5:.5 g5 a5:.5 g5:2 | f5:.5 a5 f5:.5 c6 a5 | g5:.5 e5 c5:.5 e5:2 | ' +
        'e5:.5 g5 e5:.5 c6 e6 | c#6:.5 e6 c#6:.5 a5:2 | d6:.5 c6 a5:.5 f#5 a5 | g5:.5 b5 d6:.5 b5 g5 | ' +
        'e5:.5 g5 e5:.5 c6 g5 | e5:.5 g5 bb5:.5 g5:2 | a5:.5 c6 a5:.5 f5 a5 | ab5:.5 c6 ab5:.5 f5:2 | ' +
        'g5:.5 e5 g5:.5 c6 e6 | d6:.5 b5 g5:.5 f5 d5 | c5:.5 e5 g5:.5 c6:2 | c6 r:3' },
    { id: 'cobweb', meter: 3, bpm: 116, pat: 'waltz', tr: -12,
      chords: 'Dm Dm A7 A7 Dm Gm A7 Dm  F C Bb A7 Dm Gm A7 Dm',
      mel: 'd5:2 f5 | a5:2 f5 | e5:2 g5 | c#5:3 | d5 e5 f5 | g5:2 bb5 | a5 g5 e5 | d5:3 | ' +
        'f5:2 a5 | g5:2 e5 | f5:2 d5 | e5:2 c#5 | d5 f5 a5 | bb5:2 g5 | e5 c#5 e5 | d5:3' },
    { id: 'march', meter: 4, bpm: 126, pat: 'march', tr: 0,
      chords: 'C C F G7 C Am Dm G7  C C F G7 Em Am Dm/G7 C',
      mel: 'g4 c5 e5:1.5 d5:.5 | c5 e5 g5:2 | a5 g5:.5 f5:.5 e5 f5 | d5:2 g4 b4 | ' +
        'g4 c5 e5:1.5 d5:.5 | c5 e5 a5:2 | f5 e5:.5 d5:.5 a5 f5 | g5:3 r | ' +
        'e5 g5 c6:1.5 b5:.5 | a5 g5 e5:2 | f5 a5 c6:1.5 a5:.5 | b5 g5 d5:2 | ' +
        'e5 g5 b5:1.5 a5:.5 | a5 e5 c5 e5 | d5 f5 g5 b5 | c6:2 c5 r' },
    // Adapted from Lift Hill Tycoon (MIT), src/26_audio.js:364-412: A's
    // fairground waltz. A composes it at run time from a fixed seed over this
    // chord progression; the melody below is what that composer writes,
    // written out note for note (docs/fusion-ports.md, a-waltz). A's drum and
    // glockenspiel give way to the band organ's own snare tick and second rank.
    { id: 'promenade', meter: 3, bpm: 144, pat: 'waltz', tr: 0,
      chords: 'C C G7 G7 G7 G7 C C  C C F F C G7 C C  F F C C G7 G7 C C  F F C A7 Dm G7 C C',
      mel: 'e5 e5:.5 e5:.5 e5 | e5:3 | f5 f5:.5 f5:.5 f5 | g5:3 | g5 f5:.5 f5:.5 f5 | f5 f5:2 | e5 e5:.5 e5:.5 e5 | c5:3 | ' +
        'c5:2 c5 | c5:3 | c5:3 | f5:3 | e5:.5 e5:.5 e5 e5 | f5:2 g5 | g5:2 g5 | c6:3 | ' +
        'c6 b5 c6 | c6:.5 b5:.5 c6 c6 | c6 c6:2 | c6:3 | b5:3 | b5:3 | c6:.5 c6:.5 b5 c6 | c6:3 | ' +
        'c6:2 c6 | c6 c6:2 | c6:.5 c6:.5 b5 c6 | a5:3 | a5 a5 a5 | g5 g5:2 | g5:3 | c6:3' },
  ];
  var PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  /** 'f#5' -> MIDI note number; 'r' -> null. */
  function midiOf(s) {
    if (s === 'r') return null;
    var m = /^([a-g])([#b]?)(\d)$/.exec(s);
    if (!m) throw new Error('bad note "' + s + '"');
    return 12 * (+m[3] + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  }
  /** 'G7' -> pitch classes {root, third, fifth, sev (-1 when there is none)}. */
  function chordOf(sym, tr) {
    var m = /^([A-G])([#b]?)(m7|dim|m|7)?$/.exec(sym);
    if (!m) throw new Error('bad chord "' + sym + '"');
    var q = m[3] || '', root = (PC[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + tr + 120) % 12;
    var minor = q === 'm' || q === 'm7' || q === 'dim';
    return { root: root, third: (root + (minor ? 3 : 4)) % 12, fifth: (root + (q === 'dim' ? 6 : 7)) % 12, sev: q === '7' || q === 'm7' ? (root + 10) % 12 : -1 };
  }
  /** The MIDI note of pitch class pc inside [lo, lo + 12). */
  function inOctave(pc, lo) { return lo + (((pc - lo) % 12) + 12) % 12; }
  // Accompaniment of one bar. Voices: 1 bass, 2 off-beat chord (two notes: the bass has the root).
  function accompany(ev, pat, b0, meter, halves, tr, again, k) {
    function ch(beat) { return chordOf(halves[Math.min(halves.length - 1, Math.floor(beat / meter * halves.length))], tr); }
    function bass(b, d, c, fifth) { ev.push({ b: b0 + b, d: d, f: hz(inOctave(fifth ? c.fifth : c.root, 41)), v: 1 }); }
    function stab(b, d, c) { ev.push({ b: b0 + b, d: d, f: hz(inOctave(c.third, 55)), f2: hz(inOctave(c.sev >= 0 ? c.sev : c.fifth, 55)), v: 2 }); }
    var i, c;
    if (pat === 'waltz') {                      // oom pah pah; the bass takes the fifth when a chord repeats
      bass(0, 0.9, ch(0), again && (k & 1) === 1); stab(1, 0.42, ch(1)); stab(2, 0.42, ch(2));
    } else if (pat === 'polka') {               // oom pah oom pah in two
      bass(0, 0.45, ch(0), false); stab(0.5, 0.3, ch(0)); bass(1, 0.45, ch(1), true); stab(1.5, 0.3, ch(1));
    } else if (pat === 'march') {               // four in a bar
      bass(0, 0.8, ch(0), false); stab(1, 0.4, ch(1)); bass(2, 0.8, ch(2), halves.length < 2); stab(3, 0.4, ch(3));
    } else {                                    // 'arp': a music box picks the chord apart, one note a beat
      for (i = 0; i < meter; i++) {
        c = ch(i);
        var s = i % 6, pc = s === 0 || s === 3 ? c.root : s === 1 || s === 5 ? c.third : c.fifth;
        ev.push({ b: b0 + i, d: 1, f: hz(inOctave(pc, s === 0 ? 50 : s === 3 ? 62 : 57)), v: 1 });
      }
    }
  }
  /**
   * Compile a tune definition: {id, meter, bpm, beat (s), bars, total
   * (beats), melBeats, barBeats: [melody beats per bar], ev: [{b, d, f, f2,
   * v: 0 melody | 1 bass | 2 chord, m (MIDI, melody)}] sorted by beat}.
   */
  function compileTune(def) {
    var tr = def.tr || 0, bars = def.chords.split(/\s+/).filter(Boolean), ev = [], b = 0, barBeats = [], i, k;
    var parts = def.mel.split('|');
    for (k = 0; k < parts.length; k++) {
      var toks = parts[k].split(/\s+/).filter(Boolean), sum = 0;
      for (i = 0; i < toks.length; i++) {
        var q = toks[i].split(':'), d = q.length > 1 ? parseFloat(q[1]) : 1, m = midiOf(q[0]);
        if (!(d > 0)) throw new Error('bad length "' + toks[i] + '"');
        if (m !== null) ev.push({ b: b, d: d, f: hz(m + tr), v: 0, m: m + tr });
        b += d; sum += d;
      }
      barBeats.push(sum);
    }
    for (k = 0; k < bars.length; k++) accompany(ev, def.pat, k * def.meter, def.meter, bars[k].split('/'), tr, k > 0 && bars[k] === bars[k - 1], k);
    ev.sort(function (x, y) { return x.b - y.b || x.v - y.v; });
    return { id: def.id, meter: def.meter, bpm: def.bpm, beat: 60 / def.bpm, bars: bars.length, total: bars.length * def.meter, melBeats: b, barBeats: barBeats, chords: bars, tr: tr, ev: ev };
  }
  var TUNES = {};
  TUNE_DEFS.forEach(function (def) {
    try { TUNES[def.id] = compileTune(def); } catch (e) { G.reportError(e, 'sound:tune ' + def.id); }
  });

  // Instruments. wave: harmonic amplitudes of each rank; lv: levels; env:
  // 'organ' (held) or 'pluck'; trem: [Hz, depth]; perc: level of the snare
  // tick on the off-beat chords; oct: the second melody rank (frequency
  // factor; `always` false = only on every other pass through the tune).
  var PRESETS = {
    band: { env: 'organ', lp: 5200, trem: [5.7, 0.06], perc: 0.05, oct: 2, always: false,       // fairground band organ
      wave: { mel: [1, 0.55, 0.36, 0.22, 0.14, 0.09, 0.05, 0.03], oct: [1, 0.2, 0.06], bass: [1, 0.65, 0.28, 0.1], chord: [1, 0.4, 0.2, 0.08] },
      lv: { mel: 0.3, oct: 0.07, bass: 0.25, chord: 0.085 } },
    calliope: { env: 'organ', lp: 6500, trem: [6.4, 0.035], perc: 0, oct: 2, always: true,      // steam whistles
      wave: { mel: [1, 0.1, 0.22, 0.03, 0.07], oct: [1, 0.05, 0.08], bass: [1, 0.25, 0.3, 0.05], chord: [1, 0.12, 0.2] },
      lv: { mel: 0.24, oct: 0.035, bass: 0.17, chord: 0.06 } },
    reed: { env: 'organ', lp: 4200, trem: [5.1, 0.05], perc: 0.06, oct: 2, always: false,       // reedy street organ
      wave: { mel: [1, 0.15, 0.7, 0.1, 0.45, 0.07, 0.28, 0.05, 0.16], oct: [1, 0.1, 0.3], bass: [1, 0.5, 0.4, 0.15, 0.1], chord: [1, 0.1, 0.5, 0.05, 0.2] },
      lv: { mel: 0.27, oct: 0.06, bass: 0.27, chord: 0.085 } },
    musicbox: { env: 'pluck', lp: 9000, trem: null, perc: 0, oct: 2, always: true,              // steel comb
      wave: { mel: [1, 0, 0, 0.3, 0, 0.08], oct: [1, 0, 0.1], bass: [1, 0.1, 0, 0.15], chord: null },
      lv: { mel: 0.34, oct: 0.06, bass: 0.22, chord: 0 } },
    crypt: { env: 'organ', lp: 2600, trem: [4.1, 0.1], perc: 0, oct: 0.5, always: true,         // a wheezing harmonium
      wave: { mel: [1, 0.6, 0.32, 0.2, 0.1, 0.06], oct: [1, 0.3, 0.1], bass: [1, 0.7, 0.35, 0.15], chord: [1, 0.5, 0.25, 0.1] },
      lv: { mel: 0.27, oct: 0.12, bass: 0.26, chord: 0.08 } },
  };
  // Which rides play: the tune is tunes[ride.id % tunes.length].
  var RIDE_MUSIC = {
    carousel: { preset: 'band', tunes: ['ponies', 'brassRing'], gain: 1 },
    cups: { preset: 'band', tunes: ['teacup', 'brassRing'], gain: 0.85 },
    ferris: { preset: 'musicbox', tunes: ['bigWheel'], gain: 0.8 },
    swing: { preset: 'calliope', tunes: ['galop', 'teacup'], gain: 0.9 },
    ship: { preset: 'calliope', tunes: ['hornpipe'], gain: 0.9 },
    bumper: { preset: 'reed', tunes: ['rag', 'galop'], gain: 0.9 },
    spinner: { preset: 'reed', tunes: ['galop', 'rag'], gain: 0.85 },
    haunted: { preset: 'crypt', tunes: ['cobweb'], gain: 0.8 },
    // the flat rides of the fusion (docs/fusion-catalogue.md)
    circus: { preset: 'band', tunes: ['promenade', 'ponies'], gain: 0.95 },
    crookedHouse: { preset: 'calliope', tunes: ['galop', 'promenade'], gain: 0.75 },
    spaceRings: { preset: 'calliope', tunes: ['teacup', 'promenade'], gain: 0.8 },
    twist: { preset: 'reed', tunes: ['rag', 'galop'], gain: 0.85 },
    scrambler: { preset: 'band', tunes: ['brassRing', 'galop'], gain: 0.85 },
    enterprise: { preset: 'reed', tunes: ['galop', 'rag'], gain: 0.8 },
  };
  var TITLE_MUSIC = { key: 'title', gain: 0.55, pan: 0, tune: 'march', preset: 'band' };
  // Flat rides whose riders scream now and then: chance per second of a run.
  var THRILL = {
    ship: 0.35, swing: 0.22, spinner: 0.3, drop: 0.5, pendulum: 0.45, slide: 0.1,
    spaceRings: 0.08, twist: 0.25, scrambler: 0.25, inverterShip: 0.45, cinema3d: 0.05, enterprise: 0.4, topSpin: 0.5, launchTower: 0.55,
  };
  // Flat rides that are heard moving: [level, sweeps per cycle of the ride
  // (a swing passes twice), Hz of the whoosh]. The rest only have their music.
  var MOTION = {
    ship: [1, 2, 420], pendulum: [1, 2, 520], swing: [0.7, 1, 700], spinner: [0.8, 1, 620], drop: [0.9, 1, 380],
    ferris: [0.3, 0, 180], cups: [0.4, 1, 300], carousel: [0.3, 0, 200], bumper: [0.6, 0, 150], simulator: [0.5, 2, 260], lookout: [0.4, 0, 220],
    crookedHouse: [0.25, 1, 170], spaceRings: [0.6, 1, 560], twist: [0.8, 1, 560], scrambler: [0.8, 1, 640], inverterShip: [1, 2, 400],
    cinema3d: [0.45, 2, 240], enterprise: [0.9, 1, 480], topSpin: [1, 2, 460], launchTower: [1, 1, 330],
  };
  // Flat rides with doors that roll shut as the run starts and open as it ends.
  var DOORS = { haunted: 1, simulator: 1, crookedHouse: 1, cinema3d: 1 };
  // What a stall or facility sounds like when somebody uses it (a shop without an entry: 'shop.sale').
  var STALL = { restroom: 'shop.flush', cashMachine: 'atm', firstAid: 'shop.bell' };
  // Attractions that are quiet on purpose: a hedge maze has no machine and
  // no music, only the crowd and the birds around it.
  var QUIET = { maze: 1 };
  // How a train sounds by track family. lp / bp: [Hz at rest, Hz per m/s];
  // bp also [.., Q, level]; am: [depth, Hz at rest, Hz per m/s] (wheel
  // clack); v0..v1: the speeds between which it grows from faint to full.
  // tone: [level, Hz at rest, Hz per m/s, wave, low-pass Hz]: the voice's
  // clack oscillator is heard itself (an engine, a motor's hum); it then runs
  // at this pitch and the wheel clack follows it.
  var PROFILES = {
    steel: { lp: [160, 34], bp: [420, 46, 1.4, 1.5], am: [0.12, 4, 1.1], gain: 0.9, v0: 1.5, v1: 24 },
    wood: { lp: [140, 24], bp: [300, 26, 0.9, 1.3], am: [0.5, 3, 0.9], gain: 1, v0: 1.5, v1: 22 },
    rail: { lp: [150, 22], bp: [340, 30, 1.1, 0.7], am: [0.6, 2.5, 1.2], gain: 0.9, v0: 1, v1: 18 },       // mine train
    loco: { lp: [500, 0], bp: [1100, 0, 0.7, 1.6], am: [0.85, 1.2, 0.9], gain: 0.5, v0: 0.5, v1: 5 },      // miniature railway: chuffing
    mono: { lp: [200, 10], bp: [240, 8, 5, 1.2], am: [0.05, 6, 0], gain: 0.35, v0: 0.5, v1: 8 },
    road: { lp: [240, 12], bp: [130, 9, 5, 2.2], am: [0.7, 22, 2.2], gain: 0.5, v0: 0.5, v1: 10 },         // karts and cars
    flume: { lp: [2600, 60], bp: [1500, 50, 0.7, 1.4], am: [0.15, 3, 0.2], gain: 0.5, v0: 0.3, v1: 9 },    // boats: rushing water
    // (the fusion's types)
    kart: { lp: [260, 12], bp: [170, 14, 3, 0.5], am: [0.6, 0, 0], tone: [1.1, 36, 12, 'sawtooth', 1000], gain: 0.55, v0: 0.4, v1: 8 },   // a small two-stroke
    cable: { lp: [150, 0], bp: [250, 0, 6, 0.3], am: [0.1, 0, 0], tone: [0.9, 98, 3, 'triangle', 700], gain: 0.4, v0: 0, v1: 3 },   // a hauling rope and its motor's hum
    ghost: { lp: [130, 18], bp: [560, 12, 4, 0.9], am: [0.7, 1.6, 0.8], gain: 0.6, v0: 0.3, v1: 5 },        // old carriages creaking along
    invert: { lp: [190, 38], bp: [360, 40, 1.1, 1.8], am: [0.1, 4, 1.2], gain: 1, v0: 1.5, v1: 24 },     // the roar of wheels on a rail overhead
    swing: { lp: [170, 30], bp: [460, 40, 1.4, 1.3], am: [0.3, 0.9, 0.12], gain: 0.85, v0: 1.5, v1: 22 },  // swaying cars: a slow whoosh in the rumble
  };
  // The profile of each tracked type. A type missing here takes its family's
  // (a powered rail type: the little engine); test/audio-fusion.test.mjs
  // expects every type listed.
  var TRACK_SOUND = {
    pocketCoaster: 'steel', timberCoaster: 'wood', steelCoaster: 'steel', loopCoaster: 'steel', mineTrain: 'rail', logFlume: 'flume',
    miniRailway: 'loco', monorail: 'mono', goKarts: 'kart', carRide: 'road', launchShuttle: 'steel', hopCoaster: 'steel', raftRide: 'flume',
    standUpCoaster: 'steel', ghostTrain: 'ghost', invertedCoaster: 'invert', swingCoaster: 'swing', chairlift: 'cable',
  };
  // Tracked types whose riders shriek now and then on the way (chance per second per train with riders).
  var TRACK_THRILL = { ghostTrain: 0.08 };
  function profileOf(type) {
    var id = TRACK_SOUND[type.id];
    return PROFILES[id || (type.powered && type.family === 'rail' ? 'loco' : type.family)] || PROFILES.steel;
  }
  // Output level of each persistent voice at full strength (set by measurement, see renderMix).
  var LV = { crowd: 0.5, wash: 0.9, rain: 0.75, wind: 0.9, water: 0.7, rumble: 1, chain: 1, organ: 1.3, machine: 1 };

  // ==================================================================== rig
  // The persistent voices on one context. `instant` (offline renders) sets
  // parameters at once instead of gliding to them.
  // (`_aim` only spares a call: WebKit may drop the field with the param's
  // script wrapper, and then the same target is simply set once more.)
  function aim(rig, p, v, t, tc) {
    if (rig.instant) { p.value = v; p._aim = v; return; }
    if (p._aim !== undefined && Math.abs(p._aim - v) <= 0.0005 + Math.abs(v) * 0.01) return;
    p._aim = v;
    p.setTargetAtTime(v, t, tc);
  }
  function loop(ac, buf, rate) {
    var s = ac.createBufferSource();
    s.buffer = buf; s.loop = true;
    if (rate) s.playbackRate.value = rate;
    s.start(0, Math.random() * Math.max(0, buf.duration - 0.05));
    return s;
  }
  function gainNode(ac, v) { var g = ac.createGain(); g.gain.value = v; return g; }
  // A stereo panner, or a plain wire with a pan that does nothing where the browser has none.
  function panNode(ac) {
    if (ac.createStereoPanner) return ac.createStereoPanner();
    var g = ac.createGain();
    g.pan = { value: 0, setTargetAtTime: function () {}, cancelScheduledValues: function () {} };
    return g;
  }
  function chainTo() {
    for (var i = 0; i < arguments.length - 1; i++) arguments[i].connect(arguments[i + 1]);
  }
  function waveOf(ac, partials) {
    var cache = ac._skyWaves || (ac._skyWaves = {}), key = partials.join(','), w = cache[key];
    if (w) return w;
    var n = partials.length + 1, re = new Float32Array(n), im = new Float32Array(n);
    for (var i = 0; i < partials.length; i++) im[i + 1] = partials[i];
    return (cache[key] = ac.createPeriodicWave(re, im));
  }

  // Each builder returns {src: [source nodes], out: gain (the level), end: last node, ...}.
  function buildCrowd(ac, rig) {
    var a1 = loop(ac, voices('chatter'), 1), a2 = loop(ac, voices('murmur'), 0.84), w = loop(ac, A.noiseBuffer('pink'), 0.9);
    var near = gainNode(ac, 0.6), far = gainNode(ac, 0.7), wf = biquad(ac, 'bandpass', 650, 0.55), wash = gainNode(ac, 0), lp = biquad(ac, 'lowpass', 3500, 0.5);
    var out = gainNode(ac, 0), pan = panNode(ac);
    chainTo(a1, near, lp); chainTo(a2, far, lp); chainTo(w, wf, wash, lp); chainTo(lp, out, pan, rig.amb);
    return { src: [a1, a2, w], out: out, end: pan, pan: pan, lp: lp, wash: wash, near: near, far: far };
  }
  function buildRain(ac, rig) {
    var s = loop(ac, A.noiseBuffer('white'), 1), hp = biquad(ac, 'bandpass', 3400, 0.45), bp = biquad(ac, 'bandpass', 950, 0.7);
    var hiss = gainNode(ac, 0.5), patter = gainNode(ac, 0.5), top = biquad(ac, 'lowpass', 7500, 0.5), out = gainNode(ac, 0);
    chainTo(s, hp, hiss, top); chainTo(s, bp, patter, top); chainTo(top, out, rig.amb);
    return { src: [s], out: out, end: out, hiss: hiss, patter: patter };
  }
  function buildWind(ac, rig) {
    var s = loop(ac, A.noiseBuffer('pink'), 0.7), bp = biquad(ac, 'bandpass', 420, 1.3), out = gainNode(ac, 0);
    chainTo(s, bp, out, rig.amb);
    return { src: [s], out: out, end: out, bp: bp };
  }
  function buildWater(ac, rig) {
    var s = loop(ac, A.noiseBuffer('white'), 1.2), bp = biquad(ac, 'bandpass', 3000, 0.8), out = gainNode(ac, 0), pan = panNode(ac);
    chainTo(s, bp, out, pan, rig.amb);
    return { src: [s], out: out, end: pan, pan: pan, bp: bp };
  }
  function buildRumble(ac, rig) {
    var s = loop(ac, A.noiseBuffer('pink'), rnd(0.85, 1.15)), lp = biquad(ac, 'lowpass', 300, 0.7), bp = biquad(ac, 'bandpass', 600, 1.5);
    var gb = gainNode(ac, 0.5), am = gainNode(ac, 1), lfo = ac.createOscillator(), ld = gainNode(ac, 0), out = gainNode(ac, 0), pan = panNode(ac);
    var hp = biquad(ac, 'highpass', 70, 0.7);        // what lies below is only lost head room
    var tg = gainNode(ac, 0), tlp = biquad(ac, 'lowpass', 900, 0.8);   // the clack oscillator heard itself (profile.tone)
    lfo.type = 'triangle'; lfo.frequency.value = 8; lfo.start(0);
    chainTo(s, hp, lp, am); chainTo(hp, bp, gb, am); chainTo(lfo, ld, am.gain); chainTo(am, out, pan, rig.amb);
    chainTo(lfo, tg, tlp, out);
    return { src: [s, lfo], out: out, end: pan, pan: pan, lp: lp, bp: bp, gb: gb, lfo: lfo, ld: ld, am: am, tg: tg, tlp: tlp };
  }
  // Machinery of a flat ride in motion: a hum, and a whoosh that comes and goes with its swing.
  function buildMachine(ac, rig) {
    var s = loop(ac, A.noiseBuffer('pink'), 1), hum = biquad(ac, 'bandpass', 120, 3), bp = biquad(ac, 'bandpass', 450, 1.2);
    var gh = gainNode(ac, 0.5), sweep = gainNode(ac, 0.6), lfo = ac.createOscillator(), ld = gainNode(ac, 0), out = gainNode(ac, 0), pan = panNode(ac);
    lfo.type = 'sine'; lfo.frequency.value = 0.5; lfo.start(0);
    chainTo(s, hum, gh, out); chainTo(s, bp, sweep, out); chainTo(lfo, ld, sweep.gain); chainTo(out, pan, rig.amb);
    return { src: [s, lfo], out: out, end: pan, pan: pan, bp: bp, sweep: sweep, lfo: lfo, ld: ld };
  }
  function buildChain(ac, rig) {
    var s = loop(ac, clatter(), 1), out = gainNode(ac, 0), pan = panNode(ac);
    chainTo(s, out, pan, rig.amb);
    return { src: [s], out: out, end: pan, pan: pan, rate: s.playbackRate };
  }
  // An organ: melody, second rank, bass and two chord pipes, a tremulant and a snare tick. At most 7 sources.
  function buildOrgan(ac, rig, p) {
    var n = { src: [], v: {}, perc: null }, lp = biquad(ac, 'lowpass', p.lp, 0.4), trem = gainNode(ac, 1);
    n.out = gainNode(ac, 0); n.pan = panNode(ac); n.end = n.pan;
    chainTo(lp, trem, n.out, n.pan, rig.music);
    if (p.trem) {
      var lfo = ac.createOscillator(), depth = gainNode(ac, p.trem[1]);
      lfo.frequency.value = p.trem[0]; lfo.start(0);
      chainTo(lfo, depth, trem.gain);
      n.src.push(lfo);
    }
    [['mel', 'mel'], ['oct', 'oct'], ['bass', 'bass'], ['c1', 'chord'], ['c2', 'chord']].forEach(function (q) {
      var w = p.wave[q[1]];
      if (!w || !(p.lv[q[1]] > 0)) return;
      var osc = ac.createOscillator(), g = gainNode(ac, 0);
      osc.setPeriodicWave(waveOf(ac, w));
      osc.frequency.value = 220;
      chainTo(osc, g, lp);
      osc.start(0);
      n.src.push(osc);
      n.v[q[0]] = { osc: osc, g: g.gain };
    });
    if (p.perc) {
      var s = loop(ac, A.noiseBuffer('white'), 1), hp = biquad(ac, 'highpass', 4500, 0.7), pg = gainNode(ac, 0);
      chainTo(s, hp, pg, trem);
      n.src.push(s);
      n.perc = pg.gain;
    }
    return n;
  }
  function strike(voice, f, T, d, lv, env) {
    if (!voice) return;
    voice.osc.frequency.setValueAtTime(f, T);
    if (env === 'pluck') {
      voice.g.setTargetAtTime(lv, T, 0.002);
      voice.g.setTargetAtTime(0, T + 0.012, Math.min(0.5, 0.12 + d * 0.5));
    } else {
      voice.g.setTargetAtTime(lv, T, 0.007);
      voice.g.setTargetAtTime(0, T + d - Math.min(0.06, d * 0.35), 0.014);
    }
  }

  function Voice(rig, count, build) {
    this.rig = rig; this.count = count; this.build = build;
    this.n = null; this.idle = 0; this.key = null; this.c = null;
  }
  /** The voice's nodes, built on demand (null if that would break the cap). */
  Voice.prototype.on = function () {
    if (!this.n) {
      if (this.rig.live + this.count > Rig.CAP) return null;
      this.n = this.build(this.rig.ac, this.rig);
      this.rig.add(this.n.src.length);
    }
    this.idle = 0;
    return this.n;
  };
  /** Nothing to play: fade out, and release the nodes after KEEP seconds. */
  Voice.prototype.rest = function (t, dt) {
    var n = this.n;
    if (!n) return;
    aim(this.rig, n.out.gain, 0, t, 0.12);
    this.idle += dt;
    if (this.idle >= KEEP) { this.rig.drop(n); this.n = null; }
  };

  function Organ(rig) {
    this.rig = rig; this.n = null; this.idle = 0; this.key = null; this.c = null;
    this.cur = null; this.tune = null; this.preset = null; this.epoch = 0; this.until = 0; this.fade = 0; this.hushed = false;
  }
  /** Cancel what is scheduled and let the pipes fall silent. */
  Organ.prototype.hush = function (t) {
    var v = this.n.v;
    for (var k in v) {
      v[k].g.cancelScheduledValues(t);
      v[k].g.setTargetAtTime(0, t, 0.03);
      v[k].osc.frequency.cancelScheduledValues(t);
    }
    if (this.n.perc) { this.n.perc.cancelScheduledValues(t); this.n.perc.setTargetAtTime(0, t, 0.01); }
    this.hushed = true;
  };
  Organ.prototype.run = function (t, dt) {
    var rig = this.rig, c = this.c, n = this.n;
    if (this.fade) {                                    // the nodes of the previous ride are fading
      if (t < this.fade) return;
      rig.drop(n); n = this.n = null; this.fade = 0;
    }
    if (!c) {
      if (!n) { this.cur = null; return; }
      if (!this.hushed) this.hush(t);
      aim(rig, n.out.gain, 0, t, 0.15);
      this.idle += dt;
      if (this.idle >= KEEP) { rig.drop(n); this.n = null; this.cur = null; }
      return;
    }
    var sig = c.key + '|' + c.tune + '|' + c.preset;
    if (n && this.cur !== sig) {                        // another ride (or another tune) takes the slot: fade, then rebuild
      this.hush(t);
      n.out.gain.cancelScheduledValues(t);
      n.out.gain.setTargetAtTime(0, t, 0.04);
      n.out.gain._aim = 0;
      this.fade = t + 0.3;
      return;
    }
    if (!n) {
      if (rig.live + 7 > Rig.CAP) return;
      this.preset = PRESETS[c.preset] || PRESETS.band;
      this.tune = TUNES[c.tune] || TUNES.ponies;
      n = this.n = buildOrgan(rig.ac, rig, this.preset);
      rig.add(n.src.length);
      this.cur = sig;
      // The place in the tune is a function of the audio clock and the ride,
      // so a ride scrolled out of earshot and back has played on meanwhile.
      // (An offline render and the title tune start at the first bar.)
      var len = this.tune.total * this.tune.beat;
      this.epoch = rig.instant || typeof c.key !== 'number' ? t + START : -(((c.key * 7919) % 997) / 997) * len;
      this.hushed = true;
    }
    if (this.hushed) { this.until = t + START; this.hushed = false; }
    this.idle = 0;
    aim(rig, n.out.gain, LV.organ * c.gain, t, 0.25);
    aim(rig, n.pan.pan, c.pan, t, 0.3);
    if (!rig.instant) this.schedule(t + AHEAD, t);
  };
  /** Schedule every note that starts before `to` and has not been scheduled yet. */
  Organ.prototype.schedule = function (to, now) {
    var tune = this.tune, beat = tune.beat, len = tune.total * beat, ev = tune.ev, from = this.until;
    if (now !== undefined && from < now) from = now + 0.01;        // the page stalled: do not play the past
    if (!this.n || to <= from) return;
    for (var k = Math.floor((from - this.epoch) / len); ; k++) {
      var base = this.epoch + k * len;
      if (base >= to) break;
      for (var i = 0; i < ev.length; i++) {
        var T = base + ev[i].b * beat;
        if (T < from) continue;
        if (T >= to) break;
        this.note(ev[i], T, k);
      }
    }
    this.until = to;
  };
  Organ.prototype.note = function (e, T, k) {
    var v = this.n.v, p = this.preset, d = e.d * this.tune.beat;
    this.rig.notes++;
    if (e.v === 0) {
      strike(v.mel, e.f, T, d, p.lv.mel, p.env);
      if (p.always || (k & 1)) strike(v.oct, e.f * p.oct, T, d, p.lv.oct, p.env);
    } else if (e.v === 1) strike(v.bass, e.f, T, d, p.lv.bass, p.env);
    else {
      strike(v.c1, e.f, T, d, p.lv.chord, p.env);
      strike(v.c2, e.f2, T, d, p.lv.chord, p.env);
      if (this.n.perc) { this.n.perc.setValueAtTime(p.perc, T); this.n.perc.setTargetAtTime(0, T + 0.004, 0.018); }
    }
  };

  function Rig(ac, amb, music, instant) {
    var i;
    this.ac = ac; this.amb = amb; this.music = music; this.instant = !!instant;
    this.live = 0;            // persistent source nodes running now
    this.peak = 0;            // most that ever ran at once
    this.notes = 0;           // music events scheduled so far
    this.gust = 0.5; this.gustAt = 0;
    this.crowd = new Voice(this, 3, buildCrowd);
    this.rain = new Voice(this, 1, buildRain);
    this.wind = new Voice(this, 1, buildWind);
    this.water = new Voice(this, 1, buildWater);
    this.machine = new Voice(this, 2, buildMachine);
    this.rumble = []; this.chain = []; this.organ = [];
    for (i = 0; i < RUMBLES; i++) this.rumble.push(new Voice(this, 2, buildRumble));
    for (i = 0; i < CHAINS; i++) this.chain.push(new Voice(this, 1, buildChain));
    for (i = 0; i < ORGANS; i++) this.organ.push(new Organ(this));
  }
  /** Most persistent source nodes that can run at once. */
  Rig.CAP = 3 + 1 + 1 + 1 + 2 + RUMBLES * 2 + CHAINS + ORGANS * 7;
  Rig.prototype.add = function (k) { this.live += k; if (this.live > this.peak) this.peak = this.live; };
  Rig.prototype.drop = function (n) {
    for (var i = 0; i < n.src.length; i++) { try { n.src[i].stop(); } catch (e) { /* already stopped */ } }
    try { n.end.disconnect(); } catch (e2) { /* context closed */ }
    this.live -= n.src.length;
  };
  // Give each candidate a slot: one that already plays it keeps it (no
  // jumps), the rest go to free slots. cands: loudest first, at most as
  // many as there are slots.
  function assign(list, cands) {
    var i, j, s;
    for (j = 0; j < cands.length; j++) cands[j].used = false;
    for (i = 0; i < list.length; i++) {
      s = list[i]; s.c = null;
      if (s.key === null) continue;
      for (j = 0; j < cands.length; j++) if (!cands[j].used && cands[j].key === s.key) { s.c = cands[j]; cands[j].used = true; break; }
      if (!s.c) s.key = null;
    }
    for (j = 0; j < cands.length; j++) {
      if (cands[j].used) continue;
      for (i = 0; i < list.length; i++) {
        s = list[i];
        if (s.key === null && !s.c) { s.key = cands[j].key; s.c = cands[j]; cands[j].used = true; break; }
      }
    }
  }
  /** Steer every voice towards a scene (see analyse) at audio time t; dt = seconds since the last call. */
  Rig.prototype.apply = function (sc, t, dt) {
    var n, i, v, c, p;
    if (sc.crowd > 0.004 && (n = this.crowd.on())) {
      aim(this, n.out.gain, LV.crowd * sc.crowd, t, 0.35);
      aim(this, n.pan.pan, sc.crowdPan, t, 0.4);
      aim(this, n.wash.gain, LV.wash * sc.crowd * sc.crowd, t, 0.4);
      aim(this, n.near.gain, 1.1 * sc.close, t, 0.4);                  // close by: people talking
      aim(this, n.far.gain, 0.3 + 0.7 * sc.crowd, t, 0.4);             // many, or far: a murmur
      aim(this, n.lp.frequency, 1500 + 3800 * sc.close, t, 0.3);
    } else this.crowd.rest(t, dt);
    if (sc.rain > 0.01 && (n = this.rain.on())) {
      aim(this, n.out.gain, LV.rain * Math.pow(sc.rain, 0.6), t, 0.8);
      aim(this, n.patter.gain, 0.25 + 0.5 * sc.close, t, 0.5);
      aim(this, n.hiss.gain, 0.6 - 0.25 * sc.close, t, 0.5);
    } else this.rain.rest(t, dt);
    if (sc.wind > 0.01 && (n = this.wind.on())) {
      if (t >= this.gustAt) { this.gust = Math.random(); this.gustAt = t + rnd(0.8, 2.2); }
      var gust = this.instant ? 0.6 : this.gust;
      aim(this, n.out.gain, LV.wind * sc.wind * (0.55 + 0.45 * gust), t, 0.7);
      aim(this, n.bp.frequency, 300 + 260 * gust + 200 * sc.wind, t, 0.8);
    } else this.wind.rest(t, dt);
    if (sc.water > 0.01 && (n = this.water.on())) {
      aim(this, n.out.gain, LV.water * sc.water, t, 0.3);
      aim(this, n.pan.pan, sc.waterPan, t, 0.4);
      aim(this, n.bp.frequency, 1100 + 1700 * sc.waterTone, t, 0.4);
    } else this.water.rest(t, dt);
    c = sc.machine;
    if (c && c.gain > 0.01 && (n = this.machine.on())) {
      aim(this, n.out.gain, LV.machine * c.gain, t, 0.3);
      aim(this, n.pan.pan, c.pan, t, 0.4);
      aim(this, n.bp.frequency, c.tone, t, 0.5);
      aim(this, n.lfo.frequency, c.rate || 0.2, t, 0.5);
      aim(this, n.ld.gain, c.rate ? 0.5 : 0, t, 0.5);          // (a steady ride has no sweep)
    } else this.machine.rest(t, dt);

    assign(this.rumble, sc.rumble);
    for (i = 0; i < this.rumble.length; i++) {
      v = this.rumble[i]; c = v.c;
      n = c ? v.on() : null;
      if (!n) { v.rest(t, dt); continue; }
      p = c.prof;
      aim(this, n.out.gain, LV.rumble * c.gain, t, 0.12);
      aim(this, n.pan.pan, c.pan, t, 0.15);
      aim(this, n.lp.frequency, p.lp[0] + p.lp[1] * c.v, t, 0.15);
      aim(this, n.bp.frequency, p.bp[0] + p.bp[1] * c.v, t, 0.15);
      aim(this, n.bp.Q, p.bp[2], t, 0.1);
      aim(this, n.gb.gain, p.bp[3], t, 0.1);
      var tn = p.tone, wave = tn ? tn[3] : 'triangle';
      if (n.lfo.type !== wave) n.lfo.type = wave;
      aim(this, n.lfo.frequency, tn ? tn[1] + tn[2] * c.v : p.am[1] + p.am[2] * c.v, t, 0.15);
      aim(this, n.tg.gain, tn ? tn[0] : 0, t, 0.1);
      if (tn) aim(this, n.tlp.frequency, tn[4], t, 0.1);
      aim(this, n.ld.gain, p.am[0] / 2, t, 0.1);
      aim(this, n.am.gain, 1 - p.am[0] / 2, t, 0.1);
    }
    assign(this.chain, sc.chain);
    for (i = 0; i < this.chain.length; i++) {
      v = this.chain[i]; c = v.c;
      n = c ? v.on() : null;
      if (!n) { v.rest(t, dt); continue; }
      aim(this, n.out.gain, LV.chain * c.gain, t, 0.1);
      aim(this, n.pan.pan, c.pan, t, 0.15);
      aim(this, n.rate, c.rate, t, 0.2);
    }
    assign(this.organ, sc.organ);
    for (i = 0; i < this.organ.length; i++) this.organ[i].run(t, dt);
  };
  /** Offline renders: schedule the music of every playing organ up to time `to`. */
  Rig.prototype.schedule = function (to) {
    for (var i = 0; i < this.organ.length; i++) if (this.organ[i].n) this.organ[i].schedule(to);
  };
  Rig.prototype.dispose = function () {
    var all = [this.crowd, this.rain, this.wind, this.water, this.machine].concat(this.rumble, this.chain, this.organ);
    for (var i = 0; i < all.length; i++) if (all[i].n) { this.drop(all[i].n); all[i].n = null; }
  };

  // ================================================================== scene
  // What the main view shows, as numbers for the rig:
  //   crowd 0..1, crowdPan, guests (weighted head count)
  //   rain, wind, water 0..1 (waterPan; waterTone 1 = fountains, 0 = open water)
  //   machine: the loudest flat ride in motion {gain, pan, tone (Hz), rate (sweeps per second)} or null
  //   rumble / chain / organ: candidates [{key, gain, pan, ...}], loudest first, one per slot
  //   shots: one-shots to play now [{name, gain, pan, ...}]
  function emptyScene() {
    return {
      zoom: 1, zoomGain: 1, close: 1, title: false, guests: 0, trains: 0, green: 0,
      crowd: 0, crowdPan: 0, rain: 0, wind: 0, water: 0, waterPan: 0, waterTone: 1, birds: 0,
      machine: null, flume: 0, flumePan: 0,
      rumble: [], chain: [], organ: [], shots: [],
    };
  }
  // Screen position of a world point as an affine map, set up once per pass.
  var P = { ox: 0, oy: 0, xx: 0, xy: 0, yx: 0, yy: 0, zy: 0, hw: 1, hh: 1, g: 0, p: 0 };
  function project(view) {
    var o = view.worldToScreen(0, 0, 0), a = view.worldToScreen(1, 0, 0), b = view.worldToScreen(0, 1, 0), c = view.worldToScreen(0, 0, 1);
    P.ox = o.x; P.oy = o.y; P.xx = a.x - o.x; P.xy = a.y - o.y; P.yx = b.x - o.x; P.yy = b.y - o.y; P.zy = c.y - o.y;
    P.hw = view.w / 2 || 1; P.hh = view.h / 2 || 1;
  }
  /** How well a world point is heard: P.g (1 in the middle of the screen, 0 a screen away) and its pan P.p. Returns P.g. */
  function hear(x, y, z) {
    var dx = (P.ox + P.xx * x + P.yx * y - P.hw) / P.hw, dy = (P.oy + P.xy * x + P.yy * y + P.zy * z - P.hh) / P.hh;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d >= FAR) { P.g = 0; return 0; }
    P.g = d <= NEAR ? 1 : 1 - (d - NEAR) / (FAR - NEAR);
    P.p = dx > 1.14 ? 0.8 : dx < -1.14 ? -0.8 : dx * 0.7;
    return P.g;
  }

  // Fountains, trees and open water change rarely: one map scan when the map changed.
  var scen = { dirty: true, at: -1e9, w: 0, h: 0, cw: 0, ch: 0, trees: null, lake: null, fountains: [] };
  function scanScenery() {
    var M = G.map, w = M.W, h = M.H, els = M.els, base = M.base, water = M.water, cw = Math.ceil(w / CELL), ch = Math.ceil(h / CELL);
    var trees = new Uint16Array(cw * ch), lake = new Uint16Array(cw * ch), fountains = [];
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var i = y * w + x, c = Math.floor(y / CELL) * cw + Math.floor(x / CELL), l = els[i];
        if (water[i] > base[i]) lake[c]++;
        if (!l) continue;
        for (var k = 0; k < l.length; k++) {
          var el = l[k], id = el.k;
          if (el.t !== 'scenery' || typeof id !== 'string') continue;
          if (id.lastIndexOf('tree.', 0) === 0) trees[c]++;
          else if (id.lastIndexOf('fountain.', 0) === 0 && fountains.length < 64) fountains.push({ x: x + 0.5, y: y + 0.5, z: el.z });
        }
      }
    }
    scen.w = w; scen.h = h; scen.cw = cw; scen.ch = ch; scen.trees = trees; scen.lake = lake; scen.fountains = fountains; scen.dirty = false;
  }
  G.events.on('mapChanged', function () { scen.dirty = true; });
  G.events.on('mapReset', function () { scen.dirty = true; scen.at = -1e9; });

  var trainMem = {}, rideMem = {}, passNo = 0, pose = {};
  function byGain(a, b) { return b.gain - a.gain; }
  function loudness(prof, v, g) {
    var sp = clamp((v - prof.v0) / (prof.v1 - prof.v0), 0, 1);
    return g * prof.gain * (0.1 + 0.9 * Math.pow(sp, 1.25));
  }
  // A cable ride is one sound, not one per chair: the rope and its motor,
  // heard from the nearest chair that moves.
  function cableOf(ride, rt, trains, len, prof, sc, rum, zg) {
    var L = rt.L, best = 0, pan = 0, v = 0;
    for (var j = 0; j < trains.length; j++) {
      var tr = trains[j], tv = tr.st === 'run' ? Math.abs(tr.v) : 0;
      if (tv < 0.25) continue;
      if (tv > v) v = tv;
      G.trains.pose(rt, (((tr.s - len / 2) % L) + L) % L, pose);
      if (hear(pose.x, pose.y, pose.z) > best) { best = P.g; pan = P.p; }
    }
    if (!v) return;
    sc.trains++;
    var loud = loudness(prof, v, best * zg);
    if (loud > 0.01) rum.push({ key: ride.id * 16, gain: loud, pan: pan, v: v, prof: prof });
  }
  function trainsOf(ride, sc, rum, chn, zg, now, dt) {
    var R = G.rides, T = G.track, tk = ride.tk, trains = tk && tk.trains;
    if (!trains || !trains.length) return;
    if (ride.broken && ride.broken.kind !== 'brakes') return;          // everything stands still
    var type = R.typeOf(ride);
    if (!type || !type.car) return;
    var rt = T.rt(ride);
    if ((!rt.closed && !type.shuttle) || !(rt.L > 0)) return;      // (a shuttle runs on an open track)
    var L = rt.L, len = ride.op.cars * type.car.len, flume = type.family === 'flume';
    if (flume && ride.status !== 'closed' && hear(ride.x + 0.5, ride.y + 0.5, ride.z)) { sc.flume += P.g; sc.flumePan += P.g * P.p; }   // water runs in the trough
    var prof = profileOf(type);
    if (type.cable) { cableOf(ride, rt, trains, len, prof, sc, rum, zg); return; }
    // A kart race: the starter's horn as the field leaves the grid (the
    // finish is heard from the sim's kartRaceWon, see below).
    var kr = tk.kr, rm = rideMem[ride.id] || (rideMem[ride.id] = { races: kr ? kr.n : 0 });
    if (kr && kr.n > rm.races && hear(ride.x + 0.5, ride.y + 0.5, ride.z)) sc.shots.push({ name: 'race.start', gain: P.g * zg, pan: P.p });
    rm.races = kr ? kr.n : 0;
    var thrill = TRACK_THRILL[type.id] || 0;
    for (var j = 0; j < trains.length; j++) {
      var tr = trains[j], key = ride.id * 16 + j, mem = trainMem[key] || (trainMem[key] = { scream: 0, splash: false, brake: false, boost: false, lane: false, v: 0 });
      var v = tr.st === 'run' ? Math.abs(tr.v) : 0, was = mem.v;
      mem.v = v;
      if (v < 0.25) continue;
      sc.trains++;
      G.trains.pose(rt, (((tr.s - len / 2) % L) + L) % L, pose);
      if (!hear(pose.x, pose.y, pose.z)) { mem.splash = mem.brake = mem.boost = mem.lane = false; continue; }
      var g = P.g * zg, pan = P.p;
      var loud = loudness(prof, v, g);
      if (loud > 0.01) rum.push({ key: key, gain: loud, pan: pan, v: v, prof: prof });
      // A kart that pulls out to overtake in a race opens its throttle.
      var lane = !!(kr && kr.cur && tr.lg !== undefined && tr.ln !== undefined && tr.lg !== tr.ln);
      if (lane && !mem.lane && v > 2) sc.shots.push({ name: 'kart.rev', gain: g, pan: pan });
      mem.lane = lane;
      var fi = T.segAt(rt, tr.s), front = rt.P[rt.PI[fi]], mid = rt.P[rt.PI[pose.i]];
      if ((front.fl & 1) || (mid.fl & 1)) chn.push({ key: key, gain: g * (flume ? 0.5 : 1), pan: pan, rate: clamp(v / (type.chainSpeed || 3), 0.7, 1.4) });
      var riders = tr.n ? tr.n.length : 0;
      // The little engine whistles as it pulls out.
      if (prof === PROFILES.loco && was < 0.25 && now - mem.scream > 4000) { mem.scream = now; sc.shots.push({ name: 'train.whistle', gain: g, pan: pan }); }
      // A gravity train that runs into a brake at speed.
      var braking = !type.powered && front.def.special === 'brake';
      if (braking && !mem.brake && v > (type.brakeSpeed || 3) + 1.5) sc.shots.push({ name: 'ride.brake', gain: g * clamp(v / 14, 0.3, 1), pan: pan });
      mem.brake = braking;
      if (riders && rt.TZ[fi] < -0.3 && v > 5.5 && now - mem.scream > 2800) {
        mem.scream = now;
        sc.shots.push({ name: 'scream', gain: g * (0.45 + 0.55 * Math.min(1, riders / 10)), pan: pan, n: riders > 6 ? 3 : riders > 2 ? 2 : 1 });
      } else if (riders && thrill && now - mem.scream > 2800 && Math.random() < thrill * dt) {
        mem.scream = now;                                // (something jumps out in the dark)
        sc.shots.push({ name: 'scream', gain: g * 0.6, pan: pan, n: 1 });
      }
      // Booster tyres take hold of the train: a whoosh and the whine of the drive.
      var boost = front.def.special === 'booster';
      if (boost && !mem.boost) sc.shots.push({ name: 'ride.boost', gain: g, pan: pan });
      mem.boost = boost;
      // (a boat into the pool at the foot of a chute; a raft into white water or under the curtain of a fall)
      var fsp = front.def.special, splash = fsp === 'splash' ? v > 2.5 : fsp === 'rapids' || fsp === 'fall';
      if (splash && !mem.splash) sc.shots.push({ name: 'ride.splash', gain: fsp === 'rapids' ? g * 0.55 : g, pan: pan });
      mem.splash = splash;
    }
  }
  // Sales: heard when the customer count of a ride or stall in earshot went
  // up since the last pass. A stall rings its till (STALL: a facility its
  // own sound) once a pass; every paying guest beyond that, and every guest
  // who pays a ride's ticket, drops a coin (A's per-guest coin cue).
  var shopMem = {};
  function salesOf(ride, sc, zg) {
    var shop = ride.kind !== 'tracked' && ride.kind !== 'flat', c = shop ? null : G.rides.centre(ride);
    if (ride.status !== 'open' || !(shop ? hear(ride.x + 0.5, ride.y + 0.5, ride.z + 1) : hear(c.x, c.y, c.z + 1))) { shopMem[ride.id] = undefined; return; }
    var n = ride.st ? ride.st.cust : 0, was = shopMem[ride.id];
    shopMem[ride.id] = n;
    if (was === undefined || n <= was) return;
    var g = 0.8 * P.g * zg, coins = n - was;
    if (shop) {
      var name = STALL[ride.type] || (ride.kind === 'shop' ? 'shop.sale' : null);
      if (name) sc.shots.push({ name: name, gain: g, pan: P.p });
      if (ride.kind !== 'shop') return;
      coins--;
    } else if (!(G.rides.priceOf(ride) > 0)) return;
    if (coins > 0) sc.shots.push({ name: 'guest.coin', gain: g * 0.8, pan: P.p, n: Math.min(2, coins) });
  }
  function musicZoom(zoom) { return zoom >= 2 ? 1 : zoom >= 1 ? 0.85 : zoom >= 0.5 ? 0.5 : 0.22; }
  function flatOf(ride, sc, org, zg, dt) {
    var m = RIDE_MUSIC[ride.type], th = THRILL[ride.type], mo = MOTION[ride.type], dr = DOORS[ride.type], rm = rideMem[ride.id];
    if ((!m && !th && !mo && !dr) || ride.status === 'closed' || ride.broken || !hear(ride.x + ride.w / 2, ride.y + ride.h / 2, ride.z + 2)) {
      if (rm) rm.ph = undefined;
      return;
    }
    var g = P.g * zg, riders = ride.riders ? ride.riders.length : 0;
    if (dr) {                                           // the doors roll shut as a run starts, and open as it ends
      rm = rm || (rideMem[ride.id] = { races: 0 });
      if (rm.ph !== undefined && (rm.ph === 'run') !== (ride.ph === 'run')) sc.shots.push({ name: 'ride.doors', gain: g * 0.8, pan: P.p });
      rm.ph = ride.ph;
    }
    // Music carries less far than noise: the square of the distance weight,
    // and from high up only a trace of it is left.
    var mg = P.g * P.g * musicZoom(sc.zoom) * (m ? m.gain : 0);
    if (m && mg > 0.01 && ride.status === 'open') org.push({ key: ride.id, gain: mg, near: P.g * P.g, pan: P.p, tune: m.tunes[ride.id % m.tunes.length], preset: m.preset });
    if (mo && ride.ph === 'run' && g * mo[0] > (sc.machine ? sc.machine.gain : 0.01)) {
      var type = G.rides.typeOf(ride), cycle = type && type.cycleTicks > 0 ? type.cycleTicks / G.C.TICKS_PER_SEC : 3;
      sc.machine = { gain: g * mo[0], pan: P.p, tone: mo[2], rate: mo[1] / cycle };
    }
    if (th && ride.ph === 'run' && riders && Math.random() < th * dt) {
      sc.shots.push({ name: 'scream', gain: g * (0.4 + 0.5 * Math.min(1, riders / 10)), pan: P.p, n: riders > 5 ? 3 : 2 });
    }
  }
  /**
   * Read the game and a view into a scene. dt: seconds since the last pass
   * (chance events such as bird calls scale with it).
   */
  function analyse(view, dt) {
    var sc = emptyScene(), st = G.state, now = ms(), i;
    if (!st || !view || !view.w) return sc;
    project(view);
    var zg = sc.zoomGain = A.zoomGain(view.zoom);
    sc.zoom = view.zoom;
    sc.close = view.zoom >= 2 ? 1 : view.zoom >= 1 ? 0.7 : view.zoom >= 0.5 ? 0.35 : 0.12;
    sc.title = !!(G.ui && G.ui.title && G.ui.title.visible);
    passNo++;

    // ---- guests: a weighted head count of those in earshot
    var gs = st.guests && st.guests.list, ST = G.guests && G.guests.ST;
    if (gs && gs.length && ST) {
      var n = gs.length, stride = n > GUEST_SAMPLES ? Math.ceil(n / GUEST_SAMPLES) : 1, W = 0, PX = 0;
      for (i = passNo % stride; i < n; i += stride) {
        var q = gs[i], s = q.s;
        if (s === ST.RIDE || s === ST.TOILET || s === ST.AID || s === ST.HELD || s === ST.GONE) continue;
        if (hear(q.x, q.y, q.z)) { W += P.g; PX += P.g * P.p; }
      }
      sc.guests = W * stride;
      sc.crowd = zg * (1 - Math.exp(-sc.guests / 40));
      sc.crowdPan = W ? PX / W : 0;
    }

    // ---- rides: trains, music, screams
    var rides = st.rides && st.rides.list, rum = sc.rumble, chn = sc.chain, org = sc.organ;
    if (rides && G.rides) {
      for (i = 0; i < rides.length; i++) {
        var ride = rides[i];
        if (ride.kind === 'tracked') { if (G.track && G.trains) trainsOf(ride, sc, rum, chn, zg, now, dt); }
        else if (ride.kind === 'flat') flatOf(ride, sc, org, zg, dt);
        salesOf(ride, sc, zg);
      }
      rum.sort(byGain); chn.sort(byGain); org.sort(byGain);
      if (rum.length > RUMBLES) rum.length = RUMBLES;
      if (chn.length > CHAINS) chn.length = CHAINS;
      if (org.length > ORGANS) org.length = ORGANS;
      // Two tunes at once are a muddle: the nearest organ leads, and the
      // closer it is the further the others step back.
      for (i = 1; i < org.length; i++) org[i].gain *= 1 - 0.8 * org[0].near;
    }

    // ---- weather
    var wx = st.weather;
    if (wx) {
      sc.rain = clamp(wx.rain || 0, 0, 1);
      var blow = wx.kind === 'storm' ? 0.8 : wx.kind === 'rain' ? 0.32 + 0.3 * sc.rain : wx.kind === 'cloudy' ? 0.16 : wx.kind === 'fair' ? 0.08 : 0.04;
      sc.wind = clamp(blow + (1 - sc.close) * 0.3, 0, 1);       // more of it from high up
    }

    // ---- scenery: fountains, open water, trees
    var M = G.map;
    if (M && M.W) {
      if (scen.w !== M.W || scen.h !== M.H || (scen.dirty && now - scen.at > 1500)) { scanScenery(); scen.at = now; }
      var fw = 0, fp = 0, lw = 0, lp = 0, green = 0, spot = null, cz = view.cam ? view.cam.z : 0;
      for (i = 0; i < scen.fountains.length; i++) {
        var f = scen.fountains[i];
        if (hear(f.x, f.y, f.z)) { fw += P.g; fp += P.g * P.p; }
      }
      for (var cy = 0; cy < scen.ch; cy++) {
        for (var cx = 0; cx < scen.cw; cx++) {
          var ci = cy * scen.cw + cx, nt = scen.trees[ci], nw = scen.lake[ci];
          if ((!nt && !nw) || !hear(cx * CELL + CELL / 2, cy * CELL + CELL / 2, cz)) continue;
          if (nw) { var wv = P.g * Math.min(1, nw / 40); lw += wv; lp += wv * P.p; }
          if (nt) {
            var gv = P.g * Math.min(1, nt / 12);
            green += gv;
            if (Math.random() * green < gv) spot = { g: P.g, p: P.p };      // a random cell, weighted
          }
        }
      }
      // A flume in view sounds like a small fountain: water running down its trough.
      fw += 0.5 * sc.flume; fp += 0.5 * sc.flumePan;
      var fl = Math.min(1, 0.65 * Math.pow(fw, 0.6)), ll = 0.35 * Math.min(1, lw / 2.5);
      sc.water = zg * Math.min(1, fl + ll);
      sc.waterTone = fl + ll > 0 ? fl / (fl + ll) : 1;
      sc.waterPan = fw + lw > 0 ? clamp((fp + lp) / (fw + lw), -0.8, 0.8) : 0;
      sc.green = green;
      // ---- birds sing where it is green and quiet, not in the rain, less in winter
      var month = st.clock ? st.clock.month : 5, winter = month === 11 || month <= 1;
      sc.birds = 0.8 * Math.min(1, green / 2.5) * (1 - Math.min(1, sc.crowd * 1.8)) * (1 - Math.min(1, sc.rain * 5)) * (winter ? 0.25 : 1);
      if (spot && Math.random() < sc.birds * dt) sc.shots.push({ name: 'bird', gain: (0.45 + 0.55 * spot.g) * Math.sqrt(zg), pan: spot.p });
    }

    // ---- the title screen: its own tune, over a quieter park while the
    // park behind it is alive (the demo park of the first title screen). A
    // game left through "back to title" stands still: a frozen crowd makes
    // no noise, so there the tune plays alone.
    if (sc.title) {
      var still = !!(G.sim && G.sim.speed === 0);
      org.length = 0;
      org.push(TITLE_MUSIC);
      sc.shots.length = 0;
      if (still) {
        sc.crowd = sc.water = sc.wind = sc.rain = sc.birds = 0;
        sc.machine = null;
        rum.length = 0; chn.length = 0;
      } else {
        sc.crowd *= 0.5; sc.water *= 0.6; sc.wind *= 0.6;
        if (sc.machine) sc.machine.gain *= 0.5;
        for (i = 0; i < rum.length; i++) rum[i].gain *= 0.5;
        for (i = 0; i < chn.length; i++) chn[i].gain *= 0.5;
      }
    }
    return sc;
  }

  // ================================================================= driver
  var rig = null, timer = 0, lastT = 0, broken = false, scene = emptyScene();
  var perf = { passes: 0, sumMs: 0, maxMs: 0, lastMs: 0 };
  function pass() {
    var ac = A.context();
    if (!rig || !ac || broken) return;
    if (!A.worldActive() || !G.state || !G.render || !G.render.main) { lastT = 0; return; }
    var w0 = ms(), t = ac.currentTime, dt = lastT ? clamp(t - lastT, 0.02, 0.5) : PASS_MS / 1000, i;
    lastT = t;
    var amb = A.level('amb') > 0, mus = A.level('music') > 0, sc;
    try {
      sc = amb || mus ? analyse(G.render.main, dt) : emptyScene();
      if (!amb) { sc.crowd = sc.rain = sc.wind = sc.water = 0; sc.machine = null; sc.rumble.length = sc.chain.length = sc.shots.length = 0; }
      if (!mus) sc.organ.length = 0;
      rig.apply(sc, t, dt);
      for (i = 0; i < sc.shots.length; i++) A.play(sc.shots[i].name, sc.shots[i]);
      scene = sc;
    } catch (e) {
      broken = true;                         // report once; a pass that throws would throw ten times a second
      G.reportError(e, 'sound:pass');
    }
    var d = ms() - w0;
    perf.passes++; perf.sumMs += d; perf.lastMs = d;
    if (d > perf.maxMs) perf.maxMs = d;
  }
  // The computed loops and the noise buffers take about 30 ms of sums. They
  // need no AudioContext, so they are made in slices soon after boot and not
  // in the player's first click.
  var warmUp = [function () { voices('chatter'); }, function () { voices('murmur'); }, clatter,
    function () { A.noiseBuffer('pink'); }, function () { A.noiseBuffer('white'); }, function () { A.noiseBuffer('brown'); }];
  function warm() {
    var job = warmUp.shift();
    if (!job) return;
    try { job(); } catch (e) { G.reportError(e, 'sound:warm'); return; }
    setTimeout(warm, 40);
  }
  G.events.on('ready', function () { if (typeof setTimeout === 'function') setTimeout(warm, 500); });
  A.onStart(function (ac) {
    rig = new Rig(ac, A.bus('amb'), A.bus('music'), false);
    if (!timer) timer = setInterval(pass, PASS_MS);
  });
  G.events.on('gameLoaded', function () {
    trainMem = {}; shopMem = {}; rideMem = {}; scen.dirty = true; scen.at = -1e9;
    lastLoan = G.state && G.state.economy && typeof G.state.economy.loan === 'number' ? G.state.economy.loan : -1;
    paid = null; built = 0;
  });

  // ============================================================ measurement
  // A scene with every slot at full strength (worst case for levels and CPU)
  // and a calmer one that is closer to an ordinary moment in a park.
  function testScene(kind) {
    var sc = emptyScene(), full = kind !== 'typical';
    sc.crowd = full ? 1 : 0.5; sc.crowdPan = -0.1; sc.guests = full ? 3000 : 28;
    sc.rain = full ? 0.9 : 0; sc.wind = full ? 0.8 : 0.1; sc.water = full ? 1 : 0.25; sc.waterPan = 0.3;
    sc.machine = { gain: full ? 1 : 0.4, pan: 0.5, tone: 420, rate: 0.8 };
    sc.rumble.push({ key: 16, gain: full ? 1 : 0.5, pan: -0.4, v: 21, prof: PROFILES.steel });
    sc.organ.push({ key: 1, gain: full ? 1 : 0.6, pan: 0.3, tune: 'ponies', preset: 'band' });
    if (full) {
      sc.rumble.push({ key: 32, gain: 1, pan: 0.5, v: 17, prof: PROFILES.wood }, { key: 48, gain: 0.9, pan: 0, v: 7, prof: PROFILES.flume });
      sc.chain.push({ key: 64, gain: 1, pan: 0.2, rate: 1 }, { key: 80, gain: 0.8, pan: -0.6, rate: 1.2 });
      sc.organ.push({ key: 2, gain: 0.9, pan: -0.5, tune: 'galop', preset: 'reed' });
    }
    return sc;
  }
  function testShots(kind, seconds) {
    var names = ['build', 'ui.click', 'cash', 'ride.start', 'remove', 'ui.news', 'terrain.dig', 'money.out', 'ride.fixed', 'terrain.splash'];
    var amb = ['scream', 'bird', 'ride.splash', 'bird'], out = [], t, k = 0, step = kind === 'typical' ? 0.9 : 0.2;
    for (t = 0.1; t < seconds - 0.2; t += step) { out.push({ name: names[k % names.length], t: t, gain: 1, pan: ((k * 37) % 9 - 4) / 6 }); k++; }
    for (t = 0.4, k = 0; t < seconds - 1; t += kind === 'typical' ? 2.3 : 0.7) { out.push({ name: amb[k % amb.length], t: t, gain: 0.9, pan: ((k * 53) % 7 - 3) / 5, n: 3, kind: k % BIRDS }); k++; }
    if (kind !== 'typical' && seconds > 3.6) out.push({ name: 'weather.thunder', t: 0.5, gain: 1 }, { name: 'ride.crash', t: 1.2, gain: 1 }, { name: 'award.won', t: 2, gain: 1 });
    return out;
  }
  function measureBuf(buf, seconds, wallMs, rg, shots) {
    var ch = [], i;
    for (i = 0; i < 8; i++) ch.push(buf.getChannelData(i));
    return {
      seconds: seconds, renderMs: Math.round(wallMs), load: Math.round(wallMs / seconds * 10) / 10000,   // 1 = one core fully used in real time
      persistent: rg.peak, shots: shots,
      sfx: A.analyse([ch[0], ch[1]]), amb: A.analyse([ch[2], ch[3]]), music: A.analyse([ch[4], ch[5]]), out: A.analyse([ch[6], ch[7]]),
    };
  }

  var S = G.sound = {
    CAP: Rig.CAP,
    PASS_MS: PASS_MS,
    /** The compiled tunes by id (see compileTune). */
    TUNES: TUNES,
    PRESETS: PRESETS,
    PROFILES: PROFILES,
    LEVELS: LV,
    /**
     * Ride type -> {preset, tunes: [tune ids], gain}: the music of a flat
     * ride type. Add an entry to give another ride type music.
     */
    rideMusic: RIDE_MUSIC,
    /** Tracked type -> profile id (PROFILES) of its trains. */
    trackSound: TRACK_SOUND,
    /**
     * What a ride or stall type sounds like: {music, thrill, motion, doors,
     * profile, stall} (each null / false when it has none), or null for an
     * unknown type. A type with none of them is silent.
     */
    soundOf: function (typeId) {
      var type = G.rides && G.rides.type(typeId);
      if (!type) return null;
      var tracked = type.kind === 'tracked', flat = type.kind === 'flat';
      return {
        music: flat && RIDE_MUSIC[typeId] ? RIDE_MUSIC[typeId].tunes.slice() : null,
        thrill: (flat ? THRILL[typeId] : TRACK_THRILL[typeId]) || 0,
        motion: flat ? MOTION[typeId] || null : null,
        doors: !!(flat && DOORS[typeId]),
        profile: tracked ? TRACK_SOUND[typeId] || null : null,
        stall: tracked || flat ? null : STALL[typeId] || (type.kind === 'shop' ? 'shop.sale' : null),
        quiet: !!QUIET[typeId],
      };
    },
    /** True when a ride or stall type makes no sound of its own and is not quiet on purpose (QUIET). */
    silent: function (typeId) {
      var s = S.soundOf(typeId);
      return !s || !(s.music || s.thrill || s.motion || s.doors || s.profile || s.stall || s.quiet);
    },
    /** [{id, bars, meter, bpm, seconds, notes}] of every tune. */
    tunes: function () {
      return Object.keys(TUNES).map(function (id) {
        var t = TUNES[id];
        return { id: id, bars: t.bars, meter: t.meter, bpm: t.bpm, seconds: Math.round(t.total * t.beat * 10) / 10, notes: t.ev.filter(function (e) { return e.v === 0; }).length };
      });
    },
    /** The tune a ride plays ({tune, preset}) or null. */
    musicOf: function (ride) {
      var m = ride && RIDE_MUSIC[ride.type];
      return m ? { tune: m.tunes[ride.id % m.tunes.length], preset: m.preset } : null;
    },
    /** The scene of the last pass (do not mutate). */
    scene: function () { return scene; },
    /** Read the game into a scene now (tests, tools); does not play anything. */
    analyse: function (view, dt) { return analyse(view || (G.render && G.render.main), dt === undefined ? 0.1 : dt); },
    compileTune: compileTune,
    /**
     * Numbers for tools: persistent source nodes running / most ever / cap,
     * music events scheduled, the cost of the scene pass on the main thread
     * and a summary of the last scene.
     */
    stats: function () {
      return {
        started: !!rig, broken: broken, persistent: rig ? rig.live : 0, peakPersistent: rig ? rig.peak : 0, cap: Rig.CAP, notes: rig ? rig.notes : 0,
        passes: perf.passes, passMs: perf.passes ? Math.round(perf.sumMs / perf.passes * 1000) / 1000 : 0, passMaxMs: Math.round(perf.maxMs * 100) / 100,
        passesPerSecond: 1000 / PASS_MS,
        guests: Math.round(scene.guests), trains: scene.trains, crowd: Math.round(scene.crowd * 100) / 100,
        rumbles: scene.rumble.length, chains: scene.chain.length, organs: scene.organ.map(function (o) { return o.tune; }),
        machine: scene.machine ? Math.round(scene.machine.gain * 100) / 100 : 0,
        rain: scene.rain, wind: Math.round(scene.wind * 100) / 100, water: Math.round(scene.water * 100) / 100, birds: Math.round(scene.birds * 100) / 100,
      };
    },
    resetStats: function () { perf.passes = 0; perf.sumMs = 0; perf.maxMs = 0; if (rig) { rig.peak = rig.live; rig.notes = 0; } },
    /**
     * Render `seconds` of the mix offline and measure it. opts.scene: 'full'
     * (every voice at full strength; the default), 'typical', 'live' (what
     * the main view shows now) or a scene object; opts.shots: one-shots
     * [{name, t, gain, pan}] (default: a steady stream; [] for none);
     * opts.mix: mixer values (default: the current ones).
     * Resolves {seconds, renderMs, load, persistent, shots, sfx, amb, music,
     * out}: the buses before their faders and the output after master and
     * limiter, each {peak, rms, dc, clipped}. Works before any gesture.
     */
    renderMix: function (seconds, opts) {
      var OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OC) return Promise.resolve(null);
      opts = opts || {};
      seconds = seconds || 6;
      var sr = 44100, oc = new OC(8, Math.ceil(sr * seconds), sr), merger = oc.createChannelMerger(8), ins = {}, i;
      function stereo() { var g = oc.createGain(); g.channelCount = 2; g.channelCountMode = 'explicit'; return g; }
      function tap(node, at) { var sp = oc.createChannelSplitter(2); node.connect(sp); sp.connect(merger, 0, at); sp.connect(merger, 1, at + 1); }
      merger.connect(oc.destination);
      var outTap = stereo(), mix = opts.mix || A.mix(), nodes = A.graph(oc, mix, outTap);
      tap(outTap, 6);
      ['sfx', 'amb', 'music'].forEach(function (name, k) {
        ins[name] = stereo();
        ins[name].connect(nodes[name]);
        tap(ins[name], k * 2);
      });
      var kind = typeof opts.scene === 'string' ? opts.scene : 'full';
      var sc = opts.scene && typeof opts.scene === 'object' ? opts.scene : kind === 'live' ? analyse(G.render.main, 0.1) : testScene(kind);
      var rg = new Rig(oc, ins.amb, ins.music, true), shots = opts.shots || testShots(kind, seconds), weight = 0;
      rg.apply(sc, 0, 0.1);
      rg.schedule(seconds);
      for (i = 0; i < shots.length; i++) {
        var s = shots[i], info = A.info(s.name);
        if (!info || s.t >= seconds) continue;
        var dest = ins[info.bus];
        if (s.pan && oc.createStereoPanner) { var pn = oc.createStereoPanner(); pn.pan.value = s.pan; pn.connect(dest); dest = pn; }
        A.render(s.name, oc, dest, s.t, { gain: s.gain === undefined ? 1 : s.gain, n: s.n, kind: s.kind });
        weight += info.weight;
      }
      var w0 = ms();
      return oc.startRendering().then(function (buf) {
        var r = measureBuf(buf, seconds, ms() - w0, rg, { count: shots.length, sources: weight });
        r.scene = kind; r.mix = mix;
        return r;
      });
    },
    _Rig: Rig,
  };
  /** G.debug.sound(): the core's and the sound module's numbers in one object. */
  G.debug.sound = function () { return { audio: A.stats(), sound: S.stats() }; };
})();
