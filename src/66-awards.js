// 66-awards.js -- park awards (G.awards). Once a month the park is judged on
// the same inputs the park rating uses (G.park.inputs()) plus price and
// safety; at most one flattering and one embarrassing award are handed out.
// An award stays in force for four months and nudges rating and demand.
// State: G.state.awards. SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, U = G.util;

  var DURATION = 120;     // days an award stays in force
  var COOLDOWN = 12;      // months before the same award can be given again
  var KEEP = 30;          // days an award is kept on at a time while the park still deserves it
  var HISTORY = 40;

  // state.awards = {
  //   active:  [{ id, until }],                 until: clock.days when its effect ends
  //   history: [{ id, day, month, year }],      oldest first
  //   given:   { id: monthsElapsed when last given }
  // }
  function st() { return G.state.awards; }
  function share(i, n) { return i.guests > 0 ? n / i.guests : 0; }

  // test(i): i = G.park.inputs() plus {rating, fee, value, canChargeEntry, age (months), accidentFree (days, -1 never)}
  var DEFS = [], BY_ID = {};
  function register(def) {
    if (BY_ID[def.id]) DEFS[DEFS.indexOf(BY_ID[def.id])] = def; else DEFS.push(def);
    BY_ID[def.id] = def;
    return def;
  }
  register({ id: 'tidiest', positive: true, test: function (i) { return i.guests >= 60 && i.litter <= 0.04; } });
  register({
    id: 'safest', positive: true, test: function (i) {
      return i.rideCount >= 5 && i.age >= 6 && i.rideBroken === 0 && (i.accidentFree < 0 || i.accidentFree >= 360);
    },
  });
  register({
    id: 'bestValue', positive: true, test: function (i) {
      return i.guests >= 60 && i.rideCount >= 4 && i.canChargeEntry && i.fee <= 0.6 * i.value;
    },
  });
  register({ id: 'beautiful', positive: true, test: function (i) { return i.scenery >= 0.6 && i.rideCount >= 3; } });
  register({
    id: 'bestFood', positive: true, test: function (i) {
      return i.guests >= 60 && i.foodVariety >= 5 && share(i, i.hungry + i.thirsty) <= 0.08;
    },
  });
  register({ id: 'happiest', positive: true, test: function (i) { return i.guests >= 80 && i.happiness >= 0.8; } });
  register({ id: 'variety', positive: true, test: function (i) { return i.rideVariety >= 10; } });
  register({ id: 'topRated', positive: true, test: function (i) { return i.age >= 6 && i.rating >= 850; } });
  register({ id: 'untidiest', positive: false, test: function (i) { return i.guests >= 40 && i.litter >= 0.4; } });
  register({ id: 'worstValue', positive: false, test: function (i) { return i.age >= 3 && i.rideCount >= 1 && i.fee > 0 && i.fee >= 1.6 * i.value; } });
  register({ id: 'leastSafe', positive: false, test: function (i) { return i.accidents >= 1.5; } });
  register({ id: 'worstFood', positive: false, test: function (i) { return i.guests >= 60 && share(i, i.hungry + i.thirsty) >= 0.3; } });
  register({ id: 'confusing', positive: false, test: function (i) { return i.guests >= 60 && share(i, i.lost) >= 0.12; } });
  register({ id: 'disappointing', positive: false, test: function (i) { return i.age >= 6 && i.rating < 300; } });
  // Guests a park needs before its rides win the water, colour or gentle award: an empty
  // park with rides nobody rides is no showcase (like the floors of B's awards above).
  var MIN_CROWD = 100;
  // Seven subjects after Lift Hill Tycoon's award table (aw-a, docs/fusion-ports.md), judged on
  // what the park runs (parkCounts below); names and thresholds are this game's own.
  register({ id: 'coasterCrown', positive: true, test: function (i) { return i.coastersGood >= 4; } });
  register({
    id: 'staffPride', positive: true, test: function (i) {
      return i.guests >= 150 && i.staff >= i.guests / 25 && i.litter <= 0.06 && i.rideBroken === 0;
    },
  });
  register({
    id: 'restroomStar', positive: true, test: function (i) {
      return i.guests >= 200 && i.toilets >= 4 && i.guests <= 128 * i.toilets && share(i, i.needToilet) <= 0.05;
    },
  });
  register({ id: 'splashCup', positive: true, test: function (i) { return i.guests >= MIN_CROWD && i.waterRides >= 3; } });
  register({ id: 'drawingBoard', positive: true, test: function (i) { return i.ownDesigns >= 3; } });
  register({ id: 'paintBox', positive: true, test: function (i) { return i.guests >= MIN_CROWD && i.rideCount >= 10 && i.rideColours >= 6; } });
  register({ id: 'gentleGrove', positive: true, test: function (i) { return i.guests >= MIN_CROWD && i.gentleRides >= 10 && i.gentleKinds >= 7; } });
  // An award and its opposite are never in force together: the newer verdict stands.
  var OPPOSITE = {};
  [['tidiest', 'untidiest'], ['bestValue', 'worstValue'], ['safest', 'leastSafe'], ['bestFood', 'worstFood'], ['topRated', 'disappointing']]
    .forEach(function (p) { OPPOSITE[p[0]] = p[1]; OPPOSITE[p[1]] = p[0]; });

  var GOOD_COASTER = 6;     // excitement (in fair weather) of a coaster that counts for the coaster award
  var GOOD_DESIGN = 5.5;    // ... and of a ride of the player's own design that counts for the designers' award
  /**
   * What the new award subjects look at, read from the rides and staff modules: open roller
   * coasters with excitement GOOD_COASTER or more, open water rides, open gentle
   * rides and their kinds, open tracked rides of the player's own design (ride.tk.src 'built' or 'library',
   * contract 3.0; rides without it do not count) with excitement GOOD_DESIGN or more, distinct
   * main colours among the open rides the player has repainted (a ride in its type's own colours
   * is nobody's choice), open toilets and the staff on the payroll. Every ride counted must
   * have had a guest on board: a ride nobody has ridden is refunded in full when demolished,
   * so counting it would let a park be built for the judges' visit and sold back after.
   */
  function parkCounts() {
    var o = { coastersGood: 0, waterRides: 0, gentleRides: 0, gentleKinds: 0, ownDesigns: 0, rideColours: 0, toilets: 0, staff: 0 };
    var R = G.rides, list = R && R.list ? R.list() : [], colours = {}, gentle = {};
    for (var k = 0; k < list.length; k++) {
      var r = list[k], t = R.type(r.type);
      if (!t || r.status !== 'open') continue;
      if (!R.isAttraction(r)) {
        if (t.items && t.items.indexOf('restroom') >= 0) o.toilets++;
        continue;
      }
      if (!(R.stats(r).customers > 0)) continue;
      var main = r.colors && r.colors[0];
      if (main && !(t.colors && t.colors[0] === main) && !colours[main]) { colours[main] = 1; o.rideColours++; }
      if (t.category === 'water') o.waterRides++;
      if (t.category === 'gentle') { o.gentleRides++; if (!gentle[t.id]) { gentle[t.id] = 1; o.gentleKinds++; } }
      if (!r.tested || !r.ratings) continue;
      var ex = r.mods && r.mods.fair !== undefined ? r.mods.fair : r.ratings.excitement;
      if (t.category === 'coaster' && ex >= GOOD_COASTER) o.coastersGood++;
      var src = r.tk && r.tk.src;
      if ((src === 'built' || src === 'library') && ex >= GOOD_DESIGN) o.ownDesigns++;
    }
    o.staff = G.staff && G.staff.list ? G.staff.list().length : 0;
    return o;
  }

  function judgeInputs() {
    var i = G.park.inputs ? G.park.inputs() : {}, pc = parkCounts();
    for (var key in pc) i[key] = pc[key];
    i.rating = G.state.park.rating;
    i.fee = G.park.entryFee ? G.park.entryFee() : G.state.park.entryFee;
    i.value = G.park.entranceValue ? G.park.entranceValue() : 0;
    i.canChargeEntry = G.park.canChargeEntry ? G.park.canChargeEntry() : true;
    i.age = G.clock.monthsElapsed();
    i.accidentFree = G.park.daysSinceAccident ? G.park.daysSinceAccident() : -1;
    return i;
  }
  function isActive(id) {
    var a = st().active;
    for (var k = 0; k < a.length; k++) if (a[k].id === id) return true;
    return false;
  }
  function grant(id) {
    var def = BY_ID[id], s = st(), c = G.state.clock;
    if (!def) return null;
    for (var k = s.active.length - 1; k >= 0; k--) if (s.active[k].id === id || s.active[k].id === OPPOSITE[id]) s.active.splice(k, 1);
    s.active.push({ id: id, until: c.days + DURATION });
    s.history.push({ id: id, day: c.day, month: c.month, year: c.year });
    if (s.history.length > HISTORY) s.history.splice(0, s.history.length - HISTORY);
    s.given[id] = G.clock.monthsElapsed();
    G.news.post({ kind: 'award', key: def.positive ? 'award.news.won' : 'award.news.lost', params: { name: { key: 'award.' + id + '.name' } } });
    G.sfx(def.positive ? 'award.won' : 'award.lost');
    G.events.emit('award', { id: id, positive: !!def.positive });
    return def;
  }

  G.awards = {
    DEFS: DEFS,
    /** Add an award: {id, positive, test(inputs) -> bool}; strings award.<id>.name / award.<id>.desc. */
    register: register,
    get: function (id) { return BY_ID[id] || null; },
    /** Awards whose effect is running: [{id, until}]. */
    active: function () { return st().active; },
    /** Every award received, oldest first: [{id, day, month, year}]. */
    history: function () { return st().history; },
    /** Awards that would be given if the judges came today (ignores cooldowns). */
    eligible: function () {
      var i = judgeInputs(), out = [];
      for (var k = 0; k < DEFS.length; k++) {
        try { if (DEFS[k].test(i)) out.push(DEFS[k].id); } catch (e) { G.reportError(e, 'award.' + DEFS[k].id); }
      }
      return out;
    },
    /** What the award subjects of the ride and staff counts look at (see parkCounts). */
    counts: parkCounts,
    /** Hand out an award now (scenario scripts, tests). */
    grant: grant,
    /** Multiplier on guest demand from the awards in force (0.75 .. 1.25). */
    demandFactor: function () {
      var a = st().active, f = 1;
      for (var k = 0; k < a.length; k++) f += BY_ID[a[k].id] && BY_ID[a[k].id].positive ? 0.05 : -0.07;
      return U.clamp(f, 0.75, 1.25);
    },
    /** Park rating points from the awards in force (-45 .. 45). */
    ratingBonus: function () {
      var a = st().active, b = 0;
      for (var k = 0; k < a.length; k++) b += BY_ID[a[k].id] && BY_ID[a[k].id].positive ? 10 : -14;
      return U.clamp(b, -45, 45);
    },
  };

  G.registerModule({
    name: 'awards',
    init: function (state) { state.awards = { active: [], history: [], given: {} }; },
    load: function (state) { if (!state.awards) this.init(state); },
    daily: function () {
      var a = st().active, day = G.state.clock.days;
      for (var k = a.length - 1; k >= 0; k--) if (day >= a[k].until) a.splice(k, 1);
    },
    monthly: function () {
      var s = st(), months = G.clock.monthsElapsed(), ids = G.awards.eligible(), pos = [], neg = [], day = G.state.clock.days, k;
      // An award that would lapse before the judges come again stays for another month while the
      // park still deserves it (quietly: the news is for an award won, not for one kept).
      for (k = 0; k < s.active.length; k++) {
        var a = s.active[k];
        if (a.until - day <= KEEP && ids.indexOf(a.id) >= 0) a.until += KEEP;
      }
      for (k = 0; k < ids.length; k++) {
        var id = ids[k];
        if (isActive(id) || (s.given[id] !== undefined && months - s.given[id] < COOLDOWN)) continue;
        (BY_ID[id].positive ? pos : neg).push(id);
      }
      if (pos.length) grant(G.rng.pick(pos));
      if (neg.length) grant(G.rng.pick(neg));
    },
  });

  G.i18n.add({
    en: {
      'award.news.won': 'Your park has received the award "{name}"!',
      'award.news.lost': 'Your park has been named "{name}".',
      'award.tidiest.name': 'Spotless Path Pennant', 'award.tidiest.desc': 'Spotless paths with a busy crowd.',
      'award.safest.name': 'Steady Hands Shield', 'award.safest.desc': 'A full year without an accident and nothing broken.',
      'award.bestValue.name': 'Fair Ticket Ribbon', 'award.bestValue.desc': 'A lot of park for a small entrance fee.',
      'award.beautiful.name': 'Painted Garden Rosette', 'award.beautiful.desc': 'Outstanding gardens and scenery.',
      'award.bestFood.name': 'Golden Ladle', 'award.bestFood.desc': 'A wide choice of food and drink and nobody left hungry.',
      'award.happiest.name': 'Happiest guests', 'award.happiest.desc': 'Visitors leave delighted.',
      'award.variety.name': 'Widest choice of rides', 'award.variety.desc': 'Ten or more different kinds of ride.',
      'award.topRated.name': 'Park of the year', 'award.topRated.desc': 'An outstanding park rating.',
      'award.untidiest.name': 'Wrapper Wasteland', 'award.untidiest.desc': 'Litter everywhere.',
      'award.worstValue.name': 'Pickpocket Paradise', 'award.worstValue.desc': 'The entrance fee is far above what the park offers.',
      'award.leastSafe.name': 'Least safe park', 'award.leastSafe.desc': 'Too many accidents.',
      'award.worstFood.name': 'Rumbling Tummy Park', 'award.worstFood.desc': 'Crowds of hungry and thirsty guests.',
      'award.confusing.name': 'Wrong Turn Junction', 'award.confusing.desc': 'Too many guests cannot find their way.',
      'award.disappointing.name': 'Damp Squib of the Year', 'award.disappointing.desc': 'A very low park rating.',
      'award.coasterCrown.name': 'Thunder Track Cup', 'award.coasterCrown.desc': 'Four or more thrilling roller coasters that guests love to ride.',
      'award.staffPride.name': 'Busy Bee Badge', 'award.staffPride.desc': 'Plenty of staff for the crowd: clean paths and every ride running.',
      'award.restroomStar.name': 'Polished Tap Prize', 'award.restroomStar.desc': 'Enough spotless restrooms that nobody has to queue for long.',
      'award.splashCup.name': 'Silver Splash Trophy', 'award.splashCup.desc': 'Three or more water rides to cool off on.',
      'award.drawingBoard.name': 'Drawing Board Prize', 'award.drawingBoard.desc': 'Three or more exciting rides of the park\'s own design.',
      'award.paintBox.name': 'Paint Box Medal', 'award.paintBox.desc': 'Rides repainted in a cheerful spread of six colours or more.',
      'award.gentleGrove.name': 'Lazy Afternoon Garland', 'award.gentleGrove.desc': 'Ten or more gentle rides of seven kinds or more for a calm day out.',
    },
    zh: {
      'award.news.won': '你的乐园荣获“{name}”奖！',
      'award.news.lost': '你的乐园被评为“{name}”。',
      'award.tidiest.name': '洁净步道锦旗', 'award.tidiest.desc': '游客众多，步道却一尘不染。',
      'award.safest.name': '稳妥之盾', 'award.safest.desc': '整整一年没有事故，也没有故障设施。',
      'award.bestValue.name': '良心门票绶带', 'award.bestValue.desc': '门票便宜，内容丰富。',
      'award.beautiful.name': '繁花锦簇', 'award.beautiful.desc': '园林与景观出类拔萃。',
      'award.bestFood.name': '金汤勺', 'award.bestFood.desc': '餐饮选择丰富，没有游客挨饿。',
      'award.happiest.name': '游客最开心乐园', 'award.happiest.desc': '游客尽兴而归。',
      'award.variety.name': '设施最丰富乐园', 'award.variety.desc': '拥有十种以上不同的游乐设施。',
      'award.topRated.name': '年度最佳乐园', 'award.topRated.desc': '乐园评价极高。',
      'award.untidiest.name': '纸屑荒原', 'award.untidiest.desc': '到处都是垃圾。',
      'award.worstValue.name': '掏空钱包乐园', 'award.worstValue.desc': '门票远远高于乐园所能提供的体验。',
      'award.leastSafe.name': '最不安全乐园', 'award.leastSafe.desc': '事故太多。',
      'award.worstFood.name': '饥肠辘辘乐园', 'award.worstFood.desc': '大批游客又饿又渴。',
      'award.confusing.name': '绕晕乐园', 'award.confusing.desc': '太多游客找不到路。',
      'award.disappointing.name': '年度扫兴乐园', 'award.disappointing.desc': '乐园评价非常低。',
      'award.coasterCrown.name': '雷霆轨道杯', 'award.coasterCrown.desc': '拥有四座以上深受游客喜爱的刺激过山车。',
      'award.staffPride.name': '小蜜蜂勤务章', 'award.staffPride.desc': '员工充足：步道干净，设施全部运转。',
      'award.restroomStar.name': '锃亮水龙头', 'award.restroomStar.desc': '干净的洗手间足够多，没人需要久等。',
      'award.splashCup.name': '银浪花奖杯', 'award.splashCup.desc': '拥有三座以上可以消暑的水上设施。',
      'award.drawingBoard.name': '绘图板', 'award.drawingBoard.desc': '拥有三座以上自主设计的精彩设施。',
      'award.paintBox.name': '调色盒奖章', 'award.paintBox.desc': '设施重新涂装成六种以上的缤纷色彩，令人愉快。',
      'award.gentleGrove.name': '慵懒午后花环', 'award.gentleGrove.desc': '拥有七种以上、共十座以上温和设施，适合悠闲的一天。',
    },
  });
})();
