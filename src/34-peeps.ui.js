// 34-peeps.ui.js -- the person sprite kit (G.peepGfx): procedural little
// people for guests and staff, built from a look code (G.peepLook), a pose,
// an animation frame and a facing. Also draws the demo walkers of
// G.debug.walkers(). UI LAYER.
//
//   G.peepGfx.add(view, look, pose, frame, dir, x, y, z, kind, id)   the fast path for providers
//   G.peepGfx.sprite(view, look, pose, frame, dir) -> sprite          one whole-figure sprite (portraits)
//   G.peepGfx.draw(ctx, look, pose, frame, vd)                        draw onto any 2D context (origin = feet)
//   G.peepGfx.walkFrame(w, salt) / frame(pose, t, rate)               animation helpers
//
// Keeping the sprite cache bounded: at zoom 1 and 2 a person is three small
// sprites (legs, torso with arms and tools, head) plus an overlay for a held
// item. Each part depends on a few palette indices only, so the number of
// sprites is bounded by the palettes (about 3000 small ones per zoom level
// at the very most), not by the number of different guests. Zoom 0.5 uses
// one simplified sprite from a reduced palette, zoom 0.25 one tiny sprite
// per shirt or uniform colour. add() culls before it asks for a sprite, so
// people off screen cost nothing.
(function () {
  'use strict';
  var G = globalThis.G, R = G.render, L = G.peepLook, PO = L.POSE;

  var SHIRT = L.SHIRT_HEX;
  var TROUSERS = ['#3b4a6b', '#5a4632', '#2f3440', '#7a8aa0', '#b9a37c', '#3e6b4a'];
  var SKIN = ['#f7d3b0', '#e5b48a', '#b97d55', '#7d5236'];
  var HAIR = ['#2b2320', '#5a3a22', '#8c5a2b', '#d9b25c', '#b8482e', '#c9c9cf'];
  var HATC = ['#e8483f', '#3f7fe0', '#f6c93a', '#fbfaf5'];
  var ITEMC = ['#e8483f', '#f28a2e', '#f6c93a', '#3fae5a', '#3cc4e8', '#3f7fe0', '#9a55d4', '#ef6aa8'];
  var SHOE = '#2a2c36', SWING = [1, 0, -1, 0];
  var HARD = 4, PEAK = 5;            // staff-only hat shapes
  // Custom staff uniform colours: a staff look with shirt bit 3 set wears UNIFORM[shirt & 7].
  var UNIFORM = ['#d8433b', '#f28a2e', '#e2b322', '#3fae5a', '#3cc4e8', '#9a55d4', '#ef6aa8', '#5b6070'];
  var INK = '#2a2c36';

  // Entertainer costumes by id (G.peepLook.costumeOf, shirt bits 0-3; labels in 55-staff.ui.js).
  // Each entry is the flat look of one costume, exported as G.peepGfx.COSTUMES so an art skin
  // can replace entries (PLAN 4.1, the `peep` part of a skin):
  //   suit     1 animal-style suit (its own head; skin = glove colour), 2 clown (a person's face)
  //   body     suit colour; sleeve / trousers / hand: arm, leg and glove colours (default body)
  //   ears     ear colour of the plain animal head (bear)
  //   head(c, k)   draws the head instead of the plain animal head
  //   torso(c, k)  marks on the front of the torso (drawn over it)
  //   back(c, k)   what sits behind the person (a tail, a backpack): drawn before the body
  //                when he faces the camera, after it when he shows his back
  //   tiny     [body, head] colours of the far-away sprite (zoom 0.25)
  // k: the figure's frame of reference (see figure()): head centre hX, hY; hips px, py;
  // torso top tx, ty; facing fx, fy; his right rx, ry; front (faces the camera); simple (zoom 0.5).
  function eyes(c, k, dx, col, r) {
    if (k.simple) return;
    dot(c, k.hX + k.fx * dx - k.rx * 1.05, k.hY + 0.1, r || 0.55, col || INK);
    dot(c, k.hX + k.fx * dx + k.rx * 1.05, k.hY + 0.1, r || 0.55, col || INK);
  }
  function stripe(c, x, y, len, ang, col, w) { seg(c, x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len, w || 0.7, col); }
  var COSTUMES = [
    // 0 bear and 1 clown: B's two original costumes, unchanged
    { suit: 1, body: '#b57c46', ears: '#9a6537', tiny: ['#b57c46', '#9a6537'] },
    { suit: 2, body: '#ef6aa8', trousers: '#f6c93a', tiny: ['#ef6aa8', '#e8483f'] },
    { // 2 long-eared rabbit: tall ears with pink insides, a pale belly, a cotton tail
      suit: 1, body: '#f1ede4', tiny: ['#f1ede4', '#ef9ab8'],
      head: function (c, k) {
        var b = '#f1ede4', ex = k.rx * 1.4;
        oval(c, k.hX - ex, k.hY - 5.6, 1.15, 3.3, b); oval(c, k.hX + ex, k.hY - 5.9, 1.15, 3.4, shade(b, 0.92));
        if (k.front) { oval(c, k.hX - ex, k.hY - 5.4, 0.5, 2.4, '#ef9ab8'); oval(c, k.hX + ex, k.hY - 5.7, 0.5, 2.5, '#ef9ab8'); }
        dot(c, k.hX, k.hY, 3.4, b);
        if (k.front) {
          oval(c, k.hX + k.fx * 1.4, k.hY + 1.2, 1.6, 1.1, '#fbfaf5');
          dot(c, k.hX + k.fx * 2, k.hY + 0.6, 0.6, '#ef6aa8');
          eyes(c, k, 0.9);
        }
      },
      torso: function (c, k) { if (k.front) oval(c, k.px + k.fx * 0.6, k.py - 3.4, 1.9, 2.6, '#fbfaf5'); },
      back: function (c, k) { dot(c, k.px - k.fx * 2.6, k.py - 0.6, 1.5, '#fbfaf5'); },
    },
    { // 3 panda cub: white with black ears, eye patches, shoulders, arms and legs
      suit: 1, body: '#f4f4f0', sleeve: INK, trousers: INK, hand: INK, tiny: ['#f4f4f0', INK],
      head: function (c, k) {
        dot(c, k.hX - k.rx * 2.5, k.hY - 2.7, 1.35, INK); dot(c, k.hX + k.rx * 2.5, k.hY - 2.7, 1.35, INK);
        dot(c, k.hX, k.hY, 3.6, '#f4f4f0');
        if (k.front) {
          if (!k.simple) {
            oval(c, k.hX + k.fx * 0.9 - k.rx * 1.2, k.hY + 0.1, 0.95, 1.2, INK); oval(c, k.hX + k.fx * 0.9 + k.rx * 1.2, k.hY + 0.1, 0.95, 1.2, INK);
            dot(c, k.hX + k.fx * 0.9 - k.rx * 1.2, k.hY - 0.1, 0.35, '#fbfaf5'); dot(c, k.hX + k.fx * 0.9 + k.rx * 1.2, k.hY - 0.1, 0.35, '#fbfaf5');
          }
          dot(c, k.hX + k.fx * 2, k.hY + 1.4, 0.65, INK);
        }
      },
      torso: function (c, k) { c.fillStyle = INK; c.fillRect(k.tx - 3.2, k.ty, 6.4, 1.8); },
    },
    { // 4 striped tiger: orange with dark stripes, a white muzzle and a long striped tail
      suit: 1, body: '#f28a2e', tiny: ['#f28a2e', INK],
      head: function (c, k) {
        var b = '#f28a2e';
        dot(c, k.hX - k.rx * 2.5, k.hY - 2.6, 1.3, b); dot(c, k.hX + k.rx * 2.5, k.hY - 2.6, 1.3, b);
        if (k.front) { dot(c, k.hX - k.rx * 2.5, k.hY - 2.6, 0.6, INK); dot(c, k.hX + k.rx * 2.5, k.hY - 2.6, 0.6, INK); }
        dot(c, k.hX, k.hY, 3.6, b);
        if (!k.simple) { stripe(c, k.hX - 0.9, k.hY - 3.3, 1.5, 1.4, INK); stripe(c, k.hX + 0.9, k.hY - 3.3, 1.5, 1.75, INK); stripe(c, k.hX, k.hY - 3.5, 1.4, 1.57, INK); }
        if (k.front) {
          oval(c, k.hX + k.fx * 1.4, k.hY + 1.2, 1.9, 1.3, '#fbfaf5');
          dot(c, k.hX + k.fx * 2, k.hY + 0.5, 0.55, INK);
          eyes(c, k, 0.7, '#3fae5a', 0.6);
        }
      },
      torso: function (c, k) {
        if (k.simple) return;
        for (var i = 0; i < 3; i++) {
          var y = k.ty + 1.6 + i * 2.1;
          stripe(c, k.tx - 3, y, 2.2, 0.35, INK, 0.8); stripe(c, k.tx + 3, y, 2.2, Math.PI - 0.35, INK, 0.8);
        }
      },
      back: function (c, k) {
        var bx = k.px - k.fx * 2.2, by = k.py, ex = k.px - k.fx * 5.6, ey = by - 3.4;
        seg(c, bx, by, ex, ey + 2, 1.3, '#f28a2e'); seg(c, ex, ey + 2, ex - k.fx * 0.4, ey, 1.3, '#f28a2e');
        dot(c, ex - k.fx * 0.4, ey - 0.3, 0.8, INK);
        if (!k.simple) dot(c, (bx + ex) / 2, (by + ey + 2) / 2, 0.75, INK);
      },
    },
    { // 5 tin knight: steel armour, a blue tabard with a gold band, a helmet with a red plume
      suit: 1, body: '#b8c0ca', trousers: '#8a93a0', hand: '#8a93a0', tiny: ['#3f66c4', '#b8c0ca'],
      head: function (c, k) {
        var st = '#b8c0ca';
        oval(c, k.hX - k.fx * 1.6, k.hY - 4.3, 2.4, 1.3, '#d8433b');                    // the plume, swept back
        dot(c, k.hX, k.hY, 3.4, st);
        c.beginPath(); c.arc(k.hX, k.hY, 3.4, Math.PI * 0.1, Math.PI * 0.9); c.closePath(); c.fillStyle = shade(st, 0.8); c.fill();
        if (k.front) {
          c.fillStyle = INK; c.fillRect(k.hX + k.fx * 0.9 - 2, k.hY - 0.4, 4, 0.9);       // the visor slit
          if (!k.simple) seg(c, k.hX + k.fx * 1.6, k.hY + 0.6, k.hX + k.fx * 1.6, k.hY + 2.6, 0.5, shade(st, 0.7));
        }
        dot(c, k.hX, k.hY - 3.3, 0.8, '#f6c93a');
      },
      torso: function (c, k) {
        c.beginPath(); c.moveTo(k.px - 2, k.py + 1.6); c.lineTo(k.px + 2, k.py + 1.6); c.lineTo(k.tx + 2, k.ty + 0.6); c.lineTo(k.tx - 2, k.ty + 0.6); c.closePath();
        c.fillStyle = '#3f66c4'; c.fill();
        c.fillStyle = '#f6c93a'; c.fillRect(k.px - 2, k.py - 3.6, 4, 1);
      },
    },
    { // 6 clockwork robot: a box head with an antenna and a glowing visor, a dial panel, a wind-up key
      suit: 1, body: '#cfd6de', trousers: '#7a8aa0', hand: '#7a8aa0', tiny: ['#cfd6de', '#3cc4e8'],
      head: function (c, k) {
        var b = '#cfd6de';
        seg(c, k.hX, k.hY - 3, k.hX, k.hY - 5.4, 0.6, '#5b6070'); dot(c, k.hX, k.hY - 5.8, 0.85, '#e8483f');
        c.fillStyle = b; c.fillRect(k.hX - 3.2, k.hY - 3.2, 6.4, 6);
        c.fillStyle = shade(b, 0.8); c.fillRect(k.hX + (k.fx > 0 ? -3.2 : 1.6), k.hY - 3.2, 1.6, 6);
        if (k.front) {
          c.fillStyle = '#1f2536'; c.fillRect(k.hX + k.fx * 0.8 - 2.2, k.hY - 1.2, 4.4, 1.7);
          if (!k.simple) { dot(c, k.hX + k.fx * 0.8 - 1.1, k.hY - 0.35, 0.5, '#3cc4e8'); dot(c, k.hX + k.fx * 0.8 + 1.1, k.hY - 0.35, 0.5, '#3cc4e8'); }
        } else if (!k.simple) { c.fillStyle = '#9aa3ad'; c.fillRect(k.hX - 1.6, k.hY - 1.6, 3.2, 0.6); }
      },
      torso: function (c, k) {
        if (!k.front) return;
        c.fillStyle = '#5b6070'; c.fillRect(k.tx - 1.8 + k.fx * 0.4, k.ty + 1.6, 3.6, 2.8);
        if (!k.simple) { dot(c, k.tx - 0.8 + k.fx * 0.4, k.ty + 3, 0.5, '#f6c93a'); dot(c, k.tx + 0.8 + k.fx * 0.4, k.ty + 3, 0.5, '#3fae5a'); }
      },
      back: function (c, k) {
        var kx = k.tx - k.fx * 3.2, ky = k.ty + 3.4;
        seg(c, k.tx - k.fx * 2, ky, kx, ky, 0.7, '#e2b322');
        oval(c, kx - k.fx * 0.6, ky, 0.7, 1.4, '#f6c93a');
      },
    },
    { // 7 little dinosaur: violet (it has to stand out on grass) with a pale belly, gold spikes, a heavy tail
      suit: 1, body: '#8461cc', tiny: ['#8461cc', '#f6c93a'],
      head: function (c, k) {
        var b = '#8461cc';
        for (var i = 0; i < 3; i++) {                     // spikes over the crown and down the back of the head
          var sx = k.hX - k.fx * (i * 1.4 - 0.4), sy = k.hY - 3.2 + i * 1.1;
          c.beginPath(); c.moveTo(sx - 0.9, sy + 0.4); c.lineTo(sx - k.fx * 0.6, sy - 1.6); c.lineTo(sx + 0.9, sy + 0.4); c.closePath(); c.fillStyle = '#f6c93a'; c.fill();
        }
        dot(c, k.hX, k.hY, 3.4, b);
        oval(c, k.hX + k.fx * 2.2, k.hY + 0.8 + k.fy * 0.6, 2.2, 1.6, k.front ? shade(b, 1.08) : b);   // the snout
        if (k.front) {
          eyes(c, k, 0.4, '#fbfaf5', 0.75); eyes(c, k, 0.6, INK, 0.4);
          if (!k.simple) seg(c, k.hX + k.fx * 1.4, k.hY + 1.9, k.hX + k.fx * 3, k.hY + 1.6, 0.4, shade(b, 0.6));
        }
      },
      torso: function (c, k) { if (k.front) oval(c, k.px + k.fx * 0.6, k.py - 3.4, 1.8, 3, '#e3d6f6'); },
      back: function (c, k) {
        var b = '#8461cc', bx = k.px - k.fx * 1.6, by = k.py - 1, ex = k.px - k.fx * 7.2, ey = 0.2 - k.fy * 1.6;
        c.beginPath(); c.moveTo(bx, by - 2.6); c.lineTo(ex, ey - 0.4); c.lineTo(ex, ey + 0.4); c.lineTo(bx, by + 2.2); c.closePath(); c.fillStyle = shade(b, 0.88); c.fill();
        for (var i = 1; i < 3; i++) {
          var sx = bx + (ex - bx) * i / 3, sy = by - 2 + (ey - by + 2) * i / 3;
          c.beginPath(); c.moveTo(sx - k.fx * 0.8, sy + 0.3); c.lineTo(sx, sy - 1.6); c.lineTo(sx + k.fx * 0.8, sy - 0.2); c.closePath(); c.fillStyle = '#f6c93a'; c.fill();
        }
      },
    },
    { // 8 moon walker: a white suit, a round helmet with a gold visor, a life-support pack
      suit: 1, body: '#fbfaf5', trousers: '#e2e5ea', hand: '#9aa3ad', tiny: ['#fbfaf5', '#e2b322'],
      head: function (c, k) {
        dot(c, k.hX, k.hY, 3.9, '#fbfaf5');
        c.beginPath(); c.arc(k.hX, k.hY, 3.9, 0, Math.PI * 2); c.strokeStyle = '#c9ced6'; c.lineWidth = 0.5; c.stroke();
        if (k.front) {
          oval(c, k.hX + k.fx * 1.1, k.hY + 0.2, 2.5, 2, '#d9a330');
          if (!k.simple) oval(c, k.hX + k.fx * 0.4 - k.rx * 0.6, k.hY - 0.6, 0.8, 0.5, '#fff3c4');
        } else dot(c, k.hX, k.hY + 2.6, 1, '#c9ced6');
      },
      torso: function (c, k) {
        if (!k.front) return;
        c.fillStyle = '#d8433b'; c.fillRect(k.tx - 0.6 + k.fx * 0.8 + k.rx * 1.3, k.ty + 1.6, 1.4, 0.9);
        c.fillStyle = '#3f7fe0'; c.fillRect(k.tx - 0.6 + k.fx * 0.8 + k.rx * 1.3, k.ty + 2.5, 1.4, 0.7);
        if (!k.simple) { c.fillStyle = '#9aa3ad'; c.fillRect(k.tx - 1.2 + k.fx * 0.6, k.ty + 3.8, 2.4, 1.2); }
      },
      back: function (c, k) {
        var bx = k.tx - k.fx * 2.6, by = k.ty + 3.2;
        c.fillStyle = '#c9ced6'; c.fillRect(bx - 2.4, by - 3, 4.8, 6.4);
        c.fillStyle = shade('#c9ced6', 0.82); c.fillRect(bx + (k.fx > 0 ? -2.4 : 1), by - 3, 1.4, 6.4);
      },
    },
  ];

  function shade(c, f) { return G.gfx.shade(c, f); }
  /** Colours and hat of a look, with staff uniforms applied. */
  function outfit(o) {
    var f = {
      shirt: SHIRT[o.shirt % SHIRT.length], trousers: TROUSERS[o.trousers % TROUSERS.length], skin: SKIN[o.skin],
      hair: HAIR[o.hair % HAIR.length], hat: o.hat, hatCol: HATC[o.hatCol], badge: false, costume: 0,
    };
    f.sleeve = f.shirt;
    switch (o.staff) {
      case 1: f.shirt = f.trousers = '#2fb5a8'; f.sleeve = '#fbfaf5'; f.hat = 1; f.hatCol = '#f6c93a'; break;        // handyman
      case 2: f.shirt = f.trousers = f.sleeve = '#3f66c4'; f.hat = HARD; f.hatCol = '#f6c93a'; break;               // mechanic
      case 3: f.shirt = f.sleeve = '#2b3350'; f.trousers = '#1f2536'; f.hat = PEAK; f.hatCol = '#1f2536'; f.badge = true; break;   // security
      case 4:                                                                                                        // entertainer
        var cos = PG.COSTUMES[o.shirt & 15] || PG.COSTUMES[0];
        f.costume = cos.suit; f.cos = cos; f.ears = cos.ears || null; f.hat = 0;
        f.shirt = cos.body; f.sleeve = cos.sleeve || cos.body; f.trousers = cos.trousers || cos.body;
        if (f.costume === 1) f.skin = cos.hand || cos.body;
        break;
    }
    if (o.staff >= 1 && o.staff <= 3 && (o.shirt & 8)) {
      var uc = UNIFORM[o.shirt & 7];
      f.shirt = uc; f.trousers = o.staff === 3 ? shade(uc, 0.72) : uc;
      if (o.staff !== 1) f.sleeve = uc;
    }
    return f;
  }
  function seg(c, x0, y0, x1, y1, w, col) {
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1);
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.stroke();
  }
  function dot(c, x, y, r, col) { c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fillStyle = col; c.fill(); }
  function oval(c, x, y, rx, ry, col) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 6.2832); c.fillStyle = col; c.fill(); }

  // The figure, in L-px with the origin at the feet. vd: facing as seen on
  // screen (0 up-right, 1 down-right, 2 down-left, 3 up-left).
  // parts: 1 legs and shadow, 2 torso, arms and tools, 4 head (7 = whole).
  // sickFace: green face (the head part is drawn in the standing position
  // and placed by add(), so it cannot tell from the pose).
  function figure(c, o, pose, frame, vd, simple, parts, sickFace) {
    var f = outfit(o);
    var fx = vd < 2 ? 0.9 : -0.9, fy = (vd === 1 || vd === 2) ? 0.45 : -0.45;        // facing
    var rv = (vd + 1) & 3, lx = rv < 2 ? 0.9 : -0.9, ly = (rv === 1 || rv === 2) ? 0.45 : -0.45;   // the person's right
    var front = vd === 1 || vd === 2;
    var sw = 0, bob = 0, lean = 0, drop = 0, arms = 0, crouch = 0, sit = pose === PO.SIT, tool = 0, shift = 0;
    switch (pose) {
      case PO.WALK: sw = SWING[frame & 3]; bob = (frame & 1) ? -0.7 : 0; break;
      case PO.QUEUE: shift = frame ? 0.5 : 0; arms = frame ? 4 : 0; break;
      case PO.CHEER: arms = 1; bob = frame ? -1.6 : 0; break;
      case PO.SICK: arms = 3; lean = frame ? 3.2 : 2.3; drop = frame ? 2.2 : 1.3; break;
      case PO.SWEEP: arms = 2; lean = 0.9; tool = 1; sw = 0.3; break;
      case PO.FIX: arms = 2; lean = 1.4; crouch = 3.6; tool = 2; break;
      case PO.WATER: arms = 2; lean = 0.5; tool = 3; break;
      case PO.MOW: arms = 2; lean = 1.1; tool = 4; sw = frame ? 1 : -1; break;
      case PO.EAT: case PO.DRINK: arms = frame ? 0 : 5; break;           // a bite or a sip, then the hand comes down
      case PO.WAVE: arms = 6; break;
      case PO.JUMP: arms = 1; break;                                      // (add() lifts the whole figure)
      case PO.JUGGLE: arms = 2; tool = 5; break;
    }
    if (o.child) { c.save(); c.scale(0.8, 0.8); }
    if (parts & 1) oval(c, 0, 0.6, 4.6, 2.1, 'rgba(20,30,40,0.2)');
    var hx = lx * shift, hy = (sit ? -5 : -7) + bob + crouch;                         // hips
    var tx = hx + fx * lean, ty = hy - 7 + drop;                                      // top of the torso
    var headX = tx + fx * (0.3 + lean * 0.35), headY = ty - 3 + drop * 0.4, s, k;
    var far = ly < 0 ? 1 : -1;                                                        // the side away from the camera
    // ---- legs (far one first)
    for (k = 0; k < 2 && (parts & 1); k++) {
      s = k === 0 ? far : -far;
      var col = k === 0 ? shade(f.trousers, 0.82) : f.trousers;
      var px = hx + lx * 1.5 * s, py = hy + ly * 1.5 * s, ls = -sw * s;
      if (sit) {
        var kx = px + fx * 3.3, ky = py + fy * 3.3;
        seg(c, px, py, kx, ky, 2.5, col); seg(c, kx, ky, kx, ky + 4.4, 2.3, col); dot(c, kx + fx * 0.7, ky + 4.6, 1.15, SHOE);
      } else if (crouch) {
        seg(c, px, py, px + fx * 2.6, py + 1.4, 2.5, col); seg(c, px + fx * 2.6, py + 1.4, px + fx * 0.8, ly * 1.5 * s, 2.3, col);
        dot(c, px + fx * 1.4, ly * 1.5 * s + 0.1, 1.15, SHOE);
      } else {
        var gx = lx * 1.5 * s + fx * 2.5 * ls, gy = ly * 1.5 * s + fy * 2.5 * ls - (ls < 0 ? 0.9 : 0);
        seg(c, px, py, gx, gy - 0.6, 2.5, col); dot(c, gx + fx * 0.5, gy - 0.3, 1.15, SHOE);
      }
    }
    // ---- arms and torso (far arm, torso, near arm)
    function arm(side, colr) {
      var ax = tx + lx * 3.1 * side, ay = ty + 1.3 + ly * 3.1 * side, bx, by, as = sw * side;
      if (arms === 1) { bx = ax + lx * 1.6 * side; by = ay - 6.5; }
      else if (arms === 2) { bx = ax + fx * 3.4; by = ay + 2.6 + fy * 3.4; }
      else if (arms === 3) { bx = tx + fx * 1.8; by = ty + 4.4; }
      else if (arms === 4 && side === -far) { bx = ax + lx * 1.5 * side; by = ay + 3.4; }
      else if (arms === 5 && side === -far) { bx = headX + fx * 1.6 + lx * 0.8 * side; by = headY + 2.2; }
      else if (arms === 6 && side === -far) { bx = ax + lx * (frame ? 3.2 : 1.4) * side; by = ay - 6.2; }
      else { bx = ax + fx * 2.2 * as; by = ay + 5.6 + fy * 2.2 * as; }
      if (parts & 2) { seg(c, ax, ay, bx, by, 2, colr); dot(c, bx, by, 1.05, f.skin); }
      return [bx, by];
    }
    var cz = f.cos, ck = cz && { hX: headX, hY: headY, px: hx, py: hy, tx: tx, ty: ty, fx: fx, fy: fy, rx: lx, ry: ly, front: front, simple: simple };
    if (cz && cz.back && front && (parts & 2)) cz.back(c, ck);
    var hands = [arm(far, shade(f.sleeve, 0.82))];
    if (parts & 2) {
    c.beginPath();
    c.moveTo(hx - 3, hy + 0.6); c.lineTo(hx + 3, hy + 0.6); c.lineTo(tx + 3.2, ty); c.lineTo(tx - 3.2, ty); c.closePath();
    c.fillStyle = f.shirt; c.fill();
    c.beginPath(); c.moveTo(hx + 1.2, hy + 0.6); c.lineTo(hx + 3, hy + 0.6); c.lineTo(tx + 3.2, ty); c.lineTo(tx + 1.2, ty); c.closePath();
    c.fillStyle = shade(f.shirt, 0.84); c.fill();
    if (f.costume === 2) { dot(c, hx - 1, hy - 2, 0.8, '#f6c93a'); dot(c, tx + 1, ty + 2, 0.8, '#3cc4e8'); }
    if (cz && cz.torso) cz.torso(c, ck);
    if (f.badge && front) dot(c, tx + fx * 1.2 - lx * 0.8, ty + 2.2, 0.75, '#f6c93a');
    if (f.sleeve !== f.shirt && !simple && !cz) { c.fillStyle = f.sleeve; c.fillRect(tx - 3.2, ty, 6.4, 1.6); }
    }
    hands.push(arm(-far, f.sleeve));
    if (cz && cz.back && !front && (parts & 2)) cz.back(c, ck);
    var hand = hands[1];
    // ---- head, hair, hat
    if (!(parts & 4)) { /* no head */ } else if (cz && cz.head) cz.head(c, ck);
    else if (f.costume === 1) {                                                        // the plain animal head (bear)
      if (f.ears) { dot(c, headX - 2.6, headY - 2.6, 1.3, f.ears); dot(c, headX + 2.6, headY - 2.6, 1.3, f.ears); }
      dot(c, headX, headY, 3.6, f.shirt);
      if (front) { oval(c, headX + fx * 1.3, headY + 1, 1.7, 1.3, '#f1dcb8'); dot(c, headX + fx * 1.8, headY + 0.6, 0.55, '#2a2c36'); }
    } else {
      dot(c, headX, headY, 3, sickFace || pose === PO.SICK ? '#b9cf8e' : f.skin);
      if (front) {
        c.beginPath(); c.arc(headX - fx * 0.5, headY - 0.4, 3.05, Math.PI * 1.02, Math.PI * 1.98); c.closePath(); c.fillStyle = f.hair; c.fill();
        if (!simple) { c.fillStyle = '#2a2c36'; c.fillRect(headX + fx * 1.5 - lx * 1.0 - 0.4, headY + 0.1, 0.8, 0.9); c.fillRect(headX + fx * 1.5 + lx * 1.0 - 0.4, headY + 0.1, 0.8, 0.9); }
      } else {
        dot(c, headX - fx * 0.25, headY - 0.5, 3.05, f.hair);
        c.beginPath(); c.arc(headX, headY, 3, Math.PI * 0.2, Math.PI * 0.8); c.closePath(); c.fillStyle = f.skin; c.fill();
      }
      if (f.costume === 2) {                  // clown wig and nose
        dot(c, headX - 2.4, headY - 2, 1.7, '#e8483f'); dot(c, headX, headY - 3, 1.8, '#3fae5a'); dot(c, headX + 2.4, headY - 2, 1.7, '#3f7fe0');
        if (front) dot(c, headX + fx * 2.2, headY + 0.9, 0.8, '#e8483f');
      }
      var hc = f.hatCol;
      if (f.hat === 1 || f.hat === PEAK) {
        c.beginPath(); c.arc(headX, headY - 0.6, 3.15, Math.PI, 0); c.closePath(); c.fillStyle = hc; c.fill();
        oval(c, headX + fx * 2.7, headY - 0.7 + fy * 0.6, 2, 0.95, shade(hc, 0.8));
        if (f.hat === PEAK) { c.fillStyle = '#f6c93a'; c.fillRect(headX - 0.6 + fx * 1.2, headY - 2.4, 1.2, 1.1); }
      } else if (f.hat === 2 || f.hat === HARD) {
        var rx = f.hat === 2 ? 5 : 3.8;
        oval(c, headX, headY - 1.1, rx, rx * 0.44, shade(hc, 0.82));
        c.beginPath(); c.arc(headX, headY - 1.3, 2.7, Math.PI, 0); c.closePath(); c.fillStyle = hc; c.fill();
      } else if (f.hat === 3) {
        c.beginPath(); c.arc(headX, headY - 0.3, 3.2, Math.PI * 0.98, Math.PI * 0.02); c.closePath(); c.fillStyle = hc; c.fill();
        c.fillStyle = shade(hc, 0.8); c.fillRect(headX - 3.1, headY - 1.1, 6.2, 1.1);
        dot(c, headX, headY - 3.7, 1, '#fbfaf5');
      }
    }
    // ---- staff tools
    if (!(parts & 2)) tool = 0;
    if (tool === 1) {                          // broom
      var bx = fx * (6 + (frame ? 1.4 : -0.4)) + lx * (frame ? -1 : 1), by = fy * 6;
      seg(c, hand[0] - fx * 1.5, hand[1] - 3.5, bx, by - 0.8, 1, '#b6834e');
      c.beginPath(); c.moveTo(bx - 1.8, by - 1.2); c.lineTo(bx + 1.8, by - 1.2); c.lineTo(bx + 2.4, by + 0.9); c.lineTo(bx - 2.4, by + 0.9); c.closePath();
      c.fillStyle = '#e6c15a'; c.fill();
    } else if (tool === 2) {                   // wrench
      var wa = frame ? -0.9 : 0.4;
      seg(c, hand[0], hand[1], hand[0] + fx * 3, hand[1] + wa * 2.4, 1.3, '#aab2bd');
      dot(c, hand[0] + fx * 3.3, hand[1] + wa * 2.6, 1.1, '#cfd6de');
    } else if (tool === 3) {                   // watering can
      var cx = hand[0] + fx * 1.4, cy = hand[1] + 0.6;
      c.fillStyle = '#27b3a7'; c.fillRect(cx - 1.7, cy - 1.6, 3.4, 3.2);
      seg(c, cx + fx * 1.6, cy, cx + fx * 3.6, cy - 1.2 + (frame ? 1.6 : 0), 1, '#1e8d84');
      if (frame) for (k = 0; k < 3; k++) dot(c, cx + fx * (3.8 + k * 0.5), cy + 1.4 + k * 1.5, 0.45, '#69c3ee');
    } else if (tool === 5) {                   // juggling balls
      var jx = fx * 3, jy = -21 + fy * 3;              // (in front of the face, the arc above it)
      dot(c, jx - lx * (frame ? 2.6 : -2.6), jy - 2, 1.1, '#e8483f');
      dot(c, jx + lx * (frame ? 1 : -1), jy - (frame ? 7 : 5), 1.1, '#f6c93a');
      dot(c, jx + lx * (frame ? -1.6 : 1.6), jy + 1, 1.1, '#3f7fe0');
    } else if (tool === 4) {                   // mower
      var mx = fx * 7.6, my = fy * 7.6;
      seg(c, hand[0], hand[1], mx, my - 2.2, 1, '#5b6070');
      c.fillStyle = '#d8433b'; c.fillRect(mx - 2.8, my - 3.2, 5.6, 2.8);
      c.fillStyle = shade('#d8433b', 0.75); c.fillRect(mx + 0.8, my - 3.2, 2, 2.8);
      dot(c, mx - 2, my, 1.1, SHOE); dot(c, mx + 2, my, 1.1, SHOE);
    }
    if (o.child) c.restore();
  }
  // Where the head sits relative to its standing position (L-px), per pose and frame.
  function headOffset(pose, frame, vd) {
    var fx = vd < 2 ? 0.9 : -0.9, lean = 0, dy = 0;
    switch (pose) {
      case PO.WALK: dy = (frame & 1) ? -0.7 : 0; break;
      case PO.SIT: dy = 2; break;
      case PO.CHEER: dy = frame ? -1.6 : 0; break;
      case PO.SICK: lean = frame ? 3.2 : 2.3; dy = (frame ? 2.2 : 1.3) * 1.4; break;
      case PO.SWEEP: lean = 0.9; break;
      case PO.FIX: lean = 1.4; dy = 3.6; break;
      case PO.WATER: lean = 0.5; break;
      case PO.MOW: lean = 1.1; break;
    }
    return [fx * lean * 1.35, dy];
  }
  var HEAD_N = L.FRAMES.length * 16, HEAD_DX = new Float64Array(HEAD_N), HEAD_DY = new Float64Array(HEAD_N);
  (function () {
    for (var p = 0; p < L.FRAMES.length; p++) for (var fr = 0; fr < 4; fr++) for (var d = 0; d < 4; d++) {
      var o = headOffset(p, fr, d), idx = (p << 4) | (fr << 2) | d;
      HEAD_DX[idx] = o[0]; HEAD_DY[idx] = o[1];
    }
  })();
  // Leg sprite of a pose and frame: [variant, representative pose, frame].
  var LEG_STAND = [0, PO.STAND, 0], LEG_A = [1, PO.WALK, 0], LEG_B = [2, PO.WALK, 2], LEG_SIT = [3, PO.SIT, 0], LEG_CROUCH = [4, PO.FIX, 0];
  function legsOf(pose, frame) {
    if (pose === PO.WALK) return frame === 0 ? LEG_A : frame === 2 ? LEG_B : LEG_STAND;
    if (pose === PO.MOW) return frame ? LEG_A : LEG_B;
    return pose === PO.SIT ? LEG_SIT : pose === PO.FIX ? LEG_CROUCH : LEG_STAND;
  }

  // Held item, drawn over the person. Hand positions are approximate.
  // raised: the hand is at the mouth (EAT / DRINK, frame 0; see arms 5 in figure()).
  function itemFigure(c, item, colour, vd, child, raised) {
    var rv = (vd + 1) & 3, lx = rv < 2 ? 0.9 : -0.9, ly = (rv === 1 || rv === 2) ? 0.45 : -0.45, fx = vd < 2 ? 0.9 : -0.9, fy = (vd === 1 || vd === 2) ? 0.45 : -0.45;
    var side = ly < 0 ? -1 : 1, hx = lx * 3.1 * side, hy = -7.6 + ly * 3.1 * side;
    if (raised) { hx = fx * 1.9 + lx * 0.8 * side - fx; hy = -13.4; }
    if (child) { c.save(); c.scale(0.8, 0.8); }
    if (item === 1) {                          // balloon
      seg(c, hx, hy, hx + 1.6, hy - 17, 0.5, 'rgba(60,60,70,0.8)');
      oval(c, hx + 1.6, hy - 21, 3.3, 4, colour);
      oval(c, hx + 0.6, hy - 22.4, 1, 1.4, shade(colour, 1.35));
      c.beginPath(); c.moveTo(hx + 1.6, hy - 17.2); c.lineTo(hx + 0.9, hy - 16.2); c.lineTo(hx + 2.3, hy - 16.2); c.closePath(); c.fillStyle = shade(colour, 0.8); c.fill();
    } else if (item === 2) {                   // umbrella
      seg(c, hx, hy, hx * 0.3, -27.5, 0.8, '#5b6070');
      c.beginPath(); c.ellipse(hx * 0.3, -25, 8.2, 4.6, 0, Math.PI, 0); c.closePath(); c.fillStyle = colour; c.fill();
      c.fillStyle = shade(colour, 0.8);
      c.beginPath(); c.ellipse(hx * 0.3 + 4.1, -25, 4.1, 4.6, 0, Math.PI * 1.5, 0); c.lineTo(hx * 0.3 + 4.1, -25); c.closePath(); c.fill();
    } else if (item === 3) {                   // food box
      c.fillStyle = '#fbfaf5'; c.fillRect(hx - 1.4 + fx, hy - 2.2, 2.8, 2.6);
      c.fillStyle = '#e8483f'; c.fillRect(hx - 1.4 + fx, hy - 1.2, 2.8, 0.8);
      dot(c, hx + fx, hy - 2.6, 1, '#f6c93a');
    } else if (item === 4) {                   // drink
      c.fillStyle = '#fbfaf5'; c.fillRect(hx - 1 + fx, hy - 2.6, 2, 3);
      c.fillStyle = colour; c.fillRect(hx - 1 + fx, hy - 1.6, 2, 1);
      seg(c, hx + fx + 0.3, hy - 2.6, hx + fx + 1, hy - 4.6, 0.5, '#e8483f');
    } else if (item === 6) {                   // souvenir: a small plush toy held at the side
      var sx = hx + fx * 0.6, sy = hy + 0.6;
      dot(c, sx, sy, 1.9, colour); dot(c, sx, sy - 2.6, 1.5, colour);
      dot(c, sx - 1.1, sy - 3.8, 0.6, shade(colour, 0.75)); dot(c, sx + 1.1, sy - 3.8, 0.6, shade(colour, 0.75));
    } else if (item === 5) {                   // map
      var mx = fx * 3.2, my = -10 + fy * 3.2;
      c.fillStyle = '#f6ecd2'; c.fillRect(mx - 2.6, my - 1.8, 5.2, 3.6);
      c.strokeStyle = '#8a5a3c'; c.lineWidth = 0.4; c.strokeRect(mx - 2.6, my - 1.8, 5.2, 3.6);
      seg(c, mx - 1.6, my - 0.4, mx + 1.4, my + 0.6, 0.4, '#3f7fe0');
    }
    if (child) c.restore();
  }

  // ------------------------------------------------------------------- cache
  var ITEM_MASK = ~(63 << 16), TOOLS = PO.SWEEP;
  /** Wide torso sprites: the staff tools (SWEEP .. MOW) and the juggling balls. */
  function wide(pose) { return (pose >= TOOLS && pose <= PO.MOW) || pose === PO.JUGGLE; }
  /** Poses that may hold a carried item: the guest's own (not the staff work poses). */
  function holds(pose) { return pose <= PO.QUEUE ? pose !== PO.SIT : pose >= PO.EAT && pose <= PO.JUMP; }
  /** The food or drink is at his mouth: a bite or a sip (EAT / DRINK, frame 0). */
  function raisedItem(item, pose, frame) { return (item === 3 || item === 4) && (pose === PO.EAT || pose === PO.DRINK) && !frame; }
  var LIFT = 0.3;                    // height units a jumping figure leaves the ground (frame 1)
  var FRAMES_LEN = L.FRAMES.length, P_STAND = PO.STAND, P_WALK = PO.WALK, P_JUMP = PO.JUMP, P_SICK = PO.SICK;
  var STAFF_BITS = (7 << 22) | (1 << 25);
  var LEG_MASK = (7 << 4) | STAFF_BITS, TORSO_MASK = 15 | (3 << 7) | STAFF_BITS;
  var HEAD_MASK = (3 << 7) | (7 << 9) | (3 << 12) | (3 << 14) | STAFF_BITS;
  var caches = {}, lastK = -1, lastCh = null;       // view.k -> Maps of sprites by numeric key
  function cacheFor(k) {
    var ch = caches[k];
    if (!ch) ch = caches[k] = { whole: new Map(), legs: new Map(), torso: new Map(), head: new Map(), item: new Map(), low: new Map() };
    lastK = k; lastCh = ch;
    return ch;
  }
  function isCostume(look) { return ((look >> 22) & 7) === 4; }

  function legSprite(view, ch, look, lg, vd) {
    var staff = (look >> 22) & 7;
    var key = ((staff ? (look & 15) : 0) << 12) | (staff << 9) | (((look >> 25) & 1) << 8) | (((look >> 4) & 7) << 5) | (lg[0] << 2) | vd;
    var s = ch.legs.get(key);
    if (!s) {
      var lk = look & LEG_MASK;
      if (staff) lk |= look & 15;      // uniform colour or costume
      var o = L.unpack(lk);
      s = view.sprite('peep.l:' + key, function () { return { w: 16, h: 14, ax: 8, ay: 10, draw: function (c) { figure(c, o, lg[1], lg[2], vd, false, 1); } }; });
      ch.legs.set(key, s);
    }
    return s;
  }
  function torsoSprite(view, ch, look, pose, frame, vd) {
    var key = (((look >> 22) & 15) << 14) | (((look >> 7) & 3) << 12) | ((look & 15) << 8) | (pose << 4) | (frame << 2) | vd;
    var s = ch.torso.get(key);
    if (!s) {
      var o = L.unpack(look & TORSO_MASK), wd = wide(pose), up = pose === PO.JUGGLE ? 8 : 0;
      s = view.sprite('peep.b:' + key, function () {
        return { w: wd ? 30 : 16, h: 27 + up, ax: wd ? 15 : 8, ay: 23 + up, draw: function (c) { figure(c, o, pose, frame, vd, false, 2); } };
      });
      ch.torso.set(key, s);
    }
    return s;
  }
  function headSprite(view, ch, look, sickFace, vd) {
    var stf = (look >> 22) & 15;
    var key = ((stf & 7) === 4 ? (look & 15) << 16 : 0) | (stf << 12) | (((look >> 7) & 511) << 3) | (sickFace << 2) | vd;
    var s = ch.head.get(key);
    if (!s) {
      var lk = look & HEAD_MASK;
      if ((stf & 7) === 4) lk |= look & 15;
      var o = L.unpack(lk);
      var tall = (stf & 7) === 4 ? 4 : 0;             // (rabbit ears, antenna, plume)
      s = view.sprite('peep.h:' + key, function () { return { w: 15 + tall / 2, h: 13 + tall, ax: 7.5 + tall / 4, ay: 24.5 + tall, draw: function (c) { figure(c, o, P_STAND, 0, vd, false, 4, sickFace); } }; });
      ch.head.set(key, s);
    }
    return s;
  }
  // Zoom 0.5: one simplified sprite from a reduced palette (shirt, light or
  // dark skin, hair or hat colour, child, staff).
  function lowSprite(view, ch, look, pose, frame, vd) {
    var hat = (look >> 12) & 3, staff = (look >> 22) & 7, hr = (look >> 9) & 7;
    var hc = hat ? 6 + ((look >> 14) & 1) : (hr >= 6 ? hr - 6 : hr);
    var lk = (look & 15) | (((look >> 8) & 1) << 4) | (hc << 5) | (((look >> 25) & 1) << 8) | (staff << 9);
    frame = pose === P_WALK ? frame & 2 : pose === PO.MOW ? frame & 1 : 0;
    var key = (lk << 8) | (pose << 4) | (frame << 2) | vd, s = ch.low.get(key);
    if (!s) {
      var o = { shirt: look & 15, trousers: 2, skin: ((look >> 8) & 1) * 2, hair: hc < 6 ? hc : 0, hat: hc < 6 ? 0 : 1, hatCol: hc < 6 ? 0 : hc - 6, item: 0, itemCol: 0, staff: staff, child: (look >> 25) & 1 };
      var wd = wide(pose), up = pose === PO.JUGGLE ? 6 : staff === 4 ? 4 : 0;
      s = view.sprite('peep.s:' + key, function () {
        return { w: wd ? 30 : 18, h: 30 + up, ax: wd ? 15 : 9, ay: 25 + up, draw: function (c) { figure(c, o, pose, frame, vd, true, 7); } };
      });
      ch.low.set(key, s);
    }
    return s;
  }
  function tinySprite(view, ch, look) {
    var staff = (look >> 22) & 7, cos = staff === 4 ? PG.COSTUMES[look & 15] || PG.COSTUMES[0] : null;
    var lk = cos ? 32 + (look & 15) : staff ? 16 + staff : look & 15, s = ch.low.get(-1 - lk);
    if (!s) {
      var colr = cos ? cos.tiny[0] : staff ? outfit({ shirt: 0, trousers: 0, skin: 0, hair: 0, hat: 0, hatCol: 0, staff: staff }).shirt : SHIRT[lk % SHIRT.length];
      var face = cos ? cos.tiny[1] : '#e9bf99';
      s = view.sprite('peep.t:' + lk, function () {
        return { w: 10, h: 22, ax: 5, ay: 19, draw: function (c) {
          c.fillStyle = 'rgba(20,30,40,0.22)'; c.fillRect(-4, -1.5, 8, 3);
          c.fillStyle = '#3b4252'; c.fillRect(-2.5, -8, 5, 8);
          c.fillStyle = colr; c.fillRect(-3.5, -15, 7, 8);
          c.fillStyle = face; c.fillRect(-2.5, -19, 5, 4.5);
        } };
      });
      ch.low.set(-1 - lk, s);
    }
    return s;
  }
  function itemSpriteFast(view, ch, item, look, pose, vd, frame) {
    var up = raisedItem(item, pose, frame) ? 1 : 0;
    if (up && vd !== 1 && vd !== 2) return null;           // at his mouth, hidden by his head
    var col = (look >> 19) & 7, child = (look >> 25) & 1;
    var key = (item << 7) | (col << 4) | (child << 3) | (vd << 1) | up, s = ch.item.get(key);
    if (s) return s;
    s = view.sprite('peep.i:' + key, function () {
      return { w: 26, h: 44, ax: 13, ay: 38, draw: function (c) { itemFigure(c, item, ITEMC[col], vd, child, up); } };
    });
    ch.item.set(key, s);
    return s;
  }

  var PG = G.peepGfx = {
    SHIRT: SHIRT, TROUSERS: TROUSERS, SKIN: SKIN, HAIR: HAIR, HATC: HATC, ITEMC: ITEMC, UNIFORM: UNIFORM,
    /** The entertainer costumes' flat looks by costume id (see COSTUMES above); call clear() after changing one. */
    COSTUMES: COSTUMES,
    /** Forget every cached person sprite (after a palette or costume change). */
    clear: function () { for (var k in caches) delete caches[k]; lastK = -1; lastCh = null; G.sprites.clear('peep'); },
    /** Main uniform colour of a staff look (for swatches). */
    staffColor: function (look) { return outfit(L.unpack(look)).shirt; },
    /**
     * Push a person into the view at world position (x, y, z): the fast path
     * for entity providers. look: G.peepLook code; pose: G.peepLook.POSE;
     * frame: 0 .. FRAMES[pose] - 1; dir: map direction the person faces;
     * kind, id: make it clickable (G.pick). Returns false when off screen.
     * stride (optional, a WALK frame 0..3): the person walks while the upper
     * body holds the pose (EAT, DRINK, WAVE, JUMP). A pose this kit does not
     * know is drawn as STAND.
     */
    add: function (view, look, pose, frame, dir, x, y, z, kind, id, stride) {
      if (!(pose < FRAMES_LEN)) { pose = P_STAND; frame = 0; }
      if (pose === P_JUMP && frame) z += LIFT;
      var rot = view.rot, u, v;
      if (rot === 0) { u = x; v = y; } else if (rot === 1) { u = y; v = -x; } else if (rot === 2) { u = -x; v = -y; } else { u = -y; v = x; }
      var px = (u - v) * 32, py = (u + v) * 16 - z * 8;
      if (px < view.vx0 || px > view.vx1 || py < view.vy0 || py > view.vy1) return false;
      // in a footpath tunnel: out of sight, unless the underground view is on
      if (!R.opt.underground) {
        var M = G.map, mw = M.W;
        if (x >= 0 && y >= 0 && x < mw && y < M.H && z + 3.25 <= M.base[(y | 0) * mw + (x | 0)]) return false;
      }
      var k = view.k, ch = k === lastK ? lastCh : cacheFor(k);
      if (k < 0.4) { view.addSprite(tinySprite(view, ch, look), x, y, z, kind, id); return true; }
      var vd = (dir - rot) & 3, low = k < 0.75 || (R.lowDetail.on && view.main);
      if (low) view.addSprite(lowSprite(view, ch, look, pose, frame, vd), x, y, z, kind, id);
      else {
        if (pose === P_WALK && frame === 3) frame = 1;
        var lg = stride !== undefined && pose !== P_WALK && holds(pose) ? legsOf(P_WALK, stride === 3 ? 1 : stride) : legsOf(pose, frame);
        view.addSprite(legSprite(view, ch, look, lg, vd), x, y, z, kind, id);
        view.addSprite(torsoSprite(view, ch, look, pose, frame, vd), x, y, z, kind, id);
        var hs = headSprite(view, ch, look, pose === P_SICK ? 1 : 0, vd), hi = (pose << 4) | (frame << 2) | vd, hx = HEAD_DX[hi], hy = HEAD_DY[hi];
        if (hx === 0 && hy === 0) view.addSprite(hs, x, y, z, kind, id);
        else {
          var sc = (look >> 25) & 1 ? 0.8 : 1, d = hx * sc / 64;
          view.addSpriteSorted(hs, x + (rot < 2 ? d : -d), y + (rot === 1 || rot === 2 ? d : -d), z - hy * sc / 8, x, y, z, kind, id);
        }
      }
      var item = (look >> 16) & 7;
      if (item && (!low || item <= 2) && holds(pose)) {
        var it = itemSpriteFast(view, ch, item, look, pose, vd, frame);
        if (it) view.addSprite(it, x, y, z, kind, id);
      }
      return true;
    },
    /**
     * One sprite of the whole person, for portraits and thumbnails (every
     * look, pose, frame and facing is a sprite of its own: do not use it for
     * crowds, that is what add() is for).
     */
    sprite: function (view, look, pose, frame, dir) {
      var k = view.k, ch = k === lastK ? lastCh : cacheFor(k), vd = (dir - view.rot) & 3, lk = look & ITEM_MASK;
      var key = ((lk * 16 + pose) * 4 + (frame & 3)) * 4 + vd, s = ch.whole.get(key);
      if (!s) {
        var o = L.unpack(lk), wd = wide(pose), up = pose === PO.JUGGLE ? 6 : isCostume(lk) ? 4 : 0;
        s = view.sprite('peep:' + key, function () {
          return { w: wd ? 32 : 18, h: 30 + up, ax: wd ? 16 : 9, ay: 25 + up, draw: function (c) { figure(c, o, pose, frame, vd, false, 7); } };
        });
        ch.whole.set(key, s);
      }
      return s;
    },
    /** Draw a person on any 2D context: origin at the feet, about 18 x 26 units; vd: screen facing 0..3. */
    draw: function (ctx, look, pose, frame, vd) {
      figure(ctx, L.unpack(look), pose, frame, vd & 3, false, 7);
      var item = (look >> 16) & 7, v = vd & 3, up = raisedItem(item, pose, frame);
      if (item && !(up && !(v === 1 || v === 2))) itemFigure(ctx, item, ITEMC[(look >> 19) & 7], v, (look >> 25) & 1, up);
    },
    /** Overlay sprite of the item the look holds (null: none, or not shown in this pose / at this zoom). */
    itemSprite: function (view, look, pose, dir, frame, low) {
      var item = (look >> 16) & 7;
      if (!item || !holds(pose)) return null;
      var k = view.k;
      if (k < 0.4 || ((k < 0.75 || low) && item > 2)) return null;
      return itemSpriteFast(view, k === lastK ? lastCh : cacheFor(k), item, look, pose, (dir - view.rot) & 3, frame);
    },
    /** Animation frame of a pose at clock t (sim ticks, e.g. G.render.simTime); rate: ticks per frame. */
    frame: function (pose, t, rate) { return Math.floor(t / (rate || 6)) % L.FRAMES[pose]; },
    /** Walk-cycle frame of a walker (strides follow its speed; salt de-synchronises a crowd). */
    walkFrame: function (w, salt) { return Math.floor(R.simTime * w.speed * 14 + (salt | 0) * 0.37) & 3; },
    /** Sprites held by the kit (all zoom levels). */
    count: function () {
      var n = 0;
      for (var k in caches) for (var m in caches[k]) n += caches[k][m].size;
      return n;
    },
  };

  // The flat art skin's person kit (table 'peep' of 72-skins.ui.js): providers and riders draw
  // through G.skins.resolve('peep', 'add' | 'sprite' | 'draw'), the animation helpers stay here.
  G.skins.register('flat', { peep: { add: PG.add, sprite: PG.sprite, draw: PG.draw } });
  G.events.on('skinChanged', function () { for (var k in caches) delete caches[k]; lastK = -1; lastCh = null; });

  // ----------------------------------------------------------- still lifes
  /**
   * G.debug.peepSheet(sheet, x, y, rot): a still life of the person kit on the open
   * ground around (x, y), laid out as a screen-aligned grid at view rotation rot
   * (default 0; columns left to right, rows top to bottom), as demo walkers (G.debug.walkers(0) removes
   * them). Debug only: it adds to G.state.walk.demo like G.debug.poses does.
   *   'poses'     columns: every pose; rows: facings 0-3 as an adult, then as a child
   *   'costumes'  rows: the entertainer costumes; columns: standing in four facings,
   *               two walk steps, juggling, cheering and waving
   *   'items'     rows: each held item (adult, child) in four facings; every shirt colour
   *               (a T-shirt bought at a stall is one of them) adult and child; staff uniforms
   * Returns {n, cx, cy, cz}: the number of people and the middle of the sheet.
   */
  G.debug = G.debug || {};
  G.debug.peepSheet = function (sheet, x, y, rot) {
    var st = G.state.walk, P = PO, rng = G.makeRng(4242), cells = [], r, c, d, k;
    if (!st || !G.walk) return { n: 0 };
    function cell(col, row, look, pose, dir) { cells.push([col, row, look, pose, dir]); }
    function child(look, on) { return on ? look | (1 << 25) : look & ~(1 << 25); }
    function guest() { return L.random(rng) & ~(63 << 16); }
    if (sheet === 'costumes') {
      for (r = 0; r < L.COSTUMES; r++) {
        var cl = L.withShirt(L.staff(L.STAFF.ENTERTAINER, r), r);
        for (d = 0; d < 4; d++) cell(d, r, cl, P.STAND, d);
        cell(4, r, cl, P.WALK, 1); cell(5, r, cl, P.WALK, 2);
        cell(6, r, cl, P.JUGGLE, 1); cell(7, r, cl, P.JUGGLE, 2);
        cell(8, r, cl, P.CHEER, 1); cell(9, r, cl, P.WAVE, 2);
      }
    } else if (sheet === 'items') {
      for (k = 1; k <= 6; k++) for (c = 0; c < 2; c++) for (d = 0; d < 4; d++) {
        cell((k - 1) * 4 + d, c, child(L.withItem(guest(), k, (k + d) & 7), c), d & 1 ? P.WALK : P.STAND, d);
      }
      for (k = 0; k < L.SHIRTS; k++) {
        cell(k, 2, L.withShirt(child(guest(), 0), k), P.STAND, 1 + (k & 1));
        cell(k, 3, L.withShirt(child(guest(), 1), k), P.WALK, 1 + (k & 1));
      }
      for (k = 0; k < 3; k++) for (c = 0; c < 9; c++) cell(c + k * 9, 4, L.withShirt(L.staff(k + 1, c), c ? 8 + c - 1 : 0), P.STAND, 1 + (c & 1));
    } else {
      for (var pose = 0; pose < L.FRAMES.length; pose++) {
        for (r = 0; r < 8; r++) {
          d = r & 3;
          var look = pose === P.SWEEP || pose === P.WATER || pose === P.MOW ? L.staff(1, r) : pose === P.FIX ? L.staff(2, r)
            : pose === P.JUGGLE ? L.withShirt(L.staff(L.STAFF.ENTERTAINER, r), r) : guest();
          if (pose === P.EAT || pose === P.DRINK) look = L.withItem(look, pose === P.EAT ? L.ITEM.FOOD : L.ITEM.DRINK, r);
          cell(pose, r, child(look, r >= 4), pose, d);
        }
      }
    }
    // a screen-aligned grid: at rotation 0 a column step is (+a, -a) and a row step (+b, +b);
    // each quarter turn of the view turns both steps a quarter on the map
    var a = 0.32, b = 1.05, cols = 0, rows = 0, n = 0, cx = a, cy = -a, rx = b, ry = b, t;
    for (k = 0; k < ((rot | 0) & 3); k++) { t = cx; cx = cy; cy = -t; t = rx; rx = ry; ry = -t; }
    cells.forEach(function (q) { cols = Math.max(cols, q[0] + 1); rows = Math.max(rows, q[1] + 1); });
    var x0 = x - (cols - 1) / 2 * cx - (rows - 1) / 2 * rx, y0 = y - (cols - 1) / 2 * cy - (rows - 1) / 2 * ry;
    cells.forEach(function (q) {
      var w = G.walk.init({ id: G.newId(), look: q[2], goal: -1, wait: 0, pose: q[3] });
      G.walk.placeFree(w, x0 + q[0] * cx + q[1] * rx, y0 + q[0] * cy + q[1] * ry);
      w.dir = q[4];
      st.demo.push(w); n++;
    });
    var res = G.debug.peepSheet.last = { n: n, cx: x, cy: y, cz: G.map.surfaceZ(x, y) };
    return res;
  };

  // ------------------------------------------------------------ demo walkers
  R.registerEntityProvider('walk.demo', function (view) {
    var st = G.state && G.state.walk, d = st && st.demo;
    if (!d || !d.length) return;
    var alpha = G.sim.speed ? G.sim.alpha : 0, t = R.simTime, add = R.groupedAdd(G.skins.resolve('peep', 'add'));
    for (var i = 0; i < d.length; i++) {
      var w = d[i], pose, frame;
      if (w.pose !== undefined) { pose = w.pose; frame = PG.frame(pose, t + w.id * 3, pose === PO.WALK ? 4 : 9); }
      else if (w.n > 0) { pose = PO.WALK; frame = PG.walkFrame(w, w.id); }
      else { pose = PO.STAND; frame = 0; }
      add(view, w.look, pose, frame, w.dir, w.x + w.vx * alpha, w.y + w.vy * alpha, w.z);
    }
  }, { category: 'guest' });
})();
