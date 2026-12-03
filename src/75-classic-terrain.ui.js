// 75-classic-terrain.ui.js -- the ground of the Classic art skin. UI LAYER.
// Track K-CL-TERRAIN of docs/fusion/PLAN.md section 4.4 (a-terrain-tex,
// a-cliff-tex, a-water-anim, a-park-fence).
//
// What lives here: the `terrain` tables of skin 'classic' (G.classic.skin),
// the look of Lift Hill Tycoon (game A) painted into this game's terrain
// cells (71-render.ui.js):
//   * paintTile: every tile is one of A's textured terrain sprites, made per
//     pixel (grass blades, mown stripes and long grass from G.grass, sand
//     ripples, rock noise, the checkerboard, tufts, ice), lit per triangle
//     by A's fixed light, cached per (scale, surface, grass class, corner
//     offsets, diagonal, variant, owner tone) and blitted into the cell at
//     the L-px grid. Corners come from M.cornersInto and the diagonal from
//     M.splitDiag (this game's saddle rule, not A's). This game's relief
//     shading is off in classic: A's sprites carry their own light.
//   * cliff faces: A's face patterns (rocky earth, palisade, brick, ice,
//     plus a grey rock for this game's rock face) skewed onto each face and
//     anchored in map space, so they run on across tiles and cells.
//   * water: the bed shows through A's translucent blue (alpha by depth),
//     with foam along the shore and translucent walls; the movement is the
//     per-frame layer of 71-render (terrain.water.paint): A's two crossing
//     ripple trains and glints over 8 frames at 5 frames a second, as a
//     pattern that tiles the plane seamlessly.
//   * the park fence: A's two-rail wooden fence with three posts per edge
//     (a single line when zoomed far out).
//   * A's dark void behind the map and A's surface colours on the minimap
//     and in the terrain window's swatches.
// Every surface and cliff id of the game has a recipe (terrain.surfaces /
// terrain.edges entries carry `a`, the recipe); an id added later without a
// classic entry is painted from its flat colour with a generic noise.
//
// The water mask (mask mode of paintTile) is geometry only, so it is left to
// the flat painter: it shapes the tile exactly as this one does.
//
// Nothing here touches the sim. At load time the file only registers its
// tables; canvases are made on first use.
(function () {
  'use strict';
  const G = globalThis.G, M = G.map, X = G.gfx, U = G.util, R = G.render, C = G.classic;
  if (!C || !G.skins || !R) return;
  const DX = G.DX, DY = G.DY, STEP = G.C.LAND_STEP, SKIRT_Z = -5;

  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:16-24
  // ------------------------------------------------- A's fixed light
  const LU = -0.3, LV = 0.55, LZ = 0.78;
  const lraw = (u, v, z) => {
    const l = Math.hypot(u, v, z) || 1;
    return 0.38 + 0.66 * (0.5 + 0.5 * (u * LU + v * LV + z * LZ) / l);
  };
  const LTOP = lraw(0, 0, 1);
  const lightView = (u, v, z) => lraw(u, v, z) / LTOP;
  const FU = lightView(1, 0, 0), FV = lightView(0, 1, 0);   // +u face darker, +v face lighter
  const h2 = C.h2, vnoise = C.vnoise;

  // ------------------------------------------------------ recipes
  // Surface recipes: A's eight (0 grass, 1 sand, 2 dirt, 3 rock, 4 red
  // soil, 5 checker, 6 clumps, 7 ice) and three for this game's own (8
  // meadow, 9 snow, 10 any colour). SURF_RGB: base colour per recipe.
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:102-113
  const SURF_RGB = [
    [76, 150, 46], [222, 198, 128], [142, 102, 62], [138, 136, 128],
    [178, 86, 54], [226, 226, 218], [76, 150, 46], [214, 234, 244],
    [112, 156, 58], [234, 238, 244], [128, 128, 128],
  ];
  // the fused surface ids (10-map.js M.SURF) -> recipe
  const SURF_RECIPE = { 0: 0, 1: 8, 2: 1, 3: 2, 4: 3, 5: 9, 6: 4, 7: 5, 8: 6, 9: 7 };
  // Cliff patterns: A's four (0 rocky earth, 1 palisade, 2 brick, 3 ice)
  // and a grey rock (4, A's stones in grey), by fused edge id.
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:310
  const EDGE_RGB = [[140, 104, 72], [128, 86, 48], [168, 74, 52], [196, 222, 236], [122, 120, 114]];
  const EDGE_RECIPE = { 0: 0, 1: 4, 2: 2, 3: 1, 4: 3 };
  const hex3 = (c) => C.hex(c);

  let _r = 0, _g = 0, _b = 0;
  // Colour of one pixel of a terrain sprite: recipe rec over base colour
  // c, grass class gc, variant, sprite pixel (px, py), tile-local view
  // coordinates (u, v), noise cell size in device px.
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:122-177
  function surfColor(rec, c, gc, variant, px, py, u, v, cell) {
    const nx = Math.floor(px / cell), ny = Math.floor(py / cell);
    const n = h2(nx, ny, variant * 31 + rec * 7 + 1);
    let k = 1, r = c[0], g = c[1], b = c[2];
    switch (rec) {
      case 0: case 6: {
        if (gc === 0) { r = 88; g = 164; b = 54; }
        else if (gc === 2) { r = 66; g = 134; b = 40; }
        const blade = h2(nx, ny + 1, variant * 31 + 3);
        if (n < (gc === 2 ? 0.2 : 0.14)) k = 0.84;
        else if (n < (gc === 2 ? 0.3 : 0.24)) k = 1.1;
        if (blade < (gc === 2 ? 0.09 : gc === 1 ? 0.05 : 0.02)) k = 0.78;
        if (gc === 2 && n > 0.965) { r = 128; g = 172; b = 64; k = 1; }
        if (gc === 0) k *= (Math.floor(u * 4) & 1) ? 1.035 : 0.97;
        k *= 0.98 + variant * 0.012;
        if (rec === 6) {
          const cl = vnoise(u * 3.2 + variant * 7.1, v * 3.2 + variant * 3.3, 11);
          if (cl > 0.62) { r = 138; g = 100; b = 60; k = n < 0.3 ? 0.86 : 1; if (cl > 0.7 && n > 0.8) k = 1.12; }
        }
        break;
      }
      case 1:
        if (n < 0.16) k = 0.92; else if (n < 0.26) k = 1.05; else if (n > 0.985) k = 0.8;
        k *= 1 + 0.03 * Math.sin((u * 5 + v * 2) * 6.28 + variant);
        break;
      case 2: {
        const cl = vnoise(px / (cell * 3), py / (cell * 3), variant + 5);
        k = 0.9 + cl * 0.2;
        if (n < 0.18) k *= 0.84; else if (n < 0.26) k *= 1.12;
        break;
      }
      case 3: {
        const cl = vnoise(px / (cell * 4), py / (cell * 2.5), variant + 9);
        k = 0.88 + cl * 0.24;
        if (n < 0.1) k *= 0.72; else if (n < 0.24) k *= 1.1;
        break;
      }
      case 4:
        if (n < 0.2) k = 0.85; else if (n < 0.32) k = 1.1;
        k *= 0.94 + vnoise(px / (cell * 4), py / (cell * 3), variant + 13) * 0.12;
        break;
      case 5: {
        const chk = (Math.floor(u * 2) + Math.floor(v * 2)) & 1;
        if (chk) { r = 64; g = 66; b = 72; }
        // glazed tiles: a lit near edge and a shaded far edge per square, and wear specks
        const fu = u * 2 - Math.floor(u * 2), fv = v * 2 - Math.floor(v * 2);
        k = n < 0.16 ? 0.93 : n > 0.92 ? 1.05 : 1;
        if (fu < 0.06 || fv < 0.06) k = chk ? 1.18 : 1.03; else if (fu > 0.94 || fv > 0.94) k = chk ? 0.85 : 0.9;
        break;
      }
      case 7:
        if (n < 0.08) { r = 176; g = 206; b = 224; }
        else if (n < 0.2) k = 1.04;
        k *= 1 + 0.04 * Math.sin((u * 3 - v * 5) * 6.28 + variant);
        break;
      case 8: {
        // meadow: A's long grass gone yellow in patches, with wild flowers
        const cl = vnoise(u * 2.4 + variant * 5.3, v * 2.4 + variant * 2.9, 21);
        if (cl > 0.55) { r = 138; g = 160; b = 62; }
        const blade = h2(nx, ny + 1, variant * 31 + 5);
        if (n < 0.18) k = 0.84; else if (n < 0.28) k = 1.1;
        if (blade < 0.08) k = 0.78;
        const fl = h2(nx >> 1, ny >> 1, variant * 13 + 29);
        if (fl > 0.994) { const w = h2(nx >> 1, ny >> 1, 31); r = w < 0.5 ? 236 : 242; g = w < 0.5 ? 208 : 236; b = w < 0.5 ? 72 : 226; k = 1; }
        break;
      }
      case 9: {
        // snow: soft drifts, blue shadows and a sparkle here and there
        k = 0.95 + vnoise(px / (cell * 4), py / (cell * 3), variant + 17) * 0.07;
        if (n < 0.06) { r = 200; g = 214; b = 232; }
        else if (n > 0.992) { r = 255; g = 255; b = 255; k = 1; }
        break;
      }
      default: {
        // any other surface: its flat colour with A's earthy noise
        k = 0.9 + vnoise(px / (cell * 3), py / (cell * 3), variant + 23) * 0.16;
        if (n < 0.14) k *= 0.88; else if (n < 0.22) k *= 1.08;
      }
    }
    _r = r * k; _g = g * k; _b = b * k;
  }

  // ------------------------------------------------ terrain sprites
  // One sprite per (scale, surface id, grass class, corner offsets o[0..3]
  // in land steps above the base, diagonal, variant, owner tone): an image
  // whose (ax, ay) is the tile's top corner at the base height. The cache
  // is bounded by device pixels; the least recently used part goes first.
  const DIMS = [1, 0.95, 0.88];
  const tcache = new Map();
  const TBUDGET = 16e6;
  let tpx = 0, tclock = 0;
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:178-231
  function makeTerrain(scale, rec, rgb, gc, o, split, variant, dim) {
    const HW = 32 * scale, HH = 16 * scale, ST = 16 * scale;
    const w = Math.ceil(2 * HW) + 2, h = Math.ceil(2 * HH + 2 * ST) + 2;
    const ax = Math.ceil(HW) + 1, ay = Math.ceil(2 * ST) + 1;
    const P = [[ax, ay - o[0] * ST], [ax + HW, ay + HH - o[1] * ST], [ax, ay + 2 * HH - o[2] * ST], [ax - HW, ay + HH - o[3] * ST]];
    const Q = [[0, 0, o[0] * 2], [1, 0, o[1] * 2], [1, 1, o[2] * 2], [0, 1, o[3] * 2]];
    const tris = split === 0 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
    const c = X.makeCanvas(w, h);
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    const d32 = new Uint32Array(img.data.buffer);
    const cell = Math.max(1, Math.round(scale));
    const taken = new Uint8Array(w * h);
    for (const t of tris) {
      const A = P[t[0]], B = P[t[1]], Cc = P[t[2]];
      const area = (B[0] - A[0]) * (Cc[1] - A[1]) - (B[1] - A[1]) * (Cc[0] - A[0]);
      if (Math.abs(area) < 1e-6) continue;
      // face normal in view space (u, v in A's height units: 4 per tile) -> brightness
      const qa = Q[t[0]], qb = Q[t[1]], qc = Q[t[2]], S4 = 4;
      const e1 = [(qb[0] - qa[0]) * S4, (qb[1] - qa[1]) * S4, qb[2] - qa[2]];
      const e2 = [(qc[0] - qa[0]) * S4, (qc[1] - qa[1]) * S4, qc[2] - qa[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const lv = lightView(nx, ny, nz), f = (lv >= 1 ? 1 + (lv - 1) * 1.3 : 1 - (1 - lv) * 0.95) * DIMS[dim];
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], Cc[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(A[0], B[0], Cc[0])));
      const y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], Cc[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(A[1], B[1], Cc[1])));
      const inv = 1 / area;
      for (let py = y0; py <= y1; py++) {
        const cy = py + 0.5;
        for (let px = x0; px <= x1; px++) {
          const k = py * w + px;
          if (taken[k]) continue;
          const cx = px + 0.5;
          const l0 = ((B[0] - cx) * (Cc[1] - cy) - (B[1] - cy) * (Cc[0] - cx)) * inv;
          const l1 = ((Cc[0] - cx) * (A[1] - cy) - (Cc[1] - cy) * (A[0] - cx)) * inv;
          const l2 = 1 - l0 - l1;
          if (l0 < -1e-7 || l1 < -1e-7 || l2 < -1e-7) continue;
          taken[k] = 1;
          const uu = l0 * qa[0] + l1 * qb[0] + l2 * qc[0];
          const vv = l0 * qa[1] + l1 * qb[1] + l2 * qc[1];
          surfColor(rec, rgb, gc, variant, px, py, uu, vv, cell);
          const r = Math.min(255, _r * f) | 0, gg = Math.min(255, _g * f) | 0, b = Math.min(255, _b * f) | 0;
          d32[k] = ((255 << 24) | (b << 16) | (gg << 8) | r) >>> 0;
        }
      }
    }
    g.putImageData(img, 0, 0);
    return { c, ax, ay, w, h, used: 0 };
  }
  function evictTerrain() {
    const all = [];
    for (const m of tcache.values()) for (const [key, sp] of m) all.push([sp.used, m, key, sp.w * sp.h]);
    all.sort((a, b) => a[0] - b[0]);
    for (let j = 0; j < all.length && tpx > TBUDGET * 0.75; j++) {
      all[j][1].delete(all[j][2]);
      tpx -= all[j][3];
    }
  }
  function terrainSprite(scale, sid, rec, rgb, gc, o, split, variant, dim) {
    let m = tcache.get(scale);
    if (!m) { m = new Map(); tcache.set(scale, m); }
    const key = (((((sid * 3 + gc) * 81 + o[0] * 27 + o[1] * 9 + o[2] * 3 + o[3]) * 2 + split) * 4 + variant) * 3) + dim;
    let s = m.get(key);
    if (!s) {
      s = makeTerrain(scale, rec, rgb, gc, o, split, variant, dim);
      m.set(key, s);
      tpx += s.w * s.h;
      if (tpx > TBUDGET) { s.used = ++tclock; evictTerrain(); }
      // (canvases of its own: their bytes count against the sprite budget)
      G.sprites.reserve('classic.terrain', tpx * 4);
    }
    s.used = ++tclock;
    return s;
  }

  // ------------------------------------------------- cliff patterns
  // A pattern per (scale, edge id, side, map-edge cut): one wall plane of
  // two tiles' width and four of A's height units, repeated, set onto each
  // face with a skew and anchored on the wall plane at (u or v = 0, z = 0).
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:308-376
  const patCache = new Map();
  function makeFacePattern(ctx, scale, rec, base, side, border) {
    const w = Math.max(2, Math.round(64 * scale)), h = Math.max(2, Math.round(32 * scale));
    const c = X.makeCanvas(w, h);
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    const d = img.data;
    const f = (side === 0 ? FU : FV) * (border ? 0.78 : 1);
    const cell = Math.max(1, Math.round(scale));
    const rs = C.rng(77 + rec);
    const stones = [];
    for (let q = 0; q < 42; q++) stones.push([rs() * w, rs() * h, 0.87 + rs() * 0.22, rs() < 0.2]);
    const grey = rec === 4;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const nx = Math.floor(px / cell), ny = Math.floor(py / cell);
        const n = h2(nx, ny, rec * 13 + side + 40);
        let k = 1, r = base[0], gg = base[1], b = base[2];
        const yy = py / h;
        if (rec === 0 || rec === 4 || rec > 4) {   // rocky earth / grey rock: tiling Voronoi stones + strata line
          let d1 = 1e9, d2 = 1e9, id = 0;
          for (let q = 0; q < stones.length; q++) {
            let dx = Math.abs(px - stones[q][0]); if (dx > w / 2) dx = w - dx;
            let dy = Math.abs(py - stones[q][1]); if (dy > h / 2) dy = h - dy;
            const dd = dx * dx + dy * dy * 1.8;
            if (dd < d1) { d2 = d1; d1 = dd; id = q; } else if (dd < d2) d2 = dd;
          }
          const edge = Math.sqrt(d2) - Math.sqrt(d1);
          k = stones[id][2] * (0.93 + n * 0.12);
          if (edge < 1.1 * cell) k *= grey ? 0.68 : 0.74;
          else if (edge < 2 * cell && py < stones[id][1]) k *= grey ? 1.12 : 1.07;
          if (!grey && (yy % 0.5) < 0.035) k *= 0.8;
          if (stones[id][3]) { if (grey) { r = 146; gg = 142; b = 134; } else { r = 136; gg = 126; b = 112; } }
        } else if (rec === 1) {    // wooden palisade
          const pl = px % Math.max(2, Math.round(6 * scale));
          k = pl === 0 ? 0.62 : 0.94 + n * 0.12;
          if ((yy % 0.5) < 0.035) k *= 0.7;
        } else if (rec === 2) {    // brick
          const row = Math.floor(py / Math.max(2, h / 8));
          const bw = Math.max(3, Math.round(8 * scale));
          const off = (row & 1) ? bw >> 1 : 0;
          const mortarX = (px + off) % bw === 0;
          const mortarY = py % Math.max(2, Math.round(h / 8)) === 0;
          if (mortarX || mortarY) { r = 196; gg = 180; b = 160; }
          else k = 0.9 + n * 0.18;
        } else {                   // ice
          k = 0.94 + n * 0.1;
          if (n < 0.06) { r = 160; gg = 196; b = 222; }
          if ((yy % 0.5) < 0.04) k *= 1.05;
        }
        const i4 = (py * w + px) * 4;
        d[i4] = Math.min(255, r * k * f); d[i4 + 1] = Math.min(255, gg * k * f); d[i4 + 2] = Math.min(255, b * k * f); d[i4 + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return ctx.createPattern(c, 'repeat');
  }
  function facePattern(ctx, k, eid, side, border) {
    const key = k + '|' + eid + '|' + side + '|' + (border ? 1 : 0);
    let p = patCache.get(key);
    if (!p) {
      const ent = edgeEntry(eid);
      p = { pat: makeFacePattern(ctx, k, ent.a, ent.rgb, side, border), m: typeof DOMMatrix === 'function' ? new DOMMatrix() : null };
      patCache.set(key, p);
    }
    return p;
  }
  // One cliff face: top edge (x0, y0)-(x1, y1), bottoms b0 / b1 (L-px),
  // the pattern anchored at (ex, ey) on the wall plane; skew -0.5 for a
  // face along view v (right side), +0.5 along view u (left side).
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:794-808
  function drawFace(ctx, k, eid, side, border, x0, y0, x1, y1, b0, b1, ex, ey) {
    const p = facePattern(ctx, k, eid, side, border);
    if (p.m) {
      const m = p.m, inv = 1 / k;
      m.a = inv; m.b = (side === 0 ? -0.5 : 0.5) * inv; m.c = 0; m.d = inv; m.e = ex; m.f = ey;
      p.pat.setTransform(m);
    }
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1, b1); ctx.lineTo(x0, b0); ctx.closePath();
    ctx.fillStyle = p.pat;
    ctx.fill();
    // darker lip under the surface edge
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.strokeStyle = 'rgba(40,24,10,0.35)'; ctx.lineWidth = Math.max(0.8, 0.5 / k); ctx.stroke();
  }

  // --------------------------------------------- recipes by fused id
  const SK = G.skins;
  function surfEntry(id) {
    const st = SK.resolve('terrain.surfaces', id);
    if (st && st.a !== undefined && st.rgb) return st;
    // an id the classic tables do not know: its flat colour, the generic recipe
    let e = foreignSurf[id];
    if (!e) e = foreignSurf[id] = { a: 10, rgb: C.rgb((st && st.color) || '#808080') };
    return e;
  }
  function edgeEntry(id) {
    const st = SK.resolve('terrain.edges', id);
    if (st && st.a !== undefined && st.rgb) return st;
    let e = foreignEdge[id];
    if (!e) e = foreignEdge[id] = { a: 5, rgb: C.rgb((st && st.color) || '#8c6848') };
    return e;
  }
  const foreignSurf = {}, foreignEdge = {};

  // --------------------------------------------------- tile shape
  const cz = [0, 0, 0, 0], nz = [0, 0, 0, 0];
  /**
   * Shape of tile i seen in rotation rot, as A's sprite takes it: out.o =
   * view corners (top, right, bottom, left) in land steps above the base,
   * out.split = 0 when the tile folds along top-bottom, 1 along left-right
   * (this game's diagonal, M.splitDiag), out.base = the base height (zu).
   */
  function shapeOf(i, rot, out) {
    M.cornersInto(i, cz);
    const b = M.base[i], o = out.o;
    let flat = true;
    for (let c = 0; c < 4; c++) {
      let v = (cz[(rot + c) & 3] - b) / STEP;
      v = v < 0 ? 0 : v > 2 ? 2 : v | 0;
      o[c] = v;
      if (v) flat = false;
    }
    out.split = flat ? 0 : ((M.splitDiag(cz[0], cz[1], cz[2], cz[3]) === 0) !== ((rot & 1) === 1) ? 0 : 1);
    out.base = b;
    return out;
  }
  const shp = { o: [0, 0, 0, 0], split: 0, base: 0 };
  function grassOn() { return !!(G.grass && G.fusion && G.fusion.on('grass')); }
  /** Grass class of tile (x, y) for the sprite: the lawn's length class, or medium where grass does not grow. */
  function grassClass(i, x, y, sid) {
    if (sid !== M.SURF.GRASS) return 1;
    if (M.own[i] !== 1 || M.water[i] > M.base[i] || !grassOn()) return 1;
    return G.grass.cls(G.grass.length(x, y));
  }

  // ------------------------------------------------------- water
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:259-306, 810-859
  const WATER_A = [0.72, 0.79, 0.84, 0.87];
  const WALL = 'rgba(36,92,170,0.72)', FOAM = 'rgba(235,248,255,0.55)';
  const tpu = [0, 0, 0], tpv = [0, 0, 0], tpz = [0, 0, 0];
  const foam = [];
  // Where the edges of a surface triangle (vertices in view-local tile
  // coords 0..1) cross the water level: pairs of L-px points into foam.
  function shoreFoam(ax, ay, wz, u0, v0, z0, u1, v1, z1, u2, v2, z2) {
    tpu[0] = u0; tpv[0] = v0; tpz[0] = z0; tpu[1] = u1; tpv[1] = v1; tpz[1] = z1; tpu[2] = u2; tpv[2] = v2; tpz[2] = z2;
    let cross = 0;
    for (let j = 0; j < 3; j++) {
      const j2 = j === 2 ? 0 : j + 1, da = wz - tpz[j], db = wz - tpz[j2];
      if ((da > 0) !== (db > 0)) {
        const t = da / (da - db), u = tpu[j] + (tpu[j2] - tpu[j]) * t, v = tpv[j] + (tpv[j2] - tpv[j]) * t;
        foam.push(ax + (u - v) * 32, ay + (u + v) * 16 - wz * 8);
        cross++;
      }
    }
    if (cross & 1) foam.length -= 2;
  }
  // The still water of one tile: a diamond of A's water blue at the water
  // level, its alpha by depth, made pixel-exact (pixel centres inside) so
  // that tiles join without a seam; per (scale, depth). On a shore tile
  // (o: the view corners' land steps over the base, split, wl: the water
  // level over the base in zu) only the pixels over land below the level.
  const wsCache = new Map();
  function waterSprite(k, dep, o, split, wl) {
    const key = k + ':' + dep + (o ? ':' + o.join('') + split + ':' + wl : '');
    let s = wsCache.get(key);
    if (s) return s;
    const HW = 32 * k, HH = 16 * k;
    const w = Math.ceil(2 * HW) + 2, h = Math.ceil(2 * HH) + 2, ax = Math.ceil(HW) + 1, ay = 1;
    const c = X.makeCanvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    const a = Math.round(WATER_A[dep] * 255);
    const z0 = o ? o[0] * STEP : 0, z1 = o ? o[1] * STEP : 0, z2 = o ? o[2] * STEP : 0, z3 = o ? o[3] * STEP : 0;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const cx = px + 0.5 - ax, cy = py + 0.5 - ay;
        if (Math.abs(cx) / HW + Math.abs(cy - HH) / HH > 1.0000001) continue;
        if (o) {
          // the land under this point of the water plane (view-local u, v), on its triangle
          const u = (cx / HW + cy / HH) / 2, v = (cy / HH - cx / HW) / 2;
          let z;
          if (split === 0) z = u >= v ? z0 + (z1 - z0) * u + (z2 - z1) * v : z0 + (z2 - z3) * u + (z3 - z0) * v;
          else z = u + v <= 1 ? z0 + (z1 - z0) * u + (z3 - z0) * v : z2 + (z2 - z3) * (u - 1) + (z2 - z1) * (v - 1);
          if (z >= wl) continue;
        }
        const i4 = (py * w + px) * 4;
        d[i4] = 44; d[i4 + 1] = 100; d[i4 + 2] = 182; d[i4 + 3] = a;
      }
    }
    g.putImageData(img, 0, 0);
    s = { c, ax, ay, w, h };
    wsCache.set(key, s);
    return s;
  }
  function quadPath(ctx, x0, y0, x1, y1, x2, y2, x3, y3) {
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3);
    ctx.closePath();
  }
  // The moving layer: A's two ripple trains (light crests, dark troughs)
  // and glints, as light and dark over the water painted in the cells. One
  // canvas per (scale, frame), 256 x 128 L-px: both trains repeat within
  // it, so it tiles the plane without a seam.
  const ripCache = new Map();
  function rippleCanvas(k, f) {
    const key = k + ':' + f;
    let c = ripCache.get(key);
    if (c) return c;
    const w = Math.max(4, Math.round(256 * k)), h = Math.max(2, Math.round(128 * k));
    c = X.makeCanvas(w, h);
    const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    const period = 32 * k, cs = Math.max(1, Math.round(k)), TAU = Math.PI * 2;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const p1 = (px + 2 * py) / period + f / 8;
        const p2 = (px - 2 * py) / (period * 2 / 3) - f / 8;
        const wv = Math.sin(p1 * TAU) * 0.6 + Math.sin(p2 * TAU) * 0.4;
        let r, gg, b, a;
        if (wv > 0.82) { r = 96; gg = 156; b = 240; a = 0.42; }
        else if (wv < -0.85) { r = 18; gg = 46; b = 104; a = 0.22; }
        else if (wv > 0) { r = 96; gg = 156; b = 240; a = wv * 0.12; }
        else { r = 18; gg = 46; b = 104; a = -wv * 0.1; }
        const gx = Math.floor(px / cs), gy = Math.floor(py / cs);
        const sp = h2(gx >> 2, gy, f * 5 + 3);
        if (sp < 0.0045 && (gx & 3) < 3) { r = 214; gg = 236; b = 255; a = 0.85; }
        const i4 = (py * w + px) * 4;
        d[i4] = r; d[i4 + 1] = gg; d[i4 + 2] = b; d[i4 + 3] = a * 255;
      }
    }
    g.putImageData(img, 0, 0);
    ripCache.set(key, c);
    return c;
  }
  function paintRipples(ctx, o) {
    const c = rippleCanvas(o.k, o.frame), S = o.S;
    const pat = ctx.createPattern(c, 'repeat');
    // (device px, anchored at the L-px origin so that neighbouring cells join)
    ctx.setTransform(1, 0, 0, 1, -o.ci * S, -o.cj * S);
    ctx.fillStyle = pat;
    ctx.fillRect(o.ci * S, o.cj * S, S, S);
  }

  // ----------------------------------------------------- paintTile
  // the rights rim follows R.OWN_RIM / R.OWN_RIM_FAINT, which the classic
  // scenery file sets to A's blue while the skin is active
  const OWN_RIM = 'rgba(110,60,190,0.95)', OWN_RIM_FAINT = 'rgba(110,60,190,0.5)';
  /**
   * Paint the ground of one tile into a terrain cell (L-px; the cell's
   * transform is set): A's surface sprite, front cliff faces, water, grid
   * and the baked overlays. mm (the water mask) goes to the flat painter.
   */
  function paintTile(ctx, rot, x, y, opt, k, mm) {
    if (mm) return R.flatArt.terrain.paintTile(ctx, rot, x, y, opt, k, mm);
    const W = M.W, H = M.H, i = y * W + x;
    let tu, tv;
    if (rot === 0) { tu = x; tv = y; } else if (rot === 1) { tu = y; tv = -x - 1; }
    else if (rot === 2) { tu = -x - 1; tv = -y - 1; } else { tu = -y - 1; tv = x; }
    const ax = (tu - tv) * 32, ay = (tu + tv) * 16;
    shapeOf(i, rot, shp);
    M.cornersInto(i, cz);
    const zt = cz[rot], zr = cz[(rot + 1) & 3], zb = cz[(rot + 2) & 3], zl = cz[(rot + 3) & 3];
    const Ty = ay - zt * 8, Ry = ay + 16 - zr * 8, By = ay + 32 - zb * 8, Ly = ay + 16 - zl * 8;
    const own = M.own[i], sid = M.surf[i], se = surfEntry(sid);
    // ---- the surface sprite
    const spr = terrainSprite(k, sid, se.a, se.rgb, grassClass(i, x, y, sid), shp.o, shp.split,
      (h2(x, y, 77) * 4) | 0, own === 1 ? 0 : own === 4 ? 1 : 2);
    ctx.drawImage(spr.c, ax - spr.ax / k, ay - shp.base * 8 - spr.ay / k, spr.w / k, spr.h / k);
    // ---- front faces (view E = right, view S = left); on the map edge the cut through the ground
    const eid = M.edge[i];
    let d = (rot + 1) & 3, nx = x + DX[d], ny = y + DY[d], nR, nB, nwE, nB2, nL, nwS, border;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
      const ni = ny * W + nx; M.cornersInto(ni, nz);
      nR = nz[rot]; nB = nz[(rot + 3) & 3]; nwE = M.water[ni]; border = false;
    } else { nR = nB = SKIRT_Z; nwE = -1; border = true; }
    if (zr > nR || zb > nB) {
      drawFace(ctx, k, border ? 0 : eid, 0, border, ax + 32, Ry, ax, By,
        ay + 16 - (nR < zr ? nR : zr) * 8, ay + 32 - (nB < zb ? nB : zb) * 8, (tu + 1) * 32, (tu + 1) * 16);
    }
    d = (rot + 2) & 3; nx = x + DX[d]; ny = y + DY[d];
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
      const ni = ny * W + nx; M.cornersInto(ni, nz);
      nB2 = nz[(rot + 1) & 3]; nL = nz[rot]; nwS = M.water[ni]; border = false;
    } else { nB2 = nL = SKIRT_Z; nwS = -1; border = true; }
    if (zb > nB2 || zl > nL) {
      drawFace(ctx, k, border ? 0 : eid, 1, border, ax, By, ax - 32, Ly,
        ay + 32 - (nB2 < zb ? nB2 : zb) * 8, ay + 16 - (nL < zl ? nL : zl) * 8, -(tv + 1) * 32, (tv + 1) * 16);
    }
    // ---- grid (the view option only: A's land has no lines)
    if (opt.grid) {
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = Math.max(0.8, 1 / k);
      ctx.beginPath();
      ctx.moveTo(ax - 32, Ly); ctx.lineTo(ax, Ty); ctx.lineTo(ax + 32, Ry);
      if (nwE < 0 || zr > nR || zb > nB) ctx.lineTo(ax, By);
      if (nwS < 0 || zb > nB2 || zl > nL) { ctx.moveTo(ax, By); ctx.lineTo(ax - 32, Ly); }
      ctx.stroke();
    }
    // ---- water: the bed through A's translucent blue, foam on the shore, walls where it is open
    const wz = M.water[i];
    if (wz > M.base[i]) {
      const dep = Math.min(3, (wz - M.base[i]) >> 1), Wy = ay - wz * 8;
      const ws = waterSprite(k, dep), wx = ax - ws.ax / k, wy = Wy - ws.ay / k;
      foam.length = 0;
      if (zt < wz && zr < wz && zb < wz && zl < wz) {
        ctx.drawImage(ws.c, wx, wy, ws.w / k, ws.h / k);
      } else {
        // the shore: the part of the tile below the water line, made pixel-exact as well
        if (shp.split === 0) {
          shoreFoam(ax, ay, wz, 0, 0, zt, 1, 0, zr, 1, 1, zb);
          shoreFoam(ax, ay, wz, 0, 0, zt, 1, 1, zb, 0, 1, zl);
        } else {
          shoreFoam(ax, ay, wz, 0, 0, zt, 1, 0, zr, 0, 1, zl);
          shoreFoam(ax, ay, wz, 1, 0, zr, 1, 1, zb, 0, 1, zl);
        }
        const ss = waterSprite(k, dep, shp.o, shp.split, wz - shp.base);
        ctx.drawImage(ss.c, wx, wy, ss.w / k, ss.h / k);
      }
      if ((zr < wz || zb < wz) && nwE < wz && (nR < wz || nB < wz)) {
        quadPath(ctx, ax + 32, Wy + 16, ax, Wy + 32, ax, ay + 32 - (zb < wz ? zb : wz) * 8, ax + 32, ay + 16 - (zr < wz ? zr : wz) * 8);
        ctx.fillStyle = WALL; ctx.fill();
      }
      if ((zb < wz || zl < wz) && nwS < wz && (nB2 < wz || nL < wz)) {
        quadPath(ctx, ax, Wy + 32, ax - 32, Wy + 16, ax - 32, ay + 16 - (zl < wz ? zl : wz) * 8, ax, ay + 32 - (zb < wz ? zb : wz) * 8);
        ctx.fillStyle = WALL; ctx.fill();
      }
      if (foam.length >= 4) {
        ctx.beginPath();
        for (let j = 0; j + 3 < foam.length; j += 4) { ctx.moveTo(foam[j], foam[j + 1]); ctx.lineTo(foam[j + 2], foam[j + 3]); }
        ctx.strokeStyle = FOAM; ctx.lineWidth = Math.max(1.2, 0.6 / k);
        ctx.stroke();
      }
    }
    // ---- overlays baked into the terrain (the same as the flat painter's)
    if (opt.ownership && own !== 1) {
      quadPath(ctx, ax, Ty, ax + 32, Ry, ax, By, ax - 32, Ly);
      ctx.fillStyle = R.OWN_FILL[own] || R.OWN_FILL[0];
      ctx.fill();
      if (own === 4) {
        ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5; ctx.strokeStyle = R.OWN_RIM || OWN_RIM;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (own === 4 && !opt.ownership) rightsRim(ctx, x, y, rot, ax, Ty, Ry, By, Ly);
    if (opt.heightMarks && k >= 0.5) {
      ctx.fillStyle = 'rgba(20,30,40,0.7)';
      ctx.font = '9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(M.base[i] / 2), ax, (Ty + By) / 2 + 3);
    }
  }
  // Construction rights held, seen without the overlay: a faint dashed line
  // along the outer edges of the rights land (as the flat painter draws it).
  function rightsRim(ctx, x, y, rot, ax, Ty, Ry, By, Ly) {
    const cym = (Ty + By) / 2, f = 0.12;
    const vx = [ax, ax + 32 * (1 - f), ax, ax - 32 * (1 - f)];
    const vy = [Ty + (cym - Ty) * f, Ry + (cym - Ry) * f, By + (cym - By) * f, Ly + (cym - Ly) * f];
    let any = false;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= M.W || ny >= M.H || M.inParkI(ny * M.W + nx)) continue;
      const a = (d - rot) & 3, b = (d + 1 - rot) & 3;
      if (!any) { ctx.beginPath(); any = true; }
      ctx.moveTo(vx[a], vy[a]); ctx.lineTo(vx[b], vy[b]);
    }
    if (!any) return;
    ctx.save();
    ctx.setLineDash([5, 4]); ctx.lineWidth = 1.3; ctx.strokeStyle = R.OWN_RIM_FAINT || OWN_RIM_FAINT;
    ctx.stroke();
    ctx.restore();
  }

  // --------------------------------------------------------- fence
  // A's park fence: two rails and three posts per edge, pulled a little
  // into the owned tile; a thin line when zoomed far out. The sprite
  // contract of R.fence: view side vd, the edge's second corner dh zu above
  // its first, anchored at the tile centre at the first corner's height.
  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:861-895
  const VCU = [-0.5, 0.5, 0.5, -0.5], VCV = [-0.5, -0.5, 0.5, 0.5];
  const FENCE_H = 1.7;
  let fenceTabs = {};
  function fenceSprite(view, vd, dh) {
    const lo = view.zoom < 0.5 ? 1 : 0;
    const t = fenceTabs[view.k] || (fenceTabs[view.k] = []), j = lo * 4096 + vd * 64 + dh + 32;
    return t[j] || (t[j] = view.sprite('park.fence:' + (lo ? 'l' : '') + vd + ':' + dh, function () {
      return fenceSpec(vd, dh, lo, view.zoom);
    }));
  }
  function fenceSpec(vd, dh, lo, zoom) {
    return { w: 76, h: 112, ax: 38, ay: 72, draw(c) {
      const a = vd, b = (vd + 1) & 3, iu = -DX[vd] * 0.04, iv = -DY[vd] * 0.04;
      const ua = VCU[a] + iu, va = VCV[a] + iv, ub = VCU[b] + iu, vb = VCV[b] + iv;
      const px = (u, v) => (u - v) * 32, py = (u, v, z) => (u + v) * 16 - z * 8;
      c.lineCap = 'round';
      if (lo) {
        c.beginPath(); c.moveTo(px(ua, va), py(ua, va, 1)); c.lineTo(px(ub, vb), py(ub, vb, dh + 1));
        c.strokeStyle = '#7a4e26'; c.lineWidth = 1 / zoom; c.stroke();
        return;
      }
      for (const rz of [0.75, 1.45]) {
        const x0 = px(ua, va), y0 = py(ua, va, rz), x1 = px(ub, vb), y1 = py(ub, vb, dh + rz);
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1);
        c.strokeStyle = '#a8743e'; c.lineWidth = 1.6; c.stroke();
        c.beginPath(); c.moveTo(x0, y0 - 0.6); c.lineTo(x1, y1 - 0.6);
        c.strokeStyle = '#c89458'; c.lineWidth = 0.6; c.stroke();
      }
      c.lineCap = 'butt';
      for (const t of [0.12, 0.5, 0.88]) {
        const u = ua + (ub - ua) * t, v = va + (vb - va) * t, z = dh * t;
        c.beginPath(); c.moveTo(px(u, v), py(u, v, z)); c.lineTo(px(u, v), py(u, v, z + FENCE_H));
        c.strokeStyle = '#5a3a1c'; c.lineWidth = 2; c.stroke();
      }
    } };
  }

  // ------------------------------------------------------ the tables
  const surfaces = {}, edges = {}, mini = [];
  for (const id in SURF_RECIPE) {
    const a = SURF_RECIPE[id], rgb = SURF_RGB[a];
    // (the swatch colour: the checkerboard shows its light squares, grass its medium length)
    surfaces[id] = { color: hex3(rgb), a: a, rgb: rgb };
    mini[+id] = rgb.slice();
  }
  for (const id in EDGE_RECIPE) {
    const a = EDGE_RECIPE[id];
    edges[id] = { color: hex3(EDGE_RGB[a]), a: a, rgb: EDGE_RGB[a] };
  }
  const water = {
    animated: true, frames: 8, periodMs: 1600, alpha: 1, paint: paintRipples,
    cols: ['#3c6eb4', '#33609f', '#2c548c'],
  };
  const fence = { height: FENCE_H, sprite: fenceSprite };
  G.skins.register('classic', {
    terrain: {
      paintTile: paintTile, surfaces: surfaces, edges: edges, water: water, fence: fence,
      background: { top: '#0d1016', bottom: '#151b24' }, relief: false, skirt: hex3(EDGE_RGB[0]),
    },
    minimap: { surf: mini },
  });

  // The caches are the classic skin's own (keyed by nothing another skin
  // changes), so they stay over a switch to another skin and back: dropped
  // at once, the hundreds of small canvases of the terrain sprites made the
  // garbage collector pause for 50 to 70 ms a few hundred ms after the
  // switch. Their pixels still count against the sprite budget, and the
  // terrain cache keeps to its own bound (TBUDGET).
  G.events.on('skinChanged', function () { fenceTabs = {}; });

  C.terrain = {
    SURF_RECIPE, EDGE_RECIPE, SURF_RGB, EDGE_RGB, shapeOf, surfColor: function (rec, rgb, gc, variant, px, py, u, v, cell) {
      surfColor(rec, rgb, gc, variant, px, py, u, v, cell);
      return [_r, _g, _b];
    },
    surfEntry, edgeEntry,
    /** {sprites, px} held by the terrain sprite cache. */
    stats: function () { let n = 0; for (const m of tcache.values()) n += m.size; return { sprites: n, px: tpx }; },
  };
})();
