#!/usr/bin/env node
// Art and icon coverage of every skin (K-SKIN-QA, docs/fusion/PLAN.md 4.3
// and 4.6):
//   node tools/skin-coverage.mjs [--node-only] [--browser chromium|firefox|webkit]
//                                [--url file:///.../index.html] [--quiet]
// Environment: SKC_OUT (default .tmp/skc) for the contact sheets, SKC_SKINS
// (default "flat,classic"), SKC_QUICK=1 (zoom 1 and rotation 0 only).
//
// 1. Node side (no canvas): the drawing files and every classic file are
//    loaded over an inert DOM (test/skins.test.mjs loadArt) and every id of
//    every catalogue (test/skins.test.mjs catalogue: ride, shop, scenery,
//    station, support, car, track family, surface, edge, water, fence, path,
//    hut, peep, fx, minimap, palette) must resolve in every art skin:
//    natively in flat; natively or through the flat builder (with the
//    classic finish) in classic, never to the placeholder. Track families
//    must be native in classic (rails are never pixelised). Every icon name
//    the source asks for (icon: 'x', G.icons.el('x'), W.icon('x'), ...) is
//    collected for the browser part.
// 2. Browser side (this file is also the --pw script that step 1 starts
//    through tools/shot.mjs):
//    * icons: under each shell skin (modern = stroke24, classic = color20)
//      every registered stroke24 name and every name the source asks for
//      draws from that skin's own set; a contact sheet per set
//      (skc-icons-<set>.png)
//    * art, per art skin: the catalogue resolves in the page as in step 1;
//      two parks hold every entity (every ride type with its huts and
//      riders, every shop, every coaster design with stations, supports and
//      cars, every scenery piece, every path style on flat and sloped land,
//      every path item whole and smashed, litter and vomit, every surface and
//      cliff face, water, the park fence and gate, land for sale, and the
//      people sheets: every pose x adult / child x staff kind, the costumes,
//      the held items and shirts); each entity is drawn in 4 rotations at
//      zoom 1 and 2, complete (no stand-ins), and every picture is searched
//      for the missing-art magenta; every object entity (ride, shop, coaster,
//      scenery piece, path item, park gate, people sheet) is drawn a second
//      time without itself and must change the picture, and the cells of all
//      but the rides show the box of the changed pixels, so tall tops and
//      wide sheets are whole in every rotation; every placement is checked
//      (a path item that is refused, a missing gate, fail); every piece of every track family is
//      painted on its own in the 4 view directions at both scales (errors,
//      magenta and empty paints fail); a storm view adds the rain and tint
//    * contact sheets: skc-<skin>-z<zoom>-<n>.png (four rotations per
//      entity) and skc-<skin>-track.png (one cell per family and piece)
// Exit code 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// every file of the classic art skin, in load order
const CLASSIC_FILES = fs.readdirSync(path.join(ROOT, 'src')).filter((n) => /^7[4-7]a?-classic-.*\.ui\.js$/.test(n)).sort();

/** Icon names the source asks for (static scan of src/*.js). */
export function iconNamesInSource() {
  const names = new Set(), dir = path.join(ROOT, 'src');
  const pats = [/\bicon\s*:\s*'([\w.+-]+)'/g, /icons\.el\(\s*'([\w.+-]+)'/g, /W\.icon\(\s*'([\w.+-]+)'/g, /\bicon\(\s*'([\w.+-]+)'/g, /data-icon="([\w.+-]+)"/g];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    if (/^7[89]a?-|^9[67]-/.test(f)) continue;    // the 3D spike, the skins' own sets, debug and example
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const p of pats) for (const m of src.matchAll(p)) names.add(m[1]);
  }
  return [...names].sort();
}

/** The node-side resolution check. Returns {fails, lines}. */
export async function nodeCheck(skins) {
  const { loadArt, catalogue } = await import(pathToFileURL(path.join(ROOT, 'test/skins.test.mjs')).href);
  const { G, errors } = loadArt(CLASSIC_FILES);
  const fails = errors.map((e) => 'load: ' + e), lines = [];
  const S = G.skins, list = catalogue(G);
  for (const skin of skins) {
    if (!S.set(skin)) { fails.push(skin + ': not registered'); continue; }
    const by = {}, bad = [];
    for (const [table, id] of list) {
      const src = S.source(table, id), b = S.resolve(table, id);
      const t = by[table] || (by[table] = { native: 0, fallback: 0 });
      if (src === 'native' || src === 'fallback') t[src]++;
      if ((src !== 'native' && src !== 'fallback') || b === undefined || b === null) bad.push(table + ':' + id + ' (' + src + ')');
      else if (skin === 'flat' && src !== 'native') bad.push(table + ':' + id + ' (flat must be native)');
      else if (table === 'track.families' && src !== 'native') bad.push(table + ':' + id + ' (track must be native, never pixelised)');
    }
    const nat = Object.values(by).reduce((a, t) => a + t.native, 0);
    lines.push(`${skin}: ${list.length} ids, ${nat} native, ${list.length - nat - bad.length} through flat` +
      (skin === 'flat' ? '' : ' (' + Object.keys(by).filter((k) => by[k].fallback).map((k) => k + ' ' + by[k].fallback).join(', ') + ')'));
    for (const b of bad) fails.push(skin + ': ' + b);
  }
  S.set('flat');
  return { fails, lines, ids: list.length };
}

// ------------------------------------------------------------------ CLI
const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const args = process.argv.slice(2);
  const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
  const skins = (process.env.SKC_SKINS || 'flat,classic').split(',').filter(Boolean);
  const t0 = Date.now();
  const r = await nodeCheck(skins);
  for (const l of r.lines) console.log('[skin-coverage] node  ' + l);
  for (const f of r.fails) console.log('FAIL  node ' + f);
  console.log(`[skin-coverage] node  ${r.fails.length ? 'FAIL' : 'ok'}  resolution of ${r.ids} ids in ${skins.join(', ')} (${Date.now() - t0} ms)`);
  let code = r.fails.length ? 1 : 0;
  if (!args.includes('--node-only')) {
    const argv = [path.join(ROOT, 'tools/shot.mjs'), '--strict', '--size', '1024x768', '--browser', opt('--browser', 'chromium')];
    if (opt('--url')) argv.push('--url', opt('--url'));
    if (args.includes('--quiet')) argv.push('--quiet');
    argv.push('--pw', 'tools/skin-coverage.mjs');
    const p = spawnSync(process.execPath, argv, { cwd: ROOT, stdio: 'inherit', env: Object.assign({}, process.env, { SKC_ICONS: iconNamesInSource().join(',') }) });
    if (p.status !== 0) code = 1;
  }
  process.exit(code);
}

