// Monkey test of the shell (a --pw script for tools/shot.mjs):
//   MONKEY_N=1500 MONKEY_SEED=3 node tools/shot.mjs --url file://<repo>/.tmp/x/index.html --strict --pw tools/monkey.mjs
// Random shortcut keys, toolbar buttons, buttons inside open windows, clicks,
// right-clicks, drags and wheel turns on the map of a sandbox park with
// everything unlocked (MONKEY_MONEY=1 plays with money). After every action:
// no error was reported, a tool window is never open without its tool nor a
// linked tool active without its window, at most one tool window is open
// and one build button lit (the tool rule), and every window lies between
// the toolbar and the status bar. The same seed replays the
// same actions; the last ones are printed when a run fails.
// MONKEY_TOUCH=1 (with shot.mjs --touch) plays with fingers instead of a
// mouse: taps, one-finger drags, two-finger pans and pinches.
// MONKEY_MS=600000 plays for that long instead of a number of actions
// (the count is printed; the same seed replays the same actions).
export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const until = process.env.MONKEY_MS ? Date.now() + Number(process.env.MONKEY_MS) : 0;
  const N = until ? Infinity : Number(process.env.MONKEY_N || 1200), seed0 = Number(process.env.MONKEY_SEED || 1);
  let seed = seed0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const size = page.viewportSize();
  const touch = !!process.env.MONKEY_TOUCH;
  const cdp = touch ? await page.context().newCDPSession(page) : null;
  const fingers = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i + 1 })) });
  const press = (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  await js(`G.debug.play(); G.debug.newSandbox({ seed: 7, noMoney: ${process.env.MONKEY_MONEY ? 'false' : 'true'} }); G.debug.speed(1); if (G.research.setAllUnlocked) G.research.setAllUnlocked({ on: true }); if (G.debug.guests) G.debug.guests(40); 1`);
  const keys = ['l', 'b', 'p', 'c', 'n', 'o', 'k', 'f', 'u', 'h', 'i', 'm', 'Tab', 'v', 'j', 'F1', 'Escape', 'Escape', 'Escape', ' ', '1', '2', 'q', 'e', 'g', '+', '-', 'r', '[', ']', 'Enter', 'Backspace', 't', 'Delete'];
  const invariants = () => js(`(function () {
      var w = Object.keys(G.ui.windows), t = G.tools.active ? G.tools.active.id : null, issues = [];
      if (G.errors.count + window.__errs.count) issues.push('error: ' + (G.errors.last || window.__errs.last));
      // a tool window cannot be open without a tool of its own
      [['paths', /^paths$/], ['terrain', /^terrain\\./], ['track.start', /^track\\.start$/], ['track.build', /^track\\.edit$/]].forEach(function (p) {
        if (w.indexOf(p[0]) >= 0 && !(t && p[1].test(t))) issues.push('window ' + p[0] + ' open with tool ' + t);
      });
      // one tool window at a time
      var tw = w.filter(function (id) { return G.tools.isToolWindow(id); });
      if (tw.length > 1) issues.push('two tool windows open: ' + tw.join());
      // and so at most one build button of the toolbar is lit
      var lit = [].filter.call(document.querySelectorAll('#toolbar [data-group="build"] .tb-btn.active'), function (b) { return b.style.display !== 'none'; }).map(function (b) { return b.getAttribute('data-tb'); });
      if (lit.length > 1) issues.push('build buttons lit: ' + lit.join());
      // a linked tool cannot be active without its window
      var lw = G.tools.windowOf(G.tools.active);
      if (lw && w.indexOf(lw) < 0) issues.push('tool ' + t + ' active without window ' + lw);
      // windows stay between the bars
      var sb = document.getElementById('statusbar').getBoundingClientRect(), tb = document.getElementById('toolbar').getBoundingClientRect();
      [].forEach.call(document.querySelectorAll('.win'), function (e) { var r = e.getBoundingClientRect(); if (r.bottom > sb.top + 1 || r.top < tb.bottom - 6 || r.left < 0 || r.right > window.innerWidth) issues.push('window ' + e.id + ' out of bounds ' + [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] + ' sb ' + Math.round(sb.top)); });
      return issues; })()`);
  const log = [];
  let bad = null;
  let done = 0;
  for (let i = 0; i < N && !bad && !(until && Date.now() >= until); i++) {
    done = i + 1;
    const a = rnd();
    let what = '';
    try {
      if (await js(`document.querySelectorAll('.modal').length`)) { await page.keyboard.press('Escape'); what = 'modal esc'; }
      else if (await js(`G.ui.title.visible`)) { await js(`G.debug.play(); 1`); what = 'left title'; }
      else if (a < 0.28) { const k = pick(keys); what = 'key ' + k; await page.keyboard.press(k); }
      else if (a < 0.42) {
        const ids = await js(`[].filter.call(document.querySelectorAll('#toolbar .tb-btn'), function (b) { return b.offsetWidth > 0; }).map(function (b) { return b.getAttribute('data-tb'); })`);
        const id = pick(ids.filter((x) => x !== 'lang' && x !== 'menu'));
        what = 'toolbar ' + id;
        if (touch) await page.tap(`[data-tb="${id}"]`); else await page.click(`[data-tb="${id}"]`);
      } else if (a < 0.62) {
        // a button inside an open window (not the dangerous ones)
        const btns = await js(`[].filter.call(document.querySelectorAll('.win button, .win .w-list-row'), function (b) { var r = b.getBoundingClientRect(); return r.width > 0 && !b.disabled && !/danger/.test(b.className) && !/title|Quit|Restart|Scenarios|sandbox|Export|Import|标题|剧本|沙盒|导出|导入/.test(b.textContent) && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).map(function (b) { var r = b.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2), (b.closest('.win').id + ' ' + (b.textContent || b.className)).slice(0, 40)]; })`);
        if (btns.length) { const b = pick(btns); what = 'win button ' + b[2]; await press(b[0], b[1]); } else what = 'no window button';
      } else if (a < 0.82) {
        const x = 380 + Math.floor(rnd() * (size.width - 420)), y = 90 + Math.floor(rnd() * (size.height - 190));
        const right = rnd() < 0.2;
        what = (touch ? 'tap ' : right ? 'rclick ' : 'click ') + x + ',' + y;
        if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y, { button: right ? 'right' : 'left' });
      } else if (a < 0.93) {
        const x = 380 + Math.floor(rnd() * (size.width - 420)), y = 90 + Math.floor(rnd() * (size.height - 190));
        const dx = Math.floor((rnd() - 0.5) * 240), dy = Math.floor((rnd() - 0.5) * 160);
        what = 'drag ' + x + ',' + y + ' by ' + dx + ',' + dy;
        if (touch) {
          // one finger, or two fingers moving together
          const two = rnd() < 0.4, f = (k) => (two ? [[x + dx * k, y + dy * k], [x + 90 + dx * k, y + dy * k]] : [[x + dx * k, y + dy * k]]);
          what = (two ? 'two-finger ' : 'finger ') + what;
          await fingers('touchStart', two ? [f(0)[0]] : f(0));
          if (two) await fingers('touchStart', f(0));
          for (let k = 1; k <= 4; k++) await fingers('touchMove', f(k / 4));
          await fingers('touchEnd', []);
        } else { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up(); }
      } else {
        const x = 380 + Math.floor(rnd() * (size.width - 420)), y = 90 + Math.floor(rnd() * (size.height - 190));
        if (touch) {
          const out = rnd() < 0.5, a0 = out ? 40 : 130, a1 = out ? 130 : 40;
          what = out ? 'spread' : 'pinch';
          await fingers('touchStart', [[x - a0, y]]);
          await fingers('touchStart', [[x - a0, y], [x + a0, y]]);
          for (let k = 1; k <= 5; k++) { const a = a0 + (a1 - a0) * k / 5; await fingers('touchMove', [[x - a, y], [x + a, y]]); }
          await fingers('touchEnd', []);
        } else { what = 'wheel'; await page.mouse.move(x, y); await page.mouse.wheel(0, rnd() < 0.5 ? 100 : -100); }
      }
    } catch (e) {
      what += ' !! ' + String(e.message).split('\n')[0];
      if (process.env.MONKEY_VERBOSE) {
        console.log(String(e.message).split('\n').slice(0, 14).join('\n'));
        await api.shot((process.env.SMOKE_OUT || '.tmp/shots') + '/monkey-stuck.png');
      }
    }
    log.push(i + ' ' + what);
    if (process.env.MONKEY_VERBOSE) console.log(log[log.length - 1]);
    await api.frames(1);          // layout settles (windows re-place after they grow) before the invariants are read
    let st = await invariants();
    // a window may be read between a change and the frame that re-places it: only what persists counts
    if (st.length) { await api.frames(3); st = await invariants(); }
    if (st.length) bad = { at: i, what, issues: st };
  }
  if (bad) {
    console.log('MONKEY FAILED at action ' + bad.at + ' (' + bad.what + '): ' + JSON.stringify(bad.issues));
    console.log(log.slice(-14).join('\n'));
    await api.shot((process.env.SMOKE_OUT || '.tmp/shots') + '/monkey-fail.png');
    throw new Error('monkey: ' + bad.issues[0]);
  }
  console.log('monkey ok: ' + done + ' actions, seed ' + seed0 + ', windows ' + JSON.stringify(await js(`Object.keys(G.ui.windows)`)) + ', tick ' + (await js(`G.state.clock.tick`)));
};
