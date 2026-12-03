// 12-clock.js -- sim clock, calendar and the tick driver (G.clock, G.sim).
// 30 ticks per second at 1x; 75 ticks per day; 30 days per month; 12 months
// per year; a new game starts on March 1, Year 1. SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;
  var C = G.C;

  // state.clock = {tick, dayTick, day (1..30), month (0..11), year (1..), days}
  var K = G.clock = {
    /** Total ticks since the game started. */
    tick: function () { return G.state.clock.tick; },
    /** Fraction of the current day elapsed, 0..1. */
    dayFraction: function () { return G.state.clock.dayTick / C.TICKS_PER_DAY; },
    /** Total days elapsed since the game started. */
    days: function () { return G.state.clock.days; },
    /** Months elapsed since the game started (0 in the first month). */
    monthsElapsed: function () {
      var c = G.state.clock;
      return (c.year - 1) * C.MONTHS_PER_YEAR + c.month - C.START_MONTH;
    },
    /** Localised date string. */
    dateString: function () { return G.fmt.date(G.state.clock); },
    /** Convert a duration: K.ticks({days: 2}) etc. */
    ticks: function (o) {
      return ((o.days || 0) + (o.months || 0) * C.DAYS_PER_MONTH) * C.TICKS_PER_DAY +
        Math.round((o.seconds || 0) * C.TICKS_PER_SEC);
    },
  };

  function advance() {
    var c = G.state.clock;
    c.tick++;
    if (++c.dayTick < C.TICKS_PER_DAY) return;
    c.dayTick = 0;
    c.day++;
    c.days++;
    var newMonth = false, newYear = false;
    if (c.day > C.DAYS_PER_MONTH) {
      c.day = 1;
      c.month++;
      newMonth = true;
      if (c.month >= C.MONTHS_PER_YEAR) { c.month = 0; c.year++; newYear = true; }
    }
    G.runHook('daily');
    G.events.emit('day', c);
    if (c.days % 7 === 0) { G.runHook('weekly'); G.events.emit('week', c); }
    if (newMonth) { G.runHook('monthly'); G.events.emit('month', c); }
    if (newYear) { G.runHook('yearly'); G.events.emit('year', c); }
  }

  // --------------------------------------------------------------- driver
  var S = G.sim = {
    /** Current speed multiplier: 0 (paused), 1, 2, 4 or 8. Not saved. */
    speed: 1,
    /** Speed to return to when un-pausing. */
    lastSpeed: 1,
    /** Fraction (0..1) of the next tick already elapsed; for render interpolation. */
    alpha: 0,
    /** Profiling: exponential moving average of one tick in ms. */
    tickMs: 0,
    ticksLastFrame: 0,
    setSpeed: function (s) {
      if (C.SPEEDS.indexOf(s) < 0) s = 1;
      if (s === S.speed) return;
      if (s > 0) S.lastSpeed = s;
      S.speed = s;
      G.events.emit('speed', s);
    },
    togglePause: function () { S.setSpeed(S.speed === 0 ? (S.lastSpeed || 1) : 0); },
    /**
     * Run exactly one sim tick: module tick hooks, then the calendar (hooks
     * and events), then whatever was queued with G.sim.defer.
     */
    tick: function () {
      inTick = true;
      G.runHook('tick');
      advance();
      inTick = false;
      if (deferred.length) runDeferred();
    },
    /**
     * Run fn once the current tick is complete, i.e. after every tick hook,
     * every calendar hook (daily .. yearly) and their events. Use it for work
     * that must see a consistent end-of-tick state or that replaces the game
     * (autosave, loading a save, ending a scenario). Outside a tick fn runs
     * immediately.
     */
    defer: function (fn) {
      if (!inTick) { fn(); return; }
      deferred.push(fn);
    },
    /** Run n ticks immediately (tests, fast-forward). */
    step: function (n) {
      for (var i = 0; i < (n || 1); i++) S.tick();
    },
    /**
     * Frame driver: advance the sim by real elapsed time `dtMs` at the current
     * speed, spending at most `budgetMs` (ticks that do not fit are dropped,
     * i.e. the game slows down instead of spiralling). At most `maxTicks`
     * (default speed x 4) are owed at once: more is dropped too.
     * ticksDropped tells how many whole ticks this call let go.
     * @returns {number} ticks executed
     */
    advance: function (dtMs, budgetMs, maxTicks) {
      S.ticksDropped = 0;
      if (S.speed === 0 || !G.state) { S.ticksLastFrame = 0; return 0; }
      acc += dtMs * C.TICKS_PER_SEC * S.speed / 1000;
      var max = maxTicks || S.speed * 4;
      if (acc > max) { S.ticksDropped = Math.floor(acc - max); acc = max; }
      var n = 0, now = G.platform.now, t0 = now(), t = t0;
      while (acc >= 1) {
        S.tick();
        acc -= 1;
        n++;
        var t1 = now();
        S.tickMs += ((t1 - t) - S.tickMs) * 0.05;
        t = t1;
        if (t1 - t0 > budgetMs) { S.ticksDropped += Math.floor(acc); acc = acc % 1; break; }
      }
      S.alpha = acc;
      S.ticksLastFrame = n;
      return n;
    },
    /** Whole ticks the last advance() let go (its budget or its cap). */
    ticksDropped: 0,
  };
  var acc = 0, inTick = false, deferred = [];
  function runDeferred() {
    var list = deferred;
    deferred = [];
    for (var i = 0; i < list.length; i++) {
      try { list[i](); } catch (e) { G.reportError(e, 'sim.defer'); }
    }
  }

  G.registerModule({
    name: 'clock',
    init: function (state) {
      state.clock = { tick: 0, dayTick: 0, day: 1, month: C.START_MONTH, year: 1, days: 0 };
    },
    load: function (state) {
      if (!state.clock) this.init(state);
      acc = 0;
    },
  });
})();
