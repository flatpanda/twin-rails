// Originality guard. Retargeted from Lift Hill Tycoon's
// tests/originality_scan.mjs (MIT) at this repository.
//
// Two kinds of check:
//   1. Text of the sources, tests, tools and docs, line by line: no code
//      identifiers of another park game's code base (the seed list of the
//      original scan), no commercial park-game names (rides, scenarios,
//      awards, the commercial title).
//   2. Every G.i18n string, sim and UI tables, both languages: the same
//      phrase list, plus a list of names that may not be the WHOLE display
//      name of a ride, shop, scenery item, costume, design, award or
//      scenario (short or common words that are fine inside a sentence).
//
// Matching is case-insensitive on whole phrases: "Top Spin" matches
// "top-spin" and "TOP SPIN", not "topSpin" (an internal id may keep A's id).
// Chinese phrases match as substrings.
//
// Not scanned: docs/fusion/ (the fusion plan and its survey reports name the
// forbidden names on purpose, to forbid them), this file, build output.
//
// What is NOT on the list, on purpose: generic real-world ride categories
// that every park and every manufacturer uses (carousel, ferris wheel, log
// flume, monorail, miniature railway, go-karts, bumper cars, mine train,
// hedge maze, ghost train, haunted house, chairlift, observation tower,
// wooden coaster) and plain shop words (burger bar, ice cream stall). The
// list holds coined names and titles. A new port's display names must pass
// it (docs/fusion/PLAN.md section 2.4, "Naming at port time").
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { ROOT, SRC } from './harness.mjs';
import { i18nAddArgs } from './i18n.test.mjs';

const SELF = path.relative(ROOT, fileURLToPath(import.meta.url));
const ROOTS = ['src', 'test', 'tools', 'docs', 'README.md', 'ARCHITECTURE.md', 'PROGRESS.md', 'A-REF.md'];
const SKIP_DIRS = ['docs/fusion'];
const EXT = /\.(js|mjs|md|html|css|json|txt)$/i;

// ---- 1. code identifiers (seed: Lift Hill Tycoon tests/originality_scan.mjs:36-58)
// Adapted from Lift Hill Tycoon (MIT), tests/originality_scan.mjs:35-52
const FUNCS = [
  'RideRatingsCalculateValue', 'CalculateSuggestedMaxGuests', 'CalculateGuestGeneration', 'GenerateGuests',
  'AwardUpdateAll', 'CalculateTotalRideValueForMoney', 'ShouldGoOnRide', 'CheckGuestsAndRating',
  'Tick128UpdateGuest', 'PeepHeadForNearestRideWithFlags', 'LitterCount', 'DisgustingCount',
  'kAgeTable', 'age_table_new', 'ORIGINAL_RATINGS',
];
export const CODE_RULES = [
  { id: 'project-name', re: /OpenRCT2/i },
  { id: 'cpp-scope', re: /\b[A-Z][a-z]+::[A-Z]\w+/ },
  { id: 'peep-const', re: /\bPEEP_[A-Z0-9_]+/ },
  { id: 'park-flags', re: /\bPARK_FLAGS_[A-Z0-9_]+/ },
  { id: 'ride-lifecycle', re: /\bRIDE_LIFECYCLE_[A-Z0-9_]+/ },
  { id: 'ride-type-flag', re: /\bRIDE_TYPE_FLAG_[A-Z0-9_]+/ },
  { id: 'function-name', re: new RegExp('\\b(' + FUNCS.join('|') + ')\\b') },
  { id: 'palette-name', re: /\b(saturated_(green|brown|red)|bordeaux_red|icy_blue|moss_green|salmon_pink|dark_olive)\b/ },
];

