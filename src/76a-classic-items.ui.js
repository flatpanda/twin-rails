// 76a-classic-items.ui.js -- path furniture, litter and cuttings of the
// Classic art skin. UI LAYER. Stage 5 carry-over of the classic paths
// (docs/fusion/PLAN.md 4.3, docs/fusion-ports.md `a-path-items`).
//
// Table 'path' of skin 'classic', the rest of the flat builders' contract
// of 32-paths.ui.js (76a-classic-paths.ui.js has the tiles and railings):
//   item(item, vs, state)   bench, bin, lamp, signpost, queue-time board,
//                           no-entry post and line at view side vs of the
//                           tile; state 1 a full bin, 2 smashed
//   litter(n, vomit, v)     n pairs of dropped pieces and `vomit` pools,
//                           placed by the same hash as the flat art
//   earth                   cutting wall colours by edge id (A's faces)
//   pillar(ctx, el, ...)    the post under a raised path
// Bench, bin and lamp are A's painters; the signpost, the queue-time board
// (its panel where the flat drawer writes the wait), the no-entry marks and
// the litter kinds A lacked are drawn in A's manner. Pictures are A's 2x
// Buf raster, outlined, wrapped as sprite specs (C.specOf).
// Builders are pure; nothing here touches the sim.
(function () {
  'use strict';
  const G = globalThis.G, C = G.classic;
  if (!C || !G.skins || !C.Iso) return;
  const { Buf, ramp, sh, rng, hn, pk, pkc, Iso, snapOutline } = C;
  const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const BW = 200, BH = 200, AX = 100, AY = 150;
  const rotN = (nx, ny, r) => { for (let k = 0; k < r; k++) { const t = nx; nx = -ny; ny = t; } return [nx, ny]; };
  /** view side vs -> the A turn whose local +x points out of the tile there */
  function turnOf(vs) { for (let r = 0; r < 4; r++) { const q = rotN(1, 0, r); if (q[0] === G.DX[vs] && q[1] === G.DY[vs]) return r; } return 0; }
  /** an Iso over b whose local origin is the tile point (x, y) (view tiles) */
  const isoAt = (b, x, y, rot) => Iso(b, AX + (x - y) * 64, AY + (x + y) * 32, rot);
  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:2165-2171 (boxes)
  function boxes(I, list) {
    const depth = (bx) => { const [x, y] = rotN((bx[0] + bx[3]) / 2, (bx[1] + bx[4]) / 2, I.rot); return x + y + (bx[2] + bx[5]) * 0.01; };
    list.sort((a, c) => depth(a) - depth(c));
    for (const bx of list) I.box(bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], bx[6], bx[7]);
  }
  function blob(b, cx, cy, rx, ry, R, bias) {
    b.ell(cx, cy, rx, ry, (x, y, dx, dy, d) => sh(R, c01(0.5 + 0.45 * (-0.55 * dx - 0.6 * dy + 0.58 * Math.sqrt(Math.max(0, 1 - d))) + (bias || 0)), x, y));
  }
  const JUNK = ['#f4f4f4', '#e83a3a', '#f0d040', '#8a6a3a', '#4a8ae0'];

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:2172-2250 (FURN, FURN_FX)
  const FURN = {
    bench(b, x, y, r, broken) {
      const I = isoAt(b, x, y, r);
      const Wd = ramp(broken ? '#8a7258' : '#b07a42'), K = ramp('#3a3c44');
      const plank = (px, py, face) => sh(Wd, c01((face === 't' ? 0.74 : face === 'l' ? 0.55 : 0.34) + ((py & 3) === 0 && face === 't' ? -0.18 : 0)), px, py);
      const L = [];
      for (const s of [-1, 1]) L.push([-0.07, s * 0.15 - 0.02, 0, -0.04, s * 0.15 + 0.02, 0.55, K], [0.04, s * 0.15 - 0.02, 0, 0.07, s * 0.15 + 0.02, 1.2, K]);
      if (!broken) {
        L.push([-0.08, -0.19, 0.5, 0.06, 0.19, 0.62, Wd, { tex: plank }]);
        L.push([0.05, -0.19, 0.7, 0.08, 0.19, 0.88, Wd], [0.05, -0.19, 0.96, 0.08, 0.19, 1.14, Wd]);
        for (const s of [-1, 1]) L.push([-0.07, s * 0.17 - 0.02, 0.62, 0.06, s * 0.17 + 0.02, 0.85, K]);
      } else {
        L.push([-0.08, -0.19, 0.5, 0.06, -0.02, 0.62, Wd, { tex: plank }]);
        L.push([-0.08, 0.04, 0.0, 0.06, 0.2, 0.12, Wd, { tex: plank }]);
        L.push([0.05, -0.19, 0.7, 0.08, 0.05, 0.88, Wd]);
      }
      boxes(I, L);
      if (broken) {
        const p = I.P(0, 0.0, 0.56);
        b.line(p[0] - 4, p[1] - 2, p[0] + 3, p[1] + 3, Wd[2]);
        const q = I.P(0.065, 0.07, 1.0);
        b.poly([[q[0], q[1]], [q[0] + 6, q[1] - 6], [q[0] + 3, q[1] + 4]], Wd[4]);
      }
    },
    bin(b, x, y, r, broken, full) {
      const I = isoAt(b, x, y, 0);
      const Gr = ramp(broken ? '#5a7a5a' : '#3f8a4e'), K = ramp('#3a3c44');
      if (broken) {
        const p0 = I.P(-0.08, 0.02, 0.18), p1 = I.P(0.12, -0.02, 0.18);
        b.tline(p0[0], p0[1], p1[0], p1[1], 17, (px, py) => sh(Gr, c01(0.62 - ((py - p0[1]) + 8) / 20 + ((px >> 2) & 1) * 0.08), px, py));
        b.ell(p1[0], p1[1], 5, 8.5, (px, py, dx) => sh(K, c01(0.15 + 0.1 * dx), px, py));
        const rnd = rng(7);
        for (let i = 0; i < 9; i++) b.rect(p1[0] + 4 + rnd() * 22, p1[1] - 4 + rnd() * 12, 3, 2, pkc(JUNK[i % JUNK.length]));
        return;
      }
      I.cyl(0, 0, 0, 1.0, 0.085, Gr, { tex: (px, py, t, v) => sh(Gr, c01(v + ((((px + 1) >> 1) & 1) ? 0.07 : -0.07)), px, py), top: (px, py) => sh(K, 0.2, px, py) });
      I.cyl(0, 0, 0.92, 1.02, 0.095, K, { top: (px, py, dx, dy) => (dx * dx + dy * dy < 0.55 ? sh(K, 0.12, px, py) : sh(K, c01(0.6 - 0.2 * dx), px, py)) });
      if (full) {
        const [cx, cy] = I.P(0, 0, 1.02), rnd = rng(3);
        for (let i = 0; i < 14; i++) {
          const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd());
          b.rect(cx + Math.cos(a) * rr * 9 - 1, cy - 3 + Math.sin(a) * rr * 4 - (1 - rr) * 5 - 1, 3, 3, pkc(JUNK[i % JUNK.length]));
        }
      }
    },
    lamp(b, x, y, r, broken) {
      const I = isoAt(b, x, y, 0), K = ramp('#34363e');
      I.cyl(0, 0, 0, 0.25, 0.05, K, { r1: 0.035 });
      if (broken) {
        const p0 = I.P(0, 0, 0.2), p1 = I.P(0.05, 0.1, 2.2);
        b.tline(p0[0], p0[1], p0[0] + 1, p0[1] - 16, 3, K[4]);
        b.tline(p0[0] + 1, p0[1] - 16, p1[0], p1[1], 3, K[3]);
        blob(b, p1[0], p1[1] - 3, 5, 5, ramp('#5a5a50'), -0.1);
        b.px(p1[0] - 2, p1[1] - 5, pkc('#e0e8ec')); b.px(p1[0] + 2, p1[1] - 2, pkc('#e0e8ec'));
        return;
      }
      // (A's lamp at the fused lamp's height: the flat lamp stands 4.3 zu to its globe)
      I.cyl(0, 0, 0.25, 4.1, 0.02, K);
      I.cyl(0, 0, 4.05, 4.15, 0.045, K);
      I.ball(0, 0, 4.5, 0.07, ramp('#fff0a8'), { bias: 0.3 });
      I.cyl(0, 0, 4.8, 4.92, 0.06, K, { r1: 0.02 });
    },
    // (new, in A's manner) a post with three pointing boards
    sign(b, x, y, r, broken, full, vs) {
      const I = isoAt(b, x, y, 0), Po = ramp('#e8dcc0'), K = ramp('#3a3c44');
      I.cyl(0, 0, 0, 0.4, 0.045, K);
      I.cyl(0, 0, 0.4, broken ? 2.3 : 4.1, 0.026, Po);
      const ux = G.DX[vs], uy = G.DY[vs], ax = Math.abs(uy), ay = Math.abs(ux);
      const finger = (fx, fy, z, len, col) => {
        const R = ramp(col), tip = 0.07, x1 = fx * len, y1 = fy * len;
        const pts = [[0, 0, z + 0.55], [x1 - fx * tip, y1 - fy * tip, z + 0.55], [x1, y1, z + 0.28], [x1 - fx * tip, y1 - fy * tip, z], [0, 0, z]].map((q) => I.P(q[0], q[1], q[2]));
        b.poly(pts, R[fx + fy > 0 ? 5 : 4]);
        const a = I.P(fx * 0.05, fy * 0.05, z + 0.28), c = I.P(x1 - fx * 0.1, y1 - fy * 0.1, z + 0.28);
        b.line(a[0], a[1], c[0], c[1], R[7]);
      };
      if (broken) { const p = I.P(0.05, 0.05, 0.05); b.tline(p[0], p[1], p[0] + 24, p[1] + 6, 6, ramp('#4a78ea')[4]); return; }
      finger(ax, ay, 3.35, 0.3, '#4a78ea');
      finger(-ax, -ay, 2.65, 0.27, '#e8483f');
      finger(-ux, -uy, 1.95, 0.24, '#3f8a4e');
      I.ball(0, 0, 4.2, 0.045, ramp('#f0c83a'));
    },
    // the queue-time board: its panel lies where the flat drawer writes the wait
    board(b, x, y, r, broken) {
      const I = isoAt(b, x, y, 0), [bx, by] = I.P(0, 0, 0), K = ramp('#4a4f5c');
      b.rect(bx - 18, by - (broken ? 30 : 48), 4, broken ? 30 : 48, (px) => K[px === bx - 18 ? 5 : 3]);
      b.rect(bx + 14, by - 48, 4, 48, (px) => K[px === bx + 14 ? 5 : 3]);
      // the panel: a dot-matrix grid of dark cells (lit L-px on a darker ground); smashed, dented and scuffed
      const P = ramp('#2a2d3a');
      if (broken) { b.tline(bx - 18, by - 10, bx + 22, by - 28, 22, (px, py) => { const h = hn(px >> 1, py >> 1, 3); return P[h < 0.2 ? 3 : h > 0.88 ? 7 : h > 0.7 ? 6 : 5]; }); return; }
      b.rect(bx - 24, by - 58, 48, 30, (px, py) => P[((px - bx) >> 1) & 1 && ((py - by) >> 1) & 1 ? 6 : 4]);
      b.rect(bx - 24, by - 58, 48, 2, pkc('#f0c83a')); b.rect(bx - 24, by - 30, 48, 2, pkc('#f0c83a'));
      b.rect(bx - 24, by - 58, 2, 30, pkc('#f0c83a')); b.rect(bx + 22, by - 58, 2, 30, pkc('#f0c83a'));
      b.rect(bx - 26, by - 64, 52, 6, (px, py) => ramp('#d8402a')[py === by - 64 ? 6 : 4]);
    },
    noentry(b, x, y, r, broken) {
      const I = isoAt(b, x, y, 0), K = ramp('#5b6070');
      I.cyl(0, 0, 0, 0.35, 0.04, K);
      I.cyl(0, 0, 0.35, broken ? 1.5 : 2.9, 0.022, ramp('#c5cbd3'));
      const [cx, cy] = I.P(0, 0, broken ? 1.3 : 3.3), ox = broken ? 8 : 0;
      b.ell(cx + ox, cy, 12, broken ? 7 : 12, (px, py, dx, dy) => sh(ramp(broken ? '#a8645f' : '#d8302a'), c01(0.6 - 0.2 * dx - 0.2 * dy), px, py));
      b.rect(cx + ox - 7, cy - 2, 15, 5, pkc('#fbfaf5'));
    },
    'noentry.line'(b, x, y, r, broken, full, vs) {
      const I = isoAt(b, 0, 0, 0), ux = G.DX[vs], uy = G.DY[vs], ax = Math.abs(uy), ay = Math.abs(ux);
      const ex = ux * 0.47, ey = uy * 0.47, h = 0.4, R = ramp(broken ? '#b9aaa2' : '#d8302a');
      const pts = [[ex - ax * h, ey - ay * h], [ex + ax * h, ey + ay * h], [ex + ax * h - ux * 0.06, ey + ay * h - uy * 0.06], [ex - ax * h - ux * 0.06, ey - ay * h - uy * 0.06]].map((q) => I.P(q[0], q[1], 0.03));
      b.poly(pts, (px, py) => R[((px >> 2) + (py >> 2)) & 1 ? 5 : 6]);
    },
  };
  // where the flat art puts each item on the tile (32-paths.ui.js itemSpec)
  const AT = { bench: [0.36, 0], bin: [0.38, 0], sign: [0.39, 0], board: [0.36, 0], noentry: [0.43, 0.4], 'noentry.line': [0, 0], lamp: [0.39, 0] };
  const items = new Map();
  function item(kind, vs, state) {
    const key = kind + ':' + vs + ':' + state;
    let s = items.get(key);
    if (s) return s;
    const f = FURN[kind] || FURN.lamp, at = AT[kind] || AT.lamp, ux = G.DX[vs], uy = G.DY[vs];
    const x = ux * at[0] + Math.abs(uy) * at[1], y = uy * at[0] + Math.abs(ux) * at[1];
    const b = new Buf(BW, BH);
    f(b, x, y, turnOf(vs), state === 2, state === 1, vs);
    snapOutline(b, 2);
    if (kind === 'lamp' && state !== 2) {
      const [lx, ly] = isoAt(b, x, y, 0).P(0, 0, 4.5);
      b.ell(lx, ly, 16, 14, (px, py, dx, dy, d) => (b.get(px, py) ? 0 : pk(255, 236, 150, (1 - d) * 80 | 0)));
    }
    s = C.specOf(b, AX, AY);
    items.set(key, s);
    return s;
  }

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:2261-2284 (LITTER), kinds on this game's names
  const LITTER = {
    can(b, ox, oy, v) { const I = Iso(b, ox, oy, v & 3); const p0 = I.P(-0.04, 0, 0.12), p1 = I.P(0.04, 0, 0.12), Cc = ramp(v & 1 ? '#3a7ae0' : '#e03a3a');
      b.tline(p0[0], p0[1], p1[0], p1[1], 5, (x, y) => sh(Cc, c01(0.7 - (y - p0[1] + 2) / 6), x, y)); b.ell(p1[0], p1[1], 2, 2.6, pkc('#c8ccd4')); },
    cup(b, ox, oy, v) { const I = Iso(b, ox, oy, v & 3); const p0 = I.P(-0.05, 0, 0.14), p1 = I.P(0.05, 0, 0.1), Cc = ramp('#f2f0ea');
      b.tline(p0[0], p0[1], p1[0], p1[1], 6, (x, y) => ((x + y) % 5 === 0 ? pkc('#e03a3a') : sh(Cc, c01(0.7 - (y - p0[1] + 3) / 8), x, y))); b.ell(p0[0], p0[1], 3, 3.5, sh(Cc, 0.35, 0, 0)); },
    wrapper(b, ox, oy, v) { const rnd = rng(11 + v), Cc = ramp(v & 1 ? '#f0e0a0' : '#f4f2ee');
      for (let i = 0; i < 6; i++) blob(b, ox + (rnd() - 0.5) * 8, oy - 2 + (rnd() - 0.5) * 4, 2 + rnd() * 2, 1.5 + rnd(), Cc, (rnd() - 0.5) * 0.4); },
    box(b, ox, oy, v) { const I = Iso(b, ox, oy, v & 3); I.box(-0.045, -0.035, 0, 0.045, 0.035, 0.35, ramp(v & 1 ? '#f6c93a' : '#d83a2a'), { top: 7 }); const p = I.P(0.045, 0, 0.2); b.rect(p[0] - 1, p[1] - 2, 3, 3, pkc('#f4f4f4')); },
    bag(b, ox, oy, v) { const I = Iso(b, ox, oy, v & 3); I.box(-0.05, -0.03, 0, 0.05, 0.03, 0.4, ramp('#c89a5a'));
      const p = I.P(-0.05, -0.03, 0.4), q = I.P(0.05, -0.03, 0.4); for (let x = p[0]; x < q[0]; x += 2) b.px(x, p[1] + (x - p[0]) / 2 - 1 - ((x >> 1) & 1), pkc('#c89a5a')); },
    vomit(b, ox, oy, v) {
      const rnd = rng(31 + v), Gr = ramp(v & 1 ? '#a8b840' : '#98c040');
      b.ell(ox, oy - 1, 10 + (v & 1) * 2, 4.5, (x, y, dx, dy, d) => (d > 0.6 && hn(x >> 1, y >> 1, v) < (d - 0.6) * 2.5 ? 0 : sh(Gr, c01(0.45 - 0.2 * dy + (hn(x, y, 3) - 0.5) * 0.3), x, y)));
      for (let i = 0; i < 4; i++) b.rect(ox + (rnd() - 0.5) * 18, oy - 2 + (rnd() - 0.5) * 6, 2, 2, pkc(i & 1 ? '#e8d060' : '#c87a3a'));
    },
  };
  function litter(n, vomit, v) {
    const H = G.util.hash01, kinds = ['can', 'cup', 'wrapper', 'box', 'bag'], b = new Buf(BW, BH);
    const at = (x, y) => [AX + (x - y) * 64, AY + (x + y) * 32];
    for (let k = 0; k < vomit; k++) { const q = at(H(k, 1 + v, 5) * 0.4 - 0.2, H(k, 2 + v, 5) * 0.4 - 0.2); LITTER.vomit(b, q[0], q[1], k + v); }
    const pcs = [];
    for (let k = 0; k < n * 2; k++) pcs.push({ x: H(k, 4 + v * 3, 9) * 0.56 - 0.28, y: H(k, 7 + v * 3, 9) * 0.56 - 0.28, kind: kinds[Math.floor(H(k, 11 + v, 13) * kinds.length) % kinds.length], v: (k + v) & 3 });
    pcs.sort((a, c) => a.x + a.y - c.x - c.y);
    for (const p of pcs) { const q = at(p.x, p.y); LITTER[p.kind](b, q[0], q[1], p.v); }
    snapOutline(b, 1);
    return C.specOf(b, AX, AY);
  }

  // cutting walls in A's face colours (fused edge ids: earth, rock, brick, timber, ice)
  const T = C.terrain, ER = T ? T.EDGE_RGB : null;
  const earth = ER ? [0, 4, 2, 1, 3].map((i) => C.hex(ER[i])) : null;
  // Adapted from Lift Hill Tycoon (MIT), src/10_paths.js:15-33 (support colour): the post under a
  // raised path as A's square post, lit face, shaded face and a dark outline
  const M = G.map;
  function pillar(ctx, el, x, y, sx, sy) {
    const SLAB = 0.25, topZ = el.z + (el.slope < 0 ? 0 : 1) - SLAB;
    let g = M.surfaceZ(x + 0.5, y + 0.5);
    const wz = M.waterZ(x, y);
    if (wz > g) g = wz;
    const hp = (topZ - g) * 8;
    if (hp < 3) return;
    const els = M.elementsAt(x, y);
    for (let i = 0; els && i < els.length; i++) if (els[i].z < el.z && els[i].top > M.minZ(x, y)) return;
    const y0 = sy - (topZ - el.z) * 8;
    ctx.fillStyle = '#2a2622'; ctx.fillRect(sx - 4, y0, 8, hp + 1);
    ctx.fillStyle = '#c4baa8'; ctx.fillRect(sx - 3, y0, 3, hp);
    ctx.fillStyle = '#948a78'; ctx.fillRect(sx, y0, 3, hp);
    ctx.fillStyle = '#2a2622'; ctx.fillRect(sx - 5.5, y0 + hp - 2.5, 11, 3);
    ctx.fillStyle = '#a89e8c'; ctx.fillRect(sx - 4.5, y0 + hp - 2, 9, 2);
  }

  const path = { item, litter, pillar };
  if (earth) path.earth = earth;
  G.skins.register('classic', { path });
  G.events.on('skinChanged', () => items.clear());
  C.items = { FURN, LITTER, item, litter };
})();
