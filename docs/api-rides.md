# Rides, flat rides and shops: API for downstream modules

Files: `src/40-rides.js` / `.ui.js` (framework, `G.rides`), `src/42-flatrides.js`
/ `.ui.js` and `src/43-flatrides-more.js` / `.ui.js` (kind `'flat'`, 24 types,
`G.flatRides`), `src/44-shops.js` /
`.ui.js` (kinds `'shop'` and `'facility'`, 19 types, 21 items, `G.shops`),
`src/81-table.ui.js` (the sortable table of the list window, `G.ui.table`,
section 8). Tests: `test/rides.test.mjs`, `test/shops.test.mjs`; browser:
`tools/ui-rides.mjs`. `R` = `G.rides`, `S` = `G.shops`.

Units: money in cents, time in ticks (30 to the second at normal speed).
**Everything a window shows is per month** (`R.MONTH` = 2250 ticks, the month
of the ledger): customers, income, costs, profit, running cost, capacity.
Seconds are used for lengths of time only: a ride, a wait. A type's `runCost`
is still written per "ride hour" (`R.HOUR` = 1800 ticks = 24 game days, 0.8 of
a month); `R.runCostPerMonth` converts it, and the per-hour fields of
`R.stats` remain for older callers. Nothing on screen says "per hour" in the
windows of these files (`tools/ui-rides.mjs` reads them all for it).

## 1. Types, kinds, instances

```js
R.defineType(def) -> def          // also G.content.register('ride', def)
R.type(id)  R.types()  R.typeOf(ride)  R.def(ride)
// def: { id, kind: 'flat' | 'tracked' | 'shop' | 'facility',
//        category: 'gentle' | 'thrill' | 'coaster' | 'water' | 'transport' | 'shop',
//        nameKey, descKey, w, h, height (zu), cost, runCost (per ride hour),
//        colors: [main, accent, trim], research: {category, tier},
//        flat rides: capacity, cycleTicks, cycles, maxCycles, ramp, reliability (0 = never breaks),
//                    ratings: {excitement, intensity, nausea}, exposure (0 indoor .. 1 open air, default 1),
//                    unit: 'rounds' | 'swings' | 'drops' | 'time' (what a cycle is called), modes: true (has a
//                    mild and a wild mode), reverse: true (can run backwards), depart: [load, minWait, maxWait],
//        shops: items: [itemId] }
R.registerKind(kind, controller)   // section 6
```

A ride of ANY kind (shops included) is one plain object in
`G.state.rides.list` (`G.state.rides = { list, nums }`):

```js
{ id, type, kind, name: string | null, num,        // show names with G.tv(R.nameOf(ride))
  x, y, w, h, dir, z,                               // footprint min corner, size as placed, facing, base height
  status: 'closed' | 'testing' | 'open',            // R.statusOf(ride) adds 'broken'
  broken: null | { kind, since, mech, fixAt, hold },
  colors: [c0, c1, c2], price, built, cost, runAcc, st: {...},        // use R.stats(ride), not st
  ref: tick of the last refurbishment (absent: never), rf: {until, reopen} while one is under way,
  // attractions (flat, tracked):
  entrance, exit: null | { x, y, dir, z },          // hut tile; dir points away from the ride, at the path
  queue: [guestId], queueT: [joinTick], qv,         // qv changes whenever the queue changes
  riders: [guestId], op: { inspect, ...kind options }, ratings: {excitement, intensity, nausea},
  mods: {scenery, age, weather, fair}, rel, inspected, fixed, tested,   // fair: the excitement without the weather factor
  inspNow: tick an inspection was asked for by hand (absent: none), inspMech: staff id on his way to inspect,
  // flat: ph: 'idle' | 'load' | 'run' | 'unload', pt, runT, fb, lb, ur, rp: {c, m, b} (cycles, mode, backwards of
  //       the run under way);  op: { minWait, maxWait, load, cycles, mode?, dir? }
  // shops: prices: {itemId: cents}, sold: {itemId: n}, sb: {itemId: [n x 6]} (units in the six buckets of the month) }
```

```js
R.get(id)  R.list()  R.at(x, y) -> ride | null  R.isAttraction(ride)  R.centre(ride)
R.nameOf(ride) -> string | {key, params}      R.statusOf(ride)
R.capacity(ride)  R.capacityPerMonth(ride)  R.capacityPerHour(ride)     // riders when every cycle runs full
R.stats(ride) -> { customers, income, costs, profit,                      // since it was built
                   customersPerMonth, incomePerMonth, costPerMonth, profitPerMonth,   // the rolling month, see below
                   runCostPerMonth, age (months since built), wear (months since built or refurbished),
                   customersPerHour, incomePerHour, costPerHour, profitPerHour, runCostPerHour,   // older callers
                   // attractions: queueLength, queueTime (ticks), popularity, satisfaction (0..1, -1 unknown),
                   //              downtime (0..1), reliability, breakdowns, cycles }
R.statusInfo(ride) -> { status: 'open' | 'closed' | 'testing' | 'broken' | 'refurb', why: {key, params} | null,
                        level: 0 fine | 1 worth a look | 2 earns nothing as it stands }   // one line for lists
R.valueOf(ride)  R.totalValue()     // depreciated worth as an asset: 75 % of the cost when new, 20 % after 48 months
R.used(ride) -> bool                // has it ever had a customer (a rider who boarded, a sale, a free restroom visit),
                                    // or did it come with the park (ride.pre, set by a scenario's starting park)?
R.refund(ride)                      // what demolishing pays now, see below
```

**Refunds.** A ride, stall or placed design pays back its whole price for as
long as it has never had a customer (`R.used(ride)` is false), however old it
is: test runs, standing closed and waiting for guests do not count. From the
first customer on it pays `R.valueOf(ride)`. So a mistake is undone for free,
and nothing can earn for a while and then be sold at no loss. Track pieces
follow the same rule one by one (`docs/api-track.md`, section 3). What a
scenario sets up (`Builder` with its default free options) was never paid for:
it carries `ride.pre = 1`, its piece records `u = -1`, and it sells at
`R.valueOf(ride)` from the first day, so a starting park cannot be turned into
cash on day one (Rustgate Gardens: $1,475 for its nine old rides, not the
$7,374 they cost new). The park
value is a separate rule of the economy module: `G.economy.assetValue(ride)`
is 0 until the first customer and is phased in over the first week.

