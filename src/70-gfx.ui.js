// 70-gfx.ui.js -- colour utilities, the procedural sprite cache and the
// isometric drawing pen (G.gfx, G.sprites, G.iso). UI LAYER.
//
// Units: "L-px" are logical pixels at zoom 1 (a tile is 64 x 32 L-px, one zu
// is 8 L-px). Sprites are rasterised at k = zoom * devicePixelRatio device
// pixels per L-px and are described in L-px.
(function () {
  'use strict';
  var G = globalThis.G;

  var X = G.gfx = {};

  // ----------------------------------------------------------------- colour
  var parseCache = {};
  /** '#rgb' | '#rrggbb' -> [r, g, b] (cached; do not mutate). */
  X.rgb = function (hex) {
    var c = parseCache[hex];
    if (c) return c;
    var h = hex.charAt(0) === '#' ? hex.slice(1) : hex;
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    c = parseCache[hex] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    return c;
  };
  function hex2(v) {
    v = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
    return (v < 16 ? '0' : '') + v.toString(16);
  }
  X.hex = function (r, g, b) { return '#' + hex2(r) + hex2(g) + hex2(b); };
  var shadeCache = {};
  /**
   * Brightness-adjusted colour. f < 1 darkens (multiplies), f > 1 lightens
   * towards white. Cached per (colour, f rounded to 1/64).
   */
  X.shade = function (hex, f) {
    var q = Math.round(f * 64), key = hex + q, s = shadeCache[key];
    if (s) return s;
    var c = X.rgb(hex), r, g, b;
    f = q / 64;
    if (f <= 1) { r = c[0] * f; g = c[1] * f; b = c[2] * f; }
    else { var t = Math.min(1, f - 1); r = c[0] + (255 - c[0]) * t; g = c[1] + (255 - c[1]) * t; b = c[2] + (255 - c[2]) * t; }
    s = shadeCache[key] = X.hex(r, g, b);
    return s;
  };
  /** Linear blend of two hex colours. */
  X.mix = function (a, b, t) {
    var p = X.rgb(a), q = X.rgb(b);
    return X.hex(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t);
  };
  /** Hex colour with alpha -> 'rgba(...)'. */
  X.alpha = function (hex, a) {
    var c = X.rgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  };

  /** Shared palette: cheerful, saturated, slightly warm. */
  X.PAL = {
    grass: '#6cc24a', meadow: '#a9c84c', sand: '#ecd58a', dirt: '#b98a56', rock: '#9a9ca6', snow: '#f1f6fb',
    earth: '#a06c44', cliffRock: '#7f8290', brick: '#b9583e', timber: '#b08850',
    water: '#45aee6', waterDeep: '#2c86cf',
    red: '#e8483f', orange: '#f28a2e', yellow: '#f6c93a', lime: '#9bd13e', green: '#3fae5a', teal: '#27b3a7',
    cyan: '#3cc4e8', blue: '#3f7fe0', indigo: '#5c5fd6', purple: '#9a55d4', pink: '#ef6aa8', brown: '#8a5a3c',
    white: '#fbfaf5', cream: '#f6ecd2', grey: '#a7abb3', dark: '#3a3d4a', black: '#20222b',
    wood: '#b6834e', steel: '#b7c0cc', leaf: '#3f9e4d', leafDark: '#2f7f47', trunk: '#7a5236',
    outline: 'rgba(30,34,48,0.55)',
  };
  /** Colours offered by swatch pickers (ride / scenery recolouring). */
  X.SWATCHES = ['#e8483f', '#f28a2e', '#f6c93a', '#9bd13e', '#3fae5a', '#27b3a7', '#3cc4e8', '#3f7fe0',
    '#5c5fd6', '#9a55d4', '#ef6aa8', '#8a5a3c', '#fbfaf5', '#a7abb3', '#5b6070', '#20222b'];

  // View-space light direction (from the upper left, slightly towards the
  // camera): identical in all four rotations.
  var LU = -0.212, LV = 0.495, LZ = 0.84;
  /** Brightness factor for a unit normal given in view space (u, v, z). */
  X.light = function (nu, nv, nz) {
    var f = 0.35 + 0.78 * (nu * LU + nv * LV + nz * LZ);
    return f < 0.58 ? 0.58 : f > 1.2 ? 1.2 : f;
  };
  X.FACE_TOP = 1.0; X.FACE_LEFT = 0.78; X.FACE_RIGHT = 0.6;

  // ----------------------------------------------------------- sprite cache
  // Sprites are rasterised once per (key, scale) and packed into shared atlas
  // pages, one set of pages per scale: drawing thousands of pictures from a
  // few big canvases is several times cheaper than drawing them from
  // thousands of small ones. A sprite object is an OPAQUE HANDLE for feature
  // code: draw it with view.blit / view.addSprite / view.drawFootprint and
  // read only w, h, ax, ay (L-px). Its backing pixels can be dropped under
  // memory pressure and are re-rasterised on the next draw, so a handle kept
  // in a module's own table stays valid for ever.
  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, w | 0);
    c.height = Math.max(1, h | 0);
    return c;
  }
  X.makeCanvas = makeCanvas;

  // Atlas page side in device px. Small pages on purpose: what a frame costs
  // in Chromium (GPU raster) goes with the BYTES of the distinct canvases it
  // draws from, not with their number. Measured with 7000 blits a frame:
  // from three pages of 2048 (48 MB) 12 ms of drawImage, from two 3.8 ms,
  // from seven pages of 1024 (28 MB) the same as from one; with pages of 4096
  // (64 MB each) a frame took 190 ms.
  var PAGE = 1024;
  var BIG_SPRITE = 720;       // larger sprites (device px) get a canvas of their own
  var sprites = new Map();    // key@k -> sprite
  var atlases = {};           // k -> {k, pages, live: [sprites with pixels], bytes, used, packedAt}
  var totalBytes = 0, frameNo = 0;
  // Pages let go (an atlas dropped, an art skin switch, the old pages of a
  // compaction) wait here to be used again instead of becoming garbage: the
  // garbage collector's pauses for a few dozen dropped canvases were frames
  // of 45 to 65 ms (its embedder finalisation, in a trace). Unused for a
  // while, they go one at a time.
  var spare = [], spareAt = 0, SPARE_MAX = 40;
  function retire(cv) { if (spare.length < SPARE_MAX && spare.indexOf(cv) < 0) { spare.push(cv); spareAt = frameNo; } }
  var budgeted = false, inlineLeft = 0, queue = [];   // see SP.ready

  function atlasFor(k) {
    return atlases[k] || (atlases[k] = { k: k, pages: [], live: [], bytes: 0, used: frameNo, packedAt: -1e9, made: 0, madeAt: 0, quiet: 0, gap: PACK_GAP, moving: null });
  }
  // Shelf packing: rows of equal height (rounded up to 8 px) filled left to right.
  function alloc(at, w, h, from) {
    var hh = (h + 7) & ~7, p, s, n, m, best = null;
    for (n = from || 0; n < at.pages.length; n++) {
      p = at.pages[n];
      for (m = 0; m < p.shelves.length; m++) {
        s = p.shelves[m];
        if (s.h >= hh && s.h <= hh + 8 && s.x + w <= PAGE && (!best || s.h < best.s.h)) best = { p: p, s: s };
      }
    }
    if (!best) {
      for (n = from || 0; n < at.pages.length && !best; n++) {
        p = at.pages[n];
        if (p.y + hh <= PAGE) { s = { y: p.y, h: hh, x: 0 }; p.shelves.push(s); p.y += hh; best = { p: p, s: s }; }
      }
    }
    if (!best) {
      makeRoom(PAGE * PAGE * 4, at);
      var cv = spare.pop(), ctx;
      if (cv) { ctx = cv.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, PAGE, PAGE); }
      else { cv = makeCanvas(PAGE, PAGE); ctx = cv.getContext('2d'); }
      p = { cv: cv, ctx: ctx, shelves: [{ y: 0, h: hh, x: 0 }], y: hh };
      at.pages.push(p);
      at.bytes += PAGE * PAGE * 4;
      totalBytes += PAGE * PAGE * 4;
      best = { p: p, s: p.shelves[0] };
    }
    var x = best.s.x;
    best.s.x += w;
    return { cv: best.p.cv, ctx: best.p.ctx, x: x, y: best.s.y };
  }
  // Drop the pixels of one scale. Sprite handles survive (img = null) and
  // are re-rasterised when drawn again.
  function dropAtlas(at) {
    for (var n = 0; n < at.live.length; n++) { at.live[n].img = null; at.live[n].inLive = false; }
    for (n = 0; n < at.pages.length; n++) retire(at.pages[n].cv);
    if (at.moving) for (n = 0; n < at.moving.old.length; n++) retire(at.moving.old[n].cv);
    at.moving = null;
    at.live.length = 0;
    at.pages.length = 0;
    totalBytes -= at.bytes;
    at.bytes = 0;
    at.packedAt = frameNo;
  }
  // Pixel caches kept outside the atlas (SP.reserve) take their share of the budget.
  var reserved = {}, reservedBytes = 0;
  // Keep the cache inside its budget before `need` more bytes are taken for
  // `forAt`: first drop scales no view has used recently (oldest first), then,
  // at most every few seconds, repack the growing scale itself.
  function makeRoom(need, forAt) {
    var budget = SP.budgetMB * 1048576 - reservedBytes;
    while (spare.length && totalBytes + (spare.length + 1) * PAGE * PAGE * 4 + need > budget) spare.pop();
    while (totalBytes + need > budget) {
      var victim = null;
      for (var id in atlases) {
        var at = atlases[id];
        if (at === forAt || !at.bytes || frameNo - at.used < 120) continue;
        if (!victim || at.used < victim.used) victim = at;
      }
      if (!victim) break;
      dropAtlas(victim);
    }
    if (totalBytes + need > budget && forAt.bytes && frameNo - forAt.packedAt > 600) dropAtlas(forAt);
  }

  // ---- compaction
  // Pages fill in the order sprites are first drawn, so after a rotation the
  // sprites of the new view lie spread over every page that had room, and a
  // frame draws from all of them: more bytes of pages than it needs (see
  // PAGE). Compaction moves the pixels of the sprites in use to fresh pages,
  // those of the latest frames first and together; the others follow on
  // pages of their own, so that the room left on the first pages goes to the
  // sprites still to come; sprites not drawn for a long time lose their
  // pixels (they come back when drawn).
  var PACK_GAP = 20, PACK_MAX = 2400, HOT = 2, WARM = 600, COLD = 1800, MOVE_SHARE = 0.35;
  // Pages the sprites drawn in the last frames lie on, and the pages they need.
  function spread(at) {
    var live = at.live, area = 0, seen = [], n, s, hh;
    for (n = 0; n < live.length; n++) {
      s = live[n];
      if (s.big || frameNo - s.used > HOT || !s.img) continue;
      hh = (s.sh + 7) & ~7;
      area += s.sw * hh;
      if (seen.indexOf(s.img) < 0) seen.push(s.img);
    }
    return { on: seen.length, need: Math.max(1, Math.ceil(area / (PAGE * PAGE * 0.8))) };
  }
  // Start a compaction: fresh pages, and the list of sprites whose pixels
  // move there. move() does the work in slices, a frame at a time; until a
  // sprite has moved it is drawn from its old page.
  function compact(at) {
    var old = at.live, keep = [], list = [], n, s;
    at.packedAt = frameNo;
    for (n = 0; n < old.length; n++) {
      s = old[n];
      s.inLive = false;
      if (!s.img) continue;
      if (!s.big && frameNo - s.used > COLD) { s.img = null; continue; }
      s.inLive = true;
      keep.push(s);
      if (!s.big) list.push(s);
    }
    // in use first (tall shelves first: shelves of one height fill up), then by how lately drawn
    list.sort(function (a, b) {
      var ha = frameNo - a.used <= HOT, hb = frameNo - b.used <= HOT;
      if (ha !== hb) return ha ? -1 : 1;
      if (!ha && a.used !== b.used) return b.used - a.used;
      return b.sh - a.sh;
    });
    var bytes = at.pages.length * PAGE * PAGE * 4;
    totalBytes -= bytes;
    at.bytes -= bytes;
    var old = at.pages;
    at.pages = [];
    at.live = keep;
    at.moving = { list: list, i: 0, from: frameNo, cold: 0, old: old };
    SP.compactions++;
  }
  // One slice of a compaction: copy sprites to their new slots for `ms`,
  // and at most SP.areaMax device pixels of them (the copies are made when
  // the frame is flushed, after the time measured here).
  function move(at, ms) {
    var mv = at.moving, list = mv.list, t0 = G.platform.now(), s, area = 0;
    while (mv.i < list.length) {
      s = list[mv.i++];
      if (!s.img) continue;
      // once the new pages hold a good share of the budget only what was drawn lately is worth a copy
      // (a count of sprites instead let a skin with many small figure parts lose and remake hundreds
      // a second: the walkers that leave the view and come back)
      if (at.bytes > SP.budgetMB * 1048576 * MOVE_SHARE && mv.from - s.used > WARM) { s.img = null; continue; }
      // (the list is sorted: the first sprite not in use starts the pages of the others)
      if (!mv.cold && mv.from - s.used > HOT) mv.cold = Math.max(1, at.pages.length);
      var slot = alloc(at, s.sw, s.sh, mv.cold);
      slot.ctx.drawImage(s.img, s.sx, s.sy, s.sw, s.sh, slot.x, slot.y, s.sw, s.sh);
      s.img = slot.cv; s.sx = slot.x; s.sy = slot.y;
      SP.moved++;
      area += s.sw * s.sh;
      if (area >= SP.areaMax || (!(mv.i & 63) && G.platform.now() - t0 >= ms)) return;
    }
    // (sprites that lost their pixels on the way stay in `live` until the atlas is dropped: harmless)
    for (var n = 0; n < mv.old.length; n++) retire(mv.old[n].cv);
    at.moving = null;
  }
  // Once per frame (SP.end, nothing queued): go on with a compaction, or
  // start one for a scale whose sprites in use lie on more pages than they
  // need, once the wave of new sprites is over. The wait doubles with every
  // compaction and starts again after a wave.
  function tidy(ms) {
    for (var id in atlases) {
      var at = atlases[id];
      if (at.moving) { move(at, ms); return; }
      if (at.used !== frameNo || !at.pages.length) continue;
      var made = at.made - at.madeAt;
      at.madeAt = at.made;
      // (only sprites made for the first time are a wave: pixels made again after a compaction let
      // them go are not, or each compaction's refills reset the wait and the next one follows at once)
      if (made >= 24) { at.gap = PACK_GAP; at.quiet = 0; continue; }
      at.quiet++;
      if (at.quiet < 4 || frameNo - at.packedAt < at.gap || (frameNo & 3)) continue;
      var sp = spread(at);
      if (sp.on <= Math.ceil(sp.need * 1.25) + 1) continue;
      compact(at);
      at.gap = Math.min(PACK_MAX, at.gap * 2);
      return;
    }
  }

  // Size fields of sprite s for spec at scale k (no pixels yet).
  function sizeInto(s, spec, k) {
    var cw = Math.ceil(spec.w * k) + 2, ch = Math.ceil(spec.h * k) + 2;
    var axd = Math.round(spec.ax * k) + 1, ayd = Math.round(spec.ay * k) + 1;
    s.sw = cw; s.sh = ch; s.k = k; s.w = cw / k; s.h = ch / k; s.ax = axd / k; s.ay = ayd / k;
    s.spec = spec;
    return s;
  }
  // Rasterise sprite s (sized by sizeInto) into an atlas slot of its scale.
  function rasterInto(s) {
    var spec = s.spec, k = s.k, cw = s.sw, ch = s.sh;
    var axd = Math.round(s.ax * k), ayd = Math.round(s.ay * k);
    var at = atlasFor(k), slot;
    if (cw > BIG_SPRITE || ch > BIG_SPRITE) {
      makeRoom(cw * ch * 4, at);
      var cv = makeCanvas(cw, ch);
      slot = { cv: cv, ctx: cv.getContext('2d'), x: 0, y: 0 };
      at.bytes += cw * ch * 4;
      totalBytes += cw * ch * 4;
    } else slot = alloc(at, cw, ch);
    var ctx = slot.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(slot.x, slot.y, cw, ch);
    ctx.clip();
    ctx.clearRect(slot.x, slot.y, cw, ch);
    ctx.setTransform(k, 0, 0, k, slot.x + axd, slot.y + ayd);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    try { spec.draw(ctx); } catch (e) { G.reportError(e, 'sprite:' + s.key); }
    ctx.restore();
    s.img = slot.cv; s.sx = slot.x; s.sy = slot.y; s.big = cw > BIG_SPRITE || ch > BIG_SPRITE;
    if (!s.made) { s.made = true; at.made++; } else SP.remade++;
    // (once in the list: a sprite whose pixels a compaction let go is still in it)
    if (!s.inLive) { s.inLive = true; at.live.push(s); }
    SP.built++;
    return s;
  }
  function newSprite(key) {
    return { img: null, sx: 0, sy: 0, sw: 0, sh: 0, k: 1, w: 0, h: 0, ax: 0, ay: 0, key: key, spec: null, used: 0, want: -1, queued: false, big: false, made: false, inLive: false };
  }
  /**
   * Rasterise a sprite spec at scale k without caching it.
   * @param {object} spec {w, h, ax, ay, draw(ctx)}: size and anchor in L-px;
   *        draw() is called with the origin at the anchor and 1 unit = 1 L-px.
   */
  function raster(spec, k) { return rasterInto(sizeInto(newSprite(''), spec, k)); }
  // Make the queued sprites asked for in frame `want`, oldest first, for at most ms milliseconds,
  // max sprites and SP.areaMax device pixels (at least one); the others leave the queue unmade.
  function makeQueued(ms, max, want) {
    var t0 = G.platform.now(), n = 0, i = 0, s, area = 0;
    for (; i < queue.length; i++) {
      s = queue[i];
      if (s.img || s.want !== want) { s.queued = false; continue; }
      if (n && (n >= max || area >= SP.areaMax || G.platform.now() - t0 >= ms)) break;
      s.queued = false;
      rasterInto(s);
      area += s.sw * s.sh;
      n++;
    }
    queue.splice(0, i);
    return queue.length;
  }

  var SP = G.sprites = {
    /** Pixel memory budget of the whole sprite cache in MB (4 bytes per pixel). */
    budgetMB: 192,
    /**
     * A pixel cache of its own outside the atlas (an art skin's terrain
     * sprites) declares its bytes here; the atlas keeps to the budget less
     * what is declared, so that together they stay inside budgetMB.
     */
    reserve: function (name, bytes) {
      reservedBytes += (bytes || 0) - (reserved[name] || 0);
      if (bytes) reserved[name] = bytes; else delete reserved[name];
    },
    /** Bytes declared through reserve(), in total. */
    reservedBytes: function () { return reservedBytes; },
    /**
     * Cached sprite for (key, k). `make` is only called on a miss and returns
     * the spec {w, h, ax, ay, draw(ctx)}. Include everything that changes the
     * picture in `key` (variant, colours, rotation).
     * @returns {object} sprite handle; w, h, ax, ay are in L-px
     */
    get: function (key, k, make) {
      key = SP.prefix + key;
      var id = key + '@' + k, s = sprites.get(id);
      if (s) return s;
      s = sizeInto(newSprite(key), make(), k);
      // inside a budgeted frame the pixels are made when the sprite is first
      // drawn (ready), so that the frame's budget decides, not the caller
      if (!budgeted) rasterInto(s);
      sprites.set(id, s);
      return s;
    },
    /** Re-rasterise a sprite whose pixels were dropped, now. */
    restore: function (s) { return rasterInto(s); },
    /**
     * The renderer's question before it draws a sprite without pixels: true
     * when they are there now. Outside a budgeted frame (picking, a view
     * drawn by hand) they are made at once. Inside one (begin .. end), the
     * first `inline` sprites of a frame are made at once while nothing is
     * waiting (a walker's new step does not blink; measured cost about 1 ms
     * for such a frame) and the others are queued for the end of the frame;
     * the caller draws a stand-in (alt) or nothing this time.
     *
     * Why a budget at all: a page that is written after it was read in the
     * same frame is copied by the browser, so a few hundred sprites made
     * while the frame draws (a rotation, a zoom level seen for the first
     * time) cost a few hundred page copies in that one frame.
     */
    ready: function (s) {
      if (s.img) return true;
      if (!budgeted || (inlineLeft > 0 && !queue.length)) { inlineLeft--; rasterInto(s); return true; }
      s.want = frameNo;
      if (!s.queued) { s.queued = true; queue.push(s); }
      return false;
    },
    /**
     * Stand-in for a sprite that is not ready: the same picture at a smaller
     * scale, if it was drawn there lately (zooming in; after zooming out the
     * small sprites are made within a frame or two, and stand-ins from the
     * larger scale would make the frame read pages it needs for nothing
     * else: measured 14 ms against 7), or null. Draw it into the
     * box of the missing one (same w, h, ax, ay in L-px, to a pixel).
     */
    alt: function (s) {
      if (!SP.useAlt) return null;
      for (var id in atlases) {
        var at = atlases[id];
        if (at.k >= s.k || !at.bytes) continue;
        var o = sprites.get(s.key + '@' + at.k);
        if (o && o.img && frameNo - o.used < WARM) return o;
      }
      return null;
    },
    /**
     * Start a budgeted frame: at most `inline` sprites are made while it
     * draws. With ms (and max), first make the sprites the last frame asked
     * for and did not get (see end). Returns the number still waiting.
     */
    begin: function (inline, ms, max) {
      // the sprites the last frame asked for and did not get, before this frame reads any page
      if (ms !== undefined && queue.length) makeQueued(ms, max, frameNo - 1);
      budgeted = true; inlineLeft = inline === undefined ? SP.inline : inline;
      return queue.length;
    },
    /**
     * True inside a budgeted frame (begin .. end). A builder that has to do
     * work at once (to know a sprite's size before its pixels are made)
     * spreads that work over frames while this holds; outside a frame (a
     * view drawn by hand, a screenshot) it makes everything at once.
     */
    inFrame: function () { return budgeted; },
    /**
     * End a budgeted frame: make queued sprites, oldest first, for at most
     * `ms` milliseconds and `max` sprites (at least one). Sprites nobody
     * asked for in this frame leave the queue unmade (an animation frame
     * that has passed). Returns the number still waiting.
     * later: leave them for begin(inline, ms, max) of the next frame, which
     * makes them before that frame draws. A page written after it was read
     * in the same frame is copied by the browser: made here, at the end of
     * the frame that drew from the pages, the sprites of one frame cost a
     * copy of every page they landed on (frames of 55 to 110 ms after an art
     * skin switch at zoom 2, measured).
     */
    end: function (ms, max, later) {
      budgeted = false;
      if (!queue.length) { tidy(ms); return 0; }
      if (later) return queue.length;
      return makeQueued(ms, max, frameNo);
    },
    /**
     * Device pixels of new sprites end() makes in one frame at most. The
     * time end() measures is only what the drawing calls cost to issue: the
     * browser paints vector sprites later, when the frame is flushed, so a
     * time limit alone let a frame after an art skin switch at zoom 2 make
     * 293 sprites (about 7 Mpx) and take 110 ms.
     */
    areaMax: 1500000,
    /** false: no stand-ins from other scales (a missing sprite is not drawn). */
    useAlt: true,
    /** Sprites made at once per budgeted frame before the queue takes over. */
    inline: 2,
    /** Sprites rasterised since the start (a counter for measurements). */
    built: 0,
    /** Of those, sprites made again after their pixels were let go. */
    remade: 0,
    /** Sprites copied to new pages by compactions since the start. */
    moved: 0,
    /** Compactions since the start. */
    compactions: 0,
    /** The cache clock: the frame being drawn (the renderer stamps the sprites it draws with it). */
    frame: 0,
    /** Sprites waiting for their pixels. */
    pending: function () { return queue.length; },
    /**
     * Forget cached sprites whose key starts with prefix (all when omitted),
     * so the next get() builds them again. Handles already held elsewhere
     * keep showing the old picture. (The prefix is matched after the skin
     * part of the key, in every skin.)
     */
    clear: function (prefix) {
      if (!prefix) {
        sprites.clear();
        for (var id in atlases) dropAtlas(atlases[id]);
        return;
      }
      sprites.forEach(function (s, id) { var at = id.indexOf(':') + 1; if (id.indexOf(prefix, at) === at) sprites.delete(id); });
    },
    /**
     * The art skin's part of every key (G.skins sets it to '<skin id>:'), so
     * that sprites of two skins never share a cache entry.
     */
    prefix: 'flat:',
    count: function () { return sprites.size; },
    /** Mark scale k as in use this frame (keeps its atlas from being dropped). */
    touch: function (k) { var at = atlases[k]; if (at) at.used = frameNo; },
    /**
     * Advance the cache clock; called once per rendered frame. Every few
     * seconds the pixels of scales no view has drawn for about half a minute
     * are released (a zoom level the player left).
     */
    tick: function () {
      SP.frame = ++frameNo;
      if (spare.length && !(frameNo & 63) && frameNo - spareAt > 600) spare.pop();
      if (frameNo & 255) return;
      for (var id in atlases) {
        var at = atlases[id];
        if (at.bytes && frameNo - at.used > 1800) dropAtlas(at);
      }
    },
    /**
     * Pixel bytes of the sprites that have pixels now, by the first part of
     * their key after the skin ('cpeep.t', 'rd', 'sc' ...) and scale: {name@k: {n, bytes}}.
     */
    breakdown: function () {
      var out = {};
      sprites.forEach(function (s, id) {
        if (!s.img) return;
        var a = id.indexOf(':') + 1, b = id.indexOf(':', a), name = id.slice(a, b < 0 ? id.indexOf('@') : b) + '@' + s.k;
        var o = out[name] || (out[name] = { n: 0, bytes: 0 });
        o.n++; o.bytes += s.sw * s.sh * 4;
      });
      return out;
    },
    /** {sprites, pages, scales, bytes} of the cache right now. */
    stats: function () {
      var pages = 0, scales = 0;
      for (var id in atlases) { if (atlases[id].bytes) scales++; pages += atlases[id].pages.length; }
      return { sprites: sprites.size, pages: pages, scales: scales, bytes: totalBytes };
    },
    raster: raster,
  };

  // ----------------------------------------------------------------- iso pen
  var I = G.iso = {
    /** View-space u of map vector (x, y) under rotation rot. */
    u: function (x, y, rot) { return rot === 0 ? x : rot === 1 ? y : rot === 2 ? -x : -y; },
    /** View-space v of map vector (x, y) under rotation rot. */
    v: function (x, y, rot) { return rot === 0 ? y : rot === 1 ? -x : rot === 2 ? -y : x; },
    /** L-px x of a world/local point. */
    sx: function (x, y, rot) { return (I.u(x, y, rot) - I.v(x, y, rot)) * 32; },
    /** L-px y of a world/local point. */
    sy: function (x, y, z, rot) { return (I.u(x, y, rot) + I.v(x, y, rot)) * 16 - z * 8; },
    /** Map direction (0..3) -> direction as seen on screen under rot. */
    viewDir: function (dir, rot) { return (dir - rot) & 3; },
    /**
     * Drawing pen for sprite builders. Coordinates are LOCAL: x, y in tiles
     * relative to the sprite anchor, z in zu above it. The pen applies the
     * view rotation, so the same builder draws all four rotations.
     */
    pen: function (ctx, rot) { return new Pen(ctx, rot | 0); },
  };

  function Pen(ctx, rot) {
    this.ctx = ctx;
    this.rot = rot;
    /** Stroke every filled face with this colour (null = no outline). */
    this.outline = null;
    this.outlineWidth = 0.6;
  }
  var P = Pen.prototype;
  P.sx = function (x, y) { return I.sx(x, y, this.rot); };
  P.sy = function (x, y, z) { return I.sy(x, y, z, this.rot); };

  /** Fill (and optionally stroke) a 3D polygon given as [x,y,z, x,y,z, ...]. */
  P.poly = function (pts, fill, stroke, lineWidth) {
    var c = this.ctx, r = this.rot;
    c.beginPath();
    for (var i = 0; i < pts.length; i += 3) {
      var px = I.sx(pts[i], pts[i + 1], r), py = I.sy(pts[i], pts[i + 1], pts[i + 2], r);
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
    if (fill) {
      c.fillStyle = fill;
      c.fill();
      // Hairline stroke in the fill colour hides anti-aliasing seams.
      c.strokeStyle = this.outline || fill;
      c.lineWidth = this.outline ? this.outlineWidth : 0.35;
      c.stroke();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = lineWidth || 1;
      c.stroke();
    }
  };
  /** Light factor of a polygon from its first three points. */
  P.lightOf = function (pts) {
    var r = this.rot, ZT = 1 / G.C.ZU_PER_TILE;
    var u0 = I.u(pts[0], pts[1], r), v0 = I.v(pts[0], pts[1], r), z0 = pts[2] * ZT;
    var e1u = I.u(pts[3], pts[4], r) - u0, e1v = I.v(pts[3], pts[4], r) - v0, e1z = pts[5] * ZT - z0;
    var e2u = I.u(pts[6], pts[7], r) - u0, e2v = I.v(pts[6], pts[7], r) - v0, e2z = pts[8] * ZT - z0;
    var nu = e1v * e2z - e1z * e2v, nv = e1z * e2u - e1u * e2z, nz = e1u * e2v - e1v * e2u;
    var len = Math.sqrt(nu * nu + nv * nv + nz * nz) || 1;
    // Orient towards the camera (camera looks along -u -v, from above).
    if (nu + nv + nz * 1.2 < 0) { nu = -nu; nv = -nv; nz = -nz; }
    return X.light(nu / len, nv / len, nz / len);
  };
  /** Fill a polygon flat-shaded by its orientation. */
  P.face = function (pts, color, stroke) { this.poly(pts, X.shade(color, this.lightOf(pts)), stroke); };

  /**
   * Axis-aligned box from (x0, y0, z0) to (x1, y1, z1). Draws the three faces
   * visible from the camera. opts: {top, left, right} override face colours.
   */
  P.box = function (x0, y0, z0, x1, y1, z1, color, opts) {
    var r = this.rot, c = this.ctx;
    var ua = I.u(x0, y0, r), ub = I.u(x1, y1, r), va = I.v(x0, y0, r), vb = I.v(x1, y1, r);
    var u0 = Math.min(ua, ub), u1 = Math.max(ua, ub), v0 = Math.min(va, vb), v1 = Math.max(va, vb);
    var self = this;
    function quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, fill) {
      c.beginPath();
      c.moveTo((ax - ay) * 32, (ax + ay) * 16 - az * 8);
      c.lineTo((bx - by) * 32, (bx + by) * 16 - bz * 8);
      c.lineTo((cx - cy) * 32, (cx + cy) * 16 - cz * 8);
      c.lineTo((dx - dy) * 32, (dx + dy) * 16 - dz * 8);
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      c.strokeStyle = self.outline || fill;
      c.lineWidth = self.outline ? self.outlineWidth : 0.35;
      c.stroke();
    }
    opts = opts || {};
    // left face (v = v1, faces bottom-left), right face (u = u1), top
    quad(u0, v1, z0, u1, v1, z0, u1, v1, z1, u0, v1, z1, opts.left || X.shade(color, X.FACE_LEFT));
    quad(u1, v0, z0, u1, v1, z0, u1, v1, z1, u1, v0, z1, opts.right || X.shade(color, X.FACE_RIGHT));
    quad(u0, v0, z1, u1, v0, z1, u1, v1, z1, u0, v1, z1, opts.top || X.shade(color, X.FACE_TOP));
  };

  /**
   * Vertical prism over a convex footprint polygon [[x, y], ...] from z0 to
   * z1 (flat-shaded side faces, then the top).
   */
  P.prism = function (poly, z0, z1, color, topColor) {
    var r = this.rot, n = poly.length, i, faces = [];
    for (i = 0; i < n; i++) {
      var a = poly[i], b = poly[(i + 1) % n];
      var au = I.u(a[0], a[1], r), av = I.v(a[0], a[1], r), bu = I.u(b[0], b[1], r), bv = I.v(b[0], b[1], r);
      faces.push({ a: a, b: b, d: au + av + bu + bv });
    }
    faces.sort(function (p, q) { return p.d - q.d; });
    for (i = 0; i < n; i++) {
      var f = faces[i];
      this.face([f.a[0], f.a[1], z0, f.b[0], f.b[1], z0, f.b[0], f.b[1], z1, f.a[0], f.a[1], z1], color);
    }
    var top = [];
    for (i = 0; i < n; i++) top.push(poly[i][0], poly[i][1], z1);
    this.poly(top, X.shade(topColor || color, X.FACE_TOP));
  };
  function ring(cx, cy, r, n, phase) {
    var pts = [];
    for (var i = 0; i < n; i++) {
      var a = (i + (phase || 0)) / n * Math.PI * 2;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return pts;
  }
  /** Low-poly cylinder (n-gon prism), radius r in tiles. */
  P.cyl = function (cx, cy, r, z0, z1, color, n, topColor) {
    this.prism(ring(cx, cy, r, n || 10, 0.5), z0, z1, color, topColor);
  };
  /** Low-poly cone / pyramid with n sides from a base ring at z0 to an apex at z1. */
  P.cone = function (cx, cy, r, z0, z1, color, n, phase) {
    var rg = ring(cx, cy, r, n || 8, phase === undefined ? 0.5 : phase), rot = this.rot, faces = [], i;
    for (i = 0; i < rg.length; i++) {
      var a = rg[i], b = rg[(i + 1) % rg.length];
      faces.push({ a: a, b: b, d: I.u(a[0], a[1], rot) + I.v(a[0], a[1], rot) + I.u(b[0], b[1], rot) + I.v(b[0], b[1], rot) });
    }
    faces.sort(function (p, q) { return p.d - q.d; });
    for (i = 0; i < faces.length; i++) {
      var f = faces[i];
      this.face([f.a[0], f.a[1], z0, f.b[0], f.b[1], z0, cx, cy, z1], color);
    }
  };
  /** Truncated cone / tapered prism between two rings. */
  P.frustum = function (cx, cy, r0, r1, z0, z1, color, n, topColor) {
    n = n || 8;
    var a = ring(cx, cy, r0, n, 0.5), b = ring(cx, cy, r1, n, 0.5), rot = this.rot, faces = [], i;
    for (i = 0; i < n; i++) {
      var j = (i + 1) % n;
      faces.push({ i: i, j: j, d: I.u(a[i][0], a[i][1], rot) + I.v(a[i][0], a[i][1], rot) + I.u(a[j][0], a[j][1], rot) + I.v(a[j][0], a[j][1], rot) });
    }
    faces.sort(function (p, q) { return p.d - q.d; });
    for (i = 0; i < n; i++) {
      var f = faces[i];
      this.face([a[f.i][0], a[f.i][1], z0, a[f.j][0], a[f.j][1], z0, b[f.j][0], b[f.j][1], z1, b[f.i][0], b[f.i][1], z1], color);
    }
    var top = [];
    for (i = 0; i < n; i++) top.push(b[i][0], b[i][1], z1);
    this.poly(top, X.shade(topColor || color, X.FACE_TOP));
  };
  /** Flat-shaded ball: radius r in tiles, centred at height z. */
  P.ball = function (cx, cy, z, r, color) {
    var c = this.ctx, px = this.sx(cx, cy), py = this.sy(cx, cy, z), pr = r * 45;
    c.beginPath(); c.arc(px, py, pr, 0, Math.PI * 2);
    c.fillStyle = X.shade(color, 0.8); c.fill();
    c.beginPath(); c.arc(px - pr * 0.18, py - pr * 0.2, pr * 0.72, 0, Math.PI * 2);
    c.fillStyle = color; c.fill();
    c.beginPath(); c.arc(px - pr * 0.34, py - pr * 0.38, pr * 0.3, 0, Math.PI * 2);
    c.fillStyle = X.shade(color, 1.25); c.fill();
  };
  /** Horizontal disc (ellipse on screen), radius r in tiles. */
  P.disc = function (cx, cy, z, r, fill, stroke) {
    var c = this.ctx;
    c.beginPath();
    c.ellipse(this.sx(cx, cy), this.sy(cx, cy, z), r * 45.25, r * 22.63, 0, 0, Math.PI * 2);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
  };
  /** Soft contact shadow on the ground. */
  P.shadow = function (cx, cy, z, r, alpha) { this.disc(cx, cy, z, r, 'rgba(20,30,40,' + (alpha || 0.18) + ')'); };
  /** 3D line segment. */
  P.line = function (x0, y0, z0, x1, y1, z1, color, width) {
    var c = this.ctx;
    c.beginPath();
    c.moveTo(this.sx(x0, y0), this.sy(x0, y0, z0));
    c.lineTo(this.sx(x1, y1), this.sy(x1, y1, z1));
    c.strokeStyle = color;
    c.lineWidth = width || 1;
    c.stroke();
  };
  /** Polyline through [x,y,z, ...]. */
  P.path = function (pts, color, width) {
    var c = this.ctx;
    c.beginPath();
    for (var i = 0; i < pts.length; i += 3) {
      var px = this.sx(pts[i], pts[i + 1]), py = this.sy(pts[i], pts[i + 1], pts[i + 2]);
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.strokeStyle = color;
    c.lineWidth = width || 1;
    c.stroke();
  };
  X.ring = ring;
})();
