// 50-guests.ui.js -- guests, UI half: the entity provider (G.peepGfx sprites,
// level of detail, held items), click to inspect, the guest window, the
// guest list with its summary mode, the pick-up tool, toolbar and status bar.
(function () {
  'use strict';
  var G = globalThis.G, R = G.render, UI = G.ui, W = G.w, h = UI.h;
  var GU = G.guests, PG = G.peepGfx, L = G.peepLook, ST = GU.ST, PO = L.POSE;

  // ------------------------------------------------------------------ sprites
  R.registerEntityProvider('guests', function (view) {
    var st = G.state && G.state.guests, list = st && st.list;
    if (!list || !list.length) return;
    var alpha = G.sim.speed ? G.sim.alpha : 0, t = R.simTime, now = G.state.clock.tick, add = R.groupedAdd(G.skins.resolve('peep', 'add'));
    var EAT = PO.EAT, ok = EAT !== undefined, hand = L.ITEM, FOOD = hand.FOOD, DRINK = hand.DRINK;
    var rot = view.rot;
    var ax = rot === 0 || rot === 1 ? 32 : -32, ay = rot === 1 || rot === 2 ? 32 : -32;
    var bx = rot === 0 || rot === 3 ? 16 : -16, by = rot === 0 || rot === 1 ? 16 : -16;
    var vx0 = view.vx0 - 32, vx1 = view.vx1 + 32, vy0 = view.vy0 - 32, vy1 = view.vy1 + 32;
    for (var i = 0, len = list.length; i < len; i++) {
      var g = list[i], s = g.s;
      if (s === ST.RIDE || s === ST.TOILET || s === ST.AID || s === ST.HELD || s === ST.GONE) continue;
      var x = g.x, y = g.y;
      if (g.n > 0) { x += g.vx * alpha; y += g.vy * alpha; }
      var px = ax * x + ay * y;
      if (px < vx0 || px > vx1) continue;
      var py = bx * x + by * y - g.z * 8;
      if (py < vy0 || py > vy1) continue;
      var pose, item = (g.look >> 16) & 7;
      // Upper-body poses (they keep walking): just off a great ride he jumps for joy, near a show he
      // waves, with something to eat or drink he takes a bite or a sip now and then.
      pose = !ok ? -1 : jumping(g, now) ? PO.JUMP : now < g.ch && g.n > 0 ? PO.WAVE
        : item === FOOD || item === DRINK ? (((t + g.id * 11) / 40 | 0) % 3 === 0 ? (item === FOOD ? EAT : PO.DRINK) : -1) : -1;
      if (g.n > 0) {
        var wf = PG.walkFrame(g, g.id);
        if (pose >= 0) add(view, g.look, pose, PG.frame(pose, t + g.id * 3, pose === PO.JUMP ? 5 : 9), g.dir, x, y, g.z, 'guest', g.id, wf);
        else add(view, g.look, PO.WALK, wf, g.dir, x, y, g.z, 'guest', g.id);
        continue;
      }
      if (s === ST.SIT) pose = PO.SIT;
      else if (s === ST.SICK) pose = PO.SICK;
      else if (pose === PO.JUMP) { /* keeps jumping */ }
      else if (now < g.ch) pose = PO.CHEER;
      else if (s === ST.QUEUE) pose = PO.QUEUE;
      else if (pose < 0) pose = PO.STAND;
      add(view, g.look, pose, L.FRAMES[pose] > 1 ? PG.frame(pose, t + g.id * 3, pose === PO.JUMP ? 5 : 9) : 0, g.dir, x, y, g.z, 'guest', g.id);
    }
  }, { category: 'guest' });
  /** Just off a ride he loved (his newest thought, at most JUMP_FOR ticks old): he jumps for joy. */
  var JUMP_FOR = 40;
  function jumping(g, now) { var th = g.th[0]; return !!th && (th[0] === 'great' || th[0] === 'scaryFun') && now - th[2] < JUMP_FOR; }
  G.pick.register('guest', { click: function (t) { openGuest(t.id); } });

  // --------------------------------------------------------------- formatting
  function nameText(g) { return G.tv(GU.nameOf(g)); }
  function actText(g) { return G.tv(GU.activity(g)); }
  function thoughtText(th) { return G.tv(GU.thought(th)); }
  function days(ticks) { return G.t('guest.days', { n: Math.max(0, Math.floor(ticks / G.C.TICKS_PER_DAY)) }); }
  function goodColor(v) { return v > 0.6 ? '#3fa55b' : v > 0.3 ? '#f6b93b' : '#d8433b'; }
  function needColor(v) { return v > 0.72 ? '#d8433b' : v > 0.5 ? '#f6b93b' : '#17a398'; }
  function note(key) { return h('div.w-note', { text: G.t(key) }); }
  function setText(el, s) { if (el.textContent !== s) el.textContent = s; }
  function locate(g) { var p = GU.position(g); UI.goTo(p.x, p.y, p.z); }

  // ------------------------------------------------------------- pick up tool
  function startPickUp(id) {
    var r = UI.toastResult(GU.pickUp({ id: id }));
    if (!r.ok) return;
    var done = false;
    function target(p) {
      if (!p || !p.onMap) return null;
      var t = p.pick ? p.pick({ elements: true }) : null;
      if (t && t.type === 'element' && t.el.t === 'path') return { id: id, x: t.x, y: t.y, z: t.el.z };
      return { id: id, x: p.x, y: p.y };
    }
    G.tools.activate({
      id: 'guest.drop', cursor: 'grabbing',
      onHover: function (p) {
        var a = target(p), g = GU.get(id);
        if (!a || !g) { G.tools.setTip(null); return; }
        var res = GU.drop(a, { test: true });
        G.tools.setTip(res.ok ? G.t('guest.drop.tip', { name: GU.nameOf(g) }) : G.tErr(res), res.ok ? 'info' : 'error');
      },
      onDown: function (p) {
        var a = target(p);
        if (!a) return;
        var res = UI.toastResult(GU.drop(a));
        if (res.ok) { done = true; G.tools.cancel(); }
      },
      onCancel: function () { if (!done) GU.drop({ id: id }); },
      drawOverlay: function (view, ctx) {
        var p = G.input.pointer(), a = target(p), g = GU.get(id);
        if (!a || !g) return;
        var ok = GU.drop(a, { test: true }).ok;
        view.markTile(ctx, a.x, a.y, ok ? 'rgba(80,220,140,0.3)' : 'rgba(230,80,60,0.3)', ok ? '#2fbf71' : '#d8433b', 2);
        // the guest dangles a little above the spot under the pointer
        ctx.save();
        ctx.translate(view.lx(p.wx, p.wy), view.ly(p.wx, p.wy, p.z) - 14);
        G.skins.resolve('peep', 'draw')(ctx, g.look, PO.STAND, 0, 2);
        ctx.restore();
      },
    });
  }

  // ------------------------------------------------------------- guest window
  function buildOverview(id) {
    return function (body) {
      var g = GU.get(id);
      if (!g) { body.appendChild(note('guest.win.gone')); return; }
      function cur() { return GU.get(id); }
      body.appendChild(W.viewport({
        w: 312, h: 150, zoom: 1,
        follow: function () { var q = cur(); if (!q) return null; var p = GU.position(q); return { x: p.x, y: p.y, z: p.z + 1 }; },
        onClick: function () { var q = cur(); if (q) locate(q); },
      }));
      body.appendChild(W.row(
        W.textInput({ width: 170, maxLength: 32, get: function () { var q = cur(); return q ? nameText(q) : ''; }, set: function (v) { UI.toastResult(GU.rename({ id: id, name: v })); } }),
        W.spacer(),
        W.iconButton({ icon: 'target', tip: 'guest.locate', onClick: function () { var q = cur(); if (q) locate(q); } }),
        W.iconButton({ icon: 'up', tip: 'guest.pickUp', disabled: function () { return !GU.pickUp({ id: id }, { test: true }).ok; }, onClick: function () { startPickUp(id); } })));
      body.appendChild(W.label(function () { var q = cur(); return q ? actText(q) : ''; }));
      body.appendChild(W.bar({ label: 'guest.need.hap', get: function () { var q = cur(); return q ? q.hap / 100 : 0; }, color: goodColor }));
      var th = h('div.w-note');
      UI.bind(function () { var q = cur(); setText(th, q && q.th.length ? '“' + thoughtText(q.th[0]) + '”' : ''); });
      body.appendChild(th);
    };
  }
  function buildNeeds(id) {
    return function (body) {
      function val(k, good) { return function () { var q = GU.get(id); return q ? q[k] / 100 : 0; }; }
      body.appendChild(W.bar({ label: 'guest.need.hap', get: val('hap'), color: goodColor }));
      body.appendChild(W.bar({ label: 'guest.need.en', get: val('en'), color: goodColor }));
      body.appendChild(W.bar({ label: 'guest.need.hun', get: val('hun'), color: needColor }));
      body.appendChild(W.bar({ label: 'guest.need.thi', get: val('thi'), color: needColor }));
      body.appendChild(W.bar({ label: 'guest.need.bat', get: val('bat'), color: needColor }));
      body.appendChild(W.bar({ label: 'guest.need.nau', get: val('nau'), color: needColor }));
      body.appendChild(W.kv('guest.pref.intensity', function () { var q = GU.get(id); return q ? G.fmt.num(q.p0, 1) + ' – ' + G.fmt.num(q.p1, 1) : ''; }));
      body.appendChild(W.kv('guest.pref.nausea', function () { var q = GU.get(id); return q ? G.t('guest.tol.' + q.tol) : ''; }));
      body.appendChild(W.kv('guest.timeIn', function () { var q = GU.get(id); return q && q.in ? days(G.state.clock.tick - q.t0) : G.t('ui.none'); }));
    };
  }
  function rideName(rid) { var r = G.rides.get(rid); return r ? G.tv(G.rides.nameOf(r)) : G.t('guest.someRide'); }
  function buildRides(id) {
    return function (body) {
      function rd() { var q = GU.get(id); return q ? q.rd : []; }
      body.appendChild(W.kv('guest.rides.count', function () { var q = GU.get(id); return q ? G.fmt.int(q.nr) : ''; }));
      body.appendChild(W.kv('guest.rides.fav', function () { var q = GU.get(id); return q && q.fav ? rideName(q.fav) : G.t('ui.none'); }));
      body.appendChild(W.list({
        height: 150, rowH: 22, empty: 'guest.rides.none',
        count: function () { return rd().length; },
        row: function (i, el) { var a = rd(); setText(el, rideName(a[a.length - 1 - i])); },
        onClick: function (i) { var a = rd(), r = G.rides.get(a[a.length - 1 - i]); if (r && G.rides.ui && G.rides.ui.open) G.rides.ui.open(r.id); },
      }));
    };
  }
  var CATS = ['entry', 'rides', 'food', 'drink', 'souvenir', 'other'];
  function buildMoney(id) {
    return function (body) {
      body.appendChild(W.kv('guest.money.cash', function () { var q = GU.get(id); return q ? G.fmt.money(q.cash) : ''; }));
      var grp = W.group('guest.money.spent');
      CATS.forEach(function (c, k) {
        grp.appendChild(W.kv('guest.money.' + c, function () { var q = GU.get(id); return q ? G.fmt.money(q.sp[k]) : ''; }));
      });
      grp.appendChild(W.kv('guest.money.total', function () {
        var q = GU.get(id);
        return q ? G.fmt.money(q.sp.reduce(function (a, b) { return a + b; }, 0)) : '';
      }));
      body.appendChild(grp);
    };
  }
  function buildThoughts(id) {
    return function (body) {
      function th() { var q = GU.get(id); return q ? q.th : []; }
      body.appendChild(W.list({
        height: 150, rowH: 22, empty: 'guest.th.none',
        count: function () { return th().length; },
        row: function (i, el) { var s = thoughtText(th()[i]); setText(el, s); el._tip = s; },
      }));
    };
  }
  function invRows(g) {
    var inv = g.inv, out = [];
    if (inv.f) out.push(G.t('guest.inv.eating', { name: { key: 'shop.item.' + inv.f } }));
    if (inv.map) out.push(G.t('shop.item.map'));
    if (inv.umb) out.push(G.t('shop.item.umbrella'));
    if (inv.bal) out.push(G.t('shop.item.balloon'));
    if (inv.hat) out.push(G.t('shop.item.hat'));
    if (inv.plush) out.push(inv.plush > 1 ? G.t('guest.inv.many', { n: inv.plush, name: { key: 'shop.item.plush' } }) : G.t('shop.item.plush'));
    if (inv.tshirt) out.push(G.t('guest.inv.tshirt'));
    if (inv.souvenir) out.push(inv.souvenir > 1 ? G.t('guest.inv.many', { n: inv.souvenir, name: { key: 'guest.inv.souvenir' } }) : G.t('guest.inv.souvenir'));
    if (inv.photo) out.push(inv.photo > 1 ? G.t('guest.inv.many', { n: inv.photo, name: { key: 'guest.inv.photo' } }) : G.t('guest.inv.photo'));
    if (inv.tr) out.push(G.t('guest.inv.litter'));
    if (inv.v) out.push(G.t('guest.inv.voucher.' + inv.v.type, { name: inv.v.type === 'rideFree' ? rideName(inv.v.target) : inv.v.type === 'foodFree' ? { key: 'shop.item.' + inv.v.target } : '' }));
    return out;
  }
  function buildInventory(id) {
    return function (body) {
      function rows() { var q = GU.get(id); return q ? invRows(q) : []; }
      body.appendChild(W.list({
        height: 150, rowH: 22, empty: 'guest.inv.none',
        count: function () { return rows().length; },
        row: function (i, el) { setText(el, rows()[i] || ''); },
      }));
    };
  }
  function openGuest(id, tab) {
    if (!GU.get(id)) return null;
    var win = UI.openWindow({
      id: 'guest:' + id, icon: 'guest', w: 340,
      title: function () { var g = GU.get(id); return g ? nameText(g) : G.t('guest.win.gone'); },
      tabs: [
        { id: 'overview', icon: 'guest', title: 'guest.tab.overview', build: buildOverview(id) },
        { id: 'needs', icon: 'heart', title: 'guest.tab.needs', build: buildNeeds(id) },
        { id: 'rides', icon: 'ride', title: 'guest.tab.rides', build: buildRides(id) },
        { id: 'money', icon: 'coin', title: 'guest.tab.money', build: buildMoney(id) },
        { id: 'thoughts', icon: 'smile', title: 'guest.tab.thoughts', build: buildThoughts(id) },
        { id: 'inventory', icon: 'shop', title: 'guest.tab.inventory', build: buildInventory(id) },
      ],
      update: function (w) { if (!GU.get(id)) w.close(); },
    }, { id: id });
    if (tab && win) win.setTab(tab);
    return win;
  }

  // --------------------------------------------------------------- guest list
  var ui = { mode: 'list', sort: 'num', filter: 'all', group: 'act', label: '' };
  var cache = { at: -1, sig: '', rows: [], groups: [] };
  var FILTERS = {
    all: function () { return true; },
    inPark: function (g) { return !!g.in; },
    hungry: function (g) { return g.hun > 76; },
    thirsty: function (g) { return g.thi > 76; },
    toilet: function (g) { return g.bat > 80; },
    sick: function (g) { return g.nau > 50; },
    tired: function (g) { return g.en < 32; },
    unhappy: function (g) { return g.hap < 35; },
    happy: function (g) { return g.hap > 80; },
    broke: function (g) { return g.cash < 300; },
  };
  var SORTS = {
    num: function (a, b) { return a.num - b.num; },
    hap: function (a, b) { return b.hap - a.hap || a.num - b.num; },
    sad: function (a, b) { return a.hap - b.hap || a.num - b.num; },
    cash: function (a, b) { return b.cash - a.cash || a.num - b.num; },
    time: function (a, b) { return a.t0 - b.t0 || a.num - b.num; },
    rides: function (a, b) { return b.nr - a.nr || a.num - b.num; },
  };
  function thoughtKey(g) { return g.th.length ? g.th[0][0] + '|' + g.th[0][1] : ''; }
  function matches(g) {
    var f = ui.filter;
    if (FILTERS[f]) return FILTERS[f](g);
    if (f.charAt(0) === 'a') return GU.activityId(g) === f.slice(2);
    return thoughtKey(g) === f.slice(2);
  }
  function groupLabel(kind, key, g) {
    if (kind === 'act') return G.t('guest.grp.' + key);
    return key ? thoughtText(g.th[0]) : G.t('guest.grp.noThought');
  }
  function refreshCache() {
    var now = G.platform.now(), sig = ui.mode + '/' + ui.sort + '/' + ui.filter + '/' + ui.group + '/' + G.i18n.lang;
    if (sig === cache.sig && now - cache.at < 450 && now >= cache.at) return;
    cache.sig = sig; cache.at = now;
    var list = GU.list(), i, g;
    if (ui.mode === 'list') {
      var rows = [];
      for (i = 0; i < list.length; i++) if (matches(list[i])) rows.push(list[i]);
      rows.sort(SORTS[ui.sort] || SORTS.num);
      cache.rows = rows;
    } else {
      var by = {}, groups = [];
      for (i = 0; i < list.length; i++) {
        g = list[i];
        var key = ui.group === 'act' ? GU.activityId(g) : thoughtKey(g), e = by[key];
        if (!e) { e = by[key] = { key: key, n: 0, label: groupLabel(ui.group, key, g) }; groups.push(e); }
        e.n++;
      }
      groups.sort(function (a, b) { return b.n - a.n || (a.key < b.key ? -1 : 1); });
      cache.groups = groups;
    }
  }
  function touch() { cache.at = -1; }
  function buildList(body) {
    body.appendChild(W.row(
      W.tabs({ tabs: [{ id: 'list', label: 'guest.list.mode.list' }, { id: 'summary', label: 'guest.list.mode.summary' }], get: function () { return ui.mode; }, set: function (v) { ui.mode = v; touch(); UI.getWindow('guests').rebuild(); } }),
      W.spacer(),
      W.label(function () { return G.t('guest.list.count', { n: G.fmt.int(G.state.park.guests), all: G.fmt.int(GU.count()) }); })));
    if (ui.mode === 'list') {
      body.appendChild(W.row(
        W.dropdown({
          width: 150, get: function () { return ui.filter; }, set: function (v) { ui.filter = v; touch(); },
          options: function () {
            var o = Object.keys(FILTERS).map(function (k) { return { value: k, label: 'guest.filter.' + k }; });
            if (!FILTERS[ui.filter]) o.push({ value: ui.filter, label: function () { return ui.label; } });
            return o;
          },
        }),
        W.spacer(),
        W.dropdown({
          width: 130, get: function () { return ui.sort; }, set: function (v) { ui.sort = v; touch(); },
          options: Object.keys(SORTS).map(function (k) { return { value: k, label: 'guest.sort.' + k }; }),
        })));
      body.appendChild(W.list({
        height: 264, rowH: 24, empty: 'guest.list.empty',
        count: function () { refreshCache(); return cache.rows.length; },
        row: function (i, el) {
          var g = cache.rows[i];
          if (!g) return;
          if (!el._n) {
            el._d = h('span', { style: { display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', marginRight: '6px' } });
            el._n = h('b', { style: { marginRight: '8px' } });
            el._a = h('span');
            el.appendChild(el._d); el.appendChild(el._n); el.appendChild(el._a);
          }
          var c = goodColor(g.hap / 100);
          if (el._c !== c) { el._c = c; el._d.style.background = c; }
          setText(el._n, nameText(g));
          setText(el._a, ui.sort === 'cash' ? G.fmt.money(g.cash) + ' · ' + actText(g) : actText(g));
        },
        onClick: function (i) { var g = cache.rows[i]; if (g && GU.get(g.id)) { openGuest(g.id); locate(g); } },
      }));
    } else {
      body.appendChild(W.row(W.tabs({
        tabs: [{ id: 'act', label: 'guest.list.by.act' }, { id: 'thought', label: 'guest.list.by.thought' }],
        get: function () { return ui.group; }, set: function (v) { ui.group = v; touch(); },
      })));
      body.appendChild(W.list({
        height: 264, rowH: 24, empty: 'guest.list.empty',
        count: function () { refreshCache(); return cache.groups.length; },
        row: function (i, el) {
          var e = cache.groups[i];
          if (!e) return;
          var s = G.fmt.int(e.n) + ' × ' + e.label;
          setText(el, s);
          el._tip = s;
        },
        onClick: function (i) {
          var e = cache.groups[i];
          if (!e) return;
          ui.filter = (ui.group === 'act' ? 'a:' : 't:') + e.key; ui.label = e.label; ui.mode = 'list';
          touch();
          UI.getWindow('guests').rebuild();
        },
      }));
      body.appendChild(note('guest.list.summaryHint'));
    }
  }
  var listDef = { id: 'guests', title: 'guest.list.title', icon: 'guests', w: 360, build: buildList };
  function openList(filter) {
    if (filter && FILTERS[filter]) { ui.filter = filter; ui.mode = 'list'; touch(); }
    var w = UI.openWindow(listDef);
    if (filter) w.rebuild();
    return w;
  }

  GU.ui = { open: openGuest, openList: openList, pickUp: startPickUp };

  // ------------------------------------------------------------------ advisor
  // No restroom open while guests need one (the news says so once a month: 50-guests.js warnings()).
  var TOILET_GUESTS = 30;
  if (UI.advisor && UI.advisor.add) UI.advisor.add({
    id: 'toilets', order: 35, icon: 'guests',
    check: function () {
      var a = GU.stats(), need = a ? a.toilet : 0;
      if (!GU.toiletsOpen || !a || a.n < TOILET_GUESTS || need <= 0 || GU.toiletsOpen() > 0) return null;
      return { text: G.t('guest.adv.noToilets'), tip: G.t('guest.adv.noToilets.tip', { n: need }) };
    },
  });

  /** First candidate key no other shortcut uses yet. */
  function freeKey(cands) {
    var used = {};
    G.keys.list().forEach(function (s) { used[String(s.key).toLowerCase()] = 1; });
    for (var i = 0; i < cands.length; i++) if (!used[cands[i]]) return cands[i];
    return undefined;
  }
  var KEY = freeKey(['u', 'j', 'h']);
  UI.toolbar.add({
    id: 'guests', group: 'manage', order: 30, icon: 'guests', tip: 'guest.list.title', key: KEY,
    onClick: function () { UI.toggleWindow(listDef); },
    active: function () { return !!UI.getWindow('guests'); },
  });
  if (KEY) G.keys.register({ id: 'guests', key: KEY, label: 'guest.list.title', fn: function () { UI.toggleWindow(listDef); } });
  UI.status.add({
    id: 'guests', order: 20, icon: 'guests', tip: 'guest.status.tip',
    text: function () { return G.state ? G.fmt.int(G.state.park.guests) : ''; },
    onClick: function () { openList(); },
  });
  if (UI.newsIcons) UI.newsIcons.guest = 'guest';

  G.i18n.add({
    en: {
      'guest.win.gone': 'This guest has left the park', 'guest.locate': 'Show on the map', 'guest.pickUp': 'Pick up and move this guest',
      'guest.drop.tip': 'Put {name} down here', 'guest.days': '{n} {n:day|days}',
      'guest.tab.overview': 'Overview', 'guest.tab.needs': 'Needs', 'guest.tab.rides': 'Rides', 'guest.tab.money': 'Money',
      'guest.tab.thoughts': 'Thoughts', 'guest.tab.inventory': 'Carrying',
      'guest.need.hap': 'Happiness', 'guest.need.en': 'Energy', 'guest.need.hun': 'Hunger', 'guest.need.thi': 'Thirst',
      'guest.need.bat': 'Restroom', 'guest.need.nau': 'Nausea',
      'guest.pref.intensity': 'Preferred ride intensity', 'guest.pref.nausea': 'Nausea tolerance', 'guest.timeIn': 'Time in the park',
      'guest.tol.0': 'Low', 'guest.tol.1': 'Average', 'guest.tol.2': 'High', 'guest.tol.3': 'Iron stomach',
      'guest.rides.count': 'Rides taken', 'guest.rides.fav': 'Favourite ride', 'guest.rides.none': 'Has not been on a ride yet',
      'guest.money.cash': 'Cash in pocket', 'guest.money.spent': 'Spent so far', 'guest.money.entry': 'Park entry', 'guest.money.rides': 'Rides',
      'guest.money.food': 'Food', 'guest.money.drink': 'Drinks', 'guest.money.souvenir': 'Souvenirs', 'guest.money.other': 'Other',
      'guest.money.total': 'Total',
      'guest.th.none': 'Nothing on their mind', 'guest.inv.none': 'Carrying nothing', 'guest.inv.eating': '{name} (half finished)',
      'guest.inv.many': '{n} x {name}', 'guest.inv.photo': 'On-ride photo', 'guest.inv.litter': 'An empty wrapper, looking for a bin',
      'guest.inv.voucher.parkFree': 'Voucher: free entry', 'guest.inv.voucher.parkHalf': 'Voucher: half-price entry',
      'guest.inv.voucher.rideFree': 'Voucher: a free ride on {name}', 'guest.inv.voucher.foodFree': 'Voucher: a free {name}',
      'guest.list.title': 'Guests', 'guest.status.tip': 'Guests in the park (click for the list)',
      'guest.list.mode.list': 'Everyone', 'guest.list.mode.summary': 'Summary', 'guest.list.count': '{n} in the park, {all} in all',
      'guest.list.empty': 'No guests', 'guest.list.by.act': 'What they do', 'guest.list.by.thought': 'What they think',
      'guest.list.summaryHint': 'Click a line to list those guests.',
      'guest.filter.all': 'All guests', 'guest.filter.inPark': 'In the park', 'guest.filter.hungry': 'Hungry', 'guest.filter.thirsty': 'Thirsty',
      'guest.filter.toilet': 'Need a restroom', 'guest.filter.sick': 'Feeling sick', 'guest.filter.tired': 'Tired',
      'guest.filter.unhappy': 'Unhappy', 'guest.filter.happy': 'Very happy', 'guest.filter.broke': 'Nearly out of cash',
      'guest.sort.num': 'By arrival', 'guest.sort.hap': 'Happiest first', 'guest.sort.sad': 'Unhappiest first', 'guest.sort.cash': 'Richest first',
      'guest.sort.time': 'Longest stay first', 'guest.sort.rides': 'Most rides first',
      'guest.grp.arrive': 'Walking to the entrance', 'guest.grp.walk': 'Strolling around', 'guest.grp.goRide': 'Heading for a ride',
      'guest.grp.queue': 'Queuing', 'guest.grp.ride': 'On a ride', 'guest.grp.goShop': 'Heading for a shop', 'guest.grp.buy': 'At a counter',
      'guest.grp.toilet': 'In a restroom', 'guest.grp.aid': 'In first aid', 'guest.grp.goBench': 'Looking for a seat',
      'guest.grp.sit': 'Sitting on a bench', 'guest.grp.sick': 'Being sick', 'guest.grp.watch': 'Watching a ride',
      'guest.grp.leave': 'Leaving the park', 'guest.grp.held': 'In your hand', 'guest.grp.lost': 'Lost', 'guest.grp.gone': 'Gone',
      'guest.grp.noThought': 'Nothing in particular',
      'guest.inv.tshirt': 'Park T-shirt (wearing it)', 'guest.inv.souvenir': 'Souvenir',
    },
    zh: {
      'guest.win.gone': '这位游客已经离开乐园', 'guest.locate': '在地图上显示', 'guest.pickUp': '提起并移动这位游客',
      'guest.drop.tip': '把{name}放在这里', 'guest.days': '{n} 天',
      'guest.tab.overview': '概览', 'guest.tab.needs': '需求', 'guest.tab.rides': '设施', 'guest.tab.money': '钱包',
      'guest.tab.thoughts': '想法', 'guest.tab.inventory': '随身物品',
      'guest.need.hap': '快乐度', 'guest.need.en': '体力', 'guest.need.hun': '饥饿', 'guest.need.thi': '口渴',
      'guest.need.bat': '内急', 'guest.need.nau': '恶心',
      'guest.pref.intensity': '偏好的设施强度', 'guest.pref.nausea': '眩晕耐受度', 'guest.timeIn': '在园时间',
      'guest.tol.0': '低', 'guest.tol.1': '一般', 'guest.tol.2': '高', 'guest.tol.3': '铁胃',
      'guest.rides.count': '已玩设施数', 'guest.rides.fav': '最喜欢的设施', 'guest.rides.none': '还没玩过任何设施',
      'guest.money.cash': '身上现金', 'guest.money.spent': '已花费', 'guest.money.entry': '门票', 'guest.money.rides': '游乐设施',
      'guest.money.food': '食物', 'guest.money.drink': '饮料', 'guest.money.souvenir': '纪念品', 'guest.money.other': '其他',
      'guest.money.total': '合计',
      'guest.th.none': '暂时没什么想法', 'guest.inv.none': '两手空空', 'guest.inv.eating': '{name}（吃到一半）',
      'guest.inv.many': '{n} 个{name}', 'guest.inv.photo': '抓拍照片', 'guest.inv.litter': '一个空包装，正在找垃圾桶',
      'guest.inv.voucher.parkFree': '优惠券：免费入园', 'guest.inv.voucher.parkHalf': '优惠券：门票半价',
      'guest.inv.voucher.rideFree': '优惠券：免费玩一次{name}', 'guest.inv.voucher.foodFree': '优惠券：免费{name}一份',
      'guest.list.title': '游客', 'guest.status.tip': '园内游客数（点击查看列表）',
      'guest.list.mode.list': '全部游客', 'guest.list.mode.summary': '汇总', 'guest.list.count': '园内 {n} 人，共 {all} 人',
      'guest.list.empty': '没有游客', 'guest.list.by.act': '在做什么', 'guest.list.by.thought': '在想什么',
      'guest.list.summaryHint': '点击一行即可列出这些游客。',
      'guest.filter.all': '所有游客', 'guest.filter.inPark': '在园内', 'guest.filter.hungry': '饥饿', 'guest.filter.thirsty': '口渴',
      'guest.filter.toilet': '想上洗手间', 'guest.filter.sick': '感到恶心', 'guest.filter.tired': '疲惫',
      'guest.filter.unhappy': '不开心', 'guest.filter.happy': '非常开心', 'guest.filter.broke': '快没钱了',
      'guest.sort.num': '按到达顺序', 'guest.sort.hap': '最开心优先', 'guest.sort.sad': '最不开心优先', 'guest.sort.cash': '最有钱优先',
      'guest.sort.time': '入园最久优先', 'guest.sort.rides': '玩得最多优先',
      'guest.grp.arrive': '正走向大门', 'guest.grp.walk': '闲逛中', 'guest.grp.goRide': '前往游乐设施',
      'guest.grp.queue': '排队中', 'guest.grp.ride': '正在游玩', 'guest.grp.goShop': '前往商店', 'guest.grp.buy': '在柜台前',
      'guest.grp.toilet': '在洗手间', 'guest.grp.aid': '在急救室', 'guest.grp.goBench': '正在找座位',
      'guest.grp.sit': '坐在长椅上', 'guest.grp.sick': '正在呕吐', 'guest.grp.watch': '观看游乐设施',
      'guest.grp.leave': '正在离开乐园', 'guest.grp.held': '在你手里', 'guest.grp.lost': '迷路了', 'guest.grp.gone': '已离开',
      'guest.grp.noThought': '没什么特别的想法',
      'guest.inv.tshirt': '乐园T恤（穿在身上）', 'guest.inv.souvenir': '纪念品',
    },
  });
})();
