// 49-tracktypes-more.ui.js -- presentation of the tracked ride types of
// 49-tracktypes-more.js: their car shapes and station looks, registered
// through T.ui.defineShape / T.ui.defineStation (contract "Car shapes and
// stations", docs/fusion/PLAN.md 3.0). Parts and their meaning: the comment
// above the car shapes in 46-track.ui.js.
(function () {
  'use strict';
  var G = globalThis.G, T = G.track, U = T.ui, V = U.variant, K = U.CAR;

  // The stand-up car: a low tub on the looping coaster's chassis; two rows of two who stand on its floor,
  // each in a shoulder harness ('s'), a lamp on the nose of the first car.
  U.defineShape('standup', (function () {
    var tub = [-1.02, 0.2, 0.98, 0.2, 1.06, 0.36, 0.8, 0.46, -1.02, 0.46];
    var mid = [['box', 0, -0.85, 0.85, -0.36, 0.36, 0.04, 0.2, K.DK], ['wh', 0, -0.6, 0.5, 0.13, 0.17], ['wh', 0, 0.6, 0.5, 0.13, 0.17],
      ['pa', 1, tub, -0.6, 0.6, 1], ['band', 1, tub[0] + 0.06, tub[2] - 0.1, 0.26, 0.34, 0.605, 'T'],
      ['box', 1, 0.3, 0.42, -0.5, 0.5, 0.46, 1.02, K.DK], ['box', 1, -0.58, -0.46, -0.5, 0.5, 0.46, 1.02, K.DK],
      ['row', 2, 0.42, [-0.28, 0.28], 0, 0.98, 's'], ['row', 2, -0.46, [-0.28, 0.28], 2, 0.98, 's']];
    var nose = [['pa', 1, [1, 0.2, 1.58, 0.21, 1.6, 0.32, 1.02, 0.5], -0.46, 0.46, 0.86], ['dot', 2, 1.6, 0, 0.3, 1.5, K.LAMP]];
    return { seats: 4, arms: 1, lod: [-1, 1, -0.6, 0.6, 0.1, 1.5], mid: V(mid), first: V(mid.concat(nose)) };
  })());

  // The ghost train's car: a low tub with a tall curved back, a pale face with glowing eyes on its nose, two
  // side by side under a lap bar.
  U.defineShape('ghost', (function () {
    var tub = [-0.86, 0.16, 0.72, 0.16, 0.86, 0.5, -0.86, 0.5];
    var solo = [['box', 0, -0.8, 0.8, -0.4, 0.4, 0.04, 0.18, K.DK], ['wh', 0, -0.52, 0.46, 0.12, 0.14], ['wh', 0, 0.52, 0.46, 0.12, 0.14],
      ['pa', 1, tub, -0.58, 0.58, 1], ['pa', 1, [-0.98, 0.16, -0.74, 0.16, -0.62, 1.18, -0.92, 1.3], -0.58, 0.58, 0.8],
      ['band', 1, -0.8, 0.7, 0.3, 0.38, 0.585, 'T'],
      ['pa', 1, [0.72, 0.16, 1.08, 0.24, 1.1, 0.78, 0.86, 0.86, 0.74, 0.5], -0.46, 0.46, '#e9e4d4'],
      ['dot', 2, 1.1, -0.18, 0.62, 1.4, '#c6ff7a'], ['dot', 2, 1.1, 0.18, 0.62, 1.4, '#c6ff7a'],
      ['row', 2, -0.16, [-0.27, 0.27], 0, 0.42, 'l']];
    return { seats: 2, arms: 1, lod: [-0.98, 1.1, -0.58, 0.58, 0.1, 1.2], mid: V(solo), first: V(solo) };
  })());
  // Its station: a dark house with a steep roof over the platforms.
  U.defineStation('house', { roof: 'gable', L: 1.7, he: 2.9, hc: 4.1, post: 1.5, rail: 'picket', deck: 'wood', brace: 1, lines: 2,
    colors: function (col) { return [col[0], col[2], col[0], col[2]]; } });

  // Its track runs through the rest of the house, drawn cut away: a dark plank floor under the rails, the far
  // wall full height with boarded windows, eyes that glow in the dark and cobwebs in its corner; the frame of
  // the roof (posts, rafters and the ridge beam) over the cars, and on the near side only the foot of the wall,
  // so that the cars and their riders can be seen. Colours: c0 the floor, c2 the walls and the timber.
  // Everything is fixed per piece and tile (the drawing is a cached sprite): what is placed where comes from
  // the sample index along the piece.
  var HW = 1.05, WALL = 1.75, EAVE = 1.95, RIDGE = 2.75, FOOT = 0.62;
  var X = G.gfx, SLEEPER = '#3c3029', RAIL = '#5b5e6a', EYES = '#c6ff7a', WEB = 'rgba(236,236,244,0.75)';
  function quad(k, i, lat, u0, u1, fill) {
    var p0 = k.P(i, lat, u0, [0, 0]), p1 = k.P(i + 1, lat, u0, [0, 0]), p2 = k.P(i + 1, lat, u1, [0, 0]), p3 = k.P(i, lat, u1, [0, 0]), c = k.c;
    c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); c.lineTo(p3[0], p3[1]); c.closePath();
    c.fillStyle = fill; c.fill();
    return [p0, p1, p2, p3];
  }
  function hauntBack(k) {
    var c0 = k.col[0], c2 = k.col[2], board = X.shade(c2, 0.36), beam = X.shade(c2, 0.3), far = -k.near * HW, segs = k.segs, a = [0, 0], i, j;
    k.strip(-HW, HW, 0, X.shade(c0, 1.05), X.shade(c0, 1.25));                       // the floor, in planks
    k.ties(-0.72, 0.72, 0.02, SLEEPER, 2.4, 2);
    k.line(-0.42, 0.08, RAIL, 1.4); k.line(0.42, 0.08, RAIL, 1.4);
    k.band(far, 0, WALL, X.shade(c2, 0.5));                                           // the far wall, its inside
    k.line(far, 0.6, board, 0.7); k.line(far, 1.2, board, 0.7);
    k.line(far, WALL, X.shade(c2, 0.8), 1.8);
    k.posts(far, 0, EAVE, beam, 1.8, 4);
    for (j = 0; j < segs.length; j++) {
      i = segs[j];
      if (i % 8 === 2) {
        // a boarded window: a pale pane behind two crossed boards
        var q = quad(k, i, far, 0.75, 1.4, '#4c5a6a'), c = k.c;
        c.beginPath(); c.moveTo(q[0][0], q[0][1]); c.lineTo(q[2][0], q[2][1]); c.moveTo(q[1][0], q[1][1]); c.lineTo(q[3][0], q[3][1]);
        c.strokeStyle = '#8a6a4a'; c.lineWidth = 1.2; c.stroke();
      } else if (i % 8 === 6) {
        // eyes in the dark
        k.P(i, far, 1.05, a);
        k.c.fillStyle = EYES;
        k.c.beginPath(); k.c.arc(a[0] - 1.4, a[1], 0.9, 0, 6.3); k.c.arc(a[0] + 1.4, a[1], 0.9, 0, 6.3); k.c.fill();
      }
      if (i % 12 === 0) {
        // a cobweb in the corner of wall and rafter
        k.seg(i, far, EAVE - 0.5, far * 0.62, EAVE + 0.3, WEB, 0.5);
        k.seg(i, far, EAVE - 0.25, far * 0.8, EAVE + 0.16, WEB, 0.5);
        k.seg(i, far, EAVE, far * 0.75, EAVE - 0.05, WEB, 0.5);
      }
      if (i % 4 === 0) k.seg(i, far, EAVE, 0, RIDGE, beam, 1.6);                      // the far rafter
    }
  }
  function hauntFront(k) {
    var c2 = k.col[2], near = k.near * HW, segs = k.segs, beam = X.shade(c2, 0.3), i, j, s = [0, 0];
    k.band(near, 0, FOOT, X.shade(c2, 0.72));                                         // the foot of the near wall
    k.line(near, FOOT, X.shade(c2, 0.95), 1.8);
    k.posts(near, 0, EAVE, beam, 1.8, 4);
    for (j = 0; j < segs.length; j++) {
      i = segs[j];
      if (i % 4 === 0) k.seg(i, near, EAVE, 0, RIDGE, beam, 1.6);                     // the near rafter
      if (i % 12 === 6) {
        // a spider on its thread from the ridge
        k.seg(i, 0, RIDGE, 0, RIDGE - 0.7, WEB, 0.5);
        k.P(i, 0, RIDGE - 0.72, s);
        k.c.fillStyle = '#1b1820'; k.c.beginPath(); k.c.arc(s[0], s[1], 1.3, 0, 6.3); k.c.fill();
      }
    }
    k.line(0, RIDGE, beam, 2);                                                         // the ridge beam
  }
  T.ui.defineFamily('haunt', { base: 'rail', lat: HW + 0.1, up: RIDGE + 0.2, draw: hauntBack, front: hauntFront });
  T.ui.useFamily('ghostTrain', 'haunt');

  // The inverted coaster's car hangs from its bogie on the rail, 2.4 m above the riders (hangDepth 3 zu): the
  // bogie with its wheels, a hanger down to a frame over the seats, four seats abreast whose riders sit in
  // shoulder harnesses with their legs dangling ('v'). c = 0 is the riders' feet, where the track's
  // centreline runs.
  U.defineShape('inverter', (function () {
    var mid = [['box', 0, -0.72, 0.72, -0.3, 0.3, 2.16, 2.36, K.DK], ['wh', 0, -0.48, 0.38, 2.42, 0.13], ['wh', 0, 0.48, 0.38, 2.42, 0.13],
      ['box', 1, -0.1, 0.1, -0.09, 0.09, 1.6, 2.18, K.STEEL], ['box', 1, -0.42, 0.12, -0.98, 0.98, 1.5, 1.62, 1],
      ['box', 1, -0.46, -0.34, -0.96, -0.56, 0.52, 1.5, 1], ['box', 1, -0.46, -0.34, -0.46, -0.06, 0.52, 1.5, 1],
      ['box', 1, -0.46, -0.34, 0.06, 0.46, 0.52, 1.5, 1], ['box', 1, -0.46, -0.34, 0.56, 0.96, 0.52, 1.5, 1],
      ['tq', 1, -0.34, 0.12, -0.96, 0.96, 0.5, 'T'],
      ['row', 2, -0.12, [-0.75, -0.25, 0.25, 0.75], 0, 0.62, 'v']];
    var nose = [['pa', 1, [0.5, 1.5, 1.08, 1.56, 1.02, 1.7, 0.5, 1.68], -0.6, 0.6, 0.86], ['dot', 2, 1.06, 0, 1.6, 1.5, K.LAMP]];
    return { seats: 4, arms: 1, lod: [-0.6, 0.6, -1, 1, 0.3, 2.3], mid: V(mid), first: V(mid.concat(nose)) };
  })());
  // The suspended coaster's car: a gondola for two under a little roof, hung on an arm from its bogie; the
  // whole car swings about the rail (46-track.ui.js turns it by the train's angle).
  U.defineShape('swinger', (function () {
    var hull = [-0.62, 0.12, 0.62, 0.12, 0.74, 0.34, 0.74, 0.86, -0.74, 0.86, -0.74, 0.34];
    var mid = [['box', 0, -0.62, 0.62, -0.28, 0.28, 2.16, 2.36, K.DK], ['wh', 0, -0.42, 0.36, 2.42, 0.12], ['wh', 0, 0.42, 0.36, 2.42, 0.12],
      ['box', 1, -0.08, 0.08, -0.08, 0.08, 1.55, 2.18, K.STEEL], ['box', 3, -0.82, 0.82, -0.7, 0.7, 1.5, 1.6, 'T'],
      ['box', 1, -0.66, -0.56, -0.06, 0.06, 0.86, 1.52, K.STEEL], ['box', 1, 0.56, 0.66, -0.06, 0.06, 0.86, 1.52, K.STEEL],
      ['pb', 1, hull, -0.78, 0.78, 1], ['band', 1, -0.78, 0.78, 0.5, 0.62, 0.745, 'T'],
      ['row', 2, -0.05, [-0.3, 0.3], 0, 0.5, 'l']];
    var nose = [['dot', 2, 0.8, 0, 0.5, 1.5, K.LAMP]];
    return { seats: 2, arms: 1, lod: [-0.8, 0.8, -0.74, 0.74, 0.1, 2.3], mid: V(mid), first: V(mid.concat(nose)) };
  })());
  // The chairlift's chair: a grip on the cable, a hanger down to a bench for two with a back and a safety bar
  // (it sways with the chair's swing like the swinging coaster's gondola).
  U.defineShape('chair', (function () {
    var solo = [['box', 0, -0.2, 0.2, -0.1, 0.1, 2.3, 2.46, K.DK], ['box', 1, -0.05, 0.05, -0.05, 0.05, 1.3, 2.32, K.STEEL],
      ['box', 1, -0.36, -0.28, -0.6, 0.6, 1.24, 1.34, K.STEEL], ['box', 1, -0.36, -0.28, -0.6, -0.5, 0.48, 1.3, K.STEEL], ['box', 1, -0.36, -0.28, 0.5, 0.6, 0.48, 1.3, K.STEEL],
      ['box', 1, -0.3, 0.28, -0.6, 0.6, 0.4, 0.5, 1], ['box', 1, -0.36, -0.26, -0.6, 0.6, 0.5, 1.02, 1],
      ['box', 1, 0.2, 0.3, -0.5, 0.5, 0.1, 0.16, K.STEEL],
      ['row', 2, -0.02, [-0.28, 0.28], 0, 0.5, 'l']];
    return { seats: 2, arms: 0, lod: [-0.36, 0.3, -0.6, 0.6, 0.4, 2.4], mid: V(solo), first: V(solo) };
  })());
  // The station of the hanging coasters: a tall shed whose roof clears the rail over the platforms.
  U.defineStation('hangar', { roof: 'wing', L: 1.95, he: 3.75, hc: 3.4, post: 1.55, rail: 'bar', deck: 'stone' });
})();
