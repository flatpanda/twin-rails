# Twin Rails Park Tycoon: engine architecture

The engine is Skyrail Park Tycoon's; identifiers, storage keys and file
names keep that name (`skyrail.*`, `skyrail-park-save`, `skyrail-track`).
The fusion with Lift Hill Tycoon (`docs/fusion/PLAN.md`) added gameplay
modules (section 17), the two skin axes (8.12, 10.8, `docs/api-skins.md`)
and the fusion flags (4.9); every item taken from Lift Hill Tycoon is a
row of `docs/fusion-ports.md`, and every new content id a row of
`docs/fusion-catalogue.md`.

This is the contract between the engine foundation and the feature modules.
Read sections 1 to 3 and 13 first; the rest is reference.

Contents

1. Quick start
2. Repository layout, build, tests, screenshot tool
3. Conventions (units, coordinates, state, money, i18n)
4. Core: `G`, events, modules, RNG, lifecycle, actions
5. Map: tiles, slopes, elements, occupancy, terrain primitives
6. Clock and sim driver
7. Finance, news, park, save
8. Rendering
9. Input, tools, shortcuts
10. UI: windows, bindings, widgets, icons, toolbar, status bar
11. Audio
12. Debug API
13. How to add a feature module (walkthrough and worked examples)
14. Measured performance
15. Event reference
16. Limits, gotchas, open ends
17. Feature modules (index)

---

## 1. Quick start

```
node build.mjs --release       # src/ -> index.html, the build that ships (no dev example module)
node build.mjs --out .tmp/me/index.html   # a private dev build to work against
node test/run.mjs              # headless sim tests (add a name filter: node test/run.mjs map)
node tools/check.mjs --key me  # every check there is, against a private release build in .tmp/me/
node tools/shot.mjs --url file://$PWD/.tmp/me/index.html --hash dev --eval "G.debug.play()" --out .tmp/shots/a.png
node tools/shot.mjs --gpu --pw tools/perf.mjs                  # performance numbers (needs a dev build)
```

Open `index.html` from `file://`. In a dev build `index.html#dev` enables the
example feature (cube button in the toolbar); `index.html#play` skips the
title screen in any build.

`index.html` is generated and committed only by the integrator, always from
`node build.mjs --release`. While you work, build private copies with `--out`
and point the tools at them with `--url`.

## 2. Repository layout

```
build.mjs            single-file build
src/shell.html       HTML skeleton (canvas#game, div#ui, early error trap)
src/style.css        UI theme; any other src/*.css is appended after it
src/NN-name.js       SIM LAYER  (DOM-free, runs in Node)
src/NN-name.ui.js    UI LAYER   (may touch DOM and canvas)
test/harness.mjs     loads the sim layer into a node:vm context
test/run.mjs         runs test/*.test.mjs
tools/shot.mjs       Playwright screenshot / driver
tools/check.mjs      builds a private copy and runs every test and browser script below
tools/smoke.mjs      browser smoke test (a --pw script for shot.mjs, like all that follow)
tools/flow.mjs       a play-through with real mouse and keyboard input
tools/toolrule.mjs   the tool rule across all modules     tools/touch.mjs   touch and pinch
tools/saves.mjs      save slots and files                 tools/monkey.mjs  random input
tools/ui-*.mjs       browser regressions of the feature modules and the skins (ui-classic-*, ui-matrix,
                     ui-skin-options ...); check.mjs runs every one in en and zh
tools/skin-*.mjs     skin coverage (every id in every art skin, every icon in both sets), switching, shots
tools/boot-env.mjs   boot with storage denied, read-only, or offline from file://
tools/audio-*.mjs    sound: checks (audio-check, audio-title), load (audio-perf), spectrograms
tools/perf.mjs       performance stress scene             tools/perf-park.mjs  a full park
tools/money.mjs      late-game money, measured (--dominance: top earners over the balance plays)
tools/replay.mjs     the classic scenarios replayed       tools/balance-stats.mjs  every scenario over many draws
tools/perf-rot.mjs   frames after a rotation or zoom      tools/perf-lake.mjs  the animated water
tools/baseline.mjs   the numbers a port may move, recorded to test/baselines/<name>.json and diffed
docs/api-*.md        one reference per feature module; docs/glossary.md: the words to use
.tmp/                scratch space (gitignored)
```

### 2.1 Source files

Every `src/*.js` file is a plain browser script wrapped in an IIFE that
attaches to the single global `G`:

```js
(function () {
  'use strict';
  var G = globalThis.G;
  // ...
})();
```

No ES modules, no bundler, no dependencies. Numeric prefixes reserve the
load order:

| Prefix | Area | Present now |
| --- | --- | --- |
| 00-09 | core, utilities, i18n, content registry | `00-core` `01-i18n` `02-lz` `08-content` |
| 10-19 | map, sim clock, grass | `10-map` `12-clock` `14-grass` `16-mapgen` `17-mapgen` |
| 20-29 | economy, park | `20-finance` `21-news` `22-park` `23-economy` `24-parkmgmt` `25-save` |
| 30-39 | terrain tools, paths, scenery | `30-terrain` `32-paths` `33-nav` `34-walk` `34-peeps.ui` `36-scenery` `37-scenery-more` |
| 40-49 | rides | `40-rides` `42-flatrides` `43-flatrides-more` `44-shops` `46-track` `47-trains` `47-karts.ui` `47-kartsboard.ui` `48-tracktypes` `49-tracktypes-more` |
| 50-59 | guests, staff | `50-guests` `55-staff` |
| 60-69 | research, marketing, weather, scenarios | `60-research` `62-marketing` `64-weather` `66-awards` `67-objectives` `68-parkgen` `68-scenarios` `68-scenarios.manage` `69-minimap.ui` |
| 70-79 | rendering, skins (`.ui`) | `70-gfx` `71-render` `72-skins` `73-input` `74-classic-core` `75-classic-peeps` `75-classic-terrain` `76-classic-scenery` `76-classic-themes` `76a-classic-items` `76a-classic-paths` `77-classic-rides` `77-classic-track` `78-view3d` (dev only) `79-shell-skin` `79a-classic-shell` |
| 80-89 | UI shell, audio core (`.ui`) | `80-ui` `81-fmt` `81-table` `81-widgets` `82-icons` `83-hud` `84-audio` `85-title` `86-syswin` |
| 90-98 | the game's sound, debug, dev example | `92-sound.ui` `96-debug` `96-debug.ui` `97-example` `97-example.ui` (dev builds only) |
| 99 | boot | `99-boot.ui` |

Most features are a sim file and a `.ui.js` file of the same name; section 17
lists them with their docs and tests.

A feature ships as a pair with the same prefix and name:

```
src/34-paths.js        sim half: state, rules, actions, element types, strings
src/34-paths.ui.js     UI half: drawers, entity providers, tools, windows, toolbar buttons
```

### 2.2 Load order

Load order is filename sort order, with **one exception made by the build**:
a feature's UI half, i.e. any `*.ui.js` whose prefix is below 70, is loaded
after the engine's rendering, UI and audio files (70-89) and before 90-99.
Among themselves the deferred files keep filename order.

So the actual order is: all sim files and engine UI files up to 89 in filename
order, then the feature UI halves (30-69 `.ui.js`) in filename order, then
90-99. `node build.mjs` prints the files in load order and marks the deferred
ones.

Consequences:

* A feature UI file may use `G.render`, `G.ui`, `G.w`, `G.gfx`, `G.iso`,
  `G.sprites`, `G.icons`, `G.tools`, `G.keys`, `G.pick`, `G.input`, `G.audio`
  at load time, including top-of-file aliases (`var R = G.render, W = G.w;`).
* `G.debug` is an empty object from the first file on, so any file may attach
  its own helpers at load time (`G.debug.spawnGuests = ...`). The stock
  helpers of section 12 arrive with the `96-debug` files: call them at run
  time only.
* A feature's sim half always loads before its UI half.
* Sim files only depend on sim files with a lower prefix at load time. At run
  time (inside functions) everything is loaded, so cross-module calls are
  fine in any direction; guard optional modules with `if (G.guests)`.
* DOM that must exist (layers, toolbar) is created in `G.ui.init`; code that
  needs it at start-up goes into `G.ui.onInit(fn)`. Registering toolbar
  buttons, status items, drawers etc. needs no such wrapper.

### 2.3 Sim layer rules (hard)

Files not named `*.ui.js` are the sim layer and must be DOM-free at load time
AND at run time: no `window`, `document`, canvas, `localStorage`,
`performance`, `requestAnimationFrame`, `setTimeout`, `Math.random`.

* Storage, time, locale go through `G.platform` (section 4.2).
* Randomness comes from `G.rng` only.
* Never call `G.render`, `G.ui`, `G.w`, `G.tools` from the sim layer. To make
  the UI react, emit an event, post news, or call `G.sfx`.
* `node test/run.mjs` loads every sim file in a bare `node:vm` context; a
  file that touches the DOM fails the `sim-load` check.

### 2.4 build.mjs

`node build.mjs [--release] [--strict] [--out path] [--quiet] [--exclude a,b]`

