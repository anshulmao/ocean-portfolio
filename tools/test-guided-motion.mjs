import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createExploration, REEF_HEART, SURFACE_START } from '../ocean-refined/exploration.js';
import { defaults } from '../ocean-refined/movement-settings.js';
import { LANDMARKS, terrainHeightAt, createReef, ARCH, RESUME_SITE } from '../ocean-refined/reef.js';
import { planGuidedRoute } from '../ocean-refined/guided-route.js';
import { distance } from '../ocean-refined/cinematic-route.js';
import * as THREE from '../ocean-refined/vendor/three.module.min.js';
import { CollisionWorld } from '../ocean-refined/collisions.js';

// Only replace the journey UI scheduler; the tour and swimming integrator below
// are the production modules. Every assertion samples the actual player body.
const journey = 'data:text/javascript,' + encodeURIComponent('export const onFrame=fn=>globalThis.tourFrame=fn; export const setQuiet=()=>{}; export const discover=()=>{}; export const say=()=>{}; export const splash=(...a)=>(globalThis.splashes??=[]).push(a);');
// Analytics is replaced by a recorder, and checked against the privacy allowlist the real module applies.
const analytics = 'data:text/javascript,' + encodeURIComponent('export const track=(event,properties)=>(globalThis.tracked??=[]).push([event,properties]);');
registerHooks({ resolve(specifier, context, next) {
  if (specifier === './journey.js' && context.parentURL?.endsWith('/guided-dive.js')) return { url: journey, shortCircuit: true };
  if (specifier === './analytics.js' && context.parentURL?.endsWith('/guided-dive.js')) return { url: analytics, shortCircuit: true };
  return next(specifier, context);
} });
class Element {
  listeners = new Map(); dataset = {}; style = { setProperty() {} }; firstChild = { textContent: '' }; parts = new Map();
  addEventListener(name, fn) { const group = this.listeners.get(name) ?? new Set(); group.add(fn); this.listeners.set(name, group); }
  removeEventListener(name, fn) { this.listeners.get(name)?.delete(fn); }
  dispatchEvent(event) { for (const fn of this.listeners.get(event.type) ?? []) fn(event); }
  children = [];
  setAttribute() {} focus() {} append(...children) { this.children.push(...children); } replaceChildren() {}
  querySelector(selector) { if (!this.parts.has(selector)) this.parts.set(selector, new Element()); return this.parts.get(selector); }
  querySelectorAll() { return []; }
}
const document = new Element(), window = new Element(), canvas = new Element();
document.body = new Element(); document.documentElement = new Element();
document.getElementById = () => null; document.querySelector = () => null;
document.createElement = () => Object.assign(new Element(), { getContext: () => ({ beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, quadraticCurveTo() {} }) });
canvas.requestPointerLock = () => {}; canvas.setPointerCapture = () => {};
let phoneViewport = false;
Object.assign(globalThis, { document, window, matchMedia: query => ({ get matches() { return query.includes('reduced-motion') || phoneViewport && query.includes('max-width'); } }),
  addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window) });
const { startTour, tourStatus, STOPS, STEPS, tourPlan } = await import('../ocean-refined/guided-dive.js');
const { flyBys, pointOf, FLYBY, SPEED, BRIEF } = await import('../ocean-refined/guided-script.js');
const { eventProperties } = await import('../ocean-refined/analytics-privacy.js');

function environment(hz, { reducedMotion = false, unavailable = false, collision = null, residents = {}, surface = false } = {}) {
  const settings = { ...defaults, pointerLock: false, idleMotion: 0 };
  const nav = createExploration(canvas, () => {}, settings);
  nav.setTerrain(terrainHeightAt);
  if (collision) nav.setCollisions(collision);
  let placed = 0, transition = false;
  const state = window.oceanDiagnostics = { ready: true, landmarksReady: true, reducedMotion, playerPosition: [0, -8, 0] };
  let atSurface = surface, clock = 0, whaleFrom = null, asked = null; const calls = [];
  if (!surface) nav.startDive();
  // Placed model viewpoints as the live app has them once the models' bounds refine them (read from oceanControls.landmarks):
  // [x, height over the seabed, z] from the charted spot. The wreck's is well north of its hull, the nautilus's just east.
  const approach = { about: [5.8, 2.8, 0], experience: [0, 2.8, 4], projects: [0, 5.4, 17.2] };
  const landmarks = LANDMARKS.map(item => { const [x, , z] = item.position, floor = terrainHeightAt(x, z), [dx, up, dz] = approach[item.id];
    return { ...item, position: [x, floor + 1.4, z], interactionPosition: [x + dx, floor + up, z + dz] }; });
  const api = window.oceanControls = {
    nav: nav.state, settings, landmarks, reef: { userData: { collisions: collision } }, getMode: () => atSurface ? 'surface' : nav.state.mode,
    frameDiver: value => calls.push(['frameDiver', value]),
    // A called-in whale shark swims its course at its own pace (user-creature-routes.js: 1.5 m/s), from `ahead` short of its closest approach.
    // The creature set may still be loading when the beat asks: here it can come only two seconds after the first ask.
    encounter: (id, course) => { asked ??= clock; if (clock < asked + 2) return false; calls.push(['encounter', id, course]); whaleFrom = { at: [...(course.from ?? state.playerPosition)], course, clock }; return true; },
    visitors: () => whaleFrom ? [whaleAt(whaleFrom, clock)] : [], startDive: options => { calls.push(['startDive', options]); nav.startDive(); atSurface = false; return true; }, getTransition: () => transition,
    guide: (...args) => nav.setGuided(...args), travelPath: (...args) => unavailable ? false : nav.travelPath(...args),
    cancelTravel: (...args) => nav.cancelTravel(...args), place: (...args) => { placed++; nav.place(...args); }, lookAt: (point, follow) => nav.lookAt(point, follow), residentAt: id => residents[id] ?? null,
    glance: (point, follow, fade) => nav.glance(point, follow, fade), pacing: scale => nav.pacing(scale), guideScooter: on => nav.guideScooter(on), tether: top => nav.tether(top), leash: (centre, radius) => nav.leash(centre, radius),
    surface: () => { calls.push(['surface']); return true; },
    // The bait ball as living-world.js places it (its home over the spire, 3.6 m across), here off home by its full wander.
    baitBall: () => [50.5, -27.8, -66, 3.6],
  };
  const samples = [];
  function tick(seconds = 1 / hz) {
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      nav.update(1 / hz, true, state.reducedMotion); clock += 1 / hz;
      state.playerPosition = nav.getPlayerPosition().toArray(); samples.push([...state.playerPosition]);
      globalThis.tourFrame(1 / hz, api, state, true);
    }
  }
  return { nav, state, landmarks, samples, tick, calls, get clock() { return clock; }, get whaleFrom() { return whaleFrom; }, set transition(value) { transition = value; }, get placed() { return placed; } };
}

// Where a whale shark on a course is, `clock` seconds on: the same line user-creatures.js begin() lays down.
function whaleAt({ at, course, clock: from }, clock) {
  const dx = Math.sin(course.angle), dz = Math.cos(course.angle), nx = dz * course.side, nz = -dx * course.side, along = -course.ahead + 1.5 * (clock - from);
  return { id: 'whale-shark', x: at[0] + nx * course.pass + dx * along, y: course.y, z: at[2] + nz * course.pass + dz * along };
}

// Through the arch (reef.js ARCH): its passage runs east to west, 8.4 m between the columns, the roof 8.25 m over the floor.
// The samples under the roof, and whether every one of them is between the columns and below the roof.
const archRoof = terrainHeightAt(ARCH.x, ARCH.z) + 8.25 - .3;
const underArch = samples => samples.filter(p => Math.abs(p[0] - ARCH.x) < 1.5 && Math.abs(p[2] - ARCH.z) < 10);
const throughArch = under => under.length > 0 && under.every(p => Math.abs(p[2] - ARCH.z) < 3.5 && p[1] < archRoof);

// Past the welcome, which waits for Continue where the dive levels out, onto the first swim.
function toTravel(env) {
  startTour(); env.tick(.5);
  assert.equal(tourStatus(), 'intro', 'the tour opens with the welcome');
  window.oceanTour.next(); env.tick(1);
  assert.equal(tourStatus(), 'travel');
}

// From the surface: only a beat while the copy starts to fade (no second of nothing after the click), the camera's move in
// on the diver, then the dive in first person; under water the title card comes before the welcome sheet.
{
  const env = environment(60, { surface: true });
  globalThis.splashes = [];
  assert.equal(startTour(), true);
  assert.equal(document.body.dataset.prelude, 'on', 'the surface copy steps aside');
  env.tick(.1);
  assert.deepEqual(env.calls, [], 'a short beat first');
  env.tick(.2);
  assert.deepEqual(env.calls, [['frameDiver', true]], 'then, within a third of a second, the camera moves in on the diver');
  env.tick(1.1);
  assert.equal(env.calls.length, 1, 'the dive waits for the move to finish');
  env.tick(.3);
  assert.deepEqual(env.calls[1], ['startDive', { capture: false, perspective: 'first' }], 'and the dive starts in first person');
  env.tick(.2);
  assert.equal(tourStatus(), 'intro');
  assert.equal(document.body.dataset.prelude, undefined, 'the surface copy is back for the dive interface');
  assert.deepEqual(globalThis.splashes, [['Guided dive', 'Welcome to the reef']], 'the title card');
  assert.deepEqual(env.calls.at(-1), ['frameDiver', false]);
  window.oceanTour.stop(); env.nav.destroy();
  console.log('PASS: the opening moves in on the diver at once and dives in first person.');
}