**The rolling month.** A ride counts customers, income and costs in six
buckets of five days (`R.MONTH / 6`); the per-month figures are their sum,
scaled up for a ride younger than a month (`R.monthRate(ride)`). So the list
shows what a ride does now, a month after a price change the old price is out
of it, and the figures add up with the ledger's month. A fare handed back is
booked as a negative sale: the month's income can dip below nothing, the
customers of the month stop at 0. A kind hears of a new bucket through
`onBucket(ride, index)` (shops reset their per-item counts there).

`R.statusInfo` is what the list and the status lines show: `why` is what a
broken ride waits for (`R.waitsFor`, section 4), why a closed ride cannot
open, or what is wrong with an open one (entrance or exit not on a path, no
queue line, a stall whose counter faces no path: `shop.warn.noPath`).

Events: `rideCreated (ride)`, `rideRemoved (ride)`, `rideChanged (ride)`.
News focus `{kind: 'ride', id}` is registered. Element types: `'ride'`
(footprint parts), `'shop'`, `'ride.hut'`; every part carries the ride's `id`.

**Transport lines (stage 5b).** `R.lineLength(ride)`: tiles (Manhattan) between the entrance and the exit of a ride of category `transport`, 0 for every other ride. `R.rideValue` adds 4 cents for each of them, so the fair and the default price of a line grow with its length (a monorail over 37 tiles: fair $3.40 against $1.90 for a round trip). The guests' side is in `docs/api-guests.md` ("Transport").

## 2. Actions (`G.defineAction`, all take `{test, free}`)

```js
R.build({type, x, y, dir, colors?}, {unlocked?, ignoreOwnership?}) -> {ok, cost, id, z, rect}
        // footprint kinds only (flat, shop, facility); (x, y) = min corner; opts.free or opts.unlocked skips research
R.demolish({id})                 // any kind; refund = R.refund(ride); also the element types' remove hook
R.placeHut({id, role: 'entrance' | 'exit', x, y, dir?})   R.removeHut({id, role})   // free; removing closes the ride
R.checkHutSpot({x, y, z}, opts) -> {ok, err, x, y, z0, z1}   // could a hut stand there? (not an action; used by designs)
R.setStatus({id, status})        R.setAll(status, shops?) -> n
R.rename({id, name})   R.setColors({id, colors} | {id, index, color})
R.setPrice({id, price})          // a number 0..R.MAX_PRICE; ride.err.gateOnly in a park that charges at the gate only
R.setOption({id, key, value})    R.options(ride) -> {key: {min, max, step, unit?} | {values}}
R.inspectNow({id})  R.callMechanic({id})  R.refurbish({id})    // section 4
S.setPrice({id, item, price})    // a number 0..S.MAX_PRICE
```

`R.setOption` validates against `R.options(ride)` (numbers must be numbers),
then asks the kind (`checkOption`: tracked rides refuse `trains` and `cars`
while the ride is open, broken or carrying riders, `track.err.closeFirst`).
After the change the kind hears of it through `onOption(ride, key, value,
old)` and the ratings are recomputed.

Placement: the base stands at the highest corner of the footprint (at most 8
zu above the lowest, foundation priced per zu); not on water. Huts go on a
tile touching the footprint (`R.hutSpots(ride, role)`), ground not above the
base. Opening needs both huts (`R.canOpen(ride)` -> error key | null); a test run (`R.canOpen(ride, 'testing')`) does not, and a ride without an exit hut never breaks down. Shops
are one tile, `dir` = the side the counter faces, and open when built.
Errors: `ride.err.noType / locked / uneven / hutSpot / noEntrance / noExit /
noRide / gateOnly` plus the stock ones.

## 3. Guest protocol (for the guests module)

Guests are plain ids. The ride never moves a guest; it tells the guests
module what happened through ONE handler object, installed once at load time:

```js
R.setGuestHandler({
  onBoard(guestId, ride, price) -> false to refuse,   // called to board. false: he is out of the queue, nothing is
                                                      // charged, no onKick follows. Otherwise the guest is on the ride:
                                                      // hide him, take `price` from his cash (the ride books the income).
                                                      // Return a NUMBER to pay that instead (G.marketing.ridePrice voucher)
  onExit(guestId, ride, info),      // released at the exit: info = {x, y, z, dir, connected, reason, ratings}
                                    // (x, y, z) = centre of the path tile in front of the exit hut;
                                    // reason: 'done' | 'breakdown' | 'closed' | 'demolished' | 'crash' (tracked rides)
  onKick(guestId, ride, reason),    // removed from the queue: 'closed' | 'demolished' | 'noAccess' | 'queueShort'
  isReady(guestId, ride) -> false,  // optional: the head of the queue has not reached the entrance yet
});
```

Sequence:

1. **Choose.** `R.canJoin(ride)` (open, not broken, queue not full). Judge the
   price with `R.priceOf(ride)` (0 when the park may not charge for rides)
   against `R.fineValue(ride)` (cents one ride is worth to a typical guest on
   a fine day: age and scenery are in it, the rain is not, and it is
   multiplied by `G.park.rideWorth()` when the park module has it: more in a
   park whose gate is free) and the ratings. `R.rideValue(ride)` is the same
   with the weather in it: how much a guest wants the ride right now.
   Report the decision: `R.noteInterest(ride, liked)` (feeds popularity).
2. **Walk** to nav target `R.navId(ride)` = `'ride:<id>'` (registered and kept
   up to date by this module; position `R.navPoint(ride)`: the footpath tile
   at the far end of the queue line, or the tile in front of the entrance
   when there is no queue line). `R.navPoint` is null while the entrance is
   not connected.
3. **Join.** Step onto `R.entryPoint(ride)` (last queue tile) and call
   `R.join(ride, guestId)` -> `{ok, err, index, price}`; errors
   `ride.err.closed / broken / noAccess / queueFull`. Capacity:
   `R.queueCapacity(ride)` = 4 per queue tile (`G.paths.queueChain`), 4 in
   total without a queue line.
