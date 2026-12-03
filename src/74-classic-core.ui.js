// 74-classic-core.ui.js -- the core of the Classic art skin (G.classic).
// UI LAYER. Track K-CLASSIC-CORE of docs/fusion/PLAN.md section 4.
//
// What lives here:
//   * the pixel-art toolkit of Lift Hill Tycoon (game A): colour packing,
//     hue-shifted 8-step ramps, A's 32-colour palette, hash noise and value
//     noise, the Buf raster with its outline / snapOutline / EPX / crop
//     helpers and the 2x isometric helper Iso. The Classic content tracks
//     (75-77) lift A's sprite code onto these, so it runs unchanged.
//   * the A-sprite wrapper: A's sprite {img, ax, ay, scale: 0.5} (a bitmap at
//     2 px per L-px) -> a sprite spec {w, h, ax, ay, draw(ctx)} for
//     G.sprites / view.sprite.
//   * the pixelise post-process: draws any sprite spec of the flat art at
//     2 px per L-px into a scratch canvas, snaps its alpha, quantises every
//     colour onto A's palette ramps (A's 32 colours plus the recolouring
//     swatches; 2x2 ordered dither between two steps of one ramp), snaps the silhouette to the L-px grid with A's dark-tone
//     outline, EPX-upscales it for k >= 4 and blits it at the spec's anchor.
//     It runs inside the spec's draw(), so the cost is paid once per sprite
//     key and scale, by the budgeted rasteriser.
//   * the registration of the `classic` art skin: fallback `flat` plus the
//     pixelise post, so every id is drawable in classic before any native
//     classic art exists. Native art from 75-77 goes into the tables of
//     G.classic.skin (the same object the skin registry holds).
//
// Pixel layout: a Buf holds packed 0xAABBGGRR words, the byte order of an
// ImageData viewed as a Uint32Array on a little-endian machine (every
// browser this game runs in).
//
// Nothing here touches the sim. At load time the file only adds its
// strings and registers the skin; canvases are made on first use, so the
// helpers also run in node (tests).
(function () {
  'use strict';
  const G = globalThis.G;
  const C = G.classic = {};

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:16-79
  // ------------------------------------------------------------- colour
  const RGBC = new Map();
  /** '#rgb' | '#rrggbb' | [r, g, b] -> [r, g, b] (cached; do not mutate). */
  function rgb(c) {
    if (typeof c !== 'string') return c;
    let v = RGBC.get(c);
    if (!v) {
      const h = c[0] === '#' ? c.slice(1) : c;
      v = h.length === 3
        ? [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16))
        : [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
      RGBC.set(c, v);
    }
    return v;
  }
  const cl8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
  /** Packed pixel (0xAABBGGRR) from channels; alpha defaults to 255. */
  const pk = (r, g, b, a) => (((a === undefined ? 255 : a) << 24) | (cl8(b) << 16) | (cl8(g) << 8) | cl8(r)) >>> 0;
  const pkc = (c, a) => { const v = rgb(c); return pk(v[0], v[1], v[2], a); };
  const unpk = (c) => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24];
  const mix = (a, b, t) => { a = rgb(a); b = rgb(b); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const hex = (v) => '#' + v.map((x) => cl8(x).toString(16).padStart(2, '0')).join('');

  // Hue-shifted tone: f < 1 darkens toward a cool shadow, f > 1 lightens
  // toward a warm highlight (classic pixel-art ramps).
  function tone(c, f) {
    const v = rgb(c);
    if (f <= 1) {
      const t = 1 - f;
      return [v[0] * f * (1 - 0.1 * t), v[1] * f * (1 - 0.04 * t), v[2] * f + 34 * t * f];
    }
    const t = Math.min(1, f - 1);
    return [v[0] + (255 - v[0]) * t, v[1] + (255 - v[1]) * t * 0.95, v[2] + (255 - v[2]) * t * 0.75];
  }
  // 8-step ramp: index 5 = base colour, 0 = near-outline dark, 7 = highlight.
  const RF = [0.3, 0.45, 0.6, 0.74, 0.87, 1, 1.15, 1.32];
  const RAMPS = new Map();
  /** The 8-step ramp of a colour as packed pixels (cached). */
  function ramp(c) {
    const key = typeof c === 'string' ? c : c.map((x) => x | 0).join(',');
    let r = RAMPS.get(key);
    if (!r) {
      r = new Uint32Array(8);
      // near-black bases get lifted so their shading stays visible
      let base = rgb(c);
      const lum = base[0] * 0.3 + base[1] * 0.55 + base[2] * 0.15;
      if (lum < 46) base = mix(base, [70, 72, 88], (46 - lum) / 60);
      for (let i = 0; i < 8; i++) { const t = tone(base, RF[i]); r[i] = pk(t[0], t[1], t[2]); }
      RAMPS.set(key, r);
    }
    return r;
  }
  // Darken a packed colour for outlines; fi indexes DKF.
  const DKF = [0.32, 0.5, 0.62, 0.75];
  const DKC = new Map();
  function dk(c, fi) {
    const key = c * 8 + fi;
    let v = DKC.get(key);
    if (v === undefined) {
      const t = tone(unpk(c), DKF[fi]);
      v = pk(t[0], t[1], t[2]);
      DKC.set(key, v);
    }
    return v;
  }

  // Adapted from Lift Hill Tycoon (MIT), src/02_data.js:33-45
  // ------------------------------------------------------------ palette
  // A's 32 ride, stall and outfit colours, in A's order. The pixelise post
  // quantises onto the 8-step ramps of these 32 and of the player's
  // swatches (see paletteList).
  const PAL = [
    { id: 'black', hex: '#1c1c1c' }, { id: 'grey', hex: '#808080' }, { id: 'white', hex: '#f2f2f2' },
    { id: 'plum', hex: '#4b1f6b' }, { id: 'lavender', hex: '#9a6bc4' }, { id: 'violet', hex: '#b43cdc' },
    { id: 'navy', hex: '#1e2f8c' }, { id: 'cornflower', hex: '#5a8ce6' }, { id: 'pale_sky', hex: '#a8d8f0' },
    { id: 'teal', hex: '#1e8c8c' }, { id: 'mint', hex: '#5ad2b4' }, { id: 'green', hex: '#1ea03c' },
    { id: 'forest', hex: '#1e5a1e' }, { id: 'sage', hex: '#6b8c3c' }, { id: 'lime', hex: '#6ee63c' },
    { id: 'olive', hex: '#8c9a3c' }, { id: 'bronze_green', hex: '#5a5a1e' }, { id: 'lemon', hex: '#f0e61e' },
    { id: 'yellow', hex: '#d2b41e' }, { id: 'mustard', hex: '#b48c1e' }, { id: 'tangerine', hex: '#f0a03c' },
    { id: 'rust', hex: '#d2641e' }, { id: 'tan', hex: '#b48c5a' }, { id: 'brown', hex: '#8c5a1e' },
    { id: 'chocolate', hex: '#5a3c1e' }, { id: 'peach', hex: '#f09678' }, { id: 'claret', hex: '#7a1e2f' },
    { id: 'red', hex: '#c81e1e' }, { id: 'scarlet', hex: '#f03c3c' }, { id: 'raspberry', hex: '#c83c78' },
    { id: 'hot_pink', hex: '#f05aa0' }, { id: 'blush', hex: '#f0b4c8' },
  ];
  const PAL_HEX = PAL.map((p) => p.hex);
  const PAL_IDX = {};
  PAL.forEach((p, i) => { PAL_IDX[p.id] = i; });
  /** A palette colour by index or id -> hex (fallback for an unknown one). */
  function pcol(i, fb) {
    const e = typeof i === 'string' ? PAL[PAL_IDX[i]] : PAL[i];
    return e ? e.hex : (fb || '#808080');
  }

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:85-115
  // -------------------------------------------------------------- noise
  /** Hash noise in [0, 1) of an integer point and seed. */
  function hn(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul((s | 0) + 1, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  /** 32-bit integer hash. */
  function hash32(v) {
    let h = (v | 0) ^ 0x9e3779b9;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }
  /** Seeded generator (mulberry32) -> () => [0, 1). For art only, never the sim. */
  function rng(seed) {
    let s = seed | 0;
    return () => {
      s = (s + 0x6D2B79F5) | 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // 2x2 ordered dither thresholds (one logical pixel = one 2x2 cell).
  const BY2 = [0.125, 0.625, 0.875, 0.375];
  /** b in [0,1] -> ramp colour 1..7 with ordered dithering. */
  function sh(R, b, x, y) {
    let i = 1 + b * 6.99 + BY2[((y & 1) << 1) | (x & 1)] - 0.5;
    i = i < 1 ? 1 : i > 7 ? 7 : i | 0;
    return R[i];
  }

  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:88-99
  /** Hash in [0, 1) of an integer point and seed (A's terrain hash). */
  function h2(x, y, s) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  /** Smooth value noise in [0, 1). */
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = h2(xi, yi, s), b = h2(xi + 1, yi, s), c = h2(xi, yi + 1, s), d = h2(xi + 1, yi + 1, s);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:117-316
  // ------------------------------------------------------------- raster
  class Buf {
    constructor(w, h, d) { this.w = w; this.h = h; this.d = d || new Uint32Array(w * h); }
    get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.d[y * this.w + x]; }
    px(x, y, c) {
      if (!c) return;
      x = Math.floor(x); y = Math.floor(y);
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c;
    }
    // Only paint where something opaque already is (for texture passes).
    over(x, y, c) {
      x = Math.floor(x); y = Math.floor(y);
      if (c && x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[y * this.w + x]) this.d[y * this.w + x] = c;
    }
    // Only paint where nothing is yet (draw "behind").
    under(x, y, c) {
      x = Math.floor(x); y = Math.floor(y);
      if (c && x >= 0 && y >= 0 && x < this.w && y < this.h && !this.d[y * this.w + x]) this.d[y * this.w + x] = c;
    }
    rect(x, y, w, h, c) {
      const fn = typeof c === 'function';
      x = Math.round(x); y = Math.round(y);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, fn ? c(x + i, y + j) : c);
    }
    line(x0, y0, x1, y1, c) {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      const fn = typeof c === 'function';
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy, n = 0;
      for (;;) {
        this.px(x0, y0, fn ? c(x0, y0, n++) : c);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
    // Filled ellipse (pixel-centre test). c may be fn(x, y, dx, dy, d2).
    ell(cx, cy, rx, ry, c) {
      const fn = typeof c === 'function';
      const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx), y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
      for (let y = y0; y <= y1; y++) {
        const dy = (y + 0.5 - cy) / ry;
        if (dy * dy > 1) continue;
        for (let x = x0; x <= x1; x++) {
          const dx = (x + 0.5 - cx) / rx, d = dx * dx + dy * dy;
          if (d <= 1) this.px(x, y, fn ? c(x, y, dx, dy, d) : c);
        }
      }
    }
    // Scanline polygon fill, pts = [[x,y],...]; c may be fn(x, y).
    poly(pts, c) {
      const fn = typeof c === 'function';
      let y0 = Infinity, y1 = -Infinity;
      for (const p of pts) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      const xs = [];
      for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
        const yc = y + 0.5;
        xs.length = 0;
        for (let i = 0, n = pts.length; i < n; i++) {
          const a = pts[i], b = pts[(i + 1) % n];
          if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
        }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const xa = Math.ceil(xs[k] - 0.5), xb = Math.ceil(xs[k + 1] - 0.5) - 1;
          for (let x = xa; x <= xb; x++) this.px(x, y, fn ? c(x, y) : c);
        }
      }
    }
    // Thick line as a quad (w in px); c may be fn(x, y).
    tline(x0, y0, x1, y1, w, c) {
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L * w / 2, ny = dx / L * w / 2;
      this.poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], c);
    }
    blit(s, dx, dy) {
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const c = s.d[y * s.w + x]; if (c) this.px(x + dx, y + dy, c); }
    }
    flipX() {
      const o = new Buf(this.w, this.h);
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) o.d[y * this.w + x] = this.d[y * this.w + this.w - 1 - x];
      return o;
    }
  }

  const opq = (c) => c >>> 24 === 255;
  // 1px outline around opaque pixels (4-neighbourhood), coloured by a dark
  // tone of the neighbour; lighter on the lit (top/left) side.
  function outline(b, litF, darkF) {
    const { w, h, d } = b, s = d.slice();
    litF = litF == null ? 1 : litF; darkF = darkF == null ? 0 : darkF;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (s[i]) continue;
        const up = y > 0 ? s[i - w] : 0, lf = x > 0 ? s[i - 1] : 0;
        const dn = y < h - 1 ? s[i + w] : 0, rt = x < w - 1 ? s[i + 1] : 0;
        if (opq(up)) d[i] = dk(up, darkF);
        else if (opq(lf)) d[i] = dk(lf, darkF);
        else if (opq(dn)) d[i] = dk(dn, litF);
        else if (opq(rt)) d[i] = dk(rt, litF);
      }
    }
    return b;
  }
  // Scale2x / EPX upscale (rounds pixel-art diagonals at 2x).
  function epx(b) {
    const { w, h, d } = b, o = new Buf(w * 2, h * 2), od = o.d, W = w * 2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, P = d[i];
        const A = y > 0 ? d[i - w] : 0, B = x < w - 1 ? d[i + 1] : 0, Cc = x > 0 ? d[i - 1] : 0, D = y < h - 1 ? d[i + w] : 0;
        let p1 = P, p2 = P, p3 = P, p4 = P;
        if (Cc === A && Cc !== D && A !== B) p1 = A;
        if (A === B && A !== Cc && B !== D) p2 = B;
        if (D === Cc && D !== B && Cc !== A) p3 = Cc;
        if (B === D && B !== A && D !== Cc) p4 = D;
        const j = 2 * y * W + 2 * x;
        od[j] = p1; od[j + 1] = p2; od[j + W] = p3; od[j + W + 1] = p4;
      }
    }
    return o;
  }
  // Nearest-neighbour 2x upscale.
  function up2(b) {
    const { w, h, d } = b, o = new Buf(w * 2, h * 2), W = w * 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = d[y * w + x], j = 2 * y * W + 2 * x;
      o.d[j] = o.d[j + 1] = o.d[j + W] = o.d[j + W + 1] = c;
    }
    return o;
  }
  // Snap a 2x drawing's silhouette to the 2x2 grid (a cell is kept when at
  // least `thr` of its 4 sub-pixels are opaque) and add a 1-logical-pixel
  // outline around it. Semi-transparent pixels are left alone.
  function snapOutline(b, thr, noOutline) {
    const { w, h, d } = b, lw = w >> 1, lh = h >> 1, m = new Uint8Array(lw * lh);
    thr = thr || 2;
    for (let Y = 0; Y < lh; Y++) {
      for (let X = 0; X < lw; X++) {
        const i0 = 2 * Y * w + 2 * X, ii = [i0, i0 + 1, i0 + w, i0 + w + 1];
        let n = 0, fill = 0;
        for (const i of ii) if (opq(d[i])) { n++; if (!fill) fill = d[i]; }
        if (n >= thr) {
          m[Y * lw + X] = 1;
          if (n < 4) for (const i of ii) if (!opq(d[i])) d[i] = fill;
        } else if (n) {
          for (const i of ii) if (opq(d[i])) d[i] = 0;
        }
      }
    }
    if (noOutline) return m;
    for (let Y = 0; Y < lh; Y++) {
      for (let X = 0; X < lw; X++) {
        if (m[Y * lw + X]) continue;
        const i0 = 2 * Y * w + 2 * X;
        let c = 0, lit = 0;
        if (Y > 0 && m[(Y - 1) * lw + X]) c = d[i0 - w];
        else if (X > 0 && m[Y * lw + X - 1]) c = d[i0 - 1];
        else if (Y < lh - 1 && m[(Y + 1) * lw + X]) { c = d[i0 + 2 * w]; lit = 1; }
        else if (X < lw - 1 && m[Y * lw + X + 1]) { c = d[i0 + 2]; lit = 1; }
        if (!c) continue;
        const o = dk(c, lit);
        d[i0] = d[i0 + 1] = d[i0 + w] = d[i0 + w + 1] = o;
      }
    }
    return m;
  }
  // Crop to content (even bounds so the 2x2 grid is kept); returns anchor.
  function crop(b, ax, ay, even) {
    const { w, h, d } = b;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) { x0 = y0 = 0; x1 = y1 = 1; }
    if (even !== false) { x0 &= ~1; y0 &= ~1; x1 |= 1; y1 |= 1; }
    const o = new Buf(Math.min(w, x1 + 1) - x0, Math.min(h, y1 + 1) - y0);
    for (let y = 0; y < o.h; y++) o.d.set(d.subarray((y + y0) * w + x0, (y + y0) * w + x0 + o.w), y * o.w);
    return { b: o, ax: ax - x0, ay: ay - y0 };
  }
  function canvasOf(b) {
    const c = G.gfx.makeCanvas(Math.max(1, b.w), Math.max(1, b.h));
    if (b.w && b.h) {
      const id = new ImageData(new Uint8ClampedArray(b.d.buffer, b.d.byteOffset, b.w * b.h * 4), b.w, b.h);
      c.getContext('2d').putImageData(id, 0, 0);
    }
    return c;
  }
  // Canvases for stampBuf by size class (16 px steps), each with the cache
  // frame it was last written in.
  const stampPool = new Map(), stampStats = { stamps: 0, reused: 0, made: 0 };
  const STAMP_MAX = 96, STAMP_CLASS = 8;
  let stampN = 0;
  /**
   * Draw Buf b into context c as the box (dx, dy, dw, dh) through a pooled
   * canvas of b's size class, for pictures drawn once into the sprite atlas.
   * Making new figure parts through canvasOf made hundreds of throwaway
   * canvases a second, and the garbage collector's pauses for them were
   * frames of 50 to 100 ms. A pooled canvas is written again only two
   * cache frames after its last use: one shared canvas written for every
   * part (or putImageData into the atlas page) stalled every frame on the
   * copy still pending from the last draw (+1.5 ms a frame, measured).
   */
  function stampBuf(c, b, dx, dy, dw, dh) {
    if (!b.w || !b.h) return;
    const cw = (b.w + 16) & ~15, ch = (b.h + 16) & ~15, key = cw * 4096 + ch, now = G.sprites ? G.sprites.frame : 0;
    let list = stampPool.get(key), e = null;
    if (!list) stampPool.set(key, list = []);
    for (let n = 0; n < list.length; n++) if (now - list[n].at >= 2) { e = list[n]; break; }
    if (!e && (stampN >= STAMP_MAX || list.length >= STAMP_CLASS)) {
      // All of the class written lately: the oldest is written again, and this
      // draw may wait on its pending copy. A throwaway canvas here instead was
      // the garbage of the frames over 50 ms after a switch to classic art
      // (about 5,000 canvases in 2 s, a 20-35 ms collection, in a trace).
      for (let n = 0; n < list.length; n++) if (!e || list[n].at < e.at) e = list[n];
      if (e) stampStats.reused++;
    }
    if (!e) {
      e = { cv: G.gfx.makeCanvas(cw, ch), at: 0, img: new ImageData(cw, ch) };
      e.d32 = new Uint32Array(e.img.data.buffer);
      list.push(e); stampN++; stampStats.made++;
    }
    stampStats.stamps++;
    e.at = now;
    const x = e.cv.getContext('2d');
    x.clearRect(0, 0, cw, ch);
    // (the pixels go through the entry's own ImageData: no new one per picture)
    for (let y = 0; y < b.h; y++) e.d32.set(b.d.subarray(y * b.w, (y + 1) * b.w), y * cw);
    x.putImageData(e.img, 0, 0, 0, 0, b.w, b.h);
    c.drawImage(e.cv, 0, 0, b.w, b.h, dx, dy, dw, dh);
  }
  /**
   * A's sprite from a 2x Buf: cropped, {img, ax, ay, scale: 0.5, w, h}. The
   * Buf is kept as `buf` so that C.spec can EPX-upscale it for k >= 4.
   */
  function mkSpr(b, ax, ay) {
    const r = crop(b, ax, ay);
    const img = canvasOf(r.b);
    return { img, ax: r.ax, ay: r.ay, scale: 0.5, w: img.width, h: img.height, buf: r.b };
  }
  // Soft ground shadow (drawn behind everything else).
  function shadow(b, cx, cy, rx, ry, a) {
    const c = pk(20, 30, 10, a || 60);
    b.ell(cx, cy, rx, ry, (x, y) => (b.get(x, y) ? 0 : c));
  }

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:334-401
  // Isometric helper for 2x drawings. World units: x, y in tiles relative to
  // the anchor (tile edge = 64x32 source px per axis), z in HU (16 source px).
  // rot = screenDir: the object's local +x faces screen dir rot.
  function Iso(b, ox, oy, rot) {
    rot = rot | 0;
    const P = (x, y, z) => {
      for (let k = 0; k < rot; k++) { const t = x; x = -y; y = t; }
      return [ox + (x - y) * 64, oy + (x + y) * 32 - (z || 0) * 16];
    };
    const I = { b, P, ox, oy, rot };
    // Axis-aligned box in local coords (visible faces only: top, +y "left", +x "right").
    I.box = (x0, y0, z0, x1, y1, z1, R, opt) => {
      opt = opt || {};
      // rotate the footprint corners into world orientation
      const cs = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => { for (let k = 0; k < rot; k++) { const t = x; x = -y; y = t; } return [x, y]; });
      const X0 = Math.min(...cs.map((c) => c[0])), X1 = Math.max(...cs.map((c) => c[0]));
      const Y0 = Math.min(...cs.map((c) => c[1])), Y1 = Math.max(...cs.map((c) => c[1]));
      const Q = (x, y, z) => [ox + (x - y) * 64, oy + (x + y) * 32 - z * 16];
      const tex = opt.tex;
      const fl = (i, face) => (tex ? (x, y) => tex(x, y, face, i) : R[i]);
      b.poly([Q(X0, Y1, z0), Q(X1, Y1, z0), Q(X1, Y1, z1), Q(X0, Y1, z1)], fl(opt.left == null ? 5 : opt.left, 'l'));
      b.poly([Q(X1, Y0, z0), Q(X1, Y1, z0), Q(X1, Y1, z1), Q(X1, Y0, z1)], fl(opt.right == null ? 3 : opt.right, 'r'));
      if (!opt.noTop) b.poly([Q(X0, Y0, z1), Q(X1, Y0, z1), Q(X1, Y1, z1), Q(X0, Y1, z1)], fl(opt.top == null ? 6 : opt.top, 't'));
    };
    // Vertical cylinder / frustum centred at local (x, y), radius r0 (bottom) .. r1 (top) in tiles.
    I.cyl = (x, y, z0, z1, r0, R, opt) => {
      opt = opt || {};
      const r1 = opt.r1 == null ? r0 : opt.r1;
      const [cx, cyb] = P(x, y, z0);
      const cyt = cyb - (z1 - z0) * 16;
      const steps = Math.max(1, Math.ceil(cyb - cyt));
      const bias = opt.bias || 0;
      const col = (px, py, t) => {
        const b0 = 0.62 - 0.42 * t + 0.25 * Math.sqrt(Math.max(0, 1 - t * t)) + bias;
        return opt.tex ? opt.tex(px, py, t, b0) : sh(R, Math.max(0, Math.min(1, b0)), px, py);
      };
      // Slices bottom-to-top, 1px apart: only the front edge band of each
      // slice stays visible, so paint just that band per column.
      for (let s = 0; s <= steps; s++) {
        const f = s / steps, r = (r0 + (r1 - r0) * f) * 90.5, cy = cyb - (cyb - cyt) * f, ry = r * 0.5;
        if (r <= 0) continue;
        const xa = Math.floor(cx - r), xb = Math.ceil(cx + r);
        for (let px = xa; px <= xb; px++) {
          const dx = (px + 0.5 - cx) / r;
          if (dx < -1 || dx > 1) continue;
          const hh = ry * Math.sqrt(1 - dx * dx), yb = cy + hh;
          const y0 = Math.max(Math.floor(yb - 2.5), Math.floor(cy - hh));
          for (let py = y0; py + 0.5 <= yb; py++) b.px(px, py, col(px, py, dx));
        }
      }
      if (!opt.noTop) {
        const rt = r1 * 90.5;
        b.ell(cx, cyt, rt, rt * 0.5, (px, py, dx, dy) => (opt.top ? opt.top(px, py, dx, dy) : sh(R, 0.8 - 0.2 * dx - 0.15 * dy + bias, px, py)));
      }
    };
    // Shaded sphere / ellipsoid at local point, radius r (tiles), squash sy.
    I.ball = (x, y, z, r, R, opt) => {
      opt = opt || {};
      const [cx, cy] = P(x, y, z);
      const rx = r * 90.5, ry = rx * (opt.sy || 1);
      b.ell(cx, cy, rx, ry, (px, py, dx, dy, d) => {
        const nz = Math.sqrt(Math.max(0, 1 - d));
        const l = -0.55 * dx - 0.6 * dy + 0.58 * nz;
        const v = 0.5 + 0.5 * l + (opt.bias || 0);
        return opt.tex ? opt.tex(px, py, v, dx, dy) : sh(R, Math.max(0, Math.min(1, v)), px, py);
      });
    };
    return I;
  }

  // ----------------------------------------------------- quantisation
  // Palette-ramp quantiser: every colour maps to its nearest entry among the
  // ramps of a palette (8 entries per colour), and to the next
  // step of the same ramp towards the colour's own lightness, with the share
  // of that step (0..4 quarters) the 2x2 ordered dither shows. Ramp step 0
  // (the near-outline dark) is never a dither partner: it is kept for lines.
  const lum = (r, g, b) => r * 0.3 + g * 0.59 + b * 0.11;
  // OKLab of an sRGB colour (0..255 channels) into o[0..2]: the nearest
  // entry is picked by perceptual distance, so dark greens stay green
  // instead of drifting to the teal ramp, as they do in plain RGB.
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  function oklab(r, g, b, o) {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    o[0] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    o[1] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    o[2] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    return o;
  }
  // Hue counts more than lightness: the faces of one object (one colour
  // shaded several ways) then land on one ramp, where plain distance hops
  // between neighbouring ramps (a fir's faces on mint, sage and forest);
  // the dither between two steps makes up most of the lightness error.
  const CHROMA_W = 6;
  const quants = new Map();
  // Palettes by name: 'a32' is A's 32 alone; 'classic' (the default) adds
  // the swatches the player recolours rides and scenery with
  // (G.gfx.SWATCHES), so a chosen indigo stays indigo instead of turning
  // into A's nearest blue. An array of hex colours is a palette too.
  function paletteList(palette) {
    if (Array.isArray(palette)) return palette;
    if (palette === 'a32') return PAL_HEX;
    const sw = (G.gfx && G.gfx.SWATCHES) || [];
    return PAL_HEX.concat(sw.filter((c) => PAL_HEX.indexOf(c) < 0));
  }
  function quantiser(palette) {
    const list = paletteList(palette);
    const key = list.join(',');
    let q = quants.get(key);
    if (q) return q;
    const n = list.length * 8, E = new Uint32Array(n), EL = new Float32Array(n), Ea = new Float32Array(n), Eb = new Float32Array(n), El = new Float32Array(n);
    const o = [0, 0, 0];
    list.forEach((c, j) => {
      const R = ramp(c);
      for (let s = 0; s < 8; s++) {
        const i = j * 8 + s, v = R[s], r = v & 255, g = (v >>> 8) & 255, b = (v >>> 16) & 255;
        oklab(r, g, b, o);
        E[i] = v; EL[i] = o[0]; Ea[i] = o[1]; Eb[i] = o[2]; El[i] = lum(r, g, b);
      }
    });
    const cache = new Map();
    // -> i | j << 9 | quarters << 18 (i, j entry indexes; quarters 0..4 of j)
    function look(r, g, b) {
      const k = (r << 16) | (g << 8) | b;
      let v = cache.get(k);
      if (v !== undefined) return v;
      let best = 0, bd = Infinity;
      oklab(r, g, b, o);
      for (let i = 0; i < n; i++) {
        const dL = o[0] - EL[i], da = o[1] - Ea[i], db = o[2] - Eb[i];
        const d = dL * dL + CHROMA_W * (da * da + db * db);
        if (d < bd) { bd = d; best = i; }
      }
      const s = best & 7, L = lum(r, g, b), Li = El[best];
      let j = best;
      if (L > Li && s < 7) j = best + 1;
      else if (L < Li && s > 1) j = best - 1;
      let quarters = 0;
      if (j !== best) {
        const t = (L - Li) / (El[j] - Li);
        quarters = t < 0.15 ? 0 : t > 0.85 ? 4 : Math.round(t * 4);
        if (quarters >= 4) { quarters = 0; const x = best; best = j; j = x; }
      }
      v = best | (j << 9) | (quarters << 18);
      cache.set(k, v);
      return v;
    }
    q = { E, look, size: n };
    quants.set(key, q);
    return q;
  }
  /** Nearest palette-ramp colour (packed, opaque) of a colour, without dither. */
  function quantColor(c, palette) {
    const v = rgb(c), q = quantiser(palette);
    return q.E[q.look(v[0] | 0, v[1] | 0, v[2] | 0) & 511];
  }
  /**
   * Quantise the pixels of b in place onto the palette ramps. Opaque and
   * translucent pixels alike (alpha is kept). dither: 2x2 ordered dither
   * between two steps of one ramp, on b's own pixel grid (at 2x one logical
   * pixel shows the whole pattern, so zoom 1 sees the mean colour).
   */
  function quantise(b, palette, dither) {
    const q = quantiser(palette), E = q.E, d = b.d, w = b.w;
    for (let i = 0, n = d.length; i < n; i++) {
      const c = d[i];
      if (!c) continue;
      const v = q.look(c & 255, (c >>> 8) & 255, (c >>> 16) & 255);
      let e = v & 511;
      const qu = v >>> 18;
      if (qu && dither !== false) {
        const x = i % w, y = (i - x) / w;
        if (qu * 0.25 > BY2[((y & 1) << 1) | (x & 1)]) e = (v >>> 9) & 511;
      }
      d[i] = (E[e] & 0xffffff) | (c & 0xff000000);
    }
    return b;
  }

  // ------------------------------------------------------------ pixelise
  // Alpha snap before the outline: >= 128 becomes opaque; a weaker pixel
  // that touches an opaque one is the anti-aliased fringe of a shape and
  // goes; what is left (shadows, glass, spray) stays translucent with its
  // alpha snapped to quarters, or goes when it is nearly clear.
  function snapAlpha(b) {
    const { w, h, d } = b, s = d.slice();
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const a = s[i] >>> 24;
        if (a >= 128) { d[i] = (s[i] | 0xff000000) >>> 0; continue; }
        if (a < 24) { d[i] = 0; continue; }
        if ((x > 0 && s[i - 1] >>> 24 >= 128) || (x < w - 1 && s[i + 1] >>> 24 >= 128) ||
            (y > 0 && s[i - w] >>> 24 >= 128) || (y < h - 1 && s[i + w] >>> 24 >= 128)) { d[i] = 0; continue; }
        const qa = Math.max(64, Math.round(a / 64) * 64) - 1;
        d[i] = ((s[i] & 0xffffff) | (qa << 24)) >>> 0;
      }
    }
    return b;
  }
  /** Default post options (the classic skin's `post.pixelise`). */
  const POST = { outline: true, ramp: true, palette: 'classic', dither: true, thr: 2, epx: true };
  /**
   * The pixelise pipeline on a raw drawing in b (in place): alpha snap,
   * palette-ramp quantisation, then the L-px grid snap and outline. `px`
   * is b's pixels per L-px: 2 snaps to 2x2 cells (A's snapOutline), 1 uses
   * A's single-pixel outline. Returns b.
   */
  function pixeliseBuf(b, o, px) {
    o = o || POST;
    snapAlpha(b);
    if (o.ramp !== false) quantise(b, o.palette, o.dither);
    if (px === 1) { if (o.outline !== false) outline(b); }
    else snapOutline(b, o.thr || 2, o.outline === false);
    return b;
  }

  /** Device px per L-px of a sprite context (the scale rasterInto sets). */
  function kOf(c) {
    if (c && typeof c.getTransform === 'function') { const m = c.getTransform(); return Math.hypot(m.a, m.b) || 1; }
    return 1;
  }
  // A bitmap drawn at r device px per bitmap px stays unfiltered (crisp)
  // only at whole multiples; downscales and odd ratios are filtered.
  const crisp = (r) => r >= 1 && Math.abs(r - Math.round(r)) < 1e-6;
  // Scratch canvases, shared by every pixelise draw (rasterising is synchronous).
  let scratch = null, outCv = null;
  function canvas2(cv, w, h) {
    if (!cv) {
      cv = G.gfx.makeCanvas(w, h);
      cv.ctx = cv.getContext('2d', { willReadFrequently: true });
    } else if (cv.width < w || cv.height < h) {
      cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h);
    }
    return cv;
  }
  /** Draw spec pixelised into c (c's transform: k device px per L-px, origin at the anchor). */
  function drawPixelised(c, spec, o) {
    const k = kOf(c), px = k >= 1 ? 2 : 1, M = 1;
    // the anchor sits on a whole L-px of the scratch, so the logical pixel
    // grid lines up with the L-px grid of the world
    const ox = Math.ceil(spec.ax) + M, oy = Math.ceil(spec.ay) + M;
    const W = ox + Math.ceil(spec.w - spec.ax) + M, H = oy + Math.ceil(spec.h - spec.ay) + M;
    const sw = W * px, shh = H * px;
    scratch = canvas2(scratch, sw, shh);
    const g = scratch.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, sw, shh);
    g.setTransform(px, 0, 0, px, ox * px, oy * px);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.imageSmoothingEnabled = true;
    spec.draw(g);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const id = g.getImageData(0, 0, sw, shh);
    let b = new Buf(sw, shh, new Uint32Array(id.data.buffer));
    pixeliseBuf(b, o, px);
    let os = px, img = id;
    if (px === 2 && k >= 4 && o.epx !== false) {
      b = epx(b); os = 4;
      img = new ImageData(new Uint8ClampedArray(b.d.buffer), b.w, b.h);
    }
    outCv = canvas2(outCv, b.w, b.h);
    // (all of it: a smoothed drawImage of a sub-rectangle samples the pixels
    // just outside it, which would bleed an earlier, larger sprite in)
    outCv.ctx.clearRect(0, 0, outCv.width, outCv.height);
    outCv.ctx.putImageData(img, 0, 0);
    c.save();
    c.imageSmoothingEnabled = !crisp(k / os);
    c.drawImage(outCv, 0, 0, b.w, b.h, -ox, -oy, W, H);
    c.restore();
  }
  /**
   * The pixelise post-process as a sprite-spec wrapper: the same picture,
   * finished in A's pixel style, in a box one L-px larger on every side
   * (room for the outline). opts default to POST.
   */
  function pixelise(spec, opts) {
    const o = opts ? Object.assign({}, POST, opts) : POST;
    return {
      w: spec.w + 2, h: spec.h + 2, ax: spec.ax + 1, ay: spec.ay + 1,
      draw: function (c) { drawPixelised(c, spec, o); },
      pixelised: true,
    };
  }
  /** make() -> spec wrapper for G.sprites.get / view.sprite: make pixelised. */
  function pixeliseMake(make, opts) { return function () { return pixelise(make(), opts); }; }

  // ------------------------------------------------- A-sprite wrapper
  /**
   * A's sprite {img, ax, ay, scale: 0.5 [, buf]} (img px per L-px = 1/scale)
   * -> sprite spec {w, h, ax, ay, draw}. Drawn crisp at whole multiples of
   * the bitmap's scale; when the Buf is at hand and k >= 4 it is EPX-upscaled
   * first (rounded diagonals instead of blocks).
   */
  function spec(spr) {
    const sc = spr.scale || 0.5, iw = spr.img ? spr.img.width : spr.w, ih = spr.img ? spr.img.height : spr.h;
    const w = iw * sc, h = ih * sc, ax = spr.ax * sc, ay = spr.ay * sc;
    return {
      w, h, ax, ay,
      draw: function (c) {
        const k = kOf(c);
        let img = spr.img, s = 1 / sc;
        if (k >= 2 * s && spr.buf) {
          if (!spr.epxImg) spr.epxImg = canvasOf(epx(spr.buf));
          img = spr.epxImg; s *= 2;
        }
        c.save();
        c.imageSmoothingEnabled = !crisp(k / s);
        c.drawImage(img, -ax, -ay, w, h);
        c.restore();
      },
    };
  }
  /** Sprite spec straight from a 2x Buf and its anchor (crop + wrap). */
  function specOf(b, ax, ay) { return spec(mkSpr(b, ax, ay)); }

  // --------------------------------------------------------------- API
  Object.assign(C, {
    // colour
    rgb, pk, pkc, unpk, mix, hex, tone, RF, ramp, dk, DKF,
    PAL, PAL_HEX, PAL_IDX, pcol,
    // noise
    hn, hash32, rng, BY2, sh, h2, vnoise,
    // raster
    Buf, opq, outline, epx, up2, snapOutline, crop, canvasOf, stampBuf, stampStats, mkSpr, shadow, Iso,
    // finish
    paletteList, quantiser, quantColor, quantise, snapAlpha, pixeliseBuf, POST, kOf,
    pixelise, pixeliseMake, spec, specOf,
  });

  // ------------------------------------------------- the classic skin
  // Every id resolves to the flat builder plus the pixelise post until the
  // Classic content tracks put native art into these tables (by id, the
  // shapes of docs/fusion/PLAN.md 4.1). Track art is excluded from the post
  // (thin rails alias): `skip` names the tables the post must leave alone;
  // `wrap` is the function that applies it to a sprite spec.
  C.skin = {
    label: 'skin.art.classic',
    fallback: 'flat',
    post: { pixelise: Object.assign({}, POST, { skip: ['track'], wrap: pixelise }) },
    scenery: {}, flat: {}, shop: {}, car: {},
    track: { families: {}, station: {}, supports: {} },
  };
  G.i18n.add({
    en: { 'skin.art.classic': 'Classic' },
    zh: { 'skin.art.classic': '经典' },
  });
  if (G.skins && typeof G.skins.register === 'function') G.skins.register('classic', C.skin);

  // ------------------------------------------- the pixelise finish
  // G.skins applies this to every builder the classic skin inherits from
  // `flat` (72-skins.ui.js definePost). Only builders whose output is a
  // cached sprite are finished:
  //   * functions that return a sprite spec (SPEC_FNS) are wrapped, so the
  //     spec they return is pixelised;
  //   * records whose pictures the drawing module turns into sprites
  //     (scenery pieces, flat rides, shops) get a copy with finish(spec),
  //     which those modules apply to the spec they build from the record.
  // Everything else is left as it is (null): colours, terrain painters,
  // per-frame parts (ride arms, cars, fx), people (drawn as stacked part
  // sprites, an outline per part would show seams) and the tables named in
  // cfg.skip (track: thin rails alias badly). Those stay flat until native
  // classic art replaces them.
  const SPEC_FNS = {
    path: { tile: 1, slope: 1, railing: 1, item: 1, litter: 1 },
    hut: { entrance: 1, parkEntrance: 1 },
  };
  const RECORDS = { scenery: 1, flat: 1, shop: 1 };
  function pixeliseFinish(b, o) {
    const cfg = o.cfg || {}, skip = cfg.skip || [], t = o.table;
    for (let i = 0; i < skip.length; i++) if (t === skip[i] || t.indexOf(skip[i] + '.') === 0) return null;
    const wrap = cfg.wrap || pixelise;
    const fin = function (s) { return s && typeof s.draw === 'function' && !s.pixelised ? wrap(s, cfg) : s; };
    if (typeof b === 'function' && SPEC_FNS[t] && SPEC_FNS[t][o.id]) {
      return function () { return fin(b.apply(this, arguments)); };
    }
    if (b && typeof b === 'object' && RECORDS[t]) return Object.assign({}, b, { finish: fin });
    return null;
  }
  C.pixeliseFinish = pixeliseFinish;
  if (G.skins && typeof G.skins.definePost === 'function') G.skins.definePost('pixelise', pixeliseFinish);
})();
