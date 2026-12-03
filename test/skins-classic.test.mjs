// skins-classic: the classic art skin on the G.skins seam (stage 4A).
// 74-classic-core.ui.js registers 'classic' (fallback flat) and the
// pixelise finish; this checks, without a canvas, that G.skins.set('classic')
// works, that every catalogue id resolves (natively or from flat, never the
// placeholder), and that exactly the sprite builders get the finish:
// spec-returning path and hut builders are wrapped, scenery / flat-ride /
// shop records carry finish(spec), and track, terrain, people, cars, fx,
// colours and the minimap are handed over untouched.
import { loadArt, catalogue } from './skins.test.mjs';

export default async function (G0, t) {
  const { G, errors } = loadArt(['74-classic-core.ui.js']);
  t.deepEq(errors, [], 'the drawing files and the classic core load');
  const S = G.skins;
  t.ok(S.get('classic'), 'classic is registered');
  t.eq(S.get('classic'), G.classic.skin, 'the registry keeps G.classic.skin by reference');
  t.eq(S.get('classic').fallback, 'flat');

  t.ok(S.set('classic'), 'G.skins.set(\'classic\')');
  t.eq(S.id(), 'classic');
  t.eq(G.sprites.prefix, 'classic:', 'classic sprite keys');
  t.eq(G.prefs.get('skin.art'), 'classic', 'the choice is stored');

  const list = catalogue(G), bad = [];
  for (const [table, id] of list) {
    const src = S.source(table, id), b = S.resolve(table, id);
    if (src !== 'native' && src !== 'fallback') bad.push(table + ':' + id + ' (' + src + ')');
    else if (b === undefined || b === null) bad.push(table + ':' + id + ' (empty)');
  }
  t.deepEq(bad, [], 'every catalogue id resolves in classic (' + list.length + ' ids)');

  // which builders wear the finish
  const flat = (table, id) => { S.set('flat'); const b = S.resolve(table, id); S.set('classic'); return b; };
  const ride = G.rides.types().find((x) => x.kind !== 'tracked' && x.kind !== 'shop' && x.kind !== 'facility');
  const shop = G.rides.types().find((x) => x.kind === 'shop');
  const piece = G.scenery.list()[0];
  for (const [table, id] of [['scenery', piece.id], ['flat', ride.id], ['shop', shop.id]]) {
    const b = S.resolve(table, id), f = flat(table, id);
    t.eq(typeof b.finish, 'function', table + ':' + id + ' carries finish(spec)');
    t.eq(f.finish, undefined, '... which the flat record itself does not');
    t.eq(b.draw || b.base, f.draw || f.base, '... and draws with the flat art');
  }
  for (const [table, id] of [['path', 'tile'], ['path', 'item'], ['path', 'litter'], ['hut', 'entrance'], ['hut', 'parkEntrance']]) {
    t.ok(S.resolve(table, id) !== flat(table, id), table + '.' + id + ' is wrapped');
  }
  const untouched = [['track.families', 'steel'], ['track.supports', 'column'], ['car', list.find((x) => x[0] === 'car')[1]],
    ['terrain', 'paintTile'], ['terrain.water', 'paint'], ['terrain.fence', 'sprite'], ['peep', 'add'], ['peep', 'draw'],
    ['fx', 'rain'], ['path', 'pillar'], ['path', 'earth'], ['hut', 'foundation'], ['minimap', 'water'], ['palette', 'grass']];
  for (const [table, id] of untouched) t.eq(S.resolve(table, id), flat(table, id), table + ':' + id + ' is left flat');

  // the finish wraps a spec once and keeps its picture
  const spec = { w: 10, h: 12, ax: 5, ay: 9, draw() {} };
  const out = S.resolve('scenery', piece.id).finish(spec);
  t.ok(out.pixelised, 'finish(spec) is a pixelised spec');
  t.deepEq([out.w, out.h, out.ax, out.ay], [12, 14, 6, 10], '... one L-px larger on every side');
  t.eq(S.resolve('scenery', piece.id).finish(out), out, 'a pixelised spec is not finished twice');

  t.ok(S.set('flat'), 'back to flat');
  t.eq(S.resolve('scenery', piece.id).finish, undefined, 'no finish on flat');
}
