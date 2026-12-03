// The classic shell skin (K-CL-SHELL, docs/fusion/PLAN.md 4.2-4.4), a --pw
// script for tools/shot.mjs, found by tools/check.mjs:
//   UCS_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-classic-shell.mjs
// Screenshots go to UCS_OUT (default .tmp/shots) as ucs-<lang>-<width>-*.png:
// -modern (the same scene before the switch), -game (a park with the
// finance graph, a ride, the guest list and the terrain window open),
// -title (the title screen), -modal (a confirm box) and -icons (every
// stroke24 name drawn from the classic set beside its stroke24 icon).
// Checked, switched at runtime with G.shellSkin.set('classic'):
//   * html[data-skin], the HUD class and the colour icon set follow
//   * every icon name any module asks for draws from the classic set
//     (natively or through its alias), none as the placeholder
//   * A's window chrome: an 18 px title bar painted in the window's colour
//     (a ride window in A's ride red, a kind without an accent in the
//     colour this skin gives it), square corners, the small close box,
//     Verdana at 11 px (12 px in Chinese)
//   * the toolbar is one row of groups (on a wide page) and the status
//     strip spans the page at its bottom edge; the safe areas follow both
//   * the finance chart is drawn on A's dark plot
//   * every open window lies inside the page, below the toolbar and above
//     the status strip
//   * the title shows A's logo and the buttons in one bar
//   * the click sound is the skin's own
//   * back on modern, nothing of the classic skin is left (attribute, HUD
//     class, icon set, stylesheet text)
//   * no errors on the page
export default async (page, api) => {
  const lang = process.env.UCS_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `ucs-${lang}-${size.width}`;
  const OUT = process.env.UCS_OUT || '.tmp/shots';
  const js = (code) => api.evalJs(code);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-classic-shell: ' + msg); console.log('[ui-classic-shell] ok  ' + msg); };
  const shot = (name) => api.shot(`${OUT}/${tag}-${name}.png`);
  const settle = (ms) => js(`new Promise(function (done) {
    var t0 = performance.now(), n = 0;
    (function step() { if (++n >= 18 && performance.now() - t0 >= ${ms || 300}) done(1); else requestAnimationFrame(step); })();
  })`);

  // ---- a running park with windows open
  const scene = `(function () {
    G.ui.closeAllWindows();
    G.economy.openWindow('graphs');
    var r = G.rides.list().filter(function (x) { return G.rides.typeOf(x).kind !== 'tracked'; })[0] || G.rides.list()[0];
    if (r) G.rides.ui.open(r.id);
    var b = G.ui.toolbar.list().filter(function (x) { return x.id === 'guests'; })[0];
    if (b) b.onClick(G.ui.toolbar.el('guests'));
    var tb = G.ui.toolbar.list().filter(function (x) { return x.id === 'terrain.land'; })[0];
    if (tb) tb.onClick(G.ui.toolbar.el('terrain.land'));
    G.ui.refresh();
    return { ride: r ? r.id : null, wins: Object.keys(G.ui.windows) };
  })()`;
  await js(`(function () {
    G.debug.play();
    try { localStorage.removeItem('skyrail.prefs'); G.prefs.load(); } catch (e) {}
    G.scenarios.start('marigold', { seed: 7, quiet: true });
    G.debug.lang('${lang}');
    G.sim.step(G.C.TICKS_PER_DAY * G.C.DAYS_PER_MONTH * 2 + 5);
    G.debug.speed(0);
    G.weather.setFixed('fair');
    return 1;
  })()`);
  const opened = await js(scene);
  await settle();
  check(await js(`G.shellSkin.id() === 'modern'`), 'the game starts on the modern shell skin');
  await shot('modern');

  check(await js(`G.shellSkin.list().indexOf('classic') >= 0 && !!G.shellSkin.get('classic').css`), 'the classic shell skin is registered');
  await js(`G.shellSkin.set('classic')`);
  await js(scene);
  await settle(500);
  const s = await js(`(function () {
    var root = document.documentElement, out = {};
    out.attr = root.getAttribute('data-skin');
    out.accentMode = root.getAttribute('data-win-accent');
    out.hud = document.getElementById('hud').className;
    out.set = G.icons.active();
    // every name modules ask for, drawn from the classic set
    out.names = G.icons.names().length;
    out.notClassic = G.icons.names().filter(function (n) { var l = G.icons.lookup(n); return !l || l.set !== 'color20'; });
    var vw = innerWidth, vh = innerHeight;
    var fin = document.getElementById('win-finance'), head = fin.querySelector('.win-head');
    var hs = getComputedStyle(head), ws = getComputedStyle(fin), cs = getComputedStyle(fin.querySelector('.win-close'));
    out.headH = hs.height; out.headBg = hs.backgroundImage; out.radius = ws.borderTopLeftRadius;
    out.close = cs.width + ' x ' + cs.height;
    out.font = getComputedStyle(document.body).fontSize; out.family = getComputedStyle(document.body).fontFamily;
    var rw = document.querySelector('.win[id^="win-ride_"]');
    out.rideHead = rw ? getComputedStyle(rw.querySelector('.win-head')).backgroundImage : '';
    var tw = document.getElementById('win-terrain');
    out.terrainWc = tw ? getComputedStyle(tw).getPropertyValue('--wc').trim() : '';
    var tb = document.getElementById('toolbar').getBoundingClientRect(), groups = document.querySelectorAll('#toolbar .tb-group'), tops = {};
    groups.forEach(function (g) { if (g.offsetParent) tops[Math.round(g.getBoundingClientRect().top)] = 1; });
    out.tbRows = Object.keys(tops).length; out.tbBottom = tb.bottom; out.safeTop = G.ui.safeTop;
    var sb = document.getElementById('statusbar').getBoundingClientRect();
    out.sb = [Math.round(sb.left), Math.round(sb.right), Math.round(sb.bottom), Math.round(sb.height)];
    out.safeBottom = G.ui.safeBottom; out.vw = vw; out.vh = vh;
    var cv = fin.querySelector('canvas.w-chart');
    out.chartBg = cv ? getComputedStyle(cv).backgroundColor : '';
    out.outside = [];
    for (var id in G.ui.windows) {
      var r = G.ui.windows[id].el.getBoundingClientRect();
      if (r.left < 0 || r.right > vw || r.top < G.ui.safeTop - 1 || r.bottom > vh - G.ui.safeBottom + 1) out.outside.push(id + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(','));
    }
    out.wins = Object.keys(G.ui.windows);
    out.click = typeof G.shellSkin.sound('ui.click') === 'function';
    out.errors = G.errors.count;
    return out;
  })()`);
  check(s.attr === 'classic' && s.accentMode === 'title' && s.hud === 'hud-classic', `html[data-skin], the accent mode and the HUD class follow (${s.attr}, ${s.accentMode}, ${s.hud})`);
  check(s.set === 'color20', 'the colour icon set is active');
  check(s.notClassic.length === 0, `every one of the ${s.names} icon names draws from the classic set` + (s.notClassic.length ? ': missing ' + s.notClassic.join(' ') : ''));
  check(s.headH === '18px' && /linear-gradient/.test(s.headBg) && s.radius === '0px', `A's window chrome: head ${s.headH}, ${s.headBg.slice(0, 60)}, corners ${s.radius}`);
  check(s.close === '15px x 14px', 'the close box is A\'s 15 x 14: ' + s.close);
  check(s.font === (lang === 'zh' ? '12px' : '11px') && /Verdana/.test(s.family), `Verdana at ${s.font}`);
  check(/rgb\(140, 58, 42\)/.test(s.rideHead), 'a ride window wears A\'s ride red: ' + s.rideHead.slice(0, 80));
  check(s.terrainWc === '#7a6a36', 'a window kind without an accent takes the classic colour for it: ' + s.terrainWc);
  if (size.width >= 1280) check(s.tbRows === 1, 'the toolbar groups sit in one row on a wide page');
  check(Math.abs(s.safeTop - Math.round(s.tbBottom + 2)) <= 1, `the safe top follows the toolbar (${s.safeTop})`);
  check(s.sb[0] === 0 && s.sb[1] === s.vw && s.sb[2] === s.vh && (size.width < 1280 || s.sb[3] <= 28), `the status strip spans the bottom edge (${s.sb.join(',')})`);
  check(Math.abs(s.safeBottom - (s.sb[3] + 4)) <= 2, `the safe bottom follows the status strip (${s.safeBottom})`);
  check(s.chartBg === 'rgb(16, 20, 26)', 'the chart is drawn on A\'s dark plot: ' + s.chartBg);
  check(s.outside.length === 0, `every open window lies inside the page (${s.wins.length} open)` + (s.outside.length ? ': ' + s.outside.join('; ') : ''));
  check(s.click, 'the skin voices the click its own way');
  check(s.errors === 0, 'no errors');
  await shot('game');

  // ---- a confirm box and a tooltip
  await js(`(function () { G.ui.closeAllWindows(); G.ui.confirm({ title: 'ui.notice', text: 'ui.confirm' }); return 1; })()`);
  await settle();
  await shot('modal');
  await js(`(function () { var m = document.querySelector('.modal .w-btn'); if (m) m.click(); return 1; })()`);

  // ---- the icon sheet: each name in both sets
  await js(`(function () {
    var box = document.createElement('div'); box.id = 'ucs-icons';
    box.style.cssText = 'position:fixed;inset:0;z-index:999999;background:#d8d2c4;display:flex;flex-wrap:wrap;align-content:flex-start;gap:2px;padding:6px;font:10px Verdana';
    G.icons.names().forEach(function (n) {
      var cell = document.createElement('div');
      cell.style.cssText = 'width:84px;display:flex;flex-direction:column;align-items:center;gap:1px;padding:2px;background:#ece6d8';
      var row = document.createElement('div'); row.style.cssText = 'display:flex;gap:4px;color:#3d2f28';
      row.appendChild(G.icons.el(n, 24));
      G.icons.use('stroke24'); row.appendChild(G.icons.el(n, 24)); G.icons.use(G.shellSkin.def().icons);
      cell.appendChild(row);
      var t = document.createElement('div'); t.textContent = n; cell.appendChild(t);
      box.appendChild(cell);
    });
    document.body.appendChild(box);
    return 1;
  })()`);
  await settle();
  await shot('icons');
  await js(`(function () { var b = document.getElementById('ucs-icons'); b.parentNode.removeChild(b); return 1; })()`);

  // ---- the title screen
  await js(`(function () { G.ui.title.show(); return 1; })()`);
  await settle(900);
  const t = await js(`(function () {
    var logo = document.querySelector('#title svg.cls-logo'), btns = [].slice.call(document.querySelectorAll('#title .title-buttons .w-btn'));
    var tops = {}; btns.forEach(function (b) { tops[Math.round(b.getBoundingClientRect().top)] = 1; });
    var name = document.querySelector('#title .title-name'), nr = name ? name.getBoundingClientRect() : null;
    return { logo: !!logo, n: btns.length, rows: Object.keys(tops).length, nameIn: !!nr && nr.left >= 0 && nr.right <= innerWidth, errors: G.errors.count };
  })()`);
  check(t.logo, "the title shows A's coaster logo");
  check(t.n >= 5 && (size.width < 900 || t.rows === 1), `the title buttons sit in one bar (${t.n} buttons, ${t.rows} row)`);
  check(t.nameIn, 'the title name fits the page');
  await shot('title');
  await js(`(function () { G.ui.title.hide(); return 1; })()`);

  // ---- back to modern
  await js(`G.shellSkin.set('modern')`);
  await settle();
  const m = await js(`({ attr: document.documentElement.getAttribute('data-skin'), hud: document.getElementById('hud').className, set: G.icons.active(),
    css: document.getElementById('skin').textContent, pref: G.prefs.get('skin.shell'), errors: G.errors.count })`);
  check(m.attr === 'modern' && m.hud === 'hud-modern' && m.set === 'stroke24' && m.pref === 'modern' && !/classic/.test(m.css), 'back on modern, nothing of the classic skin is left');
  check(m.errors === 0, 'no errors after the round trip');
  void opened;
};
