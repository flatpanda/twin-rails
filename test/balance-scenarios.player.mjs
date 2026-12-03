// The scripted player: plays any catalogue scenario through the public actions
// only, the way a person would. Not a test (the runner takes *.test.mjs);
// test/playthrough.test.mjs and test/balance-scenarios.test.mjs use it.
//
// What it knows:
//   * land: it weighs every plot on the park's land (and on land for sale when
//     its own is full): the earthworks, the land price, the street to it, the
//     walk from the gate and the land the plot would cut off. The plot is
//     cleared, graded to its own height and joined to the footpaths by a
//     street that climbs on ramps and crosses water on decks;
//   * rides: flat rides with huts, a queue line sized to a load and an exit
//     path; the built-in track designs, test run before they open; stalls
//     spread through the park; benches, bins and lamps;
//   * the park it is given: a pre-built park is kept and added to;
//   * the crew: handymen, mechanics and guards as dirt, breakdowns and smashed
//     benches call for them;
//   * money: a reserve tied to the running costs, a pace (things built per
//     month), research the park can pay for, loans when its style allows;
//   * the objective: coasters for a coaster objective (a base park first,
//     research turned to coasters, the weakest design last), asset value for
//     a park-value objective, the loan for a repay objective.
// Styles (how well the park is run) are data: SKILL by scenario tier, FLAWS
// for the ways of running a park badly, styleFor() puts them together. A
// style's `skip` list leaves duties undone (DUTIES), so a test can show that
// the fix a management scenario's premise asks for is what wins it.
// docs/api-scenarios.md, section 4, has what it reaches in every scenario.
//
//   node test/balance-scenarios.player.mjs [ids | all] [style] [key=value ...]
//     map=1 draws the park, verbose=1 prints a line a month, months=n stops early,
//     pace / reserve / borrow / research / price / fee override the style, seed=n plays layout n of a
//     management scenario, simSeed=n another draw of the sim's random stream
import { loadSim } from './harness.mjs';

export const MONTH = 30 * 75;
const PAID = {};                                   // no {free}, no {unlocked}: pay and obey research like a player
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];      // 0 north, 1 east, 2 south, 3 west
const SLOPE_DIR = { 3: 0, 6: 1, 12: 2, 9: 3 };     // terrain slope code -> the direction it rises in
const STEP = 2;                                    // one land step in zu

// How a park is run. pace: things built per month; reserve: cents never spent on building;
// borrow: share of the bank's limit the player is willing to owe; price / fee: times the fair price.
// land: cents a plot's land may cost when the park's own is full (0: never buys).
const BEGINNER = { handymen: true, mechanics: true, stalls: true, research: 2, grow: true, price: 0.8, fee: 0.8, pace: 1, reserve: 150000, borrow: 0, marketing: false, land: 0 };
const SKILLED = { ...BEGINNER, pace: 2, reserve: 120000, borrow: 0.5, land: 200000 };
const EXPERT = { ...BEGINNER, pace: 3, reserve: 100000, borrow: 0.9, marketing: true, land: 300000 };
// (tier 4, the premises from the other game, is played at the skill of tier 2: its scenarios range
// from a starter park to a debt with a rating floor, and their targets were set against this play)
export const SKILL = { 1: BEGINNER, 2: SKILLED, 3: EXPERT, 4: SKILLED };
// Ways of running a park badly, as changes to a skill.
export const FLAWS = {
  sensible: {},
  // the opening day park at fair prices, then left to itself: nobody hired, no research, nothing added
  unkept: { handymen: false, mechanics: false, research: 0, grow: false },
  // no staff, no stalls, and everything costs about three times what it is worth
  neglect: { handymen: false, mechanics: false, stalls: false, research: 0, grow: false, price: 3, fee: 2.5 },
  // the opening day park, kept clean and running but never added to
  kept: { research: 0, grow: false },
  // nothing at all: the park as the scenario hands it over
  idle: { handymen: false, mechanics: false, stalls: false, research: 0, grow: 'never' },
  // a management scenario's park left entirely alone: nobody hired, no price touched, research as it was
  untouched: { handymen: false, mechanics: false, stalls: false, research: -1, grow: 'never', price: 0, fee: 0, manage: false },
  // A small park run without much thought (the beginner of the first scenario): no more than eight
  // rides, three stalls and their restroom, a crew of three, research left low, and every price as
  // the game set it (the gate ticket of the scenario, the default ticket of each ride).
  modest: { maxRides: 8, maxStalls: 6, maxCrew: 3, research: 1, price: 0, fee: 0 },
  // sensible play with one thing left out
  noHandymen: { handymen: false },
  noMechanics: { mechanics: false },
  noStalls: { stalls: false },
};
// Duties a style may skip (how.skip): prices (rides, the gate and the stalls as the guests find them
// fair), staff (hiring, patrol zones and cutting a crew the park cannot pay), maint (mechanics called,
// worn rides refurbished), needs (stalls and facilities), furnish (bins where paths are dirty, benches
// where there are none), grow (new rides and landmarks), market (advertising), money (paying the loan
// back).
export const DUTIES = ['prices', 'staff', 'maint', 'needs', 'furnish', 'grow', 'market', 'money'];
export const STYLES = {};
for (const k in FLAWS) STYLES[k] = { ...BEGINNER, ...FLAWS[k] };
/** The style `name` at the skill a scenario's tier asks for. */
export function styleFor(G, id, name) {
  const def = G.scenarios.get(id);
  // (a management scenario is played by a manager: the skill of its tier and the upkeep of a built park)
  return { ...SKILL[def ? def.tier : 1], ...(def && def.park ? MANAGER : {}), ...FLAWS[name || 'sensible'] };
}
// What a manager does in a park that stands (play(), "the manager's work"): patrol zones for the crew,
// mechanics called to what is broken, worn rides refurbished, bins where the paths are dirty, a crew
// no larger than the park needs, stall prices put right, rides that only cost money closed down,
// advertising when the park can pay for it.
const MANAGER = { manage: true, marketing: true };

// A binary heap of [cost, index] pairs, kept in two arrays.
function Heap() {
  const c = [], v = [];
  this.size = () => c.length;
  this.push = (cost, val) => {
    let i = c.length;
    c.push(cost); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p] <= cost) break;
      c[i] = c[p]; v[i] = v[p]; i = p;
    }
    c[i] = cost; v[i] = val;
  };
  this.pop = () => {
    const top = v[0], lc = c.pop(), lv = v.pop(), n = c.length;
    if (n) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= n) break;
        if (k + 1 < n && c[k + 1] < c[k]) k++;
        if (c[k] >= lc) break;
        c[i] = c[k]; v[i] = v[k]; i = k;
      }
      c[i] = lc; v[i] = lv;
    }
    return top;
  };
}

/**
 * The player's hands: finds plots, builds rides, stalls and streets in the running game of G.
 * how: a style. Everything goes through the paid actions.
 */
