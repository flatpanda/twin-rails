// 68-scenarios.js -- scenario catalogue (G.scenarios): eighteen original
// scenarios in four tiers (the fourth from premises of Lift Hill Tycoon), the
// pre-built starting parks, sandbox games and the persistent profile
// (completion, best score, unlock chain).
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, C = G.C;
  var PROFILE_KEY = 'skyrail.profile';
  var defs = [], byId = {};

  // state.scenarios = { id, sandbox: null | { style, size, seed, noMoney, allUnlocked }, rules?, seed? }
  // (what to start again for "restart"; the catalogue entry itself is code. seed: the layout of a
  // management scenario's generated park, see 68-parkgen.js and 68-scenarios.manage.js)

  // ----------------------------------------------------------- park builder
  // Lays out a starting park relative to the gate: u = tiles east of the gate
  // column, v = tiles into the park (the gate looks north, so v grows north).
  // The main street runs along u = 0. Everything goes through the normal
  // actions with {free: true} (or with `opts`, e.g. {} to pay like a player); a
  // failed step is logged, never thrown.
  var FREE = { free: true, unlocked: true };
  function Builder(gate, opts) {
    var OPT = opts || FREE;        // {} = paid and research-gated, as a player builds
    var X = gate.x, Y = gate.y, P = G.paths, R = G.rides, M = G.map, T = G.terrain;
    var en = P.entrances()[0], z = en ? en.z : M.minZ(X, Y - 1);
    var self = this, log = this.log = [];
    function must(r, what) {
      if (r && r.ok) return r;
      log.push(what + ': ' + (r ? r.err : 'no result'));
      return null;
    }
    this.z = z;
    this.wx = function (u) { return X + u; };
    this.wy = function (v) { return Y - v; };
    /** Grade the rectangle to the gate height and drain it (before anything is built there). */
    this.flat = function (u0, v0, u1, v1) {
      for (var v = v0; v <= v1; v++) {
        for (var u = u0; u <= u1; u++) {
          var x = X + u, y = Y - v;
          if (!M.inBounds(x, y) || M.els[y * M.W + x]) continue;
          if (!M.isFlat(x, y) || M.minZ(x, y) !== z) T.level({ x: x, y: y, size: 1, z: z, mode: 'hill' }, OPT);
          if (M.waterZ(x, y)) T.setWater({ x: x, y: y, size: 1, level: 0 }, OPT);
        }
      }
    };
    this.path = function (u, v, style, from) {
      if (P.at(X + u, Y - v)) return true;
      return !!must(P.place({ x: X + u, y: Y - v, style: style || 'tarmac', from: from }, OPT), 'path ' + u + ',' + v);
    };
    /** A straight run of footpath between two points of one row or column. */
    this.street = function (u0, v0, u1, v1, style) {
      var du = u1 > u0 ? 1 : u1 < u0 ? -1 : 0, dv = v1 > v0 ? 1 : v1 < v0 ? -1 : 0, u = u0, v = v0;
      for (var n = 0; n < 200; n++) {
        self.path(u, v, style);
        if (u === u1 && v === v1) break;
        u += du; v += dv;
      }
    };
    // What a scenario sets up was never paid for by the player: it sells at its
    // depreciated worth from the first day, piece by piece as well (R.used,
    // the piece records' `u`). A scripted player (paying OPT) builds like anyone.
    function given(ride) {
      if (!OPT.free || !ride) return;
      ride.pre = 1;
      if (ride.tk) ride.tk.ps.forEach(function (rec) { rec.u = -1; });
    }
    function finishRide(ride, o) {
      given(ride);
      if (o.price !== undefined || G.park.canChargeRides()) {
        var p = o.price !== undefined ? o.price : Math.round(R.fairPrice(ride) * 0.7 / 10) * 10;
        R.setPrice({ id: ride.id, price: Math.max(0, p) });
      }
      if (o.open !== false) must(R.setStatus({ id: ride.id, status: 'open' }), 'open ' + ride.type);
      if (o.age) self.age(ride, o.age);
    }
    /**
     * A flat ride beside a street running north along column `o.at` (0).
     * side: 1 east of it, -1 west; v: the ride's southern row; o.gap: queue
     * tiles between street and entrance (3: room for twelve, most of a load).
     * The exit is on the northern row.
     */
    this.ride = function (type, side, v, o) {
      o = o || {};
      var t = R.type(type), gap = o.gap || 3, at = o.at || 0;
      if (!t) { log.push('no ride type ' + type); return null; }
      var u0 = side > 0 ? at + gap + 2 : at - (gap + 1 + t.w), top = v + t.h - 1;
      var r = must(R.build({ type: type, x: X + u0, y: Y - top, dir: 0 }, OPT), type);
      if (!r) return null;
      var ride = R.get(r.id), hu = at + side * (gap + 1), hd = side > 0 ? 3 : 1;
      must(R.placeHut({ id: ride.id, role: 'entrance', x: X + hu, y: Y - v, dir: hd }), type + ' entrance');
      must(R.placeHut({ id: ride.id, role: 'exit', x: X + hu, y: Y - top, dir: hd }), type + ' exit');
      // The whole queue line first: a queue tile has two links, and on a ride two rows deep the
      // exit path beside it would take one of them and cut the line short.
      var k;
      for (k = 1; k <= gap; k++) self.path(at + side * k, v, o.queue || 'queueBlue', side > 0 ? 3 : 1);
      for (k = 1; k <= gap; k++) self.path(at + side * k, top);
      finishRide(ride, o);
      return ride;
    };
    /**
     * A built-in track design with its station next to the street (column
     * 0): designs whose huts face east go west of the street and the other
     * way round. v: row of the station's entrance. o.gap: queue tiles between
     * street and entrance (4: sixteen places, most of a train; one tile
     * starved every coaster a scenario came with).
     */
    this.design = function (id, v, o) {
      o = o || {};
      var d = G.track && G.track.design(id), gap = o.gap || 4;
      if (!d) { log.push('no design ' + id); return null; }
      // o.side = 1: the caller wants the station east of the street. A design whose huts would face
      // east there, away from the street (or that does not fit as it lies), is turned half round on
      // the same rows; if its huts still do not face the street it is not built (and the log says so).
      // (It used to be left standing with its entrance on no path: open, and no guest could reach it.)
      var probe = G.track.placeDesign({ design: id, x: X + (o.side > 0 ? gap + 2 : -gap - 2), y: Y - v, dir: 0 }, OPT);
      if (o.side > 0 && !(probe.ok && R.get(probe.id).entrance && R.get(probe.id).entrance.dir === 3)) {
        var first = probe.ok ? null : probe, box = G.track.designInfo(d).box;
        if (probe.ok) R.demolish({ id: probe.id }, OPT);
        probe = G.track.placeDesign({ design: id, x: X + gap + 2, y: Y - v + box[1] + box[3], dir: 2 }, OPT);
        var te = probe.ok ? R.get(probe.id).entrance : null;
        if (probe.ok && !(te && te.dir === 3)) { R.demolish({ id: probe.id }, OPT); probe = G.fail('scn.err.hutsAway'); }
        else if (!probe.ok && first) probe = first;                // (it fits neither way: the reason of the first try)
      }
      if (!must(probe, 'design ' + id)) return null;
      var ride = R.get(probe.id), e = ride.entrance, x = ride.exit;
      if (!e || !x) { log.push('design ' + id + ': no huts'); return ride; }
      // The design was placed for huts facing east (column -gap - 1); one facing west is moved across.
      if (e.dir === 3 && !(o.side > 0)) {
        R.demolish({ id: ride.id }, OPT);
        probe = must(G.track.placeDesign({ design: id, x: X + gap + 2, y: Y - v, dir: 0 }, OPT), 'design ' + id);
        if (!probe) return null;
        ride = R.get(probe.id); e = ride.entrance; x = ride.exit;
      }
      var side = e.dir === 3 ? 1 : -1, k;
      for (k = 1; k <= gap; k++) self.path(side * k, Y - e.y, o.queue || 'queueRed', side > 0 ? 3 : 1);
      for (k = 1; k <= gap; k++) self.path(side * k, Y - x.y);
      // A hut the two paths did not reach (an exit at a second station on the far side of the layout,
      // as the Sky Shuttle has it): the design is not left standing with a hut on no path.
      var xp = R.exitPoint(ride);
      if (!R.entryPoint(ride) || !xp || !xp.connected) {
        R.demolish({ id: ride.id }, OPT);
        log.push('design ' + id + ': scn.err.hutsAway');
        return null;
      }
      finishRide(ride, o);
      return ride;
    };
    /** A stall or facility on tile (u, v), its counter facing the street at column o.at (0). */
    this.shop = function (type, u, v, o) {
      var at = (o && o.at) || 0;
      var r = must(R.build({ type: type, x: X + u, y: Y - v, dir: u > at ? 3 : 1 }, OPT), type);
      var shop = r ? R.get(r.id) : null;
      given(shop);
      if (shop && o && o.age) self.age(shop, o.age);
      return shop;
    };
    this.item = function (u, v, item) { return !!must(P.placeItem({ x: X + u, y: Y - v, item: item }, OPT), item + ' ' + u + ',' + v); };
    /** Benches, bins and lamps along a street: every `step` tiles, cycling through `items`. */
    this.furnish = function (u0, v0, u1, v1, step, items) {
      var du = u1 > u0 ? 1 : u1 < u0 ? -1 : 0, dv = v1 > v0 ? 1 : v1 < v0 ? -1 : 0, u = u0, v = v0, n = 0, k = 0;
      items = items || ['bench', 'bin', 'lamp'];
      for (var i = 0; i < 200; i++) {
        if (i % step === 0 && P.at(X + u, Y - v) && P.placeItem({ x: X + u, y: Y - v, item: items[k % items.length] }, OPT).ok) { n++; k++; }
        if (u === u1 && v === v1) break;
        u += du; v += dv;
      }
      return n;
    };
    this.scenery = function (id, u, v, extra) {
      if (!G.scenery) return false;
      var a = G.util.assign({ id: id, x: X + u, y: Y - v }, extra);
      return !!must(G.scenery.place(a, OPT), id + ' ' + u + ',' + v);
    };
    /** Make a ride or stall `months` old: worn, less reliable, worth less. */
    this.age = function (ride, months) {
      var t = Math.round(months * R.MONTH);
      ride.built -= t;
      if (ride.inspected !== undefined) ride.inspected -= Math.min(t, 2 * R.MONTH);
    };
    this.litter = function (u, v, n, kind) {
      var el = P.at(X + u, Y - v);
      for (var i = 0; el && i < (n || 1); i++) P.addLitter(X + u, Y - v, el.z, kind);
    };
    /** Hire staff when the staff module is in the build. */
    this.staff = function (type, u, v) {
      if (!G.staff || !G.staff.hire) return null;
      var r = G.staff.hire({ type: type, x: X + u, y: Y - v }, OPT);
      return r && r.ok ? r : null;
    };
  }

  // -------------------------------------------------------------- catalogue
  // The targets are set against the scripted player of test/balance-scenarios.player.mjs, which plays
  // every scenario to its deadline at the skill its tier asks for (a beginner builds one thing a
  // month and never borrows; an expert builds three, borrows to the limit and advertises): it wins
  // them all, with room to spare in tier 1 and little in tier 3, and loses them all when the park
  // is left to itself. docs/api-scenarios.md has the table; `PLAY_ALL=1 node test/run.mjs
  // balance-scenarios` replays it. Yardstick: a park takes about $7 a month from each guest in it;
  // a beginner's park reaches 15 rides and 350 guests in 20 months at a rating around 670.
  function month(year, m) { return { year: year, month: m }; }   // m: 0 = January
  var OCT = 9;

  // Track features invented on the first day (60-research.js; contract 3.0 of docs/fusion/PLAN.md),
  // by tier: a beginner's park builds everything but inversions, an intermediate one has loops and
  // researches half loops and corkscrews, an expert one researches the corkscrew alone. What is left
  // out is researched like any ride (class c, a short item). The ride types that run inversions (the
  // looping coaster ...) bring their own all the same. (Leaving out more than the inversions put
  // seven items ahead of the wave 2A stalls in tier 1 and research reached none of them in time.)
  // As long as only those types can carry inversions, loops, half loops and corkscrews gate nothing,
  // and research takes them out of the list without spending time on them (G.track.gates); the sets
  // stay so the research order of every scenario stays the one its bands were set on.
  var FEAT_ALL = ['banked', 'steep', 'slopedTurn', 'photo', 'rapids', 'helix', 'steepTurn', 'booster', 'loop', 'halfLoop', 'cork'];
  var FEAT = { 1: FEAT_ALL.slice(0, 8), 2: FEAT_ALL.slice(0, 9), 3: FEAT_ALL.slice(0, 10) };

  function define(def) {
    if (byId[def.id]) defs[defs.indexOf(byId[def.id])] = def; else defs.push(def);
    byId[def.id] = def;
    def.nameKey = def.nameKey || 'scn.' + def.id + '.name';
    def.briefKey = def.briefKey || 'scn.' + def.id + '.brief';
    // (a classic scenario starts with the features of its tier unless it names its own; a management
    // park and a scenario with features: null keep every feature)
    if (def.features === undefined && !def.park && FEAT[def.tier]) def.features = FEAT[def.tier].slice();
    return def;
  }

  // Tier 1 -------------------------------------------------------------
  define({
    id: 'meadow', tier: 1, needs: 0, seed: 4107, size: 56,
    land: { style: 'plains', relief: 0.7, flora: 0.9 },
    cash: 1000000, maxLoan: 1000000, rate: 5, landPrice: 6000, pricing: 'both',
    // (a beginner's park: the gate ticket is set near what guests pay gladly, research runs at Low,
    // which a park of three rides can carry, and the small Hopscotch Coaster is there from the start)
    entryFee: 300,
    research: { unlocked: ['ride:hopCoaster'], funding: 1 },
    // (set against a careful beginner, not the scripted player: six small rides, seven stalls, a
    // handyman and a mechanic, no scenery, no loan reach 180 guests at a rating of 535 by the deadline
    // (test/beginner.test.mjs); the scripted player's park of fifteen rides reaches 400 at 690)
    objective: { type: 'guests', guests: 150, rating: 500, by: month(2, OCT) },
  });
  define({
    id: 'heron', tier: 1, needs: 0, seed: 2218, size: 64,
    land: { style: 'lakeland', relief: 0.8, water: 0.9, flora: 1, plaza: { x: 0.5, y: 0.68, r: 0.24 } },
    cash: 750000, maxLoan: 1500000, rate: 6, landPrice: 8000, pricing: 'both', entryFee: 350,
    research: { unlocked: ['ride:ferris', 'ride:raftRide'] },          // (a lake park: the raft ride is there from the start)
    objective: { type: 'guests', guests: 420, rating: 650, by: month(3, OCT) },
    build: function (b) {
      b.flat(-7, 1, 8, 13);
      b.street(0, 1, 0, 12);
      b.ride('carousel', 1, 4);
      b.ride('slide', -1, 5);
      b.ride('cups', 1, 9);
      b.shop('burgerBar', -1, 3); b.shop('sodaStand', -1, 9); b.shop('restroom', 1, 2);
      b.furnish(0, 2, 0, 12, 2);
      b.scenery('bed.tulip', -2, 2); b.scenery('tree.oak', 2, 8); b.scenery('fountain.jet', -2, 11);
      b.staff('handyman', 0, 4); b.staff('mechanic', 0, 6);
    },
  });
  define({
    id: 'pinewhistle', tier: 1, needs: 1, seed: 733, size: 64,
    land: { style: 'forest', relief: 0.9, flora: 1.1 },
    cash: 1200000, maxLoan: 800000, rate: 6, landPrice: 7000, pricing: 'both', entryFee: 200,
    research: { unlocked: ['ride:timberCoaster', 'ride:maze'] },
    // (the set of tier 2: with the loop left to research as well, research reached two of the wave 2A
    // types before the deadline instead of four, test/research-reach.test.mjs; wooden coasters do not loop)
    features: FEAT[2].slice(),
    objective: { type: 'parkValue', value: 1300000, by: month(3, OCT) },
  });
  define({
    id: 'saltwind', tier: 1, needs: 1, seed: 5150, size: 64,
    land: { style: 'coast', relief: 0.8, flora: 0.8 },
    cash: 900000, maxLoan: 1200000, rate: 6, landPrice: 9000, pricing: 'rides',
    weather: { climate: 'warm' },
    research: { unlocked: ['ride:bumper', 'ride:lemonadeStand', 'ride:timberCoaster'] },
    guests: { cashMin: 5000, cashMax: 12000 },
    objective: { type: 'rideIncome', income: 140000, by: month(3, OCT), lose: { rating: { below: 300, months: 3 } } },
  });

  // Tier 2 -------------------------------------------------------------
  define({
    id: 'coppermesa', tier: 2, needs: 2, seed: 9041, size: 72,
    land: { style: 'mesa', relief: 1, water: 0.6, flora: 0.7 },
    cash: 1000000, maxLoan: 1200000, rate: 7, landPrice: 10000, pricing: 'both', entryFee: 200,
    weather: { climate: 'dry' },
    // (the wave 2B types sit in research tier 6, out of reach in every classic scenario: each comes with
    // the start set of one park it suits, docs/fusion-ports.md bal-2b-grants)
    research: { unlocked: ['ride:timberCoaster', 'ride:steelCoaster', 'ride:standUpCoaster'], priorities: { scenery: false } },
    guests: { intensityMin: 3, intensityMax: 9.5 },
    objective: { type: 'coasters', count: 3, excitement: 5.5, distinct: true, by: month(3, OCT) },
  });
  define({
    id: 'ribbon', tier: 2, needs: 2, seed: 318, size: 72,
    land: { style: 'river', relief: 0.9, flora: 1, plaza: { x: 0.5, y: 0.7, r: 0.26 } },
    cash: 1000000, loan: 500000, maxLoan: 1800000, rate: 7, landPrice: 11000, pricing: 'gate', entryFee: 900,
    // (construction rights for sale beside the park: a coaster may cross the river land above it)
    rights: { price: 4500 },
    weather: { climate: 'temperate' },
    research: { unlocked: ['ride:ferris', 'ride:swing', 'ride:fryShack'] },
    rules: { keepTrees: true },
    objective: { type: 'streak', rating: 620, guests: 600, months: 6, by: month(4, OCT), lose: { rating: { below: 350, months: 3 } } },
    build: function (b) {
      b.flat(-9, 1, 10, 17);
      b.street(0, 1, 0, 16);
      b.street(-8, 16, 9, 16, 'paving');
      b.ride('carousel', 1, 4); b.ride('ferris', -1, 4);
      b.ride('ship', 1, 9); b.ride('swing', -1, 9, { queue: 'queueRed' });
      b.ride('cups', 1, 12);
      b.shop('burgerBar', -1, 2); b.shop('sodaStand', 1, 2); b.shop('restroom', -1, 13);
      b.shop('fryShack', 1, 15); b.shop('infoKiosk', -1, 15);
      b.furnish(0, 2, 0, 15, 2);
      b.furnish(-8, 16, 9, 16, 3);
      b.scenery('fountain.jet', -3, 15); b.scenery('tree.maple', 9, 13); b.scenery('bed.tulip', -3, 14); b.scenery('statue.bronze', -5, 15);
      b.staff('handyman', 0, 5); b.staff('handyman', 0, 12); b.staff('mechanic', 0, 8);
    },
  });
  define({
    id: 'rustgate', tier: 2, needs: 3, seed: 1964, size: 72,
    land: { style: 'hills', relief: 0.7, flora: 1, plaza: { x: 0.5, y: 0.68, r: 0.3 } },
    cash: 300000, loan: 800000, maxLoan: 1200000, rate: 8, landPrice: 8000, pricing: 'both', entryFee: 300,
    research: { unlocked: ['ride:timberCoaster', 'ride:ferris', 'ride:bumper'], funding: 0 },
    guests: { happiness: 55 },
    objective: { type: 'repay', value: 350000, by: month(4, OCT), lose: { rating: { below: 300, months: 4 } } },
    build: function (b) {
      b.flat(-12, 1, 12, 30);
      b.street(0, 1, 0, 20, 'gravel');
      b.street(-9, 20, 9, 20, 'gravel');
      b.design('oldTimber', 10, { age: 96 });
      b.ride('carousel', 1, 3, { age: 110 }); b.ride('bumper', 1, 7, { age: 84 });
      b.ride('ferris', 1, 12, { age: 90 }); b.ride('ship', 1, 16, { age: 72, open: false });
      b.shop('burgerBar', -1, 2, { age: 100 }); b.shop('sodaStand', -1, 4, { age: 100 }); b.shop('restroom', -1, 6, { age: 100 });
      b.shop('iceCreamStall', 1, 19, { age: 60 });
      b.furnish(0, 3, 0, 19, 4, ['bench', 'bin']);
      for (var v = 2; v <= 20; v += 2) b.litter(0, v, 1 + (v % 3));
      for (var u = -8; u <= 8; u += 3) b.litter(u, 20, 2);
      b.litter(0, 7, 1, 'vomit'); b.litter(0, 13, 1, 'vomit');
      b.staff('mechanic', 0, 9);
    },
  });
  define({
    id: 'foghorn', tier: 2, needs: 3, seed: 6420, size: 72,
    land: { style: 'island', relief: 0.9, flora: 0.9, owned: [0.26, 0.26, 0.74, 0.74], forSale: 5 },
    cash: 1500000, maxLoan: 1500000, rate: 7, landPrice: 30000, pricing: 'gate', entryFee: 200,
    weather: { climate: 'wet' },
    research: { unlocked: ['ride:haunted', 'ride:logFlume', 'ride:coffeeStall'] },
    rules: { maxHeight: 25 },          // 20 m
    // (every feature: under the 20 m rule an inversion is of little use, and the margin of this
    // scenario is thin; with half loops and corkscrews left to research the rating fell from 13 points
    // over the bar to 6, below the band)
    features: null,
    // (620 at 670 until stage 5: ten draws of the sim reached 609 to 883 guests at 668 to 776, and three
    // of them fell short; docs/fusion-ports.md s5-bal-classic)
    objective: { type: 'guests', guests: 570, rating: 650, by: month(4, OCT), lose: { rating: { below: 350, months: 3 } } },
  });

  // Tier 3 -------------------------------------------------------------
  define({
    id: 'cauldron', tier: 3, needs: 5, seed: 8080, size: 80,
    land: { style: 'bowl', relief: 1.2, flora: 0.9, owned: [0.22, 0.22, 0.78, 0.78] },
    // (four coasters cost about $33,000 with the park round them: $18,000 and two thirds of the credit
    // do it, and so does all the credit of a bank that lends $20,000. $16,000 until stage 5: with
    // physics2 the park round three loopers no longer paid for a fourth on the smaller credit in half
    // of ten draws, docs/fusion-ports.md s5-bal-classic)
    cash: 1800000, maxLoan: 3000000, rate: 8, landPrice: 18000, pricing: 'both', entryFee: 200,
    research: { unlocked: ['ride:timberCoaster', 'ride:invertedCoaster'], priorities: { shop: false, scenery: false } },
    guests: { intensityMin: 3.5, intensityMax: 10 },
    objective: { type: 'coasters', count: 4, excitement: 7, by: month(3, OCT), lose: { rating: { below: 350, months: 3 } } },
  });
  define({
    id: 'frostfall', tier: 3, needs: 6, seed: 2702, size: 80,
    land: { style: 'hills', relief: 1.7, water: 0.7, flora: 1 },
    cash: 1400000, maxLoan: 2000000, rate: 8, landPrice: 12000, pricing: 'both', entryFee: 200,
    rights: { price: 5000 },                                          // (tunnel through the hills beside the park)
    weather: { climate: 'cold' },
    research: { unlocked: ['ride:haunted', 'ride:coffeeStall', 'ride:noodleBar'] },
    guests: { happiness: 56, cashMin: 2500, cashMax: 7500 },
    rules: { noMarketing: true },
    objective: { type: 'streak', rating: 600, guests: 450, months: 4, by: month(4, OCT), lose: { rating: { below: 400, months: 3 } } },
  });
  define({
    id: 'lanterns', tier: 3, needs: 7, seed: 1001, size: 96,
    land: { style: 'plains', relief: 1.1, water: 1.2, flora: 1, owned: [0.3, 0.3, 0.7, 0.7], forSale: 12 },
    cash: 800000, loan: 1500000, maxLoan: 3500000, rate: 9, landPrice: 15000, pricing: 'gate', entryFee: 200,
    weather: { climate: 'warm' },
    // (every track feature from the start: the largest park of the catalogue is about landmarks, and
    // one feature left to research moved the order of the rest so far that the play fell to $52,000)
    features: null,
    research: { unlocked: ['ride:swingCoaster'] },
    // (a park of seventy rides is worth about $41,000; the rest is landmarks, which a rich park can buy)
    // ($60,000 until v1.0, when scenery counted at its full price at once: with it at its sale price the
    // same play reaches $52,000 to $64,000 on nine of ten draws; docs/fusion-ports.md s5-scenery-value)
    objective: { type: 'parkValue', value: 5000000, by: month(5, OCT), lose: { rating: { below: 400, months: 3 } } },
  });

  // Tier 4 -------------------------------------------------------------
  // Seven premises from Lift Hill Tycoon's classic scenarios (docs/fusion-ports.md sc-a-classic), on
  // this game's map styles; renamed and re-premised where they met one of the tiers above. The
  // objectives and every number were set from plays of the scripted player at the skill of tier 2
  // (SKILL[4] in test/balance-scenarios.player.mjs), never copied. Features: tier 3's set.
  define({
    id: 'maple', tier: 4, needs: 3, seed: 1234, size: 64,
    land: { style: 'forest', relief: 0.6, water: 0.4, flora: 1.2 },
    cash: 1000000, loan: 500000, maxLoan: 2000000, rate: 8, landPrice: 9000, pricing: 'both', entryFee: 250,
    weather: { climate: 'temperate' },
    research: { unlocked: ['ride:haunted', 'ride:ship', 'ride:timberCoaster', 'ride:ghostTrain', 'ride:balloonStall'] },
    features: FEAT[3].slice(),
    // (700 guests until stage 5: 643 to 916 over twenty draws of the sim, docs/fusion-ports.md s5-bal-classic)
    objective: { type: 'guests', guests: 600, rating: 650, by: month(3, OCT) },
  });
  define({
    id: 'kingfisher', tier: 4, needs: 4, seed: 2718, size: 72,
    land: { style: 'river', relief: 0.5, water: 1.3, flora: 0.9, plaza: { x: 0.5, y: 0.7, r: 0.25 } },
    cash: 900000, loan: 600000, maxLoan: 2200000, rate: 8, landPrice: 9000, pricing: 'both', entryFee: 300,
    weather: { climate: 'temperate' },
    research: { unlocked: ['ride:ferris', 'ride:bumper', 'ride:logFlume', 'ride:hopCoaster', 'ride:fryShack'] },
    features: FEAT[3].slice(),
    // (760 guests until stage 5: 694 to 923 over twenty draws, docs/fusion-ports.md s5-bal-classic)
    objective: { type: 'guests', guests: 660, rating: 630, by: month(3, OCT) },
    build: function (b) {
      b.flat(-7, 1, 8, 14);
      b.street(0, 1, 0, 13);
      b.ride('carousel', 1, 4);
      b.ride('bumper', -1, 4);
      b.ride('cups', 1, 9);
      b.ride('ferris', -1, 9);
      b.shop('burgerBar', -1, 2); b.shop('sodaStand', 1, 2); b.shop('restroom', 1, 13); b.shop('fryShack', -1, 13);
      b.furnish(0, 2, 0, 13, 2);
      b.scenery('tree.birch', 2, 8); b.scenery('bed.tulip', -2, 8); b.scenery('fountain.jet', -2, 12);
      b.staff('handyman', 0, 5); b.staff('mechanic', 0, 7);
    },
  });
  define({
    id: 'rollingridge', tier: 4, needs: 5, seed: 3141, size: 80,
    land: { style: 'hills', relief: 1.5, water: 0.4, flora: 1 },
    cash: 1000000, loan: 800000, maxLoan: 2500000, rate: 9, landPrice: 8000, pricing: 'both', entryFee: 250,
    weather: { climate: 'cold' },
    research: { unlocked: ['ride:ferris', 'ride:lookout', 'ride:twist', 'ride:mineTrain', 'ride:chairlift', 'ride:popcornCart', 'ride:hotDogCart'] },
    features: FEAT[3].slice(),
    // ($18,000 until stage 5: $15,791 to $24,066 over twenty draws, docs/fusion-ports.md s5-bal-classic)
    objective: { type: 'parkValue', value: 1450000, by: month(4, OCT) },
  });
  define({
    id: 'sundial', tier: 4, needs: 6, seed: 4242, size: 80,
    land: { style: 'desert', relief: 0.8, water: 0.3, flora: 0.5 },
    // (four coasters and a park round them cost about $38,000: below $22,000 in hand the scripted
    // player stalled at three with the credit it allows itself used up)
    cash: 2400000, loan: 800000, maxLoan: 2800000, rate: 9, landPrice: 7000, pricing: 'both', entryFee: 200,
    weather: { climate: 'dry' },
    // no track turns over in the dunes: the looping types and the inversions are never invented here
    research: {
      unlocked: ['ride:timberCoaster', 'ride:crookedHouse', 'ride:goKarts', 'ride:lemonadeStand'],
      locked: ['ride:loopCoaster', 'ride:launchShuttle', 'ride:standUpCoaster', 'ride:invertedCoaster', 'feature:loop', 'feature:halfLoop', 'feature:cork'],
      priorities: { scenery: false },
    },
    features: FEAT[1].slice(),
    guests: { intensityMin: 3, intensityMax: 9.5 },
    objective: { type: 'coasters', count: 4, excitement: 5.5, by: month(3, OCT) },
  });
  define({
    id: 'coralcay', tier: 4, needs: 6, seed: 5151, size: 80,
    land: { style: 'island', relief: 0.6, flora: 1.1, owned: [0.24, 0.24, 0.76, 0.76], forSale: 6 },
    cash: 1500000, loan: 500000, maxLoan: 2500000, rate: 8, landPrice: 15000, pricing: 'rides',
    weather: { climate: 'warm' },
    research: { unlocked: ['ride:ferris', 'ride:bumper', 'ride:spaceRings', 'ride:logFlume', 'ride:monorail', 'ride:hopCoaster', 'ride:pizzaOven', 'ride:candyFlossStall'] },
    features: FEAT[3].slice(),
    guests: { cashMin: 5000, cashMax: 14000 },
    objective: { type: 'rideIncome', income: 210000, by: month(3, OCT), lose: { rating: { below: 300, months: 3 } } },
  });
  define({
    id: 'ironwood', tier: 4, needs: 7, seed: 6060, size: 88,
    land: { style: 'canyon', relief: 1, flora: 0.6, plaza: { x: 0.5, y: 0.68, r: 0.3 } },
    cash: 300000, loan: 1400000, maxLoan: 1800000, rate: 9, landPrice: 8000, pricing: 'both', entryFee: 300,
    rights: { price: 3500 },                                          // (bridge the canyon beside the park)
    weather: { climate: 'dry' },
    research: { unlocked: ['ride:haunted', 'ride:maze', 'ride:inverterShip', 'ride:goKarts', 'ride:mineTrain', 'ride:fryShack'], funding: 0 },
    features: FEAT[3].slice(),
    guests: { happiness: 55 },
    // (the park must stay worth visiting while the debt is paid: below the floor for two months it is closed)
    objective: { type: 'repay', value: 500000, by: month(4, OCT), lose: { rating: { below: 450, months: 2 } } },
    build: function (b) {
      b.flat(-12, 1, 12, 26);
      b.street(0, 1, 0, 24, 'gravel');
      b.street(-9, 18, 9, 18, 'gravel');
      b.design('copperGulch', 10, { age: 90 });
      b.ride('carousel', 1, 3, { age: 100 }); b.ride('haunted', 1, 7, { age: 80 });
      b.ride('maze', 1, 12, { age: 70 }); b.ride('swing', 1, 20, { age: 90 });
      b.shop('burgerBar', -1, 2, { age: 90 }); b.shop('sodaStand', -1, 4, { age: 90 }); b.shop('restroom', -1, 6, { age: 90 });
      b.furnish(0, 3, 0, 17, 4, ['bench', 'bin']);
      for (var v = 2; v <= 18; v += 2) b.litter(0, v, 1 + (v % 3));
      for (var u = -8; u <= 8; u += 4) b.litter(u, 18, 2);
      b.staff('handyman', 0, 9); b.staff('mechanic', 0, 11);
    },
  });
  define({
    id: 'emerald', tier: 4, needs: 8, seed: 7777, size: 96,
    land: { style: 'valley', relief: 0.8, water: 0.6, flora: 1.1, owned: [0.33, 0.3, 0.67, 0.72], forSale: 8 },
    // ($15,000 until stage 5: half of ten draws stalled at eight rides with the credit used up and lost
    // with 230 to 540 guests; docs/fusion-ports.md s5-bal-classic)
    cash: 2500000, loan: 1500000, maxLoan: 3000000, rate: 10, landPrice: 20000, pricing: 'both', entryFee: 300,
    weather: { climate: 'temperate' },
    research: { unlocked: ['ride:ferris', 'ride:twist', 'ride:ghostTrain', 'ride:loopCoaster', 'ride:hotDogCart', 'ride:popcornCart'] },
    features: FEAT[3].slice(),
    rules: { noMarketing: true },
    // (560 at 660 until stage 5: with $25,000 to start, ten draws and the price variants reach 522 to 794
    // guests at 662 to 726; docs/fusion-ports.md s5-bal-classic)
    objective: { type: 'guests', guests: 480, rating: 640, by: month(4, OCT), lose: { rating: { below: 550, months: 2 } } },
  });

  // ---------------------------------------------------------------- profile
  // { v: 1, done: { id: { wins, best, months, year, month, day } }, tries: { id: n }, all: bool }
  var prof = null;
  function loadProfile() {
    if (prof) return prof;
    prof = { v: 1, done: {}, tries: {}, all: false };
    try {
      var p = JSON.parse(G.platform.storage.get(PROFILE_KEY) || 'null');
      if (p && typeof p === 'object' && p.done && typeof p.done === 'object') {
        prof.done = p.done; prof.tries = p.tries || {}; prof.all = !!p.all;
        if (p.seeds && typeof p.seeds === 'object') prof.seeds = p.seeds;
      }
    } catch (e) { /* a damaged profile starts over */ }
    return prof;
  }
  function saveProfile() { return G.platform.storage.set(PROFILE_KEY, JSON.stringify(loadProfile())); }

  var Pf = {
    /** The raw record (do not mutate). */
    data: function () { return loadProfile(); },
    /** Forget the cached copy (tests; another tab wrote the profile). */
    reload: function () { prof = null; return loadProfile(); },
    isCompleted: function (id) { return !!loadProfile().done[id]; },
    best: function (id) { var d = loadProfile().done[id]; return d ? d.best : 0; },
    record: function (id) { return loadProfile().done[id] || null; },
    /** Number of different scenarios of the four tiers won (the management scenarios are no part of the chain). */
    wins: function () {
      var n = 0, d = loadProfile().done;
      for (var i = 0; i < defs.length; i++) if (!defs[i].park && d[defs[i].id]) n++;
      return n;
    },
    isUnlocked: function (id) {
      var def = byId[id];
      return !!def && (!!def.park || loadProfile().all || Pf.wins() >= (def.needs | 0) || Pf.isCompleted(id));
    },
    /** The layout a management scenario was last started with (0: never). */
    lastSeed: function (id) { var s = loadProfile().seeds; return (s && s[id]) | 0; },
    /** Scenarios that `extra` more wins would unlock: [id]. */
    lockedNow: function () {
      return defs.filter(function (d) { return !Pf.isUnlocked(d.id); }).map(function (d) { return d.id; });
    },
    /** Note a win. @returns {{first, best, unlocked: [id]}} */
    complete: function (id, score, at) {
      var p = loadProfile(), before = Pf.lockedNow(), old = p.done[id];
      var rec = old || { wins: 0, best: 0 };
      rec.wins++;
      var better = !old || score > rec.best;
      if (better) {
        rec.best = score | 0;
        if (at) { rec.year = at.year; rec.month = at.month; rec.day = at.day; }
      }
      p.done[id] = rec;
      saveProfile();
      return { first: !old, best: better, unlocked: before.filter(function (x) { return Pf.isUnlocked(x); }) };
    },
    noteStart: function (id, seed) {
      var p = loadProfile();
      p.tries[id] = (p.tries[id] | 0) + 1;
      if (seed) { if (!p.seeds) p.seeds = {}; p.seeds[id] = seed | 0; }
      saveProfile();
    },
    /** Cheat / testing: open every scenario. */
    unlockAll: function (on) { loadProfile().all = on !== false; saveProfile(); },
    reset: function () { prof = { v: 1, done: {}, tries: {}, all: false }; saveProfile(); },
  };

  // ------------------------------------------------------------------ start
  function landParams(def) {
    var l = def.land || {}, p = { style: l.style || 'plains' }, keys = ['relief', 'water', 'owned', 'forSale', 'flora', 'plaza'];
    for (var i = 0; i < keys.length; i++) if (l[keys[i]] !== undefined) p[keys[i]] = l[keys[i]];
    return p;
  }
  /** The G.newGame scenario object of a catalogue entry. */
  function scenarioOf(def) {
    var plan = G.mapgen.plan(landParams(def));
    var sc = {
      id: def.id, seed: def.seed, mapSize: def.size || C.DEFAULT_MAP, sandbox: false, noMoney: false,
      parkNameKey: def.nameKey, entrance: 'none',
      cash: def.cash, loan: def.loan || 0, maxLoan: def.maxLoan, interestRate: def.rate,
      landPrice: def.landPrice, pricing: def.pricing || 'both',
      objective: def.objective, generator: plan.generator, rules: def.rules || null,
      setup: function () {
        var e = plan.entrance(), b = null;
        S.buildLog = [];
        if (!e) { S.buildLog.push('no gate spot'); return; }
        var r = G.paths.installEntrance(e);
        if (!r.ok) S.buildLog.push('entrance: ' + r.err);
        if (def.build) {
          b = new Builder(e);
          try { def.build(b); } catch (err) { b.log.push('build threw: ' + (err && err.message)); }
          S.buildLog = S.buildLog.concat(b.log);
        }
        plan.setup();
        // construction rights for sale beside the park (def.rights): after the planting, from a generator of
        // their own, so nothing else on the map moves
        if (def.rights && G.terrain && G.terrain.offerRights) G.terrain.offerRights({ seed: def.seed, min: def.rights.min, max: def.rights.max });
        // The park module rated an empty site before any of this stood: a pre-built park opens at its own rating.
        if (def.build && G.park.targetRating) G.state.park.rating = G.park.targetRating();
        if (S.buildLog.length) G.reportError(new Error(S.buildLog.join('; ')), 'scenario ' + def.id);
      },
    };
    if (def.guestCap) sc.guestCap = def.guestCap;
    if (def.rights && def.rights.price !== undefined) sc.rightsPrice = def.rights.price;
    if (def.entryFee !== undefined) sc.entryFee = def.entryFee;
    if (def.guests) sc.guests = def.guests;
    if (def.research) sc.research = def.research;
    // track features invented at the start and a research focus (60-research.js reads either place)
    if (def.features) sc.features = def.features;
    if (def.researchFocus) sc.researchFocus = def.researchFocus;
    if (def.weather) sc.weather = def.weather;
    if (def.bankruptWeeks) sc.bankruptWeeks = def.bankruptWeeks;
    return sc;
  }
  function preview(def) {
    if (!def) return null;
    var tmp = {}, p = landParams(def);
    p.seed = def.seed; p.size = def.size || C.DEFAULT_MAP;
    var info = G.mapgen.generate(tmp, p), m = tmp.map, gate = null;
    if (info.plaza) {
      var y = info.plaza.y;
      while (y + 1 < m.h && m.own[y * m.w + info.plaza.x] === C.OWN_OWNED) y++;
      gate = { x: info.plaza.x, y: y };
    }
    m.gate = gate; m.owned = info.owned;
    return m;
  }
  // generate() binds G.map to the scratch map: bind the live one again.
  function rebind() {
    var mod = G.getModule('map');
    if (G.state && G.state.map && mod) mod.load(G.state);
  }
  function begin(fn) {
    var out = null;
    // Replaces the game: never from inside a tick.
    G.sim.defer(function () { out = fn(); });
    return out;
  }

  /**
   * A management scenario: a new game in a park generated for opts.seed (68-parkgen.js; the
   * entry's own seed when none is given). The seed is kept in state.scenarios, so a save, the
   * restart and "the same layout again" find it. The generator tries further layouts by itself
   * when one does not meet the spec; if none does, the game stands as the last try left it and
   * the result says so ('scn.err.layout').
   */
  function startGenerated(def, opts) {
    var seed = S.seedOf(opts.seed === undefined ? def.seed : opts.seed - 1), res = null;
    begin(function () {
      res = G.parkgen.start(def, seed);
      G.state.scenarios = { id: def.id, sandbox: null, seed: seed };
      if (def.rules) G.state.scenarios.rules = G.util.clone(def.rules);
      if (!opts.quiet) Pf.noteStart(def.id, seed);
    });
    if (res && !res.ok) return G.fail('scn.err.layout', { n: seed }, { id: def.id, seed: seed, gen: res });
    return G.ok(0, { id: def.id, seed: seed, gen: res });
  }

  var S = G.scenarios = {
    TIERS: [1, 2, 3, 4],
    Builder: Builder,
    profile: Pf,
    /** Failed steps of the last pre-built park (empty = all placed). */
    buildLog: [],
    define: define,
    /**
     * The scenarios of the four tiers (of one tier), or with 'manage' the management scenarios:
     * a group of their own, open from the start, each played in a generated park (def.park).
     */
    list: function (tier) {
      if (tier === 'manage') return defs.filter(function (d) { return !!d.park; });
      return defs.filter(function (d) { return !d.park && (!tier || d.tier === tier); });
    },
    get: function (id) { return byId[id] || null; },
    /**
     * Rules of the running scenario that the actions honour (def.rules, kept in state.scenarios.rules):
     *   keepTrees: true      trees that grew on the land may not be removed (scenery.remove, and so the
     *                        bulldozer and building that clears scenery); what the player plants he may remove
     *   maxHeight: zu        nothing is built higher above the ground: flat rides by their type's height,
     *                        track by the top of each piece (rides.build, track.start / add / placeDesign)
     *   noMarketing: true    no campaign may be started (mkt.start)
     *   coasterTypes: [ids]  of the roller coasters only these types may be built (track.start / add / placeDesign)
     *   noLand: true         no land may be bought (terrain.buy)
     * rule(name) -> its value or undefined; rules() -> the object ({} when there are none). An action
     * called with {free: true} (the scenario's own setup) is not bound by them. The error keys are
     * 'scn.err.<rule>', the briefing lines 'scn.rule.<rule>' (ruleLines).
     */
    rule: function (name) { var r = G.state && G.state.scenarios && G.state.scenarios.rules; return r ? r[name] : undefined; },
    rules: function () { return (G.state && G.state.scenarios && G.state.scenarios.rules) || {}; },
    /** The rules of a catalogue entry (or of the running game) as lines for the briefing: [{key, params}]. */
    ruleLines: function (rules) {
      var out = [];
      rules = rules || S.rules();
      if (rules.keepTrees) out.push({ key: 'scn.rule.keepTrees', params: null });
      if (rules.maxHeight) out.push({ key: 'scn.rule.maxHeight', params: { n: Math.round(rules.maxHeight * C.ZU_M) } });
      if (rules.noMarketing) out.push({ key: 'scn.rule.noMarketing', params: null });
      if (rules.coasterTypes) out.push({ key: 'scn.rule.coasterTypes', params: { list: rules.coasterTypes.map(function (id) { return G.t('ride.type.' + id); }).join(G.t('scn.ui.comma')) } });
      if (rules.noLand) out.push({ key: 'scn.rule.noLand', params: null });
      return out;
    },
    /** Catalogue entry of the running game, null in a sandbox. */
    current: function () { return G.state ? byId[G.state.scenarioId] || null : null; },
    scenarioOf: scenarioOf,
    landParams: landParams,
    /**
     * Start a catalogue scenario (a new game). opts.force skips the unlock
     * check. Inside a tick the game is replaced at the end of the tick.
     */
    start: function (id, opts) {
      var def = byId[id];
      if (!def) return G.fail('scn.err.unknown');
      if (!(opts && opts.force) && !Pf.isUnlocked(id)) return G.fail('scn.err.locked');
      if (def.park) return startGenerated(def, opts || {});
      begin(function () {
        G.newGame({ scenario: scenarioOf(def) });
        G.state.scenarios = { id: id, sandbox: null };
        if (def.rules) G.state.scenarios.rules = G.util.clone(def.rules);
        if (!(opts && opts.quiet)) Pf.noteStart(id);
      });
      return G.ok(0, { id: id });
    },
    /**
     * Start a sandbox game. opts: {style: 'classic' | one of G.mapgen.STYLES,
     * size, seed, noMoney, allUnlocked}
     */
    startSandbox: function (opts) {
      var o = { style: 'classic', size: C.DEFAULT_MAP, seed: 1, noMoney: false, allUnlocked: false };
      G.util.assign(o, opts);
      o.size = Math.max(32, Math.min(C.MAX_MAP, o.size | 0));
      o.seed = (o.seed | 0) & 0x7fffffff;
      begin(function () {
        var sc = { id: 'sandbox', seed: o.seed, mapSize: o.size, sandbox: true, noMoney: !!o.noMoney, flora: 1 };   // flora: the classic map gets its trees (36-scenery.js)
        if (o.allUnlocked) sc.research = { allUnlocked: true };
        if (o.style !== 'classic' && G.mapgen.STYLES.indexOf(o.style) >= 0) {
          var plan = G.mapgen.plan({ style: o.style, flora: 1 });
          sc.generator = plan.generator;
          sc.entrance = 'none';
          sc.setup = function () {
            var e = plan.entrance();
            if (e) G.paths.installEntrance(e); else G.paths.autoEntrance();
            plan.setup();
          };
        }
        G.newGame({ scenario: sc });
        G.state.scenarios = { id: 'sandbox', sandbox: o };
      });
      return G.ok(0, { id: 'sandbox' });
    },
    /** Can the running game be started again from its beginning? */
    canRestart: function () {
      var s = G.state && G.state.scenarios;
      return !!s && (s.sandbox ? true : !!byId[s.id]);
    },
    /**
     * Start the running scenario (or sandbox, same landscape) again. A management scenario comes
     * back with the same layout; opts.seed asks for another one.
     */
    restart: function (opts) {
      var s = G.state && G.state.scenarios;
      if (!S.canRestart()) return G.fail('scn.err.unknown');
      return s.sandbox ? S.startSandbox(s.sandbox) : S.start(s.id, { force: true, seed: (opts && opts.seed) || s.seed });
    },
    /** The layout seed of the running management scenario (0: not one). */
    layoutSeed: function () { var s = G.state && G.state.scenarios; return (s && s.seed) | 0; },
    /** A layout seed out of any number: 1..99999, what the briefing shows as "Layout 48213". */
    seedOf: function (n) { n = Math.floor(Math.abs(+n || 0)); return n % 99999 + 1; },
    /**
     * Terrain of a scenario without starting it: a detached map object
     * {w, h, base, slope, water, surf, edge, own, els} plus `gate` and
     * `owned` (thumbnails). The running game's map stays bound.
     */
    previewMap: function (id) {
      var m = preview(byId[id]);
      rebind();
      return m;
    },
    /** previewMap of every scenario: { id: map }. */
    previewAll: function () {
      var out = {};
      for (var i = 0; i < defs.length; i++) if (!defs[i].park) out[defs[i].id] = preview(defs[i]);      // (a generated park has no fixed land)
      rebind();
      return out;
    },
  };

  G.registerModule({
    name: 'scenarios',
    init: function (state, scenario) {
      state.scenarios = { id: (scenario && scenario.id) || 'sandbox', sandbox: null };
      // The rules of the scenario go into the game (a save made before a rule existed keeps playing without it).
      if (scenario && scenario.rules) state.scenarios.rules = G.util.clone(scenario.rules);
    },
    load: function (state) {
      if (!state.scenarios) state.scenarios = { id: state.scenarioId || 'sandbox', sandbox: null };
    },
  });

  // A win goes into the profile; the UI shows what it unlocked.
  G.events.on('objectiveDone', function (info) {
    if (!info || info.status !== 'won' || !byId[info.scenarioId]) return;
    var o = G.state.objectives;
    S.lastWin = Pf.complete(info.scenarioId, info.score, o && o.at);
  });

  G.i18n.add({
    en: {
      'scn.rule.keepTrees': 'The trees that grow here are protected: they may not be removed', 'scn.rule.maxHeight': 'Nothing may be built higher than {n#len} above the ground',
      'scn.rule.noMarketing': 'No advertising: marketing campaigns are not allowed',
      'scn.err.keepTrees': 'This tree is protected in this scenario', 'scn.err.maxHeight': 'Too tall: this scenario allows {n#len} above the ground', 'scn.err.noMarketing': 'This scenario allows no advertising',
      'scn.err.hutsAway': 'The entrance or exit of this design would not face the street', 'scn.err.unknown': 'Unknown scenario', 'scn.err.locked': 'This scenario is still locked', 'scn.err.layout': 'Layout {n} could not be built',
      'scn.tier.1': 'Beginner', 'scn.tier.2': 'Intermediate', 'scn.tier.3': 'Expert', 'scn.ui.comma': ', ',
      'scn.meadow.name': 'Clover Meadow',
      'scn.meadow.brief': 'A gentle green field at the edge of town, a modest budget and nobody in a hurry. Lay a street, open a few rides and learn what guests like.',
      'scn.heron.name': 'Heron Lakes',
      'scn.heron.brief': 'The council opened a tiny fairground between the lakes and ran out of ideas. Three rides and a burger bar are yours: turn them into a park worth the trip. The lakes are made for a raft ride.',
      'scn.pinewhistle.name': 'Pinewhistle Woods',
      'scn.pinewhistle.brief': 'A clearing deep in the pine forest, with room for a wooden coaster between the trunks. The owners judge a park by what it is worth: build something valuable among the trees.',
      'scn.saltwind.name': 'Saltwind Pier',
      'scn.saltwind.brief': 'A warm stretch of coast where families stroll in for nothing and pay by the ride. Make the turnstiles of your rides spin fast enough for a record month.',
      'scn.coppermesa.name': 'Copper Mesa',
      'scn.coppermesa.brief': 'Red table mountains and dry heat: thrill seekers come here for coasters and little else. Give them three good ones, no two of a kind, before the investors lose patience.',
      'scn.ribbon.name': 'Ribbon River',
      'scn.ribbon.brief': 'A pleasant riverside park that was never more than pleasant. The owners want proof that it can stay excellent, month after month, with a real crowd inside. The old trees of the valley are protected: build around them.',
      'scn.rustgate.name': 'Rustgate Gardens',
      'scn.rustgate.brief': 'Once the pride of the valley, now creaking, littered and mortgaged to the gate posts. The old wooden coaster still runs. Pay the bank back and make the gardens worth something again.',
      'scn.foghorn.name': 'Foghorn Island',
      'scn.foghorn.brief': 'A small rainy island joined to the mainland by a causeway. Land is scarce and dear, and wet guests are grumpy guests. Ships must see the lighthouse, so nothing may stand taller than {20#len}. Fill the island anyway.',
      'scn.cauldron.name': 'Cauldron Basin',
      'scn.cauldron.brief': 'A deep bowl ringed by steep slopes, made for tracks that dive off the rim. Four great coasters are wanted, on a budget that buys barely one.',
      'scn.frostfall.name': 'Frostfall Ridge',
      'scn.frostfall.brief': 'High, cold and steep. Guests arrive in thick coats with thin wallets and little patience. The valley council allows no advertising: the park must speak for itself. Build a big, well-loved park where nothing wants to be built.',
      'scn.lanterns.name': 'Thousand Lanterns',
      'scn.lanterns.brief': 'A wide warm plain, a loan already running and the dream of the largest park in the country. Only the gate may charge. Make it enormous, and give it landmarks to be known by.',
      'scn.tier.4': 'Far Country',
      'scn.maple.name': 'Maple Glade',
      'scn.maple.brief': 'A sunny clearing in a quiet maple wood, a short drive from town. The townsfolk have asked for a proper park for years, and the bank has lent you a start. Give them one they will come back to, and bring the whole town in.',
      'scn.kingfisher.name': 'Kingfisher Bay',
      'scn.kingfisher.brief': 'Where the river splits into a dozen channels before the sea, a family ran four rides and a chip shop on the one dry bank. They have sold it to you, debts and all. Spread the park over the islands of the delta and make it the busiest day out on the coast.',
      'scn.rollingridge.name': 'Rolling Ridge',
      'scn.rollingridge.brief': 'Steep green hills, cold winds and a view over three valleys. Every ride here needs earthworks first, and the investors want to see their money turned into a park worth something by the deadline.',
      'scn.sundial.name': 'Sundial Dunes',
      'scn.sundial.brief': 'Sand dunes and sandstone towers under a blazing sky. Thrill seekers drive out for roller coasters, but the desert board has its own rule: no track may turn anyone upside down. Build four great coasters without a single loop.',
      'scn.coralcay.name': 'Coral Cay',
      'scn.coralcay.brief': 'A green island ringed by warm, shallow water. The island trust lets everyone in for nothing: every dollar must come from the rides, and visitors pay most for something new. Make the ride tickets bring in a record month.',
      'scn.ironwood.name': 'Ironwood Gorge',
      'scn.ironwood.brief': 'A worn-out park on the floor of a dry gorge, its old mine train still rattling round, its paths strewn with rubbish and its owners deep in debt. Pay the bank back, but keep the place fit to visit: if the park rating sinks below 450 for two months, the council will close the gates.',
      'scn.emerald.name': 'Emerald Valley',
      'scn.emerald.brief': 'A lush valley with little flat land and very dear neighbours. The valley council allows no advertising, and it will not tolerate a shabby park: let the rating fall below 550 for two months and it is over. Only a first-class park will draw the crowds.',
    },
    zh: {
      'scn.rule.keepTrees': '这里原生的树木受到保护，不得移除', 'scn.rule.maxHeight': '任何建筑不得高出地面 {n#len}',
      'scn.rule.noMarketing': '禁止广告：不得开展营销活动',
      'scn.err.keepTrees': '本剧本中这棵树受到保护', 'scn.err.maxHeight': '太高了：本剧本只允许高出地面 {n#len}', 'scn.err.noMarketing': '本剧本禁止广告',
      'scn.err.hutsAway': '这个设计的入口或出口无法朝向主路', 'scn.err.unknown': '未知的剧本', 'scn.err.locked': '这个剧本尚未解锁', 'scn.err.layout': '布局 {n} 无法建成',
      'scn.tier.1': '入门', 'scn.tier.2': '进阶', 'scn.tier.3': '专家', 'scn.ui.comma': '、',
      'scn.meadow.name': '三叶草甸',
      'scn.meadow.brief': '城郊一片平缓的绿地，预算不多，也没人催你。铺一条主路，开几座设施，摸清游客的喜好。',
      'scn.heron.name': '鹭湖',
      'scn.heron.brief': '镇议会在湖泊之间开了个小小的游乐场，然后就没了主意。三座设施和一家汉堡店归你了：把它们变成值得专程前来的乐园。这片湖水正适合建一条翻浪圆筏。',
      'scn.pinewhistle.name': '松哨林',
      'scn.pinewhistle.brief': '松林深处的一块空地，树干之间正好容得下一座木质过山车。业主只看乐园值多少钱：在林间建起一座有价值的乐园。',
      'scn.saltwind.name': '咸风码头',
      'scn.saltwind.brief': '一段温暖的海岸，一家老小免费进来散步，按次付费游玩。让各个设施的检票口转得够快，创下单月收入纪录。',
      'scn.coppermesa.name': '赤铜台地',
      'scn.coppermesa.brief': '红色的桌状山和干热的天气：寻求刺激的人到这里只为过山车。赶在投资人失去耐心之前，给他们三座像样的，而且类型各不相同。',
      'scn.ribbon.name': '缎带河',
      'scn.ribbon.brief': '一座河畔乐园，一直不错，也仅仅是不错。业主想看到证明：它能在游客众多的情况下，月复一月保持优秀。河谷里的老树受到保护，只能绕着它们建造。',
      'scn.rustgate.name': '锈门花园',
      'scn.rustgate.brief': '曾是山谷的骄傲，如今吱呀作响、垃圾遍地，连门柱都抵押了出去。老木质过山车还在跑。还清银行的债，让花园重新值钱。',
      'scn.foghorn.name': '雾角岛',
      'scn.foghorn.brief': '一座多雨的小岛，靠一条堤道与大陆相连。土地又少又贵，淋湿的游客脾气也不好。过往船只必须看得见灯塔，所以任何建筑都不得高于 {20#len}。照样把小岛填满吧。',
      'scn.cauldron.name': '巨釜盆地',
      'scn.cauldron.brief': '四周陡坡环绕的深盆地，天生适合从边缘俯冲而下的轨道。需要四座出色的过山车，预算却只够勉强建一座。',
      'scn.frostfall.name': '霜降岭',
      'scn.frostfall.brief': '又高又冷又陡。游客裹着厚外套、揣着薄钱包而来，耐心也不多。山谷议会禁止一切广告，乐园只能靠口碑。在这片什么都不想被建起来的地方，建一座人人喜爱的大乐园。',
      'scn.lanterns.name': '千灯原',
      'scn.lanterns.brief': '一片开阔温暖的平原，一笔已经在计息的贷款，还有建成全国最大乐园的梦想。只能收大门门票。把它做大，再立起几座地标，让人记住它。',
      'scn.tier.4': '远方',
      'scn.maple.name': '枫叶林地',
      'scn.maple.brief': '宁静枫林中一片阳光明媚的空地，离镇上不远。镇上的人盼一座像样的乐园已经很多年了，银行也借给了你一笔启动资金。建一座让他们愿意一来再来的乐园，把全镇的人都吸引过来。',
      'scn.kingfisher.name': '翠鸟湾',
      'scn.kingfisher.brief': '河流在入海前分成十几条水道，一户人家在唯一干爽的河岸上经营着四座设施和一家薯条店。他们把乐园连同债务一起卖给了你。把乐园铺展到三角洲的各个小岛上，让它成为海岸边最热闹的去处。',
      'scn.rollingridge.name': '起伏山岭',
      'scn.rollingridge.brief': '陡峭的青山、凛冽的寒风，还能望见三条山谷。这里每座设施都得先动土方，投资人则希望在期限之前，看到他们的钱变成一座值钱的乐园。',
      'scn.sundial.name': '日晷沙丘',
      'scn.sundial.brief': '烈日下是连绵的沙丘和砂岩石柱。寻求刺激的人专程开车来坐过山车，可沙漠管理局有自己的规矩：任何轨道都不得让人倒转。不建一个回环，造出四座出色的过山车。',
      'scn.coralcay.name': '珊瑚礁岛',
      'scn.coralcay.brief': '一座被温暖浅海环绕的绿岛。岛屿信托让所有人免费入园：每一分钱都得靠游乐设施来赚，而游客最舍得为新东西掏钱。让设施门票创下单月纪录。',
      'scn.ironwood.name': '铁木峡',
      'scn.ironwood.brief': '干涸峡谷谷底的一座破旧乐园，老矿车还在咣当咣当地跑，步道上满是垃圾，业主也债台高筑。把银行的钱还上，但要让这里一直值得一来：乐园评价连续两个月低于 450，议会就会关掉大门。',
      'scn.emerald.name': '翡翠谷',
      'scn.emerald.brief': '郁郁葱葱的山谷，平地稀少，邻近的地价贵得惊人。山谷议会禁止一切广告，也容不下一座寒酸的乐园：乐园评价连续两个月低于 550，一切就结束了。只有一流的乐园才能吸引大批游客。',
    },
  });
})();
