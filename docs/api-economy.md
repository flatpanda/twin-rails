# Economy, park, research, marketing, weather, awards: API

Files: `23-economy`, `24-parkmgmt`, `60-research`, `62-marketing`, `64-weather` (each `.js` + `.ui.js`), `66-awards.js`.
Tests: `node test/run.mjs economy research parkmgmt`. Money is integer cents. Everything below is sim-layer and deterministic unless marked UI.

## What other modules must do

| Module | Do this |
| --- | --- |
| guests | Each tick: `if (G.rng.chance(G.park.spawnRate())) spawn()`. On spawn: `guest.voucher = G.marketing.rollVoucher()`. At the gate: `G.park.payEntry(guest.voucher, where)` (books the income, returns cents paid); decide beforehand with `G.park.entryFee()` against `G.park.entranceValue()`. Keep `G.state.park.guests` up to date. Register rating inputs (below). When a guest leaves the park (or is turned away at a gate that leads nowhere): `G.park.noteVisit(score)`, his verdict 0..1. Money back at the gate: `G.park.refundEntry(cents)`. Favour `G.marketing.advertisedRide()`. Read `G.weather.get()`. |
| rides / shops | Nothing required: rating, demand, gate value and park value read `G.rides.list / statusOf / isAttraction / capacity / fairPrice / priceOf / valueOf / stats` and `G.shops.itemsOf / item`. `G.rides.rideValue` multiplies by `G.park.rideWorth()` (1.7 in a pay-per-ride park, else 1). Call `G.park.reportAccident(severity)` on a crash. Ticket prices for voucher holders: `G.marketing.ridePrice(rideId, price, voucher)`, `G.marketing.itemPrice(itemId, price, voucher)`; drop the voucher when `G.marketing.voucherUsedBy(voucher, 'ride' | 'item' | 'entry', id)`. `G.park.canChargeRides()` is false in gate-only parks. |
| paths, staff, scenery | Optional `G.park.provide(name, fn)` and `G.economy.provideValue(name, fn)`. Defaults already read `G.paths.litterLevel()` and `G.scenery.totals() / parkValue()`. |
| scenarios | Scenario fields below; `G.park.setObjective(fn)`; listen to `insolvent`; read `G.park.rating()`, `G.economy.parkValue() / companyValue()`, `G.state.research.done`, `G.awards.history()`. |
| build menus | `G.content.available(kind, id)` (delegates to `G.research.isAvailable`). Refresh on the `researchDone` event. |

## Rating inputs: `G.park.provide(name, fn)`

`provide('happiness', fn)` or `provide({ happiness: fn, hungry: fn })`. `fn() -> number`; a throwing or non-finite provider falls back to the default. `G.park.input(name)`, `G.park.inputs()`, `G.park.inputNames()`.

| Name | Meaning | Default |
| --- | --- | --- |
| `guests` | guests in the park | `state.park.guests` |
| `happiness` | mean guest happiness 0..1 | 0.6 |
| `hungry` `thirsty` `needToilet` `sick` `lost` | COUNT of guests in that state | 0 |
| `litter` | 0 spotless .. 1 filthy | `G.paths.litterLevel()` or 0 |
| `scenery` | park-wide 0..1 | from `G.scenery.totals().value` or 0 |
| `rideCount` `rideVariety` `rideQuality` `rideCapacity` `rideBroken` | open rides (broken ones included), distinct types, mean excitement 0..10, riders per cycle summed, broken now | from `G.rides` |
| `ridePrices` | what the working rides ask against their fair price: 0 free, 1 fair, at most 1.5 | from `G.rides` |
| `reputation` | word of mouth 0..1, 0.6 = neutral | `G.park.wordOfMouth()` |
| `shopCount` `foodVariety` | open shops, distinct food/drink items on sale | from `G.rides` / `G.shops` |
| `accidents` | decaying accident score | `G.park.reportAccident` |
| `awards` | rating points from awards | `G.awards.ratingBonus()` |

