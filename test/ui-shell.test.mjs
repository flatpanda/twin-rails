// Shell contracts that can be checked without a browser: the release build
// (no example module, strict), a sim that runs without the example module,
// the tool-window links of boot against the sources, shortcut strings, and
// the interest figure the finance window shows.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadSim, ROOT, SRC } from './harness.mjs';

export default async function (G, t) {
  // ---- the release build leaves the dev example out and still has everything else
  const out = path.join(ROOT, '.tmp', 'test-ui-shell', 'release.html');
  const log = execFileSync(process.execPath, [path.join(ROOT, 'build.mjs'), '--release', '--quiet', '--out', out], { encoding: 'utf8' });
  t.ok(/build \(release\): \d+ js/.test(log), 'build.mjs --release reports a release build: ' + log.trim());
  const html = fs.readFileSync(out, 'utf8');
  const tags = [...html.matchAll(/<script data-src="([^"]+)">/g)].map((m) => m[1]);
  const srcJs = fs.readdirSync(SRC).filter((f) => f.endsWith('.js'));
  t.ok(tags.length > 40, 'the page inlines the source files');
  t.eq(tags.filter((f) => f.includes('97-example')).length, 0, 'no example module in the release build');
  t.eq(tags.filter((f) => f.includes('78-view3d')).length, 0, 'no 3D spike in the release build');
  t.deepEq(tags.slice().sort(), srcJs.filter((f) => !f.includes('97-example') && !f.includes('78-view3d')).sort(), 'every other source file is in');
  t.ok(html.includes("kind: 'release'"), 'the page knows it is a release build');
  t.ok(!/SYNTAX ERROR|CANNOT INLINE/.test(html), 'no file was replaced by an error stub');
  // PLAN 5.2: at most 3.2 MB, decimal (B's 2.24 MB is 2,244,763 bytes)
  const bytes = fs.statSync(out).size;
  t.ok(bytes <= 3200000, 'the release build is within the 3.2 MB budget: ' + bytes + ' bytes');
  // slimming drops whole-line comments but keeps every line, so error
  // lines still match the sources, and leaves template text alone
  const body = (f) => (html.match(new RegExp('<script data-src="' + f.replace(/\./g, '\\.') + '">\\n([\\s\\S]*?)\\n//# sourceURL')) || [])[1] || '';
  const bootSrc = fs.readFileSync(path.join(SRC, '99-boot.ui.js'), 'utf8');
  t.eq(body('99-boot.ui.js').split('\n').length, bootSrc.split('\n').length, 'a slimmed file keeps its line count');
  t.ok(!/^\s*\/\//m.test(body('99-boot.ui.js')), 'and has no whole-line comments left');
  // the load order rule: feature UI halves after the engine UI, boot last
  t.ok(tags.indexOf('86-syswin.ui.js') < tags.indexOf('23-economy.ui.js'), 'feature UI files load after the engine UI');
  t.eq(tags[tags.length - 1], '99-boot.ui.js', 'boot loads last');
  // a dev build still carries the example
  const dev = path.join(ROOT, '.tmp', 'test-ui-shell', 'dev.html');
  execFileSync(process.execPath, [path.join(ROOT, 'build.mjs'), '--quiet', '--out', dev], { encoding: 'utf8' });
  const devHtml = fs.readFileSync(dev, 'utf8');
  t.ok(devHtml.includes('data-src="97-example.js"') && devHtml.includes("kind: 'dev'"), 'a plain build is a dev build with the example');

  // ---- the sim does not need the example module
  const rel = loadSim({ quiet: true, filter: (f) => !f.includes('97-example') });
  t.eq(rel.errors.length, 0, 'the sim loads without the example module');
  const R = rel.G;
  t.ok(!R.example && typeof R.debug.example !== 'function', 'the example API is absent');
  R.newGame({ seed: 5, sandbox: true });
  R.sim.step(R.C.TICKS_PER_DAY * 32);
  t.eq(R.errors.count, 0, 'a month of a sandbox park runs without it: ' + R.errors.last);
  const text = R.save.serialize();
  t.ok(R.save.load(text).ok, 'and saves and loads');
  // a save made with the example module loads in a release sim (and the other way round)
  G.newGame({ seed: 5, sandbox: true });
  G.debug.example(true);
  G.example.spawnDots(5);
  G.sim.step(20);
  t.ok(R.save.load(G.save.serialize()).ok, 'a dev save loads in the release sim');
  R.sim.step(50);
  t.eq(R.errors.count, 0, 'and runs: ' + R.errors.last);
  t.ok(G.save.load(R.save.serialize()).ok, 'a release save loads in the dev sim');
  G.sim.step(50);
  t.eq(G.errors.count, 0, 'and runs: ' + G.errors.last);

  // ---- the tool rule: every link made in boot names a tool and a window that exist
  const ui = fs.readdirSync(SRC).filter((f) => f.endsWith('.ui.js'));
  const all = ui.map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');
  const boot = fs.readFileSync(path.join(SRC, '99-boot.ui.js'), 'utf8');
  const links = [...boot.matchAll(/T\.link\('([^']+)',\s*'([^']+)'\)/g)].map((m) => [m[1], m[2]]);
  // (tools that carry `window: '<id>'` themselves need no link)
  for (const m of all.matchAll(/id: '([\w.]+)', window: '([\w.]+)'/g)) links.push([m[1], m[2]]);
  t.ok(links.length >= 4, 'tools are tied to their windows: ' + links.map((l) => l.join('>')).join(' '));
  for (const [tool, win] of links) {
    const toolRe = new RegExp("id: '" + tool.replace(/\./g, '\\.') + (tool.endsWith('.') ? "(' \\+|[a-z])" : "'[,\\s]"));
    t.ok(toolRe.test(all), 'a tool "' + tool + '" exists for the link to "' + win + '"');
    t.ok(new RegExp("id: '" + win.replace(/\./g, '\\.') + "'[,\\s]").test(all), 'a window "' + win + '" exists for the tool "' + tool + '"');
  }

  // ---- the smoke and flow scripts run without the example module
  for (const f of ['smoke.mjs', 'flow.mjs', 'toolrule.mjs', 'touch.mjs', 'saves.mjs']) {
    const code = fs.readFileSync(path.join(ROOT, 'tools', f), 'utf8');
    const uses = code.split('\n').filter((l) => /G\.debug\.example\(|G\.example\.|win-example|data-tb="example"/.test(l));
    if (f === 'smoke.mjs') {
      t.ok(/const hasExample = /.test(code) && /if \(hasExample\) \{/.test(code), 'smoke checks the example only when the build has it');
      const guardStart = code.indexOf('if (hasExample) {'), guardEnd = code.indexOf('\n  }\n', guardStart);
      for (const l of uses) {
        const at = code.indexOf(l);
        t.ok(at > guardStart && at < guardEnd, 'smoke uses the example only inside its guard: ' + l.trim().slice(0, 60));
      }
    } else t.eq(uses.length, 0, f + ' does not use the example module');
  }

  // ---- weekly interest of a small loan is cents, not nothing (journey 9)
  G.newGame({ seed: 1, sandbox: true });
  G.economy.setTerms({ loan: 100000, rate: 5 });
  const week = G.economy.weeklyInterest();
  t.ok(week > 0 && week < 100, 'a week of a $1,000 loan at 5 % costs cents: ' + week);
  t.eq(G.fmt.money(week), '$0.97', 'shown to the cent');
  t.eq(G.fmt.money(week, { whole: true }), '$0', 'whole dollars would hide it (the window must not use them)');
  const econUi = fs.readFileSync(path.join(SRC, '23-economy.ui.js'), 'utf8');
  t.ok(/week: G\.fmt\.money\(E\.weeklyInterest\(\)\)/.test(econUi), 'the finance window formats the weekly interest with cents');

  // ---- strings: both languages have the shell's keys and no placeholder is lost
  for (const key of ['hud.paused', 'adv.cash', 'adv.broken.none', 'adv.lost', 'adv.litter', 'menu.size.big', 'key.group.tool', 'w.chart.empty', 'scn.ui.needs', 'news.tip.locate']) {
    // (UI strings are registered in *.ui.js files, which the sim does not load: read the sources)
    const n = (all.match(new RegExp("'" + key.replace(/\./g, '\\.') + "':", 'g')) || []).length;
    t.eq(n, 2, 'the string ' + key + ' is defined once per language');
  }
}