4. **Wait.** Stand at `R.queueSlot(ride, R.queueIndex(ride, guestId))` ->
   `{x, y, z}` (index 0 is next to the entrance; tiles in order:
   `R.queueTiles(ride)`). Re-read the slot when `ride.qv` changed. Give up
   with `R.leaveQueue(ride, guestId)`. While a ride is broken the queue stays;
   leaving is the guest's decision.
5. **Board.** The ride calls `onBoard` for the head of the queue (first come,
   first served; `isReady` lets it wait for a guest still walking up).
6. **Ride.** The guest id is in `ride.riders`; riders are drawn by the ride,
   in the seat of their place in that list and wearing the guest's own look
   (`R.gfx.shirt(id)`, `R.gfx.head(id)` read `G.guests.get(id).look`).
7. **Exit.** `onExit` puts the guest back on the path. Then call
   `R.noteSatisfaction(ride, 0..1)`. `info.connected` is false when the exit
   hut does not open onto a path: the position is then the bare tile in front
   of the hut (or the ride's centre when there is no exit hut at all).

Nobody is kept on a ride for ever. A breakdown that holds the riders on
board (`broken.hold`: jammed restraints on a flat ride in mid-run, any
breakdown of a tracked ride out on the line) lets them off with reason
`'breakdown'` when the ride is closed or after 900 ticks without a repair;
closing a ride lets a running cycle finish and then releases with `'closed'`.
A ride empties from the back: the last guest to board is the first off (flat
rides and trains alike), so nobody changes seats while the others get out.

**Operating options of a flat ride** (`ride.op`, `R.setOption`; every one of
them changes the cycle, `test/rides.test.mjs` runs all 14 types through them):

| Option | Values | Effect |
| --- | --- | --- |
| `minWait` | 0..1800 ticks, step 30 | the ride does not leave before this long after its first rider boarded (a full ride leaves at once) |
| `maxWait` | 0..3600 ticks, 0 = no limit | it leaves this long after the first rider boarded whatever the load |
| `load` | `'any' \| 'quarter' \| 'half' \| 'full'` | riders needed before it leaves (1, a quarter or half of the capacity rounded up, all seats: `G.flatRides.loadNeed`) |
| `cycles` | 1..`type.maxCycles` | length of the run: cycle ticks x cycles + `type.ramp` (`G.flatRides.runTicks`); more cycles raise intensity and nausea, a little excitement up to twice the standard length, and lower the capacity a month. A run under way keeps its length. `options().cycles.unit` (`type.unit`) names a cycle: rounds, swings, drops, or `'time'` (the window then shows seconds); a type with `maxCycles` 1 has nothing to choose and the row is not shown |
| `mode` | `'mild' \| 'normal' \| 'wild'`, types with `modes` | how hard the machine is driven (`G.flatRides.MODES`): mild turns 12 % slower with 0.94 / 0.80 / 0.72 of the excitement, intensity and nausea; wild 10 % faster with 1.06 / 1.22 / 1.30. Cups, manor, ship, motion theatre, spinner, pendulum |
| `dir` | `'forward' \| 'backward'`, types with `reverse` | backwards is 1.03 / 1.04 / 1.12 of the three ratings. Carousel, chair swing |
| `inspect` | `R.INSPECT_VALUES` days | section 4 |

A mode or direction changed in mid-run applies from the next run: the run
under way keeps what it started with (`ride.rp`), and the picture follows
`rp`, not `op`. Options a ride of an older save lacks are filled in at load.

**How a new flat ride leaves** (`type.depart`, else `['half', 150, 900]`): with
half a load, at the earliest 5 s and at the latest 30 s after the first rider
sat down. The spiral slide waits for half its six at most 15 s, the maze and
the manor for a quarter. Measured in the park the scripted player builds in
the first scenario (13 flat rides, about 400 guests, every departure of two
months, `.tmp/rides-finish/loads.mjs`):

| Default | Mean load | Runs under a quarter full | Riders carried |
| --- | --- | --- | --- |
| any load, 3 s (until `d0a35b6`) | 39 % | 39 of 121 | 715 |
| half a load or 20 s | 49 % | 25 of 103 | 697 |
| half a load or 30 s, the slide half or 15 s (now) | 59 % | 2 of 88 | 777 |

`R.capacityPerMonth(ride)` = capacity x `R.MONTH` / (run + boarding and
unloading + `minWait`).

Nothing else is required: with no handler installed everybody is accepted.
`test/rides.test.mjs` runs the whole sequence with simulated guests.

## 4. Mechanics (for the staff module)

Until a staff module exists rides repair and inspect themselves after a
delay. **Set `R.autoService = false`** to take over (default: on while
`G.staff` is undefined).

```js
R.jobs() -> [{ ride, job: 'repair' | 'inspect', x, y, z, mech, since, urgent }]   // (x, y, z): path tile at the exit hut;
                                  // urgent: tick the player asked for it by hand (0: the ride's own routine). An
                                  // urgent job is for the nearest mechanic whatever his patrol zone
R.claim(ride, staffId | 0)        // sets jobs()[i].mech
R.startRepair(ride, staffId) -> ticks   // mechanic arrived; the ride calls R.fix itself after that time
R.fix(ride)                       // finish now
R.inspect(ride)                   // resets the inspection clock (spend R.INSPECT_TICKS at the ride)
R.needsInspection(ride)   R.breakDown(ride, kind?)   R.BREAKDOWNS   // safety, restraint (riders held), drive, control;
                                                                    // the tracked kind adds brakes
R.servicePoint(ride) -> {x, y, z}   // where the mechanic stands: in front of the exit hut
```

Reliability `ride.rel` (percent) = type value, minus 0.45 points per month of
wear (22 at most), minus 9 points per month since the last inspection (40 at
most); the chance of a breakdown per second of operation is
`(100 - rel) / 15000`. Interval option `op.inspect` in days
(`R.INSPECT_VALUES`).

**What the player can do** (the maintenance tab):

```js
R.inspectNow({id})     // an inspection now, whatever the interval: an urgent 'inspect' job (ride.inspNow).
                       // Fails with the reason: ride.err.broken / refurbishing / inspAsked, ride.wait.noMechanic / noDuty / noExitPath
R.callMechanic({id})   // a broken ride nobody has taken: the repair becomes urgent (ride.broken.call).
                       // ride.err.notBroken / fixing / mechComing / called, ride.wait.noMechanic / noDuty / noExitPath
R.waitsFor(ride) -> {key, params} | null    // what a ride out of order, or about to be seen to, waits for:
                       // 'ride.wait.refurb {n days} / fixing {n s} / coming {name} / auto / noExitPath / noMechanic /
                       //  noDuty / noZone / busy / inspAsked / inspComing {name}'
```

Both actions call `G.staff.callMechanic(rideId, 'repair' | 'inspect')` when
the staff module has it. The reasons come from what the staff module shows of
its crew (`G.staff.list()`, each mechanic's `duty` bits against
`G.staff.DEFS.mechanic.duties`, `G.staff.hasZone` / `inZone` at the exit);
with `R.autoService` on, the ride sees to itself as before.

**Wear and refurbishment.** `R.wear(ride)` is the months since the ride was
built or last refurbished; three things go by it:

| | New | With wear | Floor / ceiling |
| --- | --- | --- | --- |
| excitement (`ride.mods.age`) | 1.06 (a novelty for four months) | -0.5 % a month from month 4 | 0.78 at 48 months |
| reliability | the type's | -0.45 points a month | -22 points at 49 months |
| running cost (`R.upkeepFactor`) | the type's for six months | +1.5 % a month | +60 % at 46 months |

Only months run in this park count for the running cost: a ride that came with
a scenario already old is as stale and as unreliable as its age says, and its
upkeep climbs from the type's. Stalls do not age.

```js
R.refurbish({id})          // costs R.refurbishCost(ride): 10 % of the building cost + 1.25 % per month of wear,
                           // 40 % at most (reached at 24 months); booked as running costs. Not before
                           // R.REFURB_MIN (3) months of wear (ride.err.refurbNew), not while broken.
                           // The ride closes for R.REFURB_TICKS (8 days), status 'refurb' in R.statusInfo, and
                           // comes back with no wear (age factor 1.0: sound, not a novelty), inspected; one
                           // that was open reopens by itself. News 'ride.news.refurbished'.
R.upkeepFactor(ride)  R.runCostOf(ride) (per ride hour)  R.runCostPerMonth(ride | null, type?)  R.refurbishCost(ride)
```

In play: the park the scripted player has built by month 21 of the first
scenario, run on to month 72 with tickets kept at 0.8 of the fair price
(`.tmp/rides-finish/age.mjs`), once never refurbished and once with every
ride refurbished at 30 months of wear (24 refurbishments, $6,291):

| | Never | At 30 months |
| --- | --- | --- |
| profit of all rides, months 22 to 72 (refurbishments paid) | $3,963 | $13,035 |
| cash at the end | $38,375 | $45,035 |
| guests at months 60, 66, 72 | 251, 272, 217 | 254, 336, 259 |
| carousel ($420 new): profit of the period | -$721 | $7 after $336 of refurbishing |
| swinging ship ($790) | $4,781 | $6,282 after $632 |
| pocket coaster ($1,555) | -$684 | $187 after $1,244 |
| the ship at month 72: excitement, reliability, running cost | 3.43, 61 %, $52 a month | 4.17, 79 %, $35 |

So a refurbishment pays for itself two to three times over in the two and a
half years it lasts, for a cheap ride as for a dear one, and a park that
never does it still earns, with fewer guests each year. The scripted plays
do not refurbish; the first scenario's play with the ride files of before
`d0a35b6` (no wear on upkeep and reliability, rides leaving with any load)
and with those after it: won both times, profit $15,591 and $14,132, ride
customers 4,702 and 4,642.

## 5. Shops (`G.shops`)

```js
S.item(id)  S.items()  S.defineItem(def)
// item: { id, nameKey, kind: 'food' | 'drink' | 'souvenir' | 'info' | 'service', stockCost, defaultPrice,
//         effects: { hunger, thirst, bathroom, nausea, happiness, energy, cash },
//         litter: 'wrapper' | 'box' | 'cup' | 'stick' | null, time (ticks to consume), carry: tag | undefined }
S.list()  S.isShop(ride)  S.itemsOf(shop) -> [itemId]  S.front(shop) -> {x, y, z, connected}
S.selling(itemIdOrKind) -> open shops   S.canSell(shop, itemId)
S.priceOf(shop, itemId)   S.itemValue(itemId) -> cents a guest finds fair now (weather only adds: never below the default price; services use the item's `value`)
S.sell(shop, itemId, buyerId, price?) -> { ok, err, price, item, effects, litter, carry, time }   // price: voucher override
S.soldOf(shop, itemId)          // units so far
S.soldPerMonth(shop, itemId)    // units of the rolling month (as R.stats counts customers)
S.marginOf(shop, itemId)        // the price less the stock cost, cents
S.earnsPerMonth(shop, itemId)   // soldPerMonth x marginOf: what the item earns; the stall's running cost is not in it
```

`S.sell` books the income (`shops`) and the stock cost (`stock`); the caller
takes `price` from the guest and applies `effects`. **Effects are deltas on
0..100 scales** where hunger, thirst, bathroom and nausea are needs (100 =
desperate) and happiness is 0..100 (higher is better); `cash` is cents handed
to the guest (cash machine); `energy` is optional. `carry` names something
the guest keeps (`'balloon' | 'plush' | 'hat' | 'map' | 'umbrella'`).
Facilities: `restroom` (item `restroom`), `firstAid` (`firstaid`),
`cashMachine` (`cash`), `infoKiosk` (`map`, `umbrella`).

Nav targets (kept up to date): `'shop:<id>'` (`R.navId(shop)`),
`'item:<itemId>'` and `'sells:<kind>'` = the front tiles of all open,
connected shops selling it, e.g. `G.nav.next('sells:drink', x, y, z)`. The
guest stands on `S.front(shop)` and calls `S.sell`.

## 6. Adding a ride kind (tracked rides)

Nothing in these files needs editing. Register types with `kind: 'tracked'`
(`R.defineType`), then:

```js
R.registerKind('tracked', {
  attraction: true,                     // huts, queue, riders, ratings, reliability, stats, windows
  create(ride, type, fields),           // add your fields (ride.op.* options, track data); JSON only
  destroy(ride),                        // remove YOUR map elements (huts are removed for you)
  tick(ride, tick), slow(ride, tick),   // every tick / every 30 ticks
  onBucket(ride, index),                // optional: a new statistics bucket of the rolling month began (section 1)
  navPoint(ride) -> {x, y, z} | null,   // kinds that are no attraction: where a customer stands (null: unreachable)
  capacity(ride, type), cycleTicks(ride, type),
  baseRatings(ride, type) -> {excitement, intensity, nausea},   // scenery, age and weather are applied on top
  canOpen(ride, status) -> errKey | null, onStatus(ride, old, status),
  onBreakdown(ride, bk), onFixed(ride, bk), breakdownKinds(ride, type) -> [kind ids],
  hutSpots(ride, role) -> [{x, y, dir, z}],                     // e.g. beside the station platforms
  options(ride, type) -> {key: {min, max, step} | {values}},   // strings 'ride.op.<key>' (+ '.<value>')
  checkOption(ride, key, value) -> errKey | null,               // may this option change right now? (not asked for an unchanged value)
  onOption(ride, key, value, old),                              // after R.setOption changed ride.op[key]: re-plan, reset vehicles
  // footprint kinds (placed: true, elType): checkBuild(type, args, rect, z, opts) -> failed result | null, onBuilt(ride, type, args, opts)
});
var ride = R.create(typeId, { x, y, w, h, dir, z, cost, colors });   // instance without elements
R.destroy(ride, reason);                                              // or the rides.demolish action
```

Helpers for your state machine: `R.boardNext(ride) -> guestId | 0` (takes the
head of the queue, charges, books), `R.release(ride, guestId, reason)`,
`R.releaseAll(ride, reason)`, `R.kickQueue(ride, reason)`, `R.bookSale`,
`R.bookCost`, `R.computeRatings(ride)`, `R.touch(ride)`. A fare handed back
(a rider let off without his ride: reasons `closed`, `breakdown`,
`demolished`) is booked by the guests module as a negative sale,
`R.bookSale(ride, -fare, -1)`, so income and customer counts of the hour can
dip. Release riders who have had their ride with `done`: they keep nothing
back. Give your map
elements the ride's `id` so `R.at(x, y)` finds the ride; `x, y, w, h` of the
instance should bound the station (camera, scenery radius, default hut ring).
The flat kind in `42-flatrides.js` is a complete example (about 100 lines).

UI side:

```js
R.ui.registerKind('tracked', {
  startBuild(type),          // called from the New ride window instead of the placement tool
  tabs(rideId) -> [tab],     // optional; default R.ui.attractionTabs(rideId) (overview, operation, maintenance,
                             // colours, ratings, income): concat your own tabs
  drawStatic(pen, o),        // optional thumbnail for the New ride window
  follow(ride) -> {x, y, z} | null,   // optional: what the picture in the ride window looks at, every frame
});
R.ui.open(rideId, tab?)   R.ui.openNew(category?)   R.ui.placeHuts(rideId, role, chain?)
R.ui.openList(tab?, filter?)        // 'rides' | 'shops'; filter: 'all', 'problems', a category / an item kind
R.ui.listTab(id, def)               // another tab of the list window, section 8
R.ui.addTab({ id, icon, title, order, when(ride, type), build(ride, body, win) })
                                    // a tab in the window of every ride `when` accepts (default all), any kind;
                                    // the kind's own tabs stand at order 10, 20, 30 ..., an added tab goes in by
                                    // `order` (default 1000, last); the id of a kind's tab replaces that tab;
                                    // registering an id again replaces it. Windows opened afterwards show it.
R.ui.removeTab(id)   R.ui.tabsFor(rideId) -> [tab]   // the merged list R.ui.open uses
R.ui.aboutRide(rideId) -> { queue, riding, heading, favourite: [guestId], thoughts: [{code, ids}] }
R.gfx.register(typeId, { platform, fence, base(p, o), anim(p, o, a, lod), front(p, o) })   // footprint rides
R.gfx.rider(p, x, y, z, guestId, lod, dir?, kind?, frame?)
R.gfx.shirt(guestId)   R.gfx.head(guestId) -> [skin, hairOrHat]   R.gfx.riderLook(guestId)   R.gfx.riderSprites() -> n
R.gfx.foundation(view, ctx, x, y, fz)
```

**The ride window.** `R.ui.attractionTabs(id)`: overview, operation (the
options of section 3, capacity, ride length in seconds, guests a month at
best), maintenance (reliability, downtime, breakdowns, last inspection, the
interval, what the ride waits for, *Inspect now*, *Call mechanic*, and the
wear group: age, last refurbished, running cost with the share for wear,
*Refurbish* with its price), colours, guests, ratings and statistics, income
(ticket, the price guests find fair, how many of the guests in the park find
the ticket too dear: `R.dearShare`, then income, costs, profit a month).

**The Guests tab** answers why a ride is or is not popular. Four figures (in
the queue, on the ride, on their way here, favourite ride of) and every
thought anybody in the park holds that names the ride, counted and with the
most common first, in the guests' words. A click on a figure or a thought
lists those guests; a click on a guest opens him and moves the view to him.
`R.ui.aboutRide` reads it from the guests' public state (`g.tg` with the
states `GORIDE` / `JOIN`, `g.fav`, `g.th`: each guest keeps his last six
thoughts) at most every 0.4 s; when the guests module offers
`G.guests.aboutRide(id)` (`{heading | going, favourite | fav: [ids or guests],
thoughts: [{code, ids | guests}] | {code: ids}}`) that answer is taken
instead.

