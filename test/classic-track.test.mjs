// classic-track: the Classic art skin's tracked rides (77-classic-track.ui.js),
// without a canvas. Checks that classic resolves every track family, station
// style, car shape and the support column natively while flat keeps its own
// builders; that the sample adapter puts a point exactly where the flat
// painter's P() does; that every family paints every tile of every piece in
// all four view directions, and that every primitive stays inside the sprite
// box 46-track.ui.js gives that family (partBox, mirrored here), so nothing
// is clipped; and that the station parts fit the station sprite box.
import { loadArt, catalogue } from './skins.test.mjs';

// 46-track.ui.js partBox (sprite box of a family's tile sprite), mirrored
function partBox(G, def, n, vd, fam) {
  const C = G.C, TM = C.TILE_M, ZM = C.ZU_M, t = def.tiles[n], e = (vd + 1) & 3, fx = G.DX[vd], fy = G.DY[vd], rx = G.DX[e], ry = G.DY[e];
  const key = fam.replace(/\+$/, ''), haunt = key === 'haunt', HANG = 3 * ZM;
  const m = def.special === 'station' ? 2.1 : haunt ? 1.15 : key === 'channel' ? 1.5 : key === 'road' ? 1.5 : 1.1;
  const uHi = haunt ? 2.95 : ['hang', 'cable', 'hangrail', 'cablerail'].includes(key) ? HANG + 0.7 : 1;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const j0 of t.segs) for (let j = j0; j <= j0 + 1; j++) {
    const p = def.pts[j];
    for (const lat of [-m, m]) for (const up of [-0.6, uHi]) {
      const f = p.f + (p.rf * lat + p.uf * up) / TM - t.f - 0.5, r = p.r + (p.rr * lat + p.ur * up) / TM - t.r;
      const z = p.z + (p.rz * lat + p.uz * up) / ZM - t.zb, ox = f * fx + r * rx, oy = f * fy + r * ry;
      const px = (ox - oy) * 32, py = (ox + oy) * 16 - z * 8;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
  }
  // (the sprite is 4 L-px larger on every side)
  return { x0: Math.floor(x0) - 4, y0: Math.floor(y0) - 4, x1: Math.ceil(x1) + 4, y1: Math.ceil(y1) + 4 };
}

// a 2D context that records the reach of what is drawn
function recorder() {
  const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, n: 0 }, pts = [];
  let lw = 1;
  const add = (x, y) => { pts.push([x, y]); };
  const ctx = {
    get lineWidth() { return lw; }, set lineWidth(v) { lw = v; },
    fillStyle: '', strokeStyle: '', globalAlpha: 1, lineCap: '', lineJoin: '',
    beginPath() { pts.length = 0; }, moveTo: add, lineTo: add, closePath() {},
    fill() { for (const [x, y] of pts) grow(x, y, 0); b.n++; },
    stroke() { for (const [x, y] of pts) grow(x, y, lw / 2); b.n++; },
    getTransform() { return { a: 1 }; }, save() {}, restore() {},
  };
  function grow(x, y, r) { b.x0 = Math.min(b.x0, x - r); b.x1 = Math.max(b.x1, x + r); b.y0 = Math.min(b.y0, y - r); b.y1 = Math.max(b.y1, y + r); }
  return { ctx, b };
}

