// The true-3D spike (fusion plan stage 4, track K-3D-SPIKE, PLAN 4.5). A
// hand-written WebGL2 view over the unchanged sim, to learn what a Stage 6
// "3D viewer" costs: the coordinate frame, switching, picking, performance
// and screenshots under Playwright. Dev only: build.mjs lists 78-view3d in
// DEV_ONLY, so a release build never carries this file, and even in a dev
// build nothing shows until the hidden preference 'dev.view3d' is true
// (G.prefs.set('dev.view3d', true), or G.view3d.on() from the console).
//
// What it draws: the terrain as chunks of 16 x 16 tiles (two triangles per
// tile on the same diagonal as M.splitDiag, cliff faces where neighbouring
// edges differ, a skirt along the map edge), water planes, every element as
// a coloured box over its tile ([z, top) in zu, coloured by its view
// category), and every entity the existing entity providers report (guests,
// staff, train cars) as a small box. No art: the pen meshes are Stage 6.
//
// Frame: GL x = map x (tiles, east), GL y = height in tiles (zu / 5, since a
// tile is 4 m and 1 zu is 0.8 m), GL z = map y (tiles, south). That is a
// right-handed frame, so the usual lookAt / perspective maths apply as is.
//
// How it sits next to the iso view: a <canvas> of its own over #game, under
// #ui (windows and the toolbar stay usable). While it is up the main iso
// view is taken out of G.render.views, so the renderer does not paint a
// page nobody sees; leaving puts it back and centres it on the 3D target.
// It reads the sim, the map arrays and the skins' colour tables only, and
// writes nothing but its own canvas.
//
// Controls (on the 3D canvas): drag to pan, right-drag or Shift-drag to
// orbit, wheel to zoom, a click without a drag picks and fires the G.pick
// handler (ride, guest, staff windows), Q / E turn by 90 degrees, O toggles
// the orthographic "iso preset", W A S D or the arrows pan, Escape leaves.
(function () {
  'use strict';
  var R = G.render, M = G.map;
  var V3 = G.view3d = {};
  var ZU = 5;            // zu per tile edge: GL height = z / ZU
  var CH = 16;           // chunk size in tiles
  var ISO_PX = 32 * Math.SQRT2;   // CSS px per tile along a map axis in the iso view at zoom 1

  G.prefs.define('dev.view3d', false, function (v) { return typeof v === 'boolean'; });

  // ------------------------------------------------------------------- maths
  // Column-major 4 x 4 matrices in Float32Arrays, as WebGL takes them.
  var mat = V3.mat = {
    mul: function (a, b, o) {
      o = o || new Float32Array(16);
      for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    perspective: function (fovy, aspect, n, f) {
      var t = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
      o[0] = t / aspect; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
      return o;
    },
    ortho: function (l, r, b, t, n, f) {
      var o = new Float32Array(16);
      o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
      return o;
    },
    lookAt: function (e, c, up) {
      var zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz) || 1;
      zx /= l; zy /= l; zz /= l;
      var xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx, o = new Float32Array(16);
      o[0] = xx; o[4] = xy; o[8] = xz; o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
      o[1] = yx; o[5] = yy; o[9] = yz; o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
      o[2] = zx; o[6] = zy; o[10] = zz; o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
      o[15] = 1;
      return o;
    },
    invert: function (m) {
      var a = m, o = new Float32Array(16);
      var b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4];
      var b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
      var b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12];
      var b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
      var det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return null;
      det = 1 / det;
      o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * det; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * det;
      o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * det; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * det;
      o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * det; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * det;
      o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * det; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * det;
      o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * det; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * det;
      o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * det; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * det;
      o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * det; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * det;
      o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * det; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * det;
      return o;
    },
    /** m * (x, y, z, 1) -> [x, y, z, w] */
    apply: function (m, x, y, z) {
      return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
    },
  };

  // ------------------------------------------------------------------ camera
  // Orbit camera around a target on the map: yaw in the map plane (the angle
  // of the eye's offset from the target, x east / y south: PI / 4 puts the
  // eye to the south-east, which is the iso view at rot 0), pitch above the
  // horizon, dist in tiles. ortho: the iso preset, scale in CSS px per tile.
  /** The camera the iso view at rotation rot implies: yaw of the eye. */
  V3.yawOfRot = function (rot) { return Math.PI / 4 + (rot & 3) * Math.PI / 2; };
  V3.FOV = 40 * Math.PI / 180;
  V3.ISO_PITCH = Math.PI / 6;     // 30 degrees: the ground squashes to 1/2, B's 64 x 32 diamond
  V3.makeCamera = function (o) {
    o = o || {};
    return { x: o.x || 0, y: o.y || 0, z: o.z || 0, yaw: o.yaw !== undefined ? o.yaw : V3.yawOfRot(0),
      pitch: o.pitch !== undefined ? o.pitch : 0.62, dist: o.dist || 30, ortho: !!o.ortho, scale: o.scale || ISO_PX };
  };
  /** Eye position in GL space. */
  V3.eyeOf = function (cam) {
    var d = cam.ortho ? 400 : cam.dist, cp = Math.cos(cam.pitch);
    return [cam.x + d * cp * Math.cos(cam.yaw), cam.z / ZU + d * Math.sin(cam.pitch), cam.y + d * cp * Math.sin(cam.yaw)];
  };
  /** View-projection matrix for a canvas of w x h CSS px. */
  V3.viewProj = function (cam, w, h) {
    var eye = V3.eyeOf(cam), tgt = [cam.x, cam.z / ZU, cam.y], p;
    var view = mat.lookAt(eye, tgt, [0, 1, 0]);
    if (cam.ortho) {
      var hw = w / 2 / cam.scale, hh = h / 2 / cam.scale;
      p = mat.ortho(-hw, hw, -hh, hh, 1, 900);
    } else {
      p = mat.perspective(V3.FOV, w / Math.max(1, h), Math.max(0.05, cam.dist * 0.02), cam.dist + 400);
    }
    return mat.mul(p, view);
  };
  /** Map position (tiles, zu) -> CSS px on a w x h canvas; null behind the camera. */
  V3.project = function (vp, w, h, x, y, z) {
    var q = mat.apply(vp, x, z / ZU, y);
    if (q[3] <= 0) return null;
    return { x: (q[0] / q[3] * 0.5 + 0.5) * w, y: (0.5 - q[1] / q[3] * 0.5) * h, depth: q[2] / q[3] };
  };
  /** Ray through CSS px (px, py): {o: [x, y, z], d: [x, y, z]} in GL space, d normalised. */
  V3.ray = function (inv, w, h, px, py) {
    var nx = px / w * 2 - 1, ny = 1 - py / h * 2;
    var a = mat.apply(inv, nx, ny, -1), b = mat.apply(inv, nx, ny, 1);
    var o = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], e = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
    var d = [e[0] - o[0], e[1] - o[1], e[2] - o[2]], l = Math.hypot(d[0], d[1], d[2]) || 1;
    return { o: o, d: [d[0] / l, d[1] / l, d[2] / l] };
  };
  /** Perspective distance at which the target shows at the iso zoom's scale on a canvas h px tall. */
  V3.distForZoom = function (zoom, h) { return h / 2 / (Math.tan(V3.FOV / 2) * ISO_PX * zoom); };

  // ----------------------------------------------------------------- colours
  function rgb(hex, out, o) {
    var s = String(hex || '#ff00ff'), n;
    if (s[0] === '#') {
      if (s.length === 4) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      n = parseInt(s.slice(1, 7), 16);
    } else {
      var m = /rgba?\(([^)]+)\)/.exec(s), p = m ? m[1].split(',') : [255, 0, 255];
      n = ((+p[0] & 255) << 16) | ((+p[1] & 255) << 8) | (+p[2] & 255);
    }
    out[o] = (n >> 16 & 255) / 255; out[o + 1] = (n >> 8 & 255) / 255; out[o + 2] = (n & 255) / 255;
  }
  V3.rgb = function (hex) { var a = [0, 0, 0]; rgb(hex, a, 0); return a; };
  // Element boxes by view category (and track apart from the other ride parts)
  V3.CAT_COL = { path: '#bdb6a6', ride: '#d8534a', track: '#4f7fd9', shop: '#f0a23a', scenery: '#3f9b4a', misc: '#8a6fc4', support: '#8c8c96' };
  V3.ENT_COL = { guest: '#e86fa3', staff: '#2d6cdf', car: '#f2d23a', misc: '#ffffff' };
  function skinTable(table, id) { try { return G.skins ? G.skins.resolve(table, id) : null; } catch (e) { return null; } }
  function surfCol(id) { var s = skinTable('terrain.surfaces', id) || skinTable('terrain.surfaces', 0); return s && s.color || '#5aa83c'; }
  function edgeCol(id) { var s = skinTable('terrain.edges', id) || skinTable('terrain.edges', 0); return s && s.color || '#8a6a4a'; }
  function waterCol() { var c = skinTable('terrain.water', 'cols'); return c && c[0] || (G.gfx && G.gfx.PAL && G.gfx.PAL.water) || '#3d8fd6'; }
  V3.sky = function () { var b = skinTable('terrain', 'background') || R.background || {}; return { top: b.top || '#a9d8ef', bottom: b.bottom || '#d9efe6' }; };

  // ------------------------------------------------------------ mesh building
  // A vertex is 9 floats: position (3), normal (3), colour (3). Triangles are
  // not indexed, so every face has its own normal (flat shading, B's look).
  function Buf(n) { this.a = new Float32Array(n || 4096); this.n = 0; }
  Buf.prototype.room = function (k) {
    if (this.n + k <= this.a.length) return;
    var b = new Float32Array(Math.max(this.a.length * 2, this.n + k)); b.set(this.a.subarray(0, this.n)); this.a = b;
  };
  var col3 = [0, 0, 0];
  /** One triangle (GL space), its face normal, colour col3. */
  Buf.prototype.tri = function (ax, ay, az, bx, by, bz, cx, cy, cz, c) {
    var ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    this.room(27);
    var a = this.a, n = this.n;
    a[n++] = ax; a[n++] = ay; a[n++] = az; a[n++] = nx; a[n++] = ny; a[n++] = nz; a[n++] = c[0]; a[n++] = c[1]; a[n++] = c[2];
    a[n++] = bx; a[n++] = by; a[n++] = bz; a[n++] = nx; a[n++] = ny; a[n++] = nz; a[n++] = c[0]; a[n++] = c[1]; a[n++] = c[2];
    a[n++] = cx; a[n++] = cy; a[n++] = cz; a[n++] = nx; a[n++] = ny; a[n++] = nz; a[n++] = c[0]; a[n++] = c[1]; a[n++] = c[2];
    this.n = n;
  };
  Buf.prototype.quad = function (p0, p1, p2, p3, c) {
    this.tri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], c);
    this.tri(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], c);
  };
  V3.FLOATS = 9;
  // corner c of tile (x, y): map offsets
  var CX = [0, 1, 1, 0], CY = [0, 0, 1, 1];
  /**
   * Terrain and water meshes of the chunk (cx, cy): {terrain: Float32Array,
   * water: Float32Array, tris}. Pure (reads the map only), so tests run it
   * without a GPU. Top faces wind counter-clockwise seen from above, so the
   * face normal of flat land is +y.
   */
  V3.buildChunk = function (cx, cy) {
    var t = new Buf(CH * CH * 54 + 512), w = new Buf(256), z = [0, 0, 0, 0], nz = [0, 0, 0, 0];
    var x0 = cx * CH, y0 = cy * CH, x1 = Math.min(M.W, x0 + CH), y1 = Math.min(M.H, y0 + CH);
    var wc = [0, 0, 0], cA = [0, 0, 0], cB = [0, 0, 0], ce = [0, 0, 0], cS = [0, 0, 0];
    rgb(waterCol(), wc, 0);
    rgb(skinTable('terrain', 'skirt') || edgeCol(0), cS, 0);   // the cut along the map edge: one colour, as in iso
    for (var y = y0; y < y1; y++) for (var x = x0; x < x1; x++) {
      var i = y * M.W + x;
      M.cornersInto(i, z);
      rgb(surfCol(M.surf[i]), cA, 0);
      // a faint checker so the tile grid reads, as the iso view's tile seams do
      var f = (x + y) & 1 ? 0.96 : 1;
      cA[0] *= f; cA[1] *= f; cA[2] *= f;
      var h0 = z[0] / ZU, h1 = z[1] / ZU, h2 = z[2] / ZU, h3 = z[3] / ZU;
      // GL points of the corners: [x, h, y]
      var p0 = [x, h0, y], p1 = [x + 1, h1, y], p2 = [x + 1, h2, y + 1], p3 = [x, h3, y + 1];
      // M.splitDiag: 0 splits along corners 0-2, 1 along corners 1-3 (as the iso view and surfaceZ do)
      if (M.splitDiag(z[0], z[1], z[2], z[3]) === 0) {
        t.tri(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p1[0], p1[1], p1[2], cA);
        t.tri(p0[0], p0[1], p0[2], p3[0], p3[1], p3[2], p2[0], p2[1], p2[2], cA);
      } else {
        t.tri(p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], p3[0], p3[1], p3[2], cA);
        t.tri(p1[0], p1[1], p1[2], p3[0], p3[1], p3[2], p2[0], p2[1], p2[2], cA);
      }
      // cliff faces: on each edge where this tile stands above its neighbour (or the map edge)
      rgb(edgeCol(M.edge[i]), cB, 0);
      for (var d = 0; d < 4; d++) {
        var a = d, b = (d + 1) & 3, nx = x + G.DX[d], ny = y + G.DY[d], na, nb, rim = nx < 0 || ny < 0 || nx >= M.W || ny >= M.H;
        if (rim) { na = 0; nb = 0; } else {
          // the neighbour's corners on the shared edge: c ^ 3 across N / S, c ^ 1 across E / W
          M.cornersInto(ny * M.W + nx, nz);
          var s = d & 1 ? 1 : 3;
          na = nz[a ^ s]; nb = nz[b ^ s];
        }
        if (z[a] <= na && z[b] <= nb) continue;
        var ba = Math.min(na, z[a]) / ZU, bb = Math.min(nb, z[b]) / ZU, sh = d === 1 || d === 2 ? 0.8 : 0.92;
        var cf = rim ? cS : cB;
        ce[0] = cf[0] * sh; ce[1] = cf[1] * sh; ce[2] = cf[2] * sh;
        var ta = z[a] / ZU, tb = z[b] / ZU, ax = x + CX[a], ay = y + CY[a], bx = x + CX[b], by = y + CY[b];
        // wound so the face normal points out, towards the neighbour (corners a -> b run clockwise from above)
        t.quad([bx, tb, by], [bx, bb, by], [ax, ba, ay], [ax, ta, ay], ce);
      }
      // water: a plane at the water level over the whole tile
      var wl = M.water[i];
      if (wl > M.base[i]) {
        var wy = wl / ZU;
        w.quad([x, wy, y], [x, wy, y + 1], [x + 1, wy, y + 1], [x + 1, wy, y], wc);
      }
    }
    return { terrain: t.a.subarray(0, t.n), water: w.a.subarray(0, w.n), tris: (t.n + w.n) / 27 };
  };

  // Element boxes: one instance per element above the ground, 9 floats each:
  // min corner (3, GL), size (3), colour (3). pick[] keeps what each one is.
  V3.INST = 9;
  function catOf(el) {
    if (/^track/.test(el.t)) return 'track';
    var def = M.elementType(el.t);
    return def && def.category || 'misc';
  }
  V3.catOf = catOf;
  /** Element box instances of the whole map: {data: Float32Array, n, pick: [{el, x, y}]}. */
  V3.buildElements = function () {
    var out = new Float32Array(4096 * 9), n = 0, pick = [], cols = {}, c = [0, 0, 0];
    for (var k in V3.CAT_COL) { cols[k] = [0, 0, 0]; rgb(V3.CAT_COL[k], cols[k], 0); }
    for (var y = 0; y < M.H; y++) for (var x = 0; x < M.W; x++) {
      var i = y * M.W + x, els = M.els[i];
      if (!els) continue;
      var top = M.base[i];
      for (var j = 0; j < els.length; j++) {
        var el = els[j];
        if (el.top <= top) continue;   // a tunnel: under the ground
        var cat = catOf(el), inset = cat === 'path' ? 0.02 : cat === 'scenery' ? 0.18 : cat === 'track' ? 0.12 : 0.06;
        var z0 = el.z / ZU, z1 = Math.max(el.z + 0.25, el.top) / ZU;
        if (cat === 'path') z1 = Math.min(z1, (el.z + 0.6) / ZU);
        // track: a bed at the rail height, not the whole clearance (which holds the cars, drawn as boxes of their own)
        else if (cat === 'track') z1 = Math.min(z1, (el.z + 1.2) / ZU);
        if ((n + 1) * 9 > out.length) { var b = new Float32Array(out.length * 2); b.set(out); out = b; }
        var cc = cols[cat] || cols.misc, o = n * 9;
        // a small per-type tint so neighbouring different things read apart
        var hsh = 0.88 + ((el.t.length * 7 + el.t.charCodeAt(0)) % 5) * 0.03;
        c[0] = Math.min(1, cc[0] * hsh); c[1] = Math.min(1, cc[1] * hsh); c[2] = Math.min(1, cc[2] * hsh);
        out[o] = x + inset; out[o + 1] = z0; out[o + 2] = y + inset;
        out[o + 3] = 1 - inset * 2; out[o + 4] = z1 - z0; out[o + 5] = 1 - inset * 2;
        out[o + 6] = c[0]; out[o + 7] = c[1]; out[o + 8] = c[2];
        pick.push({ el: el, x: x, y: y });
        n++;
      }
    }
    return { data: out.subarray(0, n * 9), n: n, pick: pick };
  };

  // Entities come from the existing entity providers, replayed into a
  // recorder that has the View methods a provider calls (addSprite, addDraw,
  // the sorted variants, sprite, nearer). It records feet positions, kinds
  // and ids; it never makes a sprite. The providers register after this file
  // (the deferred feature UI files), so wrapping the registry here sees all.
  var providers = [];
  var baseRegister = R.registerEntityProvider;
  R.registerEntityProvider = function (id, fn, o) {
    for (var i = 0; i < providers.length; i++) if (providers[i].id === id) { providers.splice(i, 1); break; }
    providers.push({ id: id, fn: fn, category: (o && o.category) || 'misc' });
    return baseRegister.apply(this, arguments);
  };
  V3.providers = function () { return providers.map(function (p) { return p.id; }); };
  var DUMMY = { w: 1, h: 1, ax: 0, ay: 0 };
  // k: providers keep sprite handles in their own tables keyed by view.k
  // (the people cache does), so the recorder must use a scale no real view
  // has (real ones are zoom 0.25..2 times a device ratio of at least 1), or
  // its dummy handles would end up in the iso view's tables. Below 0.4 the
  // people drawer also takes its one-sprite LOD: one record per person.
  var REC_K = 0.0123;
  function Recorder() {
    this.main = false; this.zoom = REC_K; this.k = REC_K; this.dpr = 1; this.rot = 0; this.curAlpha = 1;
    this.w = 1e6; this.h = 1e6; this.cam = { x: 0, y: 0, z: 0 }; this.frame = 0;
    this.vx0 = -1e9; this.vy0 = -1e9; this.vx1 = 1e9; this.vy1 = 1e9;
    this.data = new Float32Array(4096 * 9); this.n = 0; this.pick = []; this.errors = {};
  }
  var RP = Recorder.prototype;
  RP.sprite = function () { return DUMMY; };
  RP.lx = function (x, y) { return (x - y) * 32; };
  RP.ly = function (x, y, z) { return (x + y) * 16 - z * 8; };
  RP.nearer = function (ax, ay, bx, by) { return bx + by > ax + ay ? 1 : 0; };
  RP.blit = function () {};
  RP.put = function (wx, wy, wz, kind, id) {
    if (!(wx === wx && wy === wy)) return;
    var k = kind === 'guest' ? 'guest' : kind === 'staff' ? 'staff' : /car|train|kart|boat|vehicle/.test(kind || '') ? 'car' : 'misc';
    var s = k === 'car' ? 0.42 : 0.16, hgt = k === 'car' ? 1.6 : 2.3, c = V3.ENT_COL[k];
    if ((this.n + 1) * 9 > this.data.length) { var b = new Float32Array(this.data.length * 2); b.set(this.data); this.data = b; }
    var o = this.n * 9, d = this.data;
    d[o] = wx - s / 2; d[o + 1] = (wz || 0) / ZU; d[o + 2] = wy - s / 2;
    d[o + 3] = s; d[o + 4] = hgt / ZU; d[o + 5] = s;
    rgb(c, d, o + 6);
    this.pick[this.n] = kind ? { kind: kind, id: id } : null;
    this.n++;
  };
  RP.addSprite = function (spr, wx, wy, wz, kind, id) { this.put(wx, wy, wz, kind, id); };
  RP.addDraw = function (wx, wy, wz, fn, data, kind, id) { this.put(wx, wy, wz, kind, id); };
  RP.addSpriteSorted = function (spr, wx, wy, wz, sx, sy, sz, kind, id) { this.put(wx, wy, wz, kind, id); };
  RP.addDrawSorted = function (wx, wy, wz, sx, sy, sz, fn, data, kind, id) { this.put(wx, wy, wz, kind, id); };
  RP.markTile = RP.markRect = RP.markFlat = RP.markCorner = RP.markEdge = function () {};
  /** Ask every entity provider where its entities are now. */
  RP.collect = function () {
    this.n = 0; this.pick.length = 0;
    for (var p = 0; p < providers.length; p++) {
      try { providers[p].fn(this); } catch (e) { this.errors[providers[p].id] = String(e && e.message || e); }
    }
    return this;
  };
  V3.Recorder = Recorder;

  // ----------------------------------------------------------------- picking
  /** Ray-box slab test; t of the entry or -1. */
  function slab(o, d, mn, sz) {
    var t0 = -1e9, t1 = 1e9;
    for (var a = 0; a < 3; a++) {
      var lo = mn[a], hi = mn[a] + sz[a];
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) return -1; continue; }
      var u = (lo - o[a]) / d[a], v = (hi - o[a]) / d[a];
      if (u > v) { var s = u; u = v; v = s; }
      if (u > t0) t0 = u;
      if (v < t1) t1 = v;
      if (t0 > t1) return -1;
    }
    return t1 < 0 ? -1 : Math.max(0, t0);
  }
  V3.slab = slab;
  /**
   * Where a GL ray meets the terrain: {t, x, y, z (zu)} or null. Marches in
   * steps of a tenth of a tile through the map's box, then bisects; the same
   * height function the sim uses (M.surfaceZ, which follows M.splitDiag).
   */
  V3.hitTerrain = function (ray, wantWater) {
    var o = ray.o, d = ray.d, tmin = 0, tmax = 2000;
    // clip to the map's box [0, W] x [0, maxZ] x [0, H]
    var box = slab(o, d, [0, -0.01, 0], [M.W, (G.C.MAX_LAND_Z + 6) / ZU + 0.02, M.H]);
    if (box < 0) return null;
    tmin = box;
    var h = function (t) {
      var x = o[0] + d[0] * t, y = o[2] + d[2] * t;
      if (x < 0 || y < 0 || x >= M.W || y >= M.H) return null;
      var tx = Math.floor(x), ty = Math.floor(y), g = M.surfaceZ(x, y);
      if (wantWater) { var wz = M.waterZ(tx, ty); if (wz > g) g = wz; }
      return o[1] + d[1] * t - g / ZU;
    };
    var step = 0.1, prev = tmin, hp = h(prev), started = hp !== null;
    for (var t = tmin + step; t < tmax; t += step) {
      var hv = h(t);
      if (hv === null) { if (started) break; continue; }
      if (!started) { started = true; prev = t; hp = hv; continue; }
      if (hp > 0 && hv <= 0) {
        var a = prev, b = t;
        for (var k = 0; k < 24; k++) { var m = (a + b) / 2, hm = h(m); if (hm !== null && hm > 0) a = m; else b = m; }
        var px = o[0] + d[0] * b, py = o[2] + d[2] * b;
        return { t: b, x: px, y: py, z: (o[1] + d[1] * b) * ZU };
      }
      prev = t; hp = hv;
    }
    return null;
  };
  /** The pointer record of 8.9 from a terrain hit (x, y, wx, wy, fx, fy, z, corner, edge, center, water). */
  V3.tileOfHit = function (hit) {
    if (!hit) return null;
    var x = Math.min(M.W - 1, Math.floor(hit.x)), y = Math.min(M.H - 1, Math.floor(hit.y)), fx = hit.x - x, fy = hit.y - y;
    var corner = fx < 0.5 ? (fy < 0.5 ? 0 : 3) : (fy < 0.5 ? 1 : 2);
    var dn = fy, de = 1 - fx, ds = 1 - fy, dw = fx, m = Math.min(dn, de, ds, dw);
    var edge = m === dn ? 0 : m === de ? 1 : m === ds ? 2 : 3;
    return { x: x, y: y, z: hit.z, wx: hit.x, wy: hit.y, fx: fx, fy: fy, corner: corner, edge: edge,
      center: fx > 0.25 && fx < 0.75 && fy > 0.25 && fy < 0.75, water: M.waterZ(x, y) > 0 };
  };

  // -------------------------------------------------------------------- view
  // The 3D view: the View interface's world methods (worldToScreen,
  // screenToTile, screenToPlane, pick, centerOn) over the camera, so tools
  // and click handlers could talk to it as they talk to the iso view.
  function View3D(w, h) {
    this.cam = V3.makeCamera();
    this.w = w || 800; this.h = h || 600;
    this.vp = null; this.inv = null;
    this.elements = { data: new Float32Array(0), n: 0, pick: [] };
    this.rec = new Recorder();
  }
  var VP = View3D.prototype;
  V3.View3D = View3D;
  VP.update = function () { this.vp = V3.viewProj(this.cam, this.w, this.h); this.inv = mat.invert(this.vp); return this; };
  VP.worldToScreen = function (x, y, z) {
    this.update();
    var p = V3.project(this.vp, this.w, this.h, x, y, z === undefined ? M.surfaceZ(x, y) : z);
    return p ? { x: p.x, y: p.y } : null;
  };
  VP.screenToTile = function (px, py, o) {
    this.update();
    return V3.tileOfHit(V3.hitTerrain(V3.ray(this.inv, this.w, this.h, px, py), !(o && o.water === false)));
  };
  VP.screenToPlane = function (px, py, z) {
    this.update();
    var r = V3.ray(this.inv, this.w, this.h, px, py), py0 = z / ZU;
    if (Math.abs(r.d[1]) < 1e-9) return null;
    var t = (py0 - r.o[1]) / r.d[1];
    if (t < 0) return null;
    var wx = r.o[0] + r.d[0] * t, wy = r.o[2] + r.d[2] * t, x = Math.floor(wx), y = Math.floor(wy);
    return { x: x, y: y, wx: wx, wy: wy, fx: wx - x, fy: wy - y, z: z, inMap: M.inBounds(x, y) };
  };
  VP.centerOn = function (x, y, z) {
    this.cam.x = x; this.cam.y = y; this.cam.z = z === undefined ? M.surfaceZ(x, y) : z;
  };
  /**
   * What is under CSS px (px, py): the nearest entity box or element box in
   * front of the terrain, as view.pick returns it ({type: 'entity', kind,
   * id, tile} | {type: 'element', el, x, y, tile} | {type: 'tile', tile}).
   * o.filter(candidate) as in view.pick: only candidates it accepts count.
   */
  VP.pick = function (px, py, o) {
    this.update();
    var ray = V3.ray(this.inv, this.w, this.h, px, py), hit = V3.hitTerrain(ray, true), tile = V3.tileOfHit(hit);
    var best = hit ? hit.t : 1e9, found = null, mn = [0, 0, 0], sz = [0, 0, 0], filter = o && o.filter;
    var test = function (data, i, cand) {
      var q = i * 9;
      mn[0] = data[q]; mn[1] = data[q + 1]; mn[2] = data[q + 2]; sz[0] = data[q + 3]; sz[1] = data[q + 4]; sz[2] = data[q + 5];
      var t = slab(ray.o, ray.d, mn, sz);
      if (t >= 0 && t < best && (!filter || filter(cand))) { best = t; found = cand; }
    };
    var E = this.elements, r = this.rec, i;
    if (!o || o.elements !== false) for (i = 0; i < E.n; i++) test(E.data, i, { type: 'element', el: E.pick[i].el, x: E.pick[i].x, y: E.pick[i].y, tile: tile });
    if (!o || o.entities !== false) for (i = 0; i < r.n; i++) if (r.pick[i]) test(r.data, i, { type: 'entity', kind: r.pick[i].kind, id: r.pick[i].id, tile: tile });
    return found || (tile ? { type: 'tile', tile: tile } : null);
  };
  /** The camera of the iso view v (centre, rotation, zoom) as a 3D camera. */
  VP.fromIso = function (v, ortho) {
    var c = this.cam;
    c.x = v.cam.x; c.y = v.cam.y; c.z = v.cam.z; c.yaw = V3.yawOfRot(v.rot); c.ortho = !!ortho;
    c.scale = ISO_PX * v.zoom;
    if (ortho) c.pitch = V3.ISO_PITCH;
    c.dist = V3.distForZoom(v.zoom, this.h);
    return this;
  };

  // -------------------------------------------------------------------- WebGL
  var SRC_TERRAIN_VS = '#version 300 es\n' +
    'layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aCol;\n' +
    'uniform mat4 uVP; out vec3 vNor; out vec3 vCol; out vec3 vPos;\n' +
    'void main(){ vNor = aNor; vCol = aCol; vPos = aPos; gl_Position = uVP * vec4(aPos, 1.0); }';
  var SRC_BOX_VS = '#version 300 es\n' +
    'layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor;\n' +
    'layout(location=3) in vec3 iMin; layout(location=4) in vec3 iSize; layout(location=5) in vec3 iCol;\n' +
    'uniform mat4 uVP; out vec3 vNor; out vec3 vCol; out vec3 vPos;\n' +
    'void main(){ vec3 p = iMin + aPos * iSize; vNor = aNor; vCol = iCol; vPos = p; gl_Position = uVP * vec4(p, 1.0); }';
  // Light from the upper left of the default (rot 0) view, as B's art; two-sided, so faces seen from behind still shade.
  var SRC_FS = '#version 300 es\nprecision mediump float;\n' +
    'in vec3 vNor; in vec3 vCol; in vec3 vPos; uniform vec3 uSun; uniform float uAlpha; uniform float uTime; uniform float uWater;\n' +
    'out vec4 o;\n' +
    'void main(){ vec3 n = normalize(gl_FrontFacing ? vNor : -vNor); float l = 0.58 + 0.42 * max(dot(n, uSun), 0.0);\n' +
    '  vec3 c = vCol * l;\n' +
    '  if (uWater > 0.5) { float s = sin(vPos.x * 3.1 + uTime * 1.7) * sin(vPos.z * 2.7 - uTime * 1.3); c = vCol * (0.92 + 0.08 * s); }\n' +
    '  o = vec4(c, uAlpha); }';
  var SRC_SKY_VS = '#version 300 es\nout float vY;\n' +
    'void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0; vY = p.y * 0.5 + 0.5; gl_Position = vec4(p, 0.999, 1.0); }';
  var SRC_SKY_FS = '#version 300 es\nprecision mediump float;\nin float vY; uniform vec3 uTop; uniform vec3 uBottom; out vec4 o;\n' +
    'void main(){ o = vec4(mix(uBottom, uTop, clamp(vY, 0.0, 1.0)), 1.0); }';

  // the unit cube: 36 vertices, position (0..1) and normal
  function cubeVerts() {
    var F = [
      [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, -1]],
      [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 0]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], [-1, 0, 0]],
      [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, -1, 0]],
    ], out = [];
    F.forEach(function (f) {
      [0, 1, 2, 0, 2, 3].forEach(function (k) { out.push(f[k][0], f[k][1], f[k][2], f[4][0], f[4][1], f[4][2]); });
    });
    return new Float32Array(out);
  }

  var gl = null, canvas = null, progs = null, cube = null, active = false, raf = 0, view3 = null;
  var chunks = [], chunksW = 0, chunksH = 0, dirty = [], elDirty = true, elBuf = null, entBuf = null, entVao = null, elVao = null;
  var glOk = null;
  var stats = V3.stats = { frames: 0, frameMs: 0, drawMs: 0, chunkMs: 0, chunksBuilt: 0, elMs: 0, entMs: 0, tris: 0, elements: 0, entities: 0, drawCalls: 0, fullBuildMs: 0 };

  /** Is WebGL2 there at all? (asked once; the button says so when not) */
  V3.available = function () {
    if (glOk !== null) return glOk;
    try { var c = document.createElement('canvas'); glOk = !!(c.getContext && c.getContext('webgl2')); } catch (e) { glOk = false; }
    return glOk;
  };
  function compile(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (q) {
      var s = gl.createShader(q[0]);
      gl.shaderSource(s, q[1]); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('view3d shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('view3d link: ' + gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
    return { p: p, u: u };
  }
  function setup() {
    canvas = document.createElement('canvas');
    canvas.id = 'view3d';
    canvas.tabIndex = 0;
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:none;outline:none;touch-action:none';
    var game = document.getElementById('game');
    if (game && game.parentNode) game.parentNode.insertBefore(canvas, game.nextSibling); else document.body.appendChild(canvas);
    // preserveDrawingBuffer: screenshots and toDataURL read the last frame (a spike; Stage 6 reads right after drawing instead)
    gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) return false;
    progs = { terrain: compile(SRC_TERRAIN_VS, SRC_FS), box: compile(SRC_BOX_VS, SRC_FS), sky: compile(SRC_SKY_VS, SRC_SKY_FS) };
    cube = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cube);
    gl.bufferData(gl.ARRAY_BUFFER, cubeVerts(), gl.STATIC_DRAW);
    elBuf = gl.createBuffer(); entBuf = gl.createBuffer();
    elVao = boxVao(elBuf); entVao = boxVao(entBuf);
    view3 = new View3D();
    bindInput();
    return true;
  }
  function boxVao(inst) {
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, cube);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (var a = 0; a < 3; a++) {
      gl.enableVertexAttribArray(3 + a); gl.vertexAttribPointer(3 + a, 3, gl.FLOAT, false, 36, a * 12); gl.vertexAttribDivisor(3 + a, 1);
    }
    gl.bindVertexArray(null);
    return vao;
  }
  function meshVao(buf) {
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (var a = 0; a < 3; a++) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 36, a * 12); }
    gl.bindVertexArray(null);
    return vao;
  }
  function resetChunks() {
    chunks.forEach(function (c) { if (c) { gl.deleteBuffer(c.tb); gl.deleteBuffer(c.wb); gl.deleteVertexArray(c.tv); gl.deleteVertexArray(c.wv); } });
    chunksW = Math.ceil(M.W / CH); chunksH = Math.ceil(M.H / CH);
    chunks = new Array(chunksW * chunksH);
    dirty = [];
    for (var i = 0; i < chunks.length; i++) dirty.push(i);
    elDirty = true;
  }
  function buildChunkGL(ci) {
    var m = V3.buildChunk(ci % chunksW, Math.floor(ci / chunksW)), c = chunks[ci];
    if (!c) {
      c = chunks[ci] = { tb: gl.createBuffer(), wb: gl.createBuffer() };
      c.tv = meshVao(c.tb); c.wv = meshVao(c.wb);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, c.tb); gl.bufferData(gl.ARRAY_BUFFER, m.terrain, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, c.wb); gl.bufferData(gl.ARRAY_BUFFER, m.water, gl.STATIC_DRAW);
    c.tn = m.terrain.length / 9; c.wn = m.water.length / 9;
  }
  /** Rebuild dirty chunks within ms (at least one), all of them when ms is Infinity. */
  function flushChunks(ms) {
    var t0 = performance.now();
    while (dirty.length) {
      buildChunkGL(dirty.shift());
      stats.chunksBuilt++;
      if (performance.now() - t0 > ms) break;
    }
    stats.chunkMs = performance.now() - t0;
  }
  function flushElements() {
    var t0 = performance.now();
    view3.elements = V3.buildElements();
    gl.bindBuffer(gl.ARRAY_BUFFER, elBuf);
    gl.bufferData(gl.ARRAY_BUFFER, view3.elements.data, gl.DYNAMIC_DRAW);
    elDirty = false;
    stats.elMs = performance.now() - t0;
    stats.elements = view3.elements.n;
  }
  function markDirty(e) {
    if (!active || !chunksW) return;
    if (!e) { resetChunks(); return; }
    if (e.els) elDirty = true;
    if (!e.terrain) return;
    // a tile's cliff faces depend on its neighbours: one tile of margin
    var cx0 = Math.max(0, Math.floor((e.x0 - 1) / CH)), cy0 = Math.max(0, Math.floor((e.y0 - 1) / CH));
    var cx1 = Math.min(chunksW - 1, Math.floor((e.x1 + 1) / CH)), cy1 = Math.min(chunksH - 1, Math.floor((e.y1 + 1) / CH));
    for (var cy = cy0; cy <= cy1; cy++) for (var cx = cx0; cx <= cx1; cx++) {
      var ci = cy * chunksW + cx;
      if (dirty.indexOf(ci) < 0) dirty.push(ci);
    }
    elDirty = true;   // elements sit on the land (their underground test reads base)
  }
  G.events.on('mapChanged', markDirty);
  G.events.on('mapReset', function () { markDirty(null); });
  G.events.on('gameLoaded', function () { markDirty(null); });
  G.events.on('gameUnload', function () { if (active) V3.off(); });
  G.events.on('skinChanged', function () { markDirty(null); });

  function resize() {
    var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1)), w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    var cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    view3.w = w; view3.h = h;
  }
  var SUN = (function () { var v = [-0.45, 0.8, -0.4], l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();
  /** Draw one frame now. */
  V3.draw = function () {
    if (!gl) return;
    var t0 = performance.now();
    resize();
    if (dirty.length) flushChunks(stats.frames ? 6 : Infinity);
    if (elDirty) flushElements();
    var te = performance.now();
    view3.rec.collect();
    gl.bindBuffer(gl.ARRAY_BUFFER, entBuf);
    gl.bufferData(gl.ARRAY_BUFFER, view3.rec.data.subarray(0, view3.rec.n * 9), gl.STREAM_DRAW);
    stats.entMs = performance.now() - te;
    stats.entities = view3.rec.n;
    var td = performance.now();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var calls = 0, tris = 0, sky = V3.sky(), a = [0, 0, 0], b = [0, 0, 0];
    // sky gradient behind everything
    gl.useProgram(progs.sky.p);
    rgb(sky.top, a, 0); rgb(sky.bottom, b, 0);
    gl.uniform3fv(progs.sky.u.uTop, a); gl.uniform3fv(progs.sky.u.uBottom, b);
    gl.depthMask(false); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); calls++; gl.depthMask(true);
    view3.update();
    var vp = view3.vp, time = (G.platform.now() / 1000) % 1000;
    var setCommon = function (pr, alpha, water) {
      gl.useProgram(pr.p);
      gl.uniformMatrix4fv(pr.u.uVP, false, vp); gl.uniform3fv(pr.u.uSun, SUN);
      gl.uniform1f(pr.u.uAlpha, alpha); gl.uniform1f(pr.u.uTime, time); gl.uniform1f(pr.u.uWater, water);
    };
    setCommon(progs.terrain, 1, 0);
    for (var i = 0; i < chunks.length; i++) {
      var c = chunks[i];
      if (!c || !c.tn) continue;
      gl.bindVertexArray(c.tv); gl.drawArrays(gl.TRIANGLES, 0, c.tn); calls++; tris += c.tn / 3;
    }
    setCommon(progs.box, 1, 0);
    if (view3.elements.n) { gl.bindVertexArray(elVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, view3.elements.n); calls++; tris += view3.elements.n * 12; }
    if (view3.rec.n) { gl.bindVertexArray(entVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, view3.rec.n); calls++; tris += view3.rec.n * 12; }
    // water last, translucent, not writing depth
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    setCommon(progs.terrain, 0.72, 1);
    for (i = 0; i < chunks.length; i++) {
      c = chunks[i];
      if (!c || !c.wn) continue;
      gl.bindVertexArray(c.wv); gl.drawArrays(gl.TRIANGLES, 0, c.wn); calls++; tris += c.wn / 3;
    }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    stats.drawMs = performance.now() - td;
    stats.drawCalls = calls; stats.tris = tris;
    var ms = performance.now() - t0;
    stats.frameMs = stats.frames ? stats.frameMs + (ms - stats.frameMs) * 0.1 : ms;
    stats.frames++;
  };
  function loop() {
    if (!active) return;
    try { V3.draw(); } catch (e) { G.reportError(e, 'view3d'); }
    raf = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------------- input
  function bindInput() {
    var drag = null;
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('pointerdown', function (e) {
      canvas.focus();
      drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, orbit: e.button === 2 || e.shiftKey, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* synthetic events */ }
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 4) drag.moved = true;
      if (drag.orbit) V3.orbit(dx * 0.008, -dy * 0.006);
      else V3.panPx(dx, dy);
    });
    canvas.addEventListener('pointerup', function (e) {
      var d = drag;
      drag = null;
      if (d && !d.moved && e.button === 0) {
        var r = canvas.getBoundingClientRect();
        V3.click(e.clientX - r.left, e.clientY - r.top, e);
      }
    });
    canvas.addEventListener('wheel', function (e) { e.preventDefault(); V3.zoomBy(Math.exp(e.deltaY * 0.0015)); }, { passive: false });
    canvas.addEventListener('keydown', function (e) {
      var k = e.key, step = 18;
      if (k === 'Escape') V3.off();
      else if (k === 'q' || k === 'Q') V3.turn(-1);
      else if (k === 'e' || k === 'E') V3.turn(1);
      else if (k === 'o' || k === 'O') V3.setOrtho(!view3.cam.ortho);
      else if (k === 'w' || k === 'ArrowUp') V3.panPx(0, step);
      else if (k === 's' || k === 'ArrowDown') V3.panPx(0, -step);
      else if (k === 'a' || k === 'ArrowLeft') V3.panPx(step, 0);
      else if (k === 'd' || k === 'ArrowRight') V3.panPx(-step, 0);
      else return;
      // the 3D view's keys are its own: the iso shortcuts must not also act
      e.preventDefault(); e.stopPropagation();
    });
  }

  // --------------------------------------------------------------------- API
  /** The live 3D view (null before the first switch). */
  V3.view = function () { return view3; };
  V3.active = function () { return active; };
  /** Switch to the 3D view, starting from the iso camera. false when WebGL2 is missing. */
  V3.on = function (o) {
    if (active) return true;
    if (!canvas && !setup()) { if (G.ui && G.ui.toast) G.ui.toast('view3d.noGl', { kind: 'error' }); return false; }
    if (!gl) return false;
    if (!o || o.pref !== false) G.prefs.set('dev.view3d', true);
    if (G.tools && G.tools.cancel) G.tools.cancel();
    active = true;
    canvas.style.display = 'block';
    resize();
    if (R.main) view3.fromIso(R.main, !!(o && o.ortho));
    if (!chunksW || chunksW !== Math.ceil(M.W / CH) || chunksH !== Math.ceil(M.H / CH)) resetChunks();
    else { markDirty(null); }
    var t0 = performance.now();
    flushChunks(Infinity); flushElements();
    stats.fullBuildMs = performance.now() - t0;
    // the iso main view stops painting while hidden
    if (R.main) { var at = R.views.indexOf(R.main); if (at >= 0) R.views.splice(at, 1); }
    canvas.focus();
    raf = requestAnimationFrame(loop);
    G.events.emit('view3d', true);
    return true;
  };
  /** Back to the iso view, centred on where the 3D camera looked. */
  V3.off = function () {
    if (!active) return;
    active = false;
    cancelAnimationFrame(raf);
    canvas.style.display = 'none';
    if (R.main) {
      if (R.views.indexOf(R.main) < 0) R.views.unshift(R.main);
      var rot = Math.round((view3.cam.yaw - Math.PI / 4) / (Math.PI / 2));
      R.main.setRot(((rot % 4) + 4) % 4);
      R.main.centerOn(U3clamp(view3.cam.x, 0, M.W), U3clamp(view3.cam.y, 0, M.H), view3.cam.z);
    }
    var gc = document.getElementById('game');
    if (gc) gc.focus();
    G.events.emit('view3d', false);
  };
  function U3clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  V3.toggle = function () { return active ? (V3.off(), false) : V3.on(); };
  /** Camera: read, or set fields of it ({x, y, z, yaw, pitch, dist, ortho, scale}). */
  V3.camera = function (o) {
    if (!view3) view3 = new View3D();
    if (o) for (var k in o) if (Object.prototype.hasOwnProperty.call(view3.cam, k)) view3.cam[k] = o[k];
    return view3.cam;
  };
  V3.orbit = function (dyaw, dpitch) {
    var c = view3.cam;
    c.yaw += dyaw;
    c.pitch = U3clamp(c.pitch + dpitch, 0.08, 1.5);
  };
  /** Turn by quarter turns, snapping to the iso directions. */
  V3.turn = function (n) {
    var c = view3.cam, q = Math.round((c.yaw - Math.PI / 4) / (Math.PI / 2)) + n;
    c.yaw = Math.PI / 4 + q * Math.PI / 2;
  };
  V3.setOrtho = function (on) {
    var c = view3.cam;
    c.ortho = !!on;
    if (on) { c.pitch = V3.ISO_PITCH; c.scale = view3.h / 2 / (Math.tan(V3.FOV / 2) * c.dist); }
    else c.dist = view3.h / 2 / (Math.tan(V3.FOV / 2) * c.scale);
  };
  V3.zoomBy = function (f) {
    var c = view3.cam;
    if (c.ortho) c.scale = U3clamp(c.scale / f, 4, 400);
    else c.dist = U3clamp(c.dist * f, 2, 260);
  };
  /** Pan by CSS px of screen motion: the ground under the pointer follows it (at the target's distance). */
  V3.panPx = function (dx, dy) {
    var c = view3.cam, ppt = c.ortho ? c.scale : view3.h / 2 / (Math.tan(V3.FOV / 2) * c.dist);
    var rx = -Math.sin(c.yaw), ry = Math.cos(c.yaw);           // screen right in the map plane
    var fx = -Math.cos(c.yaw), fy = -Math.sin(c.yaw);          // screen up (away from the eye) in the map plane
    var sp = Math.max(0.25, Math.sin(c.pitch));
    c.x = U3clamp(c.x - (dx * rx) / ppt + (dy * fx) / (ppt * sp), 0, M.W);
    c.y = U3clamp(c.y - (dx * ry) / ppt + (dy * fy) / (ppt * sp), 0, M.H);
    c.z = M.surfaceZ(U3clamp(c.x, 0, M.W - 0.001), U3clamp(c.y, 0, M.H - 0.001));
  };
  /** A click at CSS px: pick, then the G.pick handler as on the iso view. Returns the target. */
  V3.click = function (px, py, ev) {
    var t = view3.pick(px, py, { filter: function (c) { return !!G.pick.handlerFor(c); } });
    var h = G.pick.handlerFor(t);
    if (h && h.click) h.click(t, ev);
    G.events.emit('worldClick', t, ev);
    return t;
  };
  /** Rebuild every chunk and the element boxes now (ms of a full build). */
  V3.rebuild = function () {
    if (!gl) return -1;
    resetChunks();
    var t0 = performance.now();
    flushChunks(Infinity); flushElements();
    return (stats.fullBuildMs = performance.now() - t0);
  };
  /** Time n frames drawn back to back, waiting for the GPU after each (a pixel read): {avg, max} ms. */
  var px1 = new Uint8Array(4);
  V3.bench = function (n) {
    if (!gl || !active) return null;
    var sum = 0, max = 0;
    for (var i = 0; i < (n || 30); i++) {
      var t0 = performance.now();
      // (gl.finish does not wait in Chromium; reading a pixel does)
      V3.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1);
      var ms = performance.now() - t0;
      sum += ms; if (ms > max) max = ms;
    }
    return { avg: sum / (n || 30), max: max, tris: stats.tris, drawCalls: stats.drawCalls, elements: stats.elements, entities: stats.entities };
  };
  /** The canvas (tests read pixels from it). */
  V3.canvas = function () { return canvas; };
  V3.renderer = function () {
    if (!gl) return null;
    var ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), version: gl.getParameter(gl.VERSION) };
  };

  // ---------------------------------------------------------------- toolbar
  // A button in the view group, shown only with the dev preference on. A
  // browser without WebGL2 still shows it, and a click says why it cannot.
  // This file loads before the HUD (83) defines G.ui.toolbar, so the button
  // is added once the game is ready.
  function addButton() {
    var UI = G.ui;
    if (!UI || !UI.toolbar || !UI.toolbar.add) return;
    UI.toolbar.add({
      id: 'view3d', group: 'view', order: 7, icon: 'eye', tip: 'view3d.tip', text: function () { return '3D'; },
      hidden: function () { return !G.prefs.get('dev.view3d'); },
      active: function () { return active; },
      onClick: function () { if (!V3.available()) UI.toast('view3d.noGl', { kind: 'error' }); else V3.toggle(); },
    });
  }
  if (G.ui && G.ui.toolbar) addButton(); else G.events.on('ready', addButton);
  // (the button follows the preference and the switch at once, not at the next 250 ms refresh)
  G.events.on('pref', function (name) { if (name === 'dev.view3d' && G.ui && G.ui.invalidate) G.ui.invalidate(); });
  G.events.on('view3d', function () { if (G.ui && G.ui.invalidate) G.ui.invalidate(); });

  G.i18n.add({
    en: {
      'view3d.tip': '3D view (developer preview): drag to pan, right-drag to orbit, wheel to zoom, Q/E to turn, O for the iso camera, Esc to leave',
      'view3d.noGl': 'The 3D view needs WebGL2, which this browser does not offer',
    },
    zh: {
      'view3d.tip': '3D 视图（开发预览）：拖动平移，右键拖动环绕，滚轮缩放，Q/E 转向，O 切换等距镜头，Esc 退出',
      'view3d.noGl': '3D 视图需要 WebGL2，此浏览器不支持',
    },
  });
})();
