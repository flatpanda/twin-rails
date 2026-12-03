# Shell API: tools, windows, HUD, menus in detail

Reference for the engine shell (`src/73-input.ui.js`, `80-ui` to `86-syswin`,
`99-boot.ui.js`, `style.css`, `build.mjs`, `tools/`). ARCHITECTURE.md
sections 2.4, 2.6, 8.11, 9 and 10 give the contract in short; this file has
the detail, section by section.

## The tool rule (section 9.1)

One rule for every tool and window:

* A tool and its options window are one thing. The tool names the window:
  `window: 'paths'` on the tool object (a window id; `false` for "none"), or
  `G.tools.link(toolIdOrPrefix, windowId)` for tools that cannot be touched
  (a prefix ends in `.`: `G.tools.link('terrain.', 'terrain')`).
* When the tool ends (Escape, right-click, another tool taking over, the
  tool cancelling itself) its window closes, unless a tool of the same
  window is active once the current handler has returned. Switching
  between the tools of one window therefore keeps it open.
* When the window closes, its tool is cancelled.
* One tool window at a time: starting a tool closes every other tool
  window (also a catalogue that has no tool yet, such as the ride menu), and
  opening a tool window puts the tool of another window away.
  `G.tools.isToolWindow(id)` tells whether a window is known as one (linked,
  or named by a tool that has been active). A catalogue that opens without
  arming its tool should therefore be linked with `G.tools.link`, so that
  the rule knows it from the start.
* Escape cancels the active tool; with no tool active it closes the
  frontmost window, one per press.
* An inspector (`ride:17`, `staff:4`) that merely starts a tool is not
  linked and stays open when the tool ends.

```js
G.tools.link(id, windowId)     G.tools.windowOf(tool) -> id | null
G.tools.settle()               // close the windows of ended tools now (it otherwise runs once the handler returns)
tool.onRightClick(p) -> true   // optional: the tool used the right-click; otherwise it cancels the tool
```

A module needs no `onClose: cancel my tool` and no `toolChanged` listener
that closes its window any more. Every module names the window of its own
tools: `window:` on the terrain, scenery, path, track start and track edit
tools, `G.tools.link('ride.build', 'ride.new')` in `40-rides.ui.js` for the
ride catalogue. Nothing is linked in `99-boot.ui.js`. The path and scenery
tools implement `onRightClick` (a right-click removes the path tile, path
item or piece of scenery under the pointer).

When the pointer leaves the map for a window or the toolbar, the active
tool gets `onHover(p)` with `p.onMap === false` (`p.pick()` returns null,
`p.atHeight(z)` an object with `inMap: false`), so that it takes its ghost
and label away.

Touch: a finger put down while a tool is active is reported (`onDown`)
only once it has moved 6 px or has been lifted, because it may be the first
finger of a pan or pinch; a second finger drops it without the tool hearing
of it. A pinch changes the zoom by one level per doubling of the spread.
The page itself never zooms or scrolls (`touch-action: pan-x pan-y` on the
body: lists scroll, a pinch on a window does nothing). A finger resting on
a button shows its tooltip, lifting it hides it; the tool label sits above
a finger (`G.input.pointerType`: 'mouse' | 'touch' | 'pen').

