# Progress

Status on 2026-12-02: the release of Twin Rails Park Tycoon, version
1.0.0, stages 1 to 5 of `docs/fusion/PLAN.md` on `main`. `index.html` is
the release build of the last source commit (about 2.7 MB against the
3.2 MB budget). The final PLAN 5.7 run
(end of this file) left five management scenarios below the manager's
95 %, the dominance target and the frame budget against the stage-1
build open. The owner waived the last two for v1.0 (2026-12-02); the five
scenarios were retuned (section "The v1.0 balance fix" at the end).
The owner then accepted for v1.0 (2026-12-02) Driftwood's miss on the
held-out layouts (weak spot 1) and deferred a park-value exploit found
after the fix (weak spot 2); neither blocks `v1.0.0`.

What the release is and how to play it: [README.md](README.md). Every item
taken from Lift Hill Tycoon, with its conversion, measured effect and
status: `docs/fusion-ports.md`. Every content id the fusion added:
`docs/fusion-catalogue.md`.

## The stages

| Stage | What it did |
| --- | --- |
| 1 Foundation | Skyrail Park Tycoon (game B) as the base, renamed Twin Rails; fusion flags (`G.fusion`), the baseline recorder (`tools/baseline.mjs`), the originality and content tests, the port ledger and catalogue |
| 2 Gameplay | From Lift Hill Tycoon (game A), re-implemented in B's units: ten flat rides with modes, three shops, eleven breakdown kinds, brake-failure risk, boosters, the substepped train physics and rating terms (flag `physics2`), track-feature research, five tracked types (stand-up, inverted, swinging coasters, ghost train, chairlift) with ten layouts, go-kart races, construction rights, three map styles, park flaws, lawns and mowing (flag `grass`), costumes, more thoughts and warnings, awards, the `goals` objective; seven Far Country scenarios and six management parks with problems |
| 3 Presentation | Animated water, the park fence, height marks on built things, the person kit (poses, items, costumes), tree species, themed sets and wall styles, live ride telemetry and previews, CJK spacing, metric and imperial units, save thumbnails, the waltz and ride sounds |
| 4 Skins | The art-skin seam (`G.skins`) and the shell-skin seam (`G.shellSkin`); the classic art skin (A's terrain, people, scenery, rides, track) and the classic shell; skin options with three presets; skin coverage, switch and matrix tools; the WebGL2 3D spike (dev only) |
| 5 Tuning and verification | Carry-overs (three more layouts, `physics2` on, the remaining classic art), balance over draws and layouts, performance, three browsers, i18n read-through, originality review, this release |

## Stage 5 results

| Track (PLAN) | Result | Where |
| --- | --- | --- |
| V-BALANCE (5.1) | Classic: sensible play wins every scenario's own draw and all four price variants, and 179 of 180 sim draws (lanterns 9 of 10); neglect loses all draws everywhere. Management, layouts 1-100: the manager wins 95 to 100 % in 10 of 13 scenarios; the untouched park, the park without its fix and the fix alone lose 97 to 100 %. On the held-out layouts 101-200 grubby, highcrest and willowmere fell to 91 to 94 %: over 200 layouts 8 of 13 reached 95 %. v1.0 balance fix (`s5-bal-five`): gullwing, driftwood, goldspire, grubby and highcrest retuned and recorded over layouts 1-200 (97 to 100 %); on 201-300 96 to 100 % but driftwood 91 %: **accepted by the owner for v1.0**; a park-value exploit deferred (item 2). Dominance per group: missed, **waived by the owner for v1.0** (item 3). Research 29 to 31 days per invention at normal funding (target 24 to 45). `test/baselines/release.json` re-recorded at v1.0 | `docs/api-scenarios.md` sections 9 and 9.1; ledger `s5-bal-*`, `s5-scenery-value`, `s5-bal-five` |
| V-PERF (5.2) | Sim 0.215-0.24 / 0.43-0.50 / 0.028-0.031 ms per tick (budgets 0.30 / 0.55 / 0.03, now asserted by `test/perf-budget.test.mjs`); `classic` +8.5 / +19 % on `flat` (25); worst frame after a rotation 11.9 ms (50). Frame in `flat` against the stage-1 build, with every flat ride now in the scene: +19 % (budget +15 %): missed, **waived by the owner for v1.0** | ARCHITECTURE 14.1; ledger `s5-final-perf` |
| V-BROWSER (5.3) | `tools/check.mjs` and every browser script in Chromium, Firefox and WebKit, both languages, both presets; monkey 10 minutes per engine; boot with storage denied, read-only, offline `file://`: all pass after three game fixes (WebKit left the page on Backspace; a classic lake jet sprayed on a drained bed; classic supports missing from a tally) | ledger `s5-v-browser` |
| V-I18N (5.4) | 429 strings of the fusion read through for tone and the glossary; CJK spacing checked by test; three glued texts given templates | ledger `s5-v-i18n`, `docs/glossary.md` |
| V-ORIGINALITY (5.5) | Every new name reviewed; the steel coaster renamed Steel Whirlwind (its old name was a commercial name cut short); the built file carries A's MIT notice | ledger `s5-v-originality`, `LICENSES.md` |
| V-RELEASE (5.6) | README, ARCHITECTURE (skins, new modules, contracts, flags), `docs/api-skins.md`, the 28 new scenery pieces in `docs/api-terrain-scenery.md`, a status on every ledger row, this file, the release build | ledger `s5-v-release` |

The headless suite: `node test/run.mjs -j 8`, 88 checks (87 files and the
load check), all pass on the release commit; the long runs and the
browser checks of the final PLAN 5.7 run are at the end of this file.

## Known weak spots

Listed so that nobody mistakes the green suite for more than it is.

1. **Driftwood Boardwalk on the held-out layouts (accepted by the owner
   for v1.0, 2026-12-02; not retuned).** The five management
   scenarios that missed 95 % at the PLAN 5.7 run were retuned on layouts
   1-200 (`s5-bal-five`): the manager now wins Gullwing 97 %, Grubby 100 %,
   Highcrest 97.5 %, Goldspire 99 % and Driftwood 97 % there, and 96, 100,
   97, 99 and **91 %** on the held-out layouts 201-300, where a Driftwood
   park that builds no stall also wins 6 %. Driftwood's targets sit on
   the line between the manager's weakest parks and the strongest parks
   without stalls; no target set over all 300 layouts gives more than
   93 % against 4 %. Four of the five changes are to the parks
   themselves (lush scenery, Driftwood's missing drink stall) and to the
   money (Goldspire's loan, Driftwood's start), not only to targets.
2. **Park value bought in the deadline month (deferred by the owner for
   v1.0, 2026-12-02).** A park left alone that spends its own cash (no
   loan) on the dearest scenery in its deadline month lifts the park
   value past the target. Probed on the v1.0 source: Highcrest is won on
   13 of 21 layouts (introduced by the lush retune of `s5-bal-five`),
   Goldspire on 9 of 9 (there before it) and Borrowed Crown on 2 of 4.
   `test/exploits.test.mjs` misses it: its scenery dump borrows the
   bank's limit first and runs on layout 1 only. Fix for later: leave
   scenery bought in the last N months out of the value (or phase it in
   over longer), then re-run every value scenario's statistics (ledger
   `s5-value-dump`).
3. **Dominance (accepted by the owner for v1.0, 2026-12-02).** Counted per group: in the classic plays a single
   pirate ship is the top earner in 63 % of the winning plays and the
   burger bar, by type, in 70 %; in the management plays the burger bar
   by type in 95 % (a single burger bar at most 21 %; 94 % and 20 %
   before the v1.0 balance fix). PLAN 5.1's
   target (at most half) is missed in both groups; the earlier "19 %"
   pooled the two groups. Held at the measured level
   (`TARGET.openDominance`); rebalancing the ship or the food stalls
   moves every band and was not done. The owner waived the target for
   v1.0: a known limit, not a blocker (PLAN 5.7, ledger
   `s5-bal-dominance`).
4. **Classic draws.** Lanterns loses one draw of ten: the scripted player
   sat on $20,000 to $31,000 with the loan unpaid and built no landmarks
   (a rule of the script). In the plays, research takes 38 to 48 days per
   invention in four scenarios at the funding the player chose, and
   Cauldron's own field settings give 47 days.
5. **The scripted players are not players.** Every target is set against
   scripts: the manager is a rule of thumb, the classic player builds no
   ride upgrades and no second pair of huts, and the coaster scenarios are
   won with built-in layouts. No scenario was played to its deadline by a
   person.
6. **Never heard, never touched.** The sound was measured, not listened
   to. All browser checks ran in Playwright's headless builds with
   synthesised mouse, key and touch events; no installed Chrome, Firefox
   or Safari window, no real trackpad or touch screen. "Private mode" was
   covered by denied and read-only storage, not by a browser's own
   private window.
7. **One machine.** Performance was measured on an Apple M4 Max only. The
   train sim sits at its budget (0.028 to 0.031 of 0.03 ms per tick, the
   cost of `physics2`'s substeps). The large-park frame in `flat` is 19 %
   over the stage-1 build (budget 15 %) since the perf scene builds all
   24 flat rides; not traced. The owner waived this budget for v1.0: a
   known limit, not a blocker (PLAN 5.7, ledger `s5-final-perf`). With uncapped frames (`--gpu`) every speed-4
   run showed one 200 to 230 ms gap at the month rollover, the autosave
   thumbnail waiting for the GPU; vsync-paced it takes 1 ms.
8. **Fusion features left off or out.** Flag `dupPrice` (A's lower advised
   price for a second ride of a type) is off: with it on the manager loses
   scenarios, and guests have no reason to prefer variety that would pay
   for it. Go-kart races are the operator's choice, not the default (as
   the default they cost the manager layouts and leave more guests
   unhappy). A's tall steel layout was not built (it pulled 4.8 g
   sideways once folded onto a plot). A's prompt and palette popovers and
   its 15 vehicle looks were not ported.