// A solid coral outcrop blocks the first approach. The production planner and
// CollisionWorld must take the body around it, with no endpoint-only assertions.
{
  const collision = new CollisionWorld();
  collision.addBox(new THREE.Box3(new THREE.Vector3(-23, -18, -57), new THREE.Vector3(-17, -6, -53)));
  const env = environment(60, { collision });
  toTravel(env);
  for (let frame = 0; frame < 60 * 100 && tourStatus() !== 'dwell'; frame++) env.tick();
  assert.equal(tourStatus(), 'dwell', 'collision-checked scenic detour arrives');
  assert.equal(env.placed, 0);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 1; i < env.samples.length; i++) {
    assert.ok(collision.segmentClear(a.fromArray(env.samples[i - 1]), b.fromArray(env.samples[i]), .5), 'every actual body step clears the outcrop');
    assert.ok(distance(env.samples[i - 1], env.samples[i]) < 7 / 60);
  }
  window.oceanTour.stop(); env.nav.destroy();
  console.log('PASS: real CollisionWorld outcrop is bypassed continuously.');
}

const key = code => window.dispatchEvent({ type: 'keydown', code, repeat: false, target: { closest: () => null }, preventDefault() {} });
const keyup = code => window.dispatchEvent({ type: 'keyup', code, target: { closest: () => null }, preventDefault() {} });

// The controls: the welcome lays out W A S D, up and down, C and V as key chips and asks for one at a time, ticking each as
// it is done (by what it changed, whatever the input) and moving on, while the guide drifts in toward the reef. Swimming
// about to try them holds the drift and keeps the tour within ROAM (5 m) of where they took over; letting go picks the
// drift up again. The rest come with the fly-bys that use them (the scooter across the reef shelf,
// the lamp under the arch, the camera at the whale shark), and a control already tried is not taught again. N skips the
// controls (toTravel above).
{
  const env = environment(60);
  startTour(); env.tick(.5);
  assert.equal(tourStatus(), 'intro');
  assert.equal(env.state.tour.tip, 'Try it, 1 of 4: Swim with W A S D. The guide picks up again when you let go.');
  env.tick(2);
  const drifted = [...env.state.playerPosition];
  assert.ok(env.nav.state.travelling, 'the welcome drifts in toward the reef');
  key('KeyW'); env.tick(.8); keyup('KeyW'); env.tick(.6);
  const swum = Math.hypot(env.state.playerPosition[0] - drifted[0], env.state.playerPosition[2] - drifted[2]);
  assert.ok(swum > 1.2 && swum < 5, `swum a little (${swum.toFixed(2)} m)`);
  assert.equal(tourStatus(), 'intro', 'swimming about in the welcome keeps the tour');
  assert.ok(window.oceanTour.tried.includes('swim'));
  env.tick(2.2);
  assert.ok(env.nav.state.travelling, 'and the drift picks up again once they let go');
  assert.equal(env.state.tour.tip, 'Try it, 2 of 4: Space to rise, Shift to sink.');
  key('ShiftLeft'); env.tick(1); keyup('ShiftLeft'); env.tick(.6);
  assert.ok(window.oceanTour.tried.includes('updown'), 'sinking counts as up and down');
  env.tick(1);
  assert.equal(env.state.tour.tip, 'Try it, 3 of 4: Press Q to open your dive computer.');
  document.body.dataset.computerOpen = 'true'; env.tick(.1); delete document.body.dataset.computerOpen;
  assert.equal(env.state.tour.tip, '✓ Dive computer', 'a control done is ticked'); env.tick(1.6);
  assert.equal(env.state.tour.tip, 'Try it, 4 of 4: Press V to see yourself in third person.');
  env.nav.togglePerspective(); env.tick(1.7);
  assert.equal(env.state.tour.tip, 'That’s the controls. Press N to start the tour.');
  assert.equal(tourStatus(), 'intro', 'trying the controls never hands the dive over, nor starts the tour');
  assert.deepEqual(window.oceanTour.tried.sort(), ['computer', 'swim', 'updown', 'view']);
  // Opening a site counts as F, from wherever it was opened.
  window.oceanTour.next(); env.tick(.5);
  assert.equal(tourStatus(), 'travel', 'Start leads on from wherever the visitor swam to');
  window.oceanArchive = { isOpen: true }; env.tick(.1); window.oceanArchive = { isOpen: false };
  assert.ok(window.oceanTour.tried.includes('interact'));
  // Taught where it is used: the fly-by's caption carries the control once, and drops it once tried.
  const until = (test, seconds = 400) => { for (let frame = 0; frame < 60 * seconds && !test(); frame++) { env.tick(); if (!test() && tourStatus() === 'dwell') window.oceanTour.next(); } assert.ok(test(), JSON.stringify(env.state.tour)); };
  // The scooter: across the reef shelf the swim all but stops and waits for the visitor to try it (up to 7 s). Holding E is
  // trying it, and the fly-by goes on.
  until(() => env.state.tour.sight === 'scooter'); env.tick(2);
  assert.equal(env.state.tour.flyTip, 'Hold E for your scooter: the guide speeds up with you.');
  assert.ok(env.nav.state.velocity.length() < 1, `the swim waits (${env.nav.state.velocity.length().toFixed(2)} m/s)`);
  assert.ok(!env.nav.state.guideScooter, 'the guide does not run it while it waits for the visitor');
  key('KeyE'); env.tick(.6); keyup('KeyE'); env.tick(.1);
  assert.equal(env.state.tour.flyTip, '', 'gone once used');
  assert.equal(document.body.dataset.tourCheer, 'scooter', 'and ticked in the caption, its deck key flashing');
  env.tick(1.6); assert.equal(document.body.dataset.tourCheer, undefined, 'for a moment');
  assert.equal(tourStatus(), 'travel', 'the scooter speeds the guide, it does not take over');
  env.tick(2.5);
  assert.notEqual(env.state.tour.sight, 'scooter', 'and once tried, the fly-by goes on');
  // The lamp under the arch, the camera as the whale shark passes; the computer at the nautilus was tried in the welcome.
  until(() => env.state.tour.sight === 'brain-coral');
  assert.equal(env.state.tour.flyTip, '', 'the guide keeps free-dive tools out of the way');
  window.dispatchEvent({ type: 'oceanbloom' });
  assert.ok(window.oceanTour.tried.includes('pulse'), 'a light pulse tried unprompted still counts');
  until(() => env.state.tour.sight === 'compass');
  assert.match(env.state.tour.flyTip, /Collect/);
  env.tick(1);
  key('KeyP'); env.tick(1);
  assert.equal(env.state.tour.sight, 'compass', 'pausing preserves the collectible cue');
  assert.ok(env.state.tour.paused);
  key('KeyP'); env.tick(.5);
  assert.equal(env.state.tour.sight, 'compass', 'resuming keeps the pickup opportunity');
  window.dispatchEvent({ type: 'oceanfind', detail: { id: 'compass' } });
  assert.ok(window.oceanTour.tried.includes('collect'));
  assert.equal(env.state.tour.flyTip, '');
  until(() => env.state.tour.sight === 'nursery');
  assert.equal(env.state.tour.flyTip, '');
  until(() => env.state.tour.sight === 'tower');
  assert.equal(env.state.tour.flyTip, '');
  until(() => env.state.tour.sight === 'arch');
  assert.equal(env.state.tour.flyTip, 'It’s dark under the arch. Press H for your lamp.');
  until(() => env.state.tour.key === 'experience' && tourStatus() === 'dwell');
  assert.equal(env.state.tour.tip, '', 'the computer was tried in the welcome');
  until(() => env.state.tour.sight === 'whale-shark');
  assert.equal(env.state.tour.flyTip, 'Press V for first person, then C for a photo.');
  env.nav.togglePerspective(); env.tick(.1);
  assert.equal(env.state.tour.flyTip, 'Press C to take a photo.');
  window.oceanExpedition = { photos: 1 }; env.tick(.1);
  assert.equal(env.state.tour.flyTip, '', 'a tried control is not taught again');
  window.oceanTour.stop(); env.nav.destroy(); delete window.oceanExpedition; delete window.oceanArchive;
  console.log('PASS: the welcome asks for each control in turn and ticks it; the guide shows the scooter; tips come with their fly-bys, once.');
}

