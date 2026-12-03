// i18n: every key exists in both languages, placeholders match, G.t works.
// UI-layer string tables are checked too: G.i18n.add({...}) blocks in
// *.ui.js files are evaluated in a sandbox with a stub G.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SRC } from './harness.mjs';

/**
 * Find the G.i18n.add(...) calls of a source text and return their argument
 * texts. Comments and string literals are skipped, so an apostrophe in a
 * comment or the marker inside a comment does not confuse the scan.
 */
export function i18nAddArgs(code) {
  const marker = 'G.i18n.add(';
  const out = [];
  let start = -1, depth = 0;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i], nx = code[i + 1];
    if (ch === '/' && nx === '/') { i = code.indexOf('\n', i); if (i < 0) break; continue; }
    if (ch === '/' && nx === '*') { i = code.indexOf('*/', i + 2); if (i < 0) break; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') {
      for (i++; i < code.length && code[i] !== ch; i++) if (code[i] === '\\') i++;
      continue;
    }
    if (start < 0) {
      if (ch === 'G' && code.startsWith(marker, i)) { i += marker.length - 1; start = i + 1; depth = 1; }
    } else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) { out.push(code.slice(start, i)); start = -1; }
  }
  return out;
}

/** Collect strings registered by a UI file by running only its i18n.add calls. */
function collectUiStrings(file, tables) {
  const code = fs.readFileSync(path.join(SRC, file), 'utf8');
  for (const arg of i18nAddArgs(code)) {
    try {
      const value = vm.runInNewContext('(' + arg + ')', {});
      for (const lang of Object.keys(value)) {
        tables[lang] = tables[lang] || {};
        Object.assign(tables[lang], value[lang]);
      }
    } catch (e) {
      throw new Error(`${file}: G.i18n.add argument must be a self-contained object literal (${e.message})`);
    }
  }
}

