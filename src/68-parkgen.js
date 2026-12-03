// 68-parkgen.js -- park generator (G.parkgen): builds a complete working park
// from a declarative spec and a seed. Streets that branch from the gate,
// every ride with huts, a queue line and an exit path, stalls, furniture,
// scenery, a crew with patrol zones; the rides tested, priced and aged; then
// a warm-up of sixty days so that the player takes over a park that was open
// yesterday. Same spec and seed, same park. docs/api-scenarios.md, section 6.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, C = G.C;
  var DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];      // 0 north, 1 east, 2 south, 3 west
  var FREE = { free: true, unlocked: true };
  var CATS = ['coaster', 'thrill', 'gentle', 'water', 'transport'];
  // the park's own word for a spec field -> ride category
  var CAT_KEY = { coasters: 'coaster', thrill: 'thrill', gentle: 'gentle', water: 'water', transport: 'transport' };
  var STALLS = {
    food: ['burgerBar', 'fryShack', 'iceCreamStall', 'popcornCart', 'noodleBar', 'candyFlossStall'],
    drink: ['sodaStand', 'lemonadeStand', 'coffeeStall', 'bubbleTeaStall'],
    souvenir: ['infoKiosk', 'balloonStall', 'souvenirShop'],
    facilities: ['restroom', 'firstAid', 'restroom', 'cashMachine'],
  };
  var STALL_CLASSES = ['food', 'drink', 'souvenir', 'facilities'];
  var STAFF = ['handyman', 'mechanic', 'security', 'entertainer'];
  var STAFF_KEY = { handyman: 'handyman', mechanic: 'mechanic', guard: 'security', security: 'security', entertainer: 'entertainer' };
  var LAYOUTS = ['cross', 'loop', 'spine', 'promenade'];
  var PRICE = { giveaway: 0.3, cheap: 0.55, fair: 0.8, dear: 1.3 };       // times the fair price of a ride, the worth of a visit
  var WARMUP_DAYS = 60;                            // January 1 to March 1 of year 1
  var TEST_TICKS = 9000;                           // at most, for the test laps before it
  // occupancy codes of the planning grid
  var STREET = 1, PLOT = 2, STALL = 3, YARD = 4;
  // What can be wrong with a park (spec.flaws), ported from Lift Hill Tycoon's park generator
  // (A src/24_parkgen.js:31-70, docs/api/parkgen.md section 2). Dirty, unreliable and
  // understaffed parks are spec.condition, spec.staff and spec.stalls here already.
  var FLAWS = ['long_queues', 'maze', 'overstaffed', 'crowded', 'no_bins', 'no_benches', 'few_toilets', 'few_food'];
  // share of the street segments on a loop a maze leaves out (the streets are nearly always a tree,
  // so in practice a maze is its dead-end spurs and the missing signposts; docs/fusion-ports.md pg-flaws)
  var MAZE_DROP = 0.45;
  var CROWD = 1.5;                                 // a crowded park: guests per path tile, times the usual
  var POPULAR = 4.5;                               // excitement from which a flat ride has a long queue in a long_queues park
  // ornaments that stand at a street corner (spec.gardens.statues), and the fences round flat rides
  var STATUES = ['statue.bronze', 'statue.modern', 'fountain.jet', 'sundial', 'obelisk', 'clock.post'];
  var FENCES = ['fence.picket', 'hedge.low', 'fence.timber', 'railing.iron'];

  // -------------------------------------------------------------------- spec
  function isInt(v) { return typeof v === 'number' && v >= 0 && Math.floor(v) === v; }
  /** A count of a spec: n | [min, max] | {count: n | [min, max], types: [...]} -> {min, max, types, open}. */
  function rangeOf(v) {
    var types = null, c = v;
    if (v && typeof v === 'object' && !Array.isArray(v)) { types = v.types || null; c = v.count; }
    if (c === undefined || c === null) return { min: 0, max: 999, types: types, open: true };
    if (Array.isArray(c)) return { min: c[0], max: c[1], types: types, open: false };
    return { min: c, max: c, types: types, open: false };
  }
  /** Ride types of a category that the generator can build: flat rides, and tracked types with a built-in design. */
  // The ride types of a class the generator can build; without `all`, only those it draws when a spec names
  // no types (a type with `parkgen: false` is built only where a spec lists it).
  function typesOf(cat, all) {
    var out = [], l = G.rides.types();
    for (var i = 0; i < l.length; i++) {
      var t = l[i];
      if (t.category !== cat || (t.kind !== 'flat' && t.kind !== 'tracked')) continue;
      if (!all && t.parkgen === false) continue;
      if (t.kind === 'tracked' && !designsOf(t.id).length) continue;
      out.push(t.id);
    }
    return out;
  }
  // The built-in layouts the generator builds: those with a fixed draw (DRAW in src/48-tracktypes.js), so
  // that neither a re-measured design table nor a layout added later re-draws a generated park.
  function designsOf(type) {
    return G.track ? G.track.designs(type).filter(function (d) { return d.builtin && d.draw !== undefined; }) : [];
  }
  function staffOf(spec) {
    var s = spec.staff, n = spec.rides, out = { handyman: 0, mechanic: 0, security: 0, entertainer: 0 };
    if (s && typeof s === 'object') {
      for (var k in s) if (STAFF_KEY[k]) out[STAFF_KEY[k]] = s[k] | 0;
    } else if (s === 'thin') {
      out.handyman = Math.max(1, Math.round(n / 12)); out.mechanic = 1;
    } else if (s === 'none') {
      /* nobody */
    } else {                                       // 'fair'
      out.handyman = Math.max(1, Math.round(n / 3.5)); out.mechanic = Math.max(1, Math.round(n / 7));
      out.security = n >= 12 ? 1 : 0; out.entertainer = n >= 15 ? 1 : 0;
    }
    return out;
  }
  /**
   * A spec with every field filled in, and what is wrong with it.
   * @returns {{spec, errors: [string]}} errors empty: a park can be generated from it
   */
  function normalise(raw) {
    var errors = [], s = {}, k, i;
    raw = raw || {};
    s.rides = raw.rides;
    if (!isInt(s.rides) || s.rides < 1 || s.rides > 60) errors.push('rides: a count from 1 to 60');
    s.cats = {};
    var flat = raw.flat || {};
    for (k in CAT_KEY) {
      var v = raw[k] !== undefined ? raw[k] : flat[k], r = rangeOf(v), cat = CAT_KEY[k];
      // what a park has when the spec does not say: one coaster in eight, perhaps a water ride and a line
      if (r.open && cat === 'coaster') { r.min = Math.round(s.rides / 10); r.max = Math.round(s.rides / 6); r.open = false; }
      if (r.open && cat === 'water') { r.min = 0; r.max = s.rides >= 10 ? 1 : 0; r.open = false; }
      if (r.open && cat === 'transport') { r.min = 0; r.max = s.rides >= 14 ? 1 : 0; r.open = false; }
      if (!isInt(r.min) || !isInt(r.max) || r.max < r.min) errors.push(k + ': a count or [min, max]');
      var pool = typesOf(cat, !!r.types);
      if (r.types) {
        for (i = 0; i < r.types.length; i++) if (pool.indexOf(r.types[i]) < 0) errors.push(k + ': ' + r.types[i] + ' is no ' + cat + ' ride the generator can build');
        if (!r.types.length) errors.push(k + ': no types');
      } else r.types = pool;
      if (r.max > 0 && !r.types.length) errors.push(k + ': no ride types');
      s.cats[cat] = r;
    }
    var lo = 0, hi = 0;
    for (i = 0; i < CATS.length; i++) { lo += s.cats[CATS[i]].min; hi += s.cats[CATS[i]].max; }
    if (isInt(s.rides) && (lo > s.rides || hi < s.rides)) errors.push('the classes ask for ' + lo + ' to ' + hi + ' rides, the park for ' + s.rides);
    s.stalls = {};
    var st = raw.stalls;
    for (i = 0; i < STALL_CLASSES.length; i++) {
      k = STALL_CLASSES[i];
      var dflt = Math.max(1, Math.round((s.rides || 1) * (k === 'souvenir' ? 0.08 : 0.17)));
      s.stalls[k] = st && st[k] !== undefined ? st[k] : dflt;
      if (!isInt(s.stalls[k]) || s.stalls[k] > 20) errors.push('stalls.' + k + ': a count');
    }
    s.staffSpec = raw.staff === undefined ? 'fair' : raw.staff;
    if (typeof s.staffSpec === 'string' && ['thin', 'fair', 'none'].indexOf(s.staffSpec) < 0) errors.push('staff: thin, fair, none or counts');
    s.staff = staffOf({ staff: s.staffSpec, rides: s.rides || 1 });
    s.paths = raw.paths || 'any';
    if (s.paths !== 'any' && LAYOUTS.indexOf(s.paths) < 0) errors.push('paths: any, ' + LAYOUTS.join(', '));
    s.surface = raw.surface || 'tarmac';
    s.scenery = raw.scenery || 'planted';
    if (['bare', 'planted', 'lush'].indexOf(s.scenery) < 0) errors.push('scenery: bare, planted or lush');
    s.age = raw.age === undefined ? [1, 3] : (Array.isArray(raw.age) ? raw.age : [raw.age, raw.age]);
    if (!(s.age[0] >= 0 && s.age[1] >= s.age[0] && s.age[1] <= 40)) errors.push('age: [years, years]');
    var c = raw.condition || {};
    s.condition = {
      litter: c.litter === undefined ? 0 : +c.litter, vandalism: c.vandalism === undefined ? 0 : +c.vandalism,
      brokenRides: c.brokenRides | 0, reliability: c.reliability || 'worn',
    };
    if (!(s.condition.litter >= 0 && s.condition.litter <= 1)) errors.push('condition.litter: 0 to 1');
    if (!(s.condition.vandalism >= 0 && s.condition.vandalism <= 1)) errors.push('condition.vandalism: 0 to 1');
    if (['sound', 'worn', 'poor'].indexOf(s.condition.reliability) < 0) errors.push('condition.reliability: sound, worn or poor');
    if (isInt(s.rides) && s.condition.brokenRides > s.rides) errors.push('condition.brokenRides: more than there are rides');
    s.prices = raw.prices || 'fair';
    if (!PRICE[s.prices]) errors.push('prices: giveaway, cheap, fair or dear');
    s.guests = raw.guests === undefined ? null : raw.guests | 0;
    // ---- flaws (each folded into the numbers here or applied by the builder)
    s.flaws = {};
    var fl = raw.flaws === undefined ? [] : raw.flaws;
    if (!Array.isArray(fl)) errors.push('flaws: a list of ' + FLAWS.join(', '));
    else for (i = 0; i < fl.length; i++) {
      if (FLAWS.indexOf(fl[i]) < 0) errors.push('flaws: ' + fl[i] + ' is none of ' + FLAWS.join(', '));
      else s.flaws[fl[i]] = true;
    }
    if (s.flaws.few_food) {
      // one food and one drink stall; a third of the cut becomes souvenir stalls
      var cut = Math.max(0, s.stalls.food - 1) + Math.max(0, s.stalls.drink - 1);
      s.stalls.food = Math.min(s.stalls.food, 1); s.stalls.drink = Math.min(s.stalls.drink, 1);
      s.stalls.souvenir = Math.min(20, s.stalls.souvenir + Math.round(cut / 3));
    }
    if (s.flaws.few_toilets) s.stalls.facilities = Math.min(s.stalls.facilities, 3);       // one toilet among them
    if (s.flaws.overstaffed) {
      // the crew the park needs, and a surplus on top that nobody gave a patrol zone
      s.needStaff = G.util.assign({}, s.staff);
      for (k in s.staff) s.staff[k] = s.staff[k] * 3 + 2;
    }
    // ---- gardens: how much of the land beside the streets is planted, statues at street corners,
    // fences round flat rides (absent: spec.scenery alone decides, as before)
    var gd = raw.gardens || {};
    s.gardens = {
      fill: gd.fill === undefined ? null : +gd.fill,
      statues: gd.statues === undefined ? 0 : gd.statues,
      fences: gd.fences === undefined ? 0 : +gd.fences,
    };
    if (s.gardens.fill !== null && !(s.gardens.fill >= 0 && s.gardens.fill <= 1)) errors.push('gardens.fill: 0 to 1');
    if (!isInt(s.gardens.statues) || s.gardens.statues > 12) errors.push('gardens.statues: a count up to 12');
    if (!(s.gardens.fences >= 0 && s.gardens.fences <= 1)) errors.push('gardens.fences: 0 to 1');
    return { spec: s, errors: errors };
  }

  /**
   * The rides of one park: counts per class within the spec's ranges that add up to `rides`, then
   * a type for each (different ones before a second of a kind) and, for tracked types, a built-in
   * design (different ones before a repeat). -> [{cat, type, design: id | null}]
   */
  function roster(spec, rng) {
    var n = {}, left = spec.rides, i, k, cat;
    for (i = 0; i < CATS.length; i++) { n[CATS[i]] = spec.cats[CATS[i]].min; left -= n[CATS[i]]; }
    // the classes with a range take a random part of it; thrill and gentle rides share what is left
    for (i = 0; i < CATS.length && left > 0; i++) {
      var r = spec.cats[CATS[i]];
      if (r.open || r.max <= r.min) continue;
      var add = rng.range(0, Math.min(r.max - r.min, left));
      n[CATS[i]] += add; left -= add;
    }
    var open = CATS.filter(function (c2) { return spec.cats[c2].open; });
    if (open.length === 2 && left > 0) {
      var share = Math.round(left * (0.35 + 0.2 * rng.float()));
      n[open[0]] += share; n[open[1]] += left - share; left = 0;
    } else if (open.length && left > 0) { n[open[0]] += left; left = 0; }
    for (i = 0; i < CATS.length && left > 0; i++) {       // (no open class: fill the ranges up)
      var room = spec.cats[CATS[i]].max - n[CATS[i]], take = Math.min(room, left);
      n[CATS[i]] += take; left -= take;
    }
    var out = [], dq = {};
    for (i = 0; i < CATS.length; i++) {
      cat = CATS[i];
      var pool = rng.shuffle(spec.cats[cat].types.slice());
      for (k = 0; k < n[cat]; k++) {
        var type = pool[k % pool.length], t = G.rides.type(type), design = null;
        if (t.kind === 'tracked') {
          if (!dq[type] || !dq[type].length) dq[type] = rng.shuffle(designsOf(type).map(function (d) { return d.id; }));
          design = dq[type].pop();
        }
        out.push({ cat: cat, type: type, design: design });
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ layout
  /**
   * Build the park of `spec` on the running game's land (inside scenario.setup: the gate stands,
   * nothing else). o: {seed, gate: {x, y}, owned: {x0, y0, x1, y1}, style (of the land)}.
   * @returns {{ok, err, log: [string], rides, streets, bbox}}
   */
  function build(spec, o) {
    var M = G.map, P = G.paths, R = G.rides, T = G.terrain, TK = G.track, SC = G.scenery;
    var W = M.W, H = M.H, rng = G.makeRng(o.seed), gate = o.gate, log = [];
    var en = P.entrances()[0], z = en ? en.z : M.minZ(gate.x, gate.y - 1);
    var occ = new Uint8Array(W * H), near = new Uint8Array(W * H), sax = new Uint8Array(W * H), used = new Uint8Array(W * H);
    var hard = new Uint8Array(W * H);                 // tiles that hold a ride, a hut, a queue or an exit path
    var streets = [], plots = [], stalls = [];
    var B = { x0: o.owned.x0 + 2, y0: o.owned.y0 + 2, x1: o.owned.x1 - 2, y1: gate.y - 1 };
    function idx(x, y) { return y * W + x; }
    function inB(x, y) { return x >= B.x0 && x <= B.x1 && y >= B.y0 && y <= B.y1; }
    function isSt(x, y) { return x >= 0 && y >= 0 && x < W && y < H && occ[idx(x, y)] === STREET; }
    function stNbrs(x, y) { var n = 0; for (var d = 0; d < 4; d++) if (isSt(x + DX[d], y + DY[d])) n++; return n; }
    function free(x, y) { return inB(x, y) && occ[idx(x, y)] === 0 && near[idx(x, y)] === 0; }
    /** Grade a tile to the park's height and drain it. */
    function flatten(x, y) {
      var els = M.els[idx(x, y)];
      if (els && els.length) return false;
      if (!M.isFlat(x, y) || M.minZ(x, y) !== z) T.level({ x: x, y: y, size: 1, z: z, mode: 'hill' }, FREE);
      if (M.waterZ(x, y)) T.setWater({ x: x, y: y, size: 1, level: 0 }, FREE);
      return M.isFlat(x, y) && M.minZ(x, y) === z && !M.waterZ(x, y);
    }
    function mark(x, y, code) {
      var i = idx(x, y);
      if (occ[i] === code) return;
      occ[i] = code;
      if (code === STREET) return;
      for (var d = 0; d < 4; d++) {
        var nx = x + DX[d], ny = y + DY[d];
        if (nx >= 0 && ny >= 0 && nx < W && ny < H) near[idx(nx, ny)]++;
      }
    }

    // ---- streets
    function addStreet(x, y, axis, cut) {
      var i = idx(x, y);
      if (occ[i] === STREET) { sax[i] |= axis; return true; }
      if (cut ? !open(x, y) : !free(x, y)) return false;
      // (the gate comes with a few tiles of path inside the park: they are the start of the main street)
      if (!P.at(x, y) && (!flatten(x, y) || !P.place({ x: x, y: y, style: spec.surface }, FREE).ok)) return false;
      occ[i] = STREET; sax[i] = axis;
      streets.push({ x: x, y: y });
      return true;
    }
    function unlay(tiles) {
      for (var k = 0; k < tiles.length; k++) {
        var t = tiles[k], i = idx(t.x, t.y);
        P.remove({ x: t.x, y: t.y }, FREE);
        occ[i] = 0; sax[i] = 0;
        for (var j = streets.length - 1; j >= 0; j--) if (streets[j].x === t.x && streets[j].y === t.y) { streets.splice(j, 1); break; }
      }
    }
    /**
     * A straight street from the street tile (x, y) in direction d, up to len tiles. It stops at
     * anything in its way, never runs beside another street (`clear` tiles free on both sides,
     * 3 unless given) and, with `join`, ends on a street it meets head on (a loop). With `dry`
     * nothing is laid: the tiles it would take. -> {tiles, joined}
     */
    function run(x, y, d, len, join, clear, dry, plain) {
      var laid = [], axis = (d & 1) ? 2 : 1, joined = false;
      clear = clear || 3;
      for (var k = 1; k <= len + 3; k++) {
        var nx = x + DX[d] * k, ny = y + DY[d] * k;
        if (isSt(nx, ny)) { if (!laid.length) continue; joined = true; break; }
        if (laid.length >= len || !free(nx, ny)) break;
        var beside = false;
        for (var s = 1; s <= clear && !beside; s++) {
          for (var side = 1; side <= 3; side += 2) {
            var sd = (d + side) & 3;
            if (isSt(nx + DX[sd] * s, ny + DY[sd] * s)) beside = true;
          }
        }
        if (beside) break;
        var ahead = isSt(nx + DX[d], ny + DY[d]);
        if (ahead && !join) break;
        if (!dry && !addStreet(nx, ny, axis)) break;
        laid.push({ x: nx, y: ny });
        if (ahead) { joined = true; break; }
      }
      // Short side streets left and right in turn. (Rides fill the whole front of a street, and a
      // big layout would lie across the line of any street begun later: without these a street
      // could only ever be made longer, and the park became a ribbon.) Longer than the deepest
      // queue line, so that nothing is built across their ends; one that nothing came of is taken
      // up again at the end.
      if (!dry && !plain && laid.length >= 9) {
        var sideNow = rng.chance(0.5) ? 1 : 3;
        for (var at = rng.range(4, 8); at < laid.length - 1; at += rng.range(12, 16)) {
          run(laid[at].x, laid[at].y, (d + sideNow) & 3, rng.range(7, 10), false, 3, false, true);
          sideNow = 4 - sideNow;
        }
      }
      return { tiles: laid, joined: joined };
    }
    function plaza(cx, cy) {
      for (var y = cy - 1; y <= cy + 1; y++) for (var x = cx - 1; x <= cx + 1; x++) addStreet(x, y, 3);
    }
    function endOf(r, x, y) { return r.tiles.length ? r.tiles[r.tiles.length - 1] : { x: x, y: y }; }
    function skeleton(kind) {
      var gx = gate.x, y0 = gate.y - 1, r, e, e2, side = rng.chance(0.5) ? 1 : 3, other = (side + 2) & 3;
      if (!addStreet(gx, y0, 1)) return false;
      r = run(gx, y0, 0, rng.range(4, 8));
      var hub = endOf(r, gx, y0);
      hubAt = hub;
      if (rng.chance(0.6) && !spec.flaws.maze) plaza(hub.x, hub.y);
      if (kind === 'cross') {
        e = endOf(run(hub.x, hub.y, side, rng.range(9, 15)), hub.x, hub.y);
        e2 = endOf(run(hub.x, hub.y, other, rng.range(9, 15)), hub.x, hub.y);
        run(hub.x, hub.y, 0, rng.range(8, 14));
        if (rng.chance(0.6)) run(e.x, e.y, 0, rng.range(6, 10));
        if (rng.chance(0.6)) run(e2.x, e2.y, 0, rng.range(6, 10));
      } else if (kind === 'loop') {
        // a ring road north of the hub: out to one side, north, across, south, and back
        var a = rng.range(8, 13), a2 = rng.range(8, 13), b = rng.range(15, 21);
        e = endOf(run(hub.x, hub.y, side, a), hub.x, hub.y);
        e = endOf(run(e.x, e.y, 0, b), e.x, e.y);
        e = endOf(run(e.x, e.y, other, a + a2, true), e.x, e.y);
        e = endOf(run(e.x, e.y, 2, b, true), e.x, e.y);
        run(e.x, e.y, side, a2 + 2, true);
        if (rng.chance(0.5)) run(hub.x, hub.y, 0, b, true);
      } else if (kind === 'spine') {
        // one long avenue with side streets left and right, staggered
        r = run(hub.x, hub.y, 0, rng.range(22, 30));
        var at = rng.range(2, 5), sd = side;
        while (at < r.tiles.length) {
          run(r.tiles[at].x, r.tiles[at].y, sd, rng.range(8, 14));
          sd = (sd + 2) & 3;
          at += rng.range(8, 12);
        }
      } else {
        // a promenade along the front of the park with streets running back from it
        e = run(hub.x, hub.y, side, rng.range(14, 22));
        e2 = run(hub.x, hub.y, other, rng.range(14, 22));
        run(hub.x, hub.y, 0, rng.range(8, 12));
        [e, e2].forEach(function (arm) {
          for (var k = rng.range(6, 9); k < arm.tiles.length; k += rng.range(12, 18)) run(arm.tiles[k].x, arm.tiles[k].y, 0, rng.range(7, 12));
        });
      }
      return streets.length >= 6;
    }
    /**
     * One more street where there is room for rides on both sides of it: a dead end carried on,
     * or a branch off a street with nothing built beside its line. The longest of a few tries.
     */
    var blind = false, hubAt = { x: gate.x, y: gate.y - 8 };
    function grow(e) {
      var best = null, i, k, d, tight = 0;
      function offer(s, d2, len, join, clear) {
        if (d2 === 2 && s.y > gate.y - 8) return;        // (not back towards the fence at the front)
        var r = run(s.x, s.y, d2, len, join, clear, true), n = r.tiles.length, room = 0, j;
        if (n < 6 - 2 * tight && !(r.joined && n >= 4)) return;
        // would the ride that is waiting find a plot on it? (the street is pencilled in for the question)
        var fits = 0;
        if (e) {
          for (j = 0; j < n; j++) { occ[idx(r.tiles[j].x, r.tiles[j].y)] = STREET; sax[idx(r.tiles[j].x, r.tiles[j].y)] = (d2 & 1) ? 2 : 1; }
          fits = (e.design ? designSpots(e, null, r.tiles) : flatSpots(e, null, r.tiles)).length ? 1 : 0;
          for (j = 0; j < n; j++) { occ[idx(r.tiles[j].x, r.tiles[j].y)] = 0; sax[idx(r.tiles[j].x, r.tiles[j].y)] = 0; }
        }
        // room: free tiles beside the new street, where plots can go
        for (var j = 0; j < n; j++) for (var side = 1; side <= 3; side += 2) {
          var sd = (d2 + side) & 3;
          for (var w = 1; w <= 8; w++) { if (!free(r.tiles[j].x + DX[sd] * w, r.tiles[j].y + DY[sd] * w)) break; room++; }
        }
        // (near the middle of the park before far out: a park is no ribbon)
        var mid = r.tiles[n >> 1], out2 = Math.abs(mid.x - gate.x) + Math.abs(mid.y - gate.y);
        var score = fits * 1000 + room * 0.1 - out2 * 2 + rng.float() * 16;
        if (!best || score > best.score) best = { s: s, d: d2, len: len, join: join, clear: clear, score: score };
      }
      // (a second and a third look with less room asked for, when the park is nearly full)
      for (tight = 0; tight < 3 && !(best && (!e || best.score >= 1000)); tight++) {
        for (i = 0; i < streets.length; i++) {
          var s = streets[i], ax = sax[idx(s.x, s.y)];
          if (s.y > gate.y - 4) continue;                // (the first tiles inside the gate stay a plain street)
          if (stNbrs(s.x, s.y) === 1) {
            for (k = 0; k < 4; k++) if (isSt(s.x + DX[k], s.y + DY[k])) offer(s, (k + 2) & 3, rng.range(8, 12) + 5 * tight, false, 6 - 2 * tight);
          }
          // a branch: off every street tile when a ride is waiting, else off a few taken at random
          if (!e && !rng.chance(0.15 + 0.2 * tight)) continue;
          var dirs = ax === 1 ? [1, 3] : ax === 2 ? [0, 2] : [0, 1, 3];
          for (k = 0; k < dirs.length; k++) offer(s, dirs[k], rng.range(9, 14), rng.chance(0.3), 9 - 3 * tight);
        }
      }
      // (a street the waiting ride cannot use yet may lead to land where the next one helps: the
      // caller allows a few of those)
      blind = !!(e && best && best.score < 1000);
      if (!best) return false;
      return run(best.s.x, best.s.y, best.d, best.len, best.join, best.clear).tiles.length > 0;
    }
    /** Steps along the streets from the gate to every street tile. */
    function distances() {
      var dist = new Int16Array(W * H).fill(-1), q = [idx(gate.x, gate.y - 1)], h = 0;
      dist[q[0]] = 0;
      while (h < q.length) {
        var i = q[h++], x = i % W, y = (i - x) / W;
        for (var d = 0; d < 4; d++) {
          var nx = x + DX[d], ny = y + DY[d];
          if (isSt(nx, ny) && dist[idx(nx, ny)] < 0) { dist[idx(nx, ny)] = dist[i] + 1; q.push(idx(nx, ny)); }
        }
      }
      return dist;
    }

    // ---- plots
    function cell(t, n, a, s, d) { return { x: t.x + DX[a] * s + DX[n] * d, y: t.y + DY[a] * s + DY[n] * d }; }
    /** May a plot tile lie here? d: its depth from the street (1: beside it). */
    function plotTile(c, d, lone) {
      if (!free(c.x, c.y)) return false;
      var n = stNbrs(c.x, c.y);
      return d <= 1 ? n <= 1 && (!lone || n === 1) : n === 0;
    }
    function gapFor(e) {
      var ex = drawOf(e);
      if (spec.flaws.long_queues && popular(e)) return 1;
      return ex >= 5.5 ? 6 : ex >= 4 ? 5 : ex >= 2.5 ? 4 : 3;
    }
    function strip(t, n, from, to, style, queue) {
      var done = [];
      for (var d = from; d <= to; d++) {
        var c = { x: t.x + DX[n] * d, y: t.y + DY[n] * d };
        flatten(c.x, c.y);
        var a = { x: c.x, y: c.y, style: style };
        if (queue) a.from = (n + 2) & 3;
        if (!P.place(a, FREE).ok) return null;
        done.push(c);
      }
      return done;
    }
    function undo(ride, paths) {
      if (ride) R.demolish({ id: ride.id }, FREE);
      for (var k = 0; k < paths.length; k++) P.remove({ x: paths[k].x, y: paths[k].y }, FREE);
    }
    function claim(tiles, hards, attach, ride) {
      var k;
      for (k = 0; k < tiles.length; k++) mark(tiles[k].x, tiles[k].y, YARD);
      for (k = 0; k < hards.length; k++) { occ[idx(hards[k].x, hards[k].y)] = PLOT; hard[idx(hards[k].x, hards[k].y)] = 1; }
      for (k = 0; k < attach.length; k++) used[idx(attach[k].x, attach[k].y)] = 1;
      plots.push({ ride: ride, attach: attach, tiles: tiles });
    }
    var QUEUES = ['queueBlue', 'queueRed', 'queueGreen', 'queueGold'];

    /** Candidates for a flat ride: [{t, n, a, dir, len, depth, score}] */
    function flatSpots(e, dist, from) {
      var type = R.type(e.type), gap = gapFor(e), out = [], shapes = [], f0 = R.footprint(type, 0, 0, 0), f1 = R.footprint(type, 0, 0, 1);
      shapes.push({ dir: 0, w: f0.w, h: f0.h });
      if (f1.w !== f0.w) shapes.push({ dir: 1, w: f1.w, h: f1.h });
      from = from || streets;
      for (var i = 0; i < from.length; i++) {
        var t = from[i], ax = sax[idx(t.x, t.y)];
        for (var n = 0; n < 4; n++) {
          if (!(ax & ((n & 1) ? 1 : 2)) || isSt(t.x + DX[n], t.y + DY[n])) continue;      // out of a north-south street: east or west
          for (var side = 1; side <= 3; side += 2) {
            var a = (n + side) & 3;
            for (var k = 0; k < shapes.length; k++) {
              var sh = shapes[k], len = (a & 1) ? sh.w : sh.h, depth = (a & 1) ? sh.h : sh.w, ok = true;
              if (!isSt(t.x + DX[a] * (len - 1), t.y + DY[a] * (len - 1))) continue;
              for (var s = 0; s < len && ok; s++) {
                for (var d = 1; d <= gap + 1 + depth && ok; d++) ok = plotTile(cell(t, n, a, s, d), d, s === 0 || s === len - 1);
              }
              if (ok) out.push({ t: t, n: n, a: a, dir: sh.dir, len: len, depth: depth, gap: gap, score: dist ? dist[idx(t.x, t.y)] + rng.float() * 6 : 0 });
            }
          }
        }
      }
      out.sort(function (p, q) { return p.score - q.score; });
      return out;
    }
    function buildFlat(e, c) {
      var t = c.t, n = c.n, a = c.a, tiles = [], hards = [], s, d, back = (n + 2) & 3;
      for (s = 0; s < c.len; s++) for (d = 1; d <= c.gap + 1 + c.depth; d++) { var cc = cell(t, n, a, s, d); tiles.push(cc); if (!flatten(cc.x, cc.y)) return null; }
      var p0 = cell(t, n, a, 0, c.gap + 2), p1 = cell(t, n, a, c.len - 1, c.gap + 1 + c.depth);
      var r = R.build({ type: e.type, x: Math.min(p0.x, p1.x), y: Math.min(p0.y, p1.y), dir: c.dir }, FREE);
      if (!r.ok) { log.push(e.type + ': ' + r.err); return null; }
      var ride = R.get(r.id), he = cell(t, n, a, 0, c.gap + 1), hx = cell(t, n, a, c.len - 1, c.gap + 1), t2 = cell(t, n, a, c.len - 1, 0);
      var q = null, x = null;
      if (R.placeHut({ id: ride.id, role: 'entrance', x: he.x, y: he.y, dir: back }, FREE).ok &&
          R.placeHut({ id: ride.id, role: 'exit', x: hx.x, y: hx.y, dir: back }, FREE).ok) {
        // the whole queue line first: a queue tile has two links, and the exit path beside it would take one
        q = strip(t, n, 1, c.gap, QUEUES[rng.int(2)], true);
        x = q ? strip(t2, n, 1, c.gap, spec.surface, false) : null;
      }
      var xp = R.exitPoint(ride);
      if (!q || !x || !R.entryPoint(ride) || !xp || !xp.connected) { undo(ride, (q || []).concat(x || [])); log.push(e.type + ': huts not joined'); return null; }
      for (s = 0; s < c.len; s++) for (d = c.gap + 1; d <= c.gap + 1 + c.depth; d++) hards.push(cell(t, n, a, s, d));
      claim(tiles, hards.concat(q, x), [t, t2], ride);
      return ride;
    }

    var planCache = {};
    function planOf(design, dir) {
      var key = design + ':' + dir;
      if (!planCache[key]) planCache[key] = TK.designPlan(TK.design(design), dir);
      return planCache[key];
    }
    /** Candidates for a built-in design with its entrance hut facing a street. */
    function designSpots(e, dist, from) {
      var out = [], want = gapFor(e);
      for (var dir = 0; dir < 4; dir++) {
        var pl = planOf(e.design, dir), he = null, hx = null, k;
        for (k = 0; k < pl.huts.length; k++) { if (pl.huts[k].role === 'entrance' && !he) he = pl.huts[k]; if (pl.huts[k].role === 'exit' && !hx) hx = pl.huts[k]; }
        if (!he || !hx) continue;
        var n = (he.dir + 2) & 3, back = he.dir;
        // how far the layout reaches towards the street beyond its entrance hut
        var reach = Math.max(0, DX[back] ? (DX[back] > 0 ? pl.box[2] - he.x : he.x - pl.box[0]) : (DY[back] > 0 ? pl.box[3] - he.y : he.y - pl.box[1]));
        var gap = Math.max(want, reach + 1), part = {};
        for (k = 0; k < pl.tiles.length; k++) part[pl.tiles[k].x + ',' + pl.tiles[k].y] = 1;
        for (var i = 0; i < (from || streets).length; i++) {
          var t = (from || streets)[i], ax = sax[idx(t.x, t.y)];
          if (!(ax & ((n & 1) ? 1 : 2)) || isSt(t.x + DX[n], t.y + DY[n])) continue;
          var ox = t.x + DX[n] * (gap + 1) - he.x, oy = t.y + DY[n] * (gap + 1) - he.y, ok = true, x, y, d;
          // the box of the layout: free, not beside a street
          for (y = pl.box[1]; y <= pl.box[3] && ok; y++) for (x = pl.box[0]; x <= pl.box[2] && ok; x++) ok = free(ox + x, oy + y) && stNbrs(ox + x, oy + y) === 0;
          if (!ok) continue;
          // the queue line: straight from the street to the hut
          for (d = 1; d <= gap && ok; d++) {
            var c = { x: t.x + DX[n] * d, y: t.y + DY[n] * d };
            ok = !part[(c.x - ox) + ',' + (c.y - oy)] && plotTile(c, d, d === 1);
          }
          if (!ok) continue;
          // the exit: straight to a street when its hut faces the same way, else a path is found when it is built
          var X = { x: ox + hx.x, y: oy + hx.y }, t2 = null, far = hx.dir !== he.dir;
          if (!far) {
            var dx = (X.x - t.x) * DX[n] + (X.y - t.y) * DY[n];      // depth of the exit hut
            t2 = { x: X.x - DX[n] * dx, y: X.y - DY[n] * dx };
            if (!isSt(t2.x, t2.y)) far = true;
            for (d = 1; d < dx && !far; d++) {
              var c2 = { x: t2.x + DX[n] * d, y: t2.y + DY[n] * d };
              if (part[(c2.x - ox) + ',' + (c2.y - oy)] || !plotTile(c2, d, d === 1)) far = true;
            }
            if (far) t2 = null;
          }
          // a big ride belongs at the back of the park: the further from the gate the better, within reason
          out.push({ t: t, n: n, dir: dir, gap: gap, ox: ox, oy: oy, pl: pl, he: he, hx: hx, t2: t2, score: (dist ? dist[idx(t.x, t.y)] + rng.float() * 6 : 0) + (far && e.cat !== 'transport' ? 30 : 0) });
          if (!dist && !far) return out;                 // (asked only whether there is one)
        }
      }
      out.sort(function (p, q) { return p.score - q.score; });
      return out;
    }
    /** A footpath from tile `from` to the nearest street through free land: [{x, y}] | null; ends[0] the street tile it meets. */
    function route(from, own, max, ends) {
      var prev = {}, q = [from], h = 0, k0 = idx(from.x, from.y), goal = -1;
      if (!(free(from.x, from.y) || own[k0]) || hard[k0]) return null;
      prev[k0] = -1;
      var depth = {}; depth[k0] = 1;
      while (h < q.length && goal < 0) {
        var c = q[h++], ci = idx(c.x, c.y), d;
        for (d = 0; d < 4; d++) if (isSt(c.x + DX[d], c.y + DY[d])) { goal = ci; ends.push({ x: c.x + DX[d], y: c.y + DY[d] }); break; }
        if (goal >= 0 || depth[ci] >= max) continue;
        for (d = 0; d < 4; d++) {
          var nx = c.x + DX[d], ny = c.y + DY[d], ni = idx(nx, ny);
          if (prev[ni] !== undefined || !inB(nx, ny) || hard[ni]) continue;
          if (!(own[ni] || (occ[ni] === 0 && near[ni] === 0))) continue;
          prev[ni] = ci; depth[ni] = depth[ci] + 1;
          q.push({ x: nx, y: ny });
        }
      }
      if (goal < 0) return null;
      var out = [];
      for (var i = goal; i >= 0; i = prev[i]) out.unshift({ x: i % W, y: (i - i % W) / W });
      return out;
    }
    function buildDesign(e, c) {
      var pl = c.pl, n = c.n, tiles = [], hards = [], x, y, k, own = {};
      for (y = pl.box[1]; y <= pl.box[3]; y++) for (x = pl.box[0]; x <= pl.box[2]; x++) {
        tiles.push({ x: c.ox + x, y: c.oy + y });
        own[idx(c.ox + x, c.oy + y)] = 1;
        if (!flatten(c.ox + x, c.oy + y)) return null;
      }
      var r = TK.placeDesign({ design: e.design, x: c.ox, y: c.oy, dir: c.dir }, FREE);
      if (!r.ok) { log.push(e.design + ': ' + r.err); return null; }
      var ride = R.get(r.id), q = null, xs = null, attach = [c.t];
      for (k = 0; k < pl.tiles.length; k++) { hards.push({ x: c.ox + pl.tiles[k].x, y: c.oy + pl.tiles[k].y }); hard[idx(c.ox + pl.tiles[k].x, c.oy + pl.tiles[k].y)] = 1; }
      for (k = 0; k < pl.huts.length; k++) { hards.push({ x: c.ox + pl.huts[k].x, y: c.oy + pl.huts[k].y }); hard[idx(c.ox + pl.huts[k].x, c.oy + pl.huts[k].y)] = 1; }
      function fail(why) {
        undo(ride, (q || []).concat(xs || []));
        for (var j = 0; j < hards.length; j++) hard[idx(hards[j].x, hards[j].y)] = 0;
        log.push(e.design + ': ' + why);
        return null;
      }
      if (!ride.entrance || !ride.exit) return fail('no huts');
      q = strip(c.t, n, 1, c.gap, QUEUES[rng.int(2)], true);
      if (!q) return fail('queue');
      if (c.t2) {
        var dx = (ride.exit.x - c.t2.x) * DX[n] + (ride.exit.y - c.t2.y) * DY[n];
        xs = strip(c.t2, n, 1, dx - 1, spec.surface, false);
        attach.push(c.t2);
      } else {
        for (k = 0; k < q.length; k++) hard[idx(q[k].x, q[k].y)] = 1;
        var ends = [], way = route({ x: ride.exit.x + DX[ride.exit.dir], y: ride.exit.y + DY[ride.exit.dir] }, own, 34, ends);
        for (k = 0; k < q.length; k++) hard[idx(q[k].x, q[k].y)] = 0;
        if (way) {
          xs = [];
          for (k = 0; k < way.length; k++) {
            flatten(way[k].x, way[k].y);
            if (!P.place({ x: way[k].x, y: way[k].y, style: spec.surface }, FREE).ok) { xs = xs.concat([]); return fail('exit path'); }
            xs.push(way[k]);
          }
          attach.push(ends[0]);
        }
      }
      var xp = R.exitPoint(ride);
      if (!xs || !R.entryPoint(ride) || !xp || !xp.connected) return fail('huts not joined');
      for (k = 0; k < xs.length; k++) if (!own[idx(xs[k].x, xs[k].y)]) tiles.push(xs[k]);
      for (k = 0; k < q.length; k++) tiles.push(q[k]);
      claim(tiles, hards.concat(q, xs), attach, ride);
      return ride;
    }
    /**
     * The last resort for a big layout that no street has room for: the free site nearest the gate
     * that holds it, and a street of its own laid to it from the nearest street, round whatever
     * stands between.
     */
    function siteFor(e) {
      var want = gapFor(e), sites = [], x, y, k, d;
      for (y = B.y0; y <= B.y1; y += 2) for (x = B.x0 + (y & 2 ? 1 : 0); x <= B.x1; x += 2) {
        if (free(x, y) && stNbrs(x, y) === 0) sites.push({ x: x, y: y, far: Math.abs(x - gate.x) + Math.abs(y - gate.y) });
      }
      sites.sort(function (p, q) { return p.far - q.far || p.y - q.y || p.x - q.x; });
      for (var dir0 = rng.int(4), dn = 0; dn < 4; dn++) {
        var dir = (dir0 + dn) & 3, pl = planOf(e.design, dir), he = null, hx = null;
        for (k = 0; k < pl.huts.length; k++) { if (pl.huts[k].role === 'entrance' && !he) he = pl.huts[k]; if (pl.huts[k].role === 'exit' && !hx) hx = pl.huts[k]; }
        if (!he || !hx || hx.dir !== he.dir) continue;
        var n = (he.dir + 2) & 3, back = he.dir;
        var reach = Math.max(0, DX[back] ? (DX[back] > 0 ? pl.box[2] - he.x : he.x - pl.box[0]) : (DY[back] > 0 ? pl.box[3] - he.y : he.y - pl.box[1]));
        var gap = Math.max(want, reach + 1);
        for (var i = 0; i < sites.length; i++) {
          var t = sites[i], ox = t.x + DX[n] * (gap + 1) - he.x, oy = t.y + DY[n] * (gap + 1) - he.y, ok = true, own = {};
          // the street in front of the two huts: from under the entrance to under the exit, and a tile more each way
          var X = { x: ox + hx.x, y: oy + hx.y }, t2 = { x: X.x - DX[n] * (gap + 1), y: X.y - DY[n] * (gap + 1) };
          var a = t2.x > t.x ? 1 : t2.x < t.x ? 3 : t2.y > t.y ? 2 : 0, len = Math.abs(t2.x - t.x) + Math.abs(t2.y - t.y), front = [];
          for (k = -1; k <= len + 1 && ok; k++) { var f = { x: t.x + DX[a] * k, y: t.y + DY[a] * k }; ok = free(f.x, f.y) && stNbrs(f.x, f.y) === 0; front.push(f); own[idx(f.x, f.y)] = 2; }
          for (y = pl.box[1]; y <= pl.box[3] && ok; y++) for (x = pl.box[0]; x <= pl.box[2] && ok; x++) { ok = free(ox + x, oy + y) && stNbrs(ox + x, oy + y) === 0 && !own[idx(ox + x, oy + y)]; }
          for (d = 1; d <= gap && ok; d++) ok = free(t.x + DX[n] * d, t.y + DY[n] * d) && free(t2.x + DX[n] * d, t2.y + DY[n] * d);
          if (!ok) continue;
          // a way from either end of that street to the streets of the park, clear of the site itself
          var block = {};
          for (y = pl.box[1] - 1; y <= pl.box[3] + 1; y++) for (x = pl.box[0] - 1; x <= pl.box[2] + 1; x++) block[idx(ox + x, oy + y)] = 1;
          for (d = 1; d <= gap; d++) for (k = -1; k <= len + 1; k++) block[idx(t.x + DX[a] * k + DX[n] * d, t.y + DY[a] * k + DY[n] * d)] = 1;
          var way = null, ends = [front[0], front[front.length - 1]];
          for (k = 0; k < 2 && !way; k++) way = streetWay(ends[k], block, own, 40);
          if (!way) continue;
          // lay it: the way first (from the park outwards), then the front
          var laid = [], good = true;
          for (k = way.length - 1; k >= 0 && good; k--) {
            var w = way[k], pw = way[k + 1] || way.join, nw = way[k - 1] || null;
            var ax = (pw && pw.x !== w.x) || (nw && nw.x !== w.x) ? 2 : 0;
            ax |= (pw && pw.y !== w.y) || (nw && nw.y !== w.y) ? 1 : 0;
            if (own[idx(w.x, w.y)]) ax |= (a & 1) ? 2 : 1;
            if (occ[idx(w.x, w.y)] !== STREET) { good = addStreet(w.x, w.y, ax); if (good) laid.push(w); }
          }
          for (k = 0; k < front.length && good; k++) {
            if (occ[idx(front[k].x, front[k].y)] !== STREET) { good = addStreet(front[k].x, front[k].y, (a & 1) ? 2 : 1); if (good) laid.push(front[k]); }
          }
          var ride = good ? buildDesign(e, { t: t, n: n, dir: dir, gap: gap, ox: ox, oy: oy, pl: pl, he: he, hx: hx, t2: t2 }) : null;
          if (ride) return ride;
          unlay(laid);
          if (++siteTries > 6) return null;
        }
      }
      return null;
    }
    var siteTries = 0;
    /** Free tiles from `from` to a tile beside a street, touching no street on the way: [{x, y}] with .join, the street tile met. */
    function streetWay(from, block, own, max) {
      var prev = {}, depth = {}, q = [from], h = 0, k0 = idx(from.x, from.y), goal = -1, join = null, d;
      prev[k0] = -1; depth[k0] = 1;
      while (h < q.length && goal < 0) {
        var c = q[h++], ci = idx(c.x, c.y);
        if (depth[ci] >= max) continue;
        for (d = 0; d < 4; d++) {
          var nx = c.x + DX[d], ny = c.y + DY[d], ni = idx(nx, ny);
          if (prev[ni] !== undefined || block[ni] || own[ni] || !free(nx, ny)) continue;
          var sn = stNbrs(nx, ny);
          prev[ni] = ci; depth[ni] = depth[ci] + 1;
          if (sn === 1) {
            // it meets a street here: head on, not sliding in beside it
            for (var j = 0; j < 4; j++) if (isSt(nx + DX[j], ny + DY[j])) join = { x: nx + DX[j], y: ny + DY[j] };
            goal = ni; break;
          }
          if (sn === 0) q.push({ x: nx, y: ny });
        }
      }
      if (goal < 0) return null;
      var out = [];
      for (var i = goal; i >= 0 && i !== k0; i = prev[i]) out.unshift({ x: i % W, y: (i - i % W) / W });
      out.unshift(from);
      out.join = join;
      return out;
    }
    /**
     * Short cuts. A ride whose streets wind round to it, so that its entrance is more than WALK_RATIO times
     * as far from the gate as the crow flies, and WALK_SLACK tiles more, gets a street of its own across
     * free land from the streets in front of it to a nearer one, when that saves LINK_GAIN tiles of
     * walking or more (LINK_MAX new tiles at most). The worst first, one try each. (A looping coaster
     * 131 tiles' walk from the gate and 66 as the crow flies found no rider in three months: guests set
     * out for it and something else got pressing on the way; goldspire layout 630, colossus layout 2221,
     * docs/fusion-ports.md s5-parkgen-walk.) No random draw: a park without such a ride is built as before.
     */
    var WALK_RATIO = 1.5, WALK_SLACK = 12, LINK_MAX = 60, LINK_GAIN = 16;
    function shortcuts() {
      var tried = [];
      for (var pass = 0; pass < 8; pass++) {
        var dist = distances(), worst = null, k, j;
        for (k = 0; k < plots.length; k++) {
          var p = plots[k], w = -1, a = null;
          if (!p.ride || !R.isAttraction(p.ride) || tried.indexOf(p) >= 0) continue;
          for (j = 0; j < p.attach.length; j++) {
            var dj = dist[idx(p.attach[j].x, p.attach[j].y)];
            if (dj >= 0 && (w < 0 || dj < w)) { w = dj; a = p.attach[j]; }
          }
          if (!a) continue;
          var over = w - (WALK_RATIO * (Math.abs(a.x - gate.x) + Math.abs(a.y - gate.y)) + WALK_SLACK);
          if (over > 0 && (!worst || over > worst.over)) worst = { p: p, a: a, w: w, over: over };
        }
        if (!worst) return;
        tried.push(worst.p);
        if (link(worst.a, worst.w, dist)) log.push('short cut to ' + (worst.p.ride.type) + ' (walk ' + worst.w + ')');
      }
    }
    /** May a short cut run here? Unclaimed land, beside a ride's yard if need be, but not beside its huts or queue line. */
    function open(x, y) {
      if (!inB(x, y) || occ[idx(x, y)] !== 0) return false;
      for (var d = 0; d < 4; d++) {
        var nx = x + DX[d], ny = y + DY[d];
        if (occ[idx(nx, ny)] === STREET) continue;
        var els = M.els[idx(nx, ny)];
        if (els) for (var k = 0; k < els.length; k++) if (els[k].t === 'path' || els[k].t === 'ride.hut') return false;
      }
      return true;
    }
    /** Lay the shortest street over free land from the streets that lead to `a` (walk w) to a street nearer the gate. */
    function link(a, w, dist) {
      var N = W * H, toA = new Int16Array(N).fill(-1), q = [idx(a.x, a.y)], h = 0, i, d, x, y, nx, ny, ni;
      toA[q[0]] = 0;
      while (h < q.length) {
        i = q[h++]; x = i % W; y = (i - x) / W;
        for (d = 0; d < 4; d++) { nx = x + DX[d]; ny = y + DY[d]; if (isSt(nx, ny) && toA[idx(nx, ny)] < 0) { toA[idx(nx, ny)] = toA[i] + 1; q.push(idx(nx, ny)); } }
      }
      // cost of a new tile: walk from it to `a` (over the new tiles and then the streets); len: new tiles so far
      var cost = new Int16Array(N).fill(-1), len = new Int16Array(N), prev = new Int32Array(N).fill(-1), from = new Int32Array(N).fill(-1);
      var buckets = [], best = null;
      function offer(ti, c, l, pi, si) {
        if (cost[ti] >= 0 && cost[ti] <= c) return;
        cost[ti] = c; len[ti] = l; prev[ti] = pi; from[ti] = si;
        (buckets[c] || (buckets[c] = [])).push(ti);
      }
      for (i = 0; i < q.length; i++) {
        var si = q[i];
        if (toA[si] >= w - LINK_GAIN) continue;
        x = si % W; y = (si - x) / W;
        for (d = 0; d < 4; d++) { nx = x + DX[d]; ny = y + DY[d]; if (open(nx, ny) && stNbrs(nx, ny) === 1) offer(idx(nx, ny), toA[si] + 1, 1, -1, si); }
      }
      for (var c = 0; c < buckets.length && !(best && c + 1 >= best.total); c++) {
        var bk = buckets[c];
        if (!bk) continue;
        for (var b = 0; b < bk.length; b++) {
          i = bk[b];
          if (cost[i] !== c) continue;
          x = i % W; y = (i - x) / W;
          // a tile beside one street that is not the one it started from: a join, head on
          if (len[i] > 1 && stNbrs(x, y) === 1) {
            for (d = 0; d < 4; d++) {
              nx = x + DX[d]; ny = y + DY[d];
              if (!isSt(nx, ny) || dist[idx(nx, ny)] < 0) continue;
              var total = c + 1 + dist[idx(nx, ny)];
              if (total <= w - LINK_GAIN && (!best || total < best.total)) best = { total: total, end: i, join: { x: nx, y: ny } };
            }
            continue;
          }
          if (len[i] >= LINK_MAX) continue;
          for (d = 0; d < 4; d++) {
            nx = x + DX[d]; ny = y + DY[d]; ni = idx(nx, ny);
            if (!open(nx, ny)) continue;
            var sn = stNbrs(nx, ny);
            if (sn === 0 || (sn === 1 && len[i] >= 1)) offer(ni, c + 1, len[i] + 1, i, from[i]);
          }
        }
      }
      if (!best) return false;
      // lay it from the join back to the street it leaves
      var path = [];
      for (i = best.end; i >= 0; i = prev[i]) path.push({ x: i % W, y: (i - i % W) / W });
      var st = from[best.end], start = { x: st % W, y: (st - st % W) / W }, laid = [];
      for (var k = 0; k < path.length; k++) {
        var t = path[k], pw = k ? path[k - 1] : best.join, nw = path[k + 1] || start;
        var ax = (pw.x !== t.x || nw.x !== t.x ? 2 : 0) | (pw.y !== t.y || nw.y !== t.y ? 1 : 0);
        if (!addStreet(t.x, t.y, ax, true)) { unlay(laid); return false; }
        laid.push(t);
      }
      return true;
    }
    function place(e) {
      for (var round = 0, blinds = 0; round < 14; round++) {
        var dist = distances(), spots = e.design ? designSpots(e, dist) : flatSpots(e, dist);
        for (var k = 0; k < spots.length && k < 12; k++) {
          var ride = e.design ? buildDesign(e, spots[k]) : buildFlat(e, spots[k]);
          if (ride) return ride;
        }
        if (!grow(e) || (blind && ++blinds > 2)) break;
      }
      return e.design ? siteFor(e) : null;
    }

    // ---- stalls
    function stallSpots() {
      var out = [];
      for (var i = 0; i < streets.length; i++) {
        var t = streets[i];
        for (var n = 0; n < 4; n++) {
          var x = t.x + DX[n], y = t.y + DY[n];
          if (inB(x, y) && occ[idx(x, y)] === 0 && stNbrs(x, y) === 1) out.push({ t: t, n: n, x: x, y: y });
        }
      }
      return out;
    }
    function placeStall(type, cls) {
      var spots = stallSpots(), best = null, bs = -1e9, k, j;
      for (k = 0; k < spots.length; k++) {
        var s = spots[k], crowd = 0, same = 14, any = 4;
        for (j = 0; j < plots.length; j++) {
          var at = plots[j].attach[0], dd = Math.abs(at.x - s.x) + Math.abs(at.y - s.y);
          if (dd <= 8) crowd++;
        }
        for (j = 0; j < stalls.length; j++) {
          var d2 = Math.abs(stalls[j].x - s.x) + Math.abs(stalls[j].y - s.y);
          if (stalls[j].cls === cls) same = Math.min(same, d2);
          any = Math.min(any, d2);
        }
        s.score = Math.min(crowd, 5) * 1.5 + same * 1.2 + any + rng.float() * 3;
        // the first kiosk sells the park map: where everybody passes, at the head of the main street
        if (type === 'infoKiosk' && same === 14) s.score = -(Math.abs(s.x - hubAt.x) + Math.abs(s.y - hubAt.y)) + rng.float();
        if (s.score > bs) { bs = s.score; best = s; }
      }
      if (!best || !flatten(best.x, best.y)) return null;
      var r = R.build({ type: type, x: best.x, y: best.y, dir: (best.n + 2) & 3 }, FREE);
      if (!r.ok) { occ[idx(best.x, best.y)] = YARD; log.push(type + ': ' + r.err); return null; }
      mark(best.x, best.y, STALL);
      used[idx(best.t.x, best.t.y)] = 1;
      stalls.push({ x: best.x, y: best.y, cls: cls, ride: R.get(r.id) });
      return R.get(r.id);
    }

    // ---- the maze flaw (A src/24_parkgen.js:377-496): a share of the street segments that close a
    // loop left out, and dead-end spurs into the blocks; every hut and counter stays reachable
    /** Street tiles reached from the gate over tiles for which ok(i) holds. */
    function reachable(ok) {
      var seen = new Uint8Array(W * H), s0 = idx(gate.x, gate.y - 1), q = [s0], h = 0;
      seen[s0] = 1;
      while (h < q.length) {
        var i = q[h++], x = i % W, y = (i - x) / W;
        for (var d = 0; d < 4; d++) {
          var nx = x + DX[d], ny = y + DY[d];
          if (!isSt(nx, ny)) continue;
          var j = idx(nx, ny);
          if (!seen[j] && ok(j)) { seen[j] = 1; q.push(j); }
        }
      }
      return seen;
    }
    function maze() {
      var s0 = idx(gate.x, gate.y - 1), segs = [], done = new Uint8Array(W * H), i, k, d;
      // segments: runs of plain street tiles (two street neighbours) between two junctions
      for (i = 0; i < streets.length; i++) {
        var a = streets[i];
        if (stNbrs(a.x, a.y) < 3) continue;
        for (d = 0; d < 4; d++) {
          var px = a.x, py = a.y, cx = a.x + DX[d], cy = a.y + DY[d], tiles = [];
          while (isSt(cx, cy) && stNbrs(cx, cy) === 2 && !done[idx(cx, cy)]) {
            tiles.push({ x: cx, y: cy }); done[idx(cx, cy)] = 1;
            var nx = -1, ny = -1;
            for (k = 0; k < 4; k++) {
              var tx = cx + DX[k], ty = cy + DY[k];
              if (isSt(tx, ty) && !(tx === px && ty === py)) { nx = tx; ny = ty; break; }
            }
            px = cx; py = cy; cx = nx; cy = ny;
          }
          if (tiles.length && isSt(cx, cy) && stNbrs(cx, cy) >= 3) segs.push(tiles);
        }
      }
      rng.shuffle(segs);
      var dropped = 0;
      for (k = 0; k < segs.length; k++) {
        var sg = segs[k], keep = false;
        if (!rng.chance(MAZE_DROP)) continue;
        for (i = 0; i < sg.length && !keep; i++) { var si = idx(sg[i].x, sg[i].y); keep = !!used[si] || si === s0 || sax[si] === 3; }
        if (keep) continue;
        for (i = 0; i < sg.length; i++) occ[idx(sg[i].x, sg[i].y)] = 0;
        var seen = reachable(function () { return true; }), all = true;
        for (i = 0; i < streets.length && all; i++) {
          var ti = idx(streets[i].x, streets[i].y);
          if (occ[ti] === STREET && !seen[ti]) all = false;
        }
        for (i = 0; i < sg.length; i++) occ[idx(sg[i].x, sg[i].y)] = STREET;
        if (!all) continue;
        unlay(sg);
        dropped++;
      }
      // dead-end spurs, two to five tiles long, off the streets into free land
      var spurs = 0, n = Math.round(streets.length / 9), base = streets.slice();
      for (k = 0; k < n * 6 && spurs < n; k++) {
        var st = base[rng.int(base.length)], dir = rng.int(4), len = rng.range(2, 5), run = [], cur = st;
        if (!isSt(st.x, st.y)) continue;
        for (var m = 0; m < len; m++) {
          var jx = cur.x + DX[dir], jy = cur.y + DY[dir], other = false;
          if (!free(jx, jy)) break;
          for (d = 0; d < 4; d++) {
            var ox = jx + DX[d], oy = jy + DY[d];
            if (isSt(ox, oy) && !(ox === cur.x && oy === cur.y)) other = true;
          }
          if (other) break;
          run.push({ x: jx, y: jy }); cur = run[run.length - 1];
        }
        if (run.length < 2) continue;
        var laid = [];
        for (m = 0; m < run.length; m++) { if (!addStreet(run[m].x, run[m].y, (dir & 1) ? 1 : 2)) break; laid.push(run[m]); }
        if (laid.length < 2) { unlay(laid); continue; }
        spurs++;
      }
      return { segments: segs.length, dropped: dropped, spurs: spurs };
    }
    // ---- statues at street corners and fences round flat rides (spec.gardens; A src/24_parkgen.js:1230-1262)
    function gardens() {
      var out = { statues: 0, fences: 0 }, g = spec.gardens, k, d;
      if (g.statues > 0) {
        // the open land round a street corner: beside it first, then across its diagonals
        var spots = [], diag = [], seen = {};
        for (k = 0; k < streets.length; k++) {
          var s = streets[k];
          if (stNbrs(s.x, s.y) < 3) continue;
          for (d = 0; d < 8; d++) {
            var x = s.x + (d < 4 ? DX[d] : DX[d & 3] + DX[(d + 1) & 3]), y = s.y + (d < 4 ? DY[d] : DY[d & 3] + DY[(d + 1) & 3]), i = idx(x, y);
            if (seen[i] || !inB(x, y) || occ[i] || hard[i] || M.waterZ(x, y) || !M.isFlat(x, y)) continue;
            if (Math.abs(x - gate.x) <= 1 && y >= gate.y - 2) continue;
            seen[i] = 1;
            (d < 4 ? spots : diag).push({ x: x, y: y });
          }
        }
        rng.shuffle(spots);
        spots = spots.concat(rng.shuffle(diag));
        for (k = 0; k < spots.length && out.statues < g.statues; k++) {
          var sp = spots[k], els = M.els[idx(sp.x, sp.y)];
          if (els) for (var n = els.length - 1; n >= 0; n--) if (SC.isScenery(els[n])) SC.remove({ x: sp.x, y: sp.y, el: els[n] }, FREE);
          if (SC.place({ id: STATUES[rng.int(STATUES.length)], x: sp.x, y: sp.y, q: 0 }, FREE).ok) { occ[idx(sp.x, sp.y)] = YARD; out.statues++; }
        }
      }
      if (g.fences > 0) {
        var fence = FENCES[rng.int(FENCES.length)];
        for (k = 0; k < plots.length; k++) {
          var r = plots[k].ride;
          if (!r || r.kind === 'tracked' || !rng.chance(g.fences)) continue;
          var any = false;
          // every edge of the footprint whose outer tile is open land: the fence stands on that tile
          for (var y2 = r.y - 1; y2 <= r.y + r.h; y2++) for (var x2 = r.x - 1; x2 <= r.x + r.w; x2++) {
            var inX = x2 >= r.x && x2 < r.x + r.w, inY = y2 >= r.y && y2 < r.y + r.h;
            if (inX === inY) continue;                    // inside, or a corner
            var e = inX ? (y2 < r.y ? 2 : 0) : (x2 < r.x ? 1 : 3), j = idx(x2, y2);
            if (!inB(x2, y2) || occ[j] === STREET || occ[j] === STALL || hard[j]) continue;
            if (SC.place({ id: fence, x: x2, y: y2, e: e }, FREE).ok) { out.fences++; any = true; }
          }
          if (any) out.fenced = (out.fenced || 0) + 1;
        }
      }
      return out;
    }
    /** How much a ride of the roster draws: a layout's fixed draw, a flat ride's listed excitement. */
    function drawOf(e) { return e.design ? TK.design(e.design).draw : R.type(e.type).ratings.excitement; }
    /** Does a ride of the roster draw a long line (the long_queues flaw)? Coasters, thrill rides and exciting ones. */
    function popular(e) {
      return e.cat === 'coaster' || e.cat === 'thrill' || drawOf(e) >= POPULAR;
    }

    // ---- the park
    var kind = spec.paths === 'any' ? LAYOUTS[rng.int(LAYOUTS.length)] : spec.paths;
    if (!skeleton(kind)) return { ok: false, err: 'no room for the streets', log: log };
    var list = roster(spec, rng), i, k;
    // A line first of all, its station by the hub where everybody passes. Then every ride in the
    // order of its draw, the quiet ones first: the park is built from the gate outwards, so the
    // families' rides stand at the front and the coasters at the back, where they are seen from
    // afar and draw guests through the whole park. (A dull ride at the far end found no riders at
    // all: a guest walks as far as a ride is exciting, and learns of a ride by seeing it.)
    list.forEach(function (e, n) { e.n = n; });
    list.sort(function (p, q) {
      return (q.cat === 'transport' ? 1 : 0) - (p.cat === 'transport' ? 1 : 0) || drawOf(p) - drawOf(q) || p.n - q.n;
    });
    for (i = 0; i < list.length; i++) {
      var ride = place(list[i]);
      if (!ride) return { ok: false, err: 'no plot for ' + (list[i].design || list[i].type), log: log };
      ride.pre = 1;
      if (ride.tk) ride.tk.ps.forEach(function (rec) { rec.u = -1; });
      if (spec.flaws.long_queues && ride.kind === 'tracked' && popular(list[i])) {
        // one short train: the line outgrows its one tile of queue at once
        var ops = R.options(ride);
        if (ops.trains) R.setOption({ id: ride.id, key: 'trains', value: ops.trains.min }, FREE);
        if (ops.cars) R.setOption({ id: ride.id, key: 'cars', value: ops.cars.min }, FREE);
      }
    }
    if (!spec.flaws.maze) shortcuts();
    for (k = 0; k < STALL_CLASSES.length; k++) {
      var cls = STALL_CLASSES[k], pool = cls === 'facilities' ? STALLS[cls] : rng.shuffle(STALLS[cls].slice());
      if (cls === 'facilities' && spec.flaws.few_toilets) pool = ['restroom', 'firstAid', 'cashMachine'];
      if (cls === 'food') pool.sort(function (p, q) { return (q === 'burgerBar' ? 1 : 0) - (p === 'burgerBar' ? 1 : 0); });
      if (cls === 'drink') pool.sort(function (p, q) { return (q === 'sodaStand' ? 1 : 0) - (p === 'sodaStand' ? 1 : 0); });
      for (i = 0; i < spec.stalls[cls]; i++) {
        var shop = placeStall(pool[i % pool.length], cls);
        if (!shop && grow()) shop = placeStall(pool[i % pool.length], cls);
        if (!shop) return { ok: false, err: 'no spot for a stall', log: log };
        shop.pre = 1;
      }
    }
    // streets that lead to nothing are taken up again (a maze keeps its dead ends)
    var changed = !spec.flaws.maze;
    while (changed) {
      changed = false;
      for (i = streets.length - 1; i >= 0; i--) {
        var s = streets[i];
        if (used[idx(s.x, s.y)] || stNbrs(s.x, s.y) > 1 || (s.x === gate.x && s.y === gate.y - 1)) continue;
        unlay([s]);
        changed = true;
      }
    }
    var mazeInfo = spec.flaws.maze ? maze() : null;
    var dist = distances();
    streets.sort(function (p, q) { return dist[idx(p.x, p.y)] - dist[idx(q.x, q.y)] || p.y - q.y || p.x - q.x; });

    // ---- furniture: benches, bins and lamps along the streets
    var step = spec.scenery === 'lush' ? 2 : spec.scenery === 'planted' ? 3 : 4, items = ['bench', 'bin', 'lamp', 'bench', 'bin'], ni = 0;
    if (spec.flaws.no_bins || spec.flaws.no_benches) {
      items = items.filter(function (it) { return !(it === 'bin' && spec.flaws.no_bins) && !(it === 'bench' && spec.flaws.no_benches); });
    }
    // (a signpost where streets meet: it tells of the rides that cannot be seen from there; a maze has none)
    for (i = 2; i < streets.length; i++) {
      var junction = stNbrs(streets[i].x, streets[i].y) >= 3 && sax[idx(streets[i].x, streets[i].y)] !== 3;
      if (junction) { if (!spec.flaws.maze) P.placeItem({ x: streets[i].x, y: streets[i].y, item: 'sign' }, FREE); }
      else if (i % step === 0 && P.placeItem({ x: streets[i].x, y: streets[i].y, item: items[ni % items.length] }, FREE).ok) ni++;
    }

    // ---- scenery
    var bx0 = W, by0 = H, bx1 = 0, by1 = 0, x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (occ[idx(x, y)]) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    var flora = (SC.FLORA[o.style] || SC.FLORA.plains)[0].ids;
    var TREES = flora.filter(function (id) { return /^tree\./.test(id); });
    if (!TREES.length) TREES = ['tree.oak'];
    var BEDS = ['bed.tulip', 'bed.mixed', 'bed.lavender', 'bed.wild', 'shrub.rose', 'shrub.box', 'bed.sunflower'];
    var FINE = ['fountain.jet', 'statue.bronze', 'clock.post', 'urn', 'birdbath', 'sundial', 'fountain.pool', 'lamp.globe'];
    var p1 = spec.scenery === 'lush' ? 0.5 : spec.scenery === 'planted' ? 0.2 : 0, p2 = spec.scenery === 'lush' ? 0.22 : spec.scenery === 'planted' ? 0.06 : 0;
    if (spec.gardens.fill !== null) { p1 = spec.gardens.fill; p2 = spec.gardens.fill * 0.3; }
    function nearPath(x0, y0, r) {
      for (var yy = y0 - r; yy <= y0 + r; yy++) for (var xx = x0 - r; xx <= x0 + r; xx++) {
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        var oc = occ[idx(xx, yy)];
        if (oc === STREET || oc === STALL || hard[idx(xx, yy)]) return true;
      }
      return false;
    }
    if (p1 > 0) {
      for (y = by0 - 2; y <= by1 + 2; y++) for (x = bx0 - 2; x <= bx1 + 2; x++) {
        if (!inB(x, y) || hard[idx(x, y)] || occ[idx(x, y)] === STREET || occ[idx(x, y)] === STALL) continue;
        if (Math.abs(x - gate.x) <= 1 && y >= gate.y - 2) continue;
        var els = M.els[idx(x, y)];
        if ((els && els.length) || M.waterZ(x, y) || !M.isFlat(x, y)) continue;
        var p = nearPath(x, y, 1) ? p1 : nearPath(x, y, 2) ? p2 : 0, roll = rng.float();
        if (roll >= p) continue;
        var pick = rng.float(), id = pick < 0.45 ? TREES[rng.int(TREES.length)] : pick < 0.9 || spec.scenery !== 'lush' ? BEDS[rng.int(BEDS.length)] : FINE[rng.int(FINE.length)];
        SC.place({ id: id, x: x, y: y }, FREE);
      }
    }
    var garden = gardens();

    return {
      ok: true, err: null, log: log, kind: kind, streets: streets, plots: plots, stalls: stalls, bbox: { x0: bx0, y0: by0, x1: bx1, y1: by1 }, rng: rng, z: z,
      maze: mazeInfo, garden: garden,
    };
  }

  // ------------------------------------------------------- land, crew, state
  /** The park owns its streets and rides with room to grow; a ring beyond is for sale. */
  function setLand(res, o) {
    var M = G.map, W = M.W, H = M.H, b = res.bbox, gate = o.gate, ROOM = 7, RING = 8;
    var x0 = Math.max(o.owned.x0, b.x0 - ROOM), x1 = Math.min(o.owned.x1, b.x1 + ROOM), y0 = Math.max(o.owned.y0, b.y0 - ROOM), y1 = gate.y - 1;
    M.batch(function () {
      for (var y = 0; y < gate.y; y++) for (var x = 0; x < W; x++) {
        var inside = x >= x0 && x <= x1 && y >= y0 && y <= y1;
        var ring = !inside && x >= x0 - RING && x <= x1 + RING && y >= y0 - RING && y <= y1 && x > 0 && y > 0 && x < W - 1 && y < H - 1;
        var v = inside ? C.OWN_OWNED : ring && !o.noSale ? C.OWN_FOR_SALE : C.OWN_NONE;
        if (M.own[y * W + x] !== v) M.setOwnership(x, y, v);
      }
    });
    res.land = { x0: x0, y0: y0, x1: x1, y1: y1 };
  }
  function hireCrew(spec, res) {
    var S = G.staff, st = res.streets, land = res.land, out = [];
    if (!S || !st.length) return out;
    STAFF.forEach(function (type) {
      var all = spec.staff[type], wide = land.x1 - land.x0 >= land.y1 - land.y0;
      // (an overstaffed park: the crew it needs gets the zones, the surplus walks the whole park)
      var n = spec.needStaff ? Math.min(all, spec.needStaff[type]) : all;
      // each handyman and mechanic gets a strip of the park with an equal share of the streets
      var order = st.slice().sort(function (p, q) { return wide ? p.x - q.x || p.y - q.y : p.y - q.y || p.x - q.x; });
      // (the strips lie side by side without a gap: a ride whose exit is in nobody's zone is never mended)
      var cuts = [];
      for (var c = 1; c < n; c++) { var o = order[Math.floor(c * order.length / n)]; cuts.push(wide ? o.x : o.y); }
      for (var i = 0; i < all; i++) {
        var a = Math.floor(i * order.length / n), b = Math.max(a, Math.floor((i + 1) * order.length / n) - 1), at = order[(a + b) >> 1];
        if (i >= n) at = order[Math.floor((i - n + 0.5) * order.length / (all - n))];
        var r = S.hire({ type: type, x: at.x, y: at.y }, FREE);
        if (!r.ok) continue;
        out.push(r.id);
        if (i >= n || n < 2 || (type !== 'handyman' && type !== 'mechanic')) continue;
        var lo = i === 0 ? (wide ? land.x0 : land.y0) : cuts[i - 1], hi = i === n - 1 ? (wide ? land.x1 : land.y1) : cuts[i] - 1;
        if (hi < lo) continue;                         // (no strip of his own: the whole park)
        S.setZone({ id: r.id, rect: wide ? [lo, land.y0, hi, land.y1] : [land.x0, lo, land.x1, hi], on: true }, FREE);
      }
    });
    return out;
  }
  /** Make every ride as old as the spec says, and as well looked after. */
  function ageRides(spec, res) {
    var R = G.rides, rng = res.rng, now = G.clock.tick(), l = R.list();
    for (var i = 0; i < l.length; i++) {
      var ride = l[i], months = spec.age[0] * 12 + rng.float() * (spec.age[1] - spec.age[0]) * 12, t = Math.round(months * R.MONTH);
      ride.built -= t;
      if (!R.isAttraction(ride)) continue;
      var rel = spec.condition.reliability;
      if (rel === 'sound') {
        // looked after: refurbished within the last two years, inspected on time
        if (months > 24) ride.ref = now - Math.round(rng.float() * 20 * R.MONTH);
      } else if (rel === 'poor' && ride.inspected !== undefined) {
        // nobody has looked at it for a long time
        ride.inspected -= Math.min(t, 3 * R.MONTH);
      }
    }
  }
  function setPrices(spec, def) {
    var R = G.rides, k = PRICE[spec.prices], l = R.list(), i;
    for (i = 0; i < l.length; i++) {
      var ride = l[i];
      if (R.isAttraction(ride)) {
        if (G.park.canChargeRides()) R.setPrice({ id: ride.id, price: Math.max(0, Math.round(R.fairPrice(ride) * k / 10) * 10) });
      } else if (spec.prices !== 'fair' && ride.prices && G.shops) {
        for (var item in ride.prices) {
          if (ride.prices[item] > 0) G.shops.setPrice({ id: ride.id, item: item, price: Math.round(ride.prices[item] * (spec.prices === 'dear' ? 1.4 : spec.prices === 'giveaway' ? 0.6 : 0.8) / 10) * 10 });
        }
      }
    }
    if (G.park.canChargeEntry() && def.entryFee === undefined) {
      G.park.setEntryFee({ fee: Math.min(G.park.MAX_FEE, Math.round(G.park.entranceValue() * k / 50) * 50) }, FREE);
    }
  }
  /** Litter, smashed furniture and rides out of order, as the spec says (after the warm-up). */
  function wearDown(spec, res) {
    var P = G.paths, R = G.rides, rng = res.rng, st = res.streets, c = spec.condition, i;
    var n = Math.round(c.litter * st.length * 1.6);
    for (i = 0; i < n; i++) {
      var t = st[rng.int(st.length)], el = P.at(t.x, t.y);
      if (el) P.addLitter(t.x, t.y, el.z, rng.chance(0.12) ? 'vomit' : undefined);
    }
    if (c.vandalism > 0) {
      var items = [];
      P.forEachItem(function (el, x, y) { items.push({ x: x, y: y, z: el.z }); });
      rng.shuffle(items);
      for (i = 0; i < Math.round(items.length * c.vandalism); i++) P.breakItem(items[i].x, items[i].y, items[i].z);
    }
    // rides out of order on the first day: as many as the spec says (what broke in the warm-up is
    // mended first; a track whose brakes failed on its test lap could not open until now)
    R.list().forEach(function (r) {
      if (r.broken) R.fix(r);
      if (R.isAttraction(r) && r.status !== 'open') R.setStatus({ id: r.id, status: 'open' });
    });
    if (c.brokenRides > 0) {
      var open = R.list().filter(function (r) { return R.isAttraction(r) && r.status === 'open' && !r.broken && R.type(r.type).reliability > 0; });
      rng.shuffle(open);
      for (i = 0; i < c.brokenRides && i < open.length; i++) R.breakDown(open[i]);
    }
  }

  // ------------------------------------------------------------------ warm-up
  /**
   * Run the park for sixty days before the player sees it: the tracked rides make their test
   * laps, then everything opens and guests come. The calendar is set back first, so that the
   * warm-up ends on the first day of the game; the ledger keeps the two months.
   */
  function warmup(spec, def, res) {
    var R = G.rides, c = G.state.clock, i, l = R.list(), tracked = [], P = G.paths;
    var funding = G.research ? G.research.funding() : 0;
    if (G.research && funding) G.research.setFunding({ level: 0 }, FREE);
    // The test laps, behind closed gates (a slow car ride takes a month over its lap).
    G.park.setOpen(false);
    for (i = 0; i < l.length; i++) if (l[i].kind === 'tracked' && R.isAttraction(l[i])) { tracked.push(l[i]); R.setStatus({ id: l[i].id, status: 'testing' }); }
    var pending = tracked.slice(), k;
    for (var n = 0; n < TEST_TICKS && pending.length; n += 25) {
      G.sim.step(25);
      for (k = pending.length - 1; k >= 0; k--) {
        var r = pending[k];
        if ((r.tk.meas && !r.tk.rem) || r.status !== 'testing') pending.splice(k, 1);
      }
    }
    // Then the calendar is set to sixty days before the first day of the game, the ledger and the
    // park's record start afresh, everything opens and the guests come.
    c.day = 1; c.month = C.START_MONTH - WARMUP_DAYS / C.DAYS_PER_MONTH; c.year = 1; c.dayTick = 0;
    G.state.finance.months = [{ y: c.year, m: c.month, v: {} }];
    if (G.state.parkmgmt && G.state.parkmgmt.hist) G.state.parkmgmt.hist = { rating: [], guests: [] };
    for (i = 0; i < l.length; i++) if (R.isAttraction(l[i])) R.setStatus({ id: l[i].id, status: 'open' });
    G.park.setOpen(true);
    setPrices(spec, def);                            // (the tracked rides have their ratings now)
    var total = WARMUP_DAYS * C.TICKS_PER_DAY, spawned = 0, st = res.streets;
    var crowd = spec.flaws.crowded ? crowdOf(spec, res) : null;
    for (var done = 0; done < total; done += 25) {
      G.sim.step(25);
      // the crowd of the spec walks in over the first weeks (on top of those who come by themselves)
      if (spec.guests && done % 75 === 0 && done < total * 0.6 && G.guests) {
        var want = Math.round(spec.guests * Math.min(1, done / (total * 0.45)));
        for (k = 0; k < 40 && G.state.park.guests < want && spawned < spec.guests * 2; k++) {
          var t = st[res.rng.int(st.length)], el = P.at(t.x, t.y);
          if (el && G.guests.spawnAt(t.x, t.y, el.z)) spawned++;
        }
      }
      if (crowd && done % 75 === 0 && G.guests) crowdIn(crowd, res, done / total);
    }
    if (crowd) { fillQueues(crowd); res.crowd = crowd; }
    if (G.research && funding) G.research.setFunding({ level: funding }, FREE);
    return { untested: pending.length };
  }
  /**
   * The crowded flaw: how many guests the park holds on its first day (CROWD times what a busy park
   * holds per path tile, CROWD_BASE), and the street tiles in front of its most exciting rides,
   * where the last of them walk in so that those queue lines are full.
   */
  var CROWD_BASE = 2.2;                            // guests per path tile of a busy park without the flaw (measured medians 1.3 to 2)
  function crowdOf(spec, res) {
    var M = G.map, n = 0;
    M.forEachElement(function (el, x, y) { if (el.t === 'path' && M.isOwned(x, y)) n++; });
    var target = Math.max(Math.round(n * CROWD_BASE * CROWD), Math.round((spec.guests || 0) * 1.6));
    function excite(r) { return r.ratings ? r.ratings.excitement : 0; }
    var tops = res.plots.filter(function (p) { return p.ride && G.rides.isAttraction(p.ride); })
      .sort(function (p, q) { return excite(q.ride) - excite(p.ride) || p.ride.id - q.ride.id; }).slice(0, 3);
    if (G.state.parkmgmt && !(G.state.parkmgmt.guestCap >= target * 1.25)) G.state.parkmgmt.guestCap = Math.ceil(target * 1.25);
    return { target: target, paths: n, fronts: tops.map(function (p) { return p.attach[0]; }), rides: tops.map(function (p) { return p.ride; }), spawned: 0 };
  }
  // The main queue lines start full: guests put straight into the line, through G.guests.enqueue(g, ride)
  // where the guest module offers it (else the crowd walked in in front of those rides has to do).
  function fillQueues(c) {
    var R = G.rides, GU = G.guests;
    c.lines = [];
    if (!GU || typeof GU.enqueue !== 'function') return;
    for (var i = 0; i < c.rides.length; i++) {
      var ride = c.rides[i], ep = R.entryPoint(ride), n = 0;
      for (; ep && n < 400 && R.canJoin(ride); n++) {
        var g = GU.spawnAt(ep.x, ep.y, ep.z);
        if (!g) break;
        if (!GU.enqueue(g, ride)) { GU.remove(g); break; }
        c.spawned++;
      }
      // a ride broken down or closed at this moment takes nobody: open says whether it could
      c.lines.push({ id: ride.id, joined: n, queue: ride.queue ? ride.queue.length : 0, cap: R.queueCapacity(ride), open: ride.status === 'open' && !ride.broken });
    }
  }
  function crowdIn(c, res, at) {
    var P = G.paths, st = res.streets, want = Math.round(c.target * Math.min(1, at / 0.5));
    for (var k = 0; k < 60 && G.state.park.guests < want; k++) {
      // the last fifth of the warm-up: in front of the big rides
      var t = at > 0.8 && c.fronts.length && k % 2 === 0 ? c.fronts[res.rng.int(c.fronts.length)] : st[res.rng.int(st.length)];
      var el = P.at(t.x, t.y);
      if (el && G.guests.spawnAt(t.x, t.y, el.z)) c.spawned++;
    }
  }
  /** The first day: the scenario's money and loan, a clean record, the objective. */
  function firstDay(def) {
    var E = G.economy, st = G.state;
    G.finance.setCash(def.cash);
    if (E) {
      E.setTerms({ maxLoan: def.maxLoan, rate: def.rate, loan: def.loan || 0 });
      var e = st.economy;
      e.weekAcc = 0; e.debtWeeks = 0; e.insolvent = false;
      e.hist = { cash: [def.cash], park: [E.parkValue()], company: [E.companyValue()], profit: [e.lastWeek || 0] };
    }
    st.news.items = [];
    if (G.objectives && def.objective) G.objectives.set(def.objective);
  }

  // ------------------------------------------------------------------- verify
  /**
   * Does the running park meet its spec? Counts per class and family, both huts of every ride on
   * the path network and reachable from the gate, stalls with a counter on a path, tested tracks,
   * nothing on water or outside the park. -> [string] (empty: it does)
   */
  function verify(spec) {
    var R = G.rides, P = G.paths, M = G.map, out = [], l = R.list(), n = {}, shops = {}, i, k;
    for (i = 0; i < CATS.length; i++) n[CATS[i]] = 0;
    // every path tile that can be walked to from the gate
    var en = P.entrances()[0], seen = {}, q = [];
    if (!en) return ['no gate'];
    var first = P.at(en.x + DX[en.dir], en.y + DY[en.dir]);
    if (first) { q.push({ x: en.x + DX[en.dir], y: en.y + DY[en.dir], z: first.z }); seen[q[0].x + ',' + q[0].y + ',' + q[0].z] = 1; }
    for (var h = 0; h < q.length; h++) {
      var nb = P.neighbours(q[h].x, q[h].y, q[h].z);
      for (k = 0; k < nb.length; k++) {
        var key = nb[k].x + ',' + nb[k].y + ',' + nb[k].z;
        if (!seen[key]) { seen[key] = 1; q.push({ x: nb[k].x, y: nb[k].y, z: nb[k].z }); }
      }
    }
    function reach(p) { return !!p && !!seen[p.x + ',' + p.y + ',' + p.z]; }
    for (i = 0; i < l.length; i++) {
      var r = l[i], t = R.type(r.type), name = r.type + '#' + r.id;
      if (!R.isAttraction(r)) {
        for (k = 0; k < STALL_CLASSES.length; k++) if (STALLS[STALL_CLASSES[k]].indexOf(r.type) >= 0) { shops[STALL_CLASSES[k]] = (shops[STALL_CLASSES[k]] || 0) + 1; break; }
        var np = G.shops ? G.shops.front(r) : null;
        if (!np || !np.connected || !reach(np)) out.push(name + ': counter not on a path from the gate');
      } else {
        n[t.category]++;
        var rs = spec.cats[t.category];
        if (rs.types.indexOf(r.type) < 0) out.push(name + ': not a type the spec allows');
        if (!r.entrance || !r.exit) out.push(name + ': a hut is missing');
        var xp = R.exitPoint(r);
        if (!reach(R.navPoint(r)) || !R.entryPoint(r)) out.push(name + ': entrance not on a path from the gate');
        if (!xp || !xp.connected || !reach(xp)) out.push(name + ': exit not on a path from the gate');
        if (r.kind === 'tracked' && !(r.tested && r.ratings)) out.push(name + ': not tested');
        if (r.ratings && !(r.ratings.excitement >= 0)) out.push(name + ': no ratings');
        if (r.status !== 'open') out.push(name + ': not open');
      }
      for (var y = r.y; y < r.y + r.h; y++) for (var x = r.x; x < r.x + r.w; x++) {
        if (!M.isOwned(x, y)) out.push(name + ': on land the park does not own');
        if (M.waterZ(x, y)) out.push(name + ': on water');
      }
    }
    var total = 0;
    for (i = 0; i < CATS.length; i++) {
      var c = spec.cats[CATS[i]];
      total += n[CATS[i]];
      if (n[CATS[i]] < c.min || n[CATS[i]] > c.max) out.push(CATS[i] + ': ' + n[CATS[i]] + ', the spec asks for ' + c.min + (c.max !== c.min ? ' to ' + c.max : ''));
    }
    if (total !== spec.rides) out.push('rides: ' + total + ', the spec asks for ' + spec.rides);
    for (i = 0; i < STALL_CLASSES.length; i++) {
      if ((shops[STALL_CLASSES[i]] || 0) !== spec.stalls[STALL_CLASSES[i]]) out.push('stalls.' + STALL_CLASSES[i] + ': ' + (shops[STALL_CLASSES[i]] || 0) + ', the spec asks for ' + spec.stalls[STALL_CLASSES[i]]);
    }
    if (G.staff) for (i = 0; i < STAFF.length; i++) {
      if (G.staff.count(STAFF[i]) !== spec.staff[STAFF[i]]) out.push('staff.' + STAFF[i] + ': ' + G.staff.count(STAFF[i]) + ', the spec asks for ' + spec.staff[STAFF[i]]);
    }
    P.forEachItem(function (el, x, y) { if (!M.isOwned(x, y)) out.push('furniture outside the park at ' + x + ',' + y); });
    return out;
  }

  // -------------------------------------------------------------------- start
  var MAX_TRIES = 8;
  /**
   * The map a park of this spec needs: the ground its rides take with their queue lines (the
   * largest design of each class for a tracked ride), two and a half times over for streets,
   * stalls and air, on the nine tenths of the map the park may use. A multiple of 8, 56 to 96.
   */
  function sizeFor(spec) {
    var area = 0, n = spec.rides, fixed = 0;
    CATS.forEach(function (cat) {
      var c = spec.cats[cat], big = 0;
      c.types.forEach(function (id) {
        var t = G.rides.type(id), a = (t.w + 1) * (t.h + 7);
        if (t.kind === 'tracked') designsOf(id).forEach(function (d) { var b = G.track.designInfo(d).box; a = Math.max(a, (b[2] - b[0] + 2) * (b[3] - b[1] + 8)); });
        big += a / c.types.length;
      });
      var k = c.open ? 0 : (c.min + c.max) / 2;
      area += k * big; fixed += k;
    });
    if (fixed < n) area += (n - fixed) * 50;           // (the classes left open are flat rides for the most part)
    var side = Math.sqrt(area * 2.5) / 0.88;
    return Math.max(56, Math.min(C.MAX_MAP, Math.ceil(side / 8) * 8));
  }
  function landParams(def, size) {
    var l = def.land || {}, p = { style: l.style || 'plains' }, keys = ['relief', 'water', 'forSale'];
    for (var i = 0; i < keys.length; i++) if (l[keys[i]] !== undefined) p[keys[i]] = l[keys[i]];
    // the park may take most of the map: what it does not use is handed back (setLand)
    p.owned = [0.06, 0.06, 0.94, 0.94];
    p.plaza = { x: 0.5, y: 0.94, w: Math.round(size * 0.5), d: Math.round(size * 0.36) };
    p.flora = 0;
    return p;
  }
  /**
   * The G.newGame scenario object of a management scenario for one layout seed. `tries` is the
   * number of layouts that failed before this one (another layout, from the third on more land).
   */
  function scenarioOf(def, seed, tries) {
    var norm = normalise(def.park), spec = norm.spec;
    var size = Math.min(C.MAX_MAP, Math.max(def.size || 0, sizeFor(spec)) + (tries >= 2 ? 8 * (tries - 1) : 0));
    var mapSeed = (G.util.hash(seed | 0, tries | 0, (def.seed | 0) + 101) & 0x3fffffff) + 1;
    var plan = G.mapgen.plan(landParams(def, size));
    var sc = {
      id: def.id, seed: mapSeed, mapSize: size, sandbox: false, noMoney: false,
      parkNameKey: def.nameKey, entrance: 'none',
      // (the warm-up is paid from a full purse; the first day sets the scenario's cash and loan)
      cash: 5000000, loan: 0, maxLoan: def.maxLoan, interestRate: def.rate,
      landPrice: def.landPrice, pricing: def.pricing || 'both',
      objective: null, generator: plan.generator, rules: def.rules || null,
      setup: function () {
        var t0 = G.platform.now(), res = { ok: false, err: null, seed: seed, tries: tries, problems: [] };
        PG.last = res;
        if (norm.errors.length) { res.err = 'spec: ' + norm.errors.join('; '); return; }
        var e = plan.entrance();
        if (!e) { res.err = 'no gate spot'; return; }
        var r = G.paths.installEntrance(e);
        if (!r.ok) { res.err = 'entrance: ' + r.err; return; }
        var o = { seed: mapSeed, gate: e, owned: plan.info.owned, style: plan.info.style, noSale: !!(def.rules && def.rules.noLand) };
        var held = G.save ? G.save.suspended : false;
        if (G.save) G.save.suspended = true;
        G.settingUp = true;
        try {
          var b = build(spec, o);
          res.log = b.log; res.kind = b.kind; res.maze = b.maze; res.garden = b.garden;
          if (!b.ok) { res.err = b.err; return; }
          setLand(b, o);
          var fl = (def.land && def.land.flora !== undefined ? def.land.flora : 1);
          if (G.scenery.plantStyle && fl > 0) {
            G.scenery.plantStyle(plan.info.style, {
              seed: mapSeed, density: fl, ownedFactor: spec.scenery === 'lush' ? 0.9 : spec.scenery === 'planted' ? 0.5 : 0.15,
              avoid: function (x, y) { return Math.abs(x - e.x) <= 3 && y >= e.y - 3; },
            });
          }
          hireCrew(spec, b);
          ageRides(spec, b);
          if (G.state.parkmgmt) G.state.parkmgmt.age0 = Math.round(spec.age[1] * 12);
          setPrices(spec, def);
          if (G.park.targetRating) G.state.park.rating = G.park.targetRating();
          var w = warmup(spec, def, b);
          if (b.crowd) res.crowd = { target: b.crowd.target, paths: b.crowd.paths, spawned: b.crowd.spawned, lines: b.crowd.lines || [] };
          wearDown(spec, b);
          firstDay(def);
          res.problems = verify(spec);
          if (w.untested) res.problems.push(w.untested + ' tracked rides did not finish their test');
          res.ok = !res.problems.length;
          if (!res.ok) res.err = res.problems[0];
          res.land = b.land; res.streets = b.streets.length;
        } finally {
          G.settingUp = false;
          if (G.save) G.save.suspended = held;
          res.ms = Math.round(G.platform.now() - t0);
        }
      },
    };
    if (def.guestCap) sc.guestCap = def.guestCap;
    if (def.entryFee !== undefined) sc.entryFee = def.entryFee;
    if (def.guests) sc.guests = def.guests;
    if (def.research) sc.research = def.research;
    if (def.weather) sc.weather = def.weather;
    if (def.bankruptWeeks) sc.bankruptWeeks = def.bankruptWeeks;
    return sc;
  }
  /**
   * A new game in the generated park of `def` (a scenario entry with a `park` spec) for layout
   * `seed`. A layout that does not meet the spec is thrown away and another one made (from the
   * third try on, on a larger map); after MAX_TRIES the spec cannot be met: an error of the
   * scenario's author. -> {ok, err, seed, tries, ms, problems}
   */
  function start(def, seed) {
    var res = null, ms = 0, fails = [];
    for (var tries = 0; tries < MAX_TRIES; tries++) {
      G.newGame({ scenario: scenarioOf(def, seed, tries) });
      res = PG.last;
      ms += res.ms || 0;
      if (res.ok) break;
      fails.push(res.err);
      if (/^spec:/.test(res.err || '')) break;
    }
    res.ms = ms;
    res.fails = fails;                               // why each layout before this one was thrown away
    if (!res.ok) G.reportError(new Error('park generator: ' + def.id + ' seed ' + seed + ': ' + res.err), 'parkgen');
    return res;
  }

  /** A short hash of the park as it was built: land, rides, huts, paths, scenery, the crew (tests: same seed, same park). */
  function hash() {
    var M = G.map, h = 2166136261 >>> 0, W = M.W;
    function add(v) { h ^= v & 0xffff; h = Math.imul(h, 16777619) >>> 0; h ^= (v >>> 16) & 0xffff; h = Math.imul(h, 16777619) >>> 0; }
    for (var i = 0; i < W * M.H; i++) {
      add(M.base[i] * 7 + M.own[i]);
      var els = M.els[i];
      if (els) for (var k = 0; k < els.length; k++) { var t = String(els[k].t); add(t.charCodeAt(0) * 131 + t.length + (els[k].z | 0) * 17 + i); }
    }
    G.rides.list().forEach(function (r) { add(r.x * 97 + r.y); add(r.type.length * 13 + r.type.charCodeAt(0) + (r.price | 0)); add(r.built | 0); });
    // (the crew by its jobs, not by where each of them stands: the hash is of the park, and holds while the game runs)
    if (G.staff) G.staff.list().forEach(function (m) { add(m.type.charCodeAt(0) * 53 + m.num); });
    return ('0000000' + h.toString(16)).slice(-8);
  }

  var PG = G.parkgen = {
    FLAWS: FLAWS,
    CATS: CATS, STALLS: STALLS, STALL_CLASSES: STALL_CLASSES, LAYOUTS: LAYOUTS, WARMUP_DAYS: WARMUP_DAYS, MAX_TRIES: MAX_TRIES,
    normalise: normalise, roster: roster, staffOf: staffOf, typesOf: typesOf, designsOf: designsOf,
    scenarioOf: scenarioOf, start: start, verify: verify, hash: hash,
    /** The result of the last generation: {ok, err, seed, tries, ms, kind, problems, log}. */
    last: null,
  };
})();
