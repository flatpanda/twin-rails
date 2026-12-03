// 43-flatrides-more.ui.js -- pictures and animation of the ten flat rides of
// 43-flatrides-more.js, in the flat look of 42-flatrides.ui.js: each type
// registers {base, anim, front} with G.rides.gfx, drawn with the iso pen
// only (no bitmaps). Lift Hill Tycoon's ride art (src/14_rideart.js) was a
// shape reference only; nothing is copied from it.
// UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, X = G.gfx, GF = G.rides.gfx;
  var rider = GF.rider, dep = GF.depth, RX = GF.RX, RY = GF.RY, TAU = Math.PI * 2;
  var SIT = GF.SIT, BUST = GF.BUST;
  var STEEL = '#aab3bf', DARK = '#4a4f5c', CREAM = '#fbfaf5';

  function smooth(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  function frac(x) { return x - Math.floor(x); }
  /** Rotation angle of a ride turning `turns` times per cycle, with soft start and stop. */
  function spin(a, turns) { return a.run ? GF.ease(a.u, 0.12) * a.cycles * turns * TAU * (a.back ? -1 : 1) : 0; }
  function byMode(a, mild, normal, wild) { return a.wild > 0 ? wild : a.wild < 0 ? mild : normal; }
  /** 0 -> 1 -> 0 over the run, flat in the middle. */
  function plateau(a, r) { var u = a.u; return !a.run ? 0 : u < r ? smooth(u / r) : u > 1 - r ? smooth((1 - u) / r) : 1; }
  function swell(a) { return a.run ? Math.pow(Math.sin(Math.PI * a.u), 0.6) : 0; }
  /** Map direction (0..3) of a heading in footprint space: which way a rider looks. */
  function face(hx, hy) { return Math.abs(hx) > Math.abs(hy) ? (hx > 0 ? 1 : 3) : (hy > 0 ? 2 : 0); }
  function mface(o, hx, hy) { return face(RX[o.dir](hx, hy), RY[o.dir](hx, hy)); }
  function byDepth(items, rot) {
    for (var i = 0; i < items.length; i++) items[i].d = dep(items[i].x, items[i].y, rot);
    items.sort(function (m, q) { return m.d - q.d; });
    return items;
  }
  /** +1 / -1: which side of the model's y axis faces the camera. */
  function nearY(o) { return dep(RX[o.dir](0, 1), RY[o.dir](0, 1), o.rot) > 0 ? 1 : -1; }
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
  /**
   * Index of the named mode of the run being drawn (types with a modeTable): the animation state
   * names it when it carries `a.mode`; otherwise it is the mode whose cycle length the run has
   * (each named mode of these types has a cycle of its own length).
   */
  function modeIndex(a, o) {
    var tb = o.type.modeTable;
    if (!tb) return 0;
    var ids = Object.keys(tb), i;
    if (a.mode && tb[a.mode]) return ids.indexOf(a.mode);
    for (i = 0; i < ids.length; i++) if (Math.abs((tb[ids[i]].cycleTicks || o.type.cycleTicks) - a.ct) < 1) return i;
    return Math.max(0, ids.indexOf(o.type.modeDefault));
  }

  // ------------------------------------------------------------ crookedHouse
  // A cottage that leans: every wall is sheared along the model x axis, the roof leans further.
  var CH = { bx: 1.05, by: 0.95, z0: 0.5, z1: 6.2, lean: 0.42, roof: 9 };
  /** Model point on wall f (0 N, 1 E, 2 S, 3 W) at s (-1..1 along it) and height z. */
  function chPt(f, s, z) {
    var sh = CH.lean * (z - CH.z0) / (CH.z1 - CH.z0), x, y;
    if (f === 0) { x = s * CH.bx; y = -CH.by; } else if (f === 2) { x = -s * CH.bx; y = CH.by; }
    else if (f === 1) { x = CH.bx; y = s * CH.by; } else { x = -CH.bx; y = -s * CH.by; }
    return [x + sh, y, z];
  }
  function chQuad(p, o, f, s0, s1, z0, z1, col, shade) {
    var fx = RX[o.dir], fy = RY[o.dir], q = [chPt(f, s0, z0), chPt(f, s1, z0), chPt(f, s1, z1), chPt(f, s0, z1)], pts = [];
    for (var i = 0; i < 4; i++) pts.push(fx(q[i][0], q[i][1]), fy(q[i][0], q[i][1]), q[i][2]);
    if (shade) p.face(pts, col); else p.poly(pts, col);
  }
  function chFaces(o) {
    var out = [];
    for (var f = 0; f < 4; f++) if (dep(RX[o.dir](G.DX[f], G.DY[f]), RY[o.dir](G.DX[f], G.DY[f]), o.rot) > 0) out.push(f);
    return out;
  }
  function chWindows(p, o, glass, door) {
    var fs = chFaces(o);
    for (var k = 0; k < fs.length; k++) {
      var f = fs[k];
      if (f === 0) chQuad(p, o, 0, -0.18, 0.22, 0.5, 3.6, door);
      chQuad(p, o, f, -0.75, -0.4, 3.4, 5.0, glass);
      chQuad(p, o, f, 0.45, 0.78, 3.0, 4.7, glass);           // (not level with the other: nothing here is)
      if (f !== 0) chQuad(p, o, f, -0.2, 0.15, 1.2, 2.6, glass);
    }
  }
  GF.register('crookedHouse', {
    fence: false, platform: '#9cc47a',
    base: function (p, o) {
      var fx = RX[o.dir], fy = RY[o.dir], fs = chFaces(o), i;
      for (i = 0; i < fs.length; i++) chQuad(p, o, fs[i], -1, 1, CH.z0, CH.z1, o.c0, true);
      chWindows(p, o, '#3b4a5c', o.c2);
      // the roof: a pyramid whose top leans past the walls
      var top = [CH.lean * 2.2, 0.15, CH.roof], cs = [chPt(0, -1.12, CH.z1), chPt(0, 1.12, CH.z1), chPt(2, -1.12, CH.z1), chPt(2, 1.12, CH.z1)];
      var ring = [[cs[0][0] - 0.12, cs[0][1] - 0.12], [cs[1][0] + 0.12, cs[1][1] - 0.12], [cs[2][0] + 0.12, cs[2][1] + 0.12], [cs[3][0] - 0.12, cs[3][1] + 0.12]], faces = [];
      for (i = 0; i < 4; i++) {
        var a0 = ring[i], b0 = ring[(i + 1) & 3];
        faces.push({ a: a0, b: b0, d: dep(fx(a0[0] + b0[0], a0[1] + b0[1]), fy(a0[0] + b0[0], a0[1] + b0[1]), o.rot) });
      }
      faces.sort(function (m, q) { return m.d - q.d; });
      for (i = 0; i < 4; i++) {
        var A = faces[i].a, B = faces[i].b;
        p.face([fx(A[0], A[1]), fy(A[0], A[1]), CH.z1, fx(B[0], B[1]), fy(B[0], B[1]), CH.z1, fx(top[0], top[1]), fy(top[0], top[1]), top[2]], o.c1);
      }
      // a chimney that leans the other way
      var cx = fx(-0.55, 0.3), cy = fy(-0.55, 0.3);
      p.box(cx - 0.12, cy - 0.12, CH.z1 + 0.6, cx + 0.12, cy + 0.12, CH.roof - 0.4, o.c2);
    },
    anim: function (p, o, a, lod) {
      if (lod) return;
      var busy = a.run || a.n > 0;
      if (busy && Math.floor(a.t / 7) % 3 === 0) chWindows(p, o, '#f6d35b', '#f6c93a');
      if (!a.run) return;
      // smoke from the chimney, drifting the way the house leans
      var cx = RX[o.dir](-0.55, 0.3), cy = RY[o.dir](-0.55, 0.3);
      for (var i = 0; i < 3; i++) {
        var q = frac(a.T / 90 + i / 3);
        p.ball(cx + RX[o.dir](q * 0.5, 0), cy + RY[o.dir](q * 0.5, 0), CH.roof + q * 4, 0.05 + q * 0.07, q < 0.5 ? '#c9ccd3' : '#e4e6ea');
      }
    },
  });

  // -------------------------------------------------------------- spaceRings
  // Four gyroscopes, one rider each: an outer hoop turning about the vertical, an inner one about
  // the outer hoop's horizontal axis, the rider strapped in the middle.
  var SR_POS = [[-0.68, -0.68], [0.68, -0.68], [0.68, 0.68], [-0.68, 0.68]], SR_Z = 4.6, SR_R = 0.44;
  function hoop(p, cx, cy, r, phi, th, col, w) {
    var pts = [], cp = Math.cos(phi), sp = Math.sin(phi), st = Math.sin(th), ct = Math.cos(th);
    for (var k = 0; k <= 16; k++) {
      var t = k * TAU / 16, x = r * Math.cos(t), y = -r * Math.sin(t) * st, z = r * Math.sin(t) * ct;
      pts.push(cx + x * cp - y * sp, cy + x * sp + y * cp, SR_Z + z * 5);
    }
    p.path(pts, col, w);
  }
  GF.register('spaceRings', {
    platform: '#c9ced6',
    base: function (p, o) { p.cyl(0, 0, 0.32, 0.5, 1.2, o.c2, 8); },
    anim: function (p, o, a, lod) {
      var ang = spin(a, 1), units = [], i;
      for (i = 0; i < 4; i++) {
        var q = SR_POS[i];
        units.push({ x: RX[o.dir](q[0], q[1]), y: RY[o.dir](q[0], q[1]), i: i });
      }
      byDepth(units, o.rot);
      for (i = 0; i < 4; i++) {
        var u = units[i], phi = ang * 1.3 + u.i, th = a.run ? ang * 0.9 + u.i * 0.7 : 0.6;
        // the stand: two posts carrying the outer hoop's pivots
        p.line(u.x - 0.3, u.y, 0.5, u.x - 0.3, u.y, SR_Z, STEEL, 2);
        if (!lod) p.line(u.x + 0.3, u.y, 0.5, u.x + 0.3, u.y, SR_Z, STEEL, 2);
        hoop(p, u.x, u.y, SR_R, phi, 0, o.c0, lod ? 2 : 2.6);
        if (u.i < a.n) rider(p, u.x, u.y, SR_Z - 0.9, a.ids[u.i], lod, face(Math.cos(phi), Math.sin(phi)), SIT);
        if (!lod) hoop(p, u.x, u.y, SR_R * 0.78, phi, th, o.c1, 2);
      }
    },
  });

  // ------------------------------------------------------------------ circus
  GF.register('circus', {
    fence: false, platform: '#d8c79a',
    base: function (p, o) {
      // the tent wall in stripes, the entrance flap on the side the ride faces
      var n = 16, rg = X.ring(0, 0, 1.3, n, 0.5), faces = [], i;
      for (i = 0; i < n; i++) {
        var A = rg[i], B = rg[(i + 1) % n];
        if (dep(A[0] + B[0], A[1] + B[1], o.rot) > 0) faces.push({ a: A, b: B, c: i & 1 ? o.c1 : o.c0, d: dep(A[0] + B[0], A[1] + B[1], o.rot) });
      }
      faces.sort(function (m, q) { return m.d - q.d; });
      for (i = 0; i < faces.length; i++) p.face([faces[i].a[0], faces[i].a[1], 0.5, faces[i].b[0], faces[i].b[1], 0.5, faces[i].b[0], faces[i].b[1], 4.2, faces[i].a[0], faces[i].a[1], 4.2], faces[i].c);
      var dx = G.DX[o.dir], dy = G.DY[o.dir];
      if (dep(dx, dy, o.rot) > 0) {
        var sx = -dy, sy = dx;
        p.poly([dx * 1.31 - sx * 0.3, dy * 1.31 - sy * 0.3, 0.5, dx * 1.31 + sx * 0.3, dy * 1.31 + sy * 0.3, 0.5, dx * 1.31, dy * 1.31, 3.4], '#3a2a30');
      }
      GF.stripedCone(p, 0, 0, 1.42, 4.2, 9.2, n, o.c0, o.c1);
      p.line(0, 0, 9.2, 0, 0, 10.6, DARK, 1.2);
    },
    anim: function (p, o, a, lod) {
      if (lod) return;
      // the pennant on the king pole, and pennants round the eaves while a show is on
      var c = p.ctx, fl = Math.sin(a.t * 0.15) * 1.5, px = p.sx(0, 0), py = p.sy(0, 0, 10.6);
      c.beginPath(); c.moveTo(px, py); c.lineTo(px + 9, py + 2 + fl); c.lineTo(px, py + 5); c.closePath();
      c.fillStyle = o.c2; c.fill();
      if (!a.run && !a.n) return;
      for (var i = 0; i < 8; i++) {
        var th = i * TAU / 8, x = Math.cos(th) * 1.42, y = Math.sin(th) * 1.42;
        if (dep(x, y, o.rot) <= 0) continue;
        var on = (Math.floor(a.t / 10) + i) & 1;
        p.ball(x, y, 4.5, 0.05, on ? o.c2 : CREAM);
      }
    },
  });

  // ------------------------------------------------------------------- twist
  // Three arms turn one way; at the end of each, a cross of three cars turns the other way.
  GF.register('twist', {
    base: function (p, o) { p.cyl(0, 0, 1.3, 0.5, 0.75, o.c2, 16); },
    anim: function (p, o, a, lod) {
      var ang = spin(a, 1), lift = plateau(a, 0.25), items = [{ x: 0, y: 0, i: -1 }], i, j, k = 0;
      for (i = 0; i < 3; i++) {
        var th = ang + i * TAU / 3, hx = Math.cos(th) * 0.78, hy = Math.sin(th) * 0.78;
        for (j = 0; j < 3; j++) {
          var sub = -ang * 2.2 + j * TAU / 3 + i;
          items.push({ x: hx + Math.cos(sub) * 0.36, y: hy + Math.sin(sub) * 0.36, hx: hx, hy: hy, i: k++, f: face(-Math.sin(sub), Math.cos(sub)) });
        }
      }
      byDepth(items, o.rot);
      var zc = 1.4 + 1.2 * lift;
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.i < 0) {
          p.cyl(0, 0, 0.22, 0.75, 4.2, o.c1, 8);
          for (j = 0; j < 3; j++) { var t2 = ang + j * TAU / 3; p.line(0, 0, 4, Math.cos(t2) * 0.78, Math.sin(t2) * 0.78, zc + 0.8, STEEL, 2.4); }
          p.cone(0, 0, 0.42, 4.2, 5.6, o.c0, 8);
          continue;
        }
        if (!lod) p.line(it.hx, it.hy, zc + 0.8, it.x, it.y, zc + 0.4, STEEL, 1.4);
        p.cyl(it.x, it.y, 0.17, zc - 0.4, zc + 0.5, it.i % 3 === 0 ? o.c0 : o.c1, 6, CREAM);
        if (it.i * 2 < a.n) rider(p, it.x - 0.05, it.y, zc + 0.3, a.ids[it.i * 2], lod, it.f, BUST);
        if (it.i * 2 + 1 < a.n) rider(p, it.x + 0.05, it.y + 0.04, zc + 0.3, a.ids[it.i * 2 + 1], lod, it.f, BUST);
      }
    },
  });

  // --------------------------------------------------------------- scrambler
  // Three low arms, four single seats on a turning cross at the end of each; the seats pass
  // close to each other at the middle.
  GF.register('scrambler', {
    platform: '#d6cfbf',
    base: function (p, o) { p.disc(0, 0, 0.52, 1.3, X.shade(o.c2, 0.9)); },
    anim: function (p, o, a, lod) {
      var ang = spin(a, 1), items = [{ x: 0, y: 0, i: -1 }], i, j, k = 0;
      for (i = 0; i < 3; i++) {
        var th = ang + i * TAU / 3, hx = Math.cos(th) * 0.74, hy = Math.sin(th) * 0.74;
        for (j = 0; j < 4; j++) {
          var sub = -ang * 1.9 + j * TAU / 4 + i * 0.5;
          items.push({ x: hx + Math.cos(sub) * 0.4, y: hy + Math.sin(sub) * 0.4, hx: hx, hy: hy, i: k++, f: face(Math.cos(sub), Math.sin(sub)) });
        }
      }
      byDepth(items, o.rot);
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.i < 0) {
          p.cyl(0, 0, 0.2, 0.5, 3.4, o.c1, 8);
          for (j = 0; j < 3; j++) { var t2 = ang + j * TAU / 3; p.line(0, 0, 3, Math.cos(t2) * 0.74, Math.sin(t2) * 0.74, 1.9, o.c1, 2.6); }
          p.ball(0, 0, 3.6, 0.12, o.c0);
          continue;
        }
        if (!lod) p.line(it.hx, it.hy, 1.9, it.x, it.y, 1.3, STEEL, 1.3);
        p.box(it.x - 0.12, it.y - 0.12, 0.8, it.x + 0.12, it.y + 0.12, 1.4, it.i & 1 ? o.c0 : o.c2);
        if (it.i < a.n) rider(p, it.x, it.y, 1.3, a.ids[it.i], lod, it.f, BUST);
      }
    },
  });

  // ------------------------------------------------------------ inverterShip
  // A short boat on a stiff arm: it swings higher every pass and, in the standard and wild modes,
  // right over the top.
  var IV_TOP = 8.2, IV_HULL = [[-1.15, -4.9], [-0.8, -5.9], [0.8, -5.9], [1.15, -4.9], [0.7, -6.9], [-0.7, -6.9]];
  GF.register('inverterShip', {
    base: function (p, o) { aFrame(p, o, -nearY(o) * 0.62, 1.35, IV_TOP, o.c2, 3.4); },
    anim: function (p, o, a, lod) {
      var th = byMode(a, 0.62, 1.12, 1.32) * Math.PI * swell(a) * Math.sin(a.T * TAU / a.ct), cs = Math.cos(th), sn = Math.sin(th);
      var fx = RX[o.dir], fy = RY[o.dir], s = nearY(o), i, side;
      function pt(out, lx, lz, my) {
        var mx = (lx * 5 * cs - lz * sn) / 5;
        out.push(fx(mx, my), fy(mx, my), IV_TOP + lx * 5 * sn + lz * cs);
      }
      function hull(my, col) {
        var pts = [];
        for (var k = 0; k < IV_HULL.length; k++) pt(pts, IV_HULL[k][0], IV_HULL[k][1], my);
        p.poly(pts, col);
      }
      var arm = [], cw = [];
      pt(arm, -0.55, -5.9, 0); pt(arm, 0, 0, 0); pt(arm, 0.55, -5.9, 0);
      p.path(arm, STEEL, 2.6);
      pt(cw, 0, 0, 0); pt(cw, 0, 3.2, 0);
      p.line(cw[0], cw[1], cw[2], cw[3], cw[4], cw[5], STEEL, 2.6);
      p.ball(cw[3], cw[4], cw[5], 0.16, DARK);                     // the counterweight
      hull(-s * 0.36, X.shade(o.c0, 0.7));
      for (side = -1; side <= 1; side += 2) {
        for (i = 0; i < 6; i++) {
          var idx = i * 2 + (side > 0 ? 1 : 0);
          if (idx >= a.n) continue;
          var q = [];
          pt(q, -0.65 + i * 0.26, -5.8, side * s * 0.17);
          rider(p, q[0], q[1], q[2], a.ids[idx], lod, mface(o, i < 3 ? 1 : -1, 0), BUST);
        }
      }
      hull(s * 0.36, o.c0);
      var top = [];
      pt(top, -1.15, -4.9, s * 0.36); pt(top, -0.8, -5.9, s * 0.36); pt(top, 0.8, -5.9, s * 0.36); pt(top, 1.15, -4.9, s * 0.36);
      p.path(top, o.c1, 2);
    },
    front: function (p, o) {
      var s = nearY(o) * 0.62;
      aFrame(p, o, s, 1.35, IV_TOP, o.c2, 3.4);
      p.ball(RX[o.dir](0, s), RY[o.dir](0, s), IV_TOP, 0.09, o.c1);
    },
  });

  // ---------------------------------------------------------------- cinema3d
  // A picture house: a marquee over the door whose poster is the film showing, the glasses on
  // the roof, bulbs chasing round the marquee while an audience is in.
  var FILM = ['#ef8a3a', '#5c6fd6', '#2fb3c4'];
  var CB = { bx: 1.2, by: 1.05, top: 6.4 };
  function marquee(p, o, film, lit, t) {
    var wq = GF.wallQuad;
    if (!wq(p, o, 0, CB.bx, CB.by, -0.95, 0.95, 4.2, 6.0, DARK)) return;
    wq(p, o, 0, CB.bx, CB.by, -0.8, 0.8, 4.45, 5.75, FILM[film] || FILM[0]);
    wq(p, o, 0, CB.bx, CB.by, -0.35, 0.35, 0.5, 3.4, '#20222b');                 // the doors
    if (!lit) return;
    for (var k = 0; k < 10; k++) {
      var on = ((Math.floor(t / 6) + k) % 3) === 0, s = -0.9 + k * 0.2;
      wq(p, o, 0, CB.bx, CB.by, s - 0.04, s + 0.04, 6.05, 6.25, on ? '#fff3a8' : '#8a7f50');
      wq(p, o, 0, CB.bx, CB.by, s - 0.04, s + 0.04, 3.95, 4.15, on ? '#fff3a8' : '#8a7f50');
    }
  }
  GF.register('cinema3d', {
    fence: false, platform: '#bfc4cc',
    base: function (p, o) {
      var fx = RX[o.dir], fy = RY[o.dir];
      p.box(fx(-CB.bx, -CB.by), fy(-CB.bx, -CB.by), 0.5, fx(CB.bx, CB.by), fy(CB.bx, CB.by), CB.top, o.c0);
      p.box(fx(-CB.bx - 0.06, -CB.by - 0.06), fy(-CB.bx - 0.06, -CB.by - 0.06), CB.top, fx(CB.bx + 0.06, CB.by + 0.06), fy(CB.bx + 0.06, CB.by + 0.06), CB.top + 0.5, o.c2);
      for (var f = 1; f < 4; f++) GF.wallQuad(p, o, f, CB.bx, CB.by, -0.5, 0.5, 2.4, 4.6, X.shade(o.c0, 0.8));
      // the glasses: two lenses on a bar over the roof
      var gx0 = fx(-0.35, 0), gy0 = fy(-0.35, 0), gx1 = fx(0.35, 0), gy1 = fy(0.35, 0);
      p.line(fx(0, 0), fy(0, 0), CB.top + 0.5, fx(0, 0), fy(0, 0), CB.top + 1.7, DARK, 1.4);
      p.line(gx0, gy0, CB.top + 2.1, gx1, gy1, CB.top + 2.1, DARK, 2.4);
      p.ball(gx0, gy0, CB.top + 2.1, 0.17, '#e8483f');
      p.ball(gx1, gy1, CB.top + 2.1, 0.17, '#3cc4e8');
    },
    anim: function (p, o, a, lod) {
      if (lod) return;
      marquee(p, o, modeIndex(a, o), a.run || a.n > 0, a.t);
    },
  });

  // -------------------------------------------------------------- enterprise
  // A wheel of gondolas on a boom: it spins up flat, the boom lifts it until it stands nearly on
  // end, and lowers it again before it slows.
  var EN_R = 1.32, EN_N = 16;
  GF.register('enterprise', {
    base: function (p, o) {
      p.cyl(0, 0, 0.55, 0.5, 1.4, o.c2, 10);
      p.box(RX[o.dir](-0.2, -0.2), RY[o.dir](-0.2, -0.2), 1.4, RX[o.dir](0.2, 0.2), RY[o.dir](0.2, 0.2), 3.2, o.c2);
    },
    anim: function (p, o, a, lod) {
      var lift = plateau(a, 0.32), tau = 1.32 * lift, ang = spin(a, 1), ct = Math.cos(tau), st = Math.sin(tau), fx = RX[o.dir], fy = RY[o.dir];
      // the hub moves out along the boom and up as the wheel tilts about the model x axis
      var hy = -0.55 * lift, hz = 3.4 + 4.4 * lift, hubX = fx(0, hy), hubY = fy(0, hy), items = [{ x: hubX, y: hubY, i: -1 }], rim = [], i;
      for (i = 0; i < EN_N; i++) {
        var th = ang + i * TAU / EN_N, lx = EN_R * Math.cos(th), ly = EN_R * Math.sin(th);
        var mx = lx, my = hy + ly * ct, z = hz + ly * st * 5;
        items.push({ x: fx(mx, my), y: fy(mx, my), z: z, i: i, f: mface(o, -Math.sin(th), Math.cos(th) * ct) });
        rim.push(fx(mx, my), fy(mx, my), z);
      }
      rim.push(rim[0], rim[1], rim[2]);
      p.line(fx(0, 0), fy(0, 0), 3.2, hubX, hubY, hz, o.c1, 4);     // the boom
      byDepth(items, o.rot);
      var drawnRim = false;
      for (i = 0; i < items.length; i++) {
        var it = items[i];
        if (!drawnRim && it.d > dep(hubX, hubY, o.rot)) { p.path(rim, o.c1, 2.2); drawnRim = true; }
        if (it.i < 0) { p.ball(hubX, hubY, hz, 0.14, o.c2); continue; }
        if (!lod) p.line(hubX, hubY, hz, it.x, it.y, it.z, 'rgba(70,74,90,0.6)', 0.9);
        p.box(it.x - 0.11, it.y - 0.11, it.z - 0.9, it.x + 0.11, it.y + 0.11, it.z + 0.2, it.i & 1 ? o.c0 : o.c2);
        if (it.i < a.n) rider(p, it.x, it.y, it.z - 0.2, a.ids[it.i], lod, it.f, BUST);
      }
      if (!drawnRim) p.path(rim, o.c1, 2.2);
    },
  });

  // ------------------------------------------------------------------ topSpin
  // Two towers carry a pair of arms on a horizontal axle; the seat row between the arm ends
  // turns on its own axle. The easy mode rocks, the intense one goes round, the all-out one goes
  // round faster with the seats flipping on their own.
  var TS_TOP = 8.4, TS_ARM = 4.6, TS_Y = 1.12;
  function tsTower(p, o, y) {
    mline(p, o, -0.45, y, 0.5, 0, y, TS_TOP, o.c2, 3.6);
    mline(p, o, 0.45, y, 0.5, 0, y, TS_TOP, o.c2, 3.6);
  }
  GF.register('topSpin', {
    base: function (p, o) { tsTower(p, o, -nearY(o) * TS_Y); },
    anim: function (p, o, a, lod) {
      var m = modeIndex(a, o), al = m === 0 ? 1.6 * plateau(a, 0.18) * Math.sin(a.T * TAU / 140) : spin(a, m === 1 ? 3 : 5);
      var be = m === 2 ? -al * 1.7 : -al * 0.55, s = nearY(o), fx = RX[o.dir], fy = RY[o.dir];
      // the arm end (the seat axle) in model x / z
      var ex = TS_ARM * Math.sin(al) / 5, ez = TS_TOP - TS_ARM * Math.cos(al), ay = TS_Y * 0.92;
      mline(p, o, 0, -s * ay, TS_TOP, ex, -s * ay, ez, o.c1, 3);          // the far arm
      // the seat row: a bar on the axle, the seats hanging from it turned by be
      var sb = Math.sin(be), cb = Math.cos(be), n = 12, rx = ex + 0.9 * sb / 5, rz = ez - 0.9 * cb, i, k;
      mline(p, o, ex, -TS_Y * 0.85, ez, ex, TS_Y * 0.85, ez, DARK, 4);
      for (k = 0; k < n; k++) {
        i = s > 0 ? k : n - 1 - k;                                       // the far end of the row first
        var my = -TS_Y * 0.8 + i * (TS_Y * 1.6 / (n - 1));
        mline(p, o, ex, my, ez, rx, my, rz, o.c0, 3);
        if (i < a.n) rider(p, fx(rx, my), fy(rx, my), rz + 0.2, a.ids[i], lod, mface(o, cb >= 0 ? 1 : -1, 0), BUST);
      }
      mline(p, o, 0, s * ay, TS_TOP, ex, s * ay, ez, o.c1, 3);            // the near arm
    },
    front: function (p, o) {
      var s = nearY(o) * TS_Y;
      tsTower(p, o, s);
      p.ball(RX[o.dir](0, s), RY[o.dir](0, s), TS_TOP, 0.1, o.c1);
    },
  });

  // ------------------------------------------------------------- launchTower
  // A square mast with air tanks at its foot; a ring of seats round it is fired up from the
  // bottom (upwards launch) or hauled up slowly and fired down (downwards launch).
  var LT_TOP = 34, LT_LOW = 1.4, LT_HIGH = 30.5;
  function ltHeight(a, m) {
    if (!a.run) return LT_LOW;
    var uc = frac(Math.min(a.u, 0.9999) * a.cycles), q;
    if (m === 0) {
      if (uc < 0.12) return LT_LOW;
      if (uc < 0.24) { q = (uc - 0.12) / 0.12; return LT_LOW + (LT_HIGH - LT_LOW) * (1 - (1 - q) * (1 - q)); }
      if (uc < 0.5) { q = (uc - 0.24) / 0.26; return LT_HIGH - 12 * Math.sin(Math.PI * q) * (1 - q * 0.4); }
      if (uc < 0.6) return LT_HIGH - 4.8 * smooth((uc - 0.5) / 0.1);
      return LT_HIGH - 4.8 - (LT_HIGH - 4.8 - LT_LOW) * smooth((uc - 0.6) / 0.4);
    }
    if (uc < 0.5) return LT_LOW + (LT_HIGH - LT_LOW) * smooth(uc / 0.5);
    if (uc < 0.6) return LT_HIGH;
    if (uc < 0.67) { q = (uc - 0.6) / 0.07; return LT_HIGH - (LT_HIGH - 4) * q * q; }
    if (uc < 0.8) { q = (uc - 0.67) / 0.13; return 4 + 7 * Math.sin(Math.PI * q); }
    return 4 - (4 - LT_LOW) * smooth((uc - 0.8) / 0.2);
  }
  GF.register('launchTower', {
    base: function (p, o) {
      p.box(-0.24, -0.24, 0.5, 0.24, 0.24, LT_TOP, o.c1);
      for (var z = 5; z < LT_TOP - 2; z += 6) p.box(-0.25, -0.25, z, 0.25, 0.25, z + 1, o.c0);
      p.box(-0.36, -0.36, LT_TOP, 0.36, 0.36, LT_TOP + 1.2, o.c0);
      p.ball(0, 0, LT_TOP + 1.7, 0.07, '#e8483f');
      var fx = RX[o.dir], fy = RY[o.dir];
      p.cyl(fx(-0.95, 0.95), fy(-0.95, 0.95), 0.22, 0.5, 3.4, o.c2, 8);        // the air tanks
      p.cyl(fx(0.95, 0.95), fy(0.95, 0.95), 0.22, 0.5, 3.4, o.c2, 8);
    },
    anim: function (p, o, a, lod) {
      var z = ltHeight(a, modeIndex(a, o));
      p.box(-0.58, -0.58, z, 0.58, 0.58, z + 0.8, o.c0);
      p.box(-0.38, -0.38, z + 0.8, 0.38, 0.38, z + 2.4, o.c2);
      for (var s = 0; s < 4; s++) {
        var nx = G.DX[s], ny = G.DY[s];
        if (dep(nx, ny, o.rot) <= 0) continue;
        for (var j = 0; j < 2; j++) {
          if (s * 2 + j >= a.n) break;
          var off = (j - 0.5) * 0.36;
          rider(p, nx * 0.5 + (nx ? 0 : off), ny * 0.5 + (ny ? 0 : off), z + 0.9, a.ids[s * 2 + j], lod, s, SIT);
        }
      }
    },
  });
})();
