# Twin Rails Park Tycoon

双轨乐园大亨: an original isometric theme-park management game in one HTML
file, in the tradition of the park sims of the late 1990s. You lay out a
park on a tile map, build rides and roller coasters piece by piece, set
prices, hire staff, and keep thousands of small guests happy enough to
come back.

Twin Rails is the fusion of two original games of the same kind, Skyrail
Park Tycoon and Lift Hill Tycoon (see [Credits](#credits)). It plays on
Skyrail's engine with content, rules and art from both, and it can be
drawn in either game's look: a flat low-poly world in rounded windows, or
a pixel-art world in bevelled windows, switched at any time.

- One self-contained `index.html` (2.7 MB). No server, no network access,
  no external assets: open the file in a browser.
- English and Simplified Chinese, switchable at any time.
- Everything is original: the name, the scenarios, the art (drawn in
  code), the tunes (synthesised at run time) and the numbers. Nothing is
  copied from any commercial game.
- Saves live in the browser (slots, autosave) and can be exported to files.
  Skyrail saves, profiles and track designs load unchanged.

## Play

Play it online at <https://flatpanda.github.io/twin-rails/>, or open
`index.html` in a current desktop browser. Every browser check passes
in Chromium, Firefox and WebKit (the engine of Safari), in Playwright's
headless builds, opened from `file://`; see [Known limits](#known-limits).

From the title screen:

- **New game** lists 18 classic scenarios in four tiers and 13
  management scenarios. Completing classic scenarios unlocks harder
  ones; the management scenarios are open from the start. The first,
  Clover Meadow, walks you through the first steps.
- **Sandbox** is a free park without an objective on one of twelve
  landscapes, with or without money.
- **How to play** explains the game and lists every key; `F1` opens the
  same pages during a game.

A first park in five steps: drag a street from the gate with the path tool
(`P`); pick a ride from the ride menu (`N`), place it beside the street,
give it an entrance and an exit, lead a queue line from the street to the
entrance and a footpath from the exit back; open the ride with the
traffic light in its window; add a food stall, a drink stall and a
restroom; hire a handyman and a mechanic (`H`). Then watch the money
(`F`), what the guests think (`U`) and the park rating (`K`). The advisor
chips in the status bar say what holds the park back.

## Features

- **Land.** Raise, lower, level and paint land, contained water, land and
  construction rights for sale (build under or over the land beside the
  park). Twelve landscape generators, from plains, lakes and islands to
  canyons, deserts and valleys.
- **Rides.** 24 animated flat rides, 19 shops and facilities, and 18
  tracked ride types: ten roller coasters (wooden, steel, looping, mine
  train, launched shuttle, single-car, stand-up, inverted, swinging and a
  pocket coaster), log flume, raft ride, miniature railway, monorail,
  chairlift, go-karts with races, a vintage car ride and a ghost train.
- **Track building.** Piece by piece or from 31 ready-made layouts:
  chain lifts, boosters, banked curves, helices, loops, half loops,
  corkscrews, brakes, block sections, photo points, rapids and
  waterfalls, tunnels and cuttings. Track features are researched like
  rides. Trains follow real kinematics; a test run charts speed and g
  forces as it goes, and the ratings follow from the measurements. Your
  own layouts are saved as designs and exchanged as text. A railway,
  monorail or chairlift with huts at every station carries guests across
  a big park.
- **Guests** with needs, money, tastes, moods and thoughts; they eat,
  drink, carry balloons and souvenirs, wear the T-shirts they buy,
  litter, get sick, vandalise a dirty park and tell their friends.
- **Staff.** Handymen sweep, empty bins, water gardens and mow the lawns;
  mechanics inspect and repair eleven kinds of breakdown; guards stop
  vandals; entertainers cheer guests up in nine costumes. Patrol zones,
  wages, uniform colours.
- **Scenery.** 129 pieces: trees, plants, walls and fences, water pieces,
  three landmarks and seven themed sets (among them a pirate bay, a
  moonlit graveyard and a jungle temple). Footpaths and queue lines on the
  ground, raised, in cuttings and tunnels, with benches, bins, lamps,
  signposts, queue boards and no-entry signs.
- **Business.** Loan and interest, a monthly ledger and graphs, park
  value, park rating with advice, word of mouth, research, marketing
  campaigns, weather and seasons, 21 awards, ride upgrades.
- **Sound** made entirely in code: effects, a park ambience that follows
  the view, and ten fairground tunes.
- **Options.** Autosave, date and money formats, metric or imperial
  units, colour-blind markers, the sound mixer and the look (below).

## Skins

The look has two independent parts, both switched at once without a
reload and remembered for the next visit: the **world art** (how the park
is drawn) and the **windows and toolbar** (the chrome around it). Only the
picture changes, never the game: a save made in one look plays the same
in any other.

| Style | World art | Windows and toolbar |
| --- | --- | --- |
| Modern (the default) | Flat: Skyrail's low-poly look | Modern: rounded windows, line icons |
| Classic | Classic: Lift Hill Tycoon's pixel art | Classic: bevelled windows, full-colour icons, a dark chart palette |
| Mixed | any other pair, each part chosen on its own | |

To switch: the game menu (top left), tab **Options**, group **Look**
(外观). **Style** (风格) picks a preset; **World art** (世界画风) and
**Windows and toolbar** (窗口与工具栏) pick each part on its own.

## Scenarios

Money is the game's dollar; every deadline is October of the year named.

**Classic scenarios** (the tiers unlock in turn):

| Tier | Scenario | Objective |
| --- | --- | --- |
| Beginner | Clover Meadow / 三叶草甸 | 150 guests at a park rating of 500, Year 2 |
| | Heron Lakes / 鹭湖 | 420 guests at 650, Year 3 |
| | Pinewhistle Woods / 松哨林 | park value $13,000, Year 3 |
| | Saltwind Pier / 咸风码头 | $1,400 of ride tickets in a month, Year 3 |
| Intermediate | Copper Mesa / 赤铜台地 | three different coasters of excitement 5.5, Year 3 |
| | Ribbon River / 缎带河 | rating 620 with 600 guests for six months running, Year 4; the old trees stay |
| | Rustgate Gardens / 锈门花园 | loan repaid and park value $3,500, Year 4 |
| | Foghorn Island / 雾角岛 | 570 guests at 650, Year 4; nothing taller than the lighthouse |
| Expert | Cauldron Basin / 巨釜盆地 | four coasters of excitement 7, Year 3 |
| | Frostfall Ridge / 霜降岭 | rating 600 with 450 guests for four months running, Year 4; no advertising |
| | Thousand Lanterns / 千灯原 | park value $50,000, Year 5 |
| Far Country | Maple Glade / 枫叶林地 | 600 guests at 650, Year 3 |
| | Kingfisher Bay / 翠鸟湾 | 660 guests at 630, Year 3 |
| | Rolling Ridge / 起伏山岭 | park value $14,500, Year 4 |
| | Sundial Dunes / 日晷沙丘 | four coasters of excitement 5.5, no inversions, Year 3 |
| | Coral Cay / 珊瑚礁岛 | $2,100 of ride tickets in a month, Year 3 |
| | Ironwood Gorge / 铁木峡 | loan repaid and park value $5,000, Year 4 |
| | Emerald Valley / 翡翠谷 | 480 guests at 640, Year 4; no advertising |

**Management scenarios**: you take over a finished park, generated anew
for every game. The briefing names the layout ("Layout 48213"), and the
picker and the game menu offer the same layout again or a new one. Six of
the parks come with named problems (overstaffed, giveaway or dear
prices, too few stalls or toilets, litter and vandals, old coasters, debt).

| Tier | Scenario | Objective |
| --- | --- | --- |
| Beginner | Marigold Gardens / 金盏花园 | 450 guests at 580, Year 3 |
| | Lullaby Green / 摇篮曲绿地 | 650 guests at 690, Year 3; a height limit |
| | Brass Anchor Pier / 铜锚栈桥 | $900 of ride tickets in a month, Year 3 |
| | Gullwing Promenade / 鸥翼长廊 | $1,400 of profit a month (over three months) and 550 guests, Year 2 |
| | Willowmere Resort / 柳湖度假村 | 950 guests, 72 % of them happy, Year 3 |
| Intermediate | Timberline Park / 林线乐园 | 62 % happy with 450 guests, Year 3; wooden coasters only |
| | Grubby Hollow / 邋遢谷 | rating 540 with 330 guests for three months running, Year 3 |
| | Driftwood Boardwalk / 漂木栈道 | $650 of shop profit, 50 % happy, park value $12,000, Year 3 |
| | Thistledown Fair / 蓟花集市 | 900 guests, 76 % happy, rating 650, Year 3 |
| Expert | Borrowed Crown / 借来的王冠 | loan repaid and park value $8,000, Year 4 |
| | Colossus Fields / 巨像原野 | $2,500 of profit in each of four months running, Year 2; no land to buy |
| | Highcrest / 高岗峰 | $450 of ride tickets in a month and park value $16,000, Year 4 |
| | Goldspire / 金塔谷 | the $20,000 loan repaid and park value $19,000, Year 4 |

Most scenarios are lost early if the park rating stays low for months.
Every target was set against scripted play over many draws of the game
(`docs/api-scenarios.md`, section 9).

## Controls

| Input | Does |
| --- | --- |
| Right drag (left drag on open ground) | move the view |
| `W A S D` or arrow keys | scroll |
| Mouse wheel, `+` `-` | zoom about the pointer |
| `Q` `E` | rotate the view |
| `Space`, `1` to `4` | pause; speed 1x, 2x, 4x, 8x |
| `L` `B` `P` `C` `N` | land, bulldozer, paths, scenery, new ride or shop |
| `F` `K` `O` `U` `H` `I` `M` | finances, park, rides, guests, staff, research, marketing |
| `Tab` `J` `V` `G` | map, messages, view options, grid lines |
| `5` `6` `7` `8` | scenery, rides, supports, guests: shown, see-through, hidden |
| `9` `0` | heights of the land, the underground view |
| `Shift+O` `Shift+Y` `Shift+P` | land ownership, heights on track, heights on paths |
| `R` | turn the piece you are placing |
| `Esc` or right-click | put the tool away and close its window; with no tool, close the front window |
| Right-click with the path or scenery tool | remove the path tile or piece under the pointer |
| `Ctrl+S`, `F1` | quick save, help |

While a track is under construction: `J K L` direction, `U N` slope, `M`
long transitions, `B` banking, `H` chain lift, `Enter` build, `Backspace`
remove, `[ ]` step along the track, `T` other end. Land and water: click
raises, `Shift`+click lowers, `T` `V` step what the pointer is on. The
game menu lists every key.

A trackpad works (two fingers move the view, a pinch zooms) and so does a
touch screen, though the windows are laid out for a desktop.

## Build and test

Needs Node (developed with Node 26; the build and the tests use no
packages). The browser checks use Playwright with its own browsers, kept
inside the repository:

```
npm install
PLAYWRIGHT_BROWSERS_PATH=.pw-browsers npx playwright install chromium chromium-headless-shell
PLAYWRIGHT_BROWSERS_PATH=.pw-browsers npx playwright install firefox webkit   # only for --browser
```

```
node build.mjs --release       # src/ -> index.html, the build that ships (fails above 3.2 MB)
node build.mjs                 # a dev build: adds the example module and the 3D spike (index.html#dev)
node test/run.mjs -j 4         # 85 headless test files and the load check, about a minute
node test/run.mjs track        # only the files whose name contains "track"
PLAY_ALL=1 node test/run.mjs balance-scenarios   # the 18 classic scenarios played to their deadlines
PLAY_ALL=1 node test/run.mjs manage-balance      # the 13 management scenarios, manager and untouched
BALANCE_STATS=1 node test/run.mjs balance-stats  # every scenario over 10 draws / 100 layouts (about 2 h at -j 8)
node tools/check.mjs           # a private release build plus every test and browser script
node tools/check.mjs --browser webkit --skin classic --lang zh --skip-tests
node tools/skin-coverage.mjs   # every id drawn in both art skins, every icon in both sets
```

To release: `node tools/check.mjs` green, then `node build.mjs --release`
and commit the `index.html` it writes. `index.html` is generated: never
edit it. The release build leaves out the developer files
(`src/97-example*`, `src/78-view3d.ui.js`), fails on a syntax error in any
source file, and carries this game's MIT licence and Lift Hill Tycoon's
MIT notice at the top.

A push to `main` publishes the Pages site (`.github/workflows/pages.yml`):
`site/` (the landing page and its screenshots, taken with
`tools/site-shots.mjs` and `tools/png-quant.mjs`) with the committed
`index.html` as `play.html`, after the fast headless suite.

## Source

```
src/NN-name.js       simulation layer: no DOM, deterministic, runs in Node
src/NN-name.ui.js    drawing, tools, windows, skins
test/                headless tests (test/run.mjs)
tools/               build checks and browser scripts (Playwright)
docs/                one API reference per module, the glossary, the fusion plan and ledgers
```

- [ARCHITECTURE.md](ARCHITECTURE.md): the engine and the contracts between
  the modules. Read sections 1 to 3 and 13 first; section 17 indexes the
  feature modules.
- `docs/api-*.md`: the reference of each module; `docs/api-skins.md` for
  both skin axes.
- [docs/glossary.md](docs/glossary.md): the words of the interface in both
  languages. Keep to it when you add strings.
- `docs/fusion-ports.md`: every item taken from Lift Hill Tycoon, with
  its conversion, measured effect and status; `docs/fusion-catalogue.md`:
  every content id the fusion added.
- [PROGRESS.md](PROGRESS.md): the state of the release and its known weak
  spots.

The simulation is deterministic (one seeded generator, plain JSON state):
the same seed and the same actions give the same park, which is what the
scripted play tests rely on. Storage keys, the save format tag and the
track format keep their Skyrail names.

## Known limits

Nobody has played the release by hand to a scenario's deadline, listened
to its sound, or opened it in an installed browser or on a real touch
screen; the checks are scripts with synthesised input in headless
browsers.

Accepted by the owner for v1.0 (2026-12-02), not fixed in this release:

- **Driftwood Boardwalk** is not quite balanced. The scripted manager
  wins 97 % of layouts 1-200 but only 91 % of the held-out layouts
  201-300, where a park that builds no stall wins 6 % (the limit is 5 %).
  Its targets were not retuned again.
- **Park value can be bought.** Leave the park alone and, in the deadline
  month, spend the park's own cash on the dearest scenery: the park value
  passes the target in Highcrest (13 of 21 layouts tried), Goldspire (9 of
  9) and Borrowed Crown (2 of 4). `test/exploits.test.mjs` does not catch
  it, because its scenery dump borrows first and plays only layout 1. The
  likely fix is to leave scenery bought in the last months out of the
  value (or phase it in over longer), then re-run the value statistics.

Also accepted, against two targets of the fusion plan: one kind of ride
or stall still earns the most in most winning parks (in the scripted classic plays a single pirate ship is the
top earner in 63 % of them, in the management plays the burger bars
together in 95 %, where the plan asked for at most half), and the large
park draws 19 % slower in `flat` than the stage-1 build did (the plan
allowed 15 %). [PROGRESS.md](PROGRESS.md) lists the rest.

**Slow machines.** The game was tuned to stay playable on a laptop with
a fifth of a fast desktop's single-core speed (an Intel N50 class
machine), measured by slowing the main thread of Chromium five times
(`tools/perf-lowend.mjs`, [docs/perf-lowend.md](docs/perf-lowend.md)).
At that speed the flat look holds about 30 frames a second in a park of
1,500 guests, with a simpler crowd that switches on by itself while
frames are slow. The classic look meets the same target in most views
but runs a little under it in some (rotated views of a busy park, a
coaster design following the pointer, long sessions in a crowded park).
There is no margin at six times slower, and the throttle does not slow
the GPU, so a real low-end laptop may do worse; none has been tried.

## Credits

- **Skyrail Park Tycoon** (云霄乐园大亨), built by Fable 5.2, is the base:
  the engine, the flat art and the modern shell, the economy, guests,
  staff, tracked rides and their physics, eleven classic scenarios, seven
  management scenarios and their park generator, the tunes.
- **Lift Hill Tycoon**, built by Opus 5.5 and released under the MIT
  licence, gave the classic art skin and the classic shell (its pixel art
  and chrome, lifted with attribution), and the ideas behind ten flat
  rides, three shops, five tracked ride types, go-kart races,
  construction rights, three map styles, track-feature research, lawns
  and mowing, costumes, guest thoughts, breakdown kinds, awards, themed
  scenery, animated water, CJK spacing, units, save thumbnails, a tenth
  tune, and the premises of the seven Far Country scenarios and the six
  management parks with problems. Gameplay was re-implemented in this
  game's units, never copied. Its licence and the list of lifted files are
  in [LICENSES.md](LICENSES.md) and [A-REF.md](A-REF.md).
- Both source games have the same Chinese title, 云霄乐园大亨. The
  Chinese text of this game names Lift Hill Tycoon by its English name,
  so that its messages about Lift Hill Tycoon saves are not read as
  being about Skyrail's.
- **The fusion** (the plan, the ports, the skin system, the new scenarios,
  the balance and the verification) was built with Claude Opus 5.5 in
  Claude Code.

## Licence

MIT, see [LICENSE](LICENSE). The parts adapted from Lift Hill Tycoon keep
its MIT notice; [LICENSES.md](LICENSES.md) has both.
