// 37-scenery-more.js -- more scenery for the catalogue of 36-scenery.js (content
// kind 'scenery'): tree species, three themed sets and four wall styles brought
// over from Lift Hill Tycoon's scenery list (docs/fusion-ports.md, P-SCENERY).
// Names are this game's own; prices, heights and scores follow the nearest
// piece already in the catalogue. The art is in 37-scenery-more.ui.js.
// SIM LAYER: no DOM access.
//
// Research: the trees and two of the fences are there from the start. Each set
// has two researched pieces, its first small piece and its big piece, and the
// rest arrive with them (`unlock`), as in the sets of 36-scenery.js. All
// researched pieces sit in research tier 7, behind everything else: a new item
// in an earlier tier reshuffles that tier and every later one in every
// scenario, and pushes the stage-2 rides back (test/research-reach.test.mjs).
// Moving them forward is a balance decision (stage 5, V-BALANCE).
(function () {
  'use strict';
  var G = globalThis.G, SC = G.scenery;

  function add(id, cat, place, cost, h, score, x) {
    var d = { id: id, nameKey: 'scenery.item.' + id, cat: cat, place: place, cost: cost, h: h, score: score, refund: 0.5 };
    if (x) for (var k in x) d[k] = x[k];
    if (d.tier) d.research = { category: 'scenery', tier: d.tier };
    return G.content.register('scenery', d);
  }

  // trees and grasses
  add('tree.beech', 'tree', 'tile', 3800, 12, 5);
  add('tree.poplar', 'tree', 'quad', 3000, 13, 4);
  add('tree.spruce', 'tree', 'quad', 3200, 13, 4);
  add('tree.eucalyptus', 'tree', 'tile', 4200, 13, 5);
  add('tree.dead', 'tree', 'quad', 1800, 9, 2);
  add('grass.tall', 'plant', 'quad', 900, 3, 1.5);

  // fences and walls
  add('fence.chain', 'wall', 'wall', 900, 3, 1);
  add('fence.lattice', 'wall', 'wall', 1300, 3, 1.8, { col: '#fbfaf5' });
  add('wall.glass', 'wall', 'wall', 2200, 4, 2, { tier: 7 });
  add('wall.balustrade', 'wall', 'wall', 2400, 3, 2.5, { tier: 7 });

  // themed sets: Buccaneer Bay, Moonlit Hollow, Vine Temple
  add('pirate.barrels', 'theme', 'quad', 2600, 4, 6, { set: 'pirate', tier: 7 });
  add('pirate.cannon', 'theme', 'quad', 4200, 3, 7, { set: 'pirate', unlock: 'pirate.barrels' });
  add('pirate.lookout', 'theme', 'big', 22000, 15, 45, { set: 'pirate', tier: 7, w: 2, d: 2 });
  add('pirate.chest', 'theme', 'quad', 3600, 3, 7, { set: 'pirate', unlock: 'pirate.barrels' });
  add('pirate.palisade', 'theme', 'wall', 1800, 4, 2, { set: 'pirate', unlock: 'pirate.barrels' });
  add('pirate.flag', 'theme', 'quad', 3000, 13, 6, { set: 'pirate', unlock: 'pirate.lookout', col: '#23262e' });

  add('spooky.grave', 'theme', 'quad', 2400, 3, 5, { set: 'spooky', tier: 7 });
  add('spooky.pumpkins', 'theme', 'quad', 2200, 2, 5, { set: 'spooky', unlock: 'spooky.grave', col: '#f08a24' });
  add('spooky.crypt', 'theme', 'big', 24000, 13, 48, { set: 'spooky', tier: 7, w: 2, d: 2 });
  add('spooky.lamp', 'theme', 'quad', 3400, 8, 6, { set: 'spooky', unlock: 'spooky.grave', anim: 6 });
  add('spooky.fence', 'theme', 'wall', 2000, 4, 2, { set: 'spooky', unlock: 'spooky.grave' });
  add('spooky.gate', 'theme', 'wall', 4600, 9, 5, { open: true, set: 'spooky', unlock: 'spooky.crypt' });

  add('jungle.totem', 'theme', 'quad', 3600, 8, 7, { set: 'jungle', tier: 7, col: '#e8483f' });
  add('jungle.idol', 'theme', 'tile', 5200, 7, 10, { set: 'jungle', unlock: 'jungle.totem' });
  add('jungle.temple', 'theme', 'big', 26000, 14, 50, { set: 'jungle', tier: 7, w: 2, d: 2 });
  add('jungle.torch', 'theme', 'quad', 2400, 6, 5, { set: 'jungle', unlock: 'jungle.totem', anim: 6 });
  add('jungle.gate', 'theme', 'wall', 4800, 9, 5, { open: true, set: 'jungle', unlock: 'jungle.totem' });
  add('jungle.ruin', 'theme', 'tile', 4400, 7, 8, { set: 'jungle', unlock: 'jungle.temple' });

  SC.SETS.push('pirate', 'spooky', 'jungle');

  G.i18n.add({
    en: {
      'scenery.set.pirate': 'Buccaneer Bay', 'scenery.set.spooky': 'Moonlit Hollow', 'scenery.set.jungle': 'Vine Temple',
      'scenery.item.tree.beech': 'Copper beech', 'scenery.item.tree.poplar': 'Poplar', 'scenery.item.tree.spruce': 'Blue spruce',
      'scenery.item.tree.eucalyptus': 'Gum tree', 'scenery.item.tree.dead': 'Bare old tree', 'scenery.item.grass.tall': 'Tall grass',
      'scenery.item.fence.chain': 'Wire mesh fence', 'scenery.item.fence.lattice': 'Garden trellis',
      'scenery.item.wall.glass': 'Glass screen', 'scenery.item.wall.balustrade': 'Stone balustrade',
      'scenery.item.pirate.barrels': 'Rum barrels', 'scenery.item.pirate.cannon': 'Old cannon', 'scenery.item.pirate.lookout': 'Spyglass tower',
      'scenery.item.pirate.chest': 'Treasure chest', 'scenery.item.pirate.palisade': 'Log palisade', 'scenery.item.pirate.flag': 'Skull flag',
      'scenery.item.spooky.grave': 'Leaning headstone', 'scenery.item.spooky.pumpkins': 'Lantern pumpkins', 'scenery.item.spooky.crypt': 'Mossy crypt',
      'scenery.item.spooky.lamp': 'Ghost lamp', 'scenery.item.spooky.fence': 'Spiked railing', 'scenery.item.spooky.gate': 'Graveyard gate',
      'scenery.item.jungle.totem': 'Carved pole', 'scenery.item.jungle.idol': 'Stone head', 'scenery.item.jungle.temple': 'Step temple',
      'scenery.item.jungle.torch': 'Tiki torch', 'scenery.item.jungle.gate': 'Vine archway', 'scenery.item.jungle.ruin': 'Fallen columns',
    },
    zh: {
      'scenery.set.pirate': '海盗湾', 'scenery.set.spooky': '月影幽谷', 'scenery.set.jungle': '藤蔓古庙',
      'scenery.item.tree.beech': '紫叶山毛榉', 'scenery.item.tree.poplar': '白杨', 'scenery.item.tree.spruce': '蓝云杉',
      'scenery.item.tree.eucalyptus': '桉树', 'scenery.item.tree.dead': '枯树', 'scenery.item.grass.tall': '高草丛',
      'scenery.item.fence.chain': '铁丝网围栏', 'scenery.item.fence.lattice': '花园格架',
      'scenery.item.wall.glass': '玻璃屏风', 'scenery.item.wall.balustrade': '石栏杆',
      'scenery.item.pirate.barrels': '朗姆酒桶', 'scenery.item.pirate.cannon': '旧大炮', 'scenery.item.pirate.lookout': '瞭望塔',
      'scenery.item.pirate.chest': '藏宝箱', 'scenery.item.pirate.palisade': '圆木栅墙', 'scenery.item.pirate.flag': '骷髅旗',
      'scenery.item.spooky.grave': '歪斜墓碑', 'scenery.item.spooky.pumpkins': '南瓜灯', 'scenery.item.spooky.crypt': '青苔墓穴',
      'scenery.item.spooky.lamp': '幽灵灯', 'scenery.item.spooky.fence': '尖刺铁栏', 'scenery.item.spooky.gate': '墓园大门',
      'scenery.item.jungle.totem': '雕花木柱', 'scenery.item.jungle.idol': '巨石头像', 'scenery.item.jungle.temple': '阶梯神庙',
      'scenery.item.jungle.torch': '提基火把', 'scenery.item.jungle.gate': '藤蔓拱门', 'scenery.item.jungle.ruin': '倾倒石柱',
    },
  });
})();
