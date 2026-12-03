// 46-track.js -- tracked rides, sim half 1 of 3: the catalogue of track
// pieces (poses, centrelines, occupied tiles), the layout of a ride's track
// (world samples for vehicles), construction rules and the player actions.
// Trains are in 47-trains.js, ride types and built-in designs in
// 48-tracktypes.js, drawing and the construction window in 46-track.ui.js.
// Reference: docs/api-track.md.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, C = G.C, R = G.rides, DX = G.DX, DY = G.DY;

  var ZT = C.ZU_PER_TILE;          // zu per tile edge (5)
  var TM = C.TILE_M, ZM = C.ZU_M;  // metres per tile / per zu
  var CLEAR = 4;                   // clearance above the rails (zu)
  var SUB = 8;                     // centreline samples per tile of length
  var BANK = 0.56;                 // roll of a banked piece (radians)
  var GENTLE = 2, STEEP = 6;       // slopes in zu per tile (gentle = footpath gradient)
  var LEVELS = [-STEEP, -GENTLE, 0, GENTLE, STEEP];
  var SCODE = { '-6': 'D', '-2': 'd', '0': '0', '2': 'u', '6': 'U' };
  var SLOPE = { D: -STEEP, d: -GENTLE, '0': 0, u: GENTLE, U: STEEP };
  var BCODE = { '-1': 'l', '0': '0', '1': 'r' }, BVAL = { l: -1, '0': 0, r: 1 };
  var CHAIN = 1;                   // piece flag: chain lift
  var OPEN = 0, CUT = 1, TUNNEL = 2;   // how a tile of a piece lies to the land (see landClass)
  var BORE = 10;                   // a tunnel tile is priced like this many zu of support

  var defs = {}, order = [];       // piece catalogue
  var designs = {}, designList = [];
  var rts = {};                    // ride id -> layout cache

  function sm(t) { return t * t * (3 - 2 * t); }
  function herm(t, z1, m0, m1) { var t2 = t * t, t3 = t2 * t; return z1 * (3 * t2 - 2 * t3) + m0 * (t3 - 2 * t2 + t) + m1 * (t3 - t2); }

  // ---------------------------------------------------------------- catalogue
  // A piece is defined in its own frame: it is entered at the middle of the
  // near edge of local tile (0, 0) heading "forward" (+f); +r is to the right
  // of travel, z is in zu above the entry height. Poses:
  //   entry: tile (0, 0), slope s0 (zu per tile), bank b0 (-1 left, 0, 1 right)
  //   exit:  the NEXT tile ex = [f, r], heading turned by `turn` quarter turns
  //          (-1 left, 1 right), height dz, slope s1, bank b1
  // pts: centreline samples {f, r, z, s (metres from the entry), unit tangent
  //      t*, up u*, right r* in metric (f, r, z) components}
  // tiles: [{f, r, z0, z1, zb, zt, segs}] local tiles the centreline crosses,
  //      with the height range of the rails there (zb..zt = element range).
  function finish(d, raw) {
    var n = raw.length - 1, pts = [], i, s = 0, l;
    // the exit heading in the piece's frame: on, a quarter turn to either side, or back (turn 2: the half loops)
    var hx = d.turn === 0 ? 1 : d.turn === 2 ? -1 : 0, hy = d.turn === 2 ? 0 : d.turn;
    for (i = 0; i <= n; i++) {
      var p = raw[i], tf, tr, tz;
      if (i === 0) { tf = 1; tr = 0; tz = d.s0 / ZT; }
      else if (i === n) { tf = hx; tr = hy; tz = d.s1 / ZT; }
      else { tf = (raw[i + 1][0] - raw[i - 1][0]) * TM; tr = (raw[i + 1][1] - raw[i - 1][1]) * TM; tz = (raw[i + 1][2] - raw[i - 1][2]) * ZM; }
      l = Math.sqrt(tf * tf + tr * tr + tz * tz); tf /= l; tr /= l; tz /= l;
      var hint = p.length > 4, hf = hint ? p[4] : 0, hr = hint ? p[5] : 0, hz = hint ? p[6] : 1;
      var dt = hf * tf + hr * tr + hz * tz, uf = hf - dt * tf, ur = hr - dt * tr, uz = hz - dt * tz;
      l = Math.sqrt(uf * uf + ur * ur + uz * uz) || 1; uf /= l; ur /= l; uz /= l;
      var rf = ur * tz - uz * tr, rr = uz * tf - uf * tz, rz = uf * tr - ur * tf;   // right = up x tangent
      var ro = p[3] || 0;
      if (ro) {
        var co = Math.cos(ro), si = Math.sin(ro), a = uf, b = ur, c = uz;
        uf = a * co + rf * si; ur = b * co + rr * si; uz = c * co + rz * si;
        rf = rf * co - a * si; rr = rr * co - b * si; rz = rz * co - c * si;
      }
      if (i > 0) {
        var q = raw[i - 1], df = (p[0] - q[0]) * TM, dr = (p[1] - q[1]) * TM, dzz = (p[2] - q[2]) * ZM;
        s += Math.sqrt(df * df + dr * dr + dzz * dzz);
      }
      pts.push({ f: p[0], r: p[1], z: p[2], s: s, tf: tf, tr: tr, tz: tz, uf: uf, ur: ur, uz: uz, rf: rf, rr: rr, rz: rz });
    }
    d.pts = pts;
    d.len = s;
    var tiles = [], map = {}, seg = [];
    for (i = 0; i < n; i++) {
      var pa = pts[i], pb = pts[i + 1];
      // (a piece that keeps to its lane occupies the row of tiles it is entered on, whatever its centreline does)
      var kf = Math.floor((pa.f + pb.f) / 2 + 1e-9), kr = d.lane ? 0 : Math.floor((pa.r + pb.r) / 2 + 0.5), key = kf + ',' + kr, t = map[key];
      if (!t) { t = map[key] = { f: kf, r: kr, z0: 1e9, z1: -1e9, segs: [], n: tiles.length }; tiles.push(t); }
      t.segs.push(i);
      t.z0 = Math.min(t.z0, pa.z, pb.z);
      t.z1 = Math.max(t.z1, pa.z, pb.z);
      seg.push(t.n);
    }
    for (i = 0; i < tiles.length; i++) {
      // (solid: the whole column from the entry height up is taken, nothing fits under the rails)
      tiles[i].zb = (d.solid ? Math.min(0, Math.floor(tiles[i].z0 + 1e-6)) : Math.floor(tiles[i].z0 + 1e-6)) - (d.under || 0);
      tiles[i].zt = Math.ceil(tiles[i].z1 - 1e-6) + CLEAR;
    }
    d.tiles = tiles;
    d.seg = seg;
  }
  function add(o) {
    var d = {
      id: o.id, group: o.group || 'straight', radius: o.radius || 0, side: o.side || 0,
      s0: o.s0 || 0, s1: o.s1 || 0, b0: o.b0 || 0, b1: o.b1 || 0, turn: o.turn || 0,
      ex: o.ex || [1, 0], dz: o.dz || 0, special: o.special || null, inv: o.inv || 0,
      cost: Math.round((o.cost || 1) * 100) / 100, chainable: !!o.chainable, helix: !!o.helix, under: o.under || 0,
      lane: !!o.lane, solid: !!o.solid, steep: !!o.steep, as: o.as || null,
    };
    d.feat = o.feat || featuresOf(d);
    var raw = o.raw;
    if (!raw) {
      var n = Math.max(8, Math.round(o.len * SUB));
      raw = [];
      for (var i = 0; i <= n; i++) raw.push(o.curve(i / n));
    }
    finish(d, raw);
    defs[d.id] = d;
    order.push(d);
    return d;
  }
  function flat(t) { return [t, 0, 0, 0]; }

  // ----------------------------------------------------------------- features
  // Track features (docs/fusion/PLAN.md contract "Track features"): every piece lists in `feat` the features
  // it needs; it can be built only when all of them are invented (G.research.hasFeature, true when the research
  // module does not know features) or come with the ride type. Always there: flat, gentle, turn, brakes,
  // station, water. A ride type brings the features its special pieces imply, and what those need first.
  var ALWAYS = { flat: 1, gentle: 1, turn: 1, brakes: 1, station: 1, water: 1 };
  var SPECIAL_FEAT = { station: 'station', brake: 'brakes', splash: 'water', photo: 'photo', rapids: 'rapids', fall: 'rapids',
    loop: 'loop', hloop: 'halfLoop', cork: 'cork', screw: 'cork', booster: 'booster' };
  var PIECE_FEAT = { brk: 'brakes', pho: 'photo', spl: 'water', rap: 'rapids', wfl: 'rapids', loop: 'loop', hlu: 'halfLoop', hld: 'halfLoop',
    cork: 'cork', scl: 'cork', scr: 'cork', bst: 'booster' };
  var NEEDS = { helix: ['slopedTurn'], steepTurn: ['steep'], loop: ['steep'], halfLoop: ['loop'], cork: ['loop'] };
  function featuresOf(d) {
    var f = [], sl = Math.max(Math.abs(d.s0), Math.abs(d.s1));
    if (d.special) f.push(SPECIAL_FEAT[d.special] || d.special);
    if (d.group === 'turn') {
      // a rising or falling quarter turn ('h') needs sloped turns; the banked one ('H'), with which helices are
      // built, the helix too; a quarter turn on steep track ('q') the steep turn
      f.push(d.steep ? 'steepTurn' : d.helix ? 'slopedTurn' : 'turn');
      if (d.helix && (d.b0 || d.b1)) f.push('helix');
    } else if (d.group === 'sbend') f.push('turn');
    if (sl >= STEEP) f.push('steep'); else if (sl && !d.special) f.push('gentle');
    if (d.b0 || d.b1) f.push('banked');
    if (!f.length) f.push('flat');
    return f;
  }
  function withNeeds(list, out) {
    for (var i = 0; i < list.length; i++) if (!out[list[i]]) { out[list[i]] = 1; if (NEEDS[list[i]]) withNeeds(NEEDS[list[i]], out); }
    return out;
  }
  // The features a ride type brings with it: {fid: 1}.
  var featCache = {};
  function typeFeatures(type) {
    var sp = (type.track && type.track.special) || [], key = sp.join(' '), c = featCache[type.id];
    if (c && c.key === key) return c.f;
    var list = [];
    sp.forEach(function (id) { if (PIECE_FEAT[id]) list.push(PIECE_FEAT[id]); });
    featCache[type.id] = { key: key, f: withNeeds(list, {}) };
    return featCache[type.id].f;
  }
  // Does researching feature fid gate anything? True when some tracked ride type may build a piece that needs
  // fid (by its track rules) without bringing fid itself. A feature that only comes with the types whose
  // speciality it is (loops, corkscrews in the current catalogue) would cost research time and unlock nothing.
  var gateCache = { n: -1, f: {} };
  function gates(fid) {
    var types = G.content.list('ride');
    if (gateCache.n !== types.length) gateCache = { n: types.length, f: {} };
    if (gateCache.f[fid] !== undefined) return gateCache.f[fid];
    var out = false;
    for (var i = 0; i < types.length && !out; i++) {
      var ty = types[i];
      if (ty.kind !== 'tracked' || !ty.track || typeFeatures(ty)[fid]) continue;
      for (var j = 0; j < order.length && !out; j++) if (order[j].feat.indexOf(fid) >= 0 && !allowed(ty, order[j], 0)) out = true;
    }
    gateCache.f[fid] = out;
    return out;
  }
  function invented(fid) { return !G.research || !G.research.hasFeature || !!G.research.hasFeature(fid); }
  // The first feature a piece needs that the type neither brings nor has been invented, or null.
  function missingFeature(type, def) {
    var own = typeFeatures(type);
    for (var i = 0; i < def.feat.length; i++) { var f = def.feat[i]; if (!ALWAYS[f] && !own[f] && !invented(f)) return f; }
    return null;
  }

  // Straights and slopes: 's' + entry slope + exit slope (D d 0 u U).
  var LIFT = { '00': 1, '0u': 1, uu: 1, uU: 1, UU: 1, Uu: 1, u0: 1 };
  ['00', '0u', 'uu', 'uU', 'UU', 'Uu', 'u0', '0d', 'dd', 'dD', 'DD', 'Dd', 'd0'].forEach(function (c) {
    var s0 = SLOPE[c[0]], s1 = SLOPE[c[1]];
    add({
      id: 's' + c, s0: s0, s1: s1, dz: (s0 + s1) / 2, len: 1, chainable: !!LIFT[c], cost: 1 + Math.abs(s0 + s1) * 0.04,
      curve: function (t) { return [t, 0, s0 * t + (s1 - s0) / 2 * t * t, 0]; },
    });
  });
  // Long slope transitions: 'L' + entry slope + exit slope. The same change of
  // slope spread over two tiles: half the curvature, so half the extra g at
  // the foot of a drop (and a softer crest).
  ['0u', 'u0', 'uU', 'Uu', '0d', 'd0', 'dD', 'Dd'].forEach(function (c) {
    var s0 = SLOPE[c[0]], s1 = SLOPE[c[1]];
    add({
      id: 'L' + c, s0: s0, s1: s1, dz: s0 + s1, ex: [2, 0], len: 2, chainable: !!LIFT[c], cost: 2 + Math.abs(s0 + s1) * 0.08,
      curve: function (t) { return [2 * t, 0, 2 * (s0 * t + (s1 - s0) / 2 * t * t), 0]; },
    });
  });
  // Bank transitions and banked straights: 'b' + entry bank + exit bank (l 0 r).
  ['0l', '0r', 'l0', 'r0', 'll', 'rr'].forEach(function (c) {
    var b0 = BVAL[c[0]], b1 = BVAL[c[1]];
    add({ id: 'b' + c, b0: b0, b1: b1, len: 1, cost: 1.15, curve: function (t) { return [t, 0, 0, BANK * (b0 + (b1 - b0) * sm(t))]; } });
  });
  // Banked gentle slopes: 'B' + slope (u d) + entry bank + exit bank, the six bank pieces again on a rise or
  // a fall of one land step per tile. And slope transitions that keep their bank: 'S' + bank (l r) + entry
  // slope + exit slope, between level and gentle. Together they lead a banked turn into a banked helix and
  // out of it. There is no banking on steep track.
  ['u', 'd'].forEach(function (v) {
    var sl = SLOPE[v];
    ['0l', '0r', 'l0', 'r0', 'll', 'rr'].forEach(function (c) {
      var b0 = BVAL[c[0]], b1 = BVAL[c[1]];
      add({ id: 'B' + v + c, s0: sl, s1: sl, dz: sl, b0: b0, b1: b1, len: 1, cost: 1.3, curve: function (t) { return [t, 0, sl * t, BANK * (b0 + (b1 - b0) * sm(t))]; } });
    });
  });
  ['l', 'r'].forEach(function (b) {
    var bv = BVAL[b];
    ['0u', 'u0', '0d', 'd0'].forEach(function (c) {
      var s0 = SLOPE[c[0]], s1 = SLOPE[c[1]];
      add({ id: 'S' + b + c, s0: s0, s1: s1, dz: (s0 + s1) / 2, b0: bv, b1: bv, len: 1, cost: 1.3, curve: function (t) { return [t, 0, s0 * t + (s1 - s0) / 2 * t * t, BANK * bv]; } });
    });
  });
  // Brakes on a slope: 'bk' + slope (u d U D). A ride type that has brakes ('brk') has these too (`as`).
  ['u', 'd', 'U', 'D'].forEach(function (v) {
    var sl = SLOPE[v];
    add({ id: 'bk' + v, special: 'brake', as: 'brk', s0: sl, s1: sl, dz: sl, len: 1, cost: 1.9 + Math.abs(sl) * 0.04, curve: function (t) { return [t, 0, sl * t, 0]; } });
  });
  // Quarter turns in three radii ('t'), banked ('T'), rising or falling
  // ('h': a helix quarter) and both ('H').
  [1, 2, 3].forEach(function (n) {
    [-1, 1].forEach(function (sg) {
      var side = sg < 0 ? 'l' : 'r', rho = n - 0.5, len = rho * Math.PI / 2, ex = [n - 1, sg * n];
      function arc(t, z, roll) { var a = t * Math.PI / 2; return [rho * Math.sin(a), sg * rho * (1 - Math.cos(a)), z, roll]; }
      add({ id: 't' + side + n, group: 'turn', radius: n, side: sg, turn: sg, ex: ex, len: len, cost: len * 1.1, curve: function (t) { return arc(t, 0, 0); } });
      if (n === 1) return;
      add({ id: 'T' + side + n, group: 'turn', radius: n, side: sg, turn: sg, ex: ex, len: len, b0: sg, b1: sg, cost: len * 1.2, curve: function (t) { return arc(t, 0, BANK * sg); } });
      ['u', 'd'].forEach(function (v) {
        var up = v === 'u' ? 1 : -1, rise = (n === 2 ? 4 : 8) * up, m = GENTLE * up * len;
        add({ id: 'h' + side + n + v, group: 'turn', helix: true, radius: n, side: sg, turn: sg, ex: ex, len: len, s0: GENTLE * up, s1: GENTLE * up, dz: rise, cost: len * 1.3,
          curve: function (t) { return arc(t, herm(t, rise, m, m), 0); } });
        add({ id: 'H' + side + n + v, group: 'turn', helix: true, radius: n, side: sg, turn: sg, ex: ex, len: len, s0: GENTLE * up, s1: GENTLE * up, dz: rise, b0: sg, b1: sg, cost: len * 1.4,
          curve: function (t) { return arc(t, herm(t, rise, m, m), BANK * sg); } });
      });
    });
  });
  // Steep quarter turns: 'q' + side + radius (2 3) + u / d. A quarter turn on the steep slope (6 zu per tile
  // at both ends), 14 zu up or down in radius 2 and 24 in radius 3. The track leans into the turn by itself
  // and is upright again at both ends, so it joins plain steep track. For timber and tubular steel (`steep`).
  var LEAN = 1.0, RAMP = 0.15;      // roll in the middle of a steep turn (radians); the share of its length over which it leans in and out
  [2, 3].forEach(function (n) {
    [-1, 1].forEach(function (sg) {
      ['u', 'd'].forEach(function (v) {
        var rho = n - 0.5, len = rho * Math.PI / 2, up = v === 'u' ? 1 : -1, rise = (n === 2 ? 14 : 24) * up, m = STEEP * up * len;
        add({ id: 'q' + (sg < 0 ? 'l' : 'r') + n + v, group: 'turn', steep: true, radius: n, side: sg, turn: sg, ex: [n - 1, sg * n], len: len,
          s0: STEEP * up, s1: STEEP * up, dz: rise, cost: len * 1.7,
          curve: function (t) { var a = t * Math.PI / 2, w = sm(Math.min(1, t / RAMP)) * sm(Math.min(1, (1 - t) / RAMP)); return [rho * Math.sin(a), sg * rho * (1 - Math.cos(a)), herm(t, rise, m, m), LEAN * sg * w]; } });
      });
    });
  });
  // S-bends: three tiles forward, one tile sideways.
  [-1, 1].forEach(function (sg) {
    add({ id: 'x' + (sg < 0 ? 'l' : 'r'), group: 'sbend', side: sg, ex: [3, sg], len: 3.2, cost: 3.5, curve: function (t) { return [3 * t, sg * sm(t), 0, 0]; } });
  });
  add({ id: 'stn', special: 'station', len: 1, cost: 1.8, curve: flat });
  add({ id: 'brk', special: 'brake', len: 1, cost: 1.7, curve: flat });
  add({ id: 'spl', special: 'splash', len: 1, cost: 1.6, curve: flat });
  // Photo point: a level straight with a camera on a post beside it. A train that passes is photographed
  // (event 'ridePhoto', 47-trains.js); what becomes of the picture is not the track's business.
  add({ id: 'pho', special: 'photo', len: 1, cost: 2.6, curve: flat });
  // Booster: a level straight with a row of drive tyres between the rails that push a train up to the speed
  // the operator set (ride.op.boosterSpeed, 47-trains.js). From Lift Hill Tycoon (A9).
  add({ id: 'bst', special: 'booster', len: 1, cost: 2.4, curve: flat });
  // White water, for rides that float (47-trains.js): rapids, where the water runs faster and comes over the
  // side, and a waterfall, a curtain of water that falls across the channel from a beam above it.
  add({ id: 'rap', special: 'rapids', len: 1, cost: 1.9, curve: flat });
  add({ id: 'wfl', special: 'fall', len: 1, cost: 3.4, curve: flat });
  // Vertical loop: a teardrop (tight at the top, wide at the bottom) in the
  // plane of travel.
  (function () {
    var N = 240, ks = [], sum = 0, i, a = 0, x = 0, z = 0, zmax = 0, xmin = 0, xmax = 0, P = [[0, 0, 0]];
    for (i = 0; i < N; i++) { ks.push(1 + 2.2 * Math.pow(Math.sin(Math.PI * (i + 0.5) / N), 2)); sum += ks[i]; }
    for (i = 0; i < N; i++) {
      var da = ks[i] / sum * 2 * Math.PI;
      a += da / 2; x += Math.cos(a); z += Math.sin(a); a += da / 2;
      P.push([x, z, a]);
      zmax = Math.max(zmax, z); xmin = Math.min(xmin, x); xmax = Math.max(xmax, x);
    }
    var H = 14, k = H * ZM / zmax, width = (xmax - xmin) * k, delta = P[N][0] * k;
    var L = Math.ceil((width + 0.4) / TM), lead = (L * TM - delta) / 2, raw = [], nl = Math.max(2, Math.round(lead / 0.5));
    for (i = 0; i < nl; i++) raw.push([lead * i / nl / TM, 0, 0, 0, 0, 0, 1]);
    for (i = 0; i <= N; i += 3) {
      var q = P[i];
      raw.push([(lead + q[0] * k) / TM, 0, i === N ? 0 : q[1] * k / ZM, 0, -Math.sin(q[2]), 0, Math.cos(q[2])]);
    }
    for (i = 1; i <= nl; i++) raw.push([(lead + delta + lead * i / nl) / TM, 0, 0, 0, 0, 0, 1]);
    raw[raw.length - 1][0] = L;
    add({ id: 'loop', special: 'loop', inv: 1, ex: [L, 0], raw: raw, cost: 11 });
  })();
  // Half loops ('hlu' up, 'hld' down; special 'hloop'). Up: the first half of the vertical loop, and once the
  // track has leant back past the vertical the train rolls about its own axis, so that it comes out of the top the
  // right way up, heading back the way it came, 14 zu higher and exactly above where it went in (exit tile:
  // the one before the piece, a level up). Down is the same track run the other way: roll over, then dive
  // through the half loop. They turn a layout round in three tiles; up needs some 62 km/h to get over.
  (function () {
    var N = 240, ks = [], sum = 0, i, a = 0, x = 0, z = 0, zmax = 0, P = [[0, 0, 0]];
    for (i = 0; i < N; i++) { ks.push(1 + 2.2 * Math.pow(Math.sin(Math.PI * (i + 0.5) / N), 2)); sum += ks[i]; }
    for (i = 0; i < N; i++) {
      var da = ks[i] / sum * 2 * Math.PI;
      a += da / 2; x += Math.cos(a); z += Math.sin(a); a += da / 2;
      P.push([x, z, a]);
      zmax = Math.max(zmax, z);
    }
    var H = 14, k = H * ZM / zmax, lead = 2, top = lead + P[N / 2][0] * k, path = [], nl = 4, nr = Math.max(8, Math.round(top / 0.5));
    // the centreline in metres with the angle of climb: lead-in, half the loop, the level run back over the top
    for (i = 0; i < nl; i++) path.push([lead * i / nl, 0, 0]);
    for (i = 0; i <= N / 2; i += 3) path.push([lead + P[i][0] * k, i === N / 2 ? H * ZM : P[i][1] * k, i === N / 2 ? Math.PI : P[i][2]]);
    for (i = 1; i <= nr; i++) path.push([top * (1 - i / nr), H * ZM, Math.PI]);
    // the roll: from a little past the vertical to the end, by distance (earlier pulls to the side at speed, later
    // leaves the riders hanging over the top: measured, 0.65 pi keeps both under 1 g up to 64 km/h)
    var from = 0, dist = [0], total;
    for (i = 1; i < path.length; i++) dist.push(dist[i - 1] + Math.sqrt(Math.pow(path[i][0] - path[i - 1][0], 2) + Math.pow(path[i][1] - path[i - 1][1], 2)));
    while (path[from][2] < Math.PI * 0.65) from++;
    total = dist[path.length - 1] - dist[from];
    var up = [];
    for (i = 0; i < path.length; i++) {
      var q = path[i], ph = i <= from ? 0 : Math.PI * sm((dist[i] - dist[from]) / total), co = Math.cos(ph), si = Math.sin(ph);
      up.push([q[0] / TM, 0, q[1] / ZM, 0, -Math.sin(q[2]) * co, si, Math.cos(q[2]) * co]);
    }
    up[up.length - 1] = [0, 0, H, 0, 0, 0, 1];
    add({ id: 'hlu', special: 'hloop', inv: 1, turn: 2, ex: [-1, 0], dz: H, raw: up, cost: 9 });
    // the same track from the other end: start at the top, entry at the origin
    var down = [];
    for (i = up.length - 1; i >= 0; i--) down.push([up[i][0], 0, up[i][2] - H, 0, up[i][4], up[i][5], up[i][6]]);
    down[0] = [0, 0, 0, 0, 0, 0, 1];
    down[down.length - 1] = [0, 0, -H, 0, 0, 0, 1];
    add({ id: 'hld', special: 'hloop', inv: 1, turn: 2, ex: [-1, 0], dz: -H, raw: down, cost: 9 });
  })();
  // In-line twist (id 'cork': it was the game's first "corkscrew", and rides in old saves have it under that
  // name): a full roll about the riders' own axis over three tiles; the centreline stays almost straight.
  // It needs room below for the inverted cars (`under`).
  add({
    id: 'cork', special: 'cork', inv: 1, ex: [3, 0], len: 3, cost: 9, under: 2,
    curve: function (t) {
      var e = t < 0.2 ? t * t / 0.32 : t > 0.8 ? 1 - (1 - t) * (1 - t) / 0.32 : (t - 0.1) / 0.8, a = 2 * Math.PI * e;
      return [3 * t, -0.04 * Math.sin(a), 0.2 * (1 - Math.cos(a)), a];
    },
  });

  // Corkscrew ('scl' to the left, 'scr' to the right): one turn of a helix, 3 m in radius. Its axis lies
  // level, 3 m above the entry height and at an angle to the direction of travel, so that the track leaves
  // the bottom of the helix exactly along +f, winds once round and arrives at the bottom again, along +f,
  // five tiles on and three tiles to the side: nothing has to ease in or out, the track never swerves, and
  // the riders' heads point towards the axis all the way (level at both ends, upside down at the top). Like a
  // real one it is stretched where the train is fast and wound tight where it is slow: the pitch (metres
  // along the axis per radian) is SCREW_P + SCREW_D at the two ends and SCREW_P - SCREW_D at the top. That
  // keeps the g sane over a wide band: at 50 km/h about 2.7 g on the way in and a light push into the seat
  // at the top, at 65 km/h 3.9 g; under some 45 km/h a train hangs in its harness there or does not get
  // over. A tight helix straight ahead would need a swerve at either end and pull twice that.
  // Nothing fits inside (solid): the cars hang into the helix.
  var SCREW_V = 16;      // the speed (m/s) the corkscrew is banked for
  [-1, 1].forEach(function (sg) {
    var F = 5, S = 3, RAD = 3, N = 72, raw = [], th = Math.atan2(S, F);
    var mid = Math.sqrt(F * F + S * S) * TM / (2 * Math.PI), dp = RAD / Math.tan(th) - mid;      // SCREW_P, SCREW_D
    var ax = Math.cos(th), ay = Math.sin(th) * sg, nx = Math.sin(th), ny = -Math.cos(th) * sg;    // the axis, and the side the track swings to first (f, r)
    function at(a) { var si = Math.sin(a), l = mid * a + dp * si; return [ax * l + nx * RAD * si, ay * l + ny * RAD * si, RAD * (1 - Math.cos(a))]; }      // metres
    for (var i = 0; i <= N; i++) {
      // "Up" is where the riders are pressed at SCREW_V: the turn of the track at their speed there, and gravity across it.
      var a = 2 * Math.PI * i / N, h = 1e-3, p = at(a), q0 = at(a - h), q1 = at(a + h), tg = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]], up = [0, 0, 0], k;
      var ds = Math.sqrt(tg[0] * tg[0] + tg[1] * tg[1] + tg[2] * tg[2]) / 2, v2 = SCREW_V * SCREW_V - 2 * 9.81 * p[2];
      for (k = 0; k < 3; k++) tg[k] /= 2 * ds;
      for (k = 0; k < 3; k++) up[k] = v2 * (q1[k] - 2 * p[k] + q0[k]) / (ds * ds) + 9.81 * ((k === 2 ? 1 : 0) - tg[2] * tg[k]);
      raw.push([p[0] / TM, p[1] / TM, p[2] / ZM, 0, up[0], up[1], up[2]]);
    }
    raw[N] = [F, S * sg, 0, 0, 0, 0, 1];
    var d = add({ id: sg < 0 ? 'scl' : 'scr', special: 'screw', side: sg, inv: 1, ex: [F, S * sg], raw: raw, cost: 16, solid: true });
    // for the drawing of its frames: the helix (m), and the samples where the track is at one side, at the top, at the other side
    d.screw = { rad: RAD, nx: nx, ny: ny, at: [N / 4, N / 2, 3 * N / 4] };
  });

  // -------------------------------------------------------------------- poses
  // A pose {x, y, z, d}: the tile the track enters next, the height of the
  // rails at the edge it is entered through, and the heading (0..3).
  function tileOf(pose, lf, lr) {
    var d = pose.d, e = (d + 1) & 3;
    return { x: pose.x + lf * DX[d] + lr * DX[e], y: pose.y + lf * DY[d] + lr * DY[e] };
  }
  function exitPose(pose, def) {
    var t = tileOf(pose, def.ex[0], def.ex[1]);
    return { x: t.x, y: t.y, z: pose.z + def.dz, d: (pose.d + def.turn) & 3 };
  }
  function entryPose(exit, def) {
    var d = (exit.d - def.turn) & 3, e = (d + 1) & 3;
    return { x: exit.x - def.ex[0] * DX[d] - def.ex[1] * DX[e], y: exit.y - def.ex[0] * DY[d] - def.ex[1] * DY[e], z: exit.z - def.dz, d: d };
  }
  function wx(pose, f, r) { var d = pose.d; return pose.x + 0.5 + (f - 0.5) * DX[d] + r * DX[(d + 1) & 3]; }
  function wy(pose, f, r) { var d = pose.d; return pose.y + 0.5 + (f - 0.5) * DY[d] + r * DY[(d + 1) & 3]; }
  function samePose(a, b) { return a.x === b.x && a.y === b.y && a.z === b.z && a.d === b.d; }

  // ------------------------------------------------------------------- layout
  // Everything derived from ride.tk.ps, rebuilt when tk.v changes:
  //   P[i]   placed pieces {i, def, x, y, z, d, k, fl, s0, s1 (metres), a (first sample)}
  //   n, L   number of samples, length in metres
  //   X Y Z S, TX TY TZ, UX UY UZ, RX RY RZ   world samples (tiles, zu, metres; unit vectors in metric space)
  //   KU KR  curvature (1/m) along the car's up and right axes
  //   PI     piece index of the segment starting at a sample; EZ: element base height there
  //   stn    {a, b (piece range), s0, s1} first station run; stations: number of runs
  //   holds  [{s, s0, kind}] hold points (ends of station / brake / chain runs)
  function layout(ride) {
    var tk = ride.tk, ps = tk.ps, pose = { x: tk.o.x, y: tk.o.y, z: tk.o.z, d: tk.o.d };
    var P = [], byK = {}, n = 1, i, j, len = 0, inv = 0;
    for (i = 0; i < ps.length; i++) {
      var def = defs[ps[i].p];
      var pp = { i: i, def: def, x: pose.x, y: pose.y, z: pose.z, d: pose.d, k: ps[i].k, fl: ps[i].f | 0, s0: len, s1: len + def.len, a: n - 1 };
      P.push(pp);
      byK[pp.k] = pp;
      pose = exitPose(pose, def);
      n += def.pts.length - 1;
      len += def.len;
      inv += def.inv;
    }
    var rt = { v: tk.v, P: P, byK: byK, end: pose, n: n, L: len, inv: inv, closed: !!tk.closed, stn: null, stations: 0, holds: [], UG: null };
    // photo points: where along the track the camera looks (the middle of the piece), and which piece it is
    rt.photos = [];
    for (i = 0; i < P.length; i++) if (P[i].def.special === 'photo') rt.photos.push({ s: (P[i].s0 + P[i].s1) / 2, i: i });
    var F = Float64Array, X = rt.X = new F(n), Y = rt.Y = new F(n), Z = rt.Z = new F(n), S = rt.S = new F(n);
    var TX = rt.TX = new F(n), TY = rt.TY = new F(n), TZ = rt.TZ = new F(n), UX = rt.UX = new F(n), UY = rt.UY = new F(n), UZ = rt.UZ = new F(n);
    var RX = rt.RX = new F(n), RY = rt.RY = new F(n), RZ = rt.RZ = new F(n);
    rt.KU = new F(n); rt.KR = new F(n);
    var PI = rt.PI = new Int32Array(n), EZ = rt.EZ = new F(n), idx = 0;
    for (i = 0; i < P.length; i++) {
      pp = P[i];
      var d = pp.d, e = (d + 1) & 3, fx = DX[d], fy = DY[d], rx = DX[e], ry = DY[e], pts = pp.def.pts;
      // which of its tiles lie in a cutting or a tunnel (null: none, the usual case)
      pp.ug = null;
      for (j = 0; j < pp.def.tiles.length; j++) {
        var cl = landClass(pp.def, j, pp);
        if (!cl) continue;
        if (!pp.ug) { pp.ug = []; for (var q = 0; q < pp.def.tiles.length; q++) pp.ug.push(0); }
        pp.ug[j] = cl;
        if (!rt.UG) rt.UG = new Uint8Array(n);
      }
      for (j = i === 0 ? 0 : 1; j < pts.length; j++) {
        var p = pts[j];
        X[idx] = pp.x + 0.5 + (p.f - 0.5) * fx + p.r * rx;
        Y[idx] = pp.y + 0.5 + (p.f - 0.5) * fy + p.r * ry;
        Z[idx] = pp.z + p.z;
        S[idx] = pp.s0 + p.s;
        TX[idx] = p.tf * fx + p.tr * rx; TY[idx] = p.tf * fy + p.tr * ry; TZ[idx] = p.tz;
        UX[idx] = p.uf * fx + p.ur * rx; UY[idx] = p.uf * fy + p.ur * ry; UZ[idx] = p.uz;
        RX[idx] = p.rf * fx + p.rr * rx; RY[idx] = p.rf * fy + p.rr * ry; RZ[idx] = p.rz;
        if (j < pts.length - 1) { PI[idx] = i; EZ[idx] = pp.z + pp.def.tiles[pp.def.seg[j]].zb; }
        else { PI[idx] = i + 1 < P.length ? i + 1 : (tk.closed ? 0 : i); EZ[idx] = i + 1 < P.length ? P[i + 1].z + P[i + 1].def.tiles[0].zb : pp.z + pp.def.tiles[pp.def.seg[j - 1]].zb; }
        idx++;
      }
    }
    // The land class of the segment that starts at each sample (the last sample: that of the segment it ends).
    if (rt.UG) {
      for (idx = 0; idx < n - 1; idx++) { var pq = P[PI[idx]]; if (pq.ug) rt.UG[idx] = pq.ug[pq.def.seg[idx - pq.a]]; }
      rt.UG[n - 1] = tk.closed ? rt.UG[0] : rt.UG[n - 2];
    }
    // Curvature: change of the tangent over about three metres, projected on
    // the car's own axes (felt as vertical and lateral g).
    var w = 3, m = n - 1;
    for (i = 0; i < n && m > 2 * w; i++) {
      var ia = i - w, ib = i + w, ds;
      if (tk.closed) { ia = ((ia % m) + m) % m; ib = ib % m; ds = S[ib] - S[ia]; if (ds <= 0) ds += len; }
      else { ia = Math.max(0, ia); ib = Math.min(m, ib); ds = S[ib] - S[ia]; }
      var kx = (TX[ib] - TX[ia]) / ds, ky = (TY[ib] - TY[ia]) / ds, kz = (TZ[ib] - TZ[ia]) / ds;
      rt.KU[i] = kx * UX[i] + ky * UY[i] + kz * UZ[i];
      rt.KR[i] = kx * RX[i] + ky * RY[i] + kz * RZ[i];
    }
    // Station runs and hold points.
    var kindOf = function (q) { return q.def.special === 'station' ? 'station' : q.def.special === 'brake' ? 'brake' : (q.fl & CHAIN) ? 'chain' : null; };
    for (i = 0; i < P.length; i++) {
      var kd = kindOf(P[i]);
      if (!kd) continue;
      j = i;
      while (j + 1 < P.length && kindOf(P[j + 1]) === kd) j++;
      if (kd === 'station') {
        rt.stations++;
        if (!rt.stn) rt.stn = { a: i, b: j + 1, s0: P[i].s0, s1: P[j].s1, x: P[i].x, y: P[i].y, z: P[i].z, d: P[i].d };
      }
      rt.holds.push({ s: P[j].s1 - 0.25, s0: P[i].s0, kind: kd, a: i, b: j + 1 });
      i = j;
    }
    return rt;
  }
  function rtOf(ride) {
    var rt = rts[ride.id];
    if (!rt || rt.v !== ride.tk.v) rt = rts[ride.id] = layout(ride);
    return rt;
  }
  /** Index i of the sample segment containing position s (metres): S[i] <= s < S[i + 1]. */
  function segAt(rt, s) {
    var S = rt.S, lo = 0, hi = rt.n - 2;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (S[mid] <= s) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  // -------------------------------------------------------------------- rules
  /** Why a ride type may not use a piece (error key) or null. */
  function allowed(type, def, fl) {
    var k = type.track || {};
    // (a type lists the special pieces it has by id, or by kind where a kind has several pieces: 'screw')
    if (def.special && def.special !== 'station' && (k.special || []).indexOf(def.as || def.id) < 0 && (k.special || []).indexOf(def.special) < 0) return 'track.err.special';
    if (Math.max(Math.abs(def.s0), Math.abs(def.s1)) > (k.slope || 0)) return (k.slope || 0) < GENTLE ? 'track.err.noSlope' : 'track.err.slope';
    if ((def.b0 || def.b1) && !k.bank) return 'track.err.bank';
    if (def.group === 'turn' && (k.radii || [2, 3]).indexOf(def.radius) < 0) return 'track.err.radius';
    if (def.helix && !k.helix) return 'track.err.special';
    if (def.steep && type.family !== 'steel' && type.family !== 'wood') return 'track.err.special';      // steep turns: timber and tubular steel
    if (def.group === 'sbend' && !k.sbend) return 'track.err.special';
    if (fl & CHAIN) {
      if (!k.chain) return 'track.err.chain';
      if (!def.chainable) return 'track.err.chainHere';
    }
    return null;
  }
  // Why a piece cannot be built yet (it needs a feature not yet invented: track.why.research), or null.
  function researchError(type, def) { return missingFeature(type, def) ? 'track.why.research' : null; }
  // A layout whose pieces all have their features (built-in or saved designs; borrowed ones too).
  function usable(type, list) {
    for (var i = 0; i < list.length; i++) if (missingFeature(type, defs[list[i].p])) return false;
    return true;
  }
  // How tile i of a piece at a pose lies to the land: OPEN on or above it; CUT below the surface but open to
  // the sky (a cutting); TUNNEL when the whole element, clearance included, is below the lowest corner of the
  // tile. Track cannot change it afterwards: the map refuses to move land that track rests in or lies under.
  function landClass(def, i, pose) {
    var lt = def.tiles[i], t = tileOf(pose, lt.f, lt.r);
    if (!M.inBounds(t.x, t.y) || pose.z + lt.z0 >= M.maxZ(t.x, t.y)) return OPEN;
    if (pose.z + lt.zt <= M.minZ(t.x, t.y)) return TUNNEL;
    for (var k = 0; k < lt.segs.length; k++) {
      var a = def.pts[lt.segs[k]], b = def.pts[lt.segs[k] + 1], mf = (a.f + b.f) / 2, mr = (a.r + b.r) / 2;
      if (pose.z + (a.z + b.z) / 2 < M.surfaceZ(wx(pose, mf, mr), wy(pose, mf, mr)) - 0.3) return CUT;
    }
    return OPEN;
  }
  function priceOf(type, def, fl, sup) {
    return Math.round(type.pieceCost * def.cost * ((fl & CHAIN) ? 1.5 : 1) / 10) * 10 + sup * type.supCost;
  }
  // Validate one piece at a pose. occ: tiles claimed by earlier pieces of the
  // same (not yet built) design.
  // Below the surface a piece runs in a cutting or a tunnel (landClass); opts.noDig keeps it above ground.
  // -> {ok, cost, tiles: [{x, y, z, top, n, ug}], sup (zu of support and digging paid for), ug: deepest class}
  function checkAt(type, def, pose, fl, opts, occ) {
    var e = allowed(type, def, fl) || (opts.free ? null : researchError(type, def));
    if (e) return G.fail(e);
    // a scenario may allow only certain coaster types to be built (rule coasterTypes: [type ids])
    var only = !opts.free && type.category === 'coaster' && G.scenarios && G.scenarios.rule ? G.scenarios.rule('coasterTypes') : null;
    if (only && only.indexOf(type.id) < 0) return G.fail('scn.err.coasterTypes');
    var tiles = [], sup = 0, lim = type.maxHeight || 40, deepest = OPEN, k;
    var cap = !opts.free && G.scenarios && G.scenarios.rule ? G.scenarios.rule('maxHeight') : 0;       // a scenario's height limit: the top of the piece above the ground
    for (var i = 0; i < def.tiles.length; i++) {
      var lt = def.tiles[i], t = tileOf(pose, lt.f, lt.r), x = t.x, y = t.y;
      if (!M.inBounds(x, y)) return G.fail('err.offMap', null, { x: x, y: y });
      var z0 = pose.z + lt.zb, z1 = pose.z + lt.zt, gz = M.minZ(x, y), cl = landClass(def, i, pose);
      if (z1 - CLEAR - gz > lim) return G.fail('track.err.height', { n: Math.round(lim * ZM) }, { x: x, y: y });
      if (cap && z1 - gz > cap) return G.fail('scn.err.maxHeight', { n: Math.round(cap * ZM) }, { x: x, y: y });
      if (cl && opts.noDig) return G.fail('err.terrainInWay', null, { x: x, y: y });
      if (cl && def.special === 'station') return G.fail('track.err.stationBelow', null, { x: x, y: y });
      if (cl !== TUNNEL && def.under && z0 < M.maxZ(x, y)) return G.fail('track.err.under', { n: Math.round(def.under * ZM * 10) / 10 }, { x: x, y: y });
      var r = M.checkFree(x, y, z0, z1, cl === TUNNEL ? { t: 'track', underground: true, ignoreOwnership: !!opts.ignoreOwnership }
        : { t: 'track', ignoreTerrain: true, ignoreOwnership: !!opts.ignoreOwnership });
      if (!r.ok) { r.x = x; r.y = y; return r; }
      if (occ) {
        var key = x + ',' + y, l = occ[key] || (occ[key] = []);
        for (k = 0; k < l.length; k++) if (l[k][0] < z1 && l[k][1] > z0) return G.fail('err.obstructed', null, { x: x, y: y });
        l.push([z0, z1]);
      }
      // supports from the lowest corner up to the rails; a cutting by its depth, a tunnel at a flat rate
      sup += cl === TUNNEL ? BORE : cl === CUT ? Math.max(1, Math.ceil(M.maxZ(x, y) - pose.z - lt.z0)) : Math.max(0, z0 - gz);
      if (cl > deepest) deepest = cl;
      tiles.push({ x: x, y: y, z: z0, top: z1, n: i, ug: cl });
    }
    return G.ok(priceOf(type, def, fl, sup), { tiles: tiles, sup: sup, ug: deepest });
  }
  function placeEls(ride, k, tiles) {
    for (var i = 0; i < tiles.length; i++) M.addElement(tiles[i].x, tiles[i].y, { t: 'track', z: tiles[i].z, top: tiles[i].top, id: ride.id, k: k, n: tiles[i].n });
  }
  function removeEls(ride, pp) {
    for (var i = 0; i < pp.def.tiles.length; i++) {
      var t = tileOf(pp, pp.def.tiles[i].f, pp.def.tiles[i].r);
      var el = M.findElement(t.x, t.y, function (e) { return e.t === 'track' && e.id === ride.id && e.k === pp.k; });
      if (el) M.removeElement(t.x, t.y, el);
    }
  }
  // The ride's rectangle bounds the station (camera, scenery radius).
  function bounds(ride) {
    var rt = rtOf(ride), a = rt.stn ? rt.stn.a : 0, b = rt.stn ? rt.stn.b : Math.min(1, rt.P.length);
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (var i = a; i < b; i++) { x0 = Math.min(x0, rt.P[i].x); y0 = Math.min(y0, rt.P[i].y); x1 = Math.max(x1, rt.P[i].x); y1 = Math.max(y1, rt.P[i].y); }
    if (b > a) { ride.x = x0; ride.y = y0; ride.w = x1 - x0 + 1; ride.h = y1 - y0 + 1; ride.z = rt.P[a].z; ride.dir = rt.P[a].d; }
  }
  // Tiles a footpath at height z cannot cross because this ride's own track runs there at that level, and
  // from them the tiles that the track shuts in: `out` holds every tile of the layout's box (one tile wider
  // all round) that can be walked to from outside it. Other things on the map are not looked at: scenery
  // and paths can be cleared, the ride's own circuit cannot. Kept with the layout, per height.
  var PATH_H = 4;                  // head room a footpath needs (zu)
  function outside(rt, z) {
    var cache = rt.out || (rt.out = {});
    if (cache[z]) return cache[z];
    var blocked = {}, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, i, k;
    for (i = 0; i < rt.P.length; i++) {
      var pp = rt.P[i];
      for (k = 0; k < pp.def.tiles.length; k++) {
        var lt = pp.def.tiles[k], t = tileOf(pp, lt.f, lt.r);
        x0 = Math.min(x0, t.x); y0 = Math.min(y0, t.y); x1 = Math.max(x1, t.x); y1 = Math.max(y1, t.y);
        if (pp.z + lt.zb < z + PATH_H && pp.z + lt.zt > z) blocked[t.x + ',' + t.y] = 1;
      }
    }
    x0--; y0--; x1++; y1++;
    var out = {}, stack = [[x0, y0]];
    out[x0 + ',' + y0] = 1;
    while (stack.length) {
      var c = stack.pop();
      for (k = 0; k < 4; k++) {
        var nx = c[0] + DX[k], ny = c[1] + DY[k], key = nx + ',' + ny;
        if (nx < x0 || ny < y0 || nx > x1 || ny > y1 || out[key] || blocked[key]) continue;
        out[key] = 1;
        stack.push([nx, ny]);
      }
    }
    return (cache[z] = out);
  }
  // Both sides of every station piece. A spot that the ride's own track shuts in (the inside of a circuit
  // that lies on the level of the station: no footpath gets there without a bridge) carries `inside: true`
  // and comes after the others, so whoever takes the first spot that will do takes one that can be reached.
  function hutSpots(ride) {
    var rt = rtOf(ride), out = [], ins = [];
    for (var i = 0; i < rt.P.length; i++) {
      var pp = rt.P[i];
      if (pp.def.special !== 'station') continue;
      var free = outside(rt, pp.z);
      for (var side = 1; side >= -1; side -= 2) {
        var e = (pp.d + (side > 0 ? 1 : 3)) & 3, sp = { x: pp.x + DX[e], y: pp.y + DY[e], dir: e, z: pp.z, piece: i, side: side };
        if (free[sp.x + ',' + sp.y]) out.push(sp); else { sp.inside = true; ins.push(sp); }
      }
    }
    return out.concat(ins);
  }
  // After an edit: new layout, bounds, huts that lost their platform, stale measurements, parked trains.
  function changed(ride) {
    var tk = ride.tk;
    tk.v++;
    tk.meas = null; tk.m = null; tk.fail = null;
    ride.tested = false;
    if (G.trains) G.trains.reset(ride, true);
    bounds(ride);
    ride.photo = rtOf(ride).photos.length;        // how many cameras the ride has (for whoever sells the pictures)
    var spots = hutSpots(ride);
    // (the huts of every station: one that lost its platform goes, and so does a second one of its
    // role at what has become one station)
    ['entrance', 'exit'].forEach(function (role) {
      var seen = {};
      R.platforms(ride).forEach(function (q) {
        var h = q[role], ok = false;
        if (!h) return;
        for (var i = 0; i < spots.length && !ok; i++) ok = spots[i].x === h.x && spots[i].y === h.y && spots[i].dir === h.dir && spots[i].z === h.z;
        var st = ok ? R.stationOf(ride, h) : -1;
        if (ok && !seen[st]) { seen[st] = 1; return; }
        if (q === ride && !ok) R.removeHut({ id: ride.id, role: role }); else R.removeHut({ id: ride.id, role: role, x: h.x, y: h.y });
      });
    });
    R.computeRatings(ride);
    R.touch(ride);
  }
  // A closed circuit starts with its (first) station.
  function normalise(ride) {
    var ps = ride.tk.ps, n = ps.length, i, first = -1;
    for (i = 0; i < n; i++) if (ps[i].p === 'stn' && ps[(i + n - 1) % n].p !== 'stn') { first = i; break; }
    if (first > 0) rotate(ride, first);
  }
  // Make piece `first` the first of a closed circuit.
  function rotate(ride, first) {
    var tk = ride.tk, rt = layout(ride), pp = rt.P[first];
    tk.o = { x: pp.x, y: pp.y, z: pp.z, d: pp.d };
    tk.ps = tk.ps.slice(first).concat(tk.ps.slice(0, first));
    tk.v++;
  }
  // Where the huts of a design go: [{role, x, y, z, dir}] (design.entrance / exit: [piece index, side]).
  function designHuts(ds, list, start) {
    var out = [], pose = start, at = [], i;
    for (i = 0; i < list.length; i++) { at.push(pose); pose = exitPose(pose, defs[list[i].p]); }
    ['entrance', 'exit'].forEach(function (role) {
      if (ds[role] === null) return;                 // a saved layout that has no room for this hut
      var want = ds[role] || [0, role === 'entrance' ? 1 : -1], pp = at[want[0]];
      if (!pp || defs[list[want[0]].p].special !== 'station') return;
      var e = (pp.d + (want[1] > 0 ? 1 : 3)) & 3;
      out.push({ role: role, x: pp.x + DX[e], y: pp.y + DY[e], z: pp.z, dir: e });
    });
    // the huts of further stations (design.more: [[0 entrance | 1 exit, station piece, side], ...])
    (ds.more || []).forEach(function (m) {
      var pp = at[m[1]];
      if (!pp || defs[list[m[1]].p].special !== 'station') return;
      var e = (pp.d + (m[2] > 0 ? 1 : 3)) & 3;
      out.push({ role: m[0] ? 'exit' : 'entrance', x: pp.x + DX[e], y: pp.y + DY[e], z: pp.z, dir: e });
    });
    return out;
  }
  function cleanMore(v, list) {
    var out = [];
    if (v && typeof v.length === 'number') for (var i = 0; i < v.length && out.length < 16; i++) {
      var m = v[i], h = m && m.length === 3 ? cleanHut([m[1], m[2]], list) : undefined;
      if (h) out.push([m[0] ? 1 : 0, h[0], h[1]]);
    }
    return out;
  }
  function joins(a, b) { return a.s1 !== b.s0 ? 'track.err.slopeJoin' : a.b1 !== b.b0 ? 'track.err.bankJoin' : null; }
  // A piece record: {p: piece id, f: flags, k: key, c: cents paid, u: the ride's
  // customer count when it was built (left out while that is 0)}.
  function record(ride, p, f, c) {
    var rec = { p: p, f: f, k: ride.tk.nk++, c: c };
    if (ride.st.cust > 0) rec.u = ride.st.cust;
    return rec;
  }
  // Share of its price that removing a piece pays back: all of it while no
  // guest has ridden since it was built (a mistake costs nothing), else the
  // ride's own depreciation (R.refund).
  function refundShare(ride, rec) {
    if (ride.st.cust === (rec.u || 0) || ride.cost <= 0) return 1;
    return R.refund(ride) / ride.cost;
  }
  function tracked(a) { var ride = R.get(a.id); return ride && ride.tk ? ride : null; }
  function editable(ride) {
    if (!ride) return G.fail('ride.err.noRide');
    if (ride.status !== 'closed') return G.fail('track.err.mustClose');
    return null;
  }

  var T = G.track = {
    CLEAR: CLEAR, BANK: BANK, GENTLE: GENTLE, STEEP: STEEP, LEVELS: LEVELS, CHAIN: CHAIN, OPEN: OPEN, CUT: CUT, TUNNEL: TUNNEL,
    /** How tile i of a piece at a pose lies to the land: T.OPEN, T.CUT (a cutting) or T.TUNNEL. */
    landClass: landClass,
    /** Piece catalogue. */
    piece: function (id) { return defs[id] || null; },
    pieces: function () { return order; },
    exitPose: exitPose, entryPose: entryPose, tileOf: tileOf, worldX: wx, worldY: wy,
    /** Why a ride type may not use a piece (error key: its track rules, then track.why.research) or null. */
    allowed: function (type, def, fl) { return allowed(type, def, fl) || researchError(type, def); },
    checkAt: checkAt, priceOf: priceOf,
    /** Feature ids that are always there; the features a piece needs: T.piece(id).feat. */
    ALWAYS_FEATURES: Object.keys(ALWAYS),
    /** The features a ride type brings with it (its special pieces and what they need first): {fid: 1}. */
    typeFeatures: typeFeatures,
    /** Does feature fid gate a piece for some ride type that does not bring it? (Else research skips it.) */
    gates: gates,
    /** Can a ride of this type build this piece as far as research goes? The missing feature id, or null. */
    missingFeature: missingFeature,
    /**
     * Share (0..1) of a ride under cover from the rain: for tracked rides the share of the track length in a
     * tunnel or in a station (every station has a canopy); a type with `shelter` is all under cover, any
     * other ride not at all. R.exposureOf builds on it (docs/fusion/PLAN.md contract "Shelter").
     */
    shelteredShare: function (ride) {
      var ty = ride ? R.typeOf(ride) : null;
      if (!ty) return 0;
      if (ty.shelter) return 1;
      if (!ride.tk) return 0;
      var rt = rtOf(ride);
      if (rt.cover === undefined) {
        var c = 0;
        for (var i = 0; i < rt.n - 1; i++) if (rt.P[rt.PI[i]].def.special === 'station' || (rt.UG && rt.UG[i] === TUNNEL)) c += rt.S[i + 1] - rt.S[i];
        rt.cover = rt.L > 0 ? Math.min(1, c / rt.L) : 0;
      }
      return rt.cover;
    },
    /** Layout cache of a tracked ride (see `layout`). */
    rt: rtOf, segAt: segAt,
    isTracked: function (ride) { return !!(ride && ride.tk); },
    /** How many stations a ride of this type may have (transport rides: several). */
    maxStations: function (type) { return (type.track && type.track.stations) || 1; },
    hutSpots: hutSpots,
    /**
     * Parse a piece string: ids separated by spaces, '+' = chain lift, '*n' = repeat. -> [{p, f}]
     * Throws on an unknown piece, and when the list grows beyond `max` pieces (text from outside).
     */
    parse: function (str, max) {
      var out = [], toks = String(str).trim().split(/\s+/);
      for (var i = 0; i < toks.length; i++) {
        var m = /^([A-Za-z0-9]+?)(\+)?(?:\*(\d{1,4}))?$/.exec(toks[i]);
        if (!m || !defs.hasOwnProperty(m[1])) throw new Error('track.parse: bad piece "' + toks[i] + '"');
        var n = m[3] ? +m[3] : 1;
        if (max && out.length + n > max) throw new Error('track.parse: more than ' + max + ' pieces');
        for (var k = 0; k < n; k++) out.push({ p: m[1], f: m[2] ? CHAIN : 0 });
      }
      return out;
    },
    /** The inverse of parse: [{p, f}] -> 'stn*3 s0u+ suu+*5 ...' */
    format: function (list) {
      var out = [], i = 0;
      while (i < list.length) {
        var p = list[i].p, ch = list[i].f & CHAIN, n = 1;
        while (i + n < list.length && list[i + n].p === p && (list[i + n].f & CHAIN) === ch) n++;
        out.push(p + (ch ? '+' : '') + (n > 1 ? '*' + n : ''));
        i += n;
      }
      return out.join(' ');
    },
    /** Slope and bank at the open ends: {head: {s, b}, tail: {s, b}, n, closed}. */
    ends: function (ride) {
      var ps = ride.tk.ps, a = ps.length ? defs[ps[0].p] : null, b = ps.length ? defs[ps[ps.length - 1].p] : null;
      return { n: ps.length, closed: !!ride.tk.closed, head: { s: a ? a.s0 : 0, b: a ? a.b0 : 0 }, tail: { s: b ? b.s1 : 0, b: b ? b.b1 : 0 } };
    },
    /**
     * Piece id for a selection made in the construction window.
     * sel: {dir: 's' | 'l1'..'l3' | 'r1'..'r3' | 'xl' | 'xr', slope: target (zu per tile), bank: target, special: id | null,
     *       long: true = two-tile slope transitions}
     * st: {s, b} slope and bank of the open end (direction of travel); back: building at the head, away from
     * the track, where left / right, up / down and the bank side are meant as the builder sees them.
     */
    pick: function (sel, st, back) {
      var g = back ? -1 : 1, cs = st.s * g, cb = st.b * g, ts = sel.slope || 0, tb = sel.bank || 0, dir = sel.dir || 's';
      function sc(v) { return SCODE[v * g]; }
      function bc(v) { return BCODE[v * g]; }
      // brakes follow the slope of the track they are added to
      if (sel.special === 'brk' && cs) return 'bk' + sc(cs);
      if (sel.special) return sel.special;
      var li = LEVELS.indexOf(cs), lt = LEVELS.indexOf(ts);
      if (lt > li + 1) ts = LEVELS[li + 1]; else if (lt < li - 1) ts = LEVELS[li - 1];
      if (dir === 's') {
        if (cb || tb) {
          // banked: on the level 'b', on a gentle slope 'B'; a change of slope keeps the bank it has ('S')
          if (cs !== ts && cb === tb) return back ? 'S' + bc(cb) + sc(ts) + sc(cs) : 'S' + bc(cb) + sc(cs) + sc(ts);
          var bb = back ? bc(tb) + bc(cb) : bc(cb) + bc(tb);
          return cs ? 'B' + sc(cs) + bb : 'b' + bb;
        }
        var pre = sel.long && cs !== ts ? 'L' : 's';
        return back ? pre + sc(ts) + sc(cs) : pre + sc(cs) + sc(ts);
      }
      var side = (dir[dir.length === 2 && dir[0] === 'x' ? 1 : 0] === 'l' ? -1 : 1) * g, sd = side < 0 ? 'l' : 'r';
      if (dir[0] === 'x') return 'x' + sd;
      if (Math.abs(cs) === STEEP) return 'q' + sd + dir[1] + (cs * g > 0 ? 'u' : 'd');      // a turn on steep track: the steep turn
      if (ts || cs) return (tb ? 'H' : 'h') + sd + dir[1] + ((ts || cs) * g > 0 ? 'u' : 'd');
      return (tb ? 'T' : 't') + sd + dir[1];
    },
    /** Built-in (or registered) whole layouts. def: {id, type, nameKey, pieces: 'stn*4 ...', entrance: [stationPiece, side], exit: [...]} */
    defineDesign: function (def) {
      def.list = T.parse(def.pieces);
      if (!designs[def.id]) designList.push(def);
      designs[def.id] = def;
      return def;
    },
    design: function (id) { return designs[id] || borrowed(id); },
    /**
     * Built-in layouts (of one ride type), leaving out those with a piece whose feature is not invented yet.
     * opts.borrow: also those of another type of the same track family that a ride of this type can run as
     * they are (pieces, height and features fit): copies with the id '<design>@<type>' (T.design finds them).
     */
    designs: function (typeId, opts) {
      var out = designList.filter(function (d) { return (!typeId || d.type === typeId) && usable(R.type(d.type), d.list); });
      if (typeId && opts && opts.borrow) {
        designList.forEach(function (d) {
          if (d.type === typeId) return;
          var b = borrowed(d.id + '@' + typeId);
          if (b) out.push(b);
        });
      }
      return out;
    },
  };

  // A built-in design run by a sibling type ('<design>@<type>', A18 in docs/fusion-ports.md): a copy for that
  // type when it is of the same track family, valid for it, under its height limit and all its pieces' features
  // are there; null otherwise. The copy has no measured stats: the other type rates it differently.
  var borrowCache = {};
  function borrowed(id) {
    var m = /^([A-Za-z0-9]+)@([A-Za-z0-9]+)$/.exec(String(id)), d = m ? designs[m[1]] : null, type = m ? R.type(m[2]) : null;
    if (!d || !type || type.kind !== 'tracked' || d.type === type.id) return null;
    var own = R.type(d.type);
    if (!own || own.family !== type.family || !!own.wide !== !!type.wide || !!own.shuttle !== !!type.shuttle) return null;
    if (designError(type, d.list) || !usable(type, d.list)) return null;
    var c = borrowCache[id];
    if (!c) {
      c = borrowCache[id] = { id: id, type: type.id, nameKey: d.nameKey, pieces: d.pieces, list: d.list, entrance: d.entrance, exit: d.exit, builtin: true, borrowed: d.id, stats: {} };
      if (d.more) c.more = d.more;
      if (d.lift) c.lift = d.lift;
    }
    if (T.designInfo(c).top > (type.maxHeight || 40) * ZM) return null;
    return c;
  }

  // ------------------------------------------------------------------ actions
  /** Start a tracked ride with its first piece (a station). args: {type, x, y, dir, piece?} -> {id} */
  T.start = G.defineAction('track.start', M.clearsScenery({
    category: 'construction',
    check: function (a, opts) {
      var type = R.type(a.type), def = defs[a.piece || 'stn'];
      if (!type || type.kind !== 'tracked' || !def) return G.fail('ride.err.noType');
      if (!opts.free && !opts.unlocked && !G.content.available('ride', type.id)) return G.fail('ride.err.locked');
      if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
      var pose = { x: a.x, y: a.y, z: a.z !== undefined ? a.z : M.maxZ(a.x, a.y), d: a.dir & 3 };
      var r = checkAt(type, def, pose, 0, opts);
      if (r.ok) { r.pose = pose; r.def = def; }
      return r;
    },
    apply: function (a, r) {
      // (what the ride is worth is the piece; scenery cleared for it is no part of that)
      var own = r.cost - (r.clearCost || 0);
      var p = r.pose, ride = R.create(a.type, { x: p.x, y: p.y, w: 1, h: 1, dir: p.d, z: p.z, cost: own, colors: a.colors });
      var tk = ride.tk;
      tk.src = 'built';                  // laid piece by piece (contract "Design source")
      M.batch(function () {
        var rec = record(ride, r.def.id, 0, own);
        tk.ps.push(rec);
        placeEls(ride, rec.k, r.tiles);
      });
      changed(ride);
      r.id = ride.id;
      G.sfx('build', { x: p.x + 0.5, y: p.y + 0.5 });
    },
  }));

  /**
   * Add a piece at an open end. args: {id, piece, end: 1 (tail, default) | -1 (head), chain}
   * -> {k, closed, pose (where it was placed)}
   */
  T.add = G.defineAction('track.add', M.clearsScenery({
    category: 'construction',
    check: function (a, opts) {
      var ride = tracked(a), e = editable(ride);
      if (e) return e;
      var tk = ride.tk, def = defs[a.piece], type = R.typeOf(ride), fl = a.chain ? CHAIN : 0;
      if (!def) return G.fail('err.badValue');
      if (tk.closed) return G.fail('track.err.closed');
      if (!tk.ps.length) return G.fail('err.badValue');
      var rt = rtOf(ride), back = a.end === -1, pose, j;
      if (back) { pose = entryPose(tk.o, def); j = joins(def, rt.P[0].def); }
      else { pose = rt.end; j = joins(rt.P[rt.P.length - 1].def, def); }
      if (j) return G.fail(j);
      // A station piece that does not lengthen the station at this end starts another one
      // (unless it closes the circuit onto the first station).
      if (def.special === 'station' && rt.P[back ? 0 : rt.P.length - 1].def.special !== 'station' && rt.stations >= T.maxStations(type)) {
        var joinsFirst = !back && rt.P[0].def.special === 'station' && samePose(exitPose(pose, def), tk.o);
        if (!joinsFirst) return G.fail('track.err.oneStation');
      }
      // a shuttle runs out and back: its track never closes into a circuit
      if (type.shuttle && samePose(back ? rt.end : exitPose(pose, def), back ? pose : tk.o) &&
        !joins(back ? rt.P[rt.P.length - 1].def : def, back ? def : rt.P[0].def)) return G.fail('track.err.openOnly');
      var r = checkAt(type, def, pose, fl, opts);
      if (!r.ok) return r;
      r.pose = pose; r.back = back; r.fl = fl;
      r.at = { x: pose.x + 0.5, y: pose.y + 0.5, z: pose.z + 3 };
      return r;
    },
    apply: function (a, r) {
      var own = r.cost - (r.clearCost || 0);
      var ride = tracked(a), tk = ride.tk, def = defs[a.piece], rec = record(ride, def.id, r.fl, own);
      M.batch(function () { placeEls(ride, rec.k, r.tiles); });
      if (r.back) { tk.ps.unshift(rec); tk.o = { x: r.pose.x, y: r.pose.y, z: r.pose.z, d: r.pose.d }; }
      else tk.ps.push(rec);
      ride.cost += own;
      tk.v++;
      var rt = rtOf(ride), first = rt.P[0].def, last = rt.P[rt.P.length - 1].def;
      if (rt.P.length > 1 && samePose(rt.end, tk.o) && !joins(last, first)) { tk.closed = true; normalise(ride); }
      changed(ride);
      r.k = rec.k; r.closed = !!tk.closed;
      G.sfx('build', r.at);
    },
    where: function (a, r) { return r.at; },
  }));

  /** Remove a piece: an end piece, or any piece of a closed circuit (which opens it there). args: {id, k?} */
  T.remove = G.defineAction('track.remove', {
    category: 'construction',
    check: function (a) {
      var ride = tracked(a), e = editable(ride);
      if (e) return e;
      var tk = ride.tk, ps = tk.ps, n = ps.length, i = n - 1;
      if (a.k !== undefined) for (i = 0; i < n && ps[i].k !== a.k; i++);
      if (i >= n || n === 0) return G.fail('err.nothingHere');
      if (!tk.closed && i > 0 && i < n - 1) return G.fail('track.err.middle');
      var pp = rtOf(ride).P[i];
      // What was paid for the piece comes back in full until a guest has ridden over it,
      // then it depreciates like the whole ride (R.refund).
      var pc = n === 1 ? ride.cost : Math.min(ps[i].c, ride.cost);
      return G.ok(-Math.round(pc * refundShare(ride, ps[i])), { index: i, last: n === 1, pc: pc, at: { x: pp.x + 0.5, y: pp.y + 0.5, z: pp.z + 3 } });
    },
    apply: function (a, r) {
      var ride = tracked(a), tk = ride.tk, i = r.index;
      G.sfx('remove', r.at);
      if (r.last) { R.destroy(ride, 'demolished'); return; }
      var rt = rtOf(ride), pp = rt.P[i], n = tk.ps.length;
      M.batch(function () { removeEls(ride, pp); });
      if (tk.closed) {
        if (i < n - 1) rotate(ride, i + 1);      // the removed piece is now the last one
        tk.ps.pop();
        tk.closed = false;
      } else if (i === 0) {
        var nx = rt.P[1];
        tk.ps.shift();
        tk.o = { x: nx.x, y: nx.y, z: nx.z, d: nx.d };
      } else tk.ps.pop();
      ride.cost -= r.pc;
      changed(ride);
    },
    where: function (a, r) { return r.at; },
  });

  /** Switch the chain lift of a piece on or off. args: {id, k, on} */
  T.setChain = G.defineAction('track.setChain', {
    category: 'construction',
    check: function (a) {
      var ride = tracked(a), e = editable(ride);
      if (e) return e;
      var pp = rtOf(ride).byK[a.k], type = R.typeOf(ride);
      if (!pp) return G.fail('err.nothingHere');
      var fl = a.on ? pp.fl | CHAIN : pp.fl & ~CHAIN, err = allowed(type, pp.def, fl);
      if (err) return G.fail(err);
      var dc = priceOf(type, pp.def, fl, 0) - priceOf(type, pp.def, pp.fl, 0);
      // Taking a chain off pays back the same share as removing its piece would.
      var cost = dc < 0 ? Math.round(dc * refundShare(ride, ride.tk.ps[pp.i])) : dc;
      return G.ok(cost, { fl: fl, dc: dc, index: pp.i, at: { x: pp.x + 0.5, y: pp.y + 0.5, z: pp.z + 3 } });
    },
    apply: function (a, r) {
      var ride = tracked(a), rec = ride.tk.ps[r.index];
      rec.f = r.fl; rec.c += r.dc;
      ride.cost += r.dc;
      changed(ride);
    },
    where: function (a, r) { return r.at; },
  });

  /**
   * Place a whole design. args: {design: id | def, x, y, dir}; the first piece
   * goes on tile (x, y) heading dir. -> {id, parts: [{x, y, z, top, n, p, d, fl}] (also in test mode: the ghost)}
   */
  T.placeDesign = G.defineAction('track.placeDesign', M.clearsScenery({
    category: 'construction',
    check: function (a, opts) {
      var ds = typeof a.design === 'string' ? designs[a.design] || T.library.get(a.design) || borrowed(a.design) : a.design, type = ds ? R.type(ds.type) : null;
      if (!ds || !type || type.kind !== 'tracked') return G.fail('ride.err.noType');
      if (!opts.free && !opts.unlocked && !G.content.available('ride', type.id)) return G.fail('ride.err.locked');
      if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
      // (without a height the first piece stands as low as the layout allows on level ground: on the land, or
      // `lift` above it when rails further on lie lower)
      var list = ds.list || T.parse(ds.pieces), pose = { x: a.x, y: a.y, z: a.z !== undefined ? a.z : M.maxZ(a.x, a.y) + (ds.lift || 0), d: a.dir & 3 };
      var start = pose, occ = {}, cost = 0, parts = [], costs = [], bad = null, prev = null;
      // a whole layout stays above the ground (it is lifted, not dug in) unless the caller asks for digging
      var how = a.dig ? opts : { ignoreOwnership: opts.ignoreOwnership, noDig: true, free: opts.free };
      for (var i = 0; i < list.length; i++) {
        var def = defs[list[i].p], r = checkAt(type, def, pose, list[i].f, how, occ), k;
        if (prev && joins(prev, def)) r = G.fail(joins(prev, def));
        if (!r.ok && !bad) bad = r;
        costs.push(r.ok ? r.cost : 0);
        cost += r.ok ? r.cost : 0;
        for (k = 0; k < def.tiles.length; k++) {
          var t = tileOf(pose, def.tiles[k].f, def.tiles[k].r);
          parts.push({ x: t.x, y: t.y, z: pose.z + def.tiles[k].zb, top: pose.z + def.tiles[k].zt, n: k, p: def.id, d: pose.d, fl: list[i].f, i: i, ug: r.ok && r.tiles[k] ? r.tiles[k].ug : 0 });
        }
        pose = exitPose(pose, def);
        prev = def;
      }
      if (!bad && !type.shuttle && (!samePose(pose, start) || joins(prev, defs[list[0].p]))) bad = G.fail('track.err.notClosed');
      // The huts come with the design: their spots must be free too.
      var huts = bad ? [] : designHuts(ds, list, start);
      for (i = 0; i < huts.length && !bad; i++) {
        var h = huts[i], hr = R.checkHutSpot(h, opts), l = occ[h.x + ',' + h.y] || [];
        for (k = 0; hr.ok && k < l.length; k++) if (l[k][0] < hr.z1 && l[k][1] > hr.z0) hr = G.fail('err.obstructed', null, { x: h.x, y: h.y });
        if (!hr.ok) bad = hr;
      }
      if (bad) { bad.parts = parts; return bad; }
      return G.ok(cost, { parts: parts, costs: costs, pose: start, ds: ds, list: list, huts: huts });
    },
    apply: function (a, r, opts) {
      var p = r.pose, ride = R.create(r.ds.type, { x: p.x, y: p.y, w: 1, h: 1, dir: p.d, z: p.z, cost: r.cost - (r.clearCost || 0), colors: a.colors || r.ds.colors });
      var tk = ride.tk;
      M.batch(function () {
        for (var i = 0, j = 0; i < r.list.length; i++) {
          var rec = record(ride, r.list[i].p, r.list[i].f, r.costs[i]), tiles = [];
          tk.ps.push(rec);
          while (j < r.parts.length && r.parts[j].i === i) tiles.push(r.parts[j++]);
          placeEls(ride, rec.k, tiles);
        }
      });
      // where the layout came from (contract "Design source"): a design of the player's library or a built-in one
      // (a library design that is a built-in layout under another name, ds.from, is still built-in)
      tk.src = r.ds.user && !r.ds.from ? 'library' : 'builtin';
      if (!R.type(r.ds.type).shuttle) { tk.closed = true; normalise(ride); }
      changed(ride);
      r.huts.forEach(function (h) {
        R.placeHut({ id: ride.id, role: h.role, x: h.x, y: h.y, dir: h.dir }, { free: true, ignoreOwnership: !!opts.ignoreOwnership });
      });
      r.id = ride.id;
      G.sfx('build', { x: p.x + 0.5, y: p.y + 0.5 });
    },
  }));

  // ------------------------------------------------------------ saved designs
  // The player's own layouts: taken from a finished ride, kept in
  // G.platform.storage under one key (NOT in the save game: every park sees
  // the same library) and exchanged as text. A design:
  //   { id, name, type, pieces: 'stn*3 s0u+ ...', entrance / exit: [station piece, side] | null,
  //     colors: [c0, c1, c2], lift: zu the station must stand above level ground (0 left out),
  //     stats: {len, time, vmax, vavg, gp, gn, gl, air, drops, hdrop, inv, e, i, n} (numbers; e i n
  //     only when the ride had been tested), at: wall-clock ms }
  var LIB_KEY = 'skyrail.designs', LIB_MAX = 80, MAX_PIECES = 600, TEXT_MAX = 60000, FORMAT = 'skyrail-track';
  var STAT_KEYS = ['len', 'time', 'vmax', 'vavg', 'gp', 'gn', 'gl', 'air', 'drops', 'hdrop', 'inv', 'e', 'i', 'n'];
  var lib = null;                  // {next, list}: working copies (with the parsed `list`)

  function cleanName(v) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : ''; }
  function cleanStats(v) {
    var out = {};
    if (!v || typeof v !== 'object') return out;
    for (var i = 0; i < STAT_KEYS.length; i++) {
      var n = v[STAT_KEYS[i]];
      if (typeof n === 'number' && isFinite(n)) out[STAT_KEYS[i]] = Math.round(Math.max(-99, Math.min(99999, n)) * 100) / 100;
    }
    return out;
  }
  function cleanColors(v, type) {
    var out = [], def = type.colors || ['#e8483f', '#f6c93a', '#fbfaf5'];
    for (var i = 0; i < 3; i++) out.push(v && typeof v[i] === 'string' && /^#[0-9a-fA-F]{6}$/.test(v[i]) ? v[i].toLowerCase() : def[i]);
    return out;
  }
  // [station piece, side] of a hut as written in a design, or undefined (the default spot) / null (no hut).
  function cleanHut(v, list) {
    if (v === null) return null;
    if (!v || typeof v.length !== 'number' || v.length !== 2) return undefined;
    var i = v[0], side = v[1];
    if (typeof i !== 'number' || i !== Math.floor(i) || i < 0 || i >= list.length || defs[list[i].p].special !== 'station') return undefined;
    return [i, side === 1 ? 1 : -1];
  }
  // Why a piece list is no layout for a ride type (error key), or null: it starts with a station,
  // uses only pieces the type has, joins everywhere, closes on itself and never crosses itself.
  // (A shuttle's layout is open instead: any piece may come first, there is one station, the ends do not meet.)
  function designError(type, list) {
    if (!type || type.kind !== 'tracked') return 'track.lib.err.type';
    var open = !!type.shuttle;
    if (!list.length || list.length > MAX_PIECES || (!open && defs[list[0].p].special !== 'station')) return 'track.lib.err.pieces';
    var pose = { x: 0, y: 0, z: 0, d: 0 }, occ = {}, n = list.length, stations = 0;
    for (var i = 0; i < n; i++) {
      var def = defs[list[i].p], prev = open && !i ? null : defs[list[(i + n - 1) % n].p];
      if (allowed(type, def, list[i].f) || (prev && joins(prev, def))) return 'track.lib.err.pieces';
      if (def.special === 'station' && !(prev && prev.special === 'station')) stations++;
      for (var k = 0; k < def.tiles.length; k++) {
        var lt = def.tiles[k], t = tileOf(pose, lt.f, lt.r), key = t.x + ',' + t.y, l = occ[key] || (occ[key] = []);
        var z0 = pose.z + lt.zb, z1 = pose.z + lt.zt;
        for (var q = 0; q < l.length; q++) if (l[q][0] < z1 && l[q][1] > z0) return 'track.lib.err.pieces';
        l.push([z0, z1]);
      }
      pose = exitPose(pose, def);
    }
    var round = !(pose.x || pose.y || pose.z || pose.d);
    if (open ? stations !== 1 || (round && !joins(defs[list[n - 1].p], defs[list[0].p])) : !round) return 'track.lib.err.pieces';
    if (Math.max(1, stations) > T.maxStations(type)) return 'track.lib.err.pieces';
    return null;
  }
  /**
   * The id of the built-in design whose pieces are exactly these (formatted) pieces, or null.
   * Saving a placed built-in ride or exporting a built-in design puts its layout in the
   * library; it stays a built-in layout there (contract "Design source": 'library' means
   * the player's own), whatever the text says.
   */
  function builtinOf(pieces) {
    for (var i = 0; i < designList.length; i++) {
      var d = designList[i];
      if (d.fmt === undefined) d.fmt = T.format(d.list);
      if (d.fmt === pieces) return d.id;
    }
    return null;
  }
  // A stored record -> working copy (null when it is not a valid design any more).
  function revive(o) {
    if (!o || typeof o !== 'object' || typeof o.pieces !== 'string' || typeof o.id !== 'string') return null;
    var type = R.type(o.type), list;
    try { list = T.parse(o.pieces, MAX_PIECES); } catch (e) { return null; }
    if (designError(type, list)) return null;
    var ds = { id: o.id, name: cleanName(o.name) || o.id, type: type.id, pieces: T.format(list), colors: cleanColors(o.colors, type), stats: cleanStats(o.stats), at: +o.at || 0, user: true, list: list };
    var en = cleanHut(o.entrance, list), ex = cleanHut(o.exit, list);
    if (en !== undefined) ds.entrance = en;
    if (ex !== undefined) ds.exit = ex;
    var more = cleanMore(o.more, list);
    if (more.length) ds.more = more;
    if (o.lift > 0 && o.lift <= 60) ds.lift = Math.ceil(o.lift / 2) * 2;
    var from = builtinOf(ds.pieces);
    if (from) ds.from = from;
    return ds;
  }
  // Working copy -> the plain record that is stored and exported.
  function plain(ds) {
    var o = { id: ds.id, name: ds.name, type: ds.type, pieces: ds.pieces, colors: ds.colors, stats: ds.stats, at: ds.at };
    if (ds.entrance !== undefined) o.entrance = ds.entrance;
    if (ds.exit !== undefined) o.exit = ds.exit;
    if (ds.more) o.more = ds.more;
    if (ds.lift) o.lift = ds.lift;
    return o;
  }
  function loadLib() {
    if (lib) return lib;
    lib = { next: 1, list: [] };
    try {
      var o = JSON.parse(G.platform.storage.get(LIB_KEY) || 'null');
      if (o && typeof o === 'object' && o.list && typeof o.list.length === 'number') {
        for (var i = 0; i < o.list.length && lib.list.length < LIB_MAX; i++) { var ds = revive(o.list[i]); if (ds) lib.list.push(ds); }
        lib.next = Math.max(1, o.next | 0);
      }
    } catch (e) { /* a damaged library starts empty */ }
    for (i = 0; i < lib.list.length; i++) { var m = /^my(\d+)$/.exec(lib.list[i].id); if (m && +m[1] >= lib.next) lib.next = +m[1] + 1; }
    return lib;
  }
  function storeLib() {
    var ok = G.platform.storage.set(LIB_KEY, JSON.stringify({ v: 1, next: lib.next, list: lib.list.map(plain) }));
    if (ok) G.events.emit('trackDesigns');
    return ok;
  }
  function findNamed(L, type, name) {
    var low = name.toLowerCase();
    for (var i = 0; i < L.list.length; i++) if (L.list[i].type === type && L.list[i].name.toLowerCase() === low) return L.list[i];
    return null;
  }
  // Put a design into the library (replacing `old`), undoing it when the storage refuses.
  function putDesign(ds, old) {
    var L = loadLib(), i = old ? L.list.indexOf(old) : -1, next = L.next;
    if (i >= 0) L.list[i] = ds;
    else { ds.id = 'my' + L.next++; L.list.push(ds); }
    if (storeLib()) return G.ok(0, { id: ds.id, design: ds, replaced: i >= 0 });
    if (i >= 0) L.list[i] = old; else { L.list.pop(); L.next = next; }
    return G.fail('track.lib.err.storage');
  }

  /**
   * The layout of a finished ride as a design: -> {ok, err, design: {type, pieces, entrance, exit, colors, lift, stats}}.
   * The circuit must be closed and have a station. A missing hut gets the first free spot beside a station.
   */
  T.describe = function (ride) {
    if (!ride || !ride.tk) return G.fail('ride.err.noRide');
    var rt = rtOf(ride), type = R.typeOf(ride), i, k;
    if (!rt.closed && !type.shuttle) return G.fail('track.err.notClosed');
    if (!rt.stn || (rt.closed && rt.P[0].def.special !== 'station')) return G.fail('track.err.noStation');
    var list = ride.tk.ps.map(function (q) { return { p: q.p, f: q.f & CHAIN }; });
    var ds = { type: ride.type, pieces: T.format(list), colors: ride.colors.slice(0, 3), stats: {}, list: list };
    // the tiles of the track itself: a hut cannot stand where the layout runs at its height
    var occ = {}, low = 0, z0 = rt.P[0].z;
    for (i = 0; i < rt.P.length; i++) {
      var pp = rt.P[i];
      for (k = 0; k < pp.def.tiles.length; k++) {
        var lt = pp.def.tiles[k], t = tileOf(pp, lt.f, lt.r), key = t.x + ',' + t.y;
        (occ[key] || (occ[key] = [])).push([pp.z + lt.zb, pp.z + lt.zt]);
        low = Math.min(low, pp.z + lt.zb - z0);
      }
    }
    function free(sp) {
      var l = occ[sp.x + ',' + sp.y] || [];
      for (var q = 0; q < l.length; q++) if (l[q][0] < sp.z + R.HUT_H) return false;      // (a hut's foundation reaches the ground)
      return true;
    }
    var spots = hutSpots(ride), taken = {};
    ['entrance', 'exit'].forEach(function (role) {
      var h = ride[role], pick = null;
      for (var q = 0; q < spots.length && !pick; q++) if (h && spots[q].x === h.x && spots[q].y === h.y && spots[q].dir === h.dir && spots[q].z === h.z) pick = spots[q];
      for (q = 0; q < spots.length && !pick && !h; q++) if (free(spots[q]) && !taken[spots[q].x + ',' + spots[q].y]) pick = spots[q];
      if (pick) taken[pick.x + ',' + pick.y] = 1;
      ds[role] = pick ? [pick.piece, pick.side] : null;
    });
    // (the huts of the other stations of a line)
    (ride.halts || []).forEach(function (q) {
      ['entrance', 'exit'].forEach(function (role, ri) {
        var h = q[role];
        for (var k = 0; h && k < spots.length; k++) if (spots[k].x === h.x && spots[k].y === h.y && spots[k].dir === h.dir && spots[k].z === h.z) { (ds.more || (ds.more = [])).push([ri, spots[k].piece, spots[k].side]); break; }
      });
    });
    if (low < 0) ds.lift = Math.ceil(-low / 2) * 2;     // the lowest rails lie this far below the station
    var m = ride.tk.meas, ctl = R.kindOf(ride);
    if (m) {
      for (i = 0; i < STAT_KEYS.length; i++) if (typeof m[STAT_KEYS[i]] === 'number') ds.stats[STAT_KEYS[i]] = m[STAT_KEYS[i]];
      var b = ctl.baseRatings(ride, type);
      ds.stats.e = b.excitement; ds.stats.i = b.intensity; ds.stats.n = b.nausea;
    } else ds.stats.len = rt.L;
    ds.stats = cleanStats(ds.stats);
    return G.ok(0, { design: ds });
  };

  /**
   * Geometry and price of a design (built-in or saved) on level ground:
   * {pieces, len (m), w, h (tiles, huts included, for heading north), top (m above the station's ground), lift (zu), cost}
   */
  T.designInfo = function (ds) {
    if (ds.info) return ds.info;
    var type = R.type(ds.type), list = ds.list || T.parse(ds.pieces, MAX_PIECES), lift = ds.lift || 0;
    var pose = { x: 0, y: 0, z: lift, d: 0 }, start = pose, x0 = 0, y0 = 0, x1 = 0, y1 = 0, len = 0, top = 0, cost = 0, i, k;
    function grow(x, y) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    for (i = 0; i < list.length; i++) {
      var def = defs[list[i].p], sup = 0;
      for (k = 0; k < def.tiles.length; k++) {
        var lt = def.tiles[k], t = tileOf(pose, lt.f, lt.r);
        grow(t.x, t.y);
        sup += Math.max(0, pose.z + lt.zb);
        top = Math.max(top, pose.z + lt.z1);
      }
      cost += priceOf(type, def, list[i].f, sup);
      len += def.len;
      pose = exitPose(pose, def);
    }
    designHuts(ds, list, start).forEach(function (h) { grow(h.x, h.y); });
    // (box: the tiles it covers, huts and all, about its first piece when placed with dir 0: [x0, y0, x1, y1])
    ds.info = { pieces: list.length, len: Math.round(len), w: x1 - x0 + 1, h: y1 - y0 + 1, top: Math.round(top * ZM * 10) / 10, lift: lift, cost: cost, box: [x0, y0, x1, y1] };
    return ds.info;
  };

  /**
   * Where a design would lie, without a map: the tiles of its pieces and its huts about the first
   * piece (0, 0) when that piece heads `dir`. -> {tiles: [{x, y}], huts: [{role, x, y, dir}],
   * box: [x0, y0, x1, y1]} (the park generator plans a plot with it before it asks placeDesign).
   */
  T.designPlan = function (ds, dir) {
    var list = ds.list || T.parse(ds.pieces, MAX_PIECES), pose = { x: 0, y: 0, z: ds.lift || 0, d: dir & 3 }, start = pose;
    var tiles = [], seen = {}, box = [0, 0, 0, 0], i, k;
    function grow(x, y) { if (x < box[0]) box[0] = x; if (x > box[2]) box[2] = x; if (y < box[1]) box[1] = y; if (y > box[3]) box[3] = y; }
    for (i = 0; i < list.length; i++) {
      var def = defs[list[i].p];
      for (k = 0; k < def.tiles.length; k++) {
        var t = tileOf(pose, def.tiles[k].f, def.tiles[k].r), key = t.x + ',' + t.y;
        grow(t.x, t.y);
        if (!seen[key]) { seen[key] = 1; tiles.push({ x: t.x, y: t.y }); }
      }
      pose = exitPose(pose, def);
    }
    var huts = designHuts(ds, list, start).map(function (h) { grow(h.x, h.y); return { role: h.role, x: h.x, y: h.y, dir: h.dir }; });
    return { tiles: tiles, huts: huts, box: box };
  };

  T.library = {
    KEY: LIB_KEY, MAX: LIB_MAX, MAX_PIECES: MAX_PIECES, FORMAT: FORMAT,
    /** Saved designs (of one ride type), oldest first. Do not mutate. */
    list: function (typeId) { return loadLib().list.filter(function (d) { return !typeId || d.type === typeId; }); },
    get: function (id) {
      var l = loadLib().list;
      for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
      return null;
    },
    /** Forget the cached copy and read the storage again (tests; another tab wrote it). */
    reload: function () { lib = null; return loadLib().list; },
    /**
     * Save the layout of a ride under a name -> {ok, err, id, design, replaced}.
     * A design of the same ride type with that name is replaced only with opts.replace
     * (else track.lib.err.exists, with its id).
     */
    save: function (ride, name, opts) {
      var d = T.describe(ride);
      if (!d.ok) return d;
      var ds = d.design, L = loadLib();
      ds.name = cleanName(name) || cleanName(G.tv(R.nameOf(ride)));
      ds.user = true; ds.at = G.platform.wallClock();
      var from = builtinOf(ds.pieces);
      if (from) ds.from = from;
      var old = findNamed(L, ds.type, ds.name);
      if (old && !(opts && opts.replace)) return G.fail('track.lib.err.exists', { name: ds.name }, { id: old.id });
      if (!old && L.list.length >= LIB_MAX) return G.fail('track.lib.err.full', { n: LIB_MAX });
      if (old) ds.id = old.id;
      return putDesign(ds, old);
    },
    /** Rename a saved design -> {ok, err}. */
    rename: function (id, name) {
      var ds = T.library.get(id), L = loadLib(), old;
      name = cleanName(name);
      if (!ds || !name) return G.fail('err.badValue');
      var other = findNamed(L, ds.type, name);
      if (other && other !== ds) return G.fail('track.lib.err.exists', { name: name }, { id: other.id });
      old = ds.name; ds.name = name;
      if (storeLib()) return G.ok(0, { id: id });
      ds.name = old;
      return G.fail('track.lib.err.storage');
    },
    /** Delete a saved design -> true when it existed. */
    remove: function (id) {
      var L = loadLib(), ds = T.library.get(id);
      if (!ds) return false;
      L.list.splice(L.list.indexOf(ds), 1);
      storeLib();
      return true;
    },
    /** A saved (or built-in) design as text for sharing, or '' when unknown. */
    exportText: function (id) {
      var ds = T.library.get(id) || designs[id];
      if (!ds) return '';
      var o = ds.user ? plain(ds) : { name: G.t(ds.nameKey), type: ds.type, pieces: T.format(ds.list), entrance: ds.entrance, exit: ds.exit, colors: (R.type(ds.type).colors || []).slice(0, 3), stats: cleanStats(ds.stats) };
      if (!ds.user && ds.lift) o.lift = ds.lift;
      var out = { format: FORMAT, version: 1 };
      for (var k in o) if (k !== 'id' && k !== 'at') out[k] = o[k];
      return JSON.stringify(out);
    },
    /**
     * Take a design from text (written by exportText, here or by somebody else) into
     * the library -> {ok, err, id, design}. Nothing in the text is trusted: the ride
     * type must exist, the pieces must be a valid closed layout for it, names and
     * numbers are cleaned. A name that is taken gets a number.
     */
    importText: function (text) {
      var o = null, list;
      if (typeof text !== 'string' || text.length > TEXT_MAX) return G.fail('track.lib.err.format');
      try { o = JSON.parse(text.trim()); } catch (e) { o = null; }
      if (!o || typeof o !== 'object' || o.format !== FORMAT || typeof o.pieces !== 'string') return G.fail('track.lib.err.format');
      if (o.version !== undefined && !(o.version <= 1)) return G.fail('track.lib.err.newer');
      var type = typeof o.type === 'string' ? R.type(o.type) : null;
      if (!type || type.kind !== 'tracked') return G.fail('track.lib.err.type');
      try { list = T.parse(o.pieces, MAX_PIECES); } catch (e) { return G.fail('track.lib.err.pieces'); }
      var err = designError(type, list);
      if (err) return G.fail(err);
      var L = loadLib();
      if (L.list.length >= LIB_MAX) return G.fail('track.lib.err.full', { n: LIB_MAX });
      o.id = 'new'; o.at = G.platform.wallClock();
      var ds = revive(o), base = cleanName(o.name) || G.t(type.nameKey), n = 1;
      ds.name = base;
      while (findNamed(L, ds.type, ds.name)) ds.name = base.slice(0, 34) + ' (' + (++n) + ')';
      return putDesign(ds, null);
    },
  };

  M.registerElementType('track', {
    category: 'ride', nameKey: 'track.el',
    // Bulldozer-style removal takes the whole ride; pieces go through track.remove.
    remove: function (x, y, el, opts) { return R.demolish({ id: el.id }, opts); },
  });

  /** Remove every track element of a ride (kind controller's destroy). */
  T.clear = function (ride) {
    var rt = rtOf(ride);
    M.batch(function () { for (var i = 0; i < rt.P.length; i++) removeEls(ride, rt.P[i]); });
    delete rts[ride.id];
  };
  /** Fresh track data for a new instance (kind controller's create). */
  T.init = function (ride, f) {
    ride.tk = { o: { x: f.x, y: f.y, z: f.z, d: f.dir & 3 }, ps: [], nk: 1, closed: false, v: 1, trains: [], meas: null, m: null, fail: null };
  };

  G.registerModule({
    name: 'track',
    load: function () { rts = {}; },
  });

  G.i18n.add({
    en: {
      'track.el': 'Track',
      'track.err.special': 'This ride cannot use that piece', 'track.err.slope': 'Too steep for this ride',
      'track.err.noSlope': 'This ride only runs on the level', 'track.err.bank': 'This ride cannot bank',
      'track.err.radius': 'That curve radius is not available for this ride', 'track.err.chain': 'This ride has no chain lift',
      'track.err.chainHere': 'A chain lift needs a straight piece that is level or goes up',
      'track.err.height': 'Too high: supports of this ride reach {n#len}', 'track.err.slopeJoin': 'The slope does not match the track it joins',
      'track.err.bankJoin': 'The banking does not match the track it joins', 'track.err.closed': 'The circuit is already complete',
      'track.err.middle': 'Only the first or the last piece can be removed', 'track.err.mustClose': 'Close the ride before changing its track',
      'track.err.notClosed': 'The track is not a complete circuit yet',
      'track.err.under': 'This piece needs {n#len1} of clearance below the rails: start it higher up',
      'track.err.stationBelow': 'A station has to stand on or above the ground',
      'track.err.openOnly': 'This ride runs out and back: its track cannot close into a circuit',
      'track.err.helixJoin': 'A rising or falling curve joins sloped track only: build a straight slope piece first',
      'track.lib.err.format': 'This text is not a track design', 'track.lib.err.newer': 'This design was written by a newer version of the game',
      'track.lib.err.type': 'This design is for a ride this game does not have', 'track.lib.err.pieces': 'The track in this design is not a complete, valid circuit',
      'track.lib.err.exists': 'There is already a design called "{name}"', 'track.lib.err.full': 'The design library is full ({n} designs): delete one first',
      'track.lib.err.storage': 'The design could not be stored (browser storage is full or switched off)',
      'track.why.research': 'This piece needs a track feature that has not been researched yet',
    },
    zh: {
      'track.el': '轨道',
      'track.err.special': '这种设施不能使用这种轨道段', 'track.err.slope': '对这种设施来说太陡了',
      'track.err.noSlope': '这种设施只能在平地上运行', 'track.err.bank': '这种设施的轨道不能倾斜',
      'track.err.radius': '这种设施没有这种弯道半径', 'track.err.chain': '这种设施没有提升链条',
      'track.err.chainHere': '提升链条只能装在水平或上坡的直轨上',
      'track.err.height': '太高了：这种设施的支架最高 {n#len}', 'track.err.slopeJoin': '坡度与相接的轨道不一致',
      'track.err.bankJoin': '倾斜角度与相接的轨道不一致', 'track.err.closed': '轨道已经闭合',
      'track.err.middle': '只能拆除第一段或最后一段轨道', 'track.err.mustClose': '修改轨道前请先关闭设施',
      'track.err.notClosed': '轨道还没有闭合成环',
      'track.err.under': '这段轨道下方需要 {n#len1}的净空：请从更高处开始',
      'track.err.stationBelow': '站台必须建在地面或地面以上',
      'track.err.openOnly': '这种设施是往返运行的：轨道不能闭合成环',
      'track.err.helixJoin': '上升或下降的弯道只能接在斜坡轨道上：请先建一段直的坡道',
      'track.lib.err.format': '这段文字不是轨道设计', 'track.lib.err.newer': '这个设计来自更新版本的游戏',
      'track.lib.err.type': '这个设计所用的设施在本游戏中不存在', 'track.lib.err.pieces': '这个设计中的轨道不是完整有效的环线',
      'track.lib.err.exists': '已经有一个名为“{name}”的设计', 'track.lib.err.full': '设计库已满（{n} 个）：请先删除一个',
      'track.lib.err.storage': '无法保存设计（浏览器存储已满或被禁用）',
      'track.why.research': '这段轨道需要的轨道技术还没有研发出来',
    },
  });
})();
