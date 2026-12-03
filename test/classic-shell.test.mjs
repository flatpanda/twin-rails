// The classic shell skin without a browser (K-CL-SHELL, docs/fusion/PLAN.md
// 4.2-4.4): 79a-classic-shell.ui.js registers "classic" through
// G.shellSkin with every field of the seam; its stylesheet is scoped under
// html[data-skin="classic"] rule by rule; its colour icon set draws every
// name of the stroke24 set (natively or through an alias whose target
// exists), including the names other modules register; it carries the
// attribution of the code lifted from Lift Hill Tycoon. The look in a page
// is checked by tools/ui-classic-shell.mjs.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SRC } from './harness.mjs';

export default async function (G, t) {
  const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
  const src = read('79a-classic-shell.ui.js');
  t.ok(/Adapted from Lift Hill Tycoon \(MIT\), src\/style\.css/.test(src) && /src\/06_ui\.js:7-158/.test(src), 'the lifted code carries the attribution header');

  const stored = {}, prefDefs = {}, strings = [];
  const H = {
    prefs: {
      define(n, d, v) { prefDefs[n] = { d, v }; },
      get(n) { const v = stored[n]; return v === undefined ? prefDefs[n].d : v; },
      set(n, v) { stored[n] = v; return true; },
    },
    events: { on() {}, emit() {} },
    i18n: { add(o) { strings.push(o); } },
  };
  const ctx = vm.createContext({ G: H });
  for (const f of ['79-shell-skin.ui.js', '79a-classic-shell.ui.js', '82-icons.ui.js']) vm.runInContext(read(f), ctx, { filename: f });
  const SK = H.shellSkin, IC = H.icons, def = SK.get('classic');
  t.deepEq(SK.list(), ['modern', 'classic'], 'classic is registered after modern');
  const en = Object.assign({}, ...strings.map((s) => s.en)), zh = Object.assign({}, ...strings.map((s) => s.zh));
  t.ok(en['skin.shell.classic'] && zh['skin.shell.classic'] && def.label === 'skin.shell.classic', 'its name is in English and Chinese');
  t.eq(def.hud, 'classic', 'it uses the classic HUD layout');
  t.eq(def.window.accent, 'title', 'it paints window title bars in the window colour');
  t.eq(def.font.size, '11px', 'Verdana at 11 px');
  t.eq(def.font.sizeZh, '12px', 'and 12 px in Chinese');
  t.ok(/^Verdana/.test(def.font.family), 'the font is Verdana first');
  t.eq(def.chart.bg, '#10141a', "the chart plot is A's dark one");
  t.eq(def.chart.ink, '#a9b4c2', "with A's label ink");
  t.ok(def.chart.series.length >= 6, 'and a series palette');
  t.ok(/<svg[^>]*class="cls-logo"[\s\S]*animateMotion[\s\S]*<\/svg>$/.test(def.logo), "the logo is A's animated coaster");
  t.eq(typeof def.sounds['ui.click'], 'function', 'the skin brings its own click');

  // ---- the stylesheet: every rule under the skin's attribute
  const SCOPE = 'html[data-skin="classic"]';
  let css = def.css.replace(/@media[^{]+\{/g, '');
  const bad = [];
  for (const m of css.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const sel of m[1].split(',')) if (sel.trim() && !sel.trim().startsWith(SCOPE)) bad.push(sel.trim());
  }
  t.deepEq(bad, [], 'every rule of the stylesheet is scoped under ' + SCOPE);
  t.ok(!/@/.test(def.css.replace(/@media/g, '')), 'no unreplaced scope marker is left');

  // ---- the icon set
  SK.set('classic');
  t.eq(IC.active(), 'color20', 'switching makes the colour set active');
  const spec = def.icons, names = IC.names();
  const notClassic = names.filter((n) => { const l = IC.lookup(n); return !l || l.set !== 'color20'; });
  t.deepEq(notClassic, [], `every one of the ${names.length} core stroke24 names draws from the classic set`);
  const deadAlias = Object.keys(spec.alias).filter((k) => !spec.svg[spec.alias[k]]);
  t.deepEq(deadAlias, [], 'every alias points at a classic icon');
  // names registered by feature modules (track pieces, rides, weather, paths, scenery, terrain, keys)
  const MODULE_NAMES = ['tk.s', 'tk.l1', 'tk.r1', 'tk.l2', 'tk.r2', 'tk.l3', 'tk.r3', 'tk.xl', 'tk.xr', 'tk.s0', 'tk.s2', 'tk.s6', 'tk.s-2', 'tk.s-6',
    'ride.gentle', 'ride.thrill', 'ride.transport', 'ride.list', 'cloudSun', 'storm', 'noentry', 'signpost', 'waitBoard', 'landmark', 'flower', 'roller', 'keyboard'];
  t.deepEq(MODULE_NAMES.filter((n) => !spec.svg[n] && !spec.svg[spec.alias[n]]), [], 'and so does every name a feature module registers');
  t.ok(spec.svg.land !== spec.svg.hills && IC.lookup('terrain').native === 'hills' && IC.lookup('land').native === 'land', "the land-rights flag and the terrain hills keep this game's meaning");
  t.ok(Object.keys(spec.svg).length >= 140, `A's icons and the new ones are all there (${Object.keys(spec.svg).length})`);
  SK.set('modern');
  t.eq(IC.active(), 'stroke24', 'back on modern, stroke24 is active again');
}
