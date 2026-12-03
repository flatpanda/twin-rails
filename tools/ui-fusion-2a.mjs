// Browser regression of the wave 2A ride and staff UI (a --pw script for
// tools/shot.mjs, found by tools/check.mjs):
//   F2A_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-fusion-2a.mjs
// Screenshots go to F2A_OUT (default .tmp/shots) as f2a-<lang>-<width>-*.png.
//   * the operating tab of topSpin, cinema3d, launchTower and inverterShip
//     offers its modes (type.modeTable, or B's modes) by name, no raw keys,
//     in Chinese under zh
//   * the maintenance tab of a broken crookedHouse and of a looping coaster
//     lists what the ride can break down with, the label on one line, and
//     the brake-risk warning shows on a neglected coaster
//   * an entertainer's costume picker offers all nine costumes by name
//   * a coaster with boosters offers the booster speed on its operating tab
export default async (page, api) => {
  const lang = process.env.F2A_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `f2a-${lang}-${size.width}`;
  const js = (code) => api.evalJs(code);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-fusion-2a: ' + msg); console.log('[ui-fusion-2a] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.F2A_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const CJK = /[㐀-鿿]/;
  // text that looks like an i18n key left untranslated (ride.op.mode.x, staff.costume.3 ...)
  const RAW = /\b[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+\b/;

  await js(`G.i18n.setLang('${lang}', { noPersist: true }); 1`);
  const ids = await js(`(function () {
    G.debug.newSandbox({ seed: 7, noMoney: true });
    G.debug.speed(0); G.weather.setFixed('fair'); G.rides.autoService = false;
    var U = { unlocked: true, free: true }, out = { err: [] }, x = 14;
    ['topSpin', 'cinema3d', 'launchTower', 'inverterShip', 'crookedHouse'].forEach(function (t) {
      var r = G.rides.build({ type: t, x: x, y: 20, dir: 2 }, U);
      if (r.ok) out[t] = r.id; else out.err.push(t + ': ' + r.err);
      x += 6;
    });
    var T = G.track, lay = function (type, pieces) { return { type: type, pieces: pieces, entrance: [0, -1], exit: [1, -1] }; };
    var c = T.placeDesign({ design: lay('loopCoaster', 'stn*3 bst*4 s00 tr3 tr3 s00*8 tr3 tr3'), x: 16, y: 34, dir: 1 }, U);
    if (c.ok) out.booster = c.id; else out.err.push('booster coaster: ' + c.err);
    // a built-in looping coaster with two trains (only a ride of two trains or more can lose its brakes)
    [[20, 48], [24, 44], [40, 40], [30, 30]].some(function (p) { c = T.placeDesign({ design: 'firstLoop', x: p[0], y: p[1], dir: 1 }, U); return c.ok; });
    if (c.ok) { out.coaster = c.id; var two = G.rides.setOption({ id: c.id, key: 'trains', value: 2 }); if (!two.ok) out.err.push('two trains: ' + two.err); }
    else out.err.push('loopCoaster: ' + c.err);
    var st = G.content.list('path').find(function (d) { return d.kind === 'path'; }).id;
    G.paths.place({ x: 46, y: 46, style: st }, { free: true });
    var e = G.staff.hire({ type: 'entertainer', x: 46, y: 46 }, { free: true });
    if (e.ok) out.ent = e.id; else out.err.push('entertainer: ' + e.err);
    return out;
  })()`);
  check(!ids.err.length, 'the rides, a booster coaster and an entertainer stand' + (ids.err.length ? ': ' + ids.err.join('; ') : ''));

  const winText = (sel) => page.locator(sel).innerText();
  const open = async (id, tab) => { await js(`G.ui.closeAllWindows(); G.rides.ui.open(${id}, '${tab}'); 1`); await api.frames(3); return winText('#win-ride_' + id); };

  // ---- the modes of the flat rides with a mode table
  for (const t of ['topSpin', 'cinema3d', 'launchTower', 'inverterShip']) {
    // (the type's modeTable labels, or B's MODES as 'ride.op.mode.<id>' for a type without one)
    const labels = await js(`(function () {
      var r = G.rides.get(${ids[t]}), mt = G.rides.type('${t}').modeTable, spec = G.rides.options(r).mode;
      var vals = mt ? Object.keys(mt) : (spec && spec.values) || [];
      return vals.map(function (m) { return G.t(mt ? mt[m].label : 'ride.op.mode.' + m); });
    })()`);
    await open(ids[t], 'op');
    const options = await js(`Array.prototype.map.call(document.querySelectorAll('#win-ride_${ids[t]} option'), function (o) { return o.textContent; })`);
    check(labels.length >= 2, t + ' has modes: ' + labels.join(' / '));
    check(labels.every((l) => options.indexOf(l) >= 0), t + ': the operating tab offers them all (' + options.join(' / ') + ')');
    check(!options.some((o) => RAW.test(o)), t + ': no raw keys among the options');
    if (lang === 'zh') check(labels.every((l) => CJK.test(l)), t + ': the modes read in Chinese');
    if (t === 'topSpin') await shot('topspin-op');
  }

  // ---- what a ride can break down with: a broken crookedHouse, a looping coaster with its brakes at risk
  const maint = async (id, name) => {
    await open(id, 'maint');
    const m = await js(`(function () {
      var w = document.getElementById('win-ride_' + ${id}), box = w && w.querySelector('.ride-bd-kinds');
      if (!box) return null;
      var lab = box.querySelector('.w-label'), lh = parseFloat(getComputedStyle(lab).lineHeight) || parseFloat(getComputedStyle(lab).fontSize) * 1.3;
      return { label: lab.textContent, h: lab.getBoundingClientRect().height, lh: lh, list: box.textContent.slice(lab.textContent.length), text: w.innerText };
    })()`);
    check(m, name + ': the maintenance tab lists the breakdown kinds');
    check(m.label === (await js(`G.t('ride.bd.kinds')`)), name + ': under its label "' + m.label + '"');
    check(m.h < 1.6 * m.lh, name + ': the label stands on one line (' + Math.round(m.h) + ' px, line ' + Math.round(m.lh) + ' px)');
    check(m.list.length > 1 && !RAW.test(m.list) && (lang === 'en' || CJK.test(m.list)), name + ': ' + m.list);
    return m;
  };
  await js(`(function () { var r = G.rides.get(${ids.crookedHouse}); G.rides.setStatus({ id: r.id, status: 'open' }); G.rides.breakDown(r, 'doorsShut'); return 1; })()`);
  const ch = await maint(ids.crookedHouse, 'crookedHouse');
  const bdText = await js(`G.t('ride.bd.doorsShut')`);
  check(ch.text.indexOf(bdText) >= 0, 'crookedHouse: broken with "' + bdText + '"');
  await shot('crooked-maint');
  await js(`(function () { var r = G.rides.get(${ids.coaster}); r.rel = 30; return 1; })()`);
  const co = await maint(ids.coaster, 'loopCoaster');
  const warn = await js(`(function () { var w = G.rides.statusInfo(G.rides.get(${ids.coaster})).warn; return w ? G.tv(w) : ''; })()`);
  check(warn && co.text.indexOf(warn) >= 0, 'loopCoaster: the brake-risk warning shows: ' + warn);
  await shot('coaster-maint');

  // ---- boosters: the booster speed on the operating tab
  const op = await open(ids.booster, 'op');
  const bs = await js(`G.t('ride.op.boosterSpeed')`);
  check(op.indexOf(bs) >= 0, 'a coaster with boosters offers "' + bs + '"');
  await shot('coaster-op');

  // ---- an entertainer's costumes
  await js(`G.ui.closeAllWindows(); G.staff.ui.open(${ids.ent}); 1`);
  await api.frames(3);
  const cos = await js(`(function () {
    var want = []; for (var c = 0; c < G.staff.COSTUMES; c++) want.push(G.t('staff.costume.' + c));
    var sels = document.querySelectorAll('#win-staff_${ids.ent} select');
    for (var i = 0; i < sels.length; i++) {
      var got = Array.prototype.map.call(sels[i].options, function (o) { return o.textContent; });
      if (got.length === want.length && got.every(function (g, k) { return g === want[k]; })) return got;
    }
    return null;
  })()`);
  check(cos && cos.length === 9, 'the costume picker offers nine costumes: ' + (cos || []).join(' / '));
  check(cos && !cos.some((c) => RAW.test(c)) && (lang === 'en' || cos.every((c) => CJK.test(c))), 'each by name');
  await shot('costumes');

  check((await js('G.errors.count')) === 0, 'no errors');
};
