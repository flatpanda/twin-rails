# Terrain tools, scenery, map generators: API

Files: `src/16-mapgen.js`, `src/17-mapgen.js`, `src/30-terrain.js` (+ `.ui.js`), `src/36-scenery.js` (+ `.ui.js`).
Tests: `test/terrain.test.mjs`, `test/scenery.test.mjs`, `test/world-art.test.mjs`; browser: `tools/ui-world.mjs`. All actions follow the engine convention
`fn(args, opts) -> {ok, cost, err, ...}` with `opts.test` / `opts.free`; they also take
`opts.ignoreOwnership` (scenario setup on land outside the park).

## 1. G.terrain (state: `G.state.terrain = { landPrice }`)

| Call | Args | Result extras | Category |
| --- | --- | --- | --- |
| `T.adjust` | `{x, y, size = 1, corner?, delta, mode?}` | `tiles: [{x, y, base, slope}]`, `steps`, `flood`, `stopped?` | landscaping |
| `T.level` | `{x, y, size = 1, z?, mode?}` | `tiles`, `steps`, `z`, `flood`, `stopped?` | landscaping |
| `T.setWater` | `{x, y, size = 1, delta}` or `{..., level}` | `tiles: [{x, y, level}]`, `level`, `from` | landscaping |
| `T.paint` | brush `{x, y, size}` or rect `{x0, y0, x1, y1}`, plus `surface?`, `edge?` | `tiles`, `changed` | landscaping |
| `T.buyLand` | rect or brush, `mode?: 'rights'` | `tiles`, `changed`, `first`, `last`, `mode?` | land |
| `T.clear` | rect or brush, `cats = ['scenery']`, `items?` | `list: [{x, y, el, item?}]`, `count`, `parts` | landscaping |

`T.PRICE = { step: 200, water: 300, surface: 200, edge: 150, land: 9000 }` (cents): `step` per corner
per land step, `water` per tile per 2 zu, `land` per tile unless the scenario sets
**`scenario.landPrice`** (cents). `T.landPrice()`, `T.brushRect(x, y, size)`, `T.MAX_BRUSH` (5),
`T.MAX_FLOOD` (256). At these prices levelling a rough 5 x 5 ride site with graded surroundings
costs $70 to $300 on the scenario maps (median; 0.6 to 2.6 % of the starting cash).

* `adjust`: `delta` = signed land steps. Without `corner` the brush moves: the lowest corners of
  the area go up one step (the highest go down), so a sloped area first becomes flat. With
  `corner` (0..3) that corner of tile `(x, y)` moves.
* Neighbour policy. Corners of different tiles at the same lattice point and the same height are
  *welded*. `mode: 'sharp'` (default): a tile brush changes only its own tiles (cliffs at the
  border); a single corner takes its welded corners along, nothing else. `mode: 'hill'`: whatever
  would end up more than one step from a moved corner is dragged along through welds, so no new
  cliff appears; existing cliffs stay. `level` flattens the brush at `z` (default: lowest corner of
  `(x, y)`), with `mode: 'hill'` grading the surroundings.
* **Sharp operations are all or nothing**: if any tile that would change is not owned
  (`err.notOwned`), supports an element (`err.terrainSupports`), would hit one (`err.obstructed`)
  or leaves the height range (`err.tooHigh` / `err.tooLow`), the action fails and names the tile in
  `x, y`. **Hill operations stop at such tiles instead**: they stay as they are (a cliff forms
  beside them), the rest moves, and the result lists them as `stopped: [{x, y, err}]`. A hill
  operation fails, with the reason of the first such tile, only when nothing at all can move.
