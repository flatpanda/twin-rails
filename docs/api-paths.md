# Paths, navigation, walkers, person sprites: API

Files: `src/32-paths.js` (+ `.ui.js`), `src/33-nav.js`, `src/34-walk.js`,
`src/34-peeps.ui.js`. Tests: `test/paths|nav|walk.test.mjs`. State:
`G.state.paths = { entrances: [{id, x, y, z, dir}] }`,
`G.state.walk = { demo, goals }` (debug walkers only). Everything else lives
in the path elements or is a derived cache.

## 1. Path elements

```js
{ t: 'path', z, top,
  kind: 'path' | 'queue',
  style: 'tarmac' | 'paving' | 'gravel' | 'brick' | 'boardwalk' | 'mosaic'      // footpaths
       | 'queueBlue' | 'queueRed' | 'queueGreen' | 'queueGold',                 // queue lines
  slope: -1 | 0..3,     // rises toward that direction; z is the LOW end, high end z + 2
  con,                  // bits 0..3: walkable link in direction d; 4..7: visual link to a
                        // non-path thing (ride hut); 8..11: paved corner (drawing only)
  gate, gd,             // entrance id and inward direction (gate tile only)
  item, side, broken, fill, occ,   // path item: 'bench' | 'bin' | 'lamp' | 'sign' | 'board' | 'noentry', edge it stands at, state
  lit, vom }            // litter 0..4, vomit 0..2
```

Optional fields are absent when unused. `top` is `z + 4` (flat), `z + 6`
(sloped), `z + 10` (gate). Levels stack: a bridge needs 4 zu above the path
below. **Links are state**: a footpath links to every neighbour that meets it
at the same height; a queue tile keeps at most two links (building order
decides), so queue lanes side by side stay separate. One exception to the
order: a queue tile laid with `from` pointing at a full queue tile takes over
that tile's link to a plain footpath (of two such links the one at the side;
the one straight behind stays), so a line continued past a path that lies
beside it remains one line. The path tool passes `from` for every tile of a
drag and also for a tile clicked next to the queue tile laid (or clicked)
just before, so a line built click by click or in several drags is one line
too; a scripted player has to pass it itself. Never test adjacency
yourself, read `con` or call `neighbours`. Path elements added with
`M.addElement` directly (tests) are adopted on the next query
(`G.paths.adoptAll()`).

Styles are `G.content` kind `'path'` (`def.kind` = `'path' | 'queue'`, `cost`,
`col`, `kerb`, `pattern`); items are kind `'pathItem'` (`bench`, `bin`, `lamp`,
`sign`, `board`).

## 2. `G.paths`

Queries (x, y tile; z optional: any height on the path surface, default the
lowest path of the tile):

```js
P.at(x, y, z?) -> el | null
P.neighbours(x, y, z?) -> [{x, y, z, dir, el}]        P.neighbour(x, y, el, dir) -> el | null
P.exitZ(el, dir) -> height at that edge | -1          P.heightAt(el, wx, wy) -> surface z at a world position
P.onGround(el, x, y) -> bool (false: deck / ramp on supports, or below the land)
P.landClass(el, x, y) -> P.OPEN 0 | P.CUT 1 | P.TUNNEL 2   P.hidden(x, y, z) -> bool (a person there is inside a tunnel)
P.queueChain(x, y, z?) -> [{x, y, z, dir}]            // from the tile next to the ride entrance outward;
                                                      // dir: toward the previous tile (-1 first)
P.queueInfo(x, y, z?) -> {tiles, path: {x, y, z} | null}   // path: footpath tile joined to the far end
P.styles(kind) -> defs buildable now                  P.count() -> number of path tiles
```

Actions (`G.defineAction` convention, `{test, free, ignoreOwnership}`):

