// 68-scenarios.ui.js -- title screen and menus: scenario picker, load,
// sandbox and help pages; in game the briefing, the win / lose dialog, the
// scenario tab of the game menu, the help window and the first-steps tips.
// UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, h = UI.h, W = G.w, S = G.scenarios, O = G.objectives, C = G.C;
  var HINT_KEY = 'skyrail.hints';

  function money(c) { return G.fmt.money(c, { whole: true }); }
  function btn(o) { return W.button(o); }

  // The title logo comes from the shell skin (G.shellSkin.logo(), 79-shell-skin.ui.js).

  // ------------------------------------------------------------ title pages
  var page = 'main', sel = null, thumbs = null;
  var sandbox = { style: 'classic', size: 64, seed: '', money: true, allUnlocked: false };

  function go(p) { page = p; UI.title.show(); }
  // Escape on any title page other than the main one goes back to it.
  UI.title.onBack = function () {
    if (!UI.title.visible || page === 'main') return false;
    go('main');
    return true;
  };
  function leaveTitle() { page = 'main'; G.sim.setSpeed(1); UI.title.hide(); }
  // A cheat for the scenario picker: typing "unlockall" there (blind, there is
  // no field) opens every scenario for good. Any other key starts over.
  var CHEAT = 'unlockall', typed = '';
  document.addEventListener('keydown', function (ev) {
    if (!UI.title.visible || page !== 'pick' || ev.ctrlKey || ev.metaKey || ev.altKey || ev.key.length !== 1) { typed = ''; return; }
    typed = (typed + ev.key.toLowerCase()).slice(-CHEAT.length);
    if (typed !== CHEAT) return;
    typed = '';
    if (!S.profile.lockedNow().length) { UI.toast('scn.ui.cheatNone', { top: true }); return; }
    S.profile.unlockAll(true);
    G.sfx('award.won');
    UI.toast('scn.ui.cheatAll', { kind: 'good', top: true });
    go('pick');
  });
  function backRow(titleKey, extra) {
    return h('div.scn-head', null,
      btn({ label: 'scn.ui.back', icon: 'left', small: true, onClick: function () { go('main'); } }),
      h('div.scn-head-title', { text: G.t(titleKey) }), extra || null);
  }
  /** Thumbnails of every scenario, made once (terrain only). */
  function thumbOf(id, px) {
    if (S.get(id) && S.get(id).park) return emblemOf(S.get(id), px);
    if (!thumbs) {
      thumbs = {};
      var maps = S.previewAll();
      for (var k in maps) thumbs[k] = G.minimap.thumb(maps[k], 150);
    }
    var c = document.createElement('canvas'), src = thumbs[id], dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.height = Math.round(px * dpr);
    c.style.width = c.style.height = px + 'px';
    if (src) c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  /**
   * The picture of a management scenario: no map (its park is new every game) but a plan in the
   * abstract: a street from the gate, side streets and ride plots, drawn from the entry's own seed.
   */
  function emblemOf(def, px) {
    var c = document.createElement('canvas'), dpr = Math.min(2, window.devicePixelRatio || 1), n = 150;
    c.width = c.height = Math.round(px * dpr);
    c.style.width = c.style.height = px + 'px';
    var g = c.getContext('2d'), rng = G.makeRng(def.seed), k;
    g.scale(c.width / n, c.height / n);
    g.fillStyle = { coast: '#e8d9a0', forest: '#5fa052', hills: '#8fbf62', river: '#86c46a', lakeland: '#8ccf7a' }[def.land.style] || '#9bd06f';
    g.fillRect(0, 0, n, n);
    if (def.land.style === 'coast' || def.land.style === 'lakeland' || def.land.style === 'river') { g.fillStyle = '#6fb7e0'; g.fillRect(0, 0, n, 26 + rng.int(10)); }
    var PLOT = ['#e8483f', '#f6b93b', '#17a398', '#8e6bbf', '#e07a2f', '#3f8fd0'];
    function plot(x, y, w, h2) { g.fillStyle = PLOT[rng.int(PLOT.length)]; g.fillRect(x, y, w, h2); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h2 - 1); }
    g.fillStyle = '#f3e3bd';
    g.fillRect(71, 40, 8, 110);                        // the main street
    var rows = 2 + Math.min(3, Math.round(def.park.rides / 9));
    for (k = 0; k < rows; k++) {
      var y = 118 - k * (78 / rows) - rng.int(6), left = 26 + rng.int(34), right = 26 + rng.int(34);
      g.fillStyle = '#f3e3bd';
      g.fillRect(75 - left, y, left + right, 7);
      for (var x = 75 - left + 2; x < 75 + right - 12; x += 16 + rng.int(8)) {
        if (Math.abs(x - 68) < 12) continue;
        plot(x, y - 13 - rng.int(5), 11 + rng.int(4), 11);
        if (rng.chance(0.6)) plot(x, y + 9, 11 + rng.int(4), 10 + rng.int(4));
      }
    }
    return c;
  }
  /** A layout seed nobody chose: from the platform's random source (never from the game's own generator). */
  function freshSeed() {
    var n = 0;
    try { var a = new Uint32Array(1); window.crypto.getRandomValues(a); n = a[0]; } catch (e) { n = Math.floor(Math.random() * 4294967296) ^ Date.now(); }
    return S.seedOf(n);
  }
  /** Show "one moment" over everything, let the browser paint it, then do the work. */
  function busy(key, fn) {
    var el = h('div.scn-busy', null, h('div.scn-busy-card', null, G.icons.el('park', 22), h('span', { text: G.t(key) })));
    document.body.appendChild(el);
    var done = false;
    function run() {
      if (done) return;
      done = true;
      try { fn(); } finally { if (el.parentNode) el.parentNode.removeChild(el); }
    }
    // (two frames: the first paints the card; a hidden tab gets no frames at all, hence the timer)
    window.requestAnimationFrame(function () { window.requestAnimationFrame(run); });
    window.setTimeout(run, 250);
  }
  /**
   * Start a scenario from the picker or anywhere. A management scenario gets a layout nobody has
   * seen (or `seed`: the same layout again); its park is built while a card says so.
   */
  function launch(id, seed) {
    var d = S.get(id);
    function go2(r) {
      if (!r.ok) { UI.toastResult(r); if (!(r.gen)) return; }
      leaveTitle();
      showBriefing(true);
      if (!(d && d.park)) startHints();              // (the first-steps tips are for an empty field)
    }
    if (d && d.park && S.profile.isUnlocked(id)) { busy('scn.ui.building', function () { go2(S.start(id, { seed: seed || freshSeed() })); }); return; }
    go2(S.start(id));
  }

  function buildMain(c, api) {
    var hasSave = !!G.save.latestSlot(), logo = h('div.scn-logo');
    logo.innerHTML = G.shellSkin.logo();
    c.appendChild(h('div.title-card', null,
      h('div.title-logo', null, logo,
        h('div.title-name', { text: G.t('app.title') }),
        h('div.title-sub', { text: G.t('title.tagline') })),
      h('div.title-buttons', null,
        btn({ label: 'scn.ui.newGame', icon: 'play', primary: true, onClick: function () { go('pick'); } }),
        h('div.scn-two', null,
          btn({ label: 'title.continue', icon: 'load', tip: 'scn.ui.continueTip', disabled: function () { return !hasSave; }, onClick: function () { if (api.continueGame()) page = 'main'; } }),
          btn({ label: 'scn.ui.load', icon: 'save', disabled: function () { return !hasSave; }, onClick: function () { go('load'); } })),
        h('div.scn-two', null,
          btn({ label: 'scn.ui.sandbox', icon: 'cube', onClick: function () { go('sandbox'); } }),
          btn({ label: 'scn.ui.help', icon: 'info', onClick: function () { go('help'); } })),
        btn({ label: function () { return G.i18n.lang === 'zh' ? 'English' : '中文'; }, icon: 'globe', onClick: function () { G.i18n.toggle(); } })),
      h('div.title-foot', { text: G.t(G.platform.storage.volatile ? 'menu.volatile' : 'title.hint') }),
      h('div.title-foot.title-ver', { text: 'v' + G.VERSION })));
  }

  function facts(def) {
    var rows = [
      ['scn.fact.cash', money(def.cash)],
      ['scn.fact.loan', def.loan ? G.t('scn.fact.loanOwed', { n: money(def.loan), max: money(def.maxLoan), rate: def.rate }) : G.t('scn.fact.loanMax', { max: money(def.maxLoan), rate: def.rate })],
      ['scn.fact.pricing', G.t('scn.pricing.' + (def.pricing || 'both'))],
      ['scn.fact.land', G.t('scn.fact.landV', { style: G.t('scn.style.' + def.land.style), n: def.size, price: money(def.landPrice) })],
      ['scn.fact.climate', G.t('scn.climate.' + ((def.weather && def.weather.climate) || 'temperate'))],
    ];
    if (def.rights) rows.push(['scn.fact.rights', G.t('scn.fact.rightsV', { price: money(def.rights.price) })]);
    if (def.build) rows.push(['scn.fact.start', G.t('scn.fact.prebuilt')]);
    if (def.park) {
      // a generated park: the land has no fixed size, and the park is described line by line
      rows[3] = ['scn.fact.land', G.t('scn.fact.landP', { style: G.t('scn.style.' + def.land.style), price: money(def.landPrice) })];
      var running = S.current() === def && S.layoutSeed();
      rows.push(['scn.pf.layout', running ? G.t('scn.pf.layoutN', { n: running }) : G.t('scn.pf.layoutNew')]);
      rows = rows.concat(S.parkFacts(def).map(function (r) { return [r[0], r[1]]; }));
    }
    var box = h('div.scn-facts', { attrs: def.park ? { 'data-park': def.id } : null }, rows.map(function (r) {
      return h('div.scn-fact', null, h('span', { text: G.t(r[0]) }), h('b', { text: r[1] }));
    }));
    // the special rules of the scenario, one line each (a running game shows the rules it was started with)
    var cur = S.current(), lines = S.ruleLines(cur === def ? S.rules() : def.rules || {});
    if (!lines.length) return box;
    return h('div', null, h('div.scn-rules', null, lines.map(function (l) {
      return h('div.scn-rule', null, G.icons.el('lock', 13), h('span', { text: G.tv(l) }));
    })), box);
  }
  /** How a locked scenario opens: how many more wins it takes and one scenario to win next. */
  function unlockText(d) {
    var Pf = S.profile, n = Math.max(1, (d.needs | 0) - Pf.wins());
    var next = S.list().filter(function (x) { return Pf.isUnlocked(x.id) && !Pf.isCompleted(x.id); })[0];
    return G.t(n === 1 ? 'scn.ui.needs1' : 'scn.ui.needs', { n: n }) + (next ? G.t('scn.ui.needsTry', { name: G.t(next.nameKey) }) : '');
  }
  function buildPicker(c) {
    var Pf = S.profile, all = S.list();
    if (!sel || !S.get(sel)) {
      sel = (all.filter(function (d) { return Pf.isUnlocked(d.id) && !Pf.isCompleted(d.id); })[0] || all[0]).id;
    }
    // the Start button stays put under the scrolling description
    var listEl = h('div.scn-list'), detail = h('div.scn-detail'), foot = h('div.scn-foot'), cards = {};
    function showDetail() {
      var d = S.get(sel), open = Pf.isUnlocked(d.id), rec = Pf.record(d.id);
      UI.clear(detail);
      UI.clear(foot);
      for (var k in cards) cards[k].classList.toggle('sel', k === sel);
      detail.appendChild(h('div.scn-detail-top', null, thumbOf(d.id, 150),
        h('div', null,
          h('div.scn-name', { text: G.t(d.nameKey) }),
          h('div.scn-tier.t' + d.tier, { text: G.t('scn.tier.' + d.tier) }),
          rec ? h('div.scn-done', null, G.icons.el('trophy', 14), h('span', { text: G.t('scn.ui.best', { n: G.fmt.int(rec.best) }) })) : null,
          !open ? h('div.scn-locked', null, G.icons.el('lock', 14), h('span', { text: G.t('scn.ui.lockedTag') })) : null)));
      detail.appendChild(h('div.scn-brief', { text: G.t(d.briefKey) }));
      detail.appendChild(h('div.scn-obj', null, G.icons.el('target', 14), h('span', { text: G.tv(O.summary(d.objective)) })));
      // (a goals objective: each target it asks for)
      O.targetLines(d.objective).forEach(function (l) {
        detail.appendChild(h('div.scn-goal', { attrs: { 'data-goal': l.key } }, G.icons.el('check', 13), h('span', { text: G.tv(l) })));
      });
      O.loseLines(d.objective).forEach(function (l) {
        detail.appendChild(h('div.scn-lose', null, G.icons.el('warn', 13), h('span', { text: G.tv(l) })));
      });
      detail.appendChild(facts(d));
      // a locked scenario says how it opens where the Start button would be
      if (!open) foot.appendChild(h('div.scn-howto', null, G.icons.el('lock', 16), h('span', { text: unlockText(d) })));
      else if (d.park) {
        // a management scenario: a new layout, or the one played last
        var last = Pf.lastSeed(d.id);
        foot.appendChild(h('div.scn-start', null,
          last ? btn({ label: function () { return G.t('scn.ui.sameLayout', { n: last }); }, icon: 'rotCW', tip: 'scn.ui.sameLayoutTip', onClick: function () { launch(d.id, last); } }) : null,
          btn({ label: last ? 'scn.ui.newLayout' : 'scn.ui.start', icon: 'play', primary: true, onClick: function () { launch(d.id); } })));
      } else foot.appendChild(h('div.scn-start', null, btn({ label: 'scn.ui.start', icon: 'play', primary: true, onClick: function () { launch(d.id); } })));
    }
    function addCard(grid, d) {
      var open = Pf.isUnlocked(d.id), done = Pf.isCompleted(d.id);
      var card = h('button.scn-item' + (open ? '' : '.locked') + (done ? '.done' : ''), {
        attrs: { 'data-scn': d.id }, tip: open ? undefined : function () { return unlockText(d); },
        on: { click: function () { sel = d.id; showDetail(); }, dblclick: function () { if (open) launch(d.id); } },
      },
      h('div.scn-thumb', null, thumbOf(d.id, 76),
        done ? h('span.scn-badge.ok', null, G.icons.el('check', 13)) : (!open ? h('span.scn-badge.lock', null, G.icons.el('lock', 12)) : null)),
      h('div.scn-item-text', null,
        h('div.scn-item-name', { text: G.t(d.nameKey) }),
        d.park ? h('div.scn-tier.t' + d.tier, { text: G.t('scn.tier.' + d.tier) }) : null,
        h('div.scn-item-obj', { text: G.tv(O.summary(d.objective)) })));
      cards[d.id] = card;
      grid.appendChild(card);
    }
    S.TIERS.forEach(function (tier) {
      listEl.appendChild(h('div.scn-tier-head.t' + tier, { text: G.t('scn.tier.' + tier) }));
      var grid = h('div.scn-grid');
      S.list(tier).forEach(function (d) { addCard(grid, d); });
      listEl.appendChild(grid);
    });
    // the management scenarios: a group of their own under the three tiers, open from the start
    var managed = S.list('manage');
    if (managed.length) {
      listEl.appendChild(h('div.scn-tier-head.tm', { attrs: { 'data-group': 'manage' } }, h('span', { text: G.t('scn.group.manage') }), h('span.scn-group-note', { text: G.t('scn.group.manageNote') })));
      var mgrid = h('div.scn-grid');
      managed.forEach(function (d) { addCard(mgrid, d); });
      listEl.appendChild(mgrid);
    }
    var prog = h('div.scn-progress', { text: G.t('scn.ui.progress', { n: Pf.wins(), all: all.length }) });
    c.appendChild(h('div.title-card.scn-wide', null, backRow('scn.ui.pick', prog), h('div.scn-body', null, listEl, h('div.scn-side', null, detail, foot))));
    showDetail();
  }

  function buildLoad(c) {
    var slots = G.save.slots(), box = h('div.scn-slots');
    slots.forEach(function (s) {
      box.appendChild(h('button.scn-slot', {
        on: { click: function () {
          var go = function (r) { if (!r.ok) { UI.loadFailed(r); return; } leaveTitle(); };
          if (UI.loadSoon) UI.loadSoon(s.slot, go); else go(G.save.fromSlot(s.slot));
        } },
      },
      UI.slotThumb ? UI.slotThumb(s, 80, 50) : G.icons.el(s.slot === 'auto' ? 'calendar' : s.slot === 'quick' ? 'fast' : 'save', 16),
      h('span.scn-slot-text', null,
        h('span.scn-slot-name', { text: UI.slotName(s.slot) }),
        h('span.scn-slot-info', { text: [s.park || G.t('park.defaultName'), G.fmt.date(s), UI.savedAt(s.at)].filter(Boolean).join(' · ') }),
        UI.slotSummary && UI.slotSummary(s) ? h('span.scn-slot-info', { text: UI.slotSummary(s) }) : null)));
    });
    if (!slots.length) box.appendChild(h('div.w-note', { text: G.t('scn.ui.noSaves') }));
    c.appendChild(h('div.title-card.scn-mid', null, backRow('scn.ui.load'), box,
      h('div.scn-start', null, btn({ label: 'scn.ui.import', icon: 'load', onClick: function () { UI.importSave(); } }))));
  }

  function buildSandbox(c) {
    var styles = [{ value: 'classic', label: 'scn.style.classic' }].concat(G.mapgen.STYLES.map(function (s) { return { value: s, label: 'scn.style.' + s }; }));
    var row = function (key, w) { return h('div.scn-row', null, h('span', { text: G.t(key) }), w); };
    c.appendChild(h('div.title-card.scn-mid', null, backRow('scn.ui.sandbox'),
      h('div.w-note', { text: G.t('scn.ui.sandboxNote'), style: { textAlign: 'left' } }),
      h('div.scn-form', null,
        row('scn.sb.style', W.dropdown({ options: styles, width: 170, get: function () { return sandbox.style; }, set: function (v) { sandbox.style = v; } })),
        row('menu.mapSize', W.dropdown({
          width: 170, options: UI.mapSizeOptions,
          get: function () { return sandbox.size; }, set: function (v) { sandbox.size = +v; },
        })),
        row('menu.seed', W.textInput({
          width: 170, placeholder: 'menu.seedRandom', maxLength: 9,
          get: function () { return sandbox.seed; }, set: function (v) { sandbox.seed = v.replace(/[^\d]/g, ''); },
        })),
        W.toggle({ label: 'menu.money', get: function () { return sandbox.money; }, set: function (v) { sandbox.money = v; } }),
        W.toggle({ label: 'scn.sb.unlock', get: function () { return sandbox.allUnlocked; }, set: function (v) { sandbox.allUnlocked = v; } })),
      h('div.scn-start', null, btn({
        label: 'scn.ui.start', icon: 'play', primary: true,
        onClick: function () {
          S.startSandbox({
            style: sandbox.style, size: sandbox.size, noMoney: !sandbox.money, allUnlocked: sandbox.allUnlocked,
            seed: sandbox.seed ? Number(sandbox.seed) : (Date.now() & 0x7fffffff),
          });
          leaveTitle();
        },
      }))));
  }

  // ------------------------------------------------------------------- help
  var HELP = ['controls', 'land', 'paths', 'rides', 'track', 'families', 'prices', 'staff', 'research', 'goal', 'alerts', 'saving'];
  var HELP_ICON = { controls: 'eye', land: 'terrain', paths: 'path', rides: 'ride', track: 'coaster', families: 'ride', prices: 'coin', staff: 'staff', research: 'flask', goal: 'target', alerts: 'bell', saving: 'save' };
  function helpContent() {
    var box = h('div.scn-help', null, HELP.map(function (id) {
      return h('div.scn-help-sec', null,
        h('div.scn-help-head', null, G.icons.el(HELP_ICON[id], 16), h('span', { text: G.t('help.' + id + '.t') })),
        h('div.scn-help-text', { text: G.t('help.' + id + '.x') }));
    }));
    // every keyboard command, straight from the shortcut registry
    box.appendChild(h('div.scn-help-sec', null,
      h('div.scn-help-head', null, G.icons.el('keyboard', 16), h('span', { text: G.t('menu.tab.keys') })),
      UI.keyList()));
    return box;
  }
  // The one tool key that several modules share. The others are described
  // by the module whose tool handles them (G.keys.note in its UI file).
  G.keys.note({ id: 'rotate', keys: ['r'], label: 'help.key.rotate' });
  var helpWin = {
    id: 'sys.help', title: 'scn.ui.help', icon: 'info', w: 430, keepAcrossGames: true,
    build: function (body) {
      body.appendChild(helpContent());
      body.appendChild(W.row(W.toggle({ label: 'hint.toggle', get: hintsOn, set: function (v) { setHints(v); if (v) startHints(); else stopHints(); } })));
    },
  };
  UI.openHelp = function () { return UI.openWindow(helpWin); };
  function buildHelpPage(c) {
    c.appendChild(h('div.title-card.scn-mid.scn-helppage', null, backRow('scn.ui.help'), helpContent()));
  }

  UI.title.set(function (c, api) {
    if (page === 'pick') buildPicker(c, api);
    else if (page === 'load') buildLoad(c, api);
    else if (page === 'sandbox') buildSandbox(c, api);
    else if (page === 'help') buildHelpPage(c, api);
    else buildMain(c, api);
  });
  G.events.on('titleHidden', function () { page = 'main'; });

  // The park behind the title: one of the pre-built scenarios, alive with
  // guests, and the camera circling its main street.
  G.events.on('ready', function () {
    if (!UI.title.visible || !UI.title.demo) return;
    var r = S.start('ribbon', { force: true, quiet: true });
    if (!r.ok) return;
    UI.title.demo = true;       // still a backdrop: nothing of it is saved
    if (G.debug.guests) G.debug.guests(60);
  });
  var stockFrame = UI.titleFrame, spin = 0;
  UI.titleFrame = function (dt) {
    if (!UI.title.visible || !G.render.main) return;
    var e = UI.title.demo && G.paths.entrances()[0];
    if (!e) { if (stockFrame) stockFrame(dt); return; }
    spin += dt;
    var v = G.render.main, a = spin / 14000;
    v.cam.x = e.x + 0.5 + Math.cos(a) * 5;
    v.cam.y = e.y - 9 + Math.sin(a) * 4;
    v.cam.z = e.z;
  };

  // --------------------------------------------------------------- briefing
  // The targets of a goals objective, with today's figure (the title only counts them).
  function goalLines(box, d) {
    if (!d.objective || d.objective.type !== 'goals') return;
    O.goals().forEach(function (l) {
      box.appendChild(h('div.scn-goal', { attrs: { 'data-goal': l.key } }, G.icons.el(l.done ? 'check' : 'target', 13), h('span', { text: G.tv(l) })));
    });
  }
  var briefWin = {
    id: 'scn.brief', icon: 'target', w: 400, center: true,
    title: function () { var d = S.current(); return d ? G.t(d.nameKey) : G.t('scn.ui.sandbox'); },
    build: function (body, win) {
      var d = S.current();
      if (!d) { body.appendChild(h('div.w-note', { text: G.t('park.obj.sandbox') })); return; }
      body.appendChild(h('div.scn-tier.t' + d.tier, { text: G.t('scn.tier.' + d.tier) }));
      body.appendChild(h('div.scn-brief', { text: G.t(d.briefKey) }));
      var o = G.park.objective();
      if (o && o.title) body.appendChild(h('div.scn-obj.big', null, G.icons.el('target', 16), h('span', { text: G.tv(o.title) })));
      var box = h('div.w-col');
      body.appendChild(box);
      goalLines(box, d);
      O.loseLines(d.objective).forEach(function (l) { box.appendChild(h('div.scn-lose', null, G.icons.el('warn', 13), h('span', { text: G.tv(l) }))); });
      body.appendChild(facts(d));
      body.appendChild(W.row(W.spacer(), btn({ label: 'scn.ui.letsGo', icon: 'play', primary: true, onClick: function () { win.close(); } })));
    },
  };
  function showBriefing(fresh) {
    if (!S.current()) return null;
    var w = UI.openWindow(briefWin);
    if (fresh && w) w.center();
    return w;
  }
  S.ui = { showBriefing: showBriefing, launch: launch, go: go, page: function () { return page; } };

  // ------------------------------------------------------------ win and lose
  var pausedBy = 0;
  function resume() { if (pausedBy && G.sim.speed === 0) G.sim.setSpeed(pausedBy); pausedBy = 0; }
  function toTitle() { pausedBy = 0; page = 'main'; UI.title.show(); }
  var resultWin = {
    id: 'scn.result', icon: 'trophy', w: 400, center: true,
    title: function () { return G.t(O.status() === 'won' ? 'scn.res.wonT' : 'scn.res.lostT'); },
    onClose: function () { resume(); },
    build: function (body, win) {
      var s = O.state(), won = s.status === 'won', d = S.current(), x = s.stats || {}, lw = S.lastWin;
      body.appendChild(h('div.scn-res-head.' + (won ? 'won' : 'lost'), null, G.icons.el(won ? 'trophy' : 'warn', 30),
        h('div', null,
          h('div.scn-res-title', { text: G.t(won ? 'scn.res.won' : 'scn.res.lost') }),
          h('div', { text: G.t(won ? 'obj.result.won' : 'obj.result.lost.' + s.reason, { date: G.fmt.date(s.at), score: G.fmt.int(s.score) }) }))));
      if (d) body.appendChild(h('div.w-note', { text: G.t(d.nameKey) + ' · ' + G.tv(O.summary(s.def)) }));
      var rows = [
        ['scn.res.months', x.months], ['scn.res.guests', G.fmt.int(x.guests || 0)], ['scn.res.rating', x.rating],
        ['scn.res.value', money(x.parkValue || 0)], ['scn.res.company', money(x.companyValue || 0)],
        ['scn.res.admissions', G.fmt.int(x.admissions || 0)],
      ];
      if (won) {
        rows.push(['scn.res.score', G.fmt.int(s.score)]);
        if (d) rows.push(['scn.res.best', G.fmt.int(S.profile.best(d.id))]);
      }
      body.appendChild(h('div.scn-facts', null, rows.map(function (r) {
        return h('div.scn-fact', null, h('span', { text: G.t(r[0]) }), h('b', { text: String(r[1]) }));
      })));
      if (won && lw && lw.unlocked && lw.unlocked.length) {
        body.appendChild(h('div.scn-unlocked', null, G.icons.el('star', 14),
          h('span', { text: G.t('scn.res.unlocked', { list: lw.unlocked.map(function (id) { return G.t(S.get(id).nameKey); }).join(G.t('scn.ui.comma')) }) })));
      }
      body.appendChild(h('div.w-note', { text: G.t(won ? 'scn.res.wonNote' : 'scn.res.lostNote') }));
      var buttons = [btn({ label: 'scn.res.keep', icon: 'play', primary: won, onClick: function () { win.close(); } })];
      if (!won && S.canRestart()) {
        buttons.push(btn({ label: d && d.park ? 'scn.menu.restartSame' : 'scn.menu.restart', icon: 'rotCW', onClick: function () { win.close(); restart(); } }));
        if (d && d.park) buttons.push(btn({ label: 'scn.menu.restartNew', icon: 'play', onClick: function () { win.close(); restart(true); } }));
      }
      buttons.push(btn({ label: 'menu.toTitle', icon: 'door', onClick: toTitle }));
      body.appendChild(h('div.scn-res-buttons', null, buttons));
    },
  };
  function showResult() {
    if (O.status() !== 'won' && O.status() !== 'lost') return null;
    if (G.sim.speed !== 0) { pausedBy = G.sim.speed; G.sim.setSpeed(0); }
    var w = UI.openWindow(resultWin);
    if (w) w.center();
    return w;
  }
  S.ui.showResult = showResult;
  G.events.on('objectiveDone', function () {
    if (UI.title.visible) return;
    stopHints();
    showResult();
  });
  /** Start the scenario again; fresh: a management scenario gets a new layout instead of the same one. */
  function restart(fresh) {
    var d = S.current();
    function go2(r) {
      if (!r.ok) { UI.toastResult(r); if (!r.gen) return; }
      pausedBy = 0;
      G.sim.setSpeed(1);
      showBriefing(true);
    }
    if (d && d.park) { busy('scn.ui.building', function () { go2(S.restart(fresh === true ? { seed: freshSeed() } : null)); }); return; }
    go2(S.restart());
  }

  // -------------------------------------------------------------- game menu
  // The Game tab of the menu: what is being played, and the ways out of it.
  // Starting anything else goes through the title pages, so there is one
  // scenario picker and one sandbox dialog in the whole game.
  function leaveTo(p) {
    UI.confirm({ text: 'menu.confirmTitle', onYes: function () { pausedBy = 0; page = p; UI.title.show(); } });
  }
  UI.addMenuTab({
    id: 'game', icon: 'park', title: 'menu.tab.game', order: 10,
    build: function (body) {
      var d = S.current();
      body.appendChild(W.group(d ? 'scn.menu.tab' : 'scn.ui.sandbox',
        h('div.scn-name', { text: d ? G.t(d.nameKey) : G.park.name() }),
        d ? h('div.scn-tier.t' + d.tier, { text: G.t('scn.tier.' + d.tier) }) : null,
        W.label(function () { var o = G.park.objective(); return o ? G.tv(o.title) : G.t('park.obj.sandbox'); }),
        W.label(function () {
          var o = G.park.objective();
          return o ? (o.status === 'active' ? G.tv(o.deadline) : G.t('park.obj.' + o.status)) : '';
        }, 'soft'),
        W.row(
          btn({ label: 'scn.menu.brief', icon: 'info', small: true, disabled: function () { return !S.current(); }, onClick: function () { showBriefing(); } }),
          btn({ label: 'park.tab.objective', icon: 'target', small: true, onClick: function () { G.park.openWindow('objective'); } }),
          btn({ label: 'scn.ui.help', icon: 'info', small: true, onClick: function () { UI.openHelp(); } }))));
      var col = h('div.scn-menu-col', null,
        btn({
          label: d && d.park ? 'scn.menu.restartSame' : 'scn.menu.restart', icon: 'rotCW', danger: true, disabled: function () { return !S.canRestart(); },
          tip: d && d.park ? 'scn.ui.sameLayoutTip' : undefined,
          onClick: function () { UI.confirm({ text: 'scn.menu.confirmRestart', danger: true, onYes: function () { UI.closeWindow('sys.menu'); restart(); } }); },
        }),
        // a management scenario can also be started again in a park nobody has seen
        d && d.park ? btn({
          label: 'scn.menu.restartNew', icon: 'play', danger: true,
          onClick: function () { UI.confirm({ text: 'scn.menu.confirmRestartNew', danger: true, onYes: function () { UI.closeWindow('sys.menu'); restart(true); } }); },
        }) : null,
        btn({ label: 'scn.menu.newGame', icon: 'play', onClick: function () { leaveTo('pick'); } }),
        btn({ label: 'scn.menu.newSandbox', icon: 'cube', onClick: function () { leaveTo('sandbox'); } }),
        btn({ label: 'scn.menu.quit', icon: 'door', onClick: function () { leaveTo('main'); } }));
      body.appendChild(W.group('scn.menu.other', col, h('div.w-note', { text: G.t('scn.menu.otherNote') })));
    },
  });
  UI.toolbar.add({
    id: 'help', group: 'info', order: 90, icon: 'info', tip: 'scn.ui.help', key: 'F1',
    onClick: function () { UI.toggleWindow(helpWin); }, active: function () { return !!UI.getWindow('sys.help'); },
  });
  G.keys.register({ id: 'help', key: 'F1', group: 'system', label: 'scn.ui.help', fn: function () { UI.toggleWindow(helpWin); } });

  // ------------------------------------------------- objective in the status bar
  // The first goal that is not met yet and the time left, always in view;
  // a click opens the Objective tab. Absent in sandbox parks and once the
  // scenario has been decided.
  function goalNow() {
    if (!G.state || O.status() !== 'ongoing') return null;
    var gs = O.goals(), left = O.monthsLeft(), open = null, i;
    // the first goal that is not met; a "months in a row" count only when everything it counts is in order
    for (i = 0; i < gs.length && !open; i++) if (!gs[i].done && !/streak$/.test(gs[i].key)) open = gs[i];
    for (i = 0; i < gs.length && !open; i++) if (!gs[i].done) open = gs[i];
    return { goals: gs, open: open, left: left };
  }
  UI.status.add({
    id: 'goal', order: 45, icon: 'target', cls: 'sb-goal',
    hidden: function () { return !goalNow(); },
    text: function () {
      var g = goalNow();
      if (!g) return '';
      var p = g.open && g.open.params, s, own = g.open ? 'scn.sb.g.' + String(g.open.key).replace(/^obj\.goal\./, '') : '';
      if (!g.open) s = G.t('scn.sb.met');
      else if (G.i18n.has(own)) s = G.t(own, p);                    // a short form of this kind of goal
      else if (p && p.n !== undefined && p.cur !== undefined) s = G.t('scn.sb.goal', { cur: G.tv(p.cur), n: G.tv(p.n) });
      else s = Math.round((g.open.progress || 0) * 100) + '%';
      return g.left >= 0 ? s + G.t('scn.sb.left', { n: g.left }) : s;
    },
    tone: function () {
      var g = goalNow();
      return g && g.open && g.left >= 0 && g.left <= 3 ? 'bad' : '';
    },
    tip: function () {
      var o = G.park.objective();
      if (!o) return '';
      var lines = (o.lines || []).map(function (l) { return (l.done ? '\u2713 ' : '\u2022 ') + G.tv(l); });
      return [G.tv(o.title)].concat(lines, o.deadline ? [G.tv(o.deadline)] : [], [G.t('scn.sb.tip')]).join('\n');
    },
    onClick: function () { G.park.openWindow('objective'); },
  });

  // ------------------------------------------------------- first-steps tips
  // A small card above the status bar. A tip with a `done` test ticks itself
  // off; the player can step through or switch the tips off for good.
  function rides() { return G.rides.list().filter(function (r) { return G.rides.isAttraction(r); }); }
  var TIPS = [
    { id: 'look' },
    { id: 'path', done: function (b) { return G.paths.count && G.paths.count() > b.paths + 2; } },
    { id: 'ride', done: function (b) { return rides().length > b.rides; } },
    { id: 'huts', done: function () { return rides().some(function (r) { return r.entrance && r.exit; }); } },
    { id: 'open', done: function (b) { return rides().filter(function (r) { return r.status === 'open'; }).length > b.open; } },
    { id: 'fee' },
    { id: 'stall', done: function (b) { return G.rides.list().length - rides().length > b.shops; } },
    { id: 'staff', done: function () { return !!(G.staff && G.staff.list && G.staff.list().length); } },
    { id: 'research' },
    { id: 'goal' },
  ];
  var hint = { el: null, i: 0, base: null, doneAt: 0 };
  function hintsOn() { return G.platform.storage.get(HINT_KEY) !== '0'; }
  function setHints(on) { G.platform.storage.set(HINT_KEY, on ? '1' : '0'); }
  function stopHints() {
    if (hint.el && hint.el.parentNode) hint.el.parentNode.removeChild(hint.el);
    hint.el = null;
  }
  function renderHint() {
    stopHints();
    var tp = TIPS[hint.i];
    if (!tp) return;
    var last = hint.i === TIPS.length - 1;
    hint.el = h('div.scn-hint', null,
      h('div.scn-hint-head', null, G.icons.el('info', 15),
        h('span', { text: G.t('hint.title', { n: hint.i + 1, all: TIPS.length }) }),
        h('button.scn-hint-x', { tip: 'hint.close', on: { click: stopHints } }, G.icons.el('close', 13))),
      h('div.scn-hint-text', { text: G.t('hint.' + tp.id) }),
      h('div.scn-hint-buttons', null,
        h('button.scn-hint-off', { text: G.t('hint.off'), on: { click: function () { setHints(false); stopHints(); } } }),
        btn({ label: last ? 'hint.finish' : 'hint.next', small: true, primary: true, onClick: function () { hint.i++; hint.doneAt = 0; renderHint(); } })));
    UI.layer.hud.appendChild(hint.el);
    UI.avoid(hint.el);
  }
  function startHints() {
    stopHints();
    if (!hintsOn() || !S.current()) return;
    var all = G.rides.list().length, r = rides();
    hint.i = 0; hint.doneAt = 0;
    hint.base = { paths: G.paths.count ? G.paths.count() : 0, rides: r.length, shops: all - r.length, open: r.filter(function (x) { return x.status === 'open'; }).length };
    renderHint();
  }
  S.ui.startHints = startHints;
  // Tick a finished step off a moment after the player did it.
  UI.bind(function () {
    if (!hint.el || UI.title.visible) return;
    var tp = TIPS[hint.i];
    if (!tp || !tp.done) return;
    var ok = false;
    try { ok = !!tp.done(hint.base); } catch (e) { ok = false; }
    if (!ok) return;
    if (!hint.doneAt) { hint.doneAt = G.platform.now(); hint.el.classList.add('done'); return; }
    if (G.platform.now() - hint.doneAt > 1400) { hint.i++; hint.doneAt = 0; renderHint(); }
  });
  G.events.on('gameUnload', stopHints);
  G.events.on('titleShown', stopHints);
  G.events.on('uiRebuild', function () { if (hint.el) renderHint(); });

  // obj.won and obj.lost (asked for by the objective engine) are in 92-sound.ui.js.

  // -------------------------------------------------------------------- css
  var css = document.createElement('style');
  css.textContent = [
    '.scn-logo{line-height:0;margin-bottom:6px}.scn-logo svg{max-width:100%}',
    '.scn-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    '.title-card.scn-wide{width:min(1000px,96vw);max-height:92vh;text-align:left;gap:12px;padding:18px 20px}',
    '.title-card.scn-mid{width:min(520px,94vw);max-height:92vh;text-align:left;gap:12px;padding:18px 20px}',
    '.scn-head{display:flex;align-items:center;gap:12px}.scn-head-title{font-size:20px;font-weight:900;color:var(--accent-dark);flex:1}',
    '.scn-progress{font-weight:700;color:var(--teal-dark)}',
    '.scn-body{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:16px;min-height:0;flex:1}',
    '.scn-list{overflow-y:auto;max-height:72vh;padding-right:6px;display:flex;flex-direction:column;gap:6px}',
    '.scn-tier-head{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;margin-top:4px}',
    '.scn-tier-head.tm{color:var(--scn-rule-ink);display:flex;gap:10px;align-items:baseline;margin-top:10px;padding-top:8px;border-top:1px solid var(--line)}.scn-group-note{font-weight:600;letter-spacing:0;text-transform:none;color:var(--ink-soft)}',
    '.scn-busy{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:var(--busy-veil)}',
    '.scn-busy-card{display:flex;gap:10px;align-items:center;padding:16px 22px;border-radius:var(--modal-radius);background:var(--paper);border:1px solid var(--frame);box-shadow:var(--shadow-sm);font-size:15px;font-weight:800;color:var(--accent-dark)}',
    '.scn-start{gap:8px}',
    '.scn-tier-head.t1,.scn-tier.t1{color:var(--tier-1)}.scn-tier-head.t2,.scn-tier.t2{color:var(--tier-2)}.scn-tier-head.t3,.scn-tier.t3{color:var(--tier-3)}.scn-tier-head.t4,.scn-tier.t4{color:var(--tier-4)}',
    '.scn-tier{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase}',
    '.scn-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px}',
    '.scn-item{display:flex;gap:10px;align-items:center;text-align:left;padding:7px;border-radius:var(--radius);border:2px solid var(--line);background:var(--inset-bg)}',
    '.scn-item:hover{border-color:var(--btn-line-hover)}.scn-item.sel{border-color:var(--teal);background:var(--sel-soft-bg)}',
    '.scn-item.locked .scn-thumb canvas{filter:grayscale(1) opacity(.55)}.scn-item.locked .scn-item-text{opacity:.6}',
    '.scn-thumb{position:relative;flex:none;line-height:0}.scn-thumb canvas,.scn-detail-top canvas{border-radius:var(--thumb-radius);border:1px solid var(--frame)}',
    '.scn-badge{position:absolute;right:-5px;top:-5px;width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--white);border:2px solid var(--paper)}',
    '.scn-badge.ok{background:var(--good)}.scn-badge.lock{background:var(--lock-ink)}',
    '.scn-item-name{font-weight:800;font-size:14px}.scn-item-obj{font-size:11.5px;color:var(--ink-soft);line-height:1.3;margin-top:2px}',
    '.scn-side{display:flex;flex-direction:column;gap:10px;min-height:0;max-height:72vh}',
    '.scn-detail{display:flex;flex-direction:column;gap:8px;overflow-y:auto;min-height:0;flex:1}.scn-foot{flex:none}',
    '.scn-detail-top{display:flex;gap:12px;align-items:flex-start}',
    '.scn-name{font-size:19px;font-weight:900;color:var(--accent-dark);line-height:1.15}',
    '.scn-done,.scn-locked,.scn-obj,.scn-goal,.scn-lose,.scn-unlocked{display:flex;gap:6px;align-items:flex-start;line-height:1.35}',
    '.scn-done{color:var(--good);font-weight:700;margin-top:6px}.scn-locked{color:var(--locked-ink);font-weight:700;margin-top:6px}',
    '.scn-done svg,.scn-locked svg,.scn-obj svg,.scn-goal svg,.scn-lose svg,.scn-unlocked svg{flex:none;margin-top:2px}',
    '.scn-brief{line-height:1.45}.scn-obj{font-weight:700;color:var(--teal-dark)}.scn-obj.big{font-size:14px}',
    '.scn-goal{font-size:12px;color:var(--teal-dark);padding-left:4px}.scn-lose{font-size:12px;color:var(--lose-ink)}.scn-unlocked{color:var(--gold-ink);font-weight:700}',
    '.scn-rules{display:flex;flex-direction:column;gap:3px;margin:2px 0 6px}.scn-rule{display:flex;gap:6px;align-items:flex-start;line-height:1.35;font-size:12px;font-weight:600;color:var(--scn-rule-ink)}.scn-rule svg{flex:none;margin-top:2px}',
    '.scn-facts{display:grid;grid-template-columns:1fr;gap:3px;padding:8px 10px;border:1px solid var(--line);border-radius:var(--group-radius);background:var(--inset-bg);font-size:12px}',
    '.scn-fact{display:flex;justify-content:space-between;gap:10px}.scn-fact span{color:var(--ink-soft);white-space:nowrap}.scn-fact b{text-align:right}',
    '.scn-howto{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border-radius:var(--group-radius);background:var(--howto-bg);border:1px solid var(--howto-line);color:var(--howto-ink);font-weight:600;line-height:1.4}.scn-howto svg{flex:none;margin-top:1px}',
    '.scn-start{display:flex;justify-content:flex-end}.scn-start .w-btn{min-height:36px;font-size:14px;padding:0 18px}',
    '.scn-slots{display:flex;flex-direction:column;gap:6px;overflow-y:auto;max-height:56vh}',
    '.scn-slot{display:flex;align-items:center;gap:8px;padding:9px 10px;border-radius:var(--group-radius);border:1px solid var(--line);background:var(--inset-bg);text-align:left}',
    '.scn-slot:hover{border-color:var(--btn-line-hover);background:var(--tab-hover)}.scn-slot-name{font-weight:800}.scn-slot-info{color:var(--ink-soft);font-size:12px}',
    '.scn-slot-text{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}',
    '.scn-form{display:flex;flex-direction:column;gap:9px}.scn-row{display:flex;align-items:center;justify-content:space-between;gap:10px}',
    '.scn-help{display:flex;flex-direction:column;gap:9px;text-align:left}.scn-helppage .scn-help{overflow-y:auto;max-height:70vh;padding-right:6px}',
    '.scn-help-head{display:flex;align-items:center;gap:6px;font-weight:800;color:var(--teal-dark)}.scn-help-text{line-height:1.45;margin-top:2px}',
    '.scn-res-head{display:flex;gap:12px;align-items:center}.scn-res-head.won{color:var(--gold-ink)}.scn-res-head.lost{color:var(--bad)}',
    '.scn-res-head>div{color:var(--ink)}.scn-res-title{font-size:19px;font-weight:900}.scn-res-head.won .scn-res-title{color:var(--gold-ink)}.scn-res-head.lost .scn-res-title{color:var(--bad)}',
    '.scn-res-buttons{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}',
    '.scn-menu-col{display:grid;grid-template-columns:1fr 1fr;gap:6px}.scn-menu-col .w-btn{justify-content:flex-start}',
    '.scn-help .key-list{margin-top:4px}',
    '.scn-hint{position:absolute;left:12px;bottom:calc(var(--safe-bottom, 48px) + 6px);width:300px;padding:10px 12px;border-radius:var(--radius);background:var(--hint-bg);border:1px solid var(--frame);box-shadow:var(--shadow-sm);pointer-events:auto;display:flex;flex-direction:column;gap:6px}',
    '.scn-hint.done{border-color:var(--good);box-shadow:0 0 0 2px var(--hint-done-ring),var(--shadow-sm)}',
    '.scn-hint-head{display:flex;align-items:center;gap:6px;font-weight:800;color:var(--teal-dark)}.scn-hint-head span{flex:1}',
    '.scn-hint-x{opacity:.6}.scn-hint-x:hover{opacity:1}.scn-hint-text{line-height:1.4}',
    '.scn-hint-buttons{display:flex;justify-content:space-between;align-items:center}.scn-hint-off{font-size:11px;color:var(--ink-soft);text-decoration:underline}',
    '@media (max-width:820px){.scn-body{grid-template-columns:1fr}.scn-list{max-height:38vh}.scn-side{max-height:40vh}}',
  ].join('\n');
  document.head.appendChild(css);

  G.i18n.add({
    en: {
      'scn.ui.newGame': 'New game', 'scn.ui.load': 'Load game', 'scn.ui.sandbox': 'Sandbox', 'scn.ui.help': 'How to play',
      'scn.ui.continueTip': 'Carry on from the latest save or autosave',
      'scn.ui.back': 'Back', 'scn.ui.pick': 'Choose a scenario', 'scn.ui.progress': '{n} of {all} completed', 'scn.ui.cheatAll': 'Cheat: every scenario is unlocked', 'scn.ui.cheatNone': 'Every scenario is unlocked already',
      'scn.ui.start': 'Start', 'scn.ui.best': 'Completed · best score {n}',
      'scn.ui.building': 'Building the park…', 'scn.ui.newLayout': 'Start: new layout', 'scn.ui.sameLayout': 'Layout {n} again', 'scn.ui.sameLayoutTip': 'The same park as last time, from its first day',
      'scn.menu.restartSame': 'Restart: same layout', 'scn.menu.restartNew': 'Restart: new layout', 'scn.menu.confirmRestartNew': 'Start this scenario again in a newly built park? Unsaved progress will be lost.',
      'scn.fact.landP': '{style}, land {price} a tile',
      'scn.fact.rights': 'Construction rights', 'scn.fact.rightsV': 'for sale beside the park, {price} a tile',
      'scn.sb.g.happiness': 'Happy {cur}% / {n}%', 'scn.sb.g.profitRun': '{cur} / {n} months', 'scn.sb.g.profitMonth': 'Profit {cur} / {n}', 'scn.sb.g.profitTotal': 'Profit {cur} / {n}',
      'scn.ui.lockedTag': 'Locked',
      'scn.ui.needs1': 'Locked. Complete one more scenario to open this one.',
      'scn.ui.needs': 'Locked. Complete {n} more scenarios to open this one.',
      'scn.ui.needsTry': ' Any open scenario counts: try {name}.',
      'scn.ui.noSaves': 'No saved parks yet.',
      'scn.ui.import': 'Load from a file…', 'scn.ui.letsGo': 'Open the gates', 'scn.ui.comma': ', ',
      'scn.ui.sandboxNote': 'A free-form park without an objective. Pick a landscape and build.',
      'scn.sb.style': 'Landscape', 'scn.sb.unlock': 'Everything invented from the start',
      'scn.style.classic': 'Rolling park land', 'scn.style.plains': 'Plains', 'scn.style.hills': 'Hills', 'scn.style.lakeland': 'Lakeland',
      'scn.style.river': 'River valley', 'scn.style.mesa': 'Table mountains', 'scn.style.island': 'Island', 'scn.style.coast': 'Coast',
      'scn.style.bowl': 'Basin', 'scn.style.forest': 'Forest',
      'scn.pricing.both': 'Gate and ride tickets', 'scn.pricing.gate': 'Gate ticket only, rides are free', 'scn.pricing.rides': 'Free entry, pay per ride',
      'scn.climate.temperate': 'Temperate', 'scn.climate.warm': 'Warm', 'scn.climate.dry': 'Hot and dry', 'scn.climate.wet': 'Rainy', 'scn.climate.cold': 'Cold',
      'scn.fact.cash': 'Starting cash', 'scn.fact.loan': 'Bank loan', 'scn.fact.loanMax': 'up to {max} at {rate}%', 'scn.fact.loanOwed': '{n} owed, limit {max}, {rate}%',
      'scn.fact.pricing': 'Tickets', 'scn.fact.land': 'Landscape', 'scn.fact.landV': '{style}, {n} × {n}, land {price} a tile',
      'scn.fact.climate': 'Climate', 'scn.fact.start': 'Start', 'scn.fact.prebuilt': 'An existing park',
      'scn.res.wonT': 'Scenario completed', 'scn.res.lostT': 'Scenario failed',
      'scn.res.won': 'Objective achieved!', 'scn.res.lost': 'Objective failed',
      'scn.res.months': 'Months played', 'scn.res.guests': 'Guests in the park', 'scn.res.rating': 'Park rating', 'scn.res.value': 'Park value',
      'scn.res.company': 'Company value', 'scn.res.admissions': 'Admissions in total', 'scn.res.score': 'Score', 'scn.res.best': 'Best score',
      'scn.res.unlocked': 'New scenarios unlocked: {list}',
      'scn.res.wonNote': 'The park is yours: keep playing as long as you like.',
      'scn.res.lostNote': 'You may keep running the park, but the scenario will not count as completed.',
      'scn.res.keep': 'Keep playing',
      'scn.menu.tab': 'Scenario', 'scn.menu.brief': 'Briefing', 'scn.menu.restart': 'Restart scenario', 'scn.menu.quit': 'Quit to title',
      'scn.sb.goal': '{cur} / {n}', 'scn.sb.met': 'Goals met', 'scn.sb.left': ' · {n} mo', 'scn.sb.tip': 'Click for the objective',
      'scn.sb.g.guests': '{cur} / {n} guests', 'scn.sb.g.guestsNow': '{cur} / {n} guests', 'scn.sb.g.rating': 'Rating {cur} / {n}', 'scn.sb.g.ratingNow': 'Rating {cur} / {n}',
      'scn.sb.g.value': 'Value {cur} / {n}', 'scn.sb.g.loan': 'Loan {cur}', 'scn.sb.g.coasters': '{cur} / {n} coasters', 'scn.sb.g.coastersD': '{cur} / {n} coasters',
      'scn.sb.g.rideIncome': 'Rides {cur} / {n}', 'scn.sb.g.streak': '{cur} / {n} months',
      'scn.menu.other': 'Start something else', 'scn.menu.newGame': 'Scenarios…', 'scn.menu.newSandbox': 'New sandbox…',
      'scn.menu.otherNote': 'All of these leave this park. Save it first if you want to come back to it.',
      'help.key.rotate': 'Turn the piece you are placing (rides, shops, scenery, raised paths)',
      'scn.menu.confirmRestart': 'Start this scenario again from the beginning? Unsaved progress will be lost.',
      'help.controls.t': 'Looking around',
      'help.controls.x': 'Drag with the right mouse button (or the left one on open ground) to move the view; arrow keys or W A S D scroll. The mouse wheel or + and - zoom, Q and E turn the view; on a trackpad two fingers move the view and a pinch zooms, and so they do on a touch screen (one finger is enough while no tool is in use). Space pauses, 1 to 4 set the speed. Esc or a right-click puts the current tool away and closes its window; with the path or scenery tool, a right-click on a path or a piece of scenery removes it instead. The map button gives an overview: click it to jump. The eye button (V) makes things see-through or hides them while you build, each with a key: 5 scenery, 6 rides, 7 supports, 8 guests; 9 shows the height of the land, G the grid, 0 what lies underground, Shift+O which land the park owns, Shift+P and Shift+Y the heights on paths and on track. The options in the game menu write speeds, lengths and temperatures in metric or imperial units.',
      'help.land.t': 'Land and water',
      'help.land.x': 'The start field behind the gate is level and ready to build on. Elsewhere open the landscaping window (L): a click raises the land one step, Shift+click lowers it, and the Level mode flattens a site for a ride. Water needs a hollow: lower the land first, then raise the water in it. The bulldozer (B) clears scenery, paths and path items and shows the refund before you let go. Land marked for sale can be bought with the Buy land tool. Some parks are also offered construction rights, cheaper than land: on such a tile the park may build above the ground (a raised path, track on supports) or below it (a tunnel), but not on the ground itself, and may not reshape it. The same tool buys them; Shift+O shows what the park owns and where rights are held.',
      'help.paths.t': 'Paths',
      'help.paths.x': 'Guests only walk on footpaths. Pick the path tool (P) and drag from the stretch behind the gate. Paths climb slopes by themselves. Add benches, bins and lamps from the same window, and signs: a signpost tells every guest who passes of the rides he cannot see from there and puts a lost guest right, a queue time board at the end of a queue line tells guests how long the wait is before they join; a no-entry sign on one side of a path tile makes the path one-way for guests there (staff walk past it). The Raise mode lays a path at a height of its own: drag to lay a whole stretch as a bridge or a ramp, and below the land it becomes a cutting or, deeper, a tunnel under whatever stands above. A fence that a new path runs through is taken away; only arches and gates stand across a path. A right-click on a path removes that tile.',
      'help.rides.t': 'Building a ride',
      'help.rides.x': 'Open the ride menu (N), choose a ride and place it on fairly level ground. Then place its entrance and its exit on tiles touching the ride, join the exit to a footpath and lead a queue line from a footpath to the entrance. Open the ride with the traffic light in its window. A crashed ride stays shut until you pay for its rebuild in its window. Rides wear with the months: they break down more often, draw fewer guests and cost more to run until you refurbish them (Maintenance tab). The Operation tab sets how a ride runs: how long it waits for a load and, for many rides, a gentle, standard or wild mode. The list of rides and shops compares them all in one table; click a heading to sort. A railway or monorail with several stations carries guests across a big park: give every station an entrance and an exit (place a hut beside another station to add one). A guest whose ride or stall is far away, or who is going home from the far end, takes the line when a station is near him and another near where he is going; he pays once a trip, and the ticket is worth more the longer the line. A long line wants more trains (Operation tab). The Upgrades tab sells each ride a better drive, show lighting or a second loading gate, once.',
      'help.track.t': 'Roller coasters and track',
      'help.track.x': 'Roller coasters and the other track rides are built piece by piece in the construction window or placed from a ready design. Track may also run below ground: a cutting or a tunnel is offered wherever the land allows, and the construction window can switch on the underground view. Test a new layout before opening it: while the test train runs, the Track and test results tab draws its speed, height and g-forces, then lists what was measured; excitement, intensity and nausea follow from that. The Operation tab sets how fast the lift chains pull, how fast a shuttle is launched and the speed boosters push a train up to; each changes the ride, so test it again afterwards. Have mechanics inspect coasters regularly: the brakes of a ride whose inspection is long overdue, or that is badly worn, may fail, and a message warns you before they do. When a ride breaks down, its window says what failed and what that means for the riders. A photo point on a coaster or flume sells riders their picture at the exit. Follow train, under the picture of a tracked ride, keeps the main view on a train until you press Esc or move the map.',
      'help.prices.t': 'Money',
      'help.prices.x': 'Set the gate ticket in the park window (K) and ride tickets in each ride window; guests refuse what they find too dear and say so. Stalls earn on food, drink and souvenirs. The finance window (F) shows the ledger and the loan: interest is due every week, and a park that stays overdrawn is declared insolvent. When a month\'s wages and running costs exceed its income and the cash would not last a year at that rate, a message and the chip "Costs exceed income" say so; the finance window tells how many months the cash will last. A rich park can spend on ride upgrades and on landmarks (the last tab of the scenery window), which lift the park rating.',
      'help.staff.t': 'Staff',
      'help.staff.x': 'Handymen sweep litter, empty bins and water gardens; mechanics inspect and repair rides; guards stop vandals; entertainers cheer up waiting guests. In the staff window press Hire and click the footpath where the new member is to start. Give them a patrol zone if they wander too far; the window can show all patrol zones at once, one colour per member. Grass on the lawns grows long over the months, and long grass beside the paths lowers the park rating; handymen mow the lawns when there is no litter to sweep. Each handyman\'s duties (sweeping, mowing, emptying bins and the rest) can be switched on and off in his window. Entertainers wear one of nine costumes, chosen in their window, and the staff window sets the costume of new hires. If dismissing a handyman would leave paths in nobody\'s patrol zone, the dismiss dialog says how many.',
      'help.research.t': 'Research',
      'help.research.x': 'New rides, stalls and scenery are invented over time. In the research window (I) choose how much to spend each month and which kinds of invention you want first. Track features are researched too, under roller coasters: banked track, steep slopes, climbing turns, helices, vertical loops, half loops, corkscrews, boosters and more. A piece of track that needs a feature not yet invented is greyed in the construction window and says so, and a ready design that uses one is not offered yet. A ride type always brings its own speciality: once the looping coaster is invented, its loops can be built. Early scenarios start without the inversions, later ones with nearly everything.',
      'help.families.t': 'Kinds of rides',
      'help.families.x': 'Besides the classic coasters, there are coasters whose cars hang below the rail (they need room underneath and stand on gallows supports beside the track), a swinging coaster whose cars swing out in the turns, a coaster ridden standing up, little cars that rattle through a dark old house, and a chairlift whose cable never stops: guests step on and off while it moves, and it may have up to four stations. Many flat rides have their own modes in the Operation tab; the wilder the mode, the more exciting and the more intense. The chairlift\'s cable speed is set in its Operation tab: faster carries more guests a month. On a go-kart track the karts can race: choose races or free laps in the Operation tab while the track is closed. In a race all karts start together from the grid, faster karts overtake in the other lane, and the Races tab shows who leads. A T-shirt stall changes the shirt of whoever buys one, and souvenirs are carried round the park.',
      'help.goal.t': 'Objective',
      'help.goal.x': 'Every scenario has an objective and usually a deadline; the status bar shows the first goal still open and the months left, and the Objective tab of the park window all of it. Completing scenarios unlocks harder ones. After winning you may keep playing. Some management parks ask for several figures at once (guests, happiness, a month\'s profit, the loan paid off ...), all judged at the end of the deadline month; the picker lists what is wrong with such a park, and putting that right is the way to win.',
      'help.alerts.t': 'Messages and warnings',
      'help.alerts.x': 'The newest message appears above the status bar; click it to go to the place it is about, or open the bell for the earlier ones. A coloured chip at the end of the status bar means something needs you now: an overdrawn account, a broken ride that no mechanic is coming to, lost guests or dirty paths. Click the chip to deal with it. When something cannot be done, the reason appears beside the pointer. The meter beside the rating in the status bar shows the park rating at a glance; click it for the Park rating tab. The weather in the status bar opens the forecast for the next five days and what it means for the park.',
      'help.saving.t': 'Saving',
      'help.saving.x': 'The game saves itself every month and when you close the page (the options set how often, or switch it off); Continue on the title screen picks up from there. Use the game menu (top left) to save under a name, load, or export a park to a file. Ctrl+S saves quickly. Each save keeps a small picture of the park with its cash, guests and rating, shown in the list of saves. Saves of Lift Hill Tycoon, another park game (.lhtsave files), cannot be opened here; saves of Skyrail, the game this one grew from, load as they are.',
      'hint.title': 'First steps {n} / {all}', 'hint.next': 'Next', 'hint.finish': 'Done', 'hint.off': 'Do not show tips', 'hint.close': 'Hide', 'hint.toggle': 'Show first-steps tips in new scenarios',
      'hint.look': 'Welcome! Drag with the right mouse button to look around, turn the view with Q and E, zoom with the wheel. Your park is the land inside the white posts behind the gate.',
      'hint.path': 'Guests need footpaths. Press P and drag a street from the path behind the gate into the park.',
      'hint.ride': 'Now a ride: press N, pick one of the gentle rides and place it beside your street, a tile or two away.',
      'hint.huts': 'Give the ride an entrance and an exit (buttons in its window). Join the exit to the street with a footpath and lead a queue line from the street to the entrance.',
      'hint.open': 'Open the ride with the green light in its window. Rides only earn while they are open.',
      'hint.fee': 'Check your prices: the gate ticket is in the park window (K), ride tickets in each ride window. A new park is worth little, so start low and raise prices as it grows.',
      'hint.stall': 'Hungry and thirsty guests leave. Build a food stall, a drink stall and a restroom from the ride menu.',
      'hint.staff': 'Hire a handyman to keep the paths clean and the lawns mown, and a mechanic to look after the rides. Put bins and benches along the street; a growing park needs a second handyman.',
      'hint.research': 'Research invents new rides, stalls and track features while you build. Open the research window (I) to choose how much it may cost each month; a piece of track that is greyed out needs a feature that is still to come.',
      'hint.goal': 'Your objective and its deadline are on the Objective tab of the park window. More rides bring more guests; the Park rating tab says what holds the rating down. Good luck!',
    },
    zh: {
      'scn.ui.newGame': '新游戏', 'scn.ui.load': '读取存档', 'scn.ui.sandbox': '沙盒模式', 'scn.ui.help': '玩法说明',
      'scn.ui.continueTip': '从最近的存档或自动存档继续',
      'scn.ui.back': '返回', 'scn.ui.pick': '选择剧本', 'scn.ui.progress': '已完成 {n} / {all}', 'scn.ui.cheatAll': '金手指：已解锁全部剧本', 'scn.ui.cheatNone': '全部剧本本来就已解锁',
      'scn.ui.start': '开始', 'scn.ui.best': '已完成 · 最高分 {n}',
      'scn.ui.building': '正在建造乐园…', 'scn.ui.newLayout': '开始：新布局', 'scn.ui.sameLayout': '再玩布局 {n}', 'scn.ui.sameLayoutTip': '和上次一样的乐园，从第一天开始',
      'scn.menu.restartSame': '重新开始：相同布局', 'scn.menu.restartNew': '重新开始：新布局', 'scn.menu.confirmRestartNew': '要在一座新建的乐园里重新开始这个剧本吗？未保存的进度将会丢失。',
      'scn.fact.landP': '{style}，土地每格 {price}',
      'scn.fact.rights': '建造权', 'scn.fact.rightsV': '乐园旁有售，每格 {price}',
      'scn.sb.g.happiness': '快乐度 {cur}% / {n}%', 'scn.sb.g.profitRun': '{cur} / {n} 个月', 'scn.sb.g.profitMonth': '利润 {cur} / {n}', 'scn.sb.g.profitTotal': '利润 {cur} / {n}',
      'scn.ui.lockedTag': '未解锁',
      'scn.ui.needs1': '尚未解锁。再完成 1 个剧本即可开放。',
      'scn.ui.needs': '尚未解锁。再完成 {n} 个剧本即可开放。',
      'scn.ui.needsTry': '任何已开放的剧本都算数：不妨试试{name}。',
      'scn.ui.noSaves': '还没有保存过的乐园。',
      'scn.ui.import': '从文件读取…', 'scn.ui.letsGo': '开门迎客', 'scn.ui.comma': '、',
      'scn.ui.sandboxNote': '没有目标的自由乐园。选一种地貌，开始建造。',
      'scn.sb.style': '地貌', 'scn.sb.unlock': '开局即解锁全部研发成果',
      'scn.style.classic': '起伏的园地', 'scn.style.plains': '平原', 'scn.style.hills': '丘陵', 'scn.style.lakeland': '湖区',
      'scn.style.river': '河谷', 'scn.style.mesa': '桌状山', 'scn.style.island': '海岛', 'scn.style.coast': '海岸',
      'scn.style.bowl': '盆地', 'scn.style.forest': '森林',
      'scn.pricing.both': '大门门票和设施门票', 'scn.pricing.gate': '只收大门门票，设施免费', 'scn.pricing.rides': '免费入园，按次付费',
      'scn.climate.temperate': '温和', 'scn.climate.warm': '温暖', 'scn.climate.dry': '干热', 'scn.climate.wet': '多雨', 'scn.climate.cold': '寒冷',
      'scn.fact.cash': '起始资金', 'scn.fact.loan': '银行贷款', 'scn.fact.loanMax': '最多 {max}，年息 {rate}%', 'scn.fact.loanOwed': '已欠 {n}，上限 {max}，年息 {rate}%',
      'scn.fact.pricing': '收费方式', 'scn.fact.land': '地貌', 'scn.fact.landV': '{style}，{n} × {n}，地价每格 {price}',
      'scn.fact.climate': '气候', 'scn.fact.start': '开局', 'scn.fact.prebuilt': '已有一座乐园',
      'scn.res.wonT': '剧本完成', 'scn.res.lostT': '剧本失败',
      'scn.res.won': '目标达成！', 'scn.res.lost': '目标失败',
      'scn.res.months': '经营月数', 'scn.res.guests': '园内游客', 'scn.res.rating': '乐园评价', 'scn.res.value': '乐园价值',
      'scn.res.company': '公司价值', 'scn.res.admissions': '累计入园人次', 'scn.res.score': '得分', 'scn.res.best': '最高分',
      'scn.res.unlocked': '解锁了新剧本：{list}',
      'scn.res.wonNote': '乐园是你的了：想玩多久就玩多久。',
      'scn.res.lostNote': '你可以继续经营这座乐园，但该剧本不会算作完成。',
      'scn.res.keep': '继续游玩',
      'scn.menu.tab': '剧本', 'scn.menu.brief': '剧本简介', 'scn.menu.restart': '重新开始剧本', 'scn.menu.quit': '退出到标题画面',
      'scn.sb.goal': '{cur} / {n}', 'scn.sb.met': '目标已达成', 'scn.sb.left': ' · 剩 {n} 个月', 'scn.sb.tip': '点击查看目标',
      'scn.sb.g.guests': '游客 {cur} / {n}', 'scn.sb.g.guestsNow': '游客 {cur} / {n}', 'scn.sb.g.rating': '评价 {cur} / {n}', 'scn.sb.g.ratingNow': '评价 {cur} / {n}',
      'scn.sb.g.value': '价值 {cur} / {n}', 'scn.sb.g.loan': '贷款 {cur}', 'scn.sb.g.coasters': '过山车 {cur} / {n}', 'scn.sb.g.coastersD': '过山车 {cur} / {n}',
      'scn.sb.g.rideIncome': '设施收入 {cur} / {n}', 'scn.sb.g.streak': '已连续 {cur} / {n} 个月',
      'scn.menu.other': '开始别的游戏', 'scn.menu.newGame': '选择剧本…', 'scn.menu.newSandbox': '新建沙盒…',
      'scn.menu.otherNote': '以上操作都会离开当前乐园。如果还想回来，请先存档。',
      'help.key.rotate': '旋转正在放置的物件（设施、商店、景观、高架步道）',
      'scn.menu.confirmRestart': '要从头重新开始这个剧本吗？未保存的进度将会丢失。',
      'help.controls.t': '观察乐园',
      'help.controls.x': '按住鼠标右键拖动（在空地上也可用左键）移动视角；方向键或 W A S D 滚动。滚轮或 + - 缩放，Q 和 E 旋转视角；在触控板上，双指滑动移动视角，捏合缩放；触摸屏也一样（没有使用工具时单指即可移动）。空格暂停，1 到 4 调节速度。按 Esc 或单击右键可收起当前工具并关闭它的窗口；使用步道或景观工具时，在步道或景观上单击右键则是拆除它。地图按钮提供全景：点击即可跳转。眼睛按钮（V）可以在建造时把东西设为半透明或隐藏，各有按键：5 景观，6 游乐设施，7 支架，8 游客；9 显示地面高度，G 显示网格，0 显示地下，Shift+O 显示乐园拥有的土地，Shift+P 和 Shift+Y 分别显示步道和轨道的高度。在游戏菜单的选项里，可以选择用公制或英制显示速度、长度和温度。',
      'help.land.t': '地形与水面',
      'help.land.x': '大门后面的起始场地是平整的，可以直接建造。其他地方请打开地形改造窗口（L）：点击把地面升高一级，按住 Shift 点击则降低一级，“整平”模式可以为设施平整出一块场地。水只能蓄在洼地里：先把地面挖低，再在里面升高水位。推土机（B）可清除景观、步道和步道物件，松开鼠标之前会显示返还金额。标为待售的土地可以用“购买土地”工具买下。有些乐园旁还出售比土地便宜的建造权：在这样的格子上，乐园可以在地面上方（高架步道、支架上的轨道）或地下（隧道）建造，但不能建在地面上，也不能改造地形。建造权也用同一个工具购买；按 Shift+O 可以查看乐园拥有哪些土地、在哪里持有建造权。',
      'help.paths.t': '步道',
      'help.paths.x': '游客只在步道上行走。选择步道工具（P），从大门后面那段路开始拖动铺设。步道会自动爬坡。长椅、垃圾桶和路灯也在同一个窗口里，还有指示牌：指路牌把从这里看不到的设施告诉每位路过的游客，也给迷路的游客指路；排队道尽头的排队时间牌让游客在排队之前就知道要等多久；立在步道某一侧的禁止通行牌让游客不能从那一侧走过去，这段路就成了单行道（员工不受限制）。“架高”模式按指定高度铺路：拖动可一次铺出一整段桥或坡道，低于地面时就成了路堑，再深则是隧道，可从上面的东西底下穿过。新铺的步道穿过栅栏时，栅栏会被移除；只有拱门和门洞可以横跨步道。在步道上单击右键可拆除这一格。',
      'help.rides.t': '建造游乐设施',
      'help.rides.x': '打开设施菜单（N），选一种设施，放在比较平整的地面上。然后在紧贴设施的格子上放置入口和出口，用步道把出口连到主路，再从主路铺一条排队道通到入口。在设施窗口里用信号灯开放它。发生事故的设施会一直关闭，直到你在它的窗口里付费重建。设施会逐月磨损：故障增多、游客减少、运营成本上升，翻新之后才会恢复（“维护”页）。“运营”页决定设施怎样运行：等多久凑够一车人，许多设施还可选温和、标准或狂野模式。设施与商店列表把它们放在一张表里比较，点击表头即可排序。有多座站台的小火车或单轨列车可以把游客送到大型乐园的另一头：给每座站台都放上入口和出口（在另一座站台旁放置即可增设）。想去的设施或商店很远，或者要从乐园深处回家，而附近有站台、目的地附近也有站台时，游客就会坐车过去；每趟只买一次票，线路越长，这张票越值钱。线路长就多开几列车（“运营”页）。“升级”页可以给每项设施各买一次更好的驱动、演出灯光或第二个上客口。',
      'help.track.t': '过山车与轨道设施',
      'help.track.x': '过山车等轨道设施可以在施工窗口里一段一段搭建，也可以直接放置现成设计。轨道还可以钻入地下：只要地形允许，就能建成路堑或隧道，施工窗口里有地下视图的开关。新线路开放前请先测试：试车列车运行时，“轨道与测试结果”页会画出它的速度、高度和受力曲线，跑完后列出测得的数据，兴奋度、强度和眩晕度都由此得出。“运营”页可以设置提升链的速度、穿梭过山车的弹射速度，以及加速段把列车推到的速度；每项改动都会改变设施的表现，改完请重新测试。要让机械师定期检查过山车：检查严重逾期或磨损严重的设施，刹车可能失灵，失灵之前会有消息提醒你。设施出故障时，它的窗口会说明哪里坏了、对乘客意味着什么。过山车或水道上的拍照点会在出口向乘客出售抓拍照片。轨道设施画面下方的“跟随列车”让主视图一直跟着一列车走，按 Esc 或移动地图即停止。',
      'help.prices.t': '资金',
      'help.prices.x': '大门门票在乐园窗口（K）里设置，设施门票在各设施窗口里设置；游客嫌贵会拒绝并说出来。商店靠食物、饮料和纪念品赚钱。财务窗口（F）显示账目和贷款：利息每周结算，长期透支的乐园会被宣告破产。某个月的工资和运营成本超过收入、照此下去现金撑不过一年时，会有消息和“入不敷出”提示；财务窗口会告诉你现金还能撑几个月。富裕的乐园可以把钱花在设施升级和地标上（景观窗口的最后一页），地标能提高乐园评价。',
      'help.staff.t': '员工',
      'help.staff.x': '清洁工清扫垃圾、清空垃圾桶并给花坛浇水；机械师检查和修理设施；保安阻止破坏行为；演员让排队的游客开心。在员工窗口里点“雇用”，再点击新员工上岗的那格步道。如果他们走得太远，可以给他们划定巡逻区域；窗口里还能同时显示所有巡逻区域，每人一种颜色。草坪上的草会逐月长高，步道旁的长草会拉低乐园评价；清洁工在没有垃圾可扫时会去修剪草坪。每名清洁工的工作内容（清扫、修剪草坪、清空垃圾桶等）都可以在他的窗口里逐项开关。演员可以穿九种表演服装之一，在各自的窗口里挑选；员工窗口还能设定新演员的服装。如果解雇某名清洁工会让一些步道不在任何人的巡逻区域内，解雇对话框会告诉你有几格。',
      'help.research.t': '研发',
      'help.research.x': '新的设施、商店和景观会随时间研发出来。在研发窗口（I）里选择每月投入多少，以及优先研发哪些类别。轨道技术也要研发，归在过山车类别下：倾斜轨道、陡坡、爬升弯道、螺旋盘道、垂直回环、半回环、螺旋翻滚、加速段等等。需要尚未研发的技术的轨道段在施工窗口里显示为灰色并注明原因，用到这类技术的现成设计也暂不提供。设施类型总会自带它的拿手技术：一旦研发出回环过山车，就能建它的回环。前期剧本开局没有翻转类技术，后期剧本几乎什么都有。',
      'help.families.t': '设施种类',
      'help.families.x': '除了经典的过山车，还有车厢吊在轨道下方的过山车（下方要留出空间，由轨道旁的门形支架撑起）、转弯时车厢向外荡出的摆动过山车、站着乘坐的过山车、咔嗒咔嗒穿过黑漆漆老房子的小车，以及缆索从不停歇的吊椅：游客在它行进中上下，最多可以设四个站台。许多平地设施在“运营”页里有各自的模式；模式越疯狂，兴奋度和强度就越高。吊椅的缆索速度在它的“运营”页里设置：越快，每月运送的游客越多。卡丁车道上的卡丁车可以比赛：在赛道关闭时，到“运营”页里选择比赛或自由跑圈。比赛时所有卡丁车从发车格一起出发，快车会从另一条车道超车，“比赛”页显示谁在领先。T恤摊会换掉买家的上衣颜色，纪念品则会被游客带着逛遍乐园。',
      'help.goal.t': '目标',
      'help.goal.x': '每个剧本都有目标，通常还有期限；状态栏显示尚未达成的首个目标和剩余月数，乐园窗口的“目标”页显示全部进度。完成剧本会解锁更难的剧本。获胜之后可以继续游玩。有些经营乐园要求同时达成几项指标（游客数、快乐度、单月利润、还清贷款……），在期限月结束时一并评判；剧本列表会写明这座乐园出了什么问题，把问题解决好就是取胜之道。',
      'help.alerts.t': '消息与警示',
      'help.alerts.x': '最新的消息会显示在状态栏上方；点击它可前往事发地点，更早的消息在铃铛按钮里。状态栏末尾出现彩色标签，表示有事需要你立刻处理：资金透支、设施故障却没有机械师前往、游客迷路或步道脏乱。点击标签即可处理。操作无法执行时，原因会显示在指针旁边。状态栏里评价旁边的计量条让你一眼看出乐园评价，点击它可打开“乐园评价”页。点击状态栏里的天气，可以查看未来五天的预报以及它对乐园的影响。',
      'help.saving.t': '存档',
      'help.saving.x': '游戏每个月以及关闭页面时都会自动保存（可在选项中调整间隔或关闭）；标题画面的“继续游戏”会从那里接着玩。通过左上角的游戏菜单可以命名保存、读取，或把乐园导出为文件。Ctrl+S 快速保存。每份存档都附有一张乐园的小图，以及当时的资金、游客数和评价，显示在存档列表里。另一款乐园游戏 Lift Hill Tycoon 的存档（.lhtsave 文件）无法在这里打开；本游戏前身的存档可以照常读取。',
      'hint.title': '入门指引 {n} / {all}', 'hint.next': '下一条', 'hint.finish': '完成', 'hint.off': '不再显示提示', 'hint.close': '隐藏', 'hint.toggle': '在新剧本中显示入门指引',
      'hint.look': '欢迎！按住鼠标右键拖动来环顾四周，用 Q 和 E 旋转视角，滚轮缩放。大门后面白色界桩以内的土地就是你的乐园。',
      'hint.path': '游客需要步道。按 P，从大门后面的那段路拖出一条通往园内的主路。',
      'hint.ride': '现在建一座设施：按 N，选一种温和设施，放在主路旁边，隔开一两格。',
      'hint.huts': '给设施放上入口和出口（按钮在它的窗口里）。用步道把出口连到主路，再从主路铺一条排队道通到入口。',
      'hint.open': '在设施窗口里点绿灯开放它。设施只有开放时才赚钱。',
      'hint.fee': '检查一下价格：大门门票在乐园窗口（K），设施门票在各设施窗口。新乐园还不值钱，先定低价，随着乐园成长再涨价。',
      'hint.stall': '又饿又渴的游客会离开。在设施菜单里建一个食品摊、一个饮料摊和一间洗手间。',
      'hint.staff': '雇一名清洁工保持步道整洁、修剪草坪，再雇一名机械师照看设施。沿主路摆上垃圾桶和长椅；乐园变大后要再雇一名清洁工。',
      'hint.research': '你在建造的同时，研发会带来新的设施、商店和轨道技术。打开研发窗口（I）选择每月投入多少；显示为灰色的轨道段需要的技术还在研发中。',
      'hint.goal': '你的目标和期限在乐园窗口的“目标”页。设施越多，游客越多；“乐园评价”页会告诉你是什么拖累了评价。祝你好运！',
    },
  });
})();
