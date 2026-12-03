// 44-shops.ui.js -- shops, stalls and facilities, UI half: one-tile stall
// pictures (a body in one of three styles plus a sign object on the roof per
// type) and the shop window (overview, sales with per-item prices, colours).
// UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, W = G.w, R = G.rides, S = G.shops, GF = R.gfx, RU = R.ui;
  var wq = GF.wallQuad, DARK = '#3a3340', CREAM = '#fbfaf5';

  // ------------------------------------------------------------------ bodies
  // The model's front is its north side; o.dir turns it towards the path.
  function stallBody(p, o, roof) {
    p.box(-0.38, -0.38, 0, 0.38, 0.38, 3, o.c2);
    wq(p, o, 0, 0.38, 0.38, -0.3, 0.3, 1.3, 2.7, DARK);           // serving hatch
    wq(p, o, 0, 0.38, 0.38, -0.34, 0.34, 1.0, 1.3, o.c1);         // counter
    wq(p, o, 1, 0.38, 0.38, -0.2, 0.2, 1.5, 2.6, '#bfe3f2');
    wq(p, o, 3, 0.38, 0.38, -0.2, 0.2, 1.5, 2.6, '#bfe3f2');
    if (roof === 'cone') { GF.stripedCone(p, 0, 0, 0.68, 3, 4.5, 8, o.c0, CREAM); return 4.5; }
    p.box(-0.47, -0.47, 3, 0.47, 0.47, 3.45, o.c0);
    for (var f = 0; f < 4; f++) for (var k = 0; k < 4; k++) wq(p, o, f, 0.47, 0.47, -0.47 + k * 0.235, -0.47 + (k + 0.5) * 0.235, 2.65, 3, CREAM);
    return 3.45;
  }
  function buildingBody(p, o) {
    p.box(-0.42, -0.42, 0, 0.42, 0.42, 3.2, o.c0);
    wq(p, o, 0, 0.42, 0.42, -0.15, 0.15, 0, 2.4, o.c1);           // door
    wq(p, o, 1, 0.42, 0.42, -0.25, 0.25, 2.1, 2.7, '#bfe3f2');
    wq(p, o, 3, 0.42, 0.42, -0.25, 0.25, 2.1, 2.7, '#bfe3f2');
    wq(p, o, 2, 0.42, 0.42, -0.25, 0.25, 2.1, 2.7, '#bfe3f2');
    p.box(-0.46, -0.46, 3.2, 0.46, 0.46, 3.55, o.c2);
    return 3.55;
  }
  function machineBody(p, o) {
    p.box(-0.3, -0.24, 0, 0.3, 0.24, 3.4, o.c0);
    wq(p, o, 0, 0.3, 0.24, -0.2, 0.2, 1.9, 2.9, o.c1);            // screen
    wq(p, o, 0, 0.3, 0.24, -0.2, 0.2, 1.2, 1.6, '#c9ced6');       // keypad
    wq(p, o, 0, 0.3, 0.24, -0.12, 0.12, 0.6, 0.8, DARK);          // slot
    p.box(-0.34, -0.28, 3.4, 0.34, 0.28, 3.7, o.c2);
    return 3.7;
  }

  // ------------------------------------------------------------- roof signs
  function txt(p, x, y, z, s, col, px) {
    var c = p.ctx;
    c.font = 'bold ' + (px || 10) + 'px system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = col;
    c.fillText(s, p.sx(x, y), p.sy(x, y, z));
  }
  var SIGN = {
    burgerBar: function (p, o, t) {
      p.cyl(0, 0, 0.2, t, t + 0.35, '#d99a4e', 8); p.cyl(0, 0, 0.22, t + 0.35, t + 0.6, '#7a4a2b', 8);
      p.cyl(0, 0, 0.21, t + 0.6, t + 0.72, '#6cc24a', 8); p.frustum(0, 0, 0.2, 0.1, t + 0.72, t + 1.15, '#e0a85a', 8);
    },
    sodaStand: function (p, o, t) {
      p.frustum(0, 0, 0.11, 0.17, t, t + 1.3, '#e8483f', 8, CREAM);
      p.line(0.03, 0, t + 1.3, 0.11, 0, t + 2.2, CREAM, 1.8);
    },
    iceCreamStall: function (p, o, t) {
      p.frustum(0, 0, 0.03, 0.15, t, t + 1, '#e0a85a', 8);
      p.ball(0, 0, t + 1.25, 0.14, '#fbe3ee'); p.ball(0, 0, t + 1.7, 0.1, '#ef6aa8');
    },
    infoKiosk: function (p, o, t) {
      p.line(0, 0, t, 0, 0, t + 0.9, DARK, 2);
      p.ball(0, 0, t + 1.5, 0.19, '#3f7fe0');
      txt(p, 0, 0, t + 1.5, 'i', CREAM, 12);
    },
    restroom: function (p, o, t) {
      p.box(-0.2, -0.04, t, -0.02, 0.04, t + 1.1, '#3f7fe0'); p.box(0.02, -0.04, t, 0.2, 0.04, t + 1.1, '#ef6aa8');
      p.ball(-0.11, 0, t + 1.3, 0.06, '#3f7fe0'); p.ball(0.11, 0, t + 1.3, 0.06, '#ef6aa8');
    },
    fryShack: function (p, o, t) {              // a carton, wider at the top, with the fries standing out of it
      p.frustum(0, 0, 0.12, 0.19, t, t + 0.9, '#e8483f', 4, '#f6c93a');
      for (var i = -2; i <= 2; i++) p.line(i * 0.05, 0, t + 0.85, i * 0.085, 0, t + 1.8 - Math.abs(i) * 0.14, i & 1 ? '#f3b72e' : '#f6d357', 2.6);
    },
    lemonadeStand: function (p, o, t) {
      p.ball(0, 0, t + 0.5, 0.2, '#f6d83a');
      p.line(0, 0, t + 0.9, 0.08, 0.02, t + 1.25, '#3fae5a', 2.4);
    },
    balloonStall: function (p, o, t) {
      var B = [[-0.14, 0, 1.6, '#e8483f'], [0.1, 0.04, 1.9, '#f6c93a'], [0, -0.06, 2.3, '#3f7fe0']];
      for (var i = 0; i < 3; i++) p.line(0, 0, t, B[i][0], B[i][1], t + B[i][2], 'rgba(60,60,70,0.7)', 0.7);
      for (i = 0; i < 3; i++) p.ball(B[i][0], B[i][1], t + B[i][2], 0.12, B[i][3]);
    },
    popcornCart: function (p, o, t) {
      p.box(-0.15, -0.1, t, 0.15, 0.1, t + 0.9, CREAM);
      for (var i = -1; i <= 1; i++) p.line(i * 0.09, 0.1, t, i * 0.09, 0.1, t + 0.9, '#e8483f', 2);
      p.ball(-0.07, 0, t + 1.05, 0.07, '#fff4c2'); p.ball(0.06, 0, t + 1.08, 0.07, '#fff4c2'); p.ball(0, 0, t + 1.22, 0.07, '#fff8dc');
    },
    coffeeStall: function (p, o, t) {
      p.cyl(0, 0, 0.15, t, t + 0.8, CREAM, 8, '#6b4226');
      p.line(0.15, 0, t + 0.2, 0.24, 0, t + 0.45, CREAM, 2); p.line(0.24, 0, t + 0.45, 0.15, 0, t + 0.65, CREAM, 2);
      p.line(-0.04, 0, t + 1, 0, 0, t + 1.5, 'rgba(255,255,255,0.8)', 1.2); p.line(0.05, 0, t + 1.1, 0.08, 0, t + 1.7, 'rgba(255,255,255,0.8)', 1.2);
    },
    firstAid: function (p, o, t) {              // a green cross (not the red one, which is a protected sign)
      p.box(-0.07, -0.04, t, 0.07, 0.04, t + 1.2, '#2fa35a');
      p.box(-0.22, -0.04, t + 0.42, 0.22, 0.04, t + 0.78, '#2fa35a');
    },
    candyFlossStall: function (p, o, t) {
      p.line(0, 0, t, 0, 0, t + 0.9, '#f6ecd2', 1.6);
      p.ball(0, 0, t + 1.25, 0.22, '#f7a8cf'); p.ball(0.05, 0, t + 1.6, 0.13, '#fbc4df');
    },
    noodleBar: function (p, o, t) {
      p.frustum(0, 0, 0.1, 0.21, t, t + 0.65, '#e8483f', 8, '#f6e2a8');
      p.line(-0.05, 0, t + 0.65, 0.16, 0, t + 1.6, '#3a2a20', 1.4); p.line(0.02, 0, t + 0.65, 0.22, 0, t + 1.5, '#3a2a20', 1.4);
    },
    souvenirShop: function (p, o, t) {
      p.box(-0.16, -0.16, t, 0.16, 0.16, t + 0.7, '#9a55d4');
      p.line(0, -0.16, t + 0.7, 0, 0.16, t + 0.7, '#f6c93a', 2); p.line(-0.16, 0, t + 0.7, 0.16, 0, t + 0.7, '#f6c93a', 2);
      p.ball(0, 0, t + 0.85, 0.07, '#f6c93a');
    },
    cashMachine: function (p, o, t) {
      p.ball(0, 0, t + 0.6, 0.17, '#f6c93a');
      txt(p, 0, 0, t + 0.6, '$', '#7a5a10', 11);
    },
    bubbleTeaStall: function (p, o, t) {
      p.frustum(0, 0, 0.11, 0.17, t, t + 1.25, '#f1dcc0', 8, '#c9a27a');
      p.line(0.02, 0, t + 0.9, 0.09, 0, t + 2.1, '#e8483f', 2.6);
      var c = p.ctx;
      c.fillStyle = '#3a2a20';
      for (var i = 0; i < 4; i++) { c.beginPath(); c.arc(p.sx(0, 0) - 4 + i * 2.7, p.sy(0, 0, t + 0.25) - (i & 1) * 2, 1.2, 0, 6.3); c.fill(); }
    },
    hotDogCart: function (p, o, t) {             // a sausage in a bun with a line of mustard
      p.box(-0.24, -0.08, t, 0.24, 0.08, t + 0.3, '#e0a85a');
      p.line(-0.3, 0, t + 0.42, 0.3, 0, t + 0.42, '#b5452e', 5);
      p.line(-0.2, 0, t + 0.55, 0.2, 0, t + 0.5, '#f6c93a', 1.4);
    },
    pizzaOven: function (p, o, t) {              // a chimney, and a pizza on a stand
      p.box(0.18, 0.18, t, 0.34, 0.34, t + 1.4, '#a5503a');
      p.line(-0.12, 0, t, -0.12, 0, t + 0.7, DARK, 1.6);
      p.disc(-0.12, 0, t + 0.75, 0.3, '#e0a85a');
      p.disc(-0.12, 0, t + 0.8, 0.25, '#f2c84b');
      for (var i = 0; i < 5; i++) p.disc(-0.12 + Math.cos(i * 1.3) * 0.14, Math.sin(i * 1.3) * 0.14, t + 0.82, 0.045, '#c8332b');
    },
    teeShirtStall: function (p, o, t) {          // a T-shirt in the stall colour: what the guests will wear
      var c = p.ctx, x = p.sx(0, 0), y = p.sy(0, 0, t + 0.5);
      p.line(0, 0, t, 0, 0, t + 0.5, DARK, 1.4);
      c.beginPath();
      c.moveTo(x - 4, y - 13); c.lineTo(x - 10, y - 9); c.lineTo(x - 7.5, y - 5); c.lineTo(x - 5, y - 6.5); c.lineTo(x - 5, y);
      c.lineTo(x + 5, y); c.lineTo(x + 5, y - 6.5); c.lineTo(x + 7.5, y - 5); c.lineTo(x + 10, y - 9); c.lineTo(x + 4, y - 13);
      c.quadraticCurveTo(x, y - 10, x - 4, y - 13); c.closePath();
      c.fillStyle = o.c0; c.fill();
      c.strokeStyle = G.gfx.shade(o.c0, 0.7); c.lineWidth = 0.8; c.stroke();
      c.fillStyle = o.c2; c.fillRect(x - 2.5, y - 8, 5, 3);
    },
  };
  var BODY = { restroom: buildingBody, firstAid: buildingBody, cashMachine: machineBody };
  var CONE = { iceCreamStall: 1, balloonStall: 1, candyFlossStall: 1, popcornCart: 1, lemonadeStand: 1, hotDogCart: 1 };
  R.types().forEach(function (type) {
    if (type.kind !== 'shop' && type.kind !== 'facility') return;
    var id = type.id;
    GF.register(id, {
      platform: false, fence: false,
      base: function (p, o) {
        var top = BODY[id] ? BODY[id](p, o) : stallBody(p, o, CONE[id] ? 'cone' : 'flat');
        if (SIGN[id]) SIGN[id](p, o, top);
      },
    });
  });

  // ------------------------------------------------------------------ window
  var L = RU.live;
  function shopTabs(id) {
    return [
      {
        id: 'main', icon: 'shop', title: 'ride.tab.main',
        build: function (body) {
          var r = R.get(id), type = R.typeOf(r);
          body.appendChild(RU.viewportFor(r));
          body.appendChild(W.tabs({
            tabs: [{ id: 'closed', label: 'ride.st.closed' }, { id: 'open', label: 'ride.st.open' }],
            get: L(id, function (q) { return q.status; }), set: function (s) { RU.act(R.setStatus({ id: id, status: s })); },
          }));
          body.appendChild(RU.note(L(id, function (q) { return S.front(q).connected ? '' : G.t('shop.warn.noPath'); }), true));
          body.appendChild(RU.note(type.descKey));
          body.appendChild(W.row(W.label('ride.name'), W.spacer(), RU.nameInput(id)));
          body.appendChild(W.row(W.kv('ride.new.running', function () { return RU.perMonth(G.fmt.money(R.runCostPerMonth(null, type))); }), W.spacer(), RU.demolishButton(id)));
        },
      },
      {
        id: 'sales', icon: 'coin', title: 'shop.tab.sales',
        build: function (body) {
          S.itemsOf(R.get(id)).forEach(function (itemId) {
            var it = S.item(itemId);
            body.appendChild(W.group(it.nameKey,
              W.row(W.label('shop.price'), W.spacer(), W.price({
                max: S.MAX_PRICE, get: L(id, function (q) { return S.priceOf(q, itemId); }, 0),
                set: function (v) { S.setPrice({ id: id, item: itemId, price: v }); },
              })),
              W.kv('shop.fair', function () { return G.fmt.money(S.itemValue(itemId)); }),
              W.kv('shop.stockCost', function () { return G.fmt.money(it.stockCost); }),
              W.kv('shop.soldPerMonth', L(id, function (q) { return G.fmt.int(S.soldPerMonth(q, itemId)); })),
              W.kv('shop.sold', L(id, function (q) { return G.fmt.int(S.soldOf(q, itemId)); }))));
          });
          body.appendChild(RU.moneyKv('ride.incomePerMonth', id, function (s) { return s.incomePerMonth; }));
          body.appendChild(RU.moneyKv('ride.costPerMonth', id, function (s) { return s.costPerMonth; }));
          body.appendChild(RU.moneyKv('ride.profitPerMonth', id, function (s) { return s.profitPerMonth; }));
          body.appendChild(RU.moneyKv('ride.profitTotal', id, function (s) { return s.profit; }));
          body.appendChild(W.kv('ride.custTotal', L(id, function (q) { return G.fmt.int(q.st.cust); })));
        },
      },
      RU.coloursTab(id),
    ];
  }
  RU.registerKind('shop', { tabs: shopTabs, icon: 'shop' });
  RU.registerKind('facility', { tabs: shopTabs, icon: 'shop' });

  // ------------------------------------------------- the stalls in the list window
  // One row per thing sold: a stall with two items has two rows, each with its own price and sales.
  // Each row says what its item earns (units of the month at the price less the stock cost); what the
  // stall makes as a whole (sales less stock and running costs) stands in its first row.
  var LP = RU.listParts;
  var KINDS = ['food', 'drink', 'souvenir', 'info', 'service'];
  RU.listTab('shops', {
    label: 'ride.list.shops', icon: 'shop', attraction: false,
    filters: ['all', 'problems'].concat(KINDS),
    filterLabel: function (f) { return f === 'all' ? 'shop.list.f.all' : f === 'problems' ? 'ride.list.f.problems' : 'shop.kind.' + f; },
    rows: function (filter) {
      var out = [];
      R.list().forEach(function (r) {
        if (!S.isShop(r)) return;
        var info = R.statusInfo(r), st = null, name = '', first = true;
        if (filter === 'problems' && !info.level) return;
        S.itemsOf(r).forEach(function (itemId) {
          var it = S.item(itemId);
          if (KINDS.indexOf(filter) >= 0 && it.kind !== filter) return;
          if (!st) { st = R.stats(r); name = G.tv(R.nameOf(r)); }
          out.push({ id: r.id + ':' + itemId, rid: r.id, r: r, s: st, info: info, name: name, item: it, first: first, sold: S.soldPerMonth(r, itemId), earns: S.earnsPerMonth(r, itemId) });
          first = false;
        });
      });
      return out;
    },
    columns: function () {
      return [
        LP.nameColumn('shop.list.c.shop', 'shop.list.nRows'),
        LP.statusColumn(),
        { id: 'item', label: 'shop.list.c.item', width: 116, value: function (q) { return G.t(q.item.nameKey).toLowerCase(); }, text: function (q) { return G.t(q.item.nameKey); } },
        {
          id: 'price', label: 'shop.price', width: 92, align: 'center', desc: true,
          value: function (q) { return S.priceOf(q.r, q.item.id); },
          make: LP.priceCell(function (q) { return S.priceOf(q.r, q.item.id); }, function (q, v) { return S.setPrice({ id: q.rid, item: q.item.id, price: v }); }, S.MAX_PRICE),
          update: function (cell, q) { cell._tip = G.t('shop.list.priceTip', { fair: LP.money(S.itemValue(q.item.id)), stock: LP.money(q.item.stockCost) }); },
        },
        {
          id: 'fair', label: 'shop.list.c.fair', tip: 'shop.fair', width: 62, align: 'right', desc: true,
          value: function (q) { return S.itemValue(q.item.id); }, text: function (q) { return LP.money(S.itemValue(q.item.id)); },
          color: function (q) { return S.priceOf(q.r, q.item.id) > S.itemValue(q.item.id) ? LP.levelColor[1] : ''; },
        },
        {
          id: 'sold', label: 'shop.list.c.sold', tip: 'shop.soldPerMonth', width: 64, align: 'right', desc: true,
          value: function (q) { return q.sold; }, text: function (q) { return G.fmt.int(q.sold); },
          tipOf: function (q) { return G.t('shop.soldTip', { n: G.fmt.int(S.soldOf(q.r, q.item.id)) }); },
          total: function (rows) { return G.fmt.int(LP.sum(rows, function (q) { return q.sold; })); },
        },
        {
          id: 'earns', label: 'shop.list.c.earns', tip: 'shop.list.earnsTip', width: 74, align: 'right', desc: true,
          value: function (q) { return q.earns; }, text: function (q) { return LP.money(q.earns); },
          color: function (q) { return q.earns < 0 ? LP.levelColor[2] : ''; },
          tipOf: function (q) { return G.t('shop.list.earnsOf', { n: G.fmt.int(q.sold), margin: LP.money(S.marginOf(q.r, q.item.id)) }); },
          total: function (rows) { return LP.money(LP.sum(rows, function (q) { return q.earns; })); },
        },
        {
          id: 'profit', label: 'shop.list.c.profit', tip: 'shop.list.profitTip', width: 78, align: 'right', desc: true,
          value: function (q) { return q.s.profitPerMonth; }, text: function (q) { return q.first ? LP.money(q.s.profitPerMonth) : ''; },
          color: function (q) { return q.s.profitPerMonth < 0 ? LP.levelColor[2] : ''; },
          tipOf: function (q) { return G.t('ride.list.profitTip', { income: LP.money(q.s.incomePerMonth), costs: LP.money(q.s.costPerMonth) }); },
          total: function (rows) { return LP.money(LP.sum(rows, function (q) { return q.first ? q.s.profitPerMonth : 0; })); },
        },
      ];
    },
  });

  G.i18n.add({
    en: {
      'shop.tab.sales': 'Sales and prices', 'shop.price': 'Price', 'shop.fair': 'Guests find fair', 'shop.stockCost': 'Stock cost',
      'shop.sold': 'Sold so far', 'shop.soldTip': 'Sold so far: {n}', 'shop.soldPerMonth': 'Sold a month', 'shop.warn.noPath': 'The counter does not face a path: nobody can reach it.',
      'shop.list.f.all': 'All shops and facilities', 'shop.kind.food': 'Food', 'shop.kind.drink': 'Drinks', 'shop.kind.souvenir': 'Souvenirs',
      'shop.kind.info': 'Maps and umbrellas', 'shop.kind.service': 'Facilities',
      'shop.list.c.shop': 'Shop', 'shop.list.c.item': 'Sells', 'shop.list.c.fair': 'Guests find fair', 'shop.list.c.sold': 'Sold a month',
      'shop.list.c.earns': 'Earns a month', 'shop.list.earnsTip': 'What the item earns a month: its sales less its stock cost', 'shop.list.earnsOf': '{n} sold a month, {margin} on each',
      'shop.list.c.profit': 'Shop profit a month', 'shop.list.profitTip': 'What the whole shop makes a month: all its sales less stock and running costs',
      'shop.list.nRows': '{n} {n:line|lines}', 'shop.list.priceTip': 'Guests find fair: {fair}. Stock cost: {stock}',
    },
    zh: {
      'shop.tab.sales': '销售与定价', 'shop.price': '售价', 'shop.fair': '游客心理价位', 'shop.stockCost': '进货成本',
      'shop.sold': '累计售出', 'shop.soldTip': '累计售出：{n}', 'shop.soldPerMonth': '每月售出', 'shop.warn.noPath': '柜台没有朝向步道：没有人能走到这里。',
      'shop.list.f.all': '全部商店与服务设施', 'shop.kind.food': '食品', 'shop.kind.drink': '饮料', 'shop.kind.souvenir': '纪念品',
      'shop.kind.info': '地图与雨伞', 'shop.kind.service': '服务设施',
      'shop.list.c.shop': '商店', 'shop.list.c.item': '出售', 'shop.list.c.fair': '心理价位', 'shop.list.c.sold': '每月售出',
      'shop.list.c.earns': '每月毛利', 'shop.list.earnsTip': '这件商品每月赚多少：销售额减去进货成本', 'shop.list.earnsOf': '每月售出 {n} 件，每件赚 {margin}',
      'shop.list.c.profit': '商店每月利润', 'shop.list.profitTip': '整间商店每月的利润：全部销售额减去进货成本和运营成本',
      'shop.list.nRows': '{n} 行', 'shop.list.priceTip': '游客心理价位：{fair}。进货成本：{stock}',
    },
  });
})();
