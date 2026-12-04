// 77-classic-track.ui.js -- the Classic art skin's tracked rides: track per
// family, stations, supports and cars in the look of Lift Hill Tycoon
// (game A). UI LAYER. Track K-CL-TRACK of docs/fusion/PLAN.md section 4.4.
//
// How it fits the game's track drawing (46-track.ui.js):
//   * track.families: one painter per family. 46-track.ui.js asks the skin
//     for fn(c, def, n, vd, fl, col, sty, ph, fam) to paint one tile of a
//     piece into its sprite (anchor at the middle of the tile's floor, the
//     box worked out by 46-track.ui.js from the family's reach). The
//     painters here are A's (src/15_track.js PAINT): they build a list of
//     lit, depth-sorted primitives (tubes with a highlight band, faces shaded
//     by their normal, segments) along a stream of samples, then paint it.
//     The SAMPLE ADAPTER turns B's piece points (def.pts: f, r, z plus the
//     unit tangent, up and right in metres) of one tile, seen in direction
//     vd, into A's samples {x, y, z, r*, u*, f*, s} in view space, with A's
//     off(q, lat, up, fwd) and eachAt(step) on top. Widths and heights are
//     B's where cars ride on them (water level, flume and channel walls,
//     road width), so the trains of the sim sit on the classic track.
//   * track.station: a native record per station style (copied from the
//     flat record, so every number of the style's roof and posts, and with
//     them the rule that a canopy never covers a train, holds) whose draw()
//     paints A's station look: a stone or plank deck with a yellow safety
//     band, tube posts and a canopy in bands of the ride's colours with
//     fascia boards; the ghost train's house dark with glowing windows.
//   * track.supports.column: A's support kinds (src/15_track.js
//     supportGeo): round steel columns with a cap, timber trestles with X
//     braces for the wooden and mine coasters, a T pylon for the monorail,
//     gallows for the hanging coasters and lattice towers for the
//     chairlift, placed by the same rules as the flat skin's (what holds
//     which sample, no post through a path or other track, bents astride
//     track below). Screw frames, the waterfall, the photo camera and tunnel
//     portals are inherited from flat (the post leaves track tables alone).
//   * car: every flat car shape gets a classic record (the flat record as
//     prototype, so seats, boats and walls stay what the trains provider
//     reads) whose draw() renders the same part list with A's light and its
//     dark outline per face (src/16_vehicles.js polyL, LOD 2), riders with
//     outlined bodies and heads, a hanging car's rail stub as an A tube.
//     Car and station records are made from the flat tables once the game
//     has loaded (event 'ready') and on every switch to classic, since the
//     drawing modules that fill those tables load after this file.
// Nothing here touches the sim; painters are pure (their caches are keyed
// by immutable piece data).
(function () {
  'use strict';
  const G = globalThis.G, CL = G.classic;
  if (!CL || !G.skins) return;
  const X = G.gfx, I = G.iso, M = G.map, CC = G.C, DX = G.DX, DY = G.DY;
  const TX = (CL && CL.tex) || null;
  const TM = CC.TILE_M, ZM = CC.ZU_M, ZT = ZM / TM;
  const HANG_UP = 3 * ZM;                 // a hanging coaster's rail over the riders (m), as 46-track.ui.js
  const FLUME_W = [0.72, -0.12, 0.5], CHAN_W = [1.15, -0.12, 0.5];       // trough walls: lateral place, foot, rim (m), as 46-track.ui.js
  const AFLOAT = 32;                      // sprite flag: a channel tile that lies on a lake
  const SF_L = 2, SF_R = 4, SF_A = 8, SF_B = 16;     // station flags (46-track.ui.js)
  // the support posts drawn since the page was opened, shared with the flat skin (G.rides.trackUi.count,
  // read by tools/ui-rides-visual.mjs): a post this file draws instead of 46-track.ui.js counts there too
  // (TAL: while a support sprite is rasterised nothing is counted, while its bounds are measured the counts
  // go to its cache entry too, and every later draw of the sprite counts them again)
  const TAL = { mute: false, rec: null };
  const tally = (k, n = 1) => {
    if (TAL.mute) return;
    const c = G.rides.trackUi && G.rides.trackUi.count;
    if (c) c[k] += n;
    if (TAL.rec) TAL.rec[k] = (TAL.rec[k] || 0) + n;
  };

  // Adapted from Lift Hill Tycoon (MIT), src/15_track.js:461-535
  // ---------------------------------------------------------- primitives
  // The light of A's renderer, in view space; faces are shaded relative to
  // a face that looks straight up.
  const LU = -0.3, LV = 0.55, LZ = 0.78;
  const lraw = (u, v, z) => { const l = Math.hypot(u, v, z) || 1; return 0.38 + 0.66 * (0.5 + 0.5 * (u * LU + v * LV + z * LZ) / l); };
  const LTOP = lraw(0, 0, 1);
  /** Brightness of a face with view-space normal (u, v, z), lit from the side seen. */
  function litF(u, v, z) {
    if (u + v + z < 0) { u = -u; v = -v; z = -z; }
    return lraw(u, v, z) / LTOP;
  }
  // View space: x, y in tiles along the view's u and v, z in zu. Screen in
  // L-px with the anchor at (0, 0, 0); depth grows towards the camera.
  const T3 = [0, 0, 0];
  function gp(x, y, z) {
    T3[0] = (x - y) * 32; T3[1] = (x + y) * 16 - z * 8; T3[2] = x + y + z * ZT;
    return T3;
  }
  // filled polygon (points [x, y, z]); n = view-space normal (null: unlit colour)
  // (m: a material of G.classic.tex laid over the fill, sl its slope on screen)
  function gPoly(g, pts, col, n, bias, alpha, m, sl) {
    const p = new Array(pts.length * 2);
    let d = 0;
    for (let k = 0; k < pts.length; k++) {
      const t = gp(pts[k][0], pts[k][1], pts[k][2]);
      p[2 * k] = t[0]; p[2 * k + 1] = t[1]; d += t[2];
    }
    const q = { d: d / pts.length + (bias || 0), f: n ? X.shade(col, litF(n[0], n[1], n[2])) : col, p, a: alpha || 1 };
    if (m) { q.m = m; q.sl = sl || 0; }
    g.push(q);
  }
  // stroked line (w = width in L-px)
  function gSeg(g, a, b, col, w, bias) {
    let t = gp(a[0], a[1], a[2]);
    const x0 = t[0], y0 = t[1], d0 = t[2];
    t = gp(b[0], b[1], b[2]);
    g.push({ d: (d0 + t[2]) / 2 + (bias || 0), s: col, w, p: [x0, y0, t[0], t[1]] });
  }
  // A tube along a polyline: quads with shared vertex normals (seamless on
  // curves) and a highlight band on its upper side.
  function gTube(g, pts, col, w, bias, hiCol) {
    const n = pts.length;
    if (n < 2) return;
    const XS = new Array(n), YS = new Array(n), Dp = new Array(n), NX = new Array(n), NY = new Array(n);
    for (let k = 0; k < n; k++) { const t = gp(pts[k][0], pts[k][1], pts[k][2]); XS[k] = t[0]; YS[k] = t[1]; Dp[k] = t[2]; }
    for (let k = 0; k < n; k++) {
      const a = k > 0 ? k - 1 : k, b = k < n - 1 ? k + 1 : k;
      let dx = XS[b] - XS[a], dy = YS[b] - YS[a];
      const l = Math.hypot(dx, dy);
      if (l < 1e-6) { NX[k] = 1; NY[k] = 0; } else { dx /= l; dy /= l; NX[k] = -dy; NY[k] = dx; }
      if (NY[k] > 0 || (NY[k] === 0 && NX[k] > 0)) { NX[k] = -NX[k]; NY[k] = -NY[k]; }   // point up the screen
    }
    const r = w / 2, base = X.shade(col, 0.82), hi = hiCol || X.shade(col, 1.28);
    for (let k = 0; k + 1 < n; k++) {
      const d = (Dp[k] + Dp[k + 1]) / 2 + (bias || 0);
      g.push({ d, f: base, a: 1, p: [XS[k] + NX[k] * r, YS[k] + NY[k] * r, XS[k + 1] + NX[k + 1] * r, YS[k + 1] + NY[k + 1] * r,
        XS[k + 1] - NX[k + 1] * r, YS[k + 1] - NY[k + 1] * r, XS[k] - NX[k] * r, YS[k] - NY[k] * r] });
      if (w >= 1.6) {
        const r0 = r * 0.72, r1 = r * 0.12;
        g.push({ d: d + 1e-4, f: hi, a: 1, hl: 1, p: [XS[k] + NX[k] * r0, YS[k] + NY[k] * r0, XS[k + 1] + NX[k + 1] * r0, YS[k + 1] + NY[k + 1] * r0,
          XS[k + 1] + NX[k + 1] * r1, YS[k + 1] + NY[k + 1] * r1, XS[k] + NX[k] * r1, YS[k] + NY[k] * r1] });
      }
    }
  }
  const byD = (a, b) => a.d - b.d;
  // Adapted from Lift Hill Tycoon (MIT), src/15_track.js:916-933 (paintList)
  // Paint a primitive list into c (its transform: L-px, anchor at the origin).
  function paint(c, list, sorted) {
    if (!sorted) list.sort(byD);
    const k = c.getTransform ? Math.abs(c.getTransform().a) || 1 : 1, min = 0.7 / k;
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let j = 0; j < list.length; j++) {
      const q = list[j], p = q.p;
      c.beginPath();
      c.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
      if (q.f) {
        c.closePath();
        if (q.a !== 1) c.globalAlpha = q.a;
        c.fillStyle = q.f; c.fill();
        if (!q.hl && q.a === 1) { c.strokeStyle = q.f; c.lineWidth = 0.55 / k; c.stroke(); }   // seal seams between faces
        if (q.m && TX) { const pt = TX.overlay(q.m, q.sl, k); if (pt) { c.fillStyle = pt; c.fill(); } }
        if (q.a !== 1) c.globalAlpha = 1;
      } else {
        c.strokeStyle = q.s; c.lineWidth = Math.max(min, q.w); c.stroke();
      }
    }
  }

  // ------------------------------------------------------ sample adapter
  // A's painters walk samples q {x, y, z, rx..rz (right), ux..uz (up),
  // fx..fz (forward), s (metres along the piece)}; off(q, lat, up, fwd) is a
  // point beside a sample. Here a sample is one of B's piece points moved
  // into the tile's frame and turned into view space (as 46-track.ui.js
  // flatPart's P does), so a primitive lands exactly where B's would.
  function frameOf(def, n, vd) {
    const e = (vd + 1) & 3;
    return { t: def.tiles[n], fx: DX[vd], fy: DY[vd], rx: DX[e], ry: DY[e] };
  }
  function sampleOf(p, F) {
    const lf = p.f - F.t.f - 0.5, lr = p.r - F.t.r, fx = F.fx, fy = F.fy, rx = F.rx, ry = F.ry;
    return {
      x: lf * fx + lr * rx, y: lf * fy + lr * ry, z: p.z - F.t.zb, s: p.s,
      rx: p.rf * fx + p.rr * rx, ry: p.rf * fy + p.rr * ry, rz: p.rz,
      ux: p.uf * fx + p.ur * rx, uy: p.uf * fy + p.ur * ry, uz: p.uz,
      fx: p.tf * fx + p.tr * rx, fy: p.tf * fy + p.tr * ry, fz: p.tz,
    };
  }
  // Runs of consecutive samples over a tile's segments (cached: piece data never changes).
  const runCache = new Map();
  function runsOf(def, n, vd) {
    const key = def.id + ':' + n + ':' + vd;
    let out = runCache.get(key);
    if (out) return out;
    const F = frameOf(def, n, vd), segs = def.tiles[n].segs.slice().sort((a, b) => a - b);
    out = [];
    let cur = null, last = -2;
    for (let k = 0; k < segs.length; k++) {
      const j = segs[k];
      if (j !== last + 1 || !cur) { cur = [sampleOf(def.pts[j], F)]; out.push(cur); }
      cur.push(sampleOf(def.pts[j + 1], F));
      last = j;
    }
    if (runCache.size > 6000) runCache.clear();
    runCache.set(key, out);
    return out;
  }
  function off(q, a, h, f) {
    f = f || 0;
    return [q.x + (q.rx * a + q.ux * h + q.fx * f) / TM, q.y + (q.ry * a + q.uy * h + q.fy * f) / TM, q.z + (q.rz * a + q.uz * h + q.fz * f) / ZM];
  }
  function lerpQ(a, b, t) {
    const o = {};
    for (const k in a) o[k] = a[k] + (b[k] - a[k]) * t;
    return o;
  }
  // Adapted from Lift Hill Tycoon (MIT), src/15_track.js:584-592 (eachAt)
  // fn(sample, k) at arc positions (k + 0.5) * step + shift (m) inside the run,
  // keeping `margin` metres clear of its ends (for marks that reach along it)
  function eachAt(S, step, fn, shift, margin) {
    const mg = margin || 0, s0 = S[0].s + mg, s1 = S[S.length - 1].s - mg, sh = shift || 0;
    let i = 0;
    for (let k = Math.ceil((s0 - sh) / step - 0.5 - 1e-9); (k + 0.5) * step + sh < s1 - 1e-9; k++) {
      const s = (k + 0.5) * step + sh;
      if (s < s0 - 1e-9) continue;
      while (i < S.length - 2 && S[i + 1].s < s) i++;
      const a = S[i], b = S[i + 1], span = b.s - a.s;
      fn(lerpQ(a, b, span > 1e-9 ? (s - a.s) / span : 0), k);
    }
  }
  const nU = (s) => [s.ux, s.uy, s.uz], nR = (s) => [s.rx, s.ry, s.rz];
  const line = (S, a, h) => S.map((s) => off(s, a, h));
  // quad strip between lateral offsets a0..a1 at height h along samples S
  // (m: a material of G.classic.tex laid over it)
  function strip(g, S, a0, a1, h, col, bias, alpha, alt, m) {
    for (let k = 0; k + 1 < S.length; k++) {
      const a = S[k], b = S[k + 1];
      gPoly(g, [off(a, a0, h), off(b, a0, h), off(b, a1, h), off(a, a1, h)], alt ? alt(a, b) : col, nU(a), bias, alpha, m, 0);
    }
  }
  // wall along the track at lateral a between heights h0..h1
  function wall(g, S, a, h0, h1, col, bias) {
    for (let k = 0; k + 1 < S.length; k++) {
      const p = S[k], q = S[k + 1];
      gPoly(g, [off(p, a, h0), off(q, a, h0), off(q, a, h1), off(p, a, h1)], col, nR(p), bias);
    }
  }

  // ------------------------------------------------------------ painters
  // Adapted from Lift Hill Tycoon (MIT), src/15_track.js:77-95 (STYLES) and
  // :621-790 (PAINT), :791-800 (fins); widths fitted to B's track (rail
  // gauge, troughs, road) and to the sprite boxes of 46-track.ui.js.
  // Colours: A's main / alt / supports = the ride's track, train and
  // support colours.
  const TWIN = { gauge: 0.5, rail: 0.34, spine: 0.5, spineH: -0.52, tie: 1 };
  const TWIN_HANG = { gauge: 0.5, rail: 0.34, spine: 0.54, spineH: 0.55, tie: 1 };
  function colsOf(col) { return { main: col[0], alt: col[1] || col[0], sup: col[2] || '#a7abb3' }; }
  const P = {
    // steel coasters: two tubular rails, a spine tube, V cross-ties (H: the rails over the riders' line)
    twin(g, R, C, st, H) {
      const w = st.gauge, sh = st.spineH, rw = st.rail * 8, sw = st.spine * 8, spineC = X.mix(C.main, '#000000', 0.18);
      for (const S of R) {
        gTube(g, line(S, 0, H + sh), spineC, sw, sh < 0 ? -0.004 : 0.004);
        gTube(g, line(S, -w, H), C.main, rw);
        gTube(g, line(S, w, H), C.main, rw);
        eachAt(S, st.tie, (q) => {
          gSeg(g, off(q, -w, H), off(q, 0, H + sh), C.alt, 1.5, -0.001);
          gSeg(g, off(q, w, H), off(q, 0, H + sh), C.alt, 1.5, -0.001);
        });
      }
    },
    // wooden coasters: plank deck, side boards, flat steel rails
    wood(g, R, C) {
      const W = 0.82, gg = 0.5, plank = X.mix(C.sup, '#6c4a2a', 0.55), rail = '#8c9098';
      for (const S of R) {
        wall(g, S, -W, -0.46, -0.08, C.main);
        wall(g, S, W, -0.46, -0.08, C.main);
        eachAt(S, 0.42, (q) => {
          gPoly(g, [off(q, -W - 0.06, -0.07, -0.1), off(q, W + 0.06, -0.07, -0.1), off(q, W + 0.06, -0.07, 0.1), off(q, -W - 0.06, -0.07, 0.1)], plank, nU(q));
        });
        gTube(g, line(S, -gg, 0.03), rail, 1.35, 0.002, '#d4d8de');
        gTube(g, line(S, gg, 0.03), rail, 1.35, 0.002, '#d4d8de');
      }
    },
    // monorail: concrete beam, the cars ride on top
    mono(g, R, C) {
      const top = X.mix(C.sup, '#ffffff', 0.25);
      for (const S of R) {
        wall(g, S, -0.42, -0.55, 0, C.sup);
        wall(g, S, 0.42, -0.55, 0, C.sup);
        strip(g, S, -0.42, 0.42, 0, top, 0.001);
        gTube(g, line(S, 0, 0.02), C.main, 1.6, 0.002);
      }
    },
    // miniature railway and mine train: ballast, sleepers, two rails
    rail(g, R) {
      for (const S of R) {
        strip(g, S, -1.02, 1.02, -0.14, '#8c8474');
        eachAt(S, 0.55, (q) => {
          gPoly(g, [off(q, -0.78, -0.07, -0.12), off(q, 0.78, -0.07, -0.12), off(q, 0.78, -0.07, 0.12), off(q, -0.78, -0.07, 0.12)], '#5c3e2c', nU(q), 0.001);
        });
        gTube(g, line(S, -0.42, 0.03), '#80868e', 1.5, 0.002, '#dfe3e8');
        gTube(g, line(S, 0.42, 0.03), '#80868e', 1.5, 0.002, '#dfe3e8');
      }
    },
    // go-karts and the car ride: asphalt, edge lines, centre dashes, kerbs in the track colour
    road(g, R, C) {
      const RW = 1.3;
      for (const S of R) {
        strip(g, S, -RW, RW, 0, '#4c4c54', 0, 1, null, 'gravel');
        gTube(g, line(S, -1.16, 0.01), '#e6e6e6', 0.9, 0.001, '#ffffff');
        gTube(g, line(S, 1.16, 0.01), '#e6e6e6', 0.9, 0.001, '#ffffff');
        eachAt(S, 1.0, (q) => gPoly(g, [off(q, -0.06, 0.01, -0.26), off(q, 0.06, 0.01, -0.26), off(q, 0.06, 0.01, 0.26), off(q, -0.06, 0.01, 0.26)], '#f0f0e8', null, 0.002));
        for (let k = 0; k + 1 < S.length; k++) {
          const a = S[k], b = S[k + 1], col = (Math.floor((a.s + b.s) / 2 / 0.6) & 1) ? C.main : '#f2f2f2';
          for (const sg of [-1, 1]) gPoly(g, [off(a, sg * RW, 0.03), off(b, sg * RW, 0.03), off(b, sg * 1.48, 0.03), off(a, sg * 1.48, 0.03)], col, nU(a), 0.001);
        }
      }
    },
    // log flume: wooden trough with water (B's trough: the boats float at its waterline)
    flume(g, R, C, special) {
      const splash = special === 'splash', W = FLUME_W;
      for (const S of R) {
        strip(g, S, -W[0] + 0.04, W[0] - 0.04, -0.1, C.alt, -0.002);
        wall(g, S, -W[0], W[1] - 0.1, W[2], C.main);
        wall(g, S, W[0], W[1] - 0.1, W[2], C.main);
        strip(g, S, -W[0] + 0.02, W[0] - 0.02, 0.06, splash ? '#6cb4e6' : '#3a8ed4', 0.001, 0.86);
        for (const sg of [-1, 1]) gTube(g, line(S, sg * W[0], W[2] + 0.01), X.shade(C.main, 1.15), 1.2, 0.002);
        if (splash) eachAt(S, 0.45, (q, k) => gSeg(g, off(q, ((k * 7) % 5 - 2) * 0.22, 0.08), off(q, ((k * 7) % 5 - 2) * 0.22 + 0.1, 0.08, 0.12), '#f4faff', 2.2, 0.003));
        else eachAt(S, 1.2, (q, k) => gSeg(g, off(q, ((k * 5) % 3 - 1) * 0.25, 0.07), off(q, ((k * 5) % 3 - 1) * 0.25, 0.07, 0.3), 'rgba(235,248,255,0.6)', 0.9, 0.003));
      }
    },
    // river rapids (the wide channel): stone channel, water, rocks and foam; the
    // foam moves a step with each of the four phases; on a lake no walls, buoys
    rapids(g, R, C, special, ph, open) {
      const W = CHAN_W, rapid = special === 'rapids', fall = special === 'fall', shift = (ph | 0) * 0.2;
      for (const S of R) {
        if (!open) {
          strip(g, S, -W[0] + 0.03, W[0] - 0.03, -0.1, '#5e6e76', -0.002);
          wall(g, S, -W[0], W[1] - 0.1, W[2], '#8c8a84');
          wall(g, S, W[0], W[1] - 0.1, W[2], '#8c8a84');
        }
        strip(g, S, -W[0] + 0.02, W[0] - 0.02, 0.06, open ? '#4aa6d2' : rapid ? '#5fb2d8' : '#3f9cc4', 0.001, 0.88);
        if (!open) for (const sg of [-1, 1]) strip(g, S, sg * W[0], sg * 1.42, W[2], '#9a978f', 0.001);
        else eachAt(S, 1.0, (q) => { for (const sg of [-1, 1]) gSeg(g, off(q, sg * W[0], 0.04), off(q, sg * W[0], 0.3), '#f28a2e', 2.4, 0.004); });
        eachAt(S, 1.3, (q, k) => {
          const sg = (k & 1) ? 1 : -1, a = sg * (0.7 + ((k * 13) % 4) * 0.08);
          gPoly(g, [off(q, a - 0.2, 0.07, -0.18), off(q, a + 0.18, 0.07, -0.22), off(q, a + 0.24, 0.22, 0.05), off(q, a + 0.04, 0.32, 0.16), off(q, a - 0.22, 0.22, 0.1)], '#6e6c68', nU(q), 0.004);
          gSeg(g, off(q, a - 0.42, 0.08, -0.3), off(q, a - 0.1, 0.08, -0.44), '#eaf6fb', 1.6, 0.003);
        }, 0, 0.5);
        eachAt(S, rapid || fall ? 0.4 : 0.8, (q, k) => gSeg(g, off(q, ((k * 5) % 7 - 3) * 0.28, 0.08), off(q, ((k * 5) % 7 - 3) * 0.28 + 0.12, 0.08, 0.2), rapid || fall ? '#ffffff' : 'rgba(240,250,255,0.85)', rapid ? 1.8 : 1.3, 0.003), shift, 0.3);
        if (fall) eachAt(S, 4, (q) => gSeg(g, off(q, -0.9, 0.09), off(q, 0.9, 0.09), '#ffffff', 4, 0.004), 0);
      }
    },
    // ghost train: dark floor, rails and glowing studs (the house round it: haunt below)
    ghost(g, R, C) {
      const floor = X.mix(C.main, '#34283e', 0.55);
      for (const S of R) {
        strip(g, S, -1.0, 1.0, -0.04, floor);
        gTube(g, line(S, -0.42, 0.02), '#72727a', 1.2, 0.002);
        gTube(g, line(S, 0.42, 0.02), '#72727a', 1.2, 0.002);
        eachAt(S, 1.0, (q) => { for (const sg of [-1, 1]) gSeg(g, off(q, sg * 0.78, 0.03), off(q, sg * 0.78, 0.04), C.alt, 2.2, 0.003); });
      }
    },
    // chairlift: the haul cable over the seats
    cable(g, R, C, H) {
      for (const S of R) gTube(g, line(S, 0, H + 0.04), '#2c2c30', 1.3, 0, '#77777e');
    },
  };
  // brakes and boosters: fins between the rails (A: red brakes, blue boosters)
  function fins(g, R, special, h0) {
    const col = special === 'booster' ? '#3a7ad8' : '#cc3a32';
    for (const S of R) {
      eachAt(S, 0.5, (q) => {
        gPoly(g, [off(q, 0, h0, -0.14), off(q, 0, h0, 0.14), off(q, 0, h0 + 0.22, 0.1), off(q, 0, h0 + 0.22, -0.1)], col, nR(q), 0.002);
      });
    }
  }
  // a chain lift: the links along the middle (A animates them; a sprite holds them still)
  function chain(g, R, h) {
    for (const S of R) {
      eachAt(S, 0.34, (q) => {
        gSeg(g, off(q, 0, h, -0.1), off(q, 0, h, 0.1), '#1c1c20', 1.9, 0.003);
        gSeg(g, off(q, 0, h, -0.06), off(q, 0, h, 0.06), '#a4a8b0', 0.7, 0.0035);
      });
    }
  }
  // The ghost train's track runs through the rest of the house, drawn cut
  // away as the flat skin draws it (46/49-tracktypes-more.ui.js: far wall full
  // height, roof frame over the cars, only the foot of the near wall), here in
  // A's colours: dark walls, glowing windows, timber in tubes.
  const HW = 1.05, WALL = 1.75, EAVE = 1.95, RIDGE = 2.75, FOOT = 0.62;
  function haunt(g, R, C, near, front) {
    const wallC = X.mix(C.sup, '#2a1e30', 0.25), beam = X.mix(C.sup, '#1a1420', 0.6), glow = C.alt;
    for (const S of R) {
      if (!front) {
        const far = -near * HW;
        wall(g, S, far, 0, WALL, wallC, -0.01);
        gTube(g, line(S, far, WALL), X.shade(wallC, 1.15), 1.6, -0.005);
        eachAt(S, 2, (q, k) => {
          if (k % 2) {
            gPoly(g, [off(q, far, 0.75, -0.3), off(q, far, 0.75, 0.3), off(q, far, 1.4, 0.3), off(q, far, 1.4, -0.3)], glow, null, -0.006);
            gSeg(g, off(q, far, 0.75), off(q, far, 1.4), '#1a1420', 1, -0.005);
            gSeg(g, off(q, far, 1.07, -0.3), off(q, far, 1.07, 0.3), '#1a1420', 1, -0.005);
          }
        });
        eachAt(S, 1, (q) => {
          gTube(g, [off(q, far, 0), off(q, far, EAVE)], beam, 1.8, -0.004);
          gTube(g, [off(q, far, EAVE), off(q, 0, RIDGE)], beam, 1.6, -0.003);
        });
      } else {
        const nr = near * HW;
        wall(g, S, nr, 0, FOOT, X.shade(wallC, 1.1), 0.01);
        gTube(g, line(S, nr, FOOT), X.shade(wallC, 1.25), 1.6, 0.012);
        eachAt(S, 1, (q) => {
          gTube(g, [off(q, nr, 0), off(q, nr, EAVE)], beam, 1.8, 0.02);
          gTube(g, [off(q, nr, EAVE), off(q, 0, RIDGE)], beam, 1.6, 0.02);
        });
        gTube(g, line(S, 0, RIDGE), beam, 2, 0.03);
      }
    }
  }

  // One tile of a piece: the primitive list (for the painter and the tests).
  function nearSide(def, n, vd) {
    const F = frameOf(def, n, vd), segs = F.t.segs, mid = def.pts[segs[segs.length >> 1]];
    return (mid.rf * F.fx + mid.rr * F.rx) + (mid.rf * F.fy + mid.rr * F.ry) > 0 ? 1 : -1;
  }
  function geo(fam, def, n, vd, fl, col, ph) {
    const g = [], C = colsOf(col), R = runsOf(def, n, vd), sp = def.special, key = fam.replace(/\+$/, '');
    switch (key) {
      case 'hang': case 'hangrail': P.twin(g, R, C, TWIN_HANG, HANG_UP); break;
      case 'cable': case 'cablerail': P.cable(g, R, C, HANG_UP); break;
      case 'wood': P.wood(g, R, C); break;
      case 'mono': P.mono(g, R, C); break;
      case 'rail': P.rail(g, R, C); break;
      case 'road': P.road(g, R, C); break;
      case 'flume': P.flume(g, R, C, sp); break;
      case 'channel': if (sp === 'station') P.flume(g, R, C, sp); else P.rapids(g, R, C, sp, ph, !!(fl & AFLOAT)); break;
      case 'haunt':
        if (fam === 'haunt') P.ghost(g, R, C);
        haunt(g, R, C, nearSide(def, n, vd), fam !== 'haunt');
        return g;
      default: P.twin(g, R, C, TWIN, 0);
    }
    const hang = key === 'hang' || key === 'hangrail', water = key === 'flume' || key === 'channel';
    if (key === 'cable' || key === 'cablerail') {
      if (sp === 'station') {
        // the bullwheel the rope runs round at a station
        for (const S of R) eachAt(S, 4, (q) => {
          const ring = [];
          for (let k = 0; k < 12; k++) { const an = k / 12 * 2 * Math.PI; ring.push(off(q, Math.cos(an) * 0.9, HANG_UP + 0.12, Math.sin(an) * 0.9)); }
          gPoly(g, ring, '#5a5e68', [q.ux, q.uy, q.uz], 0.01);
        });
      }
      return g;
    }
    if (fl & 1) chain(g, R, hang ? HANG_UP + 0.3 : water ? 0.1 : key === 'wood' ? -0.04 : 0.02);
    if ((sp === 'brake' && key !== 'channel') || sp === 'booster') fins(g, R, sp, hang ? HANG_UP + 0.1 : water ? 0.08 : -0.04);
    if (sp === 'brake' && key === 'channel') {
      // a gate across the channel: a red and white bar
      for (const S of R) eachAt(S, 4, (q) => { gTube(g, [off(q, -1.15, 0.36), off(q, 1.15, 0.36)], '#d8433b', 2.4, 0.01); });
    }
    return g;
  }
  const FAMILIES = ['steel', 'wood', 'flume', 'channel', 'rail', 'mono', 'road', 'hang', 'hangrail', 'cable', 'cablerail', 'haunt'];
  function familyPainter(c, def, n, vd, fl, col, sty, ph, fam) {
    const stn = def.special === 'station', key = fam.replace(/\+$/, '');
    if (key === 'haunt' && stn) {            // its stations are the rail family's (the house of 'house')
      if (fam === 'haunt') familyPainter(c, def, n, vd, fl, col, sty, ph, 'rail');
      return;
    }
    const railOnly = key === 'hangrail' || key === 'cablerail', hang = key === 'hang' || key === 'cable';
    if (stn && !railOnly) station(c, sty, vd, fl, col, 0);
    if (stn && hang) return;                 // (its rail comes after the cars, from the 'rail' sprite)
    paint(c, geo(fam, def, n, vd, fl, col, ph));
  }

  // ------------------------------------------------------------- stations
  // Adapted from Lift Hill Tycoon (MIT), src/15_track.js:794-890
  // (paintStation, paintHouse): A's look on the geometry of the flat
  // style record (roof profile, eave and post places, railing kind), drawn
  // in the three parts of 46-track.ui.js stationPart: 0 the far platform,
  // railing and posts; 1 the near platform; 2 the near railing and posts
  // and the canopy. Local frame: a in tiles along the track (-0.5..0.5),
  // lat metres to the right, up metres over the rails.
  const DECK = { stone: ['#bdb7aa', '#9a9488'], wood: ['#a07c56', '#7a5e40'], house: ['#4a3c40', '#34282c'] };
  function stationColors(id, S, col) {
    const c0 = col[0], c1 = col[1], c2 = col[2], W = '#fbfaf5';
    if (S.colors) return S.colors(col);
    switch (id) {
      case 'timber': return [c1, X.shade(c1, 0.7), c2, c2];
      case 'boathouse': return [c0, X.shade(c0, 0.7), c1, c1];
      case 'halt': return [c0, c2, X.shade(c0, 0.72), W];
      case 'shed': return [c0, X.shade(c0, 0.7), c2, c2];
      case 'glass': return ['#9fd8ef', c0, c2, c0];
      case 'pit': return ['#4a4e5a', c0, c2, c2];
      default: return [c0, W, c2, c2];
    }
  }
  function roofProfile(S) {
    const L = S.L, out = [];
    if (S.roof === 'flat') return [[-L, S.he], [L, S.he]];
    if (S.roof === 'arch') {
      for (let i = 0; i <= 6; i++) { const q = i / 3 - 1; out.push([q * L, S.he + (S.hc - S.he) * (1 - q * q)]); }
      return out;
    }
    return [[-L, S.he], [0, S.hc], [L, S.he]];
  }
  function roofUp(pf, lat) {
    for (let i = 0; i < pf.length - 1; i++) if (lat <= pf[i + 1][0]) return pf[i][1] + (pf[i + 1][1] - pf[i][1]) * (lat - pf[i][0]) / (pf[i + 1][0] - pf[i][0]);
    return pf[pf.length - 1][1];
  }
  function stationA(c, id, S, vd, fl, col, part) {
    const e = (vd + 1) & 3, fx = DX[vd], fy = DY[vd], rx = DX[e], ry = DY[e];
    const near = rx + ry > 0 ? 1 : -1, ahead = fx + fy > 0 ? 1 : -1;
    const K = stationColors(id, S, col), house = id === 'house', pf = roofProfile(S), g = [];
    const deck = house ? DECK.house : DECK[S.deck] || DECK.stone;
    const capA = !!(fl & SF_A), capB = !!(fl & SF_B), capNear = ahead > 0 ? capB : capA;
    const Lp = (a, lat, up) => [a * fx + lat / TM * rx, a * fy + lat / TM * ry, up / ZM];
    const NUP = [0, 0, 1], NLAT = [rx, ry, 0], NA = [fx, fy, 0];
    // (screen slopes of the track's direction and of the lateral one, for the materials' rows)
    const slA = TX ? TX.slopeOf(fx - fy, (fx + fy) / 2) : 0, slL = TX ? TX.slopeOf(rx - ry, (rx + ry) / 2) : 0;
    const poly = (pts, colr, n, a, m, sl) => gPoly(g, pts.map((p) => Lp(p[0], p[1], p[2])), colr, n, 0, a, m, sl);
    const deckM = house || S.deck === 'wood' ? 'plank' : 'paving';
    const seg = (a0, l0, u0, a1, l1, u1, colr, w) => gSeg(g, Lp(a0, l0, u0), Lp(a1, l1, u1), colr, w);
    const tube = (a0, l0, u0, a1, l1, u1, colr, w) => gTube(g, [Lp(a0, l0, u0), Lp(a1, l1, u1)], colr, w);
    const TOP = 0.55;
    function platform(s) {
      const in0 = s * 0.75, out = s * 1.98;
      if (s !== near) poly([[-0.5, in0, 0], [0.5, in0, 0], [0.5, in0, TOP], [-0.5, in0, TOP]], deck[1], NLAT, 1, 'brick', slA);
      poly([[-0.5, in0, TOP], [0.5, in0, TOP], [0.5, out, TOP], [-0.5, out, TOP]], deck[0], NUP, 1, deckM, slL);
      if (S.deck === 'wood' || house) for (let i = 1; i < 8; i++) seg(i / 8 - 0.5, in0, TOP, i / 8 - 0.5, out, TOP, X.shade(deck[0], 0.82), 0.7);
      if (!house) poly([[-0.5, s * 0.78, TOP + 0.01], [0.5, s * 0.78, TOP + 0.01], [0.5, s * 0.94, TOP + 0.01], [-0.5, s * 0.94, TOP + 0.01]], '#e8c828', null);
      if (s === near) poly([[-0.5, out, 0], [0.5, out, 0], [0.5, out, TOP], [-0.5, out, TOP]], deck[1], NLAT, 1, 'brick', slA);
      if (capNear) poly([[ahead * 0.5, in0, 0], [ahead * 0.5, out, 0], [ahead * 0.5, out, TOP], [ahead * 0.5, in0, TOP]], deck[1], NA, 1, 'brick', slL);
    }
    function fence(a0, l0, a1, l1, kc) {
      if (S.rail === 'glass') {
        poly([[a0, l0, 0.62], [a1, l1, 0.62], [a1, l1, 1.4], [a0, l0, 1.4]], 'rgba(170,220,242,0.4)', null);
        tube(a0, l0, 1.42, a1, l1, 1.42, kc, 1.3);
        return;
      }
      const n = Math.max(1, Math.round((Math.abs(a1 - a0) + Math.abs(l1 - l0) / TM) * 4));
      for (let q = 0; q <= n; q++) { const a = a0 + (a1 - a0) * q / n, l = l0 + (l1 - l0) * q / n; seg(a, l, TOP, a, l, 1.4, X.shade(kc, 0.8), 1); }
      tube(a0, l0, 1.4, a1, l1, 1.4, kc, 1.3);
    }
    function railing(s) {
      if (house) return;
      if (fl & (s > 0 ? SF_R : SF_L)) fence(-0.5, s * 1.9, 0.5, s * 1.9, K[3]);
      if (capA) fence(-0.5, s * 0.85, -0.5, s * 1.9, K[3]);
      if (capB) fence(0.5, s * 0.85, 0.5, s * 1.9, K[3]);
    }
    const postC = X.mix(K[2], '#555555', 0.2);
    function posts(s) {
      const top = roofUp(pf, s * S.post) - 0.04;
      tube(-0.5, s * S.post, TOP, -0.5, s * S.post, top, postC, 2.4);
      if (capB) tube(0.5, s * S.post, TOP, 0.5, s * S.post, top, postC, 2.4);
    }
    // the ghost train's house: the far wall full height with glowing windows
    function houseWall(s) {
      const wc = X.mix(K[2], '#2a1e30', 0.25), lat = s * 1.98, top = roofUp(pf, lat) - 0.05, glow = col[1];
      poly([[-0.5, lat, TOP], [0.5, lat, TOP], [0.5, lat, top], [-0.5, lat, top]], wc, NLAT, 1, 'plank', slA);
      poly([[-0.16, lat, 1.25], [0.16, lat, 1.25], [0.16, lat, 2.15], [-0.16, lat, 2.15]], glow, null);
      seg(0, lat, 1.25, 0, lat, 2.15, '#1a1420', 1); seg(-0.16, lat, 1.7, 0.16, lat, 1.7, '#1a1420', 1);
    }
    if (part === 0) {
      platform(-near);
      if (house) houseWall(-near); else railing(-near);
      posts(-near);
      paint(c, g, true);
      return;
    }
    if (part === 1) { platform(near); paint(c, g, true); return; }
    railing(near);
    posts(near);
    // the canopy, far side first: bands of the roof colour and the trim colour along the track
    const ns = pf.length - 1, roofC = house ? X.mix(K[0], '#3a2f44', 0.45) : K[0], band = house ? X.mix(K[0], '#3a2f44', 0.6) : K[1];
    const alpha = S.glass ? 0.55 : 1;
    for (let k = 0; k < ns; k++) {
      const j = near > 0 ? k : ns - 1 - k, A = pf[j], B = pf[j + 1], dl = B[0] - A[0], du = B[1] - A[1], len = Math.hypot(dl, du) || 1;
      const nrm = [-du / len * rx, -du / len * ry, dl / len];
      const nb = S.glass ? 1 : 2;
      for (let b = 0; b < nb; b++) {
        const t0 = b / nb, t1 = (b + 1) / nb, q0 = [A[0] + dl * t0, A[1] + du * t0], q1 = [A[0] + dl * t1, A[1] + du * t1];
        const bc = S.glass ? roofC : ((j * nb + b) & 1) ? band : roofC;
        gPoly(g, [Lp(-0.5, q0[0], q0[1]), Lp(0.5, q0[0], q0[1]), Lp(0.5, q1[0], q1[1]), Lp(-0.5, q1[0], q1[1])].map((p) => p), bc, nrm, 0, alpha,
          S.glass ? 'glass' : house ? 'shingle' : 'metal', slA);
      }
    }
    if (S.glass) for (let k = 0; k <= ns; k++) seg(-0.5, pf[k][0], pf[k][1], 0.5, pf[k][0], pf[k][1], K[1], k === 0 || k === ns ? 1.4 : 0.7);
    const mid = pf[ns >> 1];
    if (S.roof === 'gable' || S.roof === 'wing') tube(-0.5, mid[0], mid[1], 0.5, mid[0], mid[1], X.shade(roofC, S.roof === 'wing' ? 0.72 : 0.9), 1.4);
    // fascia boards under both eaves and, where the station ends, across its end
    const fas = X.shade(roofC, 0.8), FD = S.check ? S.check : 0.2;
    for (const end of [pf[0], pf[ns]]) {
      poly([[-0.5, end[0], end[1]], [0.5, end[0], end[1]], [0.5, end[0], end[1] - FD], [-0.5, end[0], end[1] - FD]], fas, NLAT, 1, 'plank', slA);
      if (S.check) for (let i = 0; i < 8; i++) poly([[i / 8 - 0.5, end[0], end[1] - FD], [i / 8 - 0.375, end[0], end[1] - FD], [i / 8 - 0.375, end[0], end[1]], [i / 8 - 0.5, end[0], end[1]]], i & 1 ? '#fbfaf5' : '#20222b', null);
    }
    if (house) for (const end of [pf[0], pf[ns]]) tube(-0.5, end[0], end[1] - 0.03, 0.5, end[0], end[1] - 0.03, col[1], 1.1);
    if (capNear) {
      const ae = ahead * 0.5;
      for (let k = 0; k < ns; k++) {
        const A = pf[k], B = pf[k + 1];
        poly([[ae, A[0], A[1]], [ae, B[0], B[1]], [ae, B[0], B[1] - FD], [ae, A[0], A[1] - FD]], fas, NA);
      }
      tube(ae, -S.post, roofUp(pf, -S.post) - 0.1, ae, S.post, roofUp(pf, S.post) - 0.1, postC, 1.6);
    }
    paint(c, g, true);
  }
  function flatStation(id) {
    const f = G.skins.get('flat'), t = f && f.track && f.track.station;
    return (t && t[id]) || (t && t.wing) || { roof: 'wing', L: 1.95, he: 3.2, hc: 2.82, post: 1.5, rail: 'bar', deck: 'stone' };
  }
  function station(c, sty, vd, fl, col, part) {
    const id = sty || 'wing', S = G.skins.resolve('track.station', id) || flatStation(id);
    if (S.draw) S.draw(c, { vd, fl, col, part });
    else stationA(c, id, S, vd, fl, col, part);
  }

  // ------------------------------------------------------------- supports
  // Adapted from Lift Hill Tycoon (MIT), src/15_track.js:1013-1074
  // (supportGeo): the support kinds of A, drawn straight onto the view as
  // the flat skin's are (one per piece tile, under the sample that holds
  // it), placed by the flat skin's rules (46-track.ui.js supports, straddle,
  // gallows).
  function ground(wx, wy, x, y) {
    return Math.max(M.surfaceZ(Math.min(M.W - 0.01, Math.max(0, wx)), Math.min(M.H - 0.01, Math.max(0, wy))), M.inBounds(x, y) ? M.waterZ(x, y) : 0);
  }
  const smCache = new WeakMap(), suCache = new WeakMap();
  function supportSample(def, n) {
    const t = def.tiles[n];
    let sm = smCache.get(t);
    if (sm === undefined) {
      sm = t.segs[t.segs.length >> 1];
      if (def.special === 'loop' || def.special === 'hloop') for (let k = 0; k < t.segs.length; k++) if (def.pts[t.segs[k]].z < def.pts[sm].z) sm = t.segs[k];
      smCache.set(t, sm);
    }
    return def.pts[sm];
  }
  function upperSample(def, n) {
    const t = def.tiles[n];
    if (!suCache.has(t)) {
      const lo = supportSample(def, n);
      let best = null;
      for (let k = 0; k < t.segs.length; k++) { const q = def.pts[t.segs[k]]; if (q.uz > 0.85 && q.z > lo.z + G.track.CLEAR && (!best || Math.abs(q.f - t.f - 0.5) < Math.abs(best.f - t.f - 0.5))) best = q; }
      suCache.set(t, best);
    }
    return suCache.get(t);
  }
  const NEAR2 = 0.3 * 0.3;
  function fouls(px, py, zTop, x, y) {
    const els = M.elementsAt(x, y), R = G.rides, T = G.track;
    for (let q = 0; q < els.length; q++) {
      const el = els[q];
      if (el.t !== 'track' || el.z >= zTop) continue;
      const ride = R.get(el.id), pp = ride && ride.tk ? T.rt(ride).byK[el.k] : null, lt = pp ? pp.def.tiles[el.n | 0] : null;
      if (!lt) continue;
      const d = pp.d, e = (d + 1) & 3, pts = pp.def.pts;
      for (let k = 0; k < lt.segs.length; k++) {
        for (let j = lt.segs[k]; j <= lt.segs[k] + 1; j++) {
          const s = pts[j];
          if (pp.z + s.z > zTop - 1.5) continue;
          const ax = pp.x + 0.5 + (s.f - 0.5) * DX[d] + s.r * DX[e] - px, ay = pp.y + 0.5 + (s.f - 0.5) * DY[d] + s.r * DY[e] - py;
          if (ax * ax + ay * ay < NEAR2) return true;
        }
      }
    }
    return false;
  }
  // drawing: a vertical tube from z0 to z1 at (wx, wy): dark edge, body, a highlight band on its left
  function column(view, ctx, wx, wy, z0, z1, col, wd, cap) {
    const sx = view.lx(wx, wy), y0 = view.ly(wx, wy, z1), y1 = view.ly(wx, wy, z0), h = y1 - y0;
    if (h <= 0) return;
    ctx.fillStyle = X.shade(col, 0.5); ctx.fillRect(sx - wd / 2 - 0.5, y0, wd + 1, h);
    ctx.fillStyle = X.shade(col, 0.82); ctx.fillRect(sx - wd / 2, y0, wd, h);
    if (wd >= 1.6) { ctx.fillStyle = X.shade(col, 1.28); ctx.fillRect(sx - wd * 0.36, y0, Math.max(0.6, wd * 0.3), h); }
    // the foot: a dark ring on the ground
    ctx.fillStyle = 'rgba(20,24,30,0.35)';
    ctx.beginPath(); ctx.ellipse(sx, y1, wd * 0.9, wd * 0.45, 0, 0, 6.3); ctx.fill();
    if (cap) { ctx.fillStyle = X.shade(col, 0.95); ctx.fillRect(sx - wd / 2 - 1.2, y0 - 1, wd + 2.4, 2.2); }
  }
  // a tube between two world points
  function beam(view, ctx, ax, ay, az, bx, by, bz, col, wd) {
    const x0 = view.lx(ax, ay), y0 = view.ly(ax, ay, az), x1 = view.lx(bx, by), y1 = view.ly(bx, by, bz);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.strokeStyle = X.shade(col, 0.5); ctx.lineWidth = wd + 1; ctx.stroke();
    ctx.strokeStyle = X.shade(col, 0.82); ctx.lineWidth = wd; ctx.stroke();
    if (wd >= 1.6) {
      ctx.beginPath(); ctx.moveTo(x0, y0 - wd * 0.22); ctx.lineTo(x1, y1 - wd * 0.22);
      ctx.strokeStyle = X.shade(col, 1.28); ctx.lineWidth = wd * 0.3; ctx.stroke();
    }
  }
  function segW(view, ctx, ax, ay, az, bx, by, bz, col, wd) {
    ctx.beginPath(); ctx.moveTo(view.lx(ax, ay), view.ly(ax, ay, az)); ctx.lineTo(view.lx(bx, by), view.ly(bx, by, bz));
    ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.stroke();
  }
  // A's timber trestle: two posts across the track, a tie every 2 m, X braces (wood) or a zigzag (trestle)
  function trestle(view, ctx, wx, wy, z0, z1, ox, oy, col, x) {
    const wc = X.mix(col, '#6a4a2c', 0.35), dark = X.shade(wc, 0.72), step = 2 / ZM;
    const ax = wx - ox, ay = wy - oy, bx = wx + ox, by = wy + oy;
    column(view, ctx, ax, ay, z0, z1, wc, 1.7);
    column(view, ctx, bx, by, z0, z1, wc, 1.7);
    ctx.lineCap = 'butt';
    let z = z0, k = 0;
    while (z + 0.3 < z1) {
      const za = Math.min(z1, z + step);
      segW(view, ctx, ax, ay, za, bx, by, za, wc, 1.1);
      if (x) { segW(view, ctx, ax, ay, z, bx, by, za, dark, 0.8); segW(view, ctx, bx, by, z, ax, ay, za, dark, 0.8); }
      else if (k & 1) segW(view, ctx, ax, ay, z, bx, by, za, dark, 0.9); else segW(view, ctx, bx, by, z, ax, ay, za, dark, 0.9);
      z = za; k++;
    }
    beam(view, ctx, ax - ox * 0.35, ay - oy * 0.35, z1 - 0.1, bx + ox * 0.35, by + oy * 0.35, z1 - 0.1, wc, 2.2);
  }
  // Track above other track: posts astride it (46-track.ui.js straddle), as A tubes.
  const BENT = [[1, 1, 1, -1], [-1, 1, -1, -1], [1, 1, -1, 1], [1, -1, -1, -1], [1, 1, -1, -1], [1, -1, -1, 1]], OFF = 0.36;
  function straddle(view, ctx, type, p, wx, wy, zt, x, y, d, col) {
    if (p.uz < 0.3 || ((x + y) & 1)) return;
    const e = (d + 1) & 3, hl = Math.sqrt(p.tf * p.tf + p.tr * p.tr) || 1, tx = (p.tf * DX[d] + p.tr * DX[e]) / hl, ty = (p.tf * DY[d] + p.tr * DY[e]) / hl;
    const free = [];
    for (let k = 0; k < 4; k++) {
      const a = k < 2 ? 1 : -1, s = k & 1 ? -1 : 1, px = wx + (tx * a - ty * s) * OFF, py = wy + (ty * a + tx * s) * OFF;
      free.push(Math.floor(px) === x && Math.floor(py) === y && !fouls(px, py, zt, x, y));
    }
    let pick = null;
    for (let i = 0; i < BENT.length && !pick; i++) {
      const b = BENT[i], k0 = (b[0] > 0 ? 0 : 2) + (b[1] > 0 ? 0 : 1), k1 = (b[2] > 0 ? 0 : 2) + (b[3] > 0 ? 0 : 1);
      if (free[k0] && free[k1]) pick = [k0, k1];
    }
    if (!pick) for (let k = 0; k < 4 && !pick; k++) if (free[k]) pick = [k];
    if (!pick) return;
    const fam = type.family, timber = fam === 'wood' || type.trestle, color = timber ? X.mix(col[2], '#6a4a2c', 0.35) : fam === 'road' || fam === 'rail' ? '#a8a49a' : col[2];
    const top = zt - 0.3, wd = timber ? 1.8 : 3;
    for (let i = 0; i < pick.length; i++) {
      const a = pick[i] < 2 ? 1 : -1, s = pick[i] & 1 ? -1 : 1;
      const qx = wx + (tx * a - ty * s) * OFF, qy = wy + (ty * a + tx * s) * OFF, gz = ground(qx, qy, x, y);
      if (top - gz < 0.7) continue;
      column(view, ctx, qx, qy, gz, top + 0.1, color, wd);
      beam(view, ctx, qx, qy, top, wx, wy, top, color, wd - 0.4);
      tally('bent');
    }
  }
  // Hanging coasters: A's gallows (a column beside the cars, an arm over to the rail);
  // the chairlift: A's lattice tower on every other tile.
  function gallows(view, ctx, type, def, n, x, y, elz, d, col) {
    const t = def.tiles[n], p = supportSample(def, n), e = (d + 1) & 3, rot = view.rot;
    if (p.uz < 0.3) return;
    if (type.cable && ((x + y) & 1)) return;
    const f = p.f - t.f - 0.5, r = p.r - t.r, wx = x + 0.5 + f * DX[d] + r * DX[e], wy = y + 0.5 + f * DY[d] + r * DY[e];
    const rx = wx + (p.uf * DX[d] + p.ur * DX[e]) * HANG_UP / TM, ry = wy + (p.uf * DY[d] + p.ur * DY[e]) * HANG_UP / TM;
    const rz = elz - t.zb + p.z + p.uz * HANG_UP / ZM, top = rz + 0.75 / ZM;
    const els = M.elementsAt(x, y);
    for (let q = 0; q < els.length; q++) if (els[q].z < elz && els[q].top > M.minZ(x, y)) return;
    let sx = p.rf * DX[d] + p.rr * DX[e], sy = p.rf * DY[d] + p.rr * DY[e];
    const sl = Math.sqrt(sx * sx + sy * sy) || 1;
    sx /= sl; sy /= sl;
    if (I.u(sx, sy, rot) + I.v(sx, sy, rot) > 0) { sx = -sx; sy = -sy; }
    const out = 1.35 / TM, px = rx + sx * out, py = ry + sy * out, gz = ground(px, py, Math.floor(px), Math.floor(py));
    if (rz - gz < 2.4 / ZM) return;
    const color = col[2];
    if (type.cable) {
      // four legs leaning in, cross braces every 2 m, the arm and the sheave the rope runs on
      const s = 0.09, dk = X.shade(color, 0.8);
      for (const [a, b] of [[-s, -s], [s, -s], [s, s], [-s, s]]) beam(view, ctx, px + a, py + b, gz, px + a * 0.5, py + b * 0.5, top, color, 1.1);
      for (let z = gz, k = 0; z + 0.6 < top; z += 2 / ZM, k++) {
        const z1 = Math.min(top, z + 2 / ZM), k0 = 1 - (z - gz) / (top - gz) * 0.5, k1 = 1 - (z1 - gz) / (top - gz) * 0.5;
        segW(view, ctx, px + s * k0, py - s * k0, z, px + s * k1, py + s * k1, z1, dk, 0.8);
        segW(view, ctx, px - s * k0, py + s * k0, z, px + s * k1, py + s * k1, z1, dk, 0.8);
      }
      beam(view, ctx, px, py, top, rx, ry, top, color, 2);
      const hx = view.lx(rx, ry), hy = view.ly(rx, ry, rz + 0.1 / ZM);
      ctx.fillStyle = '#2a2a2e'; ctx.beginPath(); ctx.ellipse(hx, hy, 2.6, 1.6, 0, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#8a8a90'; ctx.beginPath(); ctx.ellipse(hx, hy - 0.4, 1.2, 0.7, 0, 0, 6.3); ctx.fill();
      tally('gallows');
      return;
    }
    column(view, ctx, px, py, gz, top + 0.2, color, 3.6);
    beam(view, ctx, px, py, top, rx, ry, top, X.shade(color, 0.92), 3);
    beam(view, ctx, rx, ry, top, rx, ry, rz + 0.45 / ZM, X.shade(color, 0.85), 2.4);
    tally('gallows');
  }
  function supports(view, ctx, type, def, n, x, y, elz, d, col) {
    if (type.hang) { gallows(view, ctx, type, def, n, x, y, elz, d, col); return; }
    if (def.screw) G.skins.resolve('track.supports', 'screw')(view, ctx, def, n, x, y, elz, d, col, false);
    const t = def.tiles[n], p = supportSample(def, n), e = (d + 1) & 3;
    const f = p.f - t.f - 0.5, r = p.r - t.r, wx = x + 0.5 + f * DX[d] + r * DX[e], wy = y + 0.5 + f * DY[d] + r * DY[e];
    const zt = elz - t.zb + p.z, wz = M.waterZ(x, y);
    let gz = M.surfaceZ(Math.min(M.W - 0.01, Math.max(0, wx)), Math.min(M.H - 0.01, Math.max(0, wy)));
    if (wz > gz) gz = wz;
    if (def.special === 'hloop') {
      const hi = upperSample(def, n);
      if (hi) straddle(view, ctx, type, hi, wx + (hi.f - p.f) * DX[d] + (hi.r - p.r) * DX[e], wy + (hi.f - p.f) * DY[d] + (hi.r - p.r) * DY[e], elz - t.zb + hi.z, x, y, d, col);
    }
    if (zt - gz < 0.7 || p.uz < 0.3) return;
    const els = M.elementsAt(x, y);
    let over = false;
    for (let q = 0; q < els.length; q++) {
      if (!(els[q].z < elz && els[q].top > M.minZ(x, y))) continue;
      if (els[q].t !== 'track') return;
      over = true;
    }
    if (over) { straddle(view, ctx, type, p, wx, wy, zt, x, y, d, col); return; }
    const fam = type.family, c2 = col[2];
    if (def.special === 'station' && zt - gz >= 1) {
      for (let side = -1; side <= 1; side += 2) {
        const px = wx + side * DX[e] * 0.42, py = wy + side * DY[e] * 0.42;
        column(view, ctx, px, py, Math.max(ground(px, py, x, y), wz), zt + 0.2, '#b4b0a6', 2.6);
      }
    }
    const ox = (p.rf * DX[d] + p.rr * DX[e]) * 0.2, oy = (p.rf * DY[d] + p.rr * DY[e]) * 0.2;
    if (fam === 'wood' || type.trestle) { trestle(view, ctx, wx, wy, gz, zt - 0.3, ox, oy, c2, true); return; }
    if (fam === 'rail') { trestle(view, ctx, wx, wy, gz, zt - 0.3, ox * 0.8, oy * 0.8, c2, false); return; }
    if (fam === 'mono') {
      // A's pylon: a wide pale column with a T head under the beam
      const pc = X.mix(c2, '#c8c4bc', 0.5);
      column(view, ctx, wx, wy, gz, zt - 0.7, pc, 5.4);
      beam(view, ctx, wx - ox * 0.9, wy - oy * 0.9, zt - 0.55, wx + ox * 0.9, wy + oy * 0.9, zt - 0.55, pc, 4);
      return;
    }
    const thin = fam === 'road' || type.wide || fam === 'flume';
    const wd = thin ? 2.4 : 3.8 + Math.min(2, (zt - gz) * ZM * 0.04);
    // (a steel column ends under the spine, its crossbar below it, as A's attach 0.8 m under the rails)
    const top = thin ? zt - 0.3 : zt - 0.9;
    if (top - gz < 0.3) return;
    column(view, ctx, wx, wy, gz, top, c2, wd, !thin);
    if (!thin) beam(view, ctx, wx - ox * 0.6, wy - oy * 0.6, top - 0.05, wx + ox * 0.6, wy + oy * 0.6, top - 0.05, X.shade(c2, 0.9), 2.4);
  }

  // ---------------------------------------------------- supports as sprites
  // A tile's supports are vectors (a steel column is 5 to 7 canvas calls, a
  // timber trestle 20 to 40), drawn every frame, and they change only with
  // the track, the land and what stands under them: at 5x throttle they were
  // 2.4 ms of a profiled busy frame at zoom 1 and 4.5 ms at zoom 0.25. In a
  // view's own frames (not picks, ghosts or the see-through supports) each
  // tile's supports are a sprite of their own, keyed by the piece tile, the
  // view rotation and the scale: the same drawing rasterised once on whole
  // device pixels (its origin on a multiple of 16 L-px), so it differs from
  // the direct drawing only by the rounding of antialiased edges. A change
  // of the map near the tile (not one of looks only: litter, a full bin)
  // makes it again.
  const SUP = new Map();
  let supVer = 0, supUid = 0, tver = null;
  /** false: supports drawn directly every frame (for comparisons). */
  CL.supportSprites = true;
  G.events.on('mapChanged', (e) => {
    if (e && e.look) return;
    if (!tver || tver.length !== M.W * M.H || !e || (e.x1 - e.x0 + 5) * (e.y1 - e.y0 + 5) > 4096) { supVer++; return; }
    // (a support reads the land up to a tile and a half away: gallows, bents)
    const x0 = Math.max(0, e.x0 - 2), y0 = Math.max(0, e.y0 - 2), x1 = Math.min(M.W - 1, e.x1 + 2), y1 = Math.min(M.H - 1, e.y1 + 2);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tver[y * M.W + x]++;
  });
  const supReset = () => { supVer++; SUP.clear(); tver = null; };
  G.events.on('mapReset', supReset);
  G.events.on('skinChanged', supReset);
  // the box of a drawing: a context that only measures
  const BB = {
    x0: 0, x1: 0, y0: 0, y1: 0, lineWidth: 1, fillStyle: '', strokeStyle: '', lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1,
    reset() { this.x0 = this.y0 = 1e9; this.x1 = this.y1 = -1e9; this.lineWidth = 1; },
    pt(x, y, m) { if (x - m < this.x0) this.x0 = x - m; if (x + m > this.x1) this.x1 = x + m; if (y - m < this.y0) this.y0 = y - m; if (y + m > this.y1) this.y1 = y + m; },
    fillRect(x, y, w, h) { this.pt(x, y, 1); this.pt(x + w, y + h, 1); },
    moveTo(x, y) { this.pt(x, y, this.lineWidth + 1); },
    lineTo(x, y) { this.pt(x, y, this.lineWidth + 1); },
    ellipse(x, y, rx, ry) { const r = Math.max(rx, ry) + this.lineWidth + 1; this.pt(x, y, r); },
    arc(x, y, r) { this.pt(x, y, r + this.lineWidth + 1); },
    rect(x, y, w, h) { this.pt(x, y, this.lineWidth + 1); this.pt(x + w, y + h, this.lineWidth + 1); },
    beginPath() {}, closePath() {}, fill() {}, stroke() {}, save() {}, restore() {}, setLineDash() {},
  };
  function supportsCached(view, ctx, type, def, n, x, y, elz, d, col) {
    if (!CL.supportSprites || ctx.globalAlpha !== 1 || !G.sprites || !M.W) { supports(view, ctx, type, def, n, x, y, elz, d, col); return; }
    const pick = ctx !== view.ctx;
    if (!tver || tver.length !== M.W * M.H) {
      if (pick) { supports(view, ctx, type, def, n, x, y, elz, d, col); return; }
      tver = new Uint32Array(M.W * M.H); supVer++;
    }
    if (!pick && SUP.size > 30000) SUP.clear();
    const key = (((n & 255) * 1024 + x) * 1024 + y) * 4096 + (Math.round(elz * 4) & 4095), tv = tver[y * M.W + x];
    let e = SUP.get(key);
    const hit = e && e.def === def && e.x === x && e.y === y && e.z === elz && e.n === n && e.d === d && e.c === col[2] && e.type === type && e.ver === supVer && e.tv === tv;
    if (pick) {
      const r = hit && e.r[view.rot];
      if (r) {
        if (r.empty) return;
        if (r.k === view.k && r.spr && r.spr.img) { view.blit(ctx, r.spr, r.ax, r.ay); return; }
      }
      supports(view, ctx, type, def, n, x, y, elz, d, col);
      return;
    }
    if (!hit) {
      e = { def, x, y, z: elz, n, d, c: col[2], col, type, ver: supVer, tv, r: [null, null, null, null] };
      SUP.set(key, e);
    }
    const rot = view.rot;
    let r = e.r[rot];
    if (!r) {
      // the drawing's box, measured (and counted) once
      BB.reset();
      const rec = {};
      TAL.rec = rec;
      try { supports(view, BB, type, def, n, x, y, elz, d, col); } catch (err) { r = null; TAL.rec = null; supports(view, ctx, type, def, n, x, y, elz, d, col); return; } finally { TAL.rec = null; }
      r = e.r[rot] = { empty: BB.x0 > BB.x1, ax: 0, ay: 0, w: 0, h: 0, key: '', tal: rec, k: -1, spr: null, pv: null };
      if (!r.empty) {
        // (on a multiple of 16 L-px: whole device px at every zoom and at DPR 1.25)
        r.ax = Math.floor(BB.x0 / 16) * 16; r.ay = Math.floor(BB.y0 / 16) * 16;
        r.w = Math.ceil(BB.x1 - r.ax); r.h = Math.ceil(BB.y1 - r.ay);
        r.key = 'tsup:' + (++supUid) + ':' + rot;
        r.pv = Object.create(view); r.pv.rot = rot;
      }
      return r.empty ? undefined : blitSupports(view, ctx, e, r, false);
    }
    for (const k in r.tal) tally(k, r.tal[k]);
    if (!r.empty) blitSupports(view, ctx, e, r);
  }
  function blitSupports(view, ctx, e, r) {
    if (r.k !== view.k) {
      r.k = view.k;
      const ax = r.ax, ay = r.ay, pv = r.pv;
      r.spr = view.sprite(r.key, () => ({
        w: r.w, h: r.h, ax: 0, ay: 0,
        draw(c) {
          TAL.mute = true;
          c.translate(-ax, -ay);
          try { supports(pv, c, e.type, e.def, e.n, e.x, e.y, e.z, e.d, e.col); } finally { TAL.mute = false; }
        },
      }));
    }
    view.blit(ctx, r.spr, r.ax, r.ay);
  }

  // ----------------------------------------------------------------- cars
  // Adapted from Lift Hill Tycoon (MIT), src/16_vehicles.js:1660-1700
  // (polyL: per-face light and a dark outline at full detail) and
  // :1745-1775 (riders): the part lists of the flat car shapes (the format
  // above the car shapes in 46-track.ui.js) drawn in A's manner.
  const B = { tsx: 0, tsy: 0, rsx: 0, rsy: 0, usx: 0, usy: 0, lx: 0, ly: 0, st: 1, sr: 1, su: 1, ft: 1, fr: 1, fu: 1,
    tu: 0, tv: 0, tz: 0, uu: 0, uv: 0, uz: 0, ru: 0, rv: 0, rz: 0, vt: 0, vr: 0, vu: 0, color: '', trim: '', ol: false, view: null };
  function setBasis(rot, lx, ly, d) {
    const tx = d.tx, ty = d.ty, tz = d.tz, ux = d.ux, uy = d.uy, uz = d.uz;
    const rx = uy * tz - uz * ty, ry = uz * tx - ux * tz, rz = ux * ty - uy * tx;
    const tu = I.u(tx, ty, rot), tv = I.v(tx, ty, rot), uu = I.u(ux, uy, rot), uv = I.v(ux, uy, rot), ru = I.u(rx, ry, rot), rv = I.v(rx, ry, rot);
    B.lx = lx; B.ly = ly;
    B.tu = tu; B.tv = tv; B.tz = tz; B.uu = uu; B.uv = uv; B.uz = uz; B.ru = ru; B.rv = rv; B.rz = rz;
    B.tsx = (tu - tv) * 8; B.tsy = (tu + tv) * 4 - tz * 10;
    B.usx = (uu - uv) * 8; B.usy = (uu + uv) * 4 - uz * 10;
    B.rsx = (ru - rv) * 8; B.rsy = (ru + rv) * 4 - rz * 10;
    B.vt = (tu + tv) * 0.615 + tz * 0.492; B.vu = (uu + uv) * 0.615 + uz * 0.492; B.vr = (ru + rv) * 0.615 + rz * 0.492;
    B.st = B.vt > 0 ? 1 : -1; B.su = B.vu > 0 ? 1 : -1; B.sr = B.vr > 0 ? 1 : -1;
    B.ft = litF(tu * B.st, tv * B.st, tz * B.st); B.fu = litF(uu * B.su, uv * B.su, uz * B.su); B.fr = litF(ru * B.sr, rv * B.sr, rz * B.sr);
    B.color = d.color; B.trim = d.trim || d.color;
  }
  function tint(col, f) {
    if (typeof col === 'number') return X.shade(B.color, col * f);
    return X.shade(col === 'T' ? B.trim : col, f);
  }
  const SX = (a, b, c) => B.lx + a * B.tsx + b * B.rsx + c * B.usx, SY = (a, b, c) => B.ly + a * B.tsy + b * B.rsy + c * B.usy;
  function fillOl(ctx, color) {
    ctx.fillStyle = color; ctx.fill();
    if (B.ol && color.charCodeAt(0) === 35) { ctx.strokeStyle = X.shade(color, 0.45); ctx.stroke(); }
  }
  function cquad(ctx, a0, b0, c0, a1, b1, c1, a2, b2, c2, a3, b3, c3, color) {
    const lx = B.lx, ly = B.ly, tsx = B.tsx, tsy = B.tsy, rsx = B.rsx, rsy = B.rsy, usx = B.usx, usy = B.usy;
    ctx.beginPath();
    ctx.moveTo(lx + a0 * tsx + b0 * rsx + c0 * usx, ly + a0 * tsy + b0 * rsy + c0 * usy);
    ctx.lineTo(lx + a1 * tsx + b1 * rsx + c1 * usx, ly + a1 * tsy + b1 * rsy + c1 * usy);
    ctx.lineTo(lx + a2 * tsx + b2 * rsx + c2 * usx, ly + a2 * tsy + b2 * rsy + c2 * usy);
    ctx.lineTo(lx + a3 * tsx + b3 * rsx + c3 * usx, ly + a3 * tsy + b3 * rsy + c3 * usy);
    ctx.closePath();
    fillOl(ctx, color);
  }
  function cseg(ctx, a0, b0, c0, a1, b1, c1, color, w) {
    ctx.beginPath(); ctx.moveTo(SX(a0, b0, c0), SY(a0, b0, c0)); ctx.lineTo(SX(a1, b1, c1), SY(a1, b1, c1));
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
  }
  function cbox(ctx, a0, a1, b0, b1, c0, c1, col) {
    const a = B.st > 0 ? a1 : a0, b = B.sr > 0 ? b1 : b0, c = B.su > 0 ? c1 : c0;
    cquad(ctx, a0, b0, c, a1, b0, c, a1, b1, c, a0, b1, c, tint(col, B.fu));
    cquad(ctx, a0, b, c0, a1, b, c0, a1, b, c1, a0, b, c1, tint(col, B.fr));
    cquad(ctx, a, b0, c0, a, b1, c0, a, b1, c1, a, b0, c1, tint(col, B.ft));
  }
  function prism(ctx, pts, e0, e1, col, cap, along) {
    const n = pts.length >> 1, px = B.lx, py = B.ly;
    const mx = along ? B.tsx : B.rsx, my = along ? B.tsy : B.rsy, ex = along ? B.rsx : B.tsx, ey = along ? B.rsy : B.tsy;
    const vm = along ? B.vt : B.vr, mu = along ? B.tu : B.ru, mv = along ? B.tv : B.rv, mz = along ? B.tz : B.rz;
    const usx = B.usx, usy = B.usy, vu = B.vu, uu = B.uu, uv = B.uv, uz = B.uz;
    const e0x = e0 * ex, e0y = e0 * ey, e1x = e1 * ex, e1y = e1 * ey;
    for (let k = 0; k < n; k++) {
      const j = k + 1 === n ? 0 : k + 1, m0 = pts[2 * k], c0 = pts[2 * k + 1], m1 = pts[2 * j], c1 = pts[2 * j + 1], dm = m1 - m0, dc = c1 - c0;
      if (dc * vm - dm * vu <= 0) continue;
      const len = Math.sqrt(dm * dm + dc * dc) || 1, f = litF((dc * mu - dm * uu) / len, (dc * mv - dm * uv) / len, (dc * mz - dm * uz) / len);
      ctx.beginPath();
      ctx.moveTo(px + m0 * mx + e0x + c0 * usx, py + m0 * my + e0y + c0 * usy);
      ctx.lineTo(px + m1 * mx + e0x + c1 * usx, py + m1 * my + e0y + c1 * usy);
      ctx.lineTo(px + m1 * mx + e1x + c1 * usx, py + m1 * my + e1y + c1 * usy);
      ctx.lineTo(px + m0 * mx + e1x + c0 * usx, py + m0 * my + e1y + c0 * usy);
      ctx.closePath();
      fillOl(ctx, tint(col, f));
    }
    const e = (along ? B.sr : B.st) > 0 ? e1 : e0, eex = e * ex, eey = e * ey;
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const x = px + pts[2 * k] * mx + eex + pts[2 * k + 1] * usx, y = py + pts[2 * k] * my + eey + pts[2 * k + 1] * usy;
      if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
    fillOl(ctx, tint(cap === undefined ? col : cap, along ? B.fr : B.ft));
  }
  const WC = [], WS = [], WH_OL = X.shade('#2a2a2e', 0.45);
  for (let k = 0; k < 8; k++) { WC.push(Math.cos(k * Math.PI / 4)); WS.push(Math.sin(k * Math.PI / 4)); }
  function wheel(ctx, a, b, c, r) {
    const bx = B.lx + a * B.tsx + b * B.rsx + c * B.usx, by = B.ly + a * B.tsy + b * B.rsy + c * B.usy;
    const rtx = r * B.tsx, rty = r * B.tsy, rux = r * B.usx, ruy = r * B.usy;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const x = bx + rtx * WC[k] + rux * WS[k], y = by + rty * WC[k] + ruy * WS[k];
      if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#2a2a2e'; ctx.fill();
    if (B.ol) { ctx.strokeStyle = WH_OL; ctx.stroke(); }
    if (r > 0.21) { ctx.beginPath(); ctx.arc(bx, by, 1.1, 0, 6.3); ctx.fillStyle = '#9aa0aa'; ctx.fill(); }
  }
  const DN = 16, DC = [], DS = [];
  for (let k = 0; k < DN; k++) { DC.push(Math.cos(k * 2 * Math.PI / DN)); DS.push(Math.sin(k * 2 * Math.PI / DN)); }
  function ring(ctx, r, c) {
    ctx.beginPath();
    for (let k = 0; k < DN; k++) { const x = SX(DC[k] * r, DS[k] * r, c), y = SY(DC[k] * r, DS[k] * r, c); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.closePath();
  }
  function disc(ctx, r, c0, c1, col, floor, inner) {
    ring(ctx, r + 0.14, c0); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
    ctx.lineWidth = 0.5;
    for (let k = 0; k < DN; k++) {
      const j = k + 1 === DN ? 0 : k + 1, na = (DC[k] + DC[j]) * 0.5, nb = (DS[k] + DS[j]) * 0.5;
      if (na * B.vt + nb * B.vr <= 0) continue;
      const dck = DC[k] * r, dsk = DS[k] * r, dcj = DC[j] * r, dsj = DS[j] * r;
      ctx.beginPath();
      ctx.moveTo(SX(dck, dsk, c0), SY(dck, dsk, c0)); ctx.lineTo(SX(dcj, dsj, c0), SY(dcj, dsj, c0));
      ctx.lineTo(SX(dcj, dsj, c1), SY(dcj, dsj, c1)); ctx.lineTo(SX(dck, dsk, c1), SY(dck, dsk, c1));
      ctx.closePath();
      const cc = tint(col, litF(na * B.tu + nb * B.ru, na * B.tv + nb * B.rv, na * B.tz + nb * B.rz));
      ctx.fillStyle = ctx.strokeStyle = cc; ctx.fill(); ctx.stroke();
    }
    if (B.ol) ctx.lineWidth = 0.6;
    if (B.su <= 0) return;
    ring(ctx, r, c1); fillOl(ctx, tint(col, B.fu));
    ring(ctx, r * inner, c1 - 0.12); ctx.fillStyle = tint(floor, B.fu); ctx.fill();
  }
  // a rider: the guest's shirt, skin and hair, outlined; arms up on a drop
  const LEGS = '#3b3f52', OUT = '#1c1a20';
  function rider(ctx, d, id, a, b, sz, kind) {
    const RG = G.rides.gfx, x0 = B.lx + a * B.tsx + b * B.rsx, y0 = B.ly + a * B.tsy + b * B.rsy, c1 = sz + 0.55;
    if (kind === 's') { cseg(ctx, a, b - 0.08, sz - 0.72, a, b - 0.08, sz + 0.04, LEGS, 1.7); cseg(ctx, a, b + 0.08, sz - 0.72, a, b + 0.08, sz + 0.04, LEGS, 1.7); }
    else if (kind === 'v') { cseg(ctx, a + 0.02, b - 0.09, sz + 0.02, a + 0.2, b - 0.09, sz - 0.6, LEGS, 1.7); cseg(ctx, a + 0.02, b + 0.09, sz + 0.02, a + 0.2, b + 0.09, sz - 0.6, LEGS, 1.7); }
    ctx.beginPath(); ctx.moveTo(x0 + sz * B.usx, y0 + sz * B.usy); ctx.lineTo(x0 + c1 * B.usx, y0 + c1 * B.usy);
    if (B.ol) { ctx.strokeStyle = OUT; ctx.lineWidth = 5.4; ctx.stroke(); }
    ctx.strokeStyle = RG.shirt(id); ctx.lineWidth = 4.2; ctx.stroke();
    const hd = RG.head(id), skin = hd[0], top = hd[1], hx = x0 + (c1 + 0.22) * B.usx, hy = y0 + (c1 + 0.22) * B.usy;
    const up = d.down && (G.util.hash(id | 0, 5, 3) & 3);
    // A's rider bust (src/05_sprites.js makeRider, G.classic.riderHead): the guest's head and
    // shoulders as a pixel sprite, facing the camera when the car comes towards it; a kart
    // driver keeps the helmet below
    const RH = G.classic.riderHead;
    if (kind !== 'k' && RH && B.ol && B.usy < -1) {
      const RS = G.classic.riderSprite, v = B.view;
      // (in a view's own canvas: the bust from the sprite atlas, on whole device pixels as the stamp's
      // nearest-pixel copy lands)
      if (RS && v && ctx === v.ctx) { v.blit(ctx, RS(v, RG.riderLook(id), up, B.vt > 0 ? 1 : 0), x0 + c1 * B.usx, y0 + c1 * B.usy + 1.5); return; }
      const spr = RH(RG.riderLook(id), up, B.vt > 0 ? 1 : 0);
      ctx.save(); ctx.translate(x0 + c1 * B.usx, y0 + c1 * B.usy + 1.5); spr.draw(ctx); ctx.restore();
      return;
    }
    if (up) {
      cseg(ctx, a, b - 0.17, sz + 0.48, a + 0.06, b - 0.3, sz + 1, skin, 1.3);
      cseg(ctx, a, b + 0.17, sz + 0.48, a + 0.06, b + 0.3, sz + 1, skin, 1.3);
    }
    ctx.beginPath(); ctx.arc(hx, hy, 2.5, 0, 6.3);
    ctx.fillStyle = kind === 'k' ? B.color : skin; ctx.fill();
    if (B.ol) { ctx.strokeStyle = OUT; ctx.lineWidth = 0.7; ctx.stroke(); }
    if (kind === 'k') { ctx.beginPath(); ctx.arc(hx + 0.12 * B.tsx, hy + 0.12 * B.tsy, 1.3, 0, 6.3); ctx.fillStyle = '#2d3340'; ctx.fill(); return; }
    ctx.beginPath(); ctx.arc(hx + 0.12 * B.usx, hy + 0.12 * B.usy, 2.5, Math.PI, 6.3); ctx.fillStyle = top; ctx.fill();
  }
  function harness(ctx, a, b, sz) {
    ctx.strokeStyle = '#2d303a'; ctx.lineWidth = 1.4;
    for (let s = -1; s <= 1; s += 2) {
      const bb = b + s * 0.16;
      ctx.beginPath();
      ctx.moveTo(SX(a - 0.12, bb, sz + 0.7), SY(a - 0.12, bb, sz + 0.7));
      ctx.lineTo(SX(a + 0.2, bb, sz + 0.62), SY(a + 0.2, bb, sz + 0.62));
      ctx.lineTo(SX(a + 0.24, bb, sz + 0.18), SY(a + 0.24, bb, sz + 0.18));
      ctx.stroke();
    }
  }
  const METAL = '#b8bcc4', DK = '#3a3d4a';
  function row(ctx, d, p) {
    const a = p[2], bs = p[3], k0 = p[4], sz = p[5], bar = p[6], n = bs.length, behind = B.st < 0;
    const hn = bar === 'h' || bar === 's' || bar === 'v';
    let any = false;
    if (hn && behind) {
      for (let k = 0; k < n; k++) if (d.ids[d.i0 + k0 + k] !== undefined && k0 + k < d.seats) { any = true; break; }
    }
    if (bar === 'l' && behind) cseg(ctx, a + 0.3, bs[0] - 0.24, sz + 0.42, a + 0.3, bs[n - 1] + 0.24, sz + 0.42, METAL, 1.3);
    if (bar === 'k' && behind) cseg(ctx, a + 0.42, -0.14, sz + 0.3, a + 0.42, 0.14, sz + 0.3, DK, 1.3);
    for (let i = 0; i < n; i++) {
      const k = B.sr > 0 ? i : n - 1 - i, id = d.ids[d.i0 + k0 + k], b = bs[k];
      if (hn && behind && any) harness(ctx, a, b, sz);
      if (id !== undefined && k0 + k < d.seats) rider(ctx, d, id, a, b, sz, bar);
      if (hn && !behind) harness(ctx, a, b, sz);
    }
    if (bar === 'l' && !behind) cseg(ctx, a + 0.3, bs[0] - 0.24, sz + 0.42, a + 0.3, bs[n - 1] + 0.24, sz + 0.42, METAL, 1.3);
    if (bar === 'k' && !behind) cseg(ctx, a + 0.42, -0.14, sz + 0.3, a + 0.42, 0.14, sz + 0.3, DK, 1.3);
    if (B.ol) ctx.lineWidth = 0.6;
  }
  function lodRiders(ctx, d, sp) {
    for (let k = 0; k < sp.length && k < d.seats; k++) {
      const id = d.ids[d.i0 + k];
      if (id !== undefined) cseg(ctx, sp[k][0], sp[k][1], sp[k][2], sp[k][0], sp[k][1], sp[k][2] + 0.55, G.rides.gfx.shirt(id), 4.2);
    }
  }
  // the stretch of rail a hanging car holds on a piece that turns over, as A's tubes
  function drawRail(ctx, d) {
    const r = d.rail, c0 = d.rc;
    ctx.lineCap = 'round';
    for (let m = 0; m < 3; m++) {
      const o = m * 9, w = m ? 2.72 : 4.3, base = m ? c0 : X.mix(c0, '#000000', 0.18);
      ctx.beginPath();
      ctx.moveTo(SX(r[o], r[o + 1], r[o + 2]), SY(r[o], r[o + 1], r[o + 2]));
      ctx.lineTo(SX(r[o + 3], r[o + 4], r[o + 5]), SY(r[o + 3], r[o + 4], r[o + 5]));
      ctx.lineTo(SX(r[o + 6], r[o + 7], r[o + 8]), SY(r[o + 6], r[o + 7], r[o + 8]));
      ctx.strokeStyle = X.shade(base, 0.82); ctx.lineWidth = w; ctx.stroke();
      ctx.strokeStyle = X.shade(base, 1.28); ctx.lineWidth = w * 0.3; ctx.stroke();
    }
  }
  // the trough wall beside a boat (the trains provider measured it into d.wall), in the classic wall colours
  function drawWall(ctx, d, sh) {
    const w = d.wall, n = d.wallN, stone = sh.wall && sh.wall[0] > 1;
    if (n < 8) return;
    const wc = stone ? '#8c8a84' : d.wallC;
    ctx.beginPath(); ctx.moveTo(w[0], w[1]);
    for (let k = 4; k < n; k += 4) ctx.lineTo(w[k], w[k + 1]);
    for (let k = n - 2; k >= 2; k -= 4) ctx.lineTo(w[k], w[k + 1]);
    ctx.closePath();
    ctx.fillStyle = X.shade(wc, 0.9); ctx.fill();
    ctx.beginPath(); ctx.moveTo(w[2], w[3]);
    for (let k = 6; k < n; k += 4) ctx.lineTo(w[k], w[k + 1]);
    ctx.strokeStyle = stone ? '#9a978f' : X.shade(wc, 1.15); ctx.lineWidth = stone ? 2.2 : 1.4; ctx.stroke();
  }
  function wake(ctx, d) {
    const f = d.wake, a0 = 'rgba(255,255,255,' + (0.3 + 0.5 * f).toFixed(2) + ')';
    cseg(ctx, 1.75, 0, 0.06, 0.75, -0.95, 0.06, a0, 1.3);
    cseg(ctx, 1.75, 0, 0.06, 0.75, 0.95, 0.06, a0, 1.3);
    for (let k = 0; k < 3; k++) {
      const u = (G.render.simTime * 0.05 + k / 3) % 1, a = -1.5 - u * 1.6 * (0.4 + f), b = Math.sin(k * 2.1 + u * 5) * 0.3;
      ctx.beginPath(); ctx.arc(B.lx + a * B.tsx + b * B.rsx, B.ly + a * B.tsy + b * B.rsy, 1.2 + u * 1.8, 0, 6.3);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.6 * f * (1 - u)).toFixed(2) + ')'; ctx.fill();
    }
  }
  function carA(view, ctx, lx, ly, d) {
    setBasis(view.rot, lx, ly, d);
    B.view = view;
    const sh = d.shape;
    B.ol = !d.lod;
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    if (d.lod) {
      const lb = sh.lod, sp = sh.mid.seatPos;
      if (B.su < 0) lodRiders(ctx, d, sp);
      cbox(ctx, lb[0], lb[1], lb[2], lb[3], lb[4], lb[5], 1);
      if (B.su > 0) lodRiders(ctx, d, sp);
      return;
    }
    const v = d.first && sh.first ? sh.first : d.last && sh.last ? sh.last : sh.mid, parts = v.parts;
    const ord = v.ord[(B.st > 0 ? 1 : 0) | (B.sr > 0 ? 2 : 0) | (B.su > 0 ? 4 : 0)];
    if (d.wake > 0) wake(ctx, d);
    ctx.lineWidth = 0.6;
    for (let k = 0; k < ord.length; k++) {
      const o = parts[ord[k]], p = o.p;
      switch (o.t) {
        case 'box': cbox(ctx, p[2], p[3], p[4], p[5], p[6], p[7], p[8]); break;
        case 'pa': prism(ctx, p[2], p[3], p[4], p[5], p[6], 1); break;
        case 'pb': prism(ctx, p[2], p[3], p[4], p[5], p[6], 0); break;
        case 'wh':
          if (o.far) { wheel(ctx, p[2], -B.sr * p[3], p[4], p[5]); if (!p[6]) wheel(ctx, p[2], B.sr * p[3], p[4], p[5]); }
          else wheel(ctx, p[2], B.sr * p[3], p[4], p[5]);
          break;
        case 'tq': if (B.su > 0) cquad(ctx, p[2], p[4], p[6], p[3], p[4], p[6], p[3], p[5], p[6], p[2], p[5], p[6], tint(p[7], B.fu)); break;
        case 'band': { const bb = B.sr * p[6]; cquad(ctx, p[2], bb, p[4], p[3], bb, p[4], p[3], bb, p[5], p[2], bb, p[5], tint(p[7], p[7] === '#2d3340' ? 1 : B.fr)); break; }
        case 'q':
          if (p[4][0] * B.vt + p[4][1] * B.vr + p[4][2] * B.vu > 0) { const q = p[2]; cquad(ctx, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8], q[9], q[10], q[11], p[3]); }
          break;
        case 'ln': cseg(ctx, p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9]); ctx.lineWidth = 0.6; break;
        case 'dot':
          ctx.beginPath(); ctx.arc(SX(p[2], p[3], p[4]), SY(p[2], p[3], p[4]), p[5], 0, 6.3);
          ctx.fillStyle = p[6]; ctx.fill();
          ctx.strokeStyle = OUT; ctx.lineWidth = 0.5; ctx.stroke();
          ctx.lineWidth = 0.6;
          break;
        case 'row': row(ctx, d, p); break;
        case 'disc': disc(ctx, p[2], p[3], p[4], p[5], p[6], p[7]); break;
        case 'heads': {
          const RG = G.rides.gfx, hb = B.sr * p[4], hc = p[3], arr = p[2], h0 = B.sr > 0 ? 1 : 0;
          for (let hi = 0; hi < arr.length; hi++) {
            const hid = d.ids[d.i0 + hi * 2 + h0];
            if (hid === undefined) continue;
            const ha = arr[hi];
            cquad(ctx, ha - 0.24, hb, hc, ha + 0.24, hb, hc, ha + 0.24, hb, hc + 0.2, ha - 0.24, hb, hc + 0.2, RG.shirt(hid));
            ctx.beginPath(); ctx.arc(SX(ha, hb, hc + 0.36), SY(ha, hb, hc + 0.36), 1.9, 0, 6.3);
            ctx.fillStyle = RG.head(hid)[0]; ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
          }
          break;
        }
      }
    }
    if (d.rail && B.vu > -0.6) drawRail(ctx, d);
    if (d.wallN) drawWall(ctx, d, sh);
    if (d.smoke && sh.smoke) {
      const sx = B.lx + sh.smoke[0] * B.tsx + sh.smoke[1] * B.usx, sy = B.ly + sh.smoke[0] * B.tsy + sh.smoke[1] * B.usy;
      for (let k = 0; k < 3; k++) {
        const u = (G.render.simTime * 0.035 + k / 3) % 1;
        ctx.beginPath(); ctx.arc(sx - u * 1.3 * B.tsx, sy - u * 1.3 * B.tsy - u * 15, 1.8 + u * 3.4, 0, 6.3);
        ctx.fillStyle = 'rgba(236,236,240,' + (0.62 * (1 - u)).toFixed(2) + ')'; ctx.fill();
      }
    }
  }

  // ---------------------------------------------------------- registration
  const SKT = CL.skin;
  const fams = {};
  for (const f of FAMILIES) fams[f] = familyPainter;
  G.skins.register('classic', { track: { families: fams, supports: { column: supportsCached } } });
  // Station and car records from the flat tables (filled by 46/49-*.ui.js, which load after this file).
  function sync() {
    const flat = G.skins.get('flat');
    if (!flat) return 0;
    let made = 0;
    const st = (flat.track && flat.track.station) || {}, cars = flat.car || {};
    const ownSt = SKT.track.station, ownCar = SKT.car;
    for (const id in st) {
      const rec = st[id];
      if (!rec || rec.draw || (ownSt[id] && ownSt[id].from === rec)) continue;
      ownSt[id] = Object.assign({}, rec, { from: rec, draw: (c, o) => stationA(c, id, rec, o.vd, o.fl, o.col, o.part) });
      made++;
    }
    for (const id in cars) {
      const rec = cars[id];
      if (!rec || rec.draw || !rec.mid || (ownCar[id] && Object.getPrototypeOf(ownCar[id]) === rec)) continue;
      const c = Object.create(rec);
      c.draw = carA;
      ownCar[id] = c;
      made++;
    }
    if (made) { G.skins.touch(); if (G.sprites && G.skins.id() === 'classic') G.sprites.clear('tks:'); }
    return made;
  }
  G.events.on('ready', sync);
  G.events.on('skinChanged', (id) => { if (id === 'classic') sync(); });

  CL.track = {
    sync, geo, runsOf, off, eachAt, sampleOf, frameOf, nearSide, paint, litF, gp,
    FAMILIES, HANG_UP, painter: familyPainter, station: stationA, supports, car: carA,
  };
})();
