// 62-marketing.js -- marketing campaigns (G.marketing), bought by the week.
// Every campaign raises guest demand while it runs; voucher campaigns also
// hand a voucher to some arriving guests, which the guests module redeems
// through the price helpers below. State: G.state.marketing.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;

  var MAX_WEEKS = 8;
  // weekly: cents per week; boost: demand multiplier while active;
  // voucher: share of arriving guests who carry the voucher; target: what the
  // player must choose ('ride' = a ride id, 'item' = a shop item id).
  // Priced against what a park takes: about $7 a month from each guest in it. Park advertising
  // ($860 a month for a third more visitors) starts to pay at around 350 guests.
  var TYPES = {
    parkFree: { weekly: 9000, boost: 1.25, voucher: 0.35, entry: true },
    parkHalf: { weekly: 6000, boost: 1.15, voucher: 0.45, entry: true },
    rideFree: { weekly: 5000, boost: 1.1, voucher: 0.4, target: 'ride' },
    foodFree: { weekly: 4000, boost: 1.08, voucher: 0.4, target: 'item' },
    adPark: { weekly: 20000, boost: 1.35 },
    adRide: { weekly: 12000, boost: 1.18, target: 'ride' },
  };
  var ORDER = ['parkFree', 'parkHalf', 'rideFree', 'foodFree', 'adPark', 'adRide'];

  // state.marketing = {
  //   campaigns: [{ type, target, weeks, startDay, endDay, cost }],   endDay: first day it no longer runs
  //   spent: cents, run: count of campaigns ever started
  // }
  function st() { return G.state.marketing; }
  function find(type) {
    var c = st().campaigns;
    for (var i = 0; i < c.length; i++) if (c[i].type === type) return c[i];
    return null;
  }
  // A ride campaign is for a ride guests can go on: not a stall, a restroom or a ride that is gone.
  function targetExists(kind, target) {
    if (target === undefined || target === null || target === '') return false;
    if (kind === 'ride' && G.rides && typeof G.rides.get === 'function') {
      var ride = G.rides.get(target);
      return !!ride && (typeof G.rides.isAttraction !== 'function' || G.rides.isAttraction(ride));
    }
    if (kind === 'item' && G.shops && typeof G.shops.item === 'function') return !!G.shops.item(target);
    return true;
  }
  /** Take a campaign off the list: its demand boost and its vouchers stop at once. */
  function end(c, newsKey, params) {
    var list = st().campaigns, i = list.indexOf(c);
    if (i < 0) return;
    list.splice(i, 1);
    params = params || {};
    params.name = { key: 'mkt.type.' + c.type };
    G.news.post({ kind: 'info', key: newsKey, params: params });
    G.events.emit('campaignEnded', c);
  }

  var MK = G.marketing = {
    TYPES: TYPES,
    ORDER: ORDER,
    MAX_WEEKS: MAX_WEEKS,
    /** Cost in cents of one week of a campaign type. */
    weeklyCost: function (type) { return TYPES[type] ? TYPES[type].weekly : 0; },
    /** Running campaigns: [{type, target, weeks, startDay, endDay, cost}] (do not mutate). */
    active: function () { return st().campaigns; },
    /** The running campaign of a type, or null. */
    campaign: function (type) { return find(type); },
    isActive: function (type) { return !!find(type); },
    /** Whole days a campaign still runs. */
    daysLeft: function (c) { return Math.max(0, c.endDay - G.state.clock.days); },
    /** Demand multiplier of everything running (1 = no campaign, capped at 2.2). */
    demandBoost: function () {
      var c = st().campaigns, m = 1;
      for (var i = 0; i < c.length; i++) m *= TYPES[c[i].type].boost;
      return m > 2.2 ? 2.2 : m;
    },
    /** Ride id of the running ride advertisement, or null (guests favour that ride). */
    advertisedRide: function () { var c = find('adRide'); return c ? c.target : null; },
    /**
     * Call once for every arriving guest. Returns null or a voucher
     * {type: 'parkFree' | 'parkHalf' | 'rideFree' | 'foodFree', target} to
     * keep on the guest (plain data). Uses the sim RNG.
     */
    rollVoucher: function () {
      var c = st().campaigns;
      for (var i = 0; i < c.length; i++) {
        var def = TYPES[c[i].type];
        if (def.voucher && G.rng.chance(def.voucher)) return { type: c[i].type, target: c[i].target };
      }
      return null;
    },
    /** Entrance fee for a guest holding `voucher` (may be null). */
    entryPrice: function (fee, voucher) {
      if (!voucher) return fee;
      if (voucher.type === 'parkFree') return 0;
      if (voucher.type === 'parkHalf') return Math.round(fee / 20) * 10;
      return fee;
    },
    /** Ride ticket price for a guest holding `voucher`. */
    ridePrice: function (rideId, price, voucher) {
      return voucher && voucher.type === 'rideFree' && voucher.target === rideId ? 0 : price;
    },
    /** Shop item price for a guest holding `voucher`. */
    itemPrice: function (itemId, price, voucher) {
      return voucher && voucher.type === 'foodFree' && voucher.target === itemId ? 0 : price;
    },
    /** True when the voucher is used up by that purchase (the guest then drops it). */
    voucherUsedBy: function (voucher, what, id) {
      if (!voucher) return false;
      if (what === 'entry') return voucher.type === 'parkFree' || voucher.type === 'parkHalf';
      if (what === 'ride') return voucher.type === 'rideFree' && voucher.target === id;
      if (what === 'item') return voucher.type === 'foodFree' && voucher.target === id;
      return false;
    },
  };

  /** Start a campaign: {type, weeks: 1..8, target}. One campaign per type at a time. */
  MK.start = G.defineAction('mkt.start', {
    category: 'marketing',
    check: function (a, opts) {
      var def = TYPES[a.type], weeks = a.weeks | 0;
      if (!def) return G.fail('err.badValue');
      if (!opts.free && G.scenarios && G.scenarios.rule && G.scenarios.rule('noMarketing')) return G.fail('scn.err.noMarketing');
      if (weeks < 1 || weeks > MAX_WEEKS || weeks !== a.weeks) return G.fail('err.badValue');
      if (find(a.type)) return G.fail('mkt.err.running');
      if (def.entry && G.park.entryFee && G.park.entryFee() <= 0) return G.fail('mkt.err.entryFree');
      if (def.target && !targetExists(def.target, a.target)) {
        return G.fail(def.target === 'ride' ? 'mkt.err.needRide' : 'mkt.err.needItem');
      }
      return G.ok(def.weekly * weeks, { weeks: weeks });
    },
    apply: function (a, r) {
      var m = st(), day = G.state.clock.days;
      var c = { type: a.type, target: TYPES[a.type].target ? a.target : null, weeks: r.weeks, startDay: day, endDay: day + r.weeks * 7, cost: r.cost };
      m.campaigns.push(c);
      m.spent += r.cost;
      m.run++;
      r.campaign = c;
      G.events.emit('campaignStarted', c);
    },
    where: function () { return null; },
  });

  G.registerModule({
    name: 'marketing',
    init: function (state) { state.marketing = { campaigns: [], spent: 0, run: 0 }; },
    load: function (state) { if (!state.marketing) this.init(state); },
    daily: function () {
      var m = st(), day = G.state.clock.days;
      for (var i = m.campaigns.length - 1; i >= 0; i--) {
        var c = m.campaigns[i];
        if (day >= c.endDay) end(c, 'mkt.news.ended');
      }
    },
  });
  // A campaign for one ride has nothing left to sell when that ride is demolished: it ends
  // (the weeks already paid for are lost) instead of boosting demand and handing out
  // vouchers for a ride that is not there.
  G.events.on('rideRemoved', function (ride) {
    if (!G.state || !G.state.marketing || !ride) return;
    var list = st().campaigns;
    for (var i = list.length - 1; i >= 0; i--) {
      var c = list[i];
      if (TYPES[c.type].target === 'ride' && c.target === ride.id) end(c, 'mkt.news.rideGone', { ride: G.rides.nameOf(ride) });
    }
  });

  G.i18n.add({
    en: {
      'mkt.type.parkFree': 'Free park entry vouchers', 'mkt.type.parkHalf': 'Half-price entry vouchers',
      'mkt.type.rideFree': 'Free ride vouchers', 'mkt.type.foodFree': 'Free food or drink vouchers',
      'mkt.type.adPark': 'Park advertising', 'mkt.type.adRide': 'Ride advertising',
      'mkt.err.running': 'That campaign is already running',
      'mkt.err.entryFree': 'Park entry is already free',
      'mkt.err.needRide': 'Choose a ride for this campaign',
      'mkt.err.needItem': 'Choose a shop item for this campaign',
      'mkt.news.ended': 'The marketing campaign "{name}" has ended.',
      'mkt.news.rideGone': 'The marketing campaign "{name}" has been called off: {ride} is no longer there.',
    },
    zh: {
      'mkt.type.parkFree': '免费入园券', 'mkt.type.parkHalf': '半价入园券',
      'mkt.type.rideFree': '设施免费体验券', 'mkt.type.foodFree': '免费餐饮券',
      'mkt.type.adPark': '乐园广告', 'mkt.type.adRide': '设施广告',
      'mkt.err.running': '该活动已在进行中',
      'mkt.err.entryFree': '入园本来就是免费的',
      'mkt.err.needRide': '请为这项活动选择一个游乐设施',
      'mkt.err.needItem': '请为这项活动选择一种商品',
      'mkt.news.ended': '营销活动“{name}”已结束。',
      'mkt.news.rideGone': '营销活动“{name}”已取消：{ride}已被拆除。',
    },
  });
})();
