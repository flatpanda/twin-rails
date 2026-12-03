// Track pieces, layout and construction actions (src/46-track.js).
export default async function (G, t) {
  const T = G.track, R = G.rides, M = G.map;
  const newGame = (o) => G.newGame(Object.assign({ seed: 5, mapSize: 64, generator: G.mapgen.flat }, o || {}));
  const U = { unlocked: true };

  // ------------------------------------------------- every piece: its poses
  t.ok(T.pieces().length >= 50, 'catalogue size ' + T.pieces().length);
  for (const d of T.pieces()) {
    const a = d.pts[0], b = d.pts[d.pts.length - 1];
    // (the exit heading: on, a quarter turn to either side, or back for the half loops, whose turn is 2)
    const hx = d.turn === 0 ? 1 : d.turn === 2 ? -1 : 0, hy = d.turn === 2 ? 0 : d.turn;
    t.near(a.f, 0, 1e-9, d.id + ' starts at the entry edge'); t.near(a.r, 0, 1e-9); t.near(a.z, 0, 1e-9);
    // the last sample is the middle of the entry edge of the exit tile, at the exit height
    t.near(b.f, d.ex[0] + 0.5 - 0.5 * hx, 1e-6, d.id + ' exit f');
    t.near(b.r, d.ex[1] - 0.5 * hy, 1e-6, d.id + ' exit r');
    t.near(b.z, d.dz, 1e-6, d.id + ' exit z');
    t.eq(d.dz, Math.round(d.dz), d.id + ' integer height change');
    // tangents at both ends follow from heading and slope alone
    const n0 = Math.hypot(1, d.s0 / 5), n1 = Math.hypot(1, d.s1 / 5);
    t.near(a.tf, 1 / n0, 1e-9); t.near(a.tr, 0, 1e-9); t.near(a.tz, d.s0 / 5 / n0, 1e-9);
    t.near(b.tf, hx / n1, 1e-9); t.near(b.tr, hy / n1, 1e-9); t.near(b.tz, d.s1 / 5 / n1, 1e-9);
    // the centreline is smooth: no sample pair bends by more than about 40 degrees
    for (let i = 1; i < d.pts.length; i++) {
      const p = d.pts[i - 1], q = d.pts[i];
      t.ok(p.tf * q.tf + p.tr * q.tr + p.tz * q.tz > 0.75, d.id + ' smooth at sample ' + i);
      t.ok(q.s > p.s, d.id + ' length grows');
      t.near(Math.hypot(q.uf, q.ur, q.uz), 1, 1e-6); t.near(q.uf * q.tf + q.ur * q.tr + q.uz * q.tz, 0, 1e-6, d.id + ' up is normal to the track');
    }
    t.ok(d.tiles.length >= 1 && d.tiles.every((x) => x.zt - x.zb >= T.CLEAR), d.id + ' tiles');
    // entry and exit poses are inverse to each other
    const pose = { x: 10, y: 12, z: 8, d: 3 }, ex = T.exitPose(pose, d);
    t.deepEq(T.entryPose(ex, d), pose, d.id + ' entryPose inverts exitPose');
  }
  t.eq(T.piece('suu').dz, T.GENTLE, 'a gentle slope rises like a footpath: one land step per tile');
  t.eq(T.GENTLE, G.C.LAND_STEP);
  t.eq(T.piece('loop').inv, 1); t.eq(T.piece('cork').inv, 1);

  // ------------------------------------------------- random legal chains
  // Any chain of pieces whose slopes and banks match is continuous in the world.
  {
    newGame({ noMoney: true, mapSize: 96 });
    const rng = G.makeRng(77), all = T.pieces().filter((d) => d.id !== 'stn');
    let built = 0;
    for (let round = 0; round < 6; round++) {
      const s = T.start({ type: 'loopCoaster', x: 14 + round * 13, y: 30 + (round & 1) * 36, dir: round & 3, z: 28 }, U);
      t.ok(s.ok, 'start ' + s.err);
      const ride = R.get(s.id);
      for (let i = 0; i < 40; i++) {
        const st = T.ends(ride).tail, fits = all.filter((d) => d.s0 === st.s && d.b0 === st.b);
        t.ok(fits.length > 0, 'something always fits');
        if (T.add({ id: ride.id, piece: rng.pick(fits).id }).ok) built++;
      }
      const rt = T.rt(ride);
      for (let i = 1; i < rt.n; i++) {
        const dx = (rt.X[i] - rt.X[i - 1]) * 4, dy = (rt.Y[i] - rt.Y[i - 1]) * 4, dz = (rt.Z[i] - rt.Z[i - 1]) * 0.8, ds = rt.S[i] - rt.S[i - 1];
        t.near(Math.hypot(dx, dy, dz), ds, 1e-6, 'arc length matches the samples');
        t.ok(ds > 0 && ds < 1.2, 'no gap at sample ' + i);
        t.ok(rt.TX[i] * rt.TX[i - 1] + rt.TY[i] * rt.TY[i - 1] + rt.TZ[i] * rt.TZ[i - 1] > 0.75, 'no kink at sample ' + i);
        t.ok(rt.UX[i] * rt.UX[i - 1] + rt.UY[i] * rt.UY[i - 1] + rt.UZ[i] * rt.UZ[i - 1] > 0.6, 'no flip of the up vector at sample ' + i);
      }
      // the layout ends where the pose chain says
      const e = rt.end, d = e.d;
      t.near(rt.X[rt.n - 1], e.x + 0.5 - 0.5 * G.DX[d], 1e-6); t.near(rt.Y[rt.n - 1], e.y + 0.5 - 0.5 * G.DY[d], 1e-6); t.near(rt.Z[rt.n - 1], e.z, 1e-6);
      // every piece has its elements on the map, and removing everything leaves none
      t.eq(R.at(rt.P[0].x, rt.P[0].y), ride);
    }
    t.ok(built > 60, 'random chains were built: ' + built);
    for (const ride of R.list().slice()) while (R.get(ride.id)) t.ok(T.remove({ id: ride.id }).ok);
    let left = 0;
    M.forEachElement((el) => { if (el.t === 'track') left++; });
    t.eq(left, 0, 'no track elements left behind');
  }

  // ------------------------------------------------- pricing, refunds, rules
  {
    newGame({});
    const cash0 = G.finance.cash(), type = R.type('pocketCoaster');
    t.eq(T.start({ type: 'loopCoaster', x: 20, y: 20, dir: 1 }).err, 'ride.err.locked', 'research gates the type');
    const pv = T.start({ type: 'pocketCoaster', x: 20, y: 20, dir: 1 }, { test: true });
    t.ok(pv.ok && pv.cost === T.priceOf(type, T.piece('stn'), 0, 0)); t.eq(G.finance.cash(), cash0, 'test mode is free');
    const s = T.start({ type: 'pocketCoaster', x: 20, y: 20, dir: 1 }), ride = R.get(s.id);
    t.eq(G.finance.cash(), cash0 - s.cost);
    t.eq(ride.kind, 'tracked'); t.eq(ride.cost, s.cost); t.eq(ride.z, M.maxZ(20, 20));
    const add = (piece, o) => T.add(Object.assign({ id: ride.id, piece }, o || {}));
    t.ok(add('stn').ok); t.ok(add('stn').ok);
    t.deepEq([ride.x, ride.y, ride.w, ride.h], [20, 20, 3, 1], 'the ride rectangle bounds the station');
    t.eq(R.hutSpots(ride, 'entrance').length, 6, 'huts go beside the platforms');
    // chain lift costs more; supports are charged per zu of height
    const flat = T.priceOf(type, T.piece('s0u'), 0, 0), up = add('s0u', { chain: true });
    t.eq(up.cost, T.priceOf(type, T.piece('s0u'), 1, 0)); t.ok(up.cost > flat);
    const hi = add('suu', { chain: true });
    t.eq(hi.cost, T.priceOf(type, T.piece('suu'), 1, 0) + 1 * type.supCost, 'one zu of support under the second slope');
    t.eq(ride.cost, cash0 - G.finance.cash(), 'the ride cost follows the ledger');
    // family rules and joins
    t.eq(add('suU').err, 'track.err.slope'); t.eq(add('s00').err, 'track.err.slopeJoin');
    t.ok(add('su0').ok);
    t.eq(add('b0l').err, 'track.err.bank'); t.eq(add('loop').err, 'track.err.special'); t.eq(add('tr1').err, 'track.err.radius');
    t.eq(add('s0d', { chain: true }).err, 'track.err.chainHere');
    t.eq(T.start({ type: 'miniRailway', x: 5, y: 5, dir: 0 }).ok, true);
    t.eq(T.add({ id: R.list()[1].id, piece: 's00', chain: true }).err, 'track.err.chain');
    // terrain, ownership, obstruction, height
    // (land over the rails: the piece would run in a tunnel or a cutting, see rides-visual.test.mjs)
    t.ok(M.raiseTile(26, 20, 4, {}).ok);
    const under = T.add({ id: ride.id, piece: 's00' }, { test: true });
    t.ok(under.ok && under.ug === T.TUNNEL && under.cost > T.priceOf(type, T.piece('s00'), 0, 0), 'a tunnel costs more than the piece');
    t.ok(M.raiseTile(26, 20, -4, {}).ok);
    M.setOwnership(26, 20, G.C.OWN_NONE);
    t.eq(add('s00').err, 'err.notOwned');
    M.setOwnership(26, 20, G.C.OWN_OWNED);
    const blocker = M.addElement(26, 20, { t: 'track', z: ride.z + 5, top: ride.z + 9, id: -1 });
    t.eq(add('s00').err, 'err.obstructed', 'occupancy through the map API');
    M.removeElement(26, 20, blocker);
    t.ok(add('s00').ok);
    for (let i = 0; i < 9; i++) add(i === 0 ? 's0u' : 'suu');
    t.eq(add('suu').err, 'track.err.height', 'height limit of the type');
    // removal: ends only, refund of what was paid, flags
    t.eq(T.remove({ id: ride.id, k: ride.tk.ps[3].k }).err, 'track.err.middle');
    const before = G.finance.cash(), last = ride.tk.ps[ride.tk.ps.length - 1];
    const rm = T.remove({ id: ride.id });
    t.eq(rm.cost, -last.c); t.eq(G.finance.cash(), before + last.c);
    const ck = ride.tk.ps[3], c0 = G.finance.cash();
    t.ok(T.setChain({ id: ride.id, k: ck.k, on: false }).ok); t.eq(ck.f, 0); t.ok(G.finance.cash() > c0, 'chain refund');
    t.ok(T.setChain({ id: ride.id, k: ck.k, on: true }).ok); t.eq(G.finance.cash(), c0);
    // building at the head, cursor end -1
    const head = T.add({ id: ride.id, piece: 'brk', end: -1 });
    t.ok(head.ok); t.eq(ride.tk.ps[0].p, 'brk'); t.deepEq([ride.tk.o.x, ride.tk.o.y], [19, 20]);
    t.eq(T.add({ id: ride.id, piece: 'sd0', end: -1 }).ok, true, 'a piece that ends level joins the head');
    t.eq(T.add({ id: ride.id, piece: 's00', end: -1 }).err, 'track.err.slopeJoin');
    // everything can be taken apart again for the money that is left in it
    R.demolish({ id: R.list()[1].id });
    while (R.get(ride.id)) t.ok(T.remove({ id: ride.id }).ok);
    t.eq(G.finance.cash(), cash0, 'all money back');
    t.eq(R.list().length, 0);
  }

  // ------------------------------------------------- selector mapping
  {
    const st = { s: 0, b: 0 };
    t.eq(T.pick({ dir: 's', slope: 0, bank: 0 }, st), 's00');
    t.eq(T.pick({ dir: 's', slope: 6, bank: 0 }, st), 's0u', 'one slope level per piece');
    t.eq(T.pick({ dir: 's', slope: 6, bank: 0 }, { s: 2, b: 0 }), 'suU');
    t.eq(T.pick({ dir: 'l2', slope: 0, bank: 0 }, st), 'tl2'); t.eq(T.pick({ dir: 'r3', slope: 0, bank: 1 }, { s: 0, b: 1 }), 'Tr3');
    t.eq(T.pick({ dir: 'r2', slope: 2, bank: 0 }, { s: 2, b: 0 }), 'hr2u'); t.eq(T.pick({ dir: 'xl' }, st), 'xl');
    t.eq(T.pick({ dir: 's', slope: 0, bank: -1 }, st), 'b0l'); t.eq(T.pick({ special: 'loop' }, st), 'loop');
    // at the head everything is meant as the builder sees it, looking away from the track
    t.eq(T.pick({ dir: 'l2', slope: 0, bank: 0 }, st, true), 'tr2');
    t.eq(T.pick({ dir: 's', slope: 2, bank: 0 }, st, true), 'sd0');
    t.eq(T.pick({ dir: 's', slope: 2, bank: 0 }, { s: -2, b: 0 }, true), 'sdd');
    for (const d of T.pieces()) t.ok(T.parse(d.id + '*2').length === 2);
    t.deepEq(T.parse('stn*2 suu+'), [{ p: 'stn', f: 0 }, { p: 'stn', f: 0 }, { p: 'suu', f: 1 }]);
  }

  // ------------------------------------------------- closing a circuit, editing it, save and load
  {
    newGame({ noMoney: true });
    const s = T.start({ type: 'miniRailway', x: 20, y: 30, dir: 1 }), ride = R.get(s.id);
    const seq = T.parse('stn s00*3 tr2 tr2 s00*5 tr2 tr2');
    for (let i = 0; i < seq.length; i++) {
      t.eq(ride.tk.closed, false);
      const r = T.add({ id: ride.id, piece: seq[i].p });
      t.ok(r.ok, 'piece ' + i + ' ' + r.err);
      t.eq(r.closed, i === seq.length - 1, 'closed exactly with the last piece');
    }
    t.eq(T.add({ id: ride.id, piece: 's00' }).err, 'track.err.closed');
    t.eq(R.canOpen(ride), 'ride.err.noEntrance');
    const spots = R.hutSpots(ride, 'entrance');
    t.ok(R.placeHut({ id: ride.id, role: 'entrance', x: spots[0].x, y: spots[0].y }).ok);
    t.ok(R.placeHut({ id: ride.id, role: 'exit', x: spots[2].x, y: spots[2].y }).ok);
    t.eq(R.canOpen(ride), null);
    t.ok(R.setStatus({ id: ride.id, status: 'testing' }).ok);
    t.eq(T.remove({ id: ride.id }).err, 'track.err.mustClose');
    t.ok(R.setStatus({ id: ride.id, status: 'closed' }).ok);
    // any piece of a circuit can be taken out: the circuit opens there
    const n = ride.tk.ps.length, mid = ride.tk.ps[6];
    t.ok(T.remove({ id: ride.id, k: mid.k }).ok);
    t.eq(ride.tk.closed, false); t.eq(ride.tk.ps.length, n - 1);
    t.ok(!ride.tk.ps.some((p) => p.k === mid.k));
    t.ok(T.add({ id: ride.id, piece: mid.p }).closed, 'and closes again with the same piece');
    t.eq(ride.tk.ps[0].p, 'stn', 'a circuit starts at its station');
    // removing a station piece takes the hut beside it along
    t.ok(ride.entrance);
    t.ok(T.remove({ id: ride.id, k: ride.tk.ps[0].k }).ok);
    t.eq(ride.entrance, null, 'the entrance lost its platform');
    t.ok(T.add({ id: ride.id, piece: 'stn', end: -1 }).closed);
    // save / load keeps the track and rebuilds the layout
    const L = T.rt(ride).L, text = G.save.serialize();
    t.ok(G.save.load(text).ok);
    const r2 = R.get(ride.id);
    t.ok(r2 && r2 !== ride); t.near(T.rt(r2).L, L, 1e-9); t.eq(T.rt(r2).closed, true);
    t.ok(M.findElement(r2.x, r2.y, 'track'));
    t.ok(R.demolish({ id: r2.id }).ok);
    let left = 0;
    M.forEachElement((el) => { if (el.t === 'track' || el.t === 'ride.hut') left++; });
    t.eq(left, 0, 'demolition removes track and huts');
  }

  // ------------------------------------------------- the corkscrew (a helix) and the in-line twist
  // g along a piece between two level straights, entered at v km/h: [lowest vertical, highest vertical, highest lateral]
  const gOf = (piece, kmh, type) => {
    newGame({ noMoney: true });
    const s = T.start({ type: type || 'loopCoaster', x: 30, y: 30, dir: 1, z: M.maxZ(30, 30) + 16 }, U);
    for (const p of ['s00'].concat(piece.split(' '), ['s00', 's00'])) { const a = T.add({ id: s.id, piece: p }, U); if (!a.ok) throw new Error(piece + ': ' + p + ' ' + a.err); }
    const rt = T.rt(R.get(s.id)), v0 = kmh / 3.6, z0 = rt.Z[0], out = [9, -9, 0];
    for (let i = 0; i < rt.n; i++) {
      const v2 = v0 * v0 - 2 * 9.81 * (rt.Z[i] - z0) * 0.8;
      if (v2 <= 0) return null;                    // it does not get over
      const gv = (v2 * rt.KU[i] + 9.81 * rt.UZ[i]) / 9.81, gl = Math.abs((v2 * rt.KR[i] + 9.81 * rt.RZ[i]) / 9.81);
      out[0] = Math.min(out[0], gv); out[1] = Math.max(out[1], gv); out[2] = Math.max(out[2], gl);
    }
    return out;
  };
  {
    const L = T.piece('scl'), Rr = T.piece('scr'), loopType = R.type('loopCoaster');
    t.eq(L.special, 'screw'); t.eq(L.inv, 1); t.deepEq(L.ex, [5, -3]); t.deepEq(Rr.ex, [5, 3]); t.eq(L.turn, 0); t.eq(L.dz, 0);
    // the two hands mirror each other, and the riders are upside down at the top
    for (let i = 0; i < L.pts.length; i++) { t.near(L.pts[i].r, -Rr.pts[i].r, 1e-9); t.near(L.pts[i].z, Rr.pts[i].z, 1e-9); t.near(L.pts[i].uz, Rr.pts[i].uz, 1e-9); }
    const top = L.pts.reduce((a, b) => (b.z > a.z ? b : a));
    t.ok(top.uz < -0.9 && top.z * 0.8 > 5.5 && top.z * 0.8 < 6.5, 'upside down at the top, 6 m up: ' + top.z * 0.8);
    t.eq(T.allowed(loopType, L, 0), null); t.eq(T.allowed(loopType, Rr, 0), null); t.eq(T.allowed(loopType, T.piece('cork'), 0), null, 'the twist of old saves is still a piece of the type');
    t.eq(T.allowed(R.type('steelCoaster'), L, 0), 'track.err.special');
    // sane over the band its tooltip names, and at the speed the loop designs bring to it
    for (const v of [50, 57, 65]) {
      const g = gOf('scl', v), h = gOf('scr', v);
      t.ok(g && g[0] > 0.3 && g[1] < 4.1 && g[2] < 0.5, 'corkscrew at ' + v + ' km/h: ' + g.map((x) => x.toFixed(2)));
      t.near(g[1], h[1], 0.02, 'the same to either side'); t.near(g[2], h[2], 0.02);
    }
    t.ok(gOf('scl', 40)[0] < 0, 'too slow and the riders hang in the harness');
    const tw = gOf('cork', 60);
    t.ok(tw[1] < 2.2 && tw[2] < 1.3, 'the twist is gentle: ' + tw.map((x) => x.toFixed(2)));
    // nothing fits inside the helix: its tiles take the whole column from the entry height
    t.ok(L.tiles.every((x) => x.zb === 0) && L.tiles.length === 8, 'eight solid tiles');
    // a layout with a loop and a corkscrew runs, and rates like a looping coaster
    newGame({ noMoney: true });
    const r = T.placeDesign({ design: { type: 'loopCoaster', pieces: 'stn*4 s00 s0u+ suU+ sUU+*3 sUu+ su0+ s0d sd0 tl3 tl3 s0d sdD sDD*2 sDd sd0 loop scr brk s0d sdd sd0 tl3 s00*3 tl3 brk*4' }, x: 30, y: 40, dir: 1 }, U);
    t.ok(r.ok, 'placed: ' + r.err);
    const ride = R.get(r.id), run = G.trains.testRun(ride, 9000), m = ride.tk.meas, q = ride.ratings;
    t.ok(run.ok && m.inv === 2, 'a lap through loop and corkscrew: ' + ride.tk.fail);
    t.ok(m.gp < 5 && m.gn > -0.5 && m.gl < 1.3, 'g ' + [m.gp, m.gn, m.gl]);
    t.ok(q.excitement > 7 && q.excitement < 9.5 && q.intensity > 6.5 && q.intensity < 9, 'ratings ' + JSON.stringify(q));
  }

  // ------------------------------------------------- banked slopes, steep turns, half loops, brakes on slopes
  {
    const loop = R.type('loopCoaster'), steel = R.type('steelCoaster'), wood = R.type('timberCoaster'), mine = R.type('mineTrain'), flume = R.type('logFlume'), pocket = R.type('pocketCoaster');
    // banked slopes: the six bank pieces again on a gentle rise and fall, and slope transitions that keep their bank
    for (const v of ['u', 'd']) for (const c of ['0l', '0r', 'l0', 'r0', 'll', 'rr']) {
      const d = T.piece('B' + v + c), sl = v === 'u' ? 2 : -2;
      t.ok(d && d.s0 === sl && d.s1 === sl && d.dz === sl && d.b0 === { 0: 0, l: -1, r: 1 }[c[0]] && d.b1 === { 0: 0, l: -1, r: 1 }[c[1]], 'B' + v + c);
      t.eq(T.allowed(steel, d, 0), null); t.eq(T.allowed(flume, d, 0), 'track.err.bank');
    }
    for (const b of ['l', 'r']) for (const c of ['0u', 'u0', '0d', 'd0']) {
      const d = T.piece('S' + b + c);
      t.ok(d && d.b0 === d.b1 && d.b0 === (b === 'l' ? -1 : 1) && Math.abs(d.dz) === 1 && (d.s0 === 0) !== (d.s1 === 0), 'S' + b + c);
    }
    // the banked helix can be reached: turn, slope with the bank kept, helix, and out again
    newGame({ noMoney: true });
    const s = T.start({ type: 'steelCoaster', x: 30, y: 30, dir: 1 }, U), ride = R.get(s.id);
    for (const p of ['s00', 'b0l', 'Tl2', 'Sl0u', 'Bull', 'Hl2u', 'Hl2u', 'Bul0', 'su0', 's0d', 'Bd0r', 'Hr3d', 'Srd0', 'br0']) t.ok(T.add({ id: ride.id, piece: p }, U).ok, p + ' joins');
    t.eq(T.add({ id: ride.id, piece: 'Bull' }, U).err, 'track.err.slopeJoin');
    // steep turns: timber and tubular steel only, steep at both ends, upright at both ends, leaning in between
    for (const id of ['ql2u', 'ql2d', 'qr2u', 'qr2d', 'ql3u', 'ql3d', 'qr3u', 'qr3d']) {
      const d = T.piece(id), up = id[3] === 'u' ? 1 : -1, sg = id[1] === 'l' ? -1 : 1;
      t.ok(d && d.steep && d.group === 'turn' && d.turn === sg && d.s0 === 6 * up && d.s1 === 6 * up && d.dz === (id[2] === '2' ? 14 : 24) * up && !d.b0 && !d.b1, id);
      const mid = d.pts[d.pts.length >> 1];
      t.ok(mid.rz * sg * -1 > 0.5, id + ' leans into the turn: ' + mid.rz.toFixed(2));
      t.eq(T.allowed(loop, d, 0), null); t.eq(T.allowed(steel, d, 0), null); t.eq(T.allowed(wood, d, 0), null);
      t.eq(T.allowed(mine, d, 0), 'track.err.special', 'not for the mine train'); t.eq(T.allowed(flume, d, 0), 'track.err.special'); t.eq(T.allowed(pocket, d, 0), 'track.err.slope');
    }
    // off a slow crest (the top of a lift) a falling steep turn stays gentle on its riders
    for (const id of ['ql2d', 'qr3d']) {
      newGame({ noMoney: true });
      const q = T.start({ type: 'steelCoaster', x: 30, y: 30, dir: 1, z: M.maxZ(30, 30) + 34 }, U);
      for (const p of ['s00', 's0d', 'sdD', id, 'sDD']) t.ok(T.add({ id: q.id, piece: p }, U).ok, p);
      const rt = T.rt(R.get(q.id)), pi = 4, z0 = rt.Z[0];
      let gl = 0, gp = 0, gn = 9;
      for (let i = 0; i < rt.n; i++) {
        if (rt.PI[i] !== pi) continue;
        const v2 = 9 + 2 * 9.81 * (z0 - rt.Z[i]) * 0.8;      // 3 m/s at the top
        gl = Math.max(gl, Math.abs((v2 * rt.KR[i] + 9.81 * rt.RZ[i]) / 9.81)); gp = Math.max(gp, (v2 * rt.KU[i] + 9.81 * rt.UZ[i]) / 9.81); gn = Math.min(gn, (v2 * rt.KU[i] + 9.81 * rt.UZ[i]) / 9.81);
      }
      t.ok(gl < 1.4 && gp < 2.3 && gn > 0, id + ' off the lift: lateral ' + gl.toFixed(2) + ', vertical ' + gn.toFixed(2) + ' to ' + gp.toFixed(2));
    }
    // half loops: back the way it came, 14 zu up or down, exactly over (under) the entry; the two are one track
    const hu = T.piece('hlu'), hd = T.piece('hld');
    t.eq(hu.special, 'hloop'); t.eq(hu.turn, 2); t.deepEq(hu.ex, [-1, 0]); t.eq(hu.dz, 14); t.eq(hd.dz, -14); t.eq(hu.inv, 1); t.eq(hd.inv, 1);
    t.deepEq(T.exitPose({ x: 10, y: 10, z: 5, d: 0 }, hu), { x: 10, y: 11, z: 19, d: 2 }, 'the exit is the tile before the piece, a level up, heading back');
    t.ok(hu.tiles.every((x) => x.f >= 0 && x.r === 0) && hu.tiles.length === 3, 'three tiles ahead of the entry, none behind it');
    t.near(hu.len, hd.len, 1e-9);
    for (let i = 0; i < hu.pts.length; i++) { const a = hu.pts[i], b = hd.pts[hu.pts.length - 1 - i]; t.near(a.f, b.f, 1e-9); t.near(a.z - 14, b.z, 1e-9); }
    t.ok(hu.pts.some((p) => p.uz < -0.8), 'heads down on the way (the roll has begun before the top: never quite straight down)');
    t.eq(T.allowed(loop, hu, 0), null); t.eq(T.allowed(loop, hd, 0), null); t.eq(T.allowed(steel, hu, 0), 'track.err.special');
    for (const v of [58, 64]) { const g = gOf('hlu', v); t.ok(g && g[0] > -0.4 && g[1] < 4.6 && g[2] < 1.05, 'half loop up at ' + v + ' km/h: ' + g.map((x) => x.toFixed(2))); }
    t.eq(gOf('hlu', 50), null, 'at 50 km/h a train does not get over');
    // a piece goes on after a half loop, over the track that led into it, and the element ranges do not clash
    newGame({ noMoney: true });
    const h = T.start({ type: 'loopCoaster', x: 30, y: 30, dir: 1 }, U);
    for (const p of ['s00', 's00', 'hlu', 's00', 's00', 's00', 'b0r', 'Tr2']) t.ok(T.add({ id: h.id, piece: p }, U).ok, p + ' after the half loop');
    const hr = T.rt(R.get(h.id));
    t.eq(hr.end.z, hr.P[0].z + 14); t.eq(hr.inv, 1);
    for (let i = 1; i < hr.n; i++) t.ok(hr.UX[i] * hr.UX[i - 1] + hr.UY[i] * hr.UY[i - 1] + hr.UZ[i] * hr.UZ[i - 1] > 0.6, 'the up vector turns over smoothly at sample ' + i);
    // brakes on slopes: where the type has brakes, on the slopes it has
    for (const v of ['u', 'd', 'U', 'D']) {
      const d = T.piece('bk' + v), sl = { u: 2, d: -2, U: 6, D: -6 }[v];
      t.ok(d && d.special === 'brake' && d.as === 'brk' && d.s0 === sl && d.s1 === sl && d.dz === sl, 'bk' + v);
      t.eq(T.allowed(steel, d, 0), null); t.eq(T.allowed(flume, d, 0), 'track.err.special', 'the flume has no brakes');
      t.eq(T.allowed(pocket, d, 0), Math.abs(sl) > 2 ? 'track.err.slope' : null);
    }
    // the window's selectors: brakes follow the slope, a turn on steep track is the steep turn, banking keeps to gentle slopes
    const P = (sel, st, back) => T.pick(Object.assign({ dir: 's', slope: 0, bank: 0, special: null }, sel), st, back);
    t.eq(P({ special: 'brk' }, { s: 0, b: 0 }), 'brk'); t.eq(P({ special: 'brk' }, { s: -2, b: 0 }), 'bkd'); t.eq(P({ special: 'brk' }, { s: 6, b: 0 }), 'bkU');
    t.eq(P({ special: 'brk' }, { s: 2, b: 0 }, true), 'bku', 'at the head the track before a rise also rises');
    t.eq(P({ dir: 'l2', slope: -6 }, { s: -6, b: 0 }), 'ql2d'); t.eq(P({ dir: 'r3', slope: 6 }, { s: 6, b: 0 }), 'qr3u'); t.eq(P({ dir: 'l2', slope: 0 }, { s: -6, b: 0 }), 'ql2d');
    t.eq(P({ dir: 'l2', slope: -2 }, { s: -2, b: 0 }), 'hl2d', 'gentle slopes keep their helix');
    t.eq(P({ bank: -1 }, { s: 0, b: 0 }), 'b0l'); t.eq(P({ bank: -1, slope: 2 }, { s: 2, b: 0 }), 'Bu0l'); t.eq(P({ bank: -1, slope: 2 }, { s: 2, b: -1 }), 'Bull'); t.eq(P({ bank: 0, slope: -2 }, { s: -2, b: 1 }), 'Bdr0');
    t.eq(P({ bank: -1, slope: 2 }, { s: 0, b: -1 }), 'Sl0u'); t.eq(P({ bank: 1, slope: 0 }, { s: -2, b: 1 }), 'Srd0');
    t.eq(P({ bank: -1, slope: 2 }, { s: 0, b: 0 }), 'b0l', 'bank first, then the slope');
    t.eq(T.piece(P({ bank: 1, slope: 6 }, { s: 6, b: 0 })), null, 'no banking on steep track: there is no such piece');
    // (at the head the same selection names the piece that leads into the track: it exists too)
    t.ok(T.piece(P({ bank: -1, slope: 2 }, { s: -2, b: 1 }, true)), 'a banked slope at the head exists');
  }

  // ------------------------------------------------- hut spots the circuit shuts in
  {
    newGame({ noMoney: true });
    // an oval on the ground: the spots on the inside of the station cannot be reached by a path
    const s = T.start({ type: 'miniRailway', x: 30, y: 30, dir: 1 }, U), ride = R.get(s.id);
    for (const q of T.parse('stn*3 s00*5 tr3 tr3 s00*8 tr3 tr3').slice(1)) t.ok(T.add({ id: ride.id, piece: q.p }, U).ok);
    t.ok(ride.tk.closed);
    const spots = T.hutSpots(ride), ins = spots.filter((p) => p.inside), out = spots.filter((p) => !p.inside);
    t.eq(spots.length, 6); t.eq(ins.length, 3, 'three spots lie inside the oval'); t.eq(out.length, 3);
    t.ok(ins.every((p) => p.side === 1) && out.every((p) => p.side === -1), 'the inside is to the right of a right-hand oval');
    t.deepEq(spots.slice(0, 3), out, 'the spots that can be reached come first');
    t.ok(R.placeHut({ id: ride.id, role: 'entrance', x: ins[0].x, y: ins[0].y }).ok, 'an inside spot may still be taken (a bridge reaches it)');
    // a design taken from a ride without huts gets spots that can be reached
    t.ok(R.removeHut({ id: ride.id, role: 'entrance' }).ok);
    const ds = T.describe(ride).design;
    t.deepEq([ds.entrance[1], ds.exit[1]], [-1, -1], 'the design has its huts on the outside');
    // the same oval eight zu up: its track is over the heads of a path on the ground, but the huts stand at
    // the station's level, and nothing at that level crosses the rails
    const s2 = T.start({ type: 'miniRailway', x: 30, y: 50, dir: 1, z: M.maxZ(30, 50) + 8 }, U), high = R.get(s2.id);
    for (const q of T.parse('stn*3 s00*5 tr3 tr3 s00*8 tr3 tr3').slice(1)) t.ok(T.add({ id: high.id, piece: q.p }, U).ok);
    t.eq(T.hutSpots(high).filter((p) => p.inside).length, 3);
    // an open track shuts nothing in; nor does a circuit whose far side passes high over the paths
    const s3 = T.start({ type: 'pocketCoaster', x: 8, y: 8, dir: 1 }, U), open = R.get(s3.id);
    for (const p of ['stn', 's00', 'tr2']) t.ok(T.add({ id: open.id, piece: p }, U).ok);
    t.eq(T.hutSpots(open).filter((p) => p.inside).length, 0);
    for (const dsn of T.designs()) {
      newGame({ noMoney: true });
      const r = T.placeDesign({ design: dsn.id, x: 30, y: 30, dir: 1 }, U), rd = R.get(r.id), sp = T.hutSpots(rd);
      for (const role of ['entrance', 'exit']) {
        const h = rd[role], me = sp.filter((p) => p.x === h.x && p.y === h.y)[0];
        t.ok(me && !me.inside, dsn.id + ': the ' + role + ' of the built-in design can be reached');
      }
    }
  }

  // ------------------------------------------------- designs place whole
  {
    newGame({ noMoney: true });
    for (const ds of T.designs()) {
      t.ok(G.i18n.has(ds.nameKey), 'name of ' + ds.id);
      const pv = T.placeDesign({ design: ds.id, x: 30, y: 30, dir: 2 }, { test: true, unlocked: true });
      t.ok(pv.ok && pv.cost > 0 && pv.parts.length >= ds.list.length, ds.id + ' ' + pv.err);
      for (let dir = 0; dir < 4; dir++) {
        const r = T.placeDesign({ design: ds.id, x: 30, y: 30, dir }, U);
        t.ok(r.ok, ds.id + ' dir ' + dir + ' ' + r.err);
        const ride = R.get(r.id);
        // (a shuttle's layout is open: it needs no circuit)
        t.ok(ride.tk.closed === !R.type(ds.type).shuttle && ride.entrance && ride.exit, ds.id + ' is complete with huts');
        t.eq(R.canOpen(ride), null);
        t.eq(T.placeDesign({ design: ds.id, x: 30, y: 30, dir }, U).err, 'err.obstructed');
        t.ok(R.demolish({ id: ride.id }).ok);
      }
    }
    t.ok(T.designs('loopCoaster').length >= 1 && T.designs().length >= 3);
    t.eq(T.placeDesign({ design: 'firstLoop', x: 1, y: 1, dir: 3 }, U).err, 'err.offMap');
  }
}