Inlines `src/shell.html`, all `src/*.css` (`style.css` first) and all
`src/*.js` into `index.html`, **one `<script>` tag per source file** with a
`//# sourceURL=src/<file>` comment, so stack traces name the source file and a
load error in one file does not stop the others. Each file is syntax-checked;
status is printed per file. A file that does not parse is replaced by a stub
that reports the error (file name and line) to the console and the in-page
error badge. Exit code is non-zero only with `--strict`. `</script` and
`<!--` are escaped while inlining (harmless inside strings, regular
expressions and comments, where they normally occur).
`--release` is the build that ships: strict, and without the dev-only files
(`DEV_ONLY` in the script, today `97-example*` and `78-view3d`). It is also
slimmed: whole-line `//` comments and line indentation outside strings,
templates and regular expressions are dropped, but every line is kept, so
error line numbers still match `src/`. It fails when `index.html` is over
the size budget of PLAN 5.2, 3.2 MB in decimal units (3,200,000 bytes;
B's 2.24 MB was 2,244,763 bytes). The v1.0 release's size is in 14.1.
`--exclude a,b` leaves out
any file whose name contains one of the substrings. Every browser script in
`tools/` passes on both kinds of build; `tools/perf.mjs` needs a dev build.

### 2.5 Tests

`test/harness.mjs` exports `loadSim({filter, quiet}) -> {G, errors, context}`:
a fresh sim (every non-`.ui.js` file, per-file try/catch).

`test/run.mjs` runs every `test/*.test.mjs`. A test file default-exports

```js
export default async function (G, t) {
  G.newGame({ seed: 1, mapSize: 32, generator: G.mapgen.flat });
  t.ok(cond, msg); t.eq(a, b, msg); t.ne(a, b); t.near(a, b, eps);
  t.deepEq(a, b);          // structural, via JSON (objects come from another realm)
  t.throws(fn); t.fail(msg);
  const G2 = t.fresh();    // a second independent sim (determinism checks)
}
```

`node test/run.mjs [filter ...] [-j N] [--fast] [--no-load-check] [--verbose]`;
exit code is non-zero on failure. A full run is 86 checks (85 test files,
section 17 names the ones of each module, plus the synthetic `sim-load`
check); `-j 4` runs four files at a time, one child process each, with
the output still in file order (57 s on the 16-core development machine
at v1.0), and
`--fast` leaves out the long plays (`guests-6`, `guests-life`, `manage`,
`manage-balance`, `playthrough`, `balance-scenarios`). Opt-in runs:
`PLAY_ALL=1 node test/run.mjs balance-scenarios` (the 18 classic
scenarios to their deadlines with the neglect and price variants),
`PLAY_ALL=1 node test/run.mjs manage-balance` (the 13 management
scenarios, manager and untouched), `MANAGE_SEEDS=100 node test/run.mjs
manage.test` and `BALANCE_STATS=1 node test/run.mjs balance-stats` (every
scenario over ten draws and 100 layouts, about two hours at `-j 8`;
`docs/api-scenarios.md` section 9).

`test/i18n.test.mjs` checks key parity for the sim tables and ALSO for the UI
files, by evaluating each `G.i18n.add({...})` argument found in `*.ui.js`
in isolation. Therefore **the argument of `G.i18n.add` must be a
self-contained object literal** (no variables, no function calls). Comments
and strings are skipped by the scan, so they may contain anything.

### 2.6 tools/shot.mjs

Playwright driver; sets `PLAYWRIGHT_BROWSERS_PATH` itself. Steps run in the
order given, so one run can take several screenshots.

```
node tools/shot.mjs [global options] step step ...

steps    --eval "<js>"        run in the page; expression or statements; may await / return;
                              the result is printed as JSON
         --out file.png       screenshot now (path relative to the repo root)
         --wait ms | --frames n
         --click x,y | --rclick x,y | --move x,y | --drag x1,y1,x2,y2[,right] | --wheel x,y,dy
         --key Name           Playwright key name (Escape, r, ArrowLeft, ...)
         --clip x,y,w,h       clip following screenshots ("--clip off" resets)
         --pw script.mjs      export default async (page, api) => {}
                              api = { shot(file), evalJs(code), frames(n), root }
global   --size WxH (1400x900)   --dpr n (1)   --hash text   --url url
         --build              run build.mjs first
         --gpu                full Chromium with GPU raster (use for perf numbers)
         --touch              emulate a touch screen
         --no-ready           do not wait for G.ready
         --strict             exit 1 if any console / page error occurred
         --headed  --quiet
```

It always prints console errors, uncaught page errors and the content of the
in-page error badge. Typical use:

```
node tools/shot.mjs --build --hash dev \
  --eval "G.debug.newSandbox({seed: 7}); G.debug.cam(32, 32); G.debug.zoom(2)" \
  --out .tmp/shots/a.png --eval "G.debug.rot(1)" --out .tmp/shots/b.png
```

A failing step (an exception in `--eval` or in a `--pw` script) is printed and
counted as an error; with `--strict` the exit code is then 1, which is how
`tools/smoke.mjs` works as a regression test. Give your feature a
`tools/ui-<name>.mjs` when it has a flow worth guarding: `tools/check.mjs`
finds every such file and runs it in English at 1400x900 and in Chinese at
1280x720 (name the language and output variables `XXX_LANG` and `XXX_OUT` in
the file's header; the check reads them from there).

`node tools/check.mjs [--key name] [--dev] [--only smoke,flow,ui,...]
[--skip-tests]` builds `.tmp/<key>/index.html` (release unless `--dev`) and
runs the headless tests and every browser script with `--strict`; exit code 1
when anything failed. It never touches the shared `index.html`.

Both tools take `--browser chromium|firefox|webkit` (default chromium;
`check.mjs --browser firefox` builds into `.tmp/check-firefox/`). Every
script must pass in all three. What differs between the engines and a
script has to know: Playwright's `page.mouse.wheel` is a mouse notch in
Chromium only (elsewhere it has the shape of a trackpad scroll), CDP exists
in Chromium only (`touch.mjs` sends pointer events of type touch in the
others), and `api.browser` names the engine. `api.reopen()` closes the tab
the way a player does and opens the page again with the same storage. Do
not run two engines' checks at once: the scripts share file names in `.tmp/`.
Rules the game follows for the engines, each guarded by a script: no state
on DOM wrappers the page does not hold (WebKit collects the wrapper of an
`AudioParam` and its fields with it); the exit save is written at
`beforeunload` as well as `pagehide`; Backspace never reaches the browser;
a toolbar button clicked with the mouse hands the focus to the map.

Then read the PNG. For scripted clicks use `G.debug.screen(x, y)` to get the
page position of a world point, and `G.debug.at(px, py)` to see what is under
a pixel. Always look at your feature from all four rotations and at zoom 0.5.

---

## 3. Conventions

### 3.1 Units and coordinates

* Tile grid `W x H`, up to 96 x 96 (default 64 x 64). Tile `(x, y)` are
  integers; `x` grows east, `y` grows south.
* Entities use fractional tile coordinates: `(x + 0.5, y + 0.5)` is the centre
  of tile `(x, y)`.
* Heights are in **zu**. 1 zu = 8 px at zoom 1. One land step = 2 zu
  (`G.C.LAND_STEP`). For physics and slopes treat a tile edge as 5 zu long
  (`G.C.ZU_PER_TILE`); nominally a tile is 4 m and 1 zu is 0.8 m.
* A tile is a 64 x 32 px diamond at zoom 1.
* Directions `0..3` = N `(0,-1)`, E `(+1,0)`, S `(0,+1)`, W `(-1,0)`
  (`G.DX`, `G.DY`). `G.util.opp(dir)`, `G.util.turn(dir, n)`.
* Tile corners `0..3`: 0 = `(x, y)` NW, 1 = `(x+1, y)` NE, 2 = `(x+1, y+1)` SE,
  3 = `(x, y+1)` SW. Edge `d` (a direction) lies between corners `d` and
  `(d+1)&3`.
* View rotation `rot` `0..3`. At `rot 0` the top of the screen is north-west
  (corner 0 of a tile is its top point); each step turns the view direction
  clockwise. A map direction `d` appears on screen as view direction
  `(d - rot) & 3`.

### 3.2 State

* All persistent state lives in `G.state`, **plain JSON data only**: no class
  instances, functions, Maps, Sets, typed arrays, cycles, `undefined` holes,
  `NaN` or `Infinity`. `test/save.test.mjs` checks the round trip.
* Each module owns one key: `G.state.<moduleName>`. Cross-reference by id
  (`G.newId()`), never by object reference.
* Behaviour lives in module functions operating on that data. Derived caches
  live in module-private variables and are rebuilt in the `load` hook.
* `G.state.version` is the save format version (`G.SAVE_VERSION`); see 7.4
  for migrations.
* UI-only data that should survive a save (camera) goes into the save's `ui`
  bag through the `beforeSave` event, never into `G.state` (section 7.4).

Top-level state today:

```js
G.state = {
  version, seed, scenarioId, sandbox,   // header
  rng: [a, b, c, d],                    // sim RNG state
  nextId,                               // G.newId counter
  map:     { w, h, base[], slope[], water[], surf[], edge[], own[], els[] },
  clock:   { tick, dayTick, day, month, year, days },
  finance: { cash, noMoney, months: [{ y, m, v: { category: signedCents } }] },
  news:    { items: [...], nextId },
  park:    { name, open, rating, guests, entryFee },
  example: { enabled, dots: [...], built },
}
```

### 3.3 Money

Integer cents everywhere. `G.fmt.money(cents)` formats. Costs returned by
actions are cents; negative cost = refund.

### 3.4 i18n

Every user-visible string goes through `G.t(key, params)`. Each module
registers its own keys for BOTH languages:

```js
G.i18n.add({
  en: { 'path.title': 'Footpaths', 'path.cost': 'Cost: {amount}' },
  zh: { 'path.title': '步道', 'path.cost': '花费：{amount}' },
});
```

**One and many.** A word that follows a number is written with both forms,
`{n} {n:day|days} left`: `G.t` takes the first when `params.n` is 1, else the
second (forms may be empty or hold spaces and commas, as in
`{n: with|, each with}`). Chinese strings need no marker; the placeholder
check of the i18n test ignores it.

**The words.** `docs/glossary.md` fixes one term per thing in both languages
(a ride is 设施, a footpath 步道, a queue line 排队道, and so on). Keep to it.

Prefix keys with the module name. State stores keys and params, never
rendered text (news items, error results, thoughts), so everything
re-translates when the language changes. Widget labels and tooltips take a
key (or a function returning text).

**Names inside messages.** A param value may itself be a translatable
reference `{key, params}`; `G.t` resolves it when the text is rendered, and
references nest:

```js
G.news.post({ kind: 'bad', key: 'ride.news.broken', params: { name: G.rides.nameOf(ride) } });
// nameOf returns ride.name (a string the player typed) or, for a default
// name, a reference such as { key: 'ride.autoName', params: { type: { key: 'ride.type.carousel' }, n: 1 } }
```

Keep such names in state as "string or reference" and show them with
`G.tv(value)` (text of a plain value or a reference). Never store the result
of `G.t` in state.

### 3.5 Code style

ES2020 is allowed in `src/` (`const`, `let`, arrow functions, template
strings, classes), inside the per-file IIFE; nothing at the top level of a
file, since top-level `const`/`let` names collide across classic scripts.
Most existing files are ES5-style functions and `var`; they are not
converted wholesale. 2-space indent, English comments. Reserved keys: arrow keys and `W A S D`
scroll the camera; `Q E + - = Space 1 2 3 4 G X Ctrl+S Esc` are taken
(`G.keys.list()` shows the current set).

---

## 4. Core (`00-core.js`, `01-i18n.js`, `02-lz.js`)

### 4.1 Constants

```js
G.C = { TILE_W: 64, TILE_H: 32, ZU_PX: 8, LAND_STEP: 2, ZU_PER_TILE: 5, TILE_M: 4, ZU_M: 0.8,
        MAX_MAP: 96, DEFAULT_MAP: 64, MAX_LAND_Z: 60, MAX_Z: 126,
        TICKS_PER_SEC: 30, TICKS_PER_DAY: 75, DAYS_PER_MONTH: 30, MONTHS_PER_YEAR: 12, START_MONTH: 2,
        SPEEDS: [0, 1, 2, 4, 8], OWN_NONE: 0, OWN_OWNED: 1, OWN_FOR_SALE: 2, OWN_RIGHTS_SALE: 3, OWN_RIGHTS: 4 }
G.DX = [0, 1, 0, -1];  G.DY = [-1, 0, 1, 0];  G.DIR_N..G.DIR_W = 0..3
```

### 4.2 Platform shim

```js
G.platform.now()                 // ms, profiling only (never sim logic)
G.platform.wallClock()           // ms since the Unix epoch; metadata only (save timestamps)
G.platform.storage.get(key)      // string | null
G.platform.storage.set(key, v)   // boolean (false: quota / disabled)
G.platform.storage.remove(key)
G.platform.storage.keys()
G.platform.locale()              // e.g. 'zh-CN'
G.platform.log(level, msg, stack)
```

Headless defaults: in-memory storage, `Date.now`. `99-boot.ui.js` installs
`localStorage`, `performance.now`, `navigator.language`.

### 4.3 Events

```js
G.events.on(name, fn) -> fn      G.events.off(name, fn)
G.events.emit(name, a, b, c)     // synchronous; a throwing listener is reported, not propagated
```

Event names and payloads: section 15.

### 4.4 Modules

```js
G.registerModule({
  name: 'paths',
  init(state, scenario) {},   // new game: create state.paths
  load(state) {},             // after init AND after loading a save: rebuild caches
  setup(state, scenario) {},  // new game only, after EVERY module's load: place starting content
  tick() {},                  // every sim tick (30 per second at 1x)
  daily() {}, weekly() {}, monthly() {}, yearly() {},
});
G.getModule(name)   G.modules   G.runHook(name, a, b)
```

All hooks are optional and run in registration (file) order. A throwing hook
is reported (error badge) and the other modules keep running.

`load` must tolerate a save that predates the module:

```js
load: function (state) { if (!state.paths) this.init(state, null); rebuildCaches(); }
```

Calendar hook order at a rollover: `daily`, then `weekly` (every 7th day
since the start), then `monthly`, then `yearly`; each followed by the event
`day` / `week` / `month` / `year`.

### 4.5 Random numbers

```js
G.rng.next() -> uint32      G.rng.float() -> [0,1)       G.rng.int(n) -> 0..n-1
G.rng.range(lo, hi) -> int inclusive     G.rng.uniform(lo, hi) -> float
G.rng.chance(p) -> bool     G.rng.pick(arr)              G.rng.shuffle(arr)
G.rng.seed(n)
G.makeRng(seed) -> same API, private state (map generation, visual jitter)
G.util.hash(x, y, seed) -> uint32,  G.util.hash01(x, y, seed) -> [0,1)   // stateless
```

`G.rng` state is `G.state.rng`, so it is saved. The sim is deterministic for a
given seed and command sequence; do not consume `G.rng` from UI code or from
anything that depends on frame rate. Use `G.util.hash` or `G.makeRng` for
visual variation.

### 4.6 Game lifecycle

```js
G.newGame({ seed, mapSize, sandbox, noMoney, scenario, generator }) -> state
G.loadState(state, ui)        // used by G.save.load
G.newId() -> int              // unique per game, saved
```

`G.settingUp` is true while a scenario builds and runs its park in before
the first day (the park generator, `docs/api-scenarios.md` section 6): the
ticker, the floating money and the sounds stay quiet, and the save module
is suspended.

`scenario` is a plain object handed to every `init(state, scenario)` hook.
Known fields: `id`, `seed`, `mapSize`, `sandbox`, `noMoney`, `cash`,
`parkName`, `entryFee`, `map` (ready-made `state.map` object) or
`generator(state, scenario)`, and `setup(state, scenario)`. Add your own
fields for your module.

Order in `newGame`: every `init`, every `load`, every module's `setup`, then
`scenario.setup`, then the event `gameLoaded {isNew: true}`.

* `generator` runs INSIDE the map module's `init`, before any other module
  has state: it may only build `state.map` (terrain, water, ownership).
* Pre-built content (entrance, paths, scenery, a starter ride) goes into
  `scenario.setup` or a module's `setup` hook: all state and caches exist
  there, so call the normal actions with `{free: true}`. Neither runs when a
  save is loaded.

### 4.7 Player actions

One convention for everything the player does:

```js
fn(args, opts) -> { ok, cost, err, params?, ...extra }
```

* `opts.test === true`: validate and price only, never mutate (ghost
  previews, cost tooltips).
* `opts.free === true`: execute without charging (scenario setup).
* `err` is an i18n key; `G.tErr(result)` gives the text.
* `cost` in cents; negative = refund.

Helpers:

```js
G.ok(cost, extra)  -> { ok: true, cost, err: null, ...extra }
G.fail(errKey, params, extra) -> { ok: false, cost: 0, err: errKey, params, ...extra }

var place = G.defineAction('path.place', {
  category: 'construction',                 // finance category (default)
  check: function (args, opts) {            // PURE: validate and price
    var r = G.map.checkFree(args.x, args.y, args.z, args.z + 4, { t: 'path' });
    return r.ok ? G.ok(1200, { z: args.z }) : r;
  },
  apply: function (args, result, opts) {    // mutate; may add fields to result
    result.el = G.map.addElement(args.x, args.y, { t: 'path', z: result.z, top: result.z + 4 });
  },
  where: function (args, result) { return { x: args.x + 0.5, y: args.y + 0.5, z: result.z }; }, // optional
});
```

The wrapper runs `check`; fails with `err.noMoney` when a positive cost is not
affordable; returns the check result untouched in test mode; otherwise runs
`apply`, charges through `G.finance.spend` (or `earn` for refunds) at `where`
(default: centre of `args.x, args.y`), emits `action`, and returns the
result. The action is also stored as `G.actions[name]`.

Stock error keys: `err.generic`, `err.noMoney`, `err.offMap`, `err.notOwned`,
`err.obstructed`, `err.tooHigh`, `err.tooLow`, `err.water`,
`err.terrainInWay`, `err.terrainSupports`, `err.badShape`, `err.badValue`,
`err.nothingHere`, `err.notRemovable`.

### 4.8 Errors, utilities, formatting

```js
G.reportError(err, where)      // counted in G.errors {count, last, list}; shown in the error badge
G.util.clamp  lerp  sign  dist2  opp  turn  clone(v) /* JSON deep copy */  remove(arr, item)  assign(dst, src)
G.sfx(name, where)             // request a sound; where = {x, y} optional (section 11)

G.t(key, params)  G.tErr(result)  G.tv(stringOrRef)   // params may be {key, params} references (3.4)
G.i18n.add({en, zh}) | add(lang, table)   G.i18n.lang   setLang(l)   toggle()   detect()   has(key)
G.fmt.money(cents, {whole, sign})  G.fmt.int(n)  G.fmt.pct(v)  G.fmt.num(v, digits)
G.fmt.date({day, month, year})  G.fmt.monthYear(month, year)
G.lz.packJson(json) -> string   G.lz.unpackJson(z) -> json      // LZW, storage-safe
G.lz.packer(text) -> {step(maxChars) -> done, result()}         // the same, resumable
```

`01-i18n.js` also spaces CJK text: `G.t` puts a space between Han
characters and a Latin word or figure filled into a Chinese template
(Lift Hill Tycoon's rule; `test/i18n.test.mjs` checks the templates).
Physical units (metric or imperial) are `G.fmt.speed / len / height /
area / temp` of `81-fmt.ui.js` (`docs/api-shell.md`).

### 4.9 Fusion flags

Behaviour of the fusion that moves balance landed behind a flag that
defaults on only after its balance pass (`docs/fusion/PLAN.md` 2.5 item 7).

```js
G.fusion.FLAGS            // {physics2: true, dupPrice: false, grass: true}: the declared flags and their defaults
G.fusion.on(name)         // the override in the hidden preference 'dev.fusionFlags', else the default
G.fusion.set(name, v)     // override (true / false) or drop the override (undefined); for tests and the console
```

| Flag | Default at v1.0 | What it switches | Ledger rows |
| --- | --- | --- | --- |
| `physics2` | on (since stage 5) | the substepped train step with chain acceleration, the brake profile, splash drag and the extra rating terms (A11, A13) | `bal-2a-physics2`, `bal-2b-physics2`, `s5-physics2` |
| `grass` | on (since stage 3) | lawn growth, the handymen's mow duty and the rating term for long grass | `s-mowing`, `bal-3a-grass` |
| `dupPrice` | **off** | the advised price of a second ride of the same type falls to 0.75 (A14) | `A14`, `bal-2a-dupPrice` |

Reading an undeclared flag throws. `dupPrice` stays off because guests
have no reason to prefer variety that would make up for the lower
advised price: with it on the manager loses scenarios
(`bal-2a-dupPrice`). `test/fusion-flags.test.mjs` pins the declared
flags and their defaults; `test/baselines/release.json` was recorded with
these defaults.

---

## 5. Map (`10-map.js`, `16-mapgen.js`)

### 5.1 Data

`G.state.map = { w, h, base, slope, water, surf, edge, own, els }`, each a
plain array of length `w * h`, index `i = y * w + x`:

| Array | Meaning |
| --- | --- |
| `base` | lowest corner height (zu, normally even) |
| `slope` | bits 0..3: corner `c` raised one land step; bit 4 (16): steep diagonal (valid only with exactly three corner bits; the corner opposite the unraised one is raised two steps). `0b1111` is not allowed (raise `base` instead). |
| `water` | water level in zu; water is visible where `water > base`; 0 = none |
| `surf` | surface type id (`G.map.SURF.GRASS/MEADOW/SAND/DIRT/ROCK/SNOW` = 0..5) |
| `edge` | cliff face type id (`G.map.EDGE.EARTH/ROCK/BRICK/TIMBER` = 0..3) |
| `own` | `G.C.OWN_NONE` 0, `OWN_OWNED` 1, `OWN_FOR_SALE` 2, `OWN_RIGHTS_SALE` 3 (construction rights for sale), `OWN_RIGHTS` 4 (construction rights held) |
| `els` | `null` or an array of elements sorted by `z` |

`G.map.W`, `G.map.H` and `G.map.base / slope / water / surf / edge / own / els`
are live references to those arrays for hot loops (re-bound on load; never
cache them across a `gameLoaded`). `G.map.maxTop` is the highest z in use.

### 5.2 Queries

```js
M = G.map
M.inBounds(x, y)   M.idx(x, y)
M.cornerZ(x, y, c)                  // zu
M.corners(x, y) -> [z0, z1, z2, z3] M.cornersInto(i, out)
M.minZ(x, y)  M.maxZ(x, y)  M.isFlat(x, y)
M.surfaceZ(fx, fy) -> float         // interpolated ground height at a fractional position
M.splitDiag(z0, z1, z2, z3) -> 0|1  // which diagonal splits the tile into two triangles
M.waterZ(x, y)                      // water level if water is visible here, else 0
M.isOwned(x, y)                     // owned outright (OWN_OWNED)
M.inPark(x, y)  M.inParkI(i)        // owned or construction rights held: the park's footpaths
M.isRights(x, y)                    // construction rights held (OWN_RIGHTS)
M.canBuildAt(x, y, z0, z1)          // owned, or rights land with [z0, z1) wholly under the lowest
                                    // corner or starting more than one land step above the highest
M.mayAlter(x, y, el)  M.checkAlter  // may an existing element be changed / removed (same rule)
M.ownFail(x, y)                     // the failure: err.rightsOnly on rights land, else err.notOwned
M.shapeFromCorners(h0, h1, h2, h3) -> {base, slope} | null
M.RISE[slope][corner]               // rise in land steps (0, 1 or 2)
```

`surfaceZ` and the renderer use the same triangle split, so entities placed
at `surfaceZ` stand exactly on the drawn ground.

### 5.3 Terrain primitives

Low level, validated, **unpriced**; ALL of them return action-style results
and honour `opts.test` (validate only, never mutate) and
`opts.ignoreOwnership`; the shape and water setters also `opts.force` (skip
element checks). Tools, smoothing of neighbours and pricing are built on top.

```js
M.setShape(x, y, base, slope, opts)  -> {ok, err, changed, steps}   // steps = corner movement in land steps
M.raiseCorner(x, y, c, delta, opts)  // ONE land step per call (only the sign of delta counts);
                                     // other corners follow only as far as validity needs
M.shapeAfterCorner(x, y, c, delta)   -> {base, slope}               // what raiseCorner would produce
M.raiseTile(x, y, delta, opts)       // whole tile by delta land steps
M.flattenTile(x, y, z, opts)
M.setWater(x, y, level, opts)        // 0 removes
M.setSurface(x, y, id, opts)   M.setEdge(x, y, id, opts)    // owned land; id must be registered (err.badValue)
M.setOwnership(x, y, v, opts)                               // no ownership check; v = OWN_NONE / OWN_OWNED / OWN_FOR_SALE / OWN_RIGHTS_SALE / OWN_RIGHTS
M.setOwnershipRect(x0, y0, x1, y1, v, opts) -> {ok, changed: nTiles}   // clamped to the map
M.registerSurface(id, {name, key})   M.registerEdge(id, {name, key})  // plus G.render.setSurfaceStyle
```

Rules enforced by `setShape`: valid slope code; `0 <= base`, highest corner
`<= G.C.MAX_LAND_Z`; owned land; an element resting on the surface blocks any
change (`err.terrainSupports`); land may not rise into an elevated element or
drop below the top of an underground one (`err.obstructed`). Neighbouring
tiles are NOT adjusted: a height difference at a shared edge is a cliff, drawn
with the tile's edge type.

### 5.4 Elements

An element is a plain object stored in its tile's list:

```js
{ t: 'path',   // registered type name
  z: 6,        // base height (zu)
  top: 10,     // clearance top (zu, exclusive); the element occupies [z, top)
  ...          // anything else JSON: id, dir, colour, ...
}
```

Elements stack in a tile at different heights (path under a bridge under a
track). Elements entirely below the surface (`top <= base`) are tunnels: not
drawn unless the underground view is on. An element is at least one zu
thick: `addElement` turns a missing `top`, or `top <= z`, into `z + 1`, so
the terrain, water and occupancy checks treat flat things like any other.

```js
M.registerElementType('path', {
  category: 'path',                 // 'scenery' | 'path' | 'ride' | 'shop' | 'misc' (view options)
  solid: true,                      // false: never blocks anything
  coexist: function (el, q) {},     // return true to let placement q = {t, z0, z1, x, y} overlap el
  remove: function (x, y, el, opts) {},  // player-style removal -> {ok, cost, err}; used by M.demolish
  nameKey: 'path.name',
});
M.elementType(t) -> def | null

M.elementsAt(x, y) -> array        // do not mutate; shared empty array when none
M.addElement(x, y, el) -> el       // sorted insert, no validation (top defaults to z + 1)
M.removeElement(x, y, el) -> bool  // structural, no hooks
M.resortTile(x, y)                 // after changing el.z in place
M.findElement(x, y, typeOrPredicate, z?) -> el | null
M.findElements(x, y, typeOrPredicate) -> el[]
M.forEachElement(fn(el, x, y))     // return false to stop
M.demolish(x, y, el, opts) -> {ok, cost, err}   // via the type's remove hook (bulldozer tools)
```

### 5.5 Occupancy

```js
M.checkFree(x, y, z0, z1, opts) -> {ok, err, blocker?}
M.isFree(x, y, z0, z1, opts) -> boolean
M.checkFreeRect(x0, y0, w, h, z0, z1, opts) -> first failure (with x, y) or ok
```

`opts`: `ignoreOwnership` (needed for anything placed on land the park does
not own, e.g. scenario setup), `ignoreTerrain` (surface-hugging things pass
`z0 = M.minZ`), `underground` (allow a range entirely below ground),
`allowWater`, `ignore` (element, array or predicate), `t` (type being placed,
passed to `coexist` hooks).

Checks in order: bounds (`err.offMap`), ownership (`err.notOwned`),
`z0 >= 0` and `z1 <= G.C.MAX_Z`, construction rights (`err.rightsOnly`: on
`OWN_RIGHTS` land only a range clear of the ground, as `M.canBuildAt`), ground (`err.terrainInWay`), water
(`err.water`), then every solid element whose `[z, top)` overlaps
(`err.obstructed`, with `blocker`). `z1 <= z0` asks about the single level
`z0` (it is blocked by an element whose range contains that level).

**Building clears small scenery.** A building action wrapped in
`M.clearsScenery` (`G.defineAction(name, M.clearsScenery({check, apply}))`:
`path.place`, `rides.build`, `rides.placeHut`, `track.start`, `track.add`,
`track.placeDesign`) is not blocked by an element whose type has
`yields(el) -> true` (type `scenery`: tile and quarter pieces; not walls,
not big pieces) as long as that element's own `remove` hook allows it (a
scenario rule may forbid it). The passing check returns its cost with the
removals in it, plus `cleared: [{x, y, el, cost}]` and `clearCost` (their
sum; a refund is negative); `apply` removes them first (`M.clearList`). A
ride's worth (`ride.cost`, a piece record's cost) leaves `clearCost` out.
Off with the player's option `G.prefs.get('clearScenery')` (default true)
or `opts.noClear`. Tools show the price with `G.tools.showCost(r)` /
`G.tools.costText(r)`, which name what goes and mark it on the land
(`G.tools.clearing`). Tests: `crossgaps`; browser: `tools/ui-cross.mjs`.

### 5.6 Multi-tile objects

```js
M.rotSize(w, h, dir) -> {w, h}                 // odd dir swaps the sides
M.addRect(x0, y0, w, h, proto) -> parts        // one part per tile of the rectangle
M.addFootprint(tiles, proto) -> parts          // any shape: tiles = [{x, y, z?, top?}]
M.removeRect(x, y, part, match) -> count       // remove matching elements in the part's bounding rect
M.footprintStrips(tiles) -> int[]              // column-strip ownership (used by addFootprint)
M.viewTu(x, y, rot), M.viewTv(x, y, rot)       // view-space tile coordinates
```

Each part is a copy of `proto` plus `ox, oy` (offset from the bounding
rectangle's min corner), `fw, fh` (bounding size) and `strips`. Give the
object an `id` in `proto` so the parts can be found again. Rendering:
section 8.6.

### 5.7 Change events

Every mutation emits `mapChanged {x0, y0, x1, y1, terrain, els}` (inclusive
tile rectangle). `M.batch(fn)` coalesces everything inside `fn` into one
event. If you write the arrays directly (bulk generation), call
`M.changed(x0, y0, x1, y1, terrain, elements)` yourself. Loading a game emits
`mapReset`.

### 5.8 Generators

```js
G.mapgen.sandbox(state, scenario)   // gentle hills, one lake (water 5 zu, ground 6 zu), owned centre
G.mapgen.flat(state, scenario)      // flat, fully owned (tests)
G.mapgen.makeNoise(rng, n) -> f(u, v)
G.mapgen.applyVertexHeights(state, v)   // (w+1) x (h+1) vertex heights in land steps -> valid tile shapes
M.create(state, w, h, {base, own})      // allocate a flat map
```

`17-mapgen.js` adds the landscape styles of the scenarios and the sandbox
(`G.mapgen.plan({style, flora})`, ten styles; `docs/api-terrain-scenery.md`).
Every generated landscape has a **start field** at the park gate: flat dry
land of `G.mapgen.FIELD_W` x `FIELD_D` (21 x 13) tiles, so that a new park
can be built on without earthworks. A bare `G.newGame({sandbox: true})`
stays treeless (tests build at fixed offsets from the gate); the two starts
a player reaches pass `flora: 1`.

---

## 6. Clock and sim driver (`12-clock.js`)

30 ticks per second at 1x; 75 ticks per day; 30 days per month; 12 months per
year; a game starts on March 1, Year 1 (`month` is 0-based, `2` = March).

```js
G.state.clock = { tick, dayTick, day (1..30), month (0..11), year (1..), days }
G.clock.tick()  dayFraction()  days()  monthsElapsed()  dateString()
G.clock.ticks({ days, months, seconds }) -> ticks

G.sim.speed            // 0, 1, 2, 4, 8 (not saved)
G.sim.setSpeed(s)      G.sim.togglePause()
G.sim.tick()           // one tick: module tick hooks, the calendar, then deferred work
G.sim.defer(fn)        // run fn when the current tick is complete (outside a tick: now)
G.sim.step(n)          // n ticks now (tests, fast-forward)
G.sim.advance(dtMs, budgetMs) -> ticks run   // frame driver; drops ticks beyond the budget
G.sim.alpha            // 0..1 fraction of the next tick (render interpolation)
G.sim.tickMs           // moving average CPU ms per tick
```

Budget: the frame loop gives the sim 12 ms per frame. At 8x that is 4 ticks
per frame at 60 fps, so a module's `tick` must stay well under 1 ms for the
whole population (spread expensive work across ticks, e.g. by `id % N`).

Entities move at 30 Hz; to look smooth at 60 fps a provider may extrapolate
with `G.sim.alpha` (see the example dots).

**Never replace or snapshot the game from inside a hook.** Hooks run in file
order, so in the middle of a `monthly` chain half of the modules have not
run yet and `yearly` has run for nobody. Work that needs the finished tick
(saving, loading a save, starting another scenario, ending the game) goes
through `G.sim.defer(fn)`: it runs after every tick hook, every calendar
hook and their events. The autosave works this way.

---

## 7. Finance, news, park, save

### 7.1 Finance (`20-finance.js`), minimal by design

```js
G.finance.cash() -> cents
G.finance.canAfford(amount) -> bool         // always true in no-money games
G.finance.spend(amount, category, where)    // never refuses; may go negative
G.finance.earn(amount, category, where)
G.finance.setCash(cents)
G.finance.noMoney() -> bool
G.finance.current() -> {y, m, v}            // this month's ledger record
G.finance.months() -> records, oldest first (48 kept)
G.finance.monthTotal(rec)   G.finance.recent(category, nMonths)
G.finance.registerCategory(id, {key, kind: 'income' | 'expense'})
G.finance.categories   G.finance.categoryOrder
G.finance.CAT = { CONSTRUCTION, LANDSCAPING, LAND, RUNNING, WAGES, STOCK, MARKETING, RESEARCH,
                  INTEREST, ADMISSION, RIDES, SHOPS, MISC }   // ids are the lower-case names
```

Ledger values are signed cents per category per month. `spend` / `earn` emit
`money (signedAmount, category, where)`; when `where` is given the UI shows a
floating amount there, so pass `where` for player-visible one-off payments and
omit it for bulk bookkeeping (wages, per-guest sales at high volume).
The economy module adds loans, interest, park value, graphs and the window on
top (store its data under `state.economy`, keep `state.finance` as is).

### 7.2 News (`21-news.js`)

```js
G.news.post({ kind, key, params, focus }) -> item
//   kind: 'info' | 'good' | 'bad' | 'award' | 'research' | 'guest' | 'ride'
//   focus: {x, y, z} or {kind, id} resolved by a registered resolver
G.news.items()   G.news.text(item)   G.news.locate(item) -> {x, y, z} | null
G.news.registerFocus('guest', function (focus) { return {x, y, z}; })
```

Items keep the key and params (150 kept). The UI shows a ticker and a history
window; clicking moves the camera to the focus.

### 7.3 Park (`22-park.js`)

`G.state.park = { name, open, rating, guests, entryFee }`: the headline
numbers of the status bar. The guest module writes `guests`, the rating
module writes `rating` (0..999). `G.park.name()`, `setName`, `isOpen`,
`setOpen`, `rating()`, `guests()`.

### 7.4 Save (`25-save.js`)

```js
G.save.serialize() -> JSON text       G.save.pack() -> compressed text
G.save.deserialize(text) -> state     // throws Error(i18n key); accepts both formats
G.save.load(text) -> {ok, err}        // parse, migrate, install
G.save.toSlot(name) -> {ok, err, bytes}   G.save.fromSlot(name) -> {ok, err}
G.save.slots() -> [{slot, park, day, month, year, tick, bytes, at}]   // at: wall-clock ms (Date.now)
G.save.hasSlot(name)  deleteSlot(name)  latestSlot()
G.save.autosave        // true in the browser: slot 'auto' every month
G.save.suspended       // true while the title screen is up: nothing can be written
G.save.background      // true in the browser: autosaves are compressed in slices
G.save.pump(ms) -> busy   G.save.flush()     // work on / finish a pending background save
G.save.toSlotSoon(name, opts, done(r)) -> {ok, err, pending}   // a manual save, compressed in slices
G.save.pending() -> slot | null      G.save.slotText(name) -> JSON text | null   // fromSlot's first half
G.save.registerMigration(fromVersion, fn(state))
```

The autosave is written at the end of the tick in which the month rolled
over (`G.sim.defer`), after all monthly / yearly hooks: loading it and
playing on is identical to never having saved (`test/save.test.mjs`).
While `G.save.suspended` is set (the title screen sets and clears it, see
10.7) the autosave is skipped and `toSlot` fails with `save.err.suspended`,
so a demo or attract park can never overwrite the player's slots.

Compressing a big park takes tens of milliseconds, so in the browser
(`G.save.background`) the autosave only takes its snapshot in the tick (one
`JSON.stringify`, about 1 ms per MB) and the boot loop compresses it a few
milliseconds per frame (`G.save.pump`); the slot appears, and `saved` is
emitted, a few frames later. Every slot function (`slots`, `fromSlot`,
`toSlot`, ...) finishes a pending autosave first, as does closing the page.
`toSlot` is synchronous. The menu's save and Ctrl+S use `toSlotSoon`: the
same snapshot at once and compression in slices (`G.save.fastMs`, 10 ms, a
frame), "Saving" until `done(r)` reports the slot written (on a machine five
times slower than the dev machine a big park's synchronous save was a
frame of up to 570 ms). Loading from the menu (`G.ui.loadSoon(slot, done)`)
reads and uncompresses the slot (`slotText`) in one task and installs it
(`load`) in the next, after a frame. Headless, both are synchronous.

Document shape: `{ format: 'skyrail-park-save', version, app, meta, ui, state }`.
Slots hold `'Z1:' + G.lz.packJson(json)` under `skyrail.save.<slot>`.
File export / import: `G.ui.exportSave()`, `G.ui.importSave()`.

Changing the shape of your state after release: bump `G.SAVE_VERSION` and
register a migration from the old version. Adding a brand-new state key needs
no migration (create it in `load`).

`beforeSave (uiBag)` lets UI code stash view data; it comes back as
`gameLoaded {isNew: false, ui}`.

---

## 8. Rendering (`70-gfx.ui.js`, `71-render.ui.js`)

### 8.1 Model

* **L-px** = logical pixels at zoom 1. A tile is 64 x 32 L-px, 1 zu = 8 L-px.
  All drawing callbacks work in L-px; the context is pre-scaled by
  `k = zoom * devicePixelRatio`, so nothing ever multiplies by zoom or DPR.
* World to L-px under rotation: `u, v` = map `x, y` rotated by `rot`;
  `lx = (u - v) * 32`, `ly = (u + v) * 16 - z * 8`. Use `view.lx(x, y)`,
  `view.ly(x, y, z)`.
* **Terrain** (surface, cliffs, water, grid) is painted into cached
  screen-aligned cells of 512 (or 256) device px per zoom and rotation. A
  `mapChanged` with `terrain: true` dirties only the cells the tiles project
  onto.
* **Floors** come next: elements whose drawer is flagged `floor` and that
  lie on the ground (paths, queue lines, track beds, decals) are painted in a
  pass of their own. Nothing can be under them, so they never have to cover
  anything, and they can never cut a sprite that reaches over from the next
  tile (8.3).
* **Everything else** is drawn every frame in painter order: tiles row by row
  from the back; inside a tile, elements by `z` with entities interleaved.
* **Land hides things only at cliffs that face away from the camera.** The
  content of a tile that has such a cliff in front of it is drawn through a
  clip that cuts away the cliff's "curtain" (everything below the cliff's top
  line, in the screen columns it spans). Nothing is repainted, so sprites on
  or in front of raised land are never damaged, and flat land costs nothing.
* Art direction: flat-shaded low-poly vector look, light from the upper left
  in VIEW space (the same in all four rotations), saturated palette
  (`G.gfx.PAL`), thin outlines where they help.

### 8.2 Views

```js
var view = G.render.createViewport(canvas, { x, y, z, zoom, rot, follow, w, h });
G.render.main            // the page view
G.render.views           // all live views
view.destroy()

view.cam {x, y, z}   view.zoom (0.25 | 0.5 | 1 | 2)   view.rot (0..3)   view.k   view.w / view.h (CSS px)
view.centerOn(x, y, z?)  view.panPx(dx, dy)  view.setZoom(z, px?, py?)  view.zoomStep(dir, px?, py?)
view.rotate(dir)  view.setRot(rot)
view.lx(x, y)  view.ly(x, y, z)  view.worldToScreen(x, y, z) -> {x, y} CSS px
view.screenToPlane(px, py, z) -> {x, y, wx, wy, fx, fy, z, inMap}   // inverse on the plane z (8.9)
```

`follow` is a function returning `{x, y, z}` (or null) every frame. Use
`G.w.viewport` for windows (section 10.3): it destroys its view with the
window it is built in. A view made with `createViewport` directly must be
destroyed by its owner; as a safety net an embedded view whose canvas has
been out of the document for about a second destroys itself. Embedded views
draw at half the frame rate.

### 8.3 Element drawers

```js
G.render.registerElementDrawer('bench', function (view, ctx, el, x, y, sx, sy) { ... });
G.render.registerElementDrawer('fence', { draw: fn, drawFront: fn, category: 'scenery' });
G.render.registerElementDrawer('path', { draw: fn, floor: true });
```

* `(sx, sy)`: L-px of the centre of tile `(x, y)` at height `el.z`.
* **`floor: true`** for everything FLAT that is painted inside its own tile's
  outline at `el.z`: footpaths, queue lines, track beds, plaza tiles, decals.
  Without it, the floor of the next tile is painted after a guest standing
  at the tile edge and slices his feet, and the bed of the next track tile is
  drawn across a car. With it:
  * a floor element lying on the ground (`el.z <=` the tile's highest
    corner) is painted in the floor pass, before all entities and all other
    elements of ALL tiles;
  * an elevated one (bridge deck, raised track bed) stays in painter order,
    because things can be under it; an entity standing at that level near
    the camera-side edge of its tile is automatically drawn a second time
    over the next deck tile (clipped to that tile), so it is not cut either.
  `floor` may be a function `(el, x, y) -> bool` saying whether this element
  lies on the ground. Only the `draw` callback is affected; `drawFront`
  (railings, kerbs in front) still runs in painter order. Put supports and
  anything else that is not flat into a separate non-floor element or into
  `drawFront`.
* `draw` runs before the entities standing at the element's level;
  `drawFront` (optional) runs after the entities inside `[el.z, el.top)`: use
  it for the parts nearer the camera (front fences, front station walls).
* Draw sprites with `view.blit(ctx, sprite, lx, ly)` (snaps to device pixels)
  or draw vectors straight on `ctx` (L-px units). Do not `save()` /
  `restore()` unless needed, never leave `globalAlpha`, a clip or a transform
  changed.
* The same drawer is used for ghosts (translucent) and for picking (rendered
  into a 1 x 1 canvas), so never read back from `ctx` and never assume `ctx`
  is the screen.
* An element type without a drawer shows as a magenta box.
* Ghost elements are whatever object the tool passed to `setGhosts`: keep
  drawers tolerant of missing optional fields (`id`, links to other state).
* Which map side faces the camera depends on `view.rot`: draw direction-aware
  things through `G.iso.pen(c, view.rot)` and put `view.rot` in the sprite key.

### 8.4 Sprites

```js
var spr = view.sprite(key, function () {
  return { w: 40, h: 60,           // size in L-px
           ax: 20, ay: 52,         // anchor inside the sprite (L-px)
           draw: function (c) {    // origin = anchor, 1 unit = 1 L-px
             var p = G.iso.pen(c, view.rot);
             p.cyl(0, 0, 0.1, 0, 3, G.gfx.PAL.trunk, 6);
             p.cone(0, 0, 0.35, 2, 7, G.gfx.PAL.leaf, 7);
           } };
});
view.blit(ctx, spr, sx, sy);
```

`view.sprite` = `G.sprites.get(key, view.k, make)`: cached per `(key, scale)`;
the builder runs once per scale. **Put everything that changes the picture in
the key** (variant, colours, animation frame, and `view.rot` if the object
looks different per rotation). For per-entity hot paths keep sprite
references in your own table indexed by `view.k` instead of building key
strings per entity per frame (see `dotSprite` in `97-example.ui.js`).

A sprite is an **opaque handle**. Draw it with `view.blit`, `view.addSprite`
or `view.drawFootprint`; the only fields to read are `w`, `h`, `ax`, `ay`
(L-px). Its pixels live in shared atlas pages (one set per scale), which is
why thousands of different sprites cost the same per frame as a handful
(section 14). The builder must stay inside the `w` x `h` box it declares:
what is drawn outside is clipped.

The cache has a pixel budget (`G.sprites.budgetMB`, default 192): under
pressure, and for zoom levels nobody has looked at for about half a minute,
pixels are dropped and re-rasterised on the next draw. A handle therefore
never goes stale, and builders may run again later: keep them pure (same
picture every time).

```js
G.sprites.clear(prefix)    // forget cached sprites by key prefix (the picture changed)
G.sprites.count()          G.sprites.stats() -> {sprites, pages, scales, bytes}
```

Since stage 6 (`docs/api-shell.md`, "Sprites, terrain cells and the frame
budget", has the measurements): atlas pages are 1024 px square, a scale
whose sprites in use lie on more pages than they need is compacted, and a
sprite that is new to a frame is rasterised at the end of the frame within
a budget (`G.sprites.begin / end`, `G.render.budget`), not inside `get`.
Until then `G.sprites.ready(spr)` is false and the renderer draws the
picture of a smaller zoom (`G.sprites.alt`) or nothing, so things may
appear one after another for a few frames after a rotation or a zoom
change.

### 8.5 Iso pen and colours

`G.iso.pen(ctx, rot)` draws in LOCAL coordinates: `x, y` in tiles relative to
the sprite anchor (map orientation), `z` in zu. It applies the rotation, so
one builder serves all four rotations.

```js
p.box(x0, y0, z0, x1, y1, z1, color, {top, left, right})   // three visible faces
p.prism(poly /* [[x,y],...] convex */, z0, z1, color, topColor)
p.cyl(cx, cy, r, z0, z1, color, sides, topColor)            // low-poly cylinder
p.cone(cx, cy, r, z0, z1, color, sides, phase)              // cone / pyramid
p.frustum(cx, cy, r0, r1, z0, z1, color, sides, topColor)
p.ball(cx, cy, z, r, color)       p.disc(cx, cy, z, r, fill, stroke)     p.shadow(cx, cy, z, r, alpha)
p.poly(pts /* [x,y,z, ...] */, fill, stroke, lineWidth)     // explicit colour
p.face(pts, color, stroke)                                  // colour shaded by the polygon's normal
p.line(x0, y0, z0, x1, y1, z1, color, width)   p.path(pts, color, width)
p.sx(x, y)  p.sy(x, y, z)         p.outline = G.gfx.PAL.outline   // stroke following fills
```

The pen does not depth-sort between calls: issue calls back to front for the
given rotation (sort by `G.iso.u(x, y, rot) + G.iso.v(x, y, rot)`), as the
pavilion sprite in the example does.

```js
G.gfx.shade(hex, f)   // f < 1 darker, f > 1 lighter      G.gfx.mix(a, b, t)   G.gfx.alpha(hex, a)
G.gfx.light(nu, nv, nz) -> factor                          G.gfx.FACE_TOP / FACE_LEFT / FACE_RIGHT
G.gfx.PAL  (grass, sand, water, red, orange, yellow, ..., wood, steel, leaf, trunk, outline)
G.gfx.SWATCHES  (16 colours for pickers)                   G.gfx.makeCanvas(w, h)
G.iso.u(x, y, rot)  G.iso.v(x, y, rot)  G.iso.sx(x, y, rot)  G.iso.sy(x, y, z, rot)  G.iso.viewDir(dir, rot)
```

### 8.6 Multi-tile objects (column strips)

A big object drawn as one sprite at one tile sorts wrongly against guests
and neighbours. The engine solves it once: the sprite is cut into vertical
strips, one per half tile column, and each strip is drawn by the footprint
tile nearest the camera in that column.

1. Place the object with `G.map.addRect` / `addFootprint` (parts get
   `ox, oy, fw, fh, strips`).
2. Build ONE sprite for the whole object, anchored at the centre of the
   footprint's bounding rectangle at height `el.z` (pen coordinates run from
   `-fw/2..fw/2`, `-fh/2..fh/2`).
3. In the element drawer, for every part:

```js
G.render.registerElementDrawer('ride.flat', function (view, ctx, el, x, y) {
  view.drawFootprint(ctx, wholeObjectSprite(view, el), el, x, y);
});
```

Each part draws only its own strip (parts that own none draw nothing).
Consequences: entities in tiles behind or inside the footprint are covered by
the object; entities in front of it are drawn over it. Draw riders as part
of the animated sprite. Parts with individual heights (`tiles[i].z`) keep a
common sprite anchor through `el.fz`. Hand-made ghost parts without `strips`
are treated as a full rectangle. Vehicles are entities: see 8.7.

### 8.7 Entities

```js
G.render.registerEntityProvider('guests', function (view) {
  var list = G.state.guests.list;
  for (var i = 0; i < list.length; i++) {
    var g = list[i];
    view.addSprite(spriteFor(view, g), g.x, g.y, g.z, 'guest', g.id);
  }
}, { category: 'guest' });
```

* Called once per view per frame. `addSprite(sprite, wx, wy, wz, kind?, id?)`
  culls, buckets the sprite into its tile and sorts it inside the tile
  (4 zu height bands, then depth). No objects are allocated per entity.
* `view.addDraw(wx, wy, wz, fn, data, kind?, id?)` for custom drawing:
  `fn(view, ctx, lx, ly, data)`.
* `view.addSpriteSorted(sprite, wx, wy, wz, sx, sy, sz, kind?, id?)` and
  `view.addDrawSorted(wx, wy, wz, sx, sy, sz, fn, data, kind?, id?)`: drawn
  at `w*`, sorted as if standing at `s*` (see "Vehicles" below).
* `kind` and `id` make the entity clickable (8.9). Omit them otherwise.
* `category` ties the provider to the hide / see-through view options.
* Check `view.k` (or `view.zoom`) for level of detail: simpler sprites when
  zoomed out.
* `wz` is the feet height: `G.map.surfaceZ(x, y)` on the ground, the path's
  height on a bridge. Entities at least 4 zu apart vertically in one tile
  sort as separate layers.

**Guests and staff** use plain `addSprite`. They are drawn in the turn of
the tile they stand in; because floors are handled as described in 8.3, a
path, queue or track bed in the next tile does not cut them. The only
condition is that the floor drawers are flagged `floor`.

**Vehicles** (coaster cars, monorail, railway, karts, boats) are up to about
a tile long, so their front end is in the next tile for half of every tile
they cross. Push one entity per car, draw it at its centre and SORT it at
its camera-side end:

```js
// (bx, by) and (fx, fy): the two ends of the car on the track; (cx, cy, cz): its centre
var front = view.nearer(bx, by, fx, fy);            // 0: first point is nearer the camera, 1: second
view.addSpriteSorted(carSprite, cx, cy, cz,
  front ? fx : bx, front ? fy : by,                 // sort tile and depth: the camera-side end
  piece.z,                                          // sort height: base z of the track piece it is on
  'ride.car', car.id);
```

The car is then painted in the turn of the frontmost tile it reaches, after
that tile's track, and after everything in the tile behind. The sort height
decides the 4 zu band and which elements of the sort tile are drawn before
the car; passing the base height of the track piece (not the car's own
height) keeps all cars on one steep piece in the same band, ordered by
depth. Keep a car at most one tile long so that it never spans three tiles.

### 8.8 Ghosts and overlays

```js
G.render.setGhosts([{ x, y, el, alpha }])   // el: a normal element object; drawn in depth order, translucent
G.render.clearGhosts()                       // also on tool cancel
G.render.addOverlay(id, fn(view, ctx), order)   G.render.removeOverlay(id)   // L-px space, after the world
G.render.addPostDraw(id, fn(view, ctx, wCss, hCss))                          // screen space, last

view.markTile(ctx, x, y, fill, stroke, lineWidth)      // follows the terrain
view.markRect(ctx, x0, y0, x1, y1, fill, stroke, lineWidth)
view.markFlat(ctx, x, y, z, fill, stroke, lineWidth)   // flat diamond at height z
view.markCorner(ctx, x, y, c, color, radius)   view.markEdge(ctx, x, y, dir, color, lineWidth)
view.tilePath(ctx, x, y, lift)                 // just the path
```

Overlays are drawn on top of everything (no depth sorting); ghosts are part
of the world. A tool's `drawOverlay` is an overlay.

### 8.9 Picking

```js
view.screenToTile(px, py, {water: false}?) ->
  null | { x, y, z, wx, wy, fx, fy, corner, edge, center, water, face? }
//  px, py: CSS px relative to the canvas. Honours heights, slopes, water.
//  corner: nearest corner 0..3 (= quadrant); edge: nearest edge 0..3;
//  center: inside the middle half; z: height at the hit; wx, wy: world position
//  face:   only when a camera-facing CLIFF FACE (or the skirt at the map
//          edge) was hit: the map direction 0..3 of that edge. x, y is then
//          the tile the face belongs to (the higher one), z the height of
//          the hit on the face.

view.screenToPlane(px, py, z) -> { x, y, wx, wy, fx, fy, z, inMap }
//  where the pointer is on the horizontal plane at height z: for elevated
//  paths and track, dragging at a fixed construction height, bridge decks

view.pick(px, py, { elements, entities, filter }) ->
  { type: 'entity', kind, id, tile } | { type: 'element', el, x, y, tile } | { type: 'tile', tile } | null
```

The pointer never falls through the land: a pixel on a cliff face returns the
tile that owns the face (not a hidden tile behind the hill), so a tool that
raises the hovered tile keeps hitting the same tile while its face grows
under the cursor. Check `face` when the tool cares about the difference.

`pick` is pixel exact and sees what the frame shows: it replays the drawers
for the tiles around the pointer into a 1 x 1 canvas in reverse drawing
order, with the same cliff clips, so anything a drawer paints is clickable
(including strips of multi-tile objects), things hidden behind a cliff are
not, and floors on the ground are hit only where nothing else is.

Click handling without a tool goes through the registry:

```js
G.pick.register('guest', { click: function (target, ev) { openGuestWindow(target.id); } });      // entity kind
G.pick.register('ride.flat', { click: function (target) { openRide(target.el.id); } });          // element type
```

Things without a handler are transparent to clicks. `worldClick`,
`worldRightClick`, `worldHover` events carry the same targets.

### 8.10 View options and ambient

```js
G.render.setOption('grid', true)   // 'heightMarks', 'ownership', 'underground', 'edgeScroll'
G.render.setOption('hide.scenery', true)        // hide.<category>
G.render.setOption('seeThrough.ride', true)     // seeThrough.<category>
G.render.getOption(path)   G.render.opt   G.render.categories
G.render.setAmbient({ tint: 'rgba(20,30,80,0.25)' | null, rain: 0..1 })   // weather / night
G.render.background = { top, bottom }           // sky gradient
G.render.setSurfaceStyle(id, {color, alt})   G.render.setEdgeStyle(id, {color})   G.render.flushTerrain()
```

Categories: `scenery path ride shop misc` (elements, from the element type or
the drawer) and `guest staff vehicle` (entity providers).

### 8.11 Frame and stats

`G.render.frame()` draws all views (called by boot). `G.render.perf`:
`{frameMs, fps, tiles, els (ops), ents, cells, clips}` (`clips` = tiles drawn
through a cliff clip); see `G.debug.perf()`.

Memory: terrain cells share one budget across all zoom levels and rotations
(`G.render.cellBudgetMB`, default 96; cells on screen are never dropped), and
the caches of zoom / rotation combinations no live view shows are released
as soon as a view leaves them. `G.render.cellStats() -> {cells, bytes,
caches}`; sprites: `G.sprites.stats()` (8.4). Fresh terrain cells are
painted within the frame's budget too, nearest the middle of the view
first; meanwhile the cells of the last zoom, or the map's outline in the
ground colour, stand in (cells are 128 px at zoom 0.25).

A view can follow something that moves: `view.followWith(fn)` (`fn() ->
{x, y, z} | null`, asked every frame; null ends it) and `view.unfollow()`.
On the main view any other move of the camera (`centerOn`, `panPx`: a
drag, the keys, the minimap, `G.ui.goTo`), Escape and a new game end it
too; it emits `viewFollow` (view, true | false). The tracked rides use it
for "Follow train" (`docs/api-track.md` section 5).

Per frame, boot (`99-boot.ui.js`) runs: `G.sim.advance(dt, budget, cap)` (sim
ticks within a budget of `G.frameLoop`), `G.save.pump(3)` (a slice of a pending autosave),
`G.input.update(dt)` (camera keys, coalesced hover), `G.ui.frame(t)`
(bindings every 250 ms, or on the next frame after `G.ui.invalidate()`; an
action, a tool change and a window opening or closing invalidate by
themselves), `G.render.lowDetail.update` (8.13), `G.render.frame()`.
Nothing runs while the page is hidden, and coming back does not jump;
leaving the page writes the autosave slot. A renderer that throws is
retried once a second.

The frame loop (`G.frameLoop`, for slow machines): a gap between frames
counts as `dtMax` (250 ms) at most, and the sim may owe the ticks of such a
gap, so a machine whose frames take 100 to 250 ms keeps game time at 1x.
The sim gets `simMs` (12 ms) a frame, and `simMaxMs` (40 ms) after a frame
that had to let ticks go (`G.sim.ticksDropped`). At 4x and 8x the sim comes
first: while it is behind, only one frame in `gapMs` (150 ms) draws the
picture; the frames between run the sim, the input and the UI and leave
the picture as it is (`G.frameLoop.skipped` counts them). On a machine that
keeps up, every frame is drawn as before.

Animation clocks for drawers and providers: `G.render.simTime` (sim ticks as a
float; stands still while paused, so use it for ride and guest animation
frames) and `G.render.time` (real ms; for UI effects).

---

### 8.12 Art skins (`72-skins.ui.js`, `74`-`77` classic files)

The look of the world is an art skin: a record of tables, switched at
runtime without a reload (`docs/fusion/PLAN.md` 4.1). `flat` is the game's
own art and the default; `classic` (A's pixel look) inherits every entry
it lacks from `flat`. The full table list and each builder's signature
are in the header of `src/72-skins.ui.js`.

```js
G.skins.register(id, {label, fallback: 'flat', post: {name: cfg}, palette, terrain, path,
                      scenery, flat, shop, hut, track: {families, station, supports}, car, peep, fx, minimap})
                                 // registering again merges table by table; returns the record (kept by reference)
G.skins.set(id[, {keep}])        // false for an unknown id; emits 'skinChanged' (id, prev); pref 'skin.art'
G.skins.resolve(table, id)       // active skin's own -> fallback's (with the active post) -> placeholder
G.skins.source(table, id)        // 'native' | 'fallback' | 'placeholder' | null
G.skins.table(skinId, table)     // the table object, created when missing (for registration calls)
G.skins.placeholder(table, b)    G.skins.definePost(name, fn(builder, {table, id, skin, from, cfg}) -> builder | null)
G.skins.touch()  G.skins.version()  G.skins.get(id)  G.skins.ids()  G.skins.id()  G.skins.current()  G.skins.TABLES
```

Rules:

- Drawing code calls `G.skins.resolve(table, id)` and never reads a table
  directly. Registration calls (`G.rides.gfx.register`, scenery `ART`,
  `defineFamily` ...) keep working: they write into the `flat` tables.
- Modules that keep sprite handles drop them on `skinChanged`. Sprite keys
  are prefixed with `G.sprites.prefix` (`'<skin>:'`); a switch also
  clears the sprite cache and the terrain cells and refills `G.gfx.PAL`.
- A finish (post) may give a record it serves from the fallback a
  `finish(spec) -> spec`; code that turns such a record into a sprite spec
  applies it (`36-scenery` pieces and thumbnails, `40-rides` static sprites
  and previews).
- `classic`'s `pixelise` finish (`G.classic.pixeliseFinish`) wraps the
  spec-returning path and hut builders and gives scenery, flat-ride and shop
  records `finish`. Track, terrain, people, cars, fx, colours and the
  minimap are handed over untouched (flat look) until native classic art
  exists. Native classic art goes into `G.classic.skin.<table>` (the record
  the registry holds) or through `G.skins.register('classic', {...})`.
- Native classic art (stage 4B), one file per area, each lifted block
  headed with its A source:
  - `75-classic-terrain`: the terrain tables (A's ground sprites on the
    L-px grid with this game's corners and saddle rule, cliff patterns
    anchored in map space, water and its 8-frame ripple layer, park fence,
    sky, minimap colours); its water mask reuses the flat painter.
    `G.classic.terrain.stats()`.
  - `75-classic-peeps`: the person kit behind `peep` (part sprites keyed
    by their own colours, each part owning its outline pixels so the stack
    equals A's whole figure; flat LOD sprites below 0.75 device px per
    L-px; `G.classic.riderHead`, `G.classic.peeps.stats()`).
  - `76-classic-scenery`: 64 scenery ids (trees, objects, walls through
    A's wall painter; `.classic.kind` tells native from pixelised) and the
    ownership colours (`R.OWN_FILL`, `R.OWN_RIM`, `R.OWN_RIM_FAINT`, set
    on `skinChanged`); its park fence defers to 75's. Its painters and
    `obj` / `wall` registration are `G.classic.scenKit`.
  - `76-classic-themes` (stage 5): the 65 pieces A never had (landmarks,
    B's themed sets, big pieces at their footprint, ornaments, water
    pieces, beds; gates, arches and fences as new wall styles), painted
    in A's manner; no scenery id is left to the pixelise finish.
  - `76a-classic-items` (stage 5): the rest of table `path`: A's bench,
    bin and lamp, signpost, queue board, no-entry marks, A's litter and
    vomit, cutting colours, posts under raised paths.
  - `76a-classic-paths`: path tops, slopes and railings (table `path`:
    `tile`, `slope`, `railing`): A's per-pixel textures and kerbs
    rasterised at the sprite's device scale, A's thin railings.
  - `77-classic-rides`: A's ride-art context `G` on the fused pen; one
    drawing feeds base, anim and front through `G.mv`, and static items in
    front of a moving one are redrawn; flat rides, shops, huts (per ride
    category) and the park gate (A's three tiles with the ticket booths,
    the Closed plate while the park is closed). The anim of a frame is recorded once and
    replayed for each column strip (paths outside the strip skipped), and
    held one frame at 60 Hz.
  - `77-classic-track`: a sample adapter from `def.pts` to A's samples,
    A's track painters per family, stations, supports and car finish,
    A's rider busts in upright cars.
- `G.classic` also holds A's pixel toolkit (ramps, palette, noise, `Buf`,
  outline / EPX / snapOutline, `Iso`) and `G.classic.spec({img, ax, ay,
  scale})`, which turns an A sprite into a sprite spec.
- Material textures (`G.classic.tex`, 74): no classic surface is a plain
  block of colour. A material (grain, canvas, speck, gravel, grass,
  leaf, plank, deck, vgrain, shingle, brick, metal, paving, glass; the
  shade dithers shade1, shade2 and lit1; mottle for Buf art) is a
  brightness factor per texel on a 32 x 16 tile. Canvas art lays it as
  an overlay pattern filled over a face just filled (`overlay(mat,
  slope, s)`, device-aligned texels; `overlays(s).get(mat, slope)`
  without a key string). The patterns do not depend on the colour (a
  few dozen in a park, made once): the static layers lay them into the
  cached sprites (ride base/front, stalls, huts, the gate, walls,
  stations); the per-frame layer (a moving ride part, a static part
  drawn again over one) lays the same overlay after its plain fill at
  lod 2 only (zoom >= 1; below that it is plain) and on faces of 2000
  device px or more. A turning canopy (carousel, teacups, swing chairs)
  is a picture per step of its turn (`canopy()`, 77: 12 steps cover
  every angle, 12 MB at most). No pattern is made per frame. Buf art
  takes `bufTex(R, i, mat, slope)` (ramp steps moved per L-px); `Iso` boxes, cylinders and balls take
  A's soft mottle by default (`opt.mat` another, `opt.plain`: A's
  dithered ramp alone), and the theme pieces end with
  `speckle(b)` (stone speckle on greys, a sparse dither on paint) on
  5 x 5 L-px blocks that are still one colour. The ride context picks a
  face's material from `o.mat`, then `G.mat`, then the base colour
  (`MATOF`), else grain; roofs, hulls and windows name theirs, planks on
  a level face lie as a deck, narrow timber uprights take vgrain, and
  every canvas cone and valance gets seams, a dithered shade ramp per
  panel, a lit hem and the canopy's shadow under its rim. Drums (`cyl`)
  fill a stepped ramp of hard bands under their material.
  `tools/classic-flatfill.mjs` measures what is left flat (neighbours
  within FLF_TOL of sum |dRGB| count as one colour, so a faint dither
  or a smooth gradient still reads as flat).

Checks: `test/skins.test.mjs`, `test/skins-classic.test.mjs` (every
catalogue id resolves), `tools/skin-shots.mjs` (`SKS_SKIN=classic`; fails
on missing-art magenta), `tools/skin-switch.mjs`, `tools/ui-classic-core.mjs`, and per classic file
`test/classic-{terrain,peeps,scenery,track}.test.mjs`,
`test/skins-classic-rides.test.mjs` and `tools/ui-classic-*.mjs`.

### 8.13 Slow machines: entity groups, strip culling, low detail

Measured against a machine five times slower than the dev machine
(`docs/perf-lowend.md`), three mechanisms of the renderer cut what a frame
costs; the first two leave the picture as it was.

* **Entity groups.** `view.beginGroup()` ... `view.endGroup()` round the
  adds of one thing (a person's legs, torso, head, item): if they are all
  sprites sorted at one position they go in as ONE entity whose sprite is
  their composite (`G.sprites.compose(parts, dx, dy, k)`: the parts at the
  device pixels their own blits would hit, in the order they would be
  drawn, on atlas pages of its own), made once and kept per scale
  (`G.render.groupMB`, 48 MB; `G.render.groupNewMax` new ones a frame);
  until it has pixels, or when the parts would not be drawn as a block,
  they go in one by one. `G.render.groupedAdd(add)` wraps a person kit's
  `add` so that every person who holds still is a group (walkers are not:
  their composites were made far more often than used). `G.render.groups
  = false` turns it off; `G.render.groupStats()`.
* **Strip culling.** A ride's moving parts are drawn once per column strip
  of its footprint, clipped to it; their pen (`pen.cull`, `pen.xa`,
  `pen.xb`, 8.5) leaves out box, poly, line, path, disc and ball shapes
  that lie wholly outside the strip.
* **Low detail** (`G.render.lowDetail`, option "Crowd detail": `detail` =
  `'auto'` | `'full'` | `'low'`): people drawn as one small figure each (the
  zoom 0.5 picture of the flat kit) at every zoom and in both art skins.
  `'auto'` turns it on only while frames are slow (the average frame
  interval over `slowMs`, 36 ms, and the renderer over `renderMs`, 15 ms a
  frame, for `armMs`, 2 s) and off again, at the earliest `holdMs` (10 s)
  later, once for `armMs` either frames come faster than `fastMs` (24 ms) or
  the full picture would be cheap again: the renderer's cost times `ratio`
  (full over simple, measured `armMs` after it went on) under `offMs`
  (11 ms), or the interval plus the crowd's share under `slowMs` - 8. The
  off test reads the renderer's own cost, so a display or browser that paces
  frames at 30 Hz does not keep it on. A machine that draws 30 frames a
  second never sees it. Event `lowDetail` (on).
* **Frame loop at 4x / 8x** (`G.frameLoop`): while the sim is behind, a
  picture once `drawShare` (4) times the renderer's cost has passed since
  the last one (at most `gapMs`, 150 ms): the picture gets about a quarter
  of the time on any machine.
* **Picking** (`view.pick`): the candidates under the pointer are drawn
  each into a pixel column of their own and read back 64 at a time (a read
  costs about 0.2 ms however little it reads).
* **Lazy sprite specs** (`G.sprites.makeMs`, 6 ms): inside a budgeted frame
  `get()` runs makes for that long; past it, a sprite is cached lazy (no
  spec, size 0) and made when a later frame has time.

The classic skin's `stampBuf` (74-classic-core.ui.js) keeps a canvas of its
own for a picture stamped a second time (coaster riders, every frame), so
later stamps draw it instead of putting its pixels again.

The classic skin's own levers (docs/perf-lowend.md section 11), each with
a switch for comparisons:

* **Ride layers** (`G.classic.rideLayer`, 77-classic-rides.ui.js): a
  ride's moving parts are recorded once a frame (as before) and the record
  is painted once into a canvas of the ride's own, on whole device pixels
  with its origin on a multiple of 128 x 64 device px (the overlay
  patterns keep their phase); every column strip draws its columns of that
  canvas instead of replaying the record. The recorder keeps the box of
  what it records; picks, ghosts, other canvases and records with text or
  a transform of their own replay as before. The moving parts set their
  own line caps and joins (butt, round), so a layer does not depend on the
  drawer before its first strip. A layer not drawn for 300 frames gives
  its canvas back, and the live layers' bytes are declared to the sprite
  budget as `G.sprites.reserve('classic.rideLayers', bytes)`
  (`G.classic.rideLayerStats()`: live canvases and bytes).
* **Still rides** (`G.classic.rideStill`): the same pose (plus riders,
  mode, colours, view, canopy pictures and, for five arts, a clock step)
  reuses the last record; a record equal to the last keeps the painted
  layer, which is painted again only when a rider's sprite had no pixels
  (`G.rides.gfx.missed`). Drum ramps are kept gradient objects
  (`cylRamp`).
* **Support sprites** (`G.classic.supportSprites`, 77-classic-track.ui.js):
  a piece tile's supports are a sprite per rotation and scale, made again
  after a non-cosmetic `mapChanged` within two tiles. Each draw of a
  sprite adds the posts it holds to `G.rides.trackUi.count`, as drawing
  them did.
* **Rider busts** (`G.classic.riderSprite`, 75-classic-peeps.ui.js): the
  busts in classic cars are atlas sprites, not stamps.

Checks: `tools/ui-perf.mjs` (browser), `tools/pixel-compare.mjs` (the
picture against main's), `tools/perf-lowend.mjs` and `tools/perf-ab.mjs`
(the cost).

---

## 9. Input, tools, shortcuts (`73-input.ui.js`)

Camera: right or middle drag scrolls; left drag scrolls when no tool is
active; wheel zooms about the cursor; arrow keys / WASD scroll; optional edge
scrolling; one finger drags, two fingers pinch and pan; `Q` / `E` rotate.

### 9.1 Tools

```js
G.tools.activate({
  id: 'path.build',
  cursor: 'crosshair',
  water: true,                 // false: pick the lake bed instead of the water surface
  onHover(p) {},  onDown(p) {},  onDrag(p, start) {},  onUp(p, start) {},
  onKey(ev) { return handled; },
  onRightClick(p) { return handled; },   // true: the tool used the right-click (removed what was under it)
  onCancel() {},
  drawOverlay(view, ctx) {},
  window: 'paths',             // id of the tool's options window: they open and close together
});
G.tools.cancel()   G.tools.toggle(tool)   G.tools.isActive(id)   G.tools.active
G.tools.setTip(text, kind)    // label following the cursor; kind 'cost' | 'error' | 'info'; null hides
G.tools.link(toolIdOrPrefix, windowId)   G.tools.windowOf(tool)   G.tools.isToolWindow(id)   G.tools.settle()
```

One tool at a time. Escape or a right-click (without drag) cancels, unless
the tool's `onRightClick` returns true (the path and scenery tools remove
the thing under the pointer and stay); cancel clears ghosts and the tip.

**The tool rule.** A tool and its options window are one thing: when the
tool ends its window closes, when the window closes the tool is cancelled,
and only one tool window is open at a time. Escape with no tool active
closes the frontmost window. Every module names the window of its own tools,
with `window:` on the tool object or, for a catalogue that opens before its
tool is armed (the ride menu), with `G.tools.link` in its UI file; nothing is
wired in the boot file. Inspectors (a ride, a guest, a staff member) that
merely start a tool are not linked and stay open. Details, touch and wheel
handling: `docs/api-shell.md`; checked by `tools/toolrule.mjs`. `onDrag` / `onUp` only go to the tool that
received the `onDown` of that drag (a tool activated while the button is
held gets nothing of it). `onKey` also receives auto-repeat (`ev.repeat`).
The pointer record `p`:

```
onMap            false when not over terrain (then x, y, ... are undefined)
x, y, z          tile and height at the hit       wx, wy, fx, fy   world / in-tile position
corner, edge     nearest corner / edge            center, water
face             set when a cliff face was hit: map direction of that edge (x, y = owning tile)
px, py           canvas position (CSS px)         shift, ctrl, alt, button
pick(opts)       topmost element / entity / tile under the pointer
atHeight(z)      the pointer on the plane z: {x, y, wx, wy, fx, fy, z, inMap} (view.screenToPlane)
```

`G.input.pointer()` returns a fresh record for the last pointer position (use
after a key changed the tool state). Typical hover handler:

```js
onHover: function (p) {
  if (!p.onMap) { G.render.clearGhosts(); G.tools.setTip(null); return; }
  var r = place({ x: p.x, y: p.y }, { test: true });
  G.render.setGhosts([{ x: p.x, y: p.y, el: { t: 'path', z: r.z || G.map.maxZ(p.x, p.y), top: 99 } }]);
  G.tools.setTip(r.ok ? G.fmt.money(r.cost) : G.tErr(r), r.ok ? 'cost' : 'error');
}
```

### 9.2 Shortcuts

```js
G.keys.register({ id: 'paths', key: 'p', label: 'path.title', fn: function (ev) {}, repeat: false,
                  alt: ['='], group: 'build', when: function () { return true; } });
// key: 'p', 'Shift+p', 'Ctrl+s', 'Escape', 'F2', '+', ' '
// alt: further keys of the same command; group: heading in the shortcut list
// ('view' | 'time' | 'build' | 'manage' | 'system'); when: listed and live only while true
G.keys.note({ id: 'path.build', keys: ['Enter', 'Backspace'], label: 'path.key.build', tool: 'path.win.title' });
G.keys.list()   G.keys.notes()   G.keys.display(key)   G.keys.displayAll(shortcut)   G.keys.blocked()
```

The shortcut list of the game menu and the help page (`G.ui.keyList()`) is
built from this registry. A key that only a tool's `onKey` understands is not
registered; the module that owns the tool describes it with `G.keys.note`
in its UI file (`tool` is the i18n key of the tool's name, shown before the
text), so the list is complete without anybody keeping it by hand.

A shortcut fires once per key press (`repeat: true` to also fire while the
key is held). Keys are ignored while typing in a text field, and entirely
(`G.keys.blocked()`: shortcuts, tool keys, camera keys) while the title
screen is up or a modal dialog is open. Sliders and dropdowns give the
keyboard back as soon as a value is chosen. The active tool's `onKey` runs
first.

---

## 10. UI (`80-ui` to `86-syswin`, `style.css`)

DOM overlay above the canvas. Theme tokens are CSS variables in
`src/style.css` (`--paper`, `--ink`, `--accent`, `--teal`, ...); reuse the
`w-*` classes. A feature may ship `src/NN-name.css`.

### 10.1 Elements and bindings

```js
var h = G.ui.h;
h('div.cls1.cls2', { text, class, style: {}, on: { click: fn }, tip: 'i18n.key', attrs: {} }, child, ...)
G.ui.clear(el)     G.ui.str(keyOrFn, params)
G.ui.bind(fn)              // fn runs now and ~4x per second while its window is open
G.ui.bindText(el, getter)  // live text
G.ui.refresh()   G.ui.invalidate()   // refresh now / on the next frame
```

Bindings are the refresh mechanism: a window is built ONCE; widgets register
bindings that update the DOM only when a value changed. Do not rebuild the
body on a timer.

### 10.2 Windows

```js
var win = G.ui.openWindow({
  id: 'ride:17',                 // same id again = focus (and rebuild if args changed)
  title: 'ride.win.title',       // i18n key or function (win) -> text
  icon: 'ride', w: 340, h: undefined,
  tabs: [{ id: 'main', icon: 'ride', title: 'ride.tab.main', build: function (body, win) {} }, ...],
  build: function (body, win) {},   // when there are no tabs
  update: function (win) {},        // every refresh (~4x per second)
  onClose: function (win) {},
  keepAcrossGames: false,           // true: survive a new game / load (system windows)
}, args);
G.ui.closeWindow(id)  G.ui.getWindow(id)  G.ui.toggleWindow(def, args)  G.ui.closeAllWindows()
win.args  win.tab  win.setTab(id)  win.rebuild()  win.refresh()  win.close()  win.focus()  win.onDestroy(fn)
```

New windows open down the left edge, then the right, never over the toolbar
or the status bar, and reopen where they were dragged to; at most five
inspectors of one kind stay open (`docs/api-shell.md`, "Windows").
Draggable by the head, focus z-order, kept on screen on resize, rebuilt on
language change, position remembered per id. `win.onDestroy(fn)` runs on
close and before every rebuild (unsubscribe events there).

**Every window closes when the game is replaced** (`gameUnload`: new game,
load, import), because its `args` and bindings refer to the old state. So an
inspector never has to guard against a vanished game; it still has to cope
with its own subject disappearing during play (a guest leaving, a ride
demolished): close the window or show a placeholder from `update`.
`G.ui.currentWindow()` is the window being built (inside a build callback).

### 10.3 Widgets (`G.w`)

Options named `get`, `count`, `disabled`, `active`, `series`, `options` (when
a function) are getters re-evaluated on refresh. `label` / `tip` /
`placeholder` are i18n keys or functions.

```js
W = G.w
W.row(...children)  W.col(...)  W.group(titleKey, ...children)  W.spacer()
W.label(textOrGetter, cls)      W.kv(labelKey, valueGetter)     W.icon(name, size)
W.button({ label, icon, tip, onClick, disabled, primary, danger, small })
W.iconButton({ icon, tip, onClick, active, disabled, size })
W.toggle({ label, get, set, tip, disabled })
W.tabs({ tabs: [{ id, label, icon, tip }], get, set })               // segmented control
W.dropdown({ options: [{ value, label }] | getter, get, set, width })
W.spinner({ get, set, min, max, step, format, width, disabled })     // press and hold repeats
W.price({ get, set, min, max, step })                                // cents; 0 shows "Free"
W.slider({ get, set, min, max, step, format, width })
W.textInput({ get, set, maxLength, placeholder, width })
W.swatches({ colors, get, set })
W.bar({ get /* 0..1 */, color /* string | (v) => string */, label, width })
W.list({ height, rowH, count, row(i, el), onClick(i, ev), selected(i), empty })   // virtualised
W.chart({ w, h, series() /* [{color, data, label}] */, min, max, format, zeroLine })
W.viewport({ w, h, x, y, z, zoom, rot, follow, onClick })            // wrapper.view is the view; cleans up with its window
W.confirm({ title, text, params, yes, no, danger, onYes, onNo })     // = G.ui.confirm
W.tip(el, tip)
```

`W.list` keeps only the visible rows in the DOM: 3000+ rows are fine. `row`
is called on scroll and on every refresh, so make it cheap (compare before
writing: `if (el.textContent !== s) el.textContent = s`). Rows are one line
with an ellipsis; set `el._tip` (text or function) for the full text.

`W.confirm`: keyboard focus moves into the dialog, onto Cancel when
`danger` is set and onto the confirming button otherwise; Enter / Space
press the focused button, Escape cancels, auto-repeat does nothing, and no
key reaches the game or the button that opened the dialog. Use `danger` for
anything destructive.

### 10.4 Toolbar and status bar

```js
G.ui.toolbar.add({ id, icon, tip, order, group, onClick(buttonEl), active(), hidden(), text(), key });
G.ui.toolbar.group(id, { order, align: 'left' | 'right' })   G.ui.toolbar.remove(id)   G.ui.toolbar.el(id)
```

Groups: `system` (0), `view` (10), `build` (20), `manage` (30), `info` (40)
on the left; `speed` (80), `misc` (90) on the right. Suggested: construction
tools in `build` (terrain 10, paths 20, scenery 30, rides 40, shops 50),
management windows in `manage` (park 10, finance 20, guests 30, staff 40,
research 50, marketing 60), `info` for map / awards / news. `key` only shows
the shortcut in the tooltip; register it with `G.keys`. The toolbar wraps to
more rows on narrow pages; `G.ui.safeTop` is its measured bottom edge, and
windows, the window cascade and the toasts stay below it.

```js
G.ui.status.add({ id, order, icon /* name or getter */, text /* getter */, tip, onClick, cls });
```

Status items also take `hidden()` and `tone()` ('' | 'warn' | 'bad').
`G.ui.advisor.add({id, order, icon, check() -> null | {text, tip, tone,
onClick}})` puts a warning chip at the end of the bar while its check
reports (stock checks: overdrawn, broken ride with no mechanic coming, lost
guests, dirty paths). `W.chart` draws round ticks, a legend, month labels
and a read-out under the pointer. All of it: `docs/api-shell.md`.

Built-in ids: `cash` (10), `guests` (20), `rating` (30), `date` (40),
`goal` (45, scenarios), `weather` (50). Re-adding an id replaces the item, e.g. the
weather module replaces `weather`, the economy module re-adds `cash` with an
`onClick` that opens the finance window.

### 10.5 Feedback

```js
G.ui.toast(keyOrText, { kind: 'error' | 'good' | 'info', params, ms, top })
G.ui.toastResult(result) -> result          // a refusal, shown beside the pointer (top: true forces a toast)
G.ui.floatText({x, y, z}, text, { color, life, size })   // rises from a world position
G.ui.confirm({...})   G.ui.tip(el, tip)
G.ui.goTo(x, y, z)    G.ui.locateNews(item)
```

Money events with a position float automatically.

### 10.6 Icons

`G.icons.el(name, size)` returns an inline SVG using `currentColor`.
`G.icons.register(name, svgInnerMarkup)`: 24 x 24 viewBox, stroked 2 px round
lines by default (`fill="currentColor"` to fill). Present:

```
menu save load gear close check plus minus info warn pencil trash up down left right chevDown chevUp
bug cube pause play fast zoomIn zoomOut rotCW rotCCW eye grid globe target map calendar sound mute music
coin chart bank ticket park star trophy bell megaphone flask land door sun cloud rain
guest guests staff wrench broom shield smile heart
ride coaster shop food path queue terrain water tree fence bulldoze bench lamp restroom firstaid
```

### 10.7 Title screen, system windows

```js
G.ui.title.set(function (container, api) { ... })   // replace the title screen (G.w widgets are live there)
//   api.startSandbox({seed, size, noMoney})   api.continueGame()   api.hide()
G.ui.title.show()   G.ui.title.hide()   G.ui.title.visible   G.ui.title.demo
G.ui.openMenu(tab)  G.ui.openViewOptions()  G.ui.openNews()  G.ui.exportSave()  G.ui.importSave()
G.ui.addMenuTab({ id, icon, title, order, build(body, win) })   // game menu: game 10, save 20, options 30, keys 90
G.ui.addOption({ id, order, build() /* -> element */ })          // extra row in the Options tab
G.ui.newsIcons[kind] = 'iconName'                                // icon of a news kind in the ticker
G.render.categories.push('boat')                                 // extra hide / see-through row; add string 'view.cat.boat'
G.ui.setHudVisible(bool)   G.ui.onInit(fn)   G.ui.layer.{hud, windows, toasts, title, modal}
```

A game always exists (boot creates one behind the title screen), so module
code may assume `G.state` is set once `G.ready` is true.

**While the title screen is up, no game is being played.** `show()` sets
`G.save.suspended` (no autosave, no quick save, `toSlot` refuses), turns
shortcuts and camera keys off and closes all windows. The park boot creates
is a backdrop (`G.ui.title.demo === true`) and keeps running; a real game
left through "back to title" is paused, and `hide()` resumes it at its old
speed. Escape goes back from every title page (`G.ui.title.onBack`). The
game menu has four tabs (game, save and load with named slots, options,
keyboard and mouse); a sandbox park is started from the title's sandbox
page only. A screen built with `G.ui.title.set` starts or loads the real game
with `G.newGame` / `G.save.fromSlot` (or the `api` helpers) and then calls
`api.hide()`; scenario code that starts a game from inside the sim must do
so through `G.sim.defer`.

---

### 10.8 Shell skins (`79-shell-skin.ui.js`)

The chrome is the other skin axis (`docs/fusion/PLAN.md` 4.2). Every
colour, radius and shadow of `style.css` and of the module stylesheets is
a token in `:root`; rules only read tokens (`test/shell-skin.test.mjs`).
A shell skin overrides tokens and, where needed, rules, scoped under
`html[data-skin=<id>]`. `modern` is `style.css` itself.

```js
G.shellSkin.register(id, {label, css, icons: {set, svg, alias, viewBox, stroke},
  chart: {bg, ink, grid, axis, tipBg, tipInk, series, muted, year, rule, dot},
  window: {accent: 'title' | 'stripe' | 'none'}, hud: 'classic' | 'modern', logo, font: {family, size, sizeZh},
  sounds: {name: fn(ac, dest, t, opts)}})
G.shellSkin.set(id[, {persist, force}])  // unknown -> modern; swaps <style id="skin">, html[data-skin],
                                         // html[data-win-accent], icon set, UI.reskin(); pref 'skin.shell'; event 'shellSkin'
G.shellSkin.get(id)  list()  each(fn)  id()  def()  chart()  seriesColor(c, i)  logo()  hud()  sound(name)
```

- `UI.reskin()` rebuilds every window and emits `uiRebuild` (toolbar,
  status bar, title, safe areas follow).
- A window def's `accent` colour, else `UI.accentOf(def.id)` from
  `UI.accents` (per kind), sets `--wc --wc-hi --wc-lo --wb --wb-hi --wb-lo
  --wbtn --wtab` and `data-accent` on the window; only skins whose
  `window.accent` is not `'none'` show it.
- `W.chart` reads `G.shellSkin.chart()`; a series colour may be a palette
  index. `G.icons.addSpec/use/lookup`: a name the active set lacks falls
  back to `stroke24` (and through the alias table).
- `G.audio.play` plays `G.shellSkin.sound(name)` in place of the
  registered synth when the active skin has one.
- `79a-classic-shell.ui.js` registers `classic`: A's bevelled chrome
  (every rule scoped), the `color20` icon set (A's icons, new ones in its
  manner, an alias table from the stroke24 names), A's dark chart palette,
  the classic HUD layout, the title logo and A's click. Checks:
  `test/classic-shell.test.mjs`, `tools/ui-classic-shell.mjs`,
  `tools/classic-matrix.mjs` (the window matrix with classic held).

## 11. Audio (`84-audio.ui.js`, `92-sound.ui.js`)

Reference: `docs/api-audio.md`. In short: sim code asks for a sound with
`G.sfx(name, where)` (an event, so it works headless and costs nothing
there); the audio layer plays the sound registered under that name, quieter
with distance from the view centre and with the zoom.

```js
G.audio.register(name, function (audioCtx, dest, time, opts) { ... }, { minGap, bus, weight, dur, priority });
G.audio.play(name, { gain, pan })   G.audio.has(name)   G.audio.names()
G.audio.tone(ac, dest, t, {...})    G.audio.noise(ac, dest, t, {...})   G.audio.locate(x, y, z) -> {gain, pan} | null
G.audio.mix() -> {master, sfx, amb, music, muted}   G.audio.set(name, 0..1)   G.audio.setMuted(bool)   G.audio.muted()
G.audio.context()   G.audio.bus(name)   G.audio.onStart(fn)   G.audio.level(bus)   G.audio.worldActive()
G.audio.stats()     G.audio.measure(name, opts, seconds)      // voice counts; an offline render of one sound
```

* `84-audio.ui.js` is the engine half: the context (created on the first
  user gesture, never before), three buses (`sfx` effects, `amb` ambience,
  `music`) into a master with a limiter and a soft clipper, the mixer saved
  with the UI settings (`skyrail.audio`), hard voice limits, the pause rule
  (ambience and music are silent while the game is paused or the page is
  hidden; effects are not), and six fallback beeps for the names the engine
  itself asks for.
* `92-sound.ui.js` holds every sound of the game and registers the full set
  over the fallbacks: 29 one-shots (`G.audio.names()`), the positional
  ambience steered ten times a second from the game state and the main view
  (crowd, coaster rumble and chain lift, water, rain, wind, birds, stalls,
  ride machinery), and nine original fairground tunes played on persistent
  oscillators. Nothing in it touches the sim RNG or the game state.
* **A feature module registers no sound of its own.** It calls `G.sfx` with
  a name from the table in `docs/api-audio.md`; a new name is added in
  `92-sound.ui.js` (a new flat ride type: its tables `RIDE_MUSIC`, `THRILL`,
  `MOTION`; a new track family: `PROFILES`). `test/audio.test.mjs` renders
  every sound on a fake context and fails when one starts more source nodes
  or rings longer than it declares.
* The title tune plays over the title screen: after the first click or
  key on a fresh page, and again after "Quit to title" (since `1f5d58f`;
  it stops when a game starts). `tools/audio-title.mjs` measures it with
  real clicks and keys in the three engines.
* Nobody has listened to any of it: all checks are measurements
  (`tools/audio-check.mjs`, `tools/audio-spectrogram.mjs`).

---

## 12. Debug API (`96-debug.js`, `96-debug.ui.js`)

Headless and browser:

```js
G.debug.newSandbox({ seed, size, noMoney, cash }) -> summary
G.debug.ff(nTicks)             // fast-forward synchronously
G.debug.summary()              // map size, date, cash, element counts by type, modules, errors
G.debug.hash()                 // FNV hash of the whole state (determinism checks)
G.debug.example(true)          // enable the example feature     G.debug.stress(3000, 1500)
```

Browser only:

```js
G.debug.play()                 // leave the title screen
G.debug.cam(x, y, z?)   G.debug.zoom(z)   G.debug.rot(r)   G.debug.view()
G.debug.speed(s)   G.debug.lang('zh')
G.debug.screen(x, y, z?) -> {x, y}     // page position of a world point (for scripted clicks)
G.debug.at(px, py) -> {tile, pick}     // what is under a page position
G.debug.perf() -> {fps, frameMs, tickMs, ticks, tiles, ops, ents, cells, clips, sprites, spriteMB,
                   cellCount, cellMB, zoom, rot, size}
G.debug.measure(ms) -> Promise<{fps, frameMs, tickMs, worstFrameMs, frames}>
G.debug.bench(n) -> average ms of n back-to-back draws of the main view
```

---

## 13. How to add a feature module

The example pair `src/97-example.js` + `src/97-example.ui.js` and
`test/example.test.mjs` show every step in running code (enable with `#dev`).
Walkthrough for a hypothetical "benches" feature:

**Step 1. Sim half: `src/36-benches.js`**

```js
(function () {
  'use strict';
  var G = globalThis.G, M = G.map;
  var COST = 5000;

  M.registerElementType('bench', {
    category: 'scenery', nameKey: 'bench.name',
    remove: function (x, y, el, opts) { return B.remove({ x: x, y: y }, opts); },
  });

  var B = G.benches = {
    place: G.defineAction('bench.place', {
      category: 'landscaping',
      check: function (a) {
        if (!M.inBounds(a.x, a.y)) return G.fail('err.offMap');
        if (!M.isFlat(a.x, a.y)) return G.fail('bench.err.flat');
        var z = M.minZ(a.x, a.y), r = M.checkFree(a.x, a.y, z, z + 3, { t: 'bench' });
        return r.ok ? G.ok(COST, { z: z }) : r;
      },
      apply: function (a, r) {
        r.el = M.addElement(a.x, a.y, { t: 'bench', z: r.z, top: r.z + 3, dir: a.dir | 0, id: G.newId() });
        G.state.benches.count++;
        G.sfx('build', { x: a.x + 0.5, y: a.y + 0.5 });
      },
    }),
    remove: G.defineAction('bench.remove', {
      category: 'landscaping',
      check: function (a) {
        var el = M.findElement(a.x, a.y, 'bench');
        return el ? G.ok(-COST / 2, { el: el }) : G.fail('err.nothingHere');
      },
      apply: function (a, r) { M.removeElement(a.x, a.y, r.el); G.state.benches.count--; },
    }),
  };

  G.registerModule({
    name: 'benches',
    init: function (state) { state.benches = { count: 0 }; },
    load: function (state) { if (!state.benches) this.init(state); },
  });

  G.i18n.add({
    en: { 'bench.name': 'Bench', 'bench.err.flat': 'Benches need flat ground', 'bench.tool': 'Place benches' },
    zh: { 'bench.name': '长椅', 'bench.err.flat': '长椅只能放在平地上', 'bench.tool': '放置长椅' },
  });
})();
```

**Step 2. Test: `test/benches.test.mjs`**

```js
export default async function (G, t) {
  G.newGame({ seed: 1, mapSize: 16, generator: G.mapgen.flat });
  const cash = G.finance.cash();
  t.ok(G.benches.place({ x: 3, y: 3 }, { test: true }).ok);
  t.eq(G.finance.cash(), cash, 'test mode is free');
  t.ok(G.benches.place({ x: 3, y: 3 }).ok);
  t.eq(G.finance.cash(), cash - 5000);
  t.eq(G.benches.place({ x: 3, y: 3 }).err, 'err.obstructed');
  t.ok(G.map.demolish(3, 3, G.map.findElement(3, 3, 'bench')).ok);
  t.eq(G.state.benches.count, 0);
}
```

Run `node test/run.mjs benches`.

**Step 3. UI half: `src/36-benches.ui.js`** (loaded after the engine UI, see 2.2)

```js
(function () {
  'use strict';
  var G = globalThis.G, R = G.render, X = G.gfx;
  var dir = 0;

  function sprite(view, el) {
    // The bench faces map direction el.dir, so the picture depends on the view rotation.
    return view.sprite('bench:' + el.dir + ':' + view.rot, function () {
      return { w: 44, h: 36, ax: 22, ay: 26, draw: function (c) {
        var p = G.iso.pen(c, view.rot), ns = (el.dir & 1) === 0;
        p.box(ns ? -0.3 : -0.12, ns ? -0.12 : -0.3, 0.8, ns ? 0.3 : 0.12, ns ? 0.12 : 0.3, 1.1, X.PAL.wood);
      } };
    });
  }
  R.registerElementDrawer('bench', function (view, ctx, el, x, y, sx, sy) {
    view.blit(ctx, sprite(view, el), sx, sy);
  });
  G.pick.register('bench', { click: function (t) { G.ui.toast('bench.name'); } });

  var tool = {
    id: 'bench.place',
    onHover: function (p) {
      if (!p.onMap) { R.clearGhosts(); G.tools.setTip(null); return; }
      var r = G.benches.place({ x: p.x, y: p.y, dir: dir }, { test: true });
      var z = G.map.maxZ(p.x, p.y);
      R.setGhosts([{ x: p.x, y: p.y, el: { t: 'bench', z: z, top: z + 3, dir: dir } }]);
      G.tools.setTip(r.ok ? G.fmt.money(r.cost) : G.tErr(r), r.ok ? 'cost' : 'error');
    },
    onDown: function (p) { if (p.onMap) G.ui.toastResult(G.benches.place({ x: p.x, y: p.y, dir: dir })); },
    onKey: function (ev) {
      if (ev.key !== 'r') return false;
      dir = (dir + 1) & 3;
      var p = G.input.pointer();
      if (p) tool.onHover(p);
      return true;
    },
    drawOverlay: function (view, ctx) {
      var p = G.input.pointer();
      if (p && p.onMap) view.markTile(ctx, p.x, p.y, 'rgba(80,220,140,0.25)', '#2fbf71', 2);
    },
  };
  G.ui.toolbar.add({
    id: 'benches', group: 'build', order: 35, icon: 'bench', tip: 'bench.tool', key: 'b',
    onClick: function () { G.tools.toggle(tool); },
    active: function () { return G.tools.isActive('bench.place'); },
  });
  G.keys.register({ id: 'benches', key: 'b', label: 'bench.tool', fn: function () { G.tools.toggle(tool); } });
})();
```

**Step 4. Verify**

```
node build.mjs && node test/run.mjs
node tools/shot.mjs --eval "G.debug.newSandbox({seed: 7}); G.debug.zoom(2)" \
  --eval "var p = G.debug.screen(32.5, 32.5); G.ui.toolbar.el('benches').click(); return p" \
  --move 700,450 --out .tmp/shots/bench-ghost.png --click 700,450 \
  --eval "G.debug.rot(1)" --out .tmp/shots/bench-r1.png --eval "G.debug.summary().elementTypes"
```

Read the PNGs, repeat for the other rotations and zoom 0.5, switch language
with `G.debug.lang('zh')`, and check that the console is clean.

### Checklist

* State under one `G.state.<name>` key, JSON only, created in `init`, repaired
  in `load`.
* Every mutation a player triggers is a `G.defineAction` action with a pure
  `check`.
* Sim half never touches DOM / render / UI; randomness only from `G.rng`.
* All strings through `G.t`, both languages, self-contained `G.i18n.add`
  literal.
* Element types registered in the sim half; drawers, providers, pick
  handlers, tools, windows, toolbar buttons in the UI half.
* Flat elements (paths, queues, track beds, tiles) registered with
  `floor: true`; vehicles pushed with `addSpriteSorted` (8.3, 8.7).
* Names shown inside news, thoughts and toasts passed as `{key, params}`
  references, never as translated text (3.4).
* Nothing saves, loads or starts a game from inside a hook: `G.sim.defer`.
* A `test/<name>.test.mjs` that covers the rules and a save round trip.
* Looked at screenshots from four rotations and two zoom levels.

### More worked examples in the tree

| Need | Look at |
| --- | --- |
| Multi-tile object with rotation, supports, strips | `ex.pavilion` in `97-example.js` / `.ui.js` |
| Thousands of moving sprites, LOD, clickable | `ex.dots` provider and `dotSprite` |
| Tool with ghost, cost tip, rotation key, drag painting | `tool` in `97-example.ui.js` |
| Tabbed window, widget gallery, virtual list, embedded viewport | `winDef` in `97-example.ui.js` |
| Window with slots list, confirm dialogs, file import / export | `86-syswin.ui.js` |
| Toolbar buttons with live state, shortcuts | `83-hud.ui.js` |
| Seeded map generation | `16-mapgen.js` |
| Floor elements on the ground and on a bridge, a vehicle sorted at its front end, cliff probes | the "Painter order" block of `tools/smoke.mjs` |
| Deferred end-of-tick work, save suspension | `25-save.js` (autosave), `85-title.ui.js` |

---

## 14. Measured performance

Stress scene: `G.debug.newSandbox({seed: 11, size: 96, noMoney: true});
G.debug.stress(3000, 1500)`: 96 x 96 map, 3000 wandering dots, 1500 elements
(markers and pavilions), view centred on the map, sim running at 1x.
Machine: Apple M4 Max, Chromium 1255 via `tools/shot.mjs --gpu` (Metal, vsync
off, so fps is uncapped), 1400 x 900 CSS px. Reproduce with
`node tools/shot.mjs --gpu --pw tools/perf.mjs` (add `--dpr 2`); it uses
`G.debug.measure(2500)` and `G.debug.bench(40)`.

| Zoom | DPR | fps (uncapped) | draw CPU ms / frame | back-to-back draw ms | tiles visited | draw ops | entities drawn |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 1 | 2373 | 0.25 | 0.35 | 661 | 597 | 356 |
| 1 | 1 | 868 | 0.60 | 1.20 | 1887 | 1883 | 1206 |
| 0.5 | 1 | 314 | 1.46 | 3.93 | 5887 | 4213 | 2816 |
| 0.25 | 1 | 294 | 1.57 | 4.34 | 9186 | 4500 | 3000 |
| 2 | 2 | 2139 | 0.29 | 0.40 | 661 | 597 | 356 |
| 1 | 2 | 787 | 0.69 | 1.20 | 1887 | 1884 | 1207 |
| 0.5 | 2 | 316 | 1.43 | 3.61 | 5887 | 4213 | 2816 |
| 0.25 | 2 | 282 | 1.68 | 3.43 | 9186 | 4500 | 3000 |

Sim: 0.05 to 0.08 ms per tick for 3000 dots. At 8x speed and zoom 1: 834 fps.
"Draw CPU ms" is JavaScript time inside `G.render.frame`; "back-to-back"
includes the canvas flush.

The same script measures the two cases that used to be far worse:

| Case (DPR 1) | Zoom 1 | Zoom 0.5 | Zoom 0.25 |
| --- | --- | --- | --- |
| 3000 dots drawn from 1500 DISTINCT sprites, back-to-back ms | 1.21 | 4.15 | 4.36 |
| Terraced map (4 x 4 blocks at three heights, cliffs everywhere), back-to-back ms | 0.88 | 3.55 | 7.66 |
| ... tiles drawn through a cliff clip | 360 | 1130 | 1861 |

* **Sprite variety is free**: sprites share atlas pages, so 1500 different
  guest sprites cost the same as 6 (before the atlas, 3000 distinct sprite
  canvases cost 17 ms per frame at zoom 0.5).
* **Cliffs cost about 2 microseconds per affected tile** (one clip). A map
  that is terraced everywhere roughly doubles the frame at zoom 0.25; smooth
  land costs nothing.
* **Memory** on this scene after visiting all 16 zoom x rotation
  combinations with panning: terrain cells at most 96 MB (the budget; one
  cache alive), sprites 32 to 64 MB at DPR 1. Before the fixes the cells
  alone reached 430 to 900 MB.

The worst case (zoom 0.5 to 0.25, everything on screen) costs about 4 to 8 ms
per frame on this machine, which leaves a factor of 2 to 4 before a 16.7 ms
frame; a mid-range laptop is expected to hold 60 fps at zoom 1 and to be
close to it at zoom 0.5 with this load. These numbers were NOT measured on a
mid-range machine; re-measure with `tools/perf.mjs` when real guests and
rides exist.

Budget guidance for feature modules:

* One `drawImage` per element / entity is the target. Cache sprites; do not
  build paths per frame for common things. Vector drawing inside a drawer
  (strokes, fills) costs several times a sprite blit: keep it for rare things.
* Distinct sprites are cheap to draw but not free to hold: one guest sprite
  at zoom 2 on a DPR 2 screen is about 20 KB, a ride-sized sprite about
  1 to 2 MB. Bound animation frames and colour variants so that everything
  for one zoom level fits the sprite budget (192 MB) several times over.
* Terrain cell re-rendering costs about 5 to 10 ms for a full cell at zoom
  0.25; terrain edits dirty only the touched cells.
* Keep `tick` total under about 1 ms at 3000 guests (the frame loop allows
  12 ms of sim per frame, i.e. 4 ticks per frame at 8x and 60 fps).
* Compressing a save costs about 25 to 30 ms per MB of state JSON. The
  autosave spreads that over frames (7.4), a manual save does not. Keep
  per-guest and per-element state small; it is the size of the save, and
  localStorage holds about 5 MB per origin.

### 14.1 The fused game at v1.0

The figures above are the engine's own stress scene before the fusion.
The release build of v1.0 (the final fixer's PLAN 5.7 run on the source
of `3f706ff`) was measured against the budgets of
`docs/fusion/PLAN.md` 5.2 (Apple M4 Max, Chromium `--gpu`; sim figures
from `test/perf-budget.test.mjs`, best of three windows; frame figures
the mean of three `perf-park` runs alternated with the stage-1 build
`4457bd1` in one session; `docs/fusion-ports.md` rows `s5-v-perf` and
`s5-final-perf`):

| Measure | Measured | Budget |
| --- | --- | --- |
| Sim, 3,000 guests + 12 rides + 12 stalls | 0.215 to 0.24 ms/tick | 0.30 |
| Sim, 200 staff + 3,000 guests | 0.43 to 0.50 ms/tick | 0.55 |
| Sim, 10 coasters / 30 trains with substeps | 0.028 to 0.031 ms/tick | 0.03 |
| Frame, `perf-park`, zoom 1, `flat` (rot 0 / rot 1) | +13 % / +25 % on the stage-1 build, +19 % on the mean | +15 % (**missed**) |
| Frame, the same, `classic` against `flat` | +8.5 % / +19 % | +25 % |
| Worst frame more than 1 s after a rotation (`perf-rot.mjs`) | 11.9 ms | 50 ms |
| Release `index.html` | 2,725,211 bytes (2.73 MB) | 3.2 MB (the build fails above it) |

The sim budgets are asserted by `test/perf-budget.test.mjs` with a
tenth of slack for noise; the train sim sits at its budget with
`physics2` on (0.020 ms with it off). Since v1.0 `perf-park` builds every
flat ride and stall of the build (before, four of the ported rides fell
outside the scene's owned land); with all of them the `flat` frame is
over its budget against the stage-1 build, which an earlier, smaller
scene measured at +4 % (`14a3b24`) and the stage-5 verification at
+11 %. Not traced further: open.

---

## 15. Event reference

| Event | Payload | Emitted by |
| --- | --- | --- |
| `ready` | | boot, once |
| `gameUnload` | | before a new game / load replaces the state |
| `gameLoaded` | `{isNew, scenario?, ui?}` | `G.newGame`, `G.loadState` |
| `mapChanged` | `{x0, y0, x1, y1, terrain, els}` | map mutations |
| `mapReset` | | map module `load` |
| `day` `week` `month` `year` | `clock` | calendar (after the module hooks) |
| `speed` | `speed` | `G.sim.setSpeed` |
| `money` | `signedAmount, category, where` | `G.finance.spend / earn / setCash` |
| `action` | `name, args, result` | every successful `defineAction` action |
| `news` | `item` | `G.news.post` |
| `parkChanged` | | `G.park.setName / setOpen` |
| `lang` | `lang` | `G.i18n.setLang` |
| `sfx` | `name, where` | `G.sfx` |
| `error` | `G.errors` | `G.reportError`, uncaught errors |
| `beforeSave` | `uiBag` | `G.save.serialize` |
| `saved` | `slot` | `G.save.toSlot / deleteSlot`, a finished background autosave |
| `viewOptions` | `path, value` | `G.render.setOption` |
| `viewChanged` | `view` | main view zoom / rotation |
| `toolChanged` | `tool or null` | `G.tools` |
| `toolTip` | `{text, kind} or null` | `G.tools.setTip` |
| `worldClick` | `target, ev` | click on the world without a tool |
| `worldRightClick` | `pointer` | right-click without a tool |
| `worldHover` | `target or null, {x, y}` | hover without a tool (throttled) |
| `windowOpened` `windowClosed` | `win` | window manager |
| `uiRebuild` | | after a language change (toolbar, status, title rebuild) |
| `titleShown` `titleHidden` | | title screen |
| `volume` | `master volume, or 0 while muted` | the audio mixer |
| `audioStarted` | | the audio graph exists (first user gesture) |
| `audioMix` | `{master, sfx, amb, music, muted}` | any change of the mixer |
| `exampleToggled` | `on` | `G.debug.example` (dev builds) |
| `pref` | `name, value` | `G.prefs.set`, and for every preference when the stored options are read |
| `skinChanged` | `id, previous` | `G.skins.set` (after the caches are emptied; `docs/api-skins.md`) |
| `shellSkin` | `id` | `G.shellSkin.set` (after `UI.reskin()`) |

Events of the feature modules (their docs have the details):

| Event | Payload | Emitted by |
| --- | --- | --- |
| `rideCreated` `rideRemoved` `rideChanged` | `ride` | rides (`R.create`, `R.destroy`, `R.touch`) |
| `rideBreakdown` | `{ride, kind}` | rides (a breakdown starts; the kinds are `R.BREAKDOWNS`, `docs/api-rides.md`) |
| `kartRaceWon` | `ride, {w, g, t, ov, bl}` | trains (a go-kart race ends: winner, its guest, time, overtakes, best lap; `docs/api-track.md`) |
| `grassChanged` | `{x0, y0, x1, y1}` | grass (lawn lengths changed in that rectangle: after a tick's growth, a mow or `G.grass.set`) |
| `rideCrash` | `ride, {casualties, guests}` | trains (a collision at speed, a shuttle train off the end of its track) |
| `ridePhoto` | `ride, {piece, k, train, guests, x, y, z}` | trains (a train passes a photo point; once per train and pass, `docs/api-track.md` section 5) |
| `lowDetail` | `on` | render (the automatic low detail went on or off, 8.13) |
| `viewFollow` | `view, on` | render (the main view starts or stops following something: `view.followWith`, 8.11) |
| `trackDesigns` | | the design library changed (saved, imported, renamed, deleted) |
| `pathItemBroken` | `{x, y, z, item}` | paths (vandalism) |
| `guestVandal` | `{id, x, y, z, item}` | guests |
| `loanChanged` | `loan` | economy (borrow, repay) |
| `insolvent` | `{weeks}` | economy |
| `researchDone` | `{kind, id, category}` or `null` (everything unlocked) | research |
| `campaignStarted` `campaignEnded` | `campaign` | marketing |
| `weatherChanged` | `weather` | weather |
| `award` | `{id, positive}` | awards |
| `objectiveDone` | `{status, reason, ...}` | objectives (deferred to the end of the tick) |

---

## 16. Limits, gotchas, open ends

* **Load order exception**: feature UI halves (prefix below 70) load after
  the 70-89 engine files (section 2.2). This deviates from pure filename
  order on purpose; without it a file like `34-paths.ui.js` could not
  register drawers or toolbar buttons at load time.
* **Refresh latency**: bound widgets update every 250 ms, immediately after
  any `action`, `toolChanged`, `speed`, `viewOptions`, `parkChanged`, `saved`,
  `windowOpened` or `windowClosed` event, or when you call
  `G.ui.invalidate()`.
* **Painter order is per tile**: an entity is drawn in the turn of the tile
  containing its sort position (its anchor unless `addSpriteSorted` says
  otherwise). Flat things must be flagged `floor` (8.3) or they cut sprites
  at tile edges; vehicles sort at their camera-side end (8.7); big static
  objects use footprint strips (8.6). What remains: a sprite much wider than
  a tile can still overlap TALL things in neighbouring tiles out of order,
  and two guests within a few pixels of a tile corner may swap order.
* **A lone track element is not on the renderer's fast path**: the `track`
  drawer registers `drawFront` (station platforms and canopies are drawn in
  front of the train).
* **Entities inside a multi-tile footprint** are covered by the object unless
  they stand on one of its camera-facing tiles. Draw riders as part of the
  ride sprite.
* **Terrain occlusion** is only handled for cliffs (height differences at a
  shared tile edge) that face away from the camera; smooth slopes never hide
  anything in this projection. A tile's content is clipped against the
  cliffs in front of it within three half tiles to either side of the tile
  centre: drawers are assumed to stay within one tile width of their tile
  centre (multi-tile sprites through `drawFootprint` do), and a sprite wider
  than that may show past a cliff. Underground elements are simply not drawn
  unless the underground view is on (then terrain is translucent and nothing
  is clipped). Track runs below the surface in cuttings and tunnels and
  draws its own portals (`docs/api-track.md`, section 8); footpaths run
  in cuttings and tunnels the same way (`docs/api-paths.md`).
* **Water** is opaque with depth-dependent colour; things below the water
  level are hidden by the painter order only if they are in the same or a
  farther tile. The ripple of animated water is an overlay drawn per
  frame (`a-water-anim` in `docs/fusion-ports.md`; both art skins).
* **Picking** costs one 1 x 1 `getImageData` per candidate under the pointer;
  hover picking is throttled to about 9 per second and only considers things
  that have a registered pick handler.
* **Sprite memory**: sprites are cached per zoom level and DPR inside a
  budget (8.4). Pixels are dropped under pressure and rebuilt on demand, which
  shows as a short hitch when it happens; keep animation frame counts and
  colour variants bounded so it does not. Sprites larger than 720 device px
  get a canvas of their own instead of an atlas slot.
* **Manual saves block the frame** for the time of the compression (section
  14); the monthly autosave is compressed in slices and does not. Its
  snapshot is still one `JSON.stringify` of the whole state inside the tick.
* **Terrain primitives do not smooth neighbours**; the terrain tool decides.
  `raiseCorner` only keeps the single tile valid.
* **Finance** (`20-finance.js`) is the bare ledger; loan, interest, park
  value, rating and demand are the economy modules (`docs/api-economy.md`).
  `G.finance.spend` itself never refuses: actions check the cost.
* **Save size**: about 26 KB compressed for a 64 x 64 map with a few hundred
  objects. localStorage is typically limited to about 5 MB per origin; slot
  writes report `save.err.storage` when it is full.
* **`G.state.example`** exists in the saves of a dev build only; the release
  build (`node build.mjs --release`) has no example module.
* **Browser storage keys** (all through `G.platform.storage`): `skyrail.saves`
  and `skyrail.save.*` (slots), `skyrail.profile` (scenarios completed),
  `skyrail.designs` (the player's track designs, apart from save games),
  `skyrail.audio` (mixer), `skyrail.lang`, `skyrail.autosave`,
  `skyrail.edgeScroll`, `skyrail.padPan`, `skyrail.hints`, `skyrail.weatherFx`,
  `skyrail.prefs` (the options of `G.prefs`, one JSON object, `docs/api-shell.md`;
  among them `skin.art`, `skin.shell`, `units` and the hidden `dev.fusionFlags`).
  `skyrail.volume` is the mixer's key of the first release, read once and never
  written; `skyrail.probe` is written and removed at boot to find out whether
  the storage takes writes (a store that takes none counts as blocked).
* **Not measured on mid-range hardware**; see section 14.
* **Touch**: drag, pinch, tap, tooltips and tool labels work with a finger
  (`tools/touch.mjs` passes in Playwright's Chromium, Firefox and WebKit with
  synthesised touch events; no real phone, trackpad or installed Safari was
  used); windows are not optimised for small screens.

---

## 17. Feature modules (index)

The engine sections above are the foundation. Each feature area has its own
API reference; read the one you build on before touching its module.

| Area | Files (`src/`) | Globals | State keys | Reference | Tests |
| --- | --- | --- | --- | --- | --- |
| Content registry | `08-content` | `G.content` | none | header of `08-content.js` | used by all |
| Map generators (twelve landscape styles, the start field at the gate; canyon, desert and valley from the fusion) | `17-mapgen` | `G.mapgen` (adds to `16-mapgen`) | none | `docs/api-terrain-scenery.md` | `terrain` |
| Grass (fusion flag `grass`) | `14-grass` | `G.grass` | `grass` (`len`, one length per tile) | `docs/api-economy.md`, `docs/api-staff.md` (mow duty) | `grass` |
| Economy, park rating and demand | `23-economy`, `24-parkmgmt` (+ `.ui`) | `G.economy`, `G.park` | `economy`, `parkmgmt` | `docs/api-economy.md` | `economy`, `parkmgmt`, `sim-balance`, `playthrough`, `outlook` (the costs-exceed-income warning); `tools/ui-late.mjs` |
| Terrain tools | `30-terrain` (+ `.ui`) | `G.terrain` | `terrain` | `docs/api-terrain-scenery.md` | `terrain`; `tools/ui-world.mjs` |
| Paths, queues, entrance | `32-paths` (+ `.ui`) | `G.paths` | `paths` | `docs/api-paths.md` | `paths`, `guests-6` (tunnels, cuttings, the no-entry sign); `tools/ui-paths.mjs` |
| Navigation, walkers | `33-nav`, `34-walk` | `G.nav`, `G.walk`, `G.peepLook` | `walk` (demo walkers) | `docs/api-paths.md` | `nav`, `walk` |
| Person sprites | `34-peeps.ui` | `G.peepGfx` | none | `docs/api-paths.md` | screenshots |
| Scenery | `36-scenery` (+ `.ui`), `37-scenery-more` (+ `.ui`: tree species, three themed sets, wall styles) | `G.scenery` | `scenery` | `docs/api-terrain-scenery.md` | `scenery`, `world-art` (the second catalogue, pieces in water, land prices), `fences` (edge pieces and footpaths), `upgrades` (landmarks), `scenery-more`; `tools/ui-world.mjs`, `tools/ui-late.mjs`, `tools/ui-scenery-more.mjs` |
| Ride framework | `40-rides` (+ `.ui`) | `G.rides` | `rides` | `docs/api-rides.md` | `rides`, `verify-integrate`, `crossgaps`, `upgrades` (ride upgrades), `transit` (the huts of a line's stations) |
| Flat rides | `42-flatrides` (+ `.ui`), `43-flatrides-more` (+ `.ui`: ten more types, named modes) | `G.flatRides` | in `rides` | `docs/api-rides.md` | `rides`, `flat-more`, `rides-fusion`; `tools/ui-flat-more.mjs` |
| Shops and facilities | `44-shops` (+ `.ui`) | `G.shops` | in `rides` | `docs/api-rides.md` | `shops` |
| Research | `60-research` (+ `.ui`) | `G.research` | `research` | `docs/api-economy.md` | `research` |
| Marketing | `62-marketing` (+ `.ui`) | `G.marketing` | `marketing` | `docs/api-economy.md` | `economy` |
| Weather | `64-weather` (+ `.ui`) | `G.weather` | `weather` | `docs/api-economy.md` | `economy` |
| Awards | `66-awards` | `G.awards` | `awards` | `docs/api-economy.md` | `economy` |
| Tracked rides | `46-track` (+ `.ui`), `47-trains`, `47-karts.ui` and `47-kartsboard.ui` (the Races tab), `48-tracktypes`, `49-tracktypes-more` (+ `.ui`: the five types from the fusion) | `G.track` (with `G.track.library`), `G.trains`, `G.rides.trackUi`, `G.trackTypesMore` | in `rides` (`ride.tk`); the player's designs in `G.platform.storage`, key `skyrail.designs` | `docs/api-track.md` | `track`, `trains`, `karts-fusion` (go-kart races), `deepen-track`, `rides-designs`, `rides-visual`, `track-blocks` (no deadlock in blocks), `track-types6` (the single-car coaster, the raft ride), `track-follow`, `transit`, `coasters-fusion`, `chairlift-speed`; `tools/ui-rides.mjs`, `tools/ui-coasters.mjs`, `tools/ui-karts.mjs`, `tools/ui-rides-visual.mjs`, `tools/ui-track.mjs`, `tools/ui-cross.mjs` (huts of a second station, follow train) |
| Guests | `50-guests` (+ `.ui`) | `G.guests` | `guests` | `docs/api-guests.md` | `guests`, `guests-life` (parks in `test/guests-parks.mjs`), `guests-6`, `transit` (journeys by line), `sim-balance`, `fix-sim`; `tools/ui-guests.mjs` |
| Staff | `55-staff` (+ `.ui`) | `G.staff` | `staff` | `docs/api-staff.md` | `staff` |
| Objectives | `67-objectives` | `G.objectives` | `objectives` | `docs/api-scenarios.md` | `scenarios` |
| Scenarios, title, help | `68-scenarios` (+ `.ui`) | `G.scenarios`, `G.ui.openHelp` | `scenarios` (+ profile in `G.platform.storage`, key `skyrail.profile`) | `docs/api-scenarios.md` | `scenarios`, `balance-scenarios` (all 18 classic scenarios played), `balance-stats` (the statistics over draws and layouts), `beginner`, `research-reach`, `crossgaps` (rules), `rights`; `tools/replay.mjs`, `tools/balance-stats.mjs`, `tools/ui-cross.mjs` |
| Park generator | `68-parkgen` (loads before `68-scenarios`) | `G.parkgen`, `G.settingUp`, `G.track.designPlan` | none of its own (`scenarios.seed`, `parkmgmt.age0`) | `docs/api-scenarios.md`, section 6 | `parkgen` (specs, rosters, parks from three specs, same seed same park) |
| Management scenarios | `68-scenarios.manage` (loads after `68-scenarios`; UI in `68-scenarios.ui`) | `G.scenarios.list('manage')`, `parkFacts`, `layoutSeed` | `scenarios.seed`, `objectives.hap`, `objectives.m0` | `docs/api-scenarios.md`, section 6 | `manage` (every scenario: the park and its spec, the seed, saves, rules; `MANAGE_SEEDS=100` for the full run), `manage-objectives` (satisfaction, profit, profitTotal), `manage-balance` (the manager's play and the untouched park; `PLAY_ALL=1`); `tools/ui-manage.mjs` |
| Minimap | `69-minimap.ui` | `G.minimap` | none | `docs/api-scenarios.md` | screenshots |
| Art skins | `72-skins.ui`, `74-classic-core.ui` to `77-classic-track.ui` | `G.skins`, `G.classic` | none (pref `skin.art`) | `docs/api-skins.md` | `skins`, `skins-classic`, `skins-classic-rides`, `classic-*`; `tools/skin-coverage.mjs`, `tools/skin-switch.mjs`, `tools/skin-shots.mjs`, `tools/ui-classic-*.mjs` |
| Shell skins | `79-shell-skin.ui`, `79a-classic-shell.ui` | `G.shellSkin` | none (pref `skin.shell`) | `docs/api-skins.md` | `shell-skin`, `classic-shell`; `tools/ui-matrix.mjs`, `tools/classic-matrix.mjs`, `tools/ui-skin-options.mjs` |
| 3D view (dev builds only) | `78-view3d.ui` | `G.view3d` | none (pref `dev.view3d`) | `docs/api-skins.md` section 7 | `view3d`; `tools/ui-view3d.mjs` |
| Physical units | `81-fmt.ui` | `G.fmt.speed / len / height / area / temp` | none (pref `units`) | `docs/api-shell.md` | `shell-fusion`; `tools/ui-shell-fusion.mjs` |
| Sound | `84-audio.ui` (engine), `92-sound.ui` | `G.audio`, `G.sound` | none (mixer in `G.platform.storage`, key `skyrail.audio`) | `docs/api-audio.md` | `audio`; `tools/audio-check.mjs`, `tools/audio-title.mjs` |
| Shell: tools and windows, HUD, advisor, menus, tables (`81-table.ui`: `G.ui.table`, `G.ui.resizable`, see `docs/api-rides.md` section 8) | `73-input.ui`, `80-ui.ui` to `86-syswin.ui` | `G.tools`, `G.keys`, `G.ui`, `G.w` | none (options in `G.platform.storage`, key `skyrail.prefs`) | sections 9 and 10, `docs/api-shell.md` | `ui-shell`, `save`, `save-compat.shell-finance` (the save of 418a90b in `test/fixtures`), `i18n`; `tools/toolrule.mjs`, `touch.mjs`, `saves.mjs`, `monkey.mjs`, `ui-shell.mjs`, `ui-verify.mjs`, `perf-rot.mjs` (frames after a rotation) |

Other state worth knowing when you read a save: `parkmgmt.word` (word of
mouth) and `parkmgmt.wx` (the running mean of the weather factor),
`guests.way` and `guests.tot` (`rides`, `turned`, `refunded` among the
counters), a guest's `lf` and `wm`, `research.acc`, a ride's `pre` (it came
with the scenario's park and sells at its depreciated worth) and
`mods.fair` (its excitement without the weather factor), `scenarios.seed`
(the layout of a management scenario's generated park), `parkmgmt.age0`
(the age in months such a park had on its first day), `objectives.hap` and
`objectives.m0` (the happiness samples of a `satisfaction` objective, the
month a profit objective counts from), a track piece's
`u`, a line's `halts` (the huts and queues of its further stations) and a
train's `d` (where each rider gets off), a guest's `hi`, `ho`, `ni` and
`hm` (the platform he boards at, the one he gets off at, what he goes to
buy, and that he has left for home). Stage 6 added: a ride's `up` (the
upgrades bought: `{drive, lights, gates}`, action `rides.upgrade`), a
guest's `wi` and `wt` (the treat he wishes for and since when) and `rs`
(rests taken), a footpath element's `side` under a no-entry sign and its
height below the land (a tunnel or cutting is a path whose `z` lies under
the surface; `G.paths.landClass` tells which), `parkmgmt.stay` (the
measured length of a visit), `staff.tot` (`mended`, `repairs`: what
vandals cost; `mm`, `mc`, `vn`: the monthly news about it) and a tracked
type's `failSafe`. None needs a migration: each is absent in an older
save and read with a default (`test/save-compat.shell-finance.test.mjs`
loads the save of the first release, `test/save-compat-stage5.test.mjs`
the one of `4b91747`, both made by `test/fixtures/make-save.mjs`). The one event of stage 6 is `viewFollow`
(section 15); it added no storage key, no option and no key binding.
The module docs explain each. The words of the interface are fixed in
`docs/glossary.md`.

Everything together:

* `test/integration.test.mjs` builds one park through the public actions of
  every module, sends simulated guests through gate, queue, ride and stalls
  for a game year and checks the ledger, the state, save / load and
  determinism. It also exercises the staff hooks, a ride kind registered from
  outside (`R.registerKind`), and the scenario recipe below on every
  landscape style. Its `buildPark(G)` and `makeGuests(G)` are exported: the
  guest stand-in is the shortest complete example of the guest protocol.
* `test/crossmodule.test.mjs` pins the seams between the modules (test runs
  before the huts stand, the `onOption` hook of a ride kind, queue trimming on
  the tick after a map change, item values against default prices, the
  default entry fee, litter inside the park only, vandals on their way out).
* `test/playthrough.test.mjs` is a scripted player: the first scenario played
  to its deadline through paid public actions (`new G.scenarios.Builder(gate,
  {})`), once sensibly, once left without staff, once with absurd prices. It
  is the balance reference: `PLAY_VERBOSE=1 node test/run.mjs playthrough`
  prints the month by month ledger. Change a balance number, then look there.
* `test/balance-scenarios.test.mjs` plays every scenario with one scripted
  player (`test/balance-scenarios.player.mjs`): a short version in the
  default run, the full plays and the neglected parks with `PLAY_ALL=1`.
  The objectives of all 18 classic scenarios are set against those plays,
  and since stage 5 against ten draws of the sim for each
  (`test/balance-stats.test.mjs`, `docs/api-scenarios.md` section 9). A
  play is one deterministic game: a change to rides, tracks or guests can
  move a tier 3 result across its deadline, so run it after such a change
  and read the printed table first.
* `test/crossgaps.test.mjs` pins what stage 5b joined across modules: karts
  and cars that start as a field, the queue line of a scenario's coaster,
  building that clears small scenery, on-ride photos and souvenirs,
  transport between stations, scenario rules.
* `test/transit.test.mjs` pins the lines of stage 6: an entrance and an
  exit at every station (`G.rides.platforms`, a ride's `halts`), a year of
  a long park with one pair of huts and with a pair at each end (riders in
  both directions, guests going home, the profit), a guest sent home and a
  thirsty one who take the line, and the save.
* `test/verify-integrate.test.mjs` pins what the verification pass over the
  three reviews found (prices that are no numbers, a starting park sold for
  cash, a bump that is no crash, the measuring lap, the rain and the coaster
  goal, plural forms).
* `tools/flow.mjs` plays the same park in the browser with real mouse and
  keyboard input (`FLOW_LANG=zh`, `--size 1280x720`); `tools/smoke.mjs`
  stays the engine regression (it checks the example feature only when the
  build carries it). `node tools/check.mjs` runs them all (section 2.6).
* `tools/perf-park.mjs` measures a built park (`--gpu`): the test park, all
  14 flat rides running, 16 stalls, about 1900 trees and 2000 demo walkers on
  a 64 x 64 map. Apple M4 Max, 1400 x 900, DPR 1: draw CPU 3.8 to 8.0 ms per
  frame at zoom 2, 2.8 to 5.3 at zoom 1, 2.0 at zoom 0.5 and 0.25; worst
  frame 17 ms (first frame after a rotation at zoom 2); sim 0.03 to 0.05 ms
  per tick; sprite cache 100 to 165 MB of the 192 MB budget at zoom 1 to 2.

The fusion foundation (stage 1 of `docs/fusion/PLAN.md`, set up by F-SETUP):

* `test/originality.test.mjs` (integrator-owned) keeps code identifiers of
  another park game and commercial park-game ride, scenario and award names,
  English and Chinese, out of the sources, docs and every `G.i18n` string.
* `test/content-validate.test.mjs` (integrator-owned; a track may add
  assertions for its own content kind) checks the content registries: ids
  unique, names in both languages, costs, footprints, research categories,
  every built-in design valid.
* `test/fusion-flags.test.mjs` (F-SETUP) pins `G.fusion`: the declared flags,
  their defaults and overrides in the hidden preference `dev.fusionFlags`.
* `tools/ui-fusion.mjs` (F-SETUP) checks the title and the ride-window tab
  registry (`G.rides.ui.addTab`) in the browser.
* `tools/baseline.mjs` records the designs' ratings, the classic and
  management scenario plays and the perf lines to
  `test/baselines/<name>.json`; `--diff <name>` prints every delta
  (`stage1.json` is the stage 1 baseline).

### 17.1 Contracts between the modules (as built)

* **Content and research.** Every buildable def is in `G.content` (kinds
  `ride`, `scenery`, `path`, `pathItem`); `research: {category, tier}` with
  tier 1 or more hides it until invented. Build menus ask
  `G.content.available(kind, id)` and refresh on the `researchDone` event.
* **Path links are state** (`el.con`), not geometry: use `G.paths.neighbours`.
  Nav targets are not saved; owners register them again in their `load` hook.
* **Rides.** `ride.status` is `closed | testing | open`; a breakdown is
  `ride.broken` (`R.statusOf` says `'broken'`). One ride hour (`R.HOUR`) is
  1800 ticks. Huts connect to a path whose edge is at the ride's base
  height; being connected is a live property (`R.navPoint(ride)` is null
  otherwise), not a placement rule. Shops are ride instances of kind `shop`
  or `facility`.
* **Guests** plug in through `R.setGuestHandler`, `G.shops.sell`,
  `G.park.spawnRate / payEntry / provide`, `G.marketing.rollVoucher` and
  keep `G.state.park.guests` current.
* **Staff** sets `G.rides.autoService = false` and takes over
  `R.jobs / claim / startRepair / inspect`, `G.paths.dirtyTiles / clean /
  binEmpty / repairItem`, `G.scenery.nearestThirsty / water`. A repair
  finishes on the ride's 30-tick slow update after its time is up. A park
  without a mechanic keeps its broken rides broken: anything that builds a
  park (scenario `build`, tools, tests) hires a crew or sets
  `G.rides.autoService = true` on purpose. Guards answer
  `G.staff.guardNear`, entertainers call `G.guests.cheer`.
* **Tracked rides** are ride kind `'tracked'` on the same framework; a
  status of `testing` needs no huts (`R.canOpen(ride, 'testing')`), and a
  kind hears of a changed operating option through `onOption`.
* **Scenarios** (`G.scenarios.start(id)`, catalogue in `68-scenarios.js`) are
  built on this recipe, a generated landscape with its gate at the plaza:

  ```js
  var plan = G.mapgen.plan({ style: 'river', flora: 1 });
  G.newGame({ seed: 3, sandbox: false, scenario: {
    entrance: 'none', pricing: 'gate', loan: 1000000, generator: plan.generator,
    setup: function () { G.paths.installEntrance(plan.entrance()); plan.setup(); },
  } });
  ```

  Without `entrance: 'none'` a sandbox game calls `G.paths.autoEntrance()`.
  Objectives are the scenario field `objective` (`G.objectives`, see
  `docs/api-scenarios.md`); `docs/api-economy.md` lists the other scenario
  fields. A new park asks $2 at the gate unless `entryFee` says otherwise.
* **Toolbar and keys.** `build`: land 10, water 11, paint 12, buy land 13,
  bulldozer 14, paths 20, scenery 30, new ride or shop 40. `manage`: ride
  list 5, park 10, finance 20, guests 30, staff 40, research 50, marketing
  60. `info`: minimap 10. Game menu tab: scenario 15. Keys taken: `L` land,
  `B` bulldozer, `P` paths, `C` scenery, `N` new ride, `O` ride list, `K`
  park, `F` finance, `I` research, `M` marketing, `U` guests, `H` staff,
  `Tab` minimap; the shell takes `V` view options, `J` messages, `F1` help
  and `Esc`. Keys that belong to a tool while it is active (and then do not
  reach the shortcut of the same letter): land and water `T`, `V`, `Page Up`,
  `Page Down`, `Enter` (level mode), `[ ]`; raised paths `Enter`,
  `Backspace`, `T F V`, `R`; scenery `R`, `Delete`; a new track `U N`, `R`;
  track construction `J K L`, `U N`, `M`, `B`, `H`, `T`, `[ ]`, `Enter` and
  `Backspace`. Each module lists its own with `G.keys.note` (9.2).
* **Tool windows.** Each module names the window of its tools (9.1). A
  right-click belongs to the tool first: the path tool removes the path
  tile (or, in the items mode, the bench, bin or lamp) under the pointer,
  the scenery tool the piece; anywhere else it puts the tool away.
* **Queue lines.** A queue tile keeps two links. The path tool passes the
  direction of the tile laid just before (`from`) for drags and for clicks
  on neighbouring tiles, so a line stays one line beside a footpath; code
  that lays queue tiles itself has to do the same (`docs/api-paths.md`).
* **Sound.** Modules ask with `G.sfx(name, where)` and register nothing;
  the names are in `docs/api-audio.md` (section 11).
* **Refunds.** `G.rides.refund(ride)`: the whole price until the first
  customer, the depreciated worth after, and the depreciated worth from the
  first day for what a scenario set up (`ride.pre`); track pieces follow
  one by one. The park value is a separate rule (`G.economy.assetValue`).
* **Untested coasters.** A tracked ride opened without a test run sends its
  first train round empty once to measure itself; until then it has the
  provisional ratings of its type.

### 17.1a Contracts added by the fusion (as built)

The cross-track contracts of `docs/fusion/PLAN.md` 3.0, as they stand in
the release. Consumers still code against them defensively
(`if (G.x && G.x.f)`).

* **Track features.** `G.research.hasFeature(fid)` (true when the research
  module is absent or the feature is invented). Researchable: `banked`,
  `steep`, `slopedTurn`, `helix`, `steepTurn`, `loop`, `halfLoop`, `cork`,
  `booster`, `photo`, `rapids`; always on: `flat`, `gentle`, `turn`,
  `brakes`, `station`, `water`. A piece lists `feat: [...]` and is allowed
  when every listed feature is invented; inventing a ride type grants the
  features its specialty needs. A scenario's start set is `features`
  (`docs/api-scenarios.md` section 8).
* **Shelter.** `G.track.shelteredShare(ride)` (track in tunnels or a
  covered station) and `R.exposureOf(ride) = type.exposure x (1 -
  shelteredShare)`, the one rain-exposure value of the ratings and the
  guest survey.
* **Grass.** `G.grass.length(x, y)`, `mow(x, y)`, `untidy()`, event
  `grassChanged`; growth only on owned tiles of surface `grass`; flag
  `grass` (4.9).
* **Guest poses and items.** `G.peepLook.POSE` gains `EAT 10`, `DRINK 11`,
  `WAVE 12`, `JUMP 13`, `JUGGLE 14`; `ITEM.SOUVENIR` is 6. A shop item may
  declare `carry: 'tshirt' | 'souvenir'`.
* **Costumes.** An entertainer's `costume` 0..8 (0 bear and 1 clown as in
  old saves), carried in shirt bits 0-3 of the look (`& 15`).
* **Breakdown kinds.** `R.BREAKDOWNS` holds eleven kinds with fixed
  `{fix, hold}` (`safety`, `restraint`, `drive`, `control`, `brakes`,
  `restraintOpen`, `doorsShut`, `doorsOpen`, `vehicle`, `lift`, `pump`);
  event `rideBreakdown {ride, kind}`.
* **Flat-ride modes.** A type may carry `modeTable: {modeId: {ratings,
  cycleTicks?, label}}`; the operating tab renders it.
* **Design source.** `ride.tk.src` is `'builtin' | 'library' | 'built'`
  (missing in old saves); the awards read it.
* **Car shapes and stations.** `T.ui.defineShape(id, shape)` and
  `T.ui.defineStation(style, fn)`, resolved through the `car` and
  `track.station` tables of the active art skin.
* **Live telemetry.** The lap chart, vertical and lateral g among its
  values, is recorded in the sim every tick (`meas.f`, `fs`, `ft`), so
  speed-up and closed windows lose nothing; the ride window only draws it.
* **Construction rights.** Map ownership `C.OWN_RIGHTS_SALE` 3 and
  `C.OWN_RIGHTS` 4: build under the ground or more than one land step
  above it (`G.map.canBuildAt`, `docs/api-terrain-scenery.md`).
* **Content ids.** Every id the fusion added is a row of
  `docs/fusion-catalogue.md` with its art status per skin.

### 17.2 Engine changes made during wave A

* `08-content.js` (new, before the wave): the content registry above.
* `80-ui.ui.js`: `Win.place(whole)`; a window that opens or switches tabs is
  moved up until all of it is on screen (dragging still only keeps the head
  reachable).
* `99-boot.ui.js`: a new game starts with the camera at the park gate
  (`G.paths.entrances()[0]`) instead of the middle of the map.
* `17-mapgen.js` (feature file): `plan.entrance()`.

No other engine file was changed by the wave A feature modules. Later:
`34-peeps.ui.js` draws custom staff uniform colours (`PG.UNIFORM`,
`PG.staffColor`), `40-rides.js` gained the `onOption` kind hook, the
hut-free test run and the prompt queue trim, `22-park.js` the $2 default
entry fee.

### 17.3 Open ends

`PROGRESS.md` has the current list of what is not done and the known
weak spots of the release. In the contract itself:

* Park value has no paths component, and path furniture has no scenery
  score (`G.economy.provideValue`, `G.scenery.registerScore` are there).
* Footpaths in tunnels take no path items, and guests in them have no
  shelter from rain.
* Riders on flat rides and in cars are simple figures that wear the guest's
  colours, not `G.peepGfx` sprites.
* A crash needs a brake failure with two trains (never on a type with
  `failSafe` blocks: the Hopscotch Coaster); wrecked cars pass through
  each other.
* A line's built-in designs come with one pair of huts; the player adds
  the huts of the other stations. Guests reckon a line by the walking it
  saves, not by the time the trip takes.
* Guest numbers still come in waves in parks of 500 and more (a `guests`
  objective is judged on the average of thirty days for that reason).
* Large parks are rich: ride running costs are small against ride income.
* The sound has been measured, not heard; the browser checks ran in Playwright's
  headless Chromium, Firefox and WebKit, never in an installed browser.
