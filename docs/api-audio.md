# Audio: API for downstream modules

Files: `src/84-audio.ui.js` (the core, `G.audio`: mixer graph, registry of
one-shot sounds, voice limits, start and pause policy, mixer rows of the
menu tab "Sound and effects") and `src/92-sound.ui.js` (`G.sound`: the effects set,
positional ambience, ride music). Tests: `test/audio.test.mjs` (both files
on a fake WebAudio, headless). Browser checks: `tools/audio-check.mjs`,
`tools/audio-perf.mjs`.

Everything is synthesised with WebAudio at run time. There are no samples
and no assets; the nine tunes were written for this game.

## 1. What a feature module does

Nothing new. Sim code asks for a sound with `G.sfx(name, where)` as before
(`where = {x, y, z?}` in tiles makes it positional: gain and pan follow
where the point is on the screen and how far the view is zoomed out; a
sound a screen away from the centre is not played at all). A name nobody
registered is ignored.

Registered names (`G.audio.names()`):

| Name | Bus | Heard when | Asked for by |
| --- | --- | --- | --- |
| `ui.click` `ui.error` `ui.news` | effects | button, refusal toast, news ticker | widgets, HUD, toasts |
| `build` `remove` | effects | anything placed / taken away | paths, rides, track, scenery |
| `terrain.dig` `terrain.splash` | effects | land tools, water tool | terrain |
| `cash` | effects | a till: land bought, loan taken | terrain; this module (`loanChanged`) |
| `money.out` | effects | coins counted out | this module, from the `money` event (below) |
| `cash.in` | effects | turnstile and coin at the gate | this module, from the `money` event |
| `ride.start` `ride.breakdown` `ride.fixed` `ride.crash` | effects | dispatch bell, failure, repair, collision | flat rides, trains, ride framework |
| `research.done` `award.won` `award.lost` `obj.won` `obj.lost` | effects | discoveries, awards, end of a scenario | research, awards, objectives |
| `weather.thunder` | effects | lightning | weather UI (`G.audio.play` with a gain) |
| `guest.vandal` | effects | something is smashed | this module (`guestVandal` event) |
| `ride.photo` | effects | the shutter of an on-ride camera | this module (`ridePhoto` event, trains with riders only) |
| `scream` `ride.splash` `ride.brake` `train.whistle` `bird` | ambience | drops, splash-downs, brake runs, the little engine, green corners | this module's scene pass |
| `shop.sale` `shop.flush` | ambience | a stall in earshot sells something, a restroom is used | this module's scene pass (`R.stats(ride).customers` went up) |
| `guest.sick` | ambience | a guest is sick on the path | guests (`vomit`) |

Sounds on the ambience bus are silent while the game is paused; effects
are not.

`money.out` is decided here, so no module has to call it: a negative
`money` event followed by the `action` event of the same cost plays it,
unless that action already asked for `build`, `remove`, `cash` or a terrain
sound; the monthly interest plays it too; the daily bills (wages, running
costs, stock, research) are silent. `cash.in` plays for `admission` income
that carries a position.

While a game is being created or loaded (between `gameUnload` and
`gameLoaded`) every `G.sfx` is dropped: parks are built through the normal
actions and must not be heard.

## 2. The graph (`G.audio`)

```
sfx bus ------------------+
amb bus ---+              +--> master --> limiter --> guard --> speakers
music bus -+--> world ----+
```

`master` is the master volume (0 while muted). `world` is 0 while the game
is paused: it falls to exactly zero in 0.3 s, the context is suspended
0.45 s after the pause, and wakes for as long as an interface sound rings.
The title screen is not a paused game (section 4, the title tune).
`limiter` is a compressor (threshold -9 dB, ratio 12); `guard` is a soft
clipper that is a straight wire below 0.7 and never passes 0.98, so the
output cannot clip even with every fader fully open. The AudioContext does
not exist before the first pointer or key event. A hidden tab suspends it.

```js
A = G.audio
A.context() -> AudioContext | null      A.bus('sfx' | 'amb' | 'music' | 'world' | 'master' | 'limiter' | 'guard') -> node | null
A.onStart(fn(ctx))                      // now if the graph exists, else at the first gesture
A.mix() -> {master, sfx, amb, music, muted}      A.set(name, 0..1)      A.setMuted(bool)   A.muted()
A.setVolume(0..1)   A.volume            // master, as before; raising it un-mutes
A.level(bus) -> 0..1                    // what reaches the speakers from a bus now (0 muted / hidden / paused world)
A.worldActive() -> bool                 // ambience and music are being produced
A.locate(x, y, z?) -> {gain, pan} | null     A.zoomGain(zoom)     A.NEAR  A.FAR   // earshot in half screens
```

