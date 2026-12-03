// 60-research.js -- research and development (G.research). At game start
// every G.content definition carrying research {category, tier >= 1} goes
// into the invention pool (lower tiers first; within a tier a seeded shuffle,
// arranged so that flat rides and stalls come early); funding buys daily
// progress through three stages, small projects (scenery, stalls) going
// faster than a new ride; a finished project unlocks the item and posts
// news. G.content.available() asks isAvailable().
// Track features (content kind `feature`: banked track, steep slopes,
// loops ...) are researched like everything else; G.research.hasFeature
// says whether a piece that needs one may be built (docs/fusion/PLAN.md
// contract 3.0; ported from Lift Hill Tycoon's track-feature research).
// State: G.state.research. SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;

  var CATS = ['gentle', 'thrill', 'coaster', 'water', 'transport', 'shop', 'scenery'];
  var COST = [0, 5000, 10000, 20000];  // cents per month for funding level 0..3
  var RATE = [0, 40, 70, 115];           // mean progress points per day on a project of size 1
  var STAGES = 3, STAGE_POINTS = 1000;   // 3000 points per invention: a flat ride takes 43 days at normal funding
  // How much work a project is, by category: a flower bed is no roller coaster. At normal
  // funding scenery takes about 17 days, a stall 26, a flat ride 43 and a tracked ride type 56,
  // which makes about one invention a month on average.
  var SIZE = { scenery: 0.4, shop: 0.6, gentle: 1, thrill: 1, coaster: 1.3, water: 1.3, transport: 1.3, feature: 0.6 };
  // Order inside a tier: two of the flat rides and stalls (a), a piece of scenery (c), another
  // flat ride or stall, a tracked ride type (b), scenery again; a class that has run out passes.
  var PATTERN = ['a', 'a', 'c', 'a', 'b', 'c'];
  // Where the current project is revealed: below the first share of its work the window only
  // says that ideas are being explored, below the second it names the field, after that the thing.
  var REVEAL = [0.2, 0.75];
  // A scenario's researchFocus category is picked first this often (percent), when one of its
  // items is no more than one tier ahead of the head of the list.
  var FOCUS = 65;

  // ------------------------------------------------------------ track features
  // Always there, never researched: plain track, gentle slopes, flat turns, brakes, stations,
  // water. Researchable ones are G.content defs of kind 'feature' (below), each with the
  // features it requires. A ride type grants what its track.special pieces imply (with their
  // requirements), so a type that is available can always build its own specialities.
  var ALWAYS = { flat: 1, gentle: 1, turn: 1, brakes: 1, station: 1, water: 1 };
  var FEATURES = [
    { id: 'banked', tier: 1, requires: [] },
    { id: 'steep', tier: 1, requires: [] },
    { id: 'slopedTurn', tier: 1, requires: [] },
    { id: 'photo', tier: 1, requires: [] },
    { id: 'rapids', tier: 2, requires: [] },
    { id: 'helix', tier: 2, requires: ['slopedTurn'] },
    { id: 'steepTurn', tier: 2, requires: ['steep'] },
    { id: 'loop', tier: 2, requires: ['steep'] },
    { id: 'booster', tier: 3, requires: [] },
    { id: 'halfLoop', tier: 3, requires: ['loop'] },
    { id: 'cork', tier: 3, requires: ['loop'] },
  ];
  // track.special entries (piece ids, or piece kinds) -> the feature they stand for
  var SPECIAL_FEATURE = {
    loop: 'loop', hlu: 'halfLoop', hld: 'halfLoop', hloop: 'halfLoop', cork: 'cork', scl: 'cork', scr: 'cork', screw: 'cork',
    bst: 'booster', booster: 'booster', pho: 'photo', photo: 'photo', rap: 'rapids', wfl: 'rapids', rapids: 'rapids', fall: 'rapids',
  };
  FEATURES.forEach(function (f) {
    G.content.register('feature', {
      id: f.id, nameKey: 'feature.' + f.id + '.name', descKey: 'feature.' + f.id + '.desc',
      research: { category: 'coaster', tier: f.tier }, requires: f.requires,
    });
  });
  function featureDef(fid) { return G.content.get('feature', fid); }
  /** fid and everything it requires, into `into` (a set). */
  function withRequires(fid, into) {
    if (into[fid]) return into;
    into[fid] = 1;
    var d = featureDef(fid), req = (d && d.requires) || [];
    for (var i = 0; i < req.length; i++) withRequires(req[i], into);
    return into;
  }
  /** Features a ride type grants: what its track.special pieces imply, with their requirements. */
  function grantsOf(type) {
    var out = {}, sp = type && type.track && type.track.special;
    for (var i = 0; sp && i < sp.length; i++) if (SPECIAL_FEATURE[sp[i]]) withRequires(SPECIAL_FEATURE[sp[i]], out);
    return out;
  }
  // Features granted by the ride types available now, cached per state and research revision.
  var granted = { state: null, rev: -1, set: null };
  var rev = 0;
  function grantedSet() {
    var r = G.state && G.state.research;
    if (granted.state === G.state && granted.rev === rev && granted.set) return granted.set;
    var set = {}, types = G.content.list('ride');
    for (var i = 0; i < types.length; i++) {
      if (!types[i].track || !types[i].track.special) continue;
      if (r && !RS.isAvailable('ride', types[i].id)) continue;
      var g = grantsOf(types[i]);
      for (var k in g) set[k] = 1;
    }
    granted.state = G.state; granted.rev = rev; granted.set = set;
    return set;
  }
  function featureKeys() {
    return G.content.list('feature').map(function (d) { return 'feature:' + d.id; });
  }

  // state.research = {
  //   funding: 0..3,
  //   priorities: { category: bool },    false = skip this category
  //   known: { 'kind:id': 1 },           invented or unlocked by the scenario
  //   locked: { 'kind:id': 1 },          never available in this game
  //   pool: ['kind:id', ...],            pending inventions in research order
  //   restricted: bool,                  scenario listed the researchable items
  //   current: 'kind:id' | null, stage: 0..2, points: 0..999,
  //   last: 'kind:id' | null, lastDay: int, done: int,
  //   acc: int,                          part of a cent of funding carried to the next day (in 1/30 cents)
  //   allUnlocked: bool                  sandbox option: everything available
  // }
  function st() { return G.state.research; }
  function keyOf(kind, id) { return kind + ':' + id; }
  function split(key) {
    var i = key.indexOf(':');
    return { kind: key.slice(0, i), id: key.slice(i + 1) };
  }
  function defOf(key) { var p = split(key); return G.content.get(p.kind, p.id); }
  function tierOf(def) { return def && def.research ? (def.research.tier | 0) : 0; }
  function catOf(def) { return (def && def.research && def.research.category) || 'scenery'; }
  function entry(key) {
    var p = split(key), def = G.content.get(p.kind, p.id);
    return { key: key, kind: p.kind, id: p.id, def: def, category: catOf(def), tier: tierOf(def) };
  }
  function toKey(v) { return typeof v === 'string' ? v : keyOf(v.kind, v.id); }
  function sizeOf(key) { return split(key).kind === 'feature' ? SIZE.feature : SIZE[catOf(defOf(key))] || 1; }
  function classOf(key) {
    if (split(key).kind === 'feature') return 'c';           // small projects, spread like scenery
    var c = catOf(defOf(key));
    return c === 'scenery' ? 'c' : c === 'coaster' || c === 'water' || c === 'transport' ? 'b' : 'a';
  }
  /** One tier's keys (already shuffled) in research order: see PATTERN. */
  function arrange(keys) {
    var q = { a: [], b: [], c: [] }, out = [], i, k = 0;
    for (i = 0; i < keys.length; i++) q[classOf(keys[i])].push(keys[i]);
    while (out.length < keys.length) {
      var want = PATTERN[k++ % PATTERN.length];
      var cls = q[want].length ? want : q.a.length ? 'a' : q.b.length ? 'b' : 'c';
      out.push(q[cls].shift());
    }
    return out;
  }

  /** Every researchable definition: [{key, tier}] sorted by key (stable base order). */
  function allInventions() {
    var out = [], kinds = G.content.kinds();
    for (var k = 0; k < kinds.length; k++) {
      var list = G.content.list(kinds[k]);
      for (var i = 0; i < list.length; i++) {
        if (tierOf(list[i]) > 0) out.push({ key: keyOf(kinds[k], list[i].id), tier: tierOf(list[i]) });
      }
    }
    out.sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });
    return out;
  }
  /** Research order: tier ascending; inside each tier a seeded shuffle, arranged by class (PATTERN). */
  function order(items, seed) {
    var rng = G.makeRng((seed | 0) ^ 0x5eed1ab), tiers = {}, keys = [], out = [], i;
    for (i = 0; i < items.length; i++) {
      if (!tiers[items[i].tier]) { tiers[items[i].tier] = []; keys.push(items[i].tier); }
      tiers[items[i].tier].push(items[i].key);
    }
    keys.sort(function (a, b) { return a - b; });
    for (i = 0; i < keys.length; i++) out = out.concat(arrange(rng.shuffle(tiers[keys[i]])));
    return out;
  }

  /** May this pool entry be worked on now? (Its field is switched on; a feature's requirements are there.) */
  function ready(r, key) {
    var def = defOf(key);
    if (!def) return false;                                // content no longer in the build
    if (r.priorities[catOf(def)] === false) return false;
    if (def.kind === 'feature') {
      for (var i = 0; def.requires && i < def.requires.length; i++) if (!RS.hasFeature(def.requires[i])) return false;
    }
    return true;
  }
  // A feature that gates no piece of any ride type (every type that can carry its pieces brings it) needs no
  // research: it is taken out of the list as soon as what it requires is there (G.track.gates). Researching
  // it would take time and unlock nothing. `granted` also counts the features of available ride types.
  function ungated(id) { return !!(G.track && G.track.gates) && !G.track.gates(id); }
  function dropFree(r, granted) {
    var changed = true, any = false, i;
    function have(q) { return !!(ALWAYS[q] || r.known['feature:' + q] || (granted && grantedSet()[q])); }
    while (changed) {
      changed = false;
      for (i = r.pool.length - 1; i >= 0; i--) {
        var p = split(r.pool[i]), def = p.kind === 'feature' ? featureDef(p.id) : null;
        if (!def) continue;
        if (!(granted && grantedSet()[p.id]) && !(ungated(p.id) && (def.requires || []).every(have))) continue;
        r.known[r.pool[i]] = 1; r.pool.splice(i, 1); changed = any = true;
      }
    }
    return any;
  }
  function pickNext() {
    var r = st(), i;
    r.current = null;
    // A feature that an available ride type already grants, or that gates nothing, needs no research of its own.
    if (dropFree(r, true)) rev++;
    var head = -1;
    for (i = 0; i < r.pool.length; i++) if (ready(r, r.pool[i])) { head = i; break; }
    if (head < 0) return null;
    r.current = r.pool[head];
    // A scenario's research focus: its field comes first most of the time (a stateless roll,
    // research does not consume the sim RNG), up to one tier ahead of the head of the list.
    if (r.focus && catOf(defOf(r.current)) !== r.focus &&
        G.util.hash(r.done, 92, G.state.seed) % 100 < FOCUS) {
      var lim = tierOf(defOf(r.current)) + 1;
      for (i = head + 1; i < r.pool.length; i++) {
        var d = defOf(r.pool[i]);
        if (d && catOf(d) === r.focus && tierOf(d) <= lim && ready(r, r.pool[i])) { r.current = r.pool[i]; break; }
      }
    }
    return r.current;
  }
  function complete(key, silent) {
    var r = st(), def = defOf(key), i = r.pool.indexOf(key);
    if (i >= 0) r.pool.splice(i, 1);
    r.known[key] = 1;
    rev++;
    if (r.current === key) { r.current = null; r.stage = 0; }
    if (silent) return;
    r.last = key;
    r.lastDay = G.state.clock.days;
    r.done++;
    var e = entry(key);
    G.news.post({
      kind: 'research', key: e.kind === 'feature' ? 'research.news.feature' : 'research.news.invented',
      params: { name: { key: def ? def.nameKey : 'research.unknown' }, category: { key: 'research.cat.' + e.category } },
    });
    G.sfx('research.done');
    G.events.emit('researchDone', { kind: e.kind, id: e.id, category: e.category });
  }

  var RS = G.research = {
    CATEGORIES: CATS,
    STAGES: STAGES,
    /** Monthly cost in cents of a funding level (default: the current one). */
    monthlyCost: function (level) { return COST[level === undefined ? st().funding : level] || 0; },
    funding: function () { return st().funding; },
    priority: function (category) { return st().priorities[category] !== false; },
    /** May the player build this definition right now? (G.content.available delegates here.) */
    isAvailable: function (kind, id) {
      var def = G.content.get(kind, id);
      if (!def) return false;
      if (kind === 'feature') return RS.hasFeature(id);
      var r = G.state && G.state.research;
      if (!r) return true;
      var key = keyOf(kind, id);
      if (r.locked[key]) return false;
      if (r.allUnlocked || tierOf(def) <= 0) return true;
      return !!r.known[key];
    },
    /** Track feature ids that never need research. */
    ALWAYS_FEATURES: Object.keys(ALWAYS),
    /**
     * May track that needs feature `fid` be built? True for the features that are always there,
     * without a research module or game, in a sandbox with everything unlocked, for an invented
     * feature, and for one a ride type that is available grants (contract 3.0).
     */
    hasFeature: function (fid) {
      if (ALWAYS[fid]) return true;
      var r = G.state && G.state.research;
      if (!r || !featureDef(fid)) return true;
      var key = 'feature:' + fid;
      if (r.locked[key]) return false;
      if (r.allUnlocked || r.known[key]) return true;
      return !!grantedSet()[fid];
    },
    /** Features a ride type grants when it is available (ids). */
    featuresOf: function (typeId) { return Object.keys(grantsOf(G.content.get('ride', typeId))); },
    /**
     * How much the research window may say about the current project:
     * 'none' (below 20 % of its work), 'category' (below 75 %) or 'name'.
     */
    reveal: function (e) {
      e = e || RS.current();
      if (!e) return 'none';
      return e.progress < REVEAL[0] ? 'none' : e.progress < REVEAL[1] ? 'category' : 'name';
    },
    /** The scenario's research focus (a category) or null. */
    focus: function () { return st().focus || null; },
    /**
     * No project is chosen yet, but one would be: something in the pool is in
     * an enabled field. (The first pick, and the one after a field was
     * switched back on, happen at the end of the day.)
     */
    waiting: function () {
      var r = st();
      if (r.current || r.allUnlocked) return false;
      for (var i = 0; i < r.pool.length; i++) if (ready(r, r.pool[i])) return true;
      return false;
    },
    /** Current project: {key, kind, id, def, category, tier, stage, progress (0..1 overall)} or null. */
    current: function () {
      var r = st();
      if (!r.current) return null;
      var e = entry(r.current);
      e.stage = r.stage;
      e.progress = (r.stage * STAGE_POINTS + r.points) / (STAGES * STAGE_POINTS);
      return e;
    },
    /** Expected days until the current project completes; -1 when nothing progresses. */
    eta: function () {
      var r = st();
      if (!r.current || r.funding <= 0 || r.allUnlocked) return -1;
      return Math.ceil(((STAGES - r.stage) * STAGE_POINTS - r.points) * sizeOf(r.current) / RATE[r.funding]);
    },
    /**
     * Days the average pending invention takes at a funding level (default:
     * the current one), over the fields that are switched on; -1 when there
     * is nothing to invent or no funding.
     */
    pace: function (level) {
      var r = st(), rate = RATE[level === undefined ? r.funding : level], work = 0, n = 0;
      if (!rate || r.allUnlocked) return -1;
      for (var i = 0; i < r.pool.length; i++) {
        var def = defOf(r.pool[i]);
        if (!def || r.priorities[catOf(def)] === false) continue;
        work += sizeOf(r.pool[i]); n++;
      }
      return n ? work * STAGES * STAGE_POINTS / rate / n : -1;
    },
    /**
     * Expected days until everything pending in the switched-on fields is
     * invented at the current funding (the project under way included);
     * -1 when nothing progresses.
     */
    etaAll: function () {
      var r = st(), rate = RATE[r.funding], points = 0;
      if (!rate || r.allUnlocked) return -1;
      for (var i = 0; i < r.pool.length; i++) {
        var key = r.pool[i], def = defOf(key);
        if (!def) continue;
        if (key === r.current) points += ((STAGES - r.stage) * STAGE_POINTS - r.points) * sizeOf(key);
        else if (r.priorities[catOf(def)] !== false) points += STAGES * STAGE_POINTS * sizeOf(key);
      }
      return points > 0 ? Math.ceil(points / rate) : -1;
    },
    /** Work in a project of this category against a flat ride (1): scenery 0.4, a stall 0.6, a tracked ride type 1.3. */
    projectSize: function (category) { return SIZE[category] || 1; },
    /** Last invention as an entry {key, kind, id, def, category}, or null. */
    last: function () { var r = st(); return r.last ? entry(r.last) : null; },
    /** Entries the player can build that came from research or a scenario unlock. */
    known: function () {
      var out = [];
      for (var k in st().known) out.push(entry(k));
      return out;
    },
    /** Entries still to be invented, in research order. */
    pending: function () {
      var r = st(), out = [];
      for (var i = 0; i < r.pool.length; i++) if (defOf(r.pool[i])) out.push(entry(r.pool[i]));
      return out;
    },
    /** Invent something at once (scenario scripts, cheats). */
    unlock: function (kind, id, silent) {
      if (!G.content.get(kind, id)) return false;
      var key = keyOf(kind, id), wasCurrent = st().current === key;
      complete(key, silent);
      if (wasCurrent) pickNext();
      return true;
    },
  };

  /** Set the funding level: {level: 0..3}. */
  RS.setFunding = G.defineAction('research.setFunding', {
    category: 'research',
    check: function (a) {
      var l = a.level | 0;
      return l >= 0 && l < COST.length && l === a.level ? G.ok(0, { level: l }) : G.fail('err.badValue');
    },
    apply: function (a, r) { st().funding = r.level; },
  });
  /** Switch a research category on or off: {category, on}. */
  RS.setPriority = G.defineAction('research.setPriority', {
    category: 'research',
    check: function (a) { return typeof a.category === 'string' && a.category ? G.ok(0) : G.fail('err.badValue'); },
    apply: function (a) {
      var r = st();
      r.priorities[a.category] = !!a.on;
      // A project that has not left the idea stage follows the new priorities.
      if (!r.current || r.stage === 0) pickNext();
    },
  });
  /** Sandbox option "everything unlocked": {on}. */
  RS.setAllUnlocked = G.defineAction('research.setAllUnlocked', {
    category: 'research',
    check: function () { return G.state.sandbox ? G.ok(0) : G.fail('research.err.sandboxOnly'); },
    apply: function (a) { st().allUnlocked = !!a.on; rev++; G.events.emit('researchDone', null); },
  });

  /** Debug: make everything buildable (any game mode). */
  G.debug.unlockAll = function (on) { st().allUnlocked = on !== false; rev++; G.events.emit('researchDone', null); return st().allUnlocked; };

  G.registerModule({
    name: 'research',
    // 2: track features (kind 'feature' in known / pool), featAll, focus
    version: 2,
    migrate: {
      // A game saved before track features had every piece its rides allowed: all features invented.
      1: function (state) {
        var r = state.research;
        if (!r) return;
        var keys = featureKeys();
        for (var i = 0; i < keys.length; i++) r.known[keys[i]] = 1;
        r.featAll = true;
      },
    },
    init: function (state, sc) {
      var o = (sc && sc.research) || {}, i, key;
      // features: [fid, ...] invented at the start (the scenario's research block or the scenario
      // itself); absent: every feature is there, as in every scenario made before features existed.
      var feats = o.features || (sc && sc.features) || null, focus = o.researchFocus || (sc && sc.researchFocus) || null;
      var r = state.research = {
        funding: o.funding >= 0 && o.funding < COST.length ? o.funding | 0 : 2,
        priorities: {}, known: {}, locked: {}, pool: [], restricted: !!o.researchable,
        current: null, stage: 0, points: 0, last: null, lastDay: -1, done: 0, acc: 0,
        allUnlocked: !!o.allUnlocked, featAll: !feats, focus: CATS.indexOf(focus) >= 0 ? focus : null,
      };
      rev++;
      for (i = 0; i < CATS.length; i++) r.priorities[CATS[i]] = !(o.priorities && o.priorities[CATS[i]] === false);
      // Features there from the start never enter the pool (nor its shuffle, so a scenario
      // without a features list researches in exactly the order it did before features existed).
      var startFeat = {};
      if (feats) for (i = 0; i < feats.length; i++) startFeat['feature:' + feats[i]] = 1;
      else featureKeys().forEach(function (k) { startFeat[k] = 1; });
      for (key in startFeat) if (defOf(key)) r.known[key] = 1;
      var items = allInventions().filter(function (it) { return !startFeat[it.key]; });
      if (o.researchable) {
        var want = {};
        for (i = 0; i < o.researchable.length; i++) want[toKey(o.researchable[i])] = 1;
        // features not there at the start stay researchable unless the list is about features too
        var listsFeat = o.researchable.some(function (v) { return toKey(v).indexOf('feature:') === 0; });
        items = items.filter(function (it) { return want[it.key] || (!listsFeat && it.key.indexOf('feature:') === 0); });
      }
      r.pool = order(items, state.seed);
      // (taken out after the shuffle, so the rest of the list keeps its order)
      dropFree(r, false);
      for (i = 0; o.unlocked && i < o.unlocked.length; i++) {
        key = toKey(o.unlocked[i]);
        if (!defOf(key)) continue;
        r.known[key] = 1;
        if (r.pool.indexOf(key) >= 0) r.pool.splice(r.pool.indexOf(key), 1);
      }
      for (i = 0; o.locked && i < o.locked.length; i++) {
        key = toKey(o.locked[i]);
        r.locked[key] = 1;
        delete r.known[key];
        if (r.pool.indexOf(key) >= 0) r.pool.splice(r.pool.indexOf(key), 1);
      }
    },
    load: function (state) {
      if (!state.research) this.init(state, null);
      rev++;
      // Content added to the build after this game was started joins the pool (a feature is
      // simply there in a game that started with every feature).
      var r = state.research;
      if (!r.restricted) {
        var have = {}, fresh = [], i, items = allInventions();
        for (i = 0; i < r.pool.length; i++) have[r.pool[i]] = 1;
        for (i = 0; i < items.length; i++) {
          if (have[items[i].key] || r.known[items[i].key] || r.locked[items[i].key]) continue;
          if (r.featAll && items[i].key.indexOf('feature:') === 0) r.known[items[i].key] = 1;
          else fresh.push(items[i]);
        }
        if (fresh.length) r.pool = r.pool.concat(order(fresh, state.seed));
      }
      dropFree(r, false);        // (a save from before G.track.gates may still list loops)
      if (r.current && r.pool.indexOf(r.current) < 0) { r.current = null; r.stage = 0; }
    },
    daily: function () {
      var r = st();
      if (r.allUnlocked) return;
      if (!r.current && !pickNext()) return;
      var rate = RATE[r.funding];
      if (!rate) return;
      // Whole cents a day; the remainder is carried, so a month costs exactly what the window says.
      var due = (r.acc || 0) + COST[r.funding], pay = Math.floor(due / G.C.DAYS_PER_MONTH);
      r.acc = due - pay * G.C.DAYS_PER_MONTH;
      G.finance.spend(pay, 'research');
      // Stateless +-20 % jitter: research does not consume the sim RNG.
      var j = Math.round(rate * 0.2);
      r.points += Math.round((rate + (G.util.hash(G.state.clock.days, 91, G.state.seed) % (2 * j + 1)) - j) / sizeOf(r.current));
      while (r.points >= STAGE_POINTS) {
        r.points -= STAGE_POINTS;
        if (++r.stage >= STAGES) {
          complete(r.current, false);
          if (!pickNext()) { r.points = 0; break; }
        }
      }
    },
  });

  G.i18n.add({
    en: {
      'research.news.invented': 'Research complete: {name} is now available ({category}).',
      'research.unknown': 'New design',
      'research.err.sandboxOnly': 'Only available in sandbox games',
      'research.cat.gentle': 'Gentle rides', 'research.cat.thrill': 'Thrill rides', 'research.cat.coaster': 'Roller coasters',
      'research.cat.water': 'Water rides', 'research.cat.transport': 'Transport rides', 'research.cat.shop': 'Shops and stalls',
      'research.cat.scenery': 'Scenery and theming',
      'research.news.feature': 'Research complete: tracked rides can now be built with {name}.',
      'research.kind.feature': 'Track feature',
      'feature.banked.name': 'Banked track', 'feature.banked.desc': 'Track that leans into its curves, and the transitions into and out of the lean.',
      'feature.steep.name': 'Steep slopes', 'feature.steep.desc': 'Steep climbs and drops, with the pieces that lead into them.',
      'feature.slopedTurn.name': 'Climbing turns', 'feature.slopedTurn.desc': 'Quarter turns that rise or fall as they go round.',
      'feature.helix.name': 'Helices', 'feature.helix.desc': 'Spiralling climbs and descents.',
      'feature.steepTurn.name': 'Steep turns', 'feature.steepTurn.desc': 'Quarter turns on a steep slope.',
      'feature.loop.name': 'Vertical loops', 'feature.loop.desc': 'A full loop that turns the riders upside down.',
      'feature.halfLoop.name': 'Half loops', 'feature.halfLoop.desc': 'Half a loop with a roll out, leaving the other way.',
      'feature.cork.name': 'Corkscrews', 'feature.cork.desc': 'Twisting inversions: corkscrews and barrel rolls.',
      'feature.booster.name': 'Booster tyres', 'feature.booster.desc': 'Powered wheels that push a train back up to speed.',
      'feature.photo.name': 'Ride cameras', 'feature.photo.desc': 'A camera on the track that photographs every train.',
      'feature.rapids.name': 'Rapids and waterfalls', 'feature.rapids.desc': 'Rough water and falls for boat rides.',
    },
    zh: {
      'research.news.invented': '研发完成：{name}现已可用（{category}）。',
      'research.unknown': '新设计',
      'research.err.sandboxOnly': '仅在沙盒模式下可用',
      'research.cat.gentle': '温和设施', 'research.cat.thrill': '刺激设施', 'research.cat.coaster': '过山车',
      'research.cat.water': '水上设施', 'research.cat.transport': '交通设施', 'research.cat.shop': '商店',
      'research.cat.scenery': '景观与主题',
      'research.news.feature': '研发完成：轨道设施现在可以使用{name}了。',
      'research.kind.feature': '轨道技术',
      'feature.banked.name': '倾斜轨道', 'feature.banked.desc': '在弯道中向内倾斜的轨道，以及进出倾斜的过渡段。',
      'feature.steep.name': '陡坡', 'feature.steep.desc': '陡峭的爬升与俯冲，以及衔接它们的轨道段。',
      'feature.slopedTurn.name': '爬升弯道', 'feature.slopedTurn.desc': '一边转弯一边升降的四分之一弯道。',
      'feature.helix.name': '螺旋盘道', 'feature.helix.desc': '盘旋上升或下降的轨道。',
      'feature.steepTurn.name': '陡坡弯道', 'feature.steepTurn.desc': '在陡坡上转弯的四分之一弯道。',
      'feature.loop.name': '垂直回环', 'feature.loop.desc': '让乘客头朝下转一整圈的回环。',
      'feature.halfLoop.name': '半回环', 'feature.halfLoop.desc': '半个回环加一次翻转，掉头驶离。',
      'feature.cork.name': '螺旋翻滚', 'feature.cork.desc': '扭转式翻转：螺旋翻滚与横滚。',
      'feature.booster.name': '加速段', 'feature.booster.desc': '把列车重新推回高速的动力轮胎。',
      'feature.photo.name': '拍照点', 'feature.photo.desc': '装在轨道旁、为每列车拍照的相机。',
      'feature.rapids.name': '激流与瀑布', 'feature.rapids.desc': '供船类设施使用的湍急水流与跌水。',
    },
  });
})();
