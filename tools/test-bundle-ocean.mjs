// The ocean's scripts as published (tools/bundle-ocean.mjs), on a page of a dozen small ones: they still run once each and
// in the page's order, a script that throws still ends alone, and a build that would publish something else stops.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {bundleOcean, isolated, HASHED_SCRIPT} from './bundle-ocean.mjs';

const ran = name => `globalThis.ran.push(${JSON.stringify(name)});`;
const FILES = {
  'index.html': `<!doctype html>
<head>
  <link rel="stylesheet" href="./styles.css">
  <!-- Kept by hand in the source. -->
  <link rel="modulepreload" href="./world.js">
</head>
<body>
  <script type="module" src="./analytics.js"></script>
  <script type="module" src="./health-report.js"></script>
  <script type="module" src="./world.js"></script>
  <script type="module" src="./archive.js"></script>
  <script type="module" src="./broken.js"></script>
  <script type="module" src="./hud.js"></script>
</body>
`,
  'services-config.js': `export const services = {name: 'settings'};`,
  'submissions.js': `${ran('submissions')}\nexport function sendFeedback() { return 'sent'; }\n`,
  'ui-ticker.js': `${ran('ui-ticker')}\nexport const onTick = () => 'ticking';\n`,
  'analytics.js': `import {services} from './services-config.js';\n${ran('analytics')}\nconst events = [];\nexport function track(event) { events.push(event); return events.length; }\nexport const settings = services;\nglobalThis.later = async () => { const {sendFeedback} = await import('./submissions.js'); return sendFeedback(); };\n`,
  'health-report.js': `import {track} from './analytics.js';\n${ran('health-report')}\ntrack('up');\n`,
  'shared.js': `${ran('shared')}\nexport const depth = 40;\n`,
  'vendor/three.module.min.js': `${ran('three')}\nexport class Vector3 {}\nexport const unused = 1;\n`,
  'tropical-shore.js': `import {Vector3} from './vendor/three.module.min.js';\n${ran('tropical-shore')}\nexport const shore = new Vector3();\n`,
  'reef.js': `import {depth} from './shared.js';\nexport const reef = 'reef at ' + depth;\n`,
  'world.js': `import {shore} from './tropical-shore.js';\nimport {depth} from './shared.js';\n${ran('world')}\nconst BASE = './sets/';\nglobalThis.world = {shore, depth, base: BASE, reef: () => import('./reef.js'), tick: () => import('./ui-ticker.js')};\n`,
  'archive.js': `import {depth} from './shared.js';\n${ran('archive')}\nconst secret = 'archive';\nglobalThis.archive = () => secret + depth;\n`,
  'broken.js': `import {depth} from './shared.js';\n${ran('broken')}\nglobalThis.brokenBefore = depth;\nthrow new TypeError('broken on purpose');\n`,
  'hud.js': `import {\n  depth,\n} from './shared.js';\nimport {track} from './analytics.js';\n${ran('hud')}\nconst secret = 'hud';\nglobalThis.hud = () => secret + depth + track('hud');\n`,
};
async function fixture(changes = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocean-bundle-')), source = path.join(root, 'source'), out = path.join(root, 'out');
  for (const [name, text] of Object.entries({...FILES, ...changes})) { await fs.mkdir(path.dirname(path.join(source, name)), {recursive: true}); await fs.writeFile(path.join(source, name), text); }
  await fs.mkdir(out); await fs.writeFile(path.join(out, 'services-config.js'), FILES['services-config.js']); await fs.writeFile(path.join(out, 'package.json'), '{"type":"module"}');
  return {source, out, html: await fs.readFile(path.join(source, 'index.html'), 'utf8'), clean: () => fs.rm(root, {recursive: true, force: true})};
}
const tags = html => [...html.matchAll(/<script type="module" src="\.\/([^"]+)"/g)].map(match => match[1]);