```js
P.place({x, y, style, z?, slope?, from?})   // no z: follow the land (flat or evenly sloped tile, else
                                            // 'path.err.slope'; a water tile is 'err.water' whatever its bed
                                            // looks like); with z: raised piece, + 300 per zu of support.
                                            // from: direction toward the tile laid before (queues link to it first).
                                            // Same place, other style: restyle.
P.remove({x, y, z?})                        // refunds half of the tile and of a whole item on it; also M.demolish(x, y, el)
P.placeItem({x, y, z?, item, side?})  P.removeItem({x, y, z?})   // flat footpath tiles only, one per tile; removing
                                            // refunds half, nothing for a vandalised item (either way)
P.placeEntrance({x, y, dir, style?})        // gate tile (normally the first tile OUTSIDE the owned land),
                                            // dir points into the park; free
```

Ride huts (module R): make path edges connect visually to your huts and
refresh after placing / removing one:

```js
P.addLinkProvider(function (x, y, z, dir) { return true when the thing in tile (x, y) takes a path at height z on its edge dir; });
P.refresh(x, y);
```

Path items (guests, staff):

```js
P.itemAt(x, y, z?) -> id | null
P.freeSeats(x, y, z?) -> 0..2     P.sit(x, y, z?) -> seat 0 | 1 | -1     P.stand(x, y, z, seat)
P.seatPos(x, y, z, seat) -> {x, y, z, dir}             // where to sit, facing dir
P.binUse(x, y, z?) -> bool (false: full / broken / none)   P.binLevel(...) -> 0..1 | -1   P.binEmpty(...) -> n
P.breakItem(x, y, z?) -> bool  (event 'pathItemBroken' {x, y, z, item}; a broken bench drops its sitters)
P.repairItem(x, y, z?) -> bool
P.forEachItem(fn(el, x, y))       P.itemStats() -> {total, broken, benches, bins, lamps, signs, boards, fullBins}
P.hasItem(x, y, z, id) -> bool    // a whole (not smashed) item of that kind stands here
P.boardAt(x, y, z?) -> [{ id, line, room, wait }] | null      // what a queue-time board shows, below
```

**Signs** are path items like the others (one per tile, at a free edge, smashed
by vandals, mended by handymen, half the price back on removal).

* `sign`, a signpost ($60), on any flat footpath. It lists the (up to four)
  nearest open rides that cannot be seen from its tile and that its footpath
  leads to: `G.guests.signRides(x, y, z) -> [rideId]`. A guest who passes
  learns those that suit him and that he has not been on (thought `signed`),
  loses his lost score and takes no wrong turn for 400 ticks
  (`docs/api-guests.md`, "Lost in a maze").
* `board`, a queue-time board ($90), only on the footpath tile where a queue
  line begins (the `G.rides.navPoint` of a ride with a queue line; else
  `path.err.boardQueue`). `P.boardAt` gives, for each ride whose line begins
  there, the guests in line, the places of the line and the wait in ticks
  (`line x G.rides.HOUR / capacityPerHour`); `null` when there is no board or
  it is smashed, `[]` when the queue line is gone. Guests know the length of
  that line from anywhere in the park, put up with one half as long again
  (3.75 to 7.5 loads of the ride instead of 2.5 to 5) and wait 1.3 times as
  long in it before they give up. Without a board a guest who cannot see the
  ride reckons with an ordinary line and finds out at its end.

A guest who sits must call `stand` when he gets up or leaves the game; check
`P.itemAt` now and then (the bench may be removed).

Litter:

```js
P.addLitter(x, y, z?, 'litter' | 'vomit') -> bool      P.dirt(x, y, z?) -> litter + 2 * vomit
P.clean(x, y, z?) -> dirt removed                      P.dirtyTiles() -> [{x, y, z}]
P.litterLevel() -> 0 (spotless) .. 1                   P.dirtiness() -> {tiles, dirty, ratio}   // both: footpaths on owned land only
```

Entrance and arrivals:

```js
P.entrances() -> [{id, x, y, z, dir}]      // gate tiles; dir points into the park
P.entranceAt(x, y) -> entrance | null
P.spawnPoints() -> [{x, y, z, dir}]        // footpath tiles on the map edge outside the park; dir points inward
P.buildAccessRoad({x, y, dir, style?}) -> {ok, tiles, edge}   // gate tile + its inward dir: reshapes the land
                                           // outside (flat tiles and ramps), clears it, takes it off the market
P.installEntrance({x, y, dir, style?, stub?}) -> {ok, id, x, y, dir}   // the whole arrival area at a chosen
                                           // spot: levels the gate tile, gate, road, `stub` path tiles inside (3)
P.autoEntrance({style?, stub?}) -> {ok, id, x, y, dir}        // picks the best boundary spot, then installEntrance
```

Setup hook: `scenario.entrance` = `false` / `'none'` (nothing), `{x, y, dir,
style?, stub?}` (`installEntrance` there), `'auto'`; when absent a sandbox
game gets `autoEntrance()`. A map without unowned land (e.g. `G.mapgen.flat`) gets no
entrance. Gate and road tiles cannot be removed by the player; setup code
removes a gate with `P.remove({x, y}, {force: true})`.

* `noentry`, a no-entry sign ($40, stage 6; `barrier: true` in the catalogue). It stands on a side of its
  tile where a footpath (not a queue line) leads on: `placeItem` takes `side` (the path tool passes the side
  nearest the pointer; without one the first such side) and fails with `path.err.signWay` on any other side.
  Guests do not step onto the tile across that side; they may leave it that way, and staff take no notice.
  `P.banOf(el)` is the bit mask of the shut sides of an element (a smashed sign still shuts its side).
  `placeItem` refuses a sign that would cut the park: `path.err.signShutsIn` when some tile from which
  guests can walk out today could no longer, `path.err.signCutsOff` when some tile they can reach today
  could no longer be reached (`G.nav.wouldCut`). A path removed later may still leave guests behind a
  sign: a guest on his way out who has no way that respects the signs walks out past them.
  On the map: a post with a red disc at one end of the side, and a red line on the paving along it.

**Below ground (stage 6).** `P.place` with a `z` below the land no longer fails with
`err.terrainInWay`: the piece lies in a *tunnel* when its headroom too (`z + 4`, sloped `z + 6`) is at or
under the lowest corner of the tile (`M.checkFree(..., {underground: true})`, the occupancy track uses),
else in a *cutting* (open to the sky: nothing may stand on that land, `err.obstructed`). Price: the tile
plus $24 for a tunnel tile, $3 per zu of depth for a cutting; the result carries `ug` (the class).
The land over a tunnel cannot be dug into it and the land of a cutting cannot be moved (the map's own
rules), so `P.landClass` never changes. A tunnel may pass under a path, a ride or scenery standing on
the land; the two paths of such a tile do not link. `P.at(x, y)` without `z` gives the lowest path that
is **not** in a tunnel, and the tunnel only when nothing else is there; pass `z` for a tunnel tile.
`placeItem` refuses tunnel tiles (`path.err.itemTunnel`). Guests, staff, litter and the navigation
graph treat such tiles like any other. Drawing: a cutting is a pit (far walls, the path, clipped to the
opening); a tunnel tile is hidden by the engine and the tile outside draws the mouth when its face
looks at the camera; `G.peepGfx.add` leaves out anybody in a tunnel unless the underground view is on.

## 3. `G.nav`

Node graph over the path elements, rebuilt lazily after load and updated
incrementally. Positions are `(x, y, z)` of a path tile (z as for `P.at`).
**Targets are not saved**: register them in your module's `load` hook (file
prefix above 33) or whenever the thing is created; `nav.load` clears them.

```js
N.setTarget(id, x, y, z) | (id, [{x, y, z}, ...]) | (id, function () { return [{x, y, z}, ...]; })
N.removeTarget(id)   N.hasTarget(id)
N.next(id, x, y, z, salt?) -> dir 0..3 | N.ARRIVED (-1) | N.NONE (-2: no path here / no target / no route)
N.dist(id, x, y, z) -> steps | -1          N.reachable(id, x, y, z) -> bool
N.exits(x, y, z) -> 0..4                   // linked neighbours that are no queue lines (3, 4: the path forks)
N.wander(x, y, z, heading, r, {all}?) -> dir | -1   // not straight back, not into queues, not out of the gate
N.nearest(x, y, z, pred(el, x, y), maxSteps = 40) -> {x, y, z, el, dist, dir} | null   // BFS along the paths
N.component(x, y, z) -> id | -1   N.connected(x1, y1, z1, x2, y2, z2)   N.components()   N.has(x, y, z)
N.stats() -> {nodes, capacity, targets, fields, computed}
```