Wheel: a wheel notch is one zoom level about the pointer (a notch: `wheelDelta` 120, an event in lines, or on macOS a pixel delta that is a multiple of 4.000244140625). A touch surface
(pixel deltas; `wheelDelta = -3 x delta` in Blink and WebKit) pans the view
while `G.input.padPan` is true (default; option "Trackpad scrolling moves
the view", stored as `skyrail.padPan`), and zooms otherwise. Ctrl + wheel
and a trackpad pinch zoom. Safari's `gesturechange` is handled.
`G.input.release()` forgets held camera keys.

## Preferences (`G.prefs`, `00-core.js`)

Settings of the player, not of a game: kept in `G.platform.storage` under
the one key `skyrail.prefs` (JSON), apart from every save, and DOM-free so
that sim files can read them (formatting, autosave).

```js
G.prefs.define(name, default, valid(v) -> bool)   // at load time, by the file that owns the setting
G.prefs.get(name)                                 // the default when never set or when the stored value fails `valid`
G.prefs.set(name, value) -> bool                  // stores, emits "pref" (name, value); false for a value that is not valid
G.prefs.load()                                    // boot calls it once localStorage is installed; emits "pref" for every name
G.prefs.names()
```

| Name | Values (default first) | Owner | Effect |
| --- | --- | --- | --- |
| `date` | `'long'`, `'dmy'`, `'num'` | `01-i18n.js` | `G.fmt.date / dateShort / monthYear`: March 7, Year 1; 7 March, Year 1; Y1-03-07 |
| `money` | `'dollar'`, `'euro'`, `'pound'`, `'yen'`, `'euroAfter'`, `'krona'` | `01-i18n.js` | `G.fmt.money`, `G.fmt.currency(text)`: sign, its place, the separators; nothing is converted |
| `autosaveEvery` | `1`, `3`, `12` (months) | `25-save.js` | which month rollovers write the `auto` slot, counted from the start of the game |
| `scrollSpeed` | `1` (0.5 to 2) | `73-input.ui.js` | `G.input.scrollSpeed` = 900 px/s times this |
| `signals` | `'default'`, `'cb'` | `73-input.ui.js` | the colours of "can / cannot build" marks (below) |
| `pauseOnBlur` | `false`, `true` | `99-boot.ui.js` | a running game pauses while the window is not in front |
| `confirmDemolish` | `true`, `false` | `80-ui.ui.js` | whether `UI.confirm({pref: 'confirmDemolish'})` asks |
| `units` | `'metric'`, `'imperial'` | `81-fmt.ui.js` | `G.fmt.speed(mps) / speedFine(mps) / len(m, {digits}) / height(m) / area(m2) / temp(c)`, each with an optional `{units}` override; `toUnits(kind, v)` and `unitName(kind)` for chart axes; `G.fmt.unitSample(units)` names the units of a system ("km/h · m · °C"). Only the display changes; windows are rebuilt when it changes |

The older single keys stay as they were: `skyrail.lang`, `skyrail.autosave`
(`'0'` = off), `skyrail.edgeScroll`, `skyrail.padPan`, `skyrail.audio`,
`skyrail.weatherFx`. A new setting goes into `G.prefs`.

`G.fmt.date(c, style)` and `G.fmt.money(cents, {style})` write in a given
style instead of the chosen one (the samples in the options).
`G.fmt.dateShort(c)` is the date without the year ("Mar 7", "3月7日").

**Quantities in text.** A string template writes a physical quantity as
`{name#unit}`: `G.t` passes the number `params[name]` (in the game's own
measure: metres, m/s, km/h, °C, m²) to `G.fmt.unit(unit, v)`, which writes
it in the player's units. Units: `len`, `len1` (to a tenth), `lenN` (the
figure alone), `area`, `speed` (from m/s), `speedN`, `kmh` (from km/h),
`kmhN`, `mps` (a slow speed to a tenth: lift chains, cables) and `temp`.
A figure that belongs to the text is written in place: `'{20#len}'`. The
metric formatters live in `01-i18n.js`, so messages made by the sim
(`track.err.height`, `scn.err.maxHeight`) follow the option too. Never
write a unit after a plain placeholder (`'{n} m'`): `test/i18n-audit.test.mjs`
refuses it.

**CJK spacing.** In Chinese, `G.t` placeholder substitution and the joins of
a `G.tv` array put a space where a Latin letter or digit edge of the
inserted text meets a Han character (`G.i18n.cjkGap(before, text, after)`).
Number params, glued tokens such as 3月 or T恤, and existing spaces are left
alone, so zh templates write `{name}` without spaces around it.

