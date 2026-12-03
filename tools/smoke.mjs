// Browser smoke test for tools/shot.mjs (exits non-zero with --strict):
//   node build.mjs --release --out .tmp/x/index.html
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/smoke.mjs
// Boots the page and goes through the shell with real mouse and keyboard
// input: title pages, a tool with its window (the tool rule), refusals,
// windows, shortcuts, the status bar, language, saving, dialogs, drawing
// order. It runs against the release build (no example module); with a dev
// build the example feature is checked as well.
//   SMOKE_OUT=dir   where the two screenshots go (default .tmp/shots)
export default async (page, api) => {
  const check = (cond, msg) => { if (!cond) throw new Error('smoke: ' + msg); console.log('[smoke] ok  ' + msg); };
  const js = (code) => api.evalJs(code);
  const out = process.env.SMOKE_OUT || '.tmp/shots';
  const size = page.viewportSize();
  const hasExample = await js(`typeof G.debug.example === 'function'`);
  const hasScenarios = await js(`!!(G.scenarios && G.scenarios.ui)`);

  check(await js(`G.ready === true && G.ui.title.visible === true`), 'boots to the title screen');

  // The title screen must never write a save: the park behind it is a demo.
  await js(`G.save.suspended = false; G.park.setName('Keep me'); G.save.toSlot('auto'); G.save.suspended = true; G.park.setName('demo')`);
  // The demo park may already have run a tick or two: compare with the slot as written.
  const kept = await js(`G.save.slots().map(function (s) { return s.slot + ':' + s.park + ':' + s.tick; }).join()`);
  await page.keyboard.press('Control+s');
  await page.keyboard.press('4');
  await js(`G.debug.ff(2300)`);
  check((await js(`G.save.slots().map(function (s) { return s.slot + ':' + s.park + ':' + s.tick; }).join()`)) === kept && /^auto:Keep me:\d+$/.test(kept), 'an autosave survives a month on the title screen');
  check((await js(`G.sim.speed`)) === 1, 'shortcuts are off on the title screen');
  // Backspace is never the browser's "back" (WebKit leaves the page on it): not on the title
  // screen, where no shortcut runs, nor on a focused dropdown
  const url0 = page.url();
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
  check(page.url() === url0 && (await js(`G.ui.title.visible`)), 'Backspace on the title screen stays on the page');
  await js(`(function () { var d = document.createElement('select'); d.id = 'smoke-bs'; d.innerHTML = '<option>a</option><option>b</option>'; document.body.appendChild(d); d.focus(); return 1; })()`);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
  check(page.url() === url0 && (await js(`(function () { var d = document.getElementById('smoke-bs'); d.remove(); return !!G.ready; })()`)), 'Backspace on a focused dropdown stays on the page');
  await js(`G.save.suspended = false; G.save.deleteSlot('auto'); G.save.suspended = true`);

  if (hasScenarios) {
    // Escape backs out of every title page.
    for (const pg of ['help', 'pick', 'sandbox', 'load']) {
      await js(`G.scenarios.ui.go('${pg}'); 1`);
      await api.frames(2);
      await page.keyboard.press('Escape');
      await api.frames(2);
      check((await js(`G.scenarios.ui.page()`)) === 'main' && (await js(`G.ui.title.visible`)), 'Escape leaves the title page "' + pg + '"');
    }
    // A locked scenario says how to unlock it.
    await js(`G.scenarios.ui.go('pick'); 1`);
    await api.frames(2);
    const locked = await js(`(function () { var l = G.scenarios.list().filter(function (d) { return !G.scenarios.profile.isUnlocked(d.id); })[0]; return l ? l.id : null; })()`);
    if (locked) {
      await page.click(`[data-scn="${locked}"]`);
      await api.frames(2);
      const how = await js(`(function () { var e = document.querySelector('.scn-howto'); return e ? e.textContent : ''; })()`);
      // the text of either count, in the language the game runs in
      const needs = await js(`[G.t('scn.ui.needs1'), G.t('scn.ui.needs', { n: 2 }).split('2')[0]]`);
      check(needs.some((t) => how.indexOf(t) === 0) && (await js(`!document.querySelector('.scn-start')`)), 'a locked scenario explains how to unlock it: ' + how);
    }
    // The cheat: "unlockall" typed blind on the picker opens every scenario, and nowhere else.
    if (locked) {
      await js(`G.scenarios.ui.go('main'); 1`);
      await api.frames(2);
      await page.keyboard.type('unlockall');
      await api.frames(2);
      check((await js(`G.scenarios.profile.lockedNow().length`)) > 0, 'the cheat does nothing on the main title page');
      await js(`G.scenarios.ui.go('pick'); 1`);
      await api.frames(2);
      await page.keyboard.type('unlockal');
      await api.frames(2);
      check((await js(`G.scenarios.profile.lockedNow().length`)) > 0 && (await js(`document.querySelectorAll('.scn-item.locked').length`)) > 0, 'eight of its nine letters open nothing');
      await page.keyboard.type('unlockall');
      await api.frames(3);
      check((await js(`G.scenarios.profile.lockedNow().length`)) === 0 && (await js(`G.scenarios.ui.page()`)) === 'pick' && (await js(`document.querySelectorAll('.scn-item.locked').length`)) === 0 && (await js(`document.querySelectorAll('.scn-item').length`)) === (await js(`G.scenarios.list().length + G.scenarios.list('manage').length`)),      // (the tiers and the management scenarios under them)
        'typing "unlockall" on the picker unlocks every scenario and the page shows it');
      await page.click(`[data-scn="${locked}"]`);
      await api.frames(2);
      check(await js(`!!document.querySelector('.scn-start') && !document.querySelector('.scn-howto')`), 'the scenario that was locked can be started');
      await js(`G.scenarios.profile.unlockAll(false); 1`);
    }
    // The sandbox page: one label format for every map size.
    await js(`G.scenarios.ui.go('sandbox'); 1`);
    await api.frames(2);
    const sizes = await js(`[].map.call(document.querySelectorAll('.scn-form select')[1].options, function (o) { return o.textContent; })`);
    check(sizes.length === 4 && (sizes.every((s) => /^\S+ \(\d+ × \d+\)$/.test(s)) || sizes.every((s) => /^\S+（\d+ × \d+）$/.test(s))), 'map sizes share one label format: ' + sizes.join(' | '));
  }
  await page.click(hasScenarios ? '.scn-start .w-btn' : '.title-buttons .w-btn:nth-child(1)');
  await api.frames(3);
  check(await js(`!G.ui.title.visible && G.state.map.w === 64`), 'new sandbox starts');
  check(await js(`document.querySelector('[data-sb="cash"]').textContent`) === '$10,000.00', 'status bar shows cash');

  // ------------------------------------------------ a tool and its window
  await js(`G.debug.newSandbox({seed: 7}); G.debug.speed(0); G.debug.zoom(1); G.debug.rot(0); G.ui.closeAllWindows(); 1`);
  const e = await js(`G.paths.entrances()[0]`);
  check(e && e.dir === 2, 'the sandbox has a park entrance');
  await js(`G.debug.cam(${e.x} + 1, ${e.y} + 6, ${e.z}); 1`);
  await api.frames(3);
  await page.keyboard.press('p');
  await api.frames(2);
  check(await js(`G.tools.isActive('paths') && !!G.ui.getWindow('paths')`), 'P starts the path tool with its window');
  const pw = await js(`(function () { var r = document.getElementById('win-paths').getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; })()`);
  check(pw.l <= 12 || pw.r >= size.width - 12, 'a new window opens at the side of the page, not over the building area: ' + JSON.stringify(pw));
  // first free tile of the street behind the gate
  const free = await js(`(function () { for (var y = ${e.y} + 1; y < ${e.y} + 14; y++) if (!G.paths.at(${e.x}, y)) return y; return -1; })()`);
  const p = await js(`G.debug.screen(${e.x} + 0.5, ${free} + 0.5)`);
  await page.mouse.move(p.x, p.y);
  await api.frames(3);
  const tip = await js(`document.getElementById('tooltip-tool').textContent`);
  check(/^\$\d+\.\d\d$/.test(tip), 'the cost follows the cursor: ' + tip);
  const cash = await js(`G.finance.cash()`);
  await page.mouse.click(p.x, p.y);
  await api.frames(2);
  check((await js(`G.finance.cash()`)) === cash - Math.round(parseFloat(tip.slice(1)) * 100) && (await js(`!!G.paths.at(${e.x}, ${free})`)), 'a click builds and charges the price shown');
  // A refused action says why, beside the pointer.
  // (a dry tile outside the park that is on screen, clear of the window and the bars)
  const off = await js(`(function () {
    var m = G.state.map, best = null;
    for (var y = 1; y < m.h - 1; y++) for (var x = 1; x < m.w - 1; x++) {
      if (m.own[y * m.w + x] === G.C.OWN_OWNED || G.map.waterZ(x, y) > G.map.minZ(x, y) || !G.map.isFlat(x, y)) continue;
      var q = G.debug.screen(x + 0.5, y + 0.5);
      if (q.x < 400 || q.x > ${size.width} - 340 || q.y < 120 || q.y > ${size.height} - 140) continue;
      var el = document.elementFromPoint(q.x, q.y);
      if (!el || el.id !== 'game') continue;
      var t = G.debug.at(q.x, q.y).tile;
      if (t && t.x === x && t.y === y) { best = q; best.tx = x; best.ty = y; return best; }
    }
    return null; })()`);
  if (off) {
    await page.mouse.move(off.x, off.y);
    await api.frames(3);
    await page.mouse.click(off.x, off.y);
    await api.frames(2);
    // the tool's label at the pointer already gives the reason: it jumps, and nothing says it a second time
    const said = await js(`(function () { var t = document.getElementById('tooltip-tool'), r = t.getBoundingClientRect(); return { text: t.textContent, cls: t.className, dx: Math.round(r.left - ${off.x}), dy: Math.round(r.top - ${off.y}), notes: document.querySelectorAll('.cursor-note').length, toasts: document.querySelectorAll('.toast-error').length }; })()`);
    check(said.text.length > 3 && /tt-error/.test(said.cls) && /tt-flash/.test(said.cls) && Math.abs(said.dx) < 60 && Math.abs(said.dy) < 60, 'a refused click says why beside the pointer: ' + JSON.stringify(said));
    check(said.toasts === 0 && said.notes === 0, 'and not a second time elsewhere');
    // a refusal that no tool label explains appears as a note at the pointer
    await js(`G.ui.toastResult(G.fail('err.noMoney')); 1`);
    await api.frames(2);
    const note = await js(`(function () { var n = document.querySelector('.cursor-note'); if (!n) return null; var r = n.getBoundingClientRect(); return { text: n.textContent, dx: Math.round(r.left - ${off.x}), dy: Math.round(r.bottom - ${off.y}), toasts: document.querySelectorAll('.toast-error').length }; })()`);
    check(note && note.text === (await js(`G.t('err.noMoney')`)) && Math.abs(note.dx) < 60 && Math.abs(note.dy) < 60 && note.toasts === 0, 'any other refusal is a note at the pointer: ' + JSON.stringify(note));
  } else console.log('[smoke] --  no land outside the park in view: refusal check skipped');
  // The tool rule: Escape ends the tool together with its window.
  await page.keyboard.press('Escape');
  await api.frames(2);
  check(await js(`G.tools.active === null && !G.ui.getWindow('paths')`), 'Escape cancels the tool and closes its window');
  check(await js(`!document.querySelector('[data-tb="paths"]').classList.contains('active')`), 'and its toolbar button goes out');
  // Another tool taking over closes the first tool's window as well.
  await page.keyboard.press('p');
  await api.frames(2);
  await page.keyboard.press('l');
  await api.frames(2);
  check(await js(`G.tools.isActive('terrain.land') && !!G.ui.getWindow('terrain') && !G.ui.getWindow('paths')`), 'a second tool replaces the first tool and its window');
  check((await js(`document.querySelectorAll('#toolbar [data-group="build"] .tb-btn.active').length`)) === 1, 'only one build button is lit');
  // Tools of one window share it.
  await page.click('[data-tb="terrain.water"]');
  await api.frames(2);
  check(await js(`G.tools.isActive('terrain.water') && !!G.ui.getWindow('terrain')`), 'switching between the tools of one window keeps it open');
  // A right-click ends the tool like Escape; closing the window ends the tool.
  await page.mouse.click(Math.round(size.width / 2), Math.round(size.height / 2), { button: 'right' });
  await api.frames(2);
  check(await js(`G.tools.active === null && !G.ui.getWindow('terrain')`), 'a right-click cancels the tool and closes its window');
  await page.keyboard.press('p');
  await api.frames(2);
  await page.click('#win-paths .win-close');
  await api.frames(2);
  check(await js(`G.tools.active === null`), 'closing the window ends its tool');
  // With no tool active Escape closes the front window, one at a time.
  await page.keyboard.press('f');
  await page.keyboard.press('k');
  await api.frames(2);
  check((await js(`Object.keys(G.ui.windows).length`)) === 2, 'F and K open the finance and park windows');
  await page.waitForTimeout(450);
  const two = await js(`['finance', 'park'].map(function (id) { var r = G.ui.getWindow(id).el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }; })`);
  const atEdge = (w) => w.l <= 12 || w.r >= size.width - 12;
  const apart = two[0].r <= two[1].l || two[1].r <= two[0].l || two[0].b <= two[1].t || two[1].b <= two[0].t;
  check(atEdge(two[0]) && atEdge(two[1]) && apart, 'both stand at an edge of the page, clear of each other, and stay there: ' + JSON.stringify(two));
  await page.keyboard.press('Escape');
  await api.frames(1);
  check((await js(`Object.keys(G.ui.windows).join()`)) === 'finance', 'Escape closes the front window');
  await page.keyboard.press('Escape');
  await api.frames(1);
  check((await js(`Object.keys(G.ui.windows).length`)) === 0, 'and then the next one');

  // A window opens again where the player left it (for this session).
  await page.keyboard.press('f');
  await api.frames(2);
  const h0 = await page.locator('#win-finance .win-head').boundingBox();
  await page.mouse.move(h0.x + 90, h0.y + 14);
  await page.mouse.down();
  await page.mouse.move(h0.x + 90 + 310, h0.y + 14 + 130, { steps: 6 });
  await page.mouse.up();
  await api.frames(2);
  const h1 = await page.locator('#win-finance .win-head').boundingBox();
  check(Math.abs(h1.x - h0.x - 310) <= 2 && Math.abs(h1.y - h0.y - 130) <= 2, 'a window is dragged by its head');
  await page.keyboard.press('Escape');
  await api.frames(2);
  await page.keyboard.press('f');
  await api.frames(2);
  const h2 = await page.locator('#win-finance .win-head').boundingBox();
  check(Math.abs(h2.x - h1.x) <= 1 && Math.abs(h2.y - h1.y) <= 1, 'and opens again where it was left: ' + JSON.stringify([Math.round(h2.x), Math.round(h2.y)]));
  await page.keyboard.press('Escape');
  await api.frames(2);

  // A multi-tile object and picking.
  const ride = await js(`(function () {
    var types = G.rides.types ? G.rides.types() : [], id = G.rides.type('carousel') ? 'carousel' : (types[0] && types[0].id);
    for (var y = ${e.y} + 3; y < ${e.y} + 20; y++) for (var x = ${e.x} + 2; x < ${e.x} + 16; x++) {
      var r = G.rides.build({ type: id, x: x, y: y, dir: 0 }, { free: true });
      if (r.ok) { var q = G.rides.get(r.id); G.debug.cam(q.x + q.w / 2, q.y + q.h / 2, q.z); return { id: r.id, x: q.x, y: q.y, w: q.w, h: q.h, z: q.z }; }
    }
    return null; })()`);
  check(ride && ride.w >= 2, 'a ride is built: ' + JSON.stringify(ride));
  await api.frames(3);
  const rp = await js(`G.debug.screen(${ride.x} + ${ride.w} / 2, ${ride.y} + ${ride.h} / 2, ${ride.z} + 2)`);
  const hit = await js(`G.debug.at(${rp.x}, ${rp.y}).pick`);
  check(hit && hit.type === 'element' && hit.t === 'ride', 'picking hits the ride: ' + JSON.stringify(hit));
  await page.mouse.click(rp.x, rp.y);
  await api.frames(3);
  check(await js(`!!G.ui.getWindow('ride:${ride.id}')`), 'a click on the ride opens its window');
  await js(`G.ui.closeAllWindows(); 1`);

  if (hasExample) {
    // Dev build: the example feature (toolbar button, window, tool).
    await js(`G.debug.example(true); 1`);
    await api.frames(3);
    await page.click('[data-tb="example"]');
    await page.click('#win-example .w-tabs .w-tab:nth-child(2)');
    check(await js(`G.tools.isActive('ex.build')`), 'example: the tool activates from the window');
    await page.keyboard.press('Escape');
    await api.frames(2);
    check(await js(`G.tools.active === null && !G.ui.getWindow('example')`), 'example: Escape ends the tool and its window');
    await js(`G.debug.example(false); 1`);
  }

  // ----------------------------------------------------- toolbar and HUD
  const tips = await js(`(function () {
    var out = [];
    [].forEach.call(document.querySelectorAll('#toolbar .tb-btn'), function (b) {
      if (b.style.display === 'none') return;
      out.push({ id: b.getAttribute('data-tb'), tip: G.ui.str(b._tip), key: b._tipKey ? b._tipKey() : '' });
    });
    return out; })()`);
  check(tips.length > 15 && tips.every((t) => t.tip && t.tip.length > 1), 'every toolbar button has a name: ' + tips.length);
  const keyed = tips.filter((t) => t.key);
  check(keyed.length >= 17 && keyed.every((t) => !/[a-z]\b/.test(t.key.replace(/Space|Tab|Ctrl|Esc|Shift|Alt/g, ''))), 'shortcuts in tooltips are upper case: ' + keyed.map((t) => t.id + ' ' + t.key).join(', '));
  const tb = await page.locator('[data-tb="zoomIn"]').boundingBox();
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await page.waitForTimeout(600);
  check((await js(`(function () { var t = document.getElementById('tooltip'); return t.style.display + '|' + t.querySelector('span').textContent + '|' + [].map.call(t.querySelectorAll('.tip-key'), function (k) { return k.textContent; }).join(','); })()`)) === 'block|' + (await js(`G.t('tb.zoomIn')`)) + '|+,=', 'a tooltip shows the name and the keys');
  // Pause: a clear sign, and Space resumes.
  await js(`G.debug.speed(1); 1`);
  await page.mouse.move(Math.round(size.width / 2), Math.round(size.height / 2));
  await page.keyboard.press(' ');
  await api.frames(20);
  check(await js(`G.sim.speed === 0 && document.getElementById('paused').style.display !== 'none' && document.getElementById('paused').textContent === G.t('hud.paused')`), 'Space pauses and the Paused sign shows');
  await page.click('#paused');
  await api.frames(20);
  check(await js(`G.sim.speed === 1 && document.getElementById('paused').style.display === 'none'`), 'a click on the sign resumes');
  await js(`G.debug.speed(0); 1`);
  // Advisor: negative cash raises a warning in the status bar; clicking it opens the finances.
  await js(`G.finance.setCash(-5000); G.ui.advisor.refresh(); 1`);
  await api.frames(2);
  check((await js(`G.ui.advisor.current().map(function (w) { return w.id; }).join()`)).split(',').includes('cash'), 'the advisor warns about negative cash');
  await page.click('[data-adv="cash"]');
  await api.frames(2);
  check(await js(`!!G.ui.getWindow('finance')`), 'the warning opens the finance window');
  await js(`G.finance.setCash(1000000); G.ui.advisor.refresh(); G.ui.closeAllWindows(); 1`);
  check((await js(`G.ui.advisor.current().length`)) === 0, 'and goes away when the cause is gone');
  // News: the ticker shows a message and a click goes to its place.
  await js(`G.debug.cam(10, 10); G.news.post({ kind: 'bad', key: 'err.obstructed', focus: { x: ${ride.x} + 0.5, y: ${ride.y} + 0.5, z: ${ride.z} } }); 1`);
  await api.frames(3);
  check((await js(`document.getElementById('ticker').className`)).includes('show'), 'the ticker shows a new message');
  await page.click('#ticker');
  await api.frames(3);
  check(await js(`Math.abs(G.debug.view().x - (${ride.x} + 0.5)) < 0.6 && Math.abs(G.debug.view().y - (${ride.y} + 0.5)) < 0.6`), 'a click on the ticker goes to the place of the message');
  // Windows stay off the toolbar and the status bar.
  await page.keyboard.press('f');
  await api.frames(2);
  await js(`G.ui.getWindow('finance').moveTo(${Math.round(size.width / 2) - 200}, 5000); 1`);
  await api.frames(2);
  const fr = await js(`(function () { var w = document.getElementById('win-finance').getBoundingClientRect(), s = document.getElementById('statusbar').getBoundingClientRect(), t = document.getElementById('toolbar').getBoundingClientRect(); return { top: w.top, bottom: w.bottom, sb: s.top, tb: t.bottom }; })()`);
  check(fr.bottom <= fr.sb && fr.top >= fr.tb - 4, 'a window cannot be moved over the status bar or the toolbar: ' + JSON.stringify(fr));
  // The finance graph: a time axis and a read-out under the pointer.
  await js(`G.debug.ff(75 * 30 * 3); 1`);
  await page.locator('#win-finance .win-tab').nth(2).click();
  await api.frames(3);
  const cb = await page.locator('#win-finance canvas.w-chart').boundingBox();
  await page.mouse.move(cb.x + cb.width * 0.6, cb.y + cb.height * 0.5);
  await api.frames(3);
  const ci = await js(`document.querySelector('#win-finance canvas.w-chart').chartInfo()`);
  check(ci && ci.time === true && ci.n >= 12 && ci.hover > 0, 'the finance graph has a time axis and a read-out: ' + JSON.stringify(ci));
  await js(`G.ui.closeAllWindows(); 1`);
  // The loan interest is shown to the cent.
  await js(`G.economy.setTerms({ loan: 100000, rate: 5 }); G.economy.openWindow('summary'); 1`);
  await api.frames(3);
  const terms = await js(`document.querySelector('#win-finance .w-note').textContent`);
  check(/\$0\.\d[1-9]|\$0\.[1-9]\d/.test(terms) && !/\$0 a week/.test(terms), 'weekly interest of a small loan is not shown as $0: ' + terms);
  await js(`G.ui.closeAllWindows(); 1`);

  // The objective is on screen in a scenario and absent in a sandbox park.
  if (hasScenarios) {
    check(await js(`document.querySelector('[data-sb="goal"]').style.display === 'none'`), 'a sandbox park shows no objective in the status bar');
    await js(`G.scenarios.start(G.scenarios.list()[0].id, { force: true }); G.debug.speed(0); G.ui.closeAllWindows(); 1`);
    await api.frames(20);
    const goal = await js(`(function () { var e = document.querySelector('[data-sb="goal"]'); return e.style.display + '|' + e.textContent; })()`);
    check(/^\|(\d+ \/ \d+ guests · \d+ mo|游客 \d+ \/ \d+ · 剩 \d+ 个月)$/.test(goal), 'a scenario shows its first open goal and the time left: ' + goal);
    await page.click('[data-sb="goal"]');
    await api.frames(2);
    check(await js(`!!G.ui.getWindow('park') && G.ui.getWindow('park').tab === 'objective'`), 'and a click opens the objective tab');
    // the finance window: ledger pages back, the earners list opens a ride
    await js(`G.debug.ff(75 * 30 * 6); G.ui.closeAllWindows(); G.economy.openWindow('ledger'); 1`);
    await api.frames(3);
    const head = () => js(`[].map.call(document.querySelectorAll('#win-finance .w-label.soft'), function (e) { return e.textContent; }).join(',')`);
    const h0 = await head();
    await page.locator('#win-finance .econ-pager .w-ibtn').first().click();
    await api.frames(2);
    const h1 = await head();
    // (seven months on record: one step back shows the first four, and the last column is the year of the page)
    check(h0 !== h1 && /^(Mar Y1|第1年3月),/.test(h1) && /(Year 1|第1年)$/.test(h1) && h1.split(',').length === 5, 'the ledger pages back through the months: ' + h0 + ' -> ' + h1);
    await js(`G.debug.newSandbox({seed: 7}); G.debug.speed(0); G.ui.closeAllWindows(); 1`);
  }

  // View controls.
  for (const rot of [1, 2, 3, 0]) { await js(`G.debug.rot(${rot})`); await api.frames(2); }
  for (const zoom of [0.25, 0.5, 2, 1]) { await js(`G.debug.zoom(${zoom})`); await api.frames(2); }
  check((await js(`G.debug.perf().cells`)) > 0, 'renders at every rotation and zoom');
  // (the cells of the last zoom stand in until those of the new one are painted, a few a frame)
  for (let n = 0; n < 30 && (await js(`G.render.cellStats().caches`)) > 1; n++) await api.frames(4);
  check((await js(`G.render.cellStats().caches`)) === 1, 'terrain caches of other zooms and rotations are released');
  // Wheel: one notch, one zoom level; a trackpad scroll moves the view, a pinch zooms.
  await js(`G.debug.zoom(1); 1`);
  await page.mouse.move(Math.round(size.width / 2), Math.round(size.height / 2));
  // (Playwright's wheel is a notch of a mouse wheel in Chromium only; in
  // Firefox and WebKit it arrives in pixels with wheelDelta = -3 x delta,
  // which is what a trackpad sends. There the notch is an event in lines
  // with wheelDelta 120, the form a real wheel has in Firefox; a script
  // event would report wheelDelta = -delta.)
  const notch = async (dir) => {
    if (!api.browser || api.browser === 'chromium') return page.mouse.wheel(0, 100 * dir);
    return page.evaluate(([d, x, y]) => { var ev = new WheelEvent('wheel', { deltaY: 3 * d, deltaMode: 1, clientX: x, clientY: y, bubbles: true, cancelable: true }); Object.defineProperty(ev, 'wheelDeltaY', { value: -120 * d }); document.elementFromPoint(x, y).dispatchEvent(ev); }, [dir, Math.round(size.width / 2), Math.round(size.height / 2)]);
  };
  await notch(1);
  await api.frames(3);
  check((await js(`G.render.main.zoom`)) === 0.5, 'a wheel notch zooms out one level');
  await page.waitForTimeout(200);
  await notch(-1);
  await api.frames(3);
  check((await js(`G.render.main.zoom`)) === 1, 'and back in');
  const pan = await js(`(function () {
    var c = document.getElementById('game'), v = G.render.main, a = v.worldToScreen(30, 30, 0);
    for (var i = 0; i < 6; i++) c.dispatchEvent(new WheelEvent('wheel', { deltaX: 5, deltaY: 10, deltaMode: 0, clientX: 400, clientY: 300, bubbles: true, cancelable: true }));
    var b = v.worldToScreen(30, 30, 0);
    return { dx: Math.round(b.x - a.x), dy: Math.round(b.y - a.y), zoom: v.zoom }; })()`);
  check(pan.dx === -30 && pan.dy === -60 && pan.zoom === 1, 'two-finger scrolling moves the view: ' + JSON.stringify(pan));
  await page.waitForTimeout(250);
  const pinch = await js(`(function () {
    var c = document.getElementById('game'), v = G.render.main;
    for (var i = 0; i < 12; i++) c.dispatchEvent(new WheelEvent('wheel', { deltaY: -6, deltaMode: 0, ctrlKey: true, clientX: 400, clientY: 300, bubbles: true, cancelable: true }));
    return v.zoom; })()`);
  check(pinch === 2, 'a pinch (ctrl + wheel) zooms in one level: ' + pinch);
  // a mouse wheel on macOS: pixels (4.000244140625 a notch); WebKit adds wheelDelta = -3 x delta, like a pad
  await page.waitForTimeout(400);
  const macWheel = await js(`(function () { G.debug.zoom(1); var c = document.getElementById('game'), v0 = JSON.stringify(G.debug.view());
    var ev = new WheelEvent('wheel', { deltaY: 4.000244140625, deltaMode: 0, clientX: 400, clientY: 300, bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'wheelDeltaY', { value: -12 }); c.dispatchEvent(ev);
    var z = G.render.main.zoom; G.debug.zoom(1); return z; })()`);
  check(macWheel === 0.5, 'a macOS wheel notch reported in pixels zooms one level: ' + macWheel);
  await page.waitForTimeout(400);
  // the same wheel in Firefox on macOS: one line a notch, wheelDelta 48
  const lineWheel = await js(`(function () { G.debug.zoom(1); var c = document.getElementById('game');
    var ev = new WheelEvent('wheel', { deltaY: 1, deltaMode: 1, clientX: 400, clientY: 300, bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'wheelDeltaY', { value: -48 }); c.dispatchEvent(ev);
    var z = G.render.main.zoom; G.debug.zoom(1); return z; })()`);
  check(lineWheel === 0.5, 'a wheel notch of one line zooms one level: ' + lineWheel);
  await page.waitForTimeout(200);
  // Backspace with no tool and no text field must not be left to the browser (WebKit goes back a page on it).
  const bs = await page.evaluate(() => { var ev = new KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', bubbles: true, cancelable: true }); document.querySelector('canvas').dispatchEvent(ev); return { tool: !!G.tools.active, stopped: ev.defaultPrevented }; });
  check(!bs.tool && bs.stopped, 'Backspace with no tool is not the browser\'s Back: ' + JSON.stringify(bs));
  // a toolbar button pressed with the mouse does not keep the keyboard: Enter is a tool key, not a second press
  await page.click('[data-tb="paths"]');
  await api.frames(3);
  await page.keyboard.press('Enter');
  await api.frames(3);
  const keptTool = await js(`({ tool: G.tools.isActive('paths'), focus: document.activeElement && document.activeElement.tagName })`);
  check(keptTool.tool && keptTool.focus !== "BUTTON", "Enter after a click on the path button leaves the tool on: " + JSON.stringify(keptTool));
  await page.keyboard.press('Escape');
  await api.frames(3);
  await js(`G.debug.zoom(1); 1`);

  // Language switch re-renders everything (from English; the language the game booted in comes back after).
  const bootLang = await js(`G.i18n.lang`);
  await js(`G.i18n.setLang('en'); G.ui.openMenu('keys'); 1`);
  await api.frames(2);
  const keysEn = await js(`[].map.call(document.querySelectorAll('#win-sys_menu .key-row'), function (r) { return [].map.call(r.querySelectorAll('.key-cap'), function (k) { return k.textContent; }).join(' ') + ' = ' + r.querySelector('.key-text').textContent; })`);
  check(keysEn.filter((r) => /= Zoom in$/.test(r)).length === 1 && keysEn.some((r) => r.startsWith('Ctrl+S = ')) && keysEn.length >= 28, 'the shortcut list has one row per command and upper-case keys: ' + keysEn.length + ' rows');
  const seen = {};
  for (const r of keysEn) { const k = r.split(' = ')[0]; check(!seen[k] || /Enter|U N|R\b/.test(k), 'no key is listed twice: ' + r); seen[k] = 1; }
  await page.click('[data-tb="lang"]');
  await api.frames(3);
  check((await js(`document.querySelector('#win-sys_menu .win-title').textContent`)) === '游戏菜单', 'window title re-renders in Chinese');
  check((await js(`document.querySelector('[data-sb="date"]').textContent`)).includes('年'), 'status bar date in Chinese');
  await page.click('[data-tb="lang"]');
  await js(`G.i18n.setLang(${JSON.stringify(bootLang)}); G.ui.closeAllWindows(); 1`);

  // Save, change, load.
  const hash = await js(`G.save.toSlot('smoke'); return G.debug.hash()`);
  await js(`G.debug.newSandbox({seed: 99, size: 48})`);
  check((await js(`G.debug.hash()`)) !== hash, 'a new game differs');
  check((await js(`G.save.fromSlot('smoke').ok && G.debug.hash()`)) === hash, 'save and load round-trips');
  await js(`G.save.deleteSlot('smoke')`);

  // The save tab: saving under a name, saving over it asks first.
  await js(`G.ui.openMenu('save'); 1`);
  await api.frames(2);
  await page.fill('#win-sys_menu .w-text', 'smoke-a');
  await page.keyboard.press('Enter');
  await api.frames(2);
  check(await js(`G.save.hasSlot('smoke-a')`), 'Enter in the name box saves under the typed name');
  await page.click('#win-sys_menu .w-btn.primary >> nth=0');
  await api.frames(2);
  check((await js(`document.querySelectorAll('.modal').length`)) === 1, 'saving over an existing park asks first');
  await page.keyboard.press('Escape');
  // Dangerous confirm: Enter must not confirm, and must not re-click the opener.
  const nSlots = await js(`G.save.toSlot('smoke-b'); return G.save.slots().length`);
  await api.frames(2);
  await page.click('#win-sys_menu .w-list-row >> nth=0');
  await page.click('#win-sys_menu .w-btn.danger');
  await page.keyboard.press('Enter');
  await api.frames(2);
  check((await js(`G.save.slots().length + ':' + document.querySelectorAll('.modal').length`)) === nSlots + ':0', 'one Enter on a delete dialog cancels it and does not re-click the opener');
  await page.keyboard.press('Enter');     // a second press may open it again, but never deletes
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  check((await js(`G.save.slots().length`)) === nSlots, 'repeated Enter never deletes a save');
  await js(`G.save.deleteSlot('smoke-a'); G.save.deleteSlot('smoke-b'); G.save.deleteSlot('auto'); G.ui.closeWindow('sys.menu')`);

  // Painter order: floors never cut sprites that reach over from the next
  // tile, vehicles sort at their camera-side end, cliffs hide what is behind
  // them and nothing else. Each probe compares a pixel with and without the
  // entity category drawn.
  await js(`
    G.newGame({seed: 3, mapSize: 32, generator: G.mapgen.flat, noMoney: true}); G.debug.speed(0);
    var M = G.map, R = G.render;
    M.registerElementType('sm.path', {category: 'path'});
    R.registerElementDrawer('sm.path', {floor: true, draw: function (view, ctx, el, x, y, sx, sy) {
      view.blit(ctx, view.sprite('sm.path', function () { return {w: 68, h: 40, ax: 34, ay: 20, draw: function (c) { G.iso.pen(c, 0).box(-0.5, -0.5, 0, 0.5, 0.5, 0.15, '#c9c2b4'); }}; }), sx, sy);
    }});
    for (var y = 4; y < 8; y++) for (var x = 4; x < 12; x++) M.addElement(x, y, {t: 'sm.path', z: 6, top: 7});       // on the ground
    for (var x = 4; x < 12; x++) M.addElement(x, 10, {t: 'sm.path', z: 12, top: 13});                                 // a bridge
    for (var y = 20; y < 24; y++) for (var x = 20; x < 24; x++) M.setShape(x, y, 16, 0);                               // a plateau
    window.__sm = [
      {x: 6.97, y: 5.5, z: 6.15, vis: true}, {x: 6.5, y: 5.97, z: 6.15, vis: true}, {x: 7.03, y: 6.03, z: 6.15, vis: true},
      {x: 6.97, y: 10.5, z: 12.15, vis: true}, {x: 7.5, y: 10.5, z: 12.15, vis: true},
      {x: 20.95, y: 21.5, z: 16, vis: true}, {x: 21.5, y: 22.95, z: 16, vis: true},   // on the plateau, at tile edges
      // beside the plateau on one of its map sides: hidden when that side faces away from the camera
      {x: 21.5, y: 19.5, z: 6, side: 0}, {x: 24.5, y: 21.5, z: 6, side: 1}, {x: 21.5, y: 24.5, z: 6, side: 2}, {x: 19.5, y: 21.5, z: 6, side: 3},
    ];
    window.__smCar = {x: 6.95, y: 13.5, z: 6};
    for (var x = 4; x < 12; x++) M.addElement(x, 13, {t: 'sm.path', z: 6, top: 7});
    R.registerEntityProvider('sm.things', function (view) {
      var man = view.sprite('sm.man', function () { return {w: 14, h: 22, ax: 7, ay: 19, draw: function (c) { var p = G.iso.pen(c, 0); p.cone(0, 0, 0.1, 0, 1.6, '#d81b60', 6); }}; });
      for (var i = 0; i < __sm.length; i++) view.addSprite(man, __sm[i].x, __sm[i].y, __sm[i].z);
      var car = view.sprite('sm.car:' + view.rot, function () { return {w: 90, h: 80, ax: 45, ay: 52, draw: function (c) { G.iso.pen(c, view.rot).box(-0.45, -0.2, 0.3, 0.45, 0.2, 2.6, '#1e88e5'); }}; });
      var c = __smCar, f = view.nearer(c.x - 0.45, c.y, c.x + 0.45, c.y) ? 0.45 : -0.45;
      view.addSpriteSorted(car, c.x, c.y, c.z, c.x + f, c.y, c.z);
    }, {category: 'vehicle'});
    window.__probe = function (x, y, z, dx, dy) {
      var v = R.main, s = v.worldToScreen(x, y, z), px = Math.round((s.x + (dx || 0)) * v.dpr), py = Math.round((s.y + (dy || 0)) * v.dpr);
      R.setOption('hide.vehicle', false); v.draw(); var a = v.ctx.getImageData(px, py, 1, 1).data;
      R.setOption('hide.vehicle', true); v.draw(); var b = v.ctx.getImageData(px, py, 1, 1).data;
      R.setOption('hide.vehicle', false);
      return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 40;
    };
    G.debug.zoom(2);`);
  for (const rot of [0, 1, 2, 3]) {
    const bad = await js(`(function () {
      var bad = [], v = G.render.main;
      v.setRot(${rot});
      for (var i = 0; i < __sm.length; i++) {
        var m = __sm[i];
        v.centerOn(m.x, m.y, m.z);
        // low on the body, left and right of the feet: the first pixels a
        // floor of the next tile or a cliff repaint would take
        var vd = (m.side - ${rot}) & 3, vis = m.side === undefined ? true : (vd === 1 || vd === 2);
        if (__probe(m.x, m.y, m.z, 6, 0) !== vis || __probe(m.x, m.y, m.z, -6, 0) !== vis) bad.push('man ' + i);
      }
      v.centerOn(__smCar.x, __smCar.y, 6);
      [-0.4, -0.2, 0, 0.2, 0.4].forEach(function (o) { if (!__probe(__smCar.x + o, __smCar.y, 6 + 1.5)) bad.push('car at ' + o); });
      return bad;
    })()`);
    check(bad.length === 0, 'sprites at tile edges, on a bridge and at a cliff are whole, rot ' + rot + (bad.length ? ': ' + bad.join(', ') : ''));
  }
  // Cliff faces belong to the tile that owns them; the hidden land behind is never hit.
  const face = await js(`(function () {
    var v = G.render.main; v.setRot(0); v.setZoom(1); v.centerOn(22, 22, 10); v.draw();
    var out = [], s = v.worldToScreen(24, 21.5, 11), t = v.screenToTile(s.x, s.y);
    out.push(t && t.x === 23 && t.y === 21 && t.face === 1 && Math.abs(t.z - 11) < 0.01);
    s = v.worldToScreen(21.5, 24, 9); t = v.screenToTile(s.x, s.y);
    out.push(t && t.x === 21 && t.y === 23 && t.face === 2 && Math.abs(t.z - 9) < 0.01);
    s = v.worldToScreen(21.5, 21.5, 16); t = v.screenToTile(s.x, s.y);
    out.push(t && t.x === 21 && t.y === 21 && t.face === undefined && Math.abs(t.z - 16) < 0.01);
    var p = v.screenToPlane(s.x, s.y, 16);
    out.push(Math.abs(p.wx - 21.5) < 1e-6 && Math.abs(p.wy - 21.5) < 1e-6);
    return out;
  })()`);
  check(face.every(Boolean), 'cliff faces and planes pick correctly: ' + JSON.stringify(face));
  await api.shot(out + '/smoke-order.png');

  // Sim runs and stays healthy.
  await js(`G.debug.newSandbox({seed: 7}); if (G.debug.guests) G.debug.guests(120); G.debug.ff(75 * 31); 1`);
  check((await js(`G.state.clock.month`)) === 3, 'fast-forward crosses a month');
  // A hidden page stands still and does not jump when it comes back.
  await js(`G.debug.speed(1); 1`);
  await api.frames(5);
  const still = await js(`(async function () {
    Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return true; } });
    document.dispatchEvent(new Event('visibilitychange'));
    var t0 = G.state.clock.tick;
    await new Promise(function (r) { setTimeout(r, 700); });
    var t1 = G.state.clock.tick;
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
    return { hidden: t1 - t0, back: G.state.clock.tick - t1 }; })()`);
  check(still.hidden === 0 && still.back <= 4, 'the sim stands still while the page is hidden and resumes without a jump: ' + JSON.stringify(still));
  check(await js(`G.save.slots().some(function (s) { return s.slot === 'auto' && s.tick >= G.state.clock.tick - 8; })`), 'going into the background saves the park');
  // Closing the page saves the game as it stands.
  const left = await js(`G.debug.speed(0); G.debug.ff(3); G.save.deleteSlot('auto'); window.dispatchEvent(new Event('pagehide'));
    var a = G.save.slots().filter(function (s) { return s.slot === 'auto'; })[0]; return { saved: a ? a.tick : -1, now: G.state.clock.tick }`);
  check(left.saved === left.now && left.now > 0, 'leaving the page autosaves the park as it stands: ' + JSON.stringify(left));
  await js(`G.save.deleteSlot('auto'); 1`);
  check((await js(`G.errors.count + window.__errs.count`)) === 0, 'no errors reported');
  await api.shot(out + '/smoke.png');
};