Rating = 49 + rides (up to 350: variety, count, quality) + 330 x happiness + 140 x (1 - litter) + 70 x scenery + up to 60 for a lively crowd, minus penalties, plus awards; clamped 0..999. Penalties: 160 x the share of hungry guests, the same for thirsty ones, 220 x lost, 120 x toilet, 120 x sick; `min(120, 250 x rideBroken / rideCount)` (the share of the rides that is out of order, so one of four costs 62 and one of twenty 12); `min(300, 120 x accidents)`; and a bad name: `150 x (1 - reputation / 0.45)` below a word of mouth of 0.45 (a good name does not raise the rating). With few guests happiness blends towards 0.6. `G.park.computeRating(inputs)` is the pure formula; `targetRating()` is its value now; `G.state.park.rating` moves 20 % of the gap per day. The ride figures are cached per tick and dropped on every action and ride event, so they are right in a paused game too.

## G.park (additions to `22-park.js`; state `G.state.parkmgmt`)

```js
G.park.rating()  targetRating()  computeRating(i)  ratingParts([i]) -> {rating, lost: {part: points}}  ratingAdvice([i]) -> {part, points} | null
G.park.spawnRate() -> 0..0.6     // probability of one arrival this tick; 0 when closed; a trickle when full
G.park.targetGuests()            // guests the park draws now (recomputed 3x per day and on fee change)
G.park.demand() -> { target, base, factors: {rating, price, marketing, weather, awards, age, word}, inputs }
G.park.computeDemand(i)          // pure; i = {rating, rideCount, rideVariety, rideCapacity, rideBroken, shopCount, fee, value,
                                 //            word, marketing, weather, awards, ageMonths, freeEntry, cap}
G.park.entryFee()                // cents asked at the gate (0 in pay-per-ride parks)
G.park.setEntryFee({ fee })      // action; 0..G.park.MAX_FEE; 'park.err.freeEntry' in pay-per-ride parks
G.park.entranceValue()           // cents a visit is worth to a typical guest
G.park.computeEntranceValue(i)   // pure; i = {rideCount, rideBroken, rideVariety, rideQuality, ridePrices, scenery, rating}
G.park.payEntry(voucher, where) -> cents paid   // applies vouchers, books 'admission', counts the admission
G.park.refundEntry(cents) -> cents              // money back at the gate: comes off 'admission' and stats().admissionIncome
G.park.noteVisit(score, weight = 1)             // a departing guest's verdict 0 (never again) .. 1 (wonderful)
G.park.wordOfMouth() -> 0..1                    // running mean of the verdicts; WORD_NEUTRAL = 0.6
G.park.rideWorth() -> 1 | 1.7                   // factor on G.rides.rideValue: 1.7 where entry must be free
G.park.pricing() -> 'both' | 'gate' | 'rides'   canChargeEntry()   canChargeRides()
G.park.reportAccident(severity = 1)   daysSinceAccident() -> days | -1
G.park.stats() -> { admissions, admissionIncome, peakGuests }
G.park.history() -> { rating: [], guests: [] }   // daily samples, 200 kept
G.park.ageMonths()               // months since the park opened; a generated park (docs/api-scenarios.md, section 6)
                                 // starts with `state.parkmgmt.age0` months behind it
G.park.setObjective(fn)   objective()
G.park.openWindow(tab)    // UI: overview rating guests admission stats objective awards
```

Demand: `base = 11 + 0.83 x rideCapacity + 8.25 x rideVariety + 4.5 x rideCount + 2.25 x shopCount`, where only working rides count (`rideBroken` of the `rideCount` are out of order; capacity and variety shrink by the same share), times the factors, capped by `guestCap`. The base is what the park draws at a rating of about 650.