**"Can / cannot" colours.** Every tool marks tiles through
`view.markTile / markRect / markFlat` in green for "can" and red for
"cannot". With `signals = 'cb'` those three methods draw the greens as blue
(0, 114, 220) and the reds as orange (230, 126, 0) at the opacity the tool
gave, and put an X over every "cannot" tile, so that the two differ without
any colour at all; other colours pass unchanged, and the tool label turns
blue / orange with a leading cross (`.signals-cb` on the root element).
`G.tools.signal(color)` gives the colour a tool's own drawing should use;
`G.tools.signalsAlt()` tells whether the pair is on. A tool that paints
"can / cannot" without the three methods should call `G.tools.signal`.

## Shortcuts (section 9.2)

```js
G.keys.register({ id, key, alt: ['='], label, fn, repeat, group, when })
//   alt    further keys for the same command (one row in the list: "+ / =")
//   group  'view' | 'time' | 'build' | 'manage' | 'system': heading in the list;
//          without it the group of the toolbar button with the same key is used
//   when   getter: the shortcut is listed and fires only while true
G.keys.note({ id, keys: ['t', 'f', 'v'], label, tool })   // a key that only a tool handles (onKey), for the list;
                                                          // called by the module that owns the tool; `tool`: i18n key of its name
G.keys.notes()   G.keys.display('Ctrl+s') -> 'Ctrl+S'   G.keys.displayAll(shortcut) -> '+ / ='
```

`G.ui.keyList()` returns the complete list as an element (game menu,
help window, title help page); it is built from the registry, so a
registered shortcut is listed by construction. Keys taken by the shell:
`V` view options, `J` messages, `F1` help, the view option keys `G`, `5`
to `9` and `0` (below), besides those of section 3.5.
A key the game used does not also press the focused button on release.

## Windows (section 10.2)

Where a window opens: where the player dragged it to earlier in this
session (`ride:*` inspectors share the place of their kind and step aside
while one is there); else `def.x` / `def.y`; else the middle of the page
with `def.center: true`; else the first free place down the left edge,
then down the right edge, so that the middle stays free for building; else
a cascade. Windows never cover the toolbar or the status bar, also while
dragged (`G.ui.safeTop`, `G.ui.safeBottom`; CSS variables `--safe-top`,
`--safe-bottom`), and a window that grows is moved back inside.

```js
win.moveTo(x, y)   win.center()   win.remember()
G.ui.avoid(el)                 // automatic placement keeps new windows off this HUD element
G.ui.topWindow()   G.ui.closeTopWindow() -> bool
```

At most `G.ui.maxInspectors` (5) inspectors of one kind stay open; opening
one more closes the one longest out of use.

`W.tabs` rows wrap inside their window instead of being cut off.

## Widgets (section 10.3)

```js
W.chart({ w, h, series, min, max, format, zeroLine,
          minStep,                  // smallest tick step: 100 for whole dollars in cents, 1 for head counts
          time: { every, live },    // or a getter: samples every `every` sim ticks; `live`: the last point is now
          xLabel(k, n) })           // read-out heading for series that are not calendar time
canvas.chartInfo() -> { n, hover, time }    // scripted checks
```

Every chart has round value ticks (1, 2, 2.5, 5 x 10^n), a legend above the
plot and a read-out of the sample under the pointer; with `time` it has
month ticks and labels (the year at each January) and the read-out shows
the date. An empty chart says "Nothing to show yet".
`W.textInput`: Escape gives up the edit.

## Toolbar, status bar, advisor (section 10.4)

Tooltips show the name and the shortcut as key caps (`G.ui.tip(el, tip,
key)`; `el._tipKey`). `G.ui.toolbar.list()` returns the button definitions.

```js
G.ui.status.add({ id, order, icon, text, tip, onClick, cls,
                  hidden() /* not shown while true */, tone() /* '' | 'warn' | 'bad' */,
                  meter() /* optional: {v: 0..1, tone: 'good' | 'warn' | 'bad'}, a small bar */ })
G.ui.advisor.add({ id, order, icon, check() -> null | { text, tip, tone, onClick } })
G.ui.advisor.remove(id)   G.ui.advisor.current()   G.ui.advisor.refresh()
```