9. **Classic coverage.** Every ride, shop, scenery piece, car, track
   family and person has native classic art, but 64 of 342 entries still
   come from `flat`: palette and minimap colours, weather effects, four
   trackside structures, two terrain entries, two decorations, two path
   entries and one hut entry.
10. **3D.** Only the dev-only spike exists (`src/78-view3d.ui.js`: boxes
   over the sim). PLAN's optional stage 6 viewer is not started.
11. **Tooling.** Browser checks run in parallel write `.tmp/` save files
    of the same names and could collide; it did not happen in V-BROWSER,
    whose last round ran in sequence.
12. **Carried from Skyrail's list, not re-checked in stage 5.** About half
    the money a guest brings still goes home; trains of lines are slow, so
    a line wins over walking only through one tuned constant; ride
    upgrades and landmarks absorb less than a large park earns; a bent's
    post can cross the rails below it in some rotations and track over a
    footpath has no support; the lap estimate before a test run is 0.77 to
    1.15 times the measured lap; a ride may open with a hut on no path
    (it warns); path items are refused in tunnels and guests there are not
    sheltered from rain.
13. **Generated parks.** Rides in far corners now get a short cut from the
    street (`s5-parkgen-walk`), but on 5 of the 1,300 layouts of
    `MANAGE_SEEDS=100` one ride still has no riders after three months
    (the test allows one in a park of ten rides or more).

