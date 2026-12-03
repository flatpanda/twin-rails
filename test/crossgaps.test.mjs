// Stage 5b: what crosses modules (integration of the finished stage 5a, and
// the critic's gaps 3, 10, 14 and 25).
const must = (r, what) => { if (!r || !r.ok) throw new Error(what + ': ' + (r && r.err)); return r; };

export default async function (G, t) {
  const R = G.rides, T = G.track;
  const U = { unlocked: true };
  const FREE = { free: true, unlocked: true };
  // a plain sandbox park with a gate; the land behind the gate cleared
  const park = (o) => {
    G.scenarios.startSandbox(Object.assign({ style: 'plains', size: 80, seed: 9, noMoney: false, allUnlocked: true }, o || {}));
    const e = G.paths.entrances()[0];
    G.terrain.clear({ x0: e.x - 20, y0: e.y - 50, x1: e.x + 20, y1: e.y - 1 }, FREE);
    return e;
  };
  const flat = (o) => G.newGame(Object.assign({ seed: 11, mapSize: 64, generator: G.mapgen.flat, noMoney: true }, o || {}));

  // ---- a kart track starts with a field of karts, a car ride with several cars (they came with one)
  {
    flat();
    const karts = R.get(must(T.placeDesign({ design: 'hairpinCircuit', x: 24, y: 30, dir: 1 }, U), 'karts').id);
    t.eq(karts.op.trains, 6, 'six karts');
    t.eq(R.capacity(karts), 6);
    must(R.setStatus({ id: karts.id, status: 'testing' }), 'test the karts');
    G.sim.step(5);
    t.eq(karts.tk.trains.length, 6, 'all of them on the track');
    const cars = R.get(must(T.placeDesign({ design: 'countryLane', x: 24, y: 44, dir: 1 }, U), 'cars').id);
    t.eq(cars.op.trains, 4, 'four cars');
    const coaster = R.get(must(T.placeDesign({ design: 'pebbleRun', x: 10, y: 12, dir: 1 }, U), 'coaster').id);
    t.eq(coaster.op.trains, 1, 'a coaster starts with one train as before');
    // a short kart track takes what it has room for
    const small = R.get(must(T.placeDesign({ design: { type: 'goKarts', pieces: 'stn*2 tr1 tr1 s00*2 tr1 tr1', entrance: [0, -1], exit: [1, -1] }, x: 50, y: 10, dir: 1 }, U), 'small').id);
    must(R.setStatus({ id: small.id, status: 'testing' }), 'test the small track');
    G.sim.step(5);
    t.ok(small.op.trains >= 1 && small.op.trains < 6 && small.op.trains === G.trains.maxTrains(small), 'a short track holds fewer: ' + small.op.trains);
  }

  // ---- a coaster that a scenario sets up has a queue line that can feed a train
  {
    const gate = park();
    const b = new G.scenarios.Builder(gate, FREE);
    b.flat(-18, 1, 18, 34);
    b.street(0, 1, 0, 30);
    const ride = b.design('pebbleRun', 12, {});
    t.ok(ride && !b.log.length, 'built: ' + b.log.join('; '));
    G.sim.step(2);
    t.ok(R.queueTiles(ride).length >= 4, 'queue tiles: ' + R.queueTiles(ride).length);
    t.ok(R.queueCapacity(ride) >= 12, 'places in line: ' + R.queueCapacity(ride));
  }

  // ---- critic gap 3: building clears small scenery for its removal price
  {
    const M = G.map, SC = G.scenery, P = G.paths;
    const trees = (x, y) => M.elementsAt(x, y).filter((e) => e.t === 'scenery').length;
    const money = () => G.finance.cash();
    flat({ noMoney: false, cash: 5000000 });
    t.eq(G.prefs.get('clearScenery'), true, 'on by default');
    // a path over a birch the player planted: the birch goes, its refund comes off the price
    must(SC.place({ id: 'tree.birch', x: 20, y: 20, q: 0 }), 'birch');
    must(SC.place({ id: 'tree.birch', x: 20, y: 20, q: 2 }), 'second birch');
    const bare = must(P.place({ x: 21, y: 20, style: 'tarmac' }, { test: true }), 'path on grass').cost;
    const back = -must(SC.remove({ x: 20, y: 20, q: 0 }, { test: true }), 'refund').cost;
    t.ok(back > 0, 'a planted tree gives a refund');
    const probe = must(P.place({ x: 20, y: 20, style: 'tarmac' }, { test: true }), 'path over the birches');
    t.eq(probe.cleared.length, 2, 'both pieces of the tile');
    t.eq(probe.clearCost, -2 * back);
    t.eq(probe.cost, bare - 2 * back, 'the price says so');
    t.eq(trees(20, 20), 2, 'a test removes nothing');
    const before = money();
    must(P.place({ x: 20, y: 20, style: 'tarmac' }), 'path over the birches');
    t.eq(trees(20, 20), 0, 'gone');
    t.ok(P.at(20, 20), 'the path lies');
    t.eq(before - money(), bare - 2 * back, 'paid once, with the removal in it');
    // a tree that grew there costs nothing to clear
    must(SC.place({ id: 'tree.oak', x: 24, y: 20 }, { free: true }), 'oak');
    M.elementsAt(24, 20).filter((e) => e.t === 'scenery')[0].n = 1;
    t.eq(must(P.place({ x: 24, y: 20, style: 'tarmac' }, { test: true }), 'path over wild oak').cost, bare);
    // a ride: every tree of its footprint; what the ride is worth does not change
    const type = G.rides.type('carousel'), plain = must(R.build({ type: 'carousel', x: 30, y: 30, dir: 0 }, Object.assign({ test: true }, U)), 'ride').cost;
    must(SC.place({ id: 'tree.oak', x: 30, y: 30 }), 'oak'); must(SC.place({ id: 'shrub.box', x: 31, y: 31, q: 1 }), 'box'); must(SC.place({ id: 'bed.tulip', x: 32, y: 32 }), 'tulips');
    const rb = must(R.build({ type: 'carousel', x: 30, y: 30, dir: 0 }, U), 'ride on scenery');
    t.eq(rb.cleared.length, 3);
    t.ok(rb.cost < plain, 'refunds taken off: ' + rb.cost + ' against ' + plain);
    const ride = R.get(rb.id);
    t.eq(ride.cost, plain, 'the ride is worth what a ride costs');
    t.eq(trees(30, 30) + trees(31, 31) + trees(32, 32), 0);
    // its hut
    const spot = R.hutSpots(ride, 'entrance')[0];
    must(SC.place({ id: 'tree.fir', x: spot.x, y: spot.y }), 'fir on the hut spot');
    const hut = must(R.placeHut({ id: ride.id, role: 'entrance', x: spot.x, y: spot.y, dir: spot.dir }), 'hut on a fir');
    t.eq(hut.cleared.length, 1); t.eq(trees(spot.x, spot.y), 0);
    // a wall stays (a path may share its tile, a ride may not), and so does a big piece
    must(SC.place({ id: 'star.fence', x: 40, y: 40, e: 0 }, { free: true }), 'fence');
    t.eq(R.build({ type: 'carousel', x: 40, y: 40, dir: 0 }, U).err, 'err.obstructed', 'a fence is not cleared');
    must(SC.place({ id: 'star.rocket', x: 46, y: 46, dir: 0 }, { free: true }), 'rocket');
    t.eq(P.place({ x: 47, y: 47, style: 'tarmac' }).err, 'err.obstructed', 'a landmark is not cleared');
    t.eq(type.w > 0, true);
    // track: the first piece, the next piece, a whole design with its huts
    must(SC.place({ id: 'tree.pine', x: 10, y: 50, q: 0 }), 'pine'); must(SC.place({ id: 'tree.pine', x: 11, y: 50, q: 3 }), 'pine');
    const st = must(T.start({ type: 'pocketCoaster', x: 10, y: 50, dir: 1 }, U), 'station on a pine');
    t.eq(st.cleared.length, 1); t.eq(R.get(st.id).cost, st.cost - st.clearCost);
    const ad = must(T.add({ id: st.id, piece: 'stn' }, U), 'next piece on a pine');
    t.eq(ad.cleared.length, 1); t.eq(trees(11, 50), 0);
    t.eq(R.get(st.id).cost, st.cost - st.clearCost + ad.cost - ad.clearCost);
    const clean = must(T.placeDesign({ design: 'pebbleRun', x: 14, y: 6, dir: 1 }, Object.assign({ test: true }, U)), 'design');
    let planted = 0;
    for (const part of clean.parts) if (!trees(part.x, part.y) && planted < 6 && SC.place({ id: 'tree.oak', x: part.x, y: part.y }).ok) planted++;
    for (const h of clean.huts) if (SC.place({ id: 'shrub.rose', x: h.x, y: h.y, q: 0 }).ok) planted++;
    const pd = must(T.placeDesign({ design: 'pebbleRun', x: 14, y: 6, dir: 1 }, U), 'design over trees');
    t.eq(pd.cleared.length, planted, 'all of them: ' + planted);
    t.ok(planted >= 7 && pd.cost < clean.cost);
    t.eq(R.get(pd.id).cost, clean.cost);
    t.ok(R.get(pd.id).entrance && R.get(pd.id).exit, 'huts placed');
    // switched off: as it was
    must(SC.place({ id: 'tree.oak', x: 50, y: 20 }), 'oak');
    G.prefs.set('clearScenery', false);
    t.eq(P.place({ x: 50, y: 20, style: 'tarmac' }).err, 'err.obstructed', 'option off');
    t.eq(R.build({ type: 'carousel', x: 49, y: 19, dir: 0 }, U).err, 'err.obstructed');
    G.prefs.set('clearScenery', true);
    t.eq(P.place({ x: 50, y: 20, style: 'tarmac' }, { noClear: true }).err, 'err.obstructed', 'or for one call');
    must(P.place({ x: 50, y: 20, style: 'tarmac' }), 'on again');
    // not enough money for path and nothing lost
    G.finance.spend(money() - 10, 'construction');
    must(SC.place({ id: 'tree.oak', x: 52, y: 20 }, { free: true }), 'oak');
    M.elementsAt(52, 20).filter((e) => e.t === 'scenery')[0].n = 1;
    t.eq(P.place({ x: 52, y: 20, style: 'tarmac' }).err, 'err.noMoney');
    t.eq(trees(52, 20), 1, 'the tree stays when the path cannot be paid');
  }

  // ---- critic gap 14: on-ride photos; souvenirs follow the mood
  {
    // a street of flat rides, a looping coaster with a photo point, a souvenir shop; `wx` all year
    const photoPark = (wx) => {
      const H = t.fresh(), e = (() => {
        H.scenarios.startSandbox({ style: 'plains', size: 80, seed: 9, noMoney: false, allUnlocked: true });
        const g = H.paths.entrances()[0];
        H.terrain.clear({ x0: g.x - 30, y0: g.y - 50, x1: g.x + 30, y1: g.y - 1 }, FREE);
        return g;
      })();
      const b = new H.scenarios.Builder(e, FREE), q = { gap: 5 };
      b.flat(-30, 1, 30, 48); b.street(0, 1, 0, 40);
      b.ride('carousel', -1, 3, q); b.ride('ship', 1, 3, q); b.ride('swing', -1, 8, q); b.ride('pendulum', 1, 9, q);
      const coaster = b.design('weathercock', 22, { gap: 5, price: 300 });
      b.shop('burgerBar', -1, 14); b.shop('sodaStand', 1, 14); b.shop('restroom', -1, 16); b.shop('cashMachine', -1, 18);
      const shop = b.shop('souvenirShop', 1, 16);
      b.furnish(0, 2, 0, 40, 2);
      for (const s of ['handyman', 'handyman', 'mechanic', 'mechanic']) H.staff.hire({ type: s }, FREE);
      H.park.setEntryFee({ fee: 500 });
      H.weather.setFixed(wx);
      if (b.log.length) throw new Error('photo park: ' + b.log.join('; '));
      return { H, coaster, shop };
    };
    const sunny = photoPark('sunny'), H = sunny.H, GU = H.guests, coaster = sunny.coaster;
    t.eq(coaster.photo, 1, 'the coaster has a photo point');
    // the chance follows excitement and cash
    const rich = { cash: 10000 }, mid = { cash: GU.PHOTO_PRICE * 3 }, poor = { cash: GU.PHOTO_PRICE - 1 };
    t.ok(GU.photoChance(rich, 8) > GU.photoChance(rich, 4) && GU.photoChance(rich, 4) > 0, 'more exciting, likelier');
    t.ok(GU.photoChance(mid, 8) < GU.photoChance(rich, 8) && GU.photoChance(mid, 8) > 0, 'less cash, less likely');
    t.eq(GU.photoChance(poor, 8), 0, 'no money, no photo');
    t.ok(GU.photoChance(rich, 20) <= 0.5, 'never a certainty');
    H.sim.step(6 * 30 * H.C.TICKS_PER_DAY);                       // March to August
    const sold = coaster.st.ph | 0, riders = coaster.st.cust;
    t.ok(sold >= 8 && sold < riders * 0.6, 'photos sold: ' + sold + ' to ' + riders + ' riders');
    t.eq(GU.totals().photos, sold, 'counted by the guests too');
    t.eq(coaster.st.inc, riders * coaster.price + sold * GU.PHOTO_PRICE, 'the income is booked to the ride, on top of its fares');
    const holders = GU.list().filter((g) => g.inv.photo);
    t.ok(holders.length > 0 && holders.length <= sold, 'guests carry their photos: ' + holders.length);
    t.ok(GU.list().some((g) => g.th.some((th) => th[0] === 'photo' && th[1] === coaster.id)), 'and say so');
    t.ok(H.rides.list().filter((r) => r !== coaster).every((r) => !r.st.ph), 'no camera, no photos');
    t.ok(/photo/i.test(H.i18n.tables.en['guest.th.photo']) && H.i18n.tables.zh['guest.th.photo'].includes('{name}'));
    // hats in the sun: the same park under cloud sells a fraction
    const cloudy = photoPark('cloudy');
    cloudy.H.sim.step(6 * 30 * cloudy.H.C.TICKS_PER_DAY);
    const hats = H.shops.soldOf(sunny.shop, 'hat'), dull = cloudy.H.shops.soldOf(cloudy.shop, 'hat');
    t.ok(hats >= 20 && hats >= 3 * Math.max(1, dull), 'hats sold in six months: ' + hats + ' in the sun, ' + dull + ' under cloud');
    t.ok(H.shops.itemValue('hat') > cloudy.H.shops.itemValue('hat'), 'and a hat is worth more in the sun');
    // a plush toy after a great ride: the wish takes the guest to the shop
    // (a guest strolling, or one on his way to a stall who is told to stroll: since guests fancy treats
    // there are moments when nobody in a park of 150 is without an errand)
    const g = GU.list().find((q) => q.s === GU.ST.WALK && !q.inv.plush && q.in) || GU.list().find((q) => q.s === GU.ST.GOSHOP && !q.inv.plush && q.in);
    t.ok(g, 'a guest strolling');
    g.s = GU.ST.WALK; g.tg = 0; g.wi = '';
    g.wp = H.state.clock.tick; g.cash = 6000; g.hap = 200; g.hun = 0; g.thi = 0; g.bat = 0; g.nau = 0; g.en = 200; g.t0 = H.state.clock.tick;
    let went = false;
    const plush0 = H.shops.soldOf(sunny.shop, 'plush');
    for (let i = 0; i < 2500 && !g.inv.plush; i++) { H.sim.step(1); if (g.s === GU.ST.GOSHOP && g.it === 'plush') went = true; }
    // (a guest who happens to stand at the shop when the wish comes buys there and then, without a walk:
    // seen once the stage-3 grass port moved this park)
    const bought = H.shops.soldOf(sunny.shop, 'plush') > plush0;
    t.ok((went || bought) && g.inv.plush === 1 && g.wp === undefined, 'he walks to the souvenir shop and buys one: ' + JSON.stringify({ went, bought, plush: g.inv.plush }));
    t.ok(H.shops.soldOf(sunny.shop, 'plush') >= 6, 'plush toys in six months: ' + H.shops.soldOf(sunny.shop, 'plush'));
    console.log('      six months: ' + sold + ' photos to ' + riders + ' riders; hats ' + hats + ' in the sun, ' + dull + ' under cloud; plush ' + H.shops.soldOf(sunny.shop, 'plush') + ' and ' + cloudy.H.shops.soldOf(cloudy.shop, 'plush'));
    // a save from before the photo point: riders without the fields ride on
    const text = H.save.serialize(), H2 = t.fresh();
    t.ok(H2.save.load(text).ok, 'the park loads');
    t.eq(H2.rides.get(coaster.id).st.ph, coaster.st.ph, 'the count is in the save');
  }

  // ---- critic gap 10, first step: transport rides transport
  {
    // A long park: six flat rides at the gate, four at the far end of a street of 74 tiles, shops at
    // both ends, and (lines) a monorail east of the street from row 19 out to row 56.
    const longPark = (lines) => {
      const H = t.fresh();
      H.scenarios.startSandbox({ style: 'plains', size: 112, seed: 9, noMoney: false, allUnlocked: true });
      const e = H.paths.entrances()[0];
      H.map.setOwnershipRect(2, 2, H.map.W - 3, e.y - 1, 1);
      H.terrain.clear({ x0: 2, y0: 2, x1: H.map.W - 3, y1: e.y - 1 }, FREE);
      const b = new H.scenarios.Builder(e, FREE), q = { gap: 4 };
      b.flat(-30, 1, 30, 75); b.street(0, 1, 0, 74);
      b.ride('carousel', -1, 3, q); b.ride('cups', 1, 3, q); b.ride('ship', -1, 8, q); b.ride('swing', 1, 8, q); b.ride('ferris', -1, 12, q); b.ride('spinner', 1, 13, q);
      b.ride('pendulum', -1, 63, q); b.ride('drop', 1, 63, q); b.ride('haunted', -1, 69, q); b.ride('bumper', 1, 69, q);
      b.shop('burgerBar', -1, 16); b.shop('sodaStand', 1, 16); b.shop('restroom', -1, 17); b.shop('infoKiosk', 1, 17);
      b.shop('burgerBar', -1, 52); b.shop('sodaStand', 1, 52); b.shop('restroom', -1, 53);
      b.furnish(0, 2, 0, 74, 3);
      let line = null;
      if (lines) {
        const r = must(H.track.placeDesign({ design: { type: 'monorail', pieces: 'stn*3 s00*34 stn*3 tr3 tr3 s00*40 tr3 tr3', entrance: [0, -1], exit: [37, -1] }, x: e.x + 6, y: e.y - 19, dir: 0 }, FREE), 'the line');
        line = H.rides.get(r.id);
        for (const h of [line.entrance, line.exit]) for (let k = 1; k <= 4; k++) b.path(k, e.y - h.y, h === line.entrance ? 'queueRed' : 'tarmac', 3);
        must(H.rides.setStatus({ id: line.id, status: 'open' }), 'open the line');
      }
      for (const s of ['handyman', 'handyman', 'handyman', 'handyman', 'mechanic', 'mechanic', 'mechanic']) H.staff.hire({ type: s }, FREE);
      H.park.setEntryFee({ fee: 700 });
      H.weather.setFixed('fair');
      if (b.log.length) throw new Error('long park: ' + b.log.join('; '));
      return { H, e, line };
    };
    const { H, e, line } = longPark(true), RR = H.rides, GU = H.guests;
    // the line: its length is part of what a ticket is worth; three trains, evenly round the circuit
    t.eq(RR.lineLength(line), 37, 'entrance to exit');
    t.eq(line.op.trains, 3, 'a monorail starts with three trains');
    H.sim.step(400);
    const L = H.track.rt(line).L, pos = line.tk.trains.map((tr) => tr.s).sort((a, c) => a - c);
    const gaps = pos.map((p, i) => ((pos[(i + 1) % pos.length] - p) % L + L) % L);
    t.ok(Math.min(...gaps) > L / 5, 'spread round the line, not in a convoy: ' + gaps.map((g) => Math.round(g)).join(' ') + ' of ' + Math.round(L) + ' m');
    {
      const H2 = t.fresh();
      H2.newGame({ seed: 11, mapSize: 64, generator: H2.mapgen.flat, noMoney: true });
      const oval = H2.rides.get(must(H2.track.placeDesign({ design: 'skyShuttle', x: 24, y: 30, dir: 1 }, U), 'sky shuttle').id);
      const same = H2.rides.get(must(H2.track.placeDesign({ design: { type: 'monorail', pieces: H2.track.design('skyShuttle').pieces, entrance: [0, -1], exit: [1, -1] }, x: 24, y: 50, dir: 1 }, U), 'a round trip').id);
      t.eq(H2.rides.lineLength(same) <= 2, true, 'huts side by side: no line');
      oval.ratings = same.ratings = { excitement: 2, intensity: 0.4, nausea: 0.2 };
      t.eq(H2.rides.rideValue(oval) - H2.rides.rideValue(same), 4 * (H2.rides.lineLength(oval) - H2.rides.lineLength(same)), 'four cents a tile');
      t.eq(H2.rides.lineLength(H2.rides.get(must(H2.rides.build({ type: 'carousel', x: 40, y: 10, dir: 0 }, U), 'carousel').id)), 0, 'no ride of another kind is a line');
      const karts = H2.rides.get(must(H2.track.placeDesign({ design: 'hairpinCircuit', x: 6, y: 8, dir: 1 }, U), 'karts').id);
      must(H2.rides.setStatus({ id: karts.id, status: 'testing' }), 'karts'); H2.sim.step(3);
      const ks = karts.tk.trains.map((tr) => tr.s), KL = H2.track.rt(karts).L;
      t.ok(ks.every((p, i) => !i || ((ks[i - 1] - p) % KL + KL) % KL < 6), 'karts still start on their grid');
    }
    H.sim.step(6 * 30 * H.C.TICKS_PER_DAY - 400);
    const tot = GU.totals(), custom = (r) => RR.stats(r).customers;
    const others = RR.list().filter((r) => RR.isAttraction(r) && r !== line), all = others.reduce((n, r) => n + custom(r), 0);
    const riders = custom(line), share = riders / (all + riders);
    console.log('      long park, six months: the monorail carried ' + riders + ' (' + (share * 100).toFixed(1) + ' % of all boardings), ' + (tot.hops || 0) + ' guests went on from it to the ride they took it for');
    t.ok(riders >= 60 && share >= 0.05, 'the line carries a real share: ' + riders + ' of ' + (all + riders));
    t.ok(tot.hops >= 20, 'guests take it to get to a ride and walk on from its exit: ' + tot.hops);
    t.ok(GU.list().some((g) => g.th.some((th) => th[0] === 'hop' && th[1] === line.id)), 'and say so');
    t.ok(!GU.list().some((g) => g.th.some((th) => th[0] === 'dull' && th[1] === line.id)), 'nobody calls the monorail dull');
    t.ok(RR.stats(line).profit > -15000, 'at its default price it about pays its way: ' + RR.stats(line).profit);
    // a hopping guest: set down at the gate end with the far ride in mind
    const far = others.find((r) => r.type === 'pendulum');
    t.ok(e.y - far.y > 55 && far.status === 'open');
    t.ok(H.i18n.tables.zh['guest.th.hop'].includes('{name}') && H.i18n.tables.en['guest.th.hop'].includes('{name}'));
    // a save in the middle of a journey loads and goes on
    const text = H.save.serialize(), H3 = t.fresh();
    t.ok(H3.save.load(text).ok, 'loads');
    H.sim.step(300); H3.sim.step(300);
    t.eq(H3.guests.totals().hops, H.guests.totals().hops, 'the loaded park and the running one stay in step');
    t.eq(H3.state.park.guests, H.state.park.guests);
  }

  // ---- critic gap 25: scenario rules that the actions honour and the briefing shows
  {
    const S = G.scenarios, M = G.map, SC = G.scenery;
    const withRules = S.list().filter((d) => d.rules);
    // (emerald: tier 4, Emerald Valley's no-advertising rule, G-SCEN item 2 of docs/fusion/PLAN.md 3.3)
    t.eq(withRules.map((d) => d.id + ':' + Object.keys(d.rules).join()).join(' '), 'ribbon:keepTrees foghorn:maxHeight frostfall:noMarketing emerald:noMarketing');
    t.ok(withRules.every((d) => d.tier >= 2), 'in tiers 2 to 4');
    for (const d of S.list()) {
      const lines = S.ruleLines(d.rules || {});
      t.eq(lines.length, Object.keys(d.rules || {}).length, d.id + ': a briefing line for every rule');
      for (const lang of ['en', 'zh']) for (const l of lines) t.ok(G.i18n.tables[lang][l.key], lang + ' ' + l.key);
    }
    const lang = G.i18n.lang;
    G.i18n.setLang('en', { noPersist: true });
    t.eq(G.tv(S.ruleLines({ maxHeight: 25 })[0]), 'Nothing may be built higher than 20 m above the ground');
    G.i18n.setLang(lang, { noPersist: true });
    const start = (id) => { must(S.start(id, { force: true, quiet: true }), 'start ' + id); return G.paths.entrances()[0]; };
    const wild = (cat) => { for (let i = 0; i < M.W * M.H; i++) if (M.own[i] === 1) for (const el of M.els[i] || []) if (el.t === 'scenery' && el.n && (G.content.get('scenery', el.k).cat === 'tree') === (cat === 'tree')) return { x: i % M.W, y: (i / M.W) | 0, el }; return null; };
    const count = () => { let n = 0; for (let i = 0; i < M.W * M.H; i++) for (const el of M.els[i] || []) if (el.t === 'scenery' && el.n && G.content.get('scenery', el.k).cat === 'tree') n++; return n; };

    // no rules: a sandbox and the first scenario
    flat();
    t.eq(S.rule('keepTrees'), undefined); t.deepEq(S.rules(), {});
    start('meadow');
    t.deepEq(S.rules(), {});
    const free = wild('tree');
    t.ok(free && SC.remove({ x: free.x, y: free.y, el: free.el }, { test: true }).ok, 'elsewhere a wild tree may go');

    // ---- Ribbon River: the trees that grow there stay
    start('ribbon');
    t.eq(S.rule('keepTrees'), true);
    const tree = wild('tree'), before = count();
    t.ok(tree, 'a wild tree on park land');
    t.eq(SC.remove({ x: tree.x, y: tree.y, el: tree.el }).err, 'scn.err.keepTrees', 'it may not be removed');
    t.eq(G.terrain.clear({ x0: tree.x, y0: tree.y, x1: tree.x, y1: tree.y }).ok && count() < before, false, 'the bulldozer leaves it');
    const pr = G.paths.place({ x: tree.x, y: tree.y, style: 'tarmac' });
    t.ok(!pr.ok && count() === before, 'and no path is laid through it');
    t.eq(pr.err, 'scn.err.keepTrees', 'for the reason the rule gives');
    const shrub = wild('other');
    if (shrub) t.ok(SC.remove({ x: shrub.x, y: shrub.y, el: shrub.el }, { test: true }).ok, 'what is no tree may go');
    // his own planting he may take out again, and build over
    let spot = null;
    for (let i = 0; i < M.W * M.H && !spot; i++) { const x = i % M.W, y = (i / M.W) | 0; if (M.own[i] === 1 && SC.place({ id: 'tree.oak', x, y }, { test: true }).ok && G.paths.place({ x, y, style: 'tarmac' }, { test: true }).ok) spot = { x, y }; }
    must(SC.place({ id: 'tree.oak', x: spot.x, y: spot.y }, { free: true }), 'plant an oak');
    const laid = must(G.paths.place({ x: spot.x, y: spot.y, style: 'tarmac' }), 'a path over his own oak');
    t.eq(laid.cleared.length, 1);
    t.eq(count(), before, 'the wild trees all stand');
    // the rule is part of the save, and a save from before it plays on without
    let text = G.save.serialize(), H = t.fresh();
    t.ok(H.save.load(text).ok); t.eq(H.scenarios.rule('keepTrees'), true, 'kept by the save');
    const old = JSON.parse(JSON.stringify(G.save.deserialize(text)));
    delete old.scenarios.rules;
    H = t.fresh(); H.loadState(old);
    t.eq(H.scenarios.rule('keepTrees'), undefined, 'a park saved before the rule keeps playing without it');

    // ---- Foghorn Island: nothing higher than 20 m
    start('foghorn');
    t.eq(S.rule('maxHeight'), 25);
    const tall = R.types().filter((d) => d.kind === 'flat' && d.height > 25).map((d) => d.id), low = R.types().filter((d) => d.kind === 'flat' && d.height <= 25).map((d) => d.id);
    t.ok(tall.includes('ferris') && tall.includes('drop') && low.includes('carousel') && low.includes('ship'), 'tall: ' + tall.join());
    const site = (type) => { const ty = R.type(type); for (let i = 0; i < M.W * M.H; i++) { const x = i % M.W, y = (i / M.W) | 0; const r = R.build({ type, x, y, dir: 0 }, { test: true, unlocked: true, free: true }); if (r.ok) return { x, y }; } throw new Error('no site for ' + ty.id); };
    let at = site('ferris');
    const fr = R.build({ type: 'ferris', x: at.x, y: at.y, dir: 0 }, U);
    t.eq(fr.err, 'scn.err.maxHeight'); t.eq(fr.params.n, 20, 'the limit in metres');
    t.ok(R.build({ type: 'ferris', x: at.x, y: at.y, dir: 0 }, { test: true, free: true, unlocked: true }).ok, 'the scenario itself may (free)');
    at = site('carousel');
    t.ok(R.build({ type: 'carousel', x: at.x, y: at.y, dir: 0 }, Object.assign({ test: true }, U)).ok, 'a carousel fits under it');
    // track: a design that tops out above the limit, piece by piece too
    // (a site where the design stands, as the scenario itself could place it, and how high its top is there)
    const fits = (design) => { for (let i = 0; i < M.W * M.H; i += 3) { const x = i % M.W, y = (i / M.W) | 0, r = T.placeDesign({ design, x, y, dir: 1 }, { test: true, free: true, unlocked: true });
      if (r.ok) return { x, y, top: Math.max(...r.parts.map((q) => q.top - M.minZ(q.x, q.y))) }; } return null; };
    const p1 = fits('firstLoop'), p2 = fits('pebbleRun');
    t.ok(p1 && p2 && p1.top > 25 && p2.top <= 25, 'sites for two coasters: ' + JSON.stringify([p1, p2]));
    t.eq(T.placeDesign({ design: 'firstLoop', x: p1.x, y: p1.y, dir: 1 }, Object.assign({ test: true }, U)).err, 'scn.err.maxHeight', 'First Loop (26 m) is too tall');
    t.ok(T.placeDesign({ design: 'pebbleRun', x: p2.x, y: p2.y, dir: 1 }, Object.assign({ test: true }, U)).ok, 'Pebble Run (13 m) is not');
    const st = must(T.start({ type: 'timberCoaster', x: p1.x, y: p1.y, dir: 1 }, U), 'a station');
    let err = null, n = 0;
    for (const piece of ['stn', 's0u', 'suU', 'sUU', 'sUU', 'sUU', 'sUU', 'sUU', 'sUU']) { const r = T.add({ id: st.id, piece }, U); if (!r.ok) { err = r.err; break; } n++; }
    t.eq(err, 'scn.err.maxHeight', 'a lift hill stops at the limit after ' + n + ' pieces');
    const rt = T.rt(R.get(st.id));
    t.ok(rt.end.z - M.minZ(p1.x, p1.y) <= 25, 'no rail above 25 units');

    // ---- Frostfall Ridge: no advertising
    start('frostfall');
    t.eq(S.rule('noMarketing'), true);
    t.eq(G.marketing.start({ type: 'adPark', weeks: 2 }).err, 'scn.err.noMarketing');
    t.eq(G.marketing.active().length, 0);
    start('meadow');
    t.ok(G.marketing.start({ type: 'adPark', weeks: 2 }, { test: true }).ok, 'elsewhere a campaign may start');
  }
}
