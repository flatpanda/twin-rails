// 47-karts.ui.js -- the Races tab of a go-kart track's window (a type with
// race: true; the races themselves are in 47-trains.js, G.trains.raceInfo):
// how the karts run, the race under way, the last race's winner, its
// overtakes and best lap, and the stats of all races.
(function () {
  'use strict';
  var G = globalThis.G, R = G.rides, TR = G.trains, RU = R.ui, W = G.w;
  if (!RU || !RU.addTab || !TR || !TR.raceInfo) return;

  function secs(n) { return G.t('ride.race.s', { n: G.fmt.num(n, 1) }); }
  function kart(k) { return G.t('ride.race.kart', { n: k + 1 }); }

  RU.addTab({
    id: 'race', icon: 'trophy', title: 'ride.tab.race', order: 25,
    when: function (ride, type) { return !!(type && type.race && ride.tk); },
    build: function (ride, body) {
      var id = ride.id;
      function live(fn) {
        return RU.live(id, function (r) { var q = TR.raceInfo(r); return q ? fn(q, r) : '-'; });
      }
      body.appendChild(W.kv('ride.race.mode', live(function (q) { return G.t('ride.op.mode.' + q.mode); })));
      body.appendChild(W.kv('ride.race.now', live(function (q, r) {
        if (q.cur) return G.t('ride.race.on', { lap: q.cur.lap, laps: q.cur.laps, kart: kart(q.cur.leader), n: q.cur.ov });
        if (q.mode === 'continuous') return G.t('ride.race.free');
        return r.status === 'closed' ? G.t('ride.race.closed') : G.t('ride.race.grid');
      })));
      body.appendChild(W.kv('ride.race.last', live(function (q) {
        return q.last ? G.t('ride.race.won', { kart: kart(q.last.winner), t: secs(q.last.t) }) : G.t('ride.race.none');
      })));
      body.appendChild(W.kv('ride.race.lastOv', live(function (q) {
        return q.last ? G.t('ride.race.ovBest', { n: q.last.ov, t: q.last.bestLap ? secs(q.last.bestLap) : '-' }) : '-';
      })));
      body.appendChild(W.kv('ride.race.count', live(function (q) { return String(q.finished); })));
      body.appendChild(W.kv('ride.race.overtakes', live(function (q) { return String(q.overtakes); })));
      body.appendChild(W.kv('ride.race.best', live(function (q) { return q.bestLap ? secs(q.bestLap) : '-'; })));
      body.appendChild(W.kv('ride.race.gridSize', live(function (q) { return G.t('ride.race.gridN', { n: q.grid }); })));
      body.appendChild(RU.note('ride.race.hint'));
    },
  });

  G.i18n.add({
    en: {
      'ride.tab.race': 'Races', 'ride.race.mode': 'Karts run', 'ride.race.now': 'Now', 'ride.race.last': 'Last race',
      'ride.race.lastOv': 'Overtakes, best lap', 'ride.race.count': 'Races finished', 'ride.race.overtakes': 'Overtakes in all',
      'ride.race.best': 'Best lap', 'ride.race.gridSize': 'Start grid',
      'ride.race.s': '{n} s', 'ride.race.kart': 'kart {n}',
      'ride.race.on': 'lap {lap} of {laps}, {kart} leads, {n} {n:overtake|overtakes}',
      'ride.race.free': 'free laps, each kart leaves when it is ready', 'ride.race.grid': 'lining up on the grid',
      'ride.race.closed': 'closed', 'ride.race.won': '{kart} won in {t}', 'ride.race.none': 'no race run yet',
      'ride.race.ovBest': '{n}, {t}', 'ride.race.gridN': '{n} karts, two abreast',
      'ride.race.hint': 'In a race all karts start together from the grid; the first one over the line after its laps wins, and faster karts overtake in the other lane. Choose races or free laps in the Operation tab while the ride is closed. A longer platform holds a bigger field.',
    },
    zh: {
      'ride.tab.race': '比赛', 'ride.race.mode': '运行方式', 'ride.race.now': '现在', 'ride.race.last': '上一场',
      'ride.race.lastOv': '超车次数、最快圈', 'ride.race.count': '已完成比赛', 'ride.race.overtakes': '累计超车',
      'ride.race.best': '最快圈', 'ride.race.gridSize': '发车格',
      'ride.race.s': '{n} 秒', 'ride.race.kart': '{n} 号车',
      'ride.race.on': '第 {lap}/{laps} 圈，{kart}领先，超车 {n} 次',
      'ride.race.free': '自由跑圈，每辆车准备好就出发', 'ride.race.grid': '正在发车格就位',
      'ride.race.closed': '已关闭', 'ride.race.won': '{kart}以 {t} 获胜', 'ride.race.none': '还没有比赛',
      'ride.race.ovBest': '{n} 次，{t}', 'ride.race.gridN': '{n} 辆，两两并排',
      'ride.race.hint': '比赛时所有卡丁车从发车格同时出发，跑完圈数后第一个冲过终点线的获胜，速度快的车会从另一条车道超车。关闭设施后可在“运营”页选择比赛或自由跑圈。站台越长，能容纳的参赛车越多。',
    },
  });
})();
