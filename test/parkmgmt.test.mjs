// Park management: rating bounds and direction, input providers, demand
// monotonicity, spawn rate, entrance fee and pricing models, history,
// objective registry, save round trip.
export default async function (G, t) {
  const DAY = G.C.TICKS_PER_DAY, P = G.park;
  G.newGame({ seed: 9, mapSize: 16, generator: G.mapgen.flat });
  G.research.setFunding({ level: 0 });

  // ---- rating: bounded for any input
  const rng = G.makeRng(77), names = P.inputNames();
  for (let n = 0; n < 3000; n++) {
    const i = {};
    for (const k of names) i[k] = rng.chance(0.15) ? rng.uniform(-50, 5000) : rng.uniform(0, k === 'guests' ? 3000 : 12);
    const r = P.computeRating(i);
    if (!(r >= 0 && r <= 999 && Math.round(r) === r)) t.fail('rating out of range: ' + r + ' for ' + JSON.stringify(i));
  }
  t.eq(P.computeRating({}), P.computeRating({ guests: 0, happiness: 0.6 }));
  t.ok(P.computeRating({}) > 250 && P.computeRating({}) < 450, 'an empty park is mediocre: ' + P.computeRating({}));
  const great = { guests: 1500, happiness: 0.97, rideCount: 40, rideVariety: 25, rideQuality: 8.5, scenery: 1, litter: 0, awards: 45 };
  t.eq(P.computeRating(great), 999, 'a superb park reaches the top');
  t.eq(P.computeRating({ guests: 500, happiness: 0, litter: 1, hungry: 500, thirsty: 500, lost: 500, accidents: 5 }), 0);
  // ---- rating: direction of each input
  const base = { guests: 400, happiness: 0.6, rideCount: 8, rideVariety: 6, rideQuality: 5, scenery: 0.3, litter: 0.2, hungry: 20, thirsty: 20, lost: 5, needToilet: 10, sick: 2, rideBroken: 1, accidents: 0.2, awards: 0 };
  const rate = (k, v) => P.computeRating(Object.assign({}, base, { [k]: v }));
  for (const [k, lo, hi] of [['happiness', 0.3, 0.9], ['rideCount', 2, 20], ['rideVariety', 1, 12], ['rideQuality', 2, 8], ['scenery', 0, 1], ['guests', 400, 1200], ['awards', -30, 30]]) {
    t.ok(rate(k, hi) > rate(k, lo), k + ' raises the rating');
  }
  for (const [k, lo, hi] of [['litter', 0, 0.9], ['hungry', 0, 200], ['thirsty', 0, 200], ['lost', 0, 100], ['needToilet', 0, 200], ['sick', 0, 100], ['rideBroken', 0, 4], ['accidents', 0, 2]]) {
    t.ok(rate(k, hi) < rate(k, lo), k + ' lowers the rating');
  }

  // ---- providers and the live rating
  t.eq(P.rating(), P.targetRating(), 'a new game starts at its target rating');
  const r0 = P.rating();
  let happy = 0.95, guests = 300;
  P.provide({ happiness: () => happy, guests: () => guests });
  P.provide('rideCount', () => 10);
  P.provide('rideVariety', () => 8);
  P.provide('rideQuality', () => 6);
  P.provide('rideCapacity', () => 200);
  t.eq(P.input('happiness'), 0.95); t.eq(P.inputs().rideCount, 10);
  const target = P.targetRating();
  t.ok(target > r0 + 200, 'rides and happy guests lift the target');
  G.sim.step(DAY);
  t.ok(P.rating() > r0 && P.rating() < target, 'the shown rating moves gradually');
  G.sim.step(DAY * 40);
  t.eq(P.rating(), P.targetRating(), 'and settles on the target');
  t.eq(P.history().rating.length, 41); t.eq(P.history().guests.length, 41);
  P.provide('happiness', () => { throw new Error('boom'); });
  const errs = G.errors.count;
  t.eq(P.input('happiness'), 0.6, 'a failing provider falls back to the default');
  t.ok(G.errors.count > errs);
  P.provide('happiness', () => NaN);
  t.eq(P.input('happiness'), 0.6);
  P.provide('happiness', () => happy);
  P.reportAccident(2);
  t.eq(P.input('accidents'), 2); t.eq(P.daysSinceAccident(), 0);
  t.ok(P.targetRating() < target - 150, 'an accident hurts');
  G.sim.step(DAY * 30 * 14);
  t.ok(P.input('accidents') < 0.2, 'and is forgotten over a year');
  G.state.parkmgmt.accidents = 0;

  // ---- demand: monotone in every input
  const dbase = { rating: 600, rideCount: 8, rideVariety: 6, rideCapacity: 160, shopCount: 3, fee: 1500, value: 2000, marketing: 1, weather: 1, awards: 1, ageMonths: 6 };
  const dem = (k, v) => P.computeDemand(Object.assign({}, dbase, { [k]: v })).target;
  for (const [k, vals] of [
    ['rating', [0, 200, 400, 600, 800, 999]], ['rideCount', [0, 2, 8, 20]], ['rideVariety', [0, 3, 6, 12]],
    ['rideCapacity', [0, 80, 160, 600]], ['shopCount', [0, 3, 10]], ['value', [300, 1000, 2000, 4000]],
    ['marketing', [1, 1.2, 1.8]], ['weather', [0.55, 0.9, 1.08]], ['awards', [0.8, 1, 1.2]], ['ageMonths', [0, 3, 12, 40]],
  ]) {
    for (let i = 1; i < vals.length; i++) t.ok(dem(k, vals[i]) > dem(k, vals[i - 1]), 'demand rises with ' + k + ' at ' + vals[i]);
  }
  const fees = [0, 500, 1000, 2000, 3000, 5000, 9000];
  for (let i = 1; i < fees.length; i++) t.ok(dem('fee', fees[i]) < dem('fee', fees[i - 1]), 'demand falls with the fee at ' + fees[i]);
  t.ok(dem('fee', 20000) >= 0);
  t.eq(P.computeDemand(Object.assign({}, dbase, { cap: 50 })).target, 50, 'the scenario cap holds');
  t.ok(P.computeDemand(Object.assign({}, dbase, { freeEntry: true, fee: 9000 })).target > dem('fee', 2000), 'pay-per-ride parks ignore the fee');

  // ---- spawn rate
  guests = 0;
  G.state.park.guests = 0;
  t.ok(P.setEntryFee({ fee: 500 }).ok);
  t.ok(P.targetGuests() > 100, 'ten rides draw a crowd: ' + P.targetGuests());
  const p0 = P.spawnRate();
  t.ok(p0 > 0 && p0 <= 0.6);
  G.state.park.guests = Math.floor(P.targetGuests() / 2);
  t.ok(P.spawnRate() < p0 && P.spawnRate() > 0, 'fewer arrivals as the park fills');
  // (Until stage 5a: no arrivals at all above the target. A park that had lost some of its draw
  // then sold no tickets until the crowd inside had gone home.)
  G.state.park.guests = P.targetGuests() + 5;
  const full = P.spawnRate(), visit = (G.guests.config().stayMin + G.guests.config().stayMax) / 2, pull = G.state.parkmgmt.pull;
  t.ok(full > 0 && full < p0 / 8, 'a trickle of arrivals above the target: ' + full);
  t.ok(Math.abs(pull - P.targetGuests()) <= 0.05 * P.targetGuests(), 'arrivals aim at the target with the standing of the last weeks: ' + pull + ' against ' + P.targetGuests());
  t.near(full, 0.0015 + 0.3 * pull / visit, 1e-9, 'three tenths of the stream that would hold that many guests');
  G.state.park.guests = 5 * P.targetGuests();
  t.eq(P.spawnRate(), full, 'however full the park is');
  G.state.park.guests = 0;
  P.setOpen(false);
  t.eq(P.spawnRate(), 0, 'a closed park gets nobody');
  P.setOpen(true);
  const tg = P.targetGuests();
  t.ok(P.setEntryFee({ fee: 15000 }).ok);
  t.ok(P.targetGuests() < tg / 3, 'an absurd fee keeps most guests away');
  t.eq(P.setEntryFee({ fee: -5 }).err, 'err.badValue');
  t.eq(P.setEntryFee({ fee: P.MAX_FEE + 10 }).err, 'err.badValue');
  t.ok(P.setEntryFee({ fee: 1200 }).ok);
  t.ok(P.demand().factors.price > 0 && P.demand().target === P.targetGuests());

  // ---- entrance value and paying at the gate
  t.ok(P.entranceValue() > 1000, 'ten decent rides are worth more than $10: ' + P.entranceValue());
  t.ok(P.computeEntranceValue({ rideCount: 12, rideQuality: 6, rating: 600 }) > P.computeEntranceValue({ rideCount: 4, rideQuality: 6, rating: 600 }));
  const cash = G.finance.cash();
  t.eq(P.payEntry(null), 1200);
  t.eq(P.payEntry({ type: 'parkFree' }), 0);
  t.eq(P.payEntry({ type: 'parkHalf' }), 600);
  t.eq(G.finance.cash(), cash + 1800);
  t.eq(G.finance.current().v.admission, 1800);
  t.deepEq([P.stats().admissions, P.stats().admissionIncome], [3, 1800]);

  // ---- entrance value: only rides that work count, and ride tickets take their share of the gate
  const ev = (o) => P.computeEntranceValue(Object.assign({ rideCount: 10, rideVariety: 6, rideQuality: 5, rating: 600 }, o));
  t.ok(ev({ rideBroken: 3 }) < ev({}), 'a ride that is out of order is worth nothing at the gate');
  t.eq(ev({ rideBroken: 3 }), ev({ rideCount: 7, rideVariety: 6 * 0.7 }), 'ten rides with three broken are worth what seven are');
  t.eq(ev({ rideBroken: 10 }), ev({ rideCount: 0, rideVariety: 0 }), 'all broken: an empty park');
  t.eq(ev({ rideBroken: 25 }), ev({ rideBroken: 10 }), 'never less than that');
  t.ok(ev({ ridePrices: 1 }) < ev({ ridePrices: 0.5 }) && ev({ ridePrices: 0.5 }) < ev({}), 'the dearer the rides, the less the gate can ask');
  const empty = ev({ rideCount: 0, rideVariety: 0 });
  t.near((ev({ ridePrices: 1 }) - empty) / (ev({}) - empty), 0.25, 0.01, 'rides at their fair price add a quarter of what free rides add');
  t.ok(ev({ rideCount: 1, rideVariety: 1, ridePrices: 1 }) > empty, 'a ride always adds something');
  t.eq(ev({ ridePrices: 3 }), ev({ ridePrices: 1 }), 'and no less than that');
  t.eq(P.inputs().ridePrices, 0, 'no rides, no ride prices'); t.eq(P.input('rideBroken'), 0);

  // ---- demand: broken rides draw nobody, and the park's name counts
  const dm = (o) => P.computeDemand(Object.assign({}, dbase, o));
  t.ok(dm({ rideBroken: 2 }).target < dm({}).target && dm({ rideBroken: 8 }).target < dm({ rideBroken: 2 }).target, 'demand falls with every ride out of order');
  t.eq(dm({ rideBroken: 8 }).base, dm({ rideCount: 0, rideVariety: 0, rideCapacity: 0 }).base, 'all broken draws what the stalls alone draw');
  const words = [0, 0.2, 0.4, 0.6, 0.8, 1];
  for (let i = 1; i < words.length; i++) t.ok(dm({ word: words[i] }).target > dm({ word: words[i - 1] }).target, 'demand rises with the word of mouth at ' + words[i]);
  t.near(dm({ word: 0 }).factors.word, 0.25, 1e-9); t.near(dm({ word: 0.6 }).factors.word, 1, 1e-9); t.near(dm({ word: 1 }).factors.word, 1.3, 1e-9);
  t.eq(dm({}).factors.word, 1, 'no word: neutral');
  t.eq(dm({ word: 7 }).factors.word, dm({ word: 1 }).factors.word); t.eq(dm({ word: -3 }).factors.word, 0.25);

  // ---- word of mouth: the running verdict of departing guests
  t.eq(P.wordOfMouth(), P.WORD_NEUTRAL, 'a new park has no name yet');
  t.eq(P.input('reputation'), P.WORD_NEUTRAL);
  const rep = (w) => P.computeRating(Object.assign({}, base, { reputation: w }));
  t.eq(rep(0.6), rep(1), 'a good name does not raise the rating');
  t.eq(rep(0.45), rep(0.6), 'nor does a middling one lower it');
  t.ok(rep(0.3) < rep(0.45) && rep(0) < rep(0.3), 'a bad name does');
  t.eq(rep(0.45) - rep(0), 150, 'by up to 150 points');
  for (let k = 0; k < 10; k++) P.noteVisit(1);
  const up = P.wordOfMouth();
  t.ok(up > 0.68 && up < 0.75, 'ten delighted guests lift it: ' + up);
  for (let k = 0; k < 200; k++) P.noteVisit(0);
  t.ok(P.wordOfMouth() < 0.01, 'two hundred disgusted ones ruin it: ' + P.wordOfMouth());
  t.ok(P.targetRating() < P.computeRating(Object.assign(P.inputs(), { reputation: 0.6 })) - 140, 'and the rating with it');
  const dem0 = P.demand();
  t.near(dem0.factors.word, 0.25, 0.02, 'three in four stay away'); t.eq(dem0.inputs.word, P.wordOfMouth());
  P.noteVisit(1, 30);
  t.eq(P.wordOfMouth(), 1, 'a weight of thirty guests turns it round at once');
  P.noteVisit(NaN); P.noteVisit(0.5, -4);
  t.near(P.wordOfMouth(), 1 - (1 - 0.6) / 30, 1e-4, 'a verdict that is no number counts as neutral, a negative weight as none');
  G.state.parkmgmt.word = 0.1;
  G.sim.step(DAY * 70);
  t.ok(P.wordOfMouth() > 0.33 && P.wordOfMouth() < 0.37, 'with nobody coming the talk dies down: half way back to neutral in ten weeks: ' + P.wordOfMouth());
  G.state.parkmgmt.word = P.WORD_NEUTRAL;

  // ---- a refund at the gate comes off the admission income
  {
    const inc = P.stats().admissionIncome, cashR = G.finance.cash(), led = G.finance.current().v.admission || 0;
    t.eq(P.refundEntry(250), 250); t.eq(P.refundEntry(-5), 0); t.eq(P.refundEntry(NaN), 0);
    t.eq(P.stats().admissionIncome, inc - 250); t.eq(G.finance.cash(), cashR - 250); t.eq(G.finance.current().v.admission || 0, led - 250);
    P.stats().admissionIncome += 250; G.finance.earn(250, 'admission');
  }

  // ---- the ride figures follow the park at once, also within one tick (a paused game)
  if (G.rides && G.rides.build) {
    const H = t.fresh();
    H.newGame({ seed: 9, mapSize: 32, generator: H.mapgen.flat, sandbox: true });
    t.eq(H.park.input('rideCount'), 0);
    const v0 = H.park.entranceValue();
    const r = H.rides.build({ type: 'carousel', x: 10, y: 10, dir: 0 }, { free: true, unlocked: true });
    t.ok(r.ok, 'carousel');
    const ride = H.rides.get(r.id);
    for (const role of ['entrance', 'exit']) { const sp = H.rides.hutSpots(ride, role).find((q) => !H.map.elementsAt(q.x, q.y).length); H.rides.placeHut({ id: ride.id, role, x: sp.x, y: sp.y }, { free: true }); }
    t.ok(H.rides.setStatus({ id: ride.id, status: 'open' }).ok, 'open');
    t.eq(H.park.input('rideCount'), 1, 'the new ride counts in the tick it opens');
    t.ok(H.park.entranceValue() > v0, 'and so does its worth at the gate');
    t.ok(H.park.input('ridePrices') > 0.5, 'its ticket price is seen: ' + H.park.input('ridePrices'));
    H.rides.breakDown(ride);
    t.eq(H.park.input('rideBroken'), 1); t.eq(H.park.entranceValue(), v0, 'broken down: an empty park again');
  }

  // ---- objective registry
  t.eq(P.objective(), null);
  P.setObjective(() => ({ status: 'active', title: { key: 'park.defaultName' }, lines: [{ key: 'park.defaultName', done: false, progress: 0.4 }] }));
  t.eq(P.objective().lines[0].progress, 0.4);
  P.setObjective(null);

  // ---- save round trip
  G.sim.step(DAY * 3 + 20);
  const text = G.save.serialize();
  G.sim.step(DAY * 20);
  const played = JSON.stringify([G.state.park, G.state.parkmgmt]);
  t.ok(G.save.load(text).ok);
  G.sim.step(DAY * 20);
  t.eq(JSON.stringify([G.state.park, G.state.parkmgmt]), played, 'park state survives a save and continues identically');

  // ---- pricing models
  t.eq(P.pricing(), 'both'); t.ok(P.canChargeEntry() && P.canChargeRides());
  G.newGame({ seed: 9, mapSize: 16, generator: G.mapgen.flat, scenario: { pricing: 'rides', entryFee: 2500, guestCap: 120 } });
  t.eq(P.pricing(), 'rides'); t.ok(!P.canChargeEntry() && P.canChargeRides());
  t.eq(P.entryFee(), 0, 'pay-per-ride parks have free entry');
  t.eq(P.setEntryFee({ fee: 500 }).err, 'park.err.freeEntry');
  t.eq(P.payEntry(null), 0);
  G.sim.step(DAY);
  t.ok(P.targetGuests() <= 120, 'scenario guest cap');
  G.newGame({ seed: 9, mapSize: 16, generator: G.mapgen.flat, scenario: { pricing: 'gate' } });
  t.ok(P.canChargeEntry() && !P.canChargeRides());

  // ---- what arrivals aim at: what is built counts at once, the park's standing gets round slowly
  {
    const H = t.fresh(), Q = H.park, pm = () => H.state.parkmgmt;
    H.newGame({ seed: 9, mapSize: 16, generator: H.mapgen.flat });
    H.research.setFunding({ level: 0 });
    H.weather.setFixed('fair');
    let rides = 10, broken = 0, hap = 0.7;
    Q.provide({ rideCount: () => rides, rideVariety: () => 6, rideQuality: () => 5, rideCapacity: () => rides * 20, rideBroken: () => broken, ridePrices: () => 1, happiness: () => hap, guests: () => 300 });
    // a young park has no name yet: the draw follows the target within days
    H.sim.step(DAY * 4);
    t.ok(Math.abs(pm().pull - Q.targetGuests()) <= 0.06 * Q.targetGuests(), 'in its first days a park draws what is there: ' + pm().pull + ' against ' + Q.targetGuests());
    H.sim.step(DAY * 116);
    const pull0 = pm().pull, target0 = Q.targetGuests();
    t.ok(Math.abs(pull0 - target0) <= 0.04 * target0, 'left alone the draw settles on the target: ' + pull0 + ' against ' + target0);
    // rides out of order for a day: the target of the hour would fall, the draw hardly moves
    broken = 4;
    H.sim.step(DAY);
    t.ok(Q.entranceValue() < 0.85 * Q.computeEntranceValue({ rideCount: 10, rideVariety: 6, rideQuality: 5, ridePrices: 1, rating: Q.rating() }), 'at the gate four rides out of order count at once');
    t.ok(pm().pull > 0.93 * pull0, 'four of ten rides out of order for a day keep few people at home: ' + pm().pull + ' against ' + pull0);
    t.ok(pm().down > 0.02 && pm().down < 0.1, 'the share out of order is a running mean: ' + pm().down);
    H.sim.step(DAY * 60);
    const pull1 = pm().pull;
    t.ok(pull1 < 0.7 * pull0 && Math.abs(pull1 - Q.targetGuests()) <= 0.05 * pull1, 'out of order for two months they do: ' + pull1);
    broken = 0;
    H.sim.step(DAY * 90);
    // the guests' mood: the rating follows in days, the draw in weeks
    const pull2 = pm().pull;
    hap = 0.4;
    H.sim.step(DAY * 10);
    const fell = Q.targetGuests();
    t.ok(fell < 0.9 * pull2 && pm().pull > fell + 0.6 * (pull2 - fell), 'ten bad days: the target is down to ' + fell + ', the draw from ' + pull2 + ' only to ' + pm().pull);
    H.sim.step(DAY * 90);
    t.ok(Math.abs(pm().pull - Q.targetGuests()) <= 0.05 * pull2, 'three bad months: ' + pm().pull + ' against ' + Q.targetGuests());
    // two new rides and a campaign count at once
    const before = pm().pull;
    rides = 12;
    H.sim.step(DAY);
    t.ok(pm().pull > 1.1 * before, 'two more rides draw more visitors from the first day: ' + pm().pull + ' against ' + before);
    // a save from before the running means: they start from what is there now
    const text = H.save.serialize(), doc = JSON.parse(text);
    if (doc.state && doc.state.parkmgmt) {
      delete doc.state.parkmgmt.pull; delete doc.state.parkmgmt.name; delete doc.state.parkmgmt.down;
      const H2 = t.fresh();
      t.ok(H2.save.load(JSON.stringify(doc)).ok, 'a save without them loads');
      t.ok(H2.park.spawnRate() > 0 && isFinite(H2.park.spawnRate()));
      H2.sim.step(DAY);
      t.ok(typeof H2.state.parkmgmt.name === 'number' && H2.state.parkmgmt.pull > 0 && H2.state.parkmgmt.down === 0, 'and has them a day later');
    }
  }

  // ---- awards: in force for four months, and for as long after as the park still deserves them
  {
    const H = t.fresh(), A = H.awards;
    H.newGame({ seed: 9, mapSize: 16, generator: H.mapgen.flat });
    let variety = 10;
    H.park.provide({ rideVariety: () => variety, rideCount: () => 12 });
    A.grant('variety'); A.grant('tidiest');           // (tidiest: undeserved, the park has no guests)
    H.sim.step(DAY * 30 * 5 + DAY);
    t.deepEq(A.active().map((a) => a.id), ['variety'], 'after five months the award the park still deserves is in force, the other has lapsed');
    t.eq(A.history().filter((h) => h.id === 'variety').length, 1, 'kept quietly: no second announcement');
    H.sim.step(DAY * 30 * 12);
    t.ok(A.active().some((a) => a.id === 'variety'), 'and a year later');
    variety = 6;
    H.sim.step(DAY * 62);
    t.ok(!A.active().some((a) => a.id === 'variety'), 'it lapses within two months of the park no longer deserving it');
  }

  longGrass(t);
}

