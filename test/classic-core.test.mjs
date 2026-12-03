// classic-core (K-CLASSIC-CORE, docs/fusion/PLAN.md 4.3): the helpers of
// src/74-classic-core.ui.js without a browser. The file is run in its own
// sandbox with a stub G (strings, the swatch list, a skin registry), so
// this checks the ramps, palette, noise, raster helpers, the quantiser,
// the pixelise pipeline on buffers, the sprite-spec wrappers and the skin
// registration. The canvas half (pixelise inside a sprite's draw) is
// tools/ui-classic-core.mjs.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SRC } from './harness.mjs';

const FILE = path.join(SRC, '74-classic-core.ui.js');
const SWATCHES = ['#e8483f', '#f28a2e', '#f6c93a', '#9bd13e', '#3fae5a', '#27b3a7', '#3cc4e8', '#3f7fe0',
  '#5c5fd6', '#9a55d4', '#ef6aa8', '#8a5a3c', '#fbfaf5', '#a7abb3', '#5b6070', '#20222b'];

function load(withSkins) {
  const strings = { en: {}, zh: {} }, registered = [];
  const G = {
    i18n: { add(t) { for (const l of Object.keys(t)) Object.assign(strings[l], t[l]); } },
    gfx: { SWATCHES },
  };
  if (withSkins) G.skins = { register(id, def) { registered.push([id, def]); return def; } };
  const ctx = vm.createContext({ G });
  vm.runInContext('globalThis.G = G;', ctx);
  vm.runInContext(fs.readFileSync(FILE, 'utf8'), ctx, { filename: 'src/74-classic-core.ui.js' });
  return { C: G.classic, strings, registered };
}
const lum = (c) => (c & 255) * 0.3 + ((c >>> 8) & 255) * 0.59 + ((c >>> 16) & 255) * 0.11;

