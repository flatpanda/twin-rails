// 81-fmt.ui.js -- physical units as the player wants to read them: metric or
// imperial (the preference "units"). G.fmt.speed / len / height / temp take
// the game's own measures (m/s, metres, degrees Celsius) and write them in
// the chosen system; nothing in the sim changes. Money and dates are written
// by G.fmt in 01-i18n.js. Ported from Lift Hill Tycoon's U.speed / U.len /
// U.temp (src/00_core.js:99-117). The metric versions, the unit strings and
// the {name#unit} placeholders of G.t live in 01-i18n.js, so that messages
// made by the sim name their quantities the same way. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, F = G.fmt;

  var SYSTEMS = ['metric', 'imperial'];
  G.prefs.define('units', 'metric', function (v) { return SYSTEMS.indexOf(v) >= 0; });
  var FT = 3.28084, MPH = 2.23694;
  function imperial(o) { return (o && o.units ? o.units : G.prefs.get('units')) === 'imperial'; }
  function round(v, digits) { return digits ? Number(v.toFixed(digits)) : Math.round(v); }

  F.UNIT_SYSTEMS = SYSTEMS;
  /** The unit system in use: 'metric' | 'imperial'. */
  F.units = function () { return imperial() ? 'imperial' : 'metric'; };
  /**
   * A speed given in metres a second: "54 km/h" or "34 mph".
   * @param {number} mps
   * @param {object} [o] {units: 'metric' | 'imperial'} writes it in that system instead
   */
  F.speed = function (mps, o) {
    return imperial(o) ? G.t('fmt.u.mph', { n: Math.round(mps * MPH) }) : G.t('fmt.u.kmh', { n: Math.round(mps * 3.6) });
  };
  /** A slow speed (a lift chain, a cable) given in metres a second, to a tenth: "1.5 m/s" or "4.9 ft/s". */
  F.speedFine = function (mps, o) {
    return G.t(imperial(o) ? 'fmt.u.fts' : 'fmt.u.ms', { n: F.num(mps * (imperial(o) ? FT : 1), 1) });
  };
  /**
   * A length given in metres: "12 m" or "39 ft".
   * @param {number} m
   * @param {object} [o] {digits: decimals (default 0), units}
   */
  F.len = function (m, o) {
    var d = (o && o.digits) || 0;
    return imperial(o) ? G.t('fmt.u.ft', { n: round(m * FT, d) }) : G.t('fmt.u.m', { n: round(m, d) });
  };
  /** A height in metres (heights in zu: zu * 0.8): written like a length. */
  F.height = function (m, o) { return F.len(m, o); };
  /** An area given in square metres: "1,200 m²" or "12,917 sq ft". */
  F.area = function (m2, o) {
    return imperial(o) ? G.t('fmt.u.ft2', { n: F.int(m2 * FT * FT) }) : G.t('fmt.u.m2', { n: F.int(m2) });
  };
  /** A temperature in degrees Celsius: "21°C" or "70°F". */
  F.temp = function (c, o) {
    return imperial(o) ? G.t('fmt.u.degF', { n: Math.round(c * 9 / 5 + 32) }) : G.t('fmt.u.degC', { n: Math.round(c) });
  };
  /** The figure in the units in use, unrounded: 'speed' from m/s (km/h or mph), 'len' from metres, 'temp' from °C. */
  F.toUnits = function (kind, v, o) {
    var imp = imperial(o);
    if (kind === 'speed') return v * (imp ? MPH : 3.6);
    if (kind === 'temp') return imp ? v * 9 / 5 + 32 : v;
    return imp ? v * FT : v;
  };
  /** The name of the unit of a kind of quantity ('speed', 'len', 'temp'): "km/h", "mph", "m", "ft". */
  F.unitName = function (kind, o) {
    var imp = imperial(o);
    return G.t(kind === 'speed' ? (imp ? 'fmt.n.mph' : 'fmt.n.kmh') : kind === 'temp' ? (imp ? 'fmt.n.degF' : 'fmt.n.degC') : (imp ? 'fmt.n.ft' : 'fmt.n.m'));
  };
  /** The units of speed, length and temperature of a system, "km/h · m · °C" (the option shows them). */
  F.unitSample = function (units) {
    var o = { units: units };
    return [F.unitName('speed', o), F.unitName('len', o), F.unitName('temp', o)].join(' · ');
  };

  // Every text in view is written again in the new units.
  G.events.on('pref', function (name) { if (name === 'units' && UI.relang) UI.relang(); });
  UI.onInit(function () {
    if (!UI.addOption) return;
    UI.addOption({
      id: 'units', tab: 'display', order: 10,
      build: function () {
        var W = G.w;          // (81-widgets loads after this file)
        return W.tip(W.row(W.label('menu.units'), W.spacer(), W.dropdown({
          width: 170,
          options: SYSTEMS.map(function (s) { return { value: s, label: function () { return F.unitSample(s); } }; }),
          get: function () { return G.prefs.get('units'); }, set: function (v) { G.prefs.set('units', v); },
        })), 'menu.unitsTip');
      },
    });
  });

  G.i18n.add({
    en: {
      'menu.units': 'Units', 'menu.unitsTip': 'Metric or imperial: speeds, lengths, heights and temperatures',
    },
    zh: {
      'menu.units': '单位', 'menu.unitsTip': '公制或英制：速度、长度、高度和温度',
    },
  });
})();
