// 50-guests.js -- park guests, sim half (G.guests): lifecycle (arrive, pay,
// visit, leave), needs and mood, the staggered brain, the guest side of the
// ride protocol (docs/api-rides.md section 3), shopping, thoughts.
// SIM LAYER: no DOM access. Reference: docs/api-guests.md.
//
// A guest is one object of plain data in G.state.guests.list (a Guest: see "guest
// objects" below for the late fields, set and cleared with put / drop): the walker
// fields of G.walk (x, y, z, dir, ...) plus
//   id, num, name?   G.newId, running number of the default name, player's name
//   look             G.peepLook code including the held item
//   s                state (ST below)          tg, it   target ride / shop id, item id
//   w, t, tk         busy until tick, tick the state began, next planning tick
//   in               1 while inside the park (counted in state.park.guests)
//   cash, c0         cents in the pocket, cents brought (+ withdrawn)
//   hap, en          happiness, energy 0..100 (higher is better)
//   hun, thi, bat, nau   hunger, thirst, bathroom, nausea 0..100 (100 = desperate)
//   p0, p1, tol, pt  preferred intensity range, nausea tolerance 0..3, price tolerance in percent
//   stay, t0         planned visit in ticks (he goes home for a reason; at STAY_MAX times this whatever happens), tick of entry
//   rs               rests he has taken on a bench: each does less for his legs than the one before
//   sp               cents spent: [admission, rides, food, drink, souvenirs, other]
//   rd, nr, fav, fs  last rides ridden (ids), rides in total, favourite ride id and its score
//   kn               rides he knows of without seeing them (ids, at most KNOWN): heard of at the gate or
//                    from other guests, noticed in passing
//   inv             inventory: {map, umb, bal (colour + 1), hat, plush (n), tshirt, souvenir (n), f (item id being
//                    eaten), ft (ticks left), tr (litter carried: tiles of patience), v (voucher)}
//   th               thoughts, newest first: [[code, ref, tick], ...] (THOUGHTS at most; the same code
//                    not twice within a game day)
//   lo, nc, dg, ch   lost score, "cannot afford" strikes, tick of the last disgust, cheering until
//   sg               tick he last read a signpost (absent until then)
//   lw, hl           1 once his lost walk has been counted (a guest with no way out); 1 while a guest who was
//                    leaving is held in the player's hand (both absent otherwise)
//   lf, wm           tick of the last fun (entering, a ride): boredom counts from it; 1 once his verdict on the park is in
//   ate, vd          tick of his last meal: a ride on a full stomach is harder on it; tick a guard last stopped
//                    him from smashing something (both absent until it happens)
//   dt               dirt he has seen lately (litter, sick): it wears off; a fed-up guest who has seen a lot may vandalise
//   wi, wt           item id of the treat he fancies ('' without a wish); tick the wish began or, later, the
//                    treat was bought or the wish let go (long ago until the first). Never deleted: the
//                    brain reads them at every plan, and a guest object must keep its shape
//   q, qi, qv, seat, lp   queue place walked to, queue index, ride.qv seen, bench seat, last ticket price
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, C = G.C, U = G.util, DX = G.DX, DY = G.DY;
  var P = G.paths, N = G.nav, Wk = G.walk, R = G.rides, S = G.shops, L = G.peepLook;

  var ST = {
    ARRIVE: 0, WALK: 1, GORIDE: 2, JOIN: 3, QUEUE: 4, RIDE: 5, GOSHOP: 6, BUY: 7, TOILET: 8, AID: 9,
    GOBENCH: 10, SIT: 11, SICK: 12, WATCH: 13, LEAVE: 14, UNQ: 15, HELD: 16, GONE: 17,
  };
  // Activity name per state (i18n 'guest.act.<name>').
  var ACT = ['arrive', 'walk', 'goRide', 'goRide', 'queue', 'ride', 'goShop', 'buy', 'toilet', 'aid',
    'goBench', 'sit', 'sick', 'watch', 'leave', 'walk', 'held', 'gone'];
  var CAT = { ENTRY: 0, RIDES: 1, FOOD: 2, DRINK: 3, SOUVENIR: 4, OTHER: 5 };
  var DEF_CFG = { cashMin: 3000, cashMax: 9000, stayMin: 5500, stayMax: 10500, happiness: 62, intensityMin: 1.5, intensityMax: 8.5 };
  var NEVER = -1e9;            // a tick long before the game began
  var THOUGHTS = 8, RIDES_KEPT = 24, SLOW = 64;
  var THOUGHT_GAP = C.TICKS_PER_DAY;      // ticks before a guest has the same thought (code) again
  var HUNGRY = 76, THIRSTY = 76, TOILET = 80, LOST = 4;
  var LOOK_OUT = 16;           // tiles a leaving guest walks up and down a cut-off path before he takes to the grass
  // Nausea: what a ride leaves behind is NAU_RIDE per point of its nausea rating, less NAU_TOL per
  // step of the guest's tolerance and NAU_FREE, and up to FED times more on a full stomach (eating,
  // any time in the DIGEST ticks before, fading). From SICK he feels sick and looks for first aid or a bench; above
  // RETCH he may be sick on the path, with a chance of (nausea - RETCH) / RETCH_ODDS on every tile he walks.
  var SICK = 50, RETCH = 50, RETCH_ODDS = 110, NAU_RIDE = 11, NAU_TOL = 6, NAU_FREE = 2, FED = 0.8, DIGEST = 1500;
  var UNEASY = 30;             // nausea from which he keeps off anything but gentle rides, and stays near until it has passed
  var WANT = 46;               // hunger / thirst at which a guest goes looking for a stall
  var PRESSING = 64;           // hunger, thirst or bladder at which he no longer joins a ride on the spur of the moment
  var LEAVE_HAP = 28;          // below this a guest has had enough and goes home
  var WEARY = 32;              // energy below which he looks for a bench
  var BORED = 1100;            // ticks without a ride after which strolling about gets dull
  var CALM = 45, FADE = 80;    // left alone, misery eases up to CALM and delight wears off down to FADE
  var DISGUST = 100;           // ticks before the next dirty tile or broken thing upsets the guest again
  var CHEER_FULL = 55, CHEER_FADE = 40, QUEUE_SHOW = 160;      // what an entertainer's show does (GU.cheer)

  var byId = {};               // id -> guest
  var crowd = null;            // visible guests per tile (Uint16Array), rebuilt every 32 ticks
  var angry = null;            // of those, the ones unhappy enough to smash things (Uint8Array)
  var spots = {};              // tile index -> [ride / shop ids whose entrance or counter is there]
  var attr = [];               // open attractions: [{ride, x, y, see2, flow, ap}] (survey)
  var talk = [];               // the same, the most talked-about first
  var facts = {};              // ride id -> its entry in attr
  var rideKeys = Object.create(null), shopKeys = Object.create(null);
  function rideNavKey(id) { return rideKeys[id] || (rideKeys[id] = 'ride:' + id); }
  function shopNavKey(id) { return shopKeys[id] || (shopKeys[id] = 'shop:' + id); }
  var mapWant = 0.22;          // chance that a guest passing the kiosk takes a park map
  var adRide = 0;              // id of the ride a marketing campaign advertises (0: none)
  var agg = emptyAgg();        // census for the rating providers and the UI
  var treats = [], warm = 0;   // treat items on sale at an open stall a path leads to (survey); how warm the day is, 0..1
  var temp = 18, storm = false;      // degrees C, a thunderstorm (tick)
  var rain = 0, sun = false, tickNow = 0, anyGone = false, stale = true, surveyNo = 0;
  var CRUSH = 12;              // visible guests on one tile that make a crowd

  function state() { return G.state.guests; }
  function emptyAgg() { return { n: 0, total: 0, hap: 0.6, hungry: 0, thirsty: 0, toilet: 0, sick: 0, lost: 0, cash: 0, shabby: 0, by: {} }; }
  function q4(v) { return Math.round(v * 4) / 4; }
  function mood(g, d) { g.hap = d > 0 ? Math.min(100, g.hap + d) : Math.max(0, g.hap + d); }
  function need(v, d) { v += d; return v < 0 ? 0 : v > 100 ? 100 : v; }
  function MK() { return G.marketing || null; }
  /** Lifetime counter `key` of G.guests.totals() (counters added after a game was saved start at 0). */
  function count(key) { var tot = state().tot; tot[key] = (tot[key] || 0) + 1; }

  // ----------------------------------------------------------------- thoughts
  /** Add a thought (code = i18n 'guest.th.<code>'; ref = ride / shop id or item id). */
  function say(g, code, ref) {
    var th = g.th, i;
    ref = ref || 0;
    if (th.length && th[0][0] === code && th[0][1] === ref) { th[0][2] = tickNow; return; }       // still on his mind
    for (i = 0; i < th.length; i++) if (th[i][0] === code && tickNow - th[i][2] < THOUGHT_GAP) return;   // had it today
    for (i = 1; i < th.length; i++) if (th[i][0] === code && th[i][1] === ref) break;
    if (i < th.length) { var old = th.splice(i, 1)[0]; old[2] = tickNow; th.unshift(old); return; }
    th.unshift([code, ref, tickNow]);
    if (th.length > THOUGHTS) th.pop();
  }

  // --------------------------------------------------------------------- looks
  function refreshLook(g) {
    var inv = g.inv, look = g.look, item = 0, col;
    if (inv.umb && rain > 0.05) { item = L.ITEM.UMBRELLA; col = g.id; }
    else if (inv.f) { var it = S.item(inv.f); item = it && it.kind === 'drink' ? L.ITEM.DRINK : L.ITEM.FOOD; col = g.id >> 2; }
    else if (inv.bal) { item = L.ITEM.BALLOON; col = inv.bal - 1; }
    else if ((inv.souvenir || inv.plush) && L.ITEM.SOUVENIR) { item = L.ITEM.SOUVENIR; col = g.id >> 3; }
    else if (inv.map && (g.id & 3) === 0) { item = L.ITEM.MAP; col = 0; }
    look = item ? L.withItem(look, item, col & 7) : L.withItem(look, 0, 0);
    if (inv.hat && ((look >> 12) & 3) !== L.HAT.SUNHAT) look = (look & ~(3 << 12)) | (L.HAT.SUNHAT << 12);
    g.look = look;
  }

  // ------------------------------------------------------------ guest objects
  // V8 gives the objects built alike one hidden class, and the guest code runs fast while its
  // property loads meet one class only. A guest used to get some fields when they were first
  // needed and lose them again (delete), so a park held a few dozen classes of guest and every
  // load of the brain took the slow, megamorphic way (a third of a tick). So a guest has every
  // late field (LATE) from the start, undefined while unset, and they are set and cleared only
  // through put / drop. A save (and G.debug.hash) stays byte for byte what it was: JSON leaves out
  // what is undefined, and Guest.prototype.toJSON writes the late fields after the others in the
  // order they were set (guest.lt, hidden: one letter per field), as an object that gained and
  // lost them one by one listed them.
  var LATE = ['sg', 'ate', 'vd', 'wp', 'wh', 'ph', 'hm', 'lw', 'hl', 'hi', 'ho', 'nx', 'nv', 'ni', 'name'];
  var LATE_CH = Object.create(null);
  for (var li = 0; li < LATE.length; li++) LATE_CH[LATE[li]] = String.fromCharCode(97 + li);
  function Guest() { Object.defineProperty(this, 'lt', { value: '', writable: true }); }
  Object.defineProperty(Guest.prototype, 'toJSON', {
    value: function () {
      var lt = this.lt, i, k;
      for (i = 1; i < lt.length; i++) if (lt.charCodeAt(i) < lt.charCodeAt(i - 1)) break;
      if (i >= lt.length) return this;               // (set in the order of LATE: as the object lists them)
      var out = {}, keys = Object.keys(this);
      for (i = 0; i < keys.length; i++) if (!LATE_CH[keys[i]]) out[keys[i]] = this[keys[i]];
      for (i = 0; i < lt.length; i++) { k = LATE[lt.charCodeAt(i) - 97]; out[k] = this[k]; }
      return out;
    },
  });
  /** Give the guest late field k (LATE) the value v. */
  function put(g, k, v) {
    var lt = g.lt;
    if (lt === undefined) { g[k] = v; return; }      // (a guest kept as he was read, see adopt)
    if (lt.indexOf(LATE_CH[k]) < 0) g.lt = lt + LATE_CH[k];
    g[k] = v;
  }
  /** Clear late field k. */
  function drop(g, k) {
    var lt = g.lt;
    if (lt === undefined) { delete g[k]; return; }
    var i = lt.indexOf(LATE_CH[k]);
    if (i >= 0) g.lt = lt.slice(0, i) + lt.slice(i + 1);
    if (g[k] !== undefined) g[k] = undefined;       // (also when it was set behind put's back: a test)
  }
  /** The late fields, all unset, after the others (by name: see copyFields). */
  function lateFields(g) {
    g.sg = undefined; g.ate = undefined; g.vd = undefined; g.wp = undefined; g.wh = undefined; g.ph = undefined; g.hm = undefined;
    g.lw = undefined; g.hl = undefined; g.hi = undefined; g.ho = undefined; g.nx = undefined; g.nv = undefined; g.ni = undefined;
    g.name = undefined;
  }
  /**
   * The fields of a guest other than the late ones, copied in the order create() makes them (one
   * by one by name: an object given fields through g[key] becomes a slow dictionary in V8).
   */
  function copyFields(g, o) {
    g.id = o.id; g.num = o.num; g.x = o.x; g.y = o.y; g.z = o.z; g.dir = o.dir; g.vx = o.vx; g.vy = o.vy;
    g.n = o.n; g.m = o.m; g.gx = o.gx; g.gy = o.gy; g.zm = o.zm; g.za = o.za; g.ze = o.ze; g.zb = o.zb;
    g.tx = o.tx; g.ty = o.ty; g.tz = o.tz; g.lane = o.lane; g.off = o.off; g.speed = o.speed; g.look = o.look;
    g.s = o.s; g.tg = o.tg; g.it = o.it; g.w = o.w; g.t = o.t; g.tk = o.tk; g.in = o.in; g.cash = o.cash;
    g.c0 = o.c0; g.hap = o.hap; g.en = o.en; g.hun = o.hun; g.thi = o.thi; g.bat = o.bat; g.nau = o.nau;
    g.p0 = o.p0; g.p1 = o.p1; g.tol = o.tol; g.pt = o.pt; g.stay = o.stay; g.t0 = o.t0; g.sp = o.sp;
    g.rd = o.rd; g.nr = o.nr; g.fav = o.fav; g.fs = o.fs; g.kn = o.kn; g.inv = o.inv; g.th = o.th;
    g.lo = o.lo; g.nc = o.nc; g.dg = o.dg; g.ch = o.ch; g.dt = o.dt; g.q = o.q; g.qi = o.qi; g.qv = o.qv;
    g.seat = o.seat; g.lp = o.lp; g.lf = o.lf; g.wm = o.wm; g.wi = o.wi; g.wt = o.wt; g.rs = o.rs;
    return g;
  }
  var FIELDS = Object.keys(copyFields(new Guest(), {}));
  /**
   * A guest read from a save as a Guest that saves the same. One whose fields are not those of
   * create() in its order followed by late ones (a save of an older build) stays as it was read.
   */
  function adopt(o) {
    if (o instanceof Guest) return o;
    var keys = Object.keys(o), lt = '', i, k, n = keys.length;
    while (n > 0 && LATE_CH[keys[n - 1]]) lt = LATE_CH[keys[--n]] + lt;
    if (n !== FIELDS.length) return o;
    for (i = 0; i < n; i++) if (keys[i] !== FIELDS[i]) return o;
    var g = copyFields(new Guest(), o);
    lateFields(g);
    for (i = 0; i < lt.length; i++) { k = LATE[lt.charCodeAt(i) - 97]; g[k] = o[k]; }
    g.lt = lt;
    return g;
  }

  // ----------------------------------------------------------------- lifecycle
  function create() {
    var st = state(), cfg = st.cfg, rng = G.rng, g = new Guest();
    g.id = G.newId(); g.num = ++st.num;
    g = Wk.vary(Wk.init(g), rng);
    g.look = L.random(rng);
    g.s = ST.ARRIVE; g.tg = 0; g.it = ''; g.w = 0; g.t = tickNow; g.tk = 0; g.in = 0;
    g.cash = Math.round((cfg.cashMin + rng.float() * (cfg.cashMax - cfg.cashMin)) / 10) * 10;
    g.c0 = g.cash;
    g.hap = U.clamp(cfg.happiness - 8 + rng.int(21), 5, 100);
    g.en = 70 + rng.int(31);
    g.hun = rng.int(36); g.thi = rng.int(36); g.bat = rng.int(26); g.nau = 0;
    var mid = cfg.intensityMin + rng.float() * (cfg.intensityMax - cfg.intensityMin), half = 1.5 + rng.float() * 2.5;
    g.p0 = q4(Math.max(0, mid - half)); g.p1 = q4(mid + half);
    g.tol = rng.int(4);
    g.pt = 75 + rng.int(61);
    g.stay = cfg.stayMin + rng.int(Math.max(1, cfg.stayMax - cfg.stayMin + 1));
    g.t0 = 0;
    g.sp = [0, 0, 0, 0, 0, 0];
    g.rd = []; g.nr = 0; g.fav = 0; g.fs = 0;
    g.kn = [];
    g.inv = {};
    g.th = [];
    g.lo = 0; g.nc = 0; g.dg = -999; g.ch = 0; g.dt = 0;
    g.q = 0; g.qi = 0; g.qv = 0; g.seat = -1; g.lp = 0;
    g.lf = tickNow; g.wm = 0;
    g.wi = ''; g.wt = NEVER; g.rs = 0;
    lateFields(g);
    return g;
  }
  function add(g) {
    var st = state();
    st.list.push(g);
    byId[g.id] = g;
    st.tot.spawned++;
    return g;
  }
  /** A new guest at a map-edge spawn point, heading for the gate. */
  function spawn() {
    var sps = P.spawnPoints();
    if (!sps.length) return null;
    var sp = sps[G.rng.int(sps.length)], g = create(), mk = MK();
    var v = mk && mk.rollVoucher ? mk.rollVoucher() : null;
    if (v) g.inv.v = v;
    if (!Wk.placeOnPath(g, sp.x, sp.y, sp.z, sp.dir)) return null;
    return add(g);
  }
  function enterPark(g) {
    g.in = 1; g.t0 = tickNow; g.lf = tickNow;
    G.state.park.guests++;
    state().tot.entered++;
    gateTalk(g);
  }
  function outOfPark(g) {
    if (!g.in) return;
    g.in = 0;
    G.state.park.guests = Math.max(0, G.state.park.guests - 1);
    state().tot.left++;
  }
  /** Let go of everything the guest holds in the world: queue place, bench seat. */
  function release(g) {
    if (g.s === ST.QUEUE || g.s === ST.JOIN) { var ride = R.get(g.tg); if (ride) R.leaveQueue(plat(g, ride), g.id); }
    if (g.seat >= 0) { P.stand(g.tx, g.ty, g.tz, g.seat); g.seat = -1; }
  }
  /** Remove the guest from the game. */
  function vanish(g) {
    if (g.s === ST.GONE) return;
    release(g);
    if (g.s === ST.RIDE) { var ride = R.get(g.tg); if (ride && ride.riders) U.remove(ride.riders, g.id); }
    outOfPark(g);
    g.s = ST.GONE;
    delete byId[g.id];
    anyGone = true;
  }
  /** What the guest will tell his friends about the park: 0 (never again) .. 1 (wonderful); a visit that left him as he came is 0.6. */
  function verdict(g) { return U.clamp((g.hap - 25) / 60, 0, 1); }
  /** The guest's verdict goes into the park's word of mouth, once per visit. */
  function passOn(g, score) {
    if (g.wm || !G.park.noteVisit) return;
    g.wm = 1;
    G.park.noteVisit(score);
  }
  /** Part of the entrance ticket goes back to the guest (0..1 of what he paid). */
  function refundEntry(g, share) {
    var back = Math.floor(g.sp[CAT.ENTRY] * share / 10) * 10, tot = state().tot;
    if (back <= 0 || !G.park.refundEntry) return;
    G.park.refundEntry(back);
    g.cash += back; g.sp[CAT.ENTRY] -= back;
    tot.spent -= back; tot.refunded = (tot.refunded || 0) + back;
  }
  function leave(g, why) {
    if (g.s === ST.LEAVE || g.s === ST.GONE) return true;
    if (g.hm) {                              // on his way home by train (lineHome): he has left already, now he walks
      if (g.s === ST.RIDE || g.s === ST.HELD) return true;
      release(g);
      g.s = ST.LEAVE; g.tg = 0; g.w = 0;
      return true;
    }
    release(g);
    if (why) say(g, why);
    var tot = state().tot;
    if (why) tot.why[why] = (tot.why[why] || 0) + 1;
    if (g.in) {
      var score = verdict(g);
      if (g.hap >= 60) tot.content = (tot.content || 0) + 1;      // went home content, whatever sent him
      if (why !== 'closed' && why !== 'lost' && G.park.noteStay) G.park.noteStay(tickNow - g.t0);
      if (why === 'closed') {
        // Sent home before his day was over: the unused part of the ticket goes back, and the
        // less he had of his visit the less good he has to say about the park.
        var used = g.stay > 0 ? U.clamp((tickNow - g.t0) / g.stay, 0, 1) : 1;
        refundEntry(g, 1 - used);
        if (used < 0.9) mood(g, -6);
        score = verdict(g) * used;
      } else if (why === 'lost') score = 0;
      passOn(g, score);
    }
    g.s = ST.LEAVE; g.tg = 0; g.w = 0;
    return true;
  }
  function pay(g, cents, cat) {
    if (!cents) return;
    g.cash -= cents;
    g.sp[cat] += cents;
    state().tot.spent += cents;
  }

  // ------------------------------------------------------------------- rescue
  /**
   * The path under the guest is gone or leads nowhere: walk to the nearest
   * footpath (a leaving guest: to one that leads out), however far over open
   * ground it is. With no walk at all he is stranded.
   */
  function rescue(g) {
    var out = g.s === ST.LEAVE;
    var hop = overGround(g, out);
    g.lo += 2;
    if (!hop && g.in) {                       // nothing near: the long walk, and he says so
      hop = overGround(g, out, ANYWHERE);
      if (hop) say(g, 'lost');
    }
    // (a leaving guest with no way out at all still gets back onto a footpath, where he is found)
    if (!hop && out) hop = overGround(g, false);
    if (hop) hopTo(g, hop); else stranded(g);
  }
  /** One step of a walk found by overGround. */
  function hopTo(g, hop) {
    if (hop.el) Wk.walkTo(g, hop.x + 0.5, hop.y + 0.5, { z: P.heightAt(hop.el, hop.x + 0.5, hop.y + 0.5), onto: { x: hop.x, y: hop.y, z: hop.el.z } });
    else Wk.walkTo(g, hop.x + 0.5, hop.y + 0.5);
  }
  /**
   * No way on foot. Nobody is carried to the gate: the guest stays where he is, lost and wanting
   * to go home, and the player is told (once a month) and can lay a path or pick him up. He looks
   * again every WAIT_OUT ticks. A guest outside the park (on a road that was cut) is simply gone,
   * and so is everybody in a park without a gate.
   */
  function stranded(g) {
    if (!g.in || !P.entrances().length) { vanish(g); return; }
    var st = state(), tot = st.tot, said = st.said || (st.said = {}), day = G.state.clock.days;
    if (g.s !== ST.LEAVE) leave(g, 'lost');
    else if (!g.lw) {
      // Already on his way out when the way was cut: leave() has counted him, the lost walk still has to be.
      say(g, 'lost');
      tot.why.lost = (tot.why.lost || 0) + 1;
      if (G.park.noteVisit) G.park.noteVisit(0);
    }
    put(g, 'lw', 1);
    g.lo = Math.max(g.lo, STUCK);
    g.w = tickNow + WAIT_OUT + (g.id & 31);
    Wk.stop(g);
    if (said.trapped === undefined || day - said.trapped >= 30) {
      said.trapped = day;
      G.news.post({ kind: 'bad', key: 'guest.news.trapped', focus: { kind: 'guest', id: g.id } });
    }
  }
  var FAIR = 0.8;              // an entrance fee up to this share of what the park is worth to him is fair (half: a bargain)
  var ANYWHERE = 120;          // tiles of open ground a guest crosses when nothing nearer leads anywhere
  var WAIT_OUT = 150, STUCK = 12;      // a stranded guest looks for a way again after so many ticks; his lost score meanwhile
  var REACH = 7;               // tiles of open ground a stranded guest will cross
  var OUT_REACH = 12;          // the same for a leaving guest looking for a way round a cut path
  var ON_PATH = 1, ON_GROUND = 4;      // cost of a step: he keeps to the paths unless the grass saves a real detour
  var seen = null, seenNo = 0, bfsD = null, bfsZ = null, bfsFrom = null, buckets = [];
  /**
   * A footpath (no queue line) on tile i that a guest standing at height z can step onto: on his
   * side of the park boundary or, for a guest on his way out (gateToo), the gate itself, the
   * one place where the boundary is crossed.
   */
  function pathOn(i, z, inside, gateToo) {
    var l = M.els[i], W = M.W;
    if (!l) return null;
    var same = M.inParkI(i) === inside;          // (a path over construction-rights land is in the park)
    for (var k = 0; k < l.length; k++) {
      var el = l[k];
      if (el.t !== 'path' || el.kind === 'queue' || (!same && !(gateToo && el.gate))) continue;
      if (Math.abs(P.heightAt(el, i % W + 0.5, ((i / W) | 0) + 0.5) - z) <= P.STEP + 0.75) return el;
    }
    return null;
  }
  /** Height of tile i when a guest coming from height z can walk over it (nothing built, dry, no cliff, same side of the boundary); -1 otherwise. */
  function openGround(i, z, inside) {
    var l = M.els[i], W = M.W, x = i % W, y = (i / W) | 0;
    if ((M.own[i] === C.OWN_OWNED) !== inside || M.waterZ(x, y)) return -1;
    if (l) for (var k = 0; k < l.length; k++) if (l[k].t !== 'path' || l[k].z < z + P.CLEAR) return -1;      // only a bridge overhead is no obstacle
    var h = M.surfaceZ(x + 0.5, y + 0.5);
    return Math.abs(h - z) <= P.STEP ? h : -1;
  }
  /** Does this footpath lead to the way out of the park? */
  function leadsOut(el, x, y) { return N.dist('park.exit', x, y, el.z) >= 0; }
  /**
   * The way back to a footpath for a guest standing off the paths: the next
   * tile of the shortest walk over open ground (never through a ride, scenery,
   * water, up a cliff or across the park boundary), at most REACH tiles long.
   * wayOut: only a footpath that leads to the exit will do. Footpaths that do
   * not (the stretch a leaving guest is cut off on) are walked in preference
   * to the grass, and he crosses up to OUT_REACH tiles of open ground.
   * reach: another limit in tiles (rescue: ANYWHERE, when nothing near leads
   * anywhere). Returns {x, y, el} (el: the footpath stepped onto, else open
   * ground) or null.
   */
  function overGround(g, wayOut, reach) {
    var W = M.W, H = M.H, cx = Math.floor(g.x), cy = Math.floor(g.y);
    if (!M.inBounds(cx, cy)) return null;
    var inside = !!g.in, s = cy * W + cx, el = pathOn(s, g.z, inside, wayOut);
    if (el && (!wayOut || leadsOut(el, cx, cy))) return { x: cx, y: cy, el: el };
    if (!seen || seen.length !== W * H) { seen = new Uint32Array(W * H); bfsD = new Int16Array(W * H); bfsZ = new Float32Array(W * H); bfsFrom = new Int32Array(W * H); seenNo = 0; }
    if (++seenNo > 0xfffffff0) { seen.fill(0); seenNo = 1; }
    // In the air (a bridge was removed): only a deck beside him will do. On a deck the height tests decide.
    var grounded = !!el || Math.abs(g.z - M.surfaceZ(g.x, g.y)) <= P.STEP;
    // Cheapest walk first (Dial's buckets): the last step onto the footpath comes after up to reach - 1 tiles of grass.
    var budget = ((reach || (wayOut ? OUT_REACH : REACH)) - 1) * ON_GROUND + ON_PATH, c, q;
    while (buckets.length <= budget) buckets.push([]);
    for (c = 0; c <= budget; c++) buckets[c].length = 0;
    seen[s] = seenNo; bfsD[s] = 0; bfsZ[s] = g.z; bfsFrom[s] = -1; buckets[0].push(s);
    for (c = 0; c <= budget; c++) {
      var bucket = buckets[c];
      for (q = 0; q < bucket.length; q++) {
        var i = bucket[q];
        if (bfsD[i] !== c) continue;                          // reached more cheaply in the meantime
        var x = i % W, y = (i / W) | 0, z = bfsZ[i], first = bfsFrom[i];
        if (first >= 0) {
          el = pathOn(i, z, inside, wayOut);
          if (el && (!wayOut || leadsOut(el, x, y))) return { x: first % W, y: (first / W) | 0, el: pathOn(first, g.z, inside, wayOut) };
        }
        for (var d = 0; d < 4; d++) {
          var nx = x + DX[d], ny = y + DY[d];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          var j = ny * W + nx, h, cost;
          el = pathOn(j, z, inside, wayOut);
          if (el) { h = P.heightAt(el, nx + 0.5, ny + 0.5); cost = c + ON_PATH; }
          else {
            if (!grounded) continue;
            h = openGround(j, z, inside);
            if (h < 0) continue;
            cost = c + ON_GROUND;
          }
          if (cost > budget || (seen[j] === seenNo && bfsD[j] <= cost)) continue;
          seen[j] = seenNo; bfsD[j] = cost; bfsZ[j] = h; bfsFrom[j] = first < 0 ? j : first;
          buckets[cost].push(j);
        }
      }
    }
    return null;
  }
  /** Is there a footpath behind this gate? */
  function gateLeadsIn(gate) {
    var el = P.at(gate.x, gate.y, gate.z), nb = el ? P.neighbour(gate.x, gate.y, el, gate.dir) : null;
    return !!nb && nb.kind !== 'queue';
  }
  /** Nobody is charged for a park he cannot walk into: the guest goes home, the player is told (once a month). */
  function turnAway(g, gate) {
    var st = state(), said = st.said || (st.said = {}), day = G.state.clock.days;
    if (said.noWayIn === undefined || day - said.noWayIn >= 30) {
      said.noWayIn = day;
      G.news.post({ kind: 'bad', key: 'guest.news.noWayIn', focus: { x: gate.x + 0.5, y: gate.y + 0.5, z: gate.z } });
    }
    st.tot.refused++;
    if (G.park.noteVisit) G.park.noteVisit(0);       // he came for nothing, and says so at home
    leave(g, 'noWayIn');
  }
  // Losing the way. A guest walking to something without a park map may take a wrong turn where
  // footpaths fork (three or more ways on, queue lines not counted), the likelier the more the way
  // winds: by MAZE_ODDS for each time the walk is longer than the distance in tiles (east-west plus
  // north-south) beyond MAZE_WINDING times, MAZE_MAX at most, and not on the last MAZE_NEAR steps.
  // In a park of streets and blocks the walk is as long as that distance and nobody goes astray;
  // in a maze of paths every wrong turn adds MAZE_LOST to his lost score (lost from LOST up), which
  // wears off by 1 per 64 ticks. A signpost he has just passed keeps him right (readSign).
  var MAZE_WINDING = 2, MAZE_ODDS = 0.12, MAZE_MAX = 0.35, MAZE_NEAR = 12, MAZE_LOST = 3;
  /** Does he go astray on this tile, on his way to nav target `key` at tile `to`? (Takes the step when he does.) */
  function astray(g, key, to) {
    if (g.inv.map || !to || (g.sg !== undefined && tickNow - g.sg < SIGN_GUIDE)) return false;
    var s = N.stepFor(key, g.tx, g.ty, g.tz, g.id, false, MAZE_NEAR);
    if (s.dist < MAZE_NEAR || s.exits < 3) return false;
    var p = (s.dist / Math.max(4, Math.abs(to.x - g.tx) + Math.abs(to.y - g.ty)) - MAZE_WINDING) * MAZE_ODDS;
    if (p <= 0 || !G.rng.chance(Math.min(MAZE_MAX, p))) return false;
    if (!Wk.stroll(g, G.rng.next())) return false;
    g.lo += MAZE_LOST;
    if (g.lo >= LOST) say(g, 'lost');
    return true;
  }
  /** Step toward nav target `key` at `to`, checking astray with a single nav lookup. Returns 2 if astray, else Wk.toward result. */
  function walkToward(g, key, to) {
    if (g.inv.map || !to || (g.sg !== undefined && tickNow - g.sg < SIGN_GUIDE)) return Wk.toward(g, key, g.id);
    var s = N.stepFor(key, g.tx, g.ty, g.tz, g.id, false, MAZE_NEAR);
    if (s.dist >= MAZE_NEAR && s.exits >= 3) {
      var p = (s.dist / Math.max(4, Math.abs(to.x - g.tx) + Math.abs(to.y - g.ty)) - MAZE_WINDING) * MAZE_ODDS;
      if (p > 0 && G.rng.chance(Math.min(MAZE_MAX, p)) && Wk.stroll(g, G.rng.next())) {
        g.lo += MAZE_LOST;
        if (g.lo >= LOST) say(g, 'lost');
        return 2;
      }
    }
    return Wk.towardDir(g, s.dir);
  }
  function noRoute(g) {
    if (!Wk.onPath(g)) { g.s = g.s === ST.LEAVE || g.s === ST.ARRIVE ? g.s : ST.WALK; rescue(g); return; }
    g.lo += 2;
    if (g.lo >= LOST) say(g, 'lost');
    g.s = ST.WALK; g.tg = 0;
  }

  // -------------------------------------------------------------------- rides
  /**
   * How much the guest wants to go on a ride now: 0 (no) .. about 2, or FULL when only the line
   * keeps him away. tell: he stands in front of it, and the reason is recorded as a thought.
   * dist: tiles to walk there (choosing from afar). The figures of the ride come from the survey.
   */
  function rate(g, ride, tell, dist, pq, way) {
    var a = facts[ride.id];
    if (!a || !a.rated || !R.canJoin(pq || ride)) return 0;
    var e = a.e, i = a.i, nz = a.nz, v = g.inv.v, id = ride.id;
    var mine = !!(v && v.type === 'rideFree' && v.target === id);
    if (i > g.p1 + 1) { if (tell) say(g, 'intense', id); return 0; }
    if (nz > 4 + g.tol * 1.2 || (g.nau > UNEASY && (i > 3 || nz > 2 + g.tol))) { if (tell) say(g, 'queasy', id); return 0; }
    // (a train or a monorail is no thrill ride that failed: nobody finds it dull for being gentle)
    if (!a.tr && e < g.p0 * 0.5 && i < g.p0 - 1) { if (tell) say(g, 'dull', id); return 0; }
    // The price is judged against what the ride is worth on a fine day (a.dry): a ticket set in
    // sunshine is not refused as too dear when it rains.
    var price = mine ? 0 : a.price, value = a.dry * g.pt / 100 * (0.8 + g.hap / 250);
    if (price > g.cash) { if (tell) { say(g, 'cantAfford', id); g.nc++; } return 0; }
    if (price > value) { if (tell) say(g, 'dear', id); return 0; }
    // Choosing from afar (tell is false) he reckons with the guests already walking there:
    // by the time he arrived the line would be that much longer, or full. On a long walk the
    // ride takes riders on board meanwhile, and he counts on part of that (a.flow).
    var line = ride.queue.length, room = a.room;
    if (pq && pq !== ride) { line = pq.queue.length; room = Math.max(1, R.queueCapacity(pq)); }      // (the queue of the station he stands at)
    if (!tell) {
      var w = way !== undefined ? way : state().way;
      line += (w && w[id]) || 0;
      if (dist > SIGHT) line = Math.max(0, line - (dist - SIGHT) * a.flow);
      if (line >= room) return FULL;
    }
    // How long a line he puts up with: 2.5 to 5 loads of the ride by his mood, BOARD_LINE times that
    // where a board shows the wait. From afar he knows the length of a line he sees or that is
    // posted; of any other he finds out when he stands at its end.
    var rounds = line / a.cap, known = tell || a.board || dist * dist <= a.see2;
    if (!known) rounds = Math.min(rounds, 1);             // (he reckons with an ordinary line)
    else if (rounds > (2.5 + g.hap / 40) * (a.board ? BOARD_LINE : 1)) { if (tell) { say(g, 'queueLong', id); mood(g, -0.5); } return 0; }
    // (a transport ride draws as a sight-seeing trip of its own, TRIP points of excitement at the least)
    var d = 0.35 + (a.tr && e < TRIP ? TRIP : e) / 8, rd = g.rd, times = 0;
    if (i >= g.p0 && i <= g.p1) d += 0.25;
    for (var k = 0; k < rd.length; k++) if (rd[k] === id) times++;
    if (times) d *= times < 16 ? AGAIN_POW[times] : Math.pow(AGAIN, times);
    if (rd.length && rd[rd.length - 1] === id) d *= 0.3;
    d *= 1 - 0.12 * Math.min(4, rounds);
    d *= 1 - 0.4 * Math.min(1, line / room);            // a nearly full line may be full on arrival
    if (price <= value * 0.6) d += 0.1;
    if (rain > 0.1) {
      // Open to the sky it loses, the more so without an umbrella; under a roof it is just the thing.
      var ex = a.ex;
      if (ex > ROOFED) {
        d *= 1 - 0.7 * rain * ex * (g.inv.umb ? 0.6 : 1);
        if (tell && ex > 0.6 && rain > 0.4 && d < 0.4) say(g, 'wetRide', id);
      } else d *= 1 + DRY_DRAW * rain * (1 - ex) * (g.inv.umb ? 0.5 : 1);
    }
    if (id === adRide) d *= 1.4;
    if (mine) d *= 1.7;
    return d;
  }
  var BOARD_LINE = 1.5, BOARD_WAIT = 1.3;      // a queue-time board: how much longer a line he joins, and how much longer he waits in it
  var ROOFED = 0.4, DRY_DRAW = 0.9;    // exposure up to which a ride counts as under cover; what rain adds to its draw
  var AGAIN = 0.7;             // how much less a ride draws each time the guest has been on it
  var AGAIN_POW = [];
  for (var ai = 0; ai < 16; ai++) AGAIN_POW[ai] = Math.pow(AGAIN, ai);
  var PICKY = 0.42, ITCH = 0.2;        // how good a ride must look to be worth the walk; how far boredom lowers that
  var FULL = -1;               // rate(): he would go, but the line will be full when he gets there
  // A ride is seen from SIGHT tiles, a bigger one from farther: SEE_E tiles more for each point of
  // excitement, SEE_H for each height unit, SEE_MAX at most. Beyond that a guest goes by what he
  // knows (guest.kn, or everything with a park map). FAR tiles of walking cost one point of desire.
  var SIGHT = 16, SEE_E = 2, SEE_H = 0.25, SEE_MAX = 44, FAR = 80;
  var KNOWN = 6;               // rides a guest keeps in mind
  var GATE_BEST = 3, GATE_ANY = 2;     // rides he has heard of before he comes: the best for his taste, and any others
  var RIDE_TALK = 0.5;         // chance that a ride leaves him knowing of the best ride he has not been on
  var HEAR = 220;              // ticks without a ride after which a guest who sees nothing to go on asks around
  var PACE = 40;               // ticks of walking per tile of distance (paths wind)
  var COUNT_ON = 0.6;          // part of what a ride boards while he walks there that he counts on
  /** Guests walking to this ride right now (counted every 32 ticks and as they set off). */
  function onWay(id) { var w = state().way; return (w && w[id]) || 0; }
  function headFor(g, ride, via, qi, qo) {
    // via: the transport line he takes to get there; he walks to its station first and remembers where he
    // was going (g.nx) and by which line (g.nv). Any other choice forgets an older journey.
    if (via) takeLine(g, via, qi, qo, ride.id, '');
    else {
      if (g.nx) { drop(g, 'nx'); drop(g, 'nv'); drop(g, 'ni'); }
      // A line with huts at several stations, taken for the trip itself: he boards at the nearest.
      var a = facts[ride.id], tp = a && a.tp, q = ride;
      if (tp && tp.ins.length > 1) {
        for (var k = 0, bd = 1e9; k < tp.ins.length; k++) { var d = Math.abs(tp.ins[k].x - g.x) + Math.abs(tp.ins[k].y - g.y); if (d < bd) { bd = d; q = tp.ins[k].q; } }
      }
      goBoard(g, ride, q, null);
    }
  }
  /** Walk to platform q of a ride (the ride itself or one of its halts) to board there; qo: where he gets off (null: wherever the ride puts him). */
  function goBoard(g, ride, q, qo) {
    var st = state(), w = st.way || (st.way = {});
    if (q && q !== ride) put(g, 'hi', q.id); else if (g.hi) drop(g, 'hi');
    if (qo) put(g, 'ho', qo.id); else if (g.ho) drop(g, 'ho');
    g.s = ST.GORIDE; g.tg = ride.id; g.t = tickNow;
    w[q ? q.id : ride.id] = (w[q ? q.id : ride.id] || 0) + 1;
  }
  /**
   * Take a line (hopFor's answer: its ride, the platform to board at and the one to get off at) to
   * a goal: a ride or a stall (its id; item: what he wants to buy there) or the way home (HOME).
   */
  function takeLine(g, line, qi, qo, goal, item) {
    put(g, 'nx', goal); put(g, 'nv', line.id);
    if (item) put(g, 'ni', item); else if (g.ni) drop(g, 'ni');
    goBoard(g, line, qi, qo);
  }
  var HOME = -1;               // g.nx of a guest who takes a line to the park gate
  /** The platform he walks to, queues at or boards from: the halt he chose (g.hi) while it stands, else the ride itself. */
  function plat(g, ride) { return g.hi ? R.platform(ride, g.hi) || ride : ride; }
  /** What a tile of walking takes off his wish to go on a ride: FAR tiles cost a point, and tired legs count them double and more. */
  function stepCost(g) { return (g.en < FRESH ? 1 + (FRESH - g.en) / 25 : 1) / FAR; }
  var FRESH = 42;              // energy from which a long walk is no matter
  /** Would he go on a ride with these ratings at all (the tests of rate() that need no look at the ride)? */
  function suits(g, a) {
    return a.i <= g.p1 + 1 && a.nz <= 4 + g.tol * 1.2 && (a.tr || !(a.e < g.p0 * 0.5 && a.i < g.p0 - 1));
  }
  /** The guest now knows of this ride. He keeps KNOWN in mind: one he has been on (or that is gone) makes room first, else the oldest. */
  function learn(g, id) {
    var kn = g.kn, k;
    if (kn.indexOf(id) >= 0) return false;
    if (kn.length >= KNOWN) {
      for (k = 0; k < kn.length; k++) if (g.rd.indexOf(kn[k]) >= 0 || !facts[kn[k]]) break;
      kn.splice(k < kn.length ? k : 0, 1);
    }
    kn.push(id);
    return true;
  }
  /** What everybody has heard before he comes: the park's best rides for his taste, and a couple of others. */
  function gateTalk(g) {
    var n = 0, k;
    for (k = 0; k < talk.length && n < GATE_BEST; k++) if (suits(g, talk[k])) { learn(g, talk[k].ride.id); n++; }
    for (k = 0; k < GATE_ANY && attr.length > GATE_BEST; k++) learn(g, attr[G.rng.int(attr.length)].ride.id);
  }
  /**
   * Nothing he can see is worth going on: he asks around and sets out for the most talked-about
   * ride that is new to him, suits him and has room in its line, however far it is.
   */
  function hearOf(g) {
    var step = stepCost(g), way = state().way;
    for (var k = 0; k < talk.length; k++) {
      var a = talk[k], ride = a.ride, id = ride.id;
      if (g.rd.indexOf(id) >= 0 || !suits(g, a)) continue;
      var dx = a.x - g.x, dy = a.y - g.y, d2 = dx * dx + dy * dy;
      if (d2 <= a.see2 || g.kn.indexOf(id) >= 0) continue;         // seen or known, and passed over just now
      var far = Math.sqrt(d2);
      var line = far > HOP_MIN && lines.length ? hopFor(g, a.qx, a.qy, far, id, way) : null;
      if (rate(g, ride, false, far, null, way) - (line ? hopLeft : far) * step <= PICKY - ITCH || N.dist(a.navKey, g.tx, g.ty, g.tz) < 0) continue;
      learn(g, id);
      say(g, 'heard', id);
      R.noteInterest(ride, true);
      if (line && N.dist(hopInKey, g.tx, g.ty, g.tz) >= 0) headFor(g, ride, line.ride, hopIn, hopOut); else headFor(g, ride);
      return true;
    }
    return false;
  }
  // ---------------------------------------------------------------- transport
  // A transport ride whose stations stand apart (survey: `lines`, facts with `tp`: the entrances and
  // the exits of all its stations, and what a trip between each pair takes) carries guests across
  // the park. One whose goal (a ride, a stall, the gate when he goes home) is more than HOP_MIN tiles
  // away weighs the walk against the trip, both in tiles of walking (PACE ticks each): the walk to an
  // entrance within HOP_NEAR tiles of him, the wait for a train and the ride (G.trains.tripTicks, by
  // the way the trains run), and the walk from an exit within HOP_OFF tiles of the goal. He takes the
  // line when that is less than HOP_WORTH of the walk. (The rule used to be a threshold: goals more
  // than 28 tiles away, the two walks under half the way. The middle station of a line whose stations
  // lie 23 tiles apart was used by nobody, and a slow train was as good as a fast one.) He boards as
  // any rider does (the line's price, the queue of that station and the seats count), gets off at the
  // station he chose (handler.destOf) and walks on (afterRide). The fare is paid on boarding: once a trip.
  var TRIP = 3.2;
  var HOP_MIN = 12, HOP_NEAR = 16, HOP_OFF = 24, HOP_WORTH = 0.9, LINE_MIN = 14;     // tiles
  var HOP_EASE = 0.3;
  var lines = [], hopLeft = 0, hopIn = null, hopInKey = '', hopOut = null;
  function hopFor(g, tx, ty, far, target, way) {
    var best = null, bd = far * HOP_WORTH, gx = g.x, gy = g.y, w = way !== undefined ? way : state().way;
    for (var i = 0; i < lines.length; i++) {
      var a = lines[i], p = a.tp, ride = a.ride, ins = p.ins, outs = p.outs, k, j;
      if (ride.id === target || ride.broken || ride.status !== 'open') continue;
      // (what any rider would ask: the ticket)
      if (a.price > g.cash || a.price > a.dry * g.pt / 100 * (0.8 + g.hap / 250)) continue;
      for (k = 0; k < ins.length; k++) {
        var qi = ins[k], d0 = Math.abs(qi.x - gx) + Math.abs(qi.y - gy);
        if (d0 > HOP_NEAR || d0 >= bd) continue;
        for (j = 0; j < outs.length; j++) {
          var qo = outs[j], d = d0 + Math.abs(qo.x - tx) + Math.abs(qo.y - ty) + qi.trip[j];
          if (d - d0 - qi.trip[j] > HOP_OFF || d >= bd) continue;
          if (qi.q.queue.length + ((w && w[qi.q.id]) || 0) >= qi.room) break;       // (and a place in the line)
          bd = d; best = a; hopIn = qi.q; hopInKey = qi.navKey; hopOut = qo.q;
        }
      }
    }
    hopLeft = bd;
    return best;
  }
  /**
   * Going home from the far end of the park: the line that has a station near him and one near the
   * gate, if he has the fare. Asked once, when he sets out (g.hm marks a guest who has left and may
   * be anywhere on that journey: whatever interrupts it, he goes on leaving on foot).
   */
  function lineHome(g) {
    put(g, 'hm', 1);
    var gate = P.entrances()[0];
    if (!gate || !lines.length || g.nau > UNEASY) return false;
    var far = Math.abs(gate.x + 0.5 - g.x) + Math.abs(gate.y + 0.5 - g.y);
    if (far <= HOP_MIN) return false;
    var line = hopFor(g, gate.x + 0.5, gate.y + 0.5, far, 0);
    if (!line || N.dist(hopInKey, g.tx, g.ty, g.tz) < 0) return false;
    say(g, 'hopHome', line.ride.id);
    takeLine(g, line.ride, hopIn, hopOut, HOME, '');
    return true;
  }

  /** Look around (and think of the rides he knows of, or at the park map) for a ride worth the walk. */
  function pickRide(g) {
    if (g.nau > 45 || !attr.length) return false;
    var ad = adRide, v = g.inv.v, way = state().way;
    // The longer since the last ride, the less choosy: after BORED ticks nearly anything he would go on at all will do.
    var map = !!g.inv.map, kn = g.kn, idle = tickNow - g.lf, rng = G.rng;
    var best = null, bestKey = '', bs = PICKY - ITCH * Math.min(1, idle / BORED), next = null, ns = bs, full = 0, step = stepCost(g);
    var wet = rain > 0.15 && !g.inv.umb, dry = false;       // caught in the rain: anybody can tell him where there is a roof
    var via = null, vi = null, viKey = '', vo = null;
    // A stomach that has not settled keeps him where he is: he sets out for nothing beyond SIGHT. (He
    // used to walk the length of the park to a gentle ride, away from the ride next door that he
    // would have gone on five minutes later.)
    var near2 = g.nau > UNEASY ? SIGHT * SIGHT : Infinity;
    for (var k = 0; k < attr.length; k++) {
      var a = attr[k], ride = a.ride, dx = a.x - g.x, dy = a.y - g.y, d2 = dx * dx + dy * dy, seen = d2 <= a.see2, roof = false;
      if (d2 > near2) continue;
      if (!seen && !map && ride.id !== ad && !(v && v.target === ride.id) && kn.indexOf(ride.id) < 0) {
        if (!wet || a.ex > ROOFED) continue;
        roof = true;
      }
      // Looking round for something to go on and finding it out of order is a let-down every time.
      if (ride.broken && d2 <= SIGHT * SIGHT && tickNow - g.dg > DISGUST) { g.dg = tickNow; mood(g, -1); say(g, 'rideBroke', ride.id); }
      var far = Math.sqrt(d2), d = rate(g, ride, false, far, null, way), line = null;
      if (d <= 0) { if (d === FULL && seen) full++; continue; }
      // A long way off, with a station near him and another near the ride: the walk is those two short ones.
      if (far > HOP_MIN && lines.length && (line = hopFor(g, a.qx, a.qy, far, ride.id, way))) far = hopLeft;
      d = d * (0.75 + 0.5 * rng.float()) - far * step;
      if (d > bs) { next = best; ns = bs; bs = d; best = ride; bestKey = a.navKey; dry = roof; via = line; vi = hopIn; viKey = hopInKey; vo = hopOut; } else if (d > ns) { ns = d; next = ride; }
    }
    if (best && N.dist(bestKey, g.tx, g.ty, g.tz) >= 0) {
      R.noteInterest(best, true);
      if (best.id === ad) say(g, 'advert', best.id);
      else if (dry) say(g, 'shelter', best.id);
      if (next && g.rd.indexOf(next.id) < 0) learn(g, next.id);      // "and that one afterwards"
      if (via && N.dist(viKey, g.tx, g.ty, g.tz) >= 0) { say(g, 'hop', via.ride.id); headFor(g, best, via.ride, vi, vo); }
      else headFor(g, best);
      return true;
    }
    // Nothing here for him (now and then he says what he misses). Where the lines are full he looks
    // elsewhere at once, otherwise after a while; in a big park a map is the first thing he thinks of.
    if (!full && ((g.id + (tickNow >> 6)) & 3) === 1) missing(g);
    if (map || (!full && idle < HEAR) || g.nau > UNEASY) return false;
    if (attr.length > MAP_PARK && g.cash >= 200 && seek(g, 'map', 1.5) === 1) return true;
    return hearOf(g);
  }
  var SCARY = 5;               // intensity from which a ride he loved was a scary sort of fun
  var VIEW_H = 24;             // height (zu) from which a gentle ride is a ride with a view
  var SHORT_RIDE = 200;        // ticks on board (boarding included) under which a so-so ride was over too soon
  var MAP_PARK = 8;            // rides from which on a park is big enough to want a map for
  // What a guest who finds nothing to go on misses (thoughts only): hardly any rides open (fewer than
  // FEW_RIDES), every ride too wild or too tame for him, no roller coaster for a guest whose taste
  // reaches COASTER_TASTE, or he has been on everything (after NOTHING_NEW rides).
  var FEW_RIDES = 2, COASTER_TASTE = 6, NOTHING_NEW = 3;
  function missing(g) {
    if (attr.length < FEW_RIDES) { say(g, 'fewRides'); return; }
    var n = 0, wild = 0, tame = 0, coaster = false;
    for (var k = 0; k < attr.length; k++) {
      var a = attr[k];
      if (a.co) coaster = true;
      if (a.tr || !a.rated) continue;
      n++;
      if (a.i > g.p1 + 1) wild++;
      else if (a.e < g.p0 * 0.5 && a.i < g.p0 - 1) tame++;
    }
    if (n && wild === n) say(g, 'wantGentle');
    else if (n && tame === n) say(g, 'wantThrill');
    else if (!coaster && g.p1 >= COASTER_TASTE) say(g, 'wantCoaster');
    else if (g.nr >= NOTHING_NEW && seenAll(g)) say(g, 'nothingNew');
  }
  function afterRide(g, ride, info) {
    var rt = info.ratings || ride.ratings || { excitement: 3, intensity: 3, nausea: 1 };
    var e = rt.excitement, i = rt.intensity, joy = 1.5 + e * 1.6;
    if (i > g.p1) joy -= (i - g.p1) * 3; else if (i >= g.p0) joy += 2;
    var value = (facts[ride.id] ? facts[ride.id].dry : R.rideValue(ride)) * g.pt / 100;
    if (g.lp <= value * 0.5) { joy += 2; if (g.lp > 0) say(g, 'value', ride.id); }
    // What the ride does to the stomach: worse for the less hardened, and worse on a full one.
    var fed = g.ate ? Math.max(0, 1 - (tickNow - g.ate) / DIGEST) : 0;
    var queasy = Math.max(0, rt.nausea * NAU_RIDE - g.tol * NAU_TOL - NAU_FREE) * (1 + FED * fed);
    g.nau = need(g.nau, q4(queasy));
    joy -= queasy * 0.1;
    mood(g, q4(joy));
    g.en = need(g.en, -q4(2 + i * 0.5));
    var sat = U.clamp(0.3 + joy / 20, 0, 1);
    R.noteSatisfaction(ride, sat);
    if (queasy > 25) say(g, 'sickRide', ride.id);
    else if (joy > 9) say(g, i >= SCARY ? 'scaryFun' : 'great', ride.id);
    else if (joy < 1) say(g, 'poor', ride.id);
    else if (i < 3 && ((R.def(ride) || {}).height || 0) >= VIEW_H) say(g, 'rideView', ride.id);
    else if (joy < 4 && tickNow - g.t < SHORT_RIDE) say(g, 'rideShort', ride.id);
    // A great ride leaves some guests wanting something to take home (needs() and impulse() act on it).
    if (joy > 9 && queasy <= 25 && !g.inv.plush && G.rng.chance(PLUSH_WISH)) put(g, 'wp', tickNow);
    else if (joy > TREAT_JOY && g.nau < UNEASY && treats.length && !g.wi && tickNow - g.wt >= TREAT_REST && G.rng.chance(TREAT_RIDE)) fancy(g, 'sweet');
    // (a balloon does not survive a wild ride: it is gone, and he may come to want another)
    if (g.inv.bal && i >= BALLOON_RIDE && G.rng.chance(BALLOON_GONE)) { delete g.inv.bal; refreshLook(g); mood(g, -1); say(g, 'balloonGone', ride.id); }
    if (g.ph === ride.id) buyPhoto(g, ride, e);
    drop(g, 'ph');
    g.rd.push(ride.id);
    if (g.rd.length > RIDES_KEPT) g.rd.shift();
    g.nr++;
    g.lf = tickNow;
    count('rides');
    if (!g.fav || sat >= g.fs || !R.get(g.fav)) { g.fav = ride.id; g.fs = q4(sat); }
    // Riders talk: now and then he comes off knowing of the most talked-about ride he has not been on
    // (one that suits him), wherever in the park it is. The longer he stays, the more of the park he knows.
    if (G.rng.chance(RIDE_TALK)) {
      for (var k = 0; k < talk.length; k++) {
        var ta = talk[k], tid = ta.ride.id;
        if (tid !== ride.id && g.rd.indexOf(tid) < 0 && suits(g, ta)) { learn(g, tid); break; }
      }
    }
    // Off the train where he wanted to be: on to the ride he took it for, if it still suits him.
    if (g.nx) {
      var home = g.nx === HOME, item = g.ni, goal = g.nv === ride.id && !home ? R.get(g.nx) : null, fa = goal ? facts[goal.id] : null;
      drop(g, 'nx'); drop(g, 'nv'); drop(g, 'ni');
      if (home) { count('hops'); count('hopsHome'); g.s = ST.LEAVE; g.tg = 0; g.w = 0; }
      else if (fa && g.nau <= 45 && rate(g, goal, false, Math.abs(fa.x - g.x) + Math.abs(fa.y - g.y)) > 0 && N.dist(fa.navKey, g.tx, g.ty, g.tz) >= 0) {
        count('hops');
        headFor(g, goal);
      } else if (goal && item && !R.isAttraction(goal) && S.canSell(goal, item) && N.dist(shopNavKey(goal.id), g.tx, g.ty, g.tz) >= 0) {
        count('hops');
        g.s = ST.GOSHOP; g.tg = goal.id; g.it = item; g.t = tickNow;
      }
    }
  }

  // ------------------------------------------------------- on-ride photos, souvenirs
  // A camera on the track (the track module's `ridePhoto` event) takes the riders of a passing train;
  // the picture is offered at the exit. The chance to buy follows the ride's excitement and what
  // the guest has left to spend; the money is the ride's income (no stock cost), the picture an item
  // he carries (inv.photo), and he says so.
  var PHOTO_PRICE = 250, PHOTO_BASE = 0.04, PHOTO_E = 0.05, PHOTO_MAX = 0.5, PHOTO_PURSE = 12;
  var PLUSH_WISH = 0.5, WISH = 900;      // chance that a great ride makes a guest want a plush toy; ticks the wish lasts
  var TEE = 0.05, TEE_WARM = 0.05, KEEPSAKE = 0.06;      // chance a cheerful guest passing the stall buys a T-shirt (more on a warm day), a souvenir
  var WARM = 19;               // degrees from which a day is ice-cream weather (fully so ten degrees above)
  var SUN_TEMP = 18, HAT_SUN = 0.35;     // sunny and at least this warm: hats sell (impulse HAT_SUN, and guests go looking)
  // Treats (items with `treat`: ice cream, candy floss, popcorn; the balloon). Nobody needs one, so a
  // guest comes to WANT one and walks to the stall, as he does for a plush toy: something sweet
  // after a ride he liked (TREAT_RIDE) or, in a good mood with cash to spare, now and then while he
  // strolls (TREAT_IDLE a plan, ice cream ICE_WARM more on a warm dry day); a
  // balloon in a very good mood (BALLOON a plan, CHILD times that for a child). The wish (guest.wi,
  // guest.wt) lasts TREAT_WISH ticks, is one at a time, and is let go when the thing is too dear.
  var TREAT_JOY = 5, TREAT_RIDE = 0.9, TREAT_IDLE = 0.45, ICE_WARM = 0.1, BALLOON = 0.2, CHILD = 3;
  var TREAT_WISH = 2400;       // ticks a wish for a treat lasts (he may be in a queue line when it comes)
  var TREAT_WALK = 24;         // path tiles he walks for one; farther off the wish waits until a stall is near
  var TREAT_REST = 700;        // ticks after a treat (or a wish let go) before the mood asks for the next
  var BALLOON_RIDE = 4.5, BALLOON_GONE = 0.6;          // intensity from which a ride may cost him his balloon, and the chance
  var TREAT_HAP = 50, BALLOON_HAP = 55, SPARE = 4;     // moods from which he treats himself; times the price he must have in his pocket
  /**
   * The guest takes a fancy to a treat of this sort that is on sale. Among sweets the odds follow the
   * day and the guest: ice cream up to four times likelier when it is warm, candy floss the
   * favourite otherwise and twice that for a child.
   */
  function fancy(g, sort) {
    var pick = '', sum = 0, rng = G.rng;
    for (var k = 0; k < treats.length; k++) {
      var it = treats[k];
      if (it.treat !== sort || g.cash < SPARE * it.defaultPrice) continue;
      var w = it.weather === 'hot' ? 1.7 + 3 * warm : it.id === 'candyfloss' ? (((g.look >> 25) & 1) ? 4 : 2) : 1;
      sum += w;
      if (rng.float() * sum < w) pick = it.id;
    }
    if (!pick) return false;
    g.wi = pick; g.wt = tickNow;
    say(g, 'fancy', pick);
    return true;
  }
  /** While he strolls: does the mood ask for a treat? */
  function whim(g) {
    if (g.hap < TREAT_HAP || !treats.length) return;
    var rng = G.rng, r = rng.float();
    if (r < BALLOON * (((g.look >> 25) & 1) ? CHILD : 1)) { if (!g.inv.bal && g.hap >= BALLOON_HAP) fancy(g, 'toy'); return; }
    if (g.hun > 8 && g.nau < UNEASY && tickNow - g.wt >= TREAT_REST && r > 1 - TREAT_IDLE - ICE_WARM * warm) fancy(g, 'sweet');
  }
  function photoChance(g, e) {
    if (g.cash < PHOTO_PRICE) return 0;
    return U.clamp(PHOTO_BASE + PHOTO_E * e, 0, PHOTO_MAX) * Math.min(1, g.cash / (PHOTO_PRICE * PHOTO_PURSE));
  }
  function buyPhoto(g, ride, e) {
    if (!G.rng.chance(photoChance(g, e))) return false;
    pay(g, PHOTO_PRICE, CAT.SOUVENIR);
    R.bookSale(ride, PHOTO_PRICE, 0);
    ride.st.ph = (ride.st.ph | 0) + 1;
    g.inv.photo = (g.inv.photo | 0) + 1;
    mood(g, 3);
    say(g, 'photo', ride.id);
    count('photos');
    return true;
  }
  G.events.on('ridePhoto', function (ride, info) {
    if (!active() || !info || !info.guests) return;
    for (var i = 0; i < info.guests.length; i++) {
      var g = byId[info.guests[i]];
      if (g && g.s === ST.RIDE) put(g, 'ph', ride.id);
    }
  });

  /** No ride, no fare: the last ticket goes back to the guest and off the ride's books. */
  function refundRide(g, ride) {
    var back = g.lp;
    if (!(back > 0)) return;
    g.lp = 0;
    g.cash += back; g.sp[CAT.RIDES] -= back;
    state().tot.spent -= back;
    R.bookSale(ride, -back, -1);
  }
  var DOORS = { doorsShut: 1, doorsOpen: 1 };      // breakdown kinds that are the doors' fault (contract "Breakdown kinds")
  var handler = {
    onBoard: function (id, ride, price) {
      var g = byId[id];
      tickNow = G.state.clock.tick;
      if (!g) return true;                    // not one of ours (a script's stand-in): as if no handler were installed
      if (g.s !== ST.QUEUE) return false;
      var mk = MK(), v = g.inv.v, cost = mk && v ? mk.ridePrice(ride.id, price, v) : price;
      if (cost > g.cash) {
        say(g, 'cantAfford', ride.id);
        g.nc++;
        g.s = ST.UNQ;
        return false;
      }
      if (v && cost !== price && mk.voucherUsedBy(v, 'ride', ride.id)) delete g.inv.v;
      pay(g, cost, CAT.RIDES);
      g.lp = cost;
      g.s = ST.RIDE; g.t = tickNow;
      Wk.stop(g);
      return cost;
    },
    onExit: function (id, ride, info) {
      var g = byId[id];
      if (!g) return;
      tickNow = G.state.clock.tick;
      var ok = info.connected && Wk.placeOnPath(g, Math.floor(info.x), Math.floor(info.y), info.z, info.dir);
      if (!ok) Wk.placeFree(g, info.x, info.y);
      g.s = ST.WALK; g.tk = tickNow + 20; g.w = 0;
      if (info.reason === 'done') { afterRide(g, ride, info); return; }
      // Let off without the ride he paid for (it was closed, broke down, was pulled down): the fare goes back.
      var shut = info.reason === 'closed' || info.reason === 'demolished';
      drop(g, 'ph');
      refundRide(g, ride);
      mood(g, shut ? -2 : -4);
      say(g, shut ? 'rideShut' : ride.broken && DOORS[ride.broken.kind] ? 'rideDoors' : 'rideBroke', ride.id);
    },
    onKick: function (id, ride, reason) {
      var g = byId[id];
      tickNow = G.state.clock.tick;
      if (!g || (g.s !== ST.QUEUE && g.s !== ST.JOIN)) return;
      g.s = ST.UNQ;
      if (reason !== 'queueShort') { mood(g, -1.5); say(g, 'rideShut', ride.id); }
    },
    isReady: function (id) {
      var g = byId[id];
      return !g || g.s !== ST.QUEUE || (g.q === 0 && g.n < 12);
    },
    /** Where a rider of a line with several exits wants off: the platform he chose (0: wherever the line puts him). */
    destOf: function (id) {
      var g = byId[id];
      return g && g.ho ? g.ho : 0;
    },
  };
  /** True while this module is the one serving the rides (a test may install its own guests). */
  function active() { return R.guestHandler() === handler; }

  function queueStep(g) {
    var ride = R.get(g.tg);
    if (!ride) { g.s = ST.UNQ; return; }
    if (Wk.step(g) === 0) return;
    if (g.hi) ride = plat(g, ride);          // (the queue he stands in: of the ride or of one of its halts)
    if (g.qv !== ride.qv) {
      g.qv = ride.qv;
      g.qi = R.queueIndex(ride, g.id);
      if (g.qi < 0) { g.s = ST.UNQ; return; }
    }
    if (g.q > g.qi) {
      g.q = Math.max(g.qi, g.q - 4);
      var slot = R.queueSlot(ride, g.q);
      if (!slot) return;
      var tx = Math.floor(slot.x), ty = Math.floor(slot.y), el = P.at(tx, ty, slot.z), j = ((g.id * 37) & 15) - 8;
      Wk.walkTo(g, slot.x + j * 0.008, slot.y - j * 0.008, el ? { z: slot.z, onto: { x: tx, y: ty, z: el.z } } : { z: slot.z, keep: true });
    }
  }

  // -------------------------------------------------------------------- shops
  function itemPrice(g, shop, id) {
    var p = S.priceOf(shop, id), mk = MK(), v = g.inv.v;
    return mk && v ? mk.itemPrice(id, p, v) : p;
  }
  /** What one of these is worth to this guest (a service is worth a little even though it has no shelf price). */
  function worth(g, it) {
    return Math.max(S.itemValue(it.id), it.kind === 'service' ? 60 : 0) * g.pt / 100;
  }
  function applyEffects(g, ef, mooded) {
    if (!ef) return;
    if (ef.hunger) g.hun = need(g.hun, ef.hunger);
    if (ef.thirst) g.thi = need(g.thi, ef.thirst);
    if (ef.bathroom) g.bat = need(g.bat, ef.bathroom);
    if (ef.nausea) g.nau = need(g.nau, ef.nausea);
    if (ef.energy) g.en = need(g.en, ef.energy);
    if (ef.happiness && !mooded) mood(g, ef.happiness);
  }
  /**
   * Find a shop for an item id or item kind and walk there. urgency scales
   * what the guest is willing to pay. Returns 1 going, 0 nothing in reach,
   * -1 only too dear. reach: the farthest he walks for it, in path tiles (else 48, or anywhere with a map).
   */
  function seek(g, what, urgency, reach) {
    var shops = S.selling(what), best = null, bestItem = '', bs = 1e9, dear = '', poor = false;
    var far = reach || (g.inv.map ? 500 : 48), lvl = what === 'food' ? g.hun : what === 'drink' ? g.thi : 0;
    var via = null, vi = null, vo = null, hop = false;
    for (var k = 0; k < shops.length; k++) {
      var shop = shops[k], d = N.dist(shopNavKey(shop.id), g.tx, g.ty, g.tz), line = null;
      if (d < 0) continue;
      // A long way off, with a station near him and another near the stall: the walk is those two short ones.
      if (d > HOP_MIN && lines.length) {
        var m = Math.abs(shop.x + 0.5 - g.x) + Math.abs(shop.y + 0.5 - g.y);
        if (m > HOP_MIN && (line = hopFor(g, shop.x + 0.5, shop.y + 0.5, m, 0)) && N.dist(hopInKey, g.tx, g.ty, g.tz) >= 0) d = hopLeft; else line = null;
      }
      if (d > far) continue;
      var its = S.itemsOf(shop);
      for (var j = 0; j < its.length; j++) {
        var id = its[j], it = S.item(id);
        if (!it || (id !== what && it.kind !== what)) continue;
        var price = itemPrice(g, shop, id);
        if (price > g.cash) { poor = true; continue; }
        if (price > worth(g, it) * urgency) { dear = id; continue; }
        var sc = d + price / 30;
        if (lvl) {
          // Hungry or thirsty: what counts is how much of it the thing takes away for the walk and
          // the money. A snack is for the guest who is passing, not for the one who is starving.
          var ef = it.effects || {}, relief = Math.min(lvl - 15, -(what === 'food' ? ef.hunger : ef.thirst) || 0);
          sc = (d + 8 + price / 40) / Math.max(4, relief);
        }
        if (sc < bs) { bs = sc; best = shop; bestItem = id; hop = !!line; if (line) { via = line; vi = hopIn; vo = hopOut; } }
      }
    }
    if (best && hop) { say(g, 'hop', via.ride.id); takeLine(g, via.ride, vi, vo, best.id, bestItem); return 1; }
    if (best) { g.s = ST.GOSHOP; g.tg = best.id; g.it = bestItem; g.t = tickNow; return 1; }
    if (dear) { say(g, 'itemDear', dear); return -1; }
    if (poor) { g.nc++; say(g, 'broke'); return -1; }
    return 0;
  }
  function buy(g, shop, id) {
    var price = itemPrice(g, shop, id), mk = MK(), v = g.inv.v;
    if (price > g.cash) { g.nc++; say(g, 'broke'); return false; }
    var sale = S.sell(shop, id, g.id, price);
    if (!sale.ok) return false;
    var it = sale.item, ef = sale.effects || {}, inv = g.inv, value = S.itemValue(id);
    if (v && mk && mk.voucherUsedBy(v, 'item', id)) delete inv.v;
    pay(g, sale.price, it.kind === 'food' ? CAT.FOOD : it.kind === 'drink' ? CAT.DRINK : it.kind === 'souvenir' ? CAT.SOUVENIR : CAT.OTHER);
    if (sale.price > 0 && sale.price <= value * 0.55) { say(g, 'itemCheap', id); mood(g, 0.5); }
    else if (sale.price > value * 1.3) say(g, 'itemPricey', id);
    g.dir = U.opp(shop.dir);
    g.s = ST.BUY; g.w = tickNow + 24; g.tg = shop.id; g.it = id;
    if (it.kind === 'food' || it.kind === 'drink') {
      inv.f = id; inv.ft = sale.time || 100;
      if (it.kind === 'food' && !it.treat) put(g, 'ate', tickNow);      // (a sweet is no meal)
      if (ef.happiness) mood(g, ef.happiness);
    } else if (it.kind === 'service') {
      if (ef.cash) { g.cash += ef.cash; g.c0 += ef.cash; g.nc = 0; g.w = tickNow + (sale.time || 60); }
      else { g.s = ef.bathroom < 0 ? ST.TOILET : ST.AID; g.w = tickNow + (sale.time || 120); Wk.stop(g); }
    } else {
      var c = sale.carry;
      if (c === 'balloon') inv.bal = 1 + (g.id & 7);
      else if (c === 'umbrella') inv.umb = 1;
      else if (c === 'map') { inv.map = 1; g.lo = 0; say(g, 'gotMap'); }
      else if (c === 'hat') inv.hat = 1;
      else if (c) inv[c] = (inv[c] | 0) + 1;
      if (c === 'plush') drop(g, 'wp');
      // a T-shirt is worn at once, in the stall's colour (the nearest shirt colour)
      if (c === 'tshirt' && L.withShirt) g.look = L.withShirt(g.look, L.shirtNear(shop.colors && shop.colors[0]));
      if (ef.happiness) mood(g, ef.happiness);
    }
    if (g.wi === id) g.wi = '';
    if (it.treat) g.wt = it.treat === 'sweet' ? tickNow : NEVER;       // (after a sweet no new wish for a while: whim())
    refreshLook(g);
    return true;
  }
  /** Walking past a counter: buy on a whim? */
  function impulse(g, shop) {
    if (shop.status !== 'open') return false;
    var its = S.itemsOf(shop), r = G.rng.next(), inv = g.inv;
    for (var j = 0; j < its.length; j++) {
      var id = its[j], it = S.item(id), want = 0;
      if (!it) continue;
      if (id === g.wi) want = inv.f && it.kind === 'food' ? 0 : 0.9;
      else if (it.kind === 'food') want = !inv.f && g.hun > 42 ? (g.hun - 30) / 50 : 0;
      else if (it.kind === 'drink') want = !inv.f && g.thi > 42 ? (g.thi - 30) / 50 : 0;
      else if (it.kind === 'service') {
        var ef = it.effects;
        want = ef.cash ? (g.cash < 1200 ? 0.8 : 0) : ef.bathroom < 0 ? (g.bat > 45 ? 0.8 : 0) : (g.nau > 35 ? 0.9 : 0);
      } else if (it.carry === 'balloon') want = !inv.bal && g.hap > 50 ? 0.1 : 0;
      else if (it.carry === 'hat') want = !inv.hat ? (sun ? HAT_SUN : 0.07) : 0;
      else if (it.carry === 'map') want = !inv.map ? (g.lo > 1 ? 0.9 : mapWant) : 0;       // the bigger the park, the more want one
      else if (it.carry === 'umbrella') want = !inv.umb ? (rain > 0.1 ? 0.75 : 0.03) : 0;
      else if (it.carry === 'plush' && g.wp) want = 0.85;
      else if (it.carry === 'tshirt') want = !inv.tshirt && g.hap > 55 ? TEE + TEE_WARM * warm : 0;
      else if (it.carry === 'souvenir') want = !inv.souvenir && g.hap > 55 ? KEEPSAKE : 0;
      else want = (inv[it.carry] | 0) < 2 && g.hap > 55 ? 0.06 : 0;
      if (want <= 0 || ((r >>> (j * 8)) & 255) / 256 > want) continue;
      var price = itemPrice(g, shop, id);
      if (price > g.cash) continue;
      if (price > worth(g, it) * (want > 0.5 ? 1.25 : 1)) { say(g, 'itemDear', id); continue; }
      return buy(g, shop, id);
    }
    return false;
  }
  function finishFood(g) {
    var inv = g.inv, it = S.item(inv.f);
    delete inv.f; delete inv.ft;
    if (it) {
      applyEffects(g, it.effects, true);
      if (it.kind === 'food' && !it.treat) put(g, 'ate', tickNow);   // a full stomach for a while (afterRide)
      if (it.litter) inv.tr = 10 + (g.id & 15);
    }
    refreshLook(g);
  }

  // ------------------------------------------------------------------ benches
  function benchFree(el) { return el.item === 'bench' && !el.broken && (el.occ & 3) !== 3; }
  function goBench(g) {
    if (!N.nearest(g.tx, g.ty, g.tz, benchFree, 14)) return false;
    g.s = ST.GOBENCH; g.t = tickNow;
    return true;
  }
  /** The guest is sick on the path (a mess for the handymen), feels better for it and stands there a moment. */
  function vomit(g) {
    if (Wk.onPath(g)) P.addLitter(g.tx, g.ty, g.tz, 'vomit');
    g.nau = need(g.nau, -45);
    mood(g, -4);
    say(g, 'threwUp');
    G.sfx('guest.sick', g);
    count('sick');
    g.w = tickNow + 70;
    if (g.s !== ST.LEAVE) { g.s = ST.SICK; g.tg = 0; }       // on his way home he walks on afterwards
  }
  /** Queasy and on his feet: the worse he feels, the likelier he is sick on the tile he has just reached. */
  function retch(g) {
    if (g.nau <= RETCH || !G.rng.chance((g.nau - RETCH) / RETCH_ODDS)) return false;
    vomit(g);
    return true;
  }

  // ---------------------------------------------------------------- the brain
  /** Choose what to do next (called every few seconds while strolling). */
  function plan(g) {
    if (!G.park.isOpen()) return leave(g, 'closed');
    if (g.hap < LEAVE_HAP) return leave(g, 'unhappy');
    // A visit ends for a reason: legs that a rest no longer mends, an empty pocket, nothing left that
    // he wants to go on. The clock is the backstop (STAY_MAX times the visit he had planned).
    // (weary legs end the day when a rest no longer mends them: after RESTS rests on a bench, one less
    // once the visit he had planned is over, and then also when no bench is free: needs())
    if (g.en < SPENT || (g.en < WEARY && g.rs >= (tickNow - g.t0 > g.stay ? RESTS - 1 : RESTS))) return leave(g, done(g, 'tiredHome'));
    if (g.nc >= 4 || (g.cash < BROKE && (g.nc > 0 || g.hun > WANT || g.thi > WANT))) {
      if (seek(g, 'cash', 9) === 1) return true;
      return leave(g, 'broke');
    }
    if (tickNow - g.t0 > g.stay * STAY_MAX) return leave(g, g.hap >= 60 ? 'homeHappy' : 'home');
    if (needs(g) || pickRide(g)) return true;
    var idle = tickNow - g.lf;
    if (idle > SEEN_IDLE && g.nr > 0 && (idle > DONE_IDLE || seenAll(g))) return leave(g, done(g, 'seenAll'));
    return false;
  }
  /** Why he says he goes: the reason, unless he is glum enough to blame the park for it. */
  function done(g, why) { return g.hap < GLUM ? 'unhappy' : why; }
  var GLUM = 40;               // happiness below which a guest who goes home tired or with nothing left to do goes home unhappy
  var STAY_MAX = 1.6;          // the clock sends him home at this many times his planned visit
  var SORE = 20;               // energy below which a guest who finds no bench says his feet hurt
  var SPENT = 12;              // energy below which he goes home at once
  var RESTS = 2;               // rests on a bench after which weary legs mean the day is over
  var REST = 8, REST_LESS = 0.5;       // energy a slow tick on a bench gives back; how much less after each rest (REST / (1 + REST_LESS x rests))
  var BROKE = 150;             // cents below which the pocket is empty: he goes home when he next wants something
  var SEEN_IDLE = 700;         // ticks without a ride after which he asks himself whether there is anything left for him
  var DONE_IDLE = 1400;        // ... and after which he has had his day, whatever he has not been on (full lines, rides he never found)
  /** Has he been on every open ride that suits him and that he could pay for? (Rides he would go on again did not draw him: pickRide.) */
  function seenAll(g) {
    for (var k = 0; k < attr.length; k++) {
      var a = attr[k];
      if (a.rated && a.price <= g.cash && suits(g, a) && g.rd.indexOf(a.ride.id) < 0) return false;
    }
    return true;
  }
  /** See to what cannot wait (a restroom, a drink, a meal, a seat): true when he is off to it. */
  function needs(g) {
    var inv = g.inv, r;
    if (g.nau > SICK) {
      say(g, 'sick');
      if (seek(g, 'firstaid', 9) === 1 || goBench(g)) return true;
    }
    if (g.bat > 60) {
      say(g, 'toilet');
      if (seek(g, 'restroom', 3) === 1) return true;
      if (g.bat > TOILET) { say(g, 'noToilet'); mood(g, -1.5); }
    }
    // a treat he has taken a fancy to (fancy(), whim()) comes before a meal that can wait; a sweet waits until his hands are free
    if (g.wi) {
      var treat = S.item(g.wi);
      if (tickNow - g.wt > TREAT_WISH || !treat) { g.wi = ''; g.wt = tickNow; }
      else if (!(inv.f && treat.kind === 'food') && g.hun <= PRESSING && g.thi <= PRESSING) {
        r = seek(g, g.wi, 1.25, TREAT_WALK);
        if (r === 1) return true;
        if (r < 0) { g.wi = ''; g.wt = tickNow; }
      }
    }
    if (!inv.f) {
      var drinkFirst = g.thi >= g.hun;
      for (var k = 0; k < 2; k++) {
        var drink = k === 0 ? drinkFirst : !drinkFirst, lvl = drink ? g.thi : g.hun;
        if (lvl <= WANT) continue;
        say(g, drink ? 'thirsty' : 'hungry');
        r = seek(g, drink ? 'drink' : 'food', 1 + (lvl - WANT) / 40);
        if (r === 1) return true;
        if (r === 0 && lvl > 80) { say(g, drink ? 'noDrink' : 'noFood'); mood(g, -0.75); }
      }
    }
    if (g.en < WEARY) {
      say(g, 'tired');
      if (goBench(g)) return true;
      if (g.en < SORE) say(g, 'longWalk');                 // and not a bench in sight
      if (tickNow - g.t0 > g.stay) return leave(g, done(g, 'tiredHome'));       // nowhere to sit, and he has had his day
    }
    if (rain > 0.15 && !inv.umb && (g.id + (tickNow >> 7)) % 3 === 0 && seek(g, 'umbrella', 1.3) === 1) return true;
    // what the mood asks for: a plush toy after a great ride (while the wish lasts), a hat in the sun
    // (asked once: a guest who finds it too dear or has not the money lets the wish go)
    if (g.wp) {
      if (tickNow - g.wp > WISH || g.cash < 2 * S.priceOfItem('plush')) drop(g, 'wp');
      else { r = seek(g, 'plush', 1.3); if (r === 1) return true; if (r < 0) drop(g, 'wp'); }
    }
    if (!g.wi) whim(g);
    // (one guest in three is the kind who goes looking for a hat; the others take one when they pass the shop)
    if (sun && !inv.hat && g.id % 3 === 0 && g.hap > 40 && g.cash >= 2 * S.priceOfItem('hat') && !(tickNow - g.wh < WISH) && (g.id + (tickNow >> 7)) % 4 === 0) {
      r = seek(g, 'hat', 1.2);
      if (r === 1) return true;
      put(g, 'wh', tickNow);
    }
    return false;
  }
  /** Things on the tile the guest has just reached. */
  function onTile(g) {
    var el = P.at(g.tx, g.ty, g.tz);
    if (!el) return;
    if (el.vom || el.lit) g.dt = Math.min(DIRT_MAX, (g.dt || 0) + (el.vom ? DIRT_VOMIT : 0) + (el.lit > 1 ? 2 : el.lit ? 1 : 0));
    if (g.in) sight(g, el);
    if ((el.vom || el.lit) && tickNow - g.dg > DISGUST) {
      g.dg = tickNow;
      if (el.vom) { mood(g, -3); say(g, 'vomit'); } else { mood(g, el.lit > 1 ? -2 : -1); say(g, 'litter'); }
    } else if (el.broken && tickNow - g.dg > DISGUST) {
      g.dg = tickNow;
      mood(g, -0.75);
      say(g, el.item === 'bench' ? 'brokenBench' : 'vandalism');
    }
    if (el.item === 'sign' && !el.broken && g.in) readSign(g, el);
    var inv = g.inv;
    if (inv.tr) {
      if (el.item === 'bin' && P.binUse(g.tx, g.ty, g.tz)) delete inv.tr;
      else if (--inv.tr <= 0 && G.map.inPark(g.tx, g.ty)) { delete inv.tr; P.addLitter(g.tx, g.ty, g.tz, 'litter'); }   // never on the access road
    }
  }
  // Dirt (guest.dt): every tile with litter (1, 2 for a lot) or sick on it (DIRT_VOMIT) he walks over
  // adds to what he has seen, DIRT_MAX at most; it wears off by DIRT_FADE a mood update.
  var DIRT_MAX = 40, DIRT_VOMIT = 2, DIRT_FADE = 0.32;
  // Sick on the path, on his tile or the next one ahead, turns the stomach: a queasy guest (nausea
  // over SIGHT_QUEASY) gains SIGHT_UP up to SIGHT_MAX, just past the point where he may be sick
  // himself (RETCH); anybody else SIGHT_MILD up to SIGHT_CALM. (A pushes to 134/255 = 53 on its
  // own scale; at 53 here the big park of guests-life lost a tenth of its guests and its coasters
  // their share of the riders, at RETCH + 1 it keeps both.)
  var SIGHT_QUEASY = 39, SIGHT_UP = 2.5, SIGHT_MAX = RETCH + 1, SIGHT_MILD = 0.75, SIGHT_CALM = 27;
  function sight(g, el) {
    var seen = el.vom;
    if (!seen) { var nb = P.neighbour(g.tx, g.ty, el, g.dir); seen = nb && nb.vom; }
    if (!seen) return;
    if (g.nau > SIGHT_QUEASY) { if (g.nau < SIGHT_MAX) g.nau = Math.min(SIGHT_MAX, g.nau + SIGHT_UP); }
    else if (g.nau < SIGHT_CALM) g.nau = Math.min(SIGHT_CALM, g.nau + SIGHT_MILD);
  }
  // Signposts. A signpost lists the SIGN_RIDES nearest rides that cannot be seen from where it
  // stands and that its footpath leads to. A guest who passes learns those of them that suit him
  // and that he has not been on (guest.kn), finds his bearings (the lost score is gone) and takes
  // no wrong turn for SIGN_GUIDE ticks (guest.sg).
  var SIGN_RIDES = 4, SIGN_GUIDE = 400;
  var signs = {}, signsAt = -1;        // tile key -> [ride ids], looked up once per survey
  function signRides(x, y, z) {
    if (signsAt !== surveyNo) { signs = {}; signsAt = surveyNo; }
    var k = x + ',' + y + ',' + z, ids = signs[k];
    if (ids) return ids;
    var far = [];
    for (var i = 0; i < attr.length; i++) {
      var a = attr[i], dx = a.x - x - 0.5, dy = a.y - y - 0.5, d2 = dx * dx + dy * dy;
      if (d2 > a.see2 && N.dist(a.navKey, x, y, z) >= 0) far.push({ id: a.ride.id, d2: d2 });
    }
    far.sort(function (p, q) { return p.d2 - q.d2 || p.id - q.id; });
    ids = signs[k] = far.slice(0, SIGN_RIDES).map(function (f) { return f.id; });
    return ids;
  }
  function readSign(g, el) {
    var ids = signRides(g.tx, g.ty, el.z), told = 0;
    for (var i = 0; i < ids.length; i++) {
      var a = facts[ids[i]];
      if (a && g.rd.indexOf(ids[i]) < 0 && suits(g, a) && learn(g, ids[i]) && !told) told = ids[i];
    }
    if (told) say(g, 'signed', told);
    if (g.lo > 0) g.lo = 0;
    put(g, 'sg', tickNow);
  }
  function passBy(g, ids) {
    for (var k = 0; k < ids.length; k++) {
      var ride = R.get(ids[k]);
      if (!ride) continue;
      if (!R.isAttraction(ride)) { if (impulse(g, ride)) return true; continue; }
      var np = R.navPoint(ride);
      if (!np || np.x !== g.tx || np.y !== g.ty || ride.status !== 'open') continue;
      if (g.hun > PRESSING || g.thi > PRESSING || g.bat > PRESSING) continue;      // other things on his mind: the next plan sees to them
      if (ride.broken) {                      // a ride standing still is a sorry sight
        if (tickNow - g.dg > DISGUST) { g.dg = tickNow; mood(g, -1.5); say(g, 'rideBroke', ride.id); }
        continue;
      }
      var r = G.rng.next();
      if ((r & 3) === 0 || g.nau > 45) continue;
      var d = rate(g, ride, true), liked = d > 0.3 + ((r >>> 8) & 255) / 512;
      R.noteInterest(ride, liked);
      if (liked) { headFor(g, ride); return true; }
      if (d <= 0 && ((r >>> 16) & 7) === 0 && !ride.broken) {
        var c = R.centre(ride), dx = c.x - g.x, dy = c.y - g.y;
        g.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
        g.s = ST.WATCH; g.tg = ride.id; g.w = tickNow + 50 + ((r >>> 20) & 63);
        return true;
      }
    }
    return false;
  }

  /** The walk to a ride was for nothing (out of service, gone, the line full): a let-down, and he looks for something else at once. */
  function turnedBack(g, ride) {
    if (ride) { say(g, ride.broken ? 'rideBroke' : ride.status !== 'open' ? 'rideShut' : 'queueFull', ride.id); mood(g, ride.broken ? -3 : ride.status !== 'open' ? -1.5 : -1); }
    if (ride && g.rd.indexOf(ride.id) < 0) learn(g, ride.id);      // he will be back
    count('turned');
    g.s = ST.WALK; g.tg = 0;
    g.tk = Math.min(g.tk, tickNow + 12);
  }
  /** The guest stands on a tile centre (or has nothing to do): next move. */
  function decide(g) {
    var r, ride, shop;
    switch (g.s) {
      case ST.ARRIVE:
        r = Wk.toward(g, 'park.entrance', g.id);
        if (r === 1) return;
        if (r < 0) { if (Wk.onPath(g)) vanish(g); else rescue(g); return; }
        var gate = P.entranceAt(g.tx, g.ty), mk = MK(), v = g.inv.v;
        if (!gate) { vanish(g); return; }
        if (!G.park.isOpen()) { leave(g, 'closed'); return; }
        if (!gateLeadsIn(gate)) { turnAway(g, gate); return; }
        var fee = G.park.entryFee(), value = G.park.entranceValue() * (g.pt + 5) / 100;
        if (mk && v) fee = mk.entryPrice(fee, v);
        if (fee > g.cash || fee > value) { state().tot.refused++; leave(g, fee > value ? 'entryDear' : 'entryPoor'); return; }
        fee = G.park.payEntry(v || null);
        if (v && mk && mk.voucherUsedBy(v, 'entry')) delete g.inv.v;
        pay(g, fee, CAT.ENTRY);
        enterPark(g);
        if (fee > 0 && fee <= value * 0.5) say(g, 'entryCheap');
        else if (fee > 0 && fee <= value * FAIR) say(g, 'entryFair');
        g.s = ST.WALK;
        if (!Wk.go(g, gate.dir)) rescue(g);
        return;

      case ST.WALK:
        if (g.hm) { g.s = ST.LEAVE; g.tg = 0; return; }       // (his trip home by train came to nothing: he walks)
        if (!g.in) { leave(g); return; }
        if (retch(g)) return;
        onTile(g);
        if (tickNow >= g.tk) {
          g.tk = tickNow + 56 + ((g.id * 7) & 31);
          if (plan(g)) return;
        }
        var sp = spots[g.ty * M.W + g.tx];
        if (sp && passBy(g, sp)) return;
        if (!Wk.stroll(g, G.rng.next())) rescue(g);
        return;

      case ST.GORIDE:
        ride = R.get(g.tg);
        var pq = ride && g.hi ? plat(g, ride) : ride;            // the platform he boards at
        var pnp = ride ? R.navPoint(pq) : null;
        if (!ride || ride.status !== 'open' || ride.broken || !pnp) { turnedBack(g, ride); return; }
        if (retch(g)) { learn(g, ride.id); return; }
        onTile(g);
        // On a long walk the ride has to wait when something else gets pressing: he comes back to it afterwards.
        // (Not when the trip is itself the way to a stall, or the way home.)
        if (tickNow >= g.tk) {
          g.tk = tickNow + 56 + ((g.id * 7) & 31);
          if (!g.ni && !g.hm && (g.hun > PRESSING || g.thi > PRESSING || g.bat > PRESSING || g.en < WEARY) && needs(g)) { learn(g, ride.id); return; }
        }
        r = walkToward(g, rideNavKey(pq.id), pnp);
        if (r >= 1) return;
        if (r < 0) { noRoute(g); return; }
        // At the entrance: only now does the length of the line count (it changes while he walks).
        if (!R.canJoin(pq)) { turnedBack(g, ride); return; }
        if (rate(g, ride, true, 0, pq) <= 0) { R.noteInterest(ride, false); g.s = ST.WALK; g.tg = 0; g.tk = Math.min(g.tk, tickNow + 12); return; }
        var ep = R.entryPoint(pq);
        if (ep.x !== g.tx || ep.y !== g.ty) {
          for (var d = 0; d < 4; d++) if (g.tx + DX[d] === ep.x && g.ty + DY[d] === ep.y && Wk.go(g, d)) { g.s = ST.JOIN; return; }
          noRoute(g);
          return;
        }
        g.s = ST.JOIN;
        /* falls through */
      case ST.JOIN:
        ride = R.get(g.tg);
        if (ride && g.hi) ride = plat(g, ride);
        var j = ride ? R.join(ride, g.id) : null;
        if (!j || !j.ok) { g.s = ST.UNQ; return; }
        g.s = ST.QUEUE; g.t = tickNow;
        g.qi = j.index; g.qv = ride.qv;
        g.q = Math.max(j.index, 4 * R.queueTiles(ride).length - 3) + 4;
        return;

      case ST.UNQ:
        ride = R.get(g.tg);
        if (ride && g.hi) ride = plat(g, ride);
        if (ride && Wk.toward(g, rideNavKey(ride.id), g.id) === 1) return;
        g.s = ST.WALK; g.tg = 0;
        return;

      case ST.GOSHOP:
        shop = R.get(g.tg);
        if (!shop || !S.canSell(shop, g.it)) { g.s = ST.WALK; g.tg = 0; return; }
        if (retch(g)) return;
        onTile(g);
        r = walkToward(g, shopNavKey(shop.id), S.front(shop));
        if (r >= 1) return;
        if (r < 0) { noRoute(g); return; }
        if (!buy(g, shop, g.it)) { g.s = ST.WALK; g.tg = 0; }
        return;

      case ST.BUY: case ST.SICK: case ST.WATCH:
        g.s = ST.WALK; g.tg = 0;
        return;

      case ST.GOBENCH:
        if (retch(g)) return;
        var b = N.nearest(g.tx, g.ty, g.tz, benchFree, 14);
        if (!b) { g.s = ST.WALK; return; }
        if (b.dist > 0) { if (!Wk.go(g, b.dir)) g.s = ST.WALK; return; }
        var seat = P.sit(g.tx, g.ty, g.tz), pos = seat >= 0 ? P.seatPos(g.tx, g.ty, g.tz, seat) : null;
        if (!pos) { if (seat >= 0) P.stand(g.tx, g.ty, g.tz, seat); g.s = ST.WALK; return; }
        g.seat = seat; g.s = ST.SIT; g.q = 0;
        Wk.walkTo(g, pos.x, pos.y, { keep: true, z: pos.z });
        return;

      case ST.SIT:
        if (g.q === 0) {                      // reached the seat
          var sp2 = P.seatPos(g.tx, g.ty, g.tz, g.seat);
          if (sp2) { g.dir = sp2.dir; g.q = 1; g.rs++; g.w = tickNow + 240 + ((g.id * 13) & 127); return; }
        }
        release(g);
        g.s = ST.WALK;
        return;

      case ST.LEAVE:
        if (!g.hm && g.in && Wk.onPath(g) && lineHome(g)) return;
        if (g.in && !M.inParkI(g.ty * M.W + g.tx) && Wk.onPath(g)) outOfPark(g);
        if (g.in) { onTile(g); if (retch(g)) return; if (astray(g, 'park.entrance', P.entrances()[0])) return; }
        r = Wk.toward(g, 'park.exit', g.id);
        // (shut in behind a no-entry sign by a path that was changed since: he walks out past it)
        if (r < 0 && Wk.onPath(g)) r = Wk.toward(g, 'park.exit', g.id, true);
        if (r === 1) return;
        if (r === 0) { vanish(g); return; }
        if (!Wk.onPath(g)) { rescue(g); return; }
        // On a footpath that no longer leads out: cross the gap to one that does when it is near,
        // else walk on looking for it for a while, then set out over the grass however far it is;
        // with no way at all he is stranded.
        var hop = overGround(g, true);
        if (hop && (hop.x !== g.tx || hop.y !== g.ty)) { g.lo = 0; hopTo(g, hop); return; }
        if (++g.lo > LOOK_OUT) {
          hop = overGround(g, true, ANYWHERE);
          if (hop && (hop.x !== g.tx || hop.y !== g.ty)) { say(g, 'lost'); hopTo(g, hop); return; }
          stranded(g);
          return;
        }
        if (g.lo >= LOST) say(g, g.in ? 'noExit' : 'lost');     // (on a footpath that does not lead out)
        if (!Wk.stroll(g, G.rng.next(), { all: true })) rescue(g);
        return;
    }
  }

  function step(g) {
    var s = g.s;
    if (s === ST.RIDE || s === ST.HELD || s === ST.GONE) return;
    if (s === ST.QUEUE) { queueStep(g); return; }
    if (tickNow < g.w) return;
    if (s === ST.TOILET || s === ST.AID) {
      applyEffects(g, (S.item(g.it) || {}).effects);
      say(g, s === ST.TOILET ? 'relief' : 'feelBetter');
      g.s = ST.WALK; g.tg = 0;
      return;
    }
    if (Wk.step(g) === 0) return;
    decide(g);
  }

  /** Needs, mood and timers: every SLOW ticks per guest, staggered by id. */
  function slow(g) {
    var s = g.s, inv = g.inv;
    if (!g.in || s === ST.HELD || s === ST.GONE) return;
    var sitting = s === ST.SIT && g.q === 1, riding = s === ST.RIDE, hidden = riding || s === ST.TOILET || s === ST.AID;
    g.hun = need(g.hun, 1);
    g.thi = need(g.thi, rain > 0.3 ? 1 : 1.25);
    g.bat = need(g.bat, 0.5);
    var sick = g.nau > SICK;
    g.nau = need(g.nau, sitting ? -6 : -2.5);
    if (sick && g.nau <= SICK) say(g, 'feelBetter');
    if (g.dt) g.dt = g.dt > DIRT_FADE ? Math.round((g.dt - DIRT_FADE) * 100) / 100 : 0;
    if (riding) {
      // held on board by a breakdown (restraints or doors jammed, the ride stopped with him on it)
      var on = R.get(g.tg);
      if (on && on.broken && on.broken.hold) say(g, DOORS[on.broken.kind] ? 'rideDoors' : 'stuckOnRide', on.id);
    }
    g.en = need(g.en, sitting ? q4(REST / (1 + REST_LESS * (g.rs - 1))) : riding || s === ST.QUEUE ? -0.25 : -0.75);
    if (g.lo > 0 && (s !== ST.LEAVE || Wk.onPath(g) && N.dist('park.exit', g.tx, g.ty, g.tz) >= 0)) g.lo--;      // (not while he is looking for the way out)
    var d = 0;
    if (g.hun > HUNGRY) d -= 0.5;
    if (g.thi > THIRSTY) d -= 0.5;
    if (g.bat > TOILET) d -= 0.75;
    if (g.nau > SICK) d -= 0.5;
    if (g.en < 18) d -= 0.5;
    if (inv.f) { inv.ft -= SLOW; if (inv.ft <= 0) finishFood(g); }
    if (!hidden) {
      var tx = Math.floor(g.x), ty = Math.floor(g.y);
      if (rain > 0.15) {
        if (!inv.umb) { if (rain > 0.3) { d -= 0.5; say(g, 'wet'); } }
        else if (L.itemOf(g.look) !== L.ITEM.UMBRELLA) refreshLook(g);
      } else if (L.itemOf(g.look) === L.ITEM.UMBRELLA) refreshLook(g);
      var sc = G.scenery && G.scenery.feelAt ? G.scenery.feelAt(tx, ty) : 0;      // 0, 1 pleasant, 2 lovely (SC.FEEL)
      if (sc) { d += sc > 1 ? 1 : 0.5; if (sc > 1 && ((g.id + (tickNow >> 6)) & 7) === 0) say(g, G.scenery.scoreAt(tx, ty, G.scenery.FEEL.radius) >= WOW ? 'wowScenery' : 'scenery'); }
      if (((g.id + (tickNow >> 6)) & 7) === 3) remark(g, tx, ty);
      if (s === ST.QUEUE) {
        var ride = R.get(g.tg), waited = tickNow - g.t, posted = ride && facts[ride.id] && facts[ride.id].board ? BOARD_WAIT : 1;
        // (a kart race holds every kart until it is over: who joins the line as one starts waits for the next)
        var race = ride && G.trains && G.trains.raceTicks ? G.trains.raceTicks(ride) : 0;
        if (waited > 450 * posted + race) d -= 0.5;
        if (ride && waited > (700 + g.hap * 10) * (ride.broken ? 0.4 : posted) + (ride.broken ? 0 : race)) {
          R.leaveQueue(plat(g, ride), g.id);
          say(g, 'waited', ride.id);
          count('gaveUp');
          d -= 3;
          g.s = ST.UNQ;
        }
      } else if (s === ST.SIT) {
        var el = P.at(g.tx, g.ty, g.tz);
        if (!el || el.item !== 'bench' || el.broken) { g.w = 0; g.q = 1; if (el && el.broken) { say(g, 'brokenBench'); d -= 1; } }
        else if (g.en > 88 && g.nau < 20) g.w = 0;
      } else if ((s === ST.WALK || s === ST.LEAVE || s === ST.GORIDE || s === ST.GOSHOP) && unruly(g)) vandalise(g);
      // Nothing to go on for a long while: strolling about gets dull.
      if (s === ST.WALK && tickNow - g.lf > BORED) { d -= 0.5; if (((g.id + (tickNow >> 6)) & 3) === 0) say(g, 'bored'); }
      if (!G.park.isOpen() && s !== ST.LEAVE) leave(g, 'closed');
    }
    // Left alone a mood settles: misery eases a little, delight wears off. Staying happy takes things to do.
    if (d === 0) d = g.hap < CALM ? 0.25 : g.hap > FADE ? -0.25 : 0;
    if (d) mood(g, d);
  }
  // Remarks: thoughts that change nothing but tell the player how the day is (a mood update in eight).
  var HOT = 30, COLD = 6;      // degrees from which it is too hot, up to which too cold
  var WOW = 80;                // scenery score (the square SC.FEEL looks at) of a gorgeous spot: twice lovely
  var FOUNTAIN_R = 2, GUARD_R = 4;     // tiles
  function remark(g, tx, ty) {
    if (storm && !g.inv.umb) say(g, 'thunder');
    else if (temp >= HOT && rain < 0.05) say(g, 'tooHot');
    else if (temp <= COLD) say(g, 'tooCold');
    else if (fountainNear(tx, ty)) say(g, 'fountain');
    else if (guardNear(g.x, g.y)) say(g, 'guardsSafe');
  }
  function fountainNear(x, y) {
    if (G.scenery && G.scenery.fountainNear) return G.scenery.fountainNear(x, y);
    for (var j = y - FOUNTAIN_R; j <= y + FOUNTAIN_R; j++) for (var i = x - FOUNTAIN_R; i <= x + FOUNTAIN_R; i++) {
      var l = M.inBounds(i, j) ? M.els[j * M.W + i] : null;
      if (l) for (var k = 0; k < l.length; k++) if ((l[k].t === 'scenery' || l[k].t === 'scenery.big') && String(l[k].k).indexOf('fountain') === 0) return true;
    }
    return false;
  }
  /** A security guard within GUARD_R tiles (read from the staff list: G.staff.guardNear counts deterred vandals). */
  function guardNear(x, y) {
    var list = G.staff && G.staff.list ? G.staff.list() : null, r2 = GUARD_R * GUARD_R;
    for (var i = 0; list && i < list.length; i++) {
      var m = list[i], dx = m.x - x, dy = m.y - y;
      if (m.type === 'security' && dx * dx + dy * dy <= r2) return true;
    }
    return false;
  }

  // Vandalism. A guest under VANDAL_HAP, strolling or on his way out, may smash the bench, bin or
  // lamp on his tile at a mood update: the angrier he is, the likelier (VANDAL at happiness 0), and
  // up to 1 + NEGLECT times likelier in a park that looks as if nobody cared (agg.shabby from the
  // census: litter, rides out of order, furniture already smashed). A guard within GUARD_SIGHT
  // tiles stops him, and for COWED ticks he does not try again (guest.vd).
  // One guest in eight is rowdy (by his id): he needs no grudge, only a mood short of really good
  // (under ROWDY_HAP) and a crowd to hide in. His chance is ROWDY at a mood update on a tile with
  // furniture, wherever he is walking to, when CROWDED guests are in the park; it goes with the
  // square of their number, up to ROWDY_MOST times that: a park of 150 sees a broken bench now and
  // then, a park of 600 one every other day.
  // A fed-up guest (under DIRTY_HAP) with energy to spare (DIRTY_EN) who has seen a lot of dirt (dt of
  // DIRTY_SEEN or more) is VANDAL_DIRTY likelier to smash things on top of that, while he strolls or
  // leaves. (A's mark is 48 of 255, well above the mood at which its guests go home (35); scaled
  // it would be 19, under the 28 at which a guest here goes home, and the rule would never act.
  // Kept as A meant it, fed up but staying: under 50, above the angry guests of VANDAL_HAP.)
  // What is smashed stays smashed until a handyman mends it, which costs part of its price
  // (G.staff, REPAIR_SHARE); guests who pass it lose mood, and the rating counts it.
  var VANDAL_HAP = 40, VANDAL = 0.2, NEGLECT = 3, GUARD_SIGHT = 12, COWED = 2000;
  var ROWDY_HAP = 75, ROWDY = 0.3, CROWDED = 600, ROWDY_MOST = 2;
  var DIRTY_HAP = 50, DIRTY_EN = 33, DIRTY_SEEN = 16, VANDAL_DIRTY = 0.05;
  function fedUp(g) { return g.hap < DIRTY_HAP && g.dt >= DIRTY_SEEN && g.en >= DIRTY_EN; }
  /** Is he in a mood to smash things (the guards watch these guests)? */
  function unruly(g) { return g.hap < ((g.id & 7) === 0 ? ROWDY_HAP : VANDAL_HAP) || fedUp(g); }
  function vandalise(g) {
    var el = P.at(g.tx, g.ty, g.tz);
    if (!el || !el.item || el.broken || (g.vd && tickNow - g.vd < COWED)) return;
    // (the angry guest smashes things while he strolls or leaves; the rowdy one wherever he walks)
    var p = g.hap < VANDAL_HAP && (g.s === ST.WALK || g.s === ST.LEAVE) ? VANDAL * (1 - g.hap / VANDAL_HAP) * (1 + NEGLECT * (agg.shabby || 0)) : 0;
    if (fedUp(g) && (g.s === ST.WALK || g.s === ST.LEAVE)) p += VANDAL_DIRTY;
    var full = (agg.n || 0) / CROWDED;
    if ((g.id & 7) === 0) p = Math.max(p, ROWDY * Math.min(ROWDY_MOST, full * full));
    if (!G.rng.chance(p)) return;
    if (G.staff && typeof G.staff.guardNear === 'function' && G.staff.guardNear(g.x, g.y, GUARD_SIGHT)) { put(g, 'vd', tickNow); count('deterred'); return; }
    if (P.breakItem(g.tx, g.ty, g.tz)) {
      say(g, 'vandal');
      state().tot.vandalism++;
      G.events.emit('guestVandal', { id: g.id, x: g.tx, y: g.ty, z: g.tz, item: el.item });
    }
  }

  // ------------------------------------------------------------------ census
  /**
   * Every 32 ticks: the crowd grid (and what a crush does to the mood) and
   * the rating inputs. The inputs are kept in the state, so a loaded game
   * continues exactly like one that was never saved.
   */
  var inState = [];
  function census() {
    var st = state(), list = st.list, W = M.W, n = W * M.H, i, g, tx, ty, crush = 0;
    if (!crowd || crowd.length !== n) { crowd = new Uint16Array(n); angry = new Uint8Array(n); } else { crowd.fill(0); angry.fill(0); }
    var a = emptyAgg(), hap = 0, by = a.by, way = st.way = {}, cr = st.cr = [];
    for (i = 0; i < ACT.length; i++) inState[i] = 0;
    for (i = 0; i < list.length; i++) {
      g = list[i];
      var s = g.s;
      inState[s]++;
      if (s === ST.GORIDE) { var wk = g.hi || g.tg; way[wk] = (way[wk] || 0) + 1; }
      if (s !== ST.RIDE && s !== ST.TOILET && s !== ST.AID && s !== ST.HELD) {
        tx = Math.floor(g.x); ty = Math.floor(g.y);
        if (tx >= 0 && ty >= 0 && tx < W && ty < M.H) {
          if (++crowd[ty * W + tx] > crush) crush = crowd[ty * W + tx];
          if (crowd[ty * W + tx] === 1) cr.push(ty * W + tx);
          if (g.in && unruly(g) && angry[ty * W + tx] < 255) angry[ty * W + tx]++;
        }
      }
      if (!g.in) continue;
      a.n++;
      hap += g.hap; a.cash += g.cash;
      if (g.hun > HUNGRY) a.hungry++;
      if (g.thi > THIRSTY) a.thirsty++;
      if (g.bat > TOILET) a.toilet++;
      if (g.nau > SICK) a.sick++;
      if (g.lo >= LOST) a.lost++;
    }
    // The two grids go into the state with the census (one number per tile somebody stands on): the
    // staff go by them, and a loaded game must send its guards where the game that was never saved does.
    for (i = 0; i < cr.length; i++) cr[i] = (cr[i] * 65536 + crowd[cr[i]]) * 256 + angry[cr[i]];
    for (i = 0; i < ACT.length; i++) if (inState[i]) by[ACT[i]] = (by[ACT[i]] || 0) + inState[i];
    a.total = list.length;
    a.hap = a.n ? hap / a.n / 100 : 0.6;
    a.cash = a.n ? Math.round(a.cash / a.n) : 0;
    var rides = G.park.input ? G.park.input('rideCount') : 0;
    a.shabby = Math.round(Math.min(1, P.litterLevel() + 2 * P.brokenShare() + (rides > 0 ? G.park.input('rideBroken') / rides : 0)) * 100) / 100;
    agg = st.agg = a;
    if (crush >= CRUSH) {
      for (i = 0; i < list.length; i++) {
        g = list[i];
        if (g.s !== ST.WALK || !g.in) continue;
        tx = Math.floor(g.x); ty = Math.floor(g.y);
        if (tx >= 0 && ty >= 0 && tx < W && ty < M.H && crowd[ty * W + tx] >= CRUSH) {
          mood(g, -0.25); say(g, 'crowded');
          // A crush sends him looking for a quieter corner of the park (with a map he sees the whole of it anyway).
          if (!g.inv.map && ((g.id + (tickNow >> 5)) & 3) === 0 && g.nau <= 45) hearOf(g);
        }
      }
    }
  }
  /**
   * Where things are: the tiles in front of ride entrances and shop counters
   * and the list of open rides. Redone after every player action and ride
   * event (and every 32 ticks for worlds changed behind the actions' back).
   */
  function survey() {
    var W = M.W, rides = R.list(), i;
    spots = {}; attr = []; facts = {}; lines = [];
    stale = false;
    surveyNo++;
    treats = [];
    for (i = 0; i < rides.length; i++) {
      var ride = rides[i], p = null;
      if (R.isAttraction(ride)) {
        if (ride.status !== 'open') continue;
        p = R.navPoint(ride);
        if (p) { attr.push(facts[ride.id] = look(ride)); if (facts[ride.id].tp) lines.push(facts[ride.id]); }
      } else if (S.isShop(ride) && ride.status === 'open') {
        shopNavKey(ride.id);
        var f = S.front(ride);
        if (f.connected) {
          p = f;
          for (var its = S.itemsOf(ride), k = 0; k < its.length; k++) { var it = S.item(its[k]); if (it && it.treat && treats.indexOf(it) < 0) treats.push(it); }
        }
      }
      if (p) { var key = p.y * W + p.x; (spots[key] || (spots[key] = [])).push(ride.id); }
    }
    var mk = MK();
    adRide = (mk && mk.advertisedRide && mk.advertisedRide()) || 0;
    talk = attr.slice().sort(function (a, b) { return b.ap - a.ap || a.ride.id - b.ride.id; });
    mapWant = U.clamp(0.22 + 0.035 * (attr.length - MAP_PARK), 0.22, 0.5);
    var st = G.state && G.state.guests;
    if (st) st.sv = packSurvey();
  }
  // The survey is kept in the state (guests.sv) as it was made, and dropped when it goes stale, so a
  // loaded game chooses from the same figures as the game it was saved from: a survey made afresh
  // on load would see popularity, ride values and campaigns of a later tick than the running game.
  /** The survey as plain data: rides, stations and treat items by id. */
  function packSurvey() {
    var a = [];
    for (var i = 0; i < attr.length; i++) {
      var f = attr[i], o = {};
      for (var k in f) if (k !== 'navKey') o[k] = f[k];
      o.ride = f.ride.id;
      if (f.tp) {
        o.tp = {
          ins: f.tp.ins.map(function (e) { return { q: e.q.id, x: e.x, y: e.y, room: e.room, trip: e.trip.slice() }; }),
          outs: f.tp.outs.map(function (e) { return { q: e.q.id, x: e.x, y: e.y }; }),
        };
      }
      a.push(o);
    }
    var sp = {};
    for (var key in spots) sp[key] = spots[key].slice();
    return { a: a, s: sp, t: treats.map(function (it) { return it.id; }), ad: adRide };
  }
  /** Put back a survey kept by packSurvey: true, else (a ride or item gone) false. */
  function unpackSurvey(sv) {
    if (!sv || !sv.a || !sv.s || !sv.t) return false;
    var a = [], tr = [], i, k;
    for (i = 0; i < sv.a.length; i++) {
      var o = sv.a[i], f = {}, ride = R.get(o.ride);
      if (!ride) return false;
      for (k in o) f[k] = o[k];
      f.ride = ride;
      f.navKey = rideNavKey(ride.id);
      if (o.tp) {
        var ins = [], outs = [];
        for (k = 0; k < o.tp.ins.length; k++) { var e = o.tp.ins[k], q = R.get(e.q); if (!q) return false; ins.push({ q: q, navKey: rideNavKey(q.id), x: e.x, y: e.y, room: e.room, trip: e.trip.slice() }); }
        for (k = 0; k < o.tp.outs.length; k++) { var u = o.tp.outs[k], qo = R.get(u.q); if (!qo) return false; outs.push({ q: qo, x: u.x, y: u.y }); }
        f.tp = { ins: ins, outs: outs };
      }
      a.push(f);
    }
    for (i = 0; i < sv.t.length; i++) { var it = S.item(sv.t[i]); if (!it) return false; tr.push(it); }
    spots = {}; facts = {}; lines = [];
    for (var key in sv.s) spots[key] = sv.s[key].slice();
    attr = a; treats = tr; adRide = sv.ad || 0;
    for (i = 0; i < a.length; i++) { facts[a[i].ride.id] = a[i]; if (a[i].tp) lines.push(a[i]); }
    talk = attr.slice().sort(function (x, y) { return y.ap - x.ap || x.ride.id - y.ride.id; });
    mapWant = U.clamp(0.22 + 0.035 * (attr.length - MAP_PARK), 0.22, 0.5);
    stale = false;
    surveyNo++;
    return true;
  }
  /**
   * What the guests need to know of an open ride when they choose, looked up once for all of them
   * (at most 32 ticks old): its ratings (e, i, nz), the ticket price and what a ride is worth now
   * (value) and on a fine day (dry), the room in its queue line and the seats of one load, how open
   * to the weather it is (ex), whether a queue-time board stands at the end of its line (board),
   * from how far it is seen (see2: tiles squared), how many riders it
   * takes on board for each tile a guest walks towards it (flow: no more than its line can feed it)
   * and how much it is talked about (ap).
   */
  function look(ride) {
    var rt = ride.ratings || NO_RATINGS, def = R.def(ride) || {}, e = rt.excitement, pop = R.stats(ride).popularity;
    var m = G.trains && G.trains.measurements ? G.trains.measurements(ride) : null;
    var tall = Math.max(def.height || 0, m ? m.hdrop / C.ZU_M : 0);         // a coaster: its highest drop, in height units
    var see = Math.min(SEE_MAX, SIGHT + SEE_E * e + SEE_H * tall);
    var cap = Math.max(1, R.capacity(ride)), room = Math.max(1, R.queueCapacity(ride)), np = R.navPoint(ride);
    var value = R.rideValue(ride), dry = R.fineValue(ride);      // (dry: with its fair-weather rating)
    // A transport ride; and where its entrance and exit stand apart, the line it is: from (ex, ey) to (xx, xy).
    var cat = (R.typeOf(ride) || {}).category, transport = cat === 'transport', tp = null, en = ride.entrance, xt = ride.exit;
    if (transport && en && xt && R.lineLength(ride) >= LINE_MIN) {
      // (a guest walks to where the queue line of a station begins, and from its exit hut)
      tp = { ins: [], outs: [] };
      for (var ps = R.platforms(ride), k = 0; k < ps.length; k++) {
        var q = ps[k], qn = q === ride ? np : R.navPoint(q);
        if (q.entrance) tp.ins.push({ q: q, navKey: rideNavKey(q.id), x: qn ? qn.x + 0.5 : q.entrance.x + 0.5, y: qn ? qn.y + 0.5 : q.entrance.y + 0.5, room: Math.max(1, R.queueCapacity(q)), trip: [] });
        if (q.exit) tp.outs.push({ q: q, x: q.exit.x + 0.5, y: q.exit.y + 0.5 });
      }
      // what a trip from each entrance to each exit takes, in tiles of walking (without the trains
      // module: the old flat guess of six tiles for the wait)
      for (k = 0; k < tp.ins.length; k++) for (var o = 0; o < tp.outs.length; o++) {
        var tt = G.trains && G.trains.tripTicks ? G.trains.tripTicks(ride, tp.ins[k].q.entrance, tp.outs[o].q.exit) : 0;
        tp.ins[k].trip.push(tt > 0 ? HOP_EASE * tt / PACE : 6);
      }
    }
    return {
      ride: ride, navKey: rideNavKey(ride.id), x: ride.x + ride.w / 2, y: ride.y + ride.h / 2, see2: see * see, rated: !!ride.ratings,
      board: !!np && R.hasQueue(ride) && P.hasItem(np.x, np.y, np.z, 'board'),
      e: e, i: rt.intensity, nz: rt.nausea, price: R.priceOf(ride), value: value, dry: dry, tr: transport, tp: tp,
      qx: np ? np.x + 0.5 : ride.x + ride.w / 2, qy: np ? np.y + 0.5 : ride.y + ride.h / 2,        // where its queue line begins
      room: room, cap: cap, ex: exposure(ride, def), co: cat === 'coaster',
      flow: COUNT_ON * PACE * R.capacityPerHour(ride) * Math.min(1, room / cap) / R.HOUR,
      ap: e * (0.4 + (pop >= 0 ? pop : 0.6)),
    };
  }
  var NO_RATINGS = { excitement: 0, intensity: 0, nausea: 0 };
  /**
   * How open to the rain a ride is, 0..1: the share of it under a roof or in a tunnel counts
   * (R.exposureOf, the figure the ratings use, contract "Shelter and rain exposure"), else the
   * type's exposure (1 when it has none).
   */
  function exposure(ride, def) {
    def = def || R.def(ride) || {};
    if (typeof R.exposureOf === 'function') { var x = +R.exposureOf(ride); if (x >= 0 && x <= 1) return x; }
    return def.exposure === undefined ? 1 : def.exposure;
  }

  // Thoughts worth a headline when many guests share them.
  var COMPLAINTS = { hungry: 1, thirsty: 1, toilet: 1, noFood: 1, noDrink: 1, noToilet: 1, tired: 1, lost: 1, litter: 1, vomit: 1,
    crowded: 1, wet: 1, vandalism: 1, brokenBench: 1, queueLong: 1, queueFull: 1, dear: 1, itemDear: 1, sickRide: 1, broke: 1,
    bored: 1, rideBroke: 1, rideShut: 1, noExit: 1, stuckOnRide: 1, rideDoors: 1 };
  /** Every five days: tell the player what at least a tenth of the guests complain about. */
  function complaints() {
    var st = state(), list = st.list, n = 0, by = {}, best = null, i, key;
    var said = st.said || (st.said = {}), day = G.state.clock.days;
    tickNow = G.state.clock.tick;
    for (i = 0; i < list.length; i++) {
      var g = list[i], th = g.th[0];
      if (!g.in) continue;
      n++;
      if (!th || !COMPLAINTS[th[0]] || tickNow - th[2] > 600) continue;
      key = th[0] + '|' + th[1];
      var e = by[key] || (by[key] = { n: 0, th: th, id: g.id, key: key });
      e.n++;
    }
    for (key in said) if (day - said[key] > 60) delete said[key];
    for (key in by) if (!said[key] && (!best || by[key].n > best.n)) best = by[key];
    if (!best || best.n < Math.max(6, n * 0.1)) return;
    said[best.key] = day;
    G.news.post({ kind: 'guest', key: 'guest.news.many', params: { n: best.n, thought: GU.thought(best.th) }, focus: { kind: 'guest', id: best.id } });
  }

  // Warnings in the news, from what the guests see: a ride left broken down for UNFIXED days with no
  // mechanic on his way (once a month per ride), a park without an open restroom while guests need
  // one (NO_TOILET_GUESTS in the park; once a month). The advisor chip for the restroom is in the UI.
  var UNFIXED = 5, NO_TOILET_GUESTS = 30, WARN_DAYS = 30;
  /** Open restrooms (stalls selling a service that relieves the bladder) a footpath leads to. */
  function toiletsOpen() {
    var shops = S.selling('service'), n = 0;
    for (var i = 0; i < shops.length; i++) {
      var its = S.itemsOf(shops[i]);
      for (var j = 0; j < its.length; j++) { var it = S.item(its[j]); if (it && it.kind === 'service' && it.effects && it.effects.bathroom < 0 && S.front(shops[i]).connected) { n++; break; } }
    }
    return n;
  }
  function warnings() {
    var st = state(), said = st.said || (st.said = {}), day = G.state.clock.days, now = G.state.clock.tick, list = R.list();
    if (!agg.n) return;
    for (var i = 0; i < list.length; i++) {
      var ride = list[i], b = ride.broken, key = 'fix:' + ride.id;
      if (!b || b.mech || b.fixAt || !R.isAttraction(ride) || now - b.since < UNFIXED * C.TICKS_PER_DAY) continue;
      if (said[key] !== undefined && day - said[key] < WARN_DAYS) continue;
      said[key] = day;
      G.news.post({ kind: 'bad', key: 'guest.news.unfixed', params: { name: R.nameOf(ride), n: Math.floor((now - b.since) / C.TICKS_PER_DAY) }, focus: { kind: 'ride', id: ride.id } });
    }
    if (agg.n >= NO_TOILET_GUESTS && agg.toilet > 0 && (said.noToilet === undefined || day - said.noToilet >= WARN_DAYS) && !toiletsOpen()) {
      said.noToilet = day;
      G.news.post({ kind: 'bad', key: 'guest.news.noToilets', params: { n: agg.toilet } });
    }
  }

  function tick() {
    if (!active()) return;
    var st = state(), list = st.list, now = tickNow = G.state.clock.tick, i;
    var wx = G.weather && G.weather.get ? G.weather.get() : null;
    rain = wx ? +wx.rain || 0 : 0;
    sun = !!wx && wx.kind === 'sunny' && wx.temp >= SUN_TEMP;
    storm = !!wx && wx.kind === 'storm';
    temp = wx && typeof wx.temp === 'number' ? wx.temp : 18;
    warm = wx && rain < 0.05 && typeof wx.temp === 'number' ? U.clamp((wx.temp - WARM) / 10, 0, 1) : 0;
    if ((now & 31) === 0) { survey(); census(); } else if (stale) survey();
    if (P.entrances().length && G.rng.chance(G.park.spawnRate())) spawn();
    for (i = 0; i < list.length; i++) {
      var g = list[i];
      if (((now + g.id) & (SLOW - 1)) === 0) slow(g);
      step(g);
    }
    if (anyGone) compact();
  }
  function compact() {
    var list = state().list, k = 0;
    for (var i = 0; i < list.length; i++) if (list[i].s !== ST.GONE) list[k++] = list[i];
    list.length = k;
    anyGone = false;
  }

  // ---------------------------------------------------------------- public API
  var GU = G.guests = {
    ST: ST, ACT: ACT, CAT: CAT,
    list: function () { return state().list; },
    get: function (id) { return byId[id] || null; },
    count: function () { return state().list.length; },
    /** Is this module driving the guests (false while a test has installed its own guest handler)? */
    active: active,
    /** Name to show: the player's string or a {key, params} reference (use G.tv). */
    nameOf: function (g) { return g.name || { key: 'guest.autoName', params: { n: g.num } }; },
    /** Hidden guests are inside something (a ride, a restroom) or in the player's hand. */
    isHidden: function (g) { var s = g.s; return s === ST.RIDE || s === ST.TOILET || s === ST.AID || s === ST.HELD || s === ST.GONE; },
    /** What the guest is doing: {key, params} for G.tv. */
    activity: function (g) {
      var s = g.s, name = ACT[s], params = null;
      if (s === ST.WALK || s === ST.UNQ) {
        if (g.lo >= LOST) name = 'lost';
        else if (g.inv.f) { name = 'eat'; params = { name: { key: 'shop.item.' + g.inv.f } }; }
      } else if (s === ST.SIT && g.q !== 1) name = 'goBench';
      else if (s === ST.GORIDE || s === ST.JOIN || s === ST.QUEUE || s === ST.RIDE || s === ST.GOSHOP || s === ST.WATCH || s === ST.BUY) {
        var t = g.tg ? R.get(g.tg) : null;
        params = { name: t ? R.nameOf(t) : { key: 'guest.someRide' } };
      }
      return { key: 'guest.act.' + name, params: params };
    },
    /** Short activity id for grouping ('walk', 'queue', 'ride', 'lost', ...). */
    activityId: function (g) { return g.s === ST.WALK && g.lo >= LOST ? 'lost' : ACT[g.s]; },
    /** A thought [code, ref, tick] as a {key, params} reference. */
    /** What an on-ride photo costs, in cents; the chance (0..1) that guest `g` buys one after a ride of excitement `e`. */
    PHOTO_PRICE: PHOTO_PRICE,
    photoChance: function (g, e) { return photoChance(g, e); },
    thought: function (th) {
      var ref = th[1], name = null;
      if (typeof ref === 'number' && ref) { var ride = R.get(ref); name = ride ? R.nameOf(ride) : { key: 'guest.someRide' }; }
      else if (ref) name = { key: 'shop.item.' + ref };
      return { key: 'guest.th.' + th[0], params: name ? { name: name } : null };
    },
    /** Where the guest is (a rider: at the ride): {x, y, z}. */
    position: function (g) {
      if (g.s === ST.RIDE) { var ride = R.get(g.tg); if (ride) return R.centre(ride); }
      return { x: g.x, y: g.y, z: g.z };
    },
    /** Guests within r tiles of (x, y), visible ones only: an array, or the count when fn is given. */
    near: function (x, y, r, fn) {
      var list = state().list, r2 = r * r, out = fn ? 0 : [];
      for (var i = 0; i < list.length; i++) {
        var g = list[i], dx = g.x - x, dy = g.y - y;
        if (dx * dx + dy * dy > r2 || GU.isHidden(g)) continue;
        if (fn) { fn(g); out++; } else out.push(g);
      }
      return out;
    },
    /** Visible guests on a tile (from the crowd grid, at most 32 ticks old). */
    crowdAt: function (x, y) { return crowd && M.inBounds(x, y) ? crowd[y * M.W + x] : 0; },
    /** Of those, the guests unhappy enough to smash path furniture: where the guards are needed. */
    troubleAt: function (x, y) { return angry && M.inBounds(x, y) ? angry[y * M.W + x] : 0; },
    /**
     * Entertainers: a show for the guests within r tiles and, with `queue` (a ride id), for
     * everybody waiting in that ride's line; returns how many saw it. The glummer a guest, the
     * more it does for him: the whole `amount` up to a happiness of CHEER_FULL, a quarter of it
     * from CHEER_FULL + 0.75 x CHEER_FADE up. A guest in a queue line forgets QUEUE_SHOW ticks of
     * his wait.
     */
    cheer: function (x, y, r, amount, queue) {
      amount = amount === undefined ? 3 : amount;
      tickNow = G.state.clock.tick;
      var until = tickNow + 45, ride = queue ? R.get(queue) : null;
      function enjoy(g) {
        if (!g.in || g.ch === until) return 0;
        mood(g, q4(amount * U.clamp(1 - (g.hap - CHEER_FULL) / CHEER_FADE, 0.25, 1)));
        g.ch = until;
        if (g.s === ST.QUEUE) g.t = Math.min(tickNow, g.t + QUEUE_SHOW);
        if (g.lf < tickNow - BORED / 2) g.lf = tickNow - BORED / 2;      // a show is something to do
        if ((g.id & 3) === 0) say(g, 'cheer');
        return 1;
      }
      var n = 0;
      GU.near(x, y, r === undefined ? 3 : r, function (g) { n += enjoy(g); });
      for (var i = 0; ride && ride.queue && i < ride.queue.length; i++) { var g = byId[ride.queue[i]]; if (g && g.s === ST.QUEUE) n += enjoy(g); }
      return n;
    },
    /** Change a guest's happiness by d (clamped); for other modules' events. */
    mood: function (g, d, thought, ref) { mood(g, q4(d)); if (thought) GU.say(g, thought, ref); },
    say: function (g, code, ref) { tickNow = G.state.clock.tick; say(g, code, ref); },
    /**
     * What a signpost on footpath tile (x, y, z) says: the ids of the (up to four) nearest open rides
     * that cannot be seen from there and that the footpath leads to, the nearest first.
     */
    signRides: function (x, y, z) {
      var el = P.at(x, y, z);
      if (!el) return [];
      if (stale) survey();
      return signRides(x, y, el.z).slice();
    },
    /** Census of the guests in the park (refreshed every 32 ticks). */
    stats: function () { return agg; },
    /**
     * What the guests make of one ride or stall, counted now from their own records:
     *   { heading, queue, riding, favourite: [guest ids],     on their way to it; in its queue line (first
     *                                                         in line first); on it; guests in the park whose
     *                                                         favourite ride it is
     *     thoughts: [{ code, ids: [guest ids] }],             every thought anybody holds that names it (each
     *                                                         guest keeps his last eight), the most common first
     *     n: { heading, queue, riding, favourite, thoughts } } the same as counts (thoughts: all of them)
     * One pass over the guests: for a window that shows it, not for every tick.
     */
    aboutRide: function (id) {
      var list = state().list, ride = R.get(id), by = {}, k;
      var out = { heading: [], queue: [], riding: [], favourite: [], thoughts: [], n: null };
      for (var i = 0; i < list.length; i++) {
        var g = list[i], th = g.th, s = g.s;
        if (s === ST.GONE) continue;
        if (g.tg === id && (s === ST.GORIDE || s === ST.JOIN || s === ST.GOSHOP)) out.heading.push(g.id);
        if (g.fav === id && g.in) out.favourite.push(g.id);
        for (k = 0; k < th.length; k++) {
          if (th[k][1] !== id) continue;
          var e = by[th[k][0]];
          if (!e) { e = by[th[k][0]] = { code: th[k][0], ids: [] }; out.thoughts.push(e); }
          e.ids.push(g.id);
        }
      }
      // (the ride's own lists: a script's stand-in riders are in them too)
      if (ride && ride.queue) { out.queue = ride.queue.slice(); if (ride.halts) ride.halts.forEach(function (q) { out.queue = out.queue.concat(q.queue); }); }
      if (ride && ride.riders) out.riding = ride.riders.slice();
      out.thoughts.sort(function (a, b) { return b.ids.length - a.ids.length || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0); });
      var nt = 0;
      for (k = 0; k < out.thoughts.length; k++) nt += out.thoughts[k].ids.length;
      out.n = { heading: out.heading.length, queue: out.queue.length, riding: out.riding.length, favourite: out.favourite.length, thoughts: nt };
      return out;
    },
    /**
     * Lifetime counters: {spawned, entered, left, refused, spent, vandalism, why: {reason: n}} and,
     * once they have happened, rides (rides taken), turned (walks to a ride that ended at a full
     * queue line or a ride out of service), refunded (cents of entrance tickets paid back).
     */
    totals: function () { return state().tot; },
    config: function () { return state().cfg; },
    /** Put a new guest on a path tile inside the park (scripts, tests); no entry fee. */
    spawnAt: function (x, y, z) {
      tickNow = G.state.clock.tick;
      var g = create();
      if (!Wk.placeOnPath(g, x, y, z, G.rng.int(4))) return null;
      add(g);
      g.s = ST.WALK;
      enterPark(g);
      return g;
    },
    spawn: spawn,
    /**
     * Put guest g, who stands on R.entryPoint(ride), straight into the ride's queue line, the
     * way ST.JOIN does (parkgen's crowded flaw starts the main lines full). False when the
     * line takes nobody more.
     */
    enqueue: function (g, ride) {
      if (!g || !ride) return false;
      tickNow = G.state.clock.tick;
      var j = R.join(ride, g.id);
      if (!j || !j.ok) return false;
      g.tg = ride.id; g.s = ST.QUEUE; g.t = tickNow;
      g.qi = j.index; g.qv = ride.qv;
      g.q = Math.max(j.index, 4 * R.queueTiles(ride).length - 3) + 4;
      return true;
    },
    /** Send a guest home (reason = thought code) or remove him at once. */
    sendHome: function (g, why) { tickNow = G.state.clock.tick; return leave(g, why || 'home'); },
    remove: function (g) { vanish(g); compact(); },
    /** Run the census now (after scripted changes). */
    refresh: function () { tickNow = G.state.clock.tick; survey(); census(); },
    /** How open to the rain the guests take a ride to be, 0..1 (what rain does to its draw). */
    exposureOf: function (ride) { return exposure(ride); },
    /** Open restrooms a footpath leads to (the advisor warns when there are none). */
    toiletsOpen: toiletsOpen,
    /** Most thoughts a guest keeps; ticks before he has the same one again. */
    THOUGHTS: THOUGHTS, THOUGHT_GAP: THOUGHT_GAP,
  };
  /** A held guest goes back onto the path he was taken from (the brain rescues him if it is gone). */
  function putBack(g) {
    if (!Wk.placeOnPath(g, g.tx, g.ty, g.tz < 0 ? undefined : g.tz, g.dir)) Wk.placeFree(g, g.x, g.y);
    g.s = g.hl ? ST.LEAVE : ST.WALK;
    drop(g, 'hl');
  }

  /** Rename: {id, name} (empty name: back to the default). */
  GU.rename = G.defineAction('guests.rename', {
    category: 'misc',
    check: function (a) { return byId[a.id] ? G.ok(0) : G.fail('guest.err.gone'); },
    apply: function (a) {
      var g = byId[a.id], name = String(a.name || '').trim().slice(0, 32);
      if (name) put(g, 'name', name); else drop(g, 'name');
    },
  });
  /** Pick a guest up: {id}. He leaves his queue or bench and is hidden until dropped. */
  GU.pickUp = G.defineAction('guests.pickUp', {
    category: 'misc',
    check: function (a) {
      var g = byId[a.id];
      if (!g) return G.fail('guest.err.gone');
      if (!g.in || g.s === ST.RIDE || g.s === ST.TOILET || g.s === ST.AID || g.s === ST.HELD) return G.fail('guest.err.busy');
      return G.ok(0);
    },
    apply: function (a) {
      var g = byId[a.id];
      release(g);
      Wk.stop(g);
      if (g.s === ST.LEAVE) put(g, 'hl', 1);         // on his way home: he still is when he is put down
      g.s = ST.HELD; g.tg = 0; g.w = 0;
    },
  });
  /** Put a held guest down on a path tile of the park: {id, x, y, z?}; without x, y: back where he was. */
  GU.drop = G.defineAction('guests.drop', {
    category: 'misc',
    check: function (a) {
      var g = byId[a.id];
      if (!g) return G.fail('guest.err.gone');
      if (g.s !== ST.HELD) return G.fail('guest.err.notHeld');
      if (a.x === undefined) return G.ok(0, { back: true });
      if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
      var el = P.at(a.x, a.y, a.z);
      if (!el || el.kind === 'queue') return G.fail('guest.err.needPath');
      if (!M.inPark(a.x, a.y)) return G.fail('err.notOwned');
      return G.ok(0, { z: el.z });
    },
    apply: function (a, r) {
      var g = byId[a.id];
      if (r.back) putBack(g); else { Wk.placeOnPath(g, a.x, a.y, r.z); g.s = g.hl ? ST.LEAVE : ST.WALK; drop(g, 'hl'); }
      g.tk = tickNow + 30; g.lo = 0;
    },
    where: function () { return null; },
  });

  R.setGuestHandler(handler);
  function markStale() {
    stale = true;
    if (G.state && G.state.guests) delete G.state.guests.sv;
  }
  G.events.on('action', markStale);
  G.events.on('rideCreated', markStale);
  G.events.on('rideRemoved', markStale);
  G.events.on('rideChanged', markStale);
  if (G.park.provide) {
    G.park.provide({
      happiness: function () { return agg.hap; },
      hungry: function () { return agg.hungry; },
      thirsty: function () { return agg.thirsty; },
      needToilet: function () { return agg.toilet; },
      sick: function () { return agg.sick; },
      lost: function () { return agg.lost; },
    });
  }
  G.news.registerFocus('guest', function (f) { var g = byId[f.id]; return g ? GU.position(g) : null; });

  /** G.debug.guests(n): n guests on random footpaths of the park (0: remove everybody). */
  G.debug.guests = function (n) {
    var tiles = [], st = state(), i;
    if (!n) { st.list.slice().forEach(vanish); compact(); return 0; }
    M.forEachElement(function (el, x, y) { if (el.t === 'path' && el.kind !== 'queue' && M.inPark(x, y)) tiles.push({ x: x, y: y, z: el.z }); });
    if (!tiles.length) return 0;
    tickNow = G.state.clock.tick;
    for (i = 0; i < n; i++) { var t = tiles[G.rng.int(tiles.length)]; GU.spawnAt(t.x, t.y, t.z); }
    return st.list.length;
  };

  G.registerModule({
    name: 'guests',
    // 2: guest.dt (dirt seen lately); 3: guests.sv (the survey as it was made, see packSurvey)
    version: 3,
    migrate: {
      // (a save without the survey has it made afresh on load, as before)
      2: function () {},
      1: function (state) {
        var list = state.guests && state.guests.list;
        for (var i = 0; list && i < list.length; i++) if (list[i].dt === undefined) list[i].dt = 0;
      },
    },
    init: function (state, scenario) {
      var cfg = U.assign({}, DEF_CFG), sc = scenario && scenario.guests;
      if (sc) for (var k in DEF_CFG) if (typeof sc[k] === 'number' && isFinite(sc[k])) cfg[k] = sc[k];
      if (cfg.cashMax < cfg.cashMin) cfg.cashMax = cfg.cashMin;
      if (cfg.stayMax < cfg.stayMin) cfg.stayMax = cfg.stayMin;
      state.guests = { list: [], num: 0, cfg: cfg, way: {}, tot: { spawned: 0, entered: 0, left: 0, refused: 0, spent: 0, vandalism: 0, why: {} } };
    },
    load: function (state) {
      if (!state.guests) this.init(state, null);
      var list = state.guests.list;
      byId = {};
      tickNow = state.clock ? state.clock.tick : 0;
      for (var i = 0; i < list.length; i++) {
        if (list[i].s === ST.HELD) putBack(list[i]);          // the hand that held him is not saved
        if (list[i].lf === undefined) { list[i].lf = tickNow; list[i].wm = list[i].s === ST.LEAVE ? 1 : 0; }      // a save from before boredom and word of mouth
        if (list[i].wi === undefined) { list[i].wi = ''; list[i].wt = NEVER; }
        if (list[i].rs === undefined) list[i].rs = 0;         // ... from before a visit ended for a reason      // ... from before treats were wished for
        if (!list[i].kn) list[i].kn = [];                     // ... from before guests knew of rides out of sight
        if (list[i].dt === undefined) list[i].dt = 0;         // ... from before dirt was counted (module version 1)
        list[i] = adopt(list[i]);
        byId[list[i].id] = list[i];
      }
      crowd = null; angry = null; spots = {}; attr = []; talk = []; facts = {}; rideKeys = Object.create(null); shopKeys = Object.create(null); stale = true; anyGone = false;
      if (state.guests.sv && !unpackSurvey(state.guests.sv)) delete state.guests.sv;     // (stale stays true: surveyed on the next tick)
      var cr = state.guests.cr, cells = M.W * M.H;
      if (cr && cr.length) {                  // the crowd grids of the last census
        crowd = new Uint16Array(cells); angry = new Uint8Array(cells);
        for (i = 0; i < cr.length; i++) {
          var cell = Math.floor(cr[i] / 16777216);
          if (cell < cells) { crowd[cell] = Math.floor(cr[i] / 256) % 65536; angry[cell] = cr[i] % 256; }
        }
      }
      agg = state.guests.agg || (state.guests.agg = emptyAgg());
      tickNow = state.clock ? state.clock.tick : 0;
    },
    tick: tick,
    daily: function () {
      if (!active()) return;
      if (G.state.clock.days % 5 === 0) complaints();
      warnings();
    },
  });

  G.i18n.add({
    en: {
      'guest.autoName': 'Guest {n}', 'guest.someRide': 'a ride',
      'guest.err.gone': 'This guest has left', 'guest.err.busy': 'This guest cannot be picked up right now',
      'guest.err.notHeld': 'Pick the guest up first', 'guest.err.needPath': 'Guests can only be put down on a footpath',
      'guest.act.arrive': 'Walking to the park entrance', 'guest.act.walk': 'Strolling around', 'guest.act.goRide': 'Heading for {name}',
      'guest.act.queue': 'Queuing for {name}', 'guest.act.ride': 'On {name}', 'guest.act.goShop': 'Heading for {name}',
      'guest.act.buy': 'Buying something at {name}', 'guest.act.toilet': 'In the restroom', 'guest.act.aid': 'Being looked after in first aid',
      'guest.act.goBench': 'Looking for a seat', 'guest.act.sit': 'Sitting on a bench', 'guest.act.sick': 'Being sick',
      'guest.act.watch': 'Watching {name}', 'guest.act.leave': 'Leaving the park', 'guest.act.held': 'Dangling from your hand',
      'guest.act.lost': 'Lost', 'guest.act.eat': 'Strolling with a {name}', 'guest.act.gone': 'Gone',
      'guest.th.entryDear': 'I am not paying that much to get in!', 'guest.th.entryPoor': 'I cannot afford the entrance fee',
      'guest.th.entryCheap': 'Getting in was a bargain', 'guest.th.closed': 'The park is closed',
      'guest.th.intense': '{name} looks too intense for me', 'guest.th.queasy': 'I could not face {name} right now',
      'guest.th.dull': '{name} looks boring', 'guest.th.cantAfford': 'I cannot afford {name}',
      'guest.th.dear': 'I am not paying that much for {name}', 'guest.th.value': '{name} is really good value',
      'guest.th.queueLong': 'The queue for {name} is too long', 'guest.th.queueFull': 'The queue line for {name} is full', 'guest.th.waited': 'I gave up waiting for {name}',
      'guest.th.wetRide': 'I am not going on {name} in this rain', 'guest.th.advert': 'I saw an advert for {name}',
      'guest.th.heard': 'I hear {name} is worth the walk', 'guest.th.shelter': '{name} will get me out of this rain',
      'guest.th.signed': 'The signpost shows the way to {name}',
      'guest.th.great': '{name} was great!', 'guest.th.hop': 'I will take {name} to get there', 'guest.th.hopHome': 'I will take {name} back to the gate', 'guest.th.photo': 'I bought my photo from {name}', 'guest.th.fancy': 'I really want: {name}', 'guest.th.balloonGone': 'My balloon flew away on {name}', 'guest.th.poor': '{name} was a let-down', 'guest.th.sickRide': '{name} made me feel sick',
      'guest.th.rideBroke': '{name} broke down', 'guest.th.rideShut': '{name} is closed',
      'guest.th.hungry': 'I am hungry', 'guest.th.thirsty': 'I am thirsty', 'guest.th.toilet': 'I need a restroom',
      'guest.th.tired': 'I am tired', 'guest.th.sick': 'I feel sick', 'guest.th.threwUp': 'Ugh, I have been sick',
      'guest.th.lost': 'I am lost!', 'guest.th.noFood': 'I cannot find anything to eat', 'guest.th.noDrink': 'I cannot find anything to drink',
      'guest.th.noToilet': 'I cannot find a restroom', 'guest.th.itemDear': 'I am not paying that much for a {name}',
      'guest.th.itemCheap': 'This {name} was a bargain', 'guest.th.itemPricey': 'This {name} was a rip-off', 'guest.th.broke': 'I am running out of money',
      'guest.th.gotMap': 'Now I know where everything is', 'guest.th.litter': 'The litter here is disgusting',
      'guest.th.vomit': 'This path is revolting', 'guest.th.crowded': 'It is too crowded here', 'guest.th.scenery': 'The scenery here is lovely',
      'guest.th.wet': 'I am getting soaked', 'guest.th.brokenBench': 'This bench is broken', 'guest.th.vandalism': 'Someone has smashed things up here',
      'guest.news.many': '{n} guests are thinking: \u201c{thought}\u201d', 'guest.th.cheer': 'What a funny entertainer!',
      'guest.th.vandal': 'That will teach them!', 'guest.th.home': 'I want to go home', 'guest.th.homeHappy': 'What a great day out, time to go home',
      'guest.th.unhappy': 'This park is awful, I am leaving', 'guest.th.tiredHome': 'I am worn out, I am going home', 'guest.th.seenAll': 'I have been on everything I wanted, time to go home',
      'guest.th.bored': 'There is nothing to do here',
      'guest.th.noWayIn': 'There is no way into this park', 'guest.news.noWayIn': 'Guests are turning back at the entrance: there is no footpath behind the gate.',
      'guest.news.trapped': 'A guest cannot get out of the park: no footpath leads from where he stands to the gate, and there is no way round on foot. Lay a path, or pick him up.',
      'guest.th.scaryFun': '{name} scared me silly, and I loved it!', 'guest.th.rideView': 'What a view from {name}!',
      'guest.th.rideShort': '{name} was over far too soon', 'guest.th.wantGentle': 'I would like something a bit calmer',
      'guest.th.wantThrill': 'Everything here is too tame for me', 'guest.th.wantCoaster': 'I wish this park had a roller coaster',
      'guest.th.nothingNew': 'I have done everything there is to do here', 'guest.th.fewRides': 'There is hardly anything to ride in this park',
      'guest.th.entryFair': 'The entrance fee is fair', 'guest.th.relief': 'Ah, that is much better', 'guest.th.feelBetter': 'I feel much better now',
      'guest.th.fountain': 'I love the fountains here', 'guest.th.wowScenery': 'What a gorgeous place this is!',
      'guest.th.guardsSafe': 'It is good to see the guards about', 'guest.th.noExit': 'Where is the way out of here?',
      'guest.th.longWalk': 'My feet are killing me', 'guest.th.tooHot': 'It is far too hot today', 'guest.th.tooCold': 'Brr, it is cold today',
      'guest.th.thunder': 'That thunder is frightening', 'guest.th.stuckOnRide': 'I am stuck on {name}!', 'guest.th.rideDoors': 'The doors on {name} are not working',
      'guest.news.unfixed': '{name} has been broken down for {n} {n:day|days} and no mechanic has come to fix it. The guests have noticed.',
      'guest.news.noToilets': '{n} {n:guest needs|guests need} a restroom and there is none open in the park. Build one beside a footpath.',
      'guest.adv.noToilets': 'No restrooms', 'guest.adv.noToilets.tip': 'There is no restroom open in the park, and {n} {n:guest needs|guests need} one. Build one beside a footpath.',
    },
    zh: {
      'guest.autoName': '游客 {n}', 'guest.someRide': '某个设施',
      'guest.err.gone': '这位游客已经离开', 'guest.err.busy': '现在无法提起这位游客',
      'guest.err.notHeld': '请先把游客提起来', 'guest.err.needPath': '只能把游客放在步道上',
      'guest.act.arrive': '正走向乐园大门', 'guest.act.walk': '闲逛中', 'guest.act.goRide': '前往{name}',
      'guest.act.queue': '正在排队等{name}', 'guest.act.ride': '正在玩{name}', 'guest.act.goShop': '前往{name}',
      'guest.act.buy': '正在{name}买东西', 'guest.act.toilet': '在洗手间里', 'guest.act.aid': '在急救室接受照料',
      'guest.act.goBench': '正在找座位', 'guest.act.sit': '坐在长椅上', 'guest.act.sick': '正在呕吐',
      'guest.act.watch': '正在观看{name}', 'guest.act.leave': '正在离开乐园', 'guest.act.held': '被你拎在半空',
      'guest.act.lost': '迷路了', 'guest.act.eat': '拿着{name}边走边逛', 'guest.act.gone': '已离开',
      'guest.th.entryDear': '门票这么贵，我才不进去！', 'guest.th.entryPoor': '我付不起门票',
      'guest.th.entryCheap': '门票真划算', 'guest.th.closed': '乐园关门了',
      'guest.th.intense': '{name}看起来太刺激了', 'guest.th.queasy': '我现在可受不了{name}',
      'guest.th.dull': '{name}看起来很无聊', 'guest.th.cantAfford': '我玩不起{name}',
      'guest.th.dear': '{name}这个价钱我可不付', 'guest.th.value': '{name}真是物超所值',
      'guest.th.queueLong': '{name}的队伍太长了', 'guest.th.queueFull': '{name}的排队道已经站满了', 'guest.th.waited': '{name}等太久，不排了',
      'guest.th.wetRide': '下着雨，我才不去玩{name}', 'guest.th.advert': '我看到了{name}的广告',
      'guest.th.heard': '听说{name}值得走一趟', 'guest.th.shelter': '去{name}躲躲雨',
      'guest.th.signed': '指路牌上标着去{name}的路',
      'guest.th.great': '{name}太棒了！', 'guest.th.hop': '我坐{name}过去', 'guest.th.hopHome': '我坐{name}回大门', 'guest.th.photo': '我买了在{name}上的抓拍照片', 'guest.th.fancy': '好想来个{name}', 'guest.th.balloonGone': '我的气球在{name}上飞走了', 'guest.th.poor': '{name}让人失望', 'guest.th.sickRide': '{name}让我想吐',
      'guest.th.rideBroke': '{name}出故障了', 'guest.th.rideShut': '{name}关闭了',
      'guest.th.hungry': '我饿了', 'guest.th.thirsty': '我渴了', 'guest.th.toilet': '我要上洗手间',
      'guest.th.tired': '我累了', 'guest.th.sick': '我有点恶心', 'guest.th.threwUp': '呃，我吐了',
      'guest.th.lost': '我迷路了！', 'guest.th.noFood': '到处找不到吃的', 'guest.th.noDrink': '到处找不到喝的',
      'guest.th.noToilet': '到处找不到洗手间', 'guest.th.itemDear': '{name}这么贵，我不买',
      'guest.th.itemCheap': '这个{name}买得真值', 'guest.th.itemPricey': '这个{name}买贵了', 'guest.th.broke': '我的钱快花光了',
      'guest.th.gotMap': '这下我知道各处在哪儿了', 'guest.th.litter': '这里的垃圾真恶心',
      'guest.th.vomit': '这条路脏得让人反胃', 'guest.th.crowded': '这里太挤了', 'guest.th.scenery': '这里的景色真美',
      'guest.th.wet': '我都淋湿了', 'guest.th.brokenBench': '这张长椅坏了', 'guest.th.vandalism': '这里的东西被人砸坏了',
      'guest.news.many': '有 {n} 位游客在想：\u201c{thought}\u201d', 'guest.th.cheer': '这个演员真有趣！',
      'guest.th.vandal': '给他们点颜色看看！', 'guest.th.home': '我想回家了', 'guest.th.homeHappy': '今天玩得真开心，该回家了',
      'guest.th.unhappy': '这乐园糟透了，我要走了', 'guest.th.tiredHome': '我累坏了，回家去', 'guest.th.seenAll': '想玩的都玩过了，该回家了',
      'guest.th.bored': '这里没什么可玩的',
      'guest.th.noWayIn': '这座乐园根本进不去', 'guest.news.noWayIn': '游客在大门口掉头离开：大门后面没有步道。',
      'guest.news.trapped': '有游客走不出乐园：他所在的地方没有步道通往大门，徒步也绕不出去。请铺设步道，或者把他拎出来。',
      'guest.th.scaryFun': '{name}吓得我魂都飞了，太过瘾了！', 'guest.th.rideView': '{name}上的视野真好！',
      'guest.th.rideShort': '{name}一下子就结束了', 'guest.th.wantGentle': '我想玩点温和一些的',
      'guest.th.wantThrill': '这里的设施对我来说都太温和了', 'guest.th.wantCoaster': '要是这个乐园有过山车就好了',
      'guest.th.nothingNew': '这里能玩的我都玩过了', 'guest.th.fewRides': '这个乐园几乎没什么可玩的',
      'guest.th.entryFair': '门票价格很公道', 'guest.th.relief': '啊，舒服多了', 'guest.th.feelBetter': '我感觉好多了',
      'guest.th.fountain': '我喜欢这里的喷泉', 'guest.th.wowScenery': '这里美极了！',
      'guest.th.guardsSafe': '有保安在巡逻，真让人安心', 'guest.th.noExit': '出口到底在哪儿？',
      'guest.th.longWalk': '走得我脚都疼了', 'guest.th.tooHot': '今天热得受不了', 'guest.th.tooCold': '今天真冷',
      'guest.th.thunder': '这雷声好吓人', 'guest.th.stuckOnRide': '我被困在{name}上了！', 'guest.th.rideDoors': '{name}的门出毛病了',
      'guest.news.unfixed': '{name}已经故障 {n} 天，还没有机械师来修理。游客们都看在眼里。',
      'guest.news.noToilets': '有 {n} 位游客要上洗手间，可乐园里没有开放的洗手间。请在步道旁建一个。',
      'guest.adv.noToilets': '没有洗手间', 'guest.adv.noToilets.tip': '乐园里没有开放的洗手间，有 {n} 位游客正需要。请在步道旁建一个。',
    },
  });
})();
