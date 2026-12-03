// The classic scenery of src/76-classic-scenery.ui.js in the browser (track
// K-CL-SCENERY), a --pw script for tools/shot.mjs:
//   node tools/shot.mjs --strict --size 1280x720 --pw tools/ui-classic-scenery.mjs
// Checks, with the classic art skin on (G.skins.set('classic')): every
// native classic piece draws something inside the box it declares (every
// rotation, variant, garden state, frame and wall slope), every scenery id
// resolves without the placeholder, a garden of every piece in the world
// draws without the missing-art colour in four rotations and three zooms,
// the park fence and the ownership overlay switch with the skin and come
// back exactly on flat.
// Screenshots (UCS_OUT sets the folder, default .tmp/shots):
//   ucs-sheet-<group>.png     contact sheets: flat (left) and classic (right) per piece
//   ucs-park-z<zoom>-r<rot>.png   the garden in the world, classic
//   ucs-park-flat-z2-r0.png   the same garden, flat (for comparison)
//   ucs-fence-z<zoom>.png     the park fence and ownership overlay, classic
export default async function (page, api) {
  const js = (code) => api.evalJs(code);
  const out = process.env.UCS_OUT || '.tmp/shots';
  const shot = (name) => api.shot(`${out}/ucs-${name}.png`);
  const fails = [];
  const check = (ok, msg) => { console.log((ok ? 'ok    ' : 'FAIL  ') + msg); if (!ok) fails.push(msg); };
  const magenta = () => js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] > 190 && d[i + 1] < 90 && d[i + 2] > 190) n++; return n; })()`);

  await js(`G.debug.play(); G.newGame({ seed: 4, mapSize: 64, sandbox: true, generator: G.mapgen.flat, scenario: { cash: 5e7 } }); G.debug.speed(0); G.ui.closeAllWindows(); G.skins.set('classic'); 1`);
  check((await js(`G.skins.id()`)) === 'classic', 'the classic skin is active');

  // ---------------------------------------------- native pieces inside their boxes
  const art = await js(`(function () {
    var CS = G.classic.skin.scenery, ids = Object.keys(CS), bad = [], n = 0, M = 60, miss = [];
    G.scenery.list().forEach(function (d) { var s = G.skins.source('scenery', d.id); if (s !== 'native' && s !== 'fallback') miss.push(d.id); });
    ids.forEach(function (id) {
      var d = G.content.get('scenery', id), a = CS[id];
      if (!d) { bad.push(id + ': no such piece'); return; }
      if (G.skins.resolve('scenery', id) !== a) bad.push(id + ': not resolved natively');
      var slopes = d.place === 'wall' ? [-1, 0, 1] : [0], frames = d.anim ? 4 : 1, states = d.garden || d.water === true ? 3 : 1;
      for (var rot = 0; rot < (a.sym ? 1 : 4); rot++) for (var v = 0; v < (a.vars || 1); v++) for (var si = 0; si < slopes.length; si++) for (var f = 0; f < frames; f++) for (var st = 0; st < states; st++) {
        var sp = G.scenery.ui.spec(d, d.col, rot, v, st, f, slopes[si]);
        var cv = document.createElement('canvas'); cv.width = Math.ceil(sp.w) + 2 * M; cv.height = Math.ceil(sp.h) + 2 * M;
        var c = cv.getContext('2d'); c.translate(sp.ax + M, sp.ay + M); c.lineJoin = c.lineCap = 'round';
        sp.draw(c);
        var px = c.getImageData(0, 0, cv.width, cv.height).data, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
        for (var y = 0; y < cv.height; y++) for (var x = 0; x < cv.width; x++) if (px[(y * cv.width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        n++;
        if (x1 < 0) bad.push(id + ' rot ' + rot + ': draws nothing');
        else { var o = Math.max(M - x0, x1 + 1 - (M + sp.w), M - y0, y1 + 1 - (M + sp.h)); if (o > 0.5) bad.push(id + ' rot ' + rot + ' v ' + v + ' s ' + slopes[si] + ' f ' + f + ' st ' + st + ': outside its box by ' + Math.round(o)); }
      }
    });
    return { ids: ids.length, n: n, bad: bad, miss: miss };
  })()`);
  check(art.miss.length === 0, 'every scenery id resolves in classic ' + JSON.stringify(art.miss));
  check(art.ids >= 60 && art.n >= 300 && art.bad.length === 0, art.ids + ' native pieces, ' + art.n + ' sprites inside their boxes ' + JSON.stringify(art.bad.slice(0, 12)));

  // ---------------------------------------------- contact sheets: flat | classic
  const ids = await js(`Object.keys(G.classic.skin.scenery)`);
  const groups = { trees: [], gardens: [], objects: [], walls: [] };
  for (const id of ids) {
    const k = await js(`(function () { var d = G.content.get('scenery', '${id}'), a = G.classic.skin.scenery['${id}']; return a.classic.kind === 'wall' ? 'walls' : a.classic.kind === 'tree' ? 'trees' : d.garden || /^bed\\./.test(d.id) || d.id === 'urn' ? 'gardens' : 'objects'; })()`);
    groups[k].push(id);
  }
  for (const [group, list] of Object.entries(groups)) {
    for (let page0 = 0; page0 * 12 < list.length; page0++) {
      const part = list.slice(page0 * 12, page0 * 12 + 12);
      await js(`(function () {
        var ids = ${JSON.stringify(part)}, CW = 106, CH = 116, per = 2, cols = 8;
        var old = document.getElementById('ucs-sheet'); if (old) old.remove();
        var cv = document.createElement('canvas'); cv.id = 'ucs-sheet';
        cv.width = window.innerWidth; cv.height = window.innerHeight;
        cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;image-rendering:pixelated';
        document.body.appendChild(cv);
        var c = cv.getContext('2d'); c.fillStyle = '#8fbf5a'; c.fillRect(0, 0, cv.width, cv.height);
        c.imageSmoothingEnabled = false;
        ids.forEach(function (id, i) {
          var d = G.content.get('scenery', id), col = (i % per) * cols, row = Math.floor(i / per), y0 = row * CH;
          ['flat', 'classic'].forEach(function (skin, si) {
            G.skins.set(skin, { keep: true });
            for (var rot = 0; rot < 4; rot++) {
              var x = (col + si * 4 + rot) * CW * 0.75 + (i % per) * 20, s = d.place === 'wall' ? [0, 1, 0, -1][rot] : 0;
              var sp = G.scenery.ui.spec(d, d.col, d.place === 'wall' ? rot : rot, rot % 3, 0, rot, s);
              var sc = Math.min(2, (CH - 18) / sp.h, (CW * 0.75 - 2) / sp.w); sc = sc >= 2 ? 2 : sc >= 1 ? 1 : sc;
              // rasterise like the game: into a canvas at the scale, then blit
              var t = document.createElement('canvas'); t.width = Math.ceil(sp.w * sc); t.height = Math.ceil(sp.h * sc);
              var tc = t.getContext('2d'); tc.setTransform(sc, 0, 0, sc, sp.ax * sc, sp.ay * sc); tc.lineJoin = tc.lineCap = 'round'; sp.draw(tc);
              c.fillStyle = si ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'; c.fillRect(x, y0, CW * 0.75, CH);
              c.drawImage(t, Math.round(x + CW * 0.375 - sp.ax * sc), Math.round(y0 + CH - 6 - (sp.h - sp.ay) * sc - sp.ay * sc));
            }
          });
          c.fillStyle = '#10200c'; c.font = '11px sans-serif';
          c.fillText(id, col * CW * 0.75 + (i % per) * 20 + 4, y0 + 12);
        });
        G.skins.set('classic', { keep: true });
        return 1;
      })()`);
      await api.frames(2);
      await shot(`sheet-${group}${page0 ? '-' + (page0 + 1) : ''}`);
    }
  }
  await js(`(function () { var s = document.getElementById('ucs-sheet'); if (s) s.remove(); return 1; })()`);

  // ---------------------------------------------- a garden of every native piece
  const placed = await js(`(function () {
    // (big pieces take their footprint and a tile between; a water piece gets a pond tile first)
    var SC = G.scenery, M = G.map, W = M.W || M.w, ids = ${JSON.stringify(ids)}, x0 = 4, y0 = 4, x = x0, y = y0, rowH = 1, bad = [], free = { free: true, ignoreOwnership: true };
    ids.forEach(function (id) {
      var d = G.content.get('scenery', id), w = d.place === 'big' ? d.w : 1, dd = d.place === 'big' ? d.d : 1;
      if (x + w > x0 + 40) { x = x0; y += rowH + 1; rowH = 1; }
      rowH = Math.max(rowH, dd);
      if (d.water) M.water[y * W + x] = M.surfaceZ(x + 0.5, y + 0.5) + 2;
      var a = { id: id, x: x, y: y, dir: 0 };
      if (d.place === 'quad') a.q = 0;
      if (d.place === 'wall') a.e = 2;
      var r = SC.place(a, free);
      if (!r.ok) bad.push(id + ': ' + r.err);
      if (d.place === 'quad') SC.place({ id: id, x: x, y: y, q: 2, dir: 1 }, free);
      if (d.place === 'wall') SC.place({ id: id, x: x, y: y, e: 1 }, free);
      x += w + 1;
    });
    return { bad: bad, cx: x0 + 20, cy: (y0 + y) / 2 };
  })()`);
  check(placed.bad.length === 0, 'every native piece placed in the garden ' + JSON.stringify(placed.bad));
  for (const z of [0.5, 1, 2]) {
    for (let rot = 0; rot < 4; rot++) {
      if (z !== 1 && rot > 0) continue;
      await js(`G.debug.zoom(${z}); G.debug.rot(${rot}); G.debug.cam(${placed.cx}, ${placed.cy}); G.render.main.draw(); 1`);
      await api.frames(6);
      check((await magenta()) === 0, 'garden zoom ' + z + ' rotation ' + rot + ': no missing art');
      await shot(`park-z${z}-r${rot}`);
    }
  }
  await js(`G.skins.set('flat', { keep: true }); G.debug.zoom(2); G.debug.rot(0); G.debug.cam(${placed.cx}, ${placed.cy}); 1`);
  await api.frames(6);
  await shot('park-flat-z2-r0');

  // ---------------------------------------------- park fence and ownership
  const own0 = await js(`JSON.stringify(G.render.OWN_FILL)`);
  await js(`(function () {
    G.newGame({ seed: 11, mapSize: 64, sandbox: false }); G.debug.speed(0); G.ui.closeAllWindows();
    G.render.setOption('ownership', true); return 1; })()`);
  await js(`G.skins.set('classic', { keep: true }); 1`);
  check((await js(`G.skins.source('terrain.fence', 'sprite')`)) === 'native', 'the park fence is native classic art');
  check((await js(`JSON.stringify(G.render.OWN_FILL)`)) !== own0, 'the ownership colours follow the classic skin');
  const gate = await js(`(function () { var g = G.park && G.park.entrance ? G.park.entrance() : null; if (g && g.x !== undefined) return [g.x, g.y];
    var M = G.map; for (var y = 0; y < M.H; y++) for (var x = 0; x < M.W; x++) if (G.render.fenceAt(x, y)) return [x, y]; return [M.W / 2, M.H / 2]; })()`);
  for (const z of [1, 2]) {
    await js(`G.debug.zoom(${z}); G.debug.rot(0); G.debug.cam(${gate[0]}, ${gate[1]}); 1`);
    await api.frames(6);
    check((await magenta()) === 0, 'fence zoom ' + z + ': no missing art');
    await shot(`fence-z${z}`);
  }
  await js(`G.skins.set('flat', { keep: true }); 1`);
  check((await js(`JSON.stringify(G.render.OWN_FILL)`)) === own0, 'flat gets its ownership colours back exactly');
  await js(`G.render.setOption('ownership', false); 1`);
  check((await js(`G.errors ? G.errors.count : 0`)) === 0, 'no errors reported');
  if (fails.length) throw new Error(fails.length + ' check(s) failed');
}