// The long-grass rating part (G-ECON item 5, G-STAFF item 3): one point per 16 untidy tiles
// (G.grass.untidy, contract 3.0), at most 30, and only while the fusion flag `grass` is on.
function longGrass(t) {
  const G = t.fresh(), P = G.park;
  G.newGame({ seed: 9, mapSize: 16, generator: G.mapgen.flat });
  const own = G.grass, flag = G.fusion.FLAGS.grass;
  let untidy = 200;
  G.grass = Object.assign(Object.create(own || null), { untidy: () => untidy });
  try {
    G.fusion.set('grass', false);
    t.eq(P.input('longGrass'), 0, 'flag off: long grass is not counted');
    const base = { guests: 400, happiness: 0.6, rideCount: 8, rideVariety: 6, rideQuality: 5, scenery: 0.3, litter: 0.05 };
    t.eq(P.ratingParts(base).lost.grass, 0);
    G.fusion.set('grass', true);
    t.eq(P.input('longGrass'), 200, 'flag on: the tiles G.grass counts');
    const with200 = Object.assign({}, base, { longGrass: 200 });
    t.eq(P.ratingParts(with200).lost.grass, 12, 'a point per sixteen tiles (eight until the stage-3 BALANCE step)');
    t.eq(P.computeRating(base) - P.computeRating(with200), 12, 'taken off the rating');
    t.eq(P.ratingParts(Object.assign({}, base, { longGrass: 15 })).lost.grass, 0, 'fifteen tiles cost nothing');
    t.eq(P.ratingParts(Object.assign({}, base, { longGrass: 5000 })).lost.grass, 30, 'at most thirty points');
    t.deepEq(P.ratingAdvice(Object.assign({}, base, { longGrass: 400 })), { part: 'grass', points: 25 }, 'the advisor names it when it is the worst');
    untidy = 0;
    t.eq(P.input('longGrass'), 0);
  } finally {
    G.fusion.set('grass', undefined);
    G.fusion.FLAGS.grass = flag;
    G.grass = own;
  }
  t.eq(G.fusion.on('grass'), true, 'back to the default: on');
  t.eq(P.input('longGrass'), G.grass.untidy(), 'counting the real lawns again');
}