* **Water never stands above its surroundings.** An edge of a water tile is closed where the ground
  on either side of it is at least as high as the water, or where the neighbour holds water at
  least as high; the map edge is closed.
  * `setWater` with `delta > 0` (or a higher `level`): the highest water in the brush rises by 2 zu
    per unit (a dry brush is filled to 1 zu above its lowest ground), and the water floods every
    tile it reaches across open edges, also outside the brush (a pond in a hollow with sloping
    shores, a whole lake). More than `MAX_FLOOD` dry tiles: `terrain.err.spill` (no hollow here, or
    the pond is full to its banks).
  * `delta < 0` (or a lower `level`, 0 drains): the whole connected body of water at that level
    falls, whatever part of it the brush covers.
  * A body that reaches land the park does not own cannot be changed (`terrain.err.waterBeyond`,
    `x, y` = the foreign tile): cut it off with a bank of raised land first. Water that would
    drown an element is refused there (`err.obstructed`). Nothing to change: `terrain.err.nothing`.
  * **What stands in water is not in its way.** Scenery for which `G.scenery.floats(el)` holds (lily
    pads, reeds, lake jets) rises and falls with the water, and land dug or raised under such
    pieces takes them along instead of refusing; such tiles carry `floats: true` in the result.
    After every land or water action the terrain module calls `G.scenery.settle(tiles)`.
  * Land that is dug beside or under water lets it in: `adjust` / `level` return the tiles that
    will be flooded as `flood: [{x, y, level}]` (free of charge) and fail with `terrain.err.breach`
    when the water would pour out across more than `MAX_FLOOD` dry tiles. Land raised out of
    water leaves no hidden water level behind.
* `paint` skips tiles the park does not own; repainting the same thing is ok with cost 0.
* `buyLand` buys every `OWN_FOR_SALE` tile in the area (`terrain.err.notForSale`, `terrain.err.owned`,
  `terrain.err.rightsNotLand` where only rights are for sale). With `mode: 'rights'` it buys the
  construction rights for sale instead (`OWN_RIGHTS_SALE` -> `OWN_RIGHTS`) at `T.rightsPrice()` a tile,
  a flat price that does not raise the price of land (`terrain.err.rightsNotForSale`,
  `terrain.err.landNotRights`); the result then has `mode: 'rights'`. The scenario rule `noLand`
  blocks both.
* Construction rights (mg-rights, after Lift Hill Tycoon): the park may build on rights land what
  lies wholly under the ground or starts more than one land step above it (track, paths, bridges,
  tunnels), nothing on the ground, and may not landscape, paint or flood it (`err.rightsOnly`, see
  `M.checkFree` / `M.canBuildAt` in ARCHITECTURE.md). Paths over rights land are part of the park
  for guests and staff (`M.inPark`). `T.rightsPrice()` (`scenario.rightsPrice`, else 40 % of the base
  land price), `T.forSale()` -> `{land, rights}`, `T.offerRights({seed, min = 30, max = 90})` puts
  strips of rights up for sale beside the park on land nobody sells (setup code). State:
  `state.terrain.rightsPrice`, `rightsBought` (module version 2; older saves have no rights land).
* `clear` (bulldozer) calls `G.map.demolish(x, y, el, {test})` for every element whose type has a
  `remove` hook and whose category is in `cats` (`'scenery'`, `'path'`: footpaths and queue lines
  with whatever stands on them), then demolishes with `{free: true}` and books the summed cost
  once. `items: true` also removes the benches, bins and lamps of paths that stay
  (`G.paths.removeItem`). What may not be removed (the park gate, things on foreign land) is
  skipped. `parts` counts the pieces per category (`{scenery, path, item}`); nothing chosen:
  `terrain.err.noKind`. **To make your elements bulldozable, register the type with a `remove`
  hook** that honours `opts.test` and `opts.free`; parts sharing `el.id` are handled once.

UI: toolbar group `build`, ids `terrain.land` (10), `terrain.water` (11), `terrain.paint` (12),
`terrain.buy` (13), `terrain.clear` (14); shortcuts `L` (land) and `B` (bulldozer).
`G.terrain.ui.activate(name)` / `toggle(name)` with name `land | water | paint | buy | clear`; tool
ids are `terrain.<name>`. Sounds `terrain.dig`, `terrain.splash`.

* The landscaping window is open exactly while one of the five tools is armed: Escape, a
  right-click or another module's tool closes it, closing it cancels the tool.
