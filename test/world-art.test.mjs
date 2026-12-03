// world-art: the park's name follows the language until the player renames
// it (old saves keep the name they stored).
export default async function (G, t) {
  const P = G.park, ids = G.scenarios.list ? G.scenarios.list().map((d) => d.id) : ['meadow'];
  const id = ids.indexOf('ribbon') >= 0 ? 'ribbon' : ids[0], def = G.scenarios.get(id);

  // ---- a scenario park carries the key of its name, not the text
  G.i18n.setLang('en');
  G.scenarios.start(id, { force: true, quiet: true });
  t.eq(G.state.park.name, null, 'no text is stored at the start');
  t.eq(G.state.park.nameKey, def.nameKey);
  const en = G.t(def.nameKey);
  t.eq(P.name(), en); t.eq(P.givenName(), en);
  G.i18n.setLang('zh');
  const zh = G.t(def.nameKey);
  t.ne(zh, en, 'the scenario has a Chinese name');
  t.eq(P.name(), zh, 'the name follows the language');
  // the same game in both languages is the same state
  const h1 = G.debug.hash();
  G.i18n.setLang('en');
  t.eq(G.debug.hash(), h1, 'the language is not part of the state');

  // ---- a name field that hands back what it showed does not freeze the name
  let events = 0;
  G.events.on('parkChanged', () => { events++; });
  P.setName(en);
  t.eq(G.state.park.name, null, 'setting the shown name changes nothing'); t.eq(events, 0);
  G.i18n.setLang('zh'); t.eq(P.name(), zh); G.i18n.setLang('en');

  // ---- the player's own name stands in every language, through a save
  P.setName('  Gull Rock  ');
  t.eq(P.name(), 'Gull Rock'); t.eq(events, 1);
  G.i18n.setLang('zh'); t.eq(P.name(), 'Gull Rock'); G.i18n.setLang('en');
  let text = G.save.serialize();
  t.eq(JSON.parse(text).meta.park, 'Gull Rock', 'the save is labelled with the name');
  t.ok(G.save.load(text).ok);
  t.eq(P.name(), 'Gull Rock'); t.eq(G.state.park.nameKey, def.nameKey);
  // clearing it goes back to the scenario's name
  P.setName('');
  t.eq(G.state.park.name, null); t.eq(P.name(), en);
  t.eq(JSON.parse(G.save.serialize()).meta.park, en, 'a scenario park labels its save with the name it shows');
  P.setName('x'.repeat(60)); t.eq(P.name().length, 40, 'at most 40 characters');

  // ---- a save from before the field keeps the name it stored
  G.scenarios.start(id, { force: true, quiet: true });
  const old = JSON.parse(G.save.serialize());
  old.state.park.name = 'Ribbon River (old)';
  delete old.state.park.nameKey;
  t.ok(G.save.load(JSON.stringify(old)).ok);
  t.eq(G.state.park.nameKey, null); t.eq(P.name(), 'Ribbon River (old)');
  G.i18n.setLang('zh'); t.eq(P.name(), 'Ribbon River (old)', 'and does not follow the language'); G.i18n.setLang('en');

  // ---- a sandbox park has the default name, in the current language
  G.newGame({ seed: 3, mapSize: 24, sandbox: true });
  t.eq(G.state.park.name, null); t.eq(G.state.park.nameKey, null);
  t.eq(P.name(), G.t('park.defaultName')); t.eq(P.givenName(), '');
  t.eq(JSON.parse(G.save.serialize()).meta.park, null);
  G.newGame({ seed: 3, mapSize: 24, scenario: { parkName: 'Fixed Name' } });
  t.eq(P.name(), 'Fixed Name', 'scenario.parkName still gives a fixed text');
  // a key that no longer exists falls back to the default name
  G.newGame({ seed: 3, mapSize: 24, scenario: { parkNameKey: 'no.such.key' } });
  t.eq(P.name(), G.t('park.defaultName'));

  // ---- planting matters: the same ride on bare land and in a garden; what the window says is what guests feel
  {
    const FREE = { free: true, unlocked: true }, SC = G.scenery, R = G.rides;
    const type = (G.content.get('ride', 'carousel') || G.content.list('ride')[0]).id;
    G.newGame({ seed: 41, mapSize: 40, generator: G.mapgen.flat, sandbox: true });
    G.weather.setFixed && G.weather.setFixed('fair');
    const b = R.build({ type, x: 18, y: 18, dir: 0 }, FREE);
    t.ok(b.ok, 'a ride: ' + b.err);
    const ride = R.get(b.id);
    R.computeRatings(ride);
    const bare = ride.ratings.excitement;
    t.eq(ride.mods.scenery, 0, 'bare land adds nothing'); t.eq(SC.feelAt(16, 16), 0);
    let n = 0;
    for (let x = 15; x <= 18 + ride.w + 2; x++) for (const y of [16, 17, 18 + ride.h, 18 + ride.h + 1]) {
      if (SC.place({ id: (x + y) % 3 ? 'tree.oak' : 'bed.tulip', x, y }, FREE).ok) n++;
    }
    R.computeRatings(ride);
    t.ok(n >= 20, 'two rows of trees and beds on either side: ' + n);
    t.ok(ride.mods.scenery > 0.3 && ride.ratings.excitement >= bare + 0.2, 'the ride rates higher in a garden: ' + bare + ' -> ' + ride.ratings.excitement + ' (scenery ' + ride.mods.scenery + ')');
    t.eq(SC.feelAt(17, 17), 2, 'a guest between the rows finds it lovely: ' + SC.scoreAt(17, 17, 2));
    t.eq(SC.feelAt(17.9, 17.2), 2, 'wherever on the tile he stands');
    t.ok(SC.scoreAt(17, 17, SC.FEEL.radius) >= SC.FEEL.lovely && SC.FEEL.pleasant < SC.FEEL.lovely);
    t.eq(SC.feelAt(2, 2), 0, 'and nothing far from it');
    // wild growth counts for the eye but not for the books
    const v0 = SC.parkValue();
    SC.scatter({ ids: ['tree.oak'], density: 1, rect: { x0: 2, y0: 2, x1: 4, y1: 4 }, seed: 3 });
    t.ok(SC.feelAt(3, 3) >= 1, 'wild trees please as well'); t.eq(SC.parkValue(), v0, 'but add nothing to the park value');
  }
}
