// 76-classic-themes.ui.js -- classic art for the scenery pieces Lift Hill
// Tycoon (game A) never had. UI LAYER. Stage 5 carry-over of K-CL-SCENERY
// (docs/fusion/PLAN.md 4.3, docs/fusion-ports.md `a-scenery-themes`).
//
// Until stage 4 these ids reached the classic skin through the flat art and
// the pixelise finish. Here each one is painted natively in A's manner, on
// the Buf raster and A's Iso helper of 74-classic-core.ui.js (2 px per L-px,
// ramps with A's 2x2 dither, the dark outline pass), with the painters and
// the `obj` / `wall` registration of 76-classic-scenery.ui.js (C.scenKit):
//   * the landmarks, B's five themed sets (gear, reef, story, star) and the
//     big pieces of the pirate, spooky and jungle sets, at their full
//     footprint (a larger scratch per piece, `box`);
//   * the small ornaments, water pieces and beds;
//   * gates, arches and fences as new styles of A's wall painter.
// Geometry follows the flat art of 36-scenery.ui.js / 37-scenery-more.ui.js
// (same footprints, heights within the flat boxes, which are reused), so a
// piece reads as the same object in either skin. Coordinates: Iso local
// tiles from the footprint centre, z in zu (8 L-px), as the flat pen.
//
// Nothing here touches the sim; at load the file only fills the classic
// skin's scenery table.
(function () {
  'use strict';
  const G = globalThis.G, C = G.classic;
  if (!C || !C.scenKit || !G.skins) return;
  const K = C.scenKit;
  const { ramp, sh, hn, rng, pk, pkc, unpk, Iso } = C;
  const { CS, obj, wall, STYLES, prism, pane, lines, dot, layers, sideF, U, ipoly, faceIdx, rotN,
    basin, jet, waterEll, rock, flowerBed, c01, sOrder, SAX, SAY, IRON, STONE, MARBLE, WOOD, WOOD_D } = K;
  const BRASS = '#c8a032', COPPER = '#b8733a', TEAL = '#27b3a7', WHITE = '#f2efe6';
  const TAU = Math.PI * 2;

  // ------------------------------------------------------------ helpers
  // The flat boxes [r, hz] of these pieces (A(...) in 36-scenery.ui.js /
  // 37-scenery-more.ui.js; those files load after this one, so their table
  // is still empty here; test/classic-themes.test.mjs keeps the two equal).
  const FLAT_BOX = {
    'landmark.beacon': [0, 37], 'landmark.orrery': [0, 27], 'landmark.glasshouse': [0, 25],
    'pavilion': [0, 12], 'statue.modern': [30, 8.8], 'clock.post': [14, 9.4], 'obelisk': [14, 11],
    'flag': [22, 11], 'lamp.stone': [16, 5.4], 'birdbath': [16, 3.4], 'grass.pampas': [14, 4],
    'bed.sunflower': [32, 5], 'bed.wild': [32, 2.4], 'fountain.pool': [32, 2.4], 'fountain.ring': [30, 7.4],
    'water.jet': [30, 12], 'water.arcs': [32, 5.6], 'water.ducks': [30, 4.2], 'water.lily': [16, 1],
    'water.buoy': [16, 3.2], 'gear.cogs': [16, 4], 'gear.vent': [16, 10], 'gear.plates': [32, 1.4],
    'gear.gauge': [16, 6.2], 'gear.turret': [30, 13.4], 'gear.boiler': [0, 12], 'gear.engine': [0, 22],
    'reef.coral': [16, 4.6], 'reef.shell': [16, 3.2], 'reef.pool': [32, 1.8], 'reef.light': [22, 15],
    'reef.arch': [0, 11], 'reef.wreck': [0, 13.5], 'story.stump': [18, 4.4], 'story.sign': [18, 6.2],
    'story.ring': [32, 2], 'story.cottage': [0, 13], 'story.keep': [0, 24], 'star.crater': [32, 2],
    'star.robot': [16, 6.6], 'star.pad': [32, 1.4], 'star.dome': [30, 7.4], 'star.beacon': [18, 13.4],
    'star.dish': [0, 12.5], 'star.rocket': [0, 27], 'pirate.chest': [16, 3.2], 'pirate.flag': [22, 13],
    'pirate.lookout': [0, 15], 'spooky.lamp': [16, 8.4], 'spooky.crypt': [0, 13], 'jungle.torch': [12, 6.6],
    'jungle.ruin': [30, 7], 'jungle.temple': [0, 14.4], 'hedge.arch': [0, 7], 'arch.brick': [0, 8.2],
    'wall.planter': [0, 3], 'gear.fence': [0, 3], 'gear.arch': [0, 9.2], 'reef.fence': [0, 3],
    'reef.gate': [0, 9], 'story.fence': [0, 3], 'story.gate': [0, 9], 'star.gate': [0, 9],
    'spooky.gate': [0, 9], 'jungle.gate': [0, 8.4],
  };
  const flatArt = (id) => { const q = FLAT_BOX[id]; return q ? { r: q[0], hz: q[1] } : { r: 14, hz: 4 }; };
  const RC = {};
  const R = (c) => RC[c] || (RC[c] = ramp(c));
  /** painters drawn back to front: list of [x, y, fn] in local tiles, sorted by the view's depth */
  function zs(sd, list) {
    list.map((q) => { const r = rotN(q[0], q[1], sd); return [r[0] + r[1], q[2]]; })
      .sort((a, b) => a[0] - b[0]).forEach((q) => q[1]());
  }
  const front = (sd, nx, ny) => faceIdx(nx, ny, sd) > 0;
  const box = (I, x0, y0, z0, x1, y1, z1, c, o) => I.box(x0, y0, z0, x1, y1, z1, R(c), o);
  const cyl = (I, x, y, z0, z1, r, c, o) => I.cyl(x, y, z0, z1, r, R(c), o);
  const cone = (I, x, y, z0, z1, r, c, o) => I.cyl(x, y, z0, z1, r, R(c), Object.assign({ r1: 0, noTop: true }, o));
  const ball = (I, x, y, z, r, c, o) => I.ball(x, y, z, r, R(c), o);
  /** a thick line between two local points (w device px) */
  // (with a speckle of a darker tone per L-px, as A's poles and beams have)
  const seg = (I, a, b, w, c) => {
    const p = I.P(a[0], a[1], a[2]), q = I.P(b[0], b[1], b[2]), k = typeof c === 'string' ? pkc(c) : c, kd = C.dk(k, 3);
    I.b.tline(p[0], p[1], q[0], q[1], w, (x, y) => (hn(x >> 1, y >> 1, 9) < 0.2 ? kd : k));
  };
  /** round cap from z up by h (stacked slices) */
  function dome(I, x, y, z, r, h, c) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, r0 = r * Math.sqrt(1 - t0 * t0), r1 = r * Math.sqrt(1 - t1 * t1);
      I.cyl(x, y, z + h * t0, z + h * t1, r0, R(c), { r1: Math.max(0.001, r1), noTop: i < n - 1 });
    }
  }
  /** translucent fill: the colour mixed over what is drawn (glass) */
  // (with the glass material's diagonal glints)
  function glass(b, pts, rgb, a) {
    b.poly(pts, (x, y) => {
      const o = b.get(x, y), f = TX ? TX.matF('glass', x >> 1, y >> 1, 0) : 1, g = (v) => Math.min(255, v + (255 - v) * (f - 1));
      if (!o) return pk(g(rgb[0]), g(rgb[1]), g(rgb[2]), f > 1 ? 190 : 150);
      const u = unpk(o);
      return pk(g(u[0] + (rgb[0] - u[0]) * a), g(u[1] + (rgb[1] - u[1]) * a), g(u[2] + (rgb[2] - u[2]) * a), 255);
    });
  }
  /**
   * a flat polygon in local coordinates, shaded by a ramp step with the
   * texture of material mat (default A's soft mottle; 'plain': none). Rows of a
   * sloped material follow the polygon's first level edge.
   */
  const TX = C.tex;
  function ip(I, pts, c, i, mat) {
    i = i == null ? 5 : i;
    if (mat === 'plain' || !TX) { ipoly(I, pts, R(c)[i]); return; }
    mat = mat || 'mottle';
    let sl = 0;
    if (TX.SLOPED[mat]) {
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k], q = pts[(k + 1) % pts.length];
        if (Math.abs(p[2] - q[2]) > 1e-6 || (p[0] === q[0] && p[1] === q[1])) continue;
        const a = I.P(p[0], p[1], p[2]), z = I.P(q[0], q[1], q[2]);
        sl = TX.slopeOf(z[0] - a[0], z[1] - a[1]);
        break;
      }
    }
    ipoly(I, pts, TX.bufTex(R(c), i, mat, sl));
  }
  /** a flag of colour col on a pole at (x, y) from z0 to z1, flying towards +x of the view */
  function flag(I, sd, x, y, z1, w, h, col, mark) {
    seg(I, [x, y, 0], [x, y, z1 + 0.6], 3, IRON);
    const d = rotN(1, 0, (4 - sd) & 3), fx = d[0] * w, fy = d[1] * w;
    ip(I, [[x, y, z1], [x + fx, y + fy, z1 - 0.3], [x + fx * 1.05, y + fy * 1.05, z1 - h - 0.2], [x, y, z1 - h]], col, 5, 'canvas');
    if (mark) { const c = I.P(x + fx * 0.5, y + fy * 0.5, z1 - h / 2 - 0.15); I.b.ell(c[0], c[1], 4, 4, pkc(mark)); }
    ball(I, x, y, z1 + 0.7, 0.04, BRASS);
  }

  /** a patch of sea sand round the footprint centre (radius in tiles) */
  function sand(I, b, r) {
    const c = I.P(0, 0, 0), Sd = R('#e6d6a2');
    b.ell(c[0], c[1], r * 90, r * 45, (x, y, dx, dy, d) => (d > 0.8 && hn(x >> 1, y >> 1, 9) < (d - 0.8) * 5 ? 0 : sh(Sd, c01(0.55 + (hn(x >> 1, y >> 1, 3) - 0.5) * 0.25), x, y)));
  }

  // ---------------------------------------------------------- registration
  // Big pieces: the scratch is the flat sprite box of the footprint
  // (36-scenery.ui.js spec()) at 2 px per L-px; small pieces use A's.
  function bigBox(w, d, hz) {
    const half = (w + d) / 2, ax = 2 * (half * 32 + 10), ay = 2 * (hz * 8 + half * 16 + 8);
    return [ax * 2, ay + 2 * (half * 16 + 10), ax, ay];
  }
  /** piece id painted by paint(I, b, sd, fr, col); opt: obj options plus w, d (big footprint) */
  function piece(id, paint, opt) {
    opt = Object.assign({}, opt);
    const fa = flatArt(id), hz = opt.hz || fa.hz, r = opt.r || fa.r;
    const bx = opt.w ? bigBox(opt.w, opt.d, hz) : null, ax = bx ? bx[2] : SAX, ay = bx ? bx[3] : SAY;
    if (bx) opt.box = bx;
    // (then A's speckle on whatever is still a plain block: G.classic.tex.speckle)
    obj(id, (col, drained) => ({ draw(b, sd, fr) { paint(Iso(b, ax, ay, sd), b, sd, fr, col || opt.col, drained); if (TX) TX.speckle(b, 17); } }), r, hz, opt);
    CS[id].classic.theme = true;
  }

  // ================================================================ landmarks
  piece('landmark.beacon', (I, b, sd, fr, col) => {
    const band = col || '#e8483f';
    cyl(I, 0, 0, 0, 0.8, 1.4, '#ddd7c9');
    cyl(I, 0, 0, 0.8, 1.6, 1.15, '#e6e0d2');
    const items = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((q, n) => [q[0], q[1], () => {
      const x = q[0] * 0.86, y = q[1] * 0.86;
      seg(I, [x, y, 1.6], [x, y, 9.5], 3, IRON);
      const p = I.P(x, y, 9.5), s = n & 1 ? 1 : -1;
      b.poly([[p[0], p[1]], [p[0] + 14 * s, p[1] + 5], [p[0], p[1] + 10]], R(n & 1 ? BRASS : band)[5]);
    }]);
    items.push([0, 0, () => {
      for (let i = 0; i < 5; i++) {
        const r0 = 0.7 - 0.06 * i, r1 = 0.7 - 0.06 * (i + 1);
        cyl(I, 0, 0, 1.6 + 4.4 * i, 1.6 + 4.4 * (i + 1), r0, i & 1 ? band : WHITE, { r1, noTop: i < 4 });
      }
      cyl(I, 0, 0, 23.6, 24.2, 0.62, '#565b68');
      cyl(I, 0, 0, 24.2, 28.2, 0.34, '#fff3b0', { bias: 0.15 });
      for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU; seg(I, [Math.cos(a) * 0.35, Math.sin(a) * 0.35, 24.2], [Math.cos(a) * 0.35, Math.sin(a) * 0.35, 28.2], 2, IRON); }
      cyl(I, 0, 0, 28.2, 28.8, 0.44, '#565b68');
      cone(I, 0, 0, 28.8, 32.4, 0.46, band);
      ball(I, 0, 0, 32.9, 0.07, BRASS);
      seg(I, [0, 0, 33.2], [0, 0, 35.6], 2, IRON);
    }]);
    zs(sd, items);
  }, { w: 3, d: 3, sym: true });

  piece('landmark.orrery', (I, b, sd) => {
    cyl(I, 0, 0, 0, 0.7, 1.42, '#4b5262');
    cyl(I, 0, 0, 0.7, 1.2, 1.2, '#39404e', { top: (x, y, dx, dy) => sh(R('#39404e'), c01(0.45 - 0.1 * dx + (hn(x >> 2, y >> 2, 3) - 0.5) * 0.1), x, y) });
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU, r0 = i % 4 === 0 ? 0.45 : 0.85;
      seg(I, [Math.cos(a) * r0, Math.sin(a) * r0, 1.22], [Math.cos(a) * 1.12, Math.sin(a) * 1.12, 1.22], i % 4 ? 1.5 : 3, i % 4 ? '#8f97a8' : BRASS);
    }
    cone(I, 0, 0, 1.2, 4, 0.3, BRASS);
    cyl(I, 0, 0, 4, 14.5, 0.1, IRON);
    const Z = 16.5, rings = [[1.0, 0.5, 0, '#c0402a', '#d8302a'], [1.3, -0.35, 1, BRASS, '#3a7ae0'], [1.6, 0.2, 2, '#b8733a', '#3aa060']];
    const pts = (r, tilt, k) => {
      const out = [];
      for (let i = 0; i <= 48; i++) {
        const t = i / 48 * TAU, x0 = Math.cos(t) * r, y0 = Math.sin(t) * r * Math.cos(tilt), z0 = Math.sin(t) * r * Math.sin(tilt) * 6;
        const xy = rotN(x0, y0, k);
        out.push([xy[0], xy[1], Z + z0]);
      }
      return out;
    };
    const near = (q) => { const r = rotN(q[0], q[1], sd); return r[0] + r[1] > 0; };
    const draw = (wantNear) => rings.forEach(([r, tilt, k, c, planet]) => {
      const ps = pts(r, tilt, k);
      for (let i = 0; i < 48; i++) if (near(ps[i]) === wantNear) seg(I, ps[i], ps[i + 1], 3, R(c)[5]);
      const pp = ps[(k * 13 + 7) % 48];
      if (near(pp) === wantNear) ball(I, pp[0], pp[1], pp[2], 0.09, planet);
    });
    draw(false);
    const s = I.P(0, 0, Z);
    b.ell(s[0], s[1], 44, 44, (x, y, dx, dy, d) => (b.get(x, y) || d < 0.6 ? 0 : (hn(x, y, 5) < 0.25 ? pk(255, 236, 150, 255) : 0)));
    ball(I, 0, 0, Z - 2.5, 0.34, '#f2c43a', { bias: 0.15 });
    draw(true);
    seg(I, [0, 0, Z + 2], [0, 0, Z + 7], 2, IRON);
    ball(I, 0, 0, Z + 7.3, 0.05, BRASS);
  }, { w: 3, d: 3, sym: true });

  piece('landmark.glasshouse', (I, b, sd, fr, col) => {
    const trim = col || TEAL, HX = 1.9, HY = 1.35, WZ = 8, RZ = 9, Z0 = 0.6, GL = [190, 226, 238];
    box(I, -2, -1.5, 0, 2, 1.5, Z0, '#c9c6bd');
    ip(I, [[-HX, -HY, Z0 + 0.02], [HX, -HY, Z0 + 0.02], [HX, HY, Z0 + 0.02], [-HX, HY, Z0 + 0.02]], '#4f8a5a', 4, 'grass');
    // a section of the vault: the walls and the arch across y, at x
    const arc = (x) => { const o = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI; o.push([x, Math.cos(a) * HY, Z0 + WZ + Math.sin(a) * RZ]); } return o; };
    const end = (x) => [[x, HY, Z0]].concat(arc(x), [[x, -HY, Z0]]);
    const isFront = (nx, ny) => { const r = rotN(nx, ny, sd); return r[0] + r[1] > 0; };
    const ribs = (pts, close) => { for (let i = 0; i + 1 < pts.length; i++) seg(I, pts[i], pts[i + 1], 2, '#f4f8fa'); if (close) seg(I, pts[pts.length - 1], pts[0], 2, '#f4f8fa'); };
    const pane2 = (pts) => glass(b, pts.map((q) => I.P(q[0], q[1], q[2])), GL, 0.42);
    const side = (y) => { const q = [[-HX, y, Z0], [HX, y, Z0], [HX, y, Z0 + WZ], [-HX, y, Z0 + WZ]]; pane2(q); ribs(q, true); for (let i = 1; i < 6; i++) { const x = -HX + i * 2 * HX / 6; seg(I, [x, y, Z0], [x, y, Z0 + WZ], 2, '#f4f8fa'); } };
    const endF = (x) => { const q = end(x); pane2(q); ribs(q, true); seg(I, [x, 0, Z0], [x, 0, Z0 + WZ + RZ], 2, '#f4f8fa'); };
    // back faces, the plants, the roof, then the front faces
    if (!isFront(0, 1)) side(HY); if (!isFront(0, -1)) side(-HY);
    if (!isFront(1, 0)) endF(HX); if (!isFront(-1, 0)) endF(-HX);
    zs(sd, [[-1, -0.5], [0.6, 0.4], [-0.2, 0.6], [1.2, -0.5]].map((q, n) => [q[0], q[1], () => {
      seg(I, [q[0], q[1], Z0], [q[0] + 0.1, q[1], Z0 + 7 + n], 4, R('#7a5a3a')[4]);
      const t = I.P(q[0] + 0.1, q[1], Z0 + 7 + n);
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; b.tline(t[0], t[1], t[0] + Math.cos(a) * 22, t[1] + Math.sin(a) * 9 + 6, 5, R('#3f9a4a')[k & 1 ? 4 : 6]); }
    }]));
    for (let j = 0; j < 12; j++) {
      const a0 = j / 12 * Math.PI, a1 = (j + 1) / 12 * Math.PI;
      const p0 = [Math.cos(a0) * HY, Z0 + WZ + Math.sin(a0) * RZ], p1 = [Math.cos(a1) * HY, Z0 + WZ + Math.sin(a1) * RZ];
      pane2([[-HX, p0[0], p0[1]], [HX, p0[0], p0[1]], [HX, p1[0], p1[1]], [-HX, p1[0], p1[1]]]);
    }
    for (let i = 0; i <= 6; i++) ribs(arc(-HX + i * 2 * HX / 6));
    seg(I, [-HX, 0, Z0 + WZ + RZ], [HX, 0, Z0 + WZ + RZ], 3, '#f4f8fa');
    box(I, -1.2, -0.18, Z0 + WZ + RZ - 0.2, 1.2, 0.18, Z0 + WZ + RZ + 1, trim);
    if (isFront(0, 1)) side(HY); if (isFront(0, -1)) side(-HY);
    if (isFront(1, 0)) endF(HX); if (isFront(-1, 0)) endF(-HX);
    const dx = isFront(1, 0) ? HX : -HX;
    ip(I, [[dx, -0.3, Z0], [dx, 0.3, Z0], [dx, 0.3, Z0 + 4], [dx, -0.3, Z0 + 4]], trim, 4);
    for (const s of [-1, 1]) { seg(I, [s * 1.3, 0, Z0 + WZ + RZ + 1], [s * 1.3, 0, Z0 + WZ + RZ + 3.5], 2, IRON); ball(I, s * 1.3, 0, Z0 + WZ + RZ + 3.7, 0.05, BRASS); }
  }, { w: 4, d: 3, off: 0 });

  // ================================================================ ornaments
  piece('pavilion', (I, b, sd, fr, col) => {
    const c = col || TEAL;
    cyl(I, 0, 0, 0, 0.6, 0.92, MARBLE);
    const posts = [];
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; posts.push([Math.cos(a) * 0.75, Math.sin(a) * 0.75, () => cyl(I, Math.cos(a) * 0.75, Math.sin(a) * 0.75, 0.6, 6.4, 0.05, WHITE)]); }
    zs(sd, posts.filter((p) => !front(sd, p[0], p[1])));
    cyl(I, 0, 0, 0.6, 1.1, 0.5, WHITE);
    zs(sd, posts.filter((p) => front(sd, p[0], p[1])));
    cyl(I, 0, 0, 6.4, 7, 0.98, WHITE);
    cone(I, 0, 0, 7, 10.5, 1.02, c);
    ball(I, 0, 0, 10.8, 0.08, BRASS);
  }, { w: 2, d: 2, sym: true });

  piece('statue.modern', (I, b, sd, fr, col) => {
    const c = col || '#e8483f';
    box(I, -0.3, -0.3, 0, 0.3, 0.3, 2.2, MARBLE);
    for (let i = 0; i < 26; i++) {
      const t = i / 26 * TAU, x = Math.cos(t) * 0.2, z = 5 + Math.sin(t) * 2.4, y = Math.sin(t * 2) * 0.1;
      ball(I, x, y, z, 0.09, c);
    }
    seg(I, [0, 0, 2.2], [0, 0, 3], 6, R(c)[3]);
  }, { off: 0 });

  piece('clock.post', (I, b, sd) => {
    cyl(I, 0, 0, 0, 0.6, 0.12, IRON);
    cyl(I, 0, 0, 0.6, 6.4, 0.05, IRON);
    box(I, -0.14, -0.14, 6.4, 0.14, 0.14, 8.4, '#2f5a3a');
    for (const [nx, ny] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) if (front(sd, nx, ny)) {
      const c = I.P(nx * 0.15, ny * 0.15, 7.4);
      b.ell(c[0], c[1], 7, 8, pkc('#f4efe0'));
      b.line(c[0], c[1], c[0], c[1] - 6, pkc('#1a1a1a')); b.line(c[0], c[1], c[0] + 4, c[1] + 1, pkc('#1a1a1a'));
    }
    cone(I, 0, 0, 8.4, 9.2, 0.18, '#2f5a3a');
    ball(I, 0, 0, 9.3, 0.04, BRASS);
  }, { off: 0 });

  piece('obelisk', (I) => {
    box(I, -0.2, -0.2, 0, 0.2, 0.2, 0.8, STONE);
    for (let i = 0; i < 6; i++) { const r = 0.13 - i * 0.012; box(I, -r, -r, 0.8 + i * 1.5, r, r, 0.8 + (i + 1) * 1.5, '#cfc6b0', { top: 6 }); }
    const r = 0.058, z = 9.8;
    ip(I, [[r, -r, z], [r, r, z], [0, 0, z + 1.2]], '#cfc6b0', 3);
    ip(I, [[-r, r, z], [r, r, z], [0, 0, z + 1.2]], '#cfc6b0', 6);
  }, { sym: true });

  piece('flag', (I, b, sd, fr, col) => flag(I, sd, 0, 0, 11, 0.32, 2.4, col || '#3f7fe0'), { off: 0 });

  piece('lamp.stone', (I) => {
    box(I, -0.16, -0.16, 0, 0.16, 0.16, 0.6, STONE);
    box(I, -0.07, -0.07, 0.6, 0.07, 0.07, 2.6, STONE);
    box(I, -0.14, -0.14, 2.6, 0.14, 0.14, 3.0, STONE);
    box(I, -0.11, -0.11, 3.0, 0.11, 0.11, 4.2, '#ffd970', { left: 6, right: 5 });
    box(I, -0.04, -0.12, 3.2, 0.04, 0.12, 4.0, STONE);
    const z = 4.2, r = 0.2;
    ip(I, [[-r, r, z], [r, r, z], [0, 0, z + 1.4]], STONE, 5);
    ip(I, [[r, -r, z], [r, r, z], [0, 0, z + 1.4]], STONE, 3);
  }, { sym: true });

  piece('birdbath', (I) => {
    cyl(I, 0, 0, 0, 0.5, 0.12, STONE);
    cyl(I, 0, 0, 0.5, 2.6, 0.05, STONE);
    cyl(I, 0, 0, 2.6, 3.2, 0.12, STONE, { r1: 0.22, noTop: true });
    const c = I.P(0, 0, 3.2);
    I.b.ell(c[0], c[1], 18, 9, R(STONE)[6]);
    waterEll(I.b, c[0], c[1] + 1, 14, 6, 0, 3);
    I.b.ell(c[0] + 8, c[1] - 6, 4, 3, pkc('#5a6a8a')); I.b.px(c[0] + 12, c[1] - 7, pkc('#e8a030')); I.b.px(c[0] + 13, c[1] - 7, pkc('#e8a030'));
  }, { sym: true });

  // ================================================================ gardens
  piece('grass.pampas', (I, b) => {
    const rnd = rng(11), c = I.P(0, 0, 0), G1 = R('#7a8a4a'), P1 = R('#efe6c8');
    for (let i = 0; i < 26; i++) {
      const a = -Math.PI / 2 + (rnd() - 0.5) * 1.5, L = 30 + rnd() * 30, x1 = c[0] + Math.cos(a) * L * 0.6, y1 = c[1] + Math.sin(a) * L;
      b.line(c[0] + (rnd() - 0.5) * 10, c[1], x1, y1, G1[3 + (i % 4)]);
      if (i % 3 === 0) b.ell(x1, y1 - 6, 3.5, 9, (x, y, dx) => sh(P1, c01(0.7 - 0.3 * dx), x, y));
    }
  }, { sym: true });

  piece('bed.sunflower', (I, b, sd, fr) => {
    box(I, -0.44, -0.44, 0, 0.44, 0.44, 0.5, STONE);
    ip(I, [[-0.38, -0.38, 0.52], [0.38, -0.38, 0.52], [0.38, 0.38, 0.52], [-0.38, 0.38, 0.52]], '#6c4c32', 3, 'gravel');
    const rnd = rng(7), Sk = R('#4a7a2a'), Y = R('#f6c82c'), Br = R('#6a4220');
    const pl = [];
    for (let i = 0; i < 9; i++) { const x = ((i % 3) - 1) * 0.26 + (rnd() - 0.5) * 0.06, y = (Math.floor(i / 3) - 1) * 0.26 + (rnd() - 0.5) * 0.06; pl.push([x, y]); }
    zs(sd, pl.map((q) => [q[0], q[1], () => {
      const h = fr === 2 ? 2.2 : fr === 1 ? 3 : 3.6, base = I.P(q[0], q[1], 0.5), top = I.P(q[0], q[1], 0.5 + h);
      b.tline(base[0], base[1], top[0], top[1], 2, Sk[4]);
      const droop = fr === 2 ? 6 : 0;
      b.ell(top[0] + droop, top[1] + droop, 7, 7, (x, y, dx, dy, d) => (d < 0.3 ? sh(Br, 0.4, x, y) : sh(fr === 2 ? R('#b08a3a') : Y, c01(0.75 - 0.25 * dx - 0.2 * dy), x, y)));
    }]));
  }, { sym: true, garden: true });

  piece('bed.wild', (I, b, sd, fr) => {
    const rnd = rng(19), c = I.P(0, 0, 0), cols = ['#e8342c', '#f6d02c', '#f4f4f4', '#a050d8', '#4a78ea'].map(pkc), Gr = R('#5a8a3a');
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()), x = c[0] + Math.cos(a) * r * 50, y = c[1] + Math.sin(a) * r * 24;
      for (let k = -1; k <= 1; k++) b.line(x, y, x + k * 3, y - 7 - (i % 3) * 2, Gr[4 + k + (i & 1)]);
      if (fr < 2 && i % 2 === 0) b.rect(x - 1, y - 11 - (i % 3) * 2, 3, 3, cols[i % cols.length]);
    }
  }, { sym: true });

  // ================================================================ water
  piece('fountain.pool', (I, b, sd, fr) => { basin(I, 0.44, 0.6, fr % 4, 5, R(STONE)); }, { sym: true, frames: 6 });
  piece('fountain.ring', (I, b, sd, fr) => {
    const [cx, cy] = basin(I, 0.44, 0.8, fr % 4, 5, R(MARBLE));
    cyl(I, 0, 0, 0.8, 2.2, 0.06, MARBLE);
    b.ell(cx, cy - 18, 10, 5, R(MARBLE)[6]);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, x = cx + Math.cos(a) * 36, y = cy + Math.sin(a) * 15; jet(b, Math.round(x), Math.round(y), Math.round(y - 14 - (i % 2) * 6), fr, 6); }
    jet(b, cx, cy - 18, cy - 40, fr, 9);
  }, { sym: true, frames: 6 });
  // (drained: the pond is dry, so the pieces that play in it stand still on its bed, as in flat)
  piece('water.jet', (I, b, sd, fr, col, drained) => {
    const c = I.P(0, 0, 0), W1 = pk(220, 240, 255);
    if (drained) {
      // the nozzle alone: a dark ring on the bed and a short grey stub
      b.ell(c[0], c[1], 6, 3, pkc('#59606e'));
      b.rect(c[0] - 1, c[1] - 7, 3, 7, pkc('#8f959e'));
      b.px(c[0] - 1, c[1] - 7, pkc('#c4c8ce'));
      return;
    }
    b.ell(c[0], c[1], 22, 10, (x, y, dx, dy, d) => (d > 0.55 && (hn(x, y, fr) < 0.6) ? W1 : 0));
    jet(b, c[0], c[1], c[1] - 88 - (fr % 3) * 4, fr, 16);
  }, { sym: true, frames: 6, wet: true });
  piece('water.arcs', (I, b, sd, fr, col, drained) => {
    const c = I.P(0, 0, 0), W1 = pk(200, 230, 255), W2 = pk(245, 252, 255);
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * TAU + 0.4, sx = c[0] + Math.cos(a) * 40, sy = c[1] + Math.sin(a) * 18;
      for (let i = 0; i <= 20 && !drained; i++) { const t = i / 20, x = sx + (c[0] - sx) * t, y = sy + (c[1] - sy) * t - 44 * 4 * t * (1 - t); b.rect(x - 1, y - 1, 3, 3, (i + fr) % 4 < 2 ? W2 : W1); }
      b.ell(sx, sy, 5, 2.5, pkc('#5a6070'));
    }
  }, { sym: true, frames: 6, wet: true });
  piece('water.ducks', (I, b, sd) => {
    // the duck house on its post, then the ducks
    zs(sd, [[-0.25, -0.25, () => {
      seg(I, [-0.25, -0.25, -0.5], [-0.25, -0.25, 1.6], 4, R(WOOD_D)[4]);
      box(I, -0.4, -0.38, 1.6, -0.1, -0.12, 2.6, WOOD);
      ip(I, [[-0.42, -0.1, 2.6], [-0.08, -0.1, 2.6], [-0.08, -0.25, 3.5], [-0.42, -0.25, 3.5]], '#c0402a', 5);
      ip(I, [[-0.08, -0.4, 2.6], [-0.08, -0.1, 2.6], [-0.08, -0.25, 3.5]], WOOD, 3);
    }]]);
    zs(sd, [[-0.2, -0.1], [0.15, 0.2], [0.25, -0.25]].map((q, n) => [q[0], q[1], () => {
      const c = I.P(q[0], q[1], 0), s = n === 1 ? -1 : 1, body = n === 2 ? '#f0e8d0' : '#e8c83a';
      b.ell(c[0], c[1] - 4, 9, 5, (x, y, dx, dy) => sh(R(body), c01(0.7 - 0.3 * dx - 0.3 * dy), x, y));
      b.ell(c[0] + 6 * s, c[1] - 11, 4, 4, (x, y, dx, dy) => sh(R(body), c01(0.75 - 0.3 * dx - 0.3 * dy), x, y));
      b.rect(c[0] + 9 * s - (s < 0 ? 3 : 0), c[1] - 11, 4, 2, pkc('#f08a24'));
      b.px(c[0] + 7 * s, c[1] - 12, pkc('#101010'));
    }]));
  }, { off: 0 });
  piece('water.lily', (I, b, sd, fr, col, drained) => {
    // on a drained bed the pads lie limp and yellowed, and the flower is gone
    const rnd = rng(4), c = I.P(0, 0, 0), Gr = R(drained ? '#8d9450' : '#3f8a3a');
    for (let i = 0; i < 3; i++) {
      const x = c[0] + (rnd() - 0.5) * 24, y = c[1] + (rnd() - 0.5) * 10, a0 = rnd() * TAU;
      b.ell(x, y, 9, 4.5, (px, py, dx, dy) => { const a = Math.atan2(dy, dx) - a0; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.3 ? 0 : sh(Gr, c01(0.55 - 0.2 * dx), px, py); });
      if (i === 0 && !drained) { b.ell(x, y - 3, 4, 3, R('#f07ab0')[6]); b.px(x, y - 4, pkc('#f6d02c')); }
    }
  }, { sym: true, wet: true });
  piece('water.buoy', (I, b, sd, fr, col) => {
    const c = col || '#e8483f';
    cyl(I, 0, 0, -0.3, 1.2, 0.13, c, { tex: (x, y, t, v) => sh(R(((y >> 3) & 1) ? c : WHITE), c01(v), x, y) });
    cone(I, 0, 0, 1.2, 2.6, 0.1, c);
    ball(I, 0, 0, 2.8, 0.04, '#fff3a0');
  }, { sym: true });

  // ================================================================ gear (steamworks)
  // (the shade with the metal's grain, kept below the ramp's top step)
  const rivets = (base) => (x, y, t, v) => sh(R(base), c01(Math.min(0.8, v) + (((y >> 1) % 9 === 0 && ((x >> 1) & 1)) ? 0.15 : 0) + (TX.matF('mottle', x >> 1, y >> 1, 0) - 1) * 2.2), x, y);
  piece('gear.cogs', (I, b) => {
    const cog = (z, r, c) => {
      cyl(I, 0, 0, z, z + 0.8, r, c, { top: (x, y, dx, dy) => { const a = Math.atan2(dy, dx); return sh(R(c), c01(0.7 - 0.2 * dx + (Math.cos(a * 10) > 0.3 ? 0.08 : -0.12) + (dx * dx + dy * dy < 0.12 ? -0.35 : 0)), x, y); } });
    };
    cog(0, 0.28, BRASS); cog(0.8, 0.18, COPPER); cog(1.6, 0.1, IRON);
  }, { sym: true });
  piece('gear.vent', (I, b, sd, fr) => {
    cyl(I, 0, 0, 0, 0.5, 0.17, IRON);
    cyl(I, 0, 0, 0.5, 6, 0.1, COPPER, { tex: rivets(COPPER) });
    cyl(I, 0, 0, 6, 6.6, 0.15, IRON);
    const t = I.P(0, 0, 6.6), W1 = R('#e8eaee');
    for (let k = 0; k < 3; k++) {
      const p = (fr + k * 2) % 6, y = t[1] - 8 - p * 7, x = t[0] + p * 3, r = 5 + p * 1.6;
      b.ell(x, y, r, r * 0.8, (px, py, dx, dy) => (hn(px >> 1, py >> 1, k) < 0.85 ? sh(W1, c01(0.85 - 0.3 * dx - 0.3 * dy), px, py) : 0));
    }
  }, { sym: true, frames: 6 });
  piece('gear.plates', (I) => {
    box(I, -0.47, -0.47, 0, 0.47, 0.47, 0.25, '#7a7e86', { tex: (x, y, face) => sh(R('#7a7e86'), c01((face === 't' ? 0.6 : 0.35) + ((x % 22 === 0 || y % 14 === 0) ? -0.2 : 0) + ((x % 22 === 3 && y % 14 === 3) ? 0.3 : 0)), x, y) });
  }, { sym: true });
  piece('gear.gauge', (I, b, sd) => {
    cyl(I, 0, 0, 0, 0.4, 0.12, IRON);
    cyl(I, 0, 0, 0.4, 4.4, 0.05, COPPER);
    const d = rotN(1, 1, (4 - sd) & 3), c = I.P(d[0] * 0.03, d[1] * 0.03, 5.4);
    b.ell(c[0], c[1], 13, 13, R(BRASS)[3]); b.ell(c[0], c[1], 10, 10, pkc('#f4efe0'));
    b.line(c[0], c[1], c[0] + 6, c[1] - 5, pkc('#c0302a'));
    for (let i = 0; i < 8; i++) { const a = Math.PI * (0.8 + i * 0.2); b.px(c[0] + Math.cos(a) * 8, c[1] + Math.sin(a) * 8, pkc('#1a1a1a')); }
  }, { off: 0 });
  piece('gear.turret', (I, b, sd) => {
    cyl(I, 0, 0, 0, 1, 0.4, IRON);
    cyl(I, 0, 0, 1, 8, 0.33, COPPER, { tex: rivets(COPPER) });
    for (const [nx, ny] of [[1, 0], [0, 1]]) if (front(sd, nx, ny)) { const c = I.P(nx * 0.33, ny * 0.33, 5.5); b.ell(c[0], c[1], 6, 6, R(BRASS)[3]); b.ell(c[0], c[1], 4, 4, pkc('#ffe080')); }
    cyl(I, 0, 0, 8, 8.5, 0.37, IRON);
    dome(I, 0, 0, 8.5, 0.32, 3, BRASS);
    const d = rotN(1, 0, (4 - sd) & 3);
    seg(I, [0, 0, 10], [d[0] * 0.5, d[1] * 0.5, 11.5], 6, R(IRON)[4]);
  }, { off: 0 });
  piece('gear.boiler', (I, b, sd) => {
    box(I, -0.9, -0.9, 0, 0.9, 0.9, 0.8, '#3a3c44');
    zs(sd, [[0.5, -0.5, () => { cyl(I, 0.5, -0.5, 0.8, 15, 0.14, IRON); cyl(I, 0.5, -0.5, 15, 15.8, 0.2, '#2a2c32'); }],
      [0, 0, () => {
        cyl(I, 0, 0, 0.8, 9, 0.62, COPPER, { tex: rivets(COPPER) });
        dome(I, 0, 0, 9, 0.62, 3.2, COPPER);
        ball(I, 0, 0, 12.4, 0.12, BRASS);
        for (const [nx, ny] of [[1, 0], [0, 1]]) if (front(sd, nx, ny)) { const c = I.P(nx * 0.62, ny * 0.62, 5); b.ell(c[0], c[1], 9, 9, R(BRASS)[3]); b.ell(c[0], c[1], 6, 6, pkc('#f4efe0')); b.line(c[0], c[1], c[0] + 4, c[1] - 4, pkc('#c0302a')); }
      }],
      [-0.6, 0.6, () => { cyl(I, -0.6, 0.6, 0.8, 3, 0.18, IRON); cyl(I, -0.6, 0.6, 3, 3.4, 0.24, BRASS); }]]);
  }, { w: 2, d: 2, off: 0 });
  piece('gear.engine', (I, b, sd) => {
    // the clockwork engine house: a brick tower with dials over a stepped plinth, cogs at its foot
    box(I, -1.42, -1.42, 0, 1.42, 1.42, 1, '#8d8478');
    box(I, -1.05, -1.05, 1, 1.05, 1.05, 2, '#9c9285');
    const cogs = [[-0.8, 0.8, 0.22, BRASS], [0.8, 0.75, 0.16, COPPER], [0.75, -0.8, 0.2, BRASS]].map((q) => [q[0], q[1], () => {
      cyl(I, q[0], q[1], 2, 2.6, q[2], q[3], { top: (x, y, dx, dy) => sh(R(q[3]), c01(0.7 - 0.2 * dx + (Math.cos(Math.atan2(dy, dx) * 9) > 0.3 ? 0.08 : -0.15) + (dx * dx + dy * dy < 0.1 ? -0.35 : 0)), x, y) });
    }]);
    const tower = [0, 0, () => {
      const Wl = '#8a5a44';
      box(I, -0.55, -0.55, 2, 0.55, 0.55, 15, Wl, { mat: 'brick' });
      box(I, -0.62, -0.62, 15, 0.62, 0.62, 15.8, BRASS);
      for (const [nx, ny] of [[1, 0], [0, 1]]) if (front(sd, nx, ny)) {
        const c = I.P(nx * 0.56, ny * 0.56, 12.2), w = I.P(nx * 0.56, ny * 0.56, 6.5);
        b.ell(c[0], c[1], 15, 16, R(BRASS)[4]); b.ell(c[0], c[1], 12, 13, pkc('#f4efe0'));
        b.line(c[0], c[1], c[0], c[1] - 9, pkc('#1a1a1a')); b.line(c[0], c[1], c[0] + 6, c[1] + 2, pkc('#1a1a1a'));
        b.ell(w[0], w[1], 9, 10, R(BRASS)[3]); b.ell(w[0], w[1], 7, 8, pkc('#2a2420'));
        for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; b.line(w[0], w[1], w[0] + Math.cos(a) * 6, w[1] + Math.sin(a) * 7, R(BRASS)[5]); }
      }
      const z = 15.8, r = 0.6;
      ip(I, [[-r, r, z], [r, r, z], [0, 0, z + 4.4]], '#2f8a7a', 5, 'shingle');
      ip(I, [[r, -r, z], [r, r, z], [0, 0, z + 4.4]], '#2f8a7a', 3, 'shingle');
      seg(I, [0, 0, z + 4.4], [0, 0, z + 5.6], 2, BRASS); ball(I, 0, 0, z + 5.8, 0.05, BRASS);
    }];
    zs(sd, cogs.concat([tower, [-0.85, -0.85, () => { cyl(I, -0.85, -0.85, 2, 8, 0.1, '#6a3a2a'); cyl(I, -0.85, -0.85, 8, 8.4, 0.14, IRON); }]]));
  }, { w: 3, d: 3, off: 0 });
  // ================================================================ reef
  piece('reef.coral', (I, b, sd, fr, col) => {
    const c = col || '#ef6aa8', rnd = rng(9), base = I.P(0, 0, 0);
    rock(b, base[0], base[1] - 3, 12, 6, R('#b0a890'), 3, false);
    const grow = (x, y, a, len, w, n) => {
      const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
      b.tline(x, y, x1, y1, w, (px, py) => sh(R(c), c01(0.55 + (px - x) * 0.02 - 0.1 * ((py & 1))), px, py));
      if (n > 0) { grow(x1, y1, a - 0.45 - rnd() * 0.3, len * 0.72, w * 0.75, n - 1); grow(x1, y1, a + 0.45 + rnd() * 0.3, len * 0.72, w * 0.75, n - 1); }
      else b.ell(x1, y1, w * 0.8, w * 0.8, R(c)[7]);
    };
    grow(base[0], base[1] - 4, -Math.PI / 2, 17, 6, 3);
  }, { sym: true });
  piece('reef.shell', (I, b, sd) => {
    const c = I.P(0, 0, 0.6), Sh = R('#f2d6c4'), Pk = R('#e89a9a');
    b.ell(c[0], c[1] + 4, 20, 8, Sh[3]);
    b.ell(c[0], c[1] - 10, 22, 22, (x, y, dx, dy) => (dy > 0.45 ? 0 : sh(Math.abs(Math.cos(Math.atan2(dy, dx) * 7)) > 0.85 ? Pk : Sh, c01(0.7 - 0.25 * dx - 0.25 * dy), x, y)));
    I.ball(0, 0, 1.4, 0.07, R('#f8f4f0'));
  }, { sym: true });
  piece('reef.pool', (I, b, sd, fr) => {
    const c = I.P(0, 0, 0);
    b.ell(c[0], c[1], 58, 29, (x, y, dx, dy) => sh(R('#9c9488'), c01(0.6 - 0.2 * dx - 0.2 * dy + (hn(x >> 2, y >> 2, 6) - 0.5) * 0.3), x, y));
    waterEll(b, c[0], c[1] + 1, 46, 22, fr % 4, 7);
    for (const [x, y] of [[-30, -8], [26, 6]]) { const Y = R('#f08a3a'); for (let k = 0; k < 5; k++) { const a = k / 5 * TAU - Math.PI / 2; b.tline(c[0] + x, c[1] + y, c[0] + x + Math.cos(a) * 6, c[1] + y + Math.sin(a) * 3.5, 2.5, Y[5]); } }
  }, { sym: true, frames: 4 });
  piece('reef.light', (I, b, sd, fr) => {
    rock(b, I.P(0, 0, 0)[0], I.P(0, 0, 0)[1] - 4, 30, 13, R('#8a8478'), 5, false);
    for (let i = 0; i < 4; i++) cyl(I, 0, 0, 0.8 + i * 2.2, 0.8 + (i + 1) * 2.2, 0.28 - i * 0.025, i & 1 ? '#d8402a' : WHITE, { r1: 0.28 - (i + 1) * 0.025, noTop: i < 3 });
    cyl(I, 0, 0, 9.6, 10, 0.24, '#565b68');
    const on = fr % 3 !== 2;
    cyl(I, 0, 0, 10, 12, 0.15, on ? '#fff3a0' : '#c8c09a', { bias: on ? 0.2 : 0 });
    if (on) { const t = I.P(0, 0, 11), s = fr % 3 ? 1 : -1; b.poly([[t[0], t[1] - 2], [t[0] + s * 40, t[1] - 10], [t[0] + s * 40, t[1] + 6]], (x, y) => (b.get(x, y) ? 0 : (hn(x, y, 1) < 0.35 ? pk(255, 246, 180, 255) : 0))); }
    cone(I, 0, 0, 12, 14, 0.24, '#d8402a');
  }, { sym: true, frames: 6 });
  piece('reef.arch', (I, b, sd) => {
    sand(I, b, 1.3);
    const pts = [];
    for (let i = 0; i <= 22; i++) { const t = i / 22, a = Math.PI * t; pts.push([Math.cos(a) * 0.7, Math.cos(a) * 0.2, Math.sin(a) * 9 + 0.5]); }
    const cs = ['#ef7a6a', '#f0a24a', '#ef6aa8'];
    zs(sd, pts.map((q, i) => [q[0], q[1], () => { ball(I, q[0], q[1], q[2], 0.2 - Math.sin(i / 22 * Math.PI) * 0.05, cs[i % 3]); if (i % 4 === 1) ball(I, q[0] + 0.12, q[1] - 0.1, q[2] + 0.8, 0.09, '#f6d2c8'); }]));
  }, { w: 2, d: 2, off: 0 });
  piece('reef.wreck', (I, b, sd) => {
    const Wd = '#7a5232', items = [];
    sand(I, b, 1.9);
    items.push([0, 0, () => {
      for (let k = 0; k < 4; k++) { const w = 0.5 - (3 - k) * 0.08; box(I, -1.25 + (3 - k) * 0.1, -w, k * 0.8, 1.0 - (3 - k) * 0.05, w, (k + 1) * 0.8, Wd, { tex: (x, y, f) => sh(R(Wd), c01((f === 't' ? 0.6 : f === 'l' ? 0.45 : 0.3) + ((y >> 2) & 1 ? 0.05 : -0.05) + (hn(x >> 2, y >> 2, k) < 0.08 ? -0.3 : 0)), x, y) }); }
      ip(I, [[1, -0.5, 0.5], [1, 0.5, 0.5], [1.5, 0, 3.2], [1.5, 0, 0.5]], Wd, 4);
      ip(I, [[1, -0.5, 3.2], [1, 0.5, 3.2], [1.5, 0, 3.2]], Wd, 6);
      box(I, -1.2, -0.5, 3.2, -0.7, 0.5, 4.4, WOOD_D);
    }]);
    items.push([0.2, 0, () => {
      seg(I, [0.1, 0, 3.2], [0.6, 0.3, 13], 6, R(WOOD_D)[4]);
      ip(I, [[0.3, 0.12, 11], [0.55, 0.28, 12.5], [0.75, -0.6, 8], [0.4, -0.3, 6.5]], '#e8dcc0', 5);
      seg(I, [0.2, 0.1, 9], [0.9, -0.5, 9.4], 3, R(WOOD_D)[3]);
    }]);
    zs(sd, items);
    const s = I.P(-0.5, 0.6, 0); for (let i = 0; i < 5; i++) b.tline(s[0] + i * 6, s[1], s[0] + i * 6 + 4, s[1] - 22 - i * 3, 3, R('#3f8a4a')[4 + (i & 1)]);
  }, { w: 3, d: 2, off: 0 });

  // ================================================================ story (fairy tale)
  piece('story.stump', (I, b, sd) => {
    cyl(I, 0, 0, 0, 2.4, 0.24, '#6e4b2e', { r1: 0.2, top: (x, y, dx, dy) => { const d = Math.hypot(dx, dy); return sh(R('#c8a070'), c01(0.65 + (Math.sin(d * 18) > 0.4 ? -0.15 : 0)), x, y); } });
    for (const [nx, ny] of [[1, 0], [0, 1]]) if (front(sd, nx, ny)) { const c = I.P(nx * 0.24, ny * 0.24, 0.6); b.ell(c[0], c[1] - 3, 4, 6, (x, y, dx, dy) => (dy > 0.5 ? 0 : R('#4a2e1a')[4])); }
    ball(I, -0.18, 0.18, 0.3, 0.07, '#e8483f', { sy: 0.6 });
  }, { off: 0 });
  piece('story.sign', (I, b, sd, fr, col) => {
    seg(I, [0, 0, 0], [0, 0, 5.4], 4, R(WOOD_D)[4]);
    const d = rotN(1, 0, (4 - sd) & 3), e = (t, z) => [d[0] * t, d[1] * t, z];
    ip(I, [e(-0.12, 4.9), e(0.24, 4.9), e(0.34, 4.4), e(0.24, 3.9), e(-0.12, 3.9)], col || '#e8b84a', 5);
    ip(I, [e(0.12, 3.6), e(-0.24, 3.6), e(-0.34, 3.1), e(-0.24, 2.6), e(0.12, 2.6)], '#8ac2e8', 5);
  }, { off: 0 });
  piece('story.ring', (I, b, sd) => {
    const list = [];
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; list.push([Math.cos(a) * 0.34, Math.sin(a) * 0.34, () => { cyl(I, Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0, 0.6, 0.025, '#ece2cc'); ball(I, Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0.75, 0.06, i % 3 ? '#e8483f' : '#f0c040', { sy: 0.55 }); }]); }
    zs(sd, list);
  }, { sym: true });
  piece('story.cottage', (I, b, sd) => {
    cyl(I, 0, 0, 0, 4.5, 0.62, '#e8dcc0', { tex: (x, y, t, v) => sh(R('#e8dcc0'), c01(v + (hn(x >> 2, y >> 2, 2) - 0.5) * 0.08), x, y) });
    for (const [nx, ny, door] of [[1, 0, 1], [0, 1, 0]]) if (front(sd, nx, ny)) {
      const c = I.P(nx * 0.62, ny * 0.62, 0);
      if (door) b.ell(c[0], c[1] - 18, 9, 18, (x, y, dx, dy) => (dy > 0.95 ? 0 : sh(R('#7a4a2a'), c01(0.5 - 0.2 * dx), x, y)));
      else { b.ell(c[0], c[1] - 40, 7, 8, R('#4a2e1a')[2]); b.ell(c[0], c[1] - 40, 5, 6, pkc('#ffd970')); }
    }
    zs(sd, [[0.45, -0.4, () => { cyl(I, 0.45, -0.4, 5, 10, 0.1, '#6a6a72'); }], [0, 0, () => {
      const Rd = R('#d8302a'), Wh = R('#f8f4ec'), c = I.P(0, 0, 4.5);
      b.ell(c[0], c[1], 96, 22, (x, y, dx) => sh(R('#ece2cc'), c01(0.4 - 0.2 * dx), x, y));
      b.ell(c[0], c[1] - 2, 98, 66, (x, y, dx, dy, d) => {
        if (dy > 0.05) return 0;
        const sx = Math.round(dx * 3.6), sy = Math.round(dy * 3.4), spot = Math.hypot(dx * 3.6 - sx, dy * 3.4 - sy) < 0.28 && (sx + sy) % 2 === 0;
        return sh(spot ? Wh : Rd, c01(Math.min(0.84, 0.55 + 0.4 * (-0.5 * dx - 0.6 * dy + 0.5 * Math.sqrt(1 - d)) + (spot ? 0.1 : 0)) + (TX.matF('mottle', x >> 1, y >> 1, 0) - 1) * 2.2), x, y);
      });
    }]]);
  }, { w: 2, d: 2, off: 0 });
  piece('story.keep', (I, b, sd) => {
    // a walled court with merlons, a tall round keep with a pointed roof and two turrets
    const S = '#b9b2a3', ST = '#cfc8b8', ROOF = '#7a4ad8';
    const stone = (x, y, t, v) => sh(R(ST), c01(v + (((y >> 2) % 4 === 0) ? -0.08 : 0) + (((y >> 4) + (x >> 3)) % 5 === 0 && (y >> 2) % 4 === 2 ? -0.06 : 0)), x, y);
    box(I, -1.38, -1.38, 0, 1.38, 1.38, 2, S, { tex: (x, y, f) => sh(R(S), c01((f === 't' ? 0.68 : f === 'l' ? 0.5 : 0.3) + (((y >> 2) % 4 === 0) ? -0.07 : 0)), x, y) });
    const items = [];
    for (let i = 0; i < 6; i++) { const t = -1.25 + i * 0.5; for (const [a, c] of [[t, -1.25], [t, 1.25], [-1.25, t], [1.25, t]]) items.push([a, c, () => box(I, a - 0.12, c - 0.12, 2, a + 0.12, c + 0.12, 2.8, '#c7c0b1')]); }
    items.push([0.1, -0.05, () => {
      cyl(I, 0, 0, 2, 9, 0.74, ST, { r1: 0.62, tex: stone, noTop: true });
      cyl(I, 0.08, -0.05, 9, 15, 0.62, ST, { r1: 0.54, tex: stone, noTop: true });
      cyl(I, 0.18, -0.1, 15, 16.6, 0.54, ST, { r1: 0.66, tex: stone });
      cone(I, 0.18, -0.1, 16.6, 22.6, 0.8, ROOF);
      for (const [nx, ny] of [[1, 0], [0, 1]]) if (front(sd, nx, ny)) for (const z of [6, 11]) { const w = I.P(nx * 0.66, ny * 0.66, z); b.rect(w[0] - 2, w[1] - 9, 5, 11, pkc('#2a2430')); }
      flag(I, sd, 0.18, -0.1, 25.5, 0.3, 1.6, '#f0c83a');
    }]);
    for (const [x, y] of [[-0.95, 0.95], [0.95, -0.95]]) items.push([x, y, () => { cyl(I, x, y, 2, 7, 0.26, ST, { tex: stone }); cone(I, x, y, 7, 10, 0.34, ROOF); }]);
    if (front(sd, 1, 0) || front(sd, 0, 1)) { const nx = front(sd, 1, 0) ? 1 : 0, c = I.P(nx * 1.38, (1 - nx) * 1.38, 0); b.ell(c[0], c[1] - 12, 9, 13, (x, y, dx, dy) => (dy > 0.9 ? 0 : sh(R('#5a3a22'), 0.35, x, y))); }
    zs(sd, items);
  }, { w: 3, d: 3, off: 0 });
  // ================================================================ star (space port)
  piece('star.crater', (I, b) => {
    const c = I.P(0, 0, 0), Gy = R('#8a8478');
    b.ell(c[0], c[1], 54, 27, (x, y, dx, dy) => sh(Gy, c01(0.6 + 0.25 * dy - 0.15 * dx + (hn(x >> 1, y >> 1, 4) - 0.5) * 0.2), x, y));
    b.ell(c[0], c[1] + 2, 38, 18, (x, y, dx, dy) => sh(Gy, c01(0.25 - 0.2 * dy + 0.1 * dx + (hn(x >> 1, y >> 1, 5) - 0.5) * 0.1), x, y));
    for (const [x, y] of [[-40, 8], [36, -10], [10, 20]]) rock(b, c[0] + x, c[1] + y, 5, 3, Gy, x, false);
  }, { sym: true });
  piece('star.robot', (I, b, sd, fr, col) => {
    const c = col || '#3cc4e8', d = rotN(1, 0, (4 - sd) & 3);
    box(I, -0.12, -0.14, 0, -0.03, -0.04, 1.6, '#8a909a'); box(I, -0.12, 0.04, 0, -0.03, 0.14, 1.6, '#8a909a');
    box(I, -0.16, -0.18, 1.6, 0.12, 0.18, 4.4, c);
    box(I, -0.2, -0.24, 3.2, -0.12, -0.18, 4.2, '#8a909a'); box(I, -0.2, 0.18, 3.2, -0.12, 0.24, 4.2, '#8a909a');
    box(I, -0.1, -0.12, 4.5, 0.1, 0.12, 6, '#c8ccd4');
    const e = I.P(d[0] * 0.11, d[1] * 0.11, 5.4); b.rect(e[0] - 6, e[1] - 2, 4, 3, pkc('#ff5040')); b.rect(e[0] + 2, e[1] - 2, 4, 3, pkc('#ff5040'));
    seg(I, [0, 0, 6], [0, 0, 6.8], 2, IRON); ball(I, 0, 0, 6.9, 0.04, '#ff5040');
  }, { off: 0 });
  piece('star.pad', (I, b) => {
    box(I, -0.46, -0.46, 0, 0.46, 0.46, 0.25, '#8a8e98');
    const c = I.P(0, 0, 0.25), Y = pkc('#f0c83a');
    b.ell(c[0], c[1], 44, 22, (x, y, dx, dy, d) => (d > 0.78 ? Y : 0));
    b.rect(c[0] - 14, c[1] - 9, 4, 18, Y); b.rect(c[0] + 10, c[1] - 9, 4, 18, Y); b.rect(c[0] - 10, c[1] - 1, 20, 3, Y);
  }, { sym: true });
  piece('star.dome', (I, b) => {
    cyl(I, 0, 0, 0, 1.4, 0.42, '#c8ccd4');
    const c = I.P(0, 0, 1.4);
    // (glazing: the frame's ribs, and the glass's diagonal glints)
    b.ell(c[0], c[1] - 2, 38, 36, (x, y, dx, dy, d) => (dy > 0.04 ? 0 : sh(R('#8ad0f0'), c01(0.5 + 0.45 * (-0.5 * dx - 0.6 * dy + 0.5 * Math.sqrt(1 - d)) + (Math.abs(dx) < 0.06 || Math.abs(dy + 0.5) < 0.04 || Math.abs(dx - 0.5) < 0.04 || Math.abs(dx + 0.5) < 0.04 ? 0.25 : 0) + (TX.matF('glass', x >> 1, y >> 1, 0) - 1) * 1.6), x, y)));
    seg(I, [0, 0, 5.6], [0, 0, 7.2], 2, IRON); ball(I, 0, 0, 7.3, 0.04, '#ff5040');
  }, { sym: true });
  piece('star.beacon', (I, b, sd, fr) => {
    box(I, -0.1, -0.1, 0, 0.1, 0.1, 0.6, '#8a8e98');
    for (let i = 0; i < 6; i++) seg(I, [0, 0, 0.6 + i * 1.8], [0, 0, 0.6 + (i + 1) * 1.8], 4, R(i & 1 ? WHITE : '#d8402a')[5]);
    const on = fr % 2 === 0;
    ball(I, 0, 0, 12, 0.07, on ? '#ff5040' : '#6a2a2a', { bias: on ? 0.3 : 0 });
    if (on) { const t = I.P(0, 0, 12); b.ell(t[0], t[1], 16, 16, (x, y, dx, dy, d) => (b.get(x, y) || hn(x, y, fr) > 0.3 * (1 - d) ? 0 : pk(255, 120, 90, 255))); }
  }, { sym: true, frames: 6 });
  piece('star.dish', (I, b, sd) => {
    cyl(I, 0, 0, 0, 1.6, 0.55, '#c8ccd4');
    cyl(I, 0, 0, 1.6, 6, 0.14, '#8a8e98');
    const c = I.P(0, 0, 9), d = rotN(1, 1, (4 - sd) & 3), sx = (d[0] - d[1]) > 0 ? 1 : -1;
    // (sheet panels: radial seams and rings, and A's mottle)
    b.ell(c[0], c[1], 78, 56, (x, y, dx, dy, dd) => sh(R('#e6e8ee'), c01(0.45 + 0.4 * dx * sx - 0.2 * dy + (dd > 0.85 ? 0.25 : 0) +
      (dd < 0.85 && (Math.cos(Math.atan2(dy, dx) * 12) > 0.93 || Math.abs(Math.sqrt(dd) - 0.55) < 0.025) ? -0.16 : 0) + (TX.matF('mottle', x >> 1, y >> 1, 0) - 1) * 2.2), x, y));
    b.tline(c[0] - 40 * sx, c[1] + 30, c[0] + 10 * sx, c[1] - 30, 3, R(IRON)[4]);
    b.tline(c[0] + 40 * sx, c[1] + 30, c[0] + 10 * sx, c[1] - 30, 3, R(IRON)[4]);
    b.ell(c[0] + 10 * sx, c[1] - 32, 5, 5, R('#d8402a')[5]);
  }, { w: 2, d: 2, off: 0 });
  piece('star.rocket', (I, b, sd) => {
    // (the pad and the nose keep A's clean dithered ramp, the pad with a stone speckle)
    cyl(I, 0, 0, 0, 0.6, 1.36, '#9a9ea8', { plain: true });
    const gx = 0.95, gy = -0.6, gantry = [gx, gy, () => {
      for (const [ox, oy] of [[-0.18, -0.18], [0.18, -0.18], [0.18, 0.18], [-0.18, 0.18]]) seg(I, [gx + ox, gy + oy, 0.6], [gx + ox, gy + oy, 17], 3, R('#c8302a')[4]);
      for (let z = 0.6; z < 17; z += 2) { seg(I, [gx - 0.18, gy + 0.18, z], [gx + 0.18, gy + 0.18, z + 2], 2, R('#c8302a')[5]); seg(I, [gx + 0.18, gy - 0.18, z], [gx + 0.18, gy + 0.18, z + 2], 2, R('#c8302a')[3]); }
      box(I, gx - 0.24, gy - 0.24, 17, gx + 0.24, gy + 0.24, 17.5, '#8a8e98');
      seg(I, [gx, gy, 9], [0.2, -0.15, 9], 3, R('#c8ccd4')[4]); seg(I, [gx, gy, 13], [0.2, -0.15, 13], 3, R('#c8ccd4')[4]);
    }];
    const rocket = [0, 0, () => {
      const fins = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      zs(sd, fins.filter((f) => !front(sd, f[0], f[1])).map((f) => [f[0], f[1], () => ip(I, [[f[0] * 0.25, f[1] * 0.25, 1], [f[0] * 0.65, f[1] * 0.65, 0.8], [f[0] * 0.25, f[1] * 0.25, 4.5]], '#d8302a', 3)]));
      cyl(I, 0, 0, 0.8, 15, 0.3, WHITE, { tex: (x, y, t, v) => sh(R(y < I.P(0, 0, 9)[1] && y > I.P(0, 0, 10.5)[1] ? '#3a6ae0' : WHITE), c01(v), x, y) });
      cone(I, 0, 0, 15, 21, 0.3, '#d8302a', { plain: true });
      zs(sd, fins.filter((f) => front(sd, f[0], f[1])).map((f) => [f[0], f[1], () => ip(I, [[f[0] * 0.25, f[1] * 0.25, 1], [f[0] * 0.65, f[1] * 0.65, 0.8], [f[0] * 0.25, f[1] * 0.25, 4.5]], '#d8302a', 5)]));
    }];
    zs(sd, [gantry, rocket]);
  }, { w: 3, d: 3, off: 0 });
  // (star.gate: an arch style below)

  // ================================================================ pirate, spooky, jungle (big and small pieces)
  piece('pirate.chest', (I, b, sd) => {
    box(I, -0.2, -0.13, 0, 0.2, 0.13, 1.1, WOOD, { tex: (x, y, f) => sh(R(WOOD), c01((f === 't' ? 0.65 : f === 'l' ? 0.5 : 0.3) + ((x >> 1) % 9 === 0 ? -0.25 : 0)), x, y) });
    box(I, -0.21, -0.14, 1.1, 0.21, 0.14, 1.5, WOOD_D);
    const c = I.P(0, 0, 1.6); for (let i = 0; i < 7; i++) b.ell(c[0] + (i - 3) * 4, c[1] - (i & 1) * 2, 3, 2, R(BRASS)[6 - (i & 1)]);
    for (const [nx, ny] of [[1, 0], [0, 1]]) if (front(sd, nx, ny)) { const p = I.P(nx * 0.21, ny * 0.14, 1.05); b.rect(p[0] - 2, p[1] - 3, 4, 5, R(BRASS)[5]); }
  }, { off: 0 });
  piece('pirate.flag', (I, b, sd, fr, col) => flag(I, sd, 0, 0, 12, 0.36, 2.4, col || '#23262e', '#f4f0e6'), { off: 0 });
  piece('pirate.lookout', (I, b, sd) => {
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((q) => [q[0], q[1], () => {
      seg(I, [q[0] * 0.65, q[1] * 0.65, 0], [q[0] * 0.42, q[1] * 0.42, 10], 6, R(WOOD)[q[0] + q[1] > 0 ? 4 : 3]);
    }]);
    zs(sd, legs.filter((l) => !front(sd, l[0], l[1]) || !front(sd, l[1], l[0])));
    for (const z of [3, 6.5]) { seg(I, [-0.6, 0.6, z - 2], [0.6, 0.6, z], 3, R(WOOD_D)[4]); seg(I, [0.6, -0.6, z - 2], [0.6, 0.6, z], 3, R(WOOD_D)[3]); }
    zs(sd, legs.filter((l) => front(sd, l[0], l[1]) && front(sd, l[1], l[0])));
    box(I, -0.6, -0.6, 10, 0.6, 0.6, 10.6, WOOD, { mat: 'plank' });
    seg(I, [0, 0, 10.6], [0, 0, 18], 5, R(WOOD_D)[4]);
    cyl(I, 0, 0, 15, 16.2, 0.25, WOOD, { r1: 0.3 });
    flag(I, sd, 0, 0, 20, 0.3, 1.6, '#23262e', '#f4f0e6');
    for (const [nx, ny] of [[1, 0], [0, 1]]) { box(I, nx ? 0.55 : -0.6, ny ? 0.55 : -0.6, 10.6, 0.6, 0.6, 12, WOOD_D); }
  }, { w: 2, d: 2, off: 0 });
  piece('spooky.lamp', (I, b, sd, fr) => {
    seg(I, [0, 0, 0], [0, 0, 5], 4, R('#1c1c1c')[3]);
    seg(I, [0, 0, 5], [0.25, 0, 5.6], 3, R('#1c1c1c')[3]);
    const l = I.P(0.25, 0, 4.6), fl = [0.9, 0.7, 1, 0.8, 0.95, 0.6][fr % 6];
    b.rect(l[0] - 5, l[1] - 10, 10, 12, R('#1c1c1c')[2]);
    b.rect(l[0] - 3, l[1] - 8, 6, 8, pk(255, 160 + 70 * fl, 60, 255));
  }, { off: 0, frames: 6 });
  piece('spooky.crypt', (I, b, sd) => {
    const S = '#8a8a92';
    box(I, -0.8, -0.65, 0, 0.8, 0.65, 6, S, { tex: (x, y, f) => sh(R(S), c01((f === 't' ? 0.7 : f === 'l' ? 0.5 : 0.3) + ((y >> 3) % 2 && (x >> 4) % 2 ? -0.05 : 0) + (hn(x >> 1, y >> 1, 4) < 0.06 ? -0.2 : 0) + (TX.matF('mottle', x >> 1, y >> 1, 0) - 1) * 2.2), x, y) });
    ip(I, [[-0.85, 0.7, 6], [0.85, 0.7, 6], [0.85, 0, 9], [-0.85, 0, 9]], '#5a5a64', 5, 'shingle');
    ip(I, [[0.85, -0.7, 6], [0.85, 0.7, 6], [0.85, 0, 9]], S, 3, 'brick');
    ip(I, [[-0.85, -0.7, 6], [0.85, -0.7, 6], [0.85, 0, 9], [-0.85, 0, 9]], '#5a5a64', 4, 'shingle');
    if (front(sd, 1, 0)) { const c = I.P(0.8, 0, 0); b.ell(c[0], c[1] - 18, 10, 20, (x, y, dx, dy) => (dy > 0.9 ? 0 : pkc('#1a1418'))); }
    else if (front(sd, -1, 0)) { const c = I.P(-0.8, 0, 6); b.rect(c[0] - 2, c[1] - 30, 4, 12, R(S)[6]); }
    const t = I.P(0.6, 0, 9); b.rect(t[0] - 1, t[1] - 14, 3, 14, R(S)[6]); b.rect(t[0] - 5, t[1] - 10, 11, 3, R(S)[6]);
  }, { w: 2, d: 2, off: 0 });
  piece('jungle.torch', (I, b, sd, fr) => {
    seg(I, [0, 0, 0], [0, 0, 4.5], 4, R('#b4a050')[4]);
    for (let z = 1; z < 4.5; z += 1.2) { const p = I.P(0, 0, z); b.rect(p[0] - 2, p[1], 5, 1, R('#6b5a28')[3]); }
    cyl(I, 0, 0, 4.5, 5, 0.1, '#4a3a20', { r1: 0.14 });
    const t = I.P(0, 0, 5), f = fr % 6;
    b.ell(t[0] + (f % 3) - 1, t[1] - 9, 6, 11, (x, y, dx, dy, d) => (d < 0.3 ? pkc('#fff0a0') : d < 0.65 ? pkc('#ffb030') : hn(x, y, f) < 0.7 ? pkc('#e85020') : 0));
  }, { sym: true, frames: 6 });
  piece('jungle.ruin', (I, b, sd) => {
    const S = '#a89a72', moss = (x, y, f) => sh(hn(x >> 1, y >> 1, 2) < 0.25 ? R('#5a7a3a') : R(S), c01((f === 't' ? 0.7 : f === 'l' ? 0.5 : 0.3) + ((y >> 3) & 1 ? 0.04 : -0.04)), x, y);
    zs(sd, [[-0.2, -0.2, () => box(I, -0.35, -0.35, 0, -0.05, -0.05, 6.5, S, { tex: moss })],
      [0.2, 0.15, () => box(I, 0.05, 0.0, 0, 0.35, 0.3, 3.2, S, { tex: moss })],
      [0.25, -0.25, () => box(I, 0.0, -0.4, 0, 0.4, -0.2, 1, S, { tex: moss })],
      [-0.25, 0.25, () => box(I, -0.4, 0.1, 0, -0.2, 0.4, 0.8, S, { tex: moss })]]);
  }, { off: 0 });
  piece('jungle.temple', (I, b, sd) => {
    const S = '#a89a72', tex = (x, y, f) => sh(hn(x >> 1, y >> 1, 7) < 0.15 ? R('#5a7a3a') : R(S), c01((f === 't' ? 0.68 : f === 'l' ? 0.5 : 0.3) + ((y >> 2) % 3 === 0 ? -0.06 : 0)), x, y);
    for (let i = 0; i < 4; i++) { const r = 0.95 - i * 0.18; box(I, -r, -r, i * 2.4, r, r, (i + 1) * 2.4, S, { tex }); }
    box(I, -0.3, -0.3, 9.6, 0.3, 0.3, 12.4, S, { tex });
    ip(I, [[-0.36, -0.36, 12.4], [0.36, -0.36, 12.4], [0.36, 0.36, 12.4], [-0.36, 0.36, 12.4]], S, 6);
    for (const [nx, ny] of [[1, 0], [0, 1]]) if (front(sd, nx, ny)) {
      const p = I.P(nx * 0.3, ny * 0.3, 9.6); b.rect(p[0] - 5, p[1] - 14, 10, 14, pkc('#1e1a12'));
      for (let i = 0; i < 4; i++) { const r = 0.95 - i * 0.18, a = I.P(nx * r, ny * r, i * 2.4), z = I.P(nx * r, ny * r, (i + 1) * 2.4); b.rect(a[0] - 8, z[1], 16, a[1] - z[1], (x, y) => R(S)[((y - z[1]) >> 2) & 1 ? 6 : 4]); }
    }
  }, { w: 2, d: 2, off: 0 });

  // ================================================================ gates, arches and fences
  // New styles of A's wall painter (76-classic-scenery.ui.js STYLES): an
  // edge piece is drawn in its (s, d, h) frame, s along the edge 0..1, d
  // the thickness, h in zu. An arch is two piers and a band of short
  // blocks on a half-round over the opening (A's stepped, solid look).
  function arch(W, o) {
    const H = W.VH, t = W.t, C = W.def.color, Kc = W.def.trim, p = o.pier || 0.13, rise = o.flat ? 0 : H * 0.3, spring = H - rise - (o.band || 0.6);
    const items = [[p / 2, () => o.pierFn ? o.pierFn(0, p) : prism(0, p, -0.02, t + 0.02, 0, H - (o.flat ? 0 : rise * 0.4), C, 1, o.capCol)],
      [1 - p / 2, () => o.pierFn ? o.pierFn(1 - p, 1) : prism(1 - p, 1, -0.02, t + 0.02, 0, H - (o.flat ? 0 : rise * 0.4), C, 1, o.capCol)]];
    const n = o.flat ? 1 : 9;
    for (let i = 0; i < n; i++) {
      const s0 = p + (1 - 2 * p) * i / n, s1 = p + (1 - 2 * p) * (i + 1) / n, sm = (s0 + s1) / 2;
      const hh = o.flat ? spring : spring + rise * Math.sin(Math.PI * (sm - p) / (1 - 2 * p));
      items.push([sm, () => prism(s0, s1, 0, t, hh, hh + (o.band || 0.6), i === (n >> 1) && o.key ? Kc : (o.bandCol || C))]);
    }
    W.mat = o.mat || null;
    for (const [, fn] of items.sort((a, b) => (WK_fwd() ? a[0] - b[0] : b[0] - a[0]))) fn();
    W.mat = null;
    if (o.deco) o.deco(H, t, spring, rise);
  }
  const WK_fwd = () => K.WK.fwd;
  const front_d = () => (K.WK.out ? -0.03 : K.WK.t + 0.03);
  STYLES.archHedge = (W) => arch(W, { mat: 'leaf', pier: 0.16, band: 0.9, deco: (H) => { for (let i = 0; i < 7; i++) dot(0.15 + i * 0.12, front_d(), H * 0.62 + Math.sin(i / 6 * Math.PI) * H * 0.3, 0.9, U.shade(W.def.color, 1.35)); } });
  STYLES.archBrick = (W) => arch(W, { mat: 'brick', key: true, capCol: U.shade(W.def.trim, 0.95), deco: (H, t) => { const segs = []; for (let h = 0.4; h < H * 0.6; h += 0.4) segs.push(0, h, 0.13, h, 0.87, h, 1, h); lines(segs, front_d(), U.shade(W.def.color, sideF() * 0.8), 0.5); } });
  STYLES.archGear = (W) => arch(W, { mat: 'metal', pier: 0.1, band: 0.45, bandCol: W.def.color, deco: (H, t, sp, rise) => {
    for (const s of [0.05, 0.95]) for (let h = 0.6; h < H - 0.6; h += 0.9) dot(s, front_d(), h, 0.9, W.def.trim);
    const d = front_d(); dot(0.5, d, sp + rise + 0.9, 3, U.shade(W.def.trim, 0.8)); dot(0.5, d, sp + rise + 0.9, 1.6, W.def.trim); dot(0.5, d, sp + rise + 0.9, 0.6, '#2a2c32');
  } });
  STYLES.archReef = (W) => arch(W, { mat: 'speck', pier: 0.15, band: 0.7, deco: (H, t, sp, rise) => { const d = front_d(); for (let i = 0; i < 9; i++) dot(0.1 + i * 0.1, d, sp + rise * Math.sin(Math.PI * i / 8) + 0.9 + (i & 1) * 0.3, 1.1, i % 3 ? W.def.trim : '#f6d2c8'); } });
  STYLES.archStory = (W) => arch(W, { pier: 0.12, band: 0.5, bandCol: W.def.trim, deco: (H, t, sp, rise) => { const d = front_d(); const cs = ['#f6e05a', '#ffffff', '#8ac2e8']; for (let i = 0; i < 11; i++) dot(0.12 + i * 0.076, d, sp + rise * Math.sin(Math.PI * i / 10) + 0.55, 1, cs[i % 3]); } });
  STYLES.archStar = (W) => arch(W, { mat: 'metal', pier: 0.11, band: 0.5, deco: (H, t, sp, rise) => { const d = front_d(); for (const s of [0.055, 0.945]) { const segs = [s, 0.4, s, H - rise * 0.4 - 0.3]; lines(segs, d, W.def.trim, 1.2); } dot(0.5, d, sp + rise + 0.9, 1.4, '#ff5040'); } });
  STYLES.archSpooky = (W) => arch(W, { pier: 0.08, band: 0.35, deco: (H, t, sp, rise) => {
    const d = front_d(), segs = [];
    for (let i = 1; i < 12; i++) { const s = 0.08 + i * 0.84 / 12, top = sp + rise * Math.sin(Math.PI * (s - 0.08) / 0.84); segs.push(s, 0, s, top); }
    lines(segs, d, W.def.color, 0.7);
    for (const s of [0.04, 0.96]) dot(s, d, H - rise * 0.4 + 0.3, 1.4, '#9a5ad8');
  } });
  STYLES.archJungle = (W) => arch(W, { mat: 'brick', flat: true, pier: 0.16, band: 0.7, key: true, deco: (H) => { const d = front_d(); for (let i = 0; i < 12; i++) dot(0.08 + i * 0.08, d, H - 0.5 - Math.abs(Math.sin(i * 1.7)) * 1.6, 0.8, i & 1 ? '#3f7a32' : '#5a9a3a'); } });
  // low fences of B's sets
  STYLES.pipes = (W) => {   // iron posts, two brass-jointed pipes
    const H = W.VH, t = W.t, C = W.def.color, Kc = W.def.trim;
    layers(() => { prism(0, 1, 0, t * 0.6, H * 0.35, H * 0.35 + 0.22, C); prism(0, 1, 0, t * 0.6, H * 0.8, H * 0.8 + 0.22, C); },
      () => { for (const s of sOrder([0.04, 0.5, 0.96])) { prism(s - 0.03, s + 0.03, -0.01, t + 0.01, 0, H + 0.15, Kc); } });
  };
  STYLES.planter = (W) => {   // a low trough of the piece's colour, flowers along the top
    const H = W.VH, t = W.t, C = W.def.color;
    W.mat = 'plank'; W.topMat = 'gravel';
    prism(0, 1, 0, t, 0, H * 0.55, C, 1, U.shade('#6c4c32', 1));
    W.mat = W.topMat = null;
    if (!W.lod) return;
    const cs = ['#e8342c', '#f4f4f4', '#f6d02c', '#a050d8'];
    for (let i = 0; i < 9; i++) { dot((i + 0.5) / 9, t * 0.5, H * 0.55 + 0.4 + (i & 1) * 0.25, 1.6, '#3f8a2e'); dot((i + 0.5) / 9, t * 0.5, H * 0.55 + 0.7 + (i & 1) * 0.25, 0.9, cs[i % 4]); }
  };
  STYLES.picketArch = (W) => {   // rounded pastel pickets (story.fence)
    const H = W.VH, t = W.t, C = W.def.color, Kc = W.def.trim;
    layers(() => { const n = W.lod === 2 ? 7 : 5, w = 0.6 / n; for (const s of sOrder(Array.from({ length: n }, (v, k) => (k + 0.5) / n))) prism(s - w / 2, s + w / 2, t * 0.2, t * 0.6, 0, H - Math.abs(s - 0.5) * 0.8, C, 1, U.shade(C, 1.1)); },
      () => prism(0, 1, t * 0.6, t, H * 0.35, H * 0.35 + 0.18, Kc));
  };
  // registration (VH under the flat box height; colours from the flat pieces)
  const wl = (id, style, color, trim, thick, VH, opt) => { wall(id, style, color, trim, thick, VH, flatArt(id).hz, opt); CS[id].classic.theme = true; };
  wl('hedge.arch', 'archHedge', '#2f6b2a', '#1f4f1c', 0.16, 5.6);
  wl('arch.brick', 'archBrick', '#a4462f', '#d8cfc4', 0.12, 5.8);
  wl('wall.planter', 'planter', '#f6c93a', '#b48c5a', 0.14, 2.4, {});
  wl('gear.fence', 'pipes', '#6a6e78', BRASS, 0.04, 1.8);
  wl('gear.arch', 'archGear', '#3a3c44', BRASS, 0.07, 8.6);
  wl('reef.fence', 'rope', '#e8c39a', '#ef7a6a', 0.03, 1.7);
  wl('reef.gate', 'archReef', '#e8b8a0', '#ef6a7a', 0.12, 8.4);
  wl('story.fence', 'picketArch', '#f4d6e4', '#b48c5a', 0.04, 1.8);
  wl('story.gate', 'archStory', '#f0e6d0', '#ef6aa8', 0.08, 8.4, { colourTo: 'trim' });
  wl('star.gate', 'archStar', '#c8ccd4', '#3cc4e8', 0.08, 8.4);
  wl('spooky.gate', 'archSpooky', '#1c1c1c', '#4b1f6b', 0.05, 8.4);
  wl('jungle.gate', 'archJungle', '#a89a72', '#7a6a4a', 0.12, 8.2);
})();
