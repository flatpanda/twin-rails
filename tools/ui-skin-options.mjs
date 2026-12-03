// The look options of the game menu (K-SKIN-QA, docs/fusion/PLAN.md 4 and
// 4.6), a --pw script for tools/shot.mjs, found by tools/check.mjs:
//   USO_LANG=zh node tools/shot.mjs --size 1280x720 --strict --pw tools/ui-skin-options.mjs
// Screenshots go to USO_OUT (default .tmp/shots) as uso-<lang>-<width>-*.png.
// Drives the Options tab of the game menu the way a player does (the
// dropdowns' change events):
//   * the Look group has the preset, world art and windows rows, named in
//     the page's language
//   * Classic, Modern and Mixed switch both axes at once, in the same page
//     (a marker set on window survives: no reload), and the dropdowns show
//     the new state after the menu is rebuilt by the shell switch
//   * the world art and windows rows switch one axis each; a pair that is no
//     preset reads as Mixed
//   * the choice survives a reload of the page (G.prefs)
//   * no missing-art magenta in the main view in any combination
const OUT = process.env.USO_OUT || '.tmp/shots';

export default async (page, api) => {
  const lang = process.env.USO_LANG === 'zh' ? 'zh' : 'en';
  const tag = `uso-${lang}-${page.viewportSize().width}`;
  const fails = [];
  const check = (ok, msg) => { console.log('[ui-skin-options] ' + (ok ? 'ok    ' : 'FAIL  ') + msg); if (!ok) fails.push(msg); };
  let js = (c) => api.evalJs(c);

  const open = () => js(`(function () {
    G.i18n.setLang('${lang}', { noPersist: true });
    G.ui.closeAllWindows(); G.ui.openMenu('options'); G.ui.refresh();
    var w = G.ui.getWindow('sys.menu');
    var row = function (id) { var r = w.body.querySelector('[data-opt="' + id + '"]'); return r ? { label: r.querySelector('.w-label').textContent, value: r.querySelector('select').selectedOptions[0].textContent, options: [].map.call(r.querySelectorAll('option'), function (o) { return o.textContent; }) } : null; };
    return { preset: row('skinPreset'), art: row('skinArt'), shell: row('skinShell'), group: [].map.call(w.body.querySelectorAll('.w-group-title'), function (e) { return e.textContent; }) };
  })()`);
  // choose option `i` of a row as a player does: select it, fire change
  const choose = (id, value) => js(`(function () {
    var w = G.ui.getWindow('sys.menu'), sel = w.body.querySelector('[data-opt="${id}"] select');
    var opts = [].map.call(sel.options, function (o) { return o.textContent; }), i = opts.indexOf(${JSON.stringify(value)});
    if (i < 0) return 'no option ' + ${JSON.stringify(value)} + ' in ' + opts.join('|');
    sel.selectedIndex = i; sel.dispatchEvent(new Event('change'));
    return 'ok';
  })()`);
  const state = () => js(`({ art: G.skins.id(), shell: G.shellSkin.id(), attr: document.documentElement.getAttribute('data-skin'), marker: window.__usoMarker === 7,
    prefArt: G.prefs.get('skin.art'), prefShell: G.prefs.get('skin.shell'), preset: G.ui.skinPreset() })`);
  const magenta = () => js(`(function () { var v = G.render.main; v.draw(); var c = v.canvas, d = v.ctx.getImageData(0, 0, c.width, c.height).data, n = 0;
    for (var i = 0; i < d.length; i += 4) if (d[i] > 245 && d[i + 1] < 10 && d[i + 2] > 245) n++; return n; })()`);

  await js(`(function () {
    try { localStorage.removeItem('skyrail.prefs'); G.prefs.load(); } catch (e) {}
    G.debug.play(); G.scenarios.start('highcrest', { force: true, quiet: true }); G.debug.speed(0); G.weather.setFixed('fair');
    window.__usoMarker = 7; return 1;
  })()`);
  const T = await js(`(function () { var t = function (k) { G.i18n.setLang('${lang}', { noPersist: true }); return G.t(k); };
    return { classic: t('menu.skin.classic'), modern: t('menu.skin.modern'), mixed: t('menu.skin.mixed'), look: t('menu.opt.look'),
      artFlat: t('skin.art.flat'), artClassic: t('skin.art.classic'), shellModern: t('skin.shell.modern'), shellClassic: t('skin.shell.classic') }; })()`);

  let o = await open();
  check(o.group.includes(T.look), 'the options have a "' + T.look + '" group');
  check(o.preset && o.art && o.shell, 'with the preset, world art and windows rows');
  check(o.preset && o.preset.options.join('|') === [T.classic, T.modern, T.mixed].join('|'), 'presets: ' + (o.preset && o.preset.options.join(', ')));
  check(o.preset && o.preset.value === T.modern, 'a fresh profile starts on ' + T.modern);
  if (lang === 'zh') check(![o.preset, o.art, o.shell].some((r) => r && /[A-Za-z]{3,}/.test(r.label + r.options.join(''))), 'no English in the Chinese rows');
  await api.shot(`${OUT}/${tag}-modern.png`);

  const steps = [
    ['skinPreset', T.classic, { art: 'classic', shell: 'classic', preset: 'classic' }],
    ['skinPreset', T.modern, { art: 'flat', shell: 'modern', preset: 'modern' }],
    ['skinPreset', T.mixed, { art: 'classic', shell: 'modern', preset: 'mixed' }],
    ['skinShell', T.shellClassic, { art: 'classic', shell: 'classic', preset: 'classic' }],
    ['skinArt', T.artFlat, { art: 'flat', shell: 'classic', preset: 'mixed' }],
  ];
  for (const [row, value, want] of steps) {
    const t0 = Date.now();
    const r = await choose(row, value);
    const s = await state();
    o = await open();
    const ok = r === 'ok' && s.art === want.art && s.shell === want.shell && s.attr === want.shell && s.preset === want.preset && s.prefArt === want.art && s.prefShell === want.shell;
    check(ok, `${row} = ${value}: art ${s.art}, shell ${s.shell}, preset ${s.preset}, stored ${s.prefArt}/${s.prefShell} (${Date.now() - t0} ms) ${r === 'ok' ? '' : r}`);
    check(s.marker, '... in the same page (no reload)');
    const shownPreset = { classic: T.classic, modern: T.modern, mixed: T.mixed }[want.preset];
    check(o.preset.value === shownPreset && o.art.value === (want.art === 'classic' ? T.artClassic : T.artFlat) && o.shell.value === (want.shell === 'classic' ? T.shellClassic : T.shellModern),
      `... and the rebuilt menu shows ${o.preset.value} / ${o.art.value} / ${o.shell.value}`);
    check(await magenta() === 0, '... with no missing-art magenta in the world');
    await api.shot(`${OUT}/${tag}-${want.art}-${want.shell}.png`);
  }

  // the last choice (flat art, classic windows) survives a reload
  page = await api.reopen();
  js = (c) => api.evalJs(c);
  const after = await js(`({ art: G.skins.id(), shell: G.shellSkin.id(), attr: document.documentElement.getAttribute('data-skin'), errors: G.errors.count })`);
  check(after.art === 'flat' && after.shell === 'classic' && after.attr === 'classic', `after a reload: art ${after.art}, shell ${after.shell}`);
  await js(`(function () { try { localStorage.removeItem('skyrail.prefs'); } catch (e) {} return 1; })()`);
  if (fails.length) throw new Error('ui-skin-options: ' + fails.length + ' failure(s): ' + fails.join('; '));
  console.log('[ui-skin-options] ok  the look options switch both axes at once, persist, and need no reload');
};
