#!/usr/bin/env node
// Flat-fill detector of the classic art skin: finds elements drawn as large
// blocks of one plain colour, which A's late-1990s pixel look never has
// (every surface there carries dithering, edge highlights, per-face shading
// or a material pattern).
//   node tools/classic-flatfill.mjs [--url file:///.../game.html] [--no-ref] [--quiet]
// Environment:
//   FLF_OUT    output directory (default .tmp/flatfill)
//   FLF_T      region threshold in px at zoom 1 (default 64; zoom 2 uses 4x)
//   FLF_TOL    colour tolerance, sum of |dRGB| (default 40, about 13 a
//              channel): neighbours this close count as one colour, so a
//              faint dither (a 1-level checker) or a smooth gradient reads
//              as flat; 0 asks for the exact same RGB
//   FLF_ONLY   comma separated substrings: measure only the entities whose
//              "kind id" contains one (A's reference pieces are always measured
//              when FLF_REF is set, unless --no-ref)
//   FLF_ZOOMS  zooms (default "1,2")
//   FLF_REF    path to A's built game (Lift Hill Tycoon) to score as the
//              reference; unset, no reference is measured
//
// Without --url the dev build is written to <FLF_OUT>/game.html first (the
// tracked index.html is left alone).
//
// Method. Each element is drawn by the real renderer, in the classic skin,
// in all four rotations at each zoom, twice: once with the element and once
// without it (the view before it was placed, or with its render category
// hidden); the pixels that differ are the element's pixels, on whatever is
// around it, so nothing else of the park is counted (a shadow it casts on
// the ground, a uniform darkening of the picture without it, is left out).
// Terrain surfaces are measured over a patch of the surface itself.
// Inside the element's pixels the core pixels are those whose eight
// neighbours are element pixels of nearly the same colour (within FLF_TOL):
// a plain fill keeps its cores, and so do a faint dither and a smooth
// gradient; a visible dither, speckle, grain or 1-px pattern breaks them up
// (A's grass is one base colour with sparse speckles, which a plain
// same-colour region count would call flat). 4-connected regions among the
// cores, grown through neighbours within FLF_TOL of each other, of FLF_T px
// or more (zoom 1; FLF_T * 4 at zoom 2) are flat fills. Scores:
//   share    flat-fill core pixels / element pixels (all four rotations)
//   largest  the largest single region (core px, any rotation)
// A's own art (Lift Hill Tycoon's built game, FLF_REF) is measured the same
// way (flat rides, stalls, scenery, paths and path items, a coaster, people
// sprites) to calibrate FLF_T: typical A art must score low.
//
// Output: <FLF_OUT>/flatfill.json (every element and A's reference pieces,
// with the region sizes, so any threshold can be evaluated again) and
// <FLF_OUT>/index.html, a contact sheet ranked worst first; each row shows
// the four rotations, plain on neutral grey and with the flat fills tinted
// magenta. No assertions: an eyeball and ranking aid (exit 1 only on errors).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A_DEFAULT = null; // no default: pass FLF_REF=/path/to/lift-hill.html
const OUT_DIR = () => path.resolve(ROOT, process.env.FLF_OUT || '.tmp/flatfill');
const T1 = () => Number(process.env.FLF_T || 64);
const TOL1 = () => Number(process.env.FLF_TOL == null ? 40 : process.env.FLF_TOL);

// ------------------------------------------------------------------ CLI
const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const args = process.argv.slice(2);
  const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
  let url = opt('--url');
  if (!url) {
    const out = path.join(OUT_DIR(), 'game.html');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const b = spawnSync(process.execPath, [path.join(ROOT, 'build.mjs'), '--out', out, '--quiet'], { cwd: ROOT, stdio: 'inherit' });
    if (b.status !== 0) process.exit(1);
    url = pathToFileURL(out).href;
  }
  const argv = [path.join(ROOT, 'tools/shot.mjs'), '--size', '1400x1100', '--url', url];
  if (args.includes('--quiet')) argv.push('--quiet');
  argv.push('--pw', 'tools/classic-flatfill.mjs');
  const env = Object.assign({}, process.env);
  if (args.includes('--no-ref')) env.FLF_REF = '-';
  const p = spawnSync(process.execPath, argv, { cwd: ROOT, stdio: 'inherit', env });
  process.exit(p.status === 0 ? 0 : 1);
}

