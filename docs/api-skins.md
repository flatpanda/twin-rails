# Skins: API

The look of the game has two independent axes, both switched at run time
without a reload and kept in the player's preferences:

| Axis | Module | Skins that ship | Preference | Event |
| --- | --- | --- | --- | --- |
| World art: how the park itself is drawn | `G.skins` (`src/72-skins.ui.js`) | `flat` (the game's own low-poly art, the default), `classic` (Lift Hill Tycoon's pixel art) | `skin.art` | `skinChanged` (id, previous) |
| Shell: windows, toolbar, icons, charts, title logo, UI click | `G.shellSkin` (`src/79-shell-skin.ui.js`) | `modern` (`src/style.css`, the default), `classic` (A's bevelled chrome) | `skin.shell` | `shellSkin` (id) |

Neither axis touches the sim: both live in `.ui.js` files, which the sim
layer never loads (the load check of `test/run.mjs`), so a save made in
one look loads and plays the same in any other. The design is `docs/fusion/PLAN.md` sections
4.1 to 4.3; `ARCHITECTURE.md` sections 8.12 and 10.8 are the short form.

## 1. Presets (the options window)

Game menu, tab Options, group Look / 外观 (`src/86-syswin.ui.js`):

| Row | Values | Does |
| --- | --- | --- |
| Style / 风格 | Classic / 经典, Modern / 现代, Mixed / 混搭 | a pair of skins |
| World art / 世界画风 | every registered art skin | `G.skins.set(id)` |
| Windows and toolbar / 窗口与工具栏 | every registered shell skin | `G.shellSkin.set(id)` |

```js
G.ui.setSkinPreset('classic')   // classic art + classic shell
G.ui.setSkinPreset('modern')    // flat art + modern shell (a first start)
G.ui.setSkinPreset('mixed')     // from a pure preset: classic art inside the modern shell
G.ui.skinPreset()               // 'classic' | 'modern' | 'mixed' (any other pair reads as mixed)
```

`setSkinPreset` switches the world first, then the shell, because the
shell switch rebuilds every window and they then show both. The browser
tools take the preset as `--skin classic|modern|mixed` (`tools/shot.mjs`,
`tools/check.mjs`, env `SHOT_SKIN`).

## 2. Art skins (`G.skins`)

A skin is a record of tables. A table is named by its dotted path and
holds builders by id:

| Table | Entries (who draws them) |
| --- | --- |
| `palette` | `{name: '#rrggbb'}`, the shared colours `G.gfx.PAL` hands out |
| `terrain` | `paintTile(ctx, rot, x, y, opt, k, mm)`, `background {top, bottom}`, `light`, `relief`, `skirt`, `grass {paint}` (`71-render.ui.js`) |
| `terrain.surfaces`, `terrain.edges` | `{[id]: {color, alt, checker, check, deco}}`, `{[id]: {color}}` |
| `terrain.water` | `{animated, frames, periodMs, alpha, paint(ctx, o), cols}` |
| `terrain.fence`, `terrain.deco` | the park fence `{sprite(view, vd, dh), height}`; decorations a surface names |
| `path` | `tile`, `slope`, `railing`, `item`, `litter` (sprite specs); `earth`, `pillar`, `pit`, `mouths` (`32-paths.ui.js`) |
| `hut` | `entrance`, `parkEntrance` (sprite specs), `foundation` |
| `scenery` | `{[sceneryId]: {r, hz, sym, vars, draw(pen, o, ctx)}}` |
| `flat`, `shop` | `{[typeId]: {base, anim, front, platform, fence}}` (the `G.rides.gfx.register` shape) |
| `track.families`, `track.station`, `track.supports` | one painter per track family; station records by style; columns, screws, waterfalls, cameras, portals (`46-track.ui.js`) |
| `car` | `{[shapeId]: shape record, optionally draw(view, ctx, lx, ly, d)}` |
| `peep` | `{add, sprite, draw}`, the `G.peepGfx` contract |
| `fx` | `rain`, `tint`, `flash`, `splash`, `drips`, `fumes`, `impact`, `smoke` |
| `minimap` | `{surf: [[r, g, b] by surface id], water, deep, path, ...}` |

Besides the tables a record has `label` (an i18n key, default
`skin.art.<id>`), `fallback` (the skin whose builder stands in for a
missing one, `'flat'` for `classic`) and `post` (finishes, below).

```js
G.skins.register(id, def)        // register, or merge def table by table into a skin already there; returns the record
G.skins.set(id[, {keep}])        // switch; false for an unknown id; stores 'skin.art' unless keep
G.skins.resolve(table, id)       // active skin's own -> fallback's (with the active finishes) -> table placeholder
G.skins.source(table, id)        // 'native' | 'fallback' | 'placeholder' | null
G.skins.table(skinId, table)     // the table object, created when missing (registration only: clears the cache)
G.skins.placeholder(table, b)    // the missing-art builder of a table (magenta)
G.skins.definePost(name, fn)     // a finish: fn(builder, {table, id, skin, from, cfg}) -> builder | null
G.skins.touch()                  // entries were added or replaced: resolve answers again
G.skins.version()                // bumped whenever a resolve answer may have changed
G.skins.get(id)  G.skins.ids()  G.skins.id()  G.skins.current()  G.skins.TABLES
```

Rules for drawing code:

- Ask `G.skins.resolve(table, id)`; never read a table directly. The
  answers are cached until the skin or a table changes.
- The registration calls of the drawing modules (`G.rides.gfx.register`,
  scenery `ART`, `T.ui.defineShape`, `T.ui.defineStation`, families) keep
  working: they write into the `flat` tables.
- Builders are pure: no writes to shared state. Art that shows text keys
  its sprite on the text (the park gate on the park's name).
- A switch refills `G.gfx.PAL`, empties the sprite cache and the terrain
  cells, sets `G.sprites.prefix` to `'<id>:'` and then emits
  `skinChanged`. A module that keeps sprite handles drops them on that
  event. The budgeted rasteriser rebuilds what is on screen over a few
  frames, as after a rotation.
- A finish may give a record it serves from the fallback a
  `finish(spec) -> spec`. Code that turns such a record into a sprite spec
  applies it (scenery pieces and thumbnails, flat-ride and shop sprites
  and previews).

## 3. The classic art skin (`G.classic`)

`src/74-classic-core.ui.js` registers `classic` with `fallback: 'flat'`
and the `pixelise` finish, so every id is drawable before native art
exists. At v1.0, `node tools/skin-coverage.mjs --node-only` counts 342
ids: classic draws 278 natively and takes 64 from flat (35 palette
colours, 10 minimap colours, 8 weather effects, 4 trackside supports, 2
terrain entries, 2 decorations, 2 path entries, 1 hut entry); every ride,
shop, scenery piece, car, track family and person is native. Lifted
blocks carry the header
`// Adapted from Lift Hill Tycoon (MIT), src/<file>:<lines>`.

The toolkit (`G.classic`), A's pixel code made to run on this game's
sprites:

| Group | Members |
| --- | --- |
| colour | `rgb pk pkc unpk mix hex tone RF ramp dk DKF PAL PAL_HEX PAL_IDX pcol` (A's 32-colour palette, hue-shifted 8-step ramps) |
| noise | `hn hash32 rng BY2 sh h2 vnoise` (hash and value noise, never the sim RNG) |
| raster | `Buf opq outline epx up2 snapOutline crop canvasOf stampBuf stampStats mkSpr shadow Iso` |
| finish | `paletteList quantiser quantColor quantise snapAlpha pixeliseBuf POST kOf pixelise pixeliseMake pixeliseFinish` |
| sprites | `spec({img, ax, ay, scale})` turns an A sprite (a bitmap at 2 px per L-px) into a sprite spec; `specOf(buf, ax, ay)` |
| skin | `skin`: the record the registry holds; native art goes into its tables |

The pixelise finish wraps the spec-returning `path` and `hut` builders
and gives `scenery`, `flat` and `shop` records a `finish`. It leaves
colours, terrain painters, per-frame parts (ride arms, cars, fx), people
and every table in `cfg.skip` (`track`: thin rails alias) alone.

Native art, one file per area:

| File | Tables | Public helpers |
| --- | --- | --- |
| `75-classic-terrain` | `terrain.*`, `minimap` | `G.classic.terrain` (`stats()`, recipes, `surfColor`) |
| `75-classic-peeps` | `peep` | `G.classic.peeps` (`stats()`, `count()`, `clear()`, `COSTUMES`), `G.classic.riderHead` |
| `76-classic-scenery` | `scenery` (A's trees, objects, walls), ownership colours | `G.classic.scenKit`, `G.classic.scenery` |
| `76-classic-themes` | `scenery`: the 65 pieces A never had, in A's manner | |
| `76a-classic-paths` | `path.tile`, `path.slope`, `path.railing` | `G.classic.paths` |
| `76a-classic-items` | the rest of `path`: furniture, litter, cuttings, posts | `G.classic.items` |
| `77-classic-rides` | `flat`, `shop`, `hut` (A's ride-art context on the fused pen) | `G.classic.rides` |
| `77-classic-track` | `track.families`, `track.station`, `track.supports`, `car` | |

People are drawn at A's pixel scale only at zoom 1 and above; below 0.75
device px per L-px the flat LOD sprites stand in, which bounds the
sprite cache (`docs/fusion-ports.md` `a-peeps-pixel`).

## 4. Shell skins (`G.shellSkin`)

Every colour, radius and shadow of `src/style.css` and of the module
stylesheets is a token in `:root`; rules only read tokens
(`test/shell-skin.test.mjs`). A shell skin overrides tokens and, where its
structure differs, rules, all scoped under `html[data-skin=<id>]`.

```js
G.shellSkin.register(id, {
  label,       // i18n key, default 'skin.shell.<id>'
  css,         // stylesheet text, every rule scoped under html[data-skin=<id>]
  icons,       // {set: 'stroke24' | 'color20' | ..., svg: {name: markup}, alias: {stroke24Name: name}, viewBox, stroke}
  chart,       // W.chart palette {bg, ink, grid, axis, tipBg, tipInk, series, muted, year, rule, dot}; gaps from modern
  window,      // {accent: 'title' | 'stripe' | 'none'}: how a window's kind colour shows
  hud,         // 'classic' | 'modern': class hud-<hud> on #hud
  logo,        // SVG markup of the title logo
  font,        // {family, size, sizeZh} -> --font, --font-size
  sounds,      // {'ui.click': fn(ac, dest, t, opts)}: played by G.audio.play in place of the registered synth
})
G.shellSkin.set(id[, {persist, force}])  // unknown -> modern; returns the id now active
G.shellSkin.get(id)  list()  each(fn)  id()  def()  chart()  seriesColor(c, i)  logo()  hud()  sound(name)
```

`set` swaps the text of `<style id="skin">`, sets `html[data-skin]` and
`html[data-win-accent]`, switches the icon set and calls `UI.reskin()`,
which rebuilds every window, the HUD and the title (event `uiRebuild`) and
measures the safe areas again; then it stores `skin.shell` (unless
`persist: false`) and emits `shellSkin`.

A window def's `accent` colour, else `UI.accentOf(def.id)` from
`UI.accents` (per window kind), sets `--wc --wc-hi --wc-lo --wb --wb-hi
--wb-lo --wbtn --wtab` and `data-accent` on the window
(`UI.shade` / `UI.mix`, after A's window shading). An icon name the active
set lacks falls back to `stroke24`, through the alias table.

`src/79a-classic-shell.ui.js` registers `classic`: A's bevelled chrome,
the full-colour `color20` icon set (A's icons, new ones in its manner for
the names A never had, an alias table from the stroke24 names), A's dark
chart palette, the classic HUD layout (a 40 px row of toolbar groups, a
full-width status strip), the title logo and A's click.

## 5. Adding a skin

1. Art: `G.skins.register('mine', {label: 'skin.art.mine', fallback:
   'flat', palette: {...}, terrain: {...}})` from a `.ui.js` file between
   `72` and `79`, plus the label in `G.i18n.add` in both languages. Fill
   tables as you go; everything else is served by `flat`. Add a finish
   with `G.skins.definePost` if inherited art should change too.
2. Shell: `G.shellSkin.register('mine', {css, icons, chart, ...})`, the
   label `skin.shell.mine` in both languages. Scope every rule.
3. Both appear in the options rows at once; a pair that is not one of the
   two presets reads as Mixed.
4. Run `node tools/skin-coverage.mjs` (`SKC_SKINS=flat,mine`), the window
   matrix `tools/ui-matrix.mjs` and `tools/skin-switch.mjs`.

## 6. Checks and tools

| Check | What it holds |
| --- | --- |
| `test/skins.test.mjs` | the registry: resolve order, placeholders, finishes, the answer cache, switch, palette, prefix, `skinChanged`, the stored choice |
| `test/skins-classic.test.mjs`, `test/skins-classic-rides.test.mjs` | every catalogue id resolves in classic |
| `test/classic-{core,terrain,peeps,scenery,themes,track,shell}.test.mjs` | the classic files, headless |
| `test/shell-skin.test.mjs` | tokens only in rules, scoping, register and set |
| `tools/skin-coverage.mjs` | every id of every catalogue drawn in every art skin, 4 rotations, zoom 1 and 2, no magenta; every icon name in both sets; contact sheets in `.tmp/skc` |
| `tools/skin-switch.mjs` | a probe skin switched in and out in one page: a new picture with no magenta, caches rebuilt, pixel-identical after switching back |
| `tools/skin-shots.mjs` | 130 pictures per skin (`SKS_SKIN=classic`) |
| `tools/ui-matrix.mjs` | 2 art x 2 shell x en / zh x 3 sizes x every window: nothing clipped |
| `tools/ui-skin-options.mjs`, `tools/ui-classic-*.mjs` | the options rows and each classic area in the browser |

Performance of `classic` against `flat` is in `docs/fusion-ports.md`
(`k-skin-perf`, `s5-v-perf`): +8 % to +15 % of draw time at zoom 1.

## 7. The 3D view (dev only)

`src/78-view3d.ui.js` (`G.view3d`) is the WebGL2 spike of
`docs/fusion/PLAN.md` 4.5: terrain chunks, water and every element and
entity as a coloured box over the unchanged sim, with picking into the
`G.pick` handlers. It is in `DEV_ONLY` of `build.mjs`, so the release
build does not carry it; in a dev build it shows only when the hidden
preference `dev.view3d` is true (`G.view3d.on()` from the console).
Frame: GL x = map x, GL y = zu / 5, GL z = map y. Checks:
`test/view3d.test.mjs`, `tools/ui-view3d.mjs` (a dev build:
`node tools/check.mjs --dev --only ui-view3d`). A real 3D viewer is the
optional stage 6 of the plan and is not started.
