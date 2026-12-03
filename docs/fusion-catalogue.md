# Fusion catalogue

Every content id the fusion adds (rides, shops, scenery, track types and
pieces, costumes, surfaces ...), as `docs/fusion/PLAN.md` contract "New
content ids" asks. Content tracks append a row per id; art tracks read the
table and update the art status columns. Display names are the fused
game's own (they pass `test/originality.test.mjs`); the id may keep A's.

Art status per skin: `-` none, `placeholder`, `done`.

| Id | Kind | Footprint (tiles) | Height (zu) | Category / research | Target ratings e / i / n (B units) | Name en / zh | Art: flat | Art: classic | Track |
|---|---|---|---|---|---|---|---|---|---|
| `redsoil` (surface 6) | surface | 1 | 0 | land tool | - | Red soil / 红土 | done | - | G-WORLD |
| `checker` (surface 7) | surface | 1 | 0 | land tool | - | Checkerboard / 棋盘格 | done (two colours by tile parity in `71-render.ui.js`) | - | G-WORLD |
| `clumps` (surface 8) | surface | 1 | 0 | land tool | - | Grass tufts / 草丛 | done (P-WORLD: tufts painted on it, `deco: 'tufts'`, `G.render.surfaceDeco`) | - | G-WORLD |
| `ice` (surface 9) | surface | 1 | 0 | land tool | - | Ice / 冰面 | done (P-WORLD: cracks and glints, `deco: 'glint'`) | - | G-WORLD |
| `ice` (edge 4) | cliff face | 1 | - | land tool | - | Ice face / 冰崖 | done | - | G-WORLD |
| `canyon` | map style | map | - | sandbox, scenarios | - | Canyon / 峡谷 | done (terrain + flora) | - | G-WORLD |
| `desert` | map style | map | - | sandbox, scenarios | - | Desert / 沙漠 | done (terrain + flora) | - | G-WORLD |
| `valley` | map style | map | - | sandbox, scenarios | - | Mountain valley / 山谷 | done (terrain + flora) | - | G-WORLD |
| `costume:2` (rabbit) | entertainer costume | - | - | staff | - | Long-eared rabbit / 长耳兔 | placeholder (tinted suit, 34-peeps.ui.js) | - | G-STAFF |
| `costume:3` (panda) | entertainer costume | - | - | staff | - | Panda cub / 熊猫宝宝 | placeholder (tinted suit, 34-peeps.ui.js) | - | G-STAFF |
| `costume:4` (tiger) | entertainer costume | - | - | staff | - | Striped tiger / 条纹虎 | placeholder (tinted suit, 34-peeps.ui.js) | - | G-STAFF |
| `costume:5` (knight) | entertainer costume | - | - | staff | - | Tin knight / 铁皮骑士 | placeholder (tinted suit, 34-peeps.ui.js) | - | G-STAFF |
| `costume:6` (robot) | entertainer costume | - | - | staff | - | Clockwork robot / 发条机器人 | placeholder (tinted suit, 34-peeps.ui.js) | - | G-STAFF |
| `costume:7` (dino) | entertainer costume | - | - | staff | - | Little dinosaur / 小恐龙 | placeholder (tinted suit, 34-peeps.ui.js) | - | G-STAFF |
| `costume:8` (astronaut) | entertainer costume | - | - | staff | - | Moon walker / 月球漫步者 | placeholder (tinted suit, 34-peeps.ui.js) | - | G-STAFF |
| `grass` (length per tile) | terrain state | 1 | 0 | - (flag `grass`) | - | - | done (P-WORLD: mown stripes / plain with blades / long olive tufts, `G.render.grassLook`) | - | G-STAFF |
| `banked` | feature | - | - | coaster / tier 1 | - | Banked track / 倾斜轨道 | n/a | n/a | G-ECON |
| `steep` | feature | - | - | coaster / tier 1 | - | Steep slopes / 陡坡 | n/a | n/a | G-ECON |
| `slopedTurn` | feature | - | - | coaster / tier 1 | - | Climbing turns / 爬升弯道 | n/a | n/a | G-ECON |
| `photo` | feature | - | - | coaster / tier 1 | - | Ride cameras / 拍照点 | n/a | n/a | G-ECON |
| `rapids` | feature | - | - | coaster / tier 2 | - | Rapids and waterfalls / 激流与瀑布 | n/a | n/a | G-ECON |
| `helix` | feature (needs `slopedTurn`) | - | - | coaster / tier 2 | - | Helices / 螺旋盘道 | n/a | n/a | G-ECON |
| `steepTurn` | feature (needs `steep`) | - | - | coaster / tier 2 | - | Steep turns / 陡坡弯道 | n/a | n/a | G-ECON |
| `loop` | feature (needs `steep`) | - | - | coaster / tier 2 | - | Vertical loops / 垂直回环 | n/a | n/a | G-ECON |
| `booster` | feature | - | - | coaster / tier 3 | - | Booster tyres / 助推轮 | n/a | n/a | G-ECON |
| `halfLoop` | feature (needs `loop`) | - | - | coaster / tier 3 | - | Half loops / 半回环 | n/a | n/a | G-ECON |
| `cork` | feature (needs `loop`) | - | - | coaster / tier 3 | - | Corkscrews / 螺旋翻转 | n/a | n/a | G-ECON |
| `coasterCrown` | award (positive) | - | - | - | - | Thunder Track Cup / 雷霆轨道杯 | n/a | n/a | G-ECON |
| `staffPride` | award (positive) | - | - | - | - | Busy Bee Badge / 小蜜蜂勤务章 | n/a | n/a | G-ECON |
| `restroomStar` | award (positive) | - | - | - | - | Polished Tap Prize / 锃亮水龙头 | n/a | n/a | G-ECON |
| `splashCup` | award (positive) | - | - | - | - | Silver Splash Trophy / 银浪花奖杯 | n/a | n/a | G-ECON |
| `drawingBoard` | award (positive) | - | - | - | - | Drawing Board Prize / 绘图板 | n/a | n/a | G-ECON |
| `paintBox` | award (positive) | - | - | - | - | Paint Box Medal / 调色盒奖章 | n/a | n/a | G-ECON |
| `gentleGrove` | award (positive) | - | - | - | - | Lazy Afternoon Garland / 慵懒午后花环 | n/a | n/a | G-ECON |
| `crookedHouse` | flat ride | 3 x 3 | 9 | gentle / tier 3 | 2.09 / 0.79 / 2.04 (ref haunted) | Tilt-a-Cottage / 倾斜小屋 | done | - | G-FLAT |
| `spaceRings` | flat ride | 3 x 3 | 10 | gentle / tier 3 | 2.14 / 2.82 / 7.44 (spinner group; n 9.53 by the ratio, eased) | Gyro Hoops / 陀螺环 | done | - | G-FLAT |
| `circus` | flat ride | 3 x 3 | 10 | gentle / tier 2 | 3.67 / 0.30 / 0.00 (ref ferris) | Big Top Revue / 大篷杂技秀 | done | - | G-FLAT |
| `twist` | flat ride | 3 x 3 | 6 | thrill / tier 3 | 3.30 / 5.93 / 6.34 (ref ship) | Octo Twirl / 八爪飞转 | done | - | G-FLAT |
| `scrambler` | flat ride | 3 x 3 | 5 | thrill / tier 3 | 3.14 / 3.50 / 4.98 (spinner group) | Eggbeater / 打蛋器转盘 | done | - | G-FLAT |
| `inverterShip` | flat ride | 4 x 3 | 14 | thrill / tier 3 | 5.34 / 7.91 / 7.30 (ref ship; n 8.25 eased); mild / normal / wild | Somersault Galleon / 筋斗帆船 | done | - | G-FLAT |
| `cinema3d` | flat ride | 3 x 3 | 9 | thrill / tier 4 | films: `filmCritters` 4.22 / 2.64 / 2.25 (default), `filmStorm` 4.84 / 3.36 / 2.77, `filmOrbit` 4.47 / 3.84 / 3.29 (ref simulator) | Pop-Out Picture House / 立体放映厅 | done | - | G-FLAT |
| `enterprise` | flat ride | 4 x 4 | 14 | thrill / tier 4 | 5.14 / 6.05 / 7.31 (spinner group; n 8.35 eased) | Upright Orbiter / 立轮飞旋 | done | - | G-FLAT |
| `topSpin` | flat ride | 3 x 3 | 12 | thrill / tier 4 | `beginner` 6.14 / 7.80 / 6.69, `intense` 7.86 / 10.09 / 7.37 (default), `berserk` 8.86 / 12.51 / 7.49 (spinner group; n 6.74 / 8.79 / 11.58 eased) | Somersault Arms / 倒立飞臂 | done | - | G-FLAT |
| `launchTower` | flat ride | 3 x 3 | 36 | thrill / tier 4 | `launchUp` 5.89 / 7.40 / 4.09 (default), `launchDown` 5.31 / 6.40 / 3.66 (ref drop) | Rocket Mast / 火箭塔 | done | - | G-FLAT |
| `hotDogCart` (item `hotdog`) | shop | 1 x 1 | 7 | shop / tier 2 | - | Hot Dog Cart / 热狗推车 | done | - | G-FLAT |
| `pizzaOven` (item `pizza`) | shop | 1 x 1 | 7 | shop / tier 2 | - | Pizza Oven / 披萨窑 | done | - | G-FLAT |
| `teeShirtStall` (item `tshirt`, `carry: 'tshirt'`) | shop | 1 x 1 | 7 | shop / tier 2 | - | Tee Print Stall / T恤印制摊 | done | - | G-FLAT |
| `POSE.EAT` (10) | guest pose | - | - | - | - | eating while walking / - | done (functional) | - | G-GUESTS |
| `POSE.DRINK` (11) | guest pose | - | - | - | - | drinking while walking / - | done (functional) | - | G-GUESTS |
| `POSE.WAVE` (12) | guest pose | - | - | - | - | waving at a show / - | done (functional) | - | G-GUESTS |
| `POSE.JUMP` (13) | guest pose | - | - | - | - | jumping for joy / - | done (functional) | - | G-GUESTS |
| `POSE.JUGGLE` (14) | staff pose (entertainer) | - | - | - | - | juggling / - | done (functional) | - | G-GUESTS |
| `ITEM.SOUVENIR` (6) | held item | - | - | - | - | Souvenir / 纪念品 | done (functional) | - | G-GUESTS |
| costumes 2-8 (`m.cos`, look shirt bits) | entertainer costume art | - | - | - | - | (labels: G-STAFF) | placeholder (tinted suit, 34-peeps.ui.js) | - | G-GUESTS |
| `bst` | track piece (special `booster`, feature `booster`) | 1 x 1 (level straight) | 0 (rails at entry height; clearance 4) | pieces of `loopCoaster`, `steelCoaster`, `launchShuttle`; research: feature `booster` (G-ECON) | none (a piece; it changes lap speed) | Booster / 加速段 | done (drive tyres between the rails, `drawPart`) | - | G-RIDECORE |
| `restraintOpen`, `doorsShut`, `doorsOpen`, `vehicle`, `lift`, `pump` | breakdown kinds (`R.BREAKDOWNS`) | - | - | - | - | restraints will not lock / 安全压杆锁不上; doors jammed shut / 舱门卡死打不开; doors jammed open / 舱门卡住关不上; vehicle malfunction / 车辆故障; lift motor failure / 提升电机故障; water pump failure / 水泵故障 | `vehicle`: smoke over the stopped train (`drawFumes`); others need none | - | G-RIDECORE |
| `standUpCoaster` | tracked ride (`steel`, station `wing`) | layouts 5 x 20 (`tallStory`, `kneeKnocker`) | 46 max (rails); cars 1.5 m | coaster / tier 6 | `tallStory` 7.3 / 7.9 / 4.8, `kneeKnocker` 6.9 / 7.2 / 4.2 (B units, from `loopCoaster`) | Standing Ovation / 起立喝彩 | done (car shape `standup`, standing riders) | - | G-COASTERS |
| `ghostTrain` | tracked ride (`rail`, station `house`) | layouts 6 x 11 (`cobwebLane`), 7 x 13 (`creakingStair`) | 8 max (rails); cars 1.3 m | gentle / tier 6 | `cobwebLane` 2.3 / 0.2 / 0.1, `creakingStair` 2.5 / 0.3 / 0.1 (B units, from `carRide`) | Midnight Carriages / 午夜马车 | done (car shape `ghost`, station `house`; track family `haunt`: a cut-away house along the track, P-RIDE-UI) | - | G-COASTERS |
| `invertedCoaster` | tracked ride (`steel`, drawn as family `hang`, station `hangar`) | layouts 5 x 16 (`owlSwoop`), 5 x 20 (`roostRun`) | 50 max (riders' path; the rail 3 zu higher) | coaster / tier 6 | `owlSwoop` 7.0 / 7.9 / 4.6, `roostRun` 7.6 / 7.5 / 4.6 (B units, from `loopCoaster`) | Dangling Feet / 悬足飞车 | done (car shape `inverter`, rail over the cars, gallows; on inversions each car draws the rail it holds, P-RIDE-UI) | - | G-COASTERS |
| `swingCoaster` | tracked ride (`steel`, drawn as family `hang`, station `hangar`) | layouts 7 x 18 (`pendulumRun`), 5 x 14 (`sycamoreSpin`) | 40 max (riders' path; the rail 3 zu higher) | coaster / tier 6 | `pendulumRun` 5.3 / 3.8 / 2.6, `sycamoreSpin` 5.5 / 3.8 / 2.3 (B units, from `loopCoaster`) | Pendulum Flyer / 钟摆飞车 | done (car shape `swinger`, swings with the train) | - | G-COASTERS |
| `chairlift` | tracked ride (`steel`, drawn as family `cable`, station `hangar`), transport | layouts 7 x 20 (`ridgeLine`, two stations), 5 x 15 (`treetopLoop`) | 40 max (riders' path; the rope 3 zu higher) | transport / tier 6 | `ridgeLine` 2.4 / 0.2 / 0.1, `treetopLoop` 2.3 / 0.2 / 0.1 (B units, from `monorail`) | Skyhook Chairs / 云钩吊椅 | done (car shape `chair`, rope, pylons; chairs hang plumb from the rope, P-RIDE-UI) | - | G-COASTERS |
| `maple` | scenario (classic, tier 4) | - | - | forest map, guests objective | - | Maple Glade / 枫叶林地 | - | - | G-SCEN |
| `kingfisher` | scenario (classic, tier 4) | - | - | river map, pre-built starter park, guests objective | - | Kingfisher Bay / 翠鸟湾 | - | - | G-SCEN |
| `rollingridge` | scenario (classic, tier 4) | - | - | hills map, park value objective | - | Rolling Ridge / 起伏山岭 | - | - | G-SCEN |
| `sundial` | scenario (classic, tier 4) | - | - | desert map, coasters objective, inversions locked | - | Sundial Dunes / 日晷沙丘 | - | - | G-SCEN |
| `coralcay` | scenario (classic, tier 4) | - | - | island map, pay per ride, ride income objective | - | Coral Cay / 珊瑚礁岛 | - | - | G-SCEN |
| `ironwood` | scenario (classic, tier 4) | - | - | canyon map, pre-built run-down park, repay objective, rating floor | - | Ironwood Gorge / 铁木峡 | - | - | G-SCEN |
| `emerald` | scenario (classic, tier 4) | - | - | valley map, guests objective, rating floor, no marketing | - | Emerald Valley / 翡翠谷 | - | - | G-SCEN |
| `gullwing` | scenario (management, tier 1) | - | - | flaw overstaffed, giveaway prices; goals | - | Gullwing Promenade / 鸥翼长廊 | - | - | G-SCEN |
| `willowmere` | scenario (management, tier 1) | - | - | flaws crowded, few_toilets, few_food, long_queues; goals | - | Willowmere Resort / 柳湖度假村 | - | - | G-SCEN |
| `driftwood` | scenario (management, tier 2) | - | - | flaws few_food, no_benches, no_bins, dear prices; goals | - | Driftwood Boardwalk / 漂木栈道 | - | - | G-SCEN |
| `thistledown` | scenario (management, tier 2) | - | - | flaw no_bins, dirty, unreliable, thin staff; goals | - | Thistledown Fair / 蓟花集市 | - | - | G-SCEN |
| `highcrest` | scenario (management, tier 3) | - | - | old, unreliable coasters; goals | - | Highcrest / 高岗峰 | - | - | G-SCEN |
| `goldspire` | scenario (management, tier 3) | - | - | flaw overstaffed, a loan of $45,000; goals | - | Goldspire / 金塔谷 | - | - | G-SCEN |
| `costume:2` (rabbit), art update | entertainer costume | - | - | staff | - | Long-eared rabbit / 长耳兔 | done (P-PEOPLE: tall ears with pink insides, pale belly, cotton tail; `G.peepGfx.COSTUMES[2]`, all three levels of detail) | - | P-PEOPLE |
| `costume:3` (panda), art update | entertainer costume | - | - | staff | - | Panda cub / 熊猫宝宝 | done (P-PEOPLE: black ears, eye patches, shoulders, arms and legs) | - | P-PEOPLE |
| `costume:4` (tiger), art update | entertainer costume | - | - | staff | - | Striped tiger / 条纹虎 | done (P-PEOPLE: head and torso stripes, white muzzle, striped tail) | - | P-PEOPLE |
| `costume:5` (knight), art update | entertainer costume | - | - | staff | - | Tin knight / 铁皮骑士 | done (P-PEOPLE: steel helmet with visor slit and red plume, blue tabard with gold band) | - | P-PEOPLE |
| `costume:6` (robot), art update | entertainer costume | - | - | staff | - | Clockwork robot / 发条机器人 | done (P-PEOPLE: box head, antenna, glowing visor, dial panel, wind-up key) | - | P-PEOPLE |
| `costume:7` (dino), art update | entertainer costume | - | - | staff | - | Little dinosaur / 小恐龙 | done (P-PEOPLE: violet, so it reads on grass; gold spikes, snout, heavy tail) | - | P-PEOPLE |
| `costume:8` (astronaut), art update | entertainer costume | - | - | staff | - | Moon walker / 月球漫步者 | done (P-PEOPLE: round helmet with gold visor, life-support pack, patch) | - | P-PEOPLE |
| poses `EAT`, `DRINK`, `WAVE`, `JUMP`, `JUGGLE`, `ITEM.SOUVENIR`, worn T-shirts, art update | guest / staff poses, held item | - | - | - | - | - | done (P-PEOPLE: food and cup lifted to the mouth on a bite or sip; all checked in `G.debug.peepSheet` at zoom 2 / 1 / 0.5 / 0.25) | - | P-PEOPLE |
| `tree.beech` | scenery (tree, tile) | 1 | 12 | scenery / free | - | Copper beech / 紫叶山毛榉 | done | - | P-SCENERY |
| `tree.poplar` | scenery (tree, quarter) | 1/4 | 13 | scenery / free | - | Poplar / 白杨 | done | - | P-SCENERY |
| `tree.spruce` | scenery (tree, quarter) | 1/4 | 13 | scenery / free | - | Blue spruce / 蓝云杉 | done | - | P-SCENERY |
| `tree.eucalyptus` | scenery (tree, tile) | 1 | 13 | scenery / free | - | Gum tree / 桉树 | done | - | P-SCENERY |
| `tree.dead` | scenery (tree, quarter) | 1/4 | 9 | scenery / free | - | Bare old tree / 枯树 | done | - | P-SCENERY |
| `grass.tall` | scenery (plant, quarter) | 1/4 | 3 | scenery / free | - | Tall grass / 高草丛 | done | - | P-SCENERY |
| `fence.chain` | scenery (edge) | edge | 3 | scenery / free | - | Wire mesh fence / 铁丝网围栏 | done | - | P-SCENERY |
| `fence.lattice` | scenery (edge, recolourable) | edge | 3 | scenery / free | - | Garden trellis / 花园格架 | done | - | P-SCENERY |
| `wall.glass` | scenery (edge) | edge | 4 | scenery / tier 7 | - | Glass screen / 玻璃屏风 | done | - | P-SCENERY |
| `wall.balustrade` | scenery (edge) | edge | 3 | scenery / tier 7 | - | Stone balustrade / 石栏杆 | done | - | P-SCENERY |
| `pirate` | themed set | - | - | - | - | Buccaneer Bay / 海盗湾 | n/a | n/a | P-SCENERY |
| `pirate.barrels` | scenery (set pirate, quarter) | 1/4 | 4 | scenery / tier 7 | - | Rum barrels / 朗姆酒桶 | done | - | P-SCENERY |
| `pirate.cannon` | scenery (set pirate, quarter, turns) | 1/4 | 3 | with `pirate.barrels` | - | Old cannon / 旧大炮 | done | - | P-SCENERY |
| `pirate.chest` | scenery (set pirate, quarter, turns) | 1/4 | 3 | with `pirate.barrels` | - | Treasure chest / 藏宝箱 | done | - | P-SCENERY |
| `pirate.palisade` | scenery (set pirate, edge) | edge | 4 | with `pirate.barrels` | - | Log palisade / 圆木栅墙 | done | - | P-SCENERY |
| `pirate.lookout` | scenery (set pirate, big) | 2 x 2 | 15 | scenery / tier 7 | - | Spyglass tower / 瞭望塔 | done | - | P-SCENERY |
| `pirate.flag` | scenery (set pirate, quarter, recolourable) | 1/4 | 13 | with `pirate.lookout` | - | Skull flag / 骷髅旗 | done | - | P-SCENERY |
| `spooky` | themed set | - | - | - | - | Moonlit Hollow / 月影幽谷 | n/a | n/a | P-SCENERY |
| `spooky.grave` | scenery (set spooky, quarter, turns) | 1/4 | 3 | scenery / tier 7 | - | Leaning headstone / 歪斜墓碑 | done | - | P-SCENERY |
| `spooky.pumpkins` | scenery (set spooky, quarter, recolourable) | 1/4 | 2 | with `spooky.grave` | - | Lantern pumpkins / 南瓜灯 | done | - | P-SCENERY |
| `spooky.lamp` | scenery (set spooky, quarter, 6 frames) | 1/4 | 8 | with `spooky.grave` | - | Ghost lamp / 幽灵灯 | done | - | P-SCENERY |
| `spooky.fence` | scenery (set spooky, edge) | edge | 4 | with `spooky.grave` | - | Spiked railing / 尖刺铁栏 | done | - | P-SCENERY |
| `spooky.crypt` | scenery (set spooky, big) | 2 x 2 | 13 | scenery / tier 7 | - | Mossy crypt / 青苔墓穴 | done | - | P-SCENERY |
| `spooky.gate` | scenery (set spooky, edge, open) | edge | 9 | with `spooky.crypt` | - | Graveyard gate / 墓园大门 | done | - | P-SCENERY |
| `jungle` | themed set | - | - | - | - | Vine Temple / 藤蔓古庙 | n/a | n/a | P-SCENERY |
| `jungle.totem` | scenery (set jungle, quarter, recolourable, turns) | 1/4 | 8 | scenery / tier 7 | - | Carved pole / 雕花木柱 | done | - | P-SCENERY |
| `jungle.idol` | scenery (set jungle, tile, turns) | 1 | 7 | with `jungle.totem` | - | Stone head / 巨石头像 | done | - | P-SCENERY |
| `jungle.torch` | scenery (set jungle, quarter, 6 frames) | 1/4 | 6 | with `jungle.totem` | - | Tiki torch / 提基火把 | done | - | P-SCENERY |
| `jungle.gate` | scenery (set jungle, edge, open) | edge | 9 | with `jungle.totem` | - | Vine archway / 藤蔓拱门 | done | - | P-SCENERY |
| `jungle.temple` | scenery (set jungle, big) | 2 x 2 | 14 | scenery / tier 7 | - | Step temple / 阶梯神庙 | done | - | P-SCENERY |
| `jungle.ruin` | scenery (set jungle, tile, turns) | 1 | 7 | with `jungle.temple` | - | Fallen columns / 倾倒石柱 | done | - | P-SCENERY |
| every id above and every B id (art status, K-ART-SEAM) | art skin coverage | - | - | - | - | - | done: skin `flat` resolves every id natively through `G.skins.resolve` (`test/skins.test.mjs` walks ride, shop, scenery, surface, cliff, track family, station, car shape, path, hut, person kit, effect, minimap and palette ids); entries marked "done" in this column are the flat skin's | - (classic: wave 4B; until then a skin registered with `fallback: 'flat'` inherits every flat builder) | K-ART-SEAM |
| `modern` | shell skin (`G.shellSkin`, `src/79-shell-skin.ui.js`) | - | - | default; G.prefs `skin.shell` | - | Modern / 现代 | n/a (shell skin: the chrome of `src/style.css`, its tokens, the stroke24 icons, B's warm chart palette, B's title logo) | n/a (the classic shell skin is K-CL-SHELL's `79a-classic-shell.ui.js`) | K-SHELL-SEAM |
| `stroke24` | icon set (`G.icons`, `src/82-icons.ui.js`) | - | - | always present; the names every module asks for | - | - | done (shell `modern`) | - (shell `classic` brings `color20` with an alias map; any name it lacks falls back to stroke24) | K-SHELL-SEAM |
| every id without native classic art (rides, shops, scenery, path pieces and items, litter, huts, park gate and fence, peeps) | art skin `classic` fallback | - | - | - | - | Classic / 经典 (skin label `skin.art.classic`) | n/a | placeholder: the flat builder through `G.classic.pixelise` (`src/74-classic-core.ui.js`, skin `classic` = fallback `flat` + `post.pixelise`), drawn once `72-skins.ui.js` applies the post; track families, stations and supports are excluded (`post.pixelise.skip: ['track']`) and stay flat until K-CL-TRACK; terrain, water and moving parts drawn per frame (ride arms, cars) are not sprites and stay flat until K-CL-TERRAIN / K-CL-RIDES | K-CLASSIC-CORE |
| classic art status after the 4A integration (supersedes the K-CLASSIC-CORE row above) | art skin `classic` (`G.skins.set('classic')`) | - | - | - | - | Classic / 经典 | n/a | pixelised fallback (flat builder + pixelise finish): flat rides, shops and facilities (static sprites and ride previews), every scenery id (world and thumbnails), path tiles, slopes, railings, items and litter, ride huts and the park gate. Flat fallback without finish: track families, stations, supports and cars; terrain, surfaces, edges, water, park fence, sky; people (guests, staff, riders, costumes); ride moving parts; fx; minimap; palette. No id resolves to the placeholder (`test/skins-classic.test.mjs`, `tools/skin-shots.mjs SKS_SKIN=classic`: 130 pictures, no magenta) | stage 4A integration |
| `classic` | shell skin (`G.shellSkin`, `src/79a-classic-shell.ui.js`) | - | - | G.prefs `skin.shell`; switched at runtime with `G.shellSkin.set('classic')` (Options UI: K-SKIN-QA) | - | Classic / 经典 | n/a | done: A's bevelled chrome, per-kind window colours, `color20` icons, dark chart palette, classic HUD layout, animated title logo, Verdana 11/12 px, A's click (`tools/ui-classic-shell.mjs`; `tools/classic-matrix.mjs` runs the 90-window matrix on it: 4512 states, 0 failures) | K-CL-SHELL |
| `color20` | icon set (`G.icons`, registered by the `classic` shell skin) | - | - | active while shell `classic` is | - | - | - (shell `modern` draws stroke24; a `color20`-only name still resolves there through the reverse aliases) | done: all 102 stroke24 names draw natively (127 A icons, 21 new classic icons, alias table) | K-CL-SHELL |
| ground in the classic art skin (K-CL-TERRAIN; supersedes the terrain part of the 4A row above) | art skin `classic` terrain tables (`src/75-classic-terrain.ui.js`) | - | - | - | - | Classic / 经典 | n/a | native: the terrain painter, every surface id (grass with three length looks, meadow, sand, dirt, rock, snow, red soil, checkerboard, grass tufts, ice) and every cliff type (earth, rock, brick, timber, ice), the map-edge cut, still and moving water with shores, the park fence, the sky and the minimap surface colours. The water mask stays flat's (geometry only). Flat fallback: terrain decorations and the flat grass hook (unused by the classic painter), terrain light (unused). `test/classic-terrain.test.mjs`, `tools/ui-classic-terrain.mjs` | K-CL-TERRAIN |
| people: guests (adult, child), handyman, mechanic, security (default and custom uniforms), entertainer `costume:0`-`costume:8`, every pose, held items `ITEM.*`, riders on flat rides (supersedes "people" in the 4A integration row) | person kit (table `peep`) | - | - | - | - | - | done (34-peeps.ui.js) | done (K-CL-PEOPLE, `src/75-classic-peeps.ui.js`): A's pixel-art people at zoom >= 0.75 device px per L-px, B's LOD sprites below; costumes rabbit, panda, tiger, knight and moon walker from A, bear, clown, robot and dinosaur new in A's manner; riders through `peep.draw`; car riders still drawn by the car painters (K-CL-TRACK may use `G.classic.riderHead`) | K-CL-PEOPLE |
| classic scenery after K-CL-SCENERY (supersedes the scenery part of the 4A rows above) | art skin `classic`, table `scenery`, `terrain.fence` | - | - | - | - | - | n/a | done (native, `src/76-classic-scenery.ui.js`): 64 ids. Trees / plants on A's painters: `tree.oak/maple/beech/apple/blossom/willow/birch/poplar/eucalyptus/pine/fir/spruce/snowfir/cypress/palm/cactus/bamboo/dead`, `shrub.box/rose/fern`, `grass.tall`, `water.reeds`, `topiary.tiers/spiral` (incl. every P-SCENERY tree). Objects: `bed.tulip/mixed/rose/lavender/rock`, `urn`, `boulder`, `statue.bronze`, `sundial`, `fountain.jet/tiered`, `lamp.globe`, `pirate.barrels/cannon`, `reef.anchor`, `spooky.grave/pumpkins`, `jungle.totem/idol`, `story.shroom/well` (P-SCENERY theme props among them). Walls on A's wall painter: `fence.timber/picket/chain/lattice/rope/bamboo`, `hedge.low/tall/bloom`, `wall.brick/bricktall/stone/glass/balustrade`, `railing.iron`, `pirate.palisade`, `spooky.fence`, `star.fence`. Park fence: A's rails and posts. Ownership overlay: A's tones. Placeholder (pixelised flat art) for the other 65 ids: landmarks and every multi-tile piece, gates and arches, B's gear / reef / story / star themes except the ids above, `bed.sunflower/wild`, `fountain.pool/ring`, `water.jet/arcs/ducks/lily/buoy`, `statue.modern`, `clock.post`, `obelisk`, `flag`, `lamp.stone`, `birdbath`, `grass.pampas`, `wall.planter`, `pirate.chest/flag/lookout`, `spooky.lamp/crypt/gate`, `jungle.torch/gate/temple/ruin` | K-CL-SCENERY |
| classic art status of rides, shops, huts and the park gate after K-CL-RIDES (supersedes the rides, shops and huts part of the 4A row above) | art skin `classic` | - | - | - | - | Classic / 经典 | n/a | native (`src/77-classic-rides.ui.js`, A's ride art): flat rides carousel, cups (new, A's manner), slide, bumper, ferris, maze, haunted, lookout, ship, swing (new, A's manner), simulator, drop, crookedHouse, spaceRings, circus, twist, scrambler, inverterShip, cinema3d, enterprise, topSpin, launchTower, static and moving parts; all 19 shops and facilities; entrance and exit huts; park gate. Pixelised flat fallback: spinner, pendulum (static parts; their moving parts stay flat). Ride previews follow the same art (`test/skins-classic-rides.test.mjs`, `tools/ui-classic-rides.mjs`) | K-CL-RIDES |
| track families, station styles, support column, car shapes (art status after K-CL-TRACK; supersedes the track part of the 4A row above) | art skin `classic` | - | - | - | - | Classic / 经典 | n/a | native: track families `steel`, `wood`, `rail`, `mono`, `road`, `flume`, `channel`, `hang`, `hangrail`, `cable`, `cablerail`, `haunt`; station styles `wing`, `timber`, `boathouse`, `halt`, `shed`, `glass`, `pit`, `awning`, `house`, `hangar` (and any flat style registered by a record); `track.supports.column`; car shapes `coaster`, `pocket`, `looper`, `woodie`, `mine`, `log`, `loco`, `mono`, `kart`, `auto`, `hopper`, `raft`, `standup`, `ghost`, `inverter`, `swinger`, `chair`. Flat without finish: `track.supports` `screw`, `waterfall`, `camera`, `portal`; a family or station drawn by a function of another module (`T.ui.defineFamily` without a classic entry, function-style `T.ui.defineStation`); fx (spray, drips, fumes, smoke). `test/classic-track.test.mjs`, `tools/ui-classic-track.mjs` | K-CL-TRACK |
| `view3d` (true-3D spike view, dev only) | view (`G.view3d`, `src/78-view3d.ui.js`; never in a release build) | - | - | dev preference `dev.view3d` | - | tip `view3d.tip` / `view3d.noGl` (en + zh) | n/a: coloured boxes per view category, terrain and water from the active art skin's `terrain.surfaces` / `edges` / `skirt` / `water.cols` / `background` | n/a (same boxes; terrain colours follow the classic skin's tables, which fall back to flat today) | K-3D-SPIKE |
