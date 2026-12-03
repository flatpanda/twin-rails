// skins-classic-rides: the Classic art skin's rides, shops, huts and park
// gate (track K-CL-RIDES, src/77-classic-rides.ui.js), without a canvas.
// Checks that classic answers its own art for every flat ride A had (plus
// the hand-made teacups and swing chairs), every shop and facility and both
// hut builders; that the rest still resolve through the flat fallback; that
// every record draws each layer, at rest and mid-run in all four rotations
// and directions, on a recording context without an error; that the static
// layers do not touch the per-frame state; and that the new words exist in
// both languages.
import { loadArt } from './skins.test.mjs';

// A 2D context that records the number of drawing calls and does nothing.
function recCtx() {
  const n = { calls: 0, text: [] };
  const grad = { addColorStop() {} };
  const target = {
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    createLinearGradient: () => grad,
    measureText: (s) => ({ width: String(s).length * 5 }),
    fillText: (s) => { n.calls++; n.text.push(String(s)); },
  };
  const ctx = new Proxy(target, {
    get(t, k) {
      if (k === '__n') return n;
      if (k in t) return t[k];
      return () => { n.calls++; };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return ctx;
}

export default async function (G0, t) {
  const { G, errors } = loadArt(['74-classic-core.ui.js', '77-classic-rides.ui.js']);
  t.deepEq(errors, [], 'the drawing files, the classic core and the classic rides load');
  const S = G.skins, CR = G.classic.rides;
  t.ok(CR && CR.RIDES && CR.SHOPS, 'G.classic.rides lists the fits');
  S.set('classic');

  const PIXELISED = [];
  const nat = [], fb = [];
  for (const ty of G.rides.types()) {
    if (ty.kind === 'tracked') continue;
    const tab = ty.kind === 'flat' ? 'flat' : 'shop', src = S.source(tab, ty.id);
    (src === 'native' ? nat : fb).push(ty.id);
    if (src !== 'native' && src !== 'fallback') t.ok(false, ty.id + ' resolves (' + src + ')');
  }
  t.deepEq(fb.sort(), PIXELISED.slice().sort(), 'no flat ride or shop keeps the pixelised flat art');
  t.ok(nat.length >= 43, 'classic draws ' + nat.length + ' flat rides and shops itself');
  for (const id of PIXELISED) t.eq(typeof S.resolve('flat', id).finish, 'function', id + ' carries the pixelise finish');
  t.eq(S.source('hut', 'entrance'), 'native', 'classic has its own entrance and exit huts');
  t.eq(S.source('hut', 'parkEntrance'), 'native', 'classic has its own park gate');
  t.eq(S.source('hut', 'foundation'), 'fallback', 'the plinth under raised rides stays the flat one');
  for (const id of Object.keys(CR.RIDES)) t.ok(CR.FLAT[CR.RIDES[id].art], id + ' -> A art ' + CR.RIDES[id].art);
  for (const id of Object.keys(CR.SHOPS)) t.ok(CR.STALLS[CR.SHOPS[id]], id + ' -> stall art ' + CR.SHOPS[id]);
  t.eq(S.resolve('flat', 'carousel').finish, undefined, 'native art is not pixelised');

  // every layer of every record draws, at rest and mid-run, in every rotation and direction
  const RG = G.rides.gfx, bad = [];
  let calls = 0;
  for (const ty of G.rides.types()) {
    if (ty.kind === 'tracked' || PIXELISED.includes(ty.id)) continue;
    const g = RG.get(ty.id);
    for (let dir = 0; dir < 4; dir++) {
      const o = RG.optsFor(null, { type: ty.id, dir, colors: ty.colors, fw: dir & 1 ? ty.h : ty.w, fh: dir & 1 ? ty.w : ty.h });
      for (let rot = 0; rot < 4; rot++) {
        o.rot = rot;
        for (const layer of ['base', 'anim', 'front']) {
          if (!g[layer]) continue;
          const c = recCtx(), p = G.iso.pen(c, rot);
          try {
            if (layer === 'anim') {
              for (const u of [0, 0.3, 0.6, 0.95]) {
                const a = RG.animState(null);
                a.run = u > 0; a.u = u; a.T = Math.round(u * 600); a.total = 600; a.t = 1234 + u * 99; a.n = 8; a.ids = [11, 12, 13, 14, 15, 16, 17, 18]; a.cycles = 3; a.ct = 200; a.mode = null;
                g.anim(p, o, a, false);
                g.anim(p, o, a, true);
              }
            } else g[layer](p, o);
          } catch (e) { bad.push(ty.id + ' ' + layer + ' d' + dir + ' r' + rot + ': ' + e.message); }
          calls += c.__n.calls;
          if (layer === 'base' && c.__n.calls === 0) bad.push(ty.id + ' base draws nothing (d' + dir + ' r' + rot + ')');
        }
      }
    }
  }
  t.deepEq(bad.slice(0, 5), [], 'every layer draws in every rotation and direction (' + calls + ' calls)');

  // huts and the gate: sprite specs that draw
  const hut = S.resolve('hut', 'entrance'), gate = S.resolve('hut', 'parkEntrance'), hbad = [];
  for (const cat of [undefined, 'gentle', 'transport', 'water', 'thrill', 'coaster']) {
    for (let dir = 0; dir < 4; dir++) for (let rot = 0; rot < 4; rot++) for (const role of [0, 1]) {
      const s = hut(role, dir, '#e8483f', '#f6c93a', rot, cat), c = recCtx();
      if (!(s.w > 0 && s.h > 0 && s.ax > 0 && s.ay > 0)) hbad.push('box ' + cat);
      try { s.draw(c); } catch (e) { hbad.push(cat + ' ' + dir + ' ' + rot + ': ' + e.message); }
      if (!c.__n.calls) hbad.push('empty ' + cat);
    }
  }
  for (const ns of [false, true]) { const c = recCtx(); try { gate(ns, 'Twin Rails').draw(c); } catch (e) { hbad.push('gate ' + e.message); } if (!c.__n.calls) hbad.push('gate empty'); }
  t.deepEq(hbad.slice(0, 5), [], 'the huts (every category, role, direction, rotation) and the gate draw');

  // words follow the language: drawn per frame (WC board), not baked into the static sprite
  const wc = RG.get('restroom'), o = RG.optsFor(null, { type: 'restroom', dir: 2, colors: ['#ffffff', '#3366cc', '#aaaaaa'], fw: 1, fh: 1 });
  o.rot = 0;
  const cb = recCtx(); wc.base(G.iso.pen(cb, 0), o);
  t.eq(cb.__n.text.length, 0, 'the restroom sprite holds no words');
  const words = (lang) => {
    G.i18n.setLang(lang, { noPersist: true });
    const c = recCtx(); wc.anim(G.iso.pen(c, 0), o, RG.animState(null), false);
    return c.__n.text.join(',');
  };
  t.eq(words('en'), 'WC', 'the WC board is written per frame: WC in English');
  t.eq(words('zh'), '厕所', '... and 厕所 in Chinese');
  const keys = ['entrance', 'exit', 'closed', 'wc', 'atm', '3d'].map((k) => 'skin.classic.' + k);
  const zh = keys.map((k) => G.t(k));
  G.i18n.setLang('en', { noPersist: true });
  const en = keys.map((k) => G.t(k));
  t.ok(keys.every((k, i) => en[i] !== k && zh[i] !== k), 'the classic ride words exist in both languages (' + en.join('/') + ' | ' + zh.join('/') + ')');

  S.set('flat');
  t.eq(S.source('flat', 'carousel'), 'native', 'flat keeps its own carousel');
  t.ok(S.resolve('flat', 'carousel') !== G.classic.skin.flat.carousel, '... which is not the classic one');
}