**Riders** are figures of the person kit (`34-peeps.ui.js`) from zoom 1 up,
wearing what the guest with that id wears; below that a bar in the shirt's
colour. `R.gfx.rider(p, x, y, z, id, lod, dir, kind, frame)`: (x, y, z) is
where he sits (his hips), `dir` the map direction he faces in footprint space
(omitted: towards the camera), `kind` one of `R.gfx.SIT` (default, legs
showing), `BUST` (the seat or car hides him from the hips down), `STAND`,
`WALK` (with `frame` 0 | 1). Inside an `anim` a figure is a cached sprite of
a bounded set (the guest's look reduced to 12 shirts, 4 skins, 6 hair colours
or a cap in 4, adult or child; 4 facings, 5 kinds); a rider outside the column
strip being drawn is skipped. Every type seats its riders in its own seats
and sorts them by depth with its own parts (the maze paints its hedges in
turn with its walkers); `tools/ui-rides.mjs` checks the looks and the bounded
set, and all 14 types were looked at running full in four rotations at zoom
0.5, 1 and 2.

How a footprint ride is drawn: three layers, `base` (cached sprite), `anim`
(the moving parts and the riders, drawn every frame) and `front` (cached
sprite: the near fence, frames, canopies). ALL three are shown through the
footprint's column strips (ARCHITECTURE.md 8.6): every part of the footprint
draws its own strip of each layer in its own turn of the painter order, so a
hut, a tree or a guest standing in front of any part of the ride covers it
and nothing behind the ride is drawn over it. The static layers go through
`view.drawFootprint`; for the moving parts the ride's `anim` runs once per
strip-owning part (`w + h - 1` of them), clipped to that strip. That costs
about 1 ms a frame with all 14 flat rides on screen at zoom 1 (1400 x 900:
5.4 -> 6.4 ms in the stress park of `tools/perf-park.mjs`); drawing the
moving parts once into a canvas and blitting strips of it was measured too
and costs two to three times as much (the note above `stripOf` in
`40-rides.ui.js` has the numbers). Rules for an `anim`:

* it is called several times per frame with the same arguments and must
  draw the same picture each time: a function of `a.run`, `a.T` (ticks into
  the run), `a.u` (0..1), `a.n` / `a.ids` (riders), `a.cycles`, `a.wild`
  (-1 mild, 0, 1 wild), `a.back` and `a.ct` (ticks of one cycle), all of the
  run under way, `a.t` (sim time) and `o` (colours, direction, `o.rot`) only;
* keep it cheap (it is multiplied by the footprint): no gradients, no
  shadows, few paths; honour `lod`;
* moving parts should stay within about half a tile of the footprint: what
  swings out further passes through whatever stands next to the ride (the
  pendulum swings across the footprint's diagonal for that reason).

Types appear in the New ride window under their `category` as soon as
`G.content.available('ride', id)` says so. Register your own element drawers
and `G.pick.register(type, { click: t => R.ui.open(t.el.id) })`; the hut
drawer and click handler are shared.

## 7. Notes for other modules

* Economy: `R.totalValue()`, `R.valueOf(ride)`, `R.def(ride)`, `ride.status`,
  `ride.broken`, `ride.ratings.excitement`, `type.capacity`, `type.items`
  match what `24-parkmgmt.js` reads. Ticket income is category `rides`,
  running costs `running` (daily, only while not closed), building
  `construction`.
* Weather: `G.weather.get().rain` (0..1) lowers the excitement of open-air
  rides and raises item values (`weather: 'rain' | 'hot' | 'cold'` on items).
* Scenery: `G.scenery.scoreAt(cx, cy, r)`; half of the bonus at a score of
  `R.SCENERY_HALF` (120).
* Paths: huts and shop fronts connect to a path whose edge height equals the
  ride base (`G.paths.exitZ`); a link provider makes the path draw the link.
* Toolbar: `rides.new` (build, 40, key N) and `rides.list` (manage, 5, key O; L is the land tool).
* Prices: `R.fairPrice(ride)` is `R.fineValue` rounded to 10 cents, the same in
  sunshine and rain. A new ride starts at `R.defaultPrice(ride)`, 85 % of it
  (`R.DEFAULT_PRICE`); a tracked ride gets it when its first test run rates
  it. `R.dearShare(ride, price?)` is the share of the guests in the park who
  would turn the ride down at that price (the guests' own rule: a guest pays
  up to fineValue x his tolerance of 75 to 135 % x (0.8 + happiness / 250));
  -1 with nobody in the park; `G.guests.dearShare` is used when it exists.
  Measured in the played park of 362 guests, 15 rides: 6 to 15 % at the
  default price (10 % on average), 30 to 34 % at the fair price; the test
  asks for 4 to 17 % with a crowd of 300.
* Tracked rides (`docs/api-track.md`): a crash leaves a wreck in
  `ride.tk.wreck` for 180 ticks, during which the ride cannot reopen
  (`track.err.wreck`); the flume soaks its riders (thought `splashed`,
  `ride.tk.wet`); track may lie below the surface (section 8 there), where
  `M.findElement(x, y, 'track')` finds an element that the surface of the
  tile knows nothing about: check `el.top <= M.minZ(x, y)` before treating
  a tile as "has a ride on it".
* The picture in a ride window (`R.ui.viewportFor`) takes the largest zoom
  at which the footprint and the type's `height` fit 312 x 160 px (a fifth
  may overflow) and aims at half the height.

