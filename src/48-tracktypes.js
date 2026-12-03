// 48-tracktypes.js -- tracked rides, sim half 3 of 3: the ride types of kind
// 'tracked' (piece sets, limits, vehicles, physics, costs, research tiers)
// and the built-in layouts that can be placed whole.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, R = G.rides, T = G.track;

  // family: how the track is drawn (46-track.ui.js): steel | wood | flume | rail | mono | road; wide: a flume with a
  // wide channel (drawn as family 'channel')
  // station: the look of its platforms and canopy: wing | timber | boathouse | halt | shed | glass | pit | awning
  // track:  {slope: steepest slope (0, 2 gentle, 6 steep), bank, radii, helix, sbend, chain, special: [piece ids],
  //          stations: how many stations a circuit may have (1; transport rides more)}
  // maxHeight: rails above the ground (zu); pieceCost: cents per straight tile; supCost: cents per zu of support
  // car: {len (m), seats, shape: coaster | pocket | woodie | looper | mine | log | loco | mono | kart | auto | hopper | raft};
  // minCars / maxCars / cars (default) per train; maxTrains; trains (how many a new ride starts with
  // where the layout has room: a kart track with one kart is no ride; default 1)
  // powered: cruising speed (m/s) of a driven vehicle, 0 = gravity; chainSpeed, brakeSpeed (m/s);
  // lift: [slowest, fastest] chain speed the operator may set (m/s); maxLaps / laps: circuits per ride, most and standard (1)
  // friction (rolling resistance coefficient), drag (1/m); flow: speed the water carries a boat at
  // race: the vehicles drive in two lanes, overtake, and race from a grid (ride.op.mode, see 47-trains.js)
  // rate: base ratings e / i / n and multipliers em / im / nm (47-trains.js); with fusion flag physics2 also
  //       req: {drop (zu), inversions, negG} the layout must meet (drop or inversions where both are given), and
  //       minTime: the shortest lap (s), else the excitement is halved. Set from this game's own designs.
  // breakdowns: the kinds it breaks down with (R.BREAKDOWNS; a kind listed twice is twice as likely: Lift Hill
  //       Tycoon's weights). Brake failure only on a neglected ride with several trains (47-trains.js).
  var BD_COASTER = ['safety', 'safety', 'safety', 'restraint', 'restraint', 'restraintOpen', 'restraintOpen', 'vehicle', 'control', 'lift', 'brakes', 'brakes'];
  var BD_SHUTTLE = ['safety', 'safety', 'safety', 'restraint', 'restraint', 'restraintOpen', 'restraintOpen', 'vehicle', 'control'];
  var BD_WATER = ['safety', 'safety', 'safety', 'vehicle', 'control', 'lift', 'pump', 'brakes', 'brakes'];
  var BD_DRIVEN = ['safety', 'safety', 'drive', 'drive', 'control', 'control', 'vehicle'];
  var BD_LINE = ['safety', 'drive', 'control', 'doorsShut', 'doorsOpen'];      // (B's three, and the doors of a line's cars)
  var TYPES = [
    { id: 'pocketCoaster', category: 'coaster', family: 'steel', station: 'wing', tier: 0,
      track: { slope: 2, bank: false, radii: [2, 3], helix: true, sbend: true, chain: true, special: ['brk', 'pho'] },
      maxHeight: 18, pieceCost: 3000, supCost: 140, car: { len: 2.2, seats: 2, shape: 'pocket' }, minCars: 2, maxCars: 6, cars: 4, maxTrains: 2,
      powered: 0, chainSpeed: 2.4, lift: [1.6, 3.2], maxLaps: 4, brakeSpeed: 5, friction: 0.016, drag: 0.0011,
      rate: { e: 1.5, i: 0.9, n: 0.9, em: 0.9, im: 0.8, nm: 0.8, minTime: 15 }, breakdowns: BD_COASTER, cost: 130000, runCost: 2600, reliability: 93, colors: ['#3f7fe0', '#f6c93a', '#fbfaf5'] },
    { id: 'timberCoaster', category: 'coaster', family: 'wood', station: 'timber', tier: 1,
      track: { slope: 6, bank: true, radii: [2, 3], helix: true, sbend: true, chain: true, special: ['brk', 'pho'] },
      maxHeight: 36, pieceCost: 4200, supCost: 260, car: { len: 2.4, seats: 4, shape: 'woodie' }, minCars: 3, maxCars: 7, cars: 5, maxTrains: 3,
      powered: 0, chainSpeed: 2.6, lift: [1.6, 3.4], maxLaps: 3, brakeSpeed: 5, friction: 0.021, drag: 0.001,
      rate: { e: 2.2, i: 1.5, n: 1.4, em: 1.05, im: 1, nm: 1.05, req: { drop: 10, negG: 0.4 }, minTime: 15 }, breakdowns: BD_COASTER, cost: 290000, runCost: 4200, reliability: 88, colors: ['#fbfaf5', '#e8483f', '#b6834e'] },
    { id: 'steelCoaster', category: 'coaster', family: 'steel', station: 'wing', tier: 2,
      track: { slope: 6, bank: true, radii: [2, 3], helix: true, sbend: true, chain: true, special: ['brk', 'pho', 'bst'] },
      maxHeight: 42, pieceCost: 5200, supCost: 210, car: { len: 2.3, seats: 4, shape: 'coaster' }, minCars: 3, maxCars: 8, cars: 6, maxTrains: 3,
      powered: 0, chainSpeed: 3, lift: [1.8, 4], maxLaps: 3, brakeSpeed: 5, friction: 0.012, drag: 0.0009,
      rate: { e: 2.1, i: 1.3, n: 1, em: 1, im: 1, nm: 0.9, req: { drop: 12, inversions: 1 }, minTime: 15 }, breakdowns: BD_COASTER, cost: 360000, runCost: 4800, reliability: 91, colors: ['#e8483f', '#fbfaf5', '#5b6070'] },
    { id: 'loopCoaster', category: 'coaster', family: 'steel', station: 'wing', tier: 3,
      track: { slope: 6, bank: true, radii: [2, 3], helix: true, sbend: true, chain: true, special: ['brk', 'pho', 'loop', 'hlu', 'hld', 'scl', 'scr', 'cork', 'bst'] },
      maxHeight: 46, pieceCost: 6000, supCost: 230, car: { len: 2.3, seats: 4, shape: 'looper' }, minCars: 3, maxCars: 7, cars: 5, maxTrains: 3,
      powered: 0, chainSpeed: 3, lift: [1.8, 4], maxLaps: 3, brakeSpeed: 5, friction: 0.012, drag: 0.0009,
      rate: { e: 2.3, i: 1.6, n: 1.2, em: 1, im: 1, nm: 1, req: { drop: 12, inversions: 1 }, minTime: 15 }, breakdowns: BD_COASTER, cost: 430000, runCost: 5600, reliability: 89, colors: ['#9a55d4', '#f6c93a', '#5b6070'] },
    { id: 'mineTrain', category: 'coaster', family: 'rail', trestle: true, station: 'shed', tier: 2,
      track: { slope: 6, bank: true, radii: [2, 3], helix: true, sbend: true, chain: true, special: ['brk', 'pho'] },
      maxHeight: 24, pieceCost: 3800, supCost: 220, car: { len: 2, seats: 2, shape: 'mine' }, minCars: 4, maxCars: 9, cars: 6, maxTrains: 3,
      powered: 0, chainSpeed: 2.6, lift: [1.6, 3.4], maxLaps: 3, brakeSpeed: 5, friction: 0.019, drag: 0.001,
      rate: { e: 2.1, i: 1.2, n: 1, em: 1, im: 0.9, nm: 0.9, req: { drop: 6 }, minTime: 15 }, breakdowns: BD_COASTER, cost: 240000, runCost: 3600, reliability: 90, colors: ['#8a5a3c', '#f28a2e', '#5b6070'] },
    { id: 'logFlume', category: 'water', family: 'flume', station: 'boathouse', tier: 1,
      track: { slope: 6, bank: false, radii: [2, 3], helix: false, sbend: true, chain: true, special: ['spl', 'pho'] },
      maxHeight: 26, pieceCost: 3600, supCost: 200, car: { len: 3.2, seats: 4, shape: 'log' }, minCars: 1, maxCars: 1, cars: 1, trains: 3, maxTrains: 6,
      powered: 0, chainSpeed: 2, lift: [1.2, 2.8], maxLaps: 2, brakeSpeed: 5, friction: 0.035, drag: 0.004, flow: 2.6,
      rate: { e: 1.9, i: 0.7, n: 0.5, em: 0.95, im: 0.6, nm: 0.6 }, breakdowns: BD_WATER, cost: 210000, runCost: 3200, reliability: 92, exposure: 1, colors: ['#3fae5a', '#8a5a3c', '#fbfaf5'] },
    { id: 'miniRailway', category: 'transport', family: 'rail', station: 'halt', tier: 0,
      track: { slope: 2, bank: false, radii: [2, 3], helix: false, sbend: true, chain: false, special: [], stations: 4 },
      maxHeight: 10, pieceCost: 1900, supCost: 180, car: { len: 3, seats: 4, shape: 'loco' }, minCars: 2, maxCars: 6, cars: 3, trains: 2, maxTrains: 5,
      powered: 3.2, maxLaps: 3, friction: 0, drag: 0,
      rate: { e: 1.4, i: 0.3, n: 0.2, em: 0.75, im: 0.25, nm: 0.2 }, breakdowns: BD_DRIVEN, cost: 90000, runCost: 2000, reliability: 95, colors: ['#3fae5a', '#e8483f', '#f6c93a'] },
    { id: 'monorail', category: 'transport', family: 'mono', station: 'glass', tier: 2,
      track: { slope: 2, bank: false, radii: [2, 3], helix: false, sbend: true, chain: false, special: [], stations: 4 },
      maxHeight: 26, pieceCost: 3400, supCost: 190, car: { len: 3.4, seats: 6, shape: 'mono' }, minCars: 2, maxCars: 5, cars: 3, trains: 3, maxTrains: 5,
      powered: 5.2, maxLaps: 3, friction: 0, drag: 0,
      rate: { e: 1.7, i: 0.4, n: 0.2, em: 0.8, im: 0.3, nm: 0.2 }, breakdowns: BD_LINE, cost: 180000, runCost: 3000, reliability: 94, exposure: 0.3, colors: ['#fbfaf5', '#27b3a7', '#5b6070'] },
    { id: 'goKarts', category: 'thrill', family: 'road', station: 'pit', tier: 1,
      track: { slope: 2, bank: false, radii: [1, 2, 3], helix: false, sbend: true, chain: false, special: [] },
      maxHeight: 8, pieceCost: 1700, supCost: 220, car: { len: 2, seats: 1, shape: 'kart' }, minCars: 1, maxCars: 1, cars: 1, trains: 6, maxTrains: 10,
      powered: 6.5, speedVar: 0.28, maxLaps: 5, laps: 2, friction: 0, drag: 0, race: true,
      rate: { e: 2.2, i: 1.7, n: 0.5, em: 1, im: 1, nm: 0.6 }, breakdowns: BD_DRIVEN, cost: 80000, runCost: 2400, reliability: 90, colors: ['#e8483f', '#5b6070', '#fbfaf5'] },
    { id: 'carRide', category: 'gentle', family: 'road', station: 'awning', tier: 0,
      track: { slope: 2, bank: false, radii: [1, 2, 3], helix: false, sbend: true, chain: false, special: [] },
      maxHeight: 8, pieceCost: 1500, supCost: 220, car: { len: 2.4, seats: 2, shape: 'auto' }, minCars: 1, maxCars: 1, cars: 1, trains: 4, maxTrains: 8,
      powered: 2.2, maxLaps: 3, friction: 0, drag: 0,
      rate: { e: 1.5, i: 0.3, n: 0.2, em: 0.8, im: 0.3, nm: 0.2 }, breakdowns: BD_DRIVEN, cost: 70000, runCost: 1500, reliability: 95, colors: ['#27b3a7', '#f6c93a', '#8a5a3c'] },
    // A launched shuttle (shuttle: true): no lift and no circuit. The station launches the train up an
    // open-ended track and catches it when it rolls back. launch: [slowest, fastest, standard] in km/h.
    { id: 'launchShuttle', category: 'coaster', family: 'steel', station: 'wing', tier: 5,
      track: { slope: 6, bank: true, radii: [2, 3], helix: true, sbend: true, chain: false, special: ['loop', 'pho', 'bst'] },
      shuttle: true, launch: [30, 90, 60], maxLaps: 3,
      maxHeight: 46, pieceCost: 5600, supCost: 230, car: { len: 2.3, seats: 4, shape: 'looper' }, minCars: 3, maxCars: 6, cars: 5, maxTrains: 1,
      powered: 0, chainSpeed: 0, brakeSpeed: 5, friction: 0.012, drag: 0.0009,
      rate: { e: 2.4, i: 1.8, n: 1.2, em: 1, im: 1, nm: 1, req: { drop: 12, inversions: 1 }, minTime: 8 }, breakdowns: BD_SHUTTLE, cost: 300000, runCost: 5000, reliability: 89, colors: ['#27b3a7', '#f28a2e', '#5b6070'] },
    // A single-car coaster: one four-seat car at a time, many of them out on the course in blocks. Hairpin
    // turns of radius one without banking, short steep drops, a small footprint and a small price. Its brakes
    // hold a car to walking pace before each hairpin (brakeSpeed): the turn is two metres in radius.
    { id: 'hopCoaster', category: 'coaster', family: 'steel', station: 'wing', tier: 1,
      track: { slope: 6, bank: false, radii: [1, 2], helix: false, sbend: true, chain: true, special: ['brk', 'pho'] },
      maxHeight: 24, pieceCost: 2400, supCost: 130, car: { len: 2.4, seats: 4, shape: 'hopper' }, minCars: 1, maxCars: 1, cars: 1, trains: 3, maxTrains: 6,
      powered: 0, chainSpeed: 2.6, lift: [1.6, 3.4], maxLaps: 2, brakeSpeed: 4.4, friction: 0.018, drag: 0.0012, failSafe: true,
      rate: { e: 2.1, i: 1.3, n: 1.1, em: 1, im: 1, nm: 1, req: { drop: 6 }, minTime: 15 }, breakdowns: BD_COASTER, cost: 100000, runCost: 2300, reliability: 91, colors: ['#f28a2e', '#3fae5a', '#5b6070'] },
    // A raft ride: round rafts for six drift down a wide channel (a flume that is `wide`), turning as they go.
    // Gentle slopes only; a conveyor lifts them (chain), gates hold them in blocks (brk), rapids and
    // waterfalls soak them. Research tier 4 (the flume is tier 1); a lake scenario may start with it.
    { id: 'raftRide', category: 'water', family: 'flume', wide: true, station: 'boathouse', tier: 4,
      track: { slope: 2, bank: false, radii: [2, 3], helix: false, sbend: true, chain: true, special: ['brk', 'rap', 'wfl', 'pho'] },
      maxHeight: 14, pieceCost: 4600, supCost: 280, car: { len: 2.4, seats: 6, shape: 'raft' }, minCars: 1, maxCars: 1, cars: 1, trains: 3, maxTrains: 8,
      powered: 0, chainSpeed: 1.8, lift: [1.2, 2.4], maxLaps: 2, brakeSpeed: 2.4, friction: 0.04, drag: 0.006, flow: 2.2,
      rate: { e: 2.2, i: 0.8, n: 0.6, em: 1, im: 0.6, nm: 0.6 }, breakdowns: BD_WATER, cost: 380000, runCost: 4600, reliability: 91, exposure: 1, colors: ['#8a8f9c', '#f6c93a', '#3f7fe0'] },
  ];
  TYPES.forEach(function (d) {
    d.kind = 'tracked';
    d.w = 3; d.h = 2; d.height = 10;
    d.research = { category: d.category, tier: d.tier };
    delete d.tier;
    R.defineType(d);
  });

  // Built-in layouts: piece strings (T.parse) that start at the station and
  // close on themselves; entrance / exit: [station piece, side (1 right, -1 left)].
  var DESIGNS = [
    { id: 'pebbleRun', type: 'pocketCoaster',
      pieces: 'stn*3 s0u+ suu+*5 su0+ s0d sd0 tr2 tr2 s0d sdd*2 sd0 s0u su0 s0d sdd*2 sd0 brk*2 tr2 tr2' },
    { id: 'oldTimber', type: 'timberCoaster',
      pieces: 'stn*5 s00*2 s0u+ suU+ sUU+*2 sUu+ su0+ s0d sd0 tl3 tl3 s0d sdD sDD sDd sd0 s0u suU sUu su0 s0d sdD sDd sd0 s0d sdd sd0 brk tl3 tl3 brk*2' },
    { id: 'firstLoop', type: 'loopCoaster',
      pieces: 'stn*4 s00 s0u+ suU+ sUU+*3 sUu+ su0+ s0d sd0 tl3 tl3 s0d sdD sDD*2 sDd sd0 loop cork brk s0d sdd sd0 tl3 tl3 brk*2' },
    { id: 'millRace', type: 'logFlume',
      pieces: 'stn*2 s00 s0u+ suU+ sUU+ sUu+ su0+ s00 tl2 tl2 s00*2 s0d sdD sDD sDd sd0 spl s00*2 tl2 tl2 s00' },
    { id: 'parkLine', type: 'miniRailway', pieces: 'stn*3 s00*5 tr3 tr3 s00*8 tr3 tr3' },
    // The layouts below fit a level 20 by 20 plot. Their valleys use the long
    // slope transitions (L pieces), which keeps them near 3 g at the foot of a drop.
    { id: 'silverArrow', type: 'steelCoaster',
      pieces: 'stn*3 s0u+ suU+ sUU+*2 sUu+ su0+ tl3 tl3 s0d sdD sDd sd0 L0u su0 s0d sdD LDd Ld0 brk tl3 tl3 brk*5' },
    { id: 'hayWagon', type: 'timberCoaster',
      pieces: 'stn*3 s0u+ suU+ sUU+ sUu+ su0+ s0d sd0 tl3 tl3 s0d sdD sDd Ld0 L0u su0 s0d sdd*2 sd0 s00 b0l Tl3 Tl3 bl0 brk*3' },
    // Two more for the timber coaster, on the same 7 by 20 tiles as the Hay Wagon, so that a park of
    // wooden coasters is not one layout four times (the park generator takes a different design
    // for each before it repeats one). Barn Dance: a drop, a hop, two dips and the banked turn home.
    // Crow's Nest: the banked turn comes first, at the top of the lift, and the drops on the way back.
    { id: 'barnDance', type: 'timberCoaster',
      pieces: 'stn*3 s0u+ suU+ sUU+ sUu+ su0+ s0d sd0 tl3 tl3 s0d sdD sDd sd0 s0u su0 s0d sdd sd0 s00 s0d sd0 s00 b0l Tl3 Tl3 bl0 brk*3' },
    { id: 'crowsNest', type: 'timberCoaster',
      pieces: 'stn*3 s0u+ suU+ sUU+ sUu+ su0+ s0d sd0 b0l Tl3 Tl3 bl0 s0d sdD sDd sd0 s0u su0 s0d sdd sd0 s0d sd0 s00 brk tl3 tl3 brk*3' },
    { id: 'copperGulch', type: 'mineTrain',
      pieces: 'stn*3 s0u+ suU+ sUU+ sUu+ su0+ s0d sd0 tl3 tl3 s0d sdD sDd Ld0 L0u suu su0 s0d sdd*2 sd0 b0l Tl3 Tl3 bl0 s0d sd0 brk' },
    { id: 'ringMaster', type: 'loopCoaster',
      pieces: 'stn*3 s0u+ suU+ sUU+*2 sUu+ su0+ s0d sd0 tl3 tl3 L0d LdD LDd Ld0 loop brk*2 b0l Tl3 Tl3 bl0 brk*2' },
    // two stations: guests board at the first and get off at the second
    { id: 'skyShuttle', type: 'monorail', pieces: 'stn*3 s0u suu*2 su0 s00*3 s0d sdd*2 sd0 tr3 tr3 s00*4 stn*3 s00*7 tr3 tr3',
      entrance: [0, -1], exit: [21, -1] },
    { id: 'hairpinCircuit', type: 'goKarts', pieces: 'stn*4 s00*2 xl xr s00*2 tr2 tr2 s00*2 xl xr s00*2 tr1 tl1 tl1 tr1 s00*2 tr2 tr2',
      entrance: [0, -1], exit: [2, -1] },
    { id: 'countryLane', type: 'carRide', pieces: 'stn*2 s00*2 s0u su0 s0d sd0 s00*5 tr2 tr2 s00*2 tl1 tr1 tr1 tl1 s00*3 xl xr tr2 tr2',
      entrance: [0, -1], exit: [1, -1] },
    // The pieces of stage 5: a steep turn off the lift, a photo point at the foot of the drop, a half loop up,
    // a banked turn that leaves on a banked slope, a trim brake on that slope before the last dive. A thrill
    // layout: intensity about 7.5 (the half loop rolls its riders through 1 g sideways at the top).
    { id: 'weathercock', type: 'loopCoaster',
      pieces: 'stn*3 s0u+ suU+ sUU+*3 sUu+ su0+ s0d sdD ql2d sDd Ld0 pho L0u Lu0 hlu s00*4 b0r Tr2 Sr0d Bdr0 bkd sdd sdD LDd Ld0 brk*5 tl2 tl2 s00*2' },
    // A shuttle: an open track, a spike at either end with the station and a loop between them. The first
    // piece is the top of the rear spike, `lift` zu above the station. Made for the type's standard launch
    // (60 km/h): under 57 the train does not get back through the loop, from 68 it leaves the front spike.
    { id: 'thereAndBack', type: 'launchShuttle', pieces: 'sDD*3 sDd Ld0 stn*3 s00 pho loop L0u suU sUU*3', lift: 24,
      entrance: [5, -1], exit: [7, -1] },
    // The single-car coaster on 10 by 4 tiles: a lift, then three lanes of switchbacks beside it: a steep
    // drop and a hop, a second steep drop with a camera at its foot, a last dip; brakes and a hairpin end
    // each lane, and the way home runs under the second hairpin.
    // Six blocks, so up to five cars. Every hairpin has brakes before it: it is two metres in radius, and a
    // car that came through at more than walking pace would throw its riders about (2 g sideways at 22 km/h).
    { id: 'chalkSquares', type: 'hopCoaster',
      pieces: 'stn*2 s0u+ suU+ sUU+*2 sUu+ su0+ tr1 tr1 s0d sdD sDd sd0 s0u su0 brk*2 tl1 tl1 s0d sdD sDd sd0 pho s00 brk*2 tr1 tr1 s0d sdd sd0 s00 brk*2 s00*2 tr1 brk*2 tr1',
      entrance: [0, -1], exit: [1, -1] },
    // The raft ride: up a conveyor, round the far turn, down two chutes through rapids and a waterfall, and
    // (a camera at the foot of the second), and
    // home along a level reach and a wide turn that lie at the height of the station: set the station on a
    // lake shore, one step above the water, and that reach and turn float on the lake. Four blocks: three rafts.
    { id: 'heronWater', type: 'raftRide',
      pieces: 'stn*3 s00 s0u+ suu+*2 su0+ brk rap s00 tr2 tr2 s0d sd0 rap wfl s0d sdd sd0 pho rap brk s00 tr2 tr2',
      entrance: [0, -1], exit: [2, -1] },
    // Three layouts after Lift Hill Tycoon's own designs for these types (A18-extra in docs/fusion-ports.md:
    // its twin corkscrew, its park monorail circuit, its canyon rapids), re-authored on this game's pieces to
    // fit a level 20 by 20 plot, each a class the layouts above lack: a low looper with two corkscrews (an
    // 8 m drop to the others' 18 to 20), a round trip for the monorail, a raft run half as long
    // again as Heron Water's. They have no draw (DRAW below), so the park generator does not build them.
    // Bramble Twist: a short lift, a drop with a camera at its foot, two corkscrews five metres up, a banked
    // turn, a second drop and the brakes home.
    { id: 'brambleTwist', type: 'loopCoaster',
      pieces: 'stn*3 s0u+ suU+ sUU+ sUu+ su0+ tl3 s0d sdD sDd sd0 pho cork s00 cork b0l Tl3 bl0 L0d sdd Ld0 brk*4 tl3 brk*2 s00*9 brk*2 tl3 s00*2' },
    // Grand Round: one station, a square circuit of 276 m with a hump on two sides and an S-bend on the
    // others; guests ride it for the view.
    { id: 'grandRound', type: 'monorail',
      pieces: 'stn*4 s00*2 s0u suu su0 s00*2 s0d sdd sd0 tr3 s00*3 xr xl s00*3 tr3 s00*3 s0u suu su0 s00*2 s0d sdd sd0 s00*3 tr3 s00*3 xr xl s00*3 tr3' },
    // Otter Falls: Heron Water's conveyor (a taller one rates the rafts above the gentle rides' 5), round a
    // square of reaches: rapids and a waterfall in the first chute, a camera at the foot of the second, three
    // more rapids on the long reach and a gate on the way home. 183 m to Heron Water's 127.
    { id: 'otterFalls', type: 'raftRide',
      pieces: 'stn*3 s00 s0u+ suu+*2 su0+ brk rap s00 tr2 s0d sd0 rap wfl s00 tr2 s0d sdd sd0 pho rap s00 rap s00*2 rap brk s00*2 tr2 brk s00*4 tr2 s00*2',
      entrance: [0, -1], exit: [2, -1] },
  ];
  // What a test lap of each built-in layout measures on level ground, for the
  // design picker: [length m, lap time s, top speed m/s, highest g, lowest g,
  // lateral g, drops, highest drop m, inversions, excitement, intensity,
  // nausea]. test/rides-designs.test.mjs compares them with a real test run.
  var MEASURED = {
    pebbleRun: [138, 33.4, 11.8, 2.1, 0.2, 0.5, 2, 6.4, 0, 3.4, 2.6, 1.5],
    oldTimber: [217, 48.5, 15.6, 3.4, -1.2, 0.3, 2, 14.4, 0, 6.4, 5.7, 3.1],
    firstLoop: [237, 42.6, 18.4, 4.7, 0.1, 1.1, 3, 19.2, 2, 7.9, 7.7, 4.7],
    millRace: [127, 37.7, 14.8, 3.3, 0.3, 0.7, 1, 12.8, 0, 5.1, 2.5, 1.1],
    parkLine: [127, 41.9, 3.2, 1, 1, 0.1, 0, 0, 0, 1.4, 0.2, 0.1],
    silverArrow: [189, 46.2, 17.3, 2.7, -0.7, 0.3, 2, 12, 0, 5.6, 4.9, 1.9],
    hayWagon: [184, 33.6, 14, 2.8, -0.2, 1.1, 2, 10.4, 0, 5.7, 5.4, 3.3],
    barnDance: [183, 33.5, 14, 2.8, -0.7, 1.1, 2, 9.6, 0, 5.7, 5.7, 3.5],
    crowsNest: [183, 42.7, 13.9, 2.8, -0.7, 0.5, 2, 9.6, 0, 5.5, 5.1, 2.9],
    copperGulch: [184, 33.7, 13, 2.6, -0.4, 0.9, 2, 10.4, 0, 5.2, 4.3, 2.3],
    ringMaster: [216, 42.7, 17.6, 4.2, 0.2, 0.5, 2, 17.6, 1, 6.7, 6.3, 3.3],
    skyShuttle: [176, 42, 5.2, 1.3, 0.7, 0.3, 1, 4.8, 0, 2.4, 0.4, 0.2],
    hairpinCircuit: [157, 27, 7.2, 1, 1, 2.5, 0, 0, 0, 3.3, 4.4, 1.7],
    countryLane: [148, 68.2, 2.2, 1, 0.9, 0.2, 0, 0, 0, 1.6, 0.2, 0.1],
    thereAndBack: [125, 21.4, 16.7, 3.6, -0.4, 0, 4, 12, 2, 7.4, 6.5, 3.5],
    weathercock: [252, 42.7, 19.1, 4.4, -0.5, 1, 2, 20, 1, 7.6, 7.4, 4.1],
    heronWater: [127, 57.5, 8.2, 1.6, 0.8, 0.1, 1, 4.8, 0, 4.7, 1.2, 0.6],
    chalkSquares: [174, 39.8, 12.7, 2.6, -0.1, 0.9, 2, 11.2, 0, 5.1, 4.7, 2.6],
    brambleTwist: [255, 52.9, 13.9, 2.4, -0.2, 1, 2, 8, 2, 6.4, 6.1, 3.9],
    grandRound: [276, 57.9, 5.2, 1.3, 0.7, 0.4, 0, 0, 0, 2.2, 0.4, 0.2],
    otterFalls: [183, 65, 7.5, 1.5, 0.8, 0.2, 1, 4.8, 0, 4.9, 1.2, 0.7],
  };
  // The draw of each layout in a generated park (src/68-parkgen.js orders, spaces and pools its rides by
  // it): the excitement it measured with B's train step, fixed here so that re-measuring MEASURED after a
  // change of the physics builds the same parks (docs/fusion-ports.md s5-parkgen-draw). A layout without
  // a draw is never built by the generator.
  var DRAW = {
    pebbleRun: 3.4, oldTimber: 6.4, firstLoop: 7.9, millRace: 5, parkLine: 1.4, silverArrow: 5.7,
    hayWagon: 5.6, barnDance: 5.7, crowsNest: 5.5, copperGulch: 5.1, ringMaster: 6.7, skyShuttle: 2.3,
    hairpinCircuit: 3.2, countryLane: 1.6, thereAndBack: 7.4, weathercock: 7.3, heronWater: 4.6, chalkSquares: 4.9,
  };
  var MKEYS = ['len', 'time', 'vmax', 'gp', 'gn', 'gl', 'drops', 'hdrop', 'inv', 'e', 'i', 'n'];
  DESIGNS.forEach(function (d) {
    d.nameKey = 'track.design.' + d.id;
    d.builtin = true;
    d.stats = {};
    MKEYS.forEach(function (k, i) { d.stats[k] = MEASURED[d.id][i]; });
    if (DRAW[d.id] !== undefined) d.draw = DRAW[d.id];
    if (!d.entrance) d.entrance = [0, d.pieces.indexOf('tl') > 0 ? 1 : -1];     // huts on the outside of the circuit
    if (!d.exit) d.exit = [1, d.entrance[1]];
    T.defineDesign(d);
  });

  G.trackTypes = { list: TYPES, designs: DESIGNS };

  G.i18n.add({
    en: {
      'ride.type.pocketCoaster': 'Pocket Coaster', 'ride.desc.pocketCoaster': 'A small steel coaster with gentle slopes. Build it piece by piece; a fine first coaster.',
      'ride.type.timberCoaster': 'Timber Coaster', 'ride.desc.timberCoaster': 'A rattling wooden coaster on a lattice of beams: steep drops and plenty of air time.',
      'ride.type.steelCoaster': 'Steel Whirlwind', 'ride.desc.steelCoaster': 'Tubular steel track with banked curves and helixes for fast, smooth layouts.',
      'ride.type.loopCoaster': 'Looping Coaster', 'ride.desc.loopCoaster': 'Steel coaster that can turn its riders upside down in vertical loops and corkscrews.',
      'ride.type.mineTrain': 'Mine Train', 'ride.desc.mineTrain': 'Ore cars race along a twisting line of sleepers and rails.',
      'ride.type.logFlume': 'Log Flume', 'ride.desc.logFlume': 'Hollow logs drift down a water trough, climb a lift and end with a splash.',
      'ride.type.miniRailway': 'Miniature Railway', 'ride.desc.miniRailway': 'A little steam train on a circuit around the park.',
      'ride.type.monorail': 'Monorail', 'ride.desc.monorail': 'Quiet electric trains on a raised beam with a view over the park.',
      'ride.type.goKarts': 'Go-Karts', 'ride.desc.goKarts': 'Guests race small karts for a few laps of a circuit you lay out.',
      'ride.type.carRide': 'Sunday Drive', 'ride.desc.carRide': 'Old-fashioned motor cars putter along a guided road.',
      'ride.type.hopCoaster': 'Hopscotch Coaster', 'ride.desc.hopCoaster': 'Single cars for four hop through hairpin bends and short, steep drops. Small, cheap, and several cars can be out at once.',
      'track.design.chalkSquares': 'Chalk Squares (zigzag)',
      'ride.type.raftRide': 'Tumblewater Rafts', 'ride.desc.raftRide': 'Round rafts for six drift down a wide channel, turning as they go, through rapids and under waterfalls. Nobody gets off dry.',
      'track.design.heronWater': 'Heron Water (lake run)',
      'ride.type.launchShuttle': 'Catapult Shuttle', 'ride.desc.launchShuttle': 'No lift and no circuit: the station hurls the train up an open-ended track, and it rolls back the way it came.',
      'track.design.pebbleRun': 'Pebble Run (small oval)', 'track.design.oldTimber': 'Old Timber (out and back)', 'track.design.firstLoop': 'Head Over Heels (loop and twist)',
      'track.design.millRace': 'Mill Race (lift, drop and splash)', 'track.design.parkLine': 'Park Line (oval)',
      'track.design.silverArrow': 'Silver Arrow (twin drops)', 'track.design.hayWagon': 'Hay Wagon (compact, banked turn)',
      'track.design.barnDance': 'Barn Dance (hops and a banked turn)', 'track.design.crowsNest': 'Crow\'s Nest (banked turn at the top)',
      'track.design.copperGulch': 'Copper Gulch (hills and a banked turn)', 'track.design.ringMaster': 'Ring Master (one big loop)',
      'track.design.skyShuttle': 'Sky Shuttle (two stations)', 'track.design.hairpinCircuit': 'Hairpin Circuit (chicanes)',
      'track.design.countryLane': 'Country Lane (hump and bends)',
      'track.design.thereAndBack': 'There and Back (a loop between two spikes)',
      'track.design.weathercock': 'Weathercock (steep turn and half loop)',
      'track.design.brambleTwist': 'Bramble Twist (two corkscrews)',
      'track.design.grandRound': 'Grand Round (a circuit of the park)', 'track.design.otterFalls': 'Otter Falls (a long run)',
    },
    zh: {
      'ride.type.pocketCoaster': '迷你过山车', 'ride.desc.pocketCoaster': '坡度平缓的小型钢轨过山车。一段一段铺设轨道，适合作为第一座过山车。',
      'ride.type.timberCoaster': '木质过山车', 'ride.desc.timberCoaster': '架在木梁桁架上的过山车，轰隆作响：陡坡多，失重感强。',
      'ride.type.steelCoaster': '钢架旋风', 'ride.desc.steelCoaster': '钢管轨道，可以铺设倾斜弯道和螺旋，适合高速流畅的线路。',
      'ride.type.loopCoaster': '回环过山车', 'ride.desc.loopCoaster': '能用垂直回环和螺旋翻滚把乘客倒过来的钢轨过山车。',
      'ride.type.mineTrain': '矿山列车', 'ride.desc.mineTrain': '矿车沿着枕木铁轨蜿蜒飞驰。',
      'ride.type.logFlume': '激流原木', 'ride.desc.logFlume': '掏空的原木顺着水槽漂流，爬上提升段，最后冲出一片水花。',
      'ride.type.miniRailway': '小火车', 'ride.desc.miniRailway': '绕着乐园行驶的蒸汽小火车。',
      'ride.type.monorail': '单轨列车', 'ride.desc.monorail': '安静的电动列车行驶在高架轨道梁上，可以俯瞰乐园。',
      'ride.type.goKarts': '卡丁车', 'ride.desc.goKarts': '游客驾驶小卡丁车，在你铺设的赛道上跑几圈。',
      'ride.type.carRide': '周日兜风', 'ride.desc.carRide': '老式汽车沿着带导轨的车道慢慢行驶。',
      'ride.type.hopCoaster': '跳格子过山车', 'ride.desc.hopCoaster': '四人座的单节小车在发夹弯和又短又陡的俯冲之间蹦跳前进。占地小，造价低，线路上可以同时跑好几辆车。',
      'track.design.chalkSquares': '粉笔格子（四道折返）',
      'ride.type.raftRide': '翻浪圆筏', 'ride.desc.raftRide': '六人座的圆筏顺着宽阔的水道漂流，一路打着转，冲过急流，穿过水帘。没有人能干着下来。',
      'track.design.heronWater': '苍鹭水道（急流与水帘）',
      'ride.type.launchShuttle': '弹射穿梭车', 'ride.desc.launchShuttle': '不用提升链条，也不用闭合成环：站台把列车弹射上一条断头轨道，列车再沿原路滑回来。',
      'track.design.pebbleRun': '卵石环线（小型椭圆）', 'track.design.oldTimber': '老木头（往返式）', 'track.design.firstLoop': '天旋地转（回环加横滚）',
      'track.design.millRace': '磨坊水道（提升、俯冲、水花）', 'track.design.parkLine': '乐园环线（椭圆）',
      'track.design.silverArrow': '银箭（双俯冲）', 'track.design.hayWagon': '干草车（紧凑型，倾斜弯道）',
      'track.design.barnDance': '谷仓舞会（连续小坡，倾斜弯道）', 'track.design.crowsNest': '鸦巢（坡顶倾斜弯道）',
      'track.design.copperGulch': '铜矿峡谷（起伏加倾斜弯道）', 'track.design.ringMaster': '马戏指环（一个大回环）',
      'track.design.skyShuttle': '空中穿梭线（两座站台）', 'track.design.hairpinCircuit': '发夹弯赛道（连续弯）',
      'track.design.countryLane': '乡间小路（拱桥与弯道）',
      'track.design.thereAndBack': '有去有回（回环加两端陡坡）',
      'track.design.weathercock': '风信鸡（陡弯加半回环）',
      'track.design.brambleTwist': '荆棘双旋（两个螺旋翻滚）',
      'track.design.grandRound': '大环线（绕乐园一圈）', 'track.design.otterFalls': '水獭瀑布（长水道）',
    },
  });
})();
