// Layout check for the ocean interface on phones (and a desktop pass so phone fixes do not regress it).
// It drives the main states a visitor meets, then measures what is on screen:
//   overlap   two separate pieces of interface (text or controls) drawn over each other
//   target    a control smaller than 40 px in either direction (phones only)
//   scroll    the page or a dialog scrolling sideways
//   view      in a dive, how much of the screen is left for the ocean, and how much of its middle is covered
// Screenshots and a JSON report go to $LAYOUT_OUT (default: a temp folder).
//   node tools/test-mobile-layout.mjs [url] [--only=phone|landscape|tablet|tablet-landscape|desktop]
// Run `npm run build` first when no url is given: it serves dist/ itself, like tools/smoke.mjs.
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dist = path.join(root, 'dist');
const args = process.argv.slice(2), only = args.find(arg => arg.startsWith('--only='))?.slice(7), target = args.find(arg => !arg.startsWith('--'));
const out = process.env.LAYOUT_OUT || path.join(os.tmpdir(), 'ocean-layout');
await fs.mkdir(out, {recursive: true});
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.pdf': 'application/pdf', '.rgba': 'application/octet-stream'};
let server = null;
if (!target) {
  server = http.createServer(async (request, response) => {
    let file = path.join(dist, decodeURIComponent(new URL(request.url, 'http://local').pathname));
    if (!file.startsWith(dist)) { response.writeHead(403).end(); return; }
    try { if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html'); response.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream'}); response.end(await fs.readFile(file)); }
    catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
}
const base = target ? new URL(target).href : `http://127.0.0.1:${server.address().port}/`;

const PROFILES = {
  phone: {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, phone: true},
  landscape: {viewport: {width: 844, height: 390}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, phone: true},
  tablet: {viewport: {width: 768, height: 1024}, isMobile: true, hasTouch: true, deviceScaleFactor: 1, phone: true},
  'tablet-landscape': {viewport: {width: 1024, height: 768}, isMobile: true, hasTouch: true, deviceScaleFactor: 1, phone: true},
  desktop: {viewport: {width: 1440, height: 900}, isMobile: false, hasTouch: false, deviceScaleFactor: 1, phone: false},
};
if (only && !Object.hasOwn(PROFILES, only)) throw Error(`Unknown layout profile: ${only}`);

