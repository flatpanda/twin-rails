# Objectives, scenarios, title screen, minimap: API

Files: `src/67-objectives.js` (`G.objectives`), `src/68-scenarios.js` (`G.scenarios`),
`src/68-scenarios.ui.js` (title pages, briefing, result dialog, menu tab, help, tips),
`src/69-minimap.ui.js` (`G.minimap`). `src/68-parkgen.js` (`G.parkgen`, the park generator) and `src/68-scenarios.manage.js` (the management
scenarios, section 6). Tests: `node test/run.mjs scenarios playthrough balance-scenarios parkgen manage`
(`PLAY_ALL=1` replays every scenario to its deadline, section 4).
`O` = `G.objectives`, `S` = `G.scenarios`. Money in cents.

## 1. Objectives (`G.state.objectives`, saved)

```js
{ def: null | { type, ...params, deadline /* months elapsed, 0 = none */,
                lose: { insolvency: bool, rating: null | { below, months, grace } } },
  status: 'none' | 'ongoing' | 'won' | 'lost', reason: 'goal' | 'deadline' | 'insolvent' | 'rating' | null,
  at: { day, month, year } | null, score, streak, lowDays, loan0, reminded,
  stats: { guests, rating, parkValue, companyValue, cash, loan, months, admissions, rides } | null }
```

Scenario field `objective` (read in `init`; ignored in sandbox games):

| `type` | Params | Judged |
| --- | --- | --- |
| `guests` | `guests`, `rating`, `by` | at the deadline: the guests in the park and the park rating, each averaged over the last thirty days (`G.objectives.guestsAvg()`, `ratingAvg()`) |
| `parkValue` | `value`, `by` | at the deadline |
| `repay` | `value`, `by?` | first day the loan is 0 and park value >= `value` |
| `coasters` | `count`, `excitement`, `distinct?`, `by?` | first day `count` running coasters rate >= `excitement` (`distinct`: one per ride type) |
| `rideIncome` | `income`, `by?` | first day the last complete calendar month booked >= `income` in ledger category `rides` |
| `streak` | `rating`, `guests`, `months`, `by?` | `months x 30` days in a row with rating and guest count at or above the floor |
| `satisfaction` | `happiness` (percent), `guests`, `by` | at the deadline: the guests' happiness (`G.guests.stats().hap`, sampled daily into `state.objectives.hap`) and their number, each averaged over the last thirty days (`O.happinessAvg()`); an empty park has a happiness of 0 |
| `profit` | `profit` (cents), `months`, `by?` | at the end of the first calendar month that is the `months`-th in a row with an operating profit of `profit` or more (`O.profitRun(cents)`) |
| `profitTotal` | `profit` (cents), `by` | at the deadline: the operating profit since the objective began, the running month included (`O.profitSince()`) |

Operating profit is a ledger month without `construction`, `landscaping` and `land` (what
`G.economy.outlook()` calls `net`): wages, running costs, interest, research and marketing count,
and so does a refurbishment. Months before the objective began do not count (`state.objectives.m0`;
the two months a generated park was run before its first day lie before it).

A coaster counts as running when it is of category `coaster`, tested, `status === 'open'` (a breakdown
does not close a ride), has both huts and has carried at least one guest: a track that was only test
run, or closed again, does not. Park value (`parkValue`, `repay`) is `G.economy.parkValue()`: a ride or
stall counts only once it has had a customer and is phased in over its first 7 days (see
`docs/api-economy.md`), so rides bought on the last day win nothing.

`by: { year, month /* 0 = January */ }` means "by the end of that month" (a number = months of play);
a game starts on March 1, Year 1. Types judged early lose when a deadline passes.
`lose: { insolvency: true (default), rating: { below, months, grace: 6 } }`: the economy's `insolvent`
state loses at once; a rating under `below` for `months x 30` days in a row loses, counted only after
`grace` months, with news on the first day and every 15th. Deadline reminders are news at 12, 6, 3 and
1 months left. Evaluation runs in the `daily` hook (park value is cached per game day by the economy).

Result: `status`, `reason`, `at`, `stats`, `score` are written, news is posted, and the event
`objectiveDone ({ status, reason, score, scenarioId })` fires at the end of the tick (`G.sim.defer`).
Nothing else happens: the game runs on, a finished objective is never judged again.
Score (won only) = company value / $100 + rating + 2 x guests + 100 per month left (early types).

```js
O.status()  O.state()  O.def()  O.goals() -> [{ key, params, cur, target, done, progress }]
O.progress()            // the provider installed with G.park.setObjective (objective tab)
O.summary(def) -> {key, params}   O.loseLines(def) -> [{key, params}]   // no game needed; render at once
O.targetLines(def) -> [{key: 'obj.goal.t.<metric>', params}]            // a goals objective's targets (picker)
O.monthsLeft()  O.deadlineOf(by)  O.deadlineDate(months) -> { month, year }
O.set(def)  O.check() -> status  O.finish('won' | 'lost', reason)        // scripts, tests, cheats
O.registerType(id, { mode: 'deadline' | 'early', goals(def, state), summary(def), daily?(def, state) })
```

## 2. Scenarios (`G.state.scenarios = { id, sandbox: null | {style, size, seed, noMoney, allUnlocked}, rules?, seed? }`)

```js
S.list(tier?)  S.get(id)  S.current()  S.TIERS  // list(): the eleven scenarios of the tiers; list('manage'): section 6
S.start(id, { force, quiet, seed }) -> {ok, err, seed?, gen?}   // new game; 'scn.err.locked' unless unlocked or force;
                                                // seed: the layout of a management scenario (section 6)
S.startSandbox({ style: 'classic' | G.mapgen.STYLES[i], size, seed, noMoney, allUnlocked })
S.restart({ seed }?)  S.canRestart()  S.layoutSeed()  S.seedOf(n)  S.parkFacts(def)
S.scenarioOf(def)       // the G.newGame scenario object
S.buildLog              // failed steps of the last pre-built park ([] = complete)
S.previewMap(id) / S.previewAll()   // detached terrain {w, h, base, ..., gate, owned}; the live map stays bound
S.define(def)
```

A catalogue entry: `{ id, tier, needs /* wins required */, seed, size, land: { style, relief, water, owned,
forSale, flora, plaza }, cash, loan, maxLoan, rate, landPrice, rights: { price, min?, max? }, pricing, entryFee,
guestCap, guests, research, weather, objective, build(b) }`; strings `scn.<id>.name` / `.brief`. Starting a
scenario generates the landscape (`G.mapgen.plan`), installs the gate at `plan.entrance()`, runs `build`,
then plants the flora; with `rights` it then puts construction rights up for sale beside the park
(`G.terrain.offerRights`, its own generator, so nothing else on the map moves) at `rights.price` a tile.
Ribbon, Frostfall and Ironwood sell rights.

`build(b)` gets a `S.Builder` (`new S.Builder(gate, opts)`: `opts` are the action options, `{free, unlocked}` by default, `{}` pays and obeys research like a player; `b.design(id, v, {side: 1})` puts the station east of the street, turning the design half round on the same rows when its huts would otherwise face away; a design whose entrance or exit the two paths cannot reach on either side, such as the Sky Shuttle with its exit at the far station, is not built, and `b.log` gets `scn.err.hutsAway`) working in gate coordinates (`u` east of the gate column, `v` tiles into
the park; the main street is `u = 0`): `b.flat(u0, v0, u1, v1)`, `b.street(u0, v0, u1, v1, style)`,
`b.path`, `b.ride(type, side, v, { gap, queue, price, open, age, at })` (huts, a queue line of `gap`
tiles, 3 by default, and the exit path included), `b.design(designId, v, opts)`, `b.shop(type, u, v)`, `b.item`, `b.furnish`, `b.scenery`,
`b.litter`, `b.age(ride, months)`, `b.staff(type)` (when `G.staff` exists). Everything goes through the
normal actions with `{ free: true, unlocked: true }`; failures are collected in `S.buildLog` and reported.

| Tier | Scenarios (objective) |
| --- | --- |
| 1 | `meadow` (150 guests at rating 500, October of year 2), `heron` (420 at 650, year 3; starter park), `pinewhistle` (park value $13,000, year 3), `saltwind` ($1,400 of ride tickets in a month, year 3; pay per ride) |
| 2 | `coppermesa` (3 different coasters of excitement 5.5, year 3; thrill seekers, $10,000 and a $12,000 loan limit), `ribbon` (rating 600 and 450 guests for 6 months, year 4; pre-built, gate only), `rustgate` (repay $8,000 and reach $3,500 of park value, year 4; ageing park in debt), `foghorn` (450 guests at 620, year 4; gate only, dear land, rainy) |
| 3 | `cauldron` (4 coasters of excitement 7, year 3; thrill seekers, the park owns the whole floor of the bowl), `frostfall` (rating 600 and 350 guests for 3 months, year 4; cold, hilly, poor guests), `lanterns` (park value $38,000, year 5; 96 x 96, gate only, $15,000 in debt) |

