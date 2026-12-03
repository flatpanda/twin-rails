# Low-end machines: targets, harness, v1.0.0 baseline

The dev machine is an Apple M4 Max. The game has to run acceptably on any
machine on the market, including a laptop with about a fifth of that
single-core speed (an Intel N50 at 1920 x 1080, DPR 1 or 1.25, a weak
integrated GPU). This file holds the targets, how they are measured, the
figures of v1.0.0 and where its time goes.

## 1. Targets (owner, 2026-12-03)

Measured with Chromium's CPU throttle at rate 5, 1920 x 1080, DPR 1, in
both art skins (`flat`, `classic`) and both shells (`modern`, `classic`),
at the default zoom (1) and the most zoomed-out one (0.25), in rotation 0
and after a rotation (1):

| Case | Target |
| --- | --- |
| Busy park (~1,500 guests, 6+ coasters running, many flat rides and stalls), 1x | median frame <= 33 ms, p95 <= 50 ms; the sim keeps real time at 1x and 2x |
| Stress park (~3,000 guests), 1x | median frame <= 50 ms; the sim keeps real time |
| Stress park, top speed (8x) | degrades gracefully (sim first, frames skipped); input responsive: no frame > 250 ms |
| One-off hitches: skin switch, rotation, a big window, save, load, autosave | <= 250 ms |
| Boot to the title screen | <= 4 s |

Frames arrive at multiples of the 60 Hz vsync, so "33 ms" means every
second vsync (30 fps) and "50 ms" every third; the harness allows 0.5 ms
of vsync jitter above each figure. "Keeps real time" is sim ticks run /
ticks real time asks for >= 0.97.

Hard rules for every change made against these targets: the sim stays
deterministic and unchanged in outcome (`node tools/baseline.mjs --diff`
against `test/baselines/release.json`: 0 deterministic deltas); the picture
at default settings stays the same (pixel-compare against main; a quality
trade-off must be opt-in, or automatic only while frames are slow,
documented and tested); `node test/run.mjs -j 8` passes; the release build
stays under 3.2 MB.

## 2. The harness: `tools/perf-lowend.mjs`

```
node tools/perf-lowend.mjs                    # everything (about 100 min): boot, sim alone, steady matrix, UI cases, hitches
node tools/perf-lowend.mjs --quick            # modern shell, rotation 0, 3 s windows, one run a row
node tools/perf-lowend.mjs --scenes busy --skins classic --zooms 1 --only steady
node tools/perf-lowend.mjs --throttle 6 --scenes busy,stress --shells modern --rots 0 --only steady
node tools/perf-lowend.mjs --no-gpu ...       # software raster: a pessimistic bound for a weak GPU
node tools/perf-lowend.mjs --profile          # CPU profiles of four cases, top functions by phase
node tools/perf-lowend.mjs --profile --detail full --profile-cases stress:sim,busy:classic:modern:1:0:1
```

It builds a release `index.html` of the tree into `.tmp/perf-lowend/`
(`--html` / `--no-build` to measure another page), opens it in Playwright's
Chromium with GPU raster and vsync, slows the renderer's main thread with
CDP `Emulation.setCPUThrottlingRate` (`--throttle`, default 5), and writes
a readable log, a table and `.tmp/perf-lowend/result.json` (`--json`).
`--help` lists every option. (Sections 4 to 9 were measured with the first
version of the harness: one window a row, a verdict on the frame
intervals, warm caches for the hitches, the generated park only. Section
10 has the method below.)

Scenes are made once per run, unthrottled, and saved (`G.save.serialize`);
every page that measures a scene loads that save with `G.save.load`, as a
player loads a park:

* `busy` / `stress`: the park generator (`G.parkgen.start`), a 96 x 96
  `plains` map, 30 attractions (7 coasters, a water ride, a railway, 7
  thrill and 11 gentle flat rides, the hedge maze among them), 17 stalls,
  lush scenery, 50 staff, 2,716 map elements, park hash `e22d9b7f`, topped
  up to 1,500 and 3,000 guests with `G.debug.guests` (again before every
  window: guests leave). Camera on the middle of the attractions.
* `colossus` / `goldspire`: the management scenarios Colossus Fields and
  Goldspire, started and played 9,000 ticks (four months), seen from the
  camera their save holds (the park gate), with the guests they have.

The steady windows run with the autosave off (it is a hitch of its own).
Before every window the harness reads the machine's 1-minute load average
(`os.loadavg`) and waits up to `--load-wait` (120 s) for it to fall to
`--max-load` (8); the load goes into every row of `result.json`, and a row
measured above the limit is flagged (`!` in the table).

What it measures:

* **steady**: per scene x art x shell x zoom x rotation x speed (busy and
  the scenarios 1x and 2x, stress 1x and 8x) `--runs` windows (3) of real
  frames (`--secs`, 5 s, after a 2.5 s pre-roll at the window's speed). A
  row reports the median over its runs of every figure (never the best
  run; each run is kept in the JSON): frame interval rAF to rAF (median,
  p95, max), the game's own main-thread ms per frame (sim + render + UI +
  input + save pump, from named wrappers round `G.sim.advance`,
  `G.render.frame`, `G.ui.frame`, ...; median and p95 over the frames), sim
  ticks against real time, long tasks, the renderer's and the sprite
  cache's counters, the low detail mode at the end of each run. Busy and
  scenario 1x rows run three more windows with the crowd detail set to
  Full (`--no-full` leaves them out).
* **verdict**: on the main-thread ms, which does not jump by vsync steps:
  busy 1x median <= 30 and p95 <= 45 ms and sim/real >= 0.97; 2x
  sim/real; stress 1x median <= 45 and sim/real; stress 8x no frame over
  250 ms. The frame-interval verdict (median <= 33, p95 <= 50 with 0.5 ms of
  vsync slack) is shown beside it. The main-thread figure leaves out the
  browser's own main-thread work for the frame (the canvas recording's
  `RasterImplementation::RasterCHROMIUM`, 5 to 10 ms a throttled frame, and
  the commit), so a row can pass on it and still show 50 ms frames.
* **ui** (busy, zoom 1, 1x): steady windows with the ride list open (both
  shells), the finance window open (classic shell), the Silver Arrow coaster
  design following a pointer that goes round a circle, and the pointer
  moving with no tool (the hover pick); the latency of the pointer moves
  (the event to the end of the next frame drawn after it: Event Timing
  leaves continuous events out) and of keys (Event Timing).
* **simTick**: ms per tick of `G.sim.step` with the game paused.
* **hitches**: each group in a fresh page loaded from the scene's save, so
  that the caches the action needs are cold; the action runs inside a
  frame callback (as a click handler runs), then the longest frame interval
  in the 2 to 12 s after it: art skin switches both ways (and flat ->
  classic after a rotation), shell skin switches, rotation, zoom to 0.25
  and back, opening the guest list, ride list, finances, staff and park
  windows (by clicking their toolbar buttons; the first two again in the
  classic look), a manual save, loading it, a month rollover with the
  autosave, and the rotate keys pressed every 0.4 s for 4 s while the
  pointer moves (at 4x busy, 8x stress).
* **boot**: a fresh profile, navigation to the first painted title screen
  (two frames after `G.ui.title.visible`), median of three.
* **--profile**: a CDP CPU profile per case (`.tmp/perf-lowend/<case>.cpuprofile`,
  opens in Chrome DevTools), self time and inclusive time per function in
  ms per frame (and per tick for the sim), split by phase, with page lines
  mapped back to `src/` files; plus canvas calls per frame (`drawImage`,
  `fill`, `stroke`, `putImageData`, ...) counted over 20 frames.
  `scene:sim` profiles the sim alone; `--detail` sets the crowd detail.

Limits of the emulation: the throttle slows the renderer's main thread
only. GPU raster and the compositor run at the dev machine's speed, so the
weak integrated GPU of a real N50 is not modelled, and nor are its memory
bandwidth and caches. `--no-gpu` (software raster in the headless shell)
bounds it from the other side: the canvases are then rasterised on the
CPU instead of the GPU. No real low-end laptop was measured.

## 3. How the game runs a frame (v1.0.0)

* **One thread.** Sim, rendering, UI and save compression all run on the
  page's main thread; there are no workers and no OffscreenCanvas
  (`grep` for `Worker`, `OffscreenCanvas`, `requestIdleCallback` in `src/`:
  none).
* **One rAF callback per frame** (`src/99-boot.ui.js:46`): `dt` = time since
  the last frame, clamped to 100 ms (`:49`); `G.sim.advance(dt, 12)` (`:51`);
  `G.save.pump(3)`, 3 ms of a pending autosave's compression (`:52`); input;
  `G.ui.frame` (bindings 4 times a second); `G.render.frame()` (`:57`),
  which draws every view, every frame. Nothing runs while the page is hidden.
* **Ticks vs frames** (`src/12-clock.js:103-121`): a fixed-step accumulator.
  `acc += dt * 30 * speed / 1000`, capped at `speed * 4` ticks (`:106`); ticks
  run while `acc >= 1`; once the ticks of this frame have taken more than
  12 ms the whole ticks left are dropped (`acc %= 1`, `:116`). `G.sim.alpha`
  is the fraction left for interpolation.
* **When a frame overruns**, the next frame simply comes later. The sim
  catches up by running more ticks in that frame, up to the 12 ms budget, the
  `speed * 4` cap and the 100 ms clamp; past those the game time runs slower
  than real time (no spiral). The renderer has no budget of its own except
  for making new sprites and terrain cells (`R.budget`,
  `src/71-render.ui.js:2407`): it always draws the whole view. So:
  * at 1x every frame interval above 100 ms loses game time (the clamp; the
    4-tick cap binds at 133 ms): the stress park in classic art at zoom 1
    ran at 0.62 of real time;
  * at 8x the render takes most of the frame and the sim gets at most 12 ms
    of it: 0.07 to 0.28 of the speed asked for, and nothing skips a render
    to let the sim keep up.

## 4. Baseline: v1.0.0 (`3c6eb61`), throttle 5x

Chromium 159.0.8154.6, release build of `3c6eb61` (2,726,554 bytes),
2026-12-02. JSON: `.tmp/perf-lowend/baseline-v1.0.0.json` (not committed;
rerun with `node tools/perf-lowend.mjs`).

### 4.1 Boot and the sim alone

| Measure | v1.0.0 | Target |
| --- | --- | --- |
| Boot: title screen painted (G.ready at 578 ms, HTML parsed at 305 ms) | 746 ms | 4,000 ms: **met** |
| Sim alone, busy (1,533 guests) | 0.96 ms per tick, 29 ms of every second at 1x | |
| Sim alone, stress (3,029 guests) | 2.62 ms per tick, 79 ms of every second at 1x | |

Inside the frame loop the same ticks cost 1.6 to 2 times as much (2.1 to
2.8 ms per tick busy, 3.2 to 6 ms stress, column "Sim" below divided by
ticks per frame); why was not traced.

### 4.2 Steady frames

Frame intervals in ms; "Sim" and "Render" are main-thread ms per frame in
`G.sim.advance` and `G.render.frame`. The rest of a frame is mostly the
browser's own main-thread work (section 5, R8).

| Scene | Art / shell | Zoom | Rot | Speed | Median | p95 | Max | Sim | Render | Sim / real | Target |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| busy | flat / modern | 1 | 0 | 1x | 49.9 | 50.1 | 50.1 | 2.7 | 30.8 | 0.99 | **missed** |
| busy | flat / modern | 1 | 0 | 2x | 50 | 50.1 | 66.7 | 5.1 | 38.7 | 1.00 | met |
| busy | flat / modern | 1 | 1 | 1x | 50 | 66.6 | 66.7 | 3.1 | 43.1 | 1.00 | **missed** |
| busy | flat / modern | 1 | 1 | 2x | 50 | 66.6 | 66.8 | 5.5 | 43.7 | 1.00 | met |
| busy | flat / modern | 0.25 | 0 | 1x | 50 | 66.6 | 83.3 | 3.0 | 28.6 | 0.99 | **missed** |
| busy | flat / modern | 0.25 | 0 | 2x | 50 | 66.7 | 83.4 | 5.3 | 28.8 | 1.00 | met |
| busy | flat / modern | 0.25 | 1 | 1x | 50 | 50.1 | 66.8 | 3.2 | 27.3 | 1.00 | **missed** |
| busy | flat / modern | 0.25 | 1 | 2x | 50 | 50.1 | 66.7 | 5.3 | 26.1 | 1.00 | met |
| busy | flat / classic | 1 | 0 | 1x | 100.1 | 116.7 | 133.3 | 6.2 | 95.4 | 0.92 | **missed** (outlier, see 4.4) |
| busy | flat / classic | 1 | 0 | 2x | 116.7 | 133.4 | 133.4 | 11.4 | 107.9 | 0.78 | **missed** (outlier) |
| busy | flat / classic | 1 | 1 | 1x | 66.6 | 66.7 | 83.4 | 5.1 | 53.9 | 1.00 | **missed** |
| busy | flat / classic | 1 | 1 | 2x | 66.6 | 83.4 | 83.4 | 8.8 | 53.4 | 0.99 | met |
| busy | flat / classic | 0.25 | 0 | 1x | 49.9 | 50.1 | 50.1 | 3.7 | 26.4 | 1.00 | **missed** |
| busy | flat / classic | 0.25 | 0 | 2x | 50 | 50.1 | 66.7 | 6.2 | 27.1 | 1.00 | met |
| busy | flat / classic | 0.25 | 1 | 1x | 49.9 | 50.1 | 50.1 | 3.5 | 25.8 | 1.00 | **missed** |
| busy | flat / classic | 0.25 | 1 | 2x | 50 | 50.1 | 50.1 | 6.3 | 26.5 | 1.00 | met |
| busy | classic / modern | 1 | 0 | 1x | 66.6 | 66.7 | 83.4 | 4.9 | 54.7 | 1.00 | **missed** |
| busy | classic / modern | 1 | 0 | 2x | 66.7 | 83.4 | 83.4 | 8.4 | 54.3 | 1.00 | met |
| busy | classic / modern | 1 | 1 | 1x | 66.7 | 66.8 | 83.3 | 4.8 | 57.4 | 1.00 | **missed** |
| busy | classic / modern | 1 | 1 | 2x | 83.3 | 100 | 100 | 10.4 | 67.7 | 0.97 | met |
| busy | classic / modern | 0.25 | 0 | 1x | 66.6 | 66.7 | 66.8 | 5.1 | 37.6 | 1.00 | **missed** |
| busy | classic / modern | 0.25 | 0 | 2x | 66.6 | 66.8 | 83.3 | 8.5 | 37.2 | 0.99 | met |
| busy | classic / modern | 0.25 | 1 | 1x | 50 | 66.7 | 66.7 | 4.4 | 35.0 | 1.00 | **missed** |
| busy | classic / modern | 0.25 | 1 | 2x | 66.6 | 66.8 | 83.4 | 8.2 | 37.1 | 0.99 | met |
| busy | classic / classic | 1 | 0 | 1x | 83.3 | 100 | 100.1 | 7.1 | 76.8 | 1.00 | **missed** |
| busy | classic / classic | 1 | 0 | 2x | 83.4 | 100.1 | 116.7 | 12.1 | 76.6 | 0.93 | **missed** |
| busy | classic / classic | 1 | 1 | 1x | 66.7 | 83.4 | 83.4 | 5.0 | 65.2 | 1.00 | **missed** |
| busy | classic / classic | 1 | 1 | 2x | 83.4 | 100.1 | 116.7 | 10.9 | 75.5 | 0.96 | **missed** |
| busy | classic / classic | 0.25 | 0 | 1x | 50.1 | 66.7 | 66.8 | 4.7 | 36.8 | 1.00 | **missed** |
| busy | classic / classic | 0.25 | 0 | 2x | 66.6 | 83.3 | 83.4 | 8.5 | 38.9 | 1.00 | met |
| busy | classic / classic | 0.25 | 1 | 1x | 50.1 | 66.8 | 83.4 | 4.4 | 37.2 | 1.00 | **missed** |
| busy | classic / classic | 0.25 | 1 | 2x | 66.6 | 66.7 | 83.3 | 6.7 | 36.1 | 1.00 | met |
| stress | flat / modern | 1 | 0 | 1x | 83.3 | 83.4 | 100.1 | 8.7 | 67.4 | 1.00 | **missed** |
| stress | flat / modern | 1 | 0 | 8x | 83.3 | 99.9 | 100.1 | 13.7 | 66.3 | 0.21 | met (max <= 250) |
| stress | flat / modern | 1 | 1 | 1x | 83.3 | 116.5 | 116.7 | 10.0 | 74.4 | 0.96 | **missed** |
| stress | flat / modern | 1 | 1 | 8x | 100 | 116.7 | 116.7 | 14.3 | 86.4 | 0.13 | met |
| stress | flat / modern | 0.25 | 0 | 1x | 83.3 | 133.3 | 133.4 | 12.0 | 52.2 | 0.94 | **missed** |
| stress | flat / modern | 0.25 | 0 | 8x | 83.3 | 116.7 | 133.3 | 14.1 | 45.6 | 0.16 | met |
| stress | flat / modern | 0.25 | 1 | 1x | 66.7 | 83.4 | 116.6 | 8.2 | 37.6 | 0.99 | **missed** |
| stress | flat / modern | 0.25 | 1 | 8x | 66.7 | 83.3 | 83.4 | 13.5 | 36.8 | 0.22 | met |
| stress | flat / classic | 1 | 0 | 1x | 133.4 | 200 | 200.1 | 12.8 | 139.1 | 0.62 | **missed** (outlier) |
| stress | flat / classic | 1 | 0 | 8x | 166.7 | 200 | 216.6 | 14.4 | 152.0 | 0.07 | met |
| stress | flat / classic | 1 | 1 | 1x | 166.6 | 183.3 | 200 | 11.9 | 138.9 | 0.62 | **missed** (outlier) |
| stress | flat / classic | 1 | 1 | 8x | 83.4 | 100.1 | 100.1 | 13.9 | 74.7 | 0.17 | met |
| stress | flat / classic | 0.25 | 0 | 1x | 50.1 | 66.7 | 83.4 | 7.5 | 32.7 | 0.99 | met |
| stress | flat / classic | 0.25 | 0 | 8x | 66.6 | 66.8 | 66.8 | 13.5 | 31.0 | 0.28 | met |
| stress | flat / classic | 0.25 | 1 | 1x | 50 | 66.7 | 66.8 | 7.3 | 32.2 | 1.00 | met |
| stress | flat / classic | 0.25 | 1 | 8x | 83.3 | 100 | 100.1 | 14.7 | 39.9 | 0.18 | met |
| stress | classic / modern | 1 | 0 | 1x | 116.8 | 133.4 | 133.4 | 14.8 | 102.3 | 0.66 | **missed** |
| stress | classic / modern | 1 | 0 | 8x | 116.7 | 133.3 | 133.4 | 14.6 | 99.3 | 0.09 | met |
| stress | classic / modern | 1 | 1 | 1x | 133.3 | 150 | 150 | 14.2 | 111.8 | 0.62 | **missed** |
| stress | classic / modern | 1 | 1 | 8x | 116.7 | 133.4 | 149.9 | 14.7 | 104.8 | 0.09 | met |
| stress | classic / modern | 0.25 | 0 | 1x | 83.4 | 100 | 100.1 | 12.7 | 48.9 | 0.95 | **missed** |
| stress | classic / modern | 0.25 | 0 | 8x | 83.4 | 100.1 | 116.6 | 14.8 | 51.0 | 0.13 | met |
| stress | classic / modern | 0.25 | 1 | 1x | 100 | 116.7 | 116.7 | 14.9 | 55.6 | 0.86 | **missed** |
| stress | classic / modern | 0.25 | 1 | 8x | 83.3 | 100 | 116.7 | 14.5 | 47.3 | 0.14 | met |
| stress | classic / classic | 1 | 0 | 1x | 99.9 | 100.1 | 116.7 | 10.6 | 80.1 | 0.96 | **missed** |
| stress | classic / classic | 1 | 0 | 8x | 83.3 | 100.1 | 116.7 | 14.1 | 70.8 | 0.18 | met |
| stress | classic / classic | 1 | 1 | 1x | 116.6 | 116.7 | 133.3 | 13.6 | 96.5 | 0.87 | **missed** |
| stress | classic / classic | 1 | 1 | 8x | 116.7 | 133.4 | 133.4 | 14.5 | 99.3 | 0.10 | met |
| stress | classic / classic | 0.25 | 0 | 1x | 83.3 | 99.9 | 100.1 | 11.8 | 46.2 | 0.98 | **missed** |
| stress | classic / classic | 0.25 | 0 | 8x | 83.3 | 100 | 100 | 14.4 | 47.5 | 0.15 | met |
| stress | classic / classic | 0.25 | 1 | 1x | 83.4 | 100 | 100.1 | 12.9 | 50.4 | 0.93 | **missed** |
| stress | classic / classic | 0.25 | 1 | 8x | 83.3 | 99.9 | 100.1 | 14.3 | 46.6 | 0.15 | met |

