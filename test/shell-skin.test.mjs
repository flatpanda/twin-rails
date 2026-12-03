// The shell-skin seam without a browser (docs/fusion/PLAN.md 4.2,
// K-SHELL-SEAM): the chrome is tokenised (colour and radius literals only
// in the :root block of style.css, every token used is defined, the fixed
// token names exist), and G.shellSkin / the G.icons sets behave: register,
// switch, fall back to modern, chart palette, logo, preference. The
// switch in a real page (stylesheet, windows, HUD, pixels) is checked by
// tools/ui-shell-skin.mjs.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SRC } from './harness.mjs';

const FIXED = ['--paper', '--ink', '--line', '--accent', '--teal', '--radius', '--shadow', '--font', '--font-size',
  '--win-radius', '--win-border', '--win-shadow', '--head-h', '--head-bg', '--head-ink', '--tab-radius', '--btn-radius',
  '--btn-face', '--btn-face-hover', '--btn-face-down', '--bevel-hi', '--bevel-lo', '--inset-bg', '--ok', '--warn',
  '--bad', '--chart-bg', '--chart-ink', '--chart-grid'];
// set from JS, not in :root: the safe areas (80-ui) and a window's accent colours (Win())
const RUNTIME = /^--(safe-top|safe-bottom|wc|wc-hi|wc-lo|wb|wb-hi|wb-lo|wbtn|wtab)$/;
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\(/;
const RADIUS_PX = /border-radius:\s*(?!50%)\d/;

export default async function (G, t) {
  const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');

  // ---- style.css: tokens in :root, rules read tokens
  const css = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rootAt = css.indexOf(':root {'), rootEnd = css.indexOf('\n}', rootAt);
  t.ok(rootAt >= 0 && rootEnd > rootAt, 'style.css has a :root token block');
  const root = css.slice(rootAt, rootEnd), rules = css.slice(0, rootAt) + css.slice(rootEnd + 2);
  const defined = new Set([...root.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  t.deepEq(FIXED.filter((n) => !defined.has(n)), [], 'every fixed token name of PLAN 4.2 is defined');
  const lit = rules.split('\n').filter((l) => COLOUR.test(l.replace(/url\("[^"]*"\)/g, '')));
  t.deepEq(lit, [], 'no colour literal in the rules of style.css (they belong in :root)');
  t.deepEq(rules.split('\n').filter((l) => RADIUS_PX.test(l)), [], 'no border-radius literal in the rules of style.css (50% circles aside)');

  // ---- the module stylesheets of the chrome
  const MODULES = ['23-economy.ui.js', '64-weather.ui.js', '68-scenarios.ui.js', '69-minimap.ui.js', '81-table.ui.js', '83-hud.ui.js', '86-syswin.ui.js'];
  const used = new Set([...rules.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  for (const f of MODULES) {
    const src = read(f);
    // the text of each <style> block: from "textContent =" or "var CSS = [" to its join / semicolon
    const blocks = [...src.matchAll(/(?:textContent\s*=|var CSS\s*=)\s*([\s\S]*?)(?:\]\.join\([^)]*\);|';\n)/g)].map((m) => m[1]);
    t.ok(blocks.length > 0, f + ': its stylesheet is found');
    const text = blocks.join('\n');
    t.deepEq(text.split('\n').filter((l) => COLOUR.test(l)), [], f + ': no colour literal in its stylesheet');
    t.deepEq(text.split('\n').filter((l) => RADIUS_PX.test(l)), [], f + ': no border-radius literal in its stylesheet');
    for (const m of text.matchAll(/var\((--[\w-]+)/g)) used.add(m[1]);
  }
  for (const f of ['24-parkmgmt.ui.js', '60-research.ui.js', '62-marketing.ui.js']) {
    for (const m of read(f).matchAll(/'var\((--[\w-]+)\)'/g)) used.add(m[1]);
  }
  t.deepEq([...used].filter((n) => !defined.has(n) && !RUNTIME.test(n)).sort(), [], 'every token the chrome reads is defined in :root');

  // ---- G.shellSkin and the icon sets in a context of their own (no DOM)
  const events = [], emitted = [];
  const stored = {};
  const prefDefs = {};
  const H = {
    prefs: {
      define(n, d, v) { prefDefs[n] = { d, v }; },
      get(n) { const p = prefDefs[n]; const v = stored[n]; return v === undefined || (p.v && !p.v(v)) ? p.d : v; },
      set(n, v) { const p = prefDefs[n]; if (!p || (p.v && !p.v(v))) return false; if (H.prefs.get(n) === v) return true; stored[n] = v; H.events.emit('pref', n, v); return true; },
    },
    events: { on(n, fn) { events.push([n, fn]); }, emit(n, ...a) { emitted.push([n, ...a]); for (const [k, fn] of events) if (k === n) fn(...a); } },
    i18n: { add(o) { H.strings = o; } },
  };
  const ctx = vm.createContext({ G: H });
  vm.runInContext(read('79-shell-skin.ui.js'), ctx, { filename: '79-shell-skin.ui.js' });
  vm.runInContext(read('82-icons.ui.js'), ctx, { filename: '82-icons.ui.js' });
  const SK = H.shellSkin, IC = H.icons;
  t.eq(SK.id(), 'modern', 'the modern skin is active at load');
  t.deepEq(SK.list(), ['modern'], 'and it is the only one registered by the seam');
  t.ok(H.strings.en['skin.shell.modern'] && H.strings.zh['skin.shell.modern'], 'its name is in English and Chinese');
  t.ok(/<svg[\s\S]*<\/svg>$/.test(SK.logo()), 'modern carries the title logo');
  t.eq(SK.chart().series[0], '#f2643d', 'the modern chart palette starts with the old default line colour');
  t.eq(SK.seriesColor(1), '#17a398', 'a number picks a palette colour');
  t.eq(SK.seriesColor('#123456'), '#123456', 'a colour passes through');
  t.eq(IC.active(), 'stroke24', 'icons: stroke24 is active');
  t.ok(IC.has('coin') && IC.lookup('coin').set === 'stroke24', 'a core icon resolves in stroke24');

  SK.register('zz', {
    css: 'html[data-skin="zz"]{--paper:#000}', hud: 'classic', logo: '<svg id="zz"></svg>',
    chart: { bg: '#10141a', series: ['#00ff00'] },
    icons: { set: 'color20', svg: { burger: '<rect/>', zzonly: '<circle/>' }, alias: { menu: 'burger' } },
    font: { size: '11px', sizeZh: '12px' },
  });
  t.eq(SK.id(), 'modern', 'registering a skin does not switch to it');
  t.eq(SK.set('zz'), 'zz', 'set switches');
  t.eq(SK.hud(), 'classic', 'the HUD layout follows');
  t.eq(SK.logo(), '<svg id="zz"></svg>', 'the logo follows');
  t.eq(SK.chart().bg, '#10141a', 'the chart palette follows');
  t.eq(SK.chart().tipInk, '#fff6e6', 'keys the skin leaves out come from modern');
  t.eq(SK.seriesColor(3), '#00ff00', 'series indexes wrap around a short palette');
  t.eq(H.prefs.get('skin.shell'), 'zz', 'the choice is stored in G.prefs');
  t.ok(emitted.some((e) => e[0] === 'shellSkin' && e[1] === 'zz'), "'shellSkin' is emitted");
  t.eq(IC.active(), 'color20', 'the icon set follows');
  t.deepEq(IC.lookup('menu'), { set: 'color20', native: 'burger' }, 'a stroke24 name draws through the alias table');
  t.eq(IC.lookup('coin').set, 'stroke24', 'a name the set lacks falls back to stroke24');
  t.ok(!IC.has('nonesuch'), 'an unknown name has no icon (it draws the placeholder)');
  SK.set('modern');
  t.eq(IC.lookup('zzonly').set, 'color20', 'on modern, a name only another set has still resolves');
  t.deepEq(IC.lookup('burger'), { set: 'stroke24', native: 'menu' }, 'and an aliased name of another set finds its stroke24 icon');
  t.eq(SK.set('gone'), 'modern', 'an unknown id falls back to modern');
  H.prefs.set('skin.shell', 'zz');
  t.eq(SK.id(), 'zz', 'a preference change (as at boot) applies the skin');
  t.throws(() => SK.register('Bad id', {}), 'a bad id is refused');
}
