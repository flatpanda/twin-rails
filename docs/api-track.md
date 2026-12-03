# Tracked rides: API for downstream modules

Files: `src/46-track.js` (pieces, layout, construction actions, `G.track`),
`src/47-trains.js` (ride kind `'tracked'`, trains, measurements, ratings,
`G.trains`), `src/48-tracktypes.js` (thirteen ride types, eighteen
built-in designs), `src/46-track.ui.js` (drawing, construction window, design picker, ride
window tab). Tests: `test/track.test.mjs`, `test/trains.test.mjs`,
`test/deepen-track.test.mjs`, `test/rides-designs.test.mjs` (the design
library), `test/rides-visual.test.mjs` (cuttings and tunnels, soaked
riders); in the browser `tools/ui-rides.mjs`, `tools/ui-rides-visual.mjs` and
`tools/ui-track.mjs` (operation page, building by hand, the shuttle).
`T` = `G.track`, `TR` = `G.trains`, `R` = `G.rides`.

A tracked ride is an ordinary ride instance (`docs/api-rides.md`): queue,
huts, guest protocol, breakdowns, statistics and windows come from the
framework. Guests, staff and scenarios need nothing from this file beyond
section 5.

Units: heights in zu, positions along the track in metres (a tile is 4 m, a
zu 0.8 m), speeds in m/s, g forces in g. Gentle slope = 2 zu per tile (the
footpath gradient), steep = 6.

## 1. Pieces

`T.piece(id)`, `T.pieces()`. A piece is defined in its own frame: entered at
the middle of the near edge of local tile (0, 0) heading forward (+f), +r to
the right, z above the entry height.

```js
{ id, group: 'straight' | 'turn' | 'sbend', radius, side (-1 left, 1 right), special, helix, chainable, inv, cost,
  steep (a steep turn), as (the special piece whose place in a type's list it shares: sloped brakes -> 'brk'),
  s0, s1,            // slope at entry / exit: -6 -2 0 2 6 (zu per tile)
  b0, b1,            // banking at entry / exit: -1 left, 0, 1 right
  ex: [f, r], turn, dz,   // exit pose: next tile, heading change in quarter turns (-1, 0, 1; 2 = back, the half loops), height change (integer)
  len,               // metres along the centreline
  under,             // zu of free air the piece needs below its entry height (corkscrew: 2)
  pts: [{ f, r, z, s, tf tr tz, uf ur uz, rf rr rz }],   // centreline samples with tangent / up / right unit vectors
  tiles: [{ f, r, z0, z1, zb, zt, segs }] }              // tiles it occupies and the element range zb..zt there
```