Profile (`S.profile`, stored under `skyrail.profile` in `G.platform.storage`, separate from saves):
`isUnlocked(id)` (wins >= `needs`), `isCompleted(id)`, `best(id)`, `record(id)`, `wins()`,
`complete(id, score, at) -> { first, best, unlocked: [id] }`, `unlockAll(on)`, `reset()`, `reload()`.
A win is recorded on `objectiveDone`; `S.lastWin` holds the result for the dialog.

### Rules (stage 5b)

A catalogue entry may carry `rules`; they are copied into `state.scenarios.rules` when the scenario starts (a save made before a rule existed plays on without it) and honoured by the actions themselves, so every tool, the bulldozer and building that clears scenery obey them. An action called with `{free: true}` (the scenario's own setup) is not bound.

| Rule | Honoured by | Error key | Used in |
| --- | --- | --- | --- |
| `keepTrees: true` | `scenery.remove`: a tree that grew on the land (`el.n`, category `tree`) may not be removed; what the player plants he may | `scn.err.keepTrees` | Ribbon River (tier 2) |
| `maxHeight: zu` | `rides.build` (the type's `height`), `track.start` / `add` / `placeDesign` (top of each piece above the lowest corner of its tile) | `scn.err.maxHeight {n}` (metres) | Foghorn Island (tier 2): 25 units, 20 m |
| `noMarketing: true` | `mkt.start` | `scn.err.noMarketing` | Frostfall Ridge (tier 3) |
| `coasterTypes: [ids]` | `track.start` / `add` / `placeDesign`: of the ride types of category `coaster` only the listed ones may be built; other categories are not touched | `scn.err.coasterTypes` | Timberline Park (management) |
| `noLand: true` | `terrain.buy`; the generator offers no land for sale round such a park | `scn.err.noLand` | Colossus Fields (management) |

```js
G.scenarios.rule(name) -> value | undefined      G.scenarios.rules() -> {} when there are none
G.scenarios.ruleLines(rules?) -> [{key: 'scn.rule.<rule>', params}]   // the briefing lines (picker, briefing window)
```

The marketing window states the rule above its controls. Tests: `crossgaps`; browser: `tools/ui-cross.mjs`. The scripted player treats a tile with a protected tree as no building land.

## 3. UI

* Title (`G.ui.title.set`): pages `main | pick | load | sandbox | help` (`S.ui.go(page)`); the
  backdrop is the `ribbon` scenario with demo guests. `S.ui.launch(id)` starts a scenario from
  anywhere, `S.ui.showBriefing()`, `S.ui.showResult()`, `S.ui.startHints()`, `G.ui.openHelp()`.
* Windows: `scn.brief`, `scn.result` (pauses the game; keep playing / restart / back to title),
  `sys.help`; game menu tab `scenario` (order 15); toolbar `help` (info, 90).
* Tips: nine first-steps cards in a new catalogue scenario, ticking themselves off; switched off with
  storage key `skyrail.hints = '0'` (toggle in the help window).
* Minimap: `G.minimap.open() / toggle()`, toolbar `minimap` (info, 10), key `Tab`;
  `G.minimap.draw(canvas, map, { own, paths, rides, scenery, gate })`, `G.minimap.thumb(map, px)`.
  One pixel per tile, north up; click or drag centres the main view.
* Sounds `obj.won`, `obj.lost`.

## 4. Balance: the scripted player and what it reaches

`test/balance-scenarios.player.mjs` plays any scenario through the public actions only, on any of the
landscapes. It is no test (the runner takes `*.test.mjs`); `playthrough.test.mjs` and
`balance-scenarios.test.mjs` use it, and it runs by hand:

```
node test/balance-scenarios.player.mjs [ids | all] [style] [key=value ...]
     style: sensible unkept kept idle neglect noHandymen noMechanics noStalls
     keys:  map=1 (draw the park as text)  verbose=1 (a line a month)  months=n
            pace reserve borrow research price fee (override the style)
```

What it does, as a person would:

* **Land.** It looks at every plot on the park's land (and on land for sale when its own is full and
  the style has the money): the earthworks, the land price, the street to it, the walk from the gate
  and how much further it would put the rest of the land from the gate (a plot that walls land off is
  dear). The plot is cleared, graded to its own height and joined to the streets by the cheapest
  route: ramps where the land steps, decks over water and hollows.
* **Rides.** Flat rides with huts, a queue line sized to a load and an exit path; the built-in track
  designs, test run before they open, with the street past the end of the circuit when the land
  allows; stalls in the gaps beside the streets, spread out, a second set for every eight rides;
  benches, bins and lamps on every second street tile. A ride kind the park lacks comes before a
  second one; the dull sightseeing rides come last; where guests want thrills the gentle rides are
  left out. A pre-built park is kept, its closed rides opened.
* **Staff and money.** A handyman per 90 guests, a mechanic per 7 rides, more of either while paths
  are dirty or three rides stand broken, guards when furniture is smashed. A reserve of one and a half
  months of running costs. Research at the style's level when the park clears twice its cost. Prices
  at 80 % of the fair price, set every month.
* **The objective.** Coasters: research turned to coaster types at full funding, a base park of six
  rides first, the designs that clear the bar built best first, the one that will age under the bar
  last, fountains and trees round a station that falls just short; from sixteen rides on everything
  is saved for the next coaster. Park value: in the last eight months spare cash goes into the dearest
  rides. Repay: the park is built up in the first half of the time, then every dollar over the
  reserve goes to the bank.

Skill scales with the tier (`SKILL` in the file): a **beginner** (tier 1) builds one thing a month,
keeps $1,500 and never borrows; a **skilled** player (tier 2) builds two, keeps $1,200, borrows up to
half the bank's limit and buys land up to $2,000 a plot; an **expert** (tier 3) builds three, borrows
to 90 % of the limit, advertises from 250 guests on and pays up to $3,000 for a plot. Neglect is the
same opening day with nobody hired, no research and nothing added (`unkept`), or the scenario's park
not touched at all (`idle`, the three pre-built parks).

Results after the last pass (2026-11-23; `PLAY_ALL=1 PLAY_TABLE=1 node test/run.mjs balance-scenarios` prints
this table, about two and a half minutes; `node tools/replay.mjs [--neglect] [--months]` prints what each
play reaches without the test's bands). The objectives are set so that this play wins with room to spare in
tier 1 and less in tiers 2 and 3, and so that four variants of it (ride prices or the gate fee at 78 %
or 82 % of the fair price instead of 80 %) win too. A `guests` objective is judged on the averages of
the last thirty days, of the guests and of the rating (`G.objectives.guestsAvg()`, `ratingAvg()`), and
so are the figures of the table. `meadow` is the exception: its target is set against a careful
beginner's park, not against this play (see "The first scenario" below).

| Scenario | Tier | Objective | Sensible play | Neglect |
| --- | --- | --- | --- | --- |
| `meadow` | 1 | 150 guests at rating 500 (thirty-day averages) by October, Year 2 (was 250 at 600) | won: 399 guests at 702 (2.66 times the target, rating 202 over) | lost: 12 guests at 185 |
| `heron` | 1 | 420 guests at 650 by October, Year 3 (was 350 at 600) | won: 661 guests at 800 (1.57 times, 150 over) | lost: 113 guests at 554; not touched: 84 at 517 |
| `pinewhistle` | 1 | park value $13,000 by October, Year 3 | won: $17,278 (1.33 times) | lost: $990 |
| `saltwind` | 1 | $1,400 of ride tickets in a month by October, Year 3 | won in month 12 of 32 | lost: $649 in the best month, closed down for its rating |
| `coppermesa` | 2 | 3 coasters of different types with excitement 5.5 by October, Year 3 | won in month 22 of 32 | lost: no coaster |
| `ribbon` | 2 | rating 620 with 600 guests for 6 months by October, Year 4; rule: the trees stay | won in month 32 of 44 | lost: never six months in a row, touched or not |
| `rustgate` | 2 | loan repaid and park value $3,500 by October, Year 4 | won in month 29 of 44 | lost: $8,000 owed, closed down for its rating, touched or not |
| `foghorn` | 2 | 620 guests at 670 by October, Year 4 (was 520 at 630); rule: nothing over 20 m | won: 832 guests at 767 (1.34 times, 97 over) | lost: 9 guests at 155, closed down |
| `cauldron` | 3 | 4 coasters with excitement 7 by October, Year 3; starts with $16,000 (was $10,000) | won in month 8 of 32, owing $19,000 of the $30,000 the bank lends | lost: no coaster, closed down |
| `frostfall` | 3 | rating 600 with 450 guests for 4 months by October, Year 4 (was 620 with 600); starts with $14,000 (was $12,000); rule: no advertising | won in month 20 of 44 | lost: never four months in a row, closed down |
| `lanterns` | 3 | park value $60,000 by October, Year 5 (was $42,000) | won: $72,851 (1.21 times), with the three landmarks | lost: $516, closed down |

What moved since stage 5b, and why: the first rides of a park draw more guests and a visit ends for a
reason instead of by the clock (guests track of stage 6), which made every crowd objective easier
(`meadow` 1.82 times, `heron` 1.89 and `foghorn` 1.60 on the old targets); the two new ride types
moved the research order (the Hopscotch Coaster is tier 1, the raft ride tier 4), after which
`frostfall` was lost on its old target (the park stood at 450 to 620 guests and never held 600 for
four months); landmarks count in the park value, and the expert of `lanterns` ends with $190,000 in
hand, so its target now asks for them ($40,900 without, $72,900 with).

The same park kept clean and running but never added to (`kept`) loses every scenario as well. The
variants: `meadow` 405 to 426 guests at 660 to 715; `heron` 659 to 709 at 788 to 809; `pinewhistle`
$15,840 to $17,486; `saltwind` month 10 to 13; `coppermesa` 20 to 22; `ribbon` 32 to 33; `rustgate`
28 to 29; `foghorn` 813 to 853 guests at 720 to 762 (the thinnest: 1.31 times the target and 50 points
over); `cauldron` month 8 in all; `frostfall` 20 to 23; `lanterns` $72,718 to $72,851.

**The first scenario and a small park.** `meadow` starts with research at Low ($50 a month), a gate
ticket of $3 and the Hopscotch Coaster invented. The style `modest` of the scripted player (eight
rides, six stalls, a crew of three, research left low, every price as the game set it) reaches
285 guests at 653 and never has less than $1,926; the default run of the test plays it every time.
That play keeps two handymen and furnishes every street, and the old target (250 guests at 600) was
set against it. A careful beginner does neither: the play of the stage 6 verification (six rides,
seven stalls, one handyman and a mechanic, a second handyman in month 17, benches on the first twelve
tiles, no scenery, no loan, $4,900 to $7,500 unspent) ended with 182 guests at a rating that swung
between 440 and 573 in its last half year (mean 527) and lost. Measured day by day over those six
months, litter cost it 54 rating points, the scenery it never planted 70, thirst 15, a ride out of
order 13 (42 on the day one of six is down). The last pass therefore (1) set the target to 150 guests
at 500, (2) judges the rating of a `guests` objective on its thirty-day average like the guests, so
that one breakdown on the last day does not decide it, and (3) tells the player what holds the
rating down (`G.park.ratingAdvice()`: an advisor chip and a line on the Park rating tab, and two of
the first-steps tips). `test/beginner.test.mjs` plays the beginner on every run: 182 guests at 535,
1.21 times the target and 35 points over. The same opening day left to itself loses, and so does the
scripted player's opening day kept clean but never added to (`kept`: 124 guests at 611). The passive session of the last verification (three rides,
five stalls, five staff, research at Normal) lost $117 a month on wages alone: five staff are too
many for three rides, and the hiring page now says so.

How to read the margins:

* A play is one deterministic game, and games are touchy: a ride built a month later moves the guest
  count at a deadline by a tenth. The bands in `balance-scenarios.test.mjs` (`EXPECT`) are wide for
  that reason, and a change to rides, guests or the economy can move a tier 3 result across its
  deadline. When the full replay fails after such a change, look at the table before the code.
* Guest numbers in a big park still swing by a quarter to a third over half a year (arrivals come in
  waves, each wave leaves together): in its last year `ribbon` runs between 520 and 850 guests a month,
  `foghorn` between 490 and 620, `lanterns` between 920 and 1,800 (figures of 418a90b; the arrival
  model of stage 5a halved the swing in a park of 600, see `docs/api-economy.md`). A `guests` objective
  is therefore judged on the average of the last thirty days, not on the count of the last day; the
  streak objectives ask for a run of good days at any time before the deadline and are the fairer
  measure for the hard parks, which is why `frostfall` has one.
* `cauldron` and `coppermesa` are won with the built-in designs: loop coasters (`firstLoop` 7.9,
  `weathercock` 7.3) four times in the bowl; `oldTimber`, a loop coaster and `silverArrow` (5.7, built last: it ages under 5.5 within a
  year) on the mesa. A player who builds his own tracks has more room than the table says. The
  loop coaster is invented within three months when research is set to coasters alone.
* `rustgate` cannot pay for research at first: the scenario starts with it switched off, and the
  player leaves it off until the park clears twice its cost.
* `lanterns` needs more debt before it earns: the expert borrows to $28,000 in the first year, is out
  of debt in the third, ends with 75 rides and close to 2,000 guests, and has paid $87,000 for land by
  then. A big park is still rich: $244,000 of operating profit in 56 months.
* `cauldron` is won early and on credit, with room: research set to coasters alone invents the loop
  coaster within three months, and the expert has four of them by month 8 owing $19,000 of the
  $30,000 the bank allows (cash $3,000). With a bank that lends $20,000 the same play wins in month 9
  (the test plays this too). On $10,000 to start, as before stage 6, it won with $250 left and lost
  with the smaller bank.
* `frostfall` is touchy: the park stalls at 25 to 29 rides with the loan near its limit and guests
  between 450 and 620. Dearer guests, more cash or another research order each move the month of the
  win by ten; the target (450 guests at 600 for four months) is what every variant tried holds.
* `lanterns` asks for landmarks: the expert buys the three of them (one of each kind, $27,300) when
  the loan is repaid and the cash is three reserves over the price; they lift the rating too (831 at
  the end).
* The three scenario rules cost the scripted player little: it builds round the protected trees of
  `ribbon`, leaves out the Ferris wheel, the drop tower and the tall coasters on `foghorn` (34 flat
  rides and two pocket coasters stand at the end), and `frostfall` is won without the campaigns the
  expert otherwise runs.

## 5. Notes

* Yardstick of the economy: `test/playthrough.test.mjs` plays `meadow` as a beginner and asserts the
  month by month figures in bands: 250 guests and rating 600 (the target of `meadow` until the last pass, kept
  as the yardstick) are first passed in month 17 of 20, the
  last half year averages 300 guests at rating 665, cash never falls under $2,500 without a loan. A
  park takes about $7 a month from each guest in it (40 % at the gate, 36 % on rides, 25 % at stalls)
  and keeps a third in its first year and 45 % later. `PLAY_VERBOSE=1 node test/run.mjs playthrough`
  prints the monthly ledgers.
* The same test runs the park in six other ways (`STYLES`): left to itself, kept but never added to,
  without handymen, without mechanics, without stalls, and at absurd prices. All of them lose the
  scenario; a park without staff earns nothing, a crew pays for itself several times over.
* The park name of a scenario is the scenario name in the language the game was started in.
* Thumbnails show terrain only (no pre-built rides).

## 6. Management scenarios and the park generator

A management scenario starts in a complete park and asks for a business figure. It is a catalogue
entry with a `park` spec instead of a `build` function (`src/68-scenarios.manage.js`); the park is
built by `G.parkgen` (`src/68-parkgen.js`) from the spec and a **layout seed**, and every new game
draws a new seed. The group is `S.list('manage')`: open from the start, no part of the unlock chain
(`profile.wins()` counts the three tiers only), wins and best scores recorded like the others.

### 6.1 The spec

```js
park: { rides: 20, coasters: { count: 4, types: ['timberCoaster'] } }      // "20 rides, 4 of them coasters, all of them wooden"
```

| Field | Values | Default |
| --- | --- | --- |
| `rides` | attractions in the park, exactly | required |
| `coasters`, `thrill`, `gentle`, `water`, `transport` | a count, `[min, max]`, or `{ count, types: [ride type ids] }`; `flat: { thrill, gentle }` is read too. The classes are the ride categories: `thrill` includes the go-karts, `gentle` the vintage cars | coasters: a tenth to a sixth of the rides; water: 0 or 1 from ten rides on; transport: 0 or 1 from fourteen; thrill and gentle: whatever is left, shared 35 to 55 % thrill |
| `stalls` | `{ food, drink, souvenir, facilities }` (counts; the first souvenir stall is the map kiosk, facilities are restrooms with a first-aid room and a cash machine among them) | about a sixth of the rides each, souvenirs a twelfth |
| `staff` | `'fair'`, `'thin'`, `'none'` or `{ handyman, mechanic, guard, entertainer }` | `'fair'`: a handyman per 3.5 rides, a mechanic per 7, a guard from 12 rides, an entertainer from 15 |
| `paths` | `'cross'`, `'loop'`, `'spine'`, `'promenade'` or `'any'` (one of the four by the seed); `surface`: a footpath style | `'any'`, `'tarmac'` |
| `scenery` | `'bare'`, `'planted'`, `'lush'` (trees and beds along the streets, furniture every 4th, 3rd, 2nd street tile, how much of the land's own flora grows inside the park) | `'planted'` |
| `age` | `[years, years]`: every ride gets an age from the range (value, excitement, wear) | `[1, 3]` |
| `condition` | `{ reliability: 'sound' (refurbished within twenty months) / 'worn' / 'poor' (also three months without an inspection), brokenRides: n (out of order on day one, exactly), litter: 0..1, vandalism: 0..1 (share of the furniture smashed) }` | worn, nothing broken, clean |
| `prices` | `'giveaway'` 0.3, `'cheap'` 0.55, `'fair'` 0.8, `'dear'` 1.3 times the fair price of each ride and the worth of a visit (the gate ticket, unless the entry has `entryFee`); dear stalls ask 1.4 times, cheap ones 0.8 | `'fair'` |
| `guests` | guests walked in over the first weeks of the warm-up, on top of those who come by themselves | none |
| `flaws` | a list of `'long_queues'`, `'maze'`, `'overstaffed'`, `'crowded'`, `'no_bins'`, `'no_benches'`, `'few_toilets'`, `'few_food'` (ported from Lift Hill Tycoon, `docs/fusion-ports.md` `pg-flaws`; `crowded` starts the three most exciting rides' lines full through `G.guests.enqueue`) | none |
| `gardens` | `{ fill: 0..1 (share of path-side land planted), statues: 0..12 (at street corners), fences: 0..1 (share of flat rides fenced) }` | none |

`G.parkgen.normalise(park) -> { spec, errors }` fills the defaults in and says what is wrong (a type
that is no ride of its class, classes that cannot add up to `rides`). A scenario with a spec that
has errors does not start, and `test/manage.test.mjs` checks every entry. The rest of the entry is
as in section 2 (`cash`, `loan`, `maxLoan`, `rate`, `pricing`, `land: { style, relief, water, flora }`,
`weather`, `research`, `guests`, `rules`, `objective`); `size` is optional, the map is sized from
the spec (`56` to `96`).

### 6.2 How a park is made

`G.parkgen.last` also carries, when the spec asks for them, `maze {segments, dropped, spurs}`
(the generated streets are a tree, so `dropped` is nearly always 0: a maze is its dead-end spurs
and the missing signposts),
`garden {statues, fences, fenced}` and `crowd {target, paths, spawned, lines: [{id, joined, queue,
cap, open}]}`. Map styles `canyon`, `desert` and `valley` join the list (`G.mapgen.STYLES`).

`S.start(id, { seed })` (seed 1 to 99999; without one the entry's own layout, every time)
calls `G.parkgen.start(def, seed)`. Everything is drawn from `G.makeRng`, seeded with a hash of the
layout seed and the entry's seed: **same seed, same park**, to the last guest (`G.parkgen.hash()`).

1. **Land.** `G.mapgen.generate` with the entry's style; the park may use most of the map and a wide
   start field behind the gate; plots and streets are graded to the height of the gate as they are
   taken, lakes in the way drained there.
2. **Streets.** A main street from the gate to a hub (often a square), then one of four skeletons:
   `cross` (three arms), `loop` (a ring road), `spine` (an avenue with staggered side streets),
   `promenade` (a street along the front with streets running back). Every street of nine tiles or
   more gets short side streets left and right in turn; further streets are added while rides are
   placed, each one tried first on the question whether the ride that is waiting would find a plot on
   it. Streets that nothing came of are taken up again at the end.
3. **Rides**, a line first (its station by the hub), then every ride in the order of its draw, the
   quiet ones first: the park is built from the gate outwards, so the gentle rides stand at the
   front and the coasters at the back, where they are seen from afar. A flat ride gets an entrance
   and an exit hut facing the street, a straight queue line of 3 to 6 tiles by its excitement and an
   exit path. A tracked ride is a built-in design (`G.track.designPlan` gives its tiles and huts for
   every heading without a map), turned so that its entrance faces a street; different types before
   a second of a kind, different designs before a repeat. A layout no street has room for gets the
   free site nearest the gate and a street of its own.
4. **Stalls** where the rides are, spread by class, the map kiosk at the hub. **Furniture**: benches,
   bins and lamps along the streets, a signpost wherever streets meet. **Scenery** by the spec.
5. **Land**: the park owns the bounding box of what was built and seven tiles more on three sides;
   a ring of eight tiles round it is for sale (not under the rule `noLand`). The land's flora is planted.
6. **Crew**: hired on the streets, each handyman and each mechanic with a patrol strip of the park
   (the strips lie side by side without a gap: a ride whose exit is in nobody's zone is never mended).
7. **Age, prices**, then the **warm-up**: the tracked rides make their test laps behind closed
   gates; the calendar is set to January 1; everything opens and the park runs for sixty days
   (`G.settingUp` is true meanwhile: no ticker, no floating money, no sounds, no autosave). On
   March 1, Year 1 the cash and the loan are set to the entry's, the condition of the spec is
   applied (litter, smashed furniture, rides out of order), the news are cleared and the objective
   begins. The ledger keeps January and February, the guests are in the park, the rides have had
   riders, and the park draws like one of its age (`state.parkmgmt.age0`).
8. **Verify** (`G.parkgen.verify(spec)`): the counts per class and the types, the stalls and the crew
   as the spec says, both huts of every ride and the counter of every stall on a path that leads to
   the gate, every tracked ride tested, rated and open, nothing on water or outside the park. A
   layout that fails (or that found no plot for a ride) is thrown away and another one made, from
   the third try on a map eight tiles larger each time, eight tries at most; `G.parkgen.last` says
   how it went (`{ ok, err, tries, fails, ms, kind, land }`).

```js
G.parkgen.normalise(park)  roster(spec, rng)  staffOf(spec)  typesOf(category, all)  designsOf(type)
G.parkgen.scenarioOf(def, seed, tries)  start(def, seed) -> { ok, err, seed, tries, fails, ms }
G.parkgen.verify(spec) -> [problem]   hash()   last   CATS  STALLS  LAYOUTS  WARMUP_DAYS  MAX_TRIES
```

`typesOf(category)` is the pool a spec without `types` draws from; ride types
with `parkgen: false` (the ten flat rides of wave 2A) are left out of it and
built only where a spec lists them (`typesOf(category, true)` is every type
the generator can build).

Measured (Apple M4 Max, node, a hundred layouts of each scenario, warm-up included; mean and worst):
Lullaby Green 0.12 s (0.15), Borrowed Crown 0.13 (0.17), Marigold Gardens 0.15 (0.19), Brass Anchor
Pier 0.20 (0.22), Timberline Park 0.30 (0.94), Grubby Hollow 0.31 (0.40), Colossus Fields (32 rides,
over a thousand guests) 0.82 s, 2.28 s at worst while other work ran on the machine. In Chromium
Timberline Park took 0.17 s. No layout of the seven hundred needed more than a second try.

### 6.3 The seed in the game

The layout seed is `state.scenarios.seed` (saved; `S.layoutSeed()`, 0 in every other game). The UI
draws a fresh one for every start from `crypto.getRandomValues` (never from `G.rng`) and shows it
in the briefing as "Layout 48213". `S.restart()` builds the same layout again, `S.restart({ seed })`
another; the game menu and the result dialog offer both, and the picker offers "Layout N again"
for the layout played last (`profile.lastSeed(id)`). While a park is built the title shows a card
("Building the park…").

`S.parkFacts(def) -> [[label key, text]]` is the spec as lines a player reads (the picker's detail
panel and the briefing): rides by class with the types a class is held to, stalls, staff, age,
condition, prices, scenery. The thumbnail of a management scenario is a plan in the abstract drawn
from the entry's seed: its park has no fixed map.

### 6.4 The scenarios

| Id | Name | Tier | Park | Objective | Rules |
| --- | --- | --- | --- | --- | --- |
| `marigold` | Marigold Gardens / 金盏花园 | 1 | 12 rides: 1 coaster, 0 or 1 water ride, no line; fair crew, some scenery, rides 2 to 5 years old, fair prices; plains; $8,000 | 600 guests at a rating of 650 by October, Year 3 | |
| `lullaby` | Lullaby Green / 摇篮曲绿地 | 1 | 10 rides, all gentle (perhaps a little railway); gardens everywhere, 3 to 8 years old; lakeland; guests who want more than the park has (intensity 2.5 to 9); $12,000 | 650 guests at 720 by October, Year 3 | `maxHeight`: nothing over 20 m |
| `brassanchor` | Brass Anchor Pier / 铜锚栈桥 | 1 | 14 rides: 1 or 2 coasters, 1 water ride; a promenade on boardwalk; tickets at next to nothing; coast, warm; free entry, pay per ride; $9,000 | $1,100 of ride tickets in a month by October, Year 3 | |
| `timberline` | Timberline Park / 林线乐园 | 2 | **20 rides: 4 coasters, all of them timber coasters**; 3 handymen and 1 mechanic; 8 to 14 years old, unreliable and long uninspected, 2 rides out of order, litter; forest; $7,000 and $4,000 owed | guests 65 % happy with 500 of them in the park by October, Year 3 | `coasterTypes`: only timber coasters may be built |
| `grubby` | Grubby Hollow / 邋遢谷 | 2 | 24 rides: 2 or 3 coasters; 2 handymen and 2 mechanics; filthy paths (litter 0.7), four benches and bins in ten smashed; hills; $14,000 | rating 540 with 330 guests for 3 months in a row by October, Year 3 | |
| `borrowedcrown` | Borrowed Crown / 借来的王冠 | 3 | 14 rides: 1 coaster, no water ride, no line; 2 to 5 years old; everything priced at 1.3 times what it is worth; river valley; $5,000 and $6,000 owed at 8 % | the loan repaid and a park value of $8,000 by October, Year 4 | |
| `colossus` | Colossus Fields / 巨像原野 | 3 | 32 rides: 4 or 5 coasters, 1 or 2 water rides, a line; 23 stalls; a crew of 76 (30 handymen, 16 mechanics, 12 guards, 18 entertainers); a gate ticket at 0.3 of the worth of a visit, rides free; gardens everywhere; everything invented; $8,000 and $60,000 owed at 9 % | an operating profit of $2,500 in each of 4 months in a row by October, Year 2 | `noLand`: no land may be bought |

The numbers of a class given as a range ("2 or 3 coasters") and the split of the remaining rides
between thrill and gentle are decided by the layout seed, like everything else about the park.

### 6.5 Played

`test/manage-balance.test.mjs` plays them with the scripted player of section 4 as a **manager**
(`styleFor` adds `MANAGER` for an entry with a park): the play of the entry's tier, and the upkeep
of a park that stands. He sets every ride ticket and the gate to 80 % of the fair price and the
stalls to their default prices, gives every handyman and mechanic a patrol strip, calls a mechanic
to every breakdown, refurbishes one worn ride a month out of the month's profit (not while a
`profit` objective counts the months or a loan waits to be repaid), puts bins where the paths stay
dirty, hires as the sensible play does and dismisses what is over (three handymen and one for
every 90 guests, two mechanics and one for every seven rides, a guard for every 300 guests, an
entertainer for every 400), sells a ride that has lost more than $20 a month for three months with
fewer than six riders (never the last of its class, never below three quarters of the rides the
park came with), advertises when the cash allows, builds and researches as in section 4 but
borrows nothing for it while the park loses money, builds nothing while a `profit` objective runs
and nothing more once a `satisfaction` park holds half as many guests again as asked. The other
play, `untouched`, does nothing at all: nobody hired, no price changed, research as the scenario set it.

`PLAY_ALL=1 PLAY_TABLE=1 node test/run.mjs manage-balance` plays every scenario on six layouts
(seeds 1 to 6) both ways and prints this table; the default run plays the manager's first two months
on one layout.

| Scenario | Tier | Objective | The manager, over 6 layouts | Left alone |
| --- | --- | --- | --- | --- |
| `marigold` | 1 | Have 600 guests in the park and a park rating of 650, both on average over the last month by the end of October, Year 3 | 6 of 6 won; worst: 1053 guests at 756 (1.75 times, +106) on layout 4; best: 1335 guests at 814 (2.23 times, +164) on layout 3 | 6 of 6 lost (6 deadline); e.g. 176 guests at 554 |
| `lullaby` | 1 | Have 650 guests in the park and a park rating of 720, both on average over the last month by the end of October, Year 3 | 6 of 6 won; worst: 935 guests at 862 (1.44 times, +142) on layout 4; best: 1331 guests at 850 (2.05 times, +130) on layout 6 | 6 of 6 lost (6 deadline); e.g. 252 guests at 583 |
| `brassanchor` | 1 | Earn $1,100 from ride tickets in one month by the end of October, Year 3 | 6 of 6 won; worst: in month 2 of 32 on layout 2; best: in month 1 of 32 on layout 6 | 6 of 6 lost (6 insolvent); e.g. $461 in the best month (insolvent) |
| `timberline` | 2 | Have guests who are 65% happy on average over the last month, with 500 of them in the park by the end of October, Year 3 | 6 of 6 won; worst: 69% happy with 985 guests (1.97 times, +4) on layout 5; best: 83% happy with 1102 guests (2.20 times, +18) on layout 3 | 6 of 6 lost (3 insolvent, 3 deadline); e.g. 68% happy with 204 guests (insolvent) |
| `grubby` | 2 | Keep the park rating at 540 or more with 330 guests for 3 months in a row by the end of October, Year 3 | 6 of 6 won; worst: in month 13 of 32 on layout 3; best: in month 9 of 32 on layout 6 | 6 of 6 lost (3 insolvent, 3 deadline); e.g. never 3 months in a row (insolvent) |
| `borrowedcrown` | 3 | Repay the whole loan and reach a park value of $8,000 by the end of October, Year 4 | 6 of 6 won; worst: in month 26 of 44 on layout 3; best: in month 22 of 44 on layout 1 | 6 of 6 lost (4 deadline, 2 insolvent); e.g. still owes $6,000, park value $5,856 |
| `colossus` | 3 | Make an operating profit of $2,500 or more in each of 4 months in a row by the end of October, Year 2 | 6 of 6 won; worst: in month 10 of 20 on layout 3; best: in month 7 of 20 on layout 5 | 6 of 6 lost (6 insolvent); e.g. at best 0 of 4 months in a row (insolvent) |

How to read it, and what it does not say:

* "1.51 times, +37" is the guest count against the target and the rating (or the happiness) over
  the bar, both as thirty-day averages; "month 9 of 20" the month of an early win.
* The margins are what the scripted manager reaches, not what a player can: he keeps too many
  handymen for a small pay-per-ride park, never plants a flower bed, and refurbishes late. The
  beginner tier is won with room (the pier by setting fair prices: its tickets start at 0.3 of what
  the rides are worth, and the first or second month at 0.8 takes $1,100 on every layout tried); the two
  expert scenarios are won a little after half their time.
* **Timberline** is the thin one: 68 % against 65 % on two layouts of six. Its guests are unhappy
  for as long as rides stand broken, and the park comes with one mechanic for twenty rides.
* Left alone every park loses on every layout, each in its own way: Marigold and Lullaby keep
  180 to 260 guests and never grow; the pier and Colossus run out of money on all six layouts
  (giveaway prices, and at Colossus $3,850 of wages a month), Grubby Hollow on four; at
  Timberline rides stand broken by the half dozen in the last half year (the test asks for three) and
  the guests stay away, on three layouts until the park is insolvent; Borrowed Crown still owes
  its $6,000 at the deadline (nobody repays a loan by leaving it alone) and goes insolvent on two
  layouts. Grubby Hollow does not get dirtier than its first day, which is the dirtiest: the
  two handymen it comes with sweep the worst away and the share of dirty tiles settles at about
  0.1 to 0.2 (the test asks for 0.08 in the last year), where the advisor still says "dirty
  paths"; what keeps it down is that its guests do not come back.
* Six layouts are a sample. The targets were moved until the worst of the six had room; a layout
  outside the sample can be harder than the worst of them. Before these numbers were set the
  manager lost one or two layouts in six of every scenario but Lullaby Green, most often a park
  whose rides cost more to run than its guests paid (the first Borrowed Crown had sixteen rides,
  two of them coasters, and $20,000 of debt; one layout of it earned $1,700 in 44 months).
* `profitTotal` is registered and tested (`test/manage-objectives.test.mjs`) but no scenario
  uses it: the pier asked for it at first, and the totals of the six layouts lay between $4,000
  and $12,000, too far apart for one target.

`MANAGE_SEEDS=100 node test/run.mjs manage.test` builds a hundred parks of each scenario (layouts
1, 38, 75, ...), checks each against its spec and on the map (no two rides on a tile, no path
under a ride, nothing on water or outside the park, both huts on a path to the gate, tracked rides
tested and open), then plays a year in each: for three months looked after as a manager would
(what is broken mended, a mechanic for every seven rides), after which every ride that was not
out of order for a quarter of its time must have had riders, with one exception allowed per park
of ten rides or more, a coaster only in a park of thirty or more. That exception was used on 7 of
the 100 layouts of Borrowed Crown (six times the vintage cars, once the spinner) and on 5 of
Colossus Fields, there by a coaster every time (four times the Catapult Shuttle, once a looping
coaster): the far corner of that park is eighty tiles from the gate, and a ride nobody sees finds
no riders. That is a weakness of the big layout, not of the test.

Stage 5 (`docs/fusion-ports.md` `s5-parkgen-draw`, `s5-parkgen-walk`): the generator reads a
layout's fixed `draw`, not its measured excitement, so re-measuring the design table rebuilds no
park; and after the rides are placed, a ride whose entrance is more than 1.5 times as far from
the gate by street as by the crow flies, plus 12 tiles, gets a short cut: a street over
unclaimed land (beside a ride's footprint if need be, never beside its huts or queue) to a nearer
street, when that saves 16 tiles of walking or more, 60 new tiles at most. No random draw is
spent on it, so a park without such a ride is built as before; a maze keeps its detours.

## 7. Fusion wave 2A additions

* **Objective `goals`**: `{ type: 'goals', goals: { <metric>: target, ... },
  by }`, judged at the deadline month's end with B's 30-day averages.
  `monthlyProfit` is the mean operating profit of the last three complete
  months (v1.0; until then the last month alone, which a refurbishment or a
  campaign could swing by thousands); `rideIncome` and `shopProfit` are the
  last complete month's.
  Metrics: `guests`, `happiness`, `rating`, `monthlyProfit`, `rideIncome`,
  `shopProfit`, `parkValue`, `companyValue`, `cash`, `loan` (a ceiling),
  `openRides` (open attractions that guests have ridden; a ride nobody
  has ridden does not count). `G.objectives.METRICS` lists them, `G.objectives.metric(id)`
  reads one now.
* **Scenario fields** `features` and `researchFocus` (see
  `docs/api-economy.md`).

## 8. Fusion wave 2B additions

Sections 4 and 6 describe the eleven classic scenarios in three tiers and the seven management
scenarios as the stage-1 pass left them; their result tables are that pass. Wave 2B added a fourth
classic tier and six management parks with named problems, and the current results of all 31 are
the tables at the end of this section (`docs/fusion-ports.md` rows `s-feature-starts`,
`sc-a-classic`, `sc-a-manage`, `bal-mgmt-bot`, `s-player-2b`, `bal-2b-bands`).

* **Track features at the start** (`FEAT` in `src/68-scenarios.js`, by tier unless a scenario names
  its own `features`): tier 1 has every feature but `loop`, `halfLoop` and `cork`; tier 2 every one
  but `halfLoop` and `cork`; tiers 3 and 4 every one but `cork`. `pinewhistle` takes tier 2's set,
  `foghorn` and `lanterns` keep every feature (`features: null`), `sundial` takes tier 1's set and
  locks the looping types. Inventing a ride type grants the features its specialty needs.
* **Tier 4, "Far Country" / 远方** (`S.TIERS` gains 4): seven classic premises, played at the
  tier 2 skill (`SKILL[4]`).

| Id | Name | Map and premise | Objective | Band |
| --- | --- | --- | --- | --- |
| `maple` | Maple Glade / 枫叶林地 | forest clearing | 700 guests at 650 by October, Year 3 | over [1.05, 1.45], points [30, 150] |
| `kingfisher` | Kingfisher Bay / 翠鸟湾 | river delta (`river`), a pre-built starter park | 760 guests at 630 by October, Year 3 | over [1.03, 1.4], points [15, 120] |
| `rollingridge` | Rolling Ridge / 起伏山岭 | steep hills | park value $18,000 by October, Year 4 | over [1.05, 1.45] |
| `sundial` | Sundial Dunes / 日晷沙丘 | `desert`, the looping types and inversions locked; $24,000 to start | 4 coasters at excitement 5.5 by October, Year 3 | by [0.1, 0.6] |
| `coralcay` | Coral Cay / 珊瑚礁岛 | island, free entry (pay per ride) | $2,100 of ride tickets in a month by October, Year 3 | by [0.35, 0.85] |
| `ironwood` | Ironwood Gorge / 铁木峡 | `canyon`, a pre-built run-down park round an old mine train; rating floor 450 for two months | loan repaid and park value $5,000 by October, Year 4 | by [0.5, 0.92] |
| `emerald` | Emerald Valley / 翡翠谷 | `valley`, no marketing; rating floor 550 for two months | 560 guests at 660 by October, Year 4 | over [1.03, 1.4], points [15, 120] |

* **Management parks with problems** (`src/68-scenarios.manage.js`): the spec's `flaws` build the
  problem into the generated park, the objective is `goals` (section 7), and the park facts show a
  "Problems" row.

| Id | Name | Tier | Flaws | Goals by the deadline |
| --- | --- | --- | --- | --- |
| `gullwing` | Gullwing Promenade / 鸥翼长廊 | 1 | overstaffed, giveaway prices | $1,400 profit a month (mean of the last three months), 550 guests (October, Year 2) |
| `willowmere` | Willowmere Resort / 柳湖度假村 | 1 | crowded, few toilets, few food stalls, short queue lines | 950 guests, 72 % happy (October, Year 3) |
| `driftwood` | Driftwood Boardwalk / 漂木栈道 | 2 | few food stalls, no benches, no bins, dear prices | $650 shop profit, 50 % happy, park value $12,000 (October, Year 3) |
| `thistledown` | Thistledown Fair / 蓟花集市 | 2 | no bins, litter, vandalism, poor reliability, thin crew | 900 guests, 76 % happy, rating 650 (October, Year 3) |
| `highcrest` | Highcrest / 高岗峰 | 3 | old, poorly kept coasters | $450 of ride tickets in a month, park value $16,000 (October, Year 4) |
| `goldspire` | Goldspire / 金塔谷 | 3 | overstaffed, $20,000 owed | loan 0, park value $19,000 (October, Year 4) |

* **The manager's duties** (`DUTIES` in `test/balance-scenarios.player.mjs`): `prices`, `staff`,
  `maint`, `needs`, `furnish`, `grow`, `market`, `money`. A style's `skip` list leaves some undone.
  Besides section 6.5's rules the manager now cuts a crew of more than twice what his hiring rules
  want to one and a half times that (`surplus()`) and puts benches into a park with fewer than one
  per 25 street tiles (`benches()`).
* **Premise check** (`PREMISE` in `test/manage-balance.test.mjs`): for each flawed park the duty that
  fixes its problem (gullwing `prices`, willowmere `staff`, driftwood `needs`, thistledown `staff`,
  highcrest `grow`, goldspire `money`); the manager who skips it loses on all six layouts, and so
  does a lazy one who does only that duty (`lazyStyle`: Goldspire was won by repaying the loan
  alone while its second goal was a company value, `docs/fusion-ports.md` `bal-2b-goldspire`). An
  overstaffed crew is no premise of its own in this economy (the manager who left it alone did as
  well), nor are Willowmere's missing stalls (5 of 6 won without them).
* **Bands** (`BAND` in the same file): the thinnest win over the six layouts, as `margin()` measures
  it, for all 13 management scenarios. Only a play on six layouts (`PLAY_ALL=1`) checks it.
* The scripted player builds the wave 2B types where it builds their counterparts (`tallStory`,
  `roostRun`, `pendulumRun`, `cobwebLane`); it does not build the chairlift. The five types sit at
  research tier 6 and are not drawn by the park generator (`docs/fusion-ports.md` `bal-2b-tiers-final`,
  `bal-2b-parkgen`), so they appear where a scenario grants them: classic `coppermesa`
  (stand-up), `cauldron` (inverted), `lanterns` (swinging), `maple` and `emerald` (ghost train),
  `rollingridge` (chairlift), and the all-invented `colossus` and `goldspire` (`bal-2b-grants`).

Classic results (wave 2B BALANCE, `PLAY_ALL=1 PLAY_TABLE=1 node test/run.mjs balance-scenarios.test.mjs`;
meadow's small park: 281 guests at 655):

| Scenario | Tier | Objective | Sensible play | Neglect |
| --- | --- | --- | --- | --- |
| `meadow` | 1 | Have 150 guests in the park and a park rating of 500, both on average over the last month by the end of October, Year 2 | won: 386 guests at 700 (2.57 times the target, rating 200 over) | lost. left to itself: 10 guests at 169 |
| `heron` | 1 | Have 420 guests in the park and a park rating of 650, both on average over the last month by the end of October, Year 3 | won: 699 guests at 799 (1.66 times the target, rating 149 over) | lost. left to itself: 107 guests at 554; not touched at all: 76 guests at 527 |
| `pinewhistle` | 1 | Reach a park value of $13,000 by the end of October, Year 3 | won: $21,077 (1.62 times the target) | lost. left to itself: $990 |
| `saltwind` | 1 | Earn $1,400 from ride tickets in one month by the end of October, Year 3 | won: in month 12 of 32 | lost. left to itself: $644 in the best month (rating too low, closed down) |
| `coppermesa` | 2 | Run 3 roller coasters of different types, each with an excitement rating of 5.5 or more by the end of October, Year 3 | won: in month 22 of 32 | lost. left to itself: 0 coasters at best |
| `ribbon` | 2 | Keep the park rating at 620 or more with 600 guests for 6 months in a row by the end of October, Year 4 | won: in month 34 of 44 | lost. left to itself: never 6 months in a row; not touched at all: never 6 months in a row |
| `rustgate` | 2 | Repay the whole loan and reach a park value of $3,500 by the end of October, Year 4 | won: in month 28 of 44 | lost. left to itself: still owes $8,000, park value $1,317 (rating too low, closed down); not touched at all: still owes $8,000, park value $1,317 (rating too low, closed down) |
| `foghorn` | 2 | Have 620 guests in the park and a park rating of 670, both on average over the last month by the end of October, Year 4 | won: 698 guests at 683 (1.13 times the target, rating 13 over) | lost. left to itself: 11 guests at 155 (rating too low, closed down) |
| `cauldron` | 3 | Run 4 roller coasters, each with an excitement rating of 7.0 or more by the end of October, Year 3 | won: in month 8 of 32 | lost. left to itself: 0 coasters at best (rating too low, closed down) |
| `frostfall` | 3 | Keep the park rating at 600 or more with 450 guests for 4 months in a row by the end of October, Year 4 | won: in month 24 of 44 | lost. left to itself: never 4 months in a row (rating too low, closed down) |
| `lanterns` | 3 | Reach a park value of $60,000 by the end of October, Year 5 | won: $76,307 (1.27 times the target) | lost. left to itself: $516 (rating too low, closed down) |
| `maple` | 4 | Have 700 guests in the park and a park rating of 650, both on average over the last month by the end of October, Year 3 | won: 867 guests at 717 (1.24 times the target, rating 67 over) | lost. left to itself: 7 guests at 177 |
| `kingfisher` | 4 | Have 760 guests in the park and a park rating of 630, both on average over the last month by the end of October, Year 3 | won: 877 guests at 672 (1.15 times the target, rating 42 over) | lost. left to itself: 113 guests at 519; not touched at all: 113 guests at 519 |
| `rollingridge` | 4 | Reach a park value of $18,000 by the end of October, Year 4 | won: $21,096 (1.17 times the target) | lost. left to itself: $634 |
| `sundial` | 4 | Run 4 roller coasters, each with an excitement rating of 5.5 or more by the end of October, Year 3 | won: in month 6 of 32 | lost. left to itself: 0 coasters at best |
| `coralcay` | 4 | Earn $2,100 from ride tickets in one month by the end of October, Year 3 | won: in month 18 of 32 | lost. left to itself: $630 in the best month (rating too low, closed down) |
| `ironwood` | 4 | Repay the whole loan and reach a park value of $5,000 by the end of October, Year 4 | won: in month 30 of 44 | lost. left to itself: still owes $14,000, park value $1,125; not touched at all: still owes $14,000, park value $1,125 |
| `emerald` | 4 | Have 560 guests in the park and a park rating of 660, both on average over the last month by the end of October, Year 4 | won: 719 guests at 713 (1.28 times the target, rating 53 over) | lost. left to itself: 11 guests at 158 (rating too low, closed down) |

Management results (wave 2B BALANCE, `PLAY_ALL=1 PLAY_TABLE=1 node test/run.mjs manage-balance.test.mjs`,
layouts 1 to 6):

| Scenario | Tier | Objective | The manager, over 6 layouts | Left alone |
| --- | --- | --- | --- | --- |
| `marigold` | 1 | Have 600 guests in the park and a park rating of 650, both on average over the last month by the end of October, Year 3 | 6 of 6 won; worst: 1053 guests at 756 (1.75 times, +106) on layout 4; best: 1335 guests at 814 (2.23 times, +164) on layout 3 | 6 of 6 lost (6 deadline); e.g. 176 guests at 554 |
| `lullaby` | 1 | Have 650 guests in the park and a park rating of 720, both on average over the last month by the end of October, Year 3 | 6 of 6 won; worst: 935 guests at 862 (1.44 times, +142) on layout 4; best: 1331 guests at 850 (2.05 times, +130) on layout 6 | 6 of 6 lost (6 deadline); e.g. 252 guests at 583 |
| `brassanchor` | 1 | Earn $1,100 from ride tickets in one month by the end of October, Year 3 | 6 of 6 won; worst: in month 2 of 32 on layout 2; best: in month 1 of 32 on layout 6 | 6 of 6 lost (6 insolvent); e.g. $461 in the best month (insolvent) |
| `timberline` | 2 | Have guests who are 65% happy on average over the last month, with 500 of them in the park by the end of October, Year 3 | 6 of 6 won; worst: 69% happy with 985 guests (1.97 times, +4) on layout 5; best: 83% happy with 1102 guests (2.20 times, +18) on layout 3 | 6 of 6 lost (3 insolvent, 3 deadline); e.g. 68% happy with 204 guests (insolvent) |
| `grubby` | 2 | Keep the park rating at 540 or more with 330 guests for 3 months in a row by the end of October, Year 3 | 6 of 6 won; worst: in month 13 of 32 on layout 3; best: in month 9 of 32 on layout 6 | 6 of 6 lost (3 insolvent, 3 deadline); e.g. never 3 months in a row (insolvent) |
| `borrowedcrown` | 3 | Repay the whole loan and reach a park value of $8,000 by the end of October, Year 4 | 6 of 6 won; worst: in month 26 of 44 on layout 3; best: in month 22 of 44 on layout 1 | 6 of 6 lost (4 deadline, 2 insolvent); e.g. still owes $6,000, park value $5,856 |
| `colossus` | 3 | Make an operating profit of $2,500 or more in each of 4 months in a row by the end of October, Year 2 | 6 of 6 won; worst: in month 10 of 20 on layout 3; best: in month 7 of 20 on layout 5 | 6 of 6 lost (6 insolvent); e.g. at best 0 of 4 months in a row (insolvent) |
| `gullwing` | 1 | Meet 2 park targets at once by the end of October, Year 2 | 6 of 6 won; worst: monthlyProfit $1,605 ($1,000), guests 677 (550) (1.23 times) on layout 1; best: monthlyProfit $2,210 ($1,000), guests 820 (550) (1.49 times) on layout 4 | 6 of 6 lost (6 insolvent); e.g. monthlyProfit $-935 ($1,000), guests 493 (550) (insolvent); without prices: 6 of 6 lost, e.g. monthlyProfit $-1,216 ($1,000), guests 462 (550) |
| `willowmere` | 1 | Meet 2 park targets at once by the end of October, Year 3 | 6 of 6 won; worst: guests 1479 (1100), happiness 77 (72) (1.07 times) on layout 1; best: guests 1427 (1100), happiness 89 (72) (1.24 times) on layout 5 | 6 of 6 lost (6 deadline); e.g. guests 498 (1100), happiness 74 (72); without staff: 6 of 6 lost, e.g. guests 543 (1100), happiness 68 (72) |
| `driftwood` | 2 | Meet 3 park targets at once by the end of October, Year 3 | 6 of 6 won; worst: shopProfit $1,263 ($700), happiness 57 (54), parkValue $16,580 ($8,000) (1.06 times) on layout 6; best: shopProfit $1,319 ($700), happiness 65 (54), parkValue $15,726 ($8,000) (1.20 times) on layout 4 | 6 of 6 lost (2 deadline, 4 insolvent); e.g. shopProfit $323 ($700), happiness 52 (54), parkValue $2,690 ($8,000); without needs: 6 of 6 lost, e.g. shopProfit $629 ($700), happiness 56 (54), parkValue $7,154 ($8,000) |
| `thistledown` | 2 | Meet 3 park targets at once by the end of October, Year 3 | 6 of 6 won; worst: guests 1448 (900), happiness 82 (76), rating 764 (700) (1.08 times) on layout 6; best: guests 1291 (900), happiness 89 (76), rating 819 (700) (1.17 times) on layout 2 | 6 of 6 lost (5 deadline, 1 insolvent); e.g. guests 139 (900), happiness 74 (76), rating 410 (700); without staff: 6 of 6 lost, e.g. guests 335 (900), happiness 76 (76), rating 463 (700) |
| `highcrest` | 3 | Meet 2 park targets at once by the end of October, Year 4 | 6 of 6 won; worst: rideIncome $915 ($550), parkValue $13,553 ($12,000) (1.13 times) on layout 5; best: rideIncome $1,365 ($550), parkValue $21,444 ($12,000) (1.79 times) on layout 2 | 6 of 6 lost (6 deadline); e.g. rideIncome $257 ($550), parkValue $9,895 ($12,000); without grow: 6 of 6 lost, e.g. rideIncome $894 ($550), parkValue $9,757 ($12,000) |
| `goldspire` | 3 | Meet 2 park targets at once by the end of October, Year 4 | 6 of 6 won; worst: loan $0 (at most $0), parkValue $32,235 ($29,000) (1.11 times) on layout 1; best: loan $0 (at most $0), parkValue $34,952 ($29,000) (1.21 times) on layout 2 | 6 of 6 lost (6 deadline); e.g. loan $45,000 (at most $0), parkValue $27,428 ($29,000); without money: 6 of 6 lost, e.g. loan $45,000 (at most $0), parkValue $33,003 ($29,000) |

## 9. Stage 5: balance statistics (V-BALANCE)

The bands of sections 4, 6.5 and 8 were each set from one play per scenario (classic) or six layouts
(management), and they sat inside seed noise: one hash salt flipped four management scenarios. Stage 5
replaces them with statistics (`docs/fusion-ports.md` `s5-bal-stats`, `s5-bal-classic`,
`s5-bal-manage`, `s5-bal-open`); the objectives in sections 4 and 8 that moved are listed there.

`node tools/balance-stats.mjs -j 8 --write` plays every classic scenario on ten draws of the sim's
random stream (`play(..., { simSeed })`: the same map and park, another stream from the first tick),
sensible and neglected, plus the four price variants on the scenario's own draw, and every management
scenario on layouts 1 to 100: the manager, the untouched park and, for the six flawed parks, the
manager who leaves the fix undone and the one who does it alone. That is 4,292 plays, about two hours
at `-j 8`. The summary goes to `test/baselines/balance-stats.json`; `test/balance-stats.test.mjs`
holds it to the targets in the default run (no play, a few seconds) and plays it all again with
`BALANCE_STATS=1`. `PLAY_ALL=1` of `balance-scenarios` and `manage-balance` replays the own draw and
layouts 1 to 6 and checks that each play is the one the statistics recorded (state hash and outcome),
so a sim change that leaves them stale fails there.

Targets (`TARGET` in `tools/balance-stats.mjs`): the manager wins at least 95 % of the layouts, the
untouched park, the manager without the fix and the one with only the fix each lose at least 95 %;
sensible play wins the scenario's own draw, all four price variants and at least 90 % of the ten draws,
each win inside its EXPECT band, and neglect loses every draw; `BAND` holds the median manager margin;
no single ride or stall type is the top earner in more than half the winning plays; research brings an
invention every 24 to 45 days at normal funding. Three management scenarios are open below 95 %
(`TARGET.open`, held where they were measured).

Classic, ten draws (EXPECT in `test/balance-scenarios.test.mjs`):

| Scenario | Sensible play | Won plays reach | Price variants | Neglect |
| --- | --- | --- | --- | --- |
| `meadow` | 10 of 10 draws | over 2.46 to 2.947, rating +172 to +206 | 4 of 4 | unkept 10 of 10 lost |
| `heron` | 10 of 10 draws | over 1.521 to 1.812, rating +137 to +178 | 4 of 4 | unkept 10 of 10 lost, idle 10 of 10 lost |
| `pinewhistle` | 10 of 10 draws | over 1.183 to 1.316 | 4 of 4 | unkept 10 of 10 lost |
| `saltwind` | 10 of 10 draws | won after 0.313 to 0.563 of the months allowed | 4 of 4 | unkept 10 of 10 lost |
| `coppermesa` | 10 of 10 draws | won after 0.563 to 0.813 of the months allowed | 4 of 4 | unkept 10 of 10 lost |
| `ribbon` | 10 of 10 draws | won after 0.705 to 0.773 of the months allowed | 4 of 4 | unkept 10 of 10 lost, idle 10 of 10 lost |
| `rustgate` | 10 of 10 draws | won after 0.636 to 0.75 of the months allowed | 4 of 4 | unkept 10 of 10 lost, idle 10 of 10 lost |
| `foghorn` | 10 of 10 draws | over 1.068 to 1.549, rating +18 to +126 | 4 of 4 | unkept 10 of 10 lost |
| `cauldron` | 10 of 10 draws | won after 0.25 to 0.25 of the months allowed | 4 of 4; bank of two thirds 10 of 10 | unkept 10 of 10 lost |
| `frostfall` | 10 of 10 draws | won after 0.409 to 0.455 of the months allowed | 4 of 4 | unkept 10 of 10 lost |
| `lanterns` | 9 of 10 draws | over 1.092 to 1.302 | 4 of 4 | unkept 10 of 10 lost |
| `maple` | 10 of 10 draws | over 1.072 to 1.43, rating +45 to +85 | 4 of 4 | unkept 10 of 10 lost |
| `kingfisher` | 10 of 10 draws | over 1.232 to 1.396, rating +61 to +97 | 4 of 4 | unkept 10 of 10 lost, idle 10 of 10 lost |
| `rollingridge` | 10 of 10 draws | over 1.089 to 1.502 | 4 of 4 | unkept 10 of 10 lost |
| `sundial` | 10 of 10 draws | won after 0.188 to 0.188 of the months allowed | 4 of 4 | unkept 10 of 10 lost |
| `coralcay` | 10 of 10 draws | won after 0.469 to 0.688 of the months allowed | 4 of 4 | unkept 10 of 10 lost |
| `ironwood` | 10 of 10 draws | won after 0.705 to 0.818 of the months allowed | 4 of 4 | unkept 10 of 10 lost, idle 10 of 10 lost |
| `emerald` | 10 of 10 draws | over 1.331 to 1.617, rating +22 to +86 | 4 of 4 | unkept 10 of 10 lost |

The `lanterns` draw that lost ($28,974) is the expert sitting on $20,000 to $31,000 of cash with
the loan unpaid from month 21 to 45, so no landmark is built: a rule of the scripted player (it
repays only above four reserves), not of the sim.

Management, 100 layouts (`BAND` in `test/manage-balance.test.mjs`):

| Scenario | Manager wins | Margin p05 / median | Untouched loses | Without the fix / fix alone lose |
| --- | --- | --- | --- | --- |
| `marigold` | 96 % | 1.069 / 2.436 | 100 % | - |
| `lullaby` | 98 % | 1.308 / 1.697 | 100 % | - |
| `brassanchor` | 99 % | 1.969 / 1.969 | 100 % | - |
| `timberline` | 98 % | 1.06 / 1.2 | 100 % | - |
| `grubby` | 96 % | 1.156 / 1.688 | 100 % | - |
| `borrowedcrown` | 97 % | 1.227 / 1.455 | 100 % | - |
| `colossus` | 100 % | 1.5 / 1.6 | 100 % | - |
| `gullwing` | 69 % | 0.253 / 1.227 | 100 % | 98 % / 100 % |
| `willowmere` | 96 % | 1.056 / 1.181 | 100 % | 99 % / 100 % |
| `driftwood` | 78 % | 0.253 / 1.13 | 100 % | 97 % / 100 % |
| `thistledown` | 96 % | 1.051 / 1.158 | 100 % | 100 % / 100 % |
| `highcrest` | 95 % | 1.04 / 1.449 | 100 % | 100 % / 98 % |
| `goldspire` | 82 % | 0 / 1.247 | 100 % | 100 % / 100 % |

Open: `gullwing`, `driftwood` and `goldspire` (`s5-bal-open`). Two manager rules came in at stage 5:
guards hired against the repair bill of smashed furniture (the money spirals of five scenarios were
vandalism repairs of $4,000 to $13,000 a year with no guard on the payroll), and the park value of a
`goals` objective read for the settling half of a repay goal.

Dominance (`node tools/money.mjs --dominance`, over the 1,379 winning plays of the manager and of
sensible play): the single ride or stall that took most was a burger bar in 19 % of them, a drop tower
in 17 %, a noodle bar in 12 %. Counted by type, all of a park's burger bars together are on top in
91 % of the plays with about a fifth of the takings: every park has two to five of them, the dearest
meal of the first tier.

Research pace at normal funding with every field on: 29.1 to 30.9 days per invention in all 29
scenarios with research (`test/balance-stats.test.mjs`, live). In the plays, at the funding the
player chose: 29 to 34 days in 20 of them, 38 to 48 in `coppermesa`, `frostfall`, `highcrest` and
`borrowedcrown`, and 62 to 149 where it switches fields or research off for money (`cauldron`,
`sundial`, `brassanchor`, `grubby`, `driftwood`).

### 9.1 v1.0: the final fixer's changes

The tables above are V-BALANCE's. The final verification of the release changed what they rest on
(`docs/fusion-ports.md` `s5-scenery-value`, `s5-borrowedcrown`, `s5-bal-heldout`,
`s5-bal-dominance`):

- Scenery adds its sale price to the park value, phased in over a month (before: its full price at
  once). Three targets were set again in the new unit: `lanterns` $50,000 (sensible 9 of 10 draws,
  won plays over 1.037 to 1.289), `highcrest` $9,500 (manager 95 %, margin p50 1.596), `goldspire`
  $20,000 (83 %, open). `borrowedcrown` asks for $8,000 (96 %, p50 1.455): at $4,000 a day-1 sale
  of two rides repaid the loan and won. Every other row above holds in the re-recorded statistics.
- Held-out layouts 101-200 (manager only): grubby 91 %, highcrest 92 %, willowmere 94 %, gullwing
  60 %, driftwood 77 %, goldspire 83 %, the other seven 97 to 100 %. Grubby and highcrest are open
  with the three of `s5-bal-open`: 8 of 13 management scenarios reach 95 % over 200 layouts.
- Dominance per group: classic, a single pirate ship is the top earner in 63 % of 179 winning plays
  and the burger bar by type in 70 %; management, burger bar by type 94 % of 1,200 (single: drop
  tower 20 %). PLAN 5.1's target is missed in both groups: open.
- `test/exploits.test.mjs` plays the shortcuts the verification found (day-1 sell-off and repay,
  repaying from the first takings, scenery on credit in the deadline month): none wins.

### 9.2 v1.0: the five management scenarios retuned

The five open scenarios of 9.1 were retuned on layouts 1-200 and checked on 201-300
(`docs/fusion-ports.md` `s5-bal-five`); the statistics hold them over layouts 1-200 (`LAYOUTS` in
`tools/balance-stats.mjs`), the other eight over 1-100 as before.

| Scenario | Changed | Manager, 1-200 (was) | 201-300 | Untouched / without the fix / fix alone win, 1-200 |
| --- | --- | --- | --- | --- |
| `gullwing` | lush; profit $1,400 a month as a three-month mean (was $1,000 in the last month) | 97 % (64.5) | 96 % | 0 / 3 / 0 % |
| `grubby` | lush | 100 % (93.5) | 100 % | 0 % / - / - |
| `highcrest` | lush; park value $16,000 ($9,500) | 97.5 % (93.5) | 97 % | 0 / 0 / 2.5 % |
| `goldspire` | a $20,000 loan ($45,000); park value $19,000 ($20,000) | 99 % (83) | 99 % | 0 / 0 / 0 % |
| `driftwood` | $20,000, no loan ($8,000 and $6,000); no drink stall; shop profit $650 ($700), happiness 50 (54), park value $12,000 ($8,000) | 97 % (77.5) | **91 %** (without stalls wins 6 %): open | 0 / 3.5 / 0 % |

`monthlyProfit` of a `goals` objective is the mean of the last three complete months since v1.0
(section 7). Gullwing's single month swung by up to $2,600 in the same park, with a refurbishment
or a campaign paid at once; the mean alone lifted the manager from 64.5 to 73 % of layouts 1-200,
the lush promenade the rest.

