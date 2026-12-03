// Browser check of the shell-skin seam (K-SHELL-SEAM, docs/fusion/PLAN.md
// 4.2), a --pw script for tools/shot.mjs, found by tools/check.mjs:
//   SSK_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-shell-skin.mjs
// Screenshots go to SSK_OUT (default .tmp/shots) as ssk-<lang>-<width>-*.png.
// A second shell skin that exists only in this check ("zztest": dark paper,
// square corners, a 16 px filled icon set, its own chart palette, logo, HUD
// class and font size) is registered in the page and switched to and back:
//   * html[data-skin], the <style id="skin"> text (last in <head>), the
//     tokens as the windows compute them, the HUD class
//   * the icon set: a name of the test set draws from it, an aliased name
//     through its alias, any other name falls back to stroke24
//   * the chart palette: the finance graph is drawn in the test series
//     colour on the test background, and goes back to the modern ones
//   * a window def's accent colour reaches the window as --wc ... vars
//   * every window and the toolbar are rebuilt; the safe areas follow the
//     new toolbar height; the title logo comes from G.shellSkin.logo()
//   * the choice is kept in G.prefs and survives a reload (an id that is not
//     registered after the reload falls back to modern without errors)
//   * back on modern, the finance window, the toolbar and the status bar are
//     pixel-identical to how they looked before the first switch (up to the
//     antialiasing noise of a rebuild, see NOISE)
import fs from 'node:fs';
import path from 'node:path';

