// The scenery of src/37-scenery-more.js in the browser (track P-SCENERY), a
// --pw script for tools/shot.mjs:
//   node tools/shot.mjs --strict --pw tools/ui-scenery-more.mjs
//   USM_LANG=zh node tools/shot.mjs --strict --pw tools/ui-scenery-more.mjs
// Checks: every new piece has its own art (not the placeholder), every sprite
// (rotation, variant, slope, frame) stays inside the box it declares, the
// scenery window shows the new trees and walls and a button and a grid per
// new set with drawn thumbnails, and a garden of all of them on a flat map
// draws without the missing-art colour in four rotations and three zooms.
// Screenshots (USM_OUT sets the folder, default .tmp/shots):
//   usm-sheet-<group>.png   contact sheets: each piece in four rotations
//   usm-win-<tab>.png       the scenery window
//   usm-park-z<zoom>-r<rot>.png   the garden in the world
export default async function (page, api) {
  const js = (code) => api.evalJs(code);
  const out = process.env.USM_OUT || '.tmp/shots';
  const lang = process.env.USM_LANG === 'zh' ? 'zh' : 'en';
  const shot = (name) => api.shot(`${out}/usm-${lang === 'zh' ? 'zh-' : ''}${name}.png`);
  const fails = [];
  const check = (ok, msg) => { console.log((ok ? 'ok    ' : 'FAIL  ') + msg); if (!ok) fails.push(msg); };
  const magenta = () => js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] > 190 && d[i + 1] < 90 && d[i + 2] > 190) n++; return n; })()`);
  await js(`G.i18n.setLang('${lang}', { noPersist: true }); true`);

  const GROUPS = {
    trees: ['tree.beech', 'tree.poplar', 'tree.spruce', 'tree.eucalyptus', 'tree.dead', 'grass.tall'],
    walls: ['fence.chain', 'fence.lattice', 'wall.glass', 'wall.balustrade', 'pirate.palisade', 'spooky.fence'],
    pirate: ['pirate.barrels', 'pirate.cannon', 'pirate.chest', 'pirate.flag', 'pirate.lookout'],
    spooky: ['spooky.grave', 'spooky.pumpkins', 'spooky.lamp', 'spooky.gate', 'spooky.crypt'],
    jungle: ['jungle.totem', 'jungle.idol', 'jungle.torch', 'jungle.ruin', 'jungle.gate', 'jungle.temple'],
  };
  const ALL = [].concat(...Object.values(GROUPS));
  await js(`G.debug.play(); G.newGame({ seed: 4, mapSize: 40, sandbox: true, generator: G.mapgen.flat, scenario: { cash: 5e7 } }); G.debug.speed(0); G.ui.closeAllWindows(); 1`);

  // ---------------------------------------------- own art, sprites inside their boxes
  const art = await js(`(function () {
    var SC = G.scenery, ids = ${JSON.stringify(ALL)}, bad = [], none = [], n = 0, M = 60;
    ids.forEach(function (id) {
      var d = G.content.get('scenery', id), a = SC.ui.art[id];
      if (!d || !a) { none.push(id); return; }
      var slopes = d.place === 'wall' ? [-1, 0, 1] : [0], frames = d.anim || 1;
      for (var rot = 0; rot < (a.sym ? 1 : 4); rot++) for (var v = 0; v < (a.vars || 1); v++) for (var si = 0; si < slopes.length; si++) for (var f = 0; f < frames; f++) {
        var sp = SC.ui.spec(d, d.col, rot, v, 0, f, slopes[si]);
        var cv = document.createElement('canvas'); cv.width = Math.ceil(sp.w) + 2 * M; cv.height = Math.ceil(sp.h) + 2 * M;
        var c = cv.getContext('2d'); c.translate(sp.ax + M, sp.ay + M); c.lineJoin = c.lineCap = 'round';
        sp.draw(c);
        var px = c.getImageData(0, 0, cv.width, cv.height).data, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
        for (var y = 0; y < cv.height; y++) for (var x = 0; x < cv.width; x++) if (px[(y * cv.width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        n++;
        if (x1 < 0) bad.push(id + ' rot ' + rot + ': draws nothing');
        else if (Math.max(M - x0, x1 + 1 - (M + sp.w), M - y0, y1 + 1 - (M + sp.h)) > 0.5) bad.push(id + ' rot ' + rot + ' v ' + v + ' s ' + slopes[si] + ' f ' + f + ': outside its box by ' + Math.round(Math.max(M - x0, x1 + 1 - (M + sp.w), M - y0, y1 + 1 - (M + sp.h))));
      }
    });
    return { n: n, bad: bad, none: none };
  })()`);
  check(art.none.length === 0, 'every new piece has its own art ' + JSON.stringify(art.none));
  check(art.n >= 100 && art.bad.length === 0, art.n + ' sprites stay inside their boxes ' + JSON.stringify(art.bad));

  // ---------------------------------------------- contact sheets
  for (const [group, ids] of Object.entries(GROUPS)) {
    const res = await js(`(function () {
      var SC = G.scenery, ids = ${JSON.stringify(ids)}, CW = 170, CH = 230, per = 2;
      var old = document.getElementById('usm-sheet'); if (old) old.remove();
      var cv = document.createElement('canvas'); cv.id = 'usm-sheet';
      cv.width = Math.min(window.innerWidth, CW * 4 * per); cv.height = window.innerHeight;
      cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#cfe3b4';
      document.body.appendChild(cv);
      var c = cv.getContext('2d'); c.fillStyle = '#cfe3b4'; c.fillRect(0, 0, cv.width, cv.height);
      var bigH = 0;
      ids.forEach(function (id, i) {
        var d = G.content.get('scenery', id), col = (i % per) * 4, row = Math.floor(i / per), y0 = row * CH + bigH;
        for (var rot = 0; rot < 4; rot++) {
          var sp = SC.ui.spec(d, d.col, rot, 0, 0, 0, 0), x = (col + rot) * CW, sc = Math.min(2, (CH - 26) / sp.h, (CW - 6) / sp.w);
          c.save(); c.fillStyle = rot % 2 ? '#c4dba6' : '#cfe3b4'; c.fillRect(x, y0, CW, CH);
          // the tile it stands on
          c.translate(x + CW / 2, y0 + CH - 10 - sc * (sp.h - sp.ay)); c.scale(sc, sc);
          var w = d.place === 'big' ? d.w : 1, hgt = d.place === 'big' ? d.d : 1;
          var gp = G.iso.pen(c, rot);
          if (d.place === 'quad') gp.poly([-0.25, -0.25, 0, 0.25, -0.25, 0, 0.25, 0.25, 0, -0.25, 0.25, 0], 'rgba(90,140,60,0.35)');
          else gp.poly([-w / 2, -hgt / 2, 0, w / 2, -hgt / 2, 0, w / 2, hgt / 2, 0, -w / 2, hgt / 2, 0], 'rgba(90,140,60,0.35)');
          c.lineJoin = c.lineCap = 'round';
          sp.draw(c);
          c.restore();
        }
        c.fillStyle = '#20302a'; c.font = '12px sans-serif';
        c.fillText(G.t(d.nameKey) + '  (' + id + ')', col * CW + 6, y0 + 14);
      });
      return { w: cv.width, h: cv.height };
    })()`);
    await api.frames(2);
    await shot('sheet-' + group);
  }
  await js(`(function () { var s = document.getElementById('usm-sheet'); if (s) s.remove(); return 1; })()`);

  // ---------------------------------------------- the scenery window
  await js(`G.state.research.allUnlocked = true; G.events.emit('researchDone', null); G.scenery.ui.open(); 1`);
  await api.frames(3);
  for (const tab of ['tree', 'wall']) {
    await js(`(function () { var w = G.ui.getWindow('scenery'); if (w && w.setTab) w.setTab('${tab}'); return 1; })()`);
    await api.frames(3);
    await shot('win-' + tab);
  }
  await js(`G.ui.getWindow('scenery').setTab('theme'); 1`);
  await api.frames(3);
  for (const set of ['pirate', 'spooky', 'jungle']) {
    const btn = page.locator(`#win-scenery [data-set="${set}"]`);
    check((await btn.count()) === 1, 'the set bar has a button for ' + set);
    if (await btn.count()) { await btn.click(); await api.frames(4); }
    const thumbs = await js(`(function () {
      var title = document.querySelector('#win-scenery .w-group-title'), n = 0, drawn = 0;
      document.querySelectorAll('#win-scenery canvas').forEach(function (cv) {
        if (!cv.offsetParent || cv.width < 20) return;
        n++;
        var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, any = false;
        for (var i = 3; i < d.length; i += 16) if (d[i] > 40) { any = true; break; }
        if (any) drawn++;
      });
      return { title: title ? title.innerText : '', n: n, drawn: drawn };
    })()`);
    check(thumbs.title.toLowerCase() === (await js(`G.t('scenery.set.${set}')`)).toLowerCase() && thumbs.n >= 6 && thumbs.drawn === thumbs.n, set + ': the window shows the set with drawn thumbnails ' + JSON.stringify(thumbs));
    await shot('win-' + set);
  }
  await js(`G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel(); 1`);

  // ---------------------------------------------- a garden of all of them in the world
  const placed = await js(`(function () {
    var SC = G.scenery, m = G.map, ids = ${JSON.stringify(ALL)}, x0 = 8, y0 = 8, x = x0, y = y0, bad = [], free = { free: true, ignoreOwnership: true };
    ids.forEach(function (id) {
      var d = G.content.get('scenery', id), w = d.place === 'big' ? d.w : 1;
      if (x + w > x0 + 16) { x = x0; y += 3; }
      var a = { id: id, x: x, y: y, dir: 0 };
      if (d.place === 'quad') a.q = 0;
      if (d.place === 'wall') a.e = 2;
      var r = SC.place(a, free);
      if (!r.ok) bad.push(id + ': ' + r.err);
      var b = { id: id, x: a.x, y: a.y, dir: 1 }, r2 = null;
      if (d.place === 'quad') { b.q = 2; r2 = SC.place(b, free); }
      if (d.place === 'wall') { b.e = 1; r2 = SC.place(b, free); }
      if (r2 && !r2.ok) bad.push(id + ' (second): ' + r2.err);
      x += w + 1;
    });
    // a footpath through the gates of the sets
    var gy = y + 3, gates = ['spooky.gate', 'jungle.gate'];
    for (var k = 0; k < 6; k++) G.paths.place({ x: x0 + k, y: gy, style: 'paving' }, free);
    G.paths.place({ x: x0 + 1, y: gy + 1, style: 'paving' }, free); G.paths.place({ x: x0 + 4, y: gy + 1, style: 'paving' }, free);
    gates.forEach(function (id, i) { var r = SC.place({ id: id, x: x0 + 1 + i * 3, y: gy, e: 2 }, free); if (!r.ok) bad.push(id + ' over the path: ' + r.err); });
    return { bad: bad, cx: x0 + 8, cy: (y0 + gy) / 2 };
  })()`);
  check(placed.bad.length === 0, 'every piece placed in the garden ' + JSON.stringify(placed.bad));
  for (const z of [0.5, 1, 2]) {
    for (let rot = 0; rot < 4; rot++) {
      if (z !== 1 && rot > 0 && z !== 2) continue;
      await js(`G.debug.zoom(${z}); G.debug.rot(${rot}); G.debug.cam(${placed.cx}, ${placed.cy}); G.render.main.draw(); 1`);
      await api.frames(4);
      check((await magenta()) === 0, 'zoom ' + z + ' rotation ' + rot + ': no missing art');
      await shot(`park-z${z}-r${rot}`);
    }
  }
  check((await js(`G.errors ? G.errors.count : 0`)) === 0, 'no errors reported');
  if (fails.length) throw new Error(fails.length + ' check(s) failed');
}
