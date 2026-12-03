// The low-end work in a browser (docs/perf-lowend.md, RENDER section), a
// --pw script for tools/shot.mjs:
//   node build.mjs --out .tmp/ui-perf.html && node tools/shot.mjs --url file://$PWD/.tmp/ui-perf.html --size 1920x1080 --pw tools/ui-perf.mjs
// Checks, in the generated busy park of tools/perf-lowend.mjs (fewer guests):
// 1. Entity groups: a composite (G.sprites.compose) of a still person drawn
//    into a canvas equals its parts drawn one by one at their own pixels,
//    and with groups the main view draws fewer blits than without, the same
//    picture where no antialiased edges of two parts overlap.
// 2. Strip culling: a flat ride's moving parts draw fewer shapes, the same
//    picture (pen.cull on against off, one strip).
// 3. The classic stamp cache: a coaster rider stamped twice draws from a
//    kept canvas the second time (no putImageData) and the same pixels.
// 4. The frame loop (G.frameLoop.plan): sim first at 4x and 8x only while
//    the sim is behind, a picture every drawShare x the renderer's cost (at
//    least one every gapMs); 1x always draws.
// 5. The low detail mode: off on this (fast) machine under 'auto'; on when
//    frames are slow for armMs, off again after holdMs once they are fast,
//    or at 30 Hz once the renderer is cheap;
//    'full' and 'low' force it; people are one sprite each while it is on.
// 6. The background save: toSlotSoon pends, the frames finish it, and the
//    slot loads as the moment it was asked for; loadSoon loads it a frame later.
// 7. Failure paths: a person kit that throws leaves no entity group open; while
//    a load is pending nothing saves and a second load is ignored; a failed
//    save takes its "Saving" note down.
// 8. Picking (the hover hand, tools) reads its candidates back in batches of
//    64, not one read each.
const PARK = {
  id: 'perfLowend', seed: 7301, land: { style: 'plains', relief: 0.5, water: 0.5, flora: 0.9 },
  cash: 5000000, maxLoan: 5000000, rate: 5, landPrice: 10000, pricing: 'both', research: { allUnlocked: true },
  park: { rides: 30, coasters: 7, water: 1, transport: 1, scenery: 'lush', staff: { handyman: 24, mechanic: 12, guard: 6, entertainer: 8 }, age: [2, 4], prices: 'fair' },
};

