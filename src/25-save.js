// 25-save.js -- serialisation, migrations and save slots (G.save).
// Storage goes through G.platform.storage (localStorage in the browser, an
// in-memory map in Node). SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;

  var FORMAT = 'skyrail-park-save';
  var PREFIX = 'skyrail.save.';
  var INDEX = 'skyrail.saves';
  // A slot's preview picture (a small JPEG as a data URL, made by the UI)
  // lives under a key of its own, so the index stays small and a full
  // storage can drop pictures without touching any save.
  var THUMB = 'skyrail.thumb.';
  var THUMB_MAX = 24000;           // characters; a bigger picture is not kept
  var ZTAG = 'Z1:';
  var migrations = {};
  // How often the game saves itself: every month, every third month or once
  // a year (the option "Autosave"; off is S.autosave = false).
  G.prefs.define('autosaveEvery', 1, function (v) { return v === 1 || v === 3 || v === 12; });

  function readIndex() {
    try {
      var raw = G.platform.storage.get(INDEX);
      var list = raw ? JSON.parse(raw) : [];
      return list && list.length !== undefined ? list : [];
    } catch (e) { return []; }
  }
  function writeIndex(list) { return G.platform.storage.set(INDEX, JSON.stringify(list)); }

  function bad(key, params) { var e = new Error(key); e.params = params || null; return e; }
  // A save this build is too old for: say which version wrote it when the
  // document tells (and it is not this very version, as between two builds
  // of one release).
  function newer(doc) {
    var theirs = typeof doc.app === 'string' && doc.app && doc.app !== G.VERSION ? doc.app : null;
    return theirs ? bad('save.err.newer', { theirs: theirs, ours: G.VERSION }) : bad('save.err.newerPlain');
  }
  // Parse save text (plain JSON or the compressed slot format), validate it
  // and run migrations. Throws Error(i18n key), with `params` for the text
  // where the key takes some. Returns the whole document.
  //
  // Versions. The document carries the format version of the whole state
  // (state.version, G.SAVE_VERSION) and one per module that has left version
  // 1 (state.mv, G.registerModule({version, migrate})). A save in which any
  // of them is higher than this build knows is refused here, before anything
  // of the running game is touched. An older one is brought up in two steps:
  // the document-wide migrations here, the modules' own in G.loadState.
  // Saves of Lift Hill Tycoon, the other game this one borrows from: its
  // file envelope (`.lhtsave`), the slot text of its browser saves, and its
  // bare game state. They are refused with a message of their own instead
  // of "not a valid save".
  var OTHER_FORMATS = ['lift-hill-tycoon-save'];
  function otherGame(text, doc) {
    if (!doc) return /^(gz1|js1):/.test(text);
    if (typeof doc !== 'object') return false;
    if (typeof doc.format === 'string' && OTHER_FORMATS.indexOf(doc.format) >= 0) return true;
    return !doc.format && !!doc.map && typeof doc.map === 'object' && doc.map.N > 0 && !!doc.time && typeof doc.nextId === 'number';
  }
  function parse(text) {
    if (typeof text !== 'string' || !text) throw bad('save.err.invalid');
    if (text.slice(0, ZTAG.length) === ZTAG) text = G.lz.unpackJson(text.slice(ZTAG.length));
    var doc;
    try { doc = JSON.parse(text); } catch (e) { throw bad(otherGame(text, null) ? 'save.err.otherGame' : 'save.err.invalid'); }
    if (otherGame(text, doc)) throw bad('save.err.otherGame');
    if (!doc || doc.format !== FORMAT || !doc.state || typeof doc.state !== 'object') throw bad('save.err.invalid');
    var state = doc.state;
    var v = state.version || 1;
    if (v > G.SAVE_VERSION || G.newerModules(state).length) throw newer(doc);
    while (v < G.SAVE_VERSION) {
      if (migrations[v]) migrations[v](state);
      v++;
      state.version = v;
    }
    return doc;
  }

  var S = G.save = {
    FORMAT: FORMAT,
    /** Autosave to slot "auto" at every month rollover (enabled by the UI boot). */
    autosave: false,
    /**
     * True while no game is being played (the title screen is up). Nothing is
     * written while it is set: autosave is skipped and toSlot refuses with
     * save.err.suspended. Set and cleared by G.ui.title.show / hide.
     */
    suspended: false,
    /**
     * Register a migration applied to saves with state.version === fromVersion.
     * fn(state) must upgrade it to fromVersion + 1 in place.
     */
    registerMigration: function (fromVersion, fn) { migrations[fromVersion] = fn; },

    /** Current game as JSON text (uncompressed). */
    serialize: function () {
      // UI-only data (camera position, ...) is collected into a separate bag
      // so G.state stays identical with or without a UI attached.
      var ui = {};
      G.events.emit('beforeSave', ui);
      var c = G.state.clock;
      return JSON.stringify({
        format: FORMAT,
        version: G.SAVE_VERSION,
        app: G.VERSION,
        meta: { park: G.state.park ? G.park.givenName() || null : null, day: c.day, month: c.month, year: c.year, tick: c.tick },
        ui: ui,
        state: G.state,
      });
    },
    /**
     * Parse save text (plain JSON or the compressed slot format) and run
     * migrations. Throws Error(i18n key) on invalid input. Does not install.
     * @returns {object} state
     */
    deserialize: function (text) { return parse(text).state; },
    /**
     * Parse and install a save. @returns {{ok, err, params}}
     * A save that cannot be used (not a save, damaged, written by a newer
     * version, a save of Lift Hill Tycoon) is refused before the running
     * game is touched: `err` is save.err.invalid, save.err.newer {theirs,
     * ours}, save.err.newerPlain or save.err.otherGame.
     */
    load: function (text) {
      var doc;
      try { doc = parse(text); } catch (e) {
        var known = typeof e.message === 'string' && e.message.indexOf('save.err') === 0;
        return G.fail(known ? e.message : 'save.err.invalid', known ? e.params : null);
      }
      G.loadState(doc.state, doc.ui || null);
      return G.ok(0);
    },
    /** True for the refusals that mean "this save is from a newer version of the game". */
    isNewer: function (r) { return !!r && (r.err === 'save.err.newer' || r.err === 'save.err.newerPlain'); },
    /** Compressed text for storage. */
    pack: function () { return ZTAG + G.lz.packJson(S.serialize()); },

    /**
     * Write the current game to a named slot. @returns {{ok, err, bytes}}
     * @param {string} slot
     * @param {object} [opts] {thumb: data URL of a preview picture (made by
     *        the UI: this module stays DOM-free), null for none; left out,
     *        S.thumbnail() is asked}
     */
    toSlot: function (slot, opts) {
      if (S.suspended) return G.fail('save.err.suspended');
      S.flush();
      var entry = entryFor(slot);
      return commit(slot, S.pack(), entry, opts && opts.thumb !== undefined ? opts.thumb : pictureNow());
    },
    /**
     * toSlot for a player waiting on the game: with S.background the game is
     * snapshot now and compressed in slices by S.pump() over the next frames
     * (fastMs a frame), so a big park does not freeze the screen for the
     * fraction of a second the compression takes; done(r) gets toSlot's
     * result once the slot is written (a slot function called before that,
     * or leaving the page, finishes it at once). Without S.background it is
     * toSlot. @returns {{ok, err, pending}} (pending: done comes later)
     */
    toSlotSoon: function (slot, opts, done) {
      var r;
      if (S.suspended || !S.background) { r = S.toSlot(slot, opts); if (done) done(r); return r; }
      S.flush();
      job = { slot: slot, entry: entryFor(slot), packer: G.lz.packer(G.lz.toAscii(S.serialize())),
        thumb: opts && opts.thumb !== undefined ? opts.thumb : pictureNow(), done: done || null, fast: true };
      return G.ok(0, { pending: true });
    },
    /** The slot a save being compressed in the background goes to (toSlotSoon, the autosave), or null. */
    pending: function () { return job ? job.slot : null; },
    /** Compression time a frame for a save the player waits on (toSlotSoon). */
    fastMs: 10,
    /**
     * Set by the UI: returns a preview picture of the game as it is now (a
     * data URL string) or null. Asked for by every save that is not handed
     * one (autosaves, the quick save). Headless: none.
     */
    thumbnail: null,
    /** The preview picture of a slot (a data URL) or null. */
    thumb: function (slot) { return G.platform.storage.get(THUMB + slot) || null; },
    /** Load a slot. @returns {{ok, err}} */
    fromSlot: function (slot) {
      S.flush();
      var data = G.platform.storage.get(PREFIX + slot);
      if (!data) return G.fail('save.err.missing');
      return S.load(data);
    },
    /**
     * The first half of fromSlot: the slot's text, uncompressed (what load()
     * takes), or null when there is no such slot. A UI calls load() with it
     * in a task of its own, so that neither half makes one long frame.
     */
    slotText: function (slot) {
      S.flush();
      var data = G.platform.storage.get(PREFIX + slot);
      if (!data) return null;
      if (data.slice(0, ZTAG.length) !== ZTAG) return data;
      try { return G.lz.unpackJson(data.slice(ZTAG.length)); } catch (e) { return data; }       // (load() says why)
    },
    hasSlot: function (slot) { S.flush(); return G.platform.storage.get(PREFIX + slot) !== null; },
    deleteSlot: function (slot) {
      S.flush();
      G.platform.storage.remove(PREFIX + slot);
      G.platform.storage.remove(THUMB + slot);
      writeIndex(readIndex().filter(function (e) { return e.slot !== slot; }));
      G.events.emit('saved', slot);
    },
    /**
     * Slot index, most recent first: [{slot, park, day, month, year, tick,
     * bytes, at, cash, guests, rating, thumb}]. `at` is wall-clock time (ms
     * since the Unix epoch); cash (cents), guests and rating are the park's
     * at the time (missing in slots written before they were kept); `thumb`
     * is true when the slot has a preview picture (S.thumb(slot)).
     */
    slots: function () { S.flush(); return readIndex(); },
    /** Most recently written slot name, or null. */
    latestSlot: function () {
      var l = S.slots();
      for (var i = 0; i < l.length; i++) if (S.hasSlot(l[i].slot)) return l[i].slot;
      return null;
    },

    /**
     * true (set by the UI boot): the autosave is compressed in slices by
     * S.pump() over the following frames instead of in one go, so a big park
     * does not stall a frame every month. The snapshot itself is still taken
     * at the end of the rollover tick. false (headless default): synchronous.
     */
    background: false,
    /** Work on a pending background autosave for about `ms`. @returns {boolean} still busy */
    pump: function (ms) {
      if (!job) return false;
      if (job.fast && ms < S.fastMs) ms = S.fastMs;
      var now = G.platform.now, t0 = now();
      do {
        if (job.packer.step(16384)) { finishJob(); return false; }
      } while (now() - t0 < ms);
      return true;
    },
    /** Finish a pending background autosave right now (every slot function does this first). */
    flush: function () {
      if (!job) return;
      job.packer.step(Infinity);
      finishJob();
    },
  };

  var job = null;      // {slot, entry, packer, thumb}: an autosave being compressed
  // Index entry describing the current game, with the park's summary.
  function entryFor(slot) {
    var c = G.state.clock, st = G.state;
    return {
      slot: slot, park: st.park ? G.park.givenName() || null : null,
      day: c.day, month: c.month, year: c.year, tick: c.tick, bytes: 0, at: G.platform.wallClock(),
      cash: st.finance ? st.finance.cash : null,
      guests: st.park ? st.park.guests : null,
      rating: st.park ? Math.round(st.park.rating) : null,
      thumb: false,
    };
  }
  function pictureNow() {
    if (typeof S.thumbnail !== 'function') return null;
    try { return S.thumbnail() || null; } catch (e) { return null; }
  }
  // Drop the preview pictures of other slots, oldest first, until `fits`
  // succeeds; true when it did. Pictures are the first thing a full
  // storage gives up: a save is worth more than its picture.
  function makeRoom(keep, fits) {
    var list = readIndex(), st = G.platform.storage, changed = false, ok = false;
    for (var i = list.length - 1; i >= 0 && !ok; i--) {
      var e = list[i];
      if (e.slot === keep || !st.get(THUMB + e.slot)) continue;
      st.remove(THUMB + e.slot);
      e.thumb = false;
      changed = true;
      ok = fits();
    }
    if (changed) writeIndex(list);
    return ok;
  }
  function commit(slot, data, entry, thumb) {
    var st = G.platform.storage;
    var write = function () { return st.set(PREFIX + slot, data); };
    if (!write() && !makeRoom(slot, write)) return G.fail('save.err.storage');
    // the picture: kept when it is a small image and there is room for it
    st.remove(THUMB + slot);
    if (typeof thumb === 'string' && thumb.indexOf('data:image/') === 0 && thumb.length <= THUMB_MAX) {
      var put = function () { return st.set(THUMB + slot, thumb); };
      entry.thumb = put() || makeRoom(slot, put);
    }
    var list = readIndex().filter(function (e) { return e.slot !== slot; });
    entry.bytes = data.length * 2;
    list.unshift(entry);
    writeIndex(list);
    G.events.emit('saved', slot);
    return G.ok(0, { bytes: data.length * 2 });
  }
  function finishJob() {
    var j = job;
    job = null;
    var r = commit(j.slot, ZTAG + j.packer.result(), j.entry, j.thumb);
    if (j.done) { try { j.done(r); } catch (e) { G.reportError(e, 'save.done'); } } else if (!r.ok) G.platform.log('warn', 'autosave failed: ' + r.err);
  }

  // The snapshot must not be taken from inside the hook chain: modules that
  // registered after this one have not run monthly() yet and yearly() has not
  // run for anyone. So the hook only queues the write for the end of the tick.
  function autosaveNow() {
    if (!S.autosave || S.suspended) return;
    if (S.background) {
      // Snapshot now (cheap), compress later in slices (S.pump).
      S.flush();
      job = { slot: 'auto', entry: entryFor('auto'), packer: G.lz.packer(G.lz.toAscii(S.serialize())), thumb: pictureNow() };
      return;
    }
    var r = S.toSlot('auto');
    if (!r.ok) G.platform.log('warn', 'autosave failed: ' + r.err);
  }
  G.registerModule({
    name: 'save',
    monthly: function () {
      if (!S.autosave || S.suspended) return;
      // every month, every third month or once a year, counted from the start of the game
      if (G.clock.monthsElapsed() % (G.prefs.get('autosaveEvery') || 1) === 0) G.sim.defer(autosaveNow);
    },
  });

  G.i18n.add({
    en: {
      'save.err.invalid': 'This is not a valid save file',
      'save.err.newer': 'This park was saved by a newer version of the game (version {theirs}). This is version {ours}: update the game to open it.',
      'save.err.newerPlain': 'This park was saved by a newer version of the game. Update the game to open it.',
      'save.err.storage': 'Could not write to browser storage (it may be full)',
      'save.err.missing': 'Save slot not found',
      'save.err.suspended': 'There is no game in progress to save',
      'save.err.otherGame': 'This is a save of another game, Lift Hill Tycoon. Parks from that game cannot be opened here.',
    },
    zh: {
      'save.err.invalid': '这不是有效的存档文件',
      'save.err.newer': '这个乐园是用更新版本的游戏保存的（版本 {theirs}）。当前版本为 {ours}：请更新游戏后再打开。',
      'save.err.newerPlain': '这个乐园是用更新版本的游戏保存的。请更新游戏后再打开。',
      'save.err.storage': '无法写入浏览器存储（空间可能已满）',
      'save.err.missing': '找不到该存档',
      'save.err.suspended': '当前没有进行中的游戏可以保存',
      'save.err.otherGame': '这是另一款游戏 Lift Hill Tycoon 的存档（.lhtsave 文件或它在浏览器里的存档），那款游戏的乐园无法在这里打开。',
    },
  });
})();