// In the welcome the visitor may swim anywhere and stays on the tour: only Skip (or Start) leaves it.
{
  const env = environment(60);
  startTour(); env.tick(.5);
  const from = [...env.state.playerPosition];
  key('KeyW'); env.tick(8); keyup('KeyW'); env.tick(.5);
  const swum = Math.hypot(...env.state.playerPosition.map((v, i) => v - from[i]));
  assert.equal(tourStatus(), 'intro', 'swimming far keeps the welcome');
  assert.ok(swum > 15, `swum well away (${swum.toFixed(1)} m)`);
  window.oceanTour.next(); env.tick(.5);
  assert.equal(tourStatus(), 'travel', 'and Skip leads on from wherever they are');
  window.oceanTour.stop(); env.nav.destroy();
  console.log(`PASS: the welcome lets the visitor swim anywhere (${swum.toFixed(0)} m) and stays on the tour.`);
}

// Start waits for the tour's animals: while the creature set loads it says so, then leads on as soon as it is in.
{
  const env = environment(60);
  startTour(); env.tick(.5);
  env.state.optionalModels = 'loading';
  window.oceanTour.next(); env.tick(1);
  assert.equal(tourStatus(), 'intro', 'Start waits for the animals');
  assert.equal(env.state.tour.tip, 'Getting the reef ready…');
  env.state.optionalModels = 'settled'; env.tick(.5);
  assert.equal(tourStatus(), 'travel', 'and leads on once they are in');
  window.oceanTour.stop(); env.nav.destroy();
  const slow = environment(60);
  startTour(); slow.tick(.5);
  slow.state.optionalModels = 'loading';
  window.oceanTour.next();
  for (let frame = 0; frame < 60 * 25 && tourStatus() === 'intro'; frame++) slow.tick();
  assert.equal(tourStatus(), 'travel', 'never longer than ASSETS_WAIT');
  assert.ok(slow.clock < 4.5, `led on after ${slow.clock.toFixed(1)} s`);
  window.oceanTour.stop(); slow.nav.destroy();
  console.log('PASS: Start waits for the creature set, at most 3 s.');
}