The mixer is saved in `localStorage` under `skyrail.audio` (the older
`skyrail.volume` is still read: 0 meant "off"). Events: `audioStarted`,
`audioMix (mix)`, and `volume (master or 0)` as before. The tab "Sound and effects" of the game menu
shows four rows registered with `G.ui.addOption` (ids `audio.sfx`,
`audio.amb`, `audio.music`, `audio.mute`, order 41 to 44) under the
engine's own master slider; the toolbar loudspeaker toggles the mute flag.

### Registering a sound

```js
A.register('ride.horn', function (ac, dest, t, o) {      // o.gain 0..1 (distance, zoom) plus what the caller passed
  A.tone(ac, dest, t, { freq: 440, dur: 0.3, hold: 0.1, type: 'triangle', gain: 0.2 * o.gain });
  A.noise(ac, dest, t, { dur: 0.2, gain: 0.1 * o.gain, filter: 'bandpass', freq: 2000, q: 1 });
}, { bus: 'sfx', weight: 2, dur: 0.35, minGap: 200, priority: false });
A.play(name, {gain, pan, ...}) -> bool      A.has(name)   A.names()   A.info(name) -> {bus, weight, dur, minGap, priority}
A.tone(ac, dest, t, {freq, freqEnd, dur, hold, type, gain, attack, wave, detune})
A.noise(ac, dest, t, {dur, hold, gain, kind: 'white' | 'pink' | 'brown', attack, filter, freq, freqEnd, q, rate})
A.noiseBuffer(kind) -> AudioBuffer (2 s, loops without a click, no DC)
```

* `fn` must work on ANY context (`ac`), because sounds are also rendered
  offline: build nodes with `ac`, connect them to `dest`, schedule from
  `t`, and stop every source you start.
* `weight` is the number of source nodes one play starts and `dur` how
  long they live. The test renders every sound on a fake context and fails
  when a sound starts more sources or rings longer than it declares, so
  the voice limit cannot be fooled.
* `tone` and `noise` fall exponentially: most of a sound is in its first
  quarter. Give `hold` (seconds at full level) for anything with a body.
* A loaded UI file registering a name again replaces the earlier sound.
  `92-sound.ui.js` loads after every feature UI half and wins.

### Voice limits (hard, by construction)

| Pool | Limit | What happens at the limit |
| --- | --- | --- |
| everyday one-shots | 28 source nodes (`A.MAX_SHOT_WEIGHT`) | the new sound is dropped (`stats().dropped`) |
| priority one-shots (`ride.crash`, `obj.won`, `obj.lost`) | 32 (`A.MAX_PRIORITY_WEIGHT`) | dropped; the pool holds a crash and a fanfare together |
| persistent voices of `G.sound` | 30 (`G.sound.CAP`) | fixed slots: cannot be exceeded |

Each name also has a minimum gap between two plays (`minGap`, 30 ms to 4 s).

### Measuring

```js
A.stats() -> { state, hidden, paused, muted, gains, goals, shots, shotWeight, priorityWeight, peakShotWeight, plays, dropped, gapped, ... }
A.measure(name, opts?, seconds?) -> Promise {peak, rms, dc, clipped, seconds}     // one sound, rendered offline
A.graph(ac, mix?, to?) -> the bus graph on another context     A.render(name, ac, dest, t, opts)     A.analyse([Float32Array, ...])
```

## 3. Ambience and music (`G.sound`)

Ten times a second (`setInterval`, 100 ms; not while paused or hidden, and
without looking at the game while ambience and music are both inaudible) a
scene pass reads the game and the main view and returns a scene: plain
numbers that say what should be heard. The rig then glides its
persistent voices there. Nothing is written to the game state and the sim
RNG is never touched (variation comes from `Math.random`).

