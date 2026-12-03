// 47-kartsboard.ui.js -- the standings of a go-kart race under way, added to
// the Races tab of 47-karts.ui.js through rides.ui.extendTab: every kart out on
// the track in race order, with its lap and how far it is behind the leader.
// Read from the trains as they are (G.trains.raceInfo says whether a race is
// on; places count as raceInfo's leader does: laps done, then the distance on
// the lap). Nothing is stored. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, R = G.rides, TR = G.trains, T = G.track, RU = R.ui, UI = G.ui, h = UI.h;
  if (!RU || !RU.extendTab || !TR || !TR.raceInfo) return;

  /** The race under way on ride r: {laps, rows: [{k (kart index), lap, gap (m behind the leader)}]} or null. */
  function standings(r) {
    var q = TR.raceInfo(r);
    if (!q || !q.cur) return null;
    var L = T.rt(r).L, trs = r.tk.trains, rows = [], k;
    for (k = 0; k < trs.length; k++) {
      var tr = trs[k];
      if (tr.st === 'run') rows.push({ k: k, p: tr.lap * L + tr.s, lap: Math.min(q.cur.laps, tr.lap + 1) });
    }
    rows.sort(function (a, b) { return b.p - a.p || a.k - b.k; });
    for (k = 0; k < rows.length; k++) rows[k].gap = Math.round(rows[0].p - rows[k].p);
    return { laps: q.cur.laps, rows: rows };
  }
  RU.extendTab('race', function (ride, body) {
    var id = ride.id, last = null;
    var box = h('div.race-board', { style: { display: 'none', flexDirection: 'column', gap: '2px', fontSize: '12px' } });
    box.appendChild(h('div.w-group-title', { text: G.t('ride.board.title') }));
    var list = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '1px' } });
    box.appendChild(list);
    // (above the tab's closing note)
    body.insertBefore(box, body.lastChild);
    UI.bind(function () {
      var r = R.get(id), s = r ? standings(r) : null;
      var sig = s ? s.laps + ':' + s.rows.map(function (q) { return q.k + '/' + q.lap + '/' + Math.round(q.gap / 5); }).join(',') + G.i18n.lang : '';
      if (sig === last) return;
      last = sig;
      box.style.display = s && s.rows.length ? 'flex' : 'none';
      UI.clear(list);
      if (!s) return;
      s.rows.forEach(function (q, i) {
        var text = G.t('ride.board.row', { pos: i + 1, kart: G.t('ride.board.kart', { n: q.k + 1 }), lap: q.lap, laps: s.laps }) +
          (i ? G.t('ride.board.gap', { m: q.gap }) : G.t('ride.board.leads'));
        var row = h('div', { style: { fontWeight: i ? '500' : '700' }, text: text });
        row.setAttribute('data-kart', String(q.k));
        list.appendChild(row);
      });
    });
  });

  G.i18n.add({
    en: {
      'ride.board.title': 'Standings', 'ride.board.kart': 'kart {n}',
      'ride.board.row': '{pos}. {kart}, lap {lap} of {laps}', 'ride.board.leads': ', in the lead', 'ride.board.gap': ', {m#len} behind',
    },
    zh: {
      'ride.board.title': '当前名次', 'ride.board.kart': '{n} 号车',
      'ride.board.row': '{pos}. {kart}，第 {lap}/{laps} 圈', 'ride.board.leads': '，领先', 'ride.board.gap': '，落后 {m#len}',
    },
  });
})();
