// The island's interface, in a real page: only the visitor's own keys, stick or gamepad ever move them; at rest there are
// two buttons; and the one thing that can be done shows on the thing itself, where it can be done and nowhere else.
//   node tools/test-island.mjs [url] [--only=verbs|still]
// Run `npm run build` first when no url is given: it serves dist/ itself, like tools/smoke.mjs.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser.mjs';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2'};
const args = process.argv.slice(2), only = args.find(arg => arg.startsWith('--only='))?.slice(7);
if (only && !['verbs', 'still'].includes(only)) throw Error(`Unknown part: ${only}`);
let server = null, target = args.find(arg => !arg.startsWith('--'));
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
      return window.oceanShore.state.placing || shown('shore-menu') || shown('shore-journal') || shown('settings-menu');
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

// What a visitor can see and press on the island, and the words on it.
const visible = page => page.evaluate(() => {
  const seen = e => Boolean(e?.checkVisibility({visibilityProperty: true}) && e.getBoundingClientRect().width > 1);
  const words = e => (e.getAttribute('aria-label') || e.innerText).trim().replace(/\s+/g, ' ');
  const buttons = [...document.querySelectorAll('button,a[href],input,select,summary')].filter(seen);
  const tag = document.querySelector('#shore-tag'), pin = document.querySelector('#shore-pin');
  const box = seen(tag) ? tag.getBoundingClientRect().toJSON() : null;
  return {buttons: buttons.map(words), notes: [...document.querySelectorAll('.w-note')].filter(seen).map(e => e.innerText.trim()), tag: box && {...box, text: tag.innerText.replace(/\s+/g, ' ').trim(), edge: pin.dataset.edge === 'true'},
    act: seen(document.querySelector('#shore-act')) ? document.querySelector('#shore-act').innerText.trim() : null, plain: seen(document.querySelector('#shore-do')) ? document.querySelector('#shore-do').innerText.replace(/\s+/g, ' ').trim() : null};
});
const things = page => page.evaluate(() => window.oceanShore.things);
// Stand a little way from a thing on the side with dry, open ground, looking at it, or with the back to it.
async function standBy({page, step}, thing, away, {back = false, from = 0} = {}) {
  await page.evaluate(([p, d, k, turn]) => {
    const x = p.x + d * Math.sin(k), z = p.z + d * Math.cos(k);
    window.oceanShore.place(x, z, Math.atan2(p.x - x, p.z - z) + turn, -.12);
  }, [thing, away, from, back ? Math.PI : 0]);
  await step(.3);
}
const quiet = visit => visit.step(16);                                     // notes come and go on the island's own clock
async function run(visit) { if (visit.touch) await visit.page.tap('#shore-act'); else await visit.page.keyboard.press('f'); await visit.step(.4); }
async function row(visit, name) {
  const {page, touch} = visit;
  await (touch ? page.tap('#shore-more') : page.click('#shore-more'));
  const labels = await page.$$eval('#shore-menu [data-row] > span', spans => spans.map(e => e.firstChild.textContent));
  if (name === undefined) { await page.keyboard.press('Escape'); return labels; }
  await page.locator('#shore-menu [data-row]', {hasText: name})[touch ? 'tap' : 'click'](); await visit.step(.3);
  return labels;
}

