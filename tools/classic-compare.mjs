// Flat and classic art of chosen scenery pieces side by side, a --pw script
// for tools/shot.mjs (an eyeball aid for the classic art, no assertions):
//   CCMP_IDS=landmark.beacon,gear.arch CCMP_OUT=.tmp/shots/ccmp.png \
//     node tools/shot.mjs --pw tools/classic-compare.mjs
// CCMP_IDS: scenery ids, or a prefix ending in '*' (gear.*); default every
// piece the classic skin draws through the flat art. CCMP_ZOOM (default 2)
// is the device scale; each row is one piece: flat in rotations 0 and 1,
// then classic in rotations 0 to 3, on a grass-coloured ground.
export default async (page, api) => {
  const ids = (process.env.CCMP_IDS || '').split(',').filter(Boolean);
  const out = process.env.CCMP_OUT || '.tmp/shots/ccmp.png', k = Number(process.env.CCMP_ZOOM || 2);
  const url = await api.evalJs(`(function () {
    var K = ${k}, S = G.skins, list = ${JSON.stringify(ids)}, all = G.content.list('scenery').map(function (d) { return d.id; });
    S.set('classic');
    var want = list.length ? [] : all.filter(function (id) { return S.source('scenery', id) === 'fallback'; });
    list.forEach(function (w) { if (w.slice(-1) === '*') all.forEach(function (id) { if (id.indexOf(w.slice(0, -1)) === 0) want.push(id); }); else want.push(w); });
    function specOf(d, rot) {
      var art = S.resolve('scenery', d.id), o = { col: d.col, rot: rot, v: 0, st: 0, f: 0, s: 0 }, w, hh, ax, ay;
      if (d.place === 'big') { var half = (d.w + d.d) / 2; ax = half * 32 + 10; ay = art.hz * 8 + half * 16 + 8; w = ax * 2; hh = ay + half * 16 + 10; }
      else if (d.place === 'wall') { ax = 42; ay = art.hz * 8 + 40; w = 84; hh = ay + 26; }
      else { ax = art.r; ay = art.hz * 8 + 8; w = ax * 2; hh = ay + 18; }
      var sp = { w: w, h: hh, ax: ax, ay: ay, draw: function (c) { art.draw(G.iso.pen(c, rot), o, c); } };
      return art.finish ? art.finish(sp) : sp;
    }
    var rows = [];
    want.forEach(function (id) {
      var d = G.content.get('scenery', id); if (!d) return;
      var cells = [];
      [['flat', 0], ['flat', 1], ['classic', 0], ['classic', 1], ['classic', 2], ['classic', 3]].forEach(function (q) {
        S.set(q[0]);
        var sp = specOf(d, d.place === 'wall' ? q[1] + 2 : q[1]);
        cells.push(sp);
      });
      rows.push({ id: id, cells: cells, sources: S.source('scenery', id) });
    });
    // lay out: one row a piece, cell width = widest of the row
    var W = 0, H = 0, pad = 6;
    rows.forEach(function (r) { r.cw = Math.max.apply(null, r.cells.map(function (s) { return Math.ceil(s.w * K); })) + pad; r.ch = Math.max.apply(null, r.cells.map(function (s) { return Math.ceil(s.h * K); })) + pad + 12; W = Math.max(W, r.cw * 6); H += r.ch; });
    var cv = G.gfx.makeCanvas(Math.max(200, W), Math.max(20, H)), c = cv.getContext('2d'), y = 0;
    c.fillStyle = '#6f9a4a'; c.fillRect(0, 0, cv.width, cv.height);
    rows.forEach(function (r) {
      c.fillStyle = '#000'; c.font = '11px monospace'; c.fillText(r.id, 4, y + 11);
      r.cells.forEach(function (sp, n) {
        S.set(n < 2 ? 'flat' : 'classic');
        c.save(); c.translate(n * r.cw + pad / 2 + sp.ax * K, y + 12 + sp.ay * K); c.scale(K, K);
        c.lineJoin = 'round'; c.lineCap = 'round';
        try { sp.draw(c); } catch (e) { c.fillStyle = '#f0f'; c.fillRect(-5, -5, 10, 10); console.error(r.id, e); }
        c.restore();
      });
      y += r.ch;
    });
    S.set('flat');
    return cv.toDataURL('image/png');
  })()`);
  const fs = await import('node:fs');
  fs.mkdirSync(out.replace(/\/[^/]*$/, ''), { recursive: true });
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  console.log('[classic-compare] ' + out);
};
