// Browser regression for the management scenarios (a --pw script for
// tools/shot.mjs, found by tools/check.mjs):
//   UIM_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-manage.mjs
// Screenshots go to UIM_OUT (default .tmp/shots) as uim-<lang>-<width>-*.png.
//   * the picker shows the group and, for the scenario picked, the park as facts
//   * a start draws a layout nobody chose; a second start another one; "Layout N
//     again" the same park; the park is built behind a card and in under 2.5 s
//   * the briefing names the layout and fits the screen; the status bar shows
//     the objective; the game menu offers the same layout and a new one
//   * a save and a reload come back to the same park
//   * nothing is clipped or off screen; no English is left in the Chinese
//   UIM_SHOTS=dir also draws three layouts of three scenarios at zoom 0.5 and 1
export default async (page, api) => {
  const lang = process.env.UIM_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `uim-${lang}-${size.width}`;
  const js = (code) => api.evalJs(code);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-manage: ' + msg); console.log('[ui-manage] ok  ' + msg); };
  const shot = (name) => api.shot(`${process.env.UIM_OUT || '.tmp/shots'}/${tag}-${name}.png`);
  const until = async (code, what, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 15000)) { if (await js(code)) return Date.now() - t0; await api.frames(2); }
    throw new Error('ui-manage: timed out waiting for ' + what);
  };
  // text that does not fit its box, and boxes that leave the window
  const clipped = (root) => js(`(function () {
    var out = [], els = document.querySelectorAll('${root} .scn-fact b, ${root} .scn-fact span, ${root} .w-btn, ${root} .scn-item-name, ${root} .scn-tier-head span, ${root} .scn-name');
    [].forEach.call(els, function (e) {
      var r = e.getBoundingClientRect();
      if (!r.width) return;
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push('cut: ' + e.textContent.slice(0, 40));
      if (r.right > window.innerWidth + 1 || r.left < -1) out.push('off screen: ' + e.textContent.slice(0, 40));
    });
    return out;
  })()`);
  const latin = (root) => js(`(function () {
    var out = [], w = document.createTreeWalker(document.querySelector('${root}'), NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) { var s = n.nodeValue.replace(/\\b(Esc|Enter|Shift|Ctrl|F1|km\\/h)\\b/g, ''); if (/[A-Za-z]{3,}/.test(s) && n.parentElement.getBoundingClientRect().width) out.push(s.trim().slice(0, 50)); }
    return out;
  })()`);
  const inView = (id) => js(`(function () { var w = document.getElementById('${id}'); if (!w) return false; var r = w.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight; })()`);
  const park = () => js(`({ id: G.state.scenarioId, seed: G.scenarios.layoutSeed(), hash: G.parkgen.hash(), ok: G.parkgen.last && G.parkgen.last.ok, ms: G.parkgen.last && G.parkgen.last.ms, tries: G.parkgen.last && G.parkgen.last.tries,
    title: G.ui.title.visible, guests: G.state.park.guests, day: [G.state.clock.day, G.state.clock.month, G.state.clock.year], errs: G.errors.count })`);

  await js(`G.debug.lang('${lang}'); G.scenarios.profile.reset(); G.scenarios.ui.go('pick'); 1`);
  await api.frames(4);

  // ---- the picker: the group, its cards, the facts of a park
  const group = await js(`(function () { var h = document.querySelector('.scn-tier-head[data-group="manage"]'); return h ? h.textContent : null; })()`);
  check(group && group.indexOf(lang === 'zh' ? '经营剧本' : 'Management scenarios') === 0, 'the picker has the group: ' + group);
  const ids = await js(`G.scenarios.list('manage').map(function (d) { return d.id; })`);
  const cards = await js(`[].map.call(document.querySelectorAll('.scn-item[data-scn]'), function (c) { return c.getAttribute('data-scn') + (c.classList.contains('locked') ? ':locked' : ''); })`);
  check(ids.length >= 6 && ids.every((id) => cards.includes(id)), 'a card for each of the ' + ids.length + ' management scenarios, none locked');
  check(cards.filter((c) => /:locked$/.test(c)).length >= 5, 'the tiers above are still an unlock chain');
  await page.locator('.scn-item[data-scn="timberline"]').scrollIntoViewIfNeeded();
  await page.locator('.scn-item[data-scn="timberline"]').click();
  await api.frames(3);
  const facts = await js(`[].map.call(document.querySelectorAll('.scn-facts[data-park="timberline"] .scn-fact'), function (f) { return f.children[0].textContent + ': ' + f.children[1].textContent; })`);
  check(facts.some((f) => /: 20$/.test(f)), 'the facts name the twenty rides');
  check(facts.some((f) => f.indexOf(lang === 'zh' ? '木质过山车' : 'Timber Coaster') >= 0 && /4/.test(f)), 'and the four timber coasters: ' + facts.find((f) => /4/.test(f) && /Timber|木质/.test(f)));
  check(facts.length >= 12, 'staff, age, condition, prices: ' + facts.length + ' lines');
  const rule = await js(`[].map.call(document.querySelectorAll('.scn-detail .scn-rule'), function (r) { return r.textContent; })`);
  check(rule.length === 1 && rule[0].indexOf(lang === 'zh' ? '木质过山车' : 'Timber Coaster') >= 0, 'the rule of the scenario: ' + rule[0]);
  check(await js(`!!document.querySelector('.scn-detail .scn-obj') && document.querySelector('.scn-detail .scn-obj').textContent.length > 20`), 'the objective');
  // a goals objective lists each of its targets (wave 2B: Gullwing Promenade asks for guests and profit)
  await page.locator('.scn-item[data-scn="gullwing"]').scrollIntoViewIfNeeded();
  await page.locator('.scn-item[data-scn="gullwing"]').click();
  await api.frames(3);
  const want = await js(`Object.keys(G.scenarios.get('gullwing').objective.goals).length`);
  const goals = await js(`[].map.call(document.querySelectorAll('.scn-detail .scn-goal'), function (g) { return g.textContent; })`);
  check(goals.length === want && goals.some((g) => /550/.test(g)), 'the picker names the ' + want + ' targets: ' + goals.join(' | '));
  await page.locator('.scn-item[data-scn="timberline"]').click();
  await api.frames(3);
  let bad = await clipped('.scn-wide');
  check(bad.length === 0, 'nothing clipped in the picker ' + bad.join(' | '));
  if (lang === 'zh') { bad = await latin('.scn-wide'); check(bad.length === 0, 'no English left in the picker ' + bad.join(' | ')); }
  check(await js(`(function () { var r = document.querySelector('.scn-wide').getBoundingClientRect(); return r.right <= window.innerWidth && r.bottom <= window.innerHeight && r.top >= 0; })()`), 'the picker fits the screen');
  await shot('0-picker');

  // ---- start: a layout nobody chose, built behind a card
  const start = async (sel) => {
    // (the card is gone again within a fifth of a second: an observer notes that it was there)
    await js(`window.__busy = 0; if (!window.__busyWatch) { window.__busyWatch = new MutationObserver(function () { if (document.querySelector('.scn-busy')) window.__busy++; }); window.__busyWatch.observe(document.body, { childList: true }); } 1`);
    await page.locator(sel).click();
    await until(`!document.querySelector('.scn-busy') && !G.ui.title.visible && G.state.scenarioId === 'timberline'`, 'the park');
    check((await js(`window.__busy`)) > 0, 'a card says the park is being built');
    await api.frames(4);
    return park();
  };
  const a = await start('.scn-foot .w-btn.primary');
  check(a.ok && a.seed >= 1 && a.seed <= 99999 && a.errs === 0, `started layout ${a.seed} (${a.ms} ms, tries ${a.tries})`);
  check(a.ms < 2500, 'the park was built in ' + a.ms + ' ms');
  check(a.day.join('.') === '1.2.1' && a.guests > 50, 'a park that was open yesterday: ' + a.guests + ' guests on March 1');
  // the briefing
  check(await js(`!!G.ui.getWindow('scn.brief')`), 'the briefing opens');
  check(await inView('win-scn_brief'), 'and fits the screen');
  const brief = await js(`document.getElementById('win-scn_brief').textContent`);
  check(brief.indexOf((lang === 'zh' ? '布局 ' : 'Layout ') + a.seed) >= 0, 'it names the layout');
  if (await js(`G.objectives.def().type === 'goals'`)) check((await js(`document.querySelectorAll('#win-scn_brief .scn-goal').length`)) === (await js(`G.objectives.goals().length`)), 'the briefing lists each target');
  bad = await clipped('#win-scn_brief');
  check(bad.length === 0, 'nothing clipped in the briefing ' + bad.join(' | '));
  if (lang === 'zh') { bad = await latin('#win-scn_brief'); check(bad.length === 0, 'no English left in the briefing ' + bad.join(' | ')); }
  await shot('1-briefing');
  await js(`G.ui.closeWindow('scn.brief'); G.debug.speed(0); 1`);
  // the objective in the status bar
  const goal = await js(`(function () { var e = document.querySelector('.sb-goal'); return e && e.getBoundingClientRect().width ? e.textContent : null; })()`);
  check(goal && /\d+%? \/ \d+/.test(goal), 'the status bar shows the first open goal: ' + goal);
  await js(`G.park.openWindow('objective'); 1`);
  await api.frames(3);
  const objText = await js(`(function () { var w = document.querySelector('[id^="win-park"]'); return w ? w.textContent : ''; })()`);
  check(objText.indexOf('%') >= 0 && objText.indexOf('{') < 0 && objText.indexOf('obj.') < 0, 'the park window lists the goals');
  await js(`G.ui.closeAllWindows(); 1`);
  // the park itself: the overview, and a closer look
  const look = async (name) => {
    await js(`(function () { var l = G.parkgen.last.land; G.debug.rot(0); G.debug.zoom(0.5); G.debug.cam((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2 + 4); })(); 1`);
    await api.frames(6);
    await shot(name + '-z05');
    await js(`(function () { var e = G.paths.entrances()[0]; G.debug.zoom(1); G.debug.cam(e.x, e.y - 12); })(); 1`);
    await api.frames(6);
    await shot(name + '-z1');
  };
  await look('2-park');

  // ---- the game menu: the same layout or a new one
  await js(`G.ui.openMenu('game'); 1`);
  await api.frames(3);
  const menu = await js(`[].map.call(document.querySelectorAll('#win-sys_menu .scn-menu-col .w-btn'), function (b) { return b.textContent; })`);
  check(menu.length === 5 && menu[0] !== menu[1], 'the menu restarts with the same layout or a new one: ' + menu.slice(0, 2).join(' / '));
  check(await inView('win-sys_menu'), 'and fits the screen');
  bad = await clipped('#win-sys_menu');
  check(bad.length === 0, 'nothing clipped in the menu ' + bad.join(' | '));
  if (lang === 'zh') { bad = await latin('#win-sys_menu .scn-menu-col'); check(bad.length === 0, 'no English left in the menu ' + bad.join(' | ')); }
  await shot('3-menu');
  const again = async (index) => {
    await js(`G.ui.openMenu('game'); 1`);
    await api.frames(2);
    await page.locator('#win-sys_menu .scn-menu-col .w-btn').nth(index).click();
    await api.frames(2);
    await page.locator('.modal .w-btn.danger, .modal .w-btn.primary').first().click();
    await until(`!document.querySelector('.scn-busy') && !!G.ui.getWindow('scn.brief')`, 'the restart');
    await api.frames(3);
    return park();
  };
  await js(`G.debug.speed(1); 1`);
  await api.frames(20);
  const same = await again(0);
  check(same.seed === a.seed && same.hash === a.hash, 'restart, same layout: the same park');
  const fresh = await again(1);
  check(fresh.ok && fresh.seed !== a.seed && fresh.hash !== a.hash, `restart, new layout: another park (layout ${fresh.seed})`);
  await js(`G.ui.closeAllWindows(); G.debug.speed(0); 1`);

  // ---- a save and a reload
  await js(`G.save.toSlot('quick'); 1`);
  await js(`G.scenarios.start('marigold', { seed: 7, quiet: true }); 1`);
  const other = await park();
  check(other.id === 'marigold' && other.hash !== fresh.hash, 'another game in between');
  check(await js(`G.save.fromSlot('quick').ok`), 'the save loads');
  await api.frames(4);
  const back = await park();
  check(back.id === 'timberline' && back.seed === fresh.seed && back.hash === fresh.hash, 'to the same park and layout');
  await js(`G.ui.closeAllWindows(); G.scenarios.ui.showBriefing(); 1`);
  await api.frames(2);
  check((await js(`document.getElementById('win-scn_brief').textContent`)).indexOf(String(fresh.seed)) >= 0, 'and the briefing still names it');
  await js(`G.ui.closeAllWindows(); 1`);

  // ---- back in the picker: the layout played last is offered again
  await js(`G.ui.title.show(); G.scenarios.ui.go('pick'); 1`);
  await api.frames(3);
  await page.locator('.scn-item[data-scn="timberline"]').scrollIntoViewIfNeeded();
  await page.locator('.scn-item[data-scn="timberline"]').click();
  await api.frames(2);
  const foot = await js(`[].map.call(document.querySelectorAll('.scn-foot .w-btn'), function (b) { return b.textContent; })`);
  check(foot.length === 2 && foot[0].indexOf(String(fresh.seed)) >= 0, 'the picker offers the layout again: ' + foot.join(' / '));
  bad = await clipped('.scn-wide');
  check(bad.length === 0, 'nothing clipped ' + bad.join(' | '));
  await shot('4-picker-again');
  const b = await start('.scn-foot .w-btn:not(.primary)');
  check(b.seed === fresh.seed && b.hash === fresh.hash, '"again" is the same park');
  await js(`G.ui.title.show(); G.scenarios.ui.go('pick'); 1`);
  await api.frames(3);
  await page.locator('.scn-item[data-scn="timberline"]').click();
  await api.frames(2);
  const c = await start('.scn-foot .w-btn.primary');
  check(c.seed !== b.seed && c.hash !== b.hash, 'and a new start is another one');
  check(c.errs === 0, 'no errors on the way');
  await js(`G.ui.closeAllWindows(); 1`);

  // ---- three layouts of three scenarios, for the eye (UIM_SHOTS=dir)
  if (process.env.UIM_SHOTS) {
    for (const id of ['timberline', 'marigold', 'colossus']) {
      for (const seed of [11, 22, 33]) {
        await js(`G.scenarios.start('${id}', { seed: ${seed}, quiet: true }); G.ui.closeAllWindows(); G.debug.speed(0); 1`);
        await api.frames(4);
        for (const z of [0.5, 1]) {
          await js(`(function () { var l = G.parkgen.last.land, e = G.paths.entrances()[0]; G.debug.rot(0); G.debug.zoom(${z}); ${z < 1 ? 'G.debug.cam((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2 + 4)' : 'G.debug.cam(e.x, e.y - 14)'}; })(); 1`);
          await api.frames(8);
          await api.shot(`${process.env.UIM_SHOTS}/${id}-${seed}-z${z === 1 ? '1' : '05'}.png`);
        }
      }
    }
  }
};
