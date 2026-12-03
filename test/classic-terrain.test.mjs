// classic-terrain: the ground of the Classic art skin (75-classic-terrain.ui.js,
// track K-CL-TERRAIN), without a canvas: classic answers the terrain
// natively (painter, water, fence, sky, minimap, every surface and cliff id
// with a recipe), the tile shape it hands A's sprite matches the map (view
// corners in land steps, this game's diagonal, including the saddle where
// A's rule differs), every surface recipe gives sane colours (mown grass
// striped), and switching back to flat restores flat's ground.
import { loadArt } from './skins.test.mjs';

export default async function (G0, t) {
  const { G, errors } = loadArt(['74-classic-core.ui.js', '75-classic-terrain.ui.js']);
  t.deepEq(errors, [], 'the drawing files, the classic core and the classic terrain load');
  const S = G.skins, M = G.map, CT = G.classic.terrain, FA = G.render.flatArt.terrain;
  t.ok(CT && typeof CT.shapeOf === 'function', 'G.classic.terrain exists');

  t.ok(S.set('classic'), 'switch to classic');
  for (const [table, id] of [['terrain', 'paintTile'], ['terrain', 'background'], ['terrain', 'relief'], ['terrain.water', 'paint'],
    ['terrain.water', 'frames'], ['terrain.fence', 'sprite'], ['terrain.fence', 'height'], ['minimap', 'surf']]) {
    t.eq(S.source(table, id), 'native', table + ':' + id + ' is classic\'s own');
  }
  t.ok(S.resolve('terrain', 'paintTile') !== FA.paintTile, 'classic paints its own tiles');
  t.eq(S.resolve('terrain', 'relief'), false, 'no relief shading under A\'s sprites');
  t.eq(S.resolve('terrain.water', 'frames'), 8, 'eight water frames (A)');
  t.eq(S.resolve('terrain.water', 'periodMs'), 1600, '... at five frames a second');
  t.eq(S.resolve('terrain', 'background').top, '#0d1016', 'A\'s dark void behind the map');
  t.eq(S.source('terrain', 'skirt'), 'native');
  t.eq(S.resolve('terrain', 'grass'), FA.grass, 'the flat grass hook is left alone (classic bakes the length into its sprites)');

  // every surface and cliff id has a recipe and a swatch colour
  const bad = [];
  M.surfaceTypes.forEach((d, id) => {
    const e = S.resolve('terrain.surfaces', id);
    if (S.source('terrain.surfaces', id) !== 'native' || typeof e.a !== 'number' || !/^#[0-9a-f]{6}$/.test(e.color)) bad.push('surface ' + id);
  });
  M.edgeTypes.forEach((d, id) => {
    const e = S.resolve('terrain.edges', id);
    if (S.source('terrain.edges', id) !== 'native' || typeof e.a !== 'number' || !/^#[0-9a-f]{6}$/.test(e.color)) bad.push('edge ' + id);
  });
  t.deepEq(bad, [], 'every surface (' + M.surfaceTypes.length + ') and cliff type (' + M.edgeTypes.length + ') has a classic recipe');
  t.eq(S.resolve('minimap', 'surf').length, M.surfaceTypes.length, 'a minimap colour per surface');
  t.eq(CT.surfEntry(99).a, 10, 'a surface classic does not know gets the generic recipe');
  t.eq(CT.edgeEntry(99).a, 5, '... and so does a cliff type');

  // the tile shape handed to A's sprite
  M.create({}, 4, 4, {});
  const STEP = G.C.LAND_STEP, base = 6, cz = [0, 0, 0, 0], shp = { o: [0, 0, 0, 0], split: 0, base: 0 };
  let n = 0;
  const wrong = [];
  for (let s = 0; s < 32; s++) {
    const r = M.RISE[s];
    if (!M.shapeFromCorners(base + r[0] * STEP, base + r[1] * STEP, base + r[2] * STEP, base + r[3] * STEP)) continue;
    M.setShape(1, 1, base, s, { force: true, ignoreOwnership: true });
    const i = M.W + 1;
    M.cornersInto(i, cz);
    for (let rot = 0; rot < 4; rot++) {
      CT.shapeOf(i, rot, shp);
      n++;
      for (let c = 0; c < 4; c++) if (shp.o[c] !== (cz[(rot + c) & 3] - base) / STEP) wrong.push(s + '/' + rot + ' corner ' + c);
      const fold = s === 0 ? 0 : ((M.splitDiag(cz[0], cz[1], cz[2], cz[3]) === 0) !== ((rot & 1) === 1) ? 0 : 1);
      if (shp.split !== fold || shp.base !== base) wrong.push(s + '/' + rot + ' split');
    }
  }
  t.deepEq(wrong, [], 'view corners and diagonal of every valid slope in every rotation (' + n + ' cases)');
  M.setShape(1, 1, base, 2 | 8, { force: true, ignoreOwnership: true });      // corners 1 and 3 raised: the saddle
  t.eq(CT.shapeOf(M.W + 1, 0, shp).split, 1, 'the saddle folds along corners 1-3 (this game\'s rule, not A\'s 0-2)');
  t.eq(CT.shapeOf(M.W + 1, 1, shp).split, 0, '... which is the top-bottom diagonal one rotation on');
  M.setShape(1, 1, base, 0, { force: true, ignoreOwnership: true });
  t.deepEq(CT.shapeOf(M.W + 1, 2, shp).o, [0, 0, 0, 0], 'a flat tile');

  // colours of every recipe stay in range; mown grass is striped
  const odd = [];
  for (let rec = 0; rec <= 10; rec++) {
    for (let gc = 0; gc < 3; gc++) {
      for (let p = 0; p < 40; p++) {
        const c = CT.surfColor(rec, CT.SURF_RGB[rec], gc, p & 3, p * 7, p * 3, (p % 10) / 10, (p % 7) / 7, 1);
        if (c.some((v) => !(v >= 0 && v < 320))) { odd.push(rec + '/' + gc + ': ' + c.join(',')); break; }
      }
    }
  }
  t.deepEq(odd, [], 'every recipe gives colours in range');
  const lum = (c) => c[0] + c[1] + c[2];
  let lo = 0, hi = 0;
  for (let p = 0; p < 200; p++) {
    lo += lum(CT.surfColor(0, CT.SURF_RGB[0], 0, 1, p, 3, 0.1, 0.5, 1));
    hi += lum(CT.surfColor(0, CT.SURF_RGB[0], 0, 1, p, 3, 0.3, 0.5, 1));
  }
  t.ok(hi > lo * 1.04, 'mown grass: light and dark bands across the tile');
  const short = lum(CT.surfColor(0, CT.SURF_RGB[0], 0, 0, 5, 5, 0.1, 0.5, 1)), long = lum(CT.surfColor(0, CT.SURF_RGB[0], 2, 0, 5, 5, 0.1, 0.5, 1));
  t.ok(long < short, 'long grass is darker than mown');

  t.ok(S.set('flat'), 'back to flat');
  t.eq(S.resolve('terrain', 'paintTile'), FA.paintTile, 'flat paints the ground again');
  t.eq(S.resolve('terrain.water', 'frames'), FA.water.frames, 'with its own water');
  t.eq(S.resolve('terrain', 'relief'), true, '... and its relief');
}
