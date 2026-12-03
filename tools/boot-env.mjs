#!/usr/bin/env node
// Boots the built file in hostile environments (docs/fusion/PLAN.md 5.3):
//   node tools/boot-env.mjs [--browser chromium|firefox|webkit] [--url file:///.../index.html]
//                           [--only denied,readonly,offline]
// Each case opens a fresh browser context, waits for G.ready and then plays
// a little in both languages and both look presets (classic, modern): a
// sandbox at speed 3 for a second, a save to a slot, each preset in turn.
//   denied    localStorage and sessionStorage throw SecurityError on access
//             (storage switched off, some private modes): the game boots
//             with in-memory storage, the title says so, a save stays in
//             memory
//   readonly  localStorage reads but every write throws QuotaExceededError
//             on an empty store (Safari's old private mode): the same
//   offline   the context is offline and every request that is not file:,
//             data: or blob: is aborted and counted: the file must load and
//             play without one
// Exit code 1 when a case failed or any console or page error occurred.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(ROOT, '.pw-browsers');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && i + 1 < args.length ? args[i + 1] : dflt; };
const engineName = opt('--browser', 'chromium');
const url = opt('--url', pathToFileURL(path.join(ROOT, 'index.html')).href);
const only = opt('--only', '').split(',').filter(Boolean);
const engines = await import('playwright');
const engine = engines[engineName];
if (!engine || !['chromium', 'firefox', 'webkit'].includes(engineName)) { console.error('boot-env: unknown browser ' + engineName); process.exit(2); }

const CASES = {
  denied: {
    init: () => {
      const deny = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
      for (const name of ['localStorage', 'sessionStorage']) {
        for (const target of [window, Window.prototype]) {
          try { Object.defineProperty(target, name, { get: deny, configurable: true }); } catch (e) { /* not on this one */ }
        }
      }
    },
    volatile: true,
  },
  readonly: {
    init: () => { Storage.prototype.setItem = function () { throw new DOMException('no room', 'QuotaExceededError'); }; },
    volatile: true,
  },
  offline: { offline: true, volatile: false },
};

const browser = await engine.launch({ headless: true });
console.log(`[boot-env] ${engineName} ${browser.version()}  ${url}`);
let failed = 0;
for (const [name, c] of Object.entries(CASES)) {
  if (only.length && !only.includes(name)) continue;
  for (const lang of ['en', 'zh']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: lang === 'zh' ? 'zh-CN' : 'en-US', offline: !!c.offline });
    if (c.init) await ctx.addInitScript(c.init);
    const remote = [], errors = [];
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (/^(file|data|blob):/.test(u)) return route.continue();
      remote.push(u);
      return route.abort();
    });
    const page = await ctx.newPage();
    page.on('request', (r) => { if (!/^(file|data|blob|about):/.test(r.url()) && !remote.includes(r.url())) remote.push(r.url()); });
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    page.on('pageerror', (e) => errors.push('page: ' + (e && e.message)));
    const problems = [];
    try {
      await page.goto(url);
      await page.waitForFunction(() => window.G && window.G.ready === true, null, { timeout: 20000 });
      const boot = await page.evaluate(() => ({
        lang: G.i18n.lang, volatile: !!G.platform.storage.volatile,
        foot: (document.querySelector('.title-foot') || {}).textContent || '', want: G.t('menu.volatile'),
      }));
      if (boot.lang !== lang) problems.push(`boots in ${boot.lang}, the browser asks for ${lang}`);
      if (boot.volatile !== c.volatile) problems.push(`storage.volatile ${boot.volatile}, expected ${c.volatile}`);
      if (c.volatile && boot.foot.indexOf(boot.want) < 0) problems.push('the title does not say that storage is blocked: ' + JSON.stringify(boot.foot));
      for (const preset of ['classic', 'modern']) {
        const r = await page.evaluate(async (p) => {
          const got = G.ui.setSkinPreset(p);
          G.debug.play(); G.debug.newSandbox({ seed: 7 }); G.debug.speed(3);
          if (G.debug.guests) G.debug.guests(20);
          await new Promise((res) => setTimeout(res, 1000));
          const s = G.save.toSlot('boot-env-' + p);
          return { got, saved: !!(s && s.ok), slots: G.save.slots().length, tick: G.state.clock.tick, errors: G.errors.count + (window.__errs ? window.__errs.count : 0), last: G.errors.last || (window.__errs && window.__errs.last) || '' };
        }, preset);
        if (r.got !== preset) problems.push(`preset ${preset} not applied (${r.got})`);
        if (!r.saved) problems.push(`${preset}: save to a slot failed`);
        if (!(r.tick > 0)) problems.push(`${preset}: the sim did not run (tick ${r.tick})`);
        if (r.errors) problems.push(`${preset}: ${r.errors} game error(s): ${r.last}`);
      }
    } catch (e) {
      problems.push('threw: ' + (e && e.message ? e.message.split('\n')[0] : e));
    }
    if (remote.length) problems.push(`${remote.length} network request(s): ${remote.slice(0, 5).join(', ')}`);
    problems.push(...errors);
    console.log(`${problems.length ? 'FAIL' : 'ok  '}  ${name} ${lang}` + (problems.length ? '\n      ' + problems.join('\n      ') : ''));
    if (problems.length) failed++;
    await ctx.close();
  }
}
await browser.close();
console.log(failed ? `${failed} case(s) failed` : 'all boot cases passed');
process.exit(failed ? 1 : 0);
