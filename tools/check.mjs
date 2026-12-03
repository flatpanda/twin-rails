#!/usr/bin/env node
// Every browser check in one go, against a private build:
//   node tools/check.mjs [--key name] [--dev] [--only smoke,flow,...] [--skip-tests]
//                        [--browser chromium|firefox|webkit]
//                        [--skin classic|modern|mixed] [--lang en|zh]
// Builds .tmp/<key>/index.html (the release build unless --dev; key defaults
// to "check"), runs the headless sim tests and then each --pw script with
// --strict: smoke (1400x900 and 1280x720), flow (English 1400x900 and
// Chinese 1280x720), toolrule, touch, saves, monkey, and the regressions the feature
// modules keep in tools/ (ui: every ui-*.mjs, or one by its name; audio: audio-check.mjs),
// the window matrix (ui-matrix.mjs: every window in en and zh at three sizes and the four
// art x shell skin pairs; --only matrix), and the skin coverage (skin-coverage.mjs: every id
// of every art skin drawn, every icon in both sets; --only skins).
// --skin runs every --pw script in that look preset (shot.mjs --skin); --lang boots
// the scripts that have no language of their own (smoke, toolrule, touch, saves,
// monkey) in that language. Scripts with a language (flow, ui-*) boot in it.
// Screenshots go to .tmp/<key>/shots. Exit code 1 when anything failed.
// The shared index.html is never built or touched.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && i + 1 < args.length ? args[i + 1] : dflt; };
const engine = opt('--browser', 'chromium');
const skin = opt('--skin', ''), lang = opt('--lang', '');
const key = opt('--key', [engine === 'chromium' ? 'check' : 'check-' + engine].concat(skin ? [skin] : [], lang ? [lang] : []).join('-')).replace(/[^\w.-]/g, '_');
// shot.mjs reads these from the environment of every run below
if (skin) process.env.SHOT_SKIN = skin;
if (lang) process.env.SHOT_LANG = lang;
const dev = args.includes('--dev');
const only = (opt('--only', '') || '').split(',').filter(Boolean);
const dir = path.join('.tmp', key);
const page = path.join(dir, 'index.html');
const url = pathToFileURL(path.join(ROOT, page)).href;

function run(label, argv, env) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, argv, { cwd: ROOT, env: Object.assign({}, process.env, env || {}), encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  const ok = r.status === 0;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  if (!ok) {
    // the lines that say what went wrong
    const lines = out.split('\n').filter((l) => /failed|FAIL|error|Error/.test(l) && !/no console errors/.test(l));
    console.log((lines.length ? lines : out.split('\n').slice(-12)).map((l) => '      ' + l).join('\n'));
  }
  return ok;
}

let failed = 0;
const step = (label, argv, env) => { if (!run(label, argv, env)) failed++; };
const want = (name) => !only.length || only.includes(name);

step(`build ${dev ? 'dev' : 'release'} -> ${page}`, ['build.mjs', '--quiet', '--strict', '--out', page].concat(dev ? [] : ['--release']));
if (failed) process.exit(1);
if (!args.includes('--skip-tests') && want('tests')) step('headless tests', ['test/run.mjs']);

const shots = path.join(dir, 'shots');
const pw = (script, extra) => ['tools/shot.mjs', '--quiet', '--strict', '--browser', engine, '--url', url].concat(extra || [], ['--pw', 'tools/' + script]);
if (want('smoke')) {
  step('smoke 1400x900', pw('smoke.mjs'), { SMOKE_OUT: shots });
  step('smoke 1280x720', pw('smoke.mjs', ['--size', '1280x720']), { SMOKE_OUT: shots });
}
if (want('flow')) {
  step('flow en 1400x900', pw('flow.mjs'), { FLOW_OUT: shots, FLOW_LANG: 'en', SHOT_LANG: 'en' });
  step('flow zh 1280x720', pw('flow.mjs', ['--size', '1280x720']), { FLOW_OUT: shots, FLOW_LANG: 'zh', SHOT_LANG: 'zh' });
}
if (want('toolrule')) step('toolrule', pw('toolrule.mjs'));
if (want('touch')) step('touch', pw('touch.mjs', ['--touch']), { SMOKE_OUT: shots });
if (want('saves')) step('saves', pw('saves.mjs'));
if (want('monkey')) step('monkey 600 actions 1280x720', pw('monkey.mjs', ['--size', '1280x720']), { SMOKE_OUT: shots, MONKEY_N: '600', MONKEY_SEED: '1' });
// regressions kept by the feature modules: every tools/ui-*.mjs, in both
// languages and sizes (their headers name the env variables, e.g. UIW_LANG, UIW_OUT)
const has = (f) => fs.existsSync(path.join(ROOT, 'tools', f));
for (const f of fs.readdirSync(path.join(ROOT, 'tools')).filter((n) => /^ui-[\w-]+\.mjs$/.test(n) && n !== 'ui-matrix.mjs').sort()) {
  const name = f.replace(/\.mjs$/, '');
  if (!(want('ui') || want(name) || (name === 'ui-world' && want('world')))) continue;
  const head = fs.readFileSync(path.join(ROOT, 'tools', f), 'utf8').slice(0, 4000);
  const langVar = (head.match(/\b([A-Z][A-Z0-9]*_LANG)\b/) || [])[1], outVar = (head.match(/\b([A-Z][A-Z0-9]*_OUT)\b/) || [])[1];
  const env = (lang) => Object.assign({ SHOT_LANG: lang }, langVar ? { [langVar]: lang } : {}, outVar ? { [outVar]: shots } : {});
  step(name + ' en 1400x900', pw(f), env('en'));
  step(name + ' zh 1280x720', pw(f, ['--size', '1280x720']), env('zh'));
}
// the window matrix runs its own languages and sizes (en and zh, three widths) in one go
if ((want('ui') || want('matrix') || want('ui-matrix')) && has('ui-matrix.mjs')) step('ui-matrix en/zh x 3 sizes', pw('ui-matrix.mjs'), { UIM_OUT: shots });
if (want('audio') && has('audio-check.mjs')) step('audio-check', pw('audio-check.mjs'));
// art and icon coverage of every skin: the node-side resolution check, then the contact sheets in this engine
if ((want('skins') || want('skin-coverage')) && has('skin-coverage.mjs')) {
  step('skin-coverage', ['tools/skin-coverage.mjs', '--quiet', '--browser', engine, '--url', url], { SKC_OUT: path.join(shots, 'skc') });
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
