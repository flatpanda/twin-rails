// Save paths with real file dialogs (a --pw script for tools/shot.mjs):
//   node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/saves.mjs
// Export to a file, import it again, a file that is not a save, a save from
// a newer version (both refused in a dialog, the game untouched), then
// Continue and Load from the title screen. Scratch files go to .tmp/.
import fs from 'node:fs';
import path from 'node:path';
export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const check = (cond, msg) => { if (!cond) throw new Error('saves: ' + msg); console.log('[saves] ok  ' + msg); };
  await js(`G.scenarios.ui.launch(G.scenarios.list()[0].id); G.ui.closeAllWindows(); G.debug.speed(0); G.park.setName('File park'); G.debug.ff(300); 1`);
  await api.frames(3);
  const hash = await js(`G.debug.hash()`);
  await js(`G.ui.openMenu('save'); 1`);
  await api.frames(3);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#win-sys_menu .w-group').nth(2).locator('.w-btn').nth(0).click()]);
  const file = path.join(api.root, '.tmp', dl.suggestedFilename());
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  check(/File_park-y1m\d+\.twinrails\.json$/.test(file) && text.length > 1000 && JSON.parse(text).format === 'skyrail-park-save', 'export writes a save file: ' + path.basename(file) + ' ' + text.length + ' bytes');
  await api.frames(3);
  const toast = await js(`[].map.call(document.querySelectorAll('.toast'), function (t) { return t.textContent; }).join('|')`);
  check(toast.includes(await js(`G.t('menu.exported', { name: ${JSON.stringify(dl.suggestedFilename())} })`)), 'export confirms with the file name: ' + toast);
  // change the game, then import the file
  await js(`G.debug.newSandbox({seed: 5}); 1`);
  check((await js(`G.debug.hash()`)) !== hash, 'another game is running');
  await js(`G.ui.openMenu('save'); 1`);
  await api.frames(3);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#win-sys_menu .w-group').nth(2).locator('.w-btn').nth(1).click()]);
  await fc.setFiles(file);
  await page.waitForFunction(`G.park.name() === 'File park'`, null, { timeout: 5000 });
  check((await js(`G.debug.hash()`)) === hash, 'import restores the exported park exactly');
  // a broken file is refused with a reason
  const bad = path.join(api.root, '.tmp', 'not-a-save.skyrail.json');
  fs.writeFileSync(bad, '{"format":"something else"}');
  await js(`G.ui.openMenu('save'); 1`);
  await api.frames(3);
  const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#win-sys_menu .w-group').nth(2).locator('.w-btn').nth(1).click()]);
  await fc2.setFiles(bad);
  await page.waitForFunction(`G.ui.modalOpen()`, null, { timeout: 5000 });
  check((await js(`document.querySelector('.modal-text').textContent === G.t('menu.invalid.text')`)) && (await js(`document.querySelectorAll('.modal-buttons button').length`)) === 1 && (await js(`G.debug.hash()`)) === hash,
    'a file that is not a save is refused in a dialog and the game is untouched');
  await page.keyboard.press('Enter');
  await api.frames(3);
  check(!(await js(`G.ui.modalOpen()`)), 'the dialog is dismissed with Enter');
  // a save from a newer version of the game: refused with both versions named
  const future = path.join(api.root, '.tmp', 'from-the-future.skyrail.json');
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  doc.app = '9.4.0'; doc.version = 99; doc.state.version = 99;
  fs.writeFileSync(future, JSON.stringify(doc));
  const [fc3] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#win-sys_menu .w-group').nth(2).locator('.w-btn').nth(1).click()]);
  await fc3.setFiles(future);
  await page.waitForFunction(`G.ui.modalOpen()`, null, { timeout: 5000 });
  const newer = await js(`document.querySelector('.modal-text').textContent`);
  check(newer.indexOf('9.4.0') > 0 && newer.indexOf(await js(`G.VERSION`)) > 0 && (await js(`G.debug.hash()`)) === hash, 'a save from a newer version is refused with both versions named, the game untouched: ' + newer.replace(/\s+/g, ' '));
  await page.keyboard.press('Enter');
  await api.frames(3);
  // save under a name, go to the title: Continue and Load
  await js(`G.save.toSlot('named'); G.debug.ff(10); G.save.toSlot('quick'); 1`);
  const t2 = await js(`G.state.clock.tick`);
  await js(`G.ui.closeAllWindows(); G.ui.title.show(); 1`);
  await api.frames(3);
  await page.locator('.title-buttons .w-btn', { hasText: await js(`G.t('title.continue')`) }).click();
  await api.frames(3);
  // (the loaded game runs on at once, so compare the clock, not the hash)
  const c1 = await js(`({ tick: G.state.clock.tick, name: G.park.name(), title: G.ui.title.visible })`);
  check(!c1.title && c1.name === 'File park' && c1.tick >= t2 && c1.tick < t2 + 30, 'Continue loads the most recent save: ' + JSON.stringify(c1) + ' saved at ' + t2);
  await js(`G.ui.title.show(); 1`);
  await api.frames(3);
  await page.locator('.title-buttons .w-btn', { hasText: await js(`G.t('scn.ui.load')`) }).click();
  await api.frames(3);
  const slots = await js(`[].map.call(document.querySelectorAll('.scn-slot'), function (s) { return s.textContent; })`);
  const quickslot = await js(`G.t('menu.quickslot')`);
  check(slots.length >= 2 && slots.some((s) => /named/.test(s)) && slots.some((s) => s.includes(quickslot)), 'the load page lists the saves: ' + slots.join(' | '));
  await page.locator('.scn-slot', { hasText: 'named' }).click();
  await api.frames(3);
  const c2 = await js(`({ tick: G.state.clock.tick, name: G.park.name(), title: G.ui.title.visible })`);
  check(!c2.title && c2.name === 'File park' && c2.tick >= t2 - 10 && c2.tick < t2 + 20, 'Load opens the chosen save: ' + JSON.stringify(c2));
  await js(`G.save.deleteSlot('named'); G.save.deleteSlot('quick'); G.save.deleteSlot('auto'); 1`);
  fs.unlinkSync(file); fs.unlinkSync(bad);
  check((await js(`G.errors.count`)) === 0, 'no errors');
  // closing the tab saves the game as it stands (three times: an engine that loses it does not lose it every time)
  if (api.reopen) {
    for (let round = 0; round < 3; round++) {
      await js(`G.debug.play(); G.debug.newSandbox({seed: 7}); G.debug.speed(1); 1`);
      await api.frames(20);
      const tick = await js(`G.state.clock.tick`);
      page = await api.reopen();
      const auto = await js(`(G.save.slots().filter(function (s) { return s.slot === 'auto'; })[0] || { tick: -1 }).tick`);
      check(auto >= tick, 'closing the tab leaves an autosave of that moment (round ' + round + '): game at ' + tick + ', autosave at ' + auto);
      await js(`G.save.deleteSlot('auto'); 1`);
    }
    // a browser whose storage takes no write: the game says so and keeps the saves in memory
    // (last in this script: the init script stays with the context)
    await js(`G.save.slots().forEach(function (s) { G.save.deleteSlot(s.slot); }); Object.keys(localStorage).forEach(function (k) { localStorage.removeItem(k); }); 1`);
    await page.context().addInitScript(() => { Storage.prototype.setItem = function () { throw new DOMException('no room', 'QuotaExceededError'); }; });
    page = await api.reopen();
    const blocked = await js(`(function () { var foot = document.querySelector('.title-foot').textContent; G.debug.play(); G.debug.newSandbox({seed: 7});
      var r = G.save.toSlot('kept'); return { volatile: G.platform.storage.volatile, foot: foot, want: G.t('menu.volatile'), saved: r.ok, slots: G.save.slots().length, errors: G.errors.count }; })()`);
    check(blocked.volatile && blocked.foot === blocked.want && blocked.saved && blocked.slots === 1 && blocked.errors === 0, 'storage that takes no write: the title says so and saves stay in memory: ' + JSON.stringify(blocked));
  }
};