async function atRest(visit, kind) {
  const {page, touch} = visit;
  await quiet(visit);
  // With a thumb there is a jump button as well; the stick is not a button.
  assert.deepEqual((await visible(page)).buttons, ['Back to the surface', 'Menu', ...(touch ? ['Jump'] : [])], `${kind}: at rest there are two buttons`);
  assert.deepEqual((await visible(page)).notes, [], `${kind}: at rest nothing is said`);
  const labels = await row(visit);
  assert.ok(labels.length >= 6 && !labels.includes('Photos'), `${kind}: no row for photos before one is taken (${labels})`);
}
async function verbs(visit, kind) {
  const {page, state, step, touch} = visit, is = async (expected, where) => {
    const s = await state(), seen = await visible(page), tagged = expected && !/^(Dive|Step ashore)$/.test(expected);
    assert.equal(s.offer, expected, `${kind}, ${where}: the offer`);
    assert.equal(Boolean(seen.tag), Boolean(tagged), `${kind}, ${where}: the tag shows only with something to point at`);
    if (tagged) assert.equal(touch ? expected.endsWith(seen.tag.text) || ['Seat', 'Tent', 'Camp', 'Fire', 'Sailboat', 'Your gear'].includes(seen.tag.text) : seen.tag.text === `F ${expected}`, true, `${kind}, ${where}: the tag says ${seen.tag.text}`);
    assert.equal(seen.act, touch && expected ? expected.match(/^(Pick up|Put on|Put out|Pack up|Step ashore|\w+)/)[0] : null, `${kind}, ${where}: the thumb button`);
    assert.equal(seen.plain, !touch && expected && !tagged ? `F ${expected}` : null, `${kind}, ${where}: the plain button`);
    assert.ok(seen.notes.length <= 1, `${kind}, ${where}: one note at a time`);
    return seen;
  };
  // The finds, on both islands, in reach and in front of the visitor.
  for (const isle of [0, 1]) for (const find of (await things(page)).finds.filter(f => f.isle === isle)) {
    await quiet(visit);
    await standBy(visit, find, 2.2, {back: true}); await is(null, `with the back to ${find.name}`);
    await standBy(visit, find, 2.2);
    // Other things may stand nearer in some corner of a rebuilt island; a find always goes first.
    const seen = await is(`Pick up ${find.name}`, `at ${find.name}`), size = page.viewportSize();
    assert.ok(seen.tag.left >= 0 && seen.tag.right <= size.width && seen.tag.top >= 58 && seen.tag.bottom <= size.height - 60, `${kind}: the tag for ${find.name} stays inside the view`);
    await run(visit);
    assert.ok((await things(page)).finds.find(f => f.name === find.name).found, `${kind}: ${find.name} is picked up`);
    assert.match((await visible(page)).notes.join(), new RegExp(`^${find.name} found\\.`), `${kind}: a note says so`);
  }
  // Nothing on open sand or in the shallows, wherever the visitor looks.
  await quiet(visit);
  const empty = await page.evaluate(() => {
    const {finds, boat, clearing, landings} = window.oceanShore.things, places = [], odd = [];
    for (let i = 0; i < 90; i++) {
      const start = landings[i % 2], x = start.x + ((i * 37) % 61) - 30, z = start.z + ((i * 23) % 17) - 8;
      if ([boat, clearing, ...finds.filter(f => !f.found)].some(p => Math.hypot(p.x - x, p.z - z) < 8)) continue;
      window.oceanShore.place(x, z, i * 1.7, -.1);
      const s = window.oceanShore.state; places.push(s);
      if (s.offer && s.offer !== 'Dive') odd.push(`${s.offer} at ${x.toFixed(0)},${z.toFixed(0)}`);
    }
    return {count: places.length, odd};
  });
  assert.ok(empty.count > 30 && !empty.odd.length, `${kind}: nothing is offered where there is nothing (${empty.count} places, ${empty.odd})`);

  // The gear: off from the menu, back on from the sand beside it, and nowhere else.
  await page.evaluate(p => window.oceanShore.place(p.x, p.z, 0, -.1), (await things(page)).landings[0]); await step(.3);
  const {clearing, boat, landings} = await things(page);
  await standBy(visit, clearing, 1); await is(null, 'in gear, on the shelf');
  await row(visit, 'Take off your gear'); await step(2);
  assert.equal((await state()).wearing, false);
  await is('Put on your gear', 'beside the gear');
  const bag = (await things(page)).gear;
  await standBy(visit, bag, 2.2, {back: true}); await is(null, 'with the back to the gear');
  // Wading out without it says once where it is, and there is nothing to dive with.
  await quiet(visit);
  await page.evaluate(() => window.oceanShore.place(-60, 12, 2.6, -.05)); await quiet(visit); await is(null, 'at sea without gear');
  assert.ok(!(await row(visit)).some(label => /camp|gear|check/i.test(label)), `${kind}: the menu at sea has no camp and no gear`);
  await page.keyboard.press('b'); await step(.2);
  assert.match((await visible(page)).notes.join(), /on land/, `${kind}: a letter that cannot apply says why`);
  await standBy(visit, bag, 2); await run(visit); assert.equal((await state()).wearing, true); await quiet(visit);
  await is(null, 'with the gear on');
  await page.evaluate(() => window.oceanShore.place(-60, 12, 2.6, -.05)); await quiet(visit); await is('Dive', 'at sea in gear');

  // Camp: the ghost follows, one line says whether it fits, and then the seat, the fire and the tent answer for themselves.
  await standBy(visit, clearing, 4.4, {from: 3.2}); await row(visit, 'Set up camp'); await step(1);
  assert.equal((await state()).campValid, true); await is('Place the camp', 'with the ghost on level sand');
  await page.evaluate(p => window.oceanShore.place(p.x + 14, p.z - 10, 1.6, -.1), clearing); await step(.4);
  assert.equal((await state()).campValid, false); await is(null, 'with the ghost where it cannot stand');
  assert.match((await visible(page)).notes.join(), /\w/, `${kind}: a line says why it does not fit`);
  await standBy(visit, clearing, 4.4, {from: 3.2}); await run(visit); await quiet(visit);
  assert.equal((await state()).pitched, true);
  const camp = await things(page);
  await standBy(visit, camp.fire, 2.6, {from: 3.2}); await is('Light the fire', 'at the hearth'); await run(visit);
  assert.equal((await state()).lit, true); await is('Put out the fire', 'at the fire');
  await standBy(visit, camp.seat, 2.4, {from: 3.6}); await is('Sit by the fire', 'at the seat'); await run(visit); await quiet(visit);
  assert.equal((await state()).seated, true); await is('Put out the fire', 'on the seat');
  await visit.hold('KeyW', .3); assert.equal((await state()).seated, false, `${kind}: walking stands up`);
  await standBy(visit, camp.tent, 2.6, {from: 3}); await is('Pack up the camp', 'at the tent'); await run(visit);
  assert.equal((await state()).pitched, false); await quiet(visit); await is(null, 'where the camp was');

  // The sailboat: aboard from the jetty, ashore only beside land.
  await page.evaluate(b => window.oceanShore.place(b.x - 6.4, b.z + .35, 1.4, -.1), boat); await step(.4); await is('Board the sailboat', 'at the end of the jetty');
  await run(visit); await step(1.4); assert.equal((await state()).boat.riding, true); await is('Step ashore', 'at the berth'); await quiet(visit);
  await visit.hold('KeyW', 4); await is(null, 'out in the lagoon');
  assert.match(await page.innerText('#shore-read'), /^\d+\.\d\s*kn\s+(Open water|\S.* \d+ m|Shallows)/, `${kind}: speed and heading`);
  assert.deepEqual((await visible(page)).buttons, ['Leave the boat', 'Menu'], `${kind}: at the helm there are two buttons`);
  await page.keyboard.press('Escape'); await step(.3); assert.equal((await state()).boat.riding, false); assert.equal((await state()).active, true);
  // A photograph: the row for photos exists once there is one.
  await row(visit, 'Take a photo'); await page.waitForFunction(() => window.oceanShore.state.photos === 1, null, {timeout: 20000});
  await page.evaluate(() => document.querySelector('#shore-stills').close());
  assert.ok((await row(visit)).includes('Photos'), `${kind}: the row for photos comes with the first one`);
  // The other island is a choice that says what it does.
  await page.evaluate(p => window.oceanShore.place(p.x, p.z, 1, -.1), landings[0]); await step(.4);
  await row(visit, 'Go to North Cay'); await page.waitForFunction(() => window.oceanShore.state.here === 1, null, {timeout: 5000});
}
// One thumb holds the stick while the other presses the large button: the press counts, and the walk goes on.
async function twoThumbs({page, state, step}) {
  await quiet({step});
  // Up the beach from the landing to the shelf where a camp fits: dry sand all the way.
  await page.evaluate(() => { const {clearing: to, landings} = window.oceanShore.things, p = landings[window.oceanShore.state.here]; window.oceanShore.place(p.x, p.z, Math.atan2(to.x - p.x, to.z - p.z), -.1); }); await step(.3);
  const session = await page.context().newCDPSession(page), centre = async id => { const b = await page.locator(id).boundingBox(); return {x: b.x + b.width / 2, y: b.y + b.height / 2}; };
  const stick = {...await centre('#shore-stick'), id: 1}, touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', {type, touchPoints});
  await touch('touchStart', [stick]); stick.y -= 40; await touch('touchMove', [stick]); await step(.5);
  const walking = await state(); assert.ok(walking.speed > 1, 'the stick walks');
  const leap = {...await centre('#shore-jump'), id: 2};
  await touch('touchStart', [stick, leap]); await touch('touchEnd', [leap]); await step(.1);
  assert.equal((await state()).jumping, true, 'the other thumb jumps while the stick is held');
  await step(1.5); assert.ok((await state()).speed > 1, 'and the stick still walks'); await touch('touchEnd', []);
}
// A gamepad does the same things: the stick walks, A acts, Start opens the menu, B backs out.
async function gamepad({page, state, step}) {
  await page.evaluate(() => {
    window.pad = {connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({length: 17}, () => ({pressed: false, value: 0}))};
    navigator.getGamepads = () => [window.pad]; dispatchEvent(new Event('gamepadconnected'));
  });
  const tap = async i => { await page.evaluate(n => { window.pad.buttons[n] = {pressed: true, value: 1}; }, i); await step(.2); await page.evaluate(n => { window.pad.buttons[n] = {pressed: false, value: 0}; }, i); await step(.2); };
  const {clearing, landings} = await things(page);
  await page.evaluate(p => window.oceanShore.place(p.x, p.z, 1.4, -.1), landings[0]); await step(.3);
  const before = await state(); await page.evaluate(() => { window.pad.axes = [0, -1, 0, 0]; }); await step(.6); await page.evaluate(() => { window.pad.axes = [0, 0, 0, 0]; }); await step(.2);
  const after = await state(); assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > .8, 'the left stick walks');
  await tap(9); assert.equal((await state()).card, 'menu', 'Start opens the menu'); await tap(1); assert.equal((await state()).card, null, 'B closes it'); assert.ok((await state()).active);
  await page.evaluate(p => window.oceanShore.place(p.x + .5, p.z - 4.4, 0, -.1), clearing); await page.keyboard.press('b'); await step(1);
  assert.equal((await state()).offer, 'Place the camp'); assert.equal(await page.innerText('#shore-tag .w-key'), 'A', 'the tag names the button in hand');
  await tap(0); assert.equal((await state()).pitched, true, 'A does what the tag says');
}

