// 49-tracktypes-more.js -- tracked ride types ported from Lift Hill Tycoon
// (docs/fusion/PLAN.md wave 2B, track G-COASTERS; rows in docs/fusion-ports.md):
// their type rows, the built-in layouts re-authored on this game's pieces and
// what a test lap of each measures. Display names are this game's own.
// Car shapes and station looks are in 49-tracktypes-more.ui.js.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, R = G.rides, T = G.track;

  // The field meanings are those of 48-tracktypes.js. Ratings: a `rate` row derived from the nearest type of
  // this game (Lift Hill Tycoon's rating multipliers are not converted, PLAN 2.4).
  // Research: all five at tier 6, after the whole of the existing pool. In their natural tiers (ghost train and
  // chairlift 3, stand-up and swinging coaster 4, inverted 5) they reshuffled those tiers and the scripted play
  // of the classic scenarios moved with it (foghorn and lanterns lost under sensible play): where they belong
  // is the wave 2B BALANCE step's call (docs/fusion-ports.md, the G-COASTERS rows).
  // parkgen: false keeps the park generator to the types its management scenarios were calibrated on (as the
  // wave 2A flat rides, docs/fusion-ports.md bal-2a-parkgen); a spec may still list them.
  var BD_COASTER = ['safety', 'safety', 'safety', 'restraint', 'restraint', 'restraintOpen', 'restraintOpen', 'vehicle', 'control', 'lift', 'brakes', 'brakes'];
  var TYPES = [
    // Stand-up coaster (Lift Hill Tycoon `standup`): the looping coaster's track, riders stand in their cars
    // with a shoulder harness. Rated from the looping coaster: standing makes a lap more intense and a little
    // more queasy (A's multipliers i x1.1, n x1.1 against its looper, as a direction only).
    { id: 'standUpCoaster', category: 'coaster', family: 'steel', station: 'wing', tier: 6,
      track: { slope: 6, bank: true, radii: [2, 3], helix: true, sbend: true, chain: true, special: ['brk', 'pho', 'loop', 'hlu', 'hld', 'scl', 'scr', 'cork', 'bst'] },
      maxHeight: 46, pieceCost: 6200, supCost: 230, car: { len: 2.3, seats: 4, shape: 'standup' }, minCars: 3, maxCars: 7, cars: 5, maxTrains: 3,
      powered: 0, chainSpeed: 3, lift: [1.8, 4], maxLaps: 3, brakeSpeed: 5, friction: 0.012, drag: 0.0009,
      rate: { e: 2.3, i: 1.8, n: 1.35, em: 1, im: 1.05, nm: 1.05, req: { drop: 12, inversions: 1 }, minTime: 15 },
      breakdowns: BD_COASTER, cost: 450000, runCost: 5800, reliability: 89, parkgen: false, colors: ['#e8483f', '#fbfaf5', '#5b6070'] },
    // Ghost train (Lift Hill Tycoon `ghost`): little driven cars on a rail through a dark house. Rated from the
    // car ride by the ratio rule on A's bases (e 1.9 / 1.0, i 0.4 / 0.2, n 0.1 / 0.1 against A's car ride);
    // A's cruising speed 3 m/s against its car ride's 4 gives 1.65 m/s here. The cars stay indoors
    // (shelter: no rain), and the doors of the house can jam.
    { id: 'ghostTrain', category: 'gentle', family: 'rail', station: 'house', tier: 6, shelter: true, exposure: 0,
      track: { slope: 2, bank: false, radii: [1, 2, 3], helix: false, sbend: true, chain: false, special: [] },
      maxHeight: 8, pieceCost: 1700, supCost: 220, car: { len: 2, seats: 2, shape: 'ghost' }, minCars: 1, maxCars: 3, cars: 2, trains: 4, maxTrains: 8,
      powered: 1.65, maxLaps: 3, friction: 0, drag: 0,
      rate: { e: 2.85, i: 0.6, n: 0.2, em: 0.8, im: 0.3, nm: 0.2 },
      breakdowns: ['safety', 'safety', 'restraint', 'restraintOpen', 'vehicle', 'doorsShut', 'doorsOpen'],
      cost: 90000, runCost: 1800, reliability: 95, parkgen: false, colors: ['#2d2a3a', '#7fd45a', '#8a5a9e'] },
    // Inverted coaster (Lift Hill Tycoon `inverted`, plan item W1): the cars hang under the rail, riders' feet
    // free. hang: the piece's centreline is where the riders are and the rail runs hangDepth zu (3: 2.4 m)
    // above it along the track's up (46-track.ui.js draws it so), which keeps the rail and the cars inside the
    // element range a piece already claims (rails + CLEAR, 4 zu): a footpath under it needs the riders' 4 zu of
    // headroom, and the rail is 3 zu above that; g forces are measured where the riders are. Rated from the
    // looping coaster with half of A's step from its corkscrew coaster to its inverted one (base e x1.25,
    // i and n x1.33): e 2.3 -> 2.6, i 1.6 -> 1.85, n 1.2 -> 1.4.
    { id: 'invertedCoaster', category: 'coaster', family: 'steel', hang: true, hangDepth: 3, station: 'hangar', tier: 6,
      track: { slope: 6, bank: true, radii: [2, 3], helix: true, sbend: true, chain: true, special: ['brk', 'pho', 'loop', 'hlu', 'hld', 'scl', 'scr', 'cork'] },
      maxHeight: 50, pieceCost: 6600, supCost: 260, car: { len: 2.2, seats: 4, shape: 'inverter' }, minCars: 3, maxCars: 7, cars: 5, maxTrains: 3,
      powered: 0, chainSpeed: 3, lift: [1.8, 4], maxLaps: 3, brakeSpeed: 5, friction: 0.012, drag: 0.001,
      rate: { e: 2.6, i: 1.85, n: 1.4, em: 1, im: 1, nm: 1, req: { drop: 12, inversions: 1 }, minTime: 15 },
      breakdowns: BD_COASTER, cost: 520000, runCost: 6400, reliability: 88, parkgen: false, colors: ['#9a55d4', '#f6c93a', '#2d3a6a'] },
    // Swinging coaster (Lift Hill Tycoon `suspended`): hanging like the inverted coaster, but each
    // train's cars swing out in the turns (swing: their largest angle, A's 1.05 rad; the pendulum is in
    // 47-trains.js). No banking and no inversions; steep drops, which A's type lacked, because a swinging
    // train without them stays slow. Rated from the looping coaster with the intensity lowered (its riders feel
    // no lateral g, which lowers it more) and nausea raised for the swaying (A's n x1.25 against its looper).
    { id: 'swingCoaster', category: 'coaster', family: 'steel', hang: true, hangDepth: 3, swing: 1.05, station: 'hangar', tier: 6,
      track: { slope: 6, bank: false, radii: [2, 3], helix: true, sbend: true, chain: true, special: ['brk', 'pho'] },
      maxHeight: 40, pieceCost: 5400, supCost: 240, car: { len: 2.2, seats: 2, shape: 'swinger' }, minCars: 3, maxCars: 7, cars: 5, maxTrains: 3,
      powered: 0, chainSpeed: 2.8, lift: [1.6, 3.6], maxLaps: 3, brakeSpeed: 5, friction: 0.014, drag: 0.001,
      rate: { e: 2.4, i: 1.2, n: 1.5, em: 1, im: 0.9, nm: 1.1, req: { drop: 10 }, minTime: 15 },
      breakdowns: BD_COASTER, cost: 380000, runCost: 5200, reliability: 90, parkgen: false, colors: ['#f28a2e', '#fbfaf5', '#5b6070'] },
    // Chairlift (Lift Hill Tycoon `chairlift`): chairs for two on a cable that never stops (cable: the mode in
    // 47-trains.js, cableStep), evenly spaced round a circuit with up to four stations, so it carries guests
    // across the park like the monorail. Each chair is a "train" of one car; the chairs hang (hangDepth) and
    // sway a little (swing). Speed: A's 3 m/s against its railway's 5 on this game's railway (3.2 m/s) would be
    // 1.9 m/s; 2.2, so that a line across the park is worth the wait. Rated from the monorail's transport row
    // (A's chairlift base e 1.4 against its railway 1.2: a little more for the view).
    { id: 'chairlift', category: 'transport', family: 'steel', hang: true, hangDepth: 3, cable: true, swing: 0.6, station: 'hangar', tier: 6,
      track: { slope: 6, bank: false, radii: [2, 3], helix: false, sbend: true, chain: false, special: [], stations: 4 },
      maxHeight: 40, pieceCost: 2200, supCost: 160, car: { len: 1.5, seats: 2, shape: 'chair' }, minCars: 1, maxCars: 1, cars: 1, trains: 16, maxTrains: 40,
      powered: 2.2, maxLaps: 2, friction: 0, drag: 0,
      rate: { e: 2, i: 0.3, n: 0.2, em: 0.8, im: 0.3, nm: 0.2 },
      breakdowns: ['safety', 'safety', 'restraint', 'restraintOpen', 'control'], cost: 160000, runCost: 2600, reliability: 95, exposure: 1, parkgen: false,
      colors: ['#5b6070', '#f6c93a', '#8a8f9c'] },
  ];
  TYPES.forEach(function (d) {
    d.kind = 'tracked';
    d.w = 3; d.h = 2; d.height = 10;
    d.research = { category: d.category, tier: d.tier };
    delete d.tier;
    R.defineType(d);
  });

  // Built-in layouts (piece strings as in 48-tracktypes.js), re-authored on this game's pieces after the
  // length and height class of Lift Hill Tycoon's designs for the type (A src/11_trackdefs.js designs).
  var DESIGNS = [
    // Stand-up: the turn at the top of the lift, a dive into a loop and a twist, home over a dip.
    // Kneeknocker: a camera on the way out, then two twists in a row low over the ground. (The level run to
    // the lift carries the chain: there a gravity train would crawl, and the lap estimate with it.)
    { id: 'tallStory', type: 'standUpCoaster',
      pieces: 'stn*3 s00+*6 s0u+ suU+ sUU+*2 sUu+ Lu0+ tr2 tr2 s0d sdD sDD LDd Ld0 loop cork brk s0d sd0 tr2 tr2' },
    { id: 'kneeKnocker', type: 'standUpCoaster',
      pieces: 'stn*3 s00+*5 pho s0u+ suU+ sUU+*2 sUu+ Lu0+ tl2 tl2 s0d sdD sDD LDd Ld0 cork cork brk s0d sd0 tl2 tl2' },
    // Ghost train: Cobweb Lane, a twisting run on one level; Creaking Stair, a hump over a step in the house
    // and a slalom back.
    { id: 'cobwebLane', type: 'ghostTrain', pieces: 'stn*2 s00*2 tr1 tl1 tl1 tr1 s00 tr2 tr2 s00*2 tl1 tr1 tr1 tl1 s00*3 tr2 tr2',
      entrance: [0, -1], exit: [1, -1] },
    { id: 'creakingStair', type: 'ghostTrain', pieces: 'stn*2 s00 s0u su0 s00*2 s0d sd0 tr2 tr2 xl tl1 tr1 tr1 tl1 xr s00 tr2 tr2',
      entrance: [0, -1], exit: [1, -1] },
    // Inverted: Owl Swoop turns at the top of the lift in a falling helix, dives and loops; Roost Run passes a
    // camera, turns at the top, twists and loops.
    { id: 'owlSwoop', type: 'invertedCoaster',
      pieces: 'stn*3 s00+ s0u+ suU+ sUU+*2 sUu+ su0+ b0r Sr0d Hr2d*2 Bdr0 sdD sDd sd0 loop brk s0d sd0 brk*2 tr2 tr2' },
    { id: 'roostRun', type: 'invertedCoaster',
      pieces: 'stn*3 s00+*5 pho s0u+ suU+ sUU+*2 sUu+ Lu0+ tl2 tl2 s0d sdD sDD LDd Ld0 cork loop brk s0d sd0 tl2 tl2' },
    // Suspended: Pendulum Run, a drop into a wide turn taken at speed and home over a hill; Sycamore Spin, a
    // falling helix at the top and a long gentle glide down.
    { id: 'pendulumRun', type: 'swingCoaster',
      pieces: 'stn*3 s0u+ suU+ sUU+ sUu+ su0+ s0d sdD sDd sd0 tr3 tr3 s0d sd0 s0u su0 s0d sdd sd0 s0d sd0 brk*3 tr3 tr3' },
    { id: 'sycamoreSpin', type: 'swingCoaster',
      pieces: 'stn*3 s0u+ suU+ sUU+*2 sUu+ su0+ s0d hr2d hr2d sdd*6 sd0 brk*3 tr2 tr2' },
    // Chairlift: Ridge Line, point to point over a rise between two stations (guests board at the first and
    // get off at the second, as on the monorail's Sky Shuttle); Treetop Loop, a round trip from one station.
    { id: 'ridgeLine', type: 'chairlift',
      pieces: 'stn*2 s0u suu*2 su0 s00*2 s0d sdd*2 sd0 stn*2 tr3 tr3 s00 s0u suu*2 su0 s00*5 s0d sdd*2 sd0 tr3 tr3',
      entrance: [0, -1], exit: [12, -1] },
    { id: 'treetopLoop', type: 'chairlift', pieces: 'stn*3 s00 s0u suu*3 su0 s00*2 tr2 tr2 s00*2 s0d sdd*3 sd0 s00*4 tr2 tr2',
      entrance: [0, -1], exit: [1, -1] },
  ];
  // What a test lap of each measures on level ground: [length m, lap time s, top speed m/s, highest g,
  // lowest g, lateral g, drops, highest drop m, inversions, excitement, intensity, nausea]
  // (DESIGN_STATS=1 node test/run.mjs rides-designs.test.mjs prints them).
  var MEASURED = {
    tallStory: [208, 43.9, 17.6, 4.3, 0.2, 1.1, 2, 16.8, 2, 7.4, 7.8, 4.8],
    kneeKnocker: [179, 41.4, 17.6, 2.7, 0.2, 1.1, 1, 16.8, 2, 6.9, 7.1, 4.2],
    cobwebLane: [103, 62.8, 1.7, 1, 1, 0.1, 0, 0, 0, 2.4, 0.2, 0.1],
    creakingStair: [116, 71, 1.7, 1, 0.9, 0.1, 0, 0, 0, 2.6, 0.3, 0.1],
    owlSwoop: [174, 33.4, 17.1, 4, -1.3, 1.3, 2, 16, 1, 7.1, 7.9, 4.6],
    roostRun: [208, 44, 17.6, 4, 0.3, 1.1, 2, 16.8, 2, 7.7, 7.4, 4.5],
    pendulumRun: [167, 31.3, 13.6, 2.8, -0.6, 0, 2, 9.6, 0, 5.3, 3.8, 2.6],
    sycamoreSpin: [128, 27.4, 17, 3, 0.5, 0, 1, 17.6, 0, 5.6, 3.8, 2.3],
    ridgeLine: [178, 80.8, 2.2, 1, 0.9, 0, 2, 4.8, 0, 2.5, 0.2, 0.1],
    treetopLoop: [128, 58, 2.2, 1, 0.9, 0, 1, 6.4, 0, 2.3, 0.2, 0.1],
  };
  // The generator's draw of each layout (see DRAW in src/48-tracktypes.js).
  var DRAW = {
    tallStory: 7.3, kneeKnocker: 6.9, cobwebLane: 2.3, creakingStair: 2.5, owlSwoop: 7, roostRun: 7.6,
    pendulumRun: 5.3, sycamoreSpin: 5.5, ridgeLine: 2.4, treetopLoop: 2.3,
  };
  var MKEYS = ['len', 'time', 'vmax', 'gp', 'gn', 'gl', 'drops', 'hdrop', 'inv', 'e', 'i', 'n'];
  DESIGNS.forEach(function (d) {
    d.nameKey = 'track.design.' + d.id;
    d.builtin = true;
    d.stats = {};
    MKEYS.forEach(function (k, i) { d.stats[k] = MEASURED[d.id][i]; });
    if (DRAW[d.id] !== undefined) d.draw = DRAW[d.id];
    if (!d.entrance) d.entrance = [0, d.pieces.indexOf('tl') > 0 ? 1 : -1];
    if (!d.exit) d.exit = [1, d.entrance[1]];
    T.defineDesign(d);
  });

  G.trackTypesMore = { list: TYPES, designs: DESIGNS };

  G.i18n.add({
    en: {
      'ride.type.standUpCoaster': 'Standing Ovation', 'ride.desc.standUpCoaster': 'A looping coaster whose riders stand the whole way round, strapped in at the shoulders. Every loop and twist goes straight to the knees.',
      'track.design.tallStory': 'Tall Story (loop and twist)',
      'track.design.kneeKnocker': 'Kneeknocker (two twists)',
      'ride.type.ghostTrain': 'Midnight Carriages', 'ride.desc.ghostTrain': 'Little cars rattle through a dark old house of creaking doors and things that go bump. Dry in any weather.',
      'track.design.cobwebLane': 'Cobweb Lane (twists in the dark)', 'track.design.creakingStair': 'Creaking Stair (a step and a slalom)',
      'ride.type.invertedCoaster': 'Dangling Feet', 'ride.desc.invertedCoaster': 'The cars hang under the rail and the riders\' feet swing free over the park, through loops, twists and helices.',
      'track.design.owlSwoop': 'Owl Swoop (helix and loop)', 'track.design.roostRun': 'Roost Run (twist and loop)',
      'ride.type.swingCoaster': 'Pendulum Flyer', 'ride.desc.swingCoaster': 'Gondolas hang from the rail and swing out wide in every turn, so the riders feel it in their stomachs, never in their sides.',
      'track.design.pendulumRun': 'Pendulum Run (a wide turn at speed)', 'track.design.sycamoreSpin': 'Sycamore Spin (a falling helix)',
      'ride.type.chairlift': 'Skyhook Chairs', 'ride.desc.chairlift': 'Chairs for two glide on a cable that never stops, high over the paths from one station to the next. Guests hop on and off as the chair passes.',
      'track.design.ridgeLine': 'Ridge Line (two stations)', 'track.design.treetopLoop': 'Treetop Loop (round trip)',
    },
    zh: {
      'ride.type.standUpCoaster': '起立喝彩', 'ride.desc.standUpCoaster': '乘客全程站着乘坐的回环过山车，只靠肩部护具固定。每过一个回环、一次横滚，都叫人双腿发软。',
      'track.design.tallStory': '高谈阔论（回环加横滚）',
      'track.design.kneeKnocker': '膝盖打架（连续两次横滚）',
      'ride.type.ghostTrain': '午夜马车', 'ride.desc.ghostTrain': '小车咔嗒咔嗒地穿过一座黑漆漆的老房子，门吱呀作响，暗处时不时传来怪声。刮风下雨都不怕。',
      'track.design.cobwebLane': '蛛网小径（黑暗中的弯道）', 'track.design.creakingStair': '吱呀楼梯（台阶加蛇形弯）',
      'ride.type.invertedCoaster': '悬足飞车', 'ride.desc.invertedCoaster': '车厢吊挂在轨道下方，乘客双脚悬空，掠过乐园上空，穿过回环、横滚和螺旋。',
      'track.design.owlSwoop': '猫头鹰俯冲（螺旋加回环）', 'track.design.roostRun': '栖木疾驰（横滚加回环）',
      'ride.type.swingCoaster': '钟摆飞车', 'ride.desc.swingCoaster': '吊舱挂在轨道下方，每到弯道就向外大幅荡出，乘客只觉得心里一沉，身子却不会被甩向一边。',
      'track.design.pendulumRun': '钟摆飞驰（高速大弯）', 'track.design.sycamoreSpin': '枫翅回旋（下降螺旋）',
      'ride.type.chairlift': '云钩吊椅', 'ride.desc.chairlift': '双人吊椅挂在一根从不停歇的缆索上，高高掠过步道，从一座站台滑到下一座。吊椅经过时游客顺势上下。',
      'track.design.ridgeLine': '山脊索道（两座站台）', 'track.design.treetopLoop': '树梢环线（往返）',
    },
  });
})();