## The PLAN 5.7 run (final fixer, 2026-12-02)

The stage-5 verification of the release found two ways to win without
running the park (Borrowed Crown on day 2 by selling two rides and
repaying the loan; park-value goals bought with scenery on credit in
the deadline month) and several smaller faults. Fixed, each with a test:
scenery counts at its sale price, phased in over a month; Borrowed
Crown asks for $8,000; Thousand Lanterns, Highcrest and Goldspire were
retargeted in the new unit; the research window no longer says
"nothing left" before its first pick; version 1.0.0; the Chinese save
messages tell the two source games apart; two shared English names;
the sim budgets are asserted; the perf scene builds every ride
(`docs/fusion-ports.md` rows `s5-scenery-value` to `s5-final-fixes`).

Then, on the release build of the final source:

| Check | Result |
| --- | --- |
| `node test/run.mjs -j 8` | 88 of 88 pass |
| `PLAY_ALL=1` balance-scenarios, manage-balance, exploits | pass (1,077, 788, 49 asserts) |
| `tools/balance-stats.mjs --write` (4,292 plays) and the held-out manager on layouts 101-200 | every target met or held open; open: five management scenarios, dominance |
| `tools/check.mjs` chromium, webkit, firefox, one at a time | all pass (webkit and firefox on the source before the three retargets, which change only objective numbers) |
| PLAN 5.2 budgets | sim, classic against flat, rotation, size met; flat frame against stage 1 +19 % (15): open |
| `tools/baseline.mjs --diff release` | 396 deltas, all values, hashes and verdicts of this round's balance changes; re-recorded |