The advisor shows warnings as chips at the end of the status bar; a check
runs about once a second and its chip stays while it keeps reporting.
Stock checks (`86-syswin.ui.js`): `cash` (overdrawn), `broken` (a broken
ride and no mechanic, or none on the way for two days), `lost` (3 or more
and 5 % of the guests), `litter` (`G.paths.litterLevel()` from 0.4).
Stock status items: `goal` (order 45, scenarios: the first open goal and
the months left), `cash` turns red below zero, `ratingMeter` (next to the
rating: red below 300, amber below 600, green above; colours from the
`--ok / --warn / --bad` tokens; a click opens the Park rating tab).

The ticker floats above the windows, wraps to two lines and stays while
the pointer rests on it; a click goes to the place of the message or opens
the history (`G.ui.followNews(item)`: goes to the place and, when the
message is about a ride, guest or staff member still in the park, opens
their window). `G.ui.newsText(item)` writes a message with its subject's
current name, so a renamed ride shows under its new name;
`G.ui.newsSubjects[kind] = {name(id), open(id)}` adds kinds. A "Paused" sign shows under the toolbar (a click resumes)
and the pause button of the toolbar carries the word while paused.

The stock advisor chips, in order: `cash` (overdrawn), `costs` (the last
complete month's running costs and wages were more than its income and
the cash runs out within a year at that rate: `G.economy.outlook().warn`; amber, red when the cash lasts three months
or less; a click opens the finance window; hidden while `cash` shows),
`broken` (a ride broken down that no mechanic is coming to: at once when
the park has no mechanic or the ride has no path to its exit, else after two
days), `lost`, `litter`, `rating` (what holds the park rating down most,
`G.park.ratingAdvice()`, in a park of thirty guests or more: something
wrong now that costs 30 points or more and has no chip of its own, or, while
the rating is under the objective's bar, or under 500 without one, what is
missing; a click opens the Park rating tab, whose last line says the same).

`G.w.list({ wrap: true, rowH: 30 })` gives rows that may take two lines of
smaller type instead of ending in an ellipsis; a table column of
`81-table.ui.js` takes `wrap: true` for the same (the status column of
the ride table). `tools/ui-late.mjs` measures both, in both languages.

## View options (sections 8.10 and 10.7)

The eye button (`V`) opens them; all go through `G.render.setOption`.

| Option | Path | Key |
| --- | --- | --- |
| Grid lines | `grid` | `G` |
| Height marks | `heightMarks` | `9` |
| Land ownership | `ownership` | |
| Underground view | `underground` | `0` |
| Scenery | `seeThrough.scenery` / `hide.scenery` | `5` |
| Rides | `...ride` | `6` |
| Supports | `...support` | `7` |
| Guests | `...guest` | `8` |
| Paths, shops, staff, vehicles | `...path`, `...shop`, `...staff`, `...vehicle` | |

A key of a category steps through shown, see-through and hidden; every key
answers with a toast (one at a time, `slot: 'view'`). The two switches of a
row exclude each other. "Show everything" (`G.ui.resetViewOptions()`)
restores the plain view, and the eye button carries a dot while anything is
hidden, see-through or marked. View options are not saved.

Supports are a category without elements of their own: the posts under
track (`46-track.ui.js`) and the pillars under raised paths
(`32-paths.ui.js`) are drawn inside their piece's drawer, so those two ask

```js
G.render.partAlpha('support') -> 0 | 0.3 | 1     // hidden, see-through, as drawn
```

and multiply `ctx.globalAlpha` by it. A module with a part of this kind
(a canopy, a fence) can add a category the same way:
`G.render.categories.push('canopy')`, a string `view.cat.canopy`, and
`partAlpha('canopy')` in its drawer.

## Feedback (section 10.5)

