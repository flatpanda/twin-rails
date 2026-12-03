// 00-core.js -- global namespace, constants, platform shim, event bus,
// module registry, seeded RNG, game lifecycle and the player-action helper.
// SIM LAYER: no DOM access. See ARCHITECTURE.md.
(function () {
  'use strict';
  var root = typeof globalThis !== 'undefined' ? globalThis : this;
  var G = root.G = root.G || {};

  G.VERSION = '1.0.0';
  /**
   * Save format version of the whole document; bump it when a build writes
   * saves an older build must not open, and register a migration when the
   * state changes shape across modules (G.save.registerMigration). A module
   * that changes the shape of its own slice bumps its own `version` instead
   * (G.registerModule). 1: the first release. 2: module versions (state.mv),
   * the park name key, and the fields the modules added since.
   */
  G.SAVE_VERSION = 2;
  G.ready = false;

  // ---------------------------------------------------------------- constants
  G.C = {
    TILE_W: 64,          // tile diamond width in px at zoom 1
    TILE_H: 32,          // tile diamond height in px at zoom 1
    ZU_PX: 8,            // one height unit ("zu") in px at zoom 1
    LAND_STEP: 2,        // one land step in zu
    ZU_PER_TILE: 5,      // geometric length of a tile edge in zu (for slopes/physics)
    TILE_M: 4,           // nominal tile edge length in metres
    ZU_M: 0.8,           // nominal metres per zu
    MAX_MAP: 96,         // max tiles per side
    DEFAULT_MAP: 64,
    MAX_LAND_Z: 60,      // highest land base height (zu)
    MAX_Z: 126,          // highest z any element may reach (zu)
    TICKS_PER_SEC: 30,   // at 1x speed
    TICKS_PER_DAY: 75,
    DAYS_PER_MONTH: 30,
    MONTHS_PER_YEAR: 12,
    START_MONTH: 2,      // March (0-based)
    SPEEDS: [0, 1, 2, 4, 8],
    // Land: owned outright, for sale, or (construction rights) the park may build over or
    // under it but not on its surface; OWN_RIGHTS_SALE = such rights are for sale.
    OWN_NONE: 0, OWN_OWNED: 1, OWN_FOR_SALE: 2, OWN_RIGHTS_SALE: 3, OWN_RIGHTS: 4,
  };
  /** Direction vectors: 0 = N (0,-1), 1 = E (+1,0), 2 = S (0,+1), 3 = W (-1,0). */
  G.DX = [0, 1, 0, -1];
  G.DY = [-1, 0, 1, 0];
  G.DIR_N = 0; G.DIR_E = 1; G.DIR_S = 2; G.DIR_W = 3;

  // ----------------------------------------------------------- platform shim
  // The UI layer replaces these with real implementations (see 99-boot.ui.js).
  // The defaults keep the sim runnable in Node.
  var memStore = {};
  G.platform = {
    /** Monotonic-ish milliseconds; ONLY for profiling, never for sim logic. */
    now: function () { return Date.now(); },
    /** Wall-clock milliseconds since the Unix epoch; metadata only (save timestamps). */
    wallClock: function () { return Date.now(); },
    storage: {
      /** true: this store lives in memory only and is gone when the page closes (the headless default; a browser that blocks storage). */
      volatile: true,
      get: function (key) { return Object.prototype.hasOwnProperty.call(memStore, key) ? memStore[key] : null; },
      /** @returns {boolean} false when the write failed (quota, private mode) */
      set: function (key, value) { memStore[key] = String(value); return true; },
      remove: function (key) { delete memStore[key]; },
      keys: function () { return Object.keys(memStore); },
    },
    /** BCP-47-ish locale string of the host, e.g. "zh-CN". */
    locale: function () { return 'en'; },
    log: function () {},
  };

  // ------------------------------------------------------------- preferences
  // Settings of the player, not of a game: how dates and money are written,
  // how often the game saves itself, how fast the view scrolls. They live in
  // G.platform.storage under one key, apart from every save, and are DOM-free
  // so that the sim layer (formatting, autosave) can read them too.
  var PREFS_KEY = 'skyrail.prefs', prefDefs = {}, prefVals = {};
  G.prefs = {
    /**
     * Declare a preference: its default and a test for stored values
     * (a value that fails it reads as the default). Returns the default.
     */
    define: function (name, dflt, valid) { prefDefs[name] = { dflt: dflt, valid: valid || null }; return dflt; },
    /** Current value (the default when never set or when the stored one is no longer valid). */
    get: function (name) {
      var d = prefDefs[name];
      if (!d) return undefined;
      var v = prefVals[name];
      return v === undefined || (d.valid && !d.valid(v)) ? d.dflt : v;
    },
    /** Change and store a value; emits "pref" (name, value). False when the value is not valid. */
    set: function (name, value) {
      var d = prefDefs[name];
      if (!d || (d.valid && !d.valid(value))) return false;
      if (G.prefs.get(name) === value) return true;
      prefVals[name] = value;
      G.platform.storage.set(PREFS_KEY, JSON.stringify(prefVals));
      G.events.emit('pref', name, value);
      return true;
    },
    /** Read the stored values again (boot calls this once the browser storage is installed). */
    load: function () {
      var raw = G.platform.storage.get(PREFS_KEY), o = null;
      if (raw) { try { o = JSON.parse(raw); } catch (e) { o = null; } }
      prefVals = o && typeof o === 'object' && o.length === undefined ? o : {};
      for (var k in prefDefs) G.events.emit('pref', k, G.prefs.get(k));
    },
    /** Names of the declared preferences. */
    names: function () { return Object.keys(prefDefs); },
  };

  // ------------------------------------------------------------ fusion flags
  // Risky behaviour of the fusion lands behind a flag that defaults on only
  // after its balance pass (docs/fusion/PLAN.md 2.5 item 7). The hidden
  // preference 'dev.fusionFlags' (no option row; set it from the console or a
  // test) holds overrides, { name: true | false }; G.fusion.on(name) is the
  // override when there is one, else the flag's default. A flag must be
  // declared in G.fusion.FLAGS before it is read.
  G.prefs.define('dev.fusionFlags', {}, function (v) {
    if (!v || typeof v !== 'object' || v.length !== undefined) return false;
    for (var k in v) if (typeof v[k] !== 'boolean') return false;
    return true;
  });
  var hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  G.fusion = {
    /**
     * Known flags and their defaults. physics2: the balance-moving train rules of G-RIDECORE
     * (the substepped train step with chain acceleration, the brake profile and splash drag,
     * the extra rating terms), on since stage 5, once the park generator no longer read the
     * measured design table (docs/fusion-ports.md bal-2b-physics2, s5-physics2); dupPrice: the duplicate-type fairPrice (A14
     * part), split from physics2 at the wave 2A step; grass: growth, mowing, the rating term,
     * on since the stage-3 wave 3A integration (P-WORLD draws grass; docs/fusion-ports.md
     * bal-3a-grass).
     */
    FLAGS: { physics2: true, dupPrice: false, grass: true },
    on: function (name) {
      if (!hasOwn(G.fusion.FLAGS, name)) throw new Error('fusion flag ' + name + ' is not declared');
      var o = G.prefs.get('dev.fusionFlags');
      return hasOwn(o, name) ? o[name] : G.fusion.FLAGS[name];
    },
    /** Override a flag (true / false), or drop the override (undefined). */
    set: function (name, value) {
      if (!hasOwn(G.fusion.FLAGS, name)) throw new Error('fusion flag ' + name + ' is not declared');
      var o = {}, cur = G.prefs.get('dev.fusionFlags');
      for (var k in cur) o[k] = cur[k];
      if (value === undefined) delete o[name]; else o[name] = !!value;
      return G.prefs.set('dev.fusionFlags', o);
    },
  };

  // ------------------------------------------------------------------ errors
  G.errors = { count: 0, last: '', list: [] };
  /** True while a scenario builds and warms up its park before the first day (68-parkgen.js): the UI shows and plays nothing of it. */
  G.settingUp = false;
  /** Report a caught error without throwing (shown in the UI error badge). */
  G.reportError = function (err, where) {
    var msg = (where ? '[' + where + '] ' : '') + (err && err.message ? err.message : String(err));
    G.errors.count++;
    G.errors.last = msg;
    if (G.errors.list.length < 50) G.errors.list.push(msg);
    try { G.platform.log('error', msg, err && err.stack); } catch (e) { /* ignore */ }
    if (where !== 'event:error') G.events.emit('error', G.errors);
  };

  /** Scripted-testing / debug namespace; any file may attach helpers at load time. */
  G.debug = G.debug || {};

  // --------------------------------------------------------------- event bus
  var handlers = {};
  G.events = {
    /** Subscribe. Returns fn so it can be passed to off() later. */
    on: function (name, fn) {
      (handlers[name] || (handlers[name] = [])).push(fn);
      return fn;
    },
    off: function (name, fn) {
      var l = handlers[name];
      if (!l) return;
      var i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    },
    /** Emit synchronously. A throwing listener is reported, not propagated. */
    emit: function (name, a, b, c) {
      var l = handlers[name];
      if (!l || !l.length) return;
      if (l.length === 1) {
        try { l[0](a, b, c); } catch (e) { G.reportError(e, 'event:' + name); }
        return;
      }
      var copy = l.slice();
      for (var i = 0; i < copy.length; i++) {
        try { copy[i](a, b, c); } catch (e) { G.reportError(e, 'event:' + name); }
      }
    },
    count: function (name) { return handlers[name] ? handlers[name].length : 0; },
  };

  // -------------------------------------------------------------------- util
  var U = G.util = {
    clamp: function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; },
    lerp: function (a, b, t) { return a + (b - a) * t; },
    sign: function (v) { return v > 0 ? 1 : v < 0 ? -1 : 0; },
    /** Stateless integer hash of (x, y, seed) -> uint32. For visual variation. */
    hash: function (x, y, seed) {
      var h = (x | 0) * 374761393 + (y | 0) * 668265263 + ((seed | 0) + 1) * 2147483647;
      h = (h ^ (h >>> 13)) | 0;
      h = Math.imul(h, 1274126177);
      h ^= h >>> 16;
      return h >>> 0;
    },
    /** hash() mapped to [0, 1). */
    hash01: function (x, y, seed) { return U.hash(x, y, seed) / 4294967296; },
    /** Deep copy of plain JSON data. */
    clone: function (v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); },
    /** Remove the first occurrence of item from arr; returns true if removed. */
    remove: function (arr, item) {
      var i = arr.indexOf(item);
      if (i < 0) return false;
      arr.splice(i, 1);
      return true;
    },
    /** Shallow-assign own properties of src onto dst. */
    assign: function (dst, src) {
      if (src) for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) dst[k] = src[k];
      return dst;
    },
    dist2: function (ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; },
    /** Opposite direction. */
    opp: function (dir) { return (dir + 2) & 3; },
    /** Direction turned right (clockwise) n quarter turns. */
    turn: function (dir, n) { return (dir + n) & 3; },
  };

  // --------------------------------------------------------------------- rng
  // sfc32: small fast counter generator. State is four int32 kept in an array
  // so it can live in G.state and be saved.
  function rngStep(s) {
    var t = (s[0] + s[1] | 0) + s[3] | 0;
    s[3] = s[3] + 1 | 0;
    s[0] = s[1] ^ (s[1] >>> 9);
    s[1] = s[2] + (s[2] << 3) | 0;
    s[2] = (s[2] << 21) | (s[2] >>> 11);
    s[2] = s[2] + t | 0;
    return t >>> 0;
  }
  function rngSeedState(seed) {
    seed = seed | 0;
    var s = [seed ^ 0x2f6b3a15, Math.imul(seed, 0x9e3779b1) | 0, (seed << 13 | seed >>> 19) ^ 0x51a7c2e3, 1];
    for (var i = 0; i < 15; i++) rngStep(s);
    return s;
  }
  function makeRngApi(getState) {
    var api = {
      /** uint32 */
      next: function () { return rngStep(getState()); },
      /** float in [0, 1) */
      float: function () { return rngStep(getState()) / 4294967296; },
      /** integer in [0, n) */
      int: function (n) { return n <= 0 ? 0 : Math.floor(rngStep(getState()) / 4294967296 * n); },
      /** integer in [lo, hi] inclusive */
      range: function (lo, hi) { return lo + api.int(hi - lo + 1); },
      /** float in [lo, hi) */
      uniform: function (lo, hi) { return lo + (hi - lo) * api.float(); },
      /** true with probability p */
      chance: function (p) { return api.float() < p; },
      /** random array element (undefined for an empty array) */
      pick: function (arr) { return arr.length ? arr[api.int(arr.length)] : undefined; },
      /** in-place Fisher-Yates shuffle; returns arr */
      shuffle: function (arr) {
        for (var i = arr.length - 1; i > 0; i--) {
          var j = api.int(i + 1), t = arr[i];
          arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
      },
    };
    return api;
  }
  /**
   * The simulation RNG. Its state lives in G.state.rng, so it is saved and
   * restored with the game. ALL sim-layer randomness must come from here.
   */
  G.rng = makeRngApi(function () { return G.state.rng; });
  G.rng.seed = function (seed) { G.state.rng = rngSeedState(seed); };
  /** Independent generator (not saved): map generation, visual jitter, tests. */
  G.makeRng = function (seed) {
    var s = rngSeedState(seed);
    return makeRngApi(function () { return s; });
  };

  // ---------------------------------------------------------- module registry
  G.modules = [];
  /**
   * Register a feature module. All hooks are optional and are invoked in
   * registration (= file load) order:
   *   init(state, scenario)  new game: create your slice of G.state
   *   load(state)            after init AND after loading a save: rebuild caches
   *   setup(state, scenario) new game only, after every load hook: place
   *                          starting content through normal actions
   *   tick()                 every sim tick
   *   daily() weekly() monthly() yearly()   calendar rollovers
   * and two fields for the save format of the module's own slice of G.state:
   *   version                integer, 1 when absent; bump it when the shape of
   *                          the slice changes in a way `load` cannot default
   *   migrate                { fromVersion: function (state) {} }: each step
   *                          takes the slice from that version to the next,
   *                          in place; run before any `load` hook when a save
   *                          is older (G.migrateModules). A step must cope
   *                          with a save that has no slice of this module yet.
   * A new field that has a default needs neither: create it in `load`.
   */
  G.registerModule = function (def) {
    if (!def || !def.name) throw new Error('registerModule: name required');
    for (var i = 0; i < G.modules.length; i++) {
      if (G.modules[i].name === def.name) { G.modules[i] = def; return def; }
    }
    G.modules.push(def);
    return def;
  };
  G.getModule = function (name) {
    for (var i = 0; i < G.modules.length; i++) if (G.modules[i].name === name) return G.modules[i];
    return null;
  };
  /** Save format version of every registered module that has left version 1: { name: version }. */
  G.moduleVersions = function () {
    var out = {};
    for (var i = 0; i < G.modules.length; i++) if (G.modules[i].version > 1) out[G.modules[i].name] = G.modules[i].version | 0;
    return out;
  };
  /**
   * Names of the modules whose slice in `state` was written by a newer
   * version than this build has (state.mv against the registered versions).
   * A module this build does not have at all is not counted: its slice is
   * simply not used.
   */
  G.newerModules = function (state) {
    var mv = (state && state.mv) || {}, out = [];
    for (var name in mv) {
      var def = G.getModule(name);
      if (def && mv[name] > (def.version || 1)) out.push(name);
    }
    return out;
  };
  /**
   * Bring every module's slice of `state` up to this build: run the
   * migration steps of each module whose version in state.mv is lower, then
   * stamp state.mv. Called by G.loadState before the `load` hooks.
   */
  G.migrateModules = function (state) {
    var mv = state.mv || {};
    for (var i = 0; i < G.modules.length; i++) {
      var def = G.modules[i], want = def.version > 1 ? def.version | 0 : 1;
      for (var v = mv[def.name] > 1 ? mv[def.name] | 0 : 1; v < want; v++) {
        var step = def.migrate && def.migrate[v];
        if (!step) continue;
        try { step.call(def, state); } catch (e) { G.reportError(e, def.name + '.migrate.' + v); }
      }
    }
    // What this build did not migrate is kept as written (a module it lacks, or a newer one).
    var out = G.moduleVersions();
    for (var name in mv) if (out[name] === undefined || mv[name] > out[name]) { if (mv[name] > 1) out[name] = mv[name]; }
    state.mv = out;
  };
  /** Call hook `name` on every module, isolating failures per module. */
  G.runHook = function (name, a, b) {
    var mods = G.modules;
    for (var i = 0; i < mods.length; i++) {
      var fn = mods[i][name];
      if (!fn) continue;
      try { fn.call(mods[i], a, b); } catch (e) { G.reportError(e, mods[i].name + '.' + name); }
    }
  };

  // ------------------------------------------------------------ game lifecycle
  /** Persistent game state: plain JSON data only. Replaced by newGame/loadState. */
  G.state = null;

  /**
   * Start a new game.
   * @param {object} [opts]
   * @param {number} [opts.seed]      RNG seed (default: derived from time by the caller)
   * @param {number} [opts.mapSize]   tiles per side (default 64, max 96)
   * @param {boolean} [opts.sandbox]  sandbox rules (no objective); default true
   * @param {boolean} [opts.noMoney]  money is not tracked
   * @param {object} [opts.scenario]  scenario definition; see ARCHITECTURE.md
   *        (generator(state, scenario) may only build state.map; setup(state,
   *        scenario) runs after all modules are initialised and may call actions)
   * @returns {object} the new G.state
   */
  G.newGame = function (opts) {
    opts = opts || {};
    var sc = opts.scenario || {};
    var scenario = {
      id: sc.id || 'sandbox',
      seed: opts.seed !== undefined ? opts.seed : (sc.seed !== undefined ? sc.seed : 1),
      mapSize: opts.mapSize || sc.mapSize || G.C.DEFAULT_MAP,
      sandbox: opts.sandbox !== undefined ? !!opts.sandbox : (sc.sandbox !== undefined ? !!sc.sandbox : true),
      noMoney: opts.noMoney !== undefined ? !!opts.noMoney : !!sc.noMoney,
    };
    for (var k in sc) if (!(k in scenario)) scenario[k] = sc[k];
    if (opts.generator) scenario.generator = opts.generator;
    var state = {
      version: G.SAVE_VERSION,
      seed: scenario.seed | 0,
      scenarioId: scenario.id,
      sandbox: scenario.sandbox,
      rng: null,
      nextId: 1,
      mv: G.moduleVersions(),
    };
    if (G.state) G.events.emit('gameUnload');
    G.state = state;
    G.rng.seed(state.seed);
    G.runHook('init', state, scenario);
    G.runHook('load', state);
    // Starting content: every module's state and caches exist now, so actions
    // (with {free: true}) work. Module hooks first, then the scenario's own.
    G.runHook('setup', state, scenario);
    if (typeof scenario.setup === 'function') {
      try { scenario.setup(state, scenario); } catch (e) { G.reportError(e, 'scenario.setup'); }
    }
    G.events.emit('gameLoaded', { isNew: true, scenario: scenario });
    return state;
  };

  /**
   * Install an already-deserialised state object (used by G.save.load).
   * `ui` is the UI-only bag stored beside the state (camera etc.), if any.
   */
  G.loadState = function (state, ui) {
    if (G.state) G.events.emit('gameUnload');
    G.state = state;
    if (!state.rng) G.rng.seed(state.seed | 0);
    if (!state.nextId) state.nextId = 1;
    G.migrateModules(state);
    G.runHook('load', state);
    G.events.emit('gameLoaded', { isNew: false, ui: ui || null });
    return state;
  };

  /** Unique integer id within this game (saved). */
  G.newId = function () { return G.state.nextId++; };

  // ---------------------------------------------------------- player actions
  // Convention: every player action is fn(args, opts) -> {ok, cost, err}.
  //   opts.test === true  validate + price only, never mutate
  //   opts.free === true  execute without charging (scenario setup, refunds)
  // `err` is an i18n key (with optional `params`), `cost` is in cents
  // (negative = refund).
  G.ok = function (cost, extra) {
    var r = { ok: true, cost: cost | 0, err: null };
    if (extra) for (var k in extra) r[k] = extra[k];
    return r;
  };
  G.fail = function (err, params, extra) {
    var r = { ok: false, cost: 0, err: err || 'err.generic', params: params || null };
    if (extra) for (var k in extra) r[k] = extra[k];
    return r;
  };
  G.actions = {};
  /**
   * Define a player action with the standard test/execute/charge behaviour.
   * @param {string} name  unique, e.g. "path.place"
   * @param {object} def
   * @param {(args, opts) => object} def.check   pure validation + pricing;
   *        returns G.ok(cost, extra) or G.fail(errKey). MUST NOT mutate.
   * @param {(args, result, opts) => void} def.apply   performs the mutation;
   *        may add fields to `result`.
   * @param {string} [def.category]  finance category id (default "construction")
   * @param {(args, result) => ({x,y,z}|null)} [def.where]  world position for
   *        floating cost text; default uses args.x / args.y / args.z.
   * @returns {(args, opts) => {ok, cost, err}} the action function, also
   *        stored as G.actions[name].
   */
  G.defineAction = function (name, def) {
    function action(args, opts) {
      opts = opts || {};
      args = args || {};
      var r;
      try {
        r = def.check(args, opts);
      } catch (e) {
        G.reportError(e, 'action:' + name + '.check');
        return G.fail('err.generic');
      }
      if (!r || !r.ok) return r || G.fail('err.generic');
      var charge = !opts.free && r.cost > 0;
      if (charge && G.finance && !G.finance.canAfford(r.cost)) {
        return G.fail('err.noMoney', { cost: r.cost }, { cost: r.cost });
      }
      if (opts.test) return r;
      def.apply(args, r, opts);
      if (!opts.free && r.cost && G.finance) {
        var where = def.where ? def.where(args, r)
          : (args.x !== undefined && args.y !== undefined ? { x: args.x + 0.5, y: args.y + 0.5, z: args.z } : null);
        var cat = def.category || 'construction';
        if (r.cost > 0) G.finance.spend(r.cost, cat, where);
        else G.finance.earn(-r.cost, cat, where);
      }
      G.events.emit('action', name, args, r);
      return r;
    }
    action.actionName = name;
    G.actions[name] = action;
    return action;
  };

  /** Request a sound effect; the audio layer listens to the "sfx" event. */
  G.sfx = function (name, where) { G.events.emit('sfx', name, where); };
})();