Built-in targets: `'park.entrance'` (all gates) and `'park.exit'` (all spawn
points). One flow field (a Uint16 distance map) per target, computed on
first use, at most 96 kept (LRU), recomputed only when a path change touches
nodes the field reaches. `salt` (e.g. the walker id) spreads walkers over
equally short routes. Typical ids: `'ride:17'`, `'shop:4'`, `'toilets'`.

One-way links (stage 6). The graph stays undirected; a ban is a bit per node and side (`nBan`, from
`G.paths.banOf`), and every query honours it unless it is asked with a last argument `free`:

```js
N.next(id, x, y, z, salt, free)   N.dist(id, x, y, z, free)   N.nearest(x, y, z, pred, maxSteps, free)
N.wander(x, y, z, heading, r, { free })                       // (opts.all still honours the signs)
N.banAt(x, y, z) -> bit mask of the sides guests may not step across onto this tile
N.wouldCut(x, y, z, side) -> 0 | 1 (guests would be shut in) | 2 (a part could no longer be reached)
```

A target has up to two flow fields, one with the bans and one without (`free`, made only while a sign
stands somewhere); both count against the cache of 96. The field with bans is built from the target
outwards and does not pass a node's shut side, so a walker who follows it never steps past a sign;
`next` also skips a neighbour that is one step nearer but lies behind a sign. `G.walk.toward(w, id,
salt, free)` passes the flag on. Staff ask everything `free`.

## 4. `G.walk`

A walker is plain data on any object (`Wk.init(guest)`), saved with it:
`x, y, z, dir, vx, vy, n, m, gx, gy, zm, za, ze, zb, tx, ty, tz, lane, off,
speed`. `(tx, ty, tz)` is the path tile it is on or stepping onto (`tz` -1:
off the paths); `lane` / `off` are its personal offset inside a tile (to the
right of the heading / along it), `speed` in tiles per tick. Draw at
`x + vx * G.sim.alpha`.

```js
Wk.init(w, {lane, off, speed}?) -> w        Wk.vary(w, rng) -> w     // random lane, offset, speed
Wk.placeOnPath(w, x, y, z?, dir?) -> bool   Wk.placeFree(w, fx, fy, z?)
Wk.go(w, dir) -> bool                       // start a step to the linked tile in dir
Wk.walkTo(w, fx, fy, {z, keep, onto, speed}?)   // straight line off the grid; default follows the land;
                                            // z: end height; keep: stay on the current path tile;
                                            // onto: {x, y, z} path tile to stand on afterwards
Wk.step(w) -> Wk.MOVING 0 | Wk.ARRIVED 1 | Wk.STANDING 2      // once per tick
Wk.stop(w)   Wk.onPath(w) -> bool   Wk.joinPath(w) -> bool
Wk.toward(w, targetId, salt) -> 1 stepping | 0 on the target | -1 no route
Wk.stroll(w, r, opts?) -> bool              // one N.wander step
```

Typical guest tick:

```js
if (!Wk.step(g)) return;                    // still walking
// at a tile centre (or standing): decide
var r = Wk.toward(g, 'ride:' + g.goal, g.id);
if (r === 0) arrive(g); else if (r < 0) Wk.onPath(g) ? giveUp(g) : lost(g);
```

Arriving guest: `Wk.placeOnPath(g, sp.x, sp.y, sp.z, sp.dir)` at a spawn
point, `Wk.toward(g, 'park.entrance', g.id)` until 0 (pay there), then
`Wk.go(g, entrance.dir)`. Leaving: `'park.exit'`. If the path under a walker
is removed, `go` / `toward` fail and `onPath` is false: walk to a path with
`walkTo` and `joinPath`. Cost: about 0.05 ms per tick for 3000 walkers
including routing.