* Buy tab: a Land / Construction rights switch (`G.terrain.ui.state.buy` = `'land' | 'rights'`), the
  price of the next tile (land) or of rights, what is for sale of each, and a legend of the ownership
  overlay, which the buy tool turns on: land for sale yellow, rights for sale violet, rights held
  light violet with a dashed rim, land nobody sells dark (`G.render.OWN_FILL`, `OWN_RIM`).
* Land and water: a click raises one step, Shift+click lowers, a vertical drag does several
  steps, and `T` / `V` or `Page Up` / `Page Down` step what the pointer is on (repeated steps stay
  on the same selection while the pointer rests). `[` `]` change the brush. Level mode: a click
  or a drag flattens to the height pressed on, `Enter` levels the spot under the pointer. On the
  wall of a pit the water tool means the hollow in front of the wall.
* The cursor tip and the window show the height being edited in land steps, the number the
  height marks show (`Height 4`, `Water at 3.5`). The overlay marks every tile an operation will
  move, the tiles a hill stops at (red outline), the tiles water will flow onto (blue), and the
  tile a refusal is about.
* Bulldozer options: three switches (`G.terrain.ui.state.clear = {scenery, path, item}`); the
  tip shows the piece count and one total refund for the rectangle before the button is let go.

## 2. G.scenery (state: `G.state.scenery = { placed, removed }`)

Catalogue: 98 defs under `G.content` kind `'scenery'`:
`{id, nameKey, cat, place, cost, h, score, refund, col?, garden?, flat?, anim?, set?, w?, d?, research?, unlock?, water?}`.
`cat`: `tree | plant | ornament | water | wall | theme` (`SC.CATS`; `water` holds the fountains and
the lake pieces); themed sets `gear | reef | story | star` (`SC.SETS`, names `scenery.set.<id>`, nine
pieces each: two small ones, two landmarks, a fence, a ground piece, an arch, a tower and one more); `place`: `tile` (one per tile), `quad` (one per quadrant),
`wall` (tile edge), `big` (`w` x `d` tiles, 2x2 to 3x3). Research category `'scenery'`, tiers 1..6;
no `research` field = available from the start. `SC.list(cat?)`, `SC.defOf(el)`, `SC.isScenery(el)`.

* **`unlock: '<id>'`**: a companion. It has no research entry of its own and becomes available with
  the piece it names (the research pool keeps its size). **Ask `SC.available(id)`**, not
  `G.content.available('scenery', id)`, whether the park may build a piece.
* **`water: true`**: stands in water only (`scenery.err.needWater` elsewhere), at the water level,
  on a tile or quarter whose ground is under visible water: `water.jet`, `water.arcs`, `water.ducks`
  (tile), `water.lily`, `water.buoy` (quarter). **`water: 'any'`**: in water or on land (`water.reeds`).
  `SC.floats(el)` is true for both kinds. `SC.settle([{x, y}])` moves them to the new water level,
  or onto the bed of a drained pond (`el.z`, `el.top`); wild lilies (`n: 1`) vanish with their
  water, bought pieces stay and go up again when the pond is filled. A `water: true` piece on a
  dry bed is drawn in its dry form (sprite state 1: nozzles without jets, no ripples, yellowed
  pads) and counts `SC.DRY_FACTOR` (0.25) of its score.
* Edge pieces with an opening (`hedge.arch`, `arch.brick`, `gear.arch`, `reef.gate`, `story.gate`,
  `star.gate`) are ordinary `wall` pieces 7 to 9 zu high; like every edge piece they stand on the
  edge of a path tile and do not stop walkers.

Elements (all category `scenery`, all with a `remove` hook):

```js
{ t: 'scenery',      z, top, k, q?, dir?, col?, w?, n? }   // k: catalogue id; q: quadrant 0..3 (NW NE SE SW),
                                                          // absent = centre piece; w: garden water 0..100;
                                                          // n: 1 = natural (generator-planted)
{ t: 'scenery.wall', z, top, k, e, col? }                 // e: tile edge 0..3 (N E S W)
{ t: 'scenery.big',  z, top, id, k, dir, col?, ox, oy, fw, fh, strips }
```