```js
G.ui.toast(key, { kind, params, ms, top, slot })   // kind 'error': beside the pointer when it was used in the last 6 s; top: true forces the toast;
                                                   // slot: replaces the toast still showing under the same name
G.ui.cursorNote(text, kind) -> bool          // a note beside the pointer
G.ui.pointer                                 // { x, y, at, seen }: last pointer position on the page
G.ui.confirm({ ..., pref: 'confirmDemolish' })   // asks only while that preference is on; otherwise onYes runs at once
G.ui.alert({ title, text, params, yes, onYes })  // one button: something to read and dismiss (Enter, Escape, a click beside it)
G.ui.loadFailed(result)                      // why a save did not load: a dialog for "newer version" and "not a save", else a toast
```

`G.ui.toastResult(r)` therefore shows every refusal beside the pointer.
When the tool's own label already shows the same reason there, the label
jumps instead of the text appearing twice.

## Title screen, system windows (section 10.7)

```js
G.ui.title.onBack = function () { ...; return true; }   // Escape on a title page
G.ui.keyList()   G.ui.mapSizeOptions   G.ui.slotName(slot)   G.ui.savedAt(ms)
G.ui.openNews()                                          // opens (the toolbar button toggles)
```

The game menu has five tabs: Game (replaced by `68-scenarios.ui.js`: what
is being played, restart, and the ways to the title pages), Save and load
(named slots with date, time and size; saving over a slot, loading and
deleting ask first), Options, Sound and effects (the master volume and the
rows of `G.ui.addOption`: mixer, mute, weather effects), Keyboard and
mouse. Starting a sandbox park goes through the title's sandbox page only.

Options, in three groups, each row marked `data-opt="<id>"`:

* Game: language; autosave (every month, every three months, once a year,
  off: then not on leaving the page either); pause when the window is not
  in front (a game the player paused himself stays paused;
  `G.debug.focus(false / true)` acts as blur / focus for scripts); ask
  before demolishing a ride.
* Display: dates and money, each style shown by example (styles that read
  alike in the language are offered once); colour-blind friendly markers;
  full screen.
Modules add rows with `G.ui.addOption({id, tab: 'display' | ..., order,
build})`; Display carries the units dropdown (`81-fmt.ui.js`).

* Controls: scroll at the screen edges; scroll speed 50 to 200 %; trackpad
  scrolling moves the view.

The menu fits 1280 x 720 with every tab (`tools/ui-shell.mjs` checks the
window against the page and looks for cut-off text in both languages).

**Saves from another version.** `G.save.load` refuses a save whose format
(`state.version`) or any module slice (`state.mv`) is newer than the
build, before anything of the running game is touched;
`G.ui.loadFailed(r)` then shows a dialog that names both versions and says
that nothing was loaded. The same call serves the save tab, the title's
load page, Continue and file import. Older saves are migrated:
document-wide steps with `G.save.registerMigration(fromVersion, fn)`, a
module's own with `G.registerModule({ version, migrate: { from: fn } })`
(they run before the `load` hooks). `test/fixtures/save-418a90b.txt` is a
park saved by the first release; `test/save-compat.shell-finance.test.mjs`
loads it and plays on.

**Saves from the other game.** `G.save.load` refuses a Lift Hill Tycoon save
(its file envelope with format `'lift-hill-tycoon-save'`, its `gz1:` / `js1:`
slot text or its bare state) with `save.err.otherGame` before anything is
installed; the import dialog names the other game, and the file picker also
accepts `.lhtsave`.

**Thumbnails.** `G.save.toSlot(slot, {thumb})` stores a picture (a data URL
string of 24k characters or less) beside the slot under
`skyrail.thumb.<slot>`; without `thumb` it asks `G.save.thumbnail()`, which
the UI sets to `G.ui.saveThumb` (a 160 x 100 JPEG of the middle of the
view, null on the title screen). The slot index records `cash`, `guests`,
`rating` and `thumb` (has a picture); `G.save.thumb(slot)` returns the
picture or null. When storage is full the oldest pictures go first;
deleting a slot deletes its picture. `G.ui.slotThumb(s, w, h)` and
`G.ui.slotSummary(s)` draw them in the save tab and the title's load page.

`G.platform.storage.volatile` is true when saves do not outlast the page
(headless, or a browser that blocks storage); the save tab and the title
screen then say so.

