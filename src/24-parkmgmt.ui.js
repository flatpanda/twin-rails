// 24-parkmgmt.ui.js -- park window (overview, rating, guests, admission,
// statistics, objective, awards), its toolbar button and the rating / guest
// items of the status bar. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, W = G.w, h = UI.h, P = G.park;

  function money(v) { return G.fmt.money(v, { whole: true }); }
  function pct(v) { return G.fmt.pct(v); }
  function ratingColor(v) { return v > 0.7 ? 'var(--ok)' : v > 0.4 ? 'var(--warn)' : 'var(--bad)'; }
  function entrancePos() {
    var list = G.paths && typeof G.paths.entrances === 'function' ? G.paths.entrances() : null, e = list && list[0];
    if (e && typeof e.x === 'number' && typeof e.y === 'number') {
      return { x: e.x + 0.5, y: e.y + 0.5, z: typeof e.z === 'number' ? e.z : G.map.maxZ(e.x | 0, e.y | 0) };
    }
    var cx = G.map.W >> 1, cy = G.map.H >> 1;
    return { x: cx + 0.5, y: cy + 0.5, z: G.map.maxZ(cx, cy) };
  }
  function note(key) { return h('div.w-note', { text: G.t(key) }); }
  function dateOf(o) { return G.fmt.date(o); }

  // ---------------------------------------------------------------- overview
  function buildOverview(body) {
    var pos = entrancePos();
    body.appendChild(W.row(
      W.textInput({ width: 220, maxLength: 40, placeholder: 'park.defaultName', get: function () { return P.givenName(); }, set: function (v) { P.setName(v); } }),
      W.spacer(),
      W.toggle({ label: function () { return G.t(P.isOpen() ? 'park.open' : 'park.closed'); }, tip: 'park.openTip', get: function () { return P.isOpen(); }, set: function (v) { P.setOpen(v); } })));
    body.appendChild(W.row(
      W.viewport({ w: 196, h: 150, x: pos.x, y: pos.y, z: pos.z, zoom: 0.5, onClick: function () { UI.goTo(pos.x, pos.y, pos.z); } }),
      (function () {
        var col = W.col(
          W.kv('park.rating', function () { return String(Math.round(P.rating())); }),
          W.bar({ get: function () { return P.rating() / 999; }, color: ratingColor, width: 150 }),
          W.kv('park.guests', function () { return G.fmt.int(P.guests()); }),
          W.kv('park.fee', function () { return P.entryFee() > 0 ? G.fmt.money(P.entryFee()) : G.t('w.free'); }),
          W.kv('park.weatherNow', function () {
            var w = G.weather && G.weather.get();
            return w ? G.t('weather.kind.' + w.kind) + ' ' + G.fmt.temp(w.temp) : '';
          }),
          W.kv('park.age', function () { return G.t('park.months', { n: P.ageMonths() }); }));
        col.style.flex = '1';
        col.style.gap = '5px';
        return col;
      })()));
  }

  // ------------------------------------------------------------------ rating
  function buildRating(body) {
    body.appendChild(W.row(
      h('span', { style: { fontSize: '22px', fontWeight: '800' } }, UI.bindText(h('span'), function () { return String(Math.round(P.rating())); })),
      W.label(function () { return '/ 999'; }, 'soft'), W.spacer(),
      W.label(function () {
        var d = P.targetRating() - P.rating();
        return G.t(d > 8 ? 'park.trendUp' : d < -8 ? 'park.trendDown' : 'park.trendFlat');
      }, 'soft')));
    body.appendChild(W.chart({
      w: 356, h: 150, min: 0, max: 1000, time: { every: G.C.TICKS_PER_DAY, live: true },
      series: function () { return [{ color: 0, label: 'park.rating', data: P.history().rating.concat([P.rating()]) }]; },
    }));
    var i = {};
    UI.bind(function () { i = P.inputs(); });
    function share(n) { return i.guests > 0 ? Math.min(1, n / i.guests) : 0; }
    body.appendChild(W.group('park.judged',
      W.kv('park.in.happiness', function () { return i.guests >= 1 ? pct(i.happiness) : G.t('ui.none'); }),
      W.kv('park.in.rides', function () { return G.t('park.in.ridesValue', { n: i.rideCount, types: i.rideVariety, q: G.fmt.num(i.rideQuality, 1) }); }),
      W.kv('park.in.tidy', function () { return pct(1 - Math.max(0, Math.min(1, i.litter))); }),
      W.kv('park.in.scenery', function () { return pct(Math.max(0, Math.min(1, i.scenery))); }),
      W.kv('park.in.needs', function () { return pct(share(i.hungry + i.thirsty + i.needToilet)); }),
      W.kv('park.in.lost', function () { return pct(share(i.lost)); }),
      W.kv('park.in.broken', function () { return String(Math.round(i.rideBroken)); }),
      // only while long grass counts at all (fusion flag `grass`); hidden otherwise
      (function () {
        var row = W.kv('park.in.grass', function () { return G.t('park.in.grassValue', { n: Math.round(i.longGrass || 0) }); });
        UI.bind(function () { row.style.display = G.fusion && G.fusion.on('grass') ? '' : 'none'; });
        return row;
      })(),
      W.kv('park.in.awards', function () { var a = Math.round(i.awards); return (a > 0 ? '+' : '') + a; })));
    // what holds the rating down most, and what to do about it (the advisor chip says the same)
    var adv = h('div.w-note.park-advice', { attrs: { 'data-park-advice': '' }, style: { maxWidth: '356px', lineHeight: '1.35', whiteSpace: 'normal' } });
    body.appendChild(UI.bindText(adv, function () { var a = P.ratingAdvice(i); return a ? G.t('park.adv.' + a.part + '.tip', { n: a.points }) : G.t('park.adv.none'); }));
  }

  // ------------------------------------------------------------------ guests
  function buildGuests(body) {
    body.appendChild(W.row(
      h('span', { style: { fontSize: '22px', fontWeight: '800' } }, UI.bindText(h('span'), function () { return G.fmt.int(P.guests()); })),
      W.label('park.guestsInPark', 'soft'), W.spacer(),
      W.label(function () { return G.t('park.draws', { n: G.fmt.int(P.targetGuests()) }); }, 'soft')));
    body.appendChild(W.chart({
      w: 356, h: 150, min: 0, minStep: 1, time: { every: G.C.TICKS_PER_DAY, live: true },
      format: function (v) { return G.fmt.int(v); },
      series: function () { return [{ color: 1, label: 'park.guests', data: P.history().guests.concat([P.guests()]) }]; },
    }));
    var d = P.demand();
    UI.bind(function () { d = P.demand(); });
    function factor(key, name) {
      var el = W.kv(key, function () { var v = d.factors[name]; return (v >= 1 ? '+' : '') + Math.round((v - 1) * 100) + '%'; });
      UI.bind(function () { var v = d.factors[name]; el.lastChild.style.color = v < 0.97 ? 'var(--bad)' : v > 1.03 ? 'var(--good)' : ''; });
      return el;
    }
    body.appendChild(W.group('park.demand',
      W.kv('park.d.base', function () { return G.fmt.int(d.base); }),
      factor('park.d.rating', 'rating'), factor('park.d.price', 'price'), factor('park.d.marketing', 'marketing'),
      factor('park.d.weather', 'weather'), factor('park.d.awards', 'awards'), factor('park.d.word', 'word'), factor('park.d.age', 'age')));
    body.appendChild(note('park.demandNote'));
  }

  // --------------------------------------------------------------- admission
  function buildAdmission(body) {
    body.appendChild(W.row(
      W.label('park.fee'), W.spacer(),
      W.price({
        get: function () { return P.entryFee(); }, set: function (v) { UI.toastResult(P.setEntryFee({ fee: v })); },
        max: P.MAX_FEE, step: 50, width: 70, disabled: function () { return !P.canChargeEntry(); },
      })));
    var worth = W.kv('park.feeWorth', function () { return G.fmt.money(P.entranceValue()); });
    body.appendChild(worth);
    var verdict = h('div.w-note');
    UI.bind(function () {
      var fee = P.entryFee(), v = P.entranceValue();
      var key = !P.canChargeEntry() ? 'park.pricing.rides' : fee <= 0 ? 'park.fee.free' : fee <= v * 0.6 ? 'park.fee.bargain' : fee <= v ? 'park.fee.fair' : fee <= v * 1.5 ? 'park.fee.dear' : 'park.fee.absurd';
      var s = G.t(key);
      if (verdict.textContent !== s) verdict.textContent = s;
      verdict.style.color = fee > v ? 'var(--bad)' : '';
    });
    body.appendChild(verdict);
    body.appendChild(W.kv('park.pricing', function () { return G.t('park.pricing.' + P.pricing()); }));
    body.appendChild(W.group('park.gate',
      W.kv('park.admissions', function () { return G.fmt.int(P.stats().admissions); }),
      W.kv('park.admissionIncome', function () { return money(P.stats().admissionIncome); }),
      W.kv('park.admissionMonth', function () { return money(G.finance.current().v.admission || 0); })));
  }

  // -------------------------------------------------------------- statistics
  function buildStats(body) {
    var land = 0;
    UI.bind(function () {
      var own = G.state.map.own, n = 0;
      for (var k = 0; k < own.length; k++) if (own[k] === G.C.OWN_OWNED) n++;
      land = n;
    });
    var i = {};
    UI.bind(function () { i = P.inputs(); });
    body.appendChild(W.kv('park.age', function () { return G.t('park.months', { n: P.ageMonths() }); }));
    body.appendChild(W.kv('park.s.land', function () { return G.t('park.s.landValue', { n: G.fmt.int(land), m2: land * G.C.TILE_M * G.C.TILE_M }); }));
    body.appendChild(W.kv('park.s.rides', function () { return String(Math.round(i.rideCount)); }));
    body.appendChild(W.kv('park.s.shops', function () { return String(Math.round(i.shopCount)); }));
    body.appendChild(W.kv('park.guests', function () { return G.fmt.int(P.guests()); }));
    body.appendChild(W.kv('park.s.peak', function () { return G.fmt.int(Math.max(P.stats().peakGuests, P.guests())); }));
    body.appendChild(W.kv('park.admissions', function () { return G.fmt.int(P.stats().admissions); }));
    if (G.economy) {
      body.appendChild(W.kv('econ.parkValue', function () { return money(G.economy.parkValue()); }));
      body.appendChild(W.kv('econ.companyValue', function () { return money(G.economy.companyValue()); }));
    }
    if (G.research) body.appendChild(W.kv('park.s.inventions', function () { return String(G.state.research.done); }));
    if (G.awards) body.appendChild(W.kv('park.s.awards', function () { return String(G.awards.history().length); }));
  }

  // --------------------------------------------------------------- objective
  function buildObjective(body) {
    var box = h('div.w-col'), sig = null;
    body.appendChild(box);
    UI.bind(function () {
      var o = P.objective(), s = JSON.stringify(o) + G.i18n.lang;
      if (s === sig) return;
      sig = s;
      UI.clear(box);
      if (!o) { box.appendChild(note(G.state.sandbox ? 'park.obj.sandbox' : 'park.obj.none')); return; }
      if (o.title) box.appendChild(h('div', { text: G.tv(o.title), style: { fontWeight: '700' } }));
      if (o.status && o.status !== 'active') {
        box.appendChild(h('div', { text: G.t('park.obj.' + o.status), style: { fontWeight: '800', color: o.status === 'won' ? 'var(--good)' : 'var(--bad)' } }));
      }
      (o.lines || []).forEach(function (l) {
        var row = h('div.w-row', { style: { flexWrap: 'nowrap', alignItems: 'flex-start' } },
          h('span', { style: { color: l.done ? 'var(--good)' : 'var(--ink-soft)', flex: 'none' } }, G.icons.el(l.done ? 'check' : 'target', 14)),
          h('span', { text: G.tv(l), style: { flex: '1' } }));
        box.appendChild(row);
        if (typeof l.progress === 'number') {
          var bar = h('div.w-bar', { style: { flex: 'none', maxWidth: 'none' } }, h('div.w-bar-fill', { style: { width: (Math.max(0, Math.min(1, l.progress)) * 100).toFixed(1) + '%', background: l.done ? 'var(--ok)' : 'var(--teal)' } }));
          box.appendChild(bar);
        }
      });
      if (o.deadline) box.appendChild(h('div.w-note', { text: G.tv(o.deadline) }));
    });
  }

  // ------------------------------------------------------------------ awards
  function buildAwards(body) {
    var A = G.awards;
    if (!A) { body.appendChild(note('park.aw.none')); return; }
    function isOn(id) {
      var a = A.active();
      for (var k = 0; k < a.length; k++) if (a[k].id === id) return true;
      return false;
    }
    function rows() { return A.history().slice().reverse(); }
    body.appendChild(W.list({
      height: 232, rowH: 46, empty: 'park.aw.none',
      count: function () { return A.history().length; },
      row: function (k, el) {
        var it = rows()[k], def = A.get(it.id), sig = it.id + ':' + it.day + ':' + it.month + ':' + it.year + ':' + isOn(it.id) + G.i18n.lang;
        if (el._sig === sig) return;
        el._sig = sig;
        UI.clear(el);
        var good = !def || def.positive;
        // The list toggles the row's own display, so the flex box goes inside.
        el.appendChild(h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', height: '100%', lineHeight: '1.25' } },
          h('span', { style: { color: good ? 'var(--award-ink)' : 'var(--bad)', flex: 'none', opacity: isOn(it.id) ? '1' : '0.45' } }, G.icons.el(good ? 'trophy' : 'warn', 20)),
          h('div', { style: { overflow: 'hidden', minWidth: '0' } },
            h('div', { text: G.t('award.' + it.id + '.name'), style: { fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis' } }),
            h('div.w-note', { text: dateOf(it) + ' · ' + G.t('award.' + it.id + '.desc'), style: { overflow: 'hidden', textOverflow: 'ellipsis' } }))));
        el._tip = G.t('award.' + it.id + '.desc');
      },
    }));
    body.appendChild(note('park.aw.note'));
  }

  var winDef = {
    id: 'park', title: function () { return P.name(); }, icon: 'park', w: 380,
    tabs: [
      { id: 'overview', icon: 'park', title: 'park.tab.overview', build: buildOverview },
      { id: 'rating', icon: 'star', title: 'park.tab.rating', build: buildRating },
      { id: 'guests', icon: 'guests', title: 'park.tab.guests', build: buildGuests },
      { id: 'admission', icon: 'ticket', title: 'park.tab.admission', build: buildAdmission },
      { id: 'stats', icon: 'chart', title: 'park.tab.stats', build: buildStats },
      { id: 'objective', icon: 'target', title: 'park.tab.objective', build: buildObjective },
      { id: 'awards', icon: 'trophy', title: 'park.tab.awards', build: buildAwards },
    ],
  };
  /** Open the park window, optionally on a tab (overview, rating, guests, admission, stats, objective, awards). */
  P.openWindow = function (tab) {
    var w = UI.openWindow(winDef);
    if (tab) w.setTab(tab);
    return w;
  };

  UI.toolbar.add({
    id: 'park', group: 'manage', order: 10, icon: 'park', tip: 'park.win.tip', key: 'k',
    onClick: function () { UI.toggleWindow(winDef); },
    active: function () { return !!UI.getWindow('park'); },
  });
  G.keys.register({ id: 'park', key: 'k', label: 'park.win.tip', fn: function () { UI.toggleWindow(winDef); } });

  UI.status.add({
    id: 'rating', order: 30, icon: 'star', tip: 'park.ratingTip',
    text: function () { return G.state ? String(Math.round(G.state.park.rating)) : ''; },
    onClick: function () { P.openWindow('rating'); },
  });
  UI.status.add({
    id: 'guests', order: 20, icon: 'guests', tip: 'park.guestsTip',
    text: function () { return G.state ? G.fmt.int(G.state.park.guests) : ''; },
    onClick: function () { P.openWindow('guests'); },
  });
  UI.newsIcons.award = 'trophy';

  // The award jingles (award.won / award.lost, asked for by the sim through G.sfx) are in 92-sound.ui.js.

  G.i18n.add({
    en: {
      'park.win.tip': 'Park', 'park.ratingTip': 'Park rating (click for details)', 'park.guestsTip': 'Guests in the park (click for details)',
      'park.tab.overview': 'Overview', 'park.tab.rating': 'Park rating', 'park.tab.guests': 'Guests', 'park.tab.admission': 'Admission',
      'park.tab.stats': 'Statistics', 'park.tab.objective': 'Objective', 'park.tab.awards': 'Awards',
      'park.open': 'Open', 'park.closed': 'Closed', 'park.openTip': 'Open or close the park. A closed park lets nobody in.',
      'park.rating': 'Park rating', 'park.guests': 'Guests', 'park.fee': 'Entrance fee', 'park.weatherNow': 'Weather',
      'park.age': 'Park age', 'park.months': '{n} {n:month|months}',
      'park.trendUp': 'rising', 'park.trendDown': 'falling', 'park.trendFlat': 'steady',
      'park.judged': 'What the rating looks at',
      'park.in.happiness': 'Guest happiness', 'park.in.rides': 'Rides', 'park.in.ridesValue': '{n} open, {types} {types:kind|kinds}, excitement {q}',
      'park.in.tidy': 'Tidiness', 'park.in.scenery': 'Scenery', 'park.in.needs': 'Hungry, thirsty or desperate guests',
      'park.in.lost': 'Lost guests', 'park.in.broken': 'Rides broken down', 'park.in.awards': 'Awards',
      'park.adv.none': 'Nothing holds the rating down much just now.',
      'park.adv.tidy': 'litter', 'park.adv.tidy.tip': 'Litter on the paths costs the park rating {n} points. Hire another handyman and put bins and benches along every street.',
      'park.adv.thirsty': 'thirsty guests', 'park.adv.thirsty.tip': 'Thirsty guests cost the park rating {n} points. Build another drink stall where the guests are.',
      'park.adv.hungry': 'hungry guests', 'park.adv.hungry.tip': 'Hungry guests cost the park rating {n} points. Build another food stall where the guests are.',
      'park.adv.toilet': 'no restroom', 'park.adv.toilet.tip': 'Guests who cannot find a restroom cost the park rating {n} points. Build another restroom.',
      'park.adv.lost': 'lost guests', 'park.adv.lost.tip': 'Lost guests cost the park rating {n} points. Look for paths that end nowhere.',
      'park.adv.sick': 'queasy guests', 'park.adv.sick.tip': 'Queasy guests cost the park rating {n} points. Put benches near the exits of the wilder rides.',
      'park.adv.broken': 'rides out of order', 'park.adv.broken.tip': 'Rides out of order cost the park rating {n} points. A mechanic who inspects them often keeps them running.',
      'park.adv.vandalism': 'vandalism', 'park.adv.vandalism.tip': 'Smashed benches, bins and lamps cost the park rating {n} points. A security guard keeps vandals in check and handymen mend what is broken.',
      'park.adv.grass': 'long grass', 'park.adv.grass.tip': 'Long grass beside the paths costs the park rating {n} points. Handymen who mow keep the lawns short.',
      'park.in.grass': 'Long grass by the paths', 'park.in.grassValue': '{n} {n:tile|tiles}',
      'park.adv.rides': 'few rides', 'park.adv.rides.tip': 'More rides, of different kinds and more exciting, could add up to {n} points to the park rating.',
      'park.adv.scenery': 'little scenery', 'park.adv.scenery.tip': 'Trees, flower beds and fountains could add up to {n} points to the park rating.',
      'park.guestsInPark': 'guests in the park', 'park.draws': 'the park can draw about {n}',
      'park.demand': 'Why guests come', 'park.d.base': 'Rides and shops attract', 'park.d.rating': 'Park rating',
      'park.d.price': 'Entrance fee', 'park.d.marketing': 'Marketing', 'park.d.weather': 'Weather', 'park.d.awards': 'Awards',
      'park.d.word': 'Word of mouth', 'park.d.age': 'How long the park has been open',
      'park.demandNote': 'More rides, more variety and a fair entrance fee bring more guests.',
      'park.feeWorth': 'A visit is worth about', 'park.fee.free': 'Entry is free.', 'park.fee.bargain': 'Guests think the fee is a bargain.',
      'park.fee.fair': 'Guests think the fee is fair.', 'park.fee.dear': 'Guests think the fee is too high. Many turn away.',
      'park.fee.absurd': 'Almost nobody will pay this much.',
      'park.pricing': 'Pricing model', 'park.pricing.both': 'Entrance fee and ride tickets', 'park.pricing.gate': 'Entrance fee only, rides are free',
      'park.pricing.rides': 'Free entry, guests pay per ride',
      'park.gate': 'At the gate', 'park.admissions': 'Admissions so far', 'park.admissionIncome': 'Admission income so far', 'park.admissionMonth': 'Admission income this month',
      'park.s.land': 'Land owned', 'park.s.landValue': '{n} tiles ({m2#area})', 'park.s.rides': 'Rides open', 'park.s.shops': 'Shops and stalls open',
      'park.s.peak': 'Most guests at once', 'park.s.inventions': 'Inventions', 'park.s.awards': 'Awards received',
      'park.obj.sandbox': 'Sandbox park: no objective. Build whatever you like.', 'park.obj.none': 'This park has no objective.',
      'park.obj.won': 'Objective achieved!', 'park.obj.lost': 'Objective failed.',
      'park.aw.none': 'No awards yet', 'park.aw.note': 'Awards in force (bright icons) nudge the park rating and the number of visitors for four months.',
    },
    zh: {
      'park.win.tip': '乐园', 'park.ratingTip': '乐园评价（点击查看详情）', 'park.guestsTip': '园内游客（点击查看详情）',
      'park.tab.overview': '概览', 'park.tab.rating': '乐园评价', 'park.tab.guests': '游客', 'park.tab.admission': '门票',
      'park.tab.stats': '统计', 'park.tab.objective': '目标', 'park.tab.awards': '奖项',
      'park.open': '营业中', 'park.closed': '已关闭', 'park.openTip': '开放或关闭乐园。关闭后不再有游客入园。',
      'park.rating': '乐园评价', 'park.guests': '游客', 'park.fee': '门票价格', 'park.weatherNow': '天气',
      'park.age': '开园时长', 'park.months': '{n} 个月',
      'park.trendUp': '上升中', 'park.trendDown': '下降中', 'park.trendFlat': '平稳',
      'park.judged': '评价依据',
      'park.in.happiness': '游客快乐度', 'park.in.rides': '游乐设施', 'park.in.ridesValue': '{n} 座开放，{types} 种，兴奋度 {q}',
      'park.in.tidy': '整洁度', 'park.in.scenery': '景观', 'park.in.needs': '饥饿、口渴或内急的游客',
      'park.in.lost': '迷路的游客', 'park.in.broken': '故障中的设施', 'park.in.awards': '奖项',
      'park.adv.none': '眼下没有什么明显拖累评价。',
      'park.adv.tidy': '垃圾', 'park.adv.tidy.tip': '步道上的垃圾让乐园评价少了 {n} 分。再雇一名清洁工，并沿每条主路摆上垃圾桶和长椅。',
      'park.adv.thirsty': '游客口渴', 'park.adv.thirsty.tip': '口渴的游客让乐园评价少了 {n} 分。在游客多的地方再建一个饮料摊。',
      'park.adv.hungry': '游客饥饿', 'park.adv.hungry.tip': '饥饿的游客让乐园评价少了 {n} 分。在游客多的地方再建一个食品摊。',
      'park.adv.toilet': '缺洗手间', 'park.adv.toilet.tip': '找不到洗手间的游客让乐园评价少了 {n} 分。再建一间洗手间。',
      'park.adv.lost': '游客迷路', 'park.adv.lost.tip': '迷路的游客让乐园评价少了 {n} 分。检查有没有断头路。',
      'park.adv.sick': '游客头晕', 'park.adv.sick.tip': '头晕的游客让乐园评价少了 {n} 分。在刺激设施的出口附近摆些长椅。',
      'park.adv.broken': '设施故障', 'park.adv.broken.tip': '故障中的设施让乐园评价少了 {n} 分。让机械师勤加检查，设施才不容易坏。',
      'park.adv.grass': '长草太多', 'park.adv.grass.tip': '步道旁的长草让乐园评价少了 {n} 分。让清洁工修剪草坪，草就不会长太高。',
      'park.in.grass': '步道旁的长草', 'park.in.grassValue': '{n} 格',
      'park.adv.vandalism': '物件被毁', 'park.adv.vandalism.tip': '被砸坏的长椅、垃圾桶和路灯让乐园评价少了 {n} 分。保安能震慑破坏者，清洁工会修好坏掉的物件。',
      'park.adv.rides': '设施太少', 'park.adv.rides.tip': '再多建些种类不同、更刺激的游乐设施，乐园评价最多还能提高 {n} 分。',
      'park.adv.scenery': '景观太少', 'park.adv.scenery.tip': '种些树木、花坛，建些喷泉，乐园评价最多还能提高 {n} 分。',
      'park.guestsInPark': '位游客在园内', 'park.draws': '乐园目前约能吸引 {n} 人',
      'park.demand': '游客为何而来', 'park.d.base': '设施与商店的吸引力', 'park.d.rating': '乐园评价',
      'park.d.price': '门票价格', 'park.d.marketing': '市场营销', 'park.d.weather': '天气', 'park.d.awards': '奖项',
      'park.d.word': '游客口碑', 'park.d.age': '开园时长',
      'park.demandNote': '设施越多、种类越丰富、门票越合理，游客就越多。',
      'park.feeWorth': '游客心中的门票价值约', 'park.fee.free': '免费入园。', 'park.fee.bargain': '游客觉得门票很划算。',
      'park.fee.fair': '游客觉得门票价格合理。', 'park.fee.dear': '游客觉得门票太贵，很多人掉头离开。',
      'park.fee.absurd': '几乎没人愿意付这么多钱。',
      'park.pricing': '收费方式', 'park.pricing.both': '大门门票和设施门票', 'park.pricing.gate': '只收大门门票，设施免费',
      'park.pricing.rides': '免费入园，按次付费',
      'park.gate': '大门统计', 'park.admissions': '累计入园人次', 'park.admissionIncome': '累计门票收入', 'park.admissionMonth': '本月门票收入',
      'park.s.land': '拥有土地', 'park.s.landValue': '{n} 格（{m2#area}）', 'park.s.rides': '开放中的设施', 'park.s.shops': '营业中的商店',
      'park.s.peak': '最高同时在园人数', 'park.s.inventions': '研发成果', 'park.s.awards': '获得奖项',
      'park.obj.sandbox': '沙盒乐园：没有目标，尽情建造吧。', 'park.obj.none': '本乐园没有设定目标。',
      'park.obj.won': '目标达成！', 'park.obj.lost': '目标失败。',
      'park.aw.none': '尚未获得任何奖项', 'park.aw.note': '生效中的奖项（亮色图标）会在四个月内影响乐园评价和游客数量。',
    },
  });
})();