export default async function (G, t) {
  // The scanner survives comments, quotes in comments and commented-out calls.
  const tricky = [
    "// the guest's thoughts; see G.i18n.add(...) below",
    "/* G.i18n.add({ en: { 'no': 'x' } }) is how it's done */",
    "var s = \"it's (fine\";",
    "G.i18n.add({",
    "  // the ride's name (shown in the window)",
    "  en: { 'a.b': 'It\\'s (ok)' },  /* don't worry */",
    "  zh: { 'a.b': '没问题）' },",
    "});",
  ].join('\n');
  const found = i18nAddArgs(tricky);
  t.eq(found.length, 1, 'one real call found');
  t.deepEq(vm.runInNewContext('(' + found[0] + ')', {}), { en: { 'a.b': "It's (ok)" }, zh: { 'a.b': '没问题）' } });

  const tables = { en: { ...G.i18n.tables.en }, zh: { ...G.i18n.tables.zh } };
  for (const f of fs.readdirSync(SRC).filter((n) => n.endsWith('.ui.js')).sort()) collectUiStrings(f, tables);

  const en = Object.keys(tables.en), zh = Object.keys(tables.zh);
  t.ok(en.length > 30, 'has strings: ' + en.length);
  const missingZh = en.filter((k) => tables.zh[k] === undefined);
  const missingEn = zh.filter((k) => tables.en[k] === undefined);
  t.eq(missingZh.length, 0, 'keys missing in zh: ' + missingZh.slice(0, 12).join(', '));
  t.eq(missingEn.length, 0, 'keys missing in en: ' + missingEn.slice(0, 12).join(', '));

  // Placeholders must match between languages, and no value may be empty.
  const ph = (s) => (String(s).match(/\{\w+(?:#\w+)?\}/g) || []).sort().join(',');      // plain and unit placeholders ({h#len})
  const bad = en.filter((k) => ph(tables.en[k]) !== ph(tables.zh[k]));
  t.eq(bad.length, 0, 'placeholder mismatch: ' + bad.slice(0, 8).join(', '));
  const empty = en.filter((k) => tables.en[k] === '' || tables.zh[k] === '');
  t.eq(empty.length, 0, 'empty strings: ' + empty.slice(0, 8).join(', '));
  // CJK spacing in the Chinese templates (docs/glossary.md, writing rules):
  // a Latin word or a figure written into the text stands apart from the Han
  // characters ("按 Enter", "第 3 段"); words glued on purpose are "3月" and
  // "T恤". A filled-in name is written tight ("{name}发生故障"): G.t adds the
  // space itself when the name ends in a Latin letter or a digit. The year of
  // a date is tight like the dates of G.fmt ("第{year}年").
  const HAN = '[\\u3400-\\u9fff]';
  const glued = new RegExp(HAN + '[A-Za-z0-9]|[A-Za-z0-9]' + HAN);
  const NAMES = 'name|ride|shop|thought|what|kart|item|park|guest|staff|award|scenario|category';
  const spacedName = new RegExp(HAN + ' \\{(?:' + NAMES + ')\\}|\\{(?:' + NAMES + ')\\} ' + HAN);
  const cjk = [];
  for (const k of en) {
    const z = String(tables.zh[k]), bare = z.replace(/\{[^{}]*\}/g, '·').replace(/\d+月|T恤/g, '·');
    if (glued.test(bare)) cjk.push(k + ': ' + z);
    if (spacedName.test(z)) cjk.push(k + ' (spaced name): ' + z);
    if (/第 \{year\} ?年|第\{year\} 年/.test(z)) cjk.push(k + ' (year): ' + z);
  }
  t.eq(cjk.length, 0, 'CJK spacing: ' + cjk.slice(0, 8).join(' | '));
  // zh values should actually be Chinese unless they are symbols / numbers.
  const untranslated = en.filter((k) => /[A-Za-z]{4,}/.test(tables.en[k]) && tables.en[k] === tables.zh[k]);
  t.eq(untranslated.length, 0, 'identical en/zh text: ' + untranslated.slice(0, 8).join(', '));

  // Runtime behaviour.
  G.i18n.add({ en: { 'x.hello': 'Hello {name}, you owe {amount}' }, zh: { 'x.hello': '{name}你好，你欠{amount}' } });
  G.i18n.setLang('en');
  t.eq(G.t('x.hello', { name: 'Ann', amount: 5 }), 'Hello Ann, you owe 5');
  t.eq(G.t('x.hello', { name: 'Ann' }), 'Hello Ann, you owe {amount}', 'missing params stay visible');
  t.eq(G.t('no.such.key'), 'no.such.key');
  let seen = null;
  G.events.on('lang', (l) => { seen = l; });
  G.i18n.setLang('zh');
  t.eq(seen, 'zh');
  t.eq(G.t('x.hello', { name: '安', amount: 5 }), '安你好，你欠5');
  t.eq(G.t('err.noMoney'), '资金不足');
  // Params may be translatable references, resolved at render time.
  G.i18n.add({
    en: { 'x.broken': '{name} has broken down', 'x.ride': 'Carousel {n}', 'x.kind': 'Merry {what}', 'x.what': 'thing' },
    zh: { 'x.broken': '{name}发生故障', 'x.ride': '旋转木马 {n}', 'x.kind': '欢乐{what}', 'x.what': '东西' },
  });
  const ref = { name: { key: 'x.ride', params: { n: 1 } } };
  t.eq(G.t('x.broken', ref), '旋转木马 1 发生故障', 'CJK auto-spacing after a Latin or digit edge');
  G.i18n.setLang('en');
  t.eq(G.t('x.broken', ref), 'Carousel 1 has broken down', 'a stored reference follows the language');
  t.eq(G.t('x.broken', { name: { key: 'x.kind', params: { what: { key: 'x.what' } } } }), 'Merry thing has broken down', 'references nest');
  t.eq(G.t('x.broken', { name: 'Typed by player' }), 'Typed by player has broken down');
  t.eq(G.tv({ key: 'x.ride', params: { n: 2 } }), 'Carousel 2'); t.eq(G.tv('plain'), 'plain'); t.eq(G.tv(7), '7'); t.eq(G.tv(null), '');
  t.eq(G.tErr(G.fail('x.broken', ref)), 'Carousel 1 has broken down');
  G.i18n.setLang('zh');
  G.i18n.add('en', { 'x.onlyEn': 'English only' });
  t.eq(G.t('x.onlyEn'), 'English only', 'falls back to English');
  delete G.i18n.tables.en['x.onlyEn'];
  G.i18n.toggle(); t.eq(G.i18n.lang, 'en');
  G.i18n.setLang('xx'); t.eq(G.i18n.lang, 'en', 'unknown language falls back');
  // Persistence through the storage shim, and locale detection.
  G.i18n.setLang('zh');
  G.i18n.lang = 'en';
  G.i18n.detect();
  t.eq(G.i18n.lang, 'zh', 'restored from storage');
  G.platform.storage.remove('skyrail.lang');
  G.platform.locale = () => 'zh-CN';
  G.i18n.lang = 'en';
  G.i18n.detect();
  t.eq(G.i18n.lang, 'zh', 'detected from locale');
  G.newGame({ seed: 1, mapSize: 16 });
  t.eq(G.fmt.date(G.state.clock), '第1年 3月1日');

  // ---- how money and dates are written is the player's choice (G.prefs)
  G.i18n.setLang('en');
  const c = { day: 5, month: 2, year: 3 };
  t.eq(G.fmt.money(123456), '$1,234.56'); t.eq(G.fmt.currency('1.25M'), '$1.25M');
  t.eq(G.fmt.date(c), 'March 5, Year 3'); t.eq(G.fmt.dateShort(c), 'Mar 5'); t.eq(G.fmt.monthYear(2, 3), 'March, Year 3');
  const prefEvents = [];
  const onPref = G.events.on('pref', (name, v) => prefEvents.push(name + '=' + v));
  t.ok(G.prefs.set('date', 'dmy'));
  t.eq(G.fmt.date(c), '5 March, Year 3'); t.eq(G.fmt.dateShort(c), '5 Mar');
  G.prefs.set('date', 'num');
  t.eq(G.fmt.date(c), 'Y3-03-05'); t.eq(G.fmt.dateShort(c), '03-05'); t.eq(G.fmt.monthYear(2, 3), 'Y3-03');
  G.i18n.setLang('zh');
  t.eq(G.fmt.date(c), '第3年 03-05'); t.eq(G.fmt.monthYear(11, 3), '第3年 12月');
  G.prefs.set('date', 'long');
  t.eq(G.fmt.date(c), '第3年 3月5日'); t.eq(G.fmt.dateShort(c), '3月5日');
  G.i18n.setLang('en');
  t.eq(G.prefs.set('date', 'nonsense'), false); t.eq(G.prefs.get('date'), 'long');
  t.eq(G.prefs.set('no.such.pref', 1), false); t.eq(G.prefs.get('no.such.pref'), undefined);
  G.prefs.set('money', 'euroAfter');
  t.eq(G.fmt.money(123456), '1.234,56 €'); t.eq(G.fmt.money(-250000, { whole: true }), '-2.500 €'); t.eq(G.fmt.money(5, { sign: true }), '+0,05 €');
  G.prefs.set('money', 'pound');
  G.prefs.set('money', 'pound');
  t.eq(G.fmt.money(123456), '£1,234.56'); t.eq(G.fmt.currency('1.25M'), '£1.25M');
  t.eq(G.fmt.money(123456, { style: 'krona' }), '1 234,56 kr'); t.eq(G.fmt.money(123456, { style: 'dollar' }), '$1,234.56');
  t.eq(G.fmt.int(1234567), '1,234,567', 'head counts keep their commas');
  t.deepEq(prefEvents, ['date=dmy', 'date=num', 'date=long', 'money=euroAfter', 'money=pound'], 'one event per change');
  for (const id of G.fmt.MONEY_STYLES) if (!/1.234.56/.test(G.fmt.money(123456, { style: id }))) t.fail('money style ' + id + ': ' + G.fmt.money(123456, { style: id }));
  // Kept under one key apart from the saves; a stored value that is no longer on offer reads as the default.
  t.deepEq(JSON.parse(G.platform.storage.get('skyrail.prefs')), { date: 'long', money: 'pound' });
  G.platform.storage.set('skyrail.prefs', JSON.stringify({ money: 'groats', date: 'dmy' }));
  G.prefs.load();
  t.eq(G.prefs.get('money'), 'dollar'); t.eq(G.prefs.get('date'), 'dmy');
  G.platform.storage.set('skyrail.prefs', 'not json');
  G.prefs.load();
  t.eq(G.prefs.get('date'), 'long');
  t.ok(G.prefs.names().indexOf('money') >= 0 && G.prefs.names().indexOf('autosaveEvery') >= 0);
  G.events.off('pref', onPref);

  // The win news adds the word 奖 after a positive award's name, so the name must not carry it too.
  const zhT = G.i18n.tables.zh;
  t.ok(zhT['award.news.won'].indexOf('{name}”奖') >= 0, 'the zh win news puts 奖 after the name: ' + zhT['award.news.won']);
  for (const d of G.awards.DEFS.filter((x) => x.positive)) {
    t.ok(!/奖$/.test(zhT['award.' + d.id + '.name']), 'zh award name without a second 奖: ' + zhT['award.' + d.id + '.name']);
  }
}