## Frame loop, saving (sections 7.4 and 8.11)

Nothing runs while `document.hidden`; coming back does not jump (the gap
counts as 0). A renderer that throws is retried once a second instead of
60 times. Leaving the page or sending it to the background (`pagehide`,
`visibilitychange`) writes the autosave slot, unless the title screen is up
or autosave is off.

## Sprites, terrain cells and the frame budget (sections 8.4, 8.11 and 14)

What a frame costs in Chromium with GPU raster goes with the **bytes of the
distinct canvases it reads**, not with the number of blits or of canvases.
Measured in the scene of `tools/perf-park.mjs` at zoom 1 with 7000 blits a
frame: sprites from three atlas pages of 2048 px (48 MB) 12 ms of
`drawImage`, from two 3.8 ms, from one 2.4 ms; from seven pages of 1024 px
(28 MB) the same as from one; with pages of 4096 px (64 MB each) a frame
took 190 ms. Why the browser does this was not found out; the numbers were.
A second rule: a canvas that is written after it was read in the same
frame flushes the frame so far (about 1 ms each time).

From these follow, in `70-gfx.ui.js` and `71-render.ui.js`:

* **Atlas pages are 1024 px.** Sprites larger than 720 px still get a canvas
  of their own.
* **Compaction.** Pages fill in the order sprites are first drawn, so after
  a rotation the sprites in use lay spread over every page with room (the
  slow seconds after a rotation that stayed slow: 17 to 22 ms a frame
  instead of 6). `G.sprites` stamps what the renderer draws (`spr.used`);
  when the sprites of the last frames lie on more pages than they need
  (more than 1.25 times plus one), their pixels are copied to fresh pages,
  the ones in use first and together, the others on pages of their own,
  in slices of a frame's budget (and at most `G.sprites.areaMax` device
  pixels a frame). Sprites not drawn for 1800 frames lose their pixels and
  come back when drawn, and once the new pages hold 35 % of the budget so
  do the ones not drawn for 600 frames. The wait before the next
  compaction doubles each time (20 frames to 2400) and starts again after
  a wave of sprites made for the first time (not the ones made again).
  `G.sprites.compactions`, `moved` and `remade` count. Pages let go (a
  dropped scale, an art skin switch, a compaction's old pages) are used
  again for new pages instead of becoming garbage (the collector paused
  for 45 to 65 ms for a few dozen dropped canvases).
* **Sprites are made at the start of the next frame.** Inside
  `G.render.frame` (`G.sprites.begin(inline, ms, max)` .. `end(ms, max,
  true)`) a sprite without pixels is queued when it is first drawn and
  made when the next frame begins, before it reads any page, oldest first,
  for the frame's budget (a page written after it was read in the same
  frame is copied by the browser); `G.sprites.ready(spr)` is the renderer's question
  and `G.sprites.alt(spr)` the stand-in: the same picture of a smaller
  zoom when it was drawn there lately (zooming in), else nothing for that
  frame. The first two sprites of a calm frame are still made at once
  (`G.sprites.inline`), so a walker's new step does not blink. Outside
  `G.render.frame` (picking, `view.draw()` by hand, thumbnails) everything
  is made at once, as before. A sprite handle is still opaque and never
  stale; `get` no longer rasterises inside a budgeted frame.
* **Terrain cells** are about 512 L-px square at every zoom (512 px at zoom
  1 and 2, 256 at 0.5, 128 at 0.25: a cell costs about 2 ms to paint
  everywhere). Cells never painted before are painted nearest the middle
  of the view first, for the frame's budget and at least one a frame; a
  cell that was painted and is dirty (the land changed) is repainted at
  once. Until a cell is painted, the cells of the last zoom stand in
  (scaled; the old cache is kept until the new cells are there, 240 frames
  at most), or after a rotation the map's outline in the ground colour of
  the middle of the view. When nothing is missing, one cell of the ring
  just outside the view is painted per frame, so scrolling finds its
  cells there. A cell's canvas is made when it is first painted.
