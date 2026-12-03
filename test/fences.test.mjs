// Fences that are fences: an edge piece without a way through cannot be
// placed across a footpath; an arch or a gate can.
export default async function (G, t) {
  const M = G.map, SC = G.scenery, P = G.paths;
  G.content.available = () => true;
  G.newGame({ seed: 6, mapSize: 24, generator: G.mapgen.flat, scenario: { cash: 50000000 } });
  // a street along y = 10 from x = 4 to 9, and a lone path tile at (12, 10)
  for (let x = 4; x <= 9; x++) t.ok(P.place({ x, y: 10, style: 'tarmac' }, { free: true }).ok);
  t.ok(P.place({ x: 12, y: 10, style: 'tarmac' }, { free: true }).ok);
  const walls = SC.list().filter((d) => d.place === 'wall');
  const open = walls.filter((d) => d.open).map((d) => d.id).sort();
  t.eq(open.join(), 'arch.brick,gear.arch,hedge.arch,jungle.gate,reef.gate,spooky.gate,star.gate,story.gate', 'the pieces with a way through');
  // the edge between (6, 10) and (7, 10): which edge number is it? The one whose neighbour is x + 1.
  const E = [0, 1, 2, 3].find((e) => G.DX[e] === 1 && G.DY[e] === 0), W = (E + 2) & 3, N = [0, 1, 2, 3].find((e) => G.DX[e] === 0 && G.DY[e] === -1);
  for (const d of walls) {
    const across = SC.place({ id: d.id, x: 6, y: 10, e: E }, { test: true });
    if (d.open) t.ok(across.ok, d.id + ' may stand across the path: ' + (across.err || ''));
    else t.eq(across.err, 'scenery.err.acrossPath', d.id + ' may not stand across the path');
    t.ok(SC.place({ id: d.id, x: 6, y: 10, e: N }, { test: true }).ok, d.id + ' may stand along the path');
  }
  // from the other tile of the same edge, the same answer
  t.eq(SC.place({ id: 'fence.timber', x: 7, y: 10, e: W }, { test: true }).err, 'scenery.err.acrossPath');
  // the end of the street and a lone tile: no path crosses their edges
  t.ok(SC.place({ id: 'fence.timber', x: 9, y: 10, e: E }).ok, 'a fence at the end of a street');
  t.ok(SC.place({ id: 'wall.brick', x: 12, y: 10, e: E }).ok, 'a wall beside a lone path tile');
  // an arch across the street stands; a fence along it stands; rotating the fence skips the edges a path crosses
  t.ok(SC.place({ id: 'hedge.arch', x: 6, y: 10, e: E }).ok);
  t.ok(SC.place({ id: 'fence.picket', x: 5, y: 10, e: N }).ok);
  const fence = M.elementsAt(5, 10).find((o) => o.t === 'scenery.wall');
  t.ok(SC.rotate({ x: 5, y: 10, el: fence }).ok, 'the fence moves to another edge');
  t.ok(fence.e !== E && fence.e !== W, 'not onto an edge the street crosses: edge ' + fence.e);
  // the other way round: a footpath laid through a standing fence takes the fence away and pays its
  // removal price back; an arch stays; a fence along the new path stays
  t.ok(P.place({ x: 10, y: 10, style: 'tarmac' }, { free: true }).ok && !M.elementsAt(9, 10).some((o) => o.t === 'scenery.wall' && o.e === E), 'the street grows through the fence at its end: the fence goes');
  t.ok(P.place({ x: 12, y: 14, style: 'tarmac' }, { free: true }).ok && SC.place({ id: 'wall.brick', x: 12, y: 14, e: E }).ok && SC.place({ id: 'fence.picket', x: 13, y: 14, e: N }).ok);
  t.ok(SC.place({ id: 'hedge.arch', x: 12, y: 14, e: W }).ok, 'an arch on the other side');
  const cash = G.finance.cash(), cost = P.place({ x: 13, y: 14, style: 'tarmac' }, { test: true }).cost, wb = SC.list().find((d) => d.id === 'wall.brick'), back = Math.round(wb.cost * wb.refund);
  t.ok(P.place({ x: 13, y: 14, style: 'tarmac' }).ok && P.place({ x: 11, y: 14, style: 'tarmac' }).ok);
  t.ok(!M.elementsAt(12, 14).some((o) => o.t === 'scenery.wall' && o.e === E), 'a path laid beyond the wall takes the wall away');
  t.eq(cash - G.finance.cash(), 2 * cost - back, 'for its removal price');
  t.ok(M.elementsAt(12, 14).some((o) => o.t === 'scenery.wall' && o.e === W), 'the arch stays');
  t.ok(M.elementsAt(13, 14).some((o) => o.t === 'scenery.wall' && o.e === N), 'and so does the fence along the path');
  // the message exists in both languages
  for (const lang of ['en', 'zh']) { G.i18n.setLang(lang); t.ne(G.t('scenery.err.acrossPath'), 'scenery.err.acrossPath'); }
  G.i18n.setLang('en');
}