## 8. The list window and its table (`src/81-table.ui.js`)

The list window (`R.ui.openList`, key O) is the park's management screen: a
table of the rides and a table of the stalls, every column sortable, prices
set in the row, a totals row, a filter, and a corner to drag it as large as
the page (the size is kept in the preference `rideListSize`). A click on a
row opens the ride's window and moves the view to it.

| Tab | Columns | Totals | Filter |
| --- | --- | --- | --- |
| Rides | name with a status dot; status and its reason (`R.statusInfo`); excitement, intensity, nausea; guests a month; queue length; wait (seconds); ticket with - and +; profit a month; reliability; satisfaction; age | rides, open, guests, queue, profit, mean reliability and satisfaction | all, needing attention (`level` > 0), a category |
| Shops | one row per item sold: name, status, item, price with - and +, what guests find fair, sold a month, what the item earns a month (`S.earnsPerMonth`), and in the stall's first row the stall's profit a month | lines, open, sold, earned, profit | all, needing attention, an item kind |

Tooltips carry the rest: the fair price and the share of guests who find the
ticket dear on the ticket, income and costs on the profit, the running cost
with its wear on the age. Sixty rides: 14 rows exist in the page, a refresh
takes 0.1 ms (`tools/ui-rides.mjs`).

A module adds a tab with `R.ui.listTab(id, { label, icon, attraction (which
half "Open all" and "Close all" act on), filters: [ids], filterLabel(id) ->
i18n key, rows(filter) -> [row], columns() -> columns })`; a row needs `{id,
rid (the ride's id), r (the ride), info (R.statusInfo), name}`.
`R.ui.listParts` has the shared pieces: `nameColumn(labelKey, totalKey)`,
`statusColumn()`, `priceCell(get(row), set(row, v) -> result, max,
disabled?)`, `money`, `sum(rows, pick)`, `levelColor`.

