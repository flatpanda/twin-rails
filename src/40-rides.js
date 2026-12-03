// 40-rides.js -- ride framework, sim half. Owns G.rides and G.state.rides:
//   * ride TYPES on top of G.content kind 'ride' (def.kind: 'flat' | 'tracked'
//     | 'shop' | 'facility'), ride KINDS (controllers that implement a kind's
//     behaviour: 42-flatrides.js registers 'flat', 44-shops.js 'shop' and
//     'facility', the tracked-rides module registers 'tracked')
//   * ride instances, placement of footprint rides, entrance / exit huts
//   * the guest protocol: queue, boarding, release (see docs/api-rides.md)
//   * ratings, ride value, reliability, breakdowns, the mechanic interface
//   * statistics, running costs, depreciation
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, C = G.C, U = G.util, DX = G.DX, DY = G.DY;

  var LINE_WORTH = 4;              // cents a ticket of a transport ride is worth for each tile between its entrance and its exit
  var HOUR = 1800;                 // ticks in one "ride hour" (= 24 game days): the unit of type.runCost and capacityPerHour
  var MONTH = C.TICKS_PER_DAY * C.DAYS_PER_MONTH;
  var SLOW = 30;                   // period of the per-ride slow update (ticks)
  var BUCKET = MONTH / 6;          // statistics bucket; six of them make the rolling month every window shows
  var PER_TILE = 4;                // guests per queue tile
  var HUT_H = 6;                   // clearance of an entrance / exit hut (zu)
  var MAX_BASE = 8;                // highest foundation under a ride (zu)
  var BASE_COST = 600;             // cents per zu of foundation per tile
  var AUTO_DELAY = 450;            // auto service (no staff module): ticks until a mechanic "arrives"
  var INSPECT_VALUES = [0, 5, 10, 20, 30, 45, 60];   // inspection interval options, in days (0 = never)
  // A new ride is priced a little under what the typical guest finds fair: at the fair price itself about
  // three guests in ten refuse (their price tolerance runs from 75 to 135 %), at this share about one in ten.
  var DEFAULT_PRICE = 0.85;
  // Wear: the months since a ride was built or last refurbished. Upkeep is flat for the first months and
  // then rises by a share of the type's running cost every month, up to a ceiling.
  var UPKEEP_FREE = 6, UPKEEP_RISE = 0.015, UPKEEP_MAX = 0.6;
  var REFURB_TICKS = 8 * C.TICKS_PER_DAY;    // a refurbishment keeps the ride closed this long
  var REFURB_MIN = 3;                        // months of wear before there is anything to refurbish

  // Breakdown kinds: fix (ticks a mechanic needs), hold (riders stay on board until it is fixed), react (what
  // the ride does meanwhile: 'stop' everything stands still; 'brakes' block and station brakes fail (added by
  // 47-trains.js); 'unload' riders get off at the station and nobody boards; 'lift' the chain lifts stop;
  // 'pump' the water stops flowing; 'vehicle' one train stops where it is, smoking). The six kinds after
  // `control` come from Lift Hill Tycoon (docs/fusion-ports.md, A7): repair seconds x 30, as fixed in
  // docs/fusion/PLAN.md contract "Breakdown kinds". Another module may register a missing kind (with these
  // values) before this file loads: an entry that exists already is kept.
  var BREAKDOWNS = breakdownTable();
  function breakdownTable() {
    var o = (G.rides && G.rides.BREAKDOWNS) || {};
    [['safety', 240, false, 'stop'],         // safety cut-out
      ['restraint', 300, true, 'stop'],      // restraints jammed shut: riders stay on board
      ['drive', 420, false, 'stop'],         // drive motor failure
      ['control', 330, false, 'stop'],       // control system fault
      ['restraintOpen', 300, false, 'unload'],   // restraints will not lock: riders get off, nobody boards
      ['doorsShut', 300, true, 'stop'],      // doors jammed shut: riders stay inside
      ['doorsOpen', 300, false, 'unload'],   // doors jammed open: the ride cannot start
      ['vehicle', 480, true, 'vehicle'],     // vehicle malfunction: one train stops where it is
      ['lift', 480, true, 'lift'],           // lift motor failure
      ['pump', 540, true, 'pump'],           // water pump failure
    ].forEach(function (b) {
      var d = o[b[0]] = o[b[0]] || { id: b[0], fix: b[1], hold: b[2] };
      if (!d.react) d.react = b[3];
    });
    return o;
  }
  // Brake failure (47-trains.js) is picked only on a neglected ride: reliability under this, or an
  // inspection this many intervals overdue (an interval of "never" counts as the longest one).
  var BRAKE_REL = 50, BRAKE_OVERDUE = 3;
  // The fair price is this much less while another open ride of the same type competes with it.
  var DUPLICATE = 0.75;

  var openCount = {}, openStamp = -1, openList = null;     // open rides per type, counted once per tick (R.duplicated)
  var kinds = {};                  // kind -> controller
  var byId = {};                   // ride id -> ride (rebuilt on load)
  var access = {};                 // ride id (or halt id) -> cached queue / exit geometry
  // A line with several stations takes a pair of huts at each. The first entrance and the first exit
  // are the ride's own (ride.entrance, ride.exit, ride.queue: every ride has those, and a save made
  // before there were halts has nothing else). A further station's huts and its queue live in
  // ride.halts: [{id, entrance, exit, queue, queueT, qv}]. A
  // "platform" is the ride itself or one of its halts: the queue functions below take either.
  var haltOwner = {};              // halt id -> ride (rebuilt on load)
  function own(q) { return haltOwner[q.id] || q; }
  function eachPlatform(ride, fn) {
    fn(ride);
    var hs = ride.halts;
    if (hs) for (var i = 0; i < hs.length; i++) fn(hs[i]);
  }
  var mapVer = 1;                  // bumped on every map change (invalidates `access`)
  var H = null;                    // guest handler (see setGuestHandler)

  function now() { return G.state.clock.tick; }
  function round2(v) { return Math.round(v * 100) / 100; }

  var R = G.rides = {
    HOUR: HOUR, MONTH: MONTH, PER_TILE: PER_TILE, HUT_H: HUT_H, BREAKDOWNS: BREAKDOWNS, INSPECT_VALUES: INSPECT_VALUES,

    // ------------------------------------------------------------ registries
    /**
     * Register the controller of a ride kind. All members are optional:
     *   attraction  true: has entrance / exit huts, a queue, riders, ratings, reliability
     *   placed      true: built by rides.build on a rectangular footprint
     *   elType      element type of the footprint parts ('ride' by default)
     *   create(ride, type, fields)      fill kind-specific fields of a new instance
     *   destroy(ride)                   remove the kind's own map elements
     *   tick(ride, tick)                every sim tick
     *   slow(ride, tick)                every 30 ticks
     *   capacity(ride, type) -> riders per cycle
     *   cycleTicks(ride, type) -> ticks of one full load / run / unload cycle
     *   baseRatings(ride, type) -> {excitement, intensity, nausea} before scenery, age and weather
     *   canOpen(ride, status) -> error key | null
     *   onStatus(ride, old, status), onBreakdown(ride, bk), onFixed(ride)
     *   checkOption(ride, key, value) -> error key | null   may an operating option change right now?
     *   onOption(ride, key, value, old) after rides.setOption changed an operating option
     *   hutSpots(ride, role) -> [{x, y, dir, z}]   where a hut may stand
     *   breakdownKinds(ride, type) -> ['safety', ...]
     *   options(ride, type) -> {key: {min, max, step} | {values: []}}   operating options
     *   checkBuild(type, args, rect, z, opts) -> failed result | null
     *   onBuilt(ride, type, args, opts)
     */
    registerKind: function (kind, ctl) { ctl.kind = kind; kinds[kind] = ctl; return ctl; },
    kindOf: function (ride) { return kinds[ride.kind] || null; },
    /** Register a ride / shop type (also goes into G.content kind 'ride'). */
    defineType: function (def) {
      def.kind = def.kind || 'flat';
      def.w = def.w || 1; def.h = def.h || 1;
      def.height = def.height || 8;
      def.cost = def.cost || 0;
      def.runCost = def.runCost || 0;
      if (!def.category) def.category = def.kind === 'shop' || def.kind === 'facility' ? 'shop' : 'gentle';
      if (!def.nameKey) def.nameKey = 'ride.type.' + def.id;
      if (!def.descKey) def.descKey = 'ride.desc.' + def.id;
      return G.content.register('ride', def);
    },
    type: function (id) { return G.content.get('ride', id); },
    types: function () { return G.content.list('ride'); },
    /** Type definition of a ride instance (alias: def). */
    typeOf: function (ride) { return G.content.get('ride', ride.type); },
    def: function (ride) { return G.content.get('ride', ride.type); },

    // ------------------------------------------------------------- instances
    get: function (id) { return byId[id] || null; },
    list: function () { return G.state.rides.list; },
    /** Ride (any kind) that owns an element in tile (x, y), or null. */
    at: function (x, y) {
      var l = M.elementsAt(x, y);
      for (var k = 0; k < l.length; k++) {
        if (l[k].id !== undefined && byId[l[k].id]) return byId[l[k].id];   // ids are unique per game
      }
      return null;
    },
    /** Name for display: the player's string, or a translatable reference. */
    nameOf: function (ride) {
      if (ride.name) return ride.name;
      var type = R.typeOf(ride);
      return { key: 'ride.autoName', params: { type: { key: type ? type.nameKey : 'ride.el' }, n: ride.num } };
    },
    /** 'closed' | 'testing' | 'open' | 'broken' */
    statusOf: function (ride) { return ride.broken ? 'broken' : ride.status; },
    isAttraction: function (ride) { var c = kinds[ride.kind]; return !!(c && c.attraction); },
    centre: function (ride) { return { x: ride.x + ride.w / 2, y: ride.y + ride.h / 2, z: ride.z }; },

    /**
     * Low-level: create an instance (no map elements, no charge). Used by
     * rides.build and by kinds with their own construction flow.
     * fields: {x, y, w, h, dir, z, cost, colors}
     */
    create: function (typeId, f) {
      var type = R.type(typeId), ctl = kinds[type.kind] || {}, st = G.state.rides, t = now();
      st.nums[typeId] = (st.nums[typeId] || 0) + 1;
      var ride = {
        id: G.newId(), type: typeId, kind: type.kind, name: null, num: st.nums[typeId],
        x: f.x, y: f.y, w: f.w || 1, h: f.h || 1, dir: f.dir & 3, z: f.z,
        status: 'closed', broken: null,
        colors: (f.colors || type.colors || ['#e8483f', '#f6c93a', '#fbfaf5']).slice(0, 3),
        price: type.price || 0,
        built: t, cost: f.cost !== undefined ? f.cost : type.cost,
        runAcc: 0,
        st: { cust: 0, inc: 0, cost: 0, hc: [0, 0, 0, 0, 0, 0], hi: [0, 0, 0, 0, 0, 0], hk: [0, 0, 0, 0, 0, 0], bi: 0, bn: 0, bt: t },
      };
      if (ctl.attraction) {
        ride.entrance = null; ride.exit = null;
        ride.queue = []; ride.queueT = []; ride.qv = 0; ride.riders = [];
        ride.op = { inspect: 30 };
        ride.ratings = null; ride.tested = false;
        ride.rel = type.reliability || 100; ride.inspected = t; ride.fixed = t;
        ride.st.qt = 0; ride.st.pop = -1; ride.st.sat = -1; ride.st.down = 0; ride.st.up = 0; ride.st.bd = 0; ride.st.cycles = 0;
      }
      if (ctl.create) ctl.create(ride, type, f);
      st.list.push(ride);
      byId[ride.id] = ride;
      navSet(ride);
      if (ctl.attraction) {
        R.computeRatings(ride);
        if (!ride.price && type.price === undefined) ride.price = R.defaultPrice(ride);
      }
      G.events.emit('rideCreated', ride);
      return ride;
    },
    /** Low-level: remove an instance, its huts and (through the kind) its elements. */
    destroy: function (ride, reason) {
      var ctl = kinds[ride.kind] || {};
      if (ctl.attraction) {
        R.releaseAll(ride, reason || 'demolished');
        R.kickQueue(ride, reason || 'demolished');
        eachPlatform(ride, function (q) { removeHutEl(ride, 'entrance', q); removeHutEl(ride, 'exit', q); delete access[q.id]; delete haltOwner[q.id]; if (q !== ride) navDrop(q); });
        delete ride.halts;
      }
      if (ctl.destroy) ctl.destroy(ride);
      else removeParts(ride);
      if (ride.w * ride.h === 1) refreshPaths(ride.x, ride.y);
      U.remove(G.state.rides.list, ride);
      delete byId[ride.id];
      delete access[ride.id];
      if (G.nav && G.nav.removeTarget) G.nav.removeTarget(R.navId(ride));
      G.events.emit('rideRemoved', ride);
    },
    /** Tell everyone (UI, other modules) that a ride's state changed. */
    touch: function (ride) { G.events.emit('rideChanged', ride); },

    // ------------------------------------------------------------- geometry
    /** Footprint rectangle of a type placed with its min corner at (x, y), facing dir. */
    footprint: function (type, x, y, dir) {
      var s = M.rotSize(type.w, type.h, dir & 3);
      return { x: x, y: y, w: s.w, h: s.h };
    },
    /** Tiles where an entrance / exit hut may stand: [{x, y, dir, z}], dir pointing away from the ride. */
    hutSpots: function (ride, role) {
      var ctl = kinds[ride.kind] || {};
      if (ctl.hutSpots) return ctl.hutSpots(ride, role);
      var out = [], i;
      for (i = 0; i < ride.w; i++) {
        out.push({ x: ride.x + i, y: ride.y - 1, dir: 0, z: ride.z });
        out.push({ x: ride.x + i, y: ride.y + ride.h, dir: 2, z: ride.z });
      }
      for (i = 0; i < ride.h; i++) {
        out.push({ x: ride.x + ride.w, y: ride.y + i, dir: 1, z: ride.z });
        out.push({ x: ride.x - 1, y: ride.y + i, dir: 3, z: ride.z });
      }
      return out;
    },
    /** Path or queue element that a hut (or shop front) at height z connects to in tile (x, y); null if none. */
    pathAt: function (x, y, z, towards) { return pathAt(x, y, z, towards); },

    // ------------------------------------------------------- guest protocol
    /**
     * Install the guest side of the protocol (the guests module does this once
     * at load time). Members, all optional:
     *   onBoard(guestId, ride, price) -> false to refuse (cannot pay, changed
     *        his mind): he is out of the queue, nothing is charged, no onKick
     *        follows. Otherwise the guest is now on the ride: hide him and
     *        take `price` cents from him (the ride books the income). Return
     *        a number to pay that instead of `price` (vouchers).
     *   onExit(guestId, ride, info)   the guest leaves through the exit:
     *        info = {x, y, z, dir, reason, ticks, ratings, connected}
     *        reason: 'done' | 'breakdown' | 'closed' | 'demolished'
     *   onKick(guestId, ride, reason) the guest was removed from the queue:
     *        reason: 'closed' | 'demolished' | 'noAccess' | 'queueShort'
     *   isReady(guestId, ride) -> false while the guest at the head of the
     *        queue has not walked up to the entrance yet
     */
    setGuestHandler: function (h) { H = h || null; },
    guestHandler: function () { return H; },

    // ------------------------------------------------------------ platforms
    /** The ride itself and its halts: every place with a hut of this ride (see `haltOwner` above). */
    platforms: function (ride) { return ride.halts && ride.halts.length ? [ride].concat(ride.halts) : [ride]; },
    /** The platform of this id (the ride's own id, 0 or nothing: the ride itself); null when it is gone. */
    platform: function (ride, id) {
      if (!id || id === ride.id) return ride;
      var hs = ride.halts;
      if (hs) for (var i = 0; i < hs.length; i++) if (hs[i].id === id) return hs[i];
      return null;
    },
    /** The ride a platform belongs to (a ride: itself). */
    rideOf: function (q) { return own(q); },
    /** Station number (as the kind counts them) at which a hut or hut spot stands; 0 for rides with one. */
    stationOf: function (ride, spot) {
      var ctl = kinds[ride.kind] || {};
      return ctl.stationOf ? ctl.stationOf(ride, spot) : 0;
    },
    /**
     * A rider boards at platform q: where does he get off? The guests' handler says (destOf ->
     * platform id); without one, or without a wish, it is the exit farthest from where he got on.
     * -> a platform with an exit hut, or null (no exit stands).
     */
    destFor: function (ride, guestId, q) {
      var want = H && H.destOf ? H.destOf(guestId, ride, q) : 0, dst = want ? R.platform(ride, want) : null;
      if (dst && dst.exit) return dst;
      var en = q.entrance || ride.entrance, best = null, bd = -1;
      eachPlatform(ride, function (o) {
        if (!o.exit) return;
        var d = en ? Math.abs(o.exit.x - en.x) + Math.abs(o.exit.y - en.y) : 0;
        if (d > bd) { bd = d; best = o; }
      });
      return best;
    },

    /** Queue tiles, ordered from the entrance outwards: [{x, y, z, slope}] (empty: not connected). */
    queueTiles: function (ride) { return geo(ride).chain; },
    /** True when the entrance leads onto queue tiles (false: it opens straight onto a footpath). */
    hasQueue: function (ride) { return geo(ride).queue; },
    /** Queue tile where a guest joins: the far end of the queue line. {x, y, z} | null */
    entryPoint: function (ride) { return geo(ride).entry; },
    /**
     * Footpath tile from which the entry tile is reached (the entry tile itself
     * when there is no queue line): the position of nav target 'ride:<id>'.
     */
    navPoint: function (ride) { return geo(ride).nav; },
    /** G.nav target id of a ride or shop. */
    navId: function (ride) { return (haltOwner[ride.id] || R.isAttraction(ride) ? 'ride:' : 'shop:') + ride.id; },
    /** Tile in front of the exit hut where riders are released: {x, y, z, connected} | null */
    exitPoint: function (ride) { return geo(ride).exit; },
    queueCapacity: function (ride) { return geo(ride).cap; },
    /** Guests waiting (a ride with halts: in all its queues). */
    queueLength: function (ride) {
      var n = ride.queue ? ride.queue.length : 0, hs = ride.halts;
      if (hs) for (var i = 0; i < hs.length; i++) n += hs[i].queue.length;
      return n;
    },
    /** Can a guest join right now (at this platform)? */
    canJoin: function (q) {
      var ride = own(q);
      return ride.status === 'open' && !ride.broken && !!q.queue && !!q.entrance && q.queue.length < geo(q).cap;
    },
    /** Price a guest pays to board right now (0 when the park may not charge for rides). */
    priceOf: function (ride) {
      if (G.park && G.park.canChargeRides && !G.park.canChargeRides()) return 0;
      return ride.price || 0;
    },
    /** A guest standing on the entry tile joins the queue -> {ok, err, index, price}. */
    join: function (q, guestId) {
      var ride = own(q);
      if (!q.queue) return G.fail('ride.err.noType');
      if (ride.status !== 'open') return G.fail('ride.err.closed');
      if (ride.broken) return G.fail('ride.err.broken');
      var a = geo(q);
      if (!a.entry) return G.fail('ride.err.noAccess');
      if (q.queue.indexOf(guestId) >= 0) return G.fail('err.badValue');
      if (q.queue.length >= a.cap) return G.fail('ride.err.queueFull');
      q.queue.push(guestId);
      q.queueT.push(now());
      q.qv++;
      return G.ok(0, { index: q.queue.length - 1, price: R.priceOf(ride) });
    },
    /** A guest gives up waiting. */
    leaveQueue: function (ride, guestId) {
      var i = ride.queue ? ride.queue.indexOf(guestId) : -1;
      if (i < 0) return false;
      ride.queue.splice(i, 1);
      ride.queueT.splice(i, 1);
      ride.qv++;
      return true;
    },
    queueIndex: function (ride, guestId) { return ride.queue ? ride.queue.indexOf(guestId) : -1; },
    /** World position of the index-th place in the queue (0 = next to board): {x, y, z} | null. */
    queueSlot: function (ride, index) {
      var a = geo(ride);
      return a.pts ? alongQueue(a, 0.2 + index / PER_TILE) : null;
    },
    /** Remove everybody from the queue (onKick for each). A ride without `keep`: from the queues of its halts too. */
    kickQueue: function (q, reason, keep) {
      if (!q.queue) return;
      var ride = own(q);
      if (q.halts && keep === undefined) for (var i = 0; i < q.halts.length; i++) R.kickQueue(q.halts[i], reason, 0);
      keep = keep || 0;
      while (q.queue.length > keep) {
        var id = q.queue.pop();
        q.queueT.pop();
        if (H && H.onKick) H.onKick(id, ride, reason);
      }
      q.qv++;
    },
    /**
     * Controller helper: take the guest at the head of the queue on board.
     * Returns the guest id, or 0 when nobody (ready) is waiting.
     */
    boardNext: function (q) {
      var t = now(), ride = own(q);
      while (q.queue.length) {
        var id = q.queue[0];
        if (H && H.isReady && H.isReady(id, ride) === false) return 0;
        var waited = t - q.queueT[0], price = R.priceOf(ride);
        q.queue.shift();
        q.queueT.shift();
        q.qv++;
        var res = H && H.onBoard ? H.onBoard(id, ride, price) : true;
        if (res === false) continue;
        if (typeof res === 'number') price = Math.max(0, Math.round(res));   // voucher: the price really paid
        ride.riders.push(id);
        ride.st.qt = ride.st.cust ? ride.st.qt * 0.8 + waited * 0.2 : waited;
        R.bookSale(ride, price, 1);
        return id;
      }
      return 0;
    },
    /** Controller helper: let one rider out at the exit (onExit); at: the platform whose exit it is (default: the ride's own). */
    release: function (ride, guestId, reason, at) {
      var i = ride.riders.indexOf(guestId);
      if (i >= 0) ride.riders.splice(i, 1);
      if (!H || !H.onExit) return;
      var q = at && at.exit ? at : ride, e = geo(q).exit, c = R.centre(ride);
      H.onExit(guestId, ride, {
        x: e ? e.x + 0.5 : c.x, y: e ? e.y + 0.5 : c.y, z: e ? e.z : c.z,
        dir: q.exit ? q.exit.dir : 0, connected: !!(e && e.connected),
        reason: reason || 'done', ratings: ride.ratings, at: q.id,
      });
    },
    releaseAll: function (ride, reason) {
      while (ride.riders && ride.riders.length) R.release(ride, ride.riders[0], reason);
    },
    /** Book income and customers (ticket sales, shop sales). */
    bookSale: function (ride, cents, customers, category) {
      var s = ride.st;
      s.cust += customers || 0;
      s.hc[s.bi] += customers || 0;
      if (cents) {
        s.inc += cents;
        s.hi[s.bi] += cents;
        G.finance.earn(cents, category || G.finance.CAT.RIDES);
      }
    },
    /** Book a cost against the ride's own statistics (the caller pays the ledger). */
    bookCost: function (ride, cents) {
      ride.st.cost += cents;
      ride.st.hk[ride.st.bi] += cents;
    },
    /** Guests module: a guest considered this ride and did (true) or did not want to go. */
    noteInterest: function (ride, liked) { ema(ride.st, 'pop', liked ? 1 : 0, 0.06); },
    /** Guests module: how much a rider enjoyed it, 0..1. */
    noteSatisfaction: function (ride, v) { ema(ride.st, 'sat', U.clamp(v, 0, 1), 0.08); },

    // --------------------------------------------------------------- ratings
    /** Recompute and store ride.ratings = {excitement, intensity, nausea}. */
    computeRatings: function (ride) {
      var type = R.typeOf(ride), ctl = kinds[ride.kind] || {};
      var b = ctl.baseRatings ? ctl.baseRatings(ride, type) : type.ratings;
      if (!b) { ride.ratings = null; return null; }
      var e = b.excitement, s = 0, rain = 0;
      if (G.scenery && G.scenery.scoreAt) {
        s = +G.scenery.scoreAt(ride.x + ride.w / 2, ride.y + ride.h / 2, Math.max(ride.w, ride.h) / 2 + 3) || 0;
      }
      var sc = s > 0 ? s / (s + R.SCENERY_HALF) : 0;
      // A new ride is a novelty for four months; after that it loses half a percent a month to wear,
      // down to 78 %. A refurbished ride is as good as a ride of four months: sound, but no novelty.
      var months = R.wear(ride);
      var age = ride.ref ? Math.max(0.78, 1 - months * 0.005) : months < 4 ? 1.06 - months * 0.015 : Math.max(0.78, 1 - (months - 4) * 0.005);
      var w = G.weather && G.weather.get ? G.weather.get() : null;
      if (w) rain = U.clamp(+w.rain || 0, 0, 1);
      var exposure = R.exposureOf(ride);
      var wf = 1 - 0.35 * rain * exposure + 0.08 * rain * (1 - exposure);
      var fair = (e * (1 + 0.12 * sc) + 0.5 * sc) * age;     // what it rates in fair weather
      if (ride.up && ride.up.lights) fair *= UPGRADES.lights.excitement;
      e = fair * wf;
      ride.ratings = { excitement: round2(e), intensity: round2(b.intensity), nausea: round2(b.nausea) };
      ride.mods = { scenery: round2(sc), age: round2(age), weather: round2(wf), fair: round2(fair) };
      return ride.ratings;
    },
    /**
     * How much of the rain reaches the riders (0..1): the type's `exposure` (default 1) less the share of
     * the ride under cover (G.track.shelteredShare: tunnels and station canopies; a type with `shelter`
     * is under cover all over). The ratings and the guests' wish for a ride in the rain both use it.
     */
    exposureOf: function (ride) {
      var type = R.typeOf(ride), ex = type && type.exposure !== undefined ? type.exposure : 1;
      if (!ex) return 0;
      var sh = type.shelter ? 1 : ride.tk && G.track && G.track.shelteredShare ? G.track.shelteredShare(ride) : 0;
      return ex * (1 - sh);
    },
    /** Scenery score at which half of the scenery bonus is reached. */
    SCENERY_HALF: 120,
    /** What one ride on this is worth to a guest right now, in cents. */
    rideValue: function (ride) {
      var r = ride.ratings;
      if (!r) return 0;
      var k = G.park && G.park.rideWorth ? G.park.rideWorth() : 1;      // a park with free entry: a ride is worth more
      return Math.max(0, Math.round((r.excitement * 80 + r.intensity * 24 + r.nausea * 10 + R.lineLength(ride) * LINE_WORTH) * k));
    },
    /**
     * Tiles between the entrance and the exit of a transport ride (0 for any other ride, and for a
     * line that brings its riders back to where they got on): the walk it saves, which is part of
     * what a ticket is worth (LINE_WORTH cents a tile) and what the guests' journeys go by.
     */
    lineLength: function (ride) {
      var t = R.typeOf(ride), en = ride.entrance, ex = ride.exit;
      if (!t || t.category !== 'transport' || !en || !ex) return 0;
      var d = Math.abs(en.x - ex.x) + Math.abs(en.y - ex.y), hs = ride.halts;
      // (with huts at several stations: the longest trip it offers)
      if (hs) eachPlatform(ride, function (a) {
        if (a.entrance) eachPlatform(ride, function (b) { if (b.exit) d = Math.max(d, Math.abs(a.entrance.x - b.exit.x) + Math.abs(a.entrance.y - b.exit.y)); });
      });
      return d;
    },
    /**
     * What one ride is worth on a fine day: rideValue with the excitement the ride has without the
     * weather (ride.mods.fair). This is what guests hold a ticket price against (a ticket set in
     * sunshine is not dear because it rains), so the fair price, the default price and R.dearShare
     * go by it, and none of them moves with a shower.
     */
    fineValue: function (ride) {
      var r = ride.ratings, m = ride.mods, v;
      if (!r || !m || !(m.fair > r.excitement)) v = R.rideValue(ride);
      else {
        var fine = Object.create(ride);
        fine.ratings = { excitement: m.fair, intensity: r.intensity, nausea: r.nausea };
        v = R.rideValue(fine);
      }
      return v;
    },
    /** True while another open ride of the same type competes with this one (fairPrice x DUPLICATE). */
    duplicated: function (ride) {
      // (behind its own fusion flag dupPrice, off: see docs/fusion-ports.md, A14, for the measured cost)
      if (!ride.ratings || !G.fusion.on('dupPrice')) return false;
      var t = now();
      if (openStamp !== t || openList !== G.state.rides.list) {
        openStamp = t; openList = G.state.rides.list; openCount = {};
        for (var i = 0; i < openList.length; i++) if (openList[i].status === 'open') openCount[openList[i].type] = (openCount[openList[i].type] || 0) + 1;
      }
      return (openCount[ride.type] || 0) > (ride.status === 'open' ? 1 : 0);
    },
    DUPLICATE: DUPLICATE,
    /** fineValue rounded to 10 cents: the price a typical guest finds fair. */
    // (A second open ride of the same type: the fair price is a quarter less, A14 part. Only the price the
    // window advises: what a guest holds a ticket against stays fineValue, which a duplicate does not lower.
    // `alone` leaves the duplicate out: the park rating's price part judges the ticket as a guest does.)
    fairPrice: function (ride, alone) { return Math.round(R.fineValue(ride) * (!alone && R.duplicated(ride) ? DUPLICATE : 1) / 10) * 10; },
    /** The ticket price a new ride starts at: under the fair price, where about one guest in ten finds it dear. */
    defaultPrice: function (ride) { return Math.round(R.fineValue(ride) * DEFAULT_PRICE / 10) * 10; },
    DEFAULT_PRICE: DEFAULT_PRICE,
    /**
     * Share (0..1) of the guests in the park who would turn the ride down as too dear at `price`
     * (default: the price asked now), by the rule of the guests module: a guest pays up to
     * fineValue x his price tolerance x (0.8 + happiness / 250). -1 when nobody is in the park.
     */
    dearShare: function (ride, price) {
      var GU = G.guests;
      if (GU && GU.dearShare) return GU.dearShare(ride, price);
      var list = GU && GU.list ? GU.list() : [], v = R.fineValue(ride), n = 0, dear = 0;
      if (price === undefined) price = R.priceOf(ride);
      // (a sample of at most 400 guests: every k-th of the list)
      for (var i = 0, step = Math.max(1, Math.floor(list.length / 400)); i < list.length; i += step) {
        var g = list[i];
        if (!g.in) continue;
        n++;
        if (price > v * g.pt / 100 * (0.8 + g.hap / 250)) dear++;
      }
      return n ? dear / n : -1;
    },

    // ----------------------------------------------------------- reliability
    /**
     * The breakdown kinds a ride can suffer now, a kind listed twice being twice as likely: the kind
     * controller's list (tracked rides: the type's `breakdowns`, see 47-trains.js), else the type's
     * `breakdowns`, else safety, restraint, drive and control. Kinds nobody registered are left out.
     */
    breakdownKinds: function (ride) {
      var ctl = kinds[ride.kind] || {}, type = R.typeOf(ride);
      var pool = ctl.breakdownKinds ? ctl.breakdownKinds(ride, type) : (type.breakdowns || ['safety', 'restraint', 'drive', 'control']);
      return pool.filter(function (k) { return !!BREAKDOWNS[k]; });
    },
    /** What a ride breaks down with next: one of R.breakdownKinds, drawn from the sim's random numbers. */
    pickBreakdown: function (ride) {
      var pool = R.breakdownKinds(ride);
      return pool.length ? pool[G.rng.int(pool.length)] : 'safety';
    },
    /** What a breakdown kind makes the ride do: 'stop' | 'brakes' | 'unload' | 'lift' | 'pump' | 'vehicle'. */
    reactionOf: function (kindId) { var d = BREAKDOWNS[kindId]; return d ? d.react || 'stop' : 'stop'; },
    /**
     * Can this ride's brakes fail now? A tracked ride that has the brake failure among its kinds (several
     * trains, blocks that are not fail-safe) and is neglected: reliability under 50 %, or its inspection
     * three intervals overdue. Only then is `brakes` picked (A8 in docs/fusion-ports.md).
     */
    brakeRisk: function (ride) {
      var ctl = kinds[ride.kind] || {};
      if (!ride.tk || ride.tk.rb || !ctl.canFailBrakes || !ctl.canFailBrakes(ride, R.typeOf(ride))) return false;
      return ride.rel < BRAKE_REL || R.inspectionOverdue(ride);
    },
    /** Is the last inspection BRAKE_OVERDUE intervals ago (the longest interval when set to "never")? */
    inspectionOverdue: function (ride) {
      var days = ride.op && ride.op.inspect > 0 ? ride.op.inspect : INSPECT_VALUES[INSPECT_VALUES.length - 1];
      return now() - (ride.inspected || 0) > BRAKE_OVERDUE * days * C.TICKS_PER_DAY;
    },
    BRAKE_REL: BRAKE_REL,
    /** Break a ride down now (kind optional). Returns the breakdown record or null. */
    breakDown: function (ride, kindId) {
      var ctl = kinds[ride.kind] || {};
      if (ride.broken || !ctl.attraction) return null;
      if (!kindId || !BREAKDOWNS[kindId]) kindId = R.pickBreakdown(ride);
      var def = BREAKDOWNS[kindId];
      ride.broken = { kind: kindId, since: now(), mech: 0, fixAt: 0, hold: def.hold };
      ride.st.bd++;
      if (ctl.onBreakdown) ctl.onBreakdown(ride, ride.broken);
      // (contract "Breakdown kinds": listeners get {ride, kind}; thoughts, sounds and windows react to it)
      G.events.emit('rideBreakdown', { ride: ride, kind: kindId });
      // (a ride may be opened with an exit that leads nowhere, as with an entrance: the status line
      // warns. Once it breaks down no mechanic can get to it, and the message says that instead.)
      var ex = geo(ride).exit, stuck = !ex || !ex.connected;
      G.news.post({ kind: 'bad', key: stuck ? 'ride.news.brokenNoPath' : 'ride.news.broken', params: { name: R.nameOf(ride), what: { key: 'ride.bd.' + kindId } }, focus: { kind: 'ride', id: ride.id } });
      G.sfx('ride.breakdown', R.centre(ride));
      R.touch(ride);
      return ride.broken;
    },
    /**
     * Maintenance work waiting for a mechanic:
     * [{ride: id, job: 'repair' | 'inspect', x, y, z, mech, since, urgent}] where
     * (x, y, z) is the tile to walk to (in front of the exit hut), mech the
     * staff id that claimed it (0 = nobody yet) and urgent the tick at which
     * the player asked for it by hand (R.callMechanic, R.inspectNow; 0 = the
     * ride's own routine). An urgent job is meant to be taken by the nearest
     * mechanic whatever his patrol zone.
     */
    jobs: function () {
      var out = [], list = G.state.rides.list;
      for (var i = 0; i < list.length; i++) {
        var ride = list[i], job = ride.broken ? 'repair' : (R.needsInspection(ride) ? 'inspect' : null);
        if (!job) continue;
        var p = R.servicePoint(ride), rep = job === 'repair';
        out.push({
          ride: ride.id, job: job, x: p.x, y: p.y, z: p.z, mech: rep ? ride.broken.mech : (ride.inspMech || 0),
          since: rep ? ride.broken.since : ride.inspected, urgent: (rep ? ride.broken.call : ride.inspNow) || 0,
        });
      }
      return out;
    },
    /** Tile a mechanic walks to: in front of the exit hut (else the entrance, else the ride itself). */
    servicePoint: function (ride) {
      var a = geo(ride);
      if (a.exit) return { x: a.exit.x, y: a.exit.y, z: a.exit.z };
      if (a.chain.length) return { x: a.chain[0].x, y: a.chain[0].y, z: a.chain[0].z };
      return { x: ride.x, y: ride.y, z: ride.z };
    },
    /** A mechanic takes (staffId) or gives back (0) the ride's pending job. */
    claim: function (ride, staffId) {
      if (ride.broken) ride.broken.mech = staffId || 0;
      else ride.inspMech = staffId || 0;
      R.touch(ride);
    },
    /** The mechanic has arrived: repair starts. Returns the ticks it takes (the ride fixes itself then). */
    startRepair: function (ride, staffId) {
      if (!ride.broken) return 0;
      var def = BREAKDOWNS[ride.broken.kind];
      if (!ride.broken.fixAt) {
        ride.broken.mech = staffId || 0;
        ride.broken.fixAt = now() + def.fix;
        R.touch(ride);
      }
      return ride.broken.fixAt - now();
    },
    /** Finish the repair immediately. */
    fix: function (ride) {
      if (!ride.broken) return false;
      var bk = ride.broken, ctl = kinds[ride.kind] || {}, t = now();
      ride.broken = null;
      ride.fixed = t;
      ride.inspected = t;             // a repair includes an inspection
      ride.inspMech = 0;
      updateReliability(ride);
      if (ctl.onFixed) ctl.onFixed(ride, bk);
      G.news.post({ kind: 'ride', key: 'ride.news.fixed', params: { name: R.nameOf(ride) }, focus: { kind: 'ride', id: ride.id } });
      G.sfx('ride.fixed', R.centre(ride));
      R.touch(ride);
      return true;
    },
    /** Is an inspection waiting: the interval has run out on a ride in operation, or the player asked for one (R.inspectNow). */
    needsInspection: function (ride) {
      if (!ride.op || ride.broken || ride.rf) return false;
      if (ride.inspNow) return true;
      return ride.op.inspect > 0 && ride.status !== 'closed' && now() - ride.inspected >= ride.op.inspect * C.TICKS_PER_DAY;
    },
    /** A mechanic inspected the ride (takes R.INSPECT_TICKS of his time). */
    inspect: function (ride) {
      ride.inspected = now();
      ride.inspMech = 0;
      delete ride.inspNow;
      updateReliability(ride);
      R.touch(ride);
    },
    /**
     * What a ride that is out of order, or about to be seen to, waits for: {key, params} for G.tv, or null.
     * Keys 'ride.wait.*': refurb {n: days left}, fixing {n: seconds left}, coming {name}, auto, noExitPath,
     * noMechanic, noDuty, noZone, busy, and for an inspection asked by hand inspComing {name} / inspAsked.
     */
    waitsFor: function (ride) {
      var t = now(), bk = ride.broken;
      if (ride.rf) return { key: 'ride.wait.refurb', params: { n: Math.max(1, Math.ceil((ride.rf.until - t) / C.TICKS_PER_DAY)) } };
      if (!bk) {
        if (!ride.inspNow && !ride.inspMech) return null;
        if (auto()) return { key: 'ride.wait.inspAsked', params: null };
        var im = ride.inspMech && G.staff && G.staff.get ? G.staff.get(ride.inspMech) : null;
        return im ? { key: 'ride.wait.inspComing', params: { name: G.staff.nameOf(im) } } : (ride.inspNow ? mechanicNeed(ride, 'inspect', 'ride.wait.inspAsked') : null);
      }
      if (bk.fixAt) return { key: 'ride.wait.fixing', params: { n: Math.max(1, Math.ceil((bk.fixAt - t) / C.TICKS_PER_SEC)) } };
      if (auto()) return { key: 'ride.wait.auto', params: null };
      var m = bk.mech && G.staff && G.staff.get ? G.staff.get(bk.mech) : null;
      if (m) return { key: 'ride.wait.coming', params: { name: G.staff.nameOf(m) } };
      return mechanicNeed(ride, 'repair', 'ride.wait.busy');
    },
    INSPECT_TICKS: 180,
    /** True while rides repair and inspect themselves (no staff module yet). Set false to take over. */
    autoService: undefined,

    // ----------------------------------------------------------------- stats
    /** Depreciated worth of the ride as an asset (park value), cents. */
    valueOf: function (ride) {
      var f = Math.max(0.2, 0.75 - 0.55 * (now() - ride.built) / (48 * MONTH));
      return Math.round(ride.cost * f / 100) * 100;
    },
    totalValue: function () {
      var list = G.state.rides.list, v = 0;
      for (var i = 0; i < list.length; i++) v += R.valueOf(list[i]);
      return v;
    },
    /**
     * True once the ride or stall has had a customer (a rider who boarded, a
     * sale), and for one that came with the park (`ride.pre`, set by a
     * scenario's starting park): the player never paid for that one.
     */
    used: function (ride) { return ride.st.cust > 0 || !!ride.pre; },
    /**
     * Refund for demolishing now: the whole price while the ride has never
     * had a customer (a mistake costs nothing, however long ago it was made),
     * the depreciated worth from the first customer on, and from the first
     * day for a ride that came with the park.
     */
    refund: function (ride) { return R.used(ride) ? Math.min(ride.cost, R.valueOf(ride)) : ride.cost; },
    capacity: function (ride) {
      var ctl = kinds[ride.kind] || {}, type = R.typeOf(ride);
      return ctl.capacity ? ctl.capacity(ride, type) : (type.capacity || 0);
    },
    /** Riders per ride hour when every cycle runs full. */
    capacityPerHour: function (ride) {
      var ctl = kinds[ride.kind] || {}, type = R.typeOf(ride);
      var cyc = ctl.cycleTicks ? ctl.cycleTicks(ride, type) : 0;
      return cyc > 0 ? Math.round(R.capacity(ride) * HOUR / cyc) : 0;
    },
    /** Riders per month when every cycle runs full (the figure the windows show). */
    capacityPerMonth: function (ride) {
      var ctl = kinds[ride.kind] || {}, type = R.typeOf(ride);
      var cyc = ctl.cycleTicks ? ctl.cycleTicks(ride, type) : 0;
      return cyc > 0 ? Math.round(R.capacity(ride) * MONTH / cyc) : 0;
    },

    // ------------------------------------------------------------------ age
    /**
     * The scenario's height limit in zu when it forbids a ride type of fixed height (a flat ride, a stall:
     * type.height above the limit), else 0. Tracked rides are judged piece by piece as they are laid.
     */
    heightLimit: function (type) {
      var cap = G.scenarios && G.scenarios.rule ? G.scenarios.rule('maxHeight') : 0;
      return cap && type && type.kind !== 'tracked' && type.height > cap ? cap : 0;
    },
    /** Months since the ride was built or last refurbished: what reliability, excitement and upkeep go by. */
    wear: function (ride) { return Math.max(0, (now() - (ride.ref || ride.built)) / MONTH); },
    /**
     * What the ride costs to run against a new one of its type: 1 for the first six months, then 1.5 %
     * more for every month it has run, 1.6 at most. Only months run in this park count: a ride that came
     * with a scenario already old (its `built` lies before the first day) is as unreliable and as stale as
     * its age says, but its upkeep starts at the type's and climbs from there. Stalls do not age.
     */
    upkeepFactor: function (ride) {
      if (!ride.op) return 1;
      var run = Math.min(R.wear(ride), now() / MONTH);
      return 1 + Math.min(UPKEEP_MAX, UPKEEP_RISE * Math.max(0, run - UPKEEP_FREE));
    },
    /** Running cost of this ride or stall now, in cents per ride hour (type.runCost with the wear on top). */
    runCostOf: function (ride) { var type = R.typeOf(ride); return type ? Math.round((type.runCost || 0) * R.upkeepFactor(ride)) : 0; },
    /** The same per month. For a type (a catalogue entry): R.runCostPerMonth(null, type). */
    runCostPerMonth: function (ride, type) { return Math.round((ride ? R.runCostOf(ride) : (type.runCost || 0)) * MONTH / HOUR); },
    /** Price of a refurbishment now: a tenth of the building cost plus 1.25 % for every month of wear, 40 % at most. */
    refurbishCost: function (ride) {
      return Math.round(ride.cost * Math.min(0.4, 0.1 + 0.0125 * R.wear(ride)) / 100) * 100;
    },
    REFURB_TICKS: REFURB_TICKS, REFURB_MIN: REFURB_MIN,
    /** Factor that turns a sum over the ride's six statistics buckets into a rate per month. */
    monthRate: function (ride) {
      var s = ride.st;
      return MONTH / Math.max(BUCKET, Math.min(s.bn, 5) * BUCKET + (now() - s.bt));
    },

    /**
     * Figures for windows and other modules. The per-month values are the
     * rate of the last rolling month (R.MONTH ticks; of the time it has stood
     * for a younger ride); money in cents; times in ticks. The per-hour
     * values are the same rates per ride hour (R.HOUR), kept for older callers.
     */
    stats: function (ride) {
      var s = ride.st, t = now(), k = R.monthRate(ride), kh = HOUR / MONTH;
      var c = 0, inc = 0, cost = 0;
      for (var i = 0; i < 6; i++) { c += s.hc[i]; inc += s.hi[i]; cost += s.hk[i]; }
      var o = {
        customers: s.cust, income: s.inc, costs: s.cost, profit: s.inc - s.cost,
        // (a fare handed back is booked as a customer less: riders let off a broken ride who boarded
        // before the month began can take the count below nothing, the income too. Nobody is minus
        // three customers; the income stays what was booked.)
        customersPerMonth: Math.max(0, Math.round(c * k)), incomePerMonth: Math.round(inc * k), costPerMonth: Math.round(cost * k),
        runCostPerMonth: R.runCostPerMonth(ride), runCostPerHour: R.runCostOf(ride),
        age: (t - ride.built) / MONTH, wear: R.wear(ride),
      };
      o.profitPerMonth = o.incomePerMonth - o.costPerMonth;
      o.customersPerHour = Math.round(o.customersPerMonth * kh); o.incomePerHour = Math.round(o.incomePerMonth * kh);
      o.costPerHour = Math.round(o.costPerMonth * kh); o.profitPerHour = o.incomePerHour - o.costPerHour;
      if (ride.queue) {
        o.queueLength = R.queueLength(ride);
        o.queueTime = Math.round(s.qt);
        o.popularity = s.pop;            // 0..1, -1 = unknown
        o.satisfaction = s.sat;          // 0..1, -1 = unknown
        o.downtime = s.down + s.up > 0 ? s.down / (s.down + s.up) : 0;
        o.reliability = ride.rel;
        o.breakdowns = s.bd;
        o.cycles = s.cycles;
      }
      return o;
    },
  };

  function ema(s, key, v, a) { s[key] = s[key] < 0 ? v : s[key] * (1 - a) + v * a; }

  // Why no mechanic has taken a job ('repair' | 'inspect') of this ride yet,
  // from what the staff module shows of its crew: nobody employed, nobody
  // with the duty, nobody whose patrol zone holds the exit, or (`busy`)
  // simply nobody free at the moment.
  function mechanicNeed(ride, job, busy) {
    var S = G.staff, e = geo(ride).exit;
    if (!e || !e.connected) return { key: 'ride.wait.noExitPath', params: null };
    if (!S || !S.list) return { key: busy, params: null };
    var list = S.list(), duties = S.DEFS && S.DEFS.mechanic ? S.DEFS.mechanic.duties : null, bit = duties ? 1 << Math.max(0, duties.indexOf(job)) : 0;
    var n = 0, able = 0, near = 0;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.type !== 'mechanic') continue;
      n++;
      if (bit && !(m.duty & bit)) continue;
      able++;
      if (!S.hasZone || !S.hasZone(m) || S.inZone(m, e.x, e.y)) near++;
    }
    return { key: !n ? 'ride.wait.noMechanic' : !able ? 'ride.wait.noDuty' : !near ? 'ride.wait.noZone' : busy, params: null };
  }

  // ------------------------------------------------------- paths and queues
  // The path element a hut at height z opens onto. `towards` is the direction
  // from the path tile to the hut. A sloped path connects with its low or its
  // high end only.
  function pathAt(x, y, z, towards) {
    if (!M.inBounds(x, y)) return null;
    var el = null, P = G.paths;
    if (P && P.at) {
      el = P.at(x, y, z);
      if (el && towards !== undefined && P.exitZ) return P.exitZ(el, towards) === z ? el : null;
    } else {
      var l = M.elementsAt(x, y);
      for (var k = 0; k < l.length; k++) if (l[k].t === 'path' && l[k].z <= z && l[k].z >= z - C.LAND_STEP) { el = l[k]; break; }
    }
    if (!el) return null;
    var s = el.slope;
    if (s === undefined || s === null || s < 0) return el.z === z ? el : null;
    if (towards === undefined) return el;
    if (s === towards) return el.z + C.LAND_STEP === z ? el : null;
    if (s === U.opp(towards)) return el.z === z ? el : null;
    return null;
  }
  // Fallback when G.paths.queueChain is not there: follow adjacent queue tiles.
  function walkQueue(x, y, el) {
    var out = [], seen = {}, cur = { x: x, y: y, el: el };
    while (cur && out.length < 200) {
      seen[cur.x + ',' + cur.y] = 1;
      out.push({ x: cur.x, y: cur.y, z: cur.el.z, slope: cur.el.slope });
      var next = null;
      for (var d = 0; d < 4 && !next; d++) {
        var nx = cur.x + DX[d], ny = cur.y + DY[d];
        if (seen[nx + ',' + ny] || !M.inBounds(nx, ny)) continue;
        var l = M.elementsAt(nx, ny);
        for (var k = 0; k < l.length; k++) {
          if (l[k].t === 'path' && l[k].kind === 'queue' && Math.abs(l[k].z - cur.el.z) <= C.LAND_STEP) { next = { x: nx, y: ny, el: l[k] }; break; }
        }
      }
      cur = next;
    }
    return out;
  }
  // Fallback for the footpath tile a queue's far end joins.
  function footpathBeside(t) {
    for (var d = 0; d < 4; d++) {
      var l = M.inBounds(t.x + DX[d], t.y + DY[d]) ? M.elementsAt(t.x + DX[d], t.y + DY[d]) : [];
      for (var k = 0; k < l.length; k++) {
        if (l[k].t === 'path' && l[k].kind !== 'queue' && Math.abs(l[k].z - t.z) <= C.LAND_STEP) return { x: t.x + DX[d], y: t.y + DY[d], z: l[k].z };
      }
    }
    return null;
  }
  // Routing target of a ride ('ride:<id>') or shop ('shop:<id>') for G.nav.
  function navSet(ride) {
    var N = G.nav, ctl = kinds[ride.kind] || {};
    if (!N || !N.setTarget) return;
    N.setTarget((ctl.attraction ? 'ride:' : 'shop:') + ride.id, function () {
      if (byId[ride.id] !== ride) return [];
      var p = ctl.attraction ? geo(ride).nav : (ctl.navPoint ? ctl.navPoint(ride) : null);
      return p ? [p] : [];
    });
    if (ride.halts) ride.halts.forEach(function (q) {
      haltOwner[q.id] = ride;
      N.setTarget('ride:' + q.id, function () {
        if (byId[ride.id] !== ride || haltOwner[q.id] !== ride) return [];
        var p = geo(q).nav;
        return p ? [p] : [];
      });
    });
  }
  function navDrop(q) { if (G.nav && G.nav.removeTarget) G.nav.removeTarget('ride:' + q.id); }
  // Cached geometry of a ride's queue and exit; recomputed after map changes.
  function geo(ride) {
    var a = access[ride.id];
    if (a && a.ver === mapVer) return a;
    a = access[ride.id] = { ver: mapVer, chain: [], queue: false, entry: null, nav: null, cap: 0, pts: null, exit: null };
    var hut = ride.entrance, fx, fy, el, i;
    if (hut) {
      fx = hut.x + DX[hut.dir]; fy = hut.y + DY[hut.dir];
      el = pathAt(fx, fy, hut.z, U.opp(hut.dir));
      if (el) {
        if (el.kind === 'queue') {
          var qi = G.paths && G.paths.queueInfo ? G.paths.queueInfo(fx, fy, el.z) : null, ch = qi ? qi.tiles : null;
          if (!ch || !ch.length) { ch = walkQueue(fx, fy, el); qi = null; }
          for (i = 0; i < ch.length; i++) {
            var q = ch[i], qe = q.el || (q.slope === undefined && G.paths && G.paths.at ? G.paths.at(q.x, q.y, q.z) : null);
            a.chain.push({ x: q.x, y: q.y, z: q.z !== undefined ? q.z : (qe ? qe.z : hut.z), slope: q.slope !== undefined ? q.slope : (qe && qe.slope !== undefined ? qe.slope : -1) });
          }
          a.queue = true;
        } else a.chain.push({ x: fx, y: fy, z: el.z, slope: el.slope === undefined ? -1 : el.slope });
        var last = a.chain[a.chain.length - 1];
        a.entry = { x: last.x, y: last.y, z: last.z };
        a.nav = !a.queue ? a.entry : qi ? (qi.path ? { x: qi.path.x, y: qi.path.y, z: qi.path.z } : null) : footpathBeside(last);
        a.cap = a.chain.length * PER_TILE;
        // Polyline the queue stands on: the hut's doorstep, then the tile centres.
        a.pts = [[hut.x + 0.5 + DX[hut.dir] * 0.5, hut.y + 0.5 + DY[hut.dir] * 0.5]];
        a.idx = {};
        for (i = 0; i < a.chain.length; i++) {
          a.pts.push([a.chain[i].x + 0.5, a.chain[i].y + 0.5]);
          a.idx[a.chain[i].x + ',' + a.chain[i].y] = i;
        }
      }
    }
    var ex = ride.exit;
    if (ex) {
      fx = ex.x + DX[ex.dir]; fy = ex.y + DY[ex.dir];
      el = pathAt(fx, fy, ex.z, U.opp(ex.dir));
      a.exit = { x: fx, y: fy, z: el ? el.z : ex.z, connected: !!el };
    }
    return a;
  }
  function tileZ(t, wx, wy) {
    var s = t.slope;
    if (s === undefined || s === null || s < 0) return t.z;
    var fx = wx - t.x, fy = wy - t.y, f = s === 0 ? 1 - fy : s === 1 ? fx : s === 2 ? fy : 1 - fx;
    return t.z + C.LAND_STEP * U.clamp(f, 0, 1);
  }
  // Point at arc length d along the queue polyline (extended straight past its end).
  function alongQueue(a, d) {
    var p = a.pts, n = p.length, i = 1, len = 1;
    for (; i < n; i++) {
      len = Math.abs(p[i][0] - p[i - 1][0]) + Math.abs(p[i][1] - p[i - 1][1]);
      if (d <= len || i === n - 1) break;
      d -= len;
    }
    var f = len > 0 ? Math.min(d / len, 1 + 0.45 / len) : 0;
    var x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, y = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f;
    var t = a.chain[a.idx[Math.floor(x) + ',' + Math.floor(y)] || 0];
    return { x: x, y: y, z: tileZ(t, x, y) };
  }

  // Paths draw a link towards huts and shop fronts (G.paths.addLinkProvider).
  function refreshPaths(x, y) { if (G.paths && G.paths.refresh) G.paths.refresh(x, y); }
  if (G.paths && G.paths.addLinkProvider) {
    G.paths.addLinkProvider(function (x, y, z, dir) {
      var l = M.elementsAt(x, y);
      for (var k = 0; k < l.length; k++) {
        var e = l[k];
        if (e.t === 'ride.hut') { if (e.dir === dir && e.fz === z) return true; }
        else if (e.t === 'shop') { var s = byId[e.id]; if (s && s.dir === dir && s.z === z) return true; }
      }
      return false;
    });
  }

  // ---------------------------------------------------------------- elements
  function elMatch(ride) { return function (e) { return e.id === ride.id && (e.t === 'ride' || e.t === 'shop'); }; }
  function removeParts(ride) {
    var l = M.elementsAt(ride.x, ride.y), part = null, match = elMatch(ride);
    for (var k = 0; k < l.length; k++) if (match(l[k])) { part = l[k]; break; }
    if (part) M.removeRect(ride.x, ride.y, part, match);
  }
  function removeHutEl(ride, role, q) {
    q = q || ride;
    var hut = q[role];
    if (!hut) return;
    var el = M.findElement(hut.x, hut.y, function (e) { return e.t === 'ride.hut' && e.id === ride.id; });
    if (el) M.removeElement(hut.x, hut.y, el);
    q[role] = null;
    refreshPaths(hut.x, hut.y);
  }
  // A halt that has lost both its huts is no more (nobody waits there: its queue went with the entrance).
  function dropEmptyHalts(ride) {
    var hs = ride.halts;
    if (!hs) return;
    for (var i = hs.length - 1; i >= 0; i--) {
      if (hs[i].entrance || hs[i].exit) continue;
      R.kickQueue(hs[i], 'noAccess', 0);
      delete access[hs[i].id]; delete haltOwner[hs[i].id]; navDrop(hs[i]);
      hs.splice(i, 1);
    }
    if (!hs.length) delete ride.halts;
  }
  // The platform that holds the hut of this role at station `st`, or null.
  function hutAtStation(ride, role, st) {
    var found = null;
    eachPlatform(ride, function (q) { if (!found && q[role] && R.stationOf(ride, q[role]) === st) found = q; });
    return found;
  }
  function demolishHook(x, y, el, opts) { return R.demolish({ id: el.id }, opts); }
  M.registerElementType('ride', { category: 'ride', nameKey: 'ride.el', remove: demolishHook });
  M.registerElementType('shop', { category: 'shop', nameKey: 'shop.el', remove: demolishHook });
  M.registerElementType('ride.hut', {
    category: 'ride', nameKey: 'ride.hut',
    remove: function (x, y, el, opts) { return R.removeHut({ id: el.id, role: el.role ? 'exit' : 'entrance', x: x, y: y }, opts); },
  });

  // ----------------------------------------------------------------- actions
  function rideArg(a) { return byId[a.id] || null; }
  function noRide() { return G.fail('ride.err.noRide'); }

  /** Build a footprint ride or shop. args: {type, x, y, dir, colors?}; (x, y) = min corner. */
  R.build = G.defineAction('rides.build', M.clearsScenery({
    category: 'construction',
    check: function (a, opts) {
      var type = R.type(a.type), ctl = type ? kinds[type.kind] : null;
      if (!type || !ctl || !ctl.placed) return G.fail('ride.err.noType');
      if (!opts.free && !opts.unlocked && !G.content.available('ride', type.id)) return G.fail('ride.err.locked');
      var dir = a.dir & 3, f = R.footprint(type, a.x, a.y, dir), z = 0, lo = 1e9, tx, ty;
      for (ty = f.y; ty < f.y + f.h; ty++) {
        for (tx = f.x; tx < f.x + f.w; tx++) {
          if (!M.inBounds(tx, ty)) return G.fail('err.offMap');
          z = Math.max(z, M.maxZ(tx, ty));
          lo = Math.min(lo, M.minZ(tx, ty));
        }
      }
      if (z - lo > MAX_BASE) return G.fail('ride.err.uneven');
      var cap = opts.free ? 0 : R.heightLimit(type);       // a scenario's height limit forbids this type: the limit in zu
      if (cap) return G.fail('scn.err.maxHeight', { n: Math.round(cap * C.ZU_M) });
      var tiles = [], supports = 0, top = z + type.height;
      for (ty = f.y; ty < f.y + f.h; ty++) {
        for (tx = f.x; tx < f.x + f.w; tx++) {
          var gz = M.maxZ(tx, ty);
          var r = M.checkFree(tx, ty, gz, top, { t: ctl.elType || 'ride', ignoreOwnership: !!opts.ignoreOwnership });
          if (!r.ok) { r.x = tx; r.y = ty; return r; }
          supports += z - M.minZ(tx, ty);
          tiles.push({ x: tx, y: ty, z: gz, top: top });
        }
      }
      if (ctl.checkBuild) {
        var e = ctl.checkBuild(type, a, f, z, opts);
        if (e && !e.ok) return e;
      }
      return G.ok(type.cost + supports * BASE_COST, { z: z, rect: f, tiles: tiles, supports: supports, dir: dir });
    },
    apply: function (a, r, opts) {
      var type = R.type(a.type), ctl = kinds[type.kind], f = r.rect;
      var ride = R.create(type.id, { x: f.x, y: f.y, w: f.w, h: f.h, dir: r.dir, z: r.z, cost: r.cost - (r.clearCost || 0), colors: a.colors });
      M.addFootprint(r.tiles, { t: ctl.elType || 'ride', z: r.z, top: r.z + type.height, id: ride.id });
      r.id = ride.id;
      if (ctl.onBuilt) ctl.onBuilt(ride, type, a, opts);
      if (f.w * f.h === 1) refreshPaths(f.x, f.y);
      G.sfx('build', R.centre(ride));
    },
    where: function (a, r) { return { x: r.rect.x + r.rect.w / 2, y: r.rect.y + r.rect.h / 2, z: r.z + 4 }; },
  }));

  /** Demolish a ride of any kind. args: {id}. Refund: R.refund(ride). */
  R.demolish = G.defineAction('rides.demolish', {
    category: 'construction',
    check: function (a) {
      var ride = rideArg(a);
      if (!ride) return noRide();
      return G.ok(-R.refund(ride), { at: R.centre(ride) });
    },
    apply: function (a, r) {
      R.destroy(rideArg(a), 'demolished');
      G.sfx('remove', r.at);
    },
    where: function (a, r) { return { x: r.at.x, y: r.at.y, z: r.at.z + 4 }; },
  });

  /**
   * Place or move a hut. args: {id, role: 'entrance' | 'exit', x, y}. Free. A ride with several
   * stations (a railway, a monorail) takes one entrance and one exit at each: a hut placed at a
   * station that has one of its role moves that one, at another station it is one more (result:
   * `added: true`). Any other ride has one of each, and placing it again moves it.
   */
  R.placeHut = G.defineAction('rides.placeHut', M.clearsScenery({
    check: function (a, opts) {
      var ride = rideArg(a);
      if (!ride || !R.isAttraction(ride)) return noRide();
      var role = a.role === 'exit' ? 'exit' : 'entrance', spots = R.hutSpots(ride, role), spot = null;
      for (var i = 0; i < spots.length; i++) {
        if (spots[i].x === a.x && spots[i].y === a.y && (a.dir === undefined || a.dir === spots[i].dir)) { spot = spots[i]; break; }
      }
      if (!spot) return G.fail('ride.err.hutSpot');
      // Whose hut it is: the one of this role at the spot's station; the ride's own while it has none; else a halt's.
      var st = R.stationOf(ride, spot), q = hutAtStation(ride, role, st) || (ride[role] ? null : ride), cur = q ? q[role] : null;
      if (cur && cur.x === spot.x && cur.y === spot.y && cur.dir === spot.dir) return G.ok(0, { spot: spot, role: role, same: true });
      var r = R.checkHutSpot(spot, opts);
      if (!r.ok) return r;
      return G.ok(0, { spot: spot, role: role, st: st, at: q ? q.id : 0, added: !q });
    },
    apply: function (a, r) {
      if (r.same) return;
      var ride = rideArg(a), s = r.spot, q = r.at ? R.platform(ride, r.at) : null;
      if (!q) {
        // the halt of this station (it may have the hut of the other role), or a new one
        var hs = ride.halts || (ride.halts = []), other = r.role === 'exit' ? 'entrance' : 'exit';
        for (var i = 0; i < hs.length && !q; i++) if (!hs[i][r.role] && hs[i][other] && R.stationOf(ride, hs[i][other]) === r.st) q = hs[i];
        if (!q) { q = { id: G.newId(), entrance: null, exit: null, queue: [], queueT: [], qv: 0 }; hs.push(q); }
      }
      removeHutEl(ride, r.role, q);
      M.addElement(s.x, s.y, { t: 'ride.hut', z: M.maxZ(s.x, s.y), fz: s.z, top: s.z + HUT_H, id: ride.id, role: r.role === 'exit' ? 1 : 0, dir: s.dir });
      q[r.role] = { x: s.x, y: s.y, dir: s.dir, z: s.z };
      refreshPaths(s.x, s.y);
      navSet(ride);
      mapVer++;                                    // (the cached geometry of every platform)
      if (r.role === 'entrance') R.kickQueue(q, 'noAccess', 0);
      G.sfx('build', { x: s.x + 0.5, y: s.y + 0.5 });
      R.touch(ride);
    },
  }));

  /** Can a hut stand on spot {x, y, z}? -> result (the ground, the foundation height and what is in the tile). */
  R.checkHutSpot = function (spot, opts) {
    if (!M.inBounds(spot.x, spot.y)) return G.fail('err.offMap', null, { x: spot.x, y: spot.y });
    var gz = M.maxZ(spot.x, spot.y);
    if (gz > spot.z) return G.fail('err.terrainInWay', null, { x: spot.x, y: spot.y });
    if (spot.z - M.minZ(spot.x, spot.y) > MAX_BASE) return G.fail('ride.err.uneven', null, { x: spot.x, y: spot.y });
    var r = M.checkFree(spot.x, spot.y, gz, spot.z + HUT_H, { t: 'ride.hut', ignoreOwnership: !!(opts && opts.ignoreOwnership) });
    if (!r.ok) { r.x = spot.x; r.y = spot.y; return r; }
    return G.ok(0, { z0: gz, z1: spot.z + HUT_H });
  };

  /**
   * Remove a hut. args: {id, role, x?, y?}: the hut of this role in tile (x, y), else the ride's own.
   * The ride closes when it was its own entrance or exit; a halt's hut goes while the line runs (the
   * guests waiting there are sent away, riders bound for it get off at another exit).
   */
  R.removeHut = G.defineAction('rides.removeHut', {
    check: function (a) {
      var ride = rideArg(a), role = a.role === 'exit' ? 'exit' : 'entrance', q = null;
      if (!ride) return G.fail('err.nothingHere');
      if (a.x === undefined) q = ride;
      else eachPlatform(ride, function (o) { if (o[role] && o[role].x === a.x && o[role].y === a.y) q = o; });
      if (!q || !q[role]) return G.fail('err.nothingHere');
      return G.ok(0, { role: role, at: q.id });
    },
    apply: function (a, r) {
      var ride = rideArg(a), q = R.platform(ride, r.at) || ride;
      if (q === ride) {
        // The ride's own hut goes: a halt's hut of that role takes its place when there is one
        // (its queue with it), so the line keeps running; otherwise the ride closes.
        var hs = ride.halts, from = null;
        if (hs) for (var i = 0; i < hs.length && !from; i++) if (hs[i][r.role]) from = hs[i];
        if (!from) { if (ride.status !== 'closed') setStatus(ride, 'closed'); removeHutEl(ride, r.role); }
        else {
          if (r.role === 'entrance') R.kickQueue(ride, 'noAccess', 0);
          removeHutEl(ride, r.role);
          ride[r.role] = from[r.role]; from[r.role] = null;
          if (r.role === 'entrance') {
            // (the guests of that queue know it by the halt's id: they are sent off and come back)
            R.kickQueue(from, 'noAccess', 0);
          }
        }
      } else {
        if (r.role === 'entrance') R.kickQueue(q, 'noAccess', 0);
        removeHutEl(ride, r.role, q);
      }
      dropEmptyHalts(ride);
      navSet(ride);
      mapVer++;
      G.sfx('remove', R.centre(ride));
      R.touch(ride);
    },
  });

  /** Why the ride cannot open: error key, or null. */
  R.canOpen = function (ride, status) {
    var ctl = kinds[ride.kind] || {};
    if (ride.rf) return 'ride.err.refurbishing';
    // A test run carries nobody, so it needs no huts: a track can be tried out before they stand.
    if (ctl.attraction && status !== 'testing') {
      if (!ride.entrance) return 'ride.err.noEntrance';
      if (!ride.exit) return 'ride.err.noExit';
    }
    return ctl.canOpen ? ctl.canOpen(ride, status || 'open') : null;
  };
  /**
   * The state of a ride or stall in one line, with its reason, for lists and status lines:
   * {status: 'open' | 'closed' | 'testing' | 'broken' | 'refurb', why: {key, params} | null, level}.
   * why: what a broken ride waits for (R.waitsFor), why a closed one cannot open, what is wrong with an
   * open one (entrance or exit not on a path, no queue line, a counter nobody can reach). level: 0 fine,
   * 1 worth a look, 2 it earns nothing as it stands. warn (only when there is one): {key, params} of a
   * maintenance warning that does not stop the ride (its brakes may fail, R.brakeRisk).
   */
  R.statusInfo = function (ride) {
    var ctl = kinds[ride.kind] || {}, o = { status: ride.status, why: null, level: 0 }, key = null;
    if (ride.rf) { o.status = 'refurb'; o.why = R.waitsFor(ride); o.level = 1; return o; }
    if (ride.broken) { o.status = 'broken'; o.why = R.waitsFor(ride); o.level = 2; return o; }
    if (!ctl.attraction) {
      if (ctl.navPoint && !ctl.navPoint(ride)) { o.why = { key: 'shop.warn.noPath', params: null }; o.level = 2; }
      else if (ride.status === 'closed') o.level = 1;
      return o;
    }
    if (ride.status === 'closed') {
      key = R.canOpen(ride);
      o.level = 1;
    } else if (ride.status === 'open') {
      var a = geo(ride);
      if (!a.entry) key = 'ride.warn.noEntryPath';
      else if (!a.exit || !a.exit.connected) key = 'ride.warn.noExitPath';
      else if (ride.halts) eachPlatform(ride, function (q) {          // the huts of the other stations
        var b = q === ride || key ? null : geo(q);
        if (b && q.entrance && !b.entry) key = 'ride.warn.noEntryPath';
        else if (b && q.exit && !b.exit.connected) key = 'ride.warn.noExitPath';
      });
      if (key) o.level = 2;
      else if (!a.queue) { key = 'ride.warn.noQueue'; o.level = 1; }
    }
    if (key) o.why = { key: key, params: null };
    else if (ride.status !== 'closed' || ride.inspNow) o.why = R.waitsFor(ride);       // an inspection on its way
    // (a maintenance warning beside whatever else: shown in red in the ride window and the rides list)
    if (R.brakeRisk(ride)) o.warn = { key: ride.rel < BRAKE_REL ? 'ride.warn.brakesRel' : 'ride.warn.brakesOverdue', params: { n: ride.rel } };
    return o;
  };
  function setStatus(ride, status) {
    var old = ride.status, ctl = kinds[ride.kind] || {};
    if (old === status) return;
    ride.status = status;
    if (status !== 'open') R.kickQueue(ride, 'closed');
    if (ctl.onStatus) ctl.onStatus(ride, old, status);
    R.touch(ride);
  }
  /** args: {id, status: 'closed' | 'testing' | 'open'} */
  R.setStatus = G.defineAction('rides.setStatus', {
    check: function (a) {
      var ride = rideArg(a);
      if (!ride) return noRide();
      if (a.status !== 'closed' && a.status !== 'open' && !(a.status === 'testing' && R.isAttraction(ride))) return G.fail('err.badValue');
      if (a.status !== 'closed') {
        var e = R.canOpen(ride, a.status);
        if (e) return G.fail(e);
      }
      return G.ok(0);
    },
    apply: function (a) { setStatus(rideArg(a), a.status); },
  });
  /** Open or close every ride / shop that can be. args: {status, shops?: bool} */
  R.setAll = function (status, shops) {
    var list = G.state.rides.list, n = 0;
    for (var i = 0; i < list.length; i++) {
      if (R.isAttraction(list[i]) === !!shops) continue;
      if (R.setStatus({ id: list[i].id, status: status }).ok) n++;
    }
    return n;
  };

  /** args: {id, name}; an empty name restores the automatic one. */
  R.rename = G.defineAction('rides.rename', {
    check: function (a) { return rideArg(a) ? G.ok(0) : noRide(); },
    apply: function (a) {
      var ride = rideArg(a), s = String(a.name === undefined || a.name === null ? '' : a.name).replace(/\s+/g, ' ').trim().slice(0, 40);
      ride.name = s || null;
      R.touch(ride);
    },
  });
  /** args: {id, colors: [main, accent, trim]} or {id, index, color} */
  R.setColors = G.defineAction('rides.setColors', {
    check: function (a) {
      if (!rideArg(a)) return noRide();
      var ok = a.colors ? a.colors.length === 3 : (a.index >= 0 && a.index < 3 && typeof a.color === 'string');
      return ok ? G.ok(0) : G.fail('err.badValue');
    },
    apply: function (a) {
      var ride = rideArg(a);
      if (a.colors) ride.colors = a.colors.slice(0, 3);
      else ride.colors[a.index] = a.color;
      R.touch(ride);
    },
  });
  R.MAX_PRICE = 2000;
  /** args: {id, price} (cents) */
  R.setPrice = G.defineAction('rides.setPrice', {
    check: function (a) {
      if (!rideArg(a)) return noRide();
      if (!(typeof a.price === 'number' && a.price >= 0 && a.price <= R.MAX_PRICE)) return G.fail('err.badValue');
      if (G.park && G.park.canChargeRides && !G.park.canChargeRides()) return G.fail('ride.err.gateOnly');
      return G.ok(0);
    },
    apply: function (a) { rideArg(a).price = Math.round(a.price); },
  });
  /** Operating options of a ride: {key: {min, max, step} | {values}} */
  R.options = function (ride) {
    var ctl = kinds[ride.kind] || {}, type = R.typeOf(ride), o = ctl.options ? ctl.options(ride, type) : {};
    // a type's own modes (contract "Flat-ride modes": type.modeTable) are offered whatever the kind lists
    if (type && type.modeTable && !o.mode) o.mode = { values: Object.keys(type.modeTable) };
    if (ctl.attraction) o.inspect = { values: INSPECT_VALUES };
    return o;
  };
  /** args: {id, key, value} */
  R.setOption = G.defineAction('rides.setOption', {
    check: function (a) {
      var ride = rideArg(a);
      if (!ride || !ride.op) return noRide();
      var spec = R.options(ride)[a.key];
      if (!spec) return G.fail('err.badValue');
      if (spec.values ? spec.values.indexOf(a.value) < 0 : !(typeof a.value === 'number' && a.value >= spec.min && a.value <= spec.max)) return G.fail('err.badValue');
      var ctl = kinds[ride.kind] || {}, e = ctl.checkOption && ride.op[a.key] !== a.value ? ctl.checkOption(ride, a.key, a.value) : null;
      return e ? G.fail(e) : G.ok(0);
    },
    apply: function (a) {
      var ride = rideArg(a), ctl = kinds[ride.kind] || {}, old = ride.op[a.key];
      ride.op[a.key] = a.value;
      if (ctl.onOption && old !== a.value) ctl.onOption(ride, a.key, a.value, old);
      R.computeRatings(ride);
      R.touch(ride);
    },
  });

  // ------------------------------------------------------------- maintenance
  /** args: {id}. Ask for an inspection now, whatever the interval says: the nearest mechanic takes it as an urgent job. */
  R.inspectNow = G.defineAction('rides.inspectNow', {
    check: function (a) {
      var ride = rideArg(a);
      if (!ride || !R.isAttraction(ride)) return noRide();
      if (ride.rf) return G.fail('ride.err.refurbishing');
      if (ride.broken) return G.fail('ride.err.broken');
      if (ride.inspNow) return G.fail('ride.err.inspAsked');
      if (!auto()) {
        // say at once when nobody can come, and why
        var w = mechanicNeed(ride, 'inspect', '');
        if (w.key && w.key !== 'ride.wait.noZone') return G.fail(w.key);
      }
      return G.ok(0);
    },
    apply: function (a) {
      var ride = rideArg(a);
      ride.inspNow = Math.max(1, now());
      if (!auto() && G.staff && G.staff.callMechanic) G.staff.callMechanic(ride.id, 'inspect');
      R.touch(ride);
    },
  });
  /**
   * args: {id}. Call a mechanic to a ride that has broken down and that nobody has taken yet: the repair
   * becomes an urgent job (R.jobs), which the nearest mechanic takes whatever his patrol zone. Fails with
   * the reason when nobody can come ('ride.wait.noMechanic / noDuty / noExitPath') or somebody is on it
   * already ('ride.err.mechComing / fixing').
   */
  R.callMechanic = G.defineAction('rides.callMechanic', {
    check: function (a) {
      var ride = rideArg(a);
      if (!ride || !R.isAttraction(ride)) return noRide();
      var bk = ride.broken;
      if (!bk) return G.fail('ride.err.notBroken');
      if (bk.fixAt) return G.fail('ride.err.fixing');
      if (auto()) return G.ok(0);
      if (bk.mech && G.staff && G.staff.get && G.staff.get(bk.mech)) return G.fail('ride.err.mechComing');
      var w = mechanicNeed(ride, 'repair', '');
      if (w.key && w.key !== 'ride.wait.noZone') return G.fail(w.key);
      if (bk.call) return G.fail('ride.err.called');
      return G.ok(0);
    },
    apply: function (a) {
      var ride = rideArg(a);
      ride.broken.call = Math.max(1, now());
      if (auto()) R.startRepair(ride, 0);
      else if (G.staff && G.staff.callMechanic) G.staff.callMechanic(ride.id, 'repair');
      R.touch(ride);
    },
  });

  // ----------------------------------------------------------- refurbishment
  /**
   * args: {id}. Refurbish a worn ride: it closes for R.REFURB_TICKS (8 days) and comes back with no wear:
   * reliability, excitement and upkeep as on a sound ride (not the novelty of a new one). Costs
   * R.refurbishCost(ride), booked as running costs. A ride that was open reopens by itself.
   */
  R.refurbish = G.defineAction('rides.refurbish', {
    category: 'running',
    check: function (a) {
      var ride = rideArg(a);
      if (!ride || !R.isAttraction(ride)) return noRide();
      if (ride.rf) return G.fail('ride.err.refurbishing');
      if (ride.broken) return G.fail('ride.err.broken');
      if (R.wear(ride) < REFURB_MIN) return G.fail('ride.err.refurbNew');
      return G.ok(R.refurbishCost(ride), { at: R.centre(ride) });
    },
    apply: function (a, r, opts) {
      var ride = rideArg(a), open = ride.status === 'open';
      if (ride.status !== 'closed') setStatus(ride, 'closed');
      ride.rf = { until: now() + REFURB_TICKS, reopen: open ? 1 : 0 };
      delete ride.inspNow;
      if (ride.inspMech) R.claim(ride, 0);
      if (!(opts && opts.free)) R.bookCost(ride, r.cost);
      G.sfx('build', r.at);
      R.touch(ride);
    },
    where: function (a, r) { return { x: r.at.x, y: r.at.y, z: r.at.z + 4 }; },
  });
  function finishRefurbish(ride) {
    var t = now(), reopen = ride.rf.reopen;
    delete ride.rf;
    ride.ref = t; ride.inspected = t; ride.fixed = t;
    updateReliability(ride);
    R.computeRatings(ride);
    if (reopen) R.setStatus({ id: ride.id, status: 'open' });
    G.news.post({ kind: 'ride', key: 'ride.news.refurbished', params: { name: R.nameOf(ride) }, focus: { kind: 'ride', id: ride.id } });
    R.touch(ride);
  }

  // ---------------------------------------------------------------- upgrades
  // Things bought once for one ride, for good (ride.up = {id: 1}; absent on a
  // ride without any, and in saves made before them). What each costs is a
  // sum plus a share of the ride's building cost, and is added to the ride's
  // cost: its worth and its refund follow.
  //   drive   a better drive and restraints: `reliability` points more (99 at most), `wear` of the loss to wear
  //   lights  show lighting and sound: excitement times `excitement`
  //   gates   a second loading gate (kinds that say `gates: true`): boards and unloads in half the time
  var UPGRADES = {
    drive: { id: 'drive', base: 60000, share: 0.5, reliability: 8, wear: 0.5 },
    lights: { id: 'lights', base: 50000, share: 0.4, excitement: 1.06 },
    gates: { id: 'gates', base: 40000, share: 0.3, speed: 2, needs: 'gates' },
  };
  /** The upgrades there are: {id: {id, base, share, ...}} (see the comment above). */
  R.UPGRADES = UPGRADES;
  /** Has the ride this upgrade? */
  R.hasUpgrade = function (ride, id) { return !!(ride.up && ride.up[id]); };
  /** Can a ride of this kind have it at all? (drive: only rides that can break down) */
  R.upgradeFits = function (ride, id) {
    var u = UPGRADES[id], ctl = kinds[ride.kind] || {}, type = R.typeOf(ride);
    if (!u || !ctl.attraction || !type) return false;
    if (u.needs && !ctl[u.needs]) return false;
    if (id === 'drive' && !type.reliability) return false;
    if (id === 'lights' && !(ctl.baseRatings || type.ratings)) return false;
    return true;
  };
  /** Its price for this ride in cents. */
  R.upgradeCost = function (ride, id) {
    var u = UPGRADES[id], type = R.typeOf(ride);
    return u && type ? u.base + Math.round((type.cost || 0) * u.share / 100) * 100 : 0;
  };
  /** args: {id, upgrade}. Buy an upgrade for a ride (see R.UPGRADES). The ride keeps running. */
  R.upgrade = G.defineAction('rides.upgrade', {
    category: 'construction',
    check: function (a) {
      var ride = rideArg(a);
      if (!ride || !R.isAttraction(ride)) return noRide();
      if (!R.upgradeFits(ride, a.upgrade)) return G.fail('ride.err.noUpgrade');
      if (R.hasUpgrade(ride, a.upgrade)) return G.fail('ride.err.upgraded');
      return G.ok(R.upgradeCost(ride, a.upgrade), { at: R.centre(ride) });
    },
    apply: function (a, r) {
      var ride = rideArg(a);
      if (!ride.up) ride.up = {};
      ride.up[a.upgrade] = 1;
      ride.cost += r.cost;
      updateReliability(ride);
      R.computeRatings(ride);
      G.sfx('build', r.at);
      R.touch(ride);
    },
    where: function (a, r) { return { x: r.at.x, y: r.at.y, z: r.at.z + 4 }; },
  });

  // ------------------------------------------------------------ slow update
  function updateReliability(ride) {
    var type = R.typeOf(ride), t = now();
    if (!type.reliability) { ride.rel = 100; return; }
    var drive = ride.up && ride.up.drive ? UPGRADES.drive : null;
    var rel = type.reliability - Math.min(22, R.wear(ride) * 0.45) * (drive ? drive.wear : 1) - Math.min(40, (t - ride.inspected) / MONTH * 9);
    if (drive) rel = Math.min(99, rel + drive.reliability);
    ride.rel = Math.max(5, Math.round(rel));
  }
  function auto() { return R.autoService === undefined ? !G.staff : !!R.autoService; }
  function slow(ride, ctl, t) {
    var s = ride.st;
    if (t - s.bt >= BUCKET) {
      s.bi = (s.bi + 1) % 6;
      s.hc[s.bi] = 0; s.hi[s.bi] = 0; s.hk[s.bi] = 0;
      // (this runs every SLOW ticks, so up to that late: the bucket still began when the last one was full)
      s.bt = t - s.bt < 2 * BUCKET ? s.bt + BUCKET : t;
      if (s.bn < 5) s.bn++;
      if (ctl.onBucket) ctl.onBucket(ride, s.bi);
      if (ctl.attraction) { R.computeRatings(ride); updateReliability(ride); }
    }
    if (ctl.attraction) {
      var bk = ride.broken;
      if (ride.rf) { if (t >= ride.rf.until && !ride.riders.length) finishRefurbish(ride); }
      else if (bk) {
        s.down += SLOW;
        if (bk.fixAt) { if (t >= bk.fixAt) R.fix(ride); }
        else if (auto() && t - bk.since >= AUTO_DELAY) R.startRepair(ride, 0);
      } else {
        if (ride.status === 'open') s.up += SLOW;
        var type = R.typeOf(ride);
        if (ride.status !== 'closed' && type.reliability && ride.exit && t - ride.built > MONTH && t - ride.fixed > 600 && G.rng.chance((100 - ride.rel) / 15000)) R.breakDown(ride);
        else if (auto() && R.needsInspection(ride) && t - (ride.inspNow || ride.inspected + ride.op.inspect * C.TICKS_PER_DAY) >= AUTO_DELAY) R.inspect(ride);
      }
      trimQueue(ride);
      if (ride.tk) warnBrakes(ride);
    }
    if (ctl.slow) ctl.slow(ride, t);
  }
  // The news says so once when a ride's brakes come at risk (R.brakeRisk); the warning is armed again once
  // the ride is looked after (reliability a little above the limit and the inspection no longer overdue).
  function warnBrakes(ride) {
    var risk = R.brakeRisk(ride);
    if (risk && !ride.bw) {
      ride.bw = 1;
      var low = ride.rel < BRAKE_REL;
      G.news.post({ kind: 'bad', key: low ? 'ride.news.brakesRel' : 'ride.news.brakesOverdue', params: { name: R.nameOf(ride), n: ride.rel }, focus: { kind: 'ride', id: ride.id } });
    } else if (!risk && ride.bw && ride.rel >= BRAKE_REL + 5) delete ride.bw;
  }
  // The queue lost tiles (or its link to the entrance): send the surplus away.
  function trimQueue(ride) {
    var hs = ride.halts;
    if (hs) for (var i = 0; i < hs.length; i++) trimOne(hs[i]);
    trimOne(ride);
  }
  function trimOne(q) {
    if (!q.queue.length) return;
    var cap = geo(q).cap;
    if (q.queue.length > cap) R.kickQueue(q, cap ? 'queueShort' : 'noAccess', cap);
  }

  var queuesStale = false;         // derived: the map changed since the queues were last checked
  // (litter and the like, e.look, leave the queue geometry as it was; the queues are checked all the same)
  G.events.on('mapChanged', function (e) { if (!e || !e.look) mapVer++; queuesStale = true; });
  G.news.registerFocus('ride', function (f) {
    var ride = byId[f.id];
    return ride ? R.centre(ride) : null;
  });

  G.registerModule({
    name: 'rides',
    init: function (state) { state.rides = { list: [], nums: {} }; },
    load: function (state) {
      if (!state.rides) this.init(state);
      byId = {}; access = {}; haltOwner = {}; mapVer++; queuesStale = true;
      var list = state.rides.list;
      for (var i = 0; i < list.length; i++) byId[list[i].id] = list[i];
      for (i = 0; i < list.length; i++) navSet(list[i]);
    },
    tick: function () {
      var list = G.state.rides.list, t = G.state.clock.tick, stale = queuesStale;
      queuesStale = false;
      for (var i = 0; i < list.length; i++) {
        var ride = list[i], ctl = kinds[ride.kind];
        if (!ctl) continue;
        if (stale && ctl.attraction) trimQueue(ride);   // on the tick after the change, not up to 30 later
        if (ctl.tick) ctl.tick(ride, t);
        if ((t + ride.id) % SLOW === 0) slow(ride, ctl, t);
      }
    },
    daily: function () {
      // Running costs: runCost is per ride hour, a day is 1/24 of it; an ageing ride costs more (R.upkeepFactor).
      var list = G.state.rides.list, total = 0;
      for (var i = 0; i < list.length; i++) {
        var ride = list[i], type = R.typeOf(ride);
        if (!type || !type.runCost || ride.status === 'closed') continue;
        ride.runAcc += R.runCostOf(ride) * C.TICKS_PER_DAY / HOUR;
        var c = Math.floor(ride.runAcc);
        if (c > 0) { ride.runAcc -= c; R.bookCost(ride, c); total += c; }
      }
      if (total) G.finance.spend(total, G.finance.CAT.RUNNING);
    },
  });

  G.i18n.add({
    en: {
      'ride.el': 'Ride', 'shop.el': 'Shop', 'ride.hut': 'Ride entrance or exit',
      'ride.autoName': '{type} {n}',
      'ride.err.noRide': 'That ride no longer exists', 'ride.err.noType': 'Unknown ride type',
      'ride.err.locked': 'Not invented yet', 'ride.err.uneven': 'The ground is too uneven here',
      'ride.err.hutSpot': 'Must be placed next to the ride', 'ride.err.noEntrance': 'The ride needs an entrance first',
      'ride.err.noExit': 'The ride needs an exit first', 'ride.err.closed': 'The ride is closed',
      'ride.err.broken': 'The ride is broken down', 'ride.err.noAccess': 'The entrance is not connected to a path',
      'ride.err.queueFull': 'The queue is full', 'ride.err.gateOnly': 'Rides are free in this park: guests pay at the gate',
      'ride.bd.safety': 'safety cut-out', 'ride.bd.restraint': 'restraints jammed', 'ride.bd.drive': 'drive motor failure',
      'ride.bd.control': 'control system fault',
      'ride.bd.restraintOpen': 'restraints will not lock', 'ride.bd.doorsShut': 'doors jammed shut', 'ride.bd.doorsOpen': 'doors jammed open',
      'ride.bd.vehicle': 'vehicle malfunction', 'ride.bd.lift': 'lift motor failure', 'ride.bd.pump': 'water pump failure',
      'ride.news.brakesRel': 'The brakes of {name} may fail: its reliability is down to {n}%. Have it inspected',
      'ride.news.brakesOverdue': 'The brakes of {name} may fail: its inspection is long overdue',
      'ride.warn.brakesRel': 'Brakes may fail: reliability under 50%', 'ride.warn.brakesOverdue': 'Brakes may fail: inspection long overdue',
      'ride.news.broken': '{name} has broken down: {what}',
      'ride.news.brokenNoPath': '{name} has broken down ({what}) and no mechanic can reach it: there is no path to the exit', 'ride.news.fixed': '{name} is working again',
      'ride.news.refurbished': '{name} has been refurbished and is as good as new',
      'ride.err.noUpgrade': 'This ride cannot have that upgrade', 'ride.err.upgraded': 'The ride has that upgrade already',
      'ride.err.refurbishing': 'The ride is being refurbished', 'ride.err.refurbNew': 'There is nothing to refurbish yet: the ride is nearly new',
      'ride.err.notBroken': 'The ride is not broken down', 'ride.err.fixing': 'A mechanic is repairing it already',
      'ride.err.mechComing': 'A mechanic is already on the way', 'ride.err.called': 'A mechanic has been called already',
      'ride.err.inspAsked': 'An inspection has been asked for already',
      'ride.wait.refurb': 'Being refurbished: {n} more {n:day|days}.', 'ride.wait.fixing': 'Being repaired: {n} s to go.',
      'ride.wait.coming': '{name} is on the way.', 'ride.wait.auto': 'A mechanic is on the way.',
      'ride.wait.noExitPath': 'No mechanic can reach it: there is no path to the exit.',
      'ride.wait.noMechanic': 'Nobody comes: the park employs no mechanic.',
      'ride.wait.noDuty': 'Nobody comes: no mechanic has this duty switched on.',
      'ride.wait.noZone': 'Nobody comes: no mechanic\u2019s patrol zone reaches the exit.',
      'ride.wait.busy': 'Waiting for a mechanic to be free.',
      'ride.wait.inspAsked': 'An inspection has been asked for.', 'ride.wait.inspComing': '{name} is coming to inspect it.',
    },
    zh: {
      'ride.el': '游乐设施', 'shop.el': '商店', 'ride.hut': '设施入口或出口',
      'ride.autoName': '{type} {n} 号',
      'ride.err.noRide': '该设施已不存在', 'ride.err.noType': '未知的设施类型',
      'ride.err.locked': '尚未研发', 'ride.err.uneven': '这里的地面起伏太大',
      'ride.err.hutSpot': '必须紧贴设施放置', 'ride.err.noEntrance': '请先为设施放置入口',
      'ride.err.noExit': '请先为设施放置出口', 'ride.err.closed': '设施已关闭',
      'ride.err.broken': '设施出了故障', 'ride.err.noAccess': '入口没有连接步道',
      'ride.err.queueFull': '排队道已满', 'ride.err.gateOnly': '本乐园的设施免费乘坐：游客在大门口付费',
      'ride.bd.safety': '安全保护跳闸', 'ride.bd.restraint': '安全压杆卡住', 'ride.bd.drive': '驱动电机故障',
      'ride.bd.control': '控制系统故障',
      'ride.bd.restraintOpen': '安全压杆锁不上', 'ride.bd.doorsShut': '舱门卡死打不开', 'ride.bd.doorsOpen': '舱门卡住关不上',
      'ride.bd.vehicle': '车辆故障', 'ride.bd.lift': '提升电机故障', 'ride.bd.pump': '水泵故障',
      'ride.news.brakesRel': '{name}的刹车随时可能失灵：可靠性只剩 {n}%。请安排检查',
      'ride.news.brakesOverdue': '{name}的刹车随时可能失灵：早该检查了',
      'ride.warn.brakesRel': '刹车可能失灵：可靠性低于 50%', 'ride.warn.brakesOverdue': '刹车可能失灵：检查严重逾期',
      'ride.news.broken': '{name}发生故障：{what}',
      'ride.news.brokenNoPath': '{name}发生故障（{what}），机械师无法到达：出口没有连到步道', 'ride.news.fixed': '{name}已恢复运行',
      'ride.news.refurbished': '{name}翻新完毕，焕然一新',
      'ride.err.noUpgrade': '这个设施不能安装这项升级', 'ride.err.upgraded': '这个设施已经安装了这项升级',
      'ride.err.refurbishing': '设施正在翻新', 'ride.err.refurbNew': '设施还很新，没什么可翻新的',
      'ride.err.notBroken': '设施没有故障', 'ride.err.fixing': '机械师已经在修理了',
      'ride.err.mechComing': '机械师已经在路上了', 'ride.err.called': '已经呼叫过机械师了',
      'ride.err.inspAsked': '已经要求过检查了',
      'ride.wait.refurb': '正在翻新：还需 {n} 天。', 'ride.wait.fixing': '正在修理：还需 {n} 秒。',
      'ride.wait.coming': '{name}正在赶来。', 'ride.wait.auto': '机械师正在赶来。',
      'ride.wait.noExitPath': '机械师无法到达：出口没有连到步道。',
      'ride.wait.noMechanic': '无人前来：乐园没有雇用机械师。',
      'ride.wait.noDuty': '无人前来：没有机械师开启这项职责。',
      'ride.wait.noZone': '无人前来：没有机械师的巡逻区域覆盖出口。',
      'ride.wait.busy': '正在等待机械师腾出手来。',
      'ride.wait.inspAsked': '已要求检查。', 'ride.wait.inspComing': '{name}正赶来检查。',
    },
  });
})();