| Scene field | Read from | Voice (sources) |
| --- | --- | --- |
| `crowd`, `crowdPan`, `guests` | `G.state.guests.list` (at most 800 looked at per pass, in turns), each weighted by its place on the screen; `crowd = zoomGain * (1 - exp(-guests / 40))` | two computed loops of voiced syllables (phrases of a few people for close views, a murmur of many for big crowds and far views) plus a wash for big crowds (3) |
| `rumble[]` (3 slots) | every running train: `G.trains.pose`, speed, track family | band noise with wheel clack per family: steel, wood, mine train, engine, monorail, karts, boats (2 each) |
| `chain[]` (2 slots) | trains with their front or middle on a chain piece | clatter loop, rate follows the lift speed (1 each) |
| `machine` | the loudest flat ride in its `run` phase | hum and a whoosh in time with its swing (2) |
| `organ[]` (2 slots) | open, working flat rides with music; the title screen | organ (at most 7 each), section 4 |
| `water`, `waterTone`, `waterPan` | fountains (`fountain.*` scenery), open water per 8 x 8 cell, flumes in view | splashing band noise, brighter for fountains (1) |
| `rain`, `wind` | `G.state.weather` (`rain`, `kind`); more wind the further the view is zoomed out | rain hiss and patter (1), gusting wind (1) |
| `shots[]` | riders on a drop (`rt.TZ < -0.3`, faster than 5.5 m/s, at most every 2.8 s per train), thrill rides in motion, boats on a splash piece, trains entering brakes, the engine pulling out, sales at stalls in earshot, bird calls | one-shots `scream`, `ride.splash`, `ride.brake`, `train.whistle`, `shop.sale`, `shop.flush`, `bird` |

Birds: `birds` is calls per second, up to 0.8 where trees fill the view,
less with a crowd, none in rain, a quarter in winter. Trees, fountains and
water are scanned from the map at most every 1.5 s after a `mapChanged`.

A voice with nothing to play fades and gives its nodes back after 4 s, so
a muted game or an empty corner runs no sources at all.

```js
S = G.sound
S.scene() -> the last scene       S.analyse(view?, dt?) -> a scene now (plays nothing)
S.stats() -> { started, persistent, peakPersistent, cap, notes, passes, passMs, passMaxMs, guests, trains, crowd, organs, ... }
S.renderMix(seconds, { scene: 'full' | 'typical' | 'live' | sceneObject, shots?, mix? })
      -> Promise { sfx, amb, music, out: {peak, rms, dc, clipped}, persistent, shots, renderMs, load }
S.rideMusic   S.PRESETS   S.PROFILES   S.TUNES   S.tunes()   S.musicOf(ride)   S.compileTune(def)   S.CAP   S.LEVELS
G.debug.sound() -> { audio: A.stats(), sound: S.stats() }
```

Tables to extend when a new ride type arrives (all in `92-sound.ui.js`):
`RIDE_MUSIC` (also reachable as `G.sound.rideMusic[typeId] = {preset,
tunes, gain}`), `THRILL` (screams per second of a run), `MOTION`
(machinery: level, sweeps per cycle, pitch), `PROFILES` (how a track
family rolls).

## 4. Ride music

A flat ride that is open and not broken plays `tunes[ride.id %
tunes.length]` of its type on the instrument of its type:

| Ride type | Instrument | Tunes |
| --- | --- | --- |
| `carousel` | `band` (fairground band organ) | `ponies`, `brassRing` (waltzes) |
| `cups` | `band` | `teacup` (polka), `brassRing` |
| `ferris` | `musicbox` | `bigWheel` (6/8) |
| `swing` | `calliope` | `galop`, `teacup` |
| `ship` | `calliope` | `hornpipe` |
| `bumper` | `reed` | `rag`, `galop` |
| `spinner` | `reed` | `galop`, `rag` |
| `haunted` | `crypt` | `cobweb` (minor waltz) |
| title screen | `band` | `march` |

Two organ slots. Music carries less far than noise (the square of the
distance weight, and less again when zoomed out), and the nearest organ
leads: the closer it is, the further the second one steps back, so two
tunes never fight at equal strength. The place in a tune is a function of
the audio clock and the ride id, so a ride scrolled out of earshot and back
has played on. Notes are scheduled 0.6 s ahead on persistent oscillators
(melody, a second rank on every other pass, bass, two chord pipes, a
tremulant, a snare tick).

A tune is text:

```js
{ id: 'ponies', meter: 3, bpm: 172, pat: 'waltz', tr: 0,
  chords: 'C C G7 G7 ...',                 // one symbol per bar: C, Am, G7, Dm7, Bdim, 'Dm/G7' = two in the bar
  mel: 'e4:2 g4 | c5:2 g4 | b4 a4 b4 | d5:3 | ...' }   // note[:beats], r = rest, c4 = middle C
```

