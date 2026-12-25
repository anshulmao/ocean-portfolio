// The island's promise: only the visitor's own keys, stick or gamepad ever move them.
//   node tools/test-island.mjs [url]
// Run `npm run build` first when no url is given: it serves dist/ itself, like tools/smoke.mjs.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser.mjs';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2'};
let server = null, target = process.argv[2];
if (!target) {
  server = http.createServer(async (request, response) => {
    let file = path.join(dist, decodeURIComponent(new URL(request.url, 'http://local').pathname));
    if (!file.startsWith(dist)) { response.writeHead(403).end(); return; }
    try { if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html'); response.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream'}); response.end(await fs.readFile(file)); }
    catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  target = `http://127.0.0.1:${server.address().port}/ocean.html`;
}
const browser = await launchBrowser({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});

// A page on the beach of one island, driven by hand: the clock moves only when step() is called.
async function ashore({touch, island = 0}) {
  const page = await browser.newPage({viewport: touch ? {width: 390, height: 844} : {width: 1000, height: 640}, hasTouch: touch, isMobile: touch}), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(document, 'hidden', {get: () => true, configurable: true}));
  await page.goto(target, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.oceanDiagnostics?.ready, null, {timeout: 120000});
  const step = seconds => page.evaluate(t => window.oceanControls.step(t, 1 / 12), seconds);
  const state = () => page.evaluate(() => window.oceanShore.state);
  const hold = async (key, seconds) => { await page.keyboard.down(key); await step(seconds); await page.keyboard.up(key); };
  await step(.5);
  // The picker is the way ashore that does not depend on where the camera looks.
  await page.evaluate(() => document.querySelector('#visit-shore').click());
  await page.click(`[data-visit="${island}"]`);
  await step(.6);
  assert.ok((await state()).active, 'the picker sets the visitor down on the island');
  return {page, errors, step, state, hold, touch};
}

// Everything on a keyboard except the keys that move or turn (WASD, arrows) and Escape, which backs out.
const KEYS = [...'BCEFGHIJKLMNOPQRTUVXYZ0123456789'.split('').map(c => /\d/.test(c) ? `Digit${c}` : `Key${c}`),
  'Space', 'Enter', 'Tab', 'ShiftLeft', 'ShiftRight', 'Slash', 'Comma', 'Period', 'Semicolon', 'Quote', 'BracketLeft', 'BracketRight', 'Backslash', 'Minus', 'Equal', 'Backquote', 'Home', 'End', 'PageUp', 'PageDown'];
// Press one thing, give it time to act, and see that the visitor stands where they stood. Then put away whatever opened.
async function still({page, step, state}, where, what, act, captured = false) {
  const before = await state();
  await act();
  await step(1.5);
  const after = await state(), moved = Math.hypot(after.x - before.x, after.z - before.z);
  assert.ok(after.active, `${where}: ${what} leaves the visitor on the island`);
  // Swell never carries anyone along the shore, so a hand's width is already too much.
  assert.ok(moved < .1, `${where}: ${what} moved the visitor ${moved.toFixed(1)} m`);
  if (captured) return;                                                  // the next press comes with the mouse still captured
  await page.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    if (document.pointerLockElement) document.exitPointerLock();
  });
  for (let i = 0; i < 3; i++) {
    const open = await page.evaluate(() => {
      const shown = id => { const e = document.getElementById(id); return Boolean(e && !e.hidden); };
      return window.oceanShore.state.placing || shown('island-list') || shown('shore-menu') || shown('shore-journal') || shown('settings-menu');
    });
    if (!open) break;
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => document.querySelector('#island-walk').focus({preventScroll: true}));
}
async function nothingMoves(visit, where, skip = []) {
  const {page, touch} = visit, size = page.viewportSize();
  if (!touch) for (const key of KEYS) if (!skip.includes(key)) await still(visit, where, `the ${key} key`, () => page.keyboard.press(key));
  // Ten presses across the middle of the view, where the scene is and the controls are not. The first captures the mouse.
  for (let i = 0; i < 10; i++) {
    const x = size.width * (.3 + .4 * (i % 5) / 4), y = size.height * (i < 5 ? .38 : .56);
    await still(visit, where, `press ${i + 1} on the scene`, () => touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y), !touch && i < 9);
    if (!touch && i === 4) assert.ok(await page.evaluate(() => document.pointerLockElement?.id === 'island-walk'), `${where}: a press captures the mouse`);
  }
}

const report = [];
try {
  for (const touch of [false, true]) {
    const visit = await ashore({touch}), {state, hold, page} = visit, kind = touch ? 'touch' : 'mouse and keys';
    assert.ok((await state()).land, 'the visitor lands on sand');
    await nothingMoves(visit, `${kind}, on the sand`);
    // Leave the gear behind, so that in deep water there is nothing to do either: with it on, the one thing to do is dive.
    if ((await state()).wearing) await page.keyboard.press('g');
    assert.equal((await state()).wearing, false, 'the gear stays on the beach');
    // Face along the beach as on arrival, then wade out sideways with the visitor's own key.
    for (let i = 0; i < 40 && (await state()).land; i++) await hold('KeyA', .25);
    assert.equal((await state()).land, false, 'the visitor wades into the water');
    await nothingMoves(visit, `${kind}, in the shallows`, ['KeyG']);
    await hold('KeyA', 4);
    await nothingMoves(visit, `${kind}, out to sea`, ['KeyG']);
    assert.deepEqual(visit.errors, [], 'no page errors');
    report.push(kind); await page.close();
  }
  console.log(`Island: nothing but the visitor's own keys moves them (${report.join('; ')}).`);
} finally { await browser.close(); server?.close(); }
