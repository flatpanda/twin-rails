// 68-scenarios.manage.js -- the management scenarios: each starts in a
// complete park that the generator (68-parkgen.js) builds from the entry's
// `park` spec, with a new layout for every new game, and asks for a business
// figure. A group of its own in the picker, open from the start.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G, S = G.scenarios;
  function month(year, m) { return { year: year, month: m }; }   // m: 0 = January
  var OCT = 9;

  // An entry is a catalogue entry (68-scenarios.js) with a `park` spec instead of `build`:
  //   park: { rides: 20, coasters: { count: 4, types: ['timberCoaster'] }, ... }   (G.parkgen.normalise)
  // `tier` is how hard it is (the picker shows it); `needs` plays no part. docs/api-scenarios.md, section 6.

  // Tier 1 -------------------------------------------------------------
  // A healthy park of a dozen rides: grow it.
  S.define({
    id: 'marigold', tier: 1, seed: 2101,
    land: { style: 'plains', relief: 0.6, flora: 0.9 },
    cash: 800000, maxLoan: 1500000, rate: 6, landPrice: 8000, pricing: 'both',
    research: { unlocked: ['ride:ferris', 'ride:bumper', 'ride:swing', 'ride:timberCoaster'] },
    park: { rides: 12, coasters: 1, water: [0, 1], transport: 0, scenery: 'planted', staff: 'fair', age: [2, 5], prices: 'fair' },
    // (600 guests at 650 until stage 5: the manager won 92 of 100 layouts, losing on the rating; with
    // the guard rule the weakest layouts end at 545 to 600. The untouched park reaches 333 guests at
    // most. docs/fusion-ports.md s5-bal-manage)
    objective: { type: 'guests', guests: 450, rating: 580, by: month(3, OCT), lose: { rating: { below: 350, months: 3 } } },
  });
  // Gentle rides only, and guests who came for more. The village allows nothing tall.
  S.define({
    id: 'lullaby', tier: 1, seed: 2102,
    land: { style: 'lakeland', relief: 0.5, water: 0.7, flora: 1 },
    cash: 1200000, maxLoan: 1500000, rate: 6, landPrice: 8000, pricing: 'both',
    research: { unlocked: ['ride:swing', 'ride:hopCoaster', 'ride:fryShack'] },
    guests: { intensityMin: 2.5, intensityMax: 9 },
    rules: { maxHeight: 25 },          // 20 m
    park: { rides: 10, coasters: 0, thrill: 0, water: 0, transport: [0, 1], scenery: 'lush', staff: 'fair', age: [3, 8], prices: 'fair' },
    // (a rating of 720 until stage 5: 98 of 100 layouts; s5-bal-manage)
    objective: { type: 'guests', guests: 650, rating: 690, by: month(3, OCT), lose: { rating: { below: 350, months: 3 } } },
  });

  // A pier where nobody pays at the gate.
  S.define({
    id: 'brassanchor', tier: 1, seed: 3302,
    land: { style: 'coast', relief: 0.6, flora: 0.8 },
    cash: 900000, maxLoan: 1200000, rate: 7, landPrice: 10000, pricing: 'rides',
    weather: { climate: 'warm' },
    research: { unlocked: ['ride:bumper', 'ride:lemonadeStand', 'ride:logFlume'] },
    guests: { cashMin: 5000, cashMax: 12000 },
    park: { rides: 14, coasters: [1, 2], water: 1, transport: 0, paths: 'promenade', surface: 'boardwalk', scenery: 'planted', staff: 'fair', age: [3, 7], prices: 'giveaway' },
    // ($1,100 until stage 5: 91 of 100 layouts, 95 once the manager hired guards against the repair bill;
    // the losers' best months lie at $825 to $1,065, the untouched park's at $728 at most. s5-bal-manage)
    objective: { type: 'rideIncome', income: 90000, by: month(3, OCT), lose: { rating: { below: 300, months: 3 } } },
  });

  // Tier 2 -------------------------------------------------------------
  // The example of the request: twenty rides, four of them coasters, all of them wooden.
  S.define({
    id: 'timberline', tier: 2, seed: 3301,
    land: { style: 'forest', relief: 0.6, flora: 0.8 },
    cash: 700000, loan: 400000, maxLoan: 1600000, rate: 7, landPrice: 9000, pricing: 'both',
    research: { unlocked: ['ride:timberCoaster'], funding: 0 },
    rules: { coasterTypes: ['timberCoaster'] },
    park: {
      rides: 20, coasters: { count: 4, types: ['timberCoaster'] }, age: [8, 14], staff: { handyman: 3, mechanic: 1 }, scenery: 'planted',
      condition: { reliability: 'poor', brokenRides: 2, litter: 0.2 },
    },
    // (65 % and 500 until stage 5: 98 of 100 layouts, the thinnest at 64 %; s5-bal-manage)
    objective: { type: 'satisfaction', happiness: 62, guests: 450, by: month(3, OCT), lose: { rating: { below: 300, months: 3 } } },
  });
  // Big, filthy, and four people to keep it.
  S.define({
    id: 'grubby', tier: 2, seed: 3303,
    land: { style: 'hills', relief: 0.5, flora: 0.9 },
    cash: 1400000, maxLoan: 1500000, rate: 7, landPrice: 9000, pricing: 'both',
    research: { unlocked: ['ride:ferris', 'ride:swing', 'ride:bumper', 'ride:haunted'], funding: 0 },
    park: {
      rides: 24, coasters: [2, 3], scenery: 'lush', staff: { handyman: 2, mechanic: 2 }, age: [4, 9], prices: 'fair',
      condition: { litter: 0.7, vandalism: 0.4, reliability: 'worn' },
    },
    // (planted until v1.0: the manager won 93.5 % of layouts 1-200; the losers sank in the first winter
    // with the rating under 500 and never held it with the guests for three months. Lush gardens keep
    // the rating up while the dirt is swept: 100 % of layouts 1-200, the untouched park 0 %, still dirty.
    // docs/fusion-ports.md s5-bal-five)
    objective: { type: 'streak', rating: 540, guests: 330, months: 3, by: month(3, OCT), lose: { rating: { below: 200, months: 4 } } },
  });

  // Tier 3 -------------------------------------------------------------
  // Mortgaged to the weathercock, and priced as if it were not.
  S.define({
    id: 'borrowedcrown', tier: 3, seed: 4401,
    land: { style: 'river', relief: 0.6, flora: 0.9 },
    cash: 500000, loan: 600000, maxLoan: 1200000, rate: 8, landPrice: 10000, pricing: 'both',
    research: { unlocked: ['ride:steelCoaster', 'ride:ferris', 'ride:swing'], funding: 0 },
    park: { rides: 14, coasters: 1, water: 0, transport: 0, scenery: 'planted', staff: 'fair', age: [2, 5], prices: 'dear' },
    // (a park value of $4,000 until v1.0: below what the park is worth at the start ($4,500 to $7,100), so
    // selling two rides on day 1 and repaying the loan won; $8,000 makes the park grow while it pays.
    // Manager: 96 of layouts 1-100, 97 of 101-200)
    objective: { type: 'repay', value: 800000, by: month(4, OCT), lose: { rating: { below: 300, months: 3 } } },
  });
  // The biggest park in the country loses money every month.
  S.define({
    id: 'colossus', tier: 3, seed: 4402,
    land: { style: 'plains', relief: 0.5, water: 0.6, flora: 0.8 },
    cash: 800000, loan: 6000000, maxLoan: 7000000, rate: 9, landPrice: 12000, pricing: 'gate',
    research: { allUnlocked: true, funding: 3 },
    rules: { noLand: true },
    park: {
      rides: 32, coasters: [4, 5], water: [1, 2], transport: 1, scenery: 'lush', age: [6, 11], prices: 'giveaway',
      stalls: { food: 7, drink: 6, souvenir: 4, facilities: 6 },
      staff: { handyman: 30, mechanic: 16, guard: 12, entertainer: 18 },
      condition: { reliability: 'worn' },
    },
    objective: { type: 'profit', profit: 250000, months: 4, by: month(2, OCT), lose: { rating: { below: 300, months: 3 } } },
  });

  // From the other game ------------------------------------------------
  // Six premises from Lift Hill Tycoon's management scenarios (docs/fusion-ports.md sc-a-manage), each
  // a park built with a named flaw (spec.flaws, 68-parkgen.js) and a `goals` objective; renamed and
  // re-premised where they met a park above. The targets come from the manager of
  // test/balance-scenarios.player.mjs over six layouts, never from the other game; the premise check
  // of test/manage-balance.test.mjs plays each one again with the fix left undone (PREMISE there).

  // Overstaffed, and every ticket at pocket-money prices.
  S.define({
    id: 'gullwing', tier: 1, seed: 5101,
    land: { style: 'lakeland', relief: 0.4, water: 1, flora: 0.8 },
    cash: 800000, loan: 1000000, maxLoan: 2000000, rate: 7, landPrice: 9000, pricing: 'both',
    research: { unlocked: ['ride:ferris', 'ride:bumper', 'ride:swing', 'ride:timberCoaster', 'ride:hopCoaster', 'ride:logFlume'] },
    park: { rides: 12, coasters: [1, 2], water: 1, transport: 0, paths: 'loop', scenery: 'lush', staff: 'fair', age: [2, 4], prices: 'giveaway', flaws: ['overstaffed'] },
    // (until v1.0: a planted promenade and $1,000 of profit in the deadline month alone, which the
    // manager won on 64.5 % of layouts 1-200. Two causes: the month's result carries a refurbishment
    // or a campaign whole, so the goal now reads a three-month mean (67-objectives.js); and a quarter
    // of the parks fell into thirst, dirt and a bad name in the first months and never drew 500 guests.
    // A lush promenade holds its rating through that start: the manager wins 97 % of layouts 1-200, the
    // park at pocket-money prices 3 %. docs/fusion-ports.md s5-bal-five)
    objective: { type: 'goals', goals: { monthlyProfit: 140000, guests: 550 }, by: month(2, OCT), lose: { rating: { below: 300, months: 3 } } },
  });
  // Far more guests than the park was built for, two toilets and hardly a snack.
  S.define({
    id: 'willowmere', tier: 1, seed: 5102,
    land: { style: 'lakeland', relief: 0.5, water: 0.8, flora: 1.1 },
    cash: 1200000, loan: 800000, maxLoan: 2500000, rate: 7, landPrice: 9000, pricing: 'both',
    research: { unlocked: ['ride:ferris', 'ride:bumper', 'ride:haunted', 'ride:swing', 'ride:timberCoaster', 'ride:logFlume', 'ride:hotDogCart', 'ride:pizzaOven'] },
    park: { rides: 20, coasters: [2, 3], water: 1, transport: 1, scenery: 'lush', staff: 'fair', age: [2, 5], prices: 'fair', flaws: ['crowded', 'few_toilets', 'few_food', 'long_queues'] },
    // (1,100 guests until stage 5: 90 of 100 layouts with the guard rule, the losers at 800 to 1,089; with the
    // fix left undone the park holds 904 at most in 95 of 100. s5-bal-manage)
    objective: { type: 'goals', goals: { guests: 950, happiness: 72 }, by: month(3, OCT), lose: { rating: { below: 300, months: 3 } } },
  });
  // Dear rides, three tired stalls, nowhere to sit and nowhere to put the wrappers.
  S.define({
    id: 'driftwood', tier: 2, seed: 5103,
    land: { style: 'coast', relief: 0.4, flora: 0.6 },
    cash: 2000000, maxLoan: 2500000, rate: 8, landPrice: 11000, pricing: 'both',
    weather: { climate: 'warm' },
    research: { unlocked: ['ride:bumper', 'ride:spinner', 'ride:hopCoaster', 'ride:miniRailway', 'ride:fryShack', 'ride:iceCreamStall', 'ride:balloonStall'] },
    researchFocus: 'shop',
    park: { rides: 13, coasters: [1, 2], water: 0, transport: 1, paths: 'promenade', surface: 'boardwalk', scenery: 'bare', staff: 'fair', age: [3, 6], prices: 'dear', stalls: { drink: 0 }, flaws: ['few_food', 'no_benches', 'no_bins'] },
    // ($8,000 cash and a $6,000 loan, one drink stall, happiness 54 and a value of $8,000 until v1.0: the
    // manager won 77.5 % of layouts 1-200. One park in five sank in its first season (thirst in a warm
    // climate, litter, smashed benches, a bad name) with no money for the stalls and the crew that would
    // have turned it; more money alone let a park that built no stall win as well, on its one drink
    // stall. Now $20,000 and no loan, and no drink stall at all: the manager builds one in the first
    // month, a park without the fix stays thirsty. Manager 97 % of layouts 1-200, without stalls 3.5 %.
    // docs/fusion-ports.md s5-bal-five)
    objective: { type: 'goals', goals: { shopProfit: 65000, happiness: 50, parkValue: 1200000 }, by: month(3, OCT), lose: { rating: { below: 300, months: 3 } } },
  });
  // The old woodland fairground nobody has looked after.
  S.define({
    id: 'thistledown', tier: 2, seed: 5104,
    land: { style: 'forest', relief: 0.5, flora: 1.2 },
    cash: 400000, loan: 1200000, maxLoan: 2200000, rate: 8, landPrice: 7000, pricing: 'both',
    weather: { climate: 'cold' },
    research: { unlocked: ['ride:ferris', 'ride:bumper', 'ride:haunted', 'ride:maze', 'ride:circus', 'ride:timberCoaster', 'ride:candyFlossStall', 'ride:popcornCart'] },
    park: {
      rides: 11, coasters: { count: 1, types: ['timberCoaster'] }, water: 0, transport: 0, scenery: 'lush', staff: 'thin', age: [6, 9], prices: 'fair', flaws: ['no_bins'],
      condition: { litter: 0.6, vandalism: 0.5, reliability: 'poor', brokenRides: 2 },
    },
    // (a rating of 700 until stage 5: 95 of 100 layouts, every loss on the rating; s5-bal-manage)
    objective: { type: 'goals', goals: { guests: 900, happiness: 76, rating: 650 }, by: month(3, OCT), lose: { rating: { below: 200, months: 4 } } },
  });
  // A hilltop of worn-out coasters whose takings slide every season.
  S.define({
    id: 'highcrest', tier: 3, seed: 5105,
    land: { style: 'hills', relief: 1, flora: 0.9 },
    cash: 1600000, loan: 600000, maxLoan: 1600000, rate: 9, landPrice: 8000, pricing: 'both',
    weather: { climate: 'cold' },
    research: { unlocked: ['ride:lookout', 'ride:ship', 'ride:inverterShip', 'ride:topSpin', 'ride:drop', 'ride:timberCoaster', 'ride:mineTrain', 'ride:loopCoaster', 'ride:steelCoaster'] },
    researchFocus: 'coaster',
    guests: { intensityMin: 3, intensityMax: 9.5 },
    park: {
      rides: 14, coasters: { count: 3, types: ['timberCoaster', 'mineTrain', 'loopCoaster'] }, water: 1, transport: 0, scenery: 'lush', staff: 'fair', age: [5, 8], prices: 'fair',
      condition: { reliability: 'poor', brokenRides: 1 },
    },
    // ($550 of tickets until stage 5: 94 of 100 layouts with the guard rule; s5-bal-manage)
    // (a park value of $12,000 until v1.0, with scenery at its full price: 79 of 100 layouts once it
    // counted at its sale price; the park without its fix reaches $9,200 at most; s5-scenery-value)
    // (planted and $9,500 until v1.0: 95 % of layouts 1-100 but 92 % of 101-200; the losers' worn-out
    // parks lost money for years, went insolvent or let their value slide below the target. In lush
    // grounds the park holds its guests while the manager builds; the scenery counts in the value, so
    // the target rises with it: manager 97.5 % of layouts 1-200, the new rides alone 2.5 %, the park
    // without new rides and left alone 0 %. docs/fusion-ports.md s5-bal-five)
    objective: { type: 'goals', goals: { rideIncome: 45000, parkValue: 1600000 }, by: month(4, OCT), lose: { rating: { below: 300, months: 3 } } },
  });
  // A grand valley park built on borrowed money, with a staff list that runs for pages.
  S.define({
    id: 'goldspire', tier: 3, seed: 5106,
    land: { style: 'valley', relief: 0.6, water: 0.6, flora: 1 },
    cash: 300000, loan: 2000000, maxLoan: 4500000, rate: 9, landPrice: 15000, pricing: 'both',
    research: { allUnlocked: true, funding: 1 },
    park: {
      rides: 22, coasters: { count: 3, types: ['timberCoaster', 'loopCoaster', 'steelCoaster'] }, water: 1, transport: 1, scenery: 'lush', staff: 'fair', age: [3, 6], prices: 'fair',
      stalls: { food: 4, drink: 3, souvenir: 2, facilities: 4 }, gardens: { statues: 4 }, flaws: ['overstaffed'],
      condition: { reliability: 'worn' },
    },
    // (park value, not company value: the park's own takings repay the loan, so a park left alone with
    // one repayment made was worth $56,000 to $107,000 as a company; its park value stays at $23,000 to
    // $27,000 while a manager who builds and mends reaches $35,000 to $48,000. docs/fusion-ports.md
    // bal-2b-goldspire)
    // ($29,000 until v1.0, with scenery at its full price: 52 of 100 layouts once it counted at its sale
    // price; a park that repays the loan and does nothing else reaches $17,100 at most; s5-scenery-value)
    // (a $45,000 loan, the whole of the bank's limit, until v1.0: the manager won 83 % of layouts 1-200,
    // 33 of the 34 losses still owing $1,000 to $38,000 at the deadline; the park earns about $800 a month
    // after its wages and interest, too little for $45,000 at 9 % in four years once it has been mended.
    // With $20,000 owed (the bank still lends up to $45,000) it is paid back in time; a park that only
    // repays reaches $17,600 of value at most. docs/fusion-ports.md s5-bal-five)
    objective: { type: 'goals', goals: { loan: 0, parkValue: 1900000 }, by: month(4, OCT), lose: { rating: { below: 300, months: 3 } } },
  });

  // ------------------------------------------------------------------ facts
  var PG = G.parkgen;
  function countText(r) {
    if (r.min === r.max) return String(r.min);
    return G.t(r.min === 0 ? 'scn.pf.upTo' : 'scn.pf.range', { a: r.min, b: r.max, n: r.max });
  }
  /**
   * What a management scenario's park is like, as lines a player reads (the picker, the briefing):
   * [[label key, text]] in the language of the moment. The counts are the spec's: "5 to 8" is
   * decided by the layout.
   */
  S.parkFacts = function (def) {
    if (!def || !def.park) return [];
    var spec = PG.normalise(def.park).spec, raw = def.park, rows = [], i, k;
    rows.push(['scn.pf.rides', String(spec.rides)]);
    var rest = [];
    for (i = 0; i < PG.CATS.length; i++) {
      var cat = PG.CATS[i], r = spec.cats[cat], given = raw[cat === 'coaster' ? 'coasters' : cat] !== undefined ? raw[cat === 'coaster' ? 'coasters' : cat] : (raw.flat || {})[cat];
      if (r.open) { rest.push('scn.pf.cat.' + cat); continue; }
      if (r.max === 0) continue;
      var text = countText(r);
      if (given && given.types) text = G.t('scn.pf.allOf', { n: text, list: given.types.map(function (id) { return G.t('ride.type.' + id); }).join(G.t('scn.ui.comma')) });
      rows.push(['scn.pf.cat.' + cat, text]);
    }
    for (i = 0; i < rest.length; i++) rows.push([rest[i], G.t('scn.pf.rest')]);      // (a class left open: whatever is not named above)
    var stalls = 0;
    for (k in spec.stalls) stalls += spec.stalls[k];
    rows.push(['scn.pf.stalls', String(stalls)]);
    var crew = [];
    ['handyman', 'mechanic', 'security', 'entertainer'].forEach(function (type) {
      if (spec.staff[type]) crew.push(G.t('scn.pf.crew', { n: spec.staff[type], name: G.t('staff.type.' + type) }));
    });
    rows.push(['scn.pf.staff', crew.length ? crew.join(G.t('scn.ui.comma')) : G.t('scn.pf.nobody')]);
    rows.push(['scn.pf.age', spec.age[0] === spec.age[1] ? G.t('scn.pf.years', { n: spec.age[0] }) : G.t('scn.pf.yearsRange', { a: spec.age[0], b: spec.age[1] })]);
    var c = spec.condition, state = [G.t('scn.pf.rel.' + c.reliability)];
    if (c.brokenRides) state.push(G.t('scn.pf.broken', { n: c.brokenRides }));
    if (c.litter > 0) state.push(G.t(c.litter >= 0.6 ? 'scn.pf.filthy' : 'scn.pf.littered'));
    if (c.vandalism > 0) state.push(G.t('scn.pf.vandal'));
    rows.push(['scn.pf.state', state.join(G.t('scn.ui.comma'))]);
    var fl = PG.FLAWS.filter(function (f) { return spec.flaws[f]; });
    if (fl.length) rows.push(['scn.pf.flaws', fl.map(function (f) { return G.t('scn.pf.flaw.' + f); }).join(G.t('scn.ui.comma'))]);
    rows.push(['scn.pf.prices', G.t('scn.pf.price.' + spec.prices)]);
    rows.push(['scn.pf.scenery', G.t('scn.pf.scn.' + spec.scenery)]);
    return rows;
  };

  G.i18n.add({
    en: {
      'scn.group.manage': 'Management scenarios', 'scn.group.manageNote': 'You take over a finished park. Its layout is new every time.',
      'scn.rule.coasterTypes': 'Only these roller coasters may be built: {list}', 'scn.err.coasterTypes': 'This scenario does not allow this kind of roller coaster',
      'scn.rule.noLand': 'No land may be bought', 'scn.err.noLand': 'No land may be bought in this scenario',
      'scn.pf.cat.coaster': 'Roller coasters', 'scn.pf.cat.thrill': 'Thrill rides', 'scn.pf.cat.gentle': 'Gentle rides', 'scn.pf.cat.water': 'Water rides', 'scn.pf.cat.transport': 'Transport rides',
      'scn.pf.rides': 'Rides', 'scn.pf.upTo': 'up to {n}', 'scn.pf.range': '{a} to {b}', 'scn.pf.allOf': '{n}, all of them: {list}', 'scn.pf.rest': 'the rest',
      'scn.pf.stalls': 'Stalls and facilities', 'scn.pf.staff': 'Staff', 'scn.pf.crew': '{n} × {name}', 'scn.pf.nobody': 'nobody',
      'scn.pf.age': 'Age of the rides', 'scn.pf.years': '{n} {n:year|years}', 'scn.pf.yearsRange': '{a} to {b} years',
      'scn.pf.state': 'Condition', 'scn.pf.rel.sound': 'rides well kept', 'scn.pf.rel.worn': 'rides worn', 'scn.pf.rel.poor': 'rides unreliable, long uninspected',
      'scn.pf.broken': '{n} {n:ride|rides} out of order', 'scn.pf.littered': 'litter on the paths', 'scn.pf.filthy': 'filthy paths', 'scn.pf.vandal': 'smashed benches and bins',
      'scn.pf.prices': 'Prices', 'scn.pf.price.fair': 'fair', 'scn.pf.price.dear': 'far too dear', 'scn.pf.price.cheap': 'cheap', 'scn.pf.price.giveaway': 'next to nothing',
      'scn.pf.scenery': 'Scenery', 'scn.pf.scn.bare': 'bare', 'scn.pf.scn.planted': 'some trees and flower beds', 'scn.pf.scn.lush': 'gardens everywhere',
      'scn.pf.layout': 'Layout', 'scn.pf.layoutNew': 'a new one every game', 'scn.pf.layoutN': 'Layout {n}',
      'scn.pf.flaws': 'Problems', 'scn.pf.flaw.long_queues': 'queue lines too short for the crowds', 'scn.pf.flaw.maze': 'streets that wander into dead ends',
      'scn.pf.flaw.overstaffed': 'far more staff than the park needs', 'scn.pf.flaw.crowded': 'packed with guests', 'scn.pf.flaw.no_bins': 'no bins',
      'scn.pf.flaw.no_benches': 'no benches', 'scn.pf.flaw.few_toilets': 'hardly a restroom', 'scn.pf.flaw.few_food': 'hardly a stall',
      'scn.gullwing.name': 'Gullwing Promenade',
      'scn.gullwing.brief': 'A cheerful lakeside promenade that is full every weekend and loses money every month. The last owner sold every ticket for pocket money and hired three times the staff the park needs. Make it pay, then make it bigger: the new owners want a monthly profit and a far larger crowd.',
      'scn.willowmere.name': 'Willowmere Resort',
      'scn.willowmere.brief': 'Holidaymakers pour into this lakeside resort, and it has long outgrown itself: the queues spill into the paths, there are two restrooms for the whole park and hardly a snack in sight. Keep the crowds coming and send them home happy.',
      'scn.driftwood.name': 'Driftwood Boardwalk',
      'scn.driftwood.brief': 'A sun-bleached boardwalk whose rides charge a fortune while its few tired stalls barely cover their stock. There is nowhere to sit and nowhere to throw a wrapper. The new owners want the shops to earn, the visitors to enjoy their day by the sea and the business to be worth a good deal more.',
      'scn.thistledown.name': 'Thistledown Fair',
      'scn.thistledown.brief': 'Once the pride of the county, this woodland fairground has been left to rot: litter piles up, the rides break down every day, vandals have smashed the benches and there is not one bin. Clean it up, mend it and win back the families who stopped coming.',
      'scn.highcrest.name': 'Highcrest',
      'scn.highcrest.brief': 'Thrill seekers once drove for hours to ride the coasters on this windy hilltop. Now the machines are worn out, one stands broken, and the ride takings slide every season. Bring the thrills back before the money runs dry.',
      'scn.goldspire.name': 'Goldspire',
      'scn.goldspire.brief': 'A lavish valley park built entirely on borrowed money: every ride is grand, the staff list runs for pages and the bank wants every cent of its twenty thousand back. Turn a handsome money pit into a business that owes nothing and is worth something.',
      'scn.marigold.name': 'Marigold Gardens',
      'scn.marigold.brief': 'A tidy park of a dozen rides, a coaster among them, that pays its way and has never tried for more. The owners have retired and left you the keys and one wish: fill it.',
      'scn.lullaby.name': 'Lullaby Green',
      'scn.lullaby.brief': 'Carousels, tea cups and a maze: the gentlest park in the county, and its guests are yawning. The village behind it allows nothing taller than {20#len}. Wake the place up all the same.',
      'scn.timberline.name': 'Timberline Park',
      'scn.timberline.brief': 'Four wooden coasters and sixteen other rides, all of them older than the one mechanic who looks after them. Two stand broken this morning and the regulars have begun to grumble. The trust that owns the park will have wood and nothing but wood for its coasters. Make the guests happy here again.',
      'scn.brassanchor.name': 'Brass Anchor Pier',
      'scn.brassanchor.brief': 'A boardwalk by the sea where anyone may stroll in for nothing and every ride has its own turnstile. The tickets have cost next to nothing for as long as anyone remembers, and the turnstiles have never been busy. Make them spin: a record month of ride tickets.',
      'scn.grubby.name': 'Grubby Hollow',
      'scn.grubby.brief': 'Two dozen rides, two handymen, and a carpet of litter between the smashed benches. The guests who still come hold their noses. Clean it up, keep it clean, and keep it full.',
      'scn.borrowedcrown.name': 'Borrowed Crown',
      'scn.borrowedcrown.brief': 'The last owner borrowed six thousand, built a handsome park and then priced it for royalty. Royalty did not come. The bank wants all of its money back, and the park must still be worth something on the day the last of it is paid.',
      'scn.colossus.name': 'Colossus Fields',
      'scn.colossus.brief': 'The biggest park in the country: thirty-two rides, a small army on the payroll, a gate ticket that is next to nothing, sixty thousand owed to the bank, and a loss every single month. Not one more tile of land may be bought. Turn it round: four good months in a row, before the bank loses patience.',
    },
    zh: {
      'scn.group.manage': '经营剧本', 'scn.group.manageNote': '接手一座已经建成的乐园。每次开局，布局都不一样。',
      'scn.rule.coasterTypes': '只允许建造这些过山车：{list}', 'scn.err.coasterTypes': '本剧本不允许建造这种过山车',
      'scn.rule.noLand': '不得购买土地', 'scn.err.noLand': '本剧本不得购买土地',
      'scn.pf.cat.coaster': '过山车', 'scn.pf.cat.thrill': '刺激设施', 'scn.pf.cat.gentle': '温和设施', 'scn.pf.cat.water': '水上设施', 'scn.pf.cat.transport': '交通设施',
      'scn.pf.rides': '游乐设施', 'scn.pf.upTo': '最多 {n}', 'scn.pf.range': '{a} 到 {b}', 'scn.pf.allOf': '{n}，全部为{list}', 'scn.pf.rest': '其余',
      'scn.pf.stalls': '商店与服务设施', 'scn.pf.staff': '员工', 'scn.pf.crew': '{name} {n} 名', 'scn.pf.nobody': '无',
      'scn.pf.age': '设施年龄', 'scn.pf.years': '{n} 年', 'scn.pf.yearsRange': '{a} 到 {b} 年',
      'scn.pf.state': '现状', 'scn.pf.rel.sound': '设施保养良好', 'scn.pf.rel.worn': '设施已见老旧', 'scn.pf.rel.poor': '设施故障频发，久未检查',
      'scn.pf.broken': '{n} 座设施出了故障', 'scn.pf.littered': '步道上有垃圾', 'scn.pf.filthy': '步道肮脏不堪', 'scn.pf.vandal': '长椅和垃圾桶被砸坏',
      'scn.pf.prices': '定价', 'scn.pf.price.fair': '合理', 'scn.pf.price.dear': '贵得离谱', 'scn.pf.price.cheap': '便宜', 'scn.pf.price.giveaway': '几乎白送',
      'scn.pf.scenery': '景观', 'scn.pf.scn.bare': '光秃秃', 'scn.pf.scn.planted': '有些树木和花坛', 'scn.pf.scn.lush': '处处是花园',
      'scn.pf.layout': '布局', 'scn.pf.layoutNew': '每次开局都不同', 'scn.pf.layoutN': '布局 {n}',
      'scn.pf.flaws': '问题', 'scn.pf.flaw.long_queues': '排队道太短，容不下人潮', 'scn.pf.flaw.maze': '步道绕来绕去，尽是死胡同',
      'scn.pf.flaw.overstaffed': '员工远超乐园所需', 'scn.pf.flaw.crowded': '游客挤得满满当当', 'scn.pf.flaw.no_bins': '没有垃圾桶',
      'scn.pf.flaw.no_benches': '没有长椅', 'scn.pf.flaw.few_toilets': '洗手间寥寥无几', 'scn.pf.flaw.few_food': '商店寥寥无几',
      'scn.gullwing.name': '鸥翼长廊',
      'scn.gullwing.brief': '一条欢快的湖畔长廊，每个周末都人满为患，却月月亏钱。前任老板把每张票都卖成了零花钱的价格，雇的员工也是乐园所需的三倍。先让它赚钱，再把它做大：新老板要的是每月盈利，还有多得多的游客。',
      'scn.willowmere.name': '柳湖度假村',
      'scn.willowmere.brief': '度假的人们涌进这座湖畔度假村，它早已不堪重负：队伍排到了步道上，整个乐园只有两间洗手间，想找点吃的也难。留住人潮，让他们开开心心地回家。',
      'scn.driftwood.name': '漂木栈道',
      'scn.driftwood.brief': '一条被阳光晒得发白的木栈道，设施票价高得吓人，寥寥几个破旧的小摊却连进货钱都快赚不回来。没地方坐，也没地方扔包装纸。新老板希望商店真正赚钱，游客在海边玩得开心，整个产业也要大大增值。',
      'scn.thistledown.name': '蓟花集市',
      'scn.thistledown.brief': '这座林间游乐场曾是全县的骄傲，如今却无人打理：垃圾越堆越高，设施天天出故障，长椅被人砸坏，连一个垃圾桶都没有。把它打扫干净、修好，把不再光顾的一家老小重新吸引回来。',
      'scn.highcrest.name': '高岗峰',
      'scn.highcrest.brief': '当年，追求刺激的游客不惜驱车几个小时，也要来这座多风的山顶坐过山车。如今机器老化严重，有一座已经坏了，设施门票收入也一季不如一季。在钱花光之前，把刺激重新带回来。',
      'scn.goldspire.name': '金塔谷',
      'scn.goldspire.brief': '一座完全靠借来的钱建起的豪华山谷乐园：设施个个气派，员工名单长得吓人，银行要收回全部两万元贷款。把这只好看的“吞金兽”变成一家不欠分文、值点钱的企业。',
      'scn.marigold.name': '金盏花园',
      'scn.marigold.brief': '一座整洁的乐园，十二座设施，其中有一座过山车。它一直收支相抵，也从没想过更进一步。业主退休了，把钥匙留给你，只有一个心愿：让它坐满游客。',
      'scn.lullaby.name': '摇篮曲绿地',
      'scn.lullaby.brief': '旋转木马、咖啡杯和一座迷宫：全县最温和的乐园，游客们正在打哈欠。乐园背后的村子不允许任何建筑高于 {20#len}。照样把这里唤醒。',
      'scn.timberline.name': '林线乐园',
      'scn.timberline.brief': '四座木质过山车，外加十六座别的设施，个个都比照看它们的那位机械师年纪大。今天一早就有两座出了故障，老主顾们开始抱怨了。拥有乐园的信托基金只认木头：过山车只能建木质的。让游客重新在这里玩得开心。',
      'scn.brassanchor.name': '铜锚栈桥',
      'scn.brassanchor.brief': '海边的一条木栈道，谁都可以免费进来散步，每座设施各有各的检票口。打从人们记事起，这里的票价就低得几乎白送，检票口也从没忙过。让它们转起来：创下设施门票的单月纪录。',
      'scn.grubby.name': '邋遢谷',
      'scn.grubby.brief': '二十四座设施，两名清洁工，被砸坏的长椅之间铺满了垃圾。还肯来的游客都捏着鼻子。把它打扫干净，一直保持干净，还要让它坐满。',
      'scn.borrowedcrown.name': '借来的王冠',
      'scn.borrowedcrown.brief': '上一任业主借了六千元，建起一座漂亮的乐园，然后按王室的身价定了票价。王室没有来。银行要收回全部贷款，而且还清最后一笔的那天，乐园还得值点钱。',
      'scn.colossus.name': '巨像原野',
      'scn.colossus.brief': '全国最大的乐园：三十二座设施，工资单上的人足够编成一支小部队，门票几乎白送，还欠着银行六万元，每个月都在亏钱。一格土地也不许再买。把它扭亏为盈：赶在银行失去耐心之前，连续四个月都有像样的利润。',
    },
  });
})();
