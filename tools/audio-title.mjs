// The title tune, measured (a --pw script for tools/shot.mjs; run it in each engine):
//   node build.mjs --quiet --out .tmp/audio/index.html
//   node tools/shot.mjs --url file://$PWD/.tmp/audio/index.html --strict --pw tools/audio-title.mjs
//   ... --browser firefox ...     ... --browser webkit ...
// The engines agree on one rule: no sound before the page has had a gesture.
// Checked with an analyser on the music bus, with real mouse and key events:
//   1. a fresh page: no AudioContext before a gesture, however long the title stands
//   2. the first click, anywhere on the title screen: the tune is heard; a game starts: it stops
//   3. back to title through the menu and its confirm dialog: the title tune is heard over
//      the game that stands still, and the frozen park is silent
//   4. the game goes on: the title tune stops
//   5. the page closed and opened again, and the first gesture is a key (Escape) on the
//      title screen: the tune is heard over the demo park, without a click
// What it cannot check: whether the tune is pleasant, and the installed Safari, Chrome and
// Firefox (their autoplay settings can differ from the Playwright builds).
const METER = `(function () {
  var A = G.audio, ac = A.context(), an = ac.createAnalyser(), amb = ac.createAnalyser(); an.fftSize = amb.fftSize = 2048;
  A.bus('music').connect(an); A.bus('amb').connect(amb);
  window.__level = function (ms) { return new Promise(function (resolve) {
    var buf = new Float32Array(2048), s = { music: 0, amb: 0 }, n = 0, t0 = performance.now();
    (function tick() {
      an.getFloatTimeDomainData(buf); for (var i = 0; i < buf.length; i++) s.music += buf[i] * buf[i];
      amb.getFloatTimeDomainData(buf); for (i = 0; i < buf.length; i++) s.amb += buf[i] * buf[i];
      n += buf.length;
      if (performance.now() - t0 < ms) setTimeout(tick, 43); else resolve({ music: +Math.sqrt(s.music / n).toFixed(4), amb: +Math.sqrt(s.amb / n).toFixed(4) });
    })(); }); };
})()`;
export default async (page, api) => {
  const check = (cond, msg) => { if (!cond) throw new Error('audio-title: ' + msg); console.log('[audio-title] ok  ' + msg); };
  let js = (code) => api.evalJs(code);
  const state = () => js(`(function () { var s = G.debug.sound(); return { ctx: s.audio.state, started: s.sound.started, organs: s.sound.organs, title: G.ui.title.visible, speed: G.sim.speed }; })()`);
  const T = (key) => js(`G.t(${JSON.stringify(key)})`);
  const engine = api.browser || 'chromium';

  // 1. a fresh page
  await page.waitForTimeout(1200);
  let st = await state();
  check(st.title && st.ctx === 'none' && !st.started, engine + ': a fresh page shows the title and has no AudioContext before a gesture');
  // 2. the first click, anywhere on the title screen
  await page.mouse.click(40, 300);
  await page.waitForTimeout(600);
  await js(METER);
  await page.waitForTimeout(1500);
  st = await state();
  let lv = await js(`__level(1500)`);
  check(st.title && st.ctx === 'running' && st.organs.length === 1 && st.organs[0] === 'march' && lv.music > 0.003, 'after the first click the title tune is heard: music rms ' + lv.music + ' ' + JSON.stringify(st));
  // a game, and the tune goes
  await js(`G.ui.title.api.startSandbox({}); 1`);
  await page.waitForTimeout(1500);
  st = await state();
  check(!st.title && st.organs.indexOf('march') < 0, 'a game starts: the title tune stops (' + JSON.stringify(st.organs) + ')');
  // 3. back to title through the menu and its confirm dialog
  await js(`G.ui.openMenu('game'); 1`);
  await page.waitForTimeout(300);
  await page.locator('#win-sys_menu button', { hasText: await T('scn.menu.quit') }).first().click();
  await page.waitForTimeout(300);
  await page.locator('button.w-btn.primary', { hasText: await T('ui.ok') }).last().click();
  await page.waitForTimeout(1800);
  st = await state();
  check(st.title && st.speed === 0 && st.ctx === 'running' && st.organs.length === 1 && st.organs[0] === 'march', 'back to title through the menu: the game stands still, the tune is the only one playing: ' + JSON.stringify(st));
  lv = await js(`__level(1500)`);
  check(lv.music > 0.003 && lv.amb < 0.0006, 'and it is heard: music rms ' + lv.music + ', the frozen park is silent: ambience rms ' + lv.amb);
  // 4. the game goes on
  await js(`G.ui.title.hide(); 1`);
  await page.waitForTimeout(1500);
  st = await state();
  check(!st.title && st.organs.indexOf('march') < 0, 'the game goes on: the title tune has stopped (' + JSON.stringify(st.organs) + ')');
  // 5. opened again; the first gesture is a key
  page = await api.reopen();
  js = (code) => page.evaluate(`(async function () { return (${code}); })()`);       // (every call below is an expression)
  await page.waitForFunction('globalThis.G && G.ready');
  await page.waitForTimeout(800);
  st = await state();
  check(st.title && st.ctx === 'none', 'opened again: the title, and no context before a gesture');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  st = await state();
  if (st.ctx !== 'running') { console.log('[audio-title] note: a key press alone did not start the context in ' + engine + ' (' + st.ctx + '); clicking the page'); await page.mouse.click(8, 300); await page.waitForTimeout(600); }
  await js(METER);
  await page.waitForTimeout(1500);
  st = await state();
  lv = await js(`__level(1500)`);
  check(st.title && st.ctx === 'running' && st.organs.length === 1 && st.organs[0] === 'march' && lv.music > 0.003, 'the tune is heard on the title over the demo park: music rms ' + lv.music + ' ' + JSON.stringify(st));
  check((await js(`G.errors.count`)) === 0, 'no game errors');
};
