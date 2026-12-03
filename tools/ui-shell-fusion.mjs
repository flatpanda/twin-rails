// Stage-3 shell ports in the browser (track P-SHELL, docs/fusion/PLAN.md
// 3.8), a --pw script for tools/shot.mjs, found by tools/check.mjs:
//   USF_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-shell-fusion.mjs
// Screenshots go to USF_OUT (default .tmp/shots) as usf-<lang>-<width>-*.png.
//   * the park rating meter in the status bar: width and colour follow the rating
//   * the Units option (Display group): imperial shows mph / ft / °F, the
//     choice is kept in G.prefs
//   * save thumbnails: a save from the menu and a quick save keep a picture;
//     the save tab and the title's load page show it with the park summary
//   * the view options list the height marks on track and paths when the
//     renderer offers them
//   * a save of Lift Hill Tycoon gets a dialog that names the other game
//   * a news item about a ride shows the ride's new name after a rename, and
//     a click on the ticker opens the ride's window
//   * Chinese text: a Latin ride name is spaced from the Han text around it
export default async (page, api) => {
  const lang = process.env.USF_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `usf-${lang}-${size.width}`;
  const js = (code) => api.evalJs(code);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-shell-fusion: ' + msg); console.log('[ui-shell-fusion] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.USF_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const settle = () => js(`new Promise(function (done) {
    var t0 = performance.now(), n = 0;
    (function step() { if (++n >= 18 && performance.now() - t0 >= 300) done(1); else requestAnimationFrame(step); })();
  })`);
  // A window is on the page and none of its text is cut off.
  const fits = async (sel, what) => {
    const r = await js(`(function () {
      var el = document.querySelector(${JSON.stringify(sel)}); if (!el) return { missing: true };
      var b = el.getBoundingClientRect(), cut = [];
      [].forEach.call(el.querySelectorAll('span, div, button'), function (n) {
        if (n.children.length || !n.textContent.trim()) return;
        var cs = getComputedStyle(n);
        if (cs.display === 'none' || !n.offsetParent) return;
        if (n.scrollWidth > n.clientWidth + 1 && cs.overflow !== 'visible' && cs.textOverflow !== 'ellipsis') cut.push(n.textContent.slice(0, 30));
        var q = n.getBoundingClientRect();
        if (q.width && (q.right > b.right + 1 || q.left < b.left - 1)) cut.push('outside: ' + n.textContent.slice(0, 30));
      });
      return { right: b.right, bottom: b.bottom, vw: innerWidth, vh: innerHeight, cut: cut };
    })()`);
    check(!r.missing, what + ': on the page');
    check(r.right <= r.vw && r.bottom <= r.vh, what + ': fits the page');
    check(r.cut.length === 0, what + ': no text cut off' + (r.cut.length ? ' (' + r.cut.join(' | ') + ')' : ''));
  };

  // ---- the park
  await js(`(function () {
    G.debug.play();
    localStorage.removeItem('skyrail.prefs'); G.prefs.load();
    Object.keys(localStorage).filter(function (k) { return /^skyrail\\.(save|saves|thumb)/.test(k); }).forEach(function (k) { localStorage.removeItem(k); });
    G.scenarios.start('ribbon', { force: true, quiet: true });
    G.debug.lang('${lang}');
    G.debug.speed(0); G.weather.setFixed('fair'); G.ui.closeAllWindows();
    return 1;
  })()`);
  await settle();

  // ---- rating meter
  const meter = async (rating) => {
    await js(`G.state.park.rating = ${rating}; 1`);
    await settle();
    return js(`(function () { var b = document.querySelector('[data-sb="ratingMeter"] .sb-meter'), i = b && b.firstChild;
      return b ? { w: parseFloat(i.style.width), cls: b.className, shown: b.offsetWidth > 0, tip: G.ui.str(b.parentNode._tip) } : null; })()`);
  };
  let m = await meter(250);
  check(m && m.shown && Math.abs(m.w - 25) < 0.6 && /sb-meter-bad/.test(m.cls), 'rating 250: a quarter full, red ' + JSON.stringify(m));
  check(m.tip.indexOf('250') >= 0, 'the meter names the rating in its tip');
  m = await meter(450);
  check(/sb-meter-warn/.test(m.cls), 'rating 450: amber');
  m = await meter(820);
  check(Math.abs(m.w - 82) < 0.6 && /sb-meter-good/.test(m.cls), 'rating 820: green');
  await shot('status');
  await page.click('[data-sb="ratingMeter"]');
  await settle();
  check(await js(`!!G.ui.getWindow('park')`), 'a click on the meter opens the park window');
  await js(`G.ui.closeAllWindows(); 1`);

  // ---- units
  await js(`G.ui.openMenu('options'); 1`);
  await settle();
  check(await js(`!!document.querySelector('#win-sys_menu [data-opt="units"] select')`), 'the options have a Units row');
  await page.selectOption('#win-sys_menu [data-opt="units"] select', { index: 1 });
  await settle();
  const u = await js(`({ pref: G.prefs.get('units'), stored: localStorage.getItem('skyrail.prefs'), sample: G.fmt.unitSample(), speed: G.fmt.speed(20), mph: G.t('fmt.u.mph', { n: 45 }) })`);
  check(u.pref === 'imperial' && /"units":"imperial"/.test(u.stored), 'imperial is chosen and kept: ' + u.stored);
  check(/°F/.test(u.sample) && /^45 /.test(u.speed) && u.speed === u.mph, 'imperial units: ' + u.sample);
  await js(`document.querySelector('#win-sys_menu [data-opt="units"]').scrollIntoView(); 1`);
  await fits('#win-sys_menu', 'the options tab');
  await shot('units');
  await page.selectOption('#win-sys_menu [data-opt="units"] select', { index: 0 });

  // ---- save thumbnails
  await js(`G.ui.closeAllWindows(); G.debug.zoom(1); 1`);
  await settle();
  const saved = await js(`(function () {
    var r1 = G.save.toSlot('Thumb test', { thumb: G.ui.saveThumb() });
    var r2 = G.save.toSlot('quick');
    var s = G.save.slots();
    return { ok: r1.ok && r2.ok, thumbs: s.filter(function (e) { return e.thumb; }).length, len: (G.save.thumb('quick') || '').length,
      head: (G.save.thumb('Thumb test') || '').slice(0, 23), sum: G.ui.slotSummary(s[0]) };
  })()`);
  check(saved.ok && saved.thumbs === 2 && saved.head === 'data:image/jpeg;base64,', 'both saves keep a picture: ' + JSON.stringify(saved));
  check(saved.len > 1000 && saved.len < 24000, 'the picture is small: ' + saved.len + ' characters');
  await js(`G.ui.openMenu('save'); 1`);
  await settle();
  const rows = await js(`(function () { var imgs = document.querySelectorAll('#win-sys_menu .slot-row .slot-thumb img');
    return { n: imgs.length, loaded: [].every.call(imgs, function (i) { return i.complete && i.naturalWidth === 160; }),
      sum: [].map.call(document.querySelectorAll('#win-sys_menu .slot-row .slot-text'), function (e) { return e.innerText; }).join(' | ') }; })()`);
  check(rows.n === 2 && rows.loaded, 'the save tab shows both pictures: ' + JSON.stringify(rows));
  check(rows.sum.indexOf(saved.sum) >= 0, 'and the park summary: ' + saved.sum);
  await fits('#win-sys_menu', 'the save tab');
  await shot('save-tab');
  await js(`G.ui.closeAllWindows(); G.scenarios.ui.go('load'); 1`);
  await settle();
  check(await js(`document.querySelectorAll('.scn-slot .slot-thumb img').length`) === 2, 'the title load page shows the pictures');
  await shot('title-load');
  await js(`G.ui.title.hide(); 1`);
  await settle();

  // ---- view options: the height marks of built things (P-WORLD's R.opt.marksTrack / marksPath)
  const fake = await js(`(function () { var o = G.render.opt, f = []; ['marksTrack', 'marksPath'].forEach(function (k) { if (typeof o[k] !== 'boolean') { o[k] = false; f.push(k); } }); return f; })()`);
  await js(`G.ui.openViewOptions(); 1`);
  await settle();
  check(await js(`document.querySelectorAll('#win-sys_view .view-sub').length`) === 2, 'the view options list track and path height marks');
  await page.click('#win-sys_view [data-view="marksTrack"] .w-toggle, #win-sys_view [data-view="marksTrack"] label');
  await settle();
  check(await js(`G.render.opt.marksTrack === true`), 'the track toggle sets R.opt.marksTrack');
  await shot('view');
  await js(`G.ui.resetViewOptions(); 1`);
  check(await js(`G.render.opt.marksTrack === false`), 'reset clears it');
  await js(`G.ui.closeAllWindows(); ${JSON.stringify(fake)}.forEach(function (k) { delete G.render.opt[k]; }); 1`);

  // ---- a save of the other game
  await js(`(function () {
    var r = G.save.load(JSON.stringify({ format: 'lift-hill-tycoon-save', version: 1, game: '1.0.0', meta: {}, data: 'gz1:H4sI' }));
    G.ui.loadFailed(r); return r.err;
  })()`);
  await settle();
  const dlg = await js(`(function () { var t = document.body.innerText; return { title: t.indexOf(G.t('menu.other.title')) >= 0, text: t.indexOf(G.t('save.err.otherGame').slice(0, 14)) >= 0 }; })()`);
  check(dlg.title && dlg.text, 'a Lift Hill Tycoon save gets its own dialog: ' + JSON.stringify(dlg));
  await shot('other-game');
  await page.keyboard.press('Escape');
  await js(`G.ui.closeAllWindows(); 1`);

  // ---- news: the live name and a click that opens the ride
  const news = await js(`(function () {
    var r = G.rides.list().filter(function (x) { return G.rides.isAttraction(x); })[0];
    G.rides.rename({ id: r.id, name: null });
    var item = G.news.post({ kind: 'ride', key: 'ride.news.fixed', params: { name: G.rides.nameOf(r) }, focus: { kind: 'ride', id: r.id } });
    var before = G.ui.newsText(item);
    G.rides.rename({ id: r.id, name: 'Zip Zap 7' });
    return { id: r.id, before: before, after: G.ui.newsText(item), stored: G.news.text(item) };
  })()`);
  check(news.after !== news.before && /Zip Zap 7/.test(news.after), 'the message names the ride as it is now: ' + news.after);
  if (lang === 'zh') check(/[一-鿿] Zip Zap 7 [一-鿿]|^Zip Zap 7 [一-鿿]/.test(news.after), 'the Latin name is spaced from the Chinese text: ' + news.after);
  await settle();
  check(await js(`document.querySelector('#ticker .ticker-text').textContent`) === news.after, 'the ticker shows the message with the new name');
  await page.click('#ticker');
  await settle();
  check(await js(`!!G.ui.getWindow('ride:${news.id}')`), 'a click on the ticker opens the ride window');
  await js(`G.ui.openNews && G.ui.openNews(true); 1`);
  await settle();
  check(await js(`[].some.call(document.querySelectorAll('.news-text'), function (e) { return /Zip Zap 7/.test(e.textContent); })`), 'the message history shows the new name');
  await shot('news');
  await js(`G.ui.closeAllWindows(); 1`);
};