export default async function (G0, t) {
  const { G, errors } = loadArt(['74-classic-core.ui.js', '77-classic-track.ui.js']);
  t.deepEq(errors, [], 'the drawing files, the classic core and the classic track load');
  const S = G.skins, CT = G.classic.track, T = G.track;
  t.ok(CT && typeof CT.sync === 'function', 'G.classic.track is there');
  CT.sync();
  t.ok(S.set('classic'), 'switch to classic');

  // resolution: native in classic, flat untouched
  const want = catalogue(G).filter(([table]) => table.indexOf('track.') === 0 || table === 'car');
  const notNative = [], flatSame = [];
  for (const [table, id] of want) {
    if (table === 'track.supports' && id !== 'column') { t.eq(S.source(table, id), 'fallback', table + ':' + id + ' comes from flat'); continue; }
    if (S.source(table, id) !== 'native') notNative.push(table + ':' + id);
  }
  t.deepEq(notNative, [], 'every track family, station style, car shape and the column is native in classic (' + want.length + ')');
  const flatRec = G.skins.get('flat'), clRec = G.skins.get('classic');
  for (const id of Object.keys(clRec.car)) {
    if (Object.getPrototypeOf(clRec.car[id]) !== flatRec.car[id]) flatSame.push('car:' + id);
    if (flatRec.car[id].draw) flatSame.push('flat car ' + id + ' got a draw');
  }
  for (const id of Object.keys(clRec.track.station)) if (flatRec.track.station[id].draw && !flatRec.track.station[id].draw.length) flatSame.push('station:' + id);
  t.deepEq(flatSame, [], 'classic car records keep the flat record as prototype; flat records are not changed');
  t.eq(CT.sync(), 0, 'a second sync makes nothing new');

  // the sample adapter against the flat painter's P()
  const TM = G.C.TILE_M, ZM = G.C.ZU_M;
  let worst = 0;
  for (const def of T.pieces()) {
    for (let n = 0; n < def.tiles.length; n++) for (let vd = 0; vd < 4; vd++) {
      const tl = def.tiles[n], e = (vd + 1) & 3, fx = G.DX[vd], fy = G.DY[vd], rx = G.DX[e], ry = G.DY[e], F = CT.frameOf(def, n, vd);
      for (const j of [tl.segs[0], tl.segs[tl.segs.length - 1] + 1]) {
        const p = def.pts[j], lat = 0.5, up = -0.34;
        const f = p.f + (p.rf * lat + p.uf * up) / TM - tl.f - 0.5, r = p.r + (p.rr * lat + p.ur * up) / TM - tl.r;
        const z = p.z + (p.rz * lat + p.uz * up) / ZM - tl.zb, ox = f * fx + r * rx, oy = f * fy + r * ry;
        const q = CT.off(CT.sampleOf(p, F), lat, up), g = CT.gp(q[0], q[1], q[2]);
        worst = Math.max(worst, Math.abs(g[0] - (ox - oy) * 32), Math.abs(g[1] - ((ox + oy) * 16 - z * 8)));
      }
    }
  }
  t.ok(worst < 1e-9, 'off(sample, lat, up) projects where flatPart P() does (max error ' + worst + ')');

  // every family x piece x tile x direction: paints, and stays in its box
  const col = ['#e8483f', '#f6c93a', '#3f7fe0'], out = [], empty = [];
  let tiles = 0;
  for (const fam of CT.FAMILIES.concat(['haunt+'])) {
    for (const def of T.pieces()) {
      if (def.special === 'station' && fam === 'haunt+') continue;
      for (let n = 0; n < def.tiles.length; n++) for (let vd = 0; vd < 4; vd++) for (const fl of [0, 1, 32]) {
        if (fl === 32 && fam !== 'channel') continue;
        if (def.special === 'station') continue;          // (stations: below, in the station box)
        const box = partBox(G, def, n, vd, fam), r = recorder();
        S.resolve('track.families', fam.replace(/\+$/, ''))(r.ctx, def, n, vd, fl, col, null, 2, fam);
        tiles++;
        if (!r.b.n) { empty.push(fam + ':' + def.id + ':' + n); continue; }
        const over = Math.max(box.x0 - r.b.x0, r.b.x1 - box.x1, box.y0 - r.b.y0, r.b.y1 - box.y1);
        if (over > 0.5) out.push(fam + ':' + def.id + ':' + n + ':' + vd + ':' + fl + ' by ' + over.toFixed(1) + ' ' + [box.x0 - r.b.x0, r.b.x1 - box.x1, box.y0 - r.b.y0, r.b.y1 - box.y1].map((v) => v.toFixed(1)).join('/'));
      }
    }
  }
  t.deepEq(empty, [], 'every family paints every piece tile (' + tiles + ' tile pictures)');
  t.deepEq(out.slice(0, 12), [], 'every primitive lies inside the sprite box of its family (' + out.length + ' over)');

  // stations: the three parts of every style in all directions inside 46-track.ui.js STATION_BOX (80 x 84, anchor 40, 58)
  const stn = T.piece('stn'), sOut = [];
  for (const sty of Object.keys(clRec.track.station)) for (let vd = 0; vd < 4; vd++) for (const fl of [0, 30]) {
    for (let part = 0; part < 3; part++) {
      const r = recorder();
      if (part === 0) S.resolve('track.families', 'steel')(r.ctx, stn, 0, vd, fl, col, sty, 0, 'steel');
      else S.resolve('track.station', sty).draw(r.ctx, { vd, fl, col, part });
      if (!r.b.n) { sOut.push(sty + ' part ' + part + ' empty'); continue; }
      if (r.b.x0 < -40 || r.b.x1 > 40 || r.b.y0 < -58 || r.b.y1 > 26) sOut.push(sty + ':' + vd + ':' + part + ' ' + [r.b.x0, r.b.y0, r.b.x1, r.b.y1].map((v) => v.toFixed(1)).join(','));
    }
  }
  t.deepEq(sOut, [], 'every station style draws its three parts inside the station sprite box');

  t.ok(S.set('flat'), 'back to flat');
  t.eq(S.source('track.families', 'steel'), 'native', 'flat draws its own track again');
  t.eq(S.resolve('car', 'coaster').draw, undefined, '... and its own cars');
}
