// 86-syswin.ui.js -- built-in windows: game menu (game / save and load /
// options / keyboard), view options and message history; the shortcut list
// shared with the help pages; the stock advisor warnings. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, UI = G.ui, h = UI.h, W = G.w, R = G.render;

  // -------------------------------------------------------- file export/import
  /** Download the current game as a JSON file. */
  UI.exportSave = function () {
    var text = G.save.serialize();
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var c = G.state.clock;
    var name = (G.park.name().replace(/[^\w一-鿿-]+/g, '_') || 'park') + '-y' + c.year + 'm' + (c.month + 1) + '.twinrails.json';
    var a = h('a', { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    UI.toast('menu.exported', { kind: 'good', params: { name: name } });
  };
  /** Ask for a save file and load it. */
  UI.importSave = function () {
    // (.lhtsave: Lift Hill Tycoon's files can be picked, so that loading one says what it is)
    var inp = h('input', { type: 'file', accept: '.json,.lhtsave,application/json' });
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var r = G.save.load(String(rd.result));
        if (r.ok) { UI.toast('menu.loaded', { kind: 'good' }); if (UI.title.visible) UI.title.hide(); }
        else UI.loadFailed(r);
      };
      rd.onerror = function () { UI.loadFailed(G.fail('save.err.invalid')); };
      rd.readAsText(f);
    });
    inp.click();
  };
  /**
   * Say why a save could not be loaded. A save from a newer version of the
   * game, and a file that is no save at all, get a dialog the player has to
   * dismiss (the game in progress is untouched: G.save.load refuses before
   * it installs anything); the rest is a toast. Returns r.
   */
  UI.loadFailed = function (r) {
    if (!r || r.ok) return r;
    if (G.save.isNewer(r)) UI.alert({ title: 'menu.newer.title', text: function () { return G.tErr(r) + '\n\n' + G.t('menu.newer.kept'); } });
    else if (r.err === 'save.err.invalid') UI.alert({ title: 'menu.invalid.title', text: 'menu.invalid.text' });
    else if (r.err === 'save.err.otherGame') UI.alert({ title: 'menu.other.title', text: function () { return G.tErr(r) + '\n\n' + G.t('menu.newer.kept'); } });
    else UI.toast(r.err, { kind: 'error', params: r.params, top: true });
    return r;
  };

  // ---------------------------------------------------------------- game menu
  /** Map sizes offered wherever a sandbox park is set up (one list, one label format). */
  UI.mapSizeOptions = [
    { value: 48, label: 'menu.size.small' }, { value: 64, label: 'menu.size.medium' },
    { value: 80, label: 'menu.size.big' }, { value: 96, label: 'menu.size.large' },
  ];
  var newOpts = { size: 64, money: true, seed: '' };
  var saveName = '';
  /** Name of a slot as shown to the player (the two automatic slots have fixed names). */
  UI.slotName = function (slot) { return slot === 'auto' ? G.t('menu.autosave') : slot === 'quick' ? G.t('menu.quickslot') : slot; };
  function savedAt(ms) {
    if (!ms) return '';
    try { return new Date(ms).toLocaleString(G.i18n.lang === 'zh' ? 'zh-CN' : 'en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
  }
  /** Local date and time a slot was written ('' when unknown). */
  UI.savedAt = savedAt;
  // ------------------------------------------------------- save thumbnails
  // A save keeps a small picture of the middle of the view (a JPEG data URL,
  // about 5 KB), shown beside the slot in the lists. The picture is made
  // here and handed to G.save as a string: 25-save.js stays DOM-free.
  // (Ported from Lift Hill Tycoon, src/25_shell.js:631-646.)
  var THUMB_W = 160, THUMB_H = 100;
  UI.saveThumb = function () {
    try {
      var src = R.main && R.main.canvas;
      if (!src || !src.width || !src.height || (UI.title && UI.title.visible)) return null;
      var c = document.createElement('canvas');
      c.width = THUMB_W; c.height = THUMB_H;
      var g = c.getContext('2d'), sw = src.width, sh = src.height;
      var ch = Math.min(sh * 0.72, sw * 0.72 * THUMB_H / THUMB_W), cw = ch * THUMB_W / THUMB_H;
      g.imageSmoothingQuality = 'high';
      g.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, THUMB_W, THUMB_H);
      return c.toDataURL('image/jpeg', 0.7);
    } catch (e) { return null; }
  };
  G.save.thumbnail = UI.saveThumb;
  /** The picture of a slot (an element of the given size), or its icon where it has none. */
  UI.slotThumb = function (s, w, hgt) {
    var url = s.thumb ? G.save.thumb(s.slot) : null;
    var box = h('span.slot-thumb', { style: { width: w + 'px', height: hgt + 'px' } });
    if (url) box.appendChild(h('img', { attrs: { src: url, alt: '', draggable: 'false' } }));
    else box.appendChild(G.icons.el(s.slot === 'auto' ? 'calendar' : s.slot === 'quick' ? 'fast' : 'save', 18));
    return box;
  };
  /** What a slot says about its park: "$12,000 · 340 guests · rating 612" ('' for an old slot). */
  UI.slotSummary = function (s) {
    if (s.cash === undefined || s.cash === null) return '';
    return G.t('menu.slotSum', { cash: G.fmt.money(s.cash, { whole: true }), guests: G.fmt.int(s.guests || 0), rating: s.rating || 0 });
  };
  function sizeText(bytes) { return bytes >= 1048576 ? G.fmt.num(bytes / 1048576, 1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB'; }
  function inGame() { return !UI.title.visible; }

  function buildGameTab(body) {
    body.appendChild(W.group('menu.newGame',
      W.row(W.label('menu.mapSize'), W.spacer(), W.dropdown({
        options: UI.mapSizeOptions, width: 170,
        get: function () { return newOpts.size; }, set: function (v) { newOpts.size = v; },
      })),
      W.row(W.label('menu.seed'), W.spacer(), W.textInput({
        width: 170, placeholder: 'menu.seedRandom', maxLength: 9,
        get: function () { return newOpts.seed; }, set: function (v) { newOpts.seed = v.replace(/[^\d]/g, ''); },
      })),
      W.toggle({ label: 'menu.money', get: function () { return newOpts.money; }, set: function (v) { newOpts.money = v; } }),
      W.row(W.spacer(), W.button({
        label: 'menu.start', icon: 'play', primary: true,
        onClick: function () {
          UI.confirm({
            text: 'menu.confirmNew',
            onYes: function () {
              UI.title.api.startSandbox({ size: newOpts.size, noMoney: !newOpts.money, seed: newOpts.seed ? Number(newOpts.seed) : undefined });
              UI.closeWindow('sys.menu');
            },
          });
        },
      }))));
    body.appendChild(W.row(W.button({
      label: 'menu.toTitle', icon: 'door',
      onClick: function () { UI.confirm({ text: 'menu.confirmTitle', onYes: function () { UI.title.show(); } }); },
    })));
  }

  // A save the player asked for: compressed over the next frames (G.save.toSlotSoon), with a
  // "Saving" note until the slot is written and the usual one after it.
  function saveSoon(name, opts, onOk, top) {
    var r = G.save.toSlotSoon(name, opts, function (r) {
      if (r.ok) { if (onOk) onOk(); UI.toast('menu.saved', { kind: 'good', params: { name: UI.slotName(name) }, slot: 'save' }); return; }
      UI.dropToast('save');         // (the "Saving" note must not stay up beside the reason)
      if (top) UI.toast(r.err, { kind: 'error', params: r.params, top: true });
      else UI.toastResult(r);
    });
    if (r.pending) UI.toast('menu.saving', { params: { name: UI.slotName(name) }, slot: 'save', ms: 8000 });
  }

  /**
   * Load a slot in two tasks: the slot is read and uncompressed now, and the
   * park is put in place after the next frame (a big park took one frame of
   * up to 270 ms on a slow machine in one go). done(r) gets load()'s result.
   */
  // While a load is pending the park being left can no longer be saved (G.save.suspended): an
  // autosave of it started in the frame between the two halves would be written to its slot after
  // the new park is in place. A second load asked for meanwhile (a double click) is ignored.
  var loading = false;
  UI.loadSoon = function (slot, done) {
    if (loading) return;
    var text = G.save.slotText(slot);
    if (text === null) { done(G.fail('save.err.missing')); return; }
    loading = true;
    var wasSuspended = G.save.suspended;
    G.save.suspended = true;
    UI.toast('menu.loading', { slot: 'load', ms: 4000 });
    requestAnimationFrame(function () { setTimeout(function () {
      loading = false;
      G.save.suspended = wasSuspended;
      var r = G.save.load(text);
      if (!r.ok) UI.dropToast('load');
      done(r);
    }, 0); });
  };
  /** True while UI.loadSoon has a park still to put in place. */
  UI.loadPending = function () { return loading; };

  function buildSaveTab(body, win) {
    var slots = [], sel = null;       // sel: slot name
    function reload() {
      slots = G.save.slots();
      if (sel !== null && !slots.some(function (s) { return s.slot === sel; })) sel = null;
    }
    function selected() { for (var i = 0; i < slots.length; i++) if (slots[i].slot === sel) return slots[i]; return null; }
    reload();
    var off = G.events.on('saved', reload);
    win.onDestroy(function () { G.events.off('saved', off); });

    function save(name) {
      saveSoon(name, { thumb: UI.saveThumb() }, function () { sel = name; });
    }
    function saveNow() {
      if (!inGame()) return;
      var name = saveName || G.park.name() || G.t('menu.defaultSlot');
      if (G.save.hasSlot(name)) UI.confirm({ text: 'menu.confirmOverwrite', params: { name: UI.slotName(name) }, yes: 'menu.overwrite', onYes: function () { save(name); } });
      else save(name);
    }
    body.appendChild(W.group('menu.saveGroup',
      W.row(
        W.textInput({
          width: 190, maxLength: 24, placeholder: function () { return G.park.name() || G.t('menu.defaultSlot'); },
          get: function () { return saveName; }, set: function (v) { saveName = v.trim(); },
          onEnter: saveNow,           // Enter in the name box saves
        }),
        W.spacer(),
        W.button({ label: 'menu.save', icon: 'save', primary: true, disabled: function () { return !inGame(); }, onClick: saveNow })),
      h('div.w-note', { text: G.t('menu.saveNote', { key: G.keys.display('Ctrl+s') }) }),
      // a browser that blocks storage keeps saves only until the page closes
      G.platform.storage.volatile ? h('div.w-error', { text: G.t('menu.volatile') }) : null));

    body.appendChild(W.group('menu.slots',
      W.list({
        height: 168, rowH: 52, empty: 'menu.noSaves',
        count: function () { return slots.length; },
        row: function (i, el) {
          var s = slots[i], sig = s.slot + '|' + s.tick + '|' + s.at + '|' + G.i18n.lang + '|' + G.prefs.get('money') + '|' + G.prefs.get('date');
          if (el._sig === sig) return;
          el._sig = sig;
          UI.clear(el);
          el.classList.add('slot-row');
          var sum = UI.slotSummary(s);
          el.appendChild(UI.slotThumb(s, 64, 40));
          el.appendChild(h('div.slot-text', null,
            h('div.slot-line', null,
              h('span.slot-icon', null, G.icons.el(s.slot === 'auto' ? 'calendar' : s.slot === 'quick' ? 'fast' : 'save', 14)),
              h('span.slot-name.ell', { text: UI.slotName(s.slot) }), h('span.slot-date', { text: G.fmt.date(s) })),
            h('div.slot-line.slot-sub', null,
              h('span.slot-park.ell', { text: s.park || G.t('park.defaultName') }),
              // (when it was saved is in the tip: beside the park's name it left the name no room)
              h('span', { style: { flex: 'none' }, text: sizeText(s.bytes || 0) })),
            sum ? h('div.slot-line.slot-sub', null, h('span.slot-park.ell', { text: sum })) : null));
          el._tip = function () { return G.t('menu.slotTip', { name: UI.slotName(s.slot), park: s.park || G.t('park.defaultName'), date: G.fmt.date(s), at: savedAt(s.at) }) + (sum ? '\n' + sum : ''); };
        },
        selected: function (i) { return slots[i].slot === sel; },
        // Picking a saved park of your own also puts its name in the box, ready to save over it.
        onClick: function (i) { sel = slots[i].slot; if (sel !== 'auto' && sel !== 'quick') saveName = sel; },
      }),
      W.row(
        W.button({
          label: 'menu.load', icon: 'load', primary: true, disabled: function () { return !selected(); },
          onClick: function () {
            var s = selected();
            function load() {
              UI.loadSoon(s.slot, function (r) {
                if (r.ok) { UI.toast('menu.loaded', { kind: 'good', slot: 'load' }); if (UI.title.visible) UI.title.hide(); } else UI.loadFailed(r);
              });
            }
            if (inGame()) UI.confirm({ text: 'menu.confirmLoad', params: { name: UI.slotName(s.slot) }, yes: 'menu.load', onYes: load }); else load();
          },
        }),
        W.spacer(),
        W.button({
          label: 'menu.delete', icon: 'trash', danger: true, disabled: function () { return !selected(); },
          onClick: function () {
            var s = selected();
            UI.confirm({ text: 'menu.confirmDelete', params: { name: UI.slotName(s.slot) }, yes: 'menu.delete', danger: true, onYes: function () { G.save.deleteSlot(s.slot); } });
          },
        }))));

    body.appendChild(W.group('menu.files',
      W.row(W.button({ label: 'menu.export', icon: 'down', disabled: function () { return !inGame(); }, onClick: UI.exportSave }),
        W.button({ label: 'menu.import', icon: 'up', onClick: UI.importSave })),
      h('div.w-note', { text: G.t('menu.filesNote') })));
  }

  // Options. Everything here is a setting of the player, kept in the browser
  // apart from the saves: G.prefs (one key), and the older single keys for
  // language, autosave on / off, edge scrolling and the trackpad.
  var SAMPLE_DATE = { day: 7, month: 2, year: 1 };
  function prefToggle(name, label, tip) {
    var el = W.toggle({ label: label, tip: tip, get: function () { return !!G.prefs.get(name); }, set: function (v) { G.prefs.set(name, !!v); } });
    el.setAttribute('data-opt', name);
    return el;
  }
  function optRow(id, label, control, tip) {
    var row = W.row(W.label(label), W.spacer(), control);
    row.setAttribute('data-opt', id);
    return tip ? W.tip(row, tip) : row;
  }
  // The look of the game: two independent axes, switched at once (no
  // reload) and kept in G.prefs ('skin.art', 'skin.shell'), and three
  // presets over them (docs/fusion/PLAN.md section 4): Classic (pixel world,
  // bevelled windows), Modern (flat world, rounded windows) and Mixed (any
  // other pair, chosen with the two rows below the preset).
  var SKIN_PRESETS = { classic: ['classic', 'classic'], modern: ['flat', 'modern'] };
  function skinPreset() {
    var a = G.skins ? G.skins.id() : 'flat', s = G.shellSkin ? G.shellSkin.id() : 'modern';
    for (var p in SKIN_PRESETS) if (SKIN_PRESETS[p][0] === a && SKIN_PRESETS[p][1] === s) return p;
    return 'mixed';
  }
  /**
   * Apply a preset: 'classic', 'modern' or 'mixed' (from a pure preset,
   * Mixed takes the classic world inside the modern windows).
   */
  UI.setSkinPreset = function (p) {
    if (p === 'mixed') {
      if (skinPreset() !== 'mixed') { G.skins.set('classic'); G.shellSkin.set('modern'); }
      return skinPreset();
    }
    var pair = SKIN_PRESETS[p];
    if (!pair) return skinPreset();
    // the world first: the shell switch rebuilds every window, which then shows both
    G.skins.set(pair[0]);
    G.shellSkin.set(pair[1]);
    return skinPreset();
  };
  UI.skinPreset = skinPreset;
  function buildLookGroup() {
    if (!G.skins || !G.shellSkin) return null;
    var label = function (key) { return function () { return G.t(key); }; };
    return W.group('menu.opt.look',
      optRow('skinPreset', 'menu.skinPreset', W.dropdown({
        width: 170,
        options: ['classic', 'modern', 'mixed'].map(function (p) { return { value: p, label: 'menu.skin.' + p }; }),
        get: skinPreset, set: UI.setSkinPreset,
      }), 'menu.skinPresetTip'),
      optRow('skinArt', 'menu.skinArt', W.dropdown({
        width: 170,
        options: function () { return G.skins.ids().map(function (id) { var d = G.skins.get(id); return { value: id, label: label(d.label) }; }); },
        get: function () { return G.skins.id(); }, set: function (v) { G.skins.set(v); },
      }), 'menu.skinArtTip'),
      optRow('skinShell', 'menu.skinShell', W.dropdown({
        width: 170,
        options: function () { return G.shellSkin.list().map(function (id) { return { value: id, label: label(G.shellSkin.get(id).label) }; }); },
        get: function () { return G.shellSkin.id(); }, set: function (v) { G.shellSkin.set(v); },
      }), 'menu.skinShellTip'));
  }
  function buildOptionsTab(body) {
    var st = G.platform.storage;
    body.appendChild(W.group('menu.opt.game',
      optRow('lang', 'menu.language', W.dropdown({
        options: [{ value: 'en', label: function () { return 'English'; } }, { value: 'zh', label: function () { return '简体中文'; } }],
        get: function () { return G.i18n.lang; }, set: function (v) { G.i18n.setLang(v); },
      })),
      // 0: the game never saves by itself, not on leaving the page either
      optRow('autosave', 'menu.autosaveOpt', W.dropdown({
        width: 170,
        options: [{ value: 1, label: 'menu.autosave.1' }, { value: 3, label: 'menu.autosave.3' }, { value: 12, label: 'menu.autosave.12' }, { value: 0, label: 'menu.autosave.0' }],
        get: function () { return G.save.autosave ? G.prefs.get('autosaveEvery') : 0; },
        set: function (v) {
          G.save.autosave = v > 0;
          st.set('skyrail.autosave', v > 0 ? '1' : '0');
          if (v > 0) G.prefs.set('autosaveEvery', v);
        },
      }), 'menu.autosaveTip'),
      prefToggle('pauseOnBlur', 'menu.pauseOnBlur', 'menu.pauseOnBlurTip'),
      prefToggle('confirmDemolish', 'menu.confirmDemolish', 'menu.confirmDemolishTip'),
      prefToggle('clearScenery', 'menu.clearScenery', 'menu.clearSceneryTip')));
    var look = buildLookGroup();
    if (look) body.appendChild(look);
    var display = W.group('menu.opt.display',
      optRow('date', 'menu.dateStyle', W.dropdown({
        width: 170,
        // each style by example; styles that read alike in this language are offered once
        options: function () {
          var seen = {}, cur = G.prefs.get('date');
          return G.fmt.DATE_STYLES.map(function (s) { return { value: s, text: G.fmt.date(SAMPLE_DATE, s) }; })
            .filter(function (o) { var dup = seen[o.text] && o.value !== cur; seen[o.text] = true; return !dup; })
            .map(function (o) { return { value: o.value, label: function () { return o.text; } }; });
        },
        get: function () { return G.prefs.get('date'); }, set: function (v) { G.prefs.set('date', v); },
      })),
      optRow('money', 'menu.moneyStyle', W.dropdown({
        width: 170,
        options: G.fmt.MONEY_STYLES.map(function (s) { return { value: s, label: function () { return G.fmt.money(123456, { style: s }); } }; }),
        get: function () { return G.prefs.get('money'); }, set: function (v) { G.prefs.set('money', v); },
      }), 'menu.moneyStyleTip'),
      // the crowd's detail (G.render.lowDetail): automatic lowers it only while frames are slow
      optRow('detail', 'menu.detail', W.dropdown({
        width: 170,
        options: [{ value: 'auto', label: 'menu.detail.auto' }, { value: 'full', label: 'menu.detail.full' }, { value: 'low', label: 'menu.detail.low' }],
        get: function () { return G.prefs.get('detail'); }, set: function (v) { G.prefs.set('detail', v); },
      }), 'menu.detailTip'),
      (function () {
        var el = W.toggle({
          label: 'menu.signals', tip: 'menu.signalsTip',
          get: function () { return G.prefs.get('signals') === 'cb'; }, set: function (v) { G.prefs.set('signals', v ? 'cb' : 'default'); },
        });
        el.setAttribute('data-opt', 'signals');
        return el;
      })(),
      document.fullscreenEnabled ? W.toggle({
        label: 'menu.fullscreen', get: function () { return !!document.fullscreenElement; },
        set: function (v) {
          var p = v ? document.documentElement.requestFullscreen() : document.exitFullscreen();
          if (p && p.catch) p.catch(function () { UI.toast('menu.fullscreenNo', { kind: 'error' }); });
        },
      }) : null);
    body.appendChild(display);
    extraRows('display', display);
    body.appendChild(W.group('menu.opt.controls',
      W.toggle({ label: 'menu.edgeScroll', get: function () { return R.opt.edgeScroll; }, set: function (v) { R.setOption('edgeScroll', v); st.set('skyrail.edgeScroll', v ? '1' : '0'); } }),
      optRow('scrollSpeed', 'menu.scrollSpeed', W.slider({
        min: 50, max: 200, step: 25, width: 130,
        get: function () { return Math.round(G.prefs.get('scrollSpeed') * 100); },
        set: function (v) { G.prefs.set('scrollSpeed', v / 100); },
        format: function (v) { return v + '%'; },
      }), 'menu.scrollSpeedTip'),
      W.toggle({ label: 'menu.padPan', tip: 'menu.padPanTip', get: function () { return G.input.padPan; }, set: function (v) { G.input.padPan = !!v; st.set('skyrail.padPan', v ? '1' : '0'); } })));
  }
  // Sound and effects: the master volume and the rows other modules add
  // with G.ui.addOption (the mixer, mute, weather effects).
  function buildSoundTab(body) {
    var more = W.group('menu.opt.sound',
      W.row(W.label('menu.volume'), W.spacer(), W.slider({
        min: 0, max: 100, step: 5, width: 130,
        get: function () { return Math.round((G.audio ? G.audio.volume : 0) * 100); },
        set: function (v) { if (G.audio) G.audio.setVolume(v / 100); },
        format: function (v) { return v + '%'; },
      })));
    body.appendChild(more);
    extraRows('sound', more);
  }
  // The rows other modules added to one group of the menu (UI.addOption).
  function extraRows(tab, group) {
    extraOptions.forEach(function (o) {
      if ((o.tab || 'sound') !== tab) return;
      try {
        var el = o.build();
        if (el) { if (o.id && !el.hasAttribute('data-opt')) el.setAttribute('data-opt', o.id); group.appendChild(el); }
      } catch (e) { G.reportError(e, 'option:' + o.id); }
    });
  }

  // ------------------------------------------------------------ shortcut list
  // Built from what is registered (G.keys), so it is complete by
  // construction: a shortcut's heading comes from its `group`, else from the
  // group of the toolbar button that shows the same key. Keys that only a
  // tool understands are described with G.keys.note.
  var KEY_GROUPS = ['view', 'time', 'build', 'manage', 'system'];
  function keyRow(keys, text) {
    return h('div.key-row', null,
      h('span.key-caps', null, keys.map(function (k) { return typeof k === 'string' && k.charAt(0) === '\u0001' ? h('span.key-sep', { text: k.slice(1) }) : h('kbd.key-cap', { text: k }); })),
      h('span.key-text', { text: text }));
  }
  function caps(s) { return [s.key].concat(s.alt || []).map(G.keys.display); }
  /**
   * The list of every keyboard command, grouped under headings: an element
   * for the game menu and the help pages.
   */
  UI.keyList = function () {
    var box = h('div.key-list'), by = {}, tbGroup = {};
    (UI.toolbar.list ? UI.toolbar.list() : []).forEach(function (b) { if (b.key) tbGroup[String(b.key).toLowerCase()] = b.group || 'build'; });
    G.keys.list().forEach(function (s) {
      if (s.when && !s.when()) return;
      var g = s.group || tbGroup[String(s.key).toLowerCase()] || 'manage';
      if (g === 'info' || g === 'misc') g = 'manage';
      if (g === 'speed') g = 'time';
      if (KEY_GROUPS.indexOf(g) < 0) g = 'manage';
      (by[g] || (by[g] = [])).push(s);
    });
    KEY_GROUPS.forEach(function (g) {
      var rows = [];
      if (g === 'view') {
        rows.push(keyRow(['W', 'A', 'S', 'D', '\u0001' + G.t('key.or'), '←', '↑', '→', '↓'], G.t('key.scroll')));
        rows.push(keyRow([G.t('key.mouseRight')], G.t('key.drag')));
        rows.push(keyRow([G.t('key.mouseWheel')], G.t('key.wheel')));
      }
      (by[g] || []).forEach(function (s) { rows.push(keyRow(caps(s), G.t(s.label || s.id))); });
      if (g === 'system') rows.push(keyRow(['Esc', '\u0001' + G.t('key.or'), G.t('key.mouseRightClick')], G.t('key.cancel')));
      if (!rows.length) return;
      box.appendChild(h('div.key-group', null, h('div.key-head', { text: G.t('key.group.' + g) }), rows));
    });
    var notes = G.keys.notes();
    if (notes.length) {
      box.appendChild(h('div.key-group', null, h('div.key-head', { text: G.t('key.group.tool') }), notes.map(function (n) {
        var keys = (Array.isArray(n.keys) ? n.keys : [n.keys]).map(G.keys.display);
        return keyRow(keys, (n.tool ? G.t(n.tool) + G.t('key.toolSep') : '') + G.t(n.label));
      })));
    }
    return box;
  };

  var menuDef = {
    id: 'sys.menu', title: 'menu.title', icon: 'menu', w: 372, keepAcrossGames: true,
    tabs: [
      { id: 'game', icon: 'park', title: 'menu.tab.game', order: 10, build: buildGameTab },
      { id: 'save', icon: 'save', title: 'menu.tab.save', order: 20, build: buildSaveTab },
      { id: 'options', icon: 'gear', title: 'menu.tab.options', order: 30, build: buildOptionsTab },
      { id: 'sound', icon: 'sound', title: 'menu.tab.sound', order: 35, build: buildSoundTab },
      {
        id: 'keys', icon: 'keyboard', title: 'menu.tab.keys', order: 90,
        build: function (body) {
          var list = UI.keyList();
          list.classList.add('key-scroll');
          body.appendChild(list);
          body.appendChild(h('div.w-note', { text: G.t('app.title') + ' v' + G.VERSION }));
        },
      },
    ],
  };
  var extraOptions = [];
  /**
   * Add a row to the game menu: by default to the "Sound and effects" tab,
   * with `tab: 'display'` to the Display group of the options.
   * @param {object} o {id, order, tab, build() -> HTMLElement}  (build with G.w widgets)
   */
  UI.addOption = function (o) {
    extraOptions = extraOptions.filter(function (e) { return e.id !== o.id; });
    extraOptions.push(o);
    extraOptions.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  };
  /**
   * Add (or replace) a tab of the game menu window.
   * @param {object} tab {id, icon, title, order, build(body, win)}
   *   Built-in tabs: game (10), save (20), options (30), sound (35), keys (90).
   */
  UI.addMenuTab = function (tab) {
    menuDef.tabs = menuDef.tabs.filter(function (t) { return t.id !== tab.id; });
    menuDef.tabs.push(tab);
    menuDef.tabs.sort(function (a, b) { return (a.order || 50) - (b.order || 50); });
    var w = UI.getWindow('sys.menu');
    if (w) w.rebuild();
  };
  UI.openMenu = function (tab) {
    var w = UI.openWindow(menuDef);
    if (tab) w.setTab(tab);
    return w;
  };

  // -------------------------------------------------------------- view options
  // What the eye button offers, all of it through the renderer's own option
  // hooks (G.render.setOption): grid lines, height marks, land ownership,
  // the underground view, and per category of thing "see-through" or
  // "hidden". Supports (the posts under track and raised paths) are a
  // category of their own: their drawers ask R.partAlpha('support').
  // Every option the player reaches for while building has a key; a key of
  // a category steps through shown, see-through and hidden.
  if (R.categories.indexOf('support') < 0) R.categories.splice(R.categories.indexOf('misc') >= 0 ? R.categories.indexOf('misc') : R.categories.length, 0, 'support');
  /**
   * Opacity of a part of an element that has a view category of its own
   * (supports): 0 while that category is hidden, 0.3 while it is
   * see-through, else 1. The drawer multiplies ctx.globalAlpha by it and
   * skips the part at 0.
   */
  R.partAlpha = function (cat) { return R.opt.hide[cat] ? 0 : R.opt.seeThrough[cat] ? 0.3 : 1; };
  // (Shift with a letter no tool reads: a tool's own keys win over the shortcuts, letters in any case)
  var VIEW_KEYS = { grid: 'g', heightMarks: '9', underground: '0', scenery: '5', ride: '6', support: '7', guest: '8', ownership: 'Shift+o', marksTrack: 'Shift+y', marksPath: 'Shift+p' };
  var VIEW_FLAGS = ['grid', 'heightMarks', 'ownership', 'underground'];
  var VIEW_LABEL = { grid: 'view.grid', heightMarks: 'view.heights', ownership: 'view.ownership', underground: 'view.underground' };
  // Height marks on built things (the renderer's R.opt.marksTrack /
  // marksPath, when it has them): offered beside the land's height marks.
  var MARK_FLAGS = ['marksTrack', 'marksPath'];
  var MARK_LABEL = { marksTrack: 'view.marksTrack', marksPath: 'view.marksPath' };
  function markFlags() { return MARK_FLAGS.filter(function (f) { return typeof R.opt[f] === 'boolean'; }); }
  /** 0 shown, 1 see-through, 2 hidden. */
  function catState(c) { return R.opt.hide[c] ? 2 : R.opt.seeThrough[c] ? 1 : 0; }
  function setCat(c, state) {
    R.setOption('seeThrough.' + c, state === 1);
    R.setOption('hide.' + c, state === 2);
  }
  /** True while any view option differs from the plain view. */
  function viewChanged() {
    var i;
    for (i = 0; i < VIEW_FLAGS.length; i++) if (R.opt[VIEW_FLAGS[i]]) return true;
    for (i = 0; i < MARK_FLAGS.length; i++) if (R.opt[MARK_FLAGS[i]] === true) return true;
    for (i = 0; i < R.categories.length; i++) if (catState(R.categories[i])) return true;
    return false;
  }
  /** Back to the plain view: everything shown, no marks. */
  UI.resetViewOptions = function () {
    VIEW_FLAGS.forEach(function (f) { R.setOption(f, false); });
    markFlags().forEach(function (f) { R.setOption(f, false); });
    R.categories.forEach(function (c) { setCat(c, 0); });
  };
  // A key says what it did: the player is looking at the map, not at the window.
  function sayView(label, stateKey) { UI.toast('view.said', { ms: 1400, top: true, slot: 'view', params: { what: { key: label }, state: { key: stateKey } } }); }
  function flagKey(flag) {
    return function () { var on = !R.opt[flag]; R.setOption(flag, on); sayView(VIEW_LABEL[flag] || MARK_LABEL[flag], on ? 'view.state.on' : 'view.state.off'); };
  }
  function catKey(c) {
    return function () { var st = (catState(c) + 1) % 3; setCat(c, st); sayView('view.cat.' + c, 'view.state.' + st); };
  }
  function keyCap(key) { return key ? h('kbd.key-cap.view-key', { text: G.keys.display(key) }) : null; }
  function optToggle(label, path) {
    return W.toggle({ label: label, get: function () { return !!R.getOption(path); }, set: function (v) { R.setOption(path, v); } });
  }
  var viewDef = {
    id: 'sys.view', title: 'view.title', icon: 'eye', w: 316, keepAcrossGames: true,
    build: function (body) {
      var land = W.group('view.terrain');
      VIEW_FLAGS.forEach(function (f) {
        var row = W.row(optToggle(VIEW_LABEL[f], f), W.spacer(), keyCap(VIEW_KEYS[f]));
        row.setAttribute('data-view', f);
        land.appendChild(row);
        if (f === 'heightMarks') {
          markFlags().forEach(function (m) {
            var sub = W.row(optToggle(MARK_LABEL[m], m), W.spacer(), keyCap(VIEW_KEYS[m]));
            sub.classList.add('view-sub');
            sub.setAttribute('data-view', m);
            land.appendChild(sub);
          });
        }
      });
      body.appendChild(land);
      var table = h('div.w-table');
      table.appendChild(h('div.w-table-row.head', null, h('span'), h('span', { text: G.t('view.seeThrough') }), h('span', { text: G.t('view.hide') })));
      // Every category in G.render.categories gets a row; a module adding its
      // own category also registers the string 'view.cat.<name>'.
      R.categories.forEach(function (c) {
        if (c === 'misc') return;
        // one state at a time: switching one column on switches the other off
        var see = W.toggle({ get: function () { return catState(c) === 1; }, set: function (v) { setCat(c, v ? 1 : 0); } });
        var hide = W.toggle({ get: function () { return catState(c) === 2; }, set: function (v) { setCat(c, v ? 2 : 0); } });
        table.appendChild(h('div.w-table-row', { attrs: { 'data-view': c } },
          h('span.view-name', null, h('span', { text: G.t('view.cat.' + c) }), keyCap(VIEW_KEYS[c])), see, hide));
      });
      body.appendChild(W.group('view.objects', table, h('div.w-note', { text: G.t('view.keyNote') })));
      body.appendChild(W.row(W.spacer(), W.button({ label: 'view.reset', icon: 'eye', small: true, disabled: function () { return !viewChanged(); }, onClick: UI.resetViewOptions })));
    },
  };
  UI.openViewOptions = function () { return UI.toggleWindow(viewDef); };
  G.keys.register({ id: 'grid', key: VIEW_KEYS.grid, group: 'view', label: 'view.grid', fn: flagKey('grid') });
  G.keys.register({ id: 'view.heights', key: VIEW_KEYS.heightMarks, group: 'view', label: 'view.heights', fn: flagKey('heightMarks') });
  G.keys.register({ id: 'view.underground', key: VIEW_KEYS.underground, group: 'view', label: 'view.underground', fn: flagKey('underground') });
  G.keys.register({ id: 'view.ownership', key: VIEW_KEYS.ownership, group: 'view', label: 'view.ownership', fn: flagKey('ownership') });
  // the height marks on track and on paths, while the renderer offers them
  MARK_FLAGS.forEach(function (m) {
    G.keys.register({ id: 'view.' + m, key: VIEW_KEYS[m], group: 'view', label: MARK_LABEL[m], when: function () { return typeof R.opt[m] === 'boolean'; }, fn: flagKey(m) });
  });
  ['scenery', 'ride', 'support', 'guest'].forEach(function (c) {
    G.keys.register({ id: 'view.' + c, key: VIEW_KEYS[c], group: 'view', label: 'view.key.' + c, fn: catKey(c) });
  });

  // --------------------------------------------------------------------- news
  var newsDef = {
    id: 'sys.news', title: 'news.title', icon: 'bell', w: 400,
    build: function (body) {
      // Every message in full, newest first: a row is as tall as its text (at most MAX_ITEMS of them,
      // rebuilt only when a message comes or goes, or its text changes, e.g. a ride renamed).
      var box = h('div.w-list.clickable.news-list'), sig = null;
      var empty = h('div.w-list-empty', { text: G.t('news.empty') });
      box.appendChild(empty);
      UI.bind(function () {
        var items = G.news.items(), rows = [], s = G.i18n.lang + '|' + G.fmt.units() + '|' + items.length, i;
        for (i = items.length - 1; i >= 0; i--) {
          var it = items[i], text = UI.newsText(it), where = !!G.news.locate(it);
          rows.push({ it: it, text: text, where: where });
          s += '|' + it.id + ':' + it.tick + where + text;
        }
        if (s === sig) return;
        sig = s;
        var top = box.scrollTop;
        UI.clear(box);
        if (!rows.length) { box.appendChild(empty); return; }
        rows.forEach(function (q, k) {
          var el = h('div.news-row.news-item.kind-' + q.it.kind + ((k & 1) ? '.odd' : '') + (q.where ? '.has-place' : ''), {
            on: { click: function () { if (!UI.followNews(q.it)) UI.toast('news.noPlace', { kind: 'info' }); } },
          });
          el.appendChild(h('span.news-icon', null, G.icons.el(UI.newsIcons[q.it.kind] || 'info', 16)));
          el.appendChild(h('div.news-main', null, h('div.news-date', { text: G.fmt.date(q.it) }), h('div.news-text', { text: q.text })));
          if (q.where) { el.appendChild(h('span.news-go', null, G.icons.el('target', 15))); el._tip = 'news.tip.locate'; }
          box.appendChild(el);
        });
        box.scrollTop = top;
      });
      body.appendChild(box);
      body.appendChild(h('div.w-note', { text: G.t('news.note') }));
    },
  };
  /** Open the message history. */
  UI.openNews = function () { return UI.openWindow(newsDef); };

  // ------------------------------------------------------------------ toolbar
  UI.toolbar.add({ id: 'menu', group: 'system', order: 1, icon: 'menu', tip: 'menu.title', onClick: function () { UI.toggleWindow(menuDef); }, active: function () { return !!UI.getWindow('sys.menu'); } });
  // (the dot: something is see-through, hidden or marked, also while the window is shut)
  UI.toolbar.add({
    id: 'viewOptions', group: 'view', order: 6, icon: 'eye', tip: function () { return G.t(viewChanged() ? 'view.titleOn' : 'view.title'); }, key: 'v',
    text: function () { return viewChanged() ? '\u25cf' : ''; },
    onClick: UI.openViewOptions, active: function () { return !!UI.getWindow('sys.view'); },
  });
  UI.toolbar.add({ id: 'news', group: 'info', order: 9, icon: 'bell', tip: 'news.title', key: 'j', onClick: function () { UI.toggleWindow(newsDef); }, active: function () { return !!UI.getWindow('sys.news'); } });
  G.keys.register({ id: 'viewOptions', key: 'v', group: 'view', label: 'view.title', fn: function () { UI.openViewOptions(); } });
  G.keys.register({ id: 'news', key: 'j', group: 'manage', label: 'news.title', fn: function () { UI.toggleWindow(newsDef); } });
  G.keys.register({ id: 'quicksave', key: 'Ctrl+s', group: 'system', label: 'menu.quicksave', fn: function () {
    saveSoon('quick', undefined, null, true);
  } });
  G.icons.register('keyboard', '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9.5 14h5"/>');

  // ------------------------------------------------------------------ advisor
  // The four things a player must not miss. Each reads what the feature
  // modules already expose and is silent when its module is not there.
  function money(c) { return G.fmt.money(c, { whole: true }); }
  UI.advisor.add({
    id: 'cash', order: 10, icon: 'coin',
    check: function () {
      var F = G.finance, E = G.economy;
      if (!F || F.noMoney() || F.cash() >= 0) return null;
      var tip;
      if (E && E.isInsolvent()) tip = G.t('adv.cash.insolvent');
      else if (E) tip = G.t('adv.cash.tip', { amount: money(-F.cash()), weeks: Math.max(0, G.state.economy.bankruptWeeks - E.debtWeeks()) });
      else tip = G.t('adv.cash.plain', { amount: money(-F.cash()) });
      return { tone: 'bad', text: G.t('adv.cash'), tip: tip, onClick: function () { if (E && E.openWindow) E.openWindow('summary'); } };
    },
  });
  // Trouble on its way: the last month cost more to run than it took, and at
  // that rate the cash is gone within a year (E.outlook().warn). (When the
  // account is overdrawn already, the chip above says so.)
  UI.advisor.add({
    id: 'costs', order: 12, icon: 'coin',
    check: function () {
      var F = G.finance, E = G.economy, o = E && E.outlook && F && F.cash() >= 0 ? E.outlook() : null;
      if (!o || !o.warn || F.months().length < 3) return null;
      var p = { costs: money(o.costs), income: money(o.income), months: o.months };
      return {
        tone: o.months !== null && o.months <= 3 ? 'bad' : 'warn', text: G.t('adv.costs'),
        tip: G.t(o.months === null ? 'adv.costs.tip' : 'adv.costs.tipMonths', p),
        onClick: function () { if (E.openWindow) E.openWindow('summary'); },
      };
    },
  });
  // What holds the park rating down most, once there are guests to judge by. Something wrong now
  // (litter short of the "dirty paths" chip, thirsty or hungry guests, no restroom, queasy guests,
  // smashed path items) always shows; what is merely missing (rides, scenery) only while the rating
  // is under the bar of the objective, or under LOW_RATING in a park without one. Lost guests,
  // filthy paths and broken rides have chips of their own.
  var RATING_GUESTS = 30, RATING_POINTS = 30, LOW_RATING = 500, OWN_CHIP = { lost: 1, broken: 1 };
  UI.advisor.add({
    id: 'rating', order: 50, icon: 'star',
    check: function () {
      var P = G.park;
      if (!P || !P.ratingAdvice || !G.guests || P.guests() < RATING_GUESTS) return null;
      var i = P.inputs(), a = P.ratingAdvice(i), missing = a && (a.part === 'rides' || a.part === 'scenery');
      if (!a || OWN_CHIP[a.part] || (a.part === 'tidy' && i.litter >= 0.4)) return null;
      if (missing) {
        var d = G.objectives && G.objectives.def ? G.objectives.def() : null, bar = d && d.rating && G.objectives.status() === 'ongoing' ? d.rating : LOW_RATING;
        if (P.rating() >= bar) return null;
      } else if (a.points < RATING_POINTS) return null;
      return {
        text: G.t('adv.rating', { what: G.t('park.adv.' + a.part) }), tip: G.t('park.adv.' + a.part + '.tip', { n: a.points }),
        onClick: function () { if (P.openWindow) P.openWindow('rating'); },
      };
    },
  });
  UI.advisor.add({
    id: 'broken', order: 20, icon: 'wrench',
    check: function () {
      var Rd = G.rides, S = G.staff;
      if (!Rd || !Rd.list || !S || !S.count) return null;
      var list = Rd.list(), now = G.state.clock.tick, worst = null, n = 0, cut = null;
      for (var i = 0; i < list.length; i++) {
        var b = list[i].broken;
        if (!b || b.mech) continue;                       // working, or a mechanic is on the way
        n++;
        if (!worst || b.since < worst.broken.since) worst = list[i];
        // a ride no mechanic can ever reach (no path to its exit) waits for the player, not for the crew
        var w = !cut && Rd.waitsFor ? Rd.waitsFor(list[i]) : null;
        if (w && w.key === 'ride.wait.noExitPath') cut = list[i];
      }
      if (!worst) return null;
      var none = !cut && S.count('mechanic') === 0, days = Math.floor((now - worst.broken.since) / G.C.TICKS_PER_DAY);
      if (cut) worst = cut;
      else if (!none && days < 2) return null;            // give the crew a moment to answer the call
      var name = G.tv(Rd.nameOf(worst)), id = worst.id;
      return {
        tone: 'bad', text: G.t(cut ? 'adv.broken.noPath' : none ? 'adv.broken.none' : 'adv.broken.wait'),
        tip: G.t(cut ? 'adv.broken.noPath.tip' : none ? 'adv.broken.none.tip' : 'adv.broken.wait.tip', { name: name, n: n, days: days }),
        onClick: function () {
          var r = Rd.get(id), p = r && G.news.locate({ focus: { kind: 'ride', id: id } });
          if (p) UI.goTo(p.x, p.y, p.z);
          if (none && S.ui && S.ui.openList) S.ui.openList('mechanic');
          else if (r && Rd.ui && Rd.ui.open) Rd.ui.open(id);
        },
      };
    },
  });
  UI.advisor.add({
    id: 'lost', order: 30, icon: 'guests',
    check: function () {
      var P = G.park;
      if (!G.guests || !P || !P.inputs) return null;
      var i = P.inputs(), lost = Math.round(i.lost || 0), all = i.guests || 0;
      if (lost < 3 || lost < all * 0.05) return null;
      return {
        text: G.t('adv.lost', { n: lost }), tip: G.t('adv.lost.tip', { n: lost }),
        onClick: function () { if (G.guests.ui && G.guests.ui.openList) G.guests.ui.openList(); },
      };
    },
  });
  UI.advisor.add({
    id: 'litter', order: 40, icon: 'broom',
    check: function () {
      var P = G.paths;
      if (!P || !P.litterLevel) return null;
      var l = P.litterLevel();
      if (l < 0.4) return null;
      var none = G.staff && G.staff.count ? G.staff.count('handyman') === 0 : false;
      return {
        tone: l >= 0.75 ? 'bad' : 'warn', text: G.t(l >= 0.75 ? 'adv.litter.bad' : 'adv.litter'),
        tip: G.t(none ? 'adv.litter.none.tip' : 'adv.litter.tip'),
        onClick: function () { if (G.staff && G.staff.ui && G.staff.ui.openList) G.staff.ui.openList('handyman'); },
      };
    },
  });

  // ---------------------------------------------------------------------- css
  var css = document.createElement('style');
  css.textContent = [
    '.view-sub{padding-left:22px}',
    '.slot-row{display:flex;align-items:center;gap:8px;line-height:1.25!important}',
    '.slot-text{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:1px}',
    '.slot-thumb{flex:none;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:var(--key-radius);background:var(--paper-3);color:var(--ink-soft);box-shadow:inset 0 0 0 1px var(--thumb-edge)}',
    '.slot-thumb img{display:block;width:100%;height:100%;object-fit:cover}',
    '.slot-line{display:flex;align-items:center;gap:6px;min-width:0}.slot-icon{display:flex;color:var(--teal-dark);flex:none}',
    '.slot-name{font-weight:800;flex:1}.slot-date{flex:none;font-variant-numeric:tabular-nums}',
    '.slot-sub{font-size:11px;color:var(--ink-soft);padding-left:20px}.slot-park{flex:1}',
    '.w-list-row.sel .slot-sub,.w-list-row.sel .slot-icon{color:var(--sel-soft-ink)}',
    '.key-list{display:flex;flex-direction:column;gap:10px;text-align:left}.key-scroll{max-height:372px;overflow-y:auto;padding-right:4px}',
    '.key-group{display:flex;flex-direction:column;gap:3px}',
    '.key-head{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--teal-dark);margin-bottom:1px}',
    '.key-row{display:grid;grid-template-columns:138px 1fr;gap:8px;align-items:baseline;min-height:22px}',
    '.key-caps{display:flex;flex-wrap:wrap;gap:3px;align-items:center}.key-text{line-height:1.3}',
    '.key-cap{display:inline-block;min-width:22px;padding:0 6px;text-align:center;border-radius:var(--swatch-radius);font:inherit;font-size:11.5px;font-weight:700;line-height:19px;' +
      'background:var(--field-bg);border:1px solid var(--btn-line);border-bottom-width:2px;color:var(--btn-ink);white-space:nowrap}',
    '.key-sep{font-size:11px;color:var(--ink-soft);padding:0 2px}',
    '.view-name{display:flex;align-items:center;gap:7px;min-width:0}.view-key{min-width:20px;line-height:17px;font-size:11px}',
    '[data-tb="viewOptions"]{position:relative}[data-tb="viewOptions"] .tb-text{position:absolute;top:2px;right:3px;font-size:9px;line-height:1;color:var(--accent)}',
    '[data-tb="viewOptions"].active .tb-text{color:var(--tb-active-mark)}',
    '.news-list{height:312px}.news-item{padding:5px 9px;min-height:48px;cursor:pointer}.news-item.odd{background:var(--row-odd)}.news-item.has-place:hover{background:var(--row-hover)}',
    '.news-row{flex-direction:row!important;align-items:center;gap:8px}.news-main{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center}',
    '.news-icon{display:flex;flex:none;color:var(--news-ink)}.news-row.kind-good .news-icon,.news-row.kind-award .news-icon{color:var(--good)}.news-row.kind-bad .news-icon{color:var(--bad)}',
    '.news-go{display:flex;flex:none;color:var(--teal-dark);opacity:.75}.news-row:hover .news-go{opacity:1}.news-row:not(.has-place){cursor:default!important}',
    '.w-list-row.sel .news-icon,.w-list-row.sel .news-go{color:var(--sel-ink)}',
  ].join('\n');
  document.head.appendChild(css);

  G.i18n.add({
    en: {
      'menu.title': 'Game menu', 'menu.tab.game': 'Game', 'menu.tab.save': 'Save and load', 'menu.tab.options': 'Options', 'menu.tab.keys': 'Keyboard and mouse',
      'menu.newGame': 'New sandbox park', 'menu.mapSize': 'Map size',
      'menu.size.small': 'Small (48 × 48)', 'menu.size.medium': 'Medium (64 × 64)', 'menu.size.big': 'Large (80 × 80)', 'menu.size.large': 'Huge (96 × 96)',
      'menu.seed': 'Map seed', 'menu.seedRandom': 'random', 'menu.money': 'Play with money', 'menu.start': 'Start',
      'menu.confirmNew': 'Start a new park? Unsaved progress will be lost.', 'menu.toTitle': 'Back to title screen',
      'menu.confirmTitle': 'Return to the title screen? Unsaved progress will be lost.',
      'menu.saveGroup': 'Save this park', 'menu.slots': 'Saved parks',
      'menu.saveNote': 'Parks are kept in this browser. The game also saves by itself (how often is set in the options) and when the page is closed, and {key} makes a quick save.',
      'menu.volatile': 'This browser is blocking storage: saved parks are gone when the page closes. Export to a file to keep a park.',
      'menu.save': 'Save', 'menu.load': 'Load', 'menu.delete': 'Delete', 'menu.overwrite': 'Save over it', 'menu.defaultSlot': 'My park',
      'menu.noSaves': 'No saved parks yet', 'menu.autosave': 'Autosave', 'menu.quickslot': 'Quick save',
      'menu.saved': 'Saved: {name}', 'menu.saving': 'Saving: {name}', 'menu.loading': 'Loading the park', 'menu.loaded': 'Park loaded',
      'menu.slotTip': '{name}: {park}, {date}\nSaved {at}',
      'menu.slotSum': '{cash} · {guests} {guests:guest|guests} · rating {rating}',
      'menu.confirmOverwrite': 'There is already a saved park called “{name}”. Save over it?',
      'menu.confirmLoad': 'Load “{name}”? Unsaved progress in the current park will be lost.',
      'menu.confirmDelete': 'Delete the saved park “{name}”? This cannot be undone.',
      'menu.files': 'Save files', 'menu.export': 'Export to a file', 'menu.import': 'Import from a file',
      'menu.filesNote': 'A file keeps a park outside the browser: for a backup, or to carry it to another computer.',
      'menu.exported': 'Park exported: {name}',
      'menu.opt.look': 'Look', 'menu.skinPreset': 'Style', 'menu.skinArt': 'World art', 'menu.skinShell': 'Windows and toolbar',
      'menu.skin.classic': 'Classic', 'menu.skin.modern': 'Modern', 'menu.skin.mixed': 'Mixed',
      'menu.skinPresetTip': 'Classic: a pixel-art world in bevelled windows. Modern: a flat world in rounded windows. Mixed: choose the world art and the windows on their own below',
      'menu.skinArtTip': 'How the park itself is drawn. Only the picture changes, never the game',
      'menu.skinShellTip': 'How the windows, the toolbar, the icons and the charts look',
      'menu.opt.game': 'Game', 'menu.opt.display': 'Display', 'menu.opt.controls': 'Controls', 'menu.opt.sound': 'Sound and effects',
      'menu.tab.sound': 'Sound and effects',
      'menu.language': 'Language', 'menu.autosaveOpt': 'Autosave', 'menu.edgeScroll': 'Scroll at the screen edges',
      'menu.autosave.1': 'Every month', 'menu.autosave.3': 'Every three months', 'menu.autosave.12': 'Once a year', 'menu.autosave.0': 'Off',
      'menu.autosaveTip': 'How often the game saves itself to the "Autosave" slot. Unless this is off it also saves when the page is closed.',
      'menu.pauseOnBlur': 'Pause when the window is not in front', 'menu.pauseOnBlurTip': 'The game stops while you work in another window and goes on when you come back',
      'menu.clearScenery': 'Building clears small scenery', 'menu.clearSceneryTip': 'A path, a ride or a piece of track removes trees, shrubs and flower beds in its way, for what removing them costs. Off: they block the building',
      'menu.confirmDemolish': 'Ask before demolishing a ride', 'menu.confirmDemolishTip': 'Off: the Demolish button of a ride or shop acts at once',
      'menu.detail': 'Crowd detail', 'menu.detail.auto': 'Automatic', 'menu.detail.full': 'Full', 'menu.detail.low': 'Simple',
      'menu.detailTip': 'Simple figures draw faster. Automatic uses them only while the game runs slowly on this computer',
      'menu.dateStyle': 'Dates', 'menu.moneyStyle': 'Money', 'menu.moneyStyleTip': 'Only the way amounts are written: nothing is converted',
      'menu.signals': 'Colour-blind friendly markers', 'menu.signalsTip': 'Building previews show blue for "can be built" and orange with a cross for "cannot", instead of green and red',
      'menu.scrollSpeed': 'Scroll speed', 'menu.scrollSpeedTip': 'How fast the arrow keys, W A S D and the screen edges move the view',
      'menu.newer.title': 'This park is from a newer version', 'menu.newer.kept': 'Nothing was loaded; the game in progress is unchanged.',
      'menu.other.title': 'A park from another game',
      'menu.invalid.title': 'Not a saved park', 'menu.invalid.text': 'This is not a park saved by this game, or the file is damaged. Nothing was loaded.',
      'menu.fullscreen': 'Full screen', 'menu.fullscreenNo': 'The browser did not allow full screen',
      'menu.padPan': 'Trackpad scrolling moves the view', 'menu.padPanTip': 'On: two fingers move the view and a pinch zooms. Off: scrolling zooms.',
      'menu.volume': 'Sound volume', 'menu.quicksave': 'Quick save',
      'key.group.view': 'View', 'key.group.time': 'Time', 'key.group.build': 'Building', 'key.group.manage': 'Windows', 'key.group.system': 'Game',
      'key.group.tool': 'While a tool is in use', 'key.toolSep': ': ',
      'key.or': 'or', 'key.scroll': 'Scroll the view', 'key.mouseRight': 'Right drag', 'key.drag': 'Move the view (left drag too, when no tool is in use)',
      'key.mouseWheel': 'Wheel', 'key.wheel': 'Zoom about the pointer (trackpad: two fingers move the view, pinch zooms)',
      'key.mouseRightClick': 'right-click', 'key.cancel': 'Put the tool away and close its window; with no tool, close the front window',
      'view.title': 'View options', 'view.titleOn': 'View options (something is hidden, see-through or marked)',
      'view.terrain': 'Land', 'view.grid': 'Grid lines', 'view.heights': 'Height marks', 'view.marksTrack': 'Heights on track', 'view.marksPath': 'Heights on paths', 'view.ownership': 'Land ownership',
      'view.underground': 'Underground view', 'view.objects': 'Objects', 'view.seeThrough': 'See-through', 'view.hide': 'Hide',
      'view.cat.scenery': 'Scenery', 'view.cat.path': 'Paths', 'view.cat.ride': 'Rides', 'view.cat.shop': 'Shops', 'view.cat.guest': 'Guests',
      'view.cat.staff': 'Staff', 'view.cat.vehicle': 'Vehicles', 'view.cat.support': 'Supports',
      'view.keyNote': 'A key steps through shown, see-through and hidden.', 'view.reset': 'Show everything',
      'view.key.scenery': 'Scenery: see-through, hidden, shown', 'view.key.ride': 'Rides: see-through, hidden, shown',
      'view.key.support': 'Supports: see-through, hidden, shown', 'view.key.guest': 'Guests: see-through, hidden, shown',
      'view.said': '{what}: {state}', 'view.state.on': 'on', 'view.state.off': 'off',
      'view.state.0': 'shown', 'view.state.1': 'see-through', 'view.state.2': 'hidden',
      'news.title': 'Recent messages', 'news.empty': 'No messages yet', 'news.noPlace': 'This message is not about a place',
      'news.note': 'Newest first. A message with a target mark takes you to its place when clicked.',
      'adv.cash': 'Overdrawn', 'adv.cash.tip': 'The park owes the bank {amount} beyond its loan. {weeks} {weeks:week|weeks} until the bank steps in: cut costs, raise income or borrow.',
      'adv.costs': 'Costs exceed income',
      'adv.costs.tip': 'Last month the rides and the staff cost {costs} and the park took {income}. Raise prices, add something guests pay for, or cut wages and running costs.',
      'adv.costs.tipMonths': 'Last month the rides and the staff cost {costs} and the park took {income}. At this rate the cash lasts {months} {months:month|months}: raise prices, add something guests pay for, or cut wages and running costs.',
      'adv.cash.plain': 'The park account is {amount} in the red.', 'adv.cash.insolvent': 'The bank has declared the park insolvent. Get the account back into the black.',
      'adv.broken.none': 'No mechanic', 'adv.broken.none.tip': '{name} has broken down and the park has no mechanic. Hire one: nobody else can repair a ride.',
      'adv.broken.noPath': 'No path to the exit', 'adv.broken.noPath.tip': '{name} has broken down and no mechanic can reach it: there is no path to its exit. Join the exit to a footpath.',
      'adv.broken.wait': 'Repair overdue', 'adv.broken.wait.tip': '{name} has been broken for {days} days and no mechanic is on the way. Check that a mechanic can walk to its exit and that it lies in a patrol zone.',
      'adv.lost': '{n} guests lost', 'adv.lost.tip': '{n} guests cannot find their way. Look for paths that end nowhere, and make sure every path leads back to the gate.',
      'adv.rating': 'Rating: {what}',
      'adv.litter': 'Dirty paths', 'adv.litter.bad': 'Filthy paths',
      'adv.litter.tip': 'Litter and worse lie on many paths and the guests mind. Hire more handymen and put up bins.',
      'adv.litter.none.tip': 'Litter and worse lie on many paths and the park has no handyman. Hire one and put up bins.',
    },
    zh: {
      'menu.title': '游戏菜单', 'menu.tab.game': '游戏', 'menu.tab.save': '存档与读档', 'menu.tab.options': '选项', 'menu.tab.keys': '键盘与鼠标',
      'menu.newGame': '新建沙盒乐园', 'menu.mapSize': '地图大小',
      'menu.size.small': '小（48 × 48）', 'menu.size.medium': '中（64 × 64）', 'menu.size.big': '大（80 × 80）', 'menu.size.large': '特大（96 × 96）',
      'menu.seed': '地图种子', 'menu.seedRandom': '随机', 'menu.money': '启用资金', 'menu.start': '开始',
      'menu.confirmNew': '要新建乐园吗？未保存的进度将会丢失。', 'menu.toTitle': '返回标题画面',
      'menu.confirmTitle': '要返回标题画面吗？未保存的进度将会丢失。',
      'menu.saveGroup': '保存当前乐园', 'menu.slots': '已保存的乐园',
      'menu.saveNote': '存档保存在此浏览器中。游戏还会定期自动存档（间隔可在选项中设置），关闭页面时也会存档；按 {key} 可快速存档。',
      'menu.volatile': '此浏览器禁止了本地存储：页面关闭后存档就会消失。想保留乐园，请导出为文件。',
      'menu.save': '保存', 'menu.load': '读取', 'menu.delete': '删除', 'menu.overwrite': '覆盖保存', 'menu.defaultSlot': '我的乐园',
      'menu.noSaves': '还没有存档', 'menu.autosave': '自动存档', 'menu.quickslot': '快速存档',
      'menu.saved': '已保存：{name}', 'menu.saving': '正在保存：{name}', 'menu.loading': '正在读取乐园', 'menu.loaded': '乐园已读取',
      'menu.slotTip': '{name}：{park}，{date}\n保存于 {at}',
      'menu.slotSum': '{cash} · 游客 {guests} 人 · 评价 {rating}',
      'menu.confirmOverwrite': '已经有一个名为“{name}”的存档。要覆盖它吗？',
      'menu.confirmLoad': '要读取“{name}”吗？当前乐园未保存的进度将会丢失。',
      'menu.confirmDelete': '要删除存档“{name}”吗？此操作无法撤销。',
      'menu.files': '存档文件', 'menu.export': '导出为文件', 'menu.import': '从文件导入',
      'menu.filesNote': '文件可以把乐园保存在浏览器之外：用作备份，或带到另一台电脑上。',
      'menu.exported': '乐园已导出：{name}',
      'menu.opt.look': '外观', 'menu.skinPreset': '风格', 'menu.skinArt': '世界画风', 'menu.skinShell': '窗口与工具栏',
      'menu.skin.classic': '经典', 'menu.skin.modern': '现代', 'menu.skin.mixed': '混搭',
      'menu.skinPresetTip': '经典：像素画风的世界配斜面窗口。现代：扁平画风的世界配圆角窗口。混搭：在下面分别选择世界画风和窗口样式',
      'menu.skinArtTip': '只改变乐园本身的画法，不改变游戏内容',
      'menu.skinShellTip': '窗口、工具栏、图标和图表的样式',
      'menu.opt.game': '游戏', 'menu.opt.display': '显示', 'menu.opt.controls': '操作', 'menu.opt.sound': '声音与特效',
      'menu.tab.sound': '声音与特效',
      'menu.language': '语言', 'menu.autosaveOpt': '自动存档', 'menu.edgeScroll': '鼠标移到屏幕边缘时滚动',
      'menu.autosave.1': '每个月', 'menu.autosave.3': '每三个月', 'menu.autosave.12': '每年一次', 'menu.autosave.0': '关闭',
      'menu.autosaveTip': '游戏多久自动保存一次到“自动存档”。只要没有关闭，关闭页面时也会保存。',
      'menu.pauseOnBlur': '窗口不在前台时暂停', 'menu.pauseOnBlurTip': '切换到别的窗口时游戏暂停，回来后继续',
      'menu.clearScenery': '建造时自动清除小型景观', 'menu.clearSceneryTip': '步道、设施或轨道会按移除价格清除挡路的树木、灌木和花坛。关闭后，它们会阻挡建造',
      'menu.confirmDemolish': '拆除设施前先询问', 'menu.confirmDemolishTip': '关闭后，设施或商店的“拆除”按钮会立即生效',
      'menu.detail': '人群细节', 'menu.detail.auto': '自动', 'menu.detail.full': '完整', 'menu.detail.low': '简单',
      'menu.detailTip': '简单的人物画得更快。自动模式只在游戏在这台电脑上运行缓慢时使用它们',
      'menu.dateStyle': '日期格式', 'menu.moneyStyle': '金额格式', 'menu.moneyStyleTip': '只改变金额的写法，不做任何换算',
      'menu.signals': '色觉友好的建造标记', 'menu.signalsTip': '建造预览用蓝色表示“可以建造”，用橙色加叉号表示“不能建造”，代替绿色和红色',
      'menu.scrollSpeed': '滚动速度', 'menu.scrollSpeedTip': '方向键、W A S D 和屏幕边缘移动视角的快慢',
      'menu.newer.title': '这个乐园来自更新的版本', 'menu.newer.kept': '没有读取任何内容；当前的游戏保持原样。',
      'menu.other.title': '来自另一款游戏的乐园',
      'menu.invalid.title': '不是乐园存档', 'menu.invalid.text': '这不是本游戏保存的乐园，或者文件已损坏。没有读取任何内容。',
      'menu.fullscreen': '全屏显示', 'menu.fullscreenNo': '浏览器不允许进入全屏',
      'menu.padPan': '触控板滚动用于移动视角', 'menu.padPanTip': '开启：双指滑动移动视角，双指捏合缩放。关闭：滚动即缩放。',
      'menu.volume': '音量', 'menu.quicksave': '快速存档',
      'key.group.view': '视角', 'key.group.time': '时间', 'key.group.build': '建造', 'key.group.manage': '窗口', 'key.group.system': '游戏',
      'key.group.tool': '使用工具时', 'key.toolSep': '：',
      'key.or': '或', 'key.scroll': '滚动视角', 'key.mouseRight': '右键拖动', 'key.drag': '移动视角（未使用工具时左键拖动也可以）',
      'key.mouseWheel': '滚轮', 'key.wheel': '以指针为中心缩放（触控板：双指滑动移动视角，捏合缩放）',
      'key.mouseRightClick': '单击右键', 'key.cancel': '收起工具并关闭它的窗口；没有工具时关闭最前面的窗口',
      'view.title': '视图选项', 'view.titleOn': '视图选项（有内容被隐藏、设为半透明或加了标记）',
      'view.terrain': '地面', 'view.grid': '网格线', 'view.heights': '高度标记', 'view.marksTrack': '轨道高度', 'view.marksPath': '步道高度', 'view.ownership': '土地所有权',
      'view.underground': '地下视图', 'view.objects': '物体', 'view.seeThrough': '半透明', 'view.hide': '隐藏',
      'view.cat.scenery': '景观', 'view.cat.path': '步道', 'view.cat.ride': '游乐设施', 'view.cat.shop': '商店', 'view.cat.guest': '游客',
      'view.cat.staff': '员工', 'view.cat.vehicle': '车辆', 'view.cat.support': '支架',
      'view.keyNote': '按键会依次切换：显示、半透明、隐藏。', 'view.reset': '全部显示',
      'view.key.scenery': '景观：半透明、隐藏、显示', 'view.key.ride': '游乐设施：半透明、隐藏、显示',
      'view.key.support': '支架：半透明、隐藏、显示', 'view.key.guest': '游客：半透明、隐藏、显示',
      'view.said': '{what}：{state}', 'view.state.on': '开', 'view.state.off': '关',
      'view.state.0': '显示', 'view.state.1': '半透明', 'view.state.2': '隐藏',
      'news.title': '近期消息', 'news.empty': '暂无消息', 'news.noPlace': '这条消息没有对应的地点',
      'news.note': '最新的消息在最上面。带有定位标记的消息，点击即可前往事发地点。',
      'adv.cash': '资金透支', 'adv.cash.tip': '除贷款外，乐园还欠银行 {amount}。{weeks} 周后银行将介入：请削减开支、增加收入或申请贷款。',
      'adv.costs': '入不敷出',
      'adv.costs.tip': '上个月设施和员工共花费 {costs}，而乐园收入只有 {income}。请提高票价、增加收费项目，或削减工资和运营成本。',
      'adv.costs.tipMonths': '上个月设施和员工共花费 {costs}，而乐园收入只有 {income}。照这样下去，现金只够维持 {months} 个月：请提高票价、增加收费项目，或削减工资和运营成本。',
      'adv.cash.plain': '乐园账户透支 {amount}。', 'adv.cash.insolvent': '银行已宣布乐园破产。请尽快让账户转正。',
      'adv.broken.none': '没有机械师', 'adv.broken.none.tip': '{name}出了故障，而乐园里没有机械师。请雇用一名：只有机械师能修理设施。',
      'adv.broken.noPath': '出口没有步道', 'adv.broken.noPath.tip': '{name}出了故障，机械师却无法到达：它的出口没有连到步道。请用步道把出口接到主路上。',
      'adv.broken.wait': '故障无人修理', 'adv.broken.wait.tip': '{name}已经故障 {days} 天，却没有机械师前往。请检查机械师能否走到它的出口，以及它是否在巡逻区域内。',
      'adv.lost': '{n} 名游客迷路', 'adv.lost.tip': '有 {n} 名游客找不到路。检查有没有断头路，并确保每条步道都能通回大门。',
      'adv.rating': '评价：{what}',
      'adv.litter': '步道脏乱', 'adv.litter.bad': '步道污秽不堪',
      'adv.litter.tip': '许多步道上有垃圾和呕吐物，游客很不满。请多雇清洁工，并添置垃圾桶。',
      'adv.litter.none.tip': '许多步道上有垃圾和呕吐物，而乐园里没有清洁工。请雇用一名，并添置垃圾桶。',
    },
  });
})();