| Ids | Pieces |
| --- | --- |
| `s` + entry + exit slope (`D d 0 u U`) | one-tile straights, slopes and their transitions: `s00 s0u suu suU sUU sUu su0 s0d sdd sdD sDD sDd sd0` |
| `L` + entry + exit slope | long slope transitions, the same change of slope over two tiles: `L0u Lu0 LuU LUu L0d Ld0 LdD LDd` |
| `b` + entry + exit bank (`l 0 r`) | bank transitions and banked straights: `b0l b0r bl0 br0 bll brr` |
| `B` + slope (`u d`) + entry + exit bank | the same six on a gentle slope (banked slopes): `Bu0l Bull Bul0 ... Bdrr`; `dz` = 2 or -2 |
| `S` + bank (`l r`) + entry + exit slope | slope transitions between level and gentle that keep their bank: `Sl0u Slu0 Sl0d Sld0 Sr0u ...`. With `B` they lead a banked turn into a banked helix `H` and out again. No banking on steep track |
| `t` + side + radius | level quarter turns `tl1 tr1 tl2 tr2 tl3 tr3` (1, 3 and 5 tiles) |
| `T` + side + radius | banked turns, radius 2 and 3 |
| `h` / `H` + side + radius + `u`/`d` | rising / falling quarter turns (helix), plain and banked; 4 zu (radius 2) or 8 zu (radius 3); slope 2 at both ends |
| `q` + side + radius (2, 3) + `u`/`d` | steep quarter turns (`steep: true`): slope 6 at both ends, 14 zu (radius 2) or 24 zu (radius 3). The track leans into the turn by itself (`LEAN` 1 rad, eased in and out over 15 % of the length) and is upright at both ends, so it joins plain steep track. Families `steel` and `wood` only. Off a lift: lateral under 1.4 g |
| `xl xr` | S-bends, three tiles forward, one sideways |
| `stn brk spl loop cork` | station, brakes, splash, vertical loop, in-line twist (three tiles each for the last two; the twist keeps the id `cork` it had when it was the game's only "corkscrew", so old saves and designs load) |
| `bku bkd bkU bkD` | brakes on a gentle / steep slope (`special: 'brake'`, `as: 'brk'`: allowed where `brk` is). They are blocks like level brakes, and carry the train's weight: a descent does not speed a braked train up, a rise does not stop the drive tyres |
| `hlu hld` | half loop up / down (`special: 'hloop'`, `turn: 2`, `ex: [-1, 0]`, `dz` 14 / -14, three tiles): half of the vertical loop with a roll over the top, so the train comes out upright, heading back, exactly above (below) where it went in. Up needs 56 km/h to get over; 3.6 to 4.4 g at 58 to 64 km/h, 1 g sideways in the roll. Down is the same track run the other way |
| `pho` | photo point (`special: 'photo'`): a level straight with a camera on a post to the right of travel; coasters and the flume (section 5, "Photo points") |
| `scl scr` | corkscrew to the left / right (`special: 'screw'`): one turn of a helix 3 m in radius, five tiles on and three to the side, level at both ends. Banked for 57 km/h: 2.7 to 4 g between 50 and 65 km/h, riders hang below 45. `solid`: its tiles take the whole column from the entry height, nothing is built inside the helix. `def.screw` = `{rad, nx, ny, at}` for the drawing of its two columns and its gallows |

A long transition has half the curvature of the short one, so about half
the extra g at the foot of a drop and a softer crest; it rises or falls
`s0 + s1` zu and costs twice as much. The newer built-in coaster designs
use them in their valleys and stay under 3 g there (`silverArrow` 2.7,
`hayWagon` 2.9, `copperGulch` 2.6; a loop still reaches 4.3 to 4.7 g).

Chain lift is flag `T.CHAIN` (1) on a placed piece, allowed on level and
rising straights (`chainable`, long transitions included). Two pieces join
when the slope and bank at the joint are equal; positions follow from the
poses:

```js
T.exitPose(pose, def) -> pose      T.entryPose(exitPose, def) -> pose      // pose = {x, y, z, d}: next tile, height, heading
T.tileOf(pose, f, r) -> {x, y}     T.worldX / worldY(pose, f, r)
T.parse('stn*4 s0u+ suu+*3 su0 tl2', max?) -> [{p, f}]   // '+' chain, '*n' repeat; throws on an unknown id
                                                         // and beyond `max` pieces (text from outside)
T.format([{p, f}]) -> 'stn*4 s0u+ suu+*3 su0 tl2'        // the inverse, with repeat counts
T.pick(sel, {s, b}, back) -> piece id                 // the construction window's selector mapping
     // special 'brk' on sloped track gives the brakes of that slope; a turn where the track is steep gives the
     // steep turn; a bank on a gentle slope the banked slope, a change of slope under a bank the `S` piece. The id
     // may name no piece (banking on steep track): the window then says why (`track.err.bankSteep`)
     // sel: {dir: 's' | 'l1'..'l3' | 'r1'..'r3' | 'xl' | 'xr', slope, bank, special, long: true = L pieces}
T.allowed(type, def, flags) -> errKey | null          // may this ride type use the piece?
T.checkAt(type, def, pose, flags, opts, occ?) -> {ok, cost, tiles: [{x, y, z, top, n, ug}], sup, ug}
T.priceOf(type, def, flags, supportZu)
T.landClass(def, tileIndex, pose) -> T.OPEN | T.CUT | T.TUNNEL      // section 8
```

## 2. A ride's track

```js
ride.tk = { o: {x, y, z, d},          // pose of the first piece
            ps: [{ p: pieceId, f: flags, k: key, c: cents paid, u?: customers of the ride when it was built }],
            nk, closed, v (version), trains: [...], meas, m, fail, tc, priced, stall, crashed,
            wreck?: {...},            // the cars of a crash while they lie there (section 5)
            wet?: [guestId, dryAtTick, ...] }   // riders who came through a splash (section 5)
T.rt(ride) -> layout cache (rebuilt when tk.v changes):
  { P: [{ i, def, x, y, z, d, k, fl, s0, s1, ug: null | [land class per tile] }], byK, end (pose), closed, L (m), inv, n,
    X Y Z S, TX TY TZ, UX UY UZ, RX RY RZ, KU KR (curvature), PI (piece per sample), EZ,
    UG: null | Uint8Array,                       // land class of the segment starting at each sample (null: all open)
    stn: {a, b, s0, s1, x, y, z, d} | null,      // the first station run (pieces a .. b - 1)
    stations,                                    // number of station runs
    holds: [{ s, s0, kind: 'station' | 'brake' | 'chain', a, b }],    // hold points, in track order
    photos: [{ s, i }] }                         // photo points: where the camera looks (m), index of the piece in P
T.ends(ride) -> { n, closed, head: {s, b}, tail: {s, b} }
T.hutSpots(ride) -> [{x, y, dir, z, piece, side, inside?}]   // both sides of every station piece; `inside: true` where the
       // ride's own track shuts the spot in at the level of the station (the inside of a circuit on the ground: no
       // footpath gets there without a bridge). Those come last; the hut tool draws them grey and says so.
T.maxStations(type) -> n                               // type.track.stations, default 1
T.isTracked(ride)   T.segAt(rt, s) -> sample index
```

Map elements: type `'track'`, one per tile of a piece:
`{ t: 'track', z, top, id: rideId, k: pieceKey, n: tileIndex }`. `R.at(x, y)`
finds the ride. A closed circuit always starts with its first station (piece
0, position 0 m). `ride.x, y, w, h, z, dir` bound that station.

## 3. Actions (`{test, free, unlocked, ignoreOwnership}`)

```js
T.start({type, x, y, dir, z?, piece?})   -> {id}          // new ride with its first piece (a station) on tile (x, y);
                                                          // z: rail height, default the ground (the start tool lifts it up to 8 zu)
T.add({id, piece, end: 1 | -1, chain})   -> {k, closed, pose}   // at the tail (1) or the head (-1)
T.remove({id, k?})                       // an end piece; any piece of a closed circuit (opens it there); the last piece removes the ride
T.setChain({id, k, on})
T.placeDesign({design: id | {type, pieces, entrance?, exit?, colors?}, x, y, dir, z?, dig?}) -> {id, parts, huts}
        // id: a built-in design or one of the library (section 7); parts (the ghost) also on failure;
        // dig: true lets the layout run in cuttings and tunnels (section 8), else land in its way refuses it
T.defineDesign({id, type, nameKey, pieces, entrance: [stationPiece, side], exit})   T.designs(typeId?)   T.design(id)
T.designPlan(design, dir) -> {tiles: [{x, y}], huts: [{role, x, y, dir}], box: [x0, y0, x1, y1]}
        // where the design would lie about its first piece (0, 0) when that piece heads `dir`: no map needed
        // (the park generator of docs/api-scenarios.md, section 6, plans a plot with it)
T.designInfo(design) -> {pieces, len (m), w, h (tiles with huts, heading north), top (m), lift (zu), cost}
        // geometry and the price on level ground (supports included): what placeDesign charges there
```

Editing needs `ride.status === 'closed'`. Price: `type.pieceCost x def.cost`
(x 1.5 with a chain) plus `type.supCost` per zu between the lowest ground
corner and the rails, per tile; below the surface per zu of depth of a
cutting, and ten zu for a tunnel tile (section 8).

**Refunds.** Removing a piece pays back what was paid for it for as long as
no guest has ridden over it: the record keeps the ride's customer count
from when it was built (`u`), and the refund is full while
`ride.st.cust === (rec.u || 0)`. That covers a coaster under construction or
on test, and a piece added to an old ride and taken away again. Afterwards
the piece depreciates like the whole ride: its share of `R.refund(ride)`.
Taking a chain off pays the same share of the chain's price. Demolishing the
ride pays `R.refund(ride)` (`docs/api-rides.md`).

**Stations.** A station piece that does not lengthen a station at that end
starts another one; that is refused with `track.err.oneStation` once the
type's `track.stations` (transport rides: 4, others 1) are used up, unless
the piece closes the circuit onto the first station.

**Designs.** `placeDesign` validates every piece (terrain, clearance, other
elements, the design's own crossings), that the string closes on itself,
and the spots of the two huts (`R.checkHutSpot`): a design is refused where
its huts cannot stand. `entrance` / `exit` are `[index of a station piece,
side (1 right of travel, -1 left)]`; the huts are placed with the track
(left out: piece 0, entrance right and exit left; `null`: no hut).

Errors: `track.err.special / slope / noSlope / bank / radius / chain /
chainHere / height / slopeJoin / bankJoin / closed / middle / mustClose /
notClosed / oneStation / under / stationBelow` (`under`: a corkscrew needs
2 zu of air below its entry height; `stationBelow`: no station in a cutting
or tunnel), `err.terrainInWay` (only where digging is off) `/ obstructed /
notOwned / offMap / water / tooHigh / tooLow` (below height 0). The circuit is closed when the end pose equals the first
pose and slope and bank match.

## 4. Ride types

`R.defineType({ kind: 'tracked', ... })` with, besides the framework fields:

```js
family: 'steel' | 'wood' | 'flume' | 'rail' | 'mono' | 'road',     // how track and supports are drawn
trestle: true,                                                      // timber trestle supports whatever the family
station: 'wing' | 'timber' | 'boathouse' | 'halt' | 'shed' | 'glass' | 'pit' | 'awning',   // platforms and canopy (default: by family)
track: { slope: 0 | 2 | 6, bank, radii: [1, 2, 3], helix, sbend, chain, special: ['brk', 'loop', 'scl', 'scr', 'cork', 'spl'],   // piece ids, or a kind ('screw')
         stations: 1 },                                             // how many stations a circuit may have
maxHeight (zu above ground), pieceCost, supCost,
car: { len (m), seats, shape: 'coaster' | 'pocket' | 'woodie' | 'looper' | 'mine' | 'log' | 'loco' | 'mono' | 'kart' | 'auto' },
minCars, maxCars, cars, maxTrains,
powered: m/s (0 = gravity), speedVar, maxLaps, laps, chainSpeed, brakeSpeed, friction, drag, flow,
rate: { e, i, n, em, im, nm }       // base ratings and multipliers
```

Present: `pocketCoaster` (tier 0), `timberCoaster` (1), `steelCoaster` (2),
`loopCoaster` (3), `mineTrain` (2), `logFlume` (1), `miniRailway` (0, up to
4 stations), `monorail` (2, up to 4 stations), `goKarts` (1), `carRide` (0),
`launchShuttle` (5; `shuttle: true`, `launch: [slowest, fastest, standard]` km/h: an open-ended track, no lift).
`hopCoaster` (0; "Hopscotch Coaster"): the single-car coaster. One car for
four (`minCars` = `maxCars` = 1, car shape `hopper`), up to six of them in
blocks (three to begin with), turns of radius 1 and 2 without banking,
steep slopes, no helix, the lowest prices of the coasters. Its brakes hold
4.4 m/s: a hairpin of radius one is two metres in radius (1 g sideways at
that speed, 2 g at 22 km/h), so every hairpin wants brakes before it. A
single car is gripped by brakes only while its middle is on them: a car let
go from a block brake leaves at about 2.4 m/s and gets some 15 m on the
level before it stalls.
`raftRide` (6; "Tumblewater Rafts"): the second water ride. `family:
'flume'` with `wide: true` (the UI draws it as family `channel`: a channel
2.3 m wide whose water moves in four sprite phases, see `famOf`); round
rafts for six (`maxCars` 1, car shape `raft`, which turns about its middle
as it floats: `spin`), up to eight in blocks (three to begin with), gentle
slopes, a conveyor (chain), gates that hold a raft (`brk`), and two pieces
of its own: `rap` (special `rapids`: the water runs `RAPIDS` = 1.9 times
the type's `flow`) and `wfl` (special `fall`: a waterfall, a curtain of
water across the channel, drawn after the rafts). Either soaks the riders
(`train.wet`, as the flume's splash does). In the ratings white water
counts 0.2 of excitement a rapids piece and 0.4 a waterfall, up to 1.2. A
channel tile whose water lies level with a lake's surface or up to 2.5 zu
above it is drawn as a lane between buoys, without walls and supports
(`afloat`; sprite flag 32).

Built-in designs (`G.trackTypes.designs`, flag `builtin`, with `stats`: the
figures of a test lap on level ground, kept honest by
`test/rides-designs.test.mjs`): eighteen, at least one per type. With their huts they need a level plot of at most 8 by 20 tiles,
except `oldTimber` (7 by 23), `firstLoop` (7 by 22) and `weathercock` (14 by 18):

| Design | Type | Notes |
| --- | --- | --- |
| `pebbleRun` | `pocketCoaster` | small oval, gentle slopes |
| `oldTimber`, `hayWagon`, `barnDance`, `crowsNest` | `timberCoaster` | out and back; compact with a banked turn; hops and a banked turn; a banked turn at the top |
| `silverArrow` | `steelCoaster` | twin drops |
| `firstLoop`, `ringMaster`, `weathercock` | `loopCoaster` | loop and twist; one big loop; steep turn, photo point, half loop, banked slope and a trim brake on the descent (a thrill layout: 7.7 / 7.4 / 4.1) |
| `copperGulch` | `mineTrain` | hills and a banked turn |
| `millRace` | `logFlume` | lift, drop and splash |
| `parkLine` | `miniRailway` | oval, one station |
| `skyShuttle` | `monorail` | two stations: entrance at the first, exit at the second |
| `hairpinCircuit` | `goKarts` | chicanes and tight turns |
| `countryLane` | `carRide` | hump and bends |
| `thereAndBack` | `launchShuttle` | an open track: a spike at either end, station and loop between them (`lift` 24) |
| `chalkSquares` | `hopCoaster` | 10 by 4 tiles (5 with the huts): a lift and three lanes of switchbacks, brakes before every hairpin, six blocks (five cars); 5.0 / 4.7 / 2.7 |
| `heronWater` | `raftRide` | 15 by 5 tiles with the huts: conveyor, a gate, rapids, two chutes with a waterfall between them, and a level reach and turn at station height that float when the station stands on a lake shore one step above the water; four blocks (three rafts); 4.6 / 1.2 / 0.6 |

## 5. Operation (what other modules see)

* Options (`R.setOption`): `trains`, `cars`, `minWait`, `maxWait`, `load`,
  `laps` (karts). `R.capacity(ride)` = trains x cars x seats. `trains` and
  `cars` change only while nobody can be on board (closed with the trains
  parked, or testing): otherwise `track.err.closeFirst`.
* **Capacity before the test run.** `cycleTicks` (and so
  `R.capacityPerHour` / `PerMonth`) uses the measured lap once there is
  one. Before that the lap is estimated from the layout:
  `G.trains.estimate(ride)` -> `{lap, gap}` in seconds. A point is taken
  round the samples by the rules of the trains (gravity, friction, drag,
  the chain at the lift speed set, brakes, platforms, the water's flow; a
  shuttle out from its launch and back). `gap` is the running time of the
  longest block: with several trains the cycle is at least `trains x gap`.
  On the sixteen built-in designs the estimate is within 23 % of the
  measured lap (the type constant it replaces, length / 8 m/s, was up to
  73 % off); `test/track-types6.test.mjs` holds it to 25 %.
* Status `testing`: empty trains run; the first train's lap is measured and
  the ratings follow. Until a lap has been measured a ride has the modest
  provisional ratings of its type (`ride.tested` is false, `ride.tk.meas`
  null). Opening also measures the first lap. A test run needs no huts.
* Guests board and leave through `R.boardNext` / `R.release` only. Exit
  reasons used: `'done'`, `'closed'`, `'breakdown'` (let off at the
  platform or walked off the line during a breakdown, or after a stall) and
  **`'crash'`**: the guest was on a train that crashed; right after that
  `onExit` the casualty is taken out of the park with
  `G.guests.remove(G.guests.get(id))` when the guests module is there.
* **Several stations** (transport rides): trains call at every station. The
  entrance hut marks the station where guests board, the exit hut the one
  where they get off (`TR.stationRoles(ride) -> {ent, exit}`, indices into
  `rt.holds`; the first station while a hut is missing). Where nobody
  boards a train stops for 45 ticks. Every train has to fit into the
  shortest station (`TR.maxCars`). With both huts at one station the ride
  is a round trip, as on a ride with a single station.
* An empty train at the platform leaves after 45 ticks when the queue is
  empty and a train with riders is held behind it.
* Event `rideCrash (ride, { casualties, guests: [ids], off })`, news
  `track.news.crash` / `crash1` / `crash0` (`track.news.off*` for a train
  that left the end of its track), `G.park.reportAccident(...)`; the ride
  is closed. A breakdown that caused the crash ends with it
  (`ride.broken = null`): no mechanic is sent for, the rebuild below puts
  everything in order.
* **The wreck.** The cars of the two trains become loose bodies in
  `ride.tk.wreck = { t: tick, x, y, z: where they met, cars: [{ p: [x, y, z]
  (turning point: tiles, tiles, zu), v: [per tick], t: forward, u: up (unit
  vectors in metres), w: spin (radians per tick), k: 0 | 1 (train), c: car
  number, r: 1 at rest }] }`. The sim steps them: thrown on, tumbling,
  bouncing on the land, sliding to a halt on wheels, side or roof. The
  scatter is `G.util.hash01(ride, tick, car)`: no random numbers are drawn,
  so a crash is the same on every run and across a save. The two trains are
  off `tk.trains`; other trains stand idle where they are. The cars come
  to rest within `TR.WRECK` (180) ticks (all are stopped after twice that)
  and the wreck lies there until the ride is rebuilt.
* **The rebuild.** A crash sets `ride.tk.rb`, the fee in cents
  (`TR.rebuildCost(ride)`: `TR.REBUILD` = a tenth of `ride.cost`, at least
  $50). While it is set `R.canOpen` says `track.err.rebuild`, so the ride
  can be neither tested nor opened. The action `track.rebuild {id}`
  (category construction) pays it, clears the wreck and puts new trains
  in the station. The overview page of the ride window shows the fee and
  the button (`[data-rebuild]`). A crashed ride and its pieces no longer
  sell as new (`ride.pre = 1`, every piece's `u = -1`). Editing the track
  clears the wreck but not the fee. A save from before the fee gets it on
  load for a wreck that was lying there. Guests within 9
  tiles of the collision lose 8 happiness and think `sawCrash`
  (`G.guests.near` / `mood`).
* **How many trains a new ride starts with**: `type.trains` (go-karts 6, car ride 4, log flume 3, monorail 3, miniature railway 2; 1 for the rest), brought down by `spawn` to what the finished layout holds. The powered trains of a transport type start evenly round the circuit (`L / n` apart), so that one calls at a station every n-th of a lap; karts and cars start one behind the other.
* **Photo points (the hook for selling on-ride photos).** A ride with one
  or more `pho` pieces has `ride.photo` = their number (0 without; missing
  on rides from saves made before the piece existed, which have none). Every
  time the middle of a train passes a camera the sim emits

  ```js
  G.events.on('ridePhoto', function (ride, info) { ... });
  // info: { piece: index in T.rt(ride).P, k: key of the piece, train: index in ride.tk.trains,
  //         guests: [ids of the riders of that train, a copy], x, y, z: where the camera looks (tiles, zu) }
  ```

  once per train and pass: with riders on an open ride, with an empty
  list on a test run. A shuttle is photographed on its way out only. The
  track module does nothing else with it (the UI lights the camera's flash
  for a quarter of a second): no money, no thought, no item. A seller
  would listen, remember `ride.id` per guest id until `onExit`, and offer
  the picture at the exit. `ride.photo` says whether a ride can sell any.
  Built-in designs with a camera: `weathercock`, `chalkSquares` (foot of
  the second steep drop), `heronWater` (foot of the second chute) and
  `thereAndBack` (between the station and the loop: the launch).
* **What a trip takes.** `G.trains.tripTicks(ride, fromHut, toHut)`: ticks from joining the
  platform of an entrance hut to getting off at an exit hut, on average (half the headway, then the
  part of a round between the two stations in running direction; 0 without a finished layout). The
  guests weigh it against the walk (`docs/api-guests.md`, transport).
* **Following a train with a camera.** `G.trains.follow(rideId,
  trainIndex)` returns a function for a view to poll once a frame:

  ```js
  var f = G.trains.follow(ride.id, 0), p = {};
  // every frame (alpha: G.sim.alpha while the game runs, 0 while it is paused):
  if (f(p, alpha)) view.centreOn(p.x, p.y, p.z); else stopFollowing();
  // p: { x, y, z (tiles, zu: the middle of the train), tx, ty (heading on the map, unit),
  //      s (m), v (m/s), state: 'train' | 'wreck', under: true in a tunnel }
  ```

  It returns null when the ride is gone, is not a tracked ride or has no
  train of that number (fewer trains now); the view should then stop. In a
  tunnel the point keeps to the rails (`under: true`; the view may switch
  the underground view on). After a crash it stays with the wreck (the
  middle of the cars that lie about) until the ride is rebuilt, then
  follows the new train of the same number; trains replaced by a change of
  the options, by closing and opening, or by loading a game are found again
  by number. A pure reader: no state, no random numbers, no DOM. The ride
  window's own view follows its first train by other means
  (`40-rides.ui.js`). The main view has a button for it under the picture
  of the ride window, "Follow train" (`followTrain` in `46-track.ui.js`,
  on `view.followWith` of the renderer): a second click moves on to the
  next train, the click after the last lets go, and so do Escape, any move
  of the map and a new game; while the train is in a tunnel the
  underground view is on. `test/track-follow.test.mjs`,
  `tools/ui-cross.mjs`.
* **Soaked riders.** A boat that passes a splash piece at more than 2.5
  m/s with riders on board is wet (`train.wet`). Each rider it lets off at
  the end of that lap is pushed onto `ride.tk.wet` with the tick at which
  he is dry again (`TR.SOAK`, 600 ticks, later) and gets the thought
  `splashed` (`G.guests.say`; string `guest.th.splashed` is registered in
  `47-trains.js`). The list is for the picture only and is pruned every 32
  ticks.
* Breakdown kind `brakes` is added to `R.BREAKDOWNS` (gravity rides with two
  or more trains): block and station brakes fail, lifts stop. A train that
  runs into another at 4 m/s or more is a crash; below that it bumps and
  is held. Other breakdowns stop every train where it is: trains at a
  platform let their riders off, the others keep theirs until the repair,
  or until the ride is closed or 900 ticks have passed (then they are
  walked off, reason `'breakdown'`).
* A train that stalls or rolls back: in testing the ride closes with
  `ride.tk.fail === 'stall'`; when open it is a `safety` breakdown, riders
  are let out, trains are reset by the repair.
* Intensity above 10 cuts the excitement rating; guests should also judge
  `ride.ratings.intensity` and `nausea` against their own tolerance.

```js
TR.measurements(ride) -> { len, time, vmax, vavg, gp, gn, gl, air, drops, hdrop, inv, c } | null
     // c: 96 x [speed km/h, height m, vertical g, lateral g] along the lap
TR.testRun(ride, maxTicks) -> {ok, meas}     // tests and scenario setup: run until a lap is measured
TR.reset(ride)   TR.maxTrains(ride)   TR.maxCars(ride)   TR.stationRoles(ride)
TR.WRECK (ticks a wreck lies there)   TR.BODY (m, turning point of a wrecked car above its floor)   TR.SOAK (ticks)
TR.pose(rt, s, out) -> { x, y, z, tx ty tz, ux uy uz, ez, i }     // position and frame at s metres
ride.tk.trains: [{ s (front, m), v, st: 'idle' | 'load' | 'run', lap, hp (next hold point), n: [guest ids], ul, ... }]
```

Physics per tick (30 per second): gravity on every car, rolling resistance
`friction x g`, air drag `drag x v^2`; chain lifts keep `chainSpeed`; brakes
cap `brakeSpeed` and, like the station (4.5 m/s), push a slow train on;
powered types drive at `powered` m/s and keep a gap. Gravity rides use fixed
blocks between hold points (ends of the stations, of brake runs and of
lifts): a train leaves a hold point only when the block ahead is empty.
A train held at a hold point must stand in one block, so a hold point that
lies less than a train's length (plus 0.3 m) after the one before it, or
before the station's, holds nobody: trains run through it, and the blocks
on either side of it count as one (`stops` in 47-trains.js, kept per
train length). `maxTrains` is the number of hold points that do hold,
minus one; it can go down when the trains get longer. Without this rule
chain, brake, chain close together let two trains wait for each other for
good (`test/track-blocks.test.mjs`, which also runs random ovals with two
to four trains). A ride from an older save keeps the trains it has until
its trains or cars are changed.

## 6. UI

(The design picker and the library are in section 7.)

```js
R.trackUi.openBuild(rideId)     // construction window + tool 'track.edit'
R.trackUi.startBuild(type)      // start tool 'track.start' and the design picker (also places designs)
R.trackUi.state / startState    // the tools' own state (tests, scripted input)
```

Start tool: click a tile for the first station piece, or pick a design in
the list and click; `R` rotates, `U` / `N` raise or lower the station (0 to
8 zu above the ground). A design on uneven ground is lifted until it clears
the land (at most 8 zu more).

Construction keys (while the window is open): `J K L` direction, `U N`
slope, `M` long slope transitions, `B` banking, `H` chain, `Enter` build,
`Backspace` remove, `[ ]` step the cursor, `T` other end. `B` and `H` are
swallowed (with a toast) on ride types that have no banking or chain, so the
global bulldozer and staff keys never fire in mid-construction. The view
scrolls before the cursor runs under the construction window. Rising and
falling curves join sloped track only: the window says so
(`track.err.helixJoin`) instead of the bare slope mismatch.

The construction window dims every option whose piece cannot be built at
the open end and gives the reason in its tooltip (`probe(key, value)`: the
selection is tried with `T.add(..., {test: true})`, once per refresh). The
info box shows the next piece and its price, the reason when it cannot be
built, or what removing the selected piece pays back; the price also
stands in a tag beside the ghost. The underground view (also a toggle in
the window) comes on by itself while the pending or the selected piece
lies in a tunnel and goes off when the cursor comes back out.

Supports stop at anything that lies under the rails (no post through a
footpath; buried track does not count). The test-result charts appear once
a lap has been measured. Entity kind `'track.car'` and element type
`'track'` open the ride window on click.

The picture in the ride window follows the first train (`follow(ride)` of
the kind's UI registration, see `docs/api-rides.md` section 6), or looks at
the wreck after a crash.

**Stations.** A station tile is drawn in two sprites: the back one (far
platform with railing and roof posts, track bed) in `draw`, the front one
(near platform, whose edge hides the wheels of what stands at it, near
railing and posts, the canopy) in `drawFront`, after the trains. The front sprite is drawn in half columns
(`view.drawFootprint` with a one-tile footprint) by the station tile
nearest the camera in each column, like any multi-tile object
(ARCHITECTURE 8.6), so a car that reaches into the next tile is under the
roof of both. The look is the type's `station` (table `STATION`): roof
shape and size, posts, railing, deck. Every canopy keeps `eave height -
0.8 x lateral offset of the eave >= 1.4 m`, which is the condition for
never overlapping the riders on screen. No railing where a hut stands;
end fences on the first and last tile; legs under a raised station.

**Cars.** `SHAPES[car.shape]` = `{seats, mid, first, last?, lod, arms?,
boat?, smoke?}`; a variant is a list of parts in metres along the car's
forward (a), right (b) and up (c) axes: `box`, `pa` / `pb` (convex profile
along / across the car), `wh` (wheels), `tq` (quad seen from above),
`band` (on the camera side), `q`, `ln`, `dot`, `row` (seats with their
restraint), `heads` (riders behind glass). Parts carry a layer (0 chassis,
1 body, 2 riders, 3 roof) and are depth-sorted once for each of the eight
ways a car can face. Riders wear their guest's colours; on a drop
(`tz < -0.3`, `v > 5`) three in four raise their arms. Zoomed out
(`view.k < 0.75`) a car is one box.

**Water.** A boat bobs and rolls on level water, trails a wake, and the
trough wall on the camera side is drawn again over its hull. While a boat
ploughs through a splash piece a fountain of drops stands at its bow
(`bursts`, UI state made when a view sees it, like the sound). Riders in
`ride.tk.wet` drip and leave a puddle.

### Supports

One post per piece tile, from the rails down to the ground (`supports` in
46-track.ui.js; trestles for timber and `trestle` types). Nothing is drawn
through a footpath or another thing under the rails. Over other TRACK a
bent stands astride it instead (`straddle`): on every other tile, a post at
two corners of a square round the rails (0.36 tile out) with an arm to the
rails, the corners chosen clear of the track below (0.3 tile from its
centreline, `fouls`). The upper run of a half loop, which shares its tiles
with the way in, gets the same. `R.trackUi.count.bent` counts the posts of
bents drawn (for `tools/ui-rides-visual.mjs`).

## 7. The player's own designs (`T.library`)

A design is a layout without a place: taken from a finished ride, kept for
every park, placed whole with `T.placeDesign`. The library is NOT game
state: it lives in `G.platform.storage` under the key `skyrail.designs`
(`{v: 1, next, list}`), beside the save slots and the scenario profile, so a
new game, a loaded save and an imported save all see the same designs, and
saving one changes nothing in `G.state`.

```js
{ id: 'my7', name, type: rideTypeId, pieces: 'stn*3 s0u+ ...',
  entrance: [stationPiece, side] | null, exit: [...] | null,     // null: the layout has no room for that hut
  colors: [c0, c1, c2],
  lift: 4,              // zu the station must stand above level ground (the lowest rails lie below it); left out when 0
  stats: { len, time, vmax, vavg, gp, gn, gl, air, drops, hdrop, inv,   // TR.measurements at the time of saving
           e, i, n },                                                  // base ratings; missing when the ride was not tested
  at: wallClockMs, user: true, list: [{p, f}] }                         // user and list exist on the working copy only

T.describe(ride) -> {ok, err, design}      // the layout of a ride as a design (no id, no name); needs a closed
                                           // circuit with a station: track.err.notClosed / noStation
T.library.list(typeId?) -> [design]        // oldest first; do not mutate
T.library.get(id)
T.library.save(ride, name, {replace}?) -> {ok, err, id, design, replaced}
T.library.rename(id, name)   T.library.remove(id) -> bool
T.library.exportText(id) -> string         // also for a built-in design id
T.library.importText(text) -> {ok, err, id, design}
T.library.reload()                         // read the storage again (tests; another tab wrote it)
T.library.KEY / MAX (80 designs) / MAX_PIECES (600) / FORMAT ('skyrail-track')
```

* `save`: an empty name becomes the ride's name. A design of the same ride
  type with the same name (case does not matter) is replaced only with
  `{replace: true}`; without it the result is `track.lib.err.exists` with
  the old design's `id`. A ride without a hut gets the first free spot
  beside a station for it. Other errors: `track.lib.err.full`,
  `track.lib.err.storage` (the write was refused: nothing changes).
* Text format: one line of JSON, `{"format": "skyrail-track", "version": 1,
  name, type, pieces, entrance, exit, colors, lift, stats}`. Exporting an
  imported design gives the same text again.
* `importText` trusts nothing in the text. The ride type must be a tracked
  type of this game (`track.lib.err.type`); the pieces must parse, start
  with a station, be allowed for the type, join everywhere, close on
  themselves, never cross themselves on one level and keep within the
  type's stations and 600 pieces (`track.lib.err.pieces`); anything else
  is `track.lib.err.format` (`track.lib.err.newer` for a higher version).
  Names are cut to 40 characters without control characters, colours must
  be `#rrggbb` (else the type's), figures must be finite numbers of the
  known keys, a hut must point at a station piece. A name that is taken
  gets a number: `Name (2)`. What a design costs and measures once built
  comes from the pieces, never from the text.
* The same checks run when the library is read, so a damaged store or a
  record of a ride type that no longer exists simply drops out.
* Event `trackDesigns` after every change of the library.
* Placing: `T.placeDesign({design: libraryDesign | id, x, y, dir, z})`. On
  level ground a design with a `lift` has to be placed with `z` = ground +
  `lift` (the start tool does that); its huts then need foundations, which
  go up to 8 zu, so a layout that dips more than 8 zu below its station
  only fits where the land falls away too.

UI: the start window of a tracked type (`R.trackUi.startBuild(type)`) is the
picker. It lists "Build it yourself", the built-in layouts and the player's
designs of that type as cards: a thumbnail of the layout
(`R.trackUi.designThumb(design, w, h)` -> canvas), footprint, length, top
speed, highest g, the three ratings (or "not tested yet") and the price on
level ground. A click selects (`R.trackUi.chooseDesign(design | null)`), the
ghost of the whole layout follows the pointer. The player's cards have
Rename, Export (a window with the text and a Copy button) and Delete (asks first);
"Import design" opens a window to paste a text into
(`R.trackUi.openExport(id)`, `openImport()`). The pencil on a card renames
(`openRename(id)`: a field with the old name; a name another design of the
type has, or none, is refused in the window). The track page of the ride
window has a name field and "Save design" (`R.trackUi.saveDesign(rideId,
name)`; it asks before replacing a design of that name).

## 8. Below the surface: cuttings and tunnels

`T.landClass(def, tileIndex, pose)` says how one tile of a piece lies to
the land:

| Class | When | Element | Price |
| --- | --- | --- | --- |
| `T.OPEN` (0) | the rails are nowhere more than 0.3 zu under the surface | on or above the land | supports per zu |
| `T.CUT` (1) | below the surface, but the element reaches out of the tile | `z < minZ`, `top > minZ` | `supCost` per zu of depth |
| `T.TUNNEL` (2) | the whole element with its 4 zu of clearance is below the lowest corner | `top <= minZ` (an underground element) | `supCost` x 10 |

* **Placing.** `checkAt` allows all three (tunnel tiles through
  `M.checkFree(..., {underground: true})`), except with `opts.noDig`, which
  `placeDesign` sets unless called with `dig: true`: whole layouts are
  lifted over the land as before. Stations stay above ground; a corkscrew
  needs its air below except inside a tunnel; nothing goes below height 0.
  Level track enters a hill through a cliff of two land steps directly; a
  smooth hillside or a dive from level ground gives one to three tiles of
  cutting first.
* **The land afterwards** is held by the map itself: a tile that carries a
  cutting cannot be changed (`err.terrainSupports`), land over a tunnel may
  rise, and sink only down to the tunnel's top (`err.obstructed`). So the
  class of a built tile never changes; `rt.P[i].ug` and `rt.UG` are worked
  out again with every layout from the same function. Paths and scenery go
  over a tunnel, not over a cutting.
* **Trains** run through like anywhere else; nothing in `47-trains.js`
  knows about tunnels.
* **Drawing** (`46-track.ui.js`). A cutting is a pit: the opening is the
  tile's outline, inside it the two far walls (the tile's cliff colour),
  the floor and the track; the track and any car in it are clipped to "the
  opening and everything above its two camera-side edges". A tunnel tile
  is not drawn (the engine hides underground elements); the tile outside
  draws the portal (`portalsOf(rt)`: one per place where a tunnel tile
  follows another class) as an arch in the plane of the tile edge, on the
  cliff or on the wall of the pit, when that face looks at the camera. A
  car whose centre is in a tunnel is not drawn, except clipped to a mouth
  that faces the camera while it is within a car's length of it. With the
  underground view on, everything is drawn.
* **Engine support used**: elements entirely below the surface, the
  `underground` occupancy option, the terrain rules above, the underground
  view. Nothing in the engine had to change. What the engine does not do
  and the track module does itself: portals, pits, and hiding cars (an
  entity is never hidden by the land it is under).


## Stage 6 additions by the integration

* **Lines.** Transport types may run five trains (`maxTrains: 5`, was 3):
  a line of 500 m with three trains had a train every 1,070 ticks at each
  station, and guests gave up waiting. Every station takes its own
  entrance and exit (`docs/api-rides.md` section 10); the built-in designs
  `parkLine` and `skyShuttle` still come with one pair.
* **`failSafe`.** A type with fail-safe blocks has no brake failures
  (`breakdownKinds`). The Hopscotch Coaster is one: three single cars on
  174 m met at the station after nearly every brake failure, and four of
  eleven scripted scenario plays lost the ride to a crash.
* **Tiers.** `hopCoaster` is research tier 1 (the first scenario starts
  with it), `raftRide` tier 4 (the lake scenario `heron` starts with it).
* **Sound.** A raft that enters rapids or a waterfall is heard as a splash
  (`92-sound.ui.js`).

## Fusion wave 2A additions (G-RIDECORE)

* **Booster** piece `bst` (`feat: ['booster']`), on `loopCoaster`,
  `steelCoaster` and `launchShuttle`: pushes a train to
  `ride.op.boosterSpeed` (30-110 km/h, standard 60; an option only when the
  layout has a booster). A shuttle is pushed on the way out only.
* **Feature tags.** Every piece def has `feat: [fid, ...]`; a piece is allowed
  only when every feature is there (`G.research.hasFeature`). `T.allowed`
  and `checkAt` then answer `track.why.research`.
  `T.ALWAYS_FEATURES`, `T.typeFeatures(type)` (the features a type brings:
  `{fid: 1}`), `T.missingFeature(type, def)` (the missing id or null),
  `T.gates(fid)` (does some type have a piece needing `fid` without bringing
  it? Research skips a feature that gates nothing: `loop`, `halfLoop`,
  `cork`, `booster`, `photo`, `rapids` in this catalogue).
* **Shelter.** `T.shelteredShare(ride)` 0..1: share of the track length in a
  tunnel or a station (stations have canopies); `type.shelter` = 1. Feeds
  `R.exposureOf`.
* **Designs.** `T.designs(type)` leaves out designs with a piece whose
  feature is missing; `T.designs(type, {borrow: true})` adds sibling types'
  layouts as `'<design>@<type>'` (`T.design` finds them; no measured stats).
* **Design source.** `ride.tk.src = 'built' | 'builtin' | 'library'`
  (missing on old saves). A library design whose pieces are exactly a
  built-in layout's (saved from a placed built-in ride, or imported from
  its export text) carries `ds.from = <built-in id>` and places as
  `'builtin'`.
* **Shapes and stations.** `T.ui.defineShape(id, shape)`, `T.ui.shape(id)`,
  `T.ui.defineStation(style, def | fn)`, `T.ui.station(style)`.
* **Telemetry.** `tk.meas.f` holds a finer chart, four numbers per sample
  (km/h, height m, vertical G, lateral G), sampled every `meas.fs` m (or
  thinned for shuttles: `meas.ft` s per sample). Output only.
* **physics2** (fusion flag, on since stage 5; measured at the wave 2A BALANCE
  step, see `docs/fusion-ports.md` `bal-2a-physics2` and `s5-physics2`): substeps, `TR.CHAIN_ACC`, brake
  profile capped at 3 g, splash drag; the rating terms `TR.ratingTerms(ride)`
  -> `{turns, tunnels, crossings, water, bonus (at most TR.TERMS_MAX), req}`.
  The duplicate-type fair price has its own flag, `dupPrice` (off).
* **Built-in layout draw** (stage 5): a built-in layout of
  `src/48-tracktypes.js` / `src/49-tracktypes-more.js` may carry `ds.draw`,
  a fixed excitement the park generator orders, spaces and pools its rides
  by (`src/68-parkgen.js`); `ds.stats` stays the measured table the picker
  shows. A layout without a draw (the stage-5 layouts `brambleTwist`,
  `grandRound`, `otterFalls`) is never built by the generator.

## Fusion wave 2B additions (G-COASTERS)

Five tracked types ported from Lift Hill Tycoon live in
`src/49-tracktypes-more.js` (type rows, two built-in layouts each, their
measured stats; `G.trackTypesMore = {list, designs}`) and
`src/49-tracktypes-more.ui.js` (car shapes and station looks through
`T.ui.defineShape` / `T.ui.defineStation`). Every one is researched and has
`parkgen: false`. Checks: `test/coasters-fusion.test.mjs`, the chairlift year
in `test/transit.test.mjs`, browser look `tools/ui-coasters.mjs`.

| Type | Name | Layouts | Notes |
| --- | --- | --- | --- |
| `standUpCoaster` | Standing Ovation | `tallStory`, `kneeKnocker` | the looping coaster's track; riders stand (`row` kind `s`) |
| `ghostTrain` | Midnight Carriages | `cobwebLane`, `creakingStair` | driven at 1.65 m/s; `shelter: true`; door breakdowns; station `house` |
| `invertedCoaster` | Dangling Feet | `owlSwoop`, `roostRun` | `hang` |
| `swingCoaster` | Pendulum Flyer | `pendulumRun`, `sycamoreSpin` | `hang` + `swing` |
| `chairlift` | Skyhook Chairs | `ridgeLine` (two stations), `treetopLoop` | `hang` + `cable` + `swing` |

* **Hanging types** (`hang: true`, `hangDepth: 3` zu). The centreline of
  every piece is where the riders are; the rail runs `hangDepth` above it
  along the track's up vector (inside a loop, out of a banked turn). So
  nothing in `46-track.js` changes: the element range a piece claims (rails +
  `CLEAR`, 4 zu) holds the cars below and the rail above, g forces are
  measured at the riders, and huts and stations stand at the riders' level. A
  footpath passes under where the riders' feet clear it by two land steps (4
  zu), which puts the rail 7 zu over the path. Drawing (`46-track.ui.js`):
  family `hang` (`famOf`); the rail sprite (`hangrail`) is drawn in
  `drawFront`, after the cars that hang under it, except on pieces that turn
  over (`def.inv`), where it is drawn before them; supports are gallows
  beside the cars on the side away from the camera (`R.trackUi.count.gallows`).
  Station style `hangar` clears the rail. Car shapes start at the riders'
  feet (c = 0) and reach up to the bogie at 2.4 m.
* **Swinging cars** (`swing`: the largest angle, radians). `47-trains.js`
  `swingStep` runs a damped pendulum per train (`tr.sw` angle, `> 0` out to
  the right of travel, `tr.swv`, `tr.sws` at the stop) toward the force the
  riders feel (the unclamped angle: past the stop the arm rests on it with
  `tr.sws = 1`); the arm is the hang depth. The measured lap takes the
  riders' g: vertical along the arm, lateral only at the stop (0 and
  0.04 g on the two `swingCoaster` layouts; a radius-2 turn at speed gives
  about 0.4 g). The drawer turns each car about the rail by
  `tr.sw`.
* **Cable** (`cable: true`, the chairlift). `cableStep`: every chair (a
  "train" of one car) runs at `type.powered` and never stops; chairs start
  evenly spaced (`spawn` of a transport type); one whose middle is on a
  platform lets off the riders bound for it (`tr.ul`, counted as it comes in)
  and boards who waits there while it passes (not in the last metre). A
  breakdown stops the rope; closing or a breakdown lets riders off at the
  next platform. `tripTicks` and `cycleTicks` count no dwell for it, and
  `options()` offers only the number of chairs (`trains`; no cars, waits,
  departure load or circuits). Family
  `cable`: the haul rope, pylons on every other tile. Riders handed over as
  plain ids wait for a chair; a ride without a queue line drops them when the
  queues are next trimmed, so feed it continuously in tests.
* **Shuttle boosters** brake a train rolling back over them, down to
  `TR.BOOST_BACK` (2.5 m/s) and no further.
* **Shape helpers** for other files: `T.ui.variant(parts)`,
  `T.ui.seatRows(...)`, `T.ui.CAR` (shared colours); a station style record may
  carry `colors(col) -> [roof, eaves, posts, railing]`. Rider kinds in a `row`:
  `s` standing, `v` seated with the legs dangling (both with the shoulder
  harness).

## Fusion wave 2C additions (G-KARTS)

Two-lane go-kart races with overtaking, from Lift Hill Tycoon (A10 in
`docs/fusion-ports.md`), in `src/47-trains.js` ("go-kart races") for any
type with `race: true` (today `goKarts`). Checks:
`test/karts-fusion.test.mjs`, the spacing in `test/trains.test.mjs`;
browser look `tools/ui-karts.mjs`.

* **Modes** (`ride.op.mode`, an operating option of the type, changed only
  while the ride is closed: `track.err.closeForMode`). `continuous`, the
  standard for new rides and older saves (trains module version 2): free
  laps, each kart leaving when it is ready and following the kart before it
  in one file, exactly the rule of the game before the races came (no lanes,
  no stats; so every park and band built on it is unchanged). `race`: the
  karts stand on the grid two abreast (`TR.raceInfo(ride).grid` = 2 x the
  karts one lane of the shortest platform holds; `TR.maxTrains` is capped by
  it); the platform's departure rules (load, minimum and maximum wait, an
  untested ride's empty start) are taken over the whole field and all karts
  leave together. The first kart over the line after its laps wins; every
  other kart ends the race when it next crosses the line (`tr.le`; one
  already past the line on its way in stops now). Event
  `kartRaceWon (ride, {w, g, t, ov, bl})`.
* **Lanes in a race.** Each kart has a lane `tr.ln` (-1 the pit side, +1 the
  other) and a goal `tr.lg`; it moves `TR.KART_LANE_STEP` (1/15) a tick
  towards the goal, so a change takes a second. Two karts can touch only
  while their lanes are less than 1.5 apart, where they are or where either
  is heading; the powered spacing rule (`TR.GAP`) holds between those only
  (the nearest such kart ahead, not the train before in the list). A kart
  within 5.2 m of a slower one whose speed it beats by 0.25 m/s swings out
  into the other lane when that lane is clear (every kart in it at least
  `GAP` + 1 m away, plus the braking distance of the speed difference at
  7 m/s2) and stays there. Heading home (24 m before the station on its last
  lap) a kart picks the lane it parks in on the grid (`tr.fl`).
* **Pace.** `type.speedVar` spreads the vehicles' speeds as before; in a race
  it is the driver's (the first rider's id), so every race comes home in
  another order. Empty karts, and the first kart while it is measured, go at
  the kart's own pace, so a test lap is the same in both modes.
* **Stats.** `ride.tk.kr = {n (races started), done, ov (overtakes),
  bl (best lap, ticks), cur: {t0, ov, bl} | null, last: {w (kart index),
  g (its driver), t, ov, bl} | null}`; an overtake is one kart getting past
  another within 12 m. `TR.raceInfo(ride)` reads them in seconds (null for a
  type that does not race), with the leader and lap of the race under way.
* **Queue patience.** `TR.raceTicks(ride)`: a race's length (its laps at the
  measured or estimated lap time), 0 when the ride does not race. Guests in
  the line add it to their patience (`src/50-guests.js`), as a guest who joins
  as a race starts waits for the next one.
