// Content tables are complete and consistent. Retargeted from Lift Hill
// Tycoon's tests/data_validate.mjs (MIT) at this game's registries:
// G.content lists (rides and shops, scenery, paths, path items), the shop
// item table and the built-in track designs.
//
// Every def: id unique within its kind, name (and description) present in
// both languages with Chinese text in the Chinese one, costs positive
// integers, footprint whole tiles that fit, research category valid. Every
// built-in design: a valid layout for its type (the library's designError,
// reached through T.library.importText), stats recorded.
//
// A track that adds a content kind (for example a research `feature`) may
// append its assertions here; existing assertions are not edited.
import { allStrings } from './originality.test.mjs';

const CJK = /[㐀-鿿]/;

export default async function (G, t) {
  const tables = allStrings(G);
  const problems = [];
  const bad = (m) => problems.push(m);
  const posInt = (v) => Number.isInteger(v) && v > 0;
  const needText = (key, what) => {
    if (typeof key !== 'string' || !key) { bad(what + ': no i18n key'); return; }
    const en = tables.en[key], zh = tables.zh[key];
    if (typeof en !== 'string' || !en) bad(what + ': no English text for ' + key);
    if (typeof zh !== 'string' || !zh) bad(what + ': no Chinese text for ' + key);
    else if (!CJK.test(zh)) bad(what + ': Chinese text for ' + key + ' has no Chinese: ' + zh);
  };
  const CATS = G.research.CATEGORIES;
  const research = (def, what) => {
    if (!def.research) return;
    if (CATS.indexOf(def.research.category) < 0) bad(what + ': research category ' + def.research.category);
    if (!(Number.isInteger(def.research.tier) && def.research.tier >= 0)) bad(what + ': research tier ' + def.research.tier);
  };

  // ---- every content kind: unique ids, names, research
  const kinds = G.content.kinds();
  for (const k of ['ride', 'scenery', 'path', 'pathItem']) t.ok(kinds.indexOf(k) >= 0, 'content kind ' + k);
  let n = 0;
  for (const kind of kinds) {
    const seen = new Set();
    for (const def of G.content.list(kind)) {
      n++;
      const what = kind + ' ' + def.id;
      if (seen.has(def.id)) bad(what + ': id registered twice');
      seen.add(def.id);
      needText(def.nameKey, what);
      if (def.descKey) needText(def.descKey, what + ' (description)');
      research(def, what);
    }
  }
  t.ok(n > 150, 'content defs: ' + n);

  // ---- rides, shops and facilities (kind 'ride' holds all three)
  const rides = G.content.list('ride');
  t.ok(rides.length >= 43, 'ride and shop types: ' + rides.length);
  for (const r of rides) {
    const what = 'ride ' + r.id;
    if (['flat', 'tracked', 'shop', 'facility'].indexOf(r.kind) < 0) bad(what + ': kind ' + r.kind);
    if (!posInt(r.cost)) bad(what + ': cost ' + r.cost);
    if (!posInt(r.runCost)) bad(what + ': running cost ' + r.runCost);
    if (!(posInt(r.w) && posInt(r.h) && r.w <= 8 && r.h <= 8)) bad(what + ': footprint ' + r.w + ' x ' + r.h);
    if (!r.descKey) bad(what + ': no description');
    if (!r.research) bad(what + ': no research entry');
    if (G.rides.type(r.id) !== r) bad(what + ': not the type G.rides knows');
    if (r.kind === 'shop') {
      if (!(r.items && r.items.length)) bad(what + ': sells nothing');
      for (const it of r.items || []) if (!G.shops.item(it)) bad(what + ': unknown item ' + it);
    }
    if (r.kind === 'flat' && r.ratings) {
      for (const c of ['excitement', 'intensity', 'nausea']) if (!(r.ratings[c] >= 0)) bad(what + ': rating ' + c);
    }
  }

  // ---- shop items
  const items = G.shops.items();
  const itemIds = new Set();
  for (const it of items) {
    const what = 'shop item ' + it.id;
    if (itemIds.has(it.id)) bad(what + ': id twice');
    itemIds.add(it.id);
    needText(it.nameKey, what);
    const service = it.kind === 'service';
    if (!(Number.isInteger(it.defaultPrice) && (service ? it.defaultPrice >= 0 : it.defaultPrice > 0))) bad(what + ': price ' + it.defaultPrice);
    if (!(Number.isInteger(it.stockCost) && it.stockCost >= 0)) bad(what + ': stock cost ' + it.stockCost);
  }
  t.ok(items.length >= 18, 'shop items: ' + items.length);

  // ---- scenery, paths, path items
  for (const s of G.content.list('scenery')) {
    const what = 'scenery ' + s.id;
    if (!posInt(s.cost)) bad(what + ': cost ' + s.cost);
    if (G.scenery.CATS.indexOf(s.cat) < 0) bad(what + ': category ' + s.cat);
    if (['tile', 'quad', 'big', 'wall'].indexOf(s.place) < 0) bad(what + ': placement ' + s.place);
    if (s.place === 'big' && !(posInt(s.w) && posInt(s.d) && s.w <= 6 && s.d <= 6)) bad(what + ': footprint ' + s.w + ' x ' + s.d);
  }
  for (const k of ['path', 'pathItem']) for (const p of G.content.list(k)) if (!posInt(p.cost)) bad(k + ' ' + p.id + ': cost ' + p.cost);

  // ---- built-in track designs
  // (every type's: B's 18 of 48-tracktypes.js and the wave 2B layouts of 49-tracktypes-more.js)
  const designs = G.track.designs();
  t.ok(designs.length >= 28, 'built-in designs: ' + designs.length);
  t.ok(G.trackTypes.designs.concat(G.trackTypesMore.designs).every((d) => designs.indexOf(d) >= 0), 'both tables are in the list');
  const dIds = new Set();
  for (const d of designs) {
    const what = 'design ' + d.id;
    if (dIds.has(d.id)) bad(what + ': id twice');
    dIds.add(d.id);
    needText(d.nameKey, what);
    const type = G.rides.type(d.type);
    if (!type || type.kind !== 'tracked') { bad(what + ': type ' + d.type); continue; }
    if (!(d.stats && d.stats.len > 0 && d.stats.time > 0)) bad(what + ': no test-lap stats');
    // importText runs the library's designError on the piece list.
    const r = G.track.library.importText(JSON.stringify({ format: 'skyrail-track', version: 1, type: d.type, name: d.id, pieces: d.pieces }));
    if (!r || !r.ok) bad(what + ': not a valid layout (' + (r && r.err) + ')');
  }
  const broken = G.track.library.importText(JSON.stringify({ format: 'skyrail-track', version: 1, type: 'pocketCoaster', pieces: 'stn*3 s0u+' }));
  t.ok(broken && !broken.ok, 'an open layout is refused, so the check above has teeth');
  t.ok(designs.every((d) => G.track.designs(d.type).indexOf(d) >= 0), 'every design is listed for its type');

  // ---- scenarios: the classic catalogue and the management parks, name and briefing in both languages
  const scns = G.scenarios.list().concat(G.scenarios.list('manage'));
  t.ok(scns.length >= 31, 'scenarios: ' + scns.length);
  const sIds = new Set();
  for (const d of scns) {
    if (sIds.has(d.id)) bad('scenario ' + d.id + ': id twice');
    sIds.add(d.id);
    needText(d.nameKey, 'scenario ' + d.id);
    needText(d.briefKey, 'scenario ' + d.id);
  }

  // ---- research track features (kind 'feature', G-ECON): coaster field, tier >= 1, requirements
  // that exist and come in an earlier tier, so the research order can always honour them
  const feats = G.content.list('feature');
  t.ok(feats.length >= 11, 'track features: ' + feats.length);
  for (const f of feats) {
    const what = 'feature ' + f.id;
    if (!f.research || f.research.category !== 'coaster' || !(f.research.tier >= 1)) bad(what + ': research ' + JSON.stringify(f.research));
    if (!Array.isArray(f.requires)) { bad(what + ': requires'); continue; }
    for (const q of f.requires) {
      const r = G.content.get('feature', q);
      if (!r) bad(what + ': requires unknown ' + q);
      else if (!(r.research.tier < f.research.tier)) bad(what + ': requires ' + q + ' of the same or a later tier');
    }
    if (G.research.ALWAYS_FEATURES.indexOf(f.id) >= 0) bad(what + ': also an always-on feature');
  }

  // ---- the registries outside G.content (wave 2A, PLAN 3.5): every id the game shows by a key
  // built from it has its text in both languages
  const bds = Object.keys(G.rides.BREAKDOWNS);
  t.ok(bds.length >= 11, 'breakdown kinds: ' + bds.join(' '));
  for (const k of bds) needText('ride.bd.' + k, 'breakdown ' + k);
  let modes = 0;
  for (const type of G.content.list('ride')) {
    if (!type.modeTable) continue;
    for (const m of Object.keys(type.modeTable)) { modes++; needText(type.modeTable[m].label, 'mode ' + type.id + '.' + m); }
  }
  t.ok(modes > 0, 'flat-ride mode tables: ' + modes + ' modes');
  t.ok(G.awards.DEFS.length >= 20, 'awards: ' + G.awards.DEFS.length);
  for (const a of G.awards.DEFS) { needText('award.' + a.id + '.name', 'award ' + a.id); needText('award.' + a.id + '.desc', 'award ' + a.id); }
  const M = G.map;
  t.ok(Object.keys(M.surfaceTypes).length >= 10 && Object.keys(M.edgeTypes).length >= 5, 'surfaces and cliff edges');
  for (const id in M.surfaceTypes) needText(M.surfaceTypes[id].key, 'surface ' + id);
  for (const id in M.edgeTypes) needText(M.edgeTypes[id].key, 'edge ' + id);
  for (const s of G.mapgen.STYLES) needText('scn.style.' + s, 'map style ' + s);
  t.eq(G.staff.COSTUMES, 9);
  for (let c = 0; c < G.staff.COSTUMES; c++) needText('staff.costume.' + c, 'costume ' + c);

  t.eq(problems.length, 0, problems.length + ' problem(s):\n  ' + problems.slice(0, 40).join('\n  '));
}