Wall pieces coexist with element types `path`, `scenery` and `scenery.wall` (their `coexist` hook);
everything else is blocked by them. Small scenery blocks paths and rides: demolish it first
(`G.map.demolish`) or let the player bulldoze.

```js
SC.place({ id, x, y, q?, e?, dir?, col? }, opts) -> { el } | { parts, id, rect }, z, top, def
SC.remove({ x, y, el? | id? | e? | q? }, opts)   -> cost = -round(def.cost * def.refund)   // 0 for natural pieces
SC.recolour({ x, y, col, el? | id? | e? | q? }, opts)   // free; pieces with def.col only (scenery.err.noColour)
SC.rotate({ x, y, el? | id? | e? | q? }, opts)          // free; -> { dir } or { e, z, top } for edge pieces
```

`rotate` turns a single piece a quarter turn where it stands, a big piece with an oblong footprint
half way round (its footprint stays), and moves an edge piece to the next free edge of its tile
(`scenery.err.noEdge`). Both change the element in place (all parts of a big piece).

Errors: `scenery.err.locked` (not researched; skipped with `opts.free`), `scenery.err.needFlat`,
`scenery.err.needLevel` (big pieces: flat ground at one height), plus the stock ones.

**Score** (ride ratings, guest happiness):

```js
SC.scoreAt(x, y, radius = 3) -> number   // sum over the square of +-radius tiles; O(1), cached,
                                         // invalidated by mapChanged; fractional x, y are fine
SC.tileScore(x, y)
SC.totals() -> { count, score, value }   // score: whole map; count / value: player-built on owned land
SC.parkValue() -> cents                  // full purchase price of that scenery (for the park value)
SC.registerScore(elementType, fn(el, x, y) -> score)   // let benches, lamps... count as scenery
```

Scale: tree 3..7, flower bed 9..12 (x0.6 when thirsty, x0.25 when wilted), fountain 18..28, statue 14..16,
wall 1..3 per edge (an arch 5), big themed piece 42..100 spread over its tiles, visible water 1.5 per tile
(`SC.WATER_SCORE`), a dry tile beside water 1 (`SC.SHORE_SCORE`), lake pieces 1.5..16.
A well decorated spot scores 60..150 at radius 3; apply your own diminishing returns.

**Who uses it** (measured: the same park of four flat rides for sixty days, bare and with $2,964
of planting along its street: mean happiness 64.1 -> 74.4, excitement +0.15..+0.23 per ride, park
rating 462 -> 539; `.tmp/world-finish/matter.mjs`):

| User | Call | Effect |
| --- | --- | --- |
| guests' mood update | `scoreAt(tile, 2)` against `SC.FEEL = {radius: 2, pleasant: 12, lovely: 40}` | +0.5 / +1 happiness per update, the thought `scenery` |
| the scenery window ("Scenery here") | `SC.feelAt(x, y)` -> 0, 1, 2 and the same number | what the player is told is what the guest feels |
| flat rides | `scoreAt(centre, max(w, h) / 2 + 3)` | `s / (s + 120)` -> up to +12 % and +0.5 excitement (`ride.mods.scenery`) |
| tracked rides | mean of `scoreAt(p, 3)` at ten points of the track | the same, in their ratings |
| park rating, guest demand | `SC.totals().value` (money spent, not the score) | `1 - exp(-value / $15,000)`; wild growth counts for nothing here |
| park value | `SC.parkValue()` | full price of what the park built |

**Gardens** (defs with `garden: true`: `bed.tulip`, `bed.mixed`, `bed.rose`, `bed.lavender`) lose
5..10 water a day (3 more above 26 degrees), rain refills them (`G.weather.get().rain`, `.temp`).
For the staff module:

```js
SC.gardens() -> [{ x, y, el }]            // live list, do not mutate; el.w = water 0..100
SC.needsWater(el) -> bool                 // el.w < 50 (SC.THIRSTY); wilted below 20 (SC.WILTED)
SC.nearestThirsty(x, y, maxDist?) -> { x, y, el, dist } | null    // Manhattan distance in tiles
SC.water(el, x?, y?) -> bool              // back to 100; free, the caller pays the wages
```

**Scatter** (setup phase; free, ignores ownership, marks pieces natural, own RNG):

```js
SC.scatter({ ids: ['tree.oak', { id: 'tree.pine', w: 2 }], density: 0.1, perTile: 1, seed: 1,
             rect?, surf?: [ids], clump: 0..1, scale: 6, own: 'any' | 'owned' | 'outside',
             ownedFactor: 1, minZ?, maxZ?, avoid?: fn(x, y),
             water?: true, maxDepth: 3 }) -> count       // water: plant in water at most maxDepth zu deep
                                                         // (pieces with `water`); without it water is skipped
SC.plantStyle(style, { seed, density: 1, ownedFactor: 0.4, avoid }) -> count   // SC.FLORA[style]
```

`SC.FLORA` has a recipe per `G.mapgen.STYLES` entry and `classic` for the default sandbox map.
Styles with fresh water (plains, lakeland, river, bowl, forest and classic: every recipe that ends
with the shared `SHALLOWS` entry) grow reeds and water lilies where the water is at most 3 zu deep; the sea does not.
A scatter has its own RNG stream, so the shallows do not shift where the trees of a map stand.
**`scenario.flora`** (a density, e.g. `1`) makes the scenery module plant the default sandbox map
in its `setup` hook (after the paths module has placed the gate; the start field stays open, the
arrival road clear). Without the field the map stays bare, which is what tests that build on it
rely on. `G.scenarios.startSandbox` and the title's `api.startSandbox` pass it. Landscapes from
`G.mapgen.plan` plant themselves (`plan.setup`) and ignore the field.

UI: toolbar `scenery` (group `build`, order 30), shortcut `C`, window id `scenery`, tool id
`scenery.place` (`R` rotates, `Delete` toggles remove mode). `G.scenery.ui.open(tab?)`,
`G.scenery.ui.select(id)`, `G.scenery.ui.inspect(x, y, el)`.
`G.scenery.ui.spec(def, col, rot, v, st, f, s)` returns the sprite spec `{w, h, ax, ay, draw(ctx)}`
of a piece (for thumbnails elsewhere, e.g. a research window).

