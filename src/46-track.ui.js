// 46-track.ui.js -- tracked rides, UI half: track drawing per family (sprites
// per piece tile), supports, trains (one directly drawn entity per car), the
// start / design placement tool, the construction window with its ghost
// preview and keys, and the track tab of the ride window.
// UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, RN = G.render, UI = G.ui, W = G.w, X = G.gfx, I = G.iso, h = UI.h;
  var R = G.rides, T = G.track, TR = G.trains, RU = R.ui, DX = G.DX, DY = G.DY, C = G.C;
  var TM = C.TILE_M, ZM = C.ZU_M;
  var OKF = 'rgba(80,220,140,0.30)', OKL = '#2fbf71', BADF = 'rgba(240,70,60,0.34)', BADL = '#e0443c', SELF = 'rgba(255,210,63,0.30)', SELL = '#e0a800';
  var PLATFORM = '#d9d2c2', WATER = '#45aee6', ASPHALT = '#7b7f89', SLEEPER = '#7a5236', RAIL = '#4a4e5a';
  var FLUME_WALL = [0.72, -0.12, 0.5];        // the walls of a flume trough: lateral place, foot and rim (m)
  var CHAN_WALL = [1.15, -0.12, 0.5];         // ... and of the wide channel of a raft ride
  var AFLOAT = 32;                            // sprite flag: a channel tile that lies on a lake (no walls, buoys instead)
  // How a type's track is drawn: its family, or 'channel' for a flume with a wide channel (type.wide).
  // A type may be given a family of another module's (T.ui.useFamily below).
  function famOf(type) { return TYPE_FAM[type.id] || (type.hang ? (type.cable ? 'cable' : 'hang') : type.wide && type.family === 'flume' ? 'channel' : type.family); }
  // Track families drawn by another module (and later by a skin): T.ui.defineFamily(fam, {lat, up, draw(k), front(k)})
  // draws the tiles of every type that T.ui.useFamily(typeId, fam) puts in it. lat and up: how far the drawing
  // reaches to either side and above the centreline (m), for the sprite's box. draw(k) paints the part drawn
  // before the trains, front(k) (optional) the part drawn after them, what stands between them and the camera.
  // k is the painting kit of drawPart: {c, def, segs, col, fl, near, P(j, lat, up, out) -> [px, py], line, ties,
  // posts, band, strip (as in drawPart), seg(j, lat0, up0, lat1, up1, colour, width)}. Station tiles keep the
  // station look of the type; a family's front part is not drawn on them. (Family names end in a letter: the
  // front part's sprites are keyed `<fam>+`.)
  var FAMILY = {}, TYPE_FAM = {};
  function famDef(fam) { return FAMILY[fam] || (fam.charAt(fam.length - 1) === '+' ? FAMILY[fam.slice(0, -1)] : null) || null; }
  T.ui = T.ui || {};
  T.ui.defineFamily = function (fam, def) { def.id = fam; FAMILY[fam] = def; FAM_ART[fam] = famEntry; G.skins.touch(); G.sprites.clear('tk:' + fam); return def; };
  T.ui.useFamily = function (typeId, fam) { TYPE_FAM[typeId] = fam; };
  T.ui.familyOf = function (type) { return famOf(type); };
  // A hanging coaster (type.hang: the inverted and the suspended coaster, 49-tracktypes-more.js): the centreline
  // of a piece is where the riders are, the rail runs HANG_UP metres above it along the track's up (so it is
  // inside a loop, and swings out of a banked turn with the cars). Family 'hang' draws that rail ('hangrail':
  // the rail alone, drawn after the cars that hang under it; see the element drawer); gallows hold it from the
  // side (`gallows`). The depth is the type's hangDepth in zu (3 for every hanging type). A chairlift
  // (type.cable) hangs the same way from a cable (families 'cable' and 'cablerail').
  var HANG_UP = 3 * ZM;
  // A road's half width (m), and how far either lane's middle lies from the centre line: room for two karts
  // (1.12 m wide) side by side.
  var ROAD_W = 1.35, LANE_M = 0.66;
  function hangFam(f) { return f === 'hang' || f === 'cable'; }

  // ============================================================ track sprites
  // One sprite per (family, piece, tile of the piece, direction as seen on
  // screen, flags, colours). Colours: c0 track, c1 trains, c2 supports.
  // ph: the phase of moving water (0..3), for the channel.
  // The painters are the art skin's table 'track.families' (72-skins.ui.js): an entry
  // fn(c, def, n, vd, fl, col, sty, ph, fam) paints one tile of a piece; fam is the full name asked
  // for ('hangrail', a family's front part 'haunt+'), the table key the name without '+'. The flat
  // skin's entries all run flatPart below; a family defined through T.ui.defineFamily gets one too.
  var FAM_ART = G.skins.table('flat', 'track.families');
  function famEntry(c, def, n, vd, fl, col, sty, ph, fam) { flatPart(c, fam, def, n, vd, fl, col, sty, ph); }
  ['steel', 'wood', 'flume', 'channel', 'rail', 'mono', 'road', 'hang', 'hangrail', 'cable', 'cablerail'].forEach(function (f) { FAM_ART[f] = famEntry; });
  for (var fk in FAMILY) FAM_ART[fk] = famEntry;
  function drawPart(c, fam, def, n, vd, fl, col, sty, ph) {
    var key = fam.charAt(fam.length - 1) === '+' ? fam.slice(0, -1) : fam, S = G.skins;
    (S.resolve('track.families', key) || S.resolve('track.families', 'steel'))(c, def, n, vd, fl, col, sty, ph, fam);
  }
  function flatPart(c, fam, def, n, vd, fl, col, sty, ph) {
    var t = def.tiles[n], e = (vd + 1) & 3, fx = DX[vd], fy = DY[vd], rx = DX[e], ry = DY[e];
    var pts = def.pts, segs = t.segs, a = [0, 0], b = [0, 0], q = [0, 0], w = [0, 0], k, i;
    function P(j, lat, up, o) {
      var p = pts[j], f = p.f + (p.rf * lat + p.uf * up) / TM - t.f - 0.5, r = p.r + (p.rr * lat + p.ur * up) / TM - t.r;
      var z = p.z + (p.rz * lat + p.uz * up) / ZM - t.zb, ox = f * fx + r * rx, oy = f * fy + r * ry;
      o[0] = (ox - oy) * 32; o[1] = (ox + oy) * 16 - z * 8;
      return o;
    }
    function line(lat, up, color, width, every, phase) {
      c.beginPath();
      for (k = 0; k < segs.length; k++) {
        i = segs[k];
        if (every && (i + (phase || 0)) % every) continue;
        P(i, lat, up, a); P(i + 1, lat, up, b);
        c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
      }
      c.strokeStyle = color; c.lineWidth = width; c.stroke();
    }
    function ties(l0, l1, up, color, width, every) {
      c.beginPath();
      for (k = 0; k < segs.length; k++) {
        i = segs[k];
        if (every && i % every) continue;
        P(i, l0, up, a); P(i, l1, up, b);
        c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
      }
      c.strokeStyle = color; c.lineWidth = width; c.stroke();
    }
    function posts(lat, u0, u1, color, width, every) {
      c.beginPath();
      for (k = 0; k < segs.length; k++) {
        i = segs[k];
        if (every && i % every) continue;
        P(i, lat, u0, a); P(i, lat, u1, b);
        c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
      }
      c.strokeStyle = color; c.lineWidth = width; c.stroke();
    }
    function band(lat, u0, u1, color) {         // an upright face along the track
      for (k = 0; k < segs.length; k++) {
        i = segs[k];
        P(i, lat, u0, a); P(i + 1, lat, u0, b); P(i + 1, lat, u1, q); P(i, lat, u1, w);
        c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(q[0], q[1]); c.lineTo(w[0], w[1]); c.closePath();
        c.fillStyle = c.strokeStyle = color; c.lineWidth = 0.6;
        c.fill(); c.stroke();
      }
    }
    function strip(l0, l1, up, color, alt) {
      for (k = 0; k < segs.length; k++) {
        i = segs[k];
        P(i, l0, up, a); P(i + 1, l0, up, b); P(i + 1, l1, up, q); P(i, l1, up, w);
        c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(q[0], q[1]); c.lineTo(w[0], w[1]); c.closePath();
        c.fillStyle = c.strokeStyle = alt && (i & 2) ? alt : color; c.lineWidth = 0.6;
        c.fill(); c.stroke();
      }
    }
    var mid = pts[segs[segs.length >> 1]], near = (mid.rf * fx + mid.rr * rx) + (mid.rf * fy + mid.rr * ry) > 0 ? 1 : -1;
    var c0 = col[0], c2 = col[2], stn = def.special === 'station';
    c.lineCap = 'round';
    var xf = famDef(fam);
    if (xf) {
      // a family of another module: its back part (the station look on a station tile), or its front part
      var front = fam !== xf.id;
      if (stn) { if (!front) drawPart(c, xf.base || 'steel', def, n, vd, fl, col, sty, ph); return; }
      var kit = { c: c, def: def, segs: segs, col: col, fl: fl, near: near, P: P, line: line, ties: ties, posts: posts, band: band, strip: strip,
        seg: function (j, l0, u0, l1, u1, color, width) {
          P(j, l0, u0, a); P(j, l1, u1, b);
          c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.strokeStyle = color; c.lineWidth = width; c.stroke();
        } };
      if (front) { if (xf.front) xf.front(kit); } else xf.draw(kit);
      return;
    }
    var railOnly = fam === 'hangrail' || fam === 'cablerail', hang = railOnly || hangFam(fam);
    if (stn && !railOnly) stationPart(c, sty, vd, fl, col, 0);      // the far platform with its railing and posts
    if (hang) {
      if (stn && !railOnly) return;
      var H = HANG_UP;
      if (fam === 'cable' || fam === 'cablerail') {
        // the haul rope, and a wheel where it runs round a station
        line(0, H + 0.04, '#2d303a', 1.4);
        if (stn) { line(0, H + 0.2, X.shade(c0, 0.8), 3.4, 4); }
        return;
      }
      // a box beam over two rails, HANG_UP above the riders; brakes, chain, booster on the rails
      line(0, H + 0.34, X.shade(c0, 0.62), 4.4);
      ties(-0.4, 0.4, H + 0.06, X.shade(c0, 0.72), 1.1, 2);
      line(-0.4, H, c0, 1.9); line(0.4, H, c0, 1.9);
      if (fl & 1) line(0, H - 0.04, '#2d303a', 1.6, 2);
      if (def.special === 'brake') line(0, H - 0.06, '#d8433b', 3.2, 2);
      if (def.special === 'booster') { ties(-0.24, 0.24, H - 0.05, '#26282f', 3.4, 1); ties(-0.12, 0.12, H - 0.07, '#f28a2e', 2, 2); }
      return;
    }
    if (fam === 'channel' && !stn) {
      // A wide channel. The water moves: dashes run down it, a step with every phase. Rapids are white and
      // have rocks; a gate (the brakes) has a red bar across; a conveyor (the chain) its slats. A tile that
      // lies on a lake has no walls, only a line of buoys either side.
      var cw = CHAN_WALL, rapid = def.special === 'rapids', fall = def.special === 'fall', open = !!(fl & AFLOAT), back = (4 - (ph | 0)) & 3, li;
      if (!open) band(-near * cw[0], cw[1], cw[2], X.shade(c0, 0.62));
      strip(-(cw[0] - 0.04), cw[0] - 0.04, 0.06, rapid ? '#74c6f0' : open ? '#52b6ea' : WATER, rapid ? '#d3ecfa' : null);
      for (li = 0; li < 4; li++) line(-0.78 + li * 0.52, 0.07, rapid || fall ? '#ffffff' : '#8fd0f2', rapid ? 1.5 : 0.9, rapid ? 2 : 4, back + li * (rapid ? 1 : 3));
      if (rapid) {
        // rocks at the sides and one in the stream, the same for every phase
        for (k = 0; k < segs.length; k += 3) {
          i = segs[k];
          P(i, (i & 1 ? -1 : 1) * (0.55 + (i % 3) * 0.2), 0.12, a);
          c.beginPath(); c.ellipse(a[0], a[1], 2.6, 1.7, 0, 0, 6.3); c.fillStyle = '#7d7f88'; c.fill();
          c.beginPath(); c.ellipse(a[0] - 0.4, a[1] - 0.6, 1.5, 0.9, 0, 0, 6.3); c.fillStyle = '#a3a6ae'; c.fill();
        }
      }
      if (fall) line(0, 0.08, '#ffffff', 5, 8, 4);          // foam where the curtain comes down (the middle of the tile)
      if (fl & 1) ties(-0.95, 0.95, 0.1, '#2d303a', 1.3, 2);
      if (def.special === 'brake') { ties(-cw[0], cw[0], 0.34, '#d8433b', 2.2, 4); ties(-cw[0], cw[0], 0.34, '#fbfaf5', 2.2, 8); }
      if (open) { posts(-cw[0], 0.02, 0.34, '#f28a2e', 2.4, 4); posts(cw[0], 0.02, 0.34, '#f28a2e', 2.4, 4); }
      else {
        line(-near * cw[0], cw[2], c0, 1.6);
        band(near * cw[0], cw[1], cw[2], X.shade(c0, 0.82));
        line(near * cw[0], cw[2], X.shade(c0, 1.12), 1.6);
      }
    } else if (fam === 'flume' || fam === 'channel') {
      // a trough: the inside of the far wall, the water with a few ripples, the outside of the near wall
      // (FLUME_WALL: the trains provider draws the near wall again over a boat's hull)
      band(-near * FLUME_WALL[0], FLUME_WALL[1], FLUME_WALL[2], X.shade(c0, 0.62));
      strip(-0.68, 0.68, 0.06, def.special === 'splash' ? '#8fd3f4' : WATER, def.special === 'splash' ? '#d9f1fc' : null);
      if (def.special !== 'splash') { line(-0.3, 0.07, '#7cc8f0', 0.9, 4); line(0.28, 0.07, '#7cc8f0', 0.9, 4, 2); }
      if (fl & 1) ties(-0.5, 0.5, 0.1, '#2d303a', 1.2, 2);
      line(-near * FLUME_WALL[0], FLUME_WALL[2], c0, 1.6);
      band(near * FLUME_WALL[0], FLUME_WALL[1], FLUME_WALL[2], X.shade(c0, 0.82));
      line(near * FLUME_WALL[0], FLUME_WALL[2], X.shade(c0, 1.12), 1.6);
    } else if (fam === 'road') {
      // two lanes (go-karts race side by side in them, 47-trains.js), kerbs in the track colour and white
      strip(-ROAD_W, ROAD_W, 0, ASPHALT);
      line(0, 0.02, '#f4f1e6', 1, 4);
      line(-ROAD_W, 0.05, c0, 1.8, 2); line(-ROAD_W, 0.05, '#fbfaf5', 1.8, 2, 1);
      line(ROAD_W, 0.05, c0, 1.8, 2); line(ROAD_W, 0.05, '#fbfaf5', 1.8, 2, 1);
    } else if (fam === 'mono') {
      line(0, -0.45, X.shade(c0, 0.68), 5.2);
      line(0, -0.1, c0, 4.6);
    } else if (fam === 'rail') {
      ties(-0.72, 0.72, 0, SLEEPER, 2.4, 2);
      line(-0.42, 0.08, RAIL, 1.4); line(0.42, 0.08, RAIL, 1.4);
    } else if (fam === 'wood') {
      ties(-0.8, 0.8, -0.05, X.shade(c2, 0.9), 2.2, 2);
      line(-near * 0.86, 0.75, c2, 1.1);
      posts(-near * 0.86, 0, 0.75, c2, 1, 2);
      line(-0.45, 0.06, c0, 1.5); line(0.45, 0.06, c0, 1.5);
      posts(near * 0.86, 0, 0.75, c2, 1, 2);
      line(near * 0.86, 0.75, c2, 1.1);
    } else if (def.inv) {
      // tubular steel that turns over (loop, twist, corkscrew): stretch by stretch from the back, and in each
      // the spine before the rails where the top of the track faces the camera, after them where its
      // underside does
      var ord = segs.slice(), dep = {}, spine = X.shade(c0, 0.62), tie = X.shade(c0, 0.72);
      for (k = 0; k < ord.length; k++) {
        var pm = pts[ord[k]], pn = pts[ord[k] + 1], mf = (pm.f + pn.f) / 2, mr = (pm.r + pn.r) / 2;
        dep[ord[k]] = ((mf * fx + mr * rx) + (mf * fy + mr * ry)) * TM * 0.615 + (pm.z + pn.z) / 2 * ZM * 0.492;
      }
      ord.sort(function (x, y) { return dep[x] - dep[y] || x - y; });
      var one = function (j, lat, up, color, width) {
        P(j, lat, up, a); P(j + 1, lat, up, b);
        c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
        c.strokeStyle = color; c.lineWidth = width; c.stroke();
      };
      for (k = 0; k < ord.length; k++) {
        i = ord[k];
        var pu = pts[i], top = ((pu.uf * fx + pu.ur * rx) + (pu.uf * fy + pu.ur * ry)) * 0.615 + pu.uz * 0.492 >= 0;
        var nr = ((pu.rf * fx + pu.rr * rx) + (pu.rf * fy + pu.rr * ry)) * 0.615 + pu.rz * 0.492 >= 0 ? 0.5 : -0.5;       // the rail nearer the camera
        if (top) one(i, 0, -0.34, spine, 3.4);
        if (!(i & 1)) { P(i, -0.5, 0, a); P(i, 0.5, 0, b); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.strokeStyle = tie; c.lineWidth = 1.1; c.stroke(); }
        one(i, -nr, 0, c0, 1.9);
        one(i, nr, 0, c0, 1.9);
        if (!top) one(i, 0, -0.34, spine, 3.4);
      }
    } else {            // tubular steel
      line(0, -0.34, X.shade(c0, 0.62), 3.4);
      ties(-0.5, 0.5, 0, X.shade(c0, 0.72), 1.1, 2);
      line(-0.5, 0, c0, 1.9); line(0.5, 0, c0, 1.9);
    }
    if ((fl & 1) && fam !== 'flume' && fam !== 'channel') line(0, 0.02, '#2d303a', 1.6, 2);
    if (def.special === 'brake' && fam !== 'channel') line(0, 0.06, '#d8433b', 3.2, 2);
    if (def.special === 'booster') {
      // a booster: a row of drive tyres between the rails, every other one lit orange
      ties(-0.24, 0.24, 0.05, '#26282f', 3.4, 1);
      ties(-0.12, 0.12, 0.07, '#f28a2e', 2, 2);
    }
  }
  function partBox(def, n, vd, fam) {
    var t = def.tiles[n], e = (vd + 1) & 3, fx = DX[vd], fy = DY[vd], rx = DX[e], ry = DY[e];
    var xf = famDef(fam), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    var m = def.special === 'station' ? 2.1 : xf ? xf.lat || 1.1 : fam === 'channel' ? 1.5 : fam === 'road' ? ROAD_W + 0.15 : 1.1;
    var uHi = xf ? xf.up || 1 : hangFam(fam) || fam === 'hangrail' || fam === 'cablerail' ? HANG_UP + 0.7 : 1;
    for (var k = 0; k < t.segs.length; k++) {
      for (var j = t.segs[k]; j <= t.segs[k] + 1; j++) {
        var p = def.pts[j];
        for (var s = -1; s <= 1; s += 2) {
          for (var u = -1; u <= 1; u += 2) {
            var lat = s * m, up = u < 0 ? -0.6 : uHi;
            var f = p.f + (p.rf * lat + p.uf * up) / TM - t.f - 0.5, r = p.r + (p.rr * lat + p.ur * up) / TM - t.r;
            var z = p.z + (p.rz * lat + p.uz * up) / ZM - t.zb, ox = f * fx + r * rx, oy = f * fy + r * ry;
            var px = (ox - oy) * 32, py = (ox + oy) * 16 - z * 8;
            if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
          }
        }
      }
    }
    return { w: Math.ceil(x1 - x0) + 8, h: Math.ceil(y1 - y0) + 8, ax: Math.ceil(-x0) + 4, ay: Math.ceil(-y0) + 4 };
  }
  function sprite(view, fam, def, n, vd, fl, col, sty, ph) {
    if (def.special === 'station' && fam !== 'hangrail' && fam !== 'cablerail') return stationSprite(view, fam, def, vd, fl, col, sty, 0);
    return view.sprite('tk:' + fam + ':' + def.id + ':' + n + ':' + vd + ':' + fl + ':' + col[0] + col[2] + (ph ? ':' + ph : ''), function () {
      var d = partBox(def, n, vd, fam);
      d.draw = function (c) { drawPart(c, fam, def, n, vd, fl, col, null, ph | 0); };
      return d;
    });
  }

  // ================================================================= stations
  // A station tile has two sprites. The back one is drawn before the trains:
  // the far platform with its railing and roof posts and the track bed. The
  // front one after them: the near platform (its edge hides the wheels and
  // the waterline of what stands at it), the near railing and posts and the
  // canopy. The look comes from the ride type (`station`, else its family).
  // Every canopy keeps its camera-side eave high enough (eave height minus
  // 0.8 x its lateral offset >= the riders' heads) that it never overlaps a
  // train on screen: guests can be watched boarding from all four sides.
  var SF_L = 2, SF_R = 4, SF_A = 8, SF_B = 16;     // sprite flags: railing on the left / right of travel, first / last tile of the station
  var DECKS = { stone: '#d9d2c2', wood: '#c9a36b' };
  // roof: gable | wing (a valley along the middle) | flat | arch; L: half width, he: eave height, hc: height at the
  // middle (metres from the rails); post: lateral place of the roof posts; rail: bar | picket | glass
  // (registered through T.ui.defineStation below, as a style of another module would be)
  // STATION and SHAPES are the flat art skin's tables 'track.station' and 'car' (72-skins.ui.js);
  // drawing asks the active skin (stationOf, shapeOf). A car entry is a shape record as below; one
  // with a draw(view, ctx, lx, ly, d) function draws the car itself (d: the pose and riders).
  var STATION = G.skins.table('flat', 'track.station'), SHAPES = G.skins.table('flat', 'car');
  function stationOf(sty) { var S = G.skins; return S.resolve('track.station', sty) || S.resolve('track.station', 'wing'); }
  function shapeOf(id) { var S = G.skins; return S.resolve('car', id) || S.resolve('car', 'coaster'); }
  /**
   * Car shapes and station looks (contract "Car shapes and stations"): T.ui.defineShape(id, shape) registers the
   * car of type.car.shape `id` (a shape as SHAPES below: {seats, lod, mid, first, ...}); T.ui.defineStation(style,
   * def) the look of type.station `style`: a style record as STATION below (optionally with colors(col) ->
   * [roof, eaves, posts, railing] from the ride's three colours), or a function
   * fn(c, {vd, fl, col, part}) that draws one of the three parts of a station tile itself (part 0: the far
   * platform, under the trains; 1 and 2: the near platform and the canopy, over them), in sprite pixels with
   * the anchor at the middle of the tile's floor.
   */
  T.ui = T.ui || {};
  T.ui.defineShape = function (id, shape) { SHAPES[id] = shape; G.skins.touch(); return shape; };
  T.ui.shape = function (id) { return SHAPES[id] || null; };
  T.ui.defineStation = function (style, def) {
    STATION[style] = typeof def === 'function' ? { draw: def, roof: 'flat', L: 1.7, he: 3, hc: 3, post: 1.5, rail: 'bar', deck: 'stone' } : def;
    G.skins.touch();
    if (G.sprites && G.sprites.clear) G.sprites.clear('tks:');
    return STATION[style];
  };
  T.ui.station = function (style) { return STATION[style] || null; };
  T.ui.defineStation('wing', { roof: 'wing', L: 1.95, he: 3.2, hc: 2.82, post: 1.5, rail: 'bar', deck: 'stone' });
  T.ui.defineStation('timber', { roof: 'gable', L: 1.5, he: 2.85, hc: 3.25, post: 1.4, rail: 'picket', deck: 'wood', brace: 1, lines: 2 });
  T.ui.defineStation('boathouse', { roof: 'gable', L: 1.5, he: 2.85, hc: 3.25, post: 1.4, rail: 'picket', deck: 'wood', lines: 3 });
  T.ui.defineStation('halt', { roof: 'flat', L: 1.7, he: 3.15, hc: 3.15, post: 1.5, rail: 'picket', deck: 'stone', valance: 0.2 });
  T.ui.defineStation('shed', { roof: 'gable', L: 1.5, he: 2.9, hc: 3.2, post: 1.4, rail: 'bar', deck: 'wood', brace: 1, ribs: 1 });
  T.ui.defineStation('glass', { roof: 'arch', L: 1.9, he: 3, hc: 3.25, post: 1.6, rail: 'glass', deck: 'stone', glass: 1 });
  T.ui.defineStation('pit', { roof: 'flat', L: 1.9, he: 3.15, hc: 3.15, post: 1.6, rail: 'bar', deck: 'stone', check: 0.25 });
  T.ui.defineStation('awning', { roof: 'gable', L: 1.6, he: 2.9, hc: 3.2, post: 1.5, rail: 'picket', deck: 'stone', stripes: 1 });
  var FAMILY_STATION = { steel: 'wing', wood: 'timber', flume: 'boathouse', rail: 'halt', mono: 'glass', road: 'awning' };
  function stationStyle(type) { return STATION[type.station] ? type.station : FAMILY_STATION[type.family] || 'wing'; }
  // Colours of a style from the ride's three: [roof, roof trim, posts, railing]
  function stationColors(sty, col) {
    var c0 = col[0], c1 = col[1], c2 = col[2], W = '#fbfaf5';
    var S = stationOf(sty);
    if (S.colors) return S.colors(col);      // (a style of another module, or of a skin)
    switch (sty) {
      case 'timber': return [c1, X.shade(c1, 0.7), c2, c2];
      case 'boathouse': return [c0, X.shade(c0, 0.7), c1, c1];
      case 'halt': return [c0, c2, X.shade(c0, 0.72), W];
      case 'shed': return [c0, X.shade(c0, 0.7), c2, c2];
      case 'glass': return ['#9fd8ef', c0, c2, c0];
      case 'pit': return ['#4a4e5a', c0, c2, c2];
      case 'awning': return [c0, W, c2, c2];
      default: return [c0, W, c2, c2];
    }
  }
  function roofProfile(S) {
    var L = S.L, out = [], i;
    if (S.roof === 'flat') return [[-L, S.he], [L, S.he]];
    if (S.roof === 'arch') {
      for (i = 0; i <= 6; i++) { var q = i / 3 - 1; out.push([q * L, S.he + (S.hc - S.he) * (1 - q * q)]); }
      return out;
    }
    return [[-L, S.he], [0, S.hc], [L, S.he]];
  }
  function roofUp(pf, lat) {
    for (var i = 0; i < pf.length - 1; i++) {
      if (lat <= pf[i + 1][0]) return pf[i][1] + (pf[i + 1][1] - pf[i][1]) * (lat - pf[i][0]) / (pf[i + 1][0] - pf[i][0]);
    }
    return pf[pf.length - 1][1];
  }
  // part 0: far platform, far railing and posts (back sprite); 1: near platform, 2: near railing and posts, the canopy (front sprite)
  function stationPart(c, sty, vd, fl, col, part) {
    var S = stationOf(sty);
    if (S.draw) { S.draw(c, { vd: vd, fl: fl, col: col, part: part }); return; }
    var e = (vd + 1) & 3, fx = DX[vd], fy = DY[vd], rx = DX[e], ry = DY[e];
    var near = rx + ry > 0 ? 1 : -1, ahead = fx + fy > 0 ? 1 : -1;        // the side and the end that face the camera
    var K = stationColors(sty, col), deck = DECKS[S.deck], pf = roofProfile(S), i, k;
    var capA = !!(fl & SF_A), capB = !!(fl & SF_B), capNear = ahead > 0 ? capB : capA;
    function px(a, lat) { var r = lat / TM; return ((a * fx + r * rx) - (a * fy + r * ry)) * 32; }
    function py(a, lat, up) { var r = lat / TM; return ((a * fx + r * rx) + (a * fy + r * ry)) * 16 - up * 10; }
    function quad(a0, l0, u0, a1, l1, u1, a2, l2, u2, a3, l3, u3, fill) {
      c.beginPath();
      c.moveTo(px(a0, l0), py(a0, l0, u0)); c.lineTo(px(a1, l1), py(a1, l1, u1));
      c.lineTo(px(a2, l2), py(a2, l2, u2)); c.lineTo(px(a3, l3), py(a3, l3, u3));
      c.closePath();
      c.fillStyle = c.strokeStyle = fill; c.lineWidth = 0.4;
      c.fill(); c.stroke();
    }
    function seg(a0, l0, u0, a1, l1, u1, color, w) {
      c.beginPath();
      c.moveTo(px(a0, l0), py(a0, l0, u0)); c.lineTo(px(a1, l1), py(a1, l1, u1));
      c.strokeStyle = color; c.lineWidth = w; c.stroke();
    }
    c.lineCap = 'butt';
    function platform(s) {
      var in0 = s * 0.75, out = s * 1.98, top = 0.55;
      if (s !== near) quad(-0.5, in0, 0, 0.5, in0, 0, 0.5, in0, top, -0.5, in0, top, X.shade(deck, 0.66));      // the face towards the track
      quad(-0.5, in0, top, 0.5, in0, top, 0.5, out, top, -0.5, out, top, deck);
      if (S.deck === 'wood') for (i = 1; i < 8; i++) seg(i / 8 - 0.5, in0, top, i / 8 - 0.5, out, top, X.shade(deck, 0.84), 0.7);
      else seg(-0.5, s * 0.9, top, 0.5, s * 0.9, top, '#f1c232', 1);                                              // safety line
      if (s === near) quad(-0.5, out, 0, 0.5, out, 0, 0.5, out, top, -0.5, out, top, X.shade(deck, 0.7));
      if (capNear) quad(ahead * 0.5, in0, 0, ahead * 0.5, out, 0, ahead * 0.5, out, top, ahead * 0.5, in0, top, X.shade(deck, 0.82));
    }
    function fence(a0, l0, a1, l1, kc) {
      var n = Math.max(1, Math.round((Math.abs(a1 - a0) + Math.abs(l1 - l0) / TM) * (S.rail === 'picket' ? 8 : 4))), q;
      if (S.rail === 'glass') {
        quad(a0, l0, 0.62, a1, l1, 0.62, a1, l1, 1.4, a0, l0, 1.4, 'rgba(170,220,242,0.4)');
        seg(a0, l0, 0.55, a0, l0, 1.45, kc, 1.2); seg(a1, l1, 0.55, a1, l1, 1.45, kc, 1.2);
        seg(a0, l0, 1.42, a1, l1, 1.42, kc, 1.3);
        return;
      }
      for (q = 0; q <= n; q++) {
        var a = a0 + (a1 - a0) * q / n, l = l0 + (l1 - l0) * q / n;
        seg(a, l, 0.55, a, l, S.rail === 'picket' ? 1.32 : 1.45, kc, S.rail === 'picket' ? 1.1 : 1.3);
      }
      seg(a0, l0, S.rail === 'picket' ? 1.15 : 1.42, a1, l1, S.rail === 'picket' ? 1.15 : 1.42, kc, 1.2);
      if (S.rail === 'bar') seg(a0, l0, 1, a1, l1, 1, kc, 0.9);
    }
    function railing(s) {
      if (fl & (s > 0 ? SF_R : SF_L)) fence(-0.5, s * 1.9, 0.5, s * 1.9, K[3]);
      if (capA) fence(-0.5, s * 0.85, -0.5, s * 1.9, K[3]);
      if (capB) fence(0.5, s * 0.85, 0.5, s * 1.9, K[3]);
    }
    function post(a, s, dir) {
      var top = roofUp(pf, s * S.post) - 0.04;
      seg(a, s * S.post, 0.55, a, s * S.post, top, K[2], 2.2);
      if (S.brace) seg(a, s * S.post, top - 0.75, a + dir * 0.13, s * S.post, top, K[2], 1.3);
    }
    function posts(s) {
      post(-0.5, s, 1);
      if (capB) post(0.5, s, -1);
    }
    if (part === 0) { platform(-near); railing(-near); posts(-near); return; }
    if (part === 1) { platform(near); return; }
    railing(near);
    posts(near);
    // the canopy, far side first
    var ns = pf.length - 1, roofC = K[0];
    if (S.glass) c.globalAlpha = 0.5;
    for (k = 0; k < ns; k++) {
      var j = near > 0 ? k : ns - 1 - k, A = pf[j], Bq = pf[j + 1], dl = Bq[0] - A[0], du = Bq[1] - A[1], len = Math.sqrt(dl * dl + du * du);
      var lit = X.light(-du / len * rx, -du / len * ry, dl / len);
      if (S.stripes) {
        for (i = 0; i < 4; i++) quad(i / 4 - 0.5, A[0], A[1], i / 4 - 0.25, A[0], A[1], i / 4 - 0.25, Bq[0], Bq[1], i / 4 - 0.5, Bq[0], Bq[1], X.shade(i & 1 ? K[1] : roofC, lit));
      } else quad(-0.5, A[0], A[1], 0.5, A[0], A[1], 0.5, Bq[0], Bq[1], -0.5, Bq[0], Bq[1], X.shade(roofC, lit));
      if (S.ribs) for (i = 0; i < 8; i++) seg(i / 8 - 0.5, A[0], A[1], i / 8 - 0.5, Bq[0], Bq[1], X.shade(roofC, lit * 0.8), 0.7);
      for (i = 1; i <= (S.lines || 0); i++) {
        var f = i / (S.lines + 1);
        seg(-0.5, A[0] + dl * f, A[1] + du * f, 0.5, A[0] + dl * f, A[1] + du * f, X.shade(roofC, lit * 0.82), 0.7);
      }
    }
    c.globalAlpha = 1;
    if (S.glass) {              // the frame of a glazed roof
      for (k = 0; k <= ns; k += 1) seg(-0.5, pf[k][0], pf[k][1], 0.5, pf[k][0], pf[k][1], K[1], k === 0 || k === ns ? 1.4 : 0.7);
      for (k = 0; k < ns; k++) { seg(-0.5, pf[k][0], pf[k][1], -0.5, pf[k + 1][0], pf[k + 1][1], K[1], 1); seg(0, pf[k][0], pf[k][1], 0, pf[k + 1][0], pf[k + 1][1], K[1], 0.7); }
    }
    var eN = pf[near > 0 ? ns : 0], eF = pf[near > 0 ? 0 : ns], mid = pf[ns >> 1];
    if (S.roof === 'gable' || S.roof === 'wing') seg(-0.5, mid[0], mid[1], 0.5, mid[0], mid[1], X.shade(roofC, S.roof === 'wing' ? 0.72 : 1.18), 1.2);
    if (S.roof === 'wing') seg(-0.5, eF[0], eF[1], 0.5, eF[0], eF[1], K[1], 1.3);
    if (S.valance) {
      for (i = 0; i < 8; i++) {
        var a0 = i / 8 - 0.5;
        c.beginPath();
        c.moveTo(px(a0, eN[0]), py(a0, eN[0], eN[1])); c.lineTo(px(a0 + 0.0625, eN[0]), py(a0 + 0.0625, eN[0], eN[1] - S.valance)); c.lineTo(px(a0 + 0.125, eN[0]), py(a0 + 0.125, eN[0], eN[1]));
        c.closePath(); c.fillStyle = K[1]; c.fill();
      }
    }
    if (S.check) for (i = 0; i < 8; i++) quad(i / 8 - 0.5, eN[0], eN[1] - S.check, i / 8 - 0.375, eN[0], eN[1] - S.check, i / 8 - 0.375, eN[0], eN[1], i / 8 - 0.5, eN[0], eN[1], i & 1 ? '#fbfaf5' : '#20222b');
    seg(-0.5, eN[0], eN[1], 0.5, eN[0], eN[1], K[1], 1.7);                   // the eave nearest the camera
    if (capNear) {              // the open end that faces the camera: the edge of the roof and a tie beam
      var ae = ahead * 0.5;
      for (k = 0; k < ns; k++) seg(ae, pf[k][0], pf[k][1], ae, pf[k + 1][0], pf[k + 1][1], K[1], 1.7);
      seg(ae, -S.post, roofUp(pf, -S.post) - 0.1, ae, S.post, roofUp(pf, S.post) - 0.1, K[2], 1.6);
    }
  }
  var STATION_BOX = { w: 80, h: 84, ax: 40, ay: 58 };
  function stationSprite(view, fam, def, vd, fl, col, sty, front) {
    return view.sprite('tks:' + fam + ':' + sty + ':' + vd + ':' + fl + ':' + (front ? 'f' : 'b') + col[0] + col[1] + col[2], function () {
      return {
        w: STATION_BOX.w, h: STATION_BOX.h, ax: STATION_BOX.ax, ay: STATION_BOX.ay,
        draw: function (c) {
          if (front) { stationPart(c, sty, vd, fl, col, 1); stationPart(c, sty, vd, fl, col, 2); }
          else drawPart(c, fam, def, 0, vd, fl, col, sty);
        },
      };
    });
  }
  function hutAt(ride, x, y, z) {
    for (var ps = R.platforms(ride), k = 0; k < ps.length; k++) {         // (the ride's own huts and those of its other stations)
      var a = ps[k].entrance, b = ps[k].exit;
      if ((a && a.x === x && a.y === y && a.z === z) || (b && b.x === x && b.y === y && b.z === z)) return true;
    }
    return false;
  }
  // Flags of a station piece: no railing where a hut stands beside it, end fences on the first and last tile.
  function stationFlags(ride, rt, pp) {
    var P = rt.P, n = P.length, i = pp.i, e = (pp.d + 1) & 3, w = (pp.d + 3) & 3, fl = 0;
    var prev = i > 0 ? P[i - 1] : rt.closed ? P[n - 1] : null, next = i + 1 < n ? P[i + 1] : rt.closed ? P[0] : null;
    if (!prev || prev === pp || prev.def.special !== 'station') fl |= SF_A;
    if (!next || next === pp || next.def.special !== 'station') fl |= SF_B;
    if (!hutAt(ride, pp.x + DX[e], pp.y + DY[e], pp.z)) fl |= SF_R;
    if (!hutAt(ride, pp.x + DX[w], pp.y + DY[w], pp.z)) fl |= SF_L;
    return fl;
  }

  // ----------------------------------------------------------------- supports
  // Drawn directly from the rails down to the ground, one per piece tile.
  function supportSample(def, n) {
    var t = def.tiles[n];
    if (t.sm === undefined) {
      t.sm = t.segs[t.segs.length >> 1];
      if (def.special === 'loop' || def.special === 'hloop') for (var k = 0; k < t.segs.length; k++) if (def.pts[t.segs[k]].z < def.pts[t.sm].z) t.sm = t.segs[k];
    }
    return def.pts[t.sm];
  }
  // The corkscrew stands in three frames of its own. Where the track runs along the side of the helix, a
  // column stands just outside it with a bracket to the spine; over the top, where the train hangs, a
  // gallows: a taller column beside the helix (on the side away from the camera) with an arm from which
  // the track is hung. `front`: the pass after the trains, for the column on the camera's side.
  function ground(wx, wy, x, y) {
    return Math.max(M.surfaceZ(Math.min(M.W - 0.01, Math.max(0, wx)), Math.min(M.H - 0.01, Math.max(0, wy))), M.inBounds(x, y) ? M.waterZ(x, y) : 0);
  }
  // (named `post`: `column` is the chart helper further down, and a second function of that name would replace this one)
  function post(view, ctx, wx, wy, z0, z1, color, wd) {
    var sx = view.lx(wx, wy), y0 = view.ly(wx, wy, z1), y1 = view.ly(wx, wy, z0);
    ctx.fillStyle = color; ctx.fillRect(sx - wd / 2, y0, wd, y1 - y0);
    ctx.fillStyle = 'rgba(20,24,40,0.22)'; ctx.fillRect(sx, y0, wd / 2, y1 - y0);
  }
  function beam(view, ctx, ax, ay, az, bx, by, bz, color, wd) {
    ctx.beginPath(); ctx.moveTo(view.lx(ax, ay), view.ly(ax, ay, az)); ctx.lineTo(view.lx(bx, by), view.ly(bx, by, bz));
    ctx.strokeStyle = color; ctx.lineWidth = wd; ctx.lineCap = 'round'; ctx.stroke();
  }
  function screwFrames(view, ctx, def, n, x, y, elz, d, col, front) {
    var S = def.screw, t = def.tiles[n], e = (d + 1) & 3, base = elz - t.zb, color = X.shade(col[2], 0.92), rot = view.rot;
    for (var k = 0; k < 3; k++) {
      var i = S.at[k];
      if (def.seg[i] !== n) continue;
      var p = def.pts[i], top = k === 1;
      // the way out of the helix from here, level, in piece and in world terms (for the top: across the axis)
      var of = top ? S.nx : -p.uf, or = top ? S.ny : -p.ur, ol = Math.sqrt(of * of + or * or) || 1;
      of /= ol; or /= ol;
      var ox = of * DX[d] + or * DX[e], oy = of * DY[d] + or * DY[e], near = I.u(ox, oy, rot) + I.v(ox, oy, rot) > 0;
      var wx = x + 0.5 + (p.f - t.f - 0.5) * DX[d] + (p.r - t.r) * DX[e], wy = y + 0.5 + (p.f - t.f - 0.5) * DY[d] + (p.r - t.r) * DY[e], wz = base + p.z;
      if (top) {
        if (front) continue;
        if (near) { ox = -ox; oy = -oy; }                // the gallows stands behind the helix
        var out = (S.rad + 0.62) / TM, cx = wx + ox * out, cy = wy + oy * out, hz = wz + 0.95 / ZM;
        post(view, ctx, cx, cy, ground(cx, cy, Math.floor(cx), Math.floor(cy)), hz + 0.2, color, 3.6);
        beam(view, ctx, cx, cy, hz, wx, wy, hz, color, 3);
        beam(view, ctx, wx, wy, hz, wx, wy, wz + 0.3 / ZM, color, 2.4);
      } else {
        if (near !== !!front) continue;
        var o1 = 0.66 / TM, px = wx + ox * o1, py = wy + oy * o1;
        post(view, ctx, px, py, ground(px, py, Math.floor(px), Math.floor(py)), wz + 0.15 / ZM, color, 3.2);
        beam(view, ctx, px, py, wz, wx + ox * 0.34 / TM, wy + oy * 0.34 / TM, wz, color, 2.6);
      }
    }
  }
  // The camera of a photo point: a post to the right of the track with a camera box that looks across the
  // rails, drawn before the trains where it stands behind the track and after them where it stands in front.
  // For a moment after a train has passed (event ridePhoto) its flash is alight.
  var flashes = {}, FLASH_MS = 260;
  G.events.on('ridePhoto', function (ride, info) { flashes[ride.id + ':' + info.k] = Date.now(); });
  function camPost(view, ctx, x, y, elz, d, col, key, front) {
    var e = (d + 1) & 3, ox = DX[e], oy = DY[e], rot = view.rot;
    if ((I.u(ox, oy, rot) + I.v(ox, oy, rot) > 0) !== !!front) return;
    var wx = x + 0.5 + ox * 0.41, wy = y + 0.5 + oy * 0.41, top = elz + 2.3 / ZM, color = X.shade(col[2], 0.92);
    post(view, ctx, wx, wy, ground(wx, wy, x, y), top, color, 2.6);
    // the box, and its lens on the side of the track
    var sx = view.lx(wx, wy), sy = view.ly(wx, wy, top), lx = view.lx(wx - ox * 0.08, wy - oy * 0.08) - sx, ly = view.ly(wx - ox * 0.08, wy - oy * 0.08, top) - sy;
    ctx.fillStyle = '#2d303a'; ctx.fillRect(sx - 4.5, sy - 6, 9, 6.5);
    ctx.fillStyle = col[1] || '#f6c93a'; ctx.fillRect(sx - 4.5, sy - 7.2, 9, 1.6);
    ctx.beginPath(); ctx.arc(sx + lx, sy - 2.6 + ly, 2.1, 0, 6.3); ctx.fillStyle = '#9fd8ef'; ctx.fill();
    ctx.lineWidth = 0.8; ctx.strokeStyle = '#14161c'; ctx.stroke();
    var t0 = flashes[key];
    if (!t0) return;
    var age = (Date.now() - t0) / FLASH_MS;
    if (age >= 1 || age < 0) { delete flashes[key]; return; }
    var fx = sx + lx, fy = sy - 2.6 + ly, r = 9 + 10 * age, ga = ctx.globalAlpha;
    ctx.globalAlpha = ga * (1 - age);
    ctx.beginPath(); ctx.arc(fx, fy, r, 0, 6.3); ctx.fillStyle = 'rgba(255,255,240,0.55)'; ctx.fill();
    ctx.beginPath();
    for (var q = 0; q < 4; q++) { var an = q * Math.PI / 4; ctx.moveTo(fx - Math.cos(an) * r * 1.5, fy - Math.sin(an) * r * 1.5); ctx.lineTo(fx + Math.cos(an) * r * 1.5, fy + Math.sin(an) * r * 1.5); }
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.beginPath(); ctx.arc(fx, fy, 3.2, 0, 6.3); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.globalAlpha = ga;
  }
  // The sample of the upper run of a half loop in tile n (null where the tile has one run only, or the
  // upper one is not the right way up there).
  function upperSample(def, n) {
    var t = def.tiles[n];
    if (t.su === undefined) {
      var lo = supportSample(def, n), best = null;
      for (var k = 0; k < t.segs.length; k++) { var q = def.pts[t.segs[k]]; if (q.uz > 0.85 && q.z > lo.z + T.CLEAR && (!best || Math.abs(q.f - t.f - 0.5) < Math.abs(best.f - t.f - 0.5))) best = q; }
      t.su = best;
    }
    return t.su;
  }
  // Does a post at (px, py) stand in the way of track that lies below height zTop on tile (x, y)?
  var NEAR2 = 0.3 * 0.3;      // a post keeps this far from the middle of the track below (tiles, squared): clear of the cars
  function fouls(px, py, zTop, x, y) {
    var els = M.elementsAt(x, y);
    for (var q = 0; q < els.length; q++) {
      var el = els[q];
      if (el.t !== 'track' || el.z >= zTop) continue;
      var ride = R.get(el.id), pp = ride && ride.tk ? T.rt(ride).byK[el.k] : null, lt = pp ? pp.def.tiles[el.n | 0] : null;
      if (!lt) continue;
      var d = pp.d, e = (d + 1) & 3, pts = pp.def.pts;
      for (var k = 0; k < lt.segs.length; k++) {
        for (var j = lt.segs[k]; j <= lt.segs[k] + 1; j++) {
          var s = pts[j];
          if (pp.z + s.z > zTop - 1.5) continue;                 // (the rails that are being held up, or others at their height)
          var ax = pp.x + 0.5 + (s.f - 0.5) * DX[d] + s.r * DX[e] - px, ay = pp.y + 0.5 + (s.f - 0.5) * DY[d] + s.r * DY[e] - py;
          if (ax * ax + ay * ay < NEAR2) return true;
        }
      }
    }
    return false;
  }
  // Track above other track: no column can stand under the rails. A bent stands astride the track below
  // instead: a post at either side where there is room (the four corners of a square round the rails are
  // tried, a pair across the track first), each with an arm to the rails. p: the sample that is held, at
  // (wx, wy, zt).
  var COUNT = { bent: 0, fall: 0, open: 0, gallows: 0 };      // posts of bents drawn since the page was opened (for checks)
  var BENT = [[1, 1, 1, -1], [-1, 1, -1, -1], [1, 1, -1, 1], [1, -1, -1, -1], [1, 1, -1, -1], [1, -1, -1, 1]], OFF = 0.36;
  function straddle(view, ctx, type, p, wx, wy, zt, x, y, d, col) {
    if (p.uz < 0.3 || ((x + y) & 1)) return;            // (two posts a bent: one on every other tile)
    var e = (d + 1) & 3, hl = Math.sqrt(p.tf * p.tf + p.tr * p.tr) || 1, tx = (p.tf * DX[d] + p.tr * DX[e]) / hl, ty = (p.tf * DY[d] + p.tr * DY[e]) / hl;
    var free = [], k, i, a, s;
    // corner (a along, s sideways): 0 (1, 1), 1 (1, -1), 2 (-1, 1), 3 (-1, -1)
    for (k = 0; k < 4; k++) {
      a = k < 2 ? 1 : -1; s = k & 1 ? -1 : 1;
      var px = wx + (tx * a - ty * s) * OFF, py = wy + (ty * a + tx * s) * OFF;
      free.push(Math.floor(px) === x && Math.floor(py) === y && !fouls(px, py, zt, x, y));
    }
    var pick = null;
    for (i = 0; i < BENT.length && !pick; i++) {
      var b = BENT[i], k0 = (b[0] > 0 ? 0 : 2) + (b[1] > 0 ? 0 : 1), k1 = (b[2] > 0 ? 0 : 2) + (b[3] > 0 ? 0 : 1);
      if (free[k0] && free[k1]) pick = [k0, k1];
    }
    if (!pick) for (k = 0; k < 4 && !pick; k++) if (free[k]) pick = [k];
    if (!pick) return;
    var fam = type.family, timber = fam === 'wood' || type.trestle, color = timber ? col[2] : fam === 'road' || fam === 'rail' ? '#9a9ca6' : X.shade(col[2], 0.92);
    var top = zt - 0.3, wd = timber ? 1.8 : 3;
    for (i = 0; i < pick.length; i++) {
      a = pick[i] < 2 ? 1 : -1; s = pick[i] & 1 ? -1 : 1;
      var qx = wx + (tx * a - ty * s) * OFF, qy = wy + (ty * a + tx * s) * OFF, gz = ground(qx, qy, x, y);
      if (top - gz < 0.7) continue;
      post(view, ctx, qx, qy, gz, top + 0.1, color, wd);
      beam(view, ctx, qx, qy, top, wx, wy, top, color, wd - 0.4);
      COUNT.bent++;
    }
  }
  // Does a channel tile with its water at height z lie on a lake? (The lake's surface is at most a step below.)
  function afloat(x, y, z) { var w = M.inBounds(x, y) ? M.waterZ(x, y) : 0; return w > 0 && w >= z - 2.5 && w <= z + 0.5; }
  // The waterfall of a raft ride: a post at either side of the channel, a trough across their tops, and
  // the water that falls from it, a curtain across the channel. Before the trains (front false): the post on
  // the far side. After them: the near post, the trough and the curtain, so that a raft goes through it.
  var FALL_H = 3.1, FALL_W = 1.3;
  function waterfall(view, ctx, x, y, elz, d, col, front) {
    var e = (d + 1) & 3, ox = DX[e], oy = DY[e], rot = view.rot, nearSide = I.u(ox, oy, rot) + I.v(ox, oy, rot) > 0 ? 1 : -1;
    var cx = x + 0.5, cy = y + 0.5, off = FALL_W / TM, top = elz + FALL_H / ZM, color = X.shade(col[2], 0.92);
    if (!front) { post(view, ctx, cx - nearSide * ox * off, cy - nearSide * oy * off, elz, top + 0.3, color, 3.4); return; }
    var ax = cx - ox * off, ay = cy - oy * off, bx = cx + ox * off, by = cy + oy * off, wz = elz + 0.1;
    var x0 = view.lx(ax, ay), x1 = view.lx(bx, by), yt0 = view.ly(ax, ay, top), yt1 = view.ly(bx, by, top), yb0 = view.ly(ax, ay, wz), yb1 = view.ly(bx, by, wz);
    ctx.beginPath(); ctx.moveTo(x0, yt0); ctx.lineTo(x1, yt1); ctx.lineTo(x1, yb1); ctx.lineTo(x0, yb0); ctx.closePath();
    ctx.fillStyle = 'rgba(150,212,248,0.5)'; ctx.fill();
    // streaks that fall, and foam where they land
    var hgt = yb0 - yt0, tt = RN.simTime * 0.06, k;
    ctx.beginPath();
    for (k = 0; k < 9; k++) {
      var u = (k + 0.5) / 9, sx = x0 + (x1 - x0) * u, sy = yt0 + (yt1 - yt0) * u, f0 = (tt + k * 0.37) % 1, l0 = f0 * hgt, l1 = Math.min(hgt, l0 + hgt * 0.35);
      ctx.moveTo(sx, sy + l0); ctx.lineTo(sx, sy + l1);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.stroke();
    for (k = 0; k < 6; k++) {
      var fu = (k + 0.5) / 6, fr = 2 + 1.6 * Math.abs(Math.sin(tt * 6 + k * 1.9));
      ctx.beginPath(); ctx.arc(x0 + (x1 - x0) * fu, yb0 + (yb1 - yb0) * fu, fr, 0, 6.3);
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    }
    post(view, ctx, cx + nearSide * ox * off, cy + nearSide * oy * off, elz, top + 0.3, color, 3.4);
    beam(view, ctx, ax, ay, top + 0.25, bx, by, top + 0.25, X.shade(col[0], 0.8), 5);
    beam(view, ctx, ax, ay, top + 0.5, bx, by, top + 0.5, col[0], 2);
    COUNT.fall++;
  }
  // A hanging coaster's support: a column beside the cars, on the side away from the camera, up past the rail,
  // and an arm over to the top of the box beam (a gallows). Nothing where the rail is less than a car's height
  // above the land, where the track turns over, or where something lies under the rails.
  function gallows(view, ctx, type, def, n, x, y, elz, d, col) {
    var t = def.tiles[n], p = supportSample(def, n), e = (d + 1) & 3, rot = view.rot;
    if (p.uz < 0.3) return;
    var f = p.f - t.f - 0.5, r = p.r - t.r, wx = x + 0.5 + f * DX[d] + r * DX[e], wy = y + 0.5 + f * DY[d] + r * DY[e];
    var rx = wx + (p.uf * DX[d] + p.ur * DX[e]) * HANG_UP / TM, ry = wy + (p.uf * DY[d] + p.ur * DY[e]) * HANG_UP / TM;
    var rz = elz - t.zb + p.z + p.uz * HANG_UP / ZM, top = rz + 0.75 / ZM;
    var els = M.elementsAt(x, y);
    for (var q = 0; q < els.length; q++) if (els[q].z < elz && els[q].top > M.minZ(x, y)) return;
    // sideways on the level, towards the side away from the camera
    var sx = p.rf * DX[d] + p.rr * DX[e], sy = p.rf * DY[d] + p.rr * DY[e], sl = Math.sqrt(sx * sx + sy * sy) || 1;
    sx /= sl; sy /= sl;
    if (I.u(sx, sy, rot) + I.v(sx, sy, rot) > 0) { sx = -sx; sy = -sy; }
    var out = 1.35 / TM, px = rx + sx * out, py = ry + sy * out, gz = ground(px, py, Math.floor(px), Math.floor(py));
    if (rz - gz < 2.4 / ZM) return;
    var color = X.shade(col[2], 0.92), thin = type.cable ? 0.6 : 1;
    if (type.cable && ((x + y) & 1)) return;         // (a chairlift's pylons stand on every other tile)
    post(view, ctx, px, py, gz, top + 0.2, color, 3.6 * thin + (type.cable ? 1 : 0));
    beam(view, ctx, px, py, top, rx, ry, top, color, 3.2 * thin);
    beam(view, ctx, rx, ry, top, rx, ry, rz + (type.cable ? 0.1 : 0.45) / ZM, color, 2.6 * thin);
    COUNT.gallows++;
  }
  function hangBefore(def) { return !!def.inv; }
  // The flat art skin's trackside structures (table 'track.supports'): column(view, ctx, type, def, n, x, y,
  // elz, d, col) holds up one tile of track (bents, gallows for hanging types), screw(view, ctx, def, n, x, y,
  // elz, d, col, front) the frames of a helix, waterfall(view, ctx, x, y, elz, d, col, front) the raft ride's
  // waterfall, camera(view, ctx, x, y, elz, d, col, key, front) the post of a ride camera, portal(view, ctx,
  // p, type) the mouth of a tunnel (the functions are hoisted).
  G.skins.register('flat', { track: { supports: { column: supports, screw: screwFrames, waterfall: waterfall, camera: camPost, portal: drawPortal } } });
  function supports(view, ctx, type, def, n, x, y, elz, d, col) {
    if (type.hang) { gallows(view, ctx, type, def, n, x, y, elz, d, col); return; }
    if (def.screw) G.skins.resolve('track.supports', 'screw')(view, ctx, def, n, x, y, elz, d, col, false);
    var t = def.tiles[n], p = supportSample(def, n), e = (d + 1) & 3;
    var f = p.f - t.f - 0.5, r = p.r - t.r, wx = x + 0.5 + f * DX[d] + r * DX[e], wy = y + 0.5 + f * DY[d] + r * DY[e];
    var zt = elz - t.zb + p.z, gz = M.surfaceZ(Math.min(M.W - 0.01, Math.max(0, wx)), Math.min(M.H - 0.01, Math.max(0, wy)));
    var wz = M.waterZ(x, y);
    if (wz > gz) gz = wz;
    // a half loop has two runs in a tile: the upper one, over the way in, stands on a bent of its own
    if (def.special === 'hloop') {
      var hi = upperSample(def, n);
      if (hi) straddle(view, ctx, type, hi, wx + (hi.f - p.f) * DX[d] + (hi.r - p.r) * DX[e], wy + (hi.f - p.f) * DY[d] + (hi.r - p.r) * DY[e], elz - t.zb + hi.z, x, y, d, col);
    }
    if (zt - gz < 0.7 || p.uz < 0.3) return;
    // no post through a footpath (or anything else) that lies under the rails; over other track a bent
    // stands astride it (straddle)
    var els = M.elementsAt(x, y), over = false;
    for (var q = 0; q < els.length; q++) {
      if (!(els[q].z < elz && els[q].top > M.minZ(x, y))) continue;      // (what is buried is not in the way)
      if (els[q].t !== 'track') return;
      over = true;
    }
    if (over) { straddle(view, ctx, type, p, wx, wy, zt, x, y, d, col); return; }
    var sx = view.lx(wx, wy), y0 = view.ly(wx, wy, zt - 0.3), y1 = view.ly(wx, wy, gz), fam = type.family, c2 = col[2];
    if (def.special === 'station' && zt - gz >= 1) {
      // a raised station: a leg under the outer edge of either platform as well
      for (var side = -1; side <= 1; side += 2) {
        var px = wx + side * DX[e] * 0.42, py = wy + side * DY[e] * 0.42, pg = Math.max(M.surfaceZ(Math.min(M.W - 0.01, Math.max(0, px)), Math.min(M.H - 0.01, Math.max(0, py))), wz);
        var lx = view.lx(px, py), ly0 = view.ly(px, py, zt + 0.2), ly1 = view.ly(px, py, pg);
        ctx.fillStyle = '#9a9ca6'; ctx.fillRect(lx - 1.5, ly0, 3, ly1 - ly0);
        ctx.fillStyle = 'rgba(20,24,40,0.22)'; ctx.fillRect(lx, ly0, 1.5, ly1 - ly0);
      }
    }
    if (fam === 'wood' || type.trestle) {
      // trestle: two posts under the rails with braces
      var ox = (p.rf * DX[d] + p.rr * DX[e]) * 0.2, oy = (p.rf * DY[d] + p.rr * DY[e]) * 0.2;
      var ax = view.lx(wx - ox, wy - oy), bx = view.lx(wx + ox, wy + oy), ay = view.ly(wx - ox, wy - oy, 0) - view.ly(wx, wy, 0), by = -ay;
      ctx.beginPath();
      ctx.moveTo(ax, y0 + ay); ctx.lineTo(ax, y1 + ay);
      ctx.moveTo(bx, y0 + by); ctx.lineTo(bx, y1 + by);
      for (var yy = y0 + 10, flip = 0; yy < y1 - 4; yy += 22, flip ^= 1) {
        ctx.moveTo(ax, yy + ay); ctx.lineTo(bx, yy + by);
        ctx.moveTo(flip ? ax : bx, yy + (flip ? ay : by)); ctx.lineTo(flip ? bx : ax, Math.min(y1, yy + 22) + (flip ? by : ay));
      }
      ctx.strokeStyle = c2; ctx.lineWidth = 1.5; ctx.stroke();
      return;
    }
    var wd = fam === 'mono' || type.wide ? 4.5 : fam === 'road' || fam === 'rail' ? 5 : 3;
    ctx.fillStyle = fam === 'road' || fam === 'rail' ? '#9a9ca6' : X.shade(c2, 0.92);
    ctx.fillRect(sx - wd / 2, y0, wd, y1 - y0);
    ctx.fillStyle = 'rgba(20,24,40,0.22)';
    ctx.fillRect(sx, y0, wd / 2, y1 - y0);
  }

  // ======================================================= cuttings and tunnels
  // Track below the surface (46-track.js: T.landClass). A tile in a CUTTING is
  // drawn as a pit: the opening is the tile's own outline on the land, inside
  // it the far walls, the floor and the track. A TUNNEL tile is not drawn at
  // all (the engine hides elements below the land; the underground view shows
  // them); where track goes under, the tile outside draws the PORTAL, an arch
  // on the cliff face or on the wall of the pit, when that face looks at the
  // camera. Cars follow the same rules in the trains provider below.
  var CZ = [0, 0, 0, 0];
  var EDGE_COL = [X.PAL.earth, X.PAL.cliffRock, X.PAL.brick, X.PAL.timber];
  // Screen corners of a tile's surface: top, right, bottom, left as [x, y] pairs into `out`.
  function tileQuad(view, x, y, out) {
    var rot = view.rot, tu = M.viewTu(x, y, rot), tv = M.viewTv(x, y, rot), ax = (tu - tv) * 32, ay = (tu + tv) * 16;
    M.cornersInto(y * M.W + x, CZ);
    out[0] = ax; out[1] = ay - CZ[rot] * 8;
    out[2] = ax + 32; out[3] = ay + 16 - CZ[(rot + 1) & 3] * 8;
    out[4] = ax; out[5] = ay + 32 - CZ[(rot + 2) & 3] * 8;
    out[6] = ax - 32; out[7] = ay + 16 - CZ[(rot + 3) & 3] * 8;
    out[8] = ay;
    return out;
  }
  var TQ = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  // Add to the current path everything that can be seen of what stands in or over a pit at tile (x, y): the
  // opening and whatever is above its two camera-side edges. (What is below the land shows through the opening
  // only; what sticks out of it is seen whole.)
  function pitRegion(view, ctx, x, y) {
    var q = tileQuad(view, x, y, TQ);
    ctx.moveTo(q[6], q[7]); ctx.lineTo(q[6], q[7] - 600); ctx.lineTo(q[2], q[3] - 600); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]);
    ctx.closePath();
  }
  // The pit of a cutting, then the track in it. floor: height of the bed (zu).
  function drawCut(view, ctx, x, y, sx, sy, floor, spr, portals, type) {
    var q = tileQuad(view, x, y, TQ), ay = q[8], yf = ay - floor * 8, col = EDGE_COL[M.edge[y * M.W + x]] || EDGE_COL[0], k;
    var tx = q[0], ty = q[1], rx = q[2], ry = q[3], lx = q[6], ly = q[7];
    ctx.save();
    ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); ctx.closePath();
    ctx.fillStyle = X.shade(col, 0.5); ctx.fill();
    ctx.clip();
    // the two walls on the far side, down to the floor
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(tx, ty); ctx.lineTo(tx, yf); ctx.lineTo(lx, yf + 16); ctx.closePath();
    ctx.fillStyle = X.shade(col, 0.62); ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(rx, ry); ctx.lineTo(rx, yf + 16); ctx.lineTo(tx, yf); ctx.closePath();
    ctx.fillStyle = X.shade(col, 0.8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx, yf); ctx.lineTo(rx, yf + 16); ctx.lineTo(tx, yf + 32); ctx.lineTo(lx, yf + 16); ctx.closePath();
    ctx.fillStyle = '#857560'; ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); pitRegion(view, ctx, x, y);
    ctx.clip();
    if (portals) for (k = 0; k < portals.length; k++) G.skins.resolve('track.supports', 'portal')(view, ctx, portals[k], type);
    view.blit(ctx, spr, sx, sy);
    ctx.restore();
  }
  // Where the track of a layout goes under: found once per layout, by the tile outside (piece index * 32 + tile)
  // and by sample. {g: sample at the tile edge, x, y, z: the rails there, ix, iy, iz: unit tangent pointing into the
  // tunnel (metres), dir: map direction from the tile outside into the hill, ex, ey: the middle of the mouth on the edge}
  function portalsOf(rt) {
    if (rt.pt) return rt.pt;
    var pt = rt.pt = {}, pg = rt.pg = {}, UG = rt.UG, n = rt.n, P = rt.P, g;
    if (!UG) return pt;
    function cell(s) { var pp = P[rt.PI[s]]; return { pp: pp, n: pp.def.seg[s - pp.a] }; }
    function where(c) { var lt = c.pp.def.tiles[c.n]; return T.tileOf(c.pp, lt.f, lt.r); }
    for (g = rt.closed ? 0 : 1; g <= n - 2; g++) {
      var before = g === 0 ? n - 2 : g - 1;
      if ((UG[before] === T.TUNNEL) === (UG[g] === T.TUNNEL)) continue;
      var into = UG[g] === T.TUNNEL ? 1 : -1, out = cell(into > 0 ? before : g), inn = cell(into > 0 ? g : before), o = where(out), u = where(inn);
      var dx = u.x - o.x, dy = u.y - o.y, ix = into * rt.TX[g], iy = into * rt.TY[g], dir;
      if (!dx && !dy) continue;
      if (Math.abs(dx) + Math.abs(dy) === 1) dir = dx > 0 ? 1 : dx < 0 ? 3 : dy > 0 ? 2 : 0;
      else dir = Math.abs(ix) > Math.abs(iy) ? (ix > 0 ? 1 : 3) : (iy > 0 ? 2 : 0);
      var p = { g: g, x: rt.X[g], y: rt.Y[g], z: rt.Z[g], ix: ix, iy: iy, iz: into * rt.TZ[g], dir: dir, ex: 0, ey: 0, poly: [null, null, null, null] };
      // the mouth lies in the face of the tile edge, centred where the rails cross it
      if (dir & 1) { p.ex = o.x + (dir === 1 ? 1 : 0); p.ey = Math.max(o.y + 0.28, Math.min(o.y + 0.72, p.y)); }
      else { p.ey = o.y + (dir === 2 ? 1 : 0); p.ex = Math.max(o.x + 0.28, Math.min(o.x + 0.72, p.x)); }
      var key = out.pp.i * 32 + out.n;
      (pt[key] || (pt[key] = [])).push(p);
      pg[g] = p;
    }
    return pt;
  }
  // The arch of a mouth as [half width (tiles along the edge), height (zu over the rails)] pairs: opening, frame.
  var MOUTH = [-0.23, -0.15, -0.23, 1.9, -0.16, 2.6, -0.07, 2.95, 0.07, 2.95, 0.16, 2.6, 0.23, 1.9, 0.23, -0.15];
  var FRAME = [-0.3, -0.15, -0.3, 2.1, -0.21, 3.05, -0.09, 3.45, 0.09, 3.45, 0.21, 3.05, 0.3, 2.1, 0.3, -0.15];
  function hullOf(pts) {              // convex hull of [x, y, ...] (monotone chain) -> [x, y, ...]
    var n = pts.length >> 1, idx = [], i, out = [], k = 0, lower;
    for (i = 0; i < n; i++) idx.push(i);
    idx.sort(function (a, b) { return pts[2 * a] - pts[2 * b] || pts[2 * a + 1] - pts[2 * b + 1]; });
    function cross(o, a, b) { return (pts[2 * a] - pts[2 * o]) * (pts[2 * b + 1] - pts[2 * o + 1]) - (pts[2 * a + 1] - pts[2 * o + 1]) * (pts[2 * b] - pts[2 * o]); }
    for (i = 0; i < n; i++) { while (k >= 2 && cross(out[k - 2], out[k - 1], idx[i]) <= 0) k--; out[k++] = idx[i]; }
    for (i = n - 2, lower = k + 1; i >= 0; i--) { while (k >= lower && cross(out[k - 2], out[k - 1], idx[i]) <= 0) k--; out[k++] = idx[i]; }
    var res = [];
    for (i = 0; i < k - 1; i++) res.push(pts[2 * out[i]], pts[2 * out[i] + 1]);
    return res;
  }
  // Screen shapes of a portal for a rotation: the opening, its frame, and the region a car that is half inside may
  // show in (the opening pulled out along the track by a car's length).
  function mouthOf(view, p) {
    var rot = view.rot, m = p.poly[rot];
    if (m) return m;
    var ax = p.dir & 1 ? 0 : 1, ay = p.dir & 1 ? 1 : 0, inner = [], outer = [], k;
    for (k = 0; k < 16; k += 2) {
      var wx = p.ex + MOUTH[k] * ax, wy = p.ey + MOUTH[k] * ay;
      inner.push((I.u(wx, wy, rot) - I.v(wx, wy, rot)) * 32, (I.u(wx, wy, rot) + I.v(wx, wy, rot)) * 16 - (p.z + MOUTH[k + 1]) * 8);
      wx = p.ex + FRAME[k] * ax; wy = p.ey + FRAME[k] * ay;
      outer.push((I.u(wx, wy, rot) - I.v(wx, wy, rot)) * 32, (I.u(wx, wy, rot) + I.v(wx, wy, rot)) * 16 - (p.z + FRAME[k + 1]) * 8);
    }
    var du = I.u(p.ix, p.iy, rot), dv = I.v(p.ix, p.iy, rot), ox = -(du - dv) * 8 * 3.6, oy = -((du + dv) * 4 - p.iz * 10) * 3.6, both = inner.slice();
    for (k = 0; k < 16; k += 2) both.push(inner[k] + ox, inner[k + 1] + oy);
    m = p.poly[rot] = { inner: inner, outer: outer, hull: hullOf(both), seen: ((p.dir - rot) & 3) === 0 || ((p.dir - rot) & 3) === 3 };
    return m;
  }
  function polyPath(ctx, pts) {
    ctx.moveTo(pts[0], pts[1]);
    for (var k = 2; k < pts.length; k += 2) ctx.lineTo(pts[k], pts[k + 1]);
    ctx.closePath();
  }
  function drawPortal(view, ctx, p, type) {
    var m = mouthOf(view, p);
    if (!m.seen) return;              // the face is turned away from the camera
    var timber = type.family === 'wood' || type.trestle, frame = timber ? '#8a5f3c' : '#aaa59b';
    ctx.beginPath(); polyPath(ctx, m.outer);
    ctx.fillStyle = frame; ctx.fill();
    ctx.strokeStyle = X.shade(frame, 0.7); ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); polyPath(ctx, m.inner);
    ctx.fillStyle = '#1d1b22'; ctx.fill();
    if (!timber) {                    // the keystone
      ctx.beginPath(); ctx.moveTo(m.outer[6], m.outer[7]); ctx.lineTo(m.outer[8], m.outer[9]); ctx.lineTo(m.inner[8], m.inner[9]); ctx.lineTo(m.inner[6], m.inner[7]); ctx.closePath();
      ctx.fillStyle = X.shade(frame, 1.18); ctx.fill();
    }
  }

  // What a track element shows, worked out once for `draw` and `drawFront` of the same element.
  var E = { el: null, view: null, frame: -1, ok: false, ride: null, rt: null, pp: null, def: null, type: null, d: 0, fl: 0, col: null, sty: null, ug: 0 };
  function resolve(el, view) {
    if (E.el === el && E.view === view && E.frame === view.frame) return E.ok;
    E.el = el; E.view = view; E.frame = view.frame; E.ok = false; E.ride = null; E.rt = null; E.pp = null; E.sty = null; E.ug = 0;
    if (el.gh) {
      E.type = R.type(el.gh.type); E.def = T.piece(el.gh.p); E.d = el.gh.d; E.fl = el.gh.fl | 0; E.col = el.gh.colors || (E.type && E.type.colors);
      E.ug = el.gh.ug | 0;
    } else {
      var ride = R.get(el.id);
      if (!ride || !ride.tk) return false;
      var rt = T.rt(ride), pp = rt.byK[el.k];
      if (!pp) return false;
      E.ride = ride; E.rt = rt; E.pp = pp; E.def = pp.def; E.d = pp.d; E.fl = pp.fl; E.type = R.typeOf(ride); E.col = ride.colors;
      if (pp.ug) E.ug = pp.ug[el.n | 0] | 0;
    }
    if (!E.def || !E.type || !E.def.tiles[el.n | 0]) return false;
    if (E.def.special === 'station') {
      E.sty = stationStyle(E.type);
      E.fl |= E.pp ? stationFlags(E.ride, E.rt, E.pp) : SF_L | SF_R | SF_A | SF_B;
    }
    return (E.ok = true);
  }
  // Sprite handles per placed piece, tile and rotation: no key strings in the frame loop.
  // (sprite handles kept on the piece; a skin switch makes them stale: skinGen)
  var skinGen = 0;
  G.events.on('skinChanged', function () { skinGen++; });
  function handles(pp, col, fl) {
    var sp = pp.sp;
    if (!sp || sp.c0 !== col[0] || sp.c1 !== col[1] || sp.c2 !== col[2] || sp.fl !== fl || sp.g !== skinGen) sp = pp.sp = { c0: col[0], c1: col[1], c2: col[2], fl: fl, m: {}, f: {}, g: skinGen };
    return sp;
  }
  function frontSprite(view, type, pp, col, fl, sty) {
    var sp = handles(pp, col, fl), slots = sp.f[view.k] || (sp.f[view.k] = []);
    return slots[view.rot] || (slots[view.rot] = stationSprite(view, famOf(type), pp.def, (pp.d - view.rot) & 3, fl, col, sty, 1));
  }
  // Half of a tile-sized sprite through view.drawFootprint: a one-tile footprint that owns the left or the right column.
  var HALF = { ox: 0, oy: 0, fw: 1, fh: 1, z: 0, strips: 0 }, LEFT = 5, RIGHT = 10;
  function blitHalf(view, ctx, spr, x, y, z, bits) {
    HALF.z = z; HALF.strips = bits << (view.rot * 4);
    view.drawFootprint(ctx, spr, HALF, x, y);
  }
  function badge(ctx, sx, by) {
    ctx.beginPath(); ctx.arc(sx, by, 9, 0, 6.3);
    ctx.fillStyle = '#e0443c'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff8ea'; ctx.stroke();
    ctx.fillStyle = '#fff8ea';
    ctx.fillRect(sx - 1.5, by - 5.5, 3, 6.5); ctx.fillRect(sx - 1.5, by + 2.5, 3, 3);
  }
  RN.registerElementDrawer('track', {
    category: 'ride',
    draw: function (view, ctx, el, x, y, sx, sy) {
      E.el = null;
      if (!resolve(el, view)) return;
      var n = el.n | 0, def = E.def, type = E.type, pp = E.pp, vd = (E.d - view.rot) & 3, spr, pl = null;
      // a wide channel: its water moves (four phases of every sprite), and on a lake it has no walls
      var fam = famOf(type), chan = fam === 'channel' && def.special !== 'station', ph = chan ? Math.floor(RN.simTime / 5) & 3 : 0;
      var open = chan && !E.ug && afloat(x, y, el.z - def.tiles[n].zb + def.tiles[n].z0), sfl = open ? E.fl | AFLOAT : E.fl;
      if (open) COUNT.open++;
      if (!E.ug && !open) {
        // view option "supports": hidden (0), see-through or as drawn (86-syswin.ui.js)
        var pa = RN.partAlpha ? RN.partAlpha('support') : 1, ga = ctx.globalAlpha;
        if (pa) { ctx.globalAlpha = ga * pa; G.skins.resolve('track.supports', 'column')(view, ctx, type, def, n, x, y, el.z, E.d, E.col); ctx.globalAlpha = ga; }
      }
      if (pp) {
        var sp = handles(pp, E.col, E.fl), id = chan ? ((n * 4 + view.rot) * 4 + ph) * 2 + (open ? 1 : 0) : n * 4 + view.rot, slots = sp.m[view.k] || (sp.m[view.k] = []);
        spr = slots[id] || (slots[id] = sprite(view, fam, def, n, vd, sfl, E.col, E.sty, ph));
        if (E.rt.UG && E.ug !== T.TUNNEL) pl = portalsOf(E.rt)[pp.i * 32 + n] || null;
      } else spr = sprite(view, fam, def, n, vd, sfl, E.col, E.sty, ph);
      if (def.special === 'photo' && !E.ug) G.skins.resolve('track.supports', 'camera')(view, ctx, x, y, el.z, E.d, E.col, pp ? E.ride.id + ':' + pp.k : '', false);
      if (E.ug === T.CUT) { drawCut(view, ctx, x, y, sx, sy, el.z - def.tiles[n].zb + def.tiles[n].z0 - 0.35, spr, pl, type); return; }
      if (pl) for (var q = 0, portal = G.skins.resolve('track.supports', 'portal'); q < pl.length; q++) portal(view, ctx, pl[q], type);
      // (a hanging coaster's rail is drawn after the cars under it, in drawFront; on a piece that turns over,
      // where the cars come round above it, before them)
      if (hangFam(fam) && !E.ug && !hangBefore(def) && def.special !== 'station') return;
      view.blit(ctx, spr, sx, sy);
      if (def.special === 'fall' && !E.ug) G.skins.resolve('track.supports', 'waterfall')(view, ctx, x, y, el.z, E.d, E.col, false);
    },
    // After the trains: what stands between them and the camera.
    drawFront: function (view, ctx, el, x, y, sx, sy) {
      if (!resolve(el, view)) return;
      if (E.type.hang && !E.ug && (!hangBefore(E.def) || E.def.special === 'station')) {
        var hn = el.n | 0, hvd = (E.d - view.rot) & 3, hs;
        if (E.pp) {
          var hsp = handles(E.pp, E.col, E.fl), hid = 1000 + hn * 4 + view.rot, hsl = hsp.m[view.k] || (hsp.m[view.k] = []);
          hs = hsl[hid] || (hsl[hid] = sprite(view, famOf(E.type) + 'rail', E.def, hn, hvd, E.fl & 1, E.col, null, 0));
        } else hs = sprite(view, famOf(E.type) + 'rail', E.def, hn, hvd, E.fl & 1, E.col, null, 0);
        view.blit(ctx, hs, sx, sy);
      }
      var xfam = famOf(E.type), xd = FAMILY[xfam];
      if (xd && xd.front && !E.ug && E.def.special !== 'station') {
        // a family of another module: what it puts in front of the trains
        var fnn = el.n | 0, fvd = (E.d - view.rot) & 3, fs;
        if (E.pp) {
          var fsp = handles(E.pp, E.col, E.fl), fid = 2000 + fnn * 4 + view.rot, fsl = fsp.m[view.k] || (fsp.m[view.k] = []);
          fs = fsl[fid] || (fsl[fid] = sprite(view, xfam + '+', E.def, fnn, fvd, E.fl, E.col, null, 0));
        } else fs = sprite(view, xfam + '+', E.def, fnn, fvd, E.fl, E.col, null, 0);
        view.blit(ctx, fs, sx, sy);
      }
      if (E.def.screw && !E.ug) { G.skins.resolve('track.supports', 'screw')(view, ctx, E.def, el.n | 0, x, y, el.z, E.d, E.col, true); return; }
      if (E.def.special === 'fall' && !E.ug) { G.skins.resolve('track.supports', 'waterfall')(view, ctx, x, y, el.z, E.d, E.col, true); return; }
      if (E.def.special === 'photo' && !E.ug) { G.skins.resolve('track.supports', 'camera')(view, ctx, x, y, el.z, E.d, E.col, E.pp ? E.ride.id + ':' + E.pp.k : '', true); return; }
      if (!E.sty) return;
      var type = E.type, pp = E.pp, col = E.col, fl = E.fl, sty = E.sty, vd = (E.d - view.rot) & 3;
      if (!pp) { blitHalf(view, ctx, stationSprite(view, famOf(type), E.def, vd, fl, col, sty, 1), x, y, el.z, 15); return; }
      // Each half column of the canopy is drawn by the station tile nearest the camera in it (ARCHITECTURE 8.6):
      // this tile's half towards the far neighbour and that neighbour's half towards this tile, so a car that
      // reaches from one tile into the next is under both.
      var ride = E.ride, rt = E.rt, P = rt.P, np = P.length, ahead = DX[vd] + DY[vd] > 0;
      var hasFar = !(fl & (ahead ? SF_A : SF_B)), hasNear = !(fl & (ahead ? SF_B : SF_A));
      var farRight = (ahead ? -1 : 1) * (DX[vd] - DY[vd]) > 0, farHalf = farRight ? RIGHT : LEFT, nearHalf = farRight ? LEFT : RIGHT;
      if (hasFar) {
        var q = P[(pp.i + (ahead ? np - 1 : 1)) % np];
        blitHalf(view, ctx, frontSprite(view, type, q, col, q.fl | stationFlags(ride, rt, q), sty), q.x, q.y, el.z, nearHalf);
      }
      blitHalf(view, ctx, frontSprite(view, type, pp, col, fl, sty), x, y, el.z, hasNear ? farHalf : 15);
      if (pp.i === 0 && ride.broken && RN.time % 1000 < 650) badge(ctx, sx, sy - 58);     // blinking warning sign over the station
    },
  });
  G.pick.register('track', { click: function (t) { if (t.el && t.el.id !== undefined) RU.open(t.el.id); } });
  G.pick.register('track.car', { click: function (t) { RU.open(t.id); } });

  // =================================================================== trains
  // A car is drawn directly every frame from a short list of parts given in
  // metres along its own forward (a), right (b) and up (c) axes, so it rolls,
  // banks and turns over with the track. Parts:
  //   ['box', layer, a0, a1, b0, b1, c0, c1, colour]
  //   ['pa', layer, [a, c, ...], b0, b1, colour]            convex side profile, as wide as b0..b1
  //   ['pb', layer, [b, c, ...], a0, a1, colour, cap]       convex cross section, as long as a0..a1 (cap: colour of the ends)
  //   ['wh', layer, a, hw, c, r, out]                       a wheel on either side at b = +-hw (out: outside the body)
  //   ['tq', layer, a0, a1, b0, b1, c, colour]              a quad that only shows from above (floors, hollows)
  //   ['band', layer, a0, a1, c0, c1, hw, colour]           a band on the side that faces the camera (windows, trim)
  //   ['q', layer, [a, b, c, x 4], colour, [na, nb, nc]]    a quad that shows from the side its normal points to
  //   ['ln', layer, a0, b0, c0, a1, b1, c1, colour, width]  ['dot', layer, a, b, c, radius, colour]
  //   ['row', layer, a, [b, ...], first seat, seat height, restraint: 'l' lap bar | 'h' harness | 'k' kart | '']
  //   ['heads', layer, [a, ...], c, hw]                     riders seen through the windows of a closed car
  // colour: a number = that shade of the train colour, 'T' = the ride's third colour, or '#rrggbb'.
  // Layers are drawn 0 (chassis), 1 (body), 2 (riders and what stands around them), 3 (roofs); the other way
  // round while the car hangs upside down. Inside a layer the parts are sorted by depth for the way the car
  // faces: eight orders per variant, worked out once.
  var DK = '#3a3d4a', STEEL = '#aeb7c4', GLASS = '#2d3340', LAMP = '#ffe9a0', BRASS = '#c9a646';
  function octagon(r, c) {
    var out = [];
    for (var k = 0; k < 8; k++) { var an = (k + 0.5) * Math.PI / 4 - Math.PI / 2; out.push(Math.round(r * Math.cos(an) * 1000) / 1000, Math.round((c + r * Math.sin(an)) * 1000) / 1000); }
    return out;
  }
  function variant(list) {
    var parts = [], i, k;
    for (i = 0; i < list.length; i++) {
      var p = list[i], t = p[0], o = { t: t, L: p[1], p: p, ka: 0, kb: 0, kc: 0 };
      if (t === 'box') { o.ka = (p[2] + p[3]) / 2; o.kb = (p[4] + p[5]) / 2; o.kc = (p[6] + p[7]) / 2; }
      else if (t === 'pa' || t === 'pb') {
        var pts = p[2], n = pts.length / 2, area = 0, m0 = 0, m1 = 0;
        for (k = 0; k < n; k++) { var j = (k + 1) % n; area += pts[2 * k] * pts[2 * j + 1] - pts[2 * j] * pts[2 * k + 1]; m0 += pts[2 * k] / n; m1 += pts[2 * k + 1] / n; }
        if (area < 0) { var rev = []; for (k = n - 1; k >= 0; k--) rev.push(pts[2 * k], pts[2 * k + 1]); p[2] = rev; }     // counter-clockwise
        o.kc = m1;
        if (t === 'pa') { o.ka = m0; o.kb = (p[3] + p[4]) / 2; } else { o.kb = m0; o.ka = (p[3] + p[4]) / 2; }
      } else if (t === 'wh') {
        o.ka = p[2]; o.kc = p[4]; o.L = 0; o.far = 1;
        if (p[6]) parts.push({ t: 'wh', L: 3, p: p, ka: p[2], kb: 0, kc: p[4], far: 0 });       // the wheel on the camera side, over the body
      } else if (t === 'tq') { o.ka = (p[2] + p[3]) / 2; o.kb = (p[4] + p[5]) / 2; o.kc = p[6]; }
      else if (t === 'band') { o.ka = (p[2] + p[3]) / 2; o.kc = (p[4] + p[5]) / 2 + 2; }
      else if (t === 'q') { var q = p[2]; o.ka = (q[0] + q[3] + q[6] + q[9]) / 4; o.kb = (q[1] + q[4] + q[7] + q[10]) / 4; o.kc = (q[2] + q[5] + q[8] + q[11]) / 4; }
      else if (t === 'ln') { o.ka = (p[2] + p[5]) / 2; o.kb = (p[3] + p[6]) / 2; o.kc = (p[4] + p[7]) / 2; }
      else if (t === 'dot') { o.ka = p[2]; o.kb = p[3]; o.kc = p[4]; }
      else if (t === 'row') { o.ka = p[2]; o.kc = p[5] + 0.5; }
      else if (t === 'heads') { o.kc = p[3] + 3; }
      else if (t === 'disc') { o.kc = p[4]; }
      parts.push(o);
    }
    var ord = [];
    for (var s = 0; s < 8; s++) {
      var st = s & 1 ? 1 : -1, sr = s & 2 ? 1 : -1, su = s & 4 ? 1 : -1, idx = [], keys = [];
      for (i = 0; i < parts.length; i++) { idx.push(i); keys.push(parts[i].L * 100 * su + parts[i].ka * st + parts[i].kb * sr * 0.8 + parts[i].kc * su * 0.6); }
      idx.sort(function (x, y) { return keys[x] - keys[y] || x - y; });
      ord.push(idx);
    }
    // where the riders sit, by seat number (the zoomed-out picture)
    var seatPos = [];
    for (i = 0; i < list.length; i++) if (list[i][0] === 'row') for (k = 0; k < list[i][3].length; k++) seatPos[list[i][4] + k] = [list[i][2], list[i][3][k], list[i][5]];
    return { parts: parts, ord: ord, seatPos: seatPos };
  }
  function seatRows(sz, bar, rows) {
    // rows: [a, first seat, back height (0: none)] for pairs of seats side by side
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var a = rows[i][0];
      if (rows[i][2]) out.push(['box', 2, a - 0.42, a - 0.28, -0.52, 0.52, sz + 0.05, sz + rows[i][2], 0.68]);
      out.push(['row', 2, a, [-0.28, 0.28], rows[i][1], sz, bar]);
    }
    return out;
  }
  function coasterCar(bar, pocket) {
    var tub = pocket ? [-0.9, 0.2, 0.86, 0.2, 0.98, 0.44, 0.6, 0.66, -0.9, 0.66] : [-1.02, 0.2, 0.98, 0.2, 1.06, 0.42, 0.74, 0.64, -1.02, 0.64];
    var mid = [['box', 0, -0.85, 0.85, -0.36, 0.36, 0.04, 0.2, DK], ['wh', 0, -0.6, 0.5, 0.13, 0.17], ['wh', 0, 0.6, 0.5, 0.13, 0.17],
      ['pa', 1, tub, -0.6, 0.6, 1], ['band', 1, tub[0] + 0.06, tub[2] - 0.1, 0.3, 0.38, 0.605, 'T']]
      .concat(seatRows(0.52, bar, pocket ? [[-0.12, 0, 0.58]] : [[0.38, 0, 0.56], [-0.5, 2, 0.56]]));
    var nose = pocket ? [['pa', 1, [0.9, 0.2, 1.3, 0.22, 1.3, 0.34, 0.92, 0.6], -0.46, 0.46, 0.86]]
      : [['pa', 1, [1, 0.2, 1.58, 0.21, 1.6, 0.32, 1.02, 0.62], -0.46, 0.46, 0.86], ['dot', 2, 1.6, 0, 0.3, 1.5, LAMP]];
    return { seats: pocket ? 2 : 4, arms: 1, lod: [-1, 1, -0.6, 0.6, 0.1, 0.65], mid: variant(mid), first: variant(mid.concat(nose)) };
  }
  var BUILTIN_SHAPES = {
    coaster: coasterCar('l', 0), pocket: coasterCar('l', 1), looper: coasterCar('h', 0),
    woodie: (function () {
      var mid = [['box', 0, -0.95, 0.95, -0.4, 0.4, 0.04, 0.22, DK], ['wh', 0, -0.68, 0.52, 0.14, 0.18], ['wh', 0, 0.68, 0.52, 0.14, 0.18],
        ['box', 1, -1.08, 1.08, -0.64, 0.64, 0.22, 0.72, 1], ['band', 1, -1.08, 1.08, 0.44, 0.54, 0.645, 'T']]
        .concat(seatRows(0.55, 'l', [[0.42, 0, 0.68], [-0.5, 2, 0.68]]));
      var prow = [['pa', 1, [1.08, 0.22, 1.5, 0.3, 1.42, 0.74, 1.08, 0.78], -0.52, 0.52, 0.84], ['dot', 2, 1.47, 0, 0.56, 1.7, LAMP]];
      return { seats: 4, arms: 1, lod: [-1.08, 1.08, -0.64, 0.64, 0.1, 0.72], mid: variant(mid), first: variant(mid.concat(prow)) };
    })(),
    mine: (function () {
      var mid = [['box', 0, -0.82, 0.82, -0.3, 0.3, 0.05, 0.26, DK], ['wh', 0, -0.5, 0.48, 0.16, 0.2], ['wh', 0, 0.5, 0.48, 0.16, 0.2],
        ['pb', 1, [-0.44, 0.26, 0.44, 0.26, 0.62, 0.88, -0.62, 0.88], -0.84, 0.84, 1], ['tq', 2, -0.74, 0.74, -0.5, 0.5, 0.88, 0.55],
        ['band', 1, -0.84, 0.84, 0.74, 0.84, 0.6, DK], ['row', 2, 0, [-0.25, 0.25], 0, 0.52, 'l']];
      var front = [['pa', 1, [0.84, 0.24, 1.22, 0.24, 0.84, 0.66], -0.42, 0.42, DK], ['dot', 2, 0.9, 0, 1.02, 1.8, LAMP]];
      return { seats: 2, arms: 1, lod: [-0.84, 0.84, -0.6, 0.6, 0.1, 0.85], mid: variant(mid), first: variant(mid.concat(front)) };
    })(),
    log: (function () {
      var solo = [['pb', 1, [-0.42, 0, 0.42, 0, 0.6, 0.22, 0.6, 0.5, -0.6, 0.5, -0.6, 0.22], -1.45, 1.3, 1, 1.3],
        ['pa', 1, [1.3, 0, 1.78, 0.3, 1.78, 0.5, 1.3, 0.5], -0.42, 0.42, 0.9], ['tq', 2, -1.28, 1.22, -0.42, 0.42, 0.5, 0.5],
        ['row', 2, 0.9, [0], 0, 0.28, ''], ['row', 2, 0.3, [0], 1, 0.28, ''], ['row', 2, -0.3, [0], 2, 0.28, ''], ['row', 2, -0.9, [0], 3, 0.28, '']];
      return { seats: 4, arms: 1, boat: 1, lod: [-1.45, 1.7, -0.6, 0.6, 0, 0.5], mid: variant(solo), first: variant(solo) };
    })(),
    loco: (function () {
      var coach = [['box', 0, -1.3, 1.3, -0.44, 0.44, 0.08, 0.3, DK], ['wh', 0, -0.85, 0.56, 0.2, 0.22, 1], ['wh', 0, 0.85, 0.56, 0.2, 0.22, 1],
        ['box', 1, -1.38, 1.38, -0.62, 0.62, 0.3, 0.86, 1], ['band', 1, -1.38, 1.38, 0.68, 0.78, 0.625, 'T'], ['tq', 2, -1.28, 1.28, -0.52, 0.52, 0.86, 0.55]]
        .concat(seatRows(0.6, '', [[0.72, 0, 0.6], [-0.5, 2, 0.6]]));
      var engine = [['box', 0, -1.3, 1.25, -0.44, 0.44, 0.08, 0.34, DK], ['wh', 0, -0.85, 0.56, 0.24, 0.26, 1], ['wh', 0, 0, 0.56, 0.24, 0.26, 1], ['wh', 0, 0.82, 0.56, 0.24, 0.26, 1],
        ['pa', 1, [1.25, 0.08, 1.62, 0.08, 1.25, 0.52], -0.46, 0.46, DK],
        ['pb', 1, octagon(0.44, 0.8), -0.25, 1.15, 1, DK], ['box', 1, -1.3, -0.25, -0.6, 0.6, 0.34, 1.02, 1],
        ['band', 1, -1.3, -0.25, 0.86, 0.96, 0.605, 'T'], ['tq', 2, -1.22, -0.33, -0.52, 0.52, 1.02, 0.55],
        ['row', 2, -0.78, [-0.26, 0.26], 0, 0.7, ''],
        ['box', 2, 0.72, 0.94, -0.12, 0.12, 1.2, 1.86, DK], ['box', 2, 0.2, 0.46, -0.14, 0.14, 1.2, 1.42, 'T'], ['dot', 2, 1.17, 0, 1, 1.8, LAMP],
        ['ln', 2, -1.26, -0.56, 1.02, -1.26, -0.56, 1.6, DK, 1.2], ['ln', 2, -1.26, 0.56, 1.02, -1.26, 0.56, 1.6, DK, 1.2],
        ['ln', 2, -0.3, -0.56, 1.02, -0.3, -0.56, 1.6, DK, 1.2], ['ln', 2, -0.3, 0.56, 1.02, -0.3, 0.56, 1.6, DK, 1.2],
        ['box', 3, -1.4, -0.14, -0.66, 0.66, 1.6, 1.7, DK]];
      return { seats: 4, smoke: [0.83, 1.9], lod: [-1.38, 1.38, -0.62, 0.62, 0.1, 0.9], mid: variant(coach), first: variant(engine) };
    })(),
    mono: (function () {
      var hull = [-0.5, -0.42, 0.5, -0.42, 0.64, 0.15, 0.64, 0.95, 0.46, 1.3, -0.46, 1.3, -0.64, 0.95, -0.64, 0.15];
      var mid = [['pb', 1, hull, -1.62, 1.62, 1, 0.82], ['band', 1, -1.42, 1.42, 0.46, 1.04, 0.645, GLASS], ['band', 1, -1.62, 1.62, 0.2, 0.32, 0.645, 'T'],
        ['heads', 1, [1, 0, -1], 0.46, 0.645]];
      var nose = [['pa', 1, [1.62, -0.42, 2.06, -0.3, 2.06, 0.32, 1.62, 1.3], -0.5, 0.5, 0.92], ['q', 2, [1.94, -0.42, 0.52, 1.94, 0.42, 0.52, 1.7, 0.42, 1.16, 1.7, -0.42, 1.16], GLASS, [0.9, 0, 0.44]]];
      var tail = [['pa', 1, [-1.62, -0.42, -1.62, 1.3, -2.06, 0.32, -2.06, -0.3], -0.5, 0.5, 0.92], ['q', 2, [-1.94, -0.42, 0.52, -1.94, 0.42, 0.52, -1.7, 0.42, 1.16, -1.7, -0.42, 1.16], GLASS, [-0.9, 0, 0.44]]];
      return { seats: 6, lod: [-1.62, 1.62, -0.64, 0.64, -0.4, 1.3], mid: variant(mid), first: variant(mid.concat(nose)), last: variant(mid.concat(tail)) };
    })(),
    kart: (function () {
      var solo = [['wh', 0, -0.6, 0.56, 0.2, 0.2, 1], ['wh', 0, 0.64, 0.52, 0.18, 0.18, 1],
        ['pa', 1, [-0.86, 0.12, 0.98, 0.12, 0.98, 0.24, 0.25, 0.42, -0.86, 0.42], -0.34, 0.34, 1],
        ['box', 1, -0.5, 0.3, -0.56, -0.34, 0.12, 0.3, 0.76], ['box', 1, -0.5, 0.3, 0.34, 0.56, 0.12, 0.3, 0.76],
        ['box', 1, 0.9, 1.04, -0.56, 0.56, 0.08, 0.16, DK],
        ['box', 2, -0.62, -0.5, -0.24, 0.24, 0.42, 0.82, DK], ['row', 2, -0.2, [0], 0, 0.3, 'k'],
        ['box', 2, -0.98, -0.86, -0.5, 0.5, 0.52, 0.6, DK]];
      return { seats: 1, lod: [-0.86, 0.98, -0.5, 0.5, 0.1, 0.4], mid: variant(solo), first: variant(solo) };
    })(),
    auto: (function () {
      var solo = [['wh', 0, -0.68, 0.6, 0.3, 0.3, 1], ['wh', 0, 0.7, 0.6, 0.3, 0.3, 1], ['box', 0, -1.08, 1.08, -0.42, 0.42, 0.22, 0.36, DK],
        ['box', 1, -0.95, 0.28, -0.56, 0.56, 0.36, 0.82, 1], ['box', 1, 0.28, 0.98, -0.4, 0.4, 0.36, 0.8, 0.9], ['box', 1, 0.98, 1.06, -0.36, 0.36, 0.3, 0.84, BRASS],
        ['box', 1, 0.36, 1.04, -0.68, -0.5, 0.58, 0.64, DK], ['box', 1, 0.36, 1.04, 0.5, 0.68, 0.58, 0.64, DK],
        ['box', 1, -1.02, -0.34, -0.68, -0.56, 0.58, 0.64, DK], ['box', 1, -1.02, -0.34, 0.56, 0.68, 0.58, 0.64, DK],
        ['dot', 2, 1.02, -0.3, 0.74, 1.6, LAMP], ['dot', 2, 1.02, 0.3, 0.74, 1.6, LAMP],
        ['tq', 2, -0.86, 0.2, -0.46, 0.46, 0.82, 0.5], ['box', 2, -0.9, -0.74, -0.5, 0.5, 0.7, 1.16, 'T'], ['row', 2, -0.32, [-0.25, 0.25], 0, 0.56, ''],
        ['box', 2, -1.14, -0.92, -0.54, 0.54, 0.82, 1.02, DK],
        ['ln', 2, 0.28, -0.5, 0.82, 0.28, -0.5, 1.32, DK, 1.2], ['ln', 2, 0.28, 0.5, 0.82, 0.28, 0.5, 1.32, DK, 1.2], ['ln', 2, 0.28, -0.5, 1.32, 0.28, 0.5, 1.32, DK, 1.2]];
      return { seats: 2, lod: [-1, 1, -0.56, 0.56, 0.15, 0.8], mid: variant(solo), first: variant(solo) };
    })(),
  };
  // The single car of the hop coaster: a short, high-sided tub on a wide chassis, a bumper bar all round,
  // two lamps, two rows of two under lap bars.
  BUILTIN_SHAPES.hopper = (function () {
    var tub = [-0.96, 0.24, 0.72, 0.24, 1.04, 0.5, 0.84, 0.84, -0.96, 0.84];
    var solo = [['box', 0, -0.9, 0.9, -0.5, 0.5, 0.04, 0.24, DK], ['wh', 0, -0.62, 0.6, 0.15, 0.19], ['wh', 0, 0.62, 0.6, 0.15, 0.19],
      ['pa', 1, tub, -0.6, 0.6, 1], ['band', 1, -0.9, 0.84, 0.56, 0.68, 0.605, 'T'],
      ['box', 1, 1.02, 1.18, -0.66, 0.66, 0.26, 0.42, DK], ['box', 1, -1.14, -0.96, -0.66, 0.66, 0.26, 0.42, DK],
      ['box', 1, -0.96, 1.02, -0.68, -0.6, 0.28, 0.4, DK], ['box', 1, -0.96, 1.02, 0.6, 0.68, 0.28, 0.4, DK],
      ['dot', 2, 1.0, -0.34, 0.6, 1.5, LAMP], ['dot', 2, 1.0, 0.34, 0.6, 1.5, LAMP]]
      .concat(seatRows(0.54, 'l', [[0.34, 0, 0.62], [-0.5, 2, 0.62]]));
    return { seats: 4, arms: 1, lod: [-1.1, 1.15, -0.66, 0.66, 0.1, 0.84], mid: variant(solo), first: variant(solo) };
  })();
  // The raft: a round tube with a floor, six seats in a ring. `spin`: it turns about its middle as it goes.
  BUILTIN_SHAPES.raft = (function () {
    var solo = [['disc', 1, 1.0, 0.02, 0.5, 1, 0.66, 0.58], ['dot', 2, 0, 0, 0.62, 1.6, STEEL],
      ['row', 2, 0.48, [-0.3, 0.3], 0, 0.3, ''], ['row', 2, 0, [-0.6, 0.6], 2, 0.3, ''], ['row', 2, -0.48, [-0.3, 0.3], 4, 0.3, '']];
    return { seats: 6, arms: 1, boat: 1, spin: 1, wall: CHAN_WALL, lod: [-0.9, 0.9, -0.9, 0.9, 0, 0.5], mid: variant(solo), first: variant(solo) };
  })();
  Object.keys(BUILTIN_SHAPES).forEach(function (id) { T.ui.defineShape(id, BUILTIN_SHAPES[id]); });
  // For shapes defined in other files (49-tracktypes-more.ui.js): a variant from a list of parts, rows of seats,
  // and the shared colours.
  T.ui.variant = variant;
  T.ui.seatRows = seatRows;
  T.ui.CAR = { DK: DK, STEEL: STEEL, GLASS: GLASS, LAMP: LAMP, BRASS: BRASS };
  var KART = ['#e8483f', '#3f7fe0', '#f6c93a', '#3fae5a', '#9a55d4', '#f28a2e', '#27b3a7', '#ef6aa8'];
  // The car's axes on screen (px per metre) and towards the camera, set per car.
  var B = { tsx: 0, tsy: 0, rsx: 0, rsy: 0, usx: 0, usy: 0, lx: 0, ly: 0, st: 1, sr: 1, su: 1, ft: 1, fr: 1, fu: 1,
    tu: 0, tv: 0, tz: 0, uu: 0, uv: 0, uz: 0, ru: 0, rv: 0, rz: 0, vt: 0, vr: 0, vu: 0, color: '', trim: '' };
  function setBasis(rot, lx, ly, d) {
    var tx = d.tx, ty = d.ty, tz = d.tz, ux = d.ux, uy = d.uy, uz = d.uz;
    var rx = uy * tz - uz * ty, ry = uz * tx - ux * tz, rz = ux * ty - uy * tx;
    var tu = I.u(tx, ty, rot), tv = I.v(tx, ty, rot), uu = I.u(ux, uy, rot), uv = I.v(ux, uy, rot), ru = I.u(rx, ry, rot), rv = I.v(rx, ry, rot);
    B.lx = lx; B.ly = ly;
    B.tu = tu; B.tv = tv; B.tz = tz; B.uu = uu; B.uv = uv; B.uz = uz; B.ru = ru; B.rv = rv; B.rz = rz;
    B.tsx = (tu - tv) * 8; B.tsy = (tu + tv) * 4 - tz * 10;
    B.usx = (uu - uv) * 8; B.usy = (uu + uv) * 4 - uz * 10;
    B.rsx = (ru - rv) * 8; B.rsy = (ru + rv) * 4 - rz * 10;
    // how far each axis points at the camera: which face of a pair shows, and its light
    B.vt = (tu + tv) * 0.615 + tz * 0.492; B.vu = (uu + uv) * 0.615 + uz * 0.492; B.vr = (ru + rv) * 0.615 + rz * 0.492;
    B.st = B.vt > 0 ? 1 : -1; B.su = B.vu > 0 ? 1 : -1; B.sr = B.vr > 0 ? 1 : -1;
    B.ft = X.light(tu * B.st, tv * B.st, tz * B.st); B.fu = X.light(uu * B.su, uv * B.su, uz * B.su); B.fr = X.light(ru * B.sr, rv * B.sr, rz * B.sr);
    B.color = d.color; B.trim = d.trim || d.color;
  }
  function tint(col, f) {
    if (typeof col === 'number') return X.shade(B.color, col * f);
    return X.shade(col === 'T' ? B.trim : col, f);
  }
  function cquad(ctx, a0, b0, c0, a1, b1, c1, a2, b2, c2, a3, b3, c3, color) {
    ctx.beginPath();
    ctx.moveTo(B.lx + a0 * B.tsx + b0 * B.rsx + c0 * B.usx, B.ly + a0 * B.tsy + b0 * B.rsy + c0 * B.usy);
    ctx.lineTo(B.lx + a1 * B.tsx + b1 * B.rsx + c1 * B.usx, B.ly + a1 * B.tsy + b1 * B.rsy + c1 * B.usy);
    ctx.lineTo(B.lx + a2 * B.tsx + b2 * B.rsx + c2 * B.usx, B.ly + a2 * B.tsy + b2 * B.rsy + c2 * B.usy);
    ctx.lineTo(B.lx + a3 * B.tsx + b3 * B.rsx + c3 * B.usx, B.ly + a3 * B.tsy + b3 * B.rsy + c3 * B.usy);
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
  }
  function cseg(ctx, a0, b0, c0, a1, b1, c1, color, w) {
    ctx.beginPath();
    ctx.moveTo(B.lx + a0 * B.tsx + b0 * B.rsx + c0 * B.usx, B.ly + a0 * B.tsy + b0 * B.rsy + c0 * B.usy);
    ctx.lineTo(B.lx + a1 * B.tsx + b1 * B.rsx + c1 * B.usx, B.ly + a1 * B.tsy + b1 * B.rsy + c1 * B.usy);
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
  }
  function cbox(ctx, a0, a1, b0, b1, c0, c1, col) {
    var a = B.st > 0 ? a1 : a0, b = B.sr > 0 ? b1 : b0, c = B.su > 0 ? c1 : c0;
    cquad(ctx, a0, b0, c, a1, b0, c, a1, b1, c, a0, b1, c, tint(col, B.fu));
    cquad(ctx, a0, b, c0, a1, b, c0, a1, b, c1, a0, b, c1, tint(col, B.fr));
    cquad(ctx, a, b0, c0, a, b1, c0, a, b1, c1, a, b0, c1, tint(col, B.ft));
  }
  // A convex profile pulled out along the third axis: along = 1: points are (a, c), the solid spans b0..b1;
  // along = 0: points are (b, c), it spans a0..a1.
  function prism(ctx, pts, e0, e1, col, cap, along) {
    var n = pts.length >> 1, k, j, px = B.lx, py = B.ly;
    var mx = along ? B.tsx : B.rsx, my = along ? B.tsy : B.rsy, ex = along ? B.rsx : B.tsx, ey = along ? B.rsy : B.tsy;
    var vm = along ? B.vt : B.vr, mu = along ? B.tu : B.ru, mv = along ? B.tv : B.rv, mz = along ? B.tz : B.rz;
    for (k = 0; k < n; k++) {
      j = (k + 1) % n;
      var m0 = pts[2 * k], c0 = pts[2 * k + 1], m1 = pts[2 * j], c1 = pts[2 * j + 1], dm = m1 - m0, dc = c1 - c0;
      if (dc * vm - dm * B.vu <= 0) continue;                 // this side faces away
      var len = Math.sqrt(dm * dm + dc * dc) || 1, f = X.light((dc * mu - dm * B.uu) / len, (dc * mv - dm * B.uv) / len, (dc * mz - dm * B.uz) / len);
      ctx.beginPath();
      ctx.moveTo(px + m0 * mx + e0 * ex + c0 * B.usx, py + m0 * my + e0 * ey + c0 * B.usy);
      ctx.lineTo(px + m1 * mx + e0 * ex + c1 * B.usx, py + m1 * my + e0 * ey + c1 * B.usy);
      ctx.lineTo(px + m1 * mx + e1 * ex + c1 * B.usx, py + m1 * my + e1 * ey + c1 * B.usy);
      ctx.lineTo(px + m0 * mx + e1 * ex + c0 * B.usx, py + m0 * my + e1 * ey + c0 * B.usy);
      ctx.closePath();
      ctx.fillStyle = tint(col, f); ctx.fill();
    }
    var e = (along ? B.sr : B.st) > 0 ? e1 : e0;
    ctx.beginPath();
    for (k = 0; k < n; k++) {
      var x = px + pts[2 * k] * mx + e * ex + pts[2 * k + 1] * B.usx, y = py + pts[2 * k] * my + e * ey + pts[2 * k + 1] * B.usy;
      if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = tint(cap === undefined ? col : cap, along ? B.fr : B.ft); ctx.fill();
  }
  function wheel(ctx, a, b, c, r) {
    ctx.beginPath();
    for (var k = 0; k < 8; k++) {
      var ca = a + r * WC[k], cc = c + r * WS[k], x = B.lx + ca * B.tsx + b * B.rsx + cc * B.usx, y = B.ly + ca * B.tsy + b * B.rsy + cc * B.usy;
      if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#2a2c36'; ctx.fill();
    if (r > 0.21) {
      ctx.beginPath(); ctx.arc(B.lx + a * B.tsx + b * B.rsx + c * B.usx, B.ly + a * B.tsy + b * B.rsy + c * B.usy, 1.1, 0, 6.3);
      ctx.fillStyle = STEEL; ctx.fill();
    }
  }
  // A round tube lying flat: radius r from height c0 to c1, its top a ring round a floor of radius r * inner.
  var DN = 16, DC = [], DS = [];
  for (var dk = 0; dk < DN; dk++) { DC.push(Math.cos(dk * 2 * Math.PI / DN)); DS.push(Math.sin(dk * 2 * Math.PI / DN)); }
  function disc(ctx, r, c0, c1, col, floor, inner) {
    var k, j, x, y;
    function px(a, b, c) { return B.lx + a * B.tsx + b * B.rsx + c * B.usx; }
    function py(a, b, c) { return B.ly + a * B.tsy + b * B.rsy + c * B.usy; }
    // the foam it floats in
    ctx.beginPath();
    for (k = 0; k < DN; k++) { x = px(DC[k] * (r + 0.14), DS[k] * (r + 0.14), c0); y = py(DC[k] * (r + 0.14), DS[k] * (r + 0.14), c0); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
    for (k = 0; k < DN; k++) {
      j = (k + 1) % DN;
      var na = (DC[k] + DC[j]) / 2, nb = (DS[k] + DS[j]) / 2;
      if (na * B.vt + nb * B.vr <= 0) continue;                // this side faces away
      ctx.beginPath();
      ctx.moveTo(px(DC[k] * r, DS[k] * r, c0), py(DC[k] * r, DS[k] * r, c0)); ctx.lineTo(px(DC[j] * r, DS[j] * r, c0), py(DC[j] * r, DS[j] * r, c0));
      ctx.lineTo(px(DC[j] * r, DS[j] * r, c1), py(DC[j] * r, DS[j] * r, c1)); ctx.lineTo(px(DC[k] * r, DS[k] * r, c1), py(DC[k] * r, DS[k] * r, c1));
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle = tint(col, X.light(na * B.tu + nb * B.ru, na * B.tv + nb * B.rv, na * B.tz + nb * B.rz)); ctx.lineWidth = 0.5;
      ctx.fill(); ctx.stroke();
    }
    if (B.su <= 0) return;
    ctx.beginPath();
    for (k = 0; k < DN; k++) { x = px(DC[k] * r, DS[k] * r, c1); y = py(DC[k] * r, DS[k] * r, c1); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fillStyle = tint(col, B.fu); ctx.fill();
    ctx.beginPath();
    for (k = 0; k < DN; k++) { x = px(DC[k] * r * inner, DS[k] * r * inner, c1 - 0.12); y = py(DC[k] * r * inner, DS[k] * r * inner, c1 - 0.12); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fillStyle = tint(floor, B.fu); ctx.fill();
  }
  var WC = [], WS = [];
  for (var wk = 0; wk < 8; wk++) { WC.push(Math.cos(wk * Math.PI / 4)); WS.push(Math.sin(wk * Math.PI / 4)); }
  // One rider: the guest's own shirt, skin and hair or hat; arms in the air on a drop. kind 's': he stands,
  // his legs below him to the floor of the car; 'v': he sits in a seat that hangs free, legs dangling.
  var LEGS = '#3b3f52';
  function rider(ctx, d, id, a, b, sz, kind) {
    var x0 = B.lx + a * B.tsx + b * B.rsx, y0 = B.ly + a * B.tsy + b * B.rsy, c1 = sz + 0.55;
    if (kind === 's') { cseg(ctx, a, b - 0.08, sz - 0.72, a, b - 0.08, sz + 0.04, LEGS, 1.7); cseg(ctx, a, b + 0.08, sz - 0.72, a, b + 0.08, sz + 0.04, LEGS, 1.7); }
    else if (kind === 'v') { cseg(ctx, a + 0.02, b - 0.09, sz + 0.02, a + 0.2, b - 0.09, sz - 0.6, LEGS, 1.7); cseg(ctx, a + 0.02, b + 0.09, sz + 0.02, a + 0.2, b + 0.09, sz - 0.6, LEGS, 1.7); }
    ctx.beginPath();
    ctx.moveTo(x0 + sz * B.usx, y0 + sz * B.usy); ctx.lineTo(x0 + c1 * B.usx, y0 + c1 * B.usy);
    ctx.strokeStyle = R.gfx.shirt(id); ctx.lineWidth = 4.2; ctx.stroke();
    var hd = R.gfx.head(id), skin = hd[0], top = hd[1], hx = x0 + (c1 + 0.22) * B.usx, hy = y0 + (c1 + 0.22) * B.usy;
    if (d.down && (G.util.hash(id | 0, 5, 3) & 3)) {
      cseg(ctx, a, b - 0.17, sz + 0.48, a + 0.06, b - 0.3, sz + 1, skin, 1.3);
      cseg(ctx, a, b + 0.17, sz + 0.48, a + 0.06, b + 0.3, sz + 1, skin, 1.3);
    }
    ctx.beginPath(); ctx.arc(hx, hy, 2.5, 0, 6.3);
    ctx.fillStyle = kind === 'k' ? B.color : skin; ctx.fill();
    if (kind === 'k') {            // a helmet in the kart's colour with a dark visor on the side he looks to
      ctx.beginPath(); ctx.arc(hx + 0.12 * B.tsx, hy + 0.12 * B.tsy, 1.3, 0, 6.3);
      ctx.fillStyle = GLASS; ctx.fill();
      return;
    }
    ctx.beginPath(); ctx.arc(hx + 0.12 * B.usx, hy + 0.12 * B.usy, 2.5, Math.PI, 6.3);
    ctx.fillStyle = top; ctx.fill();
  }
  function row(ctx, d, p) {
    var a = p[2], bs = p[3], k0 = p[4], sz = p[5], bar = p[6], n = bs.length, any = false, k, i;
    var behind = B.st < 0;           // the car shows its back: what is in front of a rider is drawn before him
    for (k = 0; k < n; k++) if (d.ids[d.i0 + k0 + k] !== undefined && k0 + k < d.seats) any = true;
    if (bar === 'l' && behind) cseg(ctx, a + 0.3, bs[0] - 0.24, sz + 0.42, a + 0.3, bs[n - 1] + 0.24, sz + 0.42, STEEL, 1.3);
    if (bar === 'k' && behind) cseg(ctx, a + 0.42, -0.14, sz + 0.3, a + 0.42, 0.14, sz + 0.3, DK, 1.3);
    for (i = 0; i < n; i++) {
      k = B.sr > 0 ? i : n - 1 - i;        // the far seat first
      var id = d.ids[d.i0 + k0 + k], b = bs[k];
      var hn = bar === 'h' || bar === 's' || bar === 'v';      // (standing and hanging riders wear the shoulder harness too)
      if (hn && behind && any) harness(ctx, a, b, sz);
      if (id !== undefined && k0 + k < d.seats) rider(ctx, d, id, a, b, sz, bar);
      if (hn && !behind) harness(ctx, a, b, sz);
    }
    if (bar === 'l' && !behind) cseg(ctx, a + 0.3, bs[0] - 0.24, sz + 0.42, a + 0.3, bs[n - 1] + 0.24, sz + 0.42, STEEL, 1.3);
    if (bar === 'k' && !behind) cseg(ctx, a + 0.42, -0.14, sz + 0.3, a + 0.42, 0.14, sz + 0.3, DK, 1.3);
  }
  function harness(ctx, a, b, sz) {
    for (var s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      var bb = b + s * 0.16;
      ctx.moveTo(B.lx + (a - 0.12) * B.tsx + bb * B.rsx + (sz + 0.7) * B.usx, B.ly + (a - 0.12) * B.tsy + bb * B.rsy + (sz + 0.7) * B.usy);
      ctx.lineTo(B.lx + (a + 0.2) * B.tsx + bb * B.rsx + (sz + 0.62) * B.usx, B.ly + (a + 0.2) * B.tsy + bb * B.rsy + (sz + 0.62) * B.usy);
      ctx.lineTo(B.lx + (a + 0.24) * B.tsx + bb * B.rsx + (sz + 0.18) * B.usx, B.ly + (a + 0.24) * B.tsy + bb * B.rsy + (sz + 0.18) * B.usy);
      ctx.strokeStyle = '#2d303a'; ctx.lineWidth = 1.4; ctx.stroke();
    }
  }
  function lodRiders(ctx, d, sp) {
    for (var k = 0; k < sp.length && k < d.seats; k++) {
      var id = d.ids[d.i0 + k];
      if (id !== undefined) cseg(ctx, sp[k][0], sp[k][1], sp[k][2], sp[k][0], sp[k][1], sp[k][2] + 0.55, R.gfx.shirt(id), 4.2);
    }
  }
  // A car, through its clip when it is in a cutting or half inside a tunnel (see the provider).
  function drawCar(view, ctx, lx, ly, d) {
    var clip = d.clip;
    if (!clip) { carBody(view, ctx, lx, ly, d); return; }
    ctx.save();
    ctx.beginPath();
    if (clip.hull) polyPath(ctx, clip.hull);
    else for (var k = 0; k < clip.n; k += 2) pitRegion(view, ctx, clip.t[k], clip.t[k + 1]);
    ctx.clip();
    try { carBody(view, ctx, lx, ly, d); } finally { ctx.restore(); }
  }
  function carBody(view, ctx, lx, ly, d) {
    if (d.shape.draw) { d.shape.draw(view, ctx, lx, ly, d); return; }
    setBasis(view.rot, lx, ly, d);
    var sh = d.shape, k, p;
    ctx.lineCap = 'butt';
    if (d.lod) {              // zoomed out: one box and the riders' shirts
      var lb = sh.lod, sp = sh.mid.seatPos;
      if (B.su < 0) lodRiders(ctx, d, sp);
      cbox(ctx, lb[0], lb[1], lb[2], lb[3], lb[4], lb[5], 1);
      if (B.su > 0) lodRiders(ctx, d, sp);
      return;
    }
    var v = d.first && sh.first ? sh.first : d.last && sh.last ? sh.last : sh.mid, parts = v.parts;
    var ord = v.ord[(B.st > 0 ? 1 : 0) | (B.sr > 0 ? 2 : 0) | (B.su > 0 ? 4 : 0)];
    if (d.wake > 0) wake(ctx, d);
    for (k = 0; k < ord.length; k++) {
      var o = parts[ord[k]];
      p = o.p;
      switch (o.t) {
        case 'box': cbox(ctx, p[2], p[3], p[4], p[5], p[6], p[7], p[8]); break;
        case 'pa': prism(ctx, p[2], p[3], p[4], p[5], p[6], 1); break;
        case 'pb': prism(ctx, p[2], p[3], p[4], p[5], p[6], 0); break;
        case 'wh':
          if (o.far) { wheel(ctx, p[2], -B.sr * p[3], p[4], p[5]); if (!p[6]) wheel(ctx, p[2], B.sr * p[3], p[4], p[5]); }
          else wheel(ctx, p[2], B.sr * p[3], p[4], p[5]);
          break;
        case 'tq': if (B.su > 0) cquad(ctx, p[2], p[4], p[6], p[3], p[4], p[6], p[3], p[5], p[6], p[2], p[5], p[6], tint(p[7], B.fu)); break;
        case 'band': var bb = B.sr * p[6]; cquad(ctx, p[2], bb, p[4], p[3], bb, p[4], p[3], bb, p[5], p[2], bb, p[5], tint(p[7], p[7] === GLASS ? 1 : B.fr)); break;
        case 'q':
          if (p[4][0] * B.vt + p[4][1] * B.vr + p[4][2] * B.vu > 0) { var q = p[2]; cquad(ctx, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8], q[9], q[10], q[11], p[3]); }
          break;
        case 'ln': cseg(ctx, p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9]); break;
        case 'dot':
          ctx.beginPath(); ctx.arc(B.lx + p[2] * B.tsx + p[3] * B.rsx + p[4] * B.usx, B.ly + p[2] * B.tsy + p[3] * B.rsy + p[4] * B.usy, p[5], 0, 6.3);
          ctx.fillStyle = p[6]; ctx.fill();
          break;
        case 'row': row(ctx, d, p); break;
        case 'disc': disc(ctx, p[2], p[3], p[4], p[5], p[6], p[7]); break;
        case 'heads':             // closed car: the riders on the side towards the camera, behind the glass
          for (var hi = 0; hi < p[2].length; hi++) {
            var hid = d.ids[d.i0 + hi * 2 + (B.sr > 0 ? 1 : 0)];
            if (hid === undefined) continue;
            var ha = p[2][hi], hb = B.sr * p[4], hc = p[3];         // shoulders on the window sill, the head above them
            cquad(ctx, ha - 0.24, hb, hc, ha + 0.24, hb, hc, ha + 0.24, hb, hc + 0.2, ha - 0.24, hb, hc + 0.2, R.gfx.shirt(hid));
            ctx.beginPath(); ctx.arc(B.lx + ha * B.tsx + hb * B.rsx + (hc + 0.36) * B.usx, B.ly + ha * B.tsy + hb * B.rsy + (hc + 0.36) * B.usy, 1.9, 0, 6.3);
            ctx.fillStyle = R.gfx.head(hid)[0]; ctx.fill();
          }
          break;
      }
    }
    if (d.rail && B.vu > -0.6) drawRail(ctx, d);      // (unless the car hides it: the rail well behind the riders)
    if (d.wallN) drawWall(ctx, d);
    if (d.smoke && sh.smoke) {          // the engine puffs while it moves
      var sx = B.lx + sh.smoke[0] * B.tsx + sh.smoke[1] * B.usx, sy = B.ly + sh.smoke[0] * B.tsy + sh.smoke[1] * B.usy;
      for (k = 0; k < 3; k++) {
        var u = (RN.simTime * 0.035 + k / 3) % 1;
        ctx.beginPath(); ctx.arc(sx - u * 1.3 * B.tsx, sy - u * 1.3 * B.tsy - u * 15, 1.8 + u * 3.4, 0, 6.3);
        ctx.fillStyle = 'rgba(236,236,240,' + (0.62 * (1 - u)).toFixed(2) + ')'; ctx.fill();
      }
    }
  }
  // The trough wall on the camera side is in front of a boat's hull, but the track is drawn before the cars:
  // the stretch of wall beside the boat is drawn again over it (the same two lines as in the track sprite),
  // so that the boat sits in the water instead of on the flume.
  function wallBeside(view, rt, s, L, d, near, color, W) {
    var w = d.wall || (d.wall = []), n = rt.n - 1, i0 = T.segAt(rt, wrap(s - 2.1, L)), k = 0, lat = near * W[0], lo = W[1], hi = W[2];
    for (var q = 0; q <= 9; q++) {
      var j = i0 + q;
      if (j > n) { if (!rt.closed) break; j -= n; }
      var x = rt.X[j] + rt.RX[j] * lat / TM, y = rt.Y[j] + rt.RY[j] * lat / TM, z = rt.Z[j] + rt.RZ[j] * lat / ZM;
      var ux = rt.UX[j] / TM, uy = rt.UY[j] / TM, uz = rt.UZ[j] / ZM;
      w[k++] = view.lx(x + ux * lo, y + uy * lo); w[k++] = view.ly(x + ux * lo, y + uy * lo, z + uz * lo);
      w[k++] = view.lx(x + ux * hi, y + uy * hi); w[k++] = view.ly(x + ux * hi, y + uy * hi, z + uz * hi);
    }
    d.wallN = k; d.wallC = color;
  }
  function drawWall(ctx, d) {
    var w = d.wall, n = d.wallN, k;
    if (n < 8) return;
    ctx.beginPath(); ctx.moveTo(w[0], w[1]);
    for (k = 4; k < n; k += 4) ctx.lineTo(w[k], w[k + 1]);
    for (k = n - 2; k >= 2; k -= 4) ctx.lineTo(w[k], w[k + 1]);
    ctx.closePath();
    ctx.fillStyle = X.shade(d.wallC, 0.82); ctx.fill();
    ctx.beginPath(); ctx.moveTo(w[2], w[3]);
    for (k = 6; k < n; k += 4) ctx.lineTo(w[k], w[k + 1]);
    ctx.strokeStyle = X.shade(d.wallC, 1.12); ctx.lineWidth = 1.6; ctx.stroke();
  }
  // A boat in the water: ripples off the bow and foam in its wake while it moves, drawn before the hull.
  function wake(ctx, d) {
    var f = d.wake, k;
    cseg(ctx, 1.75, 0, 0.06, 0.75, -0.95, 0.06, 'rgba(255,255,255,' + (0.3 + 0.5 * f).toFixed(2) + ')', 1.3);
    cseg(ctx, 1.75, 0, 0.06, 0.75, 0.95, 0.06, 'rgba(255,255,255,' + (0.3 + 0.5 * f).toFixed(2) + ')', 1.3);
    for (k = 0; k < 3; k++) {
      var u = (RN.simTime * 0.05 + k / 3) % 1, a = -1.5 - u * 1.6 * (0.4 + f), b = Math.sin(k * 2.1 + u * 5) * 0.3;
      ctx.beginPath(); ctx.arc(B.lx + a * B.tsx + b * B.rsx, B.ly + a * B.tsy + b * B.rsy, 1.2 + u * 1.8, 0, 6.3);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.6 * f * (1 - u)).toFixed(2) + ')'; ctx.fill();
    }
  }
  // Smoke over a wrecked car: four puffs that rise and thin out, the same for a given moment of sim time.
  function drawFumes(view, ctx, lx, ly, d) {
    var age = d.fume, seed = d.seed, on = Math.min(1, age / 20) * d.thin;
    for (var k = 0; k < 4; k++) {
      var u = (age * 0.016 + k * 0.25 + seed) % 1;
      ctx.beginPath(); ctx.arc(lx + Math.sin(k * 2.4 + seed * 9 + u * 3) * 5 * u, ly - 4 - u * 34, 2.6 + u * 6.5, 0, 6.3);
      ctx.fillStyle = 'rgba(64,66,76,' + (on * 0.6 * (1 - u)).toFixed(2) + ')'; ctx.fill();
    }
  }
  // Smoke over a broken-down train: the wreck's fumes, at the scale of the view, over the car's roof.
  function drawSmoke(view, ctx, lx, ly, d) {
    ctx.save(); ctx.translate(lx, ly - 6 * d.k); ctx.scale(d.k, d.k);
    drawFumes(view, ctx, 0, 0, d);
    ctx.restore();
  }
  // The moment of the collision: dust and bits flying out from where the trains met.
  function drawImpact(view, ctx, lx, ly, age) {
    var u = age / 24, k;
    for (k = 0; k < 7; k++) {
      var an = k * 0.9 + 0.3, r = 6 + u * 26 * (0.6 + (k % 3) * 0.2);
      ctx.beginPath(); ctx.arc(lx + Math.cos(an) * r, ly - 8 + Math.sin(an) * r * 0.5 - u * 10, 3 + u * 7, 0, 6.3);
      ctx.fillStyle = 'rgba(214,208,196,' + (0.75 * (1 - u)).toFixed(2) + ')'; ctx.fill();
    }
    ctx.fillStyle = 'rgba(50,52,60,' + (1 - u).toFixed(2) + ')';
    for (k = 0; k < 9; k++) {
      var a2 = k * 0.7 + 1.1, d = u * (22 + (k % 4) * 9);
      ctx.fillRect(lx + Math.cos(a2) * d - 1, ly - 10 + Math.sin(a2) * d * 0.5 - Math.sin(u * 3.1) * (14 + (k % 3) * 6), 2.2, 2.2);
    }
  }
  // ---- water: spray where a boat hits the splash, drips off the riders afterwards
  // (pictures only, kept here: `bursts` are made when a view sees the boat arrive, like the sound of it)
  var bursts = [], splashed = {};
  var NEAR = [[0.04, 0.04], [-0.04, 0.04], [-0.04, -0.04], [0.04, -0.04]];      // a step towards the camera, per rotation
  // A burst: {x, y, z: the bow, tx, ty: heading, t: when the boat hit the water, te: when it left the splash
  // (0 while it is still ploughing through), v: its speed}. While the boat is in the splash the spray is a
  // fountain at its bow; afterwards the drops that are in the air fall back.
  var SPRAY_LIFE = 0.85;
  function drawSpray(view, ctx, lx, ly, b) {
    var rot = view.rot, now = RN.simTime, tu = I.u(b.tx, b.ty, rot), tv = I.v(b.tx, b.ty, rot);
    var fx = (tu - tv) * 8, fy = (tu + tv) * 4, sx = -(tu + tv) * 8, sy = (tu - tv) * 4, pw = Math.min(1.5, 0.5 + b.v / 10), k;
    var run = ((b.te || now) - b.t) / C.TICKS_PER_SEC, after = b.te ? (now - b.te) / C.TICKS_PER_SEC : 0;
    // foam spreading on the water where the bow went in
    var fo = Math.min(1, (now - b.t) / 30);
    ctx.beginPath(); ctx.ellipse(lx, ly, 5 + fo * 4, 2.5 + fo * 2, 0, 0, 6.3);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.55 * (1 - after / 1.2)).toFixed(2) + ')'; ctx.fill();
    for (k = 0; k < 34; k++) {
      var a = (run + k / 34 * SPRAY_LIFE) % SPRAY_LIFE + after;
      if (a > SPRAY_LIFE) continue;
      // out to both sides, a little forward, well up; the drops of a pair differ in size
      var side = k & 1 ? 1 : -1, vl = side * (0.9 + 0.36 * (k % 5)) * pw, vf = 0.6 + 0.45 * (k % 4), vu = (3 + 0.5 * (k % 7)) * pw, h = vu * a - 4.9 * a * a;
      if (h < 0) continue;
      ctx.beginPath(); ctx.arc(lx + vf * a * fx + vl * a * sx, ly + vf * a * fy + vl * a * sy - h * 10, 0.9 + (k % 3) * 0.55, 0, 6.3);
      ctx.fillStyle = k % 4 === 0 ? 'rgba(190,228,250,0.9)' : 'rgba(255,255,255,' + (0.95 - 0.5 * a / SPRAY_LIFE).toFixed(2) + ')'; ctx.fill();
    }
  }
  function drawDrips(view, ctx, lx, ly, d) {
    var on = Math.min(1, d.left / 120), k;
    ctx.beginPath(); ctx.ellipse(lx, ly + 0.5, 5.5, 2.6, 0, 0, 6.3);
    ctx.fillStyle = 'rgba(120,190,235,' + (0.32 * on).toFixed(2) + ')'; ctx.fill();
    ctx.fillStyle = 'rgba(150,212,248,' + (0.95 * on).toFixed(2) + ')';
    for (k = 0; k < 3; k++) {
      var u = (RN.simTime * 0.045 + k / 3 + d.seed) % 1;
      ctx.fillRect(lx + (k - 1) * 3.2 - 0.6, ly - 13 + u * u * 12, 1.3, 2.4);
    }
  }
  // The flat art skin's effects (table 'fx'): splash (spray at a splash), drips (wet riders),
  // fumes (a wreck), impact (a collision), smoke (a broken-down train), each fn(view, ctx, lx, ly, data).
  G.skins.register('flat', { fx: { splash: drawSpray, drips: drawDrips, fumes: drawFumes, impact: drawImpact, smoke: drawSmoke } });
  var pose = {}, NOBODY = [];
  function wrap(s, L) { s %= L; return s < 0 ? s + L : s; }
  // A place on a layout: round the circuit, or between the two ends of an open track (a shuttle).
  function along(rt, s) { return rt.closed ? wrap(s, rt.L) : s < 0 ? 0 : s > rt.L - 0.001 ? rt.L - 0.001 : s; }
  // The mouth a car in a tunnel (centre at sample i) can be seen through: the nearest end of its tunnel, when that
  // is within a car's length and its face looks at the camera. -> the portal's shapes for this view, or null.
  function mouthNear(view, rt, i, clen) {
    var UG = rt.UG, n = rt.n - 1, reach = Math.ceil(clen * 2.2) + 1, k, g, p, m;       // (two samples to the metre)
    for (k = 0; k <= reach; k++) {
      g = i - k;
      if (g < 0) { if (!rt.closed) break; g += n; }
      if (UG[g] !== T.TUNNEL) { p = rt.pg[g + 1 > n - 1 && rt.closed ? 0 : g + 1]; break; }
    }
    if (p && (m = mouthOf(view, p)).seen) return m;
    p = null;
    for (k = 1; k <= reach; k++) {
      g = i + k;
      if (g > n - 1) { if (!rt.closed) break; g -= n; }
      if (UG[g] !== T.TUNNEL) { p = rt.pg[g]; break; }
    }
    return p && (m = mouthOf(view, p)).seen ? m : null;
  }
  // The pits a car in a cutting shows through: its own tile and the tiles before and behind it that are no tunnel.
  function pitClip(rt, i, c) {
    var P = rt.P, n = rt.n - 1, UG = rt.UG, k, g, last = -1;
    c.n = 0;
    for (k = -10; k <= 10; k += 5) {
      g = i + k;
      if (g < 0 || g > n - 1) { if (!rt.closed) continue; g = (g + n) % n; }
      if (UG[g] === T.TUNNEL) continue;
      var pp = P[rt.PI[g]], tn = pp.def.seg[g - pp.a], id = pp.i * 32 + tn;
      if (id === last) continue;
      last = id;
      var lt = pp.def.tiles[tn], w = T.tileOf(pp, lt.f, lt.r);
      c.t[c.n++] = w.x; c.t[c.n++] = w.y;
    }
    return c;
  }
  // The rail over a hanging car as three points along it (-RAIL_AHEAD, 0, +RAIL_AHEAD metres from the car's
  // middle), each with its spine and the two rails, in the car's own axes (a, b, c in metres), so that carBody
  // draws it with the car. d.rc: the track colour.
  var RAIL_AHEAD = 1.1, rpose = {};
  function railStub(rt, sc, p, d) {
    var out = d.rp || (d.rp = new Array(27)), rx = d.uy * d.tz - d.uz * d.ty, ry = d.uz * d.tx - d.ux * d.tz, rz = d.ux * d.ty - d.uy * d.tx;
    var ox = p.x * TM, oy = p.y * TM, oz = p.z * ZM;
    for (var k = 0; k < 3; k++) {
      var q = TR.pose(rt, along(rt, sc + (k - 1) * RAIL_AHEAD), rpose);
      var qrx = q.uy * q.tz - q.uz * q.ty, qry = q.uz * q.tx - q.ux * q.tz, qrz = q.ux * q.ty - q.uy * q.tx;
      for (var m = 0; m < 3; m++) {
        var lat = m === 0 ? 0 : m === 1 ? -0.4 : 0.4, up = m === 0 ? HANG_UP + 0.34 : HANG_UP;
        var wx = q.x * TM + q.ux * up + qrx * lat - ox, wy = q.y * TM + q.uy * up + qry * lat - oy, wz = q.z * ZM + q.uz * up + qrz * lat - oz;
        var o = (m * 3 + k) * 3;
        out[o] = wx * d.tx + wy * d.ty + wz * d.tz; out[o + 1] = wx * rx + wy * ry + wz * rz; out[o + 2] = wx * d.ux + wy * d.uy + wz * d.uz;
      }
    }
    return out;
  }
  function drawRail(ctx, d) {
    var r = d.rail, c0 = d.rc;
    for (var m = 0; m < 3; m++) {
      var o = m * 9;
      ctx.beginPath();
      ctx.moveTo(B.lx + r[o] * B.tsx + r[o + 1] * B.rsx + r[o + 2] * B.usx, B.ly + r[o] * B.tsy + r[o + 1] * B.rsy + r[o + 2] * B.usy);
      for (var k = 1; k < 3; k++) { var j = o + k * 3; ctx.lineTo(B.lx + r[j] * B.tsx + r[j + 1] * B.rsx + r[j + 2] * B.usx, B.ly + r[j] * B.tsy + r[j + 1] * B.rsy + r[j + 2] * B.usy); }
      ctx.strokeStyle = m ? c0 : X.shade(c0, 0.62); ctx.lineWidth = m ? 1.9 : 4.4; ctx.lineCap = 'round'; ctx.stroke();
    }
  }
  RN.registerEntityProvider('track.trains', function (view) {
    var list = R.list(), pool = view._tkPool || (view._tkPool = []), pn = 0, lod = view.k < 0.75;
    var tick = Math.max(0, Math.min(1, RN.simTime - G.state.clock.tick)), frac = tick / C.TICKS_PER_SEC, t0 = RN.simTime, GU = G.guests;
    // spray still in the air
    for (var bi = bursts.length - 1; bi >= 0; bi--) {
      var sp = bursts[bi];
      // (gone when it has fallen back, when the clock was turned back by a load, or when the boat never left)
      if (t0 < sp.t || (sp.te ? t0 - sp.te > 36 || t0 < sp.te : t0 - sp.t > 240)) { bursts.splice(bi, 1); if (!sp.te) splashed = {}; continue; }
      if (!lod) view.addDrawSorted(sp.x, sp.y, sp.z, sp.x, sp.y, sp.z + 4, G.skins.resolve('fx', 'splash'), sp);
    }
    for (var i = 0; i < list.length; i++) {
      var ride = list[i], tk = ride.tk, d;
      if (!tk) continue;
      if (tk.wet && !lod && GU && GU.get) {
        // riders who came through the splash drip for a while after they get off
        for (var wi = 0; wi < tk.wet.length; wi += 2) {
          var wg = GU.get(tk.wet[wi]);
          if (!wg || GU.isHidden(wg)) continue;
          d = pool[pn] || (pool[pn] = {});
          pn++;
          d.left = tk.wet[wi + 1] - t0; d.seed = (tk.wet[wi] % 17) / 17;
          view.addDrawSorted(wg.x, wg.y, wg.z, wg.x + NEAR[view.rot][0], wg.y + NEAR[view.rot][1], wg.z, G.skins.resolve('fx', 'drips'), d);
        }
      }
      var rt = T.rt(ride), type = R.typeOf(ride);
      if (!type) continue;
      var car = type.car, cars = ride.op.cars, clen = car.len, L = rt.L, sh = shapeOf(car.shape), half = clen * 0.42;
      if (tk.wreck) {
        // the cars of a crash: loose bodies of the sim (47-trains.js), smoking once they have come down
        var wk = tk.wreck, age = RN.simTime - wk.t, wc = wk.cars, up = TR.BODY;
        for (var q = 0; q < wc.length; q++) {
          var b = wc[q], f = b.r ? 0 : tick, bx = b.p[0] + b.v[0] * f, by = b.p[1] + b.v[1] * f, bz = b.p[2] + b.v[2] * f;
          d = pool[pn] || (pool[pn] = {});
          pn++;
          d.tx = b.t[0]; d.ty = b.t[1]; d.tz = b.t[2]; d.ux = b.u[0]; d.uy = b.u[1]; d.uz = b.u[2];
          d.shape = sh; d.first = b.c === 0; d.last = b.c === cars - 1; d.ids = NOBODY; d.i0 = 0; d.seats = 0; d.lod = lod;
          d.color = ride.colors[1]; d.trim = ride.colors[2]; d.down = false; d.smoke = false; d.wake = 0; d.wallN = 0; d.clip = null; d.rail = null;
          d.fume = age - 30; d.seed = (q * 0.37) % 1; d.thin = Math.max(0, Math.min(1, (TR.SMOKE - age) / 150));
          // (the smoke is sorted a storey up: it rises over a station roof the car lies under; it dies down after a while)
          if (!lod && d.fume >= 0 && d.thin > 0) view.addDrawSorted(b.p[0], b.p[1], b.p[2], b.p[0], b.p[1], b.p[2] + 5, G.skins.resolve('fx', 'fumes'), d);
          bx -= b.u[0] * up / TM; by -= b.u[1] * up / TM; bz -= b.u[2] * up / ZM;
          view.addDrawSorted(bx, by, bz, bx, by, b.p[2] - up / ZM, drawCar, d, 'track.car', ride.id);
        }
        if (age < 24) view.addDrawSorted(wk.x, wk.y, wk.z + 1, wk.x, wk.y, wk.z + 5, G.skins.resolve('fx', 'impact'), age);
      }
      if (!tk.trains.length || (!rt.closed && !type.shuttle) || L <= 0) continue;
      var UG = rt.UG, seeAll = !!RN.opt.underground;
      if (UG) portalsOf(rt);
      for (var j = 0; j < tk.trains.length; j++) {
        // (trains run on through a breakdown that does not stop the ride; the one that broke down stands)
        var rx = ride.broken ? R.reactionOf(ride.broken.kind) : null;
        var tr = tk.trains[j], moving = tr.st === 'run' && rx !== 'stop' && !tr.smk, s0 = tr.s + (moving ? tr.v * frac : 0);
        if (tr.smk && !lod && ride.broken) {
          // a vehicle malfunction: smoke rises from the front car
          TR.pose(rt, along(rt, s0 - clen / 2), pose);
          d = pool[pn] || (pool[pn] = {});
          pn++;
          d.fume = Math.max(20, RN.simTime - ride.broken.since); d.seed = (ride.id * 0.37 + j * 0.21) % 1; d.thin = 1;
          d.k = view.k;
          view.addDrawSorted(pose.x, pose.y, pose.z + 2, pose.x, pose.y, pose.z + 8, G.skins.resolve('fx', 'smoke'), d);
        }
        // a kart's lane (47-trains.js: -1 / +1, moving towards tr.lg a step a tick)
        var lane = 0;
        if (type.race && tr.ln !== undefined) {
          var lg = tr.lg === undefined ? tr.ln : tr.lg, ld = lg - tr.ln, lst = TR.KART_LANE_STEP;
          lane = (tr.ln + Math.max(-lst, Math.min(lst, ld)) * tick) * LANE_M;
        }
        for (var c = 0; c < cars; c++) {
          var sc = along(rt, s0 - (c + 0.5) * clen);
          TR.pose(rt, sc, pose);
          if (lane) {        // (to the right of travel: up x forward)
            pose.x += (pose.uy * pose.tz - pose.uz * pose.ty) * lane / TM; pose.y += (pose.uz * pose.tx - pose.ux * pose.tz) * lane / TM;
          }
          var hx = pose.tx * half / TM, hy = pose.ty * half / TM;
          var near = view.nearer(pose.x - hx, pose.y - hy, pose.x + hx, pose.y + hy), sg = near ? 1 : -1;
          var clip = null, endI = T.segAt(rt, along(rt, sc + sg * half)), cl = UG ? UG[pose.i] : 0;
          if (cl === T.TUNNEL && !seeAll) {
            // in a tunnel a car is not seen, except through a mouth that faces the camera while it is no
            // more than its own length inside
            clip = mouthNear(view, rt, pose.i, clen);
            if (!clip) continue;
          }
          if (UG && UG[endI] === T.TUNNEL && cl !== T.TUNNEL) { sg = 0; endI = pose.i; }       // sorted where it can be seen
          d = pool[pn] || (pool[pn] = {});
          pn++;
          if (cl === T.CUT && !seeAll) clip = pitClip(rt, pose.i, d.pit || (d.pit = { hull: null, n: 0, t: [] }));     // in a cutting: through the pit
          d.clip = clip;
          d.tx = pose.tx; d.ty = pose.ty; d.tz = pose.tz; d.ux = pose.ux; d.uy = pose.uy; d.uz = pose.uz;
          d.shape = sh; d.first = c === 0; d.last = c === cars - 1; d.ids = tr.n; d.i0 = c * car.seats; d.seats = car.seats; d.lod = lod;
          d.color = car.shape === 'kart' ? KART[j % KART.length] : ride.colors[1];
          d.trim = ride.colors[2];
          d.down = !!sh.arms && pose.tz < -0.3 && tr.v > 5;
          d.smoke = c === 0 && moving && tr.v > 0.4;
          d.wake = 0; d.wallN = 0;
          if (type.cable) {
            // a chair hangs plumb from its grip on the rope (HANG_UP along the track's up from the riders' path),
            // turned to the level heading whatever the slope of the rope, and sways about the rope by the train's
            // angle (out to the right of travel when it is above 0)
            var gl = Math.sqrt(pose.tx * pose.tx + pose.ty * pose.ty) || 1, gx = pose.x + pose.ux * HANG_UP / TM, gy = pose.y + pose.uy * HANG_UP / TM, gz = pose.z + pose.uz * HANG_UP / ZM;
            var ca = tr.sw ? Math.cos(tr.sw) : 1, sa = tr.sw ? Math.sin(tr.sw) : 0;
            d.tx = pose.tx / gl; d.ty = pose.ty / gl; d.tz = 0;
            d.ux = d.ty * sa; d.uy = -d.tx * sa; d.uz = ca;
            pose.x = gx - d.ux * HANG_UP / TM; pose.y = gy - d.uy * HANG_UP / TM; pose.z = gz - d.uz * HANG_UP / ZM;
          } else if (type.swing && tr.sw) {
            // swinging cars (47-trains.js swingStep): turned about the rail by the train's angle, out to the right
            // of travel when it is above 0; the arm is the rail's height over the riders
            var swc = Math.cos(tr.sw), sws = Math.sin(tr.sw);
            var srx = pose.uy * pose.tz - pose.uz * pose.ty, sry = pose.uz * pose.tx - pose.ux * pose.tz, srz = pose.ux * pose.ty - pose.uy * pose.tx;
            d.ux = pose.ux * swc - srx * sws; d.uy = pose.uy * swc - sry * sws; d.uz = pose.uz * swc - srz * sws;
            pose.x += (pose.ux - d.ux) * HANG_UP / TM; pose.y += (pose.uy - d.uy) * HANG_UP / TM; pose.z += (pose.uz - d.uz) * HANG_UP / ZM;
          }
          var pc = rt.P[rt.PI[pose.i]];
          // On a piece that turns over, a hanging coaster's rail is drawn before the cars (they come round above
          // it), so the bogies would cover the rail they run on: each car draws the stretch of rail it holds.
          d.rail = !lod && type.hang && !type.cable && pc.def.inv ? railStub(rt, sc, pose, d) : null;
          d.rc = ride.colors[0];
          if (sh.boat) {
            // (a raft: no wall beside it at the platforms, which hide its waterline themselves, nor on a lake)
            if (!lod && !(sh.wall && (pc.def.special === 'station' || afloat(Math.floor(pose.x), Math.floor(pose.y), pose.z)))) {
              var rux = pose.uy * pose.tz - pose.uz * pose.ty, ruy = pose.uz * pose.tx - pose.ux * pose.tz, ruz = pose.ux * pose.ty - pose.uy * pose.tx;
              wallBeside(view, rt, sc, L, d, (I.u(rux, ruy, view.rot) + I.v(rux, ruy, view.rot)) * 0.615 + ruz * 0.492 > 0 ? 1 : -1, ride.colors[0], sh.wall || FLUME_WALL);
            }
            if (Math.abs(pose.tz) < 0.12 && !(pc.fl & 1)) {
              // afloat on level water: the boat bobs and rolls a little, and makes a wake when it moves
              var ph = t0 * 0.11 + ride.id * 1.7 + j * 2.3, roll = 0.055 * Math.sin(ph * 0.83), co = Math.cos(roll), si = Math.sin(roll);
              var cx = pose.ty * pose.uz - pose.tz * pose.uy, cy = pose.tz * pose.ux - pose.tx * pose.uz, cz = pose.tx * pose.uy - pose.ty * pose.ux;
              d.ux = pose.ux * co + cx * si; d.uy = pose.uy * co + cy * si; d.uz = pose.uz * co + cz * si;
              pose.z += 0.05 * Math.sin(ph) / ZM;
              d.wake = lod || sh.spin ? 0 : Math.min(1, tr.v / 4);
            }
            if (sh.spin) {
              // a raft turns slowly about its middle as it floats: once in some 30 m, each raft from its own angle
              var an = sc * 0.21 + j * 1.3 + ride.id, ca = Math.cos(an), sa = Math.sin(an);
              var qx = d.uy * pose.tz - d.uz * pose.ty, qy = d.uz * pose.tx - d.ux * pose.tz, qz = d.ux * pose.ty - d.uy * pose.tx;
              d.tx = pose.tx * ca + qx * sa; d.ty = pose.ty * ca + qy * sa; d.tz = pose.tz * ca + qz * sa;
            }
            // a boat that hits the splash at speed throws up water at its bow for as long as it ploughs through
            var hit = moving && ((pc.def.special === 'splash' && tr.v > 2.5) || (pc.def.special === 'fall' && Math.abs(sc - (pc.s0 + pc.s1) / 2) < 1.3)), mk = ride.id * 16 + j, bu = splashed[mk];
            if (hit) {
              if (!bu) { bu = splashed[mk] = { x: 0, y: 0, z: 0, tx: 0, ty: 0, t: t0, te: 0, v: tr.v }; bursts.push(bu); }
              bu.x = pose.x + pose.tx * 1.5 / TM; bu.y = pose.y + pose.ty * 1.5 / TM; bu.z = pose.z; bu.tx = pose.tx; bu.ty = pose.ty;
            } else if (bu) { bu.te = t0; splashed[mk] = null; }
          }
          view.addDrawSorted(pose.x, pose.y, pose.z, pose.x + sg * hx, pose.y + sg * hy, rt.EZ[endI], drawCar, d, 'track.car', ride.id);
        }
      }
    }
  }, { category: 'vehicle' });

  // ====================================================== start / design tool
  var st = { type: null, dir: 1, design: null, hover: null, lift: 0 };
  var LIFT_MAX = 8;        // a station may start this far above the ground (zu): as high as a hut's foundation goes
  function ghostsOf(typeId, parts, colors) {
    return parts.map(function (q) {
      return { x: q.x, y: q.y, el: { t: 'track', z: q.z, top: q.top, n: q.n, gh: { type: typeId, p: q.p, d: q.d, fl: q.fl, colors: colors, ug: q.ug | 0 } } };
    });
  }
  function pieceParts(def, pose, fl) {
    return def.tiles.map(function (t, n) {
      var w = T.tileOf(pose, t.f, t.r);
      return { x: w.x, y: w.y, z: pose.z + t.zb, top: pose.z + t.zt, n: n, p: def.id, d: pose.d, fl: fl, ug: T.landClass(def, n, pose) };
    }).filter(function (q) { return M.inBounds(q.x, q.y); });
  }
  function startPreview(p) {
    if (!p || !p.onMap || !st.type) return null;
    var r, parts;
    var z0 = M.maxZ(p.x, p.y) + st.lift + (st.design && st.design.lift || 0), z = z0;
    if (st.design) {
      // on uneven ground the whole layout is lifted until it clears the land (at most 8 zu)
      for (var dz = 0; dz <= 8; dz += 2) {
        var q = T.placeDesign({ design: st.design, x: p.x, y: p.y, dir: st.dir, z: z0 + dz }, { test: true });
        if (!r || q.ok) { r = q; z = z0 + dz; }
        if (q.ok || q.err !== 'err.terrainInWay') break;
      }
      parts = (r.parts || []).filter(function (q) { return M.inBounds(q.x, q.y); });
      return { result: r, parts: parts, x: p.x, y: p.y, z: z };
    } else {
      r = T.start({ type: st.type, x: p.x, y: p.y, dir: st.dir, z: z0 }, { test: true });
      parts = pieceParts(T.piece('stn'), { x: p.x, y: p.y, z: z0, d: st.dir }, 0);
    }
    return { result: r, parts: parts, x: p.x, y: p.y, z: z0 };
  }
  function showStart(pv) {
    st.hover = pv;
    if (!pv) { RN.clearGhosts(); G.tools.setTip(G.t('track.tool.start'), 'info'); return; }
    RN.setGhosts(ghostsOf(st.type, pv.parts, st.design && st.design.colors));
    var up = st.lift ? ' · ' + G.t('track.start.lift', { n: st.lift * ZM }) : '';
    if (pv.result.ok) G.tools.showCost(pv.result, up);
    else G.tools.setTip(G.tErr(pv.result) + up, 'error');
  }
  var startTool = {
    id: 'track.start', window: 'track.start', cursor: 'crosshair',     // the tool rule: closes with its window
    onHover: function (p) { showStart(startPreview(p)); },
    onDown: function (p) {
      var pv = startPreview(p);
      if (!pv) return;
      var r = st.design ? T.placeDesign({ design: st.design, x: p.x, y: p.y, dir: st.dir, z: pv.z }) : T.start({ type: st.type, x: p.x, y: p.y, dir: st.dir, z: pv.z });
      if (!r.ok) { UI.toastResult(r); return; }
      var design = st.design;
      G.tools.cancel();
      UI.closeWindow('track.start');
      if (design) RU.open(r.id); else openBuild(r.id);
    },
    onKey: function (ev) {
      var k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (k === 'r') st.dir = (st.dir + 1) & 3;
      else if (k === 'u') st.lift = Math.min(LIFT_MAX, st.lift + 2);
      else if (k === 'n') st.lift = Math.max(0, st.lift - 2);
      else return false;
      showStart(startPreview(G.input.pointer()));
      return true;
    },
    onCancel: function () { st.hover = null; },
    drawOverlay: function (view, ctx) {
      var pv = st.hover;
      if (!pv) return;
      var ok = pv.result.ok;
      for (var i = 0; i < pv.parts.length; i++) {
        var q = pv.parts[i], bad = !ok && pv.result.x === q.x && pv.result.y === q.y;
        if (st.design && ok) continue;
        if (st.design && !bad) continue;
        view.markFlat(ctx, q.x, q.y, q.z, ok ? OKF : BADF, ok ? OKL : BADL, 1.5);
      }
      view.markEdge(ctx, pv.x, pv.y, st.dir, '#ffd23f', 4);
    },
  };
  // ------------------------------------------------------- design thumbnails
  // A small picture of a whole layout: the centreline as seen in the game's
  // own projection, posts under raised track, the station, lifts and brakes
  // marked. Painted once per card.
  function paintDesign(c, ds, w, hh) {
    var type = R.type(ds.type), col = ds.colors || type.colors, list = ds.list || T.parse(ds.pieces, T.library.MAX_PIECES);
    var pose = { x: 0, y: 0, z: ds.lift || 0, d: 1 }, pts = [], i, j, n;
    for (i = 0; i < list.length; i++) {
      var def = T.piece(list[i].p), kind = def.special === 'station' ? 1 : (list[i].f & 1) ? 2 : def.special === 'brake' ? 3 : def.special === 'splash' ? 4 : 0;
      for (j = 0; j < def.pts.length - 1; j += 2) {
        var q = def.pts[j], x = T.worldX(pose, q.f, q.r), y = T.worldY(pose, q.f, q.r), z = pose.z + q.z;
        pts.push({ sx: (x - y) * 2, sy: x + y - z * 0.5, gy: x + y, z: z, d: x + y, kind: kind });
      }
      pose = T.exitPose(pose, def);
    }
    n = pts.length;
    var open = !!type.shuttle, last = open ? n - 1 : n;        // an open layout has no piece from its end to its start
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (i = 0; i < n; i++) {
      x0 = Math.min(x0, pts[i].sx); x1 = Math.max(x1, pts[i].sx);
      y0 = Math.min(y0, pts[i].sy, pts[i].gy); y1 = Math.max(y1, pts[i].sy, pts[i].gy);
    }
    var k = Math.min((w - 10) / Math.max(1, x1 - x0), (hh - 10) / Math.max(1, y1 - y0), 9);
    var ox = w / 2 - (x0 + x1) / 2 * k, oy = hh / 2 - (y0 + y1) / 2 * k, order = [];
    c.lineCap = 'round'; c.lineJoin = 'round';
    // the ground under the track
    c.beginPath();
    for (i = 0; i <= last; i++) { var g = pts[i % n]; if (i) c.lineTo(ox + g.sx * k, oy + g.gy * k); else c.moveTo(ox + g.sx * k, oy + g.gy * k); }
    c.strokeStyle = 'rgba(70,60,40,0.16)'; c.lineWidth = Math.max(2.5, k * 0.9); c.stroke();
    for (i = 0; i < n; i++) order.push(i);
    order.sort(function (a, b) { return pts[a].d - pts[b].d || a - b; });
    var post = X.alpha(X.shade(col[2], 0.8), 0.75), KIND = [col[0], '#8f8776', '#2d303a', '#d8433b', '#8fd3f4'];
    for (j = 0; j < n; j++) {
      i = order[j];
      var a = pts[i], b = pts[(i + 1) % n];
      if (i % 4 === 0 && a.z > 0.8) {
        c.beginPath(); c.moveTo(ox + a.sx * k, oy + a.sy * k); c.lineTo(ox + a.sx * k, oy + a.gy * k);
        c.strokeStyle = post; c.lineWidth = 1; c.stroke();
      }
      if (open && i === n - 1) continue;
      c.beginPath(); c.moveTo(ox + a.sx * k, oy + a.sy * k); c.lineTo(ox + b.sx * k, oy + b.sy * k);
      c.strokeStyle = KIND[a.kind]; c.lineWidth = a.kind === 1 ? 3.6 : 2.2; c.stroke();
    }
  }
  function designThumb(ds, w, hh) {
    var dpr = Math.min(3, window.devicePixelRatio || 1), cv = h('canvas', { style: { width: w + 'px', height: hh + 'px', flex: 'none', borderRadius: '7px', background: '#eef3e2' } });
    cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
    var c = cv.getContext('2d');
    c.scale(dpr, dpr);
    try { paintDesign(c, ds, w, hh); } catch (e) { G.reportError(e, 'design thumb ' + ds.id); }
    return cv;
  }

  // ------------------------------------------------------------ design picker
  function designName(ds) { return ds.nameKey ? G.t(ds.nameKey) : ds.name; }
  // Two lines of figures: size and what a test lap measured; the ratings.
  function designFigures(ds) {
    var info = T.designInfo(ds), m = ds.stats || {}, a = G.t('track.pick.size', { w: info.w, h: info.h, len: info.len });
    if (m.vmax) a += ' · ' + G.fmt.speed(m.vmax);
    if (m.gp > 1.05) a += ' · ' + G.t('track.pick.g', { n: G.fmt.num(m.gp, 1) });
    var b = m.e === undefined ? G.t('track.untested')
      : G.t('ride.new.ratingsVal', { e: G.fmt.num(m.e, 1), i: G.fmt.num(m.i || 0, 1), n: G.fmt.num(m.n || 0, 1) });
    return [a, b];
  }
  function chooseDesign(ds) {
    st.design = ds;
    showStart(startPreview(G.input.pointer()));
    UI.invalidate();
  }
  function designCard(ds) {
    var fig = designFigures(ds);
    var small = { fontSize: '11.5px', lineHeight: '1.35', color: 'var(--ink-soft)', flex: '1' };
    var last = h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px', minHeight: '22px' } }, h('div.ell', { style: small, text: fig[1] }));
    if (ds.user) {
      [W.iconButton({ icon: 'pencil', size: 13, tip: 'track.lib.rename', onClick: function (ev) { ev.stopPropagation(); openRename(ds.id); } }),
      W.iconButton({ icon: 'up', size: 13, tip: 'track.lib.export', onClick: function (ev) { ev.stopPropagation(); openExport(ds.id); } }),
        W.iconButton({ icon: 'trash', size: 13, tip: 'track.lib.delete', onClick: function (ev) {
          ev.stopPropagation();
          UI.confirm({ title: 'track.lib.delete', text: 'track.lib.delete.ask', params: { name: ds.name }, danger: true, onYes: function () { T.library.remove(ds.id); } });
        } })].forEach(function (b) { b.style.width = b.style.height = '22px'; b.style.borderRadius = '7px'; b.style.flex = 'none'; last.appendChild(b); });
    }
    var card = h('div', {
      style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 7px 4px 4px', borderRadius: '10px', border: '1px solid var(--line)', background: '#fffdf6', cursor: 'pointer' },
      attrs: { 'data-design': ds.id },
      on: { click: function () { G.sfx('ui.click'); chooseDesign(ds); } },
    }, designThumb(ds, 84, 58),
    h('div', { style: { flex: '1', minWidth: '0' } },
      h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '6px' } },
        // (a long name takes a second line: "There and Back (a loop both ways)" used to end in an ellipsis)
        h('div', { style: { fontSize: '12.5px', fontWeight: '700', lineHeight: '1.3', flex: '1', minWidth: '0', overflowWrap: 'anywhere' }, text: designName(ds) }),
        h('span', { style: { fontSize: '12px', fontWeight: '700', flex: 'none' }, text: G.fmt.money(T.designInfo(ds).cost) })),
      h('div.ell', { style: small, text: fig[0] }), last));
    card._tip = function () { return designName(ds) + ' · ' + fig[0] + ' · ' + fig[1]; };
    UI.bind(function () {
      var on = !!st.design && st.design.id === ds.id;
      card.style.borderColor = on ? 'var(--teal)' : 'var(--line)';
      card.style.boxShadow = on ? '0 0 0 2px var(--teal)' : 'none';
    });
    return card;
  }
  function startWindow(type) {
    UI.openWindow({
      id: 'track.start', title: function () { return G.t(type.nameKey); }, icon: 'coaster', w: 364,
      build: function (body, win) {
        body.appendChild(RU.note('track.start.hint'));
        body.appendChild(W.toggle({ label: 'track.start.custom', get: function () { return !st.design; }, set: function () { chooseDesign(null); } }));
        var box = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: 'min(52vh, 420px)', overflowY: 'auto', padding: '2px' } });
        var mine = T.library.list(type.id);
        box.appendChild(h('div.w-group-title', { text: G.t('track.pick.builtin') }));
        T.designs(type.id).forEach(function (ds) { box.appendChild(designCard(ds)); });
        // layouts of related rides (same track family) that this one can run as they are
        // (behind a toggle: the list of a type's own layouts stays short)
        var lent = T.designs(type.id, { borrow: true }).filter(function (ds) { return ds.borrowed; });
        if (lent.length) {
          box.appendChild(W.toggle({ label: 'track.pick.borrowed', get: function () { return !!st.lent; }, set: function (v) { st.lent = !!v; win.rebuild(); } }));
          if (st.lent) lent.forEach(function (ds) { box.appendChild(designCard(ds)); });
        }
        box.appendChild(h('div.w-group-title', { style: { marginTop: '4px' }, text: G.t('track.pick.mine') }));
        mine.forEach(function (ds) { box.appendChild(designCard(ds)); });
        if (!mine.length) box.appendChild(RU.note('track.pick.none'));
        body.appendChild(box);
        body.appendChild(W.row(W.button({ icon: 'down', label: 'track.lib.import', small: true, onClick: function () { openImport(); } })));
        // the library changed (saved, imported, deleted): show it; a deleted design cannot stay selected
        var on = G.events.on('trackDesigns', function () {
          if (st.design && st.design.user) chooseDesign(T.library.get(st.design.id));
          win.rebuild();
        });
        win.onDestroy(function () { G.events.off('trackDesigns', on); });
      },
    }, type.id);
  }

  // ------------------------------------------------- export / import as text
  function textBox(text, readOnly) {
    var ta = h('textarea', {
      value: text || '', readOnly: !!readOnly,
      attrs: { rows: '7', spellcheck: 'false', autocomplete: 'off' },
      style: { width: '100%', boxSizing: 'border-box', resize: 'vertical', font: '11.5px/1.35 ui-monospace, Menlo, Consolas, monospace', padding: '6px', borderRadius: '8px', border: '1px solid #d8bd8b', background: '#fff', color: 'var(--ink)', wordBreak: 'break-all' },
    });
    ta.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
    if (readOnly) ta.addEventListener('focus', function () { ta.select(); });
    return ta;
  }
  function copyFrom(ta) {
    ta.focus(); ta.select();
    function done() { UI.toast('track.lib.copied', { kind: 'good' }); }
    function byHand() {
      var ok = false;
      try { ta.focus(); ta.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (ok) done(); else UI.toast('track.lib.copyManual', { kind: 'info' });
    }
    var cb = navigator.clipboard;
    if (cb && cb.writeText) cb.writeText(ta.value).then(done, byHand); else byHand();
  }
  function openExport(id) {
    var text = T.library.exportText(id), ds = T.library.get(id) || T.design(id);
    if (!text || !ds) return null;
    return UI.openWindow({
      id: 'track.io', title: 'track.lib.export', icon: 'coaster', w: 372,
      build: function (body) {
        var ta = textBox(text, true);
        body.appendChild(h('div', { style: { fontWeight: '700' }, text: designName(ds) }));
        body.appendChild(RU.note('track.lib.export.hint'));
        body.appendChild(ta);
        body.appendChild(W.row(W.spacer(), W.button({ icon: 'check', label: 'track.lib.copy', primary: true, onClick: function () { copyFrom(ta); } })));
      },
    }, 'export:' + id);
  }
  // Another name for a design of the library: a field with the old name, Enter or the button renames.
  function openRename(id) {
    var ds = T.library.get(id);
    if (!ds) return null;
    return UI.openWindow({
      id: 'track.io', title: 'track.lib.rename', icon: 'coaster', w: 320,
      build: function (body, win) {
        var inp = h('input.w-text', { type: 'text', maxLength: 40, style: { width: '100%', boxSizing: 'border-box' } });
        inp.value = ds.name;
        var msg = h('div', { style: { fontSize: '12px', lineHeight: '1.35', color: '#c0392b', minHeight: '16px' } });
        function go() {
          var r = T.library.rename(id, inp.value);
          if (!r.ok) { msg.textContent = G.tErr(r.err === 'err.badValue' ? G.fail('track.lib.err.noName') : r); G.sfx('ui.error'); return; }
          win.close();
        }
        inp.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') go(); else if (ev.key === 'Escape') win.close(); });
        body.appendChild(RU.note('track.lib.rename.hint'));
        body.appendChild(inp);
        body.appendChild(msg);
        body.appendChild(W.row(W.spacer(), W.button({ icon: 'check', label: 'track.lib.rename.go', primary: true, onClick: go })));
        setTimeout(function () { if (document.contains(inp)) { inp.focus(); inp.select(); } }, 0);
      },
    }, 'rename:' + id);
  }
  function openImport() {
    return UI.openWindow({
      id: 'track.io', title: 'track.lib.import', icon: 'coaster', w: 372,
      build: function (body, win) {
        var ta = textBox('', false), msg = h('div', { style: { fontSize: '12px', lineHeight: '1.35', color: '#c0392b', minHeight: '16px' } });
        body.appendChild(RU.note('track.lib.import.hint'));
        body.appendChild(ta);
        body.appendChild(msg);
        body.appendChild(W.row(W.spacer(), W.button({
          icon: 'down', label: 'track.lib.import.go', primary: true,
          onClick: function () {
            var r = T.library.importText(ta.value);
            if (!r.ok) { msg.textContent = G.tErr(r); G.sfx('ui.error'); return; }
            UI.toast('track.lib.imported', { kind: 'good', params: { name: r.design.name, type: { key: R.type(r.design.type).nameKey } } });
            win.close();
          },
        })));
        setTimeout(function () { if (document.contains(ta)) ta.focus(); }, 0);
      },
    }, 'import');
  }
  // Save the layout of a ride into the library (asking before a design of that name is replaced).
  function saveDesign(id, name) {
    function report(r) {
      if (!r.ok) { UI.toastResult(r); return; }
      UI.toast(r.design.stats.e === undefined ? 'track.lib.savedUntested' : 'track.lib.saved', { kind: 'good', params: { name: r.design.name } });
    }
    var ride = R.get(id);
    if (!ride) return;
    var r = T.library.save(ride, name);
    if (!r.ok && r.err === 'track.lib.err.exists') {
      UI.confirm({
        title: 'track.lib.save', text: 'track.lib.replace.ask', params: r.params,
        onYes: function () { var q = R.get(id); if (q) report(T.library.save(q, name, { replace: true })); },
      });
      return;
    }
    report(r);
  }
  function startBuild(type) {
    if (G.tools.active) G.tools.cancel();
    UI.closeWindow('ride.new');
    st.type = type.id; st.design = null; st.dir = (1 + RN.main.rot) & 3; st.hover = null; st.lift = 0;
    startWindow(type);
    G.tools.activate(startTool);
    showStart(startPreview(G.input.pointer()));
  }

  // ====================================================== construction window
  // cs.k: selected existing piece (null = the cursor is at an open end and a
  // new piece is pending there); cs.end: 1 tail, -1 head.
  var cs = { id: 0, end: 1, k: null, sel: { dir: 's', slope: 0, bank: 0, special: null }, chain: false, pv: null, closing: false, below: false, rev: 0 };
  var DIRS = ['l1', 'l2', 'l3', 's', 'r3', 'r2', 'r1'];
  function rideOf() { var r = R.get(cs.id); return r && r.tk ? r : null; }
  function dirsFor(type) {
    var k = type.track || {}, rad = k.radii || [2, 3];
    var out = DIRS.filter(function (d) { return d === 's' || rad.indexOf(+d[1]) >= 0; });
    if (k.sbend) { out.unshift('xl'); out.push('xr'); }
    return out;
  }
  // The piece a selection stands for at the open end, tried out: {id, def, result, pose, chain, parts (when asked)}.
  function tryPiece(ride, sel, wantChain, parts) {
    var tk = ride.tk, back = cs.end === -1, ends = T.ends(ride), id = T.pick(sel, back ? ends.head : ends.tail, back), def = T.piece(id);
    // (no such piece: banking on steep track, or a steep turn in a radius it does not come in)
    if (!def) return { id: id, def: null, result: G.fail(/^[bBS]/.test(id) ? 'track.err.bankSteep' : id[0] === 'q' ? 'track.err.radius' : 'track.err.special'), parts: [] };
    var chain = wantChain && def.chainable;
    var r = T.add({ id: cs.id, piece: id, end: cs.end, chain: chain }, { test: true });
    if (!r.ok && r.err === 'track.err.slopeJoin' && def.helix) r = G.fail('track.err.helixJoin');
    if (!r.ok && r.err === 'err.tooLow') r = G.fail('track.err.deep', null, { x: r.x, y: r.y });
    var pz = r.pose || (back ? T.entryPose(tk.o, def) : T.rt(ride).end);
    return { id: id, def: def, result: r, pose: pz, chain: chain, parts: parts ? pieceParts(def, pz, chain ? 1 : 0) : null };
  }
  function pending() {
    var ride = rideOf();
    if (!ride || ride.tk.closed || cs.k !== null) return null;
    return tryPiece(ride, cs.sel, cs.chain, true);
  }
  // What choosing an option would lead to: null when that piece can be built here, else the failed result (its
  // reason dims the option and goes into its tooltip). Worked out once per refresh of the window.
  var probes = { stamp: '', map: {} };
  function probe(key, v) {
    var ride = rideOf();
    if (!ride || ride.tk.closed || cs.k !== null) return null;
    var stamp = cs.id + ':' + ride.tk.v + ':' + cs.end + ':' + cs.rev + ':' + (G.state.clock.tick >> 5);
    if (probes.stamp !== stamp) { probes.stamp = stamp; probes.map = {}; }
    var id = key + '=' + v, hit = probes.map[id];
    if (hit !== undefined) return hit;
    var sel = { dir: cs.sel.dir, slope: cs.sel.slope, bank: cs.sel.bank, special: cs.sel.special, long: cs.sel.long }, chain = cs.chain;
    if (key === 'chain') chain = v; else sel[key] = v;
    if (key !== 'special' && key !== 'long' && key !== 'chain') sel.special = null;
    if (key === 'special' && v) sel.dir = 's';
    var q = tryPiece(ride, sel, chain, false), r = q.result.ok ? null : q.result;
    if (!r && key === 'chain' && v && !q.chain) r = G.fail('track.err.chainHere');
    return (probes.map[id] = r);
  }
  // The underground view comes on by itself while the piece to be built, or the piece selected, lies in a
  // tunnel (it could not be seen otherwise), and goes off again when the cursor comes back out.
  function followBelow(ride) {
    var deep = false, pp = ride && cs.k !== null ? T.rt(ride).byK[cs.k] : null;
    if (cs.pv) deep = cs.pv.parts.some(function (q) { return q.ug === T.TUNNEL; });
    if (pp && pp.ug) deep = pp.ug.indexOf(T.TUNNEL) >= 0;
    if (deep && !RN.getOption('underground')) { RN.setOption('underground', true); cs.below = true; }
    else if (!deep && cs.below) { RN.setOption('underground', false); cs.below = false; }
  }
  function refresh() {
    var ride = rideOf();
    if (!ride || !G.tools.isActive('track.edit')) return;
    cs.rev++;
    cs.pv = pending();
    if (cs.pv && cs.pv.parts.length) RN.setGhosts(ghostsOf(ride.type, cs.pv.parts, ride.colors));
    else RN.clearGhosts();
    followBelow(ride);
    UI.invalidate();
  }
  function cursorPos() {
    var ride = rideOf();
    if (!ride) return null;
    var rt = T.rt(ride), pp = cs.k !== null ? rt.byK[cs.k] : null;
    if (pp) return { x: pp.x + 0.5, y: pp.y + 0.5, z: pp.z };
    if (cs.pv && cs.pv.pose) return { x: cs.pv.pose.x + 0.5, y: cs.pv.pose.y + 0.5, z: cs.pv.pose.z };
    return rt.P.length ? { x: rt.P[0].x + 0.5, y: rt.P[0].y + 0.5, z: rt.P[0].z } : null;
  }
  function keepInView() {
    var c = cursorPos(), v = RN.main;
    if (!c) return;
    var s = v.worldToScreen(c.x, c.y, c.z), hidden = s.x < 90 || s.y < 110 || s.x > v.w - 90 || s.y > v.h - 90;
    // the construction window covers part of the map: the cursor must not run under it
    var win = UI.getWindow('track.build'), el = win && win.el, cv = v.canvas, m = 70;
    if (!hidden && el && el.getBoundingClientRect) {
      var b = el.getBoundingClientRect(), o = cv && cv.getBoundingClientRect ? cv.getBoundingClientRect() : { left: 0, top: 0 };
      var px = s.x + o.left, py = s.y + o.top;
      hidden = px > b.left - m && px < b.right + m && py > b.top - m && py < b.bottom + m;
      if (hidden) {
        // centre the cursor in the part of the view beside the window
        var left = b.left - o.left, right = v.w - (b.right - o.left), cx = right >= left ? (b.right - o.left + v.w) / 2 : left / 2;
        v.centerOn(c.x, c.y, c.z);
        v.panPx(v.w / 2 - cx, 0);
        return;
      }
    }
    if (hidden) v.centerOn(c.x, c.y, c.z);
  }
  function build() {
    var ride = rideOf(), pv = cs.pv = pending();
    if (!ride || !pv) return;
    if (!pv.def) { UI.toastResult(pv.result); return; }
    var r = T.add({ id: cs.id, piece: pv.id, end: cs.end, chain: pv.chain });
    if (!r.ok) { UI.toastResult(r); refresh(); return; }
    if (pv.def.special === 'loop' || pv.def.special === 'cork' || pv.def.special === 'screw' || pv.def.special === 'hloop') cs.sel.special = null;
    if (r.closed) { cs.k = null; UI.toast('track.done', { kind: 'good' }); }
    refresh();
    keepInView();
  }
  function removeSel() {
    var ride = rideOf();
    if (!ride) return;
    var ps = ride.tk.ps, k = cs.k !== null ? cs.k : ps.length ? (cs.end === -1 ? ps[0].k : ps[ps.length - 1].k) : null;
    if (k === null) return;
    var closed = ride.tk.closed, r = T.remove({ id: cs.id, k: k });
    if (!r.ok) { UI.toastResult(r); return; }
    cs.k = null;
    if (closed) cs.end = 1;
    refresh();
    keepInView();
  }
  function stepCursor(dir) {
    var ride = rideOf();
    if (!ride) return;
    var ps = ride.tk.ps, n = ps.length, i;
    if (cs.k === null) i = ride.tk.closed ? (dir > 0 ? -1 : n) : cs.end === 1 ? n : -1;
    else for (i = 0; i < n && ps[i].k !== cs.k; i++);
    i += dir;
    if (ride.tk.closed) cs.k = ps[(i % n + n) % n].k;
    else if (i < 0) { cs.k = null; cs.end = -1; }
    else if (i >= n) { cs.k = null; cs.end = 1; }
    else cs.k = ps[i].k;
    refresh();
    keepInView();
  }
  function setSel(key, v) {
    cs.sel[key] = v;
    if (key !== 'special' && key !== 'long') cs.sel.special = null;
    if (key === 'special' && v) { cs.sel.dir = 's'; }
    refresh();
  }
  function toggleChain() {
    var ride = rideOf();
    if (!ride) return;
    if (cs.k !== null) {
      var pp = T.rt(ride).byK[cs.k];
      if (pp) UI.toastResult(T.setChain({ id: cs.id, k: cs.k, on: !(pp.fl & 1) }));
    } else cs.chain = !cs.chain;
    refresh();
  }
  function trackOf() { var r = rideOf(), t = r ? R.typeOf(r) : null; return t && t.track ? t.track : {}; }
  function maxSlope() { return trackOf().slope || 0; }
  function stepSlope(dir) {
    var L = T.LEVELS, i = L.indexOf(cs.sel.slope) + dir, m = maxSlope();
    if (i < 0 || i >= L.length || Math.abs(L[i]) > m) return;
    setSel('slope', L[i]);
  }
  function stepDir(dir) {
    var ride = rideOf();
    if (!ride) return;
    var list = dirsFor(R.typeOf(ride)).filter(function (d) { return d[0] !== 'x'; }), i = list.indexOf(cs.sel.dir);
    if (i < 0) i = list.indexOf('s');
    i = Math.max(0, Math.min(list.length - 1, i + dir));
    setSel('dir', list[i]);
  }
  var editTool = {
    id: 'track.edit', window: 'track.build', cursor: 'default',        // the tool rule: closes with its window
    onDown: function (p) {
      var hit = p.pick ? p.pick({ elements: true }) : null;
      if (hit && hit.type === 'element' && hit.el.t === 'track' && hit.el.id === cs.id && hit.el.k !== undefined) { cs.k = hit.el.k; refresh(); }
    },
    onKey: function (ev) {
      var k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      switch (k) {
        case 'j': stepDir(-1); break;
        case 'l': stepDir(1); break;
        case 'k': setSel('dir', 's'); break;
        case 'u': stepSlope(1); break;
        case 'n': stepSlope(-1); break;
        // (B and H are swallowed here even when the ride has no banking or chain: the
        // global bulldozer and staff keys must not fire in the middle of construction)
        case 'b': if (trackOf().bank) setSel('bank', cs.sel.bank === 0 ? -1 : cs.sel.bank === -1 ? 1 : 0); else UI.toastResult(G.fail('track.err.bank')); break;
        case 'h': if (trackOf().chain) toggleChain(); else UI.toastResult(G.fail('track.err.chain')); break;
        case 'Enter': if (!ev.repeat) build(); break;
        case 'Backspace': case 'Delete': if (!ev.repeat) removeSel(); break;
        case '[': stepCursor(-1); break;
        case ']': stepCursor(1); break;
        case 't': cs.k = null; cs.end = -cs.end; refresh(); keepInView(); break;
        case 'm': if (maxSlope()) setSel('long', !cs.sel.long); break;
        default: return false;
      }
      return true;
    },
    onCancel: function () {
      cs.pv = null;
      if (cs.below) { RN.setOption('underground', false); cs.below = false; }
      if (!cs.closing) { cs.closing = true; UI.closeWindow('track.build'); cs.closing = false; }
    },
    drawOverlay: function (view, ctx) {
      var ride = rideOf(), i;
      if (!ride) return;
      var pv = cs.pv;
      if (pv && pv.parts) {
        var ok = pv.result.ok;
        for (i = 0; i < pv.parts.length; i++) view.markFlat(ctx, pv.parts[i].x, pv.parts[i].y, pv.parts[i].z, ok ? OKF : BADF, ok ? OKL : BADL, 1.5);
        // the price of the piece (or what is wrong with it) beside the ghost
        var at = pv.parts.length ? pv.parts[pv.parts.length - 1] : null;
        if (at && view === RN.main) tag(view, ctx, at.x + 0.5, at.y + 0.5, at.top, ok ? G.tools.costText(pv.result) : G.tErr(pv.result), ok);
        // (small scenery in the way of the piece goes with it: marked like any tool's)
        for (i = 0; ok && pv.result.cleared && i < pv.result.cleared.length; i++) view.markFlat(ctx, pv.result.cleared[i].x, pv.result.cleared[i].y, pv.result.cleared[i].el.z, 'rgba(255,170,40,0.38)', '#e08a00', 1.5);
      }
      if (cs.k !== null) {
        var pp = T.rt(ride).byK[cs.k];
        if (pp) pieceParts(pp.def, pp, 0).forEach(function (q) { view.markFlat(ctx, q.x, q.y, q.z, SELF, SELL, 2); });
      }
    },
  };
  // A small label in the world, the same size on screen at every zoom.
  function tag(view, ctx, x, y, z, text, ok) {
    var k = 1 / view.zoom, lx = view.lx(x, y), ly = view.ly(x, y, z) - 6 * k;
    if (text.length > 60) text = text.slice(0, 58) + '...';
    ctx.font = '700 ' + (12 * k) + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
    var w = ctx.measureText(text).width + 14 * k, hh = 20 * k, r = 6 * k, x0 = lx - w / 2, y0 = ly - hh;
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0); ctx.arcTo(x0 + w, y0, x0 + w, y0 + hh, r); ctx.arcTo(x0 + w, y0 + hh, x0, y0 + hh, r);
    ctx.arcTo(x0, y0 + hh, x0, y0, r); ctx.arcTo(x0, y0, x0 + w, y0, r);
    ctx.closePath();
    ctx.fillStyle = ok ? 'rgba(23,128,119,0.92)' : 'rgba(192,57,43,0.92)'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, lx, y0 + hh / 2 + 0.5 * k);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }
  function pieceName(def) {
    if (!def) return '';
    if (def.special) return G.t('track.sp.' + (def.as || def.id)) + (def.s0 ? G.t('track.sep') + G.t(def.s0 > 0 ? 'track.pc.up' : 'track.pc.down') : '');
    var s = G.t(def.group === 'turn' ? (def.side < 0 ? 'track.pc.left' : 'track.pc.right') : def.group === 'sbend' ? 'track.pc.sbend' : 'track.pc.straight'), sep = G.t('track.sep');
    if (def.group === 'turn') s += ' ' + def.radius;
    if (def.s0 || def.s1) s += sep + G.t(def.s1 > 0 || def.s0 > 0 ? 'track.pc.up' : 'track.pc.down');
    if (def.b0 || def.b1) s += sep + G.t('track.pc.banked');
    return s;
  }
  function infoText() {
    var ride = rideOf(), sep = G.t('track.sep');
    if (!ride) return '';
    if (cs.k !== null) {
      var pp = T.rt(ride).byK[cs.k];
      if (!pp) return '';
      var rm = T.remove({ id: cs.id, k: cs.k }, { test: true });
      return G.t('track.info.sel', { name: pieceName(pp.def) + ((pp.fl & 1) ? sep + G.t('track.chain') : ''), n: pp.i + 1, of: ride.tk.ps.length }) +
        ' · ' + (rm.ok ? G.t('track.info.refund', { amount: G.fmt.money(-rm.cost) }) : G.tErr(rm));
    }
    if (ride.tk.closed) return G.t('track.done');
    var pv = cs.pv;
    if (!pv) return '';
    if (!pv.result.ok) return G.t('track.info.bad', { name: pieceName(pv.def), why: G.tErr(pv.result) });
    var below = pv.result.ug === T.TUNNEL ? sep + G.t('track.ug.tunnel') : pv.result.ug === T.CUT ? sep + G.t('track.ug.cut') : '';
    return pieceName(pv.def) + (pv.chain ? sep + G.t('track.chain') : '') + below + ' · ' + G.tools.costText(pv.result);
  }
  // Dim an option that cannot be built right now and say why in its tooltip (it can still be chosen: the red
  // ghost then shows where the trouble is).
  function explain(el, key, v, tip) {
    el._tip = function () { var base = tip ? G.t(tip) : '', r = probe(key, v); return r ? G.t('track.why', { what: base, why: G.tErr(r) }) : base; };
    UI.bind(function () { var o = probe(key, v) ? '0.4' : ''; if (el.style.opacity !== o) el.style.opacity = o; });
    return el;
  }
  function seg(key, ids, icon, tipPrefix, labels) {
    var el = W.tabs({
      tabs: ids.map(function (v) { return { id: v, icon: icon ? icon(v) : undefined, label: labels ? labels(v) : undefined }; }),
      get: function () { return cs.sel[key]; }, set: function (v) { setSel(key, v); },
    });
    ids.forEach(function (v, i) { explain(el.children[i], key, v, tipPrefix + v); });
    return el;
  }
  function slim(group) { group.style.padding = '6px 9px 7px'; group.style.gap = '5px'; return group; }
  function buildWinDef(id) {
    var ride = R.get(id), type = R.typeOf(ride), k = type.track || {};
    var slopes = T.LEVELS.filter(function (s) { return Math.abs(s) <= (k.slope || 0); });
    // (the booster is a toggle beside the chain lift: one more tab would wrap the row of special pieces)
    var specials = ['none', 'stn'].concat((k.special || []).filter(function (q) { return q !== 'bst'; }));
    return {
      id: 'track.build', w: 344, icon: 'coaster',
      title: function () { var r = R.get(id); return r ? G.t('track.win', { name: G.tv(R.nameOf(r)) }) : ''; },
      build: function (body) {
        body.style.gap = '6px';
        body.appendChild(slim(W.group('track.g.dir', seg('dir', dirsFor(type), function (v) { return 'tk.' + v; }, 'track.dir.'))));
        if (slopes.length > 1) body.appendChild(slim(W.group('track.g.slope', seg('slope', slopes, function (v) { return 'tk.s' + v; }, 'track.slope.'))));
        if (k.bank) body.appendChild(slim(W.group('track.g.bank', seg('bank', [-1, 0, 1], null, 'track.bank.tip.', function (v) { return 'track.bank.' + v; }))));
        var sp = W.tabs({
          tabs: specials.map(function (q) { return { id: q, label: 'track.sp.' + q }; }),
          get: function () { return cs.sel.special || 'none'; }, set: function (v) { setSel('special', v === 'none' ? null : v); },
        });
        specials.forEach(function (q, i) { explain(sp.children[i], 'special', q === 'none' ? null : q, 'track.sp.tip.' + q); });
        body.appendChild(slim(W.group('track.g.special', sp)));
        var opts = W.row();
        opts.style.gap = '4px 14px';
        if (slopes.length > 1) opts.appendChild(W.toggle({
          label: 'track.long', tip: 'track.long.tip',
          get: function () { return !!cs.sel.long; }, set: function (v) { setSel('long', !!v); },
        }));
        if (k.chain) opts.appendChild(explain(W.toggle({
          label: 'track.chain',
          get: function () { var r = rideOf(), pp = r && cs.k !== null ? T.rt(r).byK[cs.k] : null; return pp ? !!(pp.fl & 1) : cs.chain; },
          set: toggleChain,
        }), 'chain', true, 'track.chain.tip'));
        if ((k.special || []).indexOf('bst') >= 0) opts.appendChild(explain(W.toggle({
          label: 'track.sp.bst',
          get: function () { return cs.sel.special === 'bst'; }, set: function (v) { setSel('special', v ? 'bst' : null); },
        }), 'special', 'bst', 'track.sp.tip.bst'));
        opts.appendChild(W.toggle({
          label: 'track.below', tip: 'track.below.tip',
          get: function () { return !!RN.getOption('underground'); }, set: function (v) { cs.below = false; RN.setOption('underground', !!v); },
        }));
        body.appendChild(opts);
        // what the next piece is and costs, or why it cannot be built; for a selected piece what removing it pays back
        var info = h('div', { style: { minHeight: '33px', fontSize: '12.5px', lineHeight: '1.3', fontWeight: '600', padding: '5px 8px', borderRadius: '8px', background: 'rgba(120,90,40,0.08)' } });
        UI.bind(function () {
          var s = infoText(), bad = cs.k === null && cs.pv && !cs.pv.result.ok;
          if (info.textContent !== s) info.textContent = s;
          info.style.color = bad ? '#c0392b' : 'var(--ink)';
        });
        body.appendChild(info);
        body.appendChild(W.row(
          W.button({
            icon: 'plus', label: 'track.build', primary: true, onClick: build, disabled: function () { return !cs.pv || !cs.pv.result.ok; },
            tip: function () {
              var r = rideOf();
              if (cs.pv && !cs.pv.result.ok) return G.tErr(cs.pv.result);
              if (!cs.pv) return G.t(r && r.tk.closed ? 'track.done' : 'track.build.sel');
              return G.t('track.build.tip');
            },
          }),
          W.button({
            icon: 'trash', label: 'track.remove', onClick: removeSel,
            tip: function () {
              var r = rideOf(), ps = r ? r.tk.ps : [], kk = cs.k !== null ? cs.k : ps.length ? (cs.end === -1 ? ps[0].k : ps[ps.length - 1].k) : null;
              var rm = kk === null ? null : T.remove({ id: cs.id, k: kk }, { test: true });
              return G.t('track.remove.tip') + (rm ? ': ' + (rm.ok ? G.t('track.info.refund', { amount: G.fmt.money(-rm.cost) }) : G.tErr(rm)) : '');
            },
          }),
          W.spacer(),
          W.iconButton({ icon: 'left', tip: 'track.prev', onClick: function () { stepCursor(-1); } }),
          W.iconButton({ icon: 'right', tip: 'track.next', onClick: function () { stepCursor(1); } }),
          W.iconButton({ icon: 'rotCW', tip: 'track.otherEnd', onClick: function () { cs.k = null; cs.end = -cs.end; refresh(); keepInView(); } })));
        body.appendChild(W.kv('track.total', function () {
          var r = rideOf();
          return r ? G.t('track.total.val', { n: r.tk.ps.length, len: Math.round(T.rt(r).L), cost: G.fmt.money(r.cost) }) : '';
        }));
        body.appendChild(W.row(
          W.button({ icon: 'door', label: 'ride.hut.entrance', small: true, tip: 'track.hut.tip', onClick: function () { RU.placeHuts(id, 'entrance', true); } }),
          W.button({ icon: 'door', label: 'ride.hut.exit', small: true, tip: 'track.hut.tip', onClick: function () { RU.placeHuts(id, 'exit'); } }),
          W.spacer(),
          W.button({
            icon: 'check', label: 'track.finish', small: true,
            tip: function () { var r = rideOf(); return G.t(r && !r.tk.closed && !type.shuttle ? 'track.finish.open' : 'track.finish.tip'); },
            onClick: function () { UI.closeWindow('track.build'); RU.open(id); },
          })));
        if (T.maxStations(type) > 1) body.appendChild(RU.note(type.cable ? 'track.stations.hint.cable' : 'track.stations.hint'));
        if (type.shuttle) body.appendChild(RU.note('track.shuttle.hint'));
        body.appendChild(W.tip(RU.note('track.keys.short'), 'track.keys'));
      },
      update: function (win) { if (!R.get(id)) win.close(); },
      onClose: function () {
        if (cs.closing) return;
        cs.closing = true;
        if (G.tools.isActive('track.edit')) G.tools.cancel();
        cs.closing = false;
      },
    };
  }
  function openBuild(id) {
    var ride = R.get(id);
    if (!ride || !ride.tk) return;
    if (ride.status !== 'closed') {
      var r = R.setStatus({ id: id, status: 'closed' });
      if (!r.ok) { UI.toastResult(r); return; }
    }
    if (G.tools.active) G.tools.cancel();
    UI.closeWindow('ride:' + id);
    cs.id = id; cs.end = 1; cs.k = null; cs.pv = null; cs.chain = false;
    // gravity rides start with the long (soft) slope transitions selected
    cs.sel = { dir: 's', slope: 0, bank: 0, special: ride.tk.ps.length < 2 ? 'stn' : null, long: !R.typeOf(ride).powered };
    UI.openWindow(buildWinDef(id), id);
    G.tools.activate(editTool);
    refresh();
  }

  // ============================================================== ride window
  // The Track tab is also the ride's telemetry (contract "Live telemetry", A's Measure values merged in): the
  // figures of the measured lap, the ratings as bars, and a chart of speed, height and the riders' vertical and
  // lateral g as 47-trains.js records them, a point every `fs` metres of the lap (every `ft` seconds of a
  // shuttle's run). While a lap is being measured the chart shows the points recorded so far (tk.m.f) on the
  // axis of the whole lap, so that it grows from left to right, with a line on where the train is and what it
  // feels; afterwards the finished lap (tk.meas.f; tk.meas.c for a lap measured before the fine chart). Nothing
  // is sampled here: the sim records every tick, at any speed, with the window open or not.
  var CHARTS = ['speed', 'height', 'g'];
  // (the chart colours; a shell skin's chart palette takes them over in stage 4)
  var CHART_COL = { speed: '#3f7fe0', height: '#3fa55b', gv: '#e8483f', gl: '#9a55d4' };
  var chartSel = 'speed', SHOWN = 240, chartCache = { f: null, len: -1, sel: '', lang: '', n: 0, out: [] };
  // (kind: 'speed' turns the record's km/h, 'len' its metres into the units the player reads)
  function column(c, k, n, kind) {
    var out = [], i, F = G.fmt;
    for (i = k; i < c.length; i += 4) out.push(kind === 'speed' ? F.toUnits('speed', c[i] / 3.6) : kind === 'len' ? F.toUnits('len', c[i]) : c[i]);
    for (i = out.length; i < n; i++) out.push(NaN);          // the rest of the lap, still to come
    return out;
  }
  // A shuttle's live record has a point every tick: every `stride`-th of them is shown.
  function strided(f, stride) {
    var out = [];
    for (var k = 0; k * stride * 4 < f.length; k++) { var j = k * stride * 4; out.push(f[j], f[j + 1], f[j + 2], f[j + 3]); }
    return out;
  }
  /** What the chart of ride r shows: {live, f (4 values a point), n (points on the axis), step, time} or null. */
  function telemetry(r) {
    var tk = r.tk, m = tk && tk.m, q = tk && tk.meas, tps = C.TICKS_PER_SEC;
    if (m && m.f && m.f.length >= 8) {
      if (m.sh) {
        // (the length of the run is not known before it ends: the last run's, else a minute)
        var est = Math.max(m.t, q && q.time ? q.time * tps : 60 * tps), stride = Math.max(1, Math.ceil(est / SHOWN)), sf = strided(m.f, stride);
        return { live: true, f: sf, n: Math.max(sf.length >> 2, Math.ceil(est / stride)), step: stride / tps, time: true };
      }
      return { live: true, f: m.f, n: Math.max(m.f.length >> 2, Math.floor(T.rt(r).L / m.fs) + 1), step: m.fs, time: false };
    }
    if (!q) return null;
    if (q.f) return { live: false, f: q.f, n: q.f.length >> 2, step: q.ft || q.fs, time: !!q.ft };
    var np = Math.max(1, (q.c.length >> 2) - 1);
    return { live: false, f: q.c, n: q.c.length >> 2, step: q.trip ? q.time / np : q.len / np, time: !!q.trip };
  }
  /**
   * Write `text` into `el` as clauses that never wrap inside: a line may
   * break only after a comma or colon, so a figure keeps its unit ("27 mph",
   * "27 英里/小时") and CJK text does not split a unit between two lines.
   */
  function nowrapClauses(el, text) {
    UI.clear(el);
    var parts = text.match(/[^,\uff0c\u3001:\uff1a]+[,\uff0c\u3001:\uff1a]?/g) || [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], lead = /^\s*/.exec(p)[0];
      if (lead) el.appendChild(document.createTextNode(lead));
      el.appendChild(h('span', { style: { whiteSpace: 'nowrap' } }, p.slice(lead.length)));
    }
  }
  function trackTab(id) {
    var L = RU.live;
    function mv(fn) { return L(id, function (r) { var m = r.tk.meas; return m ? fn(m, r) : '-'; }); }
    function tel() { var r = R.get(id); return r && r.tk ? telemetry(r) : null; }
    return {
      id: 'track', icon: 'coaster', title: 'track.tab',
      build: function (body) {
        body.appendChild(W.row(
          W.button({ icon: 'pencil', label: 'track.construct', small: true, onClick: function () { openBuild(id); } }),
          W.spacer(),
          W.label(L(id, function (r) {
            var rt = T.rt(r);
            if (!rt.closed && !R.typeOf(r).shuttle) return G.t('track.err.notClosed');
            if (r.tk.fail) return G.t('track.fail.' + r.tk.fail);
            return G.t(r.tk.meas ? 'track.tested' : r.status === 'testing' ? 'track.testing' : 'track.untested');
          }))));
        // keep the layout for other parks: the design library
        var saveName = '';
        var nameBox = W.textInput({ width: 168, maxLength: 40, placeholder: 'track.lib.name', get: function () { return saveName; }, set: function (v) { saveName = v; } });
        body.appendChild(W.row(nameBox, W.spacer(), W.button({
          icon: 'save', label: 'track.lib.save', small: true, tip: 'track.lib.save.tip',
          disabled: L(id, function (r) { return !T.describe(r).ok; }, true),
          onClick: function () { saveName = nameBox.value; saveDesign(id, saveName); },
        })));
        body.appendChild(W.kv('track.m.len', mv(function (m) { return G.fmt.len(m.len) + (m.trip ? G.t('track.sep') + G.t('track.u.trip', { n: m.trip }) : ''); })));
        body.appendChild(W.kv('track.m.time', mv(function (m) { return G.t('track.u.s', { n: G.fmt.num(m.time, 1) }); })));
        body.appendChild(W.kv('track.m.vmax', mv(function (m) { return G.fmt.speed(m.vmax) + ' / ' + G.fmt.speed(m.vavg); })));
        body.appendChild(W.kv('track.m.g', mv(function (m) { return G.t('track.u.g3', { a: G.fmt.num(m.gp, 2), b: G.fmt.num(m.gn, 2), c: G.fmt.num(m.gl, 2) }); })));
        body.appendChild(W.kv('track.m.air', mv(function (m) { return G.t('track.u.s', { n: G.fmt.num(m.air, 1) }); })));
        body.appendChild(W.kv('track.m.drops', mv(function (m) { return G.t('track.u.drops', { n: m.drops, h: m.hdrop }); })));
        body.appendChild(W.kv('track.m.inv', mv(function (m) { return String(m.inv); })));
        if (RU.ratingRow) {
          body.appendChild(RU.ratingRow(id, 'excitement', '#3fa55b'));
          body.appendChild(RU.ratingRow(id, 'intensity', '#f28a2e'));
          body.appendChild(RU.ratingRow(id, 'nausea', '#9a55d4'));
        }
        var charts = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } });
        UI.bind(function () {
          var show = tel() ? 'flex' : 'none';      // nothing to plot before the first lap
          if (charts.style.display !== show) charts.style.display = show;
        });
        body.appendChild(charts);
        // while the lap is measured: how far it has come, and what the train feels now
        var liveRow = h('div.track-live', { style: { fontSize: '12px', fontWeight: '600', color: '#c0392b', display: 'none' } });
        var liveText = null;
        UI.bind(function () {
          var r = R.get(id), m = r && r.tk ? r.tk.m : null, s = '';
          if (m && m.f && m.f.length >= 4) {
            var f = m.f, j = f.length - 4, secs = G.fmt.num(m.t / C.TICKS_PER_SEC, 0);
            var where = m.sh ? G.t('track.live.run', { s: secs, d: Math.round(m.d) }) : G.t('track.live.lap', { s: secs, d: Math.round(m.d), l: Math.round(T.rt(r).L) });
            s = '\u25cf ' + where + G.t('track.sep') + G.t('track.live.now', { v: f[j], h: f[j + 1], gv: G.fmt.num(f[j + 2], 1), gl: G.fmt.num(f[j + 3], 1) });
          }
          if (s !== liveText) { liveText = s; nowrapClauses(liveRow, s); }
          var d = s ? 'block' : 'none'; if (liveRow.style.display !== d) liveRow.style.display = d;
        });
        charts.appendChild(liveRow);
        charts.appendChild(W.tabs({
          tabs: CHARTS.map(function (c) { return { id: c, label: 'track.chart.' + c }; }),
          get: function () { return chartSel; }, set: function (v) { chartSel = v; },
        }));
        var cur = null;
        var chart = W.chart({
          w: 312, h: 104, zeroLine: true,
          format: function (v) { return isFinite(v) ? G.fmt.num(v, chartSel === 'g' ? 1 : 0) : ''; },
          xLabel: function (k) {
            if (!cur) return '';
            return cur.time ? G.t('track.u.s', { n: G.fmt.num(k * cur.step, 1) }) : G.fmt.len(k * cur.step);
          },
          series: function () {
            var t = cur = tel(), cc = chartCache;
            if (!t) return [];
            if (cc.f !== t.f || cc.len !== t.f.length || cc.n !== t.n || cc.sel !== chartSel || cc.lang !== G.i18n.lang + G.fmt.units()) {
              cc.f = t.f; cc.len = t.f.length; cc.n = t.n; cc.sel = chartSel; cc.lang = G.i18n.lang + G.fmt.units();
              cc.out = chartSel === 'speed' ? [{ color: CHART_COL.speed, data: column(t.f, 0, t.n, 'speed'), label: G.t('track.chart.speedU', { u: G.fmt.unitName('speed') }) }]
                : chartSel === 'height' ? [{ color: CHART_COL.height, data: column(t.f, 1, t.n, 'len'), label: G.t('track.chart.heightU', { u: G.fmt.unitName('len') }) }]
                  : [{ color: CHART_COL.gv, data: column(t.f, 2, t.n), label: G.t('track.chart.gv') }, { color: CHART_COL.gl, data: column(t.f, 3, t.n), label: G.t('track.chart.gl') }];
            }
            return cc.out;
          },
        });
        chart.setAttribute('data-telemetry', '1');
        charts.appendChild(chart);
        body.appendChild(RU.note('track.test.hint'));
      },
    };
  }
  // The operation page of a tracked ride: the framework's rows, with the units of the options that are its
  // own (lift and launch speed) and a word on what each of them does.
  function secs(ticks) { return G.t('ride.fmt.sec', { n: Math.round(ticks / C.TICKS_PER_SEC) }); }
  var OP_FORMAT = {
    minWait: secs, maxWait: function (v) { return v ? secs(v) : G.t('ride.op.noLimit'); },
    lift: function (v) { return G.fmt.speedFine(v / 10); },
    launch: function (v) { return G.fmt.speed(v / 3.6); },
    boosterSpeed: function (v) { return G.fmt.speed(v / 3.6); },
    // (a chairlift's cable speed in tenths of a m/s, once the sim offers it as an option: see the P-RIDE-UI report)
    cableSpeed: function (v) { return G.fmt.speedFine(v / 10); },
  };
  function opRow(id, key, spec) {
    var get = RU.live(id, function (r) { return r.op[key]; }, 0), set = function (v) { RU.act(R.setOption({ id: id, key: key, value: v })); };
    var ctrl = spec.values
      ? W.dropdown({ width: 150, get: get, set: set, options: spec.values.map(function (v) { return { value: v, label: 'ride.op.' + key + '.' + v }; }) })
      : W.spinner({ get: get, set: set, min: spec.min, max: spec.max, step: spec.step || 1, width: 104, disabled: function () { return spec.max <= spec.min; }, format: OP_FORMAT[key] || String });
    var r = R.get(id), cable = r && R.typeOf(r).cable && G.i18n.has('track.op.cable.' + key);
    var row = W.row(W.label(cable ? 'track.op.cable.' + key : 'ride.op.' + key), W.spacer(), ctrl);
    row.setAttribute('data-op', key);
    if (G.i18n.has('track.op.' + key + '.tip')) row._tip = 'track.op.' + key + '.tip';
    return row;
  }
  function opTab(id) {
    return {
      id: 'op', icon: 'gear', title: 'ride.tab.op',
      build: function (body) {
        var r = R.get(id), spec = R.options(r), L = RU.live;
        for (var key in spec) if (key !== 'inspect') body.appendChild(opRow(id, key, spec[key]));
        body.appendChild(W.kv('ride.capacity', L(id, function (q) { return G.t('ride.fmt.riders', { n: R.capacity(q) }); })));
        body.appendChild(W.kv('ride.runLength', L(id, function (q) { return secs(R.kindOf(q).cycleTicks(q, R.typeOf(q))); })));
        body.appendChild(W.kv('ride.maxPerMonth', L(id, function (q) { return G.fmt.int(R.capacityPerMonth(q)); })));
        var ty = R.typeOf(r);
        body.appendChild(RU.note(ty.cable ? 'track.op.hint.cable' : ty.shuttle ? 'track.op.hint.shuttle' : 'ride.op.hint'));
      },
    };
  }
  // After a crash: what the rebuild costs, and the button that pays for it (overview page).
  function rebuildRow(id) {
    var text = UI.bindText(h('span', { style: { flex: '1', minWidth: '0', fontSize: '12px', lineHeight: '1.3', fontWeight: '600', color: '#c0392b' } }), function () { return G.t('track.rebuild.due'); });
    var row = W.row(text, W.button({
      icon: 'wrench', small: true, primary: true, tip: 'track.rebuild.tip',
      label: function () { var r = R.get(id); return G.t('track.rebuild.go', { cost: G.fmt.money(r ? TR.rebuildCost(r) : 0) }); },
      onClick: function () { RU.act(TR.rebuild({ id: id })); },
    }));
    row.setAttribute('data-rebuild', '1');
    UI.bind(function () { var r = R.get(id), show = r && TR.rebuildCost(r) ? 'flex' : 'none'; if (row.style.display !== show) row.style.display = show; });
    return row;
  }
  // The car on a thumbnail: the same idea as the real one, in a few boxes (heading east, floor at height z).
  function thumbCar(p, shape, z, c1, c2) {
    var dk = '#3a3d4a', y0 = -0.3, y1 = 0.5;
    function riders(x0, x1, zz) { R.gfx.rider(p, x0, 0.1, zz, 3, false); if (x1 !== null) R.gfx.rider(p, x1, 0.1, zz, 8, false); }
    if (shape === 'loco') {
      p.box(-0.6, y0, z, 0.62, y1, z + 0.5, dk);
      p.box(-0.6, y0, z + 0.5, -0.1, y1, z + 2.1, c1); p.box(-0.66, y0 - 0.04, z + 2.1, -0.04, y1 + 0.04, z + 2.4, dk);
      p.box(-0.1, y0 + 0.08, z + 0.5, 0.6, y1 - 0.08, z + 1.6, c1); p.box(0.3, -0.02, z + 1.6, 0.46, 0.22, z + 2.6, dk);
      p.box(0.6, y0 + 0.1, z, 0.74, y1 - 0.1, z + 0.6, dk);
    } else if (shape === 'mono') {
      p.box(-0.72, y0, z - 0.5, 0.72, y1, z + 0.75, c1);
      p.box(-0.72, y0, z + 0.75, 0.72, y1, z + 1.5, '#2d3340');         // the band of windows
      p.box(-0.72, y0, z + 1.5, 0.72, y1, z + 2, c1);
      p.box(0.72, y0 + 0.08, z - 0.4, 0.86, y1 - 0.08, z + 1.3, X.shade(c1, 0.9));
    } else if (shape === 'log') {
      p.box(-0.7, y0, z - 0.2, 0.62, y1, z + 0.7, c1); p.box(0.62, y0 + 0.1, z - 0.1, 0.8, y1 - 0.1, z + 0.6, X.shade(c1, 0.88));
      p.box(-0.58, y0 + 0.1, z + 0.7, 0.5, y1 - 0.1, z + 0.74, X.shade(c1, 0.55));
      riders(-0.3, 0.2, z + 1.3);
    } else if (shape === 'raft') {
      p.box(-0.78, y0 - 0.3, z - 0.2, 0.78, y1 + 0.3, z + 0.45, c1);
      p.box(-0.56, y0 - 0.12, z + 0.45, 0.56, y1 + 0.12, z + 0.5, X.shade(c1, 0.6));
      riders(-0.3, 0.3, z + 1.1);
    } else if (shape === 'ghost') {
      // a low tub with a tall curved back and a pale face on its nose
      p.box(-0.5, y0 + 0.1, z - 0.1, 0.5, y1 - 0.1, z + 0.2, dk);
      p.box(-0.58, y0, z + 0.2, 0.42, y1, z + 0.75, c1);
      p.box(-0.66, y0 + 0.02, z + 0.2, -0.46, y1 - 0.02, z + 1.7, X.shade(c1, 0.72));
      p.box(0.42, y0 + 0.08, z + 0.2, 0.66, y1 - 0.08, z + 1.1, '#e9e4d4');
      riders(-0.18, 0.18, z + 1.15);
    } else if (shape === 'chair') {
      // a bench for two under its grip on the rope (z: the rope)
      p.line(-0.1, 0.1, z - 0.1, -0.1, 0.1, z - 3.6, '#8f9099', 2.2);
      p.box(-0.42, y0 - 0.2, z - 3.9, 0.34, y1 + 0.2, z - 3.7, c1);
      p.box(-0.46, y0 - 0.2, z - 3.7, -0.34, y1 + 0.2, z - 2.9, c1);
      riders(-0.1, 0.25, z - 3.15);
    } else if (shape === 'kart') {
      p.box(-0.45, y0 - 0.06, z, -0.2, y1 + 0.06, z + 0.5, dk); p.box(0.25, y0 - 0.06, z, 0.5, y1 + 0.06, z + 0.5, dk);
      p.box(-0.5, y0 + 0.08, z + 0.1, 0.62, y1 - 0.08, z + 0.7, c1); p.box(-0.56, y0, z + 0.9, -0.44, y1, z + 1, dk);
      riders(-0.12, null, z + 1.5);
    } else if (shape === 'auto') {
      p.box(-0.45, y0 - 0.06, z, -0.15, y1 + 0.06, z + 0.6, dk); p.box(0.25, y0 - 0.06, z, 0.55, y1 + 0.06, z + 0.6, dk);
      p.box(-0.6, y0, z + 0.3, 0.15, y1, z + 1.2, c1); p.box(0.15, y0 + 0.08, z + 0.3, 0.6, y1 - 0.08, z + 1.1, X.shade(c1, 0.9));
      p.box(0.6, y0 + 0.1, z + 0.3, 0.66, y1 - 0.1, z + 1.2, '#c9a646');
      riders(-0.2, null, z + 1.9);
    } else {
      // coaster cars and ore tubs: chassis, tub, nose, a seat back
      p.box(-0.5, y0 + 0.1, z - 0.1, 0.5, y1 - 0.1, z + 0.2, dk);
      p.box(-0.58, y0, z + 0.2, 0.5, y1, z + 1.15, c1);
      p.box(0.5, y0 + 0.08, z + 0.2, 0.78, y1 - 0.08, z + 0.8, X.shade(c1, 0.86));
      p.box(-0.56, y0 + 0.04, z + 1.15, -0.44, y1 - 0.04, z + 1.9, X.shade(c1, 0.68));
      riders(-0.22, 0.2, z + 1.85);
    }
  }
  var FOLLOW = { x: 0, y: 0, z: 0 };
  // The main view follows a train (G.trains.follow): a button under the ride window's picture. A second
  // click moves on to the next train, the click after the last one lets go; so do Escape and any move of
  // the map (71-render: followWith). In a tunnel the underground view comes on and goes off again after.
  var fol = { id: 0, n: -1, p: {}, under: false };
  function followEnd() { if (fol.under) { RN.opt.underground = false; fol.under = false; } fol.id = 0; fol.n = -1; }
  G.events.on('viewFollow', function (view, on) { if (!on) followEnd(); });
  function followTrain(id) {
    var ride = R.get(id), v = RN.main;
    if (!ride || !ride.tk || !v) return;
    var n = fol.id === id ? fol.n + 1 : 0, f = n < Math.max(1, ride.tk.trains.length) ? TR.follow(id, n) : null;
    v.unfollow();
    if (!f || !f(fol.p, 0)) return;
    fol.id = id; fol.n = n;
    v.followWith(function () {
      var p = f(fol.p, Math.max(0, Math.min(1, RN.simTime - G.state.clock.tick)));
      if (!p) return null;
      if (!!p.under !== fol.under && (p.under ? !RN.opt.underground : true)) { RN.opt.underground = !!p.under; fol.under = !!p.under; }
      FOLLOW.x = p.x; FOLLOW.y = p.y; FOLLOW.z = p.z + 1;
      return FOLLOW;
    });
  }
  function followRow(id) {
    var q0 = R.get(id), k = q0 && R.typeOf(q0).cable ? 'track.follow.chair' : 'track.follow';
    var btn = W.button({ icon: 'target', label: function () { return fol.id === id ? G.t(k + '.on', { n: fol.n + 1 }) : G.t(k); }, small: true, tip: 'track.follow.tip',
      disabled: function () { var q = R.get(id); return !q || !q.tk || (!q.tk.trains.length && !q.tk.wreck); },
      onClick: function () { followTrain(id); } });
    UI.bind(function () { btn.classList.toggle('primary', fol.id === id); });
    var row = W.row(btn, W.spacer());
    if (q0 && R.typeOf(q0).swing) {
      // swinging cars: how far the followed train's cars swing out now (else those of the train that swings
      // most), and the most they may
      var sw = UI.bindText(h('span.track-swing', { style: { fontSize: '12px', fontWeight: '600', color: 'var(--ink-soft)' } }), function () {
        var q = R.get(id), ty = q && R.typeOf(q), trs = q && q.tk ? q.tk.trains : null, k;
        if (!trs || !trs.length || !ty) return '';
        var tr = fol.id === id && trs[fol.n] ? trs[fol.n] : null;
        if (!tr) for (tr = trs[0], k = 1; k < trs.length; k++) if (Math.abs(trs[k].sw || 0) > Math.abs(tr.sw || 0)) tr = trs[k];
        var deg = Math.round(Math.abs(tr.sw || 0) * 180 / Math.PI), max = Math.round(ty.swing * 180 / Math.PI);
        return G.t(tr.sws ? 'track.swing.stop' : 'track.swing', { a: deg, m: max });
      });
      row.appendChild(sw);
    }
    return row;
  }
  // The preview of a tracked type in the New ride window (a-ride-previews): the station and the pieces after it
  // of the type's first built-in design (some PV_TILES tiles), drawn as the world draws them, with the type's
  // track family (drawPart, a family of another module included), station look and car shape, and a train
  // standing at the platform with its riders, on a patch of grass. False when the type has no design.
  var PV_TILES = 6, PV_IDS = [];
  for (var pvi = 0; pvi < 64; pvi++) PV_IDS.push(5 + pvi * 7 + (pvi % 4));
  var PV_VIEW = { rot: 0, k: 1 };
  function previewTrack(c, type, w, hh) {
    var ds = T.designs(type.id)[0];
    if (!ds) return false;
    var list = ds.list || T.parse(ds.pieces, T.library.MAX_PIECES), z0 = ds.lift || 0, pose = { x: 0, y: 0, z: z0, d: 1 }, tiles = [], i, n, t;
    var fam = famOf(type), sty = stationStyle(type), col = ds.colors || type.colors, rot = PV_VIEW.rot, hang = !!type.hang;
    for (i = 0; i < list.length && tiles.length < PV_TILES; i++) {
      var def = T.piece(list[i].p);
      if (!def) break;
      for (n = 0; n < def.tiles.length; n++) {
        var lt = def.tiles[n], tt = T.tileOf(pose, lt.f, lt.r), cx = tt.x + 0.5, cy = tt.y + 0.5;
        tiles.push({ def: def, n: n, d: pose.d, x: cx, y: cy, z: pose.z + lt.zb, fl: list[i].f & 1, stn: def.special === 'station', dep: I.u(cx, cy, rot) + I.v(cx, cy, rot) });
      }
      pose = T.exitPose(pose, def);
    }
    if (!tiles.length) return false;
    // the station's flags: railings on both sides, end fences on its first and last tile
    var st = tiles.filter(function (q) { return q.stn; });
    st.forEach(function (q, k) { q.sf = SF_L | SF_R | (k === 0 ? SF_A : 0) | (k === st.length - 1 ? SF_B : 0); });
    function scr(x, y, z) { var u = I.u(x, y, rot), v = I.v(x, y, rot); return [(u - v) * 32, (u + v) * 16 - z * 8]; }
    // the box of it all on screen, and the grass under it
    var gx0 = 1e9, gy0 = 1e9, gx1 = -1e9, gy1 = -1e9, bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    tiles.forEach(function (q) {
      q.vd = (q.d - rot) & 3;
      var b = q.stn ? STATION_BOX : partBox(q.def, q.n, q.vd, fam), p = scr(q.x, q.y, q.z);
      q.sx = p[0]; q.sy = p[1];
      bx0 = Math.min(bx0, p[0] - b.ax); bx1 = Math.max(bx1, p[0] - b.ax + b.w); by0 = Math.min(by0, p[1] - b.ay); by1 = Math.max(by1, p[1] - b.ay + b.h + q.z * 8);
      gx0 = Math.min(gx0, q.x - 0.5); gx1 = Math.max(gx1, q.x + 0.5); gy0 = Math.min(gy0, q.y - 0.5); gy1 = Math.max(gy1, q.y + 0.5);
    });
    var g = [scr(gx0 - 0.4, gy0 - 0.4, 0), scr(gx1 + 0.4, gy0 - 0.4, 0), scr(gx1 + 0.4, gy1 + 0.4, 0), scr(gx0 - 0.4, gy1 + 0.4, 0)];
    g.forEach(function (p) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); });
    var k = Math.min((w - 6) / (bx1 - bx0), (hh - 6) / (by1 - by0), 1.25);
    c.save();
    c.translate(w / 2 - (bx0 + bx1) / 2 * k, hh / 2 - (by0 + by1) / 2 * k);
    c.scale(k, k);
    c.beginPath(); g.forEach(function (p, j) { if (j) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.closePath();
    c.fillStyle = '#86bf5e'; c.fill();
    tiles.sort(function (a, b) { return a.dep - b.dep || a.z - b.z; });
    function at(q, fn) { c.save(); c.translate(q.sx, q.sy); try { fn(); } finally { c.restore(); } }
    // supports: a post from the track (a hanging rail) down to the ground
    tiles.forEach(function (q) {
      var top = q.z + (hang ? HANG_UP / ZM + 0.4 : 0);
      if (q.stn || top < 1) return;
      var a = scr(q.x, q.y, top), b = scr(q.x, q.y, 0);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.strokeStyle = X.shade(col[2], 0.9); c.lineWidth = type.family === 'wood' ? 2 : 2.6; c.stroke();
    });
    // what stands behind the trains
    tiles.forEach(function (q) {
      if (hang && !q.stn && !hangBefore(q.def)) return;
      at(q, function () { drawPart(c, fam, q.def, q.n, q.vd, q.stn ? q.sf : q.fl, col, q.stn ? sty : null, 0); });
    });
    // a train at the platform: its front car at the end of the last station tile
    var car = type.car, sh = shapeOf(car.shape), last = st[st.length - 1] || tiles[0], hd = last.d, cars = type.cars || 1;
    for (var ci = cars - 1; ci >= 0; ci--) {
      var back = (ci + 0.5) * car.len / TM - 0.45, cxw = last.x - DX[hd] * back, cyw = last.y - DY[hd] * back, p = scr(cxw, cyw, last.z);
      var d = { tx: DX[hd], ty: DY[hd], tz: 0, ux: 0, uy: 0, uz: 1, shape: sh, first: ci === 0, last: ci === cars - 1, ids: PV_IDS, i0: ci * car.seats, seats: car.seats,
        lod: false, color: car.shape === 'kart' ? KART[ci % KART.length] : col[1], trim: col[2], down: false, smoke: false, wake: 0, wallN: 0, clip: null, rail: null };
      carBody(PV_VIEW, c, p[0], p[1], d);
    }
    // and in front of them: the rail of a hanging type, the near side of the station, a family's front part
    var xd = famDef(fam);
    tiles.forEach(function (q) {
      if (hang && (!hangBefore(q.def) || q.stn)) at(q, function () { drawPart(c, fam + 'rail', q.def, q.n, q.vd, q.fl, col, null, 0); });
      if (q.stn) at(q, function () { stationPart(c, sty, q.vd, q.sf, col, 1); stationPart(c, sty, q.vd, q.sf, col, 2); });
      else if (xd && xd.front) at(q, function () { drawPart(c, fam + '+', q.def, q.n, q.vd, q.fl, col, null, 0); });
    });
    c.restore();
    return true;
  }
  RU.registerKind('tracked', {
    icon: 'coaster',
    startBuild: startBuild,
    // The ride window looks at the first train, wherever it is (at the wreck after a crash).
    follow: function (ride) {
      var tk = ride.tk, tr = tk.trains[0], rt = T.rt(ride), type = R.typeOf(ride);
      if (tk.wreck) { FOLLOW.x = tk.wreck.x; FOLLOW.y = tk.wreck.y; FOLLOW.z = tk.wreck.z + 1; return FOLLOW; }
      if (!tr || (!rt.closed && !type.shuttle) || rt.L <= 0) return null;
      var frac = Math.max(0, Math.min(1, RN.simTime - G.state.clock.tick)) / C.TICKS_PER_SEC;
      var mv = tr.st === 'run' && !tr.smk && !(ride.broken && R.reactionOf(ride.broken.kind) === 'stop');
      TR.pose(rt, along(rt, tr.s + (mv ? tr.v * frac : 0) - ride.op.cars * type.car.len / 2), pose);
      FOLLOW.x = pose.x; FOLLOW.y = pose.y; FOLLOW.z = pose.z + 1;
      return FOLLOW;
    },
    tabs: function (id) {
      var tabs = RU.attractionTabs(id), main = tabs[0].build;
      for (var i = 0; i < tabs.length; i++) if (tabs[i].id === 'op') tabs[i] = opTab(id);
      // (the bill of a crash stands right under the status line)
      tabs[0].build = function (body) { main(body); body.insertBefore(rebuildRow(id), body.children[3] || null); body.insertBefore(followRow(id), body.children[1] || null);
        // (a line: every station takes an entrance and an exit of its own)
        var q = R.get(id);
        if (q && T.maxStations(R.typeOf(q)) > 1) body.appendChild(RU.note(R.typeOf(q).cable ? 'track.stations.hint.cable' : 'track.stations.hint'));
      };
      tabs.splice(1, 0, trackTab(id));
      return tabs;
    },
    preview: previewTrack,
    // Thumbnail: a hill of track on its supports with a car on top.
    // (a hanging type: the rail high on its posts and the car under it; the chairlift a rope and a chair; the
    // ghost train its dark house with a car coming out of it)
    drawStatic: function (p, o) {
      var type = o.type, fam = type.family, c0 = o.c0, c2 = o.c2, i, n = 14, pts = [], low = fam === 'road' || fam === 'rail', hang = !!type.hang;
      var haunt = famOf(type) === 'haunt', up = hang ? 3.4 : 0;
      for (i = 0; i <= n; i++) { var u = i / n; pts.push([-1.45 + 2.9 * u, 0, up + (low ? 0.6 : 1.5) + (low ? 0.8 : hang ? 4 : 6) * Math.sin(Math.PI * u)]); }
      if (haunt) {
        // the house over the back half of the track: dark walls, a steep roof, a lit window
        p.box(-1.5, -0.7, 0.3, 0.1, 0.9, 2.4, X.shade(c2, 0.55));
        p.poly([-1.5, -0.7, 2.4, 0.1, -0.7, 2.4, 0.1, 0.1, 3.6, -1.5, 0.1, 3.6], X.shade(c0, 1.3));
        p.poly([-1.5, 0.1, 3.6, 0.1, 0.1, 3.6, 0.1, 0.9, 2.4, -1.5, 0.9, 2.4], X.shade(c0, 1.6));
        p.box(-0.7, 0.9, 1.3, -0.3, 0.92, 1.9, '#c6ff7a');
      }
      for (i = 1; i < n; i += 3) p.line(pts[i][0], 0.1, 0, pts[i][0], 0.1, pts[i][2] + (hang ? 0.3 : 0), fam === 'wood' ? c2 : X.shade(c2, 0.9), fam === 'wood' ? 3 : 5);
      for (i = 0; i < n; i++) {
        var a = pts[i], b = pts[i + 1];
        if (type.cable) { p.line(a[0], 0.1, a[2], b[0], 0.1, b[2], '#2d303a', 2.2); continue; }
        if (hang) { p.line(a[0], 0.1, a[2] + 0.2, b[0], 0.1, b[2] + 0.2, X.shade(c0, 0.7), 8); p.line(a[0], 0.1, a[2], b[0], 0.1, b[2], c0, 5); continue; }
        if (haunt && a[0] < 0.1) continue;
        if (fam === 'road' || fam === 'flume') p.poly([a[0], -0.4, a[2], b[0], -0.4, b[2], b[0], 0.6, b[2], a[0], 0.6, a[2]], fam === 'road' ? ASPHALT : WATER);
        if (fam === 'mono') p.line(a[0], 0.1, a[2], b[0], 0.1, b[2], c0, 9);
        else { p.line(a[0], -0.4, a[2], b[0], -0.4, b[2], fam === 'rail' ? RAIL : c0, 4); p.line(a[0], 0.6, a[2], b[0], 0.6, b[2], fam === 'rail' ? RAIL : c0, 4); }
      }
      if (type.cable) thumbCar(p, 'chair', pts[n >> 1][2], o.c1, o.c2);
      else if (hang) {
        var zr = pts[n >> 1][2];
        p.line(0, 0.1, zr, 0, 0.1, zr - 2.6, '#5b5e6a', 3);
        thumbCar(p, type.car.shape === 'swinger' || type.car.shape === 'inverter' ? 'coaster' : type.car.shape, zr - 4.6, o.c1, o.c2);
      } else if (haunt) thumbCar(p, 'ghost', pts[11][2] + 0.3, o.c1, o.c2);
      else thumbCar(p, type.car.shape, pts[n >> 1][2] + 0.3, o.c1, o.c2);
    },
  });
  G.events.on('rideRemoved', function (ride) {
    if (cs.id === ride.id && UI.getWindow('track.build')) UI.closeWindow('track.build');
  });

  // -------------------------------------------------------------------- icons
  var IC = G.icons;
  IC.register('tk.s', '<path d="M12 21V4M8 8l4-4 4 4"/>');
  [1, 2, 3].forEach(function (n) {
    var r = n * 4 + 1;
    IC.register('tk.l' + n, '<path d="M18 21V' + (5 + r) + 'Q18 5 ' + (18 - r) + ' 5H4"/><path d="M7 2 4 5l3 3"/>');
    IC.register('tk.r' + n, '<path d="M6 21V' + (5 + r) + 'Q6 5 ' + (6 + r) + ' 5H20"/><path d="M17 2l3 3-3 3"/>');
  });
  IC.register('tk.xl', '<path d="M16 21C16 12 8 12 8 3"/><path d="M5 6l3-3 3 3"/>');
  IC.register('tk.xr', '<path d="M8 21C8 12 16 12 16 3"/><path d="M13 6l3-3 3 3"/>');
  IC.register('tk.s0', '<path d="M3 13H21"/>');
  IC.register('tk.s2', '<path d="M3 17 21 9"/>');
  IC.register('tk.s6', '<path d="M6 21 18 3"/>');
  IC.register('tk.s-2', '<path d="M3 9 21 17"/>');
  IC.register('tk.s-6', '<path d="M6 3 18 21"/>');

  // keys the two tools handle themselves (their onKey), for the shortcut list
  G.keys.note({ id: 'track.start', keys: ['u', 'n'], label: 'track.key.start', tool: 'track.key.t.start' });
  G.keys.note({ id: 'track.build', keys: ['j', 'k', 'l', 'u', 'n', 'm', 'b', 'h', 'Enter', 'Backspace', '[', ']', 't'], label: 'track.key.build', tool: 'track.key.t.build' });

  R.trackUi = {
    openBuild: openBuild, startBuild: startBuild, state: cs, startState: st,
    designThumb: designThumb, chooseDesign: chooseDesign, saveDesign: saveDesign, openExport: openExport, openImport: openImport, openRename: openRename,
    stations: STATION, shapes: SHAPES, count: COUNT,          // the looks, for checks (tools/ui-rides-visual.mjs)
  };

  G.i18n.add({
    en: {
      'track.tool.start': 'Click a tile for the station (R rotates, U / N raise or lower it)',
      'track.start.hint': 'Click on the land to place the first station piece, or pick a ready-made layout below. R rotates, U and N raise or lower the station.',
      'track.start.lift': '{n#len1} above the ground',
      'track.start.custom': 'Build it yourself',
      'track.pick.builtin': 'Ready-made layouts', 'track.pick.mine': 'My designs',
      'track.pick.none': 'No designs saved yet. Finish a ride, then use "Save design" on the track page of its window.',
      'track.pick.size': '{w} x {h} tiles · {len#len}', 'track.pick.g': '{n} g',
      'track.lib.save': 'Save design', 'track.lib.name': 'Design name',
      'track.lib.save.tip': 'Keep this layout in your design library: it is offered whenever you build this kind of ride, in every park',
      'track.lib.saved': 'Design "{name}" saved', 'track.lib.savedUntested': 'Design "{name}" saved without ratings: test the ride and save again to keep them',
      'track.lib.replace.ask': 'There is already a design called "{name}". Replace it?',
      'track.lib.rename': 'Rename design', 'track.lib.rename.hint': 'A new name for this design. Rides already built from it keep theirs.', 'track.lib.rename.go': 'Rename',
      'track.lib.err.noName': 'A design needs a name',
      'ride.tool.inside': 'The track shuts this spot in: no path reaches it without a bridge. The other side of the station is free',
      'track.lib.delete': 'Delete design', 'track.lib.delete.ask': 'Delete the design "{name}"? Rides already built from it stay.',
      'track.lib.export': 'Export as text', 'track.lib.export.hint': 'This text is the whole design. Copy it to send it to a friend or to keep it somewhere safe.',
      'track.lib.copy': 'Copy', 'track.lib.copied': 'Copied to the clipboard', 'track.lib.copyManual': 'Press Ctrl+C to copy the selected text',
      'track.lib.import': 'Import design', 'track.lib.import.hint': 'Paste the text of a design here. It joins your designs for its ride type.',
      'track.lib.import.go': 'Import', 'track.lib.imported': 'Imported "{name}" ({type})',
      'track.win': 'Construction: {name}', 'track.g.dir': 'Direction', 'track.g.slope': 'Slope', 'track.g.bank': 'Banking', 'track.g.special': 'Special pieces',
      'track.dir.s': 'Straight (K)', 'track.dir.l1': 'Tight left curve (J)', 'track.dir.l2': 'Left curve (J)', 'track.dir.l3': 'Wide left curve (J)',
      'track.dir.r1': 'Tight right curve (L)', 'track.dir.r2': 'Right curve (L)', 'track.dir.r3': 'Wide right curve (L)',
      'track.dir.xl': 'S-bend to the left', 'track.dir.xr': 'S-bend to the right',
      'track.slope.-6': 'Steep down (N)', 'track.slope.-2': 'Down (N)', 'track.slope.0': 'Level', 'track.slope.2': 'Up (U)', 'track.slope.6': 'Steep up (U)',
      'track.bank.-1': 'Left', 'track.bank.0': 'None', 'track.bank.1': 'Right',
      'track.bank.tip.-1': 'Bank to the left (B)', 'track.bank.tip.0': 'No banking (B)', 'track.bank.tip.1': 'Bank to the right (B)',
      'track.sp.none': 'None', 'track.sp.stn': 'Station', 'track.sp.brk': 'Brakes', 'track.sp.loop': 'Loop', 'track.sp.cork': 'Twist', 'track.sp.spl': 'Splash',
      'track.sp.scl': 'Corkscrew left', 'track.sp.scr': 'Corkscrew right',
      'track.sp.tip.none': 'Ordinary track', 'track.sp.tip.stn': 'Platform piece: trains stop here, huts stand beside it',
      'track.sp.tip.brk': 'Brakes slow a train down and hold it until the track ahead is clear. On sloped track they follow the slope',
      'track.sp.tip.loop': 'Vertical loop: needs speed, and level track before and after',
      'track.sp.tip.cork': 'In-line twist: a full roll about the riders\' own axis over three tiles',
      'track.sp.tip.scl': 'Corkscrew: one turn of a helix over five tiles that ends three tiles to the left. Take it at {40#kmhN} to {60#kmh}',
      'track.sp.tip.scr': 'Corkscrew: one turn of a helix over five tiles that ends three tiles to the right. Take it at {40#kmhN} to {60#kmh}',
      'track.sp.tip.spl': 'Splash pool: the boat hits the water and soaks its riders',
      'track.sp.hlu': 'Half loop up', 'track.sp.hld': 'Half loop down',
      'track.sp.tip.hlu': 'Half loop up: half a loop and a roll at the top. The train comes out the right way up, {11#len} higher, heading back the way it came. Take it at {58#kmhN} to {66#kmh}',
      'track.sp.tip.hld': 'Half loop down: a roll and a dive through half a loop. The train comes out {11#len} lower, heading back the way it came. Enter it slowly',
      'track.err.bankSteep': 'Banking goes with level track and gentle slopes only',
      'track.sp.rap': 'Rapids', 'track.sp.tip.rap': 'Rapids: the water runs nearly twice as fast here and comes over the side. Riders get wet',
      'track.sp.wfl': 'Waterfall', 'track.sp.tip.wfl': 'Waterfall: a curtain of water falls across the channel, and every raft goes through it',
      'track.sp.bst': 'Booster', 'track.sp.tip.bst': 'Booster: drive tyres between the rails push the train up to the booster speed set on the operating page, and no faster. A launch without a lift hill',
      'track.pick.borrowed': 'Show layouts of related rides',
      'track.op.boosterSpeed.tip': 'The speed the boosters push a train up to',
      'track.sp.pho': 'Photo point', 'track.sp.tip.pho': 'Photo point: a camera beside a level piece takes a picture of every train that passes. Put it where the riders pull faces: at the foot of a drop',
      'track.chain': 'Chain lift', 'track.chain.tip': 'Pull trains up this piece (H)',
      'track.long': 'Long transitions', 'track.long.tip': 'Change the slope over two tiles instead of one: half the g at the foot of a drop (M)',
      'track.below': 'Underground view', 'track.below.tip': 'See through the land: track in tunnels shows. It comes on by itself while you build below ground.',
      'track.build': 'Build', 'track.build.tip': 'Build the shown piece (Enter)', 'track.build.sel': 'A piece is selected: step to an open end to build',
      'track.remove': 'Remove', 'track.remove.tip': 'Remove the selected or last piece (Backspace)',
      'track.info.refund': 'removing it pays back {amount}', 'track.info.bad': '{name}: {why}', 'track.sep': ', ',
      'track.why': '{what}. Not possible here: {why}',
      'track.hut.tip': 'Place the hut beside a station piece', 'track.finish.tip': 'Close construction and open the ride window: test the ride there',
      'track.finish.open': 'The circuit is not complete yet. Close construction anyway and open the ride window',
      'track.keys.short': 'Keys: J K L, U N, Enter… Point here for all of them.',
      'track.prev': 'Previous piece ([)', 'track.next': 'Next piece (])', 'track.otherEnd': 'Build at the other end (T)',
      'track.total': 'Track', 'track.total.val': '{n} {n:piece|pieces}, {len#len}, {cost}', 'track.finish': 'Done',
      'track.keys': 'Keys: J K L direction, U N slope, M long transitions, B banking, H chain, Enter build, Backspace remove, [ ] step, T other end.',
      'track.follow': 'Follow train', 'track.follow.on': 'Following train {n}',
      'track.follow.chair': 'Follow chair', 'track.follow.chair.on': 'Following chair {n}',
      'track.op.cable.trains': 'Chairs',
      'track.op.cable.cableSpeed': 'Cable speed', 'track.op.cableSpeed.tip': 'How fast the chairs glide along the cable: faster carries more guests a month',
      'track.swing': 'Cars swing {a}° (at most {m}°)', 'track.swing.stop': 'Cars swing {a}°, on the stop',
      'track.op.hint.cable': 'The cable never stops: guests step on as a chair passes the platform and step off at their station. More chairs carry more guests a month.',
      'track.stations.hint.cable': 'This ride may have several stations, each with an entrance and an exit of its own: place a hut at another station to add one. Guests board at any entrance and get off at the exit nearest to where they are going; the chairs pass every station without stopping and the ticket is paid once a trip.',
      'track.follow.tip': 'The main view stays with a train of this ride. Click again for the next train; Esc or moving the map lets go.',
      'track.stations.hint': 'This ride may have several stations, each with an entrance and an exit of its own: place a hut at another station to add one. Guests board at any entrance and get off at the exit nearest to where they are going; trains call at every station and the ticket is paid once a trip.',
      'track.done': 'The circuit is complete', 'track.info.sel': 'Piece {n} of {of}: {name}',
      'track.ug.tunnel': 'in a tunnel', 'track.ug.cut': 'in a cutting',
      'track.err.deep': 'No deeper: this is as far down as the land goes',
      'track.pc.straight': 'Straight', 'track.pc.left': 'Left curve', 'track.pc.right': 'Right curve', 'track.pc.sbend': 'S-bend',
      'track.pc.up': 'up', 'track.pc.down': 'down', 'track.pc.banked': 'banked',
      'track.key.t.start': 'New track', 'track.key.start': 'raise or lower the first piece',
      'track.key.t.build': 'Track construction',
      'track.key.build': 'left, straight, right; steeper, flatter; long transitions; banking; chain lift; build; remove; move along the track; other end',
      'track.tab': 'Track and test results', 'track.construct': 'Construction', 'track.tested': 'Test results', 'track.testing': 'Test run in progress',
      'track.untested': 'Not tested yet', 'track.fail.stall': 'The train got stuck on the track', 'track.fail.crash': 'Crashed',
      'track.m.len': 'Length', 'track.m.time': 'Ride time', 'track.m.vmax': 'Top / average speed', 'track.m.g': 'G: up / down / sideways',
      'track.m.air': 'Air time', 'track.m.drops': 'Drops', 'track.m.inv': 'Inversions', 'track.m.ratings': 'Excitement / intensity / nausea',
      'track.u.s': '{n} s', 'track.u.g3': '{a} / {b} / {c}', 'track.u.drops': '{n}, highest {h#len1}',
      'track.u.trip': '{n#len} out and back',
      'track.op.laps.tip': 'How often a train goes round before its riders get off. More circuits: a longer, somewhat better ride, and fewer guests a month',
      'track.op.lift.tip': 'How fast the chain lifts pull. Faster: a shorter ride and more guests a month, at the cost of a little excitement',
      'track.op.launch.tip': 'How fast the station launches the train. Too slow and it does not get far; too fast and it leaves the end of the track',
      'track.op.hint.shuttle': 'Test the ride after changing the launch speed: a train that leaves the end of its track is wrecked.',
      'track.rebuild.due': 'Wrecked in a crash. The ride stays closed until it is rebuilt.', 'track.rebuild.go': 'Rebuild ({cost})',
      'track.rebuild.tip': 'Clear the wreck away and put new trains on the track',
      'track.shuttle.hint': 'This ride needs no circuit. The station launches the train along the track; it must end in a slope high enough to stop the train and send it back. Track that rises behind the station is used on the way back.',
      'track.chart.speed': 'Speed', 'track.chart.height': 'Height', 'track.chart.g': 'G forces', 'track.chart.gv': 'Vertical g', 'track.chart.gl': 'Lateral g',
      'track.chart.speedU': 'Speed, {u}', 'track.chart.heightU': 'Height over the station, {u}',
      'track.live.lap': 'Measuring the lap: {s} s, {d#lenN} of {l#len}', 'track.live.run': 'Measuring the run: {s} s, {d#len}',
      'track.live.now': 'now {v#kmh}, {h#len1}, {gv} g / {gl} g',
      'track.test.hint': 'Set the ride to Testing: an empty train runs a lap and the ratings follow from what it measures.',
    },
    zh: {
      'track.tool.start': '点击地面放置站台（R 旋转，U / N 升高或降低）',
      'track.start.hint': '在地面上点击放置第一段站台，或在下面选一个现成的线路。按 R 旋转，按 U 和 N 升高或降低站台。',
      'track.start.lift': '离地 {n#len1}',
      'track.start.custom': '自己设计',
      'track.pick.builtin': '现成线路', 'track.pick.mine': '我的设计',
      'track.pick.none': '还没有保存的设计。建好一座设施后，在它窗口的轨道页里点“保存设计”。',
      'track.pick.size': '{w} x {h} 格 · {len#len}', 'track.pick.g': '{n} g',
      'track.lib.save': '保存设计', 'track.lib.name': '设计名称',
      'track.lib.save.tip': '把这条线路存入设计库：以后在任何乐园建造这种设施时都可以直接选用',
      'track.lib.saved': '已保存设计“{name}”', 'track.lib.savedUntested': '已保存设计“{name}”，但没有评分：测试后再保存一次即可带上评分',
      'track.lib.replace.ask': '已经有一个名为“{name}”的设计。要替换它吗？',
      'track.lib.rename': '重命名设计', 'track.lib.rename.hint': '给这个设计起个新名字。已经按它建好的设施保留原名。', 'track.lib.rename.go': '重命名',
      'track.lib.err.noName': '设计需要一个名字',
      'ride.tool.inside': '这个位置被轨道围在里面：不架桥，步道到不了。站台另一侧可以放',
      'track.lib.delete': '删除设计', 'track.lib.delete.ask': '要删除设计“{name}”吗？已经按它建好的设施不受影响。',
      'track.lib.export': '导出为文字', 'track.lib.export.hint': '这段文字就是完整的设计。复制后可以发给朋友，或者自己妥善保存。',
      'track.lib.copy': '复制', 'track.lib.copied': '已复制到剪贴板', 'track.lib.copyManual': '请按 Ctrl+C 复制选中的文字',
      'track.lib.import': '导入设计', 'track.lib.import.hint': '把设计的文字粘贴到这里。它会加入对应设施类型的“我的设计”。',
      'track.lib.import.go': '导入', 'track.lib.imported': '已导入“{name}”（{type}）',
      'track.win': '施工：{name}', 'track.g.dir': '方向', 'track.g.slope': '坡度', 'track.g.bank': '倾斜', 'track.g.special': '特殊轨道',
      'track.dir.s': '直行 (K)', 'track.dir.l1': '左急弯 (J)', 'track.dir.l2': '左弯 (J)', 'track.dir.l3': '左大弯 (J)',
      'track.dir.r1': '右急弯 (L)', 'track.dir.r2': '右弯 (L)', 'track.dir.r3': '右大弯 (L)',
      'track.dir.xl': '向左 S 弯', 'track.dir.xr': '向右 S 弯',
      'track.slope.-6': '陡下坡 (N)', 'track.slope.-2': '下坡 (N)', 'track.slope.0': '水平', 'track.slope.2': '上坡 (U)', 'track.slope.6': '陡上坡 (U)',
      'track.bank.-1': '向左', 'track.bank.0': '不倾斜', 'track.bank.1': '向右',
      'track.bank.tip.-1': '向左倾斜 (B)', 'track.bank.tip.0': '不倾斜 (B)', 'track.bank.tip.1': '向右倾斜 (B)',
      'track.sp.none': '无', 'track.sp.stn': '站台', 'track.sp.brk': '刹车', 'track.sp.loop': '回环', 'track.sp.cork': '横滚', 'track.sp.spl': '水花池',
      'track.sp.scl': '左螺旋翻滚', 'track.sp.scr': '右螺旋翻滚',
      'track.sp.tip.none': '普通轨道', 'track.sp.tip.stn': '站台段：列车在这里停靠，入口和出口建在它旁边',
      'track.sp.tip.brk': '刹车让列车减速，并在前方轨道空出来之前把它停住。装在坡道上时顺着坡度铺设',
      'track.sp.tip.loop': '垂直回环：需要足够的速度，前后都要接水平轨道',
      'track.sp.tip.cork': '横滚：在三格内绕乘客自身的轴线翻转一整圈',
      'track.sp.tip.scl': '螺旋翻滚：五格内沿螺旋线绕一整圈，终点向左偏三格。适合以 {40#kmhN} 至 {60#kmh}通过',
      'track.sp.tip.scr': '螺旋翻滚：五格内沿螺旋线绕一整圈，终点向右偏三格。适合以 {40#kmhN} 至 {60#kmh}通过',
      'track.sp.tip.spl': '水花池：小船冲进水里，把乘客淋湿',
      'track.sp.hlu': '上行半回环', 'track.sp.hld': '下行半回环',
      'track.sp.tip.hlu': '上行半回环：半个回环，到顶翻转一次。列车出来时正面朝上，高出 {11#len}，掉头往回走。适合以 {58#kmhN} 至 {66#kmh}通过',
      'track.sp.tip.hld': '下行半回环：先翻转，再沿半个回环俯冲。列车出来时低了 {11#len}，掉头往回走。请慢速进入',
      'track.err.bankSteep': '只有平直轨道和缓坡可以倾斜',
      'track.sp.rap': '急流', 'track.sp.tip.rap': '急流：这里的水流快了将近一倍，还会溅进筏里。乘客会被打湿',
      'track.sp.wfl': '水帘', 'track.sp.tip.wfl': '水帘：一道水幕横挂在水道上方，每只圆筏都要从中穿过',
      'track.sp.bst': '加速段', 'track.sp.tip.bst': '加速段：铁轨间的驱动轮把列车推到运营页设定的加速速度，不会更快。不用提升坡也能发车',
      'track.pick.borrowed': '显示同类设施的线路',
      'track.op.boosterSpeed.tip': '加速段把列车推到的速度',
      'track.sp.pho': '拍照点', 'track.sp.tip.pho': '拍照点：平直轨道旁的相机给每一趟经过的列车拍照。放在乘客表情最精彩的地方：俯冲的坡底',
      'track.chain': '提升链条', 'track.chain.tip': '把列车拉上这一段 (H)',
      'track.long': '长过渡', 'track.long.tip': '用两格而不是一格来改变坡度：俯冲底部的重力减半 (M)',
      'track.below': '地下视图', 'track.below.tip': '让地面变透明，看见隧道里的轨道。在地下施工时会自动打开。',
      'track.build': '建造', 'track.build.tip': '建造预览中的轨道 (Enter)', 'track.build.sel': '当前选中了一段轨道：请先把光标移到未闭合的一端再建造',
      'track.remove': '拆除', 'track.remove.tip': '拆除选中的或最后一段轨道 (Backspace)',
      'track.info.refund': '拆除可退回 {amount}', 'track.info.bad': '{name}：{why}', 'track.sep': '，',
      'track.why': '{what}。这里不行：{why}',
      'track.hut.tip': '把入口或出口放在站台段旁边', 'track.finish.tip': '结束施工并打开设施窗口：在那里测试设施',
      'track.finish.open': '轨道还没有闭合成环。仍然结束施工并打开设施窗口',
      'track.keys.short': '按键：J K L、U N、Enter……指向这一行查看全部。',
      'track.prev': '上一段 ([)', 'track.next': '下一段 (])', 'track.otherEnd': '从另一端继续建造 (T)',
      'track.total': '轨道', 'track.total.val': '{n} 段，{len#len}，{cost}', 'track.finish': '完成',
      'track.keys': '按键：J K L 方向，U N 坡度，M 长过渡，B 倾斜，H 提升链条，Enter 建造，Backspace 拆除，[ ] 移动光标，T 换端。',
      'track.follow': '跟随列车', 'track.follow.on': '正在跟随第 {n} 列',
      'track.follow.chair': '跟随吊椅', 'track.follow.chair.on': '正在跟随第 {n} 把吊椅',
      'track.op.cable.trains': '吊椅数',
      'track.op.cable.cableSpeed': '缆索速度', 'track.op.cableSpeed.tip': '吊椅沿缆索滑行的快慢：越快每月载客越多',
      'track.swing': '车厢摆动 {a}°（最多 {m}°）', 'track.swing.stop': '车厢摆动 {a}°，已到限位',
      'track.op.hint.cable': '缆索从不停止：吊椅经过站台时游客随即上座，到站即下。吊椅越多，每月载客越多。',
      'track.stations.hint.cable': '这种设施可以有多个站台，每个站台都能有自己的入口和出口：在另一个站台旁放置入口或出口即可增设。游客可在任意入口上车，在离目的地最近的出口下车；吊椅经过每个站台都不停，每趟只收一次票。',
      'track.follow.tip': '主视图跟着这项设施的一列列车走。再点一次换下一列；按 Esc 或移动地图即停止跟随。',
      'track.stations.hint': '这种设施可以有多个站台，每个站台都能有自己的入口和出口：在另一个站台旁放置入口或出口即可增设。游客可在任意入口上车，在离目的地最近的出口下车；列车每站都停，每趟只收一次票。',
      'track.done': '轨道已闭合成环', 'track.info.sel': '第 {n} / {of} 段：{name}',
      'track.ug.tunnel': '隧道内', 'track.ug.cut': '路堑内',
      'track.err.deep': '不能再深了：已经到了地层的底部',
      'track.pc.straight': '直轨', 'track.pc.left': '左弯', 'track.pc.right': '右弯', 'track.pc.sbend': 'S 弯',
      'track.pc.up': '上坡', 'track.pc.down': '下坡', 'track.pc.banked': '倾斜',
      'track.key.t.start': '新建轨道', 'track.key.start': '升高或降低第一段',
      'track.key.t.build': '轨道施工',
      'track.key.build': '左转、直行、右转；加陡、放缓；长过渡；倾斜；提升链条；建造；拆除；沿轨道移动光标；换到另一端',
      'track.tab': '轨道与测试结果', 'track.construct': '施工', 'track.tested': '测试结果', 'track.testing': '正在测试',
      'track.untested': '尚未测试', 'track.fail.stall': '列车卡在了轨道上', 'track.fail.crash': '发生了撞车',
      'track.m.len': '长度', 'track.m.time': '运行时间', 'track.m.vmax': '最高 / 平均速度', 'track.m.g': '重力：正 / 负 / 侧向',
      'track.m.air': '失重时间', 'track.m.drops': '俯冲', 'track.m.inv': '倒转次数', 'track.m.ratings': '兴奋 / 强度 / 眩晕',
      'track.u.s': '{n} 秒', 'track.u.g3': '{a} / {b} / {c}', 'track.u.drops': '{n} 次，最高 {h#len1}',
      'track.u.trip': '往返共 {n#len}',
      'track.op.laps.tip': '列车跑几圈后才让乘客下车。圈数越多，运行时间越长，评分略高，但每月接待的游客更少',
      'track.op.lift.tip': '提升链条的速度。越快，运行时间越短，每月接待的游客越多，但兴奋度略低',
      'track.op.launch.tip': '站台弹射列车的速度。太慢跑不远；太快会冲出轨道尽头',
      'track.op.hint.shuttle': '调整弹射速度后请先测试：冲出轨道尽头的列车会报废。',
      'track.rebuild.due': '设施在事故中损毁，重建之前无法开放。', 'track.rebuild.go': '重建（{cost}）',
      'track.rebuild.tip': '清理残骸，并为轨道换上新列车',
      'track.shuttle.hint': '这种设施不需要闭合成环。站台把列车沿轨道弹射出去；轨道尽头必须有一段足够高的坡道，让列车停下并滑回来。站台后方若有上升的轨道，列车返回时会冲上去。',
      'track.chart.speed': '速度', 'track.chart.height': '高度', 'track.chart.g': '重力', 'track.chart.gv': '垂直重力', 'track.chart.gl': '侧向重力',
      'track.chart.speedU': '速度（{u}）', 'track.chart.heightU': '高出站台（{u}）',
      'track.live.lap': '正在测量本圈：{s} 秒，{d#lenN}/{l#len}', 'track.live.run': '正在测量本趟：{s} 秒，{d#len}',
      'track.live.now': '当前 {v#kmh}，{h#len1}，{gv} g / {gl} g',
      'track.test.hint': '把设施设为“测试”：空车跑一圈，评分由测得的数据得出。',
    },
  });
})();
