// classic-scenery (K-CL-SCENERY, docs/fusion/PLAN.md 4.4): the native
// scenery of the Classic art skin (src/76-classic-scenery.ui.js) without a
// browser. The drawing files, the classic core and the classic scenery run
// over an inert DOM (loadArt). Checked: the native entries name real
// catalogue pieces and win over the pixelised fallback; every other piece
// still resolves; every A picture of a tree or object (each variant, view,
// garden state and frame) fits the sprite box its entry declares, measured
// on the A raster itself (no canvas); recoloured pieces build their own
// picture; the park fence is native and the ownership colours follow the
// skin and come back exactly. Wall pictures and the pictures on a real
// canvas are tools/ui-classic-scenery.mjs.
import { loadArt } from './skins.test.mjs';

export default async function (G0, t) {
  const { G, errors } = loadArt(['74-classic-core.ui.js', '76-classic-scenery.ui.js']);
  t.deepEq(errors, [], 'the drawing files, the classic core and the classic scenery load');
  const S = G.skins, C = G.classic, CS = C.skin.scenery, K = C.scenery;
  t.ok(K && K.TREE && K.SCEN && K.STYLES, 'G.classic.scenery exposes the lifted painters');
  t.eq(Object.keys(K.STYLES).length, 16, 'all 16 of A\'s wall styles are there');

  const ids = Object.keys(CS), unknown = ids.filter((id) => !G.content.get('scenery', id));
  t.deepEq(unknown, [], 'every native entry is a catalogue piece');
  t.ok(ids.length >= 60, ids.length + ' native classic pieces');
  const kinds = { tree: 0, object: 0, wall: 0 };
  for (const id of ids) kinds[CS[id].classic.kind]++;
  t.ok(kinds.tree >= 20 && kinds.object >= 20 && kinds.wall >= 15, 'trees, objects and walls ' + JSON.stringify(kinds));
  const walls = ids.filter((id) => CS[id].classic.kind === 'wall'), notWall = walls.filter((id) => G.content.get('scenery', id).place !== 'wall');
  t.deepEq(notWall, [], 'wall entries are edge pieces');
  const badStyle = walls.filter((id) => !K.STYLES[CS[id].classic.style]);
  t.deepEq(badStyle, [], 'each wall names one of A\'s styles');

  const flatFill = JSON.stringify(G.render.OWN_FILL), flatRim = G.render.OWN_RIM;
  S.set('classic');
  const native = ids.filter((id) => S.source('scenery', id) !== 'native' || S.resolve('scenery', id) !== CS[id]);
  t.deepEq(native, [], 'native entries resolve natively in classic');
  const others = G.scenery.list().filter((d) => !CS[d.id]), lost = others.filter((d) => S.source('scenery', d.id) !== 'fallback' || typeof S.resolve('scenery', d.id).finish !== 'function');
  t.deepEq(lost.map((d) => d.id), [], others.length + ' other pieces keep the pixelised flat art');

  // every A picture inside its box: draw through a context that records the blits
  C.canvasOf = (b) => ({ width: b.w, height: b.h });
  const bad = [];
  let n = 0;
  for (const id of ids) {
    const a = CS[id], d = G.content.get('scenery', id);
    if (a.classic.kind === 'wall') continue;
    const blits = [];
    const ctx = { getTransform: () => ({ a: 2, b: 0 }), save() {}, restore() {}, drawImage(img, x, y, w, h) { blits.push([x, y, w, h]); } };
    const frames = d.anim ? 4 : 1, states = d.garden || d.water === true ? 3 : 1;
    for (let rot = 0; rot < (a.sym ? 1 : 4); rot++) for (let v = 0; v < (a.vars || 1); v++) for (let f = 0; f < frames; f++) for (let st = 0; st < states; st++) {
      a.draw(null, { col: d.col, rot, v, st, f, s: 0 }, ctx);
      n++;
    }
    const ay = a.hz * 8 + 8;
    for (const [x, y, w, h] of blits) {
      if (-x > a.r + 1e-9 || x + w > a.r + 1e-9 || -y > ay + 1e-9 || y + h > 18 + 1e-9) { bad.push(id + ' ' + [x, y, w, h].join(',')); break; }
    }
    if (!blits.length) bad.push(id + ': drew nothing');
  }
  t.deepEq(bad, [], n + ' tree and object pictures fit their boxes');

  // recolouring and garden states give their own pictures
  const pic = (id, o) => {
    let got = null;
    CS[id].draw(null, Object.assign({ rot: 0, v: 0, st: 0, f: 0, s: 0 }, o), { getTransform: () => ({ a: 1, b: 0 }), save() {}, restore() {}, drawImage(img) { got = img; } });
    return got;
  };
  t.ok(pic('bed.tulip', { col: '#3f7fe0' }) !== pic('bed.tulip', { col: '#e8483f' }), 'a recoloured tulip bed has its own picture');
  t.ok(pic('shrub.rose', { col: '#fbfaf5' }) !== pic('shrub.rose', { col: '#ef6aa8' }), 'a recoloured rose shrub has its own picture');
  t.ok(pic('bed.rose', { st: 2 }) !== pic('bed.rose', { st: 0 }), 'a wilted bed shows A\'s wilted frame');
  t.ok(pic('urn', { st: 1 }) !== pic('urn', { st: 0 }), 'a thirsty planter gets A\'s dry tint');

  // the park fence and the ownership colours
  t.eq(S.source('terrain.fence', 'sprite'), 'native', 'the park fence is native classic art');
  t.eq(S.resolve('terrain.fence', 'height'), 1.7, '... A\'s fence height');
  const R = G.render;
  t.eq(R.OWN_FILL[3], K.OWN_A[3], 'construction rights for sale in A\'s blue while classic is on');
  t.ok(R.OWN_RIM !== flatRim, '... and the legend\'s rim colour');
  t.ok(/^rgba\(60,140,230/.test(R.OWN_RIM_FAINT || ''), '... and the faint rim of rights held');
  S.set('flat');
  t.eq(JSON.stringify(R.OWN_FILL), flatFill, 'flat gets its ownership colours back exactly');
  t.eq(R.OWN_RIM, flatRim, '... and its rim colour');
  t.eq(R.OWN_RIM_FAINT, undefined, '... and no faint rim override');
  t.eq(S.source('terrain.fence', 'sprite'), 'native', 'flat draws its own fence again');
}
