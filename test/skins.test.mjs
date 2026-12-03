// skins: the art-skin seam (src/72-skins.ui.js, docs/fusion/PLAN.md 4.1).
// The drawing files run here in the headless sim's context with an inert
// stand-in for the DOM and the window system (loadArt), which is enough for
// their registrations: every id of every catalogue must resolve to a builder
// of the flat skin, natively, never to a placeholder. A second skin that
// lives only in this test checks the switch: its own builders win, the rest
// come from the fallback with its finish applied, caches and palette follow,
// and switching back restores everything, all without loading anything again.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadSim, SRC } from './harness.mjs';

/** The UI files that draw the world, in load order (72-skins first, then the deferred feature files). */
export const ART_FILES = ['70-gfx.ui.js', '71-render.ui.js', '72-skins.ui.js', '30-terrain.ui.js', '32-paths.ui.js',
  '34-peeps.ui.js', '36-scenery.ui.js', '37-scenery-more.ui.js', '40-rides.ui.js', '42-flatrides.ui.js', '43-flatrides-more.ui.js',
  '44-shops.ui.js', '46-track.ui.js', '47-karts.ui.js', '49-tracktypes-more.ui.js', '50-guests.ui.js', '55-staff.ui.js',
  '64-weather.ui.js', '69-minimap.ui.js'];

// Something that can be called, constructed, read and written at any depth and does nothing.
function inert() {
  const f = function () {};
  const p = new Proxy(f, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return undefined;
      if (Object.prototype.hasOwnProperty.call(t, k) && k !== 'length' && k !== 'name' && k !== 'prototype') return t[k];
      return p;
    },
    set(t, k, v) { t[k] = v; return true; },
    apply() { return p; },
    construct() { return p; },
  });
  return p;
}

/**
 * A headless sim with the drawing files loaded over an inert DOM and window
 * system; extra: more src files to run after them. Returns {G, errors}.
 */
export function loadArt(extra) {
  const { G, context } = loadSim({ quiet: true });
  Object.assign(context, { document: inert(), navigator: inert(), localStorage: inert(), devicePixelRatio: 1,
    requestAnimationFrame: () => 0, setTimeout: () => 0 });
  context.window = context;
  for (const k of ['keys', 'ui', 'w', 'icons', 'pick', 'tools', 'input', 'audio', 'minimap']) if (!G[k]) G[k] = inert();
  const errors = [];
  for (const f of ART_FILES.concat(extra || [])) {
    try { vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), context, { filename: 'src/' + f }); } catch (e) { errors.push(f + ': ' + e.message); }
  }
  return { G, errors };
}

/** [table, id] pairs every complete art skin must resolve: the fused game's catalogues. */
export function catalogue(G) {
  const out = [], add = (table, id) => out.push([table, id]);
  const R = G.rides, M = G.map, TU = G.track.ui;
  for (const t of R.types()) {
    if (t.kind === 'tracked') {
      add('track.families', TU.familyOf(t).replace(/\+$/, ''));
      if (t.hang) add('track.families', TU.familyOf(t) + 'rail');
      add('car', t.car.shape);
    } else add(t.kind === 'shop' || t.kind === 'facility' ? 'shop' : 'flat', t.id);
  }
  for (const s of ['wing', 'timber', 'boathouse', 'halt', 'shed', 'glass', 'pit', 'awning']) add('track.station', s);
  for (const t of R.types()) if (t.kind === 'tracked' && t.station) add('track.station', t.station);
  for (const k of ['column', 'screw', 'waterfall', 'camera', 'portal']) add('track.supports', k);
  for (const d of G.scenery.list()) add('scenery', d.id);
  M.surfaceTypes.forEach((d, id) => { if (d) add('terrain.surfaces', id); });
  M.edgeTypes.forEach((d, id) => { if (d) add('terrain.edges', id); });
  for (const k of ['paintTile', 'background', 'light', 'relief', 'skirt', 'grass']) add('terrain', k);
  for (const k of ['animated', 'frames', 'periodMs', 'alpha', 'paint', 'cols']) add('terrain.water', k);
  for (const k of ['sprite', 'height']) add('terrain.fence', k);
  for (const k of ['tufts', 'glint']) add('terrain.deco', k);
  for (const k of ['tile', 'slope', 'railing', 'item', 'litter', 'earth', 'pillar', 'pit', 'mouths']) add('path', k);
  for (const k of ['entrance', 'parkEntrance', 'foundation']) add('hut', k);
  for (const k of ['add', 'sprite', 'draw']) add('peep', k);
  for (const k of ['rain', 'tint', 'flash', 'splash', 'drips', 'fumes', 'impact', 'smoke']) add('fx', k);
  for (const k of ['surf', 'water', 'deep', 'path', 'queue', 'gate', 'ride', 'track', 'shop', 'tree', 'scenery']) add('minimap', k);
  for (const k of Object.keys(G.gfx.PAL)) add('palette', k);
  return out;
}