`pat` is the accompaniment: `waltz`, `polka`, `march` (four in a bar) or
`arp` (music box); `tr` transposes melody and chords. The test checks that
every bar adds up, that melody and chords are equally long, that notes are
in the organ's range and that at least 70 % of the melody sits on chord
tones (a typo shows up there).

The title tune plays whenever the title screen is up. A title screen is
not a paused game: the pause rule of the core (`paused()` in
`84-audio.ui.js`) is "the game stands still and no title screen is up", so
the world bus stays open and the context keeps running there. Over the
live demo park of the first title screen the tune plays above a quieter
park; over a game left through "back to title", which stands still, it
plays alone (a frozen crowd makes no noise: the scene pass zeroes
ambience, rumble and chain). When the title leaves, the tune is no longer
in the scene and its organ is hushed within two passes (about 0.2 s); a
game that was paused by hand before the title came up is silent at once
(`titleShown` / `titleHidden` re-apply the gains and the suspend policy).

## 5. Measured

Chromium 159 (headless, `tools/shot.mjs`), Apple M4 Max, 1280 x 720, mixer
at its defaults (master 0.5, effects 0.9, ambience 0.7, music 0.6).
Reproduce with `AUDIO_PERF=1 node tools/shot.mjs --url <private build>
--strict --pw tools/audio-check.mjs`.

Load: flat 96 x 96 map, ten coasters with 25 trains running, six flat
rides with music, 3000 guests on a plaza.

| View | Persistent sources (cap 30) | Scene pass, average / worst | Main thread | Audio thread (offline render of the same scene) |
| --- | --- | --- | --- | --- |
| whole park, zoom 0.25 | 25 (most 27) | 0.11 / 0.3 ms | 0.11 % | 1.45 % of one core |
| plaza and rides, zoom 0.5 | 25 | 0.14 / 0.3 ms | 0.14 % | 1.45 % |
| plaza, zoom 1 | 21 (most 25) | 0.12 / 0.3 ms | 0.12 % | 1.52 % |
| a coaster, zoom 1 | 18 (most 21) | 0.14 / 0.3 ms | 0.14 % | 1.43 % |
| music row, zoom 2 | 25 (most 26) | 0.10 / 0.2 ms | 0.10 % | 1.61 % |

(Three runs of the script gave scene passes of 0.09 to 0.14 ms on average,
0.5 ms at worst, and 1.1 to 1.6 % for the audio thread.)

* One-shots under pressure (15 s at 8x speed, every coaster dispatching):
  39 played, 0 dropped, 42 skipped as too-soon repeats; at most 23 of 28
  source nodes at once (25 in another run).
* Worst case for the audio thread, every slot at full strength plus a
  stream of 65 one-shots in 10 s (30 persistent and 257 one-shot source
  nodes): 370 to 440 ms to render 10 s, about 4 % of one core.
* Frame rate with sound on and with sound muted (voices released) is the
  same (60 fps, vsync) in the same view.
* The three computed loops and the noise buffers (about 30 ms of sums)
  are made in slices half a second after boot, not in the first click.
  That click costs 9 ms of the game's own work (graph, rig) on top of the
  80 ms this Chromium takes to create the first AudioContext of a page.
* The audio thread's load could not be read directly:
  `AudioContext.renderCapacity` does not exist in this Chromium build. The
  figure is the time an `OfflineAudioContext` needs for the same graph.

Levels of 8 s of the mix rendered offline (buses before their faders,
output after master, limiter and guard):

| Scene | Effects peak / RMS | Ambience peak / RMS | Music peak / RMS | Output peak / RMS | DC |
| --- | --- | --- | --- | --- | --- |
| typical (half a crowd, one train, one organ, a one-shot a second) | 0.42 / 0.019 | 0.58 / 0.104 | 0.41 / 0.091 | 0.31 / 0.068 | below 0.0001 |
| live (carousel of the `rustgate` park at zoom 2, steady stream of effects) | 0.90 / 0.087 | 0.54 / 0.094 | 0.59 / 0.149 | 0.72 / 0.099 | below 0.0002 |
| full (every voice at full strength, storm, crash, thunder, fanfare) | 0.93 / 0.087 | 2.20 / 0.400 | 0.95 / 0.193 | 0.88 / 0.207 | below 0.0002 |
| full, every fader at 100 % | | | | 0.96 / 0.288, no sample at full scale | |
| full, muted | | | | 0 | |

