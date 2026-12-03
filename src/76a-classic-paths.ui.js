// 76a-classic-paths.ui.js -- footpaths and queue lines of the Classic art
// skin. UI LAYER. Track K-SKIN-QA of docs/fusion/PLAN.md section 4 (wave
// 4C): the classic skin drew paths through the pixelise finish of the flat
// art (smooth grey slabs, chunky railings); here they get Lift Hill Tycoon's
// (game A) own path tops: a per-pixel texture per style (tarmac grain, crazy
// paving, packed dirt, planks, slabs, brick, painted queue lanes) under A's
// fixed light, raised kerbs along the edges that lead nowhere and posts at
// the corners a junction leaves open, outlined like A's sprites, and A's
// thin railings on queue lines and raised paths.
//
// Table 'path' of skin 'classic' (72-skins.ui.js), the flat builders'
// contract (32-paths.ui.js):
//   tile(def, e, co, raised)      a level tile; e: linked view edges (bit d,
//                                 d = 0 N 1 E 2 S 3 W in view space), co: view
//                                 corners with a notch (0 NW 1 NE 2 SE 3 SW)
//   slope(def, vs, ends, raised)  a tile rising toward view direction vs;
//                                 ends: bit 0 low end linked, bit 1 high end
//   railing(def, e, vs, raised)   the railings on the camera side (vs -1: level)
// Items, litter, the cutting colours and the posts under raised paths are
// 76a-classic-items.ui.js; the pit and tunnel-mouth drawers stay the flat
// ones (in the classic cutting colours).
//
// A paints a tile in view space (u along view +x, v along view +y) at the
// screen scale; so does this: draw(c) rasterises at the sprite's device
// scale (pixels of the texture are whole device pixels, A's cells of
// round(scale) px), with the tile's middle at the sprite's anchor.
// Builders are pure; nothing here touches the sim.
(function () {
  'use strict';
  const G = globalThis.G, C = G.classic, I = G.iso;
  if (!C || !G.skins || !I) return;

  // Adapted from Lift Hill Tycoon (MIT), src/10_paths.js:15-33
  // A's styles, by the fused style each stands in for (A's colours; the
  // fused ids A never had take the fused colours with the nearest texture).
  const A_STYLE = {
    tarmac: { base: [112, 113, 110], kerb: [172, 170, 162], tex: 'tarmac', rail: '#8a9098', sup: '#a8a296', seed: 17 },
    paving: { base: [190, 186, 176], kerb: [132, 128, 120], tex: 'slabs', rail: '#8a9098', sup: '#a8a296', seed: 95 },
    gravel: { base: [156, 114, 70], kerb: [104, 110, 52], tex: 'dirt', kerbH: 0.16, rail: '#7a5230', sup: '#7a5a38', seed: 69 },
    brick: { base: [170, 82, 58], kerb: [150, 140, 126], tex: 'brick', rail: '#6a6258', sup: '#9e8e7e', seed: 108 },
    boardwalk: { base: [176, 128, 76], kerb: [112, 76, 42], tex: 'wood', rail: '#7a5230', sup: '#6a4424', seed: 82 },
    queueBlue: { base: [104, 120, 152], kerb: [166, 174, 194], tex: 'queue', rail: '#2f63d6', sup: '#a8a296', seed: 121 },
    queueRed: { base: [150, 98, 94], kerb: [194, 164, 158], tex: 'queue', rail: '#d23a2a', sup: '#a8a296', seed: 134 },
    queueGold: { base: [150, 138, 88], kerb: [200, 190, 142], tex: 'queue', rail: '#e8bc1c', sup: '#a8a296', seed: 147 },
    queueGreen: { base: [90, 130, 94], kerb: [160, 186, 160], tex: 'queue', rail: '#2e9e3e', sup: '#a8a296', seed: 160 },
  };
  const BY_PATTERN = { plain: 'tarmac', slabs: 'slabs', dots: 'dirt', bricks: 'brick', planks: 'wood', checks: 'checks', queue: 'queue' };
  const rgbOf = (hex) => { const v = parseInt(String(hex).slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  const styles = new Map();
  function styleOf(def) {
    let s = styles.get(def);
    if (s) return s;
    const a = A_STYLE[def.id];
    if (a) s = Object.assign({}, a);
    else {
      // a style A never had: its own colours, A's texture for its pattern
      let h = 0;
      for (let i = 0; i < def.id.length; i++) h = (h * 31 + def.id.charCodeAt(i)) | 0;
      s = { base: rgbOf(def.col), kerb: rgbOf(def.kerb), tex: BY_PATTERN[def.pattern] || 'tarmac', rail: def.kind === 'queue' ? def.kerb : '#8a9098', sup: '#a8a296', seed: 200 + (h & 255) };
      if (def.pattern === 'checks') s.kerb = s.kerb.map((v) => Math.min(255, v + 40));
    }
    styles.set(def, s);
    return s;
  }

  // Adapted from Lift Hill Tycoon (MIT), src/10_paths.js:1040-1132
  // ---------------------------------------------------------- texture
  const LTOP = 0.38 + 0.66 * (0.5 + 0.5 * 0.78);
  const lightV = (u, v, z) => { const l = Math.hypot(u, v, z) || 1; return (0.38 + 0.66 * (0.5 + 0.5 * (u * -0.3 + v * 0.55 + z * 0.78) / l)) / LTOP; };
  const lit = (f) => (f >= 1 ? 1 + (f - 1) * 1.3 : 1 - (1 - f) * 0.95);
  const FU = lightV(1, 0, 0), FV = lightV(0, 1, 0);
  function h2(x, y, s) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = h2(xi, yi, s), b = h2(xi + 1, yi, s), c = h2(xi, yi + 1, s), d = h2(xi + 1, yi + 1, s);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  let _r = 0, _g = 0, _b = 0;
  function texel(sty, u, v, px, py, scale, alongU) {
    const b = sty.base;
    let r = b[0], g = b[1], bl = b[2], k = 1;
    const cell = Math.max(1, Math.round(scale));
    const n = h2(Math.floor(px / cell), Math.floor(py / cell), sty.seed);
    const jw = Math.max(0.028, 0.75 / (16 * scale));      // joint width (tile units), >= ~1 px
    switch (sty.tex) {
      case 'tarmac': case 'queue': {
        k = 0.95 + n * 0.09;
        if (n > 0.965) k = 1.14; else if (n < 0.035) k = 0.8;
        k *= 0.97 + vnoise(u * 5, v * 5, sty.seed) * 0.06;
        if (sty.tex === 'queue') {   // faint painted lane stripes across the tile
          const s = ((alongU ? u : v) * 4) % 1;
          if (s < 0.1) k *= 1.08;
        }
        break;
      }
      case 'dirt': {
        const bn = vnoise(u * 4.5 + 3, v * 4.5 + 7, sty.seed);
        k = 0.86 + bn * 0.26;
        if (n > 0.94) { r = 196; g = 172; bl = 128; k = 1; }
        else if (n < 0.06) k *= 0.8;
        else if (n < 0.14) k *= 1.08;
        break;
      }
      case 'wood': {
        const a = alongU ? u : v, w = alongU ? v : u;
        const pi = Math.floor(a * 7), pf = a * 7 - pi;
        const pk = h2(pi, 3, sty.seed);
        k = 0.9 + pk * 0.18;
        k *= 0.95 + vnoise(w * 16, pi * 3.1, sty.seed + 1) * 0.1;
        if (pf < 0.16 || pf > 0.94) k *= 0.62;                   // plank gaps
        else if (pf < 0.26) k *= 1.08;                          // lit plank edge
        if ((Math.abs(w - 0.16) < 0.035 || Math.abs(w - 0.84) < 0.035) && Math.abs(pf - 0.55) < 0.12) k *= 0.6;   // nails
        break;
      }
      case 'slabs': case 'checks': {
        const m = sty.tex === 'checks' ? 4 : 3;
        const iu = Math.floor(u * m), iv = Math.floor(v * m), fu = u * m - iu, fv = v * m - iv;
        if (fu < jw * m || fv < jw * m) { k = 0.74; }
        else {
          k = 0.94 + h2(iu, iv, sty.seed) * 0.1 + (n - 0.5) * 0.05;
          // (the fused mosaic: tiles of two tones in a chequer)
          if (m === 4 && ((iu + iv) & 1)) k *= 1.16;
          if (fu < jw * 2 * m || fv < jw * 2 * m) k *= 1.05;
        }
        break;
      }
      case 'brick': {
        const rows = 8, len = 4;
        const row = Math.floor(v * rows), fv = v * rows - row;
        const uu = u * len + (row & 1 ? 0.5 : 0), col = Math.floor(uu), fu = uu - col;
        if (fv < jw * rows || fu < jw * len * 0.7) { r = 196; g = 184; bl = 168; k = 0.92 + n * 0.08; }
        else k = 0.88 + h2(col, row, sty.seed) * 0.2 + (n - 0.5) * 0.06;
        break;
      }
    }
    _r = r * k; _g = g * k; _b = bl * k;
  }

  // Adapted from Lift Hill Tycoon (MIT), src/10_paths.js:1133-1230
  // ------------------------------------------------------------ the top
  // One tile top into d32 (w x h device px; the tile's middle at ox, oy):
  // vm linked edges in A's bits (1 +u, 2 +v, 4 u = 0, 8 v = 0), vp the corner
  // posts (1 u0v0, 2 u1v0, 4 u1v1, 8 u0v1), sc the slope (0 level, 1 rising
  // along +u, 2 along +v, 3 falling along +u, 4 falling along +v).
  const KERB_W = 0.09;
  function paintTop(d32, cls, w, h, ox, oy, sty, vm, vp, sc, scale) {
    const HW = 32 * scale, HH = 16 * scale, HU = 8 * scale;
    const kh = sty.kerbH != null ? sty.kerbH : 0.3;
    let a0 = 0, au = 0, av = 0;
    if (sc === 1) au = 2; else if (sc === 2) av = 2; else if (sc === 3) { a0 = 2; au = -2; } else if (sc === 4) { a0 = 2; av = -2; }
    const A = HH - au * HU, B = HH - av * HU, AB = A + B;
    const K = KERB_W, bx = [];
    if (!(vm & 1)) bx.push([1 - K, 1, 0, 1]);
    if (!(vm & 2)) bx.push([0, 1, 1 - K, 1]);
    if (!(vm & 4)) bx.push([0, K, 0, 1]);
    if (!(vm & 8)) bx.push([0, 1, 0, K]);
    if (vp & 1) bx.push([0, K, 0, K]);
    if (vp & 2) bx.push([1 - K, 1, 0, K]);
    if (vp & 4) bx.push([1 - K, 1, 1 - K, 1]);
    if (vp & 8) bx.push([0, K, 1 - K, 1]);
    const alongU = sc ? ((sc - 1) & 1) === 0 : !((vm & 10) && !(vm & 5));
    const fTop = lit(lightV(-au / 4, -av / 4, 1));
    const kr = sty.kerb;
    const cell = Math.max(1, Math.round(scale));
    for (let py = 0; py < h; py++) {
      // (A's origin is the tile's top corner, 16 L-px above its middle)
      const Y = py + 0.5 - oy + HH;
      for (let px = 0; px < w; px++) {
        const X = px + 0.5 - ox, xw = X / HW;
        let best = -1e9, cl = 0, bu = 0, bv = 0;
        let v = (Y + a0 * HU - A * xw) / AB, u = v + xw;
        if (u >= 0 && u < 1 && v >= 0 && v < 1) { best = u + v; cl = 1; bu = u; bv = v; }
        if (bx.length) {
          v = (Y + (a0 + kh) * HU - A * xw) / AB; u = v + xw;
          if (u >= 0 && u < 1 && v >= 0 && v < 1 && u + v > best) {
            for (let j = 0; j < bx.length; j++) {
              const b = bx[j];
              if (u >= b[0] && u <= b[1] && v >= b[2] && v <= b[3]) { best = u + v; cl = 2; bu = u; bv = v; break; }
            }
          }
          for (let j = 0; j < bx.length; j++) {
            const b = bx[j];
            let uu = b[1], vv = uu - xw;
            if (vv >= b[2] && vv <= b[3] && vv >= 0 && vv <= 1 && uu + vv > best) {
              const z = ((uu + vv) * HH - Y) / HU, zb = a0 + au * uu + av * vv;
              if (z >= zb && z <= zb + kh) { best = uu + vv; cl = 3; bu = uu; bv = vv; }
            }
            vv = b[3]; uu = vv + xw;
            if (uu >= b[0] && uu <= b[1] && uu >= 0 && uu <= 1 && uu + vv > best) {
              const z = ((uu + vv) * HH - Y) / HU, zb = a0 + au * uu + av * vv;
              if (z >= zb && z <= zb + kh) { best = uu + vv; cl = 4; bu = uu; bv = vv; }
            }
          }
        }
        if (!cl) continue;
        const k = py * w + px;
        cls[k] = cl;
        let r, gg, b;
        if (cl === 1) {
          texel(sty, bu, bv, px, py, scale, alongU);
          r = _r * fTop; gg = _g * fTop; b = _b * fTop;
        } else {
          const n = h2(Math.floor(px / cell), Math.floor(py / cell), sty.seed + 5);
          let f = (cl === 2 ? fTop * 1.06 : cl === 3 ? FU : FV) * (0.95 + n * 0.1);
          if (sty.tex === 'wood') f *= 0.92 + vnoise(bu * 18, bv * 18, 9) * 0.16;
          if (sty.tex === 'dirt' && cl === 2 && n > 0.7) f *= 1.18;
          r = kr[0] * f; gg = kr[1] * f; b = kr[2] * f;
        }
        d32[k] = (255 << 24) | (Math.min(255, b) << 16) | (Math.min(255, gg) << 8) | Math.min(255, r);
      }
    }
    // crisp edges: dark outline around kerbs, soft shadow at their foot
    const out = new Uint32Array(d32);
    const dark = (v, f) => {
      const r = (v & 255) * f, gg = ((v >>> 8) & 255) * f, b = ((v >>> 16) & 255) * f;
      return (255 << 24) | (b << 16) | (gg << 8) | r;
    };
    for (let py = 1; py < h - 1; py++) {
      for (let px = 1; px < w - 1; px++) {
        const k = py * w + px, cl = cls[k];
        if (!cl) continue;
        const n0 = cls[k - 1], n1 = cls[k + 1], n2 = cls[k - w], n3 = cls[k + w];
        if (cl >= 2) {
          if (!n0 || !n1 || !n2 || !n3) out[k] = dark(d32[k], 0.62);
          else if (cl === 2 && (n3 === 1 || n0 === 1 || n1 === 1)) out[k] = dark(d32[k], 0.86);
        } else if (n2 >= 2 || n0 >= 3 || n1 >= 3) out[k] = dark(d32[k], 0.84);
      }
    }
    d32.set(out);
  }

  // ------------------------------------------------------------ sprites
  // B's view edge d -> A's link bit; B's corner order is A's post order.
  const EDGE_BIT = [8, 1, 2, 4];
  const vmOf = (e) => { let m = 0; for (let d = 0; d < 4; d++) if ((e >> d) & 1) m |= EDGE_BIT[d]; return m; };
  // B's rise direction vs -> A's slope code
  const SC_OF = [4, 1, 2, 3];
  const SLAB = 0.6, RAIL_H = 1.35;
  // the box of every path sprite, L-px: the tile's middle at the anchor, room
  // above for a slope (2 zu), a kerb and a railing, below for a raised slab
  const BOX = { w: 70, h: 74, ax: 35, ay: 50 };
  let scratch = null;
  function topInto(c, sty, vm, vp, sc) {
    const k = C.kOf(c), W = Math.ceil(BOX.w * k), H = Math.ceil(BOX.h * k), ox = Math.round(BOX.ax * k), oy = Math.round(BOX.ay * k);
    const img = new ImageData(W, H), d32 = new Uint32Array(img.data.buffer), cls = new Uint8Array(W * H);
    paintTop(d32, cls, W, H, ox, oy, sty, vm, vp, sc, k);
    if (!scratch) scratch = G.gfx.makeCanvas(W, H);
    if (scratch.width < W || scratch.height < H) { scratch.width = Math.max(scratch.width, W); scratch.height = Math.max(scratch.height, H); }
    const g = scratch.getContext('2d');
    g.clearRect(0, 0, scratch.width, scratch.height);
    g.putImageData(img, 0, 0);
    c.save();
    // (rasterised at the sprite's own scale: one texture pixel per device pixel)
    c.imageSmoothingEnabled = false;
    c.drawImage(scratch, 0, 0, W, H, -ox / k, -oy / k, W / k, H / k);
    c.restore();
  }
  // Adapted from Lift Hill Tycoon (MIT), src/10_paths.js:1318-1350
  // A's railing along view edge d (thin posts and two rails, a light top
  // line), inside the edge; zf: surface height at a point of the tile.
  function railing(p, d, zf, color) {
    const c = p.ctx;
    // the edge's ends (B view space, the tile from -0.5 to 0.5), 0.07 inside
    const ends = [[-0.5, -0.5, 0.5, -0.5], [0.5, -0.5, 0.5, 0.5], [0.5, 0.5, -0.5, 0.5], [-0.5, 0.5, -0.5, -0.5]][d];
    const ix = [0, -0.07, 0, 0.07][d], iy = [0.07, 0, -0.07, 0][d];
    const xa = ends[0] + ix, ya = ends[1] + iy, xb = ends[2] + ix, yb = ends[3] + iy;
    const pt = (t, dz) => { const x = xa + (xb - xa) * t, y = ya + (yb - ya) * t; return [p.sx(x, y), p.sy(x, y, zf(x, y) + dz)]; };
    c.lineCap = 'round';
    c.beginPath();
    for (const t of [0.07, 0.5, 0.93]) { const q0 = pt(t, 0), q1 = pt(t, RAIL_H); c.moveTo(q0[0], q0[1]); c.lineTo(q1[0], q1[1]); }
    c.strokeStyle = G.gfx.shade(color, 0.62); c.lineWidth = 1.9; c.stroke();
    c.beginPath();
    for (const dz of [0.72, RAIL_H]) { const q0 = pt(0.07, dz), q1 = pt(0.93, dz); c.moveTo(q0[0], q0[1]); c.lineTo(q1[0], q1[1]); }
    c.strokeStyle = color; c.lineWidth = 1.3; c.stroke();
    const q0 = pt(0.07, RAIL_H), q1 = pt(0.93, RAIL_H);
    c.beginPath(); c.moveTo(q0[0], q0[1] - 0.5); c.lineTo(q1[0], q1[1] - 0.5);
    c.strokeStyle = G.gfx.shade(color, 1.35); c.lineWidth = 0.6; c.stroke();
    c.lineCap = 'butt';
  }
  const flatZ = () => 0;
  // (as 32-paths.ui.js slopeZ: B's rise direction vs, 2 zu over the tile)
  function slopeZ(vs) {
    return vs === 0 ? (x, y) => 2 * (0.5 - y) : vs === 1 ? (x) => 2 * (0.5 + x) : vs === 2 ? (x, y) => 2 * (0.5 + y) : (x) => 2 * (0.5 - x);
  }
  const hasRails = (def, raised) => raised || def.kind === 'queue';
  function rails(p, def, e, which, zf, raised) {
    if (!hasRails(def, raised)) return;
    const col = styleOf(def).rail;
    for (let d = 0; d < 4; d++) if (((which >> d) & 1) && !((e >> d) & 1)) railing(p, d, zf, col);
  }
  // the deck of a raised tile: the two camera-side faces of a slab under the top
  function slab(p, sty, zf) {
    const side = sty.sup, dark = G.gfx.shade(side, 0.7), y1 = 0.5, x1 = 0.5;
    p.poly([-0.5, y1, zf(-0.5, y1) - SLAB, x1, y1, zf(x1, y1) - SLAB, x1, y1, zf(x1, y1), -0.5, y1, zf(-0.5, y1)], G.gfx.shade(side, FV), dark, 0.6);
    p.poly([x1, -0.5, zf(x1, -0.5) - SLAB, x1, y1, zf(x1, y1) - SLAB, x1, y1, zf(x1, y1), x1, -0.5, zf(x1, -0.5)], G.gfx.shade(side, FU), dark, 0.6);
  }
  function tile(def, e, co, raised) {
    const sty = styleOf(def);
    return {
      w: BOX.w, h: BOX.h, ax: BOX.ax, ay: BOX.ay,
      draw(c) {
        const p = I.pen(c, 0);
        if (raised) slab(p, sty, flatZ);
        topInto(c, sty, vmOf(e), co & 15, 0);
        rails(p, def, e, 9, flatZ, raised);
      },
    };
  }
  function slope(def, vs, ends, raised) {
    const sty = styleOf(def), zf = slopeZ(vs);
    const e = ((ends & 2) ? 1 << vs : 0) | ((ends & 1) ? 1 << (vs ^ 2) : 0);
    return {
      w: BOX.w, h: BOX.h, ax: BOX.ax, ay: BOX.ay,
      draw(c) {
        const p = I.pen(c, 0);
        if (raised) slab(p, sty, zf);
        topInto(c, sty, vmOf(e), 0, SC_OF[vs]);
        rails(p, def, e, 9, zf, raised);
      },
    };
  }
  function railingSpec(def, e, vs, raised) {
    const zf = vs < 0 ? flatZ : slopeZ(vs);
    return { w: BOX.w, h: BOX.h, ax: BOX.ax, ay: BOX.ay, draw(c) { rails(I.pen(c, 0), def, e, 6, zf, raised); } };
  }

  G.skins.register('classic', { path: { tile, slope, railing: railingSpec } });
  C.paths = { styleOf, A_STYLE, paintTop, vmOf };
})();