test('three scripts replace the page\'s own, and every module runs once, in the page\'s order', async t => {
  const {source, out, html, clean} = await fixture(); t.after(clean);
  const built = await bundleOcean({source, out, html, edits: {'world.js': [[`'./sets/'`, `'./sets/v-1/'`]]}});
  const names = tags(built.html);
  assert.deepEqual(names.map(name => name.replace(/-[A-Z2-7]{8}\.js$/, '')), ['first', 'world', 'panels']);
  for (const name of names) assert.match(name, HASHED_SCRIPT);
  const reported = [];
  globalThis.ran = []; globalThis.reportError = error => reported.push(error);
  t.after(() => { for (const name of ['ran', 'reportError', 'later', 'world', 'archive', 'brokenBefore', 'hud']) delete globalThis[name]; });
  for (const name of names) await import(pathToFileURL(path.join(out, name)));
  assert.deepEqual(globalThis.ran.filter(name => !['submissions', 'ui-ticker'].includes(name)),
    ['analytics', 'health-report', 'three', 'tropical-shore', 'shared', 'world', 'archive', 'broken', 'hud']);
  // The script that threw is reported like an uncaught error; the ones after it ran, and names two of them use stay apart.
  assert.deepEqual(reported.map(error => [error.name, error.message]), [['TypeError', 'broken on purpose']]);
  assert.equal(globalThis.brokenBefore, 40);
  assert.equal(globalThis.archive(), 'archive40');
  assert.equal(globalThis.world.base, './sets/v-1/');
  // A page elsewhere that loads /analytics.js gets the module the ocean runs: its events follow the ones already there.
  const {track, settings} = await import(pathToFileURL(path.join(out, 'analytics.js')));
  assert.equal(track('elsewhere'), 2); assert.equal(globalThis.hud(), 'hud403'); assert.equal(settings.name, 'settings');
  assert.equal(await globalThis.later(), 'sent');
  assert.equal((await globalThis.world.tick()).onTick(), 'ticking');
  assert.equal((await globalThis.world.reef()).reef, 'reef at 40');
  assert.equal(new Set(globalThis.ran).size, globalThis.ran.length, 'a module ran twice');
});
test('the page asks at once for every file its scripts import, and nothing else by an unhashed name', async t => {
  const {source, out, html, clean} = await fixture(); t.after(clean);
  const built = await bundleOcean({source, out, html}), files = await fs.readdir(out);
  const preloaded = [...built.html.matchAll(/<link rel="modulepreload"[^>]* href="\.\/([^"]+)"/g)].map(match => match[1]);
  const wanted = new Set(), follow = async name => { if (wanted.has(name)) return; wanted.add(name);
    for (const [, next] of (await fs.readFile(path.join(out, name), 'utf8')).matchAll(/(?:from|import)\s*\(?"\.\/([^"]+)"/g)) if (next !== 'services-config.js') await follow(next); };
  for (const name of tags(built.html)) await follow(name);
  assert.deepEqual([...preloaded, ...tags(built.html)].sort(), [...wanted].sort());
  assert.deepEqual(files.filter(name => name.endsWith('.js') && !HASHED_SCRIPT.test(name)).sort(), ['analytics.js', 'services-config.js']);
  assert.ok(!built.html.includes('Kept by hand'), 'the source page\'s note about its own list stays in the source');
  // The shore worker starts from the head, before the stylesheet a later script would wait for.
  const starter = built.html.indexOf(`new Worker('./${built.worker}'`);
  assert.ok(starter > 0 && starter < built.html.indexOf('<link rel="stylesheet"')); assert.ok(files.includes(built.worker));
});
test('a changed source changes the name of the file that holds it, and only a changed one does', async t => {
  const before = await fixture(), after = await fixture({'hud.js': FILES['hud.js'].replace(`'hud'`, `'other'`)}); t.after(before.clean); t.after(after.clean);
  const [a, b] = [(await bundleOcean(before)).scripts, (await bundleOcean(after)).scripts];
  assert.deepEqual(b.filter(name => !a.includes(name)).map(name => name.split('-')[0]), ['panels']);
});
test('a build that would publish something else stops', async t => {
  const stops = async (changes, edits, message) => { const it = await fixture(changes); t.after(it.clean); await assert.rejects(bundleOcean({...it, edits}), message); };
  await stops({}, {'world.js': [['not in there', 'x']]}, /world\.js: "not in there" not found/);
  await stops({}, {'unused.js': [['a', 'b']]}, /unused\.js has edits and is not part of the page/);
  await stops({'hud.js': `import {gone} from './shared.js';\ngone();\n`}, {}, /No matching export/);
  await stops({'archive.js': `import {track} from './analytics.js';\nconst track = 1;\n`}, {}, /already been declared/);
  await stops({'index.html': FILES['index.html'].replace(/.*world\.js"><\/script>\n/, '')}, {}, /no longer loads world\.js/);
});
test('only a script nothing imports is run apart', () => {
  assert.equal(isolated(`export const a = 1;\n`), `export const a = 1;\n`);
  const apart = isolated(`import './a.js';\nimport * as B from "./b.js";\nimport {\n  c,\n  d as e\n} from './c.js';\nconst text = 'import nothing';\n`);
  assert.match(apart, /^import '\.\/a\.js';\nimport \* as B from "\.\/b\.js";\nimport \{\n {2}c,\n {2}d as e\n\} from '\.\/c\.js';\ntry\{/);
  assert.match(apart, /const text = 'import nothing';/);
});
