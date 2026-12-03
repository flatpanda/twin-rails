// 42-flatrides.js -- flat rides, sim half: the 'flat' ride kind (load / run /
// unload state machine with operating options) and the catalogue of flat
// ride types. Drawing and animation are in 42-flatrides.ui.js.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, R = G.rides, U = G.util;

  var BOARD_TICKS = 4;        // one guest boards every 4 ticks
  var UNLOAD_TICKS = 3;       // one rider leaves every 3 ticks
  // (with a second gate, the 'gates' upgrade of the ride framework: in half the time, rounded up)
  function boardTicks(ride) { return ride.up && ride.up.gates ? Math.ceil(BOARD_TICKS / G.rides.UPGRADES.gates.speed) : BOARD_TICKS; }
  function unloadTicks(ride) { return ride.up && ride.up.gates ? Math.ceil(UNLOAD_TICKS / G.rides.UPGRADES.gates.speed) : UNLOAD_TICKS; }
  var EVAC = 900;             // riders held on a broken ride are let off after this many ticks
  var TEST_GAP = 60;          // pause between two test runs

  // Ride modes (types with `modes`): how hard the machine is driven. t: time of one cycle, e / i / n: ratings.
  var MODES = {
    mild: { t: 1.12, e: 0.94, i: 0.8, n: 0.72 },
    normal: { t: 1, e: 1, i: 1, n: 1 },
    wild: { t: 0.9, e: 1.06, i: 1.22, n: 1.3 },
  };
  var MODE_IDS = ['mild', 'normal', 'wild'];
  // Running backwards (types with `reverse`): much the same ride, a little odder on the stomach.
  var BACK = { e: 1.03, i: 1.04, n: 1.12 };
  var LOADS = ['any', 'quarter', 'half', 'full'];

  // Named modes (types with `modeTable`, contract "Flat-ride modes" in docs/fusion/PLAN.md 3.0):
  //   modeTable: { <modeId>: { ratings: {e, i, n} (absolute, B units) | mul: {e, i, n} (multipliers),
  //                            cycleTicks?: ticks of one cycle in this mode, label: i18n key } }
  //   modeDefault: the mode a new ride starts in (else the first key).
  // A type with a modeTable offers its own mode ids instead of mild / normal / wild; B's MODES
  // apply to types with `modes: true` and no table. Each entry is turned once into the same
  // {t, e, i, n} multipliers as MODES (relative to type.cycleTicks and type.ratings).
  function tableMode(type, id) {
    var tb = type.modeTable, m = tb[id] || tb[defaultMode(type)];
    if (!m._m) {
      var b = type.ratings, r = m.ratings, k = m.mul;
      m._m = {
        t: m.cycleTicks ? m.cycleTicks / type.cycleTicks : 1,
        e: r ? r.e / b.excitement : k ? k.e : 1,
        i: r ? r.i / b.intensity : k ? k.i : 1,
        n: r ? (b.nausea ? r.n / b.nausea : 1) : k ? k.n : 1,
      };
    }
    return m._m;
  }
  /** The mode a new ride of a type starts in ('normal' for B's mild / normal / wild). */
  function defaultMode(type) {
    if (!type.modeTable) return 'normal';
    return type.modeTable[type.modeDefault] ? type.modeDefault : Object.keys(type.modeTable)[0];
  }
  /** The mode ids a type offers, or null when it has no modes. */
  function modeIds(type) { return type.modeTable ? Object.keys(type.modeTable) : type.modes ? MODE_IDS : null; }

  function setPhase(ride, ph, t) { ride.ph = ph; ride.pt = t; }
  function modeOf(ride, type) {
    if (type.modeTable) return tableMode(type, ride.op.mode);
    return (type.modes && MODES[ride.op.mode]) || MODES.normal;
  }
  /** Ticks of one cycle (round, swing, drop) as the ride is set now. */
  function cycleTicks(ride, type) { return Math.round(type.cycleTicks * modeOf(ride, type).t); }
  /** Length of one run in ticks. */
  function runTicks(ride, type) { return cycleTicks(ride, type) * ride.op.cycles + (type.ramp || 0); }
  /** Riders needed before the ride leaves by itself. */
  function loadNeed(load, cap) { return load === 'full' ? cap : load === 'half' ? Math.ceil(cap / 2) : load === 'quarter' ? Math.ceil(cap / 4) : 1; }

  // How a ride leaves when nothing else is set: [load, minimum wait, maximum wait]. A type's `depart`
  // overrules it. A ride that fills leaves at once; one that does not waits for its load, but never
  // longer than the maximum wait after the first rider sat down.
  // Measured in the park the scripted player builds in the first scenario (13 flat rides, 400 guests,
  // two months, .tmp/rides-finish/loads.mjs): leaving with anybody after 3 s, as the rides did at
  // first, ran them 39 % full with 39 of 121 runs under a quarter full; half a load or 20 s, 49 % and
  // 25 of 103; half a load or 30 s (and the slide no longer leaving with one), 59 % and 2 of 88,
  // with more riders carried in the same time (777 against 697 and 715).
  var DEPART = ['half', 150, 900];
  /** Fill in the operating options a ride does not have yet (a new ride; one from an older save). */
  function defaults(ride, type) {
    var op = ride.op, d = type.depart || DEPART;
    if (op.load === undefined) op.load = d[0];
    if (op.minWait === undefined) op.minWait = d[1];
    if (op.maxWait === undefined) op.maxWait = d[2];
    if (op.cycles === undefined) op.cycles = type.cycles || 1;
    if (type.modeTable) { if (!type.modeTable[op.mode]) op.mode = defaultMode(type); }
    else if (type.modes && !MODES[op.mode]) op.mode = 'normal';
    if (type.reverse && op.dir !== 'backward') op.dir = 'forward';
  }

  var F = G.flatRides = {
    BOARD_TICKS: BOARD_TICKS, UNLOAD_TICKS: UNLOAD_TICKS, MODES: MODES, MODE_IDS: MODE_IDS, LOADS: LOADS,
    runTicks: runTicks, cycleTicks: cycleTicks, loadNeed: loadNeed, modeIds: modeIds, defaultMode: defaultMode,
    /** Convenience for tests and setup: define a flat ride type. */
    define: function (def) { def.kind = 'flat'; return R.defineType(def); },
  };

  R.registerKind('flat', {
    attraction: true, placed: true, elType: 'ride',
    create: function (ride, type) {
      // ph: 'idle' | 'load' | 'run' | 'unload'; pt: tick the phase began;
      // runT: length of the current run; fb / lb: tick the first / latest rider boarded
      // rp: what the run under way was started with ({c: cycles, m: mode, b: 1 backwards})
      ride.ph = 'idle'; ride.pt = 0; ride.runT = 0; ride.fb = 0; ride.lb = 0; ride.ur = 'done';
      defaults(ride, type);
    },
    /**
     * Every flat ride: minWait, maxWait, load, cycles. A type adds what its machine suggests:
     * `mode` (mild / normal / wild) for types with `modes`, the ids of its `modeTable` for types
     * with one (strings 'ride.op.mode.<id>'), `dir` (forward / backward) for types with
     * `reverse`. `cycles.unit` says what a cycle is on this ride ('rounds' | 'swings' | 'drops' | 'time');
     * a ride of one fixed length has cycles.min === cycles.max.
     */
    options: function (ride, type) {
      var o = {
        minWait: { min: 0, max: 1800, step: 30 },
        maxWait: { min: 0, max: 3600, step: 30 },       // 0 = wait as long as it takes
        load: { values: LOADS },
        cycles: { min: 1, max: type.maxCycles || type.cycles || 1, step: 1, unit: type.unit || 'rounds' },
      };
      var ids = modeIds(type);
      if (ids) o.mode = { values: ids };
      if (type.reverse) o.dir = { values: ['forward', 'backward'] };
      return o;
    },
    capacity: function (ride, type) { return type.capacity; },
    /** Flat rides can have a second loading gate (the 'gates' upgrade): boarding and unloading in half the time. */
    gates: true,
    cycleTicks: function (ride, type) {
      return runTicks(ride, type) + type.capacity * (boardTicks(ride) + unloadTicks(ride)) + ride.op.minWait;
    },
    baseRatings: function (ride, type) {
      // Longer rides are a little more exciting up to twice the standard
      // length, then they drag; intensity and nausea keep growing. The mode
      // and the direction come on top.
      var b = type.ratings, r = ride.op.cycles / (type.cycles || 1) - 1, m = modeOf(ride, type);
      var back = type.reverse && ride.op.dir === 'backward';
      var e = 1 + 0.12 * U.clamp(r, -0.6, 1) - 0.08 * Math.max(0, r - 1);
      return {
        excitement: b.excitement * e * m.e * (back ? BACK.e : 1),
        intensity: b.intensity * (1 + 0.16 * U.clamp(r, -0.6, 2)) * m.i * (back ? BACK.i : 1),
        nausea: b.nausea * (1 + 0.28 * U.clamp(r, -0.6, 2)) * m.n * (back ? BACK.n : 1),
      };
    },
    tick: function (ride, t) {
      var ph = ride.ph;
      if (ph === 'idle') {
        if (ride.status !== 'closed' && !ride.broken) setPhase(ride, 'load', t);
        return;
      }
      if (ph === 'load') {
        if (ride.broken) return;
        var n = ride.riders.length;
        if (ride.status === 'closed') { ride.ur = 'closed'; setPhase(ride, n ? 'unload' : 'idle', t); return; }
        var type = R.typeOf(ride), cap = type.capacity, go = false;
        if (ride.status === 'testing') go = t - ride.pt >= TEST_GAP;
        else {
          var bt = boardTicks(ride);
          if (n < cap && ride.queue.length && t - ride.lb >= bt && R.boardNext(ride)) {
            if (!n) ride.fb = t;
            ride.lb = t;
            n++;
          }
          if (n >= cap) go = t - ride.lb >= bt;
          else if (n > 0) {
            var w = t - ride.fb, need = loadNeed(ride.op.load, cap);
            if (n >= need && w >= ride.op.minWait && t - ride.lb >= BOARD_TICKS * 3) go = true;
            if (ride.op.maxWait > 0 && w >= ride.op.maxWait) go = true;
          }
        }
        if (go) {
          ride.runT = runTicks(ride, type);
          ride.rp = { c: ride.op.cycles, m: type.modes || type.modeTable ? ride.op.mode : 'normal', b: type.reverse && ride.op.dir === 'backward' ? 1 : 0 };
          setPhase(ride, 'run', t);
          G.sfx('ride.start', R.centre(ride));
        }
        return;
      }
      if (ph === 'run') {
        if (ride.broken) {
          // Riders are held on board and the run resumes after the repair, unless
          // the ride is closed meanwhile or the repair takes too long: then they are let off.
          if (ride.riders.length && (ride.status === 'closed' || t - ride.broken.since >= EVAC)) {
            ride.broken.hold = false;
            ride.ur = 'breakdown';
            setPhase(ride, 'unload', t);
          }
          return;
        }
        if (t - ride.pt >= ride.runT) {
          ride.st.cycles++;
          ride.tested = true;
          ride.ur = 'done';
          setPhase(ride, 'unload', t);
        }
        return;
      }
      // unload
      if (!ride.riders.length) { setPhase(ride, ride.status === 'closed' || ride.broken ? 'idle' : 'load', t); return; }
      // (the last to board gets off first: everybody else keeps the seat he is drawn in)
      if ((t - ride.pt) % unloadTicks(ride) === 0) R.release(ride, ride.riders[ride.riders.length - 1], ride.ur);
    },
    onBreakdown: function (ride, bk) {
      var t = G.state.clock.tick;
      if (ride.ph === 'run' && bk.hold) return;      // stuck mid-run with the riders on board
      bk.hold = false;
      if (ride.ph === 'run' || ride.ph === 'load') { ride.ur = 'breakdown'; setPhase(ride, 'unload', t); }
    },
    onFixed: function (ride, bk) {
      // A held run continues where it stopped.
      if (ride.ph === 'run') ride.pt += G.state.clock.tick - bk.since;
    },
    onStatus: function (ride, old, status) {
      // Switching between testing and open restarts loading; a running cycle finishes first.
      if (ride.ph === 'load') ride.pt = G.state.clock.tick;
    },
  });

  function rt(e, i, n) { return { excitement: e, intensity: i, nausea: n }; }
  // cost in cents; runCost in cents per ride hour; cycleTicks = one cycle
  // (revolution, swing, session); cycles = standard number per run.
  // unit: what a cycle is called on this ride; modes: has a mild and a wild
  // mode; reverse: can run backwards; depart: how a new one leaves (DEPART).
  var TYPES = [
    { id: 'carousel', unit: 'rounds', reverse: true, category: 'gentle', tier: 0, w: 3, h: 3, height: 11, capacity: 16, cycleTicks: 100, cycles: 4, maxCycles: 8, ramp: 60,
      ratings: rt(1.9, 0.6, 0.7), cost: 42000, runCost: 1600, reliability: 94, colors: ['#e8483f', '#f6c93a', '#fbfaf5'] },
    { id: 'slide', depart: ['half', 60, 450], category: 'gentle', tier: 0, w: 2, h: 2, height: 22, capacity: 6, cycleTicks: 110, cycles: 1, maxCycles: 1, ramp: 0,
      ratings: rt(1.5, 1.4, 0.6), cost: 28000, runCost: 900, reliability: 0, colors: ['#f28a2e', '#3f7fe0', '#fbfaf5'] },
    { id: 'cups', unit: 'rounds', modes: true, category: 'gentle', tier: 0, w: 3, h: 3, height: 8, capacity: 18, cycleTicks: 90, cycles: 4, maxCycles: 8, ramp: 60,
      ratings: rt(2.2, 1.8, 2.6), cost: 39000, runCost: 1700, reliability: 92, colors: ['#27b3a7', '#ef6aa8', '#fbfaf5'] },
    { id: 'bumper', unit: 'time', category: 'gentle', tier: 1, w: 4, h: 3, height: 9, capacity: 12, cycleTicks: 200, cycles: 2, maxCycles: 4, ramp: 0,
      ratings: rt(2.9, 2.6, 1.1), cost: 62000, runCost: 2200, reliability: 88, colors: ['#3f7fe0', '#f6c93a', '#e8483f'] },
    { id: 'ferris', unit: 'rounds', category: 'gentle', tier: 1, w: 4, h: 2, height: 34, capacity: 24, cycleTicks: 240, cycles: 2, maxCycles: 4, ramp: 60,
      ratings: rt(2.8, 0.5, 0.6), cost: 76000, runCost: 2000, reliability: 93, colors: ['#3cc4e8', '#fbfaf5', '#e8483f'] },
    { id: 'maze', depart: ['quarter', 150, 900], category: 'gentle', tier: 1, w: 4, h: 4, height: 6, capacity: 24, cycleTicks: 520, cycles: 1, maxCycles: 1, ramp: 0,
      ratings: rt(1.8, 0.4, 0.0), cost: 34000, runCost: 600, reliability: 0, exposure: 1, colors: ['#3fae5a', '#fbfaf5', '#e8483f'] },
    { id: 'haunted', modes: true, depart: ['quarter', 150, 900], category: 'gentle', tier: 2, w: 3, h: 3, height: 18, capacity: 12, cycleTicks: 340, cycles: 1, maxCycles: 1, ramp: 0,
      ratings: rt(3.3, 1.9, 0.6), cost: 70000, runCost: 1900, reliability: 92, exposure: 0, colors: ['#5c5fd6', '#5b6070', '#9bd13e'] },
    { id: 'lookout', unit: 'time', category: 'gentle', tier: 3, w: 2, h: 2, height: 44, capacity: 16, cycleTicks: 420, cycles: 1, maxCycles: 2, ramp: 0,
      ratings: rt(3.1, 0.4, 0.3), cost: 98000, runCost: 2400, reliability: 90, colors: ['#fbfaf5', '#e8483f', '#3f7fe0'] },
    { id: 'ship', unit: 'swings', modes: true, category: 'thrill', tier: 0, w: 5, h: 2, height: 22, capacity: 20, cycleTicks: 75, cycles: 6, maxCycles: 12, ramp: 90,
      ratings: rt(4.4, 4.8, 4.6), cost: 79000, runCost: 2600, reliability: 88, colors: ['#8a5a3c', '#f6c93a', '#e8483f'] },
    { id: 'swing', unit: 'rounds', reverse: true, category: 'thrill', tier: 1, w: 3, h: 3, height: 22, capacity: 20, cycleTicks: 80, cycles: 6, maxCycles: 10, ramp: 90,
      ratings: rt(3.9, 3.2, 2.9), cost: 69000, runCost: 2200, reliability: 90, colors: ['#f28a2e', '#3cc4e8', '#fbfaf5'] },
    { id: 'simulator', unit: 'time', modes: true, category: 'thrill', tier: 2, w: 3, h: 2, height: 12, capacity: 14, cycleTicks: 380, cycles: 1, maxCycles: 2, ramp: 0,
      ratings: rt(3.6, 4.2, 5.2), cost: 110000, runCost: 2800, reliability: 86, exposure: 0, colors: ['#fbfaf5', '#3f7fe0', '#5b6070'] },
    { id: 'spinner', unit: 'rounds', modes: true, category: 'thrill', tier: 2, w: 3, h: 3, height: 18, capacity: 16, cycleTicks: 70, cycles: 6, maxCycles: 10, ramp: 120,
      ratings: rt(5.1, 6.2, 6.4), cost: 125000, runCost: 3000, reliability: 84, colors: ['#9a55d4', '#f6c93a', '#fbfaf5'] },
    { id: 'drop', unit: 'drops', category: 'thrill', tier: 3, w: 2, h: 2, height: 48, capacity: 12, cycleTicks: 300, cycles: 1, maxCycles: 2, ramp: 0,
      ratings: rt(5.6, 7.4, 4.2), cost: 140000, runCost: 3200, reliability: 82, colors: ['#e8483f', '#fbfaf5', '#5b6070'] },
    { id: 'pendulum', unit: 'swings', modes: true, category: 'thrill', tier: 4, w: 3, h: 3, height: 22, capacity: 16, cycleTicks: 90, cycles: 5, maxCycles: 8, ramp: 120,
      ratings: rt(6.3, 7.0, 5.8), cost: 165000, runCost: 3600, reliability: 80, colors: ['#3f7fe0', '#f28a2e', '#fbfaf5'] },
  ];
  TYPES.forEach(function (d) {
    d.kind = 'flat';
    d.research = { category: d.category, tier: d.tier };
    R.defineType(d);
  });

  // Rides saved before a type had its own options get them at their standard setting.
  G.registerModule({
    name: 'flatrides',
    load: function (state) {
      var list = state.rides ? state.rides.list : [];
      for (var i = 0; i < list.length; i++) {
        var type = list[i].kind === 'flat' ? R.typeOf(list[i]) : null;
        if (type && list[i].op) defaults(list[i], type);
      }
    },
  });

  G.i18n.add({
    en: {
      'ride.type.carousel': 'Carousel', 'ride.desc.carousel': 'Painted horses circle under a striped canopy. Everybody starts here.',
      'ride.type.slide': 'Helter-Skelter', 'ride.desc.slide': 'Climb the tower, grab a mat and spiral back down.',
      'ride.type.cups': 'Spinning Cups', 'ride.desc.cups': 'Giant cups spin on a turning floor. Dizzy, in a nice way.',
      'ride.type.bumper': 'Bumper Cars', 'ride.desc.bumper': 'Electric cars under a roof and nobody minds a crash.',
      'ride.type.ferris': 'Sky Wheel', 'ride.desc.ferris': 'A slow big wheel with a view over the whole park.',
      'ride.type.maze': 'Hedge Maze', 'ride.desc.maze': 'Clipped hedges, dead ends and a flag in the middle.',
      'ride.type.haunted': 'Spook Manor', 'ride.desc.haunted': 'A creaky mansion full of harmless frights. Stays dry in the rain.',
      'ride.type.lookout': 'Lookout Tower', 'ride.desc.lookout': 'A turning cabin climbs a tall mast for the best view in the park.',
      'ride.type.ship': 'Galleon Swing', 'ride.desc.ship': 'A big boat swings higher and higher. Stomachs follow a moment later.',
      'ride.type.swing': 'Chair Swing', 'ride.desc.swing': 'Chairs on chains fly out as the crown spins and tilts.',
      'ride.type.simulator': 'Motion Theatre', 'ride.desc.simulator': 'A cabin on hydraulic legs shakes along with the film inside.',
      'ride.type.spinner': 'Star Spinner', 'ride.desc.spinner': 'Gondolas whirl on a tilting star of arms. Not after lunch.',
      'ride.type.drop': 'Sky Plunge', 'ride.desc.drop': 'A ring of seats is hauled up a tower and then simply let go.',
      'ride.type.pendulum': 'Giant Pendulum', 'ride.desc.pendulum': 'A spinning ring of seats on a huge swinging arm.',
    },
    zh: {
      'ride.type.carousel': '旋转木马', 'ride.desc.carousel': '彩绘木马在条纹顶棚下转圈。乐园的第一课。',
      'ride.type.slide': '旋转塔滑梯', 'ride.desc.slide': '爬上塔顶，拿张垫子，一路盘旋滑下来。',
      'ride.type.cups': '旋转杯', 'ride.desc.cups': '大杯子在转动的地板上打转，晕得刚刚好。',
      'ride.type.bumper': '碰碰车', 'ride.desc.bumper': '顶棚下的电动小车，撞了也没人在意。',
      'ride.type.ferris': '云霄摩天轮', 'ride.desc.ferris': '慢悠悠的大转轮，整个乐园尽收眼底。',
      'ride.type.maze': '树篱迷宫', 'ride.desc.maze': '修剪整齐的树篱、死胡同，还有中央的小旗。',
      'ride.type.haunted': '幽灵庄园', 'ride.desc.haunted': '吱呀作响的老宅，装满无伤大雅的惊吓。下雨也淋不着。',
      'ride.type.lookout': '观景塔', 'ride.desc.lookout': '旋转的观景舱沿高塔升起，全园最好的视野。',
      'ride.type.ship': '荡天帆船', 'ride.desc.ship': '大船越荡越高，胃要慢半拍才跟上。',
      'ride.type.swing': '飞椅', 'ride.desc.swing': '顶冠旋转倾斜，链条上的座椅向外飞起。',
      'ride.type.simulator': '动感影院', 'ride.desc.simulator': '液压支腿上的舱体随着影片一起摇晃。',
      'ride.type.spinner': '星形转盘', 'ride.desc.spinner': '座舱在倾斜的星形臂上飞旋。饭后慎玩。',
      'ride.type.drop': '云端坠落', 'ride.desc.drop': '一圈座椅被拉上塔顶，然后直接松手。',
      'ride.type.pendulum': '巨型摆锤', 'ride.desc.pendulum': '巨大的摆臂挂着一圈旋转的座椅。',
    },
  });
})();
