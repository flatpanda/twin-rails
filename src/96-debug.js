// 96-debug.js -- headless part of the scripted-testing API (G.debug).
// The UI half (camera, zoom, perf) lives in 96-debug.ui.js.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;

  var D = G.debug = G.debug || {};

  /**
   * Start a new sandbox game.
   * @param {object} [o]  {seed, size, noMoney, cash}
   */
  D.newSandbox = function (o) {
    o = o || {};
    G.newGame({
      seed: o.seed !== undefined ? o.seed : 1,
      mapSize: o.size || G.C.DEFAULT_MAP,
      sandbox: true,
      noMoney: !!o.noMoney,
      scenario: o.cash !== undefined ? { cash: o.cash } : undefined,
    });
    if (D.onNewGame) D.onNewGame();
    return D.summary();
  };

  /** Fast-forward n sim ticks synchronously. */
  D.ff = function (n) {
    G.sim.step(n | 0);
    return G.state.clock.tick;
  };

  /** 32-bit FNV-1a hash of the whole serialised state (determinism checks). */
  D.hash = function () {
    var s = JSON.stringify(G.state), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  };

  /** Compact description of the current game. */
  D.summary = function () {
    var s = G.state;
    if (!s) return null;
    var m = s.map, n = m.w * m.h, elements = 0, water = 0, owned = 0, byType = {};
    for (var i = 0; i < n; i++) {
      if (m.water[i] > m.base[i]) water++;
      if (m.own[i] === 1) owned++;
      var l = m.els[i];
      if (l) {
        elements += l.length;
        for (var k = 0; k < l.length; k++) byType[l[k].t] = (byType[l[k].t] || 0) + 1;
      }
    }
    return {
      version: s.version,
      seed: s.seed,
      map: m.w + 'x' + m.h,
      date: { day: s.clock.day, month: s.clock.month, year: s.clock.year, tick: s.clock.tick },
      cash: s.finance.cash,
      guests: s.park.guests,
      rating: s.park.rating,
      elements: elements,
      elementTypes: byType,
      waterTiles: water,
      ownedTiles: owned,
      news: s.news.items.length,
      modules: G.modules.map(function (mod) { return mod.name; }),
      lang: G.i18n.lang,
      errors: G.errors.count,
      lastError: G.errors.last,
    };
  };
})();
