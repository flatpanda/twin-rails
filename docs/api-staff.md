# Staff: API

Files: `src/55-staff.js` (sim, `G.staff`), `src/55-staff.ui.js` (sprites, windows, tools, `G.staff.ui`).
Test: `test/staff.test.mjs`. `S` = `G.staff`. Loading the module sets `G.rides.autoService = false`:
rides wait for a mechanic (a park without staff that wants the old behaviour sets it back to `true`).

## 1. State

```js
G.state.staff = {
  list: [member],
  nums: { type: n },                       // counters of the default names
  uniform: { handyman, mechanic, security },   // colour 0 (the type's own) .. 8
  costume,                                 // costume of new entertainers, 0..8 (0 bear, 1 clown, 2 rabbit, 3 panda, 4 tiger, 5 knight, 6 robot, 7 dino, 8 astronaut)
  acc, tot: { wages, hired, fired },       // wage fraction carried over, lifetime totals (cents, heads)
  warned: { rideId: breakdownTick },       // "no mechanic" news already posted
}
```

A member is plain data: the walker fields of `G.walk` plus

| Field | Meaning |
| --- | --- |
| `id`, `type`, `num`, `name?` | `G.newId()`, `'handyman' \| 'mechanic' \| 'security' \| 'entertainer'`, number of the default name, player's name |
| `look`, `v`, `cos` | `G.peepLook` code, variant (skin, hair), entertainer costume |
| `s`, `w`, `sc`, `zt`, `ls` | state (`S.ST`: `WALK WORK OFF BACK HELD`), busy until tick, next scan tick, next walk-back-to-zone tick, failed scans |
| `job` | `null \| { k, x, y, z, d?, gi?, ride?, on? }`; `k`: `go sweep bin fix water` (handyman), `repair inspect` (mechanic), `show` (entertainer) |
| `duty` | bit mask over `S.DEFS[type].duties` (`sweep bins water fix` / `repair inspect`) |
| `zone?` | sorted patrol block ids; a block is `S.ZB` x `S.ZB` (4 x 4) tiles, id `floor(y / 4) * ceil(W / 4) + floor(x / 4)`; absent = whole park |
| `t0`, `st` | tick hired, `{ swept, bins, fixed, watered, repairs, inspections, deterred, shows, cheered, paid }` |

`OFF` / `BACK`: stepping off the tile centre to a flower bed or exit hut and back. `HELD`: in the player's hand (hidden).
Looks: custom uniform colour `c` (1..8) is stored as `shirt = 8 + (c - 1)` in the look; `G.peepGfx` draws
`PG.UNIFORM[shirt & 7]` when shirt bit 3 is set (added to `34-peeps.ui.js`).

## 2. `G.staff`

```js
S.TYPES  S.DEFS[type] -> { code, wage (cents per month), speed, duties: [ids] }  S.ST  S.ZB  S.MAX (400)
S.list()  S.get(id)  S.count(type?)  S.wage(type)  S.monthlyWages()
S.stats() -> { count, byType: { type: n }, wages (per month), paid (lifetime) }
S.nameOf(m) -> string | {key, params}     S.activity(m) -> {key, params}       // show both with G.tv
S.pose(m) -> G.peepLook.POSE of a standing member      S.position(m)   S.isHidden(m)
S.guardNear(x, y, r = 12) -> bool         // a guard within r tiles (the guests' vandalism check); counts st.deterred
S.blockAt(x, y) -> block id   S.blockRect(id) -> {x0, y0, x1, y1}   S.hasZone(m)   S.inZone(m, x, y)
S.uniform(type) -> 0..8                   S.lookFor(type) -> the look a member hired now would have
G.debug.staff(n, type?)                   // hire n at the gate (default: one of each type in turn)
```

Actions (`G.defineAction`; all cost 0, wages are the price; `{test, free}` as usual):

```js
S.hire({ type, x?, y?, z?, costume? }) -> { id }   // no tile: first path tile inside the gate (no gate: any park path)
S.fire({ id })   S.rename({ id, name })            // empty name = default
S.setDuty({ id, duty, on })
S.setUniform({ type, color: 0..8 })                // repaints the whole type; not for entertainers
S.setCostume({ id?, costume: 0..8 })               // without id: costume of new hires
S.setZone({ id, blocks: [ids], on })  S.setZone({ id, rect: [x0, y0, x1, y1], on })  S.setZone({ id, clear: true })
S.pickUp({ id })   S.drop({ id, x, y, z? })        // drop without x: back where he was; needs a path on owned land
```