export function Park(G, how) {
  const R = G.rides, P = G.paths, M = G.map, T = G.terrain, TK = G.track;
  const log = [], built = {}, spare = [], self = this;
  const W = M.W, H = M.H, N = W * H;
  const gate = P.entrances()[0];
  let furnished = 0;
  this.log = log; this.built = built; this.gate = gate;
  /** Is there money for a job of `cents`? The player's rule (reserve, loans); set by whoever plays. */
  this.afford = (cents) => G.finance.cash() >= cents;
  this.spent = { land: 0, level: 0 };
  this.noWay = 0;                 // plots given up after grading because no street could reach them any more
  for (const r of R.list()) built[r.type] = (built[r.type] || 0) + 1;      // a pre-built park

  const cash = () => G.finance.cash();
  // (invented, and not taller than the scenario allows: a player reads the briefing)
  const maxHeight = (G.scenarios.rule && G.scenarios.rule('maxHeight')) || 0;
  const avail = (t) => G.content.available('ride', t) && !(maxHeight && R.type(t) && R.type(t).kind === 'flat' && R.type(t).height > maxHeight);
  function must(r, what) { if (!r || !r.ok) { log.push(what + ': ' + (r ? r.err : 'no result')); return null; } return r; }
  // what the landscape grew: the bulldozer takes it for nothing. Where the scenario protects its trees they
  // are no such thing: the player builds round them (a tile with one is no building land).
  const keepTrees = !!(G.scenarios.rule && G.scenarios.rule('keepTrees'));
  const natural = (e) => e.t === 'scenery' && e.n === 1 && !(keepTrees && G.content.get('scenery', e.k).cat === 'tree');

  // ------------------------------------------------------------------ survey
  // st: 0 nothing may be built, 1 free land of the park, 2 free land for sale, 3 street (a level footpath
  // of the park), 4 water of the park (a deck can cross it). pk: 1 footpath, 2 queue line. pz: path height.
  const FREE = 1, SALE = 2, STREET = 3, WET = 4;
  let sv = null;
  function survey(sale) {
    const st = new Uint8Array(N), pk = new Uint8Array(N), pz = new Int16Array(N), lo = new Int16Array(N), hi = new Int16Array(N);
    // a street is a footpath a guest can reach from the gate: a stray piece of path is not one
    const gx = gate.x + DX[gate.dir], gy = gate.y + DY[gate.dir], gel = P.at(gx, gy), main = gel ? G.nav.component(gx, gy, gel.z) : -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, own = M.own[i], wz = M.waterZ(x, y);
      lo[i] = M.minZ(x, y); hi[i] = Math.max(M.maxZ(x, y), wz);
      let s = own === 1 ? (wz ? WET : FREE) : own === 2 && sale && !wz ? SALE : 0;
      for (const e of M.elementsAt(x, y)) {
        if (e.t === 'path') {
          pk[i] = e.kind === 'queue' ? 2 : 1; pz[i] = e.z;
          s = own === 1 && e.kind === 'path' && e.slope < 0 && !e.gate && G.nav.component(x, y, e.z) === main ? STREET : 0;
        } else if (!natural(e)) { if (s !== STREET) s = 0; }
      }
      st[i] = s;
    }
    // steps from the nearest street over land that could carry one, and from the gate over streets and such land
    const dNet = new Int32Array(N).fill(-1), dGate = new Int32Array(N).fill(-1);
    const flood = (d, seeds, through, plain) => {
      let q = seeds.slice();
      for (const i of q) d[i] = 0;
      while (q.length) {
        const nq = [];
        for (const i of q) {
          const x = i % W, y = (i - x) / W;
          for (let k = 0; k < 4; k++) {
            const nx = x + DX[k], ny = y + DY[k];
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const j = ny * W + nx;
            if (d[j] >= 0 || !through(j) || Math.abs(lo[j] - lo[i]) > 2 * STEP) continue;
            d[j] = d[i] + 1 + (plain ? 0 : (st[j] === WET ? 3 : 0) + Math.abs(lo[j] - lo[i]));
            nq.push(j);
          }
        }
        q = nq;
      }
    };
    const streets = [];
    for (let i = 0; i < N; i++) if (st[i] === STREET) streets.push(i);
    flood(dNet, streets, (j) => st[j] === FREE || st[j] === SALE || st[j] === WET);
    const g0 = (gate.y + DY[gate.dir]) * W + gate.x + DX[gate.dir];
    flood(dGate, [g0], (j) => st[j] !== 0, true);
    // the land a street that ends would run on over if it went on: better kept clear
    const ahead = new Uint8Array(N);
    for (const i of streets) {
      const x = i % W, y = (i - x) / W;
      let links = 0, from = -1;
      for (let k = 0; k < 4; k++) { const j = (y + DY[k]) * W + x + DX[k]; if (pk[j] === 1) { links++; from = k; } }
      if (links !== 1) continue;
      for (let n = 1; n <= 5; n++) {
        const nx = x - DX[from] * n, ny = y - DY[from] * n;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || (st[ny * W + nx] !== FREE && st[ny * W + nx] !== SALE)) break;
        ahead[ny * W + nx] = 1;
      }
    }
    sv = { st, pk, pz, lo, hi, dNet, dGate, sale: !!sale, streets, ahead };
    return sv;
  }
  /** Land steps needed to make tile i level at z, and the worst corner. */
  function grade(i, z, out) {
    const x = i % W, y = (i - x) / W;
    let worst = 0;
    for (let c = 0; c < 4; c++) {
      const d = Math.abs(M.cornerZ(x, y, c) - z) / STEP;
      out.steps += d;
      if (d > worst) worst = d;
    }
    if (worst > out.worst) out.worst = worst;
  }
  /** The height most tiles of a list stand at. */
  function commonZ(tiles) {
    const n = {};
    let best = -1;
    for (const i of tiles) { const z = sv.lo[i]; n[z] = (n[z] || 0) + 1; if (best < 0 || n[z] > n[best] || (n[z] === n[best] && z < best)) best = z; }
    return best;
  }

  // ---------------------------------------------------------------- frontage
  // What every attraction has towards its street: the entrance hut at E and the exit hut at X (a line
  // across direction o, which points from the huts to the street), `gap` tiles of queue line and of
  // exit path, and the street strip beyond them. Returns the tiles, or null where it cannot be.
  function frontage(E, X, o, gap) {
    const st = sv.st, pk = sv.pk, f = { E, X, o, gap, queue: [], exit: [], strip: [], zs: -1, joined: false };
    const ax = Math.sign(X.x - E.x), ay = Math.sign(X.y - E.y), len = Math.abs(X.x - E.x) + Math.abs(X.y - E.y);
    for (let k = 1; k <= gap; k++) {
      const qx = E.x + DX[o] * k, qy = E.y + DY[o] * k, xx = X.x + DX[o] * k, xy = X.y + DY[o] * k;
      if (qx < 0 || qy < 0 || qx >= W || qy >= H || xx < 0 || xy < 0 || xx >= W || xy >= H) return null;
      const qi = qy * W + qx, xi = xy * W + xx;
      if ((st[qi] !== FREE && st[qi] !== SALE) || (st[xi] !== FREE && st[xi] !== SALE)) return null;
      // A new queue tile links to whatever footpath lies beside it: none may, or the line is cut short.
      const ox = qx - ax, oy = qy - ay, oi = oy * W + ox;
      if (ox >= 0 && oy >= 0 && ox < W && oy < H && pk[oi] === 1) return null;
      f.queue.push(qi); f.exit.push(xi);
    }
    for (let k = 0; k <= len; k++) {
      const sx = E.x + ax * k + DX[o] * (gap + 1), sy = E.y + ay * k + DY[o] * (gap + 1);
      if (sx < 0 || sy < 0 || sx >= W || sy >= H) return null;
      const si = sy * W + sx;
      if (st[si] === STREET) {
        if (f.zs >= 0 && f.zs !== sv.pz[si]) return null;
        f.zs = sv.pz[si]; f.joined = true;
      } else if (st[si] !== FREE && st[si] !== SALE) return null;
      f.strip.push(si);
    }
    return f;
  }
  // The frontage of a track design: its huts stand side by side beside the platform, facing `s`, and the
  // street is to pass the END of the circuit, behind the station (direction `back`), so that the ride
  // takes up as little of the street as it is wide. The queue line runs from the entrance hut back
  // along the track to the street, `n` tiles past the hut; the exit path beside it, one lane out.
  function stationFrontage(E, X, s, back, n) {
    const st = sv.st, pk = sv.pk, f = { E, X, o: back, gap: n + 1, queue: [], exit: [], strip: [], zs: -1, joined: false };
    const tile = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x);
    const free = (i) => i >= 0 && (st[i] === FREE || st[i] === SALE);
    const qx = E.x + DX[s], qy = E.y + DY[s];
    for (let k = 0; k <= n; k++) {
      const i = tile(qx + DX[back] * k, qy + DY[back] * k);
      if (!free(i)) return null;
      // no footpath may lie beside a new queue tile (it would take one of its two links): the hut side
      const h = tile(qx - DX[s] + DX[back] * k, qy - DY[s] + DY[back] * k);
      if (k > 0 && h >= 0 && pk[h] === 1) return null;
      f.queue.push(i);
    }
    // from the exit hut one lane further out, then back beside the queue line
    const m = Math.abs(X.x - E.x) + Math.abs(X.y - E.y), fwd = back ^ 2;
    const ex = X.x + DX[s], ey = X.y + DY[s];
    for (let k = m; k >= 1; k--) { const i = tile(qx + DX[fwd] * k, qy + DY[fwd] * k); if (!free(i)) return null; if (k === m) f.exit.push(i); else f.exit.push(i); }
    if (f.exit[0] !== tile(ex, ey)) return null;
    f.exit.length = 1;                                 // only the tile at the hut is on the queue's lane
    for (let k = m; k >= -n; k--) {
      const i = tile(ex + DX[s] + DX[back] * (m - k), ey + DY[s] + DY[back] * (m - k));
      if (!free(i)) return null;
      f.exit.push(i);
    }
    for (const lane of [1, 2]) {
      const i = tile(E.x + DX[s] * lane + DX[back] * (n + 1), E.y + DY[s] * lane + DY[back] * (n + 1));
      if (i < 0) return null;
      if (st[i] === STREET) {
        if (f.zs >= 0 && f.zs !== sv.pz[i]) return null;
        f.zs = sv.pz[i]; f.joined = true;
      } else if (!free(i)) return null;
      f.strip.push(i);
    }
    return f;
  }
  /** Lay the streets, the queue line and the exit path of a frontage whose huts stand. */
  function pave(ride, f, z, blocked) {
    const o = f.o, laid = [];
    for (const i of f.strip) if (!P.at(i % W, (i / W) | 0) && must(P.place({ x: i % W, y: (i / W) | 0, style: 'tarmac' }, PAID), 'street')) laid.push(i);
    // The street to the plot keeps off the tiles beside the queue line that is still to be laid: a
    // queue tile links to the first two paths it finds, and a street beside it would cut the line short.
    const keep = new Set(blocked);
    for (const q of f.queue) for (const d of [(o + 1) & 3, (o + 3) & 3]) {
      const x = (q % W) + DX[d], y = ((q / W) | 0) + DY[d];
      if (x >= 0 && y >= 0 && x < W && y < H) keep.add(y * W + x);
    }
    if (!f.joined && self.join(f.strip, z, keep) < 0) {
      // no way to it after all: the piece of street that was laid for it goes again
      for (const i of laid) P.remove({ x: i % W, y: (i / W) | 0 }, PAID);
      self.noWay++;
      return false;
    }
    // The whole queue line first, from the street to the hut: a queue tile has two links, and the
    // exit path beside it would take one of them.
    for (let k = f.queue.length - 1; k >= 0; k--) must(P.place({ x: f.queue[k] % W, y: (f.queue[k] / W) | 0, style: ride.kind === 'tracked' ? 'queueRed' : 'queueBlue', from: o }, PAID), 'queue');
    for (let k = f.exit.length - 1; k >= 0; k--) must(P.place({ x: f.exit[k] % W, y: (f.exit[k] / W) | 0, style: 'tarmac' }, PAID), 'exit path');
    self.furnish(f.strip);
    return true;
  }

  // ----------------------------------------------------------------- streets
  /**
   * Join the level footpath tiles `from` (at height z) to the park's streets: the cheapest way over
   * free land, climbing a step at a time on ramps and crossing water and hollows on decks. blocked:
   * tiles kept for something else. Returns the number of tiles laid, 0 when a street was beside them
   * already, -1 when there is no way (plan: true only answers that).
   */
  this.join = function (from, z, blocked, plan) {
    const st = sv.st, MAXSUP = 6;
    const node = [];                       // [tile, h, d, parent, piece of the parent's tile, cost so far]
    const seen = new Map(), heap = new Heap();
    const add = (cost, i, h, d, parent, piece) => { node.push([i, h, d, parent, piece, cost]); heap.push(cost, node.length - 1); };
    const src = new Set(from);
    for (const i of from) {
      const x = i % W, y = (i - x) / W;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (src.has(j) || (blocked && blocked.has(j))) continue;
        add(0, j, z, d, -1, null);
      }
    }
    let goal = -1;
    while (heap.size()) {
      const n = heap.pop(), [i, h, d, , , cost] = node[n];
      const key = (i * 64 + (h >> 1)) * 4 + d;
      if (seen.has(key)) continue;
      seen.set(key, 1);
      const s = st[i];
      if (s === STREET) { if (sv.pz[i] === h) { goal = n; break; } continue; }
      if (!s || src.has(i) || (blocked && blocked.has(i))) continue;
      const x = i % W, y = (i - x) / W, lo = sv.lo[i], hi = sv.hi[i], wet = s === WET, sl = M.slope[i];
      const c0 = 1 + (s === SALE ? T.landPrice() / 1500 : 0) + (wet ? 4 : 0), sup = wet ? 14 : MAXSUP;
      const fx = x + DX[d], fy = y + DY[d], fwd = fx >= 0 && fy >= 0 && fx < W && fy < H ? fy * W + fx : -1;
      if (h >= hi && h - lo <= sup) {      // a level piece (on the ground when the land is level at h)
        const c = cost + c0 + (h - lo) * 0.4;
        for (let t = -1; t <= 1; t++) {
          const nd = (d + t + 4) & 3, nx = x + DX[nd], ny = y + DY[nd];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          add(c + (t ? 0.3 : 0), ny * W + nx, h, nd, n, 'flat');
        }
      }
      if (fwd < 0) continue;
      // a ramp up in the direction of travel, or down: on a slope that runs that way, or on supports
      if (!wet && ((lo === h && SLOPE_DIR[sl] === d) || (h >= hi && h - lo <= sup))) add(cost + c0 + 1.5 + (h - lo) * 0.4, fwd, h + STEP, d, n, 'up');
      if (!wet && h - STEP >= 0 && ((lo === h - STEP && SLOPE_DIR[sl] === (d ^ 2)) || (h - STEP >= hi && h - STEP - lo <= sup))) add(cost + c0 + 1.5 + (h - STEP - lo) * 0.4, fwd, h - STEP, d, n, 'down');
    }
    if (goal < 0) return -1;
    const tiles = [];
    for (let n = goal; node[n][3] >= 0; n = node[n][3]) { const p = node[node[n][3]]; tiles.push({ i: p[0], h: p[1], d: p[2], piece: node[n][4] }); }
    // (The search knows a tile by its height and heading, so a route that has to turn round to climb
    // can come back over tiles it has used: such a route cannot be laid, and counts as no way.)
    if (new Set(tiles.map((t) => t.i)).size !== tiles.length) return -1;
    if (plan) return tiles.length;
    const laid = [];
    for (const t of tiles) {
      const x = t.i % W, y = (t.i - x) / W;
      if (M.own[t.i] === 2) self.buy(x, y, x, y);
      self.clear([t.i]);
      const base = t.piece === 'down' ? t.h - STEP : t.h, slope = t.piece === 'flat' ? -1 : t.piece === 'up' ? t.d : t.d ^ 2;
      const ground = M.minZ(x, y) === base && !M.waterZ(x, y) && (slope < 0 ? M.isFlat(x, y) : SLOPE_DIR[M.slope[t.i]] === slope);
      must(P.place(ground ? { x, y, style: 'tarmac' } : { x, y, style: 'tarmac', z: base, slope }, PAID), 'street ' + t.piece);
      if (t.piece === 'flat') laid.push(t.i);
    }
    self.furnish(laid);
    return tiles.length;
  };
  /** Benches, bins and lamps on every second new street tile. */
  this.furnish = function (tiles) {
    const items = ['bench', 'bin', 'lamp', 'bin', 'bench', 'bin'];
    for (const i of tiles) {
      const x = i % W, y = (i - x) / W, el = P.at(x, y);
      if (!el || el.kind !== 'path' || el.slope >= 0 || el.gate || el.item) continue;
      if (furnished++ % 2) continue;
      P.placeItem({ x, y, item: items[(furnished >> 1) % items.length] }, PAID);
    }
  };
  this.buy = function (x0, y0, x1, y1) {
    const r = T.buyLand({ x0, y0, x1, y1 }, PAID);
    if (r && r.ok) self.spent.land += r.cost;
    return r && r.ok;
  };
  /** Bulldoze what grows on the tiles. */
  this.clear = function (tiles) {
    for (const i of tiles) {
      const x = i % W, y = (i - x) / W;
      if (M.elementsAt(x, y).some(natural)) T.clear({ x0: x, y0: y, x1: x, y1: y }, PAID);
    }
  };
  /** Buy what is for sale, clear and grade the tiles to height z. False when a tile would not go level. */
  this.prepare = function (tiles, z) {
    for (const i of tiles) if (M.own[i] === 2) self.buy(i % W, (i / W) | 0, i % W, (i / W) | 0);
    self.clear(tiles);
    const c0 = cash();
    let ok = true;
    for (const i of tiles) {
      const x = i % W, y = (i - x) / W;
      if (P.at(x, y)) continue;
      if (!M.isFlat(x, y) || M.minZ(x, y) !== z) T.level({ x, y, size: 1, z, mode: 'hill' }, PAID);
      if (!M.isFlat(x, y) || M.minZ(x, y) !== z) T.level({ x, y, size: 1, z }, PAID);      // a neighbour held it: cut a step
      if (!M.isFlat(x, y) || M.minZ(x, y) !== z) ok = false;
    }
    self.spent.level += c0 - cash();
    return ok;
  };

  // ------------------------------------------------------------------- plots
  // What a plot costs, in dollars of nuisance: the earthworks, the land, the street to it, and the walk
  // from the gate (a park that sprawls is a park nobody gets round).
  function score(tiles, f, z, rough, reach) {
    const g = { steps: 0, worst: 0 };
    let sale = 0, far = 0, net = 1e9, inWay = 0;
    for (const i of tiles) { grade(i, z, g); if (sv.st[i] === SALE) sale++; if (sv.ahead[i]) inWay++; }
    if (g.worst > rough) return null;
    for (const i of f.strip) {
      if (sv.dGate[i] < 0) return null;
      far = Math.max(far, sv.dGate[i]);
      if (sv.st[i] === STREET) net = 0; else if (sv.dNet[i] >= 0) net = Math.min(net, sv.dNet[i]);
      if (sv.ahead[i]) inWay--;                       // the street itself going on is what the land was kept for
    }
    if (net > reach) return null;
    // what the land, the earthworks (graded surroundings move too) and the paths will cost, in cents
    score.cost = sale * T.landPrice() + g.steps * T.PRICE.step * 3 + (tiles.length > 60 ? 40 : 14 + net) * 2500;
    return g.steps * T.PRICE.step / 100 + sale * T.landPrice() / 100 + net * 14 + far * 5 + Math.max(0, inWay) * 25;
  }
  // How much further from the gate the park's free land gets when the tiles of `taken` are built on
  // (`strip` becoming street): steps, summed over the land, a tile that can no longer be reached
  // counting as FAR steps away. A plot that walls land off, or sends every later street round the
  // long way, costs what that land was worth.
  const FAR = 60;
  function detour(taken, strip) {
    const st = sv.st, d = new Int16Array(N).fill(-1), g0 = (gate.y + DY[gate.dir]) * W + gate.x + DX[gate.dir];
    const road = new Set(strip);
    let q = [g0], sum = 0;
    d[g0] = 0;
    while (q.length) {
      const nq = [];
      for (const i of q) {
        const x = i % W, y = (i - x) / W;
        for (let k = 0; k < 4; k++) {
          const nx = x + DX[k], ny = y + DY[k];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (d[j] >= 0 || !st[j] || (taken.has(j) && !road.has(j)) || Math.abs(sv.lo[j] - sv.lo[i]) > 2 * STEP) continue;
          d[j] = d[i] + 1;
          nq.push(j);
        }
      }
      q = nq;
    }
    for (let i = 0; i < N; i++) {
      if (st[i] !== FREE || taken.has(i) || sv.dGate[i] < 0) continue;
      sum += Math.min(FAR, d[i] < 0 ? FAR : d[i]) - Math.min(FAR, sv.dGate[i]);
    }
    return Math.max(0, sum);
  }
  /** The best of the candidates once the detours each would cause are counted: sorted, at most `keep`. */
  function shortlist(cands, keep) {
    cands.sort((a, b) => a.s - b.s);
    const top = cands.slice(0, 16);
    for (const c of top) { c.lost = detour(new Set(c.tiles), c.f.strip); c.s += c.lost * 0.12; }
    top.sort((a, b) => a.s - b.s);
    return top.slice(0, keep);
  }
  const queueFor = (cap) => Math.max(3, Math.min(6, Math.ceil(cap / 4)));
  /**
   * Build a flat ride on the best plot there is. Returns the ride, or null (no plot, or no money
   * for the land it would take: opts.budget cents for land and earthworks, default 200000).
   */
  this.ride = function (type, opts) {
    opts = opts || {};
    const t = R.type(type), gap = opts.gap || queueFor(t.capacity || 12), rough = opts.rough === undefined ? 2 : opts.rough;
    // the park's own land first; land for sale only when nothing fits there
    const sale = opts.sale === undefined ? false : opts.sale;
    survey(sale);
    const st = sv.st;
    const cands = [];
    for (let o = 0; o < 4; o++) {
      const into = o ^ 2, along = (o + 1) & 3, L = o & 1 ? t.h : t.w, D = o & 1 ? t.w : t.h;
      for (let sy = 0; sy < H; sy++) for (let sx = 0; sx < W; sx++) {
        if (!st[sy * W + sx]) continue;
        // far corner of the plot inside the map?
        const ex = sx + DX[along] * (L - 1) + DX[into] * (gap + 1 + D), ey = sy + DY[along] * (L - 1) + DY[into] * (gap + 1 + D);
        if (ex < 0 || ey < 0 || ex >= W || ey >= H) continue;
        const at = (i, j) => (sy + DY[along] * i + DY[into] * j) * W + sx + DX[along] * i + DX[into] * j;
        const tiles = [];
        let ok = true;
        for (let i = 0; i < L && ok; i++) for (let j = 1; j <= gap + 1 + D; j++) {
          const k = at(i, j);
          if (st[k] !== FREE && st[k] !== SALE) { ok = false; break; }
          tiles.push(k);
        }
        if (!ok) continue;
        for (let flip = 0; flip < 2; flip++) {
          const ie = flip ? L - 1 : 0, e = at(ie, gap + 1), x = at(L - 1 - ie, gap + 1);
          const f = frontage({ x: e % W, y: (e / W) | 0 }, { x: x % W, y: (x / W) | 0 }, o, gap);
          if (!f) continue;
          const z = f.zs >= 0 ? f.zs : commonZ(tiles), all = tiles.concat(f.strip.filter((i) => st[i] !== STREET));
          const s = score(all, f, z, rough, opts.reach || 16);
          if (s === null) continue;
          const c0 = at(0, gap + 2), c1 = at(L - 1, gap + 1 + D);
          cands.push({ s, f, z, tiles: all, rect: tiles, extra: score.cost, x: Math.min(c0 % W, c1 % W), y: Math.min((c0 / W) | 0, (c1 / W) | 0) });
        }
      }
    }
    const budget = opts.budget === undefined ? 200000 : opts.budget;
    for (const c of shortlist(cands, 6)) {
      const land = c.tiles.filter((i) => M.own[i] === 2).length * T.landPrice();
      if (land > budget) continue;
      const blocked = new Set(c.rect);
      if (!c.f.joined && self.join(c.f.strip, c.z, blocked, true) < 0) continue;
      if (!self.afford(t.cost + c.extra)) return null;      // the best plot is too dear just now: wait, do not take a worse one
      if (!self.prepare(c.tiles, c.z)) { log.push('could not grade a plot for ' + type); continue; }
      survey(sale);
      const r = must(R.build({ type, x: c.x, y: c.y, dir: 0 }, PAID), type);
      if (!r) return null;
      const ride = R.get(r.id);
      must(R.placeHut({ id: ride.id, role: 'entrance', x: c.f.E.x, y: c.f.E.y, dir: c.f.o }), type + ' entrance');
      must(R.placeHut({ id: ride.id, role: 'exit', x: c.f.X.x, y: c.f.X.y, dir: c.f.o }), type + ' exit');
      // no street after all (the grading moved the land): money back, and another look at the land next time
      if (!pave(ride, c.f, c.z, blocked)) { R.demolish({ id: ride.id }, PAID); return null; }
      // the tiles between queue line and exit path, beside the street: room for a stall
      const o = c.f.o, lenE = Math.abs(c.f.X.x - c.f.E.x) + Math.abs(c.f.X.y - c.f.E.y);
      for (let k = 1; k < lenE; k++) {
        const hx = c.f.E.x + Math.sign(c.f.X.x - c.f.E.x) * k, hy = c.f.E.y + Math.sign(c.f.X.y - c.f.E.y) * k;
        spare.push({ x: hx + DX[o] * gap, y: hy + DY[o] * gap, dir: o });
      }
      finish(ride);
      built[type] = (built[type] || 0) + 1;
      return ride;
    }
    return null;
  };
  // A flat ride opens at once. A tracked ride is sent round empty first: until a lap has been measured it
  // has the modest ratings of its type, and where guests want thrills nobody would board it to find out.
  function finish(ride) {
    if (G.park.canChargeRides()) R.setPrice({ id: ride.id, price: Math.min(R.MAX_PRICE, Math.max(0, Math.round(R.fairPrice(ride) * how.price / 10) * 10)) });
    must(R.setStatus({ id: ride.id, status: ride.kind === 'tracked' ? 'testing' : 'open' }), 'open ' + ride.type);
  }
  /** Open the tracked rides whose test lap is in; returns how many. A ride that stalled on test is reported. */
  this.openTested = function () {
    let n = 0;
    for (const r of R.list()) {
      if (r.kind !== 'tracked') continue;
      if (r.status === 'testing' && r.tested) {
        if (G.park.canChargeRides()) R.setPrice({ id: r.id, price: Math.min(R.MAX_PRICE, Math.max(0, Math.round(R.fairPrice(r) * how.price / 10) * 10)) });
        if (must(R.setStatus({ id: r.id, status: 'open' }), 'open ' + r.type)) n++;
      } else if (r.status === 'closed' && r.tk && r.tk.fail && !r.failSeen) { r.failSeen = 1; log.push(r.type + ' failed its test: ' + r.tk.fail); }
    }
    return n;
  };

  // ----------------------------------------------------------------- designs
  const shapes = {};
  /** Tiles of a built-in design heading d, relative to its first station tile, and its two huts. */
  function shape(design, d) {
    const key = design.id + ':' + d;
    if (shapes[key]) return shapes[key];
    const list = TK.parse(design.pieces), tiles = new Map(), at = [];
    let pose = { x: 0, y: 0, z: 0, d };
    for (const rec of list) {
      const def = TK.piece(rec.p);
      at.push({ x: pose.x, y: pose.y, d: pose.d });
      for (const tl of def.tiles) { const w = TK.tileOf(pose, tl.f, tl.r); tiles.set(w.x + ',' + w.y, w); }
      pose = TK.exitPose(pose, def);
    }
    const hut = (h) => { const p = at[h[0]], hd = (p.d + (h[1] > 0 ? 1 : 3)) & 3; return { x: p.x + DX[hd], y: p.y + DY[hd], dir: hd, d: p.d }; };
    const E = hut(design.entrance), X = hut(design.exit), back = E.d ^ 2;
    // how far the track reaches behind the entrance hut's station piece (the turn that closes the circuit)
    let behind = 0;
    for (const w of tiles.values()) behind = Math.max(behind, (w.x - (E.x - DX[E.dir])) * DX[back] + (w.y - (E.y - DY[E.dir])) * DY[back]);
    // the exit hut further along the same platform: the usual case, and the one the player builds
    const m = (X.x - E.x) * DX[E.d] + (X.y - E.y) * DY[E.d], inLine = X.dir === E.dir && X.d === E.d && m >= 1 && X.x === E.x + DX[E.d] * m && X.y === E.y + DY[E.d] * m;
    return (shapes[key] = { tiles: [...tiles.values()], E, X, behind, inLine });
  }
  /** Place a built-in track design on the best plot. Returns the ride or null. */
  this.design = function (id, opts) {
    opts = opts || {};
    const design = TK.design(id);
    return place(id, design, TK.designInfo(design).cost, opts.sale === undefined ? false : opts.sale, opts);
  };
  /** The plots a design could stand on, best first (at most 6). */
  function plots(id, opts) {
    const design = TK.design(id), gap = opts.gap || 5, rough = opts.rough === undefined ? 1 : opts.rough;
    const sale = opts.sale === undefined ? false : opts.sale;
    survey(sale);
    const st = sv.st, cands = [];
    for (let d = 0; d < 4; d++) {
      const sh = shape(design, d);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (st[y * W + x] !== FREE && st[y * W + x] !== SALE) continue;
        const tiles = [];
        let ok = true;
        for (const tl of sh.tiles) {
          const tx = x + tl.x, ty = y + tl.y;
          if (tx < 0 || ty < 0 || tx >= W || ty >= H) { ok = false; break; }
          const k = ty * W + tx;
          if (st[k] !== FREE && st[k] !== SALE) { ok = false; break; }
          tiles.push(k);
        }
        if (!ok) continue;
        const E = { x: x + sh.E.x, y: y + sh.E.y }, X = { x: x + sh.X.x, y: y + sh.X.y };
        if (E.x < 0 || E.y < 0 || E.x >= W || E.y >= H || X.x < 0 || X.y < 0 || X.x >= W || X.y >= H) continue;
        const ei = E.y * W + E.x, xi = X.y * W + X.x;
        if ((st[ei] !== FREE && st[ei] !== SALE) || (st[xi] !== FREE && st[xi] !== SALE)) continue;
        // the street past the end of the circuit (the ride takes little of it), or along its side (it
        // takes the ride's whole length, but the plot is shorter): whichever the land allows
        for (const f of [sh.inLine ? stationFrontage(E, X, sh.E.dir, sh.E.d ^ 2, Math.max(sh.behind + 1, gap - 1)) : null, frontage(E, X, sh.E.dir, gap - 1)]) {
          if (!f) continue;
          const z = f.zs >= 0 ? f.zs : commonZ(tiles);
          const all = tiles.concat([ei, xi], f.queue, f.exit, f.strip.filter((i) => st[i] !== STREET));
          const s = score(all, f, z, rough, opts.reach || 40);
          if (s !== null) cands.push({ s: s + (f.o === sh.E.dir ? 40 : 0), f, z, tiles: all, track: tiles, extra: score.cost, x, y, d });
        }
      }
    }
    return shortlist(cands, 6);
  }
  function place(id, design, price, sale, opts) {
    const budget = opts.budget === undefined ? 300000 : opts.budget;
    for (const c of plots(id, opts)) {
      const land = c.tiles.filter((i) => M.own[i] === 2).length * T.landPrice();
      if (land > budget) continue;
      const blocked = new Set(c.tiles.filter((i) => c.f.strip.indexOf(i) < 0));
      if (!c.f.joined && self.join(c.f.strip, c.z, blocked, true) < 0) continue;
      if (!self.afford(price + c.extra)) return null;
      if (!self.prepare(c.tiles, c.z)) { log.push('could not grade a plot for ' + id); continue; }
      survey(sale);
      // (z is the height of the first rail: a design that begins above the ground, like the shuttle's spike, says by how much)
      const r = TK.placeDesign({ design: id, x: c.x, y: c.y, dir: c.d, z: c.z + (TK.designInfo(design).lift || 0) }, PAID);
      if (!r || !r.ok) { log.push('design ' + id + ': ' + (r ? r.err : 'no result')); continue; }
      const ride = R.get(r.id);
      if (!ride.entrance || !ride.exit) { log.push('design ' + id + ': no huts'); return ride; }
      if (!pave(ride, c.f, c.z, blocked)) { R.demolish({ id: ride.id }, PAID); return null; }
      finish(ride);
      built[id] = (built[id] || 0) + 1;
      built[design.type] = (built[design.type] || 0) + 1;
      return ride;
    }
    return null;
  }

  // ------------------------------------------------------------------ stalls
  /**
   * A stall or facility beside a street, counter to the street: in the room a ride leaves between its
   * queue line and its exit path when there is some, and away from the stalls of its kind.
   */
  this.shop = function (type, key) {
    survey(false);
    const st = sv.st, t = R.type(type), kind = (t.items || [])[0];
    const same = R.list().filter((r) => r.type === type || (kind && (R.type(r.type).items || [])[0] === kind));
    const rides = R.list().filter(R.isAttraction);
    const cands = [];
    const rate = (x, y, dir, bonus) => {
      const i = y * W + x, sx = x + DX[dir], sy = y + DY[dir], si = sy * W + sx;
      if (st[i] !== FREE || st[si] !== STREET || !M.isFlat(x, y) || M.minZ(x, y) !== sv.pz[si]) return;
      let near = 30, busy = 0;
      for (const r of same) near = Math.min(near, Math.abs(r.x - x) + Math.abs(r.y - y));
      for (const r of rides) if (Math.abs(r.x + r.w / 2 - x) + Math.abs(r.y + r.h / 2 - y) <= 10) busy++;
      cands.push({ s: Math.min(near, 16) * 2 + busy * 3 + bonus - sv.dGate[si] * 0.2, x, y, dir });
    };
    for (const sp of spare) rate(sp.x, sp.y, sp.dir, 12);
    if (cands.length < 3) {
      for (const si of sv.streets) {
        const x = si % W, y = (si - x) / W;
        let links = 0;
        for (let d = 0; d < 4; d++) if (sv.pk[(y + DY[d]) * W + x + DX[d]] === 1) links++;
        if (links < 2) continue;                         // the end of a street: it will want to go on
        for (let d = 0; d < 4; d++) rate(x + DX[d], y + DY[d], d ^ 2, 0);
      }
    }
    cands.sort((a, b) => b.s - a.s);
    for (const c of cands) {
      if (!R.build({ type, x: c.x, y: c.y, dir: c.dir }, { test: true }).ok) continue;
      self.clear([c.y * W + c.x]);
      const r = must(R.build({ type, x: c.x, y: c.y, dir: c.dir }, PAID), type);
      if (!r) return null;
      built[key || type] = (built[key || type] || 0) + 1;
      if (key && key !== type) built[type] = (built[type] || 0) + 1;
      return R.get(r.id);
    }
    return null;
  };
  /**
   * Fountains and trees on the free land round a ride's station (scenery raises its excitement and
   * what a ride on it is worth); n pieces at most. Returns how many were placed.
   */
  this.plant = function (ride, n) {
    if (!G.scenery) return 0;
    survey(false);
    const ids = ['fountain.jet', 'tree.maple', 'tree.oak'].filter((k) => G.content.available('scenery', k));
    if (!ids.length) return 0;
    const cx = ride.x + ride.w / 2, cy = ride.y + ride.h / 2, r = Math.max(ride.w, ride.h) / 2 + 2.5, spots = [];
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const i = y * W + x;
      if (x < 0 || y < 0 || x >= W || y >= H || sv.st[i] !== FREE || M.elementsAt(x, y).length || !M.isFlat(x, y) || sv.ahead[i]) continue;
      let beside = false;
      for (let k = 0; k < 4; k++) if (sv.pk[(y + DY[k]) * W + x + DX[k]] === 1) beside = true;      // room for a stall: left alone
      if (!beside) spots.push([Math.abs(x + 0.5 - cx) + Math.abs(y + 0.5 - cy), x, y]);
    }
    spots.sort((a, b) => a[0] - b[0]);
    let done = 0;
    for (let k = 0; k < spots.length && done < n; k++) {
      const p = G.scenery.place({ id: ids[k % ids.length], x: spots[k][1], y: spots[k][2] }, PAID);
      if (p && p.ok) done++;
    }
    return done;
  };
  /**
   * A landmark (a big piece of scenery that lifts the park rating and counts in the park value) on
   * free level land of the park, as near the gate as it fits, clear of the streets. True when it stands.
   */
  this.landmark = function (id) {
    const d = G.scenery && G.scenery.list().find((x) => x.id === id);
    if (!d || !G.content.available('scenery', id)) return false;
    survey(false);
    const w = d.w || 1, dp = d.d || 1, spots = [];
    for (let y = 1; y + dp < H - 1; y++) for (let x = 1; x + w < W - 1; x++) {
      let ok = true;
      const z = M.base[y * W + x];
      for (let j = -1; j <= dp && ok; j++) for (let i = -1; i <= w && ok; i++) {
        const k = (y + j) * W + x + i, inside = i >= 0 && j >= 0 && i < w && j < dp;
        if (inside ? sv.st[k] !== FREE || M.elementsAt(x + i, y + j).length || !M.isFlat(x + i, y + j) || M.base[k] !== z || sv.ahead[k] : sv.pk[k] === 1) ok = false;
      }
      if (ok) spots.push([Math.abs(x + w / 2 - gate.x) + Math.abs(y + dp / 2 - gate.y), x, y]);
    }
    spots.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < spots.length && k < 30; k++) { const p = G.scenery.place({ id, x: spots[k][1], y: spots[k][2] }, PAID); if (p && p.ok) return true; }
    return false;
  };
  /** The park as text, for a person to look at (north up): # street, = queue, R ride, S stall, ~ water, . level land at gate height. */
  this.draw = function () {
    const rows = [];
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (M.own[y * W + x] === 1) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (let y = Math.max(0, y0 - 2); y <= Math.min(H - 1, y1 + 2); y++) {
      let row = '';
      for (let x = Math.max(0, x0 - 2); x <= Math.min(W - 1, x1 + 2); x++) {
        const i = y * W + x, els = M.elementsAt(x, y), dz = Math.round((M.minZ(x, y) - gate.z) / STEP), p = els.find((e) => e.t === 'path');
        let ch = M.own[i] === 0 ? ' ' : M.own[i] === 2 ? '+' : M.waterZ(x, y) ? '~' : !M.isFlat(x, y) ? '/' : dz === 0 ? '.' : dz > 0 ? String.fromCharCode(96 + Math.min(26, dz)) : String.fromCharCode(64 + Math.min(26, -dz));
        if (x === gate.x && y === gate.y) ch = 'G';
        else if (p) ch = p.kind === 'queue' ? '=' : p.slope >= 0 ? '%' : P.onGround(p, x, y) ? '#' : 'H';
        else if (els.some((e) => e.t === 'shop')) ch = 'S';
        else if (els.some((e) => e.t === 'ride.hut')) ch = 'h';
        else if (els.some((e) => e.t === 'track')) ch = 'T';
        else if (els.some((e) => e.t === 'ride')) ch = 'R';
        else if (els.some((e) => e.t.indexOf('scenery') === 0) && M.own[i] === 1) ch = els.some((e) => !natural(e)) ? '*' : dz === 0 ? ',' : ch;
        row += ch;
      }
      rows.push(row);
    }
    return rows.join('\n');
  };
  survey(false);
}

