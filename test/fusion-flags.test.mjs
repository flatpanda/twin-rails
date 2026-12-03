// The fusion flags (src/00-core.js, G.fusion): declared flags with their
// defaults, overrides in the hidden preference 'dev.fusionFlags'.
export default async function (G, t) {
  const F = G.fusion;
  t.deepEq(Object.keys(F.FLAGS).sort(), ['dupPrice', 'grass', 'physics2'], 'the flags known at the wave 2A BALANCE step');
  // (dupPrice was split from physics2 at the wave 2A BALANCE step and is off. grass is on since the
  // stage-3 wave 3A BALANCE step: see docs/fusion-ports.md bal-3a-grass; physics2 since stage 5:
  // s5-physics2)
  t.eq(F.on('physics2'), true, 'physics2 is on by default'); t.eq(F.on('dupPrice'), false); t.eq(F.on('grass'), true, 'grass is on by default');
  t.throws(() => F.on('nope'), 'an undeclared flag is an error, not a silent false');
  t.throws(() => F.set('nope', true));

  let seen = null;
  G.events.on('pref', (name, v) => { if (name === 'dev.fusionFlags') seen = v; });
  t.ok(F.set('grass', false));
  t.eq(F.on('grass'), false, 'override off'); t.eq(F.on('physics2'), true, 'the other flag is untouched');
  t.deepEq(seen, { grass: false }, 'the pref event carries the overrides');
  t.deepEq(JSON.parse(G.platform.storage.get('skyrail.prefs'))['dev.fusionFlags'], { grass: false }, 'stored with the preferences');
  F.set('grass', undefined);
  t.eq(F.on('grass'), true, 'dropping the override falls back to the default');

  // a stored value that is not { name: boolean } reads as no overrides
  G.platform.storage.set('skyrail.prefs', JSON.stringify({ 'dev.fusionFlags': { grass: 'no' } }));
  G.prefs.load();
  t.eq(F.on('grass'), true);
  t.ok(!G.prefs.set('dev.fusionFlags', [true]), 'an array is refused');
  // a default turned on later still yields to an explicit override
  F.FLAGS.dupPrice = true;
  t.eq(F.on('dupPrice'), true);
  F.set('dupPrice', false);
  t.eq(F.on('dupPrice'), false);
  F.set('dupPrice', undefined);
  F.FLAGS.dupPrice = false;
  F.set('physics2', false);
  t.eq(F.on('physics2'), false, 'physics2 can still be turned off');
  F.set('physics2', undefined);
}
