// 43-flatrides-more.js -- ten more flat ride types, sim half: the flat rides
// ported from Lift Hill Tycoon (A, MIT) as re-implementations in this game's
// units (docs/fusion/PLAN.md, track G-FLAT; one row each in
// docs/fusion-ports.md and docs/fusion-catalogue.md). They run on the 'flat'
// kind of 42-flatrides.js; three of them have named modes (`modeTable`).
// Drawing and animation are in 43-flatrides-more.ui.js.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, R = G.rides;

  // Breakdown kinds these types list (contract "Breakdown kinds", PLAN 3.0): registered here only
  // when missing, with exactly the contract's values, so R.breakDown never meets an unknown kind
  // whichever track's file defines them first.
  var KINDS = {
    restraintOpen: { fix: 300, hold: false },   // restraints will not lock: nobody may ride
    doorsShut: { fix: 300, hold: true },        // doors stuck shut: the riders wait inside
    doorsOpen: { fix: 300, hold: false },       // doors will not close: the show cannot start
  };
  Object.keys(KINDS).forEach(function (id) {
    R.BREAKDOWNS[id] = R.BREAKDOWNS[id] || { id: id, fix: KINDS[id].fix, hold: KINDS[id].hold };
  });
  var SPIN_BD = ['safety', 'restraint', 'restraintOpen', 'control'];      // A's swinging / spinning set
  var DOOR_BD = ['safety', 'doorsShut', 'doorsOpen'];                    // A's enclosed set

  function rt(e, i, n) { return { excitement: e, intensity: i, nausea: n }; }
  function mode(e, i, n, cycleTicks) { return { ratings: { e: e, i: i, n: n }, cycleTicks: cycleTicks }; }

  // Ratings: A's rating times (B / A) of a reference ride both games have, per component (PLAN 2.4;
  // the pairs and the resulting targets are in docs/fusion-catalogue.md). A has no spinner, so the
  // spinner group (topSpin, spaceRings, enterprise, scrambler) takes the mean ratio of the three
  // thrill pairs (ship, drop, simulator): e x1.429, i x1.345, n x1.466.
  // Costs: A's cost times the reference pair's B / A cost ratio (ship 0.465, drop 0.333, simulator
  // 0.423, haunted 0.467, ferris 0.461; spinner group 0.407); running costs the same way, except
  // the circus (the ferris pair's 1.0 gave $50, above every B ride: the mean pair ratio 0.5).
  // Reliability: A's value plus the reference pair's B - A offset.
  // Nausea above 6.4 (the most of any B flat ride) is eased under a soft ceiling,
  // n' = 6.4 + 1.1 (1 - exp(-(n - 6.4) / 1.1)), which stays below 7.5: guests refuse a ride whose
  // nausea is over 4 + 1.2 x their tolerance (at most 7.6, 50-guests.js `rate`), so the plain ratio
  // (up to 11.6 for topSpin's all-out mode) would make four of these rides ones nobody boards.
  // Heights: A's visual height in HU taken as zu (PLAN 2.4). Run lengths: about the length of the
  // reference ride's run in this game.
  var TYPES = [
    { id: 'crookedHouse', depart: ['quarter', 150, 900], category: 'gentle', tier: 3, w: 3, h: 3, height: 9, capacity: 10, cycleTicks: 300, cycles: 1, maxCycles: 1, ramp: 0,
      ratings: rt(2.09, 0.79, 2.04), cost: 61000, runCost: 1400, reliability: 93, exposure: 0, breakdowns: ['doorsShut', 'doorsOpen'],
      colors: ['#d9a35b', '#3fae5a', '#8a5a3c'] },
    { id: 'spaceRings', unit: 'rounds', category: 'gentle', tier: 3, w: 3, h: 3, height: 10, capacity: 4, cycleTicks: 70, cycles: 5, maxCycles: 10, ramp: 60,
      ratings: rt(2.14, 2.82, 7.44), cost: 49000, runCost: 800, reliability: 88, breakdowns: SPIN_BD,
      colors: ['#c8663a', '#3f7fe0', '#aab3bf'] },
    { id: 'circus', depart: ['quarter', 150, 900], category: 'gentle', tier: 2, w: 3, h: 3, height: 10, capacity: 24, cycleTicks: 600, cycles: 1, maxCycles: 1, ramp: 0,
      ratings: rt(3.67, 0.3, 0), cost: 115000, runCost: 2500, reliability: 0, exposure: 0,
      colors: ['#e8483f', '#fbfaf5', '#f6c93a'] },
    { id: 'twist', unit: 'rounds', category: 'thrill', tier: 3, w: 3, h: 3, height: 6, capacity: 18, cycleTicks: 80, cycles: 5, maxCycles: 10, ramp: 90,
      ratings: rt(3.3, 5.93, 6.34), cost: 74000, runCost: 3100, reliability: 87, breakdowns: SPIN_BD,
      colors: ['#9a55d4', '#f6c93a', '#fbfaf5'] },
    { id: 'scrambler', unit: 'rounds', category: 'thrill', tier: 3, w: 3, h: 3, height: 5, capacity: 12, cycleTicks: 70, cycles: 6, maxCycles: 10, ramp: 60,
      ratings: rt(3.14, 3.5, 4.98), cost: 61000, runCost: 2100, reliability: 87, breakdowns: SPIN_BD,
      colors: ['#f6c93a', '#fbfaf5', '#c8663a'] },
    { id: 'inverterShip', unit: 'swings', modes: true, category: 'thrill', tier: 3, w: 4, h: 3, height: 14, capacity: 12, cycleTicks: 90, cycles: 5, maxCycles: 10, ramp: 120,
      ratings: rt(5.34, 7.91, 7.3), cost: 130000, runCost: 3600, reliability: 86, breakdowns: SPIN_BD,
      colors: ['#2e4a8f', '#f6c93a', '#aab3bf'] },
    { id: 'cinema3d', unit: 'time', category: 'thrill', tier: 4, w: 3, h: 3, height: 9, capacity: 20, cycleTicks: 400, cycles: 1, maxCycles: 1, ramp: 0,
      ratings: rt(4.22, 2.64, 2.25), cost: 135000, runCost: 2200, reliability: 89, exposure: 0, breakdowns: DOOR_BD,
      modeDefault: 'filmCritters',
      modeTable: { filmCritters: mode(4.22, 2.64, 2.25, 400), filmStorm: mode(4.84, 3.36, 2.77, 440), filmOrbit: mode(4.47, 3.84, 3.29, 360) },
      colors: ['#2e4a8f', '#f6c93a', '#fbfaf5'] },
    { id: 'enterprise', unit: 'rounds', category: 'thrill', tier: 4, w: 4, h: 4, height: 14, capacity: 16, cycleTicks: 75, cycles: 6, maxCycles: 10, ramp: 120,
      ratings: rt(5.14, 6.05, 7.31), cost: 155000, runCost: 3700, reliability: 83, breakdowns: SPIN_BD,
      colors: ['#9a55d4', '#f6c93a', '#aab3bf'] },
    { id: 'topSpin', unit: 'time', category: 'thrill', tier: 4, w: 3, h: 3, height: 12, capacity: 12, cycleTicks: 420, cycles: 1, maxCycles: 2, ramp: 0,
      ratings: rt(7.86, 10.09, 7.37), cost: 142000, runCost: 4100, reliability: 83, breakdowns: SPIN_BD,
      modeDefault: 'intense',
      modeTable: { beginner: mode(6.14, 7.8, 6.69, 380), intense: mode(7.86, 10.09, 7.37, 420), berserk: mode(8.86, 12.51, 7.49, 460) },
      colors: ['#9bd13e', '#f6c93a', '#2e4a8f'] },
    { id: 'launchTower', unit: 'drops', category: 'thrill', tier: 4, w: 3, h: 3, height: 36, capacity: 8, cycleTicks: 150, cycles: 2, maxCycles: 4, ramp: 0,
      ratings: rt(5.89, 7.4, 4.09), cost: 133000, runCost: 3000, reliability: 82, breakdowns: SPIN_BD,
      modeDefault: 'launchUp',
      modeTable: { launchUp: mode(5.89, 7.4, 4.09, 150), launchDown: mode(5.31, 6.4, 3.66, 165) },
      colors: ['#f6c93a', '#2e4a8f', '#aab3bf'] },
  ];
  TYPES.forEach(function (d) {
    d.kind = 'flat';
    d.research = { category: d.category, tier: d.tier };
    // (the park generator draws them only where a spec names them: the management scenarios were calibrated
    // on parks without them, see docs/fusion-ports.md `bal-2a-parkgen`)
    d.parkgen = false;
    if (d.modeTable) for (var m in d.modeTable) d.modeTable[m].label = 'ride.op.mode.' + m;
    R.defineType(d);
  });

  G.i18n.add({
    en: {
      'ride.type.crookedHouse': 'Tilt-a-Cottage', 'ride.desc.crookedHouse': 'A cottage built all askew: floors slope, balls roll uphill and nobody walks straight.',
      'ride.type.spaceRings': 'Gyro Hoops', 'ride.desc.spaceRings': 'One rider strapped inside each set of nested hoops, tumbling every which way.',
      'ride.type.circus': 'Big Top Revue', 'ride.desc.circus': 'Acrobats, jugglers and a brass band under a striped tent. Stays dry in the rain.',
      'ride.type.twist': 'Octo Twirl', 'ride.desc.twist': 'Arms spin one way, the cars at their ends the other. Short and furious.',
      'ride.type.scrambler': 'Eggbeater', 'ride.desc.scrambler': 'Three spinning arms of cars that just miss each other at every turn.',
      'ride.type.inverterShip': 'Somersault Galleon', 'ride.desc.inverterShip': 'A boat that swings higher and higher until it goes right over the top.',
      'ride.type.cinema3d': 'Pop-Out Picture House', 'ride.desc.cinema3d': 'Glasses on: the film comes out of the screen at you. Three films to choose from.',
      'ride.type.enterprise': 'Upright Orbiter', 'ride.desc.enterprise': 'A wheel of gondolas spins up to speed, then tilts until it stands on end.',
      'ride.type.topSpin': 'Somersault Arms', 'ride.desc.topSpin': 'A row of seats between two arms flips riders over and over. Pick how wild.',
      'ride.type.launchTower': 'Rocket Mast', 'ride.desc.launchTower': 'Seats are fired up a tall mast, or down it, by compressed air.',
      'ride.op.mode.filmCritters': 'Critter Caper (film)', 'ride.op.mode.filmStorm': 'Thunderhead (film)', 'ride.op.mode.filmOrbit': 'Orbit Run (film)',
      'ride.op.mode.beginner': 'easy', 'ride.op.mode.intense': 'intense', 'ride.op.mode.berserk': 'all-out',
      'ride.op.mode.launchUp': 'launch upwards', 'ride.op.mode.launchDown': 'launch downwards',
    },
    zh: {
      'ride.type.crookedHouse': '倾斜小屋', 'ride.desc.crookedHouse': '整座小屋盖得东倒西歪：地板倾斜，小球往高处滚，谁都走不直。',
      'ride.type.spaceRings': '陀螺环', 'ride.desc.spaceRings': '每组套环里绑着一位游客，朝各个方向翻滚。',
      'ride.type.circus': '大篷杂技秀', 'ride.desc.circus': '条纹帐篷下有杂技、杂耍和铜管乐队。下雨也淋不着。',
      'ride.type.twist': '八爪飞转', 'ride.desc.twist': '转臂朝一边转，臂端的座舱朝另一边转。短暂而猛烈。',
      'ride.type.scrambler': '打蛋器转盘', 'ride.desc.scrambler': '三条旋转臂各挂一组座舱，每转一圈都险些撞在一起。',
      'ride.type.inverterShip': '筋斗帆船', 'ride.desc.inverterShip': '大船越荡越高，最后直接翻过顶端。',
      'ride.type.cinema3d': '立体放映厅', 'ride.desc.cinema3d': '戴上眼镜，画面从银幕里扑面而来。共有三部影片可选。',
      'ride.type.enterprise': '立轮飞旋', 'ride.desc.enterprise': '挂满吊舱的转轮越转越快，随后慢慢倾斜，直到整个竖起来。',
      'ride.type.topSpin': '倒立飞臂', 'ride.desc.topSpin': '两条转臂之间的一排座椅让游客一圈又一圈地翻转。激烈程度可选。',
      'ride.type.launchTower': '火箭塔', 'ride.desc.launchTower': '压缩空气把座椅沿高塔向上弹射，或者向下弹射。',
      'ride.op.mode.filmCritters': '小动物大冒险（影片）', 'ride.op.mode.filmStorm': '雷暴来袭（影片）', 'ride.op.mode.filmOrbit': '环轨飞行（影片）',
      'ride.op.mode.beginner': '轻松', 'ride.op.mode.intense': '激烈', 'ride.op.mode.berserk': '极限',
      'ride.op.mode.launchUp': '向上弹射', 'ride.op.mode.launchDown': '向下弹射',
    },
  });
  // The breakdown names, when the track that owns the breakdown table has not added them yet.
  if (!G.i18n.has('ride.bd.doorsShut')) {
    G.i18n.add({
      en: { 'ride.bd.restraintOpen': 'restraints will not lock', 'ride.bd.doorsShut': 'doors stuck shut', 'ride.bd.doorsOpen': 'doors will not close' },
      zh: { 'ride.bd.restraintOpen': '安全压杆无法锁定', 'ride.bd.doorsShut': '舱门卡死打不开', 'ride.bd.doorsOpen': '舱门无法关闭' },
    });
  }
})();