// The ways out: the settings open over the island and close back onto it; Back returns to the surface; Dive dives.
async function leaving(visit, kind) {
  const {page, state, step} = visit, settings = () => page.evaluate(() => { const m = document.querySelector('#settings-menu'); return !m.hidden && m.checkVisibility({visibilityProperty: true}); });
  await page.evaluate(p => window.oceanShore.place(p.x, p.z, 1, -.1), (await things(page)).landings[0]); await step(.4);
  await row(visit, 'Settings'); assert.equal(await settings(), true, `${kind}: the settings open over the island`);
  const before = await state(); await page.keyboard.down('w'); await step(.5); await page.keyboard.up('w');
  assert.equal((await state()).x, before.x, `${kind}: nobody walks behind the settings`);
  await page.keyboard.press('Escape'); await step(.2); assert.equal(await settings(), false); assert.equal((await state()).active, true, `${kind}: closing them stays on the island`);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'island-walk', `${kind}: the keyboard comes back to the beach`);
  if (visit.touch) await page.tap('#leave-shore'); else await page.keyboard.press('Escape');
  await step(.3); assert.equal((await state()).active, false, `${kind}: Back leaves the island`);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'visit-shore', `${kind}: and returns to where the visitor set out`);
  await page.evaluate(() => { document.querySelector('#visit-shore').click(); document.querySelector('[data-visit="0"]').click(); window.oceanShore.place(-60, 12, 2.6, -.05); }); await step(.6);
  await run(visit); await page.waitForFunction(() => !window.oceanShore.active && window.oceanControls.getTransition() || window.oceanDiagnostics.submerged, null, {timeout: 20000});
}