// ------------------------------------------------------------------ browser part (--pw)
export default async (page, api) => {
  const OUT = path.resolve(api.root, process.env.SKC_OUT || '.tmp/skc');
  const SKINS = (process.env.SKC_SKINS || 'flat,classic').split(',').filter(Boolean);
  const QUICK = !!process.env.SKC_QUICK;
  const ZOOMS = QUICK ? [1] : [1, 2], ROTS = QUICK ? [0] : [0, 1, 2, 3];
  const ICONS = (process.env.SKC_ICONS || iconNamesInSource().join(',')).split(',').filter(Boolean);
  fs.mkdirSync(OUT, { recursive: true });
  const js = (c) => api.evalJs(c);
  const fails = [];
  const fail = (m) => { fails.push(m); console.log('FAIL  ' + m); };
  const say = (m) => console.log('[skin-coverage] ' + m);
  const t0 = Date.now();
  const savePng = (name, url) => { const f = path.join(OUT, name); fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); return path.relative(api.root, f); };
  const { catalogue } = await import(pathToFileURL(path.join(ROOT, 'test/skins.test.mjs')).href);

  // ---- page helpers
  await js(`(function () {
    var rc = document.createElement('canvas'), rx = rc.getContext('2d', { willReadFrequently: true });
    function mag(d) { var n = 0; for (var i = 0; i < d.length; i += 4) if (d[i] > 245 && d[i + 1] < 10 && d[i + 2] > 245 && d[i + 3] > 200) n++; return n; }
    window.__skc = {
      catalogue: ${catalogue.toString()},
      // magenta pixels and opaque pixels of a canvas
      scan: function (cv) {
        rc.width = cv.width; rc.height = cv.height; rx.clearRect(0, 0, rc.width, rc.height); rx.drawImage(cv, 0, 0);
        var d = rx.getImageData(0, 0, rc.width, rc.height).data, n = 0;
        for (var i = 3; i < d.length; i += 4) if (d[i] > 16) n++;
        return { magenta: mag(d), ink: n };
      },
      freeze: function (fn) {
        var P = G.platform, now = P.now, rnd = Math.random, s = 12345;
        P.now = function () { return 1000000; };
        Math.random = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
        try { return fn(); } finally { P.now = now; Math.random = rnd; }
      },
      sheets: {},
      // bare[i](): hides entity i from the view (the scene registers one per
      // object entity) and returns the function that shows it again
      bare: [],
      // one picture of an entity: the main view drawn complete around it and searched for magenta.
      // With a bare function (b >= 0) the view is drawn again without the entity: fewer than a few
      // changed pixels means the entity drew nothing; with fit, the cell shows the box of the changed
      // pixels (the whole entity, tall tops and wide sheets included) instead of the view's middle.
      shoot: function (sheet, slot, label, x, y, z, k, rot, cw, ch, b, fit) {
        return __skc.freeze(function () {
          var R = G.render, v = R.main, W = v.canvas.width, H = v.canvas.height;
          G.debug.zoom(k); G.debug.rot(rot); G.debug.cam(x, y, z);
          R.time = 1000000; R.simTime = G.state.clock.tick;
          v.draw();
          var s = __skc.scan(v.canvas), out = { magenta: s.magenta, changed: -1 };
          var src = v.canvas, sx = Math.round(W / 2 - cw / 2), sy = Math.round(H / 2 - ch / 2), sw = cw, shh = ch;
          if (b >= 0 && __skc.bare[b]) {
            rc.width = W; rc.height = H; rx.clearRect(0, 0, W, H); rx.drawImage(v.canvas, 0, 0);
            var full = rx.getImageData(0, 0, W, H);
            var show = __skc.bare[b]();
            try { v.draw(); } finally { show(); }
            rx.clearRect(0, 0, W, H); rx.drawImage(v.canvas, 0, 0);
            var bare = rx.getImageData(0, 0, W, H).data, d = full.data, n = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
            for (var py = 0; py < H; py++) for (var px = 0; px < W; px++) {
              var q = (py * W + px) * 4;
              if (Math.abs(d[q] - bare[q]) + Math.abs(d[q + 1] - bare[q + 1]) + Math.abs(d[q + 2] - bare[q + 2]) < 24) continue;
              n++; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
            }
            out.changed = n;
            rx.putImageData(full, 0, 0); src = rc;
            if (fit && n) {
              // the changed box, padded, at least the default crop around the foot, in the cell's shape
              var sh0 = __skc.sheets[sheet], asp = sh0 ? (sh0.cw - 2) / (sh0.ch - 15) : cw / ch;
              var bx0 = Math.min(x0 - 6, W / 2 - cw / 4), bx1 = Math.max(x1 + 6, W / 2 + cw / 4);
              var by0 = Math.min(y0 - 6, H / 2 - ch / 2), by1 = Math.max(y1 + 6, H / 2 + ch / 6);
              sw = bx1 - bx0; shh = by1 - by0;
              if (sw / shh < asp) { sw = shh * asp; bx0 = (bx0 + bx1 - sw) / 2; } else { var hh = sw / asp; by0 = by1 - hh; shh = hh; }
              sx = Math.round(bx0); sy = Math.round(by0); sw = Math.round(sw); shh = Math.round(shh);
            }
          }
          var sh = __skc.sheets[sheet];
          if (sh) {
            var col = slot % sh.cols, row = Math.floor(slot / sh.cols), cx = col * sh.cw, cy = row * sh.ch, c = sh.ctx;
            c.fillStyle = '#2b3340'; c.fillRect(cx + 1, cy + 14, sh.cw - 2, sh.ch - 15);
            c.drawImage(src, sx, sy, sw, shh, cx + 1, cy + 14, sh.cw - 2, sh.ch - 15);
            if (s.magenta || out.changed === 0) { c.strokeStyle = '#ff00ff'; c.lineWidth = 3; c.strokeRect(cx + 2, cy + 2, sh.cw - 4, sh.ch - 4); }
            if (label) { c.fillStyle = '#e8edf2'; c.font = '11px sans-serif'; c.fillText(label, cx + 3, cy + 11); }
          }
          return out;
        });
      },
      newSheet: function (name, cols, rows, cw, ch) {
        var cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = rows * ch;
        var c = cv.getContext('2d'); c.fillStyle = '#2b3340'; c.fillRect(0, 0, cv.width, cv.height);
        __skc.sheets[name] = { cv: cv, ctx: c, cols: cols, cw: cw, ch: ch };
        return 1;
      },
      takeSheet: function (name) { var s = __skc.sheets[name]; delete __skc.sheets[name]; return s ? s.cv.toDataURL('image/png') : null; },
    };
    return 1;
  })()`);

  // =============================================================== icons
  const icons = await js(`(function () {
    var IC = G.icons, out = {}, asked = ${JSON.stringify(ICONS)};
    var names = IC.names().slice();
    asked.forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); });
    names.sort();
    var before = G.shellSkin.id();
    G.shellSkin.list().forEach(function (id) {
      G.shellSkin.set(id, { persist: false });
      var set = IC.active(), bad = [], cells = [];
      names.forEach(function (n) {
        var l = IC.lookup(n);
        if (!l) bad.push(n + ' (draws nothing)');
        else if (l.set !== set) bad.push(n + ' (from ' + l.set + ')');
        var el = IC.el(n, 24);
        cells.push({ n: n, svg: el ? el.outerHTML : '' });
      });
      out[id] = { set: set, bad: bad, cells: cells, n: names.length, unknownAsked: asked.filter(function (n) { return !IC.has(n); }) };
    });
    G.shellSkin.set(before, { persist: false });
    return out;
  })()`);
  for (const id of Object.keys(icons)) {
    const r = icons[id];
    for (const b of r.bad) fail(`icons ${id} (${r.set}): ${b}`);
    // the contact sheet of the set, drawn by the browser in the skin's own colours
    const sheet = await page.context().newPage();
    const bg = id === 'classic' ? '#c8b89a' : '#fff8ea', ink = id === 'classic' ? '#1d1a16' : '#3d2f28';
    await sheet.setContent(`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:10px;background:${bg};color:${ink};font:10px sans-serif}
      h1{font-size:13px;margin:0 0 6px}main{display:grid;grid-template-columns:repeat(16,84px);gap:4px}
      figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:2px}figcaption{max-width:84px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
      svg{width:24px;height:24px}</style><h1>${id} shell: icon set ${r.set}, ${r.n} names</h1><main>${r.cells.map((c) => `<figure>${c.svg}<figcaption>${c.n}</figcaption></figure>`).join('')}</main>`);
    const file = path.join(OUT, `skc-icons-${r.set}.png`);
    await sheet.screenshot({ path: file, fullPage: true });
    await sheet.close();
    say(`icons ${id}: ${r.n} names, all from ${r.set}: ${r.bad.length ? r.bad.length + ' not' : 'yes'} -> ${path.relative(api.root, file)}`);
  }

  // =============================================================== scenes
  // Each scene builds a park and returns its entities: [category, name, x, y, z].
  const SCENES = {
    rides: `(function () {
      G.debug.play();
      try { localStorage.removeItem('skyrail.prefs'); G.prefs.load(); } catch (e) {}
      G.newGame({ seed: 11, sandbox: true, generator: G.mapgen.flat, mapSize: 112 });
      G.debug.unlockAll(); G.debug.speed(0); G.weather.setFixed('fair'); G.rides.autoService = true;
      G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel();
      var R = G.rides, T = G.track, M = G.map, ents = [], skipped = [], spots = [], failed = [];
      // every ride, shop, car and rider hidden: what is left of a ride's picture is its neighbours'
      __skc.bare = [function () {
        var o = G.render.opt.hide, was = { ride: o.ride, shop: o.shop, vehicle: o.vehicle, guest: o.guest };
        o.ride = o.shop = o.vehicle = o.guest = true;
        return function () { for (var k in was) o[k] = was[k]; };
      }];
      var hideCats = 0;
      for (var y = 6; y < 106; y += 10) for (var x = 6; x < 106; x += 10) spots.push({ x: x, y: y });
      function place(fn) {
        for (var i = 0; i < spots.length; i++) for (var d = 0; d < 4; d++) {
          var r = fn(spots[i].x, spots[i].y, d);
          if (r && r.ok) { spots.splice(i, 1); return r; }
        }
        return null;
      }
      R.types().slice().sort(function (a, b) { return (b.kind === 'tracked') - (a.kind === 'tracked'); }).forEach(function (t) {
        var r;
        if (t.kind === 'tracked') {
          var ds = T.designs(t.id);
          if (!ds.length) { skipped.push(t.id); return; }
          r = place(function (x, y, d) { return T.placeDesign({ design: ds[0].id, x: x, y: y, dir: d }, { free: true }); });
        } else r = place(function (x, y, d) { return R.build({ type: t.id, x: x, y: y, dir: d }, { free: true }); });
        if (!r) { skipped.push(t.id); return; }
        var ride = R.get(r.id);
        if (t.kind !== 'tracked' && t.kind !== 'shop' && t.kind !== 'facility') {
          // each hut on the first free tile around the ride, front side first
          var ring = [], i;
          for (i = 0; i < ride.w; i++) ring.push([ride.x + i, ride.y - 1]);
          for (i = 0; i < ride.h; i++) ring.push([ride.x + ride.w, ride.y + i], [ride.x - 1, ride.y + i]);
          for (i = 0; i < ride.w; i++) ring.push([ride.x + i, ride.y + ride.h]);
          ['entrance', 'exit'].forEach(function (role) {
            var h = null;
            for (var j = 0; j < ring.length && !(h && h.ok); j++) h = R.placeHut({ id: ride.id, role: role, x: ring[j][0], y: ring[j][1] }, { free: true });
            if (!h || !h.ok) failed.push(t.id + ' ' + role + ':' + (h && h.err));
          });
        }
      });
      R.list().forEach(function (ride) {
        var t = R.typeOf(ride), x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, z = 0;
        if (ride.tk) {
          try { G.trains.testRun(ride, 3000); } catch (e) {}
          var rt = T.rt(ride);
          rt.P.forEach(function (p) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); z = Math.max(z, p.z); });
          z = M.surfaceZ(Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2));
        } else { x0 = ride.x; y0 = ride.y; x1 = ride.x + ride.w - 1; y1 = ride.y + ride.h - 1; z = M.surfaceZ(ride.x, ride.y); }
        R.setStatus({ id: ride.id, status: 'open' });
        for (var g = 1; g <= 24; g++) R.join(ride, ride.id * 100 + g);
        ents.push([t.kind === 'tracked' ? 'coaster' : t.kind === 'shop' || t.kind === 'facility' ? 'shop' : 'ride', t.id, (x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, z, hideCats, false]);
      });
      G.sim.step(400);
      // the crowd, the staff
      ['handyman', 'mechanic', 'guard', 'entertainer'].forEach(function (type, i) { G.staff.hire({ type: type, x: 10 + 4 * i, y: 3 }, { free: true }); });
      return { ents: ents, skipped: skipped, failed: failed };
    })()`,
    world: `(function () {
      G.debug.play();
      G.newGame({ seed: 12, sandbox: true, generator: G.mapgen.flat, mapSize: 96 });
      G.debug.unlockAll(); G.debug.speed(0); G.weather.setFixed('fair');
      G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel();
      var M = G.map, P = G.paths, SC = G.scenery, ents = [], failed = [], so = { force: true, ignoreOwnership: true };
      var z0 = M.surfaceZ(48, 48);
      function ok(r, what) { if (!r || !r.ok) failed.push(what + ':' + (r && r.err)); return r && r.ok; }
      // bare functions: hide one entity for the comparison picture
      __skc.bare = []; __skc.prep = [];
      function bare(fn) { __skc.bare.push(fn); return __skc.bare.length - 1; }
      // elements drawn fully transparent (the ghost list of the main view, alpha 0)
      function ghostBare(list) { return bare(function () { G.render.setGhosts(list.map(function (g) { return { x: g.x, y: g.y, el: g.el, alpha: 0 }; })); return function () { G.render.clearGhosts(); }; }); }
      // the elements of scenery piece id in a rectangle (a wall may sit on the tile beside)
      function sceneryEls(id, x, y, w, h) {
        var out = [];
        for (var yy = y - 1; yy <= y + h; yy++) for (var xx = x - 1; xx <= x + w; xx++) {
          if (!M.inBounds(xx, yy)) continue;
          M.elementsAt(xx, yy).forEach(function (el) { if (String(el.t).indexOf('scenery') === 0 && el.k === id) out.push({ x: xx, y: yy, el: el }); });
        }
        return out;
      }
      // a path element's field taken away and given back (an item, the gate)
      function fieldBare(list, fields) {
        return bare(function () {
          var saved = list.map(function (el) { var o = {}; fields.forEach(function (f) { o[f] = el[f]; delete el[f]; }); return o; });
          return function () { list.forEach(function (el, i) { fields.forEach(function (f) { if (saved[i][f] !== undefined) el[f] = saved[i][f]; }); }); };
        });
      }
      function pathAt(x, y) { return M.findElement(x, y, function (el) { return el.t === 'path'; }); }
      // surfaces: a 3 x 3 patch each
      M.surfaceTypes.forEach(function (d, id) {
        if (!d) return;
        var x = 6 + id * 4, y = 6;
        for (var dy = 0; dy < 3; dy++) for (var dx = 0; dx < 3; dx++) M.setSurface(x + dx, y + dy, id, so);
        ents.push(['surface', d.name, x + 1.5, y + 1.5, z0]);
      });
      // cliff faces: a raised 3 x 3 block of each edge style, with a sunk pit beside it
      M.edgeTypes.forEach(function (d, id) {
        if (!d) return;
        var x = 6 + id * 6, y = 13;
        M.batch(function () {
          for (var dy = 0; dy < 3; dy++) for (var dx = 0; dx < 3; dx++) { M.setShape(x + dx, y + dy, z0 + 6, 0, so); M.setEdge(x + dx, y + dy, id, so); }
          for (var dy2 = 0; dy2 < 2; dy2++) for (var dx2 = 0; dx2 < 2; dx2++) { M.setShape(x + dx2, y + 4 + dy2, z0 - 4, 0, so); M.setEdge(x + dx2, y + 4 + dy2, id, so); }
        });
        ents.push(['edge', d.name, x + 1.5, y + 2.5, z0]);
      });
      // a pond (water, shore, the water pieces)
      var px = 64, py = 2, pw = 16, ph = 12;   // (the water pieces two tiles off every shore, which would hide them)
      M.batch(function () { for (var y = py; y < py + ph; y++) for (var x = px; x < px + pw; x++) M.setShape(x, y, z0 - 4, 0, so); });
      for (var y = py; y < py + ph; y++) for (var x = px; x < px + pw; x++) M.setWater(x, y, z0 - 1, so);
      ents.push(['water', 'pond', px + pw / 2, py + ph / 2, z0 - 1]);
      // paths: every style on a 3 x 3 patch, and on four sloped tiles (each raised edge)
      var styles = G.content.list('path'), sx = 6, sy = 22;
      styles.forEach(function (st, i) {
        var x = sx + (i % 8) * 6, y = sy + Math.floor(i / 8) * 7;
        for (var dy = 0; dy < 3; dy++) for (var dx = 0; dx < 3; dx++) ok(P.place({ x: x + dx, y: y + dy, style: st.id }, { free: true }), 'path ' + st.id);
        [3, 6, 12, 9].forEach(function (sl, j) {
          var tx = x + j, ty = y + 4;
          M.setShape(tx, ty, z0, sl, so);
          P.place({ x: tx, y: ty, style: st.id }, { free: true });
        });
        ents.push(['path', st.id, x + 2, y + 3, z0]);
      });
      // path items, whole and smashed, on a footpath; litter and vomit
      var foot = styles.find(function (d) { return d.kind === 'path'; }).id, iy = sy + 22;
      for (var x = 6; x < 46; x++) { P.place({ x: x, y: iy, style: foot }, { free: true }); P.place({ x: x, y: iy + 2, style: foot }, { free: true }); }
      // a ride with its entrance and a queue line to each footpath row, for items that stand
      // only where a queue line begins (the queue-time board)
      var rideType = G.rides.types().filter(function (t) { return t.kind === 'flat' && (t.w || 1) <= 3 && (t.h || t.d || 1) <= 3; })[0] || G.rides.types().filter(function (t) { return t.kind === 'flat'; })[0];
      var queueStyle = styles.find(function (d) { return d.kind === 'queue'; }).id, qRides = {};
      function queueRide(x, y) {
        // the ride above the row (y - 5 .. y - 3), its entrance hut at y - 2, a queue tile at y - 1 down to the row at y
        var r = G.rides.build({ type: rideType.id, x: x - 1, y: y - 6, dir: 0 }, { free: true });
        if (!ok(r, 'queue ride ' + rideType.id)) return null;
        var ride = G.rides.get(r.id), hx = x, hy = ride.y + ride.h;
        for (var qy = hy + 1; qy < y; qy++) ok(P.place({ x: hx, y: qy, style: queueStyle }, { free: true }), 'queue ' + qy);
        ok(G.rides.placeHut({ id: ride.id, role: 'entrance', x: hx, y: hy }, { free: true }), 'queue ride entrance');
        var np = G.rides.navPoint(ride);
        if (!np || np.x !== x || np.y !== y) { failed.push('queue line of ride ' + rideType.id + ' begins at ' + JSON.stringify(np) + ', not ' + x + ',' + y); return null; }
        return ride;
      }
      var items = G.content.list('pathItem');
      items.forEach(function (it, i) {
        var x = 7 + i * 4;
        if (it.atQueue) { queueRide(x, iy); }
        ok(P.placeItem({ x: x, y: iy, item: it.id }, { free: true }), 'item ' + it.id);
        // the smashed one on the other row, its queue line from below
        if (it.atQueue) {
          var r = G.rides.build({ type: rideType.id, x: x - 1, y: iy + 5, dir: 0 }, { free: true });
          if (ok(r, 'queue ride ' + rideType.id)) {
            var ride = G.rides.get(r.id);
            ok(P.place({ x: x, y: iy + 3, style: queueStyle }, { free: true }), 'queue');
            ok(G.rides.placeHut({ id: ride.id, role: 'entrance', x: x, y: iy + 4 }, { free: true }), 'queue ride entrance');
          }
        }
        if (ok(P.placeItem({ x: x, y: iy + 2, item: it.id }, { free: true }), 'item ' + it.id + ' (to smash)')) P.breakItem(x, iy + 2);
        ents.push(['item', it.id, x + 0.5, iy + 1.5, z0, fieldBare([pathAt(x, iy), pathAt(x, iy + 2)].filter(Boolean), ['item', 'side', 'broken']), true]);
      });
      for (var n = 0; n < 12; n++) { P.addLitter(30 + (n % 6), iy, z0, 'litter'); P.addLitter(30 + (n % 3), iy + 2, z0, n & 1 ? 'vomit' : 'litter'); }
      ents.push(['path', 'litter', 32.5, iy + 1.5, z0]);
      // scenery: every piece, small ones 3 tiles apart, big ones in their own lot, water pieces in the pond
      // the big pieces after the small ones, in rows of their own (a big piece in front would hide a small one)
      var list = SC.list().filter(function (d) { return d.place !== 'big'; }).concat(SC.list().filter(function (d) { return d.place === 'big'; }));
      var cx = 58, cy = 18, wq = 0, bigRow = false;
      list.forEach(function (d) {
        if (d.place === 'big' && !bigRow) { bigRow = true; cx = 58; cy += 6; }
        var r;
        if (d.water === true) {
          var wx = px + 2 + (wq % 6) * 2, wy = py + 2 + Math.floor(wq / 6) * 2;
          r = SC.place({ id: d.id, x: wx, y: wy, q: d.place === 'quad' ? 0 : undefined, dir: 0 }, { free: true });
          wq++;
          if (wy > py + ph - 3) failed.push('scenery ' + d.id + ': no room in the pond');
          if (ok(r, 'scenery ' + d.id)) ents.push(['scenery', d.id, wx + 0.5, wy + 0.5, z0 - 1, ghostBare(sceneryEls(d.id, wx, wy, 1, 1)), true]);
          return;
        }
        var span = d.place === 'big' ? Math.max(d.w || 2, d.d || 2) + 2 : 3;
        if (cx + span > 94) { cx = 58; cy += d.place === 'big' ? 6 : 4; }
        if (cy > 84) failed.push('scenery ' + d.id + ': no room on the map');
        r = SC.place({ id: d.id, x: cx, y: cy, q: d.place === 'quad' ? 0 : undefined, e: d.place === 'wall' ? 2 : undefined, dir: 0 }, { free: true });
        if (ok(r, 'scenery ' + d.id)) {
          if (d.place === 'quad') { SC.place({ id: d.id, x: cx, y: cy, q: 1, dir: 1 }, { free: true }); SC.place({ id: d.id, x: cx, y: cy, q: 2, dir: 2 }, { free: true }); }
          var w = d.place === 'big' ? (d.w || 2) : 1, h = d.place === 'big' ? (d.d || 2) : 1;
          ents.push(['scenery', d.id, cx + w / 2, cy + h / 2, z0, ghostBare(sceneryEls(d.id, cx, cy, w, h)), true]);
        }
        cx += span;
      });
      // the people sheets
      var people = bare(function () {
        var o = G.render.opt.hide, was = { guest: o.guest, staff: o.staff };
        o.guest = o.staff = true;
        return function () { o.guest = was.guest; o.staff = was.staff; };
      });
      // laid out again for each rotation, screen-aligned, so every figure is in the picture
      __skc.prep = [function (rot) {
        G.state.walk.demo.length = 0;
        G.debug.peepSheet('poses', 14, 62, rot); G.debug.peepSheet('costumes', 34, 62, rot); G.debug.peepSheet('items', 30, 76, rot);
      }];
      __skc.prep[0](0);
      ents.push(['people', 'poses', 14, 62, z0, people, true, 0], ['people', 'costumes', 34, 62, z0, people, true, 0], ['people', 'items', 30, 76, z0, people, true, 0]);
      // the park's edge: the gate, the fence along unowned land, land and rights for sale
      // a world from G.mapgen.flat has no entrance: place one, on a footpath that leads in
      for (var gy = 78; gy <= 82; gy++) ok(P.place({ x: 8, y: gy, style: foot }, { free: true }), 'gate path');
      var ge = P.placeEntrance({ x: 8, y: 83, dir: 0, style: foot }, { free: true });
      if (ok(ge, 'park gate')) {
        var e = P.entrances().filter(function (o) { return o.id === ge.id; })[0];
        if (!e) failed.push('park gate: not in P.entrances()');
        else ents.push(['park', 'gate', e.x + 0.5, e.y + 0.5, e.z, fieldBare([pathAt(e.x, e.y)].filter(Boolean), ['gate', 'gd']), true]);
      }
      M.setOwnershipRect(0, 87, 95, 95, 0);
      M.setOwnershipRect(0, 87, 30, 89, 2);
      M.setOwnershipRect(31, 87, 60, 89, 3);
      ents.push(['park', 'fence', 20, 87, z0], ['park', 'for sale', 45, 88, z0]);
      return { ents: ents, failed: failed };
    })()`,
  };

  // per skin: resolution in the page, the scenes, the track pieces
  let flatEmpty = null;
  for (const skin of SKINS) {
    const ok = await js(`G.skins.set(${JSON.stringify(skin)}, { keep: true })`);
    if (!ok) { fail(`${skin}: not registered`); continue; }
    const res = await js(`(function () { var S = G.skins, bad = [], list = __skc.catalogue(G);
      list.forEach(function (p) { var s = S.source(p[0], p[1]); if (s !== 'native' && s !== 'fallback') bad.push(p.join(':') + ' (' + s + ')'); });
      return { n: list.length, bad: bad }; })()`);
    for (const b of res.bad) fail(`${skin}: in the page ${b}`);
    say(`${skin}: ${res.n} catalogue ids resolve in the page` + (res.bad.length ? `, ${res.bad.length} do not` : ''));

    const perSheet = {};
    let total = 0, magentaShots = 0, compared = 0;
    const COLS = 4 * 3, ROWS = 14, CW = 152, CH = 122, CROP = [240, 180];
    const sheets = {};
    const flush = async (zoom) => {
      const url = await js(`__skc.takeSheet('z${zoom}')`);
      if (url) savePng(`skc-${skin}-z${zoom}-${sheets[zoom]}.png`, url);
    };
    for (const [sceneId, code] of Object.entries(SCENES)) {
      const info = await js(code);
      await js(`(function () { G.skins.set(${JSON.stringify(skin)}, { keep: true }); G.debug.speed(0); G.ui.closeAllWindows(); return 1; })()`);
      if (info.skipped && info.skipped.length) fail(`${skin} ${sceneId}: no place for ${info.skipped.join(', ')}`);
      if (info.failed && info.failed.length) fail(`${skin} ${sceneId}: could not place ${info.failed.join(', ')}`);
      say(`${skin} ${sceneId}: ${info.ents.length} entities`);
      for (const zoom of ZOOMS) {
        for (let i = 0; i < info.ents.length; i++) {
          const [cat, name, x, y, z, bareFn, fit, prep] = info.ents[i];
          if (sheets[zoom] === undefined) sheets[zoom] = 0;
          // a sheet holds ROWS x 3 entities of four pictures
          for (const rot of ROTS) {
            const key = `z${zoom}`;
            if (!(await js(`!!__skc.sheets['${key}']`))) { sheets[zoom]++; await js(`__skc.newSheet('${key}', ${COLS}, ${ROWS}, ${CW}, ${CH})`); perSheet[zoom] = 0; }
            const label = rot === ROTS[0] ? `${cat} ${name}` : `r${rot}`;
            if (prep !== undefined) await js(`__skc.prep[${prep}](${rot})`);
            const r = await js(`__skc.shoot('${key}', ${perSheet[zoom]}, ${JSON.stringify(label)}, ${x}, ${y}, ${z}, ${zoom}, ${rot}, ${CROP[0]}, ${CROP[1]}, ${bareFn === undefined ? -1 : bareFn}, ${!!fit})`);
            perSheet[zoom]++; total++;
            if (r.magenta) { magentaShots++; fail(`${skin} z${zoom} r${rot} ${cat} ${name}: ${r.magenta} magenta pixels`); }
            // an object entity must change the picture: fewer than 6 changed pixels per zoom step is nothing drawn
            if (r.changed >= 0) { compared++; if (r.changed < 6 * zoom) fail(`${skin} z${zoom} r${rot} ${cat} ${name}: draws nothing (${r.changed} pixels differ from the view without it)`); }
            if (perSheet[zoom] >= COLS * ROWS) await flush(zoom);
          }
        }
      }
      if (sceneId === 'rides') {
        // a storm over the rides: cloud tint and rain
        const m = await js(`__skc.freeze(function () { var R = G.render; G.debug.zoom(1); G.debug.rot(0); G.debug.cam(56, 56, G.map.surfaceZ(56, 56));
          R.ambient.tint = G.skins.resolve('fx', 'tint')({ kind: 'storm' }) || 'rgba(36,46,74,0.33)'; R.ambient.rain = 1; R.main.draw();
          var s = __skc.scan(R.main.canvas); R.ambient.tint = null; R.ambient.rain = 0; return s.magenta; })`);
        total++;
        if (m) fail(`${skin} storm: ${m} magenta pixels`);
      }
    }
    for (const zoom of ZOOMS) await flush(zoom);
    say(`${skin}: ${total} pictures, ${magentaShots} with magenta, ${compared} compared with the view without the entity -> ${path.relative(api.root, OUT)}/skc-${skin}-z*.png`);

    // ---- every piece of every track family, painted on its own
    const tk = await js(`__skc.freeze(function () {
      var T = G.track, TU = T.ui, S = G.skins, R = G.rides, out = { painted: 0, bad: [], empty: [], fams: {} };
      var cv = document.createElement('canvas'), c = cv.getContext('2d');
      // the ride types of each family (a hanging type's rail is a family of its own)
      var fams = [];
      function famRec(f) { var q = fams.filter(function (o) { return o.fam === f; })[0]; if (!q) fams.push(q = { fam: f, types: [] }); return q; }
      R.types().forEach(function (t) {
        if (t.kind !== 'tracked') return;
        var f = TU.familyOf(t).replace(/\\+$/, '');
        famRec(f).types.push(t);
        if (t.hang) famRec(f + 'rail').types.push(t);
      });
      var cellW = 64, cellH = 60, cols = 40, rows = 0, cells = [];
      fams.forEach(function (q) {
        // every piece some type of the family may build, painted for the first such type
        var paint = S.resolve('track.families', q.fam), list = [];
        T.pieces().forEach(function (def) {
          if (!def || def.special === 'station') return;
          for (var i = 0; i < q.types.length; i++) if (!T.allowed(q.types[i], def, 0)) { list.push({ def: def, type: q.types[i] }); return; }
        });
        out.fams[q.fam] = { types: q.types.length, pieces: list.length };
        list.forEach(function (it, pi) {
          var def = it.def, col = it.type.colors || ['#c0392b', '#2c6fbb', '#8a8a8a'];
          for (var n = 0; n < def.tiles.length; n++) for (var vd = 0; vd < 4; vd++) for (var k = 1; k <= 2; k++) {
            cv.width = 320 * k; cv.height = 400 * k;
            c.setTransform(k, 0, 0, k, 160 * k, 260 * k);
            try { paint(c, def, n, vd, 0, col, null, 0, q.fam); } catch (e) { out.bad.push(q.fam + ' ' + def.id + ' tile ' + n + ' vd ' + vd + ': ' + e.message); continue; }
            out.painted++;
            var s = __skc.scan(cv);
            if (s.magenta) out.bad.push(q.fam + ' ' + def.id + ' tile ' + n + ' vd ' + vd + ' k ' + k + ': ' + s.magenta + ' magenta pixels');
            if (!s.ink) out.empty.push(q.fam + ' ' + def.id + ' tile ' + n + ' vd ' + vd + ' k ' + k);
            if (n === 0 && vd === 0 && k === 1) cells.push({ fam: q.fam, row: rows + Math.floor(pi / cols), col: pi % cols, img: (function () { var cc = document.createElement('canvas'); cc.width = cellW; cc.height = cellH; var x = cc.getContext('2d'); x.drawImage(cv, 160 - 80, 260 - 110, 160, 150, 0, 0, cellW, cellH); return cc; })(), id: def.id });
          }
        });
        q.row0 = rows; rows += Math.max(1, Math.ceil(list.length / cols));
      });
      var sh = document.createElement('canvas'); sh.width = 90 + cols * cellW; sh.height = rows * cellH;
      var sc = sh.getContext('2d'); sc.fillStyle = '#dfe7d6'; sc.fillRect(0, 0, sh.width, sh.height);
      sc.font = '11px sans-serif'; sc.fillStyle = '#222';
      fams.forEach(function (q) { sc.fillText(q.fam, 4, q.row0 * cellH + 14); });
      cells.forEach(function (e) { sc.drawImage(e.img, 90 + e.col * cellW, e.row * cellH); sc.strokeStyle = 'rgba(0,0,0,0.08)'; sc.strokeRect(90 + e.col * cellW, e.row * cellH, cellW, cellH); });
      out.sheet = sh.toDataURL('image/png');
      return out;
    })`);
    savePng(`skc-${skin}-track.png`, tk.sheet);
    for (const b of tk.bad) fail(`${skin} track: ${b}`);
    // an empty paint is a gap unless flat paints the same tile empty too
    if (skin === 'flat') flatEmpty = new Set(tk.empty);
    const gaps = tk.empty.filter((e) => !flatEmpty || !flatEmpty.has(e));
    if (gaps.length) fail(`${skin} track: ${gaps.length} paints drew nothing${skin === 'flat' ? '' : ' where flat draws'}: ${gaps.slice(0, 8).join('; ')}${gaps.length > 8 ? ' ...' : ''}`);
    say(`${skin} track: ${Object.keys(tk.fams).length} families (${Object.entries(tk.fams).map(([f, v]) => f + ' ' + v.pieces).join(', ')}), ${tk.painted} paints -> skc-${skin}-track.png`);
  }
  await js(`G.skins.set('flat', { keep: true })`);
  say(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (fails.length) throw new Error('skin-coverage: ' + fails.length + ' failure(s)');
  say('ok  every id resolves and draws in every art skin without placeholder pixels, every icon name in both sets');
};