// Runs in the page. Everything visible that is text or a control is a "leaf"; leaves belong to the nearest fixed
// (or sticky) ancestor, their "component"; an absolute element placed against the page itself (no positioned ancestor:
// the page never scrolls, so the HUD's absolute instruments are as fixed as the rest) is a component too. Overlaps are
// only counted between different components: two parts of one
// card may sit close, but the tour card may not sit on the depth chip. Anything behind an open modal dialog is inert
// and skipped, so a reading sheet is measured on its own.
function measure({phone, dive}) {
  const W = innerWidth, H = innerHeight, modal = document.querySelector(':modal');
  const opacity = el => { let o = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden' || s.contentVisibility === 'hidden') return 0; o *= +s.opacity; } return o; };
  const name = el => el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`;
  // On an island the buttons, the tag, the note and the cards share one full-screen section, so each part of it counts on its own.
  const component = el => { for (let n = el; n && n !== document.body; n = n.parentElement) { if (n.tagName === 'DIALOG' && n.open || n.parentElement?.id === 'island-walk') return n; const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky' || (p === 'absolute' && n.offsetParent === document.body)) return n; } return document.body; };
  const ownText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  // What of a box is on screen: cut by every ancestor that clips its overflow (a scrolling panel, a round lens).
  const seen = (el, r) => { let left = r.left, top = r.top, right = r.right, bottom = r.bottom; for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue; const b = n.getBoundingClientRect(); left = Math.max(left, b.left); top = Math.max(top, b.top); right = Math.min(right, b.right); bottom = Math.min(bottom, b.bottom); } return {left, top, right, bottom, width: right - left, height: bottom - top}; };
  const CONTROL = 'button,a[href],[role=button],summary,input,select,textarea';
  const leaves = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (el.id === 'world' || el.closest('script,style,template,noscript')) continue;
    if (modal && !modal.contains(el)) continue;
    if (!modal && el.closest('dialog:not([open])')) continue;
    if (el.closest('details:not([open]) > :not(summary)')) continue;     // folded away: laid out for queries, never drawn
    const control = el.matches(CONTROL);
    if (!control && !ownText(el) && !el.matches('svg,canvas,img')) continue;
    if (!control && el.closest(CONTROL)) continue;                       // a control's label is part of the control
    if (el.matches('svg') && el.closest(CONTROL)) continue;
    const box = el.getBoundingClientRect(), r = seen(el, box);
    if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) continue;
    if (opacity(el) < .15) continue;
    if (el.checkVisibility && !el.checkVisibility()) continue;           // not rendered, e.g. inside a closed <details>
    const c = component(el);
    // r is the part on screen (overlaps); box is the whole control (its size, even when a panel has scrolled half of it away).
    // A site's card (site-cards.js) stands in the water over its site, where the owner put it (round 15): part of the
    // scene, like the labels on the reef, so it is not held to the HUD's spacing or the clear middle of the view. Its
    // controls are still measured as touch targets.
    const anchored = Boolean(el.closest('[data-anchored]'));
    leaves.push({el, r, box, control, c, anchored, name: name(el), text: (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40)});
  }
  const overlaps = [];
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
    const a = leaves[i], b = leaves[j];
    if (a.anchored || b.anchored) continue;
    if (a.c === b.c || a.el.contains(b.el) || b.el.contains(a.el) || a.c.contains(b.c) || b.c.contains(a.c)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w <= 2 || h <= 2) continue;
    const share = w * h / Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
    if (share > .1) overlaps.push(`${name(a.c)} "${a.text || a.name}" over ${name(b.c)} "${b.text || b.name}" (${Math.round(share * 100)}%)`);
  }
  const targets = phone ? leaves.filter(l => l.control && !l.el.closest('p,li,dd') && (l.box.width < 40 || l.box.height < 40)).map(l => `${l.name} "${l.text}" ${Math.round(l.box.width)}x${Math.round(l.box.height)}`) : [];
  const scroll = [];
  if (document.scrollingElement.scrollWidth > W + 1) scroll.push(`page is ${document.scrollingElement.scrollWidth}px wide`);
  if (modal) for (const el of modal.querySelectorAll('*')) { const s = getComputedStyle(el); if (/(auto|scroll)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1 && !el.matches('[role=tablist],[data-scroll-x]')) scroll.push(`${name(el)} scrolls sideways`); }
  // Screen left for the ocean: sample a grid against the boxes of the components that hold visible leaves.
  let view = null, middle = null;
  if (dive && !modal) {
    const boxes = [...new Set(leaves.filter(l => !l.anchored).map(l => l.c))].filter(c => c !== document.body).map(c => c.getBoundingClientRect()).filter(r => r.width * r.height < W * H * .9);
    let covered = 0, total = 0, mid = 0, midTotal = 0;
    for (let y = 4; y < H; y += 8) for (let x = 4; x < W; x += 8) {
      const hit = boxes.some(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom); total++; covered += hit;
      if (x > W * .3 && x < W * .7 && y > H * .3 && y < H * .65) { midTotal++; mid += hit; }
    }
    view = +(1 - covered / total).toFixed(2); middle = +(mid / midTotal).toFixed(2);
  }
  return {leaves: leaves.length, overlaps, targets, scroll, view, middle};
}

const LIMITS = {view: .6, middle: .12};
const browser = await launchBrowser({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
const report = {base, profiles: {}}, failures = [];
async function run(profileName) {
  const profile = PROFILES[profileName], {phone, ...options} = profile;
  const context = await browser.newContext(options), page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const results = report.profiles[profileName] = {errors, states: {}};
  const state = async (label, dive = false) => {
    await page.waitForTimeout(900);
    const file = path.join(out, `${profileName}-${label}.png`);
    await page.screenshot({path: file});
    const result = await page.evaluate(measure, {phone, dive});
    results.states[label] = {...result, screenshot: file};
    const problems = [...result.overlaps.map(x => `overlap: ${x}`), ...result.targets.map(x => `small target: ${x}`), ...result.scroll.map(x => `scroll: ${x}`)];
    if (dive && result.view !== null && result.view < LIMITS.view) problems.push(`view: only ${Math.round(result.view * 100)}% of the screen is left for the ocean (want ≥ ${LIMITS.view * 100}%)`);
    if (dive && result.middle !== null && result.middle > LIMITS.middle) problems.push(`view: ${Math.round(result.middle * 100)}% of the middle of the screen is covered (want ≤ ${LIMITS.middle * 100}%)`);
    results.states[label].problems = problems;
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${profileName}/${label}${problems.length ? '' : ` (${result.leaves} items${result.view !== null ? `, ocean ${Math.round(result.view * 100)}%` : ''})`}`);
    for (const problem of problems.slice(0, 12)) console.log(`       ${problem}`);
    if (problems.length > 12) console.log(`       … ${problems.length - 12} more`);
    if (problems.length) failures.push(`${profileName}/${label}`);
  };
  const step = async (label, fn) => { try { await fn(); } catch (error) { failures.push(`${profileName}/${label}`); console.error(`FAIL ${profileName}/${label}: could not reach this state`, error); } };
  await page.goto(target ? base : new URL('ocean.html', base).href, {waitUntil: 'domcontentloaded', timeout: 120000});
  await page.waitForFunction(() => window.oceanDiagnostics?.ready && window.oceanArchive, null, {timeout: 180000});
  // A real phone switches the page to touch input on the first touch (touch-controls.js); emulation sends none.
  if (phone) await page.evaluate(() => { document.documentElement.dataset.input = 'touch'; });
  await page.waitForTimeout(2500);
  await state('surface');
  // On a phone the summary is tapped: a click is a mouse event, and the page would rightly switch back to mouse input.
  // The tablet profiles render a larger ocean with SwiftShader. Even after
  // actionability succeeds, the browser can take over five seconds to acknowledge a tap.
  const actionTimeout = profileName === 'tablet' || profileName === 'tablet-landscape' ? 20000 : 5000;
  const press = async locator => {
    try {
      await (phone ? locator.tap({timeout: actionTimeout}) : locator.click({timeout: actionTimeout}));
    } catch (error) {
      throw Error(`Could not press ${locator}`, {cause: error});
    }
  };
  // The diver's profile card (diver-profile.js), opened the way a visitor does: a tap or a click on the diver.
  await step('surface-profile', async () => {
    const [x, y] = await page.evaluate(() => oceanProfile.screenPoint());
    await (phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
    await page.waitForFunction(() => oceanProfile.isOpen, null, {timeout: 5000});
    await state('surface-profile');
    if (await page.evaluate(() => oceanArchive.isOpen)) throw Error('the press that opened the card also pressed a button on it');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !oceanProfile.isOpen, null, {timeout: 5000});
  });
  // From the crosshair (desktop): the card opens over the look around without bringing the hero back; Escape closes it and
  // keeps the look around for the next click; a second Escape brings the hero back.
  if (!phone) await step('surface-profile-crosshair', async () => {
    const looking = () => page.evaluate(() => document.body.dataset.exploring === 'true');
    await page.mouse.click(200, profile.viewport.height - 140);
    await page.waitForFunction(() => document.pointerLockElement, null, {timeout: 5000});
    await page.evaluate(() => oceanProfile.open());
    await page.waitForTimeout(1200);
    if (!await looking()) throw Error('the hero came back behind the card opened from the crosshair');
    await page.keyboard.press('Escape'); await page.waitForTimeout(800);
    if (await page.evaluate(() => oceanProfile.isOpen) || !await looking()) throw Error('Escape should close the card and keep the look around');
    await page.keyboard.press('Escape'); await page.waitForTimeout(800);
    if (await looking()) throw Error('a second Escape should bring the hero back');
  });
  // After a dive, its summary (dive-summary.js) opens from the button on the right as a full page.
  await step('surface-summary', async () => {
    await page.evaluate(() => dispatchEvent(new CustomEvent('oceandivelog', {detail: {number: 1, started: Date.now() - 140000, ended: Date.now(), time: 134, maxDepth: 18.4, averageDepth: 9.2,
      profile: [[0, 0], [40, 9], [90, 18.4], [134, 0]], track: [[0, 8], [-8, -6], [-12, -14], [4, -20]], sites: {about: {t: 44, depth: 9}}, features: {}, seen: {anthias: {t: 50, depth: 9, place: 'The Anchor', fresh: true}}, photos: [], safetyStop: false, found: 2}})));
    // The dive log in small (surface-ending.js) comes up in the button's place; its own button opens the full log.
    if (phone) {
      if (await page.evaluate(() => oceanProfile.isOpen)) throw Error('The dive log opened automatically');
      await page.evaluate(() => oceanProfile.open());
    }
    await page.locator('.surface-ending [data-ending="log"]').waitFor({state: 'visible', timeout: 10000}); await state('surface-ending');
    await press(page.locator('.surface-ending [data-ending="log"]'));
    await page.waitForFunction(() => document.querySelector('#dive-summary').open, null, {timeout: 5000});
    await state('surface-summary');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#dive-summary').open && !document.body.dataset.menu, null, {timeout: 5000});
  });
  // Ashore: arriving, a find on its tag, the menu, the journal, a camp being placed, its fire, the helm and deep water.
  // A tag rides on its thing, and a find bobs, so a click that waits for it to stand still never comes: F acts here.
  await step('island', async () => { try {
    const stand = spot => page.evaluate(spot => {
      const {finds, clearing, fire, boat} = window.oceanShore.things, near = (p, d, k) => { const x = p.x + d * Math.sin(k), z = p.z + d * Math.cos(k); window.oceanShore.place(x, z, Math.atan2(p.x - x, p.z - z), -.18); };
      if (spot === 'find') near(finds[0], 2.3, 3.6); if (spot === 'shelf') near(clearing, 5, 3.3); if (spot === 'fire') near(fire, 2.8, 3.3);
      if (spot === 'boat') window.oceanShore.place(boat.x - 6.4, boat.z + .35, 1.4, -.1); if (spot === 'sea') window.oceanShore.place(-60, 12, 2.6, -.05);
    }, spot);
    const offered = verb => page.waitForFunction(verb => window.oceanShore.state.offer === verb, verb, {timeout: 20000});
    // The simulation's offer can change before the next HUD paint. Tap the
    // button for the intended action so a stale label cannot satisfy the test.
    const act = verb => phone
      ? press(page.locator('#shore-act').and(page.getByRole('button', {name: verb, exact: true})))
      : page.keyboard.press('f');
    await press(page.locator('#visit-shore')); await state('island-picker'); await press(page.locator('[data-visit="0"]'));
    await page.waitForFunction(() => window.oceanShore.state.land, null, {timeout: 20000}); await state('island-arrival');
    await stand('find'); await offered('Pick up Sun shell'); await state('island-find'); await act('Pick up Sun shell'); await state('island-found');
    await press(page.locator('#shore-more')); await state('island-menu'); await press(page.locator('[data-row]', {hasText: 'Journal'})); await state('island-journal'); await press(page.locator('#shore-journal-close'));
    await stand('shelf'); await press(page.locator('#shore-more')); await press(page.locator('[data-row]', {hasText: 'Set up camp'})); await offered('Place the camp'); await state('island-placing');
    await act('Place the camp');
    await page.waitForFunction(() => window.oceanShore.state.pitched && !window.oceanShore.state.placing, null, {timeout: 20000});
    await stand('fire'); await offered('Light the fire'); await act('Light the fire');
    await page.waitForFunction(() => window.oceanShore.state.lit, null, {timeout: 20000});
    await state('island-camp');
    await press(page.locator('#shore-more')); await press(page.locator('[data-row]', {hasText: 'Controls'})); await state('island-controls'); await page.keyboard.press('Escape');
    await stand('boat'); await offered('Board the sailboat'); await state('island-boat'); await act('Board the sailboat'); await offered('Step ashore'); await state('island-helm'); await press(page.locator('#leave-shore'));
    await stand('sea'); await offered('Dive'); await state('island-water');
    await press(page.locator('#leave-shore')); await page.waitForFunction(() => !window.oceanShore.active, null, {timeout: 10000});
  } finally {
    // The states after this one start from the surface, whatever happened ashore.
    await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); if (window.oceanShore.active) window.oceanShore.close(); });
  } });
  await step('reading-glance', async () => { await page.evaluate(() => oceanArchive.open('glance')); await state('reading-glance'); });
  await step('reading-project', async () => { await page.evaluate(() => oceanArchive.open('projects', 'rae')); await state('reading-project'); await page.evaluate(() => oceanArchive.close()); });
  await step('dive', async () => {
    await page.evaluate(() => oceanControls.startDive({capture: false}));
    await page.waitForFunction(() => oceanDiagnostics.submerged && !oceanControls.getTransition() && oceanControls.getMode() === 'diver', null, {timeout: 120000});
    await state('dive-arrival', true);                                    // the location splash is up now
    await page.waitForTimeout(5000); await state('dive', true);
  });
  // The scooter is the large button; the rest wait in the tray, which a tool puts away again.
  if (phone) await step('dive-tools', async () => {
    const pulse = page.locator('.touch-tray .bloom');
    if (!await page.locator('.touch-keys .w-act[data-swim="KeyE"]').isVisible() || await pulse.isVisible()) throw Error('at rest the deck should show the scooter, not the light pulse');
    await press(page.locator('.touch-more')); await state('dive-tools', true);
    await press(pulse);
    if (await pulse.isVisible() || !await page.evaluate(() => oceanControls.bloomRemaining > 0)) throw Error('the light pulse should fire and put the tray away');
  });
  if (phone) await step('atlas', async () => {
    await press(page.locator('#map-expand'));
    await page.waitForFunction(() => {
      const ranges = [...document.querySelectorAll('#map-legend small')];
      return ranges.length === 4 && ranges.every(range => /\d+ m$/.test(range.textContent));
    }, null, {timeout:10000});
    await state('atlas');
    await press(page.locator('#map-legend [data-destination="resume"]'));
    if (await page.locator('.reef-map').getAttribute('data-view') !== 'round') throw Error('Selecting the slate should close the atlas');
  });
  await step('landmark', async () => {
    await page.evaluate(() => { const l = oceanControls.models.landmarks.find(item => item.id === 'experience'), p = l.position; oceanControls.place(l.interactionPosition, [p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]]); });
    await page.waitForFunction(() => oceanDiagnostics.nearbyLandmark, null, {timeout: 20000});
    await state('landmark', true);
  });
  await step('settings', async () => { await page.evaluate(() => oceanHud.setMenu(true)); await state('settings'); await page.evaluate(() => oceanHud.setMenu(false)); });
  await step('guided', async () => {
    await page.evaluate(() => oceanControls.surface({instant: true}));
    await page.waitForFunction(() => oceanControls.getMode() === 'surface', null, {timeout: 60000});
    await page.evaluate(() => oceanTour.start());
    // The welcome sheet rises once the title card has gone (guided-dive.js REVEAL): measure the sheet, controls and all.
    await page.waitForFunction(() => oceanDiagnostics.submerged && oceanTour.status === 'intro' && document.querySelector('.tour-card')?.dataset.show === 'true', null, {timeout: 120000});
    await page.waitForTimeout(600); await state('guided-welcome', true);
    await page.evaluate(() => oceanTour.next());
    await page.waitForFunction(() => ['travel', 'dwell'].includes(oceanTour.status), null, {timeout: 30000});
    await page.waitForTimeout(2500); await state('guided-travel', true);
    // The rest of the swim to the anchor is skipped (Skip travel): from the deep ledge it is the whole far-side route.
    await page.evaluate(() => { if (oceanTour.status === 'travel') oceanTour.next(); });
    await page.waitForFunction(() => oceanTour.status === 'dwell', null, {timeout: 120000});
    await state('guided-stop', true);
    // A fly-by on the way to the wreck: its caption over the water, clear of the instruments, the sheet and the deck.
    await page.evaluate(() => oceanTour.next());
    await page.waitForFunction(() => oceanDiagnostics.tour?.sight && document.querySelector('.tour-caption')?.dataset.show === 'true', null, {timeout: 120000});
    await page.waitForTimeout(800); await state('guided-flyby', true);
    // On to the ending, the tour's last sheet (keep exploring or surface): each Continue skips a swim.
    await page.evaluate(async () => { for (let i = 0; i < 60 && oceanTour.status !== 'done'; i++) { if (oceanTour.status !== 'free') oceanTour.next(); await new Promise(resolve => setTimeout(resolve, 500)); } });
    await page.waitForFunction(() => oceanTour.status === 'done', null, {timeout: 60000});
    if (profileName === 'tablet' || profileName === 'tablet-landscape') {
      // Natural reef finds and guided direction cues are timing-dependent.
      // Verify both contenders cannot show together, then restore the real state.
      const priority = await page.evaluate(() => {
        const cue = document.querySelector('.look-there'), note = document.querySelector('.wildlife-note');
        if (!cue || !note) return false;
        const shown = cue.getAttribute('data-show'), hidden = note.hidden;
        try {
          note.hidden = false;
          cue.dataset.show = 'false';
          const normal = getComputedStyle(note).display !== 'none';
          cue.dataset.show = 'true';
          return normal && getComputedStyle(note).display === 'none';
        } finally {
          note.hidden = hidden;
          if (shown === null) cue.removeAttribute('data-show');
          else cue.dataset.show = shown;
        }
      });
      if (!priority) throw Error('A tablet discovery toast must yield only to an active guided direction cue');
    }
    await page.waitForTimeout(800); await state('guided-end', true);
    await page.evaluate(() => oceanTour.stop());
  });
  if (errors.length) { failures.push(`${profileName}/script-errors`); console.log(`FAIL ${profileName}: script errors\n       ${errors.join('\n       ')}`); }
  await context.close();
}
try { for (const name of Object.keys(PROFILES)) if (!only || only === name) await run(name); }
finally { await browser.close(); server?.close(); await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); }
console.log(`\n${failures.length ? `${failures.length} state(s) failed` : 'All layout checks passed'} · screenshots and report.json in ${out}`);
process.exitCode = failures.length ? 1 : 0;
