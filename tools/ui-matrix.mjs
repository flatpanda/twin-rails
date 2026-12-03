// The window matrix (P-SHELL-2, docs/fusion/PLAN.md 3.8; the skin axes of
// 4.6): every window of the game, each of its tabs and the inner tab strips
// of each, in English and Chinese at three page sizes, for each pair of art
// skin and shell skin. A --pw script for tools/shot.mjs, run once by
// tools/check.mjs:
//   node tools/shot.mjs --strict --pw tools/ui-matrix.mjs
// Environment: UIM_OUT (default .tmp/shots) for the sheets, UIM_LANGS
// (default "en,zh"), UIM_SIZES (default "1400x900,1024x768,800x600"),
// UIM_SKINS (art/shell pairs, default
// "flat/modern,classic/classic,classic/modern,flat/classic"), UIM_ONLY (a
// regular expression on the window ids to look at).
// Asserted for every window in every state:
//   * the window lies inside the page and nothing in it reaches past its
//     edges or makes its body scroll sideways (a box that declares
//     data-scroll="x", the sortable tables, may scroll sideways inside it)
//   * no text is clipped: no run of text is cut by a box that hides its
//     overflow (ellipsis counts as cut), and the chosen option of every
//     dropdown fits its box
//   * no i18n key shows instead of text, and the Chinese windows hold no
//     English words (key names such as Shift and unit symbols aside)
//   * no magenta placeholder pixel on any canvas in the window, nor in the
//     main view
// Sheets for each skin pair, language and size,
// uim-<art>-<shell>-<lang>-<width>-<n>.png in UIM_OUT: every window tab under
// its name, 60 to a sheet; a failing state also gets a picture of its own
// (uim-fail-<art>-<shell>-<lang>-<width>-<n>.png).
import fs from 'node:fs';
import path from 'node:path';