// ---- 2. commercial names, denied as a phrase anywhere ---------------------
export const PHRASES = {
  title: [
    'RollerCoaster Tycoon', 'Roller Coaster Tycoon', 'Coaster Tycoon', '过山车大亨', '過山車大亨',
  ],
  // RCT1 / RCT2 coined ride names (flat, gentle, water, tracked types)
  rides: [
    'Swinging Inverter Ship', 'Inverter Ship', 'Top Spin', 'Space Rings', 'Crooked House',
    'Launched Freefall', 'Launched Free Fall', 'Roto-Drop', '3D Cinema', '3D Film', 'Motion Simulator',
    'Circus Show', 'Scrambled Eggs', 'Flying Saucers', 'Mini Helicopters', 'Magic Carpet',
    'Monorail Cycles', 'Cycle Monorail', 'Cycle Railway', 'Suspended Monorail', 'Dinghy Slide',
    'Boat Hire', 'Water Tricycles', 'Splash Boats', 'Enterprise Wheel',
    'Looping Roller Coaster', 'Corkscrew Roller Coaster', 'Stand-up Roller Coaster',
    'Stand-up Steel Roller Coaster', 'Suspended Swinging Coaster', 'Suspended Steel Roller Coaster',
    'Inverted Roller Coaster', 'Steel Mini Roller Coaster', 'Junior Roller Coaster',
    'Mine Train Roller Coaster', 'Mine Train Coaster', 'Bobsleigh Roller Coaster', 'Bobsled Roller Coaster',
    'Wooden Wild Mouse', 'Steel Wild Mouse', 'Spinning Wild Mouse', 'Single Rail Roller Coaster',
    'Twister Roller Coaster', 'Reverse Freefall Coaster', 'Vertical Drop Roller Coaster',
    'Lay-down Roller Coaster', 'Flying Roller Coaster', 'Heartline Twister', 'Reverser Roller Coaster',
    'Mini Suspended Coaster', 'Inverted Hairpin Coaster', 'Inverted Impulse Coaster',
    'Multi-Dimension Roller Coaster', 'Giga Coaster', 'Hyper-Twister', 'Hypercoaster', 'Virginia Reel',
    'Side-Friction Roller Coaster', 'Air Powered Vertical Coaster', 'Compact Inverted Coaster',
    'Wooden Side-Friction', 'Classic Mini Roller Coaster', 'Steel Twister Roller Coaster',
    '翻转海盗船', '太空环', '歪歪屋', '弹射跳楼机', '疯狂炒蛋', '马戏表演',
    // the Chinese names Lift Hill Tycoon gave the plan 2.4 rides and its other
    // coined flat rides (A:src/02b_strings.js): ports must not bring them back
    '翻江倒海', '3D影院', '动感模拟器', '飞天转轮', '扭扭转盘',
  ],
  // RCT award titles
  awards: [
    'Most untidy park', 'Untidiest park', 'Tidiest park', 'Best roller coasters', 'Best value park',
    'Most beautiful park', 'Worst value park', 'Safest park', 'Best staff', 'Best park food',
    'Worst park food', 'Best toilet facilities', 'Best restroom facilities', 'Most disappointing park',
    'Best water rides', 'Best custom-designed rides', 'Best custom designed rides', 'Most dazzling',
    'Most confusing park layout', 'Best gentle rides',
    '最佳自定义设计游乐设施', '最佳自建游乐设施', '最炫目的游乐设施配色', '最佳厕所设施', '最佳洗手间设施',
    '最整洁乐园', '最脏乱乐园', '最不整洁乐园', '最超值乐园', '最不值乐园', '最美乐园', '最安全乐园',
    '最佳乐园美食', '最差乐园餐饮', '最令人失望乐园', '最容易迷路乐园', '最佳过山车', '最佳员工',
    '最佳水上游乐设施', '最佳温和游乐设施',
  ],
  // RCT1 (with Added Attractions, Loopy Landscapes), RCT2 (with Wacky
  // Worlds, Time Twister) and RCT3 scenario names, from Lift Hill Tycoon's
  // list; the everyday phrases among them are in EXACT_NAMES instead.
  // Adapted from Lift Hill Tycoon (MIT), tests/originality_scan.mjs:247-277
  scenarios: [
    'Forest Frontiers', 'Dynamite Dunes', 'Leafy Lake', 'Diamond Heights', 'Evergreen Gardens', 'Bumbly Beach',
    'Trinity Islands', "Katie's Dreamland", 'Pokey Park', 'White Water Park', 'Millennium Mines', 'Karts & Coasters',
    "Mel's World", 'Mystic Mountain', 'Pacific Pyramids', 'Crumbly Woods', 'Paradise Pier', 'Lightning Peaks',
    'Ivory Towers', 'Rainbow Valley', 'Thunder Rock', 'Mega Park',
    'Whispering Cliffs', 'Three Monkeys Park', 'Canary Mines', 'Barony Bridge', 'Funtopia', 'Haunted Harbour',
    'Fun Fortress', 'Gentle Glen', 'Jolly Jungle', 'Hydro Hills', 'Sprightly Park', 'Magic Quarters',
    'Butterfly Dam', 'Coaster Canyon', 'Thunderstorm Park', 'Harmonic Hills',
    'Swamp Cove', 'Adrenaline Heights', 'Utopia Park', 'Rotting Heights', 'Fiasco Forest', 'Pickle Park',
    'Giggle Downs', 'Mineral Park', 'Coaster Crazy', 'Geoffrey Gardens',
    'Iceberg Islands', 'Volcania', 'Arid Heights', 'Razor Rocks', 'Vertigo Views', "Dragon's Cove",
    'Good Knight Park', 'Wacky Warren', 'Grand Glacier', 'Crazy Craters', 'Dusty Desert', 'Woodworm Park',
    'Icarus Park', 'Sunny Swamps', 'Frightmare Hills', 'Thunder Rocks', 'Octagon Park',
    'Icicle Worlds', 'Southern Sands', 'Tiny Towers', 'Nevermore Park', 'Pacifica', 'Terror Town',
    'Megaworld Park', 'Venus Ponds', 'Micro Park',
    'Crazy Castle', 'Electric Fields', 'Factory Capers', 'Amity Airfield', 'Botany Breakers', 'Bumbly Bazaar',
    'Dusty Greens', 'Fungus Woods', 'Gravity Gardens', 'Infernal Views', 'Alpine Adventures', 'Extreme Heights',
    'Lucky Lake', 'Rainbow Summit', 'African Diamond Mine', 'Ecological Salvage',
    'Japanese Coastal Reclaim', 'Maharaja Palace', 'European Cultural Festival',
    'Extreme Hawaiian Island', 'Rollercoaster Heaven', 'Inca Lost City', 'Rain Forest Plateau', 'Rio Carnival',
    'First Encounters', 'Animatronic Film Set', 'Cradle of Civilisation', 'After the Asteroid', 'Jurassic Safari',
    'Schneider Cup', 'Vanilla Hills', 'Go With the Flow', 'Broom Hilda',
    '森林边境', '森林前线', '炸药沙丘', '绿叶湖', '钻石高地', '常青花园', '天堂码头', '闪电峰', '象牙塔', '雷霆岩',
    '超级公园', '神秘山', '太平洋金字塔', '千禧矿场', '白水公园',
  ],
};

