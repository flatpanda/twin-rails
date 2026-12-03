// 96-debug.ui.js -- browser half of G.debug: camera control, perf numbers
// and helpers for scripted testing through tools/shot.mjs. UI LAYER.
(function () {
  'use strict';
  var G = globalThis.G, R = G.render, D = G.debug;

  /** Centre the main camera on a world position (z defaults to the ground). */
  D.cam = function (x, y, z) { R.main.centerOn(x, y, z); return D.view(); };
  /** Set the zoom level: 0.25, 0.5, 1 or 2. */
  D.zoom = function (z) { R.main.setZoom(z); return D.view(); };
  /** Set the view rotation 0..3. */
  D.rot = function (r) { R.main.setRot(r); return D.view(); };
  /** Current main-view camera. */
  D.view = function () {
    var v = R.main;
    return { x: +v.cam.x.toFixed(2), y: +v.cam.y.toFixed(2), z: +v.cam.z.toFixed(2), zoom: v.zoom, rot: v.rot, w: v.w, h: v.h, dpr: v.dpr };
  };
  /** Set the sim speed (0, 1, 2, 4, 8). */
  D.speed = function (s) { G.sim.setSpeed(s); return G.sim.speed; };
  /** Switch language ('en' | 'zh'). */
  D.lang = function (l) { G.i18n.setLang(l); return G.i18n.lang; };
  /** Leave the title screen without starting a new game. */
  D.play = function () { G.ui.title.hide(); return true; };
  /** Canvas position (CSS px) of a world point: for scripted clicks. */
  D.screen = function (x, y, z) {
    var p = R.main.worldToScreen(x, y, z === undefined ? G.map.surfaceZ(x, y) : z);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  };
  /** What is under a canvas position: tile info plus the topmost pick target. */
  D.at = function (px, py) {
    var t = R.main.screenToTile(px, py), p = R.main.pick(px, py);
    return {
      tile: t ? { x: t.x, y: t.y, z: +t.z.toFixed(2), corner: t.corner, edge: t.edge, center: t.center, water: t.water } : null,
      pick: p ? (p.type === 'element' ? { type: 'element', t: p.el.t, x: p.x, y: p.y } : p.type === 'entity' ? { type: 'entity', kind: p.kind, id: p.id } : { type: 'tile' }) : null,
    };
  };

  /**
   * Performance snapshot (moving averages).
   *   fps        frames per second          frameMs  CPU ms spent drawing all views per frame
   *   tickMs     CPU ms per sim tick        ticks    sim ticks run in the last frame
   *   tiles/ops/ents/cells/clips            work done in the last frame
   *   sprites, spriteMB, cellCount, cellMB  cache sizes right now
   */
  D.perf = function () {
    var p = R.perf;
    return {
      fps: +p.fps.toFixed(1), frameMs: +p.frameMs.toFixed(2), tickMs: +G.sim.tickMs.toFixed(3), ticks: G.sim.ticksLastFrame,
      tiles: p.tiles, ops: p.els, ents: p.ents, cells: p.cells, clips: p.clips, sprites: G.sprites.count(),
      spriteMB: +(G.sprites.stats().bytes / 1048576).toFixed(1), cellCount: R.cellStats().cells, cellMB: +(R.cellStats().bytes / 1048576).toFixed(1),
      zoom: R.main.zoom, rot: R.main.rot, size: R.main.cw + 'x' + R.main.ch,
    };
  };
  /**
   * Measure for `ms` milliseconds of real time and resolve with averages:
   * {fps, frameMs, tickMs, worstFrameMs}. Use with --gpu for real numbers.
   */
  D.measure = function (ms) {
    return new Promise(function (resolve) {
      var t0 = performance.now(), frames = 0, drawSum = 0, worst = 0, last = t0;
      var orig = R.frame;
      R.frame = function () {
        var a = performance.now();
        orig();
        var b = performance.now();
        drawSum += b - a;
        frames++;
        if (b - last > worst && frames > 1) worst = b - last;
        last = b;
        if (b - t0 >= ms) {
          R.frame = orig;
          resolve({
            fps: +(frames * 1000 / (b - t0)).toFixed(1), frameMs: +(drawSum / frames).toFixed(2),
            tickMs: +G.sim.tickMs.toFixed(3), worstFrameMs: +worst.toFixed(1), frames: frames,
          });
        }
      };
    });
  };
  /**
   * Synchronous draw benchmark: draws the main view n times back to back and
   * returns the average CPU ms per frame (no vsync involved).
   */
  D.bench = function (n) {
    n = n || 60;
    R.main.draw();
    var t0 = performance.now();
    for (var i = 0; i < n; i++) R.main.draw();
    return +((performance.now() - t0) / n).toFixed(2);
  };

  D.onNewGame = function () {
    if (G.ui.title.visible) G.ui.title.hide();
  };
})();
