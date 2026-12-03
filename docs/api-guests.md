# Guests: API

Files: `src/50-guests.js` (sim, `G.guests`), `src/50-guests.ui.js` (sprites,
windows, `G.guests.ui`). Tests: `test/guests.test.mjs`, `guests-life.test.mjs`
(whole parks over months: far rides, sickness, guards and entertainers, rain;
the parks are in `test/guests-parks.mjs`), `fix-sim.test.mjs`,
`sim-balance.test.mjs`, `playthrough.test.mjs`. `GU` = `G.guests`.

## 1. State

```js
G.state.guests = {
  list: [guest],                       // everybody in the game, arrivals and leavers on the road included
  num,                                 // counter of the default names
  cfg: { cashMin, cashMax, stayMin, stayMax, happiness, intensityMin, intensityMax },
  tot: { spawned, entered, left, refused, spent, vandalism, why: { reason: n },    // lifetime counters; once they
         rides, turned, refunded,      // have happened: rides taken, walks to a ride for nothing, cents of entry refunded,
         sick, gaveUp, deterred },     // times sick on a path, queues given up, smashings a guard stopped
  agg: { n, total, hap, hungry, thirsty, toilet, sick, lost, cash, shabby, by: { activity: n } },   // census, every 32 ticks
  way: { rideId: n },                  // guests walking to each ride (census, and as they set off)
  cr: [number],                        // the crowd grids of the census, one number per occupied tile:
                                       // (tile index x 65536 + guests) x 256 + unhappy guests (GU.crowdAt / troubleAt)
  said: { complaint: day },            // complaints, the dead-end gate and the stranded guest already in the news
}
```

`G.state.park.guests` = guests inside the park (`guest.in`), kept current.

A guest is plain data: the walker fields of `G.walk` plus

| Field | Meaning |
| --- | --- |
| `id`, `num`, `name?` | `G.newId()`, number of the default name, name given by the player |
| `look` | `G.peepLook` code including the held item and a bought hat |
| `s`, `tg`, `it` | state (`GU.ST`), target ride or shop id, item id |
| `w`, `t`, `tk` | busy until tick, tick the state began, next planning tick |
| `in`, `t0`, `stay` | 1 inside the park, tick of entry, planned visit in ticks |
| `cash`, `c0`, `sp` | cents in the pocket, cents brought (+ withdrawn), spent `[entry, rides, food, drink, souvenirs, other]` (`GU.CAT`); `cash == c0 - sum(sp)` |
| `hap`, `en` | happiness, energy 0..100 (higher is better) |
| `hun`, `thi`, `bat`, `nau` | hunger, thirst, bathroom, nausea 0..100 (100 = desperate) |
| `p0`, `p1`, `tol`, `pt` | preferred intensity range, nausea tolerance 0..3, price tolerance in percent (75..135) |
| `rd`, `nr`, `fav`, `fs` | last 24 ride ids, rides in total, favourite ride and its score |
| `kn` | rides he knows of without seeing them (ids, at most 6): heard of at the gate or from other guests, read on a signpost, noticed in passing |
| `inv` | `{ map, umb, bal (colour + 1), hat, plush (n), f (item being eaten), ft (ticks left), tr (litter in hand), v (voucher) }`, absent when not held |
| `wi`, `wt` | item id of the treat he fancies (`''` without a wish); tick the wish began, or the last sweet was bought, or the wish was let go (-1e9 until the first) |
| `rs` | rests taken on a bench (each does less for his legs than the one before; two and weary legs send him home) |
| `th` | thoughts, newest first, at most 6: `[code, ref, tick]`; ref = ride / shop id or item id |
| `lo`, `nc`, `dg`, `ch` | lost score (lost from 4), "cannot afford" strikes, tick of the last disgust, cheering until tick |
| `lf`, `wm` | tick of the last fun (entering the park, a ride): boredom counts from it; 1 once his verdict on the park is in the word of mouth |
| `ate`, `vd`, `sg`, `lw`, `hl` | absent until they happen: tick of his last meal (a ride on a full stomach is harder on it); tick a guard last stopped him smashing something; tick he last read a signpost; 1 once he is counted as a guest with no way out; 1 while a guest who was leaving is in the player's hand |
| `q`, `qi`, `qv`, `seat`, `lp` | queue place walked to, queue index, `ride.qv` seen, bench seat, last ticket price |

