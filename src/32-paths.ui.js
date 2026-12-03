// 32-paths.ui.js -- drawing of footpaths, queue lines, path items, litter and
// the park gate; the path tools (ground, raised, items, remove) and their
// window. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, R = G.render, UI = G.ui, W = G.w, X = G.gfx, h = UI.h, P = G.paths;
  var DX = G.DX, DY = G.DY;
  var INSET = 0.07, KERB = 0.055, RAIL_Z = 1.3, SLAB = 0.6;
  var FALLBACK = { id: '?', kind: 'path', col: '#b9b4aa', kerb: '#8b867c', pattern: 'plain', cost: 0, nameKey: 'path.name' };

  // ------------------------------------------------------------------ sprites
  // Everything is drawn in VIEW space (pen rotation 0) from masks that were
  // rotated into view space first, so one sprite serves all four rotations.
  var styleIdx = {}, styleList = [];
  function styleNo(id) {
    var i = styleIdx[id];
    if (i === undefined) { i = styleIdx[id] = styleList.length; styleList.push(G.content.get('path', id) || FALLBACK); }
    return i;
  }
  var tables = {};
  function table(view, name) {
    var t = tables[view.k] || (tables[view.k] = {});
    return t[name] || (t[name] = []);
  }
  function rotMask(m, rot) { return ((m >> rot) | (m << (4 - rot))) & 15; }
  function flatZ() { return 0; }
  function slopeZ(vs) {
    return vs === 0 ? function (x, y) { return 2 * (0.5 - y); } : vs === 1 ? function (x) { return 2 * (0.5 + x); }
      : vs === 2 ? function (x, y) { return 2 * (0.5 + y); } : function (x) { return 2 * (0.5 - x); };
  }
  // Outline of a tile with per-edge margins m[N,E,S,W] and per-corner notches n[NW,NE,SE,SW].
  function ring(m, nt) {
    var x0 = -0.5 + m[3], x1 = 0.5 - m[1], y0 = -0.5 + m[0], y1 = 0.5 - m[2], o = [], n;
    n = nt[0]; if (n) o.push(x0, y0 + n, x0 + n, y0 + n, x0 + n, y0); else o.push(x0, y0);
    n = nt[1]; if (n) o.push(x1 - n, y0, x1 - n, y0 + n, x1, y0 + n); else o.push(x1, y0);
    n = nt[2]; if (n) o.push(x1, y1 - n, x1 - n, y1 - n, x1 - n, y1); else o.push(x1, y1);
    n = nt[3]; if (n) o.push(x0 + n, y1, x0 + n, y1 - n, x0, y1 - n); else o.push(x0, y1);
    return o;
  }
  function fill3(p, pts, zf, color) {
    var a = [];
    for (var i = 0; i < pts.length; i += 2) a.push(pts[i], pts[i + 1], zf(pts[i], pts[i + 1]));
    p.poly(a, color);
  }
  function pattern(c, p, def, inner, zf, e) {
    var i, k, col = def.col, dark = X.shade(col, 0.85), light = X.shade(col, 1.14);
    function ln(x0, y0, x1, y1, color, w) { p.line(x0, y0, zf(x0, y0), x1, y1, zf(x1, y1), color, w || 0.7); }
    function quad(x0, y0, x1, y1, color) { p.poly([x0, y0, zf(x0, y0), x1, y0, zf(x1, y0), x1, y1, zf(x1, y1), x0, y1, zf(x0, y1)], color); }
    c.save();
    c.beginPath();
    for (i = 0; i < inner.length; i += 2) {
      var px = p.sx(inner[i], inner[i + 1]), py = p.sy(inner[i], inner[i + 1], zf(inner[i], inner[i + 1]));
      if (i) c.lineTo(px, py); else c.moveTo(px, py);
    }
    c.closePath();
    c.clip();
    switch (def.pattern) {
      case 'slabs':
        for (k = -1; k <= 1; k++) { ln(k * 0.25, -0.5, k * 0.25, 0.5, dark); ln(-0.5, k * 0.25, 0.5, k * 0.25, dark); }
        break;
      case 'bricks':
        for (k = -3; k <= 3; k++) ln(-0.5, k * 0.125, 0.5, k * 0.125, dark, 0.6);
        for (k = -4; k < 4; k++) for (i = -2; i < 2; i++) { var bx = i * 0.25 + ((k & 1) ? 0.125 : 0); ln(bx, k * 0.125, bx, k * 0.125 + 0.125, dark, 0.6); }
        break;
      case 'planks':
        for (k = -3; k <= 3; k++) { if (k & 1) quad(-0.5, k / 7, 0.5, (k + 1) / 7, light); ln(-0.5, k / 7, 0.5, k / 7, dark, 0.7); }
        break;
      case 'checks':
        for (k = 0; k < 4; k++) for (i = 0; i < 4; i++) if ((k + i) & 1) quad(-0.5 + i * 0.25, -0.5 + k * 0.25, -0.25 + i * 0.25, -0.25 + k * 0.25, light);
        ln(-0.5, 0, 0.5, 0, dark, 0.5); ln(0, -0.5, 0, 0.5, dark, 0.5);
        break;
      case 'dots':
        for (k = 0; k < 16; k++) {
          var dx = G.util.hash01(k, 3, 77) - 0.5, dy = G.util.hash01(k, 9, 77) - 0.5;
          quad(dx, dy, dx + 0.04, dy + 0.04, (k & 1) ? dark : light);
        }
        break;
      case 'queue':
        // a lighter carpet down the middle, open toward the linked sides
        var q = 0.17;
        quad((e >> 3) & 1 ? -0.5 : -q, (e & 1) ? -0.5 : -q, (e >> 1) & 1 ? 0.5 : q, (e >> 2) & 1 ? 0.5 : q, light);
        if (!(e & 5)) quad(-q, -q, q, q, light);
        break;
      default:
        for (k = 0; k < 6; k++) {
          var sx = G.util.hash01(k, 5, 31) - 0.5, sy = G.util.hash01(k, 8, 31) - 0.5;
          quad(sx, sy, sx + 0.035, sy + 0.035, (k & 1) ? dark : light);
        }
    }
    c.restore();
  }
  // Railings on the unlinked edges in `which` (view edge mask).
  function rails(p, def, e, which, zf, raised) {
    var col = def.kind === 'queue' ? X.shade(def.kerb, 0.82) : '#eef1f5', post = def.kind === 'queue' ? X.shade(def.kerb, 0.62) : '#aab2bd';
    var r = 0.5 - INSET - KERB * 0.5;
    for (var d = 0; d < 4; d++) {
      if (!((which >> d) & 1) || ((e >> d) & 1)) continue;
      var a = ((e >> ((d + 3) & 3)) & 1) ? 0.5 : r, b = ((e >> ((d + 1) & 3)) & 1) ? 0.5 : r, x0, y0, x1, y1;
      if (d === 0) { x0 = -a; y0 = -r; x1 = b; y1 = -r; } else if (d === 1) { x0 = r; y0 = -a; x1 = r; y1 = b; }
      else if (d === 2) { x0 = a; y0 = r; x1 = -b; y1 = r; } else { x0 = -r; y0 = a; x1 = -r; y1 = -b; }
      for (var k = 0; k <= 2; k++) {
        var px = x0 + (x1 - x0) * k / 2, py = y0 + (y1 - y0) * k / 2, pz = zf(px, py);
        p.line(px, py, pz, px, py, pz + RAIL_Z, post, 1.5);
      }
      p.line(x0, y0, zf(x0, y0) + RAIL_Z, x1, y1, zf(x1, y1) + RAIL_Z, col, 1.5);
      if (raised) p.line(x0, y0, zf(x0, y0) + RAIL_Z * 0.5, x1, y1, zf(x1, y1) + RAIL_Z * 0.5, col, 0.9);
    }
  }
  function hasRails(def, raised) { return raised || def.kind === 'queue'; }

  // Sprite specs of the flat art skin (table 'path' of 72-skins.ui.js; the sprite functions below
  // ask the active skin through G.skins.resolve('path', name)):
  //   tile(def, e, co, raised)      a level tile of path style def
  //   slope(def, vs, ends, raised)  a sloped tile
  //   railing(def, e, vs, raised)   the railings on the camera side
  //   item(item, vs, state)         bench, bin, lamp, sign, board, no-entry post and line
  //   litter(n, vomit, v)           litter and sick on a tile
  //   earth                         wall colours of a cutting by cliff type
  //   pillar(ctx, el, x, y, sx, sy)  the post under a raised tile
  //   pit(view, ctx, x, y, floor)    a cutting's walls; leaves the opening clipped (one save the drawer restores)
  //   mouths(view, ctx, el, x, y)    tunnel mouths and cutting notches on the faces round the tile
  // and of table 'hut': parkEntrance(ns, name, closed), the park gate with its name board.
  // Flat tile. e: linked view edges; co: view corners with a notch.
  function flatSprite(view, si, e, co, raised) {
    var t = table(view, 'flat'), key = ((si * 2 + raised) << 8) | (co << 4) | e;
    return t[key] || (t[key] = view.sprite('path.f:' + key, function () { return G.skins.resolve('path', 'tile')(styleList[si], e, co, raised); }));
  }
  function tileSpec(def, e, co, raised) {
    return { w: 68, h: 54, ax: 34, ay: 30, draw: function (c) {
      var p = G.iso.pen(c, 0), mo = [], mi = [], no = [], ni = [];
      for (var d = 0; d < 4; d++) {
        var cn = (e >> d) & 1, nt = (co >> d) & 1;
        mo[d] = cn ? 0 : INSET; mi[d] = cn ? 0 : INSET + KERB; no[d] = nt ? INSET : 0; ni[d] = nt ? INSET + KERB : 0;
      }
      if (raised) p.box(-0.5 + mo[3], -0.5 + mo[0], -SLAB, 0.5 - mo[1], 0.5 - mo[2], 0, X.shade(def.kerb, 0.9));
      fill3(p, ring(mo, no), flatZ, def.kerb);
      var inner = ring(mi, ni);
      fill3(p, inner, flatZ, def.col);
      pattern(c, p, def, inner, flatZ, e);
      if (hasRails(def, raised)) rails(p, def, e, 9, flatZ, raised);
    } };
  }
  // Sloped tile rising toward view direction vs. ends: bit 0 low end linked, bit 1 high end linked.
  function slopeSprite(view, si, vs, ends, raised) {
    var t = table(view, 'slope'), key = ((si * 2 + raised) << 4) | (vs << 2) | ends;
    return t[key] || (t[key] = view.sprite('path.s:' + key, function () { return G.skins.resolve('path', 'slope')(styleList[si], vs, ends, raised); }));
  }
  function slopeSpec(def, vs, ends, raised) {
    var zf = slopeZ(vs), e = ((ends & 2) ? 1 << vs : 0) | ((ends & 1) ? 1 << (vs ^ 2) : 0);
    return { w: 68, h: 70, ax: 34, ay: 46, draw: function (c) {
      var p = G.iso.pen(c, 0), mo = [], mi = [], z4 = [0, 0, 0, 0];
      for (var d = 0; d < 4; d++) { var cn = (e >> d) & 1; mo[d] = cn ? 0 : INSET; mi[d] = cn ? 0 : INSET + KERB; }
      var x0 = -0.5 + mo[3], x1 = 0.5 - mo[1], y0 = -0.5 + mo[0], y1 = 0.5 - mo[2];
      if (raised) {
        var side = X.shade(def.kerb, 0.9);
        if (!((e >> 2) & 1)) p.poly([x0, y1, zf(x0, y1) - SLAB, x1, y1, zf(x1, y1) - SLAB, x1, y1, zf(x1, y1), x0, y1, zf(x0, y1)], X.shade(side, X.FACE_LEFT));
        if (!((e >> 1) & 1)) p.poly([x1, y0, zf(x1, y0) - SLAB, x1, y1, zf(x1, y1) - SLAB, x1, y1, zf(x1, y1), x1, y0, zf(x1, y0)], X.shade(side, X.FACE_RIGHT));
      }
      var lit = vs === 0 || vs === 3 ? 0.93 : 1.05;        // faces away from / toward the light
      fill3(p, ring(mo, z4), zf, X.shade(def.kerb, lit));
      var inner = ring(mi, z4), tint = { kind: def.kind, col: X.shade(def.col, lit), kerb: def.kerb, pattern: def.pattern };
      fill3(p, inner, zf, tint.col);
      pattern(c, p, tint, inner, zf, e);
      if (hasRails(def, raised)) rails(p, def, e, 9, zf, raised);
    } };
  }
  // The railings on the camera side (drawn after the people on the tile).
  function frontSprite(view, si, e, vs, raised) {
    var t = table(view, 'front'), key = ((si * 2 + raised) << 7) | ((vs + 1) << 4) | e;
    return t[key] || (t[key] = view.sprite('path.r:' + key, function () { return G.skins.resolve('path', 'railing')(styleList[si], e, vs, raised); }));
  }
  function railingSpec(def, e, vs, raised) {
    var zf = vs < 0 ? flatZ : slopeZ(vs);
    return { w: 68, h: 70, ax: 34, ay: 46, draw: function (c) { rails(G.iso.pen(c, 0), def, e, 6, zf, raised); } };
  }
  // Litter: what guests drop, in five kinds (from Lift Hill Tycoon's litter set): a drink can, a
  // paper cup, a crumpled wrapper, a food box and a paper bag. The path keeps only how many pieces
  // lie there (el.lit, 32-paths.js), so the kinds and places are picked per tile from a hash: v is
  // one of LITTER_VARS variants, chosen by the tile, so neighbouring tiles do not look alike.
  // P.ui.litterLook is the hook a skin replaces: draw(p, kind, x, y, v), kinds in LITTER_KINDS.
  var LITTER_VARS = 4, LITTER_KINDS = ['can', 'cup', 'wrapper', 'box', 'bag'];
  function drawLitter(p, kind, lx, ly, v) {
    var c = v & 1, along = (v >> 1) & 1;           // colour variant; lying along x or along y
    var dx = along ? 0.06 : 0.025, dy = along ? 0.025 : 0.06;
    if (kind === 'can') {
      p.box(lx - dx, ly - dy, 0, lx + dx, ly + dy, 0.32, c ? '#3f7fe0' : '#e8483f');
      p.box(along ? lx + dx - 0.012 : lx - dx, along ? ly - dy : ly + dy - 0.012, 0, lx + dx, ly + dy, 0.32, '#c9ced6');
    } else if (kind === 'cup') {
      p.cyl(lx, ly, 0.032, 0, 0.5, '#fbfaf5', 6, '#d9d6cc');
      p.cyl(lx, ly, 0.034, 0.18, 0.3, c ? '#e8483f' : '#3fa65a', 6);
    } else if (kind === 'wrapper') {
      p.poly([lx, ly, 0, lx + 0.05, ly + 0.01, 0, lx + 0.06, ly + 0.05, 0, lx + 0.02, ly + 0.07, 0, lx - 0.01, ly + 0.04, 0],
        c ? '#f6e7a6' : '#fbfaf5', 'rgba(40,40,50,0.5)', 0.4);
      p.line(lx + 0.01, ly + 0.02, 0.02, lx + 0.045, ly + 0.045, 0.02, 'rgba(120,110,90,0.6)', 0.5);
    } else if (kind === 'box') {
      p.box(lx - 0.045, ly - 0.035, 0, lx + 0.045, ly + 0.035, 0.38, c ? '#f6c93a' : '#d8432f');
      p.line(lx - 0.045, ly + 0.035, 0.3, lx + 0.045, ly + 0.035, 0.3, '#fbfaf5', 0.6);
    } else {
      p.box(lx - dx, ly - dy, 0, lx + dx, ly + dy, 0.4, '#c89a5a');
      p.line(along ? lx - dx : lx - dx, along ? ly + dy : ly + dy, 0.4, along ? lx + dx : lx + dx, ly + dy, 0.4, '#8f6a3a', 0.7);
    }
  }
  P.ui = P.ui || {};
  P.ui.litterLook = { kinds: LITTER_KINDS, draw: drawLitter };
  function litterSprite(view, n, vomit, v) {
    v = (v | 0) % LITTER_VARS;
    return view.sprite('path.lit:' + n + ':' + vomit + ':' + v, function () { return G.skins.resolve('path', 'litter')(n, vomit, v); });
  }
  function litterSpec(n, vomit, v) {
    return { w: 48, h: 30, ax: 24, ay: 16, draw: function (c) {
      var p = G.iso.pen(c, 0), k, look = P.ui.litterLook;
      for (k = 0; k < vomit; k++) {
        var vx = G.util.hash01(k, 1 + v, 5) * 0.4 - 0.2, vy = G.util.hash01(k, 2 + v, 5) * 0.4 - 0.2;
        p.disc(vx, vy, 0, 0.11, '#b9c24a'); p.disc(vx + 0.03, vy - 0.02, 0, 0.05, '#dfe07a');
      }
      // (back to front, so a piece nearer the camera covers the one behind)
      var pcs = [];
      for (k = 0; k < n * 2; k++) {
        pcs.push({ x: G.util.hash01(k, 4 + v * 3, 9) * 0.56 - 0.28, y: G.util.hash01(k, 7 + v * 3, 9) * 0.56 - 0.28,
          kind: look.kinds[Math.floor(G.util.hash01(k, 11 + v, 13) * look.kinds.length) % look.kinds.length], v: (k + v) & 3 });
      }
      pcs.sort(function (a, b) { return a.x + a.y - b.x - b.y; });
      for (k = 0; k < pcs.length; k++) look.draw(p, pcs[k].kind, pcs[k].x, pcs[k].y, pcs[k].v);
    } };
  }
  // Bench, bin, lamp, signpost or queue-time board at view side vs of the tile.
  function itemSprite(view, item, vs, state) {
    return view.sprite('path.item:' + item + ':' + vs + ':' + state, function () { return G.skins.resolve('path', 'item')(item, vs, state); });
  }
  function itemSpec(item, vs, state) {
    return { w: 76, h: 70, ax: 38, ay: 54, draw: function (c) {
      var p = G.iso.pen(c, 0), ux = DX[vs], uy = DY[vs], ax = Math.abs(uy), ay = Math.abs(ux);   // u: outward, a: along the edge
      var cx = ux * 0.36, cy = uy * 0.36, broken = state === 2;
      if (item === 'bench') {
        var wood = broken ? '#7d6a58' : X.PAL.wood, L = 0.25, far = vs === 0 || vs === 3;
        var back = function () {
          var bx = cx + ux * 0.085, by = cy + uy * 0.085;
          p.box(bx - ax * L - ay * 0.02, by - ay * L - ax * 0.02, 0.55, bx + ax * L + ay * 0.02, by + ay * L + ax * 0.02, broken ? 0.95 : 1.3, X.shade(wood, 0.92));
        };
        if (far) back();
        p.box(cx - ax * (L - 0.03) - ay * 0.02, cy - ay * (L - 0.03) - ax * 0.02, 0, cx - ax * (L - 0.07) + ay * 0.02, cy - ay * (L - 0.07) + ax * 0.02, 0.5, '#5b6070');
        p.box(cx + ax * (L - 0.07) - ay * 0.02, cy + ay * (L - 0.07) - ax * 0.02, 0, cx + ax * (L - 0.03) + ay * 0.02, cy + ay * (L - 0.03) + ax * 0.02, 0.5, '#5b6070');
        p.box(cx - ax * L - ay * 0.075, cy - ay * L - ax * 0.075, 0.48, cx + ax * L + ay * 0.075, cy + ay * L + ax * 0.075, 0.62, wood);
        if (broken) p.line(cx - ax * 0.1, cy - ay * 0.1, 0.63, cx + ax * 0.02 + ux * 0.05, cy + ay * 0.02 + uy * 0.05, 0.63, '#3a2d22', 1.2);
        if (!far) back();
      } else if (item === 'bin') {
        cx = ux * 0.38; cy = uy * 0.38;
        p.shadow(cx, cy, 0, 0.1, 0.16);
        if (broken) {
          p.box(cx - 0.11, cy - 0.06, 0, cx + 0.11, cy + 0.06, 0.45, '#5f7a66');
          p.poly([cx + 0.1, cy + 0.02, 0, cx + 0.2, cy + 0.05, 0, cx + 0.17, cy + 0.12, 0], '#fbfaf5', 'rgba(40,40,50,0.5)', 0.4);
        } else {
          p.cyl(cx, cy, 0.075, 0, 1.0, X.PAL.green, 7, state === 1 ? '#d9d2c0' : '#2c3a33');
          p.cyl(cx, cy, 0.085, 1.0, 1.12, X.shade(X.PAL.green, 0.8), 7, state === 1 ? '#efe9d8' : '#2c3a33');
          if (state === 1) p.ball(cx, cy, 1.22, 0.05, '#f1ead6');
        }
      } else if (item === 'sign') {
        // A post with three fingers at different heights, each pointing its own way along or across the edge.
        cx = ux * 0.39; cy = uy * 0.39;
        p.shadow(cx, cy, 0, 0.08, 0.16);
        p.cyl(cx, cy, 0.045, 0, 0.4, '#5b6070', 6);
        p.cyl(cx, cy, 0.026, 0.4, broken ? 2.3 : 4.1, X.PAL.cream, 5);
        var finger = function (fx, fy, z, len, col) {      // a board from the post towards (fx, fy), pointed at its end
          var x1 = cx + fx * len, y1 = cy + fy * len, tip = 0.07;
          p.poly([cx, cy, z + 0.55, x1 - fx * tip, y1 - fy * tip, z + 0.55, x1, y1, z + 0.28, x1 - fx * tip, y1 - fy * tip, z, cx, cy, z], col, 'rgba(30,34,48,0.75)', 0.7);
          p.line(cx + fx * 0.05, cy + fy * 0.05, z + 0.28, x1 - fx * (tip + 0.03), y1 - fy * (tip + 0.03), z + 0.28, 'rgba(255,255,255,0.85)', 0.9);
        };
        if (broken) {
          p.poly([cx + ax * 0.02, cy + ay * 0.02, 0.05, cx + ax * 0.3, cy + ay * 0.3, 0.05, cx + ax * 0.3 - ux * 0.08, cy + ay * 0.3 - uy * 0.08, 0.05, cx + ax * 0.02 - ux * 0.08, cy + ay * 0.02 - uy * 0.08, 0.05], X.PAL.blue, 'rgba(30,34,48,0.75)', 0.7);
        } else {
          finger(ax, ay, 3.35, 0.3, X.PAL.blue);
          finger(-ax, -ay, 2.65, 0.27, X.PAL.red);
          finger(-ux, -uy, 1.95, 0.24, X.PAL.green);
          p.ball(cx, cy, 4.2, 0.045, X.PAL.yellow);
        }
      } else if (item === 'noentry.line') {
        // The side that is shut, marked on the paving (drawn with the ground, under whoever walks there).
        var ex = ux * 0.47, ey = uy * 0.47, half = 0.4;
        p.poly([ex - ax * half, ey - ay * half, 0.03, ex + ax * half, ey + ay * half, 0.03, ex + ax * half - ux * 0.06, ey + ay * half - uy * 0.06, 0.03, ex - ax * half - ux * 0.06, ey - ay * half - uy * 0.06, 0.03],
          broken ? '#b9aaa2' : X.PAL.red, 'rgba(255,255,255,0.8)', 0.6);
      } else if (item === 'noentry') {
        // A post at one end of that side with a red disc and a white bar, facing the screen.
        cx = ux * 0.43 + ax * 0.4; cy = uy * 0.43 + ay * 0.4;
        p.shadow(cx, cy, 0, 0.07, 0.14);
        p.cyl(cx, cy, 0.04, 0, 0.35, '#5b6070', 6);
        p.cyl(cx, cy, 0.022, 0.35, broken ? 1.5 : 2.9, '#c5cbd3', 5);
        var qx = p.sx(cx, cy), qy = p.sy(cx, cy, broken ? 1.3 : 3.3);
        c.save(); c.translate(qx + (broken ? 4 : 0), qy); if (broken) c.rotate(0.9);
        c.fillStyle = 'rgba(30,34,48,0.3)'; c.beginPath(); c.arc(0.8, 0.8, 6, 0, Math.PI * 2); c.fill();
        c.fillStyle = broken ? '#a8645f' : X.PAL.red; c.beginPath(); c.arc(0, 0, 6, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#fbfaf5'; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, 5.4, 0, Math.PI * 2); c.stroke();
        c.fillStyle = '#fbfaf5'; c.fillRect(-3.8, -1.3, 7.6, 2.6);
        c.restore();
      } else if (item === 'board') {
        // Two posts and a dark panel under a little roof, facing the screen like the gate's name board;
        // the wait itself is written on it by the drawer (boardText), not kept in the sprite.
        cx = ux * 0.36; cy = uy * 0.36;
        var bx0 = p.sx(cx, cy), by0 = p.sy(cx, cy, 0);
        p.shadow(cx, cy, 0, 0.12, 0.2);
        c.fillStyle = '#4a4f5c';
        c.fillRect(bx0 - 9, by0 - (broken ? 15 : 24), 2, broken ? 15 : 24); c.fillRect(bx0 + 7, by0 - 24, 2, 24);
        if (broken) {
          c.save(); c.translate(bx0 + 2, by0 - 9); c.rotate(0.5);
          c.fillStyle = '#2a2d3a'; c.fillRect(-11, -6, 22, 12);
          c.strokeStyle = '#8f96a0'; c.lineWidth = 1; c.strokeRect(-10.5, -5.5, 21, 11);
          c.restore();
        } else {
          c.fillStyle = 'rgba(30,34,48,0.35)'; c.fillRect(bx0 - 11, by0 - 28, 24, 15);
          c.fillStyle = '#2a2d3a'; c.fillRect(-12 + bx0, by0 - 29, 24, 15);
          c.strokeStyle = X.PAL.yellow; c.lineWidth = 1; c.strokeRect(bx0 - 11.5, by0 - 28.5, 23, 14);
          c.fillStyle = X.PAL.red; c.fillRect(bx0 - 13, by0 - 32, 26, 3);
          // a little clock face in the corner of the panel
          c.strokeStyle = '#fbfaf5'; c.lineWidth = 0.9;
          c.beginPath(); c.arc(bx0 - 7.5, by0 - 21.5, 2.6, 0, Math.PI * 2); c.stroke();
          c.beginPath(); c.moveTo(bx0 - 7.5, by0 - 23.3); c.lineTo(bx0 - 7.5, by0 - 21.5); c.lineTo(bx0 - 6.2, by0 - 21); c.stroke();
        }
      } else {
        cx = ux * 0.39; cy = uy * 0.39;
        p.shadow(cx, cy, 0, 0.08, 0.16);
        p.cyl(cx, cy, 0.05, 0, 0.5, '#4a4f5c', 6);
        p.cyl(cx, cy, 0.024, 0.5, broken ? 3.2 : 4.3, '#4a4f5c', 5);
        if (!broken) {
          p.cyl(cx, cy, 0.07, 4.3, 4.45, '#3a3d4a', 6);
          p.ball(cx, cy, 4.85, 0.085, '#ffe58a');
          p.cone(cx, cy, 0.1, 5.2, 5.6, '#3a3d4a', 6);
        }
      }
    } };
  }
  // closed: the park is closed (a skin may hang a plate on its gate; the flat gate looks the same)
  function gateSprite(view, ns, name, closed) {
    return view.sprite('path.gate:' + (ns ? 1 : 0) + (closed ? ':c:' : ':') + name, function () { return G.skins.resolve('hut', 'parkEntrance')(ns, name, closed); });
  }
  function gateSpec(ns, name) {
    return { w: 170, h: 128, ax: 85, ay: 104, draw: function (c) {
      var p = G.iso.pen(c, 0), o = 0.47;
      function tower(tx, ty) {
        p.box(tx - 0.11, ty - 0.11, 0, tx + 0.11, ty + 0.11, 1, X.PAL.grey);
        p.box(tx - 0.09, ty - 0.09, 1, tx + 0.09, ty + 0.09, 7.2, X.PAL.cream);
        p.box(tx - 0.12, ty - 0.12, 7.2, tx + 0.12, ty + 0.12, 7.7, X.PAL.red);
        p.cone(tx, ty, 0.17, 7.7, 9.6, X.PAL.red, 4, 0);
        p.ball(tx, ty, 9.8, 0.045, X.PAL.yellow);
      }
      tower(ns ? -o : 0, ns ? 0 : -o);
      if (ns) p.box(-o, -0.045, 5.9, o, 0.045, 7.1, X.PAL.blue); else p.box(-0.045, -o, 5.9, 0.045, o, 7.1, X.PAL.blue);
      tower(ns ? o : 0, ns ? 0 : o);
      // The name board: a flat sign hung under the beam, facing the screen.
      var text = name.length > 18 ? name.slice(0, 17) + '…' : name;
      c.font = 'bold 9px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
      var tw = Math.min(150, Math.ceil(c.measureText(text).width) + 12), by = p.sy(0, 0, 8.6);
      c.fillStyle = 'rgba(30,34,48,0.35)'; c.fillRect(-tw / 2 + 1, by - 6, tw, 14);
      c.fillStyle = '#fbfaf5'; c.fillRect(-tw / 2, by - 7, tw, 14);
      c.strokeStyle = X.PAL.red; c.lineWidth = 1.2; c.strokeRect(-tw / 2 + 1, by - 6, tw - 2, 12);
      c.fillStyle = '#2a2d3a'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(text, 0, by + 0.5, 140);
    } };
  }

  // ------------------------------------------------------------------ drawers
  function pillar(ctx, el, x, y, sx, sy) {
    var topZ = el.z + (el.slope < 0 ? 0 : 1) - SLAB, g = M.surfaceZ(x + 0.5, y + 0.5), wz = M.waterZ(x, y);
    if (wz > g) g = wz;
    var hp = (topZ - g) * 8;
    if (hp < 3) return;
    // no pillar through a footpath, a ride or anything else that lies under the deck
    var els = M.elementsAt(x, y);
    for (var i = 0; els && i < els.length; i++) if (els[i].z < el.z && els[i].top > M.minZ(x, y)) return;      // (as track supports do)
    var y0 = sy - (topZ - el.z) * 8;
    ctx.fillStyle = '#c5cbd3'; ctx.fillRect(sx - 3, y0, 3, hp);
    ctx.fillStyle = '#8f96a0'; ctx.fillRect(sx, y0, 3, hp);
    ctx.fillStyle = '#7b828c'; ctx.fillRect(sx - 4.5, y0 + hp - 2, 9, 2.5);
  }
  function itemState(el) { return el.broken ? 2 : (el.item === 'bin' && el.fill >= P.BIN_CAP) ? 1 : 0; }
  // ---- below ground (32-paths.js: P.landClass). A tile in a CUTTING is drawn as a pit: the outline of
  // the tile on the land, in it the two far walls, the bed and the path. A TUNNEL tile is not drawn at
  // all (the engine hides what lies below the land; the underground view shows it); the tile outside
  // draws the mouth, an arch on the face of the hill or on the wall of its own pit, when that face
  // looks at the camera.
  var CZ = [0, 0, 0, 0], TQ = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  var EARTH = [X.PAL.earth, X.PAL.cliffRock, X.PAL.brick, X.PAL.timber];
  function earth(id) { var a = G.skins.resolve('path', 'earth'); return a[id] || a[0]; }
  G.skins.register('flat', {
    path: { tile: tileSpec, slope: slopeSpec, railing: railingSpec, item: itemSpec, litter: litterSpec, earth: EARTH, pillar: pillar, pit: drawPit, mouths: drawMouths },
    hut: { parkEntrance: gateSpec },
  });
  G.events.on('skinChanged', function () { tables = {}; });
  function tileQuad(view, x, y) {      // screen corners of the land of a tile: top, right, bottom, left; [8]: y of the top corner at height 0
    var rot = view.rot, tu = M.viewTu(x, y, rot), tv = M.viewTv(x, y, rot), ax = (tu - tv) * 32, ay = (tu + tv) * 16;
    M.cornersInto(y * M.W + x, CZ);
    TQ[0] = ax; TQ[1] = ay - CZ[rot] * 8;
    TQ[2] = ax + 32; TQ[3] = ay + 16 - CZ[(rot + 1) & 3] * 8;
    TQ[4] = ax; TQ[5] = ay + 32 - CZ[(rot + 2) & 3] * 8;
    TQ[6] = ax - 32; TQ[7] = ay + 16 - CZ[(rot + 3) & 3] * 8;
    TQ[8] = ay;
    return TQ;
  }
  function drawPit(view, ctx, x, y, floor) {
    var q = tileQuad(view, x, y), yf = q[8] - floor * 8, col = earth(M.edge[y * M.W + x]);
    var tx = q[0], ty = q[1], rx = q[2], ry = q[3], bx = q[4], by = q[5], lx = q[6], ly = q[7];
    ctx.save();
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(rx, ry); ctx.lineTo(bx, by); ctx.lineTo(lx, ly); ctx.closePath();
    ctx.fillStyle = X.shade(col, 0.5); ctx.fill();
    ctx.clip();
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(tx, ty); ctx.lineTo(tx, yf); ctx.lineTo(lx, yf + 16); ctx.closePath();
    ctx.fillStyle = X.shade(col, 0.62); ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(rx, ry); ctx.lineTo(rx, yf + 16); ctx.lineTo(tx, yf); ctx.closePath();
    ctx.fillStyle = X.shade(col, 0.8); ctx.fill();
    ctx.restore();
    // what is in the pit shows through its opening, and above its two camera-side edges
    ctx.save();
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly - 600); ctx.lineTo(rx, ry - 600); ctx.lineTo(rx, ry); ctx.lineTo(bx, by); ctx.closePath();
    ctx.clip();
  }
  // The mouths of the tunnels that tile (x, y) leads into: [half width along the edge (tiles), height (zu)] pairs.
  var MOUTH = [-0.33, 0, -0.33, 2.1, -0.24, 2.9, -0.1, 3.3, 0.1, 3.3, 0.24, 2.9, 0.33, 2.1, 0.33, 0];
  var FRAME = [-0.42, 0, -0.42, 2.3, -0.3, 3.35, -0.12, 3.8, 0.12, 3.8, 0.3, 3.35, 0.42, 2.3, 0.42, 0];
  var NOTCH = [-0.43, 0, -0.43, 0, -0.43, 0, -0.2, 0, 0.2, 0, 0.43, 0, 0.43, 0, 0.43, 0];
  function arch(view, ctx, pts, ex, ey, ax, ay, z) {
    ctx.beginPath();
    for (var k = 0; k < 16; k += 2) {
      var wx = ex + pts[k] * ax, wy = ey + pts[k] * ay, px = view.lx(wx, wy), py = view.ly(wx, wy, z + pts[k + 1]);
      if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
  }
  function drawMouths(view, ctx, el, x, y) {
    var con = el.con & 15, rot = view.rot;
    for (var d = 0; d < 4; d++) {
      if (!((con >> d) & 1)) continue;
      var vd = (d - rot) & 3;
      if (vd !== 0 && vd !== 3) continue;        // the face is turned away from the camera
      var nb = P.neighbour(x, y, el, d), nx = x + DX[d], ny = y + DY[d], cl = nb ? P.landClass(nb, nx, ny) : 0;
      if (!cl) continue;
      var ex = x + 0.5 + DX[d] * 0.5, ey = y + 0.5 + DY[d] * 0.5, ax = d & 1 ? 0 : 1, ay = d & 1 ? 1 : 0, z = P.exitZ(el, d);
      if (cl === P.CUT) {
        // a cutting begins behind this edge: a gap in the face of the bank, as wide as the path, open at the top
        var rim = Math.min(M.surfaceZ(ex + DX[d] * 0.02 + ax * 0.4, ey + DY[d] * 0.02 + ay * 0.4), M.surfaceZ(ex + DX[d] * 0.02 - ax * 0.4, ey + DY[d] * 0.02 - ay * 0.4)) - z;
        if (rim < 0.5) continue;
        NOTCH[3] = NOTCH[5] = NOTCH[7] = NOTCH[9] = NOTCH[11] = NOTCH[13] = rim;
        arch(view, ctx, NOTCH, ex, ey, ax, ay, z);
        ctx.fillStyle = X.shade(earth(M.edge[ny * M.W + nx]), 0.5); ctx.fill();
        continue;
      }
      arch(view, ctx, FRAME, ex, ey, ax, ay, z);
      ctx.fillStyle = '#aaa59b'; ctx.fill();
      ctx.strokeStyle = '#77736b'; ctx.lineWidth = 1; ctx.stroke();
      arch(view, ctx, MOUTH, ex, ey, ax, ay, z);
      ctx.fillStyle = '#1d1b22'; ctx.fill();
    }
  }
  function hasMouth(el, x, y) {
    var con = el.con & 15;
    for (var d = 0; con && d < 4; d++) {
      if (!((con >> d) & 1)) continue;
      var nx = x + DX[d], ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= M.W || ny >= M.H || P.exitZ(el, d) >= M.maxZ(nx, ny)) continue;      // (no hill there to go into)
      var nb = P.neighbour(x, y, el, d);
      if (nb && P.landClass(nb, nx, ny)) return true;
    }
    return false;
  }
  function drawPath(view, ctx, el, x, y, sx, sy) {
    var ug = M.inBounds(x, y) ? P.landClass(el, x, y) : 0;
    if (ug === P.CUT && !R.opt.underground) {
      G.skins.resolve('path', 'pit')(view, ctx, x, y, el.z);
      G.skins.resolve('path', 'mouths')(view, ctx, el, x, y);
      drawTile(view, ctx, el, x, y, sx, sy, 0);
      ctx.restore();
      return;
    }
    if (ug !== P.TUNNEL && !R.opt.underground && hasMouth(el, x, y)) G.skins.resolve('path', 'mouths')(view, ctx, el, x, y);
    drawTile(view, ctx, el, x, y, sx, sy, ug ? 0 : P.onGround(el, x, y) ? 0 : 1);
  }
  function drawTile(view, ctx, el, x, y, sx, sy, raised) {
    var rot = view.rot, con = el.con | 0, links = (con | (con >> 4)) & 15, si = styleNo(el.style);
    if (raised) {
      // view option "supports": hidden (0), see-through or as drawn (86-syswin.ui.js)
      var pa = R.partAlpha ? R.partAlpha('support') : 1, ga = ctx.globalAlpha;
      if (pa) { ctx.globalAlpha = ga * pa; G.skins.resolve('path', 'pillar')(ctx, el, x, y, sx, sy); ctx.globalAlpha = ga; }
    }
    if (el.slope < 0) {
      var e = rotMask(links, rot), cf = rotMask((con >> 8) & 15, rot), co = 0;
      if (el.kind !== 'queue') for (var c = 0; c < 4; c++) if (((e >> ((c + 3) & 3)) & 1) && ((e >> c) & 1) && !((cf >> c) & 1)) co |= 1 << c;
      view.blit(ctx, flatSprite(view, si, e, co, raised), sx, sy);
    } else {
      view.blit(ctx, slopeSprite(view, si, (el.slope - rot) & 3, ((links >> (el.slope ^ 2)) & 1) | (((links >> el.slope) & 1) << 1), raised), sx, sy);
    }
    if (el.lit || el.vom) view.blit(ctx, litterSprite(view, el.lit | 0, el.vom | 0, G.util.hash(x, y, 23) & 3), sx, sy - (el.slope < 0 ? 0 : 8));
    if (el.item && !TALL[el.item]) {
      var vs = (el.side - rot) & 3;
      if (vs === 0 || vs === 3) view.blit(ctx, itemSprite(view, el.item, vs, itemState(el)), sx, sy);
    } else if (el.item === 'noentry') view.blit(ctx, itemSprite(view, 'noentry.line', (el.side - rot) & 3, itemState(el)), sx, sy);
  }
  var TALL = { lamp: 1, sign: 1, board: 1, noentry: 1 };      // drawn in front of whoever walks on the tile
  // The wait a board shows, as text: seconds at normal speed like the ride window's queue time, the
  // longest of its rides; '' when no queue line begins there any more. Looked up twice a second.
  var boardCache = {};
  function boardText(x, y, z) {
    var k = x + ',' + y + ',' + z, e = boardCache[k], now = G.platform.now();
    if (e && now - e.at < 500 && now >= e.at) return e.text;
    var rows = P.boardAt(x, y, z), wait = -1;
    for (var i = 0; rows && i < rows.length; i++) if (rows[i].wait > wait) wait = rows[i].wait;
    boardCache[k] = e = { at: now, text: wait < 0 ? '' : String(Math.min(999, Math.round(wait / G.C.TICKS_PER_SEC))) };
    return e.text;
  }
  G.events.on('gameLoaded', function () { boardCache = {}; });
  function drawPathFront(view, ctx, el, x, y, sx, sy) {
    var kind = el.kind, rot = view.rot;
    if (el.item) {
      var vs = (el.side - rot) & 3;
      if (TALL[el.item] || vs === 1 || vs === 2) view.blit(ctx, itemSprite(view, el.item, vs, itemState(el)), sx, sy);
      if (el.item === 'board' && !el.broken && view.zoom >= 1) {
        var text = boardText(x, y, el.z);
        if (text) {
          // (the panel of the sprite: 24 x 15 px, its middle 21.5 px above the foot at the edge)
          var bx = sx + (DX[vs] - DY[vs]) * 32 * 0.36, by = sy + (DX[vs] + DY[vs]) * 16 * 0.36;
          ctx.font = 'bold 8px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = '#ffe58a';
          ctx.fillText(text, bx + 3.5, by - 21);
        }
      }
    }
    if (el.gate) {
      view.blit(ctx, gateSprite(view, (((el.gd | 0) - rot) & 1) === 0, G.park.name(), !G.park.isOpen()), sx, sy);
      return;
    }
    var raised = P.onGround(el, x, y) || (M.inBounds(x, y) && P.landClass(el, x, y)) ? 0 : 1;
    if (!raised && kind !== 'queue') return;
    var con = el.con | 0, links = (con | (con >> 4)) & 15, e, vsl = -1;
    if (el.slope < 0) e = rotMask(links, rot);
    else { vsl = (el.slope - rot) & 3; e = (((links >> el.slope) & 1) << vsl) | (((links >> (el.slope ^ 2)) & 1) << (vsl ^ 2)); }
    if ((e & 6) === 6) return;
    view.blit(ctx, frontSprite(view, styleNo(el.style), e, vsl, raised), sx, sy);
  }
  // Only a path lying exactly on the land is a floor; decks and ramps on
  // supports stay in painter order (things can be under and beside them).
  R.registerElementDrawer('path', {
    draw: drawPath, drawFront: drawPathFront, category: 'path',
    floor: function (el, x, y) { return P.onGround(el, x, y) && !hasMouth(el, x, y); },      // (a mouth stands on the face of the next tile)
  });
  G.events.on('lang', function () { G.sprites.clear('path.gate:'); });

  // -------------------------------------------------------------------- tools
  // run: tiles of the stroke being dragged in the piece-by-piece mode (1: the next piece only); below: the
  // underground view was switched on by the tool (the piece to be built lies in a tunnel)
  var ui = { mode: 'ground', kind: 'path', style: { path: 'tarmac', queue: 'queueBlue' }, item: 'bench', cur: null, slope: 0, dir: 0, trail: [], run: 1, below: false };
  var stroke = null;            // {armed: began on the cursor, moved} while the button is down in that mode
  var RUN_MAX = 48;
  var hover = null, last = null;
  // The queue tile laid (or clicked on) just before: a queue line built click
  // by click, or in several drags, goes on from there as one drag would.
  // Without it a tile clicked beside a footpath joins that footpath and the
  // next tile of the line cannot join the line (P.place, `from`).
  var prev = null;
  function fromPrev(x, y) {
    if (!prev || G.content.get('path', curStyle()).kind !== 'queue') return undefined;
    for (var d = 0; d < 4; d++) if (x + DX[d] === prev.x && y + DY[d] === prev.y) return d;
    return undefined;
  }
  function notePrev(x, y) {
    var el = P.at(x, y);
    prev = el && el.kind === 'queue' ? { x: x, y: y } : null;
  }
  var OKF = 'rgba(80,220,140,0.28)', OKL = '#2fbf71', BADF = 'rgba(240,70,60,0.30)', BADL = '#e0443c';

  function curStyle() {
    var id = ui.style[ui.kind];
    if (!G.content.available('path', id)) {
      var l = P.styles(ui.kind);
      if (l.length) id = ui.style[ui.kind] = l[0].id;
    }
    return id;
  }
  function ghostEl(z, slope, con) {
    var def = G.content.get('path', curStyle()) || FALLBACK;
    return { t: 'path', z: z, top: z + (slope < 0 ? 4 : 6), kind: def.kind, style: def.id, slope: slope, con: con | 0 };
  }
  // The underground view comes on by itself while the piece to be built lies in a tunnel (it could not be
  // seen otherwise) and goes off again when the cursor is back in the open.
  function seeBelow(deep) {
    if (deep && !R.getOption('underground')) { R.setOption('underground', true); ui.below = true; }
    else if (!deep && ui.below) { R.setOption('underground', false); ui.below = false; }
  }
  /** The path element under the pointer (a raised one if it is hit), else the lowest in the tile. */
  function pathUnder(p) {
    if (!p.onMap) return null;
    var hit = p.pick ? p.pick({ entities: false }) : null;
    if (hit && hit.type === 'element' && hit.el.t === 'path') return { x: hit.x, y: hit.y, el: hit.el };
    var el = P.at(p.x, p.y);
    return el ? { x: p.x, y: p.y, el: el } : null;
  }
  function piece(z) {
    var c = ui.cur;
    if (z === undefined) z = c.z;
    if (ui.slope > 0) return { z: z, slope: c.dir, nz: z + 2 };
    if (ui.slope < 0) return { z: z - 2, slope: c.dir ^ 2, nz: z - 2 };
    return { z: z, slope: -1, nz: z };
  }
  // The pieces of a stroke: n tiles from the cursor along its heading, each going on where the last ends
  // (level: a bridge or a tunnel at the height of the cursor; up or down: a ramp).
  function pieces(n) {
    var c = ui.cur, out = [], z = c.z, x = c.x, y = c.y;
    for (var k = 0; k < n; k++) {
      var pc = piece(z);
      out.push({ x: x, y: y, z: pc.z, slope: pc.slope, nz: pc.nz, args: { x: x, y: y, z: pc.z, slope: pc.slope, style: curStyle(), from: c.dir ^ 2 } });
      z = pc.nz; x += DX[c.dir]; y += DY[c.dir];
    }
    return out;
  }
  function preview(p) {
    var a, r, t;
    if (ui.mode === 'build') {
      if (!ui.cur) return p && p.onMap ? { result: null, ghosts: [], mark: { x: p.x, y: p.y } } : null;
      // one piece, or the whole stroke: one result with the sum of the costs (the first refusal stands for all)
      var c = ui.cur, list = pieces(Math.max(1, ui.run)), gh = [], marks = [], total = 0, deep = 0, bad = null, cleared = [], clearCost = 0;
      for (var k = 0; k < list.length; k++) {
        var q = list[k];
        r = M.inBounds(q.x, q.y) ? P.place(q.args, { test: true }) : G.fail('err.offMap');
        var no = !r.ok && r.err !== 'path.err.already';
        if (no) { bad = r; if (k) { marks.push({ x: q.x, y: q.y, z: q.z + (q.slope < 0 ? 0 : 1), dir: c.dir, bad: true }); break; } }
        if (r.ok) { total += r.cost; if (r.ug > deep) deep = r.ug; if (r.cleared) { cleared = cleared.concat(r.cleared); clearCost += r.clearCost || 0; } }
        marks.push({ x: q.x, y: q.y, z: q.z + (q.slope < 0 ? 0 : 1), dir: k === list.length - 1 || !r.ok ? c.dir : undefined, bad: !r.ok && r.err !== 'path.err.already' });
        if (M.inBounds(q.x, q.y) && q.z >= 0 && r.ok) gh.push({ x: q.x, y: q.y, el: ghostEl(q.z, q.slope, (1 << (c.dir ^ 2)) | (k < list.length - 1 ? 1 << c.dir : 0)) });
      }
      var res = bad || (list.length === 1 ? r : { ok: true, cost: total, ug: deep, cleared: cleared, clearCost: clearCost });
      if (!bad && list.length === 1 && !r.ok) res = r;
      return { list: list, result: res, ug: deep, n: list.length, mark: marks[0], marks: marks, ghosts: gh };
    }
    if (!p || !p.onMap) return null;
    if (ui.mode === 'ground') {
      a = { x: p.x, y: p.y, style: curStyle(), from: fromPrev(p.x, p.y) };
      r = P.place(a, { test: true });
      return { act: P.place, args: a, result: r, mark: { x: p.x, y: p.y }, ghosts: r.ok ? [{ x: p.x, y: p.y, el: ghostEl(r.z, r.slope, 0) }] : [] };
    }
    t = pathUnder(p);
    if (ui.mode === 'remove') {
      a = t ? { x: t.x, y: t.y, z: t.el.z } : { x: p.x, y: p.y };
      var act = t && t.el.item ? P.removeItem : P.remove;
      return { act: act, args: a, result: act(a, { test: true }), ghosts: [], mark: t ? { x: t.x, y: t.y, z: t.el.z + (t.el.slope < 0 ? 0 : 1) } : { x: p.x, y: p.y } };
    }
    // item
    a = t ? { x: t.x, y: t.y, z: t.el.z, item: ui.item, side: t.x === p.x && t.y === p.y ? p.edge : undefined } : { x: p.x, y: p.y, item: ui.item };
    r = P.placeItem(a, { test: true });
    var gh = [];
    if (r.ok) {
      var g = G.util.clone(t.el);
      g.item = ui.item; g.side = r.side;
      gh.push({ x: t.x, y: t.y, el: g });
    }
    return { act: P.placeItem, args: a, result: r, ghosts: gh, mark: t ? { x: t.x, y: t.y, z: t.el.z } : { x: p.x, y: p.y } };
  }
  function refresh(p) {
    hover = preview(p === undefined ? G.input.pointer() : p);
    seeBelow(!!hover && ui.mode === 'build' && hover.ug === P.TUNNEL);
    if (!hover) { R.clearGhosts(); G.tools.setTip(null); return; }
    R.setGhosts(hover.ghosts);
    var r = hover.result;
    if (!r) G.tools.setTip(G.t('path.tip.start'), 'info');
    else if (r.ok) G.tools.showCost(r, (hover.n > 1 ? ' · ' + G.t('path.run.n', { n: hover.n }) : '') + (hover.ug === P.TUNNEL ? ' · ' + G.t('path.ug.tunnel') : hover.ug === P.CUT ? ' · ' + G.t('path.ug.cut') : ''));
    else if (r.err === 'path.err.already' || (ui.mode === 'remove' && r.err === 'err.nothingHere')) G.tools.setTip(null);
    else G.tools.setTip(G.tErr(r), 'error');
  }
  function commit() {
    if (!hover || !hover.act) return null;
    var r = hover.act(hover.args);
    if (!r.ok && r.err !== 'path.err.already' && r.err !== 'err.nothingHere') UI.toastResult(r);
    return r;
  }
  // ---- raised paths: a cursor that is extended piece by piece
  function startAt(p) {
    var t = pathUnder(p), dir = ui.dir;
    if (t) {
      if (t.x === p.x && t.y === p.y) dir = p.edge;
      if (P.exitZ(t.el, dir) < 0) dir = t.el.slope >= 0 ? t.el.slope : (t.el.gd | 0);
      ui.cur = { x: t.x + DX[dir], y: t.y + DY[dir], z: P.exitZ(t.el, dir), dir: dir };
    } else {
      var z = M.maxZ(p.x, p.y), wz = M.waterZ(p.x, p.y);
      if (wz > z) z = wz + (wz & 1);
      ui.cur = { x: p.x, y: p.y, z: z, dir: dir };
    }
    ui.dir = dir; ui.trail = []; ui.slope = 0;
    refresh();
    UI.invalidate();
  }
  // Build the piece in preview, or every piece of the stroke; the cursor goes on behind the last one built.
  function buildStep() {
    if (ui.mode !== 'build' || !ui.cur) return;
    refresh();
    var list = hover && hover.list ? hover.list : [], c = ui.cur;
    for (var k = 0; k < list.length; k++) {
      var q = list[k], r = P.place(q.args);
      if (!r.ok && r.err !== 'path.err.already') { UI.toastResult(r); break; }
      if (r.ok) ui.trail.push({ x: q.x, y: q.y, z: r.z, cur: c });
      c = ui.cur = { x: q.x + DX[c.dir], y: q.y + DY[c.dir], z: q.nz, dir: c.dir };
    }
    ui.run = 1;
    refresh();
    UI.invalidate();
  }
  // The stroke follows the pointer: as many tiles as it is away from the cursor along the heading; a level
  // stroke takes its heading from the drag, a ramp keeps the one it has (its foot faces the path it starts at).
  function dragRun(p) {
    var c = ui.cur;
    if (!c || !stroke) return;
    var q = p.atHeight(c.z), dx = q.x - c.x, dy = q.y - c.y;
    if (dx || dy) stroke.moved = true;
    if (ui.slope === 0 && (dx || dy)) c.dir = ui.dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    var n = dx * DX[c.dir] + dy * DY[c.dir] + 1;
    ui.run = Math.max(stroke.armed || !stroke.moved ? 1 : 0, Math.min(RUN_MAX, n));
    refresh();
    UI.invalidate();
  }
  function lift(n) {
    if (!ui.cur) return;
    ui.cur.z = Math.max(0, Math.min(G.C.MAX_Z - 4, ui.cur.z + 2 * n));
    refresh();
    UI.invalidate();
  }
  function buildUndo() {
    var t = ui.trail.pop();
    if (!t) return;
    P.remove({ x: t.x, y: t.y, z: t.z });
    ui.cur = t.cur;
    refresh();
    UI.invalidate();
  }
  function turn(n) {
    if (!ui.cur) { ui.dir = (ui.dir + n) & 3; return; }
    ui.cur.dir = ui.dir = (ui.cur.dir + n) & 3;
    refresh();
  }
  function setSlope(s) { ui.slope = s; refresh(); UI.invalidate(); }

  var tool = {
    id: 'paths',
    window: 'paths',        // the tool rule (73-input.ui.js): tool and window open and close together
    cursor: 'crosshair',
    onHover: function (p) { refresh(p); },
    onDown: function (p) {
      if (ui.mode === 'build') {
        // a press on the cursor builds on release: the piece, or the stroke it was dragged out to; a press
        // elsewhere moves the cursor there, and a drag from it lays a stroke as well
        var c = ui.cur, q = c && hover && hover.mark ? p.atHeight(hover.mark.z) : null;
        ui.run = 1;
        if (c && q && q.x === c.x && q.y === c.y) stroke = { armed: true, moved: false };
        else if (p.onMap) { startAt(p); stroke = { armed: false, moved: false }; }
        return;
      }
      if (!p.onMap) return;
      refresh(p);
      commit();
      last = { x: p.x, y: p.y };
      if (ui.mode === 'ground') notePrev(p.x, p.y); else prev = null;
      refresh(p);
    },
    onDrag: function (p) {
      if (ui.mode === 'build') { dragRun(p); return; }
      if (ui.mode === 'item' || !p.onMap || !last) { refresh(p); return; }
      var guard = 0;
      while ((last.x !== p.x || last.y !== p.y) && guard++ < 96) {
        var dx = p.x - last.x, dy = p.y - last.y, d = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
        last = { x: last.x + DX[d], y: last.y + DY[d] };
        var r = ui.mode === 'ground' ? P.place({ x: last.x, y: last.y, style: curStyle(), from: d ^ 2 }) : P.remove({ x: last.x, y: last.y });
        if (!r.ok && r.err === 'err.noMoney') { UI.toastResult(r); last = null; break; }
        // a tile the stroke could not take (a tree in the way, water, a slope) says so where it is:
        // a street with a silent gap in it is a street guests cannot walk
        if (!r.ok && ui.mode === 'ground' && r.err !== 'path.err.already') {
          UI.floatText({ x: last.x + 0.5, y: last.y + 0.5 }, G.tErr(r), { color: '#ffb4a8', life: 2600 });
          G.sfx('ui.error');
        }
        if (ui.mode === 'ground') notePrev(last.x, last.y); else prev = null;
      }
      refresh(p);
    },
    onUp: function () {
      last = null;
      if (ui.mode === 'build' && stroke) {
        var go = (stroke.armed || stroke.moved) && ui.run >= 1;
        stroke = null;
        if (go) buildStep(); else { ui.run = 1; refresh(); }
      }
    },
    // A right-click on a footpath or queue line removes that tile (in the
    // furniture mode: the bench, bin or lamp on it); anywhere else, and while
    // a raised path is being laid, it puts the tool away as usual.
    onRightClick: function (p) {
      if (!p || !p.onMap || ui.mode === 'build') return false;
      var r;
      if (ui.mode === 'item') {
        if (!P.itemAt(p.x, p.y)) return false;
        r = P.removeItem({ x: p.x, y: p.y });
      } else {
        if (!P.at(p.x, p.y)) return false;
        r = P.remove({ x: p.x, y: p.y });
      }
      if (!r.ok) UI.toastResult(r);
      prev = null;
      refresh(p);
      return true;
    },
    onKey: function (ev) {
      if (ui.mode !== 'build') return false;
      var k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (k === 'Enter') { buildStep(); return true; }
      if (k === 'Backspace') { if (!ev.repeat) buildUndo(); return true; }
      if (ev.repeat) return k === 'r' || k === 't' || k === 'f' || k === 'v';
      if (k === 'r') { turn(1); return true; }
      if (k === 't') { setSlope(1); return true; }
      if (k === 'f') { setSlope(0); return true; }
      if (k === 'v') { setSlope(-1); return true; }
      return false;
    },
    onCancel: function () { hover = null; last = null; prev = null; ui.cur = null; ui.trail = []; ui.run = 1; stroke = null; seeBelow(false); },
    drawOverlay: function (view, ctx) {
      if (!hover || !hover.mark) return;
      var m = hover.mark, ok = !hover.result || hover.result.ok, quiet = hover.result && (hover.result.err === 'path.err.already' || hover.result.err === 'err.nothingHere');
      var fill = ok ? OKF : quiet ? 'rgba(255,255,255,0.12)' : BADF, line = ok ? OKL : quiet ? '#ffffff' : BADL;
      if (ui.mode === 'remove' && ok) { fill = 'rgba(240,150,60,0.30)'; line = '#f28a2e'; }
      if (m.z === undefined) view.markTile(ctx, m.x, m.y, fill, line, 2);
      else view.markFlat(ctx, m.x, m.y, m.z, fill, line, 2);
      for (var k = 1; hover.marks && k < hover.marks.length; k++) {      // the rest of a stroke
        var mk = hover.marks[k];
        view.markFlat(ctx, mk.x, mk.y, mk.z, mk.bad ? BADF : fill, mk.bad ? BADL : line, 1.5);
        if (mk.dir !== undefined) m = mk;
      }
      if (m.dir !== undefined) {
        // heading arrow of the construction cursor
        var cx = m.x + 0.5, cy = m.y + 0.5, ex = cx + DX[m.dir] * 0.42, ey = cy + DY[m.dir] * 0.42, sx = DX[(m.dir + 1) & 3] * 0.16, sy = DY[(m.dir + 1) & 3] * 0.16;
        var bx = cx + DX[m.dir] * 0.12, by = cy + DY[m.dir] * 0.12;
        ctx.beginPath();
        ctx.moveTo(view.lx(ex, ey), view.ly(ex, ey, m.z));
        ctx.lineTo(view.lx(bx + sx, by + sy), view.ly(bx + sx, by + sy, m.z));
        ctx.lineTo(view.lx(bx - sx, by - sy), view.ly(bx - sx, by - sy, m.z));
        ctx.closePath();
        ctx.fillStyle = '#ffffff'; ctx.fill();
        ctx.strokeStyle = 'rgba(30,34,48,0.7)'; ctx.lineWidth = 1; ctx.stroke();
      }
    },
  };
  function setMode(m) {
    ui.mode = m;
    ui.cur = null; ui.trail = []; last = null; prev = null; ui.run = 1; stroke = null;
    if (!G.tools.isActive('paths')) G.tools.activate(tool);
    refresh();
    UI.invalidate();
  }

  // ------------------------------------------------------------------- window
  function styleButton(def) {
    var sw = h('span', { style: { display: 'inline-block', width: '14px', height: '14px', borderRadius: '3px', background: def.col, border: '2px solid ' + def.kerb, flex: 'none' } });
    var b = h('button.w-btn.small', {
      style: { width: '100%', justifyContent: 'flex-start', gap: '8px', marginBottom: '3px' },
      on: { click: function () { ui.style[def.kind] = def.id; refresh(); UI.invalidate(); } },
    }, sw, h('span', { text: G.t(def.nameKey) }), h('span', { style: { marginLeft: 'auto', opacity: '0.8' }, text: G.fmt.money(def.cost) }));
    UI.bind(function () {
      b.style.display = def.kind === ui.kind && G.content.available('path', def.id) ? '' : 'none';
      b.classList.toggle('primary', ui.style[def.kind] === def.id);
    });
    return b;
  }
  function section(modes, children) {
    var el = h('div', null, children);
    UI.bind(function () { el.style.display = modes.indexOf(ui.mode) >= 0 ? '' : 'none'; });
    return el;
  }
  var winDef = {
    id: 'paths', title: 'path.win.title', icon: 'path', w: 352,
    build: function (body) {
      body.appendChild(W.tabs({
        tabs: [{ id: 'ground', label: 'path.mode.ground', icon: 'path', tip: 'path.mode.ground.tip' }, { id: 'build', label: 'path.mode.build', icon: 'up', tip: 'path.mode.build.tip' },
          { id: 'item', label: 'path.mode.item', icon: 'bench', tip: 'path.mode.item.tip' }, { id: 'remove', label: 'path.mode.remove', icon: 'bulldoze', tip: 'path.mode.remove.tip' }],
        get: function () { return G.tools.isActive('paths') ? ui.mode : null; },
        set: setMode,
      }));
      body.appendChild(section(['ground', 'build'], [
        W.tabs({
          tabs: [{ id: 'path', label: 'path.kind.path', icon: 'path' }, { id: 'queue', label: 'path.kind.queue', icon: 'queue' }],
          get: function () { return ui.kind; },
          set: function (k) { ui.kind = k; refresh(); UI.invalidate(); },
        }),
        h('div', { style: { marginTop: '6px' } }, G.content.list('path').map(styleButton)),
      ]));
      body.appendChild(section(['build'], [
        W.group('path.build.title',
          W.row(
            W.iconButton({ icon: 'rotCCW', tip: 'path.build.turn', onClick: function () { turn(-1); } }),
            W.iconButton({ icon: 'rotCW', tip: 'path.build.turn', onClick: function () { turn(1); } }),
            W.label(function () { return G.t('path.build.heading', { dir: G.t('path.dir.' + (ui.cur ? ui.cur.dir : ui.dir)) }); }),
            W.spacer(),
            W.label(function () {
              if (!ui.cur) return '';
              var d = M.inBounds(ui.cur.x, ui.cur.y) ? ui.cur.z - M.minZ(ui.cur.x, ui.cur.y) : 0;
              return G.t(d < 0 ? 'path.build.depth' : 'path.build.height', { n: Math.abs(d) * G.C.ZU_M });
            }, 'soft')),
          W.tabs({
            tabs: [{ id: -1, label: 'path.build.down', icon: 'down' }, { id: 0, label: 'path.build.level', icon: 'right' }, { id: 1, label: 'path.build.up', icon: 'up' }],
            get: function () { return ui.slope; }, set: setSlope,
          }),
          W.row(
            W.button({ label: 'path.build.go', icon: 'plus', primary: true, disabled: function () { return !ui.cur; }, onClick: buildStep }),
            W.button({ label: 'path.build.undo', icon: 'left', small: true, disabled: function () { return !ui.trail.length; }, onClick: buildUndo }),
            W.spacer(),
            W.iconButton({ icon: 'down', tip: 'path.build.lower', disabled: function () { return !ui.cur; }, onClick: function () { lift(-1); } }),
            W.iconButton({ icon: 'up', tip: 'path.build.higher', disabled: function () { return !ui.cur; }, onClick: function () { lift(1); } }))),
      ]));
      body.appendChild(section(['item'], [
        W.tabs({
          tabs: G.content.list('pathItem').map(function (d) { return { id: d.id, icon: ITEM_ICON[d.id] || d.id, tip: d.nameKey }; }),
          get: function () { return ui.item; },
          set: function (id) { ui.item = id; refresh(); UI.invalidate(); },
        }),
        h('div.w-kv', null,
          UI.bindText(h('span.w-kv-k'), function () { var d = G.content.get('pathItem', ui.item); return d ? G.t(d.nameKey) : ''; }),
          UI.bindText(h('span.w-kv-v'), function () { var d = G.content.get('pathItem', ui.item); return d ? G.fmt.money(d.cost) : ''; })),
      ]));
      body.appendChild(UI.bindText(h('div.w-note', { style: { marginTop: '6px' } }), function () {
        return G.t(ui.mode === 'item' && (ui.item === 'sign' || ui.item === 'board' || ui.item === 'noentry') ? 'path.hint.item.' + ui.item : 'path.hint.' + ui.mode);
      }));
    },
  };
  var ITEM_ICON = { bin: 'trash', sign: 'signpost', board: 'waitBoard' };
  G.icons.register('noentry', '<circle cx="12" cy="12" r="8"/><path d="M7.5 12h9"/>');
  G.icons.register('signpost', '<path d="M12 3v18"/><path d="M12 5h6l2 2-2 2h-6z"/><path d="M12 11H6l-2 2 2 2h6z"/>');
  G.icons.register('waitBoard', '<rect x="4" y="5" width="16" height="10" rx="1.5"/><path d="M8 15v5M16 15v5"/><circle cx="9" cy="10" r="2"/><path d="M9 9v1l.8.5M14 9h3M14 11.5h3"/>');

  // ----------------------------------------------------- signs: what they say
  // A click on a signpost or a queue-time board (no tool active) opens a small window: the rides a
  // signpost shows the way to, or the line and the wait of the ride whose queue a board stands at.
  var insp = null;              // {x, y, z, item}
  function inspEl() {
    var el = insp ? P.at(insp.x, insp.y, insp.z) : null;
    return el && el.item === insp.item ? el : null;
  }
  function rideName(id) { var Rd = G.rides, r = Rd && Rd.get(id); return r ? G.tv(Rd.nameOf(r)) : ''; }
  function showRide(id) {
    var Rd = G.rides, r = Rd && Rd.get(id), c = r ? Rd.centre(r) : null;
    if (c) UI.goTo(c.x, c.y, c.z);
    if (r && Rd.ui && Rd.ui.open) Rd.ui.open(id);
  }
  function rideRow(id, right) {
    return h('button.w-btn.small', {
      style: { width: '100%', justifyContent: 'flex-start', gap: '8px', marginBottom: '3px' }, tip: 'path.sign.rideTip',
      on: { click: function () { showRide(id); } },
    }, G.icons.el('ride.list', 14), UI.bindText(h('span'), function () { return rideName(id); }),
    right ? UI.bindText(h('span', { style: { marginLeft: 'auto', opacity: '0.85' } }), right) : null);
  }
  function secs(ticks) { return Math.round(ticks / G.C.TICKS_PER_SEC); }
  var inspDef = {
    id: 'path.sign', icon: 'signpost', w: 286,
    title: function () { return G.t(insp && insp.item === 'board' ? 'path.item.board' : 'path.item.sign'); },
    build: function (body) {
      var el = inspEl();
      if (!el) return;
      var board = insp.item === 'board', list = h('div'), shown = null;
      body.appendChild(UI.bindText(h('div.w-note', { style: { marginBottom: '6px' } }), function () {
        var e = inspEl();
        return e && e.broken ? G.t('path.sign.broken') : G.t(board ? 'path.board.note' : 'path.sign.note');
      }));
      body.appendChild(list);
      // the rows are rebuilt only when the set of rides changes; their figures follow by themselves
      UI.bind(function () {
        var e = inspEl(), ids = [];
        if (e && !e.broken) ids = board ? (P.boardAt(insp.x, insp.y, insp.z) || []).map(function (r) { return r.id; }) : (G.guests && G.guests.signRides ? G.guests.signRides(insp.x, insp.y, insp.z) : []);
        var key = ids.join(',') + '|' + (e && e.broken ? 1 : 0);
        if (key === shown) return;
        shown = key;
        list.textContent = '';
        if (!ids.length) { list.appendChild(h('div.w-note', { text: G.t(e && e.broken ? 'path.sign.none.broken' : board ? 'path.board.none' : 'path.sign.none') })); return; }
        ids.forEach(function (id) {
          list.appendChild(rideRow(id, board ? function () {
            var rows = P.boardAt(insp.x, insp.y, insp.z) || [], r = null;
            for (var i = 0; i < rows.length; i++) if (rows[i].id === id) r = rows[i];
            return r ? G.t('path.board.wait', { n: secs(r.wait), line: r.line, room: r.room }) : '';
          } : null));
        });
      });
      body.appendChild(W.button({
        icon: 'trash', danger: true,
        label: function () {
          var r = inspEl() ? P.removeItem({ x: insp.x, y: insp.y, z: insp.z }, { test: true }) : null;
          return r && r.ok && r.cost < 0 ? G.t('path.sign.remove', { amount: G.fmt.money(-r.cost) }) : G.t('path.sign.removeFree');
        },
        onClick: function () {
          if (!inspEl()) return;
          var r = UI.toastResult(P.removeItem({ x: insp.x, y: insp.y, z: insp.z }));
          if (r.ok) UI.closeWindow('path.sign');
        },
      }));
    },
    update: function (win) { if (!inspEl()) win.close(); },
    onClose: function () { insp = null; R.removeOverlay('path.sign'); },
  };
  function drawInspected(view, ctx) {
    if (!view.main || !inspEl()) return;
    view.markFlat(ctx, insp.x, insp.y, insp.z, 'rgba(255,255,255,0.16)', '#ffffff', 1.5);
  }
  /** Open the window of the signpost or queue-time board on path tile (x, y, z). */
  function inspect(x, y, z) {
    var el = P.at(x, y, z);
    if (!el || (el.item !== 'sign' && el.item !== 'board')) return null;
    insp = { x: x, y: y, z: el.z, item: el.item };
    R.addOverlay('path.sign', drawInspected, 40);
    var w = UI.getWindow('path.sign');
    if (w) { w.rebuild(); w.focus(); return w; }
    return UI.openWindow(inspDef);
  }
  P.ui.inspect = inspect;
  // (paths are no pick targets of their own: a click that hit nothing else is looked up here)
  G.events.on('worldClick', function (target) {
    if ((target && target.type !== 'tile') || G.tools.active) return;
    var hit = pathUnder(G.input.pointer());
    if (hit && (hit.el.item === 'sign' || hit.el.item === 'board')) inspect(hit.x, hit.y, hit.el.z);
  });

  // ... and the pointer says so: a hand over a signpost or a board that a click would open (the engine has
  // just set the pointer for what its own pick found: nothing, or it would have passed a target).
  G.events.on('worldHover', function (target) {
    if (target || G.tools.active || !G.input.canvas) return;
    var hit = pathUnder(G.input.pointer());
    if (hit && (hit.el.item === 'sign' || hit.el.item === 'board')) G.input.canvas.style.cursor = 'pointer';
  });

  function toggle() {
    if (UI.getWindow('paths')) { UI.closeWindow('paths'); return; }
    UI.openWindow(winDef);
    setMode(ui.mode === 'remove' ? 'ground' : ui.mode);
  }
  P.openWindow = function (mode) {
    UI.openWindow(winDef);
    setMode(mode || 'ground');
  };

  var keyFree = !G.keys.list().some(function (s) { return s.key === 'p'; });
  UI.toolbar.add({
    id: 'paths', group: 'build', order: 20, icon: 'path', tip: 'path.win.title', key: keyFree ? 'p' : undefined,
    onClick: toggle,
    active: function () { return !!UI.getWindow('paths') || G.tools.isActive('paths'); },
  });
  if (keyFree) G.keys.register({ id: 'paths', key: 'p', label: 'path.win.title', fn: toggle });
  // keys the tool handles itself (onKey above), for the shortcut list
  G.keys.note({ id: 'path.build', keys: ['Enter', 'Backspace', 't', 'f', 'v'], label: 'path.key.build', tool: 'path.win.title' });
  G.events.on('gameLoaded', function () { ui.cur = null; ui.trail = []; hover = null; last = null; prev = null; ui.run = 1; stroke = null; ui.below = false; });

  G.i18n.add({
    en: {
      'path.win.title': 'Footpaths',
      'path.key.build': 'build the next raised piece, undo it, and choose slope up, level or down',
      'path.mode.ground': 'Lay', 'path.mode.build': 'Raise', 'path.mode.item': 'Items', 'path.mode.remove': 'Remove',
      'path.mode.ground.tip': 'Lay paths on the land: click or drag', 'path.mode.build.tip': 'Build bridges, ramps, raised paths and tunnels: piece by piece, or a whole stretch by dragging',
      'path.mode.item.tip': 'Place benches, litter bins, lamps, signposts and no-entry signs', 'path.mode.remove.tip': 'Remove paths and path items',
      'path.kind.path': 'Footpath', 'path.kind.queue': 'Queue line',
      'path.build.title': 'Next piece', 'path.build.turn': 'Turn the heading (R)', 'path.build.heading': 'Heading {dir}', 'path.build.height': '{n#len1} above ground', 'path.build.depth': '{n#len1} below ground',
      'path.build.lower': 'Lower the starting height', 'path.build.higher': 'Raise the starting height',
      'path.run.n': '{n} pieces', 'path.ug.tunnel': 'in a tunnel', 'path.ug.cut': 'in a cutting',
      'path.build.down': 'Down', 'path.build.level': 'Level', 'path.build.up': 'Up',
      'path.build.go': 'Build piece', 'path.build.undo': 'Undo',
      'path.dir.0': 'north', 'path.dir.1': 'east', 'path.dir.2': 'south', 'path.dir.3': 'west',
      'path.item.cost': 'Price',
      'path.tip.start': 'Click a path end or the land to start',
      'path.hint.ground': 'Click or drag over the land. Paths follow even slopes. Queue lines link to the tile laid before them. A right-click on a path removes that tile.',
      'path.hint.build': 'Click where to start, then extend piece by piece: Enter or a click on the preview builds, R turns, T / F / V choose up, level or down, Backspace undoes. Drag from the preview to lay a whole bridge or ramp in one stroke. A piece that meets a hill goes into it: in a cutting, or in a tunnel where the hill is high enough.',
      'path.hint.item': 'Click a flat footpath tile. The item goes to the free side nearest the pointer. A right-click on an item removes it.',
      'path.hint.remove': 'Click or drag over paths. An item is removed before its path.',
      'path.hint.item.sign': 'Click a flat footpath tile. Guests who pass a signpost learn of the nearest rides they cannot see from there, and a guest who has lost his way finds it again. Click a signpost that stands to read it.',
      'path.hint.item.noentry': 'Click a footpath tile near the side guests are not to enter it from. They may still leave the tile that way, and staff take no notice. A sign that would shut guests in or cut part of the park off is refused.',
      'path.hint.item.board': 'Click the footpath tile where a queue line begins. The board shows the wait: guests no longer walk up to a line that is too long for them, and they put up with a longer one.',
      'path.sign.note': 'Guests who pass learn of these rides, which they cannot see from here:',
      'path.sign.none': 'Every ride these footpaths lead to can be seen from here.',
      'path.sign.broken': 'Smashed. It tells the guests nothing until a handyman has mended it.', 'path.sign.none.broken': 'Nothing to read.',
      'path.sign.rideTip': 'Go to this ride',
      'path.sign.remove': 'Remove (refund {amount})', 'path.sign.removeFree': 'Remove',
      'path.board.note': 'The wait at the end of this queue line, for everybody to see:',
      'path.board.none': 'No queue line begins here any more.',
      'path.board.wait': '{n} s · {line} of {room} in line',
    },
    zh: {
      'path.win.title': '步道',
      'path.key.build': '高架模式下建造下一段、撤销，以及选择上坡、水平或下坡',
      'path.mode.ground': '铺设', 'path.mode.build': '架高', 'path.mode.item': '物件', 'path.mode.remove': '拆除',
      'path.mode.ground.tip': '在地面铺设步道：点击或拖动', 'path.mode.build.tip': '建造桥、坡道、高架步道和隧道：逐段建造，或拖动一次铺好一整段',
      'path.mode.item.tip': '放置长椅、垃圾桶、路灯和指示牌', 'path.mode.remove.tip': '拆除步道和步道物件',
      'path.kind.path': '步道', 'path.kind.queue': '排队道',
      'path.build.title': '下一段', 'path.build.turn': '转向 (R)', 'path.build.heading': '朝{dir}', 'path.build.height': '离地 {n#len1}', 'path.build.depth': '地下 {n#len1}',
      'path.build.lower': '降低起点高度', 'path.build.higher': '升高起点高度',
      'path.run.n': '{n} 段', 'path.ug.tunnel': '隧道内', 'path.ug.cut': '路堑内',
      'path.build.down': '下坡', 'path.build.level': '水平', 'path.build.up': '上坡',
      'path.build.go': '建造这一段', 'path.build.undo': '撤销',
      'path.dir.0': '北', 'path.dir.1': '东', 'path.dir.2': '南', 'path.dir.3': '西',
      'path.item.cost': '价格',
      'path.tip.start': '点击步道尽头或地面来选择起点',
      'path.hint.ground': '在地面上点击或拖动。步道会顺着均匀的坡面铺设；排队道会与上一格相连。在步道上单击右键可拆除这一格。',
      'path.hint.build': '先点击起点，再逐段延伸：按 Enter 或点击预览即可建造，R 转向，T / F / V 选择上坡、水平或下坡，Backspace 撤销。从预览处拖动，可一次铺好一整段桥或坡道。碰到山丘的一段会钻进去：山丘够高就是隧道，否则是路堑。',
      'path.hint.item': '点击一格平坦的步道。物件会放在离指针最近的空侧。在物件上单击右键可拆除它。',
      'path.hint.remove': '在步道上点击或拖动。有物件的格子会先拆物件，再拆步道。',
      'path.hint.item.sign': '点击一格平坦的步道。路过指路牌的游客会知道附近那些从这里看不见的游乐设施，迷路的游客也能重新找到方向。点击已立好的指路牌可以查看内容。',
      'path.hint.item.noentry': '点击一格步道，指针靠近不许游客进入的那一侧。游客仍可从这一侧走出去，员工不受限制。会把游客困住或把乐园一部分隔开的牌子无法放置。',
      'path.hint.item.board': '点击排队道起点旁的那一格步道。时间牌会显示等候时间：游客不会再白跑一趟去排太长的队伍，也愿意排更长的队伍。',
      'path.sign.note': '路过的游客会知道这些从这里看不见的游乐设施：',
      'path.sign.none': '这些步道通往的游乐设施，从这里都看得见。',
      'path.sign.broken': '已被砸坏。在清洁工修好之前，它对游客毫无用处。', 'path.sign.none.broken': '什么也看不清。',
      'path.sign.rideTip': '前往该游乐设施',
      'path.sign.remove': '拆除（退还 {amount}）', 'path.sign.removeFree': '拆除',
      'path.board.note': '这条排队道的等候时间，人人都看得到：',
      'path.board.none': '这里已经没有排队道的起点了。',
      'path.board.wait': '{n} 秒 · 队伍 {line}/{room}',
    },
  });
})();