Summary against the targets:

* **Busy, 1x: missed everywhere** (0 of 16). Flat art runs at 50 ms
  (20 fps), classic art at 50 to 83 ms. To reach 33 ms the main thread has
  to fall from about 45 ms a frame to under 30 ms in flat art (a third
  less), and from 60 to 80 ms to under 30 in classic art at zoom 1 (half
  or more).
* **Busy, sim at 1x and 2x**: real time everywhere except classic art at
  zoom 1, 2x (0.78 to 0.96).
* **Stress, 1x: missed in 14 of 16** (66 to 167 ms); the sim falls behind
  where frames pass 100 ms (0.62 to 0.66 of real time in classic art at
  zoom 1).
* **Stress, 8x: input stays responsive** (worst frame 217 ms), but the sim
  runs at 0.07 to 0.28 of 8x and every frame is still drawn in full.

### 4.3 Hitches

Worst frame interval in the 2 s (3 s for skin, rotation, zoom and load,
12 s for the month rollover) after the action, ms. The steady frames of
this park are already 50 to 133 ms, so most of these are the steady frame,
not the action. Two runs: the full run and a hitches-only rerun.

| Action | Busy: action / worst frame | Stress: action / worst frame | Target 250 ms |
| --- | --- | --- | --- |
| Art flat -> classic | 0.1-2.3 / 100-200 | 0.1-2.8 / 133-200 | met |
| Art classic -> flat | 0.8-0.9 / 50-67 | 0-1.2 / 67-100 | met |
| Shell modern -> classic, back | 11-19 / 50-67 | 13-19 / 83-183 | met |
| Rotate, rotate back | 0.1-1.3 / 67-83 | 0-1.1 / 83-133 | met |
| Zoom 1 -> 0.25, back | 0-0.5 / 67-100 | 0-0.3 / 83-100 | met |
| Open guest list (modern / classic shell) | 18-36 / 67-117 | 8-21 / 67-100 | met |
| Open ride list (modern / classic shell) | 32-48 / 83-200 | 26-36 / 83-134 | met |
| Open finances, staff, park | 8-54 / 67-200 | 8-43 / 83-134 | met |
| **Save to a slot** | **329-449 / 367-517** | **429-573 / 483-633** | **missed** |
| Load the slot | 115-168 / 183-250 | 144-184 / 217-267 | met busy; **missed** stress in one run (267) |
| Month rollover with the autosave, 1x | 0 / 100-117 | 0 / 100-133 | met; the autosave slot is written 7.1 s (busy) and 12.3 s (stress) after the rollover, 3 ms of compression a frame |

The save is one synchronous `G.save.toSlot` (`src/25-save.js:144`): almost
all of it is `G.save.pack()`, LZ compression of the state JSON, 51 ms
unthrottled for the busy park's 1.74 MB of JSON (measured on the dev
machine, headless).

### 4.4 Noise

Each steady figure is one 5 s window. With the frame quantised to vsync
steps, a frame that needs 45 ms sits at 50 ms and one that needs 34 ms at
either 33 or 50 ms: the busy flat zoom 1 window measured 33.4 ms in a
first trial run and 49.9 ms in the full run. The two flat / classic shell
rows at zoom 1 marked "outlier" were measured again on their own, shell
classic, modern, classic in turn: 50 / 50 / 49.9 ms median, render 33.0 /
35.4 / 38.0 ms, the same as the modern shell. The shell skin does not change
the canvas work; those rows caught something else on the machine.

## 5. Where the time goes (hotspots, ranked)

From the CPU profiles (`node tools/perf-lowend.mjs --profile`, 5x throttle,
6 s per case; ms are throttled ms per frame, or per tick for the sim) and
canvas call counts per frame. Cases: busy flat zoom 1 (main thread 49 ms
a frame: render 35.1, "(program)" 9.6, sim 3.2), busy classic zoom 1
(render 49.6, sim 3.5, "(program)" 4.3), busy flat zoom 0.25 (render 27.1,
"(program)" 14.3), stress flat zoom 1 at 1x (render 56.4, sim 6.5) and 8x
(render 63.9, sim 13.9), and the sim alone.

### Render

| # | Hotspot | Where | Evidence |
| --- | --- | --- | --- |
| R1 | **Every guest is 3 to 4 sprite blits at zoom >= 0.75** (legs, torso, head, held item) | `src/34-peeps.ui.js:551` (`G.peepGfx.add`), sprites `:463-495`; provider `src/50-guests.ui.js:10`; drawn in `runOp`, `src/71-render.ui.js:1596` | `drawImage` is the largest self time of every flat case: 11.9 ms busy z1 (5,754 calls a frame, 4,124 of them entity blits from `runOp`), 30 ms stress z1 (9,428 calls); the provider itself 2.8 ms busy / 7.2 ms stress inclusive |
| R2 | **Hedge maze repaints every hedge as vectors each frame** while visitors are inside (to interleave them) | `src/42-flatrides.ui.js:300-321` (`anim`), `mazeWall` `:292` -> `P.box` `src/70-gfx.ui.js:617` | 2,700 `fill` + `stroke` a frame from one maze (450 x 3 faces x 2); 2.3 ms busy, 3.3 ms stress |
| R3 | **Classic coaster riders are stamped with `putImageData` on the screen canvas every frame** | `src/77-classic-track.ui.js:1002` (`carA`) -> `:944` `row` -> `:904` `rider` -> `src/75-classic-peeps.ui.js:745` `blit` -> `src/74-classic-core.ui.js:387` `stampBuf` | 54 `putImageData` a frame, 9.4-10 ms self; `carA` 12.1 ms inclusive (busy classic z1) |
| R4 | **Classic animated rides replay their recorded vector ops each frame** | `src/77-classic-rides.ui.js:2814` (`anim`) -> `:2792` `animOnce` -> `:2733` `replay`, `:2725` `flush` | 1,230 `fill` + 375 `stroke` a frame; 9.8 ms inclusive |
| R5 | Flat animated rides draw their moving parts as vectors each frame | `src/42-flatrides.ui.js` anims at `:56`, `:119`, `:187`, `:390`, `:453`, `:513`, called from `drawRide` `src/40-rides.ui.js:363` | `drawRide` 8.9 ms inclusive busy z1 (2.3 of it the maze), 12.7 ms stress; e.g. `:132` 280 cylinder faces a frame |
| R6 | Coaster cars drawn as vector boxes each frame | `src/46-track.ui.js:1355` `drawCar` -> `:1365` `carBody` -> `cbox` / `cquad` `:1202-1220`; classic `src/77-classic-track.ui.js:1021`, `fillOl` `:824` | flat 2.0 ms busy, 2.5 ms stress; classic 680 `fill` + `stroke` a frame |
| R7 | Track supports drawn as vectors each frame | caller `src/46-track.ui.js:951`; flat `:703`, classic `src/77-classic-track.ui.js:751` (`trestle` `:679`, `segW` `:666`, `column` `:649`, `beam` `:657`) | classic 1.6 ms, about 600 strokes a frame; flat 0.3-0.7 ms |
| R8 | **"(program)": the browser's main-thread work outside JavaScript** | not in the game's code | 9.6 ms busy flat z1, 14.3 ms at zoom 0.25, 4.3 ms classic z1. It grows with the canvas calls of a frame; most likely the 2D canvas recording and flush, but that is not verified: a Chrome trace would tell |
| R9 | The painter loop's own cost | `src/71-render.ui.js:1707` `P.draw` (self 2.4-4.1), `:1571` `runOp` (1.2-2.0), `:1429` `_add` (1.3 busy, 3.0-4.7 stress), `:1524` `collect` (0.8-1.2) | 3,225 tiles a frame at zoom 1, 9,216 at 0.25; 7,300 ops busy, 10,900 stress |
| R10 | Classic people cost twice the flat ones | `src/75-classic-peeps.ui.js:832` `add`, `:630` `composite`, `:671` `epxMasked`; sprite builds in steady state (`makeQueued` `src/70-gfx.ui.js:338`, 2.4 ms) | provider 5.5 ms classic vs 2.8 ms flat (busy z1); 8,019 sprites cached vs 4,878 |
| R11 | Scenery and paths: one blit per piece | `src/36-scenery.ui.js:1846` `drawScenery` (1.9-3.8 ms), `src/32-paths.ui.js:462` `drawPath` (1.4-1.7 ms) | 818 + 619 blits a frame busy z1 |

### Sim (sim alone, `G.sim.step`, throttled: busy 1.15 ms per tick, stress 2.06)

| # | Hotspot | Where | Stress, ms per tick (inclusive) |
| --- | --- | --- | --- |
| S1 | Guest tick loop, 81 % of a tick | `src/50-guests.js:1808` | 1.67 (self 0.41) |
| S2 | Guest decisions: what next, which ride | `decide` `src/50-guests.js:1271` (0.89) -> `plan` `:1077` (0.45) -> `pickRide` `:636` (0.35; `rate` `:432` 0.13, `hearOf` `:562` 0.14, `suits` `:538`), `seek` `:938` (0.075); `geo` `src/40-rides.js:904` (0.11) | 0.89 |
| S3 | Guest movement | `step` `src/50-guests.js:1416` (0.71) -> `slow` `:1432` (0.14), `onTile` `:1170` (0.087), `toward` `src/34-walk.js:144` (0.08), `stroll` `:150`, `next` `src/33-nav.js:279` | 0.71 |
| S4 | Periodic work in one tick (spikes) | `census` `src/50-guests.js:1566` (0.067 averaged, every 32 ticks), `survey` `:1621`, `packSurvey` `:1653`; `refresh` `src/36-scenery.js:387` (0.042), `feelAt` `:595` (0.048) | 0.16 |
| S5 | Rides, staff, trains | `src/40-rides.js:1547` (0.116), `src/55-staff.js:749` (0.064), `src/47-trains.js:1528` (0.032) | 0.21 |

In the frame loop a tick costs 1.6 to 2 times its cost alone (4.1); at 1x
that is 3 to 15 ms of a frame, far below the render, so the sim is not
what misses the 1x targets. It is what limits 2x in classic art and every
speed above 2x: 8x is 240 ticks a second, about 500 ms of sim a second for
the stress park on this machine even alone.

### Main loop and UI

| # | Hotspot | Where | Evidence |
| --- | --- | --- | --- |
| L1 | At 1x a frame over 100 ms loses game time | `src/99-boot.ui.js:49` (100 ms clamp), `src/12-clock.js:106` (`speed * 4` cap) | stress classic z1: 0.62 of real time |
| L2 | No render skipping or sim priority at high speed | `src/99-boot.ui.js:51-57`: the sim gets 12 ms, the render always draws in full | stress 8x: 0.07-0.28 of the speed asked for |
| L3 | Manual save compresses synchronously | `src/25-save.js:144` `toSlot` -> `S.pack()` | 329-573 ms throttled: the one hitch over target |
| L4 | Load replaces the game synchronously | `src/25-save.js:159` `fromSlot` | 115-184 ms action, up to 267 ms frame |
| L5 | Big windows build in one go | ride list, staff, guest list builds | 18-54 ms action; within target |
| L6 | Autosave written seconds after the month ends | `G.save.pump(3)` (`src/99-boot.ui.js:52`) | 7.1 s busy, 12.3 s stress until the slot is written (a tab closed in that time still saves: `pagehide` flushes) |

## 6. Work split

**SIM** (`src/` files without `.ui`; every change held to 0 deterministic
deltas of `tools/baseline.mjs --diff`):

1. Guest decisions (S2): `decide` / `plan` / `pickRide` / `rate` /
   `hearOf` / `seek` in `50-guests.js`, `geo` in `40-rides.js`: the largest
   share of a tick; per-ride facts each guest recomputes.
2. Guest movement (S3): `step` / `slow` / `onTile` in `50-guests.js`,
   `34-walk.js`, `33-nav.js`.
3. The guest loop's own cost and the periodic spikes (S1, S4): `tick`,
   `census`, `survey` in `50-guests.js`; `refresh` / `feelAt` in
   `36-scenery.js`.
4. Rides, staff, trains (S5): `40-rides.js`, `55-staff.js`, `47-trains.js`.
5. Save compression speed (L3, L6): `G.lz` (`02-lz.js`) and the size of the
   state JSON (`25-save.js`, per-guest state).
6. Why a tick costs 1.6 to 2 times more inside the frame loop than alone
   (4.1): not traced.

**RENDER / UI** (`.ui.js` files, canvas drawing, caches, DOM windows, the
main loop; the picture at default settings must stay pixel-identical):

1. People as fewer blits (R1, R10): `34-peeps.ui.js` `add`,
   `75-classic-peeps.ui.js` `add`; the largest render item in every flat
   case.
2. Hedge maze walls cached instead of vector-painted each frame (R2):
   `42-flatrides.ui.js:292-321`.
3. Classic riders through the stamp core (R3): `stampBuf`
   (`74-classic-core.ui.js:387`) puts the same pictures with
   `putImageData` every frame; caching there leaves the classic drawing
   routines alone.
