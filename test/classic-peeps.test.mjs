// classic-peeps (K-CL-PEOPLE, docs/fusion/PLAN.md 4.4): the person kit of
// the Classic art skin (src/75-classic-peeps.ui.js) without a browser. The
// figures are built on buffers, so this checks that every pose, facing,
// frame, child, staff kind, uniform, costume and item builds; that the
// part sprites add() stacks give exactly A's whole-figure picture (no seam
// and no outline between parts); that the classic skin draws people
// natively while flat keeps its own kit; and that the number of part
// sprites for a crowd stays bounded. The canvas half (sheets, a crowd in
// the world) is tools/ui-classic-peeps.mjs.
import { loadArt } from './skins.test.mjs';

export default async function (G0, t) {
  const { G, errors } = loadArt(['74-classic-core.ui.js', '75-classic-peeps.ui.js']);
  t.deepEq(errors, [], 'the drawing files, the classic core and the classic people load');
  const S = G.skins, P = G.classic.peeps, L = G.peepLook, PO = L.POSE;
  t.ok(P && typeof P.build === 'function', 'G.classic.peeps');
  t.eq(S.set('classic'), true);
  for (const id of ['add', 'sprite', 'draw']) t.eq(S.source('peep', id), 'native', 'classic draws peep.' + id + ' natively');
  S.set('flat');
  t.eq(S.resolve('peep', 'add'), G.peepGfx.add, 'flat keeps the flat kit');
  S.set('classic');

  // ---- every pose, frame and facing builds, for guests, children, staff and costumes
  const rng = G.makeRng(31);
  const looks = [];
  for (let i = 0; i < 6; i++) looks.push(L.random(rng) & ~(1 << 25), L.random(rng) | (1 << 25));
  for (let s = 1; s <= 3; s++) looks.push(L.staff(s, 1), L.withShirt(L.staff(s, 2), 8 + s));
  for (let c = 0; c < L.COSTUMES; c++) looks.push(L.withShirt(L.staff(L.STAFF.ENTERTAINER, c), c));
  t.eq(P.COSTUMES.length, L.COSTUMES, 'a classic look for every costume');
  let built = 0, empty = [];
  for (const look of looks) for (let pose = 0; pose < L.FRAMES.length; pose++) for (let f = 0; f < L.FRAMES[pose]; f++) for (let vd = 0; vd < 4; vd++) {
    for (const part of ['w', 'l', 't', 'h']) {
      const r = P.build(look, pose, f, -1, vd, part);
      built++;
      if (!(r.w > 1 && r.h > 1 && r.d.some((v) => v))) empty.push(look + ':' + pose + ':' + f + ':' + vd + ':' + part);
      if (r.d2.length !== r.w * r.h * 4) empty.push('2x size ' + look + ':' + part);
    }
  }
  t.deepEq(empty.slice(0, 5), [], 'every figure and part has pixels (' + built + ' builds)');
  // held items, walking under a held pose (stride)
  for (let it = 1; it <= 6; it++) for (let vd = 0; vd < 4; vd++) {
    const look = L.withItem(looks[0], it, it), r = P.build(look, PO.WALK, 1, -1, vd, 'i');
    if (!(r.d.some((v) => v))) empty.push('item ' + it + ':' + vd);
  }
  t.ok(P.build(L.withItem(looks[0], L.ITEM.FOOD, 2), PO.EAT, 1, 2, 1, 't').d.some((v) => v), 'eating while walking (stride) builds');
  t.deepEq(empty, [], 'every held item has pixels');

  // ---- the parts stack up to A's whole figure, outline included, no seams
  // (short hair and no hat: the head the legs and torso parts are outlined against)
  const W = (r, x, y) => { x += r.ax; y += r.ay; return x >= 0 && y >= 0 && x < r.w && y < r.h ? r.d[y * r.w + x] : 0; };
  let compared = 0, diff = [];
  const plain = [];
  for (let i = 0; plain.length < 6 && i < 400; i++) {
    const look = L.random(rng) & ~(63 << 16) & ~(3 << 12);
    if (P.personCtx(look).style === 'short') plain.push(look);
  }
  plain.push(L.withShirt(L.staff(2, 3), 11), L.withShirt(L.staff(L.STAFF.ENTERTAINER, 6), 6), L.withShirt(L.staff(L.STAFF.ENTERTAINER, 7), 7));
  for (const look of plain) for (let pose = 0; pose < L.FRAMES.length; pose++) for (let vd = 0; vd < 4; vd++) {
    const f = L.FRAMES[pose] - 1, whole = P.build(look, pose, f, -1, vd, 'w');
    const parts = ['l', 't', 'h', 'f'].map((k) => P.build(look, pose, f, -1, vd, k));
    for (let y = -70; y < 10; y++) for (let x = -32; x < 32; x++) {
      let v = 0;
      for (const r of parts) { const p = W(r, x - (r.dx || 0), y - (r.dy || 0)); if (p) v = p; }
      if (v !== W(whole, x, y)) { diff.push(look + ':' + pose + ':' + vd + ' @' + x + ',' + y); break; }
    }
    compared++;
  }
  t.deepEq(diff.slice(0, 5), [], 'legs + torso + head + effects = the whole figure, pixel for pixel (' + compared + ' figures)');

  // ---- a crowd: add() through a stand-in view; the part sprites stay bounded
  const made = new Map();
  const view = {
    k: 1, rot: 0, vx0: -1e9, vx1: 1e9, vy0: -1e9, vy1: 1e9,
    sprite(key) { if (!made.has(key)) made.set(key, { key }); return made.get(key); },
    addSprite() {}, addSpriteSorted() {},
  };
  const add = S.resolve('peep', 'add'), crowd = 3000;
  for (let i = 0; i < crowd; i++) {
    let look = L.random(rng);
    if ((i & 7) === 0) look = L.withItem(look, 1 + (i % 6), i & 7);
    if (i % 41 === 0) look = L.staff(1 + (i % 4), i & 15);
    for (let f = 0; f < 4; f++) for (let d = 0; d < 4; d++) add(view, look, PO.WALK, f, d, -5, -5, 0);
  }
  const st = P.stats();
  t.ok(st.parts > 0 && st.parts === made.size, 'add() asks for part sprites');
  t.ok(st.parts < crowd * 4, 'the parts of ' + crowd + ' walkers in 4 frames and facings stay bounded (' + st.parts + ' sprites, ' + JSON.stringify(st.byKind) + ')');
  t.ok(st.byKind.l <= 6 * 64 + 400, 'legs go with the trousers and the stride, not the guest (' + st.byKind.l + ')');
  t.eq(add(view, L.random(rng), 99, 0, 0, -5, -5, 0), true, 'an unknown pose is drawn standing');
  const small = Object.assign({}, view, { k: 0.5 });
  let flatCalls = 0;
  const flatAdd = G.peepGfx.add;
  G.peepGfx.add = function () { flatCalls++; return true; };
  add(small, looks[0], PO.WALK, 0, 0, -5, -5, 0);
  G.peepGfx.add = flatAdd;
  t.eq(flatCalls, 1, 'zoom 0.5 hands over to the flat kit\'s small sprites');
  t.ok(G.classic.riderHead(looks[0], true, 1).w > 0, 'a rider bust for vehicles');

  S.set('flat');
}