// ------------------------------------------------------------------ page helper (both games)
// __flf.measure(full, base, opts): the element's pixels are those of `full`
// that differ from `base` (sum of |dRGB| >= 24), or, without a base, every
// pixel of opts.rect (or every pixel with alpha when opts.alpha). Returns the
// pixel count, the sizes of the one-colour regions >= 16 px, and the largest
// region; keeps a plain and a tinted crop under opts.cell for __flf.strip.
const HELPER = `(function () {
  var rc = document.createElement('canvas'), rx = rc.getContext('2d', { willReadFrequently: true });
  var F = window.__flf = { cells: {}, store: {} };
  F.grab = function (cv) {
    rc.width = cv.width; rc.height = cv.height; rx.clearRect(0, 0, rc.width, rc.height); rx.drawImage(cv, 0, 0);
    return rx.getImageData(0, 0, rc.width, rc.height);
  };
  function hex(v) { return '#' + [v & 255, (v >>> 8) & 255, (v >>> 16) & 255].map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
  // a shadow cast on the ground: the picture without the element, darker by about one factor in every channel
  function shadow(r, g, bb, r0, g0, b0) {
    if (r > r0 + 3 || g > g0 + 3 || bb > b0 + 3 || r0 + g0 + b0 < 60) return false;
    var fr = (r + 1) / (r0 + 1), fg = (g + 1) / (g0 + 1), fb = (bb + 1) / (b0 + 1), lo = Math.min(fr, fg, fb), hi = Math.max(fr, fg, fb);
    return hi - lo < 0.12 && hi < 0.93 && lo > 0.25;
  }
  F.measure = function (full, base, o) {
    o = o || {};
    var W = full.width, H = full.height, d = full.data, b = base ? base.data : null;
    var r = o.rect || [0, 0, W, H], x0 = Math.max(0, r[0] | 0), y0 = Math.max(0, r[1] | 0), x1 = Math.min(W, r[2] | 0), y1 = Math.min(H, r[3] | 0);
    var mask = new Uint8Array(W * H), elem = mask, n = 0, bx0 = W, by0 = H, bx1 = -1, by1 = -1, px, py, q, i;
    for (py = y0; py < y1; py++) for (px = x0; px < x1; px++) {
      q = py * W + px; i = q * 4;
      if (b) {
        if (Math.abs(d[i] - b[i]) + Math.abs(d[i + 1] - b[i + 1]) + Math.abs(d[i + 2] - b[i + 2]) < 24) continue;
        if (shadow(d[i], d[i + 1], d[i + 2], b[i], b[i + 1], b[i + 2])) continue;
      }
      else if (o.alpha && d[i + 3] < 128) continue;
      mask[q] = 1; n++;
      if (px < bx0) bx0 = px; if (px > bx1) bx1 = px; if (py < by0) by0 = py; if (py > by1) by1 = py;
    }
    var res = { px: n, sizes: [], largest: 0, lcol: null, lfx: 0, lfy: 0, bw: 0, bh: 0 };
    if (!n) return res;
    res.bw = bx1 - bx0 + 1; res.bh = by1 - by0 + 1;
    // opaque colour key (alpha ignored unless the alpha mask is used)
    var key = function (q) { var j = q * 4; return (d[j] | (d[j + 1] << 8) | (d[j + 2] << 16)) >>> 0; };
    // two pixels count as one colour when their channels differ by at most tol in all (sum of |dRGB|)
    var tol = o.tol != null ? o.tol : (F.tol || 0);
    var near = function (p, q) { var i = p * 4, j = q * 4; return Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]) <= tol; };
    // core pixels: the element's pixels whose eight neighbours are element pixels of the same colour
    // (a sparse dither or speckle breaks the cores up, a plain fill keeps them)
    var core = new Uint8Array(W * H), nc = 0;
    for (py = by0 + 1; py < by1; py++) for (px = bx0 + 1; px < bx1; px++) {
      q = py * W + px;
      if (!mask[q]) continue;
      var okc = true;
      for (var dy = -1; dy <= 1 && okc; dy++) for (var dx = -1; dx <= 1; dx++) { var nn = q + dy * W + dx; if (!mask[nn] || !near(nn, q)) { okc = false; break; } }
      if (okc) { core[q] = 1; nc++; }
    }
    mask = core; res.core = nc;
    var lab = new Int32Array(W * H), stack = new Int32Array(nc + 4), regs = [], id = 0, markT = o.markT || 1e9;
    for (py = by0; py <= by1; py++) for (px = bx0; px <= bx1; px++) {
      q = py * W + px;
      if (!mask[q] || lab[q]) continue;
      id++; var c = key(q), sp = 0, cnt = 0, sx = 0, sy = 0;
      stack[sp++] = q; lab[q] = id;
      while (sp) {
        var p = stack[--sp], ppx = p % W, ppy = (p - ppx) / W; cnt++; sx += ppx; sy += ppy;
        if (ppx > bx0) { var nq = p - 1; if (mask[nq] && !lab[nq] && near(nq, p)) { lab[nq] = id; stack[sp++] = nq; } }
        if (ppx < bx1) { nq = p + 1; if (mask[nq] && !lab[nq] && near(nq, p)) { lab[nq] = id; stack[sp++] = nq; } }
        if (ppy > by0) { nq = p - W; if (mask[nq] && !lab[nq] && near(nq, p)) { lab[nq] = id; stack[sp++] = nq; } }
        if (ppy < by1) { nq = p + W; if (mask[nq] && !lab[nq] && near(nq, p)) { lab[nq] = id; stack[sp++] = nq; } }
      }
      regs[id] = cnt;
      if (cnt >= 16) res.sizes.push(cnt);
      if (cnt > res.largest) { res.largest = cnt; res.lcol = hex(c); res.lfx = +((sx / cnt - bx0) / res.bw).toFixed(2); res.lfy = +((sy / cnt - by0) / res.bh).toFixed(2); }
    }
    res.sizes.sort(function (a, b) { return b - a; });
    if (o.cell) {
      var pad = 3, cw = res.bw + 2 * pad, ch = res.bh + 2 * pad;
      var plain = new ImageData(cw, ch), over = new ImageData(cw, ch), pd = plain.data, od = over.data;
      for (py = 0; py < ch; py++) for (px = 0; px < cw; px++) {
        var gx = bx0 - pad + px, gy = by0 - pad + py, t = (py * cw + px) * 4, R = 128, Gg = 128, B = 128, flag = false;
        if (gx >= 0 && gy >= 0 && gx < W && gy < H) {
          q = gy * W + gx;
          if (elem[q]) { i = q * 4; R = d[i]; Gg = d[i + 1]; B = d[i + 2]; flag = lab[q] > 0 && regs[lab[q]] >= markT; }
        }
        pd[t] = R; pd[t + 1] = Gg; pd[t + 2] = B; pd[t + 3] = 255;
        if (flag) { R = R * 0.35 + 255 * 0.65; Gg = Gg * 0.35; B = B * 0.35 + 255 * 0.65; }
        od[t] = R; od[t + 1] = Gg; od[t + 2] = B; od[t + 3] = 255;
      }
      (F.cells[o.cell] || (F.cells[o.cell] = [])).push({ plain: plain, over: over });
    }
    return res;
  };
  // the cells kept under key: one column per rotation, plain above tinted
  F.strip = function (key) {
    var cs = F.cells[key]; delete F.cells[key];
    if (!cs || !cs.length) return null;
    var cw = 0, ch = 0;
    cs.forEach(function (c) { cw = Math.max(cw, c.plain.width); ch = Math.max(ch, c.plain.height); });
    var s = 1; while (cw / s > 320 || ch / s > 280) s++;
    var w = Math.ceil(cw / s), h = Math.ceil(ch / s);
    var cv = document.createElement('canvas'); cv.width = (w + 4) * cs.length; cv.height = (h + 4) * 2;
    var c = cv.getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, cv.width, cv.height); c.imageSmoothingEnabled = false;
    var tmp = document.createElement('canvas'), tc = tmp.getContext('2d');
    cs.forEach(function (cell, k) {
      [cell.plain, cell.over].forEach(function (img, row) {
        tmp.width = img.width; tmp.height = img.height; tc.putImageData(img, 0, 0);
        var dw = Math.round(img.width / s), dh = Math.round(img.height / s);
        c.drawImage(tmp, 0, 0, img.width, img.height, k * (w + 4) + 2 + Math.round((w - dw) / 2), row * (h + 4) + 2 + (h - dh), dw, dh);
      });
    });
    return cv.toDataURL('image/png');
  };
  return 1;
})()`;

