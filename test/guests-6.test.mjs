// Stage 6 of the guests' side, measured on whole parks:
//   treats    ice cream, candy floss and balloons are wanted, not only bought in passing
//   guards    in a park of 600 guests two guards pay for themselves, in a park of 150 they do not
//   beginner  a park of three rides and five stalls pays a handyman and a mechanic
//   no entry  a no-entry sign makes a footpath one-way for guests, not for staff; a sign that would cut the park is refused
//   visits    a visit ends for a reason (tired legs, an empty pocket, nothing left to go on); the clock is the backstop
// `G6_VERBOSE=1 node test/run.mjs guests-6` prints the figures.
import { hubAndFar, bigPark } from './guests-parks.mjs';

const MONTH = 30 * 75, VERBOSE = !!process.env.G6_VERBOSE, FREE = { free: true, unlocked: true };
const note = (s) => { if (VERBOSE) console.log('      ' + s); };

/** A street of six flat rides and a coaster, with every snack and drink stall in the busy first third. */
function streetPark(G, seed, o = {}) {
  G.scenarios.startSandbox({ style: 'plains', size: 80, seed, noMoney: false, allUnlocked: true });
  const e = G.paths.entrances()[0];
  G.terrain.clear({ x0: e.x - 30, y0: e.y - 46, x1: e.x + 30, y1: e.y - 1 }, FREE);
  const b = new G.scenarios.Builder(e, FREE), q = { gap: 3 };
  b.flat(-28, 1, 28, 44); b.street(0, 1, 0, 40);
  b.ride('carousel', -1, 3, q); b.ride('cups', 1, 3, q); b.ride('ship', -1, 8, q); b.ride('swing', 1, 8, q);
  b.ride('ferris', -1, 12, q); b.ride('spinner', 1, 13, q);
  b.design('oldTimber', 22, {});
  for (const [type, u, v] of o.shops || [['burgerBar', -1, 4], ['sodaStand', 1, 4], ['infoKiosk', 1, 9], ['souvenirShop', 1, 14], ['balloonStall', -1, 6],
    ['candyFlossStall', 1, 6], ['iceCreamStall', -1, 11], ['popcornCart', 1, 11], ['lemonadeStand', -1, 16], ['restroom', -1, 18], ['restroom', 1, 18]]) b.shop(type, u, v);
  b.furnish(0, 2, 0, 40, 2);
  for (const s of o.staff || ['handyman', 'handyman', 'handyman', 'mechanic', 'mechanic', 'security', 'entertainer']) G.staff.hire({ type: s }, FREE);
  G.park.setEntryFee({ fee: 800 });
  return { gate: e, builder: b, log: b.log };
}

