// 85-title.ui.js -- minimal title screen behind a registry hook
// (G.ui.title) so the scenario module can replace it. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, h = UI.h, W = G.w;

  // While the title is up NO game is being played:
  //   * G.save.suspended is set, so nothing (autosave, quick save) can
  //     overwrite the player's slots with whatever runs behind the title;
  //   * keyboard shortcuts and camera keys are off (G.keys.blocked);
  //   * a real game left through "back to title" is paused. Only the demo
  //     park that boot creates as a backdrop (T.demo) keeps running.
  var builder = null, binds = [], spin = 0, pausedFrom = -1;
  var T = UI.title = {
    visible: false,
    /**
     * True while the game behind the title is the backdrop park boot made.
     * Any new game or load clears it; so does leaving the title (the player
     * then owns that park).
     */
    demo: false,
    /**
     * Replace the title screen content.
     * @param {(container: HTMLElement, api) => void} fn  builds the screen;
     *   api = {startSandbox(opts), continueGame(), hide()}
     * Widgets built here are live: their bindings run while the title is up.
     */
    set: function (fn) { builder = fn; if (T.visible) T.show(); },
    /**
     * Escape on the title screen: set by a screen that has pages. Returns
     * true when it went back a page (overlay closed).
     */
    onBack: null,
    show: function () {
      if (!T.visible) {
        T.visible = true;
        G.save.suspended = true;
        pausedFrom = -1;
        if (!T.demo && G.sim.speed !== 0) { pausedFrom = G.sim.speed; G.sim.setSpeed(0); }
      }
      G.tools.cancel();
      UI.closeAllWindows();
      UI.setHudVisible(false);
      var c = UI.layer.title;
      c.style.display = 'flex';
      UI.clear(c);
      binds.length = 0;
      UI.withBinds(binds, function () { (builder || defaultBuilder)(c, api); });
      G.events.emit('titleShown');
    },
    hide: function () {
      if (!T.visible) return;
      T.visible = false;
      T.demo = false;
      G.save.suspended = false;
      if (pausedFrom > 0) G.sim.setSpeed(pausedFrom);
      pausedFrom = -1;
      UI.layer.title.style.display = 'none';
      UI.clear(UI.layer.title);
      binds.length = 0;
      UI.setHudVisible(true);
      G.events.emit('titleHidden');
    },
  };
  // The widgets of the title screen follow state like those of a window.
  UI.bind(function () {
    if (!T.visible) return;
    for (var i = 0; i < binds.length; i++) {
      try { binds[i](); } catch (e) { G.reportError(e, 'title bind'); }
    }
  });
  // Escape backs out of a title page (shortcuts are off while the title is
  // up, and a modal dialog takes its keys before they get here).
  window.addEventListener('keydown', function (ev) {
    if (!T.visible || ev.key !== 'Escape' || ev.repeat || (UI.modalOpen && UI.modalOpen())) return;
    var t = ev.target;
    if (t && t.blur && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) t.blur();
    var went = false;
    try { went = !!(T.onBack && T.onBack()); } catch (e) { G.reportError(e, 'title.onBack'); }
    if (went) ev.preventDefault();
  });
  // A game started or loaded from the title replaces whatever was behind it.
  G.events.on('gameLoaded', function () { T.demo = false; pausedFrom = -1; });

  var api = {
    /** Start a sandbox game and leave the title screen. opts: {seed, size, noMoney} */
    startSandbox: function (opts) {
      opts = opts || {};
      G.newGame({
        seed: opts.seed !== undefined ? opts.seed : (Date.now() & 0x7fffffff),
        mapSize: opts.size || G.C.DEFAULT_MAP, sandbox: true, noMoney: !!opts.noMoney,
        scenario: { flora: 1 },        // the sandbox map gets its trees (36-scenery.js)
      });
      G.sim.setSpeed(1);
      T.hide();
    },
    /** Load the most recent save. Returns false when there is none. */
    continueGame: function () {
      var slot = G.save.latestSlot();
      if (!slot) return false;
      var r = G.save.fromSlot(slot);
      if (!r.ok) { if (UI.loadFailed) UI.loadFailed(r); else UI.toastResult(r); return false; }
      G.sim.setSpeed(1);
      T.hide();
      return true;
    },
    hide: T.hide,
  };
  T.api = api;

  function defaultBuilder(c) {
    var hasSave = !!G.save.latestSlot();
    c.appendChild(h('div.title-card', null,
      h('div.title-logo', null,
        h('div.title-name', { text: G.t('app.title') }),
        h('div.title-sub', { text: G.t('title.tagline') })),
      h('div.title-buttons', null,
        W.button({ label: 'title.newSandbox', icon: 'play', primary: true, onClick: function () { api.startSandbox(); } }),
        W.button({ label: 'title.continue', icon: 'load', disabled: function () { return !hasSave; }, onClick: function () { api.continueGame(); } }),
        W.button({ label: function () { return G.i18n.lang === 'zh' ? 'English' : '中文'; }, icon: 'globe', onClick: function () { G.i18n.toggle(); } })),
      h('div.title-foot', { text: G.t(G.platform.storage.volatile ? 'menu.volatile' : 'title.hint') })));
  }

  // Slowly orbit the camera while the title is up.
  UI.titleFrame = function (dt) {
    if (!T.visible || !G.render.main) return;
    spin += dt;
    var v = G.render.main, m = G.map, a = spin / 16000;
    v.cam.x = m.W / 2 + Math.cos(a) * m.W * 0.12;
    v.cam.y = m.H / 2 + Math.sin(a) * m.H * 0.12;
    v.cam.z = 6;
  };
  G.events.on('uiRebuild', function () { if (T.visible) T.show(); });

  G.i18n.add({
    en: {
      'title.tagline': 'Build the park of your dreams',
      'title.newSandbox': 'New sandbox park',
      'title.continue': 'Continue',
      'title.hint': 'Parks are saved in this browser · export them to a file from the game menu',
    },
    zh: {
      'title.tagline': '打造你的梦想乐园',
      'title.newSandbox': '新建沙盒乐园',
      'title.continue': '继续游戏',
      'title.hint': '乐园存档保存在此浏览器中 · 可在游戏菜单里导出为文件',
    },
  });
})();
