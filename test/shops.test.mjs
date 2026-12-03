// Shops, stalls and facilities: catalogue, placement, selling, prices,
// ledger entries, statistics, save / load.
export default async function (G, t) {
  const R = G.rides, S = G.shops, M = G.map, U = { unlocked: true };
  G.newGame({ seed: 5, mapSize: 24, generator: G.mapgen.flat });

  // catalogue
  const types = R.types().filter((d) => d.kind === 'shop' || d.kind === 'facility');
  t.ok(types.length >= 14, 'at least 14 shops and facilities');
  for (const d of types) {
    t.ok(G.i18n.has(d.nameKey) && G.i18n.has(d.descKey), 'strings for ' + d.id);
    t.eq(d.w * d.h, 1, 'one tile');
    t.ok(d.items.length > 0, 'sells something');
    for (const id of d.items) t.ok(S.item(id), d.id + ' item ' + id);
  }
  for (const it of S.items()) {
    t.ok(G.i18n.has(it.nameKey), 'item name ' + it.id);
    t.ok(it.defaultPrice >= it.stockCost, 'no loss at the default price: ' + it.id);
    t.ok(['food', 'drink', 'souvenir', 'info', 'service'].indexOf(it.kind) >= 0);
  }
  for (const need of ['restroom', 'firstAid', 'cashMachine', 'infoKiosk', 'balloonStall', 'souvenirShop']) t.ok(R.type(need), need);
  t.ok(S.item('umbrella') && S.item('map'));
  t.ok(types.some((d) => d.research.tier === 0 && d.items.some((i) => S.item(i).kind === 'food')), 'a food stall from the start');
  t.ok(types.some((d) => d.research.tier === 0 && d.items.some((i) => S.item(i).kind === 'drink')), 'a drink stall from the start');

  // placement: one tile, front towards dir
  const z = M.maxZ(5, 5), cash = G.finance.cash();
  if (G.paths && G.paths.place) G.paths.place({ x: 5, y: 6, style: G.content.list('path').find((d) => d.kind === 'path').id }, { free: true });
  else M.addElement(5, 6, { t: 'path', z, top: z + 4, kind: 'path', style: 'test', slope: -1 });
  const r = R.build({ type: 'burgerBar', x: 5, y: 5, dir: 2 }, U);
  t.ok(r.ok, 'build');
  const shop = R.get(r.id);
  t.eq(G.finance.cash(), cash - R.type('burgerBar').cost);
  t.eq(shop.status, 'open', 'trades at once');
  t.eq(M.findElements(5, 5, 'shop').length, 1);
  t.ok(S.isShop(shop));
  t.deepEq(S.front(shop), { x: 5, y: 6, z, connected: true }, 'front tile on the path');
  t.eq(R.build({ type: 'sodaStand', x: 5, y: 5, dir: 0 }, U).err, 'err.obstructed');
  const soda = R.get(R.build({ type: 'sodaStand', x: 8, y: 5, dir: 1 }, U).id);
  t.ok(!S.front(soda).connected, 'no path in front');
  t.eq(R.setStatus({ id: shop.id, status: 'testing' }).err, 'err.badValue', 'shops have no test mode');

  // selling
  const burger = S.item('burger');
  const led = () => ({ shops: G.finance.current().v.shops || 0, stock: G.finance.current().v.stock || 0 });
  const l0 = led();
  const sale = S.sell(shop, 'burger', 42);
  t.ok(sale.ok, 'sale');
  t.eq(sale.price, burger.defaultPrice, 'the buyer is told the price');
  t.eq(sale.effects.hunger, burger.effects.hunger);
  t.eq(sale.litter, 'wrapper');
  t.eq(led().shops - l0.shops, burger.defaultPrice, 'income booked');
  t.eq(led().stock - l0.stock, -burger.stockCost, 'stock cost booked');
  t.eq(S.sell(shop, 'soda', 42).err, 'shop.err.noItem');
  t.ok(S.setPrice({ id: shop.id, item: 'burger', price: 300 }).ok);
  t.eq(S.setPrice({ id: shop.id, item: 'soda', price: 300 }).err, 'shop.err.noItem');
  t.eq(S.setPrice({ id: shop.id, item: 'burger', price: 999999 }).err, 'err.badValue');
  t.eq(S.priceOf(shop, 'burger'), 300);
  t.eq(S.sell(shop, 'burger', 43).price, 300, 'new price charged');
  t.eq(S.soldOf(shop, 'burger'), 2);
  const l1 = led();
  t.eq(S.sell(shop, 'burger', 43, 0).price, 0, 'voucher: price override');
  t.eq(led().shops - l1.shops, 0);
  t.eq(S.soldOf(shop, 'burger'), 3);
  const st = R.stats(shop);
  t.eq(st.customers, 3);
  t.eq(st.income, burger.defaultPrice + 300);
  t.eq(st.costs, burger.stockCost * 3);
  t.ok(st.incomePerHour > 0 && st.incomePerMonth > st.incomePerHour, 'income a month, and per ride hour for older callers');
  t.eq(S.marginOf(shop, 'burger'), 300 - burger.stockCost, 'what a sale leaves');
  // queries
  t.deepEq(S.selling('food').map((s) => s.id), [shop.id]);
  t.deepEq(S.selling('soda').map((s) => s.id), [soda.id]);
  t.ok(S.canSell(shop, 'burger') && !S.canSell(shop, 'soda'));
  if (G.nav) {
    t.eq(G.nav.next('sells:food', 5, 6, z), G.nav.ARRIVED, 'nav target for a kind of item');
    t.eq(G.nav.next('item:burger', 5, 6, z), G.nav.ARRIVED, 'nav target for one item');
    t.eq(G.nav.next(R.navId(shop), 5, 6, z), G.nav.ARRIVED, 'nav target shop:<id>');
  }
  R.setStatus({ id: shop.id, status: 'closed' });
  t.eq(S.sell(shop, 'burger', 44).err, 'shop.err.closed');
  t.eq(S.selling('food').length, 0);
  if (G.nav) t.eq(G.nav.next('sells:food', 5, 6, z), G.nav.NONE, 'closed shops are no target');
  R.setStatus({ id: shop.id, status: 'open' });
  // weather changes what things are worth
  const v0 = S.itemValue('umbrella'), weather = G.weather;
  G.weather = { get: () => ({ kind: 'rain', rain: 1, temp: 10 }) };
  t.ok(S.itemValue('umbrella') > v0 * 1.5, 'umbrellas in the rain');
  G.weather = weather;
  // facilities
  const wc = R.get(R.build({ type: 'restroom', x: 12, y: 12, dir: 0 }, U).id);
  t.eq(wc.kind, 'facility');
  const use = S.sell(wc, 'restroom', 45);
  t.eq(use.price, 0);
  t.eq(use.effects.bathroom, -100);
  const atm = R.get(R.build({ type: 'cashMachine', x: 14, y: 12, dir: 0 }, U).id);
  t.ok(S.sell(atm, 'cash', 45).effects.cash > 0);

  // running costs only while open
  R.setStatus({ id: soda.id, status: 'closed' });
  const c0 = shop.st.cost, s0 = soda.st.cost;
  G.sim.step(G.C.TICKS_PER_DAY * 24);
  t.near(shop.st.cost - c0, R.type('burgerBar').runCost, 2);
  t.eq(soda.st.cost, s0, 'closed shops cost nothing');

  // demolish: a stall that never sold anything pays back its whole price,
  // one that has had a customer its depreciated worth (a free visit counts)
  t.ok(!R.used(soda) && G.state.clock.tick - soda.built > G.C.TICKS_PER_DAY, 'the soda stand is weeks old and never sold a cup');
  t.eq(R.refund(soda), soda.cost, 'unused stall: full refund');
  t.ok(R.used(shop) && R.refund(shop) < shop.cost, 'a stall with customers sells at a loss');
  t.eq(R.demolish({ id: shop.id }, { test: true }).cost, -R.valueOf(shop), 'namely for its depreciated worth');
  const fresh = R.get(R.build({ type: 'sodaStand', x: 16, y: 5, dir: 1 }, U).id);
  t.eq(R.refund(fresh), fresh.cost);
  t.ok(S.sell(fresh, 'soda', 46).ok, 'one sale on the day it was built');
  t.ok(R.refund(fresh) <= fresh.cost * 0.75, 'and the full refund is gone: ' + R.refund(fresh));
  t.ok(R.used(wc) && R.refund(wc) < wc.cost, 'a restroom visit is free but it is a customer');
  const paid = G.finance.cash();
  t.ok(R.demolish({ id: soda.id }).ok);
  t.eq(G.finance.cash() - paid, soda.cost, 'refund paid');
  t.eq(M.findElements(8, 5, 'shop').length, 0);
  t.ok(R.demolish({ id: fresh.id }).ok);
  const text = G.save.serialize(), G2 = t.fresh();
  t.ok(G2.save.load(text).ok);
  t.deepEq(G2.rides.get(shop.id), shop, 'shop survives a save');
  t.eq(G2.shops.sell(G2.rides.get(shop.id), 'burger', 1).price, 300);

  // sold a month, item by item: the rate of the last rolling month, like a ride's customers
  const kiosk = R.get(R.build({ type: 'infoKiosk', x: 16, y: 12, dir: 0 }, U).id);
  t.eq(S.soldPerMonth(kiosk, 'map'), 0); t.eq(S.soldPerMonth(kiosk, 'umbrella'), 0);
  let maps = 0, umbrellas = 0;
  for (let d = 0; d < 60; d += 3) {                    // two months: a map every three days, an umbrella every nine
    t.ok(S.sell(kiosk, 'map', 600 + d).ok); maps++;
    if (d % 9 === 0) { t.ok(S.sell(kiosk, 'umbrella', 700 + d).ok); umbrellas++; }
    G.sim.step(3 * G.C.TICKS_PER_DAY);
  }
  t.eq(S.soldOf(kiosk, 'map'), maps); t.eq(S.soldOf(kiosk, 'umbrella'), umbrellas);
  t.ok(Math.abs(S.soldPerMonth(kiosk, 'map') - 10) <= 1, 'ten maps a month: ' + S.soldPerMonth(kiosk, 'map'));
  t.ok(Math.abs(S.soldPerMonth(kiosk, 'umbrella') - 10 / 3) <= 1, 'three or four umbrellas: ' + S.soldPerMonth(kiosk, 'umbrella'));
  t.ok(Math.abs(R.stats(kiosk).customersPerMonth - S.soldPerMonth(kiosk, 'map') - S.soldPerMonth(kiosk, 'umbrella')) <= 1, 'together the customers of the month');
  t.near(R.stats(kiosk).costPerMonth, R.runCostPerMonth(kiosk) + 10 * S.item('map').stockCost + 10 / 3 * S.item('umbrella').stockCost, 80, 'costs a month: running and stock');
  t.eq(R.upkeepFactor(kiosk), 1, 'stalls do not age');
  // what each item earns a month, and that the items less the running cost are the stall's profit
  t.eq(S.earnsPerMonth(kiosk, 'map'), S.soldPerMonth(kiosk, 'map') * (S.priceOf(kiosk, 'map') - S.item('map').stockCost), 'an item earns its units at the price less the stock cost');
  t.ok(S.earnsPerMonth(kiosk, 'umbrella') > 0 && S.earnsPerMonth(kiosk, 'burger') === 0, 'nothing for what the stall does not sell');
  t.near(S.earnsPerMonth(kiosk, 'map') + S.earnsPerMonth(kiosk, 'umbrella') - R.runCostPerMonth(kiosk), R.stats(kiosk).profitPerMonth, 150, 'the items less the running cost: the profit of the month');
  G.sim.step(2 * R.MONTH);
  t.eq(S.soldPerMonth(kiosk, 'map'), 0, 'a month without a sale');
  // a shop saved before the monthly counts existed
  delete kiosk.sb;
  const G3 = t.fresh();
  t.ok(G3.save.load(G.save.serialize()).ok, 'an older save loads');
  const k3 = G3.rides.get(kiosk.id);
  t.eq(G3.shops.soldPerMonth(k3, 'map'), 0); t.ok(G3.shops.sell(k3, 'map', 1).ok);
  t.ok(G3.shops.soldPerMonth(k3, 'map') >= 1 && G3.shops.soldOf(k3, 'map') === maps + 1, 'and counts from now on');
  t.eq(G.errors.count, 0, 'no errors'); t.eq(G3.errors.count, 0);
}
