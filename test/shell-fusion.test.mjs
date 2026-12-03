// Stage-3 shell ports (track P-SHELL, docs/fusion/PLAN.md 3.8): CJK
// auto-spacing in G.t / G.tv, save thumbnails and the slot summary, and
// refusing a save of the other game. The browser half (units option, the
// rating meter, thumbnails in the save tab, view-option toggles) is in
// tools/ui-shell-fusion.mjs.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { SRC } from './harness.mjs';

export default async function (G, t) {
  // ---- CJK auto-spacing (a-cjk-spacing)
  G.i18n.add({
    en: { 'test.cjk.fix': 'Fix {name}?', 'test.cjk.broke': '{name} broke', 'test.cjk.pad': 'Year {n} of {name}' },
    zh: { 'test.cjk.fix': '翻新{name}吗', 'test.cjk.broke': '{name}坏了', 'test.cjk.pad': '{name} 第 {n} 年' },
  });
  G.i18n.setLang('zh', { noPersist: true });
  const T = (k, p) => G.t(k, p);
  t.eq(T('test.cjk.fix', { name: '旋转木马 1' }), '翻新旋转木马 1 吗', 'a name ending in a digit is spaced from the Han text after it');
  t.eq(T('test.cjk.fix', { name: 'Thunder' }), '翻新 Thunder 吗', 'a Latin name is spaced on both sides');
  t.eq(T('test.cjk.broke', { name: 'K歌房 2' }), 'K歌房 2 坏了', 'a token glued to a Han word at the start stays one word');
  t.eq(T('test.cjk.fix', { name: '卡拉OK' }), '翻新卡拉OK吗', 'a Latin token glued to a Han word at the end stays one word');
  t.eq(T('test.cjk.fix', { name: 'T恤' }), '翻新T恤吗', '"T恤" is one word');
  t.eq(T('test.cjk.fix', { name: G.fmt.money(120000) }), '翻新$1,200.00吗', 'money is left alone');
  t.eq(T('test.cjk.broke', { name: 12 }), '12坏了', 'a number param is left alone');
  t.eq(T('test.cjk.broke', { name: '12' }), '12坏了', 'a figure without letters is left alone');
  t.eq(T('test.cjk.pad', { name: 'Loop', n: 2 }), 'Loop 第 2 年', 'a hand-inserted space is not doubled');
  t.eq(T('test.cjk.fix', { name: { key: 'test.cjk.broke', params: { name: 'Zip 3' } } }), '翻新 Zip 3 坏了吗', 'a translatable reference is spaced like a plain value');
  t.eq(G.tv(['过山车', 'Z9', '号']), '过山车 Z9 号', 'the parts of a composed text are spaced where they meet');
  // a ride's default name inside a stored message
  const msg = { key: 'test.cjk.fix', params: { name: { key: 'test.cjk.broke', params: { name: '飞椅' } } } };
  t.eq(G.tv(msg), '翻新飞椅坏了吗', 'Han meeting Han needs no space');
  G.i18n.setLang('en', { noPersist: true });
  t.eq(T('test.cjk.fix', { name: 'Thunder' }), 'Fix Thunder?', 'English text is untouched');

  // ---- units (a-units): 81-fmt.ui.js only needs G.prefs, G.t and G.ui.onInit
  const hooks = [];
  G.ui = G.ui || { onInit: (fn) => hooks.push(fn) };
  vm.runInNewContext(fs.readFileSync(path.join(SRC, '81-fmt.ui.js'), 'utf8'), { G }, { filename: 'src/81-fmt.ui.js' });
  const F = G.fmt;
  t.eq(G.prefs.get('units'), 'metric', 'metric by default');
  t.eq(F.speed(15), '54 km/h'); t.eq(F.len(12), '12 m'); t.eq(F.height(30.4), '30 m'); t.eq(F.temp(21.4), '21°C');
  t.eq(F.len(1.25, { digits: 1 }), '1.3 m', 'decimals on request');
  // a tiny negative reading rounds to zero, never to "-0.0" (live telemetry)
  t.eq(F.num(-0.02, 1), '0.0', 'no negative zero'); t.eq(F.num(-0.4, 0), '0'); t.eq(F.num(-0.06, 1), '-0.1');
  t.eq(F.speedFine(-0.01), '0.0 m/s', 'no negative zero in a fine speed');
  t.ok(G.prefs.set('units', 'imperial'), 'imperial is a valid choice');
  t.eq(F.units(), 'imperial');
  t.eq(F.speed(15), '34 mph'); t.eq(F.len(12), '39 ft'); t.eq(F.temp(21), '70°F'); t.eq(F.temp(-40), '-40°F');
  t.eq(F.speed(15, { units: 'metric' }), '54 km/h', 'a given system wins over the preference');
  t.ok(!G.prefs.set('units', 'furlongs'), 'other systems are refused');
  G.i18n.setLang('zh', { noPersist: true });
  t.eq(F.speed(15), '34 英里/小时'); t.eq(F.len(12), '39 英尺');
  G.prefs.set('units', 'metric');
  t.eq(F.unitSample(), '公里/小时 · 米 · °C', 'the units the option shows'); t.eq(F.unitSample('imperial'), '英里/小时 · 英尺 · °F');
  G.i18n.setLang('en', { noPersist: true });

  // ---- quantities in text templates ({name#unit}, 01-i18n.js): the sim's messages and the UI's strings alike
  G.i18n.add({
    en: { 'test.u.tall': 'Too tall: {n#len} allowed', 'test.u.fix': 'At {40#kmhN} to {60#kmh}', 'test.u.mix': '{d#len1}, {v#speed}, {c#temp}, {a#area}, {w#mps}' },
    zh: { 'test.u.tall': '太高了：只允许{n#len}', 'test.u.fix': '以 {40#kmhN} 至 {60#kmh}通过', 'test.u.mix': '{d#len1}，{v#speed}，{c#temp}，{a#area}，{w#mps}' },
  });
  t.eq(T('test.u.tall', { n: 20 }), 'Too tall: 20 m allowed');
  t.eq(T('test.u.fix'), 'At 40 to 60 km/h', 'a figure written into the template needs no params');
  t.eq(T('test.u.mix', { d: 1.26, v: 15, c: 21, a: 1600, w: 1.5 }), '1.3 m, 54 km/h, 21°C, 1,600 m², 1.5 m/s');
  G.prefs.set('units', 'imperial');
  t.eq(T('test.u.tall', { n: 20 }), 'Too tall: 66 ft allowed');
  t.eq(T('test.u.fix'), 'At 25 to 37 mph');
  t.eq(T('test.u.mix', { d: 1.26, v: 15, c: 21, a: 1600, w: 1.5 }), '4.1 ft, 34 mph, 70°F, 17,222 sq ft, 4.9 ft/s');
  t.eq(F.unitName('speed') + ' ' + F.unitName('len') + ' ' + Math.round(F.toUnits('speed', 10)), 'mph ft 22');
  G.i18n.setLang('zh', { noPersist: true });
  t.eq(T('test.u.tall', { n: 20 }), '太高了：只允许 66 英尺', 'the quantity is spaced from the Han text');
  G.prefs.set('units', 'metric');
  t.eq(T('test.u.fix'), '以 40 至 60 公里/小时通过');
  G.i18n.setLang('en', { noPersist: true });

  // ---- save thumbnails and the slot summary (a-save-thumbs)
  G.newGame({ seed: 7 });
  const SV = G.save, st = G.platform.storage;
  const pic = (n) => 'data:image/jpeg;base64,' + 'A'.repeat(n);
  t.eq(SV.thumbnail, null, 'headless: nobody makes pictures');
  t.ok(SV.toSlot('plain').ok, 'a save without a picture');
  let e = SV.slots()[0];
  t.eq(e.thumb, false); t.eq(SV.thumb('plain'), null);
  t.eq(e.cash, G.finance.cash(), 'the slot keeps the cash'); t.eq(e.guests, G.park.guests()); t.eq(e.rating, Math.round(G.park.rating()));
  t.ok(SV.toSlot('pic', { thumb: pic(100) }).ok);
  e = SV.slots()[0];
  t.eq(e.slot, 'pic'); t.eq(e.thumb, true, 'the picture is kept'); t.eq(SV.thumb('pic'), pic(100));
  t.ok(SV.load(st.get('skyrail.save.pic')).ok, 'the save itself is untouched by the picture');
  SV.toSlot('pic', { thumb: null });
  t.eq(SV.thumb('pic'), null, 'saving over a slot without a picture drops the old one');
  SV.toSlot('pic', { thumb: 'javascript:alert(1)' });
  t.eq(SV.thumb('pic'), null, 'only image data URLs are kept');
  SV.toSlot('pic', { thumb: pic(30000) });
  t.eq(SV.thumb('pic'), null, 'an oversized picture is not kept');
  SV.thumbnail = () => pic(50);
  SV.toSlot('quick');
  t.eq(SV.thumb('quick'), pic(50), 'a save without a picture asks S.thumbnail');
  SV.thumbnail = () => { throw new Error('no canvas'); };
  t.ok(SV.toSlot('quick').ok, 'a failing picture maker does not stop the save');
  SV.thumbnail = null;
  SV.toSlot('pic', { thumb: pic(80) });
  SV.deleteSlot('pic');
  t.eq(st.get('skyrail.thumb.pic'), null, 'deleting a slot deletes its picture');
  // a full storage gives up the oldest pictures before it refuses a save
  SV.toSlot('old', { thumb: pic(4000) });
  SV.toSlot('mid', { thumb: pic(4000) });
  // the storage is full until a picture is removed: first the save, then its picture
  const realSet = st.set, realRemove = st.remove;
  let freed = 0;
  st.remove = function (k) { if (k.startsWith('skyrail.thumb.') && st.get(k)) freed++; return realRemove.call(st, k); };
  st.set = function (k, v) { return (k === 'skyrail.save.mid' || k === 'skyrail.thumb.mid') && freed < 1 ? false : realSet.call(st, k, v); };
  SV.deleteSlot('quick'); freed = 0;
  realRemove.call(st, 'skyrail.thumb.mid');
  const r = SV.toSlot('mid', { thumb: pic(4000) });
  st.set = realSet; st.remove = realRemove;
  t.ok(r.ok, 'the save went in');
  t.eq(SV.thumb('old') === null, true, 'the oldest picture made room');
  t.eq(SV.thumb('mid') === pic(4000), true, 'the new picture is kept');
  t.eq(SV.slots().filter((s) => s.slot === 'old')[0].thumb, false, 'and its slot says so');
  t.ok(SV.hasSlot('old'), 'the old save itself stays');

  // ---- a save of Lift Hill Tycoon is refused with its own message
  const before = G.save.serialize();
  const otherEnvelope = JSON.stringify({ format: 'lift-hill-tycoon-save', version: 1, game: '1.0.0', meta: { name: 'x' }, data: 'gz1:H4sIAAAA' });
  const otherState = JSON.stringify({ map: { N: 64 }, time: { day: 1, month: 0, year: 1, tick: 0 }, nextId: 12, park: {} });
  for (const [what, text] of [['the file envelope', otherEnvelope], ['a browser slot text', 'gz1:H4sIAAAAAAAA'], ['a plain slot text', 'js1:{"map":{}}'], ['the bare state', otherState]]) {
    const res = G.save.load(text);
    t.eq(res.ok, false, what + ' does not load');
    t.eq(res.err, 'save.err.otherGame', what + ' is named as a save of the other game');
  }
  t.eq(G.save.load('{"hello": 1}').err, 'save.err.invalid', 'other JSON is still "not a valid save"');
  t.eq(G.save.serialize(), before, 'the game in progress is untouched');
  G.i18n.setLang('zh', { noPersist: true });
  // (both source games are 云霄乐园大亨 in Chinese, and Skyrail saves do load: the Chinese text names
  // the other game by its English name and file type, never by the shared Chinese title)
  // (the help page is a UI string, not loaded headless: read from its source)
  const helpZh = fs.readFileSync(new URL('../src/68-scenarios.ui.js', import.meta.url), 'utf8').match(/'help\.saving\.x': '([^']*[\u4e00-\u9fff][^']*)'/)[1];
  for (const text of [G.tErr(G.save.load(otherEnvelope)), helpZh]) {
    t.ok(/Lift Hill Tycoon/.test(text) && !/云霄乐园大亨/.test(text), 'the Chinese text tells the two source games apart: ' + text);
  }
  G.i18n.setLang('en', { noPersist: true });
}

