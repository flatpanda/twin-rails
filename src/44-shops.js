// 44-shops.js -- shops, stalls and facilities, sim half. Owns G.shops: the
// item catalogue, the 'shop' and 'facility' ride kinds (one tile, the front
// faces a path), per-item prices, selling and sales statistics. Shops are
// ride instances (G.state.rides.list) with kind 'shop' or 'facility'.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, R = G.rides, U = G.util, DX = G.DX, DY = G.DY;

  var items = {}, itemOrder = [];

  var S = G.shops = {
    MAX_PRICE: 2000,
    /**
     * Register something a shop can sell:
     * {id, nameKey, kind: 'food' | 'drink' | 'souvenir' | 'info' | 'service',
     *  stockCost, defaultPrice (cents),
     *  effects: {hunger, thirst, bathroom, nausea, happiness, cash}   deltas, see docs/api-rides.md
     *  litter: 'wrapper' | 'box' | 'cup' | 'stick' | null   what is left when it is finished
     *  time: ticks it takes to eat / drink / use,
     *  carry: tag of a thing the guest keeps ('balloon', 'hat', 'plush', 'map', 'umbrella'),
     *  treat: 'sweet' | 'toy'   something bought for the fun of it: guests come to want one
     *                           (docs/api-guests.md, "Treats") instead of buying it only in passing}
     */
    defineItem: function (def) {
      if (!def.nameKey) def.nameKey = 'shop.item.' + def.id;
      def.effects = def.effects || {};
      def.stockCost = def.stockCost || 0;
      def.defaultPrice = def.defaultPrice || 0;
      def.litter = def.litter || null;
      if (!items[def.id]) itemOrder.push(def.id);
      items[def.id] = def;
      return def;
    },
    item: function (id) { return items[id] || null; },
    items: function () { return itemOrder.map(function (id) { return items[id]; }); },
    isShop: function (ride) { return ride.kind === 'shop' || ride.kind === 'facility'; },
    /** Every shop and facility instance. */
    list: function () { return R.list().filter(S.isShop); },
    /** Item ids a shop sells. */
    itemsOf: function (shop) { var t = R.typeOf(shop); return (t && t.items) || []; },
    /** Tile in front of the counter where customers stand: {x, y, z, connected}. */
    front: function (shop) {
      var x = shop.x + DX[shop.dir], y = shop.y + DY[shop.dir], el = R.pathAt(x, y, shop.z, U.opp(shop.dir));
      return { x: x, y: y, z: el ? el.z : shop.z, connected: !!el };
    },
    priceOf: function (shop, itemId) {
      var p = shop.prices ? shop.prices[itemId] : undefined;
      return p === undefined ? (items[itemId] ? items[itemId].defaultPrice : 0) : p;
    },
    /**
     * What an item is worth to a typical guest right now, in cents (weather
     * changes it: umbrellas in the rain, cold things in the heat).
     */
    itemValue: function (itemId) {
      var it = items[itemId];
      if (!it) return 0;
      // A service is free by default but still worth something: `value` is its worth in cents.
      var v = it.value || it.defaultPrice * 1.15, w = G.weather && G.weather.get ? G.weather.get() : null;
      if (w) {
        var rain = U.clamp(+w.rain || 0, 0, 1), temp = typeof w.temp === 'number' ? w.temp : 20;
        if (it.weather === 'rain') v *= 1 + 1.5 * rain;
        else if (it.weather === 'hot') v *= U.clamp(1 + (temp - 20) * 0.03, 0.9, 1.5);   // 0.9 * 1.15 > 1: the default price
        else if (it.weather === 'sun') v *= w.kind === 'sunny' ? U.clamp(1 + (temp - 16) * 0.03, 1, 1.45) : 1;      // a hat in the sun
        else if (it.weather === 'cold') v *= U.clamp(1 - (temp - 18) * 0.03, 0.9, 1.5);  // is never dear, whatever the weather
      }
      return Math.round(v);
    },
    /** The shelf price an item has by default, in cents (0 for an unknown item). */
    priceOfItem: function (itemId) { return items[itemId] ? items[itemId].defaultPrice : 0; },
    /** Can a guest buy this here right now? */
    canSell: function (shop, itemId) {
      return S.isShop(shop) && shop.status === 'open' && S.itemsOf(shop).indexOf(itemId) >= 0;
    },
    /** Open shops that sell an item id, or any item of a kind ('food', 'drink', ...). */
    selling: function (what) {
      var out = [], list = R.list();
      for (var i = 0; i < list.length; i++) {
        var shop = list[i];
        if (!S.isShop(shop) || shop.status !== 'open') continue;
        var its = S.itemsOf(shop);
        for (var k = 0; k < its.length; k++) {
          if (its[k] === what || (items[its[k]] && items[its[k]].kind === what)) { out.push(shop); break; }
        }
      }
      return out;
    },
    /**
     * Sell one item. Books the income (category 'shops') and the stock cost
     * (category 'stock'); the BUYER side must take `price` from the guest and
     * apply `effects`. `price` (optional) overrides the shop's price for this
     * sale (vouchers). Returns {ok, err, price, item, effects, litter, carry, time}.
     */
    sell: function (shop, itemId, buyerId, price) {
      var it = items[itemId];
      if (!it || !S.isShop(shop) || S.itemsOf(shop).indexOf(itemId) < 0) return G.fail('shop.err.noItem');
      if (shop.status !== 'open') return G.fail('shop.err.closed');
      price = typeof price === 'number' ? Math.max(0, Math.round(price)) : S.priceOf(shop, itemId);
      shop.sold[itemId] = (shop.sold[itemId] || 0) + 1;
      var sb = shop.sb || (shop.sb = {});
      (sb[itemId] || (sb[itemId] = [0, 0, 0, 0, 0, 0]))[shop.st.bi]++;
      R.bookSale(shop, price, 1, G.finance.CAT.SHOPS);
      if (it.stockCost) {
        R.bookCost(shop, it.stockCost);
        G.finance.spend(it.stockCost, G.finance.CAT.STOCK);
      }
      return G.ok(0, { price: price, item: it, effects: it.effects, litter: it.litter, carry: it.carry || null, time: it.time || 0, buyer: buyerId });
    },
    /** Units of one item sold at this shop so far. */
    soldOf: function (shop, itemId) { return (shop.sold && shop.sold[itemId]) || 0; },
    /** Units of one item this shop sells a month, at the rate of its last rolling month (as R.stats counts customers). */
    soldPerMonth: function (shop, itemId) {
      var b = shop.sb && shop.sb[itemId], n = 0;
      if (!b) return 0;
      for (var i = 0; i < 6; i++) n += b[i];
      return Math.round(n * R.monthRate(shop));
    },
    /** What one sale of an item leaves after its stock cost at this shop's price, in cents. */
    marginOf: function (shop, itemId) { var it = items[itemId]; return it ? S.priceOf(shop, itemId) - it.stockCost : 0; },
    /**
     * What one item earns this shop a month: the units of its rolling month at today's margin (the
     * price less the stock cost), in cents. The stall's running cost is not in it: that belongs to
     * the stall as a whole (R.stats(shop).profitPerMonth).
     */
    earnsPerMonth: function (shop, itemId) { return S.soldPerMonth(shop, itemId) * S.marginOf(shop, itemId); },
  };

  /** args: {id, item, price} (cents) */
  S.setPrice = G.defineAction('shops.setPrice', {
    check: function (a) {
      var shop = R.get(a.id);
      if (!shop || !S.isShop(shop)) return G.fail('ride.err.noRide');
      if (S.itemsOf(shop).indexOf(a.item) < 0) return G.fail('shop.err.noItem');
      return typeof a.price === 'number' && a.price >= 0 && a.price <= S.MAX_PRICE ? G.ok(0) : G.fail('err.badValue');
    },
    apply: function (a) { R.get(a.id).prices[a.item] = Math.round(a.price); },
  });

  var shopKind = {
    attraction: false, placed: true, elType: 'shop',
    navPoint: function (shop) { var f = S.front(shop); return f.connected ? { x: f.x, y: f.y, z: f.z } : null; },
    create: function (ride, type) {
      // prices and sold: per item; sb: units sold per item in each of the six statistics buckets of the rolling month
      ride.prices = {};
      ride.sold = {};
      ride.sb = {};
      (type.items || []).forEach(function (id) { ride.prices[id] = items[id].defaultPrice; ride.sold[id] = 0; });
      ride.status = 'open';            // a stall trades as soon as it stands
    },
    // the rides module opened a new statistics bucket: start counting the items in it from zero
    onBucket: function (shop, bi) { for (var id in shop.sb) shop.sb[id][bi] = 0; },
  };
  R.registerKind('shop', shopKind);
  R.registerKind('facility', U.assign({}, shopKind));

  // Routing targets for "the nearest open shop that sells ...": 'item:<itemId>'
  // and 'sells:<kind>' (kind = 'food' | 'drink' | 'souvenir' | 'info' | 'service').
  function fronts(what) {
    return function () {
      var out = [], list = S.selling(what);
      for (var i = 0; i < list.length; i++) { var f = S.front(list[i]); if (f.connected) out.push({ x: f.x, y: f.y, z: f.z }); }
      return out;
    };
  }
  /** (Re)register the item and kind targets; called whenever a shop appears, goes or changes status. */
  S.refreshNav = function () {
    var N = G.nav, kindsSeen = {};
    if (!N || !N.setTarget) return;
    for (var i = 0; i < itemOrder.length; i++) {
      var it = items[itemOrder[i]];
      N.setTarget('item:' + it.id, fronts(it.id));
      if (!kindsSeen[it.kind]) { kindsSeen[it.kind] = 1; N.setTarget('sells:' + it.kind, fronts(it.kind)); }
    }
  };
  function shopEvent(ride) { if (ride && S.isShop(ride)) S.refreshNav(); }
  G.events.on('rideCreated', shopEvent);
  G.events.on('rideRemoved', shopEvent);
  G.events.on('rideChanged', shopEvent);
  G.registerModule({
    name: 'shops',
    load: function (state) {
      // shops saved before the monthly item counts existed start counting now
      var list = state.rides ? state.rides.list : [];
      for (var i = 0; i < list.length; i++) if (S.isShop(list[i]) && !list[i].sb) list[i].sb = {};
      S.refreshNav();
    },
  });

  // ------------------------------------------------------------------- items
  [
    { id: 'burger', kind: 'food', stockCost: 70, defaultPrice: 220, effects: { hunger: -55, thirst: 6, bathroom: 8, happiness: 4 }, litter: 'wrapper', time: 150 },
    { id: 'fries', kind: 'food', stockCost: 40, defaultPrice: 150, effects: { hunger: -35, thirst: 10, bathroom: 5, happiness: 3 }, litter: 'box', time: 120 },
    { id: 'noodles', kind: 'food', stockCost: 80, defaultPrice: 240, effects: { hunger: -65, thirst: -8, bathroom: 12, happiness: 5 }, litter: 'box', time: 180, weather: 'cold' },
    { id: 'popcorn', kind: 'food', stockCost: 30, defaultPrice: 130, effects: { hunger: -14, thirst: 12, happiness: 5 }, litter: 'box', time: 160, treat: 'sweet' },
    { id: 'icecream', kind: 'food', stockCost: 35, defaultPrice: 140, effects: { hunger: -8, thirst: -10, bathroom: 4, happiness: 8 }, litter: null, time: 100, weather: 'hot', treat: 'sweet' },
    { id: 'candyfloss', kind: 'food', stockCost: 25, defaultPrice: 120, effects: { hunger: -6, thirst: 8, nausea: 3, happiness: 8 }, litter: 'stick', time: 110, treat: 'sweet' },
    { id: 'soda', kind: 'drink', stockCost: 25, defaultPrice: 120, effects: { thirst: -55, bathroom: 18, happiness: 3 }, litter: 'cup', time: 90, weather: 'hot' },
    { id: 'lemonade', kind: 'drink', stockCost: 30, defaultPrice: 130, effects: { thirst: -60, bathroom: 16, happiness: 4 }, litter: 'cup', time: 90, weather: 'hot' },
    { id: 'coffee', kind: 'drink', stockCost: 35, defaultPrice: 150, effects: { thirst: -35, bathroom: 20, happiness: 4, energy: 30 }, litter: 'cup', time: 120, weather: 'cold' },
    { id: 'bubbletea', kind: 'drink', stockCost: 45, defaultPrice: 180, effects: { thirst: -50, hunger: -10, bathroom: 16, happiness: 6 }, litter: 'cup', time: 130 },
    { id: 'balloon', kind: 'souvenir', stockCost: 30, defaultPrice: 150, effects: { happiness: 10 }, carry: 'balloon', treat: 'toy' },
    { id: 'plush', kind: 'souvenir', stockCost: 180, defaultPrice: 600, effects: { happiness: 16 }, carry: 'plush' },
    { id: 'hat', kind: 'souvenir', stockCost: 120, defaultPrice: 400, effects: { happiness: 10 }, carry: 'hat', weather: 'sun' },
    { id: 'map', kind: 'info', stockCost: 10, defaultPrice: 60, effects: { happiness: 2 }, carry: 'map' },
    { id: 'umbrella', kind: 'info', stockCost: 90, defaultPrice: 300, effects: { happiness: 3 }, carry: 'umbrella', weather: 'rain' },
    { id: 'restroom', kind: 'service', stockCost: 0, defaultPrice: 0, value: 60, effects: { bathroom: -100 }, time: 120 },
    { id: 'firstaid', kind: 'service', stockCost: 0, defaultPrice: 0, value: 100, effects: { nausea: -100, happiness: 4 }, time: 200 },
    { id: 'cash', kind: 'service', stockCost: 0, defaultPrice: 0, value: 60, effects: { cash: 5000 }, time: 60 },
    // Ported from Lift Hill Tycoon (A6, docs/fusion-ports.md): A's item set against A's burger, put on
    // this game's burger (needs x100/255, price x1.47, stock x1.17, eating time x6.25). The T-shirt
    // is a souvenir the guest wears (carry 'tshirt', contract "Shop carry items" in PLAN 3.0).
    { id: 'hotdog', kind: 'food', stockCost: 45, defaultPrice: 150, effects: { hunger: -39, thirst: 8, bathroom: 6, happiness: 3 }, litter: 'wrapper', time: 110 },
    { id: 'pizza', kind: 'food', stockCost: 70, defaultPrice: 220, effects: { hunger: -51, thirst: 6, bathroom: 8, happiness: 4 }, litter: 'box', time: 150 },
    { id: 'tshirt', kind: 'souvenir', stockCost: 300, defaultPrice: 700, effects: { happiness: 12 }, carry: 'tshirt', weather: 'hot' },
  ].forEach(S.defineItem);

  // ------------------------------------------------------------------- types
  // look: parameters of the stall picture (44-shops.ui.js).
  [
    { id: 'burgerBar', tier: 0, items: ['burger'], cost: 26000, runCost: 1100, colors: ['#e8483f', '#f6c93a', '#fbfaf5'] },
    { id: 'sodaStand', tier: 0, items: ['soda'], cost: 20000, runCost: 900, colors: ['#3f7fe0', '#fbfaf5', '#e8483f'] },
    { id: 'iceCreamStall', tier: 0, items: ['icecream'], cost: 22000, runCost: 900, colors: ['#ef6aa8', '#fbfaf5', '#3cc4e8'] },
    { id: 'infoKiosk', tier: 0, items: ['map', 'umbrella'], cost: 18000, runCost: 800, colors: ['#27b3a7', '#fbfaf5', '#f6c93a'] },
    { id: 'restroom', tier: 0, kind: 'facility', items: ['restroom'], cost: 24000, runCost: 700, colors: ['#fbfaf5', '#3f7fe0', '#a7abb3'] },
    { id: 'fryShack', tier: 1, items: ['fries'], cost: 23000, runCost: 1000, colors: ['#f6c93a', '#e8483f', '#fbfaf5'] },
    { id: 'lemonadeStand', tier: 1, items: ['lemonade'], cost: 20000, runCost: 900, colors: ['#9bd13e', '#f6c93a', '#fbfaf5'] },
    { id: 'balloonStall', tier: 1, items: ['balloon'], cost: 19000, runCost: 800, colors: ['#9a55d4', '#fbfaf5', '#f6c93a'] },
    { id: 'popcornCart', tier: 2, items: ['popcorn'], cost: 21000, runCost: 900, colors: ['#e8483f', '#fbfaf5', '#f6c93a'] },
    { id: 'coffeeStall', tier: 2, items: ['coffee'], cost: 23000, runCost: 1000, colors: ['#8a5a3c', '#f6ecd2', '#3fae5a'] },
    { id: 'firstAid', tier: 2, kind: 'facility', items: ['firstaid'], cost: 28000, runCost: 1200, colors: ['#fbfaf5', '#2fa35a', '#a7abb3'] },
    { id: 'candyFlossStall', tier: 3, items: ['candyfloss'], cost: 21000, runCost: 900, colors: ['#3cc4e8', '#ef6aa8', '#fbfaf5'] },
    { id: 'noodleBar', tier: 3, items: ['noodles'], cost: 27000, runCost: 1100, colors: ['#e8483f', '#20222b', '#f6c93a'] },
    { id: 'souvenirShop', tier: 3, items: ['plush', 'hat'], cost: 30000, runCost: 1100, colors: ['#5c5fd6', '#f6c93a', '#fbfaf5'] },
    { id: 'cashMachine', tier: 4, kind: 'facility', items: ['cash'], cost: 32000, runCost: 500, colors: ['#5b6070', '#3fae5a', '#fbfaf5'] },
    { id: 'bubbleTeaStall', tier: 4, items: ['bubbletea'], cost: 25000, runCost: 1000, colors: ['#f28a2e', '#fbfaf5', '#8a5a3c'] },
    // (A6: A's stall cost and running cost x0.5, the ratio of A's burger bar to this game's)
    { id: 'hotDogCart', tier: 2, items: ['hotdog'], cost: 22000, runCost: 900, colors: ['#c8663a', '#f6c93a', '#fbfaf5'] },
    { id: 'pizzaOven', tier: 2, items: ['pizza'], cost: 27000, runCost: 1100, colors: ['#e8483f', '#3fae5a', '#fbfaf5'] },
    { id: 'teeShirtStall', tier: 2, items: ['tshirt'], cost: 25000, runCost: 900, colors: ['#3f7fe0', '#e8483f', '#fbfaf5'] },
  ].forEach(function (d) {
    d.kind = d.kind || 'shop';
    d.category = 'shop';
    d.w = 1; d.h = 1; d.height = 7;
    d.nameKey = 'shop.type.' + d.id;
    d.descKey = 'shop.desc.' + d.id;
    d.research = { category: 'shop', tier: d.tier };
    R.defineType(d);
  });

  G.i18n.add({
    en: {
      'shop.err.noItem': 'This shop does not sell that', 'shop.err.closed': 'The shop is closed',
      'shop.item.burger': 'Burger', 'shop.item.fries': 'Fries', 'shop.item.noodles': 'Noodle bowl', 'shop.item.popcorn': 'Popcorn',
      'shop.item.icecream': 'Ice cream', 'shop.item.candyfloss': 'Candy floss', 'shop.item.soda': 'Soda', 'shop.item.lemonade': 'Lemonade',
      'shop.item.coffee': 'Coffee', 'shop.item.bubbletea': 'Bubble tea', 'shop.item.balloon': 'Balloon', 'shop.item.plush': 'Plush toy',
      'shop.item.hat': 'Sun hat', 'shop.item.map': 'Park map', 'shop.item.umbrella': 'Umbrella', 'shop.item.restroom': 'Restroom visit',
      'shop.item.firstaid': 'First aid', 'shop.item.cash': 'Cash withdrawal',
      'shop.item.hotdog': 'Hot dog', 'shop.item.pizza': 'Pizza slice', 'shop.item.tshirt': 'Park T-shirt',
      'shop.type.hotDogCart': 'Hot Dog Cart', 'shop.desc.hotDogCart': 'A sausage in a soft bun, quick to eat on the way to the next ride.',
      'shop.type.pizzaOven': 'Pizza Oven', 'shop.desc.pizzaOven': 'Hot slices straight from a brick oven. A proper meal.',
      'shop.type.teeShirtStall': 'Tee Print Stall', 'shop.desc.teeShirtStall': 'T-shirts in the stall colour with the park printed on. Guests wear them home.',
      'shop.type.burgerBar': 'Burger Bar', 'shop.desc.burgerBar': 'Hot burgers, the classic answer to a hungry crowd.',
      'shop.type.sodaStand': 'Soda Stand', 'shop.desc.sodaStand': 'Cold fizzy drinks in paper cups.',
      'shop.type.iceCreamStall': 'Ice Cream Stall', 'shop.desc.iceCreamStall': 'Cones that sell themselves on a hot day.',
      'shop.type.infoKiosk': 'Information Kiosk', 'shop.desc.infoKiosk': 'Park maps so nobody gets lost, and umbrellas for the rain.',
      'shop.type.restroom': 'Restroom', 'shop.desc.restroom': 'Every park needs a few, sooner than you think.',
      'shop.type.fryShack': 'Fry Shack', 'shop.desc.fryShack': 'Salty fries in a box. They make people thirsty.',
      'shop.type.lemonadeStand': 'Lemonade Stand', 'shop.desc.lemonadeStand': 'Fresh lemonade, very good against thirst.',
      'shop.type.balloonStall': 'Balloon Stall', 'shop.desc.balloonStall': 'Bright balloons that guests carry around the park.',
      'shop.type.popcornCart': 'Popcorn Cart', 'shop.desc.popcornCart': 'A light snack with a smell that travels.',
      'shop.type.coffeeStall': 'Coffee Stall', 'shop.desc.coffeeStall': 'Hot coffee for cold days and tired legs.',
      'shop.type.firstAid': 'First Aid Room', 'shop.desc.firstAid': 'Queasy guests recover here after the wilder rides.',
      'shop.type.candyFlossStall': 'Candy Floss Stall', 'shop.desc.candyFlossStall': 'Spun sugar on a stick. Sticky and loved.',
      'shop.type.noodleBar': 'Noodle Bar', 'shop.desc.noodleBar': 'A filling bowl of noodles, best when it is cold out.',
      'shop.type.souvenirShop': 'Souvenir Shop', 'shop.desc.souvenirShop': 'Plush toys and sun hats to remember the day.',
      'shop.type.cashMachine': 'Cash Machine', 'shop.desc.cashMachine': 'Guests who run out of money can get more here.',
      'shop.type.bubbleTeaStall': 'Bubble Tea Stall', 'shop.desc.bubbleTeaStall': 'Milk tea with chewy pearls, a drink and a snack.',
    },
    zh: {
      'shop.err.noItem': '这家店不卖这个', 'shop.err.closed': '商店已关门',
      'shop.item.burger': '汉堡', 'shop.item.fries': '薯条', 'shop.item.noodles': '汤面', 'shop.item.popcorn': '爆米花',
      'shop.item.icecream': '冰淇淋', 'shop.item.candyfloss': '棉花糖', 'shop.item.soda': '汽水', 'shop.item.lemonade': '柠檬水',
      'shop.item.coffee': '咖啡', 'shop.item.bubbletea': '珍珠奶茶', 'shop.item.balloon': '气球', 'shop.item.plush': '毛绒玩具',
      'shop.item.hat': '遮阳帽', 'shop.item.map': '乐园地图', 'shop.item.umbrella': '雨伞', 'shop.item.restroom': '使用洗手间',
      'shop.item.firstaid': '急救护理', 'shop.item.cash': '取款',
      'shop.item.hotdog': '热狗', 'shop.item.pizza': '披萨', 'shop.item.tshirt': '乐园T恤',
      'shop.type.hotDogCart': '热狗推车', 'shop.desc.hotDogCart': '软面包夹香肠，边走边吃，赶往下一个设施。',
      'shop.type.pizzaOven': '披萨窑', 'shop.desc.pizzaOven': '砖窑里刚出炉的热披萨，正经的一餐。',
      'shop.type.teeShirtStall': 'T恤印制摊', 'shop.desc.teeShirtStall': '与小摊同色的T恤，印着乐园的名字。游客会穿着回家。',
      'shop.type.burgerBar': '汉堡店', 'shop.desc.burgerBar': '热腾腾的汉堡，对付饥饿人群的经典答案。',
      'shop.type.sodaStand': '汽水摊', 'shop.desc.sodaStand': '纸杯装的冰镇汽水。',
      'shop.type.iceCreamStall': '冰淇淋摊', 'shop.desc.iceCreamStall': '天一热，甜筒自己就卖出去了。',
      'shop.type.infoKiosk': '问讯亭', 'shop.desc.infoKiosk': '出售乐园地图，防止迷路；下雨时还有雨伞。',
      'shop.type.restroom': '洗手间', 'shop.desc.restroom': '每个乐园都需要几间，而且比你想的更早。',
      'shop.type.fryShack': '薯条屋', 'shop.desc.fryShack': '盒装咸薯条，吃了容易口渴。',
      'shop.type.lemonadeStand': '柠檬水摊', 'shop.desc.lemonadeStand': '现做柠檬水，解渴效果很好。',
      'shop.type.balloonStall': '气球摊', 'shop.desc.balloonStall': '鲜艳的气球，游客会拿着在园里逛。',
      'shop.type.popcornCart': '爆米花车', 'shop.desc.popcornCart': '清淡的小零食，香味飘得很远。',
      'shop.type.coffeeStall': '咖啡摊', 'shop.desc.coffeeStall': '热咖啡，天冷腿酸时的好伙伴。',
      'shop.type.firstAid': '急救室', 'shop.desc.firstAid': '玩完刺激设施后头晕的游客可以在这里恢复。',
      'shop.type.candyFlossStall': '棉花糖摊', 'shop.desc.candyFlossStall': '缠在棍子上的糖丝，黏手却人人爱。',
      'shop.type.noodleBar': '面馆', 'shop.desc.noodleBar': '一碗管饱的汤面，天冷时最受欢迎。',
      'shop.type.souvenirShop': '纪念品店', 'shop.desc.souvenirShop': '毛绒玩具和遮阳帽，留作今日纪念。',
      'shop.type.cashMachine': '取款机', 'shop.desc.cashMachine': '钱花光的游客可以在这里再取一些。',
      'shop.type.bubbleTeaStall': '奶茶铺', 'shop.desc.bubbleTeaStall': '带嚼劲珍珠的奶茶，既解渴又垫肚子。',
    },
  });
})();