/** Running roller coasters that meet the objective's bar, as the objective counts them. */
function coastersNow(G, def) {
  const R = G.rides, seen = {};
  let n = 0;
  for (const r of R.list()) {
    const t = R.type(r.type);
    if (!t || t.category !== 'coaster' || !r.tested || r.status !== 'open' || !r.entrance || !r.exit || !(R.stats(r).customers > 0)) continue;
    if (r.ratings.excitement < def.excitement || (def.distinct && seen[r.type])) continue;
    seen[r.type] = 1; n++;
  }
  return n;
}

/**
 * Play scenario `id` to one month past its deadline. style: a key of FLAWS (played at the skill of the
 * scenario's tier) or a style object. opts: {months: stop early, verbose, seed: layout of a management
 * scenario, simSeed: another draw of the sim's random stream}.
 * Returns {status, reason, wonIn, months: [{m, guests, rating, cash, loan, fee, value, dirty, broken, rides, status, v}], log, errors, built, rides, final, totals, profit, word, park}.
 */
export function play(G, id, style, opts) {
  opts = opts || {};
  const R = G.rides, P = G.paths, S = G.staff, E = G.economy;
  // (a management scenario is played in the park of layout opts.seed: the entry's own when none is given)
  if (!G.scenarios.start(id, { force: true, quiet: true, seed: opts.seed }).ok) throw new Error('scenario did not start');
  // (opts.simSeed: another draw of the same scenario. The map, the park and its layout stay as they
  // were built; the sim's random stream from the first tick on (arrivals, breakdowns, weather, the
  // guests' choices) is reseeded. 0 or none: the scenario's own stream.)
  if (opts.simSeed) G.rng.seed((G.state.seed ^ Math.imul(opts.simSeed, 0x2545f491)) | 0);
  const how = typeof style === 'object' && style ? style : styleFor(G, id, style);
  const skip = (duty) => !!(how.skip && how.skip.indexOf(duty) >= 0);
  const name = typeof style === 'string' ? style : style ? 'custom' : 'sensible';
  const park = new Park(G, how), built = park.built, log = park.log, months = [];
  const def = G.objectives.def() || { type: 'none' };
  // (a goals objective that asks for the loan to be gone is played as a repay objective, one with a
  // month's profit as a profit objective is not: only the deadline month counts there)
  const repaying = def.type === 'repay' || (def.type === 'goals' && !!def.goals && def.goals.loan !== undefined);
  // (the figures of a goals objective as they were judged, at the end of the deadline month)
  let judged = null;
  if (def.type === 'goals') G.events.on('objectiveDone', () => { if (!judged) { judged = {}; for (const k in def.goals) judged[k] = G.objectives.metric(k); } });
  // (invented, and not taller than the scenario allows: a player reads the briefing)
  const maxHeight = (G.scenarios.rule && G.scenarios.rule('maxHeight')) || 0;
  // (nor a coaster of a kind the scenario does not allow)
  const onlyCoasters = (G.scenarios.rule && G.scenarios.rule('coasterTypes')) || null;
  const avail = (t) => G.content.available('ride', t) && !(maxHeight && R.type(t) && R.type(t).kind === 'flat' && R.type(t).height > maxHeight) &&
    !(onlyCoasters && R.type(t) && R.type(t).category === 'coaster' && onlyCoasters.indexOf(t) < 0);
  const cash = () => G.finance.cash();
  const attractions = () => R.list().filter(R.isAttraction);
  const prebuilt = R.list().length > 0;
  const limit = () => Math.floor(E.maxLoan() * how.borrow / E.LOAN_STEP) * E.LOAN_STEP;
  // The reserve: the style's, and never less than what the park costs to run for a month (a wet month
  // can halve the takings, the wages stay).
  let reserve = how.reserve;
  const upkeep = () => {
    const fin = G.finance.months(), v = (fin[fin.length - 2] || fin[fin.length - 1] || { v: {} }).v;
    return -((v.wages || 0) + (v.running || 0) + (v.interest || 0) + (v.research || 0));
  };
  /** Can `cost` be paid, keeping the reserve? Borrows what is missing when the style allows. */
  const afford = (cost, keep) => {
    const need = cost + (keep === undefined ? reserve : Math.max(keep, reserve / 2)) - cash();
    if (need <= 0) return true;
    const room = limit() - E.loan();
    if (room < need || noDebt) return false;
    // (a manager does not borrow to build while the park he has loses money)
    if (how.manage && lastNet() <= 0) return false;
    return !!E.borrow({ amount: Math.ceil(need / E.LOAN_STEP) * E.LOAN_STEP }).ok;
  };
  /** Operating result of the last complete month, cents. */
  const lastNet = () => {
    const fin = G.finance.months(), v = (fin[fin.length - 2] || { v: {} }).v;
    let net = 0;
    for (const k in v) if (k !== 'construction' && k !== 'landscaping' && k !== 'land') net += v[k];
    return net;
  };
  let noDebt = false;                              // the last stretch of a repay object: nothing more is borrowed
  /** Could it be paid at all, loan included? (Asked before looking for a plot; nothing is borrowed yet.) */
  const could = (cost, keep) => cash() + (noDebt ? 0 : Math.max(0, limit() - E.loan())) >= cost + (keep === undefined ? reserve : Math.max(keep, reserve / 2));
  park.afford = (cents) => afford(cents);
  const crew = (t) => S.list().filter((c) => c.type === t).length;
  /** What the park takes in a month: the mean of the last three complete months (the running one while there is no other), cents. */
  const income = () => {
    const fin = G.finance.months(), last = fin.length > 1 ? fin.slice(-4, -1) : fin.slice(-1);
    let sum = 0;
    for (const rec of last) for (const k in rec.v) if (rec.v[k] > 0) sum += rec.v[k];
    return sum / Math.max(1, last.length);
  };
  // A manager's crew: nobody more is hired once the wages are this share of the takings, and people
  // go when they pass the second share. (Between the two the crew stays: a park whose crew followed
  // every wet month down lost its rating, then its guests, then the next handyman.)
  const WAGE_SHARE = 0.3, WAGE_MOST = 0.45;
  const hire = (t) => {
    if (skip('staff')) return;
    if (how.maxCrew && S.list().length >= how.maxCrew) return;       // (a crew of this size and no more)
    // (a manager hires what the park can pay: two handymen and a mechanic whatever it earns)
    if (how.manage && crew(t) >= (t === 'handyman' ? 2 : t === 'mechanic' ? 1 : 0) && S.monthlyWages() + S.wage(t) > WAGE_SHARE * income()) return;
    const r = S.hire({ type: t }, PAID);
    if (!r.ok) log.push('hire ' + t + ': ' + r.err);
    return r.ok ? r.id : null;
  };
  // Mowers: handymen with the sweeping duty off (they mow, empty bins, water and fix), hired for the
  // lawns beside the paths. Litter comes first for a handyman who sweeps, so in a busy park the lawns
  // wait; a sensible player hires one when long grass costs points (stage-3 BALANCE, flag grass).
  const mowers = () => S.list().filter((c) => c.type === 'handyman' && !(c.duty & 1)).length;
  // What mending smashed furniture cost since the last call (a month), cents.
  let repairsSeen = (G.state.staff.tot && G.state.staff.tot.repairs) || 0, lastRepairs = 0;
  const repairBill = () => {
    const now = (G.state.staff.tot && G.state.staff.tot.repairs) || 0;
    lastRepairs = now - repairsSeen; repairsSeen = now;
    return lastRepairs;
  };
  const sweepers = () => crew('handyman') - mowers();

  // ---- what there is to build
  // In the order a player tends to want them: the opening four, a first coaster, the flat rides as
  // research brings them, bigger tracked rides in between. (The wave 2A rides and stalls of research tiers
  // 1-2 are on the lists, so the plays use what research brings in their place.) A key of DESIGN is a built-in track
  // design (and stands for its ride type).
  const DESIGN = { chalkSquares: 'hopCoaster', heronWater: 'raftRide', pebbleRun: 'pocketCoaster', hayWagon: 'timberCoaster', hairpinCircuit: 'goKarts', millRace: 'logFlume', silverArrow: 'steelCoaster', parkLine: 'miniRailway',
    countryLane: 'carRide', copperGulch: 'mineTrain', skyShuttle: 'monorail', ringMaster: 'loopCoaster',
    // the wave 2B types where the list has their counterpart already (G-SCEN item 5): a ride standing up and
    // one hanging below the rail beside the looping coaster, the swinging coaster beside the steel one, the
    // little cars through a dark house beside the haunted house (the chairlift, of two stations, is not built)
    tallStory: 'standUpCoaster', roostRun: 'invertedCoaster', pendulumRun: 'swingCoaster', cobwebLane: 'ghostTrain' };
  let WANT = ['carousel', 'slide', 'cups', 'ship', 'pebbleRun', 'ferris', 'bumper', 'swing', 'chalkSquares', 'maze', 'haunted', 'hayWagon', 'simulator', 'spinner', 'crookedHouse', 'scrambler', 'circus', 'hairpinCircuit', 'millRace',
    'lookout', 'drop', 'pendulum', 'silverArrow', 'copperGulch', 'heronWater', 'ringMaster', 'cobwebLane', 'pendulumRun', 'tallStory', 'roostRun'];
  // the slow sightseeing rides (a train, old cars, a monorail) come when the park has two of everything else
  const LATE = ['parkLine', 'countryLane', 'skyShuttle'];
  const STALLS = ['infoKiosk', 'iceCreamStall', 'fryShack', 'lemonadeStand', 'balloonStall', 'popcornCart', 'coffeeStall', 'hotDogCart', 'pizzaOven', 'teeShirtStall', 'firstAid', 'candyFlossStall', 'noodleBar', 'souvenirShop', 'cashMachine', 'bubbleTeaStall'];
  const costOf = (design) => G.track.designInfo(G.track.design(design)).cost;
  // The guests of this park: a ride below what the typical one finds worth the walk is left out, and
  // where they come for thrills the thrill rides are built first.
  const cfg = G.guests.config(), taste = (cfg.intensityMin + cfg.intensityMax) / 2 - 2.75;
  const figures = (id) => { const d = DESIGN[id] ? G.track.design(id).stats : R.type(id).ratings; return DESIGN[id] ? { e: d.e, i: d.i } : { e: d.excitement, i: d.intensity }; };
  const dull = (id) => { const f = figures(id); return f.e < taste * 0.5 && f.i < taste - 1; };
  WANT = WANT.filter((id) => !dull(id));
  // (a design taller than the scenario allows is greyed in the catalogue: the player does not try it)
  // (designInfo.top is the height of the rails; the limit counts the clearance over them, 4 m)
  if (maxHeight) WANT = WANT.filter((id) => !DESIGN[id] || G.track.designInfo(G.track.design(id)).top + 4 <= maxHeight * G.C.ZU_M);
  if (cfg.intensityMin >= 3) WANT = WANT.filter((id) => figures(id).i >= taste - 1).concat(WANT.filter((id) => figures(id).i < taste - 1));
  let noPlot = 0;                                  // months in a row in which a ride was wanted, paid for and found no plot
  // A coaster objective: the land is kept for the coasters that count, no other tracked rides until they stand.
  const keepLand = def.type === 'coasters';
  /**
   * The next attraction: the first kind on the list that the park lacks, is invented, can be paid for
   * and finds a plot; then second, third and fourth ones (tracked rides: two). most: copies at most.
   * When the park's own land is full the style may buy land for a plot.
   */
  const attraction = (most) => {
    if (skip('grow')) return false;
    if (how.maxRides && attractions().length >= how.maxRides) return false;
    const o = noPlot > 1 && how.land ? { sale: true, budget: how.land } : undefined;
    if (noPlot > 3 && noPlot % 4) { noPlot++; return false; }      // the park is full: look again now and then
    let missed = false;
    for (let n = 1; n <= (most || 4); n++) {
      let saveUp = false;
      for (const id of n === 3 ? LATE.concat(WANT) : WANT) {
        const type = DESIGN[id] || id;
        if (!avail(type) || (built[type] || 0) >= (LATE.indexOf(id) >= 0 ? 1 : n) || (DESIGN[id] && ((n > 2 && LATE.indexOf(id) < 0) || keepLand))) continue;
        if (!could((DESIGN[id] ? costOf(id) + 60000 : R.type(id).cost + 30000))) { if (!DESIGN[id] && n === 1) saveUp = true; continue; }
        if (DESIGN[id] ? park.design(id, o) : park.ride(id, o)) { noPlot = 0; return true; }
        missed = true;
      }
      // a flat ride the park does not have yet is within sight: save for it, no second slide meanwhile
      if (saveUp) break;
    }
    if (missed) noPlot++;
    return false;
  };
  const stall = (needsOnly) => {
    if (!how.stalls || skip('needs')) return false;
    if (how.maxStalls && R.list().length - attractions().length >= how.maxStalls) return false;
    const can = (type) => avail(type) && afford(R.type(type).cost);
    for (const type of ['burgerBar', 'sodaStand', 'restroom']) if (!built[type] && can(type)) return !!park.shop(type);
    for (const type of needsOnly ? ['infoKiosk'] : STALLS) if (!built[type] && can(type)) return !!park.shop(type);
    // a second meal, drink and restroom for every eight rides
    const sets = Math.floor(attractions().length / 8);
    for (const type of ['burgerBar', 'sodaStand', 'restroom', 'infoKiosk', 'iceCreamStall', 'lemonadeStand', 'coffeeStall', 'fryShack']) if ((built[type] || 0) <= sets && can(type)) return !!park.shop(type);
    return false;
  };

  // ---- the objective's own demands
  // Coasters: the built-in designs that clear the bar as built, the best first, and those that fall a
  // little short of it (fountains and trees round the station make up the difference). One that would
  // sink under the bar within two years as it ages is kept for last, so that it is new when the count
  // is made.
  const coasterPlan = () => {
    const list = [];
    // the wave 2B types are left out: the player would wait for a type it may never get
    for (const d of G.track.designs()) if (R.type(d.type).category === 'coaster' && d.stats && d.stats.e >= def.excitement - 0.45 && !(G.trackTypesMore && G.trackTypesMore.list.some((q) => q.id === d.type))) list.push(d);
    list.sort((a, b) => b.stats.e - a.stats.e);
    return list;
  };
  const lasting = (d) => d.stats.e * 0.9 >= def.excitement;
  // {have: ride types with a coaster over the bar (one not tested yet counts), n: how many count, weak: under the bar}
  const coasterState = () => {
    const have = {}, weak = [];
    let n = 0;
    for (const r of attractions()) {
      if (R.type(r.type).category !== 'coaster' || !r.ratings) continue;
      const good = (r.tested ? r.ratings.excitement : 99) >= def.excitement && !(r.tk && r.tk.fail);
      if (good && !(def.distinct && have[r.type])) { have[r.type] = 1; n++; } else if (!good && r.tested) weak.push(r);
    }
    return { have, n, weak };
  };
  /**
   * The coaster to build next for the objective: {design, cost, need} | null (nothing more is needed,
   * or nothing is invented yet). need: cents to have in hand before starting on it; the short-lived
   * ones are built in one go, so it is the price of all that are still missing.
   */
  const coasterNext = () => {
    if (def.type !== 'coasters') return null;
    const cs = coasterState();
    if (cs.n >= def.count) return null;
    // a coaster just under the bar that scenery may yet lift is not replaced
    const lift = cs.weak.filter((r) => r.ratings.excitement >= def.excitement - 0.6 && !(def.distinct && cs.have[r.type]));
    const missing = def.count - cs.n - lift.length;
    if (missing <= 0) return null;
    const plan = coasterPlan().filter((d) => !(def.distinct && (cs.have[d.type] || lift.some((r) => r.type === d.type))));
    const kinds = {};                              // the best design of every kind that can still be had
    for (const d of plan) if (!kinds[d.type]) kinds[d.type] = d;
    const strong = Object.values(kinds).filter(lasting);
    for (const d of def.distinct ? Object.values(kinds) : plan) {
      if (!avail(d.type)) continue;
      if (lasting(d)) return { design: d.id, cost: costOf(d.id), need: costOf(d.id) };
      if (missing > (def.distinct ? Object.values(kinds).filter((k) => !lasting(k)).length : 0) && strong.length) continue;      // a lasting one is still to come: wait for it
      let need = 0, left = missing;
      for (const k of def.distinct ? Object.values(kinds).filter((x) => !lasting(x)) : [d]) if (left-- > 0) need += costOf(k.id) + 40000;
      return { design: d.id, cost: costOf(d.id), need: def.distinct ? need : missing * (costOf(d.id) + 40000) };
    }
    return null;
  };
  let noRoom = 0;                                  // tries in a row in which the coaster was paid for and found no plot
  const coaster = () => {
    const next = coasterNext();
    if (!next) return false;
    if (!could(Math.max(next.need, next.cost + 60000), how.reserve / 2)) return false;
    park.afford = (cents) => afford(cents, how.reserve / 2);
    // on the park's own land; when that is full, on land the style can pay for
    const ride = park.design(next.design, { gap: 6, rough: 2 }) || (how.land ? park.design(next.design, { gap: 6, rough: 2, sale: true, budget: 4 * how.land }) : null);
    park.afford = (cents) => afford(cents);
    noRoom = !ride ? noRoom + 1 : 0;
    return !!ride;
  };
  // Research: at the style's level when the park can pay for it (a park that clears less than twice the
  // bill a month has other worries), starting as the scenario left it when money is short. A coaster
  // objective wants the coaster types first, at full funding; when the last of them is invented
  // everything else is switched on again.
  const before = {};
  for (const c of G.research.CATEGORIES) before[c] = G.research.priority(c);
  const research = (first) => {
    if (how.research < 0) return;                  // (left as the scenario set it)
    if (!how.research) { if (first) G.research.setFunding({ level: 0 }); return; }
    const fin = G.finance.months(), v = (fin[fin.length - 2] || { v: {} }).v;
    let net = 0;
    for (const k in v) if (k !== 'construction' && k !== 'landscaping' && k !== 'land' && k !== 'research') net += v[k];
    let level = how.research;
    if (first) { if (cash() < 500000) level = Math.min(level, G.research.funding()); } else while (level > 0 && net < 2 * G.research.monthlyCost(level)) level--;
    if (def.type === 'coasters') {
      const cs = coasterState();
      const need = cs.n < def.count && coasterPlan().some((d) => !avail(d.type) && !(def.distinct && cs.have[d.type]));
      if (need) level = 3;
      for (const c of G.research.CATEGORIES) G.research.setPriority({ category: c, on: need ? c === 'coaster' : before[c] || c === 'thrill' || c === 'gentle' });
    }
    if (level !== G.research.funding() && !G.research.setFunding({ level }).ok) log.push('research funding refused');
  };
  research(true);

  // ---- opening day: three gentle rides and a thrill ride, a meal, a drink, a restroom; a crew
  if (how.grow !== 'never') {
    for (const id of WANT) if (!DESIGN[id] && !built[id] && attractions().length < 4 && avail(id) && afford(R.type(id).cost)) park.ride(id);
    if (how.stalls) for (const type of ['burgerBar', 'sodaStand', 'restroom']) if (!built[type] && afford(R.type(type).cost)) park.shop(type);
  }
  if (how.handymen && !skip('staff')) while (crew('handyman') < 2) hire('handyman');
  if (how.mechanics && !skip('staff')) while (crew('mechanic') < 1) hire('mechanic');
  // ---- prices: read the "fair price" off the ride window and ask a little less
  const price = () => {
    if ((!how.price && !how.fee) || skip('prices')) return;            // (a player who leaves every price as the game set it)
    for (const r of attractions()) {
      if (G.park.canChargeRides()) R.setPrice({ id: r.id, price: Math.min(R.MAX_PRICE, Math.round(R.fairPrice(r) * how.price / 10) * 10) });
    }
    if (G.park.canChargeEntry()) G.park.setEntryFee({ fee: Math.max(100, Math.round(G.park.entranceValue() * how.fee / 50) * 50) });
  };
  price();

  // ---- the manager's work (how.manage): a park that stands wants keeping before it wants more rides
  const M = G.map;
  let zoned = '';
  /** Patrol zones: the park in strips side by side, one for each handyman and each mechanic. */
  const zones = () => {
    if (skip('staff')) return;
    const sig = crew('handyman') + ':' + crew('mechanic');
    if (sig === zoned) return;
    zoned = sig;
    let x0 = M.W, y0 = M.H, x1 = 0, y1 = 0;
    const tiles = [];
    M.forEachElement((el, x, y) => { if (el.t === 'path' && M.isOwned(x, y)) { tiles.push({ x, y }); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } });
    if (!tiles.length) return;
    const wide = x1 - x0 >= y1 - y0;
    tiles.sort((a, b) => wide ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x);
    for (const type of ['handyman', 'mechanic']) {
      const list = S.list().filter((c) => c.type === type), n = list.length;
      for (let i = 0; i < n; i++) {
        S.setZone({ id: list[i].id, clear: true });
        if (n < 2) continue;
        const cut = (k) => { const t = tiles[Math.floor(k * tiles.length / n)]; return wide ? t.x : t.y; };
        const lo = i === 0 ? (wide ? x0 : y0) - 2 : cut(i), hi = i === n - 1 ? (wide ? x1 : y1) + 2 : cut(i + 1) - 1;
        // (thirty handymen in a park forty tiles wide: two may share a strip)
        S.setZone({ id: list[i].id, rect: wide ? [lo, y0 - 2, Math.max(hi, lo), y1 + 2] : [x0 - 2, lo, x1 + 2, Math.max(hi, lo)], on: true });
      }
    }
  };
  /** Mechanics to what is broken; the most worn rides refurbished, two a month at most, the busiest first. */
  const service = () => {
    if (skip('maint')) return;
    for (const r of attractions()) if (r.broken && !r.broken.mech) R.callMechanic({ id: r.id });
    // (a refurbishment is paid out of the running costs: one a month, from money the park has
    // made, and not while the objective counts the month's profit or the bank is waiting)
    const fin = G.finance.months(), v = (fin[fin.length - 2] || { v: {} }).v;
    let net = 0;
    for (const k in v) if (k !== 'construction' && k !== 'landscaping' && k !== 'land') net += v[k];
    const waiting = G.objectives.status() === 'ongoing' && (def.type === 'profit' || (repaying && E.loan() > 0));
    if (net <= 0 || waiting) return;
    const worn = attractions().filter((r) => !r.broken && !r.rf && r.status === 'open' && R.wear(r) >= 30).sort((a, b) => R.stats(b).customersPerMonth - R.stats(a).customersPerMonth);
    for (const r of worn) {
      const cost = R.refurbishCost(r);
      if (cost > net || cash() < cost + 2 * reserve) continue;
      if (R.refurbish({ id: r.id }).ok) break;
    }
  };
  /** Dirty paths in spite of the handymen: more bins, on street tiles that have nothing yet. */
  const bins = () => {
    if (skip('furnish')) return;
    benches();
    if (P.dirtiness().ratio < 0.05) return;
    let n = 0, k = 0;
    M.forEachElement((el, x, y) => {
      if (n >= 6 || el.t !== 'path' || el.item || el.slope >= 0 || !M.isOwned(x, y) || (k++ % 5)) return;
      if (afford(3000) && P.placeItem({ x, y, item: 'bin' }).ok) n++;
    });
  };
  /** A park without benches (a built park lacking them): one on every eighth street tile that has nothing yet. */
  const benches = () => {
    let streets = 0;
    M.forEachElement((el, x, y) => { if (el.t === 'path' && el.kind === 'path' && M.isOwned(x, y)) streets++; });
    if (P.itemStats().benches * 25 >= streets) return;
    let n = 0, k = 0;
    M.forEachElement((el, x, y) => {
      if (n >= 8 || el.t !== 'path' || el.kind !== 'path' || el.item || el.slope >= 0 || el.gate || !M.isOwned(x, y) || (k++ % 8)) return;
      if (afford(3000) && P.placeItem({ x, y, item: 'bench' }).ok) n++;
    });
  };
  /**
   * A crew the park cannot pay for is cut down, the last hired first. (Not a crew that is merely
   * larger than a rule of thumb says: the manager of the biggest park cut its thirty handymen to
   * fourteen, and the rating fell by two hundred points within the year.)
   */
  const trim = () => {
    if (skip('staff')) return;
    const rides = attractions().length;
    // entertainers and guards first, then handymen down to three, mechanics down to one for every ten rides
    // (guards that pay for themselves in repairs stay: as many as the repair bill is worth wages)
    const least = { entertainer: 0, security: Math.floor(lastRepairs / (1.5 * S.wage('security'))), handyman: 3, mechanic: Math.max(1, Math.ceil(rides / 10)) };
    for (const type of ['entertainer', 'security', 'handyman', 'mechanic']) {
      while (S.monthlyWages() > WAGE_MOST * income() && crew(type) > least[type]) {
        const list = S.list().filter((c) => c.type === type);
        if (!S.fire({ id: list[list.length - 1].id }).ok) break;
      }
    }
  };
  /**
   * A crew far larger than the park needs (an overstaffed park): more than twice what the rules of
   * thumb of the month's hiring would hire, plus one, is cut at once to half as many again as they
   * would, the last hired first. (The money rule of trim() alone cut such a crew in the first months,
   * while the takings were still low, by more than half: the paths went dirty and the park lost its
   * guests.)
   */
  const surplus = (crowd) => {
    if (skip('staff')) return;
    const rides = attractions().length;
    const need = { handyman: Math.min(2 + Math.floor(crowd / 90), 2 + Math.floor(P.count() / 20)) + mowers(), mechanic: 1 + Math.floor(rides / 7), security: 1 + Math.floor(crowd / 300), entertainer: 1 + Math.floor(crowd / 300) };
    for (const type in need) {
      if (crew(type) <= 2 * need[type] + 1) continue;
      while (crew(type) > Math.ceil(need[type] * 1.5)) {
        const list = S.list().filter((c) => c.type === type);
        if (!S.fire({ id: list[list.length - 1].id }).ok) break;
      }
    }
  };
  /** Stall prices as the guests find them fair (the default of each item). */
  const stallPrices = () => {
    if (skip('prices')) return;
    for (const shop of R.list()) {
      if (R.isAttraction(shop) || !shop.prices) continue;
      for (const item in shop.prices) { const it = G.shops.item(item); if (it && it.defaultPrice > 0 && shop.prices[item] !== it.defaultPrice) G.shops.setPrice({ id: shop.id, item, price: it.defaultPrice }); }
    }
  };
  /**
   * A ride that has cost more than it took for three months running, with hardly a rider, is closed
   * down and sold (one a month, never the last of its class, and not below three quarters of the
   * rides the park came with: an empty park draws nobody).
   */
  const losing = {}, rides0 = attractions().length;
  const prune = () => {
    let sold = false;
    for (const r of attractions()) {
      const st = R.stats(r);
      losing[r.id] = st.profitPerMonth < -2000 && st.customersPerMonth < 6 && !r.broken ? (losing[r.id] || 0) + 1 : 0;
      if (sold || losing[r.id] < 3 || attractions().length <= Math.ceil(rides0 * 0.75)) continue;
      const cat = R.type(r.type).category;
      if (attractions().filter((o) => R.type(o.type).category === cat).length < 2) continue;
      if (R.demolish({ id: r.id }).ok) { sold = true; built[r.type]--; }
    }
  };

  const deadline = G.objectives.monthsLeft() > 0 ? G.objectives.monthsLeft() : 20;
  const total = Math.min(opts.months || 1e9, deadline + 1);       // one month past the deadline
  const grow = (m) => {
    const left = deadline - 1 - m;                 // whole months still to come before the deadline
    // A loan to repay: the park is built up in the first half; after that only what the park value
    // still needs, and every dollar over the reserve goes to the bank.
    const settle = repaying && m >= Math.floor(deadline * 0.5) && G.objectives.status() === 'ongoing';
    // (a manager who is to pay a loan back borrows nothing more from the first day: he builds from
    // what the park earns, and the bank gets its share every month, see below)
    noDebt = settle || (!!how.manage && repaying && G.objectives.status() === 'ongoing');
    settling = settle;
    // Saving for a coaster the objective needs: once the park is big enough to earn (sixteen rides)
    // nothing else is built meanwhile but the stalls the guests cannot do without.
    const next = coasterNext(), saving = !!next && attractions().length >= 16 && noRoom < 2;
    hold = saving;
    // The manager adds nothing while the objective counts each month's profit, and no more once the
    // park holds half as many guests again as a satisfaction objective asks for (a crowd is not content).
    if (how.manage && G.objectives.status() === 'ongoing' && (def.type === 'profit' || (def.type === 'satisfaction' && G.objectives.guestsAvg() >= def.guests * 1.5))) return;
    // (the park value the objective asks for: a parkValue objective's, or a goals objective's figure;
    // until stage 5 a goals objective read as 0 here, so a manager who was to repay the loan went on
    // building stalls to the end and finished with the value and the debt: docs/fusion-ports.md
    // s5-bal-manage)
    const valueGoal = def.type === 'goals' ? (def.goals && def.goals.parkValue) || 0 : def.value || 0;
    const enough = settle && E.parkValue() >= valueGoal * 1.25;
    for (let k = 0; k < how.pace; k++) {
      // what the objective asks for comes first, once there is a park round it (six rides and their
      // stalls: a coaster alone in a field earns nothing); then a stall one time, a ride the next
      if (attractions().length >= 6 && coaster()) continue;
      if (saving || enough) { stall(true); break; }
      const turn = (m * how.pace + k) % 2;
      const ride = () => !enough && attraction();
      if (!(turn ? stall() || ride() : ride() || stall())) break;
    }
    // Park value: in the last months what is left over goes into rides, the dearest first, early
    // enough for them to have had customers.
    if (def.type === 'parkValue' && left >= 1 && left <= 8 && G.objectives.status() === 'ongoing') {
      for (let k = 0; k < 6 && cash() > 2 * reserve; k++) if (!invest()) break;
    }
  };
  /** Money into assets: the dearest attraction that can be paid for and placed. */
  const invest = () => {
    if (skip('grow')) return false;
    const list = WANT.filter((id) => avail(DESIGN[id] || id)).map((id) => ({ id, cost: DESIGN[id] ? costOf(id) : R.type(id).cost })).sort((a, b) => b.cost - a.cost);
    const o = how.land ? { sale: noPlot > 1, budget: how.land } : undefined;
    for (const it of list) {
      if (cash() < it.cost + reserve + 60000) continue;
      if (DESIGN[it.id] ? park.design(it.id, o) : park.ride(it.id, o)) return true;
    }
    return false;
  };
  let wonIn = 0, hold = false, settling = false;   // hold: saving up, so the loan is not paid down meanwhile; settling: the last stretch of a repay objective
  // Three looks at the park a month. Every time: rides that have finished their test run open, rides
  // that were closed (a repaired crash, a ride the scenario left shut) open again.
  const tend = () => {
    if (how.grow === 'never') return;
    park.openTested();
    // A coaster a little under the objective's bar: fountains and trees round its station lift it.
    if (def.type === 'coasters' && how.grow === true && G.objectives.status() === 'ongoing') {
      for (const r of coasterState().weak) if (r.ratings.excitement >= def.excitement - 0.6 && (r.mods ? r.mods.scenery : 0) < 0.6 && cash() > reserve / 2 + 80000) park.plant(r, 10);
    }
    if (how.grow === true) for (const r of attractions()) if (r.status === 'closed' && !r.broken && !(r.tk && r.tk.fail)) R.setStatus({ id: r.id, status: r.kind === 'tracked' && !r.tested ? 'testing' : 'open' });
  };
  for (let m = 0; m < total; m++) {
    for (let k = 0; k < 3; k++) { G.sim.step(MONTH / 3); tend(); }
    reserve = Math.max(how.reserve, Math.round(1.5 * upkeep()));
    if (how.manage) { service(); stallPrices(); if (m >= 2) prune(); }
    if (how.grow === true) { research(false); grow(m); }
    // The crew: a handyman for every 90 guests and a mechanic for every 7 rides, and one more of either
    // when the paths are dirty or rides stand broken all the same (a big park is a long walk). Mowers
    // (above) for the long grass beside the paths (G.grass.untidy: a rating point per eight tiles).
    // (The guests the park draws now are counted too: by the time they are in, the crew is.)
    const dirt = P.dirtiness().ratio, down = attractions().filter((r) => r.broken).length, crowd = Math.max(G.park.guests(), Math.min(G.park.targetGuests(), G.park.guests() + 150));
    const sweep = Math.min(2 + Math.floor(crowd / 90) + (dirt > 0.06 ? 1 : 0), 2 + Math.floor(P.count() / 20));
    if (how.handymen) for (let k = 0; k < 3 && sweepers() < sweep; k++) hire('handyman');
    if (how.mechanics) for (let k = 0; k < 2 && crew('mechanic') < Math.min(1 + Math.floor(attractions().length / 7) + (down >= 3 ? Math.ceil(attractions().length / 14) : 0), 1 + Math.floor(attractions().length / 4)); k++) hire('mechanic');
    // smashed benches and bins: a guard on the beat, one for every 300 guests at most
    if (how.handymen && P.itemStats().broken >= 3 && crew('security') < 1 + Math.floor(crowd / 300)) hire('security');
    // a manager reads the repair bill: when mending what was smashed last month cost more than half as
    // much again as a guard's wage, a guard pays for himself (B: two guards in a park of 500 save $2,910
    // of repairs against $1,080 of wages), so he is hired whatever share of the takings the wages are,
    // one for every 250 guests at most (stage 5: the money spirals of docs/fusion-ports.md s5-bal-manage)
    const repairs = repairBill();
    if (how.manage && !skip('staff') && repairs > 1.5 * S.wage('security') && crew('security') < 1 + Math.floor(crowd / 250)) {
      const r = S.hire({ type: 'security' }, PAID);
      if (!r.ok) log.push('hire security: ' + r.err);
    }
    // a mower when long grass costs a few rating points, a second one when it costs twice as many (not
    // by a manager: his wages are held to a share of the takings, and in the management parks a mower
    // cost more than the grass: measured at the stage-3 BALANCE step)
    const lawn = G.grass && !how.manage ? Math.min(2, Math.floor(G.grass.untidy() / 40)) : 0;
    if (how.handymen && mowers() < lawn) { const id = hire('handyman'); if (id) S.setDuty({ id, duty: 'sweep', on: false }); }
    if (how.manage) { surplus(crowd); trim(); zones(); bins(); }
    // A manager whose paths are dirty keeps his sweepers off the lawns until they are clean again.
    if (how.manage && G.grass && !skip('staff')) {
      const on = dirt < 0.03 ? true : dirt > 0.06 ? false : null;
      if (on !== null) for (const c of S.list()) if (c.type === 'handyman' && (c.duty & 1) && !!(c.duty & 16) !== on) S.setDuty({ id: c.id, duty: 'mow', on });
    }
    // The loan: paid back when the objective says so, or when there is far more cash than the park needs.
    // Overdrawn: the bank lends what it still will rather than see the park declared insolvent.
    if (how.grow === true && cash() < 0 && E.maxLoan() - E.loan() >= E.LOAN_STEP) E.borrow({ amount: Math.min(E.maxLoan() - E.loan(), Math.ceil((reserve / 2 - cash()) / E.LOAN_STEP) * E.LOAN_STEP) });
    if (how.grow === true && E.loan() > 0 && !hold && !skip('money')) {
      const spare = cash() - (repaying ? (settling ? reserve / 2 : noDebt ? 1.5 * reserve : 2 * reserve) : 4 * reserve);
      const amount = Math.min(E.loan(), Math.floor(spare / E.LOAN_STEP) * E.LOAN_STEP);
      if (amount > 0) E.repay({ amount });
    }
    // Money to spare in a grown park: a landmark (one of each kind), the cheapest first.
    if (how.grow === true && !skip('grow') && !how.maxRides && attractions().length >= 14 && !hold && !noDebt && E.loan() === 0) {
      for (const d of G.scenery.list().filter((x) => x.landmark).sort((a, b) => a.cost - b.cost)) {
        if (built[d.id]) continue;
        if (cash() > d.cost + 3 * reserve + 150000 && park.landmark(d.id)) built[d.id] = 1;
        break;
      }
    }
    if (how.marketing && !skip('market') && how.grow === true && G.park.guests() >= 250 && !G.marketing.isActive('adPark') && !(G.scenarios.rule && G.scenarios.rule('noMarketing')) && cash() > 2 * reserve + 4 * G.marketing.weeklyCost('adPark')) G.marketing.start({ type: 'adPark', weeks: 4 });
    price();
    if (!wonIn && G.objectives.status() === 'won') wonIn = m + 1;
    const fin = G.finance.months(), last = fin[fin.length - 2] || fin[fin.length - 1];
    const row = {
      m: m + 1, guests: G.park.guests(), avg: G.objectives.guestsAvg(), rating: G.park.rating(), ravg: G.objectives.ratingAvg(), cash: Math.round(cash() / 100), loan: Math.round(E.loan() / 100),
      fee: G.park.entryFee() / 100, value: Math.round(E.parkValue() / 100), dirty: +P.dirtiness().ratio.toFixed(2),
      hap: G.objectives.happinessAvg ? G.objectives.happinessAvg() : 0, run: def.type === 'profit' ? G.objectives.profitRun(def.profit) : 0, since: G.objectives.profitSince ? Math.round(G.objectives.profitSince() / 100) : 0,
      broken: R.list().filter((r) => r.broken).length, rides: attractions().length, status: G.objectives.status(), v: last ? last.v : {},
    };
    if (def.type === 'coasters') row.coasters = coastersNow(G, def);
    if (def.type === 'goals') { row.goals = {}; for (const k in def.goals) row.goals[k] = G.objectives.metric(k); }
    months.push(row);
    if (opts.verbose) console.log('      ' + name + ' ' + JSON.stringify(row).replace(/"/g, ''));
  }
  const rides = attractions().map((r) => r.type + ' ' + r.price);
  // operating profit of the whole game: everything in the ledger but building, landscaping and land
  let profit = 0;
  for (const rec of G.finance.months()) for (const k in rec.v) if (k !== 'construction' && k !== 'landscaping' && k !== 'land') profit += rec.v[k];
  const o = G.objectives.state();
  return {
    status: o.status, reason: o.reason, wonIn, def, months, judged, log, errors: G.errors.list.slice(), built, rides, final: months[months.length - 1],
    totals: G.guests.totals(), profit: Math.round(profit / 100), word: G.park.wordOfMouth(), park, prebuilt, style: how,
  };
}

/**
 * What a play reached against its objective.
 * {won, month (of the win, 0 = not won), deadline, by: month / deadline, over: reached / asked at the
 *  deadline (guests or park value; 0 for the objectives that are won early), points: rating over the
 *  bar at the deadline, text: what was reached, in words}
 */
export function verdict(G, run) {
  const d = run.def, ms = run.months, dl = d.deadline || ms.length, at = ms[Math.min(ms.length, dl) - 1], upTo = ms.slice(0, dl);
  const usd = (dollars) => '$' + Math.round(dollars).toLocaleString('en-US');
  const out = { won: run.status === 'won', month: run.wonIn, deadline: dl, by: run.wonIn ? run.wonIn / dl : 0, over: 0, points: 0, text: '' };
  const early = out.won ? 'in month ' + run.wonIn + ' of ' + dl : '';
  // (a guests objective is judged on the averages of the last thirty days: at.avg and at.ravg)
  if (d.type === 'guests') { const g = at.avg === undefined ? at.guests : at.avg, r = at.ravg === undefined ? at.rating : at.ravg; out.over = g / d.guests; out.points = r - d.rating; out.text = g + ' guests at ' + r; }
  else if (d.type === 'parkValue') { out.over = at.value * 100 / d.value; out.text = usd(at.value); }
  else if (d.type === 'repay') out.text = early || 'still owes ' + usd(at.loan) + ', park value ' + usd(at.value);
  else if (d.type === 'coasters') out.text = early || Math.max(...upTo.map((m) => m.coasters || 0)) + ' coasters at best';
  else if (d.type === 'rideIncome') out.text = early || usd(Math.max(...upTo.map((m) => m.v.rides || 0)) / 100) + ' in the best month';
  else if (d.type === 'streak') out.text = early || 'never ' + d.months + ' months in a row';
  else if (d.type === 'satisfaction') { out.over = at.avg / d.guests; out.points = at.hap - d.happiness; out.text = at.hap + '% happy with ' + at.avg + ' guests'; }
  else if (d.type === 'profit') out.text = early || 'at best ' + Math.max(...upTo.map((m) => m.run || 0)) + ' of ' + d.months + ' months in a row';
  else if (d.type === 'goals') {
    // each figure as a share of its target (the loan, a ceiling: 1 when it is met), the least of them
    const g = run.judged || at.goals || {}, parts = [];
    // (a ceiling only passes or fails: the margin is that of the other figures, 1 when there are none)
    out.over = Infinity;
    let missed = Infinity;
    for (const k in d.goals) {
      const want = d.goals[k], cur = g[k] === undefined ? 0 : g[k], money = k !== 'guests' && k !== 'happiness' && k !== 'rating' && k !== 'openRides';
      if (k === 'loan') { if (cur > want) missed = want > 0 ? want / cur : 0; } else out.over = Math.min(out.over, want > 0 ? cur / want : 1);
      parts.push(k + ' ' + (money ? usd(cur / 100) : cur) + (k === 'loan' ? ' (at most ' : ' (') + (money ? usd(want / 100) : want) + ')');
    }
    out.over = Math.min(out.over === Infinity ? 1 : out.over, missed);
    out.text = parts.join(', ');
  }
  else if (d.type === 'profitTotal') { out.over = at.since * 100 / d.profit; out.text = usd(at.since) + ' of profit'; }
  if (!out.won && run.reason && run.reason !== 'deadline') out.text += ' (' + (run.reason === 'insolvent' ? 'insolvent' : 'rating too low, closed down') + ')';
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('balance-scenarios.player.mjs')) {
  const args = process.argv.slice(2), opt = {};
  const ids = args[0] && !args[0].includes('=') ? args.shift().split(',') : null;
  const styleName = args[0] && !args[0].includes('=') ? args.shift() : 'sensible';
  for (const a of args) { const [k, v] = a.split('='); opt[k] = v === 'false' ? false : v === 'true' ? true : +v; }
  const S0 = loadSim({ quiet: true }).G.scenarios;
  for (const d of S0.list().concat(S0.list('manage'))) {
    if (ids ? ids[0] !== 'all' && !ids.includes(d.id) : !!d.park) continue;      // (the management scenarios when they are named)
    const G = loadSim({ quiet: true }).G, t0 = Date.now();
    let r;
    const over = {};
    for (const k of ['pace', 'reserve', 'borrow', 'research', 'price', 'fee']) if (opt[k] !== undefined) over[k] = opt[k];
    try { r = play(G, d.id, Object.keys(over).length ? { ...styleFor(G, d.id, styleName), ...over } : styleName, { verbose: !!opt.verbose, months: opt.months, seed: opt.seed, simSeed: opt.simSeed }); } catch (e) { console.log(d.id, 'threw', e.stack.split('\n').slice(0, 4).join(' | ')); continue; }
    const v = verdict(G, r), n = r.months.length;
    const row = (m) => m.m + ':' + m.guests + 'g/' + m.rating + '/' + m.rides + 'r/$' + m.cash + (m.loan ? '-' + m.loan : '') + '/v' + m.value + (m.coasters !== undefined ? '/c' + m.coasters : '');
    console.log(d.id.padEnd(12), ('T' + d.tier), styleName.padEnd(9), r.status.padEnd(5), (r.reason || '').padEnd(9), '|', v.text, v.over ? '| x' + v.over.toFixed(2) + (v.points ? ' ' + (v.points > 0 ? '+' : '') + v.points : '') : '', '|', JSON.stringify(r.def).replace(/"/g, '').slice(0, 90), '|', Date.now() - t0, 'ms');
    console.log('   profit', r.profit, 'word', r.word.toFixed(2), 'errors', r.errors.length, r.errors.slice(0, 2).map((e) => e.message || e).join('; ').slice(0, 200), 'log', r.log.length, r.log.slice(0, 4).join('; ').slice(0, 200), '| rides/visit', (r.totals.rides / Math.max(1, r.totals.left)).toFixed(1),
      '| land $' + Math.round(r.park.spent.land / 100), 'earthworks $' + Math.round(r.park.spent.level / 100), '| why', JSON.stringify(r.totals.why).replace(/"/g, ''), 'turned', r.totals.turned, 'rides', r.totals.rides);
    console.log('   ', [0.05, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((f) => row(r.months[Math.min(n - 1, Math.round(f * (n - 1)))])).join('  '));
    console.log('    built', JSON.stringify(r.built).replace(/"/g, ''));
    if (opt.map) console.log(r.park.draw());
  }
}