export default async (page, api) => {
  const lang = process.env.SSK_LANG === 'zh' ? 'zh' : 'en';
  const size = page.viewportSize();
  const tag = `ssk-${lang}-${size.width}`;
  const OUT = process.env.SSK_OUT || '.tmp/shots';
  const js = (code) => api.evalJs(code);
  const check = (cond, msg) => { if (!cond) throw new Error('ui-shell-skin: ' + msg); console.log('[ui-shell-skin] ok  ' + msg); };
  const shot = (name) => api.shot(`${OUT}/${tag}-${name}.png`);
  const settle = () => js(`new Promise(function (done) {
    var t0 = performance.now(), n = 0;
    (function step() { if (++n >= 18 && performance.now() - t0 >= 300) done(1); else requestAnimationFrame(step); })();
  })`);
  // element pictures for the before/after comparison (the world view behind keeps moving and the paused pill pulses, so both are hidden meanwhile)
  const grab = async () => {
    await js(`document.getElementById('game').style.visibility = document.getElementById('paused').style.visibility = 'hidden'`);
    // (past the 0.4 s width transition of the rating meter, which a rebuild starts again from zero)
    await js(`new Promise(function (done) { setTimeout(done, 700); })`);
    await settle();
    const r = {
      finance: await page.locator('#win-finance').screenshot(),
      toolbar: await page.locator('#toolbar').screenshot(),
      status: await page.locator('#statusbar').screenshot(),
    };
    await js(`document.getElementById('game').style.visibility = document.getElementById('paused').style.visibility = ''`);
    return r;
  };

  // ---- a sandbox park three months old, the finance graph open
  await js(`(function () {
    G.debug.play();
    try { localStorage.removeItem('skyrail.prefs'); G.prefs.load(); } catch (e) {}
    G.newGame({ seed: 7, sandbox: true });
    G.debug.lang('${lang}');
    G.sim.step(G.C.TICKS_PER_DAY * G.C.DAYS_PER_MONTH * 3 + 5);
    G.sim.setSpeed(0);
    G.ui.closeAllWindows();
    G.economy.openWindow('graphs');
    return 1;
  })()`);
  await settle();
  check(await js(`G.shellSkin.id() === 'modern' && document.documentElement.getAttribute('data-skin') === 'modern'`), 'the game starts on the modern shell skin');
  check(await js(`G.icons.active() === 'stroke24' && document.getElementById('hud').className === 'hud-modern'`), 'with the stroke24 icon set and the modern HUD class');
  // The reference pictures are taken after one rebuild of the HUD: the rating
  // item of a status bar built at start-up differs by a few antialiased
  // pixels from a rebuilt one (a language switch does the same on main).
  await js(`G.shellSkin.set('modern', { force: true, persist: false })`);
  const before = await grab();
  await shot('modern');

  // ---- the test-only skin
  await js(`(function () {
    var dot = '<circle cx="8" cy="8" r="6" fill="#2fd27a"/>';
    G.shellSkin.register('zztest', {
      css: [
        'html[data-skin="zztest"]{--paper:#20262e;--paper-2:#2a313b;--paper-3:#323a46;--inset-bg:#181c22;--ink:#e8edf2;--ink-soft:#9fb0c0;--line:#3e4856;--frame:#0b0d10;',
        '--radius:0px;--win-radius:0px;--btn-radius:0px;--tab-radius:0px;--bar-radius:0px;--tb-btn-radius:0px;--head-h:22px;--head-bg:#5a6e8c;--head-bg-focus:#5a6e8c;',
        '--btn-face:#3a4452;--btn-face-hover:#465264;--btn-ink:#e8edf2;--btn-line:#0b0d10;--bar-bg:#2a313b;--tb-ink:#e8edf2;--field-bg:#11151a}',
        'html[data-skin="zztest"] .tb-btn{height:26px;min-width:26px}',
        'html[data-skin="zztest"] .win[data-accent] .win-head{background:var(--wc)}',
      ].join('\\n'),
      icons: { set: 'zzgrid16', viewBox: '0 0 16 16', stroke: false,
        svg: { gear: dot, burger: '<rect x="2" y="3" width="12" height="2" fill="#2fd27a"/><rect x="2" y="7" width="12" height="2" fill="#2fd27a"/><rect x="2" y="11" width="12" height="2" fill="#2fd27a"/>' },
        alias: { menu: 'burger' } },
      chart: { bg: '#10141a', ink: '#a9b4c2', grid: 'rgba(169,180,194,0.18)', series: ['#00ff00', '#ff00ff', '#00ffff', '#ffff00', '#ff8000'] },
      window: { accent: 'title' },
      hud: 'classic',
      logo: '<svg id="zz-logo" viewBox="0 0 100 20" width="200" height="40"><rect width="100" height="20" fill="#5a6e8c"/></svg>',
      font: { size: '11px', sizeZh: '12px' },
    });
    G.i18n.add({ en: { 'skin.shell.zztest': 'Test' }, zh: { 'skin.shell.zztest': '测试' } });
    G.ui.openWindow({ id: 'zzaccent', title: function () { return 'Accent'; }, accent: '#8c3a2a', w: 220, x: 500, y: 200, build: function (body) { body.appendChild(G.ui.h('div', { text: 'accent' })); } });
    return 1;
  })()`);
  await settle();
  const top0 = await js('G.ui.safeTop');
  const accentVars = await js(`(function () { var s = document.getElementById('win-zzaccent').style; return [s.getPropertyValue('--wc'), s.getPropertyValue('--wb'), s.getPropertyValue('--wtab')]; })()`);
  check(accentVars[0] === '#8c3a2a' && /^rgb\(/.test(accentVars[1]) && /^rgb\(/.test(accentVars[2]), 'a window def accent sets the --wc / --wb / --wtab vars: ' + accentVars.join(' '));
  const modernHead = await js(`getComputedStyle(document.querySelector('#win-zzaccent .win-head')).backgroundImage`);
  check(/repeating-linear-gradient/.test(modernHead), 'the modern skin ignores the accent (striped head)');

  await js(`G.shellSkin.set('zztest')`);
  await settle();
  const s1 = await js(`(function () {
    var st = document.getElementById('skin'), head = document.head, win = document.getElementById('win-finance');
    var menu = document.querySelector('[data-tb="menu"] svg') || null;
    var cs = getComputedStyle(win), hd = getComputedStyle(win.querySelector('.win-head'));
    var cv = win.querySelector('canvas.w-chart'), cx = cv.getContext('2d'), d = cx.getImageData(0, 0, cv.width, cv.height).data, green = 0, orange = 0;
    for (var i = 0; i < d.length; i += 4) {
      if (d[i] < 40 && d[i + 1] > 215 && d[i + 2] < 40 && d[i + 3] > 200) green++;
      if (d[i] > 225 && d[i + 1] > 80 && d[i + 1] < 120 && d[i + 2] > 40 && d[i + 2] < 80 && d[i + 3] > 200) orange++;
    }
    var title = document.querySelector('#win-finance .win-title');
    return {
      attr: document.documentElement.getAttribute('data-skin'), last: head.lastElementChild === st, css: st.textContent.length,
      accentMode: document.documentElement.getAttribute('data-win-accent'),
      paper: cs.backgroundColor, radius: cs.borderTopLeftRadius, headH: hd.height,
      hud: document.getElementById('hud').className, set: G.icons.active(),
      menuVB: menu ? menu.getAttribute('viewBox') : null, menuLook: JSON.stringify(G.icons.lookup('menu')),
      gearLook: JSON.stringify(G.icons.lookup('gear')), coinLook: JSON.stringify(G.icons.lookup('coin')),
      coinVB: G.icons.el('coin').getAttribute('viewBox'), coinStroke: G.icons.el('coin').getAttribute('stroke'),
      chartBg: getComputedStyle(cv).backgroundColor, green: green, orange: orange,
      accentHead: getComputedStyle(document.querySelector('#win-zzaccent .win-head')).backgroundColor,
      font: getComputedStyle(document.body).fontSize, pref: G.prefs.get('skin.shell'),
      stored: (localStorage.getItem('skyrail.prefs') || '').indexOf('"skin.shell":"zztest"') >= 0,
      safeTop: G.ui.safeTop, tbBottom: document.getElementById('toolbar').getBoundingClientRect().bottom,
      closeVB: document.querySelector('#win-finance .win-close svg').getAttribute('viewBox'),
      titleText: title ? title.textContent : '', errors: G.errors.count,
    };
  })()`);
  check(s1.attr === 'zztest' && s1.last && s1.css > 100, 'html[data-skin] is set and <style id="skin"> carries the skin, last in <head>');
  check(s1.paper === 'rgb(32, 38, 46)' && s1.radius === '0px' && s1.headH === '22px', `the window computes the skin tokens (paper ${s1.paper}, radius ${s1.radius}, head ${s1.headH})`);
  check(s1.hud === 'hud-classic' && s1.accentMode === 'title', 'the HUD class and the window accent mode follow the skin');
  check(s1.set === 'zzgrid16' && s1.menuVB === '0 0 16 16', `the toolbar is rebuilt with the skin's icon set (menu: ${s1.menuLook})`);
  check(/"native":"burger"/.test(s1.menuLook) && /"set":"zzgrid16","native":"gear"/.test(s1.gearLook), 'a name resolves natively or through the alias table');
  check(/"set":"stroke24"/.test(s1.coinLook) && s1.coinVB === '0 0 24 24' && s1.coinStroke === 'currentColor', 'a name the set lacks falls back to stroke24 with its own viewBox and stroke');
  check(s1.closeVB === '0 0 24 24' && s1.titleText.length > 0, 'the open windows are rebuilt (close icon, title)');
  check(s1.chartBg === 'rgb(16, 20, 26)' && s1.green > 20 && s1.orange === 0, `the chart uses the skin palette (bg ${s1.chartBg}, ${s1.green} series pixels, ${s1.orange} modern ones)`);
  check(s1.accentHead === 'rgb(140, 58, 42)', 'a skin that shows accents paints the head in the window colour: ' + s1.accentHead);
  check(s1.font === (lang === 'zh' ? '12px' : '11px'), 'the skin font size applies per language: ' + s1.font);
  check(s1.safeTop < top0 && Math.abs(s1.safeTop - Math.round(s1.tbBottom + 2)) <= 1, `the safe top follows the new toolbar (${top0} -> ${s1.safeTop})`);
  check(s1.pref === 'zztest' && s1.stored, 'the choice is kept in G.prefs and the browser storage');
  check(s1.errors === 0, 'no errors');
  await shot('zztest');

  // ---- back to modern: pixel-identical
  await js(`(function () { G.ui.closeWindow('zzaccent'); G.shellSkin.set('modern'); G.ui.getWindow('finance').focus(); return 1; })()`);
  await settle();
  const s2 = await js(`({ attr: document.documentElement.getAttribute('data-skin'), css: document.getElementById('skin').textContent, set: G.icons.active(), hud: document.getElementById('hud').className, pref: G.prefs.get('skin.shell') })`);
  check(s2.attr === 'modern' && s2.set === 'stroke24' && s2.hud === 'hud-modern' && s2.pref === 'modern', 'switching back restores the modern attribute, icon set, HUD class and preference');
  check(!/zztest/.test(s2.css), 'the test skin rules are gone');
  const after = await grab();
  // Identical, or within the antialiasing noise a rebuild alone gives on main:
  // the status bar sits at a fractional x (it is centred), and a rebuilt one
  // differs there by at most 4 levels in a few edge pixels (G.ui.relang()
  // on the stage-3 build shows the same). Anything larger fails.
  const NOISE = 4;
  for (const k of Object.keys(before)) {
    const d = Buffer.compare(before[k], after[k]) === 0 ? { n: 0, max: 0 }
      : await page.evaluate(async ([a, b]) => {
        const load = (u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; });
        const [x, y] = await Promise.all([load(a), load(b)]);
        if (x.width !== y.width || x.height !== y.height) return { n: -1, max: 255 };
        const c = document.createElement('canvas'); c.width = x.width; c.height = x.height;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(x, 0, 0); const p = g.getImageData(0, 0, c.width, c.height).data;
        g.clearRect(0, 0, c.width, c.height); g.drawImage(y, 0, 0); const q = g.getImageData(0, 0, c.width, c.height).data;
        let n = 0, max = 0;
        for (let i = 0; i < p.length; i += 4) {
          const m = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]), Math.abs(p[i + 3] - q[i + 3]));
          if (m) { n++; if (m > max) max = m; }
        }
        return { n, max };
      }, ['data:image/png;base64,' + before[k].toString('base64'), 'data:image/png;base64,' + after[k].toString('base64')]);
    if (d.max > NOISE) { fs.writeFileSync(path.resolve(api.root, OUT, `${tag}-${k}-before.png`), before[k]); fs.writeFileSync(path.resolve(api.root, OUT, `${tag}-${k}-after.png`), after[k]); }
    check(d.max <= NOISE, `back on modern, the ${k} looks as before the switch (${d.n} pixels differ, by at most ${d.max} levels)`);
  }

  // ---- windows keep their places over a round trip of shell skins: a window that another skin's
  // sizes pushed inside the page goes back to where it was put (one at the bottom edge, one at the
  // right edge, a few in between), in both directions
  if (await js(`G.shellSkin.list().indexOf('classic') >= 0`)) {
    const where = () => js(`(function () { var o = {}; Object.keys(G.ui.windows).sort().forEach(function (id) { var r = G.ui.windows[id].el.getBoundingClientRect(); o[id] = Math.round(r.left) + ',' + Math.round(r.top); }); return JSON.stringify(o); })()`);
    await js(`(function () {
      G.ui.closeAllWindows(); G.shellSkin.set('modern');
      G.economy.openWindow('graphs'); G.ui.openMenu('options'); G.ui.openHelp(); G.weather.openWindow();
      var ids = Object.keys(G.ui.windows).sort(), H = window.innerHeight, W = window.innerWidth;
      ids.forEach(function (id, i) { var w = G.ui.windows[id]; w.moveTo(i === 0 ? 40 : i === 1 ? W : 120 + 60 * i, i === 0 ? H : 140 + 40 * i); });
      return ids.length;
    })()`);
    await settle();
    for (const [a, b] of [['modern', 'classic'], ['classic', 'modern']]) {
      await js(`G.shellSkin.set('${a}')`); await settle();
      const p0 = await where();
      await js(`G.shellSkin.set('${b}')`); await settle();
      const p1 = await where();
      await js(`G.shellSkin.set('${a}')`); await settle();
      const p2 = await where();
      check(p2 === p0, `windows are back in their places after ${a} -> ${b} -> ${a} (${p0}${p1 === p0 ? '' : '; on ' + b + ' ' + p1})`);
    }
    await js(`G.ui.closeAllWindows(); G.shellSkin.set('modern'); G.economy.openWindow('graphs'); 1`);
  }

  // ---- the title screen (it closes every window): the logo comes from the skin
  const logo = await js(`(function () { G.shellSkin.set('zztest'); G.ui.title.show(); var ok = !!document.querySelector('#title #zz-logo'); G.ui.title.hide(); return ok; })()`);
  check(logo, 'the title logo comes from G.shellSkin.logo()');

  const logo0 = await js(`(function () { G.shellSkin.set('modern'); G.ui.title.show(); var el = document.querySelector('#title .scn-logo svg'); var ok = !!el && !document.querySelector('#title #zz-logo'); G.ui.title.hide(); return ok; })()`);
  check(logo0, 'and the modern logo is back on modern');

  // ---- persistence over a reload
  await js(`G.shellSkin.set('zztest')`);
  page = await api.reopen();
  const s3 = await page.evaluate(`({ pref: G.prefs.get('skin.shell'), id: G.shellSkin.id(), attr: document.documentElement.getAttribute('data-skin'), errors: G.errors.count + ((window.__errs || {}).count || 0) })`);
  check(s3.pref === 'zztest' && s3.id === 'modern' && s3.attr === 'modern' && s3.errors === 0, 'after a reload the stored choice is kept; unregistered there, it falls back to modern without errors');
  await page.evaluate(`(function () { localStorage.removeItem('skyrail.prefs'); return 1; })()`);
};