export default async (page, api) => {
  const OUT = process.env.UIM_OUT || '.tmp/shots';
  const LANGS = (process.env.UIM_LANGS || 'en,zh').split(',').filter(Boolean);
  const SIZES = (process.env.UIM_SIZES || '1400x900,1024x768,800x600').split(',').map((s) => s.split('x').map(Number));
  const ONLY = process.env.UIM_ONLY ? new RegExp(process.env.UIM_ONLY) : null;
  const SKINS = (process.env.UIM_SKINS || 'flat/modern,classic/classic,classic/modern,flat/classic').split(',').filter(Boolean).map((s) => s.split('/'));
  const js = (code) => api.evalJs(code);
  const fails = [];
  const t0 = Date.now();
  fs.mkdirSync(path.resolve(api.root, OUT), { recursive: true });

  // ---- one park with every kind of ride, shop, guest and staff member
  const setup = await js(`(function () {
    G.debug.play();
    try { localStorage.removeItem('skyrail.prefs'); G.prefs.load(); } catch (e) {}
    G.newGame({ seed: 11, sandbox: true, generator: G.mapgen.flat, mapSize: 112 });
    G.debug.unlockAll(); G.debug.speed(0); G.weather.setFixed('fair'); G.rides.autoService = true;
    G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel();
    var R = G.rides, T = G.track, made = [], skipped = [];
    // a street along the top for the guests and the staff, and free spots on a coarse grid below it
    var style = G.content.list('path').find(function (d) { return d.kind === 'path'; }).id;
    for (var px = 4; px < 60; px++) G.paths.place({ x: px, y: 3, style: style }, { free: true });
    var spots = [];
    for (var y = 8; y < 106; y += 10) for (var x = 6; x < 106; x += 10) spots.push({ x: x, y: y });
    function place(fn) {
      for (var i = 0; i < spots.length; i++) for (var d = 0; d < 4; d++) {
        var r = fn(spots[i].x, spots[i].y, d);
        if (r && r.ok) { spots.splice(i, 1); return r; }
      }
      return null;
    }
    // the big layouts first, the stalls fill the gaps
    R.types().slice().sort(function (a, b) { return (b.kind === 'tracked') - (a.kind === 'tracked'); }).forEach(function (t) {
      var r;
      if (t.kind === 'tracked') {
        var ds = T.designs(t.id);
        if (!ds.length) { skipped.push(t.id); return; }
        var id = ds[0].id;
        r = place(function (x, y, d) { return T.placeDesign({ design: id, x: x, y: y, dir: d }, { free: true }); });
      } else r = place(function (x, y, d) { return R.build({ type: t.id, x: x, y: y, dir: d }, { free: true }); });
      if (r) made.push(t.id); else skipped.push(t.id);
    });
    // measured test laps (the track tab's chart and figures), a ride broken down, a race track racing
    R.list().forEach(function (r) {
      if (r.tk && G.trains.testRun) { try { G.trains.testRun(r, 9000); } catch (e) {} }
      if (R.typeOf(r).race) R.setOption({ id: r.id, key: 'mode', value: 'race' });
    });
    var flat = R.list().filter(function (r) { return r.kind === 'flat'; })[0];
    if (flat) { R.setStatus({ id: flat.id, status: 'open' }); try { R.breakDown(flat, 'doorsShut'); } catch (e) {} }
    ['handyman', 'mechanic', 'guard', 'entertainer'].forEach(function (type, i) { G.staff.hire({ type: type, x: 10 + 4 * i, y: 3 }, { free: true }); });
    G.debug.guests(24);
    G.sim.step(600);
    return { made: made.length, skipped: skipped, rides: R.list().length, guests: G.guests.list ? G.guests.list().length : null, staff: G.staff.list().length };
  })()`);
  console.log('[ui-matrix] park: ' + JSON.stringify(setup));
  if (setup.skipped.length) fails.push('rides that found no place: ' + setup.skipped.join(', '));

  // ---- the ways to open every window: [name, js that opens it (returns its id)]
  const openers = await js(`(function () {
    var R = G.rides, out = [];
    // the toolbar: every button whose click opens a window (tools open theirs)
    G.ui.toolbar.list().forEach(function (b) {
      if (b.group === 'speed' || !b.onClick) return;
      out.push(['tb:' + b.id, 'toolbar', b.id]);
    });
    // one window per ride and shop: every type is in the park once
    R.list().forEach(function (r) { out.push(['ride:' + r.type, 'ride', r.id]); });
    var g = G.guests.list ? G.guests.list()[0] : null;
    if (g) out.push(['guest', 'guest', g.id]);
    G.staff.list().forEach(function (m, i, all) { if (all.findIndex(function (q) { return q.type === m.type; }) === i) out.push(['staff:' + m.type, 'staff', m.id]); });
    out.push(['help', 'help', 0], ['weather', 'weather', 0], ['brief', 'brief', 0]);
    var tr = R.list().filter(function (r) { return r.tk; })[0];
    if (tr) out.push(['track.build', 'trackBuild', tr.id]);
    out.push(['track.start', 'trackStart', 'steelCoaster']);
    return out;
  })()`);

  const openJs = (o) => `(function () {
    var UI = G.ui, before = Object.keys(UI.windows), kind = ${JSON.stringify(o[1])}, arg = ${JSON.stringify(o[2])};
    if (kind === 'toolbar') { var b = UI.toolbar.list().filter(function (x) { return x.id === arg; })[0]; b.onClick(UI.toolbar.el(arg)); }
    else if (kind === 'ride') G.rides.ui.open(arg);
    else if (kind === 'guest') G.guests.ui.open(arg);
    else if (kind === 'staff') G.staff.ui.open(arg);
    else if (kind === 'help') UI.openHelp();
    else if (kind === 'weather') G.weather.openWindow();
    else if (kind === 'brief') { G.state.scenario = G.state.scenario; G.scenarios.ui.showBriefing(); }
    else if (kind === 'trackBuild') G.rides.trackUi.openBuild(arg);
    else if (kind === 'trackStart') G.rides.trackUi.startBuild(G.rides.type(arg));
    UI.refresh();
    return Object.keys(UI.windows).filter(function (id) { return before.indexOf(id) < 0; });
  })()`;
  // (a toolbar button may have switched the language: it is put back)
  let lang = LANGS[0];
  const closeAll = () => js(`(function () { G.ui.closeAllWindows(); if (G.tools.active) G.tools.cancel(); G.sim.setSpeed(0); G.i18n.setLang('${lang}', { noPersist: true }); G.ui.refresh(); return 1; })()`);

  // ---- the assertion, in the page: what is wrong with one window as it stands
  await js(`(function () {
    var ALLOW = /^(Shift|Ctrl|Alt|Esc|Tab|Enter|Space|Page|Down|PageUp|PageDown|Backspace|Del|Delete|mph|ft|sq|km|Lift|Hill|Tycoon|lhtsave|LED|OK|DJ)$/;
    var KEY = /^[a-z][a-zA-Z0-9]*(\\.[a-zA-Z0-9_]+){1,}$/;
    var canvas = document.createElement('canvas'), mctx = canvas.getContext('2d');
    function clipsX(cs) { return cs.overflowX !== 'visible'; }
    function clipsY(cs) { return cs.overflowY === 'hidden' || cs.overflowY === 'clip'; }
    function visible(el) {
      if (!el.getClientRects().length) return false;
      var cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && Number(cs.opacity) > 0;
    }
    function label(el) {
      var s = el.tagName.toLowerCase();
      if (el.id) s += '#' + el.id;
      if (el.classList.length) s += '.' + [].slice.call(el.classList, 0, 2).join('.');
      return s;
    }
    // (read through a canvas of our own that is meant for reading: the game's canvases are not)
    var rc = document.createElement('canvas'), rctx = rc.getContext('2d', { willReadFrequently: true });
    function magentaIn(c) {
      if (!c.width || !c.height) return 0;
      rc.width = c.width; rc.height = c.height;
      var d; try { rctx.drawImage(c, 0, 0); d = rctx.getImageData(0, 0, c.width, c.height).data; } catch (e) { return 0; }
      var n = 0;
      for (var i = 0; i < d.length; i += 4) if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230 && d[i + 3] > 200) n++;
      return n;
    }
    window.__uimMagenta = magentaIn;
    window.__uimCheck = function (id, zh) {
      var w = G.ui.getWindow(id);
      if (!w) return ['the window is not open'];
      var el = w.el, out = [], wr = el.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
      if (wr.left < -0.5 || wr.top < -0.5 || wr.right > vw + 0.5 || wr.bottom > vh + 0.5) out.push('outside the page: ' + [wr.left, wr.top, wr.right, wr.bottom].map(Math.round).join(',') + ' of ' + vw + 'x' + vh);
      if (w.body.scrollWidth > w.body.clientWidth + 1) out.push('the body scrolls sideways by ' + (w.body.scrollWidth - w.body.clientWidth) + ' px');
      var all = el.querySelectorAll('*'), i, n;
      for (i = 0; i < all.length; i++) {
        n = all[i];
        if (n.tagName === 'OPTION' || !visible(n)) continue;
        var r = n.getBoundingClientRect();
        // (inside a box that is meant to scroll sideways, a sortable table: data-scroll="x", nothing sticks out)
        if (r.width && (r.right > wr.right + 1 || r.left < wr.left - 1) && !n.closest('[data-scroll="x"]')) {
          // reported once, at the outermost element that sticks out
          var p = n.parentElement, inner = false;
          while (p && p !== el) { var q = p.getBoundingClientRect(); if (q.right > wr.right + 1 || q.left < wr.left - 1) { inner = true; break; } p = p.parentElement; }
          if (!inner) out.push('reaches past the window: ' + label(n) + ' "' + (n.textContent || '').trim().slice(0, 30) + '" (' + Math.round(Math.max(r.right - wr.right, wr.left - r.left)) + ' px)');
        }
        if (n.tagName === 'SELECT' && n.selectedIndex >= 0) {
          var cs = getComputedStyle(n), txt = n.options[n.selectedIndex].text;
          mctx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
          var room = n.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
          var tw = mctx.measureText(txt).width;
          if (tw > room + 1) out.push('dropdown text cut: "' + txt.slice(0, 40) + '" (' + Math.round(tw) + ' px in ' + Math.round(room) + ')');
          if (zh && /[A-Za-z]{3,}/.test(txt)) txt.split(/[^A-Za-z]+/).forEach(function (wd) { if (wd.length >= 3 && !ALLOW.test(wd)) out.push('English in Chinese: "' + txt.slice(0, 40) + '"'); });
        }
      }
      // every run of text
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), tn, range = document.createRange(), seen = {};
      while ((tn = walker.nextNode())) {
        var text = tn.nodeValue.trim();
        if (!text) continue;
        var host = tn.parentElement;
        if (!host || !visible(host) || host.closest('select, script, style')) continue;
        if (KEY.test(text)) out.push('an i18n key shows: ' + text);
        if (zh && /[A-Za-z]{3,}/.test(text)) {
          var words = text.split(/[^A-Za-z]+/).filter(function (wd) { return wd.length >= 3 && !ALLOW.test(wd); });
          if (words.length && !host.closest('[data-name], .w-input, input')) out.push('English in Chinese: "' + text.slice(0, 50) + '"');
        }
        range.selectNodeContents(tn);
        var tr = range.getBoundingClientRect();
        if (!tr.width || !tr.height) continue;
        // Up the boxes around the text: one that hides its overflow and cuts the text is a fault; one that
        // scrolls holds the text (scrolled out of view is not cut), and the boxes outside it no longer
        // matter along that axis. A box that scrolls sideways at all is a fault of its own (reported below).
        var heldX = false, heldY = false;
        for (var a = host; a && a !== el.parentElement; a = a.parentElement) {
          var acs = getComputedStyle(a);
          var sx = acs.overflowX === 'auto' || acs.overflowX === 'scroll', sy = acs.overflowY === 'auto' || acs.overflowY === 'scroll';
          var ar = a.getBoundingClientRect();
          var bl = ar.left + a.clientLeft, bt = ar.top + a.clientTop, br = bl + a.clientWidth, bb = bt + a.clientHeight;
          var cutX = !heldX && clipsX(acs) && !sx && (tr.right > br + 1 || tr.left < bl - 1);
          var cutY = !heldY && clipsY(acs) && (tr.bottom > bb + 1.5 || tr.top < bt - 1.5);
          if (sx) heldX = true;
          if (sy) heldY = true;
          if (cutX || cutY) {
            var key = label(a) + '|' + text;
            if (!seen[key]) { seen[key] = 1; out.push('text cut by ' + label(a) + ': "' + text.slice(0, 40) + '" (' + (cutX ? Math.round(Math.max(tr.right - br, bl - tr.left)) + ' px wide' : Math.round(Math.max(tr.bottom - bb, bt - tr.top)) + ' px high') + ')'); }
            break;
          }
        }
      }
      [].forEach.call(el.querySelectorAll('*'), function (b) {
        if (b === w.body || !visible(b)) return;
        var bcs = getComputedStyle(b);
        if ((bcs.overflowX === 'auto' || bcs.overflowX === 'scroll') && b.scrollWidth > b.clientWidth + 1 && b.getAttribute('data-scroll') !== 'x') out.push('scrolls sideways: ' + label(b) + ' by ' + (b.scrollWidth - b.clientWidth) + ' px');
      });
      [].forEach.call(el.querySelectorAll('canvas'), function (c) { if (visible(c)) { var m = magentaIn(c); if (m) out.push('magenta placeholder pixels on a canvas: ' + m); } });
      return out;
    };
    return 1;
  })()`);

  const settle = async () => { await js(`(function () { G.ui.refresh(); return 1; })()`); await api.frames(3); };
  const states = (id) => js(`(function () { var w = G.ui.getWindow(${JSON.stringify(id)}); return w && w.def.tabs ? w.def.tabs.map(function (t) { return t.id; }) : [null]; })()`);
  const innerTabs = (id) => js(`(function () { var w = G.ui.getWindow(${JSON.stringify(id)}); if (!w) return 0; var s = w.body.querySelector('.w-tabs'); return s ? Math.min(8, s.querySelectorAll(':scope > .w-tab').length) : 0; })()`);

  let total = 0, failed = 0, windows = new Set();
  for (const [art, shell] of SKINS) {
    const skinTag = `${art}-${shell}`;
    const got = await js(`(function () { G.skins.set(${JSON.stringify(art)}, { keep: true }); G.shellSkin.set(${JSON.stringify(shell)}, { persist: false }); return G.skins.id() + '/' + G.shellSkin.id(); })()`);
    if (got !== art + '/' + shell) { fails.push(`skins ${art}/${shell}: got ${got}`); continue; }
    for (const [vw, vh] of SIZES) {
      await page.setViewportSize({ width: vw, height: vh });
      for (lang of LANGS) {
        await js(`(function () { G.i18n.setLang('${lang}', { noPersist: true }); G.ui.closeAllWindows(); return 1; })()`);
        await settle();
        const tiles = [];
        const where = `${art}/${shell} ${lang} ${vw}x${vh}`;
        const main = await js(`(function () { var v = G.render.main; v.draw(); return window.__uimMagenta(v.canvas); })()`);
        total++;
        if (main) { failed++; fails.push(`${where} main view: ${main} magenta pixels`); }
        for (const o of openers) {
          if (ONLY && !ONLY.test(o[0])) continue;
          await closeAll();
          const ids = await js(openJs(o));
          await settle();
          for (const id of ids) {
            windows.add(o[0] === 'ride:' + o[2] ? id : o[0] + (ids.length > 1 ? ' ' + id : ''));
            for (const tab of await states(id)) {
              if (tab !== null) { await js(`(function () { var w = G.ui.getWindow(${JSON.stringify(id)}); if (w) { w.setTab(${JSON.stringify(tab)}); } return 1; })()`); await settle(); }
              const name = o[0] + (ids.length > 1 ? ' ' + id : '') + (tab !== null ? ' / ' + tab : '');
              const inner = await innerTabs(id);
              for (let k = -1; k < inner; k++) {
                if (k >= 0) {
                  await js(`(function () { var w = G.ui.getWindow(${JSON.stringify(id)}); var b = w && w.body.querySelector('.w-tabs') && w.body.querySelector('.w-tabs').querySelectorAll(':scope > .w-tab')[${k}]; if (b && !b.classList.contains('active')) b.click(); return 1; })()`);
                  await settle();
                }
                const state = name + (k >= 0 ? ' [' + (k + 1) + ']' : '');
                const bad = await js(`window.__uimCheck(${JSON.stringify(id)}, ${lang === 'zh'})`);
                total++;
                let shot = null;
                const loc = page.locator('#win-' + String(id).replace(/[^\w-]/g, '_'));
                if (k < 0 || bad.length) { try { shot = await loc.screenshot(); } catch (e) { shot = null; } }
                if (k < 0 && shot) tiles.push({ name: state, png: shot.toString('base64'), bad: bad.length });
                if (bad.length) {
                  failed++;
                  const file = path.join(OUT, `uim-fail-${skinTag}-${lang}-${vw}-${failed}.png`);
                  if (shot) fs.writeFileSync(path.resolve(api.root, file), shot);
                  fails.push(`${where} ${state}: ${bad.slice(0, 6).join('; ')}${bad.length > 6 ? ' (+' + (bad.length - 6) + ' more)' : ''}${shot ? ' [' + file + ']' : ''}`);
                }
              }
            }
          }
        }
        await closeAll();
        // the sheets of this language and size: PER tiles each, at 60 %
        const PER = 60, sheet = await page.context().newPage(), sheets = [];
        await sheet.setViewportSize({ width: 2200, height: 1000 });
        for (let p = 0; p * PER < tiles.length; p++) {
          const part = tiles.slice(p * PER, (p + 1) * PER);
          const cells = part.map((t) => `<figure class="${t.bad ? 'bad' : ''}"><figcaption>${t.name.replace(/</g, '&lt;')}</figcaption><img src="data:image/png;base64,${t.png}" onload="this.width=this.naturalWidth*0.6"></figure>`).join('');
          await sheet.setContent(`<!doctype html><meta charset="utf-8"><style>
            body{margin:0;padding:10px;background:#2b3340;font:12px system-ui,sans-serif;color:#e8edf2}
            h1{font-size:15px;margin:0 0 8px}main{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start}
            figure{margin:0;padding:5px;background:#3a4452;border-radius:6px}figure.bad{background:#a33}
            figcaption{margin:0 0 3px;font-weight:600;max-width:220px;overflow-wrap:anywhere}img{display:block}</style>
            <h1>${where}: window tabs ${p * PER + 1}-${p * PER + part.length} of ${tiles.length}</h1><main>${cells}</main>`);
          await sheet.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 20000 });
          const sheetFile = path.join(OUT, `uim-${skinTag}-${lang}-${vw}-${p + 1}.png`);
          await sheet.screenshot({ path: path.resolve(api.root, sheetFile), fullPage: true });
          sheets.push(sheetFile);
        }
        await sheet.close();
        console.log(`[ui-matrix] ${where}: ${tiles.length} window tabs, ${sheets.length} sheets ${OUT}/uim-${skinTag}-${lang}-${vw}-*.png`);
      }
    }
  }
  await js(`(function () { G.skins.set('flat', { keep: true }); G.shellSkin.set('modern', { persist: false }); return 1; })()`);
  console.log(`[ui-matrix] ${windows.size} windows x ${SKINS.length} skin pairs x ${LANGS.length} languages x ${SIZES.length} sizes: ${total} states checked, ${failed} failed (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const f of fails) console.log('FAIL  ' + f);
  if (fails.length) throw new Error('ui-matrix: ' + fails.length + ' failure(s)');
  console.log('[ui-matrix] ok  every window fits, no text is cut, no key or English shows in Chinese, no magenta');
};
