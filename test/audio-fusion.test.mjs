// Sound for the fusion's content (track P-AUDIO, docs/fusion/PLAN.md 3.8):
// no ride type is silent, A's waltz as a tune of its own, the train profiles
// of the new tracked types (a kart's engine and a chairlift's hum on the
// rumble voice's own oscillator), kart races (the starter's horn, a kart
// pulling out to overtake, the bell for the winner), booster whoosh, the
// lift-failure clank and jammed doors, flat-ride doors, the per-guest coin.
// Runs on the fake WebAudio of audio.test.mjs.
import { loadAudio } from './audio.test.mjs';

export default async function (G0, t) {
  const env = loadAudio(), G = env.G, A = G.audio, S = G.sound;
  t.eq(env.errors.length, 0, 'sim loads');

  // ------------------------------------------------ no ride type is silent
  const types = G.rides.types();
  const silent = types.filter((ty) => S.silent(ty.id)).map((ty) => ty.id);
  t.deepEq(silent, [], 'ride and stall types without a sound');
  t.deepEq(types.filter((ty) => S.soundOf(ty.id).quiet).map((ty) => ty.id), ['maze'], 'only the hedge maze is quiet on purpose');
  for (const ty of types) {
    const s = S.soundOf(ty.id);
    if (ty.kind === 'tracked') t.ok(S.PROFILES[s.profile], ty.id + ': a train profile of its own (' + s.profile + ')');
    if (ty.kind === 'flat' && !s.quiet) t.ok(s.motion || s.music || s.thrill, ty.id + ': heard working, playing or screaming');
    if (s.music) s.music.forEach((id) => t.ok(S.TUNES[id], ty.id + ': tune ' + id));
  }
  // every flat ride and tracked type the fusion added has sound beyond the generic
  for (const id of ['crookedHouse', 'spaceRings', 'circus', 'twist', 'scrambler', 'inverterShip', 'cinema3d', 'enterprise', 'topSpin', 'launchTower']) {
    const s = S.soundOf(id);
    t.ok(s && (s.motion || s.music), id + ': motion or music');
  }
  t.eq(S.soundOf('ghostTrain').profile, 'ghost', 'the ghost train creaks (and does not chuff like the railway)');
  t.eq(S.soundOf('chairlift').profile, 'cable'); t.eq(S.soundOf('goKarts').profile, 'kart');
  t.eq(S.soundOf('invertedCoaster').profile, 'invert'); t.eq(S.soundOf('swingCoaster').profile, 'swing');
  t.eq(S.soundOf('nope'), null);

  // ------------------------------------------------ A's waltz: the tenth tune
  const tunes = S.tunes();
  t.eq(tunes.length, 10, 'ten tunes');
  const pr = S.TUNES.promenade;
  t.ok(pr && pr.meter === 3 && pr.bpm === 144 && pr.bars === 32, 'promenade: 32 bars of 3/4 at 144');
  const mel = pr.ev.filter((e) => e.v === 0);
  t.deepEq(mel.slice(0, 4).map((e) => e.m), [76, 76, 76, 76], 'opens on E5 as A\'s composer does');
  t.eq(mel[mel.length - 1].m, 84, 'and ends on C6');
  t.ok(Object.values(S.rideMusic).some((m) => m.tunes.includes('promenade')), 'a ride plays it');

  // ------------------------------------------------ the new one-shots
  for (const name of ['ride.boost', 'ride.liftFail', 'ride.doors', 'ride.doorsJam', 'guest.coin', 'atm', 'shop.bell', 'race.start', 'kart.rev', 'race.finish']) {
    t.ok(A.has(name), name + ' registered');
  }
  for (const name of ['ride.boost', 'ride.doors', 'guest.coin', 'atm', 'shop.bell', 'race.start', 'kart.rev']) t.eq(A.info(name).bus, 'amb', name + ' is ambience');

  // ------------------------------------------------ the rumble voice: tone profiles, same cap
  G.newGame({ seed: 5, mapSize: 64, generator: G.mapgen.flat, noMoney: true });
  G.rides.autoService = true;
  const ctx = env.gesture();
  t.eq(S.CAP, 30, 'the persistent voice cap is unchanged');
  const rig = new S._Rig(ctx, A.bus('amb'), A.bus('music'), false), P = S.PROFILES;
  const scene = (prof, v) => ({ zoom: 1, zoomGain: 1, close: 0.7, crowd: 0, crowdPan: 0, rain: 0, wind: 0, water: 0, waterPan: 0, waterTone: 1, machine: null,
    rumble: [{ key: 1, gain: 1, pan: 0, v, prof }], chain: [], organ: [], shots: [] });
  ctx.currentTime += 0.1; rig.apply(scene(P.kart, 6), ctx.currentTime, 0.1);
  let n = rig.rumble.find((r) => r.n).n;
  t.eq(n.lfo.type, 'sawtooth', 'a kart engine: the oscillator sounds as a sawtooth');
  t.near(n.lfo.frequency.value, 36 + 12 * 6, 1e-9, 'at the firing rate of its speed');
  t.ok(n.tg.gain.value > 0.5, 'and is heard');
  ctx.currentTime += 0.1; rig.apply(scene(P.steel, 20), ctx.currentTime, 0.1);
  n = rig.rumble.find((r) => r.n).n;
  t.eq(n.lfo.type, 'triangle', 'a steel coaster: the wheel clack again');
  t.eq(n.tg.gain.value, 0, 'its oscillator only modulates');
  t.ok(rig.live <= S.CAP);
  rig.dispose();

  // ------------------------------------------------ scenes of the new types
  const M = G.map, R = G.rides, T = G.track, U = { free: true, unlocked: true }, view = env.view;
  const heard = [];
  G.events.on('sfx', (name) => heard.push(name));
  const at = (x, y, z) => { view.zoom = 1; view.cam = { x, y, z: z === undefined ? M.surfaceZ(x, y) : z }; };
  const follow = (ride, j) => { const tr = ride.tk.trains[j || 0], ps = G.trains.pose(T.rt(ride), tr.s, {}); at(ps.x, ps.y, ps.z); };
  const shots = (sc, name) => sc.shots.filter((s) => s.name === name);

  // a chairlift: one hum for the rope, however many chairs
  const chair = R.get(T.placeDesign({ design: 'treetopLoop', x: 6, y: 6, dir: 1 }, U).id);
  t.ok(R.setStatus({ id: chair.id, status: 'testing' }).ok, 'chairlift testing');
  let sc = null;
  for (let i = 0; i < 300; i++) G.sim.step(1);
  t.ok(chair.tk.trains.length > 3, 'many chairs: ' + chair.tk.trains.length);
  follow(chair);
  sc = S.analyse(view, 0.1);
  const hums = sc.rumble.filter((c) => c.prof === P.cable);
  t.eq(hums.length, 1, 'one cable hum');
  t.ok(hums[0].gain > 0.1 && hums[0].key === chair.id * 16, 'heard near the chairs: ' + hums[0].gain.toFixed(2));
  R.setStatus({ id: chair.id, status: 'closed' });

  // a ghost train creaks along and its riders shriek now and then; no whistle
  const ghost = R.get(T.placeDesign({ design: 'cobwebLane', x: 40, y: 6, dir: 1 }, U).id);
  t.ok(R.setStatus({ id: ghost.id, status: 'testing' }).ok);
  let creak = 0, whistle = 0, shriek = 0;
  for (let i = 0; i < 1500; i++) {
    G.sim.step(1);
    env.now += 33;
    const tr = ghost.tk.trains[0];
    if (tr.st !== 'run') continue;
    const saved = tr.n; tr.n = [1, 2];
    follow(ghost);
    sc = S.analyse(view, 0.5);
    tr.n = saved;
    if (sc.rumble.some((c) => c.prof === P.ghost)) creak++;
    whistle += shots(sc, 'train.whistle').length; shriek += shots(sc, 'scream').length;
  }
  t.ok(creak > 20, 'the carriages creak: ' + creak);
  t.eq(whistle, 0, 'no engine whistle on a ghost train');
  t.ok(shriek >= 1, 'riders shriek in the dark: ' + shriek);
  R.setStatus({ id: ghost.id, status: 'closed' });

  // boosters: a whoosh each time a train runs onto them
  const st = T.start({ type: 'steelCoaster', x: 14, y: 40, dir: 1, z: M.surfaceZ(14, 40) }, U);
  t.ok(st.ok, 'start a booster circuit');
  const boo = R.get(st.id);
  for (const p of T.parse('stn*2 bst tr3 tr3 s00*4 tr3 tr3')) t.ok(T.add({ id: boo.id, piece: p.p }, U).ok, 'add ' + p.p);
  t.ok(boo.tk.closed, 'closed circuit');
  t.ok(R.setStatus({ id: boo.id, status: 'testing' }).ok);
  let whoosh = 0;
  for (let i = 0; i < 2000; i++) {
    G.sim.step(1);
    if (boo.tk.trains[0].st !== 'run') continue;
    follow(boo);
    whoosh += shots(S.analyse(view, 0.033), 'ride.boost').length;
  }
  t.ok(whoosh >= 2, 'a whoosh on every lap over the booster: ' + whoosh);

  // breakdowns: a failing lift clanks, jammed doors bang; others only grind
  heard.length = 0;
  env.now += 5000;
  R.breakDown(boo, 'lift');
  t.deepEq(heard.filter((h) => h !== 'ride.breakdown'), ['ride.liftFail'], 'the lift motor fails with a clank');
  t.ok(heard.includes('ride.breakdown'), 'over the grinding motor');
  boo.broken = null;
  heard.length = 0;
  R.breakDown(boo, 'doorsShut');
  t.ok(heard.includes('ride.doorsJam'), 'doors jammed shut: banging');
  boo.broken = null; heard.length = 0;
  R.breakDown(boo, 'safety');
  t.deepEq(heard, ['ride.breakdown'], 'a safety cut-out has only the generic sound');
  boo.broken = null;
  R.setStatus({ id: boo.id, status: 'closed' });

  // ------------------------------------------------ a kart race
  const kart = R.get(T.placeDesign({ design: 'hairpinCircuit', x: 20, y: 22, dir: 1 }, U).id);
  t.ok(R.setOption({ id: kart.id, key: 'mode', value: 'race' }).ok, 'kart track set to race');
  t.ok(R.setStatus({ id: kart.id, status: 'open' }).ok);
  let next = 5000;
  R.setGuestHandler({ onBoard: () => true, onExit: () => {} });
  const cx = kart.x + 0.5, cy = kart.y + 0.5;
  let starts = 0, revs = 0, engines = 0, finishes = 0, twoEngines = 0;
  heard.length = 0;
  for (let i = 0; i < 30 * 60 * 4 && !(finishes && revs); i++) {
    while (kart.queue.length < 12) { kart.queue.push(next++); kart.queueT.push(G.state.clock.tick); }
    G.sim.step(1);
    env.now += 33;
    if (i % 2) continue;
    // the camera sits over the track's middle: every kart is in earshot
    at(cx + 2, cy + 4);
    sc = S.analyse(view, 0.066);
    starts += shots(sc, 'race.start').length;
    revs += shots(sc, 'kart.rev').length;
    const eng = sc.rumble.filter((c) => c.prof === P.kart);
    if (eng.length) engines++;
    if (eng.length >= 2) twoEngines++;
    finishes = heard.filter((h) => h === 'race.finish').length;
  }
  console.log('      kart race: ' + starts + ' starts, ' + revs + ' revs, engines heard in ' + engines + ' passes (' + twoEngines + ' with two or more), ' + finishes + ' finishes; ghost: ' + creak + ' creaks, ' + shriek + ' shrieks; booster: ' + whoosh + ' whooshes');
  t.ok(starts >= 1, 'the starter\'s horn: ' + starts);
  t.ok(engines > 100 && twoEngines > 50, 'karts are heard as engines, several at once: ' + engines + ' / ' + twoEngines);
  t.ok(revs >= 1, 'a kart opens its throttle to overtake: ' + revs + ' (overtakes ' + G.trains.raceInfo(kart).overtakes + ')');
  t.ok(finishes >= 1, 'the bell for the winner');
  R.setGuestHandler(null);
  R.setStatus({ id: kart.id, status: 'closed' });

  // ------------------------------------------------ flat rides: music, doors
  const circus = R.get(R.build({ type: 'circus', x: 30, y: 50, dir: 0 }, U).id);
  R.placeHut({ id: circus.id, role: 'entrance', x: 29, y: 51 }); R.placeHut({ id: circus.id, role: 'exit', x: 33, y: 51 });
  t.ok(R.setStatus({ id: circus.id, status: 'open' }).ok, 'circus open');
  at(31.5, 51.5);
  sc = S.analyse(view, 0.1);
  t.ok(sc.organ.some((o) => o.key === circus.id && /promenade|ponies/.test(o.tune)), 'the big top plays its band: ' + JSON.stringify(sc.organ.map((o) => o.tune)));
  R.setStatus({ id: circus.id, status: 'closed' });

  const cin = R.get(R.build({ type: 'cinema3d', x: 50, y: 50, dir: 0 }, U).id);
  R.placeHut({ id: cin.id, role: 'entrance', x: 49, y: 51 }); R.placeHut({ id: cin.id, role: 'exit', x: 53, y: 51 });
  t.ok(R.setStatus({ id: cin.id, status: 'testing' }).ok, 'cinema testing');
  at(51.5, 51.5);
  let doors = 0, runs = 0, was = cin.ph;
  for (let i = 0; i < 3000 && runs < 2; i++) {
    G.sim.step(1);
    if (cin.ph !== was && cin.ph === 'run') runs++;
    was = cin.ph;
    doors += shots(S.analyse(view, 0.033), 'ride.doors').length;
  }
  t.ok(runs >= 1 && doors >= 2 * runs - 1, 'the doors roll shut and open again: ' + doors + ' for ' + runs + ' runs');
  R.setStatus({ id: cin.id, status: 'closed' });

  // ------------------------------------------------ the per-guest coin
  const top = R.get(R.build({ type: 'topSpin', x: 10, y: 54, dir: 0 }, U).id);
  R.placeHut({ id: top.id, role: 'entrance', x: 9, y: 55 }); R.placeHut({ id: top.id, role: 'exit', x: 13, y: 55 });
  t.ok(R.setStatus({ id: top.id, status: 'open' }).ok);
  const stall = R.get(R.build({ type: 'pizzaOven', x: 12, y: 58, dir: 0 }, U).id), atm = R.get(R.build({ type: 'cashMachine', x: 14, y: 58, dir: 0 }, U).id);
  at(11.5, 56.5);
  S.analyse(view, 0.1);
  const price = R.priceOf(top);
  R.bookSale(top, price, 1);
  sc = S.analyse(view, 0.1);
  t.eq(shots(sc, 'guest.coin').length, price > 0 ? 1 : 0, 'a guest pays the ticket of a ride: a coin (price ' + price + ')');
  R.bookSale(stall, 300, 3); R.bookSale(atm, 0, 1);
  sc = S.analyse(view, 0.1);
  t.deepEq(sc.shots.map((s) => s.name + (s.n ? 'x' + s.n : '')).sort(), ['atm', 'guest.coinx2', 'shop.sale'], 'three customers at a stall: the till and two coins; the cash machine');
  t.eq(S.analyse(view, 0.1).shots.length, 0, 'once');
  t.eq(env.errors.length, 0);
}
