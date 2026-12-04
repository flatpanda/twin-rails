// 77-classic-rides.ui.js -- the Classic art skin's flat rides, shops and
// facilities, ride entrance and exit huts and the park gate.
// UI LAYER. Track K-CL-RIDES of docs/fusion/PLAN.md section 4.4.
//
// The art is Lift Hill Tycoon's (game A, src/14_rideart.js), lifted almost
// line for line: A drew each ride with a small geometry context G (a local
// frame in metres, a = along the ride's direction, b = across, h = up; one
// tile = 4 m) over its renderer R. Here the same G sits on this game's pen
// (G.iso.pen): set() turns the local frame into the pen's footprint space
// for the view rotation, A's screen-fixed light is kept, and the riders are
// the fused person kit's figures (G.rides.gfx.rider) of the guests on board.
//
// A drew a whole ride every frame (into a canvas per ride). This game draws
// a ride as a cached static sprite plus moving parts drawn every frame
// (G.rides.gfx contract, 40-rides.ui.js), so every lifted drawing marks its
// moving part with G.mv(1) / G.mv(0) and runs once per layer:
//   base   the static calls before the first moving one (a cached sprite),
//   anim   the moving calls (every frame, through the footprint's strips),
//   front  the static calls after a moving one (a cached sprite on top).
// A primitive whose layer is not the one being drawn returns at once. The
// painter queue (push / flush) keeps each item's layer; in the per-frame
// layer it also draws the static items in front of a moving one again, so
// a post or a hedge still covers a car or a guest behind it.
//
// Fits: A's footprints and the fused ones differ for a few rides (bumper
// cars 4x4 -> 4x3, maze 5x5 -> 4x4, lookout and drop tower 3x3 -> 2x2,
// ship 5x3 -> 5x2, the motion theatre 2x2 on a 3x2 lot): RIDES scales the
// local frame per axis (sa, sb) and in height (vs), or pads the lot.
// Teacups and swing chairs, which A never had, are drawn here in A's
// manner, as are the spinner and the pendulum; anything else this file does
// not name, keep the flat art through the pixelise finish
// (74-classic-core.ui.js).
//
// Builders are pure: cached pictures depend only on the type, its colours,
// the direction and the view rotation; text that follows the language (the
// WC and cash machine boards) is drawn in the per-frame layer, and the hut
// signs are dropped from the sprite cache when the language changes.
(function () {
  'use strict';
  const GM = globalThis.G, C = GM.classic, I = GM.iso;
  if (!C || !GM.skins || !I) return;
  const T = (k) => GM.t(k);

  // Adapted from Lift Hill Tycoon (MIT), src/00_core.js:122-150
  // ------------------------------------------------------------ colours
  // (A's shade multiplies toward black or blends toward white and also
  // reads the 'rgb()' strings it returns, so shades of shades work)
  const SHADES = new Map();
  function parseColor(c) {
    if (Array.isArray(c)) return c;
    if (c[0] === '#') {
      return c.length === 4
        ? c.slice(1).split('').map((x) => parseInt(x + x, 16))
        : [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    }
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) return m[1].split(',').slice(0, 3).map(Number);
    return [128, 128, 128];
  }
  // (as '#rrggbb', A's 'rgb()' with the same channels: a canvas takes hex colours a quarter faster)
  const h2 = (v) => { v = v < 0 ? 0 : v > 255 ? 255 : v | 0; return (v < 16 ? '0' : '') + v.toString(16); };
  const rgbS = (r, g, b) => '#' + h2(r) + h2(g) + h2(b);
  function shade(c, f) {
    const key = c + '|' + f;
    let v = SHADES.get(key);
    if (v) return v;
    const [r, g, b] = parseColor(c);
    v = f <= 1
      ? rgbS(r * f, g * f, b * f)
      : rgbS(r + (255 - r) * (f - 1), g + (255 - g) * (f - 1), b + (255 - b) * (f - 1));
    if (SHADES.size > 20000) SHADES.clear();
    SHADES.set(key, v);
    return v;
  }
  function mix(c1, c2, t) {
    const a = parseColor(c1), b = parseColor(c2);
    return rgbS(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const U = { shade, mix, clamp, rng: C.rng };

  // Adapted from Lift Hill Tycoon (MIT), src/04_render.js:16-24
  // -------------------------------------------------------------- light
  // fixed in screen space, like pre-rendered sprites: u, v = view axes
  const LU = -0.3, LV = 0.55, LZ = 0.78;
  const lraw = (u, v, z) => {
    const l = Math.hypot(u, v, z) || 1;
    return 0.38 + 0.66 * (0.5 + 0.5 * (u * LU + v * LV + z * LZ) / l);
  };
  const LTOP = lraw(0, 0, 1);
  const lightView = (u, v, z) => lraw(u, v, z) / LTOP;

  // Adapted from Lift Hill Tycoon (MIT), src/14_rideart.js:20-46, 101-128
  // ------------------------------------------------------------ helpers
  const TAU = Math.PI * 2, HP = Math.PI / 2, SQ2 = Math.SQRT2;
  const sat = t => (t < 0 ? 0 : t > 1 ? 1 : t);
  const smooth = t => { t = sat(t); return t * t * (3 - 2 * t); };
  const q3 = v => Math.round(v * 1000) / 1000;
  const hash = (a, b) => {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  // shd is called for every face drawn: its answers by colour and step, without building a key
  const SHD = new Map();
  const shd = (c, f) => {
    const i = Math.round(f * 40);
    if (i < 0 || i > 400) return U.shade(c, i / 40);
    let a = SHD.get(c);
    if (!a) { if (SHD.size > 4000) SHD.clear(); SHD.set(c, a = []); }
    return a[i] || (a[i] = U.shade(c, i / 40));
  };
  // A's colour index (its 32-colour palette, G.classic.PAL) -> hex; '#rrggbb' passes through
  const hexOf = i => (typeof i === 'string' && i[0] === '#' ? i : C.PAL[i] ? C.PAL[i].hex : '#888888');
  const PAL = {
    gold: '#e2b441', metal: '#9aa3ad', steel: '#c3cad2', dark: '#3a3f4a', ink: '#2a2220',
    wood: '#a0703e', woodDark: '#6e4726', stone: '#a39b8d', concrete: '#bdb6a6', glass: '#a8d8ee',
    white: '#f4f1e8', cream: '#efe2c0', bulb: '#fff3a0', bulbOff: '#b8a870', red: '#d63a2e',
    paving: '#c9b894', hedgeFloor: '#c6ae80', smoke: '#6c6c70',
  };
  // the material textures of the classic core, and the material of a known colour
  const TX = C.tex || null;
  const MATOF = {
    [PAL.concrete]: 'speck', [PAL.stone]: 'speck', [PAL.paving]: 'paving', [PAL.hedgeFloor]: 'gravel',
    [PAL.wood]: 'plank', [PAL.woodDark]: 'plank', [PAL.glass]: 'glass', [PAL.metal]: 'metal', [PAL.steel]: 'metal',
    '#7aa050': 'grass', '#3f4a38': 'grass',
  };
  // (a face with no material of its own is painted: grain; roofs, hulls,
  // domes and windows name theirs, o.mat)
  const PLANK = { mat: 'plank' }, SHINGLE = { mat: 'shingle' };
  // rounds / swings of a run: the fused run's own count (A read its ride option)
  const optVal = (r, key, dflt) => Math.max(1, Math.round(r.cycles || dflt));
  function runS(p, a) {
    p = sat(p); a = a || 0.15;
    const vm = 1 / (1 - a);
    if (p < a) return 0.5 * vm * p * p / a;
    if (p > 1 - a) { const q = 1 - p; return 1 - 0.5 * vm * q * q / a; }
    return 0.5 * vm * a + vm * (p - a);
  }
  const env = (p, a) => Math.min(smooth(p / a), smooth((1 - p) / a));
  // (A measured the pick box of every drawing; nothing here needs it)
  const bbAdd = () => {};

  // the layers a drawing runs in (see the header)
  const ALL = 0, BASE = 1, ANIM = 2, FRONT = 3;
  // a rider's hips sit this far below the point A put its head-and-shoulders sprite
  const RIDER_DZ = 0.45;
  // view vector (toward the camera) in map space per view rotation
  const VV = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const dpr = () => (typeof window !== 'undefined' && window.devicePixelRatio) || 1;

  // Adapted from Lift Hill Tycoon (MIT), src/14_rideart.js:131-385
  const G = {
    R: null, ctx: null, zoom: 1, hu: 8, hw: 32, hh: 16, lod: 2,
    ox: 0, oy: 0, ax: 0, ay: 0, bx: 0, by: 0, ga: 1, gb: 1, fx: 1, fy: 0, rx: 0, ry: 1,
    cx: 0, cy: 0, z: 0, dir: 0, rt: 0, items: [],
    // (set() is the pen adapter below the object)
    sx(a, b) { return this.ox + a * this.ax + b * this.bx; },
    sy(a, b, h) { return this.oy + a * this.ay + b * this.by - h * this.hu; },
    // depth toward the viewer (tiles); larger = nearer
    dep(a, b, h) { return (a * this.ga + b * this.gb + (h || 0)) * 0.25; },
    lit(na, nb, nh) { const x = na * this.fx + nb * this.rx, y = na * this.fy + nb * this.ry; return lightView(I.u(x, y, this.rot), I.v(x, y, this.rot), nh); },
    facing(na, nb, nh) { return na * this.ga + nb * this.gb + nh; },
    // ---- painter queue
    push(d, f, x) { this.items.push({ d, f, x, m: this.cur }); },
    // Painter queue with layers. An item belongs to the layer it was pushed
    // in (G.mv). The static layer draws every static item; the per-frame
    // layer draws the moving items and, over them, the static items that
    // follow a moving one within occD of depth (they stand in front of it
    // and must cover it again).
    flush() {
      const it = this.items, pass = this.pass, cur = this.cur, occ = this.occD;
      it.sort((p, q) => p.d - q.d);
      this.items = [];
      let lastM = -Infinity;
      for (let k = 0; k < it.length; k++) {
        const q = it[k];
        let on;
        if (q.m) { on = pass === ALL || pass === ANIM; lastM = q.d; }
        else on = pass === ALL || pass === BASE || (pass === ANIM && lastM > -Infinity && q.d - lastM <= occ);
        if (!on) continue;
        this.cur = q.m; this.off = false;
        q.f(q.x);
      }
      this.cur = cur; this.upd();
    },
    // ---- paths
    path(p) {
      const ctx = this.ctx;
      ctx.beginPath();
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let i = 0; i < p.length; i += 3) {
        const x = this.ox + p[i] * this.ax + p[i + 1] * this.bx, y = this.oy + p[i] * this.ay + p[i + 1] * this.by - p[i + 2] * this.hu;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      ctx.closePath();
      bbAdd(x0, y0, x1, y1);
      this.pa = (x1 - x0) * (y1 - y0);
    },
    // Polygon lit by its own normal (Newell). o: {cull, flat, k, stroke, lw, alpha, n:[na,nb,nh]}
    face(p, col, o) {
      if (this.off) return false;
      let nx, ny, nz;
      if (o && o.n) { nx = o.n[0]; ny = o.n[1]; nz = o.n[2]; } else {
        nx = 0; ny = 0; nz = 0;
        const n = p.length;
        for (let i = 0; i < n; i += 3) {
          const j = (i + 3) % n;
          nx += (p[i + 1] - p[j + 1]) * (p[i + 2] + p[j + 2]);
          ny += (p[i + 2] - p[j + 2]) * (p[i] + p[j]);
          nz += (p[i] - p[j]) * (p[i + 1] + p[j + 1]);
        }
      }
      if (nx * this.ga + ny * this.gb + nz <= 0) {
        if (o && o.cull) return false;
        nx = -nx; ny = -ny; nz = -nz;
      }
      const f = (o && o.flat ? 1 : this.lit(nx, ny, nz)) * (o && o.k ? o.k : 1);
      this.path(p);
      const ctx = this.ctx;
      const al = o && o.alpha != null ? o.alpha : 1;
      if (al !== 1) ctx.globalAlpha *= al;
      this.fillN(col, f, o && o.mat, nx, ny, nz);
      if (o && o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = Math.max(0.5, (o.lw || 1) * this.zoom); ctx.stroke(); }
      if (al !== 1) ctx.globalAlpha /= al;
      return true;
    },
    // unlit polygon
    fill(p, col, stroke, lw) {
      if (this.off) return;
      this.path(p);
      const ctx = this.ctx;
      if (col) {
        if (!TX || typeof col !== 'string' || col[0] !== '#') { ctx.fillStyle = col; ctx.fill(); } else {
          let nx = 0, ny = 0, nz = 0;
          for (let i = 0, n = p.length; i < n; i += 3) {
            const j = (i + 3) % n;
            nx += (p[i + 1] - p[j + 1]) * (p[i + 2] + p[j + 2]); ny += (p[i + 2] - p[j + 2]) * (p[i] + p[j]); nz += (p[i] - p[j]) * (p[i + 1] + p[j + 1]);
          }
          this.fillN(col, 1, null, nx, ny, nz);
        }
      }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(0.5, (lw || 1) * this.zoom); ctx.stroke(); }
    },
    // Fill the current path with colour col shaded by f, in a material of
    // G.classic.tex: o.mat, else G.mat, else the material of a known colour
    // (MATOF), else grain; 'none' plain. kind: 2 level (planks lie as a
    // deck there), 1 pitched, 0 upright; (hx, hy): the face's level
    // direction on screen (rows of planks or shingles follow it). The plain
    // fill, then the material's overlay (G.classic.tex.overlays: one
    // pattern per material, slope and scale, whatever the colour) over the
    // same path: in the static layers (cached sprites), in the static parts
    // drawn again over a moving one, and on the moving parts themselves at
    // the closest zooms (lod 2; below that a moving part is plain).
    fillM(col, f, mat, kind, hx, hy) {
      const ctx = this.ctx;
      ctx.fillStyle = shd(col, f); ctx.fill();
      if (!this.ov || (this.pass === ANIM && this.small())) return;
      mat = mat || this.mat || MATOF[col] || 'grain';
      if (mat === 'none') return;
      if (kind === 2 && mat === 'plank') mat = 'deck';
      const pt = this.ov.get(mat, TX.SLOPED[mat] ? (kind === 2 ? TX.slopeOf(this.ax, this.ay) : TX.slopeOf(hx, hy)) : 0);
      if (pt) { ctx.fillStyle = pt; ctx.fill(); }
    },
    // the same for a face of normal (nx, ny, nz) in the local frame
    fillN(col, f, mat, nx, ny, nz) {
      const c = nz * nz / (nx * nx + ny * ny + nz * nz || 1);
      this.fillM(col, f, mat, c > 0.92 ? 2 : c > 0.08 ? 1 : 0, -ny * this.ax + nx * this.bx, -ny * this.ay + nx * this.by);
    },
    // In the per-frame layer: no overlay below lod 2 (zoom 0.5 and out),
    // nor on a face smaller than AREA_MIN device px (the bounding box of
    // the path just built), where a few texels would show for the cost of
    // a second fill; the cached layers texture everything.
    small() { return this.lod < 2 || this.pa * this.ds * this.ds < AREA_MIN; },
    // a material overlay alone over the path just filled (a gradient)
    tx(mat, col, kind, hx, hy) {
      if (!this.ov || (this.pass === ANIM && this.small())) return;
      mat = mat || this.mat || MATOF[col] || 'grain';
      if (mat === 'none') return;
      const pt = this.ov.get(mat, TX.SLOPED[mat] ? TX.slopeOf(hx, hy) : 0);
      if (pt) { this.ctx.fillStyle = pt; this.ctx.fill(); }
    },
    // a shade dither (G.classic.tex shade1, shade2, lit1) over the path just built
    shadeOver(mat) {
      if (!this.ov || (this.cur && this.lod < 2)) return;
      const pt = this.ov.get(mat, 0);
      if (pt) { this.ctx.fillStyle = pt; this.ctx.fill(); }
    },
    // local axis-aligned box: top + the two viewer-facing sides. o {top:false, topColor, k, stroke}
    box(a0, b0, h0, a1, b1, h1, col, o) {
      if (this.off) return;
      if (a0 > a1) { const t = a0; a0 = a1; a1 = t; }
      if (b0 > b1) { const t = b0; b0 = b1; b1 = t; }
      const sa = this.ga > 0 ? 1 : -1, sb = this.gb > 0 ? 1 : -1;
      const aF = sa > 0 ? a1 : a0, bF = sb > 0 ? b1 : b0, k = (o && o.k) || 1;
      const ctx = this.ctx, st = o && o.stroke, al = o && o.alpha != null ? o.alpha : 1;
      if (al !== 1) ctx.globalAlpha *= al;
      if (h1 > h0) {
        const m = o && o.mat;
        // (timber narrower than half its height, a post: the grain runs up it)
        const wood = (m || this.mat || MATOF[col]) === 'plank', up = (h1 - h0) * this.vs * 0.5;
        this.path([aF, b0, h0, aF, b1, h0, aF, b1, h1, aF, b0, h1]);
        this.fillM(col, this.lit(sa, 0, 0) * k, wood && (b1 - b0) * this.sb < up ? 'vgrain' : m, 0, this.bx, this.by);
        if (st) { ctx.strokeStyle = st; ctx.lineWidth = Math.max(0.5, this.zoom * 0.7); ctx.stroke(); }
        this.path([a0, bF, h0, a1, bF, h0, a1, bF, h1, a0, bF, h1]);
        this.fillM(col, this.lit(0, sb, 0) * k, wood && (a1 - a0) * this.sa < up ? 'vgrain' : m, 0, this.ax, this.ay);
        if (st) ctx.stroke();
      }
      if (!o || o.top !== false) {
        this.path([a0, b0, h1, a1, b0, h1, a1, b1, h1, a0, b1, h1]);
        if (o && o.topColor) this.fillM(o.topColor, 1, o.topMat || o.mat, 2);
        else this.fillM(col, k, o && o.mat, 2);
        if (st) { ctx.strokeStyle = st; ctx.lineWidth = Math.max(0.5, this.zoom * 0.7); ctx.stroke(); }
      }
      if (al !== 1) ctx.globalAlpha /= al;
    },
    // vertical cylinder / frustum (r in metres). o {r1, top:false, topColor, flat, k, alpha, stroke}
    cyl(a, b, h0, h1, r, col, o) {
      if (this.off) return;
      const ctx = this.ctx;
      const x = this.sx(a, b), y0 = this.sy(a, b, h0), y1 = y0 - (h1 - h0) * this.hu;
      const r1 = o && o.r1 != null ? o.r1 : r, kk = 0.25 * SQ2 * this.rs;
      const rx = r * kk * this.hw, ry = r * kk * this.hh, rx1 = r1 * kk * this.hw, ry1 = r1 * kk * this.hh;
      const k = (o && o.k) || 1;
      const al = o && o.alpha != null ? o.alpha : 1;
      if (al !== 1) ctx.globalAlpha *= al;
      if (h1 > h0) {
        if (o && o.flat) ctx.fillStyle = shd(col, 0.9 * k);
        else {
          // A's stepped ramp across the drum: hard bands of shade (the
          // material's dither, laid over below, breaks their edges up)
          const mr = Math.max(rx, rx1, 0.5);
          ctx.fillStyle = cylRamp(ctx, x - mr, x + mr, col, k);
        }
        ctx.beginPath();
        ctx.moveTo(x - rx1, y1); ctx.lineTo(x - rx, y0);
        if (rx > 0) ctx.ellipse(x, y0, rx, ry, 0, Math.PI, 0, true); else ctx.lineTo(x, y0);
        ctx.lineTo(x + rx1, y1);
        if (rx1 > 0) ctx.ellipse(x, y1, rx1, ry1, 0, 0, Math.PI, true);
        ctx.closePath(); ctx.fill();
        this.pa = 2 * Math.max(rx, rx1) * (y0 - y1 + ry + ry1);
        this.tx(o && o.mat, col, 0, 1, 0);
        if (o && o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = Math.max(0.5, this.zoom * 0.7); ctx.stroke(); }
      }
      if (rx1 > 0 && (!o || o.top !== false)) {
        ctx.beginPath(); ctx.ellipse(x, y1, rx1, ry1, 0, 0, TAU);
        this.pa = 4 * rx1 * ry1;
        if (o && o.topColor) this.fillM(o.topColor, 1, o.topMat || o.mat, 2);
        else this.fillM(col, 1.08 * k, o && o.mat, 2);
      }
      if (al !== 1) ctx.globalAlpha /= al;
      const mr = Math.max(rx, rx1);
      bbAdd(x - mr, y1 - ry1, x + mr, y0 + ry);
    },
    // flat horizontal disc
    disc(a, b, h, r, col, stroke, lw, mat) {
      if (this.off) return;
      const ctx = this.ctx, x = this.sx(a, b), y = this.sy(a, b, h), kk = 0.25 * SQ2 * this.rs;
      const rx = r * kk * this.hw, ry = r * kk * this.hh;
      ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, TAU);
      this.pa = 4 * rx * ry;
      if (col) { if (rx > 2 && typeof col === 'string' && col[0] === '#') this.fillM(col, 1, mat, 2); else { ctx.fillStyle = col; ctx.fill(); } }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(0.5, (lw || 1) * this.zoom); ctx.stroke(); }
      bbAdd(x - rx, y - ry, x + rx, y + ry);
    },
    // shaded sphere (r in metres)
    ball(a, b, h, r, col, flat) {
      if (this.off) return;
      const ctx = this.ctx, x = this.sx(a, b), y = this.sy(a, b, h), rt = r * 0.25 * this.rs;
      const rx = SQ2 * rt * this.hw, ry = rt * Math.sqrt(2 * this.hh * this.hh + 16 * this.hu * this.hu);
      ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.3), Math.max(ry, 0.3), 0, 0, TAU);
      ctx.fillStyle = flat ? col : shd(col, 0.82); ctx.fill();
      if (!flat && rx > 1.5) {
        ctx.beginPath(); ctx.ellipse(x - rx * 0.18, y - ry * 0.2, rx * 0.66, ry * 0.66, 0, 0, TAU);
        ctx.fillStyle = shd(col, 1.06); ctx.fill();
        ctx.beginPath(); ctx.ellipse(x - rx * 0.35, y - ry * 0.4, rx * 0.22, ry * 0.2, 0, 0, TAU);
        ctx.fillStyle = shd(col, 1.35); ctx.fill();
      }
      bbAdd(x - rx, y - ry, x + rx, y + ry);
    },
    line(a0, b0, h0, a1, b1, h1, col, w) {
      if (this.off) return;
      const ctx = this.ctx;
      const x0 = this.sx(a0, b0), y0 = this.sy(a0, b0, h0), x1 = this.sx(a1, b1), y1 = this.sy(a1, b1, h1);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.5, (w || 1) * this.zoom); ctx.stroke();
      bbAdd(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1));
    },
    // tube: dark outline + body colour
    beam(a0, b0, h0, a1, b1, h1, col, w) {
      this.line(a0, b0, h0, a1, b1, h1, shd(col, 0.55), w + 1.2);
      this.line(a0, b0, h0, a1, b1, h1, col, w);
      // (a static tube's lit rim: a light line along its upper side, in the cached layers only)
      if (this.off || this.cur || this.pass === ANIM || w < 1.8 || this.lod < 1) return;
      const ctx = this.ctx, x0 = this.sx(a0, b0), y0 = this.sy(a0, b0, h0), x1 = this.sx(a1, b1), y1 = this.sy(a1, b1, h1);
      let nx = y0 - y1, ny = x1 - x0;
      const l = Math.hypot(nx, ny) || 1, o = w * this.zoom * 0.25;
      nx /= l; ny /= l;
      if (ny > 0) { nx = -nx; ny = -ny; }
      ctx.beginPath(); ctx.moveTo(x0 + nx * o, y0 + ny * o); ctx.lineTo(x1 + nx * o, y1 + ny * o);
      ctx.strokeStyle = shd(col, 1.3); ctx.lineWidth = Math.max(0.5, w * this.zoom * 0.28); ctx.stroke();
    },
    // batched segments: beginSeg(); seg(...)...; endSeg(col, w)
    beginSeg() { if (this.off) return; this.ctx.beginPath(); },
    seg(a0, b0, h0, a1, b1, h1) {
      if (this.off) return;
      const x0 = this.sx(a0, b0), y0 = this.sy(a0, b0, h0), x1 = this.sx(a1, b1), y1 = this.sy(a1, b1, h1);
      this.ctx.moveTo(x0, y0); this.ctx.lineTo(x1, y1);
      bbAdd(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1));
    },
    endSeg(col, w) { if (this.off) return; const c = this.ctx; c.strokeStyle = col; c.lineWidth = Math.max(0.5, (w || 1) * this.zoom); c.stroke(); },
    // polyline through local points (flat array)
    pline(p, col, w, closed) {
      if (this.off) return;
      const ctx = this.ctx;
      ctx.beginPath();
      for (let i = 0; i < p.length; i += 3) {
        const x = this.sx(p[i], p[i + 1]), y = this.sy(p[i], p[i + 1], p[i + 2]);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        bbAdd(x, y, x, y);
      }
      if (closed) ctx.closePath();
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.5, (w || 1) * this.zoom); ctx.stroke();
    },
    // small bright dot (bulbs, lamps); r in screen px at zoom 1
    dot(a, b, h, col, r) {
      if (this.off) return;
      const ctx = this.ctx, x = this.sx(a, b), y = this.sy(a, b, h), rr = Math.max(0.6, (r || 1) * this.zoom);
      ctx.fillStyle = col;
      ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    },
    // oriented box: centre c=[a,b,h], half-extent vectors X,Y,Z (local metres).
    // o.cols = {px,nx,py,ny,pz,nz} per-face colours; o.stroke
    ob(c, X, Y, Z, col, o) {
      if (this.off) return;
      const cols = o && o.cols;
      for (let f = 0; f < 6; f++) {
        const ax = f >> 1, sg = (f & 1) ? -1 : 1;
        const N = ax === 0 ? X : ax === 1 ? Y : Z, P = ax === 0 ? Y : ax === 1 ? Z : X, Q = ax === 0 ? Z : ax === 1 ? X : Y;
        const na = N[0] * sg, nb = N[1] * sg, nh = N[2] * sg;
        if (na * this.ga + nb * this.gb + nh <= 1e-6) continue;
        const ca = c[0] + na, cb = c[1] + nb, ch = c[2] + nh;
        const p = [
          ca - P[0] - Q[0], cb - P[1] - Q[1], ch - P[2] - Q[2],
          ca + P[0] - Q[0], cb + P[1] - Q[1], ch + P[2] - Q[2],
          ca + P[0] + Q[0], cb + P[1] + Q[1], ch + P[2] + Q[2],
          ca - P[0] + Q[0], cb - P[1] + Q[1], ch - P[2] + Q[2],
        ];
        const fc = cols ? cols[['px', 'nx', 'py', 'ny', 'pz', 'nz'][f]] || col : col;
        this.path(p);
        this.fillN(fc, this.lit(na, nb, nh) * ((o && o.k) || 1), o && o.mat, na, nb, nh);
        if (o && o.stroke) { this.ctx.strokeStyle = o.stroke; this.ctx.lineWidth = Math.max(0.5, this.zoom * 0.6); this.ctx.stroke(); }
      }
    },
    // A rider (A drew a head and shoulders): the fused person kit's figure
    // of the guest on that seat, cut off at the hips (G.rides.gfx.rider), so
    // the classic people track's look shows on the rides too.
    rider(a, b, h, seed, i, yaw) {
      if (this.off || this.lod < 1) return;
      this.figure(a, b, h - RIDER_DZ, i, yaw, false);
    },
    // a guest walking (the maze); fr: step frame
    walker(a, b, h, i, yaw, fr) {
      if (this.off || this.lod < 1) return;
      this.figure(a, b, h, i, yaw, true, fr);
    },
    figure(a, b, h, i, yaw, walk, fr) {
      const GF = GM.rides && GM.rides.gfx;
      if (!GF || !this.pen) return;
      const ids = this.ids, id = ids && ids.length ? ids[i % ids.length] : 900001 + (i | 0) * 7;
      const ka = 0.25 * this.sa, kb = 0.25 * this.sb;
      const x = a * ka * this.fx + b * kb * this.rx, y = a * ka * this.fy + b * kb * this.ry;
      const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0), hx = c * this.fx + s * this.rx, hy = c * this.fy + s * this.ry;
      const dir = Math.abs(hx) > Math.abs(hy) ? (hx > 0 ? 1 : 3) : (hy > 0 ? 2 : 0);
      if (this.ctx.isRecorder) this.ctx.rider(x, y, h * this.vs, id, this.lod < 2, dir, walk ? GF.WALK : GF.BUST, fr | 0);
      else GF.rider(this.pen, x, y, h * this.vs, id, this.lod < 2, dir, walk ? GF.WALK : GF.BUST, fr | 0);
    },
    // Text painted on a vertical plane: centre (a,b,h), horizontal unit
    // direction (ua,ub); height hm and max width wm in metres. Reads left to
    // right whichever side is seen.
    ptext(str, a, b, h, ua, ub, hm, wm, col, o) {
      if (this.off) return;
      if (!str) return;
      let ex = ua * this.ax + ub * this.bx, ey = ua * this.ay + ub * this.by;
      if (ex < 0) { ex = -ex; ey = -ey; }
      const ctx = this.ctx, x = this.sx(a, b), y = this.sy(a, b, h);
      const K = 16;                          // text units per metre
      ctx.save();
      ctx.translate(x, y);
      ctx.transform(ex / K, ey / K, 0, this.hu / K, 0, 0);
      let size = hm * K;
      ctx.font = (o && o.bold === false ? '' : 'bold ') + size + 'px ' + (o && o.font || FONT);
      const w = ctx.measureText(str).width;
      if (w > wm * K) { size *= wm * K / w; ctx.font = (o && o.bold === false ? '' : 'bold ') + size + 'px ' + (o && o.font || FONT); }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (o && o.outline) { ctx.lineWidth = size * 0.16; ctx.strokeStyle = o.outline; ctx.lineJoin = 'round'; ctx.strokeText(str, 0, size * 0.04); }
      ctx.fillStyle = col; ctx.fillText(str, 0, size * 0.04);
      ctx.restore();
    },
  };
  // the bands of a drum's stepped ramp: edges across it (0..1) and shades
  // (device px of the bounding box below which a per-frame face takes no overlay)
  const AREA_MIN = 2000;
  const CYL_X = [0, 0.1, 0.36, 0.56, 0.74, 0.88, 1], CYL_F = [0.93, 1.05, 0.95, 0.84, 0.73, 0.63], CYL_N = CYL_F.length;
  // The ramp of a drum from x0 to x1: one gradient object per ramp, kept (a gradient depends on its
  // numbers only, not on the context that made it), so a drum drawn again in the next frame reuses
  // it and the record of a ride that did not move is the same as the last one (animOnce).
  const RAMPS = new Map();
  function cylRamp(ctx, x0, x1, col, k) {
    const key = col + '|' + k + '|' + x0 + '|' + x1;
    let gr = RAMPS.get(key);
    if (gr) return gr;
    if (RAMPS.size > 3000) RAMPS.clear();
    gr = ctx.createLinearGradient(x0, 0, x1, 0);
    for (let i = 0; i < CYL_N; i++) {
      const c = shd(col, CYL_F[i] * k);
      gr.addColorStop(CYL_X[i], c); gr.addColorStop(CYL_X[i + 1], c);
    }
    RAMPS.set(key, gr);
    return gr;
  }
  const FONT = 'Verdana, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

  // ---------------------------------------------------------- pen adapter
  // set(): the local frame on pen p (footprint space, origin at the anchor):
  // (fx, fy) = map vector of +a, +b is +a turned a quarter clockwise on the
  // map (as A's dir + 1); sa, sb = tiles per 4 m along a and b (1 = A's own
  // size), vs = zu per metre of height; pass = the layer being drawn.
  Object.assign(G, {
    pen: null, rot: 0, sa: 1, sb: 1, vs: 1, rs: 1,
    pass: ALL, cur: 0, seen: false, off: false, occD: Infinity, ids: null, ds: 1, mat: null, ov: null, pa: 0,
    set(p, fx, fy, sa, sb, vs, pass) {
      const rot = p.rot;
      this.pen = p; this.ctx = p.ctx; this.rot = rot; this.zoom = 1; this.hw = 32; this.hh = 16;
      this.fx = fx; this.fy = fy; this.rx = -fy; this.ry = fx; this.dir = 0;
      const vv = VV[rot];
      this.ga = fx * vv[0] + fy * vv[1]; this.gb = this.rx * vv[0] + this.ry * vv[1];
      const ka = 0.25 * sa, kb = 0.25 * sb;
      this.ox = 0; this.oy = 0;
      this.ax = I.sx(fx * ka, fy * ka, rot); this.ay = I.sy(fx * ka, fy * ka, 0, rot);
      this.bx = I.sx(this.rx * kb, this.ry * kb, rot); this.by = I.sy(this.rx * kb, this.ry * kb, 0, rot);
      this.sa = sa; this.sb = sb; this.vs = vs; this.hu = 8 * vs; this.rs = Math.min(sa, sb);
      // detail by the zoom the picture is drawn at (A: zoom >= 1 all, >= 0.5 some)
      const m = this.ctx.getTransform ? this.ctx.getTransform() : null, k = m ? Math.hypot(m.a, m.b) / dpr() : 1;
      this.lod = k >= 0.99 ? 2 : k >= 0.49 ? 1 : 0;
      this.ds = m ? Math.hypot(m.a, m.b) || 1 : 1; this.mat = null; this.ov = TX ? TX.overlays(this.ds) : null;
      this.items.length = 0; this.pass = pass; this.cur = 0; this.seen = false; this.occD = Infinity; this.ids = null;
      this.upd();
      return this;
    },
    upd() {
      const p = this.pass;
      this.off = p === ALL ? false : p === ANIM ? !this.cur : this.cur ? true : p === BASE ? this.seen : !this.seen;
    },
    /** Mark what follows as moving (1) or static (0). */
    mv(on) { this.cur = on ? 1 : 0; if (on) this.seen = true; this.upd(); },
  });

  // Adapted from Lift Hill Tycoon (MIT), src/14_rideart.js:536-1936
  // (every cone here is a canopy or a tent: canvas by default, on a moving
  // canopy too; mat: another material, o.mat of G.face)
  function cone(G, a, b, r, h0, h1, n, c0, c1, rot, rTop, mat) {
    rTop = rTop || 0;
    const o = mat === 'canvas' || !mat ? CANVAS : { cull: true, mat };
    // fabric: per panel, a lit band by its leading rib and a dithered shadow
    // deepening toward the trailing one (the cloth sags between the ribs),
    // and a seam along every rib; all panels' bands in one fill per shade
    const fab = o === CANVAS && G.ov && G.lod >= (G.cur ? 2 : 1);
    const L = fab ? [[], [], []] : null;
    let seams = 0;
    for (let i = 0; i < n; i++) {
      const t0 = rot + i * TAU / n, t1 = rot + (i + 1) * TAU / n;
      const c = Math.cos(t0), s = Math.sin(t0), c2 = Math.cos(t1), s2 = Math.sin(t1);
      const p = rTop > 0
        ? [a + c * r, b + s * r, h0, a + c2 * r, b + s2 * r, h0, a + c2 * rTop, b + s2 * rTop, h1, a + c * rTop, b + s * rTop, h1]
        : [a + c * r, b + s * r, h0, a + c2 * r, b + s2 * r, h0, a, b, h1];
      if (!G.face(p, i & 1 ? c1 : c0, o) || !fab) continue;
      // a strip of the panel between the fractions u0 and u1 of its width
      const strip = (u0, u1) => {
        const q = (u, top) => {
          const x = c + (c2 - c) * u, y = s + (s2 - s) * u, rr = top ? rTop : r;
          return [a + x * rr, b + y * rr, top ? h1 : h0];
        };
        const A = q(u0, false), B = q(u1, false), C2 = q(u1, true), D = q(u0, true);
        return [A[0], A[1], A[2], B[0], B[1], B[2], C2[0], C2[1], C2[2], D[0], D[1], D[2]];
      };
      L[0].push(strip(0, 0.2)); L[1].push(strip(0.58, 0.84)); L[2].push(strip(0.84, 1));
      if (!seams) G.beginSeg();
      seams++;
      G.seg(a + c * r, b + s * r, h0, a + c * rTop, b + s * rTop, h1);
    }
    if (!seams) return;
    subPaths(G, L[0]); G.shadeOver('lit1');
    subPaths(G, L[1]); G.shadeOver('shade1');
    subPaths(G, L[2]); G.shadeOver('shade2');
    G.endSeg('rgba(40,20,10,0.35)', 0.6);
  }
  // several closed polygons (flat lists of local points) as one path
  function subPaths(G, list) {
    const ctx = G.ctx;
    ctx.beginPath();
    for (const p of list) {
      for (let i = 0; i < p.length; i += 3) {
        const x = G.sx(p[i], p[i + 1]), y = G.sy(p[i], p[i + 1], p[i + 2]);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.closePath();
    }
  }
  const CANVAS = { cull: true, mat: 'canvas' }, CANVAS_2 = { mat: 'canvas' }, SHINGLE_C = { cull: true, mat: 'shingle' }, CULL = { cull: true };
  // Striped vertical band around a cylinder (only the visible half)
  function band(G, a, b, r, h0, h1, n, c0, c1, rot, o) {
    for (let i = 0; i < n; i++) {
      const t0 = rot + i * TAU / n, t1 = rot + (i + 1) * TAU / n, tm = (t0 + t1) / 2;
      const nc = Math.cos(tm), ns = Math.sin(tm);
      if (G.facing(nc, ns, 0) <= 0) continue;
      const c = Math.cos(t0), s = Math.sin(t0), c2 = Math.cos(t1), s2 = Math.sin(t1);
      const p = [a + c * r, b + s * r, h0, a + c2 * r, b + s2 * r, h0, a + c2 * r, b + s2 * r, h1, a + c * r, b + s * r, h1];
      G.face(p, i & 1 ? c1 : c0, { n: [nc, ns, 0], k: o && o.k });
    }
  }
  // scalloped valance below a rim (visible half)
  // (fabric: the canopy's shadow dithered under the rim, a lit hem along the scallops)
  function valance(G, a, b, r, h0, drop, n, c0, c1, rot, mat) {
    const fab = (!mat || mat === 'canvas') && G.ov && G.lod >= (G.cur ? 2 : 1), under = fab ? [] : null;
    let hem = 0;
    for (let i = 0; i < n; i++) {
      const t0 = rot + i * TAU / n, t1 = rot + (i + 1) * TAU / n, tm = (t0 + t1) / 2;
      const nc = Math.cos(tm), ns = Math.sin(tm);
      if (G.facing(nc, ns, 0) <= 0) continue;
      const c = Math.cos(t0), s = Math.sin(t0), c2 = Math.cos(t1), s2 = Math.sin(t1);
      const p = [a + c * r, b + s * r, h0, a + c2 * r, b + s2 * r, h0, a + c2 * r, b + s2 * r, h0 - drop * 0.55,
        a + nc * r, b + ns * r, h0 - drop, a + c * r, b + s * r, h0 - drop * 0.55];
      if (!G.face(p, i & 1 ? c1 : c0, { n: [nc, ns, 0], mat: mat || 'canvas' }) || !fab) continue;
      const hu = h0 - drop * 0.22;
      under.push([a + c * r, b + s * r, h0, a + c2 * r, b + s2 * r, h0, a + c2 * r, b + s2 * r, hu, a + c * r, b + s * r, hu]);
      if (!hem) G.beginSeg();
      hem++;
      const e = drop * 0.1;
      G.seg(a + c * r, b + s * r, h0 - drop * 0.55 + e, a + nc * r, b + ns * r, h0 - drop + e);
      G.seg(a + nc * r, b + ns * r, h0 - drop + e, a + c2 * r, b + s2 * r, h0 - drop * 0.55 + e);
    }
    if (!hem) return;
    subPaths(G, under); G.shadeOver('shade2');
    G.endSeg('rgba(255,250,235,0.55)', 0.6);
  }
  // A turning canopy (cones, valance, a striped band: fabric with its
  // seams and shading) is a picture of its own per step of its turn: the
  // stripes repeat every two panels, so CAN_NB pictures of one view cover
  // every angle; a frame draws the picture (one image) in place of some
  // fifty faces and overlays. key: what the picture depends on besides the
  // view (colours, panels); n panels; r, lo, hi: the radius and the heights
  // (m) the drawing spans at H = 0; H: its height now (the picture is
  // moved up by it); fn(G, th, H) draws it. Only the moving layer at the
  // closest zooms takes pictures (elsewhere fn draws at once), a few new
  // ones a frame (fn draws at once meanwhile), kept within CAN_BYTES.
  const CAN = new Map(), CAN_NB = 12, CAN_BYTES = 12 << 20, CAN_FRAME = 2;
  let canBytes = 0, canFrame = -1, canMade = 0, canGen = 0;
  function canopy(G, key, th, n, r, lo, hi, H, fn) {
    if (G.off) return;
    const ctx = G.ctx, m = ctx.getTransform ? ctx.getTransform() : null;
    if (!G.cur || G.lod < 2 || !m || m.b || m.c || !GM.gfx || !GM.gfx.makeCanvas) { fn(G, th, H); return; }
    const per = 2 * TAU / n, st = per / CAN_NB, step = Math.round((((th % per) + per) % per) / st) % CAN_NB;
    const ds = m.a, k = key + '|' + G.rot + '|' + G.fx + ',' + G.fy + '|' + G.sa + ',' + G.sb + ',' + G.vs + '|' + Math.round(ds * 64) + '|' + step;
    // the box of the drawing at H = 0, local px (the anchor at 0, 0)
    const kk = 0.25 * SQ2 * G.rs, rx = r * kk * G.hw + 3, ry = r * kk * G.hh + 3;
    const x0 = -rx, y0 = -hi * G.hu - 3, w = 2 * rx, h = (hi - lo) * G.hu + ry + 6;
    let e = CAN.get(k);
    if (e) { CAN.delete(k); CAN.set(k, e); } else {
      if (GM.sprites && GM.sprites.inFrame && GM.sprites.inFrame()) {
        const fr = GM.sprites.frame;
        if (fr !== canFrame) { canFrame = fr; canMade = 0; }
        if (canMade >= CAN_FRAME) { fn(G, th, H); return; }
        canMade++;
      }
      const cw = Math.ceil(w * ds), ch = Math.ceil(h * ds), cv = GM.gfx.makeCanvas(cw, ch), c2 = cv.getContext('2d');
      c2.setTransform(ds, 0, 0, ds, -x0 * ds, -y0 * ds);
      const sv = [G.ctx, G.cur, G.pass, G.off, G.ox, G.oy];
      G.ctx = c2; G.cur = 0; G.pass = ALL; G.off = false; G.ox = 0; G.oy = 0;
      try { fn(G, step * st, 0); } finally { G.ctx = sv[0]; G.cur = sv[1]; G.pass = sv[2]; G.off = sv[3]; G.ox = sv[4]; G.oy = sv[5]; }
      e = { cv, b: cw * ch * 4 };
      CAN.set(k, e); canBytes += e.b; canGen++;
      for (const [q, v] of CAN) { if (canBytes <= CAN_BYTES) break; CAN.delete(q); canBytes -= v.b; }
    }
    // (on whole device px: the picture maps one to one)
    const dx = Math.round(m.a * (G.ox + x0) + m.e), dy = Math.round(m.d * (G.oy + y0 - H * G.hu) + m.f);
    ctx.drawImage(e.cv, (dx - m.e) / m.a, (dy - m.f) / m.d, e.cv.width / ds, e.cv.height / ds);
  }
  // bulbs around a circle (visible half), chasing when `chase` >= 0
  function bulbs(G, a, b, r, h, n, rot, chase) {
    if (G.lod < 2) return;
    for (let i = 0; i < n; i++) {
      const t = rot + i * TAU / n, c = Math.cos(t), s = Math.sin(t);
      if (G.facing(c, s, 0) < -0.2) continue;
      const on = chase < 0 ? true : ((i + chase) % 3) !== 0;
      G.dot(a + c * r, b + s * r, h, on ? PAL.bulb : PAL.bulbOff, 0.9);
    }
  }
  // lattice column (square, half-width w) from h0 to h1: box + braces
  function lattice(G, a, b, w, h0, h1, col, step) {
    G.box(a - w, b - w, h0, a + w, b + w, h1, col, { k: 0.9 });
    if (G.lod < 1) return;
    const sa = G.ga > 0 ? 1 : -1, sb = G.gb > 0 ? 1 : -1;
    G.beginSeg();
    for (let h = h0; h < h1 - 0.1; h += step) {
      const h2 = Math.min(h1, h + step);
      G.seg(a + sa * w, b - w, h, a + sa * w, b + w, h2); G.seg(a + sa * w, b + w, h, a + sa * w, b - w, h2);
      G.seg(a - w, b + sb * w, h, a + w, b + sb * w, h2); G.seg(a + w, b + sb * w, h, a - w, b + sb * w, h2);
    }
    G.endSeg(shd(col, 0.55), 0.8);
  }
  // open truss tower (square, half-width w): see-through braces between 4
  // corner posts; back braces first, front ones last
  function truss(G, w, h0, h1, col, step) {
    const sa = G.ga > 0 ? 1 : -1, sb = G.gb > 0 ? 1 : -1, pw = Math.max(0.12, w * 0.14);
    const face = (fa, fb, front) => {
      G.beginSeg();
      for (let h = h0; h < h1 - 0.05; h += step) {
        const h2 = Math.min(h1, h + step);
        if (fa) { G.seg(fa * w, -w, h, fa * w, w, h2); G.seg(fa * w, w, h, fa * w, -w, h2); G.seg(fa * w, -w, h2, fa * w, w, h2); }
        else { G.seg(-w, fb * w, h, w, fb * w, h2); G.seg(w, fb * w, h, -w, fb * w, h2); G.seg(-w, fb * w, h2, w, fb * w, h2); }
      }
      G.endSeg(front ? shd(col, 0.8) : shd(col, 0.55), front ? 1.1 : 0.9);
    };
    if (G.lod >= 1) { face(-sa, 0, false); face(0, -sb, false); }
    G.box(-w * 0.8, -w * 0.8, h0, w * 0.8, w * 0.8, h1, shd(col, 0.35), { alpha: 0.5, k: 1 });
    for (const [pa, pb] of [[-sa, -sb], [sa, -sb], [-sa, sb], [sa, sb]]) G.box(pa * w - pw, pb * w - pw, h0, pa * w + pw, pb * w + pw, h1, col);
    if (G.lod >= 1) { face(sa, 0, true); face(0, sb, true); }
  }
  // side-view pennant flag at the top of a pole
  function flag(G, a, b, h, len, col, rt, yaw) {
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    const wv = Math.sin(rt * 5 + a) * 0.25;
    G.line(a, b, h - 1.2, a, b, h + 0.3, PAL.dark, 0.8);
    G.face([a, b, h + 0.3, a + c * len, b + s * len, h + wv, a, b, h - 0.5], col, { k: 1.05 });
  }

  // --------------------------------------------------------------------------
  // Flat ride art. Each entry: {top (visual height HU), over (m beyond the
  // footprint), smoke [a,b,h], pose(ride, ph, env) -> number[], draw(G, P, ride, c, env)}
  // --------------------------------------------------------------------------
  const FLAT = {};

  // ---- merry-go-round -------------------------------------------------------
  const HORSE = [-1.05, 0.95, -0.8, 1.2, -0.4, 1.32, 0.15, 1.3, 0.42, 1.55, 0.6, 1.95, 0.72, 2.05, 0.78, 1.9, 1.0, 1.72, 1.14, 1.55,
    1.0, 1.46, 0.74, 1.54, 0.6, 1.26, 0.64, 1.02, 0.96, 0.92, 1.04, 0.72, 0.9, 0.68, 0.72, 0.84, 0.5, 0.82, 0.46, 0.35, 0.54, 0.12,
    0.36, 0.12, 0.32, 0.8, -0.45, 0.82, -0.52, 0.35, -0.42, 0.12, -0.6, 0.12, -0.74, 0.5, -0.8, 0.92, -0.9, 1.02];
  const HORSE_COLS = ['#f6f0e2', '#e6c89a', '#f6f0e2', '#7a5a44', '#f6f0e2', '#c9ccd4', '#f6f0e2', '#e6c89a'];
  function horse(G, a, b, h, ta, tb, body, saddle) {
    const p = new Array(HORSE.length / 2 * 3);
    for (let i = 0, j = 0; i < HORSE.length; i += 2, j += 3) {
      const s = HORSE[i];
      p[j] = a + s * ta; p[j + 1] = b + s * tb; p[j + 2] = h + HORSE[i + 1];
    }
    G.face(p, body, { n: [-tb, ta, 0], stroke: G.lod >= 2 ? shd(body, 0.5) : null, lw: 0.6 });
    if (G.lod >= 1) {
      const q = [];
      for (const [s, y] of [[-0.35, 1.36], [0.14, 1.34], [0.12, 1.08], [-0.33, 1.1]]) q.push(a + s * ta, b + s * tb, h + y);
      G.face(q, saddle, { n: [-tb, ta, 0] });
    }
  }
  FLAT.carousel = {
    top: 10.6, smoke: [0, 0, 3],
    pose(r, ph) {
      const th = ph.running ? TAU * optVal(r, 'rotations', 5) * runS(ph.progress, 0.2) : 0;
      return [q3(th % TAU), ph.riders];
    },
    draw(G, P, r, c, e) {
      const th = P[0], riders = P[1];
      G.cyl(0, 0, 0, 0.45, 5.9, c[2], { k: 0.92 });
      G.cyl(0, 0, 0.45, 0.95, 5.6, c[0], { topColor: U.mix(c[1], '#f6ecd6', 0.55) });
      G.mv(1);
      // floor boards
      if (G.lod >= 2) {
        G.beginSeg();
        for (let i = 0; i < 16; i++) { const t = th + i * TAU / 16; G.seg(Math.cos(t) * 1.3, Math.sin(t) * 1.3, 0.95, Math.cos(t) * 5.5, Math.sin(t) * 5.5, 0.95); }
        G.endSeg(shd(c[1], 0.7), 0.5);
      }
      const running = e.running;
      for (let i = 0; i < 16; i++) {
        const outer = i < 8, rr = outer ? 4.4 : 2.85, t = th + (outer ? i : i - 8 + 0.5) * TAU / 8;
        const a = Math.cos(t) * rr, b = Math.sin(t) * rr;
        G.push(G.dep(a, b, 0), () => {
          const ta = -Math.sin(t), tb = Math.cos(t);
          const bob = 0.35 * Math.sin(th * 3 + i * 1.9) + (running ? 0 : 0);
          const hb = 1.15 + bob + (outer ? 0 : 0.3);
          G.line(a, b, 0.95, a, b, 6.5, PAL.gold, 1.4);
          horse(G, a, b, hb, ta, tb, HORSE_COLS[i & 7], i & 1 ? c[0] : c[1]);
          const seat = (i * 5) % 16;
          if (seat < riders) G.rider(a - ta * 0.1, b - tb * 0.1, hb + 1.3, r.id | 0, i, t + HP, false);
        });
      }
      G.push(0, () => {
        G.cyl(0, 0, 0.95, 6.8, 1.25, PAL.cream);
        if (G.lod >= 1) {
          for (let k = 0; k < 8; k++) {
            const t = th + k * TAU / 8, cc = Math.cos(t), ss = Math.sin(t);
            if (G.facing(cc, ss, 0) <= 0.1) continue;
            G.face([cc * 1.27 - ss * 0.35, ss * 1.27 + cc * 0.35, 1.6, cc * 1.27 + ss * 0.35, ss * 1.27 - cc * 0.35, 1.6,
              cc * 1.27 + ss * 0.35, ss * 1.27 - cc * 0.35, 5.3, cc * 1.27 - ss * 0.35, ss * 1.27 + cc * 0.35, 5.3], '#bfe3f4', { n: [cc, ss, 0], k: 1.1 });
          }
          G.cyl(0, 0, 5.9, 6.2, 1.3, PAL.gold, { top: false });
          G.cyl(0, 0, 1.0, 1.3, 1.3, PAL.gold, { top: false });
        }
      });
      G.flush();
      canopy(G, 'car|' + c[0] + c[1], th, 16, 6.1, 5.7, 8.7, 0, (G, t) => {
        cone(G, 0, 0, 6.05, 6.5, 8.7, 16, c[0], PAL.white, t);
        valance(G, 0, 0, 6.05, 6.5, 0.8, 16, c[1], c[0], t);
      });
      bulbs(G, 0, 0, 6.08, 6.05, 16, th, running ? Math.floor(e.rt * 6) % 3 : -1);
      G.ball(0, 0, 8.9, 0.35, PAL.gold);
      flag(G, 0, 0, 10.0, 1.3, c[1], e.rt, 0.6);
    },
  };

  // ---- ferris wheel -------------------------------------------------------------
  FLAT.ferris = {
    top: 16.5, smoke: [0, 0, 8.2],
    pose(r, ph) {
      const th = ph.running ? TAU * optVal(r, 'rotations', 2) * runS(ph.progress, 0.12) : 0;
      return [q3(th % TAU), ph.riders];
    },
    draw(G, P, r, c, e) {
      const th = P[0], riders = P[1], HC = 8.3, RW = 6.5;
      const near = G.gb > 0 ? 1 : -1;
      // base platform + stairs
      G.box(-2.4, -1.9, 0, 2.4, 1.9, 0.5, PAL.concrete, { k: 0.95 });
      G.box(-1.2, -1.2, 0.5, 1.2, 1.2, 0.8, c[2], { k: 0.85 });
      const frame = side => {
        const bb = side * 2.4, bf = side * 3.1;
        G.box(-5.2, bf - 0.4, 0, -4.4, bf + 0.4, 0.4, PAL.concrete);
        G.box(4.4, bf - 0.4, 0, 5.2, bf + 0.4, 0.4, PAL.concrete);
        G.beam(-4.8, bf, 0.4, 0, bb, HC, c[2], 2.2);
        G.beam(4.8, bf, 0.4, 0, bb, HC, c[2], 2.2);
        G.beam(-2.4, (bf + bb) / 2 + side * 0.05, HC * 0.5, 2.4, (bf + bb) / 2 + side * 0.05, HC * 0.5, c[2], 1.2);
      };
      const rim = side => {
        const bb = side * 1.15, pts = [];
        for (let i = 0; i <= 36; i++) { const t = th + i * TAU / 36; pts.push(Math.cos(t) * RW, bb, HC + Math.sin(t) * RW); }
        G.pline(pts, shd(c[0], 0.6), 3.2); G.pline(pts, c[0], 2);
        G.beginSeg();
        for (let i = 0; i < 12; i++) {
          const t = th + i * TAU / 12, t2 = th + (i + 0.5) * TAU / 12;
          G.seg(0, side * 0.6, HC, Math.cos(t) * RW, bb, HC + Math.sin(t) * RW);
          G.seg(Math.cos(t) * RW * 0.55, bb, HC + Math.sin(t) * RW * 0.55, Math.cos(t2) * RW * 0.55, bb, HC + Math.sin(t2) * RW * 0.55);
        }
        G.endSeg(c[1], 0.9);
        if (G.lod >= 2 && side === near) {
          for (let i = 0; i < 24; i++) {
            const t = th + i * TAU / 24;
            const on = !e.running || ((i + Math.floor(e.rt * 5)) % 4) !== 0;
            G.dot(Math.cos(t) * RW, bb + side * 0.05, HC + Math.sin(t) * RW, on ? PAL.bulb : PAL.bulbOff, 0.8);
          }
        }
      };
      frame(-near);
      G.mv(1);
      rim(-near);
      // gondolas (between the rims), sorted along the wheel
      for (let i = 0; i < 12; i++) {
        const t = th + i * TAU / 12, a = Math.cos(t) * RW, h = HC + Math.sin(t) * RW;
        G.push(G.dep(a, 0, h), () => {
          G.line(a, 0, h, a, 0, h - 0.5, PAL.dark, 1);
          const hb = h - 2.2, col = i & 1 ? c[1] : c[0];
          G.box(a - 0.6, -0.85, hb, a + 0.6, 0.85, hb + 0.8, col, { k: 0.95 });
          const n = (i * 7) % 12;
          if (n < riders) { G.rider(a, -0.35, hb + 0.55, r.id | 0, i * 2, near > 0 ? HP : -HP, false); G.rider(a, 0.35, hb + 0.55, r.id | 0, i * 2 + 1, near > 0 ? HP : -HP, false); }
          G.line(a - 0.45, near * 0.75, hb + 0.8, a - 0.45, near * 0.75, h - 0.5, PAL.dark, 0.7);
          G.line(a + 0.45, near * 0.75, hb + 0.8, a + 0.45, near * 0.75, h - 0.5, PAL.dark, 0.7);
          G.box(a - 0.72, -0.95, h - 0.62, a + 0.72, 0.95, h - 0.45, PAL.white, { k: 1 });
        });
      }
      G.flush();
      G.line(0, -2.5, HC, 0, 2.5, HC, PAL.dark, 2.2);
      rim(near);
      G.ball(0, near * 1.2, HC, 0.55, c[1]);
      G.mv(0);
      frame(near);
    },
  };

  // ---- boat hull shared by the swinging ship and the inverter -----------------
  // Builds hull faces of a boat of half-length L, half-beam W; `tf` maps a
  // boat-local point (s along, w across, y up; deck centre = origin) to local
  // ride coordinates, `tn` maps a boat-local direction.
  function boat(G, o) {
    const L = o.L, W = o.W, NS = 8, tf = o.tf, tn = o.tn;
    const secY = [], secW = [], secK = [];
    for (let i = 0; i <= NS; i++) {
      const s = -L + 2 * L * i / NS, u = Math.abs(s) / L;
      secY.push(o.sheer * Math.pow(u, 2.2) + o.gun);       // gunwale height above deck
      secK.push(-o.depth + o.depth * 0.75 * Math.pow(u, 3)); // keel
      secW.push(W * Math.max(0.08, 1 - Math.pow(u, 2.3)));
    }
    const S_ = i => -L + 2 * L * i / NS;
    // pts of the section i at profile index j: 0 gun+, 1 bilge+, 2 keel, 3 bilge-, 4 gun-
    const sp = (i, j) => {
      const s = S_(i), y = secY[i], k = secK[i], w = secW[i];
      const mid = k + (y - k) * 0.5;
      switch (j) {
        case 0: return tf(s, w, y);
        case 1: return tf(s, w * 0.82, mid);
        case 2: return tf(s, 0, k);
        case 3: return tf(s, -w * 0.82, mid);
        default: return tf(s, -w, y);
      }
    };
    const up = tn(0, 0, 1), side = tn(0, 1, 0);
    const deckVis = G.facing(up[0], up[1], up[2]) > 0;
    const nearSide = G.facing(side[0], side[1], side[2]) > 0 ? 1 : -1;
    const P = [];
    for (let i = 0; i <= NS; i++) { const row = []; for (let j = 0; j < 5; j++) row.push(sp(i, j)); P.push(row); }
    const quad = (A, B, C, D, col, k, cull) => G.face([A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], D[0], D[1], D[2]], col, { cull, k, mat: o.hullMat });
    // far inner bulwark (visible above the deck)
    const farJ = nearSide > 0 ? 4 : 0;
    const deckAt = (i, sgn) => tf(S_(i), sgn * secW[i] * 0.92, 0);
    if (deckVis) {
      for (let i = 0; i < NS; i++) quad(P[i][farJ], P[i + 1][farJ], deckAt(i + 1, farJ === 0 ? 1 : -1), deckAt(i, farJ === 0 ? 1 : -1), o.inner, 0.8, false);
      const dp = [];
      for (let i = 0; i <= NS; i++) { const q = deckAt(i, 1); dp.push(q[0], q[1], q[2]); }
      for (let i = NS; i >= 0; i--) { const q = deckAt(i, -1); dp.push(q[0], q[1], q[2]); }
      // (its own planks drawn below at the closest zoom: a painted grain under them)
      G.face(dp, o.deck, { n: up, mat: 'grain' });
      if (G.lod >= 2) {
        G.beginSeg();
        for (let k = -2; k <= 2; k++) {
          const a = tf(-L * 0.8, k * W * 0.3, 0.01), b = tf(L * 0.8, k * W * 0.3, 0.01);
          G.seg(a[0], a[1], a[2], b[0], b[1], b[2]);
        }
        G.endSeg(shd(o.deck, 0.75), 0.5);
      }
      if (o.onDeck) o.onDeck();
    }
    // outer hull faces (culled)
    for (let i = 0; i < NS; i++) {
      for (let j = 0; j < 4; j++) {
        const col = j === 0 || j === 3 ? o.hull : o.hull2;
        const A = P[i][j], B = P[i + 1][j], C = P[i + 1][j + 1], D = P[i][j + 1];
        // outward normal via cross product of (B-A) x (D-A) orientation check
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
        let na = uy * vz - uz * vy, nb = uz * vx - ux * vz, nh = ux * vy - uy * vx;
        // orient outward: compare with the section's centre direction
        const mid = tf((S_(i) + S_(i + 1)) / 2, 0, (secY[i] + secK[i]) / 2);
        const fa = (A[0] + C[0]) / 2 - mid[0], fb = (A[1] + C[1]) / 2 - mid[1], fh = (A[2] + C[2]) / 2 - mid[2];
        if (na * fa + nb * fb + nh * fh < 0) { na = -na; nb = -nb; nh = -nh; }
        if (G.facing(na, nb, nh) <= 0) continue;
        G.face([A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], D[0], D[1], D[2]], col, { n: [na, nb, nh], mat: o.hullMat });
      }
    }
    // gunwale stripe + shields on the near side
    if (G.lod >= 1) {
      const pts = [];
      for (let i = 0; i <= NS; i++) { const q = tf(S_(i), nearSide * secW[i] * 1.0, secY[i] - 0.3); pts.push(q[0], q[1], q[2]); }
      G.pline(pts, o.stripe, 2.2);
      if (o.shields && G.lod >= 2) {
        for (let i = 1; i < NS; i++) {
          const q = tf(S_(i), nearSide * secW[i] * 1.02, secY[i] - 0.55);
          G.ball(q[0], q[1], q[2], 0.42, i & 1 ? PAL.gold : o.stripe, true);
        }
      }
    }
    return { deckVis, nearSide };
  }

  // ---- swinging ship ------------------------------------------------------------------
  FLAT.ship = {
    top: 16, smoke: [0, 0, 3],
    pose(r, ph) {
      let al = 0;
      if (ph.running) {
        const p = ph.progress, n = optVal(r, 'swings', 10);
        al = 1.2 * env(p, 0.3) * Math.sin(Math.PI * n * p);
      }
      return [q3(al), ph.riders];
    },
    draw(G, P, r, c, e) {
      const al = P[0], riders = P[1], HP_ = 11.4, ARM = 7.6;
      const near = G.gb > 0 ? 1 : -1;
      const ca = Math.cos(al), sa = Math.sin(al);
      const tf = (s, w, y) => { const hy = y - ARM; return [s * ca - hy * sa, w, HP_ + s * sa + hy * ca]; };
      const tn = (s, w, y) => [s * ca - y * sa, w, s * sa + y * ca];
      G.box(-5.5, -3.6, 0, 5.5, 3.6, 0.55, PAL.concrete, { k: 0.95 });
      G.box(-4.6, -2.2, 0.55, 4.6, 2.2, 0.8, PAL.wood, { k: 0.85 });
      const frame = side => {
        const bf = side * 4.9, bt = side * 3.9;
        G.beam(-7.6, bf, 0, 0, bt, HP_ + 0.3, c[2], 3);
        G.beam(7.6, bf, 0, 0, bt, HP_ + 0.3, c[2], 3);
        G.beam(-3.8, (bf + bt) / 2, HP_ * 0.5, 3.8, (bf + bt) / 2, HP_ * 0.5, c[2], 1.6);
        G.box(-8.1, bf - 0.5, 0, -7.1, bf + 0.5, 0.5, PAL.concrete); G.box(7.1, bf - 0.5, 0, 8.1, bf + 0.5, 0.5, PAL.concrete);
      };
      const arms = side => {
        for (const s of [-2.6, 2.6]) {
          const q = tf(s, side * 1.9, 0.9);
          G.beam(0, side * 2.3, HP_, q[0], q[1], q[2], c[2], 1.8);
        }
      };
      frame(-near);
      G.mv(1);
      arms(-near);
      G.line(0, -4.2, HP_ + 0.1, 0, 4.2, HP_ + 0.1, PAL.dark, 2.4);
      const deckRiders = () => {
        for (let row = 0; row < 5; row++) {
          const s = -3.6 + row * 1.8;
          for (let k = 0; k < 4; k++) {
            const idx = row * 4 + k;
            if (((idx * 7) % 20) >= riders) continue;
            const q = tf(s, -1.05 + k * 0.7, 0.3);
            G.rider(q[0], q[1], q[2], r.id | 0, idx, al > 0.3 ? 0 : al < -0.3 ? Math.PI : 0, Math.abs(al) > 0.6);
          }
          const b0 = tf(s + 0.35, -1.6, 0.55), b1 = tf(s + 0.35, 1.6, 0.55);
          G.line(b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], PAL.woodDark, 1.2);
        }
      };
      boat(G, {
        L: 6.6, W: 2.0, sheer: 1.5, gun: 0.5, depth: 2.0, tf, tn,
        hull: c[0], hull2: shd(c[0], 0.82), inner: shd(c[0], 0.7), deck: PAL.wood, stripe: c[1], shields: true, hullMat: 'plank',
        onDeck: deckRiders,
      });
      // dragon head & tail (centre plane)
      const neck = [[6.1, 1.2], [6.9, 2.4], [7.2, 3.5], [7.9, 3.8], [8.1, 3.45], [7.5, 3.15], [7.0, 2.1], [6.4, 0.9]];
      const tail = [[-6.1, 1.2], [-6.8, 2.2], [-7.4, 2.9], [-7.0, 3.3], [-6.5, 2.6], [-6.2, 2.0], [-5.8, 1.0]];
      for (const poly of [neck, tail]) {
        const p = [];
        for (const [s, y] of poly) { const q = tf(s, 0, y); p.push(q[0], q[1], q[2]); }
        G.face(p, c[1], { n: [0, 1, 0], stroke: G.lod >= 2 ? shd(c[1], 0.5) : null, lw: 0.6 });
      }
      if (G.lod >= 2) { const q = tf(7.55, 0, 3.55); G.dot(q[0], q[1], q[2], '#ffe060', 0.8); }
      arms(near);
      G.mv(0);
      frame(near);
    },
  };

  // ---- looping galleon (inverterShip) ------------------------------------------------------------
  FLAT.inverterShip = {
    top: 16, smoke: [0, 0, 2.5],
    pose(r, ph) {
      let al = 0;
      if (ph.running) {
        const p = ph.progress, n = Math.max(2, Math.round(optVal(r, 'swings', 7) / 2));
        if (p < 0.3) { const u = p / 0.3; al = Math.PI * 0.95 * smooth(u * 1.1) * Math.sin(TAU * n * u); }
        else if (p < 0.7) { const u = (p - 0.3) / 0.4, k = 3; al = TAU * k * u + 0.55 * Math.sin(TAU * k * u); }
        else { const u = (p - 0.7) / 0.3; al = Math.PI * 0.95 * smooth(1 - u) * Math.sin(TAU * n * u); }
      }
      let a = al % TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU;
      return [q3(a), ph.riders];
    },
    draw(G, P, r, c, e) {
      const al = P[0], riders = P[1], HP_ = 8.6, ARM = 5.4;
      const near = G.gb > 0 ? 1 : -1;
      const ca = Math.cos(al), sa = Math.sin(al);
      const tf = (s, w, y) => { const hy = y - ARM; return [s * ca - hy * sa, w, HP_ + s * sa + hy * ca]; };
      const tn = (s, w, y) => [s * ca - y * sa, w, s * sa + y * ca];
      G.box(-4.4, -3.2, 0, 4.4, 3.2, 0.5, PAL.concrete, { k: 0.95 });
      const frame = side => {
        const bf = side * 4.4, bt = side * 3.5;
        G.box(-6.1, bf - 0.5, 0, -5.1, bf + 0.5, 0.5, PAL.concrete); G.box(5.1, bf - 0.5, 0, 6.1, bf + 0.5, 0.5, PAL.concrete);
        G.beam(-5.6, bf, 0.5, 0, bt, HP_ + 0.6, c[2], 4.6);
        G.beam(5.6, bf, 0.5, 0, bt, HP_ + 0.6, c[2], 4.6);
        G.beam(-3.0, (bf + bt) / 2, HP_ * 0.45, 3.0, (bf + bt) / 2, HP_ * 0.45, c[2], 2.2);
        G.box(-0.6, bt - 0.45, HP_ - 0.6, 0.6, bt + 0.45, HP_ + 1.0, c[1], { k: 0.9 });
      };
      const arm = side => {
        const q0 = tf(-2.2, side * 1.75, 0.8), q1 = tf(2.2, side * 1.75, 0.8), cw = tf(0, side * 1.9, ARM + 3.0);
        G.beam(0, side * 2.3, HP_, q0[0], q0[1], q0[2], c[2], 2);
        G.beam(0, side * 2.3, HP_, q1[0], q1[1], q1[2], c[2], 2);
        G.beam(0, side * 2.3, HP_, cw[0], cw[1], cw[2], c[2], 2.4);
        const X = tn(0.9, 0, 0), Z = tn(0, 0, 0.7);
        G.ob(cw, X, [0, 0.45, 0], Z, PAL.dark);
      };
      frame(-near);
      G.mv(1);
      arm(-near);
      G.line(0, -3.6, HP_, 0, 3.6, HP_, PAL.dark, 2.6);
      const inv = Math.abs(al) > 1.9;
      boat(G, {
        L: 4.4, W: 1.8, sheer: 0.7, gun: 0.55, depth: 1.5, tf, tn,
        hull: c[0], hull2: shd(c[0], 0.8), inner: PAL.dark, deck: '#8a8f98', stripe: c[1], shields: false, hullMat: 'metal',
        onDeck: inv ? null : () => {
          for (let row = 0; row < 3; row++) {
            const s = -2.6 + row * 2.6;
            for (let k = 0; k < 4; k++) {
              const idx = row * 4 + k;
              if (((idx * 5) % 12) >= riders) continue;
              const q = tf(s, -1.1 + k * 0.73, 0.35);
              G.rider(q[0], q[1], q[2], r.id | 0, idx, 0, Math.abs(al) > 0.8);
            }
            const q0 = tf(s + 0.45, -1.6, 0.05), q1 = tf(s + 0.45, 1.6, 0.9);
            G.line(q0[0], q0[1], q1[2], q1[0], q1[1], q1[2], PAL.dark, 1.2);
          }
        },
      });
      arm(near);
      G.mv(0);
      frame(near);
    },
  };

  // ---- spiral slide ------------------------------------------------------------
  FLAT.slide = {
    top: 14, smoke: [0, 0, 2],
    pose(r, ph) { return [ph.running ? q3(ph.progress) : -1, ph.riders]; },
    draw(G, P, r, c, e) {
      const p = P[0], riders = P[1], RI = 1.95, RO = 3.3, H0 = 10.0, H1 = 0.9, TURNS = 2.25, NSEG = 30, T0 = -0.3;
      G.box(-3.8, -3.8, 0, 3.8, 3.8, 0.3, PAL.concrete, { k: 0.95 });
      const ang = u => T0 - TAU * TURNS * u, hgt = u => H0 - (H0 - H1) * u;
      // slide segments
      for (let i = 0; i < NSEG; i++) {
        const u0 = i / NSEG, u1 = (i + 1) / NSEG, t0 = ang(u0), t1 = ang(u1), h0 = hgt(u0), h1 = hgt(u1);
        const tm = (t0 + t1) / 2, rm = (RI + RO) / 2;
        G.push(G.dep(Math.cos(tm) * rm, Math.sin(tm) * rm, 0) + 0.001 * (H0 - (h0 + h1) / 2), () => {
          const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
          G.face([c0 * RI, s0 * RI, h0, c1 * RI, s1 * RI, h1, c1 * RO, s1 * RO, h1 + 0.35, c0 * RO, s0 * RO, h0 + 0.35], U.mix(c[0], '#ffffff', 0.25), { k: 1 });
          const nc = Math.cos(tm), ns = Math.sin(tm);
          if (G.facing(nc, ns, 0) > 0) G.face([c0 * RO, s0 * RO, h0 - 0.25, c1 * RO, s1 * RO, h1 - 0.25, c1 * RO, s1 * RO, h1 + 0.75, c0 * RO, s0 * RO, h0 + 0.75], c[0], { n: [nc, ns, 0] });
          else G.face([c0 * RI, s0 * RI, h0 - 0.25, c1 * RI, s1 * RI, h1 - 0.25, c1 * RI, s1 * RI, h1 + 0.3, c0 * RI, s0 * RI, h0 + 0.3], shd(c[0], 0.8), { n: [-nc, -ns, 0] });
          if (i % 5 === 2 && G.lod >= 1) G.line(nc * 1.4, ns * 1.4, (h0 + h1) / 2 - 0.2, nc * RI, ns * RI, (h0 + h1) / 2 - 0.2, PAL.dark, 1);
        });
      }
      // run-out
      {
        const t = ang(1), ta = Math.sin(t), tb = -Math.cos(t);
        const a0 = Math.cos(t) * (RI + RO) / 2, b0 = Math.sin(t) * (RI + RO) / 2;
        G.push(G.dep(a0 + ta * 1.2, b0 + tb * 1.2, 0), () => {
          const hw = (RO - RI) / 2, na = Math.cos(t), nb = Math.sin(t);
          G.face([a0 - na * hw, b0 - nb * hw, H1, a0 + na * hw, b0 + nb * hw, H1 + 0.35, a0 + na * hw + ta * 2.2, b0 + nb * hw + tb * 2.2, 0.55,
            a0 - na * hw + ta * 2.2, b0 - nb * hw + tb * 2.2, 0.45], U.mix(c[0], '#ffffff', 0.25));
          G.box(a0 + ta * 2.4 - 0.9, b0 + tb * 2.4 - 0.9, 0.3, a0 + ta * 2.4 + 0.9, b0 + tb * 2.4 + 0.9, 0.5, '#4a7ad8');
        });
      }
      // tower
      G.push(0, () => {
        G.cyl(0, 0, 0.3, 10.2, 1.45, c[1]);
        if (G.lod >= 1) for (const h of [3.4, 6.8]) G.cyl(0, 0, h, h + 0.35, 1.5, c[2], { top: false });
        if (G.ga > 0) G.face([1.43, -0.45, 0.3, 1.43, 0.45, 0.3, 1.43, 0.45, 2.1, 1.43, -0.45, 2.1], '#3a2a22', { n: [1, 0, 0], flat: true });
        G.cyl(0, 0, 10.2, 11.4, 1.75, c[2]);
        if (G.lod >= 1) band(G, 0, 0, 1.76, 10.5, 11.1, 8, '#3a4a5a', c[2], 0.3, { k: 1 });
        cone(G, 0, 0, 2.2, 11.4, 13.4, 12, c[0], PAL.white, 0);
        flag(G, 0, 0, 14.2, 1.1, c[1], e.rt, 0.8);
      });
      // sliders
      G.mv(1);
      if (p >= 0 && riders > 0) {
        const n = Math.min(4, riders);
        for (let k = 0; k < n; k++) {
          const u = (p - 0.08 - k * 0.2) / 0.32;
          if (u <= 0 || u >= 1.12) continue;
          let a, b, h, yaw;
          if (u < 1) { const t = ang(u); a = Math.cos(t) * 2.6; b = Math.sin(t) * 2.6; h = hgt(u) + 0.2; yaw = t - HP; }
          else { const t = ang(1), w = (u - 1) / 0.12 * 2; a = Math.cos(t) * 2.6 + Math.sin(t) * w; b = Math.sin(t) * 2.6 - Math.cos(t) * w; h = H1 - (H1 - 0.55) * w / 2 + 0.2; yaw = t - HP; }
          G.push(G.dep(a, b, 0) + 0.02, () => {
            G.disc(a, b, h, 0.45, '#8a5a30');
            G.rider(a, b, h, r.id | 0, k, yaw, true);
          });
        }
      }
      G.flush();
    },
  };

  // ---- haunted house ----------------------------------------------------------------
  function windowGlow(i, t, running) {
    const f = Math.sin(t * (running ? 13 : 3) + i * 2.7) * 0.5 + Math.sin(t * 7.3 + i) * 0.3;
    return f > (running ? -0.1 : 0.35) ? (running && ((i + Math.floor(t * 3)) % 5 === 0) ? '#a8f070' : '#f0dc6a') : '#5a5030';
  }
  FLAT.haunted = {
    top: 10, smoke: [0, 0, 6],
    pose(r, ph, e) { return [ph.running ? 1 : 0, e.lod >= 1 ? Math.floor(e.rt * (ph.running ? 8 : 3)) : 0]; },
    draw(G, P, r, c, e) {
      const running = P[0] === 1, t = P[1] / (running ? 8 : 3);
      G.box(-5.7, -5.7, 0, 5.7, 5.7, 0.35, '#5a5a5e', { topColor: '#3f4a38' });
      const wallC = c[0], trim = c[2];
      const house = () => {
        G.box(-4.8, -4.6, 0.35, 2.2, 3.4, 5.2, wallC, PLANK);
        // windows on the two visible walls
        if (G.lod >= 1) {
          const aF = G.ga > 0 ? 2.2 : -4.8, bF = G.gb > 0 ? 3.4 : -4.6, sa = G.ga > 0 ? 1 : -1, sb = G.gb > 0 ? 1 : -1;
          let wi = 0;
          for (const hh of [1.3, 3.3]) {
            for (const bb of [-3.2, -0.6, 2.0]) {
              if (G.ga > 0 && hh < 2 && bb > -2.5 && bb < 0) { wi++; continue; }  // door
              G.fill([aF + sa * 0.02, bb - 0.45, hh, aF + sa * 0.02, bb + 0.45, hh, aF + sa * 0.02, bb + 0.45, hh + 1.2, aF + sa * 0.02, bb - 0.45, hh + 1.2], windowGlow(wi++, t, running), shd(trim, 0.6), 0.8);
            }
            for (const aa of [-3.6, -1.3, 1.0]) G.fill([aa - 0.45, bF + sb * 0.02, hh, aa + 0.45, bF + sb * 0.02, hh, aa + 0.45, bF + sb * 0.02, hh + 1.2, aa - 0.45, bF + sb * 0.02, hh + 1.2], windowGlow(wi++, t, running), shd(trim, 0.6), 0.8);
          }
          if (G.ga > 0) {
            G.fill([2.22, -2.3, 0.35, 2.22, -1.1, 0.35, 2.22, -1.1, 2.4, 2.22, -1.7, 2.8, 2.22, -2.3, 2.4], running ? '#1a0a14' : '#3a2418', shd(trim, 0.5), 0.8);
          }
        }
        // gable roof (ridge along b)
        const ra = -1.3, rh = 8.1, e0 = 2.7, e1 = -5.3, eh = 5.0;
        const gab = side => { const bb = side > 0 ? 3.4 : -4.6; G.face([2.2, bb, 5.2, -4.8, bb, 5.2, ra, bb, rh - 0.3], wallC, { cull: false, n: [0, side, 0], mat: 'plank' }); };
        if (G.gb > 0) gab(1); else gab(-1);
        const back = [e1, -5.0, eh, ra, -5.0, rh, ra, 3.8, rh, e1, 3.8, eh], front = [e0, -5.0, eh, ra, -5.0, rh, ra, 3.8, rh, e0, 3.8, eh];
        if (G.ga > 0) { G.face(back, c[1], SHINGLE); G.face(front, c[1], SHINGLE); } else { G.face(front, c[1], SHINGLE); G.face(back, c[1], SHINGLE); }
        if (G.lod >= 2) {
          G.beginSeg();
          for (let k = 1; k < 4; k++) { const u = k / 4; for (const ea of [e0, e1]) { const a = ea + (ra - ea) * u, h = eh + (rh - eh) * u; G.seg(a, -5.0, h, a, 3.8, h); } }
          G.endSeg(shd(c[1], 0.6), 0.6);
        }
        G.line(ra, -5.0, rh, ra, 3.8, rh, shd(c[1], 1.4), 1);
        // chimney
        G.box(-3.4, 1.4, 6.3, -2.6, 2.2, 8.9, '#6a5a58');
      };
      const tower = () => {
        G.box(2.9, 1.7, 0.35, 5.3, 4.6, 6.2, shd(wallC, 1.1), PLANK);
        if (G.lod >= 1) {
          const aF = G.ga > 0 ? 5.3 : 2.9, bF = G.gb > 0 ? 4.6 : 1.7, sa = G.ga > 0 ? 1 : -1, sb = G.gb > 0 ? 1 : -1;
          G.fill([aF + sa * 0.02, 2.7, 3.6, aF + sa * 0.02, 3.6, 3.6, aF + sa * 0.02, 3.6, 5.0, aF + sa * 0.02, 2.7, 5.0], windowGlow(9, t, running), shd(trim, 0.6), 0.8);
          G.fill([3.6, bF + sb * 0.02, 1.4, 4.5, bF + sb * 0.02, 1.4, 4.5, bF + sb * 0.02, 2.8, 3.6, bF + sb * 0.02, 2.8], windowGlow(10, t, running), shd(trim, 0.6), 0.8);
          G.mv(1);
          if (running && Math.sin(t * 1.3) > 0.4) {
            const gy = 5.2 + Math.sin(t * 2) * 0.4;
            G.ball(aF + sa * 0.4, 3.15, gy, 0.55, '#f0f4ff', true);
            G.dot(aF + sa * 0.5, 3.0, gy + 0.1, '#202030', 0.6); G.dot(aF + sa * 0.5, 3.3, gy + 0.1, '#202030', 0.6);
          }
        }
        G.mv(0);
        const ap = [4.1, 3.15, 9.2];
        const c4 = [[2.7, 1.5], [5.5, 1.5], [5.5, 4.8], [2.7, 4.8]];
        for (let k = 0; k < 4; k++) {
          const A = c4[k], B = c4[(k + 1) & 3];
          G.face([A[0], A[1], 6.2, B[0], B[1], 6.2, ap[0], ap[1], ap[2]], c[1], { cull: true });
        }
      };
      const porch = () => {
        G.box(2.2, -2.9, 0.35, 3.5, -0.5, 0.75, '#6a6260');
        G.line(3.3, -2.7, 0.75, 3.3, -2.7, 3.2, trim, 1.2); G.line(3.3, -0.7, 0.75, 3.3, -0.7, 3.2, trim, 1.2);
        G.face([2.2, -3.1, 3.4, 3.7, -3.1, 2.9, 3.7, -0.3, 2.9, 2.2, -0.3, 3.4], c[1]);
      };
      const graves = () => {
        for (const [a, b] of [[3.6, -4.9], [4.8, -4.2], [4.6, -5.3]]) {
          G.box(a - 0.3, b - 0.12, 0.35, a + 0.3, b + 0.12, 1.3, '#9a9a9e', { k: 1 });
        }
        // dead tree
        G.line(4.8, 0.6, 0.35, 4.9, 0.6, 4.2, '#3a2a20', 1.6);
        G.line(4.9, 0.6, 3.2, 5.4, 1.0, 4.4, '#3a2a20', 1); G.line(4.9, 0.6, 2.6, 4.3, 0.1, 3.6, '#3a2a20', 1);
      };
      const front = [[G.dep(4.1, 3.15), tower], [G.dep(2.9, -1.7), porch], [G.dep(4.4, -4.6), graves]].sort((p, q) => p[0] - q[0]);
      if (G.ga > 0) { house(); for (const f of front) f[1](); } else { for (const f of front) f[1](); house(); }
      // bats
      G.mv(1);
      if (G.lod >= 1 && !G.off) {
        for (let k = 0; k < 3; k++) {
          const tt = e.rt * (0.9 + k * 0.2) + k * 2.1, rr = 2.2 + k * 0.6;
          const a = 4.1 + Math.cos(tt) * rr, b = 3.15 + Math.sin(tt) * rr, h = 9.5 + k * 0.6 + Math.sin(tt * 3) * 0.3;
          const x = G.sx(a, b), y = G.sy(a, b, h), s = 3 * G.zoom, fl = Math.sin(e.rt * 18 + k) * 0.8 * s;
          const ctx = G.ctx;
          ctx.beginPath(); ctx.moveTo(x - s * 1.4, y - fl); ctx.lineTo(x - s * 0.5, y); ctx.lineTo(x, y - s * 0.4); ctx.lineTo(x + s * 0.5, y); ctx.lineTo(x + s * 1.4, y - fl);
          ctx.strokeStyle = '#141018'; ctx.lineWidth = Math.max(0.8, G.zoom * 1.3); ctx.stroke();
          bbAdd(x - s * 1.5, y - s, x + s * 1.5, y + s);
        }
      }
    },
  };

  // ---- maze ------------------------------------------------------------------------------
  const MAZES = new Map();
  function mazeOf(seed) {
    let m = MAZES.get(seed);
    if (m) return m;
    const n = 7, rnd = U.rng(seed * 7919 + 17);
    const wa = new Uint8Array((n + 1) * n).fill(1), wb = new Uint8Array(n * (n + 1)).fill(1);
    const seen = new Uint8Array(n * n), stack = [[3, 3]], order = [[3, 3]];
    seen[3 * n + 3] = 1;
    while (stack.length) {
      const [i, j] = stack[stack.length - 1];
      const opts = [];
      if (i > 0 && !seen[j * n + i - 1]) opts.push([i - 1, j, 0]);
      if (i < n - 1 && !seen[j * n + i + 1]) opts.push([i + 1, j, 1]);
      if (j > 0 && !seen[(j - 1) * n + i]) opts.push([i, j - 1, 2]);
      if (j < n - 1 && !seen[(j + 1) * n + i]) opts.push([i, j + 1, 3]);
      if (!opts.length) { stack.pop(); if (stack.length) order.push(stack[stack.length - 1]); continue; }
      const [ni, nj, k] = opts[Math.floor(rnd() * opts.length)];
      if (k === 0) wa[j * (n + 1) + i] = 0; else if (k === 1) wa[j * (n + 1) + i + 1] = 0;
      else if (k === 2) wb[j * n + i] = 0; else wb[(j + 1) * n + i] = 0;
      seen[nj * n + ni] = 1; stack.push([ni, nj]); order.push([ni, nj]);
    }
    const mid = 3;
    wa[mid * (n + 1)] = 0; wa[mid * (n + 1) + n] = 0; wb[mid] = 0; wb[n * n + mid] = 0;
    m = { n, wa, wb, tour: order };
    MAZES.set(seed, m);
    return m;
  }
  FLAT.maze = {
    top: 4.5, smoke: [0, 0, 2],
    pose(r, ph, e) { return [ph.riders > 0 ? q3(e.gt) : 0, Math.min(12, ph.riders)]; },
    draw(G, P, r, c, e) {
      const gt = P[0], walkers = P[1], m = mazeOf(r.id | 0), n = m.n, A = 10, cs = 2 * A / n, T = 0.32, HH = 2.3;
      G.box(-A, -A, 0, A, A, 0.2, PAL.concrete, { topColor: PAL.hedgeFloor });
      const top = U.mix(c[0], c[1], 0.45), side = c[0];
      const hedge = (a0, b0, a1, b1, k) => G.box(a0, b0, 0.2, a1, b1, 0.2 + HH, side, { topColor: shd(top, 1 + (hash(k, 3) - 0.5) * 0.12), mat: 'leaf' });
      const waWall = (i, j) => { const a = -A + i * cs; hedge(a - T, -A + j * cs - T, a + T, -A + (j + 1) * cs + T, i * 31 + j); };
      const wbWall = (i, j) => { const b = -A + j * cs; hedge(-A + i * cs - T, b - T, -A + (i + 1) * cs + T, b + T, i * 17 + j * 5 + 999); };
      const fa = G.ga > 0, fb = G.gb > 0;
      // walkers along the depth-first tour
      const W = [];
      if (walkers > 0) {
        const L = m.tour.length;
        for (let k = 0; k < walkers; k++) {
          const s = (gt * 0.55 + k * L / walkers + hash(r.id | 0, k) * 3) % L;
          const i0 = Math.floor(s), f = s - i0, A0 = m.tour[i0], A1 = m.tour[(i0 + 1) % L];
          const ia = A0[0] + (A1[0] - A0[0]) * f, jb = A0[1] + (A1[1] - A0[1]) * f;
          const a = -A + (ia + 0.5) * cs + (hash(k, 7) - 0.5) * 0.6, b = -A + (jb + 0.5) * cs + (hash(k, 9) - 0.5) * 0.6;
          const yaw = Math.atan2(A1[1] - A0[1], A1[0] - A0[0]);
          W.push({ a, b, yaw, k, i: Math.min(n - 1, Math.max(0, Math.round(ia))), j: Math.min(n - 1, Math.max(0, Math.round(jb))), fr: Math.floor(s * 8) & 3 });
        }
      }
      // back boundary walls
      for (let j = 0; j < n; j++) if (m.wa[j * (n + 1) + (fa ? 0 : n)]) waWall(fa ? 0 : n, j);
      for (let i = 0; i < n; i++) if (m.wb[(fb ? 0 : n) * n + i]) wbWall(i, fb ? 0 : n);
      // The cells in painter order (one diagonal at a time) as queue items:
      // the walkers go to the per-frame layer, and the hedges of their own
      // and the next diagonal are drawn again over them there.
      for (let d = 0; d <= 2 * (n - 1); d++) {
        for (let ri = 0; ri <= d; ri++) {
          const rj = d - ri;
          if (ri >= n || rj >= n) continue;
          const i = fa ? ri : n - 1 - ri, j = fb ? rj : n - 1 - rj;
          G.mv(1);
          for (const w of W) {
            if (w.i !== i || w.j !== j) continue;
            if (G.lod >= 1) G.push(d, () => G.walker(w.a, w.b, 0.2, w.k, w.yaw, w.fr));
          }
          G.mv(0);
          const ia = fa ? i + 1 : i, jb = fb ? j + 1 : j;
          if (m.wa[j * (n + 1) + ia]) G.push(d + 0.5, () => waWall(ia, j));
          if (m.wb[jb * n + i]) G.push(d + 0.5, () => wbWall(i, jb));
        }
      }
      G.occD = 1.6;
      G.flush();
    },
  };

  // ---- observation tower --------------------------------------------------------------------
  FLAT.lookout = {
    top: 41, smoke: [0, 0, 2],
    pose(r, ph, e) {
      let h = 0, rot = 0;
      if (ph.running) {
        const p = ph.progress;
        h = p < 0.4 ? smooth(p / 0.4) : p < 0.6 ? 1 : smooth((1 - p) / 0.4);
        rot = TAU * runS(p, 0.2);
      }
      return [q3(h), q3(rot % TAU), ph.riders, e.lod >= 2 ? Math.floor(e.rt * 1.5) & 1 : 0];
    },
    draw(G, P, r, c, e) {
      const hc = 0.9 + P[0] * 32.5, rot = P[1], riders = P[2], blink = P[3];
      G.cyl(0, 0, 0, 0.6, 5.4, c[2], { k: 0.9 });
      G.cyl(0, 0, 0.6, 2.4, 2.1, PAL.white);
      if (G.lod >= 1) band(G, 0, 0, 2.12, 1.2, 2.0, 12, '#3f5a6a', PAL.white, 0.13, { k: 1 });
      // (the whole mast is static; the cabin slides up and down over it in
      // the per-frame layer)
      G.cyl(0, 0, 2.4, 37.2, 0.95, c[2]);
      if (G.lod >= 1) for (let h = 5; h < 37; h += 5) G.cyl(0, 0, h, h + 0.3, 1.05, shd(c[2], 0.8), { top: false, flat: true });
      G.cyl(0, 0, 37.2, 38.4, 1.4, c[1]);
      G.line(0, 0, 38.4, 0, 0, 40.6, PAL.dark, 1);
      G.mv(1);
      // cabin
      G.cyl(0, 0, hc, hc + 0.5, 3.3, c[0]);
      if (G.lod >= 1) {
        for (let k = 0; k < 14; k++) {
          if (((k * 5) % 14) >= riders) continue;
          const t = rot + k * TAU / 14, a = Math.cos(t) * 2.5, b = Math.sin(t) * 2.5;
          if (G.facing(Math.cos(t), Math.sin(t), 0) < -0.3) continue;
          G.rider(a, b, hc + 0.9, r.id | 0, k, t, false);
        }
      }
      G.cyl(0, 0, hc + 0.5, hc + 2.3, 3.2, PAL.glass, { alpha: 0.55, top: false });
      if (G.lod >= 2) {
        G.beginSeg();
        for (let k = 0; k < 12; k++) {
          const t = rot + k * TAU / 12, cc = Math.cos(t), ss = Math.sin(t);
          if (G.facing(cc, ss, 0) <= 0) continue;
          G.seg(cc * 3.2, ss * 3.2, hc + 0.5, cc * 3.2, ss * 3.2, hc + 2.3);
        }
        G.endSeg(shd(c[0], 0.7), 0.8);
      }
      G.cyl(0, 0, hc + 2.3, hc + 2.8, 3.45, c[0]);
      G.cyl(0, 0, hc + 2.8, hc + 3.4, 3.2, c[1], { r1: 1.2 });
      G.dot(0, 0, 40.7, blink ? '#ff3a2a' : '#7a2a20', 1.3);
    },
  };

  // ---- dodgems -------------------------------------------------------------------------------
  const DODGEM_COLS = [28, 17, 7, 14, 30, 20, 5, 10, 21, 2];
  function dodgemPos(i, n, t, out) {
    const w = 0.42, ph = i * TAU / n;
    const rr = 4.4 + 1.3 * Math.sin(0.31 * t + i * 1.7);
    const a = Math.cos(w * t + ph) * rr + 1.2 * Math.sin(0.83 * t + i * 2.3);
    const b = Math.sin(w * t * 0.93 + ph) * rr + 1.1 * Math.cos(0.71 * t + i * 1.1);
    out[0] = clamp(a, -5.9, 5.9); out[1] = clamp(b, -5.9, 5.9);
  }
  FLAT.bumper = {
    top: 6.2, smoke: [0, 0, 2],
    pose(r, ph, e) {
      const bl = ph.running ? env(ph.progress, 0.06) : 0;
      return [ph.running ? q3(ph.progress * ph.dur) : 0, q3(bl), ph.riders, ph.running && e.lod >= 2 ? Math.floor(e.rt * 12) : 0];
    },
    draw(G, P, r, c, e) {
      const t = P[0], bl = P[1], riders = P[2], spark = P[3], A = 8, RH = 4.4, n = 10;
      G.box(-A + 0.2, -A + 0.2, 0, A - 0.2, A - 0.2, 0.4, c[2], { topColor: '#50545e' });
      if (G.lod >= 2) {
        G.beginSeg();
        for (let k = -3; k <= 3; k++) { G.seg(k * 2, -7.2, 0.41, k * 2, 7.2, 0.41); G.seg(-7.2, k * 2, 0.41, 7.2, k * 2, 0.41); }
        G.endSeg('rgba(0,0,0,0.18)', 0.6);
      }
      const sa = G.ga > 0 ? 1 : -1, sb = G.gb > 0 ? 1 : -1;
      const rail = (side, axis) => {
        if (axis === 0) G.box(side * 7.1 - 0.3, -7.4, 0.4, side * 7.1 + 0.3, 7.4, 1.1, c[1]);
        else G.box(-7.4, side * 7.1 - 0.3, 0.4, 7.4, side * 7.1 + 0.3, 1.1, c[1]);
      };
      const fascia = (side, axis) => {
        if (axis === 0) G.box(side * 7.6 - 0.25, -7.85, RH, side * 7.6 + 0.25, 7.85, RH + 0.9, c[0]);
        else G.box(-7.85, side * 7.6 - 0.25, RH, 7.85, side * 7.6 + 0.25, RH + 0.9, c[0]);
        if (G.lod >= 2) {
          for (let k = -7; k <= 7; k++) {
            const on = ((k + 20 + Math.floor(spark / 3)) % 3) !== 0 || !bl;
            if (axis === 0) G.dot(side * (7.6 + 0.26), k, RH + 0.45, on ? PAL.bulb : PAL.bulbOff, 0.8);
            else G.dot(k, side * (7.6 + 0.26), RH + 0.45, on ? PAL.bulb : PAL.bulbOff, 0.8);
          }
        }
      };
      rail(-sa, 0); rail(-sb, 1); fascia(-sa, 0); fascia(-sb, 1);
      // posts
      for (const [a, b] of [[-7.6, -7.6], [7.6, -7.6], [7.6, 7.6], [-7.6, 7.6], [0, -7.6], [0, 7.6], [-7.6, 0], [7.6, 0]]) {
        G.push(G.dep(a, b, 0), () => G.box(a - 0.25, b - 0.25, 0.4, a + 0.25, b + 0.25, RH, c[2], { k: 0.9 }));
      }
      G.mv(1);
      const pos = [0, 0], pos2 = [0, 0];
      for (let i = 0; i < n; i++) {
        dodgemPos(i, n, t, pos); dodgemPos(i, n, t + 0.15, pos2);
        const pa = -5.8 + (i % 5) * 2.9, pb = i < 5 ? -5.2 : -3.0;
        const a = pa + (pos[0] - pa) * bl, b = pb + (pos[1] - pb) * bl;
        let yaw = Math.atan2(pos2[1] - pos[1], pos2[0] - pos[0]);
        yaw = bl < 0.5 ? 0 : yaw;
        G.push(G.dep(a, b, 0), () => {
          const cy = Math.cos(yaw), sy = Math.sin(yaw), col = hexOf(DODGEM_COLS[i % DODGEM_COLS.length]);
          G.ob([a, b, 0.75], [cy * 1.1, sy * 1.1, 0], [-sy * 0.8, cy * 0.8, 0], [0, 0, 0.3], '#26282c');
          G.ob([a - cy * 0.1, b - sy * 0.1, 1.2], [cy * 0.95, sy * 0.95, 0], [-sy * 0.7, cy * 0.7, 0], [0, 0, 0.18], col);
          G.ob([a - cy * 0.75, b - sy * 0.75, 1.6], [cy * 0.15, sy * 0.15, 0], [-sy * 0.62, cy * 0.62, 0], [0, 0, 0.35], shd(col, 0.8));
          if (((i * 3) % n) < riders) G.rider(a - cy * 0.25, b - sy * 0.25, 1.35, r.id | 0, i, yaw, false);
          G.line(a - cy * 0.85, b - sy * 0.85, 1.9, a - cy * 0.85, b - sy * 0.85, RH, '#8a8f98', 0.8);
          if (bl > 0.5 && ((spark + i * 7) % 11) < 2) {
            const x = G.sx(a - cy * 0.85, b - sy * 0.85), y = G.sy(a - cy * 0.85, b - sy * 0.85, RH);
            const ctx = G.ctx, s = 3 * G.zoom;
            ctx.strokeStyle = '#fff6a0'; ctx.lineWidth = Math.max(0.6, G.zoom * 0.9);
            ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.moveTo(x, y - s * 1.3); ctx.lineTo(x, y + s * 1.3); ctx.stroke();
          }
        });
      }
      G.flush();
      G.mv(0);
      // ceiling mesh
      if (G.lod >= 1) {
        G.beginSeg();
        for (let k = -3; k <= 3; k++) { G.seg(k * 2.2, -7.4, RH, k * 2.2, 7.4, RH); G.seg(-7.4, k * 2.2, RH, 7.4, k * 2.2, RH); }
        G.endSeg('rgba(60,64,72,0.55)', 0.7);
      }
      rail(sa, 0); rail(sb, 1); fascia(sa, 0); fascia(sb, 1);
      // corner caps / sign
      G.box(-1.8, sb * 7.6 - 0.3, RH + 0.9, 1.8, sb * 7.6 + 0.3, RH + 1.8, c[1]);
      if (G.lod >= 2) {
        for (let k = -2; k <= 2; k++) G.dot(k * 0.65, sb * 7.95, RH + 1.35, [PAL.red, '#3a8ad8', '#3ab04a', '#f0c030', '#d050c0'][k + 2], 1.3);
      }
    },
  };

  // ---- spinning cluster rides (twist, scrambler) -------------------------------------
  function clusterRide(G, P, r, c, e, o) {
    const th = P[0], riders = P[1];
    G.cyl(0, 0, 0, 0.4, 5.85, o.base, { topColor: o.floor });
    if (G.lod >= 2) {
      G.beginSeg();
      for (let k = 0; k < 12; k++) { const t = k * TAU / 12; G.seg(Math.cos(t) * 1.4, Math.sin(t) * 1.4, 0.41, Math.cos(t) * 5.6, Math.sin(t) * 5.6, 0.41); }
      G.endSeg('rgba(0,0,0,0.12)', 0.6);
    }
    G.mv(1);
    let seat = 0;
    for (let i = 0; i < 3; i++) {
      const t = th + i * TAU / 3, ha = Math.cos(t) * o.arm, hb = Math.sin(t) * o.arm;
      G.push(G.dep(ha * 0.5, hb * 0.5, 0) - 0.01, () => {
        G.beam(0, 0, o.armH0, ha, hb, o.armH1, o.armCol, 2.2);
        G.line(ha, hb, o.armH1, ha, hb, o.carH + 0.6, PAL.dark, 1.6);
      });
      const st = -o.ratio * th + i * 1.3;
      for (let k = 0; k < o.cars; k++) {
        const u = st + k * TAU / o.cars, a = ha + Math.cos(u) * o.sub, b = hb + Math.sin(u) * o.sub;
        const sidx = seat; seat += o.seats;
        G.push(G.dep(a, b, 0), () => {
          G.line(ha, hb, o.carH + 0.6, a, b, o.carH + 0.6, PAL.dark, 1);
          o.car(a, b, u, sidx, riders);
        });
      }
    }
    G.push(0, () => o.hub(th));
    G.flush();
  }
  FLAT.twist = {
    top: 7.5, smoke: [0, 0, 3],
    pose(r, ph, e) {
      const th = ph.running ? TAU * optVal(r, 'rotations', 3) * runS(ph.progress, 0.18) : 0;
      return [q3(th % TAU), ph.riders, ph.running && e.lod >= 2 ? Math.floor(e.rt * 6) % 3 : -1];
    },
    draw(G, P, r, c, e) {
      clusterRide(G, P, r, c, e, {
        base: c[2], floor: '#d8d2c4', arm: 3.25, armH0: 3.3, armH1: 2.7, armCol: c[0], carH: 0.5, sub: 1.35, cars: 3, ratio: 2, seats: 2,
        car: (a, b, u, sidx, riders) => {
          G.cyl(a, b, 0.5, 1.15, 0.72, c[1]);
          G.disc(a, b, 1.15, 0.55, shd(c[1], 0.55));
          const ba = a + Math.cos(u) * 0.55, bb = b + Math.sin(u) * 0.55;
          G.face([ba - Math.sin(u) * 0.6, bb + Math.cos(u) * 0.6, 1.1, ba + Math.sin(u) * 0.6, bb - Math.cos(u) * 0.6, 1.1,
            ba + Math.sin(u) * 0.5, bb - Math.cos(u) * 0.5, 1.9, ba - Math.sin(u) * 0.5, bb + Math.cos(u) * 0.5, 1.9], shd(c[1], 0.9));
          for (let k = 0; k < 2; k++) if (((sidx + k) * 7) % 18 < riders) G.rider(a + Math.sin(u) * (k ? 0.25 : -0.25), b - Math.cos(u) * (k ? 0.25 : -0.25), 0.95, r.id | 0, sidx + k, u + Math.PI, P[0] !== 0);
        },
        hub: () => {
          G.cyl(0, 0, 0.4, 3.4, 1.0, c[0]);
          G.cyl(0, 0, 3.4, 5.4, 1.6, c[1], { r1: 0.2 });
          bulbs(G, 0, 0, 1.6, 3.45, 12, 0, P[2]);
          G.ball(0, 0, 5.6, 0.3, PAL.gold);
        },
      });
    },
  };
  FLAT.scrambler = {
    top: 5.5, smoke: [0, 0, 2],
    pose(r, ph) {
      const th = ph.running ? TAU * optVal(r, 'rotations', 4) * runS(ph.progress, 0.15) : 0;
      return [q3(th % TAU), ph.riders];
    },
    draw(G, P, r, c, e) {
      clusterRide(G, P, r, c, e, {
        base: c[2], floor: U.mix(c[2], '#ffffff', 0.5), arm: 3.1, armH0: 1.6, armH1: 1.5, armCol: shd(c[2], 0.85), carH: 0.4, sub: 1.5, cars: 4, ratio: 3, seats: 1,
        car: (a, b, u, sidx, riders) => {
          G.cyl(a, b, 0.45, 0.8, 0.62, c[1], { r1: 0.78, top: false });
          G.cyl(a, b, 0.8, 1.35, 0.78, c[1], { r1: 0.66, topColor: shd(c[2], 0.5) });
          G.disc(a, b, 1.36, 0.48, shd(c[1], 0.45));
          if ((sidx * 5) % 12 < riders) G.rider(a, b, 1.05, r.id | 0, sidx, u + Math.PI, P[0] !== 0);
        },
        hub: () => {
          G.cyl(0, 0, 0.4, 1.7, 1.5, c[0]);
          G.ball(0, 0, 2.1, 1.25, c[0]);
          G.ball(0, 0, 3.0, 0.3, PAL.white);
        },
      });
    },
  };

  // ---- head-over-heels gondola (topSpin) ------------------------------------------------------------------------------
  FLAT.topSpin = {
    top: 14, smoke: [0, 0, 7.5],
    pose(r, ph) {
      let al = 0, be = 0;
      if (ph.running) {
        const p = ph.progress, mode = r.mode || 'intense';
        const k = mode === 'beginner' ? 1 : mode === 'berserk' ? 3 : 2;
        const s = runS(p, 0.2);
        al = TAU * k * s + 0.9 * env(p, 0.2) * Math.sin(TAU * 3 * p);
        be = TAU * (k + 1) * smooth((p - 0.25) / 0.5) * (p > 0.25 ? 1 : 0) + 0.6 * env(p, 0.15) * Math.sin(TAU * 5 * p);
      }
      return [q3(al % TAU), q3(be % TAU), ph.riders];
    },
    draw(G, P, r, c, e) {
      const al = P[0], be = P[1], riders = P[2], HP_ = 7.8, LA = 4.4;
      const near = G.gb > 0 ? 1 : -1;
      G.box(-5.6, -5.7, 0, 5.6, 5.7, 0.45, PAL.concrete, { k: 0.95 });
      G.box(-1.9, -3.9, 0.45, 1.9, 3.9, 0.75, '#8a9098', { k: 0.9 });
      // gondola axis (end of the arms; arms rotate about the b axis)
      const ea = -Math.sin(al) * LA, eh = HP_ - Math.cos(al) * LA;
      const tower = side => {
        const b = side * 4.9;
        G.box(-4.3, b - 0.55, 0.45, -3.3, b + 0.55, 0.9, PAL.concrete);
        G.box(3.3, b - 0.55, 0.45, 4.3, b + 0.55, 0.9, PAL.concrete);
        G.beam(-3.8, b, 0.9, -0.3, b, HP_ + 0.3, c[2], 4.2);
        G.beam(3.8, b, 0.9, 0.3, b, HP_ + 0.3, c[2], 4.2);
        G.beam(-2.2, b, HP_ * 0.42, 2.2, b, HP_ * 0.42, c[2], 2.2);
        G.box(-1.0, b - 0.6, HP_ - 0.9, 1.0, b + 0.6, HP_ + 1.1, c[0]);
        G.cyl(0, b - side * 0.62, HP_ - 0.35, HP_ + 0.35, 0.9, PAL.dark, { top: false });
      };
      const arm = side => {
        const b = side * 4.1;
        const ca = Math.sin(al) * 1.8, ch = HP_ + Math.cos(al) * 1.8;
        G.beam(ca, b, ch, ea, b, eh, c[1], 3.4);
        G.ob([ca, b, ch], [Math.cos(al) * 0.8, 0, -Math.sin(al) * 0.8], [0, 0.35, 0], [Math.sin(al) * 0.6, 0, Math.cos(al) * 0.6], PAL.dark);
      };
      tower(-near);
      G.mv(1);
      arm(-near);
      // gondola frame: x = outward (riders face it), z = up, rotated about b by g
      const g = al + be, cg = Math.cos(g), sg = Math.sin(g);
      const fx = [cg, 0, sg], fz = [-sg, 0, cg];
      const at = (x, y, z) => [ea + fx[0] * x + fz[0] * z, y, eh + fx[2] * x + fz[2] * z];
      const sc = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
      const seatsFace = G.facing(fx[0], 0, fx[2]) > 0;
      const seats = () => {
        G.ob(at(0.1, 0, -0.75), sc(fx, 0.75), [0, 3.7, 0], sc(fz, 0.15), shd(c[0], 0.8));   // footrest
        G.ob(at(-0.15, 0, -0.1), sc(fx, 0.55), [0, 3.7, 0], sc(fz, 0.2), c[0]);            // seat pan
        if (upSide && G.lod >= 1) {
          for (let k = 0; k < 6; k++) {
            if (((k * 5) % 12) >= riders) continue;
            const q = at(0.05, -3.05 + k * 1.22, 0.15);
            G.rider(q[0], q[1], q[2], r.id | 0, k, cg >= 0 ? 0 : Math.PI, Math.abs(g) > 0.4);
          }
        }
      };
      const upSide = fz[2] > -0.2;
      const back = () => {
        G.ob(at(-0.7, 0, 0.6), sc(fx, 0.18), [0, 3.75, 0], sc(fz, 1.0), c[0], { cols: { nx: shd(c[0], 0.85) } });
        G.ob(at(-0.3, -3.8, 0.35), sc(fx, 0.6), [0, 0.12, 0], sc(fz, 0.95), c[1]);
        G.ob(at(-0.3, 3.8, 0.35), sc(fx, 0.6), [0, 0.12, 0], sc(fz, 0.95), c[1]);
        if (G.lod >= 2) for (let k = -3; k <= 3; k++) { const q = at(-0.7, k * 1.05, 1.62); G.dot(q[0], q[1], q[2], (k + Math.floor(e.rt * 6)) & 1 ? PAL.bulb : '#ffb040', 0.8); }
      };
      if (seatsFace) { back(); seats(); } else { seats(); back(); }
      arm(near);
      G.mv(0);
      tower(near);
    },
  };

  // ---- gyro hoops (spaceRings) ---------------------------------------------------------------------------
  function ring3(G, cen, e1, e2, R0, col, w, sideSign) {
    // draw the half of a vertical ring nearer (sideSign 1) or farther (-1) than its centre
    const N = 20, cd = G.dep(cen[0], cen[1], cen[2]);
    const ctx = G.ctx;
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= N; i++) {
      const t = i * TAU / N, cc = Math.cos(t), ss = Math.sin(t);
      const a = cen[0] + (e1[0] * cc + e2[0] * ss) * R0, b = cen[1] + (e1[1] * cc + e2[1] * ss) * R0, h = cen[2] + (e1[2] * cc + e2[2] * ss) * R0;
      const inside = (G.dep(a, b, h) - cd) * sideSign >= -1e-6;
      const x = G.sx(a, b), y = G.sy(a, b, h);
      if (inside) { if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y); pen = true; bbAdd(x, y, x, y); } else pen = false;
    }
    ctx.strokeStyle = shd(col, 0.55); ctx.lineWidth = Math.max(0.8, (w + 1.2) * G.zoom); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.6, w * G.zoom); ctx.stroke();
  }
  FLAT.spaceRings = {
    top: 10, smoke: [0, 0, 3],
    pose(r, ph) {
      const out = [];
      for (let i = 0; i < 4; i++) {
        const s = ph.running ? runS(ph.progress, 0.2) : 0;
        out.push(q3((TAU * (2 + (i & 1)) * s + 0.4 * i * s) % TAU), q3((TAU * (3 - (i >> 1)) * s) % TAU));
      }
      out.push(ph.riders);
      return out;
    },
    draw(G, P, r, c, e) {
      const riders = P[8], HR = 3.3, RR = 2.05, MH = 6.9, K = 5.1;
      G.box(-5.8, -5.8, 0, 5.8, 5.8, 0.4, c[2], { topColor: '#cfd2d8' });
      if (G.lod >= 2) {
        G.beginSeg();
        for (const s of [-1, 1]) { G.seg(-5.4, s * 0.02, 0.41, 5.4, s * 0.02, 0.41); G.seg(s * 0.02, -5.4, 0.41, s * 0.02, 5.4, 0.41); }
        G.endSeg('rgba(0,0,0,0.15)', 0.6);
      }
      const corners = [[-K, -K], [K, -K], [K, K], [-K, K]];
      // corner posts and the square top frame
      for (let i = 0; i < 4; i++) {
        const [oa, ob] = corners[i], [na, nb] = corners[(i + 1) & 3];
        G.push(G.dep(oa, ob, 0), () => { G.box(oa - 0.3, ob - 0.3, 0.4, oa + 0.3, ob + 0.3, MH, c[2], { k: 0.9 }); });
        G.push(G.dep((oa + na) / 2, (ob + nb) / 2, 0) + 0.3, () => G.beam(oa, ob, MH, na, nb, MH, c[2], 2.2));
      }
      G.push(0.001, () => { G.ball(0, 0, MH + 0.2, 0.7, c[1]); });
      for (let i = 0; i < 4; i++) {
        const [oa, ob] = corners[i], pa = oa * 0.5, pb = ob * 0.5, L = Math.hypot(pa, pb), ua = pa / L, ub = pb / L;
        G.mv(0);
        G.push(G.dep(pa, pb, 0) + 0.25, () => G.beam(0, 0, MH + 0.2, oa, ob, MH, c[2], 2.2));
        G.mv(1);
        const ga = P[i * 2], gi = P[i * 2 + 1];
        // outer ring pivots on the diagonal axis e2; the inner ring pivots
        // on the outer ring about w (lies in the outer ring's plane)
        const cen = [pa, pb, HR];
        const vA = [-ub, ua, 0], e2 = [ua, ub, 0];
        const c1 = Math.cos(ga), s1 = Math.sin(ga);
        const e1 = [vA[0] * c1, vA[1] * c1, s1], w = [-vA[0] * s1, -vA[1] * s1, c1];
        const c2 = Math.cos(gi), s2 = Math.sin(gi);
        const f1 = [e2[0] * c2 + e1[0] * s2, e2[1] * c2 + e1[1] * s2, e2[2] * c2 + e1[2] * s2];
        const cd = G.dep(pa, pb, HR);
        G.push(cd - 0.2, () => {
          for (const s of [-1, 1]) G.line(pa + s * ua * RR, pb + s * ub * RR, MH, pa + s * ua * RR, pb + s * ub * RR, HR, PAL.dark, 1.2);
          ring3(G, cen, e2, w, RR, c[0], 3, -1);
          ring3(G, cen, w, f1, RR * 0.8, c[1], 2.2, -1);
        });
        G.push(cd, () => {
          G.ball(pa, pb, HR - 0.5, 0.55, '#3a3f4a');
          if (((i * 3) % 4) < riders) G.rider(pa, pb, HR - 0.55, r.id | 0, i, Math.atan2(-pb, -pa), ga !== 0);
        });
        G.push(cd + 0.2, () => {
          ring3(G, cen, w, f1, RR * 0.8, c[1], 2.2, 1);
          ring3(G, cen, e2, w, RR, c[0], 3, 1);
        });
      }
      G.flush();
    },
  };

  // ---- dome picture house (cinema3d) -----------------------------------------------------------------------------
  FLAT.cinema3d = {
    top: 10, smoke: [0, 0, 3],
    pose(r, ph, e) { return [ph.running ? 1 : 0, e.lod >= 2 ? Math.floor(e.rt * 6) % 3 : 0, ph.running && e.lod >= 1 ? q3(e.rt % 100) : 0]; },
    draw(G, P, r, c, e) {
      const running = P[0] === 1, chase = P[1], rt = P[2], RD = 5.3, HD = 2.6;
      G.box(-5.8, -5.8, 0, 5.8, 5.8, 0.3, PAL.concrete, { k: 0.95 });
      const ent = () => {
        G.box(5.0, -2.2, 0.3, 5.9, 2.2, 2.9, c[0]);
        G.box(5.0, -2.5, 2.9, 6.1, 2.5, 3.5, c[1]);
        if (G.ga > 0) {
          G.fill([5.92, -1.3, 0.3, 5.92, 1.3, 0.3, 5.92, 1.3, 2.3, 5.92, -1.3, 2.3], running ? '#f0e6a0' : '#2a2438', shd(c[1], 0.6), 0.8);
          if (G.lod >= 2) for (let k = -5; k <= 5; k++) G.dot(6.12, k * 0.46, 3.2, ((k + 10 + chase) % 3) && running ? PAL.bulb : (running ? PAL.bulbOff : '#e8d890'), 0.8);
        }
        // anaglyph "3D" sign
        const sgn = G.ga > 0 ? 1 : -1;
        G.box(4.9, -1.6, 3.5, 5.5, 1.6, 5.2, PAL.white);
        if (G.lod >= 1) {
          const a = sgn > 0 ? 5.52 : 4.88, s = T('skin.classic.3d');
          G.ptext(s, a, -0.06, 4.35, 0, 1, 1.35, 2.8, '#e0302c');
          G.ptext(s, a, 0.1, 4.35, 0, 1, 1.35, 2.8, 'rgba(40,190,230,0.85)');
        }
      };
      const dome = () => {
        G.cyl(0, 0, 0.3, HD, RD, c[0]);
        if (G.lod >= 1) {
          // posters
          for (const t of [0.9, -0.9, 2.3, -2.3]) {
            const cc = Math.cos(t), ss = Math.sin(t);
            if (G.facing(cc, ss, 0) <= 0.15) continue;
            const pa = cc * (RD + 0.02), pb = ss * (RD + 0.02), ta = -ss * 0.75, tb = cc * 0.75;
            G.fill([pa - ta, pb - tb, 0.7, pa + ta, pb + tb, 0.7, pa + ta, pb + tb, 2.2, pa - ta, pb - tb, 2.2], ['#e8c040', '#d85a8a', '#5ab0e0', '#8ad060'][Math.round(t * 3 + 9) & 3], PAL.white, 0.8);
          }
        }
        G.cyl(0, 0, HD, HD + 0.35, RD + 0.2, c[1], { top: false });
        // faceted dome
        const NL = 4, NM = 16;
        for (let i = 0; i < NL; i++) {
          const p0 = i / NL * HP, p1 = (i + 1) / NL * HP;
          const r0 = Math.cos(p0) * RD, r1 = Math.cos(p1) * RD, h0 = HD + 0.35 + Math.sin(p0) * RD * 0.95, h1 = HD + 0.35 + Math.sin(p1) * RD * 0.95;
          for (let k = 0; k < NM; k++) {
            const t0 = k * TAU / NM, t1 = (k + 1) * TAU / NM;
            const p = i === NL - 1
              ? [Math.cos(t0) * r0, Math.sin(t0) * r0, h0, Math.cos(t1) * r0, Math.sin(t1) * r0, h0, 0, 0, h1]
              : [Math.cos(t0) * r0, Math.sin(t0) * r0, h0, Math.cos(t1) * r0, Math.sin(t1) * r0, h0, Math.cos(t1) * r1, Math.sin(t1) * r1, h1, Math.cos(t0) * r1, Math.sin(t0) * r1, h1];
            G.face(p, (i + k) & 1 ? c[2] : shd(c[2], 0.93), { cull: true, stroke: G.lod >= 2 ? shd(c[2], 0.72) : null, lw: 0.5 });
          }
        }
        G.ball(0, 0, HD + 0.35 + RD * 0.95 + 0.3, 0.4, c[1]);
      };
      if (G.ga > 0) { dome(); ent(); } else { ent(); dome(); }
      G.mv(1);
      if (running && G.ga > 0) {
        G.fill([5.92, -1.3, 0.3, 5.92, 1.3, 0.3, 5.92, 1.3, 2.3, 5.92, -1.3, 2.3], '#f0e6a0', shd(c[1], 0.6), 0.8);
        if (G.lod >= 2) for (let k = -5; k <= 5; k++) G.dot(6.12, k * 0.46, 3.2, (k + 10 + chase) % 3 ? PAL.bulb : PAL.bulbOff, 0.8);
      }
      // search lights
      if (running && G.lod >= 1 && !G.off) {
        const ctx = G.ctx;
        for (let k = 0; k < 2; k++) {
          const t = rt * 0.8 + k * Math.PI;
          const x0 = G.sx(k ? 4 : -4, 4.2 * (k ? -1 : 1)), y0 = G.sy(k ? 4 : -4, 4.2 * (k ? -1 : 1), 0.4);
          const dx = Math.sin(t) * 30 * G.zoom, x1 = x0 + dx, y1 = y0 - 80 * G.zoom;
          const gr = ctx.createLinearGradient(x0, y0, x1, y1);
          gr.addColorStop(0, 'rgba(255,250,210,0.45)'); gr.addColorStop(1, 'rgba(255,250,210,0)');
          ctx.fillStyle = gr;
          ctx.beginPath(); ctx.moveTo(x0 - 1.5 * G.zoom, y0); ctx.lineTo(x1 - 9 * G.zoom, y1); ctx.lineTo(x1 + 9 * G.zoom, y1); ctx.lineTo(x0 + 1.5 * G.zoom, y0); ctx.closePath(); ctx.fill();
          bbAdd(Math.min(x0, x1) - 10, y1, Math.max(x0, x1) + 10, y0);
        }
      }
    },
  };

  // ---- motion theatre (simulator) ----------------------------------------------------------------------------
  FLAT.simulator = {
    top: 8, smoke: [0, 0, 2],
    pose(r, ph) {
      let pi = 0, ro = 0, hv = 0;
      if (ph.running) {
        const t = ph.progress * ph.dur, en = env(ph.progress, 0.08);
        pi = en * (0.16 * Math.sin(1.7 * t) + 0.08 * Math.sin(4.3 * t + 1));
        ro = en * (0.14 * Math.sin(2.3 * t + 1.1) + 0.06 * Math.sin(5.1 * t));
        hv = en * (0.35 * Math.sin(3.1 * t + 0.4));
      }
      return [q3(pi), q3(ro), q3(hv), ph.running ? 1 : 0];
    },
    draw(G, P, r, c, e) {
      const pi = P[0], ro = P[1], hv = P[2], running = P[3];
      G.box(-3.8, -3.8, 0, 3.8, 3.8, 0.5, c[2], { k: 0.92 });
      G.box(-2.4, -2.4, 0.5, 2.4, 2.4, 0.8, shd(c[2], 0.8));
      G.mv(1);
      const cp = Math.cos(pi), sp = Math.sin(pi), cr = Math.cos(ro), sr = Math.sin(ro);
      // pod axes: X forward (a), Y side (b), Z up; pitch about b, roll about a
      const X = [cp, 0, sp], Y0 = [0, 1, 0], Z0 = [-sp, 0, cp];
      const Y = [Y0[0] * cr + Z0[0] * sr, Y0[1] * cr + Z0[1] * sr, Y0[2] * cr + Z0[2] * sr];
      const Z = [Z0[0] * cr - Y0[0] * sr, Z0[1] * cr - Y0[1] * sr, Z0[2] * cr - Y0[2] * sr];
      const C = [0, 0, 3.2 + hv];
      const pt = (x, y, z) => [C[0] + X[0] * x + Y[0] * y + Z[0] * z, C[1] + X[1] * x + Y[1] * y + Z[1] * z, C[2] + X[2] * x + Y[2] * y + Z[2] * z];
      const legs = [[1.8, 1.4], [1.8, -1.4], [-1.8, 1.4], [-1.8, -1.4], [0, 1.9], [0, -1.9]];
      const legItems = legs.map(([x, y]) => {
        const top = pt(x * 0.7, y * 0.7, -1.2), bot = [x, y, 0.8];
        return [G.dep((top[0] + bot[0]) / 2, (top[1] + bot[1]) / 2, 0), () => { G.line(bot[0], bot[1], bot[2], top[0], top[1], top[2], '#5a6068', 2.6); G.line(bot[0], bot[1], bot[2], (bot[0] + top[0]) / 2, (bot[1] + top[1]) / 2, (bot[2] + top[2]) / 2, PAL.steel, 1.6); }];
      });
      const cd = G.dep(0, 0, 0);
      for (const [d, f] of legItems) if (d < cd) f();
      const sc = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
      const sa = G.gb > 0 ? 1 : -1;
      // capsule: lower hull, upper cabin with a slanted nose, roof pod
      G.ob(pt(0, 0, -0.55), sc(X, 2.7), sc(Y, 1.95), sc(Z, 0.75), c[0]);
      const nose = [[2.7, 1.95, 0.2], [2.7, -1.95, 0.2], [1.7, -1.8, 1.55], [1.7, 1.8, 1.55]];
      const cab = [pt(-2.7, -1.95, 0.2), pt(-2.7, 1.95, 0.2), pt(-2.5, 1.8, 1.55), pt(-2.5, -1.8, 1.55)];
      const nq = nose.map(q => pt(q[0], q[1], q[2]));
      const qf = (A, col, mat) => G.face([A[0][0], A[0][1], A[0][2], A[1][0], A[1][1], A[1][2], A[2][0], A[2][1], A[2][2], A[3][0], A[3][1], A[3][2]], col, mat ? { cull: true, mat } : CULL);
      const sideQ = s => [pt(-2.7, s * 1.95, 0.2), pt(2.7, s * 1.95, 0.2), pt(1.7, s * 1.8, 1.55), pt(-2.5, s * 1.8, 1.55)];
      // winding: outward normals
      qf([nq[0], nq[1], nq[2], nq[3]].reverse(), '#23303e', 'glass');
      qf(cab.reverse(), shd(c[0], 0.9));
      qf(sideQ(1).reverse(), c[0]);
      qf(sideQ(-1), c[0]);
      qf([pt(-2.5, -1.8, 1.55), pt(-2.5, 1.8, 1.55), pt(1.7, 1.8, 1.55), pt(1.7, -1.8, 1.55)].reverse(), shd(c[0], 1.08));
      G.ob(pt(-0.6, 0, 1.75), sc(X, 1.2), sc(Y, 0.9), sc(Z, 0.2), c[2]);
      // stripe + door + logo on the visible side
      const s0 = pt(-2.7, sa * 1.97, -0.05), s1 = pt(2.7, sa * 1.97, -0.05);
      G.line(s0[0], s0[1], s0[2], s1[0], s1[1], s1[2], c[1], 2.4);
      const d0 = pt(-1.5, sa * 1.98, -1.1), d1 = pt(-0.6, sa * 1.98, -1.1), d2 = pt(-0.6, sa * 1.94, 1.2), d3 = pt(-1.5, sa * 1.94, 1.2);
      G.fill([d0[0], d0[1], d0[2], d1[0], d1[1], d1[2], d2[0], d2[1], d2[2], d3[0], d3[1], d3[2]], shd(c[0], 0.65), shd(c[0], 0.4), 0.6);
      if (G.lod >= 2) { const l = pt(0.9, sa * 1.99, 0.75); G.ball(l[0], l[1], l[2], 0.42, c[1], true); G.ball(l[0], l[1], l[2] + 0.02, 0.2, c[0], true); }
      if (running && G.lod >= 2) { const l = pt(2.1, sa * 1.7, 1.2); G.dot(l[0], l[1], l[2], (Math.floor(e.rt * 4) & 1) ? '#ff4030' : '#ffd040', 1); }
      for (const [d, f] of legItems) if (d >= cd) f();
      G.mv(0);
      // stairs
      G.box(-1.6, sa * 2.5, 0.5, -0.4, sa * 3.7, 1.0, PAL.metal);
      G.box(-1.6, sa * 2.5, 1.0, -0.4, sa * 3.1, 1.5, PAL.metal);
    },
  };

  // ---- tilted cottage (crookedHouse) --------------------------------------------------------------------------
  FLAT.crookedHouse = {
    top: 10, smoke: [0, 0, 5],
    pose(r, ph, e) { return [e.lod >= 1 ? Math.floor(e.rt * 4) : 0, ph.running ? 1 : 0]; },
    draw(G, P, r, c, e) {
      const rt = P[0] / 4;
      G.box(-5.6, -5.6, 0, 5.6, 5.6, 0.35, PAL.stone, { topColor: '#7aa050' });
      // skewed prism: bottom quad, top quad
      const rotq = (a, b, t) => [a * Math.cos(t) - b * Math.sin(t), a * Math.sin(t) + b * Math.cos(t)];
      const B = [[-3.6, -3.4], [3.2, -3.4], [3.2, 3.4], [-3.6, 3.4]].map(([a, b]) => rotq(a, b, -0.05));
      const T = [[-3.6, -3.4], [3.2, -3.4], [3.2, 3.4], [-3.6, 3.4]].map(([a, b]) => { const q = rotq(a * 0.95, b * 0.95, 0.09); return [q[0] + 0.9, q[1] - 0.5]; });
      const HB = 0.35, HT = 5.4;
      const wall = k => {
        const A0 = B[k], A1 = B[(k + 1) & 3], T1 = T[(k + 1) & 3], T0 = T[k];
        const p = [A0[0], A0[1], HB, A1[0], A1[1], HB, T1[0], T1[1], HT + (k === 1 ? 0.5 : 0), T0[0], T0[1], HT + (k === 0 ? 0.5 : 0)];
        if (!G.face(p, c[0], { cull: true, mat: 'plank' })) return;
        if (G.lod < 1) return;
        // windows / door via bilinear points on the wall
        const at = (u, v) => [A0[0] + (A1[0] - A0[0]) * u + (T0[0] + (T1[0] - T0[0]) * u - A0[0] - (A1[0] - A0[0]) * u) * v,
          A0[1] + (A1[1] - A0[1]) * u + (T0[1] + (T1[1] - T0[1]) * u - A0[1] - (A1[1] - A0[1]) * u) * v, HB + (HT - HB) * v];
        const win = (u0, v0, u1, v1, col) => {
          const q = [at(u0, v0), at(u1, v0 + 0.04), at(u1, v1 + 0.03), at(u0, v1)];
          G.fill([q[0][0], q[0][1], q[0][2], q[1][0], q[1][1], q[1][2], q[2][0], q[2][1], q[2][2], q[3][0], q[3][1], q[3][2]], col, c[2], 1.2);
        };
        if (k === 1) { win(0.38, 0.0, 0.62, 0.5, shd(c[2], 0.9)); win(0.1, 0.5, 0.3, 0.8, '#bfe0f0'); win(0.72, 0.55, 0.9, 0.85, '#bfe0f0'); }
        else { win(0.15, 0.3, 0.38, 0.6, '#bfe0f0'); win(0.6, 0.45, 0.85, 0.78, '#bfe0f0'); win(0.4, 0.05, 0.55, 0.28, '#f0e0a0'); }
      };
      for (let k = 0; k < 4; k++) wall(k);
      // top cap (hidden by roof mostly)
      // crooked roof: ridge along b
      const ra0 = [T[0][0] * 0.5 + T[1][0] * 0.5 - 0.2, T[0][1] * 0.5 + T[1][1] * 0.5, HT + 3.4];
      const ra1 = [T[3][0] * 0.5 + T[2][0] * 0.5 + 0.4, T[3][1] * 0.5 + T[2][1] * 0.5, HT + 2.6];
      const ov = (p, dx, dy) => [p[0] + dx, p[1] + dy];
      const e0 = [ov(T[0], -0.6, -0.5), ov(T[1], 0.6, -0.5), ov(T[2], 0.6, 0.5), ov(T[3], -0.6, 0.5)];
      const roofA = [e0[0][0], e0[0][1], HT + 0.4, ra0[0], ra0[1] - 0.5, ra0[2], ra1[0], ra1[1] + 0.5, ra1[2], e0[3][0], e0[3][1], HT];
      const roofB = [e0[1][0], e0[1][1], HT + 0.4, ra0[0], ra0[1] - 0.5, ra0[2], ra1[0], ra1[1] + 0.5, ra1[2], e0[2][0], e0[2][1], HT + 0.5];
      const gab0 = [T[0][0], T[0][1], HT + 0.5, T[1][0], T[1][1], HT, ra0[0], ra0[1], ra0[2] - 0.2];
      const gab1 = [T[3][0], T[3][1], HT, T[2][0], T[2][1], HT + 0.5, ra1[0], ra1[1], ra1[2] - 0.2];
      G.face(G.gb > 0 ? gab1 : gab0, c[0], { k: 0.95, mat: 'plank' });
      if (G.ga > 0) { G.face(roofA, c[1], SHINGLE); G.face(roofB, c[1], SHINGLE); } else { G.face(roofB, c[1], SHINGLE); G.face(roofA, c[1], SHINGLE); }
      // chimney (leaning) + smoke
      G.ob([ra1[0] - 1.3, ra1[1] - 0.8, ra1[2] + 0.2], [0.35, 0, 0.1], [0, 0.35, 0], [0.25, 0, 1.2], '#8a5a4a');
      G.mv(1);
      if (G.lod >= 1 && !G.off) {
        const ctx = G.ctx;
        for (let k = 0; k < 3; k++) {
          const ph = (rt * 0.5 + k / 3) % 1;
          const x = G.sx(ra1[0] - 0.9, ra1[1] - 0.8) + ph * 8 * G.zoom, y = G.sy(ra1[0] - 0.9, ra1[1] - 0.8, ra1[2] + 2 + ph * 3);
          ctx.globalAlpha = 0.5 * (1 - ph); ctx.fillStyle = '#e8e8e8';
          ctx.beginPath(); ctx.arc(x, y, (1.5 + ph * 3) * G.zoom, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
        }
      }
    },
  };

  // ---- rocket mast (launchTower) -----------------------------------------------------------------------------
  function freefallH(p, mode) {
    const top = 1;
    if (mode === 'downward_launch') {
      if (p < 0.45) return 0.9 * smooth(p / 0.45);
      if (p < 0.52) return 0.9;
      if (p < 0.6) { const u = (p - 0.52) / 0.08; return 0.9 * (1 - u * u); }
      if (p < 0.72) { const u = (p - 0.6) / 0.12; return 0.35 * Math.sin(u * Math.PI); }
      return 0;
    }
    if (p < 0.08) return 0;
    if (p < 0.18) { const u = (p - 0.08) / 0.1; return top * (1 - Math.pow(1 - u, 3)); }
    if (p < 0.24) return top;
    if (p < 0.38) { const u = (p - 0.24) / 0.14; return top * (1 - u * u); }
    if (p < 0.55) { const u = (p - 0.38) / 0.17; return 0.45 * Math.sin(u * Math.PI); }
    if (p < 0.66) { const u = (p - 0.55) / 0.11; return 0.12 * Math.sin(u * Math.PI); }
    return 0;
  }
  FLAT.launchTower = {
    top: 37, smoke: [0, 0, 2],
    pose(r, ph, e) {
      const h = ph.running ? freefallH(ph.progress, r.mode) : 0;
      const h2 = ph.running ? freefallH(Math.max(0, ph.progress - 0.004), r.mode) : 0;
      return [q3(h), q3(Math.abs(h - h2)), ph.riders, e.lod >= 2 ? Math.floor(e.rt * 1.5) & 1 : 0];
    },
    draw(G, P, r, c, e) {
      const hc = 1.0 + P[0] * 30, speed = P[1], riders = P[2];
      G.box(-5.4, -5.4, 0, 5.4, 5.4, 0.5, c[2], { topColor: '#c8c4bc' });
      G.box(-3.2, -3.2, 0.5, 3.2, 3.2, 0.9, shd(c[2], 0.85));
      truss(G, 1.15, 0.9, 34.5, c[0], 2.3);
      // car: collar with outward-facing seats on 4 sides
      const car = () => {
        if (speed > 0.02 && G.lod >= 1 && !G.off) {
          const ctx = G.ctx, x = G.sx(0, 0), y0 = G.sy(0, 0, hc + 1), y1 = G.sy(0, 0, hc + 1 - Math.sign(P[0] - 0.5) * 0 + (speed > 0 ? -12 * Math.min(1, speed * 20) : 0));
          ctx.globalAlpha = 0.25; ctx.fillStyle = '#ffffff';
          ctx.fillRect(x - 12 * G.zoom, Math.min(y0, y1), 24 * G.zoom, Math.abs(y1 - y0)); ctx.globalAlpha = 1;
        }
        G.box(-1.6, -1.6, hc, 1.6, 1.6, hc + 1.6, c[1]);
        const seats = [[1, 0], [0, 1], [-1, 0], [0, -1]];
        let idx = 0;
        for (const [sa, sb] of seats) {
          if (G.facing(sa, sb, 0) <= 0) { idx += 2; continue; }
          for (const o of [-0.65, 0.65]) {
            const a = sa * 1.85 + (sa ? 0 : o), b = sb * 1.85 + (sb ? 0 : o);
            if (((idx * 3) % 8) < riders) G.rider(a, b, hc + 0.5, r.id | 0, idx, Math.atan2(sb, sa), speed > 0.01);
            idx++;
          }
        }
        G.box(-1.75, -1.75, hc + 1.6, 1.75, 1.75, hc + 1.9, PAL.dark);
      };
      G.mv(1);
      car();
      G.mv(0);
      G.box(-1.35, -1.35, 34.5, 1.35, 1.35, 35.8, c[1]);
      G.mv(1);
      G.dot(0, 0, 36.3, P[3] ? '#ff3a2a' : '#7a2a20', 1.3);
      if (G.lod >= 2) for (let k = 0; k < 6; k++) G.dot(G.ga > 0 ? 1.05 : -1.05, 0, 4 + k * 5, (Math.floor(e.rt * 4) + k) % 3 ? PAL.bulb : PAL.bulbOff, 0.9);
    },
  };

  // ---- spinning drop tower (drop) --------------------------------------------------------------
  FLAT.drop = {
    top: 41, smoke: [0, 0, 2],
    pose(r, ph, e) {
      let h = 0, rot = 0;
      if (ph.running) {
        const p = ph.progress;
        if (p < 0.55) h = smooth(p / 0.55);
        else if (p < 0.64) h = 1;
        else if (p < 0.71) { const u = (p - 0.64) / 0.07; h = 1 - 0.85 * u * u; }
        else if (p < 0.8) h = 0.15 * (1 - smooth((p - 0.71) / 0.09)) ;
        else h = 0;
        rot = TAU * runS(Math.min(1, p / 0.62), 0.2);
      }
      return [q3(h), q3(rot % TAU), ph.riders, e.lod >= 2 ? Math.floor(e.rt * 1.5) & 1 : 0];
    },
    draw(G, P, r, c, e) {
      const hc = 1.0 + P[0] * 32, rot = P[1], riders = P[2];
      G.cyl(0, 0, 0, 0.6, 5.5, c[2], { k: 0.92 });
      G.cyl(0, 0, 0.6, 1.1, 4.0, shd(c[2], 0.85));
      G.cyl(0, 0, 1.1, 38, 1.15, c[1]);
      if (G.lod >= 1) for (let h = 4; h < 37; h += 4) G.cyl(0, 0, h, h + 0.35, 1.22, PAL.white, { top: false, flat: true });
      // ring gondola with 8 outward seats
      const seat = (k, front) => {
        const t = rot + k * TAU / 8, cc = Math.cos(t), ss = Math.sin(t);
        if ((G.facing(cc, ss, 0) > 0) !== front) return;
        const a = cc * 3.5, b = ss * 3.5;
        G.ob([a, b, hc + 0.7], [cc * 0.35, ss * 0.35, 0], [-ss * 0.5, cc * 0.5, 0], [0, 0, 0.7], c[0]);
        if (((k * 3) % 8) < riders) {
          G.rider(a + cc * 0.5, b + ss * 0.5, hc + 0.6, r.id | 0, k, t, P[0] > 0.2);
          if (G.lod >= 2) { G.line(a + cc * 0.55, b + ss * 0.55, hc + 0.5, a + cc * 0.75, b + ss * 0.75, hc - 0.5, '#3a3a60', 1.4); }
        }
      };
      G.mv(1);
      for (let k = 0; k < 8; k++) seat(k, false);
      G.cyl(0, 0, hc, hc + 1.4, 3.3, c[0]);
      if (G.lod >= 2) bulbs(G, 0, 0, 3.32, hc + 0.7, 16, rot, P[0] > 0 ? Math.floor(e.rt * 8) % 3 : -1);
      for (let k = 0; k < 8; k++) seat(k, true);
      G.cyl(0, 0, hc + 1.4, hc + 1.7, 1.6, c[2]);
      G.mv(0);
      G.cyl(0, 0, 38, 39.4, 1.7, c[0]);
      G.cyl(0, 0, 39.4, 40.6, 1.0, c[2], { r1: 0.1 });
      G.mv(1);
      G.dot(0, 0, 40.8, P[3] ? '#ff3a2a' : '#7a2a20', 1.3);
    },
  };

  // ---- circus -----------------------------------------------------------------------------------------
  FLAT.circus = {
    top: 11, smoke: [0, 0, 3],
    pose(r, ph, e) { return [e.lod >= 1 ? Math.floor(e.rt * 6) : 0, ph.running ? 1 : 0]; },
    draw(G, P, r, c, e) {
      const rt = P[0] / 6, running = P[1];
      G.disc(0, 0, 0.05, 6.0, 'rgba(90,70,40,0.35)');
      // guy ropes (behind)
      const ropes = front => {
        if (G.lod < 1) return;
        G.beginSeg();
        for (let k = 0; k < 8; k++) {
          const t = k * TAU / 8 + 0.2, cc = Math.cos(t), ss = Math.sin(t);
          if ((G.facing(cc, ss, 0) > 0) !== front) continue;
          G.seg(cc * 5.25, ss * 5.25, 2.6, cc * 5.9, ss * 5.9, 0.05);
        }
        G.endSeg('#6a5a40', 0.7);
      };
      ropes(false);
      G.cyl(0, 0, 0, 2.6, 5.2, c[1], { top: false });
      band(G, 0, 0, 5.21, 0, 2.6, 20, c[0], c[1], 0);
      // entrance
      if (G.ga > 0) {
        G.fill([5.25, -1.0, 0, 5.25, 1.0, 0, 5.25, 0.0, 2.2], running ? '#f0d890' : '#3a2a22', null);
        G.fill([5.25, -1.0, 0, 5.25, -0.1, 2.2, 5.9, -1.6, 0.1], c[0], shd(c[0], 0.5), 0.6);
        G.fill([5.25, 1.0, 0, 5.25, 0.1, 2.2, 5.9, 1.6, 0.1], c[0], shd(c[0], 0.5), 0.6);
      }
      cone(G, 0, 0, 5.6, 2.6, 5.4, 20, c[0], c[1], 0, 2.4);
      cone(G, 0, 0, 2.4, 5.4, 7.6, 20, c[0], c[1], 0);
      valance(G, 0, 0, 5.6, 2.6, 0.7, 20, c[2], shd(c[2], 0.85), 0);
      ropes(true);
      G.line(0, 0, 7.4, 0, 0, 9.6, PAL.dark, 1.2);
      const wv = Math.sin(rt * 4) * 0.3;
      G.face([0, 0, 9.6, 1.4, 0.3, 9.2 + wv, 0, 0, 8.8], c[2], { k: 1.05 });
      // pennant strings
      if (G.lod >= 2) {
        for (let k = 0; k < 4; k++) {
          const t = k * TAU / 4 + 0.4, cc = Math.cos(t), ss = Math.sin(t);
          const pts = [];
          for (let j = 0; j <= 6; j++) { const u = j / 6; pts.push(cc * 5.4 * u, ss * 5.4 * u, 7.5 - 4.9 * u - Math.sin(u * Math.PI) * 0.5); }
          G.pline(pts, '#5a4a3a', 0.5);
          for (let j = 1; j < 6; j++) {
            const u = j / 6, a = cc * 5.4 * u, b = ss * 5.4 * u, h = 7.5 - 4.9 * u - Math.sin(u * Math.PI) * 0.5;
            G.fill([a, b, h, a + cc * 0.4, b + ss * 0.4, h - 0.25, a, b, h - 0.7], [c[0], c[2], '#3a8ad8', '#3ab04a'][(j + k) & 3]);
          }
        }
      }
      G.mv(1);
      if (running) bulbs(G, 0, 0, 5.62, 2.0, 20, 0, Math.floor(rt * 2) % 3);
    },
  };

  // ---- enterprise -------------------------------------------------------------------------------------
  FLAT.enterprise = {
    top: 15, smoke: [0, 0, 3],
    pose(r, ph) {
      let psi = 0, tau = 0;
      if (ph.running) {
        const p = ph.progress;
        psi = TAU * optVal(r, 'rotations', 3) * 2 * runS(p, 0.15);
        tau = 1.35 * smooth((p - 0.2) / 0.18) * (1 - smooth((p - 0.68) / 0.16));
      }
      return [q3(psi % TAU), q3(tau), ph.riders];
    },
    draw(G, P, r, c, e) {
      const psi = P[0], tau = P[1], riders = P[2], RW = 6.3;
      G.cyl(0, 0, 0, 0.45, 7.7, c[2], { topColor: '#c4c8cc' });
      G.mv(1);
      const st = Math.sin(tau), ct = Math.cos(tau);
      const hub = [-1.6 * st, 0, 3.2 + 4.5 * st];
      const n = [st, 0, ct], e1 = [0, 1, 0], e2 = [ct, 0, -st];
      // base block + arm
      const base = () => {
        G.box(-2.4, -1.6, 0.45, 1.2, 1.6, 2.2, c[2], { k: 0.85 });
        G.beam(-1.8, 0, 2.2, hub[0] - n[0] * 0.8, 0, hub[2] - n[2] * 0.8, PAL.dark, 4);
        G.beam(0.6, 0, 2.2, hub[0] - n[0] * 0.8, 0, hub[2] - n[2] * 0.8, shd(c[2], 0.7), 2.4);
      };
      const W = (u, rr) => [hub[0] + (e1[0] * Math.cos(u) + e2[0] * Math.sin(u)) * rr, hub[1] + (e1[1] * Math.cos(u) + e2[1] * Math.sin(u)) * rr, hub[2] + (e1[2] * Math.cos(u) + e2[2] * Math.sin(u)) * rr];
      G.push(G.dep(-0.6, 0, 1.8) - 0.4, base);
      const N = 16;
      for (let i = 0; i < N; i++) {
        const u = psi + i * TAU / N, u1 = psi + (i + 1) * TAU / N;
        const p0 = W(u, RW), p1 = W(u1, RW), pm = W((u + u1) / 2, RW);
        G.push(G.dep(pm[0], pm[1], pm[2]) - 0.05, () => { G.line(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], shd(c[2], 0.5), 4.2); G.line(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], c[2], 2.8); });
        if (i % 2 === 0) {
          const sp = W(u, RW * 0.5);
          G.push(G.dep(sp[0], sp[1], sp[2]) - 0.1, () => G.beam(hub[0], hub[1], hub[2], p0[0], p0[1], p0[2], c[2], 1.4));
        }
        const um = u + TAU / N / 2, gc = W(um, RW + 0.55);
        const er = [e1[0] * Math.cos(um) + e2[0] * Math.sin(um), e1[1] * Math.cos(um) + e2[1] * Math.sin(um), e1[2] * Math.cos(um) + e2[2] * Math.sin(um)];
        const et = [n[1] * er[2] - n[2] * er[1], n[2] * er[0] - n[0] * er[2], n[0] * er[1] - n[1] * er[0]];
        G.push(G.dep(gc[0], gc[1], gc[2]), () => {
          const col = i & 1 ? c[1] : c[0];
          G.ob(gc, [et[0] * 0.95, et[1] * 0.95, et[2] * 0.95], [n[0] * 0.85, n[1] * 0.85, n[2] * 0.85], [er[0] * 0.8, er[1] * 0.8, er[2] * 0.8], col,
            { cols: { py: col, px: shd(col, 0.82), nx: shd(col, 0.82), ny: shd(col, 0.5), nz: '#3a3a44', pz: PAL.white } });
          if (tau < 1.0 && ((i * 5) % N) < riders) G.rider(gc[0] + n[0] * 0.55, gc[1] + n[1] * 0.55, gc[2] + n[2] * 0.55, r.id | 0, i, Math.atan2(-er[1], -er[0]), tau > 0.2);
        });
      }
      G.push(G.dep(hub[0], hub[1], hub[2]) + 0.01, () => { G.cyl(hub[0], hub[1], hub[2] - 0.6, hub[2] + 0.6, 1.1, c[1]); });
      G.flush();
    },
  };

  // --------------------------------------------------------------------------
  // Stalls & facilities (1x1; +a = ride.dir = toward the path)
  // --------------------------------------------------------------------------
  // 2D product icons for stall signs: drawn in screen space around (x, y) =

  // a balloon over the balloon stall (A used its people sprites here)
  function balloon(G, col, a, b, h) {
    if (G.off) return;
    const ctx = G.ctx, x = G.sx(a, b), y = G.sy(a, b, h);
    ctx.beginPath(); ctx.ellipse(x, y - 2.6, 2.1, 2.6, 0, 0, TAU); ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = 0.6; ctx.strokeStyle = shd(col, 0.5); ctx.stroke();
    ctx.fillStyle = shd(col, 1.45); ctx.fillRect(x - 1.2, y - 4.3, 1, 1);
  }

  // Adapted from Lift Hill Tycoon (MIT), src/14_rideart.js:1938-2372
  const INK = '#2a1a12';
  function icon2d(ctx, name, x, y, s, rt, col) {
    const L = (px, py) => [x + px * s, y - py * s];
    const poly = (pts, fill) => {
      ctx.beginPath();
      pts.forEach((p, i) => { const q = L(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.stroke();
    };
    const ell = (cx, cy, rx, ry, fill, a0, a1) => {
      const q = L(cx, cy);
      ctx.beginPath(); ctx.ellipse(q[0], q[1], rx * s, ry * s, 0, a0 || 0, a1 == null ? TAU : a1);
      if (a1 != null) ctx.closePath();
      ctx.fillStyle = fill; ctx.fill(); ctx.stroke();
    };
    const rect = (x0, y0, x1, y1, fill) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], fill);
    ctx.save();
    ctx.lineWidth = Math.max(0.8, s * 0.09); ctx.strokeStyle = INK; ctx.lineJoin = 'round';
    switch (name) {
      // (noodles, bubble tea and the first-aid cross: icons for fused stalls A did not have)
      case 'noodles':
        {
          const a = L(-0.1, 1.2), b = L(1.0, 2.3), a2 = L(0.15, 1.15), b2 = L(1.15, 2.1);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]);
          ctx.strokeStyle = '#a06a30'; ctx.lineWidth = Math.max(1, s * 0.12); ctx.stroke();
          ctx.strokeStyle = INK; ctx.lineWidth = Math.max(0.8, s * 0.09);
        }
        ell(0, 1.1, 1.05, 0.95, '#f4f4f4', 0, Math.PI);
        ell(0, 1.1, 1.05, 0.3, '#f0d070');
        for (const k of [-0.5, 0, 0.5]) { const q = L(k, 1.12); ctx.beginPath(); ctx.ellipse(q[0], q[1], s * 0.22, s * 0.08, 0, 0, TAU); ctx.stroke(); }
        rect(-0.45, 0.05, 0.45, 0.2, '#d03a2a');
        break;
      case 'bubble_tea':
        poly([[-0.6, 1.7], [0.6, 1.7], [0.45, 0], [-0.45, 0]], '#e8c89a');
        for (const [px, py] of [[-0.25, 0.25], [0.05, 0.2], [0.3, 0.3], [-0.1, 0.45], [0.2, 0.55]]) ell(px, py, 0.12, 0.12, '#3a2418');
        ell(0, 1.75, 0.66, 0.2, '#f4f4f4');
        {
          const a = L(0.15, 1.8), b = L(0.4, 2.5);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
          ctx.lineWidth = Math.max(1.4, s * 0.2); ctx.stroke();
          ctx.strokeStyle = '#3aa0e0'; ctx.lineWidth = Math.max(1, s * 0.12); ctx.stroke();
          ctx.strokeStyle = INK; ctx.lineWidth = Math.max(0.8, s * 0.09);
        }
        break;
      case 'cross':
        rect(-0.95, 0.1, 0.95, 2.0, '#f4f4f4');
        poly([[-0.25, 1.65], [0.25, 1.65], [0.25, 1.3], [0.6, 1.3], [0.6, 0.8], [0.25, 0.8], [0.25, 0.45], [-0.25, 0.45], [-0.25, 0.8], [-0.6, 0.8], [-0.6, 1.3], [-0.25, 1.3]], '#d8302a');
        break;
      case 'burger':
        ell(0, 0.35, 1.0, 0.28, '#d89040');
        rect(-1.05, 0.55, 1.05, 0.85, '#7a3e1e');
        poly([[-1.05, 0.85], [1.05, 0.85], [0.7, 0.72], [0.3, 0.86], [-0.2, 0.7], [-0.6, 0.86], [-1.0, 0.72]], '#f0c030');
        poly([[-1.1, 0.95], [1.1, 0.95], [0.9, 0.82], [0.45, 0.95], [0, 0.82], [-0.45, 0.95], [-0.9, 0.82]], '#5cb030');
        ell(0, 0.98, 1.0, 0.72, '#e8a850', Math.PI, TAU);
        ctx.fillStyle = '#fff4d8';
        for (const [px, py] of [[-0.4, 1.35], [0.1, 1.5], [0.5, 1.3], [-0.05, 1.2], [-0.6, 1.15]]) { const q = L(px, py); ctx.fillRect(q[0] - s * 0.06, q[1] - s * 0.04, s * 0.12, s * 0.08); }
        break;
      case 'drink':
        poly([[-0.62, 1.7], [0.62, 1.7], [0.45, 0], [-0.45, 0]], '#e0302c');
        poly([[-0.56, 1.25], [0.56, 1.25], [0.5, 0.75], [-0.5, 0.75]], '#f4f4f4');
        rect(-0.72, 1.7, 0.72, 1.88, '#f4f4f4');
        ctx.lineWidth = Math.max(1.2, s * 0.16); ctx.strokeStyle = INK;
        { const a = L(0.2, 1.88), b = L(0.55, 2.45); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.strokeStyle = '#f4d040'; ctx.lineWidth = Math.max(0.8, s * 0.09); ctx.stroke(); }
        break;
      case 'ice_cream':
        poly([[-0.62, 1.2], [0.62, 1.2], [0, -0.1]], '#d8a050');
        ctx.beginPath(); { const a = L(-0.35, 0.9), b = L(0.15, 0.2), c2 = L(0.35, 0.9), d = L(-0.15, 0.2); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); } ctx.strokeStyle = '#a06a30'; ctx.stroke(); ctx.strokeStyle = INK;
        ell(0, 1.42, 0.72, 0.45, '#f4a8c4');
        ell(0, 1.95, 0.5, 0.36, '#f8f0e0');
        ell(0.12, 2.35, 0.14, 0.14, '#e02a2a');
        break;
      case 'cotton_candy':
        { const a = L(0, 0), b = L(0, 1.1); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineWidth = Math.max(1, s * 0.14); ctx.stroke(); ctx.lineWidth = Math.max(0.8, s * 0.09); }
        ell(-0.45, 1.45, 0.55, 0.5, '#f4a0cc'); ell(0.45, 1.5, 0.55, 0.5, '#f4a0cc'); ell(0, 1.9, 0.6, 0.55, '#f8c4e0');
        break;
      case 'pizza':
        poly([[-1.0, 1.9], [1.0, 1.9], [0, 0]], '#f4c840');
        poly([[-1.08, 2.1], [1.08, 2.1], [1.0, 1.85], [-1.0, 1.85]], '#c8783a');
        ell(-0.35, 1.45, 0.2, 0.17, '#d0302a'); ell(0.35, 1.5, 0.2, 0.17, '#d0302a'); ell(0, 0.85, 0.18, 0.15, '#d0302a');
        break;
      case 'popcorn':
        for (const [px, py] of [[-0.55, 1.75], [-0.1, 1.95], [0.35, 1.85], [0.65, 1.7], [-0.3, 2.15], [0.15, 2.2]]) ell(px, py, 0.3, 0.26, '#f8ecb0');
        poly([[-0.8, 1.65], [0.8, 1.65], [0.55, 0], [-0.55, 0]], '#f4f4f4');
        for (const k of [-0.5, 0.05]) poly([[k, 1.65], [k + 0.3, 1.65], [k * 0.7 + 0.2, 0], [k * 0.7, 0]], '#e02a2a');
        break;
      case 'hot_dog':
        ell(0, 0.6, 1.1, 0.5, '#e0a048');
        ell(0, 0.9, 1.2, 0.26, '#b8482a');
        ctx.strokeStyle = '#f4d020'; ctx.lineWidth = Math.max(0.8, s * 0.1);
        ctx.beginPath(); for (let i = 0; i <= 8; i++) { const q = L(-0.9 + i * 0.225, 0.98 + (i & 1) * 0.1); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); } ctx.stroke();
        ctx.strokeStyle = INK; ctx.lineWidth = Math.max(0.8, s * 0.09);
        ell(0, 0.55, 1.0, 0.2, '#d89040', 0, Math.PI);
        break;
      case 'fries':
        for (let i = 0; i < 6; i++) rect(-0.62 + i * 0.22, 1.0, -0.47 + i * 0.22, 1.7 + ((i * 3) % 4) * 0.12, '#f4d040');
        poly([[-0.85, 1.2], [0.85, 1.2], [0.6, 0], [-0.6, 0]], '#e02a2a');
        poly([[-0.35, 1.2], [0.35, 1.2], [0, 0.8]], '#f4f4f4');
        break;
      case 'lemonade':
        poly([[-0.55, 1.6], [0.55, 1.6], [0.42, 0], [-0.42, 0]], '#f4e050');
        rect(-0.62, 1.6, 0.62, 1.75, '#f4f4f4');
        ell(0.6, 1.62, 0.42, 0.42, '#f8f080'); ell(0.6, 1.62, 0.25, 0.25, '#f0d830');
        { const a = L(-0.15, 1.75), b = L(-0.35, 2.35); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.strokeStyle = '#e84a8a'; ctx.lineWidth = Math.max(1, s * 0.12); ctx.stroke(); }
        break;
      case 'coffee':
        poly([[-0.7, 1.3], [0.55, 1.3], [0.45, 0], [-0.6, 0]], '#f2eee4');
        ell(-0.08, 1.3, 0.62, 0.16, '#6a3a1a');
        ctx.lineWidth = Math.max(1, s * 0.14); { const q = L(0.62, 0.72); ctx.beginPath(); ctx.ellipse(q[0], q[1], s * 0.26, s * 0.32, 0, -HP, HP); ctx.stroke(); }
        ctx.strokeStyle = 'rgba(240,240,240,0.9)'; ctx.lineWidth = Math.max(0.8, s * 0.1);
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          for (let i = 0; i <= 6; i++) { const q = L(-0.3 + k * 0.4 + Math.sin(i * 1.1 + rt * 4 + k) * 0.12, 1.5 + i * 0.13); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
          ctx.stroke();
        }
        break;
      case 'souvenir':
        poly([[-0.8, 1.45], [0.8, 1.45], [0.95, 0], [-0.95, 0]], '#b0783a');
        ctx.lineWidth = Math.max(1, s * 0.12);
        { const a = L(-0.4, 1.45), b = L(-0.25, 1.95), c2 = L(0.25, 1.95), d = L(0.4, 1.45); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); ctx.stroke(); }
        ctx.lineWidth = Math.max(0.8, s * 0.09);
        { const st = []; for (let i = 0; i < 10; i++) { const t = -HP + i * Math.PI / 5, rr = i & 1 ? 0.22 : 0.52; st.push([Math.cos(t) * rr, 0.72 - Math.sin(t) * rr]); } poly(st, '#f4d040'); }
        break;
      case 'hat':
        ell(0, 0.45, 1.25, 0.38, col || '#3a6ae0');
        ell(0, 0.85, 0.66, 0.6, shd(col || '#3a6ae0', 1.15), Math.PI, TAU);
        rect(-0.64, 0.55, 0.64, 0.8, '#f4d040');
        break;
      case 'tshirt':
        poly([[-0.4, 2.0], [0.4, 2.0], [1.05, 1.6], [0.8, 1.2], [0.55, 1.35], [0.55, 0], [-0.55, 0], [-0.55, 1.35], [-0.8, 1.2], [-1.05, 1.6]], col || '#3aa04a');
        { const st = []; for (let i = 0; i < 10; i++) { const t = -HP + i * Math.PI / 5, rr = i & 1 ? 0.14 : 0.32; st.push([Math.cos(t) * rr, 1.0 - Math.sin(t) * rr]); } poly(st, '#f4d040'); }
        break;
      case 'info':
        ell(0, 1.0, 0.95, 0.95, '#2f6fd8');
        ctx.fillStyle = '#ffffff';
        { const q = L(-0.14, 1.0); ctx.fillRect(q[0], q[1] - 0.05 * s, 0.28 * s, 0.65 * s); const d = L(0, 1.5); ctx.beginPath(); ctx.arc(d[0], d[1], 0.16 * s, 0, TAU); ctx.fill(); }
        break;
      default:
        ell(0, 1, 0.9, 0.9, '#a0a0a8');
    }
    ctx.restore();
  }
  const STALL_ICON = {
    burger_bar: 'burger', drinks_stall: 'drink', ice_cream_stall: 'ice_cream', cotton_candy_stall: 'cotton_candy',
    pizza_stall: 'pizza', popcorn_stall: 'popcorn', hot_dog_stall: 'hot_dog', fries_stall: 'fries', lemonade_stall: 'lemonade',
    coffee_shop: 'coffee', souvenir_stall: 'souvenir', hat_stall: 'hat', tshirt_stall: 'tshirt',
    noodle_bar: 'noodles', bubble_tea_stall: 'bubble_tea',
  };
  // billboard sign on a stall roof
  function sign(G, name, a, b, h, size, rt, col) {
    if (G.off) return;
    const x = G.sx(a, b), y = G.sy(a, b, h), s = size * G.zoom;
    icon2d(G.ctx, name, x, y, s, rt, col);
    bbAdd(x - 1.3 * s, y - 2.6 * s, x + 1.3 * s, y);
  }
  // generic kiosk: body, hatch, counter, awning, roof
  function kiosk(G, c, o) {
    const front = G.ga > 0;
    G.box(-1.85, -1.85, 0, 1.85, 1.85, 0.22, PAL.concrete, { k: 0.95 });
    const awning = () => {
      const n = 6, a0 = 1.1, a1 = 1.75, h0 = 2.62, h1 = 2.3;
      for (let i = 0; i < n; i++) {
        const b0 = -1.65 + i * 3.3 / n, b1 = b0 + 3.3 / n;
        G.face([a0, b0, h0, a1, b0, h1, a1, b1, h1, a0, b1, h0], i & 1 ? PAL.white : (o.awning || c[1]), CANVAS_2);
        if (G.lod >= 2) G.face([a1, b0, h1, a1, b1, h1, a1 + 0.02, (b0 + b1) / 2, h1 - 0.3], i & 1 ? PAL.white : (o.awning || c[1]), { n: [1, 0, 0], mat: 'canvas' });
      }
    };
    const frontStuff = () => {
      G.fill([1.12, -1.2, 1.28, 1.12, 1.2, 1.28, 1.12, 1.2, 2.3, 1.12, -1.2, 2.3], '#3a2a22');
      if (G.lod >= 1) {
        G.fill([1.12, -1.2, 2.0, 1.12, 1.2, 2.0, 1.12, 1.2, 2.3, 1.12, -1.2, 2.3], '#5a4636');
        G.rider(0.85, 0.35, 1.3, 7, (o.seed | 0) & 7, 0, false);
      }
      G.box(1.1, -1.35, 1.05, 1.5, 1.35, 1.28, c[2]);
      if (o.counter) o.counter();
      awning();
    };
    if (!front) awning();
    G.box(-1.5, -1.45, 0.22, 1.1, 1.45, 2.6, c[0]);
    if (G.lod >= 1) {
      // side stripe
      const sb = G.gb > 0 ? 1.46 : -1.46;
      G.fill([-1.5, sb, 0.7, 1.1, sb, 0.7, 1.1, sb, 0.95, -1.5, sb, 0.95], c[1]);
    }
    if (front) frontStuff();
    G.box(-1.75, -1.7, 2.6, 1.35, 1.7, 2.95, c[1], { k: 1.02 });
    if (G.lod >= 2) G.box(-1.8, -1.75, 2.58, 1.4, 1.75, 2.66, shd(c[1], 0.7), { top: false });
  }
  const STALLS = {};
  const kioskArt = (iconName, o) => ({
    draw(G, c, rt, r) {
      kiosk(G, c, o || {});
      sign(G, iconName, -0.2, 0, 2.95, 11.5, rt, (o && o.iconCol) ? c[o.iconCol] : null);
    },
    anim: iconName === 'coffee',
  });
  for (const id in STALL_ICON) {
    const nm = STALL_ICON[id];
    STALLS[id] = kioskArt(nm, nm === 'hat' || nm === 'tshirt' ? { iconCol: 1 } : null);
  }
  STALLS.balloon_stall = {
    anim: true,
    draw(G, c, rt, r) {
      kiosk(G, c, {});
      const cols = [28, 17, 7, 14, 30, 5, 20];
      const pos = [[-0.6, -0.8], [0.2, -0.9], [-0.9, 0.3], [0.1, 0.5], [-0.3, -0.1], [0.5, 1.0], [-1.0, 1.0]];
      for (let k = 0; k < pos.length; k++) {
        const [a, b] = pos[k], bob = Math.sin(rt * 2 + k * 1.3) * 0.25;
        G.line(a * 0.3, b * 0.3, 2.95, a, b, 4.6 + (k % 3) * 0.6 + bob, '#606060', 0.5);
        balloon(G, hexOf(cols[k]), a, b, 4.2 + (k % 3) * 0.6 + bob);
      }
    },
  };
  STALLS.info_kiosk = {
    draw(G, c, rt) {
      G.box(-1.85, -1.85, 0, 1.85, 1.85, 0.22, PAL.concrete, { k: 0.95 });
      G.cyl(0, 0, 0.22, 2.3, 1.55, c[0]);
      if (G.lod >= 1) {
        band(G, 0, 0, 1.56, 1.2, 2.0, 12, PAL.glass, c[0], 0.26, { k: 1 });
        if (G.ga > 0) G.rider(1.2, 0, 1.2, 9, 3, 0, false);
      }
      G.cyl(0, 0, 1.0, 1.15, 1.75, c[2], { topColor: shd(c[2], 1.05) });
      cone(G, 0, 0, 2.1, 2.3, 3.4, 12, c[1], c[0], 0);
      G.line(0, 0, 3.4, 0, 0, 4.0, PAL.dark, 1);
      sign(G, 'info', 0, 0, 3.9, 9.5, rt);
      // map rack / umbrellas
      if (G.lod >= 2) {
        const sb = G.gb > 0 ? 1 : -1;
        G.box(0.4, sb * 1.6, 0.22, 1.2, sb * 1.9, 1.4, '#e8e0c8');
        G.line(-0.9, sb * 1.7, 0.22, -0.9, sb * 1.7, 1.6, '#3a6ae0', 1.4);
      }
    },
  };
  STALLS.toilets = {
    draw(G, c, rt) {
      G.box(-1.85, -1.85, 0, 1.85, 1.85, 0.22, PAL.concrete, { k: 0.95 });
      const ridge = 3.7;
      G.box(-1.6, -1.6, 0.22, 1.2, 1.6, 2.5, c[0]);
      if (G.ga > 0 && G.lod >= 1 && !G.off) {
        for (const [b, man] of [[-0.78, true], [0.78, false]]) {
          G.fill([1.22, b - 0.5, 0.22, 1.22, b + 0.5, 0.22, 1.22, b + 0.5, 1.95, 1.22, b - 0.5, 1.95], shd(c[2], 0.75), shd(c[2], 0.4), 0.8);
          // pictogram plate
          const x = G.sx(1.23, b), y = G.sy(1.23, b, 2.2), s = 2.6 * G.zoom, ctx = G.ctx;
          ctx.fillStyle = '#2f5fb8'; ctx.fillRect(x - s * 1.1, y - s * 1.2, s * 2.2, s * 2.2);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(x, y - s * 0.65, s * 0.3, 0, TAU); ctx.fill();
          ctx.beginPath();
          if (man) { ctx.rect(x - s * 0.35, y - s * 0.3, s * 0.7, s * 1.05); }
          else { ctx.moveTo(x, y - s * 0.32); ctx.lineTo(x + s * 0.55, y + s * 0.75); ctx.lineTo(x - s * 0.55, y + s * 0.75); ctx.closePath(); }
          ctx.fill();
        }
      }
      // pitched roof, ridge along b
      const rf = [1.5, -1.8, 2.45, -0.2, -1.8, ridge, -0.2, 1.8, ridge, 1.5, 1.8, 2.45], rb = [-1.9, -1.8, 2.45, -0.2, -1.8, ridge, -0.2, 1.8, ridge, -1.9, 1.8, 2.45];
      const gs = G.gb > 0 ? 1.6 : -1.6;
      G.face([1.2, gs, 2.5, -1.6, gs, 2.5, -0.2, gs, ridge - 0.1], c[0], { n: [0, Math.sign(gs), 0] });
      if (G.ga > 0) { G.face(rb, c[2], SHINGLE); G.face(rf, c[2], SHINGLE); } else { G.face(rf, c[2], SHINGLE); G.face(rb, c[2], SHINGLE); }
      // WC board (the per-frame layer: its word follows the language)
      G.mv(1);
      if (G.off) return;
      const x = G.sx(-0.2, 0), y = G.sy(-0.2, 0, ridge + 1.4), ctx = G.ctx, s = G.zoom;
      const txt = T('skin.classic.wc');
      ctx.font = 'bold ' + Math.max(5, 8.5 * s) + 'px ' + FONT;
      const w = Math.max(18 * s, ctx.measureText(txt).width + 6 * s);
      G.line(-0.2, 0, ridge, -0.2, 0, ridge + 0.6, PAL.dark, 1);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#2f5fb8'; ctx.lineWidth = Math.max(1, 1.2 * s);
      ctx.fillRect(x - w / 2, y - 6 * s, w, 12 * s); ctx.strokeRect(x - w / 2, y - 6 * s, w, 12 * s);
      ctx.fillStyle = '#2f5fb8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 0.5 * s);
      bbAdd(x - w / 2, y - 6 * s, x + w / 2, y + 6 * s);
    },
  };
  STALLS.atm = {
    draw(G, c, rt) {
      G.box(-1.85, -1.85, 0, 1.85, 1.85, 0.22, PAL.concrete, { k: 0.95 });
      G.box(-1.0, -1.0, 0.22, 0.55, 1.0, 2.7, c[0]);
      if (G.ga > 0 && G.lod >= 1) {
        G.fill([0.57, -0.6, 1.6, 0.57, 0.6, 1.6, 0.57, 0.6, 2.3, 0.57, -0.6, 2.3], '#1a3a6a', '#101820', 0.8);
        if (G.lod >= 2) G.fill([0.58, -0.45, 1.7, 0.58, 0.45, 1.7, 0.58, 0.45, 2.2, 0.58, -0.45, 2.2], (Math.floor(rt * 2) & 1) ? '#5ab0f0' : '#4aa0e0');
        G.box(0.55, -0.55, 1.15, 0.85, 0.55, 1.45, '#8a8f98');
        G.fill([0.57, -0.3, 0.9, 0.57, 0.3, 0.9, 0.57, 0.3, 1.0, 0.57, -0.3, 1.0], '#101010');
      }
      G.box(-1.15, -1.15, 2.7, 0.7, 1.15, 2.95, c[2]);
      // sign (the per-frame layer: its word follows the language)
      G.mv(1);
      if (G.off) return;
      const x = G.sx(-0.2, 0), y = G.sy(-0.2, 0, 4.0), ctx = G.ctx, s = G.zoom;
      const txt = T('skin.classic.atm') + ' $';
      ctx.font = 'bold ' + Math.max(5, 8 * s) + 'px ' + FONT;
      const w = ctx.measureText(txt).width + 6 * s;
      G.line(-0.2, 0, 2.95, -0.2, 0, 3.4, PAL.dark, 1);
      ctx.fillStyle = c[0]; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, 1.2 * s);
      ctx.fillRect(x - w / 2, y - 6 * s, w, 12 * s); ctx.strokeRect(x - w / 2, y - 6 * s, w, 12 * s);
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 0.5 * s);
      bbAdd(x - w / 2, y - 6 * s, x + w / 2, y + 6 * s);
    },
  };

  // --------------------------------------------------------------------------
  // Ride entrances / exits (1 tile, +a = el.dir = toward the path)
  // --------------------------------------------------------------------------
  function entranceArt(G, kind, cat, c) {
    const isIn = kind !== 'out';
    const roof = isIn ? c[0] : c[1], trim = isIn ? c[1] : c[0];
    G.box(-1.9, -1.9, 0, 1.9, 1.9, 0.25, PAL.concrete, { topColor: PAL.paving });
    if (G.lod >= 2) {
      // walkway arrow (points into the ride for entrances, out for exits)
      const s = isIn ? -1 : 1;
      G.fill([s * 1.1, 0, 0.26, s * 0.2, 0.7, 0.26, s * 0.2, 0.3, 0.26, s * -1.0, 0.3, 0.26, s * -1.0, -0.3, 0.26, s * 0.2, -0.3, 0.26, s * 0.2, -0.7, 0.26],
        isIn ? 'rgba(60,150,70,0.55)' : 'rgba(200,70,50,0.55)');
    }
    const wood = cat === 'gentle' || cat === 'transport';
    const post = wood ? PAL.wood : cat === 'water' ? '#e8f0f4' : c[2];
    const pillars = side => {
      const b0 = side * 1.3, b1 = side * 1.85;
      if (cat === 'coaster') {
        lattice(G, -0.9, (b0 + b1) / 2, 0.28, 0.25, 3.1, post, 0.9);
        lattice(G, 0.9, (b0 + b1) / 2, 0.28, 0.25, 3.1, post, 0.9);
      } else {
        G.box(-1.2, Math.min(b0, b1), 0.25, -0.6, Math.max(b0, b1), 3.1, post);
        G.box(0.6, Math.min(b0, b1), 0.25, 1.2, Math.max(b0, b1), 3.1, post);
        if (G.lod >= 1) { const bm = (b0 + b1) / 2; G.line(-0.6, bm, 0.8, 0.6, bm, 0.8, trim, 1.4); G.line(-0.6, bm, 1.45, 0.6, bm, 1.45, trim, 1.4); }
      }
      if (cat === 'water' && G.lod >= 1 && side === (G.gb > 0 ? 1 : -1)) {
        G.disc(0, side * 1.87, 2.0, 0.55, null, '#e8402c', 2.2);
      }
    };
    const near = G.gb > 0 ? 1 : -1;
    pillars(-near);
    // roof by category
    if (wood) {
      const rf = [1.55, -2.05, 3.1, 0, -2.05, 4.7, 0, 2.05, 4.7, 1.55, 2.05, 3.1], rb = [-1.55, -2.05, 3.1, 0, -2.05, 4.7, 0, 2.05, 4.7, -1.55, 2.05, 3.1];
      G.box(-1.35, -1.95, 3.0, 1.35, 1.95, 3.15, trim);
      G.face([1.3, near * 1.9, 3.15, -1.3, near * 1.9, 3.15, 0, near * 1.9, 4.55], trim, { n: [0, near, 0] });
      if (G.ga > 0) { G.face(rb, roof, SHINGLE); G.face(rf, roof, SHINGLE); } else { G.face(rf, roof, SHINGLE); G.face(rb, roof, SHINGLE); }
      if (cat === 'transport' && G.lod >= 1) { G.disc(0, near * 1.92, 3.75, 0.5, '#f8f4e8', PAL.dark, 0.8); G.line(0, near * 1.93, 3.75, 0, near * 1.93, 4.05, PAL.dark, 0.8); G.line(0, near * 1.93, 3.75, 0.2, near * 1.93, 3.75, PAL.dark, 0.8); }
      else flag(G, 0, 0, 5.9, 1.0, trim, G.rt, 0.7);
    } else if (cat === 'coaster') {
      G.box(-1.45, -2.0, 3.1, 1.45, 2.0, 3.45, roof);
      // arched track-like crest
      const pts = [], pts2 = [];
      for (let i = 0; i <= 10; i++) { const u = i / 10, b = -1.9 + 3.8 * u, h = 3.45 + Math.sin(u * Math.PI) * 1.3; pts.push(-0.15, b, h); pts2.push(0.15, b, h); }
      G.pline(pts, trim, 1.6); G.pline(pts2, trim, 1.6);
      G.beginSeg(); for (let i = 1; i < 10; i++) { const u = i / 10, b = -1.9 + 3.8 * u, h = 3.45 + Math.sin(u * Math.PI) * 1.3; G.seg(0, b, 3.45, 0, b, h); } G.endSeg(shd(trim, 0.7), 0.7);
    } else if (cat === 'water') {
      G.box(-1.45, -2.0, 3.1, 1.45, 2.0, 3.45, roof);
      const sa = G.ga > 0 ? 1.47 : -1.47;
      for (let i = 0; i < 6; i++) { const b = -1.9 + i * 0.76; G.face([sa, b, 3.45, sa, b + 0.76, 3.45, sa * 1.03, b + 0.38, 2.9], '#3a8ad8', { n: [Math.sign(sa), 0, 0] }); }
      // curling wave crest on the roof
      const wv = [];
      for (let i = 0; i <= 10; i++) { const u = i / 10; wv.push(0, -1.6 + 3.0 * u, 3.45 + Math.sin(u * Math.PI * 0.9) * 1.5 * u); }
      wv.push(0, 1.2, 4.9, 0, 0.7, 4.7, 0, 1.0, 4.3, 0, 1.6, 3.45);
      G.face(wv, '#3a8ad8', { n: [1, 0, 0], stroke: G.lod >= 2 ? '#f4f8ff' : null, lw: 1 });
    } else {
      // thrill: wedge roof rising toward the ride, chevron stripes, bolt emblem
      G.box(-1.5, -2.0, 3.1, 1.5, 2.0, 3.35, shd(roof, 0.8));
      const top = [1.5, -2.0, 3.35, 1.5, 2.0, 3.35, -1.5, 2.0, 4.6, -1.5, -2.0, 4.6];
      const sideL = [1.5, -2.0, 3.35, -1.5, -2.0, 3.35, -1.5, -2.0, 4.6], sideR = [1.5, 2.0, 3.35, -1.5, 2.0, 3.35, -1.5, 2.0, 4.6];
      const back = [-1.5, -2.0, 3.35, -1.5, 2.0, 3.35, -1.5, 2.0, 4.6, -1.5, -2.0, 4.6];
      if (G.ga < 0) G.face(back, shd(roof, 0.85), { n: [-1, 0, 0] });
      G.face(G.gb > 0 ? sideR : sideL, shd(roof, 0.9), { n: [0, G.gb > 0 ? 1 : -1, 0] });
      G.face(top, roof, { n: [1.25, 0, 3], mat: 'metal' });
      if (G.lod >= 1) {
        for (const k of [-1.1, 0.1]) {
          const u0 = (k + 1.5) / 3, u1 = (k + 0.55 + 1.5) / 3, h0 = 3.36 + 1.25 * (1 - u0), h1 = 3.36 + 1.25 * (1 - u1);
          G.fill([-k, -2.0, h0, -k - 0.55, -2.0, h1, -k - 0.55, 2.0, h1, -k, 2.0, h0].map((v, i) => (i % 3 === 2 ? v + 0.02 : v)), trim);
        }
        const bx = 0.2, bh = 4.1;
        G.fill([bx, -0.1, bh + 0.9, bx, 0.35, bh + 0.2, bx, 0.05, bh + 0.25, bx, 0.25, bh - 0.5, bx, -0.25, bh + 0.35, bx, 0.05, bh + 0.3], '#ffd82a', PAL.ink, 0.6);
      }
    }
    // sign board under the front edge of the roof
    if (G.lod >= 1) {
      const sa = G.ga > 0 ? 1 : -1, ap = sa * 1.47;
      G.box(sa > 0 ? 1.4 : -1.52, -1.25, 2.25, sa > 0 ? 1.52 : -1.4, 1.25, 3.05, isIn ? '#2f7a3e' : '#9a2e24');
      if (G.lod >= 2) G.ptext(T(isIn ? 'skin.classic.entrance' : 'skin.classic.exit'), ap + sa * 0.07, 0, 2.65, 0, 1, 0.55, 2.2, '#fff8e0');
    }
    pillars(near);
  }

  // --------------------------------------------------------------------------
  // Park entrance: 3 tiles in a row; drawn once over the whole footprint via
  // R.multi from each part's drawer call.
  // --------------------------------------------------------------------------
  function parkEntranceArt(G, name, rt, closed) {
    // local frame: a = outward (el.dir), b = across the 3 tiles (centre tile
    // spans b in [-2, 2], the booths [2, 6] and [-6, -2])
    const near = G.gb > 0 ? 1 : -1, sa = G.ga > 0 ? 1 : -1;
    const STONE = '#e9dcbf', RED = '#c23a2a', GREEN = '#2c5a3a', GOLD = '#e2b84a';
    const PH = 11.2, B0 = 8.2, B1 = 10.6;          // pillar top, sign board bottom/top
    // paving over the whole footprint, walkway stripes on the centre tile
    G.box(-2, -2, 0, 2, 2, 0.22, PAL.concrete, { topColor: '#d2c29e' });
    if (G.lod >= 2) {
      G.beginSeg();
      for (let k = -3; k <= 3; k++) G.seg(k * 0.55, -1.95, 0.23, k * 0.55, 1.95, 0.23);
      G.endSeg('rgba(0,0,0,0.12)', 0.5);
    }
    // Adapted from Lift Hill Tycoon (MIT), src/14_rideart.js:2297-2320 (the ticket booths on the side tiles)
    const booth = side => {
      const bc = side * 4.1;
      G.box(-1.7, bc - 1.55, 0.22, 1.7, bc + 1.55, 3.4, STONE);
      if (G.lod >= 1) {
        // ticket window toward the walkway (with a clerk) and toward the outside
        const wb = bc - side * 1.56;
        if (G.gb * side < 0) {
          G.fill([-0.9, wb, 1.3, 0.9, wb, 1.3, 0.9, wb, 2.5, -0.9, wb, 2.5], '#34424e', '#7a5a34', 1.2);
          G.rider(0, wb + side * 0.3, 1.35, 11, side > 0 ? 1 : 2, side > 0 ? -HP : HP, false);
        }
        if (G.ga > 0) G.fill([1.71, bc - 0.8, 1.3, 1.71, bc + 0.8, 1.3, 1.71, bc + 0.8, 2.5, 1.71, bc - 0.8, 2.5], '#34424e', '#7a5a34', 1.2);
        else G.fill([-1.71, bc - 0.8, 1.3, -1.71, bc + 0.8, 1.3, -1.71, bc + 0.8, 2.5, -1.71, bc - 0.8, 2.5], '#34424e', '#7a5a34', 1.2);
        // striped awning over the walkway window
        if (G.gb * side < 0) {
          for (let k = 0; k < 4; k++) { const a0 = -1.2 + k * 0.6; G.face([a0, wb, 3.0, a0 + 0.6, wb, 3.0, a0 + 0.6, wb - side * 0.7, 2.55, a0, wb - side * 0.7, 2.55], k & 1 ? PAL.white : RED, CANVAS_2); }
        }
      }
      // striped pyramid roof
      const ap = [0, bc, 6.1], cs = [[-2.0, bc - 1.85], [2.0, bc - 1.85], [2.0, bc + 1.85], [-2.0, bc + 1.85]];
      for (let k = 0; k < 4; k++) { const A = cs[k], B = cs[(k + 1) & 3]; G.face([A[0], A[1], 3.4, B[0], B[1], 3.4, ap[0], ap[1], ap[2]], k & 1 ? PAL.white : RED, CANVAS); }
      G.ball(0, bc, 6.25, 0.3, GOLD);
      // turnstile toward the walkway
      if (G.lod >= 2) { const tb = side * 2.3; G.cyl(0.9, tb, 0.22, 1.2, 0.18, PAL.metal); G.line(0.9, tb, 1.1, 0.9, tb - side * 0.8, 1.1, PAL.metal, 1); }
    };
    const pillar = side => {
      const b = side * 2.15;
      G.box(-0.72, b - 0.62, 0.22, 0.72, b + 0.62, PH, STONE);
      G.box(-0.9, b - 0.8, 0.22, 0.9, b + 0.8, 1.1, shd(STONE, 0.86));
      if (G.lod >= 1) G.box(-0.78, b - 0.68, 4.2, 0.78, b + 0.68, 4.6, RED, { k: 1 });
      G.box(-0.95, b - 0.85, PH, 0.95, b + 0.85, PH + 0.45, RED);
      const t = PH + 0.45;
      G.face([-0.95, b - 0.85, t, 0.95, b - 0.85, t, 0, b, t + 1.6], RED, SHINGLE_C);
      G.face([0.95, b - 0.85, t, 0.95, b + 0.85, t, 0, b, t + 1.6], shd(RED, 1.05), SHINGLE_C);
      G.face([0.95, b + 0.85, t, -0.95, b + 0.85, t, 0, b, t + 1.6], RED, SHINGLE_C);
      G.face([-0.95, b + 0.85, t, -0.95, b - 0.85, t, 0, b, t + 1.6], shd(RED, 1.05), SHINGLE_C);
      flag(G, 0, b, t + 3.1, 1.7, side > 0 ? '#3a8ad8' : '#f0c030', rt, 0.6);
    };
    const board = () => {
      // posts at the outer ends (standing on the booth tiles, behind the booths' roofs)
      for (const s of [-1, 1]) G.box(-0.3, s * 5.5 - 0.3, 0.22, 0.3, s * 5.5 + 0.3, B0, STONE);
      G.box(-0.85, -5.9, B0, 0.85, 5.9, B1, GREEN);
      G.box(-0.95, -6.0, B1, 0.95, 6.0, B1 + 0.28, GOLD);
      G.box(-0.95, -6.0, B0 - 0.25, 0.95, 6.0, B0, GOLD);
      // crest
      G.face([0, -1.3, B1 + 0.28, 0, 1.3, B1 + 0.28, 0, 0, B1 + 1.7], GOLD, { k: 1.05 });
      G.ball(0, 0, B1 + 1.0, 0.35, RED);
      if (G.lod >= 1) {
        G.ptext(name, sa * 0.87, 0, (B0 + B1) / 2, 0, 1, 1.35, 10.6, '#fff4c4', { outline: 'rgba(0,0,0,0.35)' });
        if (G.lod >= 2) for (let k = -5; k <= 5; k++) G.dot(sa * 0.97, k * 1.05, B0 - 0.12, (k + Math.floor(rt * 3)) & 1 ? PAL.bulb : '#ffcf60', 0.8);
      }
      // arch under the board between the pillars
      const pts = [];
      for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push(0, -1.53 + 3.06 * u, 6.4 + Math.sin(u * Math.PI) * 1.2); }
      G.pline(pts, GOLD, 2.4);
      if (closed) closedSign();
    };
    // park closed: a red plate hanging from the arch, above the guests'
    // heads, with "Closed" on it (a plain white bar when zoomed out)
    const closedSign = () => {
      const P0 = 4.9, P1 = 6.2, W = 1.45, fa = sa * 0.13;
      if (G.lod >= 1) for (const s of [-1, 1]) G.line(0, s * 0.95, P1, 0, s * 0.95, 7.1, PAL.metal, 0.8);
      G.box(-0.1, -W, P0, 0.1, W, P1, RED, { stroke: 'rgba(40,0,0,0.5)' });
      if (G.lod >= 1) G.ptext(T('skin.classic.closed'), fa, 0, (P0 + P1) / 2, 0, 1, 0.78, 2 * W - 0.5, '#fff6e8');
      else G.fill([fa, -W * 0.65, P0 + 0.5, fa, W * 0.65, P0 + 0.5, fa, W * 0.65, P1 - 0.5, fa, -W * 0.65, P1 - 0.5], '#fff6e8');
    };
    booth(-near);
    pillar(-near);
    pillar(near);
    board();
    booth(near);
  }

  // --------------------------------------------------------------------------
  // Preview renderer (no world): a minimal R with the engine's projection and
  // lighting at view rotation 0, drawing into any canvas.
  // --------------------------------------------------------------------------


  // A stall A did not have: a first-aid post (a block like A's toilets with
  // a cross on its roof).
  STALLS.first_aid = {
    draw(G, c, rt) {
      G.box(-1.85, -1.85, 0, 1.85, 1.85, 0.22, PAL.concrete, { k: 0.95 });
      G.box(-1.5, -1.45, 0.22, 1.2, 1.45, 2.6, c[0]);
      if (G.lod >= 1) {
        const sb = G.gb > 0 ? 1.46 : -1.46;
        G.fill([-1.5, sb, 0.7, 1.2, sb, 0.7, 1.2, sb, 0.95, -1.5, sb, 0.95], c[1]);
        if (G.ga > 0) {
          G.fill([1.22, -0.55, 0.22, 1.22, 0.55, 0.22, 1.22, 0.55, 2.0, 1.22, -0.55, 2.0], shd(c[1], 0.8), shd(c[1], 0.45), 0.8);
          G.fill([1.22, -1.25, 1.2, 1.22, -0.8, 1.2, 1.22, -0.8, 2.0, 1.22, -1.25, 2.0], PAL.glass, shd(c[0], 0.5), 0.6);
          G.fill([1.22, 0.8, 1.2, 1.22, 1.25, 1.2, 1.22, 1.25, 2.0, 1.22, 0.8, 2.0], PAL.glass, shd(c[0], 0.5), 0.6);
        }
      }
      G.box(-1.7, -1.65, 2.6, 1.4, 1.65, 2.95, c[2], { k: 1.02 });
      sign(G, 'cross', -0.15, 0, 2.95, 10, rt);
    },
  };
  // Two rides A did not have, drawn here in A's manner (its primitives,
  // striped cones, valances and bulbs): teacups and swing chairs.
  // teacups: six cups on a turntable, each also turning on its own saucer
  FLAT.cups = {
    top: 5,
    pose(r, ph) {
      const th = ph.running ? TAU * optVal(r, 'rotations', 2) * 0.5 * runS(ph.progress, 0.15) : 0;
      return [q3(th % TAU), ph.riders];
    },
    draw(G, P, r, c, e) {
      const th = P[0], riders = P[1];
      G.cyl(0, 0, 0, 0.45, 5.7, c[2], { topColor: U.mix(c[2], '#ffffff', 0.4) });
      if (G.lod >= 2) {
        G.beginSeg();
        for (let k = 0; k < 12; k++) { const t = k * TAU / 12; G.seg(Math.cos(t) * 1.6, Math.sin(t) * 1.6, 0.46, Math.cos(t) * 5.5, Math.sin(t) * 5.5, 0.46); }
        G.endSeg('rgba(0,0,0,0.12)', 0.6);
      }
      G.mv(1);
      for (let i = 0; i < 6; i++) {
        const t = th + i * TAU / 6, a = Math.cos(t) * 3.6, b = Math.sin(t) * 3.6, u = -th * 3 + i * 1.7, col = i & 1 ? c[0] : c[1];
        G.push(G.dep(a, b, 0), () => {
          G.cyl(a, b, 0.45, 0.7, 1.0, shd(col, 0.7));
          G.cyl(a, b, 0.7, 1.85, 1.0, col, { r1: 1.3, topColor: shd(col, 0.5) });
          G.cyl(a, b, 1.7, 1.85, 1.32, PAL.white, { top: false });
          // the handle, on the side the cup has turned to
          const ha = a + Math.cos(u) * 1.35, hb = b + Math.sin(u) * 1.35;
          if (G.facing(Math.cos(u), Math.sin(u), 0) > -0.3) G.beam(ha, hb, 1.65, ha + Math.cos(u) * 0.35, hb + Math.sin(u) * 0.35, 1.1, col, 1.2);
          for (let k = 0; k < 3; k++) {
            if (((i * 3 + k) * 5) % 18 >= riders) continue;
            const w = u + k * TAU / 3;
            G.rider(a + Math.cos(w) * 0.5, b + Math.sin(w) * 0.5, 1.75, r.id | 0, i * 3 + k, w + Math.PI, false);
          }
        });
      }
      G.push(0, () => {
        G.cyl(0, 0, 0.45, 2.4, 1.15, c[1]);
        canopy(G, 'cup|' + c[0], th, 10, 1.75, 2.4, 4.0, 0, (G, t) => cone(G, 0, 0, 1.7, 2.4, 4.0, 10, c[0], PAL.white, t));
        G.ball(0, 0, 4.2, 0.3, PAL.gold);
      });
      G.flush();
    },
  };
  // swing chairs: a column with a turning canopy; the chairs fly out on
  // their chains as it speeds up
  FLAT.swing = {
    top: 15,
    pose(r, ph, e) {
      const v = ph.running ? env(ph.progress, 0.22) : 0;
      const th = ph.running ? TAU * optVal(r, 'rotations', 4) * runS(ph.progress, 0.2) : 0;
      return [q3(th % TAU), q3(v), ph.riders, ph.running && e.lod >= 2 ? Math.floor(e.rt * 6) % 3 : -1];
    },
    draw(G, P, r, c, e) {
      const th = P[0], v = P[1], riders = P[2], TOP = 11 + 1.2 * v, out = 0.1 + 0.52 * v, L = 4.6, R0 = 3.0;
      const r1 = R0 + Math.sin(out) * L, h1 = TOP - Math.cos(out) * L;
      G.cyl(0, 0, 0, 0.5, 5.8, c[2], { k: 0.92, topColor: '#d4cfc2' });
      G.cyl(0, 0, 0.5, 1.2, 1.7, shd(c[2], 0.85));
      // (the column is a queue item so that it covers the chairs behind it)
      G.push(0, () => {
        G.cyl(0, 0, 1.2, 11, 0.7, c[2]);
        if (G.lod >= 1) for (let h = 3; h < 11; h += 2.5) G.cyl(0, 0, h, h + 0.25, 0.78, PAL.white, { top: false, flat: true });
      });
      G.mv(1);
      for (let i = 0; i < 16; i++) {
        const t = th + i * TAU / 16, cc = Math.cos(t), ss = Math.sin(t), a = cc * r1, b = ss * r1;
        G.push(G.dep(a, b, 0), () => {
          if (G.lod >= 1) {
            G.beginSeg();
            G.seg(cc * R0 - ss * 0.3, ss * R0 + cc * 0.3, TOP, a - ss * 0.3, b + cc * 0.3, h1 + 0.3);
            G.seg(cc * R0 + ss * 0.3, ss * R0 - cc * 0.3, TOP, a + ss * 0.3, b - cc * 0.3, h1 + 0.3);
            G.endSeg('#5a5e68', 0.7);
          }
          G.box(a - 0.35, b - 0.35, h1 - 0.15, a + 0.35, b + 0.35, h1 + 0.05, i & 1 ? c[0] : c[1]);
          if (((i * 7) % 16) < riders) G.rider(a, b, h1 + 0.75, r.id | 0, i, t + HP, v > 0.5);
        });
      }
      G.flush();
      canopy(G, 'swg|' + c[0] + c[1], th, 16, 3.55, 10.2, 14.2, TOP - 11, (G, t, H) => {
        const T0 = 11 + H;
        G.cyl(0, 0, T0 - 0.2, T0 + 0.9, 3.3, c[0], { top: false });
        if (G.lod >= 1) band(G, 0, 0, 3.31, T0 - 0.2, T0 + 0.9, 16, c[0], PAL.white, t, { k: 1 });
        cone(G, 0, 0, 3.5, T0 + 0.9, T0 + 3.2, 16, c[1], c[0], t);
        valance(G, 0, 0, 3.5, T0 + 0.9, 0.6, 16, c[0], c[1], t);
      });
      bulbs(G, 0, 0, 3.52, TOP + 0.4, 16, th, P[3]);
      G.ball(0, 0, TOP + 3.4, 0.3, PAL.gold);
    },
  };
  // The star spinner and the giant pendulum (B's rides, A never had them):
  // the flat geometry (42-flatrides.ui.js) in A's manner, metres = tiles x 4.
  const wildOf = (r) => (r.mode === 'wild' ? 1 : r.mode === 'mild' ? -1 : 0);
  // star spinner: eight gondolas on a star of arms that tilts as it turns
  FLAT.spinner = {
    top: 13,
    pose(r, ph) {
      const v = ph.running ? env(ph.progress, 0.2) : 0, w = wildOf(r);
      const tilt = (w > 0 ? 0.98 : w < 0 ? 0.5 : 0.78) * v;
      const th = ph.running ? TAU * optVal(r, 'rounds', 6) * runS(ph.progress, 0.2) : 0;
      return [q3(th % TAU), q3(tilt), ph.riders];
    },
    draw(G, P, r, c) {
      const th = P[0], tilt = P[1], riders = P[2], ct = Math.cos(tilt), st = Math.sin(tilt), HUB = 6.6, RA = 4.72;
      G.cyl(0, 0, 0, 0.5, 3.0, PAL.concrete, { k: 0.95 });
      G.cyl(0, 0, 0.5, 4.6, 2.4, c[2], { r1: 1.2 });
      G.mv(1);
      G.push(0, () => { G.cyl(0, 0, 4.6, HUB, 0.64, c[2]); G.ball(0, 0, HUB + 0.2, 0.55, c[1]); });
      for (let i = 0; i < 8; i++) {
        const t = th + i * TAU / 8, a = RA * Math.cos(t) * ct, b = RA * Math.sin(t), h = HUB + 5 * 1.18 * Math.cos(t) * st;
        G.push(G.dep(a, b, 0), () => {
          G.beam(0, 0, HUB, a, b, h, c[1], 2);
          G.cyl(a, b, h - 0.5, h + 0.2, 0.8, i & 1 ? c[0] : c[2], { topColor: shd(i & 1 ? c[0] : c[2], 0.55) });
          for (let k = 0; k < 2; k++) if (((i * 2 + k) * 5) % 16 < riders) G.rider(a + (k ? 0.25 : -0.25), b + (k ? 0.2 : 0), h + 0.2, r.id | 0, i * 2 + k, t, false);
        });
      }
      G.flush();
      G.mv(0);
    },
  };
  // giant pendulum: a ring of seats on an arm swinging across the plot's
  // diagonal between two A-frames
  FLAT.pendulum = {
    top: 17,
    pose(r, ph, e) {
      const w = wildOf(r), amp = 1.15 * (w < 0 ? 0.72 : 1);
      const th = ph.running ? amp * Math.pow(Math.sin(Math.PI * ph.progress), 0.7) * Math.sin(TAU * optVal(r, 'swings', 5) * ph.progress) : 0;
      const sp = ph.running ? (e.rt || 0) * (w > 0 ? 2.5 : w < 0 ? 0.9 : 1.5) : 0;
      return [q3(th), q3(sp % TAU), ph.riders];
    },
    draw(G, P, r, c) {
      const th = P[0], sp = P[1], riders = P[2], TOP = 16, ARM = 13, LEG = 4.2, AX = 3.6, RING = 2.8, K = Math.SQRT1_2;
      // s along the swing, x along the axle (metres) -> local (a, b): the diagonal of the plot
      const ab = (s, x) => [(s + x) * K, (x - s) * K];
      const near = G.facing(K, K, 0) > 0 ? 1 : -1;
      const frame = (x) => {
        const [a0, b0] = ab(-LEG, x), [a1, b1] = ab(LEG, x), [ta, tb] = ab(0, x);
        G.beam(a0, b0, 0.5, ta, tb, TOP, c[0], 3.2);
        G.beam(a1, b1, 0.5, ta, tb, TOP, c[0], 3.2);
        const h = 0.5 + (TOP - 0.5) * 0.45, m0 = ab(-LEG * 0.55, x), m1 = ab(LEG * 0.55, x);
        G.beam(m0[0], m0[1], h, m1[0], m1[1], h, c[0], 1.8);
        G.box(a0 - 0.5, b0 - 0.5, 0, a0 + 0.5, b0 + 0.5, 0.5, PAL.concrete); G.box(a1 - 0.5, b1 - 0.5, 0, a1 + 0.5, b1 + 0.5, 0.5, PAL.concrete);
      };
      frame(-near * AX);
      G.mv(1);
      const ct = Math.cos(th), stt = Math.sin(th), hs = ARM * stt * 4 / 5 / 4, hz = TOP - ARM * ct;
      const [ha, hb] = ab(hs * 4, 0);
      G.beam(0, 0, TOP, ha, hb, hz, c[2], 3.6);
      for (let i = 0; i < 16; i++) {
        const ph = sp + i * TAU / 16, s = hs * 4 + RING * Math.cos(ph) * ct, x = RING * Math.sin(ph), [a, b] = ab(s, x), h = hz + 5 * (RING / 4) * Math.cos(ph) * stt;
        G.push(G.dep(a, b, 0), () => {
          G.box(a - 0.35, b - 0.35, h - 0.2, a + 0.35, b + 0.35, h + 0.1, i & 1 ? c[1] : c[0]);
          if (((i * 7) % 16) < riders) G.rider(a, b, h + 0.2, r.id | 0, i, Math.atan2(b - hb, a - ha), Math.abs(th) > 0.7);
        });
      }
      G.push(G.dep(ha, hb, 0), () => G.ball(ha, hb, hz, 0.6, c[1]));
      G.flush();
      G.mv(0);
      frame(near * AX);
      const [x0, y0] = ab(0, -AX), [x1, y1] = ab(0, AX);
      G.line(x0, y0, TOP, x1, y1, TOP, c[2], 2.6);
      G.ball(0, 0, TOP, 0.45, c[1]);
    },
  };
  // boards with words on them: drawn in the per-frame layer
  STALLS.toilets.text = true;
  STALLS.atm.text = true;

  // ------------------------------------------------------- the fused ids
  // model-space -> footprint rotation for a ride facing dir (G.rides.gfx.RX / RY)
  const RX = [(x, y) => x, (x, y) => -y, (x, y) => -x, (x, y) => y];
  const RY = [(x, y) => y, (x, y) => x, (x, y) => -y, (x, y) => -x];
  // map directions 0 N, 1 E, 2 S, 3 W (G.DX / G.DY)
  const BDX = [0, 1, 0, -1], BDY = [-1, 0, 1, 0];
  // Ride type -> A's art and its fit: sa, sb, vs as in set() (A's +a runs
  // along the type's w side, model +x); pad: pave the whole lot first;
  // front: the art has static parts in front of its moving ones (a third,
  // cached layer); modes: the fused mode id -> A's.
  const RIDES = {
    carousel: { art: 'carousel' },
    cups: { art: 'cups' },
    swing: { art: 'swing' },
    slide: { art: 'slide' },
    bumper: { art: 'bumper', sb: 0.75, front: true },
    ferris: { art: 'ferris', front: true },
    maze: { art: 'maze', sa: 0.8, sb: 0.8, up: 20 },
    haunted: { art: 'haunted', front: true },
    lookout: { art: 'lookout', sa: 2 / 3, sb: 2 / 3, vs: 44 / 41 },
    ship: { art: 'ship', sb: 2 / 3, front: true },
    simulator: { art: 'simulator', pad: true, front: true },
    drop: { art: 'drop', sa: 2 / 3, sb: 2 / 3, vs: 48 / 41, front: true },
    crookedHouse: { art: 'crookedHouse' },
    spaceRings: { art: 'spaceRings' },
    circus: { art: 'circus' },
    twist: { art: 'twist' },
    scrambler: { art: 'scrambler' },
    inverterShip: { art: 'inverterShip', front: true },
    spinner: { art: 'spinner' },
    pendulum: { art: 'pendulum', front: true },
    cinema3d: { art: 'cinema3d' },
    enterprise: { art: 'enterprise' },
    topSpin: { art: 'topSpin', front: true },
    launchTower: { art: 'launchTower', front: true, modes: { launchDown: 'downward_launch' } },
  };
  // Shop or facility type -> A's stall art (fused stalls A lacked get a
  // kiosk with a new icon, or the first-aid post above).
  const SHOPS = {
    burgerBar: 'burger_bar', sodaStand: 'drinks_stall', iceCreamStall: 'ice_cream_stall', infoKiosk: 'info_kiosk',
    restroom: 'toilets', fryShack: 'fries_stall', lemonadeStand: 'lemonade_stall', balloonStall: 'balloon_stall',
    popcornCart: 'popcorn_stall', coffeeStall: 'coffee_shop', firstAid: 'first_aid', candyFlossStall: 'cotton_candy_stall',
    noodleBar: 'noodle_bar', souvenirShop: 'souvenir_stall', cashMachine: 'atm', bubbleTeaStall: 'bubble_tea_stall',
    hotDogCart: 'hot_dog_stall', pizzaOven: 'pizza_stall', teeShirtStall: 'tshirt_stall',
  };

  // A's ride and phase as its poses read them, filled from the fused run
  // state a (G.rides.gfx.animState); a static layer is drawn at rest.
  const RR = { id: 1, mode: null, cycles: 0 };
  const IDLE = { running: false, progress: 0, t: 0, dur: 30, riders: 0 };
  const PH = { running: false, progress: 0, t: 0, dur: 30, riders: 0 };
  const E0 = { rt: 0, gt: 0, lod: 2, running: false };
  const EV = { rt: 0, gt: 0, lod: 2, running: false };
  const TPS = GM.C && GM.C.TPS ? GM.C.TPS : 30;
  function drawRide(spec, p, o, pass, a) {
    const art = FLAT[spec.art], dir = o.dir & 3;
    G.set(p, RX[dir](1, 0), RY[dir](1, 0), spec.sa || 1, spec.sb || 1, spec.vs || 1, pass);
    let ph = IDLE, e = E0;
    RR.mode = null; RR.cycles = 0;
    E0.lod = G.lod;
    if (a) {
      const t = a.t / TPS;
      ph = PH;
      PH.running = !!a.run; PH.progress = a.run ? a.u : 0; PH.t = a.T / TPS; PH.dur = Math.max(1, a.total / TPS); PH.riders = a.n;
      e = EV;
      EV.rt = t; EV.gt = t; EV.lod = G.lod; EV.running = !!a.run;
      RR.mode = (spec.modes && spec.modes[a.mode]) || a.mode; RR.cycles = a.cycles;
      G.ids = a.ids;
    }
    // The moving parts are drawn onto the scene (or recorded for it), whose line caps and joins are
    // whatever the drawer before them left; G.line and the art set neither. So one strip of a ride
    // drew its tubes round-ended and the next square-ended, and a ride layer kept whichever its
    // first strip found. They are set here to what the scene held for almost every ride strip in
    // main (butt caps, round joins: the coaster cars set them, 77-classic-track.ui.js carA). Round
    // caps, as sprites get, matched main's picture worse (4x the pixels off by more than 80 at zoom 2).
    if (pass === ANIM) { p.ctx.lineCap = 'butt'; p.ctx.lineJoin = 'round'; }
    if (spec.pad && pass === BASE) {
      const w = o.type.w * 2 / (spec.sa || 1), h = o.type.h * 2 / (spec.sb || 1);
      G.box(-w + 0.15, -h + 0.15, 0, w - 0.15, h - 0.15, 0.4, PAL.concrete, { k: 0.95 });
    }
    art.draw(G, art.pose(RR, ph, e), RR, [o.c0, o.c1, o.c2], e);
  }
  // ------------------------------------------------ the per-frame layer, once a frame
  // 40-rides.ui.js runs a ride's `anim` once for every column strip of its
  // footprint (clipped to the strip), so a 4 x 4 ride draws its moving parts
  // up to seven times a frame. A's drawing is a painter queue over the whole
  // model, built and sorted on every call; that made the classic skin's
  // moving parts cost twice the flat skin's (perf-park, zoom 1: 3.1 ms a
  // frame against 1.5). So the first call of a frame records the canvas
  // calls of the drawing (Rec below: the operations and their arguments, the
  // riders as calls of G.rides.gfx.rider, which culls them per strip), and
  // the other strips of the same ride replay the record onto the real
  // context. A record is kept while the ride, the context, its transform,
  // the clock and the ride's animation state are the same.
  const OP = { BEGIN: 1, CLOSE: 2, MOVE: 3, LINE: 4, QUAD: 5, BEZ: 6, ARC: 7, ELL: 8, RECT: 9, FILL: 10, STROKE: 11, FRECT: 12, SRECT: 13,
    SAVE: 14, RESTORE: 15, TRANSLATE: 16, ROTATE: 17, SCALE: 18, TRANSFORM: 19, FTEXT: 20, STEXT: 21, SET: 22, DASH: 23, IMAGE: 24, RIDER: 25 };
  const measure = (() => { let c = null; return (font, str) => { if (!c) c = document.createElement('canvas').getContext('2d'); c.font = font; return c.measureText(str); }; })();
  const ST_KEYS = ['fillStyle', 'strokeStyle', 'lineWidth', 'globalAlpha', 'font', 'textAlign', 'textBaseline', 'lineJoin', 'lineCap',
    'globalCompositeOperation', 'miterLimit', 'lineDashOffset', 'imageSmoothingEnabled'];
  function makeState() {
    return {
      fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
      font: '', textAlign: 'start', textBaseline: 'alphabetic', lineJoin: 'miter', lineCap: 'butt',
      globalCompositeOperation: 'source-over', miterLimit: 10, lineDashOffset: 0, imageSmoothingEnabled: true,
      free: 0,
    };
  }
  function copyState(dst, src) {
    dst.fillStyle = src.fillStyle; dst.strokeStyle = src.strokeStyle; dst.lineWidth = src.lineWidth; dst.globalAlpha = src.globalAlpha;
    dst.font = src.font; dst.textAlign = src.textAlign; dst.textBaseline = src.textBaseline; dst.lineJoin = src.lineJoin; dst.lineCap = src.lineCap;
    dst.globalCompositeOperation = src.globalCompositeOperation; dst.miterLimit = src.miterLimit; dst.lineDashOffset = src.lineDashOffset;
    dst.imageSmoothingEnabled = src.imageSmoothingEnabled;
  }
  class Rec {
    constructor() {
      this.isRecorder = true; this.ops = []; this.objs = []; this.real = null; this.st = makeState(); this.stack = []; this.sp = 0; this.span = []; this.x0 = 0; this.x1 = 0; this.free = 0; this.at = -1;
      this.y0 = 0; this.y1 = 0; this.rot = 0; this.box = null; this.unb = 0;
    }
    // into: a ride's last record, whose arrays are written again (no garbage a frame); rot: the pen's rotation
    begin(real, into, rot) {
      this.real = real; this.sp = 0; this.free = 0; this.at = -1; this.rot = rot | 0; this.unb = 0;
      this.box = into && into.box ? into.box : [0, 0, 0, 0];
      this.box[0] = this.box[2] = 1e9; this.box[1] = this.box[3] = -1e9;
      if (into && into.ops) { this.ops = into.ops; this.objs = into.objs; this.span = into.span; this.ops.length = this.objs.length = this.span.length = 0; }
      else { this.ops = []; this.objs = []; this.span = []; }
      const st = this.st;
      st.fillStyle = real.fillStyle; st.strokeStyle = real.strokeStyle; st.lineWidth = real.lineWidth; st.globalAlpha = real.globalAlpha;
      st.font = real.font; st.textAlign = real.textAlign; st.textBaseline = real.textBaseline; st.lineJoin = real.lineJoin; st.lineCap = real.lineCap;
      st.globalCompositeOperation = real.globalCompositeOperation; st.miterLimit = real.miterLimit; st.lineDashOffset = real.lineDashOffset;
      st.imageSmoothingEnabled = real.imageSmoothingEnabled;
      return this;
    }
    set_(k, v) { this.st[k] = v; this.ops.push(OP.SET, this.objs.length, this.objs.length + 1); this.objs.push(k, v); }
    // The x extent of every path (BEGIN .. the next BEGIN) and of every
    // rectangle, in the coordinates of the record (span: [op index, x0, x1]);
    // a path drawn under a transform of its own (free) has no extent.
    x_(x0, x1) { if (x0 < this.x0) this.x0 = x0; if (x1 > this.x1) this.x1 = x1; }
    y_(y0, y1) { if (y0 < this.y0) this.y0 = y0; if (y1 > this.y1) this.y1 = y1; }
    // the box of the whole record (L-px of the record; box_ of anything drawn under a transform of its own: unbounded)
    box_(x0, x1, y0, y1) {
      if (this.free) { this.unb = 1; return; }
      const b = this.box;
      if (x0 < b[0]) b[0] = x0; if (x1 > b[1]) b[1] = x1; if (y0 < b[2]) b[2] = y0; if (y1 > b[3]) b[3] = y1;
    }
    // how far a stroke reaches past its path (a mitred corner up to miterLimit / 2 widths)
    reach_() {
      const lw = Math.max(1, this.st.lineWidth || 1);
      return (this.st.lineJoin === 'miter' ? lw * Math.max(1, this.st.miterLimit || 10) / 2 : lw) + 1;
    }
    close_() {
      if (this.at < 0) return;
      const w = Math.max(1, this.st.lineWidth || 1);
      this.span.push(this.at, this.free ? -1e9 : this.x0 - w, this.free ? 1e9 : this.x1 + w);
      if (this.x0 <= this.x1) { const r = this.reach_(); this.box_(this.x0 - r, this.x1 + r, this.y0 - r, this.y1 + r); }
      this.at = -1;
    }
    beginPath() { this.close_(); this.at = this.ops.length; this.x0 = this.y0 = 1e9; this.x1 = this.y1 = -1e9; this.ops.push(OP.BEGIN); }
    closePath() { this.ops.push(OP.CLOSE); }
    moveTo(x, y) { this.x_(x, x); this.y_(y, y); this.ops.push(OP.MOVE, x, y); }
    lineTo(x, y) { this.x_(x, x); this.y_(y, y); this.ops.push(OP.LINE, x, y); }
    quadraticCurveTo(a, b, x, y) { this.x_(Math.min(a, x), Math.max(a, x)); this.y_(Math.min(b, y), Math.max(b, y)); this.ops.push(OP.QUAD, a, b, x, y); }
    bezierCurveTo(a, b, c, d, x, y) { this.x_(Math.min(a, c, x), Math.max(a, c, x)); this.y_(Math.min(b, d, y), Math.max(b, d, y)); this.ops.push(OP.BEZ, a, b, c, d, x, y); }
    arc(x, y, r, a0, a1, ccw) { this.x_(x - r, x + r); this.y_(y - r, y + r); this.ops.push(OP.ARC, x, y, r, a0, a1, ccw ? 1 : 0); }
    ellipse(x, y, rx, ry, rot, a0, a1, ccw) { const q = Math.max(rx, ry); this.x_(x - q, x + q); this.y_(y - q, y + q); this.ops.push(OP.ELL, x, y, rx, ry, rot, a0, a1, ccw ? 1 : 0); }
    rect(x, y, w, h) { this.x_(Math.min(x, x + w), Math.max(x, x + w)); this.y_(Math.min(y, y + h), Math.max(y, y + h)); this.ops.push(OP.RECT, x, y, w, h); }
    fill() { this.ops.push(OP.FILL); }
    stroke() { this.ops.push(OP.STROKE); }
    fillRect(x, y, w, h) {
      this.close_(); this.span.push(this.ops.length, this.free ? -1e9 : Math.min(x, x + w), this.free ? 1e9 : Math.max(x, x + w)); this.ops.push(OP.FRECT, x, y, w, h);
      this.box_(Math.min(x, x + w) - 1, Math.max(x, x + w) + 1, Math.min(y, y + h) - 1, Math.max(y, y + h) + 1);
    }
    strokeRect(x, y, w, h) {
      this.close_(); const lw = this.st.lineWidth || 1; this.span.push(this.ops.length, this.free ? -1e9 : Math.min(x, x + w) - lw, this.free ? 1e9 : Math.max(x, x + w) + lw); this.ops.push(OP.SRECT, x, y, w, h);
      const r = this.reach_();
      this.box_(Math.min(x, x + w) - r, Math.max(x, x + w) + r, Math.min(y, y + h) - r, Math.max(y, y + h) + r);
    }
    save() {
      let s = this.stack[this.sp];
      if (!s) s = this.stack[this.sp] = makeState();
      copyState(s, this.st);
      s.free = this.free;
      this.sp++;
      this.ops.push(OP.SAVE);
    }
    restore() {
      if (this.sp > 0) {
        const s = this.stack[--this.sp];
        copyState(this.st, s);
        this.free = s.free;
      }
      this.ops.push(OP.RESTORE);
    }
    translate(x, y) { this.free = 1; this.ops.push(OP.TRANSLATE, x, y); }
    rotate(a) { this.free = 1; this.ops.push(OP.ROTATE, a); }
    scale(x, y) { this.free = 1; this.ops.push(OP.SCALE, x, y); }
    transform(a, b, c, d, e, f) { this.free = 1; this.ops.push(OP.TRANSFORM, a, b, c, d, e, f); }
    end() { this.close_(); return this; }
    fillText(t, x, y) { this.close_(); this.unb = 1; this.span.push(this.ops.length, -1e9, 1e9); this.ops.push(OP.FTEXT, this.objs.length, x, y); this.objs.push(String(t)); }
    strokeText(t, x, y) { this.close_(); this.unb = 1; this.span.push(this.ops.length, -1e9, 1e9); this.ops.push(OP.STEXT, this.objs.length, x, y); this.objs.push(String(t)); }
    measureText(t) { return measure(this.st.font, t); }
    setLineDash(d) { this.ops.push(OP.DASH, this.objs.length); this.objs.push(d.slice()); }
    drawImage(img, a, b, c, d, e, f, g, h) {
      this.close_(); this.span.push(this.ops.length, -1e9, 1e9); this.ops.push(OP.IMAGE, this.objs.length);
      const n = arguments.length;
      let args, x, y, w, h2;
      // (the place it lands: (img, x, y[, w, h]) or (img, sx, sy, sw, sh, x, y, w, h))
      if (n >= 9) { args = [img, a, b, c, d, e, f, g, h]; x = e; y = f; w = g; h2 = h; }
      else if (n >= 5) { args = [img, a, b, c, d]; x = a; y = b; w = c; h2 = d; }
      else { args = [img, a, b]; x = a; y = b; w = (img && img.width) || 0; h2 = (img && img.height) || 0; }
      this.objs.push(args);
      this.box_(Math.min(x, x + w) - 1, Math.max(x, x + w) + 1, Math.min(y, y + h2) - 1, Math.max(y, y + h2) + 1);
    }
    getTransform() { return this.real.getTransform(); }
    createLinearGradient(a, b, c, d) { return this.real.createLinearGradient(a, b, c, d); }
    createRadialGradient(a, b, c, d, e, f) { return this.real.createRadialGradient(a, b, c, d, e, f); }
    rider(x, y, z, id, lod, dir, kind, fr) {
      this.ops.push(OP.RIDER, x, y, z, id, lod ? 1 : 0, dir === undefined ? -1 : dir, kind, fr);
      // (G.rides.gfx.rider: a 20 x 27 figure anchored 10, 22 at 5 px over the seat, or a bar of 4.6 x 8)
      const sx = I.sx(x, y, this.rot), sy = I.sy(x, y, z, this.rot);
      this.box_(sx - 12, sx + 12, sy - 26, sy + 12);
    }
  }
  for (const k of ST_KEYS) {
    Object.defineProperty(Rec.prototype, k, { get() { return this.st[k]; }, set(v) { this.set_(k, v); } });
  }
  // Ops a replay always runs, even inside a path it leaves out (state).
  const KEEP_LUT = new Uint8Array(26);
  KEEP_LUT[OP.SET] = KEEP_LUT[OP.SAVE] = KEEP_LUT[OP.RESTORE] = KEEP_LUT[OP.TRANSLATE] = KEEP_LUT[OP.ROTATE] =
    KEEP_LUT[OP.SCALE] = KEEP_LUT[OP.TRANSFORM] = KEEP_LUT[OP.DASH] = KEEP_LUT[OP.RIDER] = 1;
  const LEN = new Uint8Array(26);
  LEN[OP.BEGIN] = LEN[OP.CLOSE] = LEN[OP.FILL] = LEN[OP.STROKE] = 1;
  LEN[OP.IMAGE] = 2;
  LEN[OP.MOVE] = LEN[OP.LINE] = 3;
  LEN[OP.FTEXT] = LEN[OP.STEXT] = 4;
  LEN[OP.QUAD] = LEN[OP.RECT] = LEN[OP.FRECT] = LEN[OP.SRECT] = 5;
  LEN[OP.BEZ] = LEN[OP.ARC] = 7;
  LEN[OP.ELL] = 9;
  // Style changes are applied lazily, just before something is drawn and only
  // when the value differs from the one applied last: a skipped path's styles
  // cost nothing, and a colour set again is not parsed again.
  const pend = {
    fillStyle: undefined, strokeStyle: undefined, lineWidth: undefined, globalAlpha: undefined,
    font: undefined, textAlign: undefined, textBaseline: undefined, lineJoin: undefined, lineCap: undefined,
    globalCompositeOperation: undefined, miterLimit: undefined, lineDashOffset: undefined, imageSmoothingEnabled: undefined,
  };
  const app = {
    fillStyle: undefined, strokeStyle: undefined, lineWidth: undefined, globalAlpha: undefined,
    font: undefined, textAlign: undefined, textBaseline: undefined, lineJoin: undefined, lineCap: undefined,
    globalCompositeOperation: undefined, miterLimit: undefined, lineDashOffset: undefined, imageSmoothingEnabled: undefined,
  };
  const dirty = [];
  function flush(c) {
    for (let j = 0; j < dirty.length; j++) {
      const k = dirty[j], v = pend[k];
      if (app[k] !== v) { c[k] = v; app[k] = v; }
    }
    dirty.length = 0;
  }
  function forget() {
    app.fillStyle = app.strokeStyle = app.lineWidth = app.globalAlpha =
      app.font = app.textAlign = app.textBaseline = app.lineJoin = app.lineCap =
      app.globalCompositeOperation = app.miterLimit = app.lineDashOffset = app.imageSmoothingEnabled = undefined;
  }
  function replay(rec, ops, objs, p, span) {
    const c = p.ctx, GF = GM.rides && GM.rides.gfx, strip = GF && GF.strip ? GF.strip() : null;
    let si = 0, skipTo = -1;
    forget(); dirty.length = 0;
    for (let i = 0; i < ops.length;) {
      // a path or rectangle wholly outside the strip being drawn: its drawing ops are skipped
      if (strip && span && si < span.length && span[si] === i) {
        const x0 = span[si + 1], x1 = span[si + 2];
        si += 3;
        skipTo = x1 < strip.a || x0 > strip.b ? (si < span.length ? span[si] : ops.length) : -1;
      }
      const op = ops[i];
      if (skipTo > i && !KEEP_LUT[op]) { i += LEN[op]; continue; }
      switch (op) {
        case OP.BEGIN: c.beginPath(); i += 1; break;
        case OP.CLOSE: c.closePath(); i += 1; break;
        case OP.MOVE: c.moveTo(ops[i + 1], ops[i + 2]); i += 3; break;
        case OP.LINE: c.lineTo(ops[i + 1], ops[i + 2]); i += 3; break;
        case OP.QUAD: c.quadraticCurveTo(ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4]); i += 5; break;
        case OP.BEZ: c.bezierCurveTo(ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4], ops[i + 5], ops[i + 6]); i += 7; break;
        case OP.ARC: c.arc(ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4], ops[i + 5], !!ops[i + 6]); i += 7; break;
        case OP.ELL: c.ellipse(ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4], ops[i + 5], ops[i + 6], ops[i + 7], !!ops[i + 8]); i += 9; break;
        case OP.RECT: c.rect(ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4]); i += 5; break;
        case OP.FILL: if (dirty.length) flush(c); c.fill(); i += 1; break;
        case OP.STROKE: if (dirty.length) flush(c); c.stroke(); i += 1; break;
        case OP.FRECT: if (dirty.length) flush(c); c.fillRect(ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4]); i += 5; break;
        case OP.SRECT: if (dirty.length) flush(c); c.strokeRect(ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4]); i += 5; break;
        case OP.SAVE: if (dirty.length) flush(c); c.save(); i += 1; break;
        case OP.RESTORE: dirty.length = 0; c.restore(); forget(); i += 1; break;
        case OP.TRANSLATE: c.translate(ops[i + 1], ops[i + 2]); i += 3; break;
        case OP.ROTATE: c.rotate(ops[i + 1]); i += 2; break;
        case OP.SCALE: c.scale(ops[i + 1], ops[i + 2]); i += 3; break;
        case OP.TRANSFORM: c.transform(ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4], ops[i + 5], ops[i + 6]); i += 7; break;
        case OP.FTEXT: if (dirty.length) flush(c); c.fillText(objs[ops[i + 1]], ops[i + 2], ops[i + 3]); i += 4; break;
        case OP.STEXT: if (dirty.length) flush(c); c.strokeText(objs[ops[i + 1]], ops[i + 2], ops[i + 3]); i += 4; break;
        case OP.SET: { const k = objs[ops[i + 1]], v = objs[ops[i + 2]]; if (pend[k] !== v || app[k] !== v) { pend[k] = v; dirty.push(k); } i += 3; break; }
        case OP.DASH: c.setLineDash(objs[ops[i + 1]]); i += 2; break;
        case OP.IMAGE: {
          if (dirty.length) flush(c);
          const a = objs[ops[i + 1]], n = a.length;
          if (n === 9) c.drawImage(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8]);
          else if (n === 5) c.drawImage(a[0], a[1], a[2], a[3], a[4]);
          else c.drawImage(a[0], a[1], a[2]);
          i += 2; break;
        }
        case OP.RIDER:
          if (dirty.length) flush(c);
          if (GF) GF.rider(p, ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4], !!ops[i + 5], ops[i + 6] < 0 ? undefined : ops[i + 6], ops[i + 7], ops[i + 8]);
          forget();
          i += 9; break;
        default: throw new Error('classic rides: bad record op ' + op);
      }
    }
    if (dirty.length) flush(c);
  }
  const REC = new Rec();
  /** false: every strip draws the moving parts itself (for comparisons). */
  C.rideReplay = true;
  // the last record of each ride (strips of different rides interleave in the painter order)
  const RECS = new WeakMap();
  function sameMatrix(m, q) { return q && m.a === q.a && m.b === q.b && m.c === q.c && m.d === q.d && m.e === q.e && m.f === q.f; }
  // In the game's own frames a record also serves the next frame when it is
  // younger than HOLD_MS (the moving parts step at 30 Hz on a 60 Hz display;
  // a slower display records every frame), as long as the riders, the run
  // and the view are the same. A view drawn by hand (a screenshot) always
  // gets a record of its own moment.
  const HOLD_MS = 25;
  // ------------------------------------------------ the record as a layer
  // Replaying the record once per strip cost a third of a classic frame at
  // 5x throttle (busy park, zoom 1: 9.7 of 29 ms of render, of which 7 ms
  // was the second to seventh strips). So in a view's own frames the record
  // is painted once into a canvas of the ride's own (on whole device pixels,
  // at an offset that keeps the overlay patterns' phase), and every strip
  // draws its columns of that canvas one to one. The pixels are the
  // record's: they differ from drawing straight onto the scene by the
  // rounding of the antialiased edges (one or two units of a channel).
  // Not for picks, ghosts (translucent), other canvases, or a record with
  // text or a transform of its own (no box): those replay as before.
  /** false: every strip replays the record (for comparisons). */
  C.rideLayer = true;
  const LAYER_PX = 1 << 21;
  const LSTATE = ['fillStyle', 'strokeStyle', 'lineWidth', 'font', 'textAlign', 'textBaseline', 'lineJoin', 'lineCap', 'miterLimit', 'lineDashOffset', 'imageSmoothingEnabled'];
  const layerStats = { painted: 0, drawn: 0, replayed: 0, canvases: 0, bytes: 0, dropped: 0 };
  // The layers that hold a canvas. A ride's record lives in a WeakMap, so a layer whose ride was
  // removed (or replaced by a load) is not seen to go: every layer not drawn for LAYER_IDLE frames
  // gives its canvas back (the ride makes a new one if it is drawn again), and the bytes of the
  // ones that hold one are declared to the sprite cache's budget (G.sprites.reserve), as other
  // pixel caches outside the atlas are.
  const LAYER_IDLE = 300;
  const LAYERS = new Set();
  let layerSweep = -1;
  function layerBytes(d) {
    layerStats.bytes += d;
    if (GM.sprites && GM.sprites.reserve) GM.sprites.reserve('classic.rideLayers', layerStats.bytes);
  }
  function layerFree(Y) {
    if (Y.cv) { layerStats.canvases--; layerBytes(-Y.cv.width * Y.cv.height * 4); }
    Y.cv = Y.c = Y.pen = null; Y.ver = -1; Y.w = Y.h = 0;
    LAYERS.delete(Y);
  }
  function sweepLayers(fr) {
    if (fr === layerSweep) return;
    layerSweep = fr;
    for (const Y of LAYERS) if (fr - Y.used > LAYER_IDLE || fr < Y.used) { layerFree(Y); layerStats.dropped++; }
  }
  GM.events.on('mapReset', () => { for (const Y of LAYERS) layerFree(Y); });
  GM.events.on('skinChanged', () => { for (const Y of LAYERS) layerFree(Y); });
  function layer(L, p, m) {
    const GF = GM.rides && GM.rides.gfx, view = GF && GF.stripView ? GF.stripView() : null, ctx = p.ctx;
    if (!C.rideLayer || !view || L.unb || m.b || m.c || m.a <= 0 || m.d <= 0 ||
        ctx.globalAlpha !== 1 || ctx.globalCompositeOperation !== 'source-over') return false;
    const b = L.box;
    if (!(b[0] < b[1] && b[2] < b[3])) return true;
    let Y = L.lay;
    if (ctx !== view.ctx) {
      if (!Y || !Y.cv || Y.ver !== L.ver || Y.dirty || !L.m || m.a !== L.m.a || m.d !== L.m.d || m.a !== Y.ma || m.d !== Y.md) return false;
      const s = GF.strip();
      const u0 = Math.max(0, Math.floor(Y.ma * s.a + Y.me) - Y.X0), u1 = Math.min(Y.w, Math.ceil(Y.ma * s.b + Y.me) - Y.X0);
      if (u1 > u0) ctx.drawImage(Y.cv, u0, 0, u1 - u0, Y.h, (Y.X0 + u0 - Y.me) / Y.ma, (Y.Y0 - Y.mf) / Y.md, (u1 - u0) / Y.ma, Y.h / Y.md);
      layerStats.drawn++;
      return true;
    }
    if (!GM.gfx || !GM.gfx.makeCanvas) return false;
    // (painted again in a later frame when a rider's sprite had no pixels yet)
    const fr = GM.sprites ? GM.sprites.frame : 0;
    sweepLayers(fr);
    if (!Y || !Y.cv || Y.ver !== L.ver || (Y.dirty && Y.fr !== fr)) {
      const dx0 = m.a * b[0] + m.e, dx1 = m.a * b[1] + m.e, dy0 = m.d * b[2] + m.f, dy1 = m.d * b[3] + m.f;
      // (the canvas origin on a multiple of 128 x 64 device px: an overlay pattern repeats within it)
      const X0 = Math.floor(dx0 / 128) * 128, Y0 = Math.floor(dy0 / 64) * 64, w = Math.ceil(dx1) - X0, h = Math.ceil(dy1) - Y0;
      if (w <= 0 || h <= 0 || w * h > LAYER_PX) return false;
      if (!Y) Y = L.lay = { cv: null, c: null, pen: null, X0: 0, Y0: 0, w: 0, h: 0, ma: 0, md: 0, me: 0, mf: 0, ver: -1, dirty: false, fr: -1, used: fr };
      let cv = Y.cv;
      if (!cv || cv.width < w || cv.height < h || cv.width * cv.height > 4 * w * h + 65536) {
        if (cv) { layerStats.canvases--; layerBytes(-cv.width * cv.height * 4); }
        cv = Y.cv = GM.gfx.makeCanvas(Math.ceil(w / 64) * 64, Math.ceil(h / 32) * 32);
        Y.c = cv.getContext('2d'); Y.pen = null; Y.w = Y.h = 0;
        layerStats.canvases++; layerBytes(cv.width * cv.height * 4);
        LAYERS.add(Y);
      }
      const c = Y.c;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, Math.max(Y.w, w), Math.max(Y.h, h));
      // the context's state as the record found it
      for (let i = 0; i < LSTATE.length; i++) { const k = LSTATE[i], v = ctx[k]; if (c[k] !== v) c[k] = v; }
      c.setLineDash(ctx.getLineDash());
      c.setTransform(m.a, 0, 0, m.d, m.e - X0, m.f - Y0);
      Y.X0 = X0; Y.Y0 = Y0; Y.w = w; Y.h = h; Y.ma = m.a; Y.md = m.d; Y.me = m.e; Y.mf = m.f; Y.ver = L.ver;
      if (!Y.pen || Y.pen.rot !== p.rot) Y.pen = I.pen(c, p.rot);
      const pen = Y.pen;
      const missed = GF.missed;
      GF.unclipped(function () { replay(null, L.ops, L.objs, pen, null); });
      Y.dirty = GF.missed !== missed; Y.fr = fr;
      layerStats.painted++;
    }
    Y.used = fr;
    // this strip's columns (the strip's clip, set by 40-rides.ui.js, cuts the rest)
    const s = GF.strip();
    const u0 = Math.max(0, Math.floor(m.a * s.a + m.e) - Y.X0), u1 = Math.min(Y.w, Math.ceil(m.a * s.b + m.e) - Y.X0);
    if (u1 > u0) ctx.drawImage(Y.cv, u0, 0, u1 - u0, Y.h, (Y.X0 + u0 - m.e) / m.a, (Y.Y0 - m.f) / m.d, (u1 - u0) / m.a, Y.h / m.d);
    layerStats.drawn++;
    return true;
  }
  C.rideLayerStats = function () { return Object.assign({}, layerStats); };
  function draw(L, p, m) {
    if (layer(L, p, m)) return;
    layerStats.replayed++;
    replay(REC, L.ops, L.objs, p, L.span);
  }
  // A ride whose moving parts stand still (not running, or between steps
  // of its pose) records the same drawing frame after frame. Two things
  // keep that from costing a record and a paint every frame:
  //  * the pose: an art's pose(ride, phase, env) holds every number its
  //    drawing reads from the run (A cached its pictures by it). For the
  //    arts whose drawing does not also read the clock itself (TIMED:
  //    flags, chase lights, flickers drawn from env.rt), the same pose,
  //    riders, colours, mode, view and canopy pictures is the same record,
  //    and the last one serves;
  //  * a new record that equals the last one (same ops and arguments)
  //    keeps the painted layer.
  const TIMED = new Set(['carousel', 'haunted']);
  // (arts whose drawing reads the clock in steps: the step goes into the key. The ferris wheel's bulbs
  // chase at 5 Hz and the simulator's lamp blinks at 4 Hz while they run; the topSpin art's lamps (6 Hz),
  // the launch tower's (4 Hz) and the drop tower's (8 Hz) at full detail. The carousel's flag and the
  // haunted house's bats move with the clock itself: they record every frame. The slide's flag is in
  // its static layer.)
  const CLOCK = {
    ferris: (e) => (e.running ? Math.floor(e.rt * 5) : 0),
    simulator: (e) => (e.running ? Math.floor(e.rt * 4) : 0),
    topSpin: (e) => (e.lod >= 2 ? Math.floor(e.rt * 6) : 0),
    launchTower: (e) => (e.lod >= 2 ? Math.floor(e.rt * 4) : 0),
    drop: (e) => (e.lod >= 2 ? Math.floor(e.rt * 8) : 0),
  };
  function lodOf(m) { const k = Math.hypot(m.a, m.b) / dpr(); return k >= 0.99 ? 2 : k >= 0.49 ? 1 : 0; }
  function poseOf(spec, a, lod) {
    const art = FLAT[spec.art];
    PH.running = !!a.run; PH.progress = a.run ? a.u : 0; PH.t = a.T / TPS; PH.dur = Math.max(1, a.total / TPS); PH.riders = a.n;
    EV.rt = EV.gt = a.t / TPS; EV.lod = lod; EV.running = !!a.run;
    RR.mode = (spec.modes && spec.modes[a.mode]) || a.mode; RR.cycles = a.cycles;
    return art.pose(RR, PH, EV);
  }
  function sameArr(x, y) {
    if (!x || !y || x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  // the key of what a ride's record shows, kept in L (pose and riders copied)
  function keyOf(L, spec, o, a, m) {
    const pose = poseOf(spec, a, lodOf(m)), ids = a.ids || [], ck = CLOCK[spec.art];
    if (ck) pose.push(ck(EV));
    const same = L.pose !== undefined && sameArr(pose, L.pose) && ids.length === L.kids.length && sameArr(ids, L.kids) &&
      a.mode === L.kmode && !!a.run === L.krun && o.c0 === L.kc0 && o.c1 === L.kc1 && o.c2 === L.kc2 && o.dir === L.kdir && canGen === L.kcg;
    L.pose = pose; L.kids.length = 0; for (let i = 0; i < ids.length; i++) L.kids.push(ids[i]);
    L.kmode = a.mode; L.krun = !!a.run; L.kc0 = o.c0; L.kc1 = o.c1; L.kc2 = o.c2; L.kdir = o.dir; L.kcg = canGen;
    return same;
  }
  function sameObjs(x, y) {
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) {
      const u = x[i], v = y[i];
      if (u === v) continue;
      if (!Array.isArray(u) || !Array.isArray(v) || !sameArr(u, v)) return false;
    }
    return true;
  }
  const stillStats = { posed: 0, sameRec: 0, rec: 0 };
  C.rideStillStats = function () { return Object.assign({}, stillStats); };
  /** false: every frame records and paints (for comparisons). */
  C.rideStill = true;
  function holdState(L, time, a) {
    L.time = time;
    if (a) { L.t = a.t; L.u = a.u; L.T = a.T; L.n = a.n; L.run = !!a.run; L.cycles = a.cycles; L.mode = a.mode; L.ids = a.ids; } else L.t = NaN;
  }
  function animOnce(spec, p, o, a) {
    const ctx = p.ctx, m = ctx.getTransform(), time = GM.render ? GM.render.time : 0;
    let L = RECS.get(o);
    const fit = L && L.ctx === ctx && L.rot === p.rot && sameMatrix(m, L.m);
    if (fit) {
      const same = L.time === time && (a ? a.t === L.t && a.u === L.u && a.T === L.T && a.n === L.n && !!a.run === L.run && a.cycles === L.cycles && a.mode === L.mode && a.ids === L.ids : L.t !== L.t);
      const held = !same && time > L.time && time - L.time < HOLD_MS && GM.sprites.inFrame() &&
        (a ? a.n === L.n && !!a.run === L.run && a.mode === L.mode && a.ids === L.ids && a.cycles === L.cycles : L.t !== L.t);
      if (same || held) { draw(L, p, m); return; }
    } else if (L && L.rot === p.rot && L.m && !m.b && !m.c && !L.m.b && !L.m.c && m.a === L.m.a && m.d === L.m.d) {
      const GF = GM.rides && GM.rides.gfx, view = GF && GF.stripView ? GF.stripView() : null;
      if (view && ctx !== view.ctx && L.ctx === view.ctx) {
        const same = a ? a.t === L.t && a.u === L.u && a.T === L.T && a.n === L.n && !!a.run === L.run && a.cycles === L.cycles && a.mode === L.mode && a.ids === L.ids : L.t !== L.t;
        const held = !same && time > L.time && time - L.time < HOLD_MS &&
          (a ? a.n === L.n && !!a.run === L.run && a.mode === L.mode && a.ids === L.ids && a.cycles === L.cycles : L.t !== L.t);
        if (same || held) { draw(L, p, m); return; }
      }
    }
    // a ride that stands still: the last record serves (the strips after this one find it `same`)
    const keyed = C.rideStill && a && !TIMED.has(spec.art) && GM.sprites.inFrame();
    if (L && keyed) {
      if (keyOf(L, spec, o, a, m) && fit) { holdState(L, time, a); stillStats.posed++; draw(L, p, m); return; }
    } else if (L) L.pose = undefined;
    let ok = true;
    // (two buffers a ride, written in turn: the new record is compared with the last)
    const B = L ? L.bufs[L.cur ^ 1] : null;
    REC.begin(ctx, B, p.rot);
    try { drawRide(spec, I.pen(REC, p.rot), o, ANIM, a); REC.end(); } catch (e) { ok = false; }
    if (!ok) { RECS.delete(o); drawRide(spec, p, o, ANIM, a); return; }
    if (!L) {
      RECS.set(o, L = { ver: 0, cur: 0, bufs: [{}, {}], kids: [], pose: undefined });
      if (keyed) keyOf(L, spec, o, a, m);
    }
    const nb = L.bufs[L.cur ^ 1], ob = L.bufs[L.cur];
    nb.ops = REC.ops; nb.objs = REC.objs; nb.span = REC.span; nb.box = REC.box; nb.unb = REC.unb;
    // the same drawing as the last record (in the same context and view): the painted layer holds
    const eq = C.rideStill && fit && ob.ops && sameArr(nb.ops, ob.ops) && sameObjs(nb.objs, ob.objs) && nb.unb === ob.unb;
    L.cur ^= 1;
    stillStats.rec++;
    if (eq) stillStats.sameRec++; else L.ver++;
    L.ctx = ctx; L.rot = p.rot; L.m = m; L.ops = nb.ops; L.objs = nb.objs; L.span = nb.span; L.box = nb.box; L.unb = nb.unb;
    holdState(L, time, a);
    draw(L, p, m);
  }
  function rideRecord(spec) {
    const r = {
      platform: false, fence: false,
      base(p, o) { drawRide(spec, p, o, BASE, null); },
      anim(p, o, a) { if (C.rideReplay) animOnce(spec, p, o, a); else drawRide(spec, p, o, ANIM, a); },
      classic: spec.art,
    };
    if (spec.front) r.front = function (p, o) { drawRide(spec, p, o, FRONT, null); };
    // (up: L-px the cached sprites need above the box 40-rides.ui.js gives
    // the ride's height, for art that stands taller over its far corner)
    if (spec.up) r.finish = function (d) { d.h += spec.up; d.ay += spec.up; return d; };
    return r;
  }
  // shops face model north (44-shops.ui.js), A's stalls their +a
  function drawStall(art, p, o, pass) {
    const dir = o.dir & 3;
    G.set(p, RX[dir](0, -1), RY[dir](0, -1), 1, 1, 1, pass);
    art.draw(G, [o.c0, o.c1, o.c2], 0, RR);
  }
  function shopRecord(id) {
    const art = STALLS[id];
    const r = { platform: false, fence: false, base(p, o) { drawStall(art, p, o, BASE); }, classic: id };
    if (art.text) r.anim = function (p, o) { drawStall(art, p, o, ANIM); };
    return r;
  }

  // Entrance or exit hut (table 'hut', entry 'entrance'): role 0 entrance,
  // 1 exit; dir = the map direction of the path; c0, c1 = the ride's
  // colours; cat = the ride's category when the caller knows it (A's huts
  // differ by category; without it, the gentle rides' timber hut).
  function hutSpec(role, dir, c0, c1, rot, cat) {
    return {
      w: 76, h: 88, ax: 38, ay: 62,
      draw(c) {
        const p = I.pen(c, rot);
        G.set(p, BDX[dir & 3], BDY[dir & 3], 1, 1, 1, ALL);
        entranceArt(G, role ? 'out' : 'in', CAT[cat] || 'gentle', [c0, c1, shade(c0, 0.75)]);
      },
    };
  }
  const CAT = { gentle: 'gentle', transport: 'transport', water: 'water', thrill: 'thrill', coaster: 'coaster', tracked: 'coaster', kart: 'thrill' };
  // The park gate (table 'hut', entry 'parkEntrance'): ns = the path runs
  // along the view's y axis; closed = the park is closed (A's red plate
  // under the arch). A's whole three-tile gate: the walkway on the gate
  // tile, the ticket booths on the tiles either side of it (along the park
  // border, where the fence runs), the name board across all three.
  function gateSpec(ns, name, closed) {
    return {
      w: 220, h: 184, ax: 110, ay: 162,
      draw(c) {
        const p = I.pen(c, 0);
        G.set(p, ns ? 0 : 1, ns ? 1 : 0, 1, 1, 1, ALL);
        parkEntranceArt(G, name, 0, !!closed);
      },
    };
  }

  // ------------------------------------------------------- registration
  const sk = C.skin;
  for (const id in RIDES) sk.flat[id] = rideRecord(RIDES[id]);
  for (const id in SHOPS) sk.shop[id] = shopRecord(SHOPS[id]);
  sk.hut = Object.assign(sk.hut || {}, { entrance: hutSpec, parkEntrance: gateSpec });
  GM.skins.touch();
  GM.i18n.add({
    en: {
      'skin.classic.entrance': 'Entrance', 'skin.classic.exit': 'Exit', 'skin.classic.closed': 'Closed',
      'skin.classic.wc': 'WC', 'skin.classic.atm': 'ATM', 'skin.classic.3d': '3D',
    },
    zh: {
      'skin.classic.entrance': '入口', 'skin.classic.exit': '出口', 'skin.classic.closed': '闭园',
      'skin.classic.wc': '厕所', 'skin.classic.atm': '取款', 'skin.classic.3d': '3D',
    },
  });
  // the hut signs carry a word: build them again in the new language
  GM.events.on('lang', function () { GM.sprites.clear('rd.hut:'); });
  // (for tests and tools)
  C.rides = { RIDES, SHOPS, FLAT, STALLS, ctx: G, hut: hutSpec, gate: gateSpec };
})();