4. Static vector parts drawn every frame into cached sprites (R5-R7): flat
   ride animations (`42-flatrides.ui.js`), coaster cars (`46-track.ui.js:1355-1385`),
   track supports (`46-track.ui.js:951` and the skins' `supports`).
5. Classic ride op replay (R4, `77-classic-rides.ui.js:2725-2815`): a
   classic drawing file; coordinate with the classic art workflow.
6. The painter loop (R9): `71-render.ui.js` `P.draw`, `runOp`, `_add`,
   `collect`.
7. The browser's native frame work (R8): trace it before changing anything.
8. Main loop scheduling (L1, L2): `99-boot.ui.js:46-57`, `12-clock.js:103-121`:
   keep 1x real time through slow frames, give the sim priority at high
   speed by drawing fewer frames, and an automatic lower-cost picture only
   while frames are slow (opt-in or automatic, documented, tested).
9. Manual save and load off the frame (L3, L4): compress in slices as the
   autosave does, with the UI showing that a save is under way.
10. Big windows (L5): within target today.

## 7. RENDER / UI / main loop (branch `s6/perf-n50`)

The render side of the work split (section 6), on top of the harness of
`36958a3`. Every change keeps the sim as it is (`node tools/baseline.mjs
--diff release`: 0 deterministic deltas) and the default picture as it was
(7.2).

### 7.1 Changes

| Commit | Item | What | Picture |
| --- | --- | --- | --- |
| `b542930`, `e13cf74` | R1, R10 | **Entity groups**: a person who holds still (queueing, standing, sitting) is one composite sprite instead of three to four (`G.sprites.compose`, `view.beginGroup` / `endGroup`, `G.render.groupedAdd`). Walkers stay part by part: their composites were made ten times as often as they were used, and composites of legs and torso alone cost the GPU more than they saved (60 -> 40 fps unthrottled) | flat: <= 2 of 255 where two parts' antialiased edges overlap; classic: identical |
| `5dc31b2` | R2, R5 | **Strip culling**: a ride's moving parts are drawn once per column strip, clipped; the pen now leaves out shapes wholly outside the strip (the maze's 450 hedges were painted in every strip) | identical |
| `d90e0be` | R3 | **Classic stamp cache**: a picture stamped a second time keeps a canvas of its own (coaster riders: 33 to 54 `putImageData` a frame -> 0) | identical |
| `70427ad` | L1, L2 | **Frame loop** (`G.frameLoop`): a gap counts up to 250 ms, the sim gets 40 ms after a frame that dropped ticks, and at 4x / 8x frames without a picture run the sim while it is behind (one picture every 150 ms at least) | identical (only when frames are slow) |
| `56bd808` | L3, L4 | **Background save / two-step load**: `G.save.toSlotSoon` (menu, Ctrl+S) compresses over the next frames with a "Saving" note; `G.ui.loadSoon` uncompresses, then installs a frame later | - |
| `d7d4aa9` | R1 (rest) | **Automatic low detail** (`G.render.lowDetail`, option "Crowd detail"): while frames are slow (interval > 40 ms and renderer > 15 ms for 2 s) people are one small figure each in both art skins; off again after 10 s of frames under 24 ms; never on a machine that holds 30 fps | a documented trade-off, automatic only on slow frames, "Full" turns it off |
| `cfb568f`, `6c49edd` | - | tools: `pixel-compare.mjs`, `perf-ab.mjs`; the harness got a pre-roll and reports low detail and skipped frames; `tools/ui-perf.mjs` checks all of the above in a browser | |

Not done: R4 (classic op replay, in a classic drawing file: left to the
classic-art workflow), R6 / R7 (coaster cars and supports as sprites: their
angles are continuous, so a sprite cache cannot keep the picture), R8 and
R9 beyond the counts above (7.5), window builds (L5).

### 7.2 Pixel comparison

`node tools/pixel-compare.mjs`: main's release page against a build of the
branch, the busy park paused, the renderer's clock frozen, every art skin x
zoom (1, 0.25, 0.5, 2) x rotation (0, 1) x sim tick (0, 37), 1920 x 1080,
software raster, both pages patched so that a sprite's pixels do not depend
on its place in the atlas (without that patch main differs from itself in
about 1,400 edge pixels, GPU raster about 5,000).

| Shot (art-zoom-rotation-tick) | Result |
| --- | --- |
| flat-z1-r0-t0 | DIFF 253 px (max 2) |
| flat-z1-r1-t0 | DIFF 267 px (max 1) |
| flat-z0.25-r0-t0 | identical |
| flat-z0.25-r1-t0 | identical |
| flat-z0.5-r0-t0 | DIFF 12 px (max 1) |
| flat-z0.5-r1-t0 | DIFF 9 px (max 1) |
| flat-z2-r0-t0 | DIFF 99 px (max 1) |
| flat-z2-r1-t0 | DIFF 125 px (max 1) |
| classic-z1-r0-t0 | identical |
| classic-z1-r1-t0 | DIFF 124 px (max 32) |
| classic-z0.25-r0-t0 | identical |
| classic-z0.25-r1-t0 | identical |
| classic-z0.5-r0-t0 | DIFF 4 px (max 1) |
| classic-z0.5-r1-t0 | DIFF 76 px (max 25) |
| classic-z2-r0-t0 | identical |
| classic-z2-r1-t0 | identical |
| flat-z1-r0-t37 | DIFF 211 px (max 1) |
| flat-z1-r1-t37 | DIFF 217 px (max 1) |
| flat-z0.25-r0-t37 | identical |
| flat-z0.25-r1-t37 | identical |
| flat-z0.5-r0-t37 | DIFF 6 px (max 1) |
| flat-z0.5-r1-t37 | DIFF 5 px (max 1) |
| flat-z2-r0-t37 | DIFF 107 px (max 1) |
| flat-z2-r1-t37 | DIFF 111 px (max 1) |
| classic-z1-r0-t37 | identical |
| classic-z1-r1-t37 | DIFF 596 px (max 54) |
| classic-z0.25-r0-t37 | identical |
| classic-z0.25-r1-t37 | identical |
| classic-z0.5-r0-t37 | DIFF 2 px (max 1) |
| classic-z0.5-r1-t37 | DIFF 6 px (max 1) |
| classic-z2-r0-t37 | identical |
| classic-z2-r1-t37 | identical |

14 of 32 shots identical; every flat difference is at most 2 of 255 (antialiased edges of two parts of a still person, blended in another order of 8-bit rounding).

The classic differences at rotation 1 (the teacups' rims, a few hundred
pixels) are not this branch's: main against itself with another frame
history before the shot differs in the same pixels (186 px, max 50; 523 px,
max 11 at zoom 0.5). The low detail mode is off in all of these (it is
only on while frames are slow); `tools/ui-perf.mjs` checks that it stays
off on the dev machine.

### 7.3 Steady frames, before and after

Paired runs on one machine, `node tools/perf-lowend.mjs --shells modern
--only steady`, main's page (v1.0.0) and the branch in turns, twice each;
per row the run with the lower median (the dev machine ran other
workflows' test suites all along, load average 15 to 21, so a single run
can be a vsync step or two off: section 4.4). The shell skin does not
change the canvas work (4.4), so only the modern shell was measured.

| Scene | Art | Zoom | Rot | Speed | v1.0.0 median / p95 / max | sim/real | after median / p95 / max | sim/real | low detail | Target |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| busy | flat | 1 | 0 | 1x | 49.9 / 50.1 / 66.7 | 0.99 | 33.3 / 33.4 / 50 | 1 | on | missed -> **met** |
| busy | flat | 1 | 0 | 2x | 50 / 50.1 / 66.7 | 1 | 33.3 / 50 / 50.1 | 1 | on | missed -> **met** |
| busy | flat | 1 | 1 | 1x | 50 / 50.1 / 66.7 | 1 | 33.4 / 50 / 50.1 | 1 | on | missed -> **met** |
| busy | flat | 1 | 1 | 2x | 50 / 66.7 / 66.8 | 1 | 33.4 / 50.1 / 50.1 | 1 | on | missed -> **met** |
| busy | flat | 0.25 | 0 | 1x | 49.9 / 50.1 / 83.4 | 1 | 50 / 66.6 / 83.4 | 0.99 | on | missed -> **missed** |
| busy | flat | 0.25 | 0 | 2x | 50 / 66.6 / 83.3 | 1 | 50 / 66.6 / 83.4 | 1 | on | missed -> **missed** |
| busy | flat | 0.25 | 1 | 1x | 49.9 / 50.1 / 66.8 | 0.99 | 49.9 / 50.1 / 50.1 | 1 | on | missed -> **missed** |
| busy | flat | 0.25 | 1 | 2x | 166.7 / 183.4 / 183.4 | 0.59 | 166.7 / 183.4 / 183.4 | 0.85 | on | missed -> **missed** |
| busy | classic | 1 | 0 | 1x | 66.6 / 66.7 / 66.8 | 1 | 50 / 50.1 / 66.7 | 1 | on | missed -> **missed** |
| busy | classic | 1 | 0 | 2x | 66.7 / 83.3 / 83.4 | 1 | 50 / 66.7 / 66.8 | 1 | on | missed -> **missed** |
| busy | classic | 1 | 1 | 1x | 66.7 / 83.4 / 83.4 | 1 | 50 / 66.7 / 66.8 | 1 | on | missed -> **missed** |
| busy | classic | 1 | 1 | 2x | 66.7 / 83.4 / 83.4 | 0.99 | 50 / 66.7 / 66.7 | 1 | on | missed -> **missed** |
| busy | classic | 0.25 | 0 | 1x | 50 / 66.7 / 66.8 | 1 | 50 / 66.7 / 66.8 | 1 | on | missed -> **missed** |
| busy | classic | 0.25 | 0 | 2x | 50.1 / 66.7 / 66.8 | 0.98 | 50 / 66.7 / 66.8 | 1 | on | missed -> **missed** |
| busy | classic | 0.25 | 1 | 1x | 50 / 66.7 / 66.7 | 0.99 | 50 / 66.7 / 66.8 | 1 | on | missed -> **missed** |
| busy | classic | 0.25 | 1 | 2x | 50.1 / 66.7 / 83.4 | 0.99 | 50.1 / 66.7 / 66.7 | 0.99 | on | missed -> **missed** |
| stress | flat | 1 | 0 | 1x | 66.7 / 66.7 / 66.8 | 1 | 33.4 / 50 / 50.1 | 1 | on | missed -> **met** |
| stress | flat | 1 | 0 | 8x | 83.3 / 83.4 / 83.4 | 0.26 | 50 / 66.7 / 100 | 0.82 | on | met -> **met** |
| stress | flat | 1 | 1 | 1x | 66.7 / 83.4 / 100 | 1 | 50 / 66.6 / 66.8 | 1 | on | missed -> **met** |
| stress | flat | 1 | 1 | 8x | 83.3 / 100 / 116.7 | 0.21 | 50.1 / 116.7 / 116.8 | 0.56 | on | met -> **met** |
| stress | flat | 0.25 | 0 | 1x | 50.1 / 83.3 / 83.4 | 0.99 | 50 / 66.7 / 66.8 | 0.99 | on | met -> **met** |
| stress | flat | 0.25 | 0 | 8x | 66.7 / 83.4 / 100 | 0.26 | 49.9 / 66.7 / 66.8 | 0.8 | on | met -> **met** |
| stress | flat | 0.25 | 1 | 1x | 66.7 / 183.3 / 183.4 | 0.75 | 50 / 66.7 / 66.7 | 0.99 | on | missed -> **met** |
| stress | flat | 0.25 | 1 | 8x | 83.3 / 83.4 / 100 | 0.15 | 49.9 / 66.7 / 83.4 | 0.78 | on | met -> **met** |
| stress | classic | 1 | 0 | 1x | 83.3 / 83.4 / 100.1 | 1 | 66.6 / 66.7 / 66.8 | 0.99 | on | missed -> **missed** |
| stress | classic | 1 | 0 | 8x | 83.3 / 83.4 / 100 | 0.21 | 50 / 83.4 / 83.4 | 0.77 | on | met -> **met** |
| stress | classic | 1 | 1 | 1x | 99.9 / 100.1 / 116.6 | 1 | 66.7 / 83.4 / 83.4 | 1 | on | missed -> **missed** |
| stress | classic | 1 | 1 | 8x | 83.4 / 100 / 100.1 | 0.2 | 50 / 83.3 / 83.5 | 0.81 | on | met -> **met** |
| stress | classic | 0.25 | 0 | 1x | 66.7 / 83.3 / 83.4 | 0.99 | 66.7 / 83.3 / 83.4 | 0.99 | on | missed -> **missed** |
| stress | classic | 0.25 | 0 | 8x | 66.7 / 83.4 / 83.4 | 0.23 | 50 / 83.3 / 83.4 | 0.8 | on | met -> **met** |
| stress | classic | 0.25 | 1 | 1x | 66.7 / 83.4 / 83.4 | 0.99 | 66.7 / 83.4 / 83.4 | 1 | on | missed -> **missed** |
| stress | classic | 0.25 | 1 | 8x | 66.7 / 83.4 / 100 | 0.23 | 50 / 83.3 / 83.4 | 0.75 | on | met -> **met** |

rows 32: met before 9, after 16

Medians come in vsync steps (16.7 ms), so "33.3" is 30 fps and "50" is 20
fps. Low detail was on at the end of every window of the branch (it engages
within the 2.5 s pre-roll on this emulated machine; at zoom 0.25 people are
already one tiny sprite, so it changes nothing there). The row busy / flat /
0.25 / rot 1 / 2x is an outlier in both builds alike (166.7 ms); not traced.

Summary against the targets:

* What meets the flat-art targets is mostly the automatic low detail (on in
  every window here); with the full crowd the busy flat frame stays at 50 ms
  on this emulation, the exact optimisations (culling, still-person
  composites, the stamp cache) cutting its JavaScript by about a quarter
  (`tools/perf-ab.mjs`, unthrottled, paused park: 6.9 -> 5.0 ms).
* **Busy, 1x, median <= 33, p95 <= 50: met in flat art at zoom 1 (4 of 4
  rows, 50 -> 33 ms); missed at zoom 0.25 (50 ms) and in classic art (50 ms,
  down from 67 to 100 at zoom 1).** 4 of 16 rows met, 0 before.
* **Busy, sim real time at 1x and 2x: met everywhere** (0.99 to 1.00; before,
  classic art at 2x ran at 0.79 to 0.96), except the outlier row.
* **Stress, 1x, median <= 50: met in flat art (8 of 8 with the 8x rows)**;
  classic art 66.7 ms (from 83 to 100).
* **Stress, 8x: sim first, no frame over 117 ms**: 0.56 to 0.82 of 8x
  (before 0.12 to 0.18), every row met.
* Over all 32 rows: 16 met, 8 before (the 8 were the 8x rows).

### 7.4 Hitches and boot

| Action | v1.0.0: action / worst frame | after: action / worst frame | Target 250 ms |
| --- | --- | --- | --- |
| busy art flat->classic | 2.6 / 200 | 2.6 / 199.9 | met -> **met** |
| busy art classic->flat | 1 / 50.1 | 0.2 / 50 | met -> **met** |
| busy shell modern->classic | 19.7 / 66.6 | 20.5 / 50 | met -> **met** |
| busy shell classic->modern | 14.2 / 66.6 | 12.6 / 50.1 | met -> **met** |
| busy rotate | 0.8 / 66.7 | 1.5 / 50.1 | met -> **met** |
| busy rotate back | 0.1 / 66.7 | 0.9 / 50.1 | met -> **met** |
| busy zoom 1->0.25 | 0.2 / 66.7 | 0.7 / 66.7 | met -> **met** |
| busy zoom 0.25->1 | 0 / 66.7 | 0.1 / 50.1 | met -> **met** |
| busy open window guests | 21.7 / 83.3 | 19.5 / 50.1 | met -> **met** |
| busy open window rides.list | 35.9 / 99.9 | 33.7 / 83.3 | met -> **met** |
| busy open window finance | 8.2 / 66.7 | 7.5 / 50.1 | met -> **met** |
| busy open window staff | 44.8 / 100.1 | 41.1 / 83.2 | met -> **met** |
| busy open window park | 8.7 / 116.6 | 7.7 / 66.7 | met -> **met** |
| busy open window guests (classic) | 9.1 / 66.7 | 8 / 66.7 | met -> **met** |
| busy open window rides.list (classic) | 29 / 100 | 26.6 / 83.4 | met -> **met** |
| busy save to a slot | 326.1 / 366.7 | 41.7 / 83.2 | missed -> **met** |
| busy load the slot | 114.3 / 166.7 | 79.4 / 133.3 | met -> **met** |
| busy month rollover + autosave (1x) | 0.1 / 100 | 0.1 / 83.4 | met -> **met** |
| stress art flat->classic | 3.2 / 216.7 | 3.1 / 233.4 | met -> **met** |
| stress art classic->flat | 0.9 / 83.4 | 1.1 / 50.1 | met -> **met** |
| stress shell modern->classic | 19.1 / 83.4 | 19.2 / 66.7 | met -> **met** |
| stress shell classic->modern | 11.3 / 83.3 | 13.7 / 66.7 | met -> **met** |
| stress rotate | 1.5 / 83.4 | 1 / 66.7 | met -> **met** |
| stress rotate back | 0.6 / 83.4 | 1.1 / 66.7 | met -> **met** |
| stress zoom 1->0.25 | 0.2 / 83.4 | 0.1 / 66.8 | met -> **met** |
| stress zoom 0.25->1 | 1 / 83.4 | 0 / 83.3 | met -> **met** |
| stress open window guests | 20.4 / 116.6 | 20.7 / 83.2 | met -> **met** |
| stress open window rides.list | 35.3 / 116.7 | 35.1 / 100 | met -> **met** |
| stress open window finance | 7 / 116.6 | 8.3 / 66.6 | met -> **met** |
| stress open window staff | 44.3 / 150 | 40.1 / 116.7 | met -> **met** |
| stress open window park | 7.8 / 116.7 | 8 / 100 | met -> **met** |
| stress open window guests (classic) | 8.8 / 83.4 | 7.7 / 83.3 | met -> **met** |
| stress open window rides.list (classic) | 31.6 / 116.7 | 28.5 / 116.6 | met -> **met** |
| stress save to a slot | 657.6 / 733.2 | 75 / 133.4 | missed -> **met** |
| stress load the slot | 202.9 / 366.7 | 133.2 / 183.3 | missed -> **met** |
| stress month rollover + autosave (1x) | 0.1 / 133.3 | 0.1 / 116.7 | met -> **met** |