| Factor | Value |
| --- | --- |
| `rating` | `0.2 + 1.467 x (rating / 999)^1.4`: 0.47 at 300, 0.76 at 500, 1 at 650, 1.27 at 800, 1.67 at 999 |
| `price` | `r = fee / value`; 1.3 at free entry, 0.9 at `r = 1`, then `0.25 + 0.65 x exp(-1.6 (r - 1))`; 1.1 in a pay-per-ride park |
| `word` | word of mouth `w`: `0.25 + 0.75 x w / 0.6` below neutral (0.25 when nobody has a good word), `1 + 0.3 x (w - 0.6) / 0.4` above (1.3 at most) |
| `age` | `0.7 + 0.3 x (1 - exp(-months / 8))` |
| `marketing` `awards` | `G.marketing.demandBoost()`, `G.awards.demandFactor()` |
| `weather` | the weather of the last three weeks: a running mean of `G.weather.demandFactor()` (`state.parkmgmt.wx`, time constant 20 days, stepped with the target three times a day). One storm does not empty a park, a wet month does |

An overpriced park still gets a trickle of arrivals: the guests module lets a guest refuse at the gate when the fee is above `entranceValue() x personal tolerance` (0.8..1.4). Arrivals aim at `state.parkmgmt.pull`, not at the target of the hour: what is built (`base`) and marketing count at once, the standing (rating, price, weather, awards, age, word of mouth) as a running mean over thirty days (`state.parkmgmt.name`; faster while the park is under sixty days old). `spawnRate = min(0.6, 0.0015 + max(0.3 x pull, 3.6 x (pull - guests)) / visit)`, `visit` being the mean stay of the guests' config in ticks: a park settles at about four fifths of its draw, and one at or above its draw still gets a trickle of arrivals. The gate value and the ride prices are those of a fine day, and rides out of order count as a ten-day mean, so a shower or one afternoon's breakdown does not move the draw.

Word of mouth: `noteVisit` moves the running mean one thirtieth of the way to the verdict (`weight` thirtieths), so about thirty departures turn it round; in a park of more than 150 guests the step is one in `guests / 5`, so that at any size it is the talk of about three weeks (thirty guests leave a 1000-guest park in an afternoon, and its name, its demand and the next wave of arrivals turned with them). Every day it drifts 1 % back towards 0.6, half way in ten weeks. The guests module sends: happiness at leaving mapped to 0..1 (25 = 0, 85 = 1); that times the share of the visit he had when the park closed on him; 0 for a guest who was lost or turned away at a gate with no path behind it.

Gate value: `(300 + rides x (1 - 0.75 x ridePrices) + 500 x scenery) x (0.6 + 0.5 x rating / 999)` with `rides = 8 x (1 - exp(-working / 8)) x 400 x (0.5 + rideQuality / 10) + 80 x rideVariety x working / rideCount`, `working = rideCount - rideBroken`, `ridePrices` clamped to 0..1 and taken as 0 where rides may not charge. Each further ride adds less (4 count as 3.1, 13 as 6.4, 27 as 7.7, never more than 8): nobody gets round thirty rides in a visit, and what a guest spends on ride tickets does not grow with the park either; a bigger park earns more by drawing more guests. Rides at their fair price leave a quarter of what they would add to the gate if they were free; an empty park is worth about $2.40. The three pricing models are balanced to take about the same from a guest: a dear gate with free rides, a cheap gate with ride tickets, or tickets alone at 1.7 times the plain ride value. A park of 15 rides and 350 guests takes about $2,400 a month (40 % at the gate, 36 % on rides, 25 % at stalls) and keeps a little under half.

Objective provider (scenario module): `fn() -> null | { status: 'active' | 'won' | 'lost', title: {key, params}, lines: [{ key, params, done, progress /* 0..1, optional */ }], deadline: {key, params} }`. The park window's objective tab renders it live.

## G.economy (state `G.state.economy`)