States (`GU.ST`): `ARRIVE WALK GORIDE JOIN QUEUE RIDE GOSHOP BUY TOILET AID GOBENCH SIT SICK WATCH LEAVE UNQ HELD`
(`UNQ`: walking out of a queue line; `HELD`: in the player's hand). Hidden
(not drawn, not found by `near`): `RIDE TOILET AID HELD`.

## 2. `G.guests`

```js
GU.list()  GU.get(id)  GU.count()            // count() includes guests outside the gate; inside: G.state.park.guests
GU.nameOf(g) -> string | {key, params}       GU.activity(g) -> {key, params}      // show both with G.tv
GU.activityId(g) -> 'walk' | 'queue' | 'ride' | 'lost' | ...                     // GU.ACT[state], plus 'lost'
GU.thought([code, ref, tick]) -> {key, params}    // strings 'guest.th.<code>'
GU.position(g) -> {x, y, z}                  // a rider: the ride's centre
GU.isHidden(g)
GU.near(x, y, r) -> [guest]                  // visible guests within r tiles (linear scan; fine a few times per tick)
GU.near(x, y, r, fn) -> count                // calls fn(guest) instead of building an array
GU.crowdAt(x, y) -> visible guests on the tile (grid at most 32 ticks old)
GU.troubleAt(x, y) -> of those, the guests unhappy enough to smash things (happiness under 40)
GU.cheer(x, y, r = 3, amount = 3, queueOfRide?) -> n   // entertainers: a show for the guests within r tiles and for
                                             // a ride's whole queue line: happiness +amount up to 55, a quarter of it
                                             // from 85; a queuing guest forgets 160 ticks of his wait
GU.aboutRide(id) -> { heading, queue, riding, favourite: [guestId], thoughts: [{ code, ids }], n: {...} }   // below
GU.signRides(x, y, z?) -> [rideId]           // what a signpost on that footpath tile lists (docs/api-paths.md, Signs)
GU.mood(g, delta, thoughtCode?, ref?)        // other modules' events (a crash, fireworks)
GU.say(g, code, ref?)                        // add a thought; needs the string 'guest.th.<code>' ({name} = ref)
GU.stats() -> state.guests.agg               GU.totals() -> state.guests.tot      GU.config()
GU.spawn() -> guest | null                   // one arrival at a map-edge spawn point (the tick does this itself)
GU.spawnAt(x, y, z?) -> guest | null         // scripts and tests: a guest on a park path, no entry fee
GU.sendHome(g, reason = 'home')              GU.remove(g)                         GU.refresh()   // census now
GU.active()                                  // false while another guest handler is installed (see 5)
G.debug.guests(n)                            // n guests on random park paths; 0 removes everybody
```

`GU.aboutRide(id)` answers what the guests make of one ride (or stall), counted
at the call in one pass over the guests: the ids of those walking to it, in its
queue line (first in line first), on it, and of the guests in the park whose
favourite ride it is; every thought anybody holds that names it (a guest keeps
his last eight), grouped by code with the most common first; and `n` with the
five counts (`n.thoughts`: all thoughts together). For a window, not for every
tick. The ride window's Guests tab (`R.ui.aboutRide`) shows it.

Actions: `GU.rename({id, name})` (empty = default), `GU.pickUp({id})`,
`GU.drop({id, x, y, z?})` (a footpath tile of the park; without `x`: back
where he was). Errors `guest.err.gone / busy / notHeld / needPath`. A guest
who was on his way home when he was picked up still is when he is put down.

Event: `guestVandal {id, x, y, z, item}` after a guest broke path furniture
(`pathItemBroken` from the paths module fires as well). News focus
`{kind: 'guest', id}` is registered. Every five days a complaint that a
tenth of the guests (at least 6) share is posted as news of kind `'guest'`
(`guest.news.many`, at most once per 60 days per complaint).

UI: `GU.ui.open(id, tab?)` (tabs `overview needs rides money thoughts
inventory`), `GU.ui.openList(filter?)` (filters `all inPark hungry thirsty
toilet sick tired unhappy happy broke`), `GU.ui.pickUp(id)`. Toolbar button
`guests` (manage, 30, key `U`); the status bar count opens the list; entity
kind `'guest'` is clickable.

## 3. Hooks other modules provide or use

| Module | Contract |
| --- | --- |
| staff | Guards: define `G.staff.guardNear(x, y, r) -> bool`; a guest with happiness under 40 (strolling or on his way out) may break the bench, bin or lamp on his tile: up to 20 % per 64 ticks the angrier he is, up to four times that in a park that looks uncared for (`agg.shabby`: litter, rides out of order, furniture already smashed), unless it returns true (called with r = 8); stopped, he does not try again for 2000 ticks (`tot.deterred`). Guards go to where `GU.troubleAt` is not 0. Entertainers: `GU.cheer`. Handymen: guests drop litter and vomit through `G.paths.addLitter`, use bins through `binUse`. Mechanics: guests leave a broken ride's queue after 40 % of their normal patience. |
| tracked rides | Only the protocol of `docs/api-rides.md` section 3. `onBoard` accepts ids that are not guests (returns `true`, nothing charged by this module), so scripts can still feed a ride by hand. `isReady` holds a train until the head of the queue has walked up. After the ride the guest reads `info.ratings` (else `ride.ratings`) and `type.exposure`. For a crash call `GU.mood` on the riders or `GU.remove` them. |
| scenarios | `scenario.guests = { cashMin, cashMax, stayMin, stayMax, happiness, intensityMin, intensityMax }` (cents, ticks, 0..100, ride intensity; defaults 3000, 9000, 5500, 10500, 62, 1.5, 8.5). Objectives read `G.state.park.guests`, `GU.stats()`, `GU.totals()`. |
| economy | `G.park.provide` gets `happiness hungry thirsty needToilet sick lost` from the census. Entry: `G.park.payEntry`; a guest refuses when the fee exceeds `entranceValue() x (pt + 5) %` or his cash. Leaving: `G.park.noteVisit(verdict)` once per visit; refunds through `G.park.refundEntry` and `G.rides.bookSale(ride, -fare, -1)`. |
| rides | A refund is booked with negative cents and customers in `G.rides.bookSale`: ride income, ledger and customer count go back to what they were. |

## 4. Behaviour in short

* **Arrival**: one roll of `G.park.spawnRate()` per tick (the rate closes the gap between the guests in the park and what it draws, `state.parkmgmt.pull`: what is built counts at once, the park's standing as a running mean of thirty days; a trickle still comes when the park is above it); walk `'park.entrance'`, pay (vouchers through `G.marketing`), or turn round (closed, too dear, too poor). A gate with no footpath behind it sells no tickets: the guest goes home with the thought `noWayIn`, counts in `tot.refused` and `tot.why.noWayIn`, gives the park a verdict of 0 (so rating and demand sink while it lasts), and the player gets the news `guest.news.noWayIn` at most once in 30 days.
* **Brain**: every tick only walking. At each tile centre the guest looks at the tile (litter, bins, a ride entrance or counter there); every 56 to 87 ticks while strolling he plans: go home (visit over, happiness under 28, worn out, broke, park closed), then needs (nausea over 50: first aid or bench; bathroom over 60; thirst / hunger over 46; energy under 32: bench; rain: umbrella), then a ride. Needs and mood move every 64 ticks, staggered by id.
* **Mood** (per 64 ticks unless stated). Down: hungry or thirsty over 76 (0.5 each), bathroom over 80 (0.75), nausea over 50, energy under 18, soaked, more than 450 ticks in a queue (0.5 each), strolling for more than 1100 ticks since the last ride (0.5, thought `bored`; an entertainer's show counts for half of that). At once: litter 1, a heap of it 2, vomit 3, smashed furniture 0.75, a broken ride passed at its entrance 1.5 or seen within 16 tiles when looking for something to go on 1 (one of these at most every 100 ticks); a walk to a ride that ends at a full line 1, at a closed ride 1.5, at one that has broken down 3; turning down a ride for its long queue 0.5; giving up in a queue 3; let off a ride that closed 2, that broke down 4; no food or drink to be found at hunger or thirst over 80: 0.75, no restroom at over 80: 1.5; a crowd of 12 on the tile 0.25 per 32 ticks. Up: rides (below), food, drink and souvenirs (the item's `happiness`), scenery (0.5 or 1), entertainers. Left alone a mood settles: under 45 it rises 0.25, over 80 it falls 0.25. Nothing brings it back to a comfortable level by itself: guests in a dirty, dull or broken park get unhappier until they leave.
* **Rides**: candidates are the rides he sees (from 16 tiles, 2 more per point of excitement and a quarter per height unit of the ride or its highest drop, 44 at most), the rides he knows of (`kn`: at the gate everybody has heard of the park's three most talked-about rides for his taste and two others; the runner-up of every choice, a ride he had to turn back from and a ride on a signpost he passed are remembered), all rides with a park map, the advertised ride and a voucher's ride. Rejected with a thought when too intense (`intensity > p1 + 1`), too nauseating (always above `4 + 1.2 x tolerance`; with a nausea over 30 anything but a gentle ride), dull, dearer than what the ride is worth on a fine day `x pt % x (0.8 + hap / 250)` (a ticket priced in sunshine is not dear in the rain), unaffordable, or the queue is longer than 2.5 to 5 ride loads (half as long again where a queue-time board stands at the end of the line; and from afar only for a line he sees or that is posted on a board: of any other he reckons with an ordinary line and finds out when he stands at its end). Choosing from afar he counts the guests already walking there (`state.way`) as part of the line, less what the ride boards while he walks, and does not set out when that fills it. Desire grows with excitement, a matching intensity and a bargain; falls with repeats (x 0.7 each), queue length, distance (1 point per 80 tiles, more on tired legs) and rain on exposed rides, and rises in the rain for rides under a roof (a guest without an umbrella heads for one he cannot see, thought `shelter`). It must reach 0.42, less the longer he has not ridden (0.22 after 1100 ticks). With nothing in sight worth the walk for 220 ticks (at once where the lines are full) he buys a map in a park of more than eight rides, or asks around and sets out for the most talked-about ride new to him (`heard`). A nausea over 30 keeps him where he is: he sets out for nothing beyond 16 tiles and does not ask around. On the way only a ride that closes or breaks down turns him back; how full the line is counts when he stands at its end. A guest with hunger, thirst or bladder over 64 does not join a ride in passing, and on a long walk sees to it first and comes back. About five rides a visit in a well-run park; forty tiles up the street a park's two best rides keep about half the custom they have beside the hub, two thirds where the far end has a restroom (`test/guests-life.test.mjs`).
* **Queue**: stands at `R.queueSlot`, moves up a tile at a time, gives up after 700 + 10 x happiness ticks (1.3 times that where a board shows the wait; 0.4 times at a ride that has broken down).
* **After a ride**: happiness `1.5 + 1.6 x excitement` (+2 in the preferred range, -3 per point above it, +2 for a bargain), nausea `11 x rating - 6 x tolerance - 2` (nothing below 0), up to 1.8 times that within 1500 ticks of a meal; energy `-(2 + intensity / 2)`. From a nausea of 50 he feels sick and looks for first aid or a bench, and on every tile he walks he may be sick on the path with a chance of `(nausea - 50) / 110` (`tot.sick`; it takes 45 off). Nausea wears off by 2.5 per 64 ticks, 6 on a bench. Three rides hard on the stomach among 250 guests: two or three guests sick and six first-aid visits a month. A rider let off without the ride (`reason` other than `done`: closed, breakdown, crash, demolished) gets his fare back.
* **Shops**: a hungry or thirsty guest takes the stall that takes most of it away for the walk and the money (`(steps + 8 + price / 40) / relief`: a meal beats a snack); other things go by path distance + price (48 steps without a map); he buys on a whim when passing a counter. Food and drink are eaten over the item's `time`, then the wrapper is carried for 10 to 25 tiles looking for a bin and dropped.
* **Leaving**: the visit is over (`stay` ticks, 5500 to 10500 by default), or he has had enough. His verdict goes to `G.park.noteVisit` once: `(happiness - 25) / 60` clamped to 0..1, so a visit that left him as he came is 0.6. When the park closes, guests inside are sent home with the unused share of their entrance ticket back (rounded down to 10 cents, `tot.refunded`, off the admission income), 6 points less happy, and their verdict is multiplied by the share of the visit they had: closing and reopening a park sells no ticket twice and costs its name.
* **Stranded** (path or ride removed under him): the rescue walk, tile by tile over open ground to the nearest footpath within 7 tiles: never across a tile with anything built on it, water, a step of more than one land step, or the park boundary (the gate tile is the one crossing). A leaving guest whose footpath no longer leads out looks for a way to one that does within 12 tiles, keeping to his footpaths while they take him there (a step on grass costs four on a path) and crossing the gap. With nothing that near he walks all the same: after 16 tiles up and down his stub the search goes up to 120 tiles of open ground, and he thinks `lost` on the way. Nobody is carried to the gate. With no walk at all (water, buildings, the boundary) he stays where he is, wanting to go home: counted once in `tot.why.lost` with a verdict of 0, a lost guest for the census, and the player gets the news `guest.news.trapped` with the guest as its focus, at most once in 30 days. He looks again every 150 ticks; a footpath laid to him or the hand (`pickUp`, `drop`) gets him out. Guests outside the park whose road is cut are simply gone.
* **Lost in a maze**: without a park map a guest walking to a ride, a stall or the gate may take a wrong turn where footpaths fork (`G.nav.exits` of 3 or 4, queue lines not counted). The chance grows with how much the way winds: `0.12 x (steps to walk / (dx + dy to the target) - 2)`, at most 0.35, and none on the last 12 steps; where the walk is no longer than twice the distance in tiles, as in any park of streets and blocks, nobody goes astray. A wrong turn adds 3 to the lost score `lo`, which wears off by 1 per 64 ticks; from 4 he thinks `lost`, shows as "Lost", counts in `agg.lost` (220 rating points times the share of the guests, the advisor "guests lost" from 3 guests and one in twenty) and wants a map (`mapWant` 0.9 at a kiosk he passes). A signpost he passes puts him right: the lost score is gone and for 400 ticks he takes no wrong turn.
* **On-ride photos** (stage 5b): the track module's `ridePhoto` event marks the riders of the photographed train (`g.ph` = ride id, until they get off). After a finished ride each of them buys his picture with the chance `G.guests.photoChance(g, excitement)` = `min(0.5, 0.04 + 0.05 x excitement) x min(1, cash / (12 x price))`, 0 when he cannot pay; the price is `G.guests.PHOTO_PRICE` (250 cents, no stock cost). The sale is booked to the ride (`R.bookSale(ride, price, 0)`, counted in `ride.st.ph`; the ride window's income page shows it), to the guest's souvenir spending and to `tot.photos`; he carries it (`inv.photo`, a count), is 3 happier and thinks `photo` with the ride's name. Measured in a park of four flat rides and the Weathercock coaster (excitement 7.6), six months: 22 photos to 56 riders.
* **Souvenirs follow the mood** (stage 5b): a great ride (`joy` over 9, not queasy) leaves half of the guests who have no plush toy wanting one (`g.wp` = tick, for 900 ticks): at the next plan he walks to a shop that sells one (`seek`, once: too dear or too poor ends the wish), and passing a counter he takes one with a chance of 0.85. In the sun (`weather.kind === 'sunny'` and 18 degrees or more) a hat is worth up to 1.45 times its usual value (`weather: 'sun'` on the item), a guest without one takes it at a counter with a chance of 0.35 instead of 0.07, and one guest in three goes looking for a souvenir shop. Measured in the same park, six months: hats 54 in the sun against 3 under cloud (before: 3 and 7 in eight months), plush toys 11 (before 4).
* **Treats** (stage 6): items marked `treat` in the catalogue (`'sweet'`: ice cream, candy floss, popcorn; `'toy'`: the balloon) are wanted, not only bought in passing. A ride he liked (`joy` over 5, stomach settled) leaves nine guests in ten fancying something sweet; a guest strolling in a fair mood (happiness 50 or more, four times the price in his pocket, 900 ticks since the last sweet) takes a fancy with a chance of 0.3 a plan, more on a warm dry day; a guest at happiness 55 or more without a balloon wants one with a chance of 0.15 a plan (three times that for a child). Among sweets ice cream is up to 4.7 against 2 for candy floss and 1 for popcorn as the day warms from 19 to 29 degrees; a child takes candy floss twice as often. The wish (`g.wi` item id, `g.wt` tick; thought `fancy`) lasts 2,400 ticks, comes before a meal that can wait, sends him at most 24 path tiles (farther off it waits until a stall is near) and is let go when the thing is too dear; passing the counter he buys with a chance of 0.9. A sweet is no meal: it takes little hunger away and does not fill the stomach for the next ride. Measured in a street park of seven rides with every stall in the busy third (two seeds, eight months, `test/guests-6.test.mjs`): balloon stall 0 sales before, 244 now ($133 profit), candy floss 1 and 240 ($48), ice cream 4 and 242 ($74), against 660 for a drink stall. `g.wi` and `g.wt` are set on every guest and never deleted (a `delete` on the guest object turned 3,000 guests into dictionary objects and doubled the tick time).
* **A visit ends for a reason** (stage 6; it was the clock: `stay` ticks after entry). In the order `plan()` asks: unhappy (happiness under 28); **tired legs** (`tiredHome`): energy under 12, or under 32 after two rests on a bench (`g.rs`; each rest gives less, 8 / (1 + 0.5 x rests) a slow tick), after one rest once the visit he planned (`g.stay`) is over, and then also when no bench is free; **an empty pocket** (`broke`): four "cannot afford" strikes, or under $1.50 when he next wants something, unless a cash machine is in reach; **the clock** as backstop at 1.6 x `g.stay` (`homeHappy` / `home`); **nothing left** (`seenAll`): 700 ticks without a ride and every open ride that suits him and that he can pay for ridden, or 1,400 ticks without a ride whatever is left. A guest under a happiness of 40 who goes for tiredness or for nothing left to do says `unhappy` instead. `totals().content` counts the guests who went home at 60 or more whatever sent them. Riders talk: half of the rides leave him knowing of the most talked-about ride he has not been on (`RIDE_TALK`), so the longer he stays the more of the park he knows. Tired legs count against a long walk from an energy of 42 down (it was 50). The balloon is lost on a ride of intensity 4.5 or more with a chance of 0.6 (`balloonGone`). Arrivals go by the visit as it is: the guests module reports every visit that ran its course (`G.park.noteStay(ticks)`), `G.park.visitLength()` is the running mean over the last 20, kept within 0.75 to 2 times the planned visit, and `G.park.spawnRate()` uses it, so a park holds the same share of its draw however long its guests stay. Measured in the street park of `test/guests-6.test.mjs` (two seeds, twelve months; before at `4b91747`): a visit lasts 9,740 ticks (8,420), 4.4 rides (4.0), $32.50 of $59.70 spent (27.70); 78 % go home tired, 7 % broke, 5 % with nothing left, 10 % by the clock (90 % by the clock); happiness on leaving 82 (79); the crowd from month 5 on 190 of a draw of 238 (192 of 245); tickets sold 546 (620); cash after the year $15,100 (14,950).
* **Vandals** (stage 6). As before, a guest under a happiness of 40 who strolls or leaves may smash the bench, bin, lamp or sign on his tile at a mood update, likelier the angrier he is and the shabbier the park. New: one guest in eight is rowdy (`(id & 7) === 0`) and needs no grudge, only a mood under 75 and a crowd: wherever he is walking to, his chance at a mood update on a tile with furniture is 0.3 x (guests in the park / 600) squared, at most 0.6. So a park of 150 loses a bench now and then and a park of 600 one every other day. `troubleAt` (what the guards go by) counts both kinds; a guard within 12 tiles stops the attempt and the guest is cowed for 2,000 ticks. What is smashed costs its price to replace (`docs/api-staff.md`), guests who pass it lose mood (0.75, thought `vandalism` or `brokenBench`), and the park rating counts the share of furniture that is smashed.
* **Transport** (stage 5b, first step): a ride of category `transport` is never refused as dull, and draws as a sight-seeing trip of at least 3.2 points of excitement (`TRIP`). One whose entrance and exit stand apart (`R.lineLength(ride)` of 14 tiles or more, Manhattan) is a line: (as stage 5b had it; since the last pass the trip is weighed against the walk, see "hopFor" below) a guest who picks a ride whose queue begins more than 28 tiles away takes the line whose own queue begins within 16 tiles of him (`HOP_NEAR`) and whose exit hut stands within 16 tiles of that ride's queue, if the two walks together are under half the way, he can pay the ticket and the line has room. For the choice the walk counts as those two short ones plus 6 tiles. He walks to the line (`g.nx` = the ride he is going to, `g.nv` = the line; thought `hop`), rides as any rider, gets off at the exit station and, if the ride still suits him, heads for it (`tot.hops` counts these). A line has one entrance and one exit: it carries guests one way; the way back needs a second line or a walk. Guests going home do not take it. Measured (`test/crossgaps.test.mjs`, a street of 74 tiles with rides at both ends, six months): one monorail carried 126 guests, 9.8 % of all boardings, 42 of them walked on to the ride they took it for; with a line each way over eight months 243 boardings (15 %) against 70 (4.7 %) before. The critic's oval railway beside the street (`p3.mjs`, ten months): 58 riders against 8.

## 5. Notes

* Only one guest handler exists in `G.rides`. A test that installs its own (`R.setGuestHandler`) switches this module off: `GU.active()` is false and nothing spawns or moves.
* Derived caches are rebuilt from state; the census result and its crowd grids are saved, so save / load does not change a run (`test/guests.test.mjs`, `test/save-compat.shell-finance.test.mjs`). The survey of the rides (`look`) is not: a loaded game looks the rides over on its first tick, the game never saved up to 31 ticks later.
* Measured (Apple M4 Max): 3000 guests in a park with 12 rides and 12 stalls (`buildBigPark` in the test) cost 0.13 ms per tick for the whole sim. In the browser with all of them in view: 4 to 8 ms per frame at zoom 1 and 2, 3.3 ms at zoom 0.5 and 0.25. A guest is about 760 bytes of save JSON; the whole 2.4 MB state packs to 310 K characters in 75 ms.
* Not modelled: groups and families, service queues at stalls, eating on a bench. Queue shuffling goes in straight lines.
* Balance yardstick (`test/playthrough.test.mjs`, sensible play of the first scenario): 5.6 rides a visit, 81 % of the guests go home happy, word of mouth about 0.72, $26 spent per guest. The same park without handymen: 37 % of the guests go home happy, word of mouth about 0.39, a third of the guests and a quarter of the profit.

## Journeys by line (stage 6)

`look(ride)` gives a transport ride whose huts stand apart the fact `tp`:
`{ins: [{q, x, y, room, trip: [...]}], outs: [{q, x, y}]}`, the entrances
(where their queue lines begin) and exits of all its platforms
(`docs/api-rides.md` section 10), and for each entrance what a trip to each
exit weighs, in tiles of walking: `HOP_EASE x G.trains.tripTicks(ride, in,
out) / PACE`. `tripTicks` is half the time between two trains plus the share
of a round that lies between the two stations the way the trains run (a
round: the measured or estimated lap plus the stop at each station);
`HOP_EASE` (0.3) says that a minute on the platform or in a seat weighs as a
third of a minute on foot. (By the clock alone nobody would ride: a monorail
runs 1.7 times as fast as a guest walks, a railway no faster.)

`hopFor(g, tx, ty, far, target)` weighs the walk against the trip: over the
entrances within `HOP_NEAR` (16) tiles of the guest and the exits within
`HOP_OFF` (24) tiles of the goal it takes the pair with the least `walk to
the entrance + trip + walk from the exit`, when that is less than
`HOP_WORTH` (0.9) of the walk `far`, the fare is in his pocket and worth it
to him, and the queue of that entrance has room; it leaves the two
platforms in `hopIn` and `hopOut` and the weight in `hopLeft`, which is how
far away the goal then counts. Goals nearer than `HOP_MIN` (12) are not
asked about. Three kinds of goal use it:

* a ride (`pickRide`, `hearOf`), from any station to any station;
* a stall (`seek`): a stall counts with the trip instead of the walk, so a
  guest at the far end of the park takes the line to the drink stall by the
  gate;
* the gate, when he goes home (`lineHome`, asked once in state LEAVE): he
  says `hopHome`, boards, gets off near the gate and walks out.

Until the last pass the rule was a threshold (goals more than 28 tiles away,
the two walks under half the way, the trip counted as six tiles whatever the
train). Measured before and after, a year each, one seed: a monorail of three
stations 23 tiles apart beside a street of 60 tiles carried 325 and now 470,
and 67 riders got off at the middle station (31); the same line 12 tiles off
the street, as the stage 6 verification built it, 284 and 325, the middle
station still unused (the walks to and from it are longer than the hop it
saves); the long park of `test/transit.test.mjs` 300 and 335 with one pair of
huts, 400 and 384 with two. Beside a street of 40 tiles a railway of two
stations was taken to a goal 128 times and now 78 times (153 riders, 62 of
them for the ride itself), a monorail 276 and now 221: fewer detours, and
fewer on the slower train.

`takeLine(g, line, qi, qo, goal, item)` sets `g.nx` (the goal: a ride or
stall id, or `HOME` = -1), `g.nv` (the line), `g.ni` (the item he is after
at a stall), `g.hi` (the halt he boards at; absent for the ride's own
entrance) and `g.ho` (the platform he gets off at; `handler.destOf`
answers with it). A guest who rides a line for the trip boards at the
nearest entrance and gets off at the exit farthest from it. Off the train,
`afterRide` sends him on: to the ride, to the stall (state GOSHOP), or out
(state LEAVE). `g.hm` marks a guest who has left for home: `leave()`
counted him once, and whatever interrupts the trip (the line closes, the
queue is full, he is sick) he goes on leaving on foot. Totals: `hops`
(journeys that went on to their goal) and `hopsHome`.

Long park of `test/transit.test.mjs` (a street of 74 tiles, rides at both
ends, a monorail of 510 m beside it with five trains), one year: one pair
of huts 300 riders, 14 % of all boardings, profit $551; a pair at each
end 400 riders (18 %), 212 out to a ride or stall, 88 home, profit $936.
The long park of `tools/ui-cross.mjs` (three trains, four months): 118
riders, 84 boarding at the gate end and 34 at the far end.

## Fusion wave 2A additions (G-GUESTS)

* **Thoughts.** A guest keeps eight (`GU.THOUGHTS`), and the same code is not
  thought again within `GU.THOUGHT_GAP` ticks (a game day). New codes (no
  mood change): `scaryFun`, `rideView`, `rideShort`, `wantGentle`,
  `wantThrill`, `wantCoaster`, `nothingNew`, `fewRides`, `entryFair`,
  `relief`, `feelBetter`, `fountain`, `wowScenery`, `guardsSafe`, `noExit`,
  `longWalk`, `tooHot`, `tooCold`, `thunder`, `stuckOnRide` (on a ride broken
  down with `hold`), `rideDoors` (a door breakdown). The A -> B mapping is in
  `docs/fusion-ports.md`.
* **Dirt.** `g.dt` counts dirty path tiles walked (guests module version 2);
  a fed-up guest in a dirty park vandalises more often.
* **Vomit sight** raises nausea on the guest's tile and the next one ahead.
* **Warnings.** News `guest.news.unfixed` (a ride broken five days with no
  mechanic) and `guest.news.noToilets`, at most once per 30 days; advisor
  chip `toilets`. `GU.toiletsOpen()`.
* **Rain.** `GU.exposureOf(ride)` wraps `R.exposureOf` (fallback
  `type.exposure`); the survey's rain draw uses it.
* **Items and looks.** Carry `tshirt` dyes the shirt in the stall colour
  (`G.peepLook.shirtNear`), `souvenir` and `plush` show `ITEM.SOUVENIR`.
  Poses `EAT`, `DRINK`, `WAVE`, `JUMP`, `JUGGLE`; costumes decode with
  `G.peepLook.costumeOf` (`& 15`).
* **`GU.enqueue(g, ride)`** puts a guest standing at the ride's entrance
  straight into its queue line (as `ST.JOIN`); false when the line is full
  or the ride closed. Parkgen's `crowded` flaw uses it.
