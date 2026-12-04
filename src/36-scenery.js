// 36-scenery.js -- scenery (G.scenery), sim half: the catalogue (content kind
// 'scenery'), placement and removal actions for single-tile pieces (whole
// tile or one quadrant), edge pieces (walls, fences, hedges) and multi-tile
// pieces, gardens that dry out and want watering, the scenery score used by
// ride ratings and guest happiness, park-wide totals, and the scatter helper
// that plants generated landscapes. SIM LAYER: no DOM access.
//
// Elements (all category 'scenery'):
//   {t: 'scenery',      z, top, k, q?, dir?, col?, w?, n?}
//        k = catalogue id; q = quadrant 0..3 (absent: the piece owns the tile
//        centre); w = garden water 0..100 (gardens only); n = 1: natural
//        (planted by a generator: no refund, no park value)
//   {t: 'scenery.wall', z, top, k, e, col?}        e = tile edge 0..3 (N E S W)
//   {t: 'scenery.big',  z, top, id, k, dir, col?, ox, oy, fw, fh, strips}
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, C = G.C, SF = M.SURF;

  var QX = [0.25, 0.75, 0.75, 0.25], QY = [0.25, 0.25, 0.75, 0.75];   // quadrant centres (= corner order)
  var WATER_SCORE = 1.5;        // score of one visible water tile
  var DRY_FACTOR = 0.25;        // share of its score a water piece keeps on a drained bed
  var SHORE_SCORE = 1;          // ... and of a dry tile beside one: a lake is worth building at
  var THIRSTY = 50, WILTED = 20;

  // ---------------------------------------------------------------- catalogue
  // def: {id, nameKey, cat, place, cost, h, score, refund, ...}
  //   cat    'tree' | 'plant' | 'ornament' | 'wall' | 'theme'  (window tabs)
  //   place  'tile' (one per tile) | 'quad' (one per quadrant) | 'wall' (tile edge) | 'big' (w x d tiles)
  //   h      clearance height in zu;  score  scenery value;  refund  share of cost returned on removal
  //   col    default colour: the piece is recolourable;  garden: dries out;  flat: needs a flat tile
  //   anim   number of animation frames (UI);  set  themed set id;  tier  research tier (0 = from the start)
  //   unlock id of another piece: this one is not researched by itself, it comes with that one
  //          (the pieces of a themed set arrive in groups, so a set does not take eighteen inventions)
  //   open   true: an edge piece with a way through (an arch, a gate). Any other edge piece is a barrier
  //          and cannot stand across a footpath (walkers do not look at edge pieces: see checkPlace)
  //   water  true: stands in water, at the water level (a tile or quarter whose ground is under water);
  //          'any': in water or on land
  function add(id, cat, place, cost, h, score, x) {
    var d = { id: id, nameKey: 'scenery.item.' + id, cat: cat, place: place, cost: cost, h: h, score: score, refund: 0.5 };
    if (x) for (var k in x) d[k] = x[k];
    if (d.tier) d.research = { category: 'scenery', tier: d.tier };
    return G.content.register('scenery', d);
  }
  // trees
  add('tree.oak', 'tree', 'tile', 3500, 12, 5);
  add('tree.maple', 'tree', 'tile', 4000, 12, 6);
  add('tree.birch', 'tree', 'quad', 3000, 11, 4);
  add('tree.pine', 'tree', 'quad', 2800, 11, 4);
  add('tree.fir', 'tree', 'tile', 3600, 14, 5);
  add('tree.cypress', 'tree', 'quad', 3200, 12, 4);
  add('tree.palm', 'tree', 'quad', 4500, 12, 5);
  add('tree.cactus', 'tree', 'quad', 2500, 7, 3);
  add('tree.blossom', 'tree', 'tile', 5000, 10, 7);
  add('tree.willow', 'tree', 'tile', 4800, 11, 6);
  add('tree.bamboo', 'tree', 'quad', 2600, 9, 3);
  add('tree.apple', 'tree', 'tile', 4400, 10, 6);
  add('tree.snowfir', 'tree', 'quad', 3400, 12, 4);
  // shrubs and gardens
  add('shrub.box', 'plant', 'quad', 1500, 3, 2);
  add('shrub.rose', 'plant', 'quad', 2000, 3, 3, { col: '#ef6aa8' });
  add('shrub.fern', 'plant', 'quad', 1200, 2, 2);
  add('grass.pampas', 'plant', 'quad', 1400, 4, 2);
  add('bed.tulip', 'plant', 'tile', 4500, 2, 9, { garden: true, flat: true, col: '#e8483f' });
  add('bed.mixed', 'plant', 'tile', 4800, 2, 10, { garden: true, flat: true });
  add('bed.rose', 'plant', 'tile', 5600, 3, 12, { garden: true, flat: true, tier: 1 });
  add('bed.lavender', 'plant', 'quad', 1800, 2, 4, { garden: true });
  add('bed.sunflower', 'plant', 'tile', 5000, 5, 10, { garden: true, flat: true });
  add('bed.rock', 'plant', 'tile', 4200, 2, 8, { flat: true });
  add('bed.wild', 'plant', 'tile', 2600, 2, 6, { flat: true });
  // fountains, and what stands in a lake
  add('fountain.jet', 'water', 'tile', 9000, 8, 18, { flat: true, anim: 6 });
  add('fountain.tiered', 'water', 'tile', 16000, 10, 28, { flat: true, anim: 6, tier: 3 });
  add('fountain.pool', 'water', 'tile', 6000, 2, 12, { flat: true, anim: 6 });
  add('fountain.ring', 'water', 'tile', 12000, 7, 22, { flat: true, anim: 6 });
  add('water.jet', 'water', 'tile', 7000, 12, 16, { water: true, anim: 6 });
  add('water.arcs', 'water', 'tile', 8000, 6, 15, { water: true, anim: 6 });
  add('water.ducks', 'water', 'tile', 3800, 4, 7, { water: true });
  add('water.lily', 'water', 'quad', 800, 1, 1.5, { water: true });
  add('water.reeds', 'water', 'quad', 900, 4, 1.5, { water: 'any' });
  add('water.buoy', 'water', 'quad', 1200, 3, 1.5, { water: true, col: '#e8483f' });
  // ornaments
  add('statue.bronze', 'ornament', 'quad', 7000, 8, 14);
  add('statue.modern', 'ornament', 'tile', 9500, 9, 16, { col: '#e8483f', tier: 2 });
  add('clock.post', 'ornament', 'quad', 6000, 9, 10);
  add('topiary.tiers', 'ornament', 'quad', 5000, 7, 9, { tier: 1 });
  add('topiary.spiral', 'ornament', 'quad', 5500, 8, 10, { tier: 2 });
  add('urn', 'ornament', 'quad', 2500, 4, 5, { col: '#f6c93a' });
  add('obelisk', 'ornament', 'quad', 6500, 12, 11, { tier: 3 });
  add('boulder', 'ornament', 'quad', 1500, 3, 2);
  add('flag', 'ornament', 'quad', 2200, 12, 4, { col: '#3f7fe0' });
  add('lamp.globe', 'ornament', 'quad', 3000, 8, 5);
  add('lamp.stone', 'ornament', 'quad', 3400, 5, 6);
  add('sundial', 'ornament', 'quad', 4000, 3, 7);
  add('birdbath', 'ornament', 'quad', 2800, 3, 5);
  add('pavilion', 'ornament', 'big', 26000, 12, 48, { w: 2, d: 2, col: '#27b3a7' });
  // landmarks: the centre pieces of a park, bought late and one of each. Besides their scenery score,
  // every kind that stands in the park lifts the park-wide scenery figure (SC.parkScore).
  add('landmark.beacon', 'landmark', 'big', 480000, 36, 260, { w: 3, d: 3, landmark: 1, col: '#e8483f' });
  add('landmark.orrery', 'landmark', 'big', 850000, 26, 380, { w: 3, d: 3, landmark: 2 });
  add('landmark.glasshouse', 'landmark', 'big', 1400000, 24, 520, { w: 4, d: 3, landmark: 4, col: '#27b3a7' });
  // walls, fences, hedges (tile edges)
  add('hedge.low', 'wall', 'wall', 1200, 2, 1.5);
  add('hedge.tall', 'wall', 'wall', 2000, 5, 2.5, { tier: 1 });
  add('fence.timber', 'wall', 'wall', 800, 2, 1);
  add('fence.picket', 'wall', 'wall', 1000, 2, 1.5, { col: '#fbfaf5' });
  add('wall.brick', 'wall', 'wall', 1600, 3, 1.5);
  add('wall.bricktall', 'wall', 'wall', 2600, 5, 2, { tier: 2 });
  add('railing.iron', 'wall', 'wall', 1800, 3, 2, { tier: 1 });
  add('wall.stone', 'wall', 'wall', 1500, 2, 1.5);
  add('hedge.bloom', 'wall', 'wall', 1600, 3, 2.2, { col: '#ef6aa8' });
  add('hedge.arch', 'wall', 'wall', 3000, 7, 3, { open: true, unlock: 'hedge.tall' });
  add('fence.rope', 'wall', 'wall', 700, 2, 1);
  add('fence.bamboo', 'wall', 'wall', 1400, 4, 1.8);
  add('wall.planter', 'wall', 'wall', 2400, 3, 2.8, { col: '#f6c93a' });
  add('arch.brick', 'wall', 'wall', 3600, 8, 3, { open: true, unlock: 'wall.bricktall' });
  // themed sets: Clockwork Works, Coral Deep, Storybook Wood, Star Port
  add('gear.cogs', 'theme', 'quad', 4000, 5, 8, { set: 'gear', tier: 2 });
  add('gear.vent', 'theme', 'quad', 4500, 10, 8, { set: 'gear', tier: 2, anim: 6 });
  add('gear.boiler', 'theme', 'big', 22000, 12, 45, { set: 'gear', tier: 3, w: 2, d: 2 });
  add('gear.engine', 'theme', 'big', 52000, 22, 90, { set: 'gear', tier: 4, w: 3, d: 3 });
  add('gear.fence', 'theme', 'wall', 1900, 3, 2, { set: 'gear', unlock: 'gear.cogs' });
  add('gear.plates', 'theme', 'tile', 2400, 1, 5, { set: 'gear', unlock: 'gear.cogs', flat: true });
  add('gear.gauge', 'theme', 'quad', 3600, 6, 7, { set: 'gear', unlock: 'gear.vent' });
  add('gear.arch', 'theme', 'wall', 5200, 9, 5, { open: true, set: 'gear', unlock: 'gear.vent' });
  add('gear.turret', 'theme', 'tile', 12000, 13, 22, { set: 'gear', unlock: 'gear.boiler' });
  add('reef.coral', 'theme', 'quad', 3800, 5, 8, { set: 'reef', tier: 3, col: '#ef6aa8' });
  add('reef.shell', 'theme', 'quad', 4200, 4, 8, { set: 'reef', tier: 3 });
  add('reef.arch', 'theme', 'big', 20000, 11, 42, { set: 'reef', tier: 4, w: 2, d: 2 });
  add('reef.wreck', 'theme', 'big', 46000, 14, 80, { set: 'reef', tier: 5, w: 3, d: 2 });
  add('reef.fence', 'theme', 'wall', 1700, 3, 2, { set: 'reef', unlock: 'reef.coral' });
  add('reef.pool', 'theme', 'tile', 2600, 1, 5, { set: 'reef', unlock: 'reef.coral', flat: true });
  add('reef.anchor', 'theme', 'quad', 3400, 5, 7, { set: 'reef', unlock: 'reef.shell' });
  add('reef.gate', 'theme', 'wall', 4800, 9, 5, { open: true, set: 'reef', unlock: 'reef.shell' });
  add('reef.light', 'theme', 'tile', 13000, 15, 24, { set: 'reef', unlock: 'reef.arch', anim: 6 });
  add('story.shroom', 'theme', 'quad', 3500, 6, 8, { set: 'story', tier: 1, col: '#e8483f' });
  add('story.stump', 'theme', 'quad', 3000, 5, 7, { set: 'story', tier: 1 });
  add('story.cottage', 'theme', 'big', 24000, 13, 50, { set: 'story', tier: 2, w: 2, d: 2 });
  add('story.keep', 'theme', 'big', 56000, 24, 95, { set: 'story', tier: 3, w: 3, d: 3 });
  add('story.fence', 'theme', 'wall', 1500, 3, 2, { set: 'story', unlock: 'story.stump' });
  add('story.sign', 'theme', 'quad', 2800, 6, 6, { set: 'story', unlock: 'story.stump' });
  add('story.ring', 'theme', 'tile', 2200, 2, 5, { set: 'story', unlock: 'story.shroom', flat: true });
  add('story.gate', 'theme', 'wall', 4400, 9, 5, { open: true, set: 'story', unlock: 'story.shroom', col: '#ef6aa8' });
  add('story.well', 'theme', 'tile', 11000, 9, 20, { set: 'story', unlock: 'story.cottage' });
  add('star.crater', 'theme', 'tile', 3200, 2, 6, { set: 'star', tier: 4, flat: true });
  add('star.robot', 'theme', 'quad', 5000, 7, 10, { set: 'star', tier: 4, col: '#3cc4e8' });
  add('star.dish', 'theme', 'big', 23000, 12, 46, { set: 'star', tier: 5, w: 2, d: 2 });
  add('star.rocket', 'theme', 'big', 60000, 28, 100, { set: 'star', tier: 6, w: 3, d: 3 });
  add('star.pad', 'theme', 'tile', 2600, 1, 5, { set: 'star', unlock: 'star.crater', flat: true });
  add('star.gate', 'theme', 'wall', 5400, 9, 5, { open: true, set: 'star', unlock: 'star.crater' });
  add('star.fence', 'theme', 'wall', 2000, 3, 2, { set: 'star', unlock: 'star.robot', col: '#3cc4e8' });
  add('star.dome', 'theme', 'tile', 12500, 7, 22, { set: 'star', unlock: 'star.robot' });
  add('star.beacon', 'theme', 'quad', 4200, 13, 8, { set: 'star', unlock: 'star.dish', anim: 6 });

  function defOf(el) { return el && el.k ? G.content.get('scenery', el.k) : null; }
  // May the park build this piece? A piece with `unlock` comes with the piece it names.
  function available(id) {
    var d = G.content.get('scenery', id);
    return !!d && G.content.available('scenery', d.unlock || d.id);
  }
  // Water level in zu where the point (fx, fy) of tile i is under visible water, else 0.
  function wetAt(i, fx, fy) {
    var w = M.water[i];
    return w > M.base[i] && w > M.surfaceZ(fx, fy) + 1e-6 ? w : 0;
  }
  // ... and the same for the spot a small piece stands on
  function wetOf(el, x, y) {
    var q = el.q;
    return wetAt(y * M.W + x, q === undefined ? x + 0.5 : x + QX[q], q === undefined ? y + 0.5 : y + QY[q]);
  }
  function isMine(el) { return el.t === 'scenery' || el.t === 'scenery.wall' || el.t === 'scenery.big'; }
  function colour(d, col) { return d.col && typeof col === 'string' && /^#[0-9a-fA-F]{6}$/.test(col) && col !== d.col ? col : null; }

  // ------------------------------------------------------------ element types
  function removeHook(x, y, el, opts) { return SC.remove({ x: x, y: y, el: el }, opts); }
  M.registerElementType('scenery', {
    category: 'scenery', nameKey: 'scenery.name', remove: removeHook,
    coexist: function (el, q) { return q.t === 'scenery.wall'; },
    // tile and quarter pieces give way to a path, a ride or a track (M.clearsScenery); a piece of scenery
    // does not clear another
    yields: function () { return true; },
  });
  M.registerElementType('scenery.wall', {
    category: 'scenery', nameKey: 'scenery.name', remove: removeHook,
    // An edge piece shares its tile with paths and small scenery; rides, shops and big pieces need it gone.
    coexist: function (el, q) { return q.t === 'path' || q.t === 'scenery' || q.t === 'scenery.wall'; },
  });
  M.registerElementType('scenery.big', { category: 'scenery', nameKey: 'scenery.name', remove: removeHook });

  // ------------------------------------------------------- placement / removal
  // PURE: validate and price a placement. args: {id, x, y, q?, e?, dir?, col?}
  function checkPlace(a, opts) {
    var d = G.content.get('scenery', a.id);
    if (!d) return G.fail('err.badValue');
    if (!opts.free && !available(d.id)) return G.fail('scenery.err.locked');
    var x = a.x, y = a.y;
    if (!M.inBounds(x, y)) return G.fail('err.offMap');
    var io = !!opts.ignoreOwnership, r, z;
    if (d.place === 'wall') {
      var e = a.e & 3, za = M.cornerZ(x, y, e), zb = M.cornerZ(x, y, (e + 1) & 3);
      z = Math.min(za, zb);
      r = M.checkFree(x, y, z, Math.max(za, zb) + d.h, {
        t: 'scenery.wall', ignoreTerrain: true, ignoreOwnership: io,
        ignore: function (o) { return o.t === 'scenery.wall' ? o.e !== e : (o.t === 'scenery' || o.t === 'path'); },
      });
      if (!r.ok) return r;
      // A wall, a fence or a hedge would stand across the footpath that runs over this edge, and the
      // guests would walk through it: only a piece with a way through (an arch, a gate) may.
      if (!d.open && pathCrosses(x, y, e, z, Math.max(za, zb) + d.h)) return G.fail('scenery.err.acrossPath');
      // one piece per edge, whichever of the two tiles it was placed from
      if (M.findElement(x, y, function (o) { return o.t === 'scenery.wall' && o.e === e; }) ||
        M.findElement(x + G.DX[e], y + G.DY[e], function (o) { return o.t === 'scenery.wall' && o.e === ((e + 2) & 3); })) {
        return G.fail('err.obstructed');
      }
      return G.ok(d.cost, { def: d, z: z, top: Math.max(za, zb) + d.h, e: e });
    }
    if (d.place === 'big') {
      var s = M.rotSize(d.w, d.d, a.dir | 0);
      z = M.minZ(x, y);
      for (var ty = y; ty < y + s.h; ty++) {
        for (var tx = x; tx < x + s.w; tx++) {
          if (!M.inBounds(tx, ty)) return G.fail('err.offMap');
          if (!M.isFlat(tx, ty) || M.minZ(tx, ty) !== z) return G.fail('scenery.err.needLevel', null, { x: tx, y: ty });
        }
      }
      r = M.checkFreeRect(x, y, s.w, s.h, z, z + d.h, { t: 'scenery.big', ignoreOwnership: io });
      if (!r.ok) return r;
      return G.ok(d.cost, { def: d, z: z, top: z + d.h, rect: { x: x, y: y, w: s.w, h: s.h } });
    }
    var quad = d.place === 'quad', q = quad ? a.q & 3 : -1;
    if (d.flat && !M.isFlat(x, y)) return G.fail('scenery.err.needFlat');
    var fx = quad ? x + QX[q] : x + 0.5, fy = quad ? y + QY[q] : y + 0.5, wet = d.water ? wetAt(y * M.W + x, fx, fy) : 0;
    if (d.water === true && !wet) return G.fail('scenery.err.needWater');
    z = wet || Math.floor(M.surfaceZ(fx, fy) + 1e-6);
    r = M.checkFree(x, y, M.minZ(x, y), z + d.h, {
      t: 'scenery', ignoreTerrain: true, ignoreOwnership: io, allowWater: !!wet,
      ignore: function (o) { return o.t === 'scenery.wall' || (quad && o.t === 'scenery' && o.q !== undefined && o.q !== q); },
    });
    if (!r.ok) return r;
    return G.ok(d.cost, { def: d, z: z, top: z + d.h, q: q });
  }
  // Does a footpath (or a queue line) of tile (x, y) go over the tile's edge e to the next tile, at
  // a height an edge piece from z0 to z1 would stand in?
  function pathCrosses(x, y, e, z0, z1) {
    var l = M.elementsAt(x, y);
    for (var k = 0; k < l.length; k++) {
      var o = l[k];
      if (o.t === 'path' && (((o.con | (o.con >> 4)) >> e) & 1) && o.z < z1 && (o.top === undefined ? o.z + 1 : o.top) > z0 - 2) return true;
    }
    return false;
  }
  // The other half of that rule: a footpath laid through a standing fence takes the fence away (for
  // its removal price, as building clears small scenery in its way). It is done when the path has
  // found its links: only then is it known which edges it crosses. An arch or a gate stays.
  G.events.on('action', function (name, a, r) {
    if (name !== 'path.place' || !r || !r.ok || !r.el) return;
    var el = r.el, con = el.con | (el.con >> 4), top = el.top === undefined ? el.z + 1 : el.top;
    for (var e = 0; e < 4; e++) {
      if (!((con >> e) & 1)) continue;
      for (var side = 0; side < 2; side++) {
        var x = side ? a.x + G.DX[e] : a.x, y = side ? a.y + G.DY[e] : a.y, ee = side ? (e + 2) & 3 : e;
        if (!M.inBounds(x, y)) continue;
        var w = M.findElement(x, y, function (o) { return o.t === 'scenery.wall' && o.e === ee; }), d = w ? defOf(w) : null;
        if (w && d && !d.open && w.z < top && w.z + d.h > el.z - 2) SC.remove({ x: x, y: y, el: w }, { ignoreOwnership: true });
      }
    }
  });
  // Put the checked piece on the map. natural: planted by a generator.
  // at: the tick a player bought it (the park value phases it in); a scenario's own pieces have none.
  function build(a, r, natural, at) {
    var d = r.def, col = colour(d, a.col), el;
    if (d.place === 'big') {
      el = { t: 'scenery.big', z: r.z, top: r.top, id: G.newId(), k: d.id, dir: a.dir & 3 };
      if (at !== undefined) el.at = at;
      if (col) el.col = col;
      r.id = el.id;
      r.parts = M.addRect(r.rect.x, r.rect.y, r.rect.w, r.rect.h, el);
      return;
    }
    if (d.place === 'wall') el = { t: 'scenery.wall', z: r.z, top: r.top, k: d.id, e: r.e };
    else {
      el = { t: 'scenery', z: r.z, top: r.top, k: d.id };
      if (r.q >= 0) el.q = r.q;
      if (a.dir & 3) el.dir = a.dir & 3;
      if (d.garden) el.w = 100;
      if (natural) el.n = 1;
    }
    if (at !== undefined) el.at = at;
    if (col) el.col = col;
    r.el = M.addElement(a.x, a.y, el);
    if (d.garden) { gardens.push({ x: a.x, y: a.y, el: el }); gardensNew = true; }
  }
  function findTarget(a) {
    var l = M.elementsAt(a.x, a.y);
    if (a.el) return l.indexOf(a.el) >= 0 && isMine(a.el) ? a.el : null;
    for (var k = l.length - 1; k >= 0; k--) {
      var el = l[k];
      if (!isMine(el)) continue;
      if (a.id !== undefined) { if (el.id === a.id) return el; continue; }
      if (a.e !== undefined) { if (el.t === 'scenery.wall' && el.e === a.e) return el; continue; }
      if (a.q !== undefined) { if (el.t === 'scenery' && (el.q === undefined || el.q === a.q)) return el; continue; }
      return el;
    }
    return null;
  }

  // Call fn on the element, or on every part of a big piece, and repaint.
  function eachPart(x, y, el, fn) {
    if (el.t !== 'scenery.big') { fn(el); M.changed(x, y, x, y, false, true); return; }
    var x0 = x - el.ox, y0 = y - el.oy;
    for (var ty = y0; ty < y0 + el.fh; ty++) {
      for (var tx = x0; tx < x0 + el.fw; tx++) {
        var p = M.findElement(tx, ty, function (o) { return o.t === 'scenery.big' && o.id === el.id; });
        if (p) fn(p);
      }
    }
    M.changed(x0, y0, x0 + el.fw - 1, y0 + el.fh - 1, false, true);
  }

  // ------------------------------------------------------------------ gardens
  var gardens = [];             // [{x, y, el}] every garden element on the map (cache)
  // The list is kept in map order. (It used to be in the order the gardens were planted until a save
  // was loaded, and in map order after: a handyman between two thirsty beds watered the first on the
  // list, so a loaded game and the game it was saved from went different ways.)
  var gardensNew = false;
  function gardenList() {
    if (gardensNew) rebuildGardens();
    return gardens;
  }
  function rebuildGardens() {
    gardens = []; gardensNew = false;
    M.forEachElement(function (el, x, y) { if (el.t === 'scenery' && el.w !== undefined) gardens.push({ x: x, y: y, el: el }); });
  }
  function bucket(w) { return w >= THIRSTY ? 0 : w >= WILTED ? 1 : 2; }

  // -------------------------------------------------------------- score cache
  // Per-tile score and value plus a summed-area table, refreshed lazily for
  // the rectangle that changed since the last query.
  var tileScore = [], tileValue = [], tileMark = [], integ = [], dirtyAll = true, dirty = null;
  var tileFountain = null, fountainGrid = null, fountainDirty = true;
  var totals = { count: 0, score: 0, value: 0, landmarks: 0 };
  var extraScore = {};          // element type -> fn(el, x, y) -> score (other modules)
  function markDirty(x0, y0, x1, y1) {
    if (dirtyAll) return;
    if (!dirty) dirty = { x0: x0, y0: y0, x1: x1, y1: y1 };
    else {
      if (x0 < dirty.x0) dirty.x0 = x0;
      if (y0 < dirty.y0) dirty.y0 = y0;
      if (x1 > dirty.x1) dirty.x1 = x1;
      if (y1 > dirty.y1) dirty.y1 = y1;
    }
  }
  // (water that comes or goes changes the shore tiles round it too)
  G.events.on('mapChanged', function (e) { var m = e.terrain ? 1 : 0; markDirty(e.x0 - m, e.y0 - m, e.x1 + m, e.y1 + m); });
  G.events.on('mapReset', function () { dirtyAll = true; fountainDirty = true; });
  function elementScore(el, x, y) {
    if (isMine(el)) {
      var d = G.content.get('scenery', el.k);
      if (!d) return 0;
      var s = el.t === 'scenery.big' ? d.score / (d.w * d.d) : d.score;
      if (el.w !== undefined) s *= el.w >= THIRSTY ? 1 : el.w >= WILTED ? 0.6 : 0.25;
      // a lake jet or a lily pad on the bed of a drained pond is a sorry sight
      if (d.water === true && el.t === 'scenery' && !wetOf(el, x, y)) s *= DRY_FACTOR;
      return s;
    }
    var fn = extraScore[el.t];
    return fn ? +fn(el, x, y) || 0 : 0;
  }
  function recalcTile(x, y) {
    var i = y * M.W + x, l = M.els[i], W = M.W, s = 0, v = 0, mark = 0, fnt = 0;
    if (M.water[i] > M.base[i]) s = WATER_SCORE;
    else if ((x > 0 && M.water[i - 1] > M.base[i - 1]) || (x < W - 1 && M.water[i + 1] > M.base[i + 1]) ||
      (y > 0 && M.water[i - W] > M.base[i - W]) || (y < M.H - 1 && M.water[i + W] > M.base[i + W])) s = SHORE_SCORE;
    if (l) {
      for (var k = 0; k < l.length; k++) {
        var el = l[k];
        s += elementScore(el, x, y);
        if ((el.t === 'scenery' || el.t === 'scenery.big') && String(el.k).indexOf('fountain') === 0) fnt = 1;
        if (M.own[i] === 1 && isMine(el) && !el.n) {
          var d = G.content.get('scenery', el.k);
          if (d) v += el.t === 'scenery.big' ? d.cost / (d.w * d.d) : d.cost;
          if (d && d.landmark && !el.ox && !el.oy) mark |= d.landmark;
        }
      }
    }
    tileScore[i] = s;
    tileValue[i] = v;
    tileMark[i] = mark;
    if (tileFountain[i] !== fnt) { tileFountain[i] = fnt; fountainDirty = true; }
  }
  function rebuildFountainGrid(W, H) {
    fountainGrid.fill(0);
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        if (!tileFountain[y * W + x]) continue;
        var fy0 = y > 2 ? y - 2 : 0, fy1 = y + 2 < H ? y + 2 : H - 1;
        var fx0 = x > 2 ? x - 2 : 0, fx1 = x + 2 < W ? x + 2 : W - 1;
        for (var fy = fy0; fy <= fy1; fy++) {
          var rowOff = fy * W;
          for (var fx = fx0; fx <= fx1; fx++) fountainGrid[rowOff + fx] = 1;
        }
      }
    }
    fountainDirty = false;
  }
  // The summed-area table and the totals are made row by row from the top: rows above the
  // first tile whose figures changed come out as they were, so only that row and the ones below
  // it are made again, from the running totals kept at the start of every row (run*: the same
  // sums in the same order, so the same figures to the last bit), and nothing at all when no
  // figure changed. A guest's mood update reads the table, and something on the map changes
  // about every other tick: mostly litter on a path, which scores nothing.
  var runScore = [], runValue = [], runCount = [], runMarks = [];
  function refresh() {
    if (!dirtyAll && !dirty) return;
    var W = M.W, H = M.H, x, y, w1 = W + 1;
    if (dirtyAll || tileScore.length !== W * H) {
      tileScore = new Array(W * H);
      tileValue = new Array(W * H);
      tileMark = new Array(W * H);
      tileFountain = new Uint8Array(W * H);
      fountainGrid = new Uint8Array(W * H);
      fountainDirty = true;
      integ = new Float64Array(w1 * (H + 1));
      runScore = new Array(H + 1); runValue = new Array(H + 1); runCount = new Array(H + 1); runMarks = new Array(H + 1);
      runScore[0] = 0; runValue[0] = 0; runCount[0] = 0; runMarks[0] = 0;
      dirty = { x0: 0, y0: 0, x1: W - 1, y1: H - 1 };
    }
    var from = H, all = dirty.x0 <= 0 && dirty.y0 <= 0 && dirty.x1 >= W - 1 && dirty.y1 >= H - 1;
    for (y = Math.max(0, dirty.y0); y <= Math.min(H - 1, dirty.y1); y++) {
      for (x = Math.max(0, dirty.x0); x <= Math.min(W - 1, dirty.x1); x++) {
        var t = y * W + x, s0 = tileScore[t], v0 = tileValue[t], m0 = tileMark[t];
        recalcTile(x, y);
        if (y < from && (!Object.is(s0, tileScore[t]) || !Object.is(v0, tileValue[t]) || m0 !== tileMark[t])) from = y;
      }
    }
    if (fountainDirty) rebuildFountainGrid(W, H);
    if (all) from = 0;
    if (from >= H) { dirty = null; dirtyAll = false; return; }
    var score = runScore[from], value = runValue[from], count = runCount[from], marks = runMarks[from];
    for (y = from; y < H; y++) {
      var row = 0;
      runScore[y] = score; runValue[y] = value; runCount[y] = count; runMarks[y] = marks;
      integ[(y + 1) * w1] = 0;
      for (x = 0; x < W; x++) {
        var i = y * W + x;
        row += tileScore[i];
        integ[(y + 1) * w1 + x + 1] = integ[y * w1 + x + 1] + row;
        value += tileValue[i];
        if (tileValue[i] > 0) count++;
        marks |= tileMark[i];
      }
      score += row;
    }
    runScore[H] = score; runValue[H] = value; runCount[H] = count; runMarks[H] = marks;
    totals = { count: count, score: score, value: Math.round(value), landmarks: (marks & 1) + ((marks >> 1) & 1) + ((marks >> 2) & 1) };
    dirty = null;
    dirtyAll = false;
  }

  // Reeds and water lilies where fresh water is shallow: the last entry of a style's recipe.
  var SHALLOWS = { ids: [{ id: 'water.reeds', w: 3 }, { id: 'water.lily', w: 2 }], density: 0.14, perTile: 2, water: true, maxDepth: 3, clump: 0.6, scale: 9, ownedFactor: 1 };

  var SC = G.scenery = {
    CATS: ['tree', 'plant', 'ornament', 'water', 'wall', 'theme', 'landmark'],
    SETS: ['gear', 'reef', 'story', 'star'],
    QX: QX, QY: QY,
    THIRSTY: THIRSTY, WILTED: WILTED,
    WATER_SCORE: WATER_SCORE, SHORE_SCORE: SHORE_SCORE, DRY_FACTOR: DRY_FACTOR,
    /** Catalogue def of a scenery element (or null). */
    defOf: defOf,
    /** May the park build this piece now? (A piece with `unlock` comes with the piece it names.) */
    available: available,
    /** Does this element stand in water, following its level (a lily pad, a lake jet)? */
    floats: function (el) { var d = el && el.t === 'scenery' ? defOf(el) : null; return !!(d && d.water); },
    /**
     * The water of these tiles has moved: pieces that stand in water follow
     * it to the new level, or come to rest on the bed of a drained pond.
     * tiles: [{x, y}]. Called by the terrain actions.
     */
    settle: function (tiles) {
      for (var n = 0; n < tiles.length; n++) {
        var x = tiles[n].x, y = tiles[n].y, l = M.elementsAt(x, y), moved = false;
        for (var k = l.length - 1; k >= 0; k--) {
          var el = l[k], d = SC.floats(el) ? defOf(el) : null;
          if (!d) continue;
          var q = el.q, fx = q === undefined ? x + 0.5 : x + QX[q], fy = q === undefined ? y + 0.5 : y + QY[q];
          var wet = wetAt(y * M.W + x, fx, fy), z = wet || Math.floor(M.surfaceZ(fx, fy) + 1e-6);
          // wild water plants do not outlive their water; what the park bought stays where it stood
          if (!wet && el.n && d.water === true) { M.removeElement(x, y, el); continue; }
          if (z !== el.z) { el.z = z; el.top = z + d.h; moved = true; }
        }
        if (moved) M.resortTile(x, y);
      }
    },
    /** Catalogue defs, optionally of one category (registration order). */
    list: function (cat) {
      var all = G.content.list('scenery');
      return cat ? all.filter(function (d) { return d.cat === cat; }) : all.slice();
    },
    isScenery: isMine,

    /**
     * Place a piece. args: {id, x, y, q?, e?, dir?, col?}
     *   'tile' pieces: (x, y);  'quad' pieces: plus q = quadrant 0..3 (NW NE SE SW)
     *   'wall' pieces: plus e = tile edge 0..3 (N E S W)
     *   'big' pieces: (x, y) = min corner of the footprint, dir 0..3 (odd swaps w and d)
     * Result: {el} or {parts, id, rect}, z, top, def. opts.free also skips the
     * research check; opts.ignoreOwnership for land outside the park.
     */
    place: G.defineAction('scenery.place', {
      category: 'landscaping',
      check: checkPlace,
      apply: function (a, r, opts) {
        build(a, r, false, opts && opts.free ? undefined : G.state.clock.tick);
        G.state.scenery.placed++;
        G.sfx('build', { x: a.x + 0.5, y: a.y + 0.5 });
      },
      where: function (a, r) {
        if (r.rect) return { x: r.rect.x + r.rect.w / 2, y: r.rect.y + r.rect.h / 2, z: r.top };
        return { x: a.x + 0.5, y: a.y + 0.5, z: r.top };
      },
    }),

    /**
     * Remove a piece and refund def.refund of its price (nothing for natural
     * vegetation). args: {x, y} plus one of el (the element), id (big piece),
     * e (wall on that edge), q (piece in that quadrant, or the tile's centre
     * piece); with none of them the topmost scenery element of the tile.
     */
    remove: G.defineAction('scenery.remove', {
      category: 'landscaping',
      check: function (a, opts) {
        if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
        var el = findTarget(a);
        if (!el) return G.fail('err.nothingHere');
        if (!opts.ignoreOwnership && !M.mayAlter(a.x, a.y, el)) return M.ownFail(a.x, a.y);
        var d = defOf(el);
        // a scenario may protect the trees that grew on its land (not the player's own planting)
        if (el.n && d && d.cat === 'tree' && !opts.free && G.scenarios && G.scenarios.rule('keepTrees')) return G.fail('scn.err.keepTrees');
        return G.ok(d && !el.n ? -Math.round(d.cost * d.refund) : 0, { el: el, def: d });
      },
      apply: function (a, r) {
        var el = r.el;
        if (el.t === 'scenery.big') M.removeRect(a.x, a.y, el, function (o) { return o.t === 'scenery.big' && o.id === el.id; });
        else M.removeElement(a.x, a.y, el);
        if (el.w !== undefined) for (var n = gardens.length - 1; n >= 0; n--) if (gardens[n].el === el) gardens.splice(n, 1);
        G.state.scenery.removed++;
        G.sfx('remove', { x: a.x + 0.5, y: a.y + 0.5 });
      },
    }),

    /**
     * Repaint a recolourable piece (def.col). args: {x, y, col} plus the
     * target as for remove (el | id | e | q). col: '#rrggbb'; the default
     * colour clears the override. Free. Result: {el, def}.
     */
    recolour: G.defineAction('scenery.recolour', {
      category: 'landscaping',
      check: function (a, opts) {
        if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
        var el = findTarget(a);
        if (!el) return G.fail('err.nothingHere');
        if (!opts.ignoreOwnership && !M.mayAlter(a.x, a.y, el)) return M.ownFail(a.x, a.y);
        var d = defOf(el);
        if (!d || !d.col) return G.fail('scenery.err.noColour');
        if (typeof a.col !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(a.col)) return G.fail('err.badValue');
        return G.ok(0, { el: el, def: d });
      },
      apply: function (a, r) {
        var col = colour(r.def, a.col);
        eachPart(a.x, a.y, r.el, function (p) { if (col) p.col = col; else delete p.col; });
      },
    }),

    /**
     * Turn a piece a quarter turn clockwise where it stands. Single pieces
     * turn in place; a big piece with an oblong footprint turns half way
     * round (its footprint stays); an edge piece moves to the next free edge
     * of its tile. args: {x, y} plus the target as for remove. Free.
     * Result: {el, def, dir} or {el, def, e, z, top} for edge pieces.
     */
    rotate: G.defineAction('scenery.rotate', {
      category: 'landscaping',
      check: function (a, opts) {
        if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
        var el = findTarget(a);
        if (!el) return G.fail('err.nothingHere');
        if (!opts.ignoreOwnership && !M.mayAlter(a.x, a.y, el)) return M.ownFail(a.x, a.y);
        var d = defOf(el);
        if (!d) return G.fail('err.badValue');
        if (el.t === 'scenery.wall') {
          for (var k = 1; k < 4; k++) {
            var r = checkPlace({ id: d.id, x: a.x, y: a.y, e: (el.e + k) & 3 }, { free: true, ignoreOwnership: !!opts.ignoreOwnership });
            if (r.ok) return G.ok(0, { el: el, def: d, e: r.e, z: r.z, top: r.top });
          }
          return G.fail('scenery.err.noEdge');
        }
        var step = el.t === 'scenery.big' && d.w !== d.d ? 2 : 1;
        return G.ok(0, { el: el, def: d, dir: ((el.dir | 0) + step) & 3 });
      },
      apply: function (a, r) {
        var el = r.el;
        if (el.t === 'scenery.wall') {
          el.e = r.e; el.z = r.z; el.top = r.top;
          M.resortTile(a.x, a.y);
          return;
        }
        eachPart(a.x, a.y, el, function (p) { if (r.dir || p.t === 'scenery.big') p.dir = r.dir; else delete p.dir; });
      },
    }),

    /**
     * Scenery value around a tile: the sum of the scores of all scenery within
     * the square of `radius` tiles (default 3) around (x, y), plus 1.5 per
     * visible water tile. Typical: a tree 3..7, a flower bed 9..12 (less when
     * dry), a fountain 18..28, a big themed piece 40..100. O(1) per call.
     */
    scoreAt: function (x, y, radius) {
      refresh();
      var r = radius === undefined ? 3 : Math.max(0, radius | 0), W = M.W, H = M.H;
      x = Math.floor(x); y = Math.floor(y);
      var x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1);
      if (x0 >= x1 || y0 >= y1) return 0;
      var w1 = W + 1;
      return integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0] + integ[y0 * w1 + x0];
    },
    /**
     * How a guest standing on tile (x, y) feels about the scenery there: 0
     * nothing to it, 1 pleasant (happier), 2 lovely (happier still, and he says
     * so). The 5 x 5 tiles round him against SC.FEEL; the guests module's mood
     * update uses the same square and the same two marks, and the scenery
     * window shows this to the player.
     */
    FEEL: { radius: 2, pleasant: 12, lovely: 40 },
    feelAt: function (x, y) {
      var v = SC.scoreAt(x, y, SC.FEEL.radius);
      return v >= SC.FEEL.lovely ? 2 : v >= SC.FEEL.pleasant ? 1 : 0;
    },
    /** Score of one tile (same scale as scoreAt). */
    tileScore: function (x, y) { refresh(); return M.inBounds(x, y) ? tileScore[y * M.W + x] : 0; },
    /** Is there a fountain scenery element within Chebyshev distance 2 (5x5 grid) of tile (x, y)? */
    fountainNear: function (x, y) { refresh(); return M.inBounds(x, y) ? !!fountainGrid[y * M.W + x] : false; },
    /**
     * Park-wide figures: {count, score, value, landmarks}. score = whole map; count and
     * value (cents, full purchase price) = player-built pieces on owned land;
     * landmarks = kinds of landmark among them.
     */
    totals: function () { refresh(); return totals; },
    /**
     * The park-wide scenery figure 0..1 that the park rating and the worth of
     * a visit read: what the park has spent on scenery ($15,000 worth reaches
     * about 0.63), and every kind of landmark standing on the park's land
     * closes half of what is missing to 1 (SC.LANDMARK_LIFT).
     */
    LANDMARK_LIFT: 0.5,
    parkScore: function () {
      refresh();
      var base = 1 - Math.exp(-totals.value / 1500000);
      return base + (1 - base) * (1 - Math.pow(1 - SC.LANDMARK_LIFT, totals.landmarks));
    },
    /**
     * What the scenery the park owns adds to the park value, in cents: what it
     * would fetch if sold (def.refund of the price), phased in over
     * VALUE_PHASE_IN after it was bought. totals().value (the full price) is
     * the park's spending on scenery, which the rating reads; counting that as
     * worth let a park buy its value target in the last month on credit and
     * sell half of it back afterwards. Pieces a scenario set up count at once.
     */
    VALUE_PHASE_IN: 30 * C.TICKS_PER_DAY,
    parkValue: function () {
      var W = M.W, H = M.H, now = G.state.clock.tick, span = SC.VALUE_PHASE_IN, v = 0;
      for (var i = 0; i < W * H; i++) {
        var l = M.els[i];
        if (!l || M.own[i] !== 1) continue;
        for (var k = 0; k < l.length; k++) {
          var el = l[k];
          if (el.n || !isMine(el)) continue;
          var d = G.content.get('scenery', el.k);
          if (!d) continue;
          var c = (el.t === 'scenery.big' ? d.cost / (d.w * d.d) : d.cost) * (d.refund === undefined ? 1 : d.refund);
          if (el.at !== undefined && now - el.at < span) c *= Math.max(0, now - el.at) / span;
          v += c;
        }
      }
      return Math.round(v);
    },
    /** Let another element type count as scenery: fn(el, x, y) -> score. */
    registerScore: function (type, fn) { extraScore[type] = fn; dirtyAll = true; },

    // ---- gardens (for the staff module)
    /** All garden elements: [{x, y, el}] (live list, do not mutate). el.w = water 0..100. */
    gardens: function () { return gardenList(); },
    /** Does this element want watering (a garden below 50)? */
    needsWater: function (el) { return !!el && el.w !== undefined && el.w < THIRSTY; },
    /** Water a garden element at tile (x, y): full again. Returns true if it changed. */
    water: function (el, x, y) {
      if (!el || el.w === undefined || el.w >= 100) return false;
      var b = bucket(el.w);
      el.w = 100;
      if (b !== 0) {
        if (x === undefined) { for (var n = 0; n < gardens.length; n++) if (gardens[n].el === el) { x = gardens[n].x; y = gardens[n].y; break; } }
        if (x === undefined) dirtyAll = true; else markDirty(x, y, x, y);
      }
      return true;
    },
    /** Nearest garden wanting water within maxDist tiles of (x, y): {x, y, el, dist} or null. */
    nearestThirsty: function (x, y, maxDist) {
      var best = null, bd = maxDist === undefined ? Infinity : maxDist;
      gardenList();
      for (var n = 0; n < gardens.length; n++) {
        var g = gardens[n];
        if (g.el.w >= THIRSTY) continue;
        var d = Math.abs(g.x + 0.5 - x) + Math.abs(g.y + 0.5 - y);
        if (d < bd) { bd = d; best = g; }
      }
      return best ? { x: best.x, y: best.y, el: best.el, dist: bd } : null;
    },

    /**
     * Plant pieces at random (setup phase; free, ignores ownership, marks the
     * elements natural). Uses its own RNG. p:
     *   ids       catalogue ids (single-tile pieces), or [{id, w}] with weights
     *   density   chance per tile and try, 0..1 (default 0.1)
     *   perTile   tries per tile (default 1; up to 4 makes sense for 'quad' pieces)
     *   seed      (default 1)
     *   rect      {x0, y0, x1, y1} (default: the whole map)
     *   surf      allowed surface ids (default: any)
     *   clump     0 = even, 1 = strongly clustered (default 0);  scale = noise cells (default 6)
     *   own       'any' (default) | 'owned' | 'outside'
     *   ownedFactor  density multiplier on owned land (default 1)
     *   minZ, maxZ   limits on the tile's lowest corner (zu)
     *   avoid     fn(x, y) -> true to keep a tile clear
     *   water     true: plant in water only (pieces with `water`), where it is at most
     *             maxDepth zu deep (default 3: the shallows). Without it water is skipped.
     * @returns {number} pieces planted
     */
    scatter: function (p) {
      var rng = G.makeRng(((p.seed === undefined ? 1 : p.seed) | 0) ^ 0x51ed270b), W = M.W, H = M.H;
      var rc = p.rect || { x0: 0, y0: 0, x1: W - 1, y1: H - 1 };
      var items = [], total = 0, n;
      for (n = 0; n < p.ids.length; n++) {
        var it = typeof p.ids[n] === 'string' ? { id: p.ids[n], w: 1 } : p.ids[n], d = G.content.get('scenery', it.id);
        if (d && (d.place === 'tile' || d.place === 'quad')) { items.push({ id: it.id, w: it.w || 1 }); total += it.w || 1; }
      }
      if (!items.length) return 0;
      var density = p.density === undefined ? 0.1 : p.density, clump = Math.max(0, Math.min(1, p.clump || 0));
      var noise = clump > 0 ? G.mapgen.makeNoise(rng, p.scale || 6) : null;
      var tries = Math.max(1, Math.min(4, p.perTile | 0 || 1)), of = p.ownedFactor === undefined ? 1 : p.ownedFactor;
      var opts = { free: true, ignoreOwnership: true }, count = 0;
      M.batch(function () {
        for (var y = Math.max(0, rc.y0); y <= Math.min(H - 1, rc.y1); y++) {
          for (var x = Math.max(0, rc.x0); x <= Math.min(W - 1, rc.x1); x++) {
            var i = y * W + x, own = M.own[i];
            // The RNG is advanced the same way whatever the tile holds, so one
            // scatter does not shift the pattern of the next.
            for (var k = 0; k < tries; k++) {
              var roll = rng.float(), pick = rng.float() * total, q = rng.int(4), dir = rng.int(4);
              var depth = M.water[i] - M.base[i];
              if (p.water ? !(depth > 0 && depth <= (p.maxDepth === undefined ? 3 : p.maxDepth)) : depth > 0) continue;
              if (p.surf && p.surf.indexOf(M.surf[i]) < 0) continue;
              if (p.own === 'owned' ? own !== 1 : p.own === 'outside' ? own === 1 : false) continue;
              if ((p.minZ !== undefined && M.base[i] < p.minZ) || (p.maxZ !== undefined && M.base[i] > p.maxZ)) continue;
              var dens = density * (own === 1 ? of : 1);
              if (noise) {
                var t = Math.max(0, Math.min(1, (noise(x / W, y / H) - 0.42) / 0.2));
                dens *= (1 - clump) + clump * 1.8 * t * t * (3 - 2 * t);
              }
              if (roll >= dens || (p.avoid && p.avoid(x, y))) continue;
              var id = items[items.length - 1].id;
              for (n = 0; n < items.length; n++) { pick -= items[n].w; if (pick < 0) { id = items[n].id; break; } }
              var a = { id: id, x: x, y: y, q: q, dir: dir }, r = checkPlace(a, opts);
              if (r.ok) { build(a, r, true); count++; }
            }
          }
        }
      });
      return count;
    },

    /**
     * Vegetation recipes per map style (G.mapgen.STYLES, and 'classic' for the default sandbox map): lists of scatter params.
     * Fresh water (ponds, lakes, the river) grows reeds and water lilies in its shallows; the sea does not.
     */
    FLORA: {
      plains: [
        { ids: ['tree.oak', 'tree.birch', 'tree.apple', 'tree.maple'], density: 0.1, clump: 0.9, surf: [SF.GRASS, SF.MEADOW] },
        { ids: ['shrub.box', 'grass.pampas', 'shrub.fern'], density: 0.03, clump: 0.5, surf: [SF.GRASS, SF.MEADOW] },
        SHALLOWS,
      ],
      hills: [
        { ids: ['tree.oak', 'tree.pine', 'tree.birch'], density: 0.13, clump: 0.8, surf: [SF.GRASS] },
        { ids: ['tree.pine', 'tree.fir'], density: 0.1, clump: 0.6, surf: [SF.MEADOW, SF.ROCK] },
        { ids: ['boulder'], density: 0.03, surf: [SF.ROCK, SF.MEADOW] },
      ],
      lakeland: [
        { ids: ['tree.willow', 'tree.birch', 'tree.oak'], density: 0.12, clump: 0.8, surf: [SF.GRASS, SF.MEADOW] },
        { ids: ['grass.pampas'], density: 0.07, surf: [SF.SAND] },
        SHALLOWS,
      ],
      river: [
        { ids: ['tree.willow', 'tree.oak', 'tree.maple'], density: 0.11, clump: 0.8, surf: [SF.GRASS, SF.MEADOW] },
        { ids: ['tree.pine', 'tree.fir'], density: 0.14, surf: [SF.ROCK] },
        { ids: ['grass.pampas', 'shrub.fern'], density: 0.05, surf: [SF.SAND, SF.GRASS] },
        SHALLOWS,
      ],
      mesa: [
        { ids: ['tree.cactus'], density: 0.05, clump: 0.5, surf: [SF.SAND, SF.DIRT] },
        { ids: ['boulder'], density: 0.025, surf: [SF.SAND, SF.DIRT, SF.ROCK] },
        { ids: ['tree.palm', 'grass.pampas'], density: 0.3, surf: [SF.GRASS, SF.MEADOW] },
      ],
      island: [
        { ids: ['tree.palm'], density: 0.08, clump: 0.6, surf: [SF.SAND] },
        { ids: ['tree.palm', 'tree.oak', 'tree.bamboo'], density: 0.15, clump: 0.8, surf: [SF.GRASS, SF.MEADOW] },
      ],
      coast: [
        { ids: ['tree.palm', 'grass.pampas'], density: 0.05, clump: 0.6, surf: [SF.SAND] },
        { ids: ['tree.oak', 'tree.pine', 'tree.cypress'], density: 0.13, clump: 0.8, surf: [SF.GRASS, SF.MEADOW] },
      ],
      bowl: [
        { ids: ['tree.fir', 'tree.pine'], density: 0.17, clump: 0.7, surf: [SF.GRASS, SF.MEADOW] },
        { ids: ['tree.snowfir'], density: 0.1, clump: 0.5, surf: [SF.SNOW, SF.ROCK] },
        { ids: ['boulder'], density: 0.03, surf: [SF.ROCK] },
        SHALLOWS,
      ],
      // the default sandbox map (16-mapgen.js): gentle hills, a lake with sand shores, rocky tops
      classic: [
        { ids: ['tree.oak', 'tree.birch', 'tree.maple', 'tree.apple'], density: 0.11, clump: 0.85, surf: [SF.GRASS] },
        { ids: ['tree.pine', 'tree.fir', 'tree.birch'], density: 0.12, clump: 0.7, surf: [SF.MEADOW] },
        { ids: ['shrub.box', 'shrub.fern', 'grass.pampas'], density: 0.03, clump: 0.4, surf: [SF.GRASS, SF.MEADOW] },
        { ids: ['grass.pampas', 'tree.willow'], density: 0.06, surf: [SF.SAND] },
        { ids: ['boulder', 'tree.pine'], density: 0.05, surf: [SF.ROCK] },
        SHALLOWS,
      ],
      forest: [
        { ids: ['tree.oak', 'tree.maple', 'tree.birch', 'tree.pine', 'tree.fir'], density: 0.42, clump: 0.5, perTile: 2, surf: [SF.GRASS] },
        { ids: ['shrub.fern', 'shrub.box'], density: 0.1, surf: [SF.GRASS, SF.DIRT] },
        { ids: ['tree.birch', 'tree.blossom'], density: 0.05, surf: [SF.MEADOW] },
        SHALLOWS,
      ],
    },
    /**
     * Plant the vegetation of a map style over the whole map (setup phase).
     * o: {seed, density = 1 (multiplier), ownedFactor = 0.4, avoid}.
     * @returns {number} pieces planted
     */
    plantStyle: function (style, o) {
      o = o || {};
      var list = SC.FLORA[style] || SC.FLORA.plains, count = 0;
      for (var n = 0; n < list.length; n++) {
        var p = G.util.assign({}, list[n]);
        p.seed = ((o.seed === undefined ? 1 : o.seed) | 0) * 31 + n * 7919;
        p.density = p.density * (o.density === undefined ? 1 : o.density);
        if (p.ownedFactor === undefined) p.ownedFactor = o.ownedFactor === undefined ? 0.4 : o.ownedFactor;
        p.avoid = o.avoid;
        count += SC.scatter(p);
      }
      return count;
    },
  };

  G.registerModule({
    name: 'scenery',
    // state.scenery = { placed, removed }: counters; the pieces themselves are map elements
    init: function (state) { state.scenery = { placed: 0, removed: 0 }; },
    load: function (state) {
      if (!state.scenery) this.init(state);
      rebuildGardens();
      dirtyAll = true;
      fountainDirty = true;
    },
    // Vegetation of the default sandbox map. scenario.flora: density
    // multiplier, absent or 0 = bare land (tests, the title backdrop).
    // Landscapes from G.mapgen.plan plant themselves (plan.setup); this runs
    // after the paths module has placed the gate, and keeps the start field
    // open and the arrival road clear.
    setup: function (state, scenario) {
      var fl = scenario ? +scenario.flora : 0;
      if (!(fl > 0) || scenario.map || typeof scenario.generator === 'function' || !G.mapgen.sandboxField) return;
      var f = G.mapgen.sandboxField(M.W), mid = (f.x0 + f.x1) >> 1;
      SC.plantStyle('classic', {
        seed: state.seed, density: fl,
        avoid: function (x, y) {
          if (Math.abs(x - mid) <= 3 && y <= f.y0 + 3) return true;
          return x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1 && G.util.hash(x, y, 77) % 4 !== 0;
        },
      });
    },
    // Gardens dry out a little every day, faster in hot weather; rain refills them.
    daily: function () {
      if (!gardenList().length) return;
      var wx = G.weather && G.weather.get ? G.weather.get() : null;
      var rain = wx && wx.rain > 0 ? wx.rain : 0, hot = wx && wx.temp > 26 ? 3 : 0, day = G.state.clock.days | 0;
      for (var n = gardens.length - 1; n >= 0; n--) {
        var g = gardens[n], el = g.el;
        if (M.elementsAt(g.x, g.y).indexOf(el) < 0) { gardens.splice(n, 1); continue; }   // removed behind our back
        var b = bucket(el.w);
        if (rain > 0.05) el.w = Math.min(100, el.w + Math.round(20 + 50 * rain));
        else el.w = Math.max(0, el.w - 5 - Math.floor(G.util.hash01(g.x, g.y, day) * 6) - hot);
        if (bucket(el.w) !== b) markDirty(g.x, g.y, g.x, g.y);
      }
    },
  });

  G.i18n.add({
    en: {
      'scenery.name': 'Scenery',
      'scenery.err.locked': 'This piece has not been developed yet',
      'scenery.err.needFlat': 'This piece needs a flat tile',
      'scenery.err.needLevel': 'This piece needs flat ground at one level',
      'scenery.err.noColour': 'This piece cannot be repainted',
      'scenery.err.noEdge': 'No other edge of this tile is free',
      'scenery.err.acrossPath': 'A footpath crosses this edge: only an arch or a gate can stand across it',
      'scenery.err.needWater': 'This piece stands in water',
      'scenery.cat.tree': 'Trees', 'scenery.cat.plant': 'Shrubs and gardens', 'scenery.cat.ornament': 'Ornaments',
      'scenery.cat.water': 'Fountains and water', 'scenery.cat.wall': 'Walls and fences', 'scenery.cat.theme': 'Themed sets',
      'scenery.cat.landmark': 'Landmarks',
      'scenery.landmark.note': 'A landmark is the centre piece of a park: rides near it rate higher and guests like to be there. Each kind standing in the park also closes half of what the park\'s scenery lacks in the park rating. Kinds here: {n} of {of}; park scenery {score} %.',
      'scenery.item.landmark.beacon': 'Skyrail Beacon', 'scenery.item.landmark.orrery': 'Grand Orrery', 'scenery.item.landmark.glasshouse': 'Palm House',
      'scenery.set.gear': 'Clockwork Works', 'scenery.set.reef': 'Coral Deep', 'scenery.set.story': 'Storybook Wood', 'scenery.set.star': 'Star Port',
      'scenery.item.tree.oak': 'Oak', 'scenery.item.tree.maple': 'Autumn maple', 'scenery.item.tree.birch': 'Birch',
      'scenery.item.tree.pine': 'Pine', 'scenery.item.tree.fir': 'Tall fir', 'scenery.item.tree.cypress': 'Cypress',
      'scenery.item.tree.palm': 'Palm', 'scenery.item.tree.cactus': 'Cactus', 'scenery.item.tree.blossom': 'Cherry blossom',
      'scenery.item.tree.willow': 'Willow', 'scenery.item.tree.bamboo': 'Bamboo clump', 'scenery.item.tree.apple': 'Apple tree',
      'scenery.item.tree.snowfir': 'Snowy fir',
      'scenery.item.shrub.box': 'Round shrub', 'scenery.item.shrub.rose': 'Flowering shrub', 'scenery.item.shrub.fern': 'Fern',
      'scenery.item.grass.pampas': 'Pampas grass', 'scenery.item.bed.tulip': 'Tulip bed', 'scenery.item.bed.mixed': 'Mixed flower bed',
      'scenery.item.bed.rose': 'Rose garden', 'scenery.item.bed.lavender': 'Lavender patch',
      'scenery.item.bed.sunflower': 'Sunflower bed', 'scenery.item.bed.rock': 'Rock garden', 'scenery.item.bed.wild': 'Wildflower patch',
      'scenery.item.fountain.jet': 'Jet fountain', 'scenery.item.fountain.tiered': 'Tiered fountain',
      'scenery.item.fountain.pool': 'Reflecting pool', 'scenery.item.fountain.ring': 'Dancing jets',
      'scenery.item.water.jet': 'Lake jet', 'scenery.item.water.arcs': 'Water arches', 'scenery.item.water.ducks': 'Duck house',
      'scenery.item.water.lily': 'Water lilies', 'scenery.item.water.reeds': 'Reeds', 'scenery.item.water.buoy': 'Marker buoy',
      'scenery.item.lamp.globe': 'Globe lamp', 'scenery.item.lamp.stone': 'Stone lantern', 'scenery.item.sundial': 'Sundial',
      'scenery.item.birdbath': 'Bird bath', 'scenery.item.pavilion': 'Garden pavilion',
      'scenery.item.hedge.bloom': 'Flowering hedge', 'scenery.item.hedge.arch': 'Hedge arch', 'scenery.item.fence.rope': 'Rope fence',
      'scenery.item.fence.bamboo': 'Bamboo screen', 'scenery.item.wall.planter': 'Planter wall', 'scenery.item.arch.brick': 'Brick gateway',
      'scenery.item.gear.fence': 'Pipe railing', 'scenery.item.gear.plates': 'Riveted deck', 'scenery.item.gear.gauge': 'Pressure gauge',
      'scenery.item.gear.arch': 'Girder arch', 'scenery.item.gear.turret': 'Clock turret',
      'scenery.item.reef.fence': 'Rope and floats', 'scenery.item.reef.pool': 'Tide pool', 'scenery.item.reef.anchor': 'Old anchor',
      'scenery.item.reef.gate': 'Driftwood gate', 'scenery.item.reef.light': 'Little lighthouse',
      'scenery.item.story.fence': 'Wattle fence', 'scenery.item.story.sign': 'Crooked signpost', 'scenery.item.story.ring': 'Fairy ring',
      'scenery.item.story.gate': 'Bramble arch', 'scenery.item.story.well': 'Wishing well',
      'scenery.item.star.pad': 'Landing pad', 'scenery.item.star.gate': 'Airlock arch', 'scenery.item.star.fence': 'Light barrier',
      'scenery.item.star.dome': 'Habitat dome', 'scenery.item.star.beacon': 'Beacon mast',
      'scenery.item.statue.bronze': 'Bronze statue', 'scenery.item.statue.modern': 'Modern sculpture',
      'scenery.item.clock.post': 'Park clock', 'scenery.item.topiary.tiers': 'Tiered topiary', 'scenery.item.topiary.spiral': 'Spiral topiary',
      'scenery.item.urn': 'Flower urn', 'scenery.item.obelisk': 'Obelisk', 'scenery.item.boulder': 'Boulder', 'scenery.item.flag': 'Flag pole',
      'scenery.item.hedge.low': 'Low hedge', 'scenery.item.hedge.tall': 'Tall hedge', 'scenery.item.fence.timber': 'Timber fence',
      'scenery.item.fence.picket': 'Picket fence', 'scenery.item.wall.brick': 'Low brick wall', 'scenery.item.wall.bricktall': 'Tall brick wall',
      'scenery.item.railing.iron': 'Iron railing', 'scenery.item.wall.stone': 'Dry-stone wall',
      'scenery.item.gear.cogs': 'Cog stack', 'scenery.item.gear.vent': 'Steam vent', 'scenery.item.gear.boiler': 'Brass boiler',
      'scenery.item.gear.engine': 'Great clock engine',
      'scenery.item.reef.coral': 'Coral cluster', 'scenery.item.reef.shell': 'Giant clam', 'scenery.item.reef.arch': 'Coral arch',
      'scenery.item.reef.wreck': 'Sunken hull',
      'scenery.item.story.shroom': 'Giant mushroom', 'scenery.item.story.stump': 'Lantern stump', 'scenery.item.story.cottage': 'Mushroom cottage',
      'scenery.item.story.keep': 'Crooked keep',
      'scenery.item.star.crater': 'Crater', 'scenery.item.star.robot': 'Robot greeter', 'scenery.item.star.dish': 'Radar dish',
      'scenery.item.star.rocket': 'Launch pad rocket',
    },
    zh: {
      'scenery.name': '景观',
      'scenery.err.locked': '这件景观尚未研发',
      'scenery.err.needFlat': '这件景观需要平整的格子',
      'scenery.err.needLevel': '这件景观需要同一高度的平地',
      'scenery.err.noColour': '这件景观不能重新上色',
      'scenery.err.noEdge': '这一格没有其他空着的边',
      'scenery.err.acrossPath': '步道从这条边穿过：这里只能放拱门或门洞',
      'scenery.err.needWater': '这件景观要立在水里',
      'scenery.cat.tree': '树木', 'scenery.cat.plant': '灌木与花坛', 'scenery.cat.ornament': '装饰物',
      'scenery.cat.water': '喷泉与水景', 'scenery.cat.wall': '围墙与栅栏', 'scenery.cat.theme': '主题套装',
      'scenery.cat.landmark': '地标',
      'scenery.landmark.note': '地标是乐园的中心景观：附近的设施评分更高，游客也喜欢在这里停留。乐园里每多一种地标，乐园评价中景观所欠缺的部分就补上一半。已有种类：{n} / {of}；乐园景观 {score}%。',
      'scenery.item.landmark.beacon': '云霄灯塔', 'scenery.item.landmark.orrery': '大天象仪', 'scenery.item.landmark.glasshouse': '棕榈温室',
      'scenery.set.gear': '发条工坊', 'scenery.set.reef': '珊瑚深海', 'scenery.set.story': '童话森林', 'scenery.set.star': '星港',
      'scenery.item.tree.oak': '橡树', 'scenery.item.tree.maple': '秋枫', 'scenery.item.tree.birch': '白桦',
      'scenery.item.tree.pine': '松树', 'scenery.item.tree.fir': '高冷杉', 'scenery.item.tree.cypress': '柏树',
      'scenery.item.tree.palm': '棕榈树', 'scenery.item.tree.cactus': '仙人掌', 'scenery.item.tree.blossom': '樱花树',
      'scenery.item.tree.willow': '垂柳', 'scenery.item.tree.bamboo': '竹丛', 'scenery.item.tree.apple': '苹果树',
      'scenery.item.tree.snowfir': '雪杉',
      'scenery.item.shrub.box': '圆球灌木', 'scenery.item.shrub.rose': '花灌木', 'scenery.item.shrub.fern': '蕨草',
      'scenery.item.grass.pampas': '蒲苇', 'scenery.item.bed.tulip': '郁金香花坛', 'scenery.item.bed.mixed': '缤纷花坛',
      'scenery.item.bed.rose': '玫瑰花圃', 'scenery.item.bed.lavender': '薰衣草丛',
      'scenery.item.bed.sunflower': '向日葵花坛', 'scenery.item.bed.rock': '岩石花园', 'scenery.item.bed.wild': '野花丛',
      'scenery.item.fountain.jet': '喷泉', 'scenery.item.fountain.tiered': '多层喷泉',
      'scenery.item.fountain.pool': '倒影池', 'scenery.item.fountain.ring': '舞动喷泉',
      'scenery.item.water.jet': '湖心喷柱', 'scenery.item.water.arcs': '水拱', 'scenery.item.water.ducks': '鸭子小屋',
      'scenery.item.water.lily': '睡莲', 'scenery.item.water.reeds': '芦苇', 'scenery.item.water.buoy': '浮标',
      'scenery.item.lamp.globe': '球形庭院灯', 'scenery.item.lamp.stone': '石灯笼', 'scenery.item.sundial': '日晷',
      'scenery.item.birdbath': '鸟浴盆', 'scenery.item.pavilion': '花园凉亭',
      'scenery.item.hedge.bloom': '开花树篱', 'scenery.item.hedge.arch': '树篱拱门', 'scenery.item.fence.rope': '绳索围栏',
      'scenery.item.fence.bamboo': '竹篱', 'scenery.item.wall.planter': '花槽矮墙', 'scenery.item.arch.brick': '砖砌门洞',
      'scenery.item.gear.fence': '铜管栏杆', 'scenery.item.gear.plates': '铆钉铁板地', 'scenery.item.gear.gauge': '压力表',
      'scenery.item.gear.arch': '钢梁拱门', 'scenery.item.gear.turret': '钟楼小塔',
      'scenery.item.reef.fence': '浮球绳栏', 'scenery.item.reef.pool': '潮池', 'scenery.item.reef.anchor': '旧船锚',
      'scenery.item.reef.gate': '浮木门', 'scenery.item.reef.light': '小灯塔',
      'scenery.item.story.fence': '枝条篱笆', 'scenery.item.story.sign': '歪歪路牌', 'scenery.item.story.ring': '仙女环',
      'scenery.item.story.gate': '荆棘拱门', 'scenery.item.story.well': '许愿井',
      'scenery.item.star.pad': '起降坪', 'scenery.item.star.gate': '气闸拱门', 'scenery.item.star.fence': '光束护栏',
      'scenery.item.star.dome': '居住穹顶', 'scenery.item.star.beacon': '信标塔',
      'scenery.item.statue.bronze': '青铜雕像', 'scenery.item.statue.modern': '现代雕塑',
      'scenery.item.clock.post': '园区立钟', 'scenery.item.topiary.tiers': '叠球造型树', 'scenery.item.topiary.spiral': '螺旋造型树',
      'scenery.item.urn': '花瓮', 'scenery.item.obelisk': '方尖碑', 'scenery.item.boulder': '大石块', 'scenery.item.flag': '旗杆',
      'scenery.item.hedge.low': '矮树篱', 'scenery.item.hedge.tall': '高树篱', 'scenery.item.fence.timber': '原木栅栏',
      'scenery.item.fence.picket': '尖桩栅栏', 'scenery.item.wall.brick': '矮砖墙', 'scenery.item.wall.bricktall': '高砖墙',
      'scenery.item.railing.iron': '铁艺栏杆', 'scenery.item.wall.stone': '石砌矮墙',
      'scenery.item.gear.cogs': '齿轮堆', 'scenery.item.gear.vent': '蒸汽烟囱', 'scenery.item.gear.boiler': '黄铜锅炉',
      'scenery.item.gear.engine': '大钟机芯',
      'scenery.item.reef.coral': '珊瑚丛', 'scenery.item.reef.shell': '大砗磲', 'scenery.item.reef.arch': '珊瑚拱门',
      'scenery.item.reef.wreck': '沉船残骸',
      'scenery.item.story.shroom': '巨型蘑菇', 'scenery.item.story.stump': '灯笼树桩', 'scenery.item.story.cottage': '蘑菇小屋',
      'scenery.item.story.keep': '歪歪塔楼',
      'scenery.item.star.crater': '陨石坑', 'scenery.item.star.robot': '迎宾机器人', 'scenery.item.star.dish': '雷达天线',
      'scenery.item.star.rocket': '发射台火箭',
    },
  });
})();