```js
G.economy.loan()  maxLoan()  rate() /* % a year */  weeklyInterest(loan?)  LOAN_STEP /* $1,000 */
G.economy.borrow({ amount })  repay({ amount })  setLoan({ amount })     // actions; never touch the ledger
G.economy.setTerms({ maxLoan, rate, loan })                             // scenario scripts
G.economy.provideValue(name, fn)     // fn() -> cents; 'rides' / 'scenery' replace the built-in readers
G.economy.parkValue()  valueParts()  companyValue() /* park value + cash - loan */
G.economy.assetValue(ride)           // cents one ride or stall adds to the park value now
G.economy.lastWeekProfit()  weekProfit()   // operating: everything except construction, landscaping, land
G.economy.history() -> { cash: [], park: [], company: [], profit: [] }  // weekly samples, 120 kept
G.economy.debtWeeks()  isInsolvent()
G.economy.outlook() -> { y, m, income, costs, net, short, months } | null   // the last complete month
G.economy.openWindow(tab)   // UI: summary ledger graphs earners
```

The finance window (UI). Ledger: four months side by side and the total of the game year the newest month shown belongs to ("this year so far" on the first page); the arrows page four months a step through every month `G.finance` keeps (48). Earners: the five best and the five worst of rides and shops together by profit a month at the recent rate (`G.rides.stats(r).profitPerHour`), or the whole ranking; a click on a line goes to the ride and opens its window. A park of fewer than ten shares the lines out so that none shows twice.

Park value = scenery (`G.scenery.parkValue()`) + every ride and stall in service + what other modules provide; cached for one game day and dropped on every action. A ride or stall counts only once it has had a customer (`G.rides.stats(r).customers > 0`), and then with `G.rides.valueOf(r)` (75 % of its cost when new, falling to 20 % over four years) phased in linearly over its first 7 days. A ride without huts, a ride that never opened and a ride bought on the last day of a scenario to be sold the next morning add nothing; a pre-built scenario park starts at a ride value of 0 until its first riders. What demolishing pays back is a separate rule of the rides module (`G.rides.refund`, `docs/api-rides.md` section 1): the whole price until the first customer, the depreciated worth after, and the depreciated worth from day one for what a scenario set up.

Interest is charged every 7 days: `round(loan x rate% x 7 / 360)`, category `interest`. A week that ends with negative cash counts towards insolvency (news at week 1, every 4th week and the last two); after `bankruptWeeks` (12) in a row the event `insolvent {weeks}` fires once and `isInsolvent()` stays true until cash is positive at a week end. Nothing else happens: the scenario module decides whether that loses the game.

## G.research (state `G.state.research`)

```js
G.research.isAvailable(kind, id)
G.research.setFunding({ level: 0..3 })   funding()   monthlyCost(level?)   // $0 / 50 / 100 / 200 a month, charged daily
G.research.projectSize(category)           // work against a flat ride: scenery 0.4, shop 0.6, gentle / thrill 1, coaster / water / transport 1.3
G.research.setPriority({ category, on })   priority(category)   CATEGORIES
G.research.setAllUnlocked({ on })          // sandbox games only
G.research.current() -> { key, kind, id, def, category, tier, stage: 0..2, progress: 0..1 } | null
G.research.eta() -> days | -1    last()    known()    pending()    // entries {key, kind, id, def, category, tier}
G.research.pace(level?) -> days | -1       // what the average pending invention of the switched-on fields takes at that funding
G.research.etaAll() -> days | -1           // until everything pending in the switched-on fields is invented, at the current funding
G.research.unlock(kind, id, silent)        // scripts
G.research.openWindow(tab)                 // UI: now lists
```