// Build the production procedural reef and its collision geometry. Only the
// decorative canvas texture is stubbed; navigation uses the real solid reef.
const reefCollision = createReef({ economy: true }).userData.collisions;
// The wreck as the live app places it, masts and sails included, and the sentinel barracuda's beat (user-creature-routes.js:
// an oval 7 x 4.5 m round the wreck's live position plus [9, 7, 4]): the nearest a point comes to either.
// The trawler (landmark-builds.js buildFishingBoat) as built, rigging included: its bounds.
const WRECK = { min: [12, -28.5, -50.1], max: [29, -17.1, -30] };
// The barracuda's beat off the wreck's bow: the charted wreck plus [-12, 8, -14], an oval 7 x 4.5 m.
const beat = p => { let nearest = Infinity; for (let k = 0; k < 64; k++) { const a = k / 64 * Math.PI * 2; nearest = Math.min(nearest, Math.hypot(p[0] - 6 - Math.cos(a) * 7, p[1] + 15, p[2] + 53 - Math.sin(a) * 4.5)); } return nearest; };
function baitBallTurn(env, previousYaw) {
  if (env.state.tour.sight !== 'bait-ball') return 0;
  const delta = env.nav.state.yaw - previousYaw;
  return Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
}
for (const hz of [30, 60, 120]) {
  // The nurse shark sleeps on the sand by the coral nursery in the app; a stand-in spot near it.
  const sleeper = [-6, terrainHeightAt(-6, 9.5) + .45, 9.5];
  const env = environment(hz, { collision: reefCollision, residents: { sleeper } });
  env.transition = true;
  assert.equal(startTour(), true);
  env.tick(1);
  assert.equal(tourStatus(), 'starting', 'entry animation cannot overwrite the route');
  env.transition = false; env.state.landmarksReady = false; env.tick(.5);
  assert.equal(tourStatus(), 'starting', 'wait for final landmark viewpoints');
  env.state.landmarksReady = true; env.tick(.1);
  assert.equal(tourStatus(), 'intro');
  assert.equal(window.oceanTour.welcome !== null, true, 'At a glance carries the welcome while the tour is on');
  // How far the look sweeps across the reef, side to side.
  const yaw0 = env.nav.state.yaw; let low = 0, high = 0;
  for (let t = 0; t < 12; t += .25) { env.tick(.25); const turned = Math.atan2(Math.sin(env.nav.state.yaw - yaw0), Math.cos(env.nav.state.yaw - yaw0)); low = Math.min(low, turned); high = Math.max(high, turned); }
  const swing = high - low;
  assert.equal(tourStatus(), 'intro', 'the welcome has no automatic advance');
  assert.ok(swing > .8, `the welcome looks around the reef (${swing.toFixed(2)} rad)`);
  window.oceanTour.next();
  let totalDistance = 0, maxStep = 0, moving = 0, worstBack = 0; const heldBack = { captioned: false, leaked: false, during: false };
  // Round the wreck, with no caption up, her card and the sheet offer Read it on the way in (guided-dive.js nearing).
  const nearRead = new Set();
  const aimAt = point => { const at = env.state.playerPosition, s = env.nav.state, aim = [-Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), -Math.cos(s.yaw) * Math.cos(s.pitch)];
    const to = point.map((v, k) => v - at[k]); return Math.acos(Math.max(-1, Math.min(1, aim.reduce((sum, v, k) => sum + v * to[k], 0) / Math.hypot(...to)))); };
  for (let i = 1; i < STEPS.length; i++) {
    const step = STEPS[i], before = env.samples.length, shown = new Map();
    assert.equal(tourStatus(), 'travel', `${step.key}: swims there`);
    let calm = 0, crossingTurn = 0;
    for (let frame = 0; frame < hz * 160 && tourStatus() === 'travel'; frame++) {
      const beforeYaw = env.nav.state.yaw;
      env.tick();
      crossingTurn += baitBallTurn(env, beforeYaw);
      if (window.oceanTour.nearSite) nearRead.add(`${window.oceanTour.nearSite}:${env.state.tour.sight ?? ''}`);
      // Between fly-bys, once the view has had time to come round (a calm turn's 3.5 s, and a little), it never looks back
      // over the diver's shoulder: no further round than abeam of the way the swim is going (a subject still close by is
      // held until the swim leaves it abeam, guided-dive.js NEAR_HOLD, and let go before a turn away from it).
      calm = env.state.tour.sight ? 0 : calm + 1;
      if (calm > hz * 4.5 && env.samples.length > before + hz) {
        const a = env.samples.at(-Math.round(hz / 2)), b = env.samples.at(-1), way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        if (Math.hypot(...way) > .3) { const ahead = b.map((v, k) => v + way[k] * 10); worstBack = Math.max(worstBack, aimAt(ahead)); }
      }
      // The called-in whale shark is left to the tour until its caption is up: the look-there marker (big-life.js) does not
      // point it out first.
      { const shown = env.state.tour.sight === 'whale-shark';
        if (shown) heldBack.captioned = true;
        if (env.whaleFrom && !heldBack.captioned && !window.oceanTour.reserved('whale-shark')) heldBack.leaked = true;
        if (shown && window.oceanTour.reserved('whale-shark')) heldBack.during = true; }
      // Each fly-by: how long it lasts, how slow the swim gets and how near the view comes to its subject.
      const key = env.state.tour.sight; if (!key) continue;
      const sight = flyBys(step).find(item => item.key === key), record = shown.get(key) ?? { frames: 0, slowest: Infinity, nearest: Infinity, scooter: 0 };
      record.frames++; shown.set(key, record);
      if (record.frames > hz * 1.5) record.slowest = Math.min(record.slowest, env.nav.state.velocity.length());
      if (record.frames > hz * 1.5) record.scooter = Math.max(record.scooter, env.nav.state.scooter);
      const subject = sight.look?.visitor ? (env.whaleFrom && [whaleAt(env.whaleFrom, env.clock)].map(w => [w.x, w.y, w.z])[0]) : sight.look?.resident === 'sleeper' ? sleeper : sight.look?.resident ? sight.look.near : sight.look?.bait ? [50.5, -27.8, -66] : sight.look;
      if (subject && record.frames > hz * 2.5) record.nearest = Math.min(record.nearest, aimAt(subject));
      // The cathedral is seen from its open side, which faces the wreck (hero-formations.js: open = atan2(-11, -30)).
      if (key === 'cathedral') { const [x, , z] = env.state.playerPosition, off = Math.atan2(z + 28, x - 48) - Math.atan2(-11, -30);
        record.side = Math.max(record.side ?? 0, Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))); }
    }
    const leg = env.samples.slice(before);
    moving += leg.length / hz;
    assert.equal(tourStatus(), { stop: 'dwell', end: 'done' }[step.kind], `${step.key} arrived at ${hz} Hz: ${JSON.stringify(env.state.tour)}`);
    const target = env.state.tour.goal;
    assert.ok(distance(env.state.playerPosition, target) < 1.6, `${step.key}: arrival reflects the body position`);
    assert.ok(leg.length > hz, 'the swim lasts across many frames');
    // Every fly-by on the leg shows once, for its hold, and turns the view to its subject while the swim carries on.
    assert.deepEqual([...shown.keys()], flyBys(step).map(item => item.key), `${step.key}: every fly-by, in order`);
    for (const sight of flyBys(step)) {
      // A fly-by waits up to 7 s for a control to be tried, and one for a passing animal up to 8 s for the animal (ABSENT).
      const record = shown.get(sight.key), hold = (sight.hold ?? FLYBY) + (sight.wait ? 7 : 0) + (sight.look?.visitor ? 8 : 0);
      // Its hold, or cut short once the next is in reach: never under BRIEF.
      assert.ok(record.frames / hz > BRIEF - .05 && record.frames / hz < hold + .1, `${sight.key}: lasts up to ${hold} s (${(record.frames / hz).toFixed(2)})`);
      if (sight.look && record.frames / hz > 3.5) assert.ok(record.nearest < .2, `${sight.key}: the view turns to it (${record.nearest.toFixed(3)} rad off at nearest)`);
      if (!sight.scooter) assert.ok(record.slowest < SPEED * (sight.slow ?? .5) + .4, `${sight.key}: the swim slows (${record.slowest.toFixed(2)} m/s)`);
      assert.equal(record.scooter > .5, Boolean(sight.scooter), `${sight.key}: the scooter runs only where the guide shows it`);
      if (sight.key === 'cathedral') assert.ok(record.side < .8, `the cathedral is seen from its open front (up to ${(record.side * 180 / Math.PI).toFixed(0)}° off it)`);
    }
    // The leg to the nautilus goes straight through the middle of the bait ball where it has wandered to, not past its edge,
    // and swims through the arch itself, under its roof.
    if (step.key === 'experience') {
      assert.ok(crossingTurn < .45, `no automatic look back in the bait ball (${crossingTurn.toFixed(2)} rad total)`);
      const middle = Math.min(...leg.map(p => distance(p, [50.5, -27.8, -66])));
      assert.ok(middle < 1.5, `straight through the bait ball (${middle.toFixed(2)} m from its middle)`);
      const under = underArch(leg);
      assert.ok(throughArch(under), `through the arch, under its roof (${JSON.stringify(under[0])})`);
    }
    // A stop is come in to on the line from its subject: the last stretch heads at it, with no swing round to face it.
    if (step.kind === 'stop') {
      const tail = leg.slice(-Math.round(hz * 2.5)), [a, b] = [tail[0], tail.at(-1)], subject = env.landmarks.find(item => item.id === step.landmark).position;
      const heading = Math.atan2(b[0] - a[0], b[2] - a[2]), facing = Math.atan2(subject[0] - b[0], subject[2] - b[2]);
      const off = Math.abs(Math.atan2(Math.sin(heading - facing), Math.cos(heading - facing)));
      assert.ok(off < .5, `${step.key}: comes in facing it (${off.toFixed(2)} rad off over the last 2.5 s)`);
    }
    // The tour ends up the descent line beside the wreck, a few metres from the résumé's slate, below the safety stop and
    // facing it; the swim there goes over the top of the wreck.
    if (step.key === 'descent-line') {
      const at = env.state.playerPosition, slate = RESUME_SITE.position, off = distance(at, slate);
      assert.ok(off > 4 && off < 9 && at[1] < -9, `beside the descent line's slate (${off.toFixed(1)} m off, at ${at[1].toFixed(1)})`);
      const tail = leg.slice(-Math.round(hz * 2)), heading = Math.atan2(tail.at(-1)[0] - tail[0][0], tail.at(-1)[2] - tail[0][2]), facing = Math.atan2(slate[0] - at[0], slate[2] - at[2]);
      assert.ok(Math.abs(Math.atan2(Math.sin(heading - facing), Math.cos(heading - facing))) < .6, 'and comes in facing it');
    }
    if (step.key === 'about') {
      const compass = [-20, terrainHeightAt(-20,-10) + .5, -10];
      const seconds = leg.filter(p => distance(p, compass) < 3.4).length / hz;
      assert.ok(seconds >= 4, `compass in collecting range for ${seconds.toFixed(1)} s`);
      assert.equal(window.oceanTour.tried.includes('collect'), false, 'proximity is not collection');
    }
    // No leg swims through the wreck (its masts and sails have no collision volume) or crowds the barracuda off it.
    const wreck = Math.min(...leg.map(p => Math.hypot(...[0, 1, 2].map(k => Math.max(WRECK.min[k] - p[k], 0, p[k] - WRECK.max[k]))))), cuda = Math.min(...leg.map(beat));
    assert.ok(wreck > 2 && cuda > 8, `${step.key}: clear of the wreck (${wreck.toFixed(1)} m) and the barracuda's beat (${cuda.toFixed(1)} m)`);
    for (let j = 1; j < leg.length; j++) { const d = distance(leg[j - 1], leg[j]); maxStep = Math.max(maxStep, d); totalDistance += d; }
    if (step.kind === 'stop') {
      assert.equal(window.oceanTour.opens(step.landmark), step.opens ?? null, `${step.key}: Read it opens ${step.opens ?? 'its own section'}`);
      const settled = env.state.playerPosition; env.tick(8);
      assert.equal(tourStatus(), 'dwell', 'reading has no automatic advance');
      assert.ok(distance(settled, env.state.playerPosition) < 1.7, 'the diver settles at the stop');
      window.oceanTour.next();
    }
  }
  assert.equal(tourStatus(), 'done', 'the tour ends at the descent line');
  // The whale shark is called in on the way back up, on a course that stays over open water (SPEC D4): along its whole
  // line across the reef the seabed is deep, and it swims clear of it (user-creature-routes.js: 3.5 m, its clearance).
  const called = env.calls.filter(call => call[0] === 'encounter');
  assert.deepEqual(called.map(call => call[1]), ['whale-shark'], 'one guaranteed whale shark, even when it was not ready at first');
  assert.ok(nearRead.has('projects:wreck-circle'), `the wreck may be read while the swim goes round her (${[...nearRead].join(' ')})`);
  assert.ok(heldBack.captioned && !heldBack.leaked && !heldBack.during, `the marker leaves the whale shark to the caption (${JSON.stringify(heldBack)})`);
  // A little above, not overhead: from the drift at the lip of the nautilus's ledge its line rises no steeper than 35°, and
  // it lies out to sea (lower z), over the deep water beyond the drop-off, not in against the slope.
  { const { course, at } = env.whaleFrom, rise = course.y - at[1]; assert.ok(rise > 4 && rise / course.pass < Math.tan(Math.PI * 35 / 180), `the whale shark passes a little above (${rise} m up, ${course.pass} m out)`);
    const lineZ = at[2] - Math.sin(course.angle) * course.side * course.pass; assert.ok(lineZ < at[2] - 12, `out over the deep water (its line at z ${lineZ.toFixed(1)})`); }
  for (let x = -62; x <= 62; x += 2) {
    const { course, at } = env.whaleFrom, along = (x - at[0]) / Math.sin(course.angle), z = at[2] - Math.sin(course.angle) * course.side * course.pass + Math.cos(course.angle) * along;
    assert.ok(terrainHeightAt(x, z) < -38 && course.y - terrainHeightAt(x, z) > 2.5, `open water under the whale shark at x ${x} (seabed ${terrainHeightAt(x, z).toFixed(1)})`);
  }
  assert.equal(env.placed, 0, 'full-motion tour never places the player, even when OS reduced motion is enabled');
  assert.ok(maxStep < 7 / hz, `bounded continuous body steps (${maxStep})`);
  assert.ok(totalDistance > 250, `the player crossed the whole reef (${totalDistance})`);
  // Roughly four minutes of motion. The welcome drift and reading stay at the visitor's pace.
  assert.ok(moving > 210 && moving < 260, `a full dive's pace (${moving.toFixed(0)} s of motion)`);
  const plan = tourPlan();
  assert.ok(Math.abs(plan.seconds - moving) < 40, `the planner's estimate is close (${plan.seconds.toFixed(0)} s planned)`);
  // Swimming about at the ending keeps the tour, and the visitor within ROAM (18 m) of the line, however long they swim.
  { const line = RESUME_SITE.position; key('KeyW'); env.tick(10); keyup('KeyW'); env.tick(1);
    const off = Math.hypot(env.state.playerPosition[0] - line[0], env.state.playerPosition[2] - line[2]);
    assert.equal(tourStatus(), 'done', 'swimming about at the ending keeps the tour');
    assert.ok(off < 19, `and within the ring round the line (${off.toFixed(1)} m)`); }
  window.oceanTour.stop('Tour ended.', 'explore');
  assert.equal(window.oceanTour.welcome, null, 'the welcome is only for the tour');
  env.nav.destroy();
  assert.ok(worstBack < 1.75, `between fly-bys the view keeps to the way ahead (${worstBack.toFixed(2)} rad off at worst)`);
  console.log(`PASS: ${hz} Hz, ${STEPS.length - 1} real swims, ${STEPS.flatMap(flyBys).length} fly-bys, ${totalDistance.toFixed(1)} m, ${moving.toFixed(0)} s of motion, maximum step ${maxStep.toFixed(3)} m.`);
}

