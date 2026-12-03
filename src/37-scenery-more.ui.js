// 37-scenery-more.ui.js -- art for the pieces of 37-scenery-more.js: tree
// species, the Buccaneer Bay, Moonlit Hollow and Vine Temple sets and four
// wall styles. Each piece is an entry of the scenery art table
// (SC.ui.art[id] = {r, hz, sym, vars, draw(p, o, c)}, see 36-scenery.ui.js),
// drawn with pen primitives only, so the scenery window thumbnails, the world
// drawers and, later, a skin's scenery table all take it the same way.
// o = {col, rot, v, st, f, s}: colour (recolourable pieces), rotation,
// variant, garden state, animation frame (0..5), edge slope. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, X = G.gfx, SC = G.scenery;
  if (!SC || !SC.ui || !SC.ui.art || !SC.ui.kit) return;
  var ART = SC.ui.art, K = SC.ui.kit, C = K.col, TAU = Math.PI * 2;
  var depth = K.depth, faces = K.faces, sorted = K.sorted, blob = K.blob, dot = K.dot, slab = K.slab, tint = K.tint;
  var zfOf = K.zfOf, nearFace = K.nearFace, posts = K.posts, gateway = K.gateway, rnd = K.rnd, arc = K.arc, SIZE3 = K.SIZE3;
  var MOSS = '#6f9a4a', GOLD = '#f2c23a', BARK = '#6d4c3a';

  // Seven themed sets now share the set bar of the scenery window (built in
  // 36-scenery.ui.js, one flex button per set with a 36 px thumbnail): let the
  // buttons shrink below their thumbnail so the bar fits the 328 px window.
  var css = document.createElement('style');
  css.textContent = '#win-scenery button[data-set]{min-width:0;overflow:hidden}#win-scenery button[data-set] canvas{max-width:100%;height:auto}';
  document.head.appendChild(css);

  function A(id, r, hz, sym, vars, draw) { ART[id] = { r: r, hz: hz, sym: !!sym, vars: vars || 0, draw: draw }; }
  /** Leaf clumps round a centre, drawn back to front. */
  function clumps(p, pts, col, k) {
    var list = pts.map(function (q, i) {
      return [q[0], q[1], function () { blob(p, q[0] * k, q[1] * k, q[2] * k, q[3] * k, q[4] * k, i % 2 ? X.shade(col, 0.9) : col, 6); }];
    });
    sorted(p.rot, list);
  }
  /** A barrel standing at (x, y) from z: staves, two hoops, a lid. */
  function barrel(p, x, y, z, r, hh) {
    p.frustum(x, y, r * 0.86, r, z, z + hh * 0.5, '#9a6538', 8, '#9a6538');
    p.frustum(x, y, r, r * 0.86, z + hh * 0.5, z + hh, '#a86f3f', 8, '#c29261');
    // two hoops round the half that faces the camera
    var t0 = Math.atan2(depth(0, 1, p.rot), depth(1, 0, p.rot));
    for (var i = 0; i < 2; i++) {
      var zz = z + hh * (i ? 0.78 : 0.22), pts = [];
      for (var k = 0; k <= 8; k++) { var t = t0 - Math.PI / 2 + k / 8 * Math.PI; pts.push(x + Math.cos(t) * r * 0.99, y + Math.sin(t) * r * 0.99, zz); }
      p.path(pts, '#4a4038', 1.6);
    }
    p.disc(x, y, z + hh, r * 0.45, null, 'rgba(90,55,30,0.6)');
  }

  // ------------------------------------------------------------------- trees
  // Copper beech: a broad, low dome of dark red leaves on a smooth grey trunk.
  A('tree.beech', 32, 11, 1, 3, function (p, o) {
    var k = SIZE3[o.v], c = tint('#8a3f3c', o.v);
    p.shadow(0, 0, 0, 0.44);
    p.cyl(0, 0, 0.075, 0, 3.6, '#8f8a80', 7);
    p.line(0, 0, 2.8, -0.2, 0.06, 4.2, '#8f8a80', 2.4);
    p.line(0, 0, 3, 0.2, -0.05, 4.4, '#8f8a80', 2.2);
    clumps(p, [[-0.22, -0.14, 3.4, 0.3, 3.4], [0.24, -0.1, 3.3, 0.3, 3.3], [-0.1, 0.22, 3.2, 0.3, 3.5], [0.18, 0.2, 3.4, 0.27, 3.2], [0.02, 0, 4.4, 0.4, 5.6]], c, k);
  });
  // Poplar: a tall narrow column of leaves.
  A('tree.poplar', 16, 13.6, 1, 3, function (p, o) {
    var k = SIZE3[o.v], c = tint('#6aa83c', o.v);
    p.shadow(0, 0, 0, 0.16);
    p.cyl(0, 0, 0.035, 0, 2, C.TRUNK, 6);
    p.frustum(0, 0, 0.09, 0.18, 1.4, 4.6 * k, X.shade(c, 0.9), 8, c);
    p.frustum(0, 0, 0.18, 0.15, 4.6 * k, 9.4 * k, c, 8, c);
    p.frustum(0, 0, 0.15, 0.06, 9.4 * k, 12 * k, X.shade(c, 1.06), 8, c);
    p.cone(0, 0, 0.06, 12 * k, 13 * k, X.shade(c, 1.12), 8);
    for (var i = 0; i < 14; i++) dot(p, (rnd(i, 3) - 0.5) * 0.22, 0.12, (2.4 + i * 0.68) * k, 1.8, X.shade(c, i % 2 ? 1.2 : 0.78));
  });
  // Blue spruce: a dense, drooping cone of blue-green tiers.
  A('tree.spruce', 22, 13.4, 1, 3, function (p, o) {
    var k = SIZE3[o.v], c = tint('#3f7473', o.v), tiers = [[0.3, 1, 4], [0.27, 2.6, 6], [0.23, 4.4, 7.8], [0.18, 6.4, 9.6], [0.13, 8.3, 11.4], [0.08, 10.1, 13]];
    p.shadow(0, 0, 0, 0.28);
    p.cyl(0, 0, 0.04, 0, 1.4, '#5d4037', 6);
    for (var i = 0; i < tiers.length; i++) {
      var t = tiers[i];
      p.cone(0, 0, t[0] * k, t[1] * k, t[2] * k, X.shade(c, 0.94 + i * 0.04), 9);
      dot(p, 0.06, t[0] * k * 0.9, (t[1] + 0.2) * k, 1.4, X.shade(c, 0.7));
    }
  });
  // Gum tree: a tall pale trunk forking into three airy grey-green crowns.
  A('tree.eucalyptus', 30, 13, 1, 3, function (p, o) {
    var k = SIZE3[o.v], c = tint('#7aa58c', o.v), bark = '#e1d6c2';
    p.shadow(0, 0, 0, 0.34);
    p.line(0, 0, 4.6 * k, 0.26, -0.08, 8 * k, bark, 2.8);
    p.line(0, 0, 5.2 * k, -0.24, 0.1, 8.6 * k, bark, 2.6);
    p.cyl(0, 0, 0.06, 0, 7 * k, bark, 7);
    p.line(0, 0, 0.8, 0, 0, 5.4 * k, 'rgba(150,135,110,0.5)', 1);
    clumps(p, [[0.26, -0.08, 7.2, 0.22, 3.2], [-0.24, 0.1, 7.8, 0.22, 3.2], [0, 0, 8.6, 0.26, 3.8], [0.08, 0.2, 6.8, 0.18, 2.6], [-0.12, -0.16, 6.6, 0.18, 2.4]], c, k);
  });
  // Bare old tree: a grey trunk forking into crooked branches, no leaves.
  A('tree.dead', 30, 10.5, 1, 3, function (p, o) {
    var col = ['#857664', '#7a6c5c', '#91836f'][o.v], segs = [];
    function branch(x, y, z, a, len, w, n, seed) {
      var dx = Math.cos(a) * len * 0.055, dy = Math.sin(a) * len * 0.055, z1 = z + len * (0.5 + 0.25 * rnd(seed, 1));
      segs.push([x, y, z, x + dx, y + dy, z1, w]);
      if (n <= 0) return;
      branch(x + dx, y + dy, z1, a + 0.9 + rnd(seed, 2) * 0.8, len * 0.7, w * 0.62, n - 1, seed * 3 + 1);
      branch(x + dx, y + dy, z1, a - 1.0 - rnd(seed, 3) * 0.8, len * 0.66, w * 0.6, n - 1 - (seed & 1), seed * 3 + 2);
    }
    p.shadow(0, 0, 0, 0.16);
    p.frustum(0, 0, 0.07, 0.045, 0, 3.4, col, 6, col);
    branch(0, 0, 3.2, o.v * 2.1, 3, 2.6, 3, o.v + 1);
    branch(0, 0, 2.4, o.v * 2.1 + 2.6, 2.4, 1.8, 2, o.v + 7);
    segs.sort(function (a, b) { return depth(a[0], a[1], p.rot) - depth(b[0], b[1], p.rot); });
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      p.line(s[0], s[1], s[2], s[3], s[4], s[5], X.shade(col, 0.8), s[6] + 0.8);
      p.line(s[0], s[1], s[2], s[3], s[4], s[5], col, s[6]);
    }
  });
  // Tall grass: a loose tuft of long blades.
  A('grass.tall', 16, 3.4, 1, 3, function (p, o) {
    var cols = ['#7fae4c', '#93bd55', '#a5b85a', '#6f9e45'], n = 20, bl = [], i;
    p.shadow(0, 0, 0, 0.18, 0.12);
    for (i = 0; i < n; i++) bl.push([i / n * TAU + o.v, 0.06 + 0.16 * rnd(i, o.v + 2)]);
    bl.sort(function (a, b) { return (Math.cos(a[0]) + Math.sin(a[0])) - (Math.cos(b[0]) + Math.sin(b[0])); });
    for (i = 0; i < n; i++) {
      var a = bl[i][0], r = bl[i][1], cx = Math.cos(a), cy = Math.sin(a), hh = 1.8 + 1.2 * rnd(i, o.v + 4), lean = 0.06 + 0.06 * rnd(i, 9);
      p.path([cx * r * 0.4, cy * r * 0.4, 0, cx * r, cy * r, hh * 0.7, cx * (r + lean), cy * (r + lean), hh], cols[i % 4], 1.4);
    }
    for (i = 0; i < 5; i++) { var b = bl[i * 4]; dot(p, Math.cos(b[0]) * (b[1] + 0.1), Math.sin(b[0]) * (b[1] + 0.1), 2.9 + 0.3 * rnd(i, 3), 1.6, '#d8cf8a'); }
  });

  // ------------------------------------------------------- fences and walls
  // (drawn along the local north edge, y = -0.5, from x = -0.5 to +0.5; o.s = slope)
  A('fence.chain', 0, 3, 0, 0, function (p, o) {
    var zf = zfOf(o), y = -0.47, i, a;
    p.poly([-0.46, y, zf(-0.46) + 0.2, 0.46, y, zf(0.46) + 0.2, 0.46, y, zf(0.46) + 2.4, -0.46, y, zf(-0.46) + 2.4], 'rgba(190,198,208,0.16)');
    for (i = 0; i < 10; i++) {
      a = -0.46 + i * 0.092;
      var b = Math.min(0.46, a + 0.2), c = Math.max(-0.46, a + 0.092 - 0.2);
      p.line(a, y, zf(a) + 0.2, b, y, zf(b) + 0.2 + (b - a) * 11, 'rgba(150,158,168,0.8)', 0.6);
      p.line(a + 0.092, y, zf(a + 0.092) + 0.2, c, y, zf(c) + 0.2 + (a + 0.092 - c) * 11, 'rgba(150,158,168,0.8)', 0.6);
    }
    slab(p, -0.5, 0.5, -0.48, -0.46, 2.35, 0.12, '#9aa1aa', null, zf);
    posts(p, o, [-0.46, 0, 0.46], 0.025, -0.495, -0.445, 2.6, '#8b929c', '#b5bcc5');
  });
  A('fence.lattice', 0, 3, 0, 0, function (p, o) {
    var zf = zfOf(o), y = nearFace(p, -0.48, -0.46), c = o.col, dk = X.shade(c, 0.66), i;
    for (i = 0; i < 6; i++) {
      var a = -0.45 + i * 0.18, b = Math.min(0.45, a + 0.18), e = Math.max(-0.45, a - 0.18);
      p.line(a, y, zf(a) + 0.3, b, y, zf(b) + 0.3 + (b - a) * 11, dk, 1.6);
      p.line(a, y, zf(a) + 0.3, e, y, zf(e) + 0.3 + (a - e) * 11, c, 1.6);
    }
    p.line(0.45, y, zf(0.45) + 0.3, 0.27, y, zf(0.27) + 2.3, c, 1.6);
    p.line(-0.45, y, zf(-0.45) + 0.3, -0.27, y, zf(-0.27) + 2.3, dk, 1.6);
    slab(p, -0.5, 0.5, -0.49, -0.45, 2.3, 0.18, c, null, zf);
    posts(p, o, [-0.47, 0.47], 0.03, -0.5, -0.44, 2.7, dk, c);
    // a climbing rose along the top rail
    for (i = 0; i < 7; i++) {
      var x = -0.4 + i * 0.13;
      dot(p, x, y, zf(x) + 2.0 + 0.5 * rnd(i, 3), 2, i % 2 ? C.LEAF : C.LEAF_D);
      if (i % 2) dot(p, x + 0.03, y, zf(x) + 2.3 + 0.3 * rnd(i, 6), 1.5, '#ef6aa8');
    }
  });
  A('wall.glass', 0, 4, 0, 0, function (p, o) {
    var zf = zfOf(o), y = nearFace(p, -0.49, -0.45), i;
    slab(p, -0.5, 0.5, -0.5, -0.44, 0, 0.45, C.STONE_D, C.STONE, zf);
    for (i = 0; i < 2; i++) {
      var a = -0.48 + i * 0.49, b = a + 0.47;
      p.poly([a, y, zf(a) + 0.45, b, y, zf(b) + 0.45, b, y, zf(b) + 3.4, a, y, zf(a) + 3.4], 'rgba(160,215,240,0.42)');
      p.line(a + 0.06, y, zf(a + 0.06) + 1.0, a + 0.2, y, zf(a + 0.2) + 2.9, 'rgba(255,255,255,0.75)', 1.2);
      p.line(a + 0.16, y, zf(a + 0.16) + 0.9, a + 0.24, y, zf(a + 0.24) + 1.8, 'rgba(255,255,255,0.55)', 0.8);
    }
    slab(p, -0.5, 0.5, -0.485, -0.455, 3.4, 0.16, '#cfd6dc', null, zf);
    posts(p, o, [-0.48, 0, 0.48], 0.022, -0.49, -0.45, 3.55, '#b9c1c9', '#e3e8ec');
  });
  A('wall.balustrade', 0, 3, 0, 0, function (p, o) {
    var zf = zfOf(o), st = '#e3dccb', dk = '#c4bba6', list = [], i;
    slab(p, -0.5, 0.5, -0.5, -0.38, 0, 0.35, dk, st, zf);
    for (i = 0; i < 7; i++) {
      (function (x) {
        list.push([x, -0.44, function () {
          var z = zf(x) + 0.35;
          p.frustum(x, -0.44, 0.035, 0.05, z, z + 0.7, st, 6, st);
          p.frustum(x, -0.44, 0.05, 0.03, z + 0.7, z + 1.5, st, 6, st);
        }]);
      })(-0.39 + i * 0.13);
    }
    sorted(p.rot, list);
    slab(p, -0.5, 0.5, -0.52, -0.36, 1.85, 0.3, st, '#f1ece0', zf);
    posts(p, o, [-0.45, 0.45], 0.07, -0.52, -0.36, 2.3, dk, '#f1ece0');
  });

  // ----------------------------------------------------------- Buccaneer Bay
  A('pirate.barrels', 16, 4.6, 0, 0, function (p) {
    p.shadow(0, 0, 0, 0.26);
    sorted(p.rot, [
      [-0.1, -0.08, function () { barrel(p, -0.1, -0.08, 0, 0.11, 1.7); }],
      [0.11, -0.02, function () { barrel(p, 0.11, -0.02, 0, 0.11, 1.7); }],
      [-0.02, 0.13, function () { barrel(p, -0.02, 0.13, 0, 0.1, 1.5); }],
      [0.01, -0.05, function () { barrel(p, 0.01, -0.05, 1.7, 0.1, 1.5); }],
    ]);
  });
  // An iron gun on a wooden carriage, aimed along local +x.
  A('pirate.cannon', 18, 3.6, 0, 0, function (p) {
    var wood = '#8a5a3c', front = faces(0, 1, p.rot);
    p.shadow(0, 0, 0, 0.24);
    function wheels(y) {
      K.wallDisc(p, 'x', -0.12, y, 0.55, 0.075, '#5d4037', '#3e2a20');
      K.wallDisc(p, 'x', 0.12, y, 0.55, 0.075, '#5d4037', '#3e2a20');
    }
    wheels(front ? -0.11 : 0.11);
    p.box(-0.2, -0.09, 0.3, 0.18, 0.09, 0.9, wood);
    p.box(-0.2, -0.09, 0.9, -0.04, 0.09, 1.3, wood);
    p.line(-0.2, 0, 1.35, 0.3, 0, 1.6, '#23262e', 6.5);
    p.line(-0.2, 0, 1.45, 0.3, 0, 1.7, '#4b505c', 2);
    dot(p, -0.23, 0, 1.35, 3, '#23262e');
    dot(p, 0.3, 0, 1.6, 3.2, '#3a3e48');
    dot(p, 0.31, 0, 1.6, 1.6, '#0c0d10');
    wheels(front ? 0.11 : -0.11);
    dot(p, 0.12, 0.22, 0.25, 2.6, '#2b2e36'); dot(p, 0.19, 0.2, 0.25, 2.6, '#2b2e36'); dot(p, 0.155, 0.26, 0.55, 2.6, '#2b2e36');
  });
  A('pirate.chest', 16, 3.2, 0, 0, function (p) {
    var wood = '#8a5a3c', back = !faces(0, 1, p.rot);
    p.shadow(0, 0, 0, 0.22);
    var lid = function () {
      p.face([-0.17, -0.1, 1.1, 0.17, -0.1, 1.1, 0.17, -0.2, 2.2, -0.17, -0.2, 2.2], '#9a6538');
      p.line(-0.17, -0.15, 1.65, 0.17, -0.15, 1.65, GOLD, 1.2);
    };
    if (back) lid();
    p.box(-0.17, -0.1, 0, 0.17, 0.1, 1.1, wood, { top: '#6d4630' });
    var fy = faces(0, 1, p.rot) ? 0.101 : -0.101, fx = faces(1, 0, p.rot) ? 0.171 : -0.171;
    [-0.1, 0.1].forEach(function (bx) { p.line(bx, fy, 0, bx, fy, 1.1, GOLD, 1.6); });
    p.line(fx, -0.1, 0.55, fx, 0.1, 0.55, GOLD, 1.6);
    var coins = [[-0.08, -0.02], [0.05, 0.03], [0.1, -0.04], [-0.02, 0.05], [0.0, -0.05], [-0.11, 0.04]];
    for (var i = 0; i < coins.length; i++) dot(p, coins[i][0], coins[i][1], 1.2 + (i % 3) * 0.1, 2.2, i % 2 ? GOLD : '#ffe07a');
    dot(p, 0.02, 0.0, 1.45, 1.8, '#e8483f');
    if (!back) lid();
    dot(p, 0, 0.1, 0.55, 1.6, GOLD);
  });
  A('pirate.palisade', 0, 4.6, 0, 0, function (p, o) {
    var zf = zfOf(o), list = [], cols = ['#8a5f3e', '#7a5236', '#966a45'];
    for (var i = 0; i < 9; i++) {
      (function (i) {
        var x = -0.445 + i * 0.111, hh = 3.2 + 0.5 * rnd(i, 13), c = cols[i % 3];
        list.push([x, -0.46, function () {
          var z = zf(x);
          p.cyl(x, -0.46, 0.052, z, z + hh, c, 6, X.shade(c, 1.2));
          p.cone(x, -0.46, 0.052, z + hh, z + hh + 0.7, X.shade(c, 1.12), 6);
        }]);
      })(i);
    }
    sorted(p.rot, list);
    var y = nearFace(p, -0.52, -0.4);
    p.line(-0.5, y, zf(-0.5) + 0.9, 0.5, y, zf(0.5) + 0.9, '#5d4030', 2.2);
    p.line(-0.5, y, zf(-0.5) + 2.6, 0.5, y, zf(0.5) + 2.6, '#5d4030', 2.2);
  });
  // A black flag on a tall pole: a skull above two crossed bones (o.col = the cloth).
  A('pirate.flag', 22, 13, 0, 0, function (p, o) {
    var top = 12.4, w = 0.34, c = p.ctx;
    p.shadow(0, 0, 0, 0.12);
    p.cyl(0, 0, 0.05, 0, 0.5, C.STONE_D, 6);
    p.line(0, 0, 0, 0, 0, top + 0.3, '#6d4c3a', 2.4);
    dot(p, 0, 0, top + 0.4, 2, GOLD);
    var pts = [0, 0, top, w * 0.5, 0, top + 0.25, w, 0, top - 0.05, w, 0, top - 2.6, w * 0.5, 0, top - 2.3, 0, 0, top - 2.7];
    p.poly(pts, o.col, X.shade(o.col, 0.7), 0.6);
    var cx = p.sx(w * 0.5, 0), cy = p.sy(w * 0.5, 0, top - 1.1);
    c.strokeStyle = '#f4f1e8'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(cx - 4, cy + 2); c.lineTo(cx + 4, cy + 7); c.moveTo(cx + 4, cy + 2); c.lineTo(cx - 4, cy + 7); c.stroke();
    c.fillStyle = '#f4f1e8'; c.beginPath(); c.arc(cx, cy - 1, 3.2, 0, TAU); c.fill();
    c.fillStyle = o.col; c.fillRect(cx - 2, cy - 2, 1.4, 1.4); c.fillRect(cx + 0.7, cy - 2, 1.4, 1.4);
  });
  // A timber lookout tower on four legs, a railed deck and a crow's nest with a pennant.
  A('pirate.lookout', 0, 15, 0, 0, function (p) {
    var wood = '#8a5f3e', dk = '#6d4630', L = 0.62, DECK = 8, list = [];
    p.shadow(0, 0, 0, 1.0);
    [[-L, -L], [L, -L], [L, L], [-L, L]].forEach(function (q) {
      list.push([q[0], q[1], function () {
        p.box(q[0] - 0.07, q[1] - 0.07, 0, q[0] + 0.07, q[1] + 0.07, DECK, wood);
        p.cyl(q[0], q[1], 0.12, 0, 0.4, C.STONE_D, 6);
      }]);
    });
    // braces on the four sides, each drawn with its nearer legs
    [[0, -L, 'x'], [L, 0, 'y'], [0, L, 'x'], [-L, 0, 'y']].forEach(function (s) {
      list.push([s[0] * 0.98, s[1] * 0.98, function () {
        var a = s[2] === 'x' ? [-L, s[1]] : [s[0], -L], b = s[2] === 'x' ? [L, s[1]] : [s[0], L];
        p.line(a[0], a[1], 0.6, b[0], b[1], DECK * 0.5, dk, 2);
        p.line(b[0], b[1], 0.6, a[0], a[1], DECK * 0.5, dk, 2);
        p.line(a[0], a[1], DECK * 0.5, b[0], b[1], DECK - 0.3, dk, 2);
        p.line(b[0], b[1], DECK * 0.5, a[0], a[1], DECK - 0.3, dk, 2);
      }]);
    });
    // a rope ladder up the +y side
    list.push([0.2, L + 0.02, function () {
      p.line(0.12, L + 0.08, 0, 0.12, L + 0.08, DECK, '#c8a46e', 1.2);
      p.line(0.32, L + 0.08, 0, 0.32, L + 0.08, DECK, '#c8a46e', 1.2);
      for (var z = 0.6; z < DECK; z += 0.8) p.line(0.12, L + 0.08, z, 0.32, L + 0.08, z, '#b48c58', 1.2);
    }]);
    sorted(p.rot, list);
    p.box(-0.8, -0.8, DECK, 0.8, 0.8, DECK + 0.4, '#a8774c', { top: '#b98a5a' });
    var rail = [];
    [[-0.76, -0.76], [0.76, -0.76], [0.76, 0.76], [-0.76, 0.76]].forEach(function (q, i, all) {
      var n = all[(i + 1) % 4];
      rail.push([(q[0] + n[0]) / 2, (q[1] + n[1]) / 2, function () {
        p.line(q[0], q[1], DECK + 1.6, n[0], n[1], DECK + 1.6, wood, 2.2);
        p.line(q[0], q[1], DECK + 0.4, q[0], q[1], DECK + 1.7, dk, 2.2);
      }]);
    });
    rail.push([0, 0, function () {
      p.cyl(0, 0, 0.05, DECK + 0.4, DECK + 6.2, '#6d4c3a', 6);
      barrel(p, 0, 0, DECK + 4.2, 0.2, 1.2);
      p.line(0, 0, DECK + 6.2, 0.4, 0, DECK + 5.9, '#e8483f', 3);
      p.line(0.4, 0, DECK + 5.9, 0.55, 0, DECK + 6.0, '#e8483f', 2);
    }]);
    sorted(p.rot, rail);
  });

  // ----------------------------------------------------------- Moonlit Hollow
  // A headstone leaning back, on a low mound, with moss at its foot.
  A('spooky.grave', 14, 3.2, 0, 0, function (p) {
    var st = '#9a9da6', lean = 0.06, rot = p.rot;
    p.shadow(0, 0, 0, 0.18);
    p.frustum(0, 0.08, 0.16, 0.1, 0, 0.25, '#6b5a44', 7, '#7a6a50');
    var back = function () { if (faces(0, -1, rot)) p.face([-0.11, -0.03, 0, 0.11, -0.03, 0, 0.11, -0.03 - lean, 2.2, -0.11, -0.03 - lean, 2.2], st); };
    var sides = function () {
      if (faces(-1, 0, rot)) p.face([-0.11, -0.03, 0, -0.11, 0.03, 0, -0.11, 0.03 - lean, 2.2, -0.11, -0.03 - lean, 2.2], st);
      if (faces(1, 0, rot)) p.face([0.11, -0.03, 0, 0.11, 0.03, 0, 0.11, 0.03 - lean, 2.2, 0.11, -0.03 - lean, 2.2], st);
    };
    back(); sides();
    var y = 0.03, top = [];
    for (var i = 0; i <= 8; i++) { var a = Math.PI * i / 8; top.push(0.11 * Math.cos(a), y - lean, 2.2 + Math.sin(a) * 0.9); }
    if (faces(0, 1, rot)) {
      p.face([-0.11, y, 0, 0.11, y, 0, 0.11, y - lean, 2.2, -0.11, y - lean, 2.2], st);
      p.poly(top, X.shade(st, 1.06));
      p.line(-0.05, y - lean * 0.6, 1.7, 0.05, y - lean * 0.6, 1.7, '#6f727b', 1);
      p.line(-0.05, y - lean * 0.5, 1.4, 0.04, y - lean * 0.5, 1.4, '#6f727b', 1);
      p.line(0, y - lean * 0.8, 2.6, 0, y - lean * 0.8, 1.95, '#6f727b', 1);
      p.line(-0.04, y - lean * 0.8, 2.35, 0.04, y - lean * 0.8, 2.35, '#6f727b', 1);
    } else p.poly(top, X.shade(st, 0.9));
    dot(p, -0.1, 0.06, 0.3, 2.2, MOSS); dot(p, 0.08, 0.07, 0.25, 1.8, MOSS); dot(p, 0.0, 0.1, 0.2, 1.6, '#86b35a');
  });
  // Three pumpkins (o.col), the big one carved and lit from inside.
  A('spooky.pumpkins', 16, 2.4, 1, 0, function (p, o) {
    p.shadow(0, 0, 0, 0.24);
    var c = p.ctx;
    function pumpkin(x, y, r, lit) {
      p.ball(x, y, r * 6, r, o.col);
      var sx = p.sx(x, y), sy = p.sy(x, y, r * 6), pr = r * 45;
      c.strokeStyle = X.shade(o.col, 0.72); c.lineWidth = 0.8;
      c.beginPath(); c.ellipse(sx, sy, pr * 0.45, pr * 0.95, 0, 0, TAU); c.stroke();
      p.line(x, y, r * 11.2, x + 0.02, y, r * 13, '#4f7a2e', 2);
      if (lit) {
        c.fillStyle = '#ffd84a';
        c.beginPath(); c.moveTo(sx - pr * 0.5, sy - pr * 0.25); c.lineTo(sx - pr * 0.2, sy - pr * 0.25); c.lineTo(sx - pr * 0.35, sy - pr * 0.5); c.fill();
        c.beginPath(); c.moveTo(sx + pr * 0.5, sy - pr * 0.25); c.lineTo(sx + pr * 0.2, sy - pr * 0.25); c.lineTo(sx + pr * 0.35, sy - pr * 0.5); c.fill();
        c.beginPath(); c.moveTo(sx - pr * 0.5, sy + pr * 0.15); c.lineTo(sx + pr * 0.5, sy + pr * 0.15); c.lineTo(sx + pr * 0.3, sy + pr * 0.45); c.lineTo(sx, sy + pr * 0.3); c.lineTo(sx - pr * 0.3, sy + pr * 0.45); c.fill();
      }
    }
    pumpkin(-0.13, -0.08, 0.1, false);
    pumpkin(0.14, -0.06, 0.08, false);
    pumpkin(0.0, 0.1, 0.15, true);
  });
  // A stone crypt: a pitched roof along local x, a dark door with steps on +y, a cross on the gable.
  A('spooky.crypt', 0, 13, 0, 0, function (p) {
    var st = '#a2a3a8', roof = '#5f6470', rot = p.rot, W = 0.72, D = 0.62, WALL = 5.4, RIDGE = 9.2;
    p.shadow(0, 0, 0, 1.0);
    p.box(-0.92, -0.86, 0, 0.92, 0.95, 0.5, '#8d8f96');
    p.box(-W, -D, 0.5, W, D, WALL, st);
    // the roof: two slopes and two gables, the far ones first
    var slopeN = [-W - 0.08, -D - 0.1, WALL, W + 0.08, -D - 0.1, WALL, W + 0.08, 0, RIDGE, -W - 0.08, 0, RIDGE];
    var slopeS = [-W - 0.08, D + 0.1, WALL, W + 0.08, D + 0.1, WALL, W + 0.08, 0, RIDGE, -W - 0.08, 0, RIDGE];
    var gW = [-W, -D, WALL, -W, D, WALL, -W, 0, RIDGE - 0.3], gE = [W, -D, WALL, W, D, WALL, W, 0, RIDGE - 0.3];
    var parts = [[0, -0.5, function () { p.face(slopeN, roof); }], [0, 0.5, function () { p.face(slopeS, roof); }],
      [-0.6, 0, function () { p.face(gW, st); }], [0.6, 0, function () { p.face(gE, st); }]];
    sorted(rot, parts);
    if (faces(0, 1, rot)) {
      var door = [0.24, D + 0.005, 0.5];
      for (var i = 0; i <= 8; i++) { var a = Math.PI * i / 8; door.push(0.24 * Math.cos(a), D + 0.005, 3.2 + Math.sin(a) * 1.3); }
      door.push(-0.24, D + 0.005, 0.5);
      p.poly(door, '#23252b', '#6f727b', 1);
      p.box(-0.32, D, 0.25, 0.32, D + 0.18, 0.5, '#8d8f96');
      dot(p, 0.14, D + 0.01, 2.1, 1.4, GOLD);
    }
    // the cross on the ridge
    p.line(W - 0.1, 0, RIDGE, W - 0.1, 0, RIDGE + 2.4, '#8d8f96', 3);
    p.line(W - 0.1, -0.12, RIDGE + 1.6, W - 0.1, 0.12, RIDGE + 1.6, '#8d8f96', 3);
    if (faces(0, 1, rot)) for (i = 0; i < 9; i++) dot(p, -W + rnd(i, 4) * 2 * W, D + 0.02, 0.6 + rnd(i, 8) * 1.4, 2.3, i % 2 ? MOSS : '#86b35a');
    var ivy = function (x) { for (var j = 0; j < 5; j++) dot(p, x, D * (0.2 + rnd(j, 3) * 0.8), 1 + j * 0.9, 2, j % 2 ? MOSS : '#5b8a3c'); };
    if (faces(-1, 0, rot)) ivy(-W - 0.01);
    if (faces(1, 0, rot)) ivy(W + 0.01);
  });
  // A crooked lamp post with a green flame that flickers (frame o.f).
  A('spooky.lamp', 16, 8.4, 1, 0, function (p, o) {
    var c = p.ctx, glow = [0.32, 0.4, 0.28, 0.44, 0.36, 0.3][o.f];
    p.shadow(0, 0, 0, 0.14);
    p.path([0, 0, 0, 0.02, 0, 3, -0.04, 0, 5.2, 0.05, 0, 6.6], '#2b2e36', 2.6);
    p.line(0.05, 0, 6.6, 0.18, 0, 6.9, '#2b2e36', 1.6);
    c.fillStyle = 'rgba(140,255,170,' + glow.toFixed(2) + ')';
    c.beginPath(); c.arc(p.sx(0.18, 0), p.sy(0.18, 0, 6.1), 9, 0, TAU); c.fill();
    p.line(0.18, 0, 6.9, 0.18, 0, 6.6, '#2b2e36', 1);
    p.box(0.13, -0.05, 5.4, 0.23, 0.05, 6.6, '#9cffbe', { top: '#2b2e36' });
    p.cone(0.18, 0, 0.08, 6.6, 7.4, '#2b2e36', 4);
    dot(p, 0.18, 0, 5.9 + (o.f % 3) * 0.08, 1.8, '#e6fff0');
  });
  A('spooky.fence', 0, 4, 0, 0, function (p, o) {
    var zf = zfOf(o), i, iron = '#2b2e36';
    for (i = 0; i < 9; i++) {
      var x = -0.4 + i * 0.1, hh = i % 2 ? 2.6 : 3.0;
      p.line(x, -0.47, zf(x) + 0.3, x, -0.47, zf(x) + hh, iron, 1.3);
      p.cone(x, -0.47, 0.025, zf(x) + hh, zf(x) + hh + 0.5, '#4b1f6b', 4);
    }
    slab(p, -0.5, 0.5, -0.48, -0.46, 0.35, 0.14, iron, null, zf);
    slab(p, -0.5, 0.5, -0.48, -0.46, 2.2, 0.14, iron, null, zf);
    posts(p, o, [-0.47, 0.47], 0.04, -0.51, -0.43, 3.1, '#3a3d46', '#4b1f6b');
    for (i = -1; i <= 1; i += 2) dot(p, i * 0.47, -0.47, zf(i * 0.47) + 3.35, 2.4, '#4b1f6b');
  });
  // Two stone pillars with an iron arch between them, spikes and a moon on top.
  A('spooky.gate', 0, 9, 0, 0, function (p, o) {
    var y = -0.47, iron = '#2b2e36';
    gateway(p, o, function (x, zb) {
      p.box(x - 0.09, y - 0.09, zb, x + 0.09, y + 0.09, zb + 5, '#8d8f96', { top: '#a2a3a8' });
      p.ball(x, y, zb + 5.5, 0.07, '#a2a3a8');
      dot(p, x, y + 0.09, zb + 1, 2, MOSS);
    }, function (zf) {
      var bow = arc(-0.32, y, zf(-0.32) + 4.6, 0.32, y, zf(0.32) + 4.6, 1.6, 10), i;
      p.path(bow, iron, 2.4);
      for (i = 1; i < 10; i += 2) p.line(bow[i * 3], y, bow[i * 3 + 2], bow[i * 3], y, bow[i * 3 + 2] + 0.7, iron, 1.2);
      p.line(-0.32, y, zf(-0.32) + 4.6, 0.32, y, zf(0.32) + 4.6, iron, 1.6);
      // a crescent moon: a disc with a smaller one cut out of it (inside the disc only)
      var c = p.ctx, mx = p.sx(0, y), my = p.sy(0, y, zf(0) + 6.9);
      p.line(0, y, zf(0) + 6.2, 0, y, zf(0) + 6.5, iron, 1.2);
      c.save();
      c.beginPath(); c.arc(mx, my, 4, 0, TAU); c.clip();
      c.fillStyle = '#f3e7a6'; c.fill();
      c.globalCompositeOperation = 'destination-out';
      c.beginPath(); c.arc(mx + 2, my - 1, 3.4, 0, TAU); c.fill();
      c.restore();
    });
  });

  // -------------------------------------------------------------- Vine Temple
  // A carved pole of stacked faces (o.col paint) with outspread wings on top.
  A('jungle.totem', 16, 8.4, 0, 0, function (p, o) {
    var cols = [BARK, o.col, '#2a9d8f', BARK], front = faces(0, 1, p.rot), y = front ? 0.09 : -0.09, i;
    p.shadow(0, 0, 0, 0.18);
    for (i = 0; i < 4; i++) {
      var z = i * 1.5;
      p.box(-0.09, -0.09, z, 0.09, 0.09, z + 1.4, cols[i], { top: X.shade(cols[i], 1.2) });
      if (front || faces(0, -1, p.rot)) {
        dot(p, -0.04, y, z + 0.95, 1.5, '#f4f1e8'); dot(p, 0.04, y, z + 0.95, 1.5, '#f4f1e8');
        dot(p, -0.04, y, z + 0.95, 0.7, '#1b1b1b'); dot(p, 0.04, y, z + 0.95, 0.7, '#1b1b1b');
        p.line(-0.05, y, z + 0.45, 0.05, y, z + 0.45, '#1b1b1b', 1.2);
      }
    }
    p.box(-0.3, -0.05, 5.4, 0.3, 0.05, 5.7, o.col, { top: X.shade(o.col, 1.2) });
    p.box(-0.28, -0.05, 5.7, -0.12, 0.05, 6.1, GOLD);
    p.box(0.12, -0.05, 5.7, 0.28, 0.05, 6.1, GOLD);
    p.cone(0, 0, 0.09, 6, 7.2, GOLD, 4, 0);
  });
  // A great stone head: a heavy brow, a long nose, moss on its crown (faces local +y).
  A('jungle.idol', 30, 7.4, 0, 0, function (p) {
    var st = '#8f9488', rot = p.rot, F = 0.26;
    p.shadow(0, 0, 0, 0.42);
    p.box(-0.34, -0.3, 0, 0.34, 0.3, 0.5, '#7b8075');
    p.box(-0.22, -0.2, 0.5, 0.22, F, 5.6, st);
    p.box(-0.25, -0.22, 5.6, 0.25, F + 0.03, 6.4, X.shade(st, 1.06), { top: MOSS });
    if (faces(0, 1, rot)) {
      p.box(-0.2, F, 3.6, 0.2, F + 0.05, 4.0, X.shade(st, 1.08));
      p.box(-0.04, F, 2.3, 0.04, F + 0.08, 3.6, X.shade(st, 1.1));
      p.box(-0.15, F, 3.15, -0.06, F + 0.01, 3.45, '#3e413b');
      p.box(0.06, F, 3.15, 0.15, F + 0.01, 3.45, '#3e413b');
      p.box(-0.1, F, 1.4, 0.1, F + 0.04, 1.7, '#5d6157');
      dot(p, -0.1, F + 0.01, 3.3, 1.1, '#ffe07a'); dot(p, 0.1, F + 0.01, 3.3, 1.1, '#ffe07a');
    }
    if (faces(1, 0, rot)) p.box(0.22, -0.04, 2.8, 0.26, 0.12, 4.0, X.shade(st, 0.95));
    if (faces(-1, 0, rot)) p.box(-0.26, -0.04, 2.8, -0.22, 0.12, 4.0, X.shade(st, 0.95));
    for (var i = 0; i < 7; i++) dot(p, -0.2 + i * 0.065, F * (rnd(i, 3) - 0.5) * 2, 6.5, 2.2, i % 2 ? MOSS : '#86b35a');
    p.path([0.22, 0.1, 6.3, 0.23, 0.18, 4.8, 0.22, 0.14, 3.4], '#4f8a3a', 1.6);
  });
  // A stepped pyramid with a stair up its +y face and a little shrine on top.
  A('jungle.temple', 0, 14.4, 0, 0, function (p) {
    var st = '#a59c7c', rot = p.rot, steps = [[0.95, 0, 2.4], [0.75, 2.4, 4.8], [0.56, 4.8, 7.2], [0.38, 7.2, 9.4]], i;
    p.shadow(0, 0, 0, 1.0);
    for (i = 0; i < steps.length; i++) {
      var s = steps[i];
      p.box(-s[0], -s[0], s[1], s[0], s[0], s[2], X.shade(st, 1 - i * 0.03), { top: X.shade(st, 1.18) });
    }
    if (faces(0, 1, rot)) {
      for (i = 0; i < 12; i++) {
        var z = i * 0.78, y0 = 0.95 - i * 0.048;
        p.box(-0.22, y0 - 0.06, z, 0.22, y0, z + 0.78, '#bdb491', { top: '#d6cdaa' });
      }
    }
    p.box(-0.24, -0.24, 9.4, 0.24, 0.24, 12, '#9a9172', { top: '#b8af8d' });
    p.cone(0, 0, 0.34, 12, 13.6, '#8b8266', 4, 0);
    if (faces(0, 1, rot)) p.box(-0.08, 0.24, 9.4, 0.08, 0.245, 11, '#2a2620');
    // vines down the faces that look at the camera
    var vine = function (x0, y0, dx, dy) {
      for (var j = 0; j < 10; j++) {
        var t = j / 9, x = x0 + dx * rnd(j, 5), y = y0 + dy * rnd(j, 7);
        dot(p, x, y, 0.8 + t * 8.2 * rnd(j, 9), 2.2, j % 2 ? MOSS : '#4f8a3a');
      }
    };
    if (faces(1, 0, rot)) vine(0.96, -0.9, 0, 1.8);
    if (faces(-1, 0, rot)) vine(-0.96, -0.9, 0, 1.8);
    if (faces(0, 1, rot)) { vine(-0.9, 0.96, 0.6, 0); vine(0.3, 0.96, 0.6, 0); }
    if (faces(0, -1, rot)) vine(-0.9, -0.96, 1.8, 0);
  });
  // A bamboo torch: a woven cup and a flame that flickers (frame o.f).
  A('jungle.torch', 12, 6.6, 1, 0, function (p, o) {
    var c = p.ctx, sw = [0, 1, -1, 0.5, -0.5, 1][o.f];
    p.shadow(0, 0, 0, 0.1);
    p.line(0, 0, 0, 0, 0, 4.4, '#9a8448', 2.6);
    p.line(0, 0, 0, 0, 0, 4.4, '#c9b458', 1.2);
    p.frustum(0, 0, 0.04, 0.07, 4.2, 4.9, '#8a6a3a', 6, '#4a3020');
    var x = p.sx(0, 0), y = p.sy(0, 0, 4.9);
    c.fillStyle = 'rgba(255,170,60,0.3)'; c.beginPath(); c.arc(x, y - 5, 8, 0, TAU); c.fill();
    c.fillStyle = '#ff8a24';
    c.beginPath(); c.moveTo(x - 3.4, y); c.quadraticCurveTo(x - 3, y - 6, x + sw, y - 11 - (o.f % 2)); c.quadraticCurveTo(x + 3, y - 6, x + 3.4, y); c.fill();
    c.fillStyle = '#ffe07a';
    c.beginPath(); c.moveTo(x - 1.6, y); c.quadraticCurveTo(x - 1.4, y - 3.5, x + sw * 0.5, y - 6.5); c.quadraticCurveTo(x + 1.5, y - 3.5, x + 1.6, y); c.fill();
  });
  // Two posts of stacked blocks under a lintel, hung with vines.
  A('jungle.gate', 0, 8.4, 0, 0, function (p, o) {
    var y = -0.46, st = '#a59c7c';
    gateway(p, o, function (x, zb) {
      for (var k = 0; k < 4; k++) p.box(x - 0.1 + (k % 2) * 0.01, y - 0.1, zb + k * 1.4, x + 0.1 - (k % 2) * 0.01, y + 0.1, zb + k * 1.4 + 1.38, X.shade(st, 1 - (k % 2) * 0.06));
    }, function (zf) {
      slab(p, -0.52, 0.52, y - 0.12, y + 0.12, 5.6, 0.9, X.shade(st, 1.04), '#b8af8d', zf);
      var yy = nearFace(p, y - 0.12, y + 0.12);
      for (var i = 0; i < 9; i++) {
        var x = -0.42 + i * 0.105, len = 0.8 + 2.2 * rnd(i, 4);
        p.line(x, yy, zf(x) + 6.0, x + 0.01, yy, zf(x) + 6.0 - len, '#4f8a3a', 1.2);
        dot(p, x, yy, zf(x) + 6.0 - len, 2, i % 2 ? MOSS : '#5b9a42');
        dot(p, x, yy, zf(x) + 6.3, 2.3, i % 3 ? '#4f8a3a' : MOSS);
      }
      dot(p, 0.0, yy, zf(0) + 6.05, 2.2, '#e8483f');
    });
  });
  // Two broken columns and a third fallen across the tile, with vines.
  A('jungle.ruin', 30, 7, 0, 0, function (p) {
    var st = '#b3ab8e', dk = '#958d70';
    p.shadow(0, 0, 0, 0.4);
    sorted(p.rot, [
      [-0.2, -0.2, function () {
        p.box(-0.32, -0.32, 0, -0.08, -0.08, 0.4, dk);
        p.cyl(-0.2, -0.2, 0.09, 0.4, 5.4, st, 8, '#cfc6a2');
        p.cone(-0.2, -0.2, 0.09, 5.4, 6.2, st, 5);
        dot(p, -0.15, -0.12, 2, 2.2, MOSS); dot(p, -0.13, -0.16, 3.4, 2, '#5b9a42');
      }],
      [0.22, -0.18, function () {
        p.box(0.1, -0.3, 0, 0.34, -0.06, 0.4, dk);
        p.cyl(0.22, -0.18, 0.09, 0.4, 2.6, st, 8, '#cfc6a2');
      }],
      [0.02, 0.22, function () {
        p.box(-0.32, 0.14, 0, 0.3, 0.3, 0.6, st, { top: '#cfc6a2' });
        p.line(-0.25, 0.3, 0.05, -0.25, 0.3, 0.55, dk, 1);
        p.line(0.05, 0.3, 0.05, 0.05, 0.3, 0.55, dk, 1);
        dot(p, 0.15, 0.24, 0.7, 2.2, MOSS);
      }],
      [0.3, 0.3, function () { p.box(0.24, 0.24, 0, 0.4, 0.4, 0.5, dk); }],
    ]);
  });
})();