Pool = every `G.content` def with `research.tier >= 1`, tier ascending; within a tier a seeded shuffle (stable for a seed, independent of registration order) arranged by class in the pattern a, a, c, a, b, c: a = flat rides and stalls (gentle, thrill, shop), b = tracked ride types (coaster, water, transport), c = scenery and paths; a class that has run out passes its turn. No research field or tier 0 = always available. One invention is 3 stages x 1000 points; funding buys 40 / 70 / 115 points a day (+-20 %) divided by the project's size, so at normal funding scenery takes about 17 days, a stall 26, a flat ride 43 and a tracked ride type 56: one invention a month on average, the first flat ride within six weeks. The daily charge is in whole cents with the remainder carried: a month costs exactly `monthlyCost()`. The next project is the first pool item whose category is switched on. Completion posts `research` news and emits `researchDone {kind, id, category}`. Content added to the build later joins the pool when a save loads.

Pace, measured on the catalogue of 57 inventions (22 flat rides and stalls, 6 tracked ride types, 29 pieces of scenery; `test/research.test.mjs` runs it and fails outside 24 to 45 days a piece at normal funding or beyond four years at full funding, so a catalogue that grows a lot has to be met with the rates):

| Funding | A month | Mean days per invention | First flat ride | Inventions in year 1 / 2 / 3 / 4 | Whole catalogue |
| --- | --- | --- | --- | --- | --- |
| low | $50 | 48.7 | day 78 | 6 / 12 / 21 / 27 | 7.7 years |
| normal | $100 | 27.7 | day 43 | 10 / 24 / 36 / 49 | 4.4 years |
| full | $200 | 16.9 | day 27 | 20 / 39 / 57 | 2.7 years |

The first scenario (20 months, 57 to invent) sees 9, 19 and 31 inventions at the three levels. The window shows the expected date of the project under way, how often something new comes at the chosen funding (`pace`) and the month by which the chosen fields will be through (`etaAll`); both are held to what happens by the test (within 6 %).

## G.marketing (state `G.state.marketing`)

```js
G.marketing.start({ type, weeks: 1..8, target })   // action, category 'marketing'; one campaign per type
G.marketing.active() -> [{ type, target, weeks, startDay, endDay, cost }]   campaign(type)  isActive(type)  daysLeft(c)
G.marketing.demandBoost()        // product of the running boosts, max 2.2
G.marketing.rollVoucher() -> null | { type, target }     // once per arriving guest; uses G.rng
G.marketing.entryPrice(fee, voucher)  ridePrice(rideId, price, voucher)  itemPrice(itemId, price, voucher)
G.marketing.voucherUsedBy(voucher, 'entry' | 'ride' | 'item', id)   advertisedRide() -> rideId | null
G.marketing.TYPES  ORDER  weeklyCost(type)  openWindow() /* UI */
```

| type | $ / week | demand | voucher share | target |
| --- | --- | --- | --- | --- |
| `parkFree` free entry | 90 | x1.25 | 35 % | |
| `parkHalf` half-price entry | 60 | x1.15 | 45 % | |
| `rideFree` one free ride | 50 | x1.10 | 40 % | ride id |
| `foodFree` one free food / drink | 40 | x1.08 | 40 % | shop item id |
| `adPark` | 200 | x1.35 | | |
| `adRide` | 120 | x1.18 | | ride id |

What a campaign is worth in a big park is measured under "Late-game money" below: park advertising pays a little, the whole stack loses money.

A campaign runs exactly `weeks x 7` days from the day it starts; ending posts news and emits `campaignEnded`. A ride target must be an attraction (`G.rides.isAttraction`): a stall or an id that is no ride fails with `mkt.err.needRide`. When the ride of a campaign is removed the campaign ends at once (news `mkt.news.rideGone`, event `campaignEnded`); the weeks paid for are not refunded. Prices are set against what a park takes, about $7 a month from each guest in it: park advertising starts to pay at around 350 guests.

## G.weather (state `G.state.weather`)

