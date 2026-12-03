// 72-skins.ui.js -- art skins (G.skins): the world's look as a set of
// tables per skin, switched at runtime without a reload. UI LAYER.
//
// A skin is a record of tables (docs/fusion/PLAN.md section 4.1). A table is
// named by its path ('terrain.surfaces'); resolve(table, id) looks up one entry.
//   palette   {name: '#rrggbb'}       the shared colours G.gfx.PAL hands out
//   terrain   paintTile(ctx, rot, x, y, opt, k, mm), background {top, bottom},
//             light {relief, facet, lo, hi}, relief (false: none), skirt (map-edge colour),
//             grass {paint(ctx, o)}                                  (71-render.ui.js)
//   terrain.surfaces / terrain.edges   {[id]: {color, alt, checker, check, deco} / {color}}
//   terrain.water   {animated, frames, periodMs, alpha, paint(ctx, o), cols}
//   terrain.fence   {sprite(view, vd, dh), height}
//   terrain.deco    {[name]: fn(ctx, o)}   decorations a surface style names
//   path      tile(def, e, co, raised), slope(def, vs, ends, raised), railing(def, e, vs, raised),
//             item(item, vs, state), litter(n, vomit, v) -> sprite specs; earth [colour by cliff id];
//             pillar, pit, mouths: drawn directly (32-paths.ui.js)
//   hut       entrance(role, dir, c0, c1, rot), parkEntrance(ns, name, closed) -> sprite specs;
//             foundation(view, ctx, x, y, fz) the plinth under a raised ride, shop or hut
//   scenery   {[sceneryId]: {r, hz, sym, vars, draw(pen, o, ctx)}}
//   flat      {[rideTypeId]: {base, anim, front, platform, fence}}   (G.rides.gfx.register shape)
//   shop      {[shopTypeId]: the same}
//   track.families  {[family]: fn(c, def, n, vd, fl, col, sty, ph, fam)} one tile of a piece
//   track.station   {[style]: station record}
//   track.supports  column, screw, waterfall, camera, portal: trackside structures (46-track.ui.js)
//   car       {[shapeId]: shape record, optionally with draw(view, ctx, lx, ly, d)}
//   peep      {add, sprite, draw}                                    (G.peepGfx contract)
//   fx        rain(view, ctx, amount), tint(weather) -> colour | null, flash (colour),
//             splash, drips, fumes, impact, smoke: fn(view, ctx, lx, ly, data)
//   minimap   {surf: [[r, g, b] by surface id], water, deep, path, ...: [r, g, b]}
//   post      {[name]: config}   finishes (G.skins.definePost) put on builders the skin inherits
//   fallback  'flat'             the skin whose builder stands in for one this skin lacks
//   label     i18n key of its name ('skin.art.<id>')
// Builders stay pure (no writes to shared state); art that shows text keys its
// sprites on the text (the gate on the park's name, which follows the language).
//
// Skin 'flat' is the game's own art. Its tables are filled by the modules that
// draw (their registration calls, such as G.rides.gfx.register, write into
// them), so the art stays next to the code that uses it. Drawing code never
// reads a table directly: it asks G.skins.resolve(table, id), which answers
// with the active skin's own builder, else the fallback skin's (with the
// active skin's finishes applied), else the table's placeholder (the
// missing-art magenta). Answers are cached until the skin or a table changes.
//
// G.skins.set(id) switches: G.gfx.PAL is refilled from the new palette, the
// sprite cache and the terrain cells are emptied, and 'skinChanged' (id,
// previous) is emitted so that every module drops the sprite handles it keeps
// (they would show the old look); the budgeted rasteriser then rebuilds what
// is on screen over a few frames, as after a rotation. Sprite keys carry the
// skin id (G.sprites prefixes them), and the choice is kept in the
// preference 'skin.art'.
(function () {
  'use strict';
  var G = globalThis.G, X = G.gfx;
  var skins = {}, order = [], active = null, posts = {}, holders = {}, cache = {}, version = 0;
  var PREF = 'skin.art';

  // the table object of a skin record by a dotted name ('terrain.surfaces'), created when make is set
  function tableOf(def, name, make) {
    var o = def, parts = name.split('.'), i;
    for (i = 0; i < parts.length && o; i++) {
      var n = o[parts[i]];
      if (n === undefined || n === null) {
        if (!make) return null;
        n = o[parts[i]] = {};
      }
      o = n;
    }
    return o;
  }
  function own(t, id) { return t && Object.prototype.hasOwnProperty.call(t, id) && t[id] !== undefined && t[id] !== null; }
  function chain(def) {
    var out = [], seen = {}, d = def;
    while (d && !seen[d.id]) {
      seen[d.id] = 1; out.push(d);
      d = skins[d.fallback || (d.id === 'flat' ? '' : 'flat')];
    }
    return out;
  }
  function reset() { cache = {}; version++; }
  // Registering a skin again merges table by table: the entries of a table are replaced whole (a
  // scenery entry is not mixed with the old one), a record that holds tables ('terrain', 'track')
  // is merged further down, anything else is replaced.
  function isTable(name) { return SK.TABLES.indexOf(name) >= 0; }
  function holdsTables(name) { for (var i = 0; i < SK.TABLES.length; i++) if (SK.TABLES[i].indexOf(name + '.') === 0) return true; return false; }
  function mergeInto(dst, src, prefix) {
    for (var k in src) {
      if (k === 'id' && !prefix) continue;
      var name = prefix ? prefix + '.' + k : k, a = dst[k], b = src[k];
      var objs = a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(b);
      if (objs && holdsTables(name)) mergeInto(a, b, name);
      else if (objs && isTable(name)) { for (var j in b) a[j] = b[j]; }
      else dst[k] = b;
    }
  }
  // the active skin's finishes applied to a builder it inherits
  function finish(b, table, id, from) {
    var p = active && active.post;
    if (!p) return b;
    for (var name in p) {
      if (!p[name] || !posts[name]) continue;
      var r = posts[name](b, { table: table, id: id, skin: active.id, from: from, cfg: p[name] });
      if (r !== undefined && r !== null) b = r;
    }
    return b;
  }
  var MISS = { miss: true };
  function look(table, id) {
    var c = cache[table] || (cache[table] = Object.create(null)), r = c[id];
    if (r !== undefined) return r;
    var ch = chain(active), i, t;
    r = MISS;
    for (i = 0; i < ch.length; i++) {
      t = tableOf(ch[i], table, false);
      if (own(t, id)) { r = { b: i ? finish(t[id], table, id, ch[i].id) : t[id], src: i ? 'fallback' : 'native' }; break; }
    }
    c[id] = r;
    return r;
  }

  var SK = G.skins = {
    /** The table names a complete skin covers (the coverage test walks them). */
    TABLES: ['palette', 'terrain', 'terrain.surfaces', 'terrain.edges', 'terrain.water', 'terrain.fence', 'terrain.deco', 'path',
      'scenery', 'flat', 'shop', 'hut', 'track.families', 'track.station', 'track.supports', 'car', 'peep', 'fx', 'minimap'],
    /**
     * Register (or extend) skin id. def: the tables above plus label (an i18n
     * key), fallback, post. Registering again merges the new tables into the
     * existing record. Returns the record.
     */
    register: function (id, def) {
      def = def || {};
      var cur = skins[id];
      if (cur) mergeInto(cur, def, '');
      else {
        cur = skins[id] = def;
        def.id = id;
        if (!def.label) def.label = 'skin.art.' + id;
        order.push(id);
      }
      reset();
      return cur;
    },
    /** The record of skin id (null when unknown). */
    get: function (id) { return skins[id] || null; },
    /** Registered skin ids, in the order they were registered. */
    ids: function () { return order.slice(); },
    /** The active skin's id. */
    id: function () { return active ? active.id : 'flat'; },
    /** The active skin's record. */
    current: function () { return active; },
    /**
     * The table object `table` (dotted name) of skin `skinId`, created when
     * missing: registration calls write their entries into it. Clears the
     * resolve cache, so call it at registration, not per frame.
     */
    table: function (skinId, table) {
      var def = skins[skinId] || SK.register(skinId, {});
      reset();
      return tableOf(def, table, true);
    },
    /** Note that entries of a table were added or replaced (resolve answers again). */
    touch: function () { reset(); },
    /**
     * The builder of `id` in table `table` for the active skin: its own, else
     * the fallback skin's (with the active skin's finishes), else the table's
     * placeholder (undefined when the table has none).
     */
    resolve: function (table, id) {
      var r = look(table, id);
      return r === MISS ? holders[table] : r.b;
    },
    /** Where resolve(table, id) finds its answer: 'native', 'fallback', 'placeholder' or null. */
    source: function (table, id) {
      var r = look(table, id);
      return r !== MISS ? r.src : holders[table] !== undefined ? 'placeholder' : null;
    },
    /** The missing-art builder of a table (magenta, so a gap shows). */
    placeholder: function (table, builder) { holders[table] = builder; reset(); return builder; },
    /**
     * A finish a skin may put on what it inherits: fn(builder, {table, id,
     * skin, from, cfg}) -> builder (or null to keep it). A skin turns it on
     * with post: {name: cfg}. Finishes must return pure builders.
     */
    definePost: function (name, fn) { posts[name] = fn; reset(); },
    /** Bumped whenever an answer of resolve may have changed (for callers that cache resolved builders). */
    version: function () { return version; },
    /**
     * Switch the art skin. Unknown ids are refused (false). Emits
     * 'skinChanged' (id, previous) after the caches are emptied; stores the
     * choice unless opts.keep.
     */
    set: function (id, opts) {
      var def = skins[id];
      if (!def) return false;
      if (active === def) return true;
      var prev = active ? active.id : null;
      active = def;
      reset();
      refreshPalette();
      if (G.sprites) { G.sprites.prefix = id + ':'; G.sprites.clear(); }
      // (stale: each cell shows its old look until the budget paints it again)
      if (G.render && G.render.flushTerrain) G.render.flushTerrain(true);
      if (!(opts && opts.keep) && G.prefs.get(PREF) !== id) G.prefs.set(PREF, id);
      G.events.emit('skinChanged', id, prev);
      return true;
    },
  };

  // ---- the palette: G.gfx.PAL is the one object builders read, refilled on a switch
  var FLAT_PAL = {};
  for (var k in X.PAL) FLAT_PAL[k] = X.PAL[k];
  function refreshPalette() {
    for (var n in FLAT_PAL) {
      var v = SK.resolve('palette', n);
      X.PAL[n] = v === undefined ? FLAT_PAL[n] : v;
    }
  }

  // ---- skin 'flat': the game's own art (tables filled by the drawing modules)
  var FA = G.render.flatArt;
  SK.register('flat', { label: 'skin.art.flat', fallback: null, post: null, palette: FLAT_PAL, terrain: FA.terrain, fx: FA.fx });
  active = skins.flat;
  G.sprites.prefix = 'flat:';

  G.prefs.define(PREF, 'flat', function (v) { return typeof v === 'string' && v.length > 0 && v.length < 40; });
  // the stored choice, once the player's preferences are read (a skin no longer there leaves 'flat')
  G.events.on('pref', function (name, value) {
    if (name !== PREF) return;
    if (!SK.set(value, { keep: true })) SK.set('flat', { keep: true });
  });

  G.i18n.add({
    en: { 'skin.art.flat': 'Flat' },
    zh: { 'skin.art.flat': '扁平' },
  });
})();