const report = [];
try {
  if (only !== 'still') for (const touch of [false, true]) {
    const visit = await ashore({touch}), kind = touch ? 'touch' : 'mouse and keys';
    if (touch) await visit.page.evaluate(() => { document.documentElement.dataset.input = 'touch'; });
    await atRest(visit, kind); await verbs(visit, kind);
    if (touch) await twoThumbs(visit);
    await leaving(visit, kind);
    assert.deepEqual(visit.errors, [], 'no page errors'); await visit.page.close();
  }
  if (only !== 'still') { const visit = await ashore({touch: false}); await gamepad(visit); assert.deepEqual(visit.errors, []); await visit.page.close(); }
  if (only !== 'still') console.log('Island: two buttons at rest, each verb where it belongs, for mouse and keys, a gamepad and two thumbs.');
  if (only !== 'verbs') for (const touch of [false, true]) {
    const visit = await ashore({touch}), {state, hold, page} = visit, kind = touch ? 'touch' : 'mouse and keys';
    assert.ok((await state()).land, 'the visitor lands on sand');
    await nothingMoves(visit, `${kind}, on the sand`);
    // Leave the gear behind, so that in deep water there is nothing to do either: with it on, the one thing to do is dive.
    if ((await state()).wearing) await page.keyboard.press('g');
    assert.equal((await state()).wearing, false, 'the gear stays on the beach');
    // The presses above have turned the view, each run a little differently. Face the same way every time, so that the
    // visitor's own key wades out sideways into open water, never to the sailboat, where F would rightly step aboard.
    const face = () => page.evaluate(() => { const {x, z} = window.oceanShore.state; window.oceanShore.place(x, z, 0); });
    await face();
    for (let i = 0; i < 40 && (await state()).land; i++) await hold('KeyA', .25);
    assert.equal((await state()).land, false, 'the visitor wades into the water');
    await nothingMoves(visit, `${kind}, in the shallows`, ['KeyG']);
    await face(); await hold('KeyA', 4);
    const sea = await state();
    assert.ok(!sea.land && sea.offer === null, `in open water there is nothing to do, not "${sea.offer}"`);
    await nothingMoves(visit, `${kind}, out to sea`, ['KeyG']);
    assert.deepEqual(visit.errors, [], 'no page errors');
    report.push(kind); await page.close();
  }
  if (only !== 'verbs') console.log(`Island: nothing but the visitor's own keys moves them (${report.join('; ')}).`);
} finally { await browser.close(); server?.close(); }
