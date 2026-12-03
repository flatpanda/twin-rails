// 99-boot.ui.js -- installs the browser platform shim, creates the main
// view, starts the first game and runs the frame loop. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G;

  function step(name, fn) {
    try { fn(); } catch (e) { G.reportError(e, 'boot:' + name); }
  }

  function installPlatform() {
    var P = G.platform;
    P.now = function () { return performance.now(); };
    P.locale = function () { return navigator.language || 'en'; };
    P.log = function (level, msg, stack) {
      if (level === 'error') console.error(msg + (stack ? '\n' + stack : '')); else console.log(msg);
    };
    var ls = null;
    try { ls = window.localStorage; ls.getItem('skyrail.probe'); } catch (e) { ls = null; }
    // A store that reads but takes no write at all (some private modes, a
    // profile that may not write) is a blocked one: with it the title would
    // promise saves that never happen. A store that holds something and is
    // merely full stays in use; a save then says that there is no room.
    if (ls) {
      try { ls.setItem('skyrail.probe', '1'); ls.removeItem('skyrail.probe'); }
      catch (e) { var held = 1; try { held = ls.length; } catch (e2) { held = 0; } if (!held) ls = null; }
    }
    if (ls) {
      P.storage = {
        volatile: false,
        get: function (k) { try { return ls.getItem(k); } catch (e) { return null; } },
        set: function (k, v) { try { ls.setItem(k, String(v)); return true; } catch (e) { return false; } },
        remove: function (k) { try { ls.removeItem(k); } catch (e) { /* ignore */ } },
        keys: function () { var out = []; try { for (var i = 0; i < ls.length; i++) out.push(ls.key(i)); } catch (e) { /* ignore */ } return out; },
      };
    }
  }

  // Frame loop. The sim advances by real elapsed time, so it runs at the
  // same pace at any refresh rate. A long gap (a slow frame, a tab that was
  // in the background, a laptop that slept) counts as dtMax (250 ms) at
  // most: a slow machine whose frames take 100 to 250 ms still keeps game
  // time at 1x. The sim spends simMs (12 ms) a frame; a frame after one that
  // had to let ticks go gives it simMaxMs (40 ms), so that at 1x and 2x the
  // sim keeps real time on a machine that can afford it at all.
  // At 4x and 8x the sim comes first: while it is behind, a picture is drawn
  // once the renderer's own cost times drawShare (4) has passed since the
  // last one (at most gapMs, 150 ms, apart), and the frames between run the
  // sim (simMaxMs), the input and the UI and leave the picture as it is: the
  // picture takes about a quarter of the time and the sim the rest. A machine
  // that draws in 8 ms still shows 30 pictures a second; one that needs 40 ms
  // shows one every 150 ms. A key, a click or the wheel (FL.poke) draws the
  // next frame at once, so the answer to it shows without waiting for the
  // gap. The game then runs as fast as the machine allows and still answers
  // input within a frame.
  // While the page is hidden nothing runs: browsers stop animation frames
  // there, and the game stands still instead of simulating unseen.
  var last = 0, failing = {};
  var FL = G.frameLoop = {
    dtMax: 250, simMs: 12, simMaxMs: 40, gapMs: 150, drawShare: 4,
    /** The sim let ticks go in the last frame. */
    behind: false,
    /** Frames that left the picture as it was (sim first), since the start. */
    skipped: 0,
    lastDraw: 0,
    /** Input (a key, a click, the wheel) since the last picture: the next frame draws. */
    poke: false,
    /** This frame's sim budget and whether it draws: {budget, draw}. */
    plan: function (t, speed) {
      var gap = Math.min(FL.gapMs, G.render.perf.frameMs * FL.drawShare);
      var draw = !(speed >= 4 && FL.behind && !FL.poke && t - FL.lastDraw < gap && !G.ui.title.visible);
      return { budget: FL.behind && (speed < 4 || !draw) ? FL.simMaxMs : FL.simMs, draw: draw };
    },
  };
  function frame(t) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = t; return; }
    var gap = t - last, dt = Math.max(0, Math.min(FL.dtMax, gap));
    last = t;
    var speed = G.sim.speed, pl = FL.plan(t, speed);
    step('sim', function () {
      G.sim.advance(dt, pl.budget, Math.ceil(FL.dtMax * G.C.TICKS_PER_SEC * Math.max(1, speed) / 1000) + 1);
      FL.behind = G.sim.ticksDropped > 0;
    });
    step('save', function () { G.save.pump(3); });      // a slice of a pending autosave
    step('input', function () { G.input.update(dt); });
    step('ui', function () { if (G.ui.titleFrame) G.ui.titleFrame(dt); G.ui.frame(t, dt); });
    step('detail', function () { G.render.lowDetail.update(t, gap, pl.draw); });
    if (!pl.draw) { FL.skipped++; return; }
    FL.lastDraw = t;
    FL.poke = false;
    // A renderer that throws must not report (and log) the same error 60 times a second.
    if (failing.render && t < failing.render) return;
    try { G.render.frame(); failing.render = 0; } catch (e) { failing.render = t + 1000; G.reportError(e, 'boot:render'); }
  }
  // The page is going away, or into the background (a phone may never bring
  // it back): finish a pending autosave and save the game as it stands, so
  // that Continue picks up exactly here. Not while the title screen is up,
  // and not twice for the same moment of the game.
  var exitTick = -1;
  function exitSave() {
    G.save.flush();
    if (!G.save.autosave || G.save.suspended || !G.state || G.state.clock.tick === exitTick) return;
    exitTick = G.state.clock.tick;
    G.save.toSlot('auto');
  }
  function onVisibility() {
    if (document.hidden) {
      step('save', exitSave);
      G.input.release();          // forget held keys
    } else last = performance.now();
  }
  // Option "Pause when the window is not in front": a game that runs is
  // paused when the window loses the keyboard and goes on at its old speed
  // when it is back. A game the player paused himself stays paused.
  G.prefs.define('pauseOnBlur', false, function (v) { return typeof v === 'boolean'; });
  var blurSpeed = 0;
  function onBlur() {
    if (!G.prefs.get('pauseOnBlur') || !G.ready || G.ui.title.visible || G.sim.speed === 0) return;
    blurSpeed = G.sim.speed;
    G.sim.setSpeed(0);
  }
  function onFocus() {
    var s = blurSpeed;
    blurSpeed = 0;
    if (s && G.sim.speed === 0 && !G.ui.title.visible) G.sim.setSpeed(s);
  }
  /** Scripted checks: act as if the window lost (false) or got back (true) the focus. */
  G.debug.focus = function (on) { if (on) onFocus(); else onBlur(); return G.sim.speed; };

  function boot() {
    var canvas = document.getElementById('game');
    step('platform', installPlatform);
    step('prefs', function () { G.prefs.load(); });      // the player's settings, now that the real storage is in place
    step('lang', function () { G.i18n.detect(); });
    step('view', function () {
      G.render.main = G.render.createViewport(canvas, { main: true, zoom: 1, rot: 0 });
      G.input.attach(canvas);
      window.addEventListener('resize', function () {
        for (var i = 0; i < G.render.views.length; i++) G.render.views[i].resize();
      });
    });
    step('ui', function () { G.ui.init(); G.ui.relang(); });
    step('options', function () {
      var st = G.platform.storage;
      G.save.autosave = st.get('skyrail.autosave') !== '0';
      // Compress autosaves a few ms per frame; never lose one to a closing tab.
      G.save.background = true;
      window.addEventListener('pagehide', function () { step('save', exitSave); });
      // The same at the first notice of leaving: Firefox and WebKit may tear
      // a closing tab down before what pagehide wrote has reached the disk
      // (measured: 3 of 4 and 4 of 4 exit saves lost without this).
      window.addEventListener('beforeunload', function () { step('save', exitSave); });
      if (st.get('skyrail.edgeScroll') === '1') G.render.opt.edgeScroll = true;
      if (st.get('skyrail.padPan') === '0') G.input.padPan = false;
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('blur', onBlur);
      // (the frame loop draws the frame after input at once: G.frameLoop.poke)
      ['keydown', 'pointerdown', 'wheel'].forEach(function (n) { window.addEventListener(n, function () { FL.poke = true; }, { capture: true, passive: true }); });
      window.addEventListener('focus', onFocus);
      // A game replaced while the window was away has nothing to resume.
      G.events.on('gameLoaded', function () { blurSpeed = 0; });
    });
    // Tool windows (the tool rule, 73-input.ui.js): every feature module names
    // the options window of its own tools, with `window: '<id>'` on the tool
    // object or with G.tools.link in its UI file. Nothing to wire up here.

    // Camera follows the game: new games start at the park gate, loaded ones restore their view.
    G.events.on('beforeSave', function (ui) {
      var v = G.render.main;
      ui.view = { x: v.cam.x, y: v.cam.y, z: v.cam.z, zoom: v.zoom, rot: v.rot };
    });
    G.events.on('gameLoaded', function (e) {
      var v = G.render.main, s = e.ui && e.ui.view;
      if (!v) return;
      if (!e.isNew && s) {
        v.rot = s.rot & 3;
        v.zoom = v.ZOOMS.indexOf(s.zoom) >= 0 ? s.zoom : 1;
        v.resize();
        v.cam.x = s.x; v.cam.y = s.y; v.cam.z = s.z;
      } else {
        // Start at the park gate (looking a few tiles into the park) when
        // there is one, else at the middle of the map.
        var en = G.paths && G.paths.entrances ? G.paths.entrances()[0] : null;
        if (en) v.centerOn(en.x + 0.5 + G.DX[en.dir] * 4, en.y + 0.5 + G.DY[en.dir] * 4, en.z);
        else v.centerOn(G.map.W / 2, G.map.H / 2);
      }
      G.tools.cancel();
      G.render.clearGhosts();
    });

    // A game always exists: the title screen shows a live demo park behind
    // it. That park is a backdrop, not the player's: while the title is up
    // nothing can be saved (see 85-title.ui.js).
    step('game', function () { G.newGame({ seed: 20260315, mapSize: G.C.DEFAULT_MAP }); });
    step('title', function () {
      if (/[#&]play\b/.test(location.hash)) G.ui.setHudVisible(true);
      else { G.ui.title.demo = true; G.ui.title.show(); }
    });
    step('dev', function () {
      if (/[#&]dev\b/.test(location.hash) && G.debug.example) G.debug.example(true);
    });
    G.ready = true;
    G.events.emit('ready');
    last = performance.now();
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