// A rejected path holds the player rather than triggering the old timed cut.
{
  const env = environment(60);
  toTravel(env);
  key('KeyP'); env.tick(2);
  assert.equal(env.state.tour.paused, true);
  const hold = [...env.state.playerPosition]; env.tick(2);
  assert.ok(distance(hold, env.state.playerPosition) < .01, 'Pause holds after the existing velocity eases out');
  key('KeyP'); env.tick(1);
  assert.equal(env.state.tour.paused, false);
  assert.ok(distance(hold, env.state.playerPosition) > 1, 'Resume restarts the swim from the body position');
  key('KeyW'); env.tick(.2);
  assert.equal(tourStatus(), 'free', 'deliberate movement takes back the controls');
  assert.equal(env.placed, 0);
  window.oceanTour.stop(); env.nav.destroy();
}
{
  const env = environment(60, { unavailable: true });
  startTour(); env.tick(.5); window.oceanTour.next(); env.tick(1); const held = [...env.state.playerPosition]; env.tick(9);
  assert.equal(tourStatus(), 'travel'); assert.equal(env.state.tour.routeIssue, true);
  assert.equal(env.state.tour.paused, true); assert.equal(env.placed, 0);
  assert.ok(distance(env.state.playerPosition, held) < .01, 'the diver holds where the route was refused');
  // An explicit Skip remains available for an unreachable route.
  window.oceanTour.next(); env.tick(1);
  assert.equal(tourStatus(), 'dwell'); assert.equal(env.placed, 1);
  window.oceanTour.stop(); env.nav.destroy();
}
{
  const env = environment(60, { reducedMotion: true });
  startTour(); env.tick(.5); window.oceanTour.next(); env.tick(1);
  assert.equal(tourStatus(), 'dwell'); assert.equal(env.placed, 1, 'effective reduced motion uses the deliberate fade');
  window.oceanTour.stop(); env.nav.destroy();
}
{
  const env = environment(60);
  startTour(); env.tick(.1); window.oceanTour.next(); env.tick(.1); window.oceanTour.next();
  key('KeyW'); env.tick(1);
  assert.equal(tourStatus(), 'free', 'manual takeover also cancels an explicit skip fade');
  assert.equal(env.placed, 0, 'the pending placement cannot overrule manual control');
  window.oceanTour.stop(); env.nav.destroy();
}
// Free look: under the guide the visitor's look is theirs and the course is the guide's.
{
  const run = looking => {
    const env = environment(60);
    toTravel(env);
    assert.equal(env.nav.state.freeLook, true, 'the tour guides with free look');
    let turned = 0;
    for (let frame = 0; frame < 60 * 100 && tourStatus() !== 'dwell'; frame++) {
      if (looking && frame % 20 === 0) window.oceanInput.aim(frame % 40 ? 160 : -90, frame % 60 ? 25 : -40);
      env.tick();
      if (looking) turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(env.nav.state.yaw - env.nav.state.bodyYaw), Math.cos(env.nav.state.yaw - env.nav.state.bodyYaw))));
    }
    assert.equal(tourStatus(), 'dwell', `the swim arrives ${looking ? 'while the visitor looks around' : 'untouched'}`);
    return { env, samples: env.samples.slice(), turned };
  };
  const still = run(false); window.oceanTour.stop(); still.env.nav.destroy();
  const looked = run(true);
  assert.equal(looked.env.nav.state.inputs, 0, 'looking never hands the dive over');
  assert.ok(looked.turned > .5, `the view really turned away from the body (${looked.turned.toFixed(2)} rad)`);
  assert.equal(looked.samples.length, still.samples.length, 'looking does not change how long the swim takes');
  const drift = Math.max(...looked.samples.map((p, i) => distance(p, still.samples[i])));
  assert.ok(drift < 1e-6, `looking does not change the course (${drift})`);
  // At the stop the guide's look comes back to the subject once the visitor has let go for LOOK_HOLD.
  const env = looked.env;
  window.oceanInput.aim(400, 0); env.tick(.2);
  const away = env.nav.state.yaw; env.tick(1);
  assert.ok(Math.abs(env.nav.state.yaw - away) < .05, 'the visitor\'s look holds for a moment');
  // The hold, then an eased sweep back of up to PAN_MAX seconds.
  env.tick(8.5);
  const subject = env.landmarks.find(item => item.id === STOPS[0].landmark).position, at = env.state.playerPosition;
  const facing = Math.atan2(-(subject[0] - at[0]), -(subject[2] - at[2]));
  assert.ok(Math.abs(Math.atan2(Math.sin(env.nav.state.yaw - facing), Math.cos(env.nav.state.yaw - facing))) < .15, 'then the view drifts back to the subject');
  // The arrow keys look; a swim key takes over and the body turns back onto the view.
  window.oceanTour.next(); env.tick(1.5);
  assert.equal(tourStatus(), 'travel');
  key('ArrowLeft'); env.tick(.6); keyup('ArrowLeft');
  assert.equal(tourStatus(), 'travel', 'an arrow key only looks');
  key('KeyD'); env.tick(.2); keyup('KeyD');
  assert.equal(tourStatus(), 'free', 'a swim key takes over');
  assert.equal(env.nav.state.freeLook, false);
  env.tick(3);
  assert.ok(Math.abs(Math.atan2(Math.sin(env.nav.state.yaw - env.nav.state.bodyYaw), Math.cos(env.nav.state.yaw - env.nav.state.bodyYaw))) < .02, 'the body settles back onto the view');
  window.oceanTour.stop(); env.nav.destroy();
  // On a phone, a drag on the water only looks and the thumb-stick takes over.
  const phone = environment(60);
  toTravel(phone);
  for (let i = 0; i < 10; i++) { window.oceanInput.aim(30, 6); phone.tick(.05); }
  assert.equal(tourStatus(), 'travel', 'a drag on the water only looks');
  window.oceanInput.axis(0, 1); phone.tick(.2); window.oceanInput.axis(0, 0);
  assert.equal(tourStatus(), 'free', 'the thumb-stick takes over');
  window.oceanTour.stop(); phone.nav.destroy();
  console.log(`PASS: free look turned the view ${looked.turned.toFixed(2)} rad with no change to the guided course; hold, drift back, arrows and takeover.`);
}
// A guided pan eases in and out: it starts slowly, is fastest about midway and comes slowly to rest.
{
  const env = environment(120);
  toTravel(env);
  for (let frame = 0; frame < 120 * 100 && tourStatus() !== 'dwell'; frame++) env.tick();
  env.tick(6);
  const at = env.state.playerPosition, start = env.nav.state.yaw, side = start + Math.PI / 2;
  window.oceanControls.lookAt([at[0] - Math.sin(side) * 10, at[1], at[2] - Math.cos(side) * 10]);
  const rates = []; let last = start;
  for (let i = 0; i < 120 * 6; i++) { env.tick(1 / 120); const yaw = env.nav.state.yaw; rates.push(Math.abs(Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last))) * 120); last = yaw; }
  const moving = rates.findLastIndex(rate => rate > 1e-3) + 1, peak = Math.max(...rates), at10 = rates[Math.round(moving * .1)], at90 = rates[Math.round(moving * .9)];
  const peakAt = rates.indexOf(peak) / moving;
  assert.ok(moving / 120 > 2.5 && moving / 120 < 5.6, `a quarter turn takes a few seconds (${(moving / 120).toFixed(2)} s)`);
  assert.ok(at10 < peak * .4 && at90 < peak * .4, `slow at both ends (${at10.toFixed(2)}, ${at90.toFixed(2)} of ${peak.toFixed(2)} rad/s)`);
  assert.ok(peakAt > .35 && peakAt < .65, `fastest about midway (${peakAt.toFixed(2)})`);
  const final = Math.atan2(Math.sin(env.nav.state.yaw - side), Math.cos(env.nav.state.yaw - side));
  assert.ok(Math.abs(final) < .02, 'and it arrives on the subject');
  window.oceanTour.stop(); env.nav.destroy();
  console.log(`PASS: eased pan, ${(moving / 120).toFixed(1)} s for a quarter turn, fastest at ${Math.round(peakAt * 100)}%.`);
}
// Reduced motion: every leg is a fade, the camera never pans by itself and there are no fly-bys (the whale shark among
// them: big-life.js still brings a big animal by on every dive), and the tour still runs start to finish on Continue
// alone. The analytics funnel records each step and how the tour ended, in fields the privacy allowlist keeps.
{
  globalThis.tracked = [];
  const env = environment(60, { reducedMotion: true });
  let looked = 0, glanced = 0; const lookAt = window.oceanControls.lookAt, glance = window.oceanControls.glance;
  window.oceanControls.lookAt = (...args) => { looked++; return lookAt(...args); };
  window.oceanControls.glance = (point, ...args) => { if (point) glanced++; return glance(point, ...args); };
  startTour(); env.tick(.5);
  for (let i = 0; i < 200 && tourStatus() !== 'done'; i++) { env.tick(.5); assert.equal(env.state.tour.sight, null, 'no fly-bys'); if (tourStatus() !== 'done') window.oceanTour.next(); }
  assert.equal(tourStatus(), 'done', 'the whole tour on Continue alone');
  assert.equal(env.placed, STEPS.length - 1, 'every leg is a fade');
  assert.equal(looked + glanced, 0, 'no pans or glances of its own');
  assert.ok(!env.calls.some(call => call[0] === 'encounter'), 'the tour calls no animal in');
  window.oceanTour.stop('The reef is yours.', 'explore');
  const steps = tracked.filter(([event]) => event === 'tour_step').map(([, p]) => p.index);
  assert.deepEqual(steps, STEPS.map((step, i) => i), 'a tour_step for every step, in order');
  assert.deepEqual(tracked[0], ['tour_started', { from: 'underwater', tour_version: 12 }]);
  assert.deepEqual(tracked.at(-1), ['tour_ended', { step: 'descent-line', index: STEPS.length - 1, how: 'explore', tour_version: 12 }]);
  for (const [event, properties] of tracked) assert.deepEqual(eventProperties(event, properties), properties, `${event} passes the privacy allowlist whole`);
  env.nav.destroy();
  console.log(`PASS: reduced motion runs the tour on fades with no pans; ${tracked.length} analytics events, all allowed.`);
}

