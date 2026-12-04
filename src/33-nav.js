// 33-nav.js -- routing over the path network (G.nav): a node graph over the
// path elements (stacked levels and slopes included), connected components,
// and one flow field per registered target (BFS distance map, computed
// lazily, kept in a bounded LRU cache, invalidated only when a path change
// touches nodes the field reaches).
// One-way links: a no-entry sign (path item with `barrier`, on side s of its tile) forbids guests
// to step onto that tile across side s. The graph stays undirected; the ban is a bit per node and
// side (nBan), honoured by every query unless it is asked with `free` (staff, and a guest who
// would otherwise be shut in). Fields come in two kinds, with and without the bans.
// SIM LAYER: no DOM access. Everything here is a derived cache: nothing is
// saved; targets are re-registered by their owners in their `load` hooks.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, DX = G.DX, DY = G.DY;
  var INF = 0xFFFF, MAX_FIELDS = 96;
  var QUEUE = 1, GATE = 4;

  // Node arrays (index = node id, stable until the next load).
  var cap = 0, count = 0, live = 0, built = false;
  var nX, nY, nZ, nNb, nFlag, nBan, nNext, nEl = [], free = [];
  var bans = 0;                          // nodes that carry a ban (0: the two kinds of field are the same)
  var head = null;                       // tile index -> first node of the tile (-1: none)
  var dirtyList = [], dirtyMark = null;  // tiles whose paths changed since the last flush
  var comp = null, compDirty = true, compCount = 0;
  var queue = null, stamp = null, stampNo = 0, from = null;   // BFS scratch
  var targets = {}, fields = [], useClock = 0, bfsCount = 0;

  function alloc(n) {
    var oX = nX, oY = nY, oZ = nZ, oNb = nNb, oF = nFlag, oN = nNext, oB = nBan;
    cap = n;
    nX = new Int16Array(n); nY = new Int16Array(n); nZ = new Int16Array(n);
    nNb = new Int32Array(n * 4).fill(-1); nFlag = new Uint8Array(n); nBan = new Uint8Array(n); nNext = new Int32Array(n).fill(-1);
    comp = new Int32Array(n); queue = new Int32Array(n); stamp = new Uint32Array(n); from = new Int8Array(n);
    stampNo = 0;
    if (oX) { nX.set(oX); nY.set(oY); nZ.set(oZ); nNb.set(oNb); nFlag.set(oF); nNext.set(oN); nBan.set(oB); }
    for (var i = 0; i < fields.length; i++) { fields[i].dist = null; fields[i].stale = true; }
    compDirty = true;
  }
  function flagsOf(el) { return (el.kind === 'queue' ? QUEUE : 0) | (el.gate ? GATE : 0); }
  function addNode(x, y, el) {
    var n = free.length ? free.pop() : count++;
    if (n >= cap) alloc(cap * 2);
    var t = y * M.W + x;
    nX[n] = x; nY[n] = y; nZ[n] = el.z; nEl[n] = el; nFlag[n] = flagsOf(el); nBan[n] = 0;
    nNext[n] = head[t]; head[t] = n;
    nNb[n * 4] = nNb[n * 4 + 1] = nNb[n * 4 + 2] = nNb[n * 4 + 3] = -1;
    for (var i = 0; i < fields.length; i++) if (fields[i].dist) fields[i].dist[n] = INF;
    live++;
    return n;
  }
  function nodeOfEl(x, y, el) {
    for (var n = head[y * M.W + x]; n >= 0; n = nNext[n]) if (nEl[n] === el) return n;
    return -1;
  }
  function staleBy(n) {
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (!f.stale && f.dist[n] !== INF) f.stale = true;
    }
  }
  // A path laid on the very tile a target names: a field that found no path there (and so reaches
  // nothing, which staleBy cannot see) must be computed again. (A ride that broke down before its
  // exit was joined to a path was never repaired afterwards: the mechanics' field stayed empty.)
  function staleAt(x, y) {
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i], pos = f.stale ? null : f.target.pos;
      for (var k = 0; pos && k < pos.length; k++) if (pos[k].x === x && pos[k].y === y) { f.stale = true; break; }
    }
  }
  function build() {
    var W = M.W, H = M.H, n = 0, raw = false;
    M.forEachElement(function (el) { if (el.t === 'path') { n++; if (el.con === undefined) raw = true; } });
    if (raw) G.paths.adoptAll();
    cap = 0; count = 0; live = 0; nEl = []; free = []; nX = null; bans = 0;
    head = new Int32Array(W * H).fill(-1);
    dirtyMark = new Uint8Array(W * H); dirtyList = [];
    for (var i = 0; i < fields.length; i++) { fields[i].dist = null; fields[i].stale = true; }
    alloc(Math.max(256, n * 2));
    M.forEachElement(function (el, x, y) { if (el.t === 'path') addNode(x, y, el); });
    for (n = 0; n < count; n++) relink(n);
    built = true; compDirty = true;
  }
  /** Recompute the neighbour links of node n from its element; true when they changed. */
  function relink(n) {
    var el = nEl[n], x = nX[n], y = nY[n], changed = false;
    nFlag[n] = flagsOf(el);
    var ban = G.paths.banOf ? G.paths.banOf(el) : 0;
    if (ban !== nBan[n]) { bans += (ban ? 1 : 0) - (nBan[n] ? 1 : 0); nBan[n] = ban; changed = true; }
    for (var d = 0; d < 4; d++) {
      var nb = G.paths.neighbour(x, y, el, d), m = nb ? nodeOfEl(x + DX[d], y + DY[d], nb) : -1;
      if (nNb[n * 4 + d] !== m) { nNb[n * 4 + d] = m; changed = true; }
    }
    return changed;
  }
  function flush() {
    var W = M.W, i, k, n, t, list = dirtyList;
    dirtyList = [];
    // 1. nodes whose element is gone leave, new elements get nodes
    for (i = 0; i < list.length; i++) {
      t = list[i];
      var l = M.els[t], prev = -1;
      for (n = head[t]; n >= 0;) {
        var nxt = nNext[n];
        if (!l || l.indexOf(nEl[n]) < 0) {
          staleBy(n);
          for (k = 0; k < 4; k++) if (nNb[n * 4 + k] >= 0) staleBy(nNb[n * 4 + k]);
          if (prev < 0) head[t] = nxt; else nNext[prev] = nxt;
          if (nBan[n]) { bans--; nBan[n] = 0; }
          nEl[n] = null; nNext[n] = -1; free.push(n); live--;
        } else prev = n;
        n = nxt;
      }
      if (l) for (k = 0; k < l.length; k++) if (l[k].t === 'path' && nodeOfEl(t % W, (t / W) | 0, l[k]) < 0) { addNode(t % W, (t / W) | 0, l[k]); staleAt(t % W, (t / W) | 0); }
    }
    // 2. links of every node in a touched tile; a changed node spoils the fields that reach it
    for (i = 0; i < list.length; i++) {
      t = list[i];
      dirtyMark[t] = 0;
      for (n = head[t]; n >= 0; n = nNext[n]) {
        var b = n * 4, o0 = nNb[b], o1 = nNb[b + 1], o2 = nNb[b + 2], o3 = nNb[b + 3];
        if (!relink(n)) continue;
        staleBy(n);
        if (o0 >= 0 && nEl[o0]) staleBy(o0);
        if (o1 >= 0 && nEl[o1]) staleBy(o1);
        if (o2 >= 0 && nEl[o2]) staleBy(o2);
        if (o3 >= 0 && nEl[o3]) staleBy(o3);
        for (k = 0; k < 4; k++) if (nNb[b + k] >= 0) staleBy(nNb[b + k]);
      }
    }
    // Targets given as a function (entrances, map-edge exits) may have moved.
    for (i = 0; i < fields.length; i++) if (fields[i].target.fn) fields[i].stale = true;
    compDirty = true;
  }
  function ready() {
    if (!built) build();
    else if (dirtyList.length) flush();
  }
  function nodeAt(x, y, z) {
    if (x < 0 || y < 0 || x >= M.W || y >= M.H) return -1;
    var n = head[y * M.W + x];
    if (n < 0) return -1;
    if (z === undefined || z === null) {
      var best = n;
      for (n = nNext[n]; n >= 0; n = nNext[n]) if (nZ[n] < nZ[best]) best = n;
      return best;
    }
    for (; n >= 0; n = nNext[n]) {
      var el = nEl[n];
      if (z >= el.z - 0.75 && z <= el.z + (el.slope < 0 ? 0 : 2) + 0.75) return n;
    }
    return -1;
  }

  // -------------------------------------------------------------- flow fields
  function compute(f) {
    if (!f.dist || f.dist.length !== cap) f.dist = new Uint16Array(cap);
    var dist = f.dist, t = f.target, pos = t.fn ? t.fn() : t.pos, qh = 0, qt = 0, i, n;
    dist.fill(INF);
    for (i = 0; pos && i < pos.length; i++) {
      n = nodeAt(pos[i].x, pos[i].y, pos[i].z);
      if (n >= 0 && dist[n] === INF) { dist[n] = 0; queue[qt++] = n; }
    }
    var open = f.free;
    while (qh < qt) {
      n = queue[qh++];
      var d = dist[n] + 1, b = n * 4, ban = open ? 0 : nBan[n];
      for (i = 0; i < 4; i++) {
        var m = nNb[b + i];
        // (the walker comes from m and steps onto n across n's side i)
        if (m >= 0 && dist[m] === INF && !((ban >> i) & 1)) { dist[m] = d; queue[qt++] = m; }
      }
    }
    f.stale = false;
    bfsCount++;
  }
  function field(id, open) {
    var t = targets[id];
    if (!t) return null;
    open = !!open && bans > 0;                      // (with no sign anywhere there is one kind of field)
    var f = open ? t.ffield : t.field;
    if (!f) {
      if (fields.length >= MAX_FIELDS) {            // evict the least recently used field
        var old = 0;
        for (var i = 1; i < fields.length; i++) if (fields[i].used < fields[old].used) old = i;
        if (fields[old].free) fields[old].target.ffield = null; else fields[old].target.field = null;
        fields.splice(old, 1);
      }
      f = { target: t, dist: null, stale: true, used: 0, free: open };
      if (open) t.ffield = f; else t.field = f;
      fields.push(f);
    }
    if (f.stale) compute(f);
    f.used = ++useClock;
    return f;
  }
  function dropField(t) {
    if (!t) return;
    if (t.field) { fields.splice(fields.indexOf(t.field), 1); t.field = null; }
    if (t.ffield) { fields.splice(fields.indexOf(t.ffield), 1); t.ffield = null; }
  }
  /**
   * Nodes that can walk to (forward false) or be walked to from (forward true) the map-edge tiles
   * guests arrive at and leave by, with the bans as they stand plus one more on node xn, side xs
   * (xn -1: none). Counted for N.wouldCut.
   */
  function reach(forward, xn, xs) {
    var pos = G.paths.spawnPoints(), qh = 0, qt = 0, i, n, c = 0;
    if (++stampNo > 0xfffffff0) { stamp.fill(0); stampNo = 1; }
    for (i = 0; pos && i < pos.length; i++) {
      n = nodeAt(pos[i].x, pos[i].y, pos[i].z);
      if (n >= 0 && stamp[n] !== stampNo) { stamp[n] = stampNo; queue[qt++] = n; }
    }
    while (qh < qt) {
      n = queue[qh++]; c++;
      for (i = 0; i < 4; i++) {
        var m = nNb[n * 4 + i];
        if (m < 0 || stamp[m] === stampNo) continue;
        // forward: the walker steps from n onto m across m's side i ^ 2; else from m onto n across n's side i
        var on = forward ? m : n, side = forward ? i ^ 2 : i;
        if (((nBan[on] >> side) & 1) || (on === xn && side === xs)) continue;
        stamp[m] = stampNo; queue[qt++] = m;
      }
    }
    return c;
  }

  function components() {
    var c = 0, n, i;
    for (n = 0; n < count; n++) comp[n] = -1;
    for (n = 0; n < count; n++) {
      if (!nEl[n] || comp[n] >= 0) continue;
      var qh = 0, qt = 0;
      comp[n] = c; queue[qt++] = n;
      while (qh < qt) {
        var b = queue[qh++] * 4;
        for (i = 0; i < 4; i++) { var m = nNb[b + i]; if (m >= 0 && comp[m] < 0) { comp[m] = c; queue[qt++] = m; } }
      }
      c++;
    }
    compCount = c; compDirty = false;
  }

  function nextFrom(n, f, salt) {
    var dist = f.dist, d = dist[n];
    if (d === INF) return -2;
    if (d === 0) return -1;
    var b = n * 4, c = 0, o0 = 0, o1 = 0, o2 = 0, m, shut = f.free || !bans ? 0 : 1;
    d--;
    // (a neighbour one step nearer may still lie behind a sign: it is nearer by another way)
    m = nNb[b]; if (m >= 0 && dist[m] === d && !(shut && (nBan[m] & 4))) { o0 = 0; c = 1; }
    m = nNb[b + 1]; if (m >= 0 && dist[m] === d && !(shut && (nBan[m] & 8))) { if (c === 0) o0 = 1; else o1 = 1; c++; }
    m = nNb[b + 2]; if (m >= 0 && dist[m] === d && !(shut && (nBan[m] & 1))) { if (c === 0) o0 = 2; else if (c === 1) o1 = 2; else o2 = 2; c++; }
    m = nNb[b + 3]; if (m >= 0 && dist[m] === d && !(shut && (nBan[m] & 2))) { if (c === 0) o0 = 3; else if (c === 1) o1 = 3; else o2 = 3; c++; }
    if (c === 0) return -2;
    if (c <= 1) return o0;
    c = ((salt | 0) >>> 0) % c;
    return c === 0 ? o0 : c === 1 ? o1 : o2;
  }
  function exitsOf(n) {
    var c = 0;
    for (var b = n * 4, d = 0; d < 4; d++) { var m = nNb[b + d]; if (m >= 0 && !(nFlag[m] & QUEUE)) c++; }
    return c;
  }
  var stepOut = { dist: -1, exits: 0, dir: -2 };

  var N = G.nav = {
    ARRIVED: -1, NONE: -2,

    /** Called by the path module for every tile whose path elements or links changed. */
    touch: function (x, y) {
      if (!built) return;
      var t = y * M.W + x;
      if (!dirtyMark[t]) { dirtyMark[t] = 1; dirtyList.push(t); }
    },
    /** Forget every computed field (targets stay registered). */
    reset: function () { for (var i = 0; i < fields.length; i++) fields[i].stale = true; },

    /**
     * Register (or move) a target. Positions are path tiles:
     *   setTarget('ride:17', x, y, z)            one tile
     *   setTarget('toilets', [{x, y, z}, ...])   the nearest of several
     *   setTarget('park.exit', function () { return [{x, y, z}, ...]; })   resolved whenever the field is rebuilt
     */
    setTarget: function (id, x, y, z) {
      var t = targets[id];
      if (t) dropField(t);
      t = targets[id] = { id: id, pos: null, fn: null, field: null, ffield: null };
      if (typeof x === 'function') t.fn = x;
      else if (typeof x === 'object' && x) t.pos = x.slice();
      else t.pos = [{ x: x, y: y, z: z }];
    },
    removeTarget: function (id) { dropField(targets[id]); delete targets[id]; },
    hasTarget: function (id) { return !!targets[id]; },

    /**
     * Direction (0..3) of the next step from path tile (x, y, z) toward the
     * target; N.ARRIVED (-1) on a target tile; N.NONE (-2) when there is no
     * path here, no such target or no route. salt (any integer, e.g. the
     * walker id) spreads walkers over equally short routes. free: no-entry signs do not count
     * (staff; for everybody else a step never crosses one).
     */
    next: function (id, x, y, z, salt, free) {
      ready();
      var n = nodeAt(x, y, z);
      if (n < 0) return -2;
      var f = field(id, free);
      return f ? nextFrom(n, f, salt) : -2;
    },
    /**
     * Combined dist + exits + next query for a single (id, x, y, z) lookup.
     * Writes into a reusable scratch object { dist, exits, dir } (dist: -1 when
     * unreachable; exits: non-queue neighbour count, computed only when dist >= minExits;
     * dir: same as N.next). Callers must read fields before the next call.
     */
    stepFor: function (id, x, y, z, salt, free, minExits) {
      ready();
      var n = nodeAt(x, y, z);
      if (n < 0) { stepOut.dist = -1; stepOut.exits = 0; stepOut.dir = -2; return stepOut; }
      var f = field(id, free);
      if (!f) { stepOut.dist = -1; stepOut.exits = 0; stepOut.dir = -2; return stepOut; }
      var d = f.dist[n];
      if (d === INF) { stepOut.dist = -1; stepOut.exits = 0; stepOut.dir = -2; return stepOut; }
      stepOut.dist = d;
      stepOut.exits = minExits === undefined || d >= minExits ? exitsOf(n) : 0;
      stepOut.dir = nextFrom(n, f, salt);
      return stepOut;
    },
    /** Steps from path tile (x, y, z) to the target; -1 when unreachable. */
    dist: function (id, x, y, z, free) {
      ready();
      var n = nodeAt(x, y, z), f = n >= 0 ? field(id, free) : null;
      return f && f.dist[n] !== INF ? f.dist[n] : -1;
    },
    reachable: function (id, x, y, z) { return N.dist(id, x, y, z) >= 0; },
    /** Ways on from path tile (x, y, z): linked neighbours that are not queue lines (3 or 4: the path forks here); 0 off the paths. */
    exits: function (x, y, z) {
      ready();
      var n = nodeAt(x, y, z);
      return n < 0 ? 0 : exitsOf(n);
    },

    /**
     * A random step for an idle stroll: a linked direction that does not turn
     * straight back (unless it is a dead end), does not enter a queue line,
     * and does not leave the park through the gate. heading: the direction
     * walked so far (-1: none); r: a random integer from the caller's RNG.
     * opts.all: no restrictions but the no-entry signs; opts.free: those do not count either (staff).
     * Returns a direction or -1 (nowhere to go).
     */
    wander: function (x, y, z, heading, r, opts) {
      ready();
      var n = nodeAt(x, y, z);
      if (n < 0) return -1;
      var b = n * 4, back = heading >= 0 ? heading ^ 2 : -1, c = 0, o0 = -1, o1 = -1, o2 = -1, canBack = false;
      var strict = !(opts && opts.all) && !(nFlag[n] & QUEUE), W = M.W;
      var inside = M.inParkI(nY[n] * W + nX[n]), shut = bans > 0 && !(opts && opts.free);
      for (var d = 0; d < 4; d++) {
        var m = nNb[b + d];
        if (m < 0 || (shut && ((nBan[m] >> (d ^ 2)) & 1))) continue;
        if (strict && ((nFlag[m] & QUEUE) || (inside && ((nFlag[m] & GATE) || !M.inParkI(nY[m] * W + nX[m]))))) continue;
        if (d === back) { canBack = true; continue; }
        if (c === 0) o0 = d; else if (c === 1) o1 = d; else o2 = d;
        c++;
      }
      if (c === 0) return canBack ? back : -1;
      if (c === 1) return o0;
      c = ((r | 0) >>> 0) % c;
      return c === 0 ? o0 : c === 1 ? o1 : o2;
    },

    /**
     * Breadth-first search along the paths from (x, y, z) for the nearest
     * tile whose element satisfies pred(el, x, y); at most maxSteps (40) away.
     * free: no-entry signs do not count (staff).
     * @returns {{x, y, z, el, dist, dir}} | null   dir: first step (-1: here)
     */
    nearest: function (x, y, z, pred, maxSteps, free) {
      ready();
      var n = nodeAt(x, y, z);
      if (n < 0) return null;
      if (++stampNo > 0xfffffff0) { stamp.fill(0); stampNo = 1; }
      var qh = 0, qt = 0, lim = maxSteps === undefined ? 40 : maxSteps, steps = 0, levelEnd = 1;
      var shut = bans > 0 && !free;
      stamp[n] = stampNo; from[n] = -1; queue[qt++] = n;
      while (qh < qt) {
        if (qh === levelEnd) { steps++; levelEnd = qt; if (steps > lim) return null; }
        n = queue[qh++];
        if (pred(nEl[n], nX[n], nY[n])) return { x: nX[n], y: nY[n], z: nZ[n], el: nEl[n], dist: steps, dir: from[n] };
        for (var d = 0; d < 4; d++) {
          var m = nNb[n * 4 + d];
          if (m >= 0 && stamp[m] !== stampNo && !(shut && ((nBan[m] >> (d ^ 2)) & 1))) { stamp[m] = stampNo; from[m] = from[n] < 0 ? d : from[n]; queue[qt++] = m; }
        }
      }
      return null;
    },

    /** Id of the connected component of the path at (x, y, z); -1: no path. */
    component: function (x, y, z) {
      ready();
      var n = nodeAt(x, y, z);
      if (n < 0) return -1;
      if (compDirty) components();
      return comp[n];
    },
    connected: function (x1, y1, z1, x2, y2, z2) {
      var a = N.component(x1, y1, z1);
      return a >= 0 && a === N.component(x2, y2, z2);
    },
    components: function () { ready(); if (compDirty) components(); return compCount; },
    /**
     * What a no-entry sign on side `side` of path tile (x, y, z) would cut off: 0 nothing, 1 some
     * path tile from which guests can walk out of the park today could no longer (they would be shut
     * in), 2 some tile guests can reach today could no longer be reached. (Counted from the map-edge
     * tiles guests arrive at and leave by, with the signs that stand.)
     */
    wouldCut: function (x, y, z, side) {
      ready();
      var n = nodeAt(x, y, z);
      if (n < 0) return 0;
      if (reach(false, n, side) < reach(false, -1, 0)) return 1;
      if (reach(true, n, side) < reach(true, -1, 0)) return 2;
      return 0;
    },
    /** Sides (bit mask) of path tile (x, y, z) that guests may not step across onto it. */
    banAt: function (x, y, z) { ready(); var n = nodeAt(x, y, z); return n < 0 ? 0 : nBan[n]; },
    /** Is there a path node at (x, y, z)? */
    has: function (x, y, z) { ready(); return nodeAt(x, y, z) >= 0; },
    stats: function () {
      ready();
      return { nodes: live, capacity: cap, targets: Object.keys(targets).length, fields: fields.length, computed: bfsCount };
    },
  };

  G.registerModule({
    name: 'nav',
    load: function () {
      built = false; targets = {}; fields = []; dirtyList = []; bfsCount = 0; bans = 0;
      // Built-in targets: the park gates and the map-edge tiles guests arrive at and leave by.
      N.setTarget('park.entrance', function () { return G.paths.entrances(); });
      N.setTarget('park.exit', function () { return G.paths.spawnPoints(); });
    },
  });
})();