// ------------------------------------------------------------------ fused game: views and scenes
const FUSED = `(function () {
  var F = window.__flf;
  F.freeze = function (fn) {
    var P = G.platform, now = P.now, rnd = Math.random, s = 12345;
    P.now = function () { return 1000000; };
    Math.random = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
    try { return fn(); } finally { P.now = now; Math.random = rnd; }
  };
  F.views = [];
  F.setViews = function (zooms, rots) { F.views = []; zooms.forEach(function (k) { rots.forEach(function (r) { F.views.push([k, r]); }); }); return F.views.length; };
  F.prep = {};
  // draw every view centred on (x, y, z) and keep the pictures under tag
  F.capture = function (tag, x, y, z, prep, hide) {
    var R = G.render, v = R.main, o = R.opt.hide, was = {};
    (hide || []).forEach(function (c) { was[c] = o[c]; o[c] = true; });
    try {
      F.store[tag] = F.views.map(function (vw) {
        return F.freeze(function () {
          if (prep && F.prep[prep]) F.prep[prep](vw[1]);
          G.debug.zoom(vw[0]); G.debug.rot(vw[1]); G.debug.cam(x, y, z);
          R.time = 1000000; R.simTime = G.state.clock.tick;
          v.draw();
          return F.grab(v.canvas);
        });
      });
    } finally { (hide || []).forEach(function (c) { o[c] = was[c]; }); }
    return 1;
  };
  // measure entity key: full pictures (tag) against the base pictures (tag or null + rect half size)
  F.compare = function (key, baseTag, fullTag, markT, half) {
    var full = F.store[fullTag], base = baseTag ? F.store[baseTag] : null, out = [];
    full.forEach(function (img, n) {
      var k = F.views[n][0], rect = null;
      if (half) { var cx = img.width / 2, cy = img.height / 2; rect = [cx - half[0] * k, cy - half[1] * k, cx + half[0] * k, cy + half[1] * k]; }
      var r = F.measure(img, base ? base[n] : null, { rect: rect, markT: markT * k * k, cell: key + '|z' + k });
      r.zoom = k; r.rot = F.views[n][1];
      out.push(r);
    });
    return out;
  };
  F.drop = function (tags) { tags.forEach(function (t) { delete F.store[t]; }); return 1; };
  F.fresh = function (size, seed) {
    G.debug.play();
    try { localStorage.removeItem('skyrail.prefs'); G.prefs.load(); } catch (e) {}
    G.newGame({ seed: seed || 11, sandbox: true, generator: G.mapgen.flat, mapSize: size });
    G.debug.unlockAll(); G.debug.speed(0); G.weather.setFixed('fair');
    G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel();
    G.skins.set('classic', { keep: true });
    var h = G.render.opt.hide; h.guest = true; h.staff = true;
    return 1;
  };
  return 1;
})()`;

