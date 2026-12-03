// Browser regression of the fusion foundation (a --pw script for
// tools/shot.mjs, found by tools/check.mjs):
//   FUS_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-fusion.mjs
// Screenshots go to FUS_OUT (default .tmp/shots) as fus-<lang>-<width>-*.png.
//   * the title says Twin Rails Park Tycoon / 双轨乐园大亨
//   * G.rides.ui.addTab: an added tab stands in the ride window by its
//     order, `when` limits it to the rides it is for, the kind's own tabs
//     keep their order, and its build gets the ride
//   * the fusion flags pref exists (it has no option row: none is registered)
export default async (page, api) => {
  const lang = process.env.FUS_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `fus-${lang}-${size.width}`;
  const js = (code) => api.evalJs(code);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-fusion: ' + msg); console.log('[ui-fusion] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.FUS_OUT || '.tmp/shots'}/${tag}-${name}.png`);

  await js(`G.i18n.setLang('${lang}', { noPersist: true }); 1`);
  const title = await js(`({ doc: document.title, app: G.t('app.title') })`);
  check(title.app === (lang === 'zh' ? '双轨乐园大亨' : 'Twin Rails Park Tycoon'), 'the game is called ' + title.app);
  check(/Twin Rails Park Tycoon|双轨乐园大亨/.test(title.doc), 'and so is the page: ' + title.doc);

  // ---- a sandbox with a carousel and a burger bar
  const ids = await js(`(function () {
    G.debug.newSandbox({ seed: 7, noMoney: true });
    var U = { unlocked: true };
    var a = G.rides.build({ type: 'carousel', x: 20, y: 20, dir: 0 }, U), b = G.rides.build({ type: 'burgerBar', x: 26, y: 20, dir: 0 }, U);
    return { ride: a.id, shop: b.id, ok: a.ok && b.ok };
  })()`);
  check(ids.ok, 'a carousel and a burger bar stand');
  const tabsOf = (id) => js(`(function () {
    G.ui.closeAllWindows(); G.rides.ui.open(${id});
    var el = document.getElementById('win-' + ('ride:' + ${id}).replace(/[^\\w-]/g, '_'));
    return G.rides.ui.tabsFor(${id}).map(function (t) { return t.id; }).concat(['|', el ? el.querySelectorAll('.win-tab').length : -1]);
  })()`);
  const before = await tabsOf(ids.ride), shopBefore = await tabsOf(ids.shop);
  await js(`(function () {
    G.i18n.add({ en: { 'fus.tab': 'Fusion check' }, zh: { 'fus.tab': '融合检查' } });
    G.rides.ui.addTab({ id: 'fusCheck', icon: 'gear', title: 'fus.tab', order: 15,
      when: function (ride, type) { return type.kind === 'flat'; },
      build: function (ride, body) { var d = document.createElement('div'); d.className = 'fus-probe'; d.textContent = 'ride ' + ride.id; body.appendChild(d); } });
    return 1;
  })()`);
  const after = await tabsOf(ids.ride), shopAfter = await tabsOf(ids.shop);
  const own = before.slice(0, before.indexOf('|'));
  check(own.length >= 3, 'the carousel window has its own tabs: ' + own.join(', '));
  check(JSON.stringify(after.slice(0, after.indexOf('|'))) === JSON.stringify([own[0], 'fusCheck'].concat(own.slice(1))),
    'order 15 puts the added tab second, the others keep their order: ' + after.join(' '));
  check(after[after.length - 1] === before[before.length - 1] + 1, 'and the window shows one more tab button');
  check(JSON.stringify(shopAfter) === JSON.stringify(shopBefore), '`when` keeps it out of the shop window');
  const probe = await js(`(function () {
    var w = G.ui.getWindow('ride:' + ${ids.ride}); G.ui.closeAllWindows(); w = G.rides.ui.open(${ids.ride}); w.setTab('fusCheck');
    var p = document.querySelector('.fus-probe'); return p ? p.textContent : null;
  })()`);
  check(probe === 'ride ' + ids.ride, 'its build gets the ride: ' + probe);
  await api.frames(6);
  await shot('tab');
  await js(`G.rides.ui.removeTab('fusCheck'); G.ui.closeAllWindows(); 1`);
  check(JSON.stringify(await tabsOf(ids.ride)) === JSON.stringify(before), 'removed again, the window is as before');

  // ---- the fusion flags: a preference with no row in the options
  const flags = await js(`({ names: G.prefs.names().indexOf('dev.fusionFlags') >= 0, on: G.fusion.on('grass'), html: (function () { G.ui.closeAllWindows(); return 1; })() })`);
  check(flags.names && flags.on === true, 'dev.fusionFlags is a preference, grass on (since the stage-3 BALANCE step)');
  await js(`G.ui.closeAllWindows(); 1`);
};
