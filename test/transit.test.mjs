// A line that transports (critic gap 10, the full step): a railway or monorail with several stations
// takes an entrance and an exit at each (R.platforms: the ride and its halts); guests board at any
// station and get off at the one they are bound for; a guest whose goal (a ride, a stall, the gate
// when he goes home) is far away takes the line; the fare is paid once a trip; a line with one pair
// of huts (a save made before the halts) works as it did.
const must = (r, what) => { if (!r || !r.ok) throw new Error(what + ': ' + (r && r.err)); return r; };

export default async function (G, t) {
  const FREE = { free: true, unlocked: true };

  // A long park: six flat rides behind the gate, four at the far end of a street of 74 tiles, stalls at
  // both ends, and a monorail east of the street between the two ends. pairs: 1 = an entrance at the
  // gate end and an exit at the far end (as before), 2 = both at both.
  // kind: 'chairlift' puts a chairlift (49-tracktypes-more.js, a cable that never stops) on the same line, with
  // as many chairs as it takes.
  const longPark = (pairs, kind, seed) => {
    const H = t.fresh();
    H.scenarios.startSandbox({ style: 'plains', size: 112, seed: seed || 9, noMoney: false, allUnlocked: true });
    const e = H.paths.entrances()[0];
    H.map.setOwnershipRect(2, 2, H.map.W - 3, e.y - 1, 1);
    H.terrain.clear({ x0: 2, y0: 2, x1: H.map.W - 3, y1: e.y - 1 }, FREE);
    const b = new H.scenarios.Builder(e, FREE), q = { gap: 4 };
    b.flat(-30, 1, 30, 75); b.street(0, 1, 0, 74);
    b.ride('carousel', -1, 9, q); b.ride('cups', 1, 9, q); b.ride('ship', -1, 14, q); b.ride('swing', 1, 14, q); b.ride('ferris', -1, 18, q); b.ride('spinner', 1, 19, q);
    b.ride('pendulum', -1, 63, q); b.ride('drop', 1, 63, q); b.ride('haunted', -1, 69, q); b.ride('bumper', 1, 69, q);
    b.shop('burgerBar', -1, 22); b.shop('sodaStand', 1, 22); b.shop('restroom', -1, 23); b.shop('infoKiosk', 1, 23);
    b.shop('burgerBar', -1, 52); b.shop('sodaStand', 1, 52); b.shop('restroom', -1, 53);
    b.furnish(0, 2, 0, 74, 3);
    const r = must(H.track.placeDesign({ design: { type: kind || 'monorail', pieces: 'stn*3 s00*50 stn*3 tr3 tr3 s00*56 tr3 tr3', entrance: [0, -1], exit: [53, -1] }, x: e.x + 14, y: e.y - 4, dir: 0 }, FREE), 'the line');
    const line = H.rides.get(r.id), en = line.entrance, ex = line.exit;
    if (pairs > 1) {
      // an exit two platform pieces along from the entrance, an entrance two along from the exit
      const spots = H.rides.hutSpots(line, 'exit'), near = (h) => spots.filter((s) => s.dir === h.dir && Math.abs(s.x - h.x) + Math.abs(s.y - h.y) === 2)[0];
      const s1 = near(en), s2 = near(ex);
      t.eq(must(H.rides.placeHut({ id: line.id, role: 'exit', x: s1.x, y: s1.y, dir: s1.dir }), 'second exit').added, true, 'an exit at the station of the entrance is one more');
      t.eq(must(H.rides.placeHut({ id: line.id, role: 'entrance', x: s2.x, y: s2.y, dir: s2.dir }), 'second entrance').added, true, 'and so is an entrance at the station of the exit');
    }
    for (const p of H.rides.platforms(line)) for (const role of ['entrance', 'exit']) { const h = p[role]; if (h) for (let k = 1; k <= 12; k++) b.path(k, e.y - h.y, role === 'entrance' ? 'queueRed' : 'tarmac', 3); }
    if (kind === 'chairlift') must(H.rides.setOption({ id: line.id, key: 'trains', value: 40 }), 'forty chairs');      // (a chair every 12 m)
    else must(H.rides.setOption({ id: line.id, key: 'trains', value: 5 }), 'five trains');          // (a long line: a train every 100 m)
    must(H.rides.setStatus({ id: line.id, status: 'open' }), 'open the line');
    for (const s of ['handyman', 'handyman', 'handyman', 'handyman', 'mechanic', 'mechanic', 'mechanic']) H.staff.hire({ type: s }, FREE);
    H.park.setEntryFee({ fee: 700 });
    H.weather.setFixed('fair');
    if (b.log.length) throw new Error('long park: ' + b.log.join('; '));
    // who boards where, bound for what; who gets off where
    // (fares: boardings and what they paid; back: riders let off without their trip, by a breakdown or
    // the line shutting, and the fares they paid)
    const board = {}, off = {}, h = H.rides.guestHandler(), ob = h.onBoard, oe = h.onExit, fares = { n: 0, paid: 0, back: 0, backPaid: 0, of: {} };
    h.onBoard = function (id, ride, price) {
      const res = ob.apply(this, arguments);
      if (ride === line && res !== false) {
        const g = H.guests.get(id), k = (g.hi ? 'far' : 'gate') + (g.nx ? (g.nx === -1 ? ':home' : ':goal') : ':trip'), fare = typeof res === 'number' ? res : price;
        board[k] = (board[k] || 0) + 1; fares.n++; fares.paid += fare; fares.of[id] = fare;
      }
      return res;
    };
    h.onExit = function (id, ride, info) {
      if (ride === line && info.reason === 'done') { const k = info.at === line.id ? 'far' : 'gate'; off[k] = (off[k] || 0) + 1; }
      if (ride === line && info.reason !== 'done' && H.guests.get(id)) { fares.back++; fares.backPaid += fares.of[id] || 0; }
      return oe.apply(this, arguments);
    };
    return { H, e, line, board, off, fares };
  };

  // ---------------------------------------------------------------- the huts of a line
  {
    const { H, line } = longPark(2), R = H.rides, ps = R.platforms(line);
    t.eq(ps.length, 3, 'the ride and two halts: ' + ps.length);
    t.ok(ps[0] === line && ps[1].exit && !ps[1].entrance && ps[2].entrance && !ps[2].exit, 'each halt holds the hut that was added');
    t.eq(R.stationOf(line, line.entrance), R.stationOf(line, ps[1].exit), 'the second exit stands at the station of the entrance');
    t.eq(R.stationOf(line, line.exit), R.stationOf(line, ps[2].entrance), 'the second entrance at the station of the exit');
    t.ok(R.stationOf(line, line.entrance) !== R.stationOf(line, line.exit), 'two stations');
    t.eq(R.rideOf(ps[2]), line); t.eq(R.platform(line, ps[2].id), ps[2]); t.eq(R.platform(line, 0), line); t.eq(R.platform(line, 987654), null);
    t.eq(R.statusInfo(line).level, 0, 'every hut is on a path: ' + JSON.stringify(R.statusInfo(line)));
    t.ok(R.queueCapacity(ps[2]) > 0 && R.navPoint(ps[2]) && R.canJoin(ps[2]), 'the second entrance has a queue line of its own');
    t.ok(H.nav.dist('ride:' + ps[2].id, R.navPoint(line).x, R.navPoint(line).y, R.navPoint(line).z) > 40, 'and guests find the way to it');
    const roles = H.trains.stationRoles(line);
    t.eq(roles.ins, 2, 'two stations take riders on');
    t.ok(roles.in[roles.ent] === line && roles.out[roles.exit] === line && roles.in[roles.exit] === ps[2] && roles.out[roles.ent] === ps[1], 'each station has its entrance and its exit');
    // a hut placed again at a station that has one of its role moves it; nothing is added
    const spots = R.hutSpots(line, 'entrance'), cur = ps[2].entrance;
    const other = spots.filter((s) => R.stationOf(line, s) === R.stationOf(line, cur) && s.dir === cur.dir && Math.abs(s.x - cur.x) + Math.abs(s.y - cur.y) === 1 && !(s.x === line.exit.x && s.y === line.exit.y))[0];
    const moved = must(R.placeHut({ id: line.id, role: 'entrance', x: other.x, y: other.y, dir: other.dir }), 'move');
    t.ok(!moved.added && R.platforms(line).length === 3 && ps[2].entrance.x === other.x && ps[2].entrance.y === other.y, 'placed again at that station, the entrance moves');
    t.ok(!H.map.findElement(cur.x, cur.y, (el) => el.t === 'ride.hut'), 'the old hut is gone from the map');
    // the layout as a design carries the huts of the other station
    const d = must(H.track.describe(line), 'describe').design;
    t.eq((d.more || []).length, 2, 'a design of the line has its four huts: ' + JSON.stringify(d.more));
    // removing: a halt's hut goes while the line runs; the ride's own entrance hands over to the halt's
    must(R.removeHut({ id: line.id, role: 'exit', x: ps[1].exit.x, y: ps[1].exit.y }), 'remove the second exit');
    t.ok(R.platforms(line).length === 2 && line.status === 'open', 'the halt that lost its only hut is gone, the line runs on');
    const own = line.entrance, halt = R.platforms(line)[1], he = halt.entrance;
    must(R.removeHut({ id: line.id, role: 'entrance', x: own.x, y: own.y }), 'remove the first entrance');
    t.ok(line.status === 'open' && line.entrance.x === he.x && line.entrance.y === he.y && !line.halts, 'the other entrance is the ride\'s own now: ' + JSON.stringify(line.entrance));
    must(R.removeHut({ id: line.id, role: 'entrance' }), 'remove the last entrance');
    t.eq(line.status, 'closed', 'without any entrance the ride closes');
    // pulled down: every hut and every nav target goes
    const { H: H2, line: l2 } = longPark(2), ids = H2.rides.platforms(l2).map((p) => p.id);
    must(H2.rides.demolish({ id: l2.id }, FREE), 'demolish');
    let huts = 0;
    for (let y = 0; y < H2.map.H; y++) for (let x = 0; x < H2.map.W; x++) if (H2.map.findElement(x, y, (el) => el.t === 'ride.hut' && el.id === l2.id)) huts++;
    t.eq(huts, 0, 'no hut of a demolished line is left');
    t.ok(ids.every((id) => H2.nav.dist('ride:' + id, 10, 10, 0) < 0), 'nor a way to one');
  }

  // ---------------------------------------------------------------- a year of the long park
  const year = (pairs, kind, seed) => {
    const p = longPark(pairs, kind, seed), { H, line } = p, RR = H.rides;
    H.sim.step(12 * 30 * H.C.TICKS_PER_DAY);
    const s = RR.stats(line), others = RR.list().filter((r) => RR.isAttraction(r) && r !== line), all = others.reduce((n, r) => n + RR.stats(r).customers, 0);
    return Object.assign(p, { s, tot: H.guests.totals(), share: s.customers / (all + s.customers), farRides: others.filter((r) => r.y < p.e.y - 60).reduce((n, r) => n + RR.stats(r).customers, 0) });
  };
  const one = year(1), two = year(2), chairs = year(2, 'chairlift');
  for (const [name, p] of [['one pair of huts', one], ['a pair at each end', two], ['a chairlift, a pair at each end', chairs]]) {
    console.log('      long park, a year, ' + name + ': the ' + p.line.type + ' carried ' + p.s.customers + ' (' + (p.share * 100).toFixed(1) + ' % of all boardings), boarded ' + JSON.stringify(p.board) +
      ', got off ' + JSON.stringify(p.off) + ', profit ' + G.fmt.money(p.s.profit) + ', far rides ' + p.farRides);
  }
  {
    const { H, line, board, off, fares, s, tot, share } = two, GU = H.guests;
    t.ok(s.customers >= 180 && share >= 0.08, 'the line carries a real share of the guests: ' + s.customers + ', ' + (share * 100).toFixed(1) + ' %');
    t.ok((board['gate:goal'] || 0) >= 60, 'out: guests take it from the gate end to a ride or a stall at the far end: ' + board['gate:goal']);
    t.ok((board['far:home'] || 0) + (board['far:goal'] || 0) >= 40, 'and back: from the far end to the gate or to something near it: ' + JSON.stringify(board));
    t.ok((board['far:home'] || 0) >= 30 && tot.hopsHome >= 25, 'guests going home take it to the gate: ' + board['far:home'] + ' boarded, ' + tot.hopsHome + ' arrived');
    t.ok(off.gate >= 30 && off.far >= 60, 'riders get off at both ends: ' + JSON.stringify(off));
    t.ok(s.profit > 0, 'it covers its running costs: ' + G.fmt.money(s.profit) + ' (income ' + G.fmt.money(s.income) + ', costs ' + G.fmt.money(s.costs) + ')');
    // (it was 1.15 when a line counted as six tiles to any goal more than 28 away; since a guest weighs
    // the trip against the walk, the way out is taken more with one pair of huts too (335 against 300).
    // A year of one park moves by a tenth or more with any change (seed 9 went from 343 against 318
    // to 291 against 318 when the handymen's claims were made unique; seed 11 measures 238 against
    // 319 either way), so the measure is the sum over four parks: 1.17 when it was set)
    let n2 = s.customers, n1 = one.s.customers;
    for (const seed of [3, 5, 11]) { n2 += year(2, null, seed).s.customers; n1 += year(1, null, seed).s.customers; }
    t.ok(n2 >= n1 * 1.08, 'more than with one pair of huts, over four parks: ' + n2 + ' against ' + n1);
    // the fare is per trip: one ticket for each boarding, nothing more on the way, and the fare back for a
    // rider let off without his trip. Seed 7: the line broke down twice for longer than the riders are held
    // and walked 19 and 28 riders off it, 54 of 347 boardings refunded (the ratio of 0.85 checked here
    // before stage 5 failed on it; the books were right)
    for (const [seed, p] of [[9, two], [7, year(2, null, 7)]]) {
      const { fares: f, s: st } = p;
      t.eq(st.customers, f.n - f.back, 'seed ' + seed + ': one ticket for each boarding, less those refunded: ' + f.n + ' boardings, ' + f.back + ' refunded, ' + st.customers + ' customers');
      t.eq(st.income, f.paid - f.backPaid, 'seed ' + seed + ': and the income is what the riders paid on boarding, less the refunds: ' + f.paid + ' paid, ' + f.backPaid + ' back, ' + st.income + ' booked');
      t.ok(f.back <= f.n * 0.2, 'seed ' + seed + ': refunds are the exception: ' + f.back + ' of ' + f.n);
    }
    t.ok(GU.list().some((g) => g.th.some((th) => th[0] === 'hopHome' && th[1] === line.id)) || tot.hopsHome > 0, 'and say so');
    for (const lang of ['en', 'zh']) t.ok(H.i18n.tables[lang]['guest.th.hopHome'].includes('{name}'));
    // nobody leaves twice: every guest who went is counted once
    const why = Object.values(tot.why).reduce((a, c) => a + c, 0), gone = tot.entered - GU.list().filter((g) => g.in && g.s !== GU.ST.LEAVE && !g.hm).length;
    t.ok(why <= gone + 2, 'a guest who goes home by train is counted as leaving once: ' + why + ' reasons for ' + gone + ' who left or are leaving');
    // a save in the middle of it loads and stays in step
    const text = H.save.serialize(), H3 = t.fresh();
    t.ok(H3.save.load(text).ok, 'loads');
    t.eq(H3.rides.platforms(H3.rides.get(line.id)).length, 3, 'the halts are in the save');
    H.sim.step(600); H3.sim.step(600);
    t.eq(H3.rides.stats(H3.rides.get(line.id)).customers, H.rides.stats(line).customers, 'the loaded park and the running one stay in step');
    t.eq(H3.guests.totals().hops, H.guests.totals().hops);
    t.eq(H3.state.park.guests, H.state.park.guests);
  }
  {
    // the chairlift on the same line (G-COASTERS): its chairs never stop, guests board and get off as they pass
    const { line, board, off, s, share } = chairs;
    t.ok(share >= 0.1, 'the chairlift carries a real share of the guests too: ' + s.customers + ', ' + (share * 100).toFixed(1) + ' %');
    // (fewer ride it home than on the monorail: at 2.2 m/s the way back is less of a saving on the walk)
    t.ok((board['gate:goal'] || 0) >= 30 && off.gate >= 5 && off.far >= 30, 'both ways, at both ends: ' + JSON.stringify(board) + ' ' + JSON.stringify(off));
    t.ok(line.tk.trains.every((tr) => tr.st === 'run' || line.broken), 'the chairs never stopped for a rider');
  }
  {
    // one pair of huts: as before (a save made before the halts has nothing else)
    const { H, line, board, off, s } = one;
    t.ok(!line.halts && H.save.serialize().indexOf('"halts"') < 0, 'a line with one pair has no halts in its save');
    t.ok(s.customers >= 80 && (board['gate:goal'] || 0) >= 40 && !off.gate, 'it carries guests one way: ' + JSON.stringify(board) + ' ' + JSON.stringify(off));
    const tr = line.tk.trains;
    tr.forEach((x) => { delete x.d; });                         // (riders of a train saved before destinations were kept)
    const before = line.riders.length;
    H.sim.step(1500);
    t.ok(before === 0 || s.customers > 0, 'riders without a destination get off at the exit');
    t.eq(H.state.park.guests > 0, true);
  }

  // ---------------------------------------------------------------- one guest, three errands
  {
    const { H, e, line } = longPark(2), GU = H.guests, R = H.rides, ST = GU.ST;
    H.sim.step(14000);                            // rides are open and rated, guests have spread over the park
    const pick = (ok) => { for (let i = 0; i < 400; i++) { const g = GU.list().find((x) => x.in && x.s === ST.WALK && ok(x)); if (g) return g; H.sim.step(20); } return null; };
    const gateEnd = (g) => g.y > e.y - 12, farEnd = (g) => g.y < e.y - 56;
    // going home from the far end (a guest who stands near the far station: from the last ride of the
    // street the walk to the platform is part of what he weighs, and he may as well walk)
    const far = R.platforms(line).find((p) => p.entrance && R.stationOf(line, p.entrance) !== R.stationOf(line, line.entrance)), fp = R.navPoint(far);
    // (the line does not break down under the guests followed here: with the door breakdowns of wave 2A
    // one did as the first reached the platform, and he walked home)
    const lt = R.typeOf(line), rel0 = lt.reliability;
    lt.reliability = 0;
    // (and one that broke down just before is mended first: with the stage-3 grass port its doors
    // jammed open in the month before the guest is picked)
    for (let i = 0; i < 4000 && line.broken; i++) H.sim.step(1);
    t.ok(!line.broken, 'the line runs');
    // (one who has not set out for home before: a guest whose trip home by train came to nothing
    // walks the rest of the way, g.hm, and is not asked again)
    let g = pick((x) => farEnd(x) && !x.hm && Math.abs(x.x - fp.x) + Math.abs(x.y - fp.y) <= 8);
    t.ok(!!g, 'a guest strolls at the far end');
    if (g) {
      g.cash = Math.max(g.cash, 2000); g.nau = 0; g.hap = Math.max(g.hap, 90);       // (the fare in his pocket, and in a mood to pay it)
      GU.sendHome(g);
      let rode = false, at = null;
      for (let i = 0; i < 6000 && GU.get(g.id) && g.in; i++) { H.sim.step(1); if (g.s === ST.RIDE && g.tg === line.id) rode = true; else if (rode && !at) at = { y: g.y }; }
      t.ok(g.hm === 1 && rode, 'sent home, he takes the line: ' + JSON.stringify({ hm: g.hm, rode }));
      t.ok(at && at.y > e.y - 12, 'and gets off at the gate end: ' + JSON.stringify(at));
    }
    // to a stall: a thirsty guest at the far end when the only drink stall left is by the gate
    for (const r of R.list().filter((x) => x.type === 'sodaStand' || x.type === 'burgerBar')) must(R.demolish({ id: r.id }, FREE), 'no drink but the one by the gate');
    const b2 = new H.scenarios.Builder(e, FREE);
    b2.shop('sodaStand', -1, 5);
    t.eq(b2.log.length, 0, 'a drink stall by the gate: ' + b2.log.join('; '));
    H.sim.step(40);
    g = pick((x) => x.y < e.y - 62 && !x.hm);
    if (g) {
      g.thi = 95; g.cash = Math.max(g.cash, 2000); g.nau = 0; g.hap = Math.max(g.hap, 90); g.en = Math.max(g.en, 90); g.inv.map = 1; g.tk = 0; g.rs = 0; g.stay = Math.max(g.stay, H.state.clock.tick - g.t0 + 20000);      // (fresh and cheerful, with his day ahead: not about to go home)
      let via = false, bought = false, said = false;
      for (let i = 0; i < 6000 && GU.get(g.id) && !bought; i++) {
        H.sim.step(1);
        if (g.s === ST.GORIDE && g.tg === line.id && g.ni) said = true;
        if (g.s === ST.RIDE && g.tg === line.id && g.ni) via = true;
        if (via && g.s === ST.BUY) bought = true;
      }
      t.ok(said && via && bought, 'a thirsty guest takes the line to the drink stall by the gate and buys there: ' + JSON.stringify({ said, via, bought, s: g.s, th: g.th.slice(0, 4) }));
    } else t.ok(false, 'a guest at the far end');
    lt.reliability = rel0;
  }
  // ---------------------------------------------------------------- the walk weighed against the trip
  // A monorail of three stations 23 tiles apart beside a street of 60 tiles, huts at each, four
  // trains; rides at the gate, in the middle and at the far end. A guest takes the line when the walk
  // to a station, the wait, the ride and the walk from the other station weigh less than the walk
  // (G.trains.tripTicks, the way the trains run): the middle station is used. (Under the old rule,
  // goals more than 28 tiles away only, a station 23 tiles from the next was a stop nobody wanted.)
  {
    const H = t.fresh(), R = H.rides, T = H.track, M = H.map;
    H.scenarios.startSandbox({ style: 'plains', size: 96, seed: 9, noMoney: false, allUnlocked: true });
    const e = H.paths.entrances()[0];
    M.setOwnershipRect(2, 2, M.W - 3, e.y - 1, 1);
    H.terrain.clear({ x0: 2, y0: 2, x1: M.W - 3, y1: e.y - 1 }, FREE);
    const b = new H.scenarios.Builder(e, FREE), q = { gap: 3 };
    b.flat(-40, 1, 40, 70); b.street(0, 1, 0, 60);
    b.ride('carousel', -1, 4, q); b.ride('ferris', -1, 9, q); b.ride('drop', -1, 19, q); b.ride('swing', -1, 26, q); b.ride('cups', -1, 31, q); b.ride('ship', -1, 36, q);
    b.ride('pendulum', -1, 48, q); b.ride('haunted', -1, 53, q); b.ride('bumper', -1, 58, q);
    b.shop('burgerBar', -1, 14); b.shop('sodaStand', -1, 15); b.shop('restroom', -1, 16);
    b.shop('burgerBar', -1, 44); b.shop('sodaStand', -1, 45); b.shop('restroom', -1, 46);
    b.furnish(0, 2, 0, 60, 3);
    const OFF = 5, line = R.get(must(T.placeDesign({ design: { type: 'monorail', pieces: 'stn*3 s00*20 stn*3 s00*20 stn*3 tr3 tr3 s00*49 tr3 tr3', entrance: [0, -1], exit: [46, -1] }, x: e.x + OFF, y: e.y - 6, dir: 0 }, FREE), 'line').id);
    for (const role of ['exit', 'entrance']) for (const sp of R.hutSpots(line, role)) {
      if (sp.x >= e.x + OFF || R.platforms(line).some((p) => p[role] && R.stationOf(line, p[role]) === R.stationOf(line, sp))) continue;
      const tr = R.placeHut({ id: line.id, role, x: sp.x, y: sp.y, dir: sp.dir }, { test: true });
      if (tr.ok && tr.added) must(R.placeHut({ id: line.id, role, x: sp.x, y: sp.y, dir: sp.dir }, FREE), 'hut');
    }
    for (const p of R.platforms(line)) for (const role of ['entrance', 'exit']) if (p[role]) for (let k = 1; k <= OFF - 2; k++) b.path(k, e.y - p[role].y, role === 'entrance' ? 'queueRed' : 'tarmac', 3);
    t.eq(b.log.length, 0, 'the park of three stations: ' + b.log.join('; '));
    must(R.setOption({ id: line.id, key: 'trains', value: 4 }), 'trains'); must(R.setStatus({ id: line.id, status: 'open' }), 'open');
    for (const type of ['handyman', 'handyman', 'handyman', 'mechanic', 'mechanic']) H.staff.hire({ type }, FREE);
    H.park.setEntryFee({ fee: 600 }); H.weather.setFixed('fair');
    // what a trip takes: by the way the trains run, and less with more trains
    const ps = R.platforms(line), at = (n, role) => ps.map((p) => p[role]).find((h) => h && R.stationOf(line, h) === n), st = [0, 1, 2].map((n) => R.stationOf(line, at(0, 'entrance')) === 0 ? n : n);
    const trip = (a, c) => H.trains.tripTicks(line, at(st[a], 'entrance'), at(st[c], 'exit'));
    t.ok(trip(0, 1) > 0 && trip(0, 1) < trip(0, 2) && trip(0, 2) < trip(1, 0), 'a trip takes longer the further the train has to run, and the way back is the long way round: ' + [trip(0, 1), trip(0, 2), trip(1, 0), trip(2, 0)]);
    t.ok(trip(2, 0) < trip(1, 0), 'from the last station the first is nearer than from the middle one');
    const four = trip(0, 1);
    must(R.setStatus({ id: line.id, status: 'closed' }), 'close'); must(R.setOption({ id: line.id, key: 'trains', value: 1 }), 'one train');
    t.ok(trip(0, 1) > four * 1.3, 'with one train the wait is longer: ' + trip(0, 1) + ' ticks against ' + four);
    must(R.setOption({ id: line.id, key: 'trains', value: 4 }), 'four trains'); must(R.setStatus({ id: line.id, status: 'open' }), 'open again');
    const off = {}, on = {}, h = R.guestHandler(), ob = h.onBoard, oe = h.onExit;
    h.onBoard = function (id, ride) { const res = ob.apply(this, arguments); if (ride === line && res !== false) { const g = H.guests.get(id), pl = ps.find((p) => (p.id || line.id) === (g.hi || line.id)) || line, k = R.stationOf(line, pl.entrance) + (g.nx ? ':goal' : ':trip'); on[k] = (on[k] || 0) + 1; } return res; };
    h.onExit = function (id, ride, info) { if (ride === line && info.reason === 'done') { const pl = ps.find((p) => (p.id || line.id) === info.at) || line, k = pl.exit ? R.stationOf(line, pl.exit) : -1; off[k] = (off[k] || 0) + 1; } return oe.apply(this, arguments); };
    H.sim.step(8 * 30 * H.C.TICKS_PER_DAY);
    const sl = R.stats(line);
    console.log('      three stations, eight months: the monorail carried ' + sl.customers + ', boarded ' + JSON.stringify(on) + ', got off ' + JSON.stringify(off) + ', profit ' + G.fmt.money(sl.profit));
    t.eq(H.errors.count, 0, 'no errors');
    t.ok((off[1] || 0) >= 12, 'guests get off at the middle station: ' + JSON.stringify(off));
    t.ok((on['0:goal'] || 0) >= 60 && (off[2] || 0) >= 60 && (off[0] || 0) >= 20, 'and the ends are used both ways: ' + JSON.stringify(on) + ' ' + JSON.stringify(off));
    t.ok(sl.profit > 0, 'the line pays: ' + G.fmt.money(sl.profit));
  }
}
