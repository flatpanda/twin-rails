// Spectrograms of the fusion's sounds (track P-AUDIO; a --pw script for
// tools/shot.mjs). Runs tools/audio-spectrogram.mjs first (its three sheets
// and its page helper __spec), then adds two sheets of its own:
//   node build.mjs --quiet --out .tmp/audio/index.html
//   node tools/shot.mjs --url file://$PWD/.tmp/audio/index.html --size 1400x900 --pw tools/audio-fusion-spectrogram.mjs
// Writes .tmp/audio/spectrogram-fusion-voices.png (A's waltz, the new train
// profiles, a new flat ride's machinery) and -fusion-effects.png (the new
// one-shots). Time left to right, 60 Hz to 12 kHz bottom to top.
import base from './audio-spectrogram.mjs';

export default async (page, api) => {
  await base(page, api);
  const organ = (tune, preset) => `function (s) { s.organ.push({ key: 1, gain: 1, pan: 0, tune: '${tune}', preset: '${preset}' }); }`;
  const rumble = (prof, v, extra) => `function (s) { s.rumble.push({ key: 1, gain: 1, pan: 0, v: ${v}, prof: P.${prof} }); ${extra || ''} }`;
  await api.evalJs(`var P = G.sound.PROFILES; return __spec([
    { label: 'promenade (A\\'s waltz), band organ', seconds: 8.5, scene: ${organ('promenade', 'band')} },
    { label: 'promenade, calliope (tilting cottage, gyro hoops)', seconds: 6, scene: ${organ('promenade', 'calliope')} },
    { label: 'kart engine at 6 m/s', seconds: 3, scene: ${rumble('kart', 6)} },
    { label: 'kart race: three engines at 5, 6.2 and 7 m/s', seconds: 3, scene: function (s) { [5, 6.2, 7].forEach(function (v, i) { s.rumble.push({ key: i + 1, gain: 0.8, pan: i - 1, v: v, prof: P.kart }); }); } },
    { label: 'chairlift: rope and motor hum', seconds: 3, scene: ${rumble('cable', 2.6)} },
    { label: 'ghost train carriages at 3 m/s', seconds: 3, scene: ${rumble('ghost', 3)} },
    { label: 'inverted coaster at 20 m/s', seconds: 3, scene: ${rumble('invert', 20)} },
    { label: 'swinging coaster at 16 m/s', seconds: 3, scene: ${rumble('swing', 16)} },
    { label: 'head-over-heels arm machinery', seconds: 4, scene: function (s) { s.machine = { gain: 1, pan: 0, tone: 460, rate: 2 / 14 }; } },
  ])`);
  await api.shot('.tmp/audio/spectrogram-fusion-voices.png');
  const seq = (list) => JSON.stringify(list.map((q) => ({ name: q[0], t: q[1], o: q[2] || {} })));
  await api.evalJs(`__spec([
    { label: 'ride.boost, ride.liftFail, ride.doors, ride.doorsJam', seconds: 5, shots: ${seq([['ride.boost', 0.1], ['ride.liftFail', 1], ['ride.doors', 2.6], ['ride.doorsJam', 3.6]])} },
    { label: 'guest.coin x1, guest.coin x2, atm, shop.bell', seconds: 4, shots: ${seq([['guest.coin', 0.1, { n: 1 }], ['guest.coin', 0.8, { n: 2 }], ['atm', 1.6], ['shop.bell', 3]])} },
    { label: 'race.start, kart.rev, race.finish', seconds: 5, shots: ${seq([['race.start', 0.1], ['kart.rev', 1.8], ['race.finish', 2.8]])} },
  ])`);
  await api.shot('.tmp/audio/spectrogram-fusion-effects.png');
  await api.evalJs(`document.getElementById('__speccanvas').remove()`);
};
