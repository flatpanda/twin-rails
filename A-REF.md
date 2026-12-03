# Reference game A: Lift Hill Tycoon

This repository started from Skyrail Park Tycoon (game B) and borrows play,
content and art from a second original game, Lift Hill Tycoon (game A).
A lives read-only at `<lift-hill-tycoon>`
and is MIT-licensed (licence text and attribution in `LICENSES.md`). A is
never copied into this repository as a tree: gameplay ports are
re-implementations in this game's units (`docs/fusion/PLAN.md` section
2.4, recorded row by row in `docs/fusion-ports.md`), and only the specific
code a skin track lifts in stage 4 is brought in, each file or block with
the header comment
`// Adapted from Lift Hill Tycoon (MIT), src/<file>:<lines>`.
The table below lists which A files are reference for which fused modules,
collected from the per-item sources in `docs/fusion/PLAN.md` sections 3
and 4.

| A file | Reference for (fused module, plan track) |
|---|---|
| `src/00_core.js` | money units only (2.4 conversions) |
| `src/01_i18n.js` | CJK auto-spacing in `G.t` (`src/01-i18n.js`, P-SHELL) |
| `src/02_data.js` | flat-ride data (`src/43-flatrides-more.js`, G-FLAT); breakdown kinds (`src/40-rides.js`, `src/47-trains.js`, G-RIDECORE); guest thoughts (`src/50-guests.js`, G-GUESTS); track-feature research (`src/60-research.js`, G-ECON); awards (`src/66-awards.js`, G-ECON); coaster types (`src/49-tracktypes-more.js`, G-COASTERS); scenery themes (`src/37-scenery-more.js`, P-SCENERY) |
| `src/02b_strings.js` | A's own display names, read only to avoid them (names are chosen fresh, 2.4) |
| `src/03_world.js` | grass growth (`src/14-grass.js`, G-STAFF) |
| `src/04_render.js` | animated water, park fence, built height marks (`src/71-render.ui.js`, P-WORLD); Classic terrain (`src/75-classic-terrain.ui.js`, K-CL-TERRAIN) |
| `src/05_sprites.js` | tree species (`src/37-scenery-more.js`, P-SCENERY); palette, ramps, outline/EPX pixelise (`src/74-classic-core.ui.js`, K-CLASSIC-CORE) |
| `src/06_ui.js` | window colour shading `U.shade/U.mix` (`src/80-ui.ui.js`, K-SHELL-SEAM); Classic shell (`src/79a-classic-shell.ui.js`, K-CL-SHELL) |
| `src/08_mapgen.js` | canyon, desert, valley map styles (`src/17-mapgen.js`, G-WORLD) |
| `src/11_trackdefs.js` | booster flag, rating requirements, stand-up coaster (`src/46-track.js`, `src/47-trains.js`, `src/49-tracktypes-more.js`, G-RIDECORE, G-COASTERS) |
| `src/12_physics.js` | substeps, chain acceleration, brake profile, rating inputs, swing, chairlift cable (`src/47-trains.js`, G-RIDECORE, G-COASTERS) |
| `src/13_rides.js` | breakdown pick weights, brake-failure risk, duplicate-type price penalty (`src/40-rides.js`, G-RIDECORE) |
| `src/14_rideart.js` | shape reference for new flat-ride art (`src/43-flatrides-more.ui.js`, G-FLAT); Classic rides (`src/77-classic-rides.ui.js`, K-CL-RIDES) |
| `src/15_track.js`, `src/16_vehicles.js` | go-kart races (`src/47-trains.js`, G-KARTS); Classic track and cars (`src/77-classic-track.ui.js`, K-CL-TRACK) |
| `src/17_scenery.js` | wall styles (`src/37-scenery-more.js`, P-SCENERY); Classic scenery (`src/76-classic-scenery.ui.js`, K-CL-SCENERY) |
| `src/20_guests.js` | dirt vandalism, vomit sight (`src/50-guests.js`, G-GUESTS); Classic peeps (`src/75-classic-peeps.ui.js`, K-CL-PEOPLE) |
| `src/21_staff.js` | mowing speed (`src/55-staff.js`, G-STAFF) |
| `src/24_parkgen.js` | parkgen flaws and garden fill (`src/68-parkgen.js`, G-WORLD) |
| `src/25_shell.js` | save thumbnails (`src/86-syswin.ui.js`, `src/25-save.js`, P-SHELL) |
| `src/26_audio.js` | the waltz as a tenth tune (`src/92-sound.ui.js`, P-AUDIO) |
| `src/style.css` | Classic shell chrome (`src/79a-classic-shell.ui.js`, K-CL-SHELL) |
| `tests/originality_scan.mjs` | `test/originality.test.mjs` (F-SETUP) |
| `tests/data_validate.mjs` | `test/content-validate.test.mjs` (F-SETUP) |
