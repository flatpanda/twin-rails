// Spectrograms of the game's sound (a --pw script for tools/shot.mjs): a
// way to LOOK at what cannot be listened to in a headless run.
//   node tools/shot.mjs --url file://$PWD/.tmp/audio/index.html --size 1400x900 --pw tools/audio-spectrogram.mjs
// Writes .tmp/audio/spectrogram-music.png, -ambience.png and -effects.png:
// each panel is one voice or sound rendered offline, time left to right,
// frequency 60 Hz to 12 kHz bottom to top (logarithmic), brighter = louder
// (60 dB range). Notes show as stacks of horizontal lines, noise as bands.
const PAGE = `
window.__spec = (function () {
  function fft(re, im) {
    var n = re.length, i, j, k, m;
    for (i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (m = 2; m <= n; m <<= 1) {
      var ang = -2 * Math.PI / m, wr = Math.cos(ang), wi = Math.sin(ang);
      for (i = 0; i < n; i += m) { var cr = 1, ci = 0; for (k = 0; k < m / 2; k++) { var a = i + k, b = a + m / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
    }
  }
  var EMPTY = function () { return { zoom: 1, zoomGain: 1, close: 0.7, title: false, guests: 0, trains: 0, green: 0, crowd: 0, crowdPan: 0, rain: 0, wind: 0, water: 0, waterPan: 0, waterTone: 1, birds: 0, machine: null, rumble: [], chain: [], organ: [], shots: [] }; };
  /** Render a scene (fn fills it) and / or one-shots [{name, t, o}] for 'seconds'. */
  async function render(seconds, fn, shots) {
    var sr = 44100, oc = new OfflineAudioContext(1, Math.ceil(sr * seconds), sr), sc = EMPTY();
    if (fn) { fn(sc); var rig = new G.sound._Rig(oc, oc.destination, oc.destination, true); rig.apply(sc, 0, 0.1); rig.schedule(seconds); }
    (shots || []).forEach(function (s) { G.audio.render(s.name, oc, oc.destination, s.t, Object.assign({ gain: 1 }, s.o || {})); });
    return (await oc.startRendering()).getChannelData(0);
  }
  function panel(ctx, d, x0, y0, w, h, label) {
    var sr = 44100, N = 2048, frames = w, hop = Math.max(1, Math.floor((d.length - N) / frames)), re = new Float64Array(N), im = new Float64Array(N);
    var img = ctx.createImageData(w, h), FLO = 60, FHI = 12000, peak = 1e-9, cols = [], x, y, i;
    for (x = 0; x < w; x++) {
      var off = x * hop, col = new Float32Array(h);
      for (i = 0; i < N; i++) { re[i] = (d[off + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; }
      fft(re, im);
      for (y = 0; y < h; y++) {
        var f0 = FLO * Math.pow(FHI / FLO, y / h), f1 = FLO * Math.pow(FHI / FLO, (y + 1) / h), k0 = Math.max(1, Math.floor(f0 * N / sr)), k1 = Math.max(k0 + 1, Math.ceil(f1 * N / sr)), mx = 0;
        for (var k = k0; k < k1 && k < N / 2; k++) { var p = re[k] * re[k] + im[k] * im[k]; if (p > mx) mx = p; }
        col[y] = mx; if (mx > peak) peak = mx;
      }
      cols.push(col);
    }
    for (x = 0; x < w; x++) for (y = 0; y < h; y++) {
      var db = 10 * Math.log10(cols[x][y] / peak + 1e-12), v = Math.max(0, Math.min(1, 1 + db / 60)), q = ((h - 1 - y) * w + x) * 4;
      img.data[q] = Math.round(255 * Math.min(1, v * 1.6)); img.data[q + 1] = Math.round(255 * v * v); img.data[q + 2] = Math.round(255 * Math.max(0, 0.6 - v) * v * 2.2 + 40 * (1 - v)); img.data[q + 3] = 255;
    }
    ctx.putImageData(img, x0, y0);
    ctx.fillStyle = '#fff'; ctx.font = '12px system-ui, sans-serif'; ctx.textBaseline = 'top';
    ctx.fillText(label + '  (' + (d.length / sr).toFixed(1) + ' s)', x0 + 6, y0 + 4);
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '10px system-ui, sans-serif';
    [100, 200, 500, 1000, 2000, 5000, 10000].forEach(function (f) { var yy = y0 + h - h * Math.log(f / FLO) / Math.log(FHI / FLO); ctx.fillRect(x0 + w - 5, yy, 5, 1); ctx.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x0 + w - 30, yy - 5); });
  }
  /** Draw panels [{label, seconds, scene?, shots?}] onto a full-page canvas. */
  return async function (panels) {
    var old = document.getElementById('__speccanvas'); if (old) old.remove();
    var cv = document.createElement('canvas'), W = window.innerWidth, H = window.innerHeight, ph = Math.floor(H / panels.length);
    cv.id = '__speccanvas'; cv.width = W; cv.height = H; cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99999';
    document.body.appendChild(cv);
    var ctx = cv.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < panels.length; i++) { var p = panels[i]; panel(ctx, await render(p.seconds, p.scene, p.shots), 0, i * ph, W, ph - 2, p.label); }
    return panels.length;
  };
})();`;