Noise is random, so peaks move by a tenth from run to run; the RMS values
hold to two digits.

## 6. Checks

* `node test/run.mjs audio`: both files on a fake WebAudio that validates
  arguments like a browser. Covers: nothing before a gesture; the effect
  names; every sound builds a valid graph, stops its sources and stays
  within its declared weight and length; the voice pools; the tunes; the
  scene of a real park (crowd, music by ride id, fountain, birds, storm,
  chain, rumble, screams, whistle, brakes, machinery); slots never above
  the cap and released when silent; mute, single bus off, pause, hidden
  tab; the money-out rule; silence while a game is built; settings saved,
  clamped, old key read; the sim RNG untouched.
* `tools/audio-check.mjs` in a real Chromium: analysers on the live buses
  prove that muted and paused are silent in the signal and not only in the
  gain values; the title tune plays over a game left for the title screen
  (music heard, ambience silent), is gone when the game goes on, and a
  game paused by hand is silent again when the title leaves; the mixer
  rows (game menu, tab "Sound and effects") at 1280 x 720 and 1400 x 900
  in both languages; offline renders (table above); a Goertzel filter proves that
  the organ plays every long melody note at its pitch at its time, and the
  live scheduler's event count is compared with the score.

* `tools/audio-title.mjs` measures the title tune alone, with real mouse
  and key events and an analyser on the music bus, and is the one script
  of the three that is run in every engine (`--browser firefox`,
  `--browser webkit`): no context before a gesture on a fresh page; the
  tune is heard after the first click (music rms 0.057); it stops when a
  game starts; it is heard again after "Quit to title" through the menu
  and its confirm dialog, over a frozen, silent park; it stops when the
  game goes on; and on a page opened again whose first gesture is a key
  press it is heard without a click. All three Playwright engines pass.
  Not checked: installed Safari, Chrome and Firefox, whose autoplay
  settings can differ, and a phone.

* `tools/audio-spectrogram.mjs` writes three pictures to `.tmp/audio/`:
  the tunes, the persistent voices and every one-shot as spectrograms
  (time against frequency). It is the nearest thing to listening that a
  headless run offers: notes are stacks of lines, noise is bands, a click
  is a vertical stroke. Look at them after changing a sound.

## 7. Limits

* Nobody has listened to any of it. Levels, spectra, pitches and timing
  are measured; whether the crowd sounds like a crowd and the tunes are
  pleasant is not.
* One listener: the main view. Viewports in ride and guest windows are
  silent.
* Positional means screen position: a tall ride in front of a low one is
  not treated differently, and rotation changes the pan as it changes the
  picture.
* A scene pass every 100 ms: a train at 8x speed can cross a short brake
  run or splash piece between two passes and stay unheard.
* No reverb. Two organ slots: a third ride with music in view is silent.

## 8. Fusion wave 3A additions (P-AUDIO)

```js
G.sound.soundOf(typeId)  // -> {music, thrill, motion, doors, profile, stall, quiet} or null
G.sound.silent(typeId)   // true when a ride or stall type has no sound at all (the test expects none)
G.sound.trackSound       // tracked type id -> machine profile id (kart, cable, ghost, invert, swing, ...)
```

* A machine profile may carry `tone: [level, Hz at rest, Hz per m/s, wave,
  low-pass Hz]`, which makes the rumble voice's clack oscillator audible
  through its own gain and low-pass (the kart engine, the chairlift hum).
  No source node is added; the persistent cap stays 30.
* New one-shots: `ride.boost`, `ride.liftFail`, `ride.doors`,
  `ride.doorsJam`, `guest.coin` (`opts.n` 1..2), `atm`, `shop.bell`,
  `race.start`, `kart.rev`, `race.finish`.
* Flat rides in the `DOORS` table (cinema, simulator, haunted, crooked
  house) shut their doors when a run starts and open them when it ends.
* Tenth tune: `promenade`, the fairground waltz adapted from Lift Hill
  Tycoon (MIT); the big top, the tilting cottage and the gyro hoops play it.
* The hedge maze is the only attraction quiet on purpose (`QUIET`).
* `tools/audio-fusion-spectrogram.mjs` renders the new voices and one-shots.