```js
G.weather.get() -> { kind: 'sunny' | 'fair' | 'cloudy' | 'rain' | 'storm', rain: 0..1, temp /* C */, cloud: 0..1, climate, fixed }
G.weather.isRaining()   forecast(days)   demandFactor()   // 0.55 storm .. 1.08 sunny, less when cold or very hot
G.weather.demandOf(reading)             // the same for any reading {kind, rain, temp}
G.weather.outlook(n = 5) -> [{ days, day, month, year, kind, rain, cloud, temp, high, demand }]   // tomorrow first, at most 14
G.weather.advice(outlook?) -> { kind: 'storm' | 'wet' | 'showers' | 'hot' | 'cold' | 'fine' | 'dull', at, demand }
G.weather.at(day, climate, seed)        // pure model
G.weather.setFixed(kind | null)   setClimate('temperate' | 'warm' | 'dry' | 'wet' | 'cold')
G.weather.openWindow()                  // UI: now, five days, what it means
```

A pure function of seed, climate and time (value noise; no `G.rng` use), refreshed every 5 ticks; emits `weatherChanged` when the kind changes. The UI half replaces the `weather` status item and drives `G.render.setAmbient` (tint, rain, lightning; "Weather effects" option).

Forecast. `outlook` reads each coming day at three hours (0.2, 0.5, 0.8 of the day) and names it after the wettest; `temp` is the mean, `high` the warmest reading, `demand` the mean of `demandOf`. Since the weather is a pure function of time the forecast is exact. `advice` turns an outlook into one verdict, first match wins: a storm (`at` = its day), rain on more than half of the days (`wet`), rain on any (`showers`, `at` = the first), 28 C or more (`hot`, `at` = the first such day), a mean under 10 C (`cold`), sun on more than half (`fine`), else `dull`; `demand` is the mean factor of the spell. A click on the weather item of the status bar opens the window: the weather now with today's effect on visitors, five day cells (date, icon, kind, mean temperature, effect on visitors) and the verdict as a sentence that names what the sim really does with such weather: open-air rides lose up to 35 % of their excitement in rain and covered ones gain 8 % (`G.rides` ratings), umbrellas are worth up to 2.5 times as much, ice cream and cold drinks gain with heat, coffee and noodles with cold (`G.shops.itemValue`), rain waters the gardens and heat dries them (`G.scenery`).

## G.awards (state `G.state.awards`)

```js
G.awards.active() -> [{ id, until }]   history() -> [{ id, day, month, year }]   get(id)   DEFS
G.awards.eligible()   grant(id)   demandFactor() /* 0.75..1.25 */   ratingBonus() /* -45..45 */
G.awards.register({ id, positive, test(i) })   // i = G.park.inputs() + {rating, fee, value, canChargeEntry, age, accidentFree}
```

Judged monthly: at most one positive and one negative award, each in force for 120 days and then kept on thirty days at a time for as long as the park still deserves it (+5 % / -7 % demand, +10 / -14 rating); once lost, not given again within 12 months. An award ends its opposite (tidiest and untidiest, best and worst value, safest and least safe, best and worst food, park of the year and most disappointing): the newer verdict stands. Strings `award.<id>.name` / `.desc`.

## Scenario fields (read in `init`)

```js
{ loan, maxLoan, interestRate /* % */, bankruptWeeks,           // economy (plus the engine's cash, noMoney)
  pricing: 'both' | 'gate' | 'rides', guestCap, entryFee,        // park
  research: { unlocked: ['ride:carousel'], researchable: [...], locked: [...], allUnlocked, funding, priorities: {thrill: false} },
  weather: { climate, fixed } }
```

`research.unlocked` are known from the start; `researchable`, when given, is the whole pool; `locked` are never available (even tier 0). Keys are `'kind:id'` or `{kind, id}`.

