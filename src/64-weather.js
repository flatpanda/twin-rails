// 64-weather.js -- seeded seasonal weather (G.weather). The weather is a
// pure function of the game seed, the climate and the time, built from
// smooth value noise: fronts drift across over several days, wetness and
// temperature follow the month. It never consumes the sim RNG, so it can be
// forecast and is identical in every run of the same seed.
// State: G.state.weather (the current reading, refreshed every few ticks).
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, C = G.C, U = G.util;

  var EVERY = 5;   // ticks between refreshes
  // tBase: yearly mean in C, tAmp: summer/winter swing, wet: 0 (arid) .. 1 (soaked)
  var CLIMATES = {
    temperate: { tBase: 13, tAmp: 10, wet: 0.5 },
    warm: { tBase: 21, tAmp: 7, wet: 0.38 },
    dry: { tBase: 25, tAmp: 9, wet: 0.14 },
    wet: { tBase: 15, tAmp: 7, wet: 0.82 },
    cold: { tBase: 4, tAmp: 11, wet: 0.48 },
  };
  var KINDS = ['sunny', 'fair', 'cloudy', 'rain', 'storm'];
  var FIXED = {
    sunny: { cloud: 0.1, rain: 0 }, fair: { cloud: 0.45, rain: 0 }, cloudy: { cloud: 0.75, rain: 0 },
    rain: { cloud: 0.8, rain: 0.35 }, storm: { cloud: 1, rain: 0.9 },
  };

  // state.weather = { climate, fixed: kind | null, kind, temp (C, one decimal), cloud 0..1, rain 0..1 }
  function st() { return G.state.weather; }
  function c01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function noise(u, salt, seed) {
    var i = Math.floor(u), f = u - i;
    f = f * f * (3 - 2 * f);
    return U.lerp(U.hash01(i, salt, seed), U.hash01(i + 1, salt, seed), f);
  }
  function kindOf(cloud, rain, temp) {
    if (rain > 0.5 && temp > 9) return 'storm';
    if (rain > 0.03) return 'rain';
    return cloud > 0.56 ? 'cloudy' : cloud > 0.34 ? 'fair' : 'sunny';
  }
  /** Weather at absolute time t (days since the game started, fractional). */
  function model(t, climate, seed, fixed) {
    var cl = CLIMATES[climate] || CLIMATES.temperate;
    var month = (C.START_MONTH + t / C.DAYS_PER_MONTH) % C.MONTHS_PER_YEAR;
    var season = Math.cos((month - 6.5) / C.MONTHS_PER_YEAR * 2 * Math.PI);   // +1 in high summer
    var front = 0.62 * noise(t / 6.5, 11, seed) + 0.38 * noise(t / 2.3, 23, seed);
    var cloud = c01(front * 1.05 - 0.07 + (cl.wet - 0.5) * 0.5 - season * 0.05);
    var rain = c01((cloud - 0.67) / 0.27);
    var temp = cl.tBase + cl.tAmp * season + 7 * (noise(t / 11, 37, seed) - 0.5) - 3.5 * cloud + 1.7;
    if (fixed && FIXED[fixed]) {
      cloud = FIXED[fixed].cloud; rain = FIXED[fixed].rain;
      if (fixed === 'storm' && temp < 10) temp = 10;
    }
    cloud = Math.round(cloud * 100) / 100;
    rain = Math.round(rain * 100) / 100;
    temp = Math.round(temp * 10) / 10;
    return { kind: fixed && FIXED[fixed] ? fixed : kindOf(cloud, rain, temp), temp: temp, cloud: cloud, rain: rain };
  }
  function now() { return G.state.clock.days + G.state.clock.dayTick / C.TICKS_PER_DAY; }
  /** What a reading does to guest demand: fine warm days draw crowds, storms keep them home. */
  function demandOf(w) {
    var f;
    if (w.kind === 'storm') f = 0.55;
    else if (w.kind === 'rain') f = 0.9 - 0.3 * w.rain;
    else f = w.kind === 'sunny' ? 1.08 : w.kind === 'fair' ? 1.04 : 0.97;
    if (w.temp < 14) f *= Math.max(0.8, 1 - (14 - w.temp) * 0.012);
    else if (w.temp > 30) f *= Math.max(0.85, 1 - (w.temp - 30) * 0.02);
    return f;
  }
  // One calendar day as the forecast shows it: three readings (morning, noon,
  // afternoon); the day is named after its wettest one.
  var DAY_AT = [0.2, 0.5, 0.8];
  function dayOf(t0, climate, seed, fixed) {
    var worst = null, temp = 0, hi = -99, demand = 0;
    for (var i = 0; i < DAY_AT.length; i++) {
      var m = model(t0 + DAY_AT[i], climate, seed, fixed);
      if (!worst || m.rain > worst.rain || (m.rain === worst.rain && m.cloud > worst.cloud)) worst = m;
      temp += m.temp; demand += demandOf(m);
      if (m.temp > hi) hi = m.temp;
    }
    return {
      kind: worst.kind, rain: worst.rain, cloud: worst.cloud,
      temp: Math.round(temp / DAY_AT.length * 10) / 10, high: hi,
      demand: Math.round(demand / DAY_AT.length * 1000) / 1000,
    };
  }
  /** Calendar date `n` whole days after today: {day, month, year}. */
  function dateIn(n) {
    var c = G.state.clock, perYear = C.DAYS_PER_MONTH * C.MONTHS_PER_YEAR;
    var d = (c.year - 1) * perYear + c.month * C.DAYS_PER_MONTH + (c.day - 1) + n;
    return { day: d % C.DAYS_PER_MONTH + 1, month: Math.floor(d % perYear / C.DAYS_PER_MONTH), year: Math.floor(d / perYear) + 1 };
  }
  function refresh() {
    var w = st(), m = model(now(), w.climate, G.state.seed, w.fixed), changed = m.kind !== w.kind;
    w.kind = m.kind; w.temp = m.temp; w.cloud = m.cloud; w.rain = m.rain;
    if (changed) G.events.emit('weatherChanged', w);
  }

  G.weather = {
    KINDS: KINDS,
    CLIMATES: CLIMATES,
    /** Current weather {kind, rain 0..1, temp C, cloud 0..1, climate, fixed}; do not mutate. */
    get: function () { return st(); },
    kind: function () { return st().kind; },
    isRaining: function () { return st().rain > 0.03; },
    /** Weather `days` from now (fractional days allowed): {kind, temp, cloud, rain}. */
    forecast: function (days) {
      var w = st();
      return model(now() + (days || 0), w.climate, G.state.seed, w.fixed);
    },
    /** Pure model: weather at day `t` for a climate and seed (tests, scenario previews). */
    at: function (t, climate, seed) { return model(t, climate || 'temperate', seed | 0, null); },
    /** Pin the weather to one kind ('sunny' .. 'storm'), or null for the model. */
    setFixed: function (kind) {
      st().fixed = FIXED[kind] ? kind : null;
      refresh();
    },
    setClimate: function (climate) {
      if (CLIMATES[climate]) { st().climate = climate; refresh(); }
    },
    /** Multiplier on guest demand: fine warm days draw crowds, storms keep them home. */
    demandFactor: function () { return demandOf(st()); },
    /** The same for any reading {kind, rain, temp} (a forecast day). */
    demandOf: demandOf,
    /**
     * The coming days, tomorrow first (5 by default, at most 14):
     * [{ days, day, month, year, kind, rain, cloud, temp (mean), high, demand }].
     * A day is named after its wettest part; `demand` is what such a day does
     * to the draw of the park (demandOf, averaged over the day).
     */
    outlook: function (n) {
      var w = st(), out = [], today = G.state.clock.days;
      n = Math.max(1, Math.min(14, n === undefined ? 5 : n | 0));
      for (var i = 1; i <= n; i++) {
        var d = dayOf(today + i, w.climate, G.state.seed, w.fixed), at = dateIn(i);
        d.days = i; d.day = at.day; d.month = at.month; d.year = at.year;
        out.push(d);
      }
      return out;
    },
    /**
     * What an outlook means for the park, in one verdict:
     * { kind: 'storm' | 'wet' | 'showers' | 'hot' | 'cold' | 'fine' | 'dull',
     *   at: index into the outlook of the day it is about (-1: the whole spell),
     *   demand: mean demand factor of the spell }.
     * 'storm' a thunderstorm on that day; 'wet' rain on more than half of the
     * days; 'showers' rain on one or two; 'hot' 28 C and more; 'cold' a mean
     * under 10 C; 'fine' mostly sun; 'dull' none of these.
     */
    advice: function (outlook) {
      var o = outlook || G.weather.outlook(5), n = o.length || 1, i;
      var wet = 0, firstWet = -1, storm = -1, sun = 0, hot = -1, temp = 0, demand = 0;
      for (i = 0; i < o.length; i++) {
        var d = o[i];
        if (d.kind === 'storm' && storm < 0) storm = i;
        if (d.kind === 'storm' || d.kind === 'rain') { wet++; if (firstWet < 0) firstWet = i; }
        if (d.kind === 'sunny' || d.kind === 'fair') sun++;
        if (d.high >= 28 && hot < 0) hot = i;
        temp += d.temp; demand += d.demand;
      }
      demand = Math.round(demand / n * 1000) / 1000;
      var kind = 'dull', at = -1;
      if (storm >= 0) { kind = 'storm'; at = storm; }
      else if (wet * 2 > n) kind = 'wet';
      else if (wet > 0) { kind = 'showers'; at = firstWet; }
      else if (hot >= 0) { kind = 'hot'; at = hot; }
      else if (temp / n < 10) kind = 'cold';
      else if (sun * 2 > n) kind = 'fine';
      return { kind: kind, at: at, demand: demand };
    },
  };

  /** Debug: pin the weather ('sunny' .. 'storm'), no argument = back to the model. */
  G.debug.weather = function (kind) { G.weather.setFixed(kind || null); return st(); };

  G.registerModule({
    name: 'weather',
    init: function (state, sc) {
      var o = (sc && sc.weather) || {};
      state.weather = {
        climate: CLIMATES[o.climate] ? o.climate : 'temperate',
        fixed: FIXED[o.fixed] ? o.fixed : null,
        kind: 'fair', temp: 15, cloud: 0.4, rain: 0,
      };
      var m = model(0, state.weather.climate, state.seed, state.weather.fixed);
      U.assign(state.weather, m);
    },
    load: function (state) { if (!state.weather) this.init(state, null); },
    tick: function () {
      if (G.state.clock.tick % EVERY === 0) refresh();
    },
  });

  G.i18n.add({
    en: {
      'weather.kind.sunny': 'Sunny', 'weather.kind.fair': 'Partly cloudy', 'weather.kind.cloudy': 'Overcast',
      'weather.kind.rain': 'Rain', 'weather.kind.storm': 'Thunderstorm',
      'weather.climate.temperate': 'Temperate', 'weather.climate.warm': 'Warm', 'weather.climate.dry': 'Dry',
      'weather.climate.wet': 'Rainy', 'weather.climate.cold': 'Cold',
    },
    zh: {
      'weather.kind.sunny': '晴', 'weather.kind.fair': '多云', 'weather.kind.cloudy': '阴',
      'weather.kind.rain': '雨', 'weather.kind.storm': '雷暴',
      'weather.climate.temperate': '温和', 'weather.climate.warm': '温暖', 'weather.climate.dry': '干燥',
      'weather.climate.wet': '多雨', 'weather.climate.cold': '寒冷',
    },
  });
})();