Boot to the painted title screen: 742.2 ms before, 746.3 ms after (target 4,000). The save is now measured as the menu saves (G.save.toSlotSoon), the load as the menu loads (G.ui.loadSoon); every hitch is met (3 missed before).

### 7.5 What is left

* **Classic art misses the busy 1x target at every zoom (50 ms, 20 fps) and
  the stress 1x target (66.7 ms).** Its remaining cost is R4 (each animated
  ride replays its recorded vector ops every frame, 1,600 fill and stroke
  calls): that code is in `77-classic-rides.ui.js`, the classic-art
  workflow's file, and was left alone; caching its strips as sprites there is
  the next lever. R6 / R7 in classic (`fillOl` cars, `trestle` supports,
  about 1,300 vector calls a frame) are the one after.
* **Zoom 0.25 misses the busy target in both arts (50 ms).** There a frame is
  about 4,900 blits of small things (scenery, paths, fences, track, 1,400
  tiny people) and 9,216 tiles; people are already one sprite each, so low
  detail does nothing. The browser's own canvas work is large: a trace shows
  `RasterImplementation::RasterCHROMIUM` at about 13 ms a throttled frame at
  either zoom, almost all of it from `drawImage` (0.7 ms with no blits) but
  not in proportion to their number (as many at zoom 1 with 5,600 blits as
  at 0.25 with 4,900, and the same with the 144 terrain cells left out), so
  it is likely the bytes of the distinct canvases a frame draws from, as
  `70-gfx.ui.js` notes for the atlas pages. Not traced further; the
  candidates are fewer atlas pages in use a frame (tighter compaction, a
  smaller page) and caching the ground floors (paths, 619 blits) into the
  terrain cells.
* Walkers in full detail are still three to four blits each; low detail
  covers it on slow machines. Composites of walkers were tried twice and
  dropped (7.1).
* The GPU is not emulated (section 2): the GPU process of a real N50 is far
  slower, and nothing here measured it. Composites of walkers showed that a
  change can cut main-thread work and still lose frames to the GPU.
* Not done: L5 (window builds, 20 to 45 ms of action, within target), the
  sim items of section 6 (the SIM workflow).

## 8. SIM work (branch `s6/perf-sim`)