**Trouble seen coming.** `outlook()` reads the last complete month of the ledger: `income` (the income categories), `costs` (running costs plus wages), `net` (everything but construction, landscaping and land), `short` (`costs > income`), `months`, how long the cash lasts at that rate (`floor(cash / -net)`; null when the month made money, 0 without cash), and `warn` (`short`, and `months` is 12 or less: `E.WARN_MONTHS`). It is null without money (a sandbox park that plays without it) and before the first month has ended. When a month ends with `warn`, the economy module's `monthly` hook posts the news line `econ.news.costs` or `econ.news.costsMonths` with the figures (not after the opening month, which is spent building), the advisor shows the chip `costs` while `warn` holds (`docs/api-shell.md`; a new park with its starting capital and a rich park are short for a hundred months and more, and hear nothing), and the summary page of the finance window says "Last month lost $598: at this rate the cash lasts 6 months" whenever `net` is negative (in red when `warn` holds or the cash is gone). The staff window names the monthly wage of each job beside its Hire button (`55-staff.ui.js`). Tests: `test/outlook.test.mjs`, `tools/ui-late.mjs`.

## Late-game money (measured; critic gap 9)

`node tools/money.mjs --variants` builds the completeness critic's big park (a 96 x 96 plain, 14 flat rides, 8 of the built-in track designs, 32 stalls and facilities, 19 staff, a $15 gate plus ride tickets, everything free and unlocked) and plays it for 24 months from $10,000. Figures of 2026-11-16, while guests, rides and staff were still being changed by the same stage (run it again before tuning):

| Run | Cash after 24 months | A month | Income a month | Costs a month | Margin |
| --- | --- | --- | --- | --- | --- |
| plain | $58,614 | +$2,026 | $4,685 (gate 2,207, ride tickets 1,274, stalls 1,204) | $2,659 | 43 % |
| park advertising all the time ($800 a month) | $63,921 | +$2,247 | $5,824 | $3,578 | 39 % |
| every campaign all the time ($2,240 a month) | $21,393 | +$475 | $5,704 | $5,229 | 8 % |
| the bank's $30,000 at 6 %, never repaid | $85,044 (30,000 of it borrowed) | +$1,876 without the loan | $4,685 | $2,808 | 40 % |
| research at full funding | $53,814 | +$1,826 | $4,685 | $2,859 | 39 % |

In the plain run: 533 guests on average, each worth $8.80 a month; running costs take 26 % of the income ($22 a month for a ride or stall), wages 24 % ($59 a member of staff), stock 7 %. The same park stood at $138,149 after 24 months in the critic's snapshot and at $63,585 on the morning of that day.

What follows for the files of this module:

* **Marketing prices stand.** Park advertising returns its cost and a little more at 530 to 670 guests ($5,307 on $19,200 in two years, a quarter on top); below about 350 guests it loses. All six campaigns together lose $37,000 in two years: the free-entry vouchers take the gate from a third of the arrivals and the park cannot serve 900 guests, so the rating falls. Nothing here lets a large park print money.
* **The loan is cheap and small.** $150 a month for the sandbox limit of $30,000, 7 % of this park's monthly surplus; scenario limits are $8,000 to $35,000 at 5 to 9 %. Doubling every rate would cost a park at its limit $150 to $260 more a month: noticeable in a tier 3 scenario that is won on credit (cauldron), nothing for a rich park, which has no loan. Not changed.
* **Research is a small, finite sink:** at most $200 a month for the 2.7 years the catalogue lasts, 4 % of this park's income.
* **The surplus is operating margin**, and its levers are outside this module: running costs and wages against ticket and stall income. To halve the monthly surplus of this park, costs have to rise by about $1,000 a month: running costs times 1.85 (they are $1,200 now), or the critic's proposals (running costs that grow with a ride's age, dearer track pieces, land that gets dearer with the area owned). A charge on park value would be the lever inside this module (`23-economy.js`, weekly, a new ledger category): 2 % of the park value a month is $420 to $600 here, and $250 to $860 for the parks two of the scenario plays end with (`pinewhistle` $12,700, `lanterns` $43,200; `docs/api-scenarios.md`, section 4), so it moves every play and belongs to the stage that replays them. Not added.

