// i18n audit (P-SHELL-2, docs/fusion/PLAN.md 3.8): the code asks only for
// strings that exist, and the presentation files write no text of their own.
//   * every key named literally in the sources (G.t('a.b'), label: 'a.b',
//     tip / title / text / empty / placeholder / nameKey props) is in the
//     English and the Chinese table
//   * no *.ui.js puts a literal word on screen: text, textContent,
//     innerText and innerHTML take keys or G.t results, never English
//   * quantities in text go through the unit placeholders or G.fmt: no
//     string of either table writes a unit after a placeholder itself
//     ("{n} m", "{n} 米", "{n} km/h", "{n}°C")
// The runtime half (no key and no English in a Chinese window, at three
// sizes) is tools/ui-matrix.mjs.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SRC } from './harness.mjs';
import { i18nAddArgs } from './i18n.test.mjs';

const KEY = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9_-]+)+$/;

/** The source with comments blanked out (strings kept), so a key in a comment is not taken for a use. */
function code(file) {
  const src = fs.readFileSync(path.join(SRC, file), 'utf8');
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const ch = src[i], nx = src[i + 1];
    if (ch === '/' && nx === '/' && !/[\w)\]]\s*$/.test(out.slice(-3))) { const j = src.indexOf('\n', i); i = j < 0 ? src.length : j - 1; continue; }
    if (ch === '/' && nx === '*') { const j = src.indexOf('*/', i + 2); i = j < 0 ? src.length : j + 1; continue; }
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      for (; j < src.length && src[j] !== ch; j++) if (src[j] === '\\') j++;
      out += src.slice(i, j + 1); i = j; continue;
    }
    out += ch;
  }
  return out;
}

export default async function (G, t) {
  const files = fs.readdirSync(SRC).filter((n) => n.endsWith('.js') && !/^97-example/.test(n)).sort();
  const tables = { en: { ...G.i18n.tables.en }, zh: { ...G.i18n.tables.zh } };
  for (const f of files.filter((n) => n.endsWith('.ui.js'))) {
    for (const arg of i18nAddArgs(fs.readFileSync(path.join(SRC, f), 'utf8'))) {
      const v = vm.runInNewContext('(' + arg + ')', {});
      for (const lang of Object.keys(v)) Object.assign(tables[lang], v[lang]);
    }
  }

  // ---- the names a player picks between are not shared: a ride type, a shop, a scenery piece, a
  // built-in layout (its name before the parenthesis), an award or a scenario reads as one thing
  // only, in either language (a layout named after a ride type sent players to the wrong menu)
  const NAMED = /^(ride\.type|scenery\.item|track\.design|award\.[^.]+\.name$|scn\.[^.]+\.name$)/;
  for (const lang of ['en', 'zh']) {
    const seen = {}, clash = [];
    for (const k in tables[lang]) {
      if (!NAMED.test(k) || /\.(desc|brief|tip)$/.test(k)) continue;
      if (/^(ride\.type|scenery\.item|track\.design)\./.test(k) && k.split('.').length < 3) continue;
      const v = String(tables[lang][k]).replace(/\s*[（(].*$/, '').trim().toLowerCase();
      if (!v) continue;
      if (seen[v] && seen[v] !== k) clash.push(seen[v] + ' = ' + k + ' (' + v + ')'); else seen[v] = k;
    }
    t.eq(clash.length, 0, lang + ': names shared by two things: ' + clash.join('; '));
  }

  // ---- every literal key exists in both languages
  const missing = [];
  const USE = [
    /\bG\.t(?:Err)?\(\s*'([^']+)'/g,                                                 // G.t('a.b' ...
    /\b(?:label|tip|title|text|empty|placeholder|nameKey|briefKey)\s*:\s*'([^']+)'/g,  // {label: 'a.b'}
    /\bG\.fail\(\s*'([^']+)'/g,
  ];
  let uses = 0;
  for (const f of files) {
    const src = code(f);
    for (const re of USE) {
      for (const m of src.matchAll(re)) {
        const k = m[1];
        if (!KEY.test(k)) continue;
        uses++;
        if (tables.en[k] === undefined || tables.zh[k] === undefined) missing.push(f + ': ' + k);
      }
    }
  }
  t.ok(uses > 800, 'literal keys found: ' + uses);
  t.eq(missing.length, 0, 'keys used but not in both tables: ' + [...new Set(missing)].slice(0, 12).join(', '));

  // ---- the presentation files write no words of their own
  const literal = [];
  for (const f of files.filter((n) => n.endsWith('.ui.js'))) {
    const src = code(f);
    const res = [
      /\b(?:text|title|tip|label|placeholder|empty)\s*:\s*'([^']*)'/g,
      /\.(?:textContent|innerText|innerHTML)\s*=\s*'([^']*)'/g,
      /\bh\('[^']*',\s*'([^']*)'\)/g,
    ];
    for (const re of res) {
      for (const m of src.matchAll(re)) {
        const s = m[1];
        if (KEY.test(s) || /\.$/.test(s) || !/[A-Za-z]{2,}/.test(s)) continue;
        if (/[{};:#]/.test(s) && /[{}]/.test(s)) continue;       // a stylesheet written into a style element
        literal.push(f + ': "' + s.slice(0, 40) + '"');
      }
    }
  }
  t.eq(literal.length, 0, 'literal text in the presentation files: ' + literal.slice(0, 8).join(', '));

  // ---- quantities: the unit placeholders, never a unit written after a placeholder
  const UNIT = /\{\w+\}\s?(m|km\/h|m\/s|ft|mph|°C|°F|米|公里\/小时|米\/秒|英尺|平方米)(?![\w一-鿿/])/;
  const units = [];
  for (const lang of ['en', 'zh']) for (const [k, v] of Object.entries(tables[lang])) if (!/^fmt\.u\./.test(k) && UNIT.test(String(v))) units.push(lang + ' ' + k + ': ' + v);
  t.eq(units.length, 0, 'strings that write a unit themselves: ' + units.slice(0, 8).join(', '));
}