Errors: `staff.err.type / max / noPath / needPath / gone / busy / notHeld / duty`. News focus `{kind: 'staff', id}`.
News `staff.news.noMechanic {name}` (kind `bad`, focus the ride): once per breakdown when no mechanic with the
repair duty, a zone containing the exit tile and a route exists. Scenario setup: `S.hire({type}, {free: true})`
after the entrance and paths exist; `S.setZone` for fixed beats.

Wages (cents per month): handyman 4500, mechanic 7000, guard 5500, entertainer 4000 (stage 6 made them 4500, 7000, 5500, 5000 from 5000, 8000, 6000, 5500; the last pass set the entertainer to 4000, see below: a park of three rides takes about $4.50 a month from each guest in it, a bigger one $6 to $7; one handyman keeps about 100 guests' litter in hand). Booked every day as
1/30 of the crew's monthly total under `G.finance.CAT.WAGES`. Economy names no rating inputs for staff; none are provided.

## 3. Behaviour

Every member: one `G.walk.step` per tick; decisions only at tile centres. Off the paths (tile removed): walk to
the nearest footpath within 8 tiles, else appear at the gate / any park path, else wait and retry.
Patrol = random step that stays on owned land, out of queue lines and inside the zone; a member outside his
zone walks to it (`G.nav.nearest`, 64 steps).

* **Handyman.** Work on his own tile first (sweep 14 ticks, bin 26, furniture 60, watering 36). Otherwise
  `G.nav.nearest` over the paths for the nearest tile with work he does, inside his zone and not claimed by
  another handyman (radius 14 steps, every second idle scan 40; idle scans every 45 to 75 ticks; while
  walking he looks again at every tile, so a nearer job wins). Bins from 70 % full. Gardens: a flat path tile
  next to a bed at the same height; he steps off the path to it. Claims are a derived cache (rebuilt on load).
* **Mechanic.** Every 20 ticks `R.jobs()` is dealt out, breakdowns first: the free mechanic with the shortest
  path distance (`G.nav.dist` to a nav target `staff.svc:<rideId>` at `R.servicePoint`) takes the job with
  `R.claim`; an inspection walk yields to a breakdown. He walks to the tile at the exit hut, steps up to it,
  calls `R.startRepair` and waits until the ride has fixed itself, or spends `R.INSPECT_TICKS` and calls `R.inspect`.
* **Guard.** Walks to the nearest tile with guests unhappy enough to smash things (`G.guests.troubleAt`,
  from the guests' census) and stays near them, six tiles from the next guard; with nobody like that in
  reach he patrols. `guardNear` (asked by a guest about to smash a bench, bin, lamp or sign, within twelve
  tiles) stops the guest, who then keeps his hands off for 2000 ticks. Without handymen and guards a park
  of 21 items has 12 smashed in six months; with two guards one (`test/guests-life.test.mjs`).
* **Entertainer.** Walks to the end of the longest queue line that has no entertainer yet and stays 1500
  ticks, one show after another: `G.guests.cheer(x, y, 3, amount, rideId)` reaches the guests around him
  and the whole line (each guest in it forgets 160 ticks of his wait), and does the most for the glum.
  With no queue worth it: where 3 or more guests stand on the 3 x 3 tiles around him. Two entertainers
  lift the mean happiness of a park of 250 guests by five points. What they earn (the 54-ride park of
  the release verification, 580 guests, 62 of them in queues, a year, sixteen seeds; four seeds are
  not enough, the cash of one seed differs from the next by $2,000 and more): two entertainers lift
  happiness from 0.736 to 0.767 and the rating by 15, and the park takes $920 more (admission +$620,
  stalls +$310, ride tickets the same); four take $2,690 more. At $50 a month two cost $1,200 and
  left the park $160 poorer, at $40 they cost $960. The page of each staff type says in a sentence
  what the job is (`staff.does.<type>`).
* Guards and entertainers go by the crowd grids of the guests' census (`G.guests.crowdAt / troubleAt`),
  which are part of the saved state.

* **What vandals cost** (stage 6). A smashed bench, bin, lamp, signpost or board stays smashed until a
  handyman with the `fix` duty reaches it; he puts a new one in its place, and the park pays its price
  (`REPAIR_SHARE` 1 of the item's cost, booked under running costs; `S.repairCost(item)`,
  `S.totals() -> { mended, repairs (cents), wages }`). When four or more pieces were replaced in a month
  the player is told what it cost, at most every four months (`staff.news.vandals`, with a hint at guards
  when the park has none). The guests' side (who smashes, and how many more of them a crowded park has)
  is in `docs/api-guests.md`; a guard stops a guest within 12 tiles (it was 8), and that guest does not
  try again for 2,000 ticks. Measured over four seeds and nine months (`test/guests-6.test.mjs`): in a
  park of 500 guests 135 pieces are smashed without guards ($5,130) and 56 with two ($2,220): they save
  $2,910 against $1,080 of wages, and the park ends $2,070 richer with a rating of 699 against 656. In a
  park of 170 guests 10 pieces are smashed in that time ($420): two guards save a third of their wages.

* **What a park can keep busy** (stage 6). `S.workload(type) -> { have, need, guests, rides }` is the rule of
  thumb the hiring page shows before anybody is hired: one handyman for every 100 guests (one as soon as
  there is a ride), one mechanic for every 5 rides, no guard below 300 guests and then one for every 250, no
  entertainer below 150 guests and then one for every 300 (`S.WORKLOAD`). Nothing enforces it. Each page of
  the staff window says "Enough for this park", "This park could use N" or "More than this park needs: N
  would do" with the figure it goes by. `S.wageShare() -> { wages, takings, share }` sets the crew's wages
  against last month's admission, ticket and shop income; the window says so under the crew's total, in
  stronger words above a half and above the whole.
  The beginner's park this was made for (first scenario, one carousel, two Pebble Run coasters, five
  stalls, left alone for seventeen months, `test/guests-6.test.mjs`): with a handyman and a mechanic it
  earns $57 a month before research from month 4 on (at `4b91747` it lost $46) and has $3,500 of its $4,490
  left; with five staff it loses $117 a month (it lost $241) and has $560 left (it was $1,300 in debt).

## 4. UI

`S.ui.openList(type?)` (window `staff`, a tab per type: head count, wage, hire, uniform colour or default costume,
list; a row opens and locates the member; the switch *Show all patrol zones*), `S.ui.open(id, tab?)` (window `staff:<id>`, tabs `overview stats`:
following viewport, rename, locate, pick up, dismiss, duties, costume, patrol zone), `S.ui.pickUp(id)`,
`S.ui.editZone(id)` (tool `staff.zone`: click or drag adds blocks, starting on a zone block removes; overlay
while active). Toolbar button `staff` (manage, 40, key `H`). Entity kind `'staff'` is clickable; render category `staff`.

**Hiring.** The *Hire* button arms the tool `staff.hire` (`S.ui.hire(type)`): nobody is hired until the player
clicks a footpath of the park, and the new member starts on that tile (`S.hire({type, x, y, z})`). Off the
paths the pointer says `staff.err.needPath`; Escape, a right-click or a second click on the button gives up
without a hire. The staff window stays open; closing it ends the tool.

**All zones at once.** `S.ui.showZones(on)` / `S.ui.zonesShown()`, the switch at the foot of every tab of the
staff window: overlay `staff.zones` draws every patrol zone in a colour of its own for each member who has
one (`S.ui.zoneColor(id)`: ten colours in the order of the members' ids, then round again; `null` without a
zone) and a tile of that colour under the member. The list shows the colour beside the name in place of the
zone mark. The zone tool of a member draws his zone in that colour while the switch is on, so one zone is
painted with the others in view. Closing the staff window switches it off. Browser regression of both:
`tools/ui-guests.mjs`.

## 5. Measured, and limits

* `node test/run.mjs staff` (Apple M4 Max): 200 staff (80 handymen, 40 of each other type) with 3000 guests on
  378 path tiles: staff module 0.023 ms per tick, whole sim 0.18 ms (0.13 before hiring). About 530 bytes of save per member.
* Capacity: a handyman does a job in about 40 to 90 ticks including the walk. The 41-tile guest test park
  (about 55 guests) is 63 % dirty after four months without staff, 0 to 5 % with two handymen, 10 to 20 % with one.
  Four handymen keep a 175-tile grid at 3 % with one litter drop per 60 ticks.
* A walk to a job follows the shortest path and may cross tiles outside the zone when the zone is not connected
  by paths; work is only ever taken inside it.
* Staff do not work on path tiles outside the owned land (the access road). No mowing, no staff needs or
  breaks; guards and entertainers do not react to events. Nine entertainer costumes (0..8), each drawn in the person kit (`G.peepGfx.COSTUMES`).
