// 47-trains.js -- tracked rides, sim half 2 of 3: the 'tracked' ride kind.
// Trains on the layout of 46-track.js: gravity, friction and drag (or a
// drive for powered types), chain lifts, brakes, stations with loading
// through the framework's guest protocol, a block rule, stall and crash
// handling, test-run measurements and the ratings that follow from them.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, R = G.rides, T = G.track, U = G.util, C = G.C, DX = G.DX, DY = G.DY;

  var DT = 1 / C.TICKS_PER_SEC, GRAV = 9.81, ZM = C.ZU_M, TM = C.TILE_M, M = G.map;
  var BOARD_TICKS = 4, UNLOAD_TICKS = 3, TEST_GAP = 45;
  var BRAKE = 9;        // deceleration of block and station brakes (m/s2)
  var GAP = 1.5;        // distance powered vehicles keep (m)
  var MARK = 96;        // chart points per lap
  var STATION_V = 4.5;  // speed limit in stations (m/s)
  var STALL = 90;       // stall counter limit (about three seconds of crawling, half that rolling back)
  var EMPTY_GRACE = 45; // an empty train at the platform leaves after this when a train with riders waits behind it
  var EVAC = 900;       // riders held on a broken ride are walked off after this many ticks
  var CRASH_V = 4;      // closing speed (m/s) from which a collision is a crash; below it the trains bump
  var LINE_DWELL = 90;  // an empty train of a line with several entrances waits this long where nobody stands (ticks)
  var DWELL = 45;       // stop at a station where nobody boards (ticks)
  var WRECK = 180;      // the cars of a wreck have come to rest after this long, or are stopped after twice that (ticks)
  var BODY = 0.5;       // a wrecked car turns about a point this far above its floor (m)
  var SOAK = 600;       // a rider who came through a splash drips for this long after getting off (ticks)
  var SHOCK = 9;        // guests within this many tiles of a crash see it
  var LAUNCH = 15;      // acceleration of a shuttle's launch (m/s2)
  var SHUTTLE_MAX = 2700;   // a shuttle run that takes longer than this has got stuck between two hills (ticks)
  var REBUILD = 0.1;    // a crash costs this share of what the ride cost to build before it can run again
  var RAPIDS = 1.9;     // the water of a rapids piece runs this many times faster than the type's flow
  var SLACK = 0.3;      // a train held at a hold point keeps its tail this far clear of the hold point before (m)
  var CAR_R = 0.62;     // wrecked cars keep apart: each is two balls of this radius (m) ...
  var SMOKE = 600;      // ... and smokes for this long (ticks)

  // Boosters (piece 'bst'): drive tyres that push a train up to the speed the operator set (ride.op.boosterSpeed,
  // km/h), and no further. Lift Hill Tycoon's booster (A9 in docs/fusion-ports.md).
  var BOOST_ACC = 6;        // how hard a booster pushes (m/s2)
  var BOOST_KMH = [30, 110, 60];   // booster speed the operator may set: slowest, fastest, standard (km/h)
  var BOOST_BACK = 2.5;     // a shuttle rolling back over boosters is braked down to this speed (m/s), no further
  // The refined train step (fusion flag `physics2`, A11): substeps, a chain that pulls a slower train up to
  // its speed, brake runs that brake as hard as it takes to be down to their speed where they end, a
  // splash that drags with the square of the speed. The flag also turns on the extra rating terms (A13).
  var SPACING = C.TILE_M / 8;     // the layout's sample spacing (m): 46-track.js samples a tile 8 times
  var MAX_SUB = 8;          // at most this many substeps a tick
  var CHAIN_ACC = 2.5;      // how hard a chain pulls a slower train up to the lift speed (m/s2)
  var BRAKE_MIN = 2, BRAKE_MAX = 3 * GRAV;    // deceleration of a brake run: at least, at most (m/s2)
  var SPLASH_DRAG = 0.2;    // a splash pool slows a boat by this times the square of its speed above 3.5 m/s (1/m)
  var CHART_PTS = 240;      // the fine chart of a lap: at most this many points, at least a metre apart
  // Swinging cars (type.swing: the largest angle in radians, the suspended coaster of 49-tracktypes-more.js;
  // Lift Hill Tycoon's SWING_LEN / SWING_DAMP, A src/12_physics.js:17, 402-430): each train's cars are a damped
  // pendulum hung from the rail that leans into the force its riders feel. tr.sw: the angle (radians, > 0 the
  // cars are out to the right of travel), tr.swv its rate (rad/s), tr.sws 1 while it stands at its stop. The
  // arm is the type's hangDepth (A's 2.5 m pivot to riders -> 2.4 m, the rail over the riders here); the
  // damping ratio is A's. A free pendulum passes force only along its arm: the riders feel no lateral g unless
  // the cars stand at their stop, and the vertical g of the arm's pull.
  var SWING_DAMP = 0.45;

  // Brake failure: block and station brakes stop working until a mechanic comes.
  R.BREAKDOWNS.brakes = R.BREAKDOWNS.brakes || { id: 'brakes', fix: 420, hold: true };
  R.BREAKDOWNS.brakes.react = 'brakes';
  // (read once a tick by the kind's tick, P2 below, instead of per train and step)
  var P2 = { t: -1, o: null, on: false };
  function physics2() {
    var t = G.state && G.state.clock ? G.state.clock.tick : -1, o = G.prefs.get('dev.fusionFlags');
    if (P2.t !== t || P2.o !== o) { P2.t = t; P2.o = o; P2.on = G.fusion.on('physics2'); }
    return P2.on;
  }
  // Can the type have boosters (its track lists the piece 'bst')? Does the layout have a piece of this special?
  function hasBoosters(type) { return !!(type.track && type.track.special && type.track.special.indexOf('bst') >= 0); }
  function layoutHas(rt, special) { for (var i = 0; i < rt.P.length; i++) if (rt.P[i].def.special === special) return true; return false; }
  function boostV(ride) { return (ride.op.boosterSpeed || BOOST_KMH[2]) / 3.6; }
  // The speed of a cable ride's rope (m/s): the operator's ride.op.cableSpeed (tenths of a m/s), else the type's.
  function cableV(ride, type) { return ride.op.cableSpeed ? ride.op.cableSpeed / 10 : type.powered; }
  var CABLE_SPEED = [15, 35];          // operator range of ride.op.cableSpeed, tenths of a m/s

  function now() { return G.state.clock.tick; }
  function fwd(a, b, L) { var d = (b - a) % L; return d < 0 ? d + L : d; }
  function wrap(s, L) { s %= L; return s < 0 ? s + L : s; }
  // A position on the layout: round the circuit, or kept between the ends of an open track.
  function onTrack(rt, s) { return rt.closed ? wrap(s, rt.L) : s < 0 ? 0 : s > rt.L - 0.001 ? rt.L - 0.001 : s; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function trainLen(ride, type) { return ride.op.cars * type.car.len; }
  function stationHold(rt) {
    for (var i = 0; i < rt.holds.length; i++) if (rt.holds[i].kind === 'station' && rt.holds[i].a === rt.stn.a) return i;
    return 0;
  }
  // Length of the shortest station (metres): every train has to fit into each of them.
  function stationLen(rt) {
    var len = 1e9;
    for (var i = 0; i < rt.holds.length; i++) if (rt.holds[i].kind === 'station') len = Math.min(len, rt.holds[i].s + 0.25 - rt.holds[i].s0);
    return len < 1e9 ? len : 0;
  }
  // Transport rides may have several stations, and a pair of huts at each (the ride's own and those
  // of its halts, R.platforms). Guests board wherever an entrance stands and get off at the station
  // they are bound for (tr.d: the hold index of each rider's exit, beside tr.n); trains call at every
  // station. roles -> {ent, exit: hold indices of the ride's own huts (the first station while one is
  // missing), in, out: platform by hold index, at: hold index by platform id (of its exit), ins: how
  // many stations have an entrance}.
  var ONE = { ent: 0, exit: 0, one: true };
  function holdAt(rt, h) {
    for (var i = 0; i < rt.holds.length; i++) {
      var hd = rt.holds[i];
      if (hd.kind !== 'station') continue;
      for (var j = hd.a; j < hd.b; j++) {
        var pp = rt.P[j];                    // a hut faces away from the platform piece it stands at
        if (pp.x === h.x - DX[h.dir] && pp.y === h.y - DY[h.dir] && pp.z === h.z) return i;
      }
    }
    return -1;
  }
  function roles(ride, rt) {
    var hs = stationHold(rt);
    if (rt.stations < 2) { ONE.ent = ONE.exit = hs; return ONE; }
    var ps = R.platforms(ride), key = '', k, q, i;
    for (k = 0; k < ps.length; k++) {
      var en = ps[k].entrance, ex = ps[k].exit;
      key += ps[k].id + ':' + (en ? en.x + ',' + en.y + ',' + en.dir : '') + '|' + (ex ? ex.x + ',' + ex.y + ',' + ex.dir : '') + ';';
    }
    if (rt.rk === key) return rt.ro;
    var ro = { ent: hs, exit: hs, 'in': [], out: [], at: {}, ins: 0 };
    for (k = 0; k < ps.length; k++) {
      q = ps[k];
      if (q.entrance && (i = holdAt(rt, q.entrance)) >= 0) { if (!ro['in'][i]) ro.ins++; ro['in'][i] = q; if (q === ride) ro.ent = i; }
      if (q.exit && (i = holdAt(rt, q.exit)) >= 0) { ro.out[i] = q; ro.at[q.id] = i; if (q === ride) ro.exit = i; }
    }
    rt.rk = key; rt.ro = ro;
    return ro;
  }
  function maxCars(type, rt) {
    var len = stationLen(rt);
    return U.clamp(Math.floor((len - 0.3) / type.car.len), type.minCars || 1, type.maxCars || 1);
  }
  // The hold points where a train of this length may be stopped (gravity types): ok[j] per rt.holds[j].
  // A train held at a hold point must stand in ONE block, the one that ends there: its tail has to be clear
  // of the hold point before. Where hold points lie closer together than a train is long (chain, brake,
  // chain one after another) a train held at the second still fouls the block behind the first, and two
  // trains can wait for each other for ever. So such a hold point holds nobody: trains run through it and
  // the blocks on either side count as one. Stations always hold. Kept with the layout, per train length.
  function stops(rt, len) {
    if (rt.ek === len) return rt.eo;
    var nh = rt.holds.length, ok = [], L = rt.L, need = len + SLACK, j, k, last;
    for (j = 0; j < nh; j++) ok.push(rt.holds[j].kind === 'station' ? 1 : 0);
    var hs = rt.stn ? stationHold(rt) : 0;
    if (nh && rt.closed) {
      last = hs;
      for (k = 1; k < nh; k++) {
        j = (hs + k) % nh;
        if (ok[j]) { last = j; continue; }
        if (fwd(rt.holds[last].s, rt.holds[j].s, L) >= need) { ok[j] = 1; last = j; }
      }
      // ... and the train in the station must be clear of the last hold point before it
      for (k = nh - 1; k >= 1; k--) {
        j = (hs + k) % nh;
        if (!ok[j]) continue;
        if (rt.holds[j].kind === 'station' || fwd(rt.holds[j].s, rt.holds[hs].s, L) >= need) break;
        ok[j] = 0;
      }
    }
    rt.ek = len; rt.eo = ok;
    return ok;
  }
  function blocks(rt, len) { var ok = stops(rt, len), n = 0; for (var j = 0; j < ok.length; j++) n += ok[j]; return n; }
  function maxTrains(ride, type, rt) {
    if (!rt.closed || !rt.stn) return 1;
    var n = type.powered ? Math.floor(rt.L / (trainLen(ride, type) + GAP * 4)) : blocks(rt, trainLen(ride, type)) - 1;
    if (racing(ride, type)) n = Math.min(n, 2 * laneCap(rt, trainLen(ride, type)));      // (a race starts with every kart on the grid)
    return U.clamp(n, 1, type.maxTrains || 1);
  }
  // Circuits per ride: an operating option of every type (type.maxLaps), as long as the layout has one station
  // (where trains call at several, a guest's ride is the way from one to the next).
  function lapsOf(ride, rt) { return (rt || T.rt(ride)).stations > 1 ? 1 : ride.op.laps || 1; }
  // Speed of the chain lifts (m/s): the type's own, or what the operator set (ride.op.lift, in tenths).
  function liftV(ride, type) { return ride.op.lift ? ride.op.lift / 10 : type.chainSpeed; }

  // What a lap will take, worked out from the layout before any train has run it (seconds): {lap, gap}.
  // A point at the middle of a train is taken round the track by the rules of `step`, a sample at a time:
  // gravity, friction and drag, the chain at the speed the operator set, brakes and platforms at theirs,
  // the flow of the water; a shuttle is followed out from its launch until it stops, and that doubled (and
  // more where a spike stands behind the station). gap: the least time between two trains that the blocks
  // allow, the longest block's running time (0 with a single block). Kept with the layout per setting.
  function estimate(ride, type, rt) {
    var key = (ride.op.lift | 0) + ':' + (ride.op.launch | 0) + ':' + ride.op.cars + ':' + (ride.op.boosterSpeed | 0) + ':' + (ride.op.cableSpeed | 0);
    if (rt.est && rt.est.key === key) return rt.est;
    var L = rt.L, est = rt.est = { key: key, lap: 0, gap: 0 };
    if (!rt.stn || L <= 0) return est;
    if (type.cable) { est.lap = L / cableV(ride, type); return est; }
    if (type.powered) { est.lap = L / type.powered; return est; }
    var S = rt.S, n = rt.n - 1, hs = stationHold(rt), s0 = rt.holds[hs].s, i0 = T.segAt(rt, s0), cv = liftV(ride, type), bv = boostV(ride), t = 0, i, k;
    if (type.shuttle) {
      var v = launchV(ride, type), out = v / LAUNCH;
      for (i = i0; i < n && v > 0.5; i++) {
        var d0 = S[i + 1] - S[i], a0 = -GRAV * rt.TZ[i] - type.friction * GRAV - type.drag * v * v, w0 = v * v + 2 * a0 * d0;
        if (w0 <= 0.25) { out += v / Math.max(0.5, -a0); v = 0; break; }
        var v1 = Math.sqrt(w0);
        if (rt.P[rt.PI[i]].def.special === 'booster' && v1 < bv) v1 = Math.min(bv, Math.sqrt(v1 * v1 + 2 * BOOST_ACC * d0));
        out += 2 * d0 / (v + v1); v = v1;
      }
      est.lap = 2 * out * (risesBehind(rt, rt.holds[hs]) ? 1.6 : 1);
      return est;
    }
    var ok = stops(rt, trainLen(ride, type)), holdAt = {}, u = 0.4, last = 0, gap = 0, held = 0;
    for (k = 0; k < rt.holds.length; k++) if (ok[k] && k !== hs) holdAt[T.segAt(rt, rt.holds[k].s)] = 1;
    for (k = 0; k < n; k++) {
      i = (i0 + k) % n;
      var ds = S[i + 1] - S[i], pc = rt.P[rt.PI[i]], sp = pc.def.special, tz = rt.TZ[i];
      var acc = -GRAV * tz - type.friction * GRAV - type.drag * u * u, w = u * u + 2 * acc * ds, nu = w > 0 ? Math.sqrt(w) : 0;
      if ((pc.fl & 1) && nu < cv) nu = cv;
      if (sp === 'booster' && nu < bv) nu = Math.min(bv, Math.sqrt(nu * nu + 2 * BOOST_ACC * ds));
      var fw = sp === 'rapids' ? type.flow * RAPIDS : type.flow;
      if (fw && nu < fw && tz < 0.05) nu = fw;
      var cap = sp === 'brake' ? type.brakeSpeed : sp === 'station' ? STATION_V : 0;
      if (cap) nu = nu > cap ? Math.max(cap, Math.sqrt(Math.max(0, u * u - 2 * BRAKE * ds))) : Math.max(nu, Math.min(cap * 0.8, Math.sqrt(u * u + 4 * ds)));
      if (sp === 'splash' && nu > 3.5) nu = 3.5 + (nu - 3.5) * 0.6;
      if (nu < 0.5) nu = 0.5;                       // (a train that would stall here: the test run will tell)
      t += 2 * ds / (u + nu); u = nu;
      if (holdAt[i]) { if (t - last > gap) gap = t - last; last = t; held++; }
    }
    est.lap = t;
    est.gap = held ? Math.max(gap, t - last) : 0;
    return est;
  }
  // Is block j (from hold point j to the next one that holds trains, see stops) occupied by another train?
  function occupied(rt, trains, j, self, len) {
    var nh = rt.holds.length, L = rt.L;
    if (nh < 2) return false;
    var ok = stops(rt, len), k = (j + 1) % nh;
    while (!ok[k] && k !== j) k = (k + 1) % nh;
    if (k === j) return false;
    var a = rt.holds[j].s, span = fwd(a, rt.holds[k].s, L);
    for (var i = 0; i < trains.length; i++) {
      var o = trains[i];
      if (o === self) continue;
      var f = fwd(a, o.s, L), tl = fwd(a, wrap(o.s - len, L), L);
      if ((f > 0.02 && f <= span + 0.02) || (tl > 0.02 && tl <= span)) return true;
      if (f > span && fwd(wrap(o.s - len, L), a, L) < len) return true;
    }
    return false;
  }

  // Put the trains at their starting places: the first in the station, the
  // others at the hold points before it (or right behind it when powered).
  function spawn(ride) {
    var tk = ride.tk, type = R.typeOf(ride), rt = T.rt(ride), t = now(), i;
    tk.trains = [];
    tk.m = null;
    delete tk.wreck;
    if ((!rt.closed && !type.shuttle) || !rt.stn) { ride.ph = 'idle'; return; }
    ride.op.cars = U.clamp(ride.op.cars, type.minCars || 1, maxCars(type, rt));
    ride.op.trains = U.clamp(ride.op.trains, 1, maxTrains(ride, type, rt));
    var n = ride.op.trains, len = trainLen(ride, type), L = rt.L, hs = stationHold(rt), nh = rt.holds.length;
    var idle = ride.status === 'closed', ok = type.powered ? null : stops(rt, len), prev = hs;
    for (i = 0; i < n; i++) {
      var tr = { s: 0, v: 0, st: idle ? 'idle' : i === 0 ? 'load' : 'run', lap: 0, hp: hs, n: [], ul: 0, w: t, fb: 0, lb: t, sc: 0 };
      // Powered trains start one behind the other (karts on their grid); those of a transport line start
      // evenly round the circuit, so that one calls at a station every 1 / n of a lap and not all at once.
      if (racing(ride, type)) {
        // the grid: two abreast, lane -1 and +1 in each row, everybody at the platform
        tr.s = wrap(rt.holds[hs].s - (i >> 1) * (len + GAP), L); tr.ln = tr.lg = i & 1 ? 1 : PIT;
        if (!idle) tr.st = 'load';
      } else if (type.powered) {
        tr.s = wrap(rt.holds[hs].s - i * (type.category === 'transport' ? Math.max(len + GAP, L / n) : len + GAP), L); tr.lap = i ? lapsOf(ride, rt) : 0;
      }
      // (a train that starts out on the line has its last circuit before it: it stops at the station)
      else { tr.hp = i ? prev : hs; while (i && !ok[tr.hp]) tr.hp = (tr.hp + nh - 1) % nh; prev = (tr.hp + nh - 1) % nh; tr.s = rt.holds[tr.hp].s; tr.lap = i ? lapsOf(ride, rt) - 1 : 0; }
      tk.trains.push(tr);
    }
    tk.tc = n * 100 + ride.op.cars;
    ride.ph = idle ? 'idle' : 'load';
  }
  function reset(ride, edited) {
    if (ride.riders && ride.riders.length) R.releaseAll(ride, 'closed');
    // Until the operator has chosen a train length (tk.cu), a changed layout gets the type's standard one: a
    // track under construction begins with a single platform piece, which is too short for most trains.
    if (edited && !ride.tk.cu) ride.op.cars = R.typeOf(ride).cars || ride.op.cars;
    spawn(ride);
  }

  // ------------------------------------------------------------ measurements
  function startMeasure(ride, rt, tr) {
    var m = ride.tk.m = { t: 0, d: 0, vs: 0, vx: 0, gp: 1, gn: 1, gl: 0, air: 0, dr: 0, hd: 0, dn: 0, zt: 0, zl: rt.Z[T.segAt(rt, tr.s)], c: [], f: [], fs: Math.max(1, rt.L / CHART_PTS) };
    var st = R.typeOf(ride);
    if (st && st.swing) m.sw = (st.hangDepth || 3) * ZM;        // (swinging cars: the arm, see swingStep)
    // A shuttle is measured over its whole run, out and back: the chart by time, the inversions as they are
    // passed (pi: the piece the middle of the train is on, pe: the one it came from).
    if (!rt.closed) { m.sh = 1; m.iv = 0; m.pi = rt.PI[T.segAt(rt, onTrack(rt, tr.s - trainLen(ride, R.typeOf(ride)) / 2))]; m.pe = -1; }
  }
  function endDrop(m) {
    var h = m.zt - m.zl;
    if (h >= 4) { m.dr++; if (h > m.hd) m.hd = h; }
    m.dn = 0;
  }
  function measure(ride, rt, tr, ds, len) {
    var tk = ride.tk, m = tk.m, v = Math.abs(tr.v), L = rt.L;
    m.t++; m.d += Math.abs(ds); m.vs += v;
    if (v > m.vx) m.vx = v;
    var i = T.segAt(rt, onTrack(rt, tr.s - len / 2));
    var gv = (v * v * rt.KU[i] + GRAV * rt.UZ[i]) / GRAV, gl = (v * v * rt.KR[i] + GRAV * rt.RZ[i]) / GRAV;
    if (m.sw) {
      // swinging cars: what the riders feel along the arm, and sideways only at the stop
      var ph = tr.sw || 0, co = Math.cos(ph), si = Math.sin(ph), wv = tr.swv || 0, lat = tr.sws ? gl * co + gv * si : 0;
      gv = gv * co - gl * si + m.sw * wv * wv / GRAV; gl = lat;
    }
    if (gv > m.gp) m.gp = gv;
    if (gv < m.gn) m.gn = gv;
    if (Math.abs(gl) > m.gl) m.gl = Math.abs(gl);
    if (gv < 0.2 && v > 2) m.air++;
    var z = rt.Z[i];
    if (z < m.zl - 0.02) { if (!m.dn) { m.dn = 1; m.zt = m.zl; } }
    else if (z > m.zl + 0.02 && m.dn) endDrop(m);
    m.zl = z;
    if (m.sh) {
      if (m.t % 3 === 1 && m.c.length < 4000) m.c.push(r1(v * 3.6), r1((z - rt.stn.z) * ZM), r2(gv), r2(gl));
      if (m.f && m.f.length < 16000) m.f.push(r1(v * 3.6), r1((z - rt.stn.z) * ZM), r2(gv), r2(gl));      // (every tick)
      var pi = rt.PI[i];
      if (pi !== m.pi) {
        var was = rt.P[m.pi];
        if (was && was.def.inv && pi !== m.pe) m.iv += was.def.inv;       // out at the other side: it went through
        m.pe = m.pi; m.pi = pi;
      }
      return;
    }
    while (m.c.length < MARK * 4 && m.d >= L * (m.c.length / 4) / MARK) m.c.push(r1(v * 3.6), r1((z - rt.stn.z) * ZM), r2(gv), r2(gl));
    while (m.f && m.f.length < CHART_PTS * 4 && m.d >= m.fs * (m.f.length / 4)) m.f.push(r1(v * 3.6), r1((z - rt.stn.z) * ZM), r2(gv), r2(gl));
  }
  // The chart of a shuttle run, thinned to the usual number of points.
  function thin(c, pts) {
    var n = c.length >> 2, out = [], P = pts || MARK;
    if (pts && n <= P) return c.slice();
    for (var j = 0; j < P && n; j++) { var k = Math.round(j * (n - 1) / (P - 1)) * 4; out.push(c[k], c[k + 1], c[k + 2], c[k + 3]); }
    return out;
  }
  function finishMeasure(ride, rt) {
    var tk = ride.tk, m = tk.m;
    if (m.dn) endDrop(m);
    tk.meas = {
      len: Math.round(rt.L), time: r1(m.t * DT), vmax: r1(m.vx), vavg: r1(m.vs / Math.max(1, m.t)),
      gp: r2(m.gp), gn: r2(m.gn), gl: r2(m.gl), air: r1(m.air * DT), drops: m.dr, hdrop: r1(m.hd * ZM), inv: m.sh ? m.iv : rt.inv, c: m.sh ? thin(m.c) : m.c,
    };
    if (m.sh) tk.meas.trip = Math.round(m.d);          // how far the train went, out and back
    // The fine chart (live telemetry, P-RIDE-UI draws it): the same four values as `c` per point, a point every
    // `fs` metres of the lap (at least one metre apart, at most CHART_PTS of them), or for a shuttle every
    // `ft` seconds of its run. An output only: nothing is rated by it.
    // (a measurement begun in a game saved before there was one has none)
    if (m.f && m.sh) { tk.meas.f = thin(m.f, CHART_PTS); tk.meas.ft = r2(m.t * DT / Math.max(1, tk.meas.f.length / 4)); }
    else if (m.f) { tk.meas.f = m.f; tk.meas.fs = r2(m.fs); }
    tk.m = null;
    tk.fail = null;
    delete tk.rem;
    ride.tested = true;
    R.computeRatings(ride);
    if (!tk.priced) { tk.priced = 1; ride.price = R.defaultPrice ? R.defaultPrice(ride) : R.fairPrice(ride); }      // (as every new ride: a little under the fair price)
    R.touch(ride);
  }
  function sceneryAlong(rt) {
    if (!G.scenery || !G.scenery.scoreAt) return 0;
    var n = rt.P.length, step = Math.max(1, Math.ceil(n / 10)), s = 0, k = 0;
    for (var i = 0; i < n; i += step) { s += +G.scenery.scoreAt(rt.P[i].x + 0.5, rt.P[i].y + 0.5, 3) || 0; k++; }
    return k ? s / k : 0;
  }
  // ----------------------------------------------------------- rating terms
  // What Lift Hill Tycoon rates on top of the lap (A13, docs/fusion-ports.md), as small bounded bonuses to
  // B's excitement (fusion flag `physics2`): turns by kind, tunnels, crossings over footpaths and other
  // track, water near the track. Together at most TERMS_MAX. Kept with the layout per map version.
  var TERMS_MAX = 0.1;
  var TURN_W = { t: 1, T: 1.25, h: 1.5, H: 1.75, q: 2 };      // how much a quarter turn counts, by piece kind
  var mapVer = 0;
  G.events.on('mapChanged', function () { mapVer++; });
  function terms(ride, rt) {
    if (rt.terms && rt.terms.mv === mapVer) return rt.terms;
    var o = rt.terms = { mv: mapVer, turns: 0, tunnels: 0, crossings: 0, water: 0, bonus: 0 };
    var seen = {}, tiles = 0, wet = 0, i, k;
    for (i = 0; i < rt.P.length; i++) {
      var pp = rt.P[i], def = pp.def;
      if (def.group === 'turn') o.turns += TURN_W[def.id[0]] || 1;
      if (pp.ug && pp.ug.indexOf(T.TUNNEL) >= 0 && !(i > 0 && rt.P[i - 1].ug && rt.P[i - 1].ug.indexOf(T.TUNNEL) >= 0)) o.tunnels++;   // a tunnel: a run of pieces under the land
      for (k = 0; k < def.tiles.length; k++) {
        var lt = def.tiles[k], t = T.tileOf(pp, lt.f, lt.r), key = t.x + ',' + t.y;
        if (seen[key] || !M.inBounds(t.x, t.y)) continue;
        seen[key] = 1; tiles++;
        // something else passes under or over the track here: a footpath, another ride's track, or its own
        var z0 = pp.z + lt.zb, z1 = pp.z + lt.zt, els = M.elementsAt(t.x, t.y), cross = false;
        for (var e = 0; e < els.length && !cross; e++) {
          var el = els[e];
          if (el.t === 'path' || (el.t === 'track' && (el.id !== ride.id || el.k !== pp.k))) cross = el.top <= z0 || el.z >= z1;
        }
        if (cross) o.crossings++;
        // water within two tiles
        var near = false;
        for (var dy = -2; dy <= 2 && !near; dy++) for (var dx = -2; dx <= 2 && !near; dx++) near = M.inBounds(t.x + dx, t.y + dy) && M.waterZ(t.x + dx, t.y + dy) > 0;
        if (near) wet++;
      }
    }
    o.water = tiles ? wet / tiles : 0;
    o.bonus = Math.min(TERMS_MAX, Math.min(o.turns, 16) * 0.0025 + Math.min(o.tunnels, 6) * 0.008 + Math.min(o.crossings, 10) * 0.005 + 0.03 * Math.min(1, o.water * 2));
    return o;
  }
  // The type's requirements (rate.req: {drop: zu, inversions: n, negG: g}, any of them; drop and inversions are
  // alternatives when both are given): a layout that meets none of them rates half the excitement. A lap shorter
  // than rate.minTime seconds halves it too. Set from this game's own designs, which all meet them.
  function meetsReq(q, m) {
    var r = q.req;
    if (r) {
      var inv = r.inversions !== undefined && m.inv >= r.inversions;
      if (r.drop !== undefined ? m.hdrop / ZM < r.drop && !inv : r.inversions !== undefined && !inv) return false;
      if (r.negG !== undefined && m.gn > r.negG) return false;
    }
    return !(q.minTime && m.time < q.minTime);
  }

  // Excitement, intensity and nausea from the measured lap. Until the first
  // lap is measured a ride has the modest provisional values of its type.
  function ratings(ride, type) {
    var m = ride.tk.meas, q = type.rate || {}, c = U.clamp;
    if (!m) return { excitement: q.e || 1.5, intensity: q.i || 1, nausea: q.n || 1 };
    var rt = T.rt(ride), v = m.vmax, gp = Math.max(1, m.gp), gn = Math.min(1, m.gn), gl = m.gl, splash = 0, sc = sceneryAlong(rt), i;
    var white = 0;        // white water: rapids and waterfalls
    for (i = 0; i < rt.P.length; i++) { var sq = rt.P[i].def.special; if (sq === 'splash') splash++; else if (sq === 'rapids') white += 0.4; else if (sq === 'fall') white += 0.8; }
    var far = m.trip || m.len;        // (a shuttle covers its track twice, or as far as it got)
    var e = (q.e || 1.5) + c(far / 700, 0, 1) * 1.1 + c(v / 28, 0, 1.2) * 2.2 + c(m.hdrop / 28, 0, 1.2) * 1.5 +
      Math.min(m.drops, 8) * 0.16 + Math.min(m.air, 6) * 0.3 + Math.min(m.inv, 5) * 0.55 + c((gp - 1) / 3, 0, 1) * 0.7 +
      c(gl / 1.4, 0, 1) * 0.35 + Math.min(splash, 2) * 0.5 + Math.min(white, 2.4) * 0.5 + 0.9 * sc / (sc + 60);
    e -= Math.max(0, gp - 5) * 0.9 + Math.max(0, gl - 2.4) * 1.3 + Math.max(0, -1.2 - gn);
    if (far < 120) e *= 0.45 + 0.55 * far / 120;
    var it = (q.i || 1) + c(v / 28, 0, 1.5) * 1.8 + (gp - 1) * 0.5 + (1 - gn) * 0.55 + gl * 0.9 + m.inv * 0.5 +
      c(m.hdrop / 28, 0, 1.5) * 0.9 + Math.min(m.air, 8) * 0.08;
    var na = (q.n || 1) + gl * 0.9 + m.inv * 0.55 + Math.min(m.drops, 10) * 0.08 + Math.max(0, gp - 2.5) * 0.35 +
      Math.min(m.time / 90, 2) * 0.35 + (1 - gn) * 0.3;
    e *= q.em || 1; it *= q.im || 1; na *= q.nm || 1;
    // Operating mode. More circuits than the type's standard: a little more excitement (up to twice the
    // standard), more intensity and nausea; fewer the other way. A faster lift is over sooner and builds
    // less suspense, a slower one a little more. 8 % per m/s (5 % before stage 5): a faster crest gives the
    // riders more airtime, which at 5 % made the fastest lift of pebbleRun more exciting than the standard
    // one with the physics2 step (+5.1 % from the lap's own figures against -4 %; docs/fusion-ports.md
    // s5-physics2).
    var lf = lapsOf(ride, rt) / (type.laps || 1);
    if (lf !== 1) { e *= 1 + 0.12 * (Math.min(lf, 2) - 1); it *= 1 + 0.08 * (lf - 1); na *= 1 + 0.2 * (lf - 1); }
    if (ride.op.lift && type.chainSpeed) e *= 1 - c((liftV(ride, type) - type.chainSpeed) * 0.08, -0.04, 0.1);
    if (physics2()) { e *= 1 + terms(ride, rt).bonus; if (!meetsReq(q, m)) e *= 0.5; }
    if (it > 10) e *= Math.max(0.3, 1 - (it - 10) * 0.22);     // too intense: most guests will not dare
    return { excitement: Math.max(0.3, e), intensity: Math.max(0.2, it), nausea: Math.max(0.1, na) };
  }

  // ----------------------------------------------------------------- failures
  function stall(ride) {
    var tk = ride.tk, i;
    tk.fail = 'stall';
    tk.m = null;
    G.news.post({ kind: 'bad', key: 'track.news.stall', params: { name: R.nameOf(ride) }, focus: { kind: 'ride', id: ride.id } });
    if (ride.status === 'testing') { R.setStatus({ id: ride.id, status: 'closed' }); spawn(ride); return; }
    R.releaseAll(ride, 'breakdown');
    for (i = 0; i < tk.trains.length; i++) tk.trains[i].n = [];
    tk.stall = 1;
    var bk = R.breakDown(ride, 'safety');
    if (bk) bk.hold = false;
  }
  // Walk every rider off (trains stopped out on the line).
  function evacuate(ride) {
    var trains = ride.tk.trains;
    R.releaseAll(ride, 'breakdown');
    for (var i = 0; i < trains.length; i++) { trains[i].n = []; trains[i].ul = 0; if (trains[i].wet) trains[i].wet = 0; }
  }
  // ------------------------------------------------------------------- wrecks
  // After a crash the cars leave the track as loose bodies: thrown on from
  // where they were, tumbling, pulled down onto the land, where they slide,
  // settle on their wheels, side or roof and lie still, against each other
  // where they meet (`apart`). Plain numbers in ride.tk.wreck, stepped by the
  // sim; the scatter comes from a hash of ride, tick and car (no random
  // numbers are drawn), so a crash is the same on every run and whatever the
  // camera shows. The wreck lies there until the ride is rebuilt
  // (track.rebuild) or its track is changed.
  //   wreck: {t: tick of the crash, x, y, z: where it happened, cars: [body], half: distance of a car's two
  //           balls from its middle (m), s: 1 once every car is at rest}
  //   body:  {p: [x, y, z] its turning point (tiles, tiles, zu), v: [per tick], t: forward, u: up (unit vectors in
  //           metres), w: spin (radians per tick), k: 0 the train that ran into the other | 1, c: car number, r: 1 at rest}
  function unit(a) {
    var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    if (l < 1e-9) { a[0] = 1; a[1] = 0; a[2] = 0; return; }
    a[0] /= l; a[1] /= l; a[2] /= l;
  }
  // Turn vector a by the spin w (axis times angle).
  function turn(a, w) {
    var th = Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]);
    if (th < 1e-6) return;
    var kx = w[0] / th, ky = w[1] / th, kz = w[2] / th, co = Math.cos(th), si = Math.sin(th);
    var d = (kx * a[0] + ky * a[1] + kz * a[2]) * (1 - co);
    var x = a[0] * co + (ky * a[2] - kz * a[1]) * si + kx * d, y = a[1] * co + (kz * a[0] - kx * a[2]) * si + ky * d, z = a[2] * co + (kx * a[1] - ky * a[0]) * si + kz * d;
    a[0] = x; a[1] = y; a[2] = z;
  }
  function square(b) {           // up stays at right angles to forward
    var t = b.t, u = b.u;
    unit(t);
    var d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
    u[0] -= d * t[0]; u[1] -= d * t[1]; u[2] -= d * t[2];
    if (u[0] * u[0] + u[1] * u[1] + u[2] * u[2] < 1e-6) { u[0] = -t[2] * t[0]; u[1] = -t[2] * t[1]; u[2] = 1 - t[2] * t[2]; }
    unit(u);
  }
  // list: the trains that are wrecked (the one that ran in first); off: a train that ran off the end of its
  // track instead: its cars fly on at the speed they had.
  function makeWreck(ride, rt, type, list, off) {
    var t = now(), cars = [], n = ride.op.cars, clen = type.car.len, o = {}, mid = {}, a = list[0], b = list[1] || a;
    TR.pose(rt, onTrack(rt, a.s), mid);
    list.forEach(function (tr, k) {
      for (var c = 0; c < n; c++) {
        TR.pose(rt, onTrack(rt, tr.s - (c + 0.5) * clen), o);
        var h = function (q) { return U.hash01(ride.id * 64 + k * 32 + c, t, q); };
        var rx = o.uy * o.tz - o.uz * o.ty, ry = o.uz * o.tx - o.ux * o.tz;        // to the right of travel
        var v, side, up;
        if (off) { v = tr.v * (0.82 + 0.18 * h(1)); side = (h(2) - 0.5) * 3; up = 0.6 + 1.8 * h(3); }
        // the train that ran in keeps some of its speed, the one it hit is shoved on; every other car goes to the other side
        else { v = (k ? (a.v + b.v) * 0.5 : a.v) * (0.3 + 0.4 * h(1)); side = ((c + k) & 1 ? 1 : -1) * (2 + 3.6 * h(2)); up = 2.4 + 3.4 * h(3); }
        cars.push({
          p: [o.x + o.ux * BODY / TM, o.y + o.uy * BODY / TM, o.z + o.uz * BODY / ZM],
          v: [(o.tx * v + rx * side) * DT / TM, (o.ty * v + ry * side) * DT / TM, (o.tz * v + up) * DT / ZM],
          t: [o.tx, o.ty, o.tz], u: [o.ux, o.uy, o.uz],
          w: [(h(4) - 0.5) * 0.36, (h(5) - 0.5) * 0.36, (h(6) - 0.5) * 0.3],
          k: k, c: c, r: 0,
        });
      }
    });
    return { t: t, x: mid.x, y: mid.y, z: mid.z, cars: cars, half: Math.max(0, type.car.len / 2 - CAR_R) };
  }
  // Wrecked cars do not pass through each other. A car is two balls on its long axis; where a ball of the
  // moving car `b` is inside a ball of car `o`, b is pushed out (o too, by half, while it still moves) and
  // loses the speed it had towards o. Returns true when b now lies ON a car that is at rest.
  var CA = [0, 0, 0], CB = [0, 0, 0];
  function ball(b, sg, half, out) {
    out[0] = b.p[0] * TM + b.t[0] * sg * half; out[1] = b.p[1] * TM + b.t[1] * sg * half; out[2] = b.p[2] * ZM + b.t[2] * sg * half;
  }
  function apart(b, o, half) {
    var held = false, min = 2 * CAR_R;
    // (well apart: nothing to do)
    var gx = (b.p[0] - o.p[0]) * TM, gy = (b.p[1] - o.p[1]) * TM, gz = (b.p[2] - o.p[2]) * ZM, far = min + 2 * half;
    if (gx * gx + gy * gy + gz * gz >= far * far) return false;
    for (var i = -1; i <= 1; i += 2) {
      for (var j = -1; j <= 1; j += 2) {
        ball(b, i, half, CA); ball(o, j, half, CB);
        var dx = CA[0] - CB[0], dy = CA[1] - CB[1], dz = CA[2] - CB[2], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= min * min) continue;
        var d = Math.sqrt(d2);
        if (d < 1e-6) { dx = 0; dy = 0; dz = 1; d = 1; }
        dx /= d; dy /= d; dz /= d;
        var push = (min - d) * (o.r ? 1 : 0.5);
        b.p[0] += dx * push / TM; b.p[1] += dy * push / TM; b.p[2] += dz * push / ZM;
        if (!o.r) { o.p[0] -= dx * push / TM; o.p[1] -= dy * push / TM; o.p[2] -= dz * push / ZM; }
        // the speed towards each other is lost (shared between two that both move)
        var vn = ((b.v[0] - o.v[0]) * TM * dx + (b.v[1] - o.v[1]) * TM * dy + (b.v[2] - o.v[2]) * ZM * dz);
        if (vn < 0) {
          var k = o.r ? 1.15 : 0.575;
          b.v[0] -= vn * k * dx / TM; b.v[1] -= vn * k * dy / TM; b.v[2] -= vn * k * dz / ZM;
          if (!o.r) { o.v[0] += vn * k * dx / TM; o.v[1] += vn * k * dy / TM; o.v[2] += vn * k * dz / ZM; }
          b.w[0] *= 0.8; b.w[1] *= 0.8; b.w[2] *= 0.8;
        }
        if (o.r && dz > 0.5) held = true;
      }
    }
    return held;
  }
  function wreckStep(ride, t) {
    var tk = ride.tk, wk = tk.wreck, cars = wk.cars, gz = GRAV * DT * DT / ZM, half = wk.half || 0, moving = 0, j;
    if (wk.s) return;                                // every car has come to rest
    var late = t - wk.t >= 2 * WRECK;                // (nothing slides for ever)
    for (var i = 0; i < cars.length; i++) {
      var b = cars[i];
      if (b.r) continue;
      if (late) { b.r = 1; continue; }
      moving++;
      var p = b.p, v = b.v, w = b.w, bt = b.t, bu = b.u, held = false;
      v[2] -= gz;
      p[0] = U.clamp(p[0] + v[0], 0.3, M.W - 0.3); p[1] = U.clamp(p[1] + v[1], 0.3, M.H - 0.3); p[2] += v[2];
      turn(bt, w); turn(bu, w);
      for (j = 0; j < cars.length; j++) if (j !== i && apart(b, cars[j], half)) held = true;
      var x = Math.floor(p[0]), y = Math.floor(p[1]), ground = Math.max(M.surfaceZ(p[0], p[1]), M.waterZ(x, y)) + BODY / ZM;
      if (p[2] <= ground || held) {
        if (p[2] < ground) p[2] = ground;
        if (v[2] < -0.1) {             // it lands and bounces once or twice
          v[2] *= -0.28; v[0] *= 0.7; v[1] *= 0.7;
          w[0] *= 0.6; w[1] *= 0.6; w[2] *= 0.6;
        } else {                        // it slides, and settles on its wheels, its side or its roof
          v[2] = 0; v[0] *= 0.8; v[1] *= 0.8;
          w[0] *= 0.7; w[1] *= 0.7; w[2] *= 0.7;
          var lie = bu[2] > 0.5 ? 1 : bu[2] < -0.5 ? -1 : 0;
          bt[2] *= 0.75;
          bu[2] += (lie - bu[2]) * 0.25;
          if (v[0] * v[0] + v[1] * v[1] < 4e-6 && Math.abs(bt[2]) < 0.02 && Math.abs(bu[2] - lie) < 0.02) {
            // still: level, and exactly upright, on its side or upside down
            v[0] = v[1] = 0; w[0] = w[1] = w[2] = 0;
            bt[2] = 0; unit(bt);
            var sg = bu[1] * bt[0] - bu[0] * bt[1] >= 0 ? 1 : -1;
            bu[0] = lie ? 0 : -bt[1] * sg; bu[1] = lie ? 0 : bt[0] * sg; bu[2] = lie;
            b.r = 1;
            continue;
          }
        }
      }
      square(b);
    }
    if (!moving) { wk.s = 1; R.touch(ride); }
  }
  // What a crash costs before the ride can run again: a share of what it cost to build.
  function rebuildFee(ride) { return Math.max(5000, Math.round(ride.cost * REBUILD / 100) * 100); }
  // A crash, however it came about: `list` holds the trains that met (the one that ran in first), or the one
  // train that left its track (off). Riders of those trains are casualties, everybody else is let off, the
  // ride closes, the cars lie where they fell (tk.wreck) and the ride cannot run again until the wreck has
  // been cleared and the trains replaced, which costs tk.rb (rides.rebuild in the ride window).
  function crash(ride, list, rt, type, off) {
    var tk = ride.tk, ids = [], i, a = list[0];
    for (i = 0; i < list.length; i++) { ids = ids.concat(list[i].n); list[i].n = []; }
    var GU = G.guests;
    for (i = 0; i < ids.length; i++) {
      R.release(ride, ids[i], 'crash');
      var g = GU && GU.get && GU.remove ? GU.get(ids[i]) : null;      // casualties leave the park for good
      if (g) GU.remove(g);
    }
    R.releaseAll(ride, 'breakdown');
    for (i = 0; i < tk.trains.length; i++) tk.trains[i].n = [];
    // everybody who stands near enough to see it is shaken
    var at = {};
    TR.pose(rt, onTrack(rt, a.s), at);
    if (GU && GU.near && GU.mood) GU.near(at.x, at.y, SHOCK, function (w) { GU.mood(w, -8, 'sawCrash', ride.id); });
    tk.crashed = now();
    tk.fail = 'crash';
    tk.rb = rebuildFee(ride);
    // The wreck takes the place of the breakdown that may have caused it: the rebuild puts brakes and trains
    // in order, so no mechanic is sent for, and none announces a wrecked ride as working again.
    if (ride.broken) ride.broken = null;
    // A ride that has crashed is not as good as new any more: neither it nor its pieces sell at full price.
    ride.pre = 1;
    for (i = 0; i < tk.ps.length; i++) tk.ps[i].u = -1;
    if (ride.st.pop > 0) ride.st.pop *= 0.25;
    G.news.post({
      kind: 'bad', key: (off ? 'track.news.off' : 'track.news.crash') + (ids.length > 1 ? '' : ids.length),
      params: { name: R.nameOf(ride), n: ids.length }, focus: { kind: 'ride', id: ride.id },
    });
    if (ids.length && G.park && G.park.reportAccident) G.park.reportAccident(1 + Math.min(2, ids.length / 8));
    G.events.emit('rideCrash', ride, { casualties: ids.length, guests: ids, off: !!off });
    G.sfx('ride.crash', R.centre(ride));
    R.setStatus({ id: ride.id, status: 'closed' });
    // The trains are a wreck now; any other train stops where it is until the trains are put back.
    var wk = makeWreck(ride, rt, type, list, off), rest = [];
    for (i = 0; i < tk.trains.length; i++) if (list.indexOf(tk.trains[i]) < 0) { tk.trains[i].st = 'idle'; tk.trains[i].v = 0; rest.push(tk.trains[i]); }
    tk.trains = rest;
    tk.m = null;
    tk.wreck = wk;
    ride.ph = 'idle';
    R.touch(ride);
  }

  // ------------------------------------------------------------------ photo points
  // A train whose middle passes a camera (rt.photos, the pieces 'pho') is photographed: event
  // `ridePhoto (ride, { piece, k, train, guests: [ids], x, y, z })`, once per train and pass, riders or not.
  // `s` is where the front stood before this tick, `ds` how far it moves in it. Nothing else happens here:
  // selling the pictures belongs to whoever listens.
  function photos(ride, rt, tr, idx, s, ds, len) {
    var mid = s - len / 2;
    for (var i = 0; i < rt.photos.length; i++) {
      var ph = rt.photos[i], d = rt.closed ? fwd(mid, ph.s, rt.L) : ph.s - mid;
      if (d <= 0 || d > ds) continue;
      var pp = rt.P[ph.i], o = {};
      TR.pose(rt, ph.s, o);
      G.events.emit('ridePhoto', ride, { piece: ph.i, k: pp.k, train: idx, guests: tr.n.slice(), x: o.x, y: o.y, z: o.z });
    }
  }

  // ------------------------------------------------------------------ soaking
  // A boat that hits a splash piece at speed soaks its riders (train.wet). They
  // say so when they get off, and for SOAK ticks the ride remembers them in
  // ride.tk.wet = [guest id, dry at tick, ...] so that they can be shown dripping.
  function soak(ride, id) {
    var tk = ride.tk, GU = G.guests, g = GU && GU.get ? GU.get(id) : null;
    (tk.wet || (tk.wet = [])).push(id, now() + SOAK);
    if (g && GU.say) GU.say(g, 'splashed', ride.id);
  }
  function dry(tk, t) {
    var w = tk.wet, k = 0;
    for (var i = 0; i < w.length; i += 2) if (w[i + 1] > t) { w[k++] = w[i]; w[k++] = w[i + 1]; }
    w.length = k;
    if (!k) delete tk.wet;
  }

  // ------------------------------------------------------------------- trains
  // Does a train with riders stand still out on the line (held behind the platform)?
  function heldBehind(trains, self) {
    for (var i = 0; i < trains.length; i++) {
      var o = trains[i];
      if (o !== self && o.st === 'run' && o.v === 0 && o.n.length) return true;
    }
    return false;
  }
  // The destinations of a train's riders, in step with tr.n (a save made before there were any, or
  // riders taken off by another road: nobody has one, and everybody gets off at the next exit).
  function dests(tr) {
    var d = tr.d;
    if (!d || d.length !== tr.n.length) { d = tr.d = []; for (var i = 0; i < tr.n.length; i++) d.push(-1); }
    return d;
  }
  // Index of a rider who gets off at this station (from the back: the others keep their seats), or -1.
  function offHere(tr, ro, here, all) {
    if (!ro.out[here]) return -1;
    var d = dests(tr);
    for (var i = d.length - 1; i >= 0; i--) if (all || d[i] === here || d[i] < 0 || !ro.out[d[i]]) return i;
    return -1;
  }
  function arrive(ride, rt, tr, idx, t, whole) {
    var ro = roles(ride, rt), m = ride.tk.m;
    tr.st = 'load'; tr.v = 0; tr.w = t; tr.lb = t; tr.fb = 0; tr.sc = 0;
    tr.ul = ro.one ? (tr.n.length && tr.hp === ro.exit ? 1 : 0) : offHere(tr, ro, tr.hp, false) >= 0 ? 1 : 0;
    if (idx === 0 && m && (whole || m.d >= rt.L - 2)) finishMeasure(ride, rt);      // (a stop on the way does not end the lap)
    if (tr.hp === ro.ent) ride.st.cycles++;
  }
  // rx: what a breakdown makes the ride do (R.reactionOf), null while it runs: no train leaves, and riders
  // get off at the platform (except with failed brakes, which nobody notices there).
  function loadStep(ride, type, rt, tr, idx, t, rx) {
    var tk = ride.tk, trains = tk.trains, n = tr.n.length, len = trainLen(ride, type), ro = roles(ride, rt), here = tr.hp;
    var qIn = ro.one ? (here === ro.ent ? ride : null) : ro['in'][here] || null, qOut = ro.one ? (here === ro.exit ? ride : null) : ro.out[here] || null;
    tr.v = 0;
    // (ul: 1 riders for this platform get off, 2 everybody as the ride shuts, 3 everybody as it broke down)
    if ((ride.status === 'closed' || (rx && rx !== 'brakes')) && n && !tr.ul && qOut) tr.ul = ride.status === 'closed' ? 2 : 3;
    if (tr.ul) {
      var k = ro.one ? n - 1 : offHere(tr, ro, here, tr.ul >= 2);
      if (k < 0) { tr.ul = 0; tr.w = t; tr.lb = t; if (tr.wet && !n) tr.wet = 0; }
      else if ((t - tr.w) % UNLOAD_TICKS === 0) {
        var off = tr.n[k];
        tr.n.splice(k, 1);
        if (tr.d) tr.d.splice(k, 1);
        if (tr.wet) soak(ride, off);
        R.release(ride, off, tr.ul === 2 ? 'closed' : tr.ul === 3 ? 'breakdown' : 'done', qOut);
      }
      return;
    }
    if (rx) return;
    var go = false, cap = ride.op.cars * type.car.seats;
    if (ride.status === 'closed') go = n > 0 || (ride.riders.length > 0 && trains.length > 1);   // on to the exit; make room for trains still out
    else if (ride.status === 'testing') go = t - tr.w >= TEST_GAP;
    else if (!qIn) go = t - tr.w >= DWELL;                            // nobody boards here: a short stop
    else {
      if (n < cap && qIn.queue.length && t - tr.lb >= BOARD_TICKS) {
        var id = R.boardNext(qIn);
        if (id) {
          if (!ro.one) { var dq = R.destFor(ride, id, qIn), dh = dq ? ro.at[dq.id] : -1; dests(tr).push(dh === undefined ? -1 : dh); }
          if (!n) tr.fb = t;
          tr.lb = t; tr.n.push(id); n++;
        }
      }
      if (n >= cap) go = t - tr.lb >= BOARD_TICKS;
      else if (n > 0) {
        var w = t - tr.fb, need = ride.op.load === 'full' ? cap : ride.op.load === 'half' ? Math.ceil(cap / 2) : 1;
        if (n >= need && w >= ride.op.minWait && t - tr.lb >= BOARD_TICKS * 3) go = true;
        if (ride.op.maxWait > 0 && w >= ride.op.maxWait) go = true;
      } else if (ro.ins > 1 && t - tr.w >= LINE_DWELL && !qIn.queue.length) {
        go = true;                 // a line with several entrances: an empty train goes on to where somebody may wait
      } else if (t - tr.w >= EMPTY_GRACE && !qIn.queue.length) {
        // An empty train leaves when one with riders waits behind it, and once
        // on a ride opened without a test run: until a lap is measured the
        // ride has only the modest ratings of its type, and where guests want
        // thrills nobody would ever board to change that.
        go = heldBehind(trains, tr) || (idx === 0 && !tk.meas && !tk.m && !tk.fail);
      }
    }
    if (!go || racing(ride, type)) return;                 // (a race starts all karts together: raceStart)
    if (type.powered) {
      if (trains.length > 1) {
        var o = trains[(idx + trains.length - 1) % trains.length];
        if (fwd(tr.s, wrap(o.s - len, rt.L), rt.L) < GAP + 1) return;
      }
    } else {
      if (occupied(rt, trains, tr.hp, tr, len)) return;
    }
    if (type.shuttle) { tr.st = 'run'; tr.sh = 1; tr.lap = 0; tr.v = 0; tr.sc = 0; tr.w = t; }      // the launch
    else { tr.hp = (tr.hp + 1) % rt.holds.length; tr.st = 'run'; tr.lap = 0; tr.v = 0.4; tr.sc = 0; }
    if (idx === 0 && here === stationHold(rt) && (ride.status === 'testing' || !tk.meas || tk.rem)) startMeasure(ride, rt, tr);
    G.sfx('ride.start', R.centre(ride));
  }

  // ------------------------------------------------------------ go-kart races
  // Lift Hill Tycoon's two-lane kart races with overtaking (A10 in docs/fusion-ports.md; A
  // src/16_vehicles.js:28-34, 836-846, 1230-1450). A type with `race: true` drives in two lanes, -1 and +1
  // (tr.ln, moving towards tr.lg by LANE_STEP a tick: a change takes a second; lane -1 runs along the pit
  // side). Two karts touch only while their lanes are less than LANE_HIT apart, where they are or where
  // either is heading (a kart changing lanes takes up both), so the spacing rule (GAP) holds between karts
  // in the same lane: kartAhead. A kart closing on a slower one swings out into the other lane when that
  // is clear (laneFree) and stays there. ride.op.mode: 'race' (the karts stand two abreast on the
  // platform, the grid, and start together; the first kart over the line after its laps wins, and the
  // others end the race as they next cross it, tr.le) or 'continuous', the standard: free laps, each kart
  // leaving when it is ready, one behind the other in a single file, exactly as before the races came (no
  // lanes; docs/fusion-ports.md A10 says why). Heading home from a race, a kart picks the lane it parks in
  // on the grid (tr.fl): its own while that has room. tk.kr keeps the stats of the races (raceStats).
  var LANE_STEP = 1 / 15, LANE_HIT = 1.5, PIT = -1;
  var FIN_D = 24;       // a kart on its way home picks its parking lane this far before the station (m)
  var PASS_GAP = 5.2;   // a kart this close behind a slower one tries to get past (m) ...
  var PASS_DV = 0.25;   // ... when its own pace beats the other's speed by this much (m/s)
  var ROOM = 1;         // a lane is clear where the karts in it are GAP + ROOM away, and their braking distance (m) ...
  var KART_DECEL = 7;   // ... at this deceleration (m/s2)
  var PASS_WIN = 12;    // one kart getting past another closer than this is an overtake (m)
  var KART_MODES = ['race', 'continuous'];
  function racing(ride, type) { return !!type.race && ride.op.mode !== 'continuous'; }
  function laneOf(tr) { return tr.ln === undefined ? PIT : tr.ln; }
  function laneGoal(tr) { return tr.lg === undefined ? laneOf(tr) : tr.lg; }
  function laneHit(a, b) { return Math.abs(a - b) < LANE_HIT; }
  function meet(a, b) {
    var al = laneOf(a), at = laneGoal(a), bl = laneOf(b), bt = laneGoal(b);
    return laneHit(al, bl) || laneHit(al, bt) || laneHit(at, bl) || laneHit(at, bt);
  }
  // the lane (-1 / +1) a kart is in or heading for; the middle counts as the pit lane
  function side(tr) { var g = laneGoal(tr); return g > 0 || (g === 0 && laneOf(tr) > 0) ? 1 : PIT; }
  function sdiff(a, b, L) { var d = fwd(a, b, L); return d > L / 2 ? d - L : d; }
  // Karts of length len one behind the other in one lane of the shortest station; the grid holds two a row.
  function laneCap(rt, len) { return Math.max(1, Math.floor((stationLen(rt) - 0.3 - len) / (len + GAP) + 1e-9) + 1); }
  // The lap at which a kart heads for the platform: its race's (tr.le, cut short once there is a winner), else the ride's.
  function endLap(tr, laps) { return tr.le > 0 ? Math.min(tr.le, laps) : laps; }
  // A vehicle's pace (m/s): the type's speed, more or less (type.speedVar) by the vehicle, and in a race
  // by its driver: every guest drives at a pace of his own, so the field comes home in another order each
  // race and the next grid is never sorted by pace. An empty kart, and the one a test lap measures (the
  // first), go at the kart's own pace.
  function pace(ride, type, tr, idx) {
    var who = tr.n.length && racing(ride, type) && !(idx === 0 && ride.tk.m) ? tr.n[0] : idx;
    return type.powered * (1 + (U.hash(who, ride.id, 5) % 1000 / 1000 - 0.5) * (type.speedVar || 0));
  }
  // The nearest kart ahead that kart idx can run into: {j (-1: none), gap (m, from its front to that kart's tail)}.
  var AH = { j: -1, gap: 1e9 };
  function kartAhead(rt, trains, idx, len) {
    var tr = trains[idx], L = rt.L;
    AH.j = -1; AH.gap = 1e9;
    for (var k = 0; k < trains.length; k++) {
      if (k === idx || !meet(tr, trains[k])) continue;
      var f = fwd(tr.s, trains[k].s, L);
      if (f < 1e-6 && k > idx) continue;              // (side by side in one lane: the lower number is ahead)
      if (f - len < AH.gap) { AH.gap = f - len; AH.j = k; }
    }
    return AH;
  }
  function room(dv) { return GAP + ROOM + (dv > 0 ? dv * dv / (2 * KART_DECEL) : 0); }
  // May kart k move into lane L now? Every kart in (or heading into) L must be clear of it along the track.
  function laneFree(rt, trains, k, L, len) {
    var tr = trains[k], v = Math.max(0, tr.v);
    for (var m = 0; m < trains.length; m++) {
      var o = trains[m];
      if (m === k || (!laneHit(laneOf(o), L) && !laneHit(laneGoal(o), L))) continue;
      var dd = sdiff(tr.s, o.s, rt.L), ov = Math.max(0, o.v);
      if (dd >= 0 ? dd - len < room(v - ov) : -dd - len < room(ov - v)) return false;
    }
    return true;
  }
  // Karts other than k parked in lane L, or heading there.
  function laneLoad(trains, k, L) {
    var c = 0;
    for (var m = 0; m < trains.length; m++) if (m !== k && (trains[m].fl || (trains[m].st === 'load' ? side(trains[m]) : 0)) === L) c++;
    return c;
  }
  // A kart heading home from a race picks its parking lane: its own while that has room on the grid, else the
  // other one once it is clear alongside.
  function finishLane(rt, trains, k, cap, len) {
    var tr = trains[k], own = side(tr);
    if (tr.fl) return;
    if (laneLoad(trains, k, own) < cap) { tr.fl = tr.lg = own; return; }
    if (laneLoad(trains, k, -own) < cap && laneFree(rt, trains, k, -own, len)) tr.fl = tr.lg = -own;
  }
  // Once a tick before the karts of a race move: who changes lanes.
  function kartLanes(ride, type, rt, trains) {
    var L = rt.L, h = rt.holds[stationHold(rt)], len = trainLen(ride, type), cap = laneCap(rt, len), laps = lapsOf(ride, rt);
    for (var k = 0; k < trains.length; k++) {
      var tr = trains[k];
      if (tr.ln === undefined) tr.ln = PIT;
      if (tr.lg === undefined) tr.lg = tr.ln;
      if (tr.st === 'run' && !tr.smk) {
        var le = endLap(tr, laps);
        if (tr.fl || tr.lap >= le || (tr.lap + 1 >= le && fwd(tr.s, h.s0, L) < FIN_D)) finishLane(rt, trains, k, cap, len);
        else if (tr.ln === tr.lg) {
          var ah = kartAhead(rt, trains, k, len), to = -side(tr);
          if (ah.j >= 0 && ah.gap < PASS_GAP && pace(ride, type, tr, k) > trains[ah.j].v + PASS_DV && laneFree(rt, trains, k, to, len)) tr.lg = to;
        }
      }
      var d = tr.lg - tr.ln;
      tr.ln = Math.abs(d) <= LANE_STEP + 1e-9 ? tr.lg : Math.round((tr.ln + (d > 0 ? LANE_STEP : -LANE_STEP)) * 1e4) / 1e4;
    }
  }
  function raceStats(tk) { return tk.kr || (tk.kr = { n: 0, done: 0, ov: 0, bl: 0, cur: null, last: null }); }
  function kartOut(tr, laps) { tr.le = laps; tr.fl = 0; tr.lk = -1; }
  // A race starts once every kart stands on the grid (nobody getting off, no lane change under way) and
  // the departure rules of the platform, taken over the whole field, say so.
  function raceStart(ride, type, rt, t) {
    var tk = ride.tk, trains = tk.trains, n = 0, w = 0, lb = 0, fb = 1e15, i, tr, go;
    if (ride.status === 'closed') return;
    for (i = 0; i < trains.length; i++) {
      tr = trains[i];
      if (tr.st !== 'load' || tr.ul || laneOf(tr) !== laneGoal(tr)) return;
      n += tr.n.length;
      if (tr.n.length && tr.fb < fb) fb = tr.fb;
      if (tr.lb > lb) lb = tr.lb;
      if (tr.w > w) w = tr.w;
    }
    var cap = trains.length * ride.op.cars * type.car.seats;
    if (ride.status === 'testing') go = t - w >= TEST_GAP;
    else if (n >= cap) go = t - lb >= BOARD_TICKS;
    else if (n > 0) {
      var wt = t - fb, need = ride.op.load === 'full' ? cap : ride.op.load === 'half' ? Math.ceil(cap / 2) : 1;
      go = (n >= need && wt >= ride.op.minWait && t - lb >= BOARD_TICKS * 3) || (ride.op.maxWait > 0 && wt >= ride.op.maxWait);
    } else go = t - w >= EMPTY_GRACE && !ride.queue.length && !tk.meas && !tk.m && !tk.fail;     // (an untested ride: see loadStep)
    if (!go) return;
    var kr = raceStats(tk), laps = lapsOf(ride, rt);
    kr.n++; kr.cur = { t0: t, ov: 0, bl: 0 };
    for (i = 0; i < trains.length; i++) {
      tr = trains[i];
      tr.hp = (tr.hp + 1) % rt.holds.length; tr.st = 'run'; tr.lap = 0; tr.v = 0.4; tr.sc = 0;
      kartOut(tr, laps);
    }
    if (ride.status === 'testing' || !tk.meas || tk.rem) startMeasure(ride, rt, trains[0]);
    G.sfx('ride.start', R.centre(ride));
  }
  // A kart crossed the line: its lap time, and in a race on its last lap the winner. The race is over then:
  // every other kart ends it as it next crosses the line, or now where it already has.
  function kartLine(ride, rt, tr, idx, t, laps) {
    var tk = ride.tk, kr = raceStats(tk), h = rt.holds[stationHold(rt)];
    if (tr.lk >= 0) {
      var lt = t - tr.lk;
      if (!kr.bl || lt < kr.bl) kr.bl = lt;
      if (kr.cur && (!kr.cur.bl || lt < kr.cur.bl)) kr.cur.bl = lt;
    }
    tr.lk = t;
    if (!kr.cur || !(tr.le > 0) || tr.lap < endLap(tr, laps)) return;
    kr.last = { w: idx, g: tr.n.length ? tr.n[0] : 0, t: t - kr.cur.t0, ov: kr.cur.ov, bl: kr.cur.bl };
    kr.done++; kr.cur = null;
    var trains = tk.trains;
    for (var k = 0; k < trains.length; k++) {
      var o = trains[k];
      if (o !== tr && o.st === 'run') o.le = Math.min(endLap(o, laps), o.s <= h.s ? o.lap : o.lap + 1);
    }
    G.events.emit('kartRaceWon', ride, kr.last);
  }
  // After the karts moved: count who got past whom (PRE, WAS: where each was and whether it ran before).
  var PRE = [], WAS = [];
  function kartPasses(ride, rt, trains) {
    var L = rt.L, kr = null;
    for (var a = 0; a < trains.length; a++) {
      if (!WAS[a] || trains[a].st !== 'run') continue;
      for (var b = 0; b < trains.length; b++) {
        if (b === a || !WAS[b] || trains[b].st !== 'run') continue;
        var d0 = sdiff(PRE[a], PRE[b], L), d1 = sdiff(trains[a].s, trains[b].s, L);
        if (d0 > 0 && d1 <= 0 && d0 < PASS_WIN && d1 > -PASS_WIN) { kr = kr || raceStats(ride.tk); kr.ov++; if (kr.cur) kr.cur.ov++; }
      }
    }
  }

  // Average slope (rt.TZ) under the cars of a train whose front is at s, on a circuit.
  function slopeUnder(rt, s, cars, clen) {
    var sum = 0;
    for (var i = 0; i < cars; i++) sum += rt.TZ[T.segAt(rt, wrap(s - (i + 0.5) * clen, rt.L))];
    return sum / cars;
  }
  // Where the brake run under s ends (metres along the circuit), or -1 when s is on no brake run.
  function brakeRunEnd(rt, s) {
    var pi = rt.PI[T.segAt(rt, s)];
    for (var j = 0; j < rt.holds.length; j++) { var h = rt.holds[j]; if (h.kind === 'brake' && pi >= h.a && pi < h.b) return rt.P[h.b - 1].s1; }
    return -1;
  }
  // physics2: how hard a brake run brakes a train at speed v that is d metres from its end: what brings it down
  // to the run's speed there, no less than BRAKE_MIN and no more than 3 g (Lift Hill Tycoon's brake profile).
  function brakeDecel(v, cap, d) {
    var need = d > 0.01 ? (v * v - cap * cap) / (2 * d) : BRAKE_MAX;
    return need < BRAKE_MIN ? BRAKE_MIN : need > BRAKE_MAX ? BRAKE_MAX : need;
  }
  // The g forces at the middle of a train whose front is at s, into o: {v: vertical, l: lateral (> 0 to the right)}.
  var GF = { v: 1, l: 0 };
  function gAt(rt, s, v, len, o) {
    var i = T.segAt(rt, onTrack(rt, s - len / 2));
    o.v = (v * v * rt.KU[i] + GRAV * rt.UZ[i]) / GRAV; o.l = (v * v * rt.KR[i] + GRAV * rt.RZ[i]) / GRAV;
    return o;
  }
  // One tick of the pendulum of a train with swinging cars (type.swing): toward the felt force, damped.
  function swingStep(ride, type, rt, tr) {
    var len = trainLen(ride, type), g = gAt(rt, tr.s, tr.v, len, GF), max = type.swing, arm = (type.hangDepth || 3) * ZM;
    // (the cars hang along the force their riders feel: away from the centre of a turn, so against the
    // lateral acceleration). The target is not clamped: where the force leans further out than the arm
    // may swing, the arm rests on its stop (stop = 1) and the riders feel the rest sideways (measure).
    var target = Math.atan2(-g.l, Math.max(0.05, g.v));
    var phi = tr.sw || 0, w = tr.swv || 0, f = GRAV * Math.sqrt(g.l * g.l + g.v * g.v), w0 = Math.sqrt(Math.max(0.5, f) / arm);
    var n = Math.max(1, Math.ceil(DT * w0 / 0.05)), h = DT / n, stop = 0;
    for (var k = 0; k < n; k++) {
      w += (-w0 * w0 * Math.sin(phi - target) - 2 * SWING_DAMP * w0 * w) * h;
      phi += w * h;
      stop = 0;
      if (phi > max) { phi = max; if (w > 0) w = 0; stop = 1; } else if (phi < -max) { phi = -max; if (w < 0) w = 0; stop = 1; }
    }
    tr.sw = Math.round(phi * 1e6) / 1e6; tr.swv = Math.round(w * 1e6) / 1e6; tr.sws = stop;
  }
  // One tick of a moving train. Returns true when the ride's state was reset (stall).
  // rx: what the ride's breakdown makes it do (R.reactionOf), null while it runs.
  function step(ride, type, rt, tr, idx, t, rx) {
    var tk = ride.tk, trains = tk.trains, L = rt.L, cars = ride.op.cars, clen = type.car.len, len = cars * clen;
    var v = tr.v, s = tr.s, powered = type.powered, i, d, laps = lapsOf(ride, rt), bf = rx === 'brakes', ds = null;
    var pf = rt.P[rt.PI[T.segAt(rt, s)]], sp = pf.def.special;
    // What the front stands on: 1 station, 2 brake, 3 chain, 4 splash (brakes and chains also grip any other car).
    var hk = sp === 'station' ? 1 : sp === 'brake' ? 2 : (pf.fl & 1) ? 3 : sp === 'splash' ? 4 : 0;
    var limit = 1e9, stopHere = false, h = null, home = false;      // home: the hold point ahead is a station it calls at
    if (powered) {
      var target = pace(ride, type, tr, idx);
      if (hk === 1) target = Math.min(target, 2.5);
      v += U.clamp(target - v, -3 * DT, 1.2 * DT);
      var race = racing(ride, type);
      if (race) laps = endLap(tr, laps);
      if (race && trains.length > 1) limit = Math.max(0, kartAhead(rt, trains, idx, len).gap - GAP);
      else if (trains.length > 1) {
        var o = trains[(idx + trains.length - 1) % trains.length];
        d = fwd(s, wrap(o.s - len, L), L);
        if (d > L - len - GAP) d -= L;
        limit = Math.max(0, d - GAP);
      }
      if (rt.holds.length > 1 || tr.lap >= laps) {               // the next station (after its laps on a circuit with one)
        h = rt.holds[tr.hp];
        home = true;
        d = fwd(s, h.s, L);
        if (d <= h.s - h.s0 + 0.01) { stopHere = true; if (d < limit) limit = d; }
      }
      var pm = Math.sqrt(8 * limit);
      if (v > pm) v = pm;
    } else {
      var sum = 0, chain = hk === 3, slb = pf.def.special === 'brake' && pf.def.s0 !== 0, boost = sp === 'booster';
      for (i = 0; i < cars; i++) {
        var ci = T.segAt(rt, wrap(s - (i + 0.5) * clen, L));
        sum += rt.TZ[ci];
        var pc = rt.P[rt.PI[ci]];
        if (pc.fl & 1) chain = true;
        else if (pc.def.special === 'brake') { if (!hk) hk = 2; if (pc.def.s0) slb = true; }
        else if (!hk && pc.def.special === 'station') hk = 1;
        else if (pc.def.special === 'booster') boost = true;
      }
      // (a lift that has failed holds what is on it and pulls nothing; with the pump down the water stands)
      var cv = rx === 'lift' ? 0 : liftV(ride, type), bv = boostV(ride);
      var fw = rx === 'pump' ? 0 : sp === 'rapids' ? type.flow * RAPIDS : type.flow;
      // Brakes cap the speed; their drive tyres (and the station's) push a slow train on.
      var cap = bf ? 0 : hk === 2 ? type.brakeSpeed : hk === 1 ? STATION_V : 0;
      if (physics2()) {
        // Substeps where the train moves more than half a sample spacing in a tick; the slope under the
        // cars is looked up again at every substep.
        var nsub = Math.min(MAX_SUB, Math.max(1, Math.ceil(Math.abs(v) * DT / (SPACING / 2)))), hh = DT / nsub, sl = s;
        var be = cap && hk === 2 ? brakeRunEnd(rt, s) : -1;
        for (var q = 0; q < nsub; q++) {
          var v0 = v, gm = q ? slopeUnder(rt, sl, cars, clen) : sum / cars;
          v -= GRAV * gm * hh;
          var rs = (type.friction * GRAV + type.drag * v * v) * hh;
          v = v > 0 ? Math.max(0, v - rs) : Math.min(0, v + rs);
          if (chain && v < cv) v = Math.min(cv, Math.max(v, v0 + CHAIN_ACC * hh));      // the chain pulls, it does not snap
          if (boost && v < bv) v = Math.min(bv, v + BOOST_ACC * hh);
          if (fw && v < fw && gm < 0.05) v = Math.min(fw, Math.max(0, v) + 1.5 * hh);
          if (cap) {
            var g2 = slb ? GRAV * gm * hh : 0;
            if (v > cap) v = Math.max(cap, v - (be >= 0 ? brakeDecel(v, cap, fwd(sl, be, L)) : BRAKE) * hh + Math.min(0, g2));
            else if (v < cap * 0.8) v = Math.min(cap * 0.8, Math.max(0, v) + 2 * hh + Math.max(0, g2));
          }
          if (hk === 4 && v > 3.5) v = Math.max(3.5, v - SPLASH_DRAG * (v * v - 12.25) * hh);
          sl += v * hh;
        }
        ds = sl - s;
      } else {
        v -= GRAV * (sum / cars) * DT;
        var res = (type.friction * GRAV + type.drag * v * v) * DT;
        v = v > 0 ? Math.max(0, v - res) : Math.min(0, v + res);
        if (chain && v < cv) v = cv;
        if (boost && v < bv) v = Math.min(bv, v + BOOST_ACC * DT);
        // the water carries boats along, faster through rapids
        if (fw && v < fw && sum < 0.05 * cars) v = Math.min(fw, Math.max(0, v) + 1.5 * DT);
        // (Brakes on a slope, slb, also carry the weight of the train: what the slope gave or took in this tick
        // is taken back, so they slow a train on a descent and push one up a rise as they do on the level.)
        var gs = slb ? GRAV * (sum / cars) * DT : 0;
        if (cap) { if (v > cap) v = Math.max(cap, v - BRAKE * DT + Math.min(0, gs)); else if (v < cap * 0.8) v = Math.min(cap * 0.8, Math.max(0, v) + 2 * DT + Math.max(0, gs)); }
        if (hk === 4 && v > 3.5) v -= (v - 3.5) * 0.1;
      }
      if (hk === 4 && v > 2.5 && tr.n.length) tr.wet = 1;      // through the splash: everybody on board is soaked
      if ((sp === 'rapids' || sp === 'fall') && v > 0.5 && tr.n.length) tr.wet = 1;      // ... and in white water
      h = rt.holds[tr.hp];
      d = fwd(s, h.s, L);
      // The station stops a train that has done its circuits (tr.lap counts them: a circuit begins with the
      // station). On an earlier circuit the station is a block like any other: the train runs through unless
      // the track ahead is taken. (With a single hold point the train has just left it when lap is 0.)
      home = h.kind === 'station' && tr.lap >= laps;
      // (a hold point too close to the one before it holds nobody: see stops)
      var must = !stops(rt, len)[tr.hp] ? false : bf ? h.kind === 'chain' : home ? true : h.kind === 'station' && rt.holds.length < 2 && tr.lap < 1 ? false : occupied(rt, trains, tr.hp, tr, len);
      if (must && d <= h.s - h.s0 + 0.3) {
        stopHere = true;
        limit = d;
        var vm = Math.sqrt(2 * BRAKE * d);
        if (v > vm) { v = vm; if (ds !== null && ds > v * DT) ds = v * DT; }
      }
      // Rolling back or crawling where nothing can push the train: a stall. (Not while a breakdown stops the
      // lift or the water: the train waits there for the mechanic.)
      if (!hk && !chain && !boost && rx !== 'lift' && rx !== 'pump') {
        if (v < -0.05) tr.sc += 2; else if (v < 0.3) tr.sc++; else if (tr.sc > 0) tr.sc--;
        if (tr.sc > STALL) { stall(ride); return true; }
      } else tr.sc = 0;
    }
    if (ds === null) ds = v * DT;
    if (ds >= limit) { ds = Math.max(0, limit); v = 0; }
    else if (!powered && ds > 0 && ds >= d) tr.hp = (tr.hp + 1) % rt.holds.length;       // passed a hold point that let it through
    if (ds > 0 && rt.photos.length) photos(ride, rt, tr, idx, s, ds, len);
    s += ds;
    var line = false;
    if (s >= L) { s -= L; tr.lap++; line = true; } else if (s < 0) { s += L; tr.lap--; }
    tr.s = s; tr.v = v;
    if (line && racing(ride, type)) kartLine(ride, rt, tr, idx, t, lapsOf(ride, rt));
    if (idx === 0 && tk.m) {
      measure(ride, rt, tr, ds, len);
      if (tk.m.d >= L - 0.3 && !(stopHere && home)) finishMeasure(ride, rt);
    }
    if (v === 0 && stopHere) {
      if (powered) { if (fwd(h.s0, s, L) >= len - 0.01 && fwd(s, h.s, L) <= h.s - h.s0) arrive(ride, rt, tr, idx, t); }
      else if (home && fwd(s, h.s, L) < 0.02) arrive(ride, rt, tr, idx, t);
    }
    return false;
  }
  // --------------------------------------------------------------- cable rides
  // A chairlift (type.cable, Lift Hill Tycoon's cable mode, A src/12_physics.js:216-221): every chair hangs on
  // one cable that runs at the operator's speed (cableV) and never stops for a rider. The chairs stand evenly
  // round the circuit (spawn: a transport type). A chair whose middle is on a platform lets off the riders bound
  // for that station (tr.ul: how many, counted as it comes in, so that who boards there stays on) and takes on
  // who waits there, one every UNLOAD_TICKS / BOARD_TICKS, while it moves through. A breakdown stops the cable
  // (and with restraints or doors open, lets the riders off at a platform). tr.hp: the hold index of the
  // platform the chair is at, -1 between them.
  function cableStep(ride, type, rt, tr, idx, t, rx) {
    var tk = ride.tk, L = rt.L, len = trainLen(ride, type), v = rx ? 0 : cableV(ride, type), ds = v * DT, s0 = tr.s, s = s0 + ds;
    tr.st = 'run'; tr.v = v; tr.sc = 0;
    if (s >= L) { s -= L; tr.lap++; }
    tr.s = s;
    var hs = stationHold(rt), h0 = rt.holds[hs];
    // the first chair measures a lap from the first station on
    if (idx === 0 && !tk.m && ds > 0 && fwd(s0, h0.s, L) < ds && (ride.status === 'testing' || !tk.meas || tk.rem)) startMeasure(ride, rt, tr);
    else if (idx === 0 && tk.m) {
      measure(ride, rt, tr, ds, len);
      if (tk.m.d >= L - 0.3) finishMeasure(ride, rt);
    }
    var mid = wrap(s - len / 2, L), at = -1, k;
    for (k = 0; k < rt.holds.length; k++) {
      var h = rt.holds[k];
      if (h.kind === 'station' && fwd(h.s0, mid, L) <= h.s - h.s0) { at = k; break; }
    }
    var ro = roles(ride, rt), n = tr.n.length, all = ride.status === 'closed' || (rx && rx !== 'brakes');
    if (at !== tr.hp) {
      tr.hp = at; tr.w = t; tr.lb = t; tr.ul = 0;
      if (at >= 0) {
        if (at === ro.ent) ride.st.cycles++;
        // who gets off here: (a ride with one station) everybody who was on when the chair came in
        if (ro.one) tr.ul = at === ro.exit ? n : 0;
        else for (var d = dests(tr), i = 0; i < n; i++) if (ro.out[at] && (d[i] === at || d[i] < 0 || !ro.out[d[i]])) tr.ul++;
      }
    }
    if (at < 0) return false;
    var qOut = ro.one ? (at === ro.exit ? ride : null) : ro.out[at] || null;
    if (all && n && qOut) tr.ul = n;                 // (the ride shuts or broke down: off at this platform)
    if (tr.ul > 0 && n && qOut) {
      if ((t - tr.w) % UNLOAD_TICKS === 0) {
        var j = ro.one ? n - 1 : offHere(tr, ro, at, all);
        if (j < 0) { tr.ul = 0; return false; }
        var off = tr.n[j];
        tr.n.splice(j, 1);
        if (tr.d) tr.d.splice(j, 1);
        tr.ul--;
        R.release(ride, off, ride.status === 'closed' ? 'closed' : rx ? 'breakdown' : 'done', qOut);
      }
      return false;
    }
    tr.ul = 0;
    var qIn = ro.one ? (at === ro.ent ? ride : null) : ro['in'][at] || null;
    if (rx || ride.status !== 'open' || !qIn || n >= ride.op.cars * type.car.seats || !qIn.queue.length || t - tr.lb < BOARD_TICKS) return false;
    // (not in the last metre of the platform: the chair is leaving)
    if (fwd(mid, rt.holds[at].s, L) < 1) return false;
    var id = R.boardNext(qIn);
    if (id) {
      if (!ro.one) { var dq = R.destFor(ride, id, qIn), dh = dq ? ro.at[dq.id] : -1; dests(tr).push(dh === undefined ? -1 : dh); }
      tr.lb = t; tr.n.push(id);
      if (!n) tr.fb = t;
    }
    return false;
  }
  // ------------------------------------------------------------------ shuttles
  // A launched shuttle (type.shuttle) needs no circuit. Its one train stands in the station of an open-ended
  // track. The station launches it forward at the speed the operator chose (ride.op.launch, km/h); it coasts
  // up the track until gravity has stopped it and rolls back. Where track rises behind the station it runs
  // back through the platforms, up that end, and comes forward again; then (or already on the way back, where
  // nothing rises behind) the station brakes bring it to its place. tr.sh: 1 being launched, 2 out, 3 rolling
  // back, 4 behind the station, 5 being stopped. A launch too weak makes a short ride, or leaves the train
  // stuck out on the line (a stall); one too strong sends it off an end of the track, which is a crash.
  // "Circuits per ride" are runs here: the train is launched again without letting anybody off.
  function launchV(ride, type) { return (ride.op.launch || type.launch[2]) / 3.6; }
  function risesBehind(rt, h) { return h.s0 >= TM && rt.Z[0] - rt.stn.z >= 2; }
  // One tick of a shuttle train. Returns true when the ride's state was reset (stall, crash).
  function shuttleStep(ride, type, rt, tr, idx, t) {
    var tk = ride.tk, L = rt.L, cars = ride.op.cars, clen = type.car.len, len = cars * clen;
    var v = tr.v, s = tr.s, h = rt.holds[tr.hp], sum = 0, grip = false, boost = false, i;
    for (i = 0; i < cars; i++) {
      var ci = T.segAt(rt, onTrack(rt, s - (i + 0.5) * clen)), cs = rt.P[rt.PI[ci]].def.special;
      sum += rt.TZ[ci];
      if (cs === 'station') grip = true;       // the station has hold of a car
      else if (cs === 'booster') boost = true;
    }
    if (tr.sh === 1) {
      var target = launchV(ride, type);
      v = Math.min(target, v + LAUNCH * DT);
      if (v >= target) tr.sh = 2;
    } else {
      v -= GRAV * (sum / cars) * DT;
      var res = (type.friction * GRAV + type.drag * v * v) * DT;
      v = v > 0 ? Math.max(0, v - res) : Math.min(0, v + res);
      // Boosters push a train on its way out. One that rolls back over them is braked by them (their tyres turn
      // the way out, as Lift Hill Tycoon's boosters do to anything slower than their speed), but only down to
      // the speed at which the station takes it in, so that it still comes home (G-COASTERS; BOOST_BACK).
      if (boost && tr.sh === 2 && v > 0 && v < boostV(ride)) v = Math.min(boostV(ride), v + BOOST_ACC * DT);
      else if (boost && v < -BOOST_BACK && (tr.sh === 3 || tr.sh === 4)) v = Math.min(-BOOST_BACK, v + BOOST_ACC * DT);
      if (tr.sh === 2 && v <= 0) tr.sh = 3;
      if (tr.sh === 3) {
        if (!risesBehind(rt, h) || (grip && v > -0.5)) tr.sh = 5;      // nothing to run up behind, or no speed left to get there
        else if (s < h.s - 0.01) tr.sh = 4;
      }
      if (tr.sh === 4 && v >= 0) tr.sh = 5;
    }
    var d = h.s - s, dir = d >= 0 ? 1 : -1, ad = d * dir, home = false;
    if (tr.sh === 5) {
      // the station's brakes on the way in, its drive tyres once the train is slow
      var to = v * dir, vm = Math.sqrt(2 * BRAKE * ad);
      if (to > vm) to = vm;
      else if (grip && to < 2.5) to = Math.min(vm, 2.5, to + 3 * DT);
      v = to * dir;
      if (to * DT >= ad - 1e-9) home = true;
    }
    var ds = v * DT;
    if (!home && ds > 0 && rt.photos.length) photos(ride, rt, tr, idx, s, ds, len);      // (on the way out only: the camera looks at faces)
    if (home) { ds = d; s = h.s; v = 0; } else s += ds;
    tr.s = s; tr.v = v;
    // off the end of the track, in front or behind
    if (s > L || s - len < 0) { crash(ride, [tr], rt, type, true); return true; }
    if (idx === 0 && tk.m) measure(ride, rt, tr, ds, len);
    if (home) {
      // back at the platform: let the riders off, or (more runs per ride) launch once more
      if (++tr.lap < lapsOf(ride, rt)) { if (idx === 0 && tk.m) finishMeasure(ride, rt); tr.sh = 1; tr.w = t; tr.sc = 0; return false; }
      tr.sh = 0;
      arrive(ride, rt, tr, idx, t, true);
      return false;
    }
    // no speed and nothing to move it, or swinging between two hills without end: stuck
    if (tr.sh > 1 && !grip && Math.abs(v) < 0.3) tr.sc++; else if (tr.sc > 0) tr.sc--;
    if (tr.sc > STALL || t - tr.w > SHUTTLE_MAX) { stall(ride); return true; }
    return false;
  }
  // Gravity trains that touch. At a closing speed of CRASH_V or more that is a crash, whatever let them
  // meet (failed brakes, a train rolling back onto the one behind); below it the follower is held back.
  function collide(ride, rt, trains, len) {
    var L = rt.L, n = trains.length;
    for (var i = 0; i < n; i++) {
      for (var j = 0; j < n; j++) {
        if (i === j) continue;
        var a = trains[i], b = trains[j], d = fwd(wrap(b.s - len, L), a.s, L);
        if (d <= 0 || d >= len || a.v <= b.v) continue;
        if (a.v - b.v >= CRASH_V) { crash(ride, [a, b], rt, R.typeOf(ride), false); return true; }
        a.s = wrap(b.s - len - 0.05, L);
        a.v = Math.max(0, Math.min(a.v, b.v));
      }
    }
    return false;
  }

  var TR = G.trains = {
    GAP: GAP, WRECK: WRECK, BODY: BODY, SOAK: SOAK, SMOKE: SMOKE, CRASH_V: CRASH_V, CAR_R: CAR_R, REBUILD: REBUILD,
    /** What putting a crashed ride back in order costs (cents), 0 when there is nothing to rebuild. */
    rebuildCost: function (ride) { return ride && ride.tk && ride.tk.rb ? ride.tk.rb : 0; },
    /** Speed of the chain lifts, and of a shuttle's launch (m/s), as the operator set them. */
    liftSpeed: function (ride) { return liftV(ride, R.typeOf(ride)); },
    launchSpeed: function (ride) { var type = R.typeOf(ride); return type.shuttle ? launchV(ride, type) : 0; },
    circuits: function (ride) { return lapsOf(ride); },
    /**
     * What a trip on a line takes, for a guest who weighs it against the walk: ticks from joining
     * the platform of hut `from` (an entrance) to getting off at hut `to` (an exit), on average:
     * half the time between two trains, then the share of a round that lies between the two
     * stations the way the trains run (from the middle station back to the first is nearly the whole
     * round). A round is the measured lap, or the estimate before the test run, plus the stop at
     * each station. 0 when the ride has no finished layout.
     */
    tripTicks: function (ride, from, to) {
      var type = R.typeOf(ride), rt = ride && ride.tk ? T.rt(ride) : null;
      if (!type || !rt || !rt.stn || !(rt.L > 0)) return 0;
      var m = ride.tk.meas, lap = (m ? m.time : estimate(ride, type, rt).lap) / DT;
      var dwell = type.cable ? 0 : ride.op.minWait + ride.op.cars * type.car.seats * (BOARD_TICKS + UNLOAD_TICKS) / 2;      // (trains of a line leave half full at best; a cable never stops)
      var round = lap + dwell * Math.max(1, rt.stations), trains = Math.max(1, ride.tk.trains ? ride.tk.trains.length : ride.op.trains);
      var a = rt.stations > 1 ? holdAt(rt, from) : -1, b = rt.stations > 1 ? holdAt(rt, to) : -1;
      var part = a < 0 || b < 0 || a === b ? 1 : (rt.closed ? fwd(rt.holds[a].s, rt.holds[b].s, rt.L) : Math.abs(rt.holds[b].s - rt.holds[a].s)) / rt.L;
      return Math.round(round / trains / 2 + part * round);
    },
    /**
     * The extra rating terms of a tracked ride (fusion flag physics2; worked out whether it is on or not):
     * {turns (weighted quarter turns), tunnels, crossings, water (share of track tiles near water), bonus (the
     * excitement they add, a share, at most TERMS_MAX), req (the measured lap meets the type's requirements;
     * null before a lap is measured)}.
     */
    ratingTerms: function (ride) {
      var o = terms(ride, T.rt(ride)), m = ride.tk.meas;
      return { turns: o.turns, tunnels: o.tunnels, crossings: o.crossings, water: o.water, bonus: o.bonus, req: m ? meetsReq(R.typeOf(ride).rate || {}, m) : null };
    },
    BOOST_ACC: BOOST_ACC, BOOST_KMH: BOOST_KMH, BOOST_BACK: BOOST_BACK, CHAIN_ACC: CHAIN_ACC, TERMS_MAX: TERMS_MAX,
    /** What a lap will take by the layout, before any test run: {lap, gap} in seconds (see `estimate`). */
    estimate: function (ride) { var e = estimate(ride, R.typeOf(ride), T.rt(ride)); return { lap: e.lap, gap: e.gap }; },
    /** Put all trains back at their starting places (riders are let out at the exit). */
    reset: reset,
    KART_LANE_STEP: LANE_STEP,
    /**
     * Ticks one race of a go-kart track takes (its laps at the measured lap time, or the estimate before the
     * test run), 0 for a ride that does not race. A guest who joins the line as a race starts waits about
     * that long for the next one: the guests' patience in a queue adds it (A src/20_guests.js:1930-1935).
     */
    raceTicks: function (ride) {
      var type = ride && ride.tk ? R.typeOf(ride) : null;
      if (!type || !racing(ride, type)) return 0;
      var m = ride.tk.meas, rt = T.rt(ride);
      return Math.round((m ? m.time : estimate(ride, type, rt).lap) / DT * lapsOf(ride, rt));
    },
    /**
     * A go-kart track's races (a type with race: true; null for others): {mode ('race' | 'continuous'),
     * grid (karts the start grid holds), races (started), finished, overtakes (all told), bestLap (s, 0: none),
     * cur: {t (s since the start), ov (overtakes), bestLap, leader (kart number), lap, laps} while a race is on,
     * last: {winner (kart number), guest (id of its driver, 0: none), t (s), ov, bestLap} of the last race}.
     * Kart numbers are indices into ride.tk.trains. A pure reader.
     */
    raceInfo: function (ride) {
      var type = ride && ride.tk ? R.typeOf(ride) : null;
      if (!type || !type.race) return null;
      var rt = T.rt(ride), kr = ride.tk.kr || {}, trs = ride.tk.trains, cur = null, sec = function (n) { return n ? r1(n * DT) : 0; };
      if (kr.cur) {
        var best = -1, bp = -1e9, laps = lapsOf(ride, rt);
        for (var k = 0; k < trs.length; k++) {
          var p = trs[k].lap * rt.L + trs[k].s;           // (a race leaves from the platform: laps count at the line, s = 0)
          if (trs[k].st === 'run' && p > bp) { bp = p; best = k; }
        }
        cur = { t: sec(G.state.clock.tick - kr.cur.t0), ov: kr.cur.ov, bestLap: sec(kr.cur.bl), leader: best, lap: best >= 0 ? Math.min(laps, trs[best].lap + 1) : 0, laps: laps };
      }
      var l = kr.last;
      return {
        mode: ride.op.mode === 'continuous' ? 'continuous' : 'race', grid: rt.stn ? 2 * laneCap(rt, trainLen(ride, type)) : 0,
        races: kr.n | 0, finished: kr.done | 0, overtakes: kr.ov | 0, bestLap: sec(kr.bl), cur: cur,
        last: l ? { winner: l.w, guest: l.g, t: sec(l.t), ov: l.ov, bestLap: sec(l.bl) } : null,
      };
    },
    maxCars: function (ride) { return maxCars(R.typeOf(ride), T.rt(ride)); },
    maxTrains: function (ride) { return maxTrains(ride, R.typeOf(ride), T.rt(ride)); },
    /** Measurements of the last complete lap, or null: {len (m), time (s), vmax, vavg (m/s), gp, gn, gl, air (s), drops, hdrop (m), inv, c} */
    measurements: function (ride) { return ride.tk ? ride.tk.meas : null; },
    /** Hold indices of the stations where guests board and get off: {ent, exit} (see rt.holds). */
    stationRoles: function (ride) { return roles(ride, T.rt(ride)); },
    /**
     * Position and orientation at s metres along the circuit, into o:
     * {x, y, z (tiles, zu), tx ty tz, ux uy uz (unit vectors, metric), ez (element height for sorting), i}
     */
    pose: function (rt, s, o) {
      var i = T.segAt(rt, s), S = rt.S, f = (s - S[i]) / (S[i + 1] - S[i] || 1), j = i + 1, g = 1 - f;
      o.i = i;
      o.x = rt.X[i] * g + rt.X[j] * f; o.y = rt.Y[i] * g + rt.Y[j] * f; o.z = rt.Z[i] * g + rt.Z[j] * f;
      o.tx = rt.TX[i] * g + rt.TX[j] * f; o.ty = rt.TY[i] * g + rt.TY[j] * f; o.tz = rt.TZ[i] * g + rt.TZ[j] * f;
      o.ux = rt.UX[i] * g + rt.UX[j] * f; o.uy = rt.UY[i] * g + rt.UY[j] * f; o.uz = rt.UZ[i] * g + rt.UZ[j] * f;
      o.ez = rt.EZ[i];
      return o;
    },
    /**
     * A target for a camera that follows a train: `var f = G.trains.follow(rideId, trainIndex)`, then once a
     * frame `var p = f(out, alpha)`. It fills and returns `out` (a new object when none is given), or
     * returns null when there is nothing left to follow: the ride is gone, is no tracked ride, or has no
     * train of that number any more (after null the view should stop following; f may be called again).
     *   out: { x, y, z: the middle of the train (tiles, zu), tx, ty: its heading on the map (unit vector),
     *          s (m along the track), v (m/s), state: 'train' | 'wreck',
     *          under: true while that point is in a tunnel (the rails' own height is given: the view may
     *                 keep moving over the hill, or switch the underground view on) }
     * alpha: how far the frame is into the current tick (0..1, G.sim.alpha), so that the view moves as
     * smoothly as the cars are drawn; leave it out for the position at the tick.
     * After a crash the function follows the wreck (state 'wreck': the middle of the cars that lie about,
     * which stays there until the ride is rebuilt), then the new train of the same number. A train that
     * was replaced (trains or cars changed, the ride closed and opened, a saved game loaded) is found again
     * by its number. Nothing is stored in the game state and nothing is random: a pure reader.
     */
    follow: function (rideId, trainIndex) {
      var idx = trainIndex | 0, mine = null, o = {};
      return function (out, alpha) {
        var ride = R.get(rideId), tk = ride && ride.tk, k;
        if (!tk || idx < 0) return null;
        out = out || {};
        var at = mine ? tk.trains.indexOf(mine) : -1;
        if (at < 0 && tk.wreck && tk.wreck.cars.length && (mine || !tk.trains[idx])) {
          // its cars (or, when it is not known which were its own, all of them) lie in the wreck
          var cars = tk.wreck.cars, x = 0, y = 0, z = 0;
          for (k = 0; k < cars.length; k++) { x += cars[k].p[0]; y += cars[k].p[1]; z += cars[k].p[2]; }
          out.x = x / cars.length; out.y = y / cars.length; out.z = z / cars.length;
          out.tx = 1; out.ty = 0; out.s = 0; out.v = 0; out.state = 'wreck'; out.under = false;
          return out;
        }
        if (at < 0) { mine = tk.trains[idx] || null; if (!mine) return null; }
        var type = R.typeOf(ride), rt = T.rt(ride);
        if (!type || rt.L <= 0) return null;
        var rx = ride.broken ? R.reactionOf(ride.broken.kind) : null;
        var moving = mine.st === 'run' && rx !== 'stop' && !(rx === 'vehicle' && mine.smk);
        var s = onTrack(rt, mine.s + (moving && alpha ? mine.v * alpha * DT : 0) - trainLen(ride, type) / 2);
        TR.pose(rt, s, o);
        var hl = Math.sqrt(o.tx * o.tx + o.ty * o.ty) || 1;
        out.x = o.x; out.y = o.y; out.z = o.z; out.tx = o.tx / hl; out.ty = o.ty / hl; out.s = s; out.v = mine.v;
        out.state = 'train'; out.under = !!(rt.UG && rt.UG[o.i] === T.TUNNEL);
        return out;
      };
    },
    /** Force the test result for tests and scenario setup: run until a lap is measured (at most maxTicks). */
    testRun: function (ride, maxTicks) {
      var r = R.setStatus({ id: ride.id, status: 'testing' });
      if (!r.ok) return r;
      for (var i = 0; i < (maxTicks || 6000) && (!ride.tk.meas || ride.tk.rem) && ride.status === 'testing'; i++) G.sim.step(1);
      return ride.tk.meas && !ride.tk.rem ? G.ok(0, { meas: ride.tk.meas }) : G.fail('track.err.testFailed');
    },
  };

  R.registerKind('tracked', {
    attraction: true,
    create: function (ride, type, f) {
      T.init(ride, f);
      ride.ph = 'idle'; ride.pt = 0; ride.runT = 0;
      ride.op.trains = type.trains || 1;        // (spawn brings it down to what the finished layout holds)
      ride.op.cars = type.cars || type.minCars || 1;
      ride.op.minWait = 60; ride.op.maxWait = 450; ride.op.load = 'any';
      ride.op.laps = type.laps || 1;
      if (type.lift) ride.op.lift = Math.round(type.chainSpeed * 10);
      if (type.shuttle) ride.op.launch = type.launch[2];
      if (hasBoosters(type)) ride.op.boosterSpeed = BOOST_KMH[2];
      if (type.race) ride.op.mode = 'continuous';           // (races are the operator's choice: KART_MODES)
      if (type.cable) ride.op.cableSpeed = Math.round(type.powered * 10);
    },
    destroy: function (ride) { T.clear(ride); },
    hutSpots: function (ride) { return T.hutSpots(ride); },
    /** The station (hold index) a hut or hut spot stands at; 0 when the ride has one station or the spot none. */
    stationOf: function (ride, spot) { var rt = T.rt(ride), i = rt.stations > 1 ? holdAt(rt, spot) : 0; return i < 0 ? 0 : i; },
    options: function (ride, type) {
      var rt = T.rt(ride), o = {
        trains: { min: 1, max: maxTrains(ride, type, rt), step: 1 },
        cars: { min: type.minCars || 1, max: maxCars(type, rt), step: 1 },
        minWait: { min: 0, max: 1800, step: 30 }, maxWait: { min: 0, max: 3600, step: 30 },
        load: { values: ['any', 'half', 'full'] },
      };
      // a cable never stops: no waits, no departure load, no circuits, and a chair is one car
      if (type.cable) { delete o.cars; delete o.minWait; delete o.maxWait; delete o.load; o.cableSpeed = { min: CABLE_SPEED[0], max: CABLE_SPEED[1], step: 1 }; }      // tenths of a m/s
      if ((type.maxLaps || 1) > 1 && rt.stations < 2 && !type.cable) o.laps = { min: 1, max: type.maxLaps, step: 1 };
      if (type.race) o.mode = { values: KART_MODES.slice() };
      if (type.lift) o.lift = { min: Math.round(type.lift[0] * 10), max: Math.round(type.lift[1] * 10), step: 2 };      // tenths of a m/s
      if (type.shuttle) o.launch = { min: type.launch[0], max: type.launch[1], step: 5 };                               // km/h
      if (hasBoosters(type) && layoutHas(rt, 'booster')) o.boosterSpeed = { min: BOOST_KMH[0], max: BOOST_KMH[1], step: 5 };      // km/h
      return o;
    },
    capacity: function (ride, type) { return ride.op.trains * ride.op.cars * type.car.seats; },
    // One train's cycle: its lap (measured; before the first test run estimated from the layout, see
    // `estimate`), the wait at the platform and the boarding. Before the test run the blocks count too:
    // the trains cannot follow each other closer than the longest block takes, so with several trains the
    // cycle is at least that many times the longest block (the capacity is all trains' seats per cycle).
    cycleTicks: function (ride, type) {
      var m = ride.tk.meas, dwell = type.cable ? 0 : ride.op.minWait + ride.op.cars * type.car.seats * (BOARD_TICKS + UNLOAD_TICKS);
      if (m) return Math.round(m.time / DT * lapsOf(ride) + dwell);
      var est = estimate(ride, type, T.rt(ride)), cyc = est.lap / DT * lapsOf(ride) + dwell;
      return Math.round(Math.max(cyc, ride.op.trains * est.gap / DT));
    },
    baseRatings: ratings,
    canOpen: function (ride) {
      var rt = T.rt(ride), type = R.typeOf(ride);
      if (!rt.closed && !type.shuttle) return 'track.err.notClosed';
      if (!rt.stn) return 'track.err.noStation';
      if (rt.stations > T.maxStations(type)) return 'track.err.oneStation';
      if (stationLen(rt) < (type.minCars || 1) * type.car.len + 0.3) return 'track.err.stationShort';
      if (type.shuttle && rt.L - rt.holds[stationHold(rt)].s < 2 * TM) return 'track.err.shuttleShort';
      if (ride.broken && ride.broken.kind === 'brakes') return 'ride.err.broken';
      if (ride.tk.rb) return 'track.err.rebuild';
      return null;
    },
    onStatus: function (ride, old, status) {
      var tk = ride.tk;
      if (status === 'closed') return;                 // trains finish their lap, see tick
      if (status === 'testing') { tk.fail = null; tk.m = null; }
      if (!tk.trains.length || tk.trains[0].st === 'idle') spawn(ride);
    },
    // Trains and cars change only while nobody can be on board: closed with
    // the trains parked, or testing (a change in mid-ride would lift riders
    // off the course and undo a brake failure).
    checkOption: function (ride, key) {
      if (key !== 'trains' && key !== 'cars' && key !== 'mode') return null;
      if (ride.broken || ride.riders.length || ride.status === 'open') return key === 'mode' ? 'track.err.closeForMode' : 'track.err.closeFirst';
      return null;
    },
    onOption: function (ride, key) {
      var tk = ride.tk;
      if (key === 'cars') tk.cu = 1;
      if ((key === 'trains' || key === 'cars') && tk.trains.length && tk.trains[0].st !== 'idle') reset(ride);
      if (key === 'mode') reset(ride);           // (the karts line up anew: on the grid, or one behind the other)
      // another lift speed is another lap time: the next lap of the first train is measured again
      if ((key === 'lift' || key === 'launch' || key === 'boosterSpeed' || key === 'cableSpeed') && tk.meas) tk.rem = 1;
    },
    onBreakdown: function (ride, bk) {
      bk.hold = true;
      // a vehicle malfunction: one train stops where it is, smoking (the first one out on the line)
      if (bk.kind === 'vehicle') {
        var trs = ride.tk.trains, k = 0;
        for (var j = 0; j < trs.length; j++) if (trs[j].st === 'run') { k = j; break; }
        bk.tr = k;
        if (trs[k]) trs[k].smk = 1;
      }
    },
    onFixed: function (ride, bk) {
      var tk = ride.tk;
      for (var j = 0; j < tk.trains.length; j++) delete tk.trains[j].smk;
      // a train that stood still out on the line, or boats left lying where the water stopped, are brought in
      if (tk.stall || (bk && (bk.kind === 'vehicle' || bk.kind === 'pump'))) { tk.stall = 0; reset(ride); }
    },
    /**
     * The kinds a tracked ride breaks down with: the type's `breakdowns` (a kind listed twice is twice as
     * likely), else B's lists. `lift` only where the layout has a chain lift, `pump` only on water. Brake
     * failure only where it can happen (canFailBrakes) and only on a neglected ride (R.brakeRisk).
     */
    breakdownKinds: function (ride, type) {
      var list = type.breakdowns || (type.powered ? ['safety', 'drive', 'control'] : ['safety', 'restraint', 'control', 'brakes', 'brakes']);
      var rt = T.rt(ride), brakes = this.canFailBrakes(ride, type) && R.brakeRisk(ride);
      return list.filter(function (k) {
        if (k === 'brakes') return brakes;
        if (k === 'lift') return rt.holds.some(function (h) { return h.kind === 'chain'; });
        if (k === 'pump') return !!type.flow;
        return true;
      });
    },
    // (Brakes that fail let trains run into each other, so they fail only where several trains run.
    // A type whose blocks are fail-safe, type.failSafe, has no such failure: the single cars of the
    // Hopscotch Coaster stand three and more on a short track, and a brake failure there was a
    // crash nearly every time: four of eleven scripted scenario plays lost the ride to one.)
    canFailBrakes: function (ride, type) {
      return !type.powered && !type.failSafe && ride.op.trains > 1 && (!type.breakdowns || type.breakdowns.indexOf('brakes') >= 0);
    },
    tick: function (ride, t) {
      var tk = ride.tk, trains = tk.trains, i;
      if (tk.wet && (t & 31) === 0) dry(tk, t);
      if (tk.wreck) wreckStep(ride, t);
      if (tk.rb || !trains.length || trains[0].st === 'idle') return;
      var bk = ride.broken, rx = bk ? R.reactionOf(bk.kind) : null;
      if (rx === 'stop') {
        // Everything stands still until the mechanic is done. Trains at the
        // platform let their riders off; those out on the line are walked off
        // when the ride is closed or the repair takes too long.
        if (ride.riders.length) {
          if (ride.status === 'closed' || t - bk.since >= EVAC) evacuate(ride);
          else for (i = 0; i < trains.length; i++) {
            // (arrived riders have had their ride; those who had just boarded have not)
            if (trains[i].st === 'load' && trains[i].n.length && (t - bk.since) % UNLOAD_TICKS === 0) { if (trains[i].d) trains[i].d.pop(); R.release(ride, trains[i].n.pop(), trains[i].ul === 1 ? 'done' : 'breakdown'); }
          }
        }
        return;
      }
      // The other breakdowns leave the trains running (see step and loadStep); riders held out on the line
      // are walked off when the ride is closed or the repair takes too long.
      if (rx && rx !== 'brakes' && ride.riders.length && (ride.status === 'closed' || t - bk.since >= EVAC)) evacuate(ride);
      if (!rx && tk.tc !== ride.op.trains * 100 + ride.op.cars) { reset(ride); return; }
      var type = R.typeOf(ride), rt = T.rt(ride), ph = 'run', race = racing(ride, type);
      if (race) {
        kartLanes(ride, type, rt, trains);
        for (i = 0; i < trains.length; i++) { PRE[i] = trains[i].s; WAS[i] = trains[i].st === 'run'; }
      }
      for (i = 0; i < trains.length; i++) {
        var tr = trains[i];
        if (type.cable) { cableStep(ride, type, rt, tr, i, t, rx); if (type.swing) swingStep(ride, type, rt, tr); continue; }
        if (tr.st === 'load') { loadStep(ride, type, rt, tr, i, t, rx); if (tr.st === 'load') ph = tr.ul ? 'unload' : ph === 'run' ? 'load' : ph; }
        else if (rx === 'vehicle' && i === bk.tr) tr.v = 0;            // the train that broke down stands where it is
        else if (type.shuttle ? shuttleStep(ride, type, rt, tr, i, t) : step(ride, type, rt, tr, i, t, rx)) return;
        if (type.swing) swingStep(ride, type, rt, tr);
      }
      if (!type.powered && trains.length > 1 && collide(ride, rt, trains, trainLen(ride, type))) return;
      if (race) {
        kartPasses(ride, rt, trains);
        if (!rx) raceStart(ride, type, rt, t);
      }
      if (ride.status === 'closed' && !ride.riders.length) { spawn(ride); return; }
      ride.ph = ph;
    },
  });

  /**
   * Put a crashed ride back in order: the wreck is cleared away and new trains stand in the station.
   * args: {id}. Costs TR.rebuildCost(ride); until it is paid the ride cannot be tested or opened.
   */
  TR.rebuild = G.defineAction('track.rebuild', {
    category: 'construction',
    check: function (a) {
      var ride = R.get(a.id);
      if (!ride || !ride.tk) return G.fail('ride.err.noRide');
      if (!ride.tk.rb) return G.fail('err.nothingHere');
      return G.ok(ride.tk.rb, { at: R.centre(ride) });
    },
    apply: function (a) {
      var ride = R.get(a.id), tk = ride.tk;
      delete tk.rb;
      tk.fail = null;
      spawn(ride);                                    // (clears the wreck)
      G.sfx('build', R.centre(ride));
      R.touch(ride);
    },
    where: function (a, r) { return r.at; },
  });

  G.registerModule({
    name: 'trains',
    // 2: go-kart races (ride.op.mode). A kart track of an older save runs free laps ('continuous') as before.
    // 3: the cable speed of a chairlift (ride.op.cableSpeed), the type's speed for an older save.
    version: 3,
    migrate: {
      2: function (state) {
        var list = state.rides && state.rides.list ? state.rides.list : [];
        for (var i = 0; i < list.length; i++) {
          var ride = list[i], type = ride.tk ? R.type(ride.type) : null;
          if (type && type.cable && ride.op && !ride.op.cableSpeed) ride.op.cableSpeed = Math.round(type.powered * 10);
        }
      },
      1: function (state) {
        var list = state.rides && state.rides.list ? state.rides.list : [];
        for (var i = 0; i < list.length; i++) {
          var ride = list[i], type = ride.tk ? R.type(ride.type) : null;
          if (!type || !type.race || !ride.op) continue;
          if (KART_MODES.indexOf(ride.op.mode) < 0) ride.op.mode = 'continuous';
        }
      },
    },
    // Saves from before the operating modes and the rebuild fee: every tracked ride gets its circuits and its
    // lift speed, and a wreck that was still lying there its price.
    load: function (state) {
      var list = state.rides && state.rides.list ? state.rides.list : [];
      for (var i = 0; i < list.length; i++) {
        var ride = list[i], type = ride.tk ? R.type(ride.type) : null;
        if (!type || !ride.op) continue;
        if (ride.op.laps === undefined) ride.op.laps = type.laps || 1;
        if (type.lift && ride.op.lift === undefined) ride.op.lift = Math.round(type.chainSpeed * 10);
        if (type.shuttle && ride.op.launch === undefined) ride.op.launch = type.launch[2];
        if (hasBoosters(type) && ride.op.boosterSpeed === undefined) ride.op.boosterSpeed = BOOST_KMH[2];
        if (type.race && KART_MODES.indexOf(ride.op.mode) < 0) ride.op.mode = 'continuous';
        if (type.cable && !ride.op.cableSpeed) ride.op.cableSpeed = Math.round(type.powered * 10);
        if (ride.tk.wreck && !ride.tk.rb) ride.tk.rb = rebuildFee(ride);
      }
    },
  });

  G.i18n.add({
    en: {
      'ride.bd.brakes': 'brake failure', 'ride.op.trains': 'Trains', 'ride.op.cars': 'Cars per train', 'ride.op.laps': 'Circuits per ride',
      'track.err.noStation': 'The track needs a station', 'track.err.oneStation': 'This ride cannot have another station',
      'track.err.stationShort': 'The station is too short for a train', 'track.err.testFailed': 'The test run did not complete',
      'track.news.stall': 'A train of {name} came to a halt out on the track',
      'track.news.crash': 'Disaster! Trains collided on {name}: {n} casualties',
      'track.news.crash1': 'Disaster! Trains collided on {name}: 1 casualty',
      'track.news.crash0': 'Trains collided on {name}. Nobody was on board',
      'track.news.off': 'Disaster! A train of {name} shot off the end of its track: {n} casualties',
      'track.news.off1': 'Disaster! A train of {name} shot off the end of its track: 1 casualty',
      'track.news.off0': 'A train of {name} shot off the end of its track. Nobody was on board',
      'track.err.closeFirst': 'Close the ride before changing its trains',
      'track.err.closeForMode': 'Close the ride before changing how its karts run',
      'ride.op.mode.race': 'races from a grid', 'ride.op.mode.continuous': 'free laps',
      'track.err.rebuild': 'The ride was wrecked in a crash: it has to be rebuilt first',
      'track.err.shuttleShort': 'The train needs at least two tiles of track ahead of the station',
      'ride.op.lift': 'Lift speed', 'ride.op.launch': 'Launch speed', 'ride.op.boosterSpeed': 'Booster speed',
      'guest.th.splashed': 'I got soaked on {name}!', 'guest.th.sawCrash': 'I saw the crash on {name}. Horrible!',
    },
    zh: {
      'ride.bd.brakes': '刹车失灵', 'ride.op.trains': '列车数', 'ride.op.cars': '每列车厢数', 'ride.op.laps': '每次圈数',
      'track.err.noStation': '轨道需要一个站台', 'track.err.oneStation': '这种设施不能再增加站台',
      'track.err.stationShort': '站台太短，停不下一列车', 'track.err.testFailed': '测试没有跑完',
      'track.news.stall': '{name}的列车停在了半路上',
      'track.news.crash': '事故！{name}的列车相撞，伤亡 {n} 人',
      'track.news.crash1': '事故！{name}的列车相撞，伤亡 1 人',
      'track.news.crash0': '{name}的列车相撞，所幸车上没有乘客',
      'track.news.off': '事故！{name}的列车冲出了轨道尽头，伤亡 {n} 人',
      'track.news.off1': '事故！{name}的列车冲出了轨道尽头，伤亡 1 人',
      'track.news.off0': '{name}的列车冲出了轨道尽头，所幸车上没有乘客',
      'track.err.closeFirst': '更改列车配置前请先关闭设施',
      'track.err.closeForMode': '更改卡丁车的运行方式前请先关闭设施',
      'ride.op.mode.race': '发车格起跑比赛', 'ride.op.mode.continuous': '自由跑圈',
      'track.err.rebuild': '设施在事故中损毁：必须先重建',
      'track.err.shuttleShort': '站台前方至少要有两格轨道供列车行驶',
      'ride.op.lift': '提升速度', 'ride.op.launch': '弹射速度', 'ride.op.boosterSpeed': '加速段速度',
      'guest.th.splashed': '玩{name}把我淋了个透！', 'guest.th.sawCrash': '我亲眼看见{name}出了事故，太可怕了！',
    },
  });
})();