**What there is to buy late (stage 6).** Two sinks a player chooses, neither changes a park that does not buy them: ride upgrades (`G.rides.upgrade`, `docs/api-rides.md` section 9; $526 to $910 each for a carousel, three a ride) and landmarks (`docs/api-terrain-scenery.md`; $4,800, $8,500 and $14,000, $27,300 for one of each: about fourteen months of the surplus of the park in the table above). Not measured: how a scripted big park fares when it buys them; the scripted players of the scenario replay buy neither.

## Events, UI

Events: `loanChanged (loan)`, `insolvent ({weeks})`, `researchDone ({kind, id, category} | null)`, `campaignStarted (c)`, `campaignEnded (c)`, `weatherChanged (weather)`, `award ({id, positive})`.

Toolbar (group `manage`): `park` 10 (key K), `finance` 20 (F), `research` 50 (I), `marketing` 60 (M); research and marketing take the first free key of a short candidate list. Status bar: `cash`, `guests`, `rating`, `weather` are replaced (click opens the window: finances, the guest list, the park window, the weather forecast); the guests module may re-add `guests`.

## Stage 6 additions (guests track, documented by the integration)

* **`G.park.visitLength()`** is the length of a visit in ticks as measured: the running mean of
  what the guests who went home of late stayed (`parkmgmt.stay`), kept within bounds of the
  planned visit of the guests' config; arrivals go by it (`spawnRate`). **`G.park.noteStay(ticks)`**
  is how the guests module reports a visit that ran its course (not one cut short by the park
  closing or a lost guest).
* **`FIRST_RIDES`** (`24-parkmgmt.js`, 40): the first few rides of a park draw more than the tenth
  does: `FIRST_RIDES * (1 - exp(-rides / 2))` guests on top of the base, +16 for one ride, +31 for
  three. A park of three rides drew 45 guests before and could not pay two staff.
* **A `guests` objective** is judged on `G.objectives.guestsAvg()` and `ratingAvg()`: the means of
  the last thirty daily samples of `G.park.history().guests` and `.rating` (`docs/api-scenarios.md`).
* **What holds the rating down.** `G.park.ratingParts()` takes the rating sum apart into the points
  each part costs now (`tidy`, `hungry`, `thirsty`, `toilet`, `lost`, `sick`, `broken`, `vandalism`,
  `accidents`, `name`) or could still add (`scenery`, `rides`, `mood`). `ratingAdvice()` picks one for
  the player: the costliest thing that is wrong now when it costs 20 points or more, else `rides`
  (150 points or more to gain), `scenery` (35), `rides` (100), else null. The advisor chip `rating`
  and the last line of the Park rating tab show it.

## Fusion wave 2A additions (G-ECON)

* **Track features** (content kind `feature`, class `c`, `SIZE.feature`
  0.6, research module version 2): `G.research.hasFeature(fid)` (true when
  always on, without a research state, for an unknown id, for an invented
  feature or one an available ride type grants), `featuresOf(typeId)` (what
  a type grants: its `track.special` pieces and their prerequisites),
  `ALWAYS_FEATURES`. Scenario fields `features: [fid]` (absent: every
  feature from the start) and `researchFocus: <category>` (picked first 65 %
  of the time, at most one tier ahead), at the top level or inside
  `research`; `G.research.focus()`.
* **Reveal.** `G.research.reveal(entry?)` -> `'none'` (under 20 %),
  `'category'` (under 75 %) or `'name'`.
* **Awards.** `coasterCrown`, `staffPride`, `restroomStar`, `splashCup`,
  `drawingBoard` (reads `ride.tk.src`), `paintBox`, `gentleGrove`; their
  inputs come from `G.awards.counts()`, which counts only rides guests
  have ridden. `splashCup`, `paintBox` and `gentleGrove` also need 100
  guests in the park.
* **`G.economy.shopProfit(rec?)`**: shop sales less stock cost in a ledger
  month (default the last complete one).
* **Rating part `grass`**: 1 point per 8 long-grass tiles
  (`G.grass.untidy()`), at most 60; inert while fusion flag `grass` is off.