Not tagged then: the five scenarios, dominance and the frame budget were open above
"cosmetic". Whether they block `v1.0.0` is the owner's decision; PLAN
5.7 as written says they do.

## The v1.0 balance fix (2026-12-02)

The owner waived the dominance target and the flat frame budget for
v1.0 and asked for the five management scenarios to be fixed: the
manager to win and the park left alone to lose at least 95 % of layouts
1-200, every premise check to hold, and the held-out layouts 201-300 at
93 % or better.

Gullwing's verdict read one month's operating profit, which carries a
refurbishment or a four-week campaign whole: the same park swung by up
to $2,600 from one month to the next, and one layout lost on -$683
between months of +$2,222 and +$1,193. A `monthlyProfit` goal now reads
the mean of the last three complete months (`src/67-objectives.js`, in
both languages); that alone took the manager from 64.5 to 73 %. The rest
of the losses there, and most in the other four, were parks that fell
into thirst, dirt and a bad name in their first season, or (Goldspire)
could not repay $45,000 at 9 % in four years.

| Scenario | Change | Manager 1-200 (was) | 201-300 | Untouched / without fix / fix alone win (1-200; 201-300) |
| --- | --- | --- | --- | --- |
| Gullwing | lush; $1,400 a month over three months (was $1,000 in one) | 97 % (64.5) | 96 % | 0 / 3 / 0 %; 0 / 3 / 0 % |
| Grubby | lush | 100 % (93.5) | 100 % | 0 %; 0 % |
| Highcrest | lush; value $16,000 ($9,500) | 97.5 % (93.5) | 97 % | 0 / 0 / 2.5 %; 0 / 0 / 1 % |
| Goldspire | loan $20,000 ($45,000); value $19,000 ($20,000) | 99 % (83) | 99 % | 0 / 0 / 0 %; 0 / 0 / 0 % |
| Driftwood | $20,000, no loan; no drink stall; shops $650, happiness 50, value $12,000 | 97 % (77.5) | **91 %** | 0 / 3.5 / 0 %; 0 / 6 / 0 % |

| Check | Result |
| --- | --- |
| `node test/run.mjs -j 8` | 87 of 88: `perf-budget` trains 0.036 ms per tick inside the parallel suite (budget 0.03 x 1.1); alone 0.029, pass. The unchanged release candidate gives the same 0.036 in the same suite on the same machine, which other jobs were loading, so not from this change |
| `PLAY_ALL=1` balance-scenarios, manage-balance, exploits | pass (1,077, 788, 53 asserts) |
| `tools/balance-stats.mjs --from-raw ... --write` | every target met (the five over layouts 1-200, the other eight unchanged); `TARGET.open` empty |
| `tools/baseline.mjs` (designs, classic, manage) against `release.json` | 710 deltas, all in the five scenarios; re-recorded (perf kept) |

Driftwood misses the held-out check (weak spot 1); the owner accepted
it for v1.0 and deferred the park-value exploit (weak spot 2).
