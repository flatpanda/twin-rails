// 71-render.ui.js -- the isometric renderer (G.render): instantiable
// viewports, cached terrain cells, painter-ordered element / entity drawing,
// multi-tile column strips, ghosts, picking. UI LAYER.
// See ARCHITECTURE.md section 8 for the model and the extension points.
(function () {
  'use strict';
  var G = globalThis.G, M = G.map, X = G.gfx, U = G.util, I = G.iso;
  var DX = G.DX, DY = G.DY;
  var ZT = 1 / G.C.ZU_PER_TILE;
  var SKIRT_Z = -5;          // map-edge faces reach down to this height
  var SKIRT_COL = '#8f6240'; // ... in one colour: earth, a little darker than a dug bank
  var FEET = 6;              // L-px a sprite may reach below a ground line without being cut there
  var MASK_X = 96;           // half width (L-px) around a tile centre in which cliffs can mask its content
  var BIG = 1e5;
  // Terrain light. A hill reads as a hill when a whole hillside shares one
  // tone, so the tone of a tile comes from the RELIEF around it: the slope of
  // the height field averaged over a few tiles (never across a cliff), lit
  // from the left, as much lighter towards the light as darker away from it.
  // The tile's own facets add only a small part on top, enough to show which
  // way a single tile tilts. Strong darks are left to cliff faces.
  //   relief  tone per unit of relief slope towards the light
  //   facet   the same for the difference between a facet and the relief
  //   lo, hi  limits of the factor (level land is 1)
  var LU = -0.212, LV = 0.495;      // horizontal part of the light direction (view space, see X.light)
  var SHADE = { relief: 0.8, facet: 0.1, lo: 0.8, hi: 1.12 };

  var R = G.render = {};

  // ------------------------------------------------------------ view options
  /** Shared view options (the main view and embedded viewports read these). */
  R.opt = {
    grid: false,          // strong grid lines
    heightMarks: false,   // land height numbers
    marksTrack: false,    // height numbers on track pieces (zoom 1 and closer)
    marksPath: false,     // height numbers on footpaths and queue lines (zoom 1 and closer)
    ownership: false,     // land ownership overlay
    underground: false,   // translucent terrain, show underground elements
    edgeScroll: false,    // scroll when the pointer touches the window edge
    hide: {},             // category -> true: do not draw
    seeThrough: {},       // category -> true: draw translucent
  };
  /** Categories understood by hide / seeThrough. Modules may add their own. */
  R.categories = ['scenery', 'path', 'ride', 'shop', 'misc', 'guest', 'staff', 'vehicle'];
  /**
   * Change a view option, e.g. setOption('grid', true) or
   * setOption('hide.scenery', true). Emits "viewOptions".
   */
  R.setOption = function (path, value) {
    var parts = path.split('.'), o = R.opt;
    for (var i = 0; i < parts.length - 1; i++) o = o[parts[i]] || (o[parts[i]] = {});
    if (o[parts[parts.length - 1]] === value) return;
    o[parts[parts.length - 1]] = value;
    if (parts[0] === 'grid' || parts[0] === 'heightMarks' || parts[0] === 'ownership') R.flushTerrain();
    G.events.emit('viewOptions', path, value);
  };
  R.getOption = function (path) {
    var parts = path.split('.'), o = R.opt;
    for (var i = 0; i < parts.length && o !== undefined; i++) o = o[parts[i]];
    return o;
  };

  // --------------------------------------------------------------- registries
  var drawers = {};
  /**
   * Register how an element type is drawn.
   * @param {string} type  element type name (same as G.map.registerElementType)
   * @param {function|object} def  draw function or {draw, drawFront, category, floor}
   *   draw(view, ctx, el, x, y, sx, sy)       before entities at the element's level
   *   drawFront(view, ctx, el, x, y, sx, sy)  after entities inside [el.z, el.top)
   *   (sx, sy) = L-px of the tile centre at height el.z
   *   floor  true for FLAT things painted inside their own tile's outline at
   *          el.z: paths, queue lines, track beds, decals. Their draw() then
   *          never covers a sprite that reaches over from a neighbouring tile
   *          (a guest's feet at a tile edge, a car crossing to the next tile):
   *          on the ground they are painted in a pass of their own before
   *          everything else; elevated ones stay in painter order and the
   *          entities standing on them are redrawn over the next deck tile.
   *          May be a function (el, x, y) -> bool deciding per element whether
   *          it rests on the ground (default: el.z <= highest corner of the tile).
   */
  R.registerElementDrawer = function (type, def) {
    drawers[type] = typeof def === 'function' ? { draw: def } : def;
    floorDrawers = 0;
    for (var t in drawers) if (drawers[t].floor) floorDrawers++;
    tileFlags = null;
    elevatedFloorCount = 0;
  };
  var floorDrawers = 0;
  // Is el a floor element resting on the terrain (drawn in the floor pass)?
  function groundFloor(dr, el, x, y) {
    if (dr.floor === true) return el.z <= M.maxZ(x, y) && el.top > M.base[y * M.W + x];
    return !!dr.floor(el, x, y);
  }
  // Per-tile floor flags: bit 0 = has ground floor, bit 1 = has elevated floor.
  var tileFlags = null, elevatedFloorCount = 0;
  function computeTileFlag(x, y) {
    var l = M.els[y * M.W + x], f = 0;
    if (l && floorDrawers) {
      for (var k = 0; k < l.length; k++) {
        var el = l[k], dr = drawers[el.t];
        if (!dr || !dr.floor) continue;
        f |= groundFloor(dr, el, x, y) ? 1 : 2;
        if (f === 3) break;
      }
    }
    return f;
  }
  function updateTileFlag(x, y) {
    var i = y * M.W + x, oldF = tileFlags[i], newF = computeTileFlag(x, y);
    if (oldF !== newF) {
      tileFlags[i] = newF;
      if ((oldF & 2) !== (newF & 2)) elevatedFloorCount += (newF & 2) ? 1 : -1;
    }
  }
  function rebuildTileFlags() {
    var W = M.W, H = M.H, n = W * H;
    tileFlags = new Uint8Array(n);
    elevatedFloorCount = 0;
    if (!floorDrawers) return;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var f = computeTileFlag(x, y);
        if (f) {
          tileFlags[y * W + x] = f;
          if (f & 2) elevatedFloorCount++;
        }
      }
    }
  }
  function tileFlagsChanged(x0, y0, x1, y1) {
    if (!tileFlags || tileFlags.length !== M.W * M.H) { tileFlags = null; elevatedFloorCount = 0; return; }
    if (x0 === undefined) { rebuildTileFlags(); return; }
    var W = M.W, H = M.H;
    x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0);
    x1 = Math.min(W - 1, x1 | 0); y1 = Math.min(H - 1, y1 | 0);
    for (var y = y0; y <= y1; y++) {
      for (var x = x0; x <= x1; x++) updateTileFlag(x, y);
    }
  }
  var providers = [];
  /**
   * Register an entity provider, called once per view per frame:
   * fn(view) pushes sprites with view.addSprite / view.addDraw.
   * @param {string} id
   * @param {(view) => void} fn
   * @param {object} [o]  {category: 'guest' | 'staff' | 'vehicle' | ...}
   */
  R.registerEntityProvider = function (id, fn, o) {
    for (var i = 0; i < providers.length; i++) if (providers[i].id === id) { providers.splice(i, 1); break; }
    providers.push({ id: id, fn: fn, category: (o && o.category) || 'misc' });
  };
  var overlays = [];
  /**
   * Register an overlay drawn after the world in L-px space (tool highlights,
   * selection markers). fn(view, ctx). Lower order draws first.
   */
  R.addOverlay = function (id, fn, order) {
    R.removeOverlay(id);
    overlays.push({ id: id, fn: fn, order: order || 0 });
    overlays.sort(function (a, b) { return a.order - b.order; });
  };
  R.removeOverlay = function (id) {
    for (var i = 0; i < overlays.length; i++) if (overlays[i].id === id) { overlays.splice(i, 1); return; }
  };
  var postDraws = [];
  /** Screen-space hook after everything else: fn(view, ctx, wCss, hCss). Weather etc. */
  R.addPostDraw = function (id, fn) {
    for (var i = 0; i < postDraws.length; i++) if (postDraws[i].id === id) { postDraws.splice(i, 1); break; }
    postDraws.push({ id: id, fn: fn });
  };

  /** Ambient state written by the weather module. */
  R.ambient = { tint: null, rain: 0 };
  R.setAmbient = function (a) { U.assign(R.ambient, a); };
  R.background = { top: '#a9d8ef', bottom: '#d9efe6' };

  // ------------------------------------------------------------------ ghosts
  var ghostMap = null, ghostSet = null;
  /**
   * Translucent preview elements drawn in correct depth order as if they were
   * on the map. list: [{x, y, el, alpha?}] (el is a normal element object).
   * Stays until replaced or cleared. Main view only.
   */
  R.setGhosts = function (list) {
    if (!list || !list.length) { ghostMap = null; ghostSet = null; return; }
    ghostMap = new Map();
    ghostSet = new Map();
    for (var n = 0; n < list.length; n++) {
      var g = list[n];
      if (!M.inBounds(g.x, g.y)) continue;
      var i = g.y * M.W + g.x, a = ghostMap.get(i);
      if (!a) ghostMap.set(i, a = []);
      a.push(g.el);
      ghostSet.set(g.el, g.alpha === undefined ? 0.6 : g.alpha);
    }
  };
  R.clearGhosts = function () { ghostMap = null; ghostSet = null; };
  /** Number of ghost elements shown right now (scripted checks). */
  R.ghostCount = function () { return ghostSet ? ghostSet.size : 0; };

  // ---------------------------------------------------------- terrain styles
  var surfStyle = [], edgeStyle = [];
  /** Colours of a surface type: {color, alt?} (alt = occasional variation). */
  // (these are the flat skin's tables terrain.surfaces / terrain.edges: drawing asks G.skins.resolve)
  R.setSurfaceStyle = function (id, st) { surfStyle[id] = st; if (G.skins) G.skins.touch(); R.flushTerrain(); };
  R.setEdgeStyle = function (id, st) { edgeStyle[id] = st; if (G.skins) G.skins.touch(); R.flushTerrain(); };
  function surfOf(id) { var S = G.skins; return S.resolve('terrain.surfaces', id) || S.resolve('terrain.surfaces', 0); }
  function edgeOf(id) { var S = G.skins; return S.resolve('terrain.edges', id) || S.resolve('terrain.edges', 0); }
  surfStyle[0] = { color: X.PAL.grass, alt: '#66bb47' };
  surfStyle[1] = { color: X.PAL.meadow, alt: '#b4cf58' };
  surfStyle[2] = { color: X.PAL.sand, alt: '#e6cd7e' };
  surfStyle[3] = { color: X.PAL.dirt, alt: '#b0824f' };
  surfStyle[4] = { color: X.PAL.rock, alt: '#8f919c' };
  surfStyle[5] = { color: X.PAL.snow, alt: '#e7eef6' };
  edgeStyle[0] = { color: X.PAL.earth };
  edgeStyle[1] = { color: X.PAL.cliffRock };
  edgeStyle[2] = { color: X.PAL.brick };
  edgeStyle[3] = { color: X.PAL.timber };
  var WATER_COLS = [X.PAL.water, X.mix(X.PAL.water, X.PAL.waterDeep, 0.5), X.PAL.waterDeep];

  // ----------------------------------------------------------- tile painting
  var cz = [0, 0, 0, 0], nzA = [0, 0, 0, 0];
  var qu = [0, 0, 0, 0, 0, 0, 0, 0], qv = [0, 0, 0, 0, 0, 0, 0, 0];
  var tpu = [0, 0, 0], tpv = [0, 0, 0], tpz = [0, 0, 0];

  // Relief: per tile the mean corner height (zu) and which of its east and
  // south edges join the neighbour without a cliff (bit 0, bit 1). Rebuilt
  // when the terrain changes; the smoothed slope is worked out per tile as
  // it is painted.
  var relVer = 0, relH = new Float32Array(0), relC = new Uint8Array(0), relZ = new Int16Array(0), rz = [0, 0, 0, 0];
  function reliefData() {
    var W = M.W, H = M.H, n = W * H, i, x, y;
    if (relVer === terrainVersion && relH.length === n) return;
    if (relH.length !== n) { relH = new Float32Array(n); relC = new Uint8Array(n); relZ = new Int16Array(n * 4); }
    for (i = 0; i < n; i++) {
      M.cornersInto(i, rz);
      relZ[i * 4] = rz[0]; relZ[i * 4 + 1] = rz[1]; relZ[i * 4 + 2] = rz[2]; relZ[i * 4 + 3] = rz[3];
      relH[i] = (rz[0] + rz[1] + rz[2] + rz[3]) * 0.25;
    }
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        i = y * W + x;
        var k = i * 4, c = 0;
        if (x < W - 1 && relZ[k + 1] === relZ[k + 4] && relZ[k + 2] === relZ[k + 7]) c |= 1;
        if (y < H - 1 && relZ[k + 3] === relZ[k + W * 4] && relZ[k + 2] === relZ[k + W * 4 + 1]) c |= 2;
        relC[i] = c;
      }
    }
    relVer = terrainVersion;
  }
  // Height difference along one axis through tile i (step 1 = x, step W = y),
  // over two tiles each way, in zu per tile. A cliff or the map edge ends
  // the walk on that side.
  function relDiff(i, step, bit, lo) {
    var a1 = i, a2, b1 = i, b2;
    if (relC[i] & bit) a1 = i + step;
    a2 = a1 !== i && (relC[a1] & bit) ? a1 + step : a1;
    if (lo > 0 && (relC[i - step] & bit)) b1 = i - step;
    b2 = b1 !== i && lo > 1 && (relC[b1 - step] & bit) ? b1 - step : b1;
    return (2 * (relH[a1] - relH[b1]) + relH[a2] - relH[b2]) * 0.125;
  }
  // Smoothed slope of the land at tile (x, y) as the horizontal part
  // (relU, relV) of a view-space normal (nu, nv, 1), and its light term relT.
  var relT = 0;
  function relief(i, x, y, rot) {
    reliefData();
    var W = M.W, gx = 2 * relDiff(i, 1, 1, x), gy = 2 * relDiff(i, W, 2, y), j;
    j = y > 0 && (relC[i - W] & 2) ? i - W : i; gx += relDiff(j, 1, 1, x);
    j = relC[i] & 2 ? i + W : i; gx += relDiff(j, 1, 1, x);
    j = x > 0 && (relC[i - 1] & 1) ? i - 1 : i; gy += relDiff(j, W, 2, y);
    j = relC[i] & 1 ? i + 1 : i; gy += relDiff(j, W, 2, y);
    gx *= 0.25 * ZT; gy *= 0.25 * ZT;
    var gu = rot === 0 ? gx : rot === 1 ? gy : rot === 2 ? -gx : -gy;
    var gv = rot === 0 ? gy : rot === 1 ? -gx : rot === 2 ? -gy : gx;
    relT = -(gu * LU + gv * LV);
  }
  // Light factor of a terrain facet with normal (nu, nv, 1) on the tile relief() was called for.
  // (sh: the active skin's terrain light, set by paintTile; the flat skin's is SHADE)
  var sh = SHADE;
  function lightN(nu, nv) {
    var f = 1 + sh.relief * relT + sh.facet * (nu * LU + nv * LV - relT);
    return f < sh.lo ? sh.lo : f > sh.hi ? sh.hi : f;
  }
  /** Tuning of the terrain light: {relief, facet, lo, hi}. Call R.flushTerrain() after changing it. */
  R.terrainShade = SHADE;
  function quad(ctx, x0, y0, x1, y1, x2, y2, x3, y3, color) {
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = color; ctx.stroke();
  }
  function tri(ctx, x0, y0, x1, y1, x2, y2, color) {
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = color; ctx.stroke();
  }
  // Part of a surface triangle that lies below the water level, drawn at the
  // water level. Vertices are in view-local tile coords (0..1).
  function waterTri(ctx, ax, ay, wz, u0, v0, z0, u1, v1, z1, u2, v2, z2, color) {
    tpu[0] = u0; tpv[0] = v0; tpz[0] = z0; tpu[1] = u1; tpv[1] = v1; tpz[1] = z1; tpu[2] = u2; tpv[2] = v2; tpz[2] = z2;
    var n = 0, j;
    for (j = 0; j < 3; j++) {
      var j2 = j === 2 ? 0 : j + 1, da = wz - tpz[j], db = wz - tpz[j2];
      if (da > 0) { qu[n] = tpu[j]; qv[n++] = tpv[j]; }
      if ((da > 0) !== (db > 0)) {
        var t = da / (da - db);
        qu[n] = tpu[j] + (tpu[j2] - tpu[j]) * t;
        qv[n++] = tpv[j] + (tpv[j2] - tpv[j]) * t;
      }
    }
    if (n < 3) return;
    ctx.beginPath();
    for (j = 0; j < n; j++) {
      var sx = ax + (qu[j] - qv[j]) * 32, sy = ay + (qu[j] + qv[j]) * 16 - wz * 8;
      if (j) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = color; ctx.stroke();
  }

  /**
   * Paint the terrain of one tile (surface, front cliff faces, water, grid)
   * in L-px space. Used for the cached cells and for occluder repaints.
   */
  // Ownership overlay (opt.ownership): land not the park's own, by kind. 2 for sale, 3 construction
  // rights for sale, 4 construction rights held (plus a dashed rim), 0 nobody sells it.
  var OWN_FILL = { 0: 'rgba(40,44,80,0.4)', 2: 'rgba(255,205,50,0.42)', 3: 'rgba(165,90,250,0.55)', 4: 'rgba(190,150,255,0.26)' };
  // (violet, not blue: rights often lie by water)
  var OWN_RIM = 'rgba(110,60,190,0.95)';
  R.OWN_FILL = OWN_FILL; R.OWN_RIM = OWN_RIM;
  //
  // mm (mask mode, for the water pass): paint the same geometry into a mask
  // instead, land erased (destination-out) and the water SURFACE added, so
  // that the mask ends up holding exactly the water a viewer can see in a
  // cell. Grid lines, overlays and decorations are left out then.
  var MASK_LAND = '#000', MASK_WATER = '#fff';
  function paintTile(ctx, rot, x, y, opt, k, mm) {
    var W = M.W, H = M.H, i = y * W + x, tu, tv;
    if (rot === 0) { tu = x; tv = y; } else if (rot === 1) { tu = y; tv = -x - 1; }
    else if (rot === 2) { tu = -x - 1; tv = -y - 1; } else { tu = -y - 1; tv = x; }
    var ax = (tu - tv) * 32, ay = (tu + tv) * 16;
    M.cornersInto(i, cz);
    var zt = cz[rot], zr = cz[(rot + 1) & 3], zb = cz[(rot + 2) & 3], zl = cz[(rot + 3) & 3];
    var Ty = ay - zt * 8, Ry = ay + 16 - zr * 8, By = ay + 32 - zb * 8, Ly = ay + 16 - zl * 8;
    var SK = G.skins, st = surfOf(M.surf[i]);
    var hsh = U.hash(x, y, 11);
    sh = SK.resolve('terrain', 'light') || SHADE;
    var own = M.own[i];
    // (construction rights held: the park builds there, so the land is dimmed less than land it has no say over)
    var dim = (own === 1 ? 1 : own === 4 ? 0.95 : 0.88) + ((hsh & 255) / 255 - 0.5) * 0.07;
    // a checkerboard surface (st.checker) alternates its two colours by tile parity
    var col = st.checker ? (((x + y) & 1) ? st.check : st.color) : st.alt && ((hsh >> 8) & 3) === 0 ? st.alt : st.color;
    var flat = zt === zr && zr === zb && zb === zl;
    var tb = true;
    if (mm) { ctx.globalCompositeOperation = 'destination-out'; col = MASK_LAND; }
    // ---- top surface
    if (SK.resolve('terrain', 'relief') === false) relT = 0; else relief(i, x, y, rot);
    if (mm) {
      tb = flat || (M.splitDiag(cz[0], cz[1], cz[2], cz[3]) === 0) !== ((rot & 1) === 1);
      quad(ctx, ax, Ty, ax + 32, Ry, ax, By, ax - 32, Ly, col);
    } else if (flat) {
      quad(ctx, ax, Ty, ax + 32, Ry, ax, By, ax - 32, Ly, X.shade(col, lightN(0, 0) * dim));
    } else {
      var a = (zr - zt) * ZT, b = (zb - zt) * ZT, c = (zl - zt) * ZT;
      tb = (M.splitDiag(cz[0], cz[1], cz[2], cz[3]) === 0) !== ((rot & 1) === 1);
      if (tb) {
        tri(ctx, ax, Ty, ax + 32, Ry, ax, By, X.shade(col, lightN(-a, a - b) * dim));
        tri(ctx, ax, Ty, ax, By, ax - 32, Ly, X.shade(col, lightN(c - b, -c) * dim));
      } else {
        tri(ctx, ax, Ty, ax + 32, Ry, ax - 32, Ly, X.shade(col, lightN(-a, -c) * dim));
        tri(ctx, ax + 32, Ry, ax, By, ax - 32, Ly, X.shade(col, lightN(c - b, a - b) * dim));
      }
    }
    // ---- the lawn's length (fusion flag 'grass'): mown stripes, or long grass
    if (!mm && M.surf[i] === 0 && own === 1 && grassOn && M.water[i] <= M.base[i]) {
      paintGrass(ctx, x, y, rot, ax, Ty, Ry, By, Ly, k);
    }
    // ---- surface decoration (st.deco: a name in R.surfaceDeco), e.g. tufts on 'clumps'
    var deco = !mm && st.deco && k >= 0.4 ? SK.resolve('terrain.deco', st.deco) : null;
    if (deco && M.water[i] <= M.base[i]) {
      tileCorners(rot, ax, Ty, Ry, By, Ly);
      grassO.x = x; grassO.y = y; grassO.k = k; grassO.len = 0; grassO.cls = 0;
      deco(ctx, grassO);
    }
    // ---- front faces (view E = right, view S = left). A face on the map
    // edge is the cut through the ground: one material and one tone all the
    // way round, whatever cliff type and owner the tile above it has.
    var est = edgeOf(M.edge[i]), skirt = SK.resolve('terrain', 'skirt') || SKIRT_COL;
    var edim = own === 1 ? 1 : 0.9, fcol;
    var d = (rot + 1) & 3, nx = x + DX[d], ny = y + DY[d], nR, nB, nwE, ni;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
      ni = ny * W + nx; M.cornersInto(ni, nzA);
      nR = nzA[rot]; nB = nzA[(rot + 3) & 3]; nwE = M.water[ni];
      fcol = X.shade(est.color, X.FACE_RIGHT * edim);
    } else { nR = nB = SKIRT_Z; nwE = -1; fcol = X.shade(skirt, X.FACE_RIGHT); }
    if (mm) fcol = MASK_LAND;
    if (zr > nR || zb > nB) {
      quad(ctx, ax + 32, Ry, ax, By, ax, ay + 32 - (nB < zb ? nB : zb) * 8, ax + 32, ay + 16 - (nR < zr ? nR : zr) * 8, fcol);
    }
    d = (rot + 2) & 3; nx = x + DX[d]; ny = y + DY[d];
    var nB2, nL, nwS;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
      ni = ny * W + nx; M.cornersInto(ni, nzA);
      nB2 = nzA[(rot + 1) & 3]; nL = nzA[rot]; nwS = M.water[ni];
      fcol = X.shade(est.color, X.FACE_LEFT * edim);
    } else { nB2 = nL = SKIRT_Z; nwS = -1; fcol = X.shade(skirt, X.FACE_LEFT); }
    if (mm) fcol = MASK_LAND;
    if (zb > nB2 || zl > nL) {
      quad(ctx, ax, By, ax - 32, Ly, ax - 32, ay + 16 - (nL < zl ? nL : zl) * 8, ax, ay + 32 - (nB2 < zb ? nB2 : zb) * 8, fcol);
    }
    if (mm) { paintWaterMask(ctx, i, ax, ay, zt, zr, zb, zl, tb, nR, nB, nwE, nB2, nL, nwS); return; }
    // ---- grid: the two BACK edges (front edges would be painted over by
    // the seam strokes of the tiles in front); front edges only at borders.
    ctx.strokeStyle = opt.grid ? 'rgba(20,40,30,0.3)' : 'rgba(20,40,30,0.06)';
    ctx.beginPath();
    ctx.moveTo(ax - 32, Ly); ctx.lineTo(ax, Ty); ctx.lineTo(ax + 32, Ry);
    if (nwE < 0 || zr > nR || zb > nB) ctx.lineTo(ax, By);
    if (nwS < 0 || zb > nB2 || zl > nL) { ctx.moveTo(ax, By); ctx.lineTo(ax - 32, Ly); }
    ctx.stroke();
    // ---- water
    var wz = M.water[i];
    if (wz > M.base[i]) {
      var dep = wz - M.base[i];
      var wcol = X.shade(SK.resolve('terrain.water', 'cols')[dep >= 5 ? 2 : dep >= 3 ? 1 : 0], (own === 1 ? 1 : 0.9) + ((hsh >> 12 & 15) / 15 - 0.5) * 0.04);
      var Wy = ay - wz * 8;
      if (zt < wz && zr < wz && zb < wz && zl < wz) {
        quad(ctx, ax, Wy, ax + 32, Wy + 16, ax, Wy + 32, ax - 32, Wy + 16, wcol);
      } else if (tb) {
        waterTri(ctx, ax, ay, wz, 0, 0, zt, 1, 0, zr, 1, 1, zb, wcol);
        waterTri(ctx, ax, ay, wz, 0, 0, zt, 1, 1, zb, 0, 1, zl, wcol);
      } else {
        waterTri(ctx, ax, ay, wz, 0, 0, zt, 1, 0, zr, 0, 1, zl, wcol);
        waterTri(ctx, ax, ay, wz, 1, 0, zr, 1, 1, zb, 0, 1, zl, wcol);
      }
      // exposed water faces (map edge or a lower neighbour without water)
      if ((zr < wz || zb < wz) && nwE < wz && (nR < wz || nB < wz)) {
        quad(ctx, ax + 32, Wy + 16, ax, Wy + 32, ax, ay + 32 - (zb < wz ? zb : wz) * 8, ax + 32, ay + 16 - (zr < wz ? zr : wz) * 8,
          X.shade(X.PAL.waterDeep, 0.82));
      }
      if ((zb < wz || zl < wz) && nwS < wz && (nB2 < wz || nL < wz)) {
        quad(ctx, ax, Wy + 32, ax - 32, Wy + 16, ax - 32, ay + 16 - (zl < wz ? zl : wz) * 8, ax, ay + 32 - (zb < wz ? zb : wz) * 8,
          X.shade(X.PAL.waterDeep, 0.95));
      }
    }
    // ---- overlays baked into the terrain
    if (opt.ownership && own !== 1) {
      ctx.beginPath();
      ctx.moveTo(ax, Ty); ctx.lineTo(ax + 32, Ry); ctx.lineTo(ax, By); ctx.lineTo(ax - 32, Ly);
      ctx.closePath();
      ctx.fillStyle = OWN_FILL[own] || OWN_FILL[0];
      ctx.fill();
      if (own === 4) {
        // construction rights held: the park may build over or under the land, so a dashed rim
        ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5; ctx.strokeStyle = OWN_RIM;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (own === 4 && !opt.ownership) rightsRim(ctx, x, y, rot, ax, Ty, Ry, By, Ly);
    if (opt.heightMarks && k >= 0.5) {
      ctx.fillStyle = 'rgba(20,30,40,0.7)';
      ctx.font = '9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(M.base[i] / 2), ax, (Ty + By) / 2 + 3);
    }
  }
  R.paintTile = paintTile;
  // Construction rights held, seen without the overlay: a faint dashed line
  // in the overlay's violet along the outer edges of the rights land (where
  // the neighbour is neither the park's land nor rights land).
  function rightsRim(ctx, x, y, rot, ax, Ty, Ry, By, Ly) {
    // (pulled a little inside the tile: the tiles in front paint over its own front edges)
    var cym = (Ty + By) / 2, f = 0.12, any = false;
    var vx = [ax, ax + 32 * (1 - f), ax, ax - 32 * (1 - f)];
    var vy = [Ty + (cym - Ty) * f, Ry + (cym - Ry) * f, By + (cym - By) * f, Ly + (cym - Ly) * f];
    for (var d = 0; d < 4; d++) {
      var nx = x + DX[d], ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= M.W || ny >= M.H || M.inParkI(ny * M.W + nx)) continue;
      // edge d runs from map corner d to d + 1, view corners (d - rot) and (d + 1 - rot)
      var a = (d - rot) & 3, b = (d + 1 - rot) & 3;
      if (!any) { ctx.beginPath(); any = true; }
      ctx.moveTo(vx[a], vy[a]); ctx.lineTo(vx[b], vy[b]);
    }
    if (!any) return;
    ctx.save();
    ctx.setLineDash([5, 4]); ctx.lineWidth = 1.3; ctx.strokeStyle = 'rgba(110,60,190,0.5)';
    ctx.stroke();
    ctx.restore();
  }
  // ---- grass length (14-grass.js, G.grass): baked into the cells, which a
  // 'grassChanged' event (a tile's length class changed) marks dirty.
  //   short (just mown): mower stripes, light and dark bands across the tile
  //   medium: plain lawn with a few blades standing up
  //   long: an olive, seedy tint and tufts of tall blades all over the tile
  // R.grassLook is the hook a skin replaces: paint(ctx, o) with o = {x, y,
  // len, cls, k, pt(fx, fy) -> [lx, ly]} (a point on the tile's surface from
  // map-local fractions).
  var grassOn = false;
  var gsx = [0, 0, 0, 0], gsy = [0, 0, 0, 0], gpt = [0, 0], grassO = { x: 0, y: 0, len: 0, cls: 0, k: 1, pt: grassPt };
  function grassPt(fx, fy) {
    var a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = fx * fy, d = (1 - fx) * fy;
    gpt[0] = a * gsx[0] + b * gsx[1] + c * gsx[2] + d * gsx[3];
    gpt[1] = a * gsy[0] + b * gsy[1] + c * gsy[2] + d * gsy[3];
    return gpt;
  }
  function paintGrass(ctx, x, y, rot, ax, Ty, Ry, By, Ly, k) {
    var len = G.grass.length(x, y);
    // screen corners in map numbering (NW, NE, SE, SW): view corner (c - rot) & 3
    tileCorners(rot, ax, Ty, Ry, By, Ly);
    grassO.x = x; grassO.y = y; grassO.len = len; grassO.cls = G.grass.cls(len); grassO.k = k;
    G.skins.resolve('terrain', 'grass').paint(ctx, grassO);
  }
  var tcx = [0, 0, 0, 0], tcy = [0, 0, 0, 0];
  // screen corners of the tile in map numbering (NW, NE, SE, SW) for grassPt: view corner (c - rot) & 3
  function tileCorners(rot, ax, Ty, Ry, By, Ly) {
    tcx[0] = ax; tcx[1] = ax + 32; tcx[2] = ax; tcx[3] = ax - 32;
    tcy[0] = Ty; tcy[1] = Ry; tcy[2] = By; tcy[3] = Ly;
    for (var c = 0; c < 4; c++) { gsx[c] = tcx[(c - rot) & 3]; gsy[c] = tcy[(c - rot) & 3]; }
  }
  /**
   * Decorations painted on a surface whose style names one (setSurfaceStyle
   * {deco}): fn(ctx, o), o = {x, y, k, pt(fx, fy) -> [lx, ly]}. Painted into
   * the cells at zoom 0.5 and closer. A skin may replace or add entries.
   */
  R.surfaceDeco = {
    // grass tufts: four or five round clumps of darker and lighter blades
    tufts: function (ctx, o) {
      var x = o.x, y = o.y, pt = o.pt, n = 3 + (U.hash(x, y, 51) & 1), j, p;
      ctx.lineWidth = Math.max(0.8, 0.6 / o.k); ctx.lineCap = 'round';
      for (j = 0; j < n; j++) {
        p = pt(0.15 + U.hash01(x * 7 + j, y, 52) * 0.7, 0.15 + U.hash01(x, y * 7 + j, 53) * 0.7);
        var bx = p[0], by = p[1], r = 3.2 + U.hash01(x + j, y, 54) * 2.2;
        ctx.fillStyle = 'rgba(40,95,30,0.32)';
        ctx.beginPath(); ctx.ellipse(bx, by, r * 1.3, r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = j & 1 ? '#3d7f2c' : '#2f6b24';
        ctx.beginPath();
        for (var b = -2; b <= 2; b++) { ctx.moveTo(bx + b * r * 0.35, by); ctx.lineTo(bx + b * r * 0.55, by - r * (1.3 - Math.abs(b) * 0.2)); }
        ctx.stroke();
        ctx.strokeStyle = '#9fd05a';
        ctx.beginPath(); ctx.moveTo(bx + 0.5, by); ctx.lineTo(bx + 1, by - r * 1.1); ctx.stroke();
      }
    },
    // ice: a crack or two and a short glint
    glint: function (ctx, o) {
      var x = o.x, y = o.y, pt = o.pt, p, q, h = U.hash(x, y, 61);
      ctx.lineCap = 'round';
      if ((h & 3) === 0) {
        ctx.strokeStyle = 'rgba(120,160,190,0.55)'; ctx.lineWidth = Math.max(0.6, 0.5 / o.k);
        var fx = 0.2 + U.hash01(x, y, 62) * 0.3, fy = 0.2 + U.hash01(x, y, 63) * 0.3;
        ctx.beginPath(); p = pt(fx, fy); ctx.moveTo(p[0], p[1]);
        p = pt(fx + 0.25, fy + 0.12); ctx.lineTo(p[0], p[1]);
        q = pt(fx + 0.42, fy + 0.35); ctx.lineTo(q[0], q[1]);
        p = pt(fx + 0.25, fy + 0.12); ctx.moveTo(p[0], p[1]);
        p = pt(fx + 0.3, fy - 0.1); ctx.lineTo(p[0], p[1]);
        ctx.stroke();
      }
      if ((h >> 2) % 3 === 0) {
        p = pt(0.3 + U.hash01(x, y, 64) * 0.4, 0.3 + U.hash01(x, y, 65) * 0.4);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(1, 1 / o.k);
        ctx.beginPath(); ctx.moveTo(p[0] - 4, p[1] - 2); ctx.lineTo(p[0] + 4, p[1] + 2); ctx.stroke();
      }
    },
  };
  function grassBand(ctx, pt, y0, y1, color) {
    var p;
    ctx.beginPath();
    p = pt(0, y0); ctx.moveTo(p[0], p[1]);
    p = pt(1, y0); ctx.lineTo(p[0], p[1]);
    p = pt(1, y1); ctx.lineTo(p[0], p[1]);
    p = pt(0, y1); ctx.lineTo(p[0], p[1]);
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
  }
  function flatGrass(ctx, o) {
    var pt = o.pt, n, h, p, x = o.x, y = o.y;
    if (o.cls === 0) {
      // mown: four bands along the map's x axis, so the stripes run on from tile to tile
      for (n = 0; n < 4; n++) grassBand(ctx, pt, n / 4, (n + 1) / 4, n & 1 ? 'rgba(25,70,15,0.13)' : 'rgba(255,255,215,0.15)');
      return;
    }
    var long = o.cls === 2, blades = long ? 16 : 5;
    if (long) grassBand(ctx, pt, 0, 1, 'rgba(118,122,28,0.3)');
    else grassBand(ctx, pt, 0, 1, 'rgba(95,120,30,0.1)');
    if (o.k < 0.4) return;                     // (blades are under a pixel when far out)
    ctx.lineWidth = Math.max(0.8, 0.6 / o.k);
    ctx.lineCap = 'round';
    for (n = 0; n < blades; n++) {
      var fx = 0.1 + U.hash01(x * 31 + n, y, 41) * 0.8, fy = 0.1 + U.hash01(x, y * 29 + n, 43) * 0.8;
      p = pt(fx, fy);
      var bx = p[0], by = p[1];
      h = (long ? 4.5 : 2.6) + U.hash01(x + n, y - n, 47) * (long ? 3.5 : 1.5);
      ctx.strokeStyle = n % 3 === 0 ? (long ? '#b7b84c' : '#7fbf4a') : (long ? '#4d7f22' : '#4f9a35');
      ctx.beginPath();
      ctx.moveTo(bx - 1.6, by); ctx.lineTo(bx - 2.6, by - h * 0.85);
      ctx.moveTo(bx, by); ctx.lineTo(bx + 0.4, by - h);
      ctx.moveTo(bx + 1.6, by); ctx.lineTo(bx + 2.8, by - h * 0.8);
      ctx.stroke();
    }
  }
  R.grassLook = { paint: flatGrass };
  function grassState() { return !!(G.grass && G.fusion && G.fusion.on('grass')); }
  G.events.on('pref', function (name) {
    if (name === 'dev.fusionFlags' && grassState() !== grassOn) R.flushTerrain();
  });
  // (soft: the grass is only a look, so a cell keeps its old picture until the frame budget paints it
  // again; at zoom 0.25 a cell holds a thousand tiles, and growing lawns change a few tiles a tick)
  G.events.on('grassChanged', function (r) { if (grassOn) dirtyTiles(r.x0, r.y0, r.x1, r.y1, 10, true); });
  // The water part of paintTile in mask mode: the surface added, the exposed
  // faces erased (the shimmer lies on the surface only).
  function paintWaterMask(ctx, i, ax, ay, zt, zr, zb, zl, tb, nR, nB, nwE, nB2, nL, nwS) {
    var wz = M.water[i];
    if (wz > M.base[i]) {
      var Wy = ay - wz * 8;
      ctx.globalCompositeOperation = 'source-over';
      if (zt < wz && zr < wz && zb < wz && zl < wz) {
        quad(ctx, ax, Wy, ax + 32, Wy + 16, ax, Wy + 32, ax - 32, Wy + 16, MASK_WATER);
      } else if (tb) {
        waterTri(ctx, ax, ay, wz, 0, 0, zt, 1, 0, zr, 1, 1, zb, MASK_WATER);
        waterTri(ctx, ax, ay, wz, 0, 0, zt, 1, 1, zb, 0, 1, zl, MASK_WATER);
      } else {
        waterTri(ctx, ax, ay, wz, 0, 0, zt, 1, 0, zr, 0, 1, zl, MASK_WATER);
        waterTri(ctx, ax, ay, wz, 1, 0, zr, 1, 1, zb, 0, 1, zl, MASK_WATER);
      }
      ctx.globalCompositeOperation = 'destination-out';
      if ((zr < wz || zb < wz) && nwE < wz && (nR < wz || nB < wz)) {
        quad(ctx, ax + 32, Wy + 16, ax, Wy + 32, ax, ay + 32 - (zb < wz ? zb : wz) * 8, ax + 32, ay + 16 - (zr < wz ? zr : wz) * 8, MASK_LAND);
      }
      if ((zb < wz || zl < wz) && nwS < wz && (nB2 < wz || nL < wz)) {
        quad(ctx, ax, Wy + 32, ax - 32, Wy + 16, ax - 32, ay + 16 - (zl < wz ? zl : wz) * 8, ax, ay + 32 - (zb < wz ? zb : wz) * 8, MASK_LAND);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // -------------------------------------------------- derived terrain caches
  var terrainVersion = 1;
  var prevTop = new Int16Array(0);
  var terrainMax = 0, terrainMaxVer = 0;

  function tileTop(i) {
    var t = M.base[i] + 4;           // base + up to two land steps
    return M.water[i] > t ? M.water[i] : t;
  }
  function terrainMaxZ() {
    if (terrainMaxVer === terrainVersion) return terrainMax;
    var n = M.W * M.H, mx = 0;
    for (var i = 0; i < n; i++) { var t = tileTop(i); if (t > mx) mx = t; }
    terrainMax = mx;
    terrainMaxVer = terrainVersion;
    return mx;
  }
  var viewTu = M.viewTu, viewTv = M.viewTv;
  R.viewTu = viewTu; R.viewTv = viewTv;
  /** Depth (painter row) of a tile under a rotation; larger = nearer the camera. */
  R.tileDepth = function (x, y, rot) { return viewTu(x, y, rot) + viewTv(x, y, rot); };

  // Range of rows (d = tu + tv) and columns (c = tu - tv) covered by the map.
  function mapRange(rot) {
    var W = M.W, H = M.H, xs = [0, W - 1, 0, W - 1], ys = [0, 0, H - 1, H - 1];
    var r = { d0: 1e9, d1: -1e9, c0: 1e9, c1: -1e9 };
    for (var n = 0; n < 4; n++) {
      var tu = viewTu(xs[n], ys[n], rot), tv = viewTv(xs[n], ys[n], rot);
      r.d0 = Math.min(r.d0, tu + tv); r.d1 = Math.max(r.d1, tu + tv);
      r.c0 = Math.min(r.c0, tu - tv); r.c1 = Math.max(r.c1, tu - tv);
    }
    return r;
  }

  // ----------------------------------------------------------- cliff masks
  // Land hides what stands behind it only where a cliff faces AWAY from the
  // camera (smooth slopes are never steeper than edge-on in this projection).
  // Such a cliff is a vertical wall on a tile's back edge. Everything behind
  // the wall's plane is invisible below the wall's top line, in the screen
  // columns the wall spans. So nothing is ever repainted: the content of a
  // tile that has such walls in front of it is drawn through a clip that cuts
  // away those "curtains". Sprites standing on or in front of the raised
  // land are untouched.
  var cliffs = [null, null, null, null];
  // Per rotation: has[i] bit 0 = back edge top->right is a cliff, bit 1 =
  // back edge left->top is a cliff; lists[i] = mask of tile i (lazy).
  function cliffInfo(rot) {
    var o = cliffs[rot];
    if (o && o.ver === terrainVersion) return o;
    var W = M.W, H = M.H, n = W * H;
    if (!o || o.has.length !== n) o = cliffs[rot] = { ver: 0, has: new Uint8Array(n), count: 0, lists: null };
    o.ver = terrainVersion;
    o.lists = new Array(n);
    var has = o.has, count = 0, dN = rot, dW = (rot + 3) & 3;
    var cT = rot, cR = (rot + 1) & 3, cB = (rot + 2) & 3, cL = (rot + 3) & 3;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var i = y * W + x, f = 0, nx = x + DX[dN], ny = y + DY[dN];
        M.cornersInto(i, cz);
        if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
          M.cornersInto(ny * W + nx, nzA);
          if (cz[cT] > nzA[cL] || cz[cR] > nzA[cB]) f |= 1;
        }
        nx = x + DX[dW]; ny = y + DY[dW];
        if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
          M.cornersInto(ny * W + nx, nzA);
          if (cz[cT] > nzA[cR] || cz[cL] > nzA[cB]) f |= 2;
        }
        has[i] = f;
        if (f) count++;
      }
    }
    o.count = count;
    return o;
  }
  // Mask of tile (x, y): the curtains of every back-facing cliff in front of
  // it that can reach its content. Returns null (nothing can be hidden here)
  // or {q: [x0, yAtX0, x1, yAtX1, ...], paths: [Path2D]}; all in L-px.
  function buildMask(cl, rot, x, y) {
    var W = M.W, H = M.H, i = y * W + x;
    var tuT = viewTu(x, y, rot), tvT = viewTv(x, y, rot), dT = tuT + tvT, cT = tuT - tvT;
    var zmin = M.base[i], xc = cT * 32;
    // Lowest screen row anything standing on this tile can reach (plus a margin).
    var yLim = (dT + 2) * 16 - zmin * 8 + 8;
    var dMax = dT + 3 + Math.ceil((terrainMaxZ() - zmin) / 2);
    var q = null, has = cl.has, cTop = rot, cR = (rot + 1) & 3, cB = (rot + 2) & 3, cL = (rot + 3) & 3;
    for (var d = dT + 1; d <= dMax; d++) {
      for (var c = cT - 4; c <= cT + 4; c++) {
        if ((d + c) & 1) continue;
        var tu = (d + c) >> 1, tv = (d - c) >> 1, px, py;
        if (rot === 0) { px = tu; py = tv; } else if (rot === 1) { px = -tv - 1; py = tu; }
        else if (rot === 2) { px = -tu - 1; py = -tv - 1; } else { px = tv; py = -tu - 1; }
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        var pi = py * W + px, f = has[pi];
        if (!f) continue;
        M.cornersInto(pi, cz);
        var zt = cz[cTop], zr = cz[cR], zl = cz[cL], ax = c * 32, ay = d * 16, yA, yB, nx, ny;
        // Wall on the back edge top -> right: hides tiles farther along view v.
        if ((f & 1) && tv > tvT && ax < xc + MASK_X && ax + 32 > xc - MASK_X) {
          nx = px + DX[rot]; ny = py + DY[rot];
          M.cornersInto(ny * W + nx, nzA);
          yA = ay - zt * 8 + (zt > nzA[cL] ? 0 : FEET);
          yB = ay + 16 - zr * 8 + (zr > nzA[cB] ? 0 : FEET);
          if (yA < yLim || yB < yLim) (q || (q = [])).push(ax, yA, ax + 32, yB);
        }
        // Wall on the back edge left -> top: hides tiles farther along view u.
        if ((f & 2) && tu > tuT && ax - 32 < xc + MASK_X && ax > xc - MASK_X) {
          nx = px + DX[(rot + 3) & 3]; ny = py + DY[(rot + 3) & 3];
          M.cornersInto(ny * W + nx, nzA);
          yA = ay + 16 - zl * 8 + (zl > nzA[cB] ? 0 : FEET);
          yB = ay - zt * 8 + (zt > nzA[cR] ? 0 : FEET);
          if (yA < yLim || yB < yLim) (q || (q = [])).push(ax - 32, yA, ax, yB);
        }
      }
    }
    if (!q) return (cl.lists[i] = null);
    // Per half column keep only the curtains no other one contains, then
    // build the clip: one polygon per layer = everything except its curtains.
    var cols = {}, order = [], k, j, layers = 0;
    for (k = 0; k < q.length; k += 4) {
      var list = cols[q[k]];
      if (!list) { list = cols[q[k]] = []; order.push(q[k]); }
      var dominated = false;
      for (j = list.length - 1; j >= 0; j--) {
        var o = list[j];
        if (q[o + 1] <= q[k + 1] && q[o + 3] <= q[k + 3]) { dominated = true; break; }
        if (q[k + 1] <= q[o + 1] && q[k + 3] <= q[o + 3]) list.splice(j, 1);
      }
      if (!dominated) list.push(k);
    }
    order.sort(function (a, b) { return b - a; });
    var kept = [];
    for (k = 0; k < order.length; k++) {
      list = cols[order[k]];
      if (list.length > layers) layers = list.length;
      for (j = 0; j < list.length; j++) kept.push(q[list[j]], q[list[j] + 1], q[list[j] + 2], q[list[j] + 3]);
    }
    var paths = [];
    for (var L = 0; L < layers; L++) {
      var p = new Path2D();
      p.moveTo(-BIG, -BIG); p.lineTo(BIG, -BIG); p.lineTo(BIG, BIG);
      for (k = 0; k < order.length; k++) {
        if (cols[order[k]].length <= L) continue;
        j = cols[order[k]][L];
        p.lineTo(q[j + 2], BIG); p.lineTo(q[j + 2], q[j + 3]); p.lineTo(q[j], q[j + 1]); p.lineTo(q[j], BIG);
      }
      p.lineTo(-BIG, BIG);
      p.closePath();
      paths.push(p);
    }
    return (cl.lists[i] = { q: kept, paths: paths });
  }
  // Does the mask touch the box x0..x1 whose lowest row is y1?
  function maskHits(m, x0, x1, y1) {
    var q = m.q;
    for (var k = 0; k < q.length; k += 4) {
      if (x0 < q[k + 2] && x1 > q[k] && (y1 > q[k + 1] || y1 > q[k + 3])) return true;
    }
    return false;
  }

  // ------------------------------------------------------------ terrain cells
  // One cache per (scale, rotation), but ONE memory budget for all of them:
  // caches no live view shows are released as soon as a view changes zoom or
  // rotation, and beyond the budget the least recently drawn cells go first.
  var caches = {}, canvasPool = {}, cellBytes = 0, cellCount = 0, cellClock = 0;
  /** Memory budget of the terrain cell caches in MB. Cells on screen are never dropped. */
  R.cellBudgetMB = 96;
  var POOL_MAX = 12;
  function Cache(k, rot) {
    this.id = k + '|' + rot;
    this.k = k; this.rot = rot;
    // cell size in device px: about 512 L-px square, which keeps the painting
    // of one cell near 2 ms at every zoom (a 256 px cell at zoom 0.25 took 9 ms,
    // more than a frame's budget for new cells)
    this.S = k <= 0.25 ? 128 : k <= 0.5 ? 256 : 512;
    this.cells = new Map();
  }
  function getCache(k, rot) {
    var id = k + '|' + rot;
    return caches[id] || (caches[id] = new Cache(k, rot));
  }
  Cache.prototype.get = function (ci, cj) {
    var key = (ci + 2048) * 4096 + (cj + 2048), c = this.cells.get(key);
    if (!c) {
      // (its canvas is made when it is first painted: a zoom change asks for a hundred cells at once)
      c = { cv: null, ctx: null, dirty: true, painted: false, d: 0, shown: 0, tiles: 0, used: 0, key: key, ci: ci, cj: cj };
      this.cells.set(key, c);
      cellCount++;
      cellBytes += this.S * this.S * 4;
    }
    return c;
  };
  Cache.prototype.drop = function (c) {
    var pool = canvasPool[this.S] || (canvasPool[this.S] = []);
    this.cells.delete(c.key);
    cellCount--;
    cellBytes -= this.S * this.S * 4;
    if (c.cv && pool.length < POOL_MAX) pool.push(c.cv);
    dropWater(c, this.S);
  };
  Cache.prototype.clear = function () {
    var self = this;
    this.cells.forEach(function (c) { self.drop(c); });
  };
  Cache.prototype.render = function (cell) {
    var S = this.S, k = this.k, rot = this.rot, W = M.W, H = M.H;
    if (!cell.cv) {
      var pool = canvasPool[S] || (canvasPool[S] = []);
      cell.cv = pool.pop() || X.makeCanvas(S, S);
      cell.ctx = cell.cv.getContext('2d');
    }
    var ctx = cell.ctx;
    cell.tiles = 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, S, S);
    ctx.setTransform(k, 0, 0, k, -cell.ci * S, -cell.cj * S);
    ctx.lineWidth = 1 / k;
    ctx.lineJoin = 'round';
    var lx0 = cell.ci * S / k, lx1 = lx0 + S / k, ly0 = cell.cj * S / k, ly1 = ly0 + S / k;
    var rg = mapRange(rot);
    var c0 = Math.max(rg.c0, Math.floor(lx0 / 32) - 1), c1 = Math.min(rg.c1, Math.ceil(lx1 / 32) + 1);
    var d0 = Math.max(rg.d0, Math.floor((ly0 + SKIRT_Z * 8 - 32) / 16) - 1);
    var d1 = Math.min(rg.d1, Math.ceil((ly1 + terrainMaxZ() * 8) / 16) + 1);
    var opt = R.opt, nt = 0, firstWet = -1, paintTile = G.skins.resolve('terrain', 'paintTile');
    grassOn = grassState();
    if (paintedTiles.length < 8192) paintedTiles = new Int32Array(8192);
    for (var d = d0; d <= d1; d++) {
      var tu0 = Math.ceil((c0 + d) / 2), tu1 = Math.floor((c1 + d) / 2);
      for (var tu = tu0; tu <= tu1; tu++) {
        var tv = d - tu, x, y;
        if (rot === 0) { x = tu; y = tv; } else if (rot === 1) { x = -tv - 1; y = tu; }
        else if (rot === 2) { x = -tu - 1; y = -tv - 1; } else { x = tv; y = -tu - 1; }
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        // Skip tiles entirely above or below the cell.
        var ay = d * 16, ti = y * W + x, b = M.base[ti];
        if (ay - (b + 4) * 8 > ly1 + 8 && ay - Math.max(b + 4, M.water[ti]) * 8 > ly1 + 8) continue;
        paintTile(ctx, rot, x, y, opt, k);
        cell.tiles++;
        if (nt === paintedTiles.length) { var grown = new Int32Array(nt * 2); grown.set(paintedTiles); paintedTiles = grown; }
        if (firstWet < 0 && M.water[ti] > b) firstWet = nt;
        paintedTiles[nt++] = ti;
      }
    }
    paintWaterMask2(this, cell, nt, firstWet);
    cell.dirty = false; cell.stale = false;
    cell.painted = true;
    R.stats.cellsRendered++;
  };
  // ------------------------------------------------------------- water pass
  // Water stays in the terrain cells (painted as before, so a cell alone is
  // a complete picture and land in front of a lake hides it exactly). Its
  // movement is a layer of its own, drawn every frame after the cells and
  // before the floor pass: per cell with water, a mask of the water surface
  // a viewer can see there (made with the cell: land in front erases it),
  // and a composite of the moving layer cut to that mask, made again when
  // the animation moves to its next frame. Nothing is repainted per tile.
  //
  // R.water is the hook a skin replaces:
  //   frames, periodMs  frames of the cycle, and its length in real time
  //   paint(ctx, o)     draws frame o.frame of the moving layer for one cell
  //                     into ctx, which has the cell's L-px transform set;
  //                     o = {k, rot, frame, frames, S, ci, cj, tiles}, tiles =
  //                     [x, y, level, ...] of the water tiles painted in the
  //                     cell (a per-tile painter such as eight-frame ripple
  //                     sprites uses them); the result is cut to the mask
  //   alpha             opacity of the layer over the cells
  // The flat look's default: a cheap two-tone shimmer, light and dark
  // glints that come and go over four frames.
  var paintedTiles = new Int32Array(0), waterTmp = [];
  var waterStat = { cells: 0, tiles: 0, rebuilt: 0 };
  R.water = {
    animated: true,
    frames: 4,
    periodMs: 1800,
    alpha: 1,
    paint: function (ctx, o) { flatShimmer(ctx, o); },
    cols: WATER_COLS,     // the colours painted into the cells: shallow, middle, deep
  };
  /** {cells, tiles, rebuilt}: water cells drawn in the last frame of the main view, their water tiles, composites made. */
  R.waterStats = function () { return { cells: waterStat.cells, tiles: waterStat.tiles, rebuilt: waterStat.rebuilt }; };
  // Build the mask of cell's visible water from the tiles just painted into
  // it (in painter order); tiles before the first wet one lie behind all
  // water and cannot hide any.
  function paintWaterMask2(cache, cell, nt, firstWet) {
    var S = cache.S, k = cache.k, rot = cache.rot, W = M.W;
    if (firstWet < 0 || !WT('animated')) { dropWater(cell, S); return; }
    if (!cell.wm) {
      cell.wm = X.makeCanvas(S, S); cell.wmx = cell.wm.getContext('2d');
      cellBytes += S * S * 4;
    }
    var m = cell.wmx, n, list = [], tilePaint = G.skins.resolve('terrain', 'paintTile');
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.clearRect(0, 0, S, S);
    m.setTransform(k, 0, 0, k, -cell.ci * S, -cell.cj * S);
    m.lineWidth = 1 / k;
    m.lineJoin = 'round';
    for (n = firstWet; n < nt; n++) {
      var ti = paintedTiles[n], x = ti % W, y = (ti - x) / W;
      tilePaint(m, rot, x, y, R.opt, k, true);
      if (M.water[ti] > M.base[ti]) list.push(x, y, M.water[ti]);
    }
    m.globalCompositeOperation = 'source-over';
    cell.wt = list;
    cell.wph = -1;       // the composite is stale
  }
  function dropWater(cell, S) {
    if (cell.wm) { cellBytes -= S * S * 4; cell.wm = cell.wmx = null; }
    if (cell.wc) { cellBytes -= S * S * 4; cell.wc = cell.wcx = null; }
    cell.wt = null;
  }
  /** Frame of the water animation at real time t (ms). */
  function waterFrame(t) {
    var frames = WT('frames');
    return Math.floor(t / (WT('periodMs') / frames)) % frames;
  }
  // A field of the active skin's water look (terrain.water; the flat skin's is R.water).
  function WT(f) { return G.skins.resolve('terrain.water', f); }
  R.waterFrame = function () { return waterFrame(R.time || G.platform.now()); };
  // The composite of one cell for frame f, made when missing or stale.
  function waterLayer(cache, cell, f) {
    var S = cache.S;
    if (!cell.wc) {
      cell.wc = X.makeCanvas(S, S); cell.wcx = cell.wc.getContext('2d');
      cellBytes += S * S * 4;
    }
    if (cell.wph === f) return cell.wc;
    var c = cell.wcx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, S, S);
    c.setTransform(cache.k, 0, 0, cache.k, -cell.ci * S, -cell.cj * S);
    try {
      WT('paint')(c, { k: cache.k, rot: cache.rot, frame: f, frames: WT('frames'), S: S, ci: cell.ci, cj: cell.cj, tiles: cell.wt });
    } catch (e) { G.reportError(e, 'water'); }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(cell.wm, 0, 0);
    c.globalCompositeOperation = 'source-over';
    cell.wph = f;
    waterStat.rebuilt++;
    return cell.wc;
  }
  // The flat shimmer: per frame a pattern of short glints along the view's
  // u axis, a light set and a darker set, each glint lit in some frames only
  // and swaying a few L-px back and forth. The pattern repeats every 4 x 4
  // tiles; one canvas per (scale, frame).
  var shimmerPat = {}, SH_W = 256, SH_H = 128;
  function shimmerCanvas(k, f, frames) {
    var key = k + ':' + f + ':' + frames, c = shimmerPat[key];
    if (c) return c;
    var w = Math.max(1, Math.round(SH_W * k)), h = Math.max(1, Math.round(SH_H * k));
    c = shimmerPat[key] = X.makeCanvas(w, h);
    var g = c.getContext('2d'), sway = [0, 1, 2, 1][f % 4] * 2.5;
    g.setTransform(w / SH_W, 0, 0, h / SH_H, 0, 0);
    g.lineCap = 'round';
    for (var n = 0; n < 34; n++) {
      var hx = U.hash01(n, 1, 77), hy = U.hash01(n, 2, 77), on = U.hash01(n, 3 + f, 77);
      var light = n % 3 !== 0, len = 3.5 + U.hash01(n, 4, 77) * 6;
      if (on < 0.45) continue;                       // this glint is out in this frame
      var a = (on - 0.45) / 0.55;
      g.strokeStyle = light ? 'rgba(235,248,255,' + (0.16 + a * 0.3).toFixed(3) + ')' : 'rgba(20,70,130,' + (0.10 + a * 0.16).toFixed(3) + ')';
      g.lineWidth = light ? 1.3 : 1.6;
      var x = hx * SH_W + sway, y = hy * SH_H;
      for (var wx = -1; wx <= 1; wx++) {            // drawn wrapped, so the pattern tiles seamlessly
        for (var wy = -1; wy <= 1; wy++) {
          var px = x + wx * SH_W, py = y + wy * SH_H;
          if (px + len < 0 || px - len > SH_W || py < -4 || py > SH_H + 4) continue;
          g.beginPath(); g.moveTo(px - len, py - len / 2); g.lineTo(px + len, py + len / 2); g.stroke();
        }
      }
    }
    return c;
  }
  function flatShimmer(ctx, o) {
    var c = shimmerCanvas(o.k, o.frame, o.frames), S = o.S;
    var pat = ctx.createPattern(c, 'repeat');
    // (device px, anchored at the L-px origin so that neighbouring cells join)
    ctx.setTransform(1, 0, 0, 1, -o.ci * S, -o.cj * S);
    ctx.fillStyle = pat;
    ctx.fillRect(o.ci * S, o.cj * S, S, S);
  }

  // Release every cache that no live view is showing.
  function releaseUnusedCaches() {
    for (var id in caches) {
      var live = false;
      for (var n = 0; n < R.views.length; n++) if (R.views[n].k + '|' + R.views[n].rot === id || R.views[n].prevCache === caches[id]) { live = true; break; }
      if (!live) { caches[id].clear(); delete caches[id]; }
    }
  }
  // Over budget: drop the least recently drawn cells, never one that a live
  // view drew in its latest frame.
  function trimCells() {
    var budget = R.cellBudgetMB * 1048576;
    if (cellBytes <= budget) return;
    var list = [], id, n;
    for (id in caches) {
      var ca = caches[id], keep = -1;
      for (n = 0; n < R.views.length; n++) {
        var v = R.views[n];
        if (v.k + '|' + v.rot === id && (keep < 0 || v.cellStamp < keep)) keep = v.cellStamp;
      }
      ca.cells.forEach(function (c) { if (keep < 0 || c.used < keep) list.push([c.used, ca, c]); });
    }
    list.sort(function (a, b) { return a[0] - b[0]; });
    for (n = 0; n < list.length && cellBytes > budget * 0.8; n++) list[n][1].drop(list[n][2]);
  }
  /** {cells, bytes, caches} held by the terrain cell caches right now. */
  R.cellStats = function () {
    var nc = 0;
    for (var id in caches) nc++;
    return { cells: cellCount, bytes: cellBytes, caches: nc };
  };
  /** Mark every cached terrain cell dirty (options or styles changed). */
  /**
   * Paint every terrain cell again. stale: the land is the same and only its
   * look changed (an art skin switch): a painted cell keeps showing its old
   * picture until it is painted again, nearest the middle of the view first,
   * as the frame's budget allows (outside a frame, all at once).
   */
  R.flushTerrain = function (stale) {
    for (var id in caches) caches[id].cells.forEach(function (c) { if (stale && c.painted && !c.dirty) c.stale = true; else c.dirty = true; });
  };
  function resetTerrain() {
    terrainVersion++;
    for (var id in caches) caches[id].clear();
    var n = M.W * M.H;
    prevTop = new Int16Array(n);
    for (var i = 0; i < n; i++) prevTop[i] = tileTop(i);
  }
  // Mark dirty the cells that show the tiles of a rectangle, their land and
  // up to `above` L-px over it (something drawn on the land, not the land).
  // soft: a painted cell is only marked stale (painted again within the
  // frame budget, showing its old picture until then), as after a skin switch.
  function dirtyTiles(x0, y0, x1, y1, above, soft) {
    var W = M.W, H = M.H, x, y, id;
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 800) { R.flushTerrain(soft); return; }
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        var top = tileTop(y * W + x);
        for (id in caches) {
          var ca = caches[id];
          if (!ca.cells.size) continue;
          var tu = viewTu(x, y, ca.rot), tv = viewTv(x, y, ca.rot), k = ca.k, S = ca.S;
          var ax = (tu - tv) * 32, ay = (tu + tv) * 16;
          var i0 = Math.floor((ax - 34) * k / S), i1 = Math.floor((ax + 34) * k / S);
          var j0 = Math.floor((ay - top * 8 - above - 3) * k / S), j1 = Math.floor((ay + 34 - SKIRT_Z * 8) * k / S);
          for (var cj = j0; cj <= j1; cj++) {
            for (var ci = i0; ci <= i1; ci++) {
              var c = ca.cells.get((ci + 2048) * 4096 + (cj + 2048));
              if (!c) continue;
              if (!soft || !c.painted) c.dirty = true;
              else if (!c.dirty) c.stale = true;
            }
          }
        }
      }
    }
  }
  function terrainChanged(x0, y0, x1, y1) {
    terrainVersion++;
    var W = M.W, H = M.H;
    if (prevTop.length !== W * H) { resetTerrain(); return; }
    // the relief tone of a tile reads the land up to three tiles away
    x0 = Math.max(0, x0 - 3); y0 = Math.max(0, y0 - 3); x1 = Math.min(W - 1, x1 + 3); y1 = Math.min(H - 1, y1 + 3);
    var big = (x1 - x0 + 1) * (y1 - y0 + 1) > 800, x, y, i, id;
    if (big) R.flushTerrain();
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        i = y * W + x;
        var top = tileTop(i), mark = top > prevTop[i] ? top : prevTop[i];
        prevTop[i] = top;
        if (big) continue;
        for (id in caches) {
          var ca = caches[id];
          if (!ca.cells.size) continue;
          var tu = viewTu(x, y, ca.rot), tv = viewTv(x, y, ca.rot), k = ca.k, S = ca.S;
          var ax = (tu - tv) * 32, ay = (tu + tv) * 16;
          var i0 = Math.floor((ax - 34) * k / S), i1 = Math.floor((ax + 34) * k / S);
          var j0 = Math.floor((ay - mark * 8 - 3) * k / S), j1 = Math.floor((ay + 34 - SKIRT_Z * 8) * k / S);
          for (var cj = j0; cj <= j1; cj++) {
            for (var ci = i0; ci <= i1; ci++) {
              var c = ca.cells.get((ci + 2048) * 4096 + (cj + 2048));
              if (c) c.dirty = true;
            }
          }
        }
      }
    }
  }
  G.events.on('mapChanged', function (e) {
    if (e.terrain) terrainChanged(e.x0, e.y0, e.x1, e.y1);
    worldMarksChanged(e.x0, e.y0, e.x1, e.y1);
    tileFlagsChanged(e.x0, e.y0, e.x1, e.y1);
  });
  G.events.on('mapReset', function () {
    resetTerrain();
    worldMarks = null;
    if (M.W && M.H) rebuildTileFlags();
    else { tileFlags = null; elevatedFloorCount = 0; }
    pkTileA.length = 0;
  });

  // ------------------------------------------------------- the park fence
  // A low wooden fence along every edge between the park's own land and
  // land it does not own (on the map, not along the map's edge), open where
  // a park gate stands outside the edge. Drawn per frame in the tile pass,
  // as two extra ops of the owned tile: its back edges before everything on
  // the tile, its front edges after it, so guests and trees sort against it
  // in all four rotations (and a cliff in front masks it like the rest).
  // worldMarks[i] bits 0..3: fence on the edge in map direction 0..3; bit
  // 4: a "land for sale" sign stands here, bit 5: a "construction rights
  // for sale" sign (both shown with the ownership overlay at zoom 1 and
  // closer, on a sparse grid of the tiles for sale). Kept per tile and
  // updated for the rectangle of each map change.
  var worldMarks = null;
  function hasGate(i) {
    var l = M.els[i];
    if (!l) return false;
    for (var n = 0; n < l.length; n++) if (l[n].t === 'path' && l[n].gate) return true;
    return false;
  }
  function markTile(x, y) {
    var W = M.W, H = M.H, i = y * W + x, own = M.own, b = 0;
    if (own[i] === G.C.OWN_OWNED) {
      for (var d = 0; d < 4; d++) {
        var nx = x + DX[d], ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        var ni = ny * W + nx;
        if (own[ni] !== G.C.OWN_OWNED && !hasGate(ni)) b |= 1 << d;
      }
    }
    if (own[i] === G.C.OWN_FOR_SALE && x % 3 === 1 && y % 3 === 1 && M.water[i] <= M.base[i]) b |= 16;
    else if (own[i] === G.C.OWN_RIGHTS_SALE && !(x & 1) && !(y & 1)) b |= 32;
    worldMarks[i] = b;
  }
  function worldMarksAll() {
    var W = M.W, H = M.H;
    worldMarks = new Uint8Array(W * H);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) markTile(x, y);
  }
  function worldMarksChanged(x0, y0, x1, y1) {
    if (!worldMarks || worldMarks.length !== M.W * M.H) { worldMarks = null; return; }
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(M.W - 1, x1 + 1); y1 = Math.min(M.H - 1, y1 + 1);
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) markTile(x, y);
  }
  /** Fence bits of tile (x, y): bit d set when the park fence runs along its edge in map direction d. */
  R.fenceAt = function (x, y) {
    if (!M.inBounds(x, y)) return 0;
    if (!worldMarks || worldMarks.length !== M.W * M.H) worldMarksAll();
    return worldMarks[y * M.W + x] & 15;
  };
  /**
   * The fence look, a hook a skin replaces: sprite(view, vd, dh) returns the
   * sprite of one edge on view side vd (0 back right, 1 front right, 2 front
   * left, 3 back left), anchored at the tile centre at the height of the
   * edge's first corner (clockwise), its second corner dh zu higher.
   * height: zu the fence stands above the land. An edge whose both corners
   * lie under water is not drawn.
   */
  R.fence = { show: true, height: 2.2, sprite: fenceSprite };
  var VCU = [-0.5, 0.5, 0.5, -0.5], VCV = [-0.5, -0.5, 0.5, 0.5];   // view corners top, right, bottom, left (tile-local u, v)
  var fenceTabs = {};      // per scale: sprite handles by side and rise (a string key per edge and frame cost too much)
  G.events.on('skinChanged', function () { fenceTabs = {}; });
  function fenceSprite(view, vd, dh) {
    var t = fenceTabs[view.k] || (fenceTabs[view.k] = []), j = vd * 64 + dh + 32;
    return t[j] || (t[j] = fenceSprite1(view, vd, dh));
  }
  function fenceSprite1(view, vd, dh) {
    return view.sprite('park.fence:' + vd + ':' + dh, function () {
      var k = view.k;
      return { w: 76, h: 112, ax: 38, ay: 72, draw: function (c) {
        var p = I.pen(c, 0), a = vd, b = (vd + 1) & 3, iu = -DX[vd] * 0.05, iv = -DY[vd] * 0.05;
        var u0 = VCU[a] + iu, v0 = VCV[a] + iv, u1 = VCU[b] + iu, v1 = VCV[b] + iv, hgt = G.skins.resolve('terrain.fence', 'height');
        var lw = Math.max(1.5, 1.1 / k);
        // posts: at both corners and the middle (a corner post of two edges is drawn twice, in place)
        var post = '#6b4a2b', rail = X.PAL.wood, hi = '#d9ab70', ts = [0, 0.5, 1], n;
        for (n = 0; n < 3; n++) {
          var t = ts[n], pu = u0 + (u1 - u0) * t, pv = v0 + (v1 - v0) * t, pz = dh * t;
          p.box(pu - 0.025, pv - 0.025, pz - 0.3, pu + 0.025, pv + 0.025, pz + hgt, post);
        }
        var rz = [hgt * 0.42, hgt * 0.84];
        for (n = 0; n < 2; n++) {
          p.line(u0, v0, rz[n], u1, v1, rz[n] + dh, rail, lw * 1.25);
          p.line(u0, v0, rz[n] + 0.12, u1, v1, rz[n] + 0.12 + dh, hi, lw * 0.5);
        }
      } };
    });
  }
  // Fence ops of tile i (view bits: 1 back right, 2 back left, 4 front right, 8 front left).
  function fenceView(i, rot) {
    var b = worldMarks[i];
    if (!b) return 0;
    return (b & 48) | ((b >> rot) & 1) | (((b >> ((rot + 3) & 3)) & 1) << 1) | (((b >> ((rot + 1) & 3)) & 1) << 2) | (((b >> ((rot + 2) & 3)) & 1) << 3);
  }
  var fcz = [0, 0, 0, 0];
  function drawFenceEdge(view, ctx, x, y, vd) {
    var rot = view.rot, i = y * M.W + x;
    M.cornersInto(i, fcz);
    var ha = fcz[(vd + rot) & 3], hb = fcz[(vd + 1 + rot) & 3], wz = M.water[i];
    if (wz > M.base[i] && wz > Math.max(ha, hb)) return;    // standing in water: a lake runs on under the boundary
    var tu = viewTu(x, y, rot), tv = viewTv(x, y, rot);
    view.blit(ctx, G.skins.resolve('terrain.fence', 'sprite')(view, vd, hb - ha), (tu - tv) * 32, (tu + tv + 1) * 16 - ha * 8);
  }
  // kind 3: back edges, kind 4: front edges (opA = the view bits)
  function drawWorldOp(view, ctx, kind, bits, x, y) {
    if (kind === 3) {
      if (bits & 2) drawFenceEdge(view, ctx, x, y, 3);
      if (bits & 1) drawFenceEdge(view, ctx, x, y, 0);
    } else {
      if (bits & 8) drawFenceEdge(view, ctx, x, y, 2);
      if (bits & 4) drawFenceEdge(view, ctx, x, y, 1);
      if ((bits & 48) && R.opt.ownership && view.zoom >= 1) {
        var i = y * M.W + x, z = Math.max(M.surfaceZ(x + 0.5, y + 0.5), M.water[i]), tu = viewTu(x, y, view.rot), tv = viewTv(x, y, view.rot);
        view.blit(ctx, saleSign(view, bits & 32 ? 'rights' : 'land'), (tu - tv) * 32, (tu + tv + 1) * 16 - z * 8);
      }
    }
  }
  // A small sign on a post, shown with the ownership overlay on land for sale (a yellow board with
  // the money sign) and on construction rights for sale (a violet board with a hammer), in the
  // colours of the overlay's fills.
  function saleSign(view, kind) {
    return view.sprite('park.sale:' + kind, function () {
      return { w: 36, h: 40, ax: 18, ay: 34, draw: function (c) {
        var p = I.pen(c, 0), rights = kind === 'rights';
        p.shadow(0, 0, 0, 0.08, 0.2);
        p.box(-0.02, -0.02, 0, 0.02, 0.02, 2.6, '#6b4a2b');
        var bx = 0, by = p.sy(0, 0, 2.9);
        c.fillStyle = 'rgba(30,24,16,0.35)'; c.fillRect(bx - 8, by - 7, 17, 11);
        c.fillStyle = rights ? '#a875f5' : '#f4cf45'; c.fillRect(bx - 9, by - 8, 17, 11);
        c.strokeStyle = '#3a2a14'; c.lineWidth = 0.9; c.strokeRect(bx - 9, by - 8, 17, 11);
        if (rights) {
          // a hammer: handle and head
          c.strokeStyle = '#fbfaf5'; c.lineWidth = 1.6; c.lineCap = 'round';
          c.beginPath(); c.moveTo(bx - 3.5, by + 1); c.lineTo(bx + 1.5, by - 4); c.stroke();
          c.fillStyle = '#fbfaf5';
          c.beginPath(); c.moveTo(bx - 1, by - 6.5); c.lineTo(bx + 2.5, by - 3); c.lineTo(bx + 4.2, by - 4.7); c.lineTo(bx + 0.7, by - 8.2); c.closePath(); c.fill();
        } else {
          c.fillStyle = '#3a2a14'; c.font = 'bold 9px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText('$', bx - 0.5, by - 2.3);
        }
      } };
    });
  }

  // -------------------------------------------------------------------- View
  R.views = [];
  /** Real time (ms) and fractional sim time (ticks) of the frame being drawn, for animation. */
  R.time = 0;
  R.simTime = 0;
  /** The main full-page view (set by boot). */
  R.main = null;
  R.stats = { tiles: 0, els: 0, ents: 0, cells: 0, cellsRendered: 0, clips: 0, pages: 0 };
  var SPR = G.sprites, lastPage = null;   // lastPage: the atlas page of the last sprite drawn (stats.pages counts the changes)

  /**
   * Create a viewport on a canvas. The main view is one of these; windows
   * embed more of them (see G.w.viewport).
   * @param {HTMLCanvasElement} canvas
   * @param {object} [o] {x, y, z, zoom, rot, follow, main, ghosts}
   *   follow: () => ({x, y, z} | null), re-centres the camera every frame
   * @returns {View}
   */
  R.createViewport = function (canvas, o) {
    var v = new View(canvas, o || {});
    R.views.push(v);
    return v;
  };

  function View(canvas, o) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cam = { x: o.x || 0, y: o.y || 0, z: o.z || 0 };
    this.zoom = o.zoom || 1;
    this.rot = (o.rot || 0) & 3;
    this.follow = o.follow || null;
    this.main = !!o.main;
    this.dpr = 1; this.k = this.zoom;
    this.w = 0; this.h = 0; this.cw = 0; this.ch = 0;
    this.ox = 0; this.oy = 0;
    this.vx0 = 0; this.vy0 = 0; this.vx1 = 0; this.vy1 = 0;
    this.frame = 0;
    this.orphan = 0;
    this.destroyed = false;
    this.fixedSize = o.w && o.h ? { w: o.w, h: o.h } : null;
    // entity pool
    this.eN = 0; this.eCap = 0;
    this.eLx = new Float32Array(0); this.eLy = new Float32Array(0); this.eZ = new Float32Array(0);
    this.eKey = new Float32Array(0); this.eNext = new Int32Array(0); this.eAlpha = new Float32Array(0);
    this.eClip = new Int32Array(0); this.eClipZ = new Float32Array(0);
    this.eSpr = []; this.eFn = []; this.eData = []; this.eKind = []; this.eId = [];
    this.head = new Int32Array(0); this.hStamp = new Int32Array(0);
    this.stamp = 0;
    this.cacheId = '';
    this.cellStamp = 0;
    this.curAlpha = 1;
    this._skyGrad = null; this._skyCh = 0; this._skyTop = ''; this._skyBot = '';
    this.resize();
  }
  var P = View.prototype;
  R.View = View;

  /** Re-read the canvas CSS size and device pixel ratio. */
  P.resize = function () {
    var cv = this.canvas, dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    var w = this.fixedSize ? this.fixedSize.w : cv.clientWidth, h = this.fixedSize ? this.fixedSize.h : cv.clientHeight;
    if (!w || !h) { w = this.w || 2; h = this.h || 2; }
    this.w = w; this.h = h; this.dpr = dpr;
    this.cw = Math.round(w * dpr); this.ch = Math.round(h * dpr);
    if (cv.width !== this.cw) cv.width = this.cw;
    if (cv.height !== this.ch) cv.height = this.ch;
    this.k = this.zoom * dpr;
  };
  /** Remove the view from the render loop. */
  P.destroy = function () {
    if (this.destroyed) return;
    this.destroyed = true;
    U.remove(R.views, this);
    releaseUnusedCaches();
  };
  P._offsets = function () {
    var c = this.cam, rot = this.rot, u = I.u(c.x, c.y, rot), v = I.v(c.x, c.y, rot);
    this.ox = Math.round(this.cw / 2 - (u - v) * 32 * this.k);
    this.oy = Math.round(this.ch / 2 - ((u + v) * 16 - c.z * 8) * this.k);
  };
  /** L-px x of a world position. */
  P.lx = function (x, y) { return (I.u(x, y, this.rot) - I.v(x, y, this.rot)) * 32; };
  /** L-px y of a world position. */
  P.ly = function (x, y, z) { return (I.u(x, y, this.rot) + I.v(x, y, this.rot)) * 16 - z * 8; };
  /** World position -> CSS px relative to the canvas: {x, y}. */
  P.worldToScreen = function (x, y, z) {
    this._offsets();
    return { x: (this.lx(x, y) * this.k + this.ox) / this.dpr, y: (this.ly(x, y, z || 0) * this.k + this.oy) / this.dpr };
  };
  /** Sprite for this view's scale: see G.sprites.get. */
  P.sprite = function (key, make) { return G.sprites.get(key, this.k, make); };
  /** Draw a sprite with its anchor at L-px (lx, ly), snapped to device pixels. */
  P.blit = function (ctx, spr, lx, ly) {
    var k = this.k;
    if (!spr.img && !SPR.ready(spr) && !(spr = SPR.alt(spr))) return;
    if (spr.img !== lastPage) { lastPage = spr.img; R.stats.pages++; }
    spr.used = SPR.frame;
    ctx.drawImage(spr.img, spr.sx, spr.sy, spr.sw, spr.sh, Math.round(lx * k) / k - spr.ax, Math.round(ly * k) / k - spr.ay, spr.w, spr.h);
  };

  // ---- camera
  P.clampCam = function () {
    var c = this.cam;
    c.x = U.clamp(c.x, 0, M.W); c.y = U.clamp(c.y, 0, M.H);
  };
  /** Centre the camera on a world position. z defaults to the ground height. */
  P.centerOn = function (x, y, z) {
    if (this.main && this.follow) this.unfollow();        // (the player looks elsewhere: the view lets go of what it followed)
    this.cam.x = x; this.cam.y = y;
    this.cam.z = z !== undefined ? z : M.surfaceZ(x, y);
    this.clampCam();
  };
  /**
   * Keep the camera on something that moves: fn() -> {x, y, z} | null, asked every frame; null ends it.
   * On the main view any other move of the camera ends it too (a drag, the keys, the minimap, goTo), and
   * Escape. Emits 'viewFollow' (the view, true | false) when it starts and ends.
   */
  P.followWith = function (fn) {
    if (this.follow) this.unfollow();
    if (!fn) return;
    this.follow = fn;
    if (this.main) G.events.emit('viewFollow', this, true);
  };
  P.unfollow = function () {
    if (!this.follow) return;
    this.follow = null;
    if (this.main) G.events.emit('viewFollow', this, false);
  };
  G.events.on('gameUnload', function () { if (R.main) R.main.unfollow(); });
  /** Scroll by CSS pixels (positive dx moves the world left). */
  P.panPx = function (dx, dy) {
    if (this.main && this.follow && (dx || dy)) this.unfollow();
    var lx = dx / this.zoom, ly = dy / this.zoom;
    var du = (lx / 32 + ly / 16) / 2, dv = (ly / 16 - lx / 32) / 2, rot = this.rot, c = this.cam;
    // inverse rotation of (du, dv)
    if (rot === 0) { c.x += du; c.y += dv; } else if (rot === 1) { c.x -= dv; c.y += du; }
    else if (rot === 2) { c.x -= du; c.y -= dv; } else { c.x += dv; c.y -= du; }
    this.clampCam();
  };
  P.ZOOMS = [0.25, 0.5, 1, 2];
  /**
   * Set the zoom level, keeping the world point under CSS px (px, py) fixed
   * (defaults to the view centre).
   */
  P.setZoom = function (zoom, px, py) {
    if (this.ZOOMS.indexOf(zoom) < 0 || zoom === this.zoom) return;
    if (px === undefined) { px = this.w / 2; py = this.h / 2; }
    this._offsets();
    var k0 = this.k, lx = (px * this.dpr - this.ox) / k0, ly = (py * this.dpr - this.oy) / k0;
    this.zoom = zoom;
    this.k = zoom * this.dpr;
    // new L-px of the view centre so that (lx, ly) stays under (px, py)
    var clx = lx - (px * this.dpr - this.cw / 2) / this.k, cly = ly - (py * this.dpr - this.ch / 2) / this.k;
    var s = (cly + this.cam.z * 8) / 16, c = clx / 32, u = (s + c) / 2, v = (s - c) / 2, rot = this.rot;
    if (rot === 0) { this.cam.x = u; this.cam.y = v; } else if (rot === 1) { this.cam.x = -v; this.cam.y = u; }
    else if (rot === 2) { this.cam.x = -u; this.cam.y = -v; } else { this.cam.x = v; this.cam.y = -u; }
    this.clampCam();
    if (this.main) G.events.emit('viewChanged', this);
  };
  /** Zoom one level in (dir > 0) or out. */
  P.zoomStep = function (dir, px, py) {
    var i = this.ZOOMS.indexOf(this.zoom) + (dir > 0 ? 1 : -1);
    if (i >= 0 && i < this.ZOOMS.length) this.setZoom(this.ZOOMS[i], px, py);
  };
  /** Rotate the view by quarter turns, pivoting on the ground under the view centre. */
  P.rotate = function (dir) {
    var hit = this.screenToTile(this.w / 2, this.h / 2);
    if (hit) { this.cam.x = hit.wx; this.cam.y = hit.wy; this.cam.z = hit.z; }
    this.rot = (this.rot + (dir > 0 ? 1 : 3)) & 3;
    if (this.main) G.events.emit('viewChanged', this);
  };
  P.setRot = function (rot) {
    rot &= 3;
    while (this.rot !== rot) this.rotate(1);
  };

  // ---- entities
  P._grow = function () {
    var cap = Math.max(256, this.eCap * 2);
    function g32(a) { var b = new Float32Array(cap); b.set(a); return b; }
    function i32(a) { var b = new Int32Array(cap); b.set(a); return b; }
    this.eLx = g32(this.eLx); this.eLy = g32(this.eLy); this.eZ = g32(this.eZ); this.eKey = g32(this.eKey);
    this.eAlpha = g32(this.eAlpha); this.eClipZ = g32(this.eClipZ);
    this.eNext = i32(this.eNext); this.eClip = i32(this.eClip);
    this.eCap = cap;
  };
  // Insert entity record n into the bucket of tile index i, ordered by key.
  P._link = function (n, i, key) {
    var next = this.eNext, keys = this.eKey;
    if (this.hStamp[i] !== this.stamp) { this.hStamp[i] = this.stamp; this.head[i] = n; next[n] = -1; return; }
    var p = this.head[i];
    if (key < keys[p]) { next[n] = p; this.head[i] = n; return; }
    for (;;) {
      var q = next[p];
      if (q < 0 || key < keys[q]) break;
      p = q;
    }
    next[n] = next[p];
    next[p] = n;
  };
  // (wx, wy, wz): where it is drawn. (sx, sy, sz): where it sorts: the tile
  // whose turn draws it, the depth inside that tile, and the height that
  // decides its 4 zu band and which elements of the tile come before it.
  P._add = function (wx, wy, wz, sx, sy, sz, spr, fn, data, kind, id) {
    if (this.gOn) { this._gPush(wx, wy, wz, sx, sy, sz, spr, fn, data, kind, id); return; }
    var W = M.W, x = Math.floor(sx), y = Math.floor(sy);
    if (x < 0 || y < 0 || x >= W || y >= M.H) return;
    var rot = this.rot, u, v, su, sv;
    if (rot === 0) { u = wx; v = wy; su = sx; sv = sy; } else if (rot === 1) { u = wy; v = -wx; su = sy; sv = -sx; }
    else if (rot === 2) { u = -wx; v = -wy; su = -sx; sv = -sy; } else { u = -wy; v = wx; su = -sy; sv = sx; }
    var lx = (u - v) * 32, ly = (u + v) * 16 - wz * 8;
    if (lx < this.vx0 || lx > this.vx1 || ly < this.vy0 || ly > this.vy1) return;
    var n = this.eN++;
    if (n >= this.eCap) this._grow();
    var key = Math.floor(sz * 0.25 + 0.01) * 1024 + su + sv;
    this.eLx[n] = lx; this.eLy[n] = ly; this.eZ[n] = sz; this.eKey[n] = key; this.eAlpha[n] = this.curAlpha;
    this.eClip[n] = 0;
    this.eSpr[n] = spr; this.eFn[n] = fn; this.eData[n] = data; this.eKind[n] = kind; this.eId[n] = id;
    this._link(n, y * W + x, key);
    if (!floorDrawers) return;
    if (!tileFlags || tileFlags.length !== W * M.H) rebuildTileFlags();
    if (!elevatedFloorCount) return;
    // Near a camera-side edge of its tile: an ELEVATED floor in the next tile
    // (a bridge deck, a raised track bed) is painted after this entity and
    // would cut what reaches over it. Draw that part again in the turn of the
    // next tile, clipped to the deck. (Floors on the ground are painted
    // before everything, so they need nothing.)
    var fa = su - Math.floor(su), fb = sv - Math.floor(sv), r = this.gR >= 0 ? this.gR : spr ? spr.w * 0.0078 + 0.05 : 0.2;
    if (r > 0.5) r = 0.5;
    var nearE = fa > 1 - r, nearS = fb > 1 - r;
    if (nearE || nearS) {
      var dE = (rot + 1) & 3, dS = (rot + 2) & 3, H = M.H, tf = tileFlags;
      var ex = x + DX[dE], ey = y + DY[dE];
      if (nearE && ex >= 0 && ey >= 0 && ex < W && ey < H && (tf[ey * W + ex] & 2)) this._strip(n, ex, ey, sz, key);
      var sx2 = x + DX[dS], sy2 = y + DY[dS];
      if (nearS && sx2 >= 0 && sy2 >= 0 && sx2 < W && sy2 < H && (tf[sy2 * W + sx2] & 2)) this._strip(n, sx2, sy2, sz, key);
      if (nearE && nearS) {
        var cx = ex + DX[dS], cy = ey + DY[dS];
        if (cx >= 0 && cy >= 0 && cx < W && cy < H && (tf[cy * W + cx] & 2)) this._strip(n, cx, cy, sz, key);
      }
    }
  };
  P._strip = function (n, bx, by, sz, key) {
    var W = M.W;
    if (bx < 0 || by < 0 || bx >= W || by >= M.H) return;
    var bi = by * W + bx, l = M.els[bi];
    if (!l) return;
    for (var k = 0; k < l.length; k++) {
      var el = l[k], dr = drawers[el.t];
      if (!dr || !dr.floor || el.z > sz + 0.5 || el.z <= sz - 3 || groundFloor(dr, el, bx, by)) continue;
      var m = this.eN++;
      if (m >= this.eCap) this._grow();
      this.eLx[m] = this.eLx[n]; this.eLy[m] = this.eLy[n]; this.eZ[m] = sz; this.eKey[m] = key; this.eAlpha[m] = this.eAlpha[n];
      this.eClip[m] = bi + 1; this.eClipZ[m] = el.z;
      this.eSpr[m] = this.eSpr[n]; this.eFn[m] = this.eFn[n]; this.eData[m] = this.eData[n]; this.eKind[m] = this.eKind[n]; this.eId[m] = this.eId[n];
      this._link(m, bi, key);
      return;
    }
  };

  // ---- entity groups: the sprites of one thing (a person's legs, torso,
  // head and held item) drawn as one composite sprite (G.sprites.compose).
  // Between beginGroup() and endGroup() the adds of a provider are held
  // back; at the end, if they are all sprites sorted at one position (one
  // tile, one depth, one band: they would be drawn one right after the
  // other), they go in as ONE entity whose sprite is their composite, made
  // once per combination of parts and whole-pixel offsets and kept. The
  // picture is the same: the composite holds the parts at the device pixels
  // their own blits would hit (overlapping antialiased edges of two parts
  // may differ by a unit of rounding). Until the composite has its pixels,
  // or when the parts would not be drawn as a block (some culled, some not;
  // near the edge of an elevated floor where the parts' own widths decide
  // differently whether they are drawn again over it), they go in one by
  // one as before.
  var G_MAX = 8, grpTrie = {}, grpBytes = {};
  /** Composites made of entity groups (G.render.groupStats()). */
  var grpStat = { made: 0, resets: 0, used: 0, parts: 0 };
  R.groupStats = function () { var b = 0; for (var k in grpBytes) b += grpBytes[k]; return { made: grpStat.made, resets: grpStat.resets, bytes: b, used: grpStat.used, parts: grpStat.parts }; };
  /** Pixel bytes the composites of one scale may hold before they are all let go and made again. */
  R.groupMB = 48;
  /** false: entity groups are drawn part by part (as before composites). */
  R.groups = true;
  /**
   * The art skins whose people are grouped. Measured in live frames (busy
   * park, full crowd): in the flat skin the groups cost more than they save
   * (render 5.8 ms a frame against 4.6 without, 31 against 26 at a 5x CPU
   * throttle, although composites were used 40 times as often as made); in
   * the classic skin they save a little (38.3 against 39.3 ms at 5x).
   */
  R.groupSkins = { classic: true };
  var grpSkin = false;          // (R.groupSkins of the active skin, read once a frame by R.frame)
  /** New composites a frame at most. */
  R.groupNewMax = 24;
  var grpFrame = -1, grpNew = 0;
  var gSpr = [], gWx = new Float64Array(G_MAX), gWy = new Float64Array(G_MAX), gWz = new Float64Array(G_MAX), gFn = [], gData = [], gKind = [], gId = [];
  var gSx = new Float64Array(G_MAX), gSy = new Float64Array(G_MAX), gSz = new Float64Array(G_MAX);
  var gDx = [0, 0, 0, 0, 0, 0, 0, 0], gDy = [0, 0, 0, 0, 0, 0, 0, 0], gCx = gDx.slice(), gCy = gDx.slice(), gList = [];
  P.gOn = false; P.gN = 0; P.gR = -1;

  // ---- low detail
  // A cheaper picture for a machine that cannot draw the full one fast
  // enough: the crowd (guests, staff) drawn as one small figure each, the
  // picture the zoomed-out view uses (34-peeps.ui.js lowSprite), instead of
  // three to four sprites a person. The option 'detail' (Options, Display):
  //   'auto'  (default) on while frames are slow: the main view's frames
  //           come more than slowMs apart AND the renderer itself takes more
  //           than renderMs a frame (moving averages), for armMs on end. Off
  //           again, at the earliest holdMs after it went on, once for armMs
  //           on end either frames come less than fastMs apart, or the full
  //           picture would be cheap again: the renderer's cost now times
  //           what the crowd cost it (`ratio`, measured armMs after it went
  //           on) is under offMs, or the frame interval plus what the crowd
  //           would add is under slowMs - 8. The off test looks at the
  //           renderer's own cost, not only at the interval, so a display or
  //           a browser that paces frames at 30 Hz (a 30 Hz screen, a battery
  //           saver) does not keep it on after a slow spell ends. A machine
  //           that draws the full picture at 30 frames a second never sees it.
  //   'full'  never;  'low'  always.
  G.prefs.define('detail', 'auto', function (v) { return v === 'auto' || v === 'full' || v === 'low'; });
  var LD = R.lowDetail = {
    /** The cheaper picture is drawn now. */
    on: false,
    // (slowMs 36: an average above it means frames that do not keep 30 a second; at 40, frames
    // that came at 33 and 50 ms in turn, 20 to 30 a second, hovered round it and never armed it)
    slowMs: 36, renderMs: 15, fastMs: 24, offMs: 11, armMs: 2000, holdMs: 10000,
    /** Moving average of the frame interval (ms). */
    interval: 16.7,
    /** Times it went on and off (auto) since the start. */
    switches: 0,
    since: 0, cond: 0,
    /**
     * Renderer cost with the full crowd over the cost with the simple one
     * (1 to 4): the cost when it went on over the cost armMs later, so that
     * the full picture's cost can be told while the simple one is drawn.
     */
    ratio: 0, fullMs: 0,
    /**
     * Called by the frame loop once a frame with the time t and the interval
     * dt since the last frame; drew: whether this frame drew the picture.
     */
    update: function (t, dt, drew) {
      var mode = G.prefs.get('detail'), was = LD.on;
      if (mode !== 'auto') { LD.on = mode === 'low'; LD.cond = 0; }
      else {
        if (dt > 0 && dt < 500) LD.interval += (dt - LD.interval) * 0.1;
        if (!drew || !G.state || (G.ui.title && G.ui.title.visible)) { LD.cond = 0; }
        else if (!LD.on) {
          if (LD.interval > LD.slowMs && R.perf.frameMs > LD.renderMs) { if (!LD.cond) LD.cond = t; } else LD.cond = 0;
          if (LD.cond && t - LD.cond >= LD.armMs) { LD.on = true; LD.since = t; LD.cond = 0; LD.switches++; LD.fullMs = R.perf.frameMs; LD.ratio = 0; }
        } else {
          var fm = R.perf.frameMs;
          if (!LD.ratio && t - LD.since >= LD.armMs) LD.ratio = Math.max(1, Math.min(4, LD.fullMs / Math.max(0.1, fm)));
          var full = fm * (LD.ratio || 4);
          if (LD.interval < LD.fastMs || (LD.ratio && (full < LD.offMs || LD.interval + full - fm < LD.slowMs - 8))) { if (!LD.cond) LD.cond = t; } else LD.cond = 0;
          if (LD.cond && t - LD.cond >= LD.armMs && t - LD.since >= LD.holdMs) { LD.on = false; LD.cond = 0; LD.switches++; }
        }
      }
      if (LD.on !== was) G.events.emit('lowDetail', LD.on);
    },
  };
  /**
   * A person kit's add(view, look, pose, frame, dir, x, y, z, kind, id, stride)
   * (G.skins.resolve('peep', 'add')) wrapped so that each person is one
   * entity group. Kept per function: providers ask for it every frame.
   */
  // Only people who hold still are grouped: a walker's picture changes every few frames and
  // with the fraction of a pixel he stands on. Measured, 3,000 guests at 1x: composites of whole
  // walkers were made ten times as often as they were used (20,000 a second); of legs and
  // torso alone (a few hundred colourings shared by the crowd) they were used, but the frame
  // rate fell from 60 to 40 with them, with the GPU's work (the main thread's was not more).
  // In the low detail mode (R.lowDetail) people are the flat kit's small figures in every skin.
  var grouped = new Map(), WALK = G.peepLook ? G.peepLook.POSE.WALK : -1;
  R.groupedAdd = function (add) {
    var g = grouped.get(add);
    if (!g) {
      g = function (view, look, pose, frame, dir, x, y, z, kind, id, stride) {
        if (LD.on && view.main && G.peepGfx) return G.peepGfx.add(view, look, pose, frame, dir, x, y, z, kind, id, stride);
        if (pose === WALK || stride !== undefined || !grpSkin) return add(view, look, pose, frame, dir, x, y, z, kind, id, stride);
        // (a kit that throws must not leave the group open for the rest of the frame)
        view.beginGroup();
        try { return add(view, look, pose, frame, dir, x, y, z, kind, id, stride); } finally { view.endGroup(); }
      };
      grouped.set(add, g);
    }
    return g;
  };
  P.beginGroup = function () { if (this.gN) this._gFlush(); this.gOn = true; };
  P.endGroup = function () { this.gOn = false; if (this.gN) this._gFlush(); };
  P._gPush = function (wx, wy, wz, sx, sy, sz, spr, fn, data, kind, id) {
    var n = this.gN;
    if (n === G_MAX) { this.gOn = false; this._gFlush(); this.gOn = true; n = 0; }
    gWx[n] = wx; gWy[n] = wy; gWz[n] = wz; gSx[n] = sx; gSy[n] = sy; gSz[n] = sz;
    gSpr[n] = spr; gFn[n] = fn; gData[n] = data; gKind[n] = kind; gId[n] = id;
    this.gN = n + 1;
  };
  // One by one, as without a group.
  P._gEach = function (n) {
    for (var i = 0; i < n; i++) this._add(gWx[i], gWy[i], gWz[i], gSx[i], gSy[i], gSz[i], gSpr[i], gFn[i], gData[i], gKind[i], gId[i]);
  };
  P._gFlush = function () {
    var n = this.gN, i, on = this.gOn;
    this.gN = 0; this.gOn = false;
    if (n < 2 || !R.groups) { this._gEach(n); this.gOn = on; return; }
    var sx = gSx[0], sy = gSy[0], sz = gSz[0], kind = gKind[0], id = gId[0];
    for (i = 0; i < n; i++) {
      if (!gSpr[i] || gSpr[i].lazy || gFn[i] || gSx[i] !== sx || gSy[i] !== sy || gSz[i] !== sz || gKind[i] !== kind || gId[i] !== id) break;
    }
    var W = M.W;
    if (i < n || Math.floor(sx) < 0 || Math.floor(sy) < 0 || Math.floor(sx) >= W || Math.floor(sy) >= M.H) { this._gEach(n); this.gOn = on; return; }
    // where each part is drawn (as _add computes it) and whether it is culled
    var rot = this.rot, k = this.k, u, v, lx, ly, X0 = 0, Y0 = 0, culled = 0;
    for (i = 0; i < n; i++) {
      var wx = gWx[i], wy = gWy[i];
      if (rot === 0) { u = wx; v = wy; } else if (rot === 1) { u = wy; v = -wx; } else if (rot === 2) { u = -wx; v = -wy; } else { u = -wy; v = wx; }
      lx = (u - v) * 32; ly = (u + v) * 16 - gWz[i] * 8;
      if (lx < this.vx0 || lx > this.vx1 || ly < this.vy0 || ly > this.vy1) culled++;
      // (the entity pool holds positions as float32: round what runOp will round)
      var X = Math.round(Math.fround(lx) * k), Y = Math.round(Math.fround(ly) * k);
      if (i === 0) { X0 = X; Y0 = Y; }
      gDx[i] = X - X0; gDy[i] = Y - Y0;
    }
    if (culled === n) { this.gOn = on; return; }
    if (culled) { this._gEach(n); this.gOn = on; return; }
    var su, sv;
    if (rot === 0) { su = sx; sv = sy; } else if (rot === 1) { su = sy; sv = -sx; } else if (rot === 2) { su = -sx; sv = -sy; } else { su = -sy; sv = sx; }
    // The order the parts would be drawn in: _link puts an entity after those whose (float32)
    // key is not above its own, so when the key rounds UP to float32 every part of the group
    // goes before the one added just before it and the group is drawn last part first.
    var key = Math.floor(sz * 0.25 + 0.01) * 1024 + su + sv, rev = Math.fround(key) > key;
    // the floor strips: every part has to decide the same way
    var r0 = -1;
    if (floorDrawers) {
      var fa = su - Math.floor(su), fb = sv - Math.floor(sv), e0 = 0;
      for (i = 0; i < n; i++) {
        var r = gSpr[i].w * 0.0078 + 0.05;
        if (r > 0.5) r = 0.5;
        var e = (fa > 1 - r ? 1 : 0) | (fb > 1 - r ? 2 : 0);
        if (i === 0) { e0 = e; r0 = r; } else if (e !== e0) { this._gEach(n); this.gOn = on; return; }
      }
    }
    // the composite of these parts, in drawing order, at these offsets from the first one drawn
    var root = grpTrie[k] || (grpTrie[k] = new Map()), node = null, map = root, f = rev ? n - 1 : 0, ck;
    for (i = 0; i < n; i++) {
      var a = rev ? n - 1 - i : i, dx = gDx[a] - gDx[f], dy = gDy[a] - gDy[f];
      gList[i] = gSpr[a]; gCx[i] = dx; gCy[i] = dy;
      if (dx < -500 || dx > 500 || dy < -500 || dy > 500) { this._gEach(n); this.gOn = on; return; }
      ck = SPR.cid(gSpr[a]) * 1048576 + (dx + 512) * 1024 + (dy + 512);
      node = map.get(ck);
      if (!node) { node = { m: null, c: null }; map.set(ck, node); }
      if (i < n - 1) map = node.m || (node.m = new Map());
    }
    var comp = node.c;
    if (!comp) {
      // (a bounded number of new composites a frame: the others wait, drawn part by part)
      if (grpFrame !== SPR.frame) { grpFrame = SPR.frame; grpNew = 0; }
      if (grpNew >= R.groupNewMax) { grpStat.parts++; this._gEach(n); this.gOn = on; return; }
      grpNew++;
      gList.length = n;
      comp = node.c = SPR.compose(gList, gCx, gCy, k);
      grpStat.made++;
      grpBytes[k] = (grpBytes[k] || 0) + comp.sw * comp.sh * 4;
      if (grpBytes[k] > R.groupMB * 1048576) { grpTrie[k] = null; grpBytes[k] = 0; grpStat.resets++; }
    }
    // (the parts stay warm, so that they are at hand for the next composite and the fallback)
    if (!(SPR.frame & 63)) for (i = 0; i < n; i++) gSpr[i].used = SPR.frame;
    var ready = comp.img;
    if (!ready) {
      // the parts need pixels first: made at once they would cost the copies the budget avoids
      for (i = 0; i < n; i++) if (!gSpr[i].img) break;
      ready = i === n && SPR.ready(comp);
    }
    if (!ready) { grpStat.parts++; this._gEach(n); this.gOn = on; return; }
    grpStat.used++;
    this.gR = r0;
    this._add(gWx[f], gWy[f], gWz[f], sx, sy, sz, comp, null, null, kind, id);
    this.gR = -1;
    this.gOn = on;
  };

  /**
   * Push a sprite entity for this frame (call from an entity provider).
   * @param {object} spr  sprite from view.sprite(...)
   * @param {number} wx, wy  world position (fractional tiles)
   * @param {number} wz      height in zu (feet / anchor)
   * @param {string} [kind]  pick kind, e.g. 'guest' (omit: not clickable)
   * @param {*} [id]         returned by picking together with kind
   */
  P.addSprite = function (spr, wx, wy, wz, kind, id) { this._add(wx, wy, wz, wx, wy, wz, spr, null, null, kind, id); };
  /**
   * Push a custom-drawn entity: fn(view, ctx, lx, ly, data) is called in
   * painter order with the anchor position in L-px.
   */
  P.addDraw = function (wx, wy, wz, fn, data, kind, id) { this._add(wx, wy, wz, wx, wy, wz, null, fn, data, kind, id); };
  /**
   * Like addSprite, but sorted as if it stood at (sx, sy, sz) while drawn at
   * (wx, wy, wz). For things longer than a guest: a vehicle is drawn at its
   * centre and sorted at its camera-side end (view.nearer), so it is painted
   * in the turn of the frontmost tile it reaches, after that tile's track.
   * sz picks the 4 zu height band and the elements drawn before it: pass
   * the base height of the track piece / deck it rides on, so all cars on one
   * piece share a band however steep the piece is.
   */
  P.addSpriteSorted = function (spr, wx, wy, wz, sx, sy, sz, kind, id) { this._add(wx, wy, wz, sx, sy, sz, spr, null, null, kind, id); };
  /** addDraw with a separate sort position; see addSpriteSorted. */
  P.addDrawSorted = function (wx, wy, wz, sx, sy, sz, fn, data, kind, id) { this._add(wx, wy, wz, sx, sy, sz, null, fn, data, kind, id); };
  /**
   * Which of two world points is nearer the camera under this view's
   * rotation: returns 0 for (ax, ay), 1 for (bx, by). Use it to pick the
   * sort position of a vehicle from its two ends.
   */
  P.nearer = function (ax, ay, bx, by) {
    var rot = this.rot;
    return I.u(bx, by, rot) + I.v(bx, by, rot) > I.u(ax, ay, rot) + I.v(ax, ay, rot) ? 1 : 0;
  };

  // ---- per-tile op list (shared by drawing and picking)
  // opK: 0 = element draw, 1 = element drawFront, 2 = entity.
  var opK = [], opA = [], opN = 0, pend = [], opZ = 0;   // opZ: tile index of the world ops (kinds 3, 4)
  // Which elements run: 0 = all but ground floors (main pass), 1 = everything
  // handed to runOp (floor pass, picking).
  var floorPass = 0;
  function flushFronts(z) {
    for (var n = 0; n < pend.length;) {
      if (pend[n].top <= z) { opK[opN] = 1; opA[opN++] = pend[n]; pend.splice(n, 1); } else n++;
    }
  }
  function collect(view, l, eh) {
    opN = 0;
    pend.length = 0;
    var nE = l ? l.length : 0, ei = 0, e = eh, el, dr;
    while (e >= 0) {
      var ez = view.eZ[e] + 0.01;
      while (ei < nE && l[ei].z <= ez) {
        el = l[ei++];
        if (pend.length) flushFronts(el.z);
        opK[opN] = 0; opA[opN++] = el;
        dr = drawers[el.t];
        if (dr && dr.drawFront) pend.push(el);
      }
      if (pend.length) flushFronts(ez);
      opK[opN] = 2; opA[opN++] = e;
      e = view.eNext[e];
    }
    while (ei < nE) {
      el = l[ei++];
      if (pend.length) flushFronts(el.z);
      opK[opN] = 0; opA[opN++] = el;
      dr = drawers[el.t];
      if (dr && dr.drawFront) pend.push(el);
    }
    if (pend.length) flushFronts(1e9);
  }
  // The ground floors of a tile (and of its ghosts) as an op list.
  function collectFloors(l, gl, x, y) {
    opN = 0;
    var n, dr;
    if (l) for (n = 0; n < l.length; n++) {
      dr = drawers[l[n].t];
      if (dr && dr.floor && groundFloor(dr, l[n], x, y)) { opK[opN] = 0; opA[opN++] = l[n]; }
    }
    if (gl) for (n = 0; n < gl.length; n++) {
      dr = drawers[gl[n].t];
      if (dr && dr.floor && groundFloor(dr, gl[n], x, y)) { opK[opN] = 0; opA[opN++] = gl[n]; }
    }
  }
  function placeholder(view, ctx, el, x, y, sx, sy) {
    var h = Math.max(2, (el.top - el.z) || 2) * 8;
    ctx.fillStyle = 'rgba(230,40,200,0.75)';
    ctx.fillRect(sx - 8, sy - h, 16, h);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
    ctx.strokeRect(sx - 8, sy - h, 16, h);
  }
  // Run op n of the collected list on ctx.
  function runOp(view, ctx, n, x, y, ax, cy, base, opt) {
    var kind = opK[n], a = opA[n];
    if (kind > 2) {
      try { drawWorldOp(view, ctx, kind, a, x, y); } catch (e) { G.reportError(e, 'draw:fence'); }
      return;
    }
    if (kind === 2) {
      var spr = view.eSpr[a], ea = view.eAlpha[a], clipTile = view.eClip[a];
      if (ea !== 1) ctx.globalAlpha = ea;
      if (clipTile) {
        // The part of an entity that reaches over the elevated floor of this tile.
        var ct = clipTile - 1, cx = ct % M.W, cyy = (ct - cx) / M.W;
        var tu = viewTu(cx, cyy, view.rot), tv = viewTv(cx, cyy, view.rot), dx = (tu - tv) * 32, dy = (tu + tv) * 16 - view.eClipZ[a] * 8;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(dx, dy - 1); ctx.lineTo(dx + 34, dy + 16); ctx.lineTo(dx, dy + 33); ctx.lineTo(dx - 34, dy + 16);
        ctx.closePath();
        ctx.clip();
      }
      if (spr) {
        var k = view.k;
        if (spr.img || SPR.ready(spr) || (spr = SPR.alt(spr))) {
          if (spr.img !== lastPage) { lastPage = spr.img; R.stats.pages++; }
          spr.used = SPR.frame;
          ctx.drawImage(spr.img, spr.sx, spr.sy, spr.sw, spr.sh, Math.round(view.eLx[a] * k) / k - spr.ax, Math.round(view.eLy[a] * k) / k - spr.ay, spr.w, spr.h);
        }
      } else view.eFn[a](view, ctx, view.eLx[a], view.eLy[a], view.eData[a]);
      if (clipTile) ctx.restore();
      if (ea !== 1) ctx.globalAlpha = 1;
      return;
    }
    var dr = drawers[a.t], def = M.elementTypes[a.t];
    if (kind === 0 && floorPass === 0 && dr && dr.floor && groundFloor(dr, a, x, y)) return;   // painted in the floor pass
    var cat = (dr && dr.category) || (def && def.category) || 'misc';
    if (opt.hide[cat]) return;
    if (!opt.underground && a.top <= base && a.top > a.z) return;      // hidden below ground
    var alpha = 1;
    if (ghostSet && ghostSet.has(a)) alpha = ghostSet.get(a);
    else if (opt.seeThrough[cat]) alpha = 0.3;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    var fn = dr ? (kind === 1 ? dr.drawFront : dr.draw) : (kind === 1 ? null : placeholder);
    if (fn) {
      try { fn(view, ctx, a, x, y, ax, cy - a.z * 8); }
      catch (e) { G.reportError(e, 'draw:' + a.t); }
    }
    if (alpha !== 1) ctx.globalAlpha = 1;
  }
  // Can the mask cut op n? Sprites have an exact box; drawers and custom
  // draws are assumed to stay within one tile width either side of their
  // tile centre and not to reach below the tile's front corner.
  function opMasked(view, mask, n, ax, cy) {
    var a = opA[n];
    if (opK[n] > 2) return maskHits(mask, ax - 40, ax + 40, cy + 24 - M.base[opZ] * 8);
    if (opK[n] !== 2) return maskHits(mask, ax - 64, ax + 64, cy + 24 - a.z * 8);
    var spr = view.eSpr[a], lx = view.eLx[a], ly = view.eLy[a];
    if (spr) return maskHits(mask, lx - spr.ax, lx - spr.ax + spr.w, ly - spr.ay + spr.h);
    return maskHits(mask, lx - 48, lx + 48, ly + 12);
  }
  // Run the collected ops of one tile, clipping those a cliff in front hides.
  function runOps(view, ctx, mask, x, y, ax, cy, base, opt) {
    var q;
    if (!mask) {
      for (q = 0; q < opN; q++) runOp(view, ctx, q, x, y, ax, cy, base, opt);
      return;
    }
    var on = false, any = false, n;
    for (q = 0; q < opN; q++) {
      var need = opMasked(view, mask, q, ax, cy);
      if (need !== on) {
        if (need) {
          ctx.save();
          for (n = 0; n < mask.paths.length; n++) ctx.clip(mask.paths[n]);
          any = true;
        } else ctx.restore();
        on = need;
      }
      runOp(view, ctx, q, x, y, ax, cy, base, opt);
    }
    if (on) ctx.restore();
    if (any) R.stats.clips++;
  }

  // ---- drawing
  var tmpEls = [];
  function mergeGhosts(l, gl) {
    tmpEls.length = 0;
    var n;
    if (l) for (n = 0; n < l.length; n++) tmpEls.push(l[n]);
    for (n = 0; n < gl.length; n++) tmpEls.push(gl[n]);
    tmpEls.sort(function (a, b) { return a.z - b.z; });
    return tmpEls;
  }

  // What stands where terrain cells are not painted yet (fresh[from..]):
  // after a zoom change the same land from the cells of the old zoom, scaled;
  // else (a rotation) the map's outline in the ground colour of the middle
  // of the view. Device px space.
  P._cellStandIn = function (ctx, cache, fresh, from) {
    var k = this.k, S = cache.S, ox = this.ox, oy = this.oy, old = this.prevCache, n, c, flat = null;
    for (n = from; n < fresh.length; n++) {
      c = fresh[n];
      var done = false;
      if (old) {
        // the cell in L-px, and the old cells that cover it
        var q = old.S / old.k, lx0 = c.ci * S / k, ly0 = c.cj * S / k, lw = S / k, f = k / old.k, any = false, all = true;
        for (var oj = Math.floor(ly0 / q); oj * q < ly0 + lw; oj++) {
          for (var oi = Math.floor(lx0 / q); oi * q < lx0 + lw; oi++) {
            var oc = old.cells.get((oi + 2048) * 4096 + (oj + 2048));
            if (!oc || !oc.painted) { all = false; continue; }
            // the part of the old cell inside this one, in the old cell's px
            var ax = Math.max(lx0, oi * q), ay = Math.max(ly0, oj * q), bx = Math.min(lx0 + lw, (oi + 1) * q), by = Math.min(ly0 + lw, (oj + 1) * q);
            ctx.drawImage(oc.cv, (ax - oi * q) * old.k, (ay - oj * q) * old.k, (bx - ax) * old.k, (by - ay) * old.k,
              ax * k + ox, ay * k + oy, (bx - ax) * old.k * f, (by - ay) * old.k * f);
            any = true;
          }
        }
        done = any && all;
      }
      if (!done) (flat || (flat = [])).push(c);
    }
    if (!flat) return;
    var W = M.W, H = M.H, mx = Math.max(0, Math.min(W - 1, Math.floor(this.cam.x))), my = Math.max(0, Math.min(H - 1, Math.floor(this.cam.y)));
    var st = surfOf(M.surf[my * W + mx]), z = M.base[my * W + mx];
    // (not clipped to the missing cells: a clip of a hundred rectangles cost 10 ms a frame at zoom 0.25;
    // the cells that are painted cover it, but for the sky beyond the map's edge)
    ctx.beginPath();
    ctx.moveTo(this.lx(0, 0) * k + ox, this.ly(0, 0, z) * k + oy);
    ctx.lineTo(this.lx(W, 0) * k + ox, this.ly(W, 0, z) * k + oy);
    ctx.lineTo(this.lx(W, H) * k + ox, this.ly(W, H, z) * k + oy);
    ctx.lineTo(this.lx(0, H) * k + ox, this.ly(0, H, z) * k + oy);
    ctx.closePath();
    ctx.fillStyle = X.shade(st.color, 0.92);
    ctx.fill();
  };

  /** Draw one frame of this view. */
  P.draw = function () {
    if (this.destroyed || !G.state || !M.W) return;
    var ctx = this.ctx, k = this.k, rot = this.rot, W = M.W, H = M.H, n = W * H;
    var opt = R.opt, stats = R.stats;
    if (this.follow) {
      var f = this.follow();
      if (f) { this.cam.x = f.x; this.cam.y = f.y; this.cam.z = f.z || 0; }
      else if (this.main) this.unfollow();          // (what it followed is gone)
    }
    this._offsets();
    var ox = this.ox, oy = this.oy, cw = this.cw, ch = this.ch;
    this.frame++;
    G.sprites.touch(k);

    // ---- background
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    var sky = G.skins.resolve('terrain', 'background');
    if (!this._skyGrad || this._skyCh !== ch || this._skyTop !== sky.top || this._skyBot !== sky.bottom) {
      var bg = ctx.createLinearGradient(0, 0, 0, ch);
      bg.addColorStop(0, sky.top);
      bg.addColorStop(1, sky.bottom);
      this._skyGrad = bg;
      this._skyCh = ch;
      this._skyTop = sky.top;
      this._skyBot = sky.bottom;
    }
    ctx.fillStyle = this._skyGrad;
    ctx.fillRect(0, 0, cw, ch);

    // ---- cached terrain cells
    var cache = getCache(k, rot), S = cache.S;
    var ci0 = Math.floor(-ox / S), ci1 = Math.floor((cw - 1 - ox) / S);
    var cj0 = Math.floor(-oy / S), cj1 = Math.floor((ch - 1 - oy) / S);
    var stampNow = ++cellClock;
    this.cellStamp = stampNow;
    if (opt.underground) ctx.globalAlpha = 0.4;
    // This view moved to another zoom / rotation: free what nobody shows now.
    // After a zoom change the cells of the old zoom stay until the new ones
    // are painted: they are the stand-in.
    if (this.cacheId !== cache.id) {
      var was = caches[this.cacheId];
      this.prevCache = was && was.rot === rot ? was : null;
      this.prevSince = this.frame;
      this.cacheId = cache.id;
      releaseUnusedCaches();
    }
    // Cells never painted before (a new zoom or rotation, a part of the map
    // not seen yet): nearest the middle first, as many as the frame's budget
    // allows and at least one. A cell that was painted and is dirty (the
    // land changed) is always painted at once.
    var cj, ci, cell, fresh = null, fn, stale = null;
    for (cj = cj0; cj <= cj1; cj++) {
      for (ci = ci0; ci <= ci1; ci++) {
        cell = cache.get(ci, cj);
        cell.used = stampNow;
        if (!cell.dirty) {
          if (cell.stale) {
            cell.d = Math.abs((ci + 0.5) * S + ox - cw / 2) + Math.abs((cj + 0.5) * S + oy - ch / 2);
            (stale || (stale = [])).push(cell);
          }
          continue;
        }
        if (cell.painted) cache.render(cell);
        else {
          cell.d = Math.abs((ci + 0.5) * S + ox - cw / 2) + Math.abs((cj + 0.5) * S + oy - ch / 2);
          (fresh || (fresh = [])).push(cell);
        }
      }
    }
    if (fresh) {
      fresh.sort(function (p, q) { return p.d - q.d; });
      for (fn = 0; fn < fresh.length; fn++) {
        if (cellBudget.ms <= 0 && cellBudget.n > 0) break;
        var ct0 = G.platform.now();
        // (painted and drawn in one go: the browser does the painting when the cell is first read)
        cache.render(fresh[fn]);
        ctx.drawImage(fresh[fn].cv, fresh[fn].ci * S + ox, fresh[fn].cj * S + oy);
        fresh[fn].shown = stampNow;
        stats.cells++;
        // (the clock sees little of it: the browser paints when the frame is flushed. Count tiles as well.)
        ct0 = Math.max(G.platform.now() - ct0, fresh[fn].tiles * R.budget.tileMs);
        cellBudget.ms -= ct0; cellBudget.spent += ct0;
        cellBudget.n++;
      }
      if (fn < fresh.length) this._cellStandIn(ctx, cache, fresh, fn);
      else fresh = null;
    }
    // Cells painted in an older look (R.flushTerrain(true)): painted again,
    // nearest the middle first, with what the budget leaves (at least one a
    // frame); the others show their old picture this frame.
    if (stale && !fresh) {
      stale.sort(function (p, q) { return p.d - q.d; });
      for (fn = 0; fn < stale.length; fn++) {
        if (cellBudget.ms <= 0 && cellBudget.n > 0) break;
        var st0 = G.platform.now();
        cache.render(stale[fn]);
        st0 = Math.max(G.platform.now() - st0, stale[fn].tiles * R.budget.tileMs);
        cellBudget.ms -= st0; cellBudget.spent += st0;
        cellBudget.n++;
      }
    }
    if (this.prevCache && (!fresh || this.frame - this.prevSince > 240)) { this.prevCache = null; releaseUnusedCaches(); }
    // Nothing missing: paint one cell of the ring just outside the view, so
    // that scrolling finds its cells painted.
    if (!fresh && this.main && cellBudget.n === 0 && cellBudget.ms < 1e8) {
      ring: for (cj = cj0 - 1; cj <= cj1 + 1; cj++) {
        for (ci = ci0 - 1; ci <= ci1 + 1; ci += (cj < cj0 || cj > cj1) ? 1 : ci1 - ci0 + 2) {
          cell = cache.get(ci, cj);
          cell.used = stampNow;
          if (cell.painted) continue;
          var rt0 = G.platform.now();
          cache.render(cell);
          cellBudget.spent += Math.max(G.platform.now() - rt0, cell.tiles * R.budget.tileMs);
          cellBudget.n++;
          break ring;
        }
      }
    }
    for (cj = cj0; cj <= cj1; cj++) {
      for (ci = ci0; ci <= ci1; ci++) {
        cell = cache.get(ci, cj);
        if (cell.dirty || cell.shown === stampNow) continue;
        ctx.drawImage(cell.cv, ci * S + ox, cj * S + oy);
        stats.cells++;
      }
    }
    // ---- the moving water over the cells
    if (WT('animated')) {
      var wf = waterFrame(R.time || G.platform.now()), wa = (opt.underground ? 0.4 : 1) * WT('alpha'), wcells = 0, wtiles = 0;
      if (wa > 0) {
        ctx.globalAlpha = wa;
        for (cj = cj0; cj <= cj1; cj++) {
          for (ci = ci0; ci <= ci1; ci++) {
            cell = cache.get(ci, cj);
            if (cell.dirty || !cell.wm) continue;
            ctx.drawImage(waterLayer(cache, cell, wf), ci * S + ox, cj * S + oy);
            wcells++; wtiles += cell.wt.length / 3;
          }
        }
      }
      if (this.main) { waterStat.cells = wcells; waterStat.tiles = wtiles; }
    }
    ctx.globalAlpha = 1;
    if (cellBytes > R.cellBudgetMB * 1048576) trimCells();

    // ---- world space
    ctx.setTransform(k, 0, 0, k, ox, oy);
    ctx.lineJoin = 'round';
    var Lx0 = -ox / k, Lx1 = (cw - ox) / k, Ly0 = -oy / k, Ly1 = (ch - oy) / k;
    var zMargin = (M.maxTop + 8) * 8;
    this.vx0 = Lx0 - 64; this.vx1 = Lx1 + 64; this.vy0 = Ly0 - 40; this.vy1 = Ly1 + zMargin;

    // entity buckets
    if (floorDrawers && (!tileFlags || tileFlags.length !== n)) rebuildTileFlags();
    if (this.head.length !== n) {
      this.head = new Int32Array(n); this.hStamp = new Int32Array(n);
      this.stamp = 0;
    }
    this.stamp++;
    this.eN = 0;
    var p;
    for (p = 0; p < providers.length; p++) {
      if (opt.hide[providers[p].category]) continue;
      this.curAlpha = opt.seeThrough[providers[p].category] ? 0.35 : 1;
      try { providers[p].fn(this); } catch (e) { G.reportError(e, 'provider:' + providers[p].id); }
      // (a provider that opened a group and threw: what it held back is its own, and not the next provider's)
      if (this.gOn || this.gN) { this.gOn = false; this.gN = 0; }
    }
    this.curAlpha = 1;
    stats.ents += this.eN;

    var rg = mapRange(rot);
    var cmin = Math.max(rg.c0, Math.floor((Lx0 - 64) / 32)), cmax = Math.min(rg.c1, Math.ceil((Lx1 + 64) / 32));
    var dmin = Math.max(rg.d0, Math.floor((Ly0 - 48) / 16) - 1), dmax = Math.min(rg.d1, Math.ceil((Ly1 + zMargin) / 16));
    var els = M.els, base = M.base, head = this.head, hStamp = this.hStamp, stamp = this.stamp;
    // Translucent terrain (underground view) hides nothing, so no masks.
    var cl = opt.underground ? null : cliffInfo(rot), lists = cl && cl.count ? cl.lists : null;
    var gm = this.main ? ghostMap : null;
    var d, tu, tu0, tu1, tv, x, y, i, l, gl, mask, ax, cy;
    if (R.fence.show && (!worldMarks || worldMarks.length !== n)) worldMarksAll();
    var marks = R.fence.show ? worldMarks : null;

    // ---- floor pass: flat elements lying on the ground, under everything
    if (floorDrawers) {
      floorPass = 1;
      var tf = tileFlags;
      for (d = dmin; d <= dmax; d++) {
        tu0 = Math.ceil((cmin + d) / 2); tu1 = Math.floor((cmax + d) / 2);
        for (tu = tu0; tu <= tu1; tu++) {
          tv = d - tu;
          if (rot === 0) { x = tu; y = tv; } else if (rot === 1) { x = -tv - 1; y = tu; }
          else if (rot === 2) { x = -tu - 1; y = -tv - 1; } else { x = tv; y = -tu - 1; }
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          i = y * W + x; gl = gm ? gm.get(i) : undefined;
          var hasFloor = tf[i] & 1;
          if (!hasFloor && !gl) continue;
          l = hasFloor ? els[i] : null;
          collectFloors(l, gl, x, y);
          if (!opN) continue;
          stats.els += opN;
          mask = lists ? (lists[i] !== undefined ? lists[i] : buildMask(cl, rot, x, y)) : null;
          runOps(this, ctx, mask, x, y, (tu - tv) * 32, d * 16 + 16, base[i], opt);
        }
      }
      floorPass = 0;
    }

    // ---- tile pass: everything else in painter order
    for (d = dmin; d <= dmax; d++) {
      tu0 = Math.ceil((cmin + d) / 2); tu1 = Math.floor((cmax + d) / 2);
      for (tu = tu0; tu <= tu1; tu++) {
        tv = d - tu;
        if (rot === 0) { x = tu; y = tv; } else if (rot === 1) { x = -tv - 1; y = tu; }
        else if (rot === 2) { x = -tu - 1; y = -tv - 1; } else { x = tv; y = -tu - 1; }
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        i = y * W + x; l = els[i];
        var eh = hStamp[i] === stamp ? head[i] : -1;
        gl = gm ? gm.get(i) : undefined;
        stats.tiles++;
        var fv = marks ? fenceView(i, rot) : 0;
        if (!l && eh < 0 && !gl && !fv) continue;
        if (gl) l = mergeGhosts(l, gl);
        ax = (tu - tv) * 32; cy = d * 16 + 16;
        if (!l && eh < 0) opN = 0;
        else if (eh < 0 && l.length === 1 && !(drawers[l[0].t] && drawers[l[0].t].drawFront)) {
          // fast path: a single element, nothing else
          opN = 1; opK[0] = 0; opA[0] = l[0];
        } else collect(this, l, eh);
        if (fv) {
          // the park fence: back edges before everything on the tile, front edges after
          opZ = i;
          if (fv & 3) {
            for (var q = opN; q > 0; q--) { opK[q] = opK[q - 1]; opA[q] = opA[q - 1]; }
            opK[0] = 3; opA[0] = fv; opN++;
          }
          if (fv & 60) { opK[opN] = 4; opA[opN++] = fv; }
        }
        stats.els += opN;
        mask = lists ? (lists[i] !== undefined ? lists[i] : buildMask(cl, rot, x, y)) : null;
        runOps(this, ctx, mask, x, y, ax, cy, base[i], opt);
      }
    }
    ctx.globalAlpha = 1;

    // ---- overlays (L-px space)
    for (p = 0; p < overlays.length; p++) {
      try { overlays[p].fn(this, ctx); } catch (e) { G.reportError(e, 'overlay:' + overlays[p].id); }
    }

    // ---- screen space: ambient + post hooks
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    var amb = R.ambient;
    if (amb.tint) { ctx.fillStyle = amb.tint; ctx.fillRect(0, 0, this.w, this.h); }
    if (amb.rain > 0) G.skins.resolve('fx', 'rain')(this, ctx, amb.rain);
    for (p = 0; p < postDraws.length; p++) {
      try { postDraws[p].fn(this, ctx, this.w, this.h); } catch (e) { G.reportError(e, 'post:' + postDraws[p].id); }
    }
  };

  function drawRain(view, ctx, amount) {
    var nDrops = Math.round(amount * view.w * view.h / 5200), t = G.platform.now() / 1000;
    ctx.strokeStyle = 'rgba(215,232,250,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var i = 0; i < nDrops; i++) {
      var hx = U.hash01(i, 3, 1), hy = U.hash01(i, 5, 2), sp = 0.9 + U.hash01(i, 7, 3) * 0.6;
      var x = (hx * (view.w + 80) - (t * 90 * sp) % (view.w + 80) + view.w + 80) % (view.w + 80) - 40;
      var y = (hy * (view.h + 40) + t * 720 * sp) % (view.h + 40) - 20;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y + 13);
    }
    ctx.stroke();
  }

  // ---- multi-tile objects: per-tile column strips
  /**
   * L-px position of the centre of the footprint that part `el` in tile
   * (x, y) belongs to, at the object's anchor height (el.fz, else el.z).
   * Returns {x, y}.
   */
  P.footprintCenter = function (el, x, y) {
    var fx = x - (el.ox || 0) + (el.fw || 1) / 2, fy = y - (el.oy || 0) + (el.fh || 1) / 2;
    return { x: this.lx(fx, fy), y: this.ly(fx, fy, el.fz !== undefined ? el.fz : el.z) };
  };
  /**
   * Draw the slice of a multi-tile sprite that tile (x, y) is responsible
   * for. Call it from the element drawer of EVERY part; the sprite's anchor
   * is the centre of the footprint's bounding rectangle at height el.fz
   * (else el.z). Each screen column of the sprite is drawn exactly once, by
   * the footprint tile nearest the camera in that column, which makes the
   * object sort correctly against guests and neighbours from all four
   * rotations. Parts carry ox, oy, fw, fh and strips (G.map.addFootprint /
   * addRect); without `strips` a full rectangle is assumed (ghost previews).
   */
  P.drawFootprint = function (ctx, spr, el, x, y) {
    var rot = this.rot, k = this.k;
    var x0 = x - (el.ox || 0), y0 = y - (el.oy || 0), fw = el.fw || 1, fh = el.fh || 1;
    var tu = viewTu(x, y, rot), tv = viewTv(x, y, rot), bits;
    if (el.strips !== undefined) bits = (el.strips >> (rot * 4)) & 15;
    else {
      var tuA = viewTu(x0, y0, rot), tvA = viewTv(x0, y0, rot);
      var tuB = viewTu(x0 + fw - 1, y0 + fh - 1, rot), tvB = viewTv(x0 + fw - 1, y0 + fh - 1, rot);
      var ru0 = Math.min(tuA, tuB), ru1 = Math.max(tuA, tuB), rv0 = Math.min(tvA, tvB), rv1 = Math.max(tvA, tvB);
      bits = (tv === rv1 ? 1 : 0) | (tu === ru1 ? 2 : 0) | (tu === ru0 ? 4 : 0) | (tv === rv0 ? 8 : 0);
    }
    if (!(bits & 3)) return;
    var ax = (tu - tv) * 32;
    var xa = (bits & 1) ? ((bits & 4) ? -1e9 : ax - 32) : ax;
    var xb = (bits & 2) ? ((bits & 8) ? 1e9 : ax + 32) : ax;
    var fcx = x0 + fw / 2, fcy = y0 + fh / 2, fz = el.fz !== undefined ? el.fz : el.z;
    var left = Math.round(this.lx(fcx, fcy) * k) / k - spr.ax, top = Math.round(this.ly(fcx, fcy, fz) * k) / k - spr.ay;
    var s0 = Math.max(0, Math.round((xa - left) * k)), s1 = Math.min(spr.sw, Math.round((xb - left) * k));
    if (s1 <= s0) return;
    if (!spr.img && !SPR.ready(spr)) {
      // not made yet (the frame's sprite budget): the same strip of the picture at another zoom, or nothing
      var alt = SPR.alt(spr);
      if (alt) {
        var f = alt.k / k, a0 = Math.min(alt.sw, Math.round(s0 * f)), a1 = Math.min(alt.sw, Math.round(s1 * f));
        if (a1 > a0) ctx.drawImage(alt.img, alt.sx + a0, alt.sy, a1 - a0, alt.sh, left + s0 / k, top, (s1 - s0) / k, spr.h);
      }
      return;
    }
    if (spr.img !== lastPage) { lastPage = spr.img; R.stats.pages++; }
    spr.used = SPR.frame;
    ctx.drawImage(spr.img, spr.sx + s0, spr.sy, s1 - s0, spr.sh, left + s0 / k, top, (s1 - s0) / k, spr.h);
  };

  // ---- height marks on what is built (opt.marksTrack, opt.marksPath)
  // The height of each track piece and footpath tile in land steps, the unit
  // of the land's own height marks, drawn over the world at zoom 1 and
  // closer: track numbers warm, path numbers cool. Hidden below the land
  // unless the underground view is on.
  R.addOverlay('marksBuilt', function (view, ctx) {
    var opt = R.opt;
    if (!(opt.marksTrack || opt.marksPath) || view.zoom < 1 || !M.W) return;
    var rot = view.rot, W = M.W, H = M.H, rg = mapRange(rot), STEP = G.C.LAND_STEP || 2;
    var cmin = Math.max(rg.c0, Math.floor(view.vx0 / 32)), cmax = Math.min(rg.c1, Math.ceil(view.vx1 / 32));
    var dmin = Math.max(rg.d0, Math.floor(view.vy0 / 16) - 1), dmax = Math.min(rg.d1, Math.ceil(view.vy1 / 16));
    ctx.font = 'bold ' + ((view.zoom >= 2 ? 11 : 9) / view.zoom).toFixed(2) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.5 / view.zoom; ctx.strokeStyle = 'rgba(20,22,30,0.78)'; ctx.lineJoin = 'round';
    for (var d = dmin; d <= dmax; d++) {
      var tu0 = Math.ceil((cmin + d) / 2), tu1 = Math.floor((cmax + d) / 2);
      for (var tu = tu0; tu <= tu1; tu++) {
        var tv = d - tu, x, y;
        if (rot === 0) { x = tu; y = tv; } else if (rot === 1) { x = -tv - 1; y = tu; }
        else if (rot === 2) { x = -tu - 1; y = -tv - 1; } else { x = tv; y = -tu - 1; }
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        var i = y * W + x, l = M.els[i];
        if (!l) continue;
        var last = -1e9;
        for (var n = 0; n < l.length; n++) {
          var el = l[n], track = el.t === 'track' && opt.marksTrack, path = el.t === 'path' && opt.marksPath;
          if (!track && !path) continue;
          if (!opt.underground && el.top <= M.base[i] && el.top > el.z) continue;
          if (el.z === last) continue;            // one number per height
          last = el.z;
          var lx = (tu - tv) * 32, ly = (d + 1) * 16 - (el.z + (track ? 1 : 0.3)) * 8;
          var t = G.fmt && G.fmt.num ? G.fmt.num(el.z / STEP, el.z % STEP ? 1 : 0) : String(el.z / STEP);
          ctx.fillStyle = track ? '#ffd3a8' : '#cdeffd';
          ctx.strokeText(t, lx, ly); ctx.fillText(t, lx, ly);
        }
      }
    }
  }, 30);

  // ---- overlay helpers (L-px space; use inside overlays / tool drawOverlay)
  /** Trace the outline of a tile's ground surface as a path. */
  P.tilePath = function (ctx, x, y, lift) {
    var rot = this.rot, tu = viewTu(x, y, rot), tv = viewTv(x, y, rot), ax = (tu - tv) * 32, ay = (tu + tv) * 16;
    var dz = lift || 0;
    if (M.inBounds(x, y)) M.cornersInto(y * M.W + x, cz); else cz[0] = cz[1] = cz[2] = cz[3] = 0;
    var w = M.inBounds(x, y) ? M.water[y * M.W + x] : 0;
    var zt = Math.max(cz[rot], w) + dz, zr = Math.max(cz[(rot + 1) & 3], w) + dz;
    var zb = Math.max(cz[(rot + 2) & 3], w) + dz, zl = Math.max(cz[(rot + 3) & 3], w) + dz;
    ctx.beginPath();
    ctx.moveTo(ax, ay - zt * 8); ctx.lineTo(ax + 32, ay + 16 - zr * 8);
    ctx.lineTo(ax, ay + 32 - zb * 8); ctx.lineTo(ax - 32, ay + 16 - zl * 8);
    ctx.closePath();
  };
  /** Fill and/or outline one tile following the terrain. */
  P.markTile = function (ctx, x, y, fill, stroke, lineWidth) {
    this.tilePath(ctx, x, y);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 2; ctx.stroke(); }
  };
  /** Mark every tile of an inclusive rectangle. */
  P.markRect = function (ctx, x0, y0, x1, y1, fill, stroke, lineWidth) {
    for (var y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) {
      for (var x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.markTile(ctx, x, y, fill, stroke, lineWidth);
    }
  };
  /** Outline a flat tile-sized diamond at height z (ghost footprints in the air). */
  P.markFlat = function (ctx, x, y, z, fill, stroke, lineWidth) {
    var rot = this.rot, tu = viewTu(x, y, rot), tv = viewTv(x, y, rot), ax = (tu - tv) * 32, ay = (tu + tv) * 16 - z * 8;
    ctx.beginPath();
    ctx.moveTo(ax, ay); ctx.lineTo(ax + 32, ay + 16); ctx.lineTo(ax, ay + 32); ctx.lineTo(ax - 32, ay + 16);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 2; ctx.stroke(); }
  };
  /** Dot on corner c (0..3, map numbering) of a tile. */
  P.markCorner = function (ctx, x, y, c, color, radius) {
    var px = x + (c === 1 || c === 2 ? 1 : 0), py = y + (c >= 2 ? 1 : 0), z = M.cornerZ(x, y, c);
    ctx.beginPath();
    ctx.arc(this.lx(px, py), this.ly(px, py, z), radius || 5, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5; ctx.stroke();
  };
  /** Thick line along edge `dir` (0..3, map direction) of a tile. */
  P.markEdge = function (ctx, x, y, dir, color, lineWidth) {
    var a = dir, b = (dir + 1) & 3;
    var ax = x + (a === 1 || a === 2 ? 1 : 0), ay = y + (a >= 2 ? 1 : 0);
    var bx = x + (b === 1 || b === 2 ? 1 : 0), by = y + (b >= 2 ? 1 : 0);
    ctx.beginPath();
    ctx.moveTo(this.lx(ax, ay), this.ly(ax, ay, M.cornerZ(x, y, a)));
    ctx.lineTo(this.lx(bx, by), this.ly(bx, by, M.cornerZ(x, y, b)));
    ctx.strokeStyle = color; ctx.lineWidth = lineWidth || 3; ctx.lineCap = 'round'; ctx.stroke();
  };

  // ---- picking
  var hitT = [0, 0, 0, 0];
  function inTri(px, py, x0, y0, x1, y1, x2, y2, out) {
    var d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (d === 0) return false;
    var a = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / d;
    var b = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / d;
    var c = 1 - a - b, e = -1e-6;
    if (a < e || b < e || c < e) return false;
    out[0] = a; out[1] = b; out[2] = c;
    return true;
  }
  /**
   * Terrain under a canvas position (CSS px relative to the canvas), honouring
   * heights, slopes and water.
   * @param {object} [o] {water: false} to pick the lake bed instead of the surface
   * @returns {null | {x, y, z, wx, wy, fx, fy, corner, edge, center, water}}
   *   x, y    tile; z height at the hit (zu); wx, wy world position
   *   fx, fy  position inside the tile (0..1)
   *   corner  nearest corner (0..3), also the quadrant index
   *   edge    nearest edge direction (0..3)
   *   center  true when the hit is in the middle half of the tile
   *   water   true when the water surface was hit
   *   face    only when a camera-facing cliff face (or the map's skirt) was
   *           hit: the map direction (0..3) of that edge. x, y is then the
   *           tile the face belongs to (the higher one), z the height of the
   *           hit on the face, wx / wy the point on the edge.
   */
  P.screenToTile = function (px, py, o) {
    if (!M.W) return null;
    this._offsets();
    var k = this.k, rot = this.rot, W = M.W, H = M.H;
    var lx = (px * this.dpr - this.ox) / k, ly = (py * this.dpr - this.oy) / k;
    var c = lx / 32, s = ly / 16, u0 = (s + c) / 2, v0 = (s - c) / 2;
    // t runs along the view ray, front (high) to back (low): t = height / 4.
    var tmax = (terrainMaxZ() + 1) / 4, tmin = SKIRT_Z / 4 - 0.01;
    var ts = [tmax, tmin], n, t;
    for (n = Math.ceil(u0 + tmin); n < u0 + tmax; n++) ts.push(n - u0);
    for (n = Math.ceil(v0 + tmin); n < v0 + tmax; n++) ts.push(n - v0);
    ts.sort(function (a, b) { return b - a; });
    var useWater = !o || o.water !== false;
    for (n = 0; n + 1 < ts.length; n++) {
      if (ts[n] - ts[n + 1] < 1e-9) continue;
      t = (ts[n] + ts[n + 1]) / 2;
      var tu = Math.floor(u0 + t), tv = Math.floor(v0 + t), x, y;
      if (rot === 0) { x = tu; y = tv; } else if (rot === 1) { x = -tv - 1; y = tu; }
      else if (rot === 2) { x = -tu - 1; y = -tv - 1; } else { x = tv; y = -tu - 1; }
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      var i = y * W + x, ax = (tu - tv) * 32, ay = (tu + tv) * 16;
      M.cornersInto(i, cz);
      var zt = cz[rot], zr = cz[(rot + 1) & 3], zb = cz[(rot + 2) & 3], zl = cz[(rot + 3) & 3];
      var a = -1, b = -1, z = 0, isWater = false, wz = M.water[i];
      if (useWater && wz > M.base[i]) {
        // point on the water plane
        var wa = u0 + wz / 4 - tu, wb = v0 + wz / 4 - tv;
        if (wa >= 0 && wa <= 1 && wb >= 0 && wb <= 1) {
          var inv = viewLocalToMap(wa, wb, rot);
          if (M.surfaceZ(x + inv[0], y + inv[1]) < wz) { a = wa; b = wb; z = wz; isWater = true; }
        }
      }
      if (a < 0) {
        var Ty = ay - zt * 8, Ry = ay + 16 - zr * 8, By = ay + 32 - zb * 8, Ly = ay + 16 - zl * 8;
        var tb = (M.splitDiag(cz[0], cz[1], cz[2], cz[3]) === 0) !== ((rot & 1) === 1);
        if (tb) {
          if (inTri(lx, ly, ax, Ty, ax + 32, Ry, ax, By, hitT)) { a = hitT[1] + hitT[2]; b = hitT[2]; z = hitT[0] * zt + hitT[1] * zr + hitT[2] * zb; }
          else if (inTri(lx, ly, ax, Ty, ax, By, ax - 32, Ly, hitT)) { a = hitT[1]; b = hitT[1] + hitT[2]; z = hitT[0] * zt + hitT[1] * zb + hitT[2] * zl; }
        } else {
          if (inTri(lx, ly, ax, Ty, ax + 32, Ry, ax - 32, Ly, hitT)) { a = hitT[1]; b = hitT[2]; z = hitT[0] * zt + hitT[1] * zr + hitT[2] * zl; }
          else if (inTri(lx, ly, ax + 32, Ry, ax, By, ax - 32, Ly, hitT)) { a = hitT[0] + hitT[1]; b = hitT[1] + hitT[2]; z = hitT[0] * zr + hitT[1] * zb + hitT[2] * zl; }
        }
      }
      var face = -1;
      if (a < 0) {
        // The two camera-facing faces of this tile: a pixel on a cliff face
        // belongs to the tile that owns the face, and the ray stops there
        // instead of running on under the land to a tile nobody can see.
        var By2 = ay + 32 - zb * 8, s2, yTop, yBot, lo0, lo1, nx2, ny2, dF;
        if (lx >= ax && lx <= ax + 32) {                 // right face: edge bottom -> right
          dF = (rot + 1) & 3; nx2 = x + DX[dF]; ny2 = y + DY[dF];
          if (nx2 >= 0 && ny2 >= 0 && nx2 < W && ny2 < H) { M.cornersInto(ny2 * W + nx2, nzA); lo0 = nzA[(rot + 3) & 3]; lo1 = nzA[rot]; }
          else lo0 = lo1 = SKIRT_Z;
          if (lo0 > zb) lo0 = zb;
          if (lo1 > zr) lo1 = zr;
          s2 = (lx - ax) / 32;
          yTop = By2 + (ay + 16 - zr * 8 - By2) * s2;
          yBot = ay + 32 - lo0 * 8 + (ay + 16 - lo1 * 8 - (ay + 32 - lo0 * 8)) * s2;
          if (ly >= yTop && ly <= yBot && yBot - yTop > 1e-6) { face = dF; a = 1; b = 1 - s2; }
        }
        if (face < 0 && lx >= ax - 32 && lx <= ax) {     // left face: edge bottom -> left
          dF = (rot + 2) & 3; nx2 = x + DX[dF]; ny2 = y + DY[dF];
          if (nx2 >= 0 && ny2 >= 0 && nx2 < W && ny2 < H) { M.cornersInto(ny2 * W + nx2, nzA); lo0 = nzA[(rot + 1) & 3]; lo1 = nzA[rot]; }
          else lo0 = lo1 = SKIRT_Z;
          if (lo0 > zb) lo0 = zb;
          if (lo1 > zl) lo1 = zl;
          s2 = (ax - lx) / 32;
          yTop = By2 + (ay + 16 - zl * 8 - By2) * s2;
          yBot = ay + 32 - lo0 * 8 + (ay + 16 - lo1 * 8 - (ay + 32 - lo0 * 8)) * s2;
          if (ly >= yTop && ly <= yBot && yBot - yTop > 1e-6) { face = dF; a = 1 - s2; b = 1; }
        }
        if (face < 0) continue;
        z = ((tu + a + tv + b) * 16 - ly) / 8;
      }
      var m = viewLocalToMap(a, b, rot), fx = U.clamp(m[0], 0, 0.9999), fy = U.clamp(m[1], 0, 0.9999);
      var dn = fy, de = 1 - fx, ds = 1 - fy, dw = fx, edge = 0, best = dn;
      if (de < best) { best = de; edge = 1; }
      if (ds < best) { best = ds; edge = 2; }
      if (dw < best) { best = dw; edge = 3; }
      var hit = {
        x: x, y: y, z: z, wx: x + fx, wy: y + fy, fx: fx, fy: fy,
        corner: fx < 0.5 ? (fy < 0.5 ? 0 : 3) : (fy < 0.5 ? 1 : 2),
        edge: edge,
        center: Math.abs(fx - 0.5) < 0.25 && Math.abs(fy - 0.5) < 0.25,
        water: isWater,
      };
      if (face >= 0) { hit.face = face; hit.edge = face; hit.center = false; }
      return hit;
    }
    return null;
  };
  /**
   * Inverse of worldToScreen on the horizontal plane at height z: where a
   * canvas position (CSS px) lies at that height. For building in the air
   * (elevated paths and track, dragging at a fixed construction height).
   * @returns {{x, y, wx, wy, fx, fy, z, inMap}} tile, world position,
   *   position inside the tile, and whether the tile is on the map
   */
  P.screenToPlane = function (px, py, z) {
    this._offsets();
    z = z || 0;
    var k = this.k, rot = this.rot;
    var c = (px * this.dpr - this.ox) / k / 32, s = ((py * this.dpr - this.oy) / k + z * 8) / 16;
    var u = (s + c) / 2, v = (s - c) / 2, wx, wy;
    if (rot === 0) { wx = u; wy = v; } else if (rot === 1) { wx = -v; wy = u; }
    else if (rot === 2) { wx = -u; wy = -v; } else { wx = v; wy = -u; }
    var x = Math.floor(wx), y = Math.floor(wy);
    return { x: x, y: y, wx: wx, wy: wy, fx: wx - x, fy: wy - y, z: z, inMap: x >= 0 && y >= 0 && x < M.W && y < M.H };
  };
  var vl = [0, 0];
  // view-local (a, b) in [0,1]^2 of a tile -> map-local (fx, fy)
  function viewLocalToMap(a, b, rot) {
    if (rot === 0) { vl[0] = a; vl[1] = b; } else if (rot === 1) { vl[0] = 1 - b; vl[1] = a; }
    else if (rot === 2) { vl[0] = 1 - a; vl[1] = 1 - b; } else { vl[0] = b; vl[1] = 1 - a; }
    return vl;
  }

  // Each candidate is drawn alone into a pixel of its own: candidate j of a batch into column j of a
  // PICK_N x 1 canvas (clipped to that column, shifted by j whole device pixels, so its coverage is
  // what it would be alone), and the batch is read back at once. A read costs about 0.2 ms however
  // little it reads (more on a slow machine) and a pick looked at 100 to 400 candidates, one read
  // each: 25 to 90 ms per hover on the dev machine.
  var pickCv = null, pickCtx = null, PICK_N = 64;
  var pkKind = new Int32Array(PICK_N), pkArg = new Array(PICK_N), pkTarget = new Array(PICK_N), pkX = new Int32Array(PICK_N), pkY = new Int32Array(PICK_N);
  var pkAx = new Float64Array(PICK_N), pkCy = new Float64Array(PICK_N), pkMask = new Array(PICK_N);
  var pkTileK = [], pkTileA = [];
  /**
   * Topmost thing under a canvas position (CSS px): an entity, an element or
   * the terrain. Uses the entity buckets of the last drawn frame, and sees
   * exactly what the frame shows: things hidden behind a cliff are not hit,
   * floors lying on the ground are under everything else.
   * @param {object} [o] {elements: false, entities: false, filter(target)}
   * @returns {null | {type: 'entity', kind, id, tile} | {type: 'element', el, x, y, tile}
   *          | {type: 'tile', tile}}  tile = screenToTile result (may be null)
   */
  P.pick = function (px, py, o) {
    o = o || {};
    var tile = this.screenToTile(px, py);
    if (!M.W) return null;
    if (!pickCtx) {
      pickCv = X.makeCanvas(PICK_N, 1);
      pickCtx = pickCv.getContext('2d', { willReadFrequently: true });
    }
    var k = this.k, rot = this.rot, W = M.W, H = M.H, opt = R.opt, view = this;
    var pxd = Math.floor(px * this.dpr), pyd = Math.floor(py * this.dpr);
    var lx = (pxd - this.ox) / k, ly = (pyd - this.oy) / k;
    var rg = mapRange(rot);
    var cmin = Math.max(rg.c0, Math.floor(lx / 32) - 3), cmax = Math.min(rg.c1, Math.ceil(lx / 32) + 3);
    var dmin = Math.max(rg.d0, Math.floor((ly - 48) / 16) - 1), dmax = Math.min(rg.d1, Math.ceil((ly + (M.maxTop + 8) * 8) / 16));
    if (tile) dmin = Math.max(dmin, R.tileDepth(tile.x, tile.y, rot) - 1);
    var els = M.els, stamp = this.stamp, ctx = pickCtx, nB = 0, invK = 1 / k;
    if (floorDrawers && (!tileFlags || tileFlags.length !== W * H)) rebuildTileFlags();
    var tf = tileFlags;
    var cl = opt.underground ? null : cliffInfo(rot), lists = cl && cl.count ? cl.lists : null;
    // Draw the batch, each candidate in its own column; the first (topmost) one that covers its pixel wins.
    function test() {
      var j, n = nB;
      nB = 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, PICK_N, 1);
      for (j = 0; j < n; j++) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.rect(j, 0, 1, 1);
        ctx.clip();
        ctx.globalAlpha = 1;
        ctx.setTransform(k, 0, 0, k, view.ox - pxd + j, view.oy - pyd);
        opK[0] = pkKind[j]; opA[0] = pkArg[j];
        var mask = pkMask[j], clipped = mask && opMasked(view, mask, 0, pkAx[j], pkCy[j]);
        if (clipped) for (var m = 0; m < mask.paths.length; m++) ctx.clip(mask.paths[m]);
        floorPass = 1;
        try { runOp(view, ctx, 0, pkX[j], pkY[j], pkAx[j], pkCy[j], M.base[pkY[j] * W + pkX[j]], opt); } finally { floorPass = 0; }
        ctx.restore();
      }
      var d = ctx.getImageData(0, 0, n, 1).data, hit = null;
      for (j = 0; j < n; j++) if (d[j * 4 + 3] > 40) { hit = pkTarget[j]; break; }
      for (j = 0; j < n; j++) { pkArg[j] = null; pkTarget[j] = null; pkMask[j] = null; }
      return hit;
    }
    // Reverse of the drawing order: the tile pass back to front, then the floor pass.
    for (var pass = 0; pass < (floorDrawers ? 2 : 1); pass++) {
      for (var d = dmax; d >= dmin; d--) {
        var tu0 = Math.ceil((cmin + d) / 2), tu1 = Math.floor((cmax + d) / 2);
        for (var tu = tu1; tu >= tu0; tu--) {
          var tv = d - tu, x, y;
          if (rot === 0) { x = tu; y = tv; } else if (rot === 1) { x = -tv - 1; y = tu; }
          else if (rot === 2) { x = -tu - 1; y = -tv - 1; } else { x = tv; y = -tu - 1; }
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          var i = y * W + x, l = o.elements === false ? null : els[i];
          if (pass === 1) {
            if (!l || !(tf[i] & 1)) continue;
            collectFloors(l, null, x, y);
          } else {
            var eh = o.entities !== false && this.hStamp[i] === stamp && this.hStamp.length === W * H ? this.head[i] : -1;
            if (!l && eh < 0) continue;
            collect(this, l, eh);
          }
          if (!opN) continue;
          var ax = (tu - tv) * 32, cy = d * 16 + 16, nOps = opN;
          var mask = lists ? (lists[i] !== undefined ? lists[i] : buildMask(cl, rot, x, y)) : null;
          // copy: the op arrays are reused for the single-op replays of test()
          for (var c = 0; c < nOps; c++) { pkTileK[c] = opK[c]; pkTileA[c] = opA[c]; }
          for (var q = nOps - 1; q >= 0; q--) {
            var kind = pkTileK[q], a = pkTileA[q], target, dr;
            pkTileA[q] = null;
            if (kind === 2) {
              if (!this.eKind[a]) continue;
              var spr = this.eSpr[a];
              if (spr && spr.w > 0 && spr.h > 0 && typeof spr.ax === 'number' && typeof spr.ay === 'number') {
                var sx0 = Math.round(this.eLx[a] * k) / k - spr.ax;
                var sy0 = Math.round(this.eLy[a] * k) / k - spr.ay;
                if (lx + invK <= sx0 || lx >= sx0 + spr.w || ly + invK <= sy0 || ly >= sy0 + spr.h) continue;
              }
              target = { type: 'entity', kind: this.eKind[a], id: this.eId[a], tile: tile };
            } else {
              dr = drawers[a.t];
              if (pass === 0 && kind === 0 && dr && dr.floor && groundFloor(dr, a, x, y)) continue;
              target = { type: 'element', el: a, x: x, y: y, tile: tile };
            }
            if (o.filter && !o.filter(target)) continue;
            pkKind[nB] = kind; pkArg[nB] = a; pkTarget[nB] = target; pkX[nB] = x; pkY[nB] = y; pkAx[nB] = ax; pkCy[nB] = cy; pkMask[nB] = mask;
            if (++nB === PICK_N) { var hit = test(); if (hit) return hit; }
          }
        }
      }
    }
    if (nB) { var last = test(); if (last) return last; }
    return tile ? { type: 'tile', tile: tile } : null;
  };

  // ------------------------------------------------------------- pick registry
  var pickHandlers = {};
  /**
   * Generic hit-test registry. `kind` is an element type name or the kind an
   * entity provider passed to addSprite / addDraw. handler: {click(target, ev)}.
   * With no tool active, clicking the world picks the topmost target and
   * calls its click handler.
   */
  G.pick = {
    register: function (kind, handler) { pickHandlers[kind] = handler; },
    handlerFor: function (target) {
      if (!target) return null;
      if (target.type === 'entity') return pickHandlers[target.kind] || null;
      if (target.type === 'element') return pickHandlers[target.el.t] || null;
      return null;
    },
    /** Pick on the main view and dispatch a click. Returns the target. */
    click: function (px, py, ev) {
      var t = R.main.pick(px, py, { filter: function (c) { return !!G.pick.handlerFor(c); } });
      var h = G.pick.handlerFor(t);
      if (h && h.click) h.click(t, ev);
      G.events.emit('worldClick', t, ev);
      return t;
    },
  };

  // ------------------------------------------------------------- frame driver
  var perf = R.perf = { frameMs: 0, fps: 0, frames: 0, last: 0, tiles: 0, els: 0, ents: 0, cells: 0, clips: 0, pages: 0, built: 0, queued: 0, cellsRendered: 0 };
  /**
   * What one frame may spend on pictures that are not made yet (after a
   * rotation or a zoom change everything on screen is new): sprites are made
   * `share` of a usual frame's time, or `slackShare` of the time the display
   * leaves idle between two frames when that is more (between minMs and
   * maxMs): at 60 Hz a park that draws in 3 ms fills in at 7 ms a frame, a
   * machine that needs the whole frame at a third of it. Fresh terrain
   * cells are painted for `cellShare` of that (at least one a frame), sprites
   * are made at the end of the frame for what is left (at most `sprites` of
   * them); the rest shows a stand-in and follows in the next frames. A cell
   * is charged at least `tileMs` for every tile painted into it.
   */
  // ---- the flat art skin's world tables (72-skins.ui.js registers them as skin 'flat'):
  // every lookup above goes through G.skins.resolve, these are what it finds for 'flat'.
  //   terrain.paintTile(ctx, rot, x, y, opt, k, mm)  one tile into a cell in L-px (mm: the water mask mode)
  //   terrain.surfaces / edges   styles by surface / cliff id ({color, alt, checker, check, deco} / {color})
  //   terrain.water              R.water (frames, periodMs, alpha, paint, animated, cols)
  //   terrain.background         {top, bottom} of the sky gradient
  //   terrain.light / relief     the terrain light (R.terrainShade) / false for one tone per facet
  //   terrain.skirt              colour of the cut along the map edge
  //   terrain.fence              R.fence (sprite(view, vd, dh), height; R.fence.show is the view option)
  //   terrain.grass / deco       R.grassLook ({paint}) / R.surfaceDeco (by name)
  //   fx.rain(view, ctx, amount) rain streaks in screen space
  R.flatArt = {
    terrain: {
      paintTile: paintTile, surfaces: surfStyle, edges: edgeStyle, water: R.water, background: R.background,
      light: SHADE, relief: true, skirt: SKIRT_COL, fence: R.fence, grass: R.grassLook, deco: R.surfaceDeco,
    },
    fx: { rain: drawRain },
  };

  // (sprites: new sprites a frame makes at most. The vector pictures are painted when the frame is
  // flushed, after the time end() measures; 400 let the frame after an art skin switch at zoom 2
  // make 291 of them and take 105 ms. 48 bound such a frame at about 20 ms; a full view still
  // fills within a second.)
  R.budget = { share: 0.3, slackShare: 0.5, cellShare: 0.5, minMs: 1, maxMs: 8, sprites: 48, tileMs: 0.005 };
  var cellBudget = { ms: 1e9, n: 0, spent: 0 };   // what is left for fresh cells in this frame (no limit outside R.frame)
  /** Draw every view once. Called by the boot loop each animation frame. */
  R.frame = function () {
    var now = G.platform.now(), st = R.stats;
    R.time = now;
    R.simTime = G.state ? G.state.clock.tick + (G.sim.speed ? G.sim.alpha : 0) : 0;
    grpSkin = !!R.groupSkins[G.skins.id()];
    st.tiles = st.els = st.ents = st.cells = st.clips = st.pages = 0;
    lastPage = null;
    var built0 = SPR.built, cells0 = st.cellsRendered;
    SPR.tick();
    // what this frame may spend on pictures that are not made yet: cells, and the sprites the last
    // frame asked for, made now before any page is read (a share of a usual frame, or of the time
    // the display leaves between frames if that is more)
    var slack = perf.fps > 1 ? 1000 / perf.fps - perf.frameMs : 0;
    var extra = Math.max(R.budget.minMs, Math.min(R.budget.maxMs, Math.max(perf.frameMs * R.budget.share, slack * R.budget.slackShare)));
    // (no sprite is made while the frame draws when the main view has just changed its zoom or rotation:
    // hundreds are missing then, and the two that would be made at once cost a flush of the frame so far)
    // (perf.queued: what earlier frames asked for and is still not made)
    perf.queued = SPR.begin(R.main && R.main.cacheId !== R.main.k + '|' + R.main.rot ? 0 : undefined, Math.max(0.3, extra * (1 - R.budget.cellShare)), R.budget.sprites);
    cellBudget.ms = extra * R.budget.cellShare;
    cellBudget.n = 0; cellBudget.spent = 0;
    for (var i = 0; i < R.views.length; i++) {
      var v = R.views[i];
      if (!v.main) {
        // An embedded view whose canvas is not in the document draws nothing,
        // and is destroyed once it has stayed out for about a second (its
        // owner forgot it, or it was never attached).
        if (!v.canvas.isConnected) {
          if (++v.orphan > 60) { v.destroy(); i--; }
          continue;
        }
        v.orphan = 0;
        // Small embedded views draw at half rate.
        v.half = !v.half;
        if (v.half) continue;
      }
      try { v.draw(); } catch (e) { G.reportError(e, 'render'); }
    }
    var bd = R.budget, t = G.platform.now(), ms = t - now;
    cellBudget.ms = 1e9;
    // the sprites this frame asked for and did not get wait for the next frame's begin
    SPR.end(Math.max(0.3, extra - cellBudget.spent), bd.sprites, true);
    perf.built = SPR.built - built0; perf.cellsRendered = st.cellsRendered - cells0; perf.pages = st.pages;
    t = G.platform.now(); ms = t - now;
    perf.frameMs += (ms - perf.frameMs) * 0.05;
    if (perf.last) {
      var dt = t - perf.last;
      if (dt > 0) perf.fps += (1000 / dt - perf.fps) * 0.05;
    }
    perf.last = t;
    perf.frames++;
    perf.tiles = st.tiles; perf.els = st.els; perf.ents = st.ents; perf.cells = st.cells; perf.clips = st.clips;
  };
})();