export default async function (G, t) {
  const { C, strings, registered } = load(true);

  // ---- colour: packing, ramps, outline tones
  t.eq(C.pk(1, 2, 3), 0xff030201, 'packed as 0xAABBGGRR');
  t.deepEq(C.unpk(C.pkc('#102030', 128)), [16, 32, 48, 128]);
  t.eq(C.hex([255, 0, 128.4]), '#ff0080');
  const R = C.ramp('#c81e1e');
  t.eq(R.length, 8, 'eight steps');
  t.eq(R[5], C.pkc('#c81e1e'), 'step 5 is the base colour');
  for (let i = 1; i < 8; i++) t.ok(lum(R[i]) > lum(R[i - 1]), 'the ramp gets lighter step by step (' + i + ')');
  t.ok(C.ramp('#c81e1e') === R, 'ramps are cached');
  // hue shift: shadows go cool (more blue than a plain darkening), highlights warm
  const sd = C.unpk(R[1]), base = C.rgb('#c81e1e');
  t.ok(sd[2] / sd[0] > base[2] / base[0], 'the shadow step is bluer than the base');
  const hl = C.tone('#2050c0', 1.3);
  t.ok(hl[0] - 0x20 > hl[2] - 0xc0, 'the highlight lifts red more than blue');
  // near-black bases are lifted so their ramp still shows shading
  const K = C.ramp('#000000');
  t.ok(lum(K[7]) - lum(K[1]) > 40, 'a black ramp still has a visible spread');
  const dk = C.dk(C.pkc('#f0a03c'), 0);
  t.ok(lum(dk) < lum(C.pkc('#f0a03c')) * 0.5, 'the outline tone is dark');
  t.eq(C.dk(C.pkc('#f0a03c'), 0), dk, 'outline tones are cached and stable');

  // ---- palette: A's 32, in A's order
  t.eq(C.PAL.length, 32);
  t.eq(new Set(C.PAL.map((p) => p.id)).size, 32, 'ids are unique');
  t.eq(C.PAL[28].id, 'scarlet'); t.eq(C.pcol('scarlet'), '#f03c3c'); t.eq(C.pcol(2), '#f2f2f2');
  t.eq(C.pcol(99, '#123456'), '#123456', 'an unknown colour falls back');
  t.eq(C.paletteList('a32').length, 32, "'a32' is A's palette alone");
  const cl = C.paletteList('classic');
  t.ok(cl.length > 32 && SWATCHES.every((s) => cl.includes(s)), 'the classic palette adds the recolouring swatches');
  t.deepEq(C.paletteList(['#ff0000']), ['#ff0000'], 'an array is a palette');

  // ---- noise: deterministic, in range, smooth
  t.eq(C.hn(3, 4, 5), C.hn(3, 4, 5));
  t.ne(C.hn(3, 4, 5), C.hn(4, 3, 5));
  let lo = 1, hi = 0;
  for (let i = 0; i < 2000; i++) { const v = C.hn(i, i * 7, 1); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  t.ok(lo >= 0 && hi < 1 && hi - lo > 0.9, 'hash noise covers [0, 1): ' + lo + '..' + hi);
  const r1 = C.rng(42), r2 = C.rng(42);
  for (let i = 0; i < 5; i++) t.eq(r1(), r2(), 'the generator repeats for a seed');
  t.near(C.vnoise(5, 7, 3), C.h2(5, 7, 3), 1e-12, 'value noise passes through the lattice values');
  t.ok(Math.abs(C.vnoise(5.001, 7, 3) - C.vnoise(5, 7, 3)) < 0.01, 'value noise is continuous');
  t.eq(C.sh(R, 0, 0, 0), R[1], 'shade 0 is ramp step 1');
  t.eq(C.sh(R, 1, 1, 1), R[7], 'shade 1 is ramp step 7');

  // ---- raster helpers
  const P = C.pkc('#3fae5a');
  let b = new C.Buf(8, 8);
  b.rect(3, 3, 2, 2, P);
  C.outline(b);
  let ring = 0;
  for (let i = 0; i < 64; i++) if (b.d[i] && b.d[i] !== P) ring++;
  t.eq(ring, 8, 'outline: one pixel on each side of a 2x2 block, corners left out');
  t.eq(b.get(3, 2), C.dk(P, 1), 'the top edge takes the lighter outline tone (lit side)');
  t.eq(b.get(3, 5), C.dk(P, 0), 'the bottom edge takes the dark tone');
  // EPX rounds a diagonal step
  b = new C.Buf(2, 2); b.d[0] = P; b.d[1] = P; b.d[2] = P;
  const e = C.epx(b);
  t.eq(e.w, 4); t.eq(e.h, 4);
  t.eq(e.get(3, 3), 0, 'the empty corner stays empty');
  t.eq(e.get(2, 2), P, 'EPX fills the inner corner of the step');
  const u = C.up2(b);
  t.eq(u.get(2, 2), 0, 'up2 keeps blocks');
  // snapOutline: cells with >= 2 of 4 opaque are filled, a lone sub-pixel goes
  b = new C.Buf(8, 8);
  b.d[2 * 8 + 2] = P; b.d[2 * 8 + 3] = P;          // cell (1,1): 2 of 4
  b.d[6 * 8 + 6] = P;                               // cell (3,3): 1 of 4
  const m = C.snapOutline(b, 2);
  t.eq(m[1 * 4 + 1], 1, 'a half-covered cell is kept');
  t.eq(b.get(2, 3), P, 'and filled');
  t.eq(m[3 * 4 + 3], 0, 'a quarter-covered cell is dropped');
  t.eq(b.get(6, 6), 0, 'and cleared');
  t.eq(b.get(2, 1), C.dk(P, 1), 'the outline is a whole cell above (lit side)');
  t.eq(b.get(3, 0), C.dk(P, 1), 'two px tall');
  t.eq(b.get(2, 4), C.dk(P, 0), 'and below (dark side)');
  // crop keeps the 2x2 grid and moves the anchor
  b = new C.Buf(10, 10); b.px(3, 5, P); b.px(6, 6, P);
  const cr = C.crop(b, 5, 9);
  t.eq(cr.b.w, 6); t.eq(cr.b.h, 4); t.eq(cr.ax, 3); t.eq(cr.ay, 5);
  // Iso draws a box with three ramp tones
  b = new C.Buf(200, 200);
  const I = C.Iso(b, 100, 150, 0), RB = C.ramp('#5a8ce6');
  I.box(-0.3, -0.3, 0, 0.3, 0.3, 2, RB);
  const tones = new Set(Array.from(b.d).filter(Boolean));
  t.ok(tones.has(RB[6]) && tones.has(RB[5]) && tones.has(RB[3]), 'Iso.box paints top, left and right in ramp steps 6, 5, 3');

  // ---- quantiser
  const q = C.quantiser();
  t.ok(C.quantiser('classic') === q, 'quantisers are cached per palette');
  t.eq(q.size, cl.length * 8, 'eight entries per palette colour');
  for (let i = 0; i < q.size; i += 3) {
    const v = q.E[i], l = q.look(v & 255, (v >>> 8) & 255, (v >>> 16) & 255);
    if ((l & 511) !== i && q.E[l & 511] !== v) { t.ok(false, 'entry ' + i + ' maps to itself'); break; }
    if (l >>> 18) { t.ok(false, 'an exact entry needs no dither (' + i + ')'); break; }
  }
  t.ok(true, 'every palette entry maps to itself, undithered');
  const qc = C.quantColor('#7d6a9e');
  t.ok(Array.from(q.E).includes(qc), 'quantColor gives a palette entry');
  // the faces of one colour shaded several ways land on one ramp of A's 32
  // (with the swatches added, near-twin ramps such as A's scarlet and the
  // red swatch may share the faces, which looks the same)
  const qa = C.quantiser('a32');
  const rampOf = (hex) => { const v = C.rgb(hex); return (qa.look(v[0], v[1], v[2]) & 511) >> 3; };
  for (const c of ['#2a6e55', '#2f7f47', '#46a652', '#e8483f', '#3f7fe0']) {
    const set = new Set([0.6, 0.78, 1, 1.15].map((f) => rampOf(C.hex(C.rgb(c).map((x) => x * f)))));
    t.eq(set.size, 1, c + ' shaded four ways stays on one ramp');
  }
  // a colour between two steps dithers: both steps show, nothing else
  const R7 = C.ramp('#1e8c8c'), a = C.unpk(R7[4]), c5 = C.unpk(R7[5]);
  const mid = [0, 1, 2].map((i) => Math.round((a[i] + c5[i]) / 2));
  b = new C.Buf(4, 4);
  b.d.fill(C.pk(mid[0], mid[1], mid[2]));
  C.quantise(b, 'a32', true);
  const got = new Set(b.d);
  t.ok(got.size === 2, 'a half-way colour dithers between two entries: ' + [...got].map((v) => v.toString(16)));
  b.d.fill(C.pk(mid[0], mid[1], mid[2]));
  C.quantise(b, 'a32', false);
  t.eq(new Set(b.d).size, 1, 'without dither one entry');
  b = new C.Buf(1, 1); b.d[0] = C.pk(200, 30, 30, 100);
  C.quantise(b);
  t.eq(b.d[0] >>> 24, 100, 'quantise keeps alpha');

  // ---- alpha snap and the pixelise pipeline
  b = new C.Buf(5, 1);
  b.d.set([C.pk(10, 10, 10, 200), C.pk(10, 10, 10, 60), 0, C.pk(10, 10, 10, 90), C.pk(10, 10, 10, 10)]);
  C.snapAlpha(b);
  t.eq(b.d[0] >>> 24, 255, '>= 128 becomes opaque');
  t.eq(b.d[1], 0, 'a weak pixel next to an opaque one is fringe and goes');
  t.eq(b.d[3] >>> 24, 63, 'a lone translucent pixel keeps a quarter-step alpha (90 -> 63)');
  t.eq(b.d[4], 0, 'a nearly clear one goes');
  // a 2x drawing of an anti-aliased disc
  const N = 40;
  b = new C.Buf(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.hypot(x + 0.5 - 20.3, y + 0.5 - 19.7) - 12;
    const al = Math.max(0, Math.min(1, 0.5 - d));
    if (al > 0) b.d[y * N + x] = C.pk(70 + x, 150 - y, 90, Math.round(al * 255));
  }
  C.pixeliseBuf(b, C.POST, 2);
  const pal = new Set();
  for (const v of q.E) { pal.add(v); pal.add(C.dk(v, 0)); pal.add(C.dk(v, 1)); }
  let off = 0, alpha = 0, split = 0;
  for (const v of b.d) { if (!v) continue; if (v >>> 24 !== 255) alpha++; else if (!pal.has(v)) off++; }
  for (let Y = 0; Y < N / 2; Y++) for (let X = 0; X < N / 2; X++) {
    const i = 2 * Y * N + 2 * X, s = [b.d[i], b.d[i + 1], b.d[i + N], b.d[i + N + 1]].map((v) => (v ? 1 : 0));
    if (s[0] + s[1] + s[2] + s[3] !== 0 && s[0] + s[1] + s[2] + s[3] !== 4) split++;
  }
  t.eq(alpha, 0, 'no half-transparent fringe is left');
  t.eq(off, 0, 'every opaque pixel is a ramp colour or an outline tone');
  t.eq(split, 0, 'the silhouette sits on whole 2x2 cells (the L-px grid)');
  t.ok(b.d.some((v) => pal.has(v) && !q.E.includes(v)), 'an outline was drawn');
  // at 1 px per L-px the single-pixel outline is used
  b = new C.Buf(6, 6); b.rect(2, 2, 2, 2, C.pkc('#f03c3c'));
  C.pixeliseBuf(b, C.POST, 1);
  t.ok(b.get(2, 1) !== 0 && b.get(1, 1) === 0, 'k < 1: a one-pixel outline, no grid snap');

  // ---- sprite-spec wrappers
  let made = 0;
  const raw = { w: 40, h: 30, ax: 20, ay: 25, draw() {} };
  const px = C.pixelise(raw);
  t.eq(px.w, 42); t.eq(px.h, 32); t.eq(px.ax, 21); t.eq(px.ay, 26);
  t.ok(px.pixelised && typeof px.draw === 'function', 'a spec with a draw()');
  const mk = C.pixeliseMake(() => { made++; return raw; });
  t.eq(made, 0, 'pixeliseMake builds nothing until asked');
  t.eq(mk().w, 42); t.eq(made, 1);
  const sa = C.spec({ img: { width: 40, height: 60 }, ax: 20, ay: 50, scale: 0.5 });
  t.eq(sa.w, 20); t.eq(sa.h, 30); t.eq(sa.ax, 10); t.eq(sa.ay, 25);
  t.eq(C.kOf({ getTransform: () => ({ a: 2, b: 0 }) }), 2, 'kOf reads the sprite scale');
  t.eq(C.kOf(null), 1);

  // ---- the classic skin
  t.eq(registered.length, 1, 'the skin registers itself when the registry is there');
  const [id, def] = registered[0];
  t.eq(id, 'classic');
  t.ok(def === C.skin, 'the registry holds G.classic.skin itself (native art goes into its tables)');
  t.eq(def.fallback, 'flat');
  t.ok(strings.en[def.label] && strings.zh[def.label], 'the label is a key in both languages');
  const pp = def.post && def.post.pixelise;
  t.ok(pp && pp.outline === true && pp.ramp === true && pp.palette === 'classic', 'post.pixelise {outline, ramp, palette}');
  t.ok(typeof pp.wrap === 'function' && pp.skip.includes('track'), 'with the wrapper and track art left out');
  for (const k of ['scenery', 'flat', 'shop', 'car']) t.deepEq(def[k], {}, k + ' starts with no native art');
  t.ok(!('terrain' in def) && !('peep' in def), 'terrain and people fall back whole to flat');
  // without the registry (until 72-skins lands) the file still loads
  const bare = load(false);
  t.eq(bare.registered.length, 0);
  t.ok(typeof bare.C.pixelise === 'function', 'the helpers are there without a skin registry');
}