* The window has a tab per `SC.CATS` entry. Every tab starts with the row of the five pieces placed
  last (`ui.state.recent`, kept as the preference `scenery.recent`; buttons carry `data-piece`, the
  row `data-recent`). The themed tab shows one set at a time (`ui.state.set`, buttons `data-set`
  with the set's landmark; a set with nothing researched is dimmed). Water pieces sit on a blue
  button. A button's picture is fitted to what the piece covers, not to its sprite box. Below:
  name, price, colours, direction, remove mode, and "Scenery here": the number and the verdict of
  `SC.feelAt` for the tile under the pointer.
* The scenery window is open exactly while the placement tool is armed: opening it (`C`, the
  toolbar, `open`, `select`) arms the tool with the piece it shows, on the tab of that piece (a
  piece that is not available falls back to the first that is); Escape, a right-click or another
  tool closes it; closing it cancels the tool.
* With no tool active, a click on any scenery piece (pick handlers for `scenery`, `scenery.wall`,
  `scenery.big`) opens the inspect window `scenery.inspect`: picture, cost or "wild growth",
  garden state, colour swatches (`recolour`), Turn (`rotate`; hidden for pieces that look the same
  from all sides), Build more (arms the scenery tool with that piece, colour and direction) and
  Remove with the refund on the button. The piece is outlined on the map while the window is open.

### Landmarks, the park-wide score, fences (stage 6)

* **Landmarks** are three large pieces of the category `landmark` (the last tab of the scenery
  window): the Skyrail Beacon (3 x 3, $4,800, score 260, recolourable), the Grand Orrery (3 x 3,
  $8,500, score 380) and the Palm House (4 x 3, $14,000, score 520). They are `place: 'big'`
  pieces like the pavilion, available from the start, with `landmark: 1 | 2 | 4` in the
  catalogue entry (a bit a kind).
* **`SC.parkScore()`** is the park-wide scenery figure 0..1 that the park rating and the worth of
  a visit read (`G.park.input('scenery')` asks for it): `1 - exp(-value / $15,000)` of the
  scenery the park owns, as the park module computed it before, and every KIND of landmark that
  stands on the park's land closes half of what is missing to 1 (`SC.LANDMARK_LIFT`). Two of a
  kind count once. `SC.totals().landmarks` is the number of kinds. A park without a landmark
  rates exactly as before.
* **A fence is a fence.** An edge piece is a barrier unless its catalogue entry says
  `open: true` (the two arches and the gates of the four themed sets). A barrier cannot be
  placed on an edge that a footpath or a queue line crosses (`scenery.err.acrossPath`, from
  either tile of the edge), and `rotate` skips such edges. Walkers do not look at edge pieces
  (`33-nav.js`, `34-walk.js`), which is why the rule is at the placing. The other half: a
  footpath laid afterwards through a standing barrier takes the barrier away for its removal
  price (the scenery module listens to the `action` event of `path.place` and removes the
  barriers on the edges the new tile is linked over; an arch or a gate stays).
  `test/fences.test.mjs`.
* **`SC.ui.select(id)`** shows the tab of the piece it selects when the window is open on
  another (the row of recent pieces, the inspect window's "Build more", a script).
* **The inspect window** draws a water piece that stands on a drained bed in its dry form, as
  the map does, and says "On a dry bed: it wants water".

Tests: `test/upgrades.test.mjs` (landmarks, `parkScore`), `test/fences.test.mjs`,
`tools/ui-late.mjs` (the tab, a landmark placed with the mouse, the fence refused beside the
pointer and the arch placed, `select`, the dry jet).

### More pieces from Lift Hill Tycoon (fusion, `37-scenery-more.js`)

`src/37-scenery-more.js` registers 28 more catalogue entries through `G.content.register`
(kind `scenery`, the same fields as the pieces above), with names of this game's own; the art is
`src/37-scenery-more.ui.js` (flat) and `src/76-classic-scenery.ui.js` / `76-classic-themes.ui.js`
(classic). Prices, heights and scores follow the nearest piece already in the catalogue
(`docs/fusion-ports.md` rows `a-trees`, `a-themes`, `a-walls`).

| Group | Ids | Research |
| --- | --- | --- |
| Trees and grass | `tree.beech`, `tree.poplar`, `tree.spruce`, `tree.eucalyptus`, `tree.dead`, `grass.tall` | from the start |
| Fences and walls | `fence.chain`, `fence.lattice` (start); `wall.glass`, `wall.balustrade` | tier 7 |
| Buccaneer Bay / 海盗湾 (`set: 'pirate'`) | `pirate.barrels`, `.cannon`, `.lookout` (2 x 2), `.chest`, `.palisade`, `.flag` | `barrels` and `lookout` tier 7, the rest `unlock` with them |
| Moonlit Hollow / 月影幽谷 (`spooky`) | `spooky.grave`, `.pumpkins`, `.crypt` (2 x 2), `.lamp`, `.fence`, `.gate` (open) | `grave` and `crypt` tier 7 |
| Vine Temple / 藤蔓古庙 (`jungle`) | `jungle.totem`, `.idol`, `.temple` (2 x 2), `.torch`, `.gate` (open), `.ruin` | `totem` and `temple` tier 7 |

`SC.SETS` gains `pirate`, `spooky` and `jungle`, so the themed tab shows seven sets. All
researched pieces sit in tier 7, behind every other item: a new item in an earlier tier would
reshuffle that tier and every later one in every scenario (`test/research-reach.test.mjs`).
Tests: `test/scenery-more.test.mjs`, `tools/ui-scenery-more.mjs`.

## 3. G.mapgen additions

```js
G.mapgen.STYLES   // ['plains','hills','lakeland','river','mesa','island','coast','bowl','forest']
G.mapgen.FIELD_W, G.mapgen.FIELD_D   // 21, 13: default size in tiles of the start field
G.mapgen.generate(state, { style, seed = 1, size = 64, relief = 1, water = 1,
                           owned: [x0, y0, x1, y1] /* map fractions, default 0.2..0.8 */ | 'all',
                           forSale: 6 /* ring width in tiles */,
                           plaza: { x, y, w?, d? } | { x, y, r } | false })
  -> { style, seed, size, groundZ, waterZ, owned: {x0, y0, x1, y1}, plaza: {x, y} | null,
       field: {x0, y0, x1, y1} | null }
G.mapgen.generator(params) -> function (state, scenario)      // seed / size default to the scenario's
G.mapgen.plan(params) -> { generator, setup, entrance, info } // params.flora: density multiplier (0 = none)
G.mapgen.sandboxField(size) -> {x0, y0, x1, y1}               // start field of the default sandbox map
```

`generate` only builds `state.map` (allowed inside a scenario `generator`).

**The start field.** Every generated landscape has flat dry land at `groundZ` at the park gate, so
that a first street and a few rides need no earthworks. `plaza` (fractions; default: the middle of
the owned rectangle's south side) is the point at the gate; the field is the `w` x `d` tiles
(default `FIELD_W` x `FIELD_D`, at most about 62 % of the owned width and 45 % of its depth) inside
the park north of it, followed by 4.5 tiles of transition into the landscape, and joined by a flat
dry strip to the south map edge for the access road. `{x, y, r}` gives a round flat spot of radius
`r * 0.55 * size` tiles instead (the three pre-built scenario parks use it). `field` in the result
is the rectangle of tiles guaranteed flat, dry, owned and at `groundZ`.

The default sandbox map (`G.mapgen.sandbox`, used when a game has no generator) has the same
field in the middle of the park's **north** side with a flat dry strip to the north map edge; that
spot scores best in `G.paths.autoEntrance`, so the gate of a sandbox park always stands there and
looks south. Its lake lies in the south half of the map. `test/terrain.test.mjs` pins all of this
for every style, five map sizes and several seeds.

Scenario pattern:

```js
var plan = G.mapgen.plan({ style: 'river', relief: 1.2, flora: 1 });
var scenario = { mapSize: 64, landPrice: 12000, entrance: 'none', generator: plan.generator,
                 setup: function (state, sc) { G.paths.installEntrance(plan.entrance()); plan.setup(); /* ... */ } };
```

`plan.entrance()` -> `{x, y, dir: 0}`: the first tile outside the park south of the plaza, i.e. the gate
tile for `G.paths.installEntrance` (`entrance: 'none'` stops the paths module from choosing its own spot).
`test/integration.test.mjs` runs this recipe for every style.

`G.debug.landscape(style, {seed, size, noMoney, relief, water, flora})` starts such a game in one
call (dev helper).

`plan.setup()` plants `SC.FLORA[style]`, keeps the approach clear and the start field open (one
tree in four there); it places nothing on tiles that already hold elements, so call it after the
entrance and paths exist.

**Relief and shading.** The tone of a tile comes from the relief round it (`SHADE` in
`src/71-render.ui.js`: the slope of the height field averaged over a few tiles, never across a
cliff; level land is 1, limits 0.8..1.12; a tile's own facets add a small part; the strong darks
belong to cliff faces), and a face at the map edge is always earth (`SKIRT_COL`). With that, generated relief shows no dark slabs or stripes on any of the ten
styles or the title backdrop (checked at zoom 0.5 and 2, rotations 0 and 2). **Do not smooth the
vertex grid in `applyVertexHeights`**: a tidy of one-vertex ridges and grooves (17bac76) was taken
back in 49da4bc because any change to the grid moves the full scenario replay (ribbon lost,
frostfall and cauldron won years early or lost). What remains by geometry: a shore that runs
diagonally to the grid has saw teeth of sand and water.