// The look-there marker: on screen it rings the animal; behind or off to the side it points the short way round.
{
  const { pointAt } = await import('../ocean-refined/look-indicator.js');
  Object.assign(globalThis, { innerWidth: 1280, innerHeight: 800 });
  const camera = new THREE.PerspectiveCamera(60, 1.6, .1, 500); camera.position.set(0, -20, 0); camera.lookAt(0, -20, -10); camera.updateMatrixWorld(true);
  assert.equal(pointAt(camera, [2, -18, -30], 'Whale shark · above'), true, 'ahead: on screen');
  assert.equal(pointAt(camera, [0, -20, 30], 'Whale shark'), false, 'behind: an arrow at the edge');
  assert.equal(pointAt(camera, [40, -20, -2], 'Whale shark'), false, 'far to the side: an arrow at the edge');
  assert.equal(pointAt(camera, null), false, 'and it hides');
  console.log('PASS: the look-there marker rings what is in view and points the way to what is not.');
}
// The actual planned open-water body route bows across the view, and an
// impenetrable collision world never yields a successful route.
const bow = planGuidedRoute([0, -10, 0], [30, -10, 0], { floor: () => -30, clear: () => true });
assert.ok(Math.max(...bow.map(point => Math.abs(point[2]))) > 3, 'a visible gentle curve');
assert.deepEqual(planGuidedRoute([0, -10, 0], [30, -10, 0], { floor: () => -30, clear: () => false }), []);
// A scenic route with one waypoint walled in keeps the rest: the stretches round it are planned on their own and the
// waypoint is left out, rather than the whole route falling back to a straight line.
{
  const wall = new CollisionWorld();
  wall.addBox(new THREE.Box3(new THREE.Vector3(18, -14, -4), new THREE.Vector3(22, -6, 4)));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), clear = (p, q) => wall.segmentClear(a.fromArray(p), b.fromArray(q), .85);
  const route = planGuidedRoute([0, -10, 0], [40, -10, 0], { via: [[10, -10, 12], [20, -10, 0], [30, -10, -12]], floor: () => -30, clear });
  const near = point => Math.min(...route.map(p => distance(p, point)));
  assert.ok(route.length && distance(route.at(-1), [40, -10, 0]) < .01, 'still reaches the goal');
  assert.ok(near([10, -10, 12]) < .5 && near([30, -10, -12]) < .5, `through the reachable waypoints (${near([10, -10, 12]).toFixed(2)}, ${near([30, -10, -12]).toFixed(2)})`);
  for (let i = 1; i < route.length; i++) assert.ok(clear(route[i - 1], route[i]), 'every stretch clear of the wall');
}
console.log('PASS: rejected routes hold, explicit Skip and reduced motion fade, scenic curve checked, a walled-in waypoint is left out.');

// On a phone the computer and the view are in the menu, not on the deck: the welcome asks only for the stick and rising and
// sinking, and no later beat teaches either of the two.
{
  document.documentElement.dataset.input = 'touch';
  const env = environment(60);
  startTour(); env.tick(.5);
  assert.equal(env.state.tour.tip, 'Try it, 1 of 2: Swim with the stick. The guide picks up again when you let go.');
  window.oceanTour.next(); env.tick(.5);
  for (let i = 0; i < 60 * 400 && !(env.state.tour.key === 'experience' && tourStatus() === 'dwell'); i++) { env.tick(); if (tourStatus() === 'dwell') window.oceanTour.next(); }
  assert.equal(env.state.tour.tip, '', 'no computer tip at the nautilus on a phone');
  window.oceanTour.stop(); env.nav.destroy(); delete document.documentElement.dataset.input;
  console.log('PASS: on a phone the welcome asks for what the deck has, and the menu-only controls are not taught.');
}

// In the welcome, rising stops 3.5 m under the surface: it cannot carry the visitor out of it and up to the surface.
// Leaving the welcome lets the ceiling go.
{
  const env = environment(60);
  startTour(); env.tick(.5);
  const from = env.state.playerPosition[1];
  key('Space'); env.tick(6); keyup('Space'); env.tick(1);
  const rose = env.state.playerPosition[1] - from, top = env.state.playerPosition[1];
  assert.equal(tourStatus(), 'intro', 'still in the welcome');
  assert.ok(top > -4.3 && top < -3.2, `rose to the welcome's ceiling and no further (${top.toFixed(2)} m)`);
  window.oceanTour.next(); env.tick(.5); window.oceanTour.stop();
  key('Space'); env.tick(3); keyup('Space'); env.tick(.5);
  assert.ok(env.state.playerPosition[1] > top + 1, 'with the tour over, rising is the visitor’s own again');
  env.nav.destroy();
  console.log(`PASS: the welcome holds rising at ${top.toFixed(1)} m; the ceiling goes with it.`);
}

// Under way, the visitor's own look holds for a moment once they let go, then the view eases back onto where the guide is
// looking: slowly away, fastest midway, slowly onto it, not a snap or a chase. It ends where a visitor who never looked
// would be looking.
{
  const run = looking => {
    const env = environment(120); toTravel(env);
    // A calm stretch: the swim away from the wreck, back to the descent line, where the guide's own view is on the way ahead
    // (no fly-by on the leg, a look round 12 s off), once the swim has turned onto its course.
    for (let i = 0; i < 400 && !(tourStatus() === 'dwell' && env.state.tour.key === 'projects'); i++) { window.oceanTour.next(); env.tick(.5); }
    window.oceanTour.next();
    env.tick(1.5);
    if (looking) window.oceanInput.aim(500, 0);
    env.tick(.1);
    const away = env.nav.state.yaw; env.tick(1.2);
    const held = Math.abs(env.nav.state.yaw - away), rates = []; let last = env.nav.state.yaw;
    for (let i = 0; i < 120 * 4.5; i++) { env.tick(1 / 120); const yaw = env.nav.state.yaw; rates.push(Math.abs(Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last))) * 120); last = yaw; }
    const yaw = env.nav.state.yaw; window.oceanTour.stop(); env.nav.destroy();
    return { held, rates, yaw };
  };
  const looked = run(true), still = run(false);
  assert.ok(looked.held < .02, 'the visitor’s look holds while they may still be using it');
  const { rates } = looked, moving = rates.findLastIndex(rate => rate > .05) + 1, peak = Math.max(...rates.slice(0, moving)), peakAt = rates.indexOf(peak) / moving;
  assert.ok(rates[2] < peak * .4, `it eases away (${rates[2].toFixed(2)} of ${peak.toFixed(2)} rad/s)`);
  assert.ok(peakAt > .2 && peakAt < .8, `fastest partway through the turn back (${peakAt.toFixed(2)})`);
  const off = Math.abs(Math.atan2(Math.sin(looked.yaw - still.yaw), Math.cos(looked.yaw - still.yaw)));
  assert.ok(off < .1, `and it ends where the guide is looking (${off.toFixed(3)} rad off)`);
  console.log(`PASS: under way, the view holds, then eases back in ${(moving / 120).toFixed(1)} s, fastest at ${Math.round(peakAt * 100)}%.`);
}

