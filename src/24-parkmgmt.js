// 24-parkmgmt.js -- park management on top of the engine's G.park record:
// the park rating (0..999) computed from named inputs that other modules
// provide, guest demand (target guest count and spawn probability), the
// entrance fee and its perceived value, pricing model, statistics, history
// for the graphs and the objective registry. State: G.state.parkmgmt (the
// headline numbers stay in G.state.park). SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, P = G.park, U = G.util;

  var HIST_MAX = 200;         // daily samples kept
  var MAX_FEE = 20000;        // $200
  var DEMAND_EVERY = 25;      // ticks between demand updates (3 per day)
  var WEATHER_DAYS = 20;      // the weather that counts for demand: a running mean over about this many days
  var SEASON = 0.5;           // ... and how much of its swing reaches demand: a wet winter costs a park an eighth of
                              // its visitors, not a quarter
  var DOWN_DAYS = 10;         // rides out of order count for demand as a running mean over about this many days

  // state.parkmgmt = {
  //   pricing: 'both' | 'gate' | 'rides',   what the park may charge for
  //   guestCap: int,                        hard ceiling of the demand target
  //   target: int,                          guests the park attracts right now
  //   pull: int,                            guests the arrivals aim at: target with the park's standing as a running mean
  //   name: number,                         that running mean (rating x price x weather x awards x age x word of mouth)
  //   wx: number,                           weather factor of demand: running mean of G.weather.demandFactor()
  //   down: 0..1,                           share of the rides out of order, as a running mean
  //   accidents: number,                    decaying accident score
  //   word: 0..1,                           word of mouth: what leaving guests tell their friends (0.6 = nothing special)
  //   lastAccidentDay: int,                 clock.days of the last accident, -1 = never
  //   lowRating: bool,                      a low-rating warning is outstanding
  //   stats: { admissions, admissionIncome, peakGuests },
  //   hist: { rating: [], guests: [] }      daily samples, oldest first
  // }
  function st() { return G.state.parkmgmt; }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : (d || 0); }
  function c01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  // ------------------------------------------------------------- providers
  var providers = {};         // name -> fn() -> number
  var objectiveFn = null;

  // Aggregates over the rides module, used while it has not registered its
  // own providers. Everything is read defensively.
  var agg = { tick: -1, state: null, v: null };
  /** The ride as it rates in fair weather (ride.mods.fair of G.rides.computeRatings): the ride itself unless rain has taken some of its excitement. */
  function fineDay(r) {
    var rt = r.ratings, fair = r.mods ? r.mods.fair : undefined;
    if (!rt || !(fair > rt.excitement)) return r;
    var o = Object.create(r);
    o.ratings = { excitement: fair, intensity: rt.intensity, nausea: rt.nausea };
    return o;
  }
  function rideAgg() {
    var tick = G.state.clock.tick;
    if (agg.state === G.state && agg.tick === tick) return agg.v;
    var v = { count: 0, variety: 0, quality: 0, capacity: 0, broken: 0, shops: 0, food: 0, prices: 0 };
    var R = G.rides, S = G.shops, list = R && typeof R.list === 'function' ? R.list() : null;
    if (list && list.length) {
      var types = {}, items = {}, exc = 0, rated = 0, asked = 0, fair = 0, k;
      for (var i = 0; i < list.length; i++) {
        var r = list[i], status = R.statusOf ? R.statusOf(r) : (r.broken ? 'broken' : r.status);
        var attraction = R.isAttraction ? R.isAttraction(r) : !(r.kind === 'shop' || r.kind === 'facility');
        if (!attraction) {
          if (status !== 'open') continue;
          v.shops++;
          var sells = S && S.itemsOf ? S.itemsOf(r) : [];
          for (k = 0; k < sells.length; k++) {
            var it = S.item ? S.item(sells[k]) : null;
            if (!it || it.kind === 'food' || it.kind === 'drink') items[sells[k]] = 1;
          }
          continue;
        }
        if (status !== 'open' && status !== 'broken') continue;
        v.count++;
        if (!types[r.type]) { types[r.type] = 1; v.variety++; }
        if (status === 'broken') v.broken++;
        // Quality and fair price are those of a fine day: a shower takes the guests' wish to ride,
        // not the park's standing, and a ticket priced in sunshine is not dear because it rains.
        var fine = fineDay(r);
        if (fine.ratings && typeof fine.ratings.excitement === 'number') { exc += fine.ratings.excitement; rated++; }
        v.capacity += R.capacity ? num(R.capacity(r), 16) : 16;
        if (R.fairPrice && R.priceOf) { var fp = num(R.fairPrice(fine, true)); fair += fp; asked += Math.min(num(R.priceOf(r)), 1.5 * fp); }
      }
      v.quality = rated ? exc / rated : (v.count ? 4 : 0);
      v.prices = fair > 0 ? asked / fair : 0;
      for (var key in items) v.food++;
    }
    agg.tick = tick; agg.state = G.state; agg.v = v;
    return v;
  }

  /**
   * Rating / demand inputs. Each is a number; a module replaces the default
   * with P.provide(name, fn). Counts are numbers of guests.
   */
  var DEFAULTS = {
    guests: function () { return G.state.park.guests; },
    happiness: function () { return 0.6; },            // mean guest happiness 0..1
    hungry: function () { return 0; },                 // guests who are hungry
    thirsty: function () { return 0; },
    lost: function () { return 0; },                   // guests who cannot find their way
    needToilet: function () { return 0; },
    sick: function () { return 0; },
    litter: function () {                              // 0 (spotless) .. 1 (filthy)
      return G.paths && typeof G.paths.litterLevel === 'function' ? G.paths.litterLevel() : 0;
    },
    vandalism: function () {                           // 0 (all path furniture whole) .. 1 (smashed)
      return G.paths && typeof G.paths.brokenShare === 'function' ? G.paths.brokenShare() : 0;
    },
    scenery: function () {                             // 0 .. 1 park-wide scenery score
      var S = G.scenery;
      if (S && typeof S.parkScore === 'function') return S.parkScore();
      // What the park has spent on scenery: $15,000 worth reaches about 0.63.
      if (S && typeof S.totals === 'function') return 1 - Math.exp(-num(S.totals().value) / 1500000);
      return 0;
    },
    rideCount: function () { return rideAgg().count; },         // open rides
    rideVariety: function () { return rideAgg().variety; },     // distinct ride types among them
    rideQuality: function () { return rideAgg().quality; },     // mean excitement 0..10
    rideCapacity: function () { return rideAgg().capacity; },   // riders all open rides hold at once
    rideBroken: function () { return rideAgg().broken; },       // rides currently broken down
    ridePrices: function () { return rideAgg().prices; },       // ride tickets against their fair price: 0 free .. 1 fair .. 1.5
    shopCount: function () { return rideAgg().shops; },         // open shops and stalls
    foodVariety: function () { return rideAgg().food; },        // distinct food and drink items on sale
    accidents: function () { return st().accidents; },          // decaying accident score
    awards: function () { return G.awards && G.awards.ratingBonus ? G.awards.ratingBonus() : 0; },
    reputation: function () { return st().word; },              // word of mouth 0..1 (P.wordOfMouth)
    // owned grass tiles near a path whose grass has grown long (G.grass.untidy, contract 3.0);
    // nothing while the fusion flag `grass` is off, so the rating is B's own until grass is drawn
    longGrass: function () {
      if (!G.fusion || !G.fusion.on('grass') || !G.grass || typeof G.grass.untidy !== 'function') return 0;
      return Math.max(0, num(G.grass.untidy()));
    },
  };

  /** Register an input provider: provide('happiness', fn) or provide({name: fn, ...}). */
  P.provide = function (name, fn) {
    if (name && typeof name === 'object') { for (var k in name) providers[k] = name[k]; return; }
    providers[name] = fn;
  };
  /** Current value of one input (provider, else the default, else 0). */
  P.input = function (name) {
    var fn = providers[name], d = DEFAULTS[name], v;
    if (fn) {
      try { v = fn(); } catch (e) { G.reportError(e, 'park.input.' + name); }
      if (typeof v === 'number' && isFinite(v)) return v;
    }
    return d ? num(d()) : 0;
  };
  /** All inputs as a plain object {name: number}. */
  P.inputs = function () {
    var o = {}, k;
    for (k in DEFAULTS) o[k] = P.input(k);
    for (k in providers) if (!(k in o)) o[k] = P.input(k);
    return o;
  };
  P.inputNames = function () { return Object.keys(DEFAULTS); };

  // ---------------------------------------------------------------- rating
  /**
   * Park rating 0..999 for a set of inputs (pure). Missing fields count as
   * "nothing there" (no rides, no guests, clean, no scenery).
   */
  var WORD_NEUTRAL = 0.6;     // word of mouth of a park nobody has an opinion about
  var WORD_BAD = 0.45;        // below this the park's name starts to cost rating ...
  var BAD_NAME = 150;         // ... up to this many points when nobody has a good word for it
  var WORD_VISITS = 30;       // about this many departures turn the word of mouth round
  var SMASHED = 90;           // rating points a park loses when its path furniture lies in pieces ...
  var SMASHED_ALL = 3;        // ... which is how a third of it broken looks
  var GRASS_TILES = 16;       // long grass beside the paths costs a rating point per this many tiles ...
  var GRASS_MAX = 30;        // ... up to this many (the mowing payoff of docs/fusion/PLAN.md G-STAFF item 3;
                              // 8 and 60 until the stage-3 BALANCE step, docs/fusion-ports.md bal-3a-grass)
  P.computeRating = function (i) { return ratingOf(i).rating; };
  /**
   * The same sum, taken apart: {rating, lost: {part: points}} where `lost` says how many rating
   * points each thing a player can do something about costs right now: `tidy` (litter), `hungry`,
   * `thirsty`, `toilet`, `lost`, `sick`, `broken` (rides out of order), `vandalism`, `accidents`,
   * `name` (a bad word of mouth), `grass` (long grass beside the paths, only with the fusion flag
   * `grass` on), `scenery` (what more scenery could add), `rides` (what more
   * and better rides could add) and `mood` (what happier guests would add). Pure.
   */
  P.ratingParts = function (i) { var r = ratingOf(i || P.inputs()); return { rating: r.rating, lost: r.lost }; };
  /**
   * What holds the rating down most, for the advisor: {part, points} or null when nothing costs
   * as much as ADVISE points. Things that are wrong now (dirt, needs, broken rides ...) come before
   * what is merely missing (`rides`, `scenery`); `mood` is never named, it follows from the rest.
   */
  var ADVISE = 20, NOW = ['tidy', 'hungry', 'thirsty', 'toilet', 'lost', 'sick', 'broken', 'vandalism', 'grass'];
  P.ratingAdvice = function (i) {
    var l = ratingOf(i || P.inputs()).lost, best = null, k;
    for (k = 0; k < NOW.length; k++) if (l[NOW[k]] >= ADVISE && (!best || l[NOW[k]] > l[best])) best = NOW[k];
    if (!best) best = l.rides >= 150 ? 'rides' : l.scenery >= 35 ? 'scenery' : l.rides >= 100 ? 'rides' : null;
    return best ? { part: best, points: Math.round(l[best]) } : null;
  };
  function ratingOf(i) {
    var guests = Math.max(0, num(i.guests));
    // With few guests their mood is weak evidence: blend towards neutral.
    var happy = U.lerp(0.6, c01(num(i.happiness, 0.6)), c01(guests / 30));
    function frac(c) { return guests > 0 ? c01(num(c) / guests) : 0; }
    var count = Math.max(0, num(i.rideCount)), variety = Math.max(0, num(i.rideVariety)), broken = Math.max(0, num(i.rideBroken));
    var rides = 150 * (1 - Math.exp(-variety / 5)) + 90 * (1 - Math.exp(-count / 9)) +
      (count > 0 ? 110 * c01(num(i.rideQuality) / 8) : 0);
    var litter = c01(num(i.litter)), scenery = c01(num(i.scenery));
    var score = 49 + rides + 330 * happy + 140 * (1 - litter) + 70 * scenery +
      60 * (1 - Math.exp(-guests / 400));
    var lost = {
      tidy: 140 * litter, hungry: 160 * frac(i.hungry), thirsty: 160 * frac(i.thirsty), lost: 220 * frac(i.lost),
      toilet: 120 * frac(i.needToilet), sick: 120 * frac(i.sick),
      broken: Math.min(120, 250 * broken / Math.max(1, count, broken)),                   // the share of the rides that is out of order
      vandalism: SMASHED * c01(SMASHED_ALL * num(i.vandalism)),                           // benches, bins and lamps left broken
      accidents: Math.min(300, 120 * Math.max(0, num(i.accidents))),
      name: BAD_NAME * c01(1 - num(i.reputation, WORD_NEUTRAL) / WORD_BAD),               // only a bad name costs rating
      grass: Math.min(GRASS_MAX, Math.floor(Math.max(0, num(i.longGrass)) / GRASS_TILES)),  // long grass beside the paths
    };
    var penalty = lost.hungry + lost.thirsty + lost.lost + lost.toilet + lost.sick + lost.broken + lost.vandalism + lost.accidents + lost.name + lost.grass;
    var r = Math.round(score - penalty + U.clamp(num(i.awards), -60, 60));
    lost.scenery = 70 * (1 - scenery); lost.rides = 350 - rides; lost.mood = 330 * (1 - happy);
    return { rating: r < 0 ? 0 : r > 999 ? 999 : r, lost: lost };
  }
  /** The rating the park is heading for (the shown rating follows it over a few days). */
  P.targetRating = function () { return P.computeRating(P.inputs()); };

  // ---------------------------------------------------------------- pricing
  /** 'both' (sandbox default), 'gate' (entry fee only, rides free) or 'rides' (free entry, pay per ride). */
  P.pricing = function () { return st().pricing; };
  P.canChargeEntry = function () { return st().pricing !== 'rides'; };
  P.canChargeRides = function () { return st().pricing !== 'gate'; };
  /**
   * What a ride is worth to a guest against its plain value (G.rides.rideValue applies it):
   * in a pay-per-ride park, where nobody has paid at the gate, guests give more for a ride.
   */
  P.rideWorth = function () { return st().pricing === 'rides' ? FREE_GATE : 1; };
  var FREE_GATE = 1.7;
  /** Entrance fee in cents that guests are asked for (0 when entry must be free). */
  P.entryFee = function () { return P.canChargeEntry() ? G.state.park.entryFee : 0; };
  P.MAX_FEE = MAX_FEE;
  /** Pure: what a visit is worth to a typical guest, in cents. */
  /**
   * Pure: what a visit is worth to a typical guest, in cents. Only rides that
   * work count (rideBroken of the rideCount are out of order), each further
   * ride adds less, and rides that sell tickets are worth less at the gate:
   * ridePrices is what they ask against their fair price (0 = free rides,
   * 1 = the fair price).
   */
  P.computeEntranceValue = function (i) {
    var all = Math.max(0, num(i.rideCount)), count = Math.max(0, all - Math.max(0, num(i.rideBroken)));
    var q = c01(num(i.rideQuality) / 10), share = all > 0 ? count / all : 0;
    // Nobody gets round thirty rides in a day: each further ride adds less (4 count as 3.1, 13 as 6.4,
    // 27 as 7.7). What a guest spends on ride tickets in a visit does not grow with the park either.
    var rides = RIDE_ROUND * (1 - Math.exp(-count / RIDE_ROUND)) * RIDE_WORTH * (0.5 + q) + Math.max(0, num(i.rideVariety)) * share * 80;
    var v = 300 + rides * (1 - TICKET_SHARE * c01(num(i.ridePrices))) + c01(num(i.scenery)) * 500;
    v *= 0.6 + 0.5 * c01(num(i.rating) / 999);
    return Math.round(v / 10) * 10;
  };
  // What the three pricing models take from a guest is meant to be about the same: free rides
  // behind a dear gate, a cheap gate with ride tickets, or tickets alone (P.rideWorth).
  var RIDE_WORTH = 400;       // cents the first working ride of middling excitement adds to the gate value
  var RIDE_ROUND = 8;         // no park is worth more than this many rides at the gate, however many it has
  var TICKET_SHARE = 0.75;    // part of their gate value that rides at their fair price take for themselves
  /** Perceived value of park entry in cents; guests compare the fee against it. */
  P.entranceValue = function () { return entranceValue(P.input('rideBroken')); };
  function entranceValue(broken) {
    return P.computeEntranceValue({
      rideCount: P.input('rideCount'), rideQuality: P.input('rideQuality'), rideVariety: P.input('rideVariety'),
      rideBroken: broken, ridePrices: P.canChargeRides() ? P.input('ridePrices') : 0,
      scenery: P.input('scenery'), rating: G.state.park.rating,
    });
  }
  /** Set the entrance fee: {fee: cents}. */
  P.setEntryFee = G.defineAction('park.setFee', {
    category: 'misc',
    check: function (a) {
      // typeof first: Math.round(null) is 0, which would make "no fee given" a free park
      var fee = typeof a.fee === 'number' ? Math.round(a.fee) : NaN;
      if (!(fee >= 0) || fee > MAX_FEE) return G.fail('err.badValue');
      if (fee > 0 && !P.canChargeEntry()) return G.fail('park.err.freeEntry');
      return G.ok(0, { fee: fee });
    },
    apply: function (a, r) {
      G.state.park.entryFee = r.fee;
      updateDemand();
      G.events.emit('parkChanged');
    },
  });
  /**
   * A guest pays at the gate. `voucher` is what G.marketing.rollVoucher gave
   * that guest (or null). Books the income and returns the cents paid.
   */
  P.payEntry = function (voucher, where) {
    var fee = P.entryFee(), s = st().stats;
    if (G.marketing && G.marketing.entryPrice) fee = G.marketing.entryPrice(fee, voucher);
    s.admissions++;
    if (fee > 0) {
      s.admissionIncome += fee;
      G.finance.earn(fee, 'admission', where);
    }
    return fee;
  };
  /** Part of an entrance ticket goes back to a guest (the park closed on him): booked against the admission income. */
  P.refundEntry = function (cents) {
    cents = Math.max(0, Math.round(num(cents)));
    if (!cents) return 0;
    st().stats.admissionIncome -= cents;
    G.finance.spend(cents, 'admission');
    return cents;
  };

  // ---------------------------------------------------------- word of mouth
  /**
   * A guest's verdict on the park as he leaves it (or is turned away at the
   * gate): score 0 (never again) .. 1 (wonderful); weight: how many guests'
   * worth of talk it is (default 1). The running mean is the park's word of
   * mouth: it scales demand and, when bad, lowers the rating.
   */
  P.noteVisit = function (score, weight) {
    // The talk of about three weeks counts: thirty departures in a small park, a fifth of the guests
    // in a big one (where thirty leave in a few days, and one bad afternoon would turn the park's
    // name, its demand and with them the next wave of arrivals).
    var s = st(), w = Math.max(0, num(weight, 1)) / Math.max(WORD_VISITS, num(G.state.park.guests) / 5);
    s.word += (c01(num(score, WORD_NEUTRAL)) - s.word) * Math.min(1, w);
    s.word = Math.round(s.word * 1e4) / 1e4;
  };
  /** Word of mouth 0..1 (0.6: nobody has much to say about the park). */
  P.wordOfMouth = function () { return st().word; };
  P.WORD_NEUTRAL = WORD_NEUTRAL;

  // ----------------------------------------------------------------- demand
  /**
   * Pure demand model. Inputs: rating, rideCount, rideVariety, rideCapacity,
   * shopCount, rideBroken (rides of the rideCount that are out of order:
   * they draw nobody), fee, value (perceived entrance value), word (word of
   * mouth 0..1, default neutral), marketing / weather / awards (multipliers,
   * default 1), ageMonths, freeEntry (pay-per-ride park), cap. Returns
   * {target, base, factors}. Monotone: rises with every input except `fee`
   * and `rideBroken`.
   */
  P.computeDemand = function (i) {
    var all = Math.max(0, num(i.rideCount)), count = Math.max(0, all - Math.max(0, num(i.rideBroken)));
    var share = all > 0 ? count / all : 1;
    // What the park draws at a rating of about 650 (f.rating is 1 there), before the other factors.
    // (FIRST_RIDES: the first few rides make a park worth the trip at all, and count for more than
    // the tenth does: +16 guests for one ride, +31 for three, FIRST_RIDES at most. A park of three
    // rides drew 45 guests and could not pay two staff; a park of forty rides does not notice.)
    var base = 11 + FIRST_RIDES * (1 - Math.exp(-count / 2)) + Math.max(0, num(i.rideCapacity)) * share * 0.83 + Math.max(0, num(i.rideVariety)) * share * 8.25 +
      count * 4.5 + Math.max(0, num(i.shopCount)) * 2.25;
    var f = {};
    f.rating = 0.2 + 1.467 * Math.pow(c01(num(i.rating) / 999), 1.4);      // 300: 0.47, 500: 0.76, 650: 1, 800: 1.27, 999: 1.67
    var ratio = i.freeEntry ? 0 : Math.max(0, num(i.fee)) / Math.max(100, num(i.value, 100));
    // Above the perceived value demand falls fast but never to nothing:
    // some guests still turn up at the gate (and may refuse to pay there).
    f.price = ratio <= 1 ? 1.3 - 0.4 * ratio : 0.25 + 0.65 * Math.exp(-1.6 * (ratio - 1));
    if (i.freeEntry) f.price = 1.1;        // rides charge instead
    f.marketing = Math.max(0, num(i.marketing, 1));
    f.weather = Math.max(0, num(i.weather, 1));
    f.awards = Math.max(0, num(i.awards, 1));
    f.age = 0.7 + 0.3 * (1 - Math.exp(-Math.max(0, num(i.ageMonths)) / 8));
    // A good name brings up to 30 % more visitors, a bad one keeps up to three in four away.
    var word = c01(num(i.word, WORD_NEUTRAL));
    f.word = word < WORD_NEUTRAL ? 0.25 + 0.75 * word / WORD_NEUTRAL : 1 + 0.3 * (word - WORD_NEUTRAL) / (1 - WORD_NEUTRAL);
    var t = base * f.rating * f.price * f.marketing * f.weather * f.awards * f.age * f.word;
    var cap = num(i.cap, 3000);
    return { target: Math.max(0, Math.min(cap, Math.round(t))), base: base, factors: f };
  };
  var FIRST_RIDES = 40;
  function demandInputs() {
    var down = downOfLate() * P.input('rideCount');
    return {
      rating: G.state.park.rating,
      rideCount: P.input('rideCount'), rideVariety: P.input('rideVariety'), rideCapacity: P.input('rideCapacity'),
      rideBroken: down, shopCount: P.input('shopCount'),
      fee: P.entryFee(), value: entranceValue(down), freeEntry: !P.canChargeEntry(), word: P.input('reputation'),
      marketing: G.marketing && G.marketing.demandBoost ? G.marketing.demandBoost() : 1,
      weather: 1 + (weatherOfLate() - 1) * SEASON,
      awards: G.awards && G.awards.demandFactor ? G.awards.demandFactor() : 1,
      ageMonths: P.ageMonths(),
      cap: st().guestCap,
    };
  }
  // People decide on a day out by the weather of the last weeks, not of the hour: one storm does not
  // empty a park, a wet month does. (When demand followed the weather of the moment, the number of
  // guests in a park in a rainy climate halved and doubled every few months.)
  function weatherNow() { return G.weather && G.weather.demandFactor ? num(G.weather.demandFactor(), 1) : 1; }
  function weatherOfLate() {
    var s = st();
    if (typeof s.wx !== 'number') s.wx = weatherNow();
    return s.wx;
  }
  // The same for rides out of order: a ride that stands still for an afternoon keeps nobody at home,
  // a park where a third of the rides never run does. s.down is the share of the rides that is broken,
  // as a running mean.
  function downNow() { var n = P.input('rideCount'); return n > 0 ? c01(P.input('rideBroken') / n) : 0; }
  function downOfLate() {
    var s = st();
    if (typeof s.down !== 'number') s.down = downNow();
    return s.down;
  }
  function stepDown() {
    var s = st(), d = downNow();
    if (typeof s.down !== 'number') s.down = d;
    else s.down = Math.round((s.down + (d - s.down) / (DOWN_DAYS * G.C.TICKS_PER_DAY / DEMAND_EVERY)) * 1e5) / 1e5;
  }
  function stepWeather() {
    var s = st(), w = weatherNow();
    if (typeof s.wx !== 'number') s.wx = w;
    else s.wx += (w - s.wx) / (WEATHER_DAYS * G.C.TICKS_PER_DAY / DEMAND_EVERY);
  }
  /** Full demand breakdown right now: {target, base, factors, inputs}. */
  P.demand = function () {
    var i = demandInputs(), d = P.computeDemand(i);
    d.inputs = i;
    return d;
  };
  // What arrivals follow. The park's draw is what the player has built (base: rides, seats, stalls)
  // and what people think of it (the standing: rating, price, weather, awards, age, word of mouth).
  // A new ride or an advertising campaign brings visitors at once; the standing gets round slowly,
  // and s.name is its running mean over about NAME_DAYS. (When arrivals followed the standing of
  // the hour, a crowded week lowered the rating, the rating the arrivals, and the numbers of a park
  // of 600 swung by half within four months.)
  function standing(f) { return f.rating * f.price * f.weather * f.awards * f.age * f.word; }
  function updateDemand(step) {
    var s = st(), d = P.computeDemand(demandInputs()), now = standing(d.factors);
    s.target = d.target;
    if (typeof s.name !== 'number') s.name = now;
    else if (step) {
      // (a park in its first NAME_YOUNG days has no name yet: people go by what is there)
      var days = Math.max(1, NAME_DAYS * Math.min(1, G.state.clock.days / NAME_YOUNG));
      s.name = Math.round((s.name + (now - s.name) / Math.max(1, days * G.C.TICKS_PER_DAY / DEMAND_EVERY)) * 1e5) / 1e5;
    }
    s.pull = Math.max(0, Math.min(num(s.guestCap, 3000), Math.round(d.base * d.factors.marketing * s.name)));
  }
  var NAME_DAYS = 30, NAME_YOUNG = 60;
  /** Number of guests the park attracts at the moment (updated three times a day). */
  P.targetGuests = function () { return st().target; };
  /**
   * Probability (0..0.6) that one new guest should arrive in this tick. The
   * guests module calls it once per tick: if (G.rng.chance(G.park.spawnRate())) spawn().
   *
   * Arrivals close FILL / visit of the gap between the guests in the park and what it draws
   * (state.parkmgmt.pull, see updateDemand) per tick; a visit is the mean stay of the guests'
   * config. So a park settles at FILL / (1 + FILL) of its draw, about four in five, and an empty
   * park gets there within a month. A park at or above its draw still gets a trickle, TRICKLE of
   * the stream that would hold that many guests: with no arrivals at all (as it was), a park that
   * had lost some of its draw sold next to no tickets until the crowd inside had gone home (a
   * loaded save of 312 guests: 33 tickets in two months).
   */
  P.spawnRate = function () {
    var park = G.state.park, s = st(), target = typeof s.pull === 'number' ? s.pull : s.target;
    if (!park.open || target <= 0) return 0;
    var visit = P.visitLength();
    return Math.min(0.6, 0.0015 + Math.max(TRICKLE * target, FILL * (target - park.guests)) / visit);
  };
  var VISIT = 8000, FILL = 3.6, TRICKLE = 0.3;
  // How long a visit lasts. Guests go home for reasons of their own (tired, broke, nothing left to
  // go on), so the length of a visit is measured, not configured: s.stay is the running mean over
  // the last STAY_OVER departures, and arrivals go by it. A park where guests stay twice as long
  // sells half as many tickets for the same crowd. Kept within STAY_LO .. STAY_HI of the planned
  // visit of the guests' config, so that a park nobody stays in is not rewarded with a stream of
  // tickets.
  var STAY_OVER = 20, STAY_LO = 0.75, STAY_HI = 2;
  function plannedVisit() {
    var cfg = G.guests && G.guests.config ? G.guests.config() : null;
    return Math.max(1000, cfg ? (cfg.stayMin + cfg.stayMax) / 2 : VISIT);
  }
  /** Ticks a visit lasts at present: what the guests who left of late stayed (the planned visit until some have). */
  P.visitLength = function () {
    var s = st(), plan = plannedVisit();
    return typeof s.stay === 'number' ? Math.min(STAY_HI * plan, Math.max(STAY_LO * plan, s.stay)) : plan;
  };
  /** A guest went home after `ticks` in the park (the guests module, for every visit that ran its course). */
  P.noteStay = function (ticks) {
    var s = st(), t = Math.max(0, num(ticks));
    s.stay = Math.round(typeof s.stay === 'number' ? s.stay + (t - s.stay) / STAY_OVER : (plannedVisit() * (STAY_OVER - 1) + t) / STAY_OVER);
  };

  // ------------------------------------------------------------------ misc
  /**
   * Months since the park opened. A generated park (68-parkgen.js) was open before the game began:
   * state.parkmgmt.age0 is its age in months on the first day (absent: a new park).
   */
  P.ageMonths = function () { return Math.max(0, G.clock.monthsElapsed() + (st().age0 || 0)); };
  /** Lifetime counters: {admissions, admissionIncome, peakGuests}. */
  P.stats = function () { return st().stats; };
  /** Daily samples {rating: [], guests: []}, oldest first. */
  P.history = function () { return st().hist; };
  /** A ride crash or similar: severity 1 = serious. Lowers the rating for months. */
  P.reportAccident = function (severity) {
    var s = st();
    s.accidents += severity === undefined ? 1 : Math.max(0, severity);
    s.lastAccidentDay = G.state.clock.days;
  };
  /** Days since the last reported accident (Infinity-free: -1 = never). */
  P.daysSinceAccident = function () {
    var d = st().lastAccidentDay;
    return d < 0 ? -1 : G.state.clock.days - d;
  };
  /**
   * Objective registry for the scenario module. fn() returns null or
   *   { status: 'active' | 'won' | 'lost',
   *     title: {key, params},                         headline
   *     lines: [{ key, params, done: bool, progress: 0..1 }],
   *     deadline: {key, params} }                      optional
   * The park window's objective tab renders it.
   */
  P.setObjective = function (fn) { objectiveFn = fn; };
  P.objective = function () {
    if (!objectiveFn) return null;
    try { return objectiveFn() || null; } catch (e) { G.reportError(e, 'park.objective'); return null; }
  };

  function push(arr, v) {
    arr.push(v);
    if (arr.length > HIST_MAX) arr.splice(0, arr.length - HIST_MAX);
  }
  // The ride figures are cached per tick: forget them when the park changes within one
  // (building while the game is paused, a scenario laying out its park at tick 0).
  function forget() { agg.tick = -1; }
  G.events.on('action', forget);
  G.events.on('rideCreated', forget);
  G.events.on('rideRemoved', forget);
  G.events.on('rideChanged', forget);

  G.registerModule({
    name: 'parkmgmt',
    init: function (state, sc) {
      sc = sc || {};
      var pricing = sc.pricing === 'gate' || sc.pricing === 'rides' ? sc.pricing : 'both';
      state.parkmgmt = {
        pricing: pricing,
        guestCap: sc.guestCap > 0 ? sc.guestCap | 0 : 3000,
        target: 0,
        accidents: 0, lastAccidentDay: -1,
        word: WORD_NEUTRAL,
        lowRating: false,
        stats: { admissions: 0, admissionIncome: 0, peakGuests: 0 },
        hist: { rating: [], guests: [] },
      };
      if (pricing === 'rides' && state.park) state.park.entryFee = 0;
    },
    load: function (state) {
      if (!state.parkmgmt) this.init(state, null);
      if (typeof state.parkmgmt.word !== 'number') state.parkmgmt.word = WORD_NEUTRAL;      // a save from before word of mouth
      agg.tick = -1;
    },
    setup: function (state) {
      state.park.rating = P.targetRating();
      updateDemand();
    },
    tick: function () {
      if (G.state.clock.tick % DEMAND_EVERY === 0) { stepWeather(); stepDown(); updateDemand(true); }
    },
    daily: function () {
      var park = G.state.park, s = st();
      var target = P.targetRating(), d = target - park.rating;
      if (d) {
        var stepv = Math.max(1, Math.round(Math.abs(d) * 0.2));
        park.rating += d > 0 ? Math.min(d, stepv) : -Math.min(-d, stepv);
      }
      if (park.guests > s.stats.peakGuests) s.stats.peakGuests = park.guests;
      // Talk dies down: with nobody coming or going the word of mouth drifts back to neutral (half way in ten weeks).
      s.word = Math.round((s.word + (WORD_NEUTRAL - s.word) * 0.01) * 1e4) / 1e4;
      push(s.hist.rating, park.rating);
      push(s.hist.guests, park.guests);
      // One warning per dip, one all-clear when it recovers.
      if (!s.lowRating && park.rating < 300 && G.clock.monthsElapsed() >= 2) {
        s.lowRating = true;
        G.news.post({ kind: 'bad', key: 'park.news.lowRating' });
      } else if (s.lowRating && park.rating >= 380) {
        s.lowRating = false;
        G.news.post({ kind: 'good', key: 'park.news.ratingRecovered' });
      }
    },
    monthly: function () {
      var s = st();
      s.accidents = s.accidents < 0.05 ? 0 : Math.round(s.accidents * 800) / 1000;
    },
  });

  G.i18n.add({
    en: {
      'park.err.freeEntry': 'Entry to this park must stay free: guests pay per ride',
      'park.news.lowRating': 'The park rating has dropped very low. Guests are staying away.',
      'park.news.ratingRecovered': 'The park rating has recovered.',
    },
    zh: {
      'park.err.freeEntry': '本乐园必须免费入园：游客按次付费',
      'park.news.lowRating': '乐园评价已跌至很低，游客正在流失。',
      'park.news.ratingRecovered': '乐园评价已经回升。',
    },
  });
})();
