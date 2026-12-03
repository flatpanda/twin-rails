// scenery-more: the pieces of src/37-scenery-more.js (track P-SCENERY): the
// catalogue rows and names, the three new themed sets, research (every new
// piece can be invented or comes with one that can), placement of every
// piece on a flat map, the arches of the sets across a footpath, and a save
// round trip of a park holding all of them.
export default async function (G, t) {
  const M = G.map, SC = G.scenery;
  const def = (id) => G.content.get('scenery', id);
  const NEW = {
    tree: ['tree.beech', 'tree.poplar', 'tree.spruce', 'tree.eucalyptus', 'tree.dead'],
    plant: ['grass.tall'],
    wall: ['fence.chain', 'fence.lattice', 'wall.glass', 'wall.balustrade'],
    pirate: ['pirate.barrels', 'pirate.cannon', 'pirate.lookout', 'pirate.chest', 'pirate.palisade', 'pirate.flag'],
    spooky: ['spooky.grave', 'spooky.pumpkins', 'spooky.crypt', 'spooky.lamp', 'spooky.fence', 'spooky.gate'],
    jungle: ['jungle.totem', 'jungle.idol', 'jungle.temple', 'jungle.torch', 'jungle.gate', 'jungle.ruin'],
  };
  const all = [].concat(...Object.values(NEW));

  // ---- catalogue: the fixed scope of PLAN 3.8 is at most 29 new ids
  t.eq(all.length, 28, 'twenty-eight new pieces');
  t.ok(all.length <= 29, 'within the cap of 29');
  for (const id of all) {
    const d = def(id);
    t.ok(!!d, id + ' is in the catalogue');
    if (!d) continue;
    t.ok(d.cost > 0 && d.h > 0 && d.score > 0, id + ' numbers');
    const names = {};
    for (const lang of ['en', 'zh']) {
      G.i18n.setLang(lang);
      names[lang] = G.t(d.nameKey);
      t.ne(names[lang], d.nameKey, id + ' has a name in ' + lang);
    }
    t.ne(names.en, names.zh, id + ' is translated');
  }
  G.i18n.setLang('en');
  for (const id of NEW.tree) t.eq(def(id).cat, 'tree', id + ' is a tree');
  for (const id of NEW.wall) t.eq(def(id).place, 'wall', id + ' stands on a tile edge');
  for (const set of ['pirate', 'spooky', 'jungle']) {
    t.ok(SC.SETS.indexOf(set) >= 0, set + ' is a themed set');
    G.i18n.setLang('zh'); const zh = G.t('scenery.set.' + set);
    G.i18n.setLang('en'); const en = G.t('scenery.set.' + set);
    t.ok(en !== 'scenery.set.' + set && zh !== 'scenery.set.' + set && en !== zh, set + ' set name in both languages');
    const pieces = SC.list('theme').filter((d) => d.set === set).map((d) => d.id).sort();
    t.eq(pieces.join(), NEW[set].slice().sort().join(), set + ' holds its six pieces');
    t.eq(pieces.filter((id) => def(id).place === 'big').length, 1, set + ' has one big piece (its button in the set bar)');
    t.ok(pieces.some((id) => def(id).place === 'wall'), set + ' has an edge piece');
  }
  t.eq(SC.SETS.length, new Set(SC.SETS).size, 'no set twice');

  // ---- research: the researched pieces are in the pool of a game with research,
  // the others are free or come with a researched piece of the same set
  G.scenarios.profile.unlockAll(true);
  const withResearch = G.scenarios.list().find((sc) => {
    if (sc.park) return false;
    G.scenarios.start(sc.id, { force: true, quiet: true });
    const r = G.state.research;
    return r && !r.allUnlocked && !r.restricted && r.pool.length > 0;
  });
  t.ok(!!withResearch, 'a classic scenario with an open research pool');
  if (withResearch) {
    const r = G.state.research;
    for (const id of all) {
      const d = def(id), lead = d.unlock ? def(d.unlock) : d;
      if (lead.research) {
        t.ok(r.pool.indexOf('scenery:' + lead.id) >= 0, id + ': ' + lead.id + ' is in the research pool');
        t.ok(!SC.available(id), id + ' is not there before it is invented');
      } else t.ok(SC.available(id), id + ' is there from the start');
    }
    // the new pieces come last: everything before them is researched in the order it was
    const firstNew = r.pool.findIndex((k) => all.indexOf(k.split(':').pop()) >= 0);
    t.ok(firstNew >= 0 && r.pool.slice(firstNew).every((k) => all.indexOf(k.split(':').pop()) >= 0 || (def(k.split(':').pop()) || {}).research), 'the new pieces sit at the end of the pool');
    for (const id of all) { const d = def(id); if (d.research) G.research.unlock('scenery', id, true); }
    for (const id of all) t.ok(SC.available(id), id + ' is available once its lead piece is invented');
  }

  // ---- placement on a flat map
  G.content.available = () => true;
  G.newGame({ seed: 3, mapSize: 32, generator: G.mapgen.flat });
  G.finance.setCash(5e7);
  let x = 2, y = 2;
  const spot = (w) => { if (x + w > 30) { x = 2; y += 4; } const s = { x, y }; x += w + 1; return s; };
  for (const id of all) {
    const d = def(id), s = spot(d.place === 'big' ? d.w : 1);
    const a = { id, x: s.x, y: s.y, dir: 1 };
    if (d.place === 'quad') a.q = 2;
    if (d.place === 'wall') a.e = 2;
    const r = SC.place(a);
    t.ok(r.ok, 'place ' + id + (r.ok ? '' : ': ' + r.err));
  }
  // every recolourable new piece takes a colour
  for (const id of all.filter((id) => def(id).col && def(id).place !== 'wall')) {
    const s = spot(1), r = SC.place({ id, x: s.x, y: s.y, q: 0, col: '#3f7fe0' });
    t.ok(r.ok && r.el && r.el.col === '#3f7fe0', id + ' can be repainted');
  }

  // ---- the gates of the sets stand across a footpath, the fences do not
  const px = 6, py = 26;
  t.ok(G.paths.place({ x: px, y: py, style: 'paving' }, { free: true }).ok, 'a path');
  t.ok(G.paths.place({ x: px, y: py + 1, style: 'paving' }, { free: true }).ok, 'and its neighbour');
  t.eq(SC.place({ id: 'spooky.fence', x: px, y: py, e: 2 }).err, 'scenery.err.acrossPath', 'a railing cannot block the path');
  t.eq(SC.place({ id: 'pirate.palisade', x: px, y: py, e: 2 }, { test: true }).err, 'scenery.err.acrossPath', 'nor a palisade');
  for (const id of ['spooky.gate', 'jungle.gate']) {
    const r = SC.place({ id, x: px, y: py, e: 2 }, { test: true });
    t.ok(r.ok, id + ' stands across the path');
  }

  // ---- a save holds every piece
  const h0 = G.debug.hash(), n0 = SC.totals().count;
  const blob = G.save.serialize();
  G.newGame({ seed: 9, mapSize: 24, generator: G.mapgen.flat });
  const lr = G.save.load(blob);
  t.ok(lr && lr.ok, 'the save loads');
  t.eq(G.debug.hash(), h0, 'same state after the round trip');
  t.eq(SC.totals().count, n0, 'same number of pieces');
}