export default async function (G0, t) {
  const { G, errors } = loadArt();
  t.deepEq(errors, [], 'the drawing files load');
  const S = G.skins;
  t.ok(S && typeof S.resolve === 'function', 'G.skins exists');
  t.eq(S.id(), 'flat', 'flat is the skin at the start');
  t.eq(G.sprites.prefix, 'flat:', 'sprite keys carry the skin');

  // ---- every catalogue id resolves to a builder of the flat skin itself
  const list = catalogue(G), missing = [];
  for (const [table, id] of list) {
    const b = S.resolve(table, id), src = S.source(table, id);
    if (b === undefined || b === null || src !== 'native') missing.push(table + ':' + id + ' (' + src + ')');
  }
  t.deepEq(missing, [], 'flat draws every id natively');
  t.ok(list.length > 300, 'the catalogue walk covers the content: ' + list.length + ' ids');
  t.eq(typeof S.resolve('flat', 'carousel').base, 'function', 'a flat ride resolves to its G.rides.gfx entry');
  t.eq(S.resolve('flat', 'carousel'), G.rides.gfx.get('carousel'), 'G.rides.gfx.get asks the skin');
  t.eq(S.source('scenery', 'no.such.piece'), 'placeholder', 'an unknown piece gets the placeholder');
  t.ok(S.resolve('scenery', 'no.such.piece') && S.resolve('scenery', 'no.such.piece').draw, 'the placeholder draws');
  t.eq(S.source('flat', 'no.such.ride'), 'placeholder', 'so does an unknown ride type');
  t.eq(S.source('track.station', 'no.such.style'), null, 'a table without a placeholder answers nothing');

  // ---- a second skin, only in this test
  const changed = [];
  G.events.on('skinChanged', (id, prev) => changed.push(id + '<' + prev));
  const tinted = [];
  S.definePost('probeTint', (b, o) => { tinted.push(o.table + ':' + o.id); return o.table === 'scenery' ? Object.assign({}, b, { tinted: o.cfg.amount }) : null; });
  const ownTree = { r: 10, hz: 4, sym: true, vars: 0, draw() {} };
  S.register('probe', {
    fallback: 'flat', post: { probeTint: { amount: 0.5 } },
    palette: { grass: '#000001' },
    scenery: { 'tree.oak': ownTree },
    terrain: { surfaces: { 0: { color: '#123456' } }, background: { top: '#000000', bottom: '#111111' } },
  });
  t.deepEq(S.ids(), ['flat', 'probe'], 'two skins');
  t.eq(S.id(), 'flat', 'registering does not switch');
  const flatSand = G.gfx.PAL.sand, flatGrass = G.gfx.PAL.grass;

  t.ok(S.set('probe'), 'switch to the probe skin');
  t.eq(S.id(), 'probe');
  t.deepEq(changed, ['probe<flat'], 'skinChanged with the new and the old id');
  t.eq(G.prefs.get('skin.art'), 'probe', 'the choice is stored');
  t.eq(G.sprites.prefix, 'probe:', 'new sprite keys');
  t.eq(G.gfx.PAL.grass, '#000001', 'the palette follows');
  t.eq(G.gfx.PAL.sand, flatSand, 'colours the skin lacks come from the fallback');
  t.eq(S.resolve('scenery', 'tree.oak'), ownTree, 'its own piece');
  t.eq(S.source('scenery', 'tree.oak'), 'native');
  const other = G.scenery.list().find((d) => d.id !== 'tree.oak').id;
  t.eq(S.resolve('scenery', other).tinted, 0.5, 'an inherited piece wears the skin\'s finish');
  t.eq(S.source('scenery', other), 'fallback');
  t.eq(S.resolve('terrain.surfaces', 0).color, '#123456', 'its own surface');
  t.eq(S.resolve('terrain.surfaces', 2), G.render.flatArt.terrain.surfaces[2], 'the others from flat');
  t.eq(S.resolve('terrain', 'background').top, '#000000');
  t.eq(S.resolve('terrain', 'paintTile'), G.render.flatArt.terrain.paintTile, 'the painter is inherited, not tinted');
  t.eq(S.resolve('flat', 'carousel'), G.rides.gfx.get('carousel'), 'ride art from flat (the finish answered null)');
  const before = tinted.length;
  const third = G.scenery.list().filter((d) => d.id !== 'tree.oak')[1].id;
  S.resolve('scenery', third); S.resolve('scenery', third);
  t.ok(tinted.length <= before + 1, 'answers are cached: a finish runs once per id');
  // every id still resolves in the probe skin
  const gaps = list.filter(([table, id]) => { const b = S.resolve(table, id); return b === undefined || b === null; });
  t.deepEq(gaps, [], 'the probe skin covers every id through its fallback');

  // ---- back again
  t.ok(S.set('flat'), 'switch back');
  t.eq(G.gfx.PAL.grass, flatGrass, 'the flat palette is back');
  t.eq(G.sprites.prefix, 'flat:');
  t.eq(S.resolve('scenery', 'tree.oak'), G.scenery.ui.art['tree.oak'], 'flat art again');
  t.eq(S.resolve('scenery', other).tinted, undefined, 'no finish on flat');
  t.deepEq(changed, ['probe<flat', 'flat<probe']);
  t.eq(S.set('flat'), true, 'setting the active skin again is a no-op');
  t.eq(changed.length, 2, '... without an event');
  t.eq(S.set('nope'), false, 'an unknown skin is refused');
  t.eq(S.id(), 'flat');

  // ---- the stored preference switches at load; a skin that is gone leaves flat
  G.prefs.set('skin.art', 'probe');
  t.eq(S.id(), 'probe', 'a stored choice is applied when the preference is read');
  G.prefs.set('skin.art', 'gone');
  t.eq(S.id(), 'flat', 'an unknown stored skin falls back to flat');

  // ---- registering again merges table by table
  const sup = S.resolve('track.supports', 'column');
  S.register('flat', { track: { supports: { extra: sup } } });
  t.eq(S.resolve('track.supports', 'waterfall'), G.skins.get('flat').track.supports.waterfall, 'other entries of the table stay');
  t.eq(S.source('track.families', 'steel'), 'native', 'other tables of the record stay');
  const oak = S.resolve('scenery', 'tree.oak');
  S.register('probe', { scenery: { 'tree.oak': { r: 2, hz: 2, sym: true, vars: 0, draw() {} } } });
  S.set('probe');
  t.eq(S.resolve('scenery', 'tree.oak').hz, 2, 'an entry is replaced whole');
  t.eq(S.resolve('scenery', 'tree.oak').tinted, undefined, '... not mixed with the old one');
  S.set('flat');
  t.eq(S.resolve('scenery', 'tree.oak'), oak);
  delete G.skins.get('flat').track.supports.extra;

  // ---- registration after a resolve: the answer changes
  S.set('probe');
  const newPiece = { r: 1, hz: 1, sym: true, vars: 0, draw() {} };
  S.table('probe', 'scenery')['tree.pine'] = newPiece;
  t.eq(S.resolve('scenery', 'tree.pine'), newPiece, 'a table write through G.skins.table is seen');
  S.set('flat');
}