Every change below keeps the sim's outcome: `node tools/baseline.mjs
--diff release` gives 0 deterministic deltas after each one (run on a
snapshot of the tree, `designs,classic,manage`), and the state hash of
the perf park (`G.debug.hash()` after 1,500 to 6,000 ticks at 1,500 and
3,000 guests) is the same as v1.0.0's.

### 8.1 Changes

| Commit | Change | Why it was slow |
| --- | --- | --- |
| `e0b83f9` | One hidden class for every guest (`src/50-guests.js`, "guest objects") | Late fields (`sg`, `ate`, `vd`, `hl`, `name`, ...) were added when first needed and deleted again: a busy park held 27 hidden classes of guest, some in dictionary mode, so every property load of the guest code was megamorphic. Every guest now has every field from the start (undefined while unset); `put` / `drop` set and clear the late ones and record their order, and `Guest.prototype.toJSON` writes them in that order, so saves and the state hash stay byte for byte the same. Loaded guests are adopted into the class. `test/guests-shape.test.mjs` guards it. |
| `52840ca` | Scenery score table remade only from the first row that changed, and not at all when no tile figure changed (`src/36-scenery.js` `refresh`) | The summed-area table was reallocated and remade over the whole map after any map change: litter, about every other tick. Same sums in the same order, so the same figures to the bit. |
| `ba0f079` | `M.changed(..., look)`: path repaints (litter, bins, smashed or mended items) keep the rides' queue geometry cache (`src/10-map.js`, `32-paths.js`, `40-rides.js`) | Every repaint invalidated the cached queue and exit geometry of every ride; the queues are still re-checked on the next tick as before. |
| `9ddf441` | LZW packer dictionary in a typed-array hash table (`src/02-lz.js`) | A `Map` of (prefix, char) keys. Output identical (`test/lz.test.mjs` against the Map version). |
| `e7bfc3d` | `adopt` compares field order key by key; `drop` always clears | Keeps a load as cheap as before the guest class. |

### 8.2 Before / after

Sim alone (`--only simtick`, Chromium, throttle 5, the same machine
minutes apart, three interleaved rounds each; the dev machine was loaded,
load average 7 to 17, so absolute figures are above section 4.1's):

| ms per tick | v1.0.0 | s6/perf-sim | change |
| --- | --- | --- | --- |
| busy (1,500 guests) | 1.44 / 1.60 / 1.69 | 0.91 / 0.99 / 0.91 | -41 % |
| stress (3,000 guests) | 2.83 / 2.90 / 3.04 | 1.85 / 1.78 / 1.74 | -39 % |

Node, sim files in the main context (no `vm` sandbox), perf park,
unthrottled best of 10 windows: stress 0.49 -> 0.22 ms per tick.
(Under `test/harness.mjs`'s `vm` context every global lookup is slow, so
`node:vm` figures overstate some costs, for example the LZW's.)

Steady frames, flat art, modern shell, zoom 1, rotation 0, throttle 5
(main-thread ms per frame in the sim phase; frame intervals are the
render's, the other workflow's):

| Case | Sim ms per frame v1.0.0 -> now | sim / real v1.0.0 -> now |
| --- | --- | --- |
| busy 1x | 4.32 -> 2.80 | 1 -> 1 |
| busy 2x | 9.87 -> 5.83 | 0.98 -> 1 |
| stress 1x | 12.9 -> 9.98 | 0.97 -> 0.95 (100-117 ms frames: the 4-tick cap) |
| stress 8x | 14.15 -> 13.36 (the 12 ms budget) | 0.15 -> 0.18 |

Saves (stress park, 3.5 MB of JSON): pack 129 -> 46 ms in node; the
manual save hitch throttled 654-998 -> 327-431 ms action (busy park:
477 -> 179 ms, now within 250). Load: unchanged in node (43 ms); in
the throttled browser 185-241 -> 225-291 ms action, within the noise of
two runs or a few tens of ms for adopting the guests.

### 8.3 A tick inside the frame loop (item 6 of section 6)

Measured in one page at the same moment (throttle 5, 3,000 guests): the
sim's own time per tick in 4 s of the real rAF loop at 1x against 150
ticks back to back right after: 1.1 to 1.2 times (v1.0.0: 1.06 to 1.32).
Synchronous bursts of 3 ticks, with or without `G.render.frame()` between
them, cost the same per tick as blocks of 150. So most of the 1.6 to 2
times of section 4.1 came from comparing windows taken minutes apart on a
loaded machine; what is left (10 to 30 %) is the render's effect on the
caches and the garbage collector, not anything the sim does differently.

### 8.4 What is left

* The sim targets are met: busy keeps real time at 1x and 2x, stress at
  1x as long as frames stay under 133 ms (beyond that the 4-tick cap and
  the 12 ms budget of the main loop decide, section 6 item 8).
* Stress at 8x needs 240 ticks a second: about 430 ms of sim per second
  throttled (was 700). It can run only if the main loop gives the sim
  priority and skips frames (render side).
* No single sim hotspot is left: the guest loop itself (memory traffic of
  3,000 guest objects) is about a quarter of a tick, then `decide`,
  `rate`, trains, staff searches, each under 7 %. Tried and dropped:
  every guest field in the constructor (no measurable gain) and the same
  hidden-class treatment for `guest.inv` (2 to 4 %, not worth the code).
* Saves: the stress park's manual save is still over 250 ms throttled
  (stringify plus pack on one frame); slicing it as the autosave does is
  section 6 item 9 (render/UI side).

## 9. SIM and RENDER together (merge of `s6/perf-sim` into `s6/perf-n50`)

Both sides of the work on one tree, measured against v1.0.0 with the full
harness (both art skins, both shell skins, zoom 1 and 0.25, rotation 0
and 1, all parts), throttle 5x, 1920 x 1080, DPR 1, GPU raster. The
v1.0.0 page and the merged page ran in turns, twice each (tree, main,
tree, main; load average 5.7 to 10.9 at the starts); each row takes the
run with the lower median. Raw data: `.tmp/perf-lowend/merge/` (not
committed).

Evidence on the merged tree: `node tools/baseline.mjs --diff release`
gives 0 deterministic deltas; `node test/run.mjs -j 8` passes but for
the perf-budget trains timing under load (0.039 against 0.03 ms), which
passes when run alone; `tools/pixel-compare.mjs` against v1.0.0 gives
exactly the per-shot figures of section 7.2 (the sim merge changes no
pixel); the release build is 2,748,137 bytes.

### 9.1 Steady frames

(Superseded by section 10. These rows take, per row, the better of two
single-window runs of the first harness at load 5.7 to 10.9, judged on the
frame interval, which sits on the 33 / 50 ms vsync steps: the count of 51
was the better run, the other gave 47, and a review measured several rows
a vsync step apart at other loads.)

Values: median / p95 frame interval in ms, then sim/real. "Low detail"
is the automatic crowd mode at the end of the merged window. Pass is the
harness's verdict against section 1 (busy 1x: median <= 33 and p95 <= 50
and sim/real >= 0.97, with one vsync step of slack; busy 2x: sim/real;
stress 1x: median <= 50 and sim/real; stress 8x: no frame over 250 ms).

| Scene | Art | Shell | Zoom | Rot | Speed | main med/p95, sim/real | merged med/p95, sim/real, max | low detail | merged pass |
|---|---|---|---|---|---|---|---|---|---|
| busy | flat | modern | 1 | 0 | 1 | 50/50.1, 1 | 33.4/50, 1, 50.1 | off | met |
| busy | flat | modern | 1 | 0 | 2 | 50/50.1, 1 | 33.3/33.4, 1, 50 | on | met |
| busy | flat | modern | 1 | 1 | 1 | 50/50.1, 1 | 33.3/50, 1, 50.1 | on | met |
| busy | flat | modern | 1 | 1 | 2 | 50/83.2, 1 | 33.3/50, 1, 66.7 | on | met |
| busy | flat | modern | 0.25 | 0 | 1 | 49.9/50.1, 1 | 33.4/50.1, 1, 66.6 | on | met |
| busy | flat | modern | 0.25 | 0 | 2 | 50/166.6, 0.86 | 33.5/166.6, 0.98, 166.7 | on | met |
| busy | flat | modern | 0.25 | 1 | 1 | 166.6/166.7, 0.62 | 33.4/66.7, 1.02, 166.8 | on | **missed** |
| busy | flat | modern | 0.25 | 1 | 2 | 50/50.1, 0.99 | 33.4/50.1, 1, 50.1 | on | met |
| busy | flat | classic | 1 | 0 | 1 | 50/50.1, 1 | 33.3/33.4, 1, 50.1 | on | met |
| busy | flat | classic | 1 | 0 | 2 | 50/66.7, 1 | 33.3/33.4, 1, 50 | on | met |
| busy | flat | classic | 1 | 1 | 1 | 50/50.1, 1 | 33.3/33.4, 1, 50.1 | on | met |
| busy | flat | classic | 1 | 1 | 2 | 50/66.8, 1 | 33.3/50, 1, 66.6 | on | met |
| busy | flat | classic | 0.25 | 0 | 1 | 49.9/50.1, 1 | 33.3/50.1, 0.99, 50.1 | on | met |
| busy | flat | classic | 0.25 | 0 | 2 | 50/50.1, 1 | 49.9/50.1, 0.99, 50.1 | on | met |
| busy | flat | classic | 0.25 | 1 | 1 | 49.9/50.1, 1 | 33.4/50, 1, 50.1 | on | met |
| busy | flat | classic | 0.25 | 1 | 2 | 50/50.1, 1 | 33.4/50.1, 0.99, 50.1 | on | met |
| busy | classic | modern | 1 | 0 | 1 | 50.1/66.7, 0.99 | 49.9/50.1, 1, 50.1 | on | **missed** |
| busy | classic | modern | 1 | 0 | 2 | 66.6/66.7, 0.99 | 50/50.1, 1, 66.7 | on | met |
| busy | classic | modern | 1 | 1 | 1 | 66.7/83.4, 1 | 50/50.1, 0.99, 66.7 | on | **missed** |
| busy | classic | modern | 1 | 1 | 2 | 66.7/83.4, 1 | 50/50.1, 1, 66.7 | on | met |
| busy | classic | modern | 0.25 | 0 | 1 | 50/66.7, 1 | 50/66.7, 1, 66.8 | on | **missed** |
| busy | classic | modern | 0.25 | 0 | 2 | 50.1/66.8, 0.99 | 50/66.7, 1, 83.3 | on | met |
| busy | classic | modern | 0.25 | 1 | 1 | 50/66.7, 1 | 50/66.7, 0.99, 66.8 | on | **missed** |
| busy | classic | modern | 0.25 | 1 | 2 | 50/66.7, 1 | 50/66.7, 1, 66.7 | on | met |
| busy | classic | classic | 1 | 0 | 1 | 66.7/83.4, 1 | 49.9/50.1, 1, 50.1 | on | **missed** |
| busy | classic | classic | 1 | 0 | 2 | 66.7/83.4, 1 | 50/50.1, 1, 66.7 | on | met |
| busy | classic | classic | 1 | 1 | 1 | 66.7/83.4, 1.01 | 50/50.1, 1, 66.7 | on | **missed** |
| busy | classic | classic | 1 | 1 | 2 | 66.7/83.4, 1 | 50/66.6, 1, 66.8 | on | met |
| busy | classic | classic | 0.25 | 0 | 1 | 50/66.7, 1 | 50/66.7, 1, 66.8 | on | **missed** |
| busy | classic | classic | 0.25 | 0 | 2 | 50/66.7, 1 | 50/66.7, 1, 66.7 | on | met |
| busy | classic | classic | 0.25 | 1 | 1 | 50/66.6, 1 | 50/66.6, 1, 66.7 | on | **missed** |
| busy | classic | classic | 0.25 | 1 | 2 | 50/66.7, 0.99 | 50/66.7, 1, 66.8 | on | met |
| stress | flat | modern | 1 | 0 | 1 | 66.7/66.8, 1 | 33.3/50, 1, 50.1 | on | met |
| stress | flat | modern | 1 | 0 | 8 | 83.3/83.4, 0.27 | 50/83.3, 0.84, 83.4 | on | met |
| stress | flat | modern | 1 | 1 | 1 | 66.7/83.4, 0.99 | 50/50.1, 1, 66.7 | on | met |
| stress | flat | modern | 1 | 1 | 8 | 83.3/100.1, 0.22 | 50/116.7, 0.83, 133.3 | on | met |
| stress | flat | modern | 0.25 | 0 | 1 | 50/66.7, 1 | 50/50.1, 1, 66.8 | on | met |
| stress | flat | modern | 0.25 | 0 | 8 | 66.7/83.3, 0.21 | 50/66.7, 0.89, 66.8 | on | met |
| stress | flat | modern | 0.25 | 1 | 1 | 183.2/183.4, 0.57 | 50/66.7, 1, 66.7 | on | met |
| stress | flat | modern | 0.25 | 1 | 8 | 66.6/66.7, 0.27 | 50/66.7, 0.91, 66.7 | on | met |
| stress | flat | classic | 1 | 0 | 1 | 83.3/99.9, 1.01 | 50/50.1, 1, 50.1 | on | met |
| stress | flat | classic | 1 | 0 | 8 | 83.4/100, 0.19 | 50/83.3, 0.87, 83.4 | on | met |
| stress | flat | classic | 1 | 1 | 1 | 83.3/100, 1 | 49.9/50.1, 1, 66.6 | on | met |
| stress | flat | classic | 1 | 1 | 8 | 83.3/99.9, 0.23 | 50/66.7, 0.9, 66.8 | on | met |
| stress | flat | classic | 0.25 | 0 | 1 | 50/66.7, 1 | 50/50.1, 0.99, 66.7 | on | met |
| stress | flat | classic | 0.25 | 0 | 8 | 66.6/66.8, 0.26 | 50/66.7, 0.9, 66.8 | on | met |
| stress | flat | classic | 0.25 | 1 | 1 | 66.6/66.7, 1 | 50/50.1, 1, 66.6 | on | met |
| stress | flat | classic | 0.25 | 1 | 8 | 66.6/66.7, 0.27 | 50/66.7, 0.9, 66.8 | on | met |
| stress | classic | modern | 1 | 0 | 1 | 83.3/100, 1 | 50/66.7, 1, 83.3 | on | met |
| stress | classic | modern | 1 | 0 | 8 | 83.3/83.4, 0.22 | 50.1/66.7, 0.87, 83.4 | on | met |
| stress | classic | modern | 1 | 1 | 1 | 100/100.1, 0.99 | 50.1/66.7, 1, 66.7 | on | met |
| stress | classic | modern | 1 | 1 | 8 | 100/100.1, 0.18 | 66.6/83.4, 0.83, 83.4 | on | met |
| stress | classic | modern | 0.25 | 0 | 1 | 66.7/83.4, 0.99 | 66.6/66.8, 0.99, 66.8 | on | **missed** |
| stress | classic | modern | 0.25 | 0 | 8 | 66.8/83.4, 0.19 | 66.6/83.3, 0.84, 83.4 | on | met |
| stress | classic | modern | 0.25 | 1 | 1 | 66.7/83.3, 1 | 66.6/66.8, 1, 66.8 | on | **missed** |
| stress | classic | modern | 0.25 | 1 | 8 | 66.7/83.4, 0.25 | 66.6/83.3, 0.85, 83.4 | on | met |
| stress | classic | classic | 1 | 0 | 1 | 83.4/100.1, 0.99 | 50/66.7, 1, 66.7 | on | met |
| stress | classic | classic | 1 | 0 | 8 | 83.4/100.1, 0.15 | 66.6/66.7, 0.87, 83.3 | on | met |
| stress | classic | classic | 1 | 1 | 1 | 100/116.7, 0.96 | 50/66.7, 0.99, 83.3 | on | met |
| stress | classic | classic | 1 | 1 | 8 | 100/116.7, 0.16 | 66.6/83.2, 0.86, 83.4 | on | met |
| stress | classic | classic | 0.25 | 0 | 1 | 66.7/83.3, 1 | 66.6/66.7, 1, 83.4 | on | **missed** |
| stress | classic | classic | 0.25 | 0 | 8 | 66.7/83.4, 0.21 | 66.6/83.3, 0.85, 83.4 | on | met |
| stress | classic | classic | 0.25 | 1 | 1 | 66.7/83.3, 1 | 66.6/66.7, 1, 66.8 | on | **missed** |
| stress | classic | classic | 0.25 | 1 | 8 | 66.7/83.4, 0.22 | 66.6/66.8, 0.85, 83.3 | on | met |

v1.0.0 met 33 of 64 rows; the merged tree meets 51 (the better of its
two runs; 51 and 47 per run). What misses:

* **Busy, classic art, 1x** (8 rows, both shells, both zooms, both
  rotations): median 50 ms against 33 (v1.0.0: 50 to 67). Sim/real 1.
  Section 7.5's R4 (classic animated rides replaying their vector ops,
  in the classic-texture workflow's file) and R6/R7 are the levers.
* **Stress, classic art, zoom 0.25, 1x** (4 rows): median 67 ms against
  50 (v1.0.0: 67). Zoom 1 stress classic now meets its target.
* **Busy, flat, modern shell, zoom 0.25, rotation 1, 1x**: median 33.4
  (met) but p95 67 to 83, from the 167 ms frames this one view shows in
  both builds (v1.0.0 runs at 167 ms median there); not found yet.

### 9.2 Sim alone, boot and hitches

| | v1.0.0 (2 runs) | merged (2 runs) | Target |
|---|---|---|---|
| sim tick, busy (1,533 guests) | 0.98 / 1.25 ms | 0.68 / 0.61 ms | - |
| sim tick, stress (3,029 guests) | 2.00 / 2.32 ms | 1.12 / 1.04 ms | - |
| boot, title painted | 717 / 877 ms | 755 / 736 ms | 4,000 |
| worst hitch frame, all actions | 550 / 567 ms (2 and 3 over) | 150 / 183 ms (none over) | 250 |
| save to a slot, busy / stress | 350-367 / 550-567 ms | 83 / 117-133 ms | 250 |
| load the slot, busy / stress | 167-183 / 233-267 ms | 117 / 150-183 ms | 250 |
| rotate, stress | 100-133 ms | 67 ms | 250 |
| art skin switch, stress | 100-167 ms | 100-133 ms | 250 |

The stress manual save that section 8.4 lists as over target is within
it now that the render side compresses it over frames (section 7.1).

## 10. Review round: root causes, fixes and the results again

A review of section 9 found its verdicts load-dependent, the hitches
measured with warm caches, the generated park the only busy scene, and a
list of bugs. Each was traced to its cause before it was changed. Every
change keeps the sim's outcome (`node tools/baseline.mjs --diff release`:
0 deterministic deltas, after the last commit) and the default picture
(`tools/pixel-compare.mjs` against main: the 16 flat shots identical,
where section 7.2 had up to 2 of 255 from the entity groups; the classic
shots differ exactly as in section 7.2, in the pixels where main differs
from itself with another frame history).

### 10.1 What was found and changed

| Problem | Root cause | Change |
| --- | --- | --- |
| Verdicts flip with the host's load (51 of 64 not reproducible) | One window a row, the better of two runs, judged on frame intervals that sit on vsync steps; the load not recorded | Harness: `--runs` windows a row (3), the median reported; the verdict on the game's main-thread ms per frame (30 / 45 ms); the load average recorded per window and gated (`--max-load`, section 2) |
| Repeated rotation with the pointer moving: 400-900 ms frames | Not the rotation: the hover pick (every 110 ms while the pointer moves) drew each candidate into a 1 x 1 canvas and read it back, 100 to 400 reads a pick; once a GPU sprite page had been drawn into that canvas a read cost 0.2 ms (0.7 ms at 5x), so a pick took 25 to 90 ms (120 to 290 throttled). After a rotation most candidates are new | `view.pick` draws the candidates into pixel columns of a 64 x 1 canvas and reads 64 at once: the same targets at 12,528 grid picks (both skins, all rotations, zoom 0.25 to 2), 25 to 40 times faster |
| The zoom 0.25 "unexplained" 150-170 ms frames (and spikes at zoom 1) | Grass: a growth sweep changes a few tiles a tick spread over the whole map; 14-grass.js reported their bounding box (the whole map), `dirtyTiles` sent anything over 800 tiles to `R.flushTerrain()`, and every terrain cell was painted again at once, every tick a lawn changed its length class (from about tick 9,000 in the busy park) | 14-grass.js emits one `grassChanged` per tile (up to 32 a tick; events only); the renderer marks those cells stale, painted again within the frame budget |
| Cold art skin switch 200-267 ms | The sprite budget bounded pixels, not specs: `G.sprites.get` ran `make()` at once, and the classic path items build their pixels there (60 ms of the first classic frame at 5x) | Lazy specs: at most `G.sprites.makeMs` (6 ms) of makes a budgeted frame, past that a lazy sprite made in a later frame |
| Flat rotation 0 render cost +8 % over main | The entity groups (still people as one composite): in live frames the grouping costs more than the composites save in the flat skin (render 5.8 ms against 4.6 without, main 5.1; at 5x 31 / 26 / 29), although composites were used 40 times as often as made | `G.render.groupSkins`: groups in the classic skin only, where they save a little (38.3 against 39.3 ms at 5x) |
| Automatic low detail stuck on at 30 Hz | Its off test read only the frame interval | Off also when the renderer's cost times the measured full/simple ratio is under 11 ms, or the interval plus the crowd's share is under `slowMs` - 8; checked in `tools/ui-perf.mjs` with 33.3 ms intervals |
| Low detail never armed while frames came at 33 and 50 ms in turn | The 40 ms threshold on the average interval sat in the middle of that mix | `slowMs` 36 |
| Frame skip at 4x / 8x cut every machine to about 7 pictures a second | A fixed 150 ms gap while the sim is behind | A picture once 4 x the renderer's cost has passed (at most 150 ms); a key, a click or the wheel draws the next frame at once (`G.frameLoop.poke`) |
| Busy target of a real scenario (colossus) | Only the generated park was measured | Scenes `colossus` and `goldspire`, four months in, loaded from their saves; every scene is loaded from a save |
| Hitches measured with warm caches | Every action ran in one page after the steady windows | Each group in a fresh page loaded from the save; the art switch also after a rotation; the rotate keys every 0.4 s with the pointer moving |
| Steady windows without UI | - | UI cases (ride list, finance window, the coaster design ghost, the hover pick) with pointer-to-frame latency |
| "Saving" note stays up next to a save error | The error toasts did not replace the progress toast's slot | `UI.dropToast(slot)` on failure, for saves and loads |
| An autosave of the park being left can land after a load | Load split over two tasks, the old park's sim running between | Saving suspended while a load is pending; a second load meanwhile ignored |
| Entity groups not exception-safe | No `finally` round the kit's `add` | `try / finally`, and the group state reset after every provider |
| `G.render.lowDetail.force()` in the tools' help | It never existed | `G.prefs.set('detail','low')` |

Not changed: R4 / R6 / R7 of the classic skin (ride op replay, cars,
supports) are in `77-classic-rides.ui.js` and `77-classic-track.ui.js`,
which the classic-art workflow is repainting; they are what classic still
misses on (10.3).

### 10.2 Results

`node tools/perf-lowend.mjs`, throttle 5x, 1920 x 1080, DPR 1, GPU raster,
3 runs a row (median), on `2669b1f` (the later `96cb442` changes only
the frame after a key or click at 4x / 8x, which no steady window has),
2026-12-03; load
average 5 to 8 (another workflow's suites on the same 16-core machine;
two rows were measured just over 8 and are marked !). Raw data:
`.tmp/perf-lowend/final/` (not committed). Run A: busy and stress, every
skin, shell, zoom and rotation; run B: the scenarios (modern shell only:
the shell skin does not change the canvas work, 4.4). "Main" is the game's
main-thread ms per frame (the verdict); "Frames" the frame-interval
verdict; "Low detail" in how many of the 3 runs it was on at the end;
"Full detail" the same 1x row with the crowd detail at Full.

Summary against section 1:

* **Busy, 1x, flat art: met in 8 of 8 rows** (main 24 to 29 ms; on the
  frame intervals 6 of 8: the classic shell's two zoom 0.25 rows show 49.9
  ms frames at a main thread of 27 to 28 ms), with automatic low detail on
  at zoom 1; with the crowd at Full it misses at zoom 1 (main 35 to 42 ms,
  frames 33 to 50) and is met at zoom 0.25.
* **Busy, 1x, classic art: missed in 8 of 8 rows** (main 33 to 43 ms with
  low detail on; frames 33.4 at zoom 1 rotation 0, 50 elsewhere).
* **Busy, 2x: the sim keeps real time in every row** (1.00).
* **Stress, 1x: met in flat art (8 of 8, main 31 to 39 ms)**; in classic
  art met on main at zoom 0.25 (40 to 42 ms, but frames of 66.6 ms) and
  missed at zoom 1 (51 to 54 ms).
* **Stress, 8x: no frame over 83.4 ms** (target 250), sim at 0.88 to 0.97
  of 8x.
* **Scenarios, 1x: goldspire met in every row; colossus met in flat art
  but for rotation 1 at zoom 1 (30.7 ms against 30), missed in classic art
  but for zoom 1 rotation 0.**
* **Hitches: all met**, the worst 166.6 ms (loading the stress park); the
  cold art switch 133 ms after a rotation as before it (was 200 to 267).
* **Boot: 717 ms** (target 4,000).
* Main-thread rows met: run A 52 of 64 (52 on frames), run B 28 of 32 (30
  on frames). 4 of the 52 rows of run A meet only with low detail on (the
  busy flat zoom 1 rows; the Full detail column).

#### Steady frames, run A (busy, stress)

"Before" is the tree the review measured (`e887e97`) in the same harness
the same day (load 6 to 8), for the modern shell's rows: over those 32
rows the game's main-thread ms changed by -0.4 ms at the median (-6.1 to
+3.0), and 26 rows met against 25. This round's gains are mostly outside
the steady windows (input, hitches, the grass frames, the cold switch).

| Scene | Art | Shell | Zoom | Rot | Speed | Interval med / p95 / max | Main med / p95 | Sim/real | Low detail | Load | Verdict (main) | Frames | Before: main med / p95, interval med / p95 | Full detail: main med / p95, interval med / p95, verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| busy | flat | modern | 1 | 0 | 1x | 33.3 / 33.4 / 50.1 | 27.7 / 35.2 | 1 | 2/3 | 7.1 | met | met | 33.8 / 36.7, 33.3 / 50 | 41.5 / 49.9, 50 / 50.1, missed |
| busy | flat | modern | 1 | 0 | 2x | 33.3 / 33.4 / 50.1 | 27.8 / 34.2 | 1 | 3/3 | 7.4 | met | met | 29.2 / 35, 33.3 / 33.4 |  |
| busy | flat | modern | 1 | 1 | 1x | 33.3 / 33.4 / 50 | 28.7 / 34.7 | 1 | 3/3 | 7.3 | met | met | 29.2 / 34.6, 33.3 / 33.4 | 40.2 / 45.8, 49.9 / 50.1, missed |
| busy | flat | modern | 1 | 1 | 2x | 33.3 / 50 / 50.1 | 30.4 / 39 | 1 | 3/3 | 7.1 | met | met | 30.8 / 38.8, 33.3 / 50 |  |
| busy | flat | modern | 0.25 | 0 | 1x | 33.4 / 50 / 50.1 | 23.9 / 27.2 | 1 | 3/3 | 6.7 | met | met | 25.3 / 29.1, 33.4 / 50.1 | 24.3 / 30.1, 33.4 / 50, met |
| busy | flat | modern | 0.25 | 0 | 2x | 33.4 / 50.1 / 50.1 | 25.8 / 31.8 | 1 | 3/3 | 5.9 | met | met | 24.5 / 28.7, 33.4 / 50.1 |  |
| busy | flat | modern | 0.25 | 1 | 1x | 33.4 / 50 / 50.1 | 24.3 / 27 | 1 | 3/3 | 5.6 | met | met | 25.1 / 28, 33.4 / 50.1 | 23.7 / 27.4, 33.3 / 50, met |
| busy | flat | modern | 0.25 | 1 | 2x | 33.4 / 50 / 50.1 | 23.9 / 27.9 | 1 | 0/3 | 5 | met | met | 25.1 / 28.5, 33.4 / 50 |  |
| busy | flat | classic | 1 | 0 | 1x | 33.3 / 33.4 / 50.1 | 25.8 / 30.2 | 1 | 3/3 | 4.8 | met | met | - | 35.3 / 42.5, 33.4 / 50, missed |
| busy | flat | classic | 1 | 0 | 2x | 33.3 / 33.4 / 50.1 | 27 / 35 | 1 | 3/3 | 5.5 | met | met | - |  |
| busy | flat | classic | 1 | 1 | 1x | 33.3 / 33.4 / 50 | 28.6 / 32.2 | 1 | 3/3 | 5.5 | met | met | - | 40.2 / 46.1, 49.9 / 50.1, missed |
| busy | flat | classic | 1 | 1 | 2x | 33.3 / 50 / 50.1 | 32.9 / 40.7 | 1 | 3/3 | 5.2 | met | met | - |  |
| busy | flat | classic | 0.25 | 0 | 1x | 49.9 / 50.1 / 50.1 | 27.9 / 31.5 | 0.99 | 3/3 | 6.3 | met | missed | - | 26.6 / 30.3, 33.4 / 50.1, met |
| busy | flat | classic | 0.25 | 0 | 2x | 33.4 / 50.1 / 50.1 | 26.4 / 29.1 | 1 | 3/3 | 6.6 | met | met | - |  |
| busy | flat | classic | 0.25 | 1 | 1x | 49.9 / 50.1 / 50.1 | 27.2 / 30.3 | 1 | 3/3 | 6 | met | missed | - | 25.2 / 27.5, 33.4 / 50.1, met |
| busy | flat | classic | 0.25 | 1 | 2x | 33.4 / 50 / 50.1 | 24.7 / 28.7 | 1 | 3/3 | 6.6 | met | met | - |  |
| busy | classic | modern | 1 | 0 | 1x | 33.4 / 50.1 / 50.1 | 36.3 / 40.7 | 1 | 3/3 | 7.1 | **missed** | met | 38.6 / 46.4, 49.9 / 50.1 | 52.2 / 59, 50 / 66.7, missed |
| busy | classic | modern | 1 | 0 | 2x | 49.9 / 50.1 / 66.7 | 39.1 / 48.6 | 1 | 3/3 | 7.6 | met | met | 41.8 / 49.6, 50 / 50.1 |  |
| busy | classic | modern | 1 | 1 | 1x | 50 / 50.1 / 66.7 | 42.3 / 49.6 | 1 | 3/3 | 7.3 | **missed** | missed | 42.3 / 53.3, 50 / 50.1 | 58 / 63.4, 66.6 / 66.7, missed |
| busy | classic | modern | 1 | 1 | 2x | 50 / 66.6 / 66.7 | 42.9 / 53.3 | 1 | 3/3 | 7 | met | met | 43.2 / 53.3, 50 / 50.1 |  |
| busy | classic | modern | 0.25 | 0 | 1x | 50 / 50.1 / 66.7 | 33.1 / 36.7 | 1 | 3/3 | 6.7 | **missed** | missed | 33 / 37.3, 50 / 50.1 | 32.8 / 37.7, 50 / 50.1, missed |
| busy | classic | modern | 0.25 | 0 | 2x | 50 / 50.1 / 66.7 | 33.9 / 38.2 | 1 | 3/3 | 5.7 | met | met | 34.1 / 38.8, 50 / 50.1 |  |
| busy | classic | modern | 0.25 | 1 | 1x | 50 / 50.1 / 66.7 | 33.4 / 37.2 | 1 | 3/3 | 6 | **missed** | missed | 35.4 / 39.4, 50 / 66.7 | 32.6 / 37, 50 / 50.1, missed |
| busy | classic | modern | 0.25 | 1 | 2x | 50 / 50.1 / 50.1 | 33 / 36.9 | 1 | 3/3 | 5.7 | met | met | 33.9 / 37.8, 50 / 50.1 |  |
| busy | classic | classic | 1 | 0 | 1x | 33.4 / 50.1 / 50.1 | 37.4 / 41 | 1 | 3/3 | 5.7 | **missed** | met | - | 54.7 / 61.2, 50.1 / 66.7, missed |
| busy | classic | classic | 1 | 0 | 2x | 49.9 / 50.1 / 66.7 | 41.3 / 49.6 | 1 | 3/3 | 5.8 | met | met | - |  |
| busy | classic | classic | 1 | 1 | 1x | 50 / 50.1 / 66.7 | 42.7 / 49 | 1 | 3/3 | 5.8 | **missed** | missed | - | 57.8 / 62.2, 66.6 / 66.7, missed |
| busy | classic | classic | 1 | 1 | 2x | 50 / 50.1 / 66.8 | 44.5 / 54.2 | 1 | 3/3 | 6.1 | met | met | - |  |
| busy | classic | classic | 0.25 | 0 | 1x | 50 / 50.1 / 66.7 | 34.5 / 38.4 | 1 | 3/3 | 6.8 | **missed** | missed | - | 34.5 / 38.7, 50 / 50.1, missed |
| busy | classic | classic | 0.25 | 0 | 2x | 50 / 66.7 / 66.7 | 34.7 / 40.1 | 1 | 3/3 | 6.1 | met | met | - |  |
| busy | classic | classic | 0.25 | 1 | 1x | 50 / 50.1 / 66.7 | 33.9 / 38.5 | 1 | 3/3 | 6.1 | **missed** | missed | - | 34.2 / 38, 50 / 50.1, missed |
| busy | classic | classic | 0.25 | 1 | 2x | 50 / 66.6 / 66.8 | 34.8 / 39.2 | 1 | 3/3 | 6 | met | met | - |  |
| stress | flat | modern | 1 | 0 | 1x | 33.4 / 50.1 / 50.1 | 36.1 / 42.4 | 1 | 3/3 | 6.7 | met | met | 33.1 / 36.8, 33.3 / 50 |  |
| stress | flat | modern | 1 | 0 | 8x | 50 / 50.1 / 66.7 | 44.5 / 52.9 | 0.91 | 3/3 | 7.1 | met | met | 45.6 / 72.8, 50 / 66.7 |  |
| stress | flat | modern | 1 | 1 | 1x | 33.4 / 50.1 / 66.6 | 39 / 44.2 | 1 | 3/3 | 7.3 | met | met | 40.3 / 48.6, 49.9 / 50.1 |  |
| stress | flat | modern | 1 | 1 | 8x | 49.9 / 50.1 / 66.7 | 44.4 / 51.6 | 0.97 | 3/3 | 7.2 | met | met | 43.5 / 52.2, 49.9 / 50.1 |  |
| stress | flat | modern | 0.25 | 0 | 1x | 50 / 50.1 / 66.7 | 32.4 / 35.3 | 1 | 3/3 | 7.9 | met | met | 32.8 / 38.7, 50 / 66.7 |  |
| stress | flat | modern | 0.25 | 0 | 8x | 50 / 66.7 / 66.7 | 35.7 / 45.4 | 0.93 | 3/3 | 7.8 | met | met | 35.8 / 43.7, 50 / 66.6 |  |
| stress | flat | modern | 0.25 | 1 | 1x | 50 / 50.1 / 66.7 | 32.6 / 36.1 | 1 | 3/3 | 7.2 | met | met | 32.9 / 37.1, 50 / 66.6 |  |
| stress | flat | modern | 0.25 | 1 | 8x | 50 / 66.6 / 66.8 | 34 / 42.7 | 0.94 | 3/3 | 6.9 | met | met | 35.2 / 46.1, 50 / 66.7 |  |
| stress | flat | classic | 1 | 0 | 1x | 33.4 / 50 / 50.1 | 36.7 / 42.3 | 1 | 3/3 | 6.6 | met | met | - |  |
| stress | flat | classic | 1 | 0 | 8x | 33.4 / 50.1 / 50.1 | 41.9 / 48 | 0.97 | 3/3 | 6.3 | met | met | - |  |
| stress | flat | classic | 1 | 1 | 1x | 33.4 / 50.1 / 50.1 | 39.4 / 43.9 | 1 | 3/3 | 6.7 | met | met | - |  |
| stress | flat | classic | 1 | 1 | 8x | 49.9 / 50.1 / 50.1 | 42.6 / 48.8 | 0.96 | 3/3 | 7.4 | met | met | - |  |
| stress | flat | classic | 0.25 | 0 | 1x | 50 / 50.1 / 66.7 | 31.3 / 35.2 | 1 | 3/3 | 7 | met | met | - |  |
| stress | flat | classic | 0.25 | 0 | 8x | 50 / 66.6 / 66.7 | 34 / 40.6 | 0.95 | 3/3 | 6.2 | met | met | - |  |
| stress | flat | classic | 0.25 | 1 | 1x | 50 / 50.1 / 66.7 | 31.1 / 34.4 | 1 | 3/3 | 6.2 | met | met | - |  |
| stress | flat | classic | 0.25 | 1 | 8x | 50 / 66.7 / 66.8 | 33.3 / 41.7 | 0.94 | 3/3 | 6.1 | met | met | - |  |
| stress | classic | modern | 1 | 0 | 1x | 50 / 66.7 / 66.8 | 51.5 / 57.5 | 0.99 | 3/3 | 5.8 | **missed** | met | 50.2 / 55.2, 50 / 66.7 |  |
| stress | classic | modern | 1 | 0 | 8x | 50 / 66.7 / 66.8 | 54.8 / 62.6 | 0.9 | 3/3 | 5.9 | met | met | 54 / 64.3, 50 / 66.7 |  |
| stress | classic | modern | 1 | 1 | 1x | 50 / 66.7 / 66.8 | 53.8 / 61.8 | 1 | 3/3 | 5.9 | **missed** | met | 54 / 61.2, 50.1 / 66.7 |  |
| stress | classic | modern | 1 | 1 | 8x | 50 / 66.7 / 66.8 | 48.4 / 59.3 | 0.99 | 3/3 | 7.7 ! | met | met | 53.3 / 63.7, 50 / 66.7 |  |
| stress | classic | modern | 0.25 | 0 | 1x | 66.6 / 66.7 / 66.8 | 40.5 / 45.5 | 1 | 3/3 | 7.4 | met | missed | 40.3 / 44.6, 66.6 / 66.7 |  |
| stress | classic | modern | 0.25 | 0 | 8x | 50.1 / 66.7 / 83.4 | 41.8 / 51.5 | 0.88 | 3/3 | 7.3 | met | met | 41.3 / 47.4, 50 / 66.7 |  |
| stress | classic | modern | 0.25 | 1 | 1x | 66.6 / 66.7 / 66.8 | 39.7 / 44.4 | 0.99 | 3/3 | 6.9 | met | missed | 41.9 / 46.5, 66.6 / 66.7 |  |
| stress | classic | modern | 0.25 | 1 | 8x | 50 / 66.7 / 66.8 | 40.2 / 48.5 | 0.93 | 3/3 | 6.5 | met | met | 42.5 / 50.7, 50 / 66.7 |  |
| stress | classic | classic | 1 | 0 | 1x | 50 / 66.7 / 66.8 | 51.3 / 56.6 | 1 | 3/3 | 6.1 | **missed** | met | - |  |
| stress | classic | classic | 1 | 0 | 8x | 50 / 66.7 / 83.3 | 54.1 / 65.9 | 0.91 | 3/3 | 5.7 | met | met | - |  |
| stress | classic | classic | 1 | 1 | 1x | 50 / 66.7 / 66.8 | 53.1 / 59.5 | 1 | 3/3 | 5.7 | **missed** | met | - |  |
| stress | classic | classic | 1 | 1 | 8x | 50 / 66.7 / 66.8 | 55.4 / 64.7 | 0.92 | 3/3 | 5.6 | met | met | - |  |
| stress | classic | classic | 0.25 | 0 | 1x | 66.6 / 66.7 / 83.3 | 42 / 46.2 | 1 | 3/3 | 5.4 | met | missed | - |  |
| stress | classic | classic | 0.25 | 0 | 8x | 50.1 / 66.7 / 83.4 | 42.7 / 51 | 0.88 | 3/3 | 6.1 | met | met | - |  |
| stress | classic | classic | 0.25 | 1 | 1x | 66.6 / 66.7 / 66.8 | 41.6 / 45.2 | 0.99 | 3/3 | 5.6 | met | missed | - |  |
| stress | classic | classic | 0.25 | 1 | 8x | 50 / 66.7 / 83.3 | 41.3 / 49.8 | 0.89 | 3/3 | 5.3 | met | met | - |  |

#### Steady frames, run B (scenarios, modern shell)

Colossus Fields four months in: 1,247 guests, 55 rides (4 coasters);
Goldspire: 628 guests, 35 rides (3 coasters). Sim alone: 0.50 and 0.39 ms
a tick (busy 0.64, stress 1.28).

| Scene | Art | Shell | Zoom | Rot | Speed | Interval med / p95 / max | Main med / p95 | Sim/real | Low detail | Load | Verdict (main) | Frames | Full detail: main med / p95, interval med / p95, verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| colossus | flat | modern | 1 | 0 | 1x | 33.3 / 33.4 / 50 | 22.8 / 29.6 | 1 | 0/3 | 6.4 | met | met | 24.5 / 30.1, 33.3 / 33.4, met |
| colossus | flat | modern | 1 | 0 | 2x | 33.3 / 33.5 / 50.1 | 29.7 / 36.8 | 1 | 0/3 | 6.3 | met | met |  |
| colossus | flat | modern | 1 | 1 | 1x | 33.3 / 33.4 / 50.1 | 30.7 / 35 | 1 | 0/3 | 6.1 | **missed** | met | 30.3 / 33, 33.3 / 33.4, missed |
| colossus | flat | modern | 1 | 1 | 2x | 33.2 / 33.4 / 50 | 23.5 / 29 | 1 | 2/3 | 5.9 | met | met |  |
| colossus | flat | modern | 0.25 | 0 | 1x | 33.4 / 50 / 50.1 | 26.2 / 30.3 | 1 | 3/3 | 6.2 | met | met | 26.6 / 30.6, 33.4 / 50.1, met |
| colossus | flat | modern | 0.25 | 0 | 2x | 49.9 / 50.1 / 50.1 | 28.3 / 33.2 | 1 | 3/3 | 5.9 | met | met |  |
| colossus | flat | modern | 0.25 | 1 | 1x | 33.4 / 50.1 / 50.1 | 27.9 / 31.8 | 1 | 3/3 | 5.8 | met | met | 27.6 / 33.8, 49.9 / 50.1, met |
| colossus | flat | modern | 0.25 | 1 | 2x | 49.9 / 50.1 / 50.1 | 28.5 / 32.6 | 1 | 3/3 | 6.3 | met | met |  |
| colossus | classic | modern | 1 | 0 | 1x | 33.3 / 49.9 / 50.1 | 28.7 / 32.4 | 1 | 3/3 | 6.3 | met | met | 35.6 / 38.5, 33.4 / 50, missed |
| colossus | classic | modern | 1 | 0 | 2x | 33.4 / 50 / 50.1 | 32 / 40.5 | 1 | 3/3 | 6.4 | met | met |  |
| colossus | classic | modern | 1 | 1 | 1x | 33.3 / 50 / 50.1 | 32.8 / 40.6 | 1.01 | 3/3 | 6.7 | **missed** | met | 45 / 52.3, 50 / 66.6, missed |
| colossus | classic | modern | 1 | 1 | 2x | 50 / 66.6 / 66.8 | 41.5 / 49.3 | 1 | 3/3 | 7.8 | met | met |  |
| colossus | classic | modern | 0.25 | 0 | 1x | 50 / 66.7 / 66.7 | 35.3 / 39.3 | 1 | 3/3 | 7.8 | **missed** | missed | 35.9 / 41.3, 50 / 66.7, missed |
| colossus | classic | modern | 0.25 | 0 | 2x | 50 / 66.7 / 66.7 | 36.9 / 41.6 | 1 | 3/3 | 6.8 | met | met |  |
| colossus | classic | modern | 0.25 | 1 | 1x | 50 / 66.7 / 66.7 | 35.9 / 40.2 | 1 | 3/3 | 6.6 | **missed** | missed | 35.3 / 38.8, 50 / 66.6, missed |
| colossus | classic | modern | 0.25 | 1 | 2x | 50 / 66.7 / 66.7 | 37.4 / 42.9 | 1 | 3/3 | 7.4 | met | met |  |
| goldspire | flat | modern | 1 | 0 | 1x | 16.7 / 33.4 / 33.4 | 17.2 / 22.9 | 1 | 0/3 | 7.2 | met | met | 15.7 / 20.7, 16.7 / 33.4, met |
| goldspire | flat | modern | 1 | 0 | 2x | 16.7 / 33.4 / 33.5 | 17.9 / 24.3 | 1 | 0/3 | 6.7 | met | met |  |
| goldspire | flat | modern | 1 | 1 | 1x | 16.7 / 33.4 / 33.4 | 18.5 / 22.7 | 1 | 0/3 | 6.8 | met | met | 19.7 / 22.7, 16.7 / 33.4, met |
| goldspire | flat | modern | 1 | 1 | 2x | 16.7 / 33.4 / 33.4 | 18.6 / 23.8 | 1 | 0/3 | 6.6 | met | met |  |
| goldspire | flat | modern | 0.25 | 0 | 1x | 33.3 / 33.4 / 50 | 18.8 / 21.9 | 1 | 0/3 | 6.6 | met | met | 18.7 / 22.4, 33.3 / 33.4, met |
| goldspire | flat | modern | 0.25 | 0 | 2x | 33.3 / 33.4 / 50 | 19.2 / 22.3 | 1 | 0/3 | 6.2 | met | met |  |
| goldspire | flat | modern | 0.25 | 1 | 1x | 33.3 / 33.4 / 33.5 | 19.1 / 22.9 | 1 | 0/3 | 6.1 | met | met | 19.2 / 23.6, 33.3 / 33.4, met |
| goldspire | flat | modern | 0.25 | 1 | 2x | 33.3 / 33.4 / 50 | 19.7 / 22.8 | 1 | 0/3 | 6.1 | met | met |  |
| goldspire | classic | modern | 1 | 0 | 1x | 33.3 / 33.4 / 33.5 | 22.2 / 27.4 | 1 | 3/3 | 6.2 | met | met | 29.3 / 33.9, 33.3 / 50, met |
| goldspire | classic | modern | 1 | 0 | 2x | 33.3 / 50 / 50.1 | 33.4 / 37.7 | 1 | 0/3 | 6.3 | met | met |  |
| goldspire | classic | modern | 1 | 1 | 1x | 33.3 / 50 / 66.7 | 27.4 / 37.1 | 1 | 2/3 | 7.3 | met | met | 34.4 / 41.3, 33.4 / 50, missed |
| goldspire | classic | modern | 1 | 1 | 2x | 33.3 / 50 / 66.7 | 29.7 / 38.9 | 1 | 3/3 | 7.7 | met | met |  |
| goldspire | classic | modern | 0.25 | 0 | 1x | 33.4 / 50 / 50.1 | 25.3 / 28.6 | 1 | 3/3 | 7.7 | met | met | 25.8 / 28.9, 33.4 / 50.1, met |
| goldspire | classic | modern | 0.25 | 0 | 2x | 33.4 / 50.1 / 50.1 | 26.4 / 29.9 | 1 | 3/3 | 6.5 | met | met |  |
| goldspire | classic | modern | 0.25 | 1 | 1x | 33.4 / 50.1 / 50.1 | 24.6 / 27.7 | 1 | 3/3 | 6.7 | met | met | 25.1 / 28.1, 33.4 / 50.1, met |
| goldspire | classic | modern | 0.25 | 1 | 2x | 33.4 / 50.1 / 50.1 | 25.7 / 29.8 | 1 | 3/3 | 6.6 | met | met |  |

#### The UI in use (busy, zoom 1, 1x)

"Pointer to frame": a pointer move to the end of the next frame drawn,
median / p95 / max ms. (The review measured 104 to 112 ms with the ghost
on the earlier tree, 128 on main, from the event to the paint, which comes
a little after the end of the frame.)

| Case | Art / shell | Interval med / p95 / max | Main med / p95 | Low detail | Pointer to frame med / p95 / max | Verdict (main) | Frames |
|---|---|---|---|---|---|---|---|
| ride list open | flat / modern | 33.3 / 33.4 / 50 | 24.3 / 29 | 3/3 | - | met | met |
| ride list open | flat / classic | 33.3 / 33.4 / 50 | 25.7 / 31.7 | 3/3 | - | met | met |
| finance open | flat / classic | 33.3 / 33.4 / 50 | 25.3 / 32.4 | 3/3 | - | met | met |
| coaster design following the pointer | flat / modern | 33.3 / 50 / 50.1 | 28 / 39.4 | 3/3 | 46.6 / 77.4 / 79 | met | met |
| pointer moving, no tool (hover) | flat / modern | 33.3 / 33.4 / 50.1 | 28 / 35.9 | 3/3 | 46.3 / 54.9 / 60.1 | met | met |
| ride list open | classic / modern | 33.4 / 50.1 / 50.1 | 33.4 / 39.4 | 3/3 | - | **missed** | met |
| ride list open | classic / classic | 33.4 / 50 / 50.1 | 34.6 / 42.3 | 3/3 | - | **missed** | met |
| finance open | classic / classic | 33.4 / 50 / 66.7 | 34 / 40.2 | 3/3 | - | **missed** | met |
| coaster design following the pointer | classic / modern | 33.4 / 50.1 / 50.1 | 37.9 / 43.4 | 3/3 | 72.2 / 84.7 / 92.3 | **missed** | met |
| pointer moving, no tool (hover) | classic / modern | 33.4 / 50.1 / 50.1 | 36.6 / 46.5 | 3/3 | 72.3 / 85.1 / 86.1 | **missed** | met |

#### Hitches (each group in a fresh page)

| Action | Action ms | Worst frame | Longest key event | Load | Target 250 |
|---|---|---|---|---|---|
| busy art flat->classic (cold) | 2.5 | 133.3 | - | 5.3 | met |
| busy art classic->flat (cold) | 1.2 | 50 | - | 5.2 | met |
| busy art flat->classic (cold, rotation 1) | 2.7 | 133.3 | - | 5.1 | met |
| busy shell modern->classic (cold) | 22.7 | 66.6 | - | 5.1 | met |
| busy shell classic->modern | 12.1 | 50.1 | - | 5.3 | met |
| busy rotate (cold) | 1.7 | 50.1 | - | 5.5 | met |
| busy rotate back | 1.2 | 50 | - | 5.6 | met |
| busy zoom 1->0.25 (cold) | 0 | 50.1 | - | 5.7 | met |
| busy zoom 0.25->1 | 0.1 | 50.1 | - | 5.6 | met |
| busy open window guests (cold) | 20.5 | 50.1 | - | 5.6 | met |
| busy open window rides.list (cold) | 34.2 | 83.3 | - | 5.6 | met |
| busy open window finance (cold) | 7.9 | 50 | - | 5.6 | met |
| busy open window staff (cold) | 44.1 | 66.7 | - | 5.5 | met |
| busy open window park (cold) | 8.2 | 66.6 | - | 5.6 | met |
| busy open window guests (classic, cold) | 16.8 | 66.7 | - | 5.7 | met |
| busy open window rides.list (classic, cold) | 35.9 | 66.7 | - | 5.9 | met |
| busy save to a slot | 41.5 | 66.6 | - | 5.9 | met |
| busy load the slot | 73 | 116.6 | - | 6.1 | met |
| busy month rollover + autosave (1x) | 0 | 83.3 | - | 6 | met |
| busy rotate keys x10, pointer moving (4x) | 0 | 83.3 | 256 | 5.8 | met |
| stress art flat->classic (cold) | 2.7 | 133.3 | - | 5.6 | met |
| stress art classic->flat (cold) | 1.1 | 50.1 | - | 5.6 | met |
| stress art flat->classic (cold, rotation 1) | 3.1 | 133.4 | - | 5.5 | met |
| stress shell modern->classic (cold) | 23.9 | 66.7 | - | 5.5 | met |
| stress shell classic->modern | 13.4 | 50.1 | - | 5.5 | met |
| stress rotate (cold) | 1.7 | 50.1 | - | 5.4 | met |
| stress rotate back | 0.7 | 50.1 | - | 5.4 | met |
| stress zoom 1->0.25 (cold) | 0 | 66.8 | - | 5.2 | met |
| stress zoom 0.25->1 | 0.1 | 66.7 | - | 5.5 | met |
| stress open window guests (cold) | 19.9 | 66.7 | - | 5.5 | met |
| stress open window rides.list (cold) | 31.9 | 83.3 | - | 5.5 | met |
| stress open window finance (cold) | 7.4 | 50 | - | 5.5 | met |
| stress open window staff (cold) | 39.2 | 83.4 | - | 5.5 | met |
| stress open window park (cold) | 8.1 | 66.7 | - | 5.4 | met |
| stress open window guests (classic, cold) | 16.9 | 66.6 | - | 5.4 | met |
| stress open window rides.list (classic, cold) | 37.2 | 100 | - | 5.2 | met |
| stress save to a slot | 48.2 | 83.4 | - | 5.5 | met |
| stress load the slot | 125.7 | 166.6 | - | 5.4 | met |
| stress month rollover + autosave (1x) | 0.1 | 116.7 | - | 5.4 | met |
| stress rotate keys x10, pointer moving (8x) | 0 | 116.7 | 272 | 5.8 | met |

boot {"title":717.1,"ready":561.3}; simTick {"busy":{"msPerTick":0.636,"guests":1533,"msPerSecondAt1x":19.1},"stress":{"msPerTick":1.283,"guests":3029,"msPerSecondAt1x":38.5}}; scenarios {"colossus":{"guests":1247,"rides":55,"coasters":4,"date":"July 1, Year 1"},"goldspire":{"guests":628,"rides":35,"coasters":3,"date":"July 1, Year 1"}} simTick {"colossus":{"msPerTick":0.503,"guests":1235,"msPerSecondAt1x":15.1},"goldspire":{"msPerTick":0.389,"guests":626,"msPerSecondAt1x":11.7}}

Boot to the painted title screen: 717 ms (median of three; target 4,000).

#### Margin: throttle 6x (modern shell, rotation 0)

| Scene | Art | Shell | Zoom | Rot | Speed | Interval med / p95 / max | Main med / p95 | Sim/real | Low detail | Load | Verdict (main) | Frames | Full detail: main med / p95, interval med / p95, verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| busy | flat | modern | 1 | 0 | 1x | 33.3 / 33.4 / 50.1 | 29.5 / 36.2 | 1 | 3/3 | 6.5 | met | met | 44 / 52.8, 50 / 50.1, missed |
| busy | flat | modern | 1 | 0 | 2x | 33.4 / 50 / 50.1 | 35.1 / 44.3 | 1 | 3/3 | 6.3 | met | met |  |
| busy | flat | modern | 0.25 | 0 | 1x | 50 / 50.1 / 66.7 | 31 / 36.1 | 1 | 3/3 | 6.4 | **missed** | missed | 30.8 / 34.8, 50 / 50.1, missed |
| busy | flat | modern | 0.25 | 0 | 2x | 50 / 50.1 / 66.7 | 32.6 / 36.5 | 0.99 | 3/3 | 6 | met | met |  |
| busy | classic | modern | 1 | 0 | 1x | 50 / 66.7 / 66.7 | 42.9 / 49.5 | 1 | 3/3 | 5.8 | **missed** | missed | 45.2 / 52.1, 50 / 50.1, missed |
| busy | classic | modern | 1 | 0 | 2x | 50 / 66.7 / 66.7 | 45.8 / 54.1 | 1 | 3/3 | 6 | met | met |  |
| busy | classic | modern | 0.25 | 0 | 1x | 66.6 / 66.7 / 83.3 | 41.5 / 48.9 | 0.99 | 3/3 | 5.9 | **missed** | missed | 47.5 / 54.3, 66.7 / 83.3, missed |
| busy | classic | modern | 0.25 | 0 | 2x | 66.6 / 66.7 / 66.7 | 41.2 / 44.3 | 1 | 3/3 | 7.4 | met | met |  |
| stress | flat | modern | 1 | 0 | 1x | 50 / 66.7 / 66.7 | 48.8 / 57.4 | 1 | 3/3 | 7.8 | **missed** | met |  |
| stress | flat | modern | 1 | 0 | 8x | 50 / 66.7 / 83.3 | 52.6 / 65 | 0.83 | 3/3 | 7.6 | met | met |  |
| stress | flat | modern | 0.25 | 0 | 1x | 66.6 / 66.7 / 83.3 | 38.9 / 47.5 | 0.99 | 3/3 | 7.9 | met | missed |  |
| stress | flat | modern | 0.25 | 0 | 8x | 50 / 66.7 / 83.3 | 37.4 / 47.7 | 0.92 | 3/3 | 7.5 | met | met |  |
| stress | classic | modern | 1 | 0 | 1x | 66.6 / 66.8 / 83.3 | 61.3 / 66.1 | 1 | 3/3 | 6.9 | **missed** | missed |  |
| stress | classic | modern | 1 | 0 | 8x | 66.6 / 83.3 / 83.4 | 61.6 / 73.9 | 0.84 | 3/3 | 6.4 | met | met |  |
| stress | classic | modern | 0.25 | 0 | 1x | 66.7 / 83.4 / 83.4 | 50.6 / 55.6 | 1 | 3/3 | 6.1 | **missed** | missed |  |
| stress | classic | modern | 0.25 | 0 | 8x | 66.6 / 83.4 / 83.4 | 47.5 / 57.5 | 0.79 | 3/3 | 6.2 | met | met |  |

At 6x busy flat meets at zoom 1 only with low detail (main 29.5 ms) and
misses at zoom 0.25 (31 ms); busy classic misses everywhere (41 to 47
ms); stress flat misses at zoom 1 (48.8 ms) and meets at zoom 0.25 on the
main thread (38.9 ms, 66.6 ms frames); the 8x rows stay under 84 ms. The
targets are met at the nominal 5x for flat art, not with a margin.

#### A pessimistic GPU bound: software raster (`--no-gpu`, 5x, 2 runs a row)

| Scene | Art | Shell | Zoom | Rot | Speed | Interval med / p95 / max | Main med / p95 | Sim/real | Low detail | Load | Verdict (main) | Frames | Full detail: main med / p95, interval med / p95, verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| busy | flat | modern | 1 | 0 | 1x | 116.7 / 133.4 / 133.4 | 113.3 / 123.2 | 0.99 | 2/2 | 6.1 | **missed** | missed | 134.5 / 160.1, 133.4 / 166.7, missed |
| busy | flat | modern | 1 | 0 | 2x | 133.4 / 166.7 / 166.8 | 131.3 / 157 | 1 | 2/2 | 5.9 | met | met |  |
| busy | classic | modern | 1 | 0 | 1x | 133.3 / 166.5 / 166.7 | 95 / 111.6 | 0.99 | 2/2 | 6 | **missed** | missed | 103.6 / 127.5, 133.3 / 133.4, missed |
| busy | classic | modern | 1 | 0 | 2x | 133.3 / 150.1 / 166.7 | 118.1 / 150.2 | 1 | 2/2 | 6.1 | met | met |  |

With the canvases rasterised on the CPU (and the throttle on that work as
well) the busy park runs at 7 to 9 frames a second in either art skin.
A real N50 has an integrated GPU that Chromium uses for canvas raster, so
the truth for it lies between this bound and the GPU rows above; nothing
here measured a real one.

### 10.3 What is left

* **Classic art at busy 1x** (all 8 rows: main 33 to 43 ms) and **stress
  1x at zoom 1** (51 to 54 ms). The classic frame's extra cost against
  flat is in the classic drawing files: the animated rides record and
  replay their vector ops once per column strip every frame (R4,
  `77-classic-rides.ui.js` `animOnce` / `replay`, about a fifth of a
  classic frame), the coaster cars and their riders (`carA`, R6) and the
  vector supports (`77-classic-track.ui.js` `column`, R7; about 4 ms of a
  profiled frame at zoom 0.25). They were left alone because the classic-art workflow is
  repainting those files; drawing a ride's moving parts once a frame into
  a canvas of its own and cutting the strips from it is the next lever
  (with up to a unit of rounding at antialiased edges, so as an automatic
  low-detail trade-off or after a pixel review).
* **The browser's own canvas work**: `RasterImplementation::RasterCHROMIUM`
  (the canvas recording sent to the GPU) is 5 to 10 ms of a throttled
  frame's main thread on top of the game's work (a trace: flat zoom 1 8.7
  ms, zoom 0.25 9.6 ms, classic 4.9 to 10 ms). It grows with the number of
  canvas calls, which is the renderer's real currency: a busy flat frame
  is about 5,400 blits (3,400 of them entities: people, cars, riders), 1,600 fills and 1,300
  strokes. Fewer calls need caching of the static world (scenery, paths,
  track) across frames, which the painter's order with moving people in
  between makes a larger piece of work.
* **Full crowd detail at zoom 1** costs 35 to 42 ms of main thread in
  flat art; the automatic low detail covers it (section 7.1), and the
  table's Full detail column shows the rows that pass only with it.
* No margin at 6x, and the GPU is not modelled (above).


## 11. Classic art at 5x (branch `s6/perf-classic`)

Section 10.3 left the classic skin missing busy 1x at every zoom and
stress 1x at zoom 1, with no margin at 6x. A profile of the merged tree
(`edc2f49`: the low-end work plus the textured classic art), 5x, busy park,
classic, zoom 1, ranked the classic costs as: the animated rides' moving
parts (12.7 of 43.8 profiled render ms a frame, about 7 of them the record
replayed for the second to seventh column strip), the coaster cars (4.3,
of which the rider busts 1.4), the track supports (2.4 at zoom 1, 4.5 at
zoom 0.25). Each lever below was measured in turns against the tree
before it (a page per build, alternated, `G.render.frame()` at 5x with
the sim stepping) and keeps a switch for comparisons.

### 11.1 Changes

| Lever | Root cause | Change | Render ms a frame at 5x (busy, classic, zoom 1, before -> after) |
| --- | --- | --- | --- |
| Ride layers (`G.classic.rideLayer`) | The record of a ride's moving parts was replayed onto the scene once per column strip, up to seven times | The record is painted once a frame into a canvas of the ride's own (whole device pixels, origin on a multiple of 128 x 64 device px so the overlay patterns keep their phase); each strip draws its columns of it. Picks, ghosts, other canvases and records with text or a transform of their own replay as before | 28.7 -> 27.1 (zoom 0.25: 39.6 -> 38.1) |
| Support sprites (`G.classic.supportSprites`) | Columns, trestles, gallows and bents were vectors every frame, though they change only with the track and the land | A sprite per piece tile, rotation and scale, from the same drawing on whole device pixels; made again after a non-cosmetic `mapChanged` within two tiles, a map reset or a skin switch | 28.3 -> 26.1 (zoom 0.25: 40.1 -> 36.9) |
| Still rides (`G.classic.rideStill`) | An idle ride recorded and painted the same picture every frame | The art's pose (plus riders, mode, colours, view, canopy pictures and, for five arts, a clock step) keys the record; an equal record keeps the painted layer, which is painted again only when a rider's sprite had no pixels; drum ramps are kept gradients | 25.6 -> 22.3 |
| Rider busts (`G.classic.riderSprite`) | Each bust in a car was stamped through a canvas of its own with save, translate, getTransform and restore (about 100 a frame) | Atlas sprites of the view's scale, blitted on whole device pixels | 23.6 -> 22.7 |
| `X.shade` | A key string per call (every car face) | An array per colour by step | 25.2 -> 24.7 (two pages; within noise) |
| Tried, not kept: rides held to 60 ms while low detail is on | - | 1 ms at 5x for 10-15 Hz ride motion on slow machines: not worth the look | 22.6 -> 21.6 |

(The before figures differ between rows: each row was measured on its own
day's load, in its own pair of pages; read the change, not the level.)
After these, the busy classic frame's render was 23.5 ms against flat's
21.9 in the same harness; what is left of the classic surplus is the
moving parts of the rides that do move (a record and a paint a frame for
about 10 of the 16 rides in view) and the cars' vectors (about 2.7 ms: 3.5
measured with the cars switched off before the bust change, less its 0.8).

### 11.2 The picture

Flat: `tools/pixel-compare.mjs` against main, 16 of 16 shots identical.
Classic: every shot differs, by antialiasing only: at zoom 1, 13,600 of
the 15,900 differing pixels differ by 1 or 2 units of a channel and 176 by
more than 16, all on the edges of the rides' moving parts (canopy seams,
outlines, cup rims: the layer composites its antialiased edges once more)
and of supports; the largest single differences (up to 219 at zoom 1
rotation 1, 168 at zoom 2) are single outline pixels of the simulator and
the canopies. Side by side at 1x nothing can be told apart (crops:
canvas weave, plank decks, stepped drum ramps and the leaf hedges are the
same). `tools/classic-flatfill.mjs` (FLF_TOL 40): 257 of 277 entities score
the same as main, 11 lower (better) and 9 higher, the largest rise +0.0014
(the swinging ship, 0.0380 -> 0.0394; main against itself moves two
entities by up to 0.0002); the sum of all scores 16.4335 -> 16.4352. No
quality is reduced, so the low detail mode is unchanged.

### 11.3 Results

`node tools/perf-lowend.mjs --only steady --no-full --shells modern --rots 0`,
GPU raster, 1920 x 1080, DPR 1, 3 runs a row, main's release page
(`edc2f49`) and this branch's (`5e4bfb9`, the same source as the build
commit) measured in turns: main, branch, main, branch at 5x (6 runs of
each a row, the median of all of them; the load gate at 8), then main,
branch at 6x (3 runs each). 2026-12-03, load average 4.7 to 7.9 (other
workflows on the same 16-core machine; the 6x main pass ran at 7.7 to
8.0, the branch at 6.0 to 6.8). "Main med / p95" is the game's main-thread
ms per frame (the verdict); "Low detail" per pass.

Throttle 5x (targets: busy and scenarios median <= 30, p95 <= 45; stress
median <= 45):

| Scene | Art | Zoom | Main: main med / p95 | Branch: main med / p95 | Change (med) | Interval med / p95 main -> branch | Low detail main; branch | Load main; branch |
|---|---|---|---|---|---|---|---|---|
| busy | classic | 1 | 31.9 / 37.2 | 26.9 / 32.7 | -5.0 | 33.3 / 50.0 -> 33.3 / 33.4 | on/on/on on/on/on; on/on/on on/on/on | 5.5, 6.2; 5.5, 5.8 |
| busy | classic | 0.25 | 33.2 / 37.6 | 27.6 / 31.1 | -5.7 | 50.0 / 50.1 -> 49.9 / 50.1 | on/on/on on/on/on; on/on/on on/on/on | 5, 6.1; 5.8, 5.8 |
| busy | flat | 1 | 27.9 / 34.5 | 27.6 / 33.9 | -0.3 | 33.3 / 33.4 -> 33.3 / 33.4 | on/on/on on/on/on; on/on/on on/on/on | 4.7, 5.8; 6, 5.8 |
| busy | flat | 0.25 | 31.5 / 35.0 | 31.2 / 34.4 | -0.3 | 50.0 / 50.1 -> 50.0 / 50.1 | on/on/on on/on/on; on/on/on on/on/on | 4.7, 5.6; 6, 6.3 |
| stress | classic | 1 | 41.3 / 46.8 | 38.5 / 43.9 | -2.7 | 50.0 / 50.1 -> 33.4 / 50.0 | on/on/on on/on/on; on/on/on on/on/on | 4.7, 6.4; 7.7, 6.4 |
| stress | classic | 0.25 | 42.0 / 47.9 | 35.8 / 41.4 | -6.2 | 66.6 / 66.7 -> 50.0 / 66.7 | on/on/on on/on/on; on/on/on on/on/on | 4.8, 6.3; 7, 6.5 |
| stress | flat | 1 | 46.7 / 54.4 | 41.0 / 48.2 | -5.6 | 50.0 / 58.3 -> 49.9 / 50.1 | on/on/on on/on/on; on/on/on on/on/on | 6, 6.1; 6.7, 6.7 |
| stress | flat | 0.25 | 34.5 / 38.5 | 39.5 / 43.0 | +5.1 | 50.0 / 66.7 -> 50.0 / 66.7 | on/on/on on/on/on; on/on/on on/on/on | 7.2, 5.7; 6.2, 6.7 |
| colossus | classic | 1 | 24.5 / 30.4 | 27.2 / 32.0 | +2.8 | 33.3 / 33.4 -> 33.3 / 50.0 | on/on/on on/on/on; off/off/off off/off/on | 7, 6.2; 6.3, 6.5 |
| colossus | classic | 0.25 | 32.4 / 36.6 | 26.7 / 30.6 | -5.7 | 50.0 / 50.1 -> 33.4 / 50.1 | on/on/on on/on/on; on/on/on on/on/on | 6.3, 6.3; 6, 6.3 |
| colossus | flat | 1 | 23.7 / 29.9 | 26.4 / 34.3 | +2.7 | 33.3 / 33.4 -> 33.3 / 50.0 | off/off/off on/on/on; off/off/off on/off/on | 5.8, 6.2; 6, 7.9 |
| colossus | flat | 0.25 | 24.9 / 28.8 | 25.6 / 30.1 | +0.7 | 33.4 / 50.0 -> 33.4 / 50.1 | on/on/on on/on/on; on/on/on on/on/on | 5.8, 6.1; 6.1, 7.9 |

Throttle 6x (margin):

| Scene | Art | Zoom | Main: main med / p95 | Branch: main med / p95 | Change (med) | Interval med / p95 main -> branch | Low detail main; branch | Load main; branch |
|---|---|---|---|---|---|---|---|---|
| busy | classic | 1 | 40.1 / 45.1 | 34.1 / 38.7 | -6.0 | 50.0 / 50.1 -> 33.4 / 50.0 | on/on/on; on/on/on | 7.7; 6.2 |
| busy | classic | 0.25 | 41.6 / 47.8 | 34.7 / 38.7 | -6.9 | 66.6 / 66.7 -> 50.0 / 66.7 | on/on/on; on/on/on | 7.2; 6.2 |
| busy | flat | 1 | 35.0 / 43.8 | 33.6 / 41.2 | -1.4 | 33.4 / 50.1 -> 33.4 / 50.0 | on/on/on; on/on/on | 6.4; 6.1 |
| busy | flat | 0.25 | 38.7 / 43.9 | 38.3 / 42.9 | -0.4 | 50.0 / 66.7 -> 50.0 / 66.7 | on/on/on; on/on/on | 6.4; 6 |
| stress | classic | 1 | 54.0 / 61.0 | 47.6 / 56.5 | -6.4 | 66.6 / 66.7 -> 50.0 / 66.7 | on/on/on; on/on/on | 6.5; 6.2 |
| stress | classic | 0.25 | 51.7 / 56.9 | 45.1 / 52.7 | -6.6 | 83.3 / 83.4 -> 66.7 / 83.3 | on/on/on; on/on/on | 6.4; 6.2 |
| stress | flat | 1 | 52.6 / 60.4 | 51.9 / 62.4 | -0.7 | 50.0 / 66.7 -> 50.0 / 66.7 | on/on/on; on/on/on | 6.4; 7 |
| stress | flat | 0.25 | 40.1 / 44.0 | 39.0 / 44.1 | -1.1 | 66.6 / 66.7 -> 66.6 / 66.7 | on/on/on; on/on/on | 6.1; 6.8 |

* (Section 11.5 corrects three of the bullets below: rotation 1 was not
  measured here and misses at zoom 1; colossus zoom 1 meets only
  depending on the load; the memory figure holds for one view only.)
* **Classic, 5x, rotation 0: every row meets** (busy 26.9 / 27.6 ms at zoom 1 /
  0.25, was 31.9 / 33.2; stress 38.5 / 35.8, was 41.3 / 42.0; colossus
  27.2 / 26.7, was 24.5 / 32.4). Colossus at zoom 1 runs with the crowd at
  full detail on the branch (low detail off in 5 of 6 runs: the frames are
  fast enough that the automatic mode turns it off), so its main-thread
  figure is higher than main's, which drew the low-detail crowd.
* **Flat**: the code is unchanged but for `X.shade`; its rows moved by
  -5.6 to +5.1 ms (stress), -0.3 (busy): that spread is the noise of this
  machine under load for the stress rows, and it bounds what the classic
  figures can claim.
* **6x: classic busy 34.1 / 34.7 ms (was 40.1 / 41.6), stress 47.6 /
  45.1 (was 54.0 / 51.7)**: still over 30 and 45, at the level of the
  flat skin (busy flat at 6x: 33.6 / 38.3). There is no margin at 6x in
  either skin.
* The stretch goal (classic busy zoom 1 <= 25 ms at 5x) is not met: 26.9.
* Memory: the ride layers hold 2.3 MB (16 canvases), the support sprites
  about one more 4 MB atlas page at zoom 1; the sprite cache read 24 MB
  at zoom 1 and 40 MB at zoom 2 in both builds (budget 192).
* Not measured here: the classic shell, rotation 1, the 2x / 8x speeds,
  goldspire, hitches, software raster (`--no-gpu`) and a real low-end
  laptop.

### 11.4 What is left

* **The moving parts of rides that move**: about 10 of the 16 rides in view
  record and paint every frame in a busy park. Their record (A's painter
  queue over the whole model) and their paint are each 2 to 3 ms of a
  profiled frame. Cheaper would be fewer canvas calls per ride (the
  painter queue's static items drawn again in front of moving ones, the
  overlay fills), or a lower rate for them while low detail is on
  (tried: 1 ms at 5x for visibly stepped motion; not kept).
* **The coaster cars**: about 27 cars a busy frame, 2.7 ms of vectors
  (faces with outline strokes); only 6 % of cars stand still from one
  frame to the next, so caching them does not pay.
* **The rest is shared with the flat skin**: about 3,400 blits a frame
  (13 ms of a profiled frame in `drawImage` alone) and the browser's own
  raster recording, which section 10.3 describes. 6x needs work there.

### 11.5 Review round: what the verifiers found, fixed and measured again

Two verifiers re-measured the branch and read the code. Their findings,
and what was done about each:

| Finding | Root cause | Status |
| --- | --- | --- |
| Support tallies undercounted after a support sprite's first draw (a tile with three bents counted 3, then 1 a draw) | The cached draw added 1 per kind of post, not the recorded count | Fixed: `tally(k, n)`; `tools/ui-rides-visual.mjs` now draws the half-loop bents cold and warm, in flat and in classic, and asks for equal counts (it fails on the old code: classic 6/3) |
| The simulator's strut ends square in the branch, round in main (zoom 2) | `G.line` and the ride art never set `lineCap` / `lineJoin`, so the moving parts took whatever the drawer before them left; main drew a ride round-ended in one strip or rotation and square-ended in another, and a ride layer kept whatever its first strip found | Fixed: the ANIM pass sets butt caps and round joins (the state of almost every ride strip in main: a probe of the busy park found it in all but 1 of about 2,300 strips; the coaster cars leave it). Round caps, which sprites get, were tried and matched main worse: 583 pixels off by more than 80 over the eight zoom-2 shots against 165. So where main happened to draw round (the simulator at zoom 2 rotation 0) the picture still differs from main; it no longer depends on the drawer before it |
| Ride layers not counted against the 192 MB budget, never released, and `rideLayerStats` counting every canvas ever made (66 / 10 MB after a load) | Layers live with their ride's record in a WeakMap: nothing saw one go | Fixed: a layer not drawn for 300 frames gives its canvas back (as do all on a map reset or a skin switch); live bytes are declared with `G.sprites.reserve('classic.rideLayers')`; the stats count live canvases. Tour of the busy park (every ride at zoom 1, then zoom 2): 18 layers / 3.6 MB at zoom 1, 15 / 6.7 MB at zoom 2 (sprite cache 167 MB plus 16 MB declared outside the atlas, terrain included: inside 192), 1 / 0.4 MB 400 frames later in one view |
| `perf-lowend --profile` gave impossible per-frame figures (615 render ms a frame) | The profiler ran through the load gate's wait (up to 120 s) and the pre-roll, and its whole time was divided by the window's frames | Fixed: the gate and pre-roll run before the profiler starts; a profile much longer than its window is flagged |
| `classic-flatfill` scores rise slightly (swinging ship +0.0014, inverted coaster +0.0006 with a new 97 px region at zoom 1 rotation 3) | Not a visible change: the support sprite (inverted coaster) and the ride layer (ship) composite antialiased edges once more, and pixels move by 1 to 12 units of a channel (a full render of the inverted coaster at zoom 1 rotation 3, main against branch: 4,562 pixels differ, by at most 12). Two neighbouring regions that were just over the tolerance of 40 now fall inside it and join (ship: 84 + 49 -> 137; inverted coaster: a hanging column). Switching the lever off brings each score back exactly | Not changed: an exception for the owner to accept. Over all 277 entities: 257 the same, 8 higher, 12 lower, sum 16.4334 -> 16.4350 |
| "Every classic row meets" holds only for rotation 0 | Rotation 1 was not measured | Measured below; rotation 1 at zoom 1 still misses |
| Busy zoom 1 rises by about 4 ms over minutes of play | Not the renderer: the moving entities in view (guests, staff, trains) grow from 2,540 to 3,170 in 150 s of the busy park at 1x while the guest total grows 5 %, in both builds | Measured below with a 90 s pre-roll; misses by 1.6 ms |
| Colossus zoom 1 can miss | Low detail arms only when the averaged frame interval is over 36 ms; frames at 33 ms with 30 ms of main-thread work leave it off and draw the full crowd | Documented; thresholds unchanged |

Results again, `node tools/perf-lowend.mjs --only steady --no-full
--shells modern`, GPU raster, 1920 x 1080, DPR 1, main's release page
(`edc2f49`) and this branch's (the source of the build commit) in turns,
two passes (main, branch; then branch, main), 3 runs each, so 6 runs a
cell. 2026-12-03, load average 5.6 to 9.0 at the windows (one flat
colossus window at 19.4). Main-thread ms per frame, median / p95; the
level moves with the load (main's busy zoom 1 read 31.9 in section 11.3
and 34.3 here), so read the change, not the level.

Classic, 5x (targets: busy and colossus median <= 30, stress <= 45):

| Scene | Zoom | Rot | main | branch | Change |
| --- | --- | --- | --- | --- | --- |
| busy | 1 | 0 | 34.3 / 40.9 | 28.6 / 36.0 | -5.7 |
| busy | 1 | 1 | 41.2 / 49.1 | **33.5** / 40.9 | -7.7 (MISS) |
| busy | 0.25 | 0 | 34.8 / 40.7 | 27.5 / 31.9 | -7.3 |
| busy | 0.25 | 1 | 37.4 / 42.2 | 28.7 / 33.1 | -8.7 |
| stress | 1 | 0 | 43.1 / 48.1 | 39.8 / 44.6 | -3.3 |
| stress | 1 | 1 | 52.9 / 61.8 | **45.5** / 54.5 | -7.4 (MISS by 0.5) |
| stress | 0.25 | 0 | 44.0 / 51.6 | 37.1 / 43.5 | -6.9 |
| stress | 0.25 | 1 | 47.1 / 51.7 | 43.4 / 48.0 | -3.7 |
| colossus | 1 | 0 | 24.9 / 31.5 | 25.1 / 31.7 | +0.2 (low detail off in 2 of 6 branch runs: 26.9 and 28.3 with the full crowd) |
| colossus | 1 | 1 | 28.6 / 35.4 | 25.5 / 32.3 | -3.1 |
| colossus | 0.25 | 0 | 33.5 / 39.6 | **30.8** / 35.6 | -2.7 (MISS by 0.8; load up to 8.8) |
| colossus | 0.25 | 1 | 34.1 / 38.5 | 29.6 / 34.3 | -4.5 |

Flat, 5x, rotation 0 (the first flat pass of the second round ran while a
probe of mine loaded the machine; it was dropped and run again):

| Scene | Zoom | main | branch | Change |
| --- | --- | --- | --- | --- |
| busy | 1 | 25.1 / 30.2 | 28.8 / 34.7 | +3.7: low detail was off in 3 of the branch's 6 runs (28.8, 31.8, 34.6 with the full crowd); with it on, 24.8 to 25.8 against main's 23.8 to 25.5 |
| busy | 0.25 | 24.6 / 28.6 | 24.6 / 30.3 | 0.0 |
| stress | 1 | 37.1 / 41.0 | 36.0 / 42.6 | -1.1 |
| stress | 0.25 | 32.7 / 37.2 | 32.6 / 39.6 | -0.1 |
| colossus | 1 | 23.2 / 30.8 | 23.5 / 31.3 | +0.3 |
| colossus | 0.25 | 25.4 / 30.6 | 25.0 / 30.1 | -0.4 |

Sustained play: busy, classic, zoom 1, rotation 0, after a 90 s pre-roll
at 1x (two passes in turns, 2 runs each): main 37.8 / 43.9, branch 31.6 /
35.4. The branch is 6 ms cheaper but misses 30 by 1.6 once the crowd in
view has grown.

6x, one alternated pass (branch, then main; main's pass ran at load up to
14.3, and the flat rows, whose code is the same, moved by -0.3 to +8.1, so
these are rough):

| Scene | Art | Zoom | main | branch |
| --- | --- | --- | --- | --- |
| busy | classic | 1 | 44.8 | 34.0 |
| busy | classic | 0.25 | 47.1 | 34.8 |
| stress | classic | 1 | 53.0 | 51.3 |
| stress | classic | 0.25 | 52.7 | 48.1 |
| busy | flat | 1 | 34.9 | 36.3 |
| busy | flat | 0.25 | 32.0 | 40.1 |

UI cases in use, classic, 5x (`--only ui --skins classic`, two alternated
passes, main-thread median, main -> branch): the ride list (modern shell)
32.1 / 37.5 -> 29.7 / 28.3, now within 30; the ride list and finance
windows in the classic shell 34.6-36.9 -> 28.6-30.0, within; the coaster
design following the pointer 41.2 / 39.7 -> 34.8 / 33.3 and hovering
without a tool 38.6 / 39.0 -> 32.7 / 38.1 still miss; input p95 80-90 ->
73-86 ms, still a miss.

What rotation 1 costs (a profile of busy, classic, zoom 1, 5x, branch:
render 33.0 ms a frame at rotation 0, 39.4 at rotation 1; flat at
rotation 1: 28.0): the rides' moving parts 7.6 against 5.0 ms (the
rides in that view cost more to record and paint; the number of records
a frame is about the same, 3.3 to 5 at 60 Hz in both rotations), painting their layers 4.6 against 2.9,
`drawImage` 14.4 against 12.5, fills 1,469 against 898 a frame. The sprite
atlas also compacts all the time in the classic skin, in both builds
(about 30 compactions and 350,000 to 520,000 sprite copies in 40 s of the
busy park; flat: 1 to 4), because the crowd keeps making new sprites;
switching compaction off changed nothing measurable at 5x (busy zoom 1
rotation 0 / 1: 28.4 / 33.9 against 28.1 / 34.3), so it is not where the
time goes. Rotation 1 at zoom 1 is the next thing to work on, starting at
the moving parts.

Checks of this round: `node tools/baseline.mjs --diff release -j 6`, 0
deterministic deltas; pixel-compare flat 32 of 32 shots identical (zooms
2 / 1 / 0.5 / 0.25, rotations 0-3, ticks 0 / 37); classic: the same as
before this round (antialiasing, and the strut ends above); skin-coverage
ok; ui-perf all checks passed; `node test/run.mjs -j 6` 90 passed; the
release build 2,787,715 bytes.