**`G.ui.table(o)`** (also `G.w.table`) is the widget, free of anything about
rides:

```js
var table = G.ui.table({
  columns: [{
    id, label, tip,                 // i18n keys or functions returning text
    width (px) | flex (share of the spare width) with min (px),
    align: 'left' | 'right' | 'center',
    value(row) -> number | string,  // what the column sorts by; omit: not sortable. Numbers sort before texts
    text(row) -> string,            // what the cell shows (default: the value)
    color(row) -> css colour | '',  tipOf(row) -> tooltip of the cell,
    make(cell),                     // a widget cell, built once: G.w.price, G.w.button ... made here are kept
                                    // live by the table; their getters read cell._row, the row now shown in it
    update(cell, row),              // called for every shown cell on every refresh
    desc: true,                     // the first click sorts from high to low
    total(rows) -> string,          // text in the totals row
  }],
  rows() -> [row],                  // called on every refresh; return a NEW array (it is sorted in place)
  key(row) -> id,                   // stable per row: keeps the frozen order and rowAt across refreshes
  sort: { col, dir: 1 | -1 }, onSort(col, dir),
  rowH (26), height (px; without it the table fills its flex-column container), minHeight,
  onClick(row, ev), selected(row) -> bool, totals: true, empty: i18n key,
});
table.refresh()   table.rows() -> the rows as shown   table.sort() -> {col, dir}
table.sortBy(col, dir?)   table.rowAt(key) -> row element | null (scrolls it into view)
G.ui.table.dot(colour) -> a status dot for a cell
```

It is virtualised (only the rows in view exist in the page), refreshes with
every other widget through `G.ui.bind` (about four times a second), and
**keeps its row order still while the pointer is on it**: a row must not
slide away under a finger on its price button, so new values go into the rows
where they are until the pointer leaves or a heading is clicked. Ties are
broken by the key, so rows of one stall stay together. A click on a button,
select or input inside a cell does not count as a click on the row. The head
and the totals line up with the rows beside a scroll bar; a table narrower
than its columns scrolls sideways. The arrow of the sorted column is part of
the heading's text. Styles come with the file (`.wtb-*`).

**`G.ui.resizable(win, { w, h, minW, minH, maxW, maxH, onResize(w, h) })`**,
called from a window's `build`, gives the window a grip in its bottom right
corner and makes its body fill it, so a table inside grows and shrinks with
the window. The size is kept on the window across rebuilds, held inside the
page, and follows when the page shrinks; `onResize` is for remembering it.
Returns the size applied.