## 5. Looks and sprites

`G.peepLook` (sim layer): a person's appearance is one integer.

```js
L.random(rng) -> code (guest)       L.staff(L.STAFF.HANDYMAN | MECHANIC | SECURITY | ENTERTAINER, variant) -> code
L.withItem(code, L.ITEM.NONE | BALLOON | UMBRELLA | FOOD | DRINK | MAP, colour 0..7) -> code    L.itemOf(code)
L.pack({shirt, trousers, skin, hair, hat, hatCol, item, itemCol, staff, child})   L.unpack(code)
L.POSE = { STAND, WALK, SIT, QUEUE, CHEER, SICK, SWEEP, FIX, WATER, MOW }   L.FRAMES[pose]
```

`G.peepGfx` (UI layer):

```js
PG.add(view, look, pose, frame, dir, x, y, z, kind?, id?)   // in an entity provider; culls, picks the level of detail
PG.walkFrame(w, salt) -> 0..3        PG.frame(pose, t, ticksPerFrame?) -> frame
PG.sprite(view, look, pose, frame, dir) -> one whole sprite (portraits only)
PG.draw(ctx, look, pose, frame, vd)  // onto any canvas, origin at the feet, about 18 x 26 units
PG.itemSprite(view, look, pose, dir, frame?)  // held item; frame 0 of EAT/DRINK raises it to the mouth
PG.COSTUMES[c]  // entertainer costume c (0..8): flat look {suit, body, sleeve, trousers, hand,
                // head(c, k), torso(c, k), back(c, k), tiny}; replaceable by a skin's `peep` part
PG.clear()      // drop the cached person sprites after changing COSTUMES
```

`G.debug.peepSheet(sheet, x, y)` (UI layer), `sheet` one of `'poses'`,
`'costumes'`, `'items'`: lays out a still life on a screen-aligned grid
around (x, y) (every pose x 4 facings x adult/child; every costume; every
held item, shirt colour and uniform) and returns `{n, cx, cy, cz}`.
`G.debug.poses(x, y)` delegates to the `'poses'` sheet when the UI is loaded.

Provider sketch: `PG.add(view, g.look, g.n > 0 ? L.POSE.WALK : L.POSE.STAND,
PG.walkFrame(g, g.id), g.dir, g.x + g.vx * a, g.y + g.vy * a, g.z, 'guest', g.id)`.

## 6. UI and debug

Toolbar button `paths` (group `build`, order 20, key `P`); window `paths`
with modes lay / raise / items / remove; `G.paths.openWindow(mode)`. The
raise mode (`'build'`) builds piece by piece from a cursor (Enter or a click
on the preview) or a whole stretch in one stroke: press on the preview, or
anywhere to move the cursor there, and drag; on release every piece of the
stroke is built (level: a bridge or tunnel at the cursor's height, heading
taken from the drag; up / down: a ramp along the heading). The tip shows one
price for the stroke, the number of pieces and "in a tunnel" / "in a
cutting"; two buttons raise and lower the cursor; the underground view comes
on while the piece in preview lies in a tunnel. Browser regression of all
this and of the hand pointer over a clickable sign: `tools/ui-paths.mjs`. The
items page has a tab per path item (icons `signpost` and `waitBoard` are
registered here). With no tool active a click on a signpost or a queue-time
board opens the window `path.sign` (`G.paths.ui.inspect(x, y, z)`): the rides
a signpost lists, or the ride, the wait in seconds and the line of a board;
a click on a ride goes to it and opens its window; *Remove* with the refund.
On the map a board shows the wait in seconds from zoom 1 up (drawn by the
path drawer twice a second, not kept in the sprite). Browser regression:
`tools/ui-guests.mjs`.
`G.debug.walkers(n)` (n demo walkers on the existing paths, 0 removes them),
`G.debug.poses(x, y)` (every pose and uniform on the ground around x, y).
