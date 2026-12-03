// 36-scenery.ui.js -- scenery, UI half: procedural sprites for every
// catalogue piece, the element drawers (quadrant pieces of one tile are
// drawn in depth order, edge pieces in front of or behind the tile's
// content, big pieces through footprint strips), the scenery window with a
// thumbnail grid drawn from the same sprite builders, the placement /
// removal tool, and the inspect window of a piece that stands. UI LAYER.
//
// The scenery window is open exactly while the placement tool is armed:
// opening it arms the tool with the piece it shows, and the tool names the
// window (`window: 'scenery'`), so the tool rule of 73-input.ui.js closes it
// on Escape, a right-click or another tool, and cancels the tool when it is
// closed. With no tool active a click on a piece opens its inspect window
// (remove, repaint, turn).
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, R = G.render, UI = G.ui, W = G.w, X = G.gfx, I = G.iso, SC = G.scenery, h = UI.h;
  var PAL = X.PAL, STEP = G.C.LAND_STEP, QX = SC.QX, QY = SC.QY, TAU = Math.PI * 2;

  var LEAF = '#46a652', LEAF_D = '#2f7f47', TRUNK = PAL.trunk, STONE = '#cdc7b9', STONE_D = '#aaa497';
  var BRASS = '#dba743', COPPER = '#c8743c', IRON = '#3d414c', SOIL = '#7a5236', WATER = '#7cc8f2', CREAM = '#f3ead8';

  // ------------------------------------------------------------ pen helpers
  function depth(x, y, rot) { return I.u(x, y, rot) + I.v(x, y, rot); }
  /** Does a vertical side with map normal (nx, ny) face the camera? */
  function faces(nx, ny, rot) { return depth(nx, ny, rot) > 0; }
  /** Run [[x, y, fn], ...] back to front for this rotation. */
  function sorted(rot, list) {
    list.sort(function (a, b) { return depth(a[0], a[1], rot) - depth(b[0], b[1], rot); });
    for (var i = 0; i < list.length; i++) list[i][2]();
  }
  /** Faceted crown: bottom at z, radius r (tiles), height hh (zu). */
  function blob(p, x, y, z, r, hh, col, n) {
    n = n || 7;
    p.frustum(x, y, r * 0.6, r, z, z + hh * 0.36, X.shade(col, 0.84), n, col);
    p.frustum(x, y, r, r * 0.72, z + hh * 0.36, z + hh * 0.72, col, n, col);
    p.cone(x, y, r * 0.72, z + hh * 0.72, z + hh, X.shade(col, 1.1), n);
  }
  /** Screen-space dot at a 3D point. */
  function dot(p, x, y, z, rpx, color) {
    var c = p.ctx;
    c.beginPath();
    c.arc(p.sx(x, y), p.sy(x, y, z), rpx, 0, TAU);
    c.fillStyle = color;
    c.fill();
  }
  /** Upright box whose bottom follows zf(x): walls on sloping edges. */
  function slab(p, x0, x1, y0, y1, z0, hh, col, top, zf) {
    var a = zf(x0) + z0, b = zf(x1) + z0, rot = p.rot;
    if (faces(0, -1, rot)) p.face([x0, y0, a, x1, y0, b, x1, y0, b + hh, x0, y0, a + hh], col);
    if (faces(0, 1, rot)) p.face([x0, y1, a, x1, y1, b, x1, y1, b + hh, x0, y1, a + hh], col);
    if (faces(-1, 0, rot)) p.face([x0, y0, a, x0, y1, a, x0, y1, a + hh, x0, y0, a + hh], col);
    if (faces(1, 0, rot)) p.face([x1, y0, b, x1, y1, b, x1, y1, b + hh, x1, y0, b + hh], col);
    p.face([x0, y0, a + hh, x1, y0, b + hh, x1, y1, b + hh, x0, y1, a + hh], top || col);
  }
  /** Flat circle on a vertical wall face: axis 'x' = face normal along y, 'y' = along x. */
  function wallDisc(p, axis, cx, cy, cz, r, fill, stroke) {
    var pts = [];
    for (var i = 0; i < 14; i++) {
      var a = i / 14 * TAU, d = Math.cos(a) * r, e = Math.sin(a) * r * G.C.ZU_PER_TILE;
      pts.push(axis === 'x' ? cx + d : cx, axis === 'x' ? cy : cy + d, cz + e);
    }
    p.poly(pts, fill, stroke, 1);
  }
  function tint(col, v) { return v === 1 ? X.shade(col, 0.9) : v === 2 ? X.shade(col, 1.1) : col; }
  // Garden colours by state: 0 lush, 1 thirsty, 2 wilted.
  function gcol(col, st) { return st === 0 ? col : st === 1 ? X.mix(col, '#b9a36a', 0.5) : '#8d7a55'; }
  function gleaf(st) { return st === 0 ? LEAF : st === 1 ? '#8aa455' : '#9a8f55'; }

  // ---------------------------------------------------------------------- art
  // ART[id] = {r: half width in L-px (single-tile pieces), hz: drawn height in
  // zu, sym: looks the same from all four sides, vars: shape variants,
  // draw(p, o, c)} with o = {col, rot, v, st, f, s}.
  // ART is the flat art skin's table 'scenery' (72-skins.ui.js); drawing asks the active skin
  // through artOf(id).
  var ART = G.skins.table('flat', 'scenery');
  function A(id, r, hz, sym, vars, draw) { ART[id] = { r: r, hz: hz, sym: !!sym, vars: vars || 0, draw: draw }; }
  var SIZE3 = [1, 0.88, 1.1];

  function leafy(col) {
    return function (p, o) {
      var k = SIZE3[o.v], c = Array.isArray(col) ? col[o.v] : tint(col, o.v);
      p.shadow(0, 0, 0, 0.34);
      p.cyl(0, 0, 0.06, 0, 3.4, TRUNK, 6);
      blob(p, -0.12, -0.1, 3.3 * k, 0.28 * k, 4.4 * k, X.shade(c, 0.88));
      blob(p, 0.05, 0.04, 2.6 * k, 0.42 * k, 7.2 * k, c);
    };
  }
  A('tree.oak', 30, 11, 1, 3, leafy(LEAF));
  A('tree.maple', 30, 11, 1, 3, leafy(['#e2692a', '#d5452b', '#f0a030']));
  A('tree.apple', 30, 10, 1, 3, function (p, o) {
    var k = SIZE3[o.v];
    p.shadow(0, 0, 0, 0.32);
    p.cyl(0, 0, 0.055, 0, 3, TRUNK, 6);
    blob(p, 0, 0, 2.4 * k, 0.4 * k, 6.4 * k, '#58b04a');
    var pts = [[0.2, 0.22, 4], [-0.05, 0.36, 4.6], [0.34, -0.02, 5], [0.12, 0.2, 6.2], [-0.2, 0.26, 5.6], [0.28, 0.1, 3.6]];
    for (var i = 0; i < pts.length; i++) dot(p, pts[i][0] * k, pts[i][1] * k, pts[i][2] * k, 2, '#e23b33');
  });
  A('tree.blossom', 30, 10, 1, 3, function (p, o) {
    var k = SIZE3[o.v];
    p.shadow(0, 0, 0, 0.36);
    p.cyl(0, 0, 0.055, 0, 3.2, '#5d4037', 6);
    blob(p, -0.16, -0.08, 2.9 * k, 0.26 * k, 3.6 * k, '#f29cc0');
    blob(p, 0.14, 0.08, 2.7 * k, 0.3 * k, 4 * k, '#f6b4d0');
    blob(p, 0, 0, 4 * k, 0.3 * k, 4.2 * k, '#fac9dd');
  });
  A('tree.willow', 30, 10.5, 1, 3, function (p, o) {
    var k = SIZE3[o.v], c = tint('#a3c64a', o.v);
    p.shadow(0, 0, 0, 0.4);
    p.cyl(0, 0, 0.07, 0, 4, TRUNK, 6);
    p.frustum(0, 0, 0.42 * k, 0.46 * k, 1.8, 6.2 * k, X.shade(c, 0.92), 9, c);
    p.frustum(0, 0, 0.46 * k, 0.3 * k, 6.2 * k, 8.4 * k, c, 9, c);
    p.cone(0, 0, 0.3 * k, 8.4 * k, 9.8 * k, X.shade(c, 1.1), 9);
    for (var i = 0; i < 7; i++) {
      var a = 0.5 + i * 0.42, x = Math.cos(a) * 0.44 * k, y = Math.sin(a) * 0.44 * k;
      p.line(x, y, 6 * k, x, y, 1.9 + (i % 3) * 0.5, X.shade(c, 0.74), 1);
    }
  });
  A('tree.birch', 22, 11, 1, 3, function (p, o) {
    var k = SIZE3[o.v];
    p.shadow(0, 0, 0, 0.2);
    p.cyl(0, 0, 0.04, 0, 7 * k, '#f1ede4', 6);
    for (var i = 0; i < 4; i++) p.line(-0.03, 0.03, 1 + i * 1.3, 0.02, 0.04, 1.1 + i * 1.3, '#4a443c', 1);
    blob(p, -0.07, -0.05, 4.2 * k, 0.16, 3 * k, '#7fbf4e');
    blob(p, 0.03, 0.03, 5.2 * k, 0.22, 5 * k, '#97d05e');
  });
  function conifer(col, tiers, snow) {
    return function (p, o) {
      var k = SIZE3[o.v], c = tint(col, o.v);
      p.shadow(0, 0, 0, tiers[0][0] * 0.9);
      p.cyl(0, 0, 0.045, 0, 2.2, TRUNK, 6);
      for (var i = 0; i < tiers.length; i++) {
        var t = tiers[i];
        p.cone(0, 0, t[0] * k, t[1] * k, t[2] * k, X.shade(c, 1 + i * 0.05), 7);
        if (snow) p.cone(0, 0, t[0] * k * 0.6, (t[1] + (t[2] - t[1]) * 0.42) * k, (t[2] + 0.08) * k, '#f4f8fc', 7);
      }
    };
  }
  A('tree.pine', 22, 10, 1, 3, conifer('#2f7f47', [[0.3, 1.5, 5.2], [0.24, 3.9, 7.4], [0.17, 6.2, 9.6]]));
  A('tree.fir', 24, 13, 1, 3, conifer('#2a6e55', [[0.34, 1.5, 5.6], [0.28, 4.2, 8.2], [0.21, 6.9, 10.6], [0.13, 9.3, 12.6]]));
  A('tree.snowfir', 22, 13.2, 1, 3, conifer('#2e7460', [[0.3, 1.5, 5.4], [0.24, 4.1, 8], [0.18, 6.8, 10.2], [0.11, 9, 11.8]], true));
  A('tree.cypress', 16, 11.5, 1, 3, function (p, o) {
    var k = SIZE3[o.v], c = tint('#33724a', o.v);
    p.shadow(0, 0, 0, 0.18);
    p.cyl(0, 0, 0.04, 0, 1.4, TRUNK, 6);
    p.frustum(0, 0, 0.1, 0.16, 1, 5 * k, c, 7, c);
    p.frustum(0, 0, 0.16, 0.11, 5 * k, 8.6 * k, c, 7, c);
    p.cone(0, 0, 0.11, 8.6 * k, 11.2 * k, X.shade(c, 1.08), 7);
  });
  A('tree.palm', 26, 10.5, 1, 3, function (p, o) {
    var k = SIZE3[o.v], lean = [0.1, -0.08, 0.04][o.v], top = 8.4 * k, i;
    p.shadow(0, 0, 0, 0.22);
    p.path([0, 0, 0, lean * 0.35, 0, top * 0.35, lean * 0.8, 0, top * 0.72, lean, 0, top], '#9a7448', 4);
    p.path([0, 0, 0, lean * 0.35, 0, top * 0.35, lean * 0.8, 0, top * 0.72, lean, 0, top], '#b48a58', 1.6);
    var leaves = [];
    for (i = 0; i < 8; i++) leaves.push(i / 8 * TAU + 0.3);
    leaves.sort(function (a, b) { return (Math.cos(a) + Math.sin(a)) - (Math.cos(b) + Math.sin(b)); });
    for (i = 0; i < 8; i++) {
      var a = leaves[i], cx = Math.cos(a), cy = Math.sin(a), px = -cy * 0.07, py = cx * 0.07;
      p.poly([lean, 0, top, lean + cx * 0.2 + px, cy * 0.2 + py, top + 0.8, lean + cx * 0.44, cy * 0.44, top - 1.6, lean + cx * 0.2 - px, cy * 0.2 - py, top + 0.8],
        i % 2 ? '#4caf50' : '#3b9646');
    }
    dot(p, lean + 0.03, 0.04, top - 0.3, 2, '#6d4c2f');
    dot(p, lean - 0.04, 0.05, top - 0.5, 2, '#7a5636');
  });
  A('tree.cactus', 18, 6.5, 1, 3, function (p, o) {
    var c = '#4f9d5b', hh = [5.2, 4.4, 5.8][o.v];
    p.shadow(0, 0, 0, 0.16);
    if (o.v !== 1) { p.box(-0.25, -0.03, 2.2, -0.07, 0.03, 2.7, c); p.cyl(-0.23, 0, 0.045, 2.7, 4.2, c, 6); p.ball(-0.23, 0, 4.2, 0.045, c); }
    p.cyl(0, 0, 0.085, 0, hh, c, 8, X.shade(c, 1.1));
    p.ball(0, 0, hh, 0.085, X.shade(c, 1.05));
    p.box(0.07, -0.03, 1.6, 0.24, 0.03, 2.1, c); p.cyl(0.22, 0, 0.045, 2.1, 3.4, c, 6); p.ball(0.22, 0, 3.4, 0.045, c);
    if (o.v === 2) dot(p, 0, 0, hh + 0.5, 2.2, '#f06292');
  });
  A('tree.bamboo', 18, 9, 1, 3, function (p, o) {
    var st = [[-0.1, -0.06, 7.4], [0.08, -0.08, 8.4], [-0.04, 0.04, 8.8], [0.1, 0.06, 7], [0, 0.11, 6.4]], i;
    p.shadow(0, 0, 0, 0.2);
    for (i = 0; i < st.length; i++) {
      var s = st[i], lean = (i - 2) * 0.03 + (o.v - 1) * 0.02;
      p.line(s[0], s[1], 0, s[0] + lean, s[1], s[2], '#7cb342', 2);
      p.line(s[0], s[1], 0, s[0] + lean, s[1], s[2], '#9ccc65', 0.8);
      p.cone(s[0] + lean, s[1], 0.09, s[2] - 1.6, s[2] + 0.6, '#8bc34a', 5);
      p.cone(s[0] + lean * 0.6, s[1], 0.07, s[2] * 0.55, s[2] * 0.55 + 1.4, '#7cb342', 5);
    }
  });

  A('shrub.box', 14, 2.6, 1, 3, function (p, o) {
    p.shadow(0, 0, 0, 0.2);
    blob(p, 0, 0, 0, 0.2 * SIZE3[o.v], 2.4 * SIZE3[o.v], tint(LEAF_D, o.v));
  });
  A('shrub.rose', 14, 2.6, 1, 0, function (p, o) {
    p.shadow(0, 0, 0, 0.2);
    blob(p, 0, 0, 0, 0.21, 2.2, LEAF);
    var pts = [[0.1, 0.12, 1.2], [-0.08, 0.16, 1.5], [0.16, -0.02, 1.6], [0, 0.1, 2], [-0.14, 0.02, 1], [0.05, 0, 2.2], [0.14, 0.1, 0.7]];
    for (var i = 0; i < pts.length; i++) dot(p, pts[i][0], pts[i][1], pts[i][2], 1.8, o.col);
  });
  A('shrub.fern', 14, 2, 1, 0, function (p) {
    p.shadow(0, 0, 0, 0.18);
    var ls = [];
    for (var i = 0; i < 8; i++) ls.push(i / 8 * TAU + 0.2);
    ls.sort(function (a, b) { return (Math.cos(a) + Math.sin(a)) - (Math.cos(b) + Math.sin(b)); });
    for (i = 0; i < 8; i++) {
      var a = ls[i], cx = Math.cos(a), cy = Math.sin(a);
      p.poly([0, 0, 0.1, cx * 0.12 - cy * 0.05, cy * 0.12 + cx * 0.05, 1.3, cx * 0.25, cy * 0.25, 0.7, cx * 0.12 + cy * 0.05, cy * 0.12 - cx * 0.05, 1.3], i % 2 ? '#5fae4a' : '#4c9a41');
    }
  });
  A('grass.pampas', 14, 4, 1, 0, function (p) {
    p.shadow(0, 0, 0, 0.16);
    for (var i = 0; i < 9; i++) {
      var a = i / 9 * TAU, cx = Math.cos(a), cy = Math.sin(a);
      p.path([0, 0, 0, cx * 0.1, cy * 0.1, 1.6, cx * 0.2, cy * 0.2, 1.3], '#7fae4c', 1.2);
    }
    var pl = [[-0.06, -0.04, 3.4], [0.07, -0.02, 3.8], [0, 0.06, 3.1], [-0.02, 0, 4]];
    for (i = 0; i < pl.length; i++) {
      p.line(0, 0, 0, pl[i][0], pl[i][1], pl[i][2] - 0.8, '#c9b88a', 1);
      p.line(pl[i][0], pl[i][1], pl[i][2] - 1, pl[i][0] * 1.2, pl[i][1] * 1.2, pl[i][2], '#efe2bd', 2.6);
    }
  });
  function flowers(p, pts, cols, st, hgt, r) {
    for (var i = 0; i < pts.length; i++) {
      if (st === 1 && i % 3 === 2) continue;
      var x = pts[i][0], y = pts[i][1], zz = st === 2 ? hgt * 0.6 : hgt;
      p.line(x, y, 0.35, x, y, zz, gleaf(st), 1);
      dot(p, x + (st === 2 ? 0.02 : 0), y, zz, r || 2, gcol(cols[i % cols.length], st));
    }
  }
  function grid(n, span) {
    var pts = [];
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) pts.push([-span + x * 2 * span / (n - 1), -span + y * 2 * span / (n - 1)]);
    return pts;
  }
  A('bed.tulip', 32, 2.3, 1, 0, function (p, o) {
    p.box(-0.42, -0.42, 0, 0.42, 0.42, 0.35, SOIL, { top: '#6b4428' });
    flowers(p, grid(5, 0.32), [o.col, X.shade(o.col, 1.25)], o.st, 1.5, 2.1);
  });
  A('bed.mixed', 32, 2.4, 1, 0, function (p, o) {
    p.cyl(0, 0, 0.43, 0, 0.35, STONE_D, 12, '#6b4428');
    var pts = [], i;
    for (i = 0; i < 12; i++) pts.push([Math.cos(i / 12 * TAU) * 0.33, Math.sin(i / 12 * TAU) * 0.33]);
    pts.sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]); });
    flowers(p, pts, ['#e8483f', '#f6c93a', '#ef6aa8', '#9a55d4', '#fbfaf5'], o.st, 1.3, 2.2);
    var inner = [];
    for (i = 0; i < 6; i++) inner.push([Math.cos(i / 6 * TAU + 0.4) * 0.17, Math.sin(i / 6 * TAU + 0.4) * 0.17]);
    inner.sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]); });
    flowers(p, inner, ['#f28a2e', '#fbfaf5', '#3cc4e8'], o.st, 1.7, 2.2);
    blob(p, 0, 0, 0.3, 0.09, 1.9, gleaf(o.st), 6);
  });
  A('bed.rose', 32, 3, 1, 0, function (p, o) {
    p.box(-0.44, -0.44, 0, 0.44, 0.44, 0.3, SOIL, { top: '#6b4428' });
    var hc = gleaf(o.st), cols = ['#d9304a', '#f48fb1', '#fbfaf5', '#f6c93a'];
    p.box(-0.44, -0.44, 0.3, 0.44, -0.36, 0.9, hc); p.box(-0.44, -0.36, 0.3, -0.36, 0.36, 0.9, hc);
    var b = [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]];
    for (var i = 0; i < 4; i++) {
      blob(p, b[i][0], b[i][1], 0.3, 0.14, 2, hc, 6);
      var c = gcol(cols[i], o.st);
      dot(p, b[i][0] + 0.06, b[i][1] + 0.07, 1.4, 2, c); dot(p, b[i][0] - 0.05, b[i][1] + 0.09, 1.9, 2, c);
      dot(p, b[i][0] + 0.09, b[i][1] - 0.02, 2, 2, c); dot(p, b[i][0], b[i][1] + 0.03, 2.4, 2, c);
    }
    p.box(0.36, -0.36, 0.3, 0.44, 0.44, 0.9, hc); p.box(-0.44, 0.36, 0.3, 0.36, 0.44, 0.9, hc);
  });
  A('bed.lavender', 14, 2.4, 1, 0, function (p, o) {
    p.disc(0, 0, 0.02, 0.2, '#6b4428');
    var pts = [[-0.1, -0.08], [0.06, -0.1], [-0.02, -0.01], [0.12, 0.02], [-0.12, 0.06], [0.02, 0.11], [0.1, 0.12]];
    for (var i = 0; i < pts.length; i++) {
      var x = pts[i][0], y = pts[i][1], top = o.st === 2 ? 1.5 : 2.2;
      p.line(x, y, 0, x, y, 1.4, gleaf(o.st), 1.2);
      p.line(x, y, 1.3, x, y, top, gcol('#8e6ad8', o.st), 2.4);
    }
  });

  function basin(p, r) {
    p.cyl(0, 0, r, 0, 0.9, STONE, 12, '#ddd7c9');
    p.disc(0, 0, 0.9, r * 0.84, WATER, '#5fb4e6');
  }
  function spray(p, o, z0, reach, peak, n) {
    var c = p.ctx, i, t;
    for (i = 0; i < n; i++) {
      var a = i / n * TAU + 0.3, cx = Math.cos(a) * reach, cy = Math.sin(a) * reach;
      p.path([0, 0, z0, cx * 0.45, cy * 0.45, z0 + peak, cx, cy, 1], 'rgba(214,240,255,0.85)', 1.3);
      t = ((o.f + i * 2) % 6) / 6;
      var u = t, x = cx * u, y = cy * u, z = z0 + (1 - z0) * u + peak * 4 * u * (1 - u) * 0.55;
      c.fillStyle = '#ffffff';
      c.fillRect(p.sx(x, y) - 1, p.sy(x, y, z) - 1, 2, 2);
    }
  }
  A('fountain.jet', 30, 8, 1, 0, function (p, o) {
    p.shadow(0, 0, 0, 0.44);
    basin(p, 0.42);
    p.cyl(0, 0, 0.07, 0.9, 2.6, STONE, 6);
    p.frustum(0, 0, 0.07, 0.16, 2.6, 3.2, STONE, 8, WATER);
    p.line(0, 0, 3.2, 0, 0, 6.4 + (o.f % 2) * 0.3, 'rgba(214,240,255,0.9)', 2);
    dot(p, 0, 0, 6.6 + (o.f % 3) * 0.25, 2, '#ffffff');
    spray(p, o, 3.2, 0.3, 2.4, 7);
  });
  A('fountain.tiered', 30, 9.5, 1, 0, function (p, o) {
    p.shadow(0, 0, 0, 0.46);
    basin(p, 0.44);
    var tiers = [[0.3, 2.2], [0.2, 4.6], [0.11, 6.6]], i;
    for (i = 0; i < 3; i++) {
      var r = tiers[i][0], z = tiers[i][1], below = i ? tiers[i - 1][1] + 0.5 : 0.9;
      p.cyl(0, 0, 0.05, below, z, STONE, 6);
      p.frustum(0, 0, 0.06, r, z, z + 0.6, STONE, 10, WATER);
      for (var k = 0; k < 6; k++) {
        var a = k / 6 * TAU + i * 0.5 + 0.2, x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (x + y < -0.05) continue;
        p.line(x, y, z + 0.5, x * 1.08, y * 1.08, below, 'rgba(190,230,255,0.8)', 1.6);
        var t = ((o.f + k + i) % 6) / 6;
        dot(p, x * 1.05, y * 1.05, z + 0.5 - (z + 0.5 - below) * t, 1.1, '#ffffff');
      }
    }
    p.line(0, 0, 7.2, 0, 0, 8.6 + (o.f % 2) * 0.3, 'rgba(214,240,255,0.9)', 1.6);
  });
  // Bronze figure on a plinth, a torch held high; it looks along local +y.
  A('statue.bronze', 15, 7.6, 0, 0, function (p) {
    var br = '#b07a3c', dk = '#8a5a2a', hi = '#d49a52', front = faces(0, 1, p.rot);
    p.shadow(0, 0, 0, 0.21);
    p.box(-0.15, -0.15, 0, 0.15, 0.15, 0.45, STONE_D);
    p.box(-0.115, -0.115, 0.45, 0.115, 0.115, 1.75, STONE);
    p.box(-0.13, -0.13, 1.75, 0.13, 0.13, 1.95, STONE_D);
    // the cloak hangs behind the figure: drawn first from the front, last from the back
    var cloak = function () { p.poly([-0.085, -0.05, 4.95, 0.085, -0.05, 4.95, 0.115, -0.08, 2.3, -0.115, -0.08, 2.3], dk); };
    if (front) cloak();
    p.box(-0.066, -0.03, 1.95, -0.012, 0.03, 3.5, dk);        // legs
    p.box(0.012, -0.03, 1.95, 0.066, 0.03, 3.5, dk);
    p.frustum(0, 0, 0.07, 0.095, 3.4, 4.9, br, 6, br);        // body
    p.path([0.075, 0, 4.75, 0.13, 0.01, 5.5, 0.165, 0.02, 6.35], br, 2.6);          // the raised arm
    p.path([-0.075, 0, 4.75, -0.145, 0.03, 4.05, -0.07, 0.05, 3.6], br, 2.4);       // a hand on the hip
    p.ball(0, 0, 5.38, 0.062, hi);
    if (!front) cloak();
    p.line(0.165, 0.02, 6.2, 0.165, 0.02, 6.8, dk, 2);
    dot(p, 0.165, 0.02, 7.0, 2.3, '#f6c93a');
    dot(p, 0.165, 0.02, 7.25, 1.2, '#fff3b0');
  });
  // Two interlocked rings round a golden ball, on a stepped plinth. The rings
  // stand in two upright planes at right angles, so every side shows one of
  // them broad and the other slim.
  A('statue.modern', 30, 8.8, 0, 0, function (p, o) {
    var c = p.ctx, rot = p.rot, cz = 5.3, ZT = G.C.ZU_PER_TILE, cap = c.lineCap;
    // half of a ring in the upright plane through (hx, hy): near = the half towards the camera
    function half(hx, hy, r, near) {
      var pts = [], sgn = depth(hx, hy, rot) >= 0 ? 1 : -1, n = 14;
      for (var i = 0; i <= n; i++) {
        var a = -Math.PI / 2 + i / n * Math.PI, k = Math.cos(a) * r * (near ? sgn : -sgn);
        pts.push(hx * k, hy * k, cz + Math.sin(a) * r * ZT);
      }
      return pts;
    }
    function stroke(pts) {
      p.path(pts, X.shade(o.col, 0.66), 6.2);
      p.path(pts, o.col, 4.3);
      c.save(); c.translate(-0.9, -0.9); p.path(pts, X.shade(o.col, 1.28), 1.1); c.restore();
    }
    var rings = [[0.866, -0.5, 0.42], [0.5, 0.866, 0.33]];
    // the ring that lies more along the line of sight reaches furthest back and furthest forward
    rings.sort(function (a, b) { return Math.abs(depth(b[0], b[1], rot)) - Math.abs(depth(a[0], a[1], rot)); });
    p.shadow(0, 0, 0, 0.36);
    p.box(-0.3, -0.3, 0, 0.3, 0.3, 0.8, STONE);
    p.box(-0.2, -0.2, 0.8, 0.2, 0.2, 1.4, STONE_D);
    p.cyl(0, 0, 0.045, 1.4, cz - 0.42 * ZT + 0.3, IRON, 6);
    c.lineCap = 'round';
    stroke(half(rings[0][0], rings[0][1], rings[0][2], false));
    stroke(half(rings[1][0], rings[1][1], rings[1][2], false));
    p.ball(0, 0, cz, 0.105, '#f6c93a');
    stroke(half(rings[1][0], rings[1][1], rings[1][2], true));
    stroke(half(rings[0][0], rings[0][1], rings[0][2], true));
    c.lineCap = cap;
  });
  // Post clock with a round head: a face on every side, so it reads the same all round.
  A('clock.post', 14, 9.4, 1, 0, function (p) {
    var c = p.ctx, cx = p.sx(0, 0), cy = p.sy(0, 0, 7.1), GOLD = '#e9c46a', cap = c.lineCap, i;
    p.shadow(0, 0, 0, 0.16);
    p.cyl(0, 0, 0.1, 0, 0.35, IRON, 8, '#5a5f6d');
    p.frustum(0, 0, 0.075, 0.038, 0.35, 1.3, IRON, 8, IRON);
    p.cyl(0, 0, 0.028, 1.3, 5.6, IRON, 6);
    p.cyl(0, 0, 0.05, 3.1, 3.32, GOLD, 6);
    p.frustum(0, 0, 0.03, 0.062, 5.5, 5.95, IRON, 6, IRON);
    c.fillStyle = '#23262f'; c.beginPath(); c.ellipse(cx + 2.2, cy + 0.9, 9.4, 10, 0, 0, TAU); c.fill();   // the side of the drum
    c.fillStyle = IRON; c.beginPath(); c.arc(cx, cy, 10, 0, TAU); c.fill();
    c.fillStyle = '#fbfaf5'; c.beginPath(); c.arc(cx, cy, 8, 0, TAU); c.fill();
    c.fillStyle = IRON;
    for (i = 0; i < 12; i++) {
      var a = i / 12 * TAU;
      c.beginPath(); c.arc(cx + Math.cos(a) * 6.3, cy + Math.sin(a) * 6.3, i % 3 ? 0.5 : 1, 0, TAU); c.fill();
    }
    c.strokeStyle = IRON; c.lineCap = 'round';
    c.lineWidth = 1.4; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx, cy - 5.3); c.stroke();
    c.lineWidth = 1.9; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + 3.3, cy + 1.7); c.stroke();
    c.lineCap = cap;
    c.fillStyle = '#c0392b'; c.beginPath(); c.arc(cx, cy, 1.1, 0, TAU); c.fill();
    c.fillStyle = GOLD;
    c.beginPath(); c.moveTo(cx - 3.2, cy - 9.5); c.lineTo(cx, cy - 14.6); c.lineTo(cx + 3.2, cy - 9.5); c.closePath(); c.fill();
    c.beginPath(); c.arc(cx, cy - 15.2, 1.5, 0, TAU); c.fill();
  });
  function pot(p) { p.frustum(0, 0, 0.09, 0.13, 0, 1, '#b9583e', 8, '#6b4428'); }
  A('topiary.tiers', 14, 6.4, 1, 0, function (p) {
    p.shadow(0, 0, 0, 0.18);
    pot(p);
    p.cyl(0, 0, 0.025, 1, 5.4, TRUNK, 5);
    p.ball(0, 0, 2.3, 0.17, LEAF); p.ball(0, 0, 4.2, 0.125, LEAF); p.ball(0, 0, 5.6, 0.085, LEAF);
  });
  A('topiary.spiral', 14, 7.8, 1, 0, function (p) {
    p.shadow(0, 0, 0, 0.18);
    pot(p);
    for (var i = 0; i < 6; i++) {
      var r0 = 0.21 - i * 0.032, z = 1 + i * 1.05;
      p.frustum(0, 0, r0, r0 - 0.05, z, z + 1.05, i % 2 ? X.shade(LEAF, 1.16) : LEAF_D, 8, LEAF);
    }
    p.cone(0, 0, 0.03, 7.3, 7.8, LEAF, 6);
  });
  A('urn', 14, 3.8, 1, 0, function (p, o) {
    p.shadow(0, 0, 0, 0.16);
    p.frustum(0, 0, 0.09, 0.05, 0, 0.7, STONE, 8, STONE);
    p.frustum(0, 0, 0.05, 0.15, 0.7, 2, STONE, 8, STONE);
    p.frustum(0, 0, 0.15, 0.12, 2, 2.4, STONE_D, 8, '#6b4428');
    blob(p, 0, 0, 2.3, 0.13, 1.2, LEAF, 6);
    var pts = [[0.06, 0.08, 3], [-0.07, 0.07, 3.2], [0.1, -0.02, 3.3], [0, 0.03, 3.6], [-0.03, 0.11, 2.8]];
    for (var i = 0; i < pts.length; i++) dot(p, pts[i][0], pts[i][1], pts[i][2], 1.8, o.col);
  });
  A('obelisk', 14, 11, 1, 0, function (p) {
    p.shadow(0, 0, 0, 0.2);
    p.box(-0.15, -0.15, 0, 0.15, 0.15, 0.5, STONE_D);
    p.box(-0.11, -0.11, 0.5, 0.11, 0.11, 1.1, STONE);
    p.frustum(0, 0, 0.12, 0.07, 1.1, 9.6, STONE, 4, STONE);
    p.cone(0, 0, 0.07, 9.6, 10.8, '#e9d27a', 4);
  });
  A('boulder', 14, 2, 1, 3, function (p, o) {
    var k = SIZE3[o.v], c = ['#9a9ca6', '#a59f95', '#8f949c'][o.v];
    p.shadow(0, 0, 0, 0.22 * k);
    p.frustum(-0.06 * k, -0.05, 0.13 * k, 0.07 * k, 0, 0.9 * k, X.shade(c, 0.92), 5, X.shade(c, 1.08));
    p.frustum(0.03, 0.03, 0.2 * k, 0.11 * k, 0, 1.5 * k, c, 6, X.shade(c, 1.14));
  });
  A('flag', 22, 11, 1, 0, function (p, o) {
    p.shadow(0, 0, 0, 0.1);
    p.cyl(0, 0, 0.06, 0, 0.4, STONE_D, 6);
    p.cyl(0, 0, 0.02, 0.4, 10.4, '#dfe3e8', 5);
    p.poly([0.02, 0, 10.2, 0.2, 0.02, 9.9, 0.38, 0, 10.1, 0.38, 0, 8.6, 0.2, 0.02, 8.4, 0.02, 0, 8.7], o.col, PAL.outline, 0.6);
    p.poly([0.2, 0.02, 9.9, 0.38, 0, 10.1, 0.38, 0, 8.6, 0.2, 0.02, 8.4], X.shade(o.col, 0.85));
    dot(p, 0, 0, 10.6, 2, '#f6c93a');
  });

  // ---- edge pieces: drawn along the local north edge (y = -0.5), from the
  // corner at x = -0.5 to the corner at x = +0.5; o.s = slope of that edge.
  function zfOf(o) { return o.s > 0 ? function (x) { return (x + 0.5) * STEP; } : o.s < 0 ? function (x) { return (0.5 - x) * STEP; } : function () { return 0; }; }
  // Lines on the long face that looks at the camera: fn(y) draws at that face.
  function nearFace(p, y0, y1) { return faces(0, 1, p.rot) ? y1 : y0; }
  function posts(p, o, xs, w, y0, y1, hh, col, top) {
    var zf = zfOf(o), list = [];
    xs.forEach(function (x) { list.push([x, -0.5, function () { slab(p, x - w, x + w, y0, y1, 0, hh, col, top, zf); }]); });
    sorted(p.rot, list);
  }
  A('fence.timber', 0, 2, 0, 0, function (p, o) {
    var zf = zfOf(o), w = '#a9764a';
    slab(p, -0.5, 0.5, -0.485, -0.455, 0.5, 0.22, w, null, zf);
    slab(p, -0.5, 0.5, -0.485, -0.455, 1.15, 0.22, w, null, zf);
    posts(p, o, [-0.46, 0, 0.46], 0.035, -0.5, -0.43, 1.7, '#8a5a3c', '#b6834e');
  });
  A('fence.picket', 0, 2, 0, 0, function (p, o) {
    var zf = zfOf(o), xs = [];
    slab(p, -0.5, 0.5, -0.48, -0.46, 0.45, 0.16, X.shade(o.col, 0.86), null, zf);
    slab(p, -0.5, 0.5, -0.48, -0.46, 1.0, 0.16, X.shade(o.col, 0.86), null, zf);
    for (var i = 0; i < 8; i++) xs.push(-0.44 + i * 0.126);
    posts(p, o, xs, 0.035, -0.5, -0.47, 1.5, o.col, o.col);
  });
  function brick(hh) {
    return function (p, o) {
      var zf = zfOf(o), y = nearFace(p, -0.5, -0.38), i;
      slab(p, -0.5, 0.5, -0.5, -0.38, 0, hh, PAL.brick, null, zf);
      for (i = 1; i * 0.7 < hh; i++) p.line(-0.5, y, zf(-0.5) + i * 0.7, 0.5, y, zf(0.5) + i * 0.7, 'rgba(255,235,210,0.35)', 0.6);
      slab(p, -0.5, 0.5, -0.52, -0.36, hh, 0.3, CREAM, null, zf);
      if (hh > 3) posts(p, o, [-0.44, 0.44], 0.06, -0.53, -0.35, hh + 0.7, X.shade(PAL.brick, 0.92), CREAM);
    };
  }
  A('wall.brick', 0, 3, 0, 0, brick(2.2));
  A('wall.bricktall', 0, 5.4, 0, 0, brick(4.2));
  A('railing.iron', 0, 3, 0, 0, function (p, o) {
    var zf = zfOf(o), i;
    for (i = 0; i < 9; i++) {
      var x = -0.4 + i * 0.1;
      p.line(x, -0.47, zf(x) + 0.35, x, -0.47, zf(x) + 2.3, IRON, 1);
      dot(p, x, -0.47, zf(x) + 2.45, 1, '#e9c46a');
    }
    slab(p, -0.5, 0.5, -0.48, -0.46, 0.3, 0.14, IRON, null, zf);
    slab(p, -0.5, 0.5, -0.48, -0.46, 2, 0.14, IRON, null, zf);
    posts(p, o, [-0.47, 0.47], 0.03, -0.5, -0.44, 2.7, IRON, '#5a5f6d');
  });
  A('wall.stone', 0, 2, 0, 0, function (p, o) {
    var zf = zfOf(o), y = nearFace(p, -0.5, -0.36), c = '#aaa595', i;
    slab(p, -0.5, 0.5, -0.5, -0.36, 0, 1.5, c, '#c2bdad', zf);
    p.line(-0.5, y, zf(-0.5) + 0.75, 0.5, y, zf(0.5) + 0.75, 'rgba(60,55,45,0.35)', 0.7);
    for (i = 0; i < 6; i++) {
      var x = -0.42 + i * 0.17 + (i % 2) * 0.05;
      p.line(x, y, zf(x) + (i % 2 ? 0 : 0.75), x, y, zf(x) + (i % 2 ? 0.75 : 1.5), 'rgba(60,55,45,0.35)', 0.7);
    }
  });

  // ---- themed sets, small pieces
  function cog(p, x, y, z, r, hh, col) {
    p.cyl(x, y, r * 1.2, z, z + hh, X.shade(col, 0.8), 8);
    p.cyl(x, y, r, z, z + hh + 0.1, col, 12, X.shade(col, 1.12));
    p.cyl(x, y, r * 0.3, z + hh, z + hh + 0.25, IRON, 6);
  }
  A('gear.cogs', 16, 4, 1, 0, function (p) {
    p.shadow(0, 0, 0, 0.26);
    cog(p, 0, 0, 0, 0.22, 0.7, BRASS);
    cog(p, -0.05, 0.04, 0.8, 0.15, 0.7, COPPER);
    cog(p, 0.03, -0.02, 1.6, 0.09, 0.7, '#b7c0cc');
    p.cyl(0.03, -0.02, 0.025, 2.3, 3.6, IRON, 5);
    dot(p, 0.03, -0.02, 3.7, 2.2, BRASS);
  });
  A('gear.vent', 16, 10, 1, 0, function (p, o) {
    var c = p.ctx;
    p.shadow(0, 0, 0, 0.2);
    p.box(-0.15, -0.15, 0, 0.15, 0.15, 0.7, BRASS);
    p.frustum(0, 0, 0.12, 0.08, 0.7, 6.6, COPPER, 8, COPPER);
    p.cyl(0, 0, 0.1, 3.2, 3.6, BRASS, 8);
    p.cyl(0, 0, 0.11, 6.6, 7.1, BRASS, 8, IRON);
    for (var i = 0; i < 3; i++) {
      var t = ((o.f / 6) + i / 3) % 1;
      c.fillStyle = 'rgba(255,255,255,' + (0.75 * (1 - t)).toFixed(2) + ')';
      c.beginPath(); c.arc(p.sx(0, 0) + (i - 1) * 2 * t, p.sy(0, 0, 7.4 + t * 2.2), 3 + t * 4, 0, TAU); c.fill();
    }
  });
  A('reef.coral', 16, 4.6, 1, 0, function (p, o) {
    p.shadow(0, 0, 0, 0.22);
    p.frustum(0, 0, 0.2, 0.12, 0, 0.6, '#b9ae98', 7, '#cfc5b0');
    var br = [[-0.1, -0.08, 2.6], [0.08, -0.1, 3.4], [-0.02, 0, 4.2], [0.12, 0.04, 2.8], [-0.11, 0.07, 3.2], [0.03, 0.11, 2.2]];
    for (var i = 0; i < br.length; i++) {
      p.frustum(br[i][0], br[i][1], 0.045, 0.03, 0.5, br[i][2], i % 2 ? X.shade(o.col, 0.9) : o.col, 5, o.col);
      p.ball(br[i][0], br[i][1], br[i][2], 0.04, X.shade(o.col, 1.2));
    }
  });
  A('reef.shell', 16, 3.2, 0, 0, function (p) {
    var lo = [], hi = [], i, a;
    p.shadow(0, 0, 0, 0.26);
    for (i = 0; i <= 8; i++) { a = Math.PI * (i / 8); lo.push(Math.cos(a) * 0.24, 0.1 - Math.sin(a) * 0.3, 0.25); }
    lo.push(-0.08, 0.14, 0.1, 0.08, 0.14, 0.1);
    for (i = 0; i <= 8; i++) { a = Math.PI * (i / 8); hi.push(Math.cos(a) * 0.24, 0.1 - Math.sin(a) * 0.22, 0.4 + Math.sin(a) * 2.4); }
    hi.push(-0.08, 0.14, 0.3, 0.08, 0.14, 0.3);
    var back = faces(0, 1, p.rot);
    if (!back) p.poly(hi, '#f7ecd9', '#cdb99a', 0.6);
    p.poly(lo, '#efe0c8', '#cdb99a', 0.6);
    p.ball(0, -0.02, 0.6, 0.06, '#fdfdff');
    if (back) {
      p.poly(hi, '#f7ecd9', '#cdb99a', 0.6);
      for (i = 1; i < 8; i++) { a = Math.PI * (i / 8); p.line(0, 0.14, 0.3, Math.cos(a) * 0.24, 0.1 - Math.sin(a) * 0.22, 0.4 + Math.sin(a) * 2.4, '#d9c5a4', 0.6); }
    }
  });
  A('story.shroom', 16, 5, 1, 0, function (p, o) {
    p.shadow(0, 0, 0, 0.26);
    p.frustum(0, 0, 0.09, 0.07, 0, 2.9, CREAM, 7, CREAM);
    p.frustum(0, 0, 0.3, 0.2, 2.6, 3.7, o.col, 9, o.col);
    p.cone(0, 0, 0.2, 3.7, 4.6, X.shade(o.col, 1.06), 9);
    var sp = [[0.2, 0.12, 3], [-0.06, 0.24, 3.1], [0.08, 0.1, 3.9], [0.24, -0.06, 3.2], [-0.1, 0.08, 4.1]];
    for (var i = 0; i < sp.length; i++) dot(p, sp[i][0], sp[i][1], sp[i][2], 2, '#fffdf5');
  });
  A('story.stump', 18, 4.4, 1, 0, function (p) {
    var c = p.ctx;
    p.shadow(0, 0, 0, 0.26);
    p.frustum(0, 0, 0.21, 0.17, 0, 2.2, '#8a5a3c', 8, '#d9b98a');
    p.disc(0, 0, 2.2, 0.1, null, '#b08a5a');
    p.disc(0, 0, 2.2, 0.05, null, '#b08a5a');
    p.path([0.12, 0.06, 1.6, 0.24, 0.1, 3.4, 0.3, 0.12, 3.6], '#7a5236', 2);
    c.fillStyle = 'rgba(255,214,90,0.35)'; c.beginPath(); c.arc(p.sx(0.3, 0.12), p.sy(0.3, 0.12, 2.7), 7, 0, TAU); c.fill();
    p.line(0.3, 0.12, 3.6, 0.3, 0.12, 3.1, IRON, 0.8);
    p.box(0.27, 0.09, 2.3, 0.33, 0.15, 3.1, '#ffd65a');
    dot(p, -0.04, 0.17, 0.9, 3, '#5d4037');
  });
  A('star.crater', 32, 2, 1, 0, function (p) {
    p.frustum(0, 0, 0.45, 0.31, 0, 1.1, '#8f93a0', 11, '#6f7380');
    p.disc(0, 0, 1.05, 0.27, '#4a4d5a');
    p.disc(0, 0, 1.0, 0.17, '#59e0a0');
    p.disc(-0.03, -0.02, 1.0, 0.09, '#b4ffd6');
    p.frustum(0.3, 0.26, 0.07, 0.04, 0, 0.6, '#8f93a0', 5, '#a7abb5');
  });
  A('star.robot', 16, 6.6, 0, 0, function (p, o) {
    var gy = '#aeb6c2', f = faces(0, 1, p.rot), fx = faces(1, 0, p.rot);
    p.shadow(0, 0, 0, 0.2);
    p.box(-0.1, -0.05, 0, -0.03, 0.05, 1.3, gy); p.box(0.03, -0.05, 0, 0.1, 0.05, 1.3, gy);
    p.line(-0.15, 0, 3, -0.2, 0.02, 1.7, gy, 2); p.line(0.15, 0, 3, 0.2, 0.02, 1.7, gy, 2);
    p.box(-0.13, -0.09, 1.3, 0.13, 0.09, 3.5, o.col);
    p.box(-0.09, -0.07, 3.7, 0.09, 0.07, 5, gy);
    if (f) { dot(p, -0.04, 0.07, 4.4, 1.6, '#ffe066'); dot(p, 0.04, 0.07, 4.4, 1.6, '#ffe066'); dot(p, 0, 0.09, 2.5, 2.2, '#ffffff'); }
    else if (fx) { dot(p, 0.09, 0.02, 4.4, 1.6, '#ffe066'); }
    p.line(0, 0, 5, 0, 0, 6, IRON, 1);
    dot(p, 0, 0, 6.1, 1.8, '#e8483f');
  });

  // ---- themed sets, big pieces (local coordinates span the footprint: -w/2..w/2, -d/2..d/2)
  A('gear.boiler', 0, 12, 0, 0, function (p) {
    p.box(-0.92, -0.92, 0, 0.92, 0.92, 0.8, '#8d6e63');
    sorted(p.rot, [
      [-0.15, -0.12, function () {
        p.cyl(-0.15, -0.12, 0.6, 0.8, 8, BRASS, 14, '#e9c064');
        p.cyl(-0.15, -0.12, 0.62, 2.3, 2.7, COPPER, 14); p.cyl(-0.15, -0.12, 0.62, 5.8, 6.2, COPPER, 14);
        p.frustum(-0.15, -0.12, 0.6, 0.28, 8, 9.6, BRASS, 14, '#e9c064');
        p.cyl(-0.15, -0.12, 0.08, 9.6, 10.4, IRON, 6);
        var c = p.ctx, gx = p.sx(-0.15, -0.12), gy = p.sy(-0.15, -0.12, 4.2) + 14;
        c.fillStyle = IRON; c.beginPath(); c.arc(gx, gy, 6, 0, TAU); c.fill();
        c.fillStyle = '#fbfaf5'; c.beginPath(); c.arc(gx, gy, 4.5, 0, TAU); c.fill();
        c.strokeStyle = '#e8483f'; c.lineWidth = 1; c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + 3, gy - 2); c.stroke();
      }],
      [0.6, 0.55, function () {
        p.cyl(0.6, 0.55, 0.15, 0.8, 11, COPPER, 9);
        p.cyl(0.6, 0.55, 0.19, 11, 11.6, BRASS, 9, IRON);
        p.path([0.6, 0.55, 3.4, 0.35, 0.3, 3.4], '#b7c0cc', 3);
      }],
      [-0.65, 0.6, function () { cog(p, -0.65, 0.6, 0.8, 0.2, 0.6, COPPER); }],
      [0.62, -0.6, function () { p.box(0.4, -0.82, 0.8, 0.84, -0.38, 2.4, '#6d4c41'); p.box(0.44, -0.78, 2.4, 0.8, -0.42, 2.7, BRASS); }],
    ]);
  });
  A('gear.engine', 0, 22, 0, 0, function (p) {
    var rot = p.rot, wall = '#a1887f';
    p.box(-1.42, -1.42, 0, 1.42, 1.42, 1, '#8d8478');
    p.box(-1.05, -1.05, 1, 1.05, 1.05, 2, '#9c9285');
    sorted(rot, [
      [0, 0, function () {
        p.box(-0.55, -0.55, 2, 0.55, 0.55, 15, wall);
        p.box(-0.62, -0.62, 15, 0.62, 0.62, 15.8, BRASS);
        // one wall: a brass-rimmed dial, and a round window on the going train below it
        var hands = function (axis, fx, fy) {
          var dx = axis === 'x' ? 1 : 0, dy = 1 - dx, ZT = G.C.ZU_PER_TILE, i, a, cs, sn;
          wallDisc(p, axis, fx, fy, 11.4, 0.46, BRASS, IRON);
          wallDisc(p, axis, fx, fy, 11.4, 0.38, '#fbfaf5');
          for (i = 0; i < 12; i++) {
            a = i / 12 * TAU; cs = Math.cos(a); sn = Math.sin(a);
            p.line(fx + dx * cs * 0.3, fy + dy * cs * 0.3, 11.4 + sn * 0.3 * ZT, fx + dx * cs * 0.35, fy + dy * cs * 0.35, 11.4 + sn * 0.35 * ZT, IRON, i % 3 ? 0.7 : 1.5);
          }
          p.line(fx, fy, 11.4, fx, fy, 12.75, IRON, 1.5);
          p.line(fx, fy, 11.4, fx + dx * 0.17, fy + dy * 0.17, 10.85, IRON, 2);
          wallDisc(p, axis, fx, fy, 11.4, 0.035, '#c0392b');
          wallDisc(p, axis, fx, fy, 5.5, 0.34, '#2f333d', IRON);
          wallDisc(p, axis, fx, fy, 5.5, 0.27, BRASS);
          wallDisc(p, axis, fx, fy, 5.5, 0.2, '#2f333d');
          for (i = 0; i < 6; i++) {
            a = i / 6 * TAU + 0.35; cs = Math.cos(a); sn = Math.sin(a);
            p.line(fx, fy, 5.5, fx + dx * cs * 0.22, fy + dy * cs * 0.22, 5.5 + sn * 0.22 * ZT, BRASS, 1.3);
          }
          wallDisc(p, axis, fx, fy, 5.5, 0.07, COPPER);
        };
        if (faces(0, 1, rot)) hands('x', 0, 0.56); else hands('x', 0, -0.56);
        if (faces(1, 0, rot)) hands('y', 0.56, 0); else hands('y', -0.56, 0);
        p.cone(0, 0, 0.82, 15.8, 20, '#4f9d8a', 4);
        p.line(0, 0, 20, 0, 0, 21.4, IRON, 1.2);
        dot(p, 0, 0, 21.5, 2.4, BRASS);
      }],
      [-0.98, 0.98, function () { cog(p, -0.98, 0.98, 1, 0.34, 0.6, BRASS); cog(p, -0.98, 0.98, 1.7, 0.2, 0.5, COPPER); }],
      [0.98, -0.98, function () { cog(p, 0.98, -0.98, 1, 0.34, 0.6, COPPER); }],
      [0.98, 0.98, function () {
        p.cyl(0.98, 0.98, 0.17, 1, 11, COPPER, 9);
        p.cyl(0.98, 0.98, 0.21, 11, 11.7, BRASS, 9, IRON);
      }],
      [-0.98, -0.98, function () { p.cyl(-0.98, -0.98, 0.3, 1, 4.4, BRASS, 10, '#e9c064'); p.cone(-0.98, -0.98, 0.3, 4.4, 5.6, COPPER, 10); }],
    ]);
  });
  A('reef.arch', 0, 11, 0, 0, function (p) {
    p.disc(0, 0, 0.02, 0.95, '#e8d9a6');
    var cols = ['#ff8a65', '#f06292'];
    function pillar(x, c) {
      blob(p, x, 0, 0, 0.3, 3.4, c, 7);
      blob(p, x * 0.93, 0, 2.6, 0.24, 3, X.shade(c, 1.08), 7);
      blob(p, x * 0.82, 0, 4.9, 0.19, 2.6, c, 7);
    }
    var arch = function () {
      var pts = [-0.5, 0, 7, -0.3, 0, 9, 0, 0, 9.8, 0.3, 0, 9, 0.5, 0, 7];
      p.path(pts, '#e57373', 10); p.path(pts, '#ff9e80', 5);
    };
    sorted(p.rot, [
      [-0.62, 0, function () { pillar(-0.62, cols[0]); }],
      [0.62, 0, function () { pillar(0.62, cols[1]); }],
      [0, 0.001, arch],
      [0.3, 0.6, function () { p.frustum(0.3, 0.6, 0.05, 0.03, 0, 1.8, '#ba68c8', 5, '#ba68c8'); p.ball(0.3, 0.6, 1.8, 0.05, '#ce93d8'); p.frustum(0.42, 0.52, 0.04, 0.03, 0, 1.2, '#ba68c8', 5, '#ba68c8'); }],
      [-0.4, -0.6, function () { p.frustum(-0.4, -0.6, 0.16, 0.08, 0, 0.9, '#a7b0a0', 6, '#bcc5b5'); p.ball(-0.4, -0.6, 1.1, 0.07, '#ffcc80'); }],
    ]);
  });
  // A wooden hull run aground with its bow (+x) in the air: stern castle,
  // a hole in the deck, a broken mast with what is left of a sail.
  A('reef.wreck', 0, 13.5, 0, 0, function (p) {
    var rot = p.rot, wood = '#8a6344', dk = '#5c4330', deck = '#b08a5e', gap = '#2e2118', i;
    var xs = [-1.3, -0.75, 0.05, 0.8, 1.38], hw = [0.46, 0.6, 0.58, 0.36, 0.03], zk = [0.5, 0.15, 0.15, 0.7, 2.6], zd = [3.5, 3.0, 3.0, 3.6, 5.0];
    var s = faces(0, 1, rot) ? 1 : -1;        // the side of the hull the camera sees
    function hull() {
      if (faces(-1, 0, rot)) {                // the stern
        p.face([-1.3, -hw[0] * 0.5, zk[0], -1.3, hw[0] * 0.5, zk[0], -1.3, hw[0], zd[0], -1.3, -hw[0], zd[0]], dk);
      }
      for (i = 0; i < 4; i++) {
        p.face([xs[i], s * hw[i] * 0.5, zk[i], xs[i + 1], s * hw[i + 1] * 0.5, zk[i + 1], xs[i + 1], s * hw[i + 1], zd[i + 1], xs[i], s * hw[i], zd[i]], wood);
      }
      for (var k = 1; k <= 3; k++) {          // strakes
        var t = k / 4, line = [];
        for (i = 0; i < 5; i++) line.push(xs[i], s * hw[i] * (0.5 + 0.5 * t), zk[i] + (zd[i] - zk[i]) * t);
        p.path(line, dk, 0.7);
      }
      // sprung planks amidships
      p.poly([-0.5, s * 0.47, 1.3, -0.1, s * 0.47, 1.2, -0.12, s * 0.52, 2.0, -0.55, s * 0.53, 2.1], gap);
      p.line(-0.42, s * 0.5, 1.3, -0.4, s * 0.53, 2.1, wood, 1.2);
      p.line(-0.25, s * 0.5, 1.25, -0.24, s * 0.52, 2.05, wood, 1.2);
      var top = [];
      for (i = 0; i < 5; i++) top.push(xs[i], hw[i], zd[i]);
      for (i = 4; i >= 0; i--) top.push(xs[i], -hw[i], zd[i]);
      p.poly(top, X.shade(deck, X.FACE_TOP));
      for (var y = -1; y <= 1; y++) {         // deck planks
        var pl = [];
        for (i = 0; i < 5; i++) pl.push(xs[i], y * hw[i] * 0.5, zd[i] + 0.02);
        p.path(pl, 'rgba(70,48,30,0.45)', 0.6);
      }
      p.poly([0.2, -0.28, 3.15, 0.62, -0.2, 3.5, 0.66, 0.16, 3.52, 0.34, 0.3, 3.28, 0.14, 0.05, 3.1], gap);     // the hole
      p.prism([[-1.3, -0.46], [-0.78, -0.59], [-0.78, 0.59], [-1.3, 0.46]], 3.0, 4.7, wood, deck);              // stern castle
      if (faces(1, 0, rot)) { p.line(-0.78, -0.2, 3.7, -0.78, -0.2, 4.3, gap, 2.2); p.line(-0.78, 0.2, 3.7, -0.78, 0.2, 4.3, gap, 2.2); }
    }
    function rig() {
      p.line(1.38, 0, 5.0, 1.82, 0, 6.3, dk, 2.2);                              // bowsprit
      p.line(0.1, 0, 3.05, -0.32, 0.1, 10.6, '#4a3626', 3.4);                   // the mast, leaning aft
      p.line(-0.32, 0.1, 10.6, 1.38, 0, 5.0, 'rgba(50,36,24,0.7)', 0.6);        // a stay to the bow
      p.poly([-0.72, 0.1, 8.5, 0.16, 0.1, 9.25, 0.1, 0.1, 7.3, -0.12, 0.1, 6.5, -0.3, 0.1, 7.4, -0.58, 0.1, 6.6], '#efe6cf', '#c9bea0', 0.6);
      p.line(-0.8, 0.1, 8.45, 0.24, 0.1, 9.32, '#4a3626', 2);                   // the yard
    }
    p.disc(0, 0, 0.02, 1.18, '#e8d9a6');
    sorted(rot, [
      [0, 0, function () { hull(); rig(); }],
      [-0.95, 0.82, function () { p.frustum(-0.95, 0.82, 0.16, 0.08, 0, 0.9, '#a7b0a0', 6, '#bcc5b5'); }],
      [1.05, -0.72, function () { p.frustum(1.05, -0.72, 0.05, 0.03, 0, 1.5, '#f06292', 5, '#f06292'); p.ball(1.05, -0.72, 1.5, 0.05, '#f8a5c2'); p.frustum(1.16, -0.62, 0.04, 0.03, 0, 1, '#ff8a65', 5, '#ff8a65'); }],
      [0.9, 0.85, function () { p.frustum(0.9, 0.85, 0.11, 0.05, 0, 0.6, '#9aa393', 5, '#b3bcab'); }],
      [-1.05, -0.8, function () { p.frustum(-1.05, -0.8, 0.045, 0.03, 0, 1.3, '#ba68c8', 5, '#ba68c8'); p.ball(-1.05, -0.8, 1.3, 0.045, '#ce93d8'); }],
    ]);
  });
  A('story.cottage', 0, 13, 0, 0, function (p) {
    var rot = p.rot, cap = '#d9432f';
    p.shadow(0, 0, 0, 1.0);
    p.cyl(0, 0, 0.62, 0, 5.6, CREAM, 14);
    if (faces(0, 1, rot)) {
      p.poly([-0.17, 0.62, 0, 0.17, 0.62, 0, 0.17, 0.62, 2.5, 0, 0.62, 3.3, -0.17, 0.62, 2.5], '#8a5a3c', '#5d4037', 0.8);
      dot(p, 0.1, 0.62, 1.4, 1.4, BRASS);
    }
    if (faces(1, 0, rot)) wallDisc(p, 'y', 0.62, 0, 3, 0.16, '#ffe082', '#8a5a3c');
    if (faces(-1, 0, rot)) wallDisc(p, 'y', -0.62, 0, 3, 0.16, '#ffe082', '#8a5a3c');
    if (faces(0, -1, rot)) wallDisc(p, 'x', 0, -0.62, 3, 0.16, '#ffe082', '#8a5a3c');
    var chimney = function () { p.cyl(0.42, -0.42, 0.1, 7, 11.4, '#8d6e63', 6, IRON); };
    if (depth(0.42, -0.42, rot) < 0) chimney();
    p.frustum(0, 0, 1.04, 0.78, 5, 7.6, cap, 14, cap);
    p.frustum(0, 0, 0.78, 0.34, 7.6, 10, X.shade(cap, 1.05), 14, cap);
    p.cone(0, 0, 0.34, 10, 11.2, X.shade(cap, 1.1), 14);
    if (depth(0.42, -0.42, rot) >= 0) chimney();
    var c = p.ctx, sp = [[0.7, 0.5, 6.4, 5], [-0.2, 0.86, 6.3, 5], [0.86, -0.2, 6.5, 5], [0.3, 0.4, 8.8, 4], [-0.3, 0.3, 9.2, 3], [0.36, -0.2, 9.3, 3], [-0.7, 0.5, 6.4, 4], [0.5, -0.7, 6.4, 4]];
    c.fillStyle = '#fffdf5';
    for (var i = 0; i < sp.length; i++) {
      var q = sp[i], u = I.u(q[0], q[1], rot), v = I.v(q[0], q[1], rot);
      if (u + v < 0.1) continue;
      c.beginPath(); c.ellipse((u - v) * 32, (u + v) * 16 - q[2] * 8, q[3], q[3] * 0.7, 0, 0, TAU); c.fill();
    }
  });
  A('story.keep', 0, 24, 0, 0, function (p) {
    var rot = p.rot, st = '#cfc8b8', roof = '#7e57c2', c = p.ctx;
    p.box(-1.38, -1.38, 0, 1.38, 1.38, 2, '#b9b2a3');
    var merl = [];
    [-1.25, -0.42, 0.42, 1.25].forEach(function (a) {
      [-1.25, -0.42, 0.42, 1.25].forEach(function (b) {
        if (Math.abs(a) < 1 && Math.abs(b) < 1) return;
        merl.push([a, b, function () { p.box(a - 0.13, b - 0.13, 2, a + 0.13, b + 0.13, 2.8, '#c7c0b1'); }]);
      });
    });
    merl.push([0.1, 0.05, function () {
      p.frustum(0, 0, 0.74, 0.62, 2, 9, st, 8, st);
      p.frustum(0.08, -0.05, 0.62, 0.54, 9, 15, X.shade(st, 1.04), 8, st);
      p.frustum(0.18, -0.1, 0.54, 0.66, 15, 16.6, st, 8, st);
      p.cone(0.18, -0.1, 0.8, 16.6, 22.6, roof, 8);
      p.line(0.18, -0.1, 22.6, 0.18, -0.1, 23.8, IRON, 1);
      p.poly([0.18, -0.1, 23.8, 0.5, -0.1, 23.4, 0.18, -0.1, 23], '#f6c93a');
      var win = [[0.35, 0.5, 6], [0.5, 0.3, 11.5], [0.5, 0.36, 12.6], [0.2, 0.52, 13.4]];
      c.fillStyle = '#4a3f5c';
      for (var i = 0; i < win.length; i++) {
        var u = I.u(win[i][0], win[i][1], rot), v = I.v(win[i][0], win[i][1], rot);
        var sx = (Math.abs(u) - Math.abs(v)) * 32 * (i % 2 ? 1 : -1) * 0.8, sy = (Math.abs(u) + Math.abs(v)) * 16 - win[i][2] * 8;
        c.fillRect(sx - 2, sy - 4, 4, 7);
      }
    }]);
    merl.push([-0.92, 0.92, function () {
      p.cyl(-0.92, 0.92, 0.3, 2, 7.4, X.shade(st, 0.97), 8);
      p.cone(-0.92, 0.92, 0.4, 7.4, 10.6, roof, 8);
    }]);
    sorted(rot, merl);
  });
  // Tracking dish on a mast beside its control hut. The dish looks up along
  // (ax, ay): three sides of the piece see into the bowl, the fourth its back.
  A('star.dish', 0, 12.5, 0, 0, function (p) {
    var rot = p.rot, ZT = G.C.ZU_PER_TILE, ax = 0.6, ay = 0.8, tilt = 0.87, st = Math.sin(tilt), ct = Math.cos(tilt);
    var dx = 0.28, dy = -0.25, dz = 8.3, R = 0.8, nx = ax * st, ny = ay * st, nz = ct, i;
    // camera: from +u +v, thirty degrees above the horizon
    var bowl = depth(nx, ny, rot) * 0.612 + nz * 0.5 > 0;
    function circle(off, r, n) {              // a circle round the dish axis, `off` tiles behind the rim plane
      var pts = [], cx = dx - nx * off, cy = dy - ny * off, cz = dz - nz * off * ZT;
      for (var k = 0; k < n; k++) {
        var a = k / n * TAU, e1 = Math.cos(a) * r, e2 = Math.sin(a) * r;
        pts.push(cx - ay * e1 - ax * ct * e2, cy + ax * e1 - ay * ct * e2, cz + st * e2 * ZT);
      }
      return pts;
    }
    var hub = [dx - nx * 0.3, dy - ny * 0.3, dz - nz * 0.3 * ZT];
    function mast() {
      p.frustum(dx, dy, 0.2, 0.13, 0.5, 1.6, '#8f959e', 8, '#a9afb7');
      p.cyl(dx, dy, 0.11, 1.6, 5.4, '#b7c0cc', 8);
      p.cyl(dx, dy, 0.15, 5.4, 6.0, '#8f959e', 8, '#a9afb7');
      p.line(dx, dy, 6.0, hub[0], hub[1], hub[2], '#8f959e', 5);
    }
    function dish() {
      var rim = circle(0, R, 18);
      if (bowl) {
        p.poly(rim, '#eef1f4', '#aeb6c2', 0.8);
        p.poly(circle(0.13, R * 0.68, 18), '#dfe4ea');
        p.poly(circle(0.24, R * 0.34, 14), '#cdd4dd');
        var fx = dx + nx * 0.55, fy = dy + ny * 0.55, fz = dz + nz * 0.55 * ZT;
        for (i = 1; i < 18; i += 6) p.line(rim[i * 3], rim[i * 3 + 1], rim[i * 3 + 2], fx, fy, fz, IRON, 0.9);
        p.ball(fx, fy, fz, 0.055, '#e8483f');
      } else {
        var tris = [];
        for (i = 0; i < 18; i++) {
          var j = (i + 1) % 18;
          tris.push([rim[i * 3] + rim[j * 3], rim[i * 3 + 1] + rim[j * 3 + 1], [rim[i * 3], rim[i * 3 + 1], rim[i * 3 + 2], rim[j * 3], rim[j * 3 + 1], rim[j * 3 + 2], hub[0], hub[1], hub[2]]]);
        }
        tris.sort(function (a, b) { return depth(a[0], a[1], rot) - depth(b[0], b[1], rot); });
        for (i = 0; i < 18; i++) p.face(tris[i][2], '#e3e7ec');
        for (i = 0; i < 18; i += 3) p.line(rim[i * 3], rim[i * 3 + 1], rim[i * 3 + 2], hub[0], hub[1], hub[2], '#9aa3af', 0.7);
      }
    }
    p.box(-0.92, -0.92, 0, 0.92, 0.92, 0.5, '#9ea4ad');
    sorted(rot, [
      [-0.45, 0.3, function () {
        p.box(-0.8, -0.1, 0.5, -0.1, 0.75, 3.2, '#e3e6ea');
        p.box(-0.82, -0.12, 3.2, -0.08, 0.77, 3.5, '#3f7fe0');
        if (faces(0, 1, rot)) p.poly([-0.55, 0.75, 0.5, -0.35, 0.75, 0.5, -0.35, 0.75, 2.4, -0.55, 0.75, 2.4], '#6b7686');
        if (faces(1, 0, rot)) p.poly([-0.1, 0.15, 1.7, -0.1, 0.5, 1.7, -0.1, 0.5, 2.6, -0.1, 0.15, 2.6], '#9fd0ff', '#6b7686', 0.6);
        p.line(-0.65, 0.05, 3.5, -0.65, 0.05, 5.2, IRON, 1);
        dot(p, -0.65, 0.05, 5.3, 1.8, '#e8483f');
      }],
      [dx, dy, function () { if (bowl) { mast(); dish(); } else { dish(); mast(); } }],
    ]);
  });
  A('star.rocket', 0, 27, 0, 0, function (p) {
    var rot = p.rot, rx = -0.3, ry = 0.15;
    p.cyl(0, 0, 1.4, 0, 0.8, '#8f959e', 14, '#a9afb7');
    p.disc(rx, ry, 0.82, 0.6, '#6f757e');
    sorted(rot, [
      [0.8, -0.65, function () {
        var x = 0.8, y = -0.65, s = 0.2, i;
        for (i = 0; i < 4; i++) {
          var ax = x + (i & 1 ? s : -s), ay = y + (i & 2 ? s : -s);
          p.line(ax, ay, 0.8, ax, ay, 20, '#c0392b', 1.4);
        }
        for (i = 0; i < 6; i++) {
          var z = 0.8 + i * 3.2;
          p.line(x - s, y + s, z, x + s, y + s, z + 3.2, '#c0392b', 0.8);
          p.line(x + s, y - s, z, x + s, y + s, z + 3.2, '#c0392b', 0.8);
          p.line(x - s, y + s, z + 3.2, x + s, y + s, z + 3.2, '#c0392b', 0.8);
        }
        p.box(x - 0.26, y - 0.26, 20, x + 0.26, y + 0.26, 20.5, '#9ea4ad');
        dot(p, x, y, 21.2, 2.2, '#ffe066');
        p.line(x, y, 9, rx + 0.2, ry - 0.1, 9, '#9ea4ad', 2);
        p.line(x, y, 16, rx + 0.2, ry - 0.1, 16, '#9ea4ad', 2);
      }],
      [rx, ry, function () {
        var fin = '#e8483f';
        p.poly([rx - 0.36, ry, 2, rx - 0.8, ry, 1, rx - 0.36, ry, 5.5], fin, PAL.outline, 0.5);
        p.poly([rx + 0.36, ry, 2, rx + 0.8, ry, 1, rx + 0.36, ry, 5.5], fin, PAL.outline, 0.5);
        p.poly([rx, ry + 0.36, 2, rx, ry + 0.8, 1, rx, ry + 0.36, 5.5], X.shade(fin, 0.85), PAL.outline, 0.5);
        p.frustum(rx, ry, 0.2, 0.3, 0.9, 2, IRON, 10, IRON);
        p.cyl(rx, ry, 0.36, 2, 17, '#f4f5f7', 14);
        p.cyl(rx, ry, 0.365, 11, 12.2, '#3f7fe0', 14);
        p.cone(rx, ry, 0.36, 17, 23, '#e8483f', 14);
        p.line(rx, ry, 23, rx, ry, 24.6, IRON, 1);
        var c = p.ctx, wx = p.sx(rx, ry), wy = p.sy(rx, ry, 14.6) + 10;
        c.fillStyle = '#2c4a78'; c.beginPath(); c.arc(wx, wy, 4, 0, TAU); c.fill();
        c.fillStyle = '#9fd0ff'; c.beginPath(); c.arc(wx - 1, wy - 1, 2, 0, TAU); c.fill();
      }],
    ]);
  });

  // ====================================================================
  // Second catalogue: garden pieces, fountains and lake pieces, edge pieces
  // with an opening, and the companions of the four themed sets.
  // ====================================================================
  var WHITE_WATER = 'rgba(224,244,255,0.9)', WOOD = '#a9764a', WOOD_D = '#7d5636';
  function rnd(i, k) { return (G.util.hash(i, k, 29) & 1023) / 1023; }
  /** Parabola from a to b rising `peak` zu above the chord: [x, y, z, ...] in n steps. */
  function arc(x0, y0, z0, x1, y1, z1, peak, n) {
    var pts = [];
    for (var i = 0; i <= n; i++) { var t = i / n; pts.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t + peak * 4 * t * (1 - t)); }
    return pts;
  }
  /** Rings widening on the water round (x, y): frame f of 6. */
  function ripple(p, x, y, r, f, z) {
    for (var k = 0; k < 2; k++) {
      var t = ((f + k * 3) % 6) / 6;
      p.disc(x, y, z || 0.02, r * (0.45 + 0.6 * t), null, 'rgba(255,255,255,' + (0.6 * (1 - t) + 0.12).toFixed(2) + ')');
    }
  }
  /** A jet of water along an arc with drops running down it. */
  function jet(p, o, pts, w, phase) {
    p.path(pts, 'rgba(120,190,235,0.55)', w + 1.2);
    p.path(pts, WHITE_WATER, w);
    var n = pts.length / 3 - 1, c = p.ctx;
    c.fillStyle = '#ffffff';
    for (var k = 0; k < 2; k++) {
      var i = Math.round((((o.f + (phase | 0) + k * 3) % 6) / 6) * n) * 3;
      c.fillRect(p.sx(pts[i], pts[i + 1]) - 1, p.sy(pts[i], pts[i + 1], pts[i + 2]) - 1, 2, 2);
    }
  }
  /** Flat star (a starfish, a blossom) lying at height z. */
  function star(p, x, y, z, r, col, n) {
    var pts = [];
    n = n || 5;
    for (var i = 0; i < n * 2; i++) { var a = i / (n * 2) * TAU + 0.3, rr = i % 2 ? r * 0.42 : r; pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr, z); }
    p.poly(pts, col);
  }
  /** A clipped hedge: a box of leaves with a lighter top and clumps on the face towards the camera. */
  function hedgeBox(p, o, x0, x1, y0, y1, z0, hh, col, flowers) {
    var zf = zfOf(o), top = X.shade(col, 1.24), y = nearFace(p, y0, y1), n = Math.max(3, Math.round((x1 - x0) * 16)), i, x, k;
    slab(p, x0, x1, y0, y1, z0, hh, col, top, zf);
    for (k = 0; k < (hh > 3 ? 3 : 1); k++) {
      for (i = 0; i < n; i++) {
        x = x0 + (i + 0.5 + (rnd(i, k + 5) - 0.5) * 0.6) / n * (x1 - x0);
        dot(p, x, y, zf(x) + z0 + hh * (0.12 + 0.76 * rnd(i, k * 7 + Math.round(hh * 7))), 1.35, (i + k) % 2 ? X.shade(col, 1.13) : X.shade(col, 0.8));
      }
    }
    var ym = (y0 + y1) / 2;
    p.line(x0 + 0.04, ym, zf(x0 + 0.04) + z0 + hh + 0.04, x1 - 0.04, ym, zf(x1 - 0.04) + z0 + hh + 0.04, X.shade(top, 1.12), 2.2);
    if (flowers) {
      for (i = 0; i < n; i++) {
        x = x0 + (i + 0.5) / n * (x1 - x0);
        if (i % 3 !== 1) dot(p, x, y, zf(x) + z0 + hh * (0.25 + 0.6 * rnd(i, 11)), 1.7, i % 4 ? flowers : X.shade(flowers, 1.3));
        if (i % 2) dot(p, x, ym + (rnd(i, 5) - 0.5) * 0.06, zf(x) + z0 + hh + 0.1, 1.6, flowers);
      }
    }
  }
  /**
   * An edge piece with an opening: two posts at the ends and what spans them.
   * post(x, zb) draws one post with its foot at height zb; span(zf) the rest.
   */
  function gateway(p, o, post, span) {
    var zf = zfOf(o), a = -0.41, b = 0.41;
    if (depth(a, -0.5, p.rot) > depth(b, -0.5, p.rot)) { a = 0.41; b = -0.41; }
    post(a, zf(a)); post(b, zf(b));
    span(zf);
  }

  // ---- walls, hedges, fences (replacing the plain slabs)
  A('hedge.low', 0, 2.2, 0, 0, function (p, o) { hedgeBox(p, o, -0.5, 0.5, -0.5, -0.35, 0, 1.6, '#3a8f4c'); });
  A('hedge.tall', 0, 4.8, 0, 0, function (p, o) { hedgeBox(p, o, -0.5, 0.5, -0.5, -0.33, 0, 4.2, '#2f7a43'); });
  A('hedge.bloom', 0, 3, 0, 0, function (p, o) { hedgeBox(p, o, -0.5, 0.5, -0.5, -0.34, 0, 2.3, '#3f9650', o.col); });
  A('hedge.arch', 0, 7, 0, 0, function (p, o) {
    var zf = zfOf(o), col = '#2f7a43', y = nearFace(p, -0.5, -0.33), ends = [[-0.5, -0.24], [0.24, 0.5]];
    if (depth(-0.4, -0.5, p.rot) > depth(0.4, -0.5, p.rot)) ends.reverse();
    hedgeBox(p, o, ends[0][0], ends[0][1], -0.5, -0.33, 0, 4.4, col);
    hedgeBox(p, o, ends[1][0], ends[1][1], -0.5, -0.33, 0, 4.4, col);
    // the bow over the opening: a beam of leaves with rounded inner corners
    slab(p, -0.5, 0.5, -0.5, -0.33, 4.4, 1.9, col, X.shade(col, 1.24), zf);
    p.face([-0.24, y, zf(-0.24) + 4.45, -0.24, y, zf(-0.24) + 3.2, -0.08, y, zf(-0.08) + 4.45], col);
    p.face([0.24, y, zf(0.24) + 4.45, 0.24, y, zf(0.24) + 3.2, 0.08, y, zf(0.08) + 4.45], col);
    for (var i = 0; i < 9; i++) {
      var x = -0.44 + i * 0.11;
      dot(p, x, y, zf(x) + 4.7 + 1.3 * rnd(i, 2), 1.7, i % 2 ? X.shade(col, 1.2) : X.shade(col, 0.74));
    }
    p.line(-0.46, -0.415, zf(-0.46) + 6.34, 0.46, -0.415, zf(0.46) + 6.34, X.shade(col, 1.4), 2.2);
  });
  A('fence.rope', 0, 2.2, 0, 0, function (p, o) {
    var zf = zfOf(o), xs = [-0.46, 0, 0.46], i;
    for (i = 0; i < 2; i++) {
      var a = xs[i], b = xs[i + 1];
      p.path(arc(a, -0.47, zf(a) + 1.5, b, -0.47, zf(b) + 1.5, -0.42, 8), '#8f7a55', 2.4);
      p.path(arc(a, -0.47, zf(a) + 1.56, b, -0.47, zf(b) + 1.56, -0.42, 8), '#d9c7a0', 1.1);
    }
    posts(p, o, xs, 0.04, -0.51, -0.43, 1.7, WOOD_D, '#c79a66');
    for (i = 0; i < 3; i++) dot(p, xs[i], -0.47, zf(xs[i]) + 1.95, 2.3, '#c79a66');
  });
  A('fence.bamboo', 0, 4.2, 0, 0, function (p, o) {
    var zf = zfOf(o), cols = ['#c9b458', '#b7a44a', '#d6c26a'], list = [], y = nearFace(p, -0.5, -0.44);
    for (var i = 0; i < 11; i++) {
      (function (i) {
        var x = -0.455 + i * 0.091, hh = 3.3 + 0.5 * rnd(i, 1);
        list.push([x, -0.5, function () { slab(p, x - 0.04, x + 0.04, -0.5, -0.44, 0, hh, cols[i % 3], X.shade(cols[i % 3], 0.7), zf); }]);
      })(i);
    }
    sorted(p.rot, list);
    p.line(-0.5, y, zf(-0.5) + 0.8, 0.5, y, zf(0.5) + 0.8, '#5d4a2c', 1.6);
    p.line(-0.5, y, zf(-0.5) + 2.7, 0.5, y, zf(0.5) + 2.7, '#5d4a2c', 1.6);
  });
  A('wall.planter', 0, 3, 0, 0, function (p, o) {
    var zf = zfOf(o), y = nearFace(p, -0.5, -0.3), i, x;
    slab(p, -0.5, 0.5, -0.5, -0.3, 0, 1.5, STONE_D, '#6b4428', zf);
    slab(p, -0.5, 0.5, -0.52, -0.28, 1.1, 0.4, STONE, '#6b4428', zf);
    for (i = 1; i < 4; i++) { x = -0.5 + i * 0.25; p.line(x, y, zf(x) + 0.1, x, y, zf(x) + 1.05, 'rgba(60,55,45,0.3)', 0.7); }
    for (i = 0; i < 9; i++) {
      x = -0.44 + i * 0.11;
      var yy = -0.4 + (rnd(i, 4) - 0.5) * 0.08, hh = 2.1 + 0.7 * rnd(i, 9);
      p.line(x, yy, zf(x) + 1.5, x, yy, zf(x) + hh, LEAF, 1.6);
      dot(p, x, yy, zf(x) + hh + 0.1, 2.1, i % 3 === 1 ? X.shade(o.col, 1.3) : o.col);
    }
  });
  A('arch.brick', 0, 8.2, 0, 0, function (p, o) {
    var br = PAL.brick, y = nearFace(p, -0.5, -0.36);
    gateway(p, o, function (x, zb) {
      p.box(x - 0.1, -0.52, zb, x + 0.1, -0.34, zb + 0.5, X.shade(br, 0.86));
      p.box(x - 0.085, -0.5, zb + 0.5, x + 0.085, -0.36, zb + 5.6, br);
      p.box(x - 0.1, -0.52, zb + 5.6, x + 0.1, -0.34, zb + 5.95, CREAM);
    }, function (zf) {
      var i;
      slab(p, -0.5, 0.5, -0.5, -0.36, 5.95, 1.3, br, null, zf);
      p.face([-0.325, y, zf(-0.325) + 6.0, -0.325, y, zf(-0.325) + 4.8, -0.1, y, zf(-0.1) + 6.0], br);
      p.face([0.325, y, zf(0.325) + 6.0, 0.325, y, zf(0.325) + 4.8, 0.1, y, zf(0.1) + 6.0], br);
      for (i = 1; i < 2; i++) p.line(-0.5, y, zf(-0.5) + 5.95 + i * 0.65, 0.5, y, zf(0.5) + 5.95 + i * 0.65, 'rgba(255,235,210,0.35)', 0.6);
      slab(p, -0.52, 0.52, -0.52, -0.34, 7.25, 0.35, CREAM, null, zf);
      slab(p, -0.07, 0.07, -0.53, -0.33, 5.9, 1.5, CREAM, null, zf);       // the keystone
    });
  });

  // ---- garden pieces
  A('bed.sunflower', 32, 5, 1, 0, function (p, o) {
    p.box(-0.42, -0.42, 0, 0.42, 0.42, 0.35, SOIL, { top: '#6b4428' });
    var pts = grid(3, 0.27), st = o.st, i;
    pts.sort(function (a, b) { return depth(a[0], a[1], p.rot) - depth(b[0], b[1], p.rot); });
    for (i = 0; i < pts.length; i++) {
      var x = pts[i][0], y = pts[i][1], hh = (st === 2 ? 2.4 : 3.9) + (i % 3) * 0.3, lean = st === 2 ? 0.05 : 0;
      p.line(x, y, 0.35, x + lean, y, hh, gleaf(st), 1.8);
      p.poly([x, y, hh * 0.45, x + 0.1, y + 0.02, hh * 0.52, x + 0.02, y + 0.03, hh * 0.6], gleaf(st));
      p.poly([x, y, hh * 0.6, x - 0.1, y - 0.02, hh * 0.68, x - 0.02, y - 0.03, hh * 0.76], gleaf(st));
      if (st === 1 && i % 3 === 2) continue;
      dot(p, x + lean, y, hh, 4.6, gcol('#f6c93a', st));
      dot(p, x + lean, y, hh, 2.1, st === 2 ? '#5a4630' : '#6b4428');
    }
  });
  A('bed.rock', 32, 2.6, 0, 0, function (p) {
    p.cyl(0, 0, 0.44, 0, 0.22, '#b9b2a0', 10, '#d8d0bb');
    sorted(p.rot, [
      [-0.16, -0.12, function () { p.frustum(-0.16, -0.12, 0.17, 0.09, 0.2, 1.5, '#9a9ca6', 6, '#b2b4bd'); }],
      [0.2, -0.2, function () { p.frustum(0.2, -0.2, 0.1, 0.05, 0.2, 0.8, '#a59f95', 5, '#bcb6ab'); }],
      [0.14, 0.18, function () { p.frustum(0.14, 0.18, 0.14, 0.07, 0.2, 1.1, '#8f949c', 6, '#a9aeb6'); }],
      [-0.24, 0.2, function () { blob(p, -0.24, 0.2, 0.2, 0.09, 0.9, '#5fae8a', 6); dot(p, -0.24, 0.2, 1.2, 1.8, '#ef6aa8'); }],
      [0.02, -0.02, function () { blob(p, 0.02, -0.02, 0.2, 0.07, 0.7, '#7fbf8a', 6); }],
      [0.3, 0.02, function () { blob(p, 0.3, 0.02, 0.2, 0.06, 0.8, '#4f9d7a', 5); dot(p, 0.3, 0.02, 1.1, 1.6, '#f6c93a'); }],
      [-0.02, 0.33, function () { p.line(-0.02, 0.33, 0.2, -0.05, 0.33, 1.2, '#7fae4c', 1.2); p.line(-0.02, 0.33, 0.2, 0.03, 0.34, 1.4, '#8fbe5c', 1.2); p.line(-0.02, 0.33, 0.2, 0.0, 0.3, 1.6, '#7fae4c', 1.2); }],
    ]);
  });
  A('bed.wild', 32, 2.4, 1, 0, function (p) {
    var cols = ['#f6c93a', '#fbfaf5', '#9a55d4', '#e8483f', '#3cc4e8', '#f28a2e'], pts = [], i;
    p.poly([-0.46, -0.1, 0.03, -0.2, -0.44, 0.03, 0.22, -0.46, 0.03, 0.47, -0.12, 0.03, 0.44, 0.26, 0.03, 0.1, 0.47, 0.03, -0.3, 0.42, 0.03], '#57a843');
    for (i = 0; i < 26; i++) pts.push([(rnd(i, 1) - 0.5) * 0.8, (rnd(i, 2) - 0.5) * 0.8, i]);
    pts.sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]); });
    for (i = 0; i < pts.length; i++) {
      var x = pts[i][0], y = pts[i][1], k = pts[i][2], hh = 0.8 + 1.1 * rnd(k, 3);
      if (Math.abs(x) + Math.abs(y) > 0.62) continue;
      p.line(x, y, 0, x + (rnd(k, 4) - 0.5) * 0.05, y, hh, k % 2 ? '#4c9a41' : '#6dbb4f', 1);
      if (k % 3) dot(p, x, y, hh, 1.7, cols[k % cols.length]);
    }
  });

  // ---- lamps and garden ornaments (they stand on the lawn, not on a path)
  A('lamp.globe', 16, 8, 0, 0, function (p) {
    var glass = '#fff3c4', i;
    p.shadow(0, 0, 0, 0.16);
    p.cyl(0, 0, 0.09, 0, 0.4, IRON, 8, '#5a5f6d');
    p.cyl(0, 0, 0.028, 0.4, 5.8, IRON, 6);
    p.cyl(0, 0, 0.05, 2.6, 2.8, '#5a5f6d', 6);
    var arms = [[-0.19, 0], [0.19, 0]];
    arms.sort(function (a, b) { return depth(a[0], a[1], p.rot) - depth(b[0], b[1], p.rot); });
    function arm(a) {
      p.path([0, 0, 4.6, a[0] * 0.6, 0, 4.4, a[0], 0, 4.9], IRON, 1.6);
      dot(p, a[0], 0, 5.5, 5.2, 'rgba(255,236,150,0.3)');
      p.ball(a[0], 0, 5.5, 0.075, glass);
    }
    arm(arms[0]);
    for (i = 0; i < 1; i++) { dot(p, 0, 0, 6.6, 6.2, 'rgba(255,236,150,0.3)'); p.ball(0, 0, 6.6, 0.092, glass); }
    arm(arms[1]);
    p.cone(0, 0, 0.03, 7.3, 7.9, IRON, 5);
  });
  A('lamp.stone', 16, 5.4, 1, 0, function (p) {
    p.shadow(0, 0, 0, 0.2);
    p.cyl(0, 0, 0.16, 0, 0.35, STONE_D, 6, STONE);
    p.cyl(0, 0, 0.06, 0.35, 2.1, STONE, 6);
    p.cyl(0, 0, 0.15, 2.1, 2.4, STONE_D, 6, STONE);
    p.box(-0.09, -0.09, 2.4, 0.09, 0.09, 3.5, STONE, { left: '#ffd65a', right: '#f2b93a' });
    p.box(-0.09, -0.09, 2.4, -0.06, 0.09, 3.5, STONE); p.box(0.06, -0.09, 2.4, 0.09, 0.09, 3.5, STONE);
    p.box(-0.09, 0.06, 2.4, 0.09, 0.09, 3.5, STONE);
    dot(p, 0, 0, 2.95, 6, 'rgba(255,214,90,0.28)');
    p.frustum(0, 0, 0.26, 0.07, 3.5, 4.5, STONE_D, 6, STONE);
    p.ball(0, 0, 4.75, 0.05, STONE);
  });
  // A dial on an eight-sided plinth; the bronze gnomon stands in the plane of local y.
  A('sundial', 16, 3.2, 0, 0, function (p) {
    var br = '#b07a3c', i;
    p.shadow(0, 0, 0, 0.2);
    p.cyl(0, 0, 0.17, 0, 0.3, STONE_D, 8, STONE);
    p.frustum(0, 0, 0.1, 0.08, 0.3, 1.9, STONE, 8, STONE);
    p.cyl(0, 0, 0.19, 1.9, 2.15, STONE_D, 8, '#efe9da');
    for (i = 0; i < 12; i++) {
      var a = i / 12 * TAU;
      p.line(Math.cos(a) * 0.13, Math.sin(a) * 0.13, 2.17, Math.cos(a) * 0.165, Math.sin(a) * 0.165, 2.17, '#6f6a5c', i % 3 ? 0.6 : 1.3);
    }
    p.poly([0, -0.12, 2.17, 0, 0.12, 2.17, 0, 0.12, 3.0], br, '#8a5a2a', 0.6);
    p.line(0, 0.12, 2.17, -0.1, 0.02, 2.17, 'rgba(40,40,50,0.35)', 1.4);
  });
  A('birdbath', 16, 3.4, 0, 0, function (p) {
    p.shadow(0, 0, 0, 0.2);
    p.cyl(0, 0, 0.12, 0, 0.3, STONE_D, 8, STONE);
    p.frustum(0, 0, 0.07, 0.045, 0.3, 1.9, STONE, 8, STONE);
    p.frustum(0, 0, 0.06, 0.22, 1.9, 2.5, STONE, 10, '#ddd7c9');
    p.disc(0, 0, 2.5, 0.17, WATER, '#5fb4e6');
    // a sparrow on the rim, looking in
    var bx = 0.17, by = 0.05, c = p.ctx, sx = p.sx(bx, by), sy = p.sy(bx, by, 2.75), dir = p.sx(0, 0) < sx ? -1 : 1;
    c.fillStyle = '#8a6a4a'; c.beginPath(); c.ellipse(sx, sy, 3.4, 2.5, 0, 0, TAU); c.fill();
    c.beginPath(); c.arc(sx + dir * 2.6, sy - 2, 1.9, 0, TAU); c.fill();
    c.fillStyle = '#f28a2e'; c.beginPath(); c.moveTo(sx + dir * 4.3, sy - 2.4); c.lineTo(sx + dir * 6, sy - 1.8); c.lineTo(sx + dir * 4.3, sy - 1.3); c.fill();
    c.fillStyle = '#5d4630'; c.beginPath(); c.moveTo(sx - dir * 2.6, sy - 0.6); c.lineTo(sx - dir * 6, sy - 2.2); c.lineTo(sx - dir * 2.8, sy + 1.2); c.fill();
  });
  // Eight posts under a tented roof on a stone floor, open on every side.
  A('pavilion', 0, 12, 1, 0, function (p, o) {
    var n = 8, R1 = 0.8, i, a, list = [], roof = o.col, white = '#f6f2e8';
    p.shadow(0, 0, 0, 1.05);
    p.cyl(0, 0, 0.95, 0, 0.5, STONE_D, n, '#e2dccd');
    p.cyl(0, 0, 0.86, 0.5, 0.8, STONE, n, '#ebe5d6');
    for (i = 0; i < n; i++) {
      (function (i) {
        a = (i + 0.5) / n * TAU;
        var x = Math.cos(a) * R1, y = Math.sin(a) * R1, a2 = (i + 1.5) / n * TAU, x2 = Math.cos(a2) * R1, y2 = Math.sin(a2) * R1;
        list.push([x, y, function () {
          p.cyl(x, y, 0.045, 0.8, 6.6, white, 6);
          // a low rail to the next post, except across the four axes where the steps are
          if (i % 2 === 0) {
            p.line(x, y, 2.4, x2, y2, 2.4, white, 2); p.line(x, y, 1.5, x2, y2, 1.5, white, 1.2);
            for (var k = 1; k < 4; k++) p.line(x + (x2 - x) * k / 4, y + (y2 - y) * k / 4, 0.8, x + (x2 - x) * k / 4, y + (y2 - y) * k / 4, 2.4, white, 1);
          }
        }]);
      })(i);
    }
    sorted(p.rot, list);
    p.cyl(0, 0, 0.9, 6.6, 7.0, white, n, white);
    p.frustum(0, 0, 1.06, 0.34, 7.0, 9.6, roof, n, roof);
    p.frustum(0, 0, 0.34, 0.3, 9.6, 10.1, white, n, white);
    p.cone(0, 0, 0.36, 10.1, 11.3, X.shade(roof, 1.08), n);
    p.ball(0, 0, 11.5, 0.05, '#f6c93a');
  });

  // ---- fountains on land
  A('fountain.pool', 32, 2.4, 1, 0, function (p, o) {
    p.box(-0.45, -0.45, 0, 0.45, 0.45, 0.7, STONE, { top: '#ddd7c9' });
    p.poly([-0.38, -0.38, 0.72, 0.38, -0.38, 0.72, 0.38, 0.38, 0.72, -0.38, 0.38, 0.72], WATER, '#5fb4e6', 1);
    p.poly([-0.3, -0.34, 0.73, -0.05, -0.34, 0.73, -0.3, -0.05, 0.73], 'rgba(255,255,255,0.28)');
    ripple(p, 0, 0, 0.3, o.f, 0.74);
    p.cyl(0, 0, 0.05, 0.7, 0.95, STONE_D, 6);
    p.line(0, 0, 0.95, 0, 0, 1.7 + (o.f % 2) * 0.2, WHITE_WATER, 2.2);
    dot(p, 0, 0, 1.85 + (o.f % 3) * 0.12, 1.8, '#ffffff');
  });
  A('fountain.ring', 30, 7.4, 1, 0, function (p, o) {
    var n = 8, i, list = [];
    p.shadow(0, 0, 0, 0.46);
    basin(p, 0.44);
    for (i = 0; i < n; i++) {
      (function (i) {
        var a = (i + 0.5) / n * TAU, x = Math.cos(a) * 0.34, y = Math.sin(a) * 0.34;
        list.push([x, y, function () {
          dot(p, x, y, 1.0, 1.6, STONE_D);
          jet(p, o, arc(x, y, 0.95, 0, 0, 1.0, 2.6 + (o.f % 2) * 0.15, 9), 1.2, i * 2);
        }]);
      })(i);
    }
    list.push([0, 0, function () {
      p.cyl(0, 0, 0.06, 0.9, 1.5, STONE, 6);
      p.line(0, 0, 1.5, 0, 0, 5.6 + ((o.f + 1) % 3) * 0.4, 'rgba(120,190,235,0.55)', 3.6);
      p.line(0, 0, 1.5, 0, 0, 5.6 + ((o.f + 1) % 3) * 0.4, WHITE_WATER, 2.2);
      dot(p, 0, 0, 5.9 + ((o.f + 1) % 3) * 0.4, 2.4, '#ffffff');
    }]);
    sorted(p.rot, list);
  });

  // ---- what stands in a lake (drawn from the water level)
  A('water.jet', 30, 12, 1, 0, function (p, o) {
    var top = 9.6 + (o.f % 3) * 0.5, i;
    if (!o.st) ripple(p, 0, 0, 0.42, o.f);
    p.disc(0, 0, 0.03, 0.13, '#59606e');
    p.cyl(0, 0, 0.05, 0, 0.5, '#8f959e', 6);
    if (o.st) return;   // the pond is drained: the nozzle stands dry on its bed
    for (i = 0; i < 6; i++) {
      var a = i / 6 * TAU + 0.4, x = Math.cos(a) * 0.3, y = Math.sin(a) * 0.3;
      if (depth(x, y, p.rot) < 0) jet(p, o, arc(0, 0, top - 0.6, x, y, 0.05, 1.2, 9), 0.9, i);
    }
    p.path([0, 0, 0.5, 0, 0, top], 'rgba(120,190,235,0.5)', 5);
    p.path([0, 0, 0.5, 0, 0, top * 0.7], WHITE_WATER, 3.4);
    p.path([0, 0, top * 0.6, 0, 0, top], WHITE_WATER, 2.2);
    dot(p, 0, 0, top + 0.3, 2.6, '#ffffff');
    for (i = 0; i < 6; i++) {
      a = i / 6 * TAU + 0.4; x = Math.cos(a) * 0.3; y = Math.sin(a) * 0.3;
      if (depth(x, y, p.rot) >= 0) jet(p, o, arc(0, 0, top - 0.6, x, y, 0.05, 1.2, 9), 0.9, i);
    }
  });
  A('water.arcs', 32, 5.6, 0, 0, function (p, o) {
    var xs = [-0.34, -0.11, 0.11, 0.34], list = [];
    xs.forEach(function (x, i) {
      var s = i % 2 ? 1 : -1;
      list.push([x, 0, function () {
        if (!o.st) ripple(p, x, -s * 0.34, 0.11, o.f + i);
        p.disc(x, s * 0.34, 0.03, 0.06, '#59606e');
        p.cyl(x, s * 0.34, 0.03, 0, 0.4, '#8f959e', 5);
        if (!o.st) jet(p, o, arc(x, s * 0.34, 0.4, x, -s * 0.34, 0.03, 4.1 + (o.f % 2) * 0.15, 10), 1.5, i * 2);
      }]);
    });
    sorted(p.rot, list);
  });
  // A little house on a raft, a plank down to the water (local +y) and two ducks.
  A('water.ducks', 30, 4.2, 0, 0, function (p, o) {
    var rot = p.rot, c = p.ctx;
    function duck(x, y, col, toX) {
      var sx = p.sx(x, y), sy = p.sy(x, y, 0.1), dir = p.sx(toX, y) >= sx ? 1 : -1;
      if (!o.st) p.disc(x, y, 0.03, 0.09, null, 'rgba(255,255,255,0.5)');
      c.fillStyle = col; c.beginPath(); c.ellipse(sx, sy - 1.5, 4.2, 2.6, 0, 0, TAU); c.fill();
      c.beginPath(); c.arc(sx + dir * 3.2, sy - 4.4, 2, 0, TAU); c.fill();
      c.fillStyle = '#f28a2e'; c.fillRect(sx + dir * 4.6 - (dir < 0 ? 2 : 0), sy - 4.8, 2, 1.2);
    }
    var raft = function () {
      p.box(-0.3, -0.26, 0, 0.3, 0.2, 0.35, WOOD_D, { top: '#c79a66' });
      if (faces(0, 1, rot)) p.poly([-0.08, 0.2, 0.35, 0.08, 0.2, 0.35, 0.08, 0.44, 0, -0.08, 0.44, 0], '#b6834e', WOOD_D, 0.6);
      // the house: walls, then a pitched roof with its ridge along x
      p.box(-0.2, -0.2, 0.35, 0.2, 0.1, 1.7, '#e9dcc0');
      if (faces(0, 1, rot)) p.poly([-0.07, 0.1, 0.35, 0.07, 0.1, 0.35, 0.07, 0.1, 1.0, 0, 0.1, 1.25, -0.07, 0.1, 1.0], '#3a2f28');
      var gx = faces(1, 0, rot) ? 0.24 : -0.24;
      p.poly([gx, -0.24, 1.7, gx, 0.14, 1.7, gx, -0.05, 2.9], X.shade('#e9dcc0', faces(1, 0, rot) ? 0.62 : 0.8));
      var ny = faces(0, 1, rot) ? 0.14 : -0.24, fy = faces(0, 1, rot) ? -0.24 : 0.14;
      p.face([-0.24, fy, 1.7, 0.24, fy, 1.7, 0.24, -0.05, 2.9, -0.24, -0.05, 2.9], '#b9583e');
      p.face([-0.24, ny, 1.7, 0.24, ny, 1.7, 0.24, -0.05, 2.9, -0.24, -0.05, 2.9], '#c9684e');
    };
    sorted(rot, [
      [0, -0.03, raft],
      [0.3, 0.36, function () { duck(0.3, 0.36, '#fbfaf5', 0); }],
      [-0.34, 0.22, function () { duck(-0.34, 0.22, '#f6d860', -0.6); }],
    ]);
  });
  A('water.lily', 16, 1, 1, 3, function (p, o) {
    var sets = [[[-0.1, -0.06, 0.1], [0.09, 0.02, 0.085], [-0.02, 0.12, 0.07]], [[0.06, -0.08, 0.11], [-0.11, 0.05, 0.08]], [[-0.08, -0.1, 0.075], [0.1, -0.03, 0.09], [0, 0.1, 0.1], [-0.14, 0.08, 0.05]]][o.v], i;
    for (i = 0; i < sets.length; i++) {
      var s = sets[i], c = p.ctx, sx = p.sx(s[0], s[1]), sy = p.sy(s[0], s[1], 0.03), rx = s[2] * 45.25, ry = s[2] * 22.63, a0 = (i * 1.7 + o.v) % TAU;
      // on a drained bed the pads lie limp and yellowed, and the flowers are gone
      c.fillStyle = o.st ? (i % 2 ? '#8d9450' : '#9aa05a') : i % 2 ? '#4f9e4a' : '#5fb257';
      c.beginPath(); c.moveTo(sx, sy); c.ellipse(sx, sy, rx, ry, 0, a0 + 0.35, a0 + TAU - 0.05); c.closePath(); c.fill();
      c.strokeStyle = o.st ? '#767c42' : '#3d8a40'; c.lineWidth = 0.6; c.stroke();
    }
    if (o.st) return;
    var b = sets[o.v === 1 ? 1 : 0];
    star(p, b[0] + 0.02, b[1] + 0.01, 0.12, 0.05, o.v === 2 ? '#f7a8c8' : '#fdfdfb', 6);
    dot(p, b[0] + 0.02, b[1] + 0.01, 0.2, 1.3, '#f6c93a');
    if (o.v === 2) { star(p, sets[2][0], sets[2][1], 0.12, 0.04, '#fdfdfb', 6); dot(p, sets[2][0], sets[2][1], 0.2, 1.1, '#f6c93a'); }
  });
  A('water.reeds', 16, 4.2, 1, 3, function (p, o) {
    var st = [[-0.1, -0.05, 3.2], [0.06, -0.08, 3.9], [-0.03, 0.03, 3.5], [0.11, 0.05, 2.9], [0.01, 0.1, 3.7], [-0.13, 0.07, 2.6], [0.14, -0.02, 2.4]], i;
    p.shadow(0, 0, 0.02, 0.2, 0.14);
    st.sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]); });
    for (i = 0; i < st.length; i++) {
      var s = st[i], lean = (i - 3) * 0.022 + (o.v - 1) * 0.03, hh = s[2] * (0.9 + o.v * 0.08);
      p.line(s[0], s[1], 0, s[0] + lean, s[1], hh, i % 2 ? '#6f9a45' : '#86b454', 1.3);
      if (i % 3 !== 2) p.line(s[0] + lean * 0.74, s[1], hh * 0.74, s[0] + lean * 0.98, s[1], hh * 0.98, '#6b4a2e', 3.1);
      else p.line(s[0], s[1], 0, s[0] - lean - 0.07, s[1] + 0.03, hh * 0.7, '#8fbe5c', 1.2);
    }
  });
  A('water.buoy', 16, 3.2, 1, 0, function (p, o) {
    if (!o.st) p.disc(0, 0, 0.02, 0.17, null, 'rgba(255,255,255,0.55)');
    p.frustum(0, 0, 0.12, 0.1, 0, 0.9, o.col, 8, o.col);
    p.frustum(0, 0, 0.1, 0.085, 0.9, 1.25, '#fbfaf5', 8, '#fbfaf5');
    p.frustum(0, 0, 0.085, 0.03, 1.25, 2.3, o.col, 8, o.col);
    p.line(0, 0, 2.3, 0, 0, 2.8, IRON, 1.2);
    dot(p, 0, 0, 2.95, 1.9, '#ffe066');
  });

  // ---- Clockwork Works: railing, deck, gauge, arch, turret
  function rivets(p, pts, r) { for (var i = 0; i < pts.length; i++) dot(p, pts[i][0], pts[i][1], pts[i][2], r || 1, '#d9c27a'); }
  A('gear.fence', 0, 3, 0, 0, function (p, o) {
    var zf = zfOf(o), y = nearFace(p, -0.5, -0.44), i;
    slab(p, -0.5, 0.5, -0.49, -0.45, 0.75, 0.3, BRASS, '#f0cf78', zf);
    slab(p, -0.5, 0.5, -0.49, -0.45, 1.75, 0.3, BRASS, '#f0cf78', zf);
    posts(p, o, [-0.455, 0.455], 0.045, -0.52, -0.42, 2.5, IRON, '#5a5f6d');
    for (i = -1; i <= 1; i += 2) { dot(p, i * 0.455, y, zf(i * 0.455) + 0.5, 1, '#d9c27a'); dot(p, i * 0.455, y, zf(i * 0.455) + 2.2, 1, '#d9c27a'); dot(p, i * 0.455, -0.47, zf(i * 0.455) + 2.7, 2.2, BRASS); }
    // a hand wheel on the pipes
    p.line(0, y, zf(0) + 0.75, 0, y, zf(0) + 2.05, COPPER, 2.4);
    wallDisc(p, 'x', 0, y, zf(0) + 1.4, 0.085, null, '#c0392b');
    wallDisc(p, 'x', 0, y, zf(0) + 1.4, 0.03, '#c0392b');
  });
  A('gear.plates', 32, 1.4, 0, 0, function (p) {
    var pl = '#6f7480', hi = '#868b97', i, k;
    p.box(-0.47, -0.47, 0, 0.47, 0.47, 0.22, '#565b66', { top: pl });
    p.line(-0.47, 0, 0.23, 0.47, 0, 0.23, '#4a4e58', 1); p.line(0, -0.47, 0.23, 0, 0.47, 0.23, '#4a4e58', 1);
    p.line(-0.46, 0.015, 0.23, 0.46, 0.015, 0.23, hi, 0.6); p.line(0.015, -0.46, 0.23, 0.015, 0.46, 0.23, hi, 0.6);
    var rv = [];
    for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) { rv.push([i * 0.41, k * 0.41, 0.24], [i * 0.41, k * 0.06, 0.24], [i * 0.06, k * 0.41, 0.24], [i * 0.06, k * 0.06, 0.24]); }
    rivets(p, rv, 0.9);
    // a brass cog let into the middle of one plate
    p.disc(0.235, 0.235, 0.235, 0.15, BRASS, '#8a6a24');
    for (i = 0; i < 8; i++) { var a = i / 8 * TAU; p.line(0.235 + Math.cos(a) * 0.13, 0.235 + Math.sin(a) * 0.13, 0.235, 0.235 + Math.cos(a) * 0.19, 0.235 + Math.sin(a) * 0.19, 0.235, BRASS, 2.2); }
    p.disc(0.235, 0.235, 0.24, 0.06, '#565b66');
  });
  // A dial on a pipe, with a hand wheel: it faces the screen from every side.
  A('gear.gauge', 16, 6.2, 1, 0, function (p) {
    var c = p.ctx, cx = p.sx(0, 0), cy = p.sy(0, 0, 4.6), i;
    p.shadow(0, 0, 0, 0.18);
    p.box(-0.12, -0.12, 0, 0.12, 0.12, 0.5, '#6d4c41');
    p.cyl(0, 0, 0.05, 0.5, 3.4, COPPER, 8);
    p.cyl(0, 0, 0.07, 1.5, 1.8, BRASS, 8); p.cyl(0, 0, 0.07, 3.1, 3.4, BRASS, 8);
    p.path([0, 0, 1.65, 0.16, 0.02, 1.65, 0.16, 0.02, 0.5], COPPER, 2.6);
    c.fillStyle = '#8a6a24'; c.beginPath(); c.arc(cx + 1.5, cy + 0.8, 10.6, 0, TAU); c.fill();
    c.fillStyle = BRASS; c.beginPath(); c.arc(cx, cy, 10.6, 0, TAU); c.fill();
    c.fillStyle = '#fbfaf5'; c.beginPath(); c.arc(cx, cy, 8.2, 0, TAU); c.fill();
    c.strokeStyle = '#3fae5a'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, 6.6, Math.PI * 0.85, Math.PI * 1.5); c.stroke();
    c.strokeStyle = '#e8483f'; c.beginPath(); c.arc(cx, cy, 6.6, Math.PI * 1.5, Math.PI * 2.15); c.stroke();
    c.fillStyle = IRON;
    for (i = 0; i < 7; i++) { var a = Math.PI * (0.85 + i * 1.3 / 6); c.beginPath(); c.arc(cx + Math.cos(a) * 4.6, cy + Math.sin(a) * 4.6, 0.6, 0, TAU); c.fill(); }
    c.strokeStyle = IRON; c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + 4.4, cy - 3.6); c.stroke();
    c.beginPath(); c.arc(cx, cy, 1.3, 0, TAU); c.fill();
  });
  A('gear.arch', 0, 9.2, 0, 0, function (p, o) {
    var y = -0.47, yn = nearFace(p, -0.52, -0.42);
    gateway(p, o, function (x, zb) {
      p.box(x - 0.1, -0.54, zb, x + 0.1, -0.4, zb + 0.5, '#565b66');
      p.box(x - 0.065, -0.52, zb + 0.5, x + 0.065, -0.42, zb + 6, IRON);
      p.box(x - 0.08, -0.53, zb + 2.6, x + 0.08, -0.41, zb + 2.95, BRASS);
      p.box(x - 0.09, -0.54, zb + 6, x + 0.09, -0.4, zb + 6.4, BRASS);
      rivets(p, [[x, yn, zb + 1.2], [x, yn, zb + 1.9], [x, yn, zb + 3.7], [x, yn, zb + 4.4], [x, yn, zb + 5.1]], 0.9);
    }, function (zf) {
      var top = arc(-0.41, y, zf(-0.41) + 6.4, 0.41, y, zf(0.41) + 6.4, 2.1, 10), i;
      // a bowed girder: the chord, the bow, and the struts between them
      p.line(-0.41, y, zf(-0.41) + 6.4, 0.41, y, zf(0.41) + 6.4, IRON, 2.6);
      for (i = 1; i < 10; i++) p.line(top[i * 3], y, top[i * 3 + 2], -0.41 + 0.082 * (i + (i % 2 ? 1 : -1)), y, zf(0) + 6.4, '#5a5f6d', 1.1);
      p.path(top, '#23262f', 4.4); p.path(top, IRON, 3);
      // half a cog standing on the crown
      var cz = zf(0) + 8.5;
      for (i = 0; i <= 6; i++) { var a = Math.PI * i / 6; p.line(Math.cos(a) * 0.15, y, cz + Math.sin(a) * 0.15 * 5, Math.cos(a) * 0.215, y, cz + Math.sin(a) * 0.215 * 5, BRASS, 2.6); }
      var half = [];
      for (i = 0; i <= 10; i++) { a = Math.PI * i / 10; half.push(Math.cos(a) * 0.17, y, cz + Math.sin(a) * 0.17 * 5); }
      p.poly(half, BRASS, '#8a6a24', 0.7);
      wallDisc(p, 'x', 0, y, cz + 0.3, 0.05, IRON);
    });
  });
  A('gear.turret', 30, 13.4, 0, 0, function (p) {
    var rot = p.rot, wall = '#a1887f';
    // the faces across local y carry the clock, the other two a louvred belfry opening
    function dial(axis, fx, fy) {
      var dx = axis === 'x' ? 1 : 0, dy = 1 - dx, k;
      if (axis === 'x') {
        wallDisc(p, axis, fx, fy, 6.5, 0.215, BRASS, '#8a6a24');
        wallDisc(p, axis, fx, fy, 6.5, 0.17, '#fbfaf5');
        for (k = 0; k < 4; k++) p.line(fx + Math.cos(k * TAU / 4) * 0.13, fy, 6.5 + Math.sin(k * TAU / 4) * 0.65, fx + Math.cos(k * TAU / 4) * 0.155, fy, 6.5 + Math.sin(k * TAU / 4) * 0.775, IRON, 1.2);
        p.line(fx, fy, 6.5, fx, fy, 7.2, IRON, 1.3);
        p.line(fx, fy, 6.5, fx + 0.09, fy, 6.25, IRON, 1.7);
        p.poly([fx - 0.08, fy, 0.9, fx + 0.08, fy, 0.9, fx + 0.08, fy, 2.7, fx, fy, 3.2, fx - 0.08, fy, 2.7], '#3a2f28');
      } else {
        p.poly([fx, fy - 0.12, 5.5, fx, fy + 0.12, 5.5, fx, fy + 0.12, 7.2, fx, fy, 7.7, fx, fy - 0.12, 7.2], '#3a2f28');
        for (k = 0; k < 4; k++) p.line(fx, fy - 0.11, 5.75 + k * 0.42, fx, fy + 0.11, 5.75 + k * 0.42, '#8d7468', 1.5);
        p.poly([fx, fy - 0.06, 1.4, fx, fy + 0.06, 1.4, fx, fy + 0.06, 3.0, fx, fy - 0.06, 3.0], '#f2d27a', '#8a6a24', 0.6);
      }
    }
    p.shadow(0, 0, 0, 0.44);
    p.box(-0.34, -0.34, 0, 0.34, 0.34, 0.7, '#8d8478');
    p.box(-0.27, -0.27, 0.7, 0.27, 0.27, 8.2, wall);
    p.box(-0.29, -0.29, 4.5, 0.29, 0.29, 4.85, BRASS);
    if (faces(0, 1, rot)) dial('x', 0, 0.275); else dial('x', 0, -0.275);
    if (faces(1, 0, rot)) dial('y', 0.275, 0); else dial('y', -0.275, 0);
    p.box(-0.33, -0.33, 8.2, 0.33, 0.33, 8.75, BRASS);
    p.cone(0, 0, 0.47, 8.75, 12.2, '#4f9d8a', 4);
    p.line(0, 0, 12.2, 0, 0, 13, IRON, 1.2);
    dot(p, 0, 0, 13.1, 2, BRASS);
  });

  // ---- Coral Deep: rope and floats, tide pool, anchor, gate, lighthouse
  var DRIFT = '#b3a48c', DRIFT_D = '#8c7f6a';
  A('reef.fence', 0, 3, 0, 0, function (p, o) {
    var zf = zfOf(o), xs = [-0.45, 0, 0.45], i;
    for (i = 0; i < 2; i++) {
      var a = xs[i], b = xs[i + 1], m = (a + b) / 2;
      p.path(arc(a, -0.47, zf(a) + 2.0, b, -0.47, zf(b) + 2.0, -0.5, 8), '#8f7a55', 2.2);
      p.path(arc(a, -0.47, zf(a) + 1.1, b, -0.47, zf(b) + 1.1, -0.35, 8), '#b59c6c', 1.4);
      p.ball(m, -0.47, zf(m) + 1.18, 0.062, i ? '#3fb8a8' : '#58a8d8');
    }
    posts(p, o, xs, 0.045, -0.52, -0.42, 2.3, DRIFT_D, DRIFT);
    star(p, 0.45, -0.47, zf(0.45) + 2.34, 0.05, '#f28a2e');
  });
  A('reef.pool', 32, 1.8, 0, 0, function (p) {
    var i, rocks = [];
    p.disc(0, 0, 0.02, 0.46, '#e8d9a6');
    p.disc(0.02, 0.02, 0.05, 0.3, '#3aa6b8', '#2c8a9c');
    p.disc(-0.02, -0.03, 0.06, 0.2, '#63c4d2');
    for (i = 0; i < 9; i++) {
      (function (i) {
        var a = i / 9 * TAU + 0.2, r = 0.33 + 0.04 * rnd(i, 6), x = Math.cos(a) * r, y = Math.sin(a) * r, s = 0.05 + 0.04 * rnd(i, 2);
        rocks.push([x, y, function () { p.frustum(x, y, s, s * 0.55, 0, 0.35 + 0.5 * rnd(i, 8), i % 2 ? '#a7b0a0' : '#96a092', 5, '#c3cbbb'); }]);
      })(i);
    }
    sorted(p.rot, rocks);
    star(p, 0.1, 0.06, 0.09, 0.075, '#f28a2e');
    star(p, -0.12, -0.02, 0.09, 0.045, '#ef6aa8');
    dot(p, -0.02, 0.14, 0.1, 1.6, '#fdfdff'); dot(p, 0.14, -0.1, 0.1, 1.3, '#fdfdff');
    p.line(-0.26, 0.3, 0.02, -0.3, 0.32, 1.1, '#5f9e58', 1.4); p.line(-0.24, 0.31, 0.02, -0.22, 0.34, 1.3, '#6fb066', 1.4);
  });
  // An iron anchor leaning against a rock, in the upright plane of local x.
  A('reef.anchor', 18, 5, 0, 0, function (p) {
    var ir = '#4a505c', hi = '#727988', c = p.ctx, cap = c.lineCap;
    p.shadow(0, 0, 0, 0.24);
    var rock = function () { p.frustum(0.1, -0.08, 0.17, 0.09, 0, 1.3, '#a7b0a0', 6, '#c3cbbb'); };
    var anchor = function () {
      c.lineCap = 'round';
      var arms = [-0.22, 0, 1.5, -0.2, 0, 0.75, -0.06, 0, 0.3, 0.1, 0, 0.42, 0.2, 0, 1.0];
      p.path(arms, ir, 4.2); p.path(arms, hi, 1.2);
      p.poly([-0.27, 0, 1.25, -0.2, 0, 1.95, -0.14, 0, 1.3], ir); p.poly([0.26, 0, 0.8, 0.22, 0, 1.5, 0.13, 0, 0.92], ir);
      p.line(-0.06, 0, 0.35, 0.05, 0, 4.0, ir, 3.6); p.line(-0.06, 0, 0.35, 0.05, 0, 4.0, hi, 1);
      p.line(-0.09, 0, 3.55, 0.17, 0, 3.75, ir, 3);
      p.path([0.05, 0, 4.0, 0.02, 0, 4.5, 0.09, 0, 4.7, 0.13, 0, 4.25, 0.05, 0, 4.0], ir, 1.8);
      c.lineCap = cap;
    };
    if (depth(0.1, -0.08, p.rot) < 0) { rock(); anchor(); } else { anchor(); rock(); }
    p.path([0.09, 0.02, 4.4, 0.2, 0.1, 2.6, 0.24, 0.16, 0.2, 0.16, 0.24, 0.05], '#b59c6c', 1.5);
    star(p, -0.18, 0.18, 0.04, 0.05, '#f28a2e');
  });
  A('reef.gate', 0, 9, 0, 0, function (p, o) {
    var y = -0.47;
    gateway(p, o, function (x, zb) {
      var s = x < 0 ? 1 : -1;
      p.frustum(x, y, 0.075, 0.05, zb, zb + 6.8, DRIFT_D, 6, DRIFT);
      p.path([x, y, zb + 1.2, x + s * 0.03, y, zb + 3.4, x - s * 0.02, y, zb + 5.6], 'rgba(60,50,40,0.35)', 0.8);
      star(p, x + s * 0.02, y + 0.07, zb + 0.06, 0.05, x < 0 ? '#f28a2e' : '#ef6aa8');
    }, function (zf) {
      var z = zf(0);
      // a ship's plank across the top, hung on two ropes, a lantern under it and a net thrown over one end
      p.path([-0.43, y, zf(-0.43) + 6.8, -0.41, y, zf(-0.41) + 7.5], '#b59c6c', 1.6); p.path([0.43, y, zf(0.43) + 6.8, 0.41, y, zf(0.41) + 7.5], '#b59c6c', 1.6);
      slab(p, -0.5, 0.5, -0.5, -0.44, 7.0, 1.0, '#8a6344', '#b08a5e', zf);
      var yn = nearFace(p, -0.5, -0.44);
      p.line(-0.46, yn, zf(-0.46) + 7.5, 0.46, yn, zf(0.46) + 7.5, 'rgba(60,40,25,0.4)', 0.7);
      dot(p, -0.4, yn, zf(-0.4) + 7.5, 1.3, IRON); dot(p, 0.4, yn, zf(0.4) + 7.5, 1.3, IRON);
      p.line(0, y, z + 7.0, 0, y, z + 6.2, IRON, 1);
      dot(p, 0, y, z + 5.7, 6, 'rgba(255,214,90,0.3)');
      p.box(-0.04, y - 0.04, z + 5.3, 0.04, y + 0.04, z + 6.2, '#ffd65a');
      p.box(-0.05, y - 0.05, z + 6.2, 0.05, y + 0.05, z + 6.35, IRON);
      for (var i = 0; i < 5; i++) {
        p.line(0.18 + i * 0.07, yn, zf(0.3) + 7.0, 0.3 + i * 0.045, yn, zf(0.3) + 5.2 + i * 0.2, 'rgba(240,235,220,0.75)', 0.7);
        p.line(0.46 - i * 0.07, yn, zf(0.3) + 7.0, 0.36 - i * 0.02, yn, zf(0.3) + 5.4 + i * 0.25, 'rgba(240,235,220,0.75)', 0.7);
      }
    });
  });
  A('reef.light', 22, 15, 1, 0, function (p, o) {
    var c = p.ctx, on = o.f < 2;
    p.shadow(0, 0, 0, 0.34);
    p.cyl(0, 0, 0.3, 0, 1.2, '#a7b0a0', 8, '#c3cbbb');
    p.frustum(0, 0, 0.23, 0.2, 1.2, 4.2, '#fbfaf5', 10, '#fbfaf5');
    p.frustum(0, 0, 0.2, 0.18, 4.2, 6.6, '#e8483f', 10, '#e8483f');
    p.frustum(0, 0, 0.18, 0.155, 6.6, 9.6, '#fbfaf5', 10, '#fbfaf5');
    p.cyl(0, 0, 0.24, 9.6, 10.0, IRON, 10, '#5a5f6d');
    if (on) { c.fillStyle = 'rgba(255,236,150,0.35)'; c.beginPath(); c.arc(p.sx(0, 0), p.sy(0, 0, 10.9), 15, 0, TAU); c.fill(); }
    p.cyl(0, 0, 0.12, 10.0, 11.8, on ? '#fff3b0' : '#e9c46a', 8, '#e9c46a');
    p.cyl(0, 0, 0.14, 11.8, 12.05, IRON, 8);
    p.cone(0, 0, 0.19, 12.05, 13.6, '#e8483f', 8);
    p.line(0, 0, 13.6, 0, 0, 14.4, IRON, 1);
    // a door and a slit window on the side that faces the camera
    var sx = p.sx(0, 0), sy = p.sy(0, 0, 1.2);
    c.fillStyle = '#5c4330'; c.fillRect(sx - 3.5, sy - 2, 5.5, 11);
    c.fillStyle = '#39465c'; c.fillRect(sx - 1.5, p.sy(0, 0, 7.6), 2.6, 6);
  });

  // ---- Storybook Wood: wattle fence, signpost, fairy ring, bramble arch, wishing well
  A('story.fence', 0, 3, 0, 0, function (p, o) {
    var zf = zfOf(o), y = nearFace(p, -0.5, -0.44), cols = ['#9a6e44', '#b48654', '#86603a', '#a87a4c'], i, k;
    posts(p, o, [-0.44, -0.15, 0.15, 0.44], 0.026, -0.5, -0.44, 2.5, WOOD_D, '#c79a66');
    // withies woven in and out of the stakes, drawn over them where they pass in front
    for (k = 0; k < 5; k++) {
      var pts = [];
      for (i = 0; i <= 12; i++) { var x = -0.5 + i / 12, w = (i + k) % 2 ? 0.1 : -0.1; pts.push(x, y, zf(x) + 0.3 + k * 0.4 + w); }
      p.path(pts, X.shade(cols[k % 4], 0.7), 3.2); p.path(pts, cols[k % 4], 2);
    }
  });
  // A leaning post with three boards that point every way but the right one.
  A('story.sign', 18, 6.2, 0, 0, function (p) {
    var wood = '#b6834e', dk = '#7d5636', list;
    function board(x0, y0, x1, y1, z, tip) {      // from the post outward, pointed at the far end
      var dx = x1 - x0, dy = y1 - y0;
      p.poly([x0, y0, z - 0.45, x0 + dx * 0.78, y0 + dy * 0.78, z - 0.45 + tip, x1, y1, z + tip, x0 + dx * 0.78, y0 + dy * 0.78, z + 0.45 + tip, x0, y0, z + 0.45], wood, dk, 0.7);
      p.line(x0 + dx * 0.15, y0 + dy * 0.15, z + tip * 0.15, x0 + dx * 0.62, y0 + dy * 0.62, z + tip * 0.62, 'rgba(70,45,25,0.55)', 0.9);
    }
    p.shadow(0, 0, 0, 0.16);
    list = [
      [0.02, 0, function () { p.line(0, 0, 0, 0.05, 0, 5.4, dk, 3.4); p.line(0, 0, 0, 0.05, 0, 5.4, wood, 1.4); p.ball(0.05, 0, 5.55, 0.035, dk); }],
      [0.2, 0, function () { board(0.04, 0.01, 0.36, 0.01, 4.6, 0.25); }],
      [-0.18, 0, function () { board(0.03, -0.01, -0.3, -0.01, 3.5, -0.2); }],
      [0.03, 0.18, function () { board(0.03, 0.02, 0.03, 0.34, 2.5, 0.1); }],
    ];
    sorted(p.rot, list);
    p.frustum(-0.12, 0.12, 0.03, 0.025, 0, 0.6, CREAM, 5, CREAM); p.cone(-0.12, 0.12, 0.08, 0.5, 1.0, '#e8483f', 6);
  });
  A('story.ring', 32, 2, 1, 0, function (p) {
    var n = 10, i, list = [];
    p.disc(0, 0, 0.02, 0.45, '#4f9d48'); p.disc(0, 0, 0.03, 0.3, '#5fae52'); p.disc(0, 0, 0.04, 0.2, '#72bd5c');
    for (i = 0; i < n; i++) {
      (function (i) {
        var a = i / n * TAU + 0.2, x = Math.cos(a) * 0.35, y = Math.sin(a) * 0.35, s = 0.7 + 0.5 * rnd(i, 3);
        list.push([x, y, function () {
          p.line(x, y, 0, x, y, 0.7 * s, CREAM, 1.8);
          p.cone(x, y, 0.062 * s, 0.6 * s, 1.15 * s, i % 3 ? '#e8483f' : '#f28a2e', 6);
          dot(p, x + 0.01, y + 0.02, 0.85 * s, 0.8, '#fffdf5');
        }]);
      })(i);
    }
    sorted(p.rot, list);
    var bl = [[-0.08, 0.05], [0.1, -0.04], [0.02, 0.12], [-0.02, -0.1]];
    for (i = 0; i < bl.length; i++) { p.line(bl[i][0], bl[i][1], 0, bl[i][0], bl[i][1], 0.9, '#3d8a40', 1); dot(p, bl[i][0], bl[i][1], 1.0, 1.5, '#7a8fe8'); }
    dot(p, 0, 0, 1.5, 1.1, '#fff3b0'); dot(p, 0.14, 0.06, 1.9, 0.9, '#fff3b0'); dot(p, -0.12, -0.03, 1.3, 0.9, '#fff3b0');
  });
  A('story.gate', 0, 9, 0, 0, function (p, o) {
    var y = -0.46, bark = '#7d5636';
    gateway(p, o, function (x, zb) {
      p.frustum(x, y, 0.08, 0.05, zb, zb + 5.6, bark, 6, bark);
      p.path([x - 0.04, y, zb + 0.4, x + 0.04, y, zb + 2.2, x - 0.03, y, zb + 4.0, x + 0.03, y, zb + 5.4], '#5c3f28', 1.2);
    }, function (zf) {
      var bow = arc(-0.41, y, zf(-0.41) + 5.4, 0.41, y, zf(0.41) + 5.4, 2.5, 12), i;
      p.path(bow, '#5c3f28', 4.6); p.path(bow, bark, 2.6);
      p.path(arc(-0.41, y, zf(-0.41) + 5.0, 0.41, y, zf(0.41) + 5.9, 2.2, 12), '#9a6e44', 1.4);
      for (i = 0; i <= 12; i++) {
        var x = bow[i * 3], z = bow[i * 3 + 2], u = rnd(i, 7);
        dot(p, x + (u - 0.5) * 0.05, y, z + 0.25 + u * 0.4, 3.4, i % 2 ? '#46a652' : '#3a8f4c');
        dot(p, x + (rnd(i, 2) - 0.5) * 0.08, y, z - 0.2 + rnd(i, 3) * 0.3, 2.6, i % 2 ? '#58b860' : '#46a652');
      }
      for (i = 1; i <= 11; i += 2) dot(p, bow[i * 3] + 0.02, y, bow[i * 3 + 2] + 0.3 + 0.3 * rnd(i, 5), 1.9, i % 4 === 1 ? X.shade(o.col, 1.3) : o.col);
      // leaves trailing down the posts
      for (i = 0; i < 4; i++) { dot(p, -0.41 + rnd(i, 9) * 0.06, y, zf(-0.41) + 3.6 + i * 0.5, 2.4, '#46a652'); dot(p, 0.41 - rnd(i, 4) * 0.06, y, zf(0.41) + 3.2 + i * 0.6, 2.4, '#3a8f4c'); }
    });
  });
  // A stone well under a shingle roof (ridge along local x), a bucket on its rope.
  A('story.well', 30, 9, 0, 0, function (p) {
    var rot = p.rot, st = '#b9b2a3', roofA = '#8a4f3a', roofB = '#a35f44';
    p.shadow(0, 0, 0, 0.42);
    p.cyl(0, 0, 0.34, 0, 2.0, st, 10, '#d6d0c2');
    p.disc(0, 0, 2.0, 0.25, '#2f3a48');
    p.disc(-0.04, -0.04, 2.0, 0.1, '#4a6a86');
    var postF = function (x) { return function () { p.box(x - 0.035, -0.035, 0, x + 0.035, 0.035, 6.2, WOOD_D); }; };
    var list = [[-0.36, 0, postF(-0.36)], [0.36, 0, postF(0.36)], [0, 0.001, function () {
      p.line(-0.36, 0, 4.6, 0.36, 0, 4.6, '#5c4330', 2.6);            // the windlass
      p.line(0.05, 0, 4.6, 0.05, 0, 3.2, '#d9c7a0', 0.9);
      p.box(0.0, -0.05, 2.5, 0.1, 0.05, 3.2, '#8a6344');
    }]];
    sorted(rot, list);
    if (faces(1, 0, rot)) p.path([0.36, 0, 4.6, 0.47, 0, 4.6, 0.47, 0, 4.0], IRON, 1.4); else p.path([-0.36, 0, 4.6, -0.47, 0, 4.6, -0.47, 0, 4.0], IRON, 1.4);
    // the roof: far slope, gable, near slope
    var ny = faces(0, 1, rot) ? 1 : -1, gx = faces(1, 0, rot) ? 0.5 : -0.5;
    p.face([-0.5, -ny * 0.36, 5.9, 0.5, -ny * 0.36, 5.9, 0.5, 0, 8.2, -0.5, 0, 8.2], roofA);
    p.poly([gx, -0.36, 5.9, gx, 0.36, 5.9, gx, 0, 8.2], X.shade('#c9a374', faces(1, 0, rot) ? 0.62 : 0.8));
    p.face([-0.5, ny * 0.36, 5.9, 0.5, ny * 0.36, 5.9, 0.5, 0, 8.2, -0.5, 0, 8.2], roofB);
    for (var k = 1; k < 3; k++) p.line(-0.5, ny * 0.36 * (1 - k / 3), 5.9 + 2.3 * k / 3, 0.5, ny * 0.36 * (1 - k / 3), 5.9 + 2.3 * k / 3, 'rgba(60,30,20,0.4)', 0.8);
    p.line(-0.52, 0, 8.25, 0.52, 0, 8.25, '#6d3d2c', 2);
  });

  // ---- Star Port: landing pad, airlock arch, light barrier, dome, beacon
  A('star.pad', 32, 1.4, 0, 0, function (p) {
    var i, k, c = p.ctx;
    p.box(-0.47, -0.47, 0, 0.47, 0.47, 0.2, '#4a4e58', { top: '#5f6470' });
    // hazard stripes along two opposite sides
    for (k = -1; k <= 1; k += 2) {
      p.poly([-0.47, k * 0.47, 0.21, 0.47, k * 0.47, 0.21, 0.47, k * 0.38, 0.21, -0.47, k * 0.38, 0.21], '#f6c93a');
      for (i = 0; i < 7; i++) { var x = -0.44 + i * 0.135; p.poly([x, k * 0.47, 0.215, x + 0.06, k * 0.47, 0.215, x + 0.1, k * 0.38, 0.215, x + 0.04, k * 0.38, 0.215], '#2a2d35'); }
    }
    p.disc(0, 0, 0.21, 0.27, null, '#fbfaf5');
    c.lineWidth = 2; p.disc(0, 0, 0.21, 0.27, null, '#fbfaf5');
    p.line(-0.12, 0, 0.215, 0.12, 0, 0.215, '#fbfaf5', 2.2); p.line(-0.12, -0.12, 0.215, -0.12, 0.12, 0.215, '#fbfaf5', 2.2); p.line(0.12, -0.12, 0.215, 0.12, 0.12, 0.215, '#fbfaf5', 2.2);
    for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) { dot(p, i * 0.42, k * 0.29, 0.3, 2.6, 'rgba(60,196,232,0.4)'); dot(p, i * 0.42, k * 0.29, 0.3, 1.3, '#b8f0ff'); }
  });
  A('star.gate', 0, 9, 0, 0, function (p, o) {
    var hull = '#e9edf2', y = nearFace(p, -0.53, -0.41);
    gateway(p, o, function (x, zb) {
      var s = x < 0 ? 1 : -1;
      p.box(x - 0.09, -0.54, zb, x + 0.09, -0.4, zb + 0.4, '#8f959e');
      p.box(x - 0.07, -0.53, zb + 0.4, x + 0.07, -0.41, zb + 6.4, hull);
      p.line(x + s * 0.07, y, zb + 0.6, x + s * 0.07, y, zb + 6.2, '#3cc4e8', 1.6);
      p.box(x - 0.075, -0.535, zb + 3.0, x + 0.075, -0.405, zb + 3.4, '#3f7fe0');
    }, function (zf) {
      var z = zf(0);
      slab(p, -0.5, 0.5, -0.53, -0.41, 6.4, 1.3, hull, null, zf);
      // chamfered corners inside the frame, a lit strip under the beam, a mast and a lamp on top
      p.face([-0.34, y, zf(-0.34) + 6.45, -0.34, y, zf(-0.34) + 5.4, -0.18, y, zf(-0.18) + 6.45], hull);
      p.face([0.34, y, zf(0.34) + 6.45, 0.34, y, zf(0.34) + 5.4, 0.18, y, zf(0.18) + 6.45], hull);
      p.line(-0.2, y, zf(-0.2) + 6.45, 0.2, y, zf(0.2) + 6.45, '#3cc4e8', 1.6);
      p.line(-0.42, y, zf(-0.42) + 7.05, 0.42, y, zf(0.42) + 7.05, '#3f7fe0', 2.4);
      p.line(0.3, -0.47, zf(0.3) + 7.7, 0.3, -0.47, zf(0.3) + 8.7, IRON, 1);
      dot(p, 0.3, -0.47, zf(0.3) + 8.8, 1.8, '#e8483f');
      dot(p, 0, -0.47, z + 7.85, 2.2, '#ffe066');
    });
  });
  A('star.fence', 0, 3, 0, 0, function (p, o) {
    var zf = zfOf(o), y = -0.47, i;
    for (i = 0; i < 2; i++) {
      var z = 0.8 + i * 0.9;
      p.line(-0.45, y, zf(-0.45) + z, 0.45, y, zf(0.45) + z, X.alpha(o.col, 0.45), 4.4);
      p.line(-0.45, y, zf(-0.45) + z, 0.45, y, zf(0.45) + z, o.col, 2);
      p.line(-0.45, y, zf(-0.45) + z, 0.45, y, zf(0.45) + z, '#ffffff', 0.7);
    }
    posts(p, o, [-0.455, 0.455], 0.045, -0.52, -0.42, 2.3, '#dfe4ea', '#f4f6f8');
    for (i = -1; i <= 1; i += 2) { dot(p, i * 0.455, y, zf(i * 0.455) + 2.5, 3.2, X.alpha(o.col, 0.45)); dot(p, i * 0.455, y, zf(i * 0.455) + 2.5, 1.7, '#ffffff'); }
  });
  // A dome on a ring, an airlock on local +y, three round windows.
  A('star.dome', 30, 7.4, 0, 0, function (p) {
    var rot = p.rot, hull = '#eef1f4', n = 12;
    p.shadow(0, 0, 0, 0.5);
    p.cyl(0, 0, 0.44, 0, 0.6, '#8f959e', n, '#a9afb7');
    var lock = function () {
      p.box(-0.13, 0.3, 0, 0.13, 0.5, 2.3, '#cfd5dc');
      if (faces(0, 1, rot)) { p.poly([-0.08, 0.5, 0.1, 0.08, 0.5, 0.1, 0.08, 0.5, 1.9, -0.08, 0.5, 1.9], '#39465c'); p.line(-0.08, 0.5, 2.05, 0.08, 0.5, 2.05, '#3cc4e8', 1.4); }
    };
    if (!faces(0, 1, rot)) lock();
    p.frustum(0, 0, 0.42, 0.41, 0.6, 1.3, hull, n, hull);
    p.frustum(0, 0, 0.415, 0.405, 1.3, 1.7, '#3f7fe0', n, '#3f7fe0');
    p.frustum(0, 0, 0.405, 0.4, 1.7, 2.0, hull, n, hull);
    p.frustum(0, 0, 0.4, 0.31, 2.0, 3.5, hull, n, hull);
    p.frustum(0, 0, 0.31, 0.16, 3.5, 4.6, X.shade(hull, 1.04), n, hull);
    p.cone(0, 0, 0.16, 4.6, 5.1, X.shade(hull, 1.08), n);
    // windows on the sides that look at the camera (never where the airlock is)
    var win = [[1, 0], [-1, 0], [0, -1]], c = p.ctx, i;
    for (i = 0; i < win.length; i++) {
      if (depth(win[i][0], win[i][1], rot) <= 0) continue;
      var wx = p.sx(win[i][0] * 0.37, win[i][1] * 0.37), wy = p.sy(win[i][0] * 0.37, win[i][1] * 0.37, 2.9);
      c.fillStyle = '#2c4a78'; c.beginPath(); c.ellipse(wx, wy, 3.6, 4.4, 0, 0, TAU); c.fill();
      c.fillStyle = '#9fd0ff'; c.beginPath(); c.ellipse(wx - 0.8, wy - 1, 1.8, 2.3, 0, 0, TAU); c.fill();
    }
    if (faces(0, 1, rot)) lock();
    p.line(0.1, -0.05, 4.8, 0.1, -0.05, 6.6, IRON, 1);
    dot(p, 0.1, -0.05, 6.7, 1.8, '#e8483f');
  });
  A('star.beacon', 18, 13.4, 1, 0, function (p, o) {
    var c = p.ctx, i, legs = [[-0.12, -0.12], [0.12, -0.12], [0.12, 0.12], [-0.12, 0.12]], red = '#e8483f';
    p.shadow(0, 0, 0, 0.2);
    for (i = 0; i < 4; i++) {
      var a = legs[i], b = legs[(i + 1) % 4];
      p.line(a[0], a[1], 0, a[0] * 0.3, a[1] * 0.3, 10, i % 2 ? '#c8ccd3' : '#e9edf2', 1.5);
      for (var k = 0; k < 4; k++) {
        var t0 = k / 4, t1 = (k + 1) / 4, s0 = 1 - 0.7 * t0, s1 = 1 - 0.7 * t1;
        p.line(a[0] * s0, a[1] * s0, t0 * 10, b[0] * s1, b[1] * s1, t1 * 10, k % 2 ? red : '#dfe4ea', 0.9);
      }
    }
    p.cyl(0, 0, 0.09, 10, 10.4, '#8f959e', 8, '#a9afb7');
    // the lamp turns: a bright cone that swings round with the frame
    var ang = o.f / 6 * TAU, bx = Math.cos(ang), by = Math.sin(ang), sx = p.sx(0, 0), sy = p.sy(0, 0, 11.1);
    c.fillStyle = 'rgba(255,240,170,0.32)';
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + (bx - by) * 9.5 - 2.5, sy + (bx + by) * 4.75 - 2.5); c.lineTo(sx + (bx - by) * 9.5 + 2.5, sy + (bx + by) * 4.75 + 2.5); c.closePath(); c.fill();
    p.cyl(0, 0, 0.06, 10.4, 11.7, '#ffe066', 8, '#fff3b0');
    c.fillStyle = 'rgba(255,240,170,0.4)'; c.beginPath(); c.arc(sx, sy, 6.5, 0, TAU); c.fill();
    p.cone(0, 0, 0.09, 11.7, 12.4, red, 8);
    p.line(0, 0, 12.4, 0, 0, 13.2, IRON, 1);
  });

  // ---- landmarks
  // Skyrail Beacon (3 x 3): a striped tower on a stepped plinth with a gallery,
  // a glazed lantern and a ring of pennant masts round its foot.
  A('landmark.beacon', 0, 37, 0, 0, function (p, o) {
    var band = o.col, white = '#f6f2e8', rot = p.rot, i, list = [];
    p.shadow(0, 0, 0, 1.5);
    p.cyl(0, 0, 1.4, 0, 0.8, STONE_D, 12, '#ddd7c9');
    p.cyl(0, 0, 1.15, 0.8, 1.6, STONE, 12, '#e6e0d2');
    // four pennant masts on the plinth, behind and in front of the tower as the view has them
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q, n) {
      list.push([q[0], q[1], function () {
        var x = q[0] * 0.86, y = q[1] * 0.86;
        p.cyl(x, y, 0.035, 1.6, 9.5, IRON, 5);
        p.poly([x, y, 9.5, x, y, 8.3, x + 0.34 * (n & 1 ? 1 : -1) * (rot & 1 ? -1 : 1), y, 8.9], n & 1 ? BRASS : band);
      }]);
    });
    list.push([0, 0, function () {
      var z = 1.6, r0 = 0.7, r1 = 0.4, H = 22, n = 5;
      for (i = 0; i < n; i++) {
        var a = r0 + (r1 - r0) * i / n, b = r0 + (r1 - r0) * (i + 1) / n;
        p.frustum(0, 0, a, b, z + H * i / n, z + H * (i + 1) / n, i % 2 ? band : white, 10, white);
      }
      // gallery, lantern, cap
      p.cyl(0, 0, 0.62, 23.6, 24.2, IRON, 10, '#565b68');
      for (i = 0; i < 10; i++) {
        var g = (i + 0.5) / 10 * TAU;
        p.line(Math.cos(g) * 0.6, Math.sin(g) * 0.6, 24.2, Math.cos(g) * 0.6, Math.sin(g) * 0.6, 25.6, IRON, 0.8);
      }
      p.cyl(0, 0, 0.34, 24.2, 28.2, '#fff3b0', 8, '#ffe98a');
      for (i = 0; i < 8; i++) {
        var w = (i + 0.5) / 8 * TAU;
        p.line(Math.cos(w) * 0.345, Math.sin(w) * 0.345, 24.2, Math.cos(w) * 0.345, Math.sin(w) * 0.345, 28.2, IRON, 0.9);
      }
      var c = p.ctx, lx = p.sx(0, 0), ly = p.sy(0, 0, 26.2);
      c.fillStyle = 'rgba(255,236,150,0.35)'; c.beginPath(); c.arc(lx, ly, 15, 0, TAU); c.fill();
      p.cyl(0, 0, 0.44, 28.2, 28.8, IRON, 8, '#565b68');
      p.cone(0, 0, 0.46, 28.8, 32.4, band, 8);
      p.ball(0, 0, 32.9, 0.06, BRASS);
      p.line(0, 0, 33.2, 0, 0, 35.6, IRON, 1);
    }]);
    sorted(rot, list);
  });
  // Grand Orrery (3 x 3): a brass sun on a column inside three tilted rings,
  // each carrying a planet; a dark tiled dais marked like a compass.
  A('landmark.orrery', 0, 27, 0, 0, function (p) {
    var ZT = G.C.ZU_PER_TILE, i, rot = p.rot;
    p.shadow(0, 0, 0, 1.5);
    p.cyl(0, 0, 1.42, 0, 0.7, '#4b5262', 16, '#5b6375');
    p.cyl(0, 0, 1.2, 0.7, 1.2, '#39404e', 16, '#2f3542');
    for (i = 0; i < 16; i++) {
      var a = i / 16 * TAU, r0 = i % 4 === 0 ? 0.45 : 0.85;
      p.line(Math.cos(a) * r0, Math.sin(a) * r0, 1.22, Math.cos(a) * 1.14, Math.sin(a) * 1.14, 1.22, i % 4 === 0 ? BRASS : '#8f97a8', i % 4 === 0 ? 1.6 : 0.8);
    }
    // a ring of radius r round the centre at height cz, tilted by `tilt` about the map axis `ax`: the far half, then the near half
    function ring(r, cz, tilt, ax, col, wd, near) {
      var pts = [], n = 28, st = Math.sin(tilt), ct = Math.cos(tilt);
      for (var k = 0; k <= n; k++) {
        var t = k / n * TAU, x = Math.cos(t) * r, y = Math.sin(t) * r, z = 0, X2, Y2;
        if (ax === 'x') { Y2 = y * ct; z = y * st; X2 = x; } else { X2 = x * ct; z = x * st; Y2 = y; }
        if ((depth(X2, Y2, rot) > 0) !== near) { if (pts.length >= 6) p.path(pts, col, wd); pts = []; continue; }
        pts.push(X2, Y2, cz + z * ZT);
      }
      if (pts.length >= 6) p.path(pts, col, wd);
    }
    var RINGS = [[1.22, 15, 0.42, 'x', BRASS, 2.6], [0.95, 15, -0.5, 'y', COPPER, 2.2], [0.68, 15, 0.9, 'x', '#c9d2e0', 1.8]];
    for (i = 0; i < 3; i++) ring(RINGS[i][0], RINGS[i][1], RINGS[i][2], RINGS[i][3], X.shade(RINGS[i][4], 0.8), RINGS[i][5], false);
    p.frustum(0, 0, 0.3, 0.12, 1.2, 4, BRASS, 8, BRASS);
    p.cyl(0, 0, 0.09, 4, 12.6, '#8f97a8', 6);
    p.ball(0, 0, 15, 0.3, '#f6c93a');
    var c = p.ctx;
    c.fillStyle = 'rgba(255,225,120,0.28)'; c.beginPath(); c.arc(p.sx(0, 0), p.sy(0, 0, 15), 22, 0, TAU); c.fill();
    for (i = 0; i < 3; i++) ring(RINGS[i][0], RINGS[i][1], RINGS[i][2], RINGS[i][3], RINGS[i][4], RINGS[i][5], true);
    // the planets, where their rings are nearest the camera side
    var PL = [[1.22, 0.42, 'x', 0.9, 0.11, '#3f7fe0'], [0.95, -0.5, 'y', 2.4, 0.085, '#e8483f'], [0.68, 0.9, 'x', 4.1, 0.07, '#3fae5a']];
    for (i = 0; i < 3; i++) {
      var q = PL[i], t = q[3], x = Math.cos(t) * q[0], y = Math.sin(t) * q[0], z = 0, st = Math.sin(q[1]), ct = Math.cos(q[1]);
      if (q[2] === 'x') { z = y * st; y = y * ct; } else { z = x * st; x = x * ct; }
      p.ball(x, y, 15 + z * ZT, q[4], q[5]);
    }
    p.line(0, 0, 18.4, 0, 0, 25, '#8f97a8', 1.2);
    p.ball(0, 0, 25.3, 0.07, BRASS);
  });
  // Palm House (4 x 3): a glasshouse on a stone footing, a barrel vault of
  // panes over white ribs with a raised lantern along the ridge; palms inside.
  A('landmark.glasshouse', 0, 25, 0, 0, function (p, o) {
    var rot = p.rot, ZT = G.C.ZU_PER_TILE, hx = 1.85, hy = 1.3, white = '#f6f2e8', glass = 'rgba(170,222,240,0.5)', trim = o.col, i, k;
    p.shadow(0, 0, 0, 2);
    p.box(-hx - 0.08, -hy - 0.08, 0, hx + 0.08, hy + 0.08, 1.2, STONE_D, { top: '#ddd7c9' });
    // the palms and the beds first: the glass goes over them
    p.box(-hx + 0.25, -hy + 0.25, 1.2, hx - 0.25, hy - 0.25, 1.6, SOIL, { top: '#6a8f4a' });
    [[-1.1, -0.3, 9], [0, 0.25, 12], [1.05, -0.2, 8.5], [-0.45, 0.5, 6.5], [0.6, -0.55, 7]].forEach(function (t) {
      p.cyl(t[0], t[1], 0.045, 1.6, t[2], TRUNK, 5);
      // a crown of drooping fronds
      for (k = 0; k < 7; k++) {
        var a = k / 7 * TAU + t[0], cx = Math.cos(a), cy = Math.sin(a);
        p.poly([t[0], t[1], t[2], t[0] + cx * 0.34 - cy * 0.09, t[1] + cy * 0.34 + cx * 0.09, t[2] + 0.5, t[0] + cx * 0.62, t[1] + cy * 0.62, t[2] - 1.5,
          t[0] + cx * 0.34 + cy * 0.09, t[1] + cy * 0.34 - cx * 0.09, t[2] - 0.3], k % 2 ? LEAF : '#58b765');
      }
      p.ball(t[0], t[1], t[2], 0.07, LEAF_D);
    });
    // cross-section of the vault at parameter t (0 = one eave, 1 = the other): half an ellipse over the walls
    var WALL = 6.5, RISE = 9.5;
    function yz(t) { var a = Math.PI * t; return [-Math.cos(a) * hy, WALL + Math.sin(a) * RISE]; }
    var N = 8, panes = [];
    for (i = 0; i < N; i++) {
      (function (i) {
        var a = yz(i / N), b = yz((i + 1) / N), my = (a[0] + b[0]) / 2;
        panes.push([0, my, function () {
          p.poly([-hx, a[0], a[1], hx, a[0], a[1], hx, b[0], b[1], -hx, b[0], b[1]], glass, white, 1.1);
          for (k = 1; k < 8; k++) { var x = -hx + k * hx / 4; p.line(x, a[0], a[1], x, b[0], b[1], white, 0.8); }
        }]);
      })(i);
    }
    // the far gable and far wall, then the vault back to front, then the near wall and gable
    function gable(x) {
      var pts = [x, -hy, 1.2];
      for (k = 0; k <= 12; k++) { var q = yz(k / 12); pts.push(x, q[0], q[1]); }
      pts.push(x, hy, 1.2);
      p.poly(pts, glass, white, 1.3);
      for (k = 1; k < 6; k++) { var y = -hy + k * hy / 3, top = WALL + Math.sin(Math.acos(Math.max(-1, Math.min(1, -y / hy)))) * RISE; p.line(x, y, 1.2, x, y, top, white, 0.9); }
      p.line(x, -hy, WALL, x, hy, WALL, white, 1.2);
      // the door
      p.poly([x, -0.22, 1.2, x, 0.22, 1.2, x, 0.22, 5.2, x, -0.22, 5.2], X.alpha(trim, 0.85), white, 1);
    }
    function wall(y) {
      p.poly([-hx, y, 1.2, hx, y, 1.2, hx, y, WALL, -hx, y, WALL], glass, white, 1.2);
      for (k = 1; k < 8; k++) { var x = -hx + k * hx / 4; p.line(x, y, 1.2, x, y, WALL, white, 0.9); }
      p.line(-hx, y, 3.8, hx, y, 3.8, white, 0.8);
    }
    gable(faces(1, 0, rot) ? -hx : hx);
    wall(faces(0, 1, rot) ? -hy : hy);
    sorted(rot, panes);
    wall(faces(0, 1, rot) ? hy : -hy);
    gable(faces(1, 0, rot) ? hx : -hx);
    // the lantern along the ridge, and its finials
    p.box(-hx * 0.72, -0.2, WALL + RISE - 0.3, hx * 0.72, 0.2, WALL + RISE + 1.8, white, { top: trim, left: 'rgba(190,230,244,0.85)', right: 'rgba(160,210,232,0.85)' });
    p.poly([-hx * 0.76, -0.26, WALL + RISE + 1.8, hx * 0.76, -0.26, WALL + RISE + 1.8, hx * 0.76, 0, WALL + RISE + 3, -hx * 0.76, 0, WALL + RISE + 3], X.shade(trim, faces(0, -1, rot) ? 0.85 : 1));
    p.poly([-hx * 0.76, 0.26, WALL + RISE + 1.8, hx * 0.76, 0.26, WALL + RISE + 1.8, hx * 0.76, 0, WALL + RISE + 3, -hx * 0.76, 0, WALL + RISE + 3], X.shade(trim, faces(0, 1, rot) ? 1 : 0.85));
    [-hx * 0.76, hx * 0.76].forEach(function (x) { p.line(x, 0, WALL + RISE + 3, x, 0, WALL + RISE + 5, IRON, 1); p.ball(x, 0, WALL + RISE + 5.2, 0.05, BRASS); });
  });

  // (the placeholder of a piece no skin draws: missing-art magenta)
  var FALLBACK = G.skins.placeholder('scenery', { r: 14, hz: 4, sym: true, vars: 0, draw: function (p) { p.box(-0.15, -0.15, 0, 0.15, 0.15, 3, '#ff00ff'); } });
  function artOf(id) { return G.skins.resolve('scenery', id); }

  // ------------------------------------------------------------------ sprites
  /** Sprite spec {w, h, ax, ay, draw} of a catalogue piece (also used for thumbnails). */
  function spec(d, col, rot, v, st, f, s) {
    var art = artOf(d.id), o = { col: col || d.col, rot: rot, v: v || 0, st: st || 0, f: f || 0, s: s || 0 };
    var w, hh, ax, ay;
    if (d.place === 'big') {
      var half = (d.w + d.d) / 2;
      ax = half * 32 + 10; ay = art.hz * 8 + half * 16 + 8; w = ax * 2; hh = ay + half * 16 + 10;
    } else if (d.place === 'wall') {
      ax = 42; ay = art.hz * 8 + 40; w = 84; hh = ay + 26;
    } else {
      ax = art.r; ay = art.hz * 8 + 8; w = ax * 2; hh = ay + 18;
    }
    var sp = { w: w, h: hh, ax: ax, ay: ay, draw: function (c) { art.draw(I.pen(c, rot), o, c); } };
    // (a piece the active skin inherits may carry its finish, G.skins post)
    return art.finish ? art.finish(sp) : sp;
  }
  // Sprite handles by scale, piece, colour and variant number (no key strings per frame).
  var tables = {};
  G.events.on('skinChanged', function () { tables = {}; });
  function sprite(view, d, col, rot, v, st, f, s) {
    var tk = tables[view.k] || (tables[view.k] = {}), t = tk[d.id] || (tk[d.id] = {});
    if (col) t = t[col] || (t[col] = {});
    var sub = rot + v * 4 + st * 16 + f * 64 + (s + 1) * 1024;
    return t[sub] || (t[sub] = view.sprite('scn:' + d.id + ':' + (col || '') + ':' + sub, function () { return spec(d, col, rot, v, st, f, s); }));
  }
  function defOf(el) { return G.content.get('scenery', el.k); }

  // ------------------------------------------------------------------ drawers
  function drawPiece(view, ctx, el, x, y) {
    var d = defOf(el);
    if (!d) return;
    var art = artOf(d.id), q = el.q;
    var fx = q === undefined ? x + 0.5 : x + QX[q], fy = q === undefined ? y + 0.5 : y + QY[q];
    var rot = art.sym ? 0 : (view.rot - (el.dir | 0)) & 3;
    var v = art.vars ? G.util.hash(x * 4 + (q | 0), y, 11) % art.vars : 0;
    var st = el.w === undefined ? 0 : el.w >= SC.THIRSTY ? 0 : el.w >= SC.WILTED ? 1 : 2;
    var f = d.anim ? Math.floor(R.simTime / 5 + x + y) % d.anim : 0;
    // a piece that stands in water is drawn at the water level, wherever the bed is
    var gz = M.surfaceZ(fx, fy), wz = d.water && M.inBounds(x, y) ? M.water[y * M.W + x] : 0;
    // ... and one that needs water shows its dry form (state 1) on the bed of a drained pond
    if (d.water === true && !(wz > gz) && M.inBounds(x, y)) st = 1;
    view.blit(ctx, sprite(view, d, el.col, rot, v, st, f, 0), view.lx(fx, fy), view.ly(fx, fy, wz > gz ? wz : gz));
  }
  // Depth class of quadrant q under view rotation rot: 0 back, 1 sides, 2 front.
  var QCLASS = [];
  (function () {
    for (var rot = 0; rot < 4; rot++) {
      QCLASS[rot] = [];
      for (var q = 0; q < 4; q++) QCLASS[rot][q] = Math.round(depth(QX[q] - 0.5, QY[q] - 0.5, rot) * 2) + 1;
    }
  })();
  // Quadrant pieces sharing a tile overlap on screen, so they must be drawn
  // back to front for the current rotation whatever their order in the tile
  // list: the first one draws the whole group (back and sides before the
  // tile's entities, the front quadrant after them) and the others draw
  // nothing. Ghosts, and replays into the 1 x 1 picking canvas (so that every
  // piece stays individually clickable), draw just themselves.
  function drawScenery(view, ctx, el, x, y, front) {
    var q = el.q;
    if (q === undefined) { if (!front) drawPiece(view, ctx, el, x, y); return; }
    var l = M.els[y * M.W + x], k, first = null, n = 0, mine = false, rot = view.rot;
    if (l && !(ctx.canvas && ctx.canvas.width === 1)) {
      for (k = 0; k < l.length; k++) {
        var e = l[k];
        if (e.t !== 'scenery' || e.q === undefined) continue;
        if (!first) first = e;
        if (e === el) mine = true;
        n++;
      }
    }
    if (!mine || n < 2) {
      if ((QCLASS[rot][q] === 2) === front) drawPiece(view, ctx, el, x, y);
      return;
    }
    if (el !== first) return;
    for (var cls = front ? 2 : 0; cls <= (front ? 2 : 1); cls++) {
      for (k = 0; k < l.length; k++) {
        if (l[k].t === 'scenery' && l[k].q !== undefined && QCLASS[rot][l[k].q] === cls) drawPiece(view, ctx, l[k], x, y);
      }
    }
  }
  R.registerElementDrawer('scenery', {
    draw: function (view, ctx, el, x, y) { drawScenery(view, ctx, el, x, y, false); },
    drawFront: function (view, ctx, el, x, y) { drawScenery(view, ctx, el, x, y, true); },
  });
  // Edge pieces: behind the tile's content on the two far edges, in front on the two near ones.
  function drawWall(view, ctx, el, x, y, sx, sy, front) {
    var vd = (el.e - view.rot) & 3;
    if ((vd === 1 || vd === 2) !== front) return;
    var d = defOf(el);
    if (!d) return;
    var s = M.inBounds(x, y) ? (M.cornerZ(x, y, (el.e + 1) & 3) - M.cornerZ(x, y, el.e)) / STEP : 0;
    view.blit(ctx, sprite(view, d, el.col, (view.rot - el.e) & 3, 0, 0, 0, s < 0 ? -1 : s > 0 ? 1 : 0), sx, sy);
  }
  R.registerElementDrawer('scenery.wall', {
    draw: function (view, ctx, el, x, y, sx, sy) { drawWall(view, ctx, el, x, y, sx, sy, false); },
    drawFront: function (view, ctx, el, x, y, sx, sy) { drawWall(view, ctx, el, x, y, sx, sy, true); },
  });
  R.registerElementDrawer('scenery.big', function (view, ctx, el, x, y) {
    var d = defOf(el);
    if (d) view.drawFootprint(ctx, sprite(view, d, el.col, (view.rot - (el.dir | 0)) & 3, 0, 0, 0, 0), el, x, y);
  });

  // --------------------------------------------------------------------- tool
  // recent: ids of the pieces placed last, newest first (kept across sessions as a preference)
  var RECENT_MAX = 5;
  var ui = { id: 'tree.oak', dir: 0, cols: {}, remove: false, set: null, recent: [] };
  if (G.prefs) {
    G.prefs.define('scenery.recent', '', function (v) { return typeof v === 'string' && v.length < 400; });
    G.events.on('pref', function (name, v) {
      if (name !== 'scenery.recent') return;
      ui.recent = String(v || '').split(',').filter(function (id) { return !!G.content.get('scenery', id); }).slice(0, RECENT_MAX);
    });
    ui.recent = String(G.prefs.get('scenery.recent') || '').split(',').filter(function (id) { return !!G.content.get('scenery', id); }).slice(0, RECENT_MAX);
  }
  function noteUsed(id) {
    if (ui.recent[0] === id) return;
    var l = ui.recent.filter(function (k) { return k !== id; });
    l.unshift(id);
    ui.recent = l.slice(0, RECENT_MAX);
    if (G.prefs) G.prefs.set('scenery.recent', ui.recent.join(','));
    UI.invalidate();
  }
  var hover = null, last = '', lockEdge = -1;
  function selDef() { return G.content.get('scenery', ui.id); }
  function selCol(d) { return d.col ? ui.cols[d.id] || d.col : undefined; }
  function previewAt(p) {
    if (!p || !p.onMap) return null;
    var d, r, a, z, col;
    if (ui.remove) {
      var hit = p.pick({ entities: false, filter: function (t) { return t.type === 'element' && SC.isScenery(t.el); } });
      a = hit && hit.type === 'element' ? { x: hit.x, y: hit.y, el: hit.el } : { x: p.x, y: p.y, q: p.corner };
      r = SC.remove(a, { test: true });
      return { remove: true, args: a, result: r, ghosts: [], key: a.x + ',' + a.y + ',' + (r.ok ? M.elementsAt(a.x, a.y).indexOf(r.el) : ''), mark: { x: a.x, y: a.y } };
    }
    d = selDef();
    if (!d) return null;
    col = selCol(d);
    if (d.place === 'wall') {
      var e = lockEdge >= 0 ? lockEdge : p.edge;
      a = { id: d.id, x: p.x, y: p.y, e: e, col: col };
      r = SC.place(a, { test: true });
      z = Math.min(M.cornerZ(p.x, p.y, e), M.cornerZ(p.x, p.y, (e + 1) & 3));
      return { args: a, result: r, key: p.x + ',' + p.y + ',' + e, edge: e, mark: { x: p.x, y: p.y },
        ghosts: [{ x: p.x, y: p.y, el: { t: 'scenery.wall', z: z, top: z + d.h, k: d.id, e: e, col: col === d.col ? undefined : col } }] };
    }
    if (d.place === 'big') {
      var s = M.rotSize(d.w, d.d, ui.dir), x0 = p.x - ((s.w - 1) >> 1), y0 = p.y - ((s.h - 1) >> 1), ghosts = [];
      a = { id: d.id, x: x0, y: y0, dir: ui.dir, col: col };
      r = SC.place(a, { test: true });
      z = r.ok ? r.z : M.inBounds(x0, y0) ? M.minZ(x0, y0) : M.minZ(p.x, p.y);
      for (var oy = 0; oy < s.h; oy++) {
        for (var ox = 0; ox < s.w; ox++) {
          ghosts.push({ x: x0 + ox, y: y0 + oy, el: { t: 'scenery.big', z: z, top: z + d.h, k: d.id, dir: ui.dir, col: col === d.col ? undefined : col, ox: ox, oy: oy, fw: s.w, fh: s.h } });
        }
      }
      return { args: a, result: r, ghosts: ghosts, key: x0 + ',' + y0, rect: { x: x0, y: y0, w: s.w, h: s.h } };
    }
    a = { id: d.id, x: p.x, y: p.y, dir: ui.dir, col: col };
    var g = { t: 'scenery', z: M.minZ(p.x, p.y), top: M.minZ(p.x, p.y) + d.h, k: d.id, dir: ui.dir, col: col === d.col ? undefined : col };
    if (d.place === 'quad') { a.q = p.corner; g.q = p.corner; }
    if (d.garden) g.w = 100;
    r = SC.place(a, { test: true });
    return { args: a, result: r, ghosts: [{ x: p.x, y: p.y, el: g }], key: p.x + ',' + p.y + ',' + (a.q === undefined ? '' : a.q), mark: { x: p.x, y: p.y } };
  }
  var shownValue = '';
  function refresh(p) {
    hover = previewAt(p);
    // the window's "scenery here" line follows the pointer
    if (UI.getWindow('scenery')) { var vl = valueLine(); if (vl !== shownValue) { shownValue = vl; UI.invalidate(); } }
    if (!hover) { R.clearGhosts(); G.tools.setTip(null); return; }
    R.setGhosts(hover.ghosts);
    var r = hover.result;
    if (r.ok) G.tools.setTip((r.cost < 0 ? '+' : '') + G.fmt.money(Math.abs(r.cost)), 'cost');
    else G.tools.setTip(G.tErr(r), 'error');
  }
  function commit(quiet) {
    if (!hover) return;
    var r = (hover.remove ? SC.remove : SC.place)(hover.args);
    if (!r.ok && !quiet) UI.toastResult(r);
    if (r.ok && !hover.remove) noteUsed(hover.args.id);
  }
  var tool = {
    id: 'scenery.place', window: 'scenery', cursor: 'crosshair',
    onHover: function (p) { refresh(p); },
    onDown: function (p) {
      lockEdge = -1;
      refresh(p);
      if (!hover) return;
      if (hover.edge !== undefined) lockEdge = hover.edge;
      last = hover.key;
      commit(false);
      refresh(p);
    },
    // Drag: one action per new tile / quadrant / edge; big pieces are placed one by one.
    onDrag: function (p) {
      refresh(p);
      if (!hover || hover.rect || hover.key === last) return;
      last = hover.key;
      if (hover.result.ok) { commit(true); refresh(p); }
    },
    onUp: function (p) { lockEdge = -1; if (p) refresh(p); },
    // A right-click on a piece of scenery removes it (what the remove mode
    // would do there); anywhere else it puts the tool away as usual.
    onRightClick: function (p) {
      if (!p || !p.onMap) return false;
      var was = ui.remove, done = false;
      ui.remove = true;
      var h2 = previewAt(p);
      if (h2 && h2.result.ok) { hover = h2; commit(false); done = true; }
      ui.remove = was;
      refresh(p);
      return done;
    },
    onKey: function (ev) {
      if (ev.key === 'r' || ev.key === 'R') { ui.dir = (ui.dir + 1) & 3; refresh(G.input.pointer()); UI.invalidate(); return true; }
      if (ev.key === 'Delete' || ev.key === 'Backspace') { ui.remove = !ui.remove; refresh(G.input.pointer()); UI.invalidate(); return true; }
      return false;
    },
    onCancel: function () { hover = null; lockEdge = -1; },
    drawOverlay: function (view, ctx) {
      if (!hover) return;
      var ok = hover.result.ok, bad = hover.remove ? ok : !ok;
      var fill = bad ? 'rgba(240,70,60,0.3)' : 'rgba(80,220,140,0.26)', line = bad ? '#e0443c' : '#2fbf71';
      if (hover.rect) view.markRect(ctx, hover.rect.x, hover.rect.y, hover.rect.x + hover.rect.w - 1, hover.rect.y + hover.rect.h - 1, fill, line, 1.5);
      else if (hover.edge !== undefined) view.markEdge(ctx, hover.mark.x, hover.mark.y, hover.edge, line, 3);
      else if (hover.mark && M.inBounds(hover.mark.x, hover.mark.y)) view.markTile(ctx, hover.mark.x, hover.mark.y, hover.remove && !ok ? null : fill, line, 1.5);
    },
  };

  // ------------------------------------------------------------------- window
  var THUMB = 50;
  // Draw a piece into a square canvas of `size` CSS px, scaled to fit.
  // What a piece really covers inside its sprite box (the box of an edge
  // piece or of a landmark is mostly air): measured once per piece and view.
  var inked = {};
  G.events.on('skinChanged', function () { inked = {}; });      // (another skin's art has another ink box)
  function inkBox(d, rot, sp) {
    var key = d.id + ':' + rot, b = inked[key];
    if (b) return b;
    b = { x: 0, y: 0, w: sp.w, h: sp.h };
    try {
      var w = Math.ceil(sp.w), hh = Math.ceil(sp.h), cv = X.makeCanvas(w, hh), c = cv.getContext('2d');
      c.setTransform(1, 0, 0, 1, sp.ax, sp.ay); c.lineJoin = c.lineCap = 'round';
      sp.draw(c);
      var im = c.getImageData(0, 0, w, hh).data, x0 = w, x1 = -1, y0 = hh, y1 = -1, x, y;
      for (y = 0; y < hh; y++) for (x = 0; x < w; x++) if (im[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 >= x0) b = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    } catch (e) { /* no pixel access (a canvas without getImageData): the whole box */ }
    return (inked[key] = b);
  }
  function drawThumb(cv, size, d, col, rot, st) {
    var dpr = Math.min(2, globalThis.devicePixelRatio || 1), c = cv.getContext('2d');
    var sp = spec(d, col || d.col, rot, 0, st || 0, 2, 0), b = inkBox(d, rot, sp), k = Math.min((size - 6) / b.w, (size - 6) / b.h, 1.5);
    cv.width = cv.height = Math.round(size * dpr);
    cv.style.width = cv.style.height = size + 'px';
    c.setTransform(k * dpr, 0, 0, k * dpr, ((size - b.w * k) / 2 + (sp.ax - b.x) * k) * dpr, ((size - b.h * k) / 2 + (sp.ay - b.y) * k) * dpr);
    c.lineJoin = c.lineCap = 'round';
    try { sp.draw(c); } catch (e) { G.reportError(e, 'scenery.thumb:' + d.id); }
    return cv;
  }
  function thumb(d, size) { return drawThumb(X.makeCanvas(1, 1), size || THUMB, d, d.col, d.place === 'wall' ? 2 : 0, 0); }
  function armed() { return G.tools.isActive('scenery.place'); }
  function arm() { if (armed()) refresh(G.input.pointer()); else G.tools.activate(tool); }
  // The tool only ever holds a piece the park may build.
  function pickAvailable() {
    if (SC.available(ui.id)) return;
    var l = SC.list();
    for (var i = 0; i < l.length; i++) if (SC.available(l[i].id)) { ui.id = l[i].id; return; }
  }
  /** Choose a piece and arm the placement tool with it: opens the window when it is closed, and shows the tab of the piece. */
  function select(id) {
    var d = G.content.get('scenery', id);
    ui.id = id;
    ui.remove = false;
    if (d && d.set) ui.set = d.set;
    var w = UI.getWindow('scenery');
    if (!w) { openWindow(); return; }
    // (the window shows the tab of the piece that is chosen, also when the choice comes from the
    // row of recent pieces, the inspect window or a script)
    if (d && d.cat && w.tab !== d.cat) w.setTab(d.cat);
    arm();
    UI.invalidate();
  }
  // A water piece on a blue ground, everything else on the pale one.
  function cellBg(d, on) { return d.water === true ? (on ? '#bfe6fb' : 'rgba(126,200,242,0.55)') : (on ? '#fff' : 'rgba(255,255,255,0.55)'); }
  function cell(d, size) {
    size = size || THUMB;
    var b = h('button', {
      style: { width: (size + 6) + 'px', height: (size + 6) + 'px', padding: '2px', borderRadius: '9px', border: '2px solid transparent', background: cellBg(d, false), cursor: 'pointer', flex: 'none' },
      on: { click: function () { select(d.id); } },
    }, thumb(d, size));
    b.setAttribute('data-piece', d.id);
    W.tip(b, function () { return G.t(d.nameKey) + '  ' + G.fmt.money(d.cost) + (d.water === true ? '  ·  ' + G.t('scenery.inWater') : ''); });
    UI.bind(function () {
      var on = ui.id === d.id && !ui.remove && armed(), av = SC.available(d.id);
      if (b._on !== on) { b._on = on; b.style.borderColor = on ? '#17a398' : 'transparent'; b.style.background = cellBg(d, on); }
      if (b._av !== av) { b._av = av; b.style.display = av ? '' : 'none'; }
    });
    return b;
  }
  function gridOf(defs) {
    var g = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px' } });
    defs.forEach(function (d) { g.appendChild(cell(d)); });
    return g;
  }
  // The pieces placed last, whatever tab they are on: one click takes them up again.
  function recentRow() {
    var row = h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px', minHeight: '46px', marginBottom: '6px', padding: '0 2px', borderBottom: '1px solid rgba(0,0,0,0.08)' } });
    row.setAttribute('data-recent', '1');
    var shown = null;
    UI.bind(function () {
      var key = ui.recent.join(',');
      if (key === shown) return;
      shown = key;
      row.textContent = '';
      row.appendChild(h('span.w-label.soft', { text: G.t(ui.recent.length ? 'scenery.recent' : 'scenery.recent.none'), style: { marginRight: '4px', flex: ui.recent.length ? 'none' : '1' } }));
      ui.recent.forEach(function (id) { var d = G.content.get('scenery', id); if (d) row.appendChild(cell(d, 34)); });
    });
    return row;
  }
  function setsWithPieces() { return SC.SETS.filter(function (set) { return SC.list('theme').some(function (d) { return d.set === set && SC.available(d.id); }); }); }
  // One themed set at a time: a button per set with its landmark on it.
  function setBar() {
    var bar = h('div', { style: { display: 'flex', gap: '4px', marginBottom: '4px' } });
    SC.SETS.forEach(function (set) {
      var defs = SC.list('theme').filter(function (d) { return d.set === set; });
      var mark = defs.filter(function (d) { return d.place === 'big'; }).sort(function (a, b) { return b.cost - a.cost; })[0] || defs[0];
      var b = h('button', {
        style: { flex: '1', height: '44px', padding: '1px', borderRadius: '9px', border: '2px solid transparent', background: 'rgba(255,255,255,0.55)', cursor: 'pointer' },
        on: { click: function () { ui.set = set; UI.invalidate(); } },
      }, thumb(mark, 36));
      b.setAttribute('data-set', set);
      W.tip(b, function () {
        var n = defs.filter(function (d) { return SC.available(d.id); }).length;
        return G.t('scenery.set.' + set) + '  ·  ' + G.t('scenery.set.count', { n: n, of: defs.length });
      });
      UI.bind(function () {
        var any = defs.some(function (d) { return SC.available(d.id); }), on = curSet() === set;
        var key = (any ? 1 : 0) + (on ? 2 : 0);
        if (b._k === key) return;
        b._k = key;
        b.style.opacity = any ? '1' : '0.35';
        b.style.borderColor = on ? '#17a398' : 'transparent';
        b.style.background = on ? '#fff' : 'rgba(255,255,255,0.55)';
      });
      bar.appendChild(b);
    });
    return bar;
  }
  // The set shown: the one chosen, or the first that has a piece to build.
  function curSet() {
    var have = setsWithPieces();
    return ui.set && (have.indexOf(ui.set) >= 0 || !have.length) ? ui.set : have[0] || SC.SETS[0];
  }
  // How guests feel about the scenery where the pointer is (the square of 5 x 5 tiles they look at).
  function valueLine() {
    var p = G.input.pointer();
    if (!p || !p.onMap) return '–';
    return G.t('scenery.value.' + SC.feelAt(p.x, p.y), { n: Math.round(SC.scoreAt(p.x, p.y, SC.FEEL.radius)) });
  }
  function footer(body) {
    var d = function () { return selDef() || {}; };
    body.appendChild(W.row(
      W.label(function () { return ui.remove ? G.t('scenery.removing') : G.t(d().nameKey || 'scenery.name'); }), W.spacer(),
      W.label(function () { return ui.remove ? '' : G.fmt.money(d().cost || 0); })));
    var sw = W.swatches({ get: function () { return selCol(d()) || null; }, set: function (c) { ui.cols[ui.id] = c; refresh(G.input.pointer()); } });
    UI.bind(function () { var on = !!d().col && !ui.remove; if (sw._on !== on) { sw._on = on; sw.style.display = on ? '' : 'none'; } });
    body.appendChild(sw);
    body.appendChild(W.row(
      W.iconButton({ icon: 'rotCW', tip: 'scenery.rotate', onClick: function () { ui.dir = (ui.dir + 1) & 3; refresh(G.input.pointer()); } }),
      W.label(function () { return G.t('scenery.dir.' + ui.dir); }), W.spacer(),
      W.iconButton({
        icon: 'trash', tip: 'scenery.removeTip', active: function () { return ui.remove && armed(); },
        onClick: function () { ui.remove = !ui.remove; arm(); },
      })));
    var kv = W.kv('scenery.value', valueLine);
    W.tip(kv, 'scenery.value.tip');
    body.appendChild(kv);
    body.appendChild(W.label(function () {
      return G.t(ui.remove ? 'scenery.hint.remove' : d().water === true ? 'scenery.hint.water' : d().place === 'wall' ? 'scenery.hint.wall' : 'scenery.hint');
    }, 'w-note'));
  }
  var TAB_ICON = { tree: 'tree', plant: 'flower', ornament: 'trophy', water: 'water', wall: 'fence', theme: 'star', landmark: 'landmark' };
  G.icons.register('landmark', '<path d="M12 2.5l2.2 3.5h-4.4zM10.2 6h3.6l1.4 13H8.8zM6 19h12v2.5H6zM9.6 11h4.8M9.2 15h5.6"/>');
  var winDef = {
    id: 'scenery', title: 'scenery.win.title', icon: 'tree', w: 328,
    tabs: SC.CATS.map(function (cat) {
      return {
        id: cat, icon: TAB_ICON[cat], title: 'scenery.cat.' + cat,
        build: function (body) {
          body.appendChild(recentRow());
          var box = h('div', { style: { height: cat === 'theme' ? '170px' : '226px', overflowY: 'auto', marginBottom: '6px' } });
          if (cat === 'theme') {
            body.appendChild(setBar());
            body.appendChild(W.label(function () { return G.t('scenery.set.' + curSet()); }, 'w-group-title'));
            SC.SETS.forEach(function (set) {
              var g = gridOf(SC.list(cat).filter(function (d) { return d.set === set; }));
              UI.bind(function () { var on = curSet() === set; if (g._on !== on) { g._on = on; g.style.display = on ? 'flex' : 'none'; } });
              box.appendChild(g);
            });
            var none = h('div.w-note', { text: G.t('scenery.noneYet'), style: { padding: '22px 10px', textAlign: 'center' } });
            UI.bind(function () {
              var any = SC.list(cat).some(function (d) { return d.set === curSet() && SC.available(d.id); });
              if (none._on !== any) { none._on = any; none.style.display = any ? 'none' : ''; }
            });
            box.appendChild(none);
          } else box.appendChild(gridOf(SC.list(cat)));
          if (cat === 'landmark') {
            box.appendChild(h('div.w-note.scn-landmark-note', null, UI.bindText(h('span'), function () {
              return G.t('scenery.landmark.note', { n: SC.totals().landmarks, of: SC.list('landmark').length, score: Math.round(SC.parkScore() * 100) });
            })));
          }
          body.appendChild(box);
          footer(body);
        },
      };
    }),
  };
  /**
   * Open the scenery window and arm the placement tool with the piece it
   * shows. tab: a category of SC.CATS (default: the category of that piece).
   */
  function openWindow(tab) {
    pickAvailable();
    ui.remove = false;
    var d = selDef(), w = UI.openWindow(winDef);
    if (d && d.set) ui.set = d.set;
    w.setTab(tab || (d && d.cat) || SC.CATS[0]);
    arm();
    return w;
  }
  function toggleWindow() { if (UI.getWindow('scenery')) UI.closeWindow('scenery'); else openWindow(); }

  // ----------------------------------------------------------- inspect window
  // A click on a standing piece (no tool active): its name and value, a
  // picture, repaint, turn, build more of it, remove with the refund.
  var insp = null;              // {x, y, el}
  function inspTarget() { return insp && M.elementsAt(insp.x, insp.y).indexOf(insp.el) >= 0 ? insp : null; }
  function inspArgs(extra) {
    var a = { x: insp.x, y: insp.y, el: insp.el };
    if (extra) for (var k in extra) a[k] = extra[k];
    return a;
  }
  function turnable(el, d) {
    if (el.t !== 'scenery') return true;                 // edge pieces move round the tile, big pieces turn
    return !(ART[d.id] || FALLBACK).sym;          // (a rule of the tool, so the flat skin's art decides in every skin)
  }
  // A piece that needs water and stands on a bed without any (the pond was drained).
  function standsDry(t, d) {
    if (d.water !== true || t.el.t !== 'scenery' || !M.inBounds(t.x, t.y)) return false;
    var q = t.el.q, fx = q === undefined ? t.x + 0.5 : t.x + QX[q], fy = q === undefined ? t.y + 0.5 : t.y + QY[q];
    return !(M.water[t.y * M.W + t.x] > M.surfaceZ(fx, fy));
  }
  var inspDef = {
    id: 'scenery.inspect', icon: 'tree', w: 252,
    title: function () { var t = inspTarget(), d = t && defOf(t.el); return d ? G.t(d.nameKey) : G.t('scenery.name'); },
    build: function (body) {
      var t = inspTarget(), d = t && defOf(t.el);
      if (!d) return;
      var el = t.el, cv = X.makeCanvas(1, 1), drawn = '';
      UI.bind(function () {
        var rot = el.t === 'scenery.wall' ? 2 : (R.main.rot - (el.dir | 0)) & 3, st = el.w === undefined ? 0 : el.w >= SC.THIRSTY ? 0 : el.w >= SC.WILTED ? 1 : 2;
        if (standsDry(t, d)) st = 1;        // as the map draws it (drawPiece): its dry form on the bed of a drained pond
        var key = rot + '|' + (el.col || '') + '|' + st;
        if (key !== drawn) { drawn = key; drawThumb(cv, 72, d, el.col, rot, st); }
      });
      body.appendChild(W.row(cv, W.col(
        W.label(function () { return G.t('scenery.cat.' + d.cat); }, 'soft'),
        W.label(function () { return el.n ? G.t('scenery.insp.wild') : G.t('scenery.insp.value', { amount: G.fmt.money(d.cost) }); }),
        el.w === undefined ? null : W.label(function () { return G.t('scenery.insp.garden.' + (el.w >= SC.THIRSTY ? 0 : el.w >= SC.WILTED ? 1 : 2)); }),
        d.water !== true ? null : W.label(function () { return standsDry(t, d) ? G.t('scenery.insp.dry') : ''; }, 'scn-insp-dry'))));
      if (d.col) {
        body.appendChild(W.group('scenery.insp.colour', W.swatches({
          get: function () { return el.col || d.col; },
          set: function (c) { if (inspTarget()) UI.toastResult(SC.recolour(inspArgs({ col: c }))); },
        })));
      }
      var row = W.row();
      if (turnable(el, d)) {
        row.appendChild(W.button({
          label: 'scenery.insp.turn', icon: 'rotCW', small: true, tip: el.t === 'scenery.wall' ? 'scenery.insp.turnWall' : undefined,
          onClick: function () { if (inspTarget()) UI.toastResult(SC.rotate(inspArgs())); },
        }));
      }
      row.appendChild(W.button({
        label: 'scenery.insp.more', icon: 'plus', small: true, tip: 'scenery.insp.moreTip',
        disabled: function () { return !SC.available(d.id); },
        onClick: function () {
          ui.dir = el.dir | 0;
          if (el.col) ui.cols[d.id] = el.col;
          UI.closeWindow('scenery.inspect');
          select(d.id);
        },
      }));
      body.appendChild(row);
      body.appendChild(W.button({
        icon: 'trash', danger: true,
        label: function () {
          var r = inspTarget() ? SC.remove(inspArgs(), { test: true }) : null;
          return r && r.ok && r.cost < 0 ? G.t('scenery.insp.remove', { amount: G.fmt.money(-r.cost) }) : G.t('scenery.insp.removeFree');
        },
        onClick: function () {
          if (!inspTarget()) return;
          var r = UI.toastResult(SC.remove(inspArgs()));
          if (r.ok) UI.closeWindow('scenery.inspect');
        },
      }));
    },
    update: function (win) { if (!inspTarget()) win.close(); },
    onClose: function () { insp = null; R.removeOverlay('scenery.inspect'); },
  };
  function drawInspected(view, ctx) {
    var t = view.main ? inspTarget() : null;
    if (!t) return;
    var el = t.el, line = '#ffffff', fill = 'rgba(255,255,255,0.16)';
    if (el.t === 'scenery.big') view.markRect(ctx, t.x - el.ox, t.y - el.oy, t.x - el.ox + el.fw - 1, t.y - el.oy + el.fh - 1, fill, line, 1.5);
    else if (el.t === 'scenery.wall') view.markEdge(ctx, t.x, t.y, el.e, line, 3);
    else view.markTile(ctx, t.x, t.y, fill, line, 1.5);
  }
  /** Open the inspect window of a standing piece: element `el` in tile (x, y). */
  function inspect(x, y, el) {
    if (!el || !SC.isScenery(el) || M.elementsAt(x, y).indexOf(el) < 0) return null;
    insp = { x: x, y: y, el: el };
    R.addOverlay('scenery.inspect', drawInspected, 40);
    var w = UI.getWindow('scenery.inspect');
    if (w) { w.rebuild(); w.focus(); return w; }
    return UI.openWindow(inspDef);
  }
  var onPick = { click: function (target) { inspect(target.x, target.y, target.el); } };
  G.pick.register('scenery', onPick);
  G.pick.register('scenery.wall', onPick);
  G.pick.register('scenery.big', onPick);

  SC.ui = { state: ui, open: openWindow, select: select, inspect: inspect, tool: tool, spec: spec, art: ART };
  // The pen helpers the art above is drawn with, for art registered in other files
  // (37-scenery-more.ui.js): SC.ui.art[id] = {r, hz, sym, vars, draw(p, o, c)}.
  SC.ui.kit = {
    depth: depth, faces: faces, sorted: sorted, blob: blob, dot: dot, slab: slab, wallDisc: wallDisc, tint: tint,
    zfOf: zfOf, nearFace: nearFace, posts: posts, gateway: gateway, hedgeBox: hedgeBox, rnd: rnd, arc: arc, star: star,
    ripple: ripple, SIZE3: SIZE3,
    col: { LEAF: LEAF, LEAF_D: LEAF_D, TRUNK: TRUNK, STONE: STONE, STONE_D: STONE_D, BRASS: BRASS, COPPER: COPPER, IRON: IRON,
      SOIL: SOIL, WATER: WATER, CREAM: CREAM, WOOD: WOOD, WOOD_D: WOOD_D },
  };

  G.icons.register('flower', '<circle cx="12" cy="8" r="2.2"/><circle cx="8" cy="10.5" r="2.2"/><circle cx="16" cy="10.5" r="2.2"/><circle cx="9.6" cy="5.6" r="2.2"/><circle cx="14.4" cy="5.6" r="2.2"/><path d="M12 11v10"/><path d="M12 17c-3 0-5-1.5-5-4"/>');
  UI.toolbar.add({
    id: 'scenery', group: 'build', order: 30, icon: 'tree', tip: 'scenery.win.title', key: 'c',
    onClick: toggleWindow,
    active: function () { return !!UI.getWindow('scenery') || armed(); },
  });
  G.keys.register({ id: 'scenery', key: 'c', group: 'build', label: 'scenery.win.title', fn: toggleWindow });
  // a key the tool handles itself (onKey above), for the shortcut list
  G.keys.note({ id: 'scenery.remove', keys: ['Delete'], label: 'scenery.key.remove', tool: 'scenery.name' });

  G.i18n.add({
    en: {
      'scenery.key.remove': 'switch between placing and removing (Backspace too)',
      'scenery.win.title': 'Scenery', 'scenery.rotate': 'Rotate (R)', 'scenery.removeTip': 'Remove scenery (Delete)',
      'scenery.removing': 'Removing scenery',
      'scenery.dir.0': 'Facing north', 'scenery.dir.1': 'Facing east', 'scenery.dir.2': 'Facing south', 'scenery.dir.3': 'Facing west',
      'scenery.hint': 'Click to place, drag to plant rows or run fences along an edge. Small pieces go in the quarter of the tile you point at. A right-click on a piece removes it. Escape puts the tool away.',
      'scenery.hint.remove': 'Click a piece to remove it, drag to clear a row. Part of the price comes back. Delete switches back to placing.',
      'scenery.hint.wall': 'Click an edge of a tile to build there, drag to run a row along it. Hedge arches and gateways stand over a path like any fence: guests walk through. A right-click on a piece removes it.',
      'scenery.hint.water': 'This piece stands in water: click a tile of a lake or a pond. It rises and falls with the water. A right-click on a piece removes it.',
      'scenery.inWater': 'stands in water',
      'scenery.recent': 'Recent', 'scenery.recent.none': 'The pieces you place last will wait here.',
      'scenery.set.count': '{n} of {of} developed',
      'scenery.value': 'Scenery here', 'scenery.value.0': '{n}', 'scenery.value.1': '{n} · guests like it', 'scenery.value.2': '{n} · guests love it',
      'scenery.value.tip': 'What guests feel where the pointer is: the scenery within two tiles. Open water and its shore count too. From 12 they cheer up, from 40 they say so. Rides nearby gain excitement.',
      'scenery.noneYet': 'Nothing of this set is developed yet. Fund scenery research.',
      'scenery.insp.value': 'Cost {amount}', 'scenery.insp.wild': 'Wild growth',
      'scenery.insp.dry': 'On a dry bed: it wants water',
      'scenery.insp.garden.0': 'Well watered', 'scenery.insp.garden.1': 'Thirsty', 'scenery.insp.garden.2': 'Wilted',
      'scenery.insp.colour': 'Colour',
      'scenery.insp.turn': 'Turn', 'scenery.insp.turnWall': 'Move to the next free edge of the tile',
      'scenery.insp.more': 'Build more', 'scenery.insp.moreTip': 'Take up the scenery tool with this piece',
      'scenery.insp.remove': 'Remove (refund {amount})', 'scenery.insp.removeFree': 'Remove',
    },
    zh: {
      'scenery.key.remove': '在放置与移除之间切换（Backspace 也可以）',
      'scenery.win.title': '景观布置', 'scenery.rotate': '旋转 (R)', 'scenery.removeTip': '移除景观 (Delete)',
      'scenery.removing': '正在移除景观',
      'scenery.dir.0': '朝北', 'scenery.dir.1': '朝东', 'scenery.dir.2': '朝南', 'scenery.dir.3': '朝西',
      'scenery.hint': '点击放置，拖动可成排种植或沿格边连续修建围栏。小件会放在指针所在的四分之一格内。在景观上单击右键可移除它。按 Esc 收起工具。',
      'scenery.hint.remove': '点击移除一件景观，拖动可成排清除，并返还部分费用。按 Delete 回到放置模式。',
      'scenery.hint.wall': '点击格子的一条边在那里修建，拖动可沿边连续修建。树篱拱门和门洞可以像围栏一样跨在步道上，游客会从中间穿过。在景观上单击右键可移除它。',
      'scenery.hint.water': '这件景观要立在水里：请点击湖面或池塘的一格。它会随水位一起升降。在景观上单击右键可移除它。',
      'scenery.inWater': '立在水里',
      'scenery.recent': '最近使用', 'scenery.recent.none': '最近放置的景观会出现在这里。',
      'scenery.set.count': '已研发 {n} / {of} 件',
      'scenery.value': '此处景观', 'scenery.value.0': '{n}', 'scenery.value.1': '{n} · 游客喜欢', 'scenery.value.2': '{n} · 游客非常喜欢',
      'scenery.value.tip': '游客在指针所在位置的感受：周围两格内的景观。开阔的水面和水岸也算在内。达到 12 时游客心情变好，达到 40 时还会夸上一句。附近的设施兴奋度也会提高。',
      'scenery.noneYet': '这个套装还没有研发出任何景观。请为景观研发拨款。',
      'scenery.insp.value': '造价 {amount}', 'scenery.insp.wild': '野生植被',
      'scenery.insp.dry': '立在干涸的池底：它需要水',
      'scenery.insp.garden.0': '水分充足', 'scenery.insp.garden.1': '缺水', 'scenery.insp.garden.2': '已枯萎',
      'scenery.insp.colour': '颜色',
      'scenery.insp.turn': '旋转', 'scenery.insp.turnWall': '移到这一格的下一条空边',
      'scenery.insp.more': '再建一些', 'scenery.insp.moreTip': '用这件景观启用景观工具',
      'scenery.insp.remove': '移除（返还 {amount}）', 'scenery.insp.removeFree': '移除',
    },
  });
})();
