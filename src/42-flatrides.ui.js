// 42-flatrides.ui.js -- pictures and animation of the flat rides. Each type
// registers {base, anim, front} with G.rides.gfx (see 40-rides.ui.js): the
// static parts are cached sprites, the moving parts and the riders are drawn
// directly every frame from the ride's run progress.
// UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, X = G.gfx, R = G.rides, GF = R.gfx;
  var rider = GF.rider, dep = GF.depth, RX = GF.RX, RY = GF.RY, TAU = Math.PI * 2;
  var STEEL = '#aab3bf', DARK = '#4a4f5c';

  function smooth(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  function frac(x) { return x - Math.floor(x); }
  /** Rotation angle of a ride that turns `turns` times per cycle, with soft start and stop (the other way round when it runs backwards). */
  function spin(a, turns) { return a.run ? GF.ease(a.u, 0.12) * a.cycles * turns * TAU * (a.back ? -1 : 1) : 0; }
  /** Pick by ride mode: mild, standard, wild. */
  function byMode(a, mild, normal, wild) { return a.wild > 0 ? wild : a.wild < 0 ? mild : normal; }
  /** Map direction (0..3) of a heading (hx, hy) in footprint space: which way a rider looks. */
  function face(hx, hy) { return Math.abs(hx) > Math.abs(hy) ? (hx > 0 ? 1 : 3) : (hy > 0 ? 2 : 0); }
  /** The same for a heading in the model space of a ride facing o.dir. */
  function mface(o, hx, hy) { return face(RX[o.dir](hx, hy), RY[o.dir](hx, hy)); }
  var SIT = GF.SIT, BUST = GF.BUST, STAND = GF.STAND, WALK = GF.WALK;
  /** 0 -> 1 -> 0 over the run, flat in the middle. */
  function plateau(a, r) { var u = a.u; return !a.run ? 0 : u < r ? smooth(u / r) : u > 1 - r ? smooth((1 - u) / r) : 1; }
  /** Swing envelope: grows, holds, dies away. */
  function swell(a) { return a.run ? Math.pow(Math.sin(Math.PI * a.u), 0.6) : 0; }
  function byDepth(items, rot) {
    for (var i = 0; i < items.length; i++) items[i].d = dep(items[i].x, items[i].y, rot);
    items.sort(function (m, q) { return m.d - q.d; });
    return items;
  }
  /** +1 / -1: which side of the model's y axis faces the camera. */
  function nearY(o) { return dep(RX[o.dir](0, 1), RY[o.dir](0, 1), o.rot) > 0 ? 1 : -1; }
  /** Line between two model-space points. */
  function mline(p, o, x0, y0, z0, x1, y1, z1, col, w) {
    var fx = RX[o.dir], fy = RY[o.dir];
    p.line(fx(x0, y0), fy(x0, y0), z0, fx(x1, y1), fy(x1, y1), z1, col, w);
  }
  /** A-frame (two legs meeting at the top) in the plane y = const of the model. */
  function aFrame(p, o, y, spread, top, col, w) {
    mline(p, o, -spread, y, 0.5, 0, y, top, col, w);
    mline(p, o, spread, y, 0.5, 0, y, top, col, w);
    mline(p, o, -spread * 0.5, y, 0.5 + (top - 0.5) * 0.5, spread * 0.5, y, 0.5 + (top - 0.5) * 0.5, col, w * 0.6);
  }

  // ---------------------------------------------------------------- carousel
  function horse(p, x, y, z, col) {
    var c = p.ctx, sx = p.sx(x, y), sy = p.sy(x, y, z);
    c.fillStyle = col;
    c.fillRect(sx - 4.5, sy - 4, 9, 4);
    c.fillRect(sx + 2, sy - 7.5, 3.2, 4.5);
  }
  var HORSE = ['#fbfaf5', '#c98f5a', '#6b7080'];
  GF.register('carousel', {
    base: function (p, o) { p.cyl(0, 0, 1.3, 0.5, 0.9, o.c1, 16); },
    anim: function (p, o, a, lod) {
      var ang = spin(a, 1), items = [{ x: 0, y: 0, i: -1 }], i;
      for (i = 0; i < 16; i++) {
        var th = ang + (i >> 1) * TAU / 8 + (i & 1) * TAU / 16, r = i & 1 ? 1.02 : 0.62;
        items.push({ x: Math.cos(th) * r, y: Math.sin(th) * r, i: i });
      }
      byDepth(items, o.rot);
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.i < 0) { p.cyl(0, 0, 0.3, 0.9, 8.2, o.c1, 8); continue; }
        var z = 2 + (a.run ? Math.sin(a.T * 0.12 + it.i * 1.7) * 0.45 : 0);
        p.line(it.x, it.y, 0.9, it.x, it.y, 8.2, '#ead9a0', 1.1);
        if (!lod) horse(p, it.x, it.y, z, HORSE[it.i % 3]);
        if (it.i < a.n) rider(p, it.x, it.y, z + 0.8, a.ids[it.i], lod, face(-it.y, it.x), SIT);      // astride, looking the way the horse goes
      }
    },
    front: function (p, o) {
      GF.stripedCone(p, 0, 0, 1.44, 8, 10.8, 12, o.c0, o.c2);
      p.ball(0, 0, 11, 0.07, o.c1);
    },
  });

  // ------------------------------------------------------------ spiral slide
  function helixPt(s, o) {       // s: 0 top .. 1 bottom; the chute ends on the side the ride faces
    var ang = (o.dir - 1) * Math.PI / 2 - (1 - s) * 2.25 * TAU, r = 0.5 + 0.4 * s;
    return [Math.cos(ang) * r, Math.sin(ang) * r, 16 - 14.6 * s];
  }
  function helix(p, o, front) {
    var n = 44, a = helixPt(0, o);
    for (var i = 1; i <= n; i++) {
      var b = helixPt(i / n, o);
      if ((dep((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, o.rot) > 0) === front) {
        p.line(a[0], a[1], a[2], b[0], b[1], b[2], X.shade(o.c1, 0.8), 6.5);
        p.line(a[0], a[1], a[2] + 0.25, b[0], b[1], b[2] + 0.25, o.c1, 3.5);
      }
      a = b;
    }
  }
  GF.register('slide', {
    fence: false,
    base: function (p, o) {
      helix(p, o, false);
      p.cyl(0, 0, 0.42, 0.5, 17.5, o.c0, 10);
      p.cyl(0, 0, 0.5, 17.5, 18.1, o.c2, 10);
      p.cone(0, 0, 0.56, 18.1, 21.5, o.c1, 10);
      p.line(0, 0, 21.5, 0, 0, 23.4, DARK, 1);
      var c = p.ctx, fx = p.sx(0, 0), fy = p.sy(0, 0, 23.4);
      c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx + 9, fy + 3); c.lineTo(fx, fy + 6); c.closePath();
      c.fillStyle = o.c0; c.fill();
      helix(p, o, true);
    },
    anim: function (p, o, a, lod) {
      if (!a.run) return;
      for (var i = 0; i < a.n; i++) {
        var q = helixPt(frac(a.T / 110 + i / 6), o);
        if (dep(q[0], q[1], o.rot) > -0.15) rider(p, q[0], q[1], q[2] + 0.2, a.ids[i], lod, face(-q[1], q[0]), SIT);
      }
    },
  });

  // ----------------------------------------------------------- spinning cups
  GF.register('cups', {
    base: function (p, o) { p.cyl(0, 0, 1.32, 0.5, 0.8, o.c2, 16); },
    anim: function (p, o, a, lod) {
      var ang = spin(a, 0.5), items = [{ x: 0, y: 0, i: -1 }], i, j;
      for (i = 0; i < 6; i++) items.push({ x: Math.cos(ang + i * TAU / 6) * 0.84, y: Math.sin(ang + i * TAU / 6) * 0.84, i: i });
      byDepth(items, o.rot);
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.i < 0) {
          p.cyl(0, 0, 0.3, 0.8, 2.6, o.c1, 8);
          p.cone(0, 0, 0.3, 2.6, 3.5, o.c0, 8);
          p.ball(0, 0, 3.6, 0.05, o.c1);
          continue;
        }
        p.cyl(it.x, it.y, 0.27, 0.8, 1.7, it.i & 1 ? o.c0 : o.c1, 6, '#fbfaf5');
        for (j = 0; j < 3; j++) {
          if (it.i * 3 + j >= a.n) break;
          var th = -ang * byMode(a, 1.5, 3, 5) + j * TAU / 3 + it.i;
          rider(p, it.x + Math.cos(th) * 0.12, it.y + Math.sin(th) * 0.12, 1.5, a.ids[it.i * 3 + j], lod, face(-Math.cos(th), -Math.sin(th)), BUST);
        }
      }
    },
  });

  // ------------------------------------------------------------- bumper cars
  function posts(o) {
    var mx = o.mx - 0.16, my = o.my - 0.16, fx = RX[o.dir], fy = RY[o.dir];
    return byDepth([[-mx, -my], [mx, -my], [mx, my], [-mx, my]].map(function (q) { return { x: fx(q[0], q[1]), y: fy(q[0], q[1]) }; }), o.rot);
  }
  GF.register('bumper', {
    platform: '#59606e',
    base: function (p, o) {
      p.box(-o.hx + 0.12, -o.hy + 0.12, 0.5, o.hx - 0.12, o.hy - 0.12, 0.62, '#727a88');
      var ps = posts(o);
      for (var i = 0; i < 3; i++) p.box(ps[i].x - 0.06, ps[i].y - 0.06, 0.5, ps[i].x + 0.06, ps[i].y + 0.06, 6.6, o.c0);
    },
    anim: function (p, o, a, lod) {
      var t = a.T * 0.021, items = [], i, fx = RX[o.dir], fy = RY[o.dir];
      for (i = 0; i < 6; i++) {
        var mx = (o.mx - 0.55) * Math.sin(t * (1 + 0.23 * i) + i * 2.1), my = (o.my - 0.5) * Math.sin(t * (1.3 - 0.17 * i) + i * 1.3 + 0.6);
        // (its velocity: the derivative of the two sines)
        var vx = (o.mx - 0.55) * (1 + 0.23 * i) * Math.cos(t * (1 + 0.23 * i) + i * 2.1), vy = (o.my - 0.5) * (1.3 - 0.17 * i) * Math.cos(t * (1.3 - 0.17 * i) + i * 1.3 + 0.6);
        items.push({ x: fx(mx, my), y: fy(mx, my), i: i, f: mface(o, vx, vy) });
      }
      byDepth(items, o.rot);
      for (i = 0; i < 6; i++) {
        var it = items[i];
        p.disc(it.x, it.y, 0.72, 0.24, DARK);
        p.disc(it.x, it.y, 1.0, 0.2, it.i % 3 === 0 ? o.c0 : it.i % 3 === 1 ? o.c1 : o.c2);
        p.line(it.x, it.y, 1, it.x, it.y, 6.5, 'rgba(60,64,78,0.6)', 0.8);
        if (it.i * 2 < a.n) rider(p, it.x - 0.05, it.y, 1.3, a.ids[it.i * 2], lod, it.f, BUST);
        if (it.i * 2 + 1 < a.n) rider(p, it.x + 0.07, it.y + 0.04, 1.3, a.ids[it.i * 2 + 1], lod, it.f, BUST);
      }
    },
    front: function (p, o) {
      var ps = posts(o), q = ps[3], hx = o.hx - 0.16, hy = o.hy - 0.16, i;
      p.box(q.x - 0.06, q.y - 0.06, 0.5, q.x + 0.06, q.y + 0.06, 6.6, o.c0);
      for (i = -2; i <= 2; i++) p.line(hx * i / 2.5, -hy, 6.6, hx * i / 2.5, hy, 6.6, 'rgba(60,64,78,0.35)', 0.7);
      p.path([-hx, -hy, 6.6, hx, -hy, 6.6, hx, hy, 6.6, -hx, hy, 6.6, -hx, -hy, 6.6], o.c0, 3.2);
      p.path([-hx, -hy, 7, hx, -hy, 7, hx, hy, 7, -hx, hy, 7, -hx, -hy, 7], o.c1, 1.6);
    },
  });

  // ------------------------------------------------------------ ferris wheel
  var FR = 2.2, FHUB = 13.4;
  // Two rims a little apart on one axle, tied together where the gondolas hang; the gondolas are small
  // cabins with a roof, their riders looking out over the side.
  var FRIM = 0.13;
  GF.register('ferris', {
    base: function (p, o) { aFrame(p, o, -nearY(o) * 0.5, 1.15, FHUB, o.c1, 3.4); },
    anim: function (p, o, a, lod) {
      var ang = spin(a, 1), fx = RX[o.dir], fy = RY[o.dir], ny = nearY(o), c = p.ctx, i, k, side;
      var rimF = [], rimN = [], inF = [], inN = [], yF = -ny * FRIM, yN = ny * FRIM;
      for (i = 0; i <= 24; i++) {
        var th = ang + i * TAU / 24, mx = Math.cos(th) * FR, z = FHUB + Math.sin(th) * FR * 5, zi = FHUB + Math.sin(th) * FR * 2.75;
        rimF.push(fx(mx, yF), fy(mx, yF), z); rimN.push(fx(mx, yN), fy(mx, yN), z);
        inF.push(fx(mx * 0.55, yF), fy(mx * 0.55, yF), zi); inN.push(fx(mx * 0.55, yN), fy(mx * 0.55, yN), zi);
      }
      if (lod) {
        p.path(rimF, X.shade(o.c0, 0.82), 5);
        p.path(rimN, o.c0, 5);
        for (i = 0; i < 12; i++) {
          var lx = p.sx(rimN[i * 6], rimN[i * 6 + 1]), ly = p.sy(rimN[i * 6], rimN[i * 6 + 1], rimN[i * 6 + 2]);
          c.fillStyle = i & 1 ? o.c2 : o.c0; c.fillRect(lx - 7, ly + 4, 14, 12);
        }
        return;
      }
      var steel = 'rgba(84,90,108,0.9)';
      // the far rim with its spokes
      for (i = 0; i < 12; i++) p.line(fx(0, yF), fy(0, yF), FHUB, rimF[i * 6], rimF[i * 6 + 1], rimF[i * 6 + 2], steel, 1.5);
      p.path(inF, o.c2, 1.3);
      p.path(rimF, X.shade(o.c0, 0.82), 3);
      // the gondolas, those farther from the camera first
      var order = [];
      for (i = 0; i < 12; i++) order.push(i);
      order.sort(function (m, q) { return GF.depth(rimN[m * 6], rimN[m * 6 + 1], p.rot) - GF.depth(rimN[q * 6], rimN[q * 6 + 1], p.rot); });
      for (k = 0; k < 12; k++) {
        i = order[k];
        var gm = Math.cos(ang + i * TAU / 12) * FR, gz = FHUB + Math.sin(ang + i * TAU / 12) * FR * 5, col = i & 1 ? o.c2 : o.c0;
        var x0 = fx(gm - 0.17, -0.1), y0 = fy(gm - 0.17, -0.1), x1 = fx(gm + 0.17, 0.1), y1 = fy(gm + 0.17, 0.1), cx = fx(gm, 0), cy = fy(gm, 0);
        p.line(rimF[i * 6], rimF[i * 6 + 1], gz, rimN[i * 6], rimN[i * 6 + 1], gz, DARK, 1.6);           // the axle it hangs from
        p.line(cx, cy, gz, cx, cy, gz - 0.4, DARK, 1.2);
        // an open tub (its dark top reads as the inside), the riders in it, the roof over them
        p.box(x0, y0, gz - 3.3, x1, y1, gz - 2.3, col, { top: X.shade(col, 0.5) });
        for (side = 0; side < 2; side++) if (i * 2 + side < a.n) GF.rider(p, fx(gm + (side ? 0.08 : -0.08), 0), fy(gm + (side ? 0.08 : -0.08), 0), gz - 2.2, a.ids[i * 2 + side], false, mface(o, 0, ny), BUST);
        p.box(fx(gm - 0.2, -0.13), fy(gm - 0.2, -0.13), gz - 0.6, fx(gm + 0.2, 0.13), fy(gm + 0.2, 0.13), gz - 0.38, X.shade(col, 0.75));
      }
      // the near rim over them
      p.path(inN, o.c2, 1.3);
      for (i = 0; i < 12; i++) p.line(fx(0, yN), fy(0, yN), FHUB, rimN[i * 6], rimN[i * 6 + 1], rimN[i * 6 + 2], steel, 1.5);
      p.path(rimN, o.c0, 3);
    },
    front: function (p, o) {
      var s = nearY(o) * 0.5;
      aFrame(p, o, s, 1.15, FHUB, o.c1, 3.4);
      p.ball(RX[o.dir](0, s), RY[o.dir](0, s), FHUB, 0.09, o.c2);
    },
  });

  // -------------------------------------------------------------- hedge maze
  // A fixed 8 x 8 maze (cells of half a tile), carved once with a seeded walk.
  var MZ = (function () {
    var n = 8, rng = G.makeRng(4177), seen = [], wallE = [], wallS = [], path = [], i;
    for (i = 0; i < n * n; i++) { seen.push(0); wallE.push(1); wallS.push(1); }
    (function carve(cx, cy) {
      seen[cy * n + cx] = 1;
      path.push([cx, cy]);
      var dirs = rng.shuffle([0, 1, 2, 3]);
      for (var k = 0; k < 4; k++) {
        var d = dirs[k], nx = cx + G.DX[d], ny = cy + G.DY[d];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n || seen[ny * n + nx]) continue;
        if (d === 1) wallE[cy * n + cx] = 0; else if (d === 3) wallE[ny * n + nx] = 0;
        else if (d === 2) wallS[cy * n + cx] = 0; else wallS[ny * n + nx] = 0;
        carve(nx, ny);
        path.push([cx, cy]);
      }
    })(0, n - 1);
    return { n: n, wallE: wallE, wallS: wallS, path: path };
  })();
  // Hedges (and the two gate posts) of the maze for a ride facing dir, sorted
  // back to front for view rotation rot: [{x, y, b: [x0, y0, x1, y1], z, c}]
  // (c: 0 hedge, 1 lighter hedge, 2 gate). Every piece is one cell long, so
  // that a visitor in the cell behind it sorts behind it.
  var mazeCache = {};
  function mazeWalls(dir, rot) {
    var key = dir * 4 + rot, walls = mazeCache[key];
    if (walls) return walls;
    var n = MZ.n, s = 3.8 / n, o0 = -1.9, x, y, t = 0.07, i, k;
    walls = mazeCache[key] = [];
    for (y = 0; y < n; y++) {
      for (x = 0; x < n; x++) {
        var x0 = o0 + x * s, y0 = o0 + y * s;
        if (x < n - 1 && MZ.wallE[y * n + x]) walls.push({ x: x0 + s, y: y0 + s / 2, b: [x0 + s - t, y0 - t, x0 + s + t, y0 + s + t], z: 2.3 });
        if (y < n - 1 && MZ.wallS[y * n + x]) walls.push({ x: x0 + s / 2, y: y0 + s, b: [x0 - t, y0 + s - t, x0 + s + t, y0 + s + t], z: 2.3 });
      }
    }
    // outer hedge with a gate in the middle of the side the ride faces
    var E = [[-1.9, -1.9, 1.9, -1.9], [1.9, -1.9, 1.9, 1.9], [-1.9, 1.9, 1.9, 1.9], [-1.9, -1.9, -1.9, 1.9]];
    for (i = 0; i < 4; i++) {
      var e = E[i], gate = i === dir;
      for (k = 0; k < n; k++) {
        var ax = e[0] + (e[2] - e[0]) * k / n, ay = e[1] + (e[3] - e[1]) * k / n, bx = e[0] + (e[2] - e[0]) * (k + 1) / n, by = e[1] + (e[3] - e[1]) * (k + 1) / n;
        if (gate && (k === n / 2 - 1 || k === n / 2)) {
          // a post at the outer end of the opening
          var px = k === n / 2 - 1 ? ax : bx, py = k === n / 2 - 1 ? ay : by;
          walls.push({ x: px, y: py, b: [px - 0.1, py - 0.1, px + 0.1, py + 0.1], z: 4, c: 2 });
          continue;
        }
        walls.push({ x: (ax + bx) / 2, y: (ay + by) / 2, b: [Math.min(ax, bx) - 0.09, Math.min(ay, by) - 0.09, Math.max(ax, bx) + 0.09, Math.max(ay, by) + 0.09], z: 2.7 });
      }
    }
    byDepth(walls, rot);
    for (i = 0; i < walls.length; i++) if (!walls[i].c) walls[i].c = (i * 7) % 3 ? 0 : 1;
    return walls;
  }
  function mazeWall(p, o, w) { p.box(w.b[0], w.b[1], 0.5, w.b[2], w.b[3], w.z, w.c === 2 ? o.c1 : w.c ? X.shade(o.c0, 0.9) : o.c0); }
  var mazeMen = [];
  GF.register('maze', {
    fence: false, platform: '#cdbf96',
    base: function (p, o) {
      var walls = mazeWalls(o.dir, o.rot);
      for (var i = 0; i < walls.length; i++) mazeWall(p, o, walls[i]);
    },
    anim: function (p, o, a, lod) {
      if (!a.n) return;
      var n = MZ.n, s = 3.8 / n, len = MZ.path.length, t = a.run ? a.T * 0.018 : 0, i, k = 0;
      // The visitors walk on the ground between the hedges: they are drawn in
      // depth order together with the hedges, which are painted once more so
      // that the ones in front hide all but head and shoulders.
      for (i = 0; i < a.n; i++) {
        var q = (t + i * 5.37) % (len - 1), c = Math.floor(q), f = q - c, A0 = MZ.path[c], B0 = MZ.path[c + 1];
        var m = mazeMen[i] || (mazeMen[i] = { x: 0, y: 0, d: 0, id: 0, f: 0, w: 0 });
        m.x = -1.9 + (A0[0] + (B0[0] - A0[0]) * f + 0.5) * s; m.y = -1.9 + (A0[1] + (B0[1] - A0[1]) * f + 0.5) * s;
        m.d = dep(m.x, m.y, o.rot); m.id = a.ids[i];
        m.f = face(B0[0] - A0[0], B0[1] - A0[1]); m.w = a.run ? Math.floor(q * 6) & 1 : -1;      // heading and stride
      }
      mazeMen.length = a.n;
      mazeMen.sort(function (u, v) { return u.d - v.d; });
      if (lod) { for (i = 0; i < a.n; i++) rider(p, mazeMen[i].x, mazeMen[i].y, 1.6, mazeMen[i].id, true); return; }
      var walls = mazeWalls(o.dir, o.rot);
      function man(v) { rider(p, v.x, v.y, 0.5, v.id, false, v.f, v.w < 0 ? STAND : WALK, v.w); }       // on his feet, on the ground
      for (i = 0; i < walls.length; i++) {
        while (k < a.n && mazeMen[k].d <= walls[i].d) man(mazeMen[k++]);
        mazeWall(p, o, walls[i]);
      }
      while (k < a.n) man(mazeMen[k++]);
    },
    front: function (p, o) {
      // the flag in the middle, and the beam over the gate
      p.line(0, 0, 0.5, 0, 0, 6.4, '#f6ecd2', 1.4);
      var c = p.ctx, fx = p.sx(0, 0), fy = p.sy(0, 0, 6.4);
      c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx + 10, fy + 3.5); c.lineTo(fx, fy + 7); c.closePath();
      c.fillStyle = o.c2; c.fill();
      var g = 3.8 / MZ.n, ex = G.DX[o.dir] * 1.9, ey = G.DY[o.dir] * 1.9, sx = G.DY[o.dir] * g, sy = G.DX[o.dir] * g;
      p.box(Math.min(ex - sx, ex + sx) - 0.1, Math.min(ey - sy, ey + sy) - 0.1, 3.5, Math.max(ex - sx, ex + sx) + 0.1, Math.max(ey - sy, ey + sy) + 0.1, 4.1, o.c1);
    },
  });

  // ----------------------------------------------------------- haunted house
  var wallQuad = GF.wallQuad;
  function manorWindows(p, o, col, door) {
    for (var f = 0; f < 4; f++) {
      var half = f & 1 ? 1.05 : 1.2, bx = 1.2, by = 1.05;
      if (f === 0) wallQuad(p, o, f, bx, by, -0.26, 0.26, 0.5, 3.4, door);
      wallQuad(p, o, f, bx, by, -half + 0.25, -half + 0.6, 3.9, 5.6, col);
      wallQuad(p, o, f, bx, by, half - 0.6, half - 0.25, 3.9, 5.6, col);
      if (f !== 0) wallQuad(p, o, f, bx, by, -0.17, 0.17, 1.6, 3.3, col);
    }
  }
  function manorTower(p, o) {
    var tx = RX[o.dir](0.72, 0.6), ty = RY[o.dir](0.72, 0.6);
    p.box(tx - 0.36, ty - 0.36, 0.5, tx + 0.36, ty + 0.36, 13, X.shade(o.c1, 0.92));
    p.cone(tx, ty, 0.62, 13, 16.6, o.c0, 4);
    return { x: tx, y: ty };
  }
  GF.register('haunted', {
    fence: false, platform: '#8f9a86',
    base: function (p, o) {
      var fx = RX[o.dir], fy = RY[o.dir], tx = fx(0.72, 0.6), ty = fy(0.72, 0.6), back = dep(tx, ty, o.rot) <= 0;
      // the steps in front of the door: before the house when the door side faces away from the camera
      var stepsNear = dep(fx(0, -1.24), fy(0, -1.24), o.rot) > 0;
      function steps() { p.box(fx(-0.4, -1.42), fy(-0.4, -1.42), 0.5, fx(0.4, -1.05), fy(0.4, -1.05), 0.75, '#b9b2a2'); }
      if (!stepsNear) steps();
      if (back) manorTower(p, o);
      p.box(fx(-1.2, -1.05), fy(-1.2, -1.05), 0.5, fx(1.2, 1.05), fy(1.2, 1.05), 7.2, o.c1);
      manorWindows(p, o, '#3b3550', '#2a2433');
      p.cone(0, 0, 1.82, 7.2, 11.4, o.c0, 4);
      if (!back) manorTower(p, o);
      if (stepsNear) steps();
    },
    anim: function (p, o, a, lod) {
      if (lod) return;
      var busy = a.run || a.n > 0, flick = busy ? (Math.floor(a.t / byMode(a, 9, 5, 3)) * 7919) % 5 : 0;
      if (busy && flick !== 0) manorWindows(p, o, flick > 2 ? o.c2 : X.shade(o.c2, 0.8), '#f6c93a');
      if (!a.run) return;
      // bats circle the tower while a tour is inside
      var tx = RX[o.dir](0.72, 0.6), ty = RY[o.dir](0.72, 0.6), c = p.ctx;
      for (var i = 0, bats = byMode(a, 1, 3, 6); i < bats; i++) {
        var th = a.t * 0.05 + i * (TAU / bats), bx = p.sx(tx + Math.cos(th) * 0.9, ty + Math.sin(th) * 0.9), by = p.sy(tx + Math.cos(th) * 0.9, ty + Math.sin(th) * 0.9, 14 + Math.sin(th * 1.7) * 1.5);
        var fl = Math.sin(a.t * 0.6 + i) * 2;
        c.beginPath(); c.moveTo(bx - 4, by - fl); c.lineTo(bx, by + 1); c.lineTo(bx + 4, by - fl);
        c.strokeStyle = '#2a2433'; c.lineWidth = 1.4; c.stroke();
      }
    },
  });

  // ----------------------------------------------------------- lookout tower
  GF.register('lookout', {
    base: function (p, o) {
      p.cyl(0, 0, 0.72, 0.5, 1.2, '#b9b2a2', 10);
      p.cyl(0, 0, 0.15, 1.2, 41, o.c0, 8);
      p.ball(0, 0, 41.6, 0.09, o.c1);
    },
    anim: function (p, o, a, lod) {
      var u = a.u, z = !a.run ? 1.3 : u < 0.3 ? 1.3 + 32 * smooth(u / 0.3) : u > 0.7 ? 1.3 + 32 * smooth((1 - u) / 0.3) : 33.3;
      var ang = a.run ? a.T * 0.012 : 0, i, th, x, y;
      p.cyl(0, 0, 0.66, z, z + 0.5, o.c1, 12, o.c2);
      for (i = 0; i < a.n; i++) {
        th = ang + i * TAU / 16; x = Math.cos(th) * 0.5; y = Math.sin(th) * 0.5;
        if (dep(x, y, o.rot) <= 0) rider(p, x, y, z + 1.1, a.ids[i], lod, face(x, y), BUST);        // (behind the mast: head and shoulders over the rail)
      }
      p.cyl(0, 0, 0.15, z + 0.5, z + 2.9, o.c0, 8);
      for (i = 0; i < a.n; i++) {
        th = ang + i * TAU / 16; x = Math.cos(th) * 0.5; y = Math.sin(th) * 0.5;
        if (dep(x, y, o.rot) > 0) rider(p, x, y, z + 1.1, a.ids[i], lod, face(x, y), SIT);         // on the bench round the cabin, looking out
      }
      p.cyl(0, 0, 0.7, z + 2.9, z + 3.3, o.c1, 12);
      p.cone(0, 0, 0.7, z + 3.3, z + 4.3, o.c1, 12);
      if (z + 4.3 < 40) p.cyl(0, 0, 0.15, z + 3.6, Math.min(41, z + 7), o.c0, 8);
    },
  });

  // ----------------------------------------------------------- swinging ship
  var HULL = [[-2.15, -9.3], [-1.5, -10.8], [1.5, -10.8], [2.15, -9.3], [1.3, -13.1], [-1.3, -13.1]], SHIP_TOP = 17;
  GF.register('ship', {
    base: function (p, o) { aFrame(p, o, -nearY(o) * 0.62, 1.55, SHIP_TOP, o.c2, 3.2); },
    anim: function (p, o, a, lod) {
      var th = byMode(a, 0.95, 1.25, 1.45) * swell(a) * Math.sin(a.T * TAU / a.ct), cs = Math.cos(th), sn = Math.sin(th);
      var fx = RX[o.dir], fy = RY[o.dir], s = nearY(o), i;
      function pt(out, lx, lz, my) {
        var mx = (lx * 5 * cs - lz * sn) / 5;
        out.push(fx(mx, my), fy(mx, my), SHIP_TOP + lx * 5 * sn + lz * cs);
      }
      function hull(my, col) {
        var pts = [];
        for (var k = 0; k < HULL.length; k++) pt(pts, HULL[k][0], HULL[k][1], my);
        p.poly(pts, col);
      }
      var arm = [];
      pt(arm, -1.1, -10.8, 0); pt(arm, 0, 0, 0); pt(arm, 1.1, -10.8, 0);
      p.path(arm, STEEL, 2.4);
      hull(-s * 0.42, X.shade(o.c0, 0.7));
      for (var side = -1; side <= 1; side += 2) {
        for (i = 0; i < 10; i++) {
          var idx = i * 2 + (side > 0 ? 1 : 0);
          if (idx >= a.n) continue;
          var q = [];
          pt(q, -1.25 + i * 0.278, -10.7, side * s * 0.2);
          rider(p, q[0], q[1], q[2], a.ids[idx], lod, mface(o, i < 5 ? 1 : -1, 0), BUST);
        }
      }
      hull(s * 0.42, o.c0);
      var top = [];
      pt(top, -2.15, -9.3, s * 0.42); pt(top, -1.5, -10.8, s * 0.42); pt(top, 1.5, -10.8, s * 0.42); pt(top, 2.15, -9.3, s * 0.42);
      p.path(top, o.c1, 2);
    },
    front: function (p, o) {
      var s = nearY(o) * 0.62;
      aFrame(p, o, s, 1.55, SHIP_TOP, o.c2, 3.2);
      p.ball(RX[o.dir](0, s), RY[o.dir](0, s), SHIP_TOP, 0.08, o.c1);
    },
  });

  // -------------------------------------------------------------- chair swing
  GF.register('swing', {
    base: function (p, o) { p.cyl(0, 0, 0.5, 0.5, 1.5, o.c2, 10); },
    anim: function (p, o, a, lod) {
      // (the chairs swing out as far as the fence, 1.43 tiles from the middle, and no farther: huts stand beyond it)
      var v = plateau(a, 0.22), ang = spin(a, 1), top = 13 + 1.6 * v, out = 0.1 + 0.48 * v, i, c = p.ctx;
      var r1 = 0.8 + Math.sin(out) * 1.15, z1 = top - Math.cos(out) * 5.75, items = [];
      for (i = 0; i < 20; i++) {
        var th = ang + i * TAU / 20;
        items.push({ x: Math.cos(th) * r1, y: Math.sin(th) * r1, cx: Math.cos(th) * 0.8, cy: Math.sin(th) * 0.8, i: i });
      }
      byDepth(items, o.rot);
      var col = false;
      for (i = 0; i < 20; i++) {
        var it = items[i];
        if (!col && it.d > 0) { p.cyl(0, 0, 0.2, 1.5, top, o.c2, 8); col = true; }
        if (!lod) p.line(it.cx, it.cy, top, it.x, it.y, z1 + 1, 'rgba(70,74,90,0.7)', 0.8);
        // the chair: a seat with a back; its rider sits in it
        var hx = p.sx(it.x, it.y), hy = p.sy(it.x, it.y, z1);
        c.fillStyle = DARK;
        if (lod) c.fillRect(hx - 2, hy - 3, 4, 3);
        else { c.fillRect(hx - 3.4, hy - 1.6, 6.8, 2.2); c.fillRect(hx - 3.4, hy - 6.5, 1.1, 5.4); c.fillRect(hx + 2.3, hy - 6.5, 1.1, 5.4); }
        if (it.i < a.n) rider(p, it.x, it.y, z1 + 0.15, a.ids[it.i], lod, face(-it.y, it.x), SIT);
      }
      if (!col) p.cyl(0, 0, 0.2, 1.5, top, o.c2, 8);
      p.cyl(0, 0, 0.93, top, top + 1.3, o.c0, 12);
      GF.stripedCone(p, 0, 0, 0.98, top + 1.3, top + 4, 10, o.c1, o.c0);
      p.ball(0, 0, top + 4.2, 0.06, o.c2);
    },
  });

  // ---------------------------------------------------------- motion theatre
  GF.register('simulator', {
    fence: false, platform: '#bfc4cc',
    base: function (p, o) {
      var fx = RX[o.dir], fy = RY[o.dir];
      p.box(fx(-0.45, -0.98), fy(-0.45, -0.98), 0.5, fx(0.45, -0.62), fy(0.45, -0.62), 1.6, o.c2);       // boarding steps (trim colour)
    },
    anim: function (p, o, a, lod) {
      var e = (a.run ? Math.sin(Math.PI * a.u) : 0) * byMode(a, 0.6, 1, 1.45), t = a.T * byMode(a, 0.8, 1, 1.25), fx = RX[o.dir], fy = RY[o.dir], i;
      var pitch = e * 1.0 * Math.sin(t * 0.21), roll = e * 0.7 * Math.sin(t * 0.33 + 1), heave = e * 0.5 * Math.sin(t * 0.17);
      var C = [[-1.15, -0.6], [1.15, -0.6], [1.15, 0.6], [-1.15, 0.6]], B = [], k;
      for (i = 0; i < 4; i++) {
        var zb = 2.4 + heave + pitch * (C[i][0] / 1.15) + roll * (C[i][1] / 0.6);
        B.push([fx(C[i][0], C[i][1]), fy(C[i][0], C[i][1]), zb]);
        if (!lod) p.line(fx(C[i][0] * 0.7, C[i][1] * 0.7), fy(C[i][0] * 0.7, C[i][1] * 0.7), 0.5, B[i][0], B[i][1], zb, STEEL, 2.6);
      }
      var H = 4.3;
      for (i = 0; i < 4; i++) {
        k = (i + 1) & 3;
        var nx = (B[i][0] + B[k][0]) / 2, ny = (B[i][1] + B[k][1]) / 2;
        if (dep(nx, ny, o.rot) <= 0) continue;
        p.face([B[i][0], B[i][1], B[i][2], B[k][0], B[k][1], B[k][2], B[k][0], B[k][1], B[k][2] + H, B[i][0], B[i][1], B[i][2] + H], o.c0);
        p.poly([B[i][0], B[i][1], B[i][2] + 1.5, B[k][0], B[k][1], B[k][2] + 1.5, B[k][0], B[k][1], B[k][2] + 2.5, B[i][0], B[i][1], B[i][2] + 2.5], o.c1);
      }
      p.poly([B[0][0], B[0][1], B[0][2] + H, B[1][0], B[1][1], B[1][2] + H, B[2][0], B[2][1], B[2][2] + H, B[3][0], B[3][1], B[3][2] + H], X.shade(o.c0, 1.02));
      if (a.run && !lod && Math.floor(a.t / 8) % 2) p.ball(fx(0, 0), fy(0, 0), B[0][2] + H + 0.5, 0.05, '#e8483f');
    },
  });

  // ------------------------------------------------------------ star spinner
  GF.register('spinner', {
    base: function (p, o) { p.frustum(0, 0, 0.6, 0.3, 0.5, 4.6, o.c2, 8); },
    anim: function (p, o, a, lod) {
      var v = plateau(a, 0.2), tilt = byMode(a, 0.5, 0.78, 0.98) * v, ang = spin(a, 1), ct = Math.cos(tilt), st = Math.sin(tilt), items = [{ x: 0, y: 0, i: -1 }], i;
      for (i = 0; i < 8; i++) {
        var th = ang + i * TAU / 8, r = 1.18;
        items.push({ x: r * Math.cos(th) * ct, y: r * Math.sin(th), z: 6.6 + 5 * r * Math.cos(th) * st, i: i });
      }
      byDepth(items, o.rot);
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.i < 0) { p.cyl(0, 0, 0.16, 4.6, 6.6, o.c2, 6); p.ball(0, 0, 6.8, 0.13, o.c1); continue; }
        p.line(0, 0, 6.6, it.x, it.y, it.z, o.c1, 2.4);
        p.disc(it.x, it.y, it.z, 0.2, it.i & 1 ? o.c0 : o.c2);
        if (it.i * 2 < a.n) rider(p, it.x - 0.06, it.y, it.z + 0.2, a.ids[it.i * 2], lod, face(it.x, it.y), SIT);
        if (it.i * 2 + 1 < a.n) rider(p, it.x + 0.06, it.y + 0.05, it.z + 0.2, a.ids[it.i * 2 + 1], lod, face(it.x, it.y), SIT);
      }
    },
  });

  // --------------------------------------------------------------- drop tower
  GF.register('drop', {
    base: function (p, o) {
      p.box(-0.26, -0.26, 0.5, 0.26, 0.26, 45, o.c1);
      for (var z = 6; z < 44; z += 7) p.box(-0.27, -0.27, z, 0.27, 0.27, z + 1.4, o.c0);
      p.box(-0.42, -0.42, 45, 0.42, 0.42, 46.4, o.c0);
      p.ball(0, 0, 46.9, 0.07, o.c2);
    },
    anim: function (p, o, a, lod) {
      var uc = a.run ? frac(Math.min(a.u, 0.9999) * a.cycles) : 1, z, q;
      if (uc < 0.55) z = 1.2 + 40 * smooth(uc / 0.55);
      else if (uc < 0.72) z = 41.2;
      else if (uc < 0.82) { q = (uc - 0.72) / 0.1; z = 41.2 - 36 * q * q; }
      else z = 1.2 + 4 * (1 - smooth((uc - 0.82) / 0.18));
      p.box(-0.64, -0.64, z, 0.64, 0.64, z + 0.9, o.c0);
      p.box(-0.42, -0.42, z + 0.9, 0.42, 0.42, z + 2.8, o.c2);
      for (var s = 0; s < 4; s++) {
        var nx = G.DX[s], ny = G.DY[s];
        if (dep(nx, ny, o.rot) <= 0) continue;
        for (var j = 0; j < 3; j++) {
          if (s * 3 + j >= a.n) break;
          var off = (j - 1) * 0.3;
          rider(p, nx * 0.54 + (nx ? 0 : off), ny * 0.54 + (ny ? 0 : off), z + 1.0, a.ids[s * 3 + j], lod, s, SIT);
        }
      }
    },
  });

  // ---------------------------------------------------------- giant pendulum
  // The arm swings across the DIAGONAL of the footprint, the longest way a
  // 3 x 3 plot offers, so that even at the top of its swing the ring stays
  // within about half a tile of the fence instead of sweeping two tiles out
  // over the neighbours. Model coordinates: s along the swing, a along the
  // axle (tiles), z in zu.
  var PTOP = 16, PARM = 13, PMAX = 1.15, PLEG = 1.05, PAXLE = 0.9, PRING = 0.7;
  function pendX(o, s, a) { return RX[o.dir]((s + a) * Math.SQRT1_2, (a - s) * Math.SQRT1_2); }
  function pendY(o, s, a) { return RY[o.dir]((s + a) * Math.SQRT1_2, (a - s) * Math.SQRT1_2); }
  /** +1 / -1: the end of the axle that is nearer the camera; 0 when the axle lies across the screen. */
  function pendNear(o) { var d = dep(pendX(o, 0, 1), pendY(o, 0, 1), o.rot); return d > 0.01 ? 1 : d < -0.01 ? -1 : 0; }
  function pendFrame(p, o, a, col) {
    var x0 = pendX(o, -PLEG, a), y0 = pendY(o, -PLEG, a), x1 = pendX(o, PLEG, a), y1 = pendY(o, PLEG, a), tx = pendX(o, 0, a), ty = pendY(o, 0, a), h = 0.5 + (PTOP - 0.5) * 0.45;
    p.line(x0, y0, 0.5, tx, ty, PTOP, col, 3.6);
    p.line(x1, y1, 0.5, tx, ty, PTOP, col, 3.6);
    p.line(x0 + (tx - x0) * 0.45, y0 + (ty - y0) * 0.45, h, x1 + (tx - x1) * 0.45, y1 + (ty - y1) * 0.45, h, col, 2.2);
  }
  GF.register('pendulum', {
    base: function (p, o) {
      var n = pendNear(o);
      if (n) pendFrame(p, o, -n * PAXLE, o.c0);
      else { pendFrame(p, o, -PAXLE, o.c0); pendFrame(p, o, PAXLE, o.c0); }
    },
    anim: function (p, o, a, lod) {
      // (PMAX is as far as the plot allows: the wild mode swings as high, quicker, and spins its ring harder)
      var th = PMAX * byMode(a, 0.72, 1, 1) * (a.run ? Math.pow(Math.sin(Math.PI * a.u), 0.7) : 0) * Math.sin(a.T * TAU / a.ct), ct = Math.cos(th), st = Math.sin(th);
      var hs = PARM * st / 5, hz = PTOP - PARM * ct, sp = a.run ? a.T * byMode(a, 0.03, 0.05, 0.085) : 0, hx = pendX(o, hs, 0), hy = pendY(o, hs, 0), items = [{ x: hx, y: hy, i: -1 }], i, ring = [];
      for (i = 0; i < 16; i++) {
        var ph = sp + i * TAU / 16, s = hs + PRING * Math.cos(ph) * ct, ax = PRING * Math.sin(ph);
        var it = { x: pendX(o, s, ax), y: pendY(o, s, ax), z: hz + 5 * PRING * Math.cos(ph) * st, i: i };
        items.push(it);
        ring.push(it.x, it.y, it.z);
      }
      ring.push(ring[0], ring[1], ring[2]);
      p.line(0, 0, PTOP, hx, hy, hz, o.c2, 4.2);
      p.path(ring, o.c1, 2.4);
      byDepth(items, o.rot);
      for (i = 0; i < items.length; i++) {
        var q = items[i];
        if (q.i < 0) { p.ball(q.x, q.y, hz, 0.13, o.c1); continue; }
        if (!lod) p.line(hx, hy, hz, q.x, q.y, q.z, 'rgba(70,74,90,0.6)', 0.9);
        if (q.i < a.n) rider(p, q.x, q.y, q.z + 0.2, a.ids[q.i], lod, face(q.x - hx, q.y - hy), SIT);
      }
    },
    front: function (p, o) {
      var n = pendNear(o);
      if (n) pendFrame(p, o, n * PAXLE, o.c0);
      p.line(pendX(o, 0, -PAXLE), pendY(o, 0, -PAXLE), PTOP, pendX(o, 0, PAXLE), pendY(o, 0, PAXLE), PTOP, o.c2, 3);
      p.ball(pendX(o, 0, n ? n * PAXLE : PAXLE), pendY(o, 0, n ? n * PAXLE : PAXLE), PTOP, 0.09, o.c1);
      if (!n) p.ball(pendX(o, 0, -PAXLE), pendY(o, 0, -PAXLE), PTOP, 0.09, o.c1);
    },
  });
})();
