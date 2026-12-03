// 75-classic-peeps.ui.js -- the person kit of the Classic art skin: Lift
// Hill Tycoon's pixel-art people behind the G.peepGfx contract (table
// `peep` of G.skins: add, sprite, draw). UI LAYER. Track K-CL-PEOPLE of
// docs/fusion/PLAN.md section 4.4.
//
// What it draws: guests, the three staff kinds and the entertainer in the
// nine costumes, every pose of G.peepLook.POSE (mapped onto A's rig), the
// held items, children (a shorter rig: A had no children), and riders on
// flat rides (40-rides draws them through table peep.draw). A figure is
// drawn at 1 px per L-px with A's 8-step ramps, outlined with A's
// selective dark outline and EPX-upscaled for 2 device px per L-px and up.
// Zoom below 0.75 (device px per L-px) hands over to the flat kit's small
// LOD sprites, as PLAN 4.4 asks.
//
// Keeping the sprite cache bounded: like the flat kit, a person in the
// world is several part sprites (legs, torso with arms and tools, head,
// held item, the water or vomit drawn over the outline), each keyed by the
// few colours it shows and the pose. A's outline goes round the whole
// silhouette and never between parts: each
// part owns exactly the outline pixels A's outline() would colour from one
// of its own pixels, decided on the composite silhouette, and its EPX
// treats the other parts' pixels as "something opaque, not me" so no seam
// is rounded open. The head is drawn standing and placed by add() (its key
// carries the silhouette around it instead of the pose), so the number of
// heads goes with the looks, not with looks x poses. G.classic.peeps.count()
// reports the sprites held.
//
// Nothing here touches the sim. 34-peeps.ui.js (the flat kit) loads after
// this file (deferred feature UI), so G.peepGfx is only read at draw time.
(function () {
  'use strict';
  const G = globalThis.G, C = G.classic, L = G.peepLook;
  if (!C || !L || !G.skins) return;
  const PO = L.POSE, R = G.render;
  const { Buf, pk, pkc, ramp, dk, opq, stampBuf, kOf, tone, hex } = C;

  // ------------------------------------------------------------ colours
  // B's look palettes (the flat kit's, 34-peeps.ui.js), so a guest keeps the
  // shirt, trousers, hat and uniform colours he has in the flat skin.
  const TROUSERS = ['#3b4a6b', '#5a4632', '#2f3440', '#7a8aa0', '#b9a37c', '#3e6b4a'];
  const HATC = ['#e8483f', '#3f7fe0', '#f6c93a', '#fbfaf5'];
  const ITEMC = ['#e8483f', '#f28a2e', '#f6c93a', '#3fae5a', '#3cc4e8', '#3f7fe0', '#9a55d4', '#ef6aa8'];
  const UNIFORM = ['#d8433b', '#f28a2e', '#e2b322', '#3fae5a', '#3cc4e8', '#9a55d4', '#ef6aa8', '#5b6070'];
  const STAFF_COL = { 1: '#2fb5a8', 2: '#3f66c4', 3: '#2b3350' };
  const SKMAP = [0, 1, 2, 4];         // B's 4 skin tones onto A's 5

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:404-447
  // ------------------------------------------------------------- people
  const SKINS = ['#f7d7ba', '#ebb892', '#cf9163', '#a46c48', '#7c5034'];
  const HAIRS = ['#2e2019', '#5e3c20', '#91622f', '#dfb865', '#b85a2c', '#ababab', '#1b1b22', '#e8dcc0'];
  const SHOE = '#3b2c24';
  const LW = 64, LHH = 76, GX = 32, GY = 62, N = LW * LHH;   // logical scratch size & ground point

  // Head maps, facing right (fx = +1), columns -3..3, rows top->bottom.
  // h hair, s skin, e eye, . empty
  const HEADS = {
    short: [
      ['..hhh..', '.hhhhh.', '.hhsss.', '.hsses.', '..ssss.', '...ss..'],
      ['..hhh..', '.hhhhh.', '.hhhhh.', '.hhhhs.', '..hhhs.', '...ss..']],
    long: [
      ['..hhh..', '.hhhhh.', '.hhsss.', '.hhses.', '.hhsss.', '.hh.s..'],
      ['..hhh..', '.hhhhh.', '.hhhhh.', '.hhhhh.', '.hhhhh.', '.hhhhh.']],
    crop: [
      ['..hhh..', '.hhhss.', '.hssss.', '.hsses.', '..ssss.', '...ss..'],
      ['..hhh..', '.hhhhh.', '.hhhhh.', '.shhhs.', '..hhhs.', '...ss..']],
    bun: [
      ['.hhhh..', 'hhhhhh.', '.hhsss.', '.hsses.', '..ssss.', '...ss..'],
      ['..hhh..', '.hhhhhh', '.hhhhh.', '.hhhhs.', '..hhhs.', '...ss..']],
  };
  const STYLES = ['short', 'long', 'crop', 'bun'];
  // Hat overlays; the last two rows sit on head rows 0 and 1: c crown,
  // b brim / band, g badge, w bobble. (beanie: new, in A's manner)
  const HATS = {
    sun: [['..ccc..', '.ccccc.', 'bbbbbbb'], ['..ccc..', '.ccccc.', 'bbbbbbb']],
    cap: [['..ccc..', '.ccccc.', '.cccbbb'], ['..ccc..', '.ccccc.', 'bbccccc']],
    police: [['.ccccc.', '.ccgcc.', '.cbbbbb'], ['.ccccc.', '.ccccc.', '.bccccc']],
    beanie: [['...w...', '..ccc..', '.ccccc.', '.bbbbb.'], ['...w...', '..ccc..', '.ccccc.', '.bbbbb.']],
  };
  const HAT_OF = [null, 'cap', 'sun', 'beanie'];

  // Walk cycle: stride of [near, far] foot (px along facing), lift, body bob.
  const WALK = [
    { n: 0, f: 0, ln: 0, lf: 0, bob: 0, an: 0, af: 0 },
    { n: 2, f: -2, ln: 0, lf: -1, bob: 1, an: -1, af: 1 },
    { n: 0, f: 0, ln: 0, lf: 0, bob: 0, an: 0, af: 0 },
    { n: -2, f: 2, ln: -1, lf: 0, bob: 1, an: 1, af: -1 },
  ];

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:449-498
  // Per-pose rig in "facing right" terms. Hand positions are offsets from
  // the shoulder [along facing, down, outward from the body] for the near /
  // far arm. `jump` lifts the whole figure off the ground.
  function rig(pose, f, D) {
    const w = WALK[f];
    const A = D.armLen - 1, UP = -(D.headH + 1);
    const r = {
      bob: 0, sn: 0, sf: 0, ln: 0, lf: 0, nh: [0, A], fh: [0, A], jump: 0,
      sit: false, kneel: false, lean: 0, headDy: 0, mouth: false, handFace: false,
    };
    switch (pose) {
      case 'walk': case 'umbrella': case 'mow':
        r.bob = w.bob; r.sn = w.n; r.sf = w.f; r.ln = w.ln; r.lf = w.lf;
        r.nh = [w.an, A]; r.fh = [w.af, A];
        if (pose === 'umbrella') r.nh = [1, -1];
        if (pose === 'mow') { r.nh = [3, A - 2]; r.fh = [3, A - 2]; }
        break;
      case 'stand': r.sn = 0; r.sf = 0; break;
      case 'sit': r.sit = true; r.bob = 1; r.nh = [2, A - 1]; r.fh = [2, A - 1]; break;
      case 'hands-up': r.mouth = true; r.nh = [0, UP + (f & 1), 1]; r.fh = [0, UP + ((f + 1) & 1), 1]; break;
      case 'wave': r.nh = [[0, 1, 0, -1][f], UP, 1]; break;
      case 'eat': case 'drink':
        if (f === 1 || f === 2) { r.nh = [3, 0]; r.handFace = true; } else r.nh = [2, A - 2];
        break;
      case 'vomit':
        r.lean = 1; r.headDy = 2; r.bob = 1; r.nh = [2, A - 1]; r.fh = [2, A - 1];
        break;
      case 'sweep': {
        const s = [0, 1, 2, 1][f];
        r.nh = [1 + s, A - 1]; r.fh = [s, A - 2]; r.sn = 1; r.sf = -1;
        break;
      }
      case 'water': r.nh = [3, 1]; r.sn = 1; r.sf = -1; break;
      case 'fix':
        r.kneel = true; r.bob = 3;
        r.nh = [3, [-3, -1, 1, -1][f]];
        r.fh = [2, A - 2];
        break;
      case 'jump': r.jump = [0, 2, 3, 1][f]; r.nh = [0, UP, 1]; r.fh = [0, UP, 1]; r.mouth = f > 0; break;
      case 'juggle': r.nh = [2, [-1, 1, -1, 1][f]]; r.fh = [2, [1, -1, 1, -1][f]]; break;
    }
    return r;
  }

  const HUMAN = { legH: 6, torsoH: 6, headH: 6, half: 2, armLen: 5, sleeve: 2, armW: 1, legW: 2 };
  const MASCOT = { legH: 4, torsoH: 6, headH: 8, half: 3, armLen: 5, sleeve: 9, armW: 2, legW: 3 };
  // a child: short legs and body under a full-size head (new; A had none)
  const CHILD = { legH: 4, torsoH: 4, headH: 6, half: 2, armLen: 4, sleeve: 2, armW: 1, legW: 2 };

  // Costume palettes and head maps (facing right, columns -4..4), indexed by
  // the fused costume id (G.peepLook.costumeOf). Rabbit, panda, tiger, knight
  // and the moon walker (gold visor) adapted from Lift Hill Tycoon (MIT),
  // src/05_sprites.js:503-555; bear, clown, robot and dinosaur are new, in
  // the same manner, for the fused costumes A never had.
  const COSTUMES = [
    { id: 'bear',
      pal: { b: '#b57c46', B: '#9a6537', i: '#7a4a28', m: '#f1dcb8', k: '#2a2c36', e: '#2a2c36' },
      head: [['.bb...bb.', '.bibbbib.', '.bbbbbbb.', '.bbbebeb.', '.bbbmmmk.', '.bbbmmmB.', '.BbbbbbB.', '..BBBBB..'],
        ['.bb...bb.', '.bbbbbbb.', '.bbbbbbb.', '.bbbbbbb.', '.bbbbbbb.', '.bbbbbbB.', '.BbbbbbB.', '..BBBBB..']],
      torso: '#b57c46', belly: '#e2c39a', arm: '#b57c46', leg: '#9a6537', shoe: '#6e4524', tail: '#9a6537' },
    { id: 'clown',
      pal: { r: '#e8483f', g: '#3fae5a', b: '#3f7fe0', w: '#fbf6f0', W: '#e6dcd2', e: '#2a2c36', n: '#e8302a', m: '#c8302a' },
      head: [['....g....', '.r.ggg.b.', 'rrgggggbb', 'rrwwwwwbb', '.rwwwewe.', '.wwwwwwn.', '.WwwmmmW.', '..WWWWW..'],
        ['....g....', '.r.ggg.b.', 'rrgggggbb', 'rrgggggbb', 'rrrgggbbb', '.rrgggbb.', '.WwwwwwW.', '..WWWWW..']],
      torso: '#ef6aa8', dots: ['#f6c93a', '#3cc4e8'], band: '#fbfaf5', arm: '#ef6aa8', leg: '#f6c93a', shoe: '#e8302a', hand: '#fbf6f0' },
    { id: 'rabbit',
      pal: { w: '#f6f0f4', W: '#dcd2da', p: '#f2a2bc', e: '#3a2030', n: '#e8708e' },
      head: [['..w.w....', '..wpwp...', '..wpwp...', '..wwww...', '.wwwwww..', '.wwwwew..', '.Wwwwwwn.', '.WWwwww..', '..WWWW...'],
        ['...w.w...', '...wwwp..', '...wwwp..', '..wwwww..', '.wwwwww..', '.wwwwww..', '.Wwwwwww.', '.WWwwwW..', '..WWWW...']],
      torso: '#f6f0f4', belly: '#f2c2d2', arm: '#f6f0f4', leg: '#f6f0f4', shoe: '#f2a2bc', tail: '#ffffff' },
    { id: 'panda',
      pal: { w: '#f4f4ee', W: '#d8d8d2', k: '#26262a', e: '#f4f4ee', p: '#e89aa8' },
      head: [['..kk.kk..', '.kwwwwwk.', '.wwwwwww.', '.wwkwwkw.', '.wwkewke.', '.wwwwwkW.', '.WwwwwwW.', '..WWWWW..'],
        ['..kk.kk..', '.kwwwwwk.', '.wwwwwww.', '.wwwwwww.', '.wwwwwww.', '.wwwwwwW.', '.WwwwwwW.', '..WWWWW..']],
      torso: '#f4f4ee', arm: '#26262a', leg: '#26262a', shoe: '#26262a', band: '#26262a' },
    { id: 'tiger',
      pal: { o: '#ee8a2a', O: '#c86a1a', k: '#2a1a14', w: '#f8ecd8', e: '#2a1a14', p: '#e87888' },
      head: [['.oo...oo.', '.okooook.', '.ooooooo.', '.okoooko.', '.ooowewk.', '.oowwwwp.', '.Ooowww..', '..OOOO...'],
        ['.oo...oo.', '.okooook.', '.ooookoo.', '.okoooko.', '.ooookoo.', '.okoooko.', '.OoooooO.', '..OOOO...']],
      torso: '#ee8a2a', belly: '#f8ecd8', arm: '#ee8a2a', leg: '#ee8a2a', shoe: '#c86a1a', stripes: '#2a1a14', tail: '#ee8a2a' },
    { id: 'knight',
      pal: { s: '#c8ccd4', S: '#9ea4ae', d: '#6c727c', k: '#1e2024', r: '#d8302a', R: '#a01e1a' },
      head: [['...rr....', '..rRr....', '..sssss..', '.ssssssS.', '.sskkkkk.', '.ssssssS.', '.SsssssS.', '..SSSSS..'],
        ['....rr...', '....rRr..', '..sssss..', '.ssssssS.', '.ssssssS.', '.ssssssS.', '.SsssssS.', '..SSSSS..']],
      torso: '#c8ccd4', tabard: '#2a58b8', arm: '#9ea4ae', leg: '#9ea4ae', shoe: '#6c727c', emblem: '#f0d040', hand: '#6c727c' },
    { id: 'robot',
      pal: { m: '#cfd6de', M: '#9aa3ad', d: '#5b6070', v: '#1f2536', c: '#3cc4e8', r: '#e8483f' },
      head: [['....r....', '....d....', '.mmmmmmM.', '.mmvvvvM.', '.mmvcvcM.', '.mmmmmmM.', '.mmdmdmM.', '..MMMMM..'],
        ['....r....', '....d....', '.mmmmmmM.', '.mmmmmmM.', '.mdddddM.', '.mmmmmmM.', '.mmmmmmM.', '..MMMMM..']],
      torso: '#cfd6de', panel: '#5b6070', arm: '#9aa3ad', leg: '#7a8aa0', shoe: '#5b6070', hand: '#7a8aa0', key: '#e2b322' },
    { id: 'dinosaur',
      pal: { v: '#8461cc', V: '#6a4aa8', y: '#f6c93a', w: '#fbfaf5', k: '#2a2c36', m: '#4a2e80' },
      head: [['..y.y....', '.yvvvv...', '.vvvvvvv.', '.vvvwkvvv', '.vvvvvvvv', '.vvvvmmmV', '.VvvvvvV.', '..VVVVV..'],
        ['...y.y...', '..yvvvy..', '.vvvvvvv.', '.vvvvvvv.', '.vvvvvvv.', '.vvvvvvV.', '.VvvvvvV.', '..VVVVV..']],
      torso: '#8461cc', belly: '#e3d6f6', arm: '#8461cc', leg: '#8461cc', shoe: '#6a4aa8', bigTail: '#8461cc', spikes: '#f6c93a' },
    { id: 'moon',
      pal: { w: '#f2f2f6', W: '#c8c8d2', v: '#c8902a', V: '#f0d070', g: '#e8b84a' },
      head: [['..wwwww..', '.wwwwwww.', 'wwwwwvvW.', 'wwwwvVvvW', 'wwwwvvvvW', 'Wwwwwvvv.', '.WwwwwwW.', '..WWWWW..'],
        ['..wwwww..', '.wwwwwww.', 'wwwwwwwwW', 'wwwwwwwwW', 'wwwwwwwwW', 'WwwwwwwwW', '.WwwwwwW.', '..WWWWW..']],
      torso: '#f2f2f6', arm: '#f2f2f6', leg: '#f2f2f6', shoe: '#6a6a78', patch: '#e86a2a', pack: '#c8c8d2', hand: '#c8c8d2' },
  ];

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:575-626
  // Held items at logical scale, drawn around hand point (hx, hy); fx = facing.
  function drawHandItem(b, id, hx, hy, fx, color) {
    const P = (x, y, c) => b.px(hx + x * fx, hy + y, pkc(c));
    switch (id) {
      case 'burger':
        P(0, -1, '#d89a48'); P(1, -1, '#e8b060'); P(-1, -1, '#d89a48');
        P(-1, 0, '#6a3a1a'); P(0, 0, '#58a030'); P(1, 0, '#6a3a1a');
        P(0, 1, '#c88838'); P(1, 1, '#c88838'); P(-1, 1, '#b07830'); break;
      case 'drink': {
        const c = color || '#e03a3a';
        P(1, -3, '#f4f4f4'); P(0, -2, c); P(1, -2, c); P(0, -1, c); P(1, -1, '#f4f4f4'); P(0, 0, c); P(1, 0, c); break;
      }
      case 'ice_cream':
        P(0, -3, '#f8c8d8'); P(1, -3, '#f8b0c8'); P(0, -2, '#f8e8d0'); P(1, -2, '#f8c8d8');
        P(0, -1, '#d8a050'); P(1, -1, '#c89040'); P(0, 0, '#c89040'); break;
      case 'cotton_candy':
        P(-1, -4, '#f8b8d8'); P(0, -4, '#f8c8e0'); P(1, -4, '#f0a0c8'); P(-1, -3, '#f0a8d0'); P(0, -3, '#f8c8e0');
        P(1, -3, '#f0a0c8'); P(0, -5, '#f8d0e8'); P(0, -2, '#e8e0d0'); P(0, -1, '#e8e0d0'); break;
      case 'pizza':
        P(0, -1, '#e8a040'); P(1, -1, '#f0d060'); P(2, -1, '#f0d060'); P(1, 0, '#d84030'); P(0, 0, '#e8a040'); P(1, 1, '#f0d060'); break;
      case 'popcorn':
        P(0, -2, '#f8f0c0'); P(1, -2, '#f8e8a0'); P(0, -1, '#e03030'); P(1, -1, '#f4f4f4'); P(0, 0, '#f4f4f4'); P(1, 0, '#e03030'); break;
      case 'hot_dog':
        P(-1, 0, '#d8a050'); P(0, 0, '#d8a050'); P(1, 0, '#d8a050'); P(2, 0, '#b86030');
        P(-1, -1, '#b84030'); P(0, -1, '#e8d040'); P(1, -1, '#b84030'); break;
      case 'fries':
        P(0, -2, '#f0d060'); P(1, -3, '#f0d060'); P(1, -2, '#e8c040'); P(0, -1, '#e03030'); P(1, -1, '#e03030'); P(0, 0, '#c02020'); P(1, 0, '#c02020'); break;
      case 'map':
        P(0, -1, '#f4ecd0'); P(1, -1, '#9ad07a'); P(2, -1, '#f4ecd0'); P(0, 0, '#7ab0e0'); P(1, 0, '#f4ecd0'); P(2, 0, '#e0d4b0'); break;
      case 'plush': {          // new: the fused souvenir, a small plush toy in the item colour
        const c = color || '#e8c070', d = hex(tone(c, 0.72));
        P(0, -3, d); P(1, -3, d); P(0, -2, c); P(1, -2, c); P(0, -1, c); P(1, -1, d); P(0, 0, c); P(1, 0, d); break;
      }
      case 'toolbox':
        P(0, 0, '#303030'); P(-1, 1, '#d03a2a'); P(0, 1, '#e04a3a'); P(1, 1, '#d03a2a'); P(2, 1, '#a02a1a');
        P(-1, 2, '#b02a1a'); P(0, 2, '#c03a2a'); P(1, 2, '#b02a1a'); P(2, 2, '#902010'); break;
      case 'wrench':
        P(0, -1, '#a8acb4'); P(0, -2, '#c8ccd4'); P(0, -3, '#a8acb4'); P(-1, -4, '#c8ccd4'); P(1, -4, '#c8ccd4'); break;
    }
  }

  // ------------------------------------------------------- look decode
  // B's packed look (G.peepLook) -> A's person context. Hair style and
  // height (A took them from a hash of the look) follow from the look's
  // hair, skin and trousers bits, so they stay the same for one guest.
  function personCtx(look) {
    const o = L.unpack(look);
    const si = SKMAP[o.skin & 3];
    const c = {
      kind: 'guest', staff: o.staff, child: o.child && !o.staff ? 1 : 0,
      skin: SKINS[si], hair: HAIRS[o.hair % 6],
      style: STYLES[(o.hair * 5 + o.skin * 3 + o.child) & 3],
      tall: !o.child && (o.trousers + o.hair) % 3 === 0 ? 1 : 0,
      shirt: L.SHIRT_HEX[o.shirt % L.SHIRT_HEX.length], pants: TROUSERS[o.trousers % TROUSERS.length],
      shoe: SHOE, hat: null, hatStyle: null, costume: null, cid: -1, overalls: null, badge: false,
      item: o.item, itemCol: o.itemCol,
    };
    const uc = o.shirt & 8 ? UNIFORM[o.shirt & 7] : STAFF_COL[o.staff];
    if (o.staff === 1) {            // handyman: shirt and cap in the uniform colour
      c.kind = 'handyman'; c.shirt = uc; c.pants = '#40445a'; c.hat = uc; c.hatStyle = 'cap'; c.tall = 0;
    } else if (o.staff === 2) {     // mechanic: overalls in the uniform colour
      c.kind = 'mechanic'; c.shirt = '#dcdcd4'; c.pants = uc; c.overalls = uc; c.tall = 0;
    } else if (o.staff === 3) {     // security: uniform, police hat, badge
      c.kind = 'security'; c.shirt = uc; c.pants = hex(tone(uc, 0.8)); c.hat = uc; c.hatStyle = 'police'; c.badge = true; c.tall = 0; c.style = 'crop';
    } else if (o.staff === 4) {
      c.kind = 'entertainer'; c.cid = COSTUMES[o.shirt & 15] ? o.shirt & 15 : 0; c.costume = COSTUMES[c.cid]; c.tall = 0;
    } else if (o.hat) {
      c.hat = HATC[o.hatCol & 3]; c.hatStyle = HAT_OF[o.hat];
    }
    if (o.staff) c.item = 0;
    return c;
  }

  // B pose -> A pose and A frame per B frame. QUEUE stands; CHEER is A's
  // hands-up; SICK A's vomit (its first frame is the retch).
  const PMAP = [];
  PMAP[PO.STAND] = ['stand', [0, 0, 0, 0]];
  PMAP[PO.WALK] = ['walk', [1, 2, 3, 0]];
  PMAP[PO.SIT] = ['sit', [0, 0, 0, 0]];
  PMAP[PO.QUEUE] = ['stand', [0, 0, 0, 0]];
  PMAP[PO.CHEER] = ['hands-up', [0, 1, 0, 1]];
  PMAP[PO.SICK] = ['vomit', [1, 2, 1, 2]];
  PMAP[PO.SWEEP] = ['sweep', [0, 2, 0, 2]];
  PMAP[PO.FIX] = ['fix', [0, 2, 0, 2]];
  PMAP[PO.WATER] = ['water', [0, 2, 0, 2]];
  PMAP[PO.MOW] = ['mow', [1, 3, 1, 3]];
  PMAP[PO.EAT] = ['eat', [1, 0, 1, 0]];
  PMAP[PO.DRINK] = ['drink', [1, 0, 1, 0]];
  PMAP[PO.WAVE] = ['wave', [1, 3, 1, 3]];
  PMAP[PO.JUMP] = ['jump', [0, 2, 0, 2]];
  PMAP[PO.JUGGLE] = ['juggle', [0, 1, 0, 1]];
  const FOODS = ['burger', 'hot_dog', 'fries', 'popcorn', 'pizza', 'ice_cream', 'cotton_candy', 'burger'];
  /** Poses that may hold a carried item (the flat kit's rule). */
  function holds(pose) { return pose <= PO.QUEUE ? pose !== PO.SIT : pose >= PO.EAT && pose <= PO.JUMP; }

  /**
   * The shape of a figure: everything that moves pixels, nothing that only
   * colours them. bp: B pose; bf: B frame; stride: B walk frame or -1; vd:
   * screen facing (0 up-right, 1 down-right, 2 down-left, 3 up-left).
   */
  function shapeOf(c, bp, bf, stride, vd) {
    const m = PMAP[bp] || PMAP[PO.STAND];
    let pose = m[0];
    const frame = m[1][bf & 3];
    const umb = c.item === L.ITEM.UMBRELLA && holds(bp) && bp !== PO.EAT && bp !== PO.DRINK && bp !== PO.JUMP && bp !== PO.WAVE;
    if (umb && pose === 'walk') pose = 'umbrella';
    const st = stride >= 0 && bp !== PO.WALK && bp !== PO.JUMP && holds(bp) ? (stride + 1) & 3 : -1;
    const kind = c.costume ? 'm' + c.cid : c.kind;
    return {
      pose, frame, st, umb, dir: (vd + 3) & 3, child: c.child, tall: c.tall, kind,
      id: pose + frame + ',' + st + ',' + vd + ',' + c.child + c.tall + (umb ? 'u' : '') + ',' + kind,
    };
  }

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:654-858
  // Draw one human (or mascot) into the layer Bufs of `ly`: legs into
  // ly.legs, arms, torso and tools into ly.torso, the head into ly.head (the
  // look's own) and ly.head0 (a plain head, short hair and no hat, the
  // stand-in the legs and torso parts are outlined against). dir: A's screen
  // dir (0 down-right .. 3 up-right).
  function drawFigure(ly, c, S) {
    const mascot = !!c.costume;
    const D = mascot ? MASCOT : c.child ? CHILD : HUMAN;
    const cos = mascot ? c.costume : null;
    const dir = S.dir, pose = S.pose, frame = S.frame;
    const front = dir === 0 || dir === 1;
    const fx = dir === 0 || dir === 3 ? 1 : -1;
    const nearSX = front ? -fx : fx;           // screen side of the near (right) limbs
    const R0 = rig(pose, frame, D);
    if (S.st >= 0) { const w = WALK[S.st]; R0.bob = w.bob; R0.sn = w.n; R0.sf = w.f; R0.ln = w.ln; R0.lf = w.lf; }
    if (S.umb && pose !== 'umbrella') R0.nh = [1, -1];
    const Rg = R0;
    const X = (x) => GX + x;                    // screen column
    const legH = D.legH + (mascot ? 0 : c.tall);
    const footRow = GY - 1 - Rg.jump;
    const hipRow = footRow - legH + Rg.bob;     // first leg row
    const torsoTop = hipRow - D.torsoH;
    const hb = torsoTop + Rg.headDy;            // the row the head stands on
    const leanX = Math.round(Rg.lean * fx * 2);
    const hb0 = GY - 1 - D.legH - D.torsoH;     // ... standing, not tall

    const rShirt = ramp(mascot ? cos.torso : c.shirt);
    const rPants = ramp(mascot ? cos.leg : c.pants);
    const rSkin = ramp(c.skin);
    const rArm = mascot ? ramp(cos.arm) : rShirt;
    const rShoe = ramp(mascot ? cos.shoe : c.shoe);

    // ---- legs
    let b = ly.legs;
    const legCols = (side) => {
      const out = [];
      for (let i = 0; i < D.legW; i++) out.push(side < 0 ? -D.legW + i : 1 + i);
      return out;
    };
    const drawLeg = (near) => {
      const side = near ? nearSX : -nearSX;
      const cols = legCols(side);
      const stride = near ? Rg.sn : Rg.sf, lift = near ? Rg.ln : Rg.lf;
      const leftLeg = side < 0;
      const base = near ? 0 : -1;
      if (Rg.sit) {
        if (!front) { // seen from behind: only the seat of the pants
          for (const cx of cols) b.px(X(cx), hipRow, rPants[4 + base]);
          return;
        }
        const kneeX = cols.map((cx) => cx + fx * 3);
        for (let k = 0; k <= 3; k++) for (const cx of cols) {
          b.px(X(cx + fx * k), hipRow, rPants[(leftLeg ? 5 : 4) + base]);
          b.px(X(cx + fx * k), hipRow + 1, rPants[(leftLeg ? 4 : 3) + base]);
        }
        for (let y = hipRow + 2; y < footRow; y++) for (const kx of kneeX) b.px(X(kx), y, rPants[(leftLeg ? 4 : 3) + base]);
        for (const kx of kneeX) b.px(X(kx), footRow, rShoe[4]);
        b.px(X(kneeX[fx > 0 ? kneeX.length - 1 : 0] + fx), footRow, rShoe[4]);
        return;
      }
      if (Rg.kneel) {
        if (near) { // knee on the ground, shin trailing back
          for (let y = hipRow; y < footRow; y++) for (const cx of cols) b.px(X(cx + fx), y, rPants[(leftLeg ? 5 : 4) + base]);
          for (let k = 0; k < 3; k++) b.px(X(cols[0] + fx - fx * k), footRow, rPants[3]);
          b.px(X(cols[0] - fx * 3 + fx), footRow, rShoe[4]);
        } else {  // foot planted forward, knee up
          for (let k = 0; k <= 3; k++) for (const cx of cols) b.px(X(cx + fx * k), hipRow, rPants[3 + base]);
          for (let y = hipRow + 1; y < footRow; y++) for (const cx of cols) b.px(X(cx + fx * 3), y, rPants[3 + base]);
          for (const cx of cols) b.px(X(cx + fx * 3), footRow, rShoe[3]);
          b.px(X(cols[fx > 0 ? cols.length - 1 : 0] + fx * 4), footRow, rShoe[3]);
        }
        return;
      }
      const top = hipRow, bot = footRow + lift;
      for (let y = top; y < bot; y++) {
        const t = (y - top + 1) / (bot - top);
        const sx = Math.round(fx * stride * t);
        cols.forEach((cx, i) => b.px(X(cx + sx), y, rPants[(leftLeg ? (i ? 4 : 5) : (i ? 3 : 4)) + base]));
      }
      const sx = Math.round(fx * stride);
      cols.forEach((cx) => b.px(X(cx + sx), bot, rShoe[4]));
      b.px(X((fx > 0 ? cols[cols.length - 1] : cols[0]) + sx + fx), bot, rShoe[3]);
    };
    drawLeg(false);
    drawLeg(true);

    // ---- torso (per-row lean toward facing)
    b = ly.torso;
    const drawTorso = () => {
      const h = D.torsoH, half = D.half;
      if (mascot && cos.bigTail) {            // a heavy tail behind, toward the back (new)
        const rt = ramp(cos.bigTail);
        for (let k = 0; k < 4; k++) {
          const x = -fx * (half + 1 + k), y = hipRow - 2 + k;
          b.px(X(x), y, rt[front ? 4 : 5]); b.px(X(x), y + 1, rt[3]);
          if (k < 2) b.px(X(x), y - 1, rt[front ? 5 : 6]);
          if (k & 1) b.px(X(x), y - (k < 2 ? 2 : 1), pkc(cos.spikes));
        }
      }
      for (let j = 0; j < h; j++) {
        const y = torsoTop + j;
        const lean = Math.round(Rg.lean * fx * (1 - j / h) * 1.5);
        for (let x = -half; x <= half; x++) {
          let col = x === -half ? 6 : x === half ? 4 : 5;
          if ((x === -half || x === half) && j === 0) col = x === -half ? 5 : 4;   // round shoulders
          let rr = rShirt;
          if (!mascot && c.overalls && j >= 2) rr = ramp(c.overalls);
          if (!mascot && c.overalls && j < 2 && (x === -1 || x === 1)) rr = ramp(c.overalls);   // straps
          if (mascot) {
            if (cos.belly && Math.abs(x - fx) <= 1 && j >= 1 && front) rr = ramp(cos.belly);
            if (cos.tabard && Math.abs(x) <= 1 && j >= 1 && front) rr = ramp(cos.tabard);
            if (cos.stripes && ((j + (x & 1)) % 3 === 0)) rr = ramp(cos.stripes);
            if (cos.dots && j >= 1 && ((x + 3 * j) & 3) === 0) rr = ramp(cos.dots[j & 1]);
            if (cos.panel && front && Math.abs(x - fx) <= 1 && j >= 1 && j <= 3) rr = ramp(cos.panel);
          }
          b.px(X(x + lean), y, rr[col]);
        }
      }
      // details
      if (!mascot) {
        if (front && !c.overalls) b.px(X(fx), torsoTop, rSkin[5]);                   // collar
        if (c.badge && front) b.px(X(-fx), torsoTop + 2, pkc('#f0d040'));           // security badge
        if (c.overalls && front) b.px(X(0), torsoTop + 3, ramp(c.overalls)[6]);      // bib pocket
      } else {
        if (cos.band) for (let x = -D.half; x <= D.half; x++) b.px(X(x), torsoTop, ramp(cos.band)[x < 0 ? 5 : 4]);
        if (cos.emblem && front) { b.px(X(0), torsoTop + 2, pkc(cos.emblem)); b.px(X(0), torsoTop + 3, pkc(cos.emblem)); }
        if (cos.patch && front) b.px(X(-fx * 2), torsoTop + 1, pkc(cos.patch));
        if (cos.panel && front) { b.px(X(fx - 1), torsoTop + 2, pkc('#f6c93a')); b.px(X(fx + 1), torsoTop + 2, pkc('#3fae5a')); }
        if (cos.pack && !front) for (let j = 1; j < 5; j++) for (let x = -2; x <= 2; x++) b.px(X(x), torsoTop + j, ramp(cos.pack)[x < 0 ? 6 : x > 1 ? 4 : 5]);
        if (cos.key && !front) { const rk = ramp(cos.key); b.px(X(0), torsoTop + 2, rk[4]); b.px(X(-1), torsoTop + 1, rk[6]); b.px(X(1), torsoTop + 1, rk[5]); b.px(X(-1), torsoTop + 3, rk[5]); b.px(X(1), torsoTop + 3, rk[4]); }
        if (cos.spikes && !front) for (let j = 0; j < D.torsoH; j += 2) b.px(X(0), torsoTop + j, pkc(cos.spikes));
        if (cos.tail && !front) { b.px(X(-fx * 1), hipRow, pkc(cos.tail)); b.px(X(-fx * 1), hipRow + 1, pkc(cos.tail)); }
      }
    };

    // ---- arms
    const shY = torsoTop + (mascot ? 1 : 0);
    const shoulder = (near) => [(near ? nearSX : -nearSX) * (D.half + 1), shY];
    const hands = {};
    const drawArm = (near) => {
      const [sx, sy] = shoulder(near);
      const h = near ? Rg.nh : Rg.fh;
      const hx = sx + fx * h[0] + Math.sign(sx) * (h[2] || 0), hy = sy + h[1];
      hands[near ? 'n' : 'f'] = [X(hx), hy];
      const dark = near ? 0 : -1;
      const leftSide = sx < 0;
      let n = 0;
      const pts = [];
      b.line(X(sx), sy, X(hx), hy, (x, y) => { pts.push([x, y]); return 0; });
      for (const [x, y] of pts) {
        const last = n === pts.length - 1;
        const rr = n < D.sleeve && !last ? rArm : (mascot ? rArm : rSkin);
        const idx = (leftSide ? 5 : 4) + dark;
        b.px(x, y, rr[idx]);
        if (D.armW === 2) b.px(x + (leftSide ? 1 : -1), y, rr[idx - 1 + (leftSide ? 1 : 0)]);
        n++;
      }
      if (mascot) { const [x, y] = pts[pts.length - 1]; b.px(x, y, (cos.hand ? ramp(cos.hand) : rArm)[4 + dark]); }
    };

    drawArm(false);
    drawTorso();
    drawArm(true);
    drawHead(ly.head, c, front, fx, hb, leanX, Rg.mouth, D);
    if (ly.head0) drawHead(ly.head0, mascot ? c : PLAIN, front, fx, hb, leanX, false, D);
    return { hands, fx, front, torsoTop, headTop: hb - D.headH, hipRow, footRow, R: Rg, D, nearSX, dx: leanX, dy: hb - hb0 };
  }
  const PLAIN = { style: 'short', hat: null, skin: SKINS[0], hair: HAIRS[0] };

  // ---- head from map (row hb is the top row of the torso)
  function drawHead(b, c, front, fx, hb, leanX, mouth, D) {
    const X = (x) => GX + x;
    if (c.costume) {
      const cos = c.costume, map = cos.head[front ? 0 : 1], pal = cos.pal;
      const rows = map.length, top = hb - rows + 1;
      for (let j = 0; j < rows; j++) for (let i = 0; i < map[j].length; i++) {
        const ch = map[j][i];
        if (ch === '.') continue;
        let col = pal[ch];
        if (ch === 'e' && !front) continue;
        if (mouth && front && j === rows - 3 && i === 5) col = '#6a1a1a';
        b.px(X((i - 4) * fx + leanX), top + j, pkc(col));
      }
      return;
    }
    const headTop = hb - D.headH;
    const map = HEADS[c.style][front ? 0 : 1];
    const rS = ramp(c.skin), rH = ramp(c.hair);
    for (let j = 0; j < map.length; j++) for (let i = 0; i < 7; i++) {
      const ch = map[j][i];
      if (ch === '.') continue;
      const x = (i - 3) * fx + leanX, sx = X(x);
      let col;
      if (ch === 'h') col = rH[j === 0 ? 6 : (x < -1 ? 6 : x > 1 ? 4 : 5)];
      else if (ch === 's') col = rS[x <= -2 ? 6 : x >= 2 ? 4 : 5];
      else if (ch === 'e') col = pkc('#2a1a1a');
      if (mouth && front && j === 4 && i === 5) col = pkc('#7a2020');
      b.px(sx, headTop + j, col);
    }
    if (c.style === 'long' && front) { b.px(X(-2 * fx + leanX), hb, rH[4]); b.px(X(-fx + leanX), hb, rH[5]); }
    if (c.style === 'long' && !front) for (let x = -2; x <= 2; x++) b.px(X(x + leanX), hb, rH[x < 0 ? 5 : 4]);
    if (c.hat) {
      const hm = HATS[c.hatStyle][front ? 0 : 1], rHt = ramp(c.hat), y0 = headTop + 1 - (hm.length - 1);
      for (let j = 0; j < hm.length; j++) for (let i = 0; i < 7; i++) {
        const ch = hm[j][i];
        if (ch === '.') continue;
        const x = (i - 3) * fx + leanX;
        const col = ch === 'g' ? pkc('#f0d040') : ch === 'w' ? pkc('#f4f4f0') : ch === 'b' ? rHt[x < 0 ? 4 : 3] : rHt[x < 0 ? 6 : x > 1 ? 4 : 5];
        b.px(X(x), y0 + j, col);
      }
    }
  }

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:861-962
  // Staff tools (torso layer), carried items (item layer) and the effects
  // drawn after the outline (fx layers: water, vomit, the balloon string).
  function drawProps(ly, c, S, F) {
    const { hands, fx } = F, pose = S.pose, frame = S.frame;
    const hn_ = hands.n;
    let b = ly.torso;
    if (c.kind === 'handyman' && (pose === 'walk' || pose === 'stand' || pose === 'sweep')) {
      const sweep = pose === 'sweep';
      const s = sweep ? [0, 1, 2, 1][frame] : 0;
      const bx = sweep ? hn_[0] + fx * (2 + s) : hn_[0] + fx * 1, by = F.footRow;
      const tx = sweep ? hn_[0] - fx * 2 : hn_[0] - fx * 1, ty = sweep ? hn_[1] - 3 : hn_[1] - 8;
      const ex = sweep ? bx : hn_[0] + fx * 1, ey = sweep ? by - 1 : hn_[1] + 3;
      b.line(tx, ty, ex, ey, pkc('#a0703a'));
      if (sweep) {
        for (let k = -1; k <= 2; k++) b.px(bx + k * fx, by, pkc(k === 2 ? '#a0782a' : '#d8b048'));
        b.px(bx, by - 1, pkc('#c09838'));
      } else {
        b.px(ex, ey + 1, pkc('#d8b048')); b.px(ex + fx, ey + 1, pkc('#c09838')); b.px(ex, ey + 2, pkc('#c09838'));
      }
    }
    if (c.kind === 'handyman' && pose === 'water') {
      const [x, y] = hn_;
      const cg = ramp('#4a9a5a');
      b.rect(x - (fx > 0 ? 0 : 2), y - 1, 3, 3, (px) => cg[px === x ? 6 : 5]);
      b.px(x + fx * 3, y - 1, cg[4]); b.px(x + fx * 4, y - 2, cg[4]);   // spout
      b.px(x - fx, y - 2, cg[3]);                                       // handle
      const sx = x + fx * 5, sy = y - 1, w = pk(120, 190, 255);
      const drops = [[0, 1], [1, 3], [1, 5], [2, 7]];
      for (let k = 0; k < drops.length; k++) { const d = drops[(k + frame) % 4]; ly.tfx.px(sx + fx * d[0], sy + d[1] + (k & 1), w); }
    }
    if (c.kind === 'handyman' && pose === 'mow') {
      const [x, y] = hn_;
      const mx = x + fx * 3, my = F.footRow - 2;
      const cr = ramp('#d03a2a'), ck = ramp('#303030');
      b.line(x, y, mx, my, ck[5]);
      b.rect(mx - (fx > 0 ? 0 : 4), my, 5, 2, (px, py) => cr[py === my ? 6 : 4]);
      b.px(mx + fx * 0, F.footRow, ck[4]); b.px(mx + fx * 4, F.footRow, ck[4]);
      b.px(mx + fx * 2, my - 1, cr[5]);
    }
    if (c.kind === 'mechanic') {
      if (pose === 'fix') drawHandItem(b, 'wrench', hn_[0], hn_[1], fx);
      else if (pose === 'walk' || pose === 'stand') drawHandItem(b, 'toolbox', hn_[0], hn_[1] + 1, fx);
      if (pose === 'fix') drawHandItem(b, 'toolbox', GX + fx * 6, GY - 3, fx);
    }
    if (c.costume && pose === 'juggle') {
      const cols = ['#e83a3a', '#f0d040', '#3a8ae8'];
      const pts = [[0, -6], [2, -8], [4, -6], [2, -4]];
      for (let k = 0; k < 3; k++) { const p = pts[(frame + k) & 3]; b.px(GX + fx * (p[0] - 1), F.headTop + 2 + p[1], pkc(cols[k])); }
    }
    if (pose === 'vomit' && frame > 0) {
      const hx = GX + fx * 4, hy = F.headTop + 5;
      const g1 = pk(150, 190, 40), g2 = pk(120, 160, 30);
      for (let y = hy; y < GY; y++) if ((y + frame) % 3 !== 0 || frame > 1) ly.tfx.px(hx + ((y & 1) ? fx : 0), y, (y & 1) ? g1 : g2);
      if (frame >= 2) { ly.tfx.px(hx - 1, GY - 1, g1); ly.tfx.px(hx + 1, GY - 1, g2); ly.tfx.px(hx + 2 * fx, GY - 1, g1); }
    }
    // ---- the guest's carried item (item layer)
    const it = itemOf(c, S);
    if (!it) return;
    b = ly.item;
    const col = ITEMC[c.itemCol & 7];
    if (it === L.ITEM.UMBRELLA) {
      const [x, y] = hn_;
      const top = F.headTop - 5;
      b.line(x, y, x, top + 3, pkc('#4a3a2a'));
      const cu = ramp(col);
      b.ell(x + 0.5, top + 3, 6.5, 3.5, (px, py) => (py > top + 3 ? 0 : cu[px < x - 2 ? 6 : px > x + 2 ? 4 : 5]));
      for (let k = -6; k <= 6; k += 4) b.px(x + k, top + 3, cu[3]);
      b.px(x, top - 1, pkc('#4a3a2a'));
    } else if (it === L.ITEM.BALLOON) {
      const [x, y] = hn_;
      const bx = x + fx * 1, by = F.headTop - 9;
      const cb = ramp(col);
      b.ell(bx + 0.5, by - 1.5, 3, 3.6, (px, py, dx, dy) => cb[dx < -0.1 && dy < -0.1 && dx > -0.8 && dy > -0.8 ? 6 : dx > 0.35 || dy > 0.45 ? 4 : 5]);
      b.px(bx - 1, by - 3, cb[7]);
      b.px(bx, by + 2, cb[3]);
      ly.ifx.line(x, y - 1, bx, by + 3, pk(70, 70, 74, 210));
    } else {
      const id = it === L.ITEM.FOOD ? FOODS[c.itemCol & 7] : it === L.ITEM.DRINK ? 'drink' : it === L.ITEM.MAP ? 'map' : 'plush';
      drawHandItem(b, id, hn_[0], hn_[1], fx, it === L.ITEM.DRINK || it === L.ITEM.SOUVENIR ? col : null);
    }
  }
  /** The item the figure shows (0: none in this pose / facing). */
  function itemOf(c, S) {
    const it = c.item;
    if (!it || !S.holds) return 0;
    if (S.R && S.R.handFace && !(S.dir === 0 || S.dir === 1)) return 0;     // at his mouth, behind his head
    return it;
  }

  // ------------------------------------------------------- the layers
  // Scratch Bufs, reused (building is synchronous).
  const NAMES = ['legs', 'torso', 'head', 'head0', 'item', 'tfx', 'ifx'];
  const scratch = {};
  NAMES.forEach((n) => { scratch[n] = new Buf(LW, LHH); });
  function layers(look, bp, bf, stride, vd) {
    const c = personCtx(look), S = shapeOf(c, bp, bf, stride, vd);
    S.holds = holds(bp);
    for (const n of NAMES) scratch[n].d.fill(0);
    const F = drawFigure(scratch, c, S);
    S.R = F.R;
    drawProps(scratch, c, S, F);
    return { c, S, F, ly: scratch };
  }

  // Composite of layer Bufs (later wins) and A's outline(), with the owner
  // of every pixel: each outline pixel belongs to the layer whose pixel
  // A's rule takes its colour from (up, left: dark; down, right: lit).
  const own = new Int8Array(N), ocol = new Uint32Array(N), oown = new Int8Array(N), olin = new Uint32Array(N);
  function composite(list) {
    own.fill(-1); oown.fill(-1);
    for (let p = 0; p < list.length; p++) {
      const d = list[p].d;
      for (let i = 0; i < N; i++) if (d[i]) { own[i] = p; ocol[i] = d[i]; }
    }
    for (let y = 0; y < LHH; y++) for (let x = 0; x < LW; x++) {
      const i = y * LW + x;
      if (own[i] >= 0) continue;
      let j = -1, lit = 0;
      if (y > 0 && own[i - LW] >= 0 && opq(ocol[i - LW])) j = i - LW;
      else if (x > 0 && own[i - 1] >= 0 && opq(ocol[i - 1])) j = i - 1;
      else if (y < LHH - 1 && own[i + LW] >= 0 && opq(ocol[i + LW])) { j = i + LW; lit = 1; }
      else if (x < LW - 1 && own[i + 1] >= 0 && opq(ocol[i + 1])) { j = i + 1; lit = 1; }
      if (j < 0) continue;
      oown[i] = own[j]; olin[i] = dk(ocol[j], lit);
    }
  }
  /**
   * Part p of the last composite: its own pixels, the outline pixels it owns
   * and its fx; `other` marks what the other parts cover (for the EPX).
   */
  // Work buffers of partOf / finish / build 'w' and 'f', used again by every build (the cropped
  // pictures finish() returns are the only arrays a build leaves behind: fewer typed arrays for
  // the garbage collector, whose pauses were frames of 30 to 60 ms while new figures were made).
  const pOut = new Uint32Array(N), pOther = new Uint8Array(N), pEpx = new Uint32Array(N * 4), pWhole = new Buf(LW, LHH);
  function partOf(list, p, fx, ax, ay) {
    const out = pOut, other = pOther, mine = list[p].d;
    out.fill(0); other.fill(0);
    for (let i = 0; i < N; i++) {
      if (mine[i]) out[i] = mine[i];
      else if (oown[i] === p) out[i] = olin[i];
      else if (own[i] >= 0 || oown[i] >= 0) other[i] = 1;
    }
    if (fx) for (let i = 0; i < N; i++) if (fx.d[i]) out[i] = fx.d[i];
    return finish(out, other, ax, ay);
  }
  // EPX (Scale2x) that treats `other` pixels as opaque-but-not-mine: a
  // corner is only rounded toward this part's own colours, never opened
  // toward a neighbouring part. (A's epx, src/05_sprites.js:289-306.)
  const SENT = 1;
  function epxMasked(d, other, w, h, into) {
    const W = w * 2, o = into ? into.fill(0) : new Uint32Array(W * h * 2);
    const v = (i) => d[i] || (other && other[i] ? SENT : 0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, P = d[i];
      if (!P) continue;
      const A = y > 0 ? v(i - w) : 0, B = x < w - 1 ? v(i + 1) : 0, Cc = x > 0 ? v(i - 1) : 0, D = y < h - 1 ? v(i + w) : 0;
      let p1 = P, p2 = P, p3 = P, p4 = P;
      if (Cc === A && Cc !== D && A !== B) p1 = A;
      if (A === B && A !== Cc && B !== D) p2 = B;
      if (D === Cc && D !== B && Cc !== A) p3 = Cc;
      if (B === D && B !== A && D !== Cc) p4 = D;
      const j = 2 * y * W + 2 * x;
      o[j] = p1 === SENT ? P : p1; o[j + 1] = p2 === SENT ? P : p2;
      o[j + W] = p3 === SENT ? P : p3; o[j + W + 1] = p4 === SENT ? P : p4;
    }
    return o;
  }
  // Crop to content; the 1x picture and its EPX 2x picture.
  function finish(out, other, ax, ay) {
    const e = epxMasked(out, other, LW, LHH, pEpx);
    let x0 = LW, y0 = LHH, x1 = -1, y1 = -1;
    for (let y = 0; y < LHH; y++) for (let x = 0; x < LW; x++) if (out[y * LW + x]) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) { x0 = y0 = 0; x1 = y1 = 0; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint32Array(w * h), d2 = new Uint32Array(w * h * 4);
    for (let y = 0; y < h; y++) d.set(out.subarray((y + y0) * LW + x0, (y + y0) * LW + x0 + w), y * w);
    for (let y = 0; y < h * 2; y++) d2.set(e.subarray((y + 2 * y0) * LW * 2 + 2 * x0, (y + 2 * y0) * LW * 2 + 2 * x0 + 2 * w), y * w * 2);
    return { w, h, ax: ax - x0, ay: ay - y0, d, d2 };
  }

  /**
   * One part of a figure: 'l' legs, 't' torso, 'h' head, 'i' item, 'f'
   * the effects drawn over the outline (water, vomit), or 'w'
   * the whole figure with A's outline over all of it. Returns {w, h, ax,
   * ay, d, d2} (1x and 2x pixels, anchor at the feet; the head's anchor is
   * the feet of a standing figure, add() places it dx, dy L-px away).
   */
  function build(look, bp, bf, stride, vd, what) {
    const { F, ly } = layers(look, bp, bf, stride, vd);
    if (what === 'w') {
      const b = pWhole;
      b.d.fill(0);
      for (const n of ['legs', 'torso', 'head', 'item']) { const d = ly[n].d; for (let i = 0; i < N; i++) if (d[i]) b.d[i] = d[i]; }
      C.outline(b);
      for (const n of ['tfx', 'ifx']) { const d = ly[n].d; for (let i = 0; i < N; i++) if (d[i]) b.d[i] = d[i]; }
      return finish(b.d, null, GX, GY);
    }
    if (what === 'f') { pOut.set(ly.tfx.d); return finish(pOut, null, GX, GY); }
    if (what === 'h') {
      composite([ly.legs, ly.torso, ly.head]);
      const r = partOf([ly.legs, ly.torso, ly.head], 2, null, GX + F.dx, GY + F.dy);
      r.dx = F.dx; r.dy = F.dy;
      return r;
    }
    if (what === 'i') {
      composite([ly.legs, ly.torso, ly.head0, ly.item]);
      return partOf([ly.legs, ly.torso, ly.head0, ly.item], 3, ly.ifx, GX, GY);
    }
    const list = [ly.legs, ly.torso, ly.head0];
    composite(list);
    return what === 'l' ? partOf(list, 0, null, GX, GY) : partOf(list, 1, null, GX, GY);
  }

  // ------------------------------------------------------ sprite specs
  const crisp = (r) => r >= 1 && Math.abs(r - Math.round(r)) < 1e-6;
  /**
   * Draw a built picture into c (origin at its anchor), 2x pixels from 2
   * device px per L-px, through a pooled canvas (C.stampBuf). (Whole
   * figures drawn by `draw` also went through a canvas of their own: the
   * riders of 40-rides.ui.js draw them into sprites, about a hundred
   * throwaway canvases in the 2 s after a switch to classic art.)
   */
  function blit(c, r) {
    if (!r.w || !r.h) return;
    const k = kOf(c), big = k >= 2 - 1e-6, b = big ? new Buf(r.w * 2, r.h * 2, r.d2) : new Buf(r.w, r.h, r.d);
    c.save();
    c.imageSmoothingEnabled = !crisp(big ? k / 2 : k);
    stampBuf(c, b, -r.ax, -r.ay, r.w, r.h);
    c.restore();
  }
  // A sprite spec from a build; the pixels are let go after the first
  // draw and built again if the atlas ever drops and redraws the sprite.
  function specOf(make) {
    let r = make();
    return { w: r.w, h: r.h, ax: r.ax, ay: r.ay, draw(c) { blit(c, r || make()); r = null; } };
  }

  // ------------------------------------------------------------- caches
  // Per view.k: the part sprites by key, and per (look, pose, frame,
  // stride, facing) the handles add() pushes (a lookup table, rebuilt when
  // it grows past COMBO_MAX; the sprites themselves stay).
  const COMBO_MAX = 60000;
  let caches = {};
  const shapes = new Map(), ctxIds = new Map();
  function cacheFor(k) { return caches[k] || (caches[k] = { parts: new Map(), combo: new Map(), whole: new Map() }); }
  function partSprite(view, ch, key, make) {
    let s = ch.parts.get(key);
    if (!s) { s = view.sprite(key, () => specOf(make)); ch.parts.set(key, s); }
    return s;
  }
  // Shape facts of a figure shape: where the head goes and the silhouette
  // of legs and torso around it (the head's outline depends on it).
  function shapeInfo(look, bp, bf, stride, vd, S) {
    let si = shapes.get(S.id);
    if (si) return si;
    const { F, ly } = layers(look, bp, bf, stride, vd);
    const hx = GX + F.dx, hy = F.torsoTop + F.R.headDy;
    let bits = '', fx = false;
    for (let i = 0; i < N && !fx; i++) if (ly.tfx.d[i]) fx = true;
    for (let y = hy - 12; y <= hy; y++) for (let x = hx - 5; x <= hx + 5; x++) {        // (every head, one px around)
      const i = y * LW + x;
      bits += x >= 0 && y >= 0 && x < LW && y < LHH && (ly.legs.d[i] || ly.torso.d[i]) ? '1' : '0';
    }
    let cid = ctxIds.get(bits);
    if (cid === undefined) { cid = ctxIds.size; ctxIds.set(bits, cid); }
    // item: whether this shape shows a held item at all (the person's own item is asked in combo();
    // asking the first look that built the shape made it depend on who was drawn first)
    si = { dx: F.dx, dy: F.dy, ctx: cid, fx, mouth: F.R.mouth ? 1 : 0, item: !!itemOf({ item: 1 }, Object.assign({ holds: holds(bp), R: F.R }, S)) };
    shapes.set(S.id, si);
    return si;
  }
  function combo(view, ch, look, pose, frame, stride, vd) {
    const c = personCtx(look), S = shapeOf(c, pose, frame, stride, vd), si = shapeInfo(look, pose, frame, stride, vd, S);
    const cos = c.costume ? 'm' + c.cid : '';
    const lk = 'cpeep.l:' + S.id + ':' + c.pants;
    const tk = 'cpeep.t:' + S.id + ':' + c.shirt + c.skin + (c.overalls || '');
    const hk = 'cpeep.h:' + si.ctx + ':' + vd + c.child + si.mouth + ':' + (cos || c.skin + c.hair + c.style + (c.hat ? c.hatStyle + c.hat : ''));
    const e = {
      l: partSprite(view, ch, lk, () => build(look, pose, frame, stride, vd, 'l')),
      t: partSprite(view, ch, tk, () => build(look, pose, frame, stride, vd, 't')),
      h: partSprite(view, ch, hk, () => build(look, pose, frame, stride, vd, 'h')),
      dx: si.dx, dy: si.dy, i: null, f: null,
    };
    if (si.fx) e.f = partSprite(view, ch, 'cpeep.f:' + S.id, () => build(look, pose, frame, stride, vd, 'f'));
    if (si.item && c.item) {
      const ik = 'cpeep.i:' + S.id + ':' + c.item + ',' + (c.itemCol & 7);
      e.i = partSprite(view, ch, ik, () => build(look, pose, frame, stride, vd, 'i'));
    }
    return e;
  }

  // The whole figure for draw(): a small LRU of built pictures.
  const wholeLru = new Map(), WHOLE_MAX = 256;
  function wholeOf(look, pose, frame, vd) {
    const key = ((look * 16 + pose) * 4 + (frame & 3)) * 4 + vd;
    let r = wholeLru.get(key);
    if (r) { wholeLru.delete(key); wholeLru.set(key, r); return r; }
    r = build(look, pose, frame, -1, vd, 'w');
    wholeLru.set(key, r);
    if (wholeLru.size > WHOLE_MAX) wholeLru.delete(wholeLru.keys().next().value);
    return r;
  }

  // ------------------------------------------------------- G.peepGfx API
  const LOD = 0.75;          // below: the flat kit's small sprites
  const BUILD_MS = 3;        // building time for new figures per budgeted frame
  let buildFrame = -1, buildSpent = 0;
  const peep = {
    /** The flat kit's add() contract (34-peeps.ui.js); stride: walking legs under a held pose. */
    add(view, look, pose, frame, dir, x, y, z, kind, id, stride) {
      const k = view.k;
      if (k < LOD) return G.peepGfx.add(view, look, pose, frame, dir, x, y, z, kind, id, stride);
      if (!(pose < L.FRAMES.length)) { pose = PO.STAND; frame = 0; }
      const rot = view.rot;
      let u, v;
      if (rot === 0) { u = x; v = y; } else if (rot === 1) { u = y; v = -x; } else if (rot === 2) { u = -x; v = -y; } else { u = -y; v = x; }
      const px = (u - v) * 32, py = (u + v) * 16 - z * 8;
      if (px < view.vx0 || px > view.vx1 || py < view.vy0 || py > view.vy1) return false;
      // in a footpath tunnel: out of sight, unless the underground view is on
      if (x >= 0 && y >= 0 && x < G.map.W && y < G.map.H && z + 3.25 <= G.map.base[(y | 0) * G.map.W + (x | 0)] && !R.opt.underground) return false;
      const ch = caches[k] || cacheFor(k), vd = (dir - rot) & 3;
      const st = stride === undefined || stride === null ? -1 : stride & 3;
      const key = (((look * 16 + pose) * 4 + (frame & 3)) * 8 + st + 1) * 4 + vd;
      let e = ch.combo.get(key);
      if (!e) {
        // A new combination builds its parts at once (specOf needs the
        // cropped size). Inside a budgeted frame that is spread over frames:
        // after BUILD_MS of building in this frame the person is left out
        // until a later frame (after a skin switch or a zoom, the whole
        // crowd at once cost 110 ms in one frame at 2,000 walkers).
        const inFrame = G.sprites.inFrame();
        if (inFrame) {
          if (G.sprites.frame !== buildFrame) { buildFrame = G.sprites.frame; buildSpent = 0; }
          if (buildSpent >= BUILD_MS) return false;
        }
        const t0 = inFrame ? G.platform.now() : 0;
        if (ch.combo.size >= COMBO_MAX) ch.combo.clear();
        e = combo(view, ch, look, pose, frame & 3, st, vd);
        ch.combo.set(key, e);
        if (inFrame) buildSpent += G.platform.now() - t0;
      }
      view.addSprite(e.l, x, y, z, kind, id);
      view.addSprite(e.t, x, y, z, kind, id);
      if (e.dx === 0 && e.dy === 0) view.addSprite(e.h, x, y, z, kind, id);
      else {
        const d = e.dx / 64;
        view.addSpriteSorted(e.h, x + (rot === 0 || rot === 1 ? d : -d), y + (rot === 1 || rot === 2 ? d : -d), z - e.dy / 8, x, y, z, kind, id);
      }
      if (e.i) view.addSprite(e.i, x, y, z, kind, id);
      if (e.f) view.addSprite(e.f, x, y, z, kind, id);
      return true;
    },
    /** One sprite of the whole person (portraits, thumbnails). */
    sprite(view, look, pose, frame, dir) {
      if (!(pose < L.FRAMES.length)) { pose = PO.STAND; frame = 0; }
      const ch = cacheFor(view.k), vd = (dir - view.rot) & 3;
      const key = 'cpeep.w:' + (((look * 16 + pose) * 4 + (frame & 3)) * 4 + vd);
      let s = ch.whole.get(key);
      if (!s) { s = view.sprite(key, () => specOf(() => build(look, pose, frame & 3, -1, vd, 'w'))); ch.whole.set(key, s); }
      return s;
    },
    /** Draw a person on any 2D context: origin at the feet; vd: screen facing 0..3. */
    draw(ctx, look, pose, frame, vd) {
      if (!(pose < L.FRAMES.length)) { pose = PO.STAND; frame = 0; }
      blit(ctx, wholeOf(look, pose, frame & 3, vd & 3));
    },
  };

  // Adapted from Lift Hill Tycoon (MIT), src/05_sprites.js:2297-2315
  /**
   * A tiny rider bust for vehicles (track painters may use it): the
   * guest's shirt, skin and hair from his look; handsUp; vd screen facing.
   * Returns a sprite spec, anchor at the bottom centre (seat level).
   */
  const riderLru = new Map();
  function riderHead(look, handsUp, vd) {
    const front = vd === 1 || vd === 2, key = (look * 2 + (handsUp ? 1 : 0)) * 2 + (front ? 1 : 0);
    let r = riderLru.get(key);
    if (!r) {
      const c = personCtx(look);
      const rS = ramp(c.skin), rH = ramp(c.hair), rT = ramp(c.costume ? c.costume.torso : c.shirt);
      const b = new Buf(16, 20), gx = 8, gy = 18;
      for (let x = -2; x <= 2; x++) { b.px(gx + x, gy - 1, rT[x < 0 ? 6 : x > 1 ? 4 : 5]); b.px(gx + x, gy - 2, rT[x < 0 ? 6 : x > 1 ? 4 : 5]); }
      b.px(gx - 3, gy - 1, rT[5]); b.px(gx + 3, gy - 1, rT[4]);
      const head = front ? ['.hhh.', 'hhhhh', 'hssss', 'sesse', '.sss.'] : ['.hhh.', 'hhhhh', 'hhhhh', 'hhhhh', '.sss.'];
      head.forEach((row, j) => [...row].forEach((chr, i) => {
        if (chr === '.') return;
        const x = i - 2, col = chr === 'h' ? rH[x < 0 ? 6 : x > 1 ? 4 : 5] : chr === 's' ? rS[x < -1 ? 6 : x > 1 ? 4 : 5] : pkc('#2a1a1a');
        b.px(gx + x, gy - 7 + j, col);
      }));
      if (handsUp) for (const s of [-1, 1]) { b.px(gx + s * 3, gy - 2, rT[4]); b.px(gx + s * 3, gy - 3, rS[5]); b.px(gx + s * 4, gy - 4, rS[5]); b.px(gx + s * 4, gy - 5, rS[5]); b.px(gx + s * 4, gy - 6, rS[6]); }
      C.outline(b);
      const big = new Buf(32, 40, epxMasked(b.d, null, 16, 20));
      r = cropPair(b, big, gx, gy);
      riderLru.set(key, r);
      if (riderLru.size > 512) riderLru.delete(riderLru.keys().next().value);
    }
    return { w: r.w, h: r.h, ax: r.ax, ay: r.ay, draw(c) { blit(c, r); } };
  }
  // The same bust as a sprite of the view's scale (in the atlas): a car drawn every frame blits it
  // instead of stamping it through a canvas of its own with a save, a transform and a restore (about
  // a hundred riders a busy frame, 1.4 ms of it at 5x throttle).
  let riderSprites = {};
  function riderSprite(view, look, handsUp, vd) {
    const front = vd === 1 || vd === 2, key = (look * 2 + (handsUp ? 1 : 0)) * 2 + (front ? 1 : 0);
    const m = riderSprites[view.k] || (riderSprites[view.k] = new Map());
    let s = m.get(key);
    if (!s) {
      if (m.size > 2048) m.clear();
      s = view.sprite('cride:' + key, () => riderHead(look, handsUp, vd));
      m.set(key, s);
    }
    return s;
  }
  function cropPair(b, big, ax, ay) {
    const { w, h, d } = b;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const cw = x1 - x0 + 1, chh = y1 - y0 + 1, o = new Uint32Array(cw * chh), o2 = new Uint32Array(cw * chh * 4);
    for (let y = 0; y < chh; y++) o.set(d.subarray((y + y0) * w + x0, (y + y0) * w + x0 + cw), y * cw);
    for (let y = 0; y < chh * 2; y++) o2.set(big.d.subarray((y + 2 * y0) * w * 2 + 2 * x0, (y + 2 * y0) * w * 2 + 2 * x0 + 2 * cw), y * cw * 2);
    return { w: cw, h: chh, ax: ax - x0, ay: ay - y0, d: o, d2: o2 };
  }

  G.classic.peeps = {
    COSTUMES: COSTUMES.map((cz) => cz.id),
    /** Part sprites held (all zoom levels), the add() lookup entries and the shapes seen. */
    count() { let n = 0; for (const k in caches) n += caches[k].parts.size + caches[k].whole.size; return n; },
    stats() {
      const out = { parts: 0, combos: 0, shapes: shapes.size, contexts: ctxIds.size, byKind: { l: 0, t: 0, h: 0, i: 0, f: 0 } };
      for (const k in caches) {
        out.parts += caches[k].parts.size; out.combos += caches[k].combo.size;
        caches[k].parts.forEach((s, key) => { out.byKind[key[6]]++; });
      }
      return out;
    },
    build, personCtx, shapeOf, riderHead,
    clear() { caches = {}; wholeLru.clear(); riderLru.clear(); },
  };
  G.classic.riderHead = riderHead;
  G.classic.riderSprite = riderSprite;

  G.skins.register('classic', { peep: { add: peep.add, sprite: peep.sprite, draw: peep.draw } });
  G.events.on('skinChanged', function () { caches = {}; riderSprites = {}; });
})();