// ---- 3. names denied only as a whole display name ------------------------
// Common words or plain phrases (fine in a sentence, not as our name).
export const EXACT_NAMES = [
  // RCT ride names that are single common words or plain phrases
  'Twist', 'Enterprise', 'Dodgems', 'Swinging Ship', 'Spiral Slide', 'Vintage Cars', 'Car Ride', 'Circus',
  'Roto Drop', 'Merry-Go-Round', 'Maze', 'Elevator', 'Lift', 'Mini Golf', 'River Rapids', 'Steeplechase',
  'Steel Twister',
  // RCT scenario names that are everyday phrases or real places
  'Gold Rush', 'Ghost Town', 'Future World', 'Flower Power', 'Box Office', 'Fright Night', 'Crater Lake',
  'Victoria Falls', 'Fun at the Beach', 'Island Hopping', 'Checkered Flag', 'Mountain Madness',
  'Valley of the Kings', 'Urban Park', 'Urban Jungle', 'Pleasure Island', 'Roman Village', 'Fruit Farm',
  'Prison Island', 'Oasis', 'Renovation', 'Skyscrapers', 'Goldrush', 'Gunslinger',
  // Chinese renderings of the plain RCT ride names above
  '螺旋滑梯', '摇摆船', '老爷车',
];
// Keys whose value is the display name of a thing.
const NAME_KEY = /^(ride\.type|shop\.type|scenery\.item|staff\.costume|track\.design)\.|^(award|scn)\.[^.]+\.name$/;