export default async function (G, t) {
  // ---- treats: each stall in a busy spot sells within a factor of three of a drink stall, and pays
  {
    const sold = {}, profit = {};
    for (const seed of [9, 5]) {
      const H = t.fresh(), p = streetPark(H, seed);
      t.deepEq(p.log, [], 'the park is built as planned');
      H.debug.ff(8 * MONTH);
      for (const s of H.shops.list()) {
        const st = H.rides.stats(s);
        sold[s.type] = (sold[s.type] || 0) + st.customers; profit[s.type] = (profit[s.type] || 0) + st.profit;
      }
      const fancies = H.guests.list().filter((g) => g.th.some((th) => th[0] === 'fancy')).length;
      t.ok(fancies > 0, 'guests in the park say what they fancy (' + fancies + ')');
    }
    note('treats, two seeds, 8 months: ' + Object.keys(sold).map((k) => k + ' ' + sold[k] + ' ($' + Math.round(profit[k] / 100) + ')').join(', '));
    const drink = Math.round((sold.sodaStand + sold.lemonadeStand) / 2);
    for (const type of ['balloonStall', 'candyFlossStall', 'iceCreamStall']) {
      t.ok(sold[type] * 3 >= drink, type + ' sells within a factor of three of a drink stall (' + sold[type] + ' against ' + drink + ')');
      t.ok(profit[type] > 0, type + ' turns a profit ($' + Math.round(profit[type] / 100) + ')');
    }
  }
  // ---- a wish is acted on: the guest walks to the stall, buys, and the wish is gone
  {
    const H = t.fresh(), p = streetPark(H, 9, { staff: [] });
    H.weather.setFixed('fair');
    H.debug.ff(4);
    const GU = H.guests, g = GU.spawnAt(p.gate.x, p.gate.y - 14);
    g.cash = 5000; g.hap = 80; g.hun = 20; g.thi = 10; g.bat = 0; g.wi = 'balloon'; g.wt = H.clock.tick();
    const stall = H.rides.list().find((r) => r.type === 'balloonStall'), before = H.shops.soldOf(stall, 'balloon');
    for (let k = 0; k < 40 && g.wi; k++) H.debug.ff(20);
    t.ok(!g.wi && g.inv.bal > 0, 'a guest who fancies a balloon has one after a walk of eight tiles');
    t.eq(H.shops.soldOf(stall, 'balloon'), before + 1, 'and the stall sold it');
    // an old save has no wish fields: nothing to migrate
    t.ok(H.shops.item('icecream').treat === 'sweet' && H.shops.item('balloon').treat === 'toy' && !H.shops.item('burger').treat, 'treats are marked in the catalogue');
    t.ok(H.i18n.has ? H.i18n.has('guest.th.fancy') : true, 'the thought has a string');
  }
  // ---- a visit ends for a reason; the crowd a park holds stays what its draw says
  {
    let left = 0, clock = 0, reasons = 0, stay = 0, spent = 0, brought = 0, rides = 0, crowd = 0, pull = 0, n = 0, content = 0;
    for (const seed of [9, 5]) {
      const H = t.fresh(), GU = H.guests, seen = new Set();
      streetPark(H, seed);
      for (let k = 0; k < 12 * 30; k++) {
        H.debug.ff(75);
        if (k >= 120) { crowd += H.state.park.guests; pull += H.state.parkmgmt.pull; n++; }
        for (const g of GU.list()) if (g.s === GU.ST.LEAVE && g.in && !seen.has(g.id)) { seen.add(g.id); left++; stay += H.clock.tick() - g.t0; spent += g.c0 - g.cash; brought += g.c0; rides += g.nr; }
      }
      const why = GU.totals().why;
      clock += (why.homeHappy | 0) + (why.home | 0); reasons += (why.tiredHome | 0) + (why.broke | 0) + (why.seenAll | 0); content += GU.totals().content | 0;
      t.ok(Math.abs(H.park.visitLength() - stay / left) < 2500, 'arrivals go by the visit as it is: ' + H.park.visitLength());
    }
    note('visits, two seeds, 12 months: ' + left + ' left after ' + Math.round(stay / left) + ' ticks and ' + (rides / left).toFixed(1) + ' rides, $' + (spent / left / 100).toFixed(2) + ' of $' + (brought / left / 100).toFixed(2) +
      ' spent; sent home by a reason ' + reasons + ', by the clock ' + clock + ', content ' + content + '; crowd ' + Math.round(crowd / n) + ' of a draw of ' + Math.round(pull / n));
    // (at 4b91747 the same park: 8,400 ticks, 4.0 rides, $27.70 of $59.50; 786 of 874 by the clock; from month 5 on a crowd of 192 of a draw of 245)
    t.ok(reasons >= 1.5 * clock, 'more guests go home for a reason than by the clock: ' + reasons + ' against ' + clock);
    t.ok(rides / left >= 4.0 && spent / brought >= 0.5, 'they ride more and spend more of what they brought: ' + (rides / left).toFixed(1) + ' rides, ' + (spent / brought).toFixed(2));
    t.ok(content >= 0.8 * left, 'and go home content: ' + content + ' of ' + left);
    t.ok(crowd / pull > 0.7 && crowd / pull < 0.9 && 'the crowd is the share of the draw it was (0.78): ' + Math.round(crowd / n) + ', ' + (crowd / pull).toFixed(2));
  }
  // ---- the reasons one by one
  {
    const H = t.fresh(), p = streetPark(H, 9, { staff: [] }), GU = H.guests;
    H.weather.setFixed('fair');
    H.debug.ff(4);
    const mk = (f) => { const g = GU.spawnAt(p.gate.x, p.gate.y - 10); g.cash = g.c0 = 6000; g.hap = 80; g.hun = g.thi = g.bat = 0; g.en = 90; g.tk = 0; f(g); return g; };
    const tired = mk((g) => { g.en = 25; g.rs = 2; }), rested = mk((g) => { g.en = 25; g.rs = 0; });
    const broke = mk((g) => { g.cash = 100; g.thi = 70; }), rich = mk((g) => { g.thi = 70; });
    const done = mk((g) => { g.rd = H.rides.list().filter(H.rides.isAttraction).map((r) => r.id); g.nr = g.rd.length; g.lf = H.clock.tick() - 800; g.p1 = -2; g.p0 = -3; g.hap = 45; });
    const late = mk((g) => { g.t0 = H.clock.tick() - Math.ceil(g.stay * 1.6) - 1; }), early = mk((g) => { g.t0 = H.clock.tick() - Math.ceil(g.stay * 1.2); });
    H.debug.ff(150);
    const last = (g) => g.th.map((th) => th[0]);
    t.ok(tired.s === GU.ST.LEAVE && last(tired).includes('tiredHome'), 'weary after two rests: he goes home');
    t.ok(rested.s !== GU.ST.LEAVE, 'weary for the first time: he looks for a bench');
    t.ok(broke.s === GU.ST.LEAVE && last(broke).includes('broke'), 'thirsty with a dollar in his pocket: he goes home');
    t.ok(rich.s !== GU.ST.LEAVE, 'thirsty with sixty: he gets a drink');
    t.ok(done.s === GU.ST.LEAVE && last(done).includes('seenAll'), 'nothing left that he would go on: he goes home: ' + last(done));
    t.ok(late.s === GU.ST.LEAVE && early.s !== GU.ST.LEAVE, 'the clock sends him home at 1.6 times the visit he planned, not before');
    t.ok(H.i18n.tables.en['guest.th.seenAll'] && H.i18n.tables.zh['guest.th.seenAll'], 'the thought has its strings');
    // a bench does less for him each time
    const a = mk((g) => { g.en = 20; g.rs = 0; g.tk = 1e9; }), b = mk((g) => { g.en = 20; g.rs = 0; g.tk = 1e9; });
    a.s = b.s = GU.ST.SIT; a.q = b.q = 1; a.w = b.w = 1e9; a.rs = 1; b.rs = 3;      // seated for the first and for the third time
    H.debug.ff(128);
    t.ok(a.en - 20 >= 1.8 * (b.en - 20) && b.en > 20, 'the third rest gives half of what the first gave: ' + (a.en - 20) + ' and ' + (b.en - 20));
    // a save from before: guests without the fields get them
    const snap = JSON.parse(JSON.stringify(H.state));
    for (const g of snap.guests.list) { delete g.rs; delete g.wi; delete g.wt; }
    delete snap.parkmgmt.stay;
    const H2 = t.fresh();
    H2.loadState(snap);
    t.ok(H2.guests.list().length > 0 && H2.guests.list().every((g) => g.rs === 0 && g.wi === '' && g.wt < 0), 'guests of an older save get the new fields');
    H2.debug.ff(300);
    t.eq(H2.errors.count, 0, 'and play on: ' + H2.errors.list.join(' | '));
  }
  // ---- the measured visit: kept within bounds of the planned one
  {
    const H = t.fresh();
    H.newGame({ seed: 3, sandbox: true });
    const P = H.park, plan = (H.guests.config().stayMin + H.guests.config().stayMax) / 2;
    t.eq(P.visitLength(), plan, 'nobody has left yet: the planned visit');
    for (let k = 0; k < 200; k++) P.noteStay(100);
    t.eq(P.visitLength(), 0.75 * plan, 'a park nobody stays in is not rewarded with a stream of tickets');
    for (let k = 0; k < 200; k++) P.noteStay(1e6);
    t.eq(P.visitLength(), 2 * plan, 'nor does a visit count for more than twice the plan');
    delete H.state.parkmgmt.stay;
    t.eq(P.visitLength(), plan, 'a save from before has no measured visit and starts from the plan');
  }
  // ---- guards: vandalism costs what the smashed thing costs, and grows with the crowd
  {
    const MONTHS = 9, wages = 2 * G.staff.wage('security') * MONTHS;
    const run = (kind, seed, guards) => {
      const H = t.fresh();
      if (kind === 'big') bigPark(H, { seed, crew: { security: guards } });
      else hubAndFar(H, 18, { seed, fee: 1300, staff: ['handyman', 'handyman', 'handyman', 'mechanic', 'mechanic'].concat(Array(guards).fill('security')) });
      let crowd = 0;
      for (let m = 0; m < MONTHS; m++) { H.debug.ff(MONTH); if (m >= 3) crowd += H.state.park.guests / (MONTHS - 3); }
      t.eq(H.errors.count, 0, 'no errors: ' + H.errors.list.join(' | '));
      const st = H.staff.totals(), g = H.guests.totals();
      return { crowd, cash: H.finance.cash(), bill: st.repairs, mended: st.mended, smashed: g.vandalism, stopped: g.deterred | 0, rating: H.park.rating() };
    };
    const sum = {};
    for (const kind of ['big', 'small']) for (const guards of [0, 2]) {
      const rs = [3, 4, 5, 6].map((seed) => run(kind, seed, guards)), m = {};
      for (const k in rs[0]) m[k] = Math.round(rs.reduce((a, r) => a + r[k], 0) / rs.length);
      sum[kind + guards] = m;
      note(kind + ' park, ' + guards + ' guards, four seeds, ' + MONTHS + ' months: ' + JSON.stringify(m));
    }
    const B0 = sum.big0, B2 = sum.big2, S0 = sum.small0, S2 = sum.small2;
    t.ok(B0.crowd >= 450 && B0.crowd <= 700 && S0.crowd >= 110 && S0.crowd <= 200, 'a park of about 600 guests and one of about 150: ' + B0.crowd + ', ' + S0.crowd);
    t.ok(B0.smashed >= 60 && B0.bill >= 200000, 'the big park without guards pays for what is smashed: ' + B0.smashed + ' pieces, $' + Math.round(B0.bill / 100));
    t.ok(B2.smashed <= 0.6 * B0.smashed && B2.stopped >= 15, 'two guards stop a good part of it: ' + B2.smashed + ' smashed, ' + B2.stopped + ' stopped');
    t.ok(B0.bill - B2.bill > wages, 'there they save more than their wages of $' + wages / 100 + ': $' + Math.round((B0.bill - B2.bill) / 100));
    t.ok(B2.cash > B0.cash, 'and the park ends with more money: $' + Math.round(B2.cash / 100) + ' against $' + Math.round(B0.cash / 100));
    t.ok(S0.bill - S2.bill < wages / 2, 'in the small park they save a fraction of their wages: $' + Math.round((S0.bill - S2.bill) / 100));
    // (its cash with and without guards differs by less than the seeds do: the guards also lift mood and rating a little)
  }
  // ---- what is smashed stays smashed until a handyman mends it, and mending costs the price of the thing
  {
    const H = t.fresh(), p = streetPark(H, 9, { staff: [] }), P = H.paths;
    H.debug.ff(4);
    let bench = null;
    P.forEachItem((el, x, y) => { if (!bench && el.item === 'bench') bench = { x, y, z: el.z }; });
    t.ok(bench && P.breakItem(bench.x, bench.y, bench.z), 'a bench is smashed');
    H.debug.ff(600);
    t.eq(P.itemStats().broken, 1, 'with no handyman it stays smashed');
    t.ok(H.park.computeRating(Object.assign(H.park.inputs(), { vandalism: 0.2 })) < H.park.computeRating(Object.assign(H.park.inputs(), { vandalism: 0 })), 'and the rating counts it');
    const cash = H.finance.cash(), price = H.content.get('pathItem', 'bench').cost;
    t.eq(H.staff.repairCost('bench'), price, 'a new bench costs what a bench costs');
    H.staff.hire({ type: 'handyman', x: bench.x, y: bench.y }, FREE);
    const before = H.finance.cash();
    for (let k = 0; k < 60 && P.itemStats().broken; k++) H.debug.ff(20);
    t.eq(P.itemStats().broken, 0, 'a handyman mends it');
    t.eq(H.staff.totals().mended, 1); t.eq(H.staff.totals().repairs, price, 'and the park pays for the new one');
    void cash; void before;
    t.ok(H.i18n.tables.en['staff.news.vandals'] && H.i18n.tables.zh['staff.news.vandalsNoGuard'], 'the monthly message has its strings');
  }
  // ---- the beginner's park: one carousel, two small coasters, five stalls, left alone for seventeen months of the first scenario
  {
    const run = (crew) => {
      const H = t.fresh();
      t.ok(H.scenarios.start('meadow', { force: true, quiet: true }).ok, 'the first scenario starts');
      const e = H.paths.entrances()[0], b = new H.scenarios.Builder(e, {}), q = { gap: 3 };
      b.street(0, 1, 0, 26);
      b.ride('carousel', -1, 3, q); b.design('pebbleRun', 10, {}); b.design('pebbleRun', 20, { side: 1 });
      for (const [type, u, v] of [['burgerBar', 1, 3], ['sodaStand', 1, 5], ['iceCreamStall', -1, 7], ['infoKiosk', 1, 7], ['restroom', -1, 8]]) b.shop(type, u, v);
      b.furnish(0, 2, 0, 26, 3);
      t.deepEq(b.log, [], 'the park is built');
      for (const type of crew) H.staff.hire({ type });
      const load = {};
      let op = 0, research = 0, n = 0;
      for (let m = 1; m <= 17; m++) {
        H.debug.ff(MONTH);
        if (m === 6) for (const type of H.staff.TYPES) load[type] = H.staff.workload(type);
        const ms = H.finance.months(), v = ms[ms.length - 2].v;
        if (m > 3) { op += (v.admission || 0) + (v.rides || 0) + (v.shops || 0) + (v.stock || 0) + (v.running || 0) + (v.wages || 0); research += v.research || 0; n++; }
      }
      t.eq(H.errors.count, 0, 'no errors: ' + H.errors.list.join(' | '));
      return { op: Math.round(op / n), research: Math.round(research / n), cash: H.finance.cash(), guests: H.state.park.guests, load, share: H.staff.wageShare() };
    };
    const two = run(['handyman', 'mechanic']), five = run(['handyman', 'mechanic', 'mechanic', 'security', 'entertainer']);
    note('beginner, crew of two: operating result $' + (two.op / 100).toFixed(0) + ' a month from month 4, research $' + (two.research / 100).toFixed(0) + ', cash $' + Math.round(two.cash / 100) + ', ' + two.guests + ' guests; crew of five: $' +
      (five.op / 100).toFixed(0) + ', cash $' + Math.round(five.cash / 100) + ', wages ' + Math.round(five.share.share * 100) + ' % of takings');
    // (at 4b91747: the crew of two lost $46 a month before research, the crew of five $241, and was $1,300 in debt after seventeen months)
    t.ok(two.op >= 0, 'with a handyman and a mechanic the park pays its way before research: $' + (two.op / 100).toFixed(0) + ' a month');
    t.ok(two.cash > 300000, 'and has most of its money left after seventeen months: $' + Math.round(two.cash / 100));
    t.ok(five.op < 0 && five.cash > 0, 'five staff are more than it can carry, but it is not insolvent: $' + (five.op / 100).toFixed(0) + ' a month, $' + Math.round(five.cash / 100));
    // the hiring page says so before anybody is hired
    t.ok(five.load.mechanic.need === 1 && five.load.mechanic.have === 2, 'three rides keep one mechanic busy: ' + JSON.stringify(five.load.mechanic));
    t.ok(five.load.handyman.need === 1 && five.load.security.need === 0 && five.load.entertainer.need === 0, 'one handyman, no guard and no entertainer for ' + five.load.handyman.guests + ' guests');
    t.ok(five.share.share > 0.6 && two.share.share < 0.4, 'the wages of five eat most of the takings, those of two a part: ' + five.share.share.toFixed(2) + ', ' + two.share.share.toFixed(2));
    const big = t.fresh();
    bigPark(big, { seed: 3 });
    big.debug.ff(4 * MONTH);
    t.ok(big.staff.workload('security').need >= 1 && big.staff.workload('mechanic').need >= 4 && big.staff.workload('handyman').need >= 3, 'a park of ' + big.state.park.guests + ' guests and 21 rides needs a crew: ' +
      big.staff.TYPES.map((type) => type + ' ' + big.staff.workload(type).need).join(', '));
  }
  // ---- a no-entry sign: a one-way loop
  {
    const H = t.fresh();
    H.scenarios.startSandbox({ style: 'plains', size: 64, seed: 9, noMoney: false, allUnlocked: true });
    const e = H.paths.entrances()[0], P = H.paths, N = H.nav, GU = H.guests;
    H.terrain.clear({ x0: e.x - 12, y0: e.y - 20, x1: e.x + 12, y1: e.y - 1 }, FREE);
    const b = new H.scenarios.Builder(e, FREE);
    b.flat(-10, 1, 10, 18); b.street(0, 1, 0, 6);
    const lay = (u, v) => P.at(e.x + u, e.y - v) || P.place({ x: e.x + u, y: e.y - v, style: 'tarmac' }, FREE).ok;
    for (let u = -3; u <= 3; u++) { lay(u, 6); lay(u, 12); }
    for (let v = 6; v <= 12; v++) { lay(-3, v); lay(3, v); }
    H.weather.setFixed('fair');
    // the loop: street (0, 1..6), bottom row v 6, west arm u -3, top row v 12, east arm u 3
    const T = { x: e.x + 3, y: e.y - 7 }, C = { x: e.x + 3, y: e.y - 6 }, mid = { x: e.x + 3, y: e.y - 9 }, z = P.at(T.x, T.y).z;
    N.setTarget('test:mid', mid.x, mid.y, z);
    const before = N.dist('test:mid', C.x, C.y, z);
    t.eq(before, 3, 'three steps up the east arm');
    t.eq(P.placeItem({ x: e.x, y: e.y - 3, item: 'noentry', side: 1 }, { test: true }).err, 'path.err.signWay', 'a sign stands where the footpath leads on');
    t.eq(P.placeItem({ x: e.x, y: e.y - 3, item: 'noentry', side: 2 }, { test: true }).err, 'path.err.signCutsOff', 'a sign across the only street is refused: nobody could get in');
    t.eq(P.placeItem({ x: e.x, y: e.y - 3, item: 'noentry', side: 0 }, { test: true }).err, 'path.err.signShutsIn', 'and one the other way round: nobody could get out');
    t.ok(H.i18n.tables.en['path.err.signShutsIn'] && H.i18n.tables.zh['path.err.signCutsOff'] && H.i18n.tables.zh['path.item.noentry'], 'the refusals have their strings');
    const cash = H.finance.cash(), r = P.placeItem({ x: T.x, y: T.y, item: 'noentry', side: 2 });
    t.ok(r.ok && H.finance.cash() === cash - H.content.get('pathItem', 'noentry').cost, 'the foot of the east arm takes a sign on its south side');
    t.eq(N.banAt(T.x, T.y, z), 1 << 2, 'the navigation graph has the ban');
    t.eq(N.dist('test:mid', C.x, C.y, z), 6 + 6 + 6 + 3, 'guests now go round by the west arm and the top row');
    t.eq(N.next('test:mid', C.x, C.y, z, 0), 3, 'the first step from the corner is west, away from the sign');
    t.eq(N.dist('test:mid', C.x, C.y, z, true), 3, 'staff walk past the sign');
    t.eq(N.dist('test:mid', T.x, T.y - 1, z), 1, 'and guests on the arm walk on as before');
    t.ok(N.dist('park.exit', mid.x, mid.y, z) > 0 && N.next('park.exit', T.x, T.y, z, 0) === 2, 'out of the arm they leave past the sign: it shuts one way only');
    t.eq(P.placeItem({ x: e.x - 3, y: e.y - 7, item: 'noentry', side: 2 }, { test: true }).err, 'path.err.signCutsOff', 'a second sign at the foot of the west arm would leave no way into the loop');
    t.ok(P.placeItem({ x: e.x - 3, y: e.y - 11, item: 'noentry', side: 0 }, FREE).ok, 'one at its head makes the loop one-way all round');
    // guests stroll the loop for a while: nobody steps past the first sign the wrong way
    H.debug.guests(40);
    for (const g of GU.list()) { g.stay = 1e9; g.hap = 80; g.en = 100; g.hun = g.thi = g.bat = 0; }
    let wrong = 0, right = 0, onArm = 0;
    const last = new Map();
    for (let k = 0; k < 4000; k++) {
      H.sim.step(1);
      for (const g of GU.list()) {
        const was = last.get(g.id), now = g.tx + ',' + g.ty;
        if (was !== now) {
          if (was === C.x + ',' + C.y && now === T.x + ',' + T.y) wrong++;
          if (was === T.x + ',' + T.y && now === C.x + ',' + C.y) right++;
          if (now === mid.x + ',' + mid.y) onArm++;
          last.set(g.id, now);
        }
      }
    }
    t.eq(wrong, 0, 'no guest stepped past the sign');
    t.ok(right > 5 && onArm > 5, 'they still use the arm, and leave it at its foot: ' + onArm + ' on it, ' + right + ' out');
    t.eq(H.errors.count, 0, 'no errors: ' + H.errors.list.join(' | '));
    // staff take no notice
    const hand = H.staff.get(H.staff.hire({ type: 'handyman', x: C.x, y: C.y }, FREE).id);
    P.addLitter(T.x, T.y - 1, z, 'litter');
    let crossed = false;
    for (let k = 0; k < 400 && !crossed; k++) { const was = hand.tx + ',' + hand.ty; H.sim.step(1); if (was === C.x + ',' + C.y && hand.tx === T.x && hand.ty === T.y) crossed = true; }
    t.ok(crossed, 'a handyman walks past it to the litter behind');
    // a save keeps the sign and its ban
    const H2 = t.fresh();
    H2.loadState(JSON.parse(JSON.stringify(H.state)));
    t.eq(H2.nav.banAt(T.x, T.y, z), 1 << 2, 'a loaded game has the ban');
    // a path changed afterwards may shut guests in behind a sign: they walk out past it
    for (const g of GU.list().slice()) GU.remove(g);
    t.ok(P.remove({ x: e.x + 1, y: e.y - 6 }, FREE).ok && P.remove({ x: e.x + 2, y: e.y - 6 }, FREE).ok, 'the bottom row east of the street is taken up');
    t.eq(N.dist('park.exit', C.x, C.y, z), -1, 'the corner is now behind the sign');
    const shut = GU.spawnAt(C.x, C.y);
    GU.sendHome(shut, 'home');
    let out = false;
    for (let k = 0; k < 6000 && !out; k++) { H.sim.step(1); out = shut.s === GU.ST.GONE || !shut.in; }
    t.ok(out && !(GU.totals().why.lost > 0), 'a guest there goes home past the sign, and is not counted as lost');
    // removing the sign opens the way again
    t.ok(P.removeItem({ x: T.x, y: T.y }, FREE).ok && N.banAt(T.x, T.y, z) === 0 && N.dist('test:mid', C.x, C.y, z) === 3, 'the sign removed, the arm is open again');
  }
  // ---- footpaths below ground: through a hill, under a path on top of it, a cutting
  {
    const H = t.fresh();
    H.scenarios.startSandbox({ style: 'plains', size: 64, seed: 9, noMoney: false, allUnlocked: true });
    const e = H.paths.entrances()[0], P = H.paths, N = H.nav, M = H.map, GU = H.guests;
    H.terrain.clear({ x0: e.x - 12, y0: e.y - 20, x1: e.x + 12, y1: e.y - 1 }, FREE);
    const b = new H.scenarios.Builder(e, FREE);
    b.flat(-10, 1, 10, 18); b.street(0, 1, 0, 6);
    H.weather.setFixed('fair');
    const y = e.y - 6, z = P.at(e.x, y).z, X = (u) => e.x + u;
    // a hill two levels high over u 3..5 (three rows wide), a bank one level high at u 9
    for (let u = 3; u <= 5; u++) for (let v = -1; v <= 1; v++) t.ok(M.setShape(X(u), y + v, z + 4, 0).ok, 'hill');
    t.ok(M.setShape(X(9), y, z + 2, 0).ok, 'bank');
    const tar = H.content.get('path', 'tarmac').cost;
    for (let u = 1; u <= 2; u++) t.ok(P.place({ x: X(u), y, style: 'tarmac' }, FREE).ok, 'path to the hill');
    t.eq(P.place({ x: X(3), y, style: 'tarmac' }, { test: true }).z, z + 4, 'the path tool on the land lays on top of the hill');
    const r = P.place({ x: X(3), y, z, style: 'tarmac' }, { test: true });
    t.ok(r.ok && r.ug === P.TUNNEL && r.cost > tar, 'a piece at the height of the plain goes through the hill in a tunnel, for ' + r.cost / 100 + ' against ' + tar / 100);
    for (let u = 3; u <= 5; u++) t.ok(P.place({ x: X(u), y, z, style: 'tarmac' }).ok, 'tunnel tile');
    for (let u = 6; u <= 8; u++) t.ok(P.place({ x: X(u), y, style: 'tarmac' }, FREE).ok, 'path beyond');
    t.ok(N.connected(X(0), y, z, X(8), y, z), 'the tunnel joins the two sides');
    t.eq(P.landClass(P.at(X(4), y, z), X(4), y), P.TUNNEL, 'landClass: tunnel');
    t.eq(P.landClass(P.at(X(2), y, z), X(2), y), P.OPEN, 'landClass: open');
    // a path over the hill crosses the tunnel without joining it
    for (let v = -1; v <= 1; v++) t.ok(P.place({ x: X(4), y: y + v, style: 'tarmac' }, FREE).ok, 'path on the hill');
    t.ok(P.at(X(4), y).z === z + 4 && P.at(X(4), y, z).z === z, 'two paths in one tile: the one on the land is the default');
    t.ok(!N.connected(X(4), y, z + 4, X(4), y, z), 'they do not meet');
    t.eq(P.placeItem({ x: X(4), y, z, item: 'bench' }, { test: true }).err, 'path.err.itemTunnel', 'no bench in a tunnel');
    t.ok(P.placeItem({ x: X(4), y, item: 'bench' }, { test: true }).ok, 'one on the path above');
    t.ok(!M.setShape(X(3), y, z + 2, 0, { test: true }).ok, 'the land over a tunnel cannot be dug into it');
    t.ok(P.hidden(X(4), y, z) && !P.hidden(X(4), y, z + 4) && !P.hidden(X(2), y, z), 'who walks in the tunnel is out of sight, who walks over it is not');
    // a cutting: the bank is not high enough for a tunnel
    const c = P.place({ x: X(9), y, z, style: 'tarmac' });
    t.ok(c.ok && c.ug === P.CUT && P.landClass(P.at(X(9), y, z), X(9), y) === P.CUT && !P.hidden(X(9), y, z), 'through a low bank the path runs in a cutting, open to the sky');
    t.eq(P.place({ x: X(9), y, style: 'tarmac' }, { test: true }).err, 'err.obstructed', 'nothing is laid over a cutting');
    // guests walk through
    N.setTarget('test:far', X(8), y, z);
    t.eq(N.dist('test:far', X(1), y, z), 7, 'seven steps through the hill');
    const g = GU.spawnAt(X(1), y);
    g.stay = 1e9; g.hap = 80; g.en = 100; g.hun = g.thi = g.bat = 0;
    let inside = 0, far = false;
    for (let k = 0; k < 3000 && !(far && inside); k++) {
      H.sim.step(1);
      if (g.tx >= X(3) && g.tx <= X(5) && g.ty === y && Math.abs(g.z - z) < 0.5) inside++;
      if (g.tx >= X(6) && g.ty === y) far = true;
    }
    t.ok(inside > 0 && far, 'a guest strolls through the tunnel to the far side');
    const H2 = t.fresh();
    H2.loadState(JSON.parse(JSON.stringify(H.state)));
    t.ok(H2.nav.connected(X(0), y, z, X(8), y, z) && H2.paths.landClass(H2.paths.at(X(4), y, z), X(4), y) === P.TUNNEL, 'a loaded game has the tunnel');
    const cash = H.finance.cash();
    t.ok(P.remove({ x: X(4), y, z }).ok && H.finance.cash() > cash && P.at(X(4), y).z === z + 4 && !N.connected(X(0), y, z, X(8), y, z), 'the tunnel tile is removed by its height; the path above stays');
    t.eq(H.errors.count, 0, 'no errors: ' + H.errors.list.join(' | '));
  }
}
