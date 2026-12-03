// 55-staff.js -- staff (G.staff): handymen, mechanics, security guards and
// entertainers. Hiring, duties, patrol zones, wages and the four brains.
// SIM LAYER: no DOM access. Reference: docs/api-staff.md.
//
// A staff member is plain data in G.state.staff.list: the walker fields of
// G.walk plus
//   id, type, num, name?  G.newId(), S.TYPES entry, number of the default name, name given by the player
//   look, v, cos          G.peepLook code, variant (skin and hair), entertainer costume 0 .. COSTUMES - 1
//                         (0 bear, 1 clown, 2 rabbit, 3 panda, 4 tiger, 5 knight, 6 robot, 7 dino,
//                         8 astronaut; worn in shirt bits 0-3 of the look)
//   s, w, sc, zt, ls      state (S.ST), busy until tick, next scan tick, next "walk back to my zone" tick,
//                         failed scans in a row
//   job                   null | { k, x, y, z, d?, gi?, ride?, on?, t? }
//                         k: go sweep bin fix water mow (handyman; go.mow = 1: heading for a lawn to mow),
//                         repair inspect (mechanic), watch (guard: walking
//                         to unhappy guests), tour show (entertainer: walking to the queue of `ride`, performing)
//   duty                  bit mask over S.DEFS[type].duties
//   zone                  patrol zone: sorted block ids (S.ZB x S.ZB tiles each); absent = the whole park
//   t0, st                tick hired, counters { swept, bins, fixed, watered, mown?, repairs, inspections,
//                         deterred, shows, cheered, paid }
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, C = G.C, DX = G.DX, DY = G.DY;
  var P = G.paths, N = G.nav, Wk = G.walk, R = G.rides, L = G.peepLook;

  var TYPES = ['handyman', 'mechanic', 'security', 'entertainer'];
  var DEFS = {
    // ('mow' works only while fusion flag 'grass' is on: 14-grass.js)
    handyman: { code: 1, wage: 4500, speed: 0.04, duties: ['sweep', 'bins', 'water', 'fix', 'mow'] },
    mechanic: { code: 2, wage: 7000, speed: 0.042, duties: ['repair', 'inspect'] },
    security: { code: 3, wage: 5500, speed: 0.034, duties: [] },
    // (the wage of an entertainer is what two of them bring a park of 580 guests with queues: over
    // sixteen seeds and a year they added $460 each to its takings, in happier guests who come in
    // greater number and spend more; at $50 a month they cost $600)
    entertainer: { code: 4, wage: 4000, speed: 0.034, duties: [] },
  };
  var ST = { WALK: 0, WORK: 1, OFF: 2, BACK: 3, HELD: 4 };
  var ZB = 4;                       // a patrol zone block is ZB x ZB tiles
  var MAX_STAFF = 400, UNIFORMS = 9, COSTUMES = 9;
  var NEAR = 14, FAR = 40;          // handyman scan radius in path steps (FAR: every second idle scan)
  var BIN_AT = Math.ceil((P.BIN_CAP || 10) * 0.7);   // empty a bin from this fill on
  var T = { sweep: 14, bin: 26, fix: 60, water: 36, show: 70 };
  // Mowing: from a path tile with long grass beside it (G.grass.MOW_AT) a handyman pushes the mower onto
  // that lawn, then over the lawn towards the nearest grass worth a cut (MOW_ON or longer) as long as
  // there is some within MOW_REACH tiles of where he left the path, MOW_MAX tiles in one go at most,
  // cutting every tile he crosses; then he walks the mower to the nearest footpath beside the lawn.
  // One pass at walking pace a tile (MOW_PACE x his speed, 25 ticks), cutting a swath three tiles wide
  // (the lawns to either side of his heading too: stage-3 BALANCE). A (src/21_staff.js:25,573-583)
  // pushes the mower in three lanes at 0.8 tiles a second, about 5 s a tile, which by the seconds rule
  // is 150 ticks; one handyman could then keep about 20 lawn tiles short, at walking pace about 100.
  // Litter comes first: he mows a lawn beside his path only on his way to it or after a scan for other
  // work found none, and back from mowing he scans before he mows again (stage-3 BALANCE).
  var MOW_BIT = 16;                 // bit of 'mow' in a handyman's duty mask
  var MOW_PACE = 1, MOW_ON = 48, MOW_REACH = 5, MOW_MAX = 40;
  var SIDE = [[0, 1], [1, 2], [3, 2], [0, 3]];        // corners of side d of a tile; SIDE[d][k] meets SIDE[d ^ 2][k] across it
  var GUARD_R = 12;                 // tiles within which a guard keeps a guest from smashing things
  var GUARD_SEEK = 40;              // path steps a guard looks for unhappy guests to keep an eye on
  var GUARD_CLOSE = 3;              // ... and how near he then stays
  var REST = 100;                   // ticks an entertainer rests between shows
  var QUEUE_MIN = 5;                // guests waiting that make a queue line worth the walk
  var QUEUE_FAR = 6;                // path steps that weigh as much as one guest more in another queue
  var TOUR = 1500;                  // ticks an entertainer gives one queue before he looks where he is needed most

  var byId = {}, mechs = [], guards = [];
  var zones = {};                   // id -> Uint8Array over the blocks | null (derived from member.zone)
  var claims = {}, gclaims = {};    // path tile key / garden tile index -> handyman id
  var svc = {};                     // ride id -> 'x,y,z' of the registered nav target 'staff.svc:<id>'
  var gAdj = null, gAt = null, gStale = true, gNext = 0;   // gardens next to path tiles
  var BWD = 16;                     // blocks per map row
  var cur = null, curZone = null, curDuty = 0, curG = -1, curCrowd = null;

  function state() { return G.state.staff; }
  function blk(x, y) { return ((y / ZB) | 0) * BWD + ((x / ZB) | 0); }
  function ck(x, y, z) { return (y * M.W + x) * 256 + (z & 255); }
  function zoneOf(m) {
    var z = zones[m.id];
    if (z === undefined) {
      z = null;
      if (m.zone && m.zone.length) {
        z = new Uint8Array(BWD * Math.ceil(M.H / ZB));
        for (var i = 0; i < m.zone.length; i++) if (m.zone[i] < z.length) z[m.zone[i]] = 1;
      }
      zones[m.id] = z;
    }
    return z;
  }
  function setCur(m) { cur = m; curZone = zoneOf(m); curDuty = m.duty; curG = -1; }
  function index() {
    var list = state().list;
    byId = {}; mechs = []; guards = [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      byId[m.id] = m;
      if (m.type === 'mechanic') mechs.push(m); else if (m.type === 'security') guards.push(m);
    }
  }
  function lookOf(m) {
    var u = state().uniform[m.type] | 0;
    var shirt = m.type === 'entertainer' ? (m.cos & 15) : (u > 0 ? 8 + ((u - 1) & 7) : 0);
    return L.pack({ shirt: shirt, trousers: 0, skin: m.v % L.SKINS, hair: (m.v >> 2) % L.HAIRS, hat: 0, hatCol: 0, item: 0, itemCol: 0, staff: DEFS[m.type].code, child: 0 });
  }

  // ------------------------------------------------------------------ places
  function anyPath() {
    var out = null;
    M.forEachElement(function (el, x, y) {
      if (el.t !== 'path' || el.kind === 'queue' || !M.inPark(x, y)) return;
      out = { x: x, y: y, z: el.z };
      return false;
    });
    return out;
  }
  /** Where a new hire appears: the first path tile inside a gate, else the gate, else any park path. */
  function gateSpot() {
    var es = P.entrances();
    for (var i = 0; i < es.length; i++) {
      var e = es[i], x = e.x + DX[e.dir], y = e.y + DY[e.dir], el = M.inBounds(x, y) ? P.at(x, y) : null;
      if (el && el.kind !== 'queue') return { x: x, y: y, z: el.z, dir: e.dir };
      el = P.at(e.x, e.y);
      if (el) return { x: e.x, y: e.y, z: el.z, dir: e.dir };
    }
    return anyPath();
  }
  function pathSpot(x, y, z) {
    if (!M.inBounds(x, y) || !M.inPark(x, y)) return null;
    var el = P.at(x, y, z);
    return el ? { x: x, y: y, z: el.z } : null;
  }

  // ------------------------------------------------------------------ claims
  /** Give up whatever the member was doing or heading for. */
  function release(m) {
    var j = m.job;
    if (!j) return;
    m.job = null;
    if (m.type === 'handyman') {
      var key = ck(j.x, j.y, j.z);
      if (claims[key] === m.id) delete claims[key];
      if (j.gi !== undefined && gclaims[j.gi] === m.id) delete gclaims[j.gi];
    } else if (m.type === 'mechanic') {
      var ride = R.get(j.ride);
      if (ride && (j.k === 'repair' ? !!ride.broken && ride.broken.mech === m.id : ride.inspMech === m.id)) R.claim(ride, 0);
    }
  }
  function rebuildClaims() {
    var list = state().list;
    claims = {}; gclaims = {};
    for (var i = 0; i < list.length; i++) {
      var m = list[i], j = m.job;
      if (!j || m.type !== 'handyman' || j.lost) continue;
      claims[ck(j.x, j.y, j.z)] = m.id;
      if (j.gi !== undefined) gclaims[j.gi] = m.id;
    }
  }

  // ----------------------------------------------------------------- gardens
  function rebuildGardens(now) {
    gAdj = {}; gAt = {}; gStale = false; gNext = now + 40;
    var sc = G.scenery;
    if (!sc || !sc.gardens) return;
    var list = sc.gardens(), W = M.W;
    for (var n = 0; n < list.length; n++) {
      var g = list[n], gi = g.y * W + g.x;
      if (gAt[gi]) { gAt[gi].push(g.el); continue; }
      gAt[gi] = [g.el];
      for (var d = 0; d < 4; d++) {
        var x = g.x + DX[d], y = g.y + DY[d];
        if (!M.inBounds(x, y)) continue;
        var el = P.at(x, y);
        if (!el || el.slope >= 0 || el.z !== g.el.z) continue;       // a flat path at the garden's level
        var e = gAdj[y * W + x] || (gAdj[y * W + x] = { z: el.z, g: [] });
        e.g.push(gi);
      }
    }
  }
  function thirsty(gi) {
    var a = gAt[gi];
    for (var i = 0; i < a.length; i++) if (a[i].w < 50) return true;
    return false;
  }
  function waterAt(gi) {
    // (after a save is loaded the lists are made on the first handyman's first look round: a
    // handyman who was at a flower bed when the game was saved finished before that and watered nothing)
    if (!gAt) rebuildGardens(G.clock.tick());
    var a = gAt && gAt[gi], sc = G.scenery, any = false;
    if (!a || !sc) return false;
    for (var i = 0; i < a.length; i++) if (sc.water(a[i], gi % M.W, (gi / M.W) | 0)) any = true;
    return any;
  }

  // ---------------------------------------------------------------- handyman
  function mowing() { return !!(G.grass && G.grass.on && G.grass.on()); }
  function wallOn(x, y, d) { return !!M.findElement(x, y, function (w) { return w.t === 'scenery.wall' && w.e === d; }); }
  /**
   * The lawn across side d of tile (x, y) if handyman m (his zone) may mow it, it has grass of length
   * `min` or more and he can walk onto it: its tile index, else -1. z: the height of the side he
   * leaves by (a flat path), or undefined: the land of (x, y).
   */
  function lawnNext(m, x, y, d, min, z) {
    var nx = x + DX[d], ny = y + DY[d];
    if (!M.inBounds(nx, ny) || M.own[ny * M.W + nx] !== 1) return -1;
    var gi = ny * M.W + nx, gc = gclaims[gi], zone = zoneOf(m);
    if (gc !== undefined && gc !== m.id) return -1;
    if (zone && !zone[blk(nx, ny)]) return -1;
    if (G.grass.length(nx, ny) < min || !G.grass.grows(nx, ny)) return -1;
    var a = SIDE[d], b = SIDE[d ^ 2];
    for (var k = 0; k < 2; k++) if (M.cornerZ(nx, ny, b[k]) !== (z === undefined ? M.cornerZ(x, y, a[k]) : z)) return -1;   // no step up or down
    if (wallOn(x, y, d) || wallOn(nx, ny, d ^ 2)) return -1;
    return gi;
  }
  /**
   * Work for the current handyman (setCur) on a path tile: 0 none, 1 sweep,
   * 2 bin, 3 water (curG = garden), 4 fix, 5 mow (curG = lawn). here: he stands on it.
   */
  function workAt(el, x, y, here) {
    var i = y * M.W + x;
    if (!M.inParkI(i)) return 0;
    if (curZone && !curZone[blk(x, y)]) return 0;
    var c = claims[i * 256 + (el.z & 255)], d = curDuty;
    if (c !== undefined && c !== cur.id) {
      if (!here) return 0;
      var o = byId[c];
      if (o && o.s !== ST.WALK) return 0;                // somebody is already at it
    }
    if ((d & 1) && (el.lit || el.vom)) return 1;
    if (el.item) {
      if (el.broken) { if (d & 8) return 4; }
      else if ((d & 2) && el.item === 'bin' && el.fill >= BIN_AT) return 2;
    }
    if ((d & 4) && gAdj) {
      var a = gAdj[i];
      if (a && a.z === el.z) {
        for (var k = 0; k < a.g.length; k++) {
          var gi = a.g[k], gc = gclaims[gi];
          if ((gc === undefined || gc === cur.id) && thirsty(gi)) { curG = gi; return 3; }
        }
      }
    }
    if ((d & MOW_BIT) && el.slope < 0 && el.kind !== 'queue' && mowing()) {
      for (var md = 0; md < 4; md++) {
        var li = lawnNext(cur, x, y, md, G.grass.MOW_AT, el.z);
        if (li >= 0) { curG = li; return 5; }
      }
    }
    return 0;
  }
  function scanPred(el, x, y) { return workAt(el, x, y, false) !== 0; }
  function beginHere(m, el, k, now) {
    release(m);
    var x = m.tx, y = m.ty, z = el.z, key = ck(x, y, z), o = claims[key];
    // He takes the tile over from a handyman still walking to it (workAt). That one walks on and
    // finds it taken, but his job no longer holds the claim (job.lost): rebuildClaims (after a load)
    // then gives the same claims as play did. (Releasing his job instead sent him elsewhere at once
    // and cost the gullwing manager a seventh of his profit over six layouts.)
    if (o !== undefined && o !== m.id && byId[o] && byId[o].job) byId[o].job.lost = 1;
    claims[key] = m.id;
    if (k === 5) {                                       // push the mower onto the lawn
      m.job = { k: 'mow', x: x, y: y, z: z, gi: curG, n: 0 };
      gclaims[curG] = m.id;
      mowTo(m, curG);
      return;
    }
    if (k === 3) {                                       // step off the path to the flower bed
      var gi = curG, gx = gi % M.W, gy = (gi / M.W) | 0;
      m.job = { k: 'water', x: x, y: y, z: z, gi: gi };
      gclaims[gi] = m.id;
      Wk.walkTo(m, x + 0.5 + (gx - x) * 0.62, y + 0.5 + (gy - y) * 0.62, { keep: true });
      m.s = ST.OFF;
      return;
    }
    var kind = k === 1 ? 'sweep' : k === 2 ? 'bin' : 'fix';
    m.job = { k: kind, x: x, y: y, z: z };
    if (k !== 1 && el.side !== undefined) m.dir = el.side & 3;
    m.s = ST.WORK; m.w = now + T[kind];
  }
  /**
   * Nearest path tile with work for him within far steps. Lawns come last (A's rule): mow: look
   * only for lawns, else for everything but lawns.
   */
  function seek(m, far, mow) {
    curDuty = mow ? MOW_BIT : m.duty & ~MOW_BIT;
    var res = curDuty ? N.nearest(m.tx, m.ty, m.tz, scanPred, far, true) : null;
    curDuty = m.duty;
    return res;
  }
  function mowTo(m, gi) {
    Wk.walkTo(m, gi % M.W + 0.5, ((gi / M.W) | 0) + 0.5, { keep: true, speed: m.speed * MOW_PACE });
    m.s = ST.OFF;
  }
  function moveOn(m, j, gi) {
    if (gclaims[j.gi] === m.id) delete gclaims[j.gi];
    j.gi = gi; gclaims[gi] = m.id;
    mowTo(m, gi);
  }
  /** A flat footpath of the park beside lawn gi that he can step onto: {x, y, z}, else null. */
  function pathBeside(m, gi) {
    var x = gi % M.W, y = (gi / M.W) | 0, zone = zoneOf(m);
    for (var d = 0; d < 4; d++) {
      var nx = x + DX[d], ny = y + DY[d];
      if (!M.inBounds(nx, ny) || M.own[ny * M.W + nx] !== 1 || (zone && !zone[blk(nx, ny)])) continue;
      var el = P.at(nx, ny);
      if (!el || el.slope >= 0 || el.kind === 'queue' || el.gate !== undefined) continue;
      var a = SIDE[d];
      if (M.cornerZ(x, y, a[0]) !== el.z || M.cornerZ(x, y, a[1]) !== el.z || wallOn(x, y, d) || wallOn(nx, ny, d ^ 2)) continue;
      return { x: nx, y: ny, z: el.z };
    }
    return null;
  }
  /**
   * The next lawn on the shortest walk over the lawns within MOW_REACH of the path tile he left (j.x,
   * j.y) from the one he is on (j.gi) to the nearest one that passes goal(i), straight on first: its
   * tile index, else -1.
   */
  function lawnStep(m, j, goal) {
    var S = 2 * MOW_REACH + 1, x0 = j.x - MOW_REACH, y0 = j.y - MOW_REACH, W = M.W;
    var from = {}, q = [j.gi], h = 0;
    from[j.gi] = -1;
    while (h < q.length) {
      var i = q[h++], x = i % W, y = (i / W) | 0;
      for (var k = 0; k < 4; k++) {
        var d = (m.dir + k) & 3, nx = x + DX[d], ny = y + DY[d];
        if (nx < x0 || ny < y0 || nx >= x0 + S || ny >= y0 + S) continue;
        var n = ny * W + nx;
        if (from[n] !== undefined || lawnNext(m, x, y, d, 0) < 0) continue;
        from[n] = i;
        if (goal(n)) {
          while (from[n] !== j.gi) n = from[n];
          return n;
        }
        q.push(n);
      }
    }
    return -1;
  }
  function longEnough(i) { return G.grass.length(i % M.W, (i / M.W) | 0) >= MOW_ON; }
  /** In the middle of lawn j.gi: cut it, then mow on, or make for a footpath. */
  function mowHere(m) {
    var j = m.job, x = j.gi % M.W, y = (j.gi / M.W) | 0, gi;
    if (G.grass.mow(x, y)) m.st.mown = (m.st.mown | 0) + 1;
    // the mower cuts a swath three tiles wide: the lawns to either side of his heading go too
    for (var sd = 1; sd <= 3; sd += 2) {
      var sx = x + DX[(m.dir + sd) & 3], sy = y + DY[(m.dir + sd) & 3];
      if (G.grass.grows(sx, sy) && G.grass.mow(sx, sy)) m.st.mown = (m.st.mown | 0) + 1;
    }
    if (!j.r && ++j.n < MOW_MAX && (m.duty & MOW_BIT) && G.grass.on() && (gi = lawnStep(m, j, longEnough)) >= 0) { moveOn(m, j, gi); return; }
    if (!j.r) { m.ls = 0; m.sc = 0; }                   // back on the path he scans for other work first
    j.r = 1;
    var p = pathBeside(m, j.gi);
    if (p) {
      release(m);
      Wk.walkTo(m, p.x + 0.5, p.y + 0.5, { z: p.z, onto: p });
      m.s = ST.BACK;
      return;
    }
    gi = lawnStep(m, j, function (i) { return !!pathBeside(m, i); });
    if (gi >= 0) { moveOn(m, j, gi); return; }
    release(m); goBack(m);                               // the lawn changed under him: straight back
  }
  function handyman(m, now) {
    var el = P.at(m.tx, m.ty, m.tz);
    if (gStale && now >= gNext) rebuildGardens(now);
    setCur(m);
    var canMow = (m.duty & MOW_BIT) !== 0 && mowing();
    curDuty = m.duty & ~MOW_BIT;
    var k = workAt(el, m.tx, m.ty, true);
    // a lawn beside his path, when he is on his way to one, or patrolling after a scan that found no
    // other work (m.ls > 0): a handyman back from mowing looks for litter first
    if (!k && canMow && (m.job ? m.job.mow : m.ls > 0)) { curDuty = MOW_BIT; k = workAt(el, m.tx, m.ty, true); }
    curDuty = m.duty;
    if (k) { beginHere(m, el, k, now); return; }
    if (now >= m.sc) {
      var j = m.job, res = null, mow = false;
      if (j) {                                           // still the nearest job? (also the route to it)
        res = seek(m, j.d + 1, false);
        if (!res && j.mow && canMow) { res = seek(m, j.d + 1, true); mow = !!res; }
        if (!res) release(m);
      }
      if (!res) {
        var far = (m.ls & 1) ? FAR : NEAR;
        res = seek(m, far, false);
        if (!res && canMow && far < FAR) res = seek(m, FAR, false);          // litter further off before a lawn
        if (!res && canMow) { res = seek(m, far, true); mow = !!res; }
      }
      if (res && res.dist > 0) {
        j = m.job;
        if (!j || j.x !== res.x || j.y !== res.y || j.z !== res.z) {
          release(m);
          m.job = { k: 'go', x: res.x, y: res.y, z: res.z, d: res.dist };
          if (mow) m.job.mow = 1;
          claims[ck(res.x, res.y, res.z)] = m.id;
        } else {
          j.d = res.dist;
          if (mow) j.mow = 1; else delete j.mow;
        }
        m.sc = 0; m.ls = 0;
        if (Wk.go(m, res.dir)) return;
      } else {
        release(m);
        m.ls = (m.ls + 1) & 7;
        m.sc = now + 45 + (m.id % 31);
      }
    }
    patrol(m, now);
  }

  // ---------------------------------------------------------------- mechanic
  function svcId(rid) { return 'staff.svc:' + rid; }
  /** Nav target at the ride's service tile (registered on demand, targets are not saved). */
  function target(ride, j) {
    var id = svcId(ride.id), p = R.servicePoint(ride), s = p.x + ',' + p.y + ',' + p.z;
    if (svc[ride.id] !== s || !N.hasTarget(id)) { N.setTarget(id, p.x, p.y, p.z); svc[ride.id] = s; }
    if (j) { j.x = p.x; j.y = p.y; j.z = p.z; }
    return id;
  }
  function dropTarget(rid) {
    if (svc[rid] !== undefined) { delete svc[rid]; N.removeTarget(svcId(rid)); }
  }
  function jobValid(m, ride, j) {
    if (j.k === 'repair') return !!ride.broken && ride.broken.mech === m.id;
    return ride.inspMech === m.id && !ride.broken && (j.on === 1 || R.needsInspection(ride));
  }
  function mechanic(m, now) {
    var j = m.job;
    if (j) {
      var ride = R.get(j.ride);
      if (ride && jobValid(m, ride, j)) {
        var r = Wk.toward(m, target(ride, j), m.id, true);
        if (r > 0) return;
        if (r === 0) {                                   // at the exit hut: step up to it
          var ex = ride.exit, d = m.dir;
          if (ex && Math.abs(ex.x - m.tx) + Math.abs(ex.y - m.ty) === 1) d = ex.x > m.tx ? 1 : ex.x < m.tx ? 3 : ex.y > m.ty ? 2 : 0;
          Wk.walkTo(m, m.tx + 0.5 + DX[d] * 0.4, m.ty + 0.5 + DY[d] * 0.4, { keep: true, z: m.z });
          m.dir = d;
          m.s = ST.OFF;
          return;
        }
      }
      release(m);
    }
    patrol(m, now);
  }
  /** Hand the waiting repair and inspection jobs to the nearest free mechanics. */
  function dispatch() {
    var st = state(), warned = st.warned, k, i;
    for (k in warned) {
      var wr = R.get(+k);
      if (!wr || !wr.broken || wr.broken.since !== warned[k]) delete warned[k];
    }
    var jobs = R.jobs();
    if (!jobs.length) return;
    for (var pass = 0; pass < 2; pass++) {
      for (i = 0; i < jobs.length; i++) {
        var job = jobs[i];
        if ((job.job === 'repair') !== (pass === 0)) continue;
        var ride = R.get(job.ride);
        if (!ride) continue;
        if (job.mech) {
          var mm = byId[job.mech];
          if (mm && mm.job && mm.job.ride === job.ride && mm.s !== ST.HELD) continue;
          R.claim(ride, 0);                              // claimed by somebody who is gone
        }
        if (job.job === 'repair' && ride.broken.fixAt) continue;     // the repair is under way already
        assign(ride, job);
      }
    }
  }
  function assign(ride, job) {
    var bit = job.job === 'repair' ? 1 : 2, best = null, bd = 1e9, able = false, id = null;
    for (var i = 0; i < mechs.length; i++) {
      var m = mechs[i];
      if (!(m.duty & bit)) continue;
      var z = zoneOf(m);
      if (z && !z[blk(job.x, job.y)]) continue;
      if (m.s === ST.HELD || m.tz < 0) { able = true; continue; }     // back in a moment
      if (!id) id = target(ride, null);
      var d = N.dist(id, m.tx, m.ty, m.tz, true);
      if (d < 0) continue;
      able = true;
      var j = m.job;
      if (j && !(bit === 1 && j.k === 'inspect' && m.s === ST.WALK)) continue;   // an inspection walk yields to a breakdown
      if (d < bd) { bd = d; best = m; }
    }
    if (best) {
      release(best);
      best.job = { k: job.job, ride: ride.id, x: job.x, y: job.y, z: job.z };
      R.claim(ride, best.id);
      return;
    }
    if (!id) dropTarget(ride.id);
    var st = state();
    if (bit === 1 && !able && st.warned[ride.id] !== ride.broken.since) {
      st.warned[ride.id] = ride.broken.since;
      // (a ride without a path to its exit has said so in the message of its breakdown: ride.news.brokenNoPath)
      var why = R.waitsFor ? R.waitsFor(ride) : null;
      if (!why || why.key !== 'ride.wait.noExitPath') G.news.post({ kind: 'bad', key: 'staff.news.noMechanic', params: { name: R.nameOf(ride) }, focus: { kind: 'ride', id: ride.id } });
    }
  }

  // ------------------------------------------------------------- entertainer
  function crowdPred(el, x, y) {
    if (el.kind === 'queue' || !M.inParkI(y * M.W + x)) return false;
    if (curZone && !curZone[blk(x, y)]) return false;
    return curCrowd.crowdAt(x, y) >= 2;
  }
  /** The queue line that needs him most: long (QUEUE_MIN guests or more), near, in his zone, and with no other entertainer at it. */
  function busiestQueue(m) {
    var rides = R.list(), crew = state().list, zone = zoneOf(m), best = null, bn = QUEUE_MIN - 1;
    for (var i = 0; i < rides.length; i++) {
      var ride = rides[i], n = ride.queue ? ride.queue.length : 0;
      if (n < QUEUE_MIN || n <= bn || ride.status !== 'open' || ride.broken) continue;
      var np = R.navPoint(ride);
      if (!np || (zone && !zone[blk(np.x, np.y)])) continue;
      var steps = N.dist('ride:' + ride.id, m.tx, m.ty, m.tz, true);
      if (steps < 0) continue;
      n -= steps / QUEUE_FAR;
      for (var k = 0; k < crew.length; k++) {
        var o = crew[k];
        if (o !== m && o.type === 'entertainer' && o.job && o.job.ride === ride.id) n -= 2 * QUEUE_MIN;
      }
      if (n > bn) { bn = n; best = ride; }
    }
    return best;
  }
  /**
   * A show where he stands, for the guests within three tiles. tour: the job that brought him to
   * a queue line (null: a crowd): everybody waiting in that line sees it too.
   */
  function show(m, now, tour) {
    m.job = tour ? { k: 'show', ride: tour.ride, t: tour.t } : { k: 'show' };
    m.s = ST.WORK; m.w = now + T.show; m.sc = now + T.show + REST;
    m.st.shows++;
    m.st.cheered += G.guests.cheer(m.x, m.y, 3, 3, tour ? tour.ride : 0);
  }
  /**
   * Entertainers go where the waiting is: to the end of the longest queue line, where their
   * shows keep the guests in line patient and in a good mood, TOUR ticks at a time; with no
   * long queue anywhere, to the nearest crowd.
   */
  function entertainer(m, now) {
    var gu = G.guests, j = m.job;
    if (!gu || !gu.crowdAt) { patrol(m, now); return; }
    if (j && j.k === 'tour') {
      var ride = R.get(j.ride);
      if (ride && ride.queue && ride.status === 'open' && !ride.broken && now - j.t < TOUR) {
        var r = Wk.toward(m, 'ride:' + ride.id, m.id, true);
        if (r > 0) return;
        if (r === 0) {                                   // at the end of the line: a show whenever somebody is waiting
          if (now >= m.sc && ride.queue.length) show(m, now, j); else m.w = now + 20;
          return;
        }
      }
      m.job = null;
    }
    if (now >= m.sc) {
      var q = busiestQueue(m);
      if (q) {
        m.job = { k: 'tour', ride: q.id, t: now };
        if (Wk.toward(m, 'ride:' + q.id, m.id, true) >= 0) return;
        m.job = null;                                    // no way there
      }
      var x = m.tx, y = m.ty, n = 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) n += gu.crowdAt(x + dx, y + dy);
      if (n >= 3) { show(m, now, null); return; }
      setCur(m); curCrowd = gu;
      var res = N.nearest(x, y, m.tz, crowdPred, 9, true);
      if (res && res.dist > 0 && Wk.go(m, res.dir)) return;
      if (!res) m.sc = now + 60 + (m.id % 29);
    }
    patrol(m, now);
  }

  // A smashed bench, bin, lamp or sign is mended by a handyman (duty 'fix'), who puts a new one in
  // its place: that costs REPAIR_SHARE of its price, booked as a running cost, counted in the crew's
  // totals (state.staff.tot.repairs, cents; .mended, pieces) and told to the player once a month
  // when it adds up (monthly()).
  var HAND_GUESTS = 100, MECH_RIDES = 5, GUARD_FROM = 300, GUARD_GUESTS = 250, SHOW_FROM = 150, SHOW_GUESTS = 300;       // S.workload
  var REPAIR_SHARE = 1;
  var VANDAL_NEWS = 4, VANDAL_QUIET = 4;
  function mend(m, j) {
    var el = P.at(j.x, j.y, j.z), def = el && el.item ? G.content.get('pathItem', el.item) : null;
    if (!P.repairItem(j.x, j.y, j.z)) return;
    var cost = Math.round((def ? def.cost : 0) * REPAIR_SHARE), tot = state().tot;
    m.st.fixed++;
    tot.mended = (tot.mended || 0) + 1; tot.repairs = (tot.repairs || 0) + cost;
    if (cost > 0) G.finance.spend(cost, G.finance.CAT.RUNNING);
  }
  /** What mending one smashed item of this kind costs, in cents. */
  function repairCost(item) { var def = G.content.get('pathItem', item); return def ? Math.round(def.cost * REPAIR_SHARE) : 0; }

  // ------------------------------------------------------------------- guard
  function troublePred(el, x, y) {
    if (!M.inParkI(y * M.W + x)) return false;
    if (curZone && !curZone[blk(x, y)]) return false;
    if (!curCrowd.troubleAt(x, y)) return false;
    // Where a colleague stands already he is not needed: the guards spread over the trouble spots.
    for (var i = 0; i < guards.length; i++) {
      var o = guards[i], dx = o.x - x - 0.5, dy = o.y - y - 0.5;
      if (o !== cur && o.s !== ST.HELD && dx * dx + dy * dy < GUARD_APART * GUARD_APART) return false;
    }
    return true;
  }
  var GUARD_APART = 6;              // tiles round a guard that are his: another guard looks elsewhere
  /**
   * Guards go where the trouble is: towards the nearest guests unhappy enough to smash things
   * (G.guests.troubleAt), and stay near them. With nobody like that in reach they patrol.
   */
  function guard(m, now) {
    var gu = G.guests;
    if (gu && gu.troubleAt && now >= m.sc) {
      setCur(m); curCrowd = gu;
      var res = N.nearest(m.tx, m.ty, m.tz, troublePred, GUARD_SEEK, true);
      if (res) {
        m.job = { k: 'watch', x: res.x, y: res.y, z: res.z };
        m.sc = now + 16;
        if (res.dist > GUARD_CLOSE && Wk.go(m, res.dir)) return;
      } else {
        m.job = null;
        m.sc = now + 50 + (m.id % 31);
      }
    }
    patrol(m, now);
  }

  // ------------------------------------------------------------------ patrol
  function zonePred(el, x, y) { return curZone[blk(x, y)] === 1 && el.kind !== 'queue'; }
  /** One random step: inside the park, inside the patrol zone, not into queue lines, not straight back. */
  function patrol(m, now) {
    var el = P.at(m.tx, m.ty, m.tz), W = M.W, zone = zoneOf(m);
    var inside = M.inParkI(m.ty * W + m.tx), inQ = el.kind === 'queue';
    var inZone = !zone || zone[blk(m.tx, m.ty)] === 1;
    if (!inZone && now >= m.zt) {
      setCur(m);
      var res = N.nearest(m.tx, m.ty, m.tz, zonePred, 64, true);
      if (res && res.dist > 0 && Wk.go(m, res.dir)) return;
      m.zt = now + 400;                                  // no way there: stroll here for a while
    }
    var back = m.m > 0 ? m.dir ^ 2 : -1, n = 0, o0 = -1, o1 = -1, o2 = -1, canBack = false;
    for (var d = 0; d < 4; d++) {
      if (!((el.con >> d) & 1)) continue;
      var nb = P.neighbour(m.tx, m.ty, el, d);
      if (!nb) continue;
      var nx = m.tx + DX[d], ny = m.ty + DY[d];
      if (inside && (nb.gate !== undefined || !M.inParkI(ny * W + nx))) continue;
      if (!inQ && nb.kind === 'queue') continue;
      if (zone && inZone && !zone[blk(nx, ny)]) continue;
      if (d === back) { canBack = true; continue; }
      if (n === 0) o0 = d; else if (n === 1) o1 = d; else o2 = d;
      n++;
    }
    if (n === 0) {
      if (canBack && Wk.go(m, back)) return;
      m.w = now + 40;
      return;
    }
    var pick = n === 1 ? 0 : G.rng.int(n);
    if (!Wk.go(m, pick === 0 ? o0 : pick === 1 ? o1 : o2)) m.w = now + 20;
  }

  /** The path under the member is gone: walk to the nearest footpath, else appear at the gate. */
  function rescue(m, now) {
    release(m);
    m.s = ST.WALK;
    var cx = Math.floor(m.x), cy = Math.floor(m.y), best = null, bd = 1e9;
    for (var r = 0; r <= 8 && !best; r++) {
      for (var y = cy - r; y <= cy + r; y++) {
        for (var x = cx - r; x <= cx + r; x++) {
          if ((Math.abs(x - cx) !== r && Math.abs(y - cy) !== r) || !M.inPark(x, y)) continue;
          var el = P.at(x, y);
          if (!el || el.kind === 'queue') continue;
          var d = (x - cx) * (x - cx) + (y - cy) * (y - cy) + Math.abs(el.z - m.z) * 0.5;
          if (d < bd) { bd = d; best = { x: x, y: y, z: el.z, h: P.heightAt(el, x + 0.5, y + 0.5) }; }
        }
      }
    }
    if (best) { Wk.walkTo(m, best.x + 0.5, best.y + 0.5, { z: best.h, onto: best }); return; }
    var sp = gateSpot();
    if (sp && Wk.placeOnPath(m, sp.x, sp.y, sp.z, sp.dir)) return;
    Wk.placeFree(m, m.x, m.y);
    m.w = now + 90;
  }

  // ------------------------------------------------------------ work and tick
  function goBack(m) {
    var el = P.at(m.tx, m.ty, m.tz);
    m.s = ST.WALK;
    if (!el) return;                                     // the path went: decide() rescues him
    Wk.walkTo(m, m.tx + 0.5, m.ty + 0.5, { keep: true, z: P.heightAt(el, m.tx + 0.5, m.ty + 0.5) });
    m.s = ST.BACK;
  }
  /** Arrived at the spot beside the path (flower bed, exit hut): start the job. */
  function startWork(m, now) {
    var j = m.job;
    if (!j) { goBack(m); return; }
    if (j.k === 'water') { m.s = ST.WORK; m.w = now + T.water; return; }
    if (j.k === 'mow') { mowHere(m); return; }
    var ride = R.get(j.ride);
    if (!ride || !jobValid(m, ride, j)) { release(m); goBack(m); return; }
    j.on = 1;
    m.s = ST.WORK;
    m.w = now + (j.k === 'repair' ? Math.max(1, R.startRepair(ride, m.id)) : R.INSPECT_TICKS);
  }
  function finishWork(m, now) {
    var j = m.job, st = m.st, k = j ? j.k : '', ride;
    if (k === 'repair') {
      ride = R.get(j.ride);
      if (ride && ride.broken) {                         // the ride finishes on its own slow update
        m.w = now + (ride.broken.fixAt ? 6 : Math.max(1, R.startRepair(ride, m.id)));
        return;
      }
      if (ride) st.repairs++;
      m.job = null; dropTarget(j.ride); goBack(m);
      return;
    }
    if (k === 'inspect') {
      ride = R.get(j.ride);
      if (ride && !ride.broken) { R.inspect(ride); st.inspections++; }
      m.job = null; dropTarget(j.ride); goBack(m);
      return;
    }
    if (k === 'water') {
      if (waterAt(j.gi)) st.watered++;
      release(m); goBack(m);
      return;
    }
    if (k === 'show') { m.job = j.ride ? { k: 'tour', ride: j.ride, t: j.t } : null; m.s = ST.WALK; return; }
    if (k === 'sweep') { if (P.clean(j.x, j.y, j.z)) st.swept++; }
    else if (k === 'bin') { if (P.binEmpty(j.x, j.y, j.z)) st.bins++; }
    else if (k === 'fix') mend(m, j);
    release(m);
    m.s = ST.WALK; m.sc = 0;
  }
  function decide(m, now) {
    if (!Wk.onPath(m)) { rescue(m, now); return; }
    var t = m.type;
    if (t === 'handyman') handyman(m, now);
    else if (t === 'mechanic') mechanic(m, now);
    else if (t === 'entertainer') entertainer(m, now);
    else guard(m, now);
  }
  function step(m, now) {
    var s = m.s;
    if (s === ST.HELD || now < m.w) return;
    if (s === ST.WORK) { finishWork(m, now); return; }
    if (Wk.step(m) === 0) return;
    if (s === ST.OFF) { startWork(m, now); return; }
    if (s === ST.BACK) m.s = ST.WALK;
    decide(m, now);
  }
  function tick() {
    var list = state().list, now = G.state.clock.tick;
    for (var i = 0; i < list.length; i++) step(list[i], now);
    if (now % 20 === 7) dispatch();
    if ((now & 511) === 3) rebuildClaims();
  }

  // ---------------------------------------------------------------- creation
  function create(type, spot, a) {
    var st = state(), def = DEFS[type], rng = G.rng;
    var m = Wk.init({ id: G.newId(), type: type, num: (st.nums[type] = (st.nums[type] | 0) + 1) },
      { lane: 0.06 + rng.float() * 0.2, off: (rng.float() - 0.5) * 0.24, speed: def.speed });
    m.v = rng.int(24);
    var cos = a.costume === undefined ? st.costume : a.costume;
    m.cos = type === 'entertainer' && cos >= 0 && cos < COSTUMES ? cos | 0 : 0;
    m.look = lookOf(m);
    m.s = ST.WALK; m.w = 0; m.sc = 0; m.zt = 0; m.ls = 0; m.job = null;
    m.duty = (1 << def.duties.length) - 1;
    m.t0 = G.state.clock.tick;
    m.st = { swept: 0, bins: 0, fixed: 0, watered: 0, repairs: 0, inspections: 0, deterred: 0, shows: 0, cheered: 0, paid: 0 };
    Wk.placeOnPath(m, spot.x, spot.y, spot.z, spot.dir === undefined ? rng.int(4) : spot.dir);
    st.list.push(m);
    st.tot.hired++;
    index();
    return m;
  }
  function putBack(m) {
    if (!Wk.placeOnPath(m, m.tx, m.ty, m.tz < 0 ? undefined : m.tz, m.dir)) Wk.placeFree(m, m.x, m.y);
    m.s = ST.WALK; m.w = 0;
  }
  function member(a) { return byId[a.id] || null; }

  // ---------------------------------------------------------------- public API
  var S = G.staff = {
    TYPES: TYPES, DEFS: DEFS, ST: ST, ZB: ZB, MAX: MAX_STAFF, UNIFORMS: UNIFORMS, COSTUMES: COSTUMES,
    list: function () { return state().list; },
    get: function (id) { return byId[id] || null; },
    /** Head count, of one type or of everybody. */
    count: function (type) {
      var list = state().list, n = 0;
      if (!type) return list.length;
      for (var i = 0; i < list.length; i++) if (list[i].type === type) n++;
      return n;
    },
    /** Monthly wage of a type in cents, and of the whole crew. */
    wage: function (type) { return DEFS[type] ? DEFS[type].wage : 0; },
    monthlyWages: function () {
      var list = state().list, sum = 0;
      for (var i = 0; i < list.length; i++) sum += DEFS[list[i].type].wage;
      return sum;
    },
    /** Name to show with G.tv: the player's string or a reference to the default name. */
    nameOf: function (m) { return m.name || { key: 'staff.autoName', params: { type: { key: 'staff.type.' + m.type }, n: m.num } }; },
    /** What the member is doing: {key, params} (show with G.tv). */
    activity: function (m) {
      var j = m.job, k = j ? j.k : '';
      if (m.s === ST.HELD) return { key: 'staff.act.held' };
      if (m.tz < 0) return { key: 'staff.act.lost' };
      if (k === 'repair' || k === 'inspect') {
        var ride = R.get(j.ride), on = m.s === ST.WORK;
        return { key: 'staff.act.' + (on ? k : k === 'repair' ? 'goRepair' : 'goInspect'), params: { name: ride ? R.nameOf(ride) : '' } };
      }
      if (k === 'tour' || (k === 'show' && j.ride)) {
        var q = R.get(j.ride);
        return { key: 'staff.act.' + (k === 'tour' ? 'tour' : 'showQueue'), params: { name: q ? R.nameOf(q) : '' } };
      }
      return { key: 'staff.act.' + (k || 'patrol') };
    },
    /** G.peepLook.POSE of a standing member (the UI shows WALK while he moves). */
    pose: function (m) {
      if (m.s !== ST.WORK || !m.job) return L.POSE.STAND;
      var k = m.job.k;
      return k === 'sweep' || k === 'bin' ? L.POSE.SWEEP : k === 'water' ? L.POSE.WATER : k === 'mow' ? L.POSE.MOW : k === 'show' ? L.POSE.CHEER : L.POSE.FIX;
    },
    position: function (m) { return { x: m.x, y: m.y, z: m.z }; },
    isHidden: function (m) { return m.s === ST.HELD; },
    /** Guests ask before they vandalise: is a security guard within r tiles of (x, y)? */
    guardNear: function (x, y, r) {
      var r2 = (r === undefined ? GUARD_R : r); r2 *= r2;
      for (var i = 0; i < guards.length; i++) {
        var g = guards[i], dx = g.x - x, dy = g.y - y;
        if (g.s !== ST.HELD && dx * dx + dy * dy <= r2) { g.st.deterred++; return true; }
      }
      return false;
    },
    // ---- patrol zones
    blockAt: function (x, y) { return blk(x, y); },
    blockRect: function (b) { var bx = b % BWD, by = (b / BWD) | 0; return { x0: bx * ZB, y0: by * ZB, x1: Math.min(M.W, bx * ZB + ZB) - 1, y1: Math.min(M.H, by * ZB + ZB) - 1 }; },
    hasZone: function (m) { return !!(m.zone && m.zone.length); },
    inZone: function (m, x, y) { var z = zoneOf(m); return !z || z[blk(x, y)] === 1; },
    /** Crew totals for other modules: {count, byType: {type: n}, wages (per month), paid (lifetime)}. */
    stats: function () {
      var list = state().list, by = {};
      for (var i = 0; i < list.length; i++) by[list[i].type] = (by[list[i].type] | 0) + 1;
      return { count: list.length, byType: by, wages: S.monthlyWages(), paid: state().tot.wages };
    },
    /** Vandalism mended so far: {mended (pieces), repairs (cents)}; what mending one item costs. */
    totals: function () { var t = state().tot; return { mended: t.mended || 0, repairs: t.repairs || 0, wages: t.wages }; },
    repairCost: repairCost,
    REPAIR_SHARE: REPAIR_SHARE,
    /**
     * How many of a kind this park can keep busy, for the hiring page (a rule of thumb, shown before
     * anybody is hired; nothing in the game enforces it):
     *   handyman     one for every HAND_GUESTS guests in the park, one as soon as there is a ride
     *   mechanic     one for every MECH_RIDES rides
     *   security     none below GUARD_FROM guests (a small crowd smashes less than a guard costs),
     *                then one for every GUARD_GUESTS
     *   entertainer  none below SHOW_FROM guests, then one for every SHOW_GUESTS
     * Returns {have, need, guests, rides}.
     */
    workload: function (type) {
      var guests = G.state.park ? G.state.park.guests | 0 : 0, rides = 0, list = R.list(), need = 0;
      for (var i = 0; i < list.length; i++) if (R.isAttraction(list[i])) rides++;
      if (type === 'handyman') need = rides || guests ? Math.max(1, Math.ceil(guests / HAND_GUESTS)) : 0;
      else if (type === 'mechanic') need = Math.ceil(rides / MECH_RIDES);
      else if (type === 'security') need = guests < GUARD_FROM ? 0 : Math.max(1, Math.round(guests / GUARD_GUESTS));
      else if (type === 'entertainer') need = guests < SHOW_FROM ? 0 : Math.max(1, Math.round(guests / SHOW_GUESTS));
      return { have: S.count(type), need: need, guests: guests, rides: rides };
    },
    WORKLOAD: { HAND_GUESTS: HAND_GUESTS, MECH_RIDES: MECH_RIDES, GUARD_FROM: GUARD_FROM, GUARD_GUESTS: GUARD_GUESTS, SHOW_FROM: SHOW_FROM, SHOW_GUESTS: SHOW_GUESTS },
    /**
     * The crew's wages against what the park took last month (admission, ride tickets, shop sales):
     * {wages, takings (cents a month), share (wages / takings; 0 while nothing was taken)}.
     */
    wageShare: function () {
      var ms = G.finance.months(), last = ms.length > 1 ? ms[ms.length - 2].v : null, wages = S.monthlyWages();
      var takings = last ? (last.admission || 0) + (last.rides || 0) + (last.shops || 0) : 0;
      return { wages: wages, takings: takings, share: takings > 0 ? wages / takings : 0 };
    },
    /**
     * Footpath tiles of the park (not queue lines) that would be in no handyman's patrol zone if member
     * `id` were dismissed, counted only when that takes some away from his zone (all of the park when
     * he has none), else 0; 0 for anybody but a handyman. The dismiss dialog warns with it.
     */
    uncoveredIfFired: function (id) {
      var m = byId[id];
      if (!m || m.type !== 'handyman') return 0;
      var list = state().list, other = [], i;
      for (i = 0; i < list.length; i++) {
        var o = list[i];
        if (o === m || o.type !== 'handyman') continue;
        var oz = zoneOf(o);
        if (!oz) return 0;                               // somebody still works all over the park
        other.push(oz);
      }
      var mine = zoneOf(m), n = 0, lost = 0;
      M.forEachElement(function (el, x, y) {
        if (el.t !== 'path' || el.kind === 'queue' || !M.inParkI(y * M.W + x)) return;
        var b = blk(x, y);
        for (var k = 0; k < other.length; k++) if (other[k][b]) return;
        n++;
        if (!mine || mine[b]) lost++;
      });
      return lost ? n : 0;
    },
    uniform: function (type) { return state().uniform[type] | 0; },
    /** The look (G.peepLook code) a member of this type hired now would have: for the hiring tool's figure. */
    lookFor: function (type) { return DEFS[type] ? lookOf({ type: type, v: 0, cos: state().costume | 0 }) : 0; },
  };

  /** Hire: {type, x?, y?, z?, costume?}. Without a tile the new member appears at the park gate. */
  S.hire = G.defineAction('staff.hire', {
    category: 'wages',
    check: function (a) {
      if (!DEFS[a.type]) return G.fail('staff.err.type');
      if (state().list.length >= MAX_STAFF) return G.fail('staff.err.max');
      var spot = a.x !== undefined ? pathSpot(a.x, a.y, a.z) : gateSpot();
      if (!spot) return G.fail(a.x !== undefined ? 'staff.err.needPath' : 'staff.err.noPath');
      return G.ok(0, { spot: spot });
    },
    apply: function (a, r) { r.id = create(a.type, r.spot, a).id; },
    where: function () { return null; },
  });
  /** Fire: {id}. */
  S.fire = G.defineAction('staff.fire', {
    category: 'wages',
    check: function (a) { return member(a) ? G.ok(0) : G.fail('staff.err.gone'); },
    apply: function (a) {
      var m = member(a), st = state();
      release(m);
      st.list.splice(st.list.indexOf(m), 1);
      st.tot.fired++;
      delete zones[m.id];
      index();
    },
    where: function () { return null; },
  });
  /** Rename: {id, name} (empty: back to the default name). */
  S.rename = G.defineAction('staff.rename', {
    category: 'misc',
    check: function (a) { return member(a) ? G.ok(0) : G.fail('staff.err.gone'); },
    apply: function (a) {
      var m = member(a), name = String(a.name || '').trim().slice(0, 32);
      if (name) m.name = name; else delete m.name;
    },
  });
  /** Switch one duty on or off: {id, duty: 'sweep' | 'bins' | 'water' | 'fix' | 'mow' | 'repair' | 'inspect', on}. */
  S.setDuty = G.defineAction('staff.setDuty', {
    category: 'misc',
    check: function (a) {
      var m = member(a);
      if (!m) return G.fail('staff.err.gone');
      var i = DEFS[m.type].duties.indexOf(a.duty);
      return i < 0 ? G.fail('staff.err.duty') : G.ok(0, { bit: 1 << i });
    },
    apply: function (a, r) {
      var m = member(a);
      m.duty = a.on ? m.duty | r.bit : m.duty & ~r.bit;
      if (m.s === ST.WALK) { release(m); m.sc = 0; }
    },
  });
  /** Uniform colour of a type: {type, color: 0 (default) .. 8}; repaints everybody of that type. */
  S.setUniform = G.defineAction('staff.setUniform', {
    category: 'misc',
    check: function (a) {
      if (!DEFS[a.type] || a.type === 'entertainer') return G.fail('staff.err.type');
      return a.color >= 0 && a.color < UNIFORMS ? G.ok(0) : G.fail('staff.err.type');
    },
    apply: function (a) {
      var st = state(), list = st.list;
      st.uniform[a.type] = a.color | 0;
      for (var i = 0; i < list.length; i++) if (list[i].type === a.type) list[i].look = lookOf(list[i]);
    },
  });
  /** Entertainer costume: {id, costume: 0 .. COSTUMES - 1}; without id: the costume of new hires. */
  S.setCostume = G.defineAction('staff.setCostume', {
    category: 'misc',
    check: function (a) {
      if (!(a.costume >= 0 && a.costume < COSTUMES)) return G.fail('staff.err.type');
      if (a.id === undefined) return G.ok(0);
      var m = member(a);
      return !m ? G.fail('staff.err.gone') : m.type !== 'entertainer' ? G.fail('staff.err.type') : G.ok(0);
    },
    apply: function (a) {
      var m = member(a);
      if (!m) { state().costume = a.costume | 0; return; }
      m.cos = a.costume | 0;
      m.look = lookOf(m);
    },
  });
  /**
   * Patrol zone: {id, blocks: [block ids], on} adds or removes blocks,
   * {id, rect: [x0, y0, x1, y1], on} does the same for the blocks touching a
   * tile rectangle, {id, clear: true} removes the zone (whole park again).
   */
  S.setZone = G.defineAction('staff.setZone', {
    category: 'misc',
    check: function (a) {
      if (!member(a)) return G.fail('staff.err.gone');
      if (a.clear) return G.ok(0, { blocks: [] });
      var out = [], n = BWD * Math.ceil(M.H / ZB), i;
      if (a.rect) {
        var x0 = Math.max(0, Math.min(a.rect[0], a.rect[2])), x1 = Math.min(M.W - 1, Math.max(a.rect[0], a.rect[2]));
        var y0 = Math.max(0, Math.min(a.rect[1], a.rect[3])), y1 = Math.min(M.H - 1, Math.max(a.rect[1], a.rect[3]));
        for (var by = (y0 / ZB) | 0; by <= ((y1 / ZB) | 0); by++) for (var bx = (x0 / ZB) | 0; bx <= ((x1 / ZB) | 0); bx++) out.push(by * BWD + bx);
      } else if (a.blocks) {
        for (i = 0; i < a.blocks.length; i++) if (a.blocks[i] >= 0 && a.blocks[i] < n) out.push(a.blocks[i] | 0);
      }
      return out.length ? G.ok(0, { blocks: out }) : G.fail('err.offMap');
    },
    apply: function (a, r) {
      var m = member(a), set = {}, i, out = [];
      if (!a.clear) {
        for (i = 0; m.zone && i < m.zone.length; i++) set[m.zone[i]] = 1;
        for (i = 0; i < r.blocks.length; i++) { if (a.on === false) delete set[r.blocks[i]]; else set[r.blocks[i]] = 1; }
        for (var k in set) out.push(+k);
        out.sort(function (p, q) { return p - q; });
      }
      if (out.length) m.zone = out; else delete m.zone;
      delete zones[m.id];
      m.zt = 0; m.sc = 0;
      if (m.type === 'handyman' && m.s === ST.WALK) release(m);
    },
    where: function () { return null; },
  });
  /** Pick a member up: {id}. He drops his job and is hidden until put down. */
  S.pickUp = G.defineAction('staff.pickUp', {
    category: 'misc',
    check: function (a) {
      var m = member(a);
      return !m ? G.fail('staff.err.gone') : m.s === ST.HELD ? G.fail('staff.err.busy') : G.ok(0);
    },
    apply: function (a) {
      var m = member(a);
      release(m);
      Wk.stop(m);
      m.s = ST.HELD; m.w = 0;
    },
  });
  /** Put a held member down on a path tile of the park: {id, x, y, z?}; without x: back where he was. */
  S.drop = G.defineAction('staff.drop', {
    category: 'misc',
    check: function (a) {
      var m = member(a);
      if (!m) return G.fail('staff.err.gone');
      if (m.s !== ST.HELD) return G.fail('staff.err.notHeld');
      if (a.x === undefined) return G.ok(0, { back: true });
      if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
      var spot = pathSpot(a.x, a.y, a.z);
      return spot ? G.ok(0, { z: spot.z }) : G.fail('staff.err.needPath');
    },
    apply: function (a, r) {
      var m = member(a);
      if (r.back) putBack(m);
      else { Wk.placeOnPath(m, a.x, a.y, r.z); m.s = ST.WALK; m.w = 0; }
      m.sc = 0; m.zt = 0;
    },
    where: function () { return null; },
  });

  R.autoService = false;                // rides wait for a mechanic from now on
  G.events.on('mapChanged', function (e) { if (!e || e.els !== false) gStale = true; });
  G.events.on('rideRemoved', function (ride) { if (ride) dropTarget(ride.id); });
  G.news.registerFocus('staff', function (f) { var m = byId[f.id]; return m ? S.position(m) : null; });

  /** G.debug.staff(n, type): hire n members of a type (default: a mixed crew) at the gate, free. */
  G.debug.staff = function (n, type) {
    for (var i = 0; i < (n || 1); i++) S.hire({ type: type || TYPES[i % 4] }, { free: true });
    return state().list.length;
  };

  G.registerModule({
    name: 'staff',
    // 2: handymen have the duty 'mow' (bit 4). Hired before it existed they gain it, as new hires do.
    version: 2,
    migrate: {
      1: function (state) {
        var list = state.staff && state.staff.list;
        for (var i = 0; list && i < list.length; i++) if (list[i].type === 'handyman') list[i].duty |= MOW_BIT;
      },
    },
    init: function (state) {
      state.staff = { list: [], nums: {}, uniform: { handyman: 0, mechanic: 0, security: 0 }, costume: 0, acc: 0, tot: { wages: 0, hired: 0, fired: 0 }, warned: {} };
    },
    load: function (state) {
      if (!state.staff) this.init(state);
      BWD = Math.ceil(M.W / ZB);
      zones = {}; svc = {}; gAdj = null; gAt = null; gStale = true; gNext = 0;
      index();
      var list = state.staff.list;
      for (var i = 0; i < list.length; i++) {
        if (list[i].s === ST.HELD) putBack(list[i]);     // the hand is not saved
        // hired before entertainers and guards walked briskly
        if ((list[i].type === 'entertainer' && list[i].speed === 0.025) || (list[i].type === 'security' && list[i].speed === 0.027)) list[i].speed = DEFS[list[i].type].speed;
      }
      rebuildClaims();
    },
    tick: tick,
    /**
     * What vandals cost is told when it adds up: VANDAL_NEWS pieces or more mended in a month, and
     * not more often than every VANDAL_QUIET months (tot.mm, tot.mc: the totals a month ago; tot.vn:
     * the month of the last message).
     */
    monthly: function () {
      var tot = state().tot, n = (tot.mended || 0) - (tot.mm || 0), cost = (tot.repairs || 0) - (tot.mc || 0), month = G.clock.monthsElapsed();
      tot.mm = tot.mended || 0; tot.mc = tot.repairs || 0;
      if (n < VANDAL_NEWS || (tot.vn !== undefined && month - tot.vn < VANDAL_QUIET)) return;
      tot.vn = month;
      G.news.post({ kind: 'bad', key: guards.length ? 'staff.news.vandals' : 'staff.news.vandalsNoGuard', params: { n: n, cost: G.fmt.money(cost, { whole: true }) } });
    },
    /** Wages are quoted per month and paid by the day. */
    daily: function () {
      var st = state(), list = st.list, days = C.DAYS_PER_MONTH, sum = 0;
      for (var i = 0; i < list.length; i++) {
        var w = DEFS[list[i].type].wage;
        sum += w;
        list[i].st.paid += w / days;
      }
      st.acc += sum / days;
      var c = Math.floor(st.acc + 1e-6);
      if (c > 0) {
        st.acc -= c;
        st.tot.wages += c;
        G.finance.spend(c, G.finance.CAT.WAGES);
      }
    },
  });

  G.i18n.add({
    en: {
      'staff.type.handyman': 'Handyman', 'staff.type.mechanic': 'Mechanic', 'staff.type.security': 'Security guard',
      'staff.type.entertainer': 'Entertainer', 'staff.autoName': '{type} {n}',
      'staff.err.type': 'That does not fit this kind of staff', 'staff.err.max': 'The park cannot employ any more staff',
      'staff.err.noPath': 'Build a footpath first: new staff start on a path',
      'staff.err.needPath': 'Staff can only be put down on a path inside the park',
      'staff.err.gone': 'This staff member no longer works here', 'staff.err.busy': 'Already in your hand',
      'staff.err.notHeld': 'Pick the staff member up first', 'staff.err.duty': 'This staff member has no such duty',
      'staff.act.patrol': 'Patrolling', 'staff.act.go': 'Walking to the next job', 'staff.act.sweep': 'Sweeping the path',
      'staff.act.bin': 'Emptying a litter bin', 'staff.act.fix': 'Repairing path furniture', 'staff.act.water': 'Watering the flowers',
      'staff.act.mow': 'Mowing the lawn', 'staff.duty.mow': 'Mow lawns',
      'staff.act.goRepair': 'Called to {name}', 'staff.act.repair': 'Repairing {name}',
      'staff.act.goInspect': 'Heading for {name} to inspect it', 'staff.act.inspect': 'Inspecting {name}',
      'staff.act.show': 'Entertaining the guests', 'staff.act.held': 'Dangling from your hand', 'staff.act.lost': 'Looking for a path',
      'staff.act.tour': 'To the queue of {name}', 'staff.act.showQueue': 'Entertaining at {name}',
      'staff.act.watch': 'Keeping an eye on unhappy guests',
      'staff.duty.sweep': 'Sweep paths', 'staff.duty.bins': 'Empty litter bins', 'staff.duty.water': 'Water gardens',
      'staff.duty.fix': 'Fix path furniture', 'staff.duty.repair': 'Answer breakdown calls', 'staff.duty.inspect': 'Inspect rides',
      'staff.news.noMechanic': '{name} has broken down and no mechanic can get to it',
      'staff.news.vandals': 'Vandals smashed {n} benches, bins and lamps this month. Replacing them cost {cost}.',
      'staff.news.vandalsNoGuard': 'Vandals smashed {n} benches, bins and lamps this month. Replacing them cost {cost}. Security guards keep vandals in check.',
    },
    zh: {
      'staff.type.handyman': '清洁工', 'staff.type.mechanic': '机械师', 'staff.type.security': '保安',
      'staff.type.entertainer': '演员', 'staff.autoName': '{type} {n} 号',
      'staff.err.type': '这类员工不适用', 'staff.err.max': '乐园无法再雇用更多员工',
      'staff.err.noPath': '请先修建步道：新员工要从步道上岗',
      'staff.err.needPath': '只能把员工放在园内的步道上',
      'staff.err.gone': '这名员工已不在此工作', 'staff.err.busy': '已经在你手里了',
      'staff.err.notHeld': '请先把员工提起来', 'staff.err.duty': '这名员工没有这项职责',
      'staff.act.patrol': '巡逻中', 'staff.act.go': '前往下一处工作', 'staff.act.sweep': '正在清扫步道',
      'staff.act.bin': '正在清空垃圾桶', 'staff.act.fix': '正在修理步道物件', 'staff.act.water': '正在给花坛浇水',
      'staff.act.mow': '正在修剪草坪', 'staff.duty.mow': '修剪草坪',
      'staff.act.goRepair': '正赶去修理{name}', 'staff.act.repair': '正在修理{name}',
      'staff.act.goInspect': '正前往检查{name}', 'staff.act.inspect': '正在检查{name}',
      'staff.act.show': '正在为游客表演', 'staff.act.held': '被你拎在半空', 'staff.act.lost': '正在找路',
      'staff.act.tour': '前往{name}的队伍', 'staff.act.showQueue': '正在为{name}的队伍表演',
      'staff.act.watch': '正在留意不满的游客',
      'staff.duty.sweep': '清扫步道', 'staff.duty.bins': '清空垃圾桶', 'staff.duty.water': '浇灌花坛',
      'staff.duty.fix': '修理步道物件', 'staff.duty.repair': '响应故障报修', 'staff.duty.inspect': '检查游乐设施',
      'staff.news.noMechanic': '{name}出了故障，但没有机械师能赶过去',
      'staff.news.vandals': '本月有 {n} 件长椅、垃圾桶、路灯等被人砸坏，更换花了 {cost}。',
      'staff.news.vandalsNoGuard': '本月有 {n} 件长椅、垃圾桶、路灯等被人砸坏，更换花了 {cost}。雇用保安可以震慑破坏者。',
    },
  });
})();