The status column says `wrap: true`: a status with its reason ("Open ·
Mechanic 1 is coming to inspect it.") takes two lines of 11 px type inside
the 26 px row instead of ending in an ellipsis. The thoughts of a ride's
Guests tab are `G.w.list` rows of 30 px with `wrap: true` for the same
reason. Both are measured by `tools/ui-late.mjs` (en 1400 x 900, zh
1280 x 720).

## 9. Upgrades, the height limit, the picture of a tall ride

```js
R.UPGRADES                       // { drive, lights, gates }: {id, base, share, ...}
R.upgradeFits(ride, id)          // can a ride of this kind have it?
R.upgradeCost(ride, id)          // cents: base + share of the type's building cost
R.hasUpgrade(ride, id)
R.upgrade({ id, upgrade })       // action (category construction); errors ride.err.noUpgrade, ride.err.upgraded
R.heightLimit(type)              // the scenario's height limit in zu when it forbids this type, else 0
```

An upgrade is bought once for one ride and stays (`ride.up = { id: 1 }`;
the field is absent on a ride without any, and in saves made before it).
Its price is added to `ride.cost`, so the ride's worth and its refund
follow. The ride keeps running.

| id | For | Price | What the sim does with it |
| --- | --- | --- | --- |
| `drive` | rides that can break down (`type.reliability`) | $600 + 50 % | `ride.rel` +8 (99 at most) and half the loss to wear (`updateReliability`), so fewer breakdowns |
| `lights` | rides with ratings | $500 + 40 % | excitement times 1.06 (`computeRatings`, before the weather) |
| `gates` | kinds whose controller says `gates: true` (flat rides) | $400 + 30 % | boarding and unloading in half the time (`42-flatrides.js`): 6 % more rides a month for a carousel, more for a ride of many seats and a short run |

They are a tab of the ride window ("Upgrades", a star): one group an
upgrade with what it does and a button "Buy · $810" that reads "Fitted"
afterwards. A second set of seats was considered and left out: the
animations seat riders by index, and riders beyond the seats would not be
drawn. Tests: `test/upgrades.test.mjs`, `tools/ui-late.mjs`.

`R.heightLimit(type)` is what `rides.build` refuses with
`scn.err.maxHeight`, and what the catalogue ("New ride") reads: a card of
a ride the limit forbids is greyed and says "Too tall here" in place of
its price, and the detail panel says how tall the ride is and what the
limit is. Tracked rides are judged piece by piece as they are laid and are
not marked.

The picture in a ride window (`viewportFor`) is 312 x 160 px at the
largest zoom at which the ride fits. A narrow, tall ride gets a taller
picture before it gets a smaller one: when it would fit at twice the zoom
in a view of up to 232 px, the view grows to the ride's height at that
zoom. The drop tower (48 units) and the lookout tower (44) are whole at
half size in 214 and 198 px; they were shown at a quarter in 160 px.

## 10. Platforms: a line with huts at every station (stage 6)

A railway or monorail may have several stations (`T.maxStations`), and each
takes an entrance and an exit. The first entrance and the first exit are
the ride's own (`ride.entrance`, `ride.exit`, `ride.queue`), as on every
ride and in every save made before; the huts of a further station live in
`ride.halts`: `[{id, entrance, exit, queue, queueT, qv}]` (absent while
there are none). A **platform** is the ride itself or one of its halts.

```js
R.platforms(ride)        // [ride, ...halts]
R.platform(ride, id)     // the platform of that id (0 or the ride's id: the ride); null when it is gone
R.rideOf(platform)       // the ride a platform belongs to
R.stationOf(ride, hut)   // the station (of the kind: `stationOf` of its controller) a hut or hut spot stands at
R.destFor(ride, guestId, platform)   // where a rider who boards there gets off: handler.destOf, else the farthest exit
R.queueLength(ride)      // all queues of the ride
```

The queue functions take a platform wherever they took a ride: `canJoin`,
`join`, `leaveQueue`, `queueIndex`, `queueSlot`, `queueTiles`, `hasQueue`,
`entryPoint`, `navPoint`, `exitPoint`, `queueCapacity`, `kickQueue`,
`boardNext`; `R.release(ride, guestId, reason, platform)` lets a rider out
at that platform's exit (`info.at` in `onExit` is its id). The nav target
of a halt is `'ride:' + halt.id`. `kickQueue(ride, reason)` without `keep`
empties the queues of the halts too (closing, demolishing).

Actions: `R.placeHut({id, role, x, y, dir})` decides by the spot's station
whose hut it is: at a station that has a hut of that role it moves it;
while the ride has none of that role it is the ride's own; otherwise it is
one more (result `added: true`, in a halt). `R.removeHut({id, role, x, y})`
removes the hut in that tile (without `x`, `y`: the ride's own). A halt's
hut goes while the line runs; when the ride's own hut goes and a halt has
one of that role, that one becomes the ride's own; only without any
entrance or exit does the ride close. Track edits drop huts that lost
their platform (`46-track.js`, `changed`). Designs keep the further huts in
`design.more: [[0 entrance | 1 exit, station piece, side], ...]`.

The guest handler has one more optional member, `destOf(guestId, ride,
platform) -> platform id | 0`, and `onBoard` is called as before (the fare
is booked once, on boarding). Trains (`47-trains.js`): `roles(ride, rt)`
gives the platform that boards and the one that lets off at each station
hold; a train keeps `tr.d` (the hold index of each rider's exit) beside
`tr.n`; a rider without one (an old save) gets off at the next exit. An
empty train of a line with several entrances waits `LINE_DWELL` ticks
where nobody stands and goes on. `test/transit.test.mjs`.

## 11. Fusion wave 2A additions

**Named flat-ride modes (G-FLAT).** A flat type may carry
`modeTable: {<modeId>: {ratings: {e, i, n} (absolute, B units) | mul: {e, i,
n} (multipliers), cycleTicks?, label: 'ride.op.mode.<modeId>', wild?}}` and
`modeDefault` (else the first key). Each entry becomes the same `{t, e, i, n}` multipliers as B's
`MODES`, so `baseRatings`, `cycleTicks` and `ride.rp.m` work unchanged; a type
without a table behaves as before. `G.flatRides.modeIds(type)` lists the ids
(B's `MODE_IDS` for a type with `modes`, null for none) and
`G.flatRides.defaultMode(type)` the default. Mode ids are global: `beginner`,
`intense`, `berserk` (topSpin), `filmCritters`, `filmStorm`, `filmOrbit`
(cinema3d), `launchUp`, `launchDown` (launchTower). The animation state
(`GF.animState`) names the run's mode in `a.mode`; an entry's optional `wild`
sets `a.wild`.

**Ten more flat rides** (`src/43-flatrides-more.js`): `crookedHouse`,
`spaceRings`, `circus` (gentle), `twist`, `scrambler`, `inverterShip`,
`cinema3d`, `enterprise`, `topSpin`, `launchTower` (thrill), research tiers
3-4; ratings by the ratio rule, footprints, heights and art in
`docs/fusion-catalogue.md`. **Three stalls** (`hotDogCart`, `pizzaOven`,
`teeShirtStall`) selling the new items `hotdog`, `pizza`, `tshirt`
(`carry: 'tshirt'`).

**Breakdown kinds (G-RIDECORE).** `R.BREAKDOWNS` holds the eleven kinds of
contract 3.0 (`safety`, `restraint`, `drive`, `control`, `brakes`,
`restraintOpen`, `doorsShut`, `doorsOpen`, `vehicle`, `lift`, `pump`), each
`{id, fix, hold, react}`. A type lists its kinds in `type.breakdowns` (a kind
listed twice is twice as likely).

```
R.breakdownKinds(ride)    // the kinds it can suffer now (tracked: lift only with a chain, pump only on water, brakes only at risk)
R.pickBreakdown(ride)     // one of them, from G.rng
R.reactionOf(kind)        // 'stop' | 'brakes' | 'unload' | 'lift' | 'pump' | 'vehicle'
R.brakeRisk(ride)         // brakes can fail: reliability under R.BRAKE_REL (50 %) or inspection 3 intervals overdue
R.inspectionOverdue(ride)
R.exposureOf(ride)        // rain exposure 0..1: type.exposure x (1 - G.track.shelteredShare(ride)); ratings and guests use it
R.duplicated(ride)        // another open ride of the type (fusion flag dupPrice, off): fairPrice x R.DUPLICATE (0.75)
R.fairPrice(ride, alone)  // alone: leave the duplicate out (the park rating's price part judges as guests do)
```

Event `rideBreakdown {ride, kind}`. `R.statusInfo(ride).warn` is a
`{key, params}` maintenance warning that does not stop the ride (brake risk),
shown in red. Guests read `ride.broken.kind` / `ride.broken.hold` (stuck on
the ride, doors).

## 12. Fusion wave 3A additions (P-RIDE-UI)

```js
R.ui.extendTab(tabId, fn)   // fn(ride, body, win) runs after the tab tabId is built (a kind's or an added one)
R.ui.preview(typeId, w, h)  // a running preview canvas (about 15 fps on the page clock, also when paused)
R.ui.paintType(cv, typeId, w, h, {ground, t})   // one still of a type, as the world draws it
R.ui.previewGround(p, o)    // the grass under a preview; a skin may replace it
R.ui.ratingRow(id, key, colour)   // a rating bar row, as the ride window shows it
```

The New ride window's detail panel shows `R.ui.preview` of the hovered
type; card thumbnails come from `paintType`. A flat ride with a `modeTable`
shows the ratings of the chosen mode under the mode dropdown, and a broken
ride's maintenance tab says what its breakdown kind does. The Races tab of
a go-kart track lists every kart by place (`src/47-kartsboard.ui.js`,
through `extendTab`).
