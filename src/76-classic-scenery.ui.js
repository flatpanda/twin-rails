// 76-classic-scenery.ui.js -- the scenery of the Classic art skin. UI LAYER.
// Track K-CL-SCENERY of docs/fusion/PLAN.md section 4 (wave 4B).
//
// What lives here:
//   * Lift Hill Tycoon's (game A) pixel-art tree and shrub painters and its
//     small-object painters (beds, rocks, statues, fountains, theme props),
//     lifted with their helpers and run unchanged on the Buf raster of
//     74-classic-core.ui.js. Each fused scenery id that has an A counterpart
//     gets a native entry in the classic skin's 'scenery' table (B's ART
//     shape {r, hz, sym, vars, draw(pen, o, ctx)}); its draw() blits the A
//     bitmap (2 px per L-px, EPX above that) at the sprite's anchor.
//     Recolourable pieces pass the player's colour into the painter; garden
//     pieces show A's three health frames (B's lush / thirsty / wilted
//     states), and a planter without frames gets A's dry tint.
//   * A's 3D wall painter (16 wall styles drawn as solid prisms, panes and
//     lines in an edge frame) driven by B's edge frame: one wall sprite per
//     view side and slope, as B's wall drawer asks for it.
//   * The park fence (terrain.fence) in A's look: two rails and three posts.
//   * The ownership overlay colours in A's tones (land for sale yellow,
//     construction rights blue), while the classic skin is active.
// Every fused id without an A counterpart (landmarks, multi-tile pieces,
// B's own themes) keeps the flat art through the pixelise finish of
// 74-classic-core.ui.js (no native entry here). Native classic art is not
// pixelised again.
//
// Sprites are built lazily: the A painter runs into a Buf the first time a
// piece is drawn at some scale, and the cropped bitmap is kept (bounded) so
// that the sprite cache's other scales and the thumbnails reuse it. The
// boxes (r, hz) are fixed per entry, measured to hold every variant
// (test/classic-scenery.test.mjs checks that, without a canvas).
//
// Nothing here touches the sim. At load time the file only fills the tables
// of G.classic.skin; it does nothing when the classic core is missing.
(function () {
  'use strict';
  const G = globalThis.G, C = G.classic, X = G.gfx, I = G.iso;
  if (!C || !C.skin || !G.skins) return;
  const { Buf, ramp, sh, hn, rng, hash32, pk, pkc, rgb, snapOutline, shadow, Iso } = C;

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:995-1465, 1477
  // ================================================================ trees
  // ================================================================ trees
  // Drawn at 2x into a scratch buffer with the ground point at (TAX, TAY).
  // (a larger scratch than A's 160 x 200: the fused trees are drawn bigger)
  const TW = 200, TH = 260, TAX = 100, TAY = 246;
  const c01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  function vtint(c, v) {
    const d = [[0, 0, 0], [12, 8, -8], [-10, -6, -2], [-8, 0, 12]][v & 3];
    const r = rgb(c);
    return [r[0] + d[0], r[1] + d[1], r[2] + d[2]];
  }

  // Leaf clumps painted back-to-front with sphere + canopy shading.
  // clump = {x, y, r, g (canopy-level light -1..1), k (depth key), R? ramp}
  function paintClumps(b, R, clumps, seed, o) {
    o = o || {};
    clumps.sort((a, c) => a.k - c.k);
    const rag = o.rag == null ? 1 : o.rag, sy = o.sy || 1, bias = o.bias || 0;
    for (const cl of clumps) {
      const RR = cl.R || R;
      b.ell(cl.x, cl.y, cl.r, cl.r * sy, (px, py, dx, dy, d) => {
        const n1 = hn(px >> 1, py >> 1, seed);
        if (d > 0.66 && n1 < (d - 0.66) * 2.6 * rag) return 0;
        const nz = Math.sqrt(1 - d);
        const l = -0.5 * dx - 0.62 * dy + 0.6 * nz;
        let v = 0.3 + 0.44 * l + 0.26 * cl.g + (n1 - 0.5) * 0.2 + (hn(px, py, seed + 7) - 0.5) * 0.08 + bias;
        if (d > 0.72 && b.get(px, py)) v -= 0.26;
        return sh(RR, c01(v), px, py);
      });
    }
  }
  // Clumps distributed over an ellipsoid canopy shell.
  function roundCanopy(seed, cx, cy, rx, rz, rd, n, rmin, rmax, o) {
    o = o || {};
    const rnd = rng(seed), out = [];
    for (let i = 0; i < n; i++) {
      let x, y, z, d;
      do { x = rnd() * 2 - 1; y = rnd() * 2 - 1; z = rnd() * 2 - 1; d = x * x + y * y + z * z; } while (d > 1 || d < 0.04);
      const s = ((o.inner || 0.62) + (1 - (o.inner || 0.62)) * rnd()) / Math.sqrt(d);
      x *= s; y *= s; z *= s;
      if (o.flat && z < -0.3) z = -0.3 + (z + 0.3) * o.flat;
      const g = x * -0.62 + y * 0.3 + z * 0.72;
      const r = rmin + rnd() * (rmax - rmin);
      out.push({ x: cx + x * (rx - r * 0.55), y: cy - z * (rz - r * 0.55) + y * rd * 0.5, r, g, k: y * 0.89 + z * 0.45 });
    }
    return out;
  }
  // Tapered trunk/branch with cylindrical shading (u across, bark streaks).
  function trunk(b, R, x0, y0, x1, y1, w0, w1, seed, tex) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const pts = [[x0 + nx * w0 / 2, y0 + ny * w0 / 2], [x1 + nx * w1 / 2, y1 + ny * w1 / 2],
      [x1 - nx * w1 / 2, y1 - ny * w1 / 2], [x0 - nx * w0 / 2, y0 - ny * w0 / 2]];
    b.poly(pts, (px, py) => {
      const qx = px + 0.5 - x0, qy = py + 0.5 - y0;
      const t = c01((qx * dx + qy * dy) / (L * L));
      const hw = (w0 + (w1 - w0) * t) / 2;
      let u = (qx * nx + qy * ny) / hw;           // -1..1 across the limb
      if (nx > 0) u = -u;                          // keep u = -1 on the screen-left side
      let v = 0.6 - 0.36 * u + (hn(px, py >> 2, seed) - 0.5) * 0.22;
      if (tex) v = tex(px, py, u, v, t);
      return v < 0 ? 0 : sh(R, c01(v), px, py);
    });
  }
  // Conifer built from stacked skirts (bottom tier first).
  function conifer(b, R, cx, baseY, topY, wBot, tiers, seed, o) {
    o = o || {};
    const Ht = baseY - topY;
    for (let i = 0; i < tiers; i++) {
      const f0 = i / tiers, f1 = (i + 1) / tiers;
      const yb = baseY - Ht * f0 * 0.9, yt = topY + (i === tiers - 1 ? 0 : Ht * (1 - Math.min(1, f1 + 0.22)));
      const wb = wBot * (1 - f0 * (o.taper || 0.8)), wt = i === tiers - 1 ? 0.5 : wb * 0.25, ry = wb * 0.3;
      const jag = o.jag == null ? 1 : o.jag;
      // shadow band cast onto the tier below
      if (i) {
        for (let x = Math.floor(cx - wb); x <= cx + wb; x++) {
          const dx = (x + 0.5 - cx) / wb, ey = yb + ry * Math.sqrt(Math.max(0, 1 - dx * dx));
          const bh = 2 + ((hn(x >> 1, i, seed + 5) * 3) | 0);
          for (let y = Math.floor(ey); y < ey + bh; y++) { const c = b.get(x, y); if (c) b.px(x, y, sh(R, 0.2, x, y)); }
        }
      }
      for (let y = Math.floor(yt); y <= Math.ceil(yb + ry); y++) {
        const t = c01((y - yt) / (yb - yt));
        const hw = wt + (wb - wt) * Math.pow(t, o.curve || 0.9);
        for (let x = Math.floor(cx - hw - 1); x <= Math.ceil(cx + hw + 1); x++) {
          const dx = (x + 0.5 - cx) / hw;
          if (dx < -1 || dx > 1 || y < yt) continue;
          const nj = hn(x >> 1, i * 7 + 3, seed);
          const edgeY = yb + ry * Math.sqrt(Math.max(0, 1 - dx * dx)) - (nj * 4 + ((x >> 1) & 1) * 2) * jag;
          if (y > edgeY) continue;
          if (Math.abs(dx) > 0.82 && hn(x >> 1, y >> 1, seed + 1) < (Math.abs(dx) - 0.82) * 4 * jag) continue;
          const nz = Math.sqrt(1 - dx * dx);
          let v = 0.42 - 0.3 * dx + 0.14 * nz + 0.22 * t + (hn(x >> 1, y >> 1, seed + 2) - 0.5) * 0.3 + (1 - f0) * -0.02 + f0 * 0.08;
          if (edgeY - y < 2) v += 0.1;
          b.px(x, y, sh(R, c01(v + (o.bias || 0)), x, y));
        }
      }
    }
  }
  // Curved frond / leaf spray: spine from (x0,y0) along (dx,dy) with droop,
  // leaflets on both sides. Used by palms, ferns and bamboo.
  function frond(b, R, x0, y0, dx, dy, droop, leaf, seed, o) {
    o = o || {};
    const n = Math.max(6, Math.ceil(Math.hypot(dx, dy) / 1.5));
    let px0 = x0, py0 = y0;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const x = x0 + dx * t, y = y0 + dy * t + droop * t * t;
      const tx = x - px0, ty = y - py0, L = Math.hypot(tx, ty) || 1;
      const nx = -ty / L, ny = tx / L;
      const len = leaf * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.08)) * (o.taper ? (1 - t * 0.5) : 1);
      const lit = o.lit == null ? 0.5 : o.lit;
      for (const side of [-1, 1]) {
        const ex = x + nx * side * len + tx / L * len * 0.2, ey = y + ny * side * len + Math.abs(len) * (o.hang || 0.55);
        const up = (ny * side) < 0;
        const lc = (qx, qy) => sh(R, c01(lit + (up ? 0.22 : -0.12) + (hn(qx, qy, seed) - 0.5) * 0.25), qx, qy);
        b.line(x, y, ex, ey, lc);
        if (o.thick) b.line(x + 1, y, ex + 1, ey, lc);
      }
      b.line(px0, py0, x, y, sh(R, c01(lit + 0.1), x | 0, y | 0));
      if (o.thick) b.line(px0, py0 + 1, x, y + 1, sh(R, c01(lit - 0.05), x | 0, y | 0));
      px0 = x; py0 = y;
    }
  }

  const BARK = '#6e4b2e', BARK_D = '#4e3524';
  const TREE = {
    oak(b, k, v, sd) {
      const R = ramp(vtint('#4c8a2c', v)), T = ramp(BARK);
      trunk(b, T, TAX, TAY, TAX + 2, TAY - 30 * k, 8 * k, 4 * k, sd);
      trunk(b, T, TAX, TAY - 18 * k, TAX - 12 * k, TAY - 32 * k, 3 * k, 2 * k, sd);
      trunk(b, T, TAX + 1, TAY - 20 * k, TAX + 12 * k, TAY - 34 * k, 3 * k, 2 * k, sd);
      const cy = TAY - 40 * k;
      b.ell(TAX, cy + 2 * k, 18 * k, 13 * k, (x, y) => sh(R, 0.1, x, y));
      paintClumps(b, R, roundCanopy(sd, TAX, cy, 22 * k, 16 * k, 16 * k, 34, 5.5 * k, 8.5 * k, { flat: 0.6 }), sd);
      return [17 * k, 7 * k];
    },
    beech(b, k, v, sd) {
      const R = ramp(vtint('#7e3f3a', v)), T = ramp('#7a7468');
      trunk(b, T, TAX, TAY, TAX, TAY - 34 * k, 7 * k, 4 * k, sd);
      const cy = TAY - 42 * k;
      b.ell(TAX, cy + 2 * k, 19 * k, 14 * k, (x, y) => sh(R, 0.1, x, y));
      paintClumps(b, R, roundCanopy(sd, TAX, cy, 23 * k, 19 * k, 17 * k, 38, 5 * k, 8 * k, { flat: 0.5 }), sd);
      return [18 * k, 7 * k];
    },
    maple(b, k, v, sd) {
      const R = ramp(vtint('#d2562a', v)), R2 = ramp(vtint('#e89a2c', v)), T = ramp(BARK_D);
      trunk(b, T, TAX, TAY, TAX, TAY - 28 * k, 6 * k, 3 * k, sd);
      trunk(b, T, TAX, TAY - 16 * k, TAX - 9 * k, TAY - 30 * k, 2.5 * k, 1.5 * k, sd);
      const cy = TAY - 38 * k;
      b.ell(TAX, cy + 2 * k, 16 * k, 13 * k, (x, y) => sh(R, 0.08, x, y));
      const cl = roundCanopy(sd, TAX, cy, 20 * k, 17 * k, 15 * k, 32, 5 * k, 7.5 * k);
      cl.forEach((c, i) => { if (i % 4 === 1) c.R = R2; });
      paintClumps(b, R, cl, sd);
      return [15 * k, 6 * k];
    },
    cherry(b, k, v, sd) {
      const R = ramp(vtint('#f0a2c2', v)), R2 = ramp('#f8dce8'), T = ramp('#5e3a34');
      trunk(b, T, TAX, TAY, TAX + 2 * k, TAY - 20 * k, 5 * k, 3 * k, sd);
      trunk(b, T, TAX + 2 * k, TAY - 18 * k, TAX - 12 * k, TAY - 28 * k, 2.5 * k, 1.5 * k, sd);
      trunk(b, T, TAX + 2 * k, TAY - 18 * k, TAX + 14 * k, TAY - 27 * k, 2.5 * k, 1.5 * k, sd);
      const cy = TAY - 32 * k;
      b.ell(TAX, cy + 2 * k, 17 * k, 10 * k, (x, y) => sh(ramp('#b0607a'), 0.2, x, y));
      const cl = roundCanopy(sd, TAX, cy, 22 * k, 13 * k, 16 * k, 34, 4.5 * k, 7 * k, { flat: 0.4 });
      cl.forEach((c, i) => { if (i % 5 === 2) c.R = R2; });
      paintClumps(b, R, cl, sd, { bias: 0.08 });
      return [16 * k, 6 * k];
    },
    birch(b, k, v, sd) {
      const R = ramp(vtint('#8cbc3c', v)), T = ramp('#e8e4da');
      const bark = (px, py, u, val) => (hn(px >> 2, py >> 1, sd + 3) < 0.18 && Math.abs(u) < 0.9 ? 0.08 : val + 0.1);
      trunk(b, T, TAX, TAY, TAX + 2 * k, TAY - 48 * k, 4.5 * k, 2 * k, sd, bark);
      trunk(b, T, TAX + 1 * k, TAY - 30 * k, TAX - 7 * k, TAY - 42 * k, 2 * k, 1 * k, sd, bark);
      const cy = TAY - 44 * k;
      const cl = roundCanopy(sd, TAX + k, cy, 13 * k, 18 * k, 12 * k, 26, 3.5 * k, 6 * k, { inner: 0.4 });
      paintClumps(b, R, cl, sd, { rag: 1.4 });
      return [10 * k, 4 * k];
    },
    eucalyptus(b, k, v, sd) {
      const R = ramp(vtint('#6f9e86', v)), T = ramp('#d8ccb8');
      const bark = (px, py, u, val) => val + (hn(px >> 3, py >> 3, sd) - 0.5) * 0.35;
      trunk(b, T, TAX, TAY, TAX - 2 * k, TAY - 50 * k, 5 * k, 2.5 * k, sd, bark);
      trunk(b, T, TAX - 1 * k, TAY - 34 * k, TAX + 10 * k, TAY - 50 * k, 2.5 * k, 1.5 * k, sd, bark);
      trunk(b, T, TAX - 1 * k, TAY - 40 * k, TAX - 11 * k, TAY - 54 * k, 2 * k, 1 * k, sd, bark);
      const cl = [].concat(
        roundCanopy(sd, TAX - 9 * k, TAY - 56 * k, 9 * k, 7 * k, 8 * k, 10, 3.5 * k, 5.5 * k),
        roundCanopy(sd + 1, TAX + 10 * k, TAY - 52 * k, 9 * k, 7 * k, 8 * k, 10, 3.5 * k, 5.5 * k),
        roundCanopy(sd + 2, TAX, TAY - 62 * k, 9 * k, 7 * k, 8 * k, 10, 3.5 * k, 5.5 * k));
      paintClumps(b, R, cl, sd, { rag: 1.3 });
      return [13 * k, 5 * k];
    },
    poplar(b, k, v, sd) {
      const R = ramp(vtint('#5c9c34', v)), T = ramp(BARK);
      trunk(b, T, TAX, TAY, TAX, TAY - 14 * k, 4 * k, 3 * k, sd);
      const cy = TAY - 40 * k;
      b.ell(TAX, cy, 7 * k, 26 * k, (x, y) => sh(R, 0.1, x, y));
      paintClumps(b, R, roundCanopy(sd, TAX, cy, 9 * k, 29 * k, 8 * k, 30, 3.5 * k, 5.5 * k), sd);
      return [7 * k, 3 * k];
    },
    cypress(b, k, v, sd) {
      const R = ramp(vtint('#2f6036', v));
      const top = TAY - 62 * k, bot = TAY - 2 * k;
      for (let y = Math.floor(top); y < bot; y++) {
        const t = (y - top) / (bot - top);
        const hw = 7.5 * k * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.95)) * (0.55 + 0.45 * t);
        for (let x = Math.floor(TAX - hw); x <= TAX + hw; x++) {
          const u = (x + 0.5 - TAX) / hw;
          if (Math.abs(u) > 0.75 && hn(x >> 1, y >> 1, sd) < (Math.abs(u) - 0.75) * 3) continue;
          const swirl = Math.sin((y + u * 6 * k) * 0.45 / k) * 0.12;
          b.px(x, y, sh(R, c01(0.5 - 0.34 * u + swirl + (hn(x >> 1, y >> 1, sd + 1) - 0.5) * 0.28), x, y));
        }
      }
      trunk(b, ramp(BARK), TAX, TAY, TAX, TAY - 3 * k, 3 * k, 3 * k, sd);
      return [6 * k, 3 * k];
    },
    willow(b, k, v, sd) {
      const R = ramp(vtint('#8fb44e', v)), T = ramp(BARK);
      const cy = TAY - 38 * k, rnd = rng(sd);
      // strands behind the trunk
      const strand = (sx, front) => {
        const y0 = cy + (front ? 6 : 2) * k + rnd() * 4 * k, len = (18 + rnd() * 12) * k;
        for (let i = 0; i < len; i++) {
          const x = sx + Math.sin(i * 0.25 + sx) * 0.8 * k, y = y0 + i;
          const val = (front ? 0.5 : 0.2) - (sx - TAX) / (40 * k) * 0.3 + (hn(x >> 1, y >> 1, sd) - 0.5) * 0.3 - i / len * 0.15;
          b.px(x, y, sh(R, c01(val), x | 0, y));
          if (hn(x, y >> 1, sd + 4) < 0.5) b.px(x + 1, y, sh(R, c01(val - 0.1), (x | 0) + 1, y));
        }
      };
      for (let i = 0; i < 16; i++) strand(TAX + (rnd() * 2 - 1) * 20 * k, false);
      trunk(b, T, TAX, TAY, TAX - 1 * k, TAY - 28 * k, 8 * k, 5 * k, sd);
      trunk(b, T, TAX - 1 * k, TAY - 22 * k, TAX + 12 * k, TAY - 34 * k, 3 * k, 2 * k, sd);
      paintClumps(b, R, roundCanopy(sd, TAX, cy, 23 * k, 12 * k, 16 * k, 30, 5 * k, 7.5 * k, { flat: 0.3 }), sd);
      for (let i = 0; i < 26; i++) strand(TAX + (rnd() * 2 - 1) * 22 * k, true);
      return [19 * k, 7 * k];
    },
    pine(b, k, v, sd) {
      const R = ramp(vtint('#2f5c40', v)), T = ramp('#a0603a');
      const bark = (px, py, u, val, t) => val + (t > 0.5 ? 0.12 : -0.05);
      trunk(b, T, TAX, TAY, TAX + 1 * k, TAY - 56 * k, 5 * k, 2.5 * k, sd, bark);
      trunk(b, T, TAX + 1 * k, TAY - 44 * k, TAX - 10 * k, TAY - 52 * k, 2 * k, 1 * k, sd, bark);
      trunk(b, T, TAX + 1 * k, TAY - 48 * k, TAX + 11 * k, TAY - 56 * k, 2 * k, 1 * k, sd, bark);
      const cl = [].concat(
        roundCanopy(sd, TAX - 9 * k, TAY - 54 * k, 9 * k, 5 * k, 9 * k, 10, 4 * k, 6 * k, { flat: 0.3 }),
        roundCanopy(sd + 1, TAX + 10 * k, TAY - 58 * k, 9 * k, 5 * k, 9 * k, 10, 4 * k, 6 * k, { flat: 0.3 }),
        roundCanopy(sd + 2, TAX, TAY - 66 * k, 11 * k, 6 * k, 10 * k, 12, 4 * k, 6.5 * k, { flat: 0.3 }));
      paintClumps(b, R, cl, sd, { sy: 0.8 });
      return [12 * k, 5 * k];
    },
    fir(b, k, v, sd) {
      const R = ramp(vtint('#2d6a3c', v));
      trunk(b, ramp(BARK), TAX, TAY, TAX, TAY - 10 * k, 4 * k, 3 * k, sd);
      conifer(b, R, TAX, TAY - 7 * k, TAY - 64 * k, 17 * k, 6, sd);
      return [14 * k, 6 * k];
    },
    spruce(b, k, v, sd) {
      const R = ramp(vtint('#3c6c6e', v));
      trunk(b, ramp(BARK_D), TAX, TAY, TAX, TAY - 8 * k, 3.5 * k, 3 * k, sd);
      conifer(b, R, TAX, TAY - 5 * k, TAY - 66 * k, 12.5 * k, 8, sd, { jag: 1.2, taper: 0.86, curve: 1.3 });
      return [10 * k, 4 * k];
    },
    palm(b, k, v, sd) {
      const R = ramp(vtint('#4e9c2e', v)), T = ramp('#9a7a52');
      const H = 54 * k, lean = 9 * k;
      const cx = TAX + lean, cy = TAY - H;
      const pt = t => [TAX + lean * t * t, TAY - H * t];
      // trunk rings
      for (let i = 0; i <= 60; i++) {
        const t = i / 60, [x, y] = pt(t), w = (5 - 1.6 * t) * k;
        const ring = (Math.floor(t * 18) & 1) ? 0.08 : -0.06;
        for (let dx = -w / 2; dx <= w / 2; dx += 0.5) {
          const u = dx / (w / 2);
          b.px(x + dx, y, sh(T, c01(0.6 - 0.34 * u + ring + (hn((x + dx) | 0, y | 0, sd) - 0.5) * 0.12), (x + dx) | 0, y | 0));
        }
      }
      const n = 9, fr = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.3 + (hn(i, 1, sd) - 0.5) * 0.4;
        fr.push({ a, d: Math.sin(a) });
      }
      fr.sort((p, q) => p.d - q.d);
      let trunkDrawn = false;
      for (const f of fr) {
        if (!trunkDrawn && f.d > -0.2) {
          // coconuts
          for (const [ox, oy] of [[-2, 2], [2, 3], [0, 4]]) b.ell(cx + ox * k, cy + oy * k, 2 * k, 2 * k, (x, y, dx, dy) => sh(ramp('#6a4a2a'), c01(0.5 - 0.4 * dx - 0.4 * dy), x, y));
          trunkDrawn = true;
        }
        const h1 = hn(f.a * 10 | 0, 2, sd), L = (19 + 4 * h1) * k;
        frond(b, R, cx, cy, Math.cos(f.a) * L, Math.sin(f.a) * L * 0.45 - (11 + 8 * h1) * k, (20 + 6 * h1) * k, 4 * k, sd,
          { lit: 0.45 + 0.15 * f.d - 0.15 * Math.cos(f.a), thick: true, hang: 0.8 });
      }
      return [13 * k, 5 * k];
    },
    dead(b, k, v, sd) {
      const T = ramp(vtint('#8a7a68', v)), rnd = rng(sd);
      const br = (x, y, a, len, w, depth) => {
        const x1 = x + Math.cos(a) * len, y1 = y - Math.sin(a) * len;
        trunk(b, T, x, y, x1, y1, w, Math.max(1.5, w * 0.6), sd);
        if (depth <= 0) return;
        const nb = depth > 2 ? 2 : 1 + (rnd() < 0.6 ? 1 : 0);
        for (let i = 0; i < nb; i++) br(x1, y1, a + (i ? -1 : 1) * (0.35 + rnd() * 0.45), len * (0.62 + rnd() * 0.15), w * 0.62, depth - 1);
      };
      br(TAX, TAY, Math.PI / 2 + (rnd() - 0.5) * 0.15, 22 * k, 6 * k, 4);
      return [12 * k, 5 * k];
    },
    cactus(b, k, v, sd) {
      const R = ramp(vtint('#4a8c3c', v));
      const col = (x0, y0, x1, y1, w) => {
        b.poly([[x0 - w, y0], [x0 + w, y0], [x1 + w, y1], [x1 - w, y1]], (x, y) => {
          const u = (x + 0.5 - x0) / w;
          const rib = (Math.round((u + 1) * 2.5) & 1) ? 0.08 : -0.08;
          return sh(R, c01(0.56 - 0.36 * u + rib), x, y);
        });
        b.ell(x1, y1, w, w * 0.9, (x, y, dx, dy) => sh(R, c01(0.6 - 0.36 * dx - 0.2 * dy), x, y));
      };
      const h = 34 * k;
      col(TAX - 8 * k, TAY - 12 * k, TAX - 8 * k, TAY - 22 * k, 2.6 * k);
      b.poly([[TAX - 8 * k, TAY - 15 * k], [TAX, TAY - 15 * k], [TAX, TAY - 10 * k], [TAX - 8 * k, TAY - 10 * k]], (x, y) => sh(R, c01(0.45 + (TAY - 12.5 * k - y) / (5 * k) * 0.3), x, y));
      col(TAX, TAY, TAX, TAY - h, 4.2 * k);
      col(TAX + 8 * k, TAY - 18 * k, TAX + 8 * k, TAY - 28 * k, 2.4 * k);
      b.poly([[TAX, TAY - 21 * k], [TAX + 8 * k, TAY - 21 * k], [TAX + 8 * k, TAY - 16 * k], [TAX, TAY - 16 * k]], (x, y) => sh(R, c01(0.35 + (TAY - 18.5 * k - y) / (5 * k) * 0.3), x, y));
      const fl = pkc(v & 1 ? '#f0d040' : '#f06a8a');
      b.px(TAX - 1, TAY - h - 4 * k, fl); b.px(TAX, TAY - h - 4 * k - 1, fl); b.px(TAX + 1, TAY - h - 4 * k, fl);
      return [9 * k, 4 * k];
    },
    bush_round(b, k, v, sd) {
      const R = ramp(vtint('#4a8a30', v));
      const cy = TAY - 7 * k;
      b.ell(TAX, cy + 1 * k, 7 * k, 5 * k, (x, y) => sh(R, 0.1, x, y));
      paintClumps(b, R, roundCanopy(sd, TAX, cy, 9.5 * k, 7 * k, 8 * k, 14, 3.5 * k, 5 * k, { flat: 0.2 }), sd);
      return [8 * k, 3.5 * k];
    },
    bush_flowering(b, k, v, sd, fc) {   // (fc: the flower colour of a recoloured piece)
      const R = ramp(vtint('#3f7e2e', v));
      const F = ramp(fc || ['#f07aa8', '#e8403a', '#f8f4f0', '#f0c83a'][v & 3]);
      const cy = TAY - 7 * k;
      b.ell(TAX, cy + 1 * k, 7 * k, 5 * k, (x, y) => sh(R, 0.1, x, y));
      paintClumps(b, R, roundCanopy(sd, TAX, cy, 9.5 * k, 7 * k, 8 * k, 14, 3.5 * k, 5 * k, { flat: 0.2 }), sd);
      // open blooms of 3 x 3 px all over the crown (A's 2 x 2 specks read as a plain bush in the park)
      const rnd = rng(sd + 9);
      for (let i = 0; i < 34; i++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
        const x = Math.round(TAX + Math.cos(a) * r * 8 * k), y = Math.round(cy - 2 * k + Math.sin(a) * r * 5.5 * k);
        if (!b.get(x, y)) continue;
        const lit = x < TAX + 2 * k && y < cy + 1 * k;
        b.rect(x - 1, y - 1, 3, 3, F[lit ? 5 : 4]);
        b.px(x - 1, y - 1, F[lit ? 7 : 6]); b.px(x, y - 1, F[lit ? 6 : 5]); b.px(x + 1, y + 1, F[3]); b.px(x, y, pkc('#fff0f4'));
      }
      return [8 * k, 3.5 * k];
    },
    hedge_block(b, k, v, sd) {
      const R = ramp(vtint('#3e7e2c', v));
      const I = Iso(b, TAX, TAY, 0);
      const leaf = (x, y, face) => {
        const base = face === 't' ? 0.66 : face === 'l' ? 0.46 : 0.26;
        return sh(R, c01(base + (hn(x >> 1, y >> 1, sd) - 0.5) * 0.36 + (hn(x, y, sd + 1) - 0.5) * 0.1), x, y);
      };
      I.box(-0.24, -0.24, 0, 0.24, 0.24, 1.5, R, { tex: leaf });
      return [0, 0];
    },
    fern(b, k, v, sd) {
      const R = ramp(vtint('#4c9a3a', v));
      const n = 8;
      const fr = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.2; fr.push({ a, d: Math.sin(a) }); }
      fr.sort((p, q) => p.d - q.d);
      for (const f of fr) {
        const h1 = hn(f.a * 9 | 0, 3, sd), L = (9 + 3 * h1) * k;
        frond(b, R, TAX, TAY - 1 * k, Math.cos(f.a) * L, Math.sin(f.a) * L * 0.45 - (12 + 5 * h1) * k, (12 + 3 * h1) * k, 2.2 * k, sd,
          { lit: 0.42 + 0.18 * f.d - 0.12 * Math.cos(f.a), hang: 0.25, thick: true });
      }
      return [8 * k, 3.5 * k];
    },
    reeds(b, k, v, sd) {
      const R = ramp(vtint('#6c9a3a', v)), C = ramp('#6a4428'), rnd = rng(sd);
      const st = [];
      for (let i = 0; i < 9; i++) st.push({ x: TAX + (rnd() * 2 - 1) * 6 * k, d: rnd(), h: (16 + rnd() * 9) * k, bend: (rnd() - 0.5) * 5 * k });
      st.sort((p, q) => p.d - q.d);
      st.forEach((s, i) => {
        const y0 = TAY - s.d * 3 * k;
        for (let y = 0; y < s.h; y++) {
          const t = y / s.h, x = s.x + s.bend * t * t;
          b.px(x, y0 - y, sh(R, c01(0.35 + s.d * 0.3 + t * 0.15), x | 0, y));
          b.px(x + 1, y0 - y, sh(R, c01(0.2 + s.d * 0.3), (x | 0) + 1, y));
        }
        if (i % 2 === 0) {
          const x = s.x + s.bend, y = y0 - s.h;
          b.ell(x + 1, y + 3 * k, 1.6 * k, 3.4 * k, (px, py, dx) => sh(C, c01(0.55 - 0.4 * dx), px, py));
        }
      });
      for (let i = 0; i < 7; i++) {
        const x0 = TAX + (rnd() - 0.5) * 8 * k, hgt = (8 + rnd() * 8) * k, lean = (rnd() * 2 - 1) * 7 * k, lit = 0.3 + rnd() * 0.4;
        for (let y = 0; y < hgt; y++) {
          const t = y / hgt, x = x0 + lean * t * t;
          b.px(x, TAY - 1 - y, sh(R, c01(lit + t * 0.25), x | 0, y));
          if (t < 0.6) b.px(x + 1, TAY - 1 - y, sh(R, c01(lit - 0.12), (x | 0) + 1, y));
        }
      }
      return [6 * k, 2.5 * k];
    },
    tall_grass(b, k, v, sd) {
      const R = ramp(vtint('#7aa83c', v)), rnd = rng(sd);
      for (let i = 0; i < 22; i++) {
        const x0 = TAX + (rnd() * 2 - 1) * 5 * k, y0 = TAY - rnd() * 2 * k;
        const hgt = (6 + rnd() * 6) * k, lean = (rnd() * 2 - 1) * 6 * k;
        const lit = 0.3 + rnd() * 0.5;
        for (let y = 0; y < hgt; y++) {
          const t = y / hgt, x = x0 + lean * t * t;
          b.px(x, y0 - y, sh(R, c01(lit + t * 0.3), x | 0, y));
          if (t < 0.5) b.px(x + 1, y0 - y, sh(R, c01(lit - 0.1), (x | 0) + 1, y));
        }
      }
      return [7 * k, 3 * k];
    },
    bamboo(b, k, v, sd) {
      const R = ramp(vtint('#6ca83a', v)), L = ramp(vtint('#4c9030', v)), rnd = rng(sd);
      const st = [];
      for (let i = 0; i < 6; i++) st.push({ x: TAX + (i - 2.5) * 3 * k + (rnd() - 0.5) * 2 * k, d: rnd(), h: (38 + rnd() * 12) * k });
      st.sort((p, q) => p.d - q.d);
      for (const s of st) {
        const y0 = TAY - s.d * 4 * k, w = 2.2 * k;
        for (let y = 0; y < s.h; y++) {
          const node = (y % (7 * k | 0)) < 2;
          for (let dx = 0; dx < w; dx++) {
            const u = dx / w * 2 - 1;
            b.px(s.x + dx, y0 - y, sh(R, c01(0.6 - 0.35 * u + (node ? -0.3 : 0) + s.d * 0.1), (s.x + dx) | 0, y));
          }
        }
        for (let j = 0; j < 3; j++) {
          const yy = y0 - s.h + j * 7 * k, dir = (j + (s.x | 0)) & 1 ? 1 : -1;
          frond(b, L, s.x + w / 2, yy, dir * 9 * k, -2 * k, 5 * k, 1.8 * k, sd + j, { lit: 0.45 + s.d * 0.2, hang: 0.6 });
        }
      }
      return [8 * k, 3.5 * k];
    },
    topiary_ball(b, k, v, sd) {
      const R = ramp(vtint('#3c7e2e', v));
      trunk(b, ramp(BARK), TAX, TAY, TAX, TAY - 14 * k, 2.5 * k, 2 * k, sd);
      b.ell(TAX, TAY - 1, 4 * k, 2 * k, (x, y) => sh(ramp('#8a6a4a'), 0.3, x, y));
      b.ell(TAX, TAY - 20 * k, 8 * k, 8 * k, (x, y, dx, dy, d) => {
        const nz = Math.sqrt(1 - d);
        return sh(R, c01(0.5 + 0.35 * (-0.55 * dx - 0.6 * dy + 0.55 * nz) + (hn(x >> 1, y >> 1, sd) - 0.5) * 0.26), x, y);
      });
      return [7 * k, 3 * k];
    },
    topiary_cone(b, k, v, sd) {
      const R = ramp(vtint('#3a7a2e', v));
      trunk(b, ramp(BARK), TAX, TAY, TAX, TAY - 5 * k, 2.5 * k, 2.5 * k, sd);
      const top = TAY - 32 * k, bot = TAY - 4 * k;
      for (let y = Math.floor(top); y <= bot; y++) {
        const t = (y - top) / (bot - top), hw = Math.max(0.5, 7 * k * t);
        for (let x = Math.floor(TAX - hw); x <= TAX + hw; x++) {
          const u = (x + 0.5 - TAX) / hw;
          b.px(x, y, sh(R, c01(0.56 - 0.34 * u + (hn(x >> 1, y >> 1, sd) - 0.5) * 0.24 - (t > 0.9 ? 0.15 : 0)), x, y));
        }
      }
      return [6 * k, 2.5 * k];
    },
    topiary_spiral(b, k, v, sd) {
      const R = ramp(vtint('#3a7a2e', v));
      trunk(b, ramp(BARK), TAX, TAY, TAX, TAY - 5 * k, 2.5 * k, 2.5 * k, sd);
      const top = TAY - 34 * k, bot = TAY - 4 * k;
      for (let y = Math.floor(top); y <= bot; y++) {
        const t = (y - top) / (bot - top);
        const band = Math.sin(t * Math.PI * 8);
        const hw = Math.max(0.5, 8 * k * t * (0.72 + 0.28 * Math.abs(band)));
        for (let x = Math.floor(TAX - hw); x <= TAX + hw; x++) {
          const u = (x + 0.5 - TAX) / hw;
          const groove = Math.sin(t * Math.PI * 8 + u * 1.4);
          b.px(x, y, sh(R, c01(0.54 - 0.32 * u + groove * 0.16 + (hn(x >> 1, y >> 1, sd) - 0.5) * 0.2), x, y));
        }
      }
      return [6 * k, 2.5 * k];
    },
  };
  const TREE_SCALE = [1, 0.9, 1.08, 0.95];
  function U_hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:1479-2143
  // ================================================================ scenery
  const SW = 240, SH = 330, SAX = 120, SAY = 290;
  const STONE = '#b9b4a6', MARBLE = '#d6d2c8', WOOD = '#a0703e', WOOD_D = '#74502c', IRON = '#44454e',
    SOIL = '#6c4c32', WATER = '#4a96dc', BRONZE = '#b08a3a';
  // Shaded 2D blob (screen space), sphere lighting from the upper left.
  function blob(b, cx, cy, rx, ry, R, bias, tex) {
    b.ell(cx, cy, rx, ry, (x, y, dx, dy, d) => {
      const nz = Math.sqrt(1 - d);
      let v = 0.5 + 0.42 * (-0.55 * dx - 0.62 * dy + 0.56 * nz) + (bias || 0);
      if (tex) v = tex(x, y, v, dx, dy);
      return sh(R, c01(v), x, y);
    });
  }
  // Limb / capsule in screen space: tapered quad + round caps.
  function capsule(b, x0, y0, x1, y1, r0, r1, R, bias) {
    trunk(b, R, x0, y0, x1, y1, r0 * 2, r1 * 2, 11, (px, py, u, v) => v + (bias || 0) - (hn(px, py >> 2, 11) - 0.5) * 0.22);
    blob(b, x0, y0, r0, r0, R, bias);
    blob(b, x1, y1, r1, r1, R, bias);
  }
  // Polygon in local iso space with flat shade.
  const ipoly = (I, pts, c) => I.b.poly(pts.map(p => I.P(p[0], p[1], p[2])), c);
  // Rotate a local normal into world space; visible faces point to +x/+y.
  const rotN = (nx, ny, rot) => { for (let k = 0; k < rot; k++) { const t = nx; nx = -ny; ny = t; } return [nx, ny]; };
  const faceIdx = (nx, ny, rot) => { const [x, y] = rotN(nx, ny, rot); return x + y <= 0 ? -1 : (y > x ? 5 : 3); };

  // One flower-bed plant at screen point (px, py); health 0 ok, 1 dry, 2 wilted.
  function plant(b, px, py, kind, health, col, rnd) {
    const leafC = health === 2 ? '#8a6a3a' : health === 1 ? '#7a9a3a' : kind === 'lavender' ? '#5f8a52' : '#3f8a2e';
    const L = ramp(leafC);
    const tall = kind === 'tulips' ? 7 : kind === 'roses' ? 3 : 2;
    blob(b, px, py - 2, kind === 'roses' ? 5 : 4, 3, L, -0.05);
    if (health === 2) { b.line(px, py - 3, px + 3, py - 6, L[3]); return; }
    if (health === 1 && rnd() < 0.5) return;
    const F = ramp(col);
    if (kind === 'tulips') {
      b.rect(px, py - 3 - tall, 2, tall, (x, y) => L[x === px ? 5 : 4]);
      const fy = py - 5 - tall;
      b.rect(px - 2, fy, 5, 4, (x, y) => F[x < px ? 6 : x > px + 1 ? 4 : 5]);
      b.px(px - 2, fy - 1, F[6]); b.px(px, fy - 1, F[5]); b.px(px + 2, fy - 1, F[4]);
    } else if (kind === 'roses') {
      // (open blooms a size up on A's, so a rose bed reads apart from a tulip bed)
      const fy = py - 7;
      blob(b, px, fy, 3.2, 2.8, F, 0.08);
      b.px(px, fy - 1, F[3]); b.px(px - 1, fy, F[7]); b.px(px + 1, fy + 1, F[3]);
    } else if (kind === 'lavender') {
      // three spikes of florets on grey-green stems, lit from the left
      for (let s = -1; s <= 1; s++) {
        const sx = px + s * 2 - (s > 0 ? 1 : 0), h = 8 + ((rnd() * 4) | 0), top = py - 3 - h;
        b.line(sx, py - 3, sx, top + 5, L[5]);
        b.rect(sx, top, 2, 6, (x, y) => F[(x === sx ? 6 : 4) - ((y - top) & 1)]);
        b.px(sx, top - 1, F[5]);
      }
    } else {
      const fy = py - 4 - tall;
      b.rect(px - 1, fy, 3, 3, (x, y) => F[(x === px - 1 || y === fy) ? 6 : 4]);
      b.px(px, fy + 1, pkc('#f8e070'));
      if (rnd() < 0.5) { b.rect(px + 2, fy + 2, 2, 2, F[5]); }
    }
  }
  const BED_COLS = {
    flowers_red: ['#e8342c'], flowers_yellow: ['#f6d02c'], flowers_blue: ['#4a78ea', '#6a5ae0'],
    flowers_mixed: ['#e8342c', '#f6d02c', '#4a78ea', '#f07ab0', '#f4f4f4', '#a050d8'],
    tulips: ['#e8342c', '#f6d02c', '#f07ab0', '#f08a2a'], roses: ['#d8202c', '#f06a9a', '#c01830'],
  };
  // Raised bed with a stone border. half = half-size in tiles (0.23 quarter
  // planter, 0.46 full-tile bed); n x n plants.
  function flowerBed(b, kind, health, half, n, cols0) {   // (cols0: flower colours of a recoloured bed)
    half = half || 0.23; n = n || 4;
    const I = Iso(b, SAX, SAY, 0);
    // a rose bed is hemmed by a clipped box hedge (A's stone border on the others)
    const hedge = kind === 'roses', E = ramp(hedge ? (health === 2 ? '#6a6a34' : '#3e7e2c') : '#9c8c78');
    if (hedge) I.box(-half, -half, 0, half, half, 0.4, E, { tex: (x, y, face) => sh(E, c01((face === 't' ? 0.66 : face === 'l' ? 0.46 : 0.28) + (hn(x >> 1, y >> 1, 21) - 0.5) * 0.36), x, y) });
    else I.box(-half, -half, 0, half, half, 0.32, E);
    const S = ramp(health === 2 ? '#7a6048' : SOIL);
    const h = half - (hedge ? 0.09 : 0.04);
    ipoly(I, [[-h, -h, 0.33], [h, -h, 0.33], [h, h, 0.33], [-h, h, 0.33]], (x, y) => sh(S, c01(0.34 + (hn(x >> 1, y >> 1, 5) - 0.5) * 0.3), x, y));
    const rnd = rng(U_hash(kind) + health + n * 7);
    const cols = cols0 || BED_COLS[kind] || ['#e8342c'];
    const pts = [], st = 2 * (h - 0.05) / (n - 1);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pts.push([-(h - 0.05) + i * st + (rnd() - 0.5) * 0.03, -(h - 0.05) + j * st + (rnd() - 0.5) * 0.03, i, j]);
    pts.sort((a, c) => a[0] + a[1] - c[0] - c[1]);
    for (const [x, y, i, j] of pts) {
      const [px, py] = I.P(x, y, 0.33);
      const col = kind === 'tulips' ? cols[(i + j) % cols.length] : cols[(rnd() * cols.length) | 0];
      plant(b, Math.round(px), Math.round(py), kind, health, col, rnd);
    }
  }
  // Loose clump of flowers on bare earth (no border), quarter tile.
  function flowerClump(b, kind, health) {
    const I = Iso(b, SAX, SAY, 0);
    const [cx, cy] = I.P(0, 0, 0);
    // a patch of leafy ground cover (no bare-earth disc) under the flowers
    const L = ramp('#4f8f34');
    b.ell(cx, cy - 1, 17, 8, (x, y, dx, dy, d) => (d > 0.7 && hn(x, y, 9) < 0.55 ? 0 : sh(L, c01(0.4 + (hn(x >> 1, y >> 1, 6) - 0.5) * 0.4), x, y)));
    const rnd = rng(U_hash(kind) + 31 + health);
    const cols = BED_COLS[kind] || ['#e8342c'];
    const pts = [], n = kind === 'lavender' ? 10 : 7;
    for (let k = 0; k < n; k++) { const a = k * 2.4 + rnd(), r = k ? 0.06 + rnd() * (n > 7 ? 0.1 : 0.08) : 0; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
    pts.sort((a, c) => a[0] + a[1] - c[0] - c[1]);
    for (const [x, y] of pts) {
      const [px, py] = I.P(x, y, 0);
      plant(b, Math.round(px), Math.round(py), kind, health, cols[(rnd() * cols.length) | 0], rnd);
    }
  }
  // Faceted boulder: sphere normals quantised into facets.
  function rock(b, cx, cy, rx, ry, R, seed, moss) {
    const M = ramp('#6a8a3a');
    b.ell(cx, cy, rx, ry, (x, y, dx, dy, d) => {
      const a = Math.atan2(dy, dx), ring = d < 0.3 ? 0 : d < 0.75 ? 1 : 2;
      const fa = Math.round(a / (Math.PI / (3 + ring * 2)) + hn(ring, 0, seed) * 2) * (Math.PI / (3 + ring * 2));
      const fr = [0.15, 0.55, 0.85][ring];
      const fdx = Math.cos(fa) * fr, fdy = Math.sin(fa) * fr, nz = Math.sqrt(Math.max(0, 1 - fr * fr));
      let v = 0.52 + 0.45 * (-0.55 * fdx - 0.62 * fdy + 0.56 * nz) + (hn(x >> 1, y >> 1, seed) - 0.5) * 0.14;
      if (moss && dy < -0.3 && hn(x >> 1, y >> 1, seed + 1) < 0.35) return sh(M, c01(v), x, y);
      return sh(R, c01(v), x, y);
    });
  }

  // Statue figures (screen space, 2x px, base point bx,by; fx facing sign).
  const STATUE = {
    lion(b, bx, by, fx, back, R) {
      const k = 2, X = x => bx + x * fx;
      capsule(b, X(-8 * k), by - 3 * k, X(-11 * k), by - 9 * k, 1.2 * k, 1.6 * k, R, -0.1);
      blob(b, X(-5 * k), by - 5 * k, 5.5 * k, 5 * k, R);
      capsule(b, X(-1 * k), by - 9 * k, X(3 * k), by - 8 * k, 5 * k, 4.5 * k, R);
      capsule(b, X(4 * k), by - 7 * k, X(5 * k), by - 1.5 * k, 2 * k, 1.8 * k, R, -0.12);
      capsule(b, X(1.5 * k), by - 6 * k, X(2 * k), by - 1.5 * k, 2 * k, 1.8 * k, R);
      blob(b, X(6 * k), by - 1.5 * k, 2.2 * k, 1.5 * k, R); blob(b, X(3 * k), by - 1.5 * k, 2.2 * k, 1.5 * k, R);
      // mane
      b.ell(X(4 * k), by - 14 * k, 6.5 * k, 6.5 * k, (x, y, dx, dy, d) => {
        if (d > 0.7 && hn(x >> 1, y >> 1, 3) < (d - 0.7) * 3) return 0;
        return sh(R, c01(0.45 - 0.3 * dx * fx - 0.35 * dy + (hn(x >> 1, y >> 1, 4) - 0.5) * 0.3), x, y);
      });
      if (!back) {
        blob(b, X(6.5 * k), by - 13 * k, 3.6 * k, 3.6 * k, R, 0.12);
        blob(b, X(9 * k), by - 11.5 * k, 2.2 * k, 1.8 * k, R, 0.08);
        b.rect(X(7 * k) - 1, by - 15 * k, 2, 2, R[1]);
        b.rect(X(10.5 * k) - 1, by - 12.5 * k, 2, 2, R[2]);
      } else blob(b, X(5 * k), by - 15 * k, 3 * k, 3 * k, R, -0.1);
    },
    hero(b, bx, by, fx, back, R) {
      const k = 2, X = x => bx + x * fx;
      // cape behind
      b.poly([[X(-2 * k), by - 20 * k], [X(3 * k), by - 20 * k], [X(-1 * k), by - 2 * k], [X(-8 * k), by - 3 * k]], (x, y) => sh(R, c01(0.28 + (hn(x >> 2, 0, 5) - 0.5) * 0.2), x, y));
      capsule(b, X(1.5 * k), by - 11 * k, X(3 * k), by - 1 * k, 1.8 * k, 1.5 * k, R, -0.12);
      capsule(b, X(-1.5 * k), by - 11 * k, X(-2.5 * k), by - 1 * k, 1.8 * k, 1.5 * k, R);
      capsule(b, X(0), by - 17 * k, X(0), by - 12 * k, 3.6 * k, 3 * k, R);
      // shield arm
      blob(b, X(-4 * k), by - 13 * k, 3 * k, 4 * k, R, back ? -0.1 : 0.05);
      blob(b, X(0.5 * k), by - 22.5 * k, 2.8 * k, 3 * k, R, 0.05);
      // sword arm raised
      capsule(b, X(3 * k), by - 19 * k, X(6 * k), by - 26 * k, 1.4 * k, 1.2 * k, R);
      b.tline(X(6.5 * k), by - 26 * k, X(9 * k), by - 38 * k, 1.8 * k, (x, y) => sh(R, 0.8, x, y));
      b.tline(X(4 * k), by - 26.5 * k, X(9 * k), by - 25.5 * k, 1.2 * k, (x, y) => sh(R, 0.5, x, y));
    },
    angel(b, bx, by, fx, back, R) {
      const k = 2, X = x => bx + x * fx;
      const wing = s => {
        const pts = [[X(s * 1 * k), by - 18 * k], [X(s * 7 * k), by - 27 * k], [X(s * 12 * k), by - 29 * k], [X(s * 11 * k), by - 20 * k], [X(s * 8 * k), by - 11 * k], [X(s * 2 * k), by - 12 * k]];
        b.poly(pts, (x, y) => {
          const f = ((x - bx) * fx * s) / (12 * k);
          const feather = ((y + Math.round(f * 12)) >> 2) & 1;
          return sh(R, c01(0.5 + (s * fx < 0 ? 0.12 : -0.14) + feather * 0.12 - f * 0.1), x, y);
        });
      };
      wing(1); wing(-1);
      b.poly([[X(-3 * k), by - 18 * k], [X(3 * k), by - 18 * k], [X(5 * k), by], [X(-5 * k), by]], (x, y) => {
        const u = (x - bx) / (5 * k);
        const fold = Math.sin(u * 6) * 0.12;
        return sh(R, c01(0.55 - 0.3 * u + fold), x, y);
      });
      blob(b, X(0), by - 21.5 * k, 2.8 * k, 3 * k, R, 0.06);
      if (!back) blob(b, X(1 * k), by - 15 * k, 1.8 * k, 1.8 * k, R, 0.1);
      b.ell(X(0), by - 26.5 * k, 3.4 * k, 1.2 * k, (x, y, dx, dy, d) => (d > 0.45 ? sh(ramp(BRONZE), 0.7 - 0.3 * dx, x, y) : 0));
    },
    horse(b, bx, by, fx, back, R) {
      const k = 2, X = x => bx + x * fx;
      capsule(b, X(-6 * k), by - 10 * k, X(-10 * k), by - 3 * k, 1.8 * k, 1 * k, R, -0.15);
      capsule(b, X(-4 * k), by - 10 * k, X(-6 * k), by - 1 * k, 2 * k, 1.4 * k, R, -0.1);
      capsule(b, X(-2 * k), by - 10 * k, X(-1 * k), by - 1 * k, 2 * k, 1.4 * k, R);
      capsule(b, X(-4 * k), by - 11 * k, X(4 * k), by - 18 * k, 4.8 * k, 4.2 * k, R);
      capsule(b, X(4 * k), by - 17 * k, X(8 * k), by - 13 * k, 1.5 * k, 1.2 * k, R, -0.05);
      capsule(b, X(8 * k), by - 13 * k, X(7 * k), by - 9 * k, 1.2 * k, 1.1 * k, R, -0.05);
      capsule(b, X(3 * k), by - 18 * k, X(9 * k), by - 16 * k, 1.5 * k, 1.2 * k, R);
      capsule(b, X(9 * k), by - 16 * k, X(9 * k), by - 12 * k, 1.2 * k, 1.1 * k, R);
      capsule(b, X(4 * k), by - 20 * k, X(6 * k), by - 27 * k, 2.8 * k, 2 * k, R);
      capsule(b, X(6 * k), by - 28 * k, X(10 * k), by - 25 * k, 2.2 * k, 1.5 * k, R, 0.05);
      b.poly([[X(5 * k), by - 30 * k], [X(6 * k), by - 33 * k], [X(7 * k), by - 30 * k]], R[5]);
      for (let i = 0; i < 5; i++) b.rect(X((3.2 + i * 0.6) * k), by - (27 - i * 1.6) * k, 3, 3, R[3]);
      if (!back) b.rect(X(8 * k) - 1, by - 27 * k, 2, 2, R[1]);
    },
  };
  function statue(b, sd, fig) {
    const I = Iso(b, SAX, SAY, 0);
    const R = ramp(MARBLE), P = ramp(STONE);
    I.box(-0.21, -0.21, 0, 0.21, 0.21, 0.25, P);
    I.box(-0.17, -0.17, 0.25, 0.17, 0.17, 1.1, P, { tex: (x, y, face, i) => sh(P, c01((face === 't' ? 0.78 : face === 'l' ? 0.55 : 0.3) + (hn(x >> 1, y >> 1, 9) - 0.5) * 0.1), x, y) });
    I.box(-0.2, -0.2, 1.1, 0.2, 0.2, 1.25, P);
    const [bx, by] = I.P(0, 0, 1.25);
    const fx = sd === 0 || sd === 3 ? 1 : -1, back = sd >= 2;
    STATUE[fig](b, bx, by - 6, fx, back, R);
  }

  // Water surface with animated ripples (ellipse at screen cx, cy).
  function waterEll(b, cx, cy, rx, ry, frame, seed) {
    const Wt = ramp(WATER);
    b.ell(cx, cy, rx, ry, (x, y, dx, dy, d) => {
      const r = Math.sqrt(d);
      const rip = Math.sin(r * 11 - frame * Math.PI / 2) * 0.12;
      let v = 0.52 + 0.18 * dy + rip + (hn(x >> 1, y >> 1, seed + frame) - 0.5) * 0.1;
      if (dx < -0.2 && dy < -0.2 && dx > -0.7 && Math.abs(dy + 0.45) < 0.08) v += 0.3;
      return sh(Wt, c01(v), x, y);
    });
  }
  // Basin: stone ring with water, local radius r (tiles), rim height h (HU).
  function basin(I, r, h, frame, seed, R) {
    const b = I.b;
    I.cyl(0, 0, 0, h, r, R, { tex: (x, y, t, v) => sh(R, c01(v + (((y >> 2) + ((x >> 3) & 1)) & 1 ? 0.05 : -0.05)), x, y), noTop: true });
    const [cx, cy] = I.P(0, 0, h);
    const rx = r * 90.5, ry = rx * 0.5;
    b.ell(cx, cy, rx, ry, (x, y, dx) => sh(R, c01(0.82 - 0.15 * dx), x, y));
    b.ell(cx, cy, rx - 7, ry - 3.5, (x, y) => sh(R, 0.25, x, y));
    waterEll(b, cx, cy + 3, rx - 7, ry - 3.5 - 1, frame, seed);
    return [cx, cy + 3];
  }
  // Water jets & drops, drawn after the outline pass (no outline).
  function jet(b, x, y0, y1, frame, spread) {
    const w1 = pk(170, 215, 255), w2 = pk(235, 248, 255), w0 = pk(90, 150, 220);
    for (let y = y1; y <= y0; y++) {
      b.px(x - 1, y, w0); b.px(x, y, (y + frame * 3) % 6 < 3 ? w2 : w1); b.px(x + 1, y, w1); b.px(x + 2, y, w0);
    }
    // falling drops in parabolas
    for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 5; i++) {
      const t = ((i + frame * 0.5) % 5) / 5;
      const dx = s * spread * t, dy = -12 * t + 26 * t * t;
      b.rect(Math.round(x + dx), Math.round(y1 + 4 + dy * spread / 14), 2, 2, i & 1 ? w1 : w2);
    }
  }

  const SCEN = {};
  for (const f of ['flowers_red', 'flowers_yellow', 'flowers_blue', 'flowers_mixed', 'tulips', 'roses']) {
    SCEN[f] = { sym: true, frames: 3, draw: (b, sd, fr) => flowerBed(b, f, fr) };
  }
  // full-tile beds and loose quarter-tile clumps (frame = health)
  for (const [k, f] of [['bed_red', 'flowers_red'], ['bed_yellow', 'flowers_yellow'], ['bed_blue', 'flowers_blue'],
    ['bed_mixed', 'flowers_mixed'], ['bed_tulips', 'tulips'], ['bed_roses', 'roses']]) {
    SCEN[k] = { sym: true, frames: 3, draw: (b, sd, fr) => flowerBed(b, f, fr, 0.46, 7) };
  }
  for (const [k, f] of [['clump_red', 'flowers_red'], ['clump_yellow', 'flowers_yellow'], ['clump_blue', 'flowers_blue']]) {
    SCEN[k] = { sym: true, frames: 3, draw: (b, sd, fr) => flowerClump(b, f, fr) };
  }
  Object.assign(SCEN, {
    flower_pot: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0), Tc = ramp('#c8683a');
      I.cyl(0, 0, 0, 0.9, 0.1, Tc, { r1: 0.14, noTop: true });
      I.cyl(0, 0, 0.8, 1.0, 0.15, Tc, { noTop: true });
      const [cx, cy] = I.P(0, 0, 1.0);
      b.ell(cx, cy, 13, 6.5, ramp(SOIL)[3]);
      paintClumps(b, ramp('#3f8a2e'), roundCanopy(21, cx, cy - 10, 16, 10, 10, 10, 5, 7), 21);
      const F = ramp('#f05a8a'), rnd = rng(3);
      for (let i = 0; i < 9; i++) { const x = cx + (rnd() * 2 - 1) * 13, y = cy - 8 + (rnd() * 2 - 1) * 8; b.rect(x, y, 3, 3, (px, py) => F[px === (x | 0) ? 6 : 5]); }
    } },
    rock_small: { sym: true, draw(b) { rock(b, SAX, SAY - 8, 20, 13, ramp('#9a968c'), 3, true); rock(b, SAX + 14, SAY - 3, 10, 7, ramp('#8e8a80'), 4); } },
    // one big boulder that still fits its tile
    boulder: { sym: true, draw(b) {
      rock(b, SAX - 30, SAY - 10, 18, 12, ramp('#8e8a80'), 10);
      rock(b, SAX + 2, SAY - 34, 46, 40, ramp('#a09c90'), 11, true);
      rock(b, SAX + 34, SAY - 8, 16, 10, ramp('#948f84'), 12);
    } },
    rock_large: { sym: true, draw(b) {
      rock(b, SAX - 22, SAY - 16, 26, 20, ramp('#9a968c'), 5, true);
      rock(b, SAX + 12, SAY - 24, 34, 28, ramp('#a29e92'), 6, true);
      rock(b, SAX + 30, SAY - 6, 16, 11, ramp('#8e8a80'), 7);
      rock(b, SAX - 4, SAY - 4, 14, 9, ramp('#948f84'), 8);
    } },
    statue_lion: { draw: (b, sd) => statue(b, sd, 'lion') },
    statue_hero: { draw: (b, sd) => statue(b, sd, 'hero') },
    statue_angel: { draw: (b, sd) => statue(b, sd, 'angel') },
    statue_horse: { draw: (b, sd) => statue(b, sd, 'horse') },
    fountain_small: { sym: true, frames: 4, draw(b, sd, fr) {
      const I = Iso(b, SAX, SAY, 0), R = ramp(STONE);
      basin(I, 0.3, 0.45, fr, 3, R);
      I.cyl(0, 0, 0.3, 1.2, 0.05, R, { r1: 0.035 });
      const [cx, cy] = I.P(0, 0, 1.2);
      b.ell(cx, cy, 10, 5, (x, y, dx) => sh(R, c01(0.7 - 0.2 * dx), x, y));
    }, fx(b, sd, fr) {
      // (a spout twice A's height: a small basin with a short jet read as an empty bowl)
      const I = Iso(b, SAX, SAY, 0), [cx, cy] = I.P(0, 0, 1.2);
      jet(b, Math.round(cx) - 1, Math.round(cy) - 2, Math.round(cy) - 46, fr, 20);
    } },
    fountain_large: { sym: true, frames: 4, draw(b, sd, fr) {
      const I = Iso(b, SAX, SAY, 0), R = ramp(MARBLE);
      basin(I, 0.46, 0.5, fr, 5, R);
      I.cyl(0, 0, 0.3, 1.7, 0.07, R, { r1: 0.05 });
      I.cyl(0, 0, 1.45, 1.8, 0.08, R, { r1: 0.22, noTop: true });
      const [cx, cy] = I.P(0, 0, 1.8);
      b.ell(cx, cy, 0.22 * 90.5, 0.11 * 90.5, (x, y, dx) => sh(R, c01(0.8 - 0.15 * dx), x, y));
      waterEll(b, cx, cy + 1, 0.22 * 90.5 - 4, 0.11 * 90.5 - 3, fr, 7);
      I.cyl(0, 0, 1.8, 2.5, 0.035, R, { r1: 0.025 });
      I.ball(0, 0, 2.62, 0.05, R);
    }, fx(b, sd, fr) {
      const I = Iso(b, SAX, SAY, 0), [cx, cy] = I.P(0, 0, 2.7);
      jet(b, Math.round(cx) - 1, Math.round(cy), Math.round(cy) - 22, fr, 22);
      // curtains of water from the bowl rim into the basin
      const w1 = pk(170, 215, 255, 230), w2 = pk(235, 248, 255, 230);
      for (let a = 0; a < 16; a++) {
        const th = a / 16 * Math.PI * 2, sx = Math.cos(th), sy = Math.sin(th);
        if (sy < -0.2) continue;
        const [x0, y0] = I.P(sx * 0.22 / 1.41 + sy * 0.22 / 1.41, -sx * 0.22 / 1.41 + sy * 0.22 / 1.41, 1.8);
        for (let y = y0 + 2; y < y0 + 22; y++) if (((y + fr * 2 + a) % 5) < 3) b.px(x0 + (y - y0) * sx * 0.12, y, (y & 1) ? w1 : w2);
      }
    } },
    sundial: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0), R = ramp(STONE), Bz = ramp(BRONZE);
      I.box(-0.13, -0.13, 0, 0.13, 0.13, 0.18, R);
      I.cyl(0, 0, 0.18, 1.05, 0.05, R, { r1: 0.04, noTop: true });
      I.cyl(0, 0, 1.0, 1.15, 0.06, R, { r1: 0.12, noTop: true });
      // bronze dial plate with hour ticks
      I.cyl(0, 0, 1.15, 1.25, 0.13, Bz, { top: (x, y, dx, dy, d) => {
        const tick = d > 0.55 && (Math.round((Math.atan2(dy, dx) + Math.PI) * 6 / Math.PI) & 1);
        return sh(Bz, c01(0.78 - 0.22 * dx - 0.1 * dy - (tick ? 0.45 : 0)), x, y);
      } });
      ipoly(I, [[-0.1, 0, 1.25], [0.09, 0, 1.25], [-0.1, 0, 1.95]], Bz[3]);
      ipoly(I, [[-0.1, 0.012, 1.25], [0.09, 0.012, 1.25], [-0.1, 0.012, 1.95]], Bz[5]);
    } },
    clock_tower_small: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0), R = ramp('#c8b89a'), Rf = ramp('#3a6a5a');
      const brick = (x, y, face) => sh(R, c01((face === 't' ? 0.8 : face === 'l' ? 0.56 : 0.32) + (((y >> 2) + ((x >> 3) & 1)) & 1 ? 0.04 : -0.04)), x, y);
      I.box(-0.3, -0.3, 0, 0.3, 0.3, 0.4, ramp('#a89878'));
      I.box(-0.26, -0.26, 0.4, 0.26, 0.26, 4.6, R, { tex: brick });
      I.box(-0.29, -0.29, 4.6, 0.29, 0.29, 4.85, ramp('#a89878'));
      // clock faces on the two visible sides
      for (const side of [0, 1]) {
        const pts = [];
        for (let a = 0; a < 24; a++) {
          const th = a / 24 * Math.PI * 2, u = Math.cos(th) * 0.16, v = Math.sin(th) * 0.64;
          pts.push(side ? [u, 0.27, 3.75 + v] : [0.27, u, 3.75 + v]);
        }
        ipoly(I, pts, pkc('#f4f0e4'));
        const c = side ? I.P(0, 0.27, 3.75) : I.P(0.27, 0, 3.75);
        const h1 = side ? I.P(0, 0.27, 4.2) : I.P(0.27, 0, 4.2), h2 = side ? I.P(0.1, 0.27, 3.75) : I.P(0.27, -0.1, 3.75);
        b.line(c[0], c[1], h1[0], h1[1], pkc('#222')); b.line(c[0], c[1], h2[0], h2[1], pkc('#222'));
        b.rect(c[0] - 1, c[1] - 1, 2, 2, pkc('#222'));
      }
      // pyramid roof
      const ap = [0, 0, 6.6];
      ipoly(I, [[-0.3, 0.3, 4.85], [0.3, 0.3, 4.85], ap], Rf[5]);
      ipoly(I, [[0.3, -0.3, 4.85], [0.3, 0.3, 4.85], ap], Rf[3]);
      const [tx, ty] = I.P(0, 0, 6.6);
      b.line(tx, ty, tx, ty - 10, pkc('#3a3a3a'));
      b.rect(tx + 1, ty - 10, 6, 4, pkc('#e8342c'));
    } },
    sign_arrow: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), R = ramp(WOOD);
      I.cyl(0, 0, 0, 2, 0.028, ramp(WOOD_D));
      const f = faceIdx(0, 1, sd);
      const pts = [[-0.08, 0, 1.3], [0.12, 0, 1.3], [0.12, 0, 1.18], [0.24, 0, 1.46], [0.12, 0, 1.74], [0.12, 0, 1.62], [-0.08, 0, 1.62]];
      ipoly(I, pts.map(p => [p[0], 0.018, p[2]]), R[2]);
      ipoly(I, pts, (x, y) => sh(R, c01((f === 5 ? 0.62 : f === 3 ? 0.4 : 0.3) + (hn(x >> 3, y, 2) - 0.5) * 0.1), x, y));
      if (f > 0) { const a = I.P(-0.04, 0, 1.46), c = I.P(0.1, 0, 1.46); b.line(a[0], a[1], c[0], c[1], pkc('#f4ecd0')); }
    } },
    sign_board: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), R = ramp(WOOD), P = ramp('#2e6a3e');
      I.cyl(0, -0.13, 0, 1.9, 0.025, ramp(WOOD_D));
      I.cyl(0, 0.13, 0, 1.9, 0.025, ramp(WOOD_D));
      const f = faceIdx(1, 0, sd);
      ipoly(I, [[0, -0.18, 0.9], [0, 0.18, 0.9], [0, 0.18, 1.8], [0, -0.18, 1.8]], R[f === 5 ? 5 : 3]);
      if (f > 0) {
        ipoly(I, [[0.01, -0.15, 1.0], [0.01, 0.15, 1.0], [0.01, 0.15, 1.7], [0.01, -0.15, 1.7]], (x, y) => sh(P, f === 5 ? 0.55 : 0.4, x, y));
        for (let z = 1.2; z < 1.65; z += 0.14) { const a = I.P(0.01, -0.11, z), c = I.P(0.01, 0.06 + (z * 7 % 1) * 0.06, z); b.line(a[0], a[1], c[0], c[1], pkc('#e8e4c8')); }
      }
      ipoly(I, [[0, -0.2, 1.8], [0, 0.2, 1.8], [0, 0, 2.1]], ramp('#a83a2a')[f === 5 ? 5 : 4]);
    } },
    pirate_barrel: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0), R = ramp('#9a6632'), M = ramp('#5a5a62');
      const stave = (x, y, t, v) => {
        const ring = Math.abs(((SAY - y) / 16) - 0.3) < 0.07 || Math.abs(((SAY - y) / 16) - 1.05) < 0.07;
        if (ring) return sh(M, c01(v), x, y);
        return sh(R, c01(v + ((Math.round((t + 1) * 4) & 1) ? 0.06 : -0.06)), x, y);
      };
      I.cyl(0, 0, 0, 0.65, 0.12, R, { r1: 0.14, tex: stave, noTop: true });
      I.cyl(0, 0, 0.65, 1.3, 0.14, R, { r1: 0.12, tex: stave, top: (x, y, dx) => sh(R, c01(0.62 - 0.2 * dx + ((y & 3) === 0 ? -0.15 : 0)), x, y) });
    } },
    pirate_cannon: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), W = ramp(WOOD_D), Ir = ramp('#3c3e46');
      const wheel = s => {
        const pts = [];
        for (let a = 0; a < 16; a++) { const th = a / 16 * Math.PI * 2; pts.push([Math.cos(th) * 0.09, s * 0.12, 0.36 + Math.sin(th) * 0.36]); }
        const f = faceIdx(0, s, sd);
        ipoly(I, pts, W[f === 5 ? 5 : f === 3 ? 3 : 2]);
        const c = I.P(0, s * 0.12, 0.36);
        b.rect(c[0] - 2, c[1] - 2, 4, 4, Ir[3]);
      };
      const nearS = faceIdx(0, 1, sd) > 0 ? 1 : -1;
      wheel(-nearS);
      I.box(-0.16, -0.1, 0.2, 0.14, 0.1, 0.5, W);
      const p0 = I.P(-0.2, 0, 0.75), p1 = I.P(0.3, 0, 1.05);
      b.tline(p0[0], p0[1], p1[0], p1[1], 13, (x, y) => {
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy);
        const u = ((x - p0[0]) * -dy + (y - p0[1]) * dx) / L / 6.5;
        return sh(Ir, c01(0.55 - 0.4 * u), x, y);
      });
      blob(b, p0[0], p0[1], 7, 7, Ir);
      b.ell(p1[0], p1[1], 5, 6.5, (x, y, dx) => sh(Ir, c01(0.2 + 0.2 * dx), x, y));
      wheel(nearS);
      const bl = I.P(0.05, 0.14, 0);
      for (const [ox, oy] of [[-8, -4], [0, -4], [-4, -10]]) blob(b, bl[0] + ox + 18, bl[1] + oy, 4, 4, Ir, -0.05);
    } },
    pirate_anchor: { sym: true, draw(b) {
      // billboard anchor standing on a stone block (reads best face-on)
      const I = Iso(b, SAX, SAY, 0), R = ramp('#4c4e5a'), S = ramp(STONE);
      I.box(-0.14, -0.1, 0, 0.14, 0.1, 0.3, S);
      const bx = SAX, by = SAY - 12;
      const iron = (x, y, u) => sh(R, c01(0.62 - 0.35 * u + (hn(x >> 1, y >> 1, 3) - 0.5) * 0.12), x, y);
      const bar = (x0, y0, x1, y1, w) => b.tline(x0, y0, x1, y1, w, (x, y) => iron(x, y, (x - (x0 + x1) / 2) / (w + Math.abs(x1 - x0) / 2)));
      for (let a = 0; a < 16; a++) {
        const t0 = Math.PI * (a / 16), t1 = Math.PI * ((a + 1) / 16);
        bar(bx + Math.cos(t0) * 19, by - 12 + Math.sin(t0) * 11, bx + Math.cos(t1) * 19, by - 12 + Math.sin(t1) * 11, 6);
      }
      for (const s2 of [-1, 1]) b.poly([[bx + s2 * 15, by - 12], [bx + s2 * 26, by - 21], [bx + s2 * 23, by - 8]], (x, y) => iron(x, y, s2 * 0.6));
      bar(bx, by + 0, bx, by - 48, 6);
      bar(bx - 13, by - 40, bx + 13, by - 40, 5);
      blob(b, bx - 14, by - 40, 3, 3, R); blob(b, bx + 14, by - 40, 3, 3, R);
      b.ell(bx, by - 54, 6, 6, (x, y, dx, dy, d) => (d > 0.3 ? iron(x, y, dx) : 0));
    } },
    space_satellite: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), M = ramp('#b8bcc8'), D = ramp('#e8eaf0');
      for (const [x, y] of [[0.14, 0.1], [-0.14, 0.1], [0, -0.16]]) { const p = I.P(x, y, 0), q = I.P(0, 0, 1.3); b.tline(p[0], p[1], q[0], q[1], 3, M[3]); }
      I.cyl(0, 0, 1.1, 1.5, 0.04, M);
      const C = [0.05, 0, 2.0], r = 0.28;
      // dish normal (x, y in tiles, z scaled to tile units); u, w span the rim
      const n = [0.62, 0.22, 0.75], nl = Math.hypot(...n);
      n[0] /= nl; n[1] /= nl; n[2] /= nl;
      let u = [-n[1], n[0], 0]; const ul = Math.hypot(...u); u = u.map(q => q / ul);
      const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const pts = [];
      for (let a = 0; a < 28; a++) {
        const th = a / 28 * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
        pts.push([C[0] + r * (u[0] * cs + w[0] * sn), C[1] + r * (u[1] * cs + w[1] * sn), C[2] + 4 * r * (u[2] * cs + w[2] * sn)]);
      }
      const [wx, wy] = rotN(n[0], n[1], sd), inside = wx + wy + 0.7 > 0;
      const cc = I.P(...C);
      ipoly(I, pts, (x, y) => {
        const dx = (x - cc[0]) / 26, dy = (y - cc[1]) / 26;
        return sh(D, c01(inside ? 0.45 + 0.3 * dx + 0.3 * dy : 0.6 - 0.3 * dx - 0.2 * dy), x, y);
      });
      const f = I.P(C[0] + n[0] * 0.2, C[1] + n[1] * 0.2, C[2] + n[2] * 0.8);
      b.line(cc[0], cc[1], f[0], f[1], M[2]);
      blob(b, f[0], f[1], 3, 3, ramp('#e8342c'));
    } },
    space_rocket: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0), Wr = ramp('#eceef2'), Rr = ramp('#d8342c'), G = ramp('#7a7e88');
      I.box(-0.32, -0.32, 0, 0.32, 0.32, 0.25, G);
      const fin = (x, y) => ipoly(I, [[x * 0.12, y * 0.12, 1.1], [x * 0.3, y * 0.3, 0.25], [x * 0.3, y * 0.3, 0.8], [x * 0.12, y * 0.12, 2.6]], Rr[x + y > 0 ? 4 : 5]);
      fin(-1, 0); fin(0, -1);
      I.cyl(0, 0, 0.6, 6.2, 0.13, Wr, { noTop: true, tex: (x, y, t, v) => { const z = (SAY - y) / 16; return sh(z > 4.8 && z < 5.2 ? Rr : Wr, c01(v), x, y); } });
      I.cyl(0, 0, 6.2, 8, 0.13, Rr, { r1: 0.005 });
      I.cyl(0, 0, 0.3, 0.6, 0.08, G, { r1: 0.12 });
      fin(1, 0); fin(0, 1);
      for (const z of [3.6, 4.3]) { const p = I.P(0.07, 0.07, z); blob(b, p[0], p[1], 4, 4, ramp('#4a8ae0'), 0.1); }
    } },
    jungle_totem: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), R = ramp('#8a5a32');
      I.cyl(0, 0, 0, 3.4, 0.1, R, { tex: (x, y, t, v) => sh(R, c01(v + (((SAY - y) >> 3) % 5 === 0 ? -0.2 : 0)), x, y) });
      const vis = faceIdx(1, 0, sd) > 0;
      const wing = (s) => ipoly(I, [[0, s * 0.08, 2.7], [0, s * 0.34, 3.0], [0, s * 0.3, 2.6], [0, s * 0.08, 2.4]], ramp(s > 0 ? '#d8b83a' : '#c83a2a')[s > 0 ? 5 : 4]);
      wing(-1); wing(1);
      if (vis) {
        const cols = ['#d8342c', '#f0c83a', '#3a9a5a'];
        for (let i = 0; i < 3; i++) {
          const z = 0.7 + i * 0.95, c = I.P(0.1, 0, z);
          const C2 = ramp(cols[i]);
          b.rect(c[0] - 9, c[1] - 9, 7, 5, C2[6]); b.rect(c[0] + 2, c[1] - 9, 7, 5, C2[5]);
          b.rect(c[0] - 7, c[1] - 8, 3, 3, pkc('#1a1a1a')); b.rect(c[0] + 4, c[1] - 8, 3, 3, pkc('#1a1a1a'));
          b.rect(c[0] - 2, c[1] - 4, 4, 6, R[3]);
          b.rect(c[0] - 7, c[1] + 4, 14, 3, pkc('#f4ecd8')); b.rect(c[0] - 7, c[1] + 7, 14, 2, R[1]);
        }
      }
    } },
    jungle_idol: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), R = ramp('#8e8a7c'), M = ramp('#5a8a3a');
      const tex = (x, y, face) => {
        const v = (face === 't' ? 0.75 : face === 'l' ? 0.52 : 0.3) + (hn(x >> 1, y >> 1, 4) - 0.5) * 0.16;
        return hn(x >> 2, y >> 2, 7) < 0.12 ? sh(M, c01(v), x, y) : sh(R, c01(v), x, y);
      };
      I.box(-0.24, -0.24, 0, 0.24, 0.24, 0.3, R, { tex });
      I.box(-0.18, -0.2, 0.3, 0.18, 0.2, 2.6, R, { tex });
      const f = faceIdx(1, 0, sd);
      if (f > 0) {
        const X = 0.185, sh2 = f === 5 ? 0 : -0.12;
        ipoly(I, [[X, -0.17, 2.0], [X, 0.17, 2.0], [X, 0.17, 2.2], [X, -0.17, 2.2]], sh(R, 0.7 + sh2, 0, 0));
        for (const s of [-1, 1]) ipoly(I, [[X, s * 0.13, 1.6], [X, s * 0.04, 1.6], [X, s * 0.04, 1.95], [X, s * 0.13, 1.95]], pkc('#2a2620'));
        for (const s of [-1, 1]) { const p = I.P(X, s * 0.085, 1.8); b.rect(p[0] - 1, p[1] - 1, 3, 3, pkc('#e8c83a')); }
        ipoly(I, [[X, -0.04, 1.1], [X, 0.04, 1.1], [X, 0.06, 1.55], [X, -0.06, 1.55]], sh(R, 0.2 + sh2 + 0.3, 1, 1));
        ipoly(I, [[X, -0.13, 0.6], [X, 0.13, 0.6], [X, 0.13, 0.9], [X, -0.13, 0.9]], pkc('#2a2620'));
        for (let i = -2; i <= 2; i++) ipoly(I, [[X, i * 0.05 - 0.015, 0.72], [X, i * 0.05 + 0.015, 0.72], [X, i * 0.05 + 0.015, 0.9], [X, i * 0.05 - 0.015, 0.9]], pkc('#e8e0c8'));
      }
    } },
    mushroom_giant: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0), S = ramp('#ece2cc'), Rr = ramp('#d4302a');
      I.cyl(0, 0, 0, 1.5, 0.07, S, { r1: 0.055 });
      const [cx, cy] = I.P(0, 0, 1.5);
      b.ell(cx, cy + 2, 30, 10, (x, y, dx) => sh(S, c01(0.35 - 0.15 * dx + ((x >> 1) & 1) * 0.06), x, y));
      b.ell(cx, cy, 31, 24, (x, y, dx, dy, d) => {
        if (dy > 0.1) return 0;
        const nz = Math.sqrt(1 - d);
        const v = 0.55 + 0.4 * (-0.5 * dx - 0.6 * dy + 0.6 * nz);
        const sx = Math.round(dx * 3.2), sy2 = Math.round(dy * 3.5);
        const spot = Math.hypot(dx * 3.2 - sx, dy * 3.5 - sy2) < 0.3 && (sx + sy2) % 2 === 0;
        return spot ? sh(ramp('#f8f4ec'), c01(v + 0.1), x, y) : sh(Rr, c01(v), x, y);
      });
      const [sx, sy] = I.P(0.2, 0.18, 0);
      I.cyl(0.2, 0.18, 0, 0.5, 0.025, S);
      b.ell(sx, sy - 9, 10, 7, (x, y, dx, dy, d) => (dy > 0.1 ? 0 : sh(Rr, c01(0.6 - 0.3 * dx - 0.3 * dy), x, y)));
    } },
    candy_cane: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), Rr = ramp('#e0282c'), Wt = ramp('#f6f2ee');
      const path = [];
      for (let z = 0; z <= 2.3; z += 0.05) path.push([0, 0, z]);
      for (let a = 0; a <= 14; a++) { const th = Math.PI * a / 14; path.push([0.09 - 0.09 * Math.cos(th), 0, 2.3 + 0.36 * Math.sin(th)]); }
      for (let z = 2.3; z >= 1.9; z -= 0.05) path.push([0.18, 0, z]);
      let s = 0;
      for (let i = 1; i < path.length; i++) {
        const p = I.P(...path[i - 1]), q = I.P(...path[i]);
        s += Math.hypot(q[0] - p[0], q[1] - p[1]);
        const stripe = ((s / 7) | 0) & 1;
        b.tline(p[0], p[1], q[0], q[1], 8, (x, y) => sh(stripe ? Rr : Wt, c01(0.62 - (x - q[0]) / 10), x, y));
      }
    } },
    pumpkin: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), O = ramp('#e8801e');
      const [cx, cy] = I.P(0, 0, 0.55);
      b.ell(cx, cy, 20, 15, (x, y, dx, dy, d) => {
        const nz = Math.sqrt(1 - d), rib = Math.cos(dx * 7.5) * 0.14;
        return sh(O, c01(0.52 + 0.4 * (-0.5 * dx - 0.6 * dy + 0.6 * nz) + rib), x, y);
      });
      b.tline(cx, cy - 13, cx + 3, cy - 21, 4, ramp('#5a7a2a')[4]);
      const f = faceIdx(1, 0, sd);
      if (f > 0) {
        const fp = I.P(0.1, 0, 0.55), ox = fp[0] - cx;
        const G = pkc('#ffe060'), G2 = pkc('#f8a020');
        const fx2 = cx + ox * 0.8;
        for (const s of [-1, 1]) b.poly([[fx2 + s * 7 - 3, cy - 2], [fx2 + s * 7 + 3, cy - 2], [fx2 + s * 7, cy - 7]], G);
        b.poly([[fx2 - 10, cy + 3], [fx2 + 10, cy + 3], [fx2 + 7, cy + 8], [fx2 - 7, cy + 8]], G2);
        b.rect(fx2 - 4, cy + 3, 3, 2, O[4]); b.rect(fx2 + 2, cy + 6, 3, 2, O[4]);
      }
    } },
    snowman: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), Sn = ramp('#eef2f8'), K = pkc('#1e1e24');
      const p0 = I.P(0, 0, 0.55), p1 = I.P(0, 0, 1.45), p2 = I.P(0, 0, 2.15);
      const arm = s => { const a = I.P(0, s * 0.1, 1.5), c = I.P(0, s * 0.26, 1.9); b.tline(a[0], a[1], c[0], c[1], 2.5, pkc('#6a4a2a')); };
      const back = faceIdx(0, 1, sd) < 0;
      arm(back ? 1 : -1);
      blob(b, p0[0], p0[1], 20, 17, Sn, 0.08);
      blob(b, p1[0], p1[1], 15, 13, Sn, 0.08);
      b.ell(p1[0], p1[1] - 9, 14, 5, (x, y, dx) => sh(ramp('#d8302c'), c01(0.6 - 0.3 * dx), x, y));
      blob(b, p2[0], p2[1], 11, 10, Sn, 0.08);
      I.cyl(0, 0, 2.35, 2.45, 0.1, ramp('#2a2a30'));
      I.cyl(0, 0, 2.4, 3.0, 0.065, ramp('#2a2a30'));
      arm(back ? -1 : 1);
      const f = faceIdx(1, 0, sd);
      if (f > 0) {
        const d = I.P(0.1, 0, 0), o = I.P(0, 0, 0), ox = (d[0] - o[0]) * 0.6;
        b.rect(p2[0] + ox - 5, p2[1] - 3, 3, 3, K); b.rect(p2[0] + ox + 3, p2[1] - 3, 3, 3, K);
        b.poly([[p2[0] + ox - 1, p2[1] + 1], [p2[0] + ox + 1, p2[1] + 3], [p2[0] + ox * 2.2, p2[1] + 5]], pkc('#f08a2a'));
        for (let i = 0; i < 3; i++) b.rect(p1[0] + ox * 0.7 - 1, p1[1] - 2 + i * 5, 3, 3, K);
      }
    } },
    ice_block: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0), R = ramp('#9cd4f0');
      I.box(-0.18, -0.18, 0, 0.18, 0.18, 1.4, R, { tex: (x, y, face) => {
        let v = face === 't' ? 0.85 : face === 'l' ? 0.62 : 0.42;
        if (hn(x >> 2, y >> 3, 3) < 0.1) v += 0.2;
        if (((x + y * 2) % 23) === 0) v += 0.25;
        return sh(R, c01(v), x, y);
      } });
      const a = I.P(-0.18, 0.18, 1.4), c = I.P(0.18, 0.18, 1.4), d = I.P(0.18, -0.18, 1.4);
      b.line(a[0], a[1], c[0], c[1], pkc('#ffffff')); b.line(c[0], c[1], d[0], d[1], pkc('#e8f8ff'));
    } },
    crystal: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0);
      rock(b, SAX, SAY - 6, 22, 10, ramp('#7a7684'), 9);
      const xs = [[-12, 0.5, 26, -0.35, '#9a5ae0'], [10, 0.8, 22, 0.4, '#5ac8e8'], [0, 0, 40, 0.05, '#b87af0'], [-4, 1.2, 18, -0.6, '#6ae0d8'], [14, 0.2, 14, 0.8, '#c890f8']];
      xs.sort((p, q) => p[1] - q[1]);
      for (const [ox, dz, h, tilt, col] of xs) {
        const C = ramp(col), bx = SAX + ox, by = SAY - 8 + dz * 4, w = h / 5;
        const tx = bx + tilt * h, ty = by - h;
        const pts = [[bx - w, by], [bx + w, by], [tx + w, ty + w * 1.5], [tx, ty], [tx - w, ty + w * 1.5]];
        b.poly(pts, (x, y) => {
          const mx = bx + (tx - bx) * ((by - y) / h);
          return sh(C, c01((x < mx ? 0.72 : 0.38) + ((y + x) % 9 === 0 ? 0.2 : 0)), x, y);
        });
        b.line(bx, by, tx, ty, C[7]);
      }
      void I;
    } },
    lamp_post_classic: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0), K = ramp('#2e3038');
      I.cyl(0, 0, 0, 0.35, 0.06, K, { r1: 0.045 });
      I.cyl(0, 0, 0.35, 3.1, 0.022, K);
      I.cyl(0, 0, 1.2, 1.35, 0.035, K);
      I.cyl(0, 0, 3.05, 3.2, 0.05, K, { r1: 0.07 });
      I.cyl(0, 0, 3.2, 3.8, 0.06, ramp('#ffe89a'), { r1: 0.075, noTop: true, bias: 0.25 });
      I.cyl(0, 0, 3.8, 4.1, 0.09, K, { r1: 0.02 });
    }, fx(b) { const I = Iso(b, SAX, SAY, 0), [x, y] = I.P(0, 0, 3.5); b.ell(x, y, 16, 14, (px, py, dx, dy, d) => (b.get(px, py) ? 0 : pk(255, 230, 140, (1 - d) * 70 | 0))); } },
    telephone_box: { sym: true, draw(b) {
      const I = Iso(b, SAX, SAY, 0), R = ramp('#d02a28');
      I.box(-0.14, -0.14, 0, 0.14, 0.14, 2.9, R);
      for (const side of [0, 1]) {
        for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
          const u0 = -0.1 + c * 0.105, z0 = 0.8 + r * 0.55;
          const q = side ? [[u0, 0.141, z0], [u0 + 0.085, 0.141, z0], [u0 + 0.085, 0.141, z0 + 0.45], [u0, 0.141, z0 + 0.45]]
            : [[0.141, u0, z0], [0.141, u0 + 0.085, z0], [0.141, u0 + 0.085, z0 + 0.45], [0.141, u0, z0 + 0.45]];
          ipoly(I, q, pkc(side ? '#d8eef4' : '#a8c8d4'));
        }
        const sgn = side ? [[-0.1, 0.141, 2.5], [0.1, 0.141, 2.5], [0.1, 0.141, 2.7], [-0.1, 0.141, 2.7]] : [[0.141, -0.1, 2.5], [0.141, 0.1, 2.5], [0.141, 0.1, 2.7], [0.141, -0.1, 2.7]];
        ipoly(I, sgn, pkc(side ? '#f4f0e0' : '#d0ccc0'));
      }
      I.box(-0.16, -0.16, 2.9, 0.16, 0.16, 3.1, R);
      I.cyl(0, 0, 3.1, 3.25, 0.08, R, { r1: 0.04 });
    } },
    well: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), S = ramp(STONE), Wd = ramp(WOOD), Rf = ramp('#9a3a2a');
      I.cyl(0, 0, 0, 0.75, 0.22, S, { noTop: true, tex: (x, y, t, v) => sh(S, c01(v + ((((y >> 2) + ((x + ((y >> 2) & 1) * 4) >> 3)) & 1) ? 0.06 : -0.06)), x, y) });
      const [cx, cy] = I.P(0, 0, 0.75);
      b.ell(cx, cy, 20, 10, (x, y, dx) => sh(S, c01(0.8 - 0.15 * dx), x, y));
      b.ell(cx, cy + 1, 14, 7, pkc('#1e2a3a'));
      for (const s of [-1, 1]) I.box(-0.025, s * 0.2 - 0.025, 0.75, 0.025, s * 0.2 + 0.025, 2.3, Wd);
      const a = I.P(0, -0.2, 1.7), c = I.P(0, 0.2, 1.7);
      b.tline(a[0], a[1], c[0], c[1], 3, Wd[3]);
      const m = I.P(0, 0, 1.7);
      b.line(m[0], m[1], m[0], m[1] + 14, pkc('#c8b080'));
      b.rect(m[0] - 3, m[1] + 14, 7, 6, (x, y) => Wd[x < m[0] ? 5 : 3]);
      const L = 0.22;
      const fl = faceIdx(1, 0, sd), fr = faceIdx(-1, 0, sd);
      const roofSide = s => ipoly(I, [[0, -L, 2.75], [0, L, 2.75], [s * 0.2, L, 2.2], [s * 0.2, -L, 2.2]], (x, y) => sh(Rf, c01((faceIdx(s, 0, sd) === 5 ? 0.62 : faceIdx(s, 0, sd) === 3 ? 0.42 : 0.3) + ((y >> 2) & 1) * 0.06), x, y));
      if (fl < 0) roofSide(1); if (fr < 0) roofSide(-1);
      if (fl > 0) roofSide(1); if (fr > 0) roofSide(-1);
    } },
    windmill_small: { frames: 4, draw(b, sd, fr) {
      const I = Iso(b, SAX, SAY, sd), Wt = ramp('#ece4d2'), Rf = ramp('#8a3a2a'), Wd = ramp(WOOD_D);
      const front = faceIdx(1, 0, sd) > 0;
      const sails = () => {
        const hub = [0.2, 0, 3.6];
        for (let i = 0; i < 4; i++) {
          const th = i * Math.PI / 2 + fr * Math.PI / 8 + 0.3;
          const cu = Math.cos(th), su = Math.sin(th), cw = -su, sw = cu;   // cw/sw: across the blade
          const q = [[0.2, cu * 0.07, 3.6 + su * 0.28], [0.2, cu * 0.44, 3.6 + su * 1.76], [0.2, cu * 0.44 + cw * 0.14, 3.6 + su * 1.76 + sw * 0.56], [0.2, cu * 0.07 + cw * 0.14, 3.6 + su * 0.28 + sw * 0.56]];
          ipoly(I, q, (x, y) => sh(Wt, c01(((x + 2 * y) % 7 === 0 || (x - 2 * y) % 9 === 0) ? 0.25 : 0.7), x, y));
          const a = I.P(...hub), c = I.P(0.2, cu * 0.42, 3.6 + su * 1.68);
          b.tline(a[0], a[1], c[0], c[1], 2.5, Wd[4]);
        }
        const h = I.P(0.22, 0, 3.6);
        blob(b, h[0], h[1], 4, 4, Wd);
      };
      if (!front) sails();
      I.cyl(0, 0, 0, 3.4, 0.24, Wt, { r1: 0.16, noTop: true, tex: (x, y, t, v) => sh(Wt, c01(v + (((SAY - y) >> 2) % 6 === 0 ? -0.08 : 0)), x, y) });
      I.cyl(0, 0, 3.3, 4.5, 0.19, Rf, { r1: 0.01 });
      if (faceIdx(1, 0, sd) > 0) ipoly(I, [[0.215, -0.05, 0], [0.215, 0.05, 0], [0.2, 0.05, 0.7], [0.2, -0.05, 0.7]], Wd[3]);
      if (front) sails();
    } },
    gravestone: { draw(b, sd) {
      const I = Iso(b, SAX, SAY, sd), S = ramp('#a4a4a8');
      I.box(-0.1, -0.16, 0, 0.1, 0.16, 0.12, ramp('#7a6a50'));
      // rounded slab: back face, then front face (local +x = facing)
      const fv = faceIdx(1, 0, sd), rim = [];
      for (let a = 0; a <= 10; a++) { const th = Math.PI * a / 10; rim.push([0, 0.12 * Math.cos(th), 1.1 + 0.48 * Math.sin(th)]); }
      const shape = [[0, 0.12, 0.1]].concat(rim, [[0, -0.12, 0.1]]);
      const back = fv > 0 ? -0.04 : 0.04, front = -back;
      ipoly(I, shape.map(p => [back, p[1], p[2]]), S[2]);
      ipoly(I, shape.map(p => [front, p[1], p[2]]), (x, y) => sh(S, c01((fv === 5 ? 0.62 : fv === 3 ? 0.42 : 0.34) + (hn(x >> 1, y >> 1, 2) - 0.5) * 0.12), x, y));
      if (fv > 0) {
        const a = I.P(front + 0.002, 0, 1.3), c = I.P(front + 0.002, 0, 0.6), d = I.P(front + 0.002, -0.06, 1.05), e = I.P(front + 0.002, 0.06, 1.05);
        b.tline(a[0], a[1], c[0], c[1], 2, S[2]); b.tline(d[0], d[1], e[0], e[1], 2, S[2]);
      }
    } },
  });

  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:17-23 (the light
  // the wall painter shades its faces with) and src/00_core.js:138 (shade).
  const LU = -0.3, LV = 0.55, LZ = 0.78;
  const lraw = (u, v, z) => {
    const l = Math.hypot(u, v, z) || 1;
    return 0.38 + 0.66 * (0.5 + 0.5 * (u * LU + v * LV + z * LZ) / l);
  };
  const LTOP = lraw(0, 0, 1);
  const lightView = (u, v, z) => lraw(u, v, z) / LTOP;
  const U = { shade: (c, f) => X.shade(c, f) };
  const TX = C.tex || null;

  // Adapted from Lift Hill Tycoon (MIT), src/17_scenery.js:44-48, 529-880
  // ---- walls: hash and the 3D painter
  function hash(a, b, c) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  // ---- walls: 3D painter -------------------------------------------------------------
  // Local frame of edge e: s in [0,1] along the edge from corner A=(e+1)&3 to
  // B=(e+2)&3, d = depth inward from the edge line (tiles), h = height above
  // the land line (HU), which is linear between the edge's corner heights.
  // The projection is affine, so a wall computes a screen basis once (4
  // R.P calls) and draws everything straight onto the context.
  const WK = {
    R: null, ctx: null, def: null, t: 0.05, VH: 2, lod: 2, hw: 32,
    out: true, fwd: true, fO: 1, fI: 1, fA: 1, fB: 1, endA: false, endB: false, seed: 0,
  };
  let b0x = 0, b0y = 0, bsx = 0, bsy = 0, bdx = 0, bdy = 0, bhx = 0, bhy = 0;
  let mnx = 0, mny = 0, mxx = 0, mxy = 0;
  const SX = (s, d, h) => b0x + s * bsx + d * bdx + h * bhx;
  const SY = (s, d, h) => b0y + s * bsy + d * bdy + h * bhy;
  function mv(s, d, h, first) {
    const x = b0x + s * bsx + d * bdx + h * bhx, y = b0y + s * bsy + d * bdy + h * bhy;
    if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y;
    if (first) WK.ctx.moveTo(x, y); else WK.ctx.lineTo(x, y);
  }
  // A material over the path just filled (G.classic.tex; walls are cached
  // sprites): mat, else the style's WK.mat, else grain; dx, dy: the face's
  // level direction on screen (null: a top).
  function texPath(mat, dx, dy) {
    mat = mat || WK.mat || 'grain';
    if (mat === 'none' || !TX || !WK.lod) return;
    const pt = TX.overlay(mat, dx == null ? TX.slopeOf(bsx, bsy) : TX.slopeOf(dx, dy), WK.k);
    if (pt) { WK.ctx.fillStyle = pt; WK.ctx.fill(); }
  }
  function fillPath(col, alpha, stroke, dx, dy, mat) {
    const ctx = WK.ctx;
    ctx.closePath();
    ctx.fillStyle = col;
    if (alpha != null && alpha !== 1) { const a0 = ctx.globalAlpha; ctx.globalAlpha = a0 * alpha; ctx.fill(); if (dx !== undefined) texPath(mat, dx, dy); ctx.globalAlpha = a0; } else { ctx.fill(); if (dx !== undefined) texPath(mat, dx, dy); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(0.5, 0.5 * WK.R.zoom); ctx.stroke(); }
  }
  const sideF = () => (WK.out ? WK.fO : WK.fI);
  // Solid block [s0,s1] x [d0,d1] x [h0,h1]: its three visible faces.
  function prism(s0, s1, d0, d1, h0, h1, col, alpha, topCol) {
    if (h1 <= h0 || s1 <= s0) return;
    const ctx = WK.ctx, dF = WK.out ? d0 : d1, sC = WK.fwd ? s1 : s0;
    ctx.beginPath(); mv(s0, dF, h0, 1); mv(s1, dF, h0); mv(s1, dF, h1); mv(s0, dF, h1);
    fillPath(U.shade(col, sideF()), alpha, null, bsx, bsy);
    ctx.beginPath(); mv(sC, d0, h0, 1); mv(sC, d1, h0); mv(sC, d1, h1); mv(sC, d0, h1);
    fillPath(U.shade(col, WK.fwd ? WK.fB : WK.fA), alpha, null, bdx, bdy);
    ctx.beginPath(); mv(s0, d0, h1, 1); mv(s1, d0, h1); mv(s1, d1, h1); mv(s0, d1, h1);
    fillPath(topCol || col, alpha, null, null, null, WK.topMat);
  }
  // Flat vertical sheet at depth d, lit from the visible side (lit=false: as given).
  function pane(s0, s1, d, h0, h1, col, alpha, lit) {
    WK.ctx.beginPath(); mv(s0, d, h0, 1); mv(s1, d, h0); mv(s1, d, h1); mv(s0, d, h1);
    fillPath(lit === false ? col : U.shade(col, sideF()), alpha, null, bsx, bsy);
  }
  // Polygon on the sheet at depth d: flat list [s0,h0, s1,h1, ...].
  function vpoly(list, d, fill, stroke) {
    WK.ctx.beginPath();
    for (let k = 0; k + 1 < list.length; k += 2) mv(list[k], d, list[k + 1], k === 0);
    fillPath(fill, 1, stroke);
  }
  // Batched segments on the sheet at depth d: flat [s0,h0,s1,h1,...], clipped
  // to s in [c0,c1] when given (lines are straight in (s,h), so this is exact).
  function lines(segs, d, col, w, c0, c1) {
    const ctx = WK.ctx, clip = c0 != null;
    ctx.beginPath();
    for (let k = 0; k + 3 < segs.length; k += 4) {
      let s0 = segs[k], h0 = segs[k + 1], s1 = segs[k + 2], h1 = segs[k + 3];
      if (clip) {
        if (s0 > s1) { let t = s0; s0 = s1; s1 = t; t = h0; h0 = h1; h1 = t; }
        if (s1 <= c0 || s0 >= c1) continue;
        const ds = s1 - s0, dh = h1 - h0;
        if (s0 < c0) { h0 += dh * (c0 - s0) / ds; s0 = c0; }
        if (s1 > c1) { h1 -= dh * (s1 - c1) / ds; s1 = c1; }
      }
      ctx.moveTo(SX(s0, d, h0), SY(s0, d, h0)); ctx.lineTo(SX(s1, d, h1), SY(s1, d, h1));
    }
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.5, w * WK.R.zoom); ctx.stroke();
  }
  // Polyline on the sheet: flat [s,h, ...].
  function pline(list, d, col, w) {
    const ctx = WK.ctx;
    ctx.beginPath();
    for (let k = 0; k + 1 < list.length; k += 2) {
      const x = SX(list[k], d, list[k + 1]), y = SY(list[k], d, list[k + 1]);
      if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.5, w * WK.R.zoom); ctx.lineJoin = 'round'; ctx.stroke();
  }
  function dot(s, d, h, r, col) {
    const ctx = WK.ctx;
    ctx.beginPath(); ctx.arc(SX(s, d, h), SY(s, d, h), Math.max(0.6, r * WK.R.zoom), 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill();
  }
  // Turned baluster: round profile radii rb / rm / rt (tiles) at bottom / middle / top.
  function vase(s, d, h0, h1, rb, rm, rt, col) {
    const ctx = WK.ctx, k = Math.SQRT2 * WK.hw, hm = h0 + (h1 - h0) * 0.42;
    const xb = SX(s, d, h0), yb = SY(s, d, h0), xm = SX(s, d, hm), ym = SY(s, d, hm), xt = SX(s, d, h1), yt = SY(s, d, h1);
    ctx.beginPath();
    ctx.moveTo(xb - rb * k, yb); ctx.quadraticCurveTo(xm - rm * k * 1.3, ym, xt - rt * k, yt);
    ctx.lineTo(xt + rt * k, yt); ctx.quadraticCurveTo(xm + rm * k * 1.3, ym, xb + rb * k, yb);
    ctx.closePath(); ctx.fillStyle = U.shade(col, 1.02); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(xb, yb); ctx.lineTo(xt, yt); ctx.lineTo(xt + rt * k, yt); ctx.quadraticCurveTo(xm + rm * k * 1.3, ym, xb + rb * k, yb);
    ctx.closePath(); ctx.fillStyle = U.shade(col, 0.72); ctx.fill();
    if (xb - rm * k < mnx) mnx = xb - rm * k; if (xb + rm * k > mxx) mxx = xb + rm * k;
    if (yt < mny) mny = yt; if (yb > mxy) mxy = yb;
  }
  // positions sorted far-to-near along the edge
  const sOrder = list => list.sort(WK.fwd ? (a, b) => a - b : (a, b) => b - a);
  const withEnds = (list, inset) => { const l = list.slice(); if (WK.endA) l.push(inset); if (WK.endB) l.push(1 - inset); return l; };
  function posts(list, w, h0, h1, col, topCol) {
    for (const s of sOrder(list)) prism(Math.max(0, s - w / 2), Math.min(1, s + w / 2), 0.004, WK.t, h0, h1, col, 1, topCol);
  }
  // draw the far layer first: outer parts are nearer when the outer face is visible
  function layers(outerFn, innerFn) { if (WK.out) { innerFn(); outerFn(); } else { outerFn(); innerFn(); } }
  const tones = [0.9, 1, 1.1];

  // One painter per DATA wall style (DATA.art.wallStyles).
  const STYLES = {
    rail(W) {   // wooden post-and-rail fence
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim;
      layers(() => {
        prism(0, 1, 0.002, t * 0.55, H * 0.3, H * 0.3 + 0.2, C);
        prism(0, 1, 0.002, t * 0.55, H * 0.72, H * 0.72 + 0.2, C);
      }, () => { if (W.lod) posts(withEnds([1 / 6, 0.5, 5 / 6], 0.025), 0.05, 0, H + 0.1, K); });
    },
    picket(W) {   // pointed white boards on two back rails
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim;
      layers(() => {
        if (!W.lod) { pane(0, 1, t * 0.3, 0.05, H * 0.92, C); return; }
        const n = W.lod === 2 ? 9 : 6, w = 0.55 / n, col = U.shade(C, sideF());
        const edge = W.lod === 2 ? U.shade(K, sideF() * 0.9) : null, list = [];
        for (let k = 0; k < n; k++) list.push((k + 0.5) / n);
        for (const s of sOrder(list)) vpoly([s - w / 2, 0.04, s + w / 2, 0.04, s + w / 2, H - 0.16, s, H + 0.02, s - w / 2, H - 0.16], t * 0.3, col, edge);
      }, () => {
        prism(0, 1, t * 0.55, t, H * 0.25, H * 0.25 + 0.16, K);
        prism(0, 1, t * 0.55, t, H * 0.68, H * 0.68 + 0.16, K);
      });
    },
    chain(W) {   // chain-link mesh on round posts with a top tube
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim, dm = t * 0.5, top = H - 0.12, b = 0.06;
      pane(0, 1, dm, b, top, C, W.lod ? 0.2 : 0.4);
      if (W.lod) {
        const pitch = W.lod === 2 ? 1 / 12 : 1 / 6, ds = (top - b) / 4, segs = [];
        for (let s = -ds; s < 1 + pitch; s += pitch) { segs.push(s, b, s + ds, top, s, top, s + ds, b); }
        lines(segs, dm, U.shade(C, sideF() * 0.85), W.lod === 2 ? 0.55 : 0.5, 0, 1);
        posts(withEnds([0.25, 0.75], 0.02), 0.035, 0, H + 0.05, K);
      }
      prism(0, 1, dm - 0.012, dm + 0.012, top, top + 0.12, K);
    },
    hedge(W) {   // clipped hedge wall with leafy specks
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim;
      W.mat = 'leaf';
      prism(0, 1, 0.01, t, 0, H, C, 1, U.shade(C, 1.12));
      W.mat = null;
      if (!W.lod) return;
      const ctx = W.ctx, n = W.lod === 2 ? 34 : 14, dF = W.out ? 0.01 : t, z = Math.max(1, 1.3 * W.R.zoom);
      const dark = U.shade(K, sideF()), light = U.shade(C, 1.28 * sideF()), top = U.shade(C, 1.4);
      for (let k = 0; k < n; k++) {
        const s = 0.02 + hash(W.seed, k, 1) * 0.96, onTop = k % 4 === 3;
        const d = onTop ? 0.02 + hash(W.seed, k, 3) * (t - 0.03) : dF, h = onTop ? H : 0.08 + hash(W.seed, k, 2) * (H - 0.16);
        ctx.fillStyle = onTop ? top : (k & 1 ? dark : light);
        ctx.fillRect(SX(s, d, h) - z / 2, SY(s, d, h) - z / 2, z, z);
      }
    },
    brick(W) {   // red brick courses with a stone coping
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim, cap = H - 0.22;
      W.mat = 'speck'; prism(0, 1, 0, t, 0, cap, C); W.mat = null;
      if (W.lod) {
        const dF = W.out ? 0 : t, segs = [], course = 0.3;
        let row = 0;
        for (let h0 = 0; h0 < cap - 0.05; h0 += course, row++) {
          const h1 = Math.min(cap, h0 + course);
          if (h1 < cap - 0.01) segs.push(0, h1, 1, h1);
          if (W.lod === 2) {
            const off = row & 1 ? 1 / 16 : 0;
            for (let j = 0; j <= 8; j++) { const s = j / 8 + off; if (s > 0.01 && s < 0.99) segs.push(s, h0, s, h1); }
          }
        }
        lines(segs, dF, U.shade(K, sideF() * 0.92), W.lod === 2 ? 0.55 : 0.5);
      }
      prism(0, 1, 0, t, cap, H, U.shade(K, 0.82), 1, U.shade(K, 0.95));
    },
    stone(W) {   // coursed rubble stone with irregular joints
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim, cap = H - 0.16;
      prism(0, 1, 0, t, 0, cap, C);
      if (W.lod) {
        const dF = W.out ? 0 : t, f = sideF(), segs = [], ch = 0.5;
        const shades = W.lod === 2 ? tones.map(v => U.shade(C, f * v)) : null;
        let row = 0;
        for (let h0 = 0; h0 < cap - 0.05; h0 += ch, row++) {
          const h1 = Math.min(cap, h0 + ch);
          if (h1 < cap - 0.01) segs.push(0, h1, 1, h1);
          let s0 = 0, s = 0.08 + hash(W.seed, row, 7) * 0.18, j = 0;
          while (s0 < 1) {
            const s1 = Math.min(1, s);
            if (shades) pane(s0 + 0.004, s1 - 0.004, dF, h0 + 0.02, h1 - 0.02, shades[(hash(W.seed, row, j + 11) * 3) | 0], 1, false);
            if (s1 < 0.985) segs.push(s1, h0, s1, h1);
            s0 = s1; j++;
            s = s1 + 0.16 + hash(W.seed, row, j + 31) * 0.2;
          }
        }
        lines(segs, dF, U.shade(K, f), W.lod === 2 ? 0.6 : 0.5);
      }
      prism(0, 1, 0, t, cap, H, U.shade(C, 1.08), 1, U.shade(C, 1.16));
    },
    bars(W) {   // iron railings with gilded finials
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim, dm = t * 0.5;
      prism(0, 1, dm - 0.008, dm + 0.008, 0.14, 0.26, C);
      prism(0, 1, dm - 0.008, dm + 0.008, H - 0.5, H - 0.38, C);
      if (W.lod) {
        const n = W.lod === 2 ? 14 : 8, segs = [];
        for (let k = 0; k < n; k++) { const s = (k + 0.5) / n; segs.push(s, 0.02, s, H - 0.1); }
        lines(segs, dm, U.shade(C, 1.25), W.lod === 2 ? 0.9 : 0.7);
        if (W.lod === 2) for (let k = 0; k < n; k++) { const s = (k + 0.5) / n; vpoly([s - 0.012, H - 0.13, s + 0.012, H - 0.13, s, H + 0.08], dm, K); }
      }
      const pl = withEnds([0.25, 0.75], 0.02);
      posts(pl, 0.04, 0, H + 0.1, C);
      if (W.lod === 2) for (const s of pl) dot(s, dm, H + 0.2, 1.3, K);
    },
    glass(W) {   // glass screen in a light frame
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim, dm = t * 0.5, bot = 0.18, top = H - 0.1;
      prism(0, 1, 0, t, 0, bot, K);
      W.mat = 'glass'; pane(0, 1, dm, bot, top, C, 0.4); W.mat = null;
      if (W.lod) {
        const segs = [];
        for (const s0 of [0, 0.5]) {
          segs.push(s0 + 0.08, bot + (top - bot) * 0.85, s0 + 0.22, bot + (top - bot) * 0.3);
          if (W.lod === 2) segs.push(s0 + 0.15, bot + (top - bot) * 0.8, s0 + 0.24, bot + (top - bot) * 0.45);
        }
        lines(segs, dm, 'rgba(255,255,255,0.7)', 1.1);
      }
      prism(0, 1, 0, t, top, H, K);
      const pl = [0.02, 0.5];
      if (W.endB) pl.push(0.98);
      posts(pl, 0.035, bot, top, K);
    },
    lattice(W) {   // trellis panels between posts
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim, dm = t * 0.5, b0 = 0.22, b1 = H - 0.16;
      prism(0, 1, 0.004, t, 0.08, b0, C);
      if (W.lod) {
        const pitch = W.lod === 2 ? 1 / 8 : 1 / 5, ds = (b1 - b0) / 4, segs = [];
        for (let s = -ds; s < 1 + pitch; s += pitch) segs.push(s, b0, s + ds, b1, s, b1, s + ds, b0);
        lines(segs, dm, U.shade(K, 0.7), W.lod === 2 ? 1.6 : 1.3, 0, 1);
        lines(segs, dm, U.shade(C, sideF()), W.lod === 2 ? 1.0 : 0.9, 0, 1);
      } else pane(0, 1, dm, b0, b1, C, 0.55);
      prism(0, 1, 0.004, t, b1, H, C);
      if (W.lod) posts(withEnds([0.25, 0.75], 0.02), 0.045, 0, H + 0.06, K);
    },
    rope(W) {   // rope swags between stout posts
      const H = W.VH, C = W.def.color, K = W.def.trim, dm = W.t * 0.5;
      const pl = withEnds([0.25, 0.75], 0.03);
      if (W.lod) posts(pl, 0.06, 0, H + 0.2, K, U.shade(K, 1.3));
      const s0 = W.endA ? 0.03 : 0, s1 = W.endB ? 0.97 : 1;
      const swag = (hTop, sag, w) => {
        const pts = [];
        for (let k = 0; k <= 16; k++) {
          const s = s0 + (s1 - s0) * k / 16;
          const u = ((((s - 0.25) % 0.5) + 0.5) % 0.5) / 0.5;   // posts every half tile
          pts.push(s, hTop - sag * 4 * u * (1 - u));
        }
        pline(pts, dm, C, w);
      };
      swag(H * 0.9, 0.32, 1.7);
      if (W.lod === 2) swag(H * 0.45, 0.2, 1.4);
    },
    panel(W) {   // sci-fi metal panels with a glowing strip
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim;
      prism(0, 1, 0, t, 0, H, C, 1, U.shade(C, 0.8));
      if (!W.lod) return;
      const dF = W.out ? 0 : t, f = sideF();
      lines([0.25, 0.02, 0.25, H - 0.02, 0.5, 0.02, 0.5, H - 0.02, 0.75, 0.02, 0.75, H - 0.02, 0, 0.3, 1, 0.3], dF, U.shade(C, f * 0.62), 0.6);
      if (W.lod === 2) pane(0.02, 0.98, dF, H * 0.5, H * 0.71, K, 0.3, false);
      pane(0.03, 0.97, dF, H * 0.55, H * 0.66, K, 1, false);
    },
    bamboo(W) {   // bundled poles tied with two bands
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim;
      const n = W.lod === 2 ? 10 : W.lod ? 7 : 4, w = 0.82 / n;
      const cols = tones.map(v => U.shade(C, v)), cap = U.shade(K, 1.2);
      layers(() => {
        prism(0, 1, 0, t * 0.25, H * 0.3, H * 0.3 + 0.12, K);
        prism(0, 1, 0, t * 0.25, H * 0.72, H * 0.72 + 0.12, K);
      }, () => {
        const list = [], nodes = [];
        for (let k = 0; k < n; k++) list.push((k + 0.5) / n);
        for (const s of sOrder(list)) {
          const k = Math.floor(s * n), hh = H + (hash(W.seed, k, 3) - 0.35) * 0.3;
          prism(s - w / 2, s + w / 2, t * 0.2, t, 0, hh, cols[(hash(W.seed, k, 4) * 3) | 0], 1, cap);
          nodes.push(s - w / 2, hh * 0.5, s + w / 2, hh * 0.5);
        }
        if (W.lod === 2) lines(nodes, W.out ? t * 0.2 : t, U.shade(K, 0.9), 0.6);
      });
    },
    spikes(W) {   // spiked iron fence with an accent rail
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim, dm = t * 0.5;
      prism(0, 1, dm - 0.008, dm + 0.008, 0.12, 0.24, C);
      if (W.lod) {
        const n = W.lod === 2 ? 12 : 7, segs = [], tip = U.shade(C, 1.8);
        for (let k = 0; k < n; k++) { const s = (k + 0.5) / n; segs.push(s, 0.02, s, H - 0.14); }
        lines(segs, dm, U.shade(C, 1.6), W.lod === 2 ? 1 : 0.8);
        for (let k = 0; k < n; k++) { const s = (k + 0.5) / n; vpoly([s - 0.018, H - 0.17, s + 0.018, H - 0.17, s, H + 0.13], dm, tip); }
      }
      prism(0, 1, dm - 0.01, dm + 0.01, H - 0.55, H - 0.42, K);
      const pl = withEnds([0.25, 0.75], 0.02);
      posts(pl, 0.045, 0, H + 0.12, C, U.shade(C, 1.6));
      if (W.lod === 2) for (const s of pl) dot(s, dm, H + 0.24, 1.5, K);
    },
    candy(W) {   // striped candy rails on candy-cane posts
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim;
      layers(() => {
        const dF = W.out ? 0.002 : t * 0.5, stripe = U.shade(K, sideF());
        for (const h of [H * 0.32, H * 0.72]) {
          prism(0, 1, 0.002, t * 0.5, h, h + 0.2, C);
          if (!W.lod) continue;
          for (let j = 1; j < 8; j += 2) {
            pane(j / 8, (j + 1) / 8, dF, h, h + 0.2, stripe, 1, false);
            WK.ctx.beginPath(); mv(j / 8, 0.002, h + 0.2, 1); mv((j + 1) / 8, 0.002, h + 0.2); mv((j + 1) / 8, t * 0.5, h + 0.2); mv(j / 8, t * 0.5, h + 0.2);
            fillPath(K);
          }
        }
      }, () => {
        if (!W.lod) return;
        for (const s of sOrder(withEnds([1 / 6, 0.5, 5 / 6], 0.03))) {
          const a = Math.max(0, s - 0.025), b = Math.min(1, s + 0.025);
          prism(a, b, 0.004, t, 0, H * 0.4, C);
          prism(a, b, 0.004, t, H * 0.4, H * 0.7, K);
          prism(a, b, 0.004, t, H * 0.7, H + 0.08, C);
          if (W.lod === 2) dot(s, t * 0.5, H + 0.2, 1.7, K);
        }
      });
    },
    ice(W) {   // translucent ice blocks
      const H = W.VH, t = W.t, C = W.def.color;
      prism(0, 1, 0, t, 0, H, C, 0.78, U.shade(C, 1.12));
      if (!W.lod) return;
      const dF = W.out ? 0 : t, segs = [], rows = W.lod === 2 ? 3 : 2;
      for (let r = 0; r < rows; r++) {
        const h0 = H * r / rows, h1 = H * (r + 1) / rows;
        if (r) segs.push(0, h0, 1, h0);
        for (const s of r & 1 ? [0.125, 0.375, 0.625, 0.875] : [0.25, 0.5, 0.75]) segs.push(s, h0, s, h1);
      }
      lines(segs, dF, 'rgba(255,255,255,0.7)', 0.7);
      lines([0, H - 0.03, 1, H - 0.03], dF, 'rgba(255,255,255,0.95)', 1);
    },
    balustrade(W) {   // turned balusters between a plinth and a hand rail
      const H = W.VH, t = W.t, C = W.def.color, K = W.def.trim, railH = H - 0.2;
      const pier = s0 => prism(s0, s0 + 0.08, 0, t, 0, H + 0.1, K, 1, U.shade(C, 1.05));
      const farA = W.fwd;   // corner A is the far end when +s points toward the viewer
      if (W.endA && farA) pier(0);
      if (W.endB && !farA) pier(0.92);
      prism(0, 1, 0, t, 0, 0.18, K);
      if (W.lod === 2) {
        const list = [];
        for (let k = 0; k < 6; k++) list.push((k + 0.5) / 6);
        for (const s of sOrder(list)) vase(s, t * 0.5, 0.18, railH, 0.018, 0.03, 0.013, C);
      } else if (W.lod === 1) {
        const list = [];
        for (let k = 0; k < 5; k++) list.push((k + 0.5) / 5);
        for (const s of sOrder(list)) prism(s - 0.02, s + 0.02, t * 0.25, t * 0.75, 0.18, railH, C);
      } else pane(0, 1, t * 0.5, 0.18, railH, C, 0.6);
      prism(0, 1, 0, t, railH, H, C, 1, U.shade(C, 1.08));
      if (W.endA && !farA) pier(0);
      if (W.endB && farA) pier(0.92);
    },
  };

  // ===================================================== classic pictures
  // The A painters above draw into a Buf at 2 px per L-px with the ground
  // point at (TAX, TAY) (trees) or (SAX, SAY) (objects). A picture is built
  // once per key, cropped, and kept with its canvas (made on the first draw)
  // in a small LRU, so other scales and the thumbnails reuse it.
  const MEMO = new Map(), MEMO_MAX = 640;
  function memo(key, make) {
    let e = MEMO.get(key);
    if (e) { MEMO.delete(key); MEMO.set(key, e); return e; }
    e = make();
    MEMO.set(key, e);
    if (MEMO.size > MEMO_MAX) MEMO.delete(MEMO.keys().next().value);
    return e;
  }
  /** Draw a cropped picture {b, ax, ay} into a sprite context (origin at the anchor). */
  function blit(c, e) {
    if (!e.spec) e.spec = C.spec({ img: C.canvasOf(e.b), ax: e.ax, ay: e.ay, scale: 0.5, buf: e.b });
    e.spec.draw(c);
  }

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:1466-1476 (makeTree)
  // size scales A's tree to the fused piece (B's trees stand taller than
  // A's); post(b, k, sd) paints extras before the outline pass.
  function treeBuf(art, v, size, post) {
    const f = TREE[art], b = new Buf(TW, TH);
    const sd = (hash32(U_hash(art)) + v * 7919) | 0;
    const k = 2 * TREE_SCALE[v & 3] * size;
    const shd = f(b, k, v & 3, sd);
    if (post) post(b, k, sd);
    snapOutline(b, 2);
    if (shd && shd[0]) shadow(b, TAX + 3, TAY, shd[0], shd[1], 56);
    return C.crop(b, TAX, TAY);
  }
  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:2149-2157 (makeScenery)
  // (box: [w, h, ax, ay] of a larger scratch, for the multi-tile pieces of 76-classic-themes.ui.js)
  function scenBuf(def, sd, fr, box) {
    const b = box ? new Buf(box[0], box[1]) : new Buf(SW, SH);
    def.draw(b, sd, fr);
    snapOutline(b, 2);
    if (def.fx) def.fx(b, sd, fr);
    return box ? C.crop(b, box[2], box[3]) : C.crop(b, SAX, SAY);
  }
  // Adapted from Lift Hill Tycoon (MIT), src/17_scenery.js:459-480 (drySprite):
  // a planter without health frames turns straw (1) or brown (2) above its rim.
  function dryBuf(e, h) {
    const b = new Buf(e.b.w, e.b.h, e.b.d.slice()), rim = Math.min(b.h, Math.round(e.ay - 18));
    const tr = h === 2 ? [150, 104, 52] : [184, 156, 74], f = h === 2 ? 0.82 : 0.45;
    for (let i = 0, n = rim * b.w; i < n; i++) {
      const c = b.d[i];
      if (!c) continue;
      const r = c & 255, g = (c >>> 8) & 255, bl = (c >>> 16) & 255;
      const lum = Math.min(1.2, (r * 0.3 + g * 0.59 + bl * 0.11) / 130);
      b.d[i] = pk(r * (1 - f) + tr[0] * lum * f, g * (1 - f) + tr[1] * lum * f, bl * (1 - f) + tr[2] * lum * f, c >>> 24);
    }
    return { b, ax: e.ax, ay: e.ay };
  }

  // ---- extras on A's trees for fused species A does not have
  // Fruit: red apples dotted over the canopy (tree.apple on A's oak).
  function fruit(b, k, sd) {
    const rnd = rng(sd + 77), Rr = ramp('#d8302a');
    for (let i = 0, n = 0; i < 400 && n < 16; i++) {
      const x = TAX + (rnd() * 2 - 1) * 20 * k, y = TAY - 40 * k + (rnd() * 2 - 1) * 14 * k;
      if (!b.get(x | 0, y | 0) || !b.get((x | 0) + 2, (y | 0) + 2)) continue;
      b.rect(x, y, 3, 3, (px, py) => Rr[px === (x | 0) && py === Math.round(y) ? 7 : 5]);
      n++;
    }
  }
  // Snow on the top edge of every tier (tree.snowfir on A's fir).
  function snow(b) {
    const S = ramp('#eef4fa'), d = b.d, w = b.w, h = b.h;
    for (let y = 4; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!d[i]) continue;
      if (!d[i - w] || !d[i - 2 * w] || (!d[i - 3 * w] && hn(x >> 1, y >> 1, 41) < 0.6)) d[i] = S[d[i - w] ? 5 : 7];
    }
  }

  // ---- object pictures the fused catalogue needs on top of A's set
  // (built from A's helpers and painters above)
  function bedDef(kind, half, n, cols) { return { draw: (b, sd, fr) => flowerBed(b, kind, fr, half, n, cols) }; }
  function clumpDef(kind) { return { draw: (b, sd, fr) => flowerClump(b, kind, fr) }; }
  // two of a picture side by side (back one first)
  function pair(def, dx0, dy0, dx1, dy1) {
    return { draw(b, sd, fr) {
      for (const [dx, dy] of [[dx0, dy0], [dx1, dy1]]) {
        const t = new Buf(SW, SH);
        def.draw(t, sd, fr);
        b.blit(t, dx, dy);
      }
    } };
  }
  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:1720-1729 (flower_pot), flowers in col
  function potDef(col) {
    return { draw(b) {
      const I2 = Iso(b, SAX, SAY, 0), Tc = ramp('#c8683a');
      I2.cyl(0, 0, 0, 0.9, 0.1, Tc, { r1: 0.14, noTop: true });
      I2.cyl(0, 0, 0.8, 1.0, 0.15, Tc, { noTop: true });
      const [cx, cy] = I2.P(0, 0, 1.0);
      b.ell(cx, cy, 13, 6.5, ramp(SOIL)[3]);
      paintClumps(b, ramp('#3f8a2e'), roundCanopy(21, cx, cy - 10, 16, 10, 10, 10, 5, 7), 21);
      const F = ramp(col), rnd = rng(3);
      for (let i = 0; i < 9; i++) { const x = cx + (rnd() * 2 - 1) * 13, y = cy - 8 + (rnd() * 2 - 1) * 8; b.rect(x, y, 3, 3, (px) => F[px === (x | 0) ? 6 : 5]); }
    } };
  }
  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:1896-1912 (mushroom_giant), cap in col
  function shroomDef(col) {
    return { draw(b) {
      const I2 = Iso(b, SAX, SAY, 0), S = ramp('#ece2cc'), Rr = ramp(col), Wh = ramp('#f8f4ec');
      I2.cyl(0, 0, 0, 1.5, 0.07, S, { r1: 0.055 });
      const [cx, cy] = I2.P(0, 0, 1.5);
      b.ell(cx, cy + 2, 30, 10, (x, y, dx) => sh(S, c01(0.35 - 0.15 * dx + ((x >> 1) & 1) * 0.06), x, y));
      b.ell(cx, cy, 31, 24, (x, y, dx, dy, d) => {
        if (dy > 0.1) return 0;
        const v = 0.55 + 0.4 * (-0.5 * dx - 0.6 * dy + 0.6 * Math.sqrt(1 - d));
        const sx = Math.round(dx * 3.2), sy2 = Math.round(dy * 3.5);
        const spot = Math.hypot(dx * 3.2 - sx, dy * 3.5 - sy2) < 0.3 && (sx + sy2) % 2 === 0;
        return sh(spot ? Wh : Rr, c01(v + (spot ? 0.1 : 0)), x, y);
      });
      const [sx, sy] = I2.P(0.2, 0.18, 0);
      I2.cyl(0.2, 0.18, 0, 0.5, 0.025, S);
      b.ell(sx, sy - 9, 10, 7, (x, y, dx, dy) => (dy > 0.1 ? 0 : sh(Rr, c01(0.6 - 0.3 * dx - 0.3 * dy), x, y)));
    } };
  }
  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:1660-1669 (statue), in bronze
  const bronzeHero = { draw(b, sd) {
    const I2 = Iso(b, SAX, SAY, 0), R = ramp(BRONZE), P = ramp(STONE);
    I2.box(-0.17, -0.17, 0, 0.17, 0.17, 0.25, P);
    I2.box(-0.13, -0.13, 0.25, 0.13, 0.13, 0.9, P, { tex: (x, y, face) => sh(P, c01((face === 't' ? 0.78 : face === 'l' ? 0.55 : 0.3) + (hn(x >> 1, y >> 1, 9) - 0.5) * 0.1), x, y) });
    I2.box(-0.16, -0.16, 0.9, 0.16, 0.16, 1.02, P);
    const [bx, by] = I2.P(0, 0, 1.02);
    STATUE.hero(b, bx, by - 6, sd === 0 || sd === 3 ? 1 : -1, sd >= 2, R);
  } };
  // jungle totem with its top face band in the piece's colour
  function totemDef(col) {
    return { draw(b, sd) {
      const I2 = Iso(b, SAX, SAY, sd), R = ramp('#8a5a32');
      I2.cyl(0, 0, 0, 3.4, 0.1, R, { tex: (x, y, t, v) => sh(R, c01(v + (((SAY - y) >> 3) % 5 === 0 ? -0.2 : 0)), x, y) });
      const wing = (s) => ipoly(I2, [[0, s * 0.08, 2.7], [0, s * 0.34, 3.0], [0, s * 0.3, 2.6], [0, s * 0.08, 2.4]], ramp(s > 0 ? '#d8b83a' : col)[s > 0 ? 5 : 4]);
      wing(-1); wing(1);
      if (faceIdx(1, 0, sd) > 0) {
        const cols = [col, '#f0c83a', '#3a9a5a'];
        for (let i = 0; i < 3; i++) {
          const c = I2.P(0.1, 0, 0.7 + i * 0.95), C2 = ramp(cols[i]);
          b.rect(c[0] - 9, c[1] - 9, 7, 5, C2[6]); b.rect(c[0] + 2, c[1] - 9, 7, 5, C2[5]);
          b.rect(c[0] - 7, c[1] - 8, 3, 3, pkc('#1a1a1a')); b.rect(c[0] + 4, c[1] - 8, 3, 3, pkc('#1a1a1a'));
          b.rect(c[0] - 2, c[1] - 4, 4, 6, R[3]);
          b.rect(c[0] - 7, c[1] + 4, 14, 3, pkc('#f4ecd8')); b.rect(c[0] - 7, c[1] + 7, 14, 2, R[1]);
        }
      }
    } };
  }
  // pumpkins in the piece's colour (A's pumpkin, recoloured)
  function pumpkinDef(col) {
    return { draw(b, sd) {
      const I2 = Iso(b, SAX, SAY, sd), O = ramp(col);
      const [cx, cy] = I2.P(0, 0, 0.55);
      b.ell(cx, cy, 20, 15, (x, y, dx, dy, d) => {
        const nz = Math.sqrt(1 - d), rib = Math.cos(dx * 7.5) * 0.14;
        return sh(O, c01(0.52 + 0.4 * (-0.5 * dx - 0.6 * dy + 0.6 * nz) + rib), x, y);
      });
      b.tline(cx, cy - 13, cx + 3, cy - 21, 4, ramp('#5a7a2a')[4]);
      if (faceIdx(1, 0, sd) > 0) {
        const fp = I2.P(0.1, 0, 0.55), fx2 = cx + (fp[0] - cx) * 0.8, Y = pkc('#ffe060'), Y2 = pkc('#f8a020');
        for (const s of [-1, 1]) b.poly([[fx2 + s * 7 - 3, cy - 2], [fx2 + s * 7 + 3, cy - 2], [fx2 + s * 7, cy - 7]], Y);
        b.poly([[fx2 - 10, cy + 3], [fx2 + 10, cy + 3], [fx2 + 7, cy + 8], [fx2 - 7, cy + 8]], Y2);
        b.rect(fx2 - 4, cy + 3, 3, 2, O[4]); b.rect(fx2 + 2, cy + 6, 3, 2, O[4]);
      }
    } };
  }

  // ================================================== the scenery table
  // Native classic entries, in B's ART shape. r / hz: the sprite box
  // (half width in L-px, height in zu; 36-scenery.ui.js spec()), measured
  // to hold every variant of the A picture.
  const CS = C.skin.scenery;
  const SIZE = {};   // id -> tree size factor (tests read it)
  /** A tree / shrub species of A: four variants (shape seed and size, A's vtint). */
  function tree(id, art, r, hz, size, post) {
    SIZE[id] = size;
    CS[id] = {
      r, hz, sym: true, vars: 4, classic: { kind: 'tree', art },
      draw(p, o, c) { blit(c, memo('t:' + id + ':' + (o.v & 3), () => treeBuf(art, o.v & 3, size, post))); },
    };
  }
  /** A colour-taking tree (shrub.rose): the flowers follow the piece's colour. */
  function treeCol(id, art, r, hz, size) {
    SIZE[id] = size;
    CS[id] = {
      r, hz, sym: true, vars: 4, classic: { kind: 'tree', art },
      draw(p, o, c) {
        const v = o.v & 3, col = o.col || '#ef6aa8';
        blit(c, memo('t:' + id + ':' + v + ':' + col, () => {
          const f = TREE[art], b = new Buf(TW, TH), sd = (hash32(U_hash(art)) + v * 7919) | 0, k = 2 * TREE_SCALE[v] * size;
          const shd = f(b, k, v, sd, col);
          snapOutline(b, 2);
          if (shd && shd[0]) shadow(b, TAX + 3, TAY, shd[0], shd[1], 56);
          return C.crop(b, TAX, TAY);
        }));
      },
    };
  }
  /**
   * An object of A. def(col) -> painter {draw(b, sd, fr), fx?}; opt: sym
   * (one view), off (A's turn of the B piece: sd = (off - rot) & 3),
   * frames (animation frames of the A picture, o.f modulo), garden (o.st is
   * a health frame), dry (no health frames: A's dry tint on o.st), wet (a
   * piece that stands in water: o.st set means its pond is drained, and
   * def(col, true) paints its dry form), box (a larger scratch [w, h, ax, ay]).
   */
  function obj(id, def, r, hz, opt) {
    opt = opt || {};
    const sym = !!opt.sym, off = opt.off | 0, frames = opt.frames | 0;
    CS[id] = {
      r, hz, sym, vars: 0, classic: { kind: 'object' },
      draw(p, o, c) {
        const sd = sym ? 0 : (off - o.rot) & 3, col = o.col || '';
        const fr = opt.garden ? o.st | 0 : frames ? (o.f | 0) % frames : 0;
        const st = opt.dry ? o.st | 0 : 0, drained = !!(opt.wet && o.st);
        const key = 'o:' + id + ':' + sd + ':' + fr + ':' + col + (drained ? ':drained' : '');
        let e = memo(key, () => scenBuf(def(o.col, drained), sd, fr, opt.box));
        if (st) e = memo(key + ':d' + st, () => dryBuf(e, st));
        blit(c, e);
      },
    };
  }
  const fixed = (d) => () => d;

  // ---- trees and shrubs (A's species; tree.apple and tree.snowfir on A's oak and fir)
  tree('tree.oak', 'oak', 32, 9.5, 1.2);
  tree('tree.maple', 'maple', 31, 9, 1.2);
  tree('tree.beech', 'beech', 33, 10, 1.2);
  tree('tree.apple', 'oak', 29, 8.5, 1.1, fruit);
  tree('tree.blossom', 'cherry', 30, 8, 1.2);
  tree('tree.willow', 'willow', 33, 8.5, 1.2);
  tree('tree.birch', 'birch', 19, 10, 1.25);
  tree('tree.poplar', 'poplar', 14, 10.5, 1.15);
  tree('tree.eucalyptus', 'eucalyptus', 25, 11, 1.15);
  tree('tree.pine', 'pine', 27, 11.5, 1.15);
  tree('tree.fir', 'fir', 24, 10.5, 1.25);
  tree('tree.spruce', 'spruce', 18, 10.5, 1.2);
  tree('tree.snowfir', 'fir', 22, 9.5, 1.15, snow);
  tree('tree.cypress', 'cypress', 11, 10, 1.2);
  tree('tree.palm', 'palm', 37, 9.5, 1.15);
  tree('tree.cactus', 'cactus', 15, 6, 1.15);
  tree('tree.bamboo', 'bamboo', 22, 7.5, 1.15);
  tree('tree.dead', 'dead', 43, 9, 1.2);
  tree('shrub.box', 'bush_round', 15, 2, 1.15);
  treeCol('shrub.rose', 'bush_flowering', 14, 2.5, 1.15);
  tree('shrub.fern', 'fern', 16, 1.5, 1.15);
  tree('grass.tall', 'tall_grass', 12, 2, 1.15);
  tree('water.reeds', 'reeds', 12, 4, 1.1);
  tree('topiary.tiers', 'topiary_cone', 11, 5, 1.15);
  tree('topiary.spiral', 'topiary_spiral', 12, 5, 1.15);

  // ---- gardens (A's beds and clumps: three health frames = B's garden states)
  BED_COLS.lavender = ['#9a6bd4', '#b48ae6', '#7a5ac4'];
  obj('bed.tulip', (col) => bedDef('tulips', 0.46, 7, [col || '#e8483f', X.shade(col || '#e8483f', 1.2)]), 32, 2.5, { sym: true, garden: true });
  obj('bed.mixed', fixed(bedDef('flowers_mixed', 0.46, 7)), 32, 2, { sym: true, garden: true });
  obj('bed.rose', fixed(bedDef('roses', 0.46, 7)), 32, 2.5, { sym: true, garden: true });
  obj('bed.lavender', fixed(clumpDef('lavender')), 10, 1.5, { sym: true, garden: true });
  obj('urn', (col) => potDef(col || '#f6c93a'), 9, 2.5, { sym: true, dry: true });

  // ---- rocks, statues, fountains, lamps
  obj('bed.rock', fixed(SCEN.rock_large), 26, 3, { sym: true });
  obj('boulder', fixed(SCEN.rock_small), 14, 1.5, { sym: true });
  obj('statue.bronze', fixed(bronzeHero), 13, 6, { off: 0 });
  obj('sundial', fixed(SCEN.sundial), 11, 2, { sym: true });
  obj('fountain.jet', fixed(SCEN.fountain_small), 16, 4.5, { sym: true, frames: 4 });
  obj('fountain.tiered', fixed(SCEN.fountain_large), 23, 4, { sym: true, frames: 4 });
  obj('lamp.globe', fixed(SCEN.lamp_post_classic), 9, 4, { sym: true });

  // ---- theme props of A's pirate, spooky, jungle and fairy-tale sets
  obj('pirate.barrels', fixed(pair(SCEN.pirate_barrel, -9, -3, 9, 5)), 13, 1.5, { sym: true });
  obj('pirate.cannon', fixed(SCEN.pirate_cannon), 19, 2, { off: 0 });
  obj('reef.anchor', fixed(SCEN.pirate_anchor), 15, 4.5, { sym: true });
  obj('spooky.grave', fixed(SCEN.gravestone), 11, 1.5, { off: 0 });
  obj('spooky.pumpkins', (col) => pair(pumpkinDef(col || '#f08a24'), 8, -4, -8, 5), 16, 2, { sym: true });
  obj('jungle.totem', (col) => totemDef(col || '#e8483f'), 13, 3.5, { off: 0 });
  obj('jungle.idol', fixed(SCEN.jungle_idol), 18, 3, { off: 0 });
  obj('story.shroom', (col) => shroomDef(col || '#e8483f'), 18, 3, { sym: true });
  obj('story.well', fixed(SCEN.well), 15, 3, { off: 0 });

  // ================================================== walls
  // A wall style of A's painter (STYLES above) on B's edge frame. B draws an
  // edge piece as a sprite per view side and slope: the pen's local frame
  // has the edge along y = -0.5 from x = -0.5 to x = +0.5, the tile inward
  // (+y), and o.s the edge's slope (36-scenery.ui.js zfOf). A's frame is s
  // along the edge, d inward, h above the land line; both are affine, so
  // the basis comes from four pen projections, as A's paintWall does.
  const STEP = G.C.LAND_STEP;
  const WR = { zoom: 1 };
  function paintWall(p, c, o, d, id) {
    const rot = p.rot, zs = o.s > 0 ? STEP : o.s < 0 ? -STEP : 0, z0 = o.s < 0 ? STEP : 0;
    const P = (s, dd, h) => { const x = -0.5 + s, y = -0.5 + dd; return [p.sx(x, y), p.sy(x, y, z0 + zs * s + h)]; };
    const q0 = P(0, 0, 0), qs = P(1, 0, 0), qd = P(0, 1, 0), qh = P(0, 0, 1);
    b0x = q0[0]; b0y = q0[1];
    bsx = qs[0] - b0x; bsy = qs[1] - b0y; bdx = qd[0] - b0x; bdy = qd[1] - b0y; bhx = qh[0] - b0x; bhy = qh[1] - b0y;
    mnx = mny = 1e9; mxx = mxy = -1e9;
    const k = C.kOf(c), face = (x, y) => I.u(x, y, rot) + I.v(x, y, rot), L = (x, y) => lightView(I.u(x, y, rot), I.v(x, y, rot), 0);
    WK.R = WR; WK.ctx = c; WK.def = d; WK.hw = 32;
    WK.t = Math.max(0.02, d.thick || 0.05);
    WK.VH = d.VH;
    WK.lod = k >= 1 ? 2 : k >= 0.5 ? 1 : 0;
    WK.seed = hash32(U_hash(id)) | 0;
    WK.out = face(0, -1) > 0;
    WK.fwd = face(1, 0) > 0;
    WK.fO = L(0, -1); WK.fI = L(0, 1); WK.fB = L(1, 0); WK.fA = L(-1, 0);
    WK.endA = WK.endB = true;
    WK.k = k; WK.mat = WK.topMat = null;
    c.save();
    try { STYLES[d.style](WK); } finally { c.restore(); WK.R = WK.ctx = null; }
  }
  /** A wall of A style `style` (colour, trim, thickness in tiles, VH in zu); col: the piece's colour replaces `color` (or `trim`, colourTo: 'trim'). */
  function wall(id, style, color, trim, thick, VH, hz, opt) {
    opt = opt || {};
    CS[id] = {
      r: 0, hz, sym: false, vars: 0, classic: { kind: 'wall', style },
      draw(p, o, c) {
        const col = o.col || null, d = { style, thick, VH, color, trim };
        if (col && opt.colourTo === 'trim') d.trim = col;
        else if (col) { d.color = col; if (opt.trimOf) d.trim = X.shade(col, opt.trimOf); }
        paintWall(p, c, o, d, id);
      },
    };
  }
  wall('fence.timber', 'rail', '#8a5a2b', '#6b4420', 0.04, 1.75, 2.4);
  wall('fence.picket', 'picket', '#f2f2f2', '#c8c8c8', 0.04, 1.75, 2.4, { trimOf: 0.82 });
  wall('fence.chain', 'chain', '#9aa0a6', '#6a6f75', 0.02, 2.6, 3.2);
  wall('fence.lattice', 'lattice', '#f0ead8', '#b48c5a', 0.03, 2.6, 3.2);
  wall('fence.rope', 'rope', '#c8a46e', '#6b4420', 0.03, 1.6, 2.4);
  wall('fence.bamboo', 'bamboo', '#b4a050', '#6b5a28', 0.04, 3.8, 4.4);
  wall('hedge.low', 'hedge', '#2f6b2a', '#1f4f1c', 0.14, 2, 2.4);
  wall('hedge.tall', 'hedge', '#2f6b2a', '#1f4f1c', 0.14, 4.6, 5);
  wall('hedge.bloom', 'hedge', '#2f6b2a', '#ef6aa8', 0.14, 2.8, 3.2, { colourTo: 'trim' });
  wall('wall.brick', 'brick', '#a4462f', '#d8cfc4', 0.1, 2.6, 3);
  wall('wall.bricktall', 'brick', '#a4462f', '#d8cfc4', 0.1, 5, 5.4);
  wall('wall.stone', 'stone', '#9c968a', '#6f6a60', 0.12, 1.8, 2.2);
  wall('railing.iron', 'bars', '#262a30', '#c8a032', 0.03, 2.6, 3.2);
  wall('wall.glass', 'glass', '#a8d8f0', '#dfe6ea', 0.03, 3.6, 4);
  wall('wall.balustrade', 'balustrade', '#e6ddc8', '#b4ab96', 0.08, 2.6, 3);
  wall('pirate.palisade', 'bamboo', '#8a643a', '#5a4024', 0.06, 4.2, 4.8);
  wall('spooky.fence', 'spikes', '#1c1c1c', '#4b1f6b', 0.03, 3.6, 4.2);
  wall('star.fence', 'panel', '#c8ccd4', '#3cc4e8', 0.06, 2.6, 3, { colourTo: 'trim' });

  // The painters and helpers above, for 76-classic-themes.ui.js (the
  // classic art of the pieces A never had, drawn in A's manner).
  C.scenKit = {
    CS, obj, fixed, wall, STYLES, memo, blit, SW, SH, SAX, SAY,
    prism, pane, vpoly, lines, pline, dot, posts, layers, withEnds, sideF, WK, U,
    ipoly, faceIdx, rotN, SCEN, STATUE, basin, jet, waterEll, rock, plant, paintClumps, roundCanopy, flowerBed, blob, capsule,
    STONE, MARBLE, WOOD, WOOD_D, IRON, SOIL, WATER, BRONZE, c01, sOrder,
  };

  // ================================================== the park fence
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:861-890 (drawFence):
  // two wooden rails with a light top edge on three thin posts, pulled a
  // little inside the owned tile; far out (k < 0.5) a single dark line.
  // terrain.fence contract (71-render.ui.js R.fence): sprite(view, vd, dh)
  // is one edge on view side vd, anchored at the tile centre at the height
  // of the edge's first corner, its second corner dh zu higher.
  const VCU = [-0.5, 0.5, 0.5, -0.5], VCV = [-0.5, -0.5, 0.5, 0.5];
  const FENCE_H = 1.7;
  let fenceTabs = {};
  G.events.on('skinChanged', function () { fenceTabs = {}; });
  function fenceSprite(view, vd, dh) {
    const t = fenceTabs[view.k] || (fenceTabs[view.k] = []), j = vd * 64 + dh + 32;
    return t[j] || (t[j] = view.sprite('park.fence.a:' + vd + ':' + dh, function () {
      return { w: 76, h: 100, ax: 38, ay: 64, draw: function (c) { drawFence(c, vd, dh); } };
    }));
  }
  function drawFence(c, vd, dh) {
    const p = I.pen(c, 0), a = vd, b = (vd + 1) & 3, iu = -G.DX[vd] * 0.04, iv = -G.DY[vd] * 0.04;
    const u0 = VCU[a] + iu, v0 = VCV[a] + iv, u1 = VCU[b] + iu, v1 = VCV[b] + iv;
    const k = C.kOf(c), px = 1 / Math.max(1, k);
    c.lineCap = 'round';
    if (k < 0.5) {
      c.beginPath(); c.moveTo(p.sx(u0, v0), p.sy(u0, v0, 1)); c.lineTo(p.sx(u1, v1), p.sy(u1, v1, 1 + dh));
      c.strokeStyle = '#7a4e26'; c.lineWidth = 1 / k; c.stroke();
      return;
    }
    const post = '#5a3a1c', rail = '#a8743e', railHi = '#c89458';
    for (const rz of [0.75, 1.45]) {
      const x0 = p.sx(u0, v0), y0 = p.sy(u0, v0, rz), x1 = p.sx(u1, v1), y1 = p.sy(u1, v1, rz + dh);
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1);
      c.strokeStyle = rail; c.lineWidth = 1.6; c.stroke();
      c.beginPath(); c.moveTo(x0, y0 - 0.6); c.lineTo(x1, y1 - 0.6);
      c.strokeStyle = railHi; c.lineWidth = Math.max(0.6, px); c.stroke();
    }
    for (const t of [0.12, 0.5, 0.88]) {
      const u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t, x = p.sx(u, v), y = p.sy(u, v, dh * t);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - FENCE_H * 8);
      c.strokeStyle = post; c.lineWidth = 2; c.stroke();
    }
    c.lineCap = 'butt';
  }
  // (a fence of the Classic terrain track, when it brings one, wins)
  const sk = C.skin;
  if (!(sk.terrain && sk.terrain.fence && sk.terrain.fence.sprite)) {
    G.skins.register('classic', { terrain: { fence: { sprite: fenceSprite, height: FENCE_H } } });
  }

  // ================================================== land ownership
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:897-899
  // (ownerMark): A tints land for sale yellow and construction rights blue
  // (held rights fainter). The overlay colours live in 71-render.ui.js
  // (R.OWN_FILL, read when a terrain cell is painted, and by the legend of
  // the land window); they follow the classic skin while it is active and
  // are put back exactly on any other skin. The switch empties the terrain
  // cells before 'skinChanged', so they repaint with these colours.
  const R = G.render;
  const OWN_A = { 2: 'rgba(255,214,60,0.38)', 3: 'rgba(90,176,255,0.42)', 4: 'rgba(90,176,255,0.2)' };
  let ownSaved = null;
  function ownership(id) {
    const F = R && R.OWN_FILL;
    if (!F) return;
    if (id === 'classic' && !ownSaved) {
      ownSaved = { fill: {}, rim: R.OWN_RIM, faint: R.OWN_RIM_FAINT };
      for (const n in OWN_A) { ownSaved.fill[n] = F[n]; F[n] = OWN_A[n]; }
      R.OWN_RIM = 'rgba(60,140,230,0.9)';
      R.OWN_RIM_FAINT = 'rgba(60,140,230,0.5)';
    } else if (id !== 'classic' && ownSaved) {
      for (const n in ownSaved.fill) F[n] = ownSaved.fill[n];
      R.OWN_RIM = ownSaved.rim;
      R.OWN_RIM_FAINT = ownSaved.faint;
      ownSaved = null;
    }
  }
  G.events.on('skinChanged', function (id) { ownership(id); });
  if (G.skins.id() === 'classic') ownership('classic');

  G.skins.touch();
  C.scenery = { SIZE, memo, treeBuf, scenBuf, dryBuf, paintWall, fenceSprite, drawFence, OWN_A, TREE, SCEN, STYLES, MEMO };
})();
