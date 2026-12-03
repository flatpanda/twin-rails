// 01-i18n.js -- string tables, G.t(), number/money/date formatting.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;

  var tables = { en: {}, zh: {} };
  var LANG_KEY = 'skyrail.lang';

  var I = G.i18n = {
    langs: ['en', 'zh'],
    lang: 'en',
    tables: tables,
    /**
     * Register strings. Either add({en: {...}, zh: {...}}) or add('en', {...}).
     * Every key must be provided for BOTH languages (test/i18n.test.mjs checks).
     * Later registrations override earlier ones.
     */
    add: function (a, b) {
      if (typeof a === 'string') {
        if (!tables[a]) tables[a] = {};
        for (var k in b) tables[a][k] = b[k];
        return;
      }
      for (var lang in a) {
        if (!tables[lang]) tables[lang] = {};
        var src = a[lang];
        for (var key in src) tables[lang][key] = src[key];
      }
    },
    has: function (key) { return tables[I.lang][key] !== undefined || tables.en[key] !== undefined; },
    /** Switch language; persists the choice and emits "lang". */
    setLang: function (lang, opts) {
      if (I.langs.indexOf(lang) < 0) lang = 'en';
      var changed = lang !== I.lang;
      I.lang = lang;
      if (!opts || !opts.noPersist) G.platform.storage.set(LANG_KEY, lang);
      if (changed) G.events.emit('lang', lang);
    },
    /** Next language in the cycle (toolbar toggle). */
    toggle: function () {
      var i = I.langs.indexOf(I.lang);
      I.setLang(I.langs[(i + 1) % I.langs.length]);
    },
    /** Pick the stored language, else the host locale. Called by boot. */
    detect: function () {
      var stored = G.platform.storage.get(LANG_KEY);
      if (stored && I.langs.indexOf(stored) >= 0) { I.setLang(stored, { noPersist: true }); return; }
      var loc = String(G.platform.locale() || 'en').toLowerCase();
      I.setLang(loc.indexOf('zh') === 0 ? 'zh' : 'en', { noPersist: true });
    },
  };

  // ------------------------------------------------------- CJK auto-spacing
  // In Chinese a filled-in name that ends (starts) with a Latin letter or a
  // digit is set off by a space from a Han character after (before) it:
  // "旋转木马 1 坏了", not "旋转木马 1坏了"; "欢迎 Anna 光临". Left alone:
  // values without a letter or a Han character (plain numbers, money such
  // as "$1,200", percentages), and a Latin / digit token glued to a Han
  // word, which reads as one word ("3月" and "T恤" at the start of a value,
  // "卡拉OK" at its end). A side that already has a space or punctuation
  // next to it gets nothing. (Rule from Lift Hill Tycoon, src/01_i18n.js:84-99.)
  var HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
  /**
   * `text` as it should stand between the characters `before` and `after`
   * of a Chinese template ('' for none): with a space added on the side
   * where a Latin / digit end meets a Han character.
   */
  I.cjkGap = function (before, text, after) {
    if (!text || !/[A-Za-z\u3400-\u9fff]/.test(text)) return text;
    if (after && HAN.test(after) && /[A-Za-z0-9]$/.test(text) && !/[\u3400-\u9fff][A-Za-z0-9]+$/.test(text)) text += ' ';
    if (before && HAN.test(before) && /^[A-Za-z0-9]/.test(text) && !/^[A-Za-z0-9]+[\u3400-\u9fff]/.test(text)) text = ' ' + text;
    return text;
  };

  /**
   * Translate. Placeholders are {name}; param values are strings / numbers,
   * or a translatable reference {key, params} that is itself translated at
   * render time (so names inside stored messages follow the language):
   *   G.t('ride.broken', { name: { key: 'ride.type.carousel' } })
   * A word that depends on a number is written {name:one|many}: the first
   * form when params.name is 1, else the second ("{n} {n:day|days} left").
   * Unknown keys fall back to English, then to the key itself. In Chinese a
   * filled-in text is spaced from the Han characters around it where a
   * Latin letter or digit meets them (I.cjkGap); a number param never is.
   * A physical quantity is written {name#unit}: the number params[name], in
   * the game's own measure, written by G.fmt.unit in the units the player
   * chose ("{h#len}" -> "12 m" or "39 ft"); the name may be a number of its
   * own ("{20#len}"), for a figure that is part of the text.
   * @param {string} key
   * @param {object} [params]
   */
  G.t = function (key, params) {
    var s = tables[I.lang][key];
    if (s === undefined) s = tables.en[key];
    if (s === undefined) return String(key);
    if (!params && s.indexOf('#') >= 0) params = NO_PARAMS;     // a template with unit placeholders of fixed numbers
    if (params && s.indexOf('{') >= 0) {
      if (s.indexOf('|') >= 0) {
        s = s.replace(/\{(\w+):([^|{}]*)\|([^{}]*)\}/g, function (m, name, one, many) {
          return Number(params[name]) === 1 ? one : many;
        });
      }
      var zh = I.lang === 'zh';
      s = s.replace(/\{(\w+)(?:#(\w+))?\}/g, function (m, name, unit, off, all) {
        var v = /^\d+$/.test(name) ? Number(name) : params[name];
        if (v === undefined || v === null) return m;
        if (unit) return zh ? I.cjkGap(all.charAt(off - 1), G.fmt.unit(unit, v), all.charAt(off + m.length)) : G.fmt.unit(unit, v);
        var text = typeof v === 'object' ? G.tv(v) : String(v);
        return zh && typeof v !== 'number' ? I.cjkGap(all.charAt(off - 1), text, all.charAt(off + m.length)) : text;
      });
    }
    return s;
  };
  /**
   * Text of a value that may be plain (string / number) or a translatable
   * reference {key, params}. Use it for names kept in state: a default name
   * is stored as a reference, a name typed by the player as a string.
   */
  var NO_PARAMS = {};
  G.tv = function (v) {
    if (v === undefined || v === null) return '';
    if (typeof v !== 'object') return String(v);
    if (typeof v.key === 'string') return G.t(v.key, v.params);
    if (v.length !== undefined) {
      var out = '', part;
      for (var i = 0; i < v.length; i++) {
        part = G.tv(v[i]);
        // the parts of a composed text meet like a placeholder and its template
        if (I.lang === 'zh' && out && part) {
          if (typeof v[i - 1] !== 'number') out = I.cjkGap('', out, part.charAt(0));
          if (typeof v[i] !== 'number') part = I.cjkGap(out.charAt(out.length - 1), part, '');
        }
        out += part;
      }
      return out;
    }
    return '';
  };
  /** Translate an action result's error: G.tErr(result). */
  G.tErr = function (r) { return r && r.err ? G.t(r.err, r.params) : ''; };

  // -------------------------------------------------------------- formatting
  // How money and dates are written is the player's choice (the preferences
  // "money" and "date", set in the options). Money styles: the sign of the
  // currency, where it stands, and the two separators. The amounts are the
  // same in every style: nothing is converted.
  var MONEY = {
    dollar: { sym: '$', group: ',', point: '.' },
    euro: { sym: '€', group: ',', point: '.' },
    pound: { sym: '£', group: ',', point: '.' },
    yen: { sym: '¥', group: ',', point: '.' },
    euroAfter: { sym: '€', after: true, group: '.', point: ',' },
    krona: { sym: 'kr', after: true, group: ' ', point: ',' },
  };
  // Date styles: 'long' is the language's own way (month first in English),
  // 'dmy' puts the day first, 'num' is all figures.
  var DATES = ['long', 'dmy', 'num'];
  G.prefs.define('money', 'dollar', function (v) { return !!MONEY[v]; });
  G.prefs.define('date', 'long', function (v) { return DATES.indexOf(v) >= 0; });
  function moneyStyle() { return MONEY[G.prefs.get('money')] || MONEY.dollar; }
  function dateKey(base, style) { var s = style && DATES.indexOf(style) >= 0 ? style : G.prefs.get('date'); return s === 'long' ? base : base + '.' + s; }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function dateParams(c) {
    return { day: c.day, month: G.t('month.' + c.month), mon: G.t('month.short.' + c.month), year: c.year, dd: two(c.day), mm: two(c.month + 1) };
  }
  function group(n, sep) {
    var s = String(n), out = '';
    while (s.length > 3) { out = sep + s.slice(-3) + out; s = s.slice(0, -3); }
    return s + out;
  }
  var F = G.fmt = {
    MONEY_STYLES: Object.keys(MONEY),
    DATE_STYLES: DATES,
    /** Integer with thousands separators. */
    int: function (n) {
      n = Math.round(n);
      return (n < 0 ? '-' : '') + group(Math.abs(n), ',');
    },
    /**
     * Money from integer cents: 123456 -> "$1,234.56" (or "1.234,56 €", as
     * the player chose).
     * @param {number} cents
     * @param {object} [o]  {whole: true} drops the cents, {sign: true} adds "+",
     *                      {style: id} writes it in that style instead of the chosen one
     */
    money: function (cents, o) {
      cents = Math.round(cents);
      var neg = cents < 0, a = Math.abs(cents), st = (o && o.style && MONEY[o.style]) || moneyStyle();
      var whole = Math.floor(a / 100), frac = a % 100;
      var s = group(whole, st.group);
      if (!(o && o.whole)) s += st.point + two(frac);
      return (neg ? '-' : (o && o.sign ? '+' : '')) + F.currency(s, st);
    },
    /** A written amount with the sign of the currency where the chosen style puts it: "1.25M" -> "$1.25M". */
    currency: function (text, st) {
      st = st || moneyStyle();
      return st.after ? text + ' ' + st.sym : st.sym + text;
    },
    /** 0..1 -> "42%" */
    pct: function (v) { return Math.round(v * 100) + '%'; },
    /** Fixed decimals; a value that rounds to zero is "0.0", never "-0.0". */
    num: function (v, digits) {
      var s = Number(v).toFixed(digits === undefined ? 1 : digits);
      return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s;
    },
    /**
     * Calendar date of a clock-like object {day, month, year}, in the style
     * the player chose (`style`: in that one of DATE_STYLES instead).
     */
    date: function (c, style) {
      c = c || (G.state && G.state.clock);
      if (!c) return '';
      return G.t(dateKey('fmt.date', style), dateParams(c));
    },
    /** The same without the year, month abbreviated: "Mar 1" (forecasts, column heads). */
    dateShort: function (c) {
      c = c || (G.state && G.state.clock);
      if (!c) return '';
      return G.t(dateKey('fmt.dateShort'), dateParams(c));
    },
    /** Month + year, e.g. for ledger columns. */
    monthYear: function (month, year) {
      return G.t(dateKey('fmt.monthYear'), dateParams({ day: 1, month: month, year: year }));
    },
    // Physical units. Metric here; 81-fmt.ui.js replaces these with the
    // player's choice of metric or imperial (the sim always writes metric).
    /** The unit system in use: 'metric' | 'imperial'. */
    units: function () { return 'metric'; },
    /** A speed given in metres a second: "54 km/h". */
    speed: function (mps) { return G.t('fmt.u.kmh', { n: Math.round(mps * 3.6) }); },
    /** A slow speed given in metres a second, to a tenth: "1.5 m/s". */
    speedFine: function (mps) { return G.t('fmt.u.ms', { n: G.fmt.num(mps, 1) }); },
    /** A length given in metres: "12 m"; {digits: 1} to a tenth. */
    len: function (m, o) { return G.t('fmt.u.m', { n: Number(Number(m).toFixed((o && o.digits) || 0)) }); },
    /** An area given in square metres: "1,200 m²". */
    area: function (m2) { return G.t('fmt.u.m2', { n: F.int(m2) }); },
    /** A temperature in degrees Celsius: "21°C". */
    temp: function (c) { return G.t('fmt.u.degC', { n: Math.round(c) }); },
    /** The figure of a quantity in the units in use, unrounded ('speed' from m/s, 'len' from m, 'temp' from °C). */
    toUnits: function (kind, v) { return kind === 'speed' ? v * 3.6 : v; },
    /** The name of the unit of a kind of quantity: 'km/h', 'm', '°C'. */
    unitName: function (kind) { return G.t(kind === 'speed' ? 'fmt.n.kmh' : kind === 'temp' ? 'fmt.n.degC' : 'fmt.n.m'); },
    /**
     * A quantity in a text template, {name#unit} (see G.t): unit is one of
     * len, len1 (to a tenth), lenN (the figure alone), area, speed (from m/s),
     * speedN, kmh (from km/h), kmhN, mps (a slow speed, to a tenth) and temp.
     */
    unit: function (unit, v) {
      v = Number(v);
      switch (unit) {
        case 'len': return F.len(v);
        case 'len1': return F.len(v, { digits: 1 });
        case 'lenN': return String(Math.round(F.toUnits('len', v)));
        case 'area': return F.area(v);
        case 'speed': return F.speed(v);
        case 'speedN': return String(Math.round(F.toUnits('speed', v)));
        case 'kmh': return F.speed(v / 3.6);
        case 'kmhN': return String(Math.round(F.toUnits('speed', v / 3.6)));
        case 'mps': return F.speedFine(v);
        case 'temp': return F.temp(v);
      }
      return String(v);
    },
  };

  I.add({
    en: {
      'app.title': 'Twin Rails Park Tycoon',
      'fmt.date': '{month} {day}, Year {year}', 'fmt.date.dmy': '{day} {month}, Year {year}', 'fmt.date.num': 'Y{year}-{mm}-{dd}',
      'fmt.dateShort': '{mon} {day}', 'fmt.dateShort.dmy': '{day} {mon}', 'fmt.dateShort.num': '{mm}-{dd}',
      'fmt.monthYear': '{month}, Year {year}', 'fmt.monthYear.dmy': '{month}, Year {year}', 'fmt.monthYear.num': 'Y{year}-{mm}',
      'month.0': 'January', 'month.1': 'February', 'month.2': 'March', 'month.3': 'April',
      'month.4': 'May', 'month.5': 'June', 'month.6': 'July', 'month.7': 'August',
      'month.8': 'September', 'month.9': 'October', 'month.10': 'November', 'month.11': 'December',
      'month.short.0': 'Jan', 'month.short.1': 'Feb', 'month.short.2': 'Mar', 'month.short.3': 'Apr',
      'month.short.4': 'May', 'month.short.5': 'Jun', 'month.short.6': 'Jul', 'month.short.7': 'Aug',
      'month.short.8': 'Sep', 'month.short.9': 'Oct', 'month.short.10': 'Nov', 'month.short.11': 'Dec',
      'err.generic': 'That cannot be done',
      'err.noMoney': 'Not enough cash',
      'err.offMap': 'Outside the map',
      'err.notOwned': 'The park does not own this land',
      'err.rightsOnly': 'The park only has construction rights here: build above or below the ground',
      'err.obstructed': 'Something is in the way',
      'err.tooHigh': 'Too high',
      'err.tooLow': 'Too low',
      'err.water': 'Cannot build in water',
      'err.terrainInWay': 'The ground is in the way',
      'err.terrainSupports': 'The ground here supports something',
      'err.badShape': 'Land cannot take that shape',
      'err.badValue': 'That value is not allowed here',
      'err.nothingHere': 'Nothing to remove here',
      'err.notRemovable': 'This cannot be removed',
      'fmt.u.kmh': '{n} km/h', 'fmt.u.mph': '{n} mph', 'fmt.u.ms': '{n} m/s', 'fmt.u.fts': '{n} ft/s',
      'fmt.u.m': '{n} m', 'fmt.u.ft': '{n} ft', 'fmt.u.m2': '{n} m²', 'fmt.u.ft2': '{n} sq ft', 'fmt.u.degC': '{n}°C', 'fmt.u.degF': '{n}°F',
      'fmt.n.kmh': 'km/h', 'fmt.n.mph': 'mph', 'fmt.n.m': 'm', 'fmt.n.ft': 'ft', 'fmt.n.degC': '°C', 'fmt.n.degF': '°F',
    },
    zh: {
      'app.title': '双轨乐园大亨',
      'fmt.date': '第{year}年 {month}{day}日', 'fmt.date.dmy': '第{year}年 {month}{day}日', 'fmt.date.num': '第{year}年 {mm}-{dd}',
      'fmt.dateShort': '{mon}{day}日', 'fmt.dateShort.dmy': '{mon}{day}日', 'fmt.dateShort.num': '{mm}-{dd}',
      'fmt.monthYear': '第{year}年 {month}', 'fmt.monthYear.dmy': '第{year}年 {month}', 'fmt.monthYear.num': '第{year}年 {mm}月',
      'month.0': '1月', 'month.1': '2月', 'month.2': '3月', 'month.3': '4月',
      'month.4': '5月', 'month.5': '6月', 'month.6': '7月', 'month.7': '8月',
      'month.8': '9月', 'month.9': '10月', 'month.10': '11月', 'month.11': '12月',
      'month.short.0': '1月', 'month.short.1': '2月', 'month.short.2': '3月', 'month.short.3': '4月',
      'month.short.4': '5月', 'month.short.5': '6月', 'month.short.6': '7月', 'month.short.7': '8月',
      'month.short.8': '9月', 'month.short.9': '10月', 'month.short.10': '11月', 'month.short.11': '12月',
      'err.generic': '无法执行此操作',
      'err.noMoney': '资金不足',
      'err.offMap': '超出地图范围',
      'err.notOwned': '这块土地不属于乐园',
      'err.rightsOnly': '乐园在这里只有建造权：只能在地面上方或地下建造',
      'err.obstructed': '有东西挡住了',
      'err.tooHigh': '太高了',
      'err.tooLow': '太低了',
      'err.water': '不能建在水里',
      'err.terrainInWay': '地面挡住了',
      'err.terrainSupports': '这里的地面上有东西',
      'err.badShape': '地形无法变成这种形状',
      'err.badValue': '这里不能使用该数值',
      'err.nothingHere': '这里没有可拆除的东西',
      'err.notRemovable': '此物无法拆除',
      'fmt.u.kmh': '{n} 公里/小时', 'fmt.u.mph': '{n} 英里/小时', 'fmt.u.ms': '{n} 米/秒', 'fmt.u.fts': '{n} 英尺/秒',
      'fmt.u.m': '{n} 米', 'fmt.u.ft': '{n} 英尺', 'fmt.u.m2': '{n} 平方米', 'fmt.u.ft2': '{n} 平方英尺', 'fmt.u.degC': '{n}°C', 'fmt.u.degF': '{n}°F',
      'fmt.n.kmh': '公里/小时', 'fmt.n.mph': '英里/小时', 'fmt.n.m': '米', 'fmt.n.ft': '英尺', 'fmt.n.degC': '°C', 'fmt.n.degF': '°F',
    },
  });
})();