* **The budget** (`G.render.budget`): `share` (0.3) of a usual frame's
  time, or `slackShare` (0.5) of the time the display leaves between two
  frames when that is more, between `minMs` (1) and `maxMs` (8). Cells
  take `cellShare` (0.5) of it, sprites what is left, at most `sprites`
  (48) and `G.sprites.areaMax` (1.5 Mpx) a frame: like cells, a vector
  sprite is painted when the frame is flushed, and 291 sprites made in one
  frame after an art skin switch took 105 ms. The clock sees little of a cell's cost (the browser
  paints when the frame is flushed), so a cell is charged at least
  `tileMs` (0.005) for every tile painted into it. `G.render.perf` has
  `built`, `queued` (what earlier frames asked for and is still not
  made), `cellsRendered` and `pages` (changes of atlas page among the
  sprites drawn) for the last frame.

Measured (`node tools/shot.mjs --gpu --quiet --pw tools/perf-rot.mjs`,
Apple M4 Max, 1400 x 900, the scene of `perf-park` with 2000 walkers; draw
time of `G.render.frame`):

| | before | after |
| --- | --- | --- |
| zoom 1, steady, first rotation seen | 6.3 ms | 4.1 to 4.3 ms |
| zoom 1, every frame after a rotation (also after turning back) | 15 to 22 ms | 4.5 to 5.4 ms |
| zoom 1, the frame of the rotation | 23 to 35 ms | 7 to 9 ms |
| zoom 0.5, the frame of the rotation (steady 2.7) | 13 to 16 ms | 3.9 to 5.6 ms |
| zoom 1 to 2, the frame of the change | 14.6 ms | 5.5 to 8 ms |
| zoom 1 to 0.25, the frame of the change (steady 2.7) | 35 ms | 3.8 to 12 ms |
| worst frame of the 4 s after a rotation, against the steady frame that follows | 3 to 4 times | 1.5 to 2.4 times |

The aim "no frame above twice the steady frame" is met by most runs and
missed by a single frame in some (2.0 to 2.4 times, 1 to 2 ms over), and
by the first frame of a zoom-out to 0.25 in some runs (up to 12 ms against
2.7). Until its cells are painted (0.1 to 0.4 s at zoom 0.25) the far zoom
shows the flat stand-in after a rotation. Not measured: a slower machine,
a display of more than 1400 x 900, Firefox and WebKit (the scripts pass
there; the frame times were taken in Chromium only).

## Build and tools (sections 2.4 and 2.6)

```
node build.mjs --release [--out path]   # strict, without src/97-example*; window.__BUILD.kind === 'release'
node tools/check.mjs [--key name] [--dev] [--only a,b] [--skip-tests]
```

`tools/money.mjs` (headless) plays a large park for two years and prints
where its money goes (`docs/api-economy.md`, "Late-game money").
`tools/ui-shell.mjs` is the browser regression of the forecast window, the
research and finance windows, the view options and their keys, the options
and the newer-save dialog (`SHF_LANG`, `SHF_OUT`).

`tools/check.mjs` builds `.tmp/<key>/index.html` and runs the headless
tests and every browser script with `--strict`: `smoke.mjs` (two sizes),
`flow.mjs` (English and Chinese), `toolrule.mjs`, `touch.mjs` (`--touch`),
`saves.mjs`, `monkey.mjs` (600 random actions; `MONKEY_N`, `MONKEY_SEED`,
`MONKEY_MONEY` for longer hunts), every `tools/ui-*.mjs` of the feature
modules (both languages and sizes) and `audio-check.mjs`. `--only` takes
`tests`, `smoke`, `flow`, `toolrule`, `touch`, `saves`, `monkey`, `ui` (or
one script by name, `ui-rides`), `audio`.
`SMOKE_OUT` / `FLOW_OUT` set where screenshots go. `smoke.mjs` and
`flow.mjs` run on the release build; smoke checks the example feature only
when the build carries it. `test/ui-shell.test.mjs` checks the release
build and the tool-window links without a browser.
`G.render.ghostCount()` returns the number of ghosts shown.
