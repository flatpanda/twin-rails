// 17-mapgen.js -- parametric scenario map generators (extends G.mapgen from
// 16-mapgen.js). One entry point, G.mapgen.generate(state, params), builds
// state.map in one of several distinct styles: relief, water, surface mix,
// owned and for-sale regions, and a flat dry "plaza" with an approach strip
// to the map edge for the park entrance. Vegetation is NOT part of the map:
// plant it in the setup phase with G.scenery.plantStyle (G.mapgen.plan wires
// both halves together). SIM LAYER: no DOM access, private RNG only.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, MG = G.mapgen, C = G.C;
  var S = M.SURF, E = M.EDGE;

  function smooth(e0, e1, x) {
    var t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  // Each style: height(u, w, c) -> land steps (float) for the vertex at map
  // fraction (u, w); surface(c, t) -> surface id for a dry tile; optional
  // post(c, m) for tile-level work (terraces); optional init(c).
  // c = {GL, rel, wat, f, a, b, p, rng, size}: ground level (steps), relief
  // and water multipliers, fbm noise f, low-frequency noises a and b, patch
  // noise p (all 0..1).
  var STYLE = {};

  function pond(h, c, mask) { return lerp(h, c.GL - 2.3, mask); }

  STYLE.plains = {
    height: function (u, w, c, d) {
      var h = c.GL + Math.max(0, c.f(u, w) - 0.5) * 6 * c.rel * (0.4 + 0.6 * smooth(0.3, 1, d));
      if (c.wat > 0) h = pond(h, c, smooth(0.87 - 0.06 * c.wat, 0.95 - 0.06 * c.wat, c.a(u, w)));
      return h;
    },
    surface: function (c, t) { return t.patch > 0.6 ? S.MEADOW : S.GRASS; },
  };

  STYLE.hills = {
    height: function (u, w, c, d) {
      var h = c.GL + (c.f(u, w) - 0.36) * 15 * c.rel * (0.45 + 0.55 * smooth(0.1, 0.9, d));
      return Math.max(h, c.wat > 0 ? c.GL - 2 : c.GL);
    },
    surface: function (c, t) { return t.rise >= 18 ? S.ROCK : (t.rise >= 9 || t.patch > 0.68) ? S.MEADOW : S.GRASS; },
  };

  STYLE.lakeland = {
    height: function (u, w, c) {
      var h = c.GL + Math.max(0, c.f(u, w) - 0.45) * 7 * c.rel;
      var lk = 0.6 * c.a(u, w) + 0.4 * c.b(u, w), thr = 0.57 - 0.07 * (c.wat - 1);
      return lerp(h, c.GL - 3, smooth(thr, thr + 0.1, lk));
    },
    surface: function (c, t) { return t.patch > 0.58 ? S.MEADOW : S.GRASS; },
  };

  STYLE.river = {
    init: function (c) { c.swap = c.rng.chance(0.5); c.ph = c.rng.uniform(0, 6.283); c.fr = c.rng.uniform(0.7, 1.2); },
    height: function (u, w, c) {
      var t = c.swap ? u : w, s = c.swap ? w : u;
      var cx = 0.5 + 0.17 * Math.sin(t * 6.283 * c.fr + c.ph) + (c.a(t, 0.31) - 0.5) * 0.22;
      var dist = Math.abs(s - cx), rw = 0.028 + 0.012 * c.wat;
      var h = c.GL + smooth(rw + 0.09, 0.55, dist) * 11 * c.rel * (0.55 + 0.9 * c.f(u, w));
      return c.wat > 0 ? lerp(h, c.GL - 2.6, 1 - smooth(rw, rw + 0.05, dist)) : h;
    },
    surface: function (c, t) { return t.rise >= 16 ? S.ROCK : t.patch > 0.64 ? S.MEADOW : S.GRASS; },
  };

  STYLE.mesa = {
    init: function (c) { c.ox = c.rng.uniform(0.3, 0.7); c.oy = c.rng.uniform(0.3, 0.7); },
    height: function (u, w, c) {
      var h = c.GL + Math.max(0, c.f(u, w) - 0.45) * 4 * c.rel;
      if (c.wat > 0) {
        var od = Math.sqrt((u - c.ox) * (u - c.ox) + (w - c.oy) * (w - c.oy));
        h = pond(h, c, 1 - smooth(0.02 + 0.02 * c.wat, 0.06 + 0.03 * c.wat, od));
      }
      return h;
    },
    // Terraced table mountains: whole tiles lifted as flat blocks, so their
    // flanks are real cliffs.
    post: function (c, m) {
      var size = c.size, STEP = C.LAND_STEP;
      for (var y = 0; y < size; y++) {
        for (var x = 0; x < size; x++) {
          var u = (x + 0.5) / size, w = (y + 0.5) / size, i = y * size + x;
          if (c.keep(u, w) > 0.02) continue;
          var d = Math.max(Math.abs(u - 0.5), Math.abs(w - 0.5)) * 2;
          var mm = 0.65 * c.a(u, w) + 0.35 * c.b(u, w) - 0.1 * (1 - smooth(0.15, 0.7, d));
          var lift = mm > 0.72 ? 8 : mm > 0.655 ? 6 : mm > 0.595 ? 3 : 0;
          lift = Math.round(lift * c.rel);
          if (!lift || m.base[i] < c.GL * STEP - 1) continue;
          m.base[i] = (c.GL + lift) * STEP;
          m.slope[i] = 0;
          c.mark[i] = lift;
        }
      }
    },
    surface: function (c, t) {
      if (t.mark) return t.mark >= 6 ? S.ROCK : S.DIRT;
      if (c.wat > 0) {
        var od = Math.sqrt((t.u - c.ox) * (t.u - c.ox) + (t.w - c.oy) * (t.w - c.oy));
        if (od < 0.1 + 0.03 * c.wat) return od < 0.075 ? S.GRASS : S.MEADOW;
      }
      return t.patch > 0.7 ? S.DIRT : S.SAND;
    },
    edge: function () { return E.ROCK; },
  };

  function seaLand(c, lf, u, w) {
    return (c.GL - 3) + lf * (3.3 + Math.max(0, c.f(u, w) - 0.4) * 9 * c.rel * lf);
  }
  function beachSurface(c, t) {
    return t.rise >= 16 ? S.ROCK : t.patch > 0.66 ? S.MEADOW : S.GRASS;
  }
  STYLE.island = {
    height: function (u, w, c, d, r) {
      return seaLand(c, 1 - smooth(0.74, 1.08, r + (c.a(u, w) - 0.5) * 0.3), u, w);
    },
    surface: beachSurface,
    sea: true,
  };
  STYLE.coast = {
    init: function (c) { c.side = c.rng.int(4); },
    height: function (u, w, c) {
      var s = c.side === 0 ? 1 - w : c.side === 1 ? u : c.side === 2 ? w : 1 - u;   // 1 = out at sea
      var shore = 0.74 + (c.a(u, w) - 0.5) * 0.24;
      var lf = 1 - smooth(shore - 0.07, shore + 0.1, s);
      return seaLand(c, lf, u, w) + lf * (1 - s) * 4 * c.rel * c.f(u, w);
    },
    surface: beachSurface,
    sea: true,
  };

  STYLE.bowl = {
    init: function (c) { c.ox = c.rng.uniform(0.38, 0.62); c.oy = c.rng.uniform(0.36, 0.56); },
    height: function (u, w, c, d, r) {
      var rim = smooth(0.5, 1.2, r + (c.a(u, w) - 0.5) * 0.3);
      var h = c.GL + rim * (10 + 9 * c.f(u, w)) * c.rel + (c.f(u, w) - 0.5) * 1.5;
      if (c.wat > 0) {
        var od = Math.sqrt((u - c.ox) * (u - c.ox) + (w - c.oy) * (w - c.oy));
        h = pond(h, c, 1 - smooth(0.03 * c.wat, 0.05 + 0.04 * c.wat, od));
      }
      return h;
    },
    surface: function (c, t) {
      return t.rise >= 28 ? S.SNOW : t.rise >= 16 ? S.ROCK : (t.rise >= 6 || t.patch > 0.66) ? S.MEADOW : S.GRASS;
    },
    edge: function (c, t) { return t.rise >= 8 ? E.ROCK : E.EARTH; },
  };

  STYLE.forest = {
    height: function (u, w, c, d) {
      var h = c.GL + (c.f(u, w) - 0.42) * 8 * c.rel * (0.6 + 0.4 * d);
      h = Math.max(h, c.GL - 0.4);
      if (c.wat > 0) h = pond(h, c, smooth(0.82 - 0.05 * c.wat, 0.9 - 0.05 * c.wat, c.a(u, w)));
      return h;
    },
    surface: function (c, t) { return t.patch > 0.69 ? S.DIRT : t.patch < 0.27 ? S.MEADOW : S.GRASS; },
  };

  // ---- canyon, desert, valley: ported from Lift Hill Tycoon's map styles
  // (A: src/08_mapgen.js:12-13, 135-161, 228-271, 299-344), re-authored on
  // this generator's vertex heights in land steps (A's base level B = 6 and
  // its +3 / +1 / +0.6 offsets keep their meaning above GL) and B's surfaces.

  // A high plateau of red soil cut by a winding gorge on one side of the
  // park, its floor at ground level with a stream down the middle. The gorge
  // runs north-south (along the way in, as in A), whole tiles dropped as a
  // block, so its walls are real cliffs.
  STYLE.canyon = {
    init: function (c) {
      c.side = (c.rng.chance(0.5) ? -1 : 1) * c.rng.uniform(0.24, 0.3);
      c.ph = c.rng.uniform(0, 6.283);
    },
    height: function (u, w, c) {
      return c.GL + 3 + (c.f(u, w) - 0.45) * 7 * c.rel + (c.p(u, w) - 0.5) * 1.2;
    },
    post: function (c, m) {
      var size = c.size, STEP = C.LAND_STEP, half = 2.2 + Math.min(2, c.rel) * 2.5;
      for (var y = 0; y < size; y++) {
        for (var x = 0; x < size; x++) {
          var u = (x + 0.5) / size, w = (y + 0.5) / size, i = y * size + x;
          if (c.keep(u, w) > 0.02 || m.base[i] < c.GL * STEP) continue;
          var t = w * size, cx = 0.5 + c.side + Math.sin(t / 11 + c.ph) * 0.06 + Math.sin(t / 5.3 + c.ph * 2) * 1.2 / size;
          var d = Math.abs(u - cx) * size, wd = half + (c.a(u, w) - 0.5) * 1.6;
          if (d >= wd) continue;
          var river = d < 1.1 && c.wat > 0;
          m.base[i] = (c.GL - (river ? 1 : 0)) * STEP;
          m.slope[i] = 0;
          c.mark[i] = river ? 2 : 1;
        }
      }
      // the rims: plateau tiles at the edge of the gorge read as bare rock
      var rims = [];
      for (y = 1; y < size - 1; y++) {
        for (x = 1; x < size - 1; x++) {
          i = y * size + x;
          if (c.mark[i]) continue;
          if ((c.mark[i - 1] || c.mark[i + 1] || c.mark[i - size] || c.mark[i + size]) && c.b((x + 0.5) / size, (y + 0.5) / size) > 0.35) rims.push(i);
        }
      }
      for (var n = 0; n < rims.length; n++) c.mark[rims[n]] = 3;
    },
    surface: function (c, t) {
      if (t.mark === 1) return t.patch > 0.55 ? S.SAND : t.patch > 0.3 ? S.MEADOW : S.GRASS;
      if (t.mark === 2) return S.SAND;
      if (t.mark === 3) return S.ROCK;
      if (t.rise < 3) return t.patch > 0.6 ? S.MEADOW : S.GRASS;            // the field and the way in
      return t.patch > 0.72 ? S.DIRT : t.patch < 0.24 ? S.CLUMPS : S.REDSOIL;
    },
    edge: function () { return E.ROCK; },
  };

  // Low dunes of sand and red soil, a few round flat-topped buttes (half of
  // them outside the park) and, with water, an oasis pond.
  STYLE.desert = {
    init: function (c) { c.ox = c.rng.uniform(0.25, 0.75); c.oy = c.rng.uniform(0.2, 0.5); },
    height: function (u, w, c) {
      var h = c.GL + 1 + (c.f(u, w) - 0.45) * 5 * c.rel + (c.p(u, w) - 0.5) * 1.6;
      h = Math.max(h, c.GL - 0.4);
      if (c.wat > 0) {
        var od = Math.sqrt((u - c.ox) * (u - c.ox) + (w - c.oy) * (w - c.oy));
        h = pond(h, c, 1 - smooth(0.025 + 0.015 * c.wat, 0.06 + 0.025 * c.wat, od));
      }
      return h;
    },
    post: function (c, m) {
      var size = c.size, STEP = C.LAND_STEP, count = 3 + Math.round(Math.min(2, c.rel) * 4), k, x, y, i;
      for (k = 0; k < count; k++) {
        var cx = 0, cy = 0, ok = false;
        for (var tries = 0; tries < 40 && !ok; tries++) {
          cx = c.rng.uniform(4, size - 4); cy = c.rng.uniform(4, size - 4);
          var inPark = cx > size * 0.2 && cx < size * 0.8 && cy > size * 0.2 && cy < size * 0.8;
          ok = c.keep(cx / size, cy / size) < 0.02 && (k % 2 === 0 || !inPark);
        }
        if (!ok) continue;
        var r = c.rng.uniform(2.5, 6), lift = c.rng.range(3, 5), top = 0, tiles = [];
        for (y = Math.max(1, Math.floor(cy - r - 2)); y <= Math.min(size - 2, Math.ceil(cy + r + 2)); y++) {
          for (x = Math.max(1, Math.floor(cx - r - 2)); x <= Math.min(size - 2, Math.ceil(cx + r + 2)); x++) {
            i = y * size + x;
            var d = Math.sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy)) / r + (c.b((x + 0.5) / size, (y + 0.5) / size) - 0.5) * 0.6;
            if (d >= 1 || c.mark[i] || c.keep((x + 0.5) / size, (y + 0.5) / size) > 0.02 || m.base[i] < c.GL * STEP - 1) continue;
            tiles.push(i);
            top = Math.max(top, m.base[i] + (m.slope[i] ? STEP : 0));
          }
        }
        for (var n = 0; n < tiles.length; n++) {
          m.base[tiles[n]] = Math.min(C.MAX_LAND_Z, top + lift * STEP);
          m.slope[tiles[n]] = 0;
          c.mark[tiles[n]] = lift;
        }
      }
    },
    surface: function (c, t) {
      if (t.mark) return t.mark >= 5 && t.patch > 0.4 ? S.ROCK : S.REDSOIL;
      if (c.wat > 0) {
        var od = Math.sqrt((t.u - c.ox) * (t.u - c.ox) + (t.w - c.oy) * (t.w - c.oy));
        if (od < 0.085 + 0.03 * c.wat) return od < 0.065 + 0.02 * c.wat ? S.GRASS : S.CLUMPS;
      }
      return t.patch > 0.7 ? S.DIRT : t.patch < 0.26 ? S.REDSOIL : S.SAND;
    },
    edge: function () { return E.ROCK; },
  };

  // A long green valley along the way in, its sides rising ever more steeply
  // to rocky, snow-capped ridges east and west; with water, a stream runs
  // down the valley beside the way in, with two fords in the park.
  STYLE.valley = {
    init: function (c) { c.ph = c.rng.uniform(0, 6.283); c.mx = c.rng.uniform(-0.03, 0.03); },
    height: function (u, w, c) {
      var size = c.size, ax = 0.5 + c.mx + Math.sin(w * 3.1 + c.ph) * 0.025;
      var q = Math.min(1, Math.abs(u - ax) * 2);
      var h = c.GL + 0.6 + Math.pow(q, 1.7) * 20 * c.rel + (c.f(u, w) - 0.5) * 3 * c.rel + (c.p(u, w) - 0.5);
      if (c.wat > 0) {
        // the stream: about six tiles off the valley's axis, wandering
        var s = (u - ax) * size, along = (0.94 - w) * size, rl = 6 + Math.sin(along / 9 + c.ph) * 3;
        var ford = Math.abs(along - 0.3 * 0.74 * size) < 3.6 || Math.abs(along - 0.72 * 0.74 * size) < 3.6;
        if (!ford && Math.abs(s - rl) < 0.7 + 0.4 * Math.min(2, c.wat)) h = Math.min(h, c.GL - 1.2);
      }
      return h;
    },
    surface: function (c, t) {
      return t.rise >= 30 ? S.SNOW : t.rise >= 18 ? S.ROCK : t.rise >= 9 ? (t.patch > 0.55 ? S.CLUMPS : S.MEADOW) : t.patch > 0.66 ? S.MEADOW : S.GRASS;
    },
    edge: function (c, t) { return t.rise >= 30 ? E.ICE : t.rise >= 12 ? E.ROCK : E.EARTH; },
  };

  /**
   * Vegetation of the ported styles, handed to G.scenery.FLORA (which loads
   * after this file) the first time a map is generated; a recipe already
   * there is left alone.
   */
  MG.FLORA = {
    canyon: [
      { ids: ['tree.pine', 'tree.cypress', 'tree.willow'], density: 0.14, clump: 0.7, surf: [S.GRASS, S.MEADOW] },
      { ids: ['tree.cactus', 'boulder', 'grass.pampas'], density: 0.05, clump: 0.5, surf: [S.REDSOIL, S.DIRT, S.CLUMPS, S.ROCK] },
      { ids: [{ id: 'water.reeds', w: 3 }, { id: 'water.lily', w: 1 }], density: 0.14, perTile: 2, water: true, maxDepth: 3, clump: 0.6, scale: 9, ownedFactor: 1 },
    ],
    desert: [
      { ids: ['tree.cactus'], density: 0.06, clump: 0.5, surf: [S.SAND, S.REDSOIL, S.DIRT] },
      { ids: ['boulder'], density: 0.03, surf: [S.REDSOIL, S.DIRT, S.ROCK] },
      { ids: ['tree.palm', 'grass.pampas'], density: 0.35, surf: [S.GRASS, S.CLUMPS] },
    ],
    valley: [
      { ids: ['tree.oak', 'tree.maple', 'tree.birch', 'tree.apple'], density: 0.11, clump: 0.85, surf: [S.GRASS, S.MEADOW] },
      { ids: ['tree.pine', 'tree.fir'], density: 0.16, clump: 0.6, surf: [S.MEADOW, S.CLUMPS, S.ROCK] },
      { ids: ['tree.snowfir', 'boulder'], density: 0.06, surf: [S.SNOW, S.ROCK] },
      { ids: [{ id: 'water.reeds', w: 3 }, { id: 'water.lily', w: 2 }], density: 0.14, perTile: 2, water: true, maxDepth: 3, clump: 0.6, scale: 9, ownedFactor: 1 },
    ],
  };
  function addFlora() {
    var F = G.scenery && G.scenery.FLORA;
    if (!F) return;
    for (var k in MG.FLORA) if (!F[k]) F[k] = MG.FLORA[k];
  }

  /** Names of the available styles. */
  MG.STYLES = ['plains', 'hills', 'lakeland', 'river', 'mesa', 'island', 'coast', 'bowl', 'forest', 'canyon', 'desert', 'valley'];
  /** Default size in tiles of the flat start field at the park gate (width x depth). */
  MG.FIELD_W = 21;
  MG.FIELD_D = 13;

  /**
   * Build state.map in the given style. Deterministic for (style, seed, size
   * and the other params). May be used as, or from, a scenario generator: it
   * only touches state.map.
   * @param {object} state
   * @param {object} [params]
   * @param {string} [params.style='plains']  one of G.mapgen.STYLES
   * @param {number} [params.seed=1]
   * @param {number} [params.size=64]         tiles per side (8..96)
   * @param {number} [params.relief=1]        hill amplitude multiplier (0 = flat)
   * @param {number} [params.water=1]         water amount multiplier (0 = dry, where the style allows)
   * @param {number[]|string} [params.owned]  [x0, y0, x1, y1] as map fractions, or 'all'
   * @param {number} [params.forSale=6]       width in tiles of the for-sale ring around the owned land
   * @param {object|false} [params.plaza]     {x, y} fractions (default: middle of the owned
   *        rectangle's south side): the start field, flat dry land of w x d tiles (default
   *        FIELD_W x FIELD_D) inside the park north of that point, joined by a flat strip to
   *        the south map edge. {x, y, r}: a round flat spot of radius r * 0.55 * size instead
   * @returns {{style, seed, size, groundZ, waterZ, owned: {x0, y0, x1, y1}, plaza: {x, y} | null,
   *            field: {x0, y0, x1, y1} | null}}  (tile coordinates; heights in zu; field = the
   *          rectangle of tiles that is guaranteed flat, dry and at groundZ)
   */
  MG.generate = function (state, params) {
    var p = params || {};
    addFlora();
    var name = STYLE[p.style] ? p.style : 'plains', st = STYLE[name];
    var seed = p.seed === undefined ? 1 : p.seed | 0;
    var rng = G.makeRng((Math.imul(seed, 0x9e3779b1) ^ hashStr(name)) >>> 0);
    var m = M.create(state, p.size || C.DEFAULT_MAP, p.size || C.DEFAULT_MAP, { base: 8, own: C.OWN_NONE });
    var size = m.w, vw = size + 1, STEP = C.LAND_STEP;
    var n3 = MG.makeNoise(rng, 3), n7 = MG.makeNoise(rng, 7), n14 = MG.makeNoise(rng, 14), n28 = MG.makeNoise(rng, 28);
    var c = {
      GL: 4, size: size, rng: rng,
      rel: p.relief === undefined ? 1 : Math.max(0, p.relief),
      wat: p.water === undefined ? 1 : Math.max(0, p.water),
      f: function (u, w) { return 0.5 * n3(u, w) + 0.28 * n7(u, w) + 0.15 * n14(u, w) + 0.07 * n28(u, w); },
      a: MG.makeNoise(rng, 5), b: MG.makeNoise(rng, 9), p: MG.makeNoise(rng, 11),
      mark: {},
    };
    if (st.init) st.init(c);

    // Owned rectangle (tiles) and the plaza / approach mask.
    var of = p.owned === 'all' ? [0, 0, 1, 1] : (p.owned && p.owned.length === 4 ? p.owned : [0.2, 0.2, 0.8, 0.8]);
    var ox0 = Math.max(0, Math.floor(of[0] * size)), oy0 = Math.max(0, Math.floor(of[1] * size));
    var ox1 = Math.min(size - 1, Math.ceil(of[2] * size) - 1), oy1 = Math.min(size - 1, Math.ceil(of[3] * size) - 1);
    var pz = p.plaza === false ? null : (p.plaza || { x: (of[0] + of[2]) / 2, y: Math.min(of[3], 0.97) });
    // The start field: flat dry land at ground level inside the park, north of
    // the plaza point, plus a flat strip from there to the south map edge
    // for the access road. Default: FIELD_W x FIELD_D tiles (room for a
    // street and a few rides without earthworks), never more than about half
    // the owned land; plaza.w / plaza.d set it in tiles. A plaza with `r`
    // is a round one instead (radius r * 0.55 * size tiles, at least 2.5).
    var round = pz && pz.r ? Math.max(2.5, pz.r * 0.55 * size) : 0;
    var fhw = pz ? Math.min(pz.w || MG.FIELD_W, Math.max(5, (ox1 - ox0 + 1) * 0.62)) / 2 : 0;
    var fdep = pz ? Math.min(pz.d || MG.FIELD_D, Math.max(5, (oy1 - oy0 + 1) * 0.45)) : 0;
    c.keep = function (u, w) {              // 1 inside the field / approach, 0 well outside
      if (!pz) return 0;
      // The flat part is followed by 4.5 tiles of transition: wide enough for
      // the one-step-per-tile relaxation not to erode it.
      var dx = Math.abs(u - pz.x) * size, dn = (pz.y - w) * size;     // tiles off the axis, tiles north of the plaza
      if (round) {
        var dy = dn > 0 ? dn : 0;                                     // south of the plaza: a strip
        return 1 - smooth(round, round + 4.5, Math.sqrt(dx * dx + dy * dy));
      }
      var qx = Math.max(0, dx - fhw), qy = Math.max(0, dn - fdep, -dn);
      var field = 1 - smooth(0, 4.5, Math.sqrt(qx * qx + qy * qy));
      var strip = dn > 0 ? 0 : 1 - smooth(2.5, 7, dx);
      return Math.max(field, strip);
    };

    var v = [], x, y, i;
    for (y = 0; y < vw; y++) {
      for (x = 0; x < vw; x++) {
        var u = x / size, w = y / size;
        var d = Math.max(Math.abs(u - 0.5), Math.abs(w - 0.5)) * 2;
        var r = Math.sqrt((u - 0.5) * (u - 0.5) + (w - 0.5) * (w - 0.5)) * 2;
        var h = st.height(u, w, c, d, r), k = c.keep(u, w);
        if (k > 0) h = lerp(h, c.GL, k);
        v.push(Math.max(0, Math.min(27, Math.round(h))));
      }
    }
    MG.applyVertexHeights(state, v);
    if (st.post) st.post(c, m);

    var GZ = c.GL * STEP, WZ = GZ - 1, wet = c.wat > 0 || st.sea;
    for (i = 0; i < size * size; i++) m.water[i] = wet && m.base[i] < WZ ? WZ : 0;
    // Distance (tiles, up to 3) from every tile to the nearest water, for beaches.
    var dist = [], pass;
    for (i = 0; i < size * size; i++) dist.push(m.water[i] ? 0 : 9);
    for (pass = 1; pass <= 3; pass++) {
      for (i = 0; i < size * size; i++) {
        if (dist[i] !== 9) continue;
        x = i % size;
        if ((x > 0 && dist[i - 1] === pass - 1) || (x < size - 1 && dist[i + 1] === pass - 1) ||
          (i >= size && dist[i - size] === pass - 1) || (i < size * size - size && dist[i + size] === pass - 1)) dist[i] = pass;
      }
    }
    var t = { u: 0, w: 0, rise: 0, patch: 0, mark: 0 };
    for (y = 0; y < size; y++) {
      for (x = 0; x < size; x++) {
        i = y * size + x;
        t.u = (x + 0.5) / size; t.w = (y + 0.5) / size;
        t.rise = m.base[i] - GZ;
        t.patch = 0.6 * c.p(t.u, t.w) + 0.4 * n28(t.w, t.u);
        t.mark = c.mark[i] || 0;
        var sf;
        if (m.water[i]) sf = S.SAND;
        else {
          sf = st.surface(c, t);
          // beaches: low dry tiles next to water, wider along a sea
          if (!t.mark && m.base[i] <= GZ + (st.sea ? 2 : 0) && dist[i] <= (st.sea ? (t.patch > 0.5 ? 3 : 2) : 1)) sf = S.SAND;
        }
        m.surf[i] = sf;
        m.edge[i] = st.edge ? st.edge(c, t) : (t.rise >= 12 ? E.ROCK : E.EARTH);
        var ring = p.forSale === undefined ? 6 : p.forSale | 0;
        var inPark = x >= ox0 && x <= ox1 && y >= oy0 && y <= oy1;
        var inRing = x >= ox0 - ring && x <= ox1 + ring && y >= oy0 - ring && y <= oy1 + ring;
        m.own[i] = inPark ? C.OWN_OWNED : (inRing ? C.OWN_FOR_SALE : C.OWN_NONE);
      }
    }
    var plaza = pz ? { x: Math.min(size - 1, Math.floor(pz.x * size)), y: Math.min(size - 1, Math.floor(pz.y * size)) } : null, field = null;
    if (pz) {
      // tiles whose four vertices all lie in the flat part
      var hw = round ? round * 0.7 : fhw, dep = round ? round * 0.7 : fdep, cx = pz.x * size, cy = pz.y * size;
      field = {
        x0: Math.max(0, Math.ceil(cx - hw)), x1: Math.min(size - 1, Math.floor(cx + hw) - 1),
        y0: Math.max(0, Math.ceil(cy - dep)), y1: Math.min(size - 1, Math.floor(cy) - 1),
      };
    }
    return {
      style: name, seed: seed, size: size, groundZ: GZ, waterZ: wet ? WZ : 0,
      owned: { x0: ox0, y0: oy0, x1: ox1, y1: oy1 }, plaza: plaza, field: field,
    };
  };

  /**
   * A generator function (state, scenario) for G.newGame / a scenario's
   * `generator` field. Seed and size default to the scenario's.
   */
  MG.generator = function (params) {
    return function (state, scenario) {
      var p = G.util.assign({}, params || {});
      if (p.seed === undefined) p.seed = scenario && scenario.seed;
      if (!p.size) p.size = scenario && scenario.mapSize;
      return MG.generate(state, p);
    };
  };

  /**
   * Both halves of a generated landscape for a scenario definition:
   *   var plan = G.mapgen.plan({style: 'forest', flora: 1});
   *   scenario = { entrance: 'none', generator: plan.generator,
   *                setup: function (state, sc) { G.paths.installEntrance(plan.entrance()); plan.setup(); ... } }
   * `generator` builds the map; `setup` plants the style's vegetation through
   * G.scenery.plantStyle (params.flora = density multiplier, 0 = none).
   * plan.info is the result of the last generate call.
   */
  MG.plan = function (params) {
    var plan = {
      info: null,
      generator: function (state, scenario) {
        plan.info = MG.generator(params)(state, scenario);
      },
      /**
       * Where the park gate belongs on this landscape, for
       * G.paths.installEntrance: the first tile outside the park south of
       * the plaza, facing north into it. Null without a plaza. Use it in
       * scenario.setup with `entrance: 'none'` in the scenario, before
       * plan.setup() so that the planting keeps clear of the road.
       */
      entrance: function () {
        var pl = plan.info && plan.info.plaza;
        if (!pl) return null;
        var y = pl.y;
        while (M.inBounds(pl.x, y + 1) && M.isOwned(pl.x, y)) y++;
        return M.isOwned(pl.x, y) ? null : { x: pl.x, y: y, dir: 0 };
      },
      setup: function () {
        var fl = params && params.flora !== undefined ? params.flora : 1;
        if (!plan.info || !fl || !G.scenery || !G.scenery.plantStyle) return 0;
        // keep the approach clear and the start field open: one tree in four there
        var pl = plan.info.plaza, f = plan.info.field;
        return G.scenery.plantStyle(plan.info.style, {
          seed: plan.info.seed, density: fl,
          avoid: pl ? function (x, y) {
            if (Math.abs(x - pl.x) <= 3 && y >= pl.y - 3) return true;
            return !!f && x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 && G.util.hash(x, y, 77) % 4 !== 0;
          } : null,
        });
      },
    };
    return plan;
  };

  G.i18n.add({
    en: { 'scn.style.canyon': 'Canyon', 'scn.style.desert': 'Desert', 'scn.style.valley': 'Mountain valley' },
    zh: { 'scn.style.canyon': '峡谷', 'scn.style.desert': '沙漠', 'scn.style.valley': '山谷' },
  });

  /**
   * Dev helper: start a game on a generated landscape with its vegetation.
   * G.debug.landscape('river', {seed, size, noMoney, relief, water, flora}) -> generate() info
   */
  G.debug.landscape = function (style, o) {
    o = o || {};
    var plan = MG.plan({ style: style, relief: o.relief, water: o.water, flora: o.flora });
    G.newGame({
      seed: o.seed === undefined ? 1 : o.seed, mapSize: o.size || C.DEFAULT_MAP, noMoney: !!o.noMoney,
      scenario: { generator: plan.generator, setup: plan.setup },
    });
    return plan.info;
  };
})();