const norm = (s) => String(s).toLowerCase().replace(/[’‘`]/g, "'").replace(/[\s_\-–—]+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CJK = /[㐀-鿿]/;

function compile(list) {
  return list.map((p) => {
    if (CJK.test(p)) return { p, test: (raw) => raw.includes(p) };
    const re = new RegExp('(?<![a-z0-9])' + esc(norm(p)) + '(?![a-z0-9])');
    return { p, test: (raw, n) => re.test(n) };
  });
}
export const ALL_PHRASES = compile([].concat(PHRASES.title, PHRASES.rides, PHRASES.awards, PHRASES.scenarios));
const EXACT = new Set(EXACT_NAMES.map(norm));

/** The first denied phrase in a text, or null. */
export function phraseHit(raw) {
  const n = norm(raw);
  for (const c of ALL_PHRASES) if (c.test(raw, n)) return c.p;
  return null;
}
/** A denied whole name, or null. */
export function exactHit(raw) {
  return EXACT.has(norm(raw)) ? raw : null;
}

function walk(rel, out) {
  const abs = path.join(ROOT, rel);
  let st;
  try { st = fs.statSync(abs); } catch (e) { return out; }
  if (st.isDirectory()) {
    if (SKIP_DIRS.includes(rel)) return out;
    for (const f of fs.readdirSync(abs).sort()) walk(path.join(rel, f), out);
  } else if (EXT.test(rel) && rel !== SELF) out.push(rel);
  return out;
}

/** Every i18n table: the sim's, plus each G.i18n.add block of the UI files. */
export function allStrings(G) {
  const tables = { en: { ...G.i18n.tables.en }, zh: { ...G.i18n.tables.zh } };
  for (const f of fs.readdirSync(SRC).filter((n) => n.endsWith('.ui.js')).sort()) {
    for (const arg of i18nAddArgs(fs.readFileSync(path.join(SRC, f), 'utf8'))) {
      const v = vm.runInNewContext('(' + arg + ')', {});
      for (const lang of Object.keys(v)) Object.assign(tables[lang] = tables[lang] || {}, v[lang]);
    }
  }
  return tables;
}

export default async function (G, t) {
  // The lists carry what the plan names (PLAN.md 2.4 and 2.5 item 3).
  for (const p of ['Swinging Inverter Ship', 'Top Spin', 'Space Rings', 'Crooked House', 'Launched Freefall',
    '3D Cinema', 'Best custom-designed rides', 'Most dazzling ride colours', 'Best toilet facilities']) {
    t.ok(phraseHit(p), 'denied: ' + p);
  }
  // Whole phrases, any case or spacing; ids and longer words do not match.
  t.eq(phraseHit('Ride the TOP-SPIN now'), 'Top Spin');
  t.eq(phraseHit('topSpin'), null, 'an id is not a phrase');
  t.eq(phraseHit('a laptop spinner'), null, 'not inside other words');
  t.eq(phraseHit('游客在歪歪屋里'), '歪歪屋');
  // the Chinese side cannot shrink silently: this game's own former award and
  // ride names (renamed in f41476e) and Lift Hill Tycoon's zh names stay denied
  for (const p of ['全国最整洁乐园', '全国最脏乱乐园', '全国最安全乐园', '最超值乐园', '最不值乐园', '最美乐园',
    '最佳乐园美食', '最差乐园餐饮', '最令人失望乐园', '最容易迷路乐园', '翻江倒海', '3D影院']) {
    t.ok(phraseHit(p), 'denied: ' + p);
  }
  for (const p of ['螺旋滑梯', '摇摆船', '老爷车']) t.ok(exactHit(p), 'denied as a whole name: ' + p);
  t.eq(exactHit('swinging ship'), 'swinging ship');
  t.eq(exactHit('A twist in the track'), null, 'exact names only as the whole name');

  // 1 + 2a: files, line by line.
  const files = [];
  for (const r of ROOTS) walk(r, files);
  t.ok(files.length > 150, 'scanned files: ' + files.length);
  const hits = [];
  for (const rel of files) {
    const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const r of CODE_RULES) {
        const m = line.match(r.re);
        if (m) { hits.push(rel + ':' + (i + 1) + ' [' + r.id + '] ' + m[0]); return; }
      }
      const p = phraseHit(line);
      if (p) hits.push(rel + ':' + (i + 1) + ' [commercial-name] ' + p);
    });
  }
  t.eq(hits.length, 0, 'file hits:\n  ' + hits.slice(0, 30).join('\n  '));

  // 2b: every string in both languages.
  const tables = allStrings(G);
  let n = 0;
  const strHits = [];
  for (const lang of ['en', 'zh']) {
    for (const [key, v] of Object.entries(tables[lang])) {
      n++;
      const p = phraseHit(v);
      if (p) strHits.push(lang + ':' + key + ' [commercial-name] ' + p + ' | ' + v);
      if (NAME_KEY.test(key) && exactHit(v)) strHits.push(lang + ':' + key + ' [commercial-name, whole] ' + v);
    }
  }
  t.ok(n > 3000, 'strings checked: ' + n);
  t.eq(strHits.length, 0, 'string hits:\n  ' + strHits.slice(0, 30).join('\n  '));

  // The title is our own, the same on the page and in both tables.
  const shell = fs.readFileSync(path.join(SRC, 'shell.html'), 'utf8');
  t.eq((shell.match(/<title>([^<]*)<\/title>/) || [])[1], 'Twin Rails Park Tycoon', 'page title');
  t.eq(tables.en['app.title'], 'Twin Rails Park Tycoon');
  t.eq(tables.zh['app.title'], '双轨乐园大亨');
}