export default async (page, api) => {
  await api.evalJs(PAGE);
  const organ = (tune, preset) => `function (s) { s.organ.push({ key: 1, gain: 1, pan: 0, tune: '${tune}', preset: '${preset}' }); }`;
  await api.evalJs(`__spec([
    { label: 'ponies, band organ: waltz in C', seconds: 8.5, scene: ${organ('ponies', 'band')} },
    { label: 'bigWheel, music box', seconds: 8.5, scene: ${organ('bigWheel', 'musicbox')} },
    { label: 'hornpipe, calliope', seconds: 8.5, scene: ${organ('hornpipe', 'calliope')} },
    { label: 'rag, reed organ', seconds: 8.5, scene: ${organ('rag', 'reed')} },
    { label: 'cobweb, harmonium', seconds: 8.5, scene: ${organ('cobweb', 'crypt')} },
  ])`);
  await api.shot('.tmp/audio/spectrogram-music.png');
  await api.evalJs(`var P = G.sound.PROFILES; return __spec([
    { label: 'a few guests close by (zoom 2)', seconds: 6, scene: function (s) { s.crowd = 0.3; s.close = 1; } },
    { label: 'a big crowd from further up (zoom 0.5)', seconds: 4, scene: function (s) { s.crowd = 0.6; s.close = 0.35; } },
    { label: 'steel coaster at 20 m/s', seconds: 3, scene: function (s) { s.rumble.push({ key: 1, gain: 1, pan: 0, v: 20, prof: P.steel }); } },
    { label: 'wooden coaster at 17 m/s', seconds: 3, scene: function (s) { s.rumble.push({ key: 1, gain: 1, pan: 0, v: 17, prof: P.wood }); } },
    { label: 'chain lift', seconds: 2.4, scene: function (s) { s.chain.push({ key: 1, gain: 1, pan: 0, rate: 1 }); } },
    { label: 'miniature railway chuffing', seconds: 4, scene: function (s) { s.rumble.push({ key: 1, gain: 1, pan: 0, v: 4, prof: P.loco }); } },
    { label: 'swinging ship machinery', seconds: 5, scene: function (s) { s.machine = { gain: 1, pan: 0, tone: 420, rate: 0.8 }; } },
    { label: 'rain (storm) with wind', seconds: 4, scene: function (s) { s.rain = 0.9; s.wind = 0.8; } },
    { label: 'fountain', seconds: 3, scene: function (s) { s.water = 1; } },
  ])`);
  await api.shot('.tmp/audio/spectrogram-ambience.png');
  await api.evalJs(`__spec([
    { label: 'build, remove, terrain.dig, terrain.splash, ui.click, ui.error, ui.news, cash, money.out', seconds: 4.6, shots: ['build', 'remove', 'terrain.dig', 'terrain.splash', 'ui.click', 'ui.error', 'ui.news', 'cash', 'money.out'].map(function (n, i) { return { name: n, t: 0.1 + i * 0.5 }; }) },
    { label: 'ride.start, ride.breakdown, ride.fixed, ride.brake, train.whistle, ride.splash', seconds: 7, shots: [['ride.start', 0.1], ['ride.breakdown', 1], ['ride.fixed', 2.6], ['ride.brake', 3.7], ['train.whistle', 4.6], ['ride.splash', 5.8]].map(function (q) { return { name: q[0], t: q[1] }; }) },
    { label: 'scream x3, bird 0..4, shop.sale, shop.flush, guest.sick', seconds: 11, shots: [{ name: 'scream', t: 0.1, o: { n: 3 } }, { name: 'bird', t: 1.8, o: { kind: 0 } }, { name: 'bird', t: 3, o: { kind: 1 } }, { name: 'bird', t: 4, o: { kind: 2 } }, { name: 'bird', t: 5, o: { kind: 3 } }, { name: 'bird', t: 6.6, o: { kind: 4 } }, { name: 'shop.sale', t: 8 }, { name: 'shop.flush', t: 8.6 }, { name: 'guest.sick', t: 10.2 }] },
    { label: 'research.done, award.won, award.lost', seconds: 5, shots: [['research.done', 0.1], ['award.won', 1.5], ['award.lost', 3.3]].map(function (q) { return { name: q[0], t: q[1] }; }) },
    { label: 'obj.won, obj.lost', seconds: 8, shots: [{ name: 'obj.won', t: 0.1 }, { name: 'obj.lost', t: 4.2 }] },
    { label: 'ride.crash, weather.thunder (near), weather.thunder (far)', seconds: 9, shots: [{ name: 'ride.crash', t: 0.1 }, { name: 'weather.thunder', t: 2.2 }, { name: 'weather.thunder', t: 5.6, o: { gain: 0.6 } }] },
  ])`);
  await api.shot('.tmp/audio/spectrogram-effects.png');
  await api.evalJs(`document.getElementById('__speccanvas').remove()`);
};