// From one fly-by's subject to the next the view makes one eased pan: it turns one way only (no swing back to the way ahead
// and out again), slowly away, fastest partway, slowly onto the new subject.
{
  const env = environment(120);
  toTravel(env); env.tick(1);
  const at = env.state.playerPosition, ahead = env.nav.state.yaw, side = ahead + 1.2;
  const point = yaw => [at[0] - Math.sin(yaw) * 20, at[1], at[2] - Math.cos(yaw) * 20];
  window.oceanControls.glance(point(ahead - .6)); env.tick(3);
  // Sample long enough to see both ends of the slower sweep.
  const yaws = []; window.oceanControls.glance(point(side));
  for (let i = 0; i < 120 * 6; i++) { env.tick(1 / 120); yaws.push(env.nav.state.yaw); }
  const steps = yaws.slice(1).map((v, i) => Math.atan2(Math.sin(v - yaws[i]), Math.cos(v - yaws[i])));
  const turning = Math.sign(steps.reduce((sum, v) => sum + v, 0)), back = steps.filter(v => Math.sign(v) === -turning && Math.abs(v) > 2e-3).length;
  const moving = steps.findLastIndex(v => Math.abs(v) * 120 > .05) + 1, rates = steps.slice(0, moving).map(Math.abs), peak = Math.max(...rates);
  assert.equal(back, 0, 'it turns one way only');
  assert.ok(rates[3] < peak * .4 && rates.indexOf(peak) / moving > .2 && rates.indexOf(peak) / moving < .8, `eased in and out (fastest at ${(rates.indexOf(peak) / moving).toFixed(2)})`);
  window.oceanTour.stop(); env.nav.destroy();
  console.log(`PASS: from one fly-by's subject to the next, one eased pan, one way (${(moving / 120).toFixed(1)} s).`);
}
// At a site the visitor may swim about it while the tour waits: within the ring round it (ROAM, 18 m), the tour still at
// the site, Read it still there; Continue leads on from wherever they are.
{
  const env = environment(60);
  toTravel(env);
  for (let i = 0; i < 400 && !(tourStatus() === 'dwell' && env.state.tour.key === 'about'); i++) { window.oceanTour.next(); env.tick(.5); }
  const helmet = env.landmarks.find(item => item.id === 'about').position;
  key('KeyW'); env.tick(12); keyup('KeyW'); key('KeyA'); env.tick(4); keyup('KeyA'); env.tick(1);
  const off = Math.hypot(env.state.playerPosition[0] - helmet[0], env.state.playerPosition[2] - helmet[2]);
  assert.equal(tourStatus(), 'dwell', 'swimming about at a site keeps the tour there');
  assert.equal(window.oceanTour.opens('about'), 'about', 'and Read it still opens the site');
  assert.ok(off < 19, `within the ring round the site (${off.toFixed(1)} m from the helmet)`);
  window.oceanTour.next(); env.tick(1);
  assert.equal(tourStatus(), 'travel', 'Continue leads on from there');
  for (let i = 0; i < 60 * 160 && tourStatus() === 'travel'; i++) env.tick();
  assert.equal(tourStatus(), 'dwell', 'and arrives at the next site');
  window.oceanTour.stop(); env.nav.destroy();
  console.log(`PASS: at a site the visitor swims about within ${off.toFixed(1)} m of it and the tour waits.`);
}
// The ending: N surfaces, as its Surface button does.
{
  globalThis.tracked = [];
  const env = environment(60, { reducedMotion: true });
  startTour(); env.tick(.5);
  for (let i = 0; i < 200 && tourStatus() !== 'done'; i++) { env.tick(.5); if (tourStatus() !== 'done') window.oceanTour.next(); }
  key('KeyN'); env.tick(.1);
  assert.equal(tourStatus(), 'off');
  assert.ok(env.calls.some(call => call[0] === 'surface'), 'the ascent home begins');
  assert.equal(tracked.at(-1)[1].how, 'surface');
  env.nav.destroy();
  console.log('PASS: N at the ending surfaces.');
}

// A leg replanned partway (a stall's detour, Resume after Pause, or Rejoin after a takeover) keeps the scenic waypoints
// still ahead. It used to drop them, so a stall going over the cliff edge below the wreck sent the swim in a straight
// line over the arch's roof.
for (const interruption of ['stall', 'pause', 'takeover']) {
  const env = environment(60, { collision: reefCollision, residents: { sleeper: [-17, terrainHeightAt(-17, -19) + .45, -19] } });
  toTravel(env);
  // Skip ahead with Continue to the helmet, then let the leg through the arch to the nautilus swim.
  for (let i = 0; i < 400 && !(tourStatus() === 'dwell' && env.state.tour.key === 'about'); i++) { window.oceanTour.next(); env.tick(.5); }
  assert.equal(env.state.tour.key, 'about', 'reached the helmet by Continue');
  window.oceanTour.next(); env.tick(.1);
  assert.equal(env.state.tour.key, 'experience');
  const before = env.samples.length;
  // On the way down the deep slope to the arch, past the bait ball, the swim is interrupted.
  for (let i = 0; i < 60 * 160 && env.state.playerPosition[1] > -36; i++) env.tick();
  if (interruption === 'stall') env.nav.cancelTravel();
  else if (interruption === 'pause') { key('KeyP'); env.tick(1); key('KeyP'); }
  else { key('KeyW'); env.tick(.3); keyup('KeyW'); env.tick(1); assert.equal(tourStatus(), 'free'); key('KeyG'); env.tick(.1); }
  for (let i = 0; i < 60 * 100 && tourStatus() === 'travel'; i++) env.tick();
  assert.equal(tourStatus(), 'dwell', `the nautilus reached after a ${interruption}`);
  if (interruption === 'stall') assert.equal(env.state.tour.detours, 1, 'the stall was recovered by a detour');
  const under = underArch(env.samples.slice(before));
  assert.ok(throughArch(under), `still through the arch after a ${interruption} (${JSON.stringify(under[0])})`);
  window.oceanTour.stop(); env.nav.destroy();
}
console.log('PASS: a stall, a pause or a takeover and rejoin partway keeps the swim through the arch.');

// Going under: whatever the surface faced (the sun, at another time of day), the dive turns to the heart of the reef.
{
  const env = environment(60, { surface: true });
  for (const surfaceYaw of [0, Math.PI / 2, Math.PI]) {
    env.nav.frameSky(surfaceYaw); env.nav.startDive();
    const forward = [-Math.sin(env.nav.state.yaw), -Math.cos(env.nav.state.yaw)], to = [REEF_HEART[0] - SURFACE_START[0], REEF_HEART[1] - SURFACE_START[1]];
    const off = Math.acos((forward[0] * to[0] + forward[1] * to[1]) / Math.hypot(...to));
    assert.ok(off < .02, `facing ${surfaceYaw.toFixed(2)} at the surface, the dive faces the reef (${off.toFixed(3)} rad off)`);
  }
  env.nav.destroy();
}
console.log('PASS: going under faces the reef, whatever the surface faced.');

// F at a site opens it, though the stop's viewpoint stands beyond the landmark's own reach (the helmet's is 7 m off):
// the tour opens it as Read it does. Under way, F opens nothing.
{
  const env = environment(60, { residents: { sleeper: [-17, terrainHeightAt(-17, -19) + .45, -19] } });
  const opened = []; window.oceanArchive = { isOpen: false, open: id => opened.push(id) };
  toTravel(env);
  key('KeyF'); assert.deepEqual(opened, [], 'F under way opens nothing');
  for (let i = 0; i < 400 && !(tourStatus() === 'dwell' && env.state.tour.key === 'about'); i++) { window.oceanTour.next(); env.tick(.5); }
  const about = STEPS.find(step => step.key === 'about');
  key('KeyF'); assert.deepEqual(opened, [about.opens ?? about.landmark], 'F at the helmet opens About, as Read it does');
  window.oceanTour.stop(); env.nav.destroy(); delete window.oceanArchive;
}
console.log('PASS: F at a site opens it from the stop’s viewpoint.');

// Orcas passing abeam, 60 m off, on a calm stretch (the climb up the slope towards the wreck, once the whale shark has gone by):
// the view waits until it has been still a while (QUIET, 6 s), turns to them calmly and stays on them, and once they have
// gone eases back to the way ahead.
{
  const env = environment(60); toTravel(env);
  for (let i = 0; i < 400 && !(tourStatus() === 'dwell' && env.state.tour.key === 'experience'); i++) { window.oceanTour.next(); env.tick(.5); }
  window.oceanTour.next(); env.tick(.5);
  for (let i = 0; i < 60 * 40 && env.state.tour.sight !== 'whale-shark'; i++) env.tick();
  for (let i = 0; i < 60 * 40 && env.state.tour.sight === 'whale-shark'; i++) env.tick();
  env.tick(.2);
  const aim = () => { const s = env.nav.state; return [-Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), -Math.cos(s.yaw) * Math.cos(s.pitch)]; };
  const angle = (u, v) => Math.acos(Math.max(-1, Math.min(1, u.reduce((sum, x, k) => sum + x * v[k], 0) / (Math.hypot(...u) * Math.hypot(...v)))));
  const way = () => { const a = env.samples.at(-30), b = env.samples.at(-1); return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };
  const w = way(), flat = Math.hypot(w[0], w[2]), at = env.state.playerPosition;
  const orcas = { id: 'orcas', x: at[0] - w[2] / flat * 60, y: at[1] + 5, z: at[2] + w[0] / flat * 60 };
  const toOrcas = () => { const p = env.state.playerPosition; return angle(aim(), [orcas.x - p[0], orcas.y - p[1], orcas.z - p[2]]); };
  window.oceanControls.visitors = () => [orcas];
  env.tick(2); assert.ok(toOrcas() > .9, `not straight after the view last turned (${toOrcas().toFixed(2)} rad off them)`);
  env.tick(7); assert.ok(toOrcas() < .3, `then turned to, calmly (${toOrcas().toFixed(2)} rad off them)`);
  window.oceanControls.visitors = () => [];
  env.tick(4.2); assert.ok(angle(aim(), way()) < .45, `and once gone, back to the way ahead (${angle(aim(), way()).toFixed(2)} rad off it)`);
  assert.equal(env.state.tour.sight, null, 'on the calm climb still, short of the wreck');
  window.oceanTour.stop(); env.nav.destroy();
}
console.log('PASS: passing orcas are turned to calmly, after a quiet spell, then let go.');

