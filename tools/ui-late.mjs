// Browser regression of the stage 6 shell work (a --pw script for tools/shot.mjs; exits
// non-zero with --strict):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/ui-late.mjs
//   UIL_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-late.mjs
// Covers: trouble seen coming (the advisor chip and the news line when running costs and wages
// exceed the last month's income, the line of the finance window that says how long the cash
// lasts, the wage in the staff window before hiring); late money sinks (the three upgrades of a
// ride bought in its window with what each does, the Landmarks tab of the scenery window and a
// landmark placed with the mouse); interface, small (no label ends in an ellipsis in the status
// cell of the ride table and the thoughts of a ride's Guests tab, a tower whole in its ride
// window at half size, the catalogue marks rides a scenario's height limit forbids, the inspect
// window of a water piece on a drained bed, G.scenery.ui.select and the tab of the piece);
// fences that are fences (the pointer says why a fence cannot stand across a footpath; an arch can).
// Screenshots go to .tmp/shots/uil-<lang>-<width>-*.png (UIL_OUT=dir puts them elsewhere).
// Runs against the release build as well as a dev build.
export default async (page, api) => {
  const lang = process.env.UIL_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uil-${lang}-${size.width}`;
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-late: ' + msg); console.log('[ui-late] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIL_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const T = (key, params) => js(`G.t(${JSON.stringify(key)}, ${JSON.stringify(params || null)})`);
  // an element's text is cut (an ellipsis shows) when its content is wider than its box
  const cut = (sel) => js(`[].filter.call(document.querySelectorAll(${JSON.stringify(sel)}), function (e) { return e.offsetParent && e.scrollWidth > e.clientWidth + 1; }).map(function (e) { return e.textContent; })`);
  const fits = (sel) => js(`(function () { var e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 'missing'; var r = e.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 ? '' : 'off screen ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(','); })()`);
  const fresh = async (opts) => {
    await js(`G.debug.play(); G.scenarios.startSandbox(Object.assign({ style: 'plains', size: 48, seed: 9, noMoney: false, allUnlocked: true }, ${JSON.stringify(opts || {})})); 1`);
    await api.frames(6);
    await js(`G.ui.closeAllWindows(); G.debug.speed(0); G.debug.lang('${lang}'); G.weather.setFixed('fair'); G.debug.zoom(1); G.debug.rot(0); 1`);
  };

  // ================================================================= trouble seen coming
  await fresh();
  const MONTH = await js(`G.C.DAYS_PER_MONTH * G.C.TICKS_PER_DAY`);
  await js(`G.finance.setCash(500000); 1`);
  // two months that cost $800 to run and take $200
  for (let m = 0; m < 2; m++) await js(`G.finance.spend(50000, 'wages'); G.finance.spend(30000, 'running'); G.finance.earn(20000, 'rides'); G.sim.step(${MONTH}); 1`);
  await js(`G.ui.invalidate(); 1`);
  await page.waitForTimeout(400); await api.frames(3);
  const o = await js(`G.economy.outlook()`);
  check(o && o.short && o.months >= 1, 'the last month was short: ' + JSON.stringify(o));
  await js(`G.ui.advisor.refresh(); 1`);
  const chip = (await js(`G.ui.advisor.current()`)).filter((c) => c.id === 'costs')[0];
  const m$ = (c) => js(`G.fmt.money(${c}, { whole: true })`);
  const costs$ = await m$(o.costs), income$ = await m$(o.income), net$ = await m$(-o.net);
  check(chip && chip.text === (await T('adv.costs')) && chip.tip.indexOf(costs$) >= 0 && chip.tip.indexOf(income$) >= 0 && chip.tip.indexOf(String(o.months)) >= 0,
    'the advisor shows "' + (await T('adv.costs')) + '" with the figures: ' + JSON.stringify(chip));
  check((await js(`!!document.querySelector('#advisor [data-adv="costs"]')`)) && (await fits('#advisor [data-adv="costs"]')) === '', 'its chip is in the status bar');
  const newsLine = await js(`(function () { var n = G.news.items().filter(function (n) { return n.key === 'econ.news.costsMonths'; }).pop(); return n ? G.news.text(n) : ''; })()`);
  check(newsLine.indexOf(costs$) >= 0 && newsLine.indexOf(income$) >= 0 && newsLine.indexOf(String(o.months)) >= 0, 'the news line has the figures: ' + newsLine);
  await shot('costs-chip');
  // the chip opens the finance window, which says how long the cash lasts
  await page.locator('#advisor [data-adv="costs"]').click();
  await api.frames(4);
  const runway = await js(`(document.querySelector('#win-finance .econ-runway') || {}).textContent || ''`);
  check(runway === (await T('econ.runway', { months: o.months, net: net$ })) + (lang === 'zh' ? '' : ' ') + (await T('econ.runway.costs', { costs: costs$, income: income$ })), 'the finance window: ' + runway);
  check((await fits('#win-finance')) === '', 'the finance window fits the page');
  check((await js(`(function () { var e = document.querySelector('#win-finance .econ-runway'); return e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= document.querySelector('#win-finance').getBoundingClientRect().right; })()`)), 'the line wraps inside the window');
  await shot('finance-runway');
  // the same losses in a rich park: cash for years, so no chip, and the line of the finance window is not red
  const poorCash = await js(`G.finance.cash()`);
  await js(`G.finance.setCash(10000000); G.ui.invalidate(); G.ui.advisor.refresh(); 1`);
  await page.waitForTimeout(300); await api.frames(3);
  const rich = await js(`(function () { var o = G.economy.outlook(), e = document.querySelector('#win-finance .econ-runway'); return { months: o.months, warn: o.warn, chips: document.querySelectorAll('#advisor [data-adv="costs"]').length, line: e.textContent, red: e.style.color !== '' }; })()`);
  check(rich.months > 100 && !rich.warn && rich.chips === 0, 'a park with cash for ' + rich.months + ' months gets no chip');
  check(rich.line.indexOf(String(rich.months)) >= 0 && !rich.red, 'the finance window still says how long the cash lasts, not in red: ' + rich.line);
  await js(`G.finance.setCash(${poorCash}); G.ui.invalidate(); G.ui.advisor.refresh(); 1`);
  await page.waitForTimeout(300); await api.frames(3);
  check((await js(`document.querySelectorAll('#advisor [data-adv="costs"]').length`)) === 1, 'with little cash the chip is back');
  // a month that pays its way: the chip and the line go
  await js(`G.finance.earn(200000, 'admission'); G.sim.step(${MONTH}); G.ui.invalidate(); G.ui.advisor.refresh(); 1`);
  await page.waitForTimeout(400); await api.frames(3);
  check((await js(`document.querySelectorAll('#advisor [data-adv="costs"]').length`)) === 0, 'the chip goes when a month pays its way');
  check((await js(`getComputedStyle(document.querySelector('#win-finance .econ-runway')).display`)) === 'none', 'and so does the line');
  await js(`G.ui.closeAllWindows(); 1`);
  // ---- what holds the rating down: a chip that names it, and the same sentence on the rating tab
  // (thirty thirsty guests among a hundred, given to the park's inputs for the length of the check)
  await js(`(function () { var P = G.park, old = P.inputs; window.__inputs = old; window.__guests = G.state.park.guests; G.state.park.guests = 100;
    P.inputs = function () { var i = old(); i.guests = 100; i.thirsty = 30; i.litter = 0; return i; }; G.ui.advisor.refresh(); })(); 1`);
  const rchip = (await js(`G.ui.advisor.current()`)).filter((c) => c.id === 'rating')[0];
  const thirstTip = await T('park.adv.thirsty.tip', { n: 48 });
  check(rchip && rchip.text === (await T('adv.rating', { what: await T('park.adv.thirsty') })) && rchip.tip === thirstTip, 'a chip names what holds the rating down: ' + JSON.stringify(rchip));
  check((await fits('#advisor [data-adv="rating"]')) === '' && (await cut('#advisor [data-adv="rating"] span')).length === 0, 'the chip is in the status bar, whole');
  await page.locator('#advisor [data-adv="rating"]').click();
  await api.frames(4);
  const advLine = await js(`(function () { var e = document.querySelector('#win-park [data-park-advice]'), w = document.querySelector('#win-park'); if (!e) return null;
    var r = e.getBoundingClientRect(), q = w.getBoundingClientRect(); return { text: e.textContent, inside: r.left >= q.left && r.right <= q.right + 0.5 && r.bottom <= q.bottom + 0.5 && e.scrollWidth <= e.clientWidth + 1 }; })()`);
  check(advLine && advLine.text === thirstTip && advLine.inside, 'a click opens the rating tab, which says the same inside its window: ' + JSON.stringify(advLine));
  check((await fits('#win-park')) === '', 'the park window fits the page');
  await shot('rating-advice');
  await js(`G.park.inputs = window.__inputs; G.state.park.guests = window.__guests; G.ui.advisor.refresh(); G.ui.closeAllWindows(); 1`);
  check((await js(`G.ui.advisor.current().filter(function (c) { return c.id === 'rating'; }).length`)) === 0, 'no such chip in a park without guests');
  // the staff window names the wage of each job before anybody is hired
  if (await js(`!!(G.staff && G.staff.ui && G.staff.ui.openList)`)) {
    await js(`G.staff.ui.openList(); 1`);
    await api.frames(4);
    const wage = await js(`G.t('staff.perMonth', { amount: G.fmt.money(G.staff.wage('handyman')) })`);
    const text = await js(`(function () { return [].map.call(document.querySelectorAll('[id^="win-"]'), function (e) { return e.innerText; }).join(' '); })()`);
    check(text.indexOf(wage) >= 0, 'the staff window shows the monthly wage before hiring (' + wage + ')');
    await shot('staff-wage');
    await js(`G.ui.closeAllWindows(); 1`);
  }

  // ================================================================= late money sinks
  await fresh();
  const park = await js(`(function () {
    var e = G.paths.entrances()[0], M = G.map, z = M.minZ(e.x, e.y - 2);
    M.setOwnershipRect(2, 2, M.W - 3, e.y - 1, 1);
    G.terrain.clear({ x0: 2, y0: 2, x1: M.W - 3, y1: e.y - 1 }, { free: true });
    M.batch(function () { for (var y = e.y - 16; y < e.y; y++) for (var x = e.x - 12; x <= e.x + 12; x++) { M.water[y * M.W + x] = 0; M.setShape(x, y, z, 0, { force: true }); } });
    for (var y = e.y - 12; y < e.y; y++) G.paths.place({ x: e.x, y: y, style: 'tarmac' }, { free: true });
    var r = G.rides.build({ type: 'carousel', x: e.x + 2, y: e.y - 8, dir: 0 }, { free: true });
    G.finance.setCash(5000000);
    G.debug.cam(e.x, e.y - 8, z);
    return { e: e, z: z, ride: r.id, err: r.err || '' };
  })()`);
  check(park.ride, 'a carousel stands: ' + park.err);
  // ---- ride upgrades, in the ride window
  await js(`G.rides.ui.open(${park.ride}); 1`);
  await api.frames(4);
  const upTab = await js(`(function () { var id = Object.keys(G.ui.windows).filter(function (k) { return /^ride/.test(k); })[0], w = id && G.ui.getWindow(id);
    if (!w) return 'no window: ' + Object.keys(G.ui.windows).join(); w.setTab('up'); return 'tab up of ' + id; })()`);
  check(/^tab/.test(upTab), 'the ride window has a tab of upgrades: ' + upTab);
  await api.frames(4);
  const rows = await js(`[].map.call(document.querySelectorAll('[data-upgrade]'), function (r) { var b = r.querySelector('button'), box = r.getBoundingClientRect(), w = r.closest('[id^="win-"]').getBoundingClientRect();
    return { id: r.getAttribute('data-upgrade'), text: r.innerText, btn: b.innerText, inside: box.right <= w.right + 0.5 && box.bottom <= innerHeight, cut: b.scrollWidth > b.clientWidth + 1 }; })`);
  check(rows.length === 3 && rows.every((r) => r.inside && !r.cut), 'three upgrades, each inside the window and uncut: ' + JSON.stringify(rows));
  for (const u of ['drive', 'lights', 'gates']) {
    const row = rows.filter((r) => r.id === u)[0], price = await js(`G.fmt.money(G.rides.upgradeCost(G.rides.get(${park.ride}), '${u}'), { whole: true })`);
    check(row.text.toLowerCase().indexOf((await T('ride.up.' + u)).toLowerCase()) >= 0 && row.text.indexOf('{') < 0 && row.btn.indexOf(price) >= 0, `${u}: "${row.text.replace(/\n/g, ' / ')}" for ${price}`);
  }
  check((await fits('[id^="win-ride"]')) === '', 'the ride window fits the page');
  await shot('ride-upgrades');
  const before = await js(`(function () { var q = G.rides.get(${park.ride}); G.rides.computeRatings(q); return { cash: G.finance.cash(), e: q.ratings.excitement, cap: G.rides.capacityPerMonth(q), rel: q.rel }; })()`);
  for (const u of ['drive', 'lights', 'gates']) { await page.locator(`[data-upgrade="${u}"] button`).click(); await api.frames(3); }
  const after = await js(`(function () { var q = G.rides.get(${park.ride}); return { cash: G.finance.cash(), e: q.ratings.excitement, cap: G.rides.capacityPerMonth(q), rel: q.rel, up: q.up }; })()`);
  check(after.up && after.up.drive && after.up.lights && after.up.gates && after.cash < before.cash && after.e > before.e && after.cap > before.cap && after.rel >= before.rel,
    'bought with three clicks: ' + JSON.stringify(before) + ' -> ' + JSON.stringify(after));
  const fitted = await js(`[].map.call(document.querySelectorAll('[data-upgrade] button'), function (b) { return b.innerText.trim() + (b.disabled ? ' (off)' : ''); })`);
  check(fitted.every((x) => x === (lang === 'zh' ? '已安装 (off)' : 'Fitted (off)')), 'the buttons say so: ' + fitted.join(', '));
  await js(`G.ui.closeAllWindows(); 1`);
  // ---- landmarks, in the scenery window
  // (select() opens the window on the tab of the piece, and moves an open window to it)
  await js(`G.scenery.ui.open('tree'); 1`);
  await api.frames(3);
  check((await js(`G.ui.getWindow('scenery').tab`)) === 'tree', 'the scenery window is on its tree tab');
  await js(`G.scenery.ui.select('landmark.beacon'); 1`);
  await api.frames(5);
  check((await js(`G.ui.getWindow('scenery').tab`)) === 'landmark', 'G.scenery.ui.select(id) switches to the tab of that piece');
  const lm = await js(`(function () { var w = document.querySelector('#win-scenery'), n = w.querySelector('.scn-landmark-note');
    var tabs = [].map.call(w.querySelectorAll('.win-tab'), function (t) { var r = t.getBoundingClientRect(), b = w.getBoundingClientRect(); return r.right <= b.right + 0.5 && r.width > 10; });
    return { note: n && n.offsetParent ? n.innerText : '', tabs: tabs, names: ['beacon', 'orrery', 'glasshouse'].map(function (k) { return G.t('scenery.item.landmark.' + k); }) }; })()`);
  check(lm.note && lm.note.indexOf('{') < 0 && lm.tabs.length >= 7 && lm.tabs.every(Boolean), 'the Landmarks tab is open and every tab fits: ' + JSON.stringify(lm));
  check((await fits('#win-scenery')) === '', 'the scenery window fits the page');
  await shot('landmarks-tab');
  // place the beacon with the mouse, well clear of the window
  const spot = await js(`(function () { var best = null; for (var dx = 4; dx <= 9; dx++) { var p = G.debug.screen(${park.e.x} + dx + 0.5, ${park.e.y} - 4 + 0.5, ${park.z}); var el = document.elementFromPoint(p.x, p.y); if (el && el.id === 'game') { best = { x: p.x, y: p.y, tx: ${park.e.x} + dx, ty: ${park.e.y} - 4 }; break; } } return best; })()`);
  check(spot, 'a free spot on screen for the landmark');
  const cash0 = await js(`G.finance.cash()`);
  await page.mouse.move(spot.x, spot.y); await api.frames(3);
  await shot('landmark-ghost');
  await page.mouse.down(); await page.mouse.up(); await api.frames(4);
  const placed = await js(`({ n: G.scenery.totals().landmarks, cash: G.finance.cash(), score: G.scenery.parkScore() })`);
  check(placed.n === 1 && cash0 - placed.cash === 480000 && placed.score > 0.5, 'the Skyrail Beacon is placed for $4,800 and lifts the park scenery: ' + JSON.stringify(placed));
  await page.keyboard.press('Escape'); await api.frames(3);
  for (const rot of [0, 1, 2, 3]) { await js(`G.debug.rot(${rot}); G.debug.cam(${spot.tx}, ${spot.ty}, ${park.z}); 1`); await api.frames(8); if (rot === 1) await shot('landmark-placed'); }
  await js(`G.debug.rot(0); G.ui.closeAllWindows(); 1`);

  // ================================================================= interface, small
  await fresh();
  const p4 = await js(`(function () {
    var e = G.paths.entrances()[0], M = G.map, z = M.minZ(e.x, e.y - 2), R = G.rides, out = { e: e, z: z, rides: {} };
    M.setOwnershipRect(2, 2, M.W - 3, e.y - 1, 1);
    G.terrain.clear({ x0: 2, y0: 2, x1: M.W - 3, y1: e.y - 1 }, { free: true });
    M.batch(function () { for (var y = e.y - 20; y < e.y; y++) for (var x = e.x - 14; x <= e.x + 14; x++) { M.water[y * M.W + x] = 0; M.setShape(x, y, z, 0, { force: true }); } });
    for (var y = e.y - 16; y < e.y; y++) G.paths.place({ x: e.x, y: y, style: 'tarmac' }, { free: true });
    [['drop', 2, -4], ['lookout', 2, -8], ['ferris', 2, -12], ['carousel', -4, -5], ['ship', -6, -10]].forEach(function (a) {
      var r = R.build({ type: a[0], x: e.x + a[1], y: e.y + a[2], dir: 0 }, { free: true });
      if (!r.ok) { out.err = a[0] + ':' + r.err; return; }
      var q = R.get(r.id);
      // huts on the street side, so that the rides can open
      var hx = a[1] > 0 ? q.x - 1 : q.x + q.w;
      R.placeHut({ id: q.id, role: 'entrance', x: hx, y: q.y }, { free: true }); R.placeHut({ id: q.id, role: 'exit', x: hx, y: q.y + q.h - 1 }, { free: true });
      for (var x = Math.min(hx, e.x); x <= Math.max(hx, e.x); x++) { G.paths.place({ x: x, y: q.y, style: 'tarmac' }, { free: true }); G.paths.place({ x: x, y: q.y + q.h - 1, style: 'tarmac' }, { free: true }); }
      out.rides[a[0]] = q.id;
    });
    G.debug.cam(e.x, e.y - 8, z);
    return out;
  })()`);
  check(!p4.err && Object.keys(p4.rides).length === 5, 'five rides stand: ' + (p4.err || ''));
  // ---- the status cell of the ride table carries a reason and is not cut
  await js(`(function () { var R = G.rides, q = R.get(${p4.rides.carousel}), s = R.get(${p4.rides.ship});
    R.setStatus({ id: q.id, status: 'open' }); R.setStatus({ id: s.id, status: 'open' });
    G.staff.hire({ type: 'mechanic' }, { free: true });
    R.breakDown(s);                                   // "Broken down · ..." with whatever the crew answers
    R.inspectNow({ id: q.id });                       // "Open · <name> is coming to inspect it."
    G.sim.step(40); R.ui.openList(); })()`);
  await api.frames(6);
  // (cut: wider than the cell, or a line more than it shows. Firefox counts the tall content box of a
  // Chinese glyph in scrollHeight, 3 px over a single line that is whole: a missing line is 12 px.)
  const cells = await js(`[].map.call(document.querySelectorAll('.wtb-row .wtb-c.wrap'), function (c) { var r = c.getBoundingClientRect(), row = c.parentNode.getBoundingClientRect();
    return { text: c.textContent, cut: c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 5, inRow: r.top >= row.top - 0.5 && r.bottom <= row.bottom + 0.5, lines: Math.round(r.height / 12) }; }).filter(function (c) { return c.text; })`);
  check(cells.length >= 5 && cells.filter((c) => c.text.indexOf(' · ') > 0).length >= 2, 'the status cells carry reasons: ' + JSON.stringify(cells.map((c) => c.text)));
  check(cells.every((c) => !c.cut && c.inRow), 'no status cell is cut, each inside its row: ' + JSON.stringify(cells.filter((c) => c.cut || !c.inRow)));
  check((await cut('.wtb-row .wtb-c')).length === 0, 'no cell of the ride table ends in an ellipsis: ' + JSON.stringify(await cut('.wtb-row .wtb-c')));
  await shot('ride-table');
  await js(`G.ui.closeAllWindows(); 1`);
  // ---- a thought that names a long ride, in the Guests tab
  const longName = lang === 'zh' ? '云霄乐园东区的老式旋转木马一号' : 'The Old Merry-Go-Round by the East Gate';
  const thoughtRows = await js(`(function () { var R = G.rides, q = R.get(${p4.rides.carousel}), GU = G.guests;
    R.rename({ id: q.id, name: ${JSON.stringify(longName)} });
    R.ui.open(q.id); G.ui.getWindow('ride:' + q.id).setTab('guests');
    if (!GU || !GU.aboutRide) return 'no guests module';
    // the longest thought about a ride, as the list words it
    var codes = (GU.RIDE_THOUGHTS || GU.rideThoughts || []).slice ? (GU.RIDE_THOUGHTS || GU.rideThoughts || []) : [];
    return { codes: codes.length }; })()`);
  await api.frames(4);
  const tl = await js(`(function () { var w = document.querySelector('[id^="win-ride"]'), list = w && w.querySelector('.w-list');
    if (!list) return null;
    // fill the list's rows with the longest thought there is about this ride, as the tab would
    var GU = G.guests, id = ${p4.rides.carousel}, texts = [], codes = Object.keys(G.i18n.tables.en).filter(function (k) { return k.indexOf('guest.th.') === 0 && G.i18n.tables.en[k].indexOf('{name}') >= 0; }).map(function (k) { return k.slice(9); });
    codes.forEach(function (c) { try { var s = G.tv(GU.thought([c, id, 0])); if (s && s !== c && s.indexOf(${JSON.stringify(longName)}) >= 0) texts.push(s); } catch (e) {} });
    texts.sort(function (a, b) { return b.length - a.length; });
    var row = document.createElement('div'); row.className = 'w-list-row wrap'; row.style.height = '30px'; row.textContent = '12 \u00d7 ' + (texts[0] || '');
    list.firstChild.appendChild(row);
    var out = { text: row.textContent, n: texts.length, cut: row.scrollHeight > row.clientHeight + 1 || row.scrollWidth > row.clientWidth + 1, wrap: getComputedStyle(row).whiteSpace };
    row.remove();
    return out; })()`);
  check(tl && tl.wrap === 'normal', 'the thoughts of the Guests tab are a list of two-line rows');
  if (tl && tl.n) check(!tl.cut, 'the longest thought that names "' + longName + '" is not cut: ' + tl.text);
  else console.log('[ui-late] note: no thought text could be made for the probe (' + JSON.stringify(thoughtRows) + '): only the row style was checked');
  await shot('guests-tab');
  await js(`G.ui.closeAllWindows(); 1`);
  // ---- a tower is whole in its window at half size
  for (const name of ['drop', 'lookout', 'ferris']) {
    await js(`G.rides.ui.open(${p4.rides[name]}); 1`);
    await api.frames(6);
    const v = await js(`(function () { var w = document.querySelector('[id^="win-ride"]'), wrap = w.querySelector('.w-viewport-wrap'), view = wrap.view, q = G.rides.get(${p4.rides[name]}), type = G.rides.typeOf(q), c = G.rides.centre(q);
      var top = view.worldToScreen(c.x, c.y, q.z + type.height), foot = view.worldToScreen(q.x + q.w, q.y + q.h, q.z);
      return { zoom: view.zoom, h: wrap.firstChild.clientHeight, top: Math.round(top.y), foot: Math.round(foot.y) }; })()`);
    check(v.zoom >= 0.5 && v.top >= 0 && v.foot <= v.h, name + ' is whole at zoom ' + v.zoom + ' in a view of ' + v.h + ' px: top ' + v.top + ', foot ' + v.foot);
    check((await fits('[id^="win-ride"]')) === '', 'its window fits the page');
    if (name === 'drop') await shot('tower-window');
    await js(`G.ui.closeAllWindows(); 1`);
  }
  // ---- the catalogue marks what a height limit forbids
  await js(`G.state.scenarios.rules = Object.assign({}, G.state.scenarios.rules, { maxHeight: 25 }); G.rides.ui.openNew ? G.rides.ui.openNew('thrill') : G.ui.openWindow && 0; 1`);
  await api.frames(4);
  const forb = await js(`(function () { var w = G.ui.getWindow('ride.new'); if (!w) return null; var out = {};
    ['gentle', 'thrill'].forEach(function (tab) { w.setTab(tab); out[tab] = [].map.call(w.el.querySelectorAll('[data-forbidden]'), function (c) { return c.innerText.split(String.fromCharCode(10)).join(' / '); }); });
    out.expect = G.rides.types().filter(function (d) { return d.kind !== 'tracked' && d.height > 25 && (d.category === 'gentle' || d.category === 'thrill') && G.content.available('ride', d.id); }).length;
    out.cut = [].filter.call(w.el.querySelectorAll('[data-forbidden] span'), function (e) { return e.scrollWidth > e.clientWidth + 1; }).length;
    return out; })()`);
  check(forb && forb.gentle.length + forb.thrill.length === forb.expect && forb.expect >= 3 && !forb.cut, 'the catalogue marks the rides taller than the limit: ' + JSON.stringify(forb));
  const tall = await T('ride.new.tooTall');
  check(forb.thrill.concat(forb.gentle).every((t) => t.indexOf(tall) >= 0), 'each says "' + tall + '"');
  const fb = await js(`(function () { var c = G.ui.getWindow('ride.new').el.querySelector('[data-forbidden]'), r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await page.mouse.move(fb.x - 30, fb.y); await page.mouse.move(fb.x, fb.y);
  await api.frames(3);
  const why = await js(`(document.querySelector('.ride-new-forbidden') || {}).textContent || ''`);
  check(why && why.indexOf('{') < 0 && why.indexOf('20') >= 0, 'the detail panel says why: ' + why);
  await shot('catalogue-height');
  await js(`delete G.state.scenarios.rules.maxHeight; G.ui.closeAllWindows(); 1`);
  // ---- a water piece on a drained bed is drawn dry in its inspect window
  const dry = await js(`(function () { var e = G.paths.entrances()[0], M = G.map, x = e.x - 10, y = e.y - 4, z = ${p4.z};
    M.batch(function () { for (var j = y - 1; j <= y + 1; j++) for (var i = x - 1; i <= x + 1; i++) { M.setShape(i, j, z - 2, 0, { force: true }); M.water[j * M.W + i] = z; } });
    var r = G.scenery.place({ id: 'water.jet', x: x, y: y }, { free: true });
    if (!r.ok) return { err: r.err };
    var el = M.elementsAt(x, y).filter(function (q) { return q.t === 'scenery'; })[0];
    function pic() { G.scenery.ui.inspect(x, y, el); G.ui.refresh(); var cv = document.querySelector('[id^="win-scenery"] canvas'); return cv ? cv.toDataURL() : ''; }
    var wet = pic(), wetNote = (document.querySelector('.scn-insp-dry') || {}).textContent;
    G.ui.closeAllWindows();
    M.batch(function () { for (var j = y - 1; j <= y + 1; j++) for (var i = x - 1; i <= x + 1; i++) M.water[j * M.W + i] = 0; });
    M.touch ? M.touch(x - 1, y - 1, x + 1, y + 1) : 0;
    var dryPic = pic();
    return { wet: wet.length, dry: dryPic.length, differ: wet !== dryPic, wetNote: wetNote, note: (document.querySelector('.scn-insp-dry') || {}).textContent }; })()`);
  check(dry && !dry.err && dry.differ && !dry.wetNote && dry.note === (await T('scenery.insp.dry')), 'the inspect window draws the jet dry on a drained bed and says so: ' + JSON.stringify(dry));
  await api.frames(3);
  await shot('inspect-dry');
  await js(`G.ui.closeAllWindows(); 1`);

  // ================================================================= fences that are fences
  // the street of this park runs north from the entrance: the edge between two of its tiles
  const st = await js(`(function () { var e = G.paths.entrances()[0]; G.debug.rot(0); G.debug.zoom(2); G.debug.cam(e.x, e.y - 14, ${p4.z});
    var E = [0, 1, 2, 3].filter(function (k) { return G.DX[k] === 0 && G.DY[k] === -1; })[0];
    return { x: e.x, y: e.y - 14, e: E, walls: G.map.elementsAt(e.x, e.y - 14).filter(function (o) { return o.t === 'scenery.wall'; }).length }; })()`);
  await api.frames(8);
  const edge = await js(`(function () { var p = G.debug.screen(${st.x} + 0.5, ${st.y} + 0.06, ${p4.z}); var el = document.elementFromPoint(p.x, p.y); return { x: p.x, y: p.y, on: el && el.id }; })()`);
  check(edge.on === 'game', 'the edge between two street tiles is on screen');
  const tryPiece = async (id) => {
    await js(`G.scenery.ui.select('${id}'); 1`);
    await api.frames(3);
    const w = await js(`(function () { var r = document.querySelector('#win-scenery').getBoundingClientRect(); return { r: r.right, b: r.bottom }; })()`);
    if (edge.x < w.r + 8 && edge.y < w.b + 8) throw new Error('ui-late: the scenery window covers the edge');
    await page.mouse.move(edge.x + 40, edge.y + 40); await page.mouse.move(edge.x, edge.y); await api.frames(4);
    const tipText = await js(`(document.getElementById('tooltip-tool') || {}).innerText || ''`);
    await page.mouse.down(); await page.mouse.up(); await api.frames(4);
    const n = await js(`G.map.elementsAt(${st.x}, ${st.y}).concat(G.map.elementsAt(${st.x}, ${st.y} - 1)).filter(function (o) { return o.t === 'scenery.wall'; }).map(function (o) { return o.k; })`);
    return { tip: tipText, walls: n };
  };
  const fenceTry = await tryPiece('fence.timber');
  check(fenceTry.walls.length === 0 && fenceTry.tip.indexOf(await T('scenery.err.acrossPath')) >= 0, 'a fence across the street is refused and the pointer says why: ' + JSON.stringify(fenceTry));
  await shot('fence-refused');
  const archTry = await tryPiece('hedge.arch');
  check(archTry.walls.length === 1 && archTry.walls[0] === 'hedge.arch', 'an arch across the street stands: ' + JSON.stringify(archTry));
  await page.keyboard.press('Escape'); await api.frames(3);
  await shot('arch-across');
  await js(`G.ui.closeAllWindows(); G.debug.zoom(1); 1`);

  check((await js(`G.errors.count`)) === 0, 'no game errors: ' + (await js(`G.errors.last`)));
};