export default async (page, api) => {
  const OUT = OUT_DIR(), IMG = path.join(OUT, 'img');
  fs.mkdirSync(IMG, { recursive: true });
  const T = T1(), TOL = TOL1(), ZOOMS = (process.env.FLF_ZOOMS || '1,2').split(',').map(Number), ROTS = [0, 1, 2, 3];
  const ONLY = (process.env.FLF_ONLY || '').split(',').filter(Boolean);
  const want = (kind, id) => !ONLY.length || ONLY.some((s) => (kind + ' ' + id).includes(s));
  const REF = process.env.FLF_REF === '-' ? null : (process.env.FLF_REF || A_DEFAULT);
  const say = (m) => console.log('[flatfill] ' + m);
  const t0 = Date.now();
  const records = [];
  let errors = 0;

  // one measured element: per-view results -> record, strips saved
  async function finish(p, source, kind, id, res, surface) {
    const rec = { source, kind, id, surface: surface || null, z: {} };
    for (const k of ZOOMS) {
      const rs = res.filter((r) => r.zoom === k);
      const z = { px: 0, largest: 0, lcol: null, rots: [] };
      for (const r of rs) {
        z.px += r.px;
        if (r.largest > z.largest) { z.largest = r.largest; z.lcol = r.lcol; z.lpos = [r.lfx, r.lfy]; z.lrot = r.rot; }
        z.rots.push({ rot: r.rot, px: r.px, sizes: r.sizes, bw: r.bw, bh: r.bh });
      }
      const url = await p.evaluate((key) => window.__flf.strip(key), source + ':' + kind + ':' + id + '|z' + k);
      if (url) {
        const f = `${source}-${kind}-${id}-z${k}.png`.replace(/[^\w.-]+/g, '_');
        fs.writeFileSync(path.join(IMG, f), Buffer.from(url.split(',')[1], 'base64'));
        z.img = 'img/' + f;
      }
      rec.z[k] = z;
    }
    score(rec, T);
    records.push(rec);
    const z1 = rec.z[ZOOMS[0]];
    if (!z1.px) say(`  ${source} ${kind} ${id}: no pixels`);
    return rec;
  }

  // =============================================================== the fused game, classic skin
  const js = (c) => api.evalJs(c);
  await js(HELPER); await js(FUSED); await js(`__flf.tol = ${TOL}; 1`);
  await js(`__flf.setViews(${JSON.stringify(ZOOMS)}, ${JSON.stringify(ROTS)})`);
  const M = async (key, base, full, half) => js(`__flf.compare(${JSON.stringify(key)}, ${JSON.stringify(base)}, ${JSON.stringify(full)}, ${T}, ${JSON.stringify(half || null)})`);
  const cap = async (tag, x, y, z, prep, hide) => js(`__flf.capture(${JSON.stringify(tag)}, ${x}, ${y}, ${z}, ${JSON.stringify(prep || null)}, ${JSON.stringify(hide || [])})`);
  const drop = async (...tags) => js(`__flf.drop(${JSON.stringify(tags)})`);

  // ---- rides, shops, coasters: each in a park of its own
  const types = await js(`G.rides.types().map(function (t) { return { id: t.id, kind: t.kind }; })`);
  for (const t of types) {
    const kind = t.kind === 'tracked' ? 'coaster' : t.kind === 'shop' || t.kind === 'facility' ? 'shop' : 'ride';
    if (!want(kind, t.id) && !want('hut', t.id + ' huts') && !want('car', t.id + ' cars')) continue;
    const info = await js(`(function () {
      __flf.fresh(64);
      var R = G.rides, T = G.track, M = G.map, t = R.types().filter(function (q) { return q.id === ${JSON.stringify(t.id)}; })[0], r = null;
      var spots = [[24, 24], [30, 30], [18, 18], [36, 20], [20, 36]];
      for (var i = 0; i < spots.length && !(r && r.ok); i++) for (var d = 0; d < 4 && !(r && r.ok); d++) {
        if (t.kind === 'tracked') { var ds = T.designs(t.id); if (!ds.length) return { err: 'no design' }; r = T.placeDesign({ design: ds[0].id, x: spots[i][0], y: spots[i][1], dir: d }, { free: true }); }
        else r = R.build({ type: t.id, x: spots[i][0], y: spots[i][1], dir: d }, { free: true });
      }
      if (!r || !r.ok) return { err: 'not placed: ' + (r && r.err) };
      var ride = R.get(r.id), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, z;
      if (ride.tk) {
        try { G.trains.testRun(ride, 3000); } catch (e) {}
        T.rt(ride).P.forEach(function (p) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
        z = M.surfaceZ(Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2));
        return { id: ride.id, x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2, z: z, tracked: true };
      }
      return { id: ride.id, x: ride.x + ride.w / 2, y: ride.y + ride.h / 2, z: M.surfaceZ(ride.x, ride.y), w: ride.w, h: ride.h, rx: ride.x, ry: ride.y };
    })()`);
    if (info.err) { say(`FAIL ${kind} ${t.id}: ${info.err}`); errors++; continue; }
    await cap('full', info.x, info.y, info.z);
    await cap('base', info.x, info.y, info.z, null, ['ride', 'shop', 'vehicle']);
    await finish(page, 'classic', kind, t.id, await M(`classic:${kind}:${t.id}`, 'base', 'full'));
    if (info.tracked) {
      await cap('nocar', info.x, info.y, info.z, null, ['vehicle']);
      await finish(page, 'classic', 'car', t.id + ' cars', await M(`classic:car:${t.id} cars`, 'nocar', 'full'));
    } else if (kind === 'ride') {
      const huts = await js(`(function () {
        var R = G.rides, ride = R.get(${info.id}), ring = [], i, n = 0;
        for (i = 0; i < ride.w; i++) ring.push([ride.x + i, ride.y - 1]);
        for (i = 0; i < ride.h; i++) ring.push([ride.x + ride.w, ride.y + i], [ride.x - 1, ride.y + i]);
        for (i = 0; i < ride.w; i++) ring.push([ride.x + i, ride.y + ride.h]);
        ['entrance', 'exit'].forEach(function (role) {
          var h = null;
          for (var j = 0; j < ring.length && !(h && h.ok); j++) h = R.placeHut({ id: ride.id, role: role, x: ring[j][0], y: ring[j][1] }, { free: true });
          if (h && h.ok) n++;
        });
        return n;
      })()`);
      if (huts) {
        await cap('huts', info.x, info.y, info.z);
        await finish(page, 'classic', 'hut', t.id + ' huts', await M(`classic:hut:${t.id} huts`, 'full', 'huts'));
      }
    }
    await drop('full', 'base', 'nocar', 'huts');
    say(`${kind} ${t.id}`);
  }

  // ---- the world: one park, each element measured against the view before it was placed
  await js(`(function () {
    __flf.fresh(96, 12);
    var M = G.map, P = G.paths, so = { force: true, ignoreOwnership: true };
    window.__w = { z0: M.surfaceZ(48, 48), so: so, styles: G.content.list('path') };
    __w.foot = __w.styles.find(function (d) { return d.kind === 'path'; }).id;
    __w.queue = __w.styles.find(function (d) { return d.kind === 'queue'; }).id;
    __w.pathAt = function (x, y) { return M.findElement(x, y, function (el) { return el.t === 'path'; }); };
    // a pond for the water and the water scenery
    __w.pond = [64, 2, 16, 12];
    M.batch(function () { for (var y = 2; y < 14; y++) for (var x = 64; x < 80; x++) M.setShape(x, y, __w.z0 - 4, 0, so); });
    // the footpath rows the path items and litter stand on
    __w.iy = 44;
    for (var x = 6; x < 46; x++) { P.place({ x: x, y: __w.iy, style: __w.foot }, { free: true }); P.place({ x: x, y: __w.iy + 2, style: __w.foot }, { free: true }); }
    __flf.prep.peopleNone = function () { G.state.walk.demo.length = 0; };
    return 1;
  })()`);
  // run one placement step between the two captures; step returns {x, y, z} or {err}
  async function step(kind, id, setup, place, opts) {
    if (!want(kind, id)) { if (setup) await js(setup); if (place) await js(`(function () { var r = ${place}; return 1; })()`); return; }
    const o = opts || {};
    if (setup) await js(setup);
    const at = await js(`(${o.at})`);
    if (!o.half) await cap('b', at.x, at.y, at.z, o.prepBase);
    const r = await js(`(function () { try { return ${place}; } catch (e) { return { err: String(e && e.message || e) }; } })()`);
    if (r && r.err) { say(`FAIL ${kind} ${id}: ${r.err}`); errors++; return; }
    await cap('a', at.x, at.y, at.z, o.prepFull);
    await finish(page, 'classic', kind, id, await M(`classic:${kind}:${id}`, o.half ? null : 'b', 'a', o.half), o.surface);
    await drop('a', 'b');
  }
  // surfaces: a 5 x 5 patch each, measured over its middle
  const surfaces = await js(`G.map.surfaceTypes.map(function (d, id) { return d ? { id: id, name: d.name } : null; }).filter(Boolean)`);
  for (const s of surfaces) {
    const x = 6 + s.id * 6, y = 6;
    await step('surface', s.name, null,
      `(function () { for (var dy = 0; dy < 5; dy++) for (var dx = 0; dx < 5; dx++) G.map.setSurface(${x} + dx, ${y} + dy, ${s.id}, __w.so); return 1; })()`,
      { at: `{ x: ${x + 2.5}, y: ${y + 2.5}, z: __w.z0 }`, half: [64, 32] });
  }
  // cliff faces: a raised 3 x 3 block of each edge style
  const edges = await js(`G.map.edgeTypes.map(function (d, id) { return d ? { id: id, name: d.name } : null; }).filter(Boolean)`);
  for (const e of edges) {
    const x = 6 + e.id * 6, y = 14;
    await step('cliff', e.name, null,
      `(function () { G.map.batch(function () { for (var dy = 0; dy < 3; dy++) for (var dx = 0; dx < 3; dx++) { G.map.setShape(${x} + dx, ${y} + dy, __w.z0 + 6, 0, __w.so); G.map.setEdge(${x} + dx, ${y} + dy, ${e.id}, __w.so); } }); return 1; })()`,
      { at: `{ x: ${x + 1.5}, y: ${y + 1.5}, z: __w.z0 + 3 }` });
  }
  await step('water', 'pond', null,
    `(function () { for (var y = 2; y < 14; y++) for (var x = 64; x < 80; x++) G.map.setWater(x, y, __w.z0 - 1, __w.so); return 1; })()`,
    { at: `{ x: 72, y: 8, z: __w.z0 - 1 }` });
  // paths: every style on a 3 x 3 patch and four sloped tiles
  const styles = await js(`__w.styles.map(function (d) { return d.id; })`);
  for (let i = 0; i < styles.length; i++) {
    const x = 6 + (i % 8) * 6, y = 22 + Math.floor(i / 8) * 8;
    await step('path', styles[i], null,
      `(function () { var P = G.paths, M = G.map, st = ${JSON.stringify(styles[i])};
        for (var dy = 0; dy < 3; dy++) for (var dx = 0; dx < 3; dx++) P.place({ x: ${x} + dx, y: ${y} + dy, style: st }, { free: true });
        [3, 6, 12, 9].forEach(function (sl, j) { M.setShape(${x} + j, ${y} + 4, __w.z0, sl, __w.so); P.place({ x: ${x} + j, y: ${y} + 4, style: st }, { free: true }); });
        return 1; })()`,
      { at: `{ x: ${x + 2}, y: ${y + 3}, z: __w.z0 }` });
  }
  // path items, whole and smashed
  const items = await js(`G.content.list('pathItem').map(function (d) { return { id: d.id, atQueue: !!d.atQueue }; })`);
  for (let i = 0; i < items.length; i++) {
    const it = items[i], x = 7 + i * 5;
    const setup = it.atQueue ? `(function () {
      var P = G.paths, iy = __w.iy, rt = G.rides.types().filter(function (t) { return t.kind === 'flat' && (t.w || 1) <= 3 && (t.h || 1) <= 3; })[0];
      [[${x - 1}, iy - 6, ${x}, iy - 1, iy], [${x - 1}, iy + 5, ${x}, iy + 3, iy + 4]].forEach(function (q, n) {
        var r = G.rides.build({ type: rt.id, x: q[0], y: q[1], dir: 0 }, { free: true });
        if (!r || !r.ok) return;
        var ride = G.rides.get(r.id);
        if (n === 0) { for (var qy = ride.y + ride.h + 1; qy < iy; qy++) P.place({ x: ${x}, y: qy, style: __w.queue }, { free: true }); G.rides.placeHut({ id: ride.id, role: 'entrance', x: ${x}, y: ride.y + ride.h }, { free: true }); }
        else { P.place({ x: ${x}, y: iy + 3, style: __w.queue }, { free: true }); G.rides.placeHut({ id: ride.id, role: 'entrance', x: ${x}, y: iy + 4 }, { free: true }); }
      });
      return 1; })()` : null;
    await step('item', it.id, setup,
      `(function () { var r = G.paths.placeItem({ x: ${x}, y: __w.iy, item: ${JSON.stringify(it.id)} }, { free: true }); return r && r.ok ? 1 : { err: 'refused ' + (r && r.err) }; })()`,
      { at: `{ x: ${x + 0.5}, y: __w.iy + 0.5, z: __w.z0 }` });
    await step('item', it.id + ' smashed', null,
      `(function () { var r = G.paths.placeItem({ x: ${x}, y: __w.iy + 2, item: ${JSON.stringify(it.id)} }, { free: true }); if (!r || !r.ok) return { err: 'refused ' + (r && r.err) }; G.paths.breakItem(${x}, __w.iy + 2); return 1; })()`,
      { at: `{ x: ${x + 0.5}, y: __w.iy + 2.5, z: __w.z0 }` });
  }
  await step('litter', 'litter and vomit', null,
    `(function () { for (var n = 0; n < 12; n++) { G.paths.addLitter(38 + (n % 6), __w.iy, __w.z0, 'litter'); G.paths.addLitter(38 + (n % 3), __w.iy + 2, __w.z0, n & 1 ? 'vomit' : 'litter'); } G.render.flushTerrain && G.render.flushTerrain(); return 1; })()`,
    { at: `{ x: 40.5, y: __w.iy + 1.5, z: __w.z0 }` });
  // scenery: every piece (water pieces in the pond)
  const scen = await js(`G.scenery.list().map(function (d) { return { id: d.id, place: d.place, water: d.water === true, w: d.w || 2, d: d.d || 2 }; })`);
  let cx = 52, cy = 22, wq = 0;
  for (const d of scen.filter((q) => q.place !== 'big').concat(scen.filter((q) => q.place === 'big'))) {
    let x, y, w = 1, h = 1, z = '__w.z0';
    if (d.water) { x = 66 + (wq % 6) * 2; y = 4 + Math.floor(wq / 6) * 2; wq++; z = '__w.z0 - 1'; }
    else {
      const span = d.place === 'big' ? Math.max(d.w, d.d) + 2 : 3;
      if (cx + span > 94) { cx = 52; cy += d.place === 'big' ? 7 : 4; }
      x = cx; y = cy; cx += span;
      if (d.place === 'big') { w = d.w; h = d.d; }
    }
    await step('scenery', d.id, null,
      `(function () { var SC = G.scenery, id = ${JSON.stringify(d.id)}, pl = ${JSON.stringify(d.place)};
        var r = SC.place({ id: id, x: ${x}, y: ${y}, q: pl === 'quad' ? 0 : undefined, e: pl === 'wall' ? 2 : undefined, dir: 0 }, { free: true });
        if (!r || !r.ok) return { err: 'refused ' + (r && r.err) };
        if (pl === 'quad') { SC.place({ id: id, x: ${x}, y: ${y}, q: 1, dir: 1 }, { free: true }); SC.place({ id: id, x: ${x}, y: ${y}, q: 2, dir: 2 }, { free: true }); }
        return 1; })()`,
      { at: `{ x: ${x + w / 2}, y: ${y + h / 2}, z: ${z} }` });
  }
  // the people sheets (laid out again for each rotation)
  for (const [sheet, x, y] of [['poses', 14, 62], ['costumes', 34, 62], ['items', 30, 76]]) {
    await js(`__flf.prep['people_${sheet}'] = function (rot) { G.state.walk.demo.length = 0; G.debug.peepSheet('${sheet}', ${x}, ${y}, rot); }; 1`);
    await step('people', sheet, null, `(function () { G.render.opt.hide.guest = false; G.render.opt.hide.staff = false; return 1; })()`,
      { at: `{ x: ${x}, y: ${y}, z: __w.z0 }`, prepBase: 'peopleNone', prepFull: 'people_' + sheet });
    await js(`(function () { G.state.walk.demo.length = 0; G.render.opt.hide.guest = true; G.render.opt.hide.staff = true; return 1; })()`);
  }
  // the park gate, the fence along unowned land, land for sale
  await js(`(function () { for (var gy = 78; gy <= 82; gy++) G.paths.place({ x: 8, y: gy, style: __w.foot }, { free: true }); return 1; })()`);
  await step('park', 'gate', null,
    `(function () { var r = G.paths.placeEntrance({ x: 8, y: 83, dir: 0, style: __w.foot }, { free: true }); return r && r.ok ? 1 : { err: 'refused ' + (r && r.err) }; })()`,
    { at: `{ x: 8.5, y: 83.5, z: __w.z0 }` });
  await step('park', 'fence', null, `(function () { G.map.setOwnershipRect(0, 87, 95, 95, 0); return 1; })()`, { at: `{ x: 20, y: 87, z: __w.z0 }` });
  await step('park', 'for sale', null, `(function () { G.map.setOwnershipRect(31, 87, 60, 89, 3); return 1; })()`, { at: `{ x: 45, y: 88, z: __w.z0 }` });
  say(`classic: ${records.length} elements measured (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

  // =============================================================== A's own art, the same way
  if (REF && fs.existsSync(REF)) {
    const ap = await page.context().newPage();
    ap.on('pageerror', (e) => { errors++; console.log('[A pageerror] ' + e.message); });
    await ap.goto(pathToFileURL(REF).href + '?test=1');
    await ap.waitForFunction(() => window.RCTDebug && window.RCTDebug.ready, null, { timeout: 60000 });
    await ap.evaluate(HELPER); await ap.evaluate(`__flf.tol = ${TOL}; 1`);
    await ap.evaluate(`(function () {
      var F = window.__flf;
      var sc = JSON.parse(JSON.stringify(DATA.scenarios[0]));
      sc.id = 'flatfill'; sc.map = Object.assign({}, sc.map, { style: 'flat', size: 160, seed: 3, hilliness: 0, water: 0, trees: 0 });
      Game.newGame(sc); Game.paused = true; RCTDebug.sandbox = true;
      var N = S.map.N;
      for (var ty = 0; ty < N; ty++) for (var tx = 0; tx < N; tx++) {
        World.els(tx, ty).slice().forEach(function (e) { World.removeEl(tx, ty, e); });
        if (tx > 0 && ty > 0 && tx < N - 1 && ty < N - 1) World.setCorners(tx, ty, [12, 12, 12, 12]);
      }
      World.dirty(0, 0, N - 1, N - 1);
      S.map.own.fill(World.OWN.OWNED);
      try { RCTDebug.finishResearch(true); } catch (e) {}
      RCTDebug.money(1e9);
      F.views = ${JSON.stringify(ZOOMS.flatMap((k) => ROTS.map((r) => [k, r])))};
      F.capture = function (tag, x, y, z) {
        F.store[tag] = F.views.map(function (vw) { Render.t = 0.2; RCTDebug.view(vw[1], vw[0], x, y, z); Render.frame(0); return F.grab(Render.ctx.canvas); });
        return 1;
      };
      F.compare = function (key, b, a, markT) {
        return F.store[a].map(function (img, n) { var k = F.views[n][0], r = F.measure(img, F.store[b][n], { markT: markT * k * k, cell: key + '|z' + k }); r.zoom = k; r.rot = F.views[n][1]; return r; });
      };
      return 1;
    })()`);
    const aj = (c) => ap.evaluate(c);
    async function astep(kind, id, at, place) {
      await aj(`__flf.capture('b', ${at[0]}, ${at[1]}, ${at[2]})`);
      const r = await aj(`(function () { try { return ${place}; } catch (e) { return { err: String(e && e.message || e) }; } })()`);
      if (r && r.err) { say(`A ${kind} ${id}: ${r.err}`); return; }
      await aj(`__flf.capture('a', ${at[0]}, ${at[1]}, ${at[2]})`);
      await finish(ap, 'A', kind, id, await aj(`__flf.compare('A:${kind}:${id}', 'b', 'a', ${T})`));
      await aj(`delete __flf.store.a; delete __flf.store.b; 1`);
    }
    const rides = await aj(`Object.keys(DATA.rides).filter(function (k) { return DATA.rides[k].kind !== 'tracked'; }).map(function (k) { return { id: k, kind: DATA.rides[k].kind, size: DATA.rides[k].size || [1, 1] }; })`);
    let gx = 4, gy = 4;
    for (const r of rides) {
      if (gx + r.size[0] + 3 > 150) { gx = 4; gy += 9; }
      const x = gx, y = gy; gx += r.size[0] + 4;
      await astep(r.kind === 'stall' ? 'shop' : 'ride', r.id, [x + r.size[0] / 2, y + r.size[1] / 2, 12],
        `(function () { var id = RCTDebug.placeRide(${JSON.stringify(r.id)}, ${x}, ${y}, 0, { entrance: false, connect: false }); return id < 0 ? { err: RCTDebug.lastRideError } : 1; })()`);
    }
    const sc = await aj(`Object.keys(DATA.scenery).map(function (k) { var d = DATA.scenery[k]; return { id: k, kind: d.kind, size: d.size || [1, 1] }; })`);
    gx = 4; gy += 10;
    for (const d of sc) {
      if (gx > 150) { gx = 4; gy += 4; }
      const x = gx, y = gy; gx += Math.max(3, d.size[0] + 2);
      await astep('scenery', d.id, [x + 0.5, y + 0.5, 12],
        `(function () { var r = RCTDebug.scenery(${JSON.stringify(d.id)}, ${x}, ${y}, { force: true, free: true, edge: 2 }); return r && r.ok ? 1 : { err: r && r.reason }; })()`);
    }
    gx = 4; gy += 6;
    for (const [id, o] of [['footpath', '{}'], ['queue', '{ queue: true }']]) {
      const x = gx, y = gy; gx += 6;
      await astep('path', id, [x + 1.5, y + 1, 12], `(function () { for (var k = 0; k < 3; k++) RCTDebug.path(${x}, ${y} + k, ${x} + 2, ${y} + k, ${o}); return 1; })()`);
    }
    for (const f of ['bench', 'bin', 'lamp']) {
      const x = gx, y = gy; gx += 3;
      await aj(`RCTDebug.path(${x}, ${y}, ${x}, ${y}, {}); 1`);
      await astep('item', f, [x + 0.5, y + 0.5, 12], `(function () { var r = RCTDebug.pathItem(${x}, ${y}, ${JSON.stringify(f)}); return r && r.ok === false ? { err: r.reason } : 1; })()`);
    }
    // coasters: the design placed once to learn its box, then again 60 tiles further on between the captures
    gy += 6;
    for (const ct of ['wooden_coaster', 'mine_train']) {
      gx = 12;
      const box = await aj(`(function () { var id = RCTDebug.placeRide(${JSON.stringify(ct)}, ${gx}, ${gy}, 0, { entrance: false, connect: false }); if (id < 0) return { err: RCTDebug.lastRideError };
        var r = Rides.get(id), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; r.track.forEach(function (q) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); });
        return { x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2 }; })()`);
      if (box.err) { say(`A coaster ${ct}: ${box.err}`); continue; }
      await astep('coaster', ct, [box.x + 60, box.y, 12],
        `(function () { var id = RCTDebug.placeRide(${JSON.stringify(ct)}, ${gx + 60}, ${gy}, 0, { entrance: false, connect: false }); return id < 0 ? { err: RCTDebug.lastRideError } : 1; })()`);
      gy += 36;
    }
    // people: the sprites straight from A's sprite cache, alpha mask, at zoom 1 and 2
    const ppl = await aj(`(function () {
      var out = [], F = window.__flf, cv = document.createElement('canvas'); cv.width = 160; cv.height = 200;
      var c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
      [['guest', 'walk'], ['guest', 'sit'], ['guest', 'eat'], ['handyman', 'sweep'], ['mechanic', 'fix'], ['security', 'walk']].forEach(function (q) {
        var key = 'A:people:' + q[0] + ' ' + q[1], res = [];
        ${JSON.stringify(ZOOMS)}.forEach(function (k) { [0, 1, 2, 3].forEach(function (d) {
          c.clearRect(0, 0, cv.width, cv.height);
          Sprites.draw(c, Sprites.person({ kind: q[0], pose: q[1], dir: d, frame: 1 }), 80, 160, k);
          var r = F.measure(c.getImageData(0, 0, cv.width, cv.height), null, { alpha: true, markT: ${T} * k * k, cell: key + '|z' + k });
          r.zoom = k; r.rot = d; res.push(r);
        }); });
        out.push({ id: q[0] + ' ' + q[1], res: res });
      });
      return out;
    })()`);
    for (const p of ppl) await finish(ap, 'A', 'people', p.id, p.res);
    await ap.close();
    say(`A: ${records.filter((r) => r.source === 'A').length} reference pieces measured`);
  } else if (REF) say(`A's build not found at ${REF}: no reference scores`);

  // =============================================================== report
  const cls = records.filter((r) => r.source === 'classic'), ref = records.filter((r) => r.source === 'A');
  // A's sprite art (trees, shrubs, scenery, paths, path items, people: A's 05_sprites
  // and its path painter) is the reference; A's ride art (flat rides, stalls,
  // coasters: A's 14_rideart 3D primitives, which the classic rides lift) is
  // reported apart, since it carries large plain fills of its own.
  const SPRITE = new Set(['scenery', 'path', 'item', 'people']);
  const cal = {};
  for (const t of [16, 32, 48, 64, 96, 128, 256]) {
    const sh = (rs) => rs.map((r) => shareAt(r, ZOOMS[0], t)).sort((a, b) => a - b);
    const q = (a, f) => a.length ? +a[Math.min(a.length - 1, Math.floor(f * a.length))].toFixed(3) : null;
    const st = (rs) => { const a = sh(rs); return { n: a.length, median: q(a, 0.5), p75: q(a, 0.75), p90: q(a, 0.9), max: q(a, 1) }; };
    cal[t] = { A: st(ref.filter((r) => SPRITE.has(r.kind))), Arides: st(ref.filter((r) => !SPRITE.has(r.kind))), classic: st(cls) };
  }
  const rank = (rs) => rs.slice().sort((a, b) => b.score - a.score);
  const json = { threshold: T, tol: TOL, zooms: ZOOMS, calibration: cal, classic: rank(cls), A: rank(ref), errors };
  fs.writeFileSync(path.join(OUT, 'flatfill.json'), JSON.stringify(json, null, 1));
  fs.writeFileSync(path.join(OUT, 'index.html'), sheet(json));
  if (cal[T]) say(`threshold ${T} px at zoom 1; share of A's sprite art: median ${cal[T].A.median}, p90 ${cal[T].A.p90}, max ${cal[T].A.max}; A's ride art: median ${cal[T].Arides.median}`);
  for (const r of rank(cls).slice(0, 40)) say(`  ${(r.share * 100).toFixed(1).padStart(5)} %  ${String(r.largest).padStart(5)} px  ${r.kind} ${r.id}`);
  say(`-> ${path.relative(api.root, path.join(OUT, 'index.html'))} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  if (errors) throw new Error('classic-flatfill: ' + errors + ' error(s)');
};

/** Flat share of a record at zoom k for threshold t (zoom 1 px; zoom k uses t * k * k). */
function shareAt(rec, k, t) {
  const z = rec.z[k];
  if (!z || !z.px) return 0;
  const tk = t * k * k;
  let f = 0;
  for (const r of z.rots) for (const s of r.sizes) if (s >= tk) f += s;
  return f / z.px;
}
function score(rec, t) {
  const ks = Object.keys(rec.z).map(Number).sort((a, b) => a - b);
  rec.share = +shareAt(rec, ks[0], t).toFixed(4);
  rec.share2 = ks[1] ? +shareAt(rec, ks[1], t).toFixed(4) : null;
  rec.largest = rec.z[ks[0]].largest;
  rec.largest2 = ks[1] ? rec.z[ks[1]].largest : null;
  rec.px = rec.z[ks[0]].px;
  // ranking: the zoom 1 share, the closer zoom breaking ties
  rec.score = rec.share + 0.25 * (rec.share2 || 0);
}

function sheet(j) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const row = (r, n) => {
    const z1 = r.z[j.zooms[0]], z2 = r.z[j.zooms[1]];
    const pos = z1.lpos ? ` at ${Math.round(z1.lpos[0] * 100)} %, ${Math.round(z1.lpos[1] * 100)} % of the box (r${z1.lrot})` : '';
    return `<tr class="${r.share >= 0.15 ? 'bad' : r.share >= 0.05 ? 'warn' : ''}"><td>${n + 1}</td><td><b>${esc(r.kind)}</b><br>${esc(r.id)}</td>
      <td>${(r.share * 100).toFixed(1)} %<br><small>z2 ${r.share2 == null ? '-' : (r.share2 * 100).toFixed(1) + ' %'}</small></td>
      <td>${r.largest} px <span class="sw" style="background:${z1.lcol || 'transparent'}"></span><br><small>${esc(pos)}<br>z2 ${r.largest2 == null ? '-' : r.largest2 + ' px'}; ${r.px} px</small></td>
      <td>${z1.img ? `<img src="${z1.img}">` : ''}</td><td>${z2 && z2.img ? `<a href="${z2.img}">z2</a>` : ''}</td></tr>`;
  };
  const st = (v) => `<td>${v.median}</td><td>${v.p90}</td><td>${v.max}</td>`;
  const cal = Object.entries(j.calibration).map(([t, v]) => `<tr${+t === j.threshold ? ' class="sel"' : ''}><td>${t}</td>${st(v.A)}${st(v.Arides)}${st(v.classic)}</tr>`).join('');
  return `<!doctype html><meta charset="utf-8"><title>Classic flat fills</title>
<style>body{font:13px system-ui,sans-serif;margin:16px;background:#f4f1ea;color:#222}table{border-collapse:collapse}td,th{border-bottom:1px solid #ccc;padding:4px 8px;vertical-align:top;text-align:left}
tr.bad td:nth-child(3){color:#b00;font-weight:bold}tr.warn td:nth-child(3){color:#a60}tr.sel{background:#ffe9a8}img{image-rendering:pixelated;max-width:1300px}.sw{display:inline-block;width:12px;height:12px;border:1px solid #000;vertical-align:middle}
h2{margin-top:28px}small{color:#555}</style>
<h1>Classic flat fills</h1>
<p>Share = pixels in near one-colour 4-connected regions (neighbours within ${j.tol} of sum |dRGB|) of at least ${j.threshold} px (zoom 1; zoom 2: ${j.threshold * 4} px) over the element's pixels, all four rotations. Largest = the largest such region. Each picture: the four rotations, plain on grey above, flat fills tinted magenta below.</p>
<h2>Threshold calibration (share at zoom 1)</h2>
<p>Reference: A's sprite art (scenery, trees, paths, path items, people). A's ride art (flat rides, stalls, coaster) is listed apart: it is drawn from flat-shaded 3D primitives with large plain fills, and the classic rides lift it.</p>
<table><tr><th>T px</th><th>A sprites median</th><th>p90</th><th>max</th><th>A rides median</th><th>p90</th><th>max</th><th>classic median</th><th>p90</th><th>max</th></tr>${cal}</table>
<h2>Classic skin, worst first (${j.classic.length})</h2>
<table><tr><th>#</th><th>element</th><th>share</th><th>largest</th><th>z1</th><th></th></tr>${j.classic.map(row).join('')}</table>
<h2>A's own art, worst first (${j.A.length})</h2>
<table><tr><th>#</th><th>element</th><th>share</th><th>largest</th><th>z1</th><th></th></tr>${j.A.map(row).join('')}</table>`;
}