// On the swim in to the helmet the view turns one way at a time: from one subject to the next, never out to a subject, back
// to the way ahead and out again (the round 8 complaint: "left and right and left and right"). A reversal is the view
// turning against its last steady turn; the course's own bends account for a few. Counted once the view has settled on the
// course (SETTLE s): here the welcome is skipped at once, so the leg sets off from where the dive came down, well short of
// where the welcome's drift leaves the diver, and the first seconds swing onto the course from there.
{
  const env = environment(60); toTravel(env);
  const SETTLE = 6;
  let last = env.nav.state.yaw, dir = 0, reversals = 0, run = 0;
  for (let i = 0; i < 60 * 200 && tourStatus() === 'travel'; i++) {
    env.tick(); const yaw = env.nav.state.yaw, rate = i < 60 * SETTLE ? 0 : Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last)) * 60; last = yaw;
    const d = Math.abs(rate) > .12 ? Math.sign(rate) : 0;
    if (d) { run++; if (run > 20 && d !== dir) { if (dir) reversals++; dir = d; } } else run = 0;
  }
  assert.equal(tourStatus(), 'dwell', 'reached the helmet');
  assert.ok(reversals <= 4, `the view turns one way at a time on the way in (${reversals} reversals)`);
  window.oceanTour.stop(); env.nav.destroy();
  console.log(`PASS: on the way to the helmet the view turns one way at a time (${reversals} reversals).`);
}

{
  phoneViewport = true;
  const env = environment(30, { collision: reefCollision });
  assert.ok(startTour());
  env.tick(1);
  const route = window.oceanTour.STEPS;
  for (const step of route.slice(1)) {
    window.oceanTour.next();
    const visited = new Set();
    let crossingTurn = 0;
    for (let frame = 0; frame < 30 * 220 && tourStatus() === 'travel'; frame++) {
      const beforeYaw = env.nav.state.yaw;
      env.tick();
      crossingTurn += baitBallTurn(env, beforeYaw);
      if (env.state.tour.sight) visited.add(env.state.tour.sight);
    }
    assert.equal(tourStatus(), step.kind === 'end' ? 'done' : 'dwell', step.key);
    assert.deepEqual([...visited], flyBys(step).map(item => item.key), step.key + ': every phone fly-by');
    assert.ok(crossingTurn < .45, 'phone view holds its heading through the bait ball');
    assert.ok(!visited.has('wreck-circle'));
  }
  window.oceanTour.stop();
  env.nav.destroy();
  console.log('PASS: phone route visits every fly-by and stops at the wreck and slate.');
}

// A shorter read follows the same real stops. It must not bypass the swim
// controls from the island, place the diver after exit or persist into a replay.
{
  const env = environment(60);
  document.body.dataset.roaming = 'true';
  assert.equal(startTour(), false);
  delete document.body.dataset.roaming;
  assert.ok(startTour()); env.tick(1);
  env.state.optionalModels = 'loading';
  window.oceanTour.quick(); env.tick(.5);
  assert.equal(env.state.tour.key, 'about');
  assert.equal(tourStatus(), 'dwell');
  window.oceanTour.next(); env.tick(.5);
  assert.equal(env.state.tour.key, 'experience');
  assert.equal(tourStatus(), 'dwell');
  window.oceanTour.jump(4); env.tick(.5);
  assert.equal(tourStatus(), 'done');
  key('KeyJ'); env.tick(.5);
  assert.equal(env.state.tour.key, 'projects');
  window.oceanTour.back(); env.tick(.5);
  assert.equal(env.state.tour.key, 'experience');
  const before = env.placed;
  window.oceanTour.jump(4); window.oceanTour.stop(); env.tick(1);
  assert.equal(before, env.placed, 'no cut after exit');
  assert.ok(startTour()); env.tick(.5);
  assert.equal(env.state.tour.stopsOnly, false, 'a fresh tour defaults to swimming');
  window.oceanTour.stop(); env.nav.destroy();
  console.log('PASS: island guard, stops only, chapter jumps, Back, cancellation and replay.');
}

// A scripted whale-shark shot cannot be interrupted by another passing animal
// or by the whale swimming behind the diver. Keep the complete authored shot
// even while both are visible. The visitor's movement can still take over.
{
  const env = environment(60); toTravel(env);
  for (let i = 0; i < 400 && !(tourStatus() === 'dwell' && env.state.tour.key === 'experience'); i++) { window.oceanTour.next(); env.tick(.5); }
  window.oceanTour.next();
  for (let frame = 0; frame < 60 * 90 && env.state.tour.sight !== 'whale-shark'; frame++) env.tick();
  assert.equal(env.state.tour.sight, 'whale-shark');
  const targets = [], glance = window.oceanControls.glance;
  window.oceanControls.glance = (point, ...args) => { targets.push(point && [...point]); glance(point, ...args); };
  // Put the passing whale behind the moving body and an incidental pod ahead.
  const whale = () => {
    const p = env.state.playerPosition, velocity = env.nav.state.velocity.clone().normalize();
    return { id:'whale-shark', x:p[0]-velocity.x*25, y:p[1]-velocity.y*25, z:p[2]-velocity.z*25 };
  };
  window.oceanControls.visitors = () => [
    {id:'orcas',x:55,y:-30,z:-70}, whale(), {id:'dolphins',x:40,y:-25,z:-85},
  ];
  const shot = window.oceanTour.STEPS.flatMap(step => flyBys(step)).find(beat => beat.key === 'whale-shark');
  env.tick(shot.hold - .5);
  assert.equal(env.state.tour.sight, 'whale-shark', 'scripted shot keeps the camera for its full hold');
  assert.ok(targets.length > 400 && targets.every(point => point && point[1] !== -30 && point[1] !== -25), 'only the scripted subject is followed');
  env.tick(.7);
  assert.notEqual(env.state.tour.sight, 'whale-shark', 'the exclusive shot releases after its hold');
  window.oceanTour.stop(); env.nav.destroy();
}
console.log('PASS: scripted whale-shark shot keeps priority for its full hold, then releases.');

// Remember an interrupted attempt, skip the lesson on the next explicit tour,
// and keep a discoverable replay. Neither a page visit nor elapsed time starts
// a tour, and a denied storage API must never prevent the guide from running.
{
  const values = new Map();
  const storageDescriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:{getItem:key=>values.get(key) ?? null,setItem:(key,value)=>values.set(key,value)}});
  let env = environment(60);
  assert.equal(values.size, 0);
  assert.equal(tourStatus(), 'off');
  startTour(); env.tick(.5);
  assert.match(env.state.tour.tip, /Try it/);
  assert.equal(values.get('ocean-guided-controls-attempted-v1'), '1');
  window.oceanTour.stop(); env.nav.destroy();
  env = environment(60); startTour(); env.tick(5);
  assert.equal(tourStatus(), 'intro', 'a returning visitor still chooses Continue');
  assert.equal(env.state.tour.tip, '', 'returning visitor is not taught controls again');
  const card = document.body.children.find(child => child.className?.includes('tour-card'));
  assert.equal(card.querySelector('.tour-title').textContent, 'Welcome back to the reef');
  assert.equal(card.querySelector('[data-tour="next"]').firstChild.textContent, 'Start the tour ');
  card.dispatchEvent({type:'click',target:{closest:()=>({dataset:{tour:'tutorial'}})}});
  assert.match(env.state.tour.tip, /Try it, 1 of 4/);
  key('KeyN'); env.tick(1);
  assert.equal(tourStatus(), 'travel', 'keyboard Skip still leaves an explicitly replayed lesson');
  window.oceanTour.stop(); env.nav.destroy();
  globalThis.localStorage = {getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  env = environment(60); assert.equal(startTour(), true); env.tick(.5);
  assert.equal(tourStatus(), 'intro');
  window.oceanTour.stop(); env.nav.destroy(); if(storageDescriptor)Object.defineProperty(globalThis,'localStorage',storageDescriptor);else delete globalThis.localStorage;
}
console.log('PASS: interrupted tutorial attempts persist, repeats skip teaching, replay and blocked storage work.');
