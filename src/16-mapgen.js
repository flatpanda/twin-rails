// 16-mapgen.js -- seeded procedural map generators (G.mapgen).
// The sandbox generator makes gentle hills, a lake, an owned rectangle and a
// flat start field for the park gate.
// SIM LAYER: no DOM access. Generators use their own G.makeRng so the sim
// RNG stream is not consumed.
(function () {
  'use strict';
  var G = globalThis.G;
  var M = G.map;

  /** Smooth value noise on an n x n lattice; returns f(u, v) for u, v in [0, 1]. */
  function makeNoise(rng, n) {
    var g = [], m = n + 1;
    for (var i = 0; i < m * m; i++) g.push(rng.float());
    return function (u, v) {
      var x = u * n, y = v * n;
      var x0 = Math.max(0, Math.min(n - 1, Math.floor(x))), y0 = Math.max(0, Math.min(n - 1, Math.floor(y)));
      var fx = Math.max(0, Math.min(1, x - x0)), fy = Math.max(0, Math.min(1, y - y0));
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      var a = g[y0 * m + x0], b = g[y0 * m + x0 + 1], c = g[(y0 + 1) * m + x0], d = g[(y0 + 1) * m + x0 + 1];
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    };
  }
  function smooth(e0, e1, x) {
    var t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  /**
   * Turn a (w+1) x (h+1) grid of vertex heights (in land steps) into tile
   * shapes. The grid is first relaxed so neighbouring vertices differ by at
   * most one step, which guarantees every tile is a valid slope shape.
   * @param {object} state  target state (state.map must exist with size w x h)
   * @param {number[]} v    vertex heights, row-major, (w+1) per row
   */
  function applyVertexHeights(state, v) {
    var m = state.map, w = m.w, h = m.h, vw = w + 1, vh = h + 1, x, y, i;
    for (var pass = 0; pass < 2; pass++) {
      for (y = 0; y < vh; y++) {
        for (x = 0; x < vw; x++) {
          i = y * vw + x;
          if (x > 0 && v[i] > v[i - 1] + 1) v[i] = v[i - 1] + 1;
          if (y > 0 && v[i] > v[i - vw] + 1) v[i] = v[i - vw] + 1;
        }
      }
      for (y = vh - 1; y >= 0; y--) {
        for (x = vw - 1; x >= 0; x--) {
          i = y * vw + x;
          if (x < vw - 1 && v[i] > v[i + 1] + 1) v[i] = v[i + 1] + 1;
          if (y < vh - 1 && v[i] > v[i + vw] + 1) v[i] = v[i + vw] + 1;
        }
      }
    }
    var S = G.C.LAND_STEP;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        i = y * vw + x;
        var s = M.shapeFromCorners(v[i] * S, v[i + 1] * S, v[i + vw + 1] * S, v[i + vw] * S);
        if (!s) s = { base: Math.min(v[i], v[i + 1], v[i + vw + 1], v[i + vw]) * S, slope: 0 };
        m.base[y * w + x] = s.base;
        m.slope[y * w + x] = s.slope;
      }
    }
  }

  // Owned rows / columns of the sandbox map and its start field (tiles).
  function sandboxPark(size) { return { p0: Math.floor(size * 0.19), p1: Math.ceil(size * 0.81) - 1 }; }
  function sandboxField(size) {
    var pk = sandboxPark(size), n = pk.p1 - pk.p0 + 1, MG = G.mapgen;
    var w = Math.min(MG.FIELD_W || 21, Math.max(5, Math.round(n * 0.62))), d = Math.min(MG.FIELD_D || 13, Math.max(5, Math.round(n * 0.45)));
    var x0 = Math.round((pk.p0 + pk.p1 + 1 - w) / 2);
    return { x0: x0, y0: pk.p0, x1: x0 + w - 1, y1: pk.p0 + d - 1 };
  }

  G.mapgen = {
    makeNoise: makeNoise,
    applyVertexHeights: applyVertexHeights,
    /** Start field of a sandbox map of this size: {x0, y0, x1, y1} (tiles, inclusive). */
    sandboxField: sandboxField,

    /** Completely flat, fully owned map (tests, scenario bases). */
    flat: function (state, scenario) {
      var size = (scenario && scenario.mapSize) || G.C.DEFAULT_MAP;
      M.create(state, size, size, { base: 6, own: G.C.OWN_OWNED });
    },

    /**
     * Sandbox map: gentle hills (flatter towards the middle), one lake at
     * water level 5 zu next to ground level 6 zu, sand shores, rocky peaks,
     * an owned central rectangle with a for-sale ring around it, and a start
     * field: flat dry land at ground level in the middle of the park's north
     * side (FIELD_W x FIELD_D tiles, see 17-mapgen.js) with a flat dry strip
     * from there to the north map edge. G.paths.autoEntrance scores that
     * spot best, so the gate of a sandbox park stands there, looking south.
     * G.mapgen.sandboxField(size) names the rectangle.
     */
    sandbox: function (state, scenario) {
      var size = (scenario && scenario.mapSize) || G.C.DEFAULT_MAP;
      var seed = (scenario && scenario.seed) | 0;
      var rng = G.makeRng(seed ^ 0x5bd1e995);
      var m = M.create(state, size, size, { base: 6, own: G.C.OWN_NONE });
      size = m.w;
      var n4 = makeNoise(rng, 4), n8 = makeNoise(rng, 8), n16 = makeNoise(rng, 16), nb = makeNoise(rng, 6);
      var GL = 3;                                   // ground level in steps
      var WATER = GL * 2 - 1;                       // water level in zu
      var lx = 0.5 + (rng.chance(0.5) ? 1 : -1) * rng.uniform(0.09, 0.17);
      rng.chance(0.5);                              // (one draw kept so that the number stream stays as it was)
      var ly = 0.5 + rng.uniform(0.09, 0.17);       // the lake lies in the south half: the start field is in the north
      var lr = rng.uniform(0.10, 0.14);
      var vw = size + 1, v = [], lake = [], x, y, i;
      var fl = sandboxField(size), fcx = (fl.x0 + fl.x1 + 1) / 2, fhw = (fl.x1 - fl.x0 + 1) / 2, fd = fl.y1 - fl.y0 + 1;
      for (y = 0; y < vw; y++) {
        for (x = 0; x < vw; x++) {
          var u = x / size, w = y / size;
          var f = 0.55 * n4(u, w) + 0.3 * n8(u, w) + 0.15 * n16(u, w);
          var d = Math.max(Math.abs(u - 0.5), Math.abs(w - 0.5)) * 2;
          var amp = 0.3 + 0.7 * smooth(0.5, 0.98, d);
          var hgt = GL + Math.max(0, f - 0.43) * 13 * amp;
          var dist = Math.sqrt((u - lx) * (u - lx) + (w - ly) * (w - ly));
          var lf = 1 - dist / (lr * (0.7 + 0.6 * nb(u, w)));
          if (lf > -0.7) hgt = GL + (hgt - GL) * (1 - smooth(-0.7, -0.1, lf));
          if (lf > 0) hgt = GL - 0.6 - lf * 4;
          // start field and approach strip (4.5 tiles of transition around the flat part)
          var dx = Math.abs(x - fcx), dn = y - fl.y0;
          var qx = Math.max(0, dx - fhw), qy = Math.max(0, dn - fd, -dn);
          var keep = Math.max(1 - smooth(0, 4.5, Math.sqrt(qx * qx + qy * qy)), dn > 0 ? 0 : 1 - smooth(2.5, 7, dx));
          if (keep > 0) { hgt = GL + (hgt - GL) * (1 - keep); lf += (-1 - lf) * keep; }      // no lake, and no shore sand, on the field
          v.push(Math.max(0, Math.round(hgt)));
          lake.push(lf);
        }
      }
      applyVertexHeights(state, v);
      var pk = sandboxPark(size), p0 = pk.p0, p1 = pk.p1, ring = 5;
      for (y = 0; y < size; y++) {
        for (x = 0; x < size; x++) {
          i = y * size + x;
          var b = m.base[i], lfv = lake[y * vw + x];
          if (b < WATER) m.water[i] = WATER;
          var patch = n16(x / size, y / size) * 0.6 + nb(y / size, x / size) * 0.4;
          var s = M.SURF.GRASS;
          if (b < WATER || (lfv > -0.16 && b <= GL * 2)) s = M.SURF.SAND;
          else if (b >= 20) s = M.SURF.ROCK;
          else if (patch > 0.62) s = M.SURF.MEADOW;
          m.surf[i] = s;
          m.edge[i] = b >= 18 ? M.EDGE.ROCK : M.EDGE.EARTH;
          var inPark = x >= p0 && x <= p1 && y >= p0 && y <= p1;
          var inRing = x >= p0 - ring && x <= p1 + ring && y >= p0 - ring && y <= p1 + ring;
          m.own[i] = inPark ? G.C.OWN_OWNED : (inRing ? G.C.OWN_FOR_SALE : G.C.OWN_NONE);
        }
      }
    },
  };
})();