export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  let fails = 0;
  const check = (cond, msg) => { if (!cond) { fails++; console.log('[ui-perf] FAIL ' + msg); } else console.log('[ui-perf] ok   ' + msg); };

  const scene = await js(`(function () {
    G.debug.play(); G.parkgen.start(${JSON.stringify(PARK)}, 1); if (G.ui.title.visible) G.ui.title.hide(); G.ui.closeAllWindows();
    G.weather.setFixed && G.weather.setFixed('fair'); G.save.autosave = false;
    G.debug.guests(600); G.sim.step(150); G.sim.setSpeed(0);
    var x = 0, y = 0, k = 0; G.rides.list().forEach(function (r) { var t = G.rides.typeOf(r); if (t.kind !== 'shop' && t.kind !== 'facility') { x += r.x + r.w / 2; y += r.y + r.h / 2; k++; } });
    window.__UPc = { x: x / k, y: y / k }; G.debug.zoom(1); G.debug.rot(0); G.debug.cam(x / k, y / k);
    return { guests: G.state.park.guests, rides: G.rides.list().length };
  })()`);
  console.log('[ui-perf] scene ' + JSON.stringify(scene));
  await api.frames(90);

  // ---- 1. composites (in the flat skin, which does not group by default: G.render.groupSkins)
  await js(`G.render.groupSkins.flat = true`);
  const comp = await js(`(function () {
    var v = G.render.main, k = v.k, S = G.sprites, out = { n: 0, same: 0, bad: [] };
    // the parts of still people as the kit adds them, caught at the group's flush
    var parts = [];
    var orig = v._gFlush;
    v._gFlush = function () { if (parts.length < 40 && this.gN > 1) parts.push(this.gN); return orig.call(this); };
    G.render.frame();
    delete v._gFlush;
    // compose three real person sprites at given offsets and compare with blits
    var look = G.state.guests.list[0].look, ch = [], add = G.skins.resolve('peep', 'add'), cx = window.__UPc.x, cy = window.__UPc.y;
    var hold = []; var oa = v._add;
    v._add = function (wx, wy, wz, sx, sy, sz, spr) { if (spr) hold.push(spr); };
    v.beginGroup = function () {}; v.endGroup = function () {};
    add(v, look, G.peepLook.POSE.QUEUE, 0, 1, cx, cy, G.map.surfaceZ(cx, cy), 'guest', 1);
    v._add = oa; delete v.beginGroup; delete v.endGroup;
    hold.forEach(function (s) { if (!s.img) S.restore(s); });
    var dx = [0, 0, 1, 0, 0, 0, 0, 0], dy = [0, 0, -1, 0, 0, 0, 0, 0];
    var c = S.compose(hold, dx, dy, k); S.restore(c);
    function canvas() { var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; return cv.getContext('2d'); }
    var a = canvas(), b = canvas();
    hold.forEach(function (s, i) { a.drawImage(s.img, s.sx, s.sy, s.sw, s.sh, 32 + dx[i] - Math.round(s.ax * k), 40 + dy[i] - Math.round(s.ay * k), s.sw, s.sh); });
    b.drawImage(c.img, c.sx, c.sy, c.sw, c.sh, 32 - Math.round(c.ax * k), 40 - Math.round(c.ay * k), c.sw, c.sh);
    var da = a.getImageData(0, 0, 64, 64).data, db = b.getImageData(0, 0, 64, 64).data, diff = 0, max = 0;
    for (var i = 0; i < da.length; i++) { var d = Math.abs(da[i] - db[i]); if (d) { diff++; if (d > max) max = d; } }
    return { groups: parts.length, parts: hold.length, diff: diff, max: max, stats: G.render.groupStats() };
  })()`);
  check(comp.parts >= 3, 'a still person is ' + comp.parts + ' sprites');
  check(comp.max <= 2, 'their composite draws what they draw one by one (' + comp.diff + ' channel values differ, by ' + comp.max + ' at most)');
  check(comp.groups > 0, 'the frame groups still people (' + comp.groups + ' groups of more than one part seen)');
  const blits = await js(`(function () {
    function count(on) {
      G.render.groups = on;
      for (var i = 0; i < 4; i++) G.render.frame();
      var P = CanvasRenderingContext2D.prototype, o = P.drawImage, n = 0, c = G.render.main.ctx;
      P.drawImage = function () { if (this === c) n++; return o.apply(this, arguments); };
      G.render.frame(); P.drawImage = o; return n;
    }
    var off = count(false), on = count(true);
    return { off: off, on: on };
  })()`);
  check(blits.on < blits.off, 'groups on: ' + blits.on + ' blits a frame, off: ' + blits.off);
  await js(`delete G.render.groupSkins.flat`);

  // ---- 2. strip culling
  const cull = await js(`(function () {
    var I = G.iso, PR = I.pen(document.createElement('canvas').getContext('2d'), 0).constructor.prototype, n = 0;
    var o = { box: PR.box, poly: PR.poly };
    function wrap(on) {
      // the pen of a ride's strip: count the shapes that reach the context
      var P = CanvasRenderingContext2D.prototype, f = P.fill, c = 0;
      P.fill = function () { c++; return f.apply(this, arguments); };
      var cv = document.createElement('canvas'); cv.width = 400; cv.height = 300;
      var ctx = cv.getContext('2d'); ctx.translate(200, 200);
      ctx.beginPath(); ctx.rect(-20, -400, 40, 800); ctx.clip();
      var p = I.pen(ctx, 0); p.cull = on; p.xa = -32; p.xb = 32;
      for (var i = -12; i <= 12; i++) { p.box(i * 0.5, -0.2, 0, i * 0.5 + 0.3, 0.2, 2, '#3fae5a'); p.cyl(i * 0.5, 1, 0.2, 0, 3, '#e8483f', 8); p.line(i * 0.5, 0, 0, i * 0.5, 0, 6, '#333', 1.5); }
      P.fill = f;
      return { fills: c, px: Array.from(ctx.getImageData(0, 0, 400, 300).data) };
    }
    var a = wrap(false), b = wrap(true), same = a.px.length === b.px.length && a.px.every(function (v, i) { return v === b.px[i]; });
    return { off: a.fills, on: b.fills, same: same };
  })()`);
  check(cull.on < cull.off && cull.same, 'pen culling: ' + cull.on + ' fills instead of ' + cull.off + ', the same pixels');

  // ---- 3. classic stamp cache
  const stamp = await js(`(function () {
    var C = G.classic; if (!C || !C.stampBuf) return null;
    var b = new C.Buf(12, 14); for (var i = 0; i < b.d.length; i++) b.d[i] = (i % 3) ? 0xff2050c0 : 0;
    var s0 = Object.assign({}, C.stampStats);
    function draw() { var cv = document.createElement('canvas'); cv.width = 40; cv.height = 40; var c = cv.getContext('2d'); c.imageSmoothingEnabled = false; C.stampBuf(c, b, 3.5, 4, 12, 14); return Array.from(c.getImageData(0, 0, 40, 40).data); }
    var P = CanvasRenderingContext2D.prototype, pu = P.putImageData, puts = 0;
    P.putImageData = function () { puts++; return pu.apply(this, arguments); };
    var a = draw(); G.sprites.frame += 3; var b2 = draw(); var c3 = draw();
    P.putImageData = pu;
    var same = a.every(function (v, i) { return v === b2[i] && v === c3[i]; });
    return { puts: puts, same: same, kept: C.stampStats.kept - s0.kept, fromKept: C.stampStats.fromKept - s0.fromKept };
  })()`);
  if (stamp) check(stamp.same && stamp.kept === 1 && stamp.fromKept === 2 && stamp.puts === 2, 'stampBuf keeps a picture stamped again: ' + JSON.stringify(stamp));

  // ---- 4. frame loop plan
  const plan = await js(`(function () {
    var FL = G.frameLoop, t = 100000, r = {}, fm = G.render.perf.frameMs;
    FL.behind = false; FL.lastDraw = t;
    G.render.perf.frameMs = 40;
    r.fast = FL.plan(t + 16, 8);
    FL.behind = true;
    r.behind8 = FL.plan(t + 16, 8); r.behind8late = FL.plan(t + FL.gapMs + 1, 8);
    r.behind1 = FL.plan(t + 16, 1); r.behind2 = FL.plan(t + 16, 2);
    // a renderer of 5 ms: a picture every 20 ms (every second frame at 60 Hz) even while behind
    G.render.perf.frameMs = 5;
    r.cheap16 = FL.plan(t + 16, 8); r.cheap33 = FL.plan(t + 33, 8);
    // input since the last picture: the next frame draws at once
    G.render.perf.frameMs = 40; FL.poke = true; r.poked = FL.plan(t + 16, 8); FL.poke = false;
    FL.behind = false; G.render.perf.frameMs = fm;
    return r;
  })()`);
  check(plan.fast.draw && plan.fast.budget === 12, '8x, sim keeping up: every frame drawn, 12 ms of sim');
  check(!plan.behind8.draw && plan.behind8.budget === 40 && plan.behind8late.draw, '8x, sim behind: frames without a picture (40 ms of sim), a picture after gapMs');
  check(plan.behind1.draw && plan.behind1.budget === 40 && plan.behind2.draw, '1x and 2x behind: drawn, with 40 ms of sim');
  check(!plan.cheap16.draw && plan.cheap33.draw, '8x behind with a 5 ms renderer: a picture every second frame, not every gapMs');
  check(plan.poked.draw, '8x behind: the frame after a key or a click draws at once');

  // ---- 5. low detail
  const lod = await js(`(function () {
    var LD = G.render.lowDetail, r = { start: LD.on, mode: G.prefs.get('detail') };
    // slow frames (made up), with a renderer that takes long
    var saved = { iv: LD.interval, fm: G.render.perf.frameMs, sw: LD.switches };
    var t = 1e7; LD.interval = 16.7; LD.cond = 0;
    for (var i = 0; i < 60; i++) { G.render.perf.frameMs = 30; LD.update(t += 60, 60, true); }
    r.on = LD.on;
    for (i = 0; i < 40; i++) { G.render.perf.frameMs = 10; LD.update(t += 16, 16, true); }
    r.heldOn = LD.on;
    for (i = 0; i < 800; i++) { G.render.perf.frameMs = 10; LD.update(t += 16, 16, true); }
    r.offAgain = !LD.on;
    // a fast machine never: frames of 16.7 ms
    for (i = 0; i < 400; i++) LD.update(t += 16.7, 16.7, true);
    r.fastOff = !LD.on;
    // frames paced at 30 Hz (a 30 Hz screen, a battery saver): on after a slow spell, off again once the
    // renderer is cheap, although the interval never falls under fastMs
    for (i = 0; i < 60; i++) { G.render.perf.frameMs = 30; LD.update(t += 60, 60, true); }
    r.on30 = LD.on;
    for (i = 0; i < 600; i++) { G.render.perf.frameMs = 1; LD.update(t += 33.3, 33.3, true); }
    r.off30 = !LD.on;
    // ... but not while the renderer stays expensive at 30 Hz (the crowd would make frames slow again)
    for (i = 0; i < 60; i++) { G.render.perf.frameMs = 30; LD.update(t += 60, 60, true); }
    for (i = 0; i < 70; i++) { G.render.perf.frameMs = 20; LD.update(t += 33.3, 33.3, true); }
    for (i = 0; i < 600; i++) { G.render.perf.frameMs = 20; LD.update(t += 33.3, 33.3, true); }
    r.held30 = LD.on;
    for (i = 0; i < 800; i++) { G.render.perf.frameMs = 3; LD.update(t += 16.7, 16.7, true); }
    G.prefs.set('detail', 'low'); LD.update(t += 16, 16, true); r.forcedOn = LD.on;
    // people are one sprite each now
    var c = G.render.main.ctx, P = CanvasRenderingContext2D.prototype, o = P.drawImage, n = 0;
    G.render.frame();
    P.drawImage = function () { if (this === c) n++; return o.apply(this, arguments); }; G.render.frame(); P.drawImage = o;
    r.blitsLow = n;
    G.prefs.set('detail', 'full'); LD.update(t += 16, 16, true); r.forcedOff = !LD.on;
    G.render.frame(); n = 0;
    P.drawImage = function () { if (this === c) n++; return o.apply(this, arguments); }; G.render.frame(); P.drawImage = o;
    r.blitsFull = n;
    G.prefs.set('detail', 'auto'); LD.update(t += 16, 16, true);
    LD.interval = saved.iv; G.render.perf.frameMs = saved.fm;
    return r;
  })()`);
  check(lod.mode === 'auto' && !lod.start, 'auto, and off on this machine at the start');
  check(lod.on && lod.heldOn && lod.offAgain, 'on after slow frames, held, off again once frames are fast: ' + JSON.stringify(lod));
  check(lod.fastOff, 'frames of 16.7 ms never turn it on');
  check(lod.on30 && lod.off30, 'at 30 Hz: off again once the renderer takes 1 ms a frame: ' + JSON.stringify({ on: lod.on30, off: lod.off30 }));
  check(lod.held30, 'at 30 Hz with a renderer of 20 ms (30 ms with the full crowd): held on');
  check(lod.forcedOn && lod.forcedOff, "'low' and 'full' force it");
  check(lod.blitsLow < lod.blitsFull, 'low detail draws fewer blits: ' + lod.blitsLow + ' against ' + lod.blitsFull);
  await api.frames(30);
  const after = await js(`G.render.lowDetail.on`);
  check(after === false, 'and stays off in the real frames of this machine');

  // ---- 6. background save and load
  const sv = await js(`(function () { var r = G.save.toSlotSoon('ui-perf', {}, function (x) { window.__UPsaved = x; }); window.__UPtick = G.state.clock.tick; window.__UPhash = G.debug.hash(); return { pending: !!r.pending, slot: G.save.pending() }; })()`);
  check(sv.pending && sv.slot === 'ui-perf', 'a save from the menu is pending');
  await api.frames(120);
  const sv2 = await js(`(function () { return { saved: window.__UPsaved && window.__UPsaved.ok, pending: G.save.pending() }; })()`);
  check(sv2.saved && sv2.pending === null, 'the frames finish it');
  await js(`(function () { G.sim.step(20); G.ui.loadSoon('ui-perf', function (r) { window.__UPloaded = r.ok; }); return window.__UPloaded === undefined; })()`);
  await api.frames(10);
  const ld2 = await js(`(function () { return { ok: window.__UPloaded, same: G.debug.hash() === window.__UPhash, tick: G.state.clock.tick === window.__UPtick }; })()`);
  check(ld2.ok && ld2.same && ld2.tick, 'loadSoon puts the saved moment back a frame later');
  await js(`G.save.deleteSlot('ui-perf')`);

  // ---- 7. failure paths
  // a person kit that throws inside its group leaves no group open
  const grp = await js(`(function () {
    var v = G.render.main, spr = null;
    var g = G.render.groupedAdd(function (view) { view.addSprite(spr, 1, 1, 0); view.addSprite(spr, 1, 1, 0); throw new Error('kit'); });
    var threw = false;
    try { g(v, G.state.guests.list[0].look, G.peepLook.POSE.QUEUE, 0, 1, 1, 1, 0, 'guest', 1); } catch (e) { threw = true; }
    var r = { threw: threw, open: v.gOn, held: v.gN };
    G.render.frame();
    return r;
  })()`);
  check(grp.threw && !grp.open && grp.held === 0, 'a kit that throws inside a group leaves it closed: ' + JSON.stringify(grp));
  // a load pending: the park being left cannot be saved, a second load is ignored
  const lp = await js(`(function () {
    G.save.toSlot('ui-perf2', {}); window.__UPn = 0;
    G.ui.loadSoon('ui-perf2', function () { window.__UPn++; });
    G.ui.loadSoon('ui-perf2', function () { window.__UPn++; });
    return { suspended: G.save.suspended, pending: G.ui.loadPending(), auto: G.save.toSlot('auto').ok };
  })()`);
  await api.frames(10);
  const lp2 = await js(`(function () { var r = { n: window.__UPn, suspended: G.save.suspended, pending: G.ui.loadPending() }; G.save.deleteSlot('ui-perf2'); return r; })()`);
  check(lp.suspended && lp.pending && !lp.auto && lp2.n === 1 && !lp2.suspended && !lp2.pending, 'while a load is pending nothing saves and a second load is ignored: ' + JSON.stringify([lp, lp2]));
  // a save that fails takes its "Saving" note down (Ctrl+S, the storage refusing every write)
  await js(`(function () { var st = G.platform.storage; window.__UPset = st.set; st.set = function () { return false; }; return 1; })()`);
  await js(`G.keys.list().filter(function (k) { return k.id === 'quicksave'; })[0].fn()`);
  const sf = await js(`(function () {
    var during = Array.prototype.some.call(G.ui.layer.toasts.childNodes, function (e) { return e._slot === 'save'; });
    G.save.flush();
    G.platform.storage.set = window.__UPset;
    return { during: during, after: Array.prototype.some.call(G.ui.layer.toasts.childNodes, function (e) { return e._slot === 'save'; }) };
  })()`);
  check(sf.during && !sf.after, 'a failed save leaves no "Saving" note up: ' + JSON.stringify(sf));

  // ---- 8. picking reads its candidates back in batches
  const pk = await js(`(function () {
    G.render.frame();
    var P = CanvasRenderingContext2D.prototype, gi = P.getImageData, n = 0, v = G.render.main, worst = 0, hits = 0;
    P.getImageData = function () { n++; return gi.apply(this, arguments); };
    for (var y = 100; y < 1000; y += 150) for (var x = 100; x < 1850; x += 250) {
      n = 0; var t = v.pick(x, y, {}); if (t && t.type !== 'tile') hits++; worst = Math.max(worst, n);
    }
    P.getImageData = gi;
    return { worst: worst, hits: hits };
  })()`);
  check(pk.hits > 10 && pk.worst <= 16, 'a pick reads back at most 16 times (it read once per candidate, up to hundreds): ' + JSON.stringify(pk));

  if (fails) throw new Error('ui-perf: ' + fails + ' check(s) failed');
  console.log('[ui-perf] all checks passed');
};
