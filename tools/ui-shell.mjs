// Browser regression of the shell and finance stage (a --pw script for
// tools/shot.mjs, found by tools/check.mjs):
//   SHF_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-shell.mjs
// Screenshots go to SHF_OUT (default .tmp/shots) as shf-<lang>-<width>-*.png.
//   * the weather item opens a five-day forecast with a verdict for the park
//   * the research window shows the expected date, the pace and the end date
//   * the ledger pages four months a step with the total of the year shown;
//     the earners tab ranks the five best and worst and a click goes there
//   * view options: a key per option, supports as a category, reset, the dot
//   * options: autosave interval, pause when not in front, the demolish
//     question, date and money style, colour-blind markers, scroll speed,
//     all kept in the browser; the menu fits the page
//   * a save from a newer version gets a dialog and leaves the game alone
// (The title tune is checked by tools/audio-check.mjs.)
export default async (page, api) => {
  const lang = process.env.SHF_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `shf-${lang}-${size.width}`;
  const js = (code) => api.evalJs(code);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-shell: ' + msg); console.log('[ui-shell] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.SHF_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  // Past the 250 ms of the bindings: measured in time, not frames (headless
  // Firefox draws about 120 frames a second, so 18 frames are only 150 ms).
  const settle = () => js(`new Promise(function (done) {
    var t0 = performance.now(), n = 0;
    (function step() { if (++n >= 18 && performance.now() - t0 >= 300) done(1); else requestAnimationFrame(step); })();
  })`);
  // A window is on the page, below the toolbar and above the status bar, and none of its text is cut off.
  const fits = async (id, what) => {
    const r = await js(`(function () {
      var w = G.ui.getWindow('${id}'); if (!w) return { missing: true };
      var el = document.getElementById('win-' + '${id}'.replace(/[^\\w-]/g, '_')), b = el.getBoundingClientRect(), cut = [];
      [].forEach.call(el.querySelectorAll('span, div, button, kbd, option'), function (n) {
        if (n.children.length || !n.textContent.trim()) return;
        var cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden' || !n.offsetParent) return;
        if (n.scrollWidth > n.clientWidth + 1 && cs.overflow !== 'visible' && cs.textOverflow !== 'ellipsis') cut.push(n.textContent.slice(0, 30));
        var q = n.getBoundingClientRect();
        if (q.width && (q.right > b.right + 1 || q.left < b.left - 1)) cut.push('outside: ' + n.textContent.slice(0, 30));
      });
      return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, vw: innerWidth, vh: innerHeight, safeTop: G.ui.safeTop, safeBottom: G.ui.safeBottom, cut: cut };
    })()`);
    check(!r.missing, what + ': the window is open');
    check(r.left >= 0 && r.right <= r.vw && r.top >= r.safeTop - 3 && r.bottom <= r.vh - r.safeBottom + 3,
      `${what}: fits the page (${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)} of ${r.vw}x${r.vh}, bars ${Math.round(r.safeTop)} / ${Math.round(r.safeBottom)})`);
    check(r.cut.length === 0, what + ': no text cut off' + (r.cut.length ? ' (' + r.cut.join(' | ') + ')' : ''));
  };
  const texts = (sel) => js(`[].map.call(document.querySelectorAll(${JSON.stringify(sel)}), function (e) { return e.textContent.trim(); })`);

  // ---- the park: a pre-built scenario park with a coaster added, sixteen months old
  const park = await js(`(function () {
    G.debug.play();
    localStorage.removeItem('skyrail.prefs'); G.prefs.load();
    G.scenarios.start('ribbon', { force: true, quiet: true });
    G.debug.lang('${lang}');
    var e = G.paths.entrances()[0], FREE = { free: true, unlocked: true }, b = new G.scenarios.Builder(e, FREE), c = null;
    G.map.setOwnershipRect(e.x - 16, e.y - 36, e.x + 16, e.y - 17, 1);
    G.terrain.clear({ x0: e.x - 16, y0: e.y - 36, x1: e.x + 16, y1: e.y - 17 }, FREE);
    b.flat(-16, 17, 16, 36);
    b.street(0, 17, 0, 34);
    ['oldTimber', 'pebbleRun'].forEach(function (id) { [24, 28].forEach(function (v) { if (!c) { var r = b.design(id, v, {}); if (r && r.entrance && r.exit) c = r; else if (r) G.rides.demolish({ id: r.id }, FREE); } }); });
    G.debug.ff(2250 * 15 + 300);
    G.debug.speed(0);
    G.debug.zoom(1); G.debug.rot(0);
    return { coaster: c ? c.id : 0, months: G.finance.months().length, year: G.state.clock.year, rides: G.rides.list().length };
  })()`);
  check(park.coaster > 0 && park.months === 16 && park.year === 2, 'a park of ' + park.rides + ' rides and stalls with a coaster, ' + park.months + ' months on record');
  await settle();

  // ================================================================ weather
  const wx = await page.locator('[data-sb="weather"]').boundingBox();
  await page.mouse.click(wx.x + wx.width / 2, wx.y + wx.height / 2);
  await settle();
  await fits('weather', 'weather');
  let days = await js(`[].map.call(document.querySelectorAll('#win-weather .wx-day'), function (c) { return [].map.call(c.children, function (n) { return n.textContent; }); })`);
  check(days.length === 5 && days.every((d) => d[0] && d[2] && /°C$/.test(d[3]) && /%$/.test(d[4])), 'five forecast days, each with date, kind, temperature and effect: ' + days.map((d) => d[0] + ' ' + d[2] + ' ' + d[3] + ' ' + d[4]).join(' | '));
  const said = await js(`(function () { var o = G.weather.outlook(5); return { kinds: o.map(function (d) { return G.t('weather.short.' + d.kind); }), adv: G.weather.advice(o).kind, text: document.querySelector('#win-weather .wx-advice').textContent }; })()`);
  check(days.every((d, i) => d[2] === said.kinds[i]), 'the cells show the outlook of the sim');
  check(said.text.length > 20 && said.text.indexOf('{') < 0, 'and one line on what it means (' + said.adv + '): ' + said.text);
  await shot('1-weather');
  await js(`G.debug.weather('storm'); 1`);
  await settle();
  const storm = await js(`({ text: document.querySelector('#win-weather .wx-advice').textContent, date: G.fmt.dateShort(G.weather.outlook(1)[0]), now: document.querySelector('#win-weather .wx-now-kind').textContent })`);
  check(storm.text.indexOf(storm.date) >= 0 && storm.now.indexOf(lang === 'zh' ? '雷暴' : 'Thunderstorm') >= 0, 'a storm is announced with its day: ' + storm.text);
  await fits('weather', 'weather in a storm');
  await shot('1b-weather-storm');
  await js(`G.debug.weather(); 1`);
  // (the item is measured again: an advisor chip that came with the storm, such as what holds the
  // rating down, moves the status bar, which is centred)
  const wx2 = await page.locator('[data-sb="weather"]').boundingBox();
  await page.mouse.click(wx2.x + wx2.width / 2, wx2.y + wx2.height / 2);
  await settle();
  check(!(await js(`!!G.ui.getWindow('weather')`)), 'a second click on the weather item closes the forecast');

  // =============================================================== research
  await js(`G.research.openWindow('now'); 1`);
  await settle();
  await fits('research', 'research');
  const rs = await js(`({ eta: G.research.eta(), pace: G.research.pace(), all: G.research.etaAll(), kv: [].map.call(document.querySelectorAll('#win-research .w-kv'), function (e) { return e.textContent; }) })`);
  check(rs.eta > 0 && rs.pace > 10 && rs.all > rs.eta && rs.kv.length >= 5, 'research: expected in ' + rs.eta + ' days, something new every ' + Math.round(rs.pace) + ', all of it in ' + rs.all + ' days: ' + rs.kv.join(' | '));
  check(rs.kv.some((s) => s.indexOf(String(Math.round(rs.pace))) >= 0), 'the pace is on show');
  await shot('2-research');
  await js(`G.ui.closeAllWindows(); 1`);

  // ================================================================ finances
  await js(`G.economy.openWindow('ledger'); 1`);
  await settle();
  await fits('finance', 'ledger');
  const head = () => texts('#win-finance .w-label.soft');
  const yearCells = () => js(`(function () {
    var cells = [].map.call(document.querySelectorAll('#win-finance [data-ledger="year"]'), function (e) { return e.textContent; }), F = G.finance, ms = F.months();
    var y = Number(document.querySelector('#win-finance [data-ledger="year-head"]').textContent.replace(/\\D/g, '')), sum = 0, adm = 0;
    ms.forEach(function (r) { if (r.y === y) { sum += F.monthTotal(r); adm += r.v.admission || 0; } });
    var f = function (v) { return G.fmt.money(v, { whole: true, sign: Math.round(v) >= 100 }); };
    return { y: y, cells: cells, total: f(sum), adm: f(adm) };
  })()`);
  let h0 = await head(), yc = await yearCells();
  check(h0.length === 5 && yc.y === 2 && yc.cells[0] === yc.adm && yc.cells[yc.cells.length - 1] === yc.total, 'the ledger shows ' + h0.join(', ') + '; the last column is this year so far (admission ' + yc.adm + ', total ' + yc.total + ')');
  const pager = page.locator('#win-finance .econ-pager button');
  check(await pager.nth(1).isDisabled(), 'no later page than the present');
  await shot('3-ledger');
  let pages = 0;
  const seen = [h0.slice(0, 4).join(',')];
  while (!(await pager.nth(0).isDisabled()) && pages < 20) { await pager.nth(0).click(); await settle(); pages++; seen.push((await head()).slice(0, 4).join(',')); }
  const first = await js(`(function () { var r = G.finance.months()[0]; return G.t('econ.ledgerHead', { month: G.t('month.short.' + r.m), year: r.y }); })()`);
  h0 = await head(); yc = await yearCells();
  check(pages === 3 && h0[0] === first && new Set(seen).size === 4, 'three steps back reach the first month on record (' + h0.slice(0, 4).join(', ') + '), four months a step');
  check(yc.y === 1 && yc.cells[yc.cells.length - 1] === yc.total, 'there the last column is the whole of Year 1 (' + yc.total + ')');
  await fits('finance', 'ledger, first page');
  await shot('3b-ledger-first-year');
  while (!(await pager.nth(1).isDisabled())) { await pager.nth(1).click(); await settle(); }
  check((await head()).slice(0, 4).join(',') === seen[0], 'and the way forward ends on the present');

  await js(`G.economy.openWindow('earners'); 1`);
  await settle();
  await fits('finance', 'earners');
  const rank = await js(`(function () {
    var R = G.rides, per = G.C.DAYS_PER_MONTH * G.C.TICKS_PER_DAY / R.HOUR;
    var all = R.list().map(function (r) { return { id: r.id, name: G.tv(R.nameOf(r)), p: R.stats(r).profitPerHour * per }; }).sort(function (a, b) { return b.p - a.p || a.id - b.id; });
    var rows = function (w) { return [].filter.call(document.querySelectorAll('#win-finance [data-rank="' + w + '"] .econ-rank-row'), function (e) { return e.style.display !== 'none'; }).map(function (e) { return e.textContent; }); };
    return { n: all.length, best: rows('best'), worst: rows('worst'), top: all.slice(0, 5).map(function (r) { return r.name; }), bottom: all.slice(-5).reverse().map(function (r) { return r.name; }), worstId: all[all.length - 1].id };
  })()`);
  check(rank.n >= 10 && rank.best.length === 5 && rank.worst.length === 5, 'the five best and the five worst of ' + rank.n + ' rides and stalls');
  check(rank.best.every((t, i) => t.indexOf(rank.top[i]) >= 0) && rank.worst.every((t, i) => t.indexOf(rank.bottom[i]) >= 0), 'in the order of their profit: ' + rank.best[0] + ' ... ' + rank.worst[0]);
  await shot('4-earners');
  await page.locator('#win-finance [data-rank="worst"] .econ-rank-row').first().click();
  await settle();
  const went = await js(`(function () { var r = G.rides.get(${rank.worstId}), v = G.render.main; return { win: !!G.ui.getWindow('ride:${rank.worstId}') || Object.keys(G.ui.windows).some(function (k) { return /:${rank.worstId}$/.test(k); }), dx: Math.abs(v.cam.x - (r.x + r.w / 2)), dy: Math.abs(v.cam.y - (r.y + r.h / 2)) }; })()`);
  check(went.win && went.dx < 4 && went.dy < 4, 'a click on the worst earner opens its window and goes there');
  await page.locator('#win-finance .w-tabs .w-tab').nth(1).click();
  await settle();
  const allRows = await js(`document.querySelectorAll('#win-finance [data-earners="all"] .w-list-row').length`);
  check(allRows >= 10 && (await js(`document.querySelector('#win-finance [data-earners="top"]').style.display`)) === 'none', 'the second view is the whole ranking (' + allRows + ' rows in sight)');
  await fits('finance', 'earners, all');
  await page.locator('#win-finance .w-tabs .w-tab').nth(0).click();
  await js(`G.ui.closeAllWindows(); 1`);
  await settle();

  // ============================================================ view options
  await js(`(function () { var r = G.rides.get(${park.coaster}); G.debug.zoom(1); G.debug.cam(r.x + r.w / 2, r.y + r.h / 2, r.z + 6); })(); 1`);
  await settle();
  const clip = { x: Math.round(size.width / 2 - 260), y: Math.round(size.height / 2 - 200), width: 520, height: 400 };
  const grab = async () => (await page.screenshot({ clip })).toString('base64');
  const opt = () => js(`({ see: G.render.opt.seeThrough, hide: G.render.opt.hide, grid: !!G.render.opt.grid, marks: !!G.render.opt.heightMarks, under: !!G.render.opt.underground, toast: [].map.call(document.querySelectorAll('.toast'), function (e) { return e.textContent; }), dot: document.querySelector('[data-tb="viewOptions"] .tb-text').textContent })`);
  const plain = await grab();
  check((await opt()).dot === '', 'the plain view: no dot on the eye button');
  for (const [key, cat] of [['7', 'support'], ['5', 'scenery'], ['6', 'ride'], ['8', 'guest']]) {
    await page.keyboard.press(key); await api.frames(3);
    let o = await opt();
    check(o.see[cat] === true && !o.hide[cat] && o.toast.length === 1 && o.dot !== '', `key ${key}: ${o.toast[0]}`);
    const seeThrough = cat === 'support' ? await grab() : null;
    if (cat === 'support') await shot('5-supports-see-through');
    await page.keyboard.press(key); await api.frames(3);
    o = await opt();
    check(o.hide[cat] === true && !o.see[cat] && o.toast.length === 1, `again: ${o.toast[0]}`);
    if (cat === 'support') {
      const hidden = await grab();
      check(hidden !== plain && seeThrough !== plain && hidden !== seeThrough, 'the supports of the coaster are drawn fainter, then not at all');
      await shot('5b-supports-hidden');
      for (const rot of [1, 2, 3]) { await js(`G.debug.rot(${rot}); 1`); await api.frames(4); await shot('5c-supports-hidden-rot' + rot); }
      for (const z of [0.5, 2]) { await js(`G.debug.rot(0); G.debug.zoom(${z}); 1`); await api.frames(4); await shot('5d-supports-hidden-zoom' + z); }
      await js(`G.debug.zoom(1); 1`); await api.frames(4);
    }
    await page.keyboard.press(key); await api.frames(3);
    o = await opt();
    check(!o.hide[cat] && !o.see[cat] && o.dot === '', `and again: ${o.toast[0]}`);
  }
  // (after the zoom levels visited above the sprites are made again; Firefox's
  // atlas pages then sample a few edge pixels differently, by a level or two:
  // the picture must match up to that noise)
  await page.waitForFunction(() => G.sprites.pending() === 0, null, { timeout: 10000 }).catch(() => {});
  await api.frames(6);
  const again = await grab();
  const diff = again === plain ? { n: 0, max: 0 } : await page.evaluate(([a, b]) => new Promise((res) => {
    const load = (u) => new Promise((r) => { const im = new Image(); im.onload = () => r(im); im.src = 'data:image/png;base64,' + u; });
    Promise.all([load(a), load(b)]).then(([x, y]) => {
      const px = (im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };
      const p = px(x), q = px(y); let n = 0, max = 0;
      for (let i = 0; i < p.length; i++) { const d = Math.abs(p[i] - q[i]); if (d > max) max = d; if (d > 4) n++; }
      res({ n, max });
    });
  }), [plain, again]);
  check(diff.n <= 40, `and the picture is the plain view again (${diff.n} channel values off by more than 4, largest ${diff.max})`);
  await page.keyboard.press('9'); await page.keyboard.press('g'); await page.keyboard.press('0'); await api.frames(4);
  let vo = await opt();
  check(vo.marks && vo.grid && vo.under && vo.toast.length === 1, 'keys 9, G and 0: height marks, grid and the underground view (' + vo.toast[0] + ')');
  await shot('6-marks-grid-underground');
  await page.keyboard.press('v');
  await settle();
  await fits('sys.view', 'view options');
  const caps = await js(`(function () { var out = {}; [].forEach.call(document.querySelectorAll('#win-sys_view [data-view]'), function (r) { var k = r.querySelector('.view-key'); out[r.getAttribute('data-view')] = k ? k.textContent : ''; }); return out; })()`);
  check(caps.grid === 'G' && caps.heightMarks === '9' && caps.underground === '0' && caps.scenery === '5' && caps.ride === '6' && caps.support === '7' && caps.guest === '8', 'the window shows the key of each option: ' + JSON.stringify(caps));
  await shot('6b-view-window');
  // the two switches of a row exclude each other
  const row = page.locator('#win-sys_view [data-view="support"] .w-toggle');
  await row.nth(0).click(); await api.frames(3);
  await row.nth(1).click(); await api.frames(3);
  vo = await opt();
  check(vo.hide.support === true && !vo.see.support, 'see-through, then hide: one state at a time');
  await page.locator('#win-sys_view .w-btn').last().click();
  await settle();
  vo = await opt();
  check(!vo.marks && !vo.grid && !vo.under && !vo.hide.support && vo.dot === '', '"show everything" is the plain view again');
  const keyList = await js(`G.keys.list().filter(function (s) { return /^(grid|view\\.)/.test(s.id); }).map(function (s) { return s.key; }).sort().join('')`);
  check(keyList === '056789Shift+oShift+pShift+yg', 'the ten view keys are in the shortcut list (the seven, ownership and the two height marks): ' + keyList);
  await js(`G.ui.closeAllWindows(); 1`);

  // ================================================================= options
  await js(`G.ui.openMenu('options'); 1`);
  await settle();
  await fits('sys.menu', 'options');
  const optRows = await js(`[].map.call(document.querySelectorAll('#win-sys_menu [data-opt]'), function (e) { return e.getAttribute('data-opt'); })`);
  check(['lang', 'autosave', 'pauseOnBlur', 'confirmDemolish', 'clearScenery', 'date', 'money', 'signals', 'scrollSpeed'].every((k) => optRows.includes(k)), 'the options: ' + optRows.join(', '));
  await shot('7-options');
  const sel = (id) => page.locator(`#win-sys_menu [data-opt="${id}"] select`);
  // autosave interval
  await sel('autosave').selectOption({ index: 1 }); await api.frames(3);
  check((await js(`G.prefs.get('autosaveEvery')`)) === 3 && (await js(`G.save.autosave`)) === true, 'autosave every three months');
  await sel('autosave').selectOption({ index: 3 }); await api.frames(3);
  check((await js(`G.save.autosave`)) === false && (await js(`localStorage.getItem('skyrail.autosave')`)) === '0', 'autosave off');
  await sel('autosave').selectOption({ index: 0 }); await api.frames(3);
  check((await js(`G.save.autosave && G.prefs.get('autosaveEvery')`)) === 1, 'and every month again');
  // money and dates
  const before = await js(`({ cash: document.querySelector('[data-sb="cash"]').textContent, date: document.querySelector('[data-sb="date"]').textContent })`);
  await sel('money').selectOption({ index: 4 }); await sel('date').selectOption({ index: (await sel('date').locator('option').count()) - 1 });
  await settle();
  const after = await js(`({ cash: document.querySelector('[data-sb="cash"]').textContent, date: document.querySelector('[data-sb="date"]').textContent, prefs: localStorage.getItem('skyrail.prefs') })`);
  check(/€$/.test(after.cash) && /,\d\d/.test(after.cash) && after.cash !== before.cash, 'money written the continental way: ' + before.cash + ' -> ' + after.cash);
  check(/\d\d-\d\d$/.test(after.date) && after.date !== before.date, 'dates in figures: ' + before.date + ' -> ' + after.date);
  check(JSON.parse(after.prefs).money === 'euroAfter' && JSON.parse(after.prefs).date === 'num', 'both kept with the settings: ' + after.prefs);
  await js(`G.economy.openWindow('ledger'); 1`);
  await settle();
  await fits('finance', 'ledger in the other money style');
  await shot('7b-styles');
  await js(`G.ui.closeWindow('finance'); G.prefs.set('money', 'dollar'); G.prefs.set('date', 'long'); 1`);
  // pause when the window is not in front
  await js(`G.debug.speed(2); 1`);
  check((await js(`G.debug.focus(false)`)) === 2, 'option off: the game runs on when the window loses the focus');
  await page.locator('#win-sys_menu [data-opt="pauseOnBlur"]').click(); await api.frames(3);
  check((await js(`G.debug.focus(false)`)) === 0 && (await js(`G.debug.focus(true)`)) === 2, 'option on: it pauses, and goes on at its old speed when the window is back');
  await js(`G.debug.speed(0); 1`);
  check((await js(`G.debug.focus(false)`)) === 0 && (await js(`G.debug.focus(true)`)) === 0, 'a game paused by hand stays paused');
  await page.locator('#win-sys_menu [data-opt="pauseOnBlur"]').click();
  // scroll speed
  await js(`(function () { var i = document.querySelector('#win-sys_menu [data-opt="scrollSpeed"] input'); i.value = 150; i.dispatchEvent(new Event('input', { bubbles: true })); })(); 1`);
  check((await js(`G.input.scrollSpeed`)) === 1350 && (await js(`G.prefs.get('scrollSpeed')`)) === 1.5, 'scroll speed 150 %: 1350 px a second');
  await js(`G.prefs.set('scrollSpeed', 1); 1`);
  // colour-blind markers
  await page.locator('#win-sys_menu [data-opt="signals"]').click(); await api.frames(3);
  const sig = await js(`({ cls: document.documentElement.classList.contains('signals-cb'), ok: G.tools.signal('rgba(80,220,140,0.28)'), okLine: G.tools.signal('#2fbf71'), bad: G.tools.signal('rgba(240,70,60,0.3)'), other: G.tools.signal('#f6c93a') })`);
  check(sig.cls && /^rgba\(0,114,220,0\.28\)$/.test(sig.ok) && sig.okLine === 'rgb(0,114,220)' && /^rgba\(230,126,0,0\.3\)$/.test(sig.bad) && sig.other === '#f6c93a', 'colour-blind markers: green becomes ' + sig.ok + ', red ' + sig.bad + ', other colours stay');
  await js(`G.ui.closeAllWindows(); 1`);
  // on the map: a ride that cannot be built where the pointer is (on the street) is marked with a cross
  const marks = await js(`(function () {
    var e = G.paths.entrances()[0], n = { ok: 0, bad: 0 };
    window.__mk = G.render.addOverlay('shf', function (view, ctx) {
      view.markTile(ctx, e.x + 3, e.y - 3, 'rgba(80,220,140,0.28)', '#2fbf71', 2);
      view.markTile(ctx, e.x + 5, e.y - 3, 'rgba(240,70,60,0.3)', '#e0443c', 2);
      view.markFlat(ctx, e.x + 7, e.y - 3, e.z + 4, 'rgba(240,70,60,0.3)', '#e0443c', 2);
    }, 60);
    G.debug.cam(e.x + 5, e.y - 3);
    return 1;
  })()`);
  check(marks === 1, 'marks drawn');
  await api.frames(6);
  await shot('8-signals-cb');
  const cb = await grab();
  await js(`G.prefs.set('signals', 'default'); 1`);
  await api.frames(6);
  await shot('8b-signals-default');
  check((await grab()) !== cb && !(await js(`document.documentElement.classList.contains('signals-cb')`)), 'and back to green and red');
  await js(`G.render.removeOverlay ? G.render.removeOverlay('shf') : G.render.addOverlay('shf', function () {}, 60); 1`);
  // the demolish question
  await js(`G.rides.ui.open(${rank.worstId}); 1`);
  await settle();
  const demolish = page.locator('.win .w-btn.danger').first();
  await demolish.click(); await api.frames(4);
  check(await js(`G.ui.modalOpen()`), 'demolishing a ride asks first');
  await page.keyboard.press('Escape'); await api.frames(3);
  check(!(await js(`G.ui.modalOpen()`)) && (await js(`!!G.rides.get(${rank.worstId})`)), 'Escape: nothing happens');
  await js(`G.prefs.set('confirmDemolish', false); 1`);
  await demolish.click(); await settle();
  check(!(await js(`G.ui.modalOpen()`)) && !(await js(`!!G.rides.get(${rank.worstId})`)), 'with the question switched off the ride is gone at the click');
  await js(`G.prefs.set('confirmDemolish', true); G.ui.closeAllWindows(); 1`);
  // the sound tab
  await js(`G.ui.openMenu('sound'); 1`);
  await settle();
  await fits('sys.menu', 'sound and effects');
  check((await js(`document.querySelectorAll('#win-sys_menu [data-audio]').length`)) === 4 && (await js(`document.querySelectorAll('#win-sys_menu .w-slider').length`)) === 4, 'the sound tab: master volume, three buses, mute');
  await shot('9-sound');
  await js(`G.ui.closeAllWindows(); 1`);

  // ==================================================== a save that is too new
  const hash0 = await js(`G.debug.hash()`);
  await js(`(function () {
    G.save.toSlot('From the future');
    var d = JSON.parse(G.save.serialize()); d.app = '9.4.0'; d.version = 99; d.state.version = 99;
    localStorage.setItem('skyrail.save.From the future', JSON.stringify(d));
    G.ui.openMenu('save');
  })(); 1`);
  await settle();
  await page.locator('#win-sys_menu .slot-row', { hasText: 'From the future' }).click();
  await api.frames(3);
  await page.locator('#win-sys_menu .w-btn.primary', { hasText: lang === 'zh' ? '读取' : 'Load' }).click();
  await api.frames(4);
  await page.keyboard.press('Enter');                                  // "load it, losing unsaved progress?": yes
  await api.frames(6);
  const dlg = await js(`({ open: G.ui.modalOpen(), text: (document.querySelector('.modal-text') || {}).textContent || '', buttons: document.querySelectorAll('.modal-buttons button').length, version: G.VERSION })`);
  check(dlg.open && dlg.buttons === 1 && dlg.text.indexOf('9.4.0') > 0 && dlg.text.indexOf(dlg.version) > 0 && dlg.text.indexOf('{') < 0, 'a save from a newer version: a dialog names both versions (' + dlg.text.replace(/\s+/g, ' ') + ')');
  await shot('10-newer');
  await page.keyboard.press('Enter'); await api.frames(4);
  check(!(await js(`G.ui.modalOpen()`)) && (await js(`G.debug.hash()`)) === hash0, 'dismissed: the game in progress is untouched');
  await js(`G.ui.loadFailed(G.save.load('not a save')); 1`);
  await api.frames(4);
  check((await js(`G.ui.modalOpen()`)) && (await js(`G.debug.hash()`)) === hash0, 'a file that is no save gets a dialog too');
  await page.keyboard.press('Escape'); await api.frames(3);
  await js(`G.save.deleteSlot('From the future'); G.ui.closeAllWindows(); localStorage.removeItem('skyrail.prefs'); G.prefs.load(); 1`);

  const errs = await js(`({ n: G.errors.count, list: G.errors.list })`);
  check(errs.n === 0, 'no errors reported by the game' + (errs.n ? ': ' + errs.list.join(' | ') : ''));
};
