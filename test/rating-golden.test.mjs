// Golden park rating (G-ECON item 6, bal-golden-rating): B's rating formula
// (G.park.computeRating / ratingParts, src/24-parkmgmt.js) pinned on six
// fixed park states, so that any later change to the formula shows up here
// as a deliberate edit of these numbers and not as a silent drift of every
// balance band. Parts added later (such as `grass`, behind its fusion flag)
// must cost nothing for inputs that do not mention them.
//
// Changing the formula on purpose: re-run the states, paste the new values
// and say in the commit which band moved and why.
const STATES = {
  emptyPlot: {},
  firstWeek: { guests: 45, happiness: 0.72, rideCount: 3, rideVariety: 3, rideQuality: 3.1, scenery: 0.08, litter: 0.02, reputation: 0.6 },
  busySummer: { guests: 900, happiness: 0.78, hungry: 40, thirsty: 95, lost: 6, needToilet: 30, sick: 12, litter: 0.12, vandalism: 0.02, scenery: 0.45, rideCount: 14, rideVariety: 11, rideQuality: 5.6, rideBroken: 1, accidents: 0, awards: 20, reputation: 0.68 },
  neglected: { guests: 380, happiness: 0.41, hungry: 70, thirsty: 60, lost: 35, needToilet: 50, sick: 30, litter: 0.55, vandalism: 0.2, scenery: 0.1, rideCount: 8, rideVariety: 6, rideQuality: 4.2, rideBroken: 3, accidents: 0.6, awards: -14, reputation: 0.38 },
  showpiece: { guests: 2200, happiness: 0.91, hungry: 25, thirsty: 40, lost: 2, needToilet: 15, sick: 8, litter: 0.03, scenery: 0.85, rideCount: 32, rideVariety: 20, rideQuality: 7.4, rideBroken: 0, awards: 45, reputation: 0.82 },
  crashSite: { guests: 260, happiness: 0.55, hungry: 10, thirsty: 15, lost: 4, needToilet: 8, sick: 25, litter: 0.08, scenery: 0.3, rideCount: 9, rideVariety: 7, rideQuality: 6.1, rideBroken: 2, accidents: 1.8, awards: -45, reputation: 0.5 },
};
// rating and the points each part costs, rounded to 0.01
const GOLDEN = {
    emptyPlot: { rating: 387, lost: {tidy: 0, hungry: 0, thirsty: 0, lost: 0, toilet: 0, sick: 0, broken: 0, vandalism: 0, accidents: 0, name: 0, scenery: 70, rides: 350, mood: 132} },
    firstWeek: { rating: 572, lost: {tidy: 2.8, hungry: 0, thirsty: 0, lost: 0, toilet: 0, sick: 0, broken: 0, vandalism: 0, accidents: 0, name: 0, scenery: 64.4, rides: 214.18, mood: 92.4} },
    busySummer: { rating: 762, lost: {tidy: 16.8, hungry: 7.11, thirsty: 16.89, lost: 1.47, toilet: 4, sick: 1.6, broken: 17.86, vandalism: 5.4, accidents: 0, name: 0, scenery: 38.5, rides: 68.62, mood: 72.6} },
    neglected: { rating: 149, lost: {tidy: 77, hungry: 29.47, thirsty: 25.26, lost: 20.26, toilet: 15.79, sick: 9.47, broken: 93.75, vandalism: 54, accidents: 72, name: 23.33, scenery: 63, rides: 134.43, mood: 194.7} },
    showpiece: { rating: 980, lost: {tidy: 4.2, hungry: 1.82, thirsty: 2.91, lost: 0.2, toilet: 0.82, sick: 0.44, broken: 0, vandalism: 0, accidents: 0, name: 0, scenery: 10.5, rides: 13.57, mood: 29.7} },
    crashSite: { rating: 312, lost: {tidy: 11.2, hungry: 6.15, thirsty: 9.23, lost: 3.38, toilet: 3.69, sick: 11.54, broken: 55.56, vandalism: 0, accidents: 216, name: 0, scenery: 49, rides: 96.22, mood: 148.5} },
};

export default async function (G, t) {
  const P = G.park;
  t.deepEq(Object.keys(STATES), Object.keys(GOLDEN));
  for (const [name, inputs] of Object.entries(STATES)) {
    const want = GOLDEN[name], got = P.ratingParts(Object.assign({}, inputs));
    t.eq(got.rating, want.rating, name + ': rating');
    t.eq(P.computeRating(Object.assign({}, inputs)), want.rating, name + ': computeRating');
    for (const [part, pts] of Object.entries(want.lost)) t.near(got.lost[part], pts, 0.006, name + ': part ' + part);
    for (const part of Object.keys(got.lost)) if (!(part in want.lost)) t.eq(got.lost[part], 0, name + ': a later part (' + part + ') costs nothing here');
  }
  // the same inputs through the live game: a provider for every input gives the same rating
  G.newGame({ seed: 2, mapSize: 16, generator: G.mapgen.flat });
  const i = STATES.busySummer;
  for (const k of P.inputNames()) P.provide(k, () => (k in i ? i[k] : 0));
  t.eq(P.targetRating(), GOLDEN.busySummer.rating, 'the live target rating from the same inputs');
}
