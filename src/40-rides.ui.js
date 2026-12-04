// 40-rides.ui.js -- ride framework, UI half: the drawing registry for ride
// types (static sprite + directly drawn moving parts), drawers for rides and
// entrance / exit huts, the placement and hut tools, the "New ride" window,
// the ride window, the ride list, toolbar buttons and sounds.
// Extension points for other ride kinds: G.rides.gfx and G.rides.ui.
// UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, RN = G.render, UI = G.ui, W = G.w, X = G.gfx, I = G.iso, h = UI.h;
  var R = G.rides, DX = G.DX, DY = G.DY;

  // ===================================================================== gfx
  // A ride type's picture: G.rides.gfx.register(typeId, {
  //   platform: colour | false,  fence: false to omit,
  //   base(p, o)           static parts behind the moving ones (cached sprite)
  //   anim(p, o, a, lod)   moving parts and riders, drawn every frame
  //   front(p, o)          static parts in front of the moving ones (cached sprite)
  // })
  // All three layers are shown through the footprint's column strips (ARCHITECTURE
  // 8.6), so a hut, a tree or a guest in front of any part of the ride covers it.
  // p: iso pen with the footprint centre as origin (x, y in tiles, z in zu above the base).
  // o: {id, type, fw, fh, hx, hy (footprint half sizes), mx, my (model half sizes), dir, c0, c1, c2, rot}
  // a: {run, T (ticks into the run), total, u (0..1), n (riders), ids, t (sim time), ph, cycles}
  // The pictures are the flat art skin's tables 'flat' (rides) and 'shop' (shops and facilities,
  // 72-skins.ui.js): register() writes into them, drawing asks G.skins.resolve through artOf().
  var artTab = {};
  function artTable(typeId) {
    var t = artTab[typeId];
    if (!t) { var ty = R.type(typeId); t = artTab[typeId] = ty && (ty.kind === 'shop' || ty.kind === 'facility') ? 'shop' : 'flat'; }
    return t;
  }
  function artOf(typeId) { return G.skins.resolve(artTable(typeId), typeId) || fallback; }
  var SHIRTS = ['#e8483f', '#f28a2e', '#f6c93a', '#3fae5a', '#27b3a7', '#3f7fe0', '#9a55d4', '#ef6aa8', '#fbfaf5', '#5b6070'];
  var SKINS = ['#f3c9a5', '#e0ac7e', '#c68a5c', '#8f5f3f'], HAIRS = ['#2b2320', '#5a3a22', '#8c5a2b', '#d9b25c', '#b8482e', '#c9c9cf'], HEAD = ['', ''];
  var RX = [function (x, y) { return x; }, function (x, y) { return -y; }, function (x, y) { return -x; }, function (x, y) { return y; }];
  var RY = [function (x, y) { return y; }, function (x, y) { return x; }, function (x, y) { return -y; }, function (x, y) { return -x; }];

  var GF = R.gfx = {
    SHIRTS: SHIRTS,
    register: function (typeId, def) { G.skins.table('flat', artTable(typeId))[typeId] = def; G.sprites.clear('rd:' + typeId + ':'); return def; },
    get: function (typeId) { return artOf(typeId); },
    /** Model-space to footprint-space rotation for a ride facing dir. */
    RX: RX, RY: RY,
    /** Painter depth of a footprint-space point under view rotation rot (bigger = nearer). */
    depth: function (x, y, rot) { return I.u(x, y, rot) + I.v(x, y, rot); },
    /** Shirt colour of a rider: the guest's own look when the id is a guest, else one derived from the id. */
    shirt: function (id) {
      var g = G.guests && G.guests.get ? G.guests.get(id) : null, PG = G.peepGfx;
      if (g && typeof g.look === 'number' && PG && PG.SHIRT) return PG.SHIRT[(g.look & 15) % PG.SHIRT.length];
      return SHIRTS[G.util.hash(id | 0, 3, 11) % SHIRTS.length];
    },
    /** Skin and hair (or hat) colour of a rider, as [skin, top]: the guest's own, else derived from the id. */
    head: function (id) {
      var g = G.guests && G.guests.get ? G.guests.get(id) : null, PG = G.peepGfx, k;
      if (g && typeof g.look === 'number' && PG && PG.SKIN) {
        k = g.look;
        HEAD[0] = PG.SKIN[(k >> 7) & 3];
        HEAD[1] = (k >> 12) & 3 ? PG.HATC[(k >> 14) & 3] : PG.HAIR[((k >> 9) & 7) % PG.HAIR.length];
      } else {
        k = G.util.hash(id | 0, 3, 11);
        HEAD[0] = SKINS[(k >> 8) & 3]; HEAD[1] = HAIRS[(k >> 10) % HAIRS.length];
      }
      return HEAD;
    },
    /**
     * A rider at a pen position (x, y, z = where he sits: his hips). From zoom
     * 1 up he is a figure of the person kit (34-peeps.ui.js) in the sitting
     * pose, wearing what the guest with that id wears, so the people on a ride
     * are the people who queued for it; far away (lod) a bar in his shirt colour.
     *   dir   map direction he faces in footprint space (0..3); omitted: towards the camera
     *   kind  GF.SIT (default: seated, legs showing), GF.BUST (the seat or the car hides him from
     *         the hips down), GF.STAND, GF.WALK (walking: pass the frame 0 | 1 as `frame`)
     * Inside a ride's `anim` the figure is a cached sprite (a bounded set: 960 looks, 4 facings,
     * 5 kinds); anywhere else (thumbnails) it is drawn directly.
     */
    rider: function (p, x, y, z, id, lod, dir, kind, frame) {
      var c = p.ctx, sx = p.sx(x, y), sy = p.sy(x, y, z);
      if (sx < clipA || sx > clipB) return;               // not in the column strip being drawn
      if (lod) { c.fillStyle = GF.shirt(id); c.fillRect(sx - 2.3, sy - 8, 4.6, 8); return; }
      var PG = G.peepGfx;
      if (PG && PG.draw) {
        var look = riderLook(id), vd = dir === undefined ? 1 + ((id | 0) & 1) : (dir - p.rot) & 3;
        kind = kind === GF.WALK ? GF.WALK + (frame & 1) : kind || GF.SIT;
        var seat = kind <= GF.BUST ? ((look >> 25) & 1 ? 4 : 5) : 0;       // the kit draws from the feet up; a seated figure's hips are 5 px above them
        if (curView) {
          var rs = riderSprite(curView, look, vd, kind);
          curView.blit(c, rs, sx, sy + seat);
          if (!rs.img) GF.missed++;                         // (drawn by a stand-in or not at all this time)
          return;
        }
        c.save();
        c.translate(sx, sy + seat);
        if (kind === GF.BUST) { c.beginPath(); c.rect(-10, -22, 20, 18 - ((look >> 25) & 1)); c.clip(); }
        drawFigure(c, look, vd, kind);
        c.restore();
        return;
      }
      // no person kit in this build: a plain figure
      var shirt = GF.shirt(id);
      c.fillStyle = shirt;
      // shoulders a little wider than the waist, an arm at either side with a hand at its end
      c.beginPath(); c.moveTo(sx - 2.8, sy - 8); c.lineTo(sx + 2.8, sy - 8); c.lineTo(sx + 2.1, sy); c.lineTo(sx - 2.1, sy); c.closePath(); c.fill();
      c.fillStyle = X.shade(shirt, 0.8);
      c.fillRect(sx - 3.9, sy - 7.7, 1.3, 4.6); c.fillRect(sx + 2.6, sy - 7.7, 1.3, 4.6);
      var hd = GF.head(id);
      c.fillStyle = hd[0];
      c.fillRect(sx - 3.9, sy - 3.1, 1.3, 1.3); c.fillRect(sx + 2.6, sy - 3.1, 1.3, 1.3);
      c.beginPath(); c.arc(sx, sy - 10.4, 2.7, 0, 6.3); c.fill();
      c.fillStyle = hd[1];
      c.beginPath(); c.arc(sx, sy - 10.9, 2.7, Math.PI, 6.3); c.fill();
    },
    /** Cone with alternating stripe colours (canopies, big tops). */
    stripedCone: function (p, cx, cy, r, z0, z1, n, colA, colB) {
      var rg = X.ring(cx, cy, r, n, 0.5), faces = [], i;
      for (i = 0; i < n; i++) {
        var a = rg[i], b = rg[(i + 1) % n];
        faces.push({ a: a, b: b, c: i & 1 ? colB : colA, d: GF.depth(a[0] + b[0], a[1] + b[1], p.rot) });
      }
      faces.sort(function (m, q) { return m.d - q.d; });
      for (i = 0; i < n; i++) p.face([faces[i].a[0], faces[i].a[1], z0, faces[i].b[0], faces[i].b[1], z0, cx, cy, z1], faces[i].c);
    },
    /** Low rail fence along the footprint edges that face (front) or do not face the camera. */
    fence: function (p, o, front, color) {
      var hx = o.hx - 0.07, hy = o.hy - 0.07;
      var E = [[-hx, -hy, hx, -hy, 0, -1], [hx, -hy, hx, hy, 1, 0], [hx, hy, -hx, hy, 0, 1], [-hx, hy, -hx, -hy, -1, 0]];
      for (var i = 0; i < 4; i++) {
        var e = E[i];
        if ((GF.depth(e[4], e[5], p.rot) > 0) !== front) continue;
        var n = Math.max(1, Math.round(Math.abs(e[2] - e[0]) + Math.abs(e[3] - e[1])));
        p.line(e[0], e[1], 1.5, e[2], e[3], 1.5, color, 1.5);
        p.line(e[0], e[1], 1.0, e[2], e[3], 1.0, color, 1);
        for (var k = 0; k <= n; k++) {
          var px = e[0] + (e[2] - e[0]) * k / n, py = e[1] + (e[3] - e[1]) * k / n;
          p.line(px, py, 0.5, px, py, 1.7, color, 1.8);
        }
      }
    },
    /**
     * Quad on wall `face` (0..3 = model N, E, S, W) of a block with half sizes
     * bx, by: a0..a1 along the wall, z0..z1 up. Skipped (false) when the wall
     * faces away from the camera.
     */
    wallQuad: function (p, o, face, bx, by, a0, a1, z0, z1, col) {
      var nx = DX[face], ny = DY[face], fx = RX[o.dir], fy = RY[o.dir];
      if (GF.depth(fx(nx, ny), fy(nx, ny), o.rot) <= 0) return false;
      var e = 0.012, pts = [], q = [[a0, z0], [a1, z0], [a1, z1], [a0, z1]];
      for (var i = 0; i < 4; i++) {
        var mx = nx ? nx * (bx + e) : q[i][0], my = ny ? ny * (by + e) : q[i][0];
        pts.push(fx(mx, my), fy(mx, my), q[i][1]);
      }
      p.poly(pts, col);
      return true;
    },
    platform: function (p, o, color) { p.box(-o.hx + 0.03, -o.hy + 0.03, 0, o.hx - 0.03, o.hy - 0.03, 0.5, color || '#d6cfbf'); },
    /** Ease-in / ease-out progress 0..1 of a spin (trapezoid speed profile with ramps of r). */
    ease: function (u, r) {
      r = r || 0.15;
      var s = u < r ? u * u / (2 * r) : u > 1 - r ? (1 - r) - (1 - u) * (1 - u) / (2 * r) : u - r / 2;
      return s / (1 - r);
    },
  };
  GF.SIT = 1; GF.BUST = 2; GF.STAND = 3; GF.WALK = 4;
  // ---- riders from the person kit
  // The view and the column strip (pen x) a ride's `anim` is being drawn into; null / everything outside one.
  var curView = null, clipA = -1e9, clipB = 1e9;
  var riderCache = {};       // view.k -> Map(key -> sprite)
  /**
   * The look a rider is drawn with: his guest's, reduced so that the sprites stay a bounded set
   * (12 shirts, 4 skins, 6 hair colours or a cap in 4 colours, adult or child; the trousers go with
   * the shirt). An id that is no guest (a thumbnail, a test) gets a look derived from the id.
   */
  function riderLook(id) {
    var g = G.guests && G.guests.get ? G.guests.get(id) : null, L = G.peepLook, k;
    if (g && typeof g.look === 'number') {
      k = g.look;
      var hat = (k >> 12) & 3, shirt = (k & 15) % L.SHIRTS;
      return L.pack({ shirt: shirt, trousers: shirt % L.TROUSERS, skin: (k >> 7) & 3, hair: hat ? 0 : ((k >> 9) & 7) % L.HAIRS, hat: hat ? 1 : 0, hatCol: hat ? (k >> 14) & 3 : 0, child: (k >> 25) & 1 });
    }
    k = G.util.hash(id | 0, 3, 11);
    return L.pack({ shirt: k % L.SHIRTS, trousers: k % L.TROUSERS, skin: (k >> 8) & 3, hair: (k >> 10) % L.HAIRS, hat: 0, hatCol: 0, child: 0 });
  }
  GF.riderLook = riderLook;
  // The kit's figure without the shadow it puts under a walker's feet (a rider sits in mid-air or in a car).
  function drawFigure(c, look, vd, kind) {
    var draw = G.skins.resolve('peep', 'draw'), PO = G.peepLook.POSE, fill = c.fill, done = false;
    c.fill = function () {
      if (!done && String(c.fillStyle).replace(/\s/g, '').indexOf('rgba(20,30,40') === 0) { done = true; return undefined; }
      return fill.apply(c, arguments);
    };
    try {
      if (kind <= GF.BUST) draw(c, look, PO.SIT, 0, vd);
      else if (kind === GF.STAND) draw(c, look, PO.STAND, 0, vd);
      else draw(c, look, PO.WALK, kind === GF.WALK ? 0 : 2, vd);
    } finally { delete c.fill; }
  }
  function riderSprite(view, look, vd, kind) {
    var ch = riderCache[view.k] || (riderCache[view.k] = new Map()), key = (look * 4 + vd) * 8 + kind, s = ch.get(key);
    if (!s) {
      // (a bust is the seated figure cut off at the hips: the box ends there)
      var hh = kind === GF.BUST ? 18 - ((look >> 25) & 1) : 27;
      s = view.sprite('rd.p:' + key, function () { return { w: 20, h: hh, ax: 10, ay: 22, draw: function (c) { drawFigure(c, look, vd, kind); } }; });
      ch.set(key, s);
    }
    return s;
  }
  /** Sprites the riders hold (all zoom levels), for the bounded-variants check. */
  GF.riderSprites = function () { var n = 0; for (var k in riderCache) n += riderCache[k].size; return n; };
  function noAnim() {}
  // the placeholder of a type no skin draws: a block in missing-art magenta
  var fallback = {
    base: function (p, o) { p.box(-o.hx + 0.3, -o.hy + 0.3, 0.5, o.hx - 0.3, o.hy - 0.3, 4, '#ff00ff'); },
    anim: noAnim,
  };
  G.skins.placeholder('flat', fallback); G.skins.placeholder('shop', fallback);

  // Per-ride drawing options (and sprite handles), rebuilt when colours change.
  var rideOpts = {}, ghostO = null;
  function makeOpts(typeId, dir, colors, fw, fh) {
    var type = R.type(typeId) || { w: fw, h: fh, height: 8 };
    return {
      id: typeId, type: type, fw: fw, fh: fh, hx: fw / 2, hy: fh / 2, mx: type.w / 2, my: type.h / 2, dir: dir & 3,
      c0: colors[0], c1: colors[1], c2: colors[2], key: typeId + ':' + (dir & 3) + ':' + colors.join(''),
      sb: [{}, {}, {}, {}], sf: [{}, {}, {}, {}],
    };
  }
  var DEF_COLORS = ['#e8483f', '#f6c93a', '#fbfaf5'];
  function optsFor(ride, el) {
    if (ride) {
      var o = rideOpts[ride.id], c = ride.colors;
      if (o && o.c0 === c[0] && o.c1 === c[1] && o.c2 === c[2] && o.dir === ride.dir && o.id === ride.type) return o;
      return (rideOpts[ride.id] = makeOpts(ride.type, ride.dir, c, ride.w, ride.h));
    }
    var t = R.type(el.type), gc = el.colors || (t && t.colors) || DEF_COLORS, gd = (el.dir || 0) & 3, gw = el.fw || 1, gh = el.fh || 1;
    if (ghostO && ghostO.id === el.type && ghostO.dir === gd && ghostO.c0 === gc[0] && ghostO.c1 === gc[1] && ghostO.c2 === gc[2] && ghostO.fw === gw && ghostO.fh === gh) return ghostO;
    return (ghostO = makeOpts(el.type, gd, gc, gw, gh));
  }
  GF.optsFor = optsFor;
  function dims(o) {
    var half = (o.fw + o.fh) / 2, up = o.type.height * 8 + 20;
    return { w: half * 64 + 32, h: up + half * 16 + 14, ax: half * 32 + 16, ay: up };
  }
  function staticSprite(view, g, o, front) {
    var slot = (front ? o.sf : o.sb)[view.rot], s = slot[view.k];
    if (s) return s;
    var rot = view.rot;
    s = slot[view.k] = view.sprite('rd:' + o.key + (front ? ':f:' : ':b:') + rot, function () {
      var d = dims(o);
      d.draw = function (c) {
        var p = I.pen(c, rot);
        o.rot = rot;
        if (!front) {
          if (g.platform !== false) GF.platform(p, o, g.platform);
          if (g.fence !== false) GF.fence(p, o, false, o.c2);
          if (g.base) g.base(p, o);
        } else {
          if (g.front) g.front(p, o);
          if (g.fence !== false) GF.fence(p, o, true, o.c2);
        }
      };
      // (art the active skin inherits may carry its finish, G.skins post)
      return g.finish ? g.finish(d) : d;
    });
    return s;
  }
  // Animation state handed to anim(); one shared object, refilled per ride.
  // wild: -1 mild, 0 standard, 1 wild (a modeTable entry may set its own `wild`); mode: the run's mode id
  // (or op.mode); back: the run goes backwards; ct: ticks of one cycle (round, swing) of the run
  var A = { run: false, T: 0, total: 1, u: 0, n: 0, ids: [], t: 0, ph: 'idle', cycles: 1, wild: 0, mode: null, back: false, ct: 1 };
  var NOIDS = [];
  function animState(ride) {
    A.t = RN.simTime;
    if (!ride || !ride.riders) { A.run = false; A.T = 0; A.total = 1; A.u = 0; A.n = 0; A.ids = NOIDS; A.ph = 'idle'; A.cycles = 1; A.wild = 0; A.mode = null; A.back = false; A.ct = 1; return A; }
    var type = R.typeOf(ride), mode = ride.op.mode, back = ride.op.dir === 'backward';
    A.n = ride.riders.length; A.ids = ride.riders; A.ph = ride.ph; A.cycles = ride.op.cycles || 1;
    if (ride.ph === 'run') {
      var t = ride.broken ? ride.broken.since : RN.simTime, rp = ride.rp;
      A.T = Math.max(0, t - ride.pt); A.total = ride.runT || 1; A.u = Math.min(1, A.T / A.total); A.run = true;
      // what THIS run was started with (the options may have been changed since: no jump in mid-turn)
      if (rp) { A.cycles = rp.c || 1; mode = rp.m; back = !!rp.b; }
      else if (type && type.cycleTicks) A.cycles = Math.max(1, Math.round((A.total - (type.ramp || 0)) / type.cycleTicks));
    } else { A.run = false; A.T = 0; A.total = ride.runT || 1; A.u = 0; }
    var named = type && type.modeTable && mode ? type.modeTable[mode] : null;
    A.mode = mode || null;
    A.wild = named && typeof named.wild === 'number' ? named.wild : mode === 'wild' ? 1 : mode === 'mild' ? -1 : 0; A.back = back;
    A.ct = Math.max(1, (A.total - ((type && type.ramp) || 0)) / A.cycles);
    return A;
  }
  GF.animState = animState;
  /**
   * The L-px column range [a, b] (around the footprint's centre, with a
   * margin) that the `anim` being drawn shows, or null outside a strip: an
   * anim may leave out what lies wholly outside it.
   */
  GF.strip = function () { return curView ? { a: clipA, b: clipB } : null; };
  /** Riders whose sprite had no pixels yet when they were drawn (a counter: a picture that holds them is painted again). */
  GF.missed = 0;
  /** The view whose column strip is being drawn (null outside a strip). */
  GF.stripView = function () { return curView; };
  /** fn() with the strip's column range lifted: riders anywhere in the footprint are drawn. */
  GF.unclipped = function (fn) {
    var a = clipA, b = clipB;
    clipA = -1e9; clipB = 1e9;
    try { fn(); } finally { clipA = a; clipB = b; }
  };
  function isFront(el, rot) {
    var fx = rot === 0 || rot === 3, fy = rot === 0 || rot === 1;
    return (el.ox || 0) === (fx ? (el.fw || 1) - 1 : 0) && (el.oy || 0) === (fy ? (el.fh || 1) - 1 : 0);
  }
  // Foundation under a base that stands above the ground: the two camera-side faces of the tile.
  var CORNER = [[0, 0], [1, 0], [1, 1], [0, 1]];
  function foundation(view, ctx, x, y, fz) {
    if (!M.inBounds(x, y) || fz <= M.minZ(x, y)) return;
    var b = (2 + view.rot) & 3, a = CORNER[b], za = Math.min(fz, M.cornerZ(x, y, b));
    var ax = view.lx(x + a[0], y + a[1]);
    for (var s = 1; s <= 3; s += 2) {
      var ci = (b + s) & 3, c = CORNER[ci], zc = Math.min(fz, M.cornerZ(x, y, ci));
      if (za >= fz && zc >= fz) continue;
      var cx = view.lx(x + c[0], y + c[1]);
      ctx.beginPath();
      ctx.moveTo(ax, view.ly(x + a[0], y + a[1], fz));
      ctx.lineTo(cx, view.ly(x + c[0], y + c[1], fz));
      ctx.lineTo(cx, view.ly(x + c[0], y + c[1], zc));
      ctx.lineTo(ax, view.ly(x + a[0], y + a[1], za));
      ctx.closePath();
      ctx.fillStyle = cx < ax ? '#b5ad9c' : '#958e80';
      ctx.fill();
    }
  }
  GF.foundation = foundation;

  // ---- the moving parts, through the same column strips as the static sprites
  // Drawn at one tile of the footprint, after everything behind that tile, a
  // carousel's fence covered the hut that stands in front of it and a
  // swinging arm any neighbour. So every footprint part draws its own column
  // strip of all three layers in its own turn of the painter order: the two
  // static sprites through view.drawFootprint, the moving parts by running
  // the ride's `anim` clipped to that strip.
  // (Tried and measured, 14 rides running on screen, 1400 x 900: drawing the
  // moving parts once into a canvas per ride, or into one atlas canvas per
  // view, and blitting strips of it costs more than drawing them five times.
  // A canvas that is read after it was written is copied by the browser, and
  // any image source besides the sprite pages already in the frame makes the
  // whole frame slower: +3 ms and +1 to 3 ms a frame against +1 ms for this.
  // That was the flat skin's cheap vector parts at full speed; the classic
  // skin's moving parts, recorded once a frame, are painted into a canvas a
  // ride and cut into the strips from there, which at 5x throttle costs
  // less than replaying them per strip: 77-classic-rides.ui.js, layer.)
  // The L-px column range [a, b) that part `el` in tile (x, y) draws, as view.drawFootprint works it out.
  var strip = { a: 0, b: 0 };
  function stripOf(view, el, x, y) {
    var rot = view.rot, tu = M.viewTu(x, y, rot), tv = M.viewTv(x, y, rot), bits;
    if (el.strips !== undefined) bits = (el.strips >> (rot * 4)) & 15;
    else {
      var x0 = x - (el.ox || 0), y0 = y - (el.oy || 0), fw = el.fw || 1, fh = el.fh || 1;
      var tuA = M.viewTu(x0, y0, rot), tvA = M.viewTv(x0, y0, rot), tuB = M.viewTu(x0 + fw - 1, y0 + fh - 1, rot), tvB = M.viewTv(x0 + fw - 1, y0 + fh - 1, rot);
      bits = (tv === Math.max(tvA, tvB) ? 1 : 0) | (tu === Math.max(tuA, tuB) ? 2 : 0) | (tu === Math.min(tuA, tuB) ? 4 : 0) | (tv === Math.min(tvA, tvB) ? 8 : 0);
    }
    if (!(bits & 3)) return null;
    // (multiples of 32 L-px are whole device pixels at every zoom: the strips meet without a seam)
    var ax = (tu - tv) * 32;
    strip.a = (bits & 1) ? ((bits & 4) ? ax - 4096 : ax - 32) : ax;
    strip.b = (bits & 2) ? ((bits & 8) ? ax + 4096 : ax + 32) : ax;
    return strip;
  }
  function drawRide(view, ctx, el, x, y) {
    var ride = el.id !== undefined ? R.get(el.id) : null;
    if (!ride && !el.type) return;
    var o = optsFor(ride, el), g = artOf(o.id), fz = el.fz !== undefined ? el.fz : el.z, c;
    G.skins.resolve('hut', 'foundation')(view, ctx, x, y, fz);
    view.drawFootprint(ctx, staticSprite(view, g, o, false), el, x, y);
    var st = g.anim && g.anim !== noAnim ? stripOf(view, el, x, y) : null;
    if (st) {
      c = view.footprintCenter(el, x, y);
      o.rot = view.rot;
      ctx.save();
      ctx.beginPath();
      ctx.rect(st.a, c.y - 4096, st.b - st.a, 8192);
      ctx.clip();
      ctx.translate(c.x, c.y);
      // riders are sprites of this view, and those outside this strip are not drawn at all
      curView = view; clipA = st.a - c.x - 12; clipB = st.b - c.x + 12;
      // (the pen leaves out what lies wholly outside the strip, margin and all: the clip would hide it)
      var pen = I.pen(ctx, view.rot);
      pen.cull = true; pen.xa = clipA; pen.xb = clipB;
      try { g.anim(pen, o, animState(ride), view.k < 0.75); } finally { ctx.restore(); curView = null; clipA = -1e9; clipB = 1e9; }
    }
    if (g.front || g.fence !== false) view.drawFootprint(ctx, staticSprite(view, g, o, true), el, x, y);
    if (ride && ride.broken && isFront(el, view.rot) && RN.time % 1000 < 650) {
      c = view.footprintCenter(el, x, y);
      badge(ctx, c.x, c.y - Math.min(o.type.height, 24) * 8 - 14);
    }
  }
  // Blinking warning sign over a ride that is broken down.
  function badge(ctx, x, y) {
    ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.3);
    ctx.fillStyle = '#e0443c'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff8ea'; ctx.stroke();
    ctx.fillStyle = '#fff8ea';
    ctx.fillRect(x - 1.5, y - 5.5, 3, 6.5);
    ctx.fillRect(x - 1.5, y + 2.5, 3, 3);
  }
  RN.registerElementDrawer('ride', { category: 'ride', draw: drawRide });
  RN.registerElementDrawer('shop', { category: 'shop', draw: drawRide });

  // ------------------------------------------------------------------- huts
  // cat: the ride's category, so a skin may style the hut per category (the flat
  // builder ignores it); the key carries the language for skins with words on huts
  function hutSprite(view, role, dir, c0, c1, cat) {
    var rot = view.rot;
    return view.sprite('rd.hut:' + role + dir + rot + c0 + c1 + cat + G.i18n.lang, function () { return G.skins.resolve('hut', 'entrance')(role, dir, c0, c1, rot, cat); });
  }
  // The flat art skin's entrance or exit hut (table 'hut', entry 'entrance'): a sprite spec for role
  // (0 entrance, 1 exit), map direction dir, colours c0 and c1, seen in view rotation rot.
  function hutSpec(role, dir, c0, c1, rot) {
    return {
      w: 72, h: 84, ax: 36, ay: 60,
      draw: function (c) {
        var p = I.pen(c, rot), ns = (dir & 1) === 0, sign = role ? '#e8483f' : '#3fae5a';
        // a gateway: two side walls, a roof, a coloured sign over the doorway that faces the path
        var walls = ns ? [[-0.38, -0.3, -0.27, 0.3], [0.27, -0.3, 0.38, 0.3]] : [[-0.3, -0.38, 0.3, -0.27], [-0.3, 0.27, 0.3, 0.38]];
        walls.sort(function (a, b) { return GF.depth(a[0] + a[2], a[1] + a[3], rot) - GF.depth(b[0] + b[2], b[1] + b[3], rot); });
        p.box(ns ? -0.27 : -0.34, ns ? -0.34 : -0.27, 0, ns ? 0.27 : 0.34, ns ? 0.34 : 0.27, 0.15, '#cfc8b8');
        p.box(walls[0][0], walls[0][1], 0, walls[0][2], walls[0][3], 3.7, c1);
        p.box(walls[1][0], walls[1][1], 0, walls[1][2], walls[1][3], 3.7, c1);
        p.box(-0.44, -0.44, 3.7, 0.44, 0.44, 4.4, c0);
        var sx = DX[dir] * 0.4, sy = DY[dir] * 0.4;
        p.box(sx - (ns ? 0.26 : 0.04), sy - (ns ? 0.04 : 0.26), 4.4, sx + (ns ? 0.26 : 0.04), sy + (ns ? 0.04 : 0.26), 5.5, sign);
      },
    };
  }
  // (and 'foundation': the plinth under a ride, shop or hut that stands above the ground, GF.foundation)
  G.skins.register('flat', { hut: { entrance: hutSpec, foundation: foundation } });
  // handles of the old skin's pictures go with it
  G.events.on('skinChanged', function () { riderCache = {}; rideOpts = {}; ghostO = null; });
  RN.registerElementDrawer('ride.hut', {
    category: 'ride',
    draw: function (view, ctx, el, x, y, sx, sy) {
      var ride = el.id !== undefined ? R.get(el.id) : null, c = ride ? ride.colors : (el.colors || DEF_COLORS);
      var fz = el.fz !== undefined ? el.fz : el.z;
      G.skins.resolve('hut', 'foundation')(view, ctx, x, y, fz);
      var type = ride ? R.typeOf(ride) : null;
      var cat = (type && type.category) || 'gentle';
      view.blit(ctx, hutSprite(view, el.role ? 1 : 0, el.dir & 3, c[0], c[2], cat), sx, sy - (fz - el.z) * 8);
    },
  });

  function clickRide(t) { if (t.el && t.el.id !== undefined) RU.open(t.el.id); }
  G.pick.register('ride', { click: clickRide });
  G.pick.register('shop', { click: clickRide });
  G.pick.register('ride.hut', { click: clickRide });

  // =================================================================== tools
  var OKF = 'rgba(80,220,140,0.28)', OKL = '#2fbf71', BADF = 'rgba(240,70,60,0.32)', BADL = '#e0443c';
  var kindsUi = {};
  var bt = { type: null, dir: 0, manual: false, tile: '', hover: null };

  function buildPreview(p) {
    if (!p || !p.onMap) return null;
    var type = R.type(bt.type);
    if (!type) return null;
    if (type.w * type.h === 1) {
      // Stalls turn their counter to a path next to them unless the player rotated by hand.
      var key = p.x + ',' + p.y;
      if (key !== bt.tile) { bt.tile = key; bt.manual = false; }
      if (!bt.manual) {
        var gz = M.maxZ(p.x, p.y);
        for (var k = 0; k < 4; k++) {
          var d = (bt.dir + k) & 3;
          if (R.pathAt(p.x + DX[d], p.y + DY[d], gz, d ^ 2)) { bt.dir = d; break; }
        }
      }
    }
    var s = M.rotSize(type.w, type.h, bt.dir);
    var x = p.x - Math.floor((s.w - 1) / 2), y = p.y - Math.floor((s.h - 1) / 2);
    var args = { type: type.id, x: x, y: y, dir: bt.dir }, r = R.build(args, { test: true });
    var z = r.ok ? r.z : 0, ox, oy, ghosts = [], ctl = R.kindOf(type) || {};
    if (!r.ok) for (oy = 0; oy < s.h; oy++) for (ox = 0; ox < s.w; ox++) if (M.inBounds(x + ox, y + oy)) z = Math.max(z, M.maxZ(x + ox, y + oy));
    for (oy = 0; oy < s.h; oy++) {
      for (ox = 0; ox < s.w; ox++) {
        if (!M.inBounds(x + ox, y + oy)) continue;
        ghosts.push({ x: x + ox, y: y + oy, el: { t: ctl.elType || 'ride', type: type.id, dir: bt.dir, colors: type.colors, z: z, fz: z, top: z + type.height, ox: ox, oy: oy, fw: s.w, fh: s.h } });
      }
    }
    return { args: args, result: r, ghosts: ghosts, rect: { x: x, y: y, w: s.w, h: s.h }, single: type.w * type.h === 1 };
  }
  function showPreview(pv, okTip) {
    if (!pv) { RN.clearGhosts(); G.tools.setTip(null); return; }
    RN.setGhosts(pv.ghosts);
    var r = pv.result;
    if (r.ok && !okTip) G.tools.showCost(r);
    else if (r.ok) G.tools.setTip(okTip, 'info');
    else G.tools.setTip(G.tErr(r), 'error');
  }
  // The tool rule (73-input.ui.js): the catalogue is the placement tool's
  // window. It opens before a ride is chosen, so it is linked by name rather
  // than by a `window` property (which is only known once the tool has run).
  G.tools.link('ride.build', 'ride.new');
  var buildTool = {
    id: 'ride.build', cursor: 'crosshair',
    onHover: function (p) { bt.hover = buildPreview(p); showPreview(bt.hover); },
    onDown: function (p) {
      bt.hover = buildPreview(p);
      if (!bt.hover) return;
      var r = R.build(bt.hover.args);
      if (!r.ok) { UI.toastResult(r); return; }
      var ride = R.get(r.id);
      if (R.isAttraction(ride)) RU.placeHuts(ride.id, 'entrance', true);
      else { bt.hover = buildPreview(p); showPreview(bt.hover); }
    },
    onKey: function (ev) {
      if (ev.key !== 'r' && ev.key !== 'R') return false;
      bt.dir = (bt.dir + 1) & 3;
      bt.manual = true;
      bt.hover = buildPreview(G.input.pointer());
      showPreview(bt.hover);
      return true;
    },
    onCancel: function () { bt.hover = null; },
    drawOverlay: function (view, ctx) {
      var pv = bt.hover;
      if (!pv) return;
      var ok = pv.result.ok, q = pv.rect;
      view.markRect(ctx, q.x, q.y, q.x + q.w - 1, q.y + q.h - 1, ok ? OKF : BADF, ok ? OKL : BADL, 1.5);
      if (pv.single) view.markEdge(ctx, q.x, q.y, bt.dir, '#ffd23f', 4);
    },
  };

  var ht = { id: 0, role: 'entrance', chain: false, hover: null };
  function hutPreview(p) {
    var ride = R.get(ht.id);
    if (!ride || !p || !p.onMap) return null;
    // Huts stand at the height of the ride's base, which may float above the
    // land: pick on that plane first, then on the ground.
    var spots = R.hutSpots(ride, ht.role), spot = null, q = p.atHeight ? p.atHeight(ride.z) : null, i;
    if (q) for (i = 0; i < spots.length; i++) if (spots[i].x === q.x && spots[i].y === q.y) { spot = spots[i]; break; }
    for (i = 0; i < spots.length && !spot; i++) if (spots[i].x === p.x && spots[i].y === p.y) spot = spots[i];
    if (!spot) return { result: G.fail('ride.err.hutSpot'), ghosts: [], spot: null };
    var r = R.placeHut({ id: ride.id, role: ht.role, x: spot.x, y: spot.y, dir: spot.dir }, { test: true });
    var gz = M.maxZ(spot.x, spot.y);
    return {
      result: r, spot: spot,
      ghosts: [{ x: spot.x, y: spot.y, el: { t: 'ride.hut', role: ht.role === 'exit' ? 1 : 0, dir: spot.dir, z: Math.min(gz, spot.z), fz: spot.z, top: spot.z + R.HUT_H, colors: ride.colors } }],
    };
  }
  var hutTool = {
    id: 'ride.hut', cursor: 'crosshair',
    onHover: function (p) {
      ht.hover = hutPreview(p);
      if (!ht.hover) { RN.clearGhosts(); G.tools.setTip(G.t('ride.tool.' + ht.role), 'info'); return; }
      RN.setGhosts(ht.hover.ghosts);
      // (a spot the ride's own track shuts in, hutSpots' `inside`: the kind's UI may have a word on it)
      if (ht.hover.result.ok && ht.hover.spot && ht.hover.spot.inside && G.i18n.has('ride.tool.inside')) { G.tools.setTip(G.t('ride.tool.inside'), 'error'); return; }
      // (a hut costs nothing; when scenery gives way for it the tip says so, with what comes back)
      if (ht.hover.result.ok && ht.hover.result.cleared) { G.tools.showCost(ht.hover.result); return; }
      G.tools.setTip(ht.hover.result.ok || !ht.hover.spot ? G.t('ride.tool.' + ht.role) : G.tErr(ht.hover.result), ht.hover.result.ok || !ht.hover.spot ? 'info' : 'error');
    },
    onDown: function (p) {
      var pv = hutPreview(p), ride = R.get(ht.id);
      if (!pv || !pv.spot || !ride) return;
      var r = R.placeHut({ id: ride.id, role: ht.role, x: pv.spot.x, y: pv.spot.y, dir: pv.spot.dir });
      if (!r.ok) { UI.toastResult(r); return; }
      if (ht.chain && ht.role === 'entrance' && !ride.exit) { ht.role = 'exit'; hutTool.onHover(p); return; }
      G.tools.cancel();
      RU.open(ride.id);
    },
    onCancel: function () {
      var id = ht.id, chained = ht.chain;
      ht.hover = null; ht.id = 0;
      if (chained && R.get(id)) RU.open(id);
    },
    drawOverlay: function (view, ctx) {
      var ride = R.get(ht.id);
      if (!ride) return;
      var spots = R.hutSpots(ride, ht.role), hv = ht.hover && ht.hover.spot;
      for (var i = 0; i < spots.length; i++) {
        var s = spots[i], cur = hv && hv.x === s.x && hv.y === s.y;
        if (cur) view.markFlat(ctx, s.x, s.y, s.z, ht.hover.result.ok ? OKF : BADF, ht.hover.result.ok ? OKL : BADL, 2);
        else if (s.inside) view.markFlat(ctx, s.x, s.y, s.z, 'rgba(120,120,130,0.10)', 'rgba(110,110,120,0.45)', 1);
        else view.markFlat(ctx, s.x, s.y, s.z, 'rgba(90,170,255,0.20)', 'rgba(60,130,230,0.7)', 1);
      }
    },
  };

  // ============================================================= ride window
  function L(id, fn, dead) { return function () { var r = R.get(id); return r ? fn(r) : (dead === undefined ? '' : dead); }; }
  function act(result) { UI.toastResult(result); return result; }
  function secs(ticks) { return G.t('ride.fmt.sec', { n: Math.round(ticks / G.C.TICKS_PER_SEC) }); }
  function note(text, warn) {
    var el = h('div', { style: { fontSize: '12px', lineHeight: '1.35', color: warn ? '#c0392b' : 'var(--ink-soft)' } });
    return typeof text === 'function' ? UI.bindText(el, text) : UI.bindText(el, function () { return G.t(text); });
  }
  function statusText(r) {
    // out of order: what happened and what the ride is waiting for (a mechanic by name, a free one, a path to the exit)
    if (r.rf) return G.tv(R.waitsFor(r));
    if (r.broken) return G.t('ride.st.brokenLong', { what: G.t('ride.bd.' + r.broken.kind) }) + ' ' + G.tv(R.waitsFor(r));
    if (!R.isAttraction(r)) return G.t('ride.st.' + r.status);
    if (r.status === 'closed' && r.ph === 'idle') return G.t('ride.st.closed');
    var s = G.t('ride.st.' + r.status) + ' · ';
    if (r.ph === 'run') s += G.t('ride.ph.run', { n: r.riders.length });
    else if (r.ph === 'unload') s += G.t('ride.ph.unload');
    else s += G.t('ride.ph.load', { n: r.riders.length, cap: R.capacity(r) });
    return s;
  }
  // The kinds a ride can break down with now (R.breakdownKinds), each once, most likely first.
  function breakdownList(r) {
    var n = {}, order = [];
    R.breakdownKinds(r).forEach(function (k) { if (!n[k]) { n[k] = 0; order.push(k); } n[k]++; });
    order.sort(function (a, b) { return n[b] - n[a]; });
    return order.length ? order.map(function (k) { return G.t('ride.bd.' + k); }).join(', ') : '-';
  }
  function warningText(r) {
    if (!R.isAttraction(r)) return '';
    if (!r.entrance) return G.t('ride.err.noEntrance');
    if (!r.exit) return G.t('ride.err.noExit');
    if (!R.entryPoint(r)) return G.t('ride.warn.noEntryPath');
    var e = R.exitPoint(r);
    if (!e || !e.connected) return G.t('ride.warn.noExitPath');
    if (!R.hasQueue(r)) return G.t('ride.warn.noQueue');
    return '';
  }
  // The picture in a ride window: the whole ride, at the largest zoom at which its footprint and its height
  // fit, aimed at the middle of its height. A kind may follow something that moves (`follow(ride)` of its UI
  // registration: tracked rides follow their first train).
  var VIEW_W = 312, VIEW_H = 160, VIEW_TALL = 232;     // VIEW_TALL: the most a tall ride's picture may take
  function viewportFor(r) {
    var c = R.centre(r), type = R.typeOf(r), kui = kindsUi[r.kind] || {}, id = r.id, zoom = 1;
    // The picture of a ride on screen: its base reaches (w + h) * 8 px below the centre of its
    // footprint, its top height * 8 px above it (8 px to a height unit, 32 px across a tile).
    // The view aims at the middle of that span, so a tall ride loses neither its top nor its feet.
    var base = (r.w + r.h) * 8, top = Math.max(type.height || 0, r.w + r.h) * 8, needH = base + top, needW = (r.w + r.h) * 32;
    var vh = VIEW_H, fitsW = function (z) { return needW * z <= VIEW_W * 1.2; };     // (the side corners of the base may be cut)
    while (zoom > 0.25 && !(needH * zoom <= VIEW_H * 1.05 && fitsW(zoom))) zoom /= 2;
    // A narrow, tall ride gets a taller picture before it gets a smaller one: a drop tower of 48 units
    // is 208 px at half size, where the view of 160 px showed it at a quarter (104 px).
    if (zoom < 1 && fitsW(zoom * 2) && needH * zoom * 2 + 6 <= VIEW_TALL) { zoom *= 2; vh = Math.ceil(needH * zoom) + 6; }
    return W.viewport({
      w: VIEW_W, h: vh, x: c.x, y: c.y, z: r.z + (top - base) / 16, zoom: zoom,
      follow: kui.follow ? function () { var q = R.get(id); return q ? kui.follow(q) : null; } : undefined,
      onClick: function (view) { UI.goTo(view.cam.x, view.cam.y, view.cam.z); },
    });
  }
  function demolishButton(id) {
    return W.button({
      icon: 'trash', label: 'ride.demolish', danger: true, small: true,
      onClick: function () {
        var r = R.get(id);
        if (!r) return;
        UI.confirm({
          title: 'ride.demolish', text: 'ride.demolish.ask', danger: true, pref: 'confirmDemolish',
          params: { name: R.nameOf(r), refund: G.fmt.money(R.refund(r)) },
          onYes: function () { act(R.demolish({ id: id })); },
        });
      },
    });
  }
  function nameInput(id) {
    return W.textInput({ width: 190, maxLength: 40, get: L(id, function (r) { return G.tv(R.nameOf(r)); }), set: function (v) { R.rename({ id: id, name: v }); } });
  }
  // One operating option. A number with a `unit` is named after what it counts on this ride
  // ('ride.op.cycles.swings'); the unit 'time' shows the length of the run instead of a bare count.
  function optionRow(id, key, spec) {
    var get = L(id, function (r) { return r.op[key]; }, 0), set = function (v) { act(R.setOption({ id: id, key: key, value: v })); };
    var ctrl, label = 'ride.op.' + key + (spec.unit ? '.' + spec.unit : '');
    if (spec.values) {
      ctrl = W.dropdown({
        width: 176, get: get, set: set,
        options: spec.values.map(function (v) {
          return { value: v, label: key === 'inspect' ? function () { return v ? G.t('ride.insp.every', { n: v }) : G.t('ride.insp.never'); } : modeLabel(id, key, v) };
        }),
      });
    } else {
      var time = key === 'minWait' || key === 'maxWait';
      ctrl = W.spinner({
        get: get, set: set, min: spec.min, max: spec.max, step: spec.step || 1, width: 72,
        format: function (v) {
          if (time) return v === 0 && key === 'maxWait' ? G.t('ride.op.noLimit') : secs(v);
          var r = spec.unit === 'time' ? R.get(id) : null;
          return r && r.kind === 'flat' ? secs(G.flatRides.cycleTicks(r, R.typeOf(r)) * v) : String(v);
        },
      });
    }
    return W.row(W.label(label), W.spacer(), ctrl);
  }
  // The label of an operating option's value: a type's own modes (type.modeTable, contract "Flat-ride modes")
  // carry their label key, everything else is 'ride.op.<key>.<value>'.
  function modeLabel(id, key, v) {
    var r = R.get(id), mt = r && key === 'mode' ? (R.typeOf(r) || {}).modeTable : null;
    return mt && mt[v] && mt[v].label ? mt[v].label : 'ride.op.' + key + '.' + v;
  }
  /** An option with nothing to choose (a ride of one fixed length) is not shown. */
  function hasChoice(spec) { return spec.values ? spec.values.length > 1 : spec.max > spec.min; }
  function ratingWord(v) { return G.t('ride.rate.' + (v < 2.5 ? 'low' : v < 5 ? 'medium' : v < 7.5 ? 'high' : v < 10 ? 'vhigh' : 'extreme')); }
  function ratingRow(id, key, color) {
    return W.row(
      h('span', { style: { width: '82px' }, text: G.t('ride.rate.' + key) }),
      W.bar({ width: 110, color: color, get: L(id, function (r) { return r.ratings ? r.ratings[key] / 10 : 0; }, 0) }),
      W.label(L(id, function (r) { return r.ratings ? G.fmt.num(r.ratings[key], 2) + '  ' + ratingWord(r.ratings[key]) : '-'; })));
  }
  function pct(v) { return v < 0 ? G.t('ride.unknown') : Math.round(v * 100) + '%'; }
  function ageText(months) {
    return months < 12 ? G.t('ride.fmt.months', { n: Math.floor(months) }) : G.t('ride.fmt.years', { n: G.fmt.num(months / 12, 1) });
  }
  function perMonth(amount) { return G.t('ride.fmt.perMonth', { amount: amount }); }
  /** "$25.00 a month (+18 % for wear)": what the ride costs to run now. */
  function upkeepText(r) {
    var s = perMonth(G.fmt.money(R.runCostPerMonth(r))), up = Math.round((R.upkeepFactor(r) - 1) * 100);
    return up > 0 ? s + ' ' + G.t('ride.upkeep.wear', { n: up }) : s;
  }
  /** How many of the guests in the park would turn the ride down at its price. */
  function dearText(r) {
    if (G.park && G.park.canChargeRides && !G.park.canChargeRides()) return G.t('ride.dear.free');
    var v = R.dearShare(r);
    if (v < 0) return G.t('ride.unknown');
    var n = Math.round(v * 100);
    return G.t(n <= 0 ? 'ride.dear.none' : n >= 100 ? 'ride.dear.all' : 'ride.dear.share', { n: n });
  }
  var S = function (id) { return function () { var r = R.get(id); return r ? R.stats(r) : null; }; };
  function moneyKv(label, id, pick) {
    var st = S(id);
    return W.kv(label, function () { var s = st(); return s ? G.fmt.money(pick(s)) : ''; });
  }

  function coloursTab(id) {
    return {
      id: 'colours', icon: 'pencil', title: 'ride.tab.colours',
      build: function (body) {
        [0, 1, 2].forEach(function (i) {
          body.appendChild(W.group('ride.col.' + i, W.swatches({
            get: L(id, function (q) { return q.colors[i]; }), set: function (c) { R.setColors({ id: id, index: i, color: c }); },
          })));
        });
      },
    };
  }
  function attractionTabs(id) {
    return [
      {
        id: 'main', icon: 'ride', title: 'ride.tab.main',
        build: function (body) {
          var r = R.get(id);
          body.appendChild(viewportFor(r));
          body.appendChild(W.tabs({
            tabs: [{ id: 'closed', label: 'ride.st.closed' }, { id: 'testing', label: 'ride.st.testing' }, { id: 'open', label: 'ride.st.open' }],
            get: L(id, function (q) { return q.status; }),
            // (a ride opens without a path at its entrance or exit, but not without a word beside the pointer)
            set: function (s) {
              var res = act(R.setStatus({ id: id, status: s })), q = R.get(id), info = res.ok && s === 'open' && q ? R.statusInfo(q) : null;
              if (info && info.level === 2 && info.why) UI.toast(info.why.key, { kind: 'error', params: info.why.params });
            },
          }));
          body.appendChild(W.label(L(id, statusText)));
          body.appendChild(note(L(id, warningText), true));
          body.appendChild(W.row(W.label('ride.name'), W.spacer(), nameInput(id)));
          body.appendChild(W.row(
            W.button({ icon: 'door', label: 'ride.hut.entrance', small: true, onClick: function () { RU.placeHuts(id, 'entrance'); } }),
            W.button({ icon: 'door', label: 'ride.hut.exit', small: true, onClick: function () { RU.placeHuts(id, 'exit'); } }),
            W.spacer(), demolishButton(id)));
        },
      },
      {
        id: 'op', icon: 'gear', title: 'ride.tab.op',
        build: function (body) {
          var r = R.get(id), spec = R.options(r);
          for (var key in spec) {
            if (key === 'inspect' || !hasChoice(spec[key])) continue;
            body.appendChild(optionRow(id, key, spec[key]));
            // what the chosen mode makes of the ride: its ratings in that mode, under the dropdown
            if (key === 'mode') {
              var mr = note(L(id, function (q) {
                var k = q.ratings;
                return k ? G.t('ride.op.modeRates', { e: G.fmt.num(k.excitement, 1), i: G.fmt.num(k.intensity, 1), n: G.fmt.num(k.nausea, 1) }) : '';
              }));
              mr.setAttribute('data-mode-rates', '1');
              body.appendChild(mr);
            }
          }
          body.appendChild(W.kv('ride.capacity', L(id, function (q) { return G.t('ride.fmt.riders', { n: R.capacity(q) }); })));
          body.appendChild(W.kv('ride.runLength', L(id, function (q) {
            var ctl = R.kindOf(q), t = R.typeOf(q);
            return q.kind === 'flat' ? secs(G.flatRides.runTicks(q, t)) : (ctl.cycleTicks ? secs(ctl.cycleTicks(q, t)) : '-');
          })));
          body.appendChild(W.kv('ride.maxPerMonth', L(id, function (q) { return G.fmt.int(R.capacityPerMonth(q)); })));
          body.appendChild(note('ride.op.hint'));
        },
      },
      {
        id: 'maint', icon: 'wrench', title: 'ride.tab.maint',
        build: function (body) {
          var r = R.get(id);
          body.appendChild(W.bar({ get: L(id, function (q) { return q.rel / 100; }, 0), color: function (v) { return v > 0.7 ? '#3fa55b' : v > 0.45 ? '#f6b93b' : '#d8433b'; } }));
          body.appendChild(W.kv('ride.reliability', L(id, function (q) { return q.rel + '%'; })));
          body.appendChild(W.kv('ride.downtime', L(id, function (q) { return Math.round(R.stats(q).downtime * 100) + '%'; })));
          body.appendChild(W.kv('ride.breakdowns', L(id, function (q) { return String(q.st.bd); })));
          body.appendChild(W.kv('ride.lastInspection', L(id, function (q) {
            var n = Math.floor((G.state.clock.tick - q.inspected) / G.C.TICKS_PER_DAY);
            return G.t(n < 1 ? 'ride.fmt.today' : n === 1 ? 'ride.fmt.dayAgo' : 'ride.fmt.daysAgo', { n: n });
          })));
          body.appendChild(optionRow(id, 'inspect', R.options(r).inspect));
          // what it can break down with, and a red line while its brakes may fail (R.brakeRisk)
          // (a label over a note line: as a key-value pair the list of five kinds took the width and
          // squeezed the label into a word per line)
          body.appendChild(W.tip(h('div.ride-bd-kinds', null, W.label('ride.bd.kinds'), note(L(id, breakdownList))), 'ride.bd.kinds.tip'));
          // the breakdown it has now, and what that does to the ride and its riders
          var bdNow = note(L(id, function (q) {
            if (!q.broken) return '';
            var k = q.broken.kind;
            return G.t('ride.bd.now', { what: G.t('ride.bd.' + k), does: G.i18n.has('ride.bdx.' + k) ? G.t('ride.bdx.' + k) : '' });
          }), true);
          bdNow.setAttribute('data-bd-now', '1');
          body.appendChild(bdNow);
          body.appendChild(note(L(id, function (q) { var w = R.statusInfo(q).warn; return w ? G.tv(w) : ''; }), true));
          // what the ride waits for, and the two things the player can do about it
          body.appendChild(W.label(L(id, function (q) {
            if (q.broken || q.rf) return statusText(q);
            var w = R.waitsFor(q);
            return w ? G.tv(w) : G.t(R.needsInspection(q) ? 'ride.insp.due' : 'ride.insp.fine');
          })));
          body.appendChild(W.row(
            W.button({
              icon: 'wrench', label: 'ride.inspectNow', small: true, tip: 'ride.inspectNow.tip',
              disabled: L(id, function (q) { return !!(q.broken || q.rf || q.inspNow); }, true),
              onClick: function () { var res = act(R.inspectNow({ id: id })); if (res.ok) UI.toast('ride.inspectNow.done'); },
            }),
            W.button({
              icon: 'wrench', label: 'ride.callMechanic', small: true, tip: 'ride.callMechanic.tip',
              disabled: L(id, function (q) { return !q.broken || !!q.broken.fixAt; }, true),
              onClick: function () { var res = act(R.callMechanic({ id: id })); if (res.ok) UI.toast('ride.callMechanic.done'); },
            })));
          // wear: the age, what it has done to the upkeep, and the way back
          body.appendChild(W.group('ride.wear',
            W.kv('ride.age', L(id, function (q) { return ageText(R.stats(q).age); })),
            W.kv('ride.sinceRefurb', L(id, function (q) { return q.ref ? ageText(R.wear(q)) : G.t('ride.refurb.never'); })),
            W.kv('ride.upkeep', L(id, upkeepText)),
            W.row(note(L(id, function (q) {
              return q.rf ? '' : G.t(R.wear(q) < R.REFURB_MIN ? 'ride.refurb.new' : 'ride.refurb.hint', { days: Math.round(R.REFURB_TICKS / G.C.TICKS_PER_DAY) });
            })), W.spacer(), W.button({
              icon: 'wrench', small: true,
              label: L(id, function (q) { return G.t('ride.refurb.btn', { cost: G.fmt.money(R.refurbishCost(q)) }); }),
              disabled: L(id, function (q) { var res = R.refurbish({ id: q.id }, { test: true }); return !res.ok && res.err !== 'err.noMoney'; }, true),
              onClick: function () {
                var q = R.get(id), test = q ? R.refurbish({ id: id }, { test: true }) : null;
                if (!q) return;
                if (!test.ok) { act(test); return; }
                UI.confirm({
                  title: 'ride.refurb.title', text: 'ride.refurb.ask',
                  params: { name: R.nameOf(q), cost: G.fmt.money(test.cost), days: Math.round(R.REFURB_TICKS / G.C.TICKS_PER_DAY) },
                  onYes: function () { act(R.refurbish({ id: id })); },
                });
              },
            }))));
          body.appendChild(note('ride.maint.hint'));
        },
      },
      upgradesTab(id),
      coloursTab(id),
      guestsTab(id),
      {
        id: 'stats', icon: 'chart', title: 'ride.tab.stats',
        build: function (body) {
          var st = S(id);
          body.appendChild(ratingRow(id, 'excitement', '#3fa55b'));
          body.appendChild(ratingRow(id, 'intensity', '#f28a2e'));
          body.appendChild(ratingRow(id, 'nausea', '#9a55d4'));
          body.appendChild(note(L(id, function (q) {
            var m = q.mods || {}, parts = [];
            if (m.scenery > 0.02) parts.push(G.t('ride.mod.scenery'));
            if (m.age < 0.97) parts.push(G.t('ride.mod.age'));
            if (m.weather < 0.99) parts.push(G.t('ride.mod.rain'));
            if (m.weather > 1.005) parts.push(G.t('ride.mod.shelter'));
            return parts.join(' · ');
          })));
          body.appendChild(W.kv('ride.custPerMonth', function () { var s = st(); return s ? G.fmt.int(s.customersPerMonth) : ''; }));
          body.appendChild(W.kv('ride.custTotal', function () { var s = st(); return s ? G.fmt.int(s.customers) : ''; }));
          body.appendChild(W.kv('ride.queue', L(id, function (q) { return G.t('ride.fmt.queue', { n: q.queue.length, cap: R.queueCapacity(q) }); })));
          body.appendChild(W.kv('ride.queueTime', function () { var s = st(); return s ? secs(s.queueTime) : ''; }));
          body.appendChild(W.kv('ride.popularity', function () { var s = st(); return s ? pct(s.popularity) : ''; }));
          body.appendChild(W.kv('ride.satisfaction', function () { var s = st(); return s ? pct(s.satisfaction) : ''; }));
          body.appendChild(W.kv('ride.age', function () { var s = st(); return s ? ageText(s.age) : ''; }));
        },
      },
      {
        id: 'income', icon: 'coin', title: 'ride.tab.income',
        build: function (body) {
          body.appendChild(W.row(W.label('ride.price'), W.spacer(), W.price({
            max: R.MAX_PRICE, get: L(id, function (q) { return q.price; }, 0), set: function (v) { R.setPrice({ id: id, price: v }); },
          })));
          body.appendChild(W.kv('ride.fairPrice', L(id, function (q) { return G.fmt.money(R.fairPrice(q)); })));
          body.appendChild(W.tip(W.kv('ride.dear', L(id, dearText)), 'ride.dear.tip'));
          body.appendChild(note(function () { return G.park && G.park.canChargeRides && !G.park.canChargeRides() ? G.t('ride.price.gateOnly') : ''; }, true));
          body.appendChild(moneyKv('ride.incomePerMonth', id, function (s) { return s.incomePerMonth; }));
          body.appendChild(moneyKv('ride.costPerMonth', id, function (s) { return s.costPerMonth; }));
          body.appendChild(moneyKv('ride.profitPerMonth', id, function (s) { return s.profitPerMonth; }));
          body.appendChild(W.kv('ride.upkeep', L(id, upkeepText)));
          // a ride with a photo point sells pictures at its exit (the guests module books them to the ride)
          if (R.get(id) && R.get(id).photo) {
            body.appendChild(W.tip(W.kv('ride.photos', L(id, function (q) {
              var n = q.st.ph | 0;
              return G.t('ride.photos.val', { n: n, amount: G.fmt.money(n * (G.guests && G.guests.PHOTO_PRICE || 0)) });
            })), 'ride.photos.tip'));
          }
          body.appendChild(moneyKv('ride.incomeTotal', id, function (s) { return s.income; }));
          body.appendChild(moneyKv('ride.profitTotal', id, function (s) { return s.profit; }));
          body.appendChild(W.kv('ride.assetValue', L(id, function (q) { return G.fmt.money(R.refund(q)); })));   // what demolishing pays
        },
      },
    ];
  }
  kindsUi.flat = { tabs: attractionTabs };

  // ------------------------------------------------- what the guests make of a ride
  // Counted from the guests' own records: who is walking to the ride, who calls it his favourite, and
  // every thought anybody holds that names it. G.guests.aboutRide(id) is used when the guests module
  // offers it; else the same is read from its public state. (Each guest keeps his last six thoughts.)
  var aboutCache = { id: 0, at: -1e9, v: null };
  function countAbout(id) {
    var GU = G.guests, out = { heading: [], favourite: [], thoughts: [] };
    if (!GU || !GU.list) return out;
    var list = GU.list(), ST = GU.ST || {}, by = {};
    for (var i = 0; i < list.length; i++) {
      var g = list[i], th = g.th;
      if (g.tg === id && (g.s === ST.GORIDE || g.s === ST.JOIN)) out.heading.push(g.id);
      if (g.fav === id && g.in) out.favourite.push(g.id);
      for (var k = 0; th && k < th.length; k++) {
        if (th[k][1] !== id) continue;
        var e = by[th[k][0]];
        if (!e) { e = by[th[k][0]] = { code: th[k][0], ids: [] }; out.thoughts.push(e); }
        e.ids.push(g.id);
      }
    }
    return out;
  }
  // The guests module's own answer, in the shape used here: lists of guest ids wherever it gives them.
  function fromModule(a) {
    var out = { heading: [], favourite: [], thoughts: [] };
    function ids(v) { return Array.isArray(v) ? v.map(function (g) { return typeof g === 'object' && g ? g.id : g; }) : []; }
    out.heading = ids(a.heading || a.going); out.favourite = ids(a.favourite || a.fav);
    var th = a.thoughts || [];
    if (!Array.isArray(th)) th = Object.keys(th).map(function (code) { return { code: code, ids: th[code] }; });
    th.forEach(function (e) { if (e && e.code) out.thoughts.push({ code: e.code, ids: ids(e.ids || e.guests) }); });
    return out;
  }
  function aboutRide(id) {
    var now = G.platform.now();
    if (aboutCache.id === id && now - aboutCache.at < 400 && now >= aboutCache.at) return aboutCache.v;
    var GU = G.guests, v = null, r = R.get(id);
    if (GU && GU.aboutRide) { try { var a = GU.aboutRide(id); if (a && (a.thoughts || a.heading)) v = fromModule(a); } catch (e) { v = null; } }
    if (!v) v = countAbout(id);
    v.queue = r && r.queue ? r.queue.slice() : [];
    v.riding = r && r.riders ? r.riders.slice() : [];
    v.thoughts.sort(function (a, b) { return b.ids.length - a.ids.length || (a.code < b.code ? -1 : 1); });
    aboutCache.id = id; aboutCache.at = now; aboutCache.v = v;
    return v;
  }
  var GROUPS = ['queue', 'riding', 'heading', 'favourite'];
  function guestsTab(id) {
    var sel = { key: '' };                 // 'queue' | 'riding' | 'heading' | 'favourite' | 't:<thought code>'
    function idsOf(a) {
      if (!sel.key) return [];
      if (sel.key.charAt(1) !== ':') return a[sel.key] || [];
      for (var i = 0; i < a.thoughts.length; i++) if (a.thoughts[i].code === sel.key.slice(2)) return a.thoughts[i].ids;
      return [];
    }
    function shown() {
      var GU = G.guests, out = [];
      if (!GU || !GU.get) return out;
      idsOf(aboutRide(id)).forEach(function (gid) { var g = GU.get(gid); if (g) out.push(g); });
      return out;
    }
    function thoughtText(code) {
      var GU = G.guests;
      return GU && GU.thought ? G.tv(GU.thought([code, id, 0])) : code;
    }
    return {
      id: 'guests', icon: 'guests', title: 'ride.tab.guests',
      build: function (body) {
        var row = h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px' } });
        GROUPS.forEach(function (key) {
          var n = h('b'), b = h('button.w-btn.small', {
            style: { justifyContent: 'space-between', fontWeight: '600' }, tip: 'ride.guests.pick',
            on: { click: function () { G.sfx('ui.click'); sel.key = sel.key === key ? '' : key; UI.refresh(); } },
          }, h('span', { text: G.t('ride.guests.' + key) }), n);
          b.setAttribute('data-group', key);
          UI.bind(function () {
            var s = String(aboutRide(id)[key].length);
            if (n.textContent !== s) n.textContent = s;
            b.classList.toggle('primary', sel.key === key);
          });
          row.appendChild(b);
        });
        body.appendChild(row);
        body.appendChild(h('div.w-group-title', { text: G.t('ride.guests.think') }));
        var rows = [];
        body.appendChild(W.list({
          height: 126, rowH: 30, wrap: true, empty: 'ride.guests.noThoughts',     // (two lines: a thought that names a long ride is not cut)
          count: function () { rows = aboutRide(id).thoughts; return rows.length; },
          row: function (i, el) {
            var e = rows[i];
            if (!e) return;
            var s = G.fmt.int(e.ids.length) + ' \u00d7 ' + thoughtText(e.code);
            if (el.textContent !== s) el.textContent = s;
            el._tip = s;
          },
          selected: function (i) { return !!rows[i] && sel.key === 't:' + rows[i].code; },
          onClick: function (i) { if (rows[i]) sel.key = sel.key === 't:' + rows[i].code ? '' : 't:' + rows[i].code; },
        }));
        // the guests behind the figure or the thought picked above
        var who = [];
        body.appendChild(UI.bindText(h('div', { style: { fontSize: '12px', fontWeight: '700', lineHeight: '1.3', color: 'var(--teal-dark)' } }), function () {
          if (!sel.key) return G.t('ride.guests.pick');
          var name = sel.key.charAt(1) === ':' ? '\u201c' + thoughtText(sel.key.slice(2)) + '\u201d' : G.t('ride.guests.' + sel.key);
          return G.t('ride.guests.who', { n: shown().length, what: name });
        }));
        body.appendChild(W.list({
          height: 110, rowH: 22, empty: 'ride.guests.nobody',
          count: function () { who = shown(); return who.length; },
          row: function (i, el) {
            var g = who[i], GU = G.guests;
            if (!g) return;
            var s = G.tv(GU.nameOf(g)) + ' \u00b7 ' + G.tv(GU.activity(g));
            if (el.textContent !== s) el.textContent = s;
          },
          onClick: function (i) {
            var g = who[i], GU = G.guests;
            if (!g || !GU.get(g.id)) return;
            if (GU.ui && GU.ui.open) GU.ui.open(g.id);
            var p = GU.position(g);
            UI.goTo(p.x, p.y, p.z);
          },
        }));
      },
    };
  }

  // ============================================================== thumbnails
  // A ride type's picture in the New ride window (a-ride-previews): the card's thumbnail and, for the type
  // under the pointer, a larger preview that runs. Both are drawn by the builders the world uses: GF.get(type)
  // for a flat ride (its base, its moving parts in mid-run, its front), the kind's preview(c, type, w, h) or
  // drawStatic(p, o) for the others (a tracked ride draws a stretch of its first design with the track
  // families and car shapes of 46-track.ui.js). Once the art skin routes those lookups through
  // G.skins.resolve, the pictures follow the skin. RU.previewGround(p, o) paints the ground under a preview
  // (a skin may replace it).
  var PREVIEW_IDS = [];
  for (var pi = 0; pi < 40; pi++) PREVIEW_IDS.push(3 + pi * 5 + (pi % 3));
  function previewGround(p, o) {
    var m = 0.35, x0 = -o.hx - m, y0 = -o.hy - m, x1 = o.hx + m, y1 = o.hy + m;
    p.poly([x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0], '#86bf5e');
    p.poly([x0, y1, 0, x1, y1, 0, x1, y1, -0.6, x0, y1, -0.6], '#6a9a49');
    p.poly([x1, y0, 0, x1, y1, 0, x1, y1, -0.6, x1, y0, -0.6], '#5c8a3e');
  }
  // The animation state of a preview at time t (ticks): a run of three cycles of the type's standard mode with
  // a full load, then a short pause at the platform.
  function previewAnim(type, t) {
    var a = animState(null), ramp = type.ramp || 0, ct = type.cycleTicks || 150, total = ramp + ct * 3, T0 = t % (total + 60);
    var mode = G.flatRides && G.flatRides.defaultMode ? G.flatRides.defaultMode(type) : null, named = type.modeTable && mode ? type.modeTable[mode] : null;
    a.t = t; a.run = T0 < total; a.T = a.run ? T0 : 0; a.total = total; a.u = a.run ? T0 / total : 0; a.ph = a.run ? 'run' : 'load';
    a.n = Math.min(type.capacity || 0, PREVIEW_IDS.length); a.ids = PREVIEW_IDS; a.cycles = 3; a.ct = ct;
    a.mode = type.modeTable ? mode : type.modes ? 'normal' : null;
    a.wild = named && typeof named.wild === 'number' ? named.wild : 0; a.back = false;
    return a;
  }
  /** Paint ride type typeId into canvas cv (w x hh CSS px): opt.ground under it, opt.t the time of its animation. */
  function paintType(cv, typeId, w, hh, opt) {
    opt = opt || {};
    var type = R.type(typeId), dpr = Math.min(3, window.devicePixelRatio || 1), c = cv.getContext('2d'), kui = kindsUi[type.kind] || {};
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    try {
      if (kui.preview && opt.ground) {
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (kui.preview(c, type, w, hh, opt) !== false) return;
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
      }
      var o = makeOpts(typeId, 2, type.colors || DEF_COLORS, type.w, type.h), d = dims(o), m = opt.ground ? 0.86 : 1;
      var s = Math.min(w / d.w, hh / d.h) * m;
      c.setTransform(dpr * s, 0, 0, dpr * s, dpr * (w / 2 - (d.w / 2 - d.ax) * s), dpr * (hh / 2 + (d.ay - d.h / 2) * s));
      var p = I.pen(c, 0);
      o.rot = 0;
      if (opt.ground && type.kind !== 'tracked') RU.previewGround(p, o);
      if (kui.drawStatic) kui.drawStatic(p, o);
      else {
        var g = artOf(typeId), a = opt.t !== undefined ? previewAnim(type, opt.t) : animState(null);
        if (opt.t === undefined) { a.n = Math.min(type.capacity || 0, 8); a.ids = PREVIEW_IDS; }
        var whole = function (cc) {
          var pp = cc === c ? p : I.pen(cc, 0);
          if (g.platform !== false) GF.platform(pp, o, g.platform);
          if (g.fence !== false) GF.fence(pp, o, false, o.c2);
          if (g.base) g.base(pp, o);
          if (g.anim) g.anim(pp, o, a, false);
          if (g.front) g.front(pp, o);
          if (g.fence !== false) GF.fence(pp, o, true, o.c2);
        };
        // art the active skin inherits is finished as the world finishes its sprites (G.skins post)
        if (g.finish) g.finish({ w: d.w, h: d.h, ax: d.ax, ay: d.ay, draw: whole }).draw(c);
        else whole(c);
      }
    } catch (e) { G.reportError(e, 'ride thumb ' + typeId); }
  }
  function canvasOf(w, hh) {
    var dpr = Math.min(3, window.devicePixelRatio || 1), cv = h('canvas');
    cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
    cv.style.width = w + 'px'; cv.style.height = hh + 'px';
    return cv;
  }
  /** Small canvas picture of a ride type (New ride window). */
  function thumb(typeId, w, hh) {
    var cv = canvasOf(w, hh);
    paintType(cv, typeId, w, hh);
    return cv;
  }
  /**
   * The running preview of a ride type: a canvas that redraws itself some 15 times a second for as long as it
   * is in the page (it stops once it has been taken out). The time runs on the page clock, not the game's, so
   * a paused game still shows the ride at work.
   */
  function preview(typeId, w, hh) {
    var cv = canvasOf(w, hh), type = R.type(typeId), seen = false, last = -1e9, t0 = G.platform.now(), animated = type.kind !== 'tracked' && !(kindsUi[type.kind] || {}).drawStatic;
    cv.className = 'ride-preview';
    cv.setAttribute('data-type', typeId);
    paintType(cv, typeId, w, hh, { ground: true, t: 0 });
    if (!animated || typeof requestAnimationFrame !== 'function') return cv;
    function frame() {
      if (!cv.isConnected) { if (seen) return; }
      else seen = true;
      requestAnimationFrame(frame);
      var now = G.platform.now();
      if (!seen || now - last < 66) return;
      last = now;
      paintType(cv, typeId, w, hh, { ground: true, t: (now - t0) * G.C.TICKS_PER_SEC / 1000 });
      cv.frames = (cv.frames || 0) + 1;
    }
    requestAnimationFrame(frame);
    return cv;
  }

  // ========================================================= New ride window
  var CATS = ['gentle', 'thrill', 'coaster', 'water', 'transport', 'shop'];
  var CAT_ICON = { gentle: 'ride.gentle', thrill: 'ride.thrill', coaster: 'coaster', water: 'water', transport: 'ride.transport', shop: 'shop' };
  var sel = { type: null };
  function available(cat) {
    return R.types().filter(function (d) { return d.category === cat && G.content.available('ride', d.id); });
  }
  function detailPanel() {
    var box = h('div', { style: { minHeight: '112px', display: 'flex', flexDirection: 'column', gap: '3px' } }), shown = null;
    UI.bind(function () {
      var type = sel.type ? R.type(sel.type) : null, key = (type ? type.id : '') + G.i18n.lang;
      if (key === shown) return;
      shown = key;
      UI.clear(box);
      if (!type) { box.appendChild(h('div', { style: { color: 'var(--ink-soft)', fontSize: '12px' }, text: G.t('ride.new.pick') })); return; }
      // the running preview beside the name and the description
      var pv = preview(type.id, 132, 92);
      pv.style.flex = 'none'; pv.style.borderRadius = '8px'; pv.style.background = 'linear-gradient(#d7ecf7, #f1f7e8)';
      var words = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px', minWidth: '0' } });
      box.appendChild(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'flex-start' } }, pv, words));
      words.appendChild(h('div', { style: { fontWeight: '700' }, text: G.t(type.nameKey) }));
      words.appendChild(h('div', { style: { fontSize: '12px', lineHeight: '1.35', color: 'var(--ink-soft)' }, text: G.t(type.descKey) }));
      var line = function (k, v) { box.appendChild(h('div.w-kv', null, h('span.w-kv-k', { text: G.t(k) }), h('span.w-kv-v', { text: v }))); };
      // A tracked ride is laid piece by piece: its type has no footprint and no fixed price.
      if (type.kind === 'tracked') {
        line('ride.new.cost', G.t('ride.new.perPiece', { amount: G.fmt.money(type.pieceCost) }));
        line('ride.new.size', G.t('ride.new.sizeTrack'));
      } else {
        line('ride.new.cost', G.fmt.money(type.cost));
        line('ride.new.size', type.w + ' x ' + type.h);
      }
      if (type.ratings) {
        line('ride.new.ratings', G.t('ride.new.ratingsVal', { e: G.fmt.num(type.ratings.excitement, 1), i: G.fmt.num(type.ratings.intensity, 1), n: G.fmt.num(type.ratings.nausea, 1) }));
        line('ride.capacity', G.t('ride.fmt.riders', { n: type.capacity }));
      }
      if (type.items) line('ride.new.sells', type.items.map(function (it) { var d = G.shops.item(it); return G.t(d.nameKey); }).join(', '));
      line('ride.new.running', perMonth(G.fmt.money(R.runCostPerMonth(null, type))));
      // what the scenario forbids, said here and not only at the building site
      var cap = R.heightLimit(type);
      if (cap) box.appendChild(h('div.ride-new-forbidden', { style: { fontSize: '12px', fontWeight: '600', color: '#c0392b' }, text: G.t('ride.new.tooTallWhy', { h: type.height * G.C.ZU_M, n: cap * G.C.ZU_M }) }));
    });
    return box;
  }
  function newTab(cat) {
    return {
      id: cat, icon: CAT_ICON[cat] || 'ride', title: 'ride.cat.' + cat,
      build: function (body, win) {
        var list = available(cat), sig = list.length, cur = sel.type ? R.type(sel.type) : null;
        if (cur && cur.category !== cat) sel.type = null;       // the detail panel shows a ride of this tab or nothing
        // A finished research project adds a card: rebuild when the list grows.
        UI.bind(function () {
          var n = available(cat).length;
          if (n !== sig) { sig = n; setTimeout(function () { if (UI.getWindow('ride.new') === win) win.rebuild(); }, 0); }
        });
        body.appendChild(h('div', { style: { fontWeight: '700' }, text: G.t('ride.cat.' + cat) }));
        // four cards to a row, three rows without scrolling at 1280 x 720
        var grid = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '432px', overflowY: 'auto', padding: '2px', alignContent: 'flex-start' } });
        list.forEach(function (type) {
          var card = h('button', {
            style: { width: '104px', padding: '4px 2px 5px', borderRadius: '10px', border: '1px solid var(--line)', background: '#fffdf6', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', cursor: 'pointer' },
            on: { click: function () { G.sfx('ui.click'); RU.startBuild(type.id); } },
          }, thumb(type.id, 96, 60),
          h('span', { style: { fontSize: '11.5px', fontWeight: '600', lineHeight: '1.15', textAlign: 'center' }, text: G.t(type.nameKey) }),
          h('span', { style: { fontSize: '11px', color: 'var(--ink-soft)' }, text: type.kind === 'tracked' ? G.t('ride.new.perPiece', { amount: G.fmt.money(type.pieceCost) }) : G.fmt.money(type.cost) }));
          // a ride the scenario's height limit forbids: greyed, and marked in place of its price
          if (R.heightLimit(type)) {
            card.setAttribute('data-forbidden', 'height');
            card.firstChild.style.opacity = '0.45';
            card.lastChild.textContent = G.t('ride.new.tooTall');
            card.lastChild.style.color = '#c0392b'; card.lastChild.style.fontWeight = '700';
          }
          card.setAttribute('data-type', type.id);
          card.addEventListener('pointerenter', function () { if (!G.tools.isActive('ride.build')) sel.type = type.id; UI.invalidate(); });
          UI.bind(function () {
            var on = sel.type === type.id;
            card.style.borderColor = on ? 'var(--teal)' : 'var(--line)';
            card.style.boxShadow = on ? '0 0 0 2px var(--teal)' : 'none';
          });
          grid.appendChild(card);
        });
        if (!list.length) grid.appendChild(h('div', { style: { color: 'var(--ink-soft)', fontSize: '12px', padding: '14px 4px' }, text: G.t('ride.new.none') }));
        body.appendChild(grid);
        body.appendChild(detailPanel());
        body.appendChild(note('ride.new.hint'));
      },
    };
  }
  function newWinDef() {
    var cats = CATS.filter(function (c) { return R.types().some(function (d) { return d.category === c; }); });
    return { id: 'ride.new', title: 'ride.new.title', icon: 'ride', w: 466, tabs: cats.map(newTab) };
  }

  // ============================================================== ride list
  // The park's management screen: one table of the rides and one of the stalls (the shop module adds
  // that tab), every column sortable, prices set in the row, a totals row, a filter, a window that can
  // be made as large as the page. A click on a row opens the ride and shows it on the map.
  var ls = { tab: 'rides', filter: { rides: 'all', shops: 'all' }, sort: { rides: { col: 'name', dir: 1 }, shops: { col: 'name', dir: 1 } } };
  // The upgrades of a ride, bought once and for good: name and price on one line, what it does below.
  function upgradesTab(id) {
    return {
      id: 'up', icon: 'star', title: 'ride.up.title',
      build: function (body) {
        var q0 = R.get(id), ups = Object.keys(R.UPGRADES).filter(function (u) { return q0 && R.upgradeFits(q0, u); });
        if (!ups.length) { body.appendChild(note('ride.up.none')); return; }
        ups.forEach(function (u) {
          var box = W.group('ride.up.' + u,
            W.row(note(G.t('ride.up.' + u + '.tip', upgradeParams(u))), W.spacer(), W.button({
              icon: 'plus', small: true,
              label: L(id, function (q) { return R.hasUpgrade(q, u) ? G.t('ride.up.have') : G.t('ride.up.buy', { cost: G.fmt.money(R.upgradeCost(q, u), { whole: true }) }); }),
              disabled: L(id, function (q) { var res = R.upgrade({ id: q.id, upgrade: u }, { test: true }); return !res.ok && res.err !== 'err.noMoney'; }, true),
              onClick: function () { act(R.upgrade({ id: id, upgrade: u })); },
            })));
          box.setAttribute('data-upgrade', u);
          body.appendChild(box);
        });
        body.appendChild(note('ride.up.hint'));
      },
    };
  }
  // What the text of an upgrade names: its figures, from R.UPGRADES.
  function upgradeParams(u) {
    var d = R.UPGRADES[u];
    return { n: d.reliability || Math.round(((d.excitement || 1) - 1) * 100), wear: Math.round((1 - (d.wear || 1)) * 100) };
  }
  var ST_COLOR = { open: '#3fa55b', closed: '#d8433b', testing: '#f6b93b', broken: '#8e44ad', refurb: '#3f7fe0' };
  var ST_RANK = { broken: 0, refurb: 1, closed: 2, testing: 3, open: 5 };
  var LEVEL_COLOR = ['', '#b8730f', '#c0392b'];
  G.prefs.define('rideListSize', '', function (v) { return typeof v === 'string' && (v === '' || /^\d{3,4}x\d{3,4}$/.test(v)); });
  function money(v) { return G.fmt.money(v); }
  function sum(rows, pick) { var t = 0; for (var i = 0; i < rows.length; i++) t += pick(rows[i]) || 0; return t; }
  function mean(rows, pick) {
    var t = 0, n = 0;
    for (var i = 0; i < rows.length; i++) { var v = pick(rows[i]); if (v >= 0) { t += v; n++; } }
    return n ? t / n : -1;
  }
  function ageShort(months) { return months < 12 ? G.t('ride.fmt.mo', { n: Math.floor(months) }) : G.t('ride.fmt.yr', { n: G.fmt.num(months / 12, 1) }); }
  /** "Broken down · Waiting for a mechanic to be free." */
  // A reason in the table's two lines: its short form where it has one ('<key>.short'); the tip has it all.
  function brief(v, short) { return short && v && v.key && G.i18n.has(v.key + '.short') ? G.t(v.key + '.short', v.params) : G.tv(v); }
  function statusCell(q, full) {
    var s = G.t('ride.st.' + q.info.status);
    if (q.info.why) s += ' · ' + brief(q.info.why, !full);
    return q.info.warn ? s + ' · ' + brief(q.info.warn, !full) : s;      // (brakes at risk: R.brakeRisk)
  }
  function statusTip(q) {
    var r = q.r;
    if (r.broken) return statusText(r);
    return statusCell(q, true);
  }
  // Columns shared by the two tables: the name with its status dot, and the status with its reason.
  function nameColumn(label, totalKey) {
    return {
      id: 'name', label: label, flex: 1.25, min: 150, value: function (q) { return q.name.toLowerCase(); },
      make: function (cell) {
        cell._d = UI.table.dot();
        cell._n = h('span.ell', { style: { fontWeight: '600' } });
        cell.appendChild(cell._d); cell.appendChild(cell._n);
      },
      update: function (cell, q) {
        var c = ST_COLOR[q.info.status];
        if (cell._c !== c) { cell._c = c; cell._d.style.background = c; }
        if (cell._n.textContent !== q.name) cell._n.textContent = q.name;
        cell._tip = q.name;
      },
      total: function (rows) { return G.t(totalKey, { n: rows.length }); },
    };
  }
  function statusColumn() {
    return {
      id: 'status', label: 'ride.list.c.status', flex: 1.3, min: 150, wrap: true,
      value: function (q) { return ST_RANK[q.info.status] - (q.info.status === 'open' && q.info.level ? 1 : 0); },
      text: statusCell, tipOf: statusTip, color: function (q) { return LEVEL_COLOR[q.info.warn ? 2 : q.info.level]; },
      total: function (rows) { return G.t('ride.list.open', { n: sum(rows, function (q) { return q.first !== false && q.info.status === 'open' ? 1 : 0; }) }); },
    };
  }
  /** A price in a row: a spinner whose buttons act on the row it is shown in. */
  function priceCell(get, set, max, disabled) {
    return function (cell) {
      cell.appendChild(W.price({
        max: max, width: 46, disabled: disabled,
        get: function () { return cell._row ? get(cell._row) : 0; },
        set: function (v) { if (cell._row) act(set(cell._row, v)); },
      }));
    };
  }
  function gateOnly() { return !!(G.park && G.park.canChargeRides && !G.park.canChargeRides()); }
  function rating(key) {
    return {
      id: key, label: 'ride.list.c.' + key, tip: 'ride.rate.' + key, width: 38, align: 'right', desc: true,
      value: function (q) { return q.r.ratings ? q.r.ratings[key] : -1; },
      text: function (q) { return q.r.ratings ? G.fmt.num(q.r.ratings[key], 2) : '–'; },
    };
  }
  function pctText(v) { return v < 0 ? '–' : Math.round(v * 100) + '%'; }
  var listTabs = {
    rides: {
      label: 'ride.list.rides', icon: 'ride', attraction: true,
      filters: ['all', 'problems', 'gentle', 'thrill', 'coaster', 'water', 'transport'],
      filterLabel: function (f) { return f === 'all' ? 'ride.list.f.all' : f === 'problems' ? 'ride.list.f.problems' : 'ride.cat.' + f; },
      rows: function (filter) {
        var out = [];
        R.list().forEach(function (r) {
          if (!R.isAttraction(r)) return;
          var type = R.typeOf(r), info = R.statusInfo(r);
          if (filter === 'problems' ? !info.level : filter !== 'all' && type.category !== filter) return;
          out.push({ id: r.id, rid: r.id, r: r, s: R.stats(r), info: info, name: G.tv(R.nameOf(r)) });
        });
        return out;
      },
      columns: function () {
        return [
          nameColumn('ride.list.c.ride', 'ride.list.nRides'),
          statusColumn(),
          rating('excitement'), rating('intensity'), rating('nausea'),
          {
            id: 'customers', label: 'ride.list.c.customers', tip: 'ride.custPerMonth', width: 58, align: 'right', desc: true,
            value: function (q) { return q.s.customersPerMonth; }, text: function (q) { return G.fmt.int(q.s.customersPerMonth); },
            total: function (rows) { return G.fmt.int(sum(rows, function (q) { return q.s.customersPerMonth; })); },
          },
          {
            id: 'queue', label: 'ride.list.c.queue', tip: 'ride.queue', width: 44, align: 'right', desc: true,
            value: function (q) { return q.s.queueLength; }, text: function (q) { return String(q.s.queueLength); },
            tipOf: function (q) { return G.t('ride.fmt.queue', { n: q.s.queueLength, cap: R.queueCapacity(q.r) }); },
            color: function (q) { var cap = R.queueCapacity(q.r); return cap && q.s.queueLength >= cap ? LEVEL_COLOR[1] : ''; },
            total: function (rows) { return G.fmt.int(sum(rows, function (q) { return q.s.queueLength; })); },
          },
          {
            id: 'wait', label: 'ride.list.c.wait', tip: 'ride.queueTime', width: 46, align: 'right', desc: true,
            value: function (q) { return q.s.customers ? q.s.queueTime : -1; }, text: function (q) { return q.s.customers ? secs(q.s.queueTime) : '–'; },
          },
          {
            id: 'price', label: 'ride.list.c.price', tip: 'ride.price', width: 92, align: 'center', desc: true,
            value: function (q) { return R.priceOf(q.r); },
            make: priceCell(function (q) { return q.r.price; }, function (q, v) { return R.setPrice({ id: q.rid, price: v }); }, R.MAX_PRICE, gateOnly),
            update: function (cell, q) { cell._tip = G.t('ride.list.priceTip', { fair: money(R.fairPrice(q.r)), dear: dearText(q.r) }); },
          },
          {
            id: 'profit', label: 'ride.list.c.profit', tip: 'ride.profitPerMonth', width: 72, align: 'right', desc: true,
            value: function (q) { return q.s.profitPerMonth; }, text: function (q) { return money(q.s.profitPerMonth); },
            color: function (q) { return q.s.profitPerMonth < 0 ? LEVEL_COLOR[2] : ''; },
            tipOf: function (q) { return G.t('ride.list.profitTip', { income: money(q.s.incomePerMonth), costs: money(q.s.costPerMonth) }); },
            total: function (rows) { return money(sum(rows, function (q) { return q.s.profitPerMonth; })); },
          },
          {
            id: 'reliability', label: 'ride.list.c.reliability', tip: 'ride.reliability', width: 44, align: 'right',
            value: function (q) { return q.r.rel; }, text: function (q) { return q.r.rel + '%'; },
            color: function (q) { return q.r.rel > 70 ? '' : LEVEL_COLOR[q.r.rel > 45 ? 1 : 2]; },
            total: function (rows) { var v = mean(rows, function (q) { return q.r.rel; }); return v < 0 ? '' : Math.round(v) + '%'; },
          },
          {
            id: 'satisfaction', label: 'ride.list.c.satisfaction', tip: 'ride.satisfaction', width: 44, align: 'right', desc: true,
            value: function (q) { return q.s.satisfaction; }, text: function (q) { return pctText(q.s.satisfaction); },
            total: function (rows) { var v = mean(rows, function (q) { return q.s.satisfaction; }); return v < 0 ? '' : pctText(v); },
          },
          {
            id: 'age', label: 'ride.list.c.age', tip: 'ride.age', width: 52, align: 'right', desc: true,
            value: function (q) { return q.s.age; }, text: function (q) { return ageShort(q.s.age); },
            tipOf: function (q) { return upkeepText(q.r); },
          },
        ];
      },
    },
  };
  function listSize() {
    var m = /^(\d+)x(\d+)$/.exec(G.prefs.get('rideListSize') || '');
    return m ? { w: +m[1], h: +m[2] } : { w: 1030, h: 480 };
  }
  var listDef = {
    id: 'ride.list', title: 'ride.list.title', icon: 'ride.list', w: 1030,
    build: function (body, win) {
      var tab = listTabs[ls.tab] || listTabs.rides, size = listSize();
      if (!listTabs[ls.tab]) ls.tab = 'rides';
      UI.resizable(win, { w: size.w, h: size.h, minW: 560, minH: 260, onResize: function (w, hh) { G.prefs.set('rideListSize', w + 'x' + hh); } });
      body.appendChild(W.row(
        W.tabs({
          tabs: Object.keys(listTabs).map(function (k) { return { id: k, label: listTabs[k].label, icon: listTabs[k].icon }; }),
          get: function () { return ls.tab; }, set: function (v) { if (v !== ls.tab) { ls.tab = v; win.rebuild(); } },
        }),
        W.dropdown({
          width: 184, options: tab.filters.map(function (f) { return { value: f, label: tab.filterLabel(f) }; }),
          get: function () { return ls.filter[ls.tab]; }, set: function (v) { ls.filter[ls.tab] = v; },
        }),
        W.spacer(),
        W.button({ label: 'ride.list.openAll', small: true, onClick: function () { R.setAll('open', !tab.attraction); } }),
        W.button({ label: 'ride.list.closeAll', small: true, onClick: function () { R.setAll('closed', !tab.attraction); } })));
      var table = UI.table({
        columns: tab.columns(), totals: true, rowH: 28, empty: 'ride.list.empty', minHeight: 112,
        rows: function () { return tab.rows(ls.filter[ls.tab]); },
        key: function (q) { return q.id; },
        sort: ls.sort[ls.tab], onSort: function (col, dir) { ls.sort[ls.tab] = { col: col, dir: dir }; },
        onClick: function (q) { var r = R.get(q.rid); if (!r) return; var c = R.centre(r); RU.open(r.id); UI.goTo(c.x, c.y, c.z); },
      });
      win.table = table;
      body.appendChild(table);
      body.appendChild(note('ride.list.hint'));
    },
  };

  // ------------------------------------------------- tabs added by other modules
  // G.rides.ui.addTab({id, icon, title, order, when(ride, type), build(ride, body, win)}): a tab
  // in the window of every ride for which `when` is true (no `when`: every ride). The kind's own
  // tabs keep their order and stand at 10, 20, 30 ...; an added tab goes in by `order` (default
  // 1000: last). An added tab with the id of one of the kind's tabs replaces that tab.
  var addedTabs = [];
  function withAddedTabs(id, tabs) {
    var ride = R.get(id);
    if (!ride || !addedTabs.length) return tabs;
    var type = R.typeOf(ride), rows = tabs.map(function (tb, i) { return { tab: tb, order: (i + 1) * 10, i: i }; });
    addedTabs.forEach(function (def, k) {
      if (def.when && !def.when(ride, type)) return;
      var tab = {
        id: def.id, icon: def.icon, title: def.title,
        build: function (body, win) { var r = R.get(id); if (r) def.build(r, body, win); },
      };
      var same = rows.filter(function (q) { return q.tab.id === def.id; })[0];
      if (same) { same.tab = tab; if (def.order !== undefined) same.order = def.order; return; }
      rows.push({ tab: tab, order: def.order === undefined ? 1000 : def.order, i: tabs.length + k });
    });
    rows.sort(function (a, b) { return a.order - b.order || a.i - b.i; });
    return rows.map(function (q) { return q.tab; });
  }

  // ==================================================================== API
  var tabExt = {};             // tab id -> [fn(ride, body, win)] (RU.extendTab)
  var RU = R.ui = {
    /**
     * Add a tab to ride windows: {id, icon, title (i18n key), order, when(ride, type) -> bool,
     * build(ride, body, win)}. Registering an id again replaces the earlier def. Windows opened
     * afterwards show it.
     */
    addTab: function (def) {
      if (!def || typeof def.id !== 'string' || typeof def.build !== 'function') throw new Error('rides.ui.addTab: id and build required');
      addedTabs = addedTabs.filter(function (d) { return d.id !== def.id; });
      addedTabs.push(def);
      return def;
    },
    removeTab: function (id) { addedTabs = addedTabs.filter(function (d) { return d.id !== id; }); },
    /**
     * Add to a tab another module builds: fn(ride, body, win) runs after the tab with that id has been built
     * (a kind's own tab or an added one), so a module can put its part into a tab it does not own.
     */
    extendTab: function (tabId, fn) { (tabExt[tabId] = tabExt[tabId] || []).push(fn); },
    /** The tabs a ride's window shows: its kind's, with the added ones merged in. */
    tabsFor: function (id) {
      var ride = R.get(id);
      if (!ride) return [];
      var kui = kindsUi[ride.kind] || kindsUi.flat;
      return withAddedTabs(id, (kui.tabs || attractionTabs)(id)).map(function (tab) {
        var ext = tabExt[tab.id];
        if (!ext) return tab;
        var build = tab.build;
        return Object.assign({}, tab, { build: function (body, win) {
          build(body, win);
          ext.forEach(function (fn) { var r = R.get(id); if (r) { try { fn(r, body, win); } catch (e) { G.reportError(e, 'ride tab ' + tab.id); } } });
        } });
      });
    },
    /**
     * UI of a ride kind: {tabs(rideId) -> window tabs, startBuild(type) for a
     * construction flow of its own, drawStatic(p, o) for thumbnails, icon}.
     */
    registerKind: function (kind, def) { kindsUi[kind] = def; return def; },
    kind: function (kind) { return kindsUi[kind] || null; },
    attractionTabs: attractionTabs, coloursTab: coloursTab, moneyKv: moneyKv, act: act,
    /**
     * Add a tab to the list window (the shop module adds 'shops'):
     * {label, icon, attraction (which half "Open all" acts on), filters: [ids], filterLabel(id) -> i18n key,
     *  rows(filter) -> [row], columns() -> columns of G.ui.table}. A row needs {id, rid (the ride's id),
     *  r (the ride), info (R.statusInfo), name}.
     */
    listTab: function (id, def) { listTabs[id] = def; return def; },
    listParts: { nameColumn: nameColumn, statusColumn: statusColumn, priceCell: priceCell, money: money, sum: sum, levelColor: LEVEL_COLOR },
    perMonth: perMonth, aboutRide: aboutRide,
    /** Open the window of a ride or shop. */
    open: function (id, tab) {
      var ride = R.get(id);
      if (!ride) return null;
      var kui = kindsUi[ride.kind] || kindsUi.flat, shop = !R.isAttraction(ride);
      var win = UI.openWindow({
        id: 'ride:' + id, w: 338, icon: kui.icon || (shop ? 'shop' : 'ride'),
        title: function () { var r = R.get(id); return r ? G.tv(R.nameOf(r)) : ''; },
        tabs: RU.tabsFor(id),
        update: function (w) { if (!R.get(id)) w.close(); },
      }, id);
      if (tab) win.setTab(tab);
      return win;
    },
    openNew: function (cat) {
      var win = UI.openWindow(newWinDef());
      if (cat) win.setTab(cat);
      return win;
    },
    /** The list window; tab: 'rides' | 'shops', filter: one of the tab's filters ('problems', a category). */
    openList: function (tab, filter) {
      if (tab && listTabs[tab]) { ls.tab = tab; if (filter && listTabs[tab].filters.indexOf(filter) >= 0) ls.filter[tab] = filter; }
      var win = UI.openWindow(listDef);
      if (tab) win.rebuild();
      return win;
    },
    /** Start building a type: the kind's own flow, or the footprint placement tool. */
    startBuild: function (typeId) {
      var type = R.type(typeId);
      if (!type) return;
      sel.type = typeId;
      var kui = kindsUi[type.kind];
      if (kui && kui.startBuild) { kui.startBuild(type); return; }
      bt.type = typeId; bt.manual = false; bt.tile = '';
      if (!G.tools.isActive('ride.build')) { bt.dir = (2 + RN.main.rot) & 3; G.tools.activate(buildTool); }
      bt.hover = buildPreview(G.input.pointer());
      showPreview(bt.hover);
      UI.invalidate();
    },
    /** Start the tool that places the entrance (then, when chain is set, the exit) of a ride. */
    placeHuts: function (id, role, chain) {
      if (G.tools.active) G.tools.cancel();
      ht.id = id; ht.role = role === 'exit' ? 'exit' : 'entrance'; ht.chain = !!chain; ht.hover = null;
      G.tools.activate(hutTool);
      G.tools.setTip(G.t('ride.tool.' + ht.role), 'info');
    },
    thumb: thumb, preview: preview, previewGround: previewGround, paintType: paintType,
    note: note, live: L, ratingRow: ratingRow, viewportFor: viewportFor, demolishButton: demolishButton, nameInput: nameInput, statusText: statusText,
  };

  G.events.on('rideRemoved', function (ride) {
    delete rideOpts[ride.id];
    UI.closeWindow('ride:' + ride.id);
    if (ht.id === ride.id && G.tools.isActive('ride.hut')) { ht.chain = false; G.tools.cancel(); }
  });
  G.events.on('gameLoaded', function () { rideOpts = {}; sel.type = null; });
  G.events.on('rideChanged', function () { UI.invalidate(); });
  G.events.on('toolChanged', function (tool) { if (!tool || tool.id !== 'ride.build') bt.hover = null; });

  // ------------------------------------------------------ toolbar, shortcuts
  G.icons.register('ride.gentle', '<circle cx="12" cy="12" r="9"/><path d="M8 14.5c1.2 1.6 2.5 2.3 4 2.3s2.8-.7 4-2.3"/><path d="M9 9.5h.01M15 9.5h.01"/>');
  G.icons.register('ride.thrill', '<path d="M13 2 5 13.5h6L10 22l9-12.5h-6.5z"/>');
  G.icons.register('ride.transport', '<rect x="5" y="3.5" width="14" height="13" rx="3"/><path d="M5 11h14M8.5 20l1.5-3.5M15.5 20 14 16.5M9 14h.01M15 14h.01"/>');
  G.icons.register('ride.list', '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3"/><circle cx="4.5" cy="12" r="1.3"/><circle cx="4.5" cy="18" r="1.3"/>');
  function keyFree(k) { return !G.keys.list().some(function (s) { return String(s.key).toLowerCase() === k; }); }
  // L belongs to the land tool (loaded earlier), so the list falls back to O ("overview").
  var keyNew = keyFree('n') ? 'n' : null, keyList = keyFree('l') ? 'l' : keyFree('o') ? 'o' : null;
  function toggleNew() { if (UI.getWindow('ride.new')) UI.closeWindow('ride.new'); else RU.openNew(); }
  UI.toolbar.add({
    id: 'rides.new', group: 'build', order: 40, icon: 'ride', tip: 'ride.new.title', key: keyNew || undefined,
    onClick: toggleNew,
    // lit for everything that started in the catalogue: placing a ride, its huts, laying a track
    active: function () {
      return !!UI.getWindow('ride.new') || G.tools.isActive('ride.build') || G.tools.isActive('ride.hut') ||
        G.tools.isActive('track.start') || G.tools.isActive('track.edit');
    },
  });
  UI.toolbar.add({
    id: 'rides.list', group: 'manage', order: 5, icon: 'ride.list', tip: 'ride.list.title', key: keyList || undefined,
    onClick: function () { UI.toggleWindow(listDef); },
    active: function () { return !!UI.getWindow('ride.list'); },
  });
  if (keyNew) G.keys.register({ id: 'rides.new', key: keyNew, label: 'ride.new.title', fn: toggleNew });
  if (keyList) G.keys.register({ id: 'rides.list', key: keyList, label: 'ride.list.title', fn: function () { UI.toggleWindow(listDef); } });

  // ride.start, ride.breakdown and ride.fixed (asked for by the sim) are in 92-sound.ui.js.

  G.i18n.add({
    en: {
      'ride.new.title': 'New ride or shop', 'ride.new.pick': 'Point at a ride to see what it offers.', 'ride.new.none': 'Nothing here has been invented yet. Fund research to unlock more.',
      'ride.new.hint': 'Click a picture, then click the land. R rotates, Esc or right-click cancels. A ride also needs an entrance and an exit next to it.',
      'ride.new.cost': 'Cost', 'ride.new.perPiece': '{amount} a piece', 'ride.new.sizeTrack': 'your own layout', 'ride.new.size': 'Footprint', 'ride.new.ratings': 'Expected ratings', 'ride.new.ratingsVal': 'E {e} · I {i} · N {n}',
      'ride.new.sells': 'Sells', 'ride.new.running': 'Running cost',
      'ride.cat.gentle': 'Gentle rides', 'ride.cat.thrill': 'Thrill rides', 'ride.cat.coaster': 'Roller coasters', 'ride.cat.water': 'Water rides',
      'ride.cat.transport': 'Transport rides', 'ride.cat.shop': 'Shops, stalls and facilities',
      'ride.tool.entrance': 'Place the entrance next to the ride', 'ride.tool.exit': 'Now place the exit',
      'ride.tab.main': 'Overview', 'ride.tab.op': 'Operation', 'ride.tab.maint': 'Maintenance', 'ride.tab.colours': 'Colours',
      'ride.photos': 'On-ride photos sold', 'ride.photos.val': '{n} ({amount})', 'ride.photos.tip': 'Riders who pass the photo point may buy their picture at the exit: the more exciting the ride and the fuller their pockets, the likelier. The money is part of the ride\'s income',
      'ride.tab.stats': 'Ratings and statistics', 'ride.tab.income': 'Income', 'ride.tab.guests': 'Guests',
      'ride.st.closed': 'Closed', 'ride.st.testing': 'Testing', 'ride.st.open': 'Open', 'ride.st.broken': 'Broken down', 'ride.st.refurb': 'Refurbishing',
      'ride.st.brokenLong': 'Broken down: {what}.',
      'ride.ph.run': 'running with {n} {n:rider|riders}', 'ride.ph.unload': 'riders leaving', 'ride.ph.load': 'loading, {n} of {cap} on board',
      'ride.warn.noEntryPath.short': 'Entrance off the paths', 'ride.warn.noExitPath.short': 'Exit off the paths', 'ride.warn.noQueue.short': 'No queue line',
      'shop.warn.noPath.short': 'Counter off the paths', 'ride.warn.brakesOverdue.short': 'Brakes may fail', 'ride.warn.brakesRel.short': 'Brakes may fail',
      'ride.warn.noEntryPath': 'The entrance does not lead onto a path or queue line.', 'ride.warn.noExitPath': 'The exit does not lead onto a path.',
      'ride.warn.noQueue': 'No queue line: only a few guests can wait at the entrance.',
      'ride.name': 'Name', 'ride.hut.entrance': 'Entrance', 'ride.hut.exit': 'Exit', 'ride.demolish': 'Demolish',
      'ride.demolish.ask': 'Demolish {name}? You get {refund} back.',
      'ride.op.load': 'Depart with', 'ride.op.load.any': 'any load', 'ride.op.load.quarter': 'a quarter load', 'ride.op.load.half': 'half load', 'ride.op.load.full': 'full load',
      'ride.op.minWait': 'Minimum wait', 'ride.op.maxWait': 'Maximum wait', 'ride.op.noLimit': 'no limit', 'ride.op.cycles': 'Cycles per ride',
      'ride.op.cycles.rounds': 'Rounds per ride', 'ride.op.cycles.swings': 'Swings per ride', 'ride.op.cycles.drops': 'Drops per ride', 'ride.op.cycles.time': 'Length of a ride',
      'ride.op.mode': 'Ride mode', 'ride.op.mode.mild': 'gentle', 'ride.op.mode.normal': 'standard', 'ride.op.mode.wild': 'wild',
      'ride.op.dir': 'Direction', 'ride.op.dir.forward': 'forwards', 'ride.op.dir.backward': 'backwards',
      'ride.op.inspect': 'Inspection',
      'ride.op.hint': 'A full ride leaves at once. Otherwise it waits for its load, but never longer than the maximum wait. Longer and wilder rides are more intense and carry fewer guests a month.',
      'ride.capacity': 'Capacity', 'ride.runLength': 'Ride length', 'ride.maxPerMonth': 'Guests a month at best',
      'ride.reliability': 'Reliability', 'ride.downtime': 'Downtime', 'ride.breakdowns': 'Breakdowns so far', 'ride.lastInspection': 'Last inspection',
      'ride.insp.every': 'every {n} days', 'ride.insp.never': 'never', 'ride.insp.due': 'An inspection is due.', 'ride.insp.fine': 'No inspection needed yet.',
      'ride.op.modeRates': 'In this mode: excitement {e}, intensity {i}, nausea {n}',
      'ride.bd.now': 'Now: {what}. {does}',
      'ride.bdx.safety': 'The ride has shut itself down; it runs again once a mechanic resets it.',
      'ride.bdx.restraint': 'Riders stay locked in their seats until a mechanic frees them.',
      'ride.bdx.restraintOpen': 'Riders are let off, and nobody can board until it is fixed.',
      'ride.bdx.drive': 'Its drive has failed; it runs again once a mechanic repairs it.',
      'ride.bdx.control': 'Its controls have failed; it runs again once a mechanic repairs it.',
      'ride.bdx.brakes': 'Trains may not stop in time: keep it closed until a mechanic has fixed the brakes.',
      'ride.bdx.doorsShut': 'Riders are shut inside until a mechanic opens the doors.',
      'ride.bdx.doorsOpen': 'The doors will not close: riders are let off, and nobody can board until it is fixed.',
      'ride.bdx.vehicle': 'One train has stopped where it is, smoking, until a mechanic reaches it.',
      'ride.bdx.lift': 'The lift has stopped: trains on it roll back to the brake below, or wait on it.',
      'ride.bdx.pump': 'The water has stopped: the boats drift to the lowest point.',
      'ride.bd.kinds': 'Can break down with', 'ride.bd.kinds.tip': 'What can go wrong with this ride, the most likely first. Its brakes can fail only when it is neglected: reliability under 50 % or its inspection long overdue',
      'ride.maint.hint': 'Reliability falls with wear and with the time since the last inspection; running costs rise with wear. Mechanics repair and inspect rides.',
      'ride.inspectNow': 'Inspect now', 'ride.inspectNow.tip': 'Send the nearest mechanic to inspect the ride now, whatever the interval',
      'ride.inspectNow.done': 'An inspection has been asked for',
      'ride.callMechanic': 'Call mechanic', 'ride.callMechanic.tip': 'Call the nearest mechanic to this breakdown, whatever his patrol zone',
      'ride.callMechanic.done': 'A mechanic has been called',
      'ride.wear': 'Wear', 'ride.sinceRefurb': 'Last refurbished', 'ride.refurb.never': 'never', 'ride.upkeep': 'Running cost', 'ride.upkeep.wear': '(+{n} % for wear)',
      'ride.refurb.btn': 'Refurbish \u00b7 {cost}', 'ride.refurb.title': 'Refurbish',
      'ride.new.tooTall': 'Too tall here', 'ride.new.tooTallWhy': 'Too tall for this scenario: it stands {h#len} high, and {n#len} above the ground is the limit.',
      'ride.up.title': 'Upgrades', 'ride.up.buy': 'Buy \u00b7 {cost}', 'ride.up.have': 'Fitted',
      'ride.up.none': 'There is nothing to upgrade on this ride.', 'ride.up.hint': 'An upgrade is bought once and stays for good. Its price is added to what the ride is worth.',
      'ride.up.drive': 'Better drive and restraints', 'ride.up.drive.tip': 'Reliability +{n}, and wear costs half as much of it.',
      'ride.up.lights': 'Show lighting and sound', 'ride.up.lights.tip': 'Excitement +{n} %.',
      'ride.up.gates': 'Second loading gate', 'ride.up.gates.tip': 'Guests board and leave in half the time: more rides a month.',
      'ride.refurb.ask': 'Refurbish {name} for {cost}? It closes for {days} days and comes back as reliable, as popular and as cheap to run as a sound ride.',
      'ride.refurb.hint': 'A refurbishment closes the ride for {days} days and takes the wear away.', 'ride.refurb.new': 'Nearly new: nothing to refurbish yet.',
      'ride.col.0': 'Main colour', 'ride.col.1': 'Second colour', 'ride.col.2': 'Trim',
      'ride.rate.excitement': 'Excitement', 'ride.rate.intensity': 'Intensity', 'ride.rate.nausea': 'Nausea',
      'ride.rate.low': 'low', 'ride.rate.medium': 'medium', 'ride.rate.high': 'high', 'ride.rate.vhigh': 'very high', 'ride.rate.extreme': 'extreme',
      'ride.mod.scenery': 'scenery bonus', 'ride.mod.age': 'showing its age', 'ride.mod.rain': 'less fun in the rain', 'ride.mod.shelter': 'popular shelter from the rain',
      'ride.custPerMonth': 'Customers a month', 'ride.custTotal': 'Customers in total', 'ride.queue': 'Queue', 'ride.queueTime': 'Queue time',
      'ride.popularity': 'Popularity', 'ride.satisfaction': 'Satisfaction', 'ride.age': 'Age', 'ride.unknown': 'not known yet',
      'ride.price': 'Ticket price', 'ride.fairPrice': 'Guests find fair', 'ride.price.gateOnly': 'This park may not charge for rides: tickets are free.',
      'ride.incomePerMonth': 'Income a month', 'ride.costPerMonth': 'Costs a month', 'ride.profitPerMonth': 'Profit a month',
      'ride.incomeTotal': 'Income in total', 'ride.profitTotal': 'Profit in total', 'ride.assetValue': 'Resale value',
      'ride.dear': 'Too dear for', 'ride.dear.share': '{n} % of the guests', 'ride.dear.none': 'nobody', 'ride.dear.all': 'everybody', 'ride.dear.free': 'nobody: rides are free here',
      'ride.dear.tip': 'How many of the guests now in the park would turn the ride down at this price',
      'ride.guests.queue': 'In the queue', 'ride.guests.riding': 'On the ride', 'ride.guests.heading': 'On their way here', 'ride.guests.favourite': 'Favourite ride of',
      'ride.guests.think': 'What guests think of it', 'ride.guests.noThoughts': 'Nobody has a thought about this ride yet',
      'ride.guests.pick': 'Click a figure or a thought to see the guests', 'ride.guests.who': '{n} {n:guest|guests}: {what}', 'ride.guests.nobody': 'Nobody',
      'ride.fmt.sec': '{n} s', 'ride.fmt.riders': '{n} {n:rider|riders}', 'ride.fmt.daysAgo': '{n} days ago', 'ride.fmt.dayAgo': 'yesterday', 'ride.fmt.today': 'today', 'ride.fmt.queue': '{n} of {cap}',
      'ride.fmt.months': '{n} {n:month|months}', 'ride.fmt.years': '{n} {n:year|years}', 'ride.fmt.perMonth': '{amount} a month',
      'ride.fmt.mo': '{n} mo', 'ride.fmt.yr': '{n} y',
      'ride.list.title': 'Rides and shops', 'ride.list.rides': 'Rides', 'ride.list.shops': 'Shops',
      'ride.list.openAll': 'Open all', 'ride.list.closeAll': 'Close all', 'ride.list.empty': 'Nothing here',
      'ride.list.f.all': 'All rides', 'ride.list.f.problems': 'Needing attention',
      'ride.list.c.ride': 'Ride', 'ride.list.c.status': 'Status', 'ride.list.c.excitement': 'Exc.', 'ride.list.c.intensity': 'Int.', 'ride.list.c.nausea': 'Nau.',
      'ride.list.c.customers': 'Guests a month', 'ride.list.c.queue': 'Queue', 'ride.list.c.wait': 'Wait', 'ride.list.c.price': 'Ticket',
      'ride.list.c.profit': 'Profit a month', 'ride.list.c.reliability': 'Rel.', 'ride.list.c.satisfaction': 'Sat.', 'ride.list.c.age': 'Age',
      'ride.list.nRides': '{n} {n:ride|rides}', 'ride.list.open': '{n} open',
      'ride.list.priceTip': 'Guests find fair: {fair}. Too dear for: {dear}', 'ride.list.profitTip': 'Income {income}, costs {costs} a month',
      'ride.list.hint': 'Click a heading to sort, a row to open it and see it on the map. Drag the corner to resize the window.',
    },
    zh: {
      'ride.new.title': '新建设施或商店', 'ride.new.pick': '把鼠标移到设施上查看详情。', 'ride.new.none': '这一类还没有研发出任何东西。增加研发经费可以解锁更多。',
      'ride.new.hint': '点击图片，再点击地面。按 R 旋转，按 Esc 或右键取消。游乐设施还需要在旁边放置入口和出口。',
      'ride.new.cost': '造价', 'ride.new.perPiece': '每段 {amount}', 'ride.new.sizeTrack': '自行铺设轨道', 'ride.new.size': '占地', 'ride.new.ratings': '预计评分', 'ride.new.ratingsVal': '兴奋 {e} · 强度 {i} · 眩晕 {n}',
      'ride.new.sells': '出售', 'ride.new.running': '运营成本',
      'ride.cat.gentle': '温和设施', 'ride.cat.thrill': '刺激设施', 'ride.cat.coaster': '过山车', 'ride.cat.water': '水上设施',
      'ride.cat.transport': '交通设施', 'ride.cat.shop': '商店与服务设施',
      'ride.tool.entrance': '在设施旁边放置入口', 'ride.tool.exit': '现在放置出口',
      'ride.tab.main': '概览', 'ride.tab.op': '运营', 'ride.tab.maint': '维护', 'ride.tab.colours': '配色',
      'ride.photos': '已售出的抓拍照片', 'ride.photos.val': '{n} 张（{amount}）', 'ride.photos.tip': '经过拍照点的乘客可能在出口买下自己的照片：设施越刺激、游客钱包越鼓，就越可能买。这笔钱计入设施收入',
      'ride.tab.stats': '评分与统计', 'ride.tab.income': '收入', 'ride.tab.guests': '游客',
      'ride.st.closed': '关闭', 'ride.st.testing': '测试', 'ride.st.open': '开放', 'ride.st.broken': '故障', 'ride.st.refurb': '翻新中',
      'ride.st.brokenLong': '发生故障：{what}。',
      'ride.ph.run': '运行中，载有 {n} 人', 'ride.ph.unload': '乘客正在离开', 'ride.ph.load': '上客中，已上 {n}/{cap} 人',
      'ride.warn.noEntryPath.short': '入口未连步道', 'ride.warn.noExitPath.short': '出口未连步道', 'ride.warn.noQueue.short': '没有排队道',
      'shop.warn.noPath.short': '柜台未朝步道', 'ride.warn.brakesOverdue.short': '刹车可能失灵', 'ride.warn.brakesRel.short': '刹车可能失灵',
      'ride.warn.noEntryPath': '入口没有连到步道或排队道。', 'ride.warn.noExitPath': '出口没有连到步道。',
      'ride.warn.noQueue': '没有排队道：入口处只能站几位游客。',
      'ride.name': '名称', 'ride.hut.entrance': '入口', 'ride.hut.exit': '出口', 'ride.demolish': '拆除',
      'ride.demolish.ask': '要拆除{name}吗？可收回 {refund}。',
      'ride.op.load': '发车条件', 'ride.op.load.any': '有人即发车', 'ride.op.load.quarter': '四分之一满发车', 'ride.op.load.half': '半满发车', 'ride.op.load.full': '满员发车',
      'ride.op.minWait': '最短等待', 'ride.op.maxWait': '最长等待', 'ride.op.noLimit': '不限', 'ride.op.cycles': '每次运行圈数',
      'ride.op.cycles.rounds': '每次转动圈数', 'ride.op.cycles.swings': '每次摆动次数', 'ride.op.cycles.drops': '每次下落次数', 'ride.op.cycles.time': '每次运行时长',
      'ride.op.mode': '运行模式', 'ride.op.mode.mild': '温和', 'ride.op.mode.normal': '标准', 'ride.op.mode.wild': '狂野',
      'ride.op.dir': '运行方向', 'ride.op.dir.forward': '正向', 'ride.op.dir.backward': '反向',
      'ride.op.inspect': '定期检查',
      'ride.op.hint': '坐满立即发车；否则等到够人，但等待不会超过最长等待时间。运行越久、模式越狂野，强度越高，每月接待的游客也越少。',
      'ride.capacity': '载客量', 'ride.runLength': '单次时长', 'ride.maxPerMonth': '每月最多接待',
      'ride.reliability': '可靠性', 'ride.downtime': '停机时间', 'ride.breakdowns': '累计故障', 'ride.lastInspection': '上次检查',
      'ride.insp.every': '每 {n} 天', 'ride.insp.never': '从不', 'ride.insp.due': '该检查了。', 'ride.insp.fine': '暂时不需要检查。',
      'ride.op.modeRates': '此模式下：兴奋度 {e}，强度 {i}，眩晕度 {n}',
      'ride.bd.now': '当前故障：{what}。{does}',
      'ride.bdx.safety': '设施已自动停机，等机械师复位后才能再运行。',
      'ride.bdx.restraint': '乘客被锁在座位上，直到机械师来解开。',
      'ride.bdx.restraintOpen': '乘客已下车，修好之前没人能上去。',
      'ride.bdx.drive': '驱动装置坏了，机械师修好后才能再运行。',
      'ride.bdx.control': '控制系统坏了，机械师修好后才能再运行。',
      'ride.bdx.brakes': '列车可能来不及停下：在机械师修好刹车之前请保持关闭。',
      'ride.bdx.doorsShut': '乘客被关在里面，等机械师来开门。',
      'ride.bdx.doorsOpen': '舱门关不上：乘客已下车，修好之前没人能上去。',
      'ride.bdx.vehicle': '有一列车冒着烟停在原地，等机械师赶到。',
      'ride.bdx.lift': '提升段停了：上面的列车退回到下方的刹车段，或停在原处等待。',
      'ride.bdx.pump': '水流停了：船只漂向最低处。',
      'ride.bd.kinds': '可能出现的故障', 'ride.bd.kinds.tip': '这个设施可能出现的故障，最常见的排在前面。只有疏于维护时刹车才会失灵：可靠性低于 50%，或检查严重逾期',
      'ride.maint.hint': '设施磨损越重、距离上次检查越久，可靠性越低；磨损还会抬高运营成本。机械师负责修理和检查设施。',
      'ride.inspectNow': '立即检查', 'ride.inspectNow.tip': '不等检查周期，马上派最近的机械师来检查',
      'ride.inspectNow.done': '已要求检查',
      'ride.callMechanic': '呼叫机械师', 'ride.callMechanic.tip': '呼叫最近的机械师来处理这次故障，不受巡逻区域限制',
      'ride.callMechanic.done': '已呼叫机械师',
      'ride.wear': '磨损', 'ride.sinceRefurb': '上次翻新', 'ride.refurb.never': '从未', 'ride.upkeep': '运营成本', 'ride.upkeep.wear': '（磨损 +{n}%）',
      'ride.refurb.btn': '翻新 \u00b7 {cost}', 'ride.refurb.title': '翻新',
      'ride.new.tooTall': '此处超高', 'ride.new.tooTallWhy': '在本剧本中太高：它高 {h#len}，而本剧本只允许高出地面 {n#len}。',
      'ride.up.title': '升级', 'ride.up.buy': '购买 \u00b7 {cost}', 'ride.up.have': '已安装',
      'ride.up.none': '这个设施没有可升级的项目。', 'ride.up.hint': '升级只需购买一次，永久有效。升级的价格会计入设施的价值。',
      'ride.up.drive': '更好的驱动与安全压杆', 'ride.up.drive.tip': '可靠性 +{n}，磨损对可靠性的影响减半。',
      'ride.up.lights': '灯光与音响', 'ride.up.lights.tip': '兴奋度 +{n}%。',
      'ride.up.gates': '第二个上客口', 'ride.up.gates.tip': '游客上下设施的时间减半：每月可多运行几轮。',
      'ride.refurb.ask': '花 {cost} 翻新{name}吗？设施将关闭 {days} 天，之后可靠性、人气和运营成本都恢复到完好状态。',
      'ride.refurb.hint': '翻新需关闭 {days} 天，可消除全部磨损。', 'ride.refurb.new': '设施还很新，没什么可翻新的。',
      'ride.col.0': '主色', 'ride.col.1': '副色', 'ride.col.2': '饰边',
      'ride.rate.excitement': '兴奋度', 'ride.rate.intensity': '强度', 'ride.rate.nausea': '眩晕度',
      'ride.rate.low': '低', 'ride.rate.medium': '中', 'ride.rate.high': '高', 'ride.rate.vhigh': '很高', 'ride.rate.extreme': '极高',
      'ride.mod.scenery': '景观加成', 'ride.mod.age': '有些老旧', 'ride.mod.rain': '雨天没那么好玩', 'ride.mod.shelter': '雨天的热门避雨处',
      'ride.custPerMonth': '每月游客', 'ride.custTotal': '累计游客', 'ride.queue': '排队人数', 'ride.queueTime': '排队时间',
      'ride.popularity': '人气', 'ride.satisfaction': '满意度', 'ride.age': '建成时长', 'ride.unknown': '暂无数据',
      'ride.price': '票价', 'ride.fairPrice': '游客心理价位', 'ride.price.gateOnly': '本乐园不能对设施收费：设施免费乘坐。',
      'ride.incomePerMonth': '每月收入', 'ride.costPerMonth': '每月成本', 'ride.profitPerMonth': '每月利润',
      'ride.incomeTotal': '累计收入', 'ride.profitTotal': '累计利润', 'ride.assetValue': '转售价值',
      'ride.dear': '嫌贵的游客', 'ride.dear.share': '约 {n}% 的游客', 'ride.dear.none': '没有', 'ride.dear.all': '所有人', 'ride.dear.free': '没有：本乐园设施免费',
      'ride.dear.tip': '按现在的票价，园内有多少游客会因为太贵而不玩这个设施',
      'ride.guests.queue': '正在排队', 'ride.guests.riding': '正在乘坐', 'ride.guests.heading': '正往这里走', 'ride.guests.favourite': '最喜欢这个设施',
      'ride.guests.think': '游客对它的看法', 'ride.guests.noThoughts': '还没有游客对这个设施有想法',
      'ride.guests.pick': '点击一个数字或一条想法，查看对应的游客', 'ride.guests.who': '{n} 位游客：{what}', 'ride.guests.nobody': '没有人',
      'ride.fmt.sec': '{n} 秒', 'ride.fmt.riders': '{n} 人', 'ride.fmt.daysAgo': '{n} 天前', 'ride.fmt.dayAgo': '昨天', 'ride.fmt.today': '今天', 'ride.fmt.queue': '{n}/{cap}',
      'ride.fmt.months': '{n} 个月', 'ride.fmt.years': '{n} 年', 'ride.fmt.perMonth': '每月 {amount}',
      'ride.fmt.mo': '{n} 个月', 'ride.fmt.yr': '{n} 年',
      'ride.list.title': '设施与商店', 'ride.list.rides': '设施', 'ride.list.shops': '商店',
      'ride.list.openAll': '全部开放', 'ride.list.closeAll': '全部关闭', 'ride.list.empty': '这里什么也没有',
      'ride.list.f.all': '全部设施', 'ride.list.f.problems': '需要关注',
      'ride.list.c.ride': '设施', 'ride.list.c.status': '状态', 'ride.list.c.excitement': '兴奋', 'ride.list.c.intensity': '强度', 'ride.list.c.nausea': '眩晕',
      'ride.list.c.customers': '每月游客', 'ride.list.c.queue': '排队', 'ride.list.c.wait': '等待', 'ride.list.c.price': '票价',
      'ride.list.c.profit': '每月利润', 'ride.list.c.reliability': '可靠', 'ride.list.c.satisfaction': '满意', 'ride.list.c.age': '建成',
      'ride.list.nRides': '{n} 个设施', 'ride.list.open': '{n} 个开放',
      'ride.list.priceTip': '游客心理价位：{fair}。嫌贵的游客：{dear}', 'ride.list.profitTip': '每月收入 {income}，成本 {costs}',
      'ride.list.hint': '点击表头排序；点击一行打开设施并在地图上定位；拖动右下角可调整窗口大小。',
    },
  });
})();