* **Drawing** (`46-track.ui.js`): the road family is 2.7 m wide with a dashed
  centre line; a racing kart is drawn `ln x 0.66` m to the right of travel
  (free-lap karts keep to the middle). The Races tab of the ride window
  (`src/47-karts.ui.js`, `G.rides.ui.addTab`) shows the mode, the race under
  way, the last winner, overtakes and best laps.

## Fusion wave 3A additions (P-RIDE-UI, integration)

* **Cable speed.** A cable ride (`type.cable`, the chairlift) has the
  operating option `cableSpeed` (`ride.op.cableSpeed`, tenths of a m/s,
  15-35, default `type.powered * 10`). The chairs, the lap estimate and the
  measured lap follow it; a change has the next lap measured again. Trains
  module version 3 sets it on older saves.
* **Track families.** `T.ui.defineFamily(fam, {lat, up, draw(k), front(k)})`
  registers how a family's tiles are drawn (`draw` before the trains,
  optional `front` after them; `lat` / `up` bound the sprite box, metres);
  `T.ui.useFamily(typeId, fam)` puts a type in a family; `T.ui.familyOf(type)`
  returns it. The ghost train uses the `haunt` family
  (`49-tracktypes-more.ui.js`). This is where an art skin plugs in its
  families.
* **Preview hook.** The tracked kind's `preview(c, type, w, h)` draws the
  station and the next pieces of the type's first design for the New ride
  window (false when the type has no design).
* **Telemetry.** The Track tab draws the sim's fine chart live (`tk.m.f`
  while a lap is measured, `tk.meas.f` afterwards) on an axis spanning the
  whole lap, with the current speed, height and g beside it.
