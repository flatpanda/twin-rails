// classic-themes (stage 5, the classic art of the pieces A never had,
// src/76-classic-themes.ui.js) without a browser: every such piece is native
// in classic, keeps the flat box (r, hz) of its flat art, and every picture
// (each view, frame and garden state) fits the sprite box of its placement
// (36-scenery.ui.js spec()), measured on the A raster (no canvas). Gate and
// fence styles are new styles of A's wall painter; their pictures on a real
// canvas are tools/skin-coverage.mjs and tools/classic-compare.mjs.
import { loadArt } from './skins.test.mjs';

export default async function (G0, t) {
  const { G, errors } = loadArt(['74-classic-core.ui.js', '76-classic-scenery.ui.js', '76-classic-themes.ui.js']);
  t.deepEq(errors, [], 'the drawing files, the classic core, scenery and themes load');
  const S = G.skins, C = G.classic, CS = C.skin.scenery, FLAT = S.table('flat', 'scenery');
  const ids = Object.keys(CS).filter((id) => CS[id].classic.theme);
  t.ok(ids.length >= 65, ids.length + ' pieces painted by the themes file');
  t.deepEq(ids.filter((id) => !G.content.get('scenery', id)), [], 'each is a catalogue piece');
  t.deepEq(ids.filter((id) => !FLAT[id] || FLAT[id].r !== CS[id].r || FLAT[id].hz !== CS[id].hz).map((id) => id + ' ' + CS[id].r + '/' + CS[id].hz), [], 'each keeps the flat box (r, hz)');
  S.set('classic');
  t.deepEq(ids.filter((id) => S.source('scenery', id) !== 'native'), [], 'each resolves natively in classic');
  const walls = ids.filter((id) => CS[id].classic.kind === 'wall');
  t.deepEq(walls.filter((id) => G.content.get('scenery', id).place !== 'wall' || !C.scenKit.STYLES[CS[id].classic.style]), [], walls.length + ' gates and fences on wall styles');
  const left = G.scenery.list().filter((d) => S.source('scenery', d.id) === 'fallback').map((d) => d.id);
  t.deepEq(left, [], 'no scenery piece is left to the pixelised flat art');

  C.canvasOf = (b) => ({ width: b.w, height: b.h });
  const bad = [];
  let n = 0;
  for (const id of ids) {
    const a = CS[id], d = G.content.get('scenery', id);
    if (a.classic.kind === 'wall') continue;
    const blits = [];
    const ctx = { getTransform: () => ({ a: 2, b: 0 }), save() {}, restore() {}, drawImage(img, x, y, w, h) { blits.push([x, y, w, h]); } };
    const frames = d.anim ? d.anim : 1, states = d.garden || d.water === true ? 3 : 1;
    for (let rot = 0; rot < (a.sym ? 1 : 4); rot++) for (let f = 0; f < frames; f++) for (let st = 0; st < states; st++) { a.draw(null, { col: d.col, rot, v: 0, st, f, s: 0 }, ctx); n++; }
    let ax, ay, below;
    if (d.place === 'big') { const half = (d.w + d.d) / 2; ax = half * 32 + 10; ay = a.hz * 8 + half * 16 + 8; below = half * 16 + 10; }
    else { ax = a.r; ay = a.hz * 8 + 8; below = 18; }
    for (const [x, y, w, h] of blits) if (-x > ax + 1e-9 || x + w > ax + 1e-9 || -y > ay + 1e-9 || y + h > below + 1e-9) { bad.push(id + ' ' + [x, y, w, h].map((v) => +v.toFixed(1)).join(',') + ' box ' + [ax, ay, below].join(',')); break; }
    if (!blits.length) bad.push(id + ': drew nothing');
  }
  t.deepEq(bad, [], n + ' pictures fit their boxes');
}
