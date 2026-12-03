// 64-weather.ui.js -- weather in the status bar, ambient tint and rain on
// the map, lightning and thunder during storms. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, R = G.render, WX = G.weather;

  var FX_KEY = 'skyrail.weatherFx';
  var fx = G.platform.storage.get(FX_KEY) !== '0';
  var ICON = { sunny: 'sun', fair: 'cloudSun', cloudy: 'cloud', rain: 'rain', storm: 'storm' };

  G.icons.register('cloudSun',
    '<circle cx="8" cy="8" r="3"/><path d="M8 2v1.5M2 8h1.5M3.8 3.8l1 1M12.2 3.8l-1 1"/>' +
    '<path d="M9 20h8.5a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.5 1.2A3 3 0 0 0 9 20z"/>');
  G.icons.register('storm',
    '<path d="M7 15h-.5a3.5 3.5 0 0 1-.4-7 5.5 5.5 0 0 1 10.6 1A3.5 3.5 0 0 1 17 15"/><path d="M12.5 12l-3 4.5h3.5l-2.5 4.5"/>');

  function cur() { return G.state && G.state.weather ? WX.get() : null; }
  function describe(w) { return G.t('weather.describe', { kind: G.t('weather.kind.' + w.kind), temp: G.fmt.temp(w.temp) }); }
  /** "+4%" / "-45%": what a demand factor does to the number of visitors. */
  function pct(f) { var p = Math.round((f - 1) * 100); return (p > 0 ? '+' : p < 0 ? '−' : '±') + Math.abs(p) + '%'; }
  function pctTone(f) { return f >= 1.02 ? 'var(--good)' : f <= 0.9 ? 'var(--bad)' : ''; }

  // ---- forecast window: today, the next five days, and what they mean for the park
  var DAYS = 5;
  /** The verdict of G.weather.advice as a sentence. */
  function adviceText(out) {
    var a = WX.advice(out), d = a.at >= 0 ? out[a.at] : null;
    return G.t('weather.adv.' + a.kind, { date: d ? G.fmt.dateShort(d) : '', change: pct(a.demand) });
  }
  function buildForecast(body) {
    var h = UI.h, W = G.w, out = [], key = '';
    // One reading per game day is enough: the outlook only changes at midnight
    // (and with the climate or a pinned kind).
    function refresh() {
      var w = cur(), k = w ? G.state.clock.days + '|' + w.climate + '|' + w.fixed + '|' + G.state.seed : '';
      if (k === key) return;
      key = k;
      out = w ? WX.outlook(DAYS) : [];
    }
    UI.bind(refresh);
    var nowIcon = h('span.wx-now-icon'), nowKind = '';
    UI.bind(function () {
      var w = cur(), k = w ? ICON[w.kind] || 'sun' : '';
      if (k === nowKind) return;
      nowKind = k;
      UI.clear(nowIcon);
      if (k) nowIcon.appendChild(G.icons.el(k, 34));
    });
    body.appendChild(h('div.wx-now', null, nowIcon,
      h('div.wx-now-text', null,
        UI.bindText(h('div.wx-now-kind'), function () { var w = cur(); return w ? describe(w) : ''; }),
        UI.bindText(h('div.w-note'), function () {
          var w = cur();
          return w ? G.t('weather.nowLine', { climate: G.t('weather.climate.' + w.climate), change: pct(WX.demandFactor()) }) : '';
        }))));
    var grid = h('div.wx-days');
    for (var i = 0; i < DAYS; i++) {
      (function (i) {
        var icon = h('span.wx-day-icon'), shown = '';
        var pc = h('div.wx-day-pct');
        var cell = h('div.wx-day', { attrs: { 'data-wx-day': String(i) } },
          UI.bindText(h('div.wx-day-date'), function () { return out[i] ? (i === 0 ? G.t('weather.tomorrow') : G.fmt.dateShort(out[i])) : ''; }),
          icon,
          UI.bindText(h('div.wx-day-kind'), function () { return out[i] ? G.t('weather.short.' + out[i].kind) : ''; }),
          UI.bindText(h('div.wx-day-temp'), function () { return out[i] ? G.fmt.temp(out[i].temp) : ''; }),
          pc);
        UI.bind(function () {
          var d = out[i], k = d ? ICON[d.kind] || 'sun' : '';
          if (k !== shown) { shown = k; UI.clear(icon); if (k) icon.appendChild(G.icons.el(k, 24)); }
          var s = d ? pct(d.demand) : '', c = d ? pctTone(d.demand) : '';
          if (pc.textContent !== s) pc.textContent = s;
          if (pc.style.color !== c) pc.style.color = c;
          var wet = !!d && (d.kind === 'rain' || d.kind === 'storm');
          if (cell.classList.contains('wet') !== wet) cell.classList.toggle('wet', wet);
        });
        cell._tip = function () {
          var d = out[i];
          return d ? G.t('weather.dayTip', { date: G.fmt.date(d), kind: G.t('weather.kind.' + d.kind), temp: d.temp, high: d.high, change: pct(d.demand) }) : '';
        };
        grid.appendChild(cell);
      })(i);
    }
    body.appendChild(W.group('weather.forecast', grid, h('div.w-note', { text: G.t('weather.pctNote') })));
    body.appendChild(W.group('weather.means',
      UI.bindText(h('div.wx-advice'), function () { return out.length ? adviceText(out) : ''; })));
  }
  var winDef = { id: 'weather', title: 'weather.win.title', icon: 'cloudSun', w: 396, build: buildForecast };
  /** Open the weather window (now, the five-day forecast, what it means for the park). */
  WX.openWindow = function () { return UI.openWindow(winDef); };

  UI.status.add({
    id: 'weather', order: 50,
    icon: function () { var w = cur(); return (w && ICON[w.kind]) || 'sun'; },
    text: function () { var w = cur(); return w ? G.fmt.temp(w.temp) : ''; },
    tip: function () {
      var w = cur();
      if (!w) return '';
      return G.t('weather.tip', { now: describe(w), later: describe(WX.forecast(2)), climate: G.t('weather.climate.' + w.climate) });
    },
    onClick: function () { UI.toggleWindow(winDef); },
  });
  var css = document.createElement('style');
  css.textContent = [
    '.wx-now{display:flex;align-items:center;gap:12px;padding:2px 2px 4px}.wx-now-icon{display:flex;flex:none;color:var(--teal-dark)}',
    '.wx-now-text{display:flex;flex-direction:column;gap:1px;min-width:0}.wx-now-kind{font-weight:800;font-size:15px}',
    '.wx-days{display:grid;grid-template-columns:repeat(5,1fr);gap:5px}',
    '.wx-day{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 2px 5px;border-radius:var(--box-radius);background:var(--soft-card-bg);border:1px solid var(--line);text-align:center;min-width:0}',
    '.wx-day.wet{background:var(--wet-bg)}',
    '.wx-day-date{font-size:11px;font-weight:800;color:var(--ink-soft);white-space:nowrap}.wx-day-icon{display:flex;color:var(--teal-dark);height:24px}',
    '.wx-day-kind{font-size:11px;line-height:1.15;min-height:26px;display:flex;align-items:center;overflow-wrap:anywhere}',
    '.wx-day-temp{font-weight:800;font-variant-numeric:tabular-nums}.wx-day-pct{font-size:11.5px;font-weight:700;font-variant-numeric:tabular-nums}',
    '.wx-advice{line-height:1.35}',
  ].join('\n');
  document.head.appendChild(css);

  // ---- ambient: grey-blue veil under heavy cloud, rain streaks, lightning
  var lastTint = null, lastRain = -1, flashUntil = 0;
  // The flat art skin's weather look (72-skins.ui.js): fx.tint(w) the veil over the world for weather
  // w (null for none), fx.flash the colour of a lightning flash. apply() asks the active skin.
  function flatTint(w) {
    var a = Math.max(0, Math.min(0.17, (w.cloud - 0.45) * 0.34)) + w.rain * 0.13 + (w.kind === 'storm' ? 0.07 : 0);
    a = Math.round(a * 100) / 100;
    return a >= 0.02 ? 'rgba(36,46,74,' + a + ')' : null;
  }
  G.skins.register('flat', { fx: { tint: flatTint, flash: 'rgba(235,240,255,0.32)' } });
  G.events.on('skinChanged', function () { lastTint = null; apply(); });
  function apply() {
    var w = cur();
    if (!w || !fx) {
      if (lastTint !== null || lastRain !== 0) { R.setAmbient({ tint: null, rain: 0 }); lastTint = null; lastRain = 0; }
      return;
    }
    var tint = G.skins.resolve('fx', 'tint')(w);
    var now = G.platform.now();
    if (w.kind === 'storm' && G.sim.speed > 0 && now > flashUntil + 2500 && Math.random() < 0.09) {
      flashUntil = now + 110;
      G.audio.play('weather.thunder', { gain: 0.6 + Math.random() * 0.4 });
      setTimeout(function () { lastTint = null; apply(); }, 120);
    }
    if (now < flashUntil) tint = G.skins.resolve('fx', 'flash');
    var rain = Math.round(w.rain * 20) / 20;
    if (tint !== lastTint || rain !== lastRain) {
      R.setAmbient({ tint: tint, rain: rain });
      lastTint = tint; lastRain = rain;
    }
  }
  UI.onInit(function () { UI.bind(apply); });
  G.events.on('gameLoaded', function () { lastTint = null; lastRain = -1; flashUntil = 0; apply(); });

  // weather.thunder (played from the flash above with G.audio.play) is in 92-sound.ui.js.

  // Options: weather effects on / off (a view preference, not saved with the game).
  UI.addOption({
    id: 'weatherFx', order: 60,
    build: function () {
      return G.w.toggle({
        label: 'weather.fx', tip: 'weather.fxTip',
        get: function () { return fx; },
        set: function (v) { fx = !!v; G.platform.storage.set(FX_KEY, fx ? '1' : '0'); apply(); },
      });
    },
  });

  G.i18n.add({
    en: {
      'weather.tip': '{now} · in two days: {later} · climate: {climate}\nClick for the forecast',
      'weather.describe': '{kind}, {temp}',
      'weather.fx': 'Weather effects', 'weather.fxTip': 'Rain, cloud shade and lightning on the map',
      'weather.win.title': 'Weather', 'weather.forecast': 'Next five days', 'weather.means': 'What it means for the park',
      'weather.tomorrow': 'Tomorrow', 'weather.nowLine': 'Climate: {climate} · visitors today {change}',
      'weather.short.sunny': 'Sunny', 'weather.short.fair': 'Partly cloudy', 'weather.short.cloudy': 'Overcast', 'weather.short.rain': 'Rain', 'weather.short.storm': 'Storm',
      'weather.pctNote': 'The percentage is what such a day does to the number of visitors. A park\'s crowd follows the weather of the last three weeks.',
      'weather.dayTip': '{date}: {kind}, {temp#temp} on average, up to {high#temp}. Visitors {change}.',
      'weather.adv.storm': 'Thunderstorm on {date}: far fewer guests come, and hardly anyone queues for an open-air ride. Umbrellas will sell.',
      'weather.adv.wet': 'A wet spell (visitors {change}): open-air rides lose up to a third of their appeal, covered ones gain a little. Sell umbrellas.',
      'weather.adv.showers': 'Rain on {date}: a quiet day for open-air rides and a good one for umbrellas. The gardens get watered.',
      'weather.adv.hot': 'Hot from {date}: ice cream and cold drinks are worth more to guests, and gardens dry out faster.',
      'weather.adv.cold': 'Cold days (visitors {change}): fewer guests come; coffee and hot noodles are worth more to them.',
      'weather.adv.fine': 'Fine weather (visitors {change}): a busy spell ahead, and a good time to open something new.',
      'weather.adv.dull': 'Dry but dull (visitors {change}): an ordinary few days.',
    },
    zh: {
      'weather.tip': '{now} · 两天后：{later} · 气候：{climate}\n点击查看天气预报',
      'weather.describe': '{kind}，{temp}',
      'weather.fx': '天气效果', 'weather.fxTip': '在地图上显示雨、云影和闪电',
      'weather.win.title': '天气', 'weather.forecast': '未来五天', 'weather.means': '对乐园的影响',
      'weather.tomorrow': '明天', 'weather.nowLine': '气候：{climate} · 今日客流 {change}',
      'weather.short.sunny': '晴', 'weather.short.fair': '多云', 'weather.short.cloudy': '阴', 'weather.short.rain': '雨', 'weather.short.storm': '雷暴',
      'weather.pctNote': '百分比表示这样的天气对客流的影响。乐园的客流取决于最近三周的天气。',
      'weather.dayTip': '{date}：{kind}，平均 {temp#temp}，最高 {high#temp}。客流 {change}。',
      'weather.adv.storm': '{date}有雷暴：游客会少很多，露天设施几乎无人排队。雨伞会很好卖。',
      'weather.adv.wet': '阴雨连绵（客流 {change}）：露天设施的吸引力最多下降三分之一，室内设施略有提升。记得卖雨伞。',
      'weather.adv.showers': '{date}有雨：露天设施会比较冷清，雨伞正好卖。花坛也能喝饱水。',
      'weather.adv.hot': '{date}起天气炎热：冰淇淋和冷饮在游客眼里更值钱，花坛也干得更快。',
      'weather.adv.cold': '天气寒冷（客流 {change}）：来的游客变少；咖啡和热汤面在他们眼里更值钱。',
      'weather.adv.fine': '天气晴好（客流 {change}）：接下来游客会很多，正适合推出新设施。',
      'weather.adv.dull': '无雨但阴沉（客流 {change}）：平平常常的几天。',
    },
  });
})();
