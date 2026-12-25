import * as THREE from './vendor/three.module.min.js';
import { LANDMARKS, terrainHeightAt } from './reef.js';
import { onFrame, setQuiet, discover, say, splash } from './journey.js';
import { planGuidedRoute } from './guided-route.js';
import { STEPS as DESKTOP_STEPS, PHONE_STEPS, SPEED, FLYBY, REACH, SLOW, BRIEF, WELCOME, flyBys, pointOf } from './guided-script.js';
import { track } from './analytics.js';

// The guided dive runs the steps in guided-script.js. Each leg is a scripted route, not a camera path: it hands
// waypoints to the same autopilot the atlas uses, so the diver still collides and still routes over terrain. The
// visitor keeps the view (free look: the mouse, a drag, the arrow keys and a look stick only look), and any input
// that swims takes the controls straight back.
export let STEPS = DESKTOP_STEPS;
// The portfolio sites among the steps: the tour's three stories.
export const STOPS = STEPS.filter(step => step.kind === 'stop');
// Analytics (only with consent; analytics-privacy.js declares what is kept): which step, by its key and number.
// tour_version: the shape of the tour, so a funnel never mixes one round's steps with another's (4: three stops and the
// long way up to the shallows; 5: the same three stops, ending in open water above the wreck; 6: in from open water over
// the far side of the reef, the treasure before the wreck; 7: from out over the treasure, the cathedral from its front;
// 8: Experience in the treasure and Projects in the wreck, so the step keys swap places, and a direct leg to the cathedral;
// 9: the scooter first, out to the right of the anchor past the barracuda, the whipray and the brain coral; 10: the moray's
// side of the brain coral, a pause at the coral nursery, the helmet face on, the bait ball and the arch on the way down, the
// whale shark on the way up, and the end at the descent line, so the ending's key changes; 11: the whale shark out over the
// deep water as the swim leaves the nautilus, and the descent line moved beside the wreck, reached over the top of it).
// 12: selectable chapters, stops-only playback and a real keepsake on the approach to the helmet.
const VERSION = 12;
const note = (event, extra = {}) => track(event, { step: STEPS[index].key, index, tour_version: VERSION, ...extra });
const ARRIVE_RADIUS = 1.6, PAN_BEAT = 3, INTRO_BEAT = 4.5, HOLD_SIGNAL = '#8ff4ff';
// The opening from the surface (SPEC step 0): a held beat while the surface copy fades, the camera eases in on the diver
// (world.js frameDiver), and the dive starts in first person. Underwater, the title card shows before the welcome sheet.
// REVEAL outlasts the title card (announce.js holds a short one about 2.5 s, then fades), so the two never overlap.
// The opening from the surface: the camera starts in on the diver at once (PRELUDE_HOLD, a beat for the hero to start
// fading) and the dive starts as that move ends (world.js PRELUDE, 1.4 s). It used to hold a full second first, which read
// as the button doing nothing.
const PRELUDE_HOLD = .2, PRELUDE_DIVE = 1.6, REVEAL = 3.2;
// The controls the tour teaches (SPEC: teaching schedule). The welcome asks for PRIMER one at a time, ticks each as it is
// done and moves to the next; N skips them all and starts the tour. A later beat names its `teach` control once, and not at
// all if it has been tried. Use is read from what changed (the lamp, the view, the scooter, the computer, a photo, the
// records), so a key, a touch button and a gamepad all count. Each `try` (the welcome) and `tip` (a beat) is [keyboard, touch].
const CONTROLS = {
  computer: { key: 'Q', name: 'Dive computer', touch: 'Computer', try: ['Press Q to open your dive computer.', 'Tap the computer button.'],
    tip: ['Press Q to check your depth on your dive computer.', 'Tap Dive computer to check your depth.'] },
  interact: { key: 'F', name: 'Open a site', touch: 'Open it' },
  pulse: { key: 'B', name: 'Light pulse', touch: 'Light pulse',
    tip: ['Press B to send a pulse across the sand.', 'Tap the light pulse button to see what glows.'] },
  collect: { key: 'F', name: 'Compass saved', touch: 'Compass saved',
    tip: ['Press F when Collect appears.', 'Tap Collect as we pass.'] },
  finds: { key: 'I', name: 'Reef finds', touch: 'Reef finds',
    tip: ['Press I for your finds and clues to the rest.', 'Tap the diamond to see your finds and clues.'] },
  chart: { key: 'M', name: 'Reef map', touch: 'Reef map',
    tip: ['Hold M for a look at the whole reef.', 'Tap the map’s arrows to see the whole reef.'] },
  // Swimming and rising or sinking are noticed by the diver moving under the visitor's own control (notice()).
  swim: { key: 'W A S D', name: 'Swim', touch: 'Stick: swim', try: ['Swim with W A S D. The guide picks up again when you let go.', 'Swim with the stick. The guide picks up again when you let go.'] },
  updown: { key: 'Space · Shift', name: 'Up and down', touch: 'Rise and sink', try: ['Space to rise, Shift to sink.', 'Use the rise and sink buttons.'] },
  scooter: { key: 'E', name: 'Scooter', touch: 'Scooter (hold)', try: ['Hold E to spin up your scooter.', 'Hold the scooter button.'],
    tip: ['Hold E for your scooter: the guide speeds up with you.', 'Hold ⚡ for your scooter: the guide speeds up with you.'] },
  lamp: { key: 'H', name: 'Flashlight', touch: 'Lamp', try: ['Press H to switch your flashlight.', 'Tap the lamp button.'],
    tip: ['It’s dark under the arch. Press H for your lamp.', 'It’s dark under the arch. Tap the lamp button.'] },
  view: { key: 'V', name: 'Third person view', touch: 'View', try: ['Press V to see yourself in third person.', 'Tap the view button.'],
    tip: ['Press V to see yourself against the reef.', 'Tap the view button to see yourself against the reef.'] },
  photo: { key: 'C', name: 'Photo', touch: 'Camera',
    tip: ['Press C to take a photo.', 'Tap the camera for a photo.'] },
};
// F is not among them: there is nothing to open where the welcome is read; it is taught at the helmet, where there is.
// The rest are taught by the fly-bys that use them: the guide runs the scooter across the reef shelf, the lamp comes in under
// the arch and the camera as the whale shark passes; the computer at the nautilus, the deepest stop, and the view at the end.
// On a phone the computer and the view live in the menu, not on the deck, so the welcome asks only for what the deck has and
// no later beat teaches them there (DESK).
const PRIMER = { keys: ['swim', 'updown', 'computer', 'view'], touch: ['swim', 'updown'] }, DESK = new Set(['computer', 'view']);
const CHEER = 1.5, MOVED = 1.2;
// An interrupted lesson still counts as attempted; replay stays explicit.
const TUTORIAL_KEY = 'ocean-guided-controls-attempted-v1';
let tutorial = true;
function tutorialAttempted() { try { return localStorage.getItem(TUTORIAL_KEY) === '1'; } catch { return false; } }
function rememberTutorial() { try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch { /* The tour also works without storage. */ } }
// CEILING: in the welcome the visitor may swim anywhere, up and down included, but no higher than this (world y), so rising
// cannot carry them out of the tour and up to the surface. Only choosing a route leaves the welcome.
const CEILING = -3.5;
// The welcome's drift toward the reef (m/s), and how long (s) after the visitor lets go of the swim it picks up again.
const DRIFT = .9, RESUME = 2.5;
let idle = 0;
// ROAM: how far (m, across the seabed) the visitor may swim from a site while the tour waits there; wandering: they have.
const ROAM = 18; let wandering = false;
function roamAround() {
  const step = STEPS[index], centre = step.landmark ? resolveAt(step, true) : step.site === 'resume' ? controls()?.models?.landmarks?.find(item => item.id === 'resume')?.position ?? step.at : step.at;
  controls()?.leash?.(centre, ROAM); controls()?.tether?.(CEILING); controls()?.lookAt?.(null);
}
// Big animals passing while the tour swims: the view turns to one coming within its SPOT range (m; the look-there marker's,
// big-life.js, a little inside it) that is no fly-by's subject, and stays on it SPOT_HOLD s, and not to the same one again
// within SPOT_AGAIN s.
const SPOT = { whale: 100, orcas: 80, 'whale-shark': 60, dolphins: 40 }, SPOT_HOLD = 9, SPOT_AGAIN = 45;
// The guide's own looks between fly-bys are calm ones (round 8, the owner's notes: no quick pans in a row, the camera
// independent of the swim):
// - CALM_FADE: how long such a look takes to come round, and back (s; a fly-by's takes 2.4).
// - QUIET: none starts within this many seconds of the view last being turned.
// - Looking round: after CALM s on the course, a look out at the reef, the open water or a fish passing, LOOK_FAR m off and
//   LOOK_OUT rad to one side of the way ahead, fixed where it is (it does not swing with the swim), for LOOK_FOR s.
// - BEHIND: off the way the swim is going by more than this (rad), a subject is behind the diver. ABEAM: a subject held
//   between two fly-bys is let go once it is this far round (just past the diver's side).
const CALM_FADE = 3.5, QUIET = 6, CALM = 12, LOOK_OUT = .6, LOOK_FAR = 32, LOOK_FOR = 5.5, BEHIND = 1.8, ABEAM = 1.65;
// The tour waits up to ASSETS_WAIT seconds at Start for the creature set (the nurse shark, the whale shark) to be in.
const ASSETS_WAIT = 3;
const motionMedia = matchMedia('(prefers-reduced-motion: reduce)'), coarse = matchMedia('(pointer: coarse)');
// The phone layout of the layout contract (tokens.css): there the card is a bottom sheet and the copy is the short one.
const compact = matchMedia('(max-width:599px),(pointer:coarse)');
// Short copy on a tablet does not change its scenic swim.
const phone = matchMedia('(max-width:599px),(pointer:coarse) and (max-height:499px)');
// Kept here rather than imported from journey.js, which the unit tests replace with a stub.
const touch = () => document.documentElement.dataset.input === 'touch' || (!document.documentElement.dataset.input && coarse.matches);
// The in-app motion choice is the effective preference, including a full-motion
// override on a device whose operating system asks for reduced motion.
const reduced = () => window.oceanDiagnostics?.reducedMotion ?? motionMedia.matches;
const card = document.createElement('section'), fade = document.createElement('div');
// The route strip doubles as a chapter picker. Its outline traces the descent
// and ascent, in the same order as the four reading sections.
const chapters = DESKTOP_STEPS.slice(1);
const stations = chapters.map((step, i) => {
  const y = Math.abs((step.view ?? step.at)[1]) * .6 + 2;
  return { x: (i + .5) * 100 / chapters.length, y, ...step };
});
const routeLine = stations.map(({ x, y }) => x + ',' + y).join(' ');
card.className = 'tour-card holo holo--reading'; card.setAttribute('aria-label', 'Guided dive'); card.dataset.show = 'false'; card.dataset.sheet = 'collapsed'; card.inert = true;
card.innerHTML = `
  <div class="tour-progress" aria-hidden="true"><i></i></div>
  <button type="button" class="tour-head" data-tour="toggle" aria-expanded="false">
    <span class="holo-label tour-kicker"></span><span class="holo-value tour-count"></span><i class="tour-chevron" aria-hidden="true"></i>
  </button>
  <h2 class="tour-title"></h2>
  <div class="tour-body">
    <p class="tour-lines" aria-live="polite"></p>
    <nav class="tour-stations" aria-label="Jump to a portfolio stop">
      <svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><polyline points="${routeLine}"/></svg>
      ${stations.map((step,i) => `<button type="button" data-tour="jump" data-chapter="${i+1}"
        style="--pin:${step.signal};--level:${step.y}px" aria-label="Jump to ${step.chapter}">${step.chapter}</button>`).join('')}
    </nav>
    <ul class="tour-keys" aria-label="Controls to try" hidden></ul>
    <p class="tour-teach" hidden></p>
  </div>
  <p class="tour-pace"></p>
  <footer>
    <button type="button" data-tour="back">Back <kbd>J</kbd></button>
    <button type="button" data-tour="pause">Pause <kbd>P</kbd></button>
    <button type="button" data-tour="read">Open it <kbd>F</kbd></button>
    <button type="button" data-tour="next">Next <kbd>N</kbd></button>
    <button type="button" data-tour="quick">Stops only</button>
    <button type="button" data-tour="tutorial">Try the controls again</button>
    <button type="button" data-tour="rejoin">Rejoin <kbd>G</kbd></button>
    <button type="button" data-tour="contact">Contact</button>
    <button type="button" data-tour="surface">Surface <kbd>N</kbd></button>
    <button type="button" data-tour="explore">Keep exploring</button>
    <button type="button" data-tour="exit">Exit tour</button>
  </footer>`;
fade.className = 'tour-fade'; fade.setAttribute('aria-hidden', 'true');
// A fly-by's caption: a title and a line over the water, no card. On a phone it sits under the depth chip, clear of the
// subject and the controls; the sheet itself stays folded while the tour swims.
const caption = document.createElement('div');
caption.className = 'tour-caption'; caption.dataset.show = 'false'; caption.setAttribute('role', 'status');
caption.innerHTML = '<b></b><span></span><small hidden></small>';
document.body.append(fade, caption, card);
const part = name => card.querySelector(name), bar = part('.tour-progress i');
// open: the visitor’s own choice for this step (null follows the tour).
let open = null, shownFor = '', stopsOnly = false;
const instant = () => reduced() || stopsOnly;
const places = [...card.querySelectorAll('[data-chapter]')];
const guideMenu = document.createElement('button');
guideMenu.type = 'button';
guideMenu.textContent = 'Dive guide';
guideMenu.hidden = true;
document.querySelector('#settings-quick')?.append(guideMenu);
guideMenu.addEventListener('click', () => {
  window.oceanHud?.setMenu(false);
  open = true;
  paint();
  part('.tour-head').focus();
});

// status: off · starting (waiting for the dive) · intro (the welcome) · travel (a leg, fly-bys and all) · dwell (a portfolio
// site; waits for Continue) · free (visitor has the controls) · done (the ending)
let status = 'off', index = 0, arrived = -1, legTime = 0, paused = false, inputs = 0;
let legLength = 0, legProgress = 0, legBase = 0;
// How many courses the tour has set (a leg, a detour, Resume, the welcome's drift), so what follows its path knows a new one.
let course = 0;
let best = Infinity, stall = 0, settle = 0, waited = 0, cut = null, cutTime = 0, barShown = -1;
let detours = 0, routeIssue = false, panIndex = 0, panTime = 0, prelude = -1, reveal = 0;
// Seconds since the tour's title card went up, or -1: it goes up as the camera goes under, not once the dive settles.
let titled = -1;
// The leg's fly-bys: those ahead in order, the one under way (and for how long), and the keys done, so a replanned leg
// never shows one twice. cued: the fly-bys whose animal has been called in.
const sights = [], passed = new Set(), cued = new Set(); let sight = null, sightTime = 0;
// spotted: the big animal the view has turned to between fly-bys, and for how long; spottedAt: when each was last turned to.
let spotted = null, spottedFor = 0, tourTime = 0; const spottedAt = new Map();
// heading: the way the swim is going, smoothed from the diver's own steps (lastAt). calmFor: time on the course with nothing
// to look at; looking: time left on a look round, at lookPoint (or the fish lookFish).
// turnedAt: when the guide last turned the view (tourTime). lookKind: what the next look round is at.
const heading = new THREE.Vector3(0, 0, -1), lastAt = new THREE.Vector3(), stepped = new THREE.Vector3();
let hasLast = false, calmFor = 0, looking = 0, lookPoint = null, lookFish = null, lookKind = 0, turnedAt = -Infinity;
// held: the subject the view stays on between two fly-bys (HOLD_GAP), let go once the swim leaves it behind.
let held = null;
// A fly-by that teaches a control waits up to WAIT s for the visitor to try it, the swim at HUSH of its cruise; holdFor: how
// long the fly-by under way lasts. HOLD_GAP: back-to-back fly-bys nearer than this (m) keep the view on a subject between them.
// NEAR_HOLD: a subject nearer than this (m) when its fly-by's time is up stays in view until the swim leaves it abeam.
const WAIT = 4.5, HUSH = .12, HOLD_GAP = 30, NEAR_HOLD = 22; let waiting = false, holdFor = 0;
// ABSENT: the longest a fly-by for a passing animal waits for it to come into sight (s); absent: how long it has waited.
const ABSENT = 2; let absent = 0;
// Where the current leg set off along its scenic waypoints, or null on a leg without them.
let scenicFrom = null;
// The leg's scenic route as swum: the step's own, with any orbit worked out where things are now, and the approach that
// brings the swim in on the line from the stop's subject, so the diver arrives facing it rather than swinging round to it.
let legVia = [];
const APPROACH = 8, LEAD = 16;
function legOf(step) {
  const items = (step.via ?? []).flatMap((item, i, all) => item.orbit ? orbitOf(item, all[i + 1]) : [item]);
  if (step.kind === 'stop' || step.approach) {
    const dx = goal[0] - look[0], dz = goal[2] - look[2], length = Math.hypot(dx, dz) || 1, distance = step.approach ?? APPROACH;
    const x = goal[0] + dx / length * distance, z = goal[2] + dz / length * distance;
    items.push([x, Math.max(goal[1] + .5, terrainHeightAt(x, z) + 2.5), z]);
  }
  return items;
}
// An orbit fly-by: round a landmark from where the last stop left the diver, the view held on its subject, turning the way
// that ends nearer what comes next. The fly-by itself starts at the first point of the turn.
function orbitOf(item, after) {
  const { around, radius, turn, rise, points = 3 } = item.orbit, centre = [0, 0, 0];
  resolve(STEPS.find(step => step.landmark === around), [0, 0, 0], centre);
  const from = scenicFrom ?? item.at, a0 = Math.atan2(from[2] - centre[2], from[0] - centre[0]), next = after ? pointOf(after) : from;
  const at = (sign, k) => { const a = a0 + sign * turn * Math.PI / 180 * k / points, x = centre[0] + Math.cos(a) * radius, z = centre[2] + Math.sin(a) * radius;
    return [x, Math.max(centre[1] + rise, terrainHeightAt(x, z) + 2.5), z]; };
  const sign = Math.hypot(...at(1, points).map((v, k) => v - next[k])) < Math.hypot(...at(-1, points).map((v, k) => v - next[k])) ? 1 : -1;
  const path = Array.from({ length: points }, (_, k) => at(sign, k + 1));
  return [{ ...item, at: path[0] }, ...path.slice(1)];
}
// cheer: the control just done where the tour was teaching it (a welcome chip, a fly-by's caption, a stop's tip), shown
// pressed and ticked for CHEER seconds before the next is asked for. tipShown: what the tip holds, so a repaint leaves the
// tick's animation running.
let cheer = null, cheerFor = 0, keysShown = '', tipShown = '';
// roaming: the visitor is swimming about in the welcome (the drift waits for them). starting: Start pressed, waiting on the assets.
let roaming = false, starting = false, introFor = 0; const start = new THREE.Vector3();
// used: the controls tried on this tour. seen: what they last read, to notice a change.
const used = new Set(); let seen = null;
const leg = [], goal = [0, 0, 0], look = [0, 0, 0], pans = [], from = new THREE.Vector3(), to = new THREE.Vector3(), here = new THREE.Vector3(), probe = new THREE.Vector3();
const controls = () => window.oceanControls;
const touring = () => status === 'intro' || status === 'travel' || status === 'dwell';

function landmarkOf(step) {
  const placed = controls()?.landmarks?.find(item => item.id === step.landmark);
  return placed && (window.oceanDiagnostics?.landmarksReady || window.oceanDiagnostics?.landmarksSettled) ? placed : null;
}
// Where a step swims to, and the subject it turns to on arrival.
function resolve(step, target = goal, subject = look) {
  if (!step.landmark) { target.splice(0, 3, ...step.at); subject.splice(0, 3, ...(Array.isArray(step.pan?.[0]) ? step.pan[0] : step.at)); return true; }
  const placed = landmarkOf(step);
  if (placed) { target.splice(0, 3, ...placed.interactionPosition); subject.splice(0, 3, ...placed.position); own(step, target, subject); lift(target, subject); return true; }
  // Before the models settle, a viewpoint beside the charted position stands in.
  const [x, , z] = LANDMARKS.find(item => item.id === step.landmark).position, floor = terrainHeightAt(x, z);
  target.splice(0, 3, x + 6, floor + 5, z); subject.splice(0, 3, x, floor + 1.5, z); own(step, target, subject); lift(target, subject); return false;
}
// A stop's own viewpoint (step.view) where the model's is not the one to see it from: a point, or { behind, near, distance,
// rise } to stand squarely in front of the landmark with that resident (where it settled; near until it has) lined up behind.
function own(step, target, subject) {
  const view = step.view; if (!view) return;
  if (Array.isArray(view)) { target.splice(0, 3, ...view); return; }
  const animal = controls()?.residentAt?.(view.behind) ?? view.near, dx = subject[0] - animal[0], dz = subject[2] - animal[2], length = Math.hypot(dx, dz) || 1;
  const x = subject[0] + dx / length * view.distance, z = subject[2] + dz / length * view.distance;
  target.splice(0, 3, x, Math.max(subject[1] + view.rise, terrainHeightAt(x, z) + 2.5), z);
}
// On a phone the sheet covers the lower part of the screen at a stop, so the view aims a little below the landmark and the
// landmark sits above the middle, clear of it: about 12°, a fifth of the distance down.
function lift(target, subject) {
  if (compact.matches) subject[1] -= .1 * Math.hypot(subject[0] - target[0], subject[1] - target[1], subject[2] - target[2]);
}
function clear(a, b) {
  if (controls()?.settings?.collisionEnabled === false) return true;
  const world = controls()?.reef?.userData.collisions;
  const radius = Math.max(.85, (controls()?.settings?.collisionRadius ?? .55) + .25);
  return !world?.segmentClear || world.segmentClear(from.fromArray(a), to.fromArray(b), radius);
}
// A leg from the step before takes the step's scenic waypoints. Replanned mid-leg (a detour, or Resume after Pause), it keeps
// the ones still ahead: dropping them turned the arch's swim-through into a straight line over its roof.
function route(start, step, via = onward(step, start)) {
  leg.length = 0;
  leg.push(...planGuidedRoute(start, goal, { via: via.map(pointOf), floor: terrainHeightAt, clear,
    clearance: Math.max(1.5, controls()?.settings?.floorClearance ?? 1.5) }));
  return leg.length > 0;
}
// The scenic waypoints after the stretch of the scenic line (the leg's start, its waypoints, its goal) the diver is nearest.
// A leg that set off from anywhere but the step before has no scenic line: it swims the planner's own route.
function onward(step, at) {
  if (!scenicFrom || !legVia.length) return [];
  const line = [scenicFrom, ...legVia.map(pointOf), goal]; let nearest = Infinity, next = 0;
  for (let i = 1; i < line.length; i++) {
    from.fromArray(line[i - 1]); to.fromArray(line[i]).sub(from);
    const t = Math.max(0, Math.min(1, probe.fromArray(at).sub(from).dot(to) / Math.max(to.lengthSq(), 1e-6)));
    const d = probe.fromArray(at).distanceTo(from.addScaledVector(to, t));
    if (d < nearest) { nearest = d; next = i - 1; }
  }
  return legVia.slice(next);
}
// A foldable instrument. The site owns Open / Continue when it is on screen;
// the strip stays accessible on phones instead of disappearing into Settings.
function paint() {
  const step = STEPS[index], small = compact.matches, fingers = touch(), gone = status === 'off' || status === 'starting';
  const active = status === 'dwell' || status === 'done', intro = status === 'intro', moving = status === 'travel';
  const visible = !gone && reveal <= 0;
  const site = step.landmark ?? step.site, carded = Boolean(site && window.oceanSiteCard?.shown === site);
  if (`${status}:${index}` !== shownFor) { shownFor = `${status}:${index}`; open = null; card.scrollTop = 0; }
  const wide = open ?? (intro || routeIssue || (active && !carded));
  document.body.dataset.tour = status; card.dataset.state = status; card.dataset.show = String(visible);
  guideMenu.hidden = !(small && visible);
  card.dataset.sheet = wide ? 'expanded' : 'collapsed';
  if (visible) document.body.dataset.sheet = card.dataset.sheet; else delete document.body.dataset.sheet;
  card.inert = !visible; card.style.setProperty('--signal', status === 'free' ? HOLD_SIGNAL : step.signal ?? HOLD_SIGNAL);
  const count = index ? `${index} / ${chapters.length}` : `${chapters.length} stops`;
  const label = status === 'free' ? 'Guide on hold' : moving ? (paused ? 'Paused' : 'To') + ' · ' + step.chapter
    : intro ? (instant() ? 'Stops only' : 'Guided dive') : step.chapter ?? step.place;
  part('.tour-count').textContent = count;
  part('.tour-kicker').textContent = label;
  const head = part('.tour-head');
  head.setAttribute('aria-expanded', String(wide));
  head.setAttribute('aria-label', `${label}. ${count}. ${wide ? 'Fold the guide' : 'Show route and controls'}`);
  for (const button of places) {
    const current = index === Number(button.dataset.chapter);
    button.setAttribute('aria-current', current ? 'step' : 'false');
    button.disabled = current && active;
  }
  part('.tour-title').textContent = status === 'free' ? 'The reef is yours' : moving ? (routeIssue ? 'The way is blocked' : step.place.split(' · ')[1]) : intro && !tutorial && !instant() ? 'Welcome back to the reef' : step.title;
  const text = status === 'free' ? `Swim anywhere. ${fingers ? 'Tap Rejoin' : 'Press G'} to pick up the route.`
    : moving ? (routeIssue ? 'Resume to try a new route, or skip to this stop.'
      : paused ? 'The swim is paused. Resume here, or choose another stop.'
        : fingers ? 'Drag to look around. Move the stick to swim on your own.' : 'Look around with the mouse or arrows. Use W A S D to take over.')
    : intro && instant() ? 'Jump between stops without the swim. Open any chapter at your own pace.'
    : intro && !tutorial ? 'Your guide is ready. Continue to the reef, or try the controls again.'
    : small ? step.short ?? step.line : step.line;
  const lines = part('.tour-lines');
  if (lines.textContent !== text) lines.textContent = text;
  const tip = paintControls(step, fingers);
  const show = {
    back: index > 1 && (active || moving), pause: moving, read: readable() && !carded,
    next: touring() && !(active && carded), quick: intro && !instant(), tutorial: intro && !tutorial && !instant(), rejoin: status === 'free',
    contact: status === 'done', surface: status === 'done' && !carded,
    explore: status === 'done', exit: touring() || status === 'free'
  };
  for (const button of card.querySelectorAll('footer [data-tour]')) {
    const action = button.dataset.tour;
    const folded = ['rejoin', 'contact', 'surface', 'pause'].includes(action)
      || action === 'back' && carded && active
      || action === 'next' && (intro || moving || !carded)
      || action === 'read' && (!moving || !small);
    button.hidden = !show[action] || (!wide && !folded);
  }
  part('[data-tour="pause"]').firstChild.textContent = paused ? 'Resume ' : 'Pause ';
  part('[data-tour="pause"]').setAttribute('aria-pressed', String(paused));
  part('[data-tour="next"]').firstChild.textContent = moving ? 'Skip ' : intro ? (instant() ? 'Start ' : tutorial ? 'Swim the reef ' : 'Continue ') : 'Continue ';
  part('[data-tour="read"]').firstChild.textContent = status === 'done' ? 'Résumé ' : 'Open ';
  part('.tour-pace').textContent = status === 'dwell' && !carded ? 'Open this stop to read at your pace. Close it to return here.' : '';
  setQuiet(touring() || status === 'starting');
  showProgress();
  const flyTip = paintCaption(fingers);
  if (window.oceanDiagnostics) window.oceanDiagnostics.tour = { status, stop: index, key: step.key, kind: step.kind, arrived, paused, routeIssue, detours, tip, sight: sight?.key ?? null, flyTip, goal: [...goal], stopsOnly: instant() };
}
function showProgress() {
  const portion = (status === 'dwell' || status === 'done') ? 1 : legProgress;
  setBar(index === 0 ? 0 : (index - 1 + portion) / chapters.length);
}
// Treat real actions as learning, never infer a pickup from proximity.
function markUsed(id) {
  if (!touring() || used.has(id)) return;
  used.add(id);
  if (sight?.teach === id) { cheer = id; cheerFor = CHEER; }
  paint();
}
addEventListener('oceanbloom', () => markUsed('pulse'));
addEventListener('oceanfind', event => {
  if (event.detail?.id !== 'compass' || sight?.key !== 'compass') return;
  sight = { ...sight, title: 'Compass collected', line: 'Look for the next glint near the wreck.', look: null };
  holdFor = Math.min(holdFor, sightTime + CHEER);
  controls()?.glance(null);
  markUsed('collect');
});
// Notices a control in use by what it changed. The first reading of a tour is only a baseline.
function notice(api) {
  const now = { lamp: api.nav.lamp, view: api.nav.perspective, computer: document.body.dataset.computerOpen === 'true',
    photos: window.oceanExpedition?.photos ?? 0, reading: Boolean(window.oceanArchive?.isOpen) };
  if (!seen) { seen = now; return; }
  if (sight?.teach === 'chart' && document.querySelector('.reef-map[data-view="full"]')) markUsed('chart');
  if (sight?.teach === 'finds' && document.querySelector('.expedition-dialog[open]:not(.safety-feedback)')) markUsed('finds');
  if (sight?.teach === 'photo' && now.view !== seen.view) paint();
  const before = used.size;
  if (now.lamp !== seen.lamp) { used.add('lamp'); lampByGuide = false; }
  if (now.view !== seen.view) used.add('view');
  if (now.computer && !seen.computer) used.add('computer');
  if (now.photos > seen.photos) used.add('photo');
  if (now.reading && !seen.reading) used.add('interact');
  // The guide running the scooter is not the visitor trying it; their own E (or ⚡) is, guide or not.
  if (api.nav.scooterAsked || (api.nav.scooter > .1 && !api.nav.guideScooter)) used.add('scooter');
  if (status === 'intro' && api.nav.manualInput) {
    const [x, y, z] = window.oceanDiagnostics.playerPosition;
    if (Math.hypot(x - start.x, z - start.z) > MOVED) used.add('swim');
    if (Math.abs(y - start.y) > MOVED) used.add('updown');
  }
  seen = now;
  if (used.size === before) return;
  const done = [...used].at(-1);
  // Ticked where it was being asked for: the welcome's chips, the fly-by under way, or the stop reached.
  const asked = status === 'intro' ? primer() : status === 'travel' ? [sight?.teach] : status === 'dwell' || status === 'done' ? [STEPS[index]?.teach] : [];
  if (asked.includes(done)) { cheer = done; cheerFor = CHEER; }
  paint();
}
// The welcome's controls, as key buttons ticked once done with the one to try next lit, and one prompt at a time; a beat's
// one tip. All worded for the input in hand.
const primer = () => tutorial ? (touch() ? PRIMER.touch : PRIMER.keys) : [], primerLeft = () => primer().filter(id => !used.has(id));
// The tick: its key pressed in, then the check drawn on (journey.css tour-press, tour-draw). Built from constants only.
const TICK = '<svg class="tour-tick" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 6.5 5 9l4.7-5.6" pathLength="1"/></svg>';
const cheerHTML = (id, fingers) => `<span class="tour-cheer">${fingers ? '' : `<kbd>${CONTROLS[id].key}</kbd>`}${TICK}${fingers ? CONTROLS[id].touch : CONTROLS[id].name}</span>`;
function paintKeys(fingers) {
  const list = part('.tour-keys'), next = primerLeft()[0];
  list.hidden = status !== 'intro' || !tutorial;
  const shown = list.hidden ? '' : primer().map(id => `${id}:${used.has(id)}`).join() + next + fingers;
  if (shown && shown !== keysShown) list.replaceChildren(...primer().map(id => {
    const control = CONTROLS[id], item = document.createElement('li');
    item.dataset.done = String(used.has(id)); item.dataset.next = String(id === next); item.dataset.fresh = String(id === cheer);
    item.innerHTML = (fingers ? control.touch : `<kbd>${control.key}</kbd>${control.name}`) + (used.has(id) ? TICK : '');
    item.setAttribute('aria-label', `${fingers ? control.touch : `${control.key}: ${control.name}`}${used.has(id) ? ', done' : ''}`);
    return item;
  }));
  keysShown = shown;
}
function paintControls(step, fingers) {
  const tip = part('.tour-teach'), input = fingers ? 1 : 0;
  let text = '', html = '';
  paintKeys(fingers);
  if (status === 'intro' && instant()) { part('.tour-keys').hidden = true; }
  else if (status === 'intro' && starting) text = 'Getting the reef ready…';
  else if (status === 'intro' && tutorial) {
    const left = primerLeft(), next = left[0];
    if (cheer) html = cheerHTML(cheer, fingers);
    text = cheer ? `✓ ${CONTROLS[cheer].name}`
      : next ? `Try it, ${primer().length - left.length + 1} of ${primer().length}: ${CONTROLS[next].try[input]}`
      : fingers ? 'Ready when you are. Tap Swim the reef.' : 'That’s the controls. Press N to start the tour.';
  } else {
    // A stop or the ending teaches once it is reached; a fly-by teaches in its own caption.
    const id = step.teach, here = status === 'dwell' || status === 'done';
    if (here && id && cheer === id) { html = cheerHTML(id, fingers); text = `✓ ${CONTROLS[id].name}`; }
    else if (tutorial && here && id && !used.has(id) && !(fingers && DESK.has(id))) text = CONTROLS[id]?.tip?.[input] ?? '';
  }
  if ((html || text) !== tipShown) { tipShown = html || text; if (html) tip.innerHTML = html; else tip.textContent = text; }
  tip.hidden = !text; card.dataset.tip = String(Boolean(text));
  return text;
}
// The fly-by's caption: its title, its line and the control it teaches, if that has not been tried.
let captionShown = '';
function paintCaption(fingers) {
  // A glimpse (a fly-by with no title: a look out at the water or the reef on the way) has no caption.
  const id = sight?.teach, on = status === 'travel' && Boolean(sight?.title);
  const cameraOff = id === 'photo' && controls()?.nav.perspective === 'third';
  const tip = tutorial && on && id && !used.has(id) && !(fingers && DESK.has(id))
    ? cameraOff ? (fingers ? 'Photos use first-person view.' : 'Press V for first person, then C for a photo.') : CONTROLS[id]?.tip?.[fingers ? 1 : 0] ?? ''
    : '';
  // Tried while it was asked for: the caption shows it pressed and ticked, and the deck key flashes.
  const cheering = on && id && cheer === id;
  if (cheering) document.body.dataset.tourCheer = id; else delete document.body.dataset.tourCheer;
  const key = on ? `${sight.key}:${tip}:${cheering}` : '';
  // The deck key it teaches calls the thumb to it, and the scooter key reads as held while the guide runs the scooter.
  if (tip) document.body.dataset.tourTeach = id; else delete document.body.dataset.tourTeach;
  if (on && sight.scooter && !paused) document.body.dataset.guideScooter = 'true'; else delete document.body.dataset.guideScooter;
  if (key === captionShown) return tip;
  // While a fly-by's caption names its subject, the floating landmark labels step back (journey.css).
  captionShown = key; caption.dataset.show = String(on); document.body.dataset.tourFlyby = String(on);
  if (!on) return tip;
  const small = caption.querySelector('small');
  caption.querySelector('b').textContent = sight.title; caption.querySelector('span').textContent = sight.line;
  if (cheering) small.innerHTML = cheerHTML(id, fingers); else small.textContent = tip;
  small.hidden = !tip && !cheering;
  return tip;
}
function setBar(value) { const rounded = Math.round(value * 250) / 250; if (rounded !== barShown) { barShown = rounded; bar.style.transform = `scaleX(${rounded})`; } }

// The camera's subjects once a step is reached: the step's own, then a site's landmark. Reduced motion holds the first.
function startPan() {
  const step = STEPS[index]; pans.length = 0; panIndex = 0; panTime = 0;
  if (step.pan) pans.push(...step.pan);
  if (step.landmark) { const subject = [0, 0, 0]; resolve(step, [0, 0, 0], subject); pans.push(subject); }
  if (pans.length && !instant()) aim(pans[0]);
}
// A pan subject is a point, or { visitor } for an animal passing (null while it is not there).
const visitorAt = id => { const found = controls()?.visitors?.().find(item => item.id === id); return found ? [found.x, found.y, found.z] : null; };
// In the welcome the diver is drifting in, so a subject is a glance too (lookAt only holds a view at rest).
function aim(subject, follow = false) { const point = subject.visitor ? visitorAt(subject.visitor) : subject; if (!point) return; controls()?.lookAt(point, follow); if (status === 'intro') controls()?.glance?.(point); }
function pan(dt) {
  if (paused) return;
  const beat = STEPS[index].kind === 'intro' ? INTRO_BEAT : PAN_BEAT;
  panTime += dt;
  // The visitor swimming about in the welcome has the view; the look-around waits.
  if (roaming) return;
  if (!instant() && panIndex < pans.length - 1 && panTime >= beat) { panIndex++; panTime = 0; aim(pans[panIndex]); }
  else if (!instant() && pans[panIndex]?.visitor) aim(pans[panIndex], true);
}
// A fly-by's subject now: a point, an animal passing (null while it is not there) or one where it settled.
function subjectOf(look) {
  if (!look || Array.isArray(look)) return look ?? null;
  if (look.visitor) return visitorAt(look.visitor);
  if (look.bait) return controls()?.baitBall?.()?.slice(0, 3) ?? null;
  return controls()?.residentAt?.(look.resident) ?? look.near ?? null;
}
// Fly-bys, while a leg swims on. The next one ahead begins as the diver comes within its reach: the swim slows, the view
// glances at its subject (an animal is followed), the guide may run the scooter, and the caption names it. It lasts its
// hold (or until the next comes into reach, after BRIEF), then the swim and the view go back to the course. An animal is
// called in `cue` metres early, so it is there.
// Keeps `heading` to the way the diver has been swimming.
function steer(at) {
  stepped.fromArray(at);
  if (hasLast) { const step = lastAt.subVectors(stepped, lastAt); if (step.lengthSq() > 1e-6) heading.lerp(step.normalize(), .08).normalize(); }
  lastAt.copy(stepped); hasLast = true;
}
// Whether a point is behind the diver, off the way the swim is going by more than `limit` rad.
function behind(point, at, limit = BEHIND) {
  if (!point) return false;
  const dx = point[0] - at[0], dy = point[1] - at[1], dz = point[2] - at[2], length = Math.hypot(dx, dy, dz) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (dx * heading.x + dy * heading.y + dz * heading.z) / length))) > limit;
}
// Whether the route a little way on (the first point of the line ahead `far` m off or more) leads away from a point: off
// the way there by more than ABEAM. A subject the swim is about to turn away from is not held, and is let go before the
// turn rather than after it, so the view is never left looking back over the diver's shoulder.
function leaving(point, at, far = 14) {
  if (!point) return true;
  const line = [...onward(STEPS[index], at).map(pointOf), goal];
  const ahead = line.find(p => Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) >= far) ?? line.at(-1);
  const wx = ahead[0] - at[0], wy = ahead[1] - at[1], wz = ahead[2] - at[2], dx = point[0] - at[0], dy = point[1] - at[1], dz = point[2] - at[2];
  const w = Math.hypot(wx, wy, wz), d = Math.hypot(dx, dy, dz); if (w < 1 || d < 1) return false;
  return Math.acos(Math.max(-1, Math.min(1, (wx * dx + wy * dy + wz * dz) / (w * d)))) > ABEAM;
}
function flyBy(dt, at) {
  const api = controls();
  steer(at);
  // The fly-by under way too: one that begins as its leg sets off (the whale shark off the nautilus's ledge) calls its
  // animal in then.
  for (const item of sight ? [sight, ...sights] : sights) {
    if (!item.encounter || cued.has(item.key) || probe.fromArray(at).distanceTo(to.fromArray(item.at)) > item.encounter.cue) continue;
    if (api?.encounter?.(item.encounter.id, { ...item.encounter.course, from: item.at })) cued.add(item.key);
  }
  // A fly-by the swim has already gone past (the scenic line ahead no longer holds it) is dropped, so it never holds up
  // the ones after it.
  const ahead = new Set(flyBys({ via: onward(STEPS[index], at) }).map(item => item.key));
  while (sights.length && !ahead.has(sights[0].key)) sights.shift();
  const next = sights[0], due = next && probe.fromArray(at).distanceTo(to.fromArray(next.at)) <= (next.reach ?? REACH);
  if (sight) {
    // A fly-by for an animal passing waits for it (up to ABSENT s, the swim all but still), so the view never turns to
    // empty water and the stop is never skipped because the animal came in late.
    const missing = sight.look?.visitor && !subjectOf(sight.look) && absent < ABSENT;
    if (missing) { absent += dt; return; }
    sightTime += dt;
    if (sight.look && !Array.isArray(sight.look)) { const point = subjectOf(sight.look); if (point) api?.glance(point, true); }
    // A fly-by that teaches a control waits (up to WAIT s, the swim all but still) for the visitor to try it, then goes on;
    // a visitor who has not tried it by then is shown it (the guide runs the scooter).
    if (waiting) {
      const tried = used.has(sight.wait);
      if (!tried && sightTime < WAIT) return;
      waiting = false; sightTime = 0; holdFor = tried ? CHEER + .8 : sight.hold ?? FLYBY;
      api?.pacing(sight.slow ?? SLOW); if (!tried && sight.scooter) api?.guideScooter(true);
      // The lamp, untried under the arch: the guide switches it on, as it runs the scooter, until the next site.
      if (!tried && sight.wait === 'lamp') guideLamp(true);
      paint();
    }
    // A subject the swim has left well behind (BEHIND: the cathedral once the swim is past its front) ends its fly-by early,
    // after BRIEF; one beside the diver never does.
    // A fly-by that stays (the circle round the wreck) keeps its subject whichever way the swim turns, to its end.
    const protectedShot = Boolean(sight.encounter) && sightTime < holdFor;
    const passed = !sight.stay && !protectedShot && sightTime >= BRIEF && behind(subjectOf(sight.look), at);
    if (passed || sightTime >= holdFor || (!protectedShot && due && sightTime >= BRIEF)) {
      // Back to back, the view stays on this subject until the next one's pan, rather than swinging back to the way ahead
      // between them; not one the swim has already left behind.
      // If the next one's subject is already in sight ahead, the view eases straight across to it instead.
      const next = sights[0], subject = subjectOf(sight.look), close = Boolean(sight.look && next?.look && probe.fromArray(at).distanceTo(to.fromArray(next.at)) < HOLD_GAP);
      // A subject still close by and not yet abeam is kept in view too once its time is up, however the swim turns, and
      // let go as the swim leaves it (below): the view is the guide's, not the swim's, so it does not swing to the way
      // ahead while the thing it was showing is still right there.
      const following = close && subjectOf(next.look), across = Boolean(following && !behind(following, at, 1.2));
      const near = Array.isArray(subject) && probe.fromArray(at).distanceTo(to.fromArray(subject)) < NEAR_HOLD;
      const keep = (close || near && !leaving(subject, at)) && (across || !behind(subject, at, ABEAM));
      held = keep && !across && Array.isArray(subject) ? subject : null;
      endSight(keep || passed);
      if (across) turn(following); else if (passed) turn(null);
    }
    if (sight || !due) return;
  }
  // A subject held between two fly-bys that the swim has passed (more than ABEAM rad off the way it is going: the tower on
  // the way down to the cathedral, the arch once through it) is let go, calmly, in one pan: on to the next fly-by's subject
  // if that is ahead, else to the way ahead.
  if (held && (behind(held, at, ABEAM) || leaving(held, at))) {
    held = null; const following = sights[0]?.look && subjectOf(sights[0].look);
    turn(following && !behind(following, at, 1.2) ? following : null);
  }
  if (!due) { if (!held && !spot(dt, at)) lookRound(dt, at); return; }
  held = null;
  if (spotted) spotted = null;
  looking = 0; lookFish = null; calmFor = 0; turnedAt = tourTime;
  sights.shift(); passed.add(next.key); sight = next;
  // A previously collected compass is no longer in the sand. A late or
  // missing asset is not a reason to stall, or to invite a failed pickup.
  if (next.key === 'compass') {
    const expedition = window.oceanExpedition;
    const kept = expedition?.inventory?.some(item => item.name === 'Gold compass');
    if (kept || expedition?.findsReady === false) {
      sight = { key: 'compass', title: kept ? 'Compass in your bag' : 'The compass grounds',
        line: 'Look for gold along the edge of the shelf.', teach: 'finds', hold: 3, slow: .55 };
    }
  }
  sightTime = 0; absent = 0; holdFor = sight.hold ?? FLYBY;
  if (sight.look?.visitor) spottedAt.set(sight.look.visitor, tourTime);
  waiting = tutorial && Boolean(sight.wait) && !used.has(sight.wait);
  applySight(api);
  if (sight.through) throughBall(at);
  paint();
}
function applySight(api) {
  if (!sight) return;
  api?.pacing(waiting ? HUSH : sight.slow ?? SLOW);
  if (sight.look) api?.glance(subjectOf(sight.look));
  api?.guideScooter(Boolean(sight.scooter) && !waiting);
}
// The bait ball wanders a few metres round its home, and a corner of the planned route clipped its edge rather than going
// through it. From here the swim lines up on the ball as it is now: in short of it, through its middle and out the far side,
// then on along the rest of the scenic route.
function throughBall(at) {
  const ball = controls()?.baitBall?.(); if (!ball) return;
  const centre = ball.slice(0, 3), [x, y, z] = centre, dx = x - at[0], dy = y - at[1], dz = z - at[2], length = Math.hypot(dx, dy, dz) || 1;
  const along = k => [x + dx / length * k, y + dy / length * k, z + dz / length * k];
  const step = STEPS[index], rest = onward(step, at), after = rest.findIndex(item => item.key === 'bait-ball');
  if (after < 0) return;
  // Keep the cue on the measured centre, not a second, stale waypoint behind the school.
  // Sight down the line to open water as we pass through: looking *at* the centre
  // after passing it used to turn the camera all the way around. The adjusted
  // route is also the one used by lineUp(), Pause and the stall recovery.
  const forward = along(18);
  const crossing = [along(-6), { ...rest[after], at: centre, look: forward, stay: true }, along(5), ...rest.slice(after + 1)];
  sight = { ...sight, look: forward };
  controls()?.glance(forward, true);
  if (!route(at, step, crossing)) return;
  scenicFrom = [...at]; legVia = crossing;
  launch();
}
// Between fly-bys, a big animal passing near (a whale, the whale shark, orcas, dolphins) is worth turning for: the view
// follows it for SPOT_HOLD s while the swim carries on, and the look-there marker names it.
// Returns whether the view is on an animal. The turn to it and back are calm ones (CALM_FADE), and it waits for QUIET s
// after the view last turned.
function spot(dt, at) {
  const api = controls();
  if (spotted) {
    spottedFor += dt; const point = visitorAt(spotted);
    if (point && spottedFor < SPOT_HOLD && !behind(point, at, 2.2)) { api?.glance(point, true); return true; }
    spotted = null; calmFor = 0; turn(null); return false;
  }
  if (tourTime - turnedAt < QUIET) return false;
  // Not one a fly-by ahead is about to show (the whale shark called in for its drift), and not one already behind.
  const shown = new Set(sights.map(item => item.look?.visitor).filter(Boolean));
  for (const item of api?.visitors?.() ?? []) {
    if (!(item.id in SPOT) || shown.has(item.id) || tourTime - (spottedAt.get(item.id) ?? -Infinity) < SPOT_AGAIN) continue;
    if (Math.hypot(item.x - at[0], item.y - at[1], item.z - at[2]) > SPOT[item.id] || behind([item.x, item.y, item.z], at)) continue;
    looking = 0; lookFish = null;
    spotted = item.id; spottedFor = 0; spottedAt.set(item.id, tourTime); turn([item.x, item.y, item.z]); return true;
  }
  return false;
}
// The guide's calm turns of the view: to a point, or back to the way ahead (null).
function turn(point) { controls()?.glance(point, false, CALM_FADE); turnedAt = tourTime; }
// On a calm stretch, now and then a look round, like a diver's: at a fish passing near, else in turn at the reef (the side
// where the seabed rises) and out into the open water (the side where it falls away). The point stays where it is in the
// water, so the look does not swing with the swim, and it ends early once the swim has gone past it. Not on the run in to a
// stop, where the view turns to its subject (LEAD). The visitor's own look still wins over it (exploration.js glance).
function lookRound(dt, at) {
  const api = controls(), step = STEPS[index];
  if (looking > 0) {
    looking -= dt;
    const fish = lookFish && visitorAt(lookFish);
    if (fish) { lookPoint = fish; api?.glance(fish, true); }
    if (looking <= 0 || behind(lookPoint, at, 1.5)) { looking = 0; lookFish = null; calmFor = 0; turn(null); }
    return;
  }
  calmFor += dt;
  const near = probe.fromArray(at).distanceTo(to.fromArray(goal)) < (step.lead ?? LEAD) + 10;
  if (calmFor < CALM || tourTime - turnedAt < QUIET || near || reduced()) return;
  lookPoint = lookOut(at); if (!lookPoint) return;
  looking = LOOK_FOR; turn(lookPoint);
}
// Where the next look round looks: a fish (any visitor that is not one of the big ones) within 30 m and ahead of the
// diver, else the reef or the open water, by turns, LOOK_FAR m off and LOOK_OUT rad to one side of the way ahead.
function lookOut(at) {
  for (const item of controls()?.visitors?.() ?? []) {
    const point = [item.x, item.y, item.z];
    if (!(item.id in SPOT) && Math.hypot(point[0] - at[0], point[1] - at[1], point[2] - at[2]) < 30 && !behind(point, at, 1)) { lookFish = item.id; return point; }
  }
  const flat = Math.hypot(heading.x, heading.z) || 1, fx = heading.x / flat, fz = heading.z / flat;
  const side = sign => { const cos = Math.cos(LOOK_OUT * sign), sin = Math.sin(LOOK_OUT * sign), x = at[0] + (fx * cos - fz * sin) * LOOK_FAR, z = at[2] + (fx * sin + fz * cos) * LOOK_FAR; return [x, terrainHeightAt(x, z), z]; };
  const [left, right] = [side(1), side(-1)], reef = left[1] > right[1] ? left : right, open = reef === left ? right : left;
  lookKind = 1 - lookKind;
  // The reef: down at the seabed on the shallow side. The open water: level with the diver on the deep side.
  return lookKind ? [reef[0], Math.max(reef[1] + 3, at[1] - 10), reef[2]] : [open[0], Math.max(open[1] + 6, at[1] - 2), open[2]];
}
function endSight(keep = false) {
  if (!keep) held = null;
  if (spotted) { spotted = null; controls()?.glance(null); }
  if (looking > 0) { looking = 0; lookFish = null; controls()?.glance(null); }
  calmFor = 0; turnedAt = tourTime;
  if (!sight) return;
  sight = null; waiting = false; const api = controls(); if (!keep) api?.glance(null); api?.pacing(1); api?.guideScooter(false); paint();
}
// The fly-bys still ahead on the leg's scenic route from here, less any already shown.
function lineUp(at) {
  sights.length = 0;
  if (scenicFrom) sights.push(...flyBys({ via: onward(STEPS[index], at) }).filter(item => !passed.has(item.key)));
}
function launch() {
  const api = controls();
  api.guide(true, true, true);
  inputs = api.nav.inputs; best = Infinity; stall = 0; legTime = 0; settle = 2; calmFor = 0; hasLast = false; turnedAt = tourTime;
  if (!api.travelPath(leg, look, STEPS[index].speed ?? SPEED, STEPS[index].lead ?? LEAD)) blockRoute();
  else {
    course++; lineUp(window.oceanDiagnostics.playerPosition);
    // A resumed swim or detour covers only the untravelled part of this leg.
    legLength = 0; legBase = legProgress;
  }
}
function blockRoute() {
  endSight(); controls()?.cancelTravel(); paused = routeIssue = true; paint();
}
// The guide's own lamp: switched on to show it (and the visitor's own notice() does not count it as tried), and off again
// at the next site, unless the visitor has switched it themselves meanwhile.
let lampByGuide = false;
function guideLamp(on) {
  const api = controls(); if (!api || !('flashlight' in api)) { lampByGuide = false; return; }
  if (on && !api.flashlight) { api.flashlight = true; lampByGuide = true; if (seen) seen.lamp = true; }
  else if (!on && lampByGuide) { if (api.flashlight) api.flashlight = false; lampByGuide = false; if (seen) seen.lamp = false; }
}
function arrive() {
  const step = STEPS[index]; endSight(); guideLamp(false); arrived = index; waited = 0; inputs = controls().nav.inputs; paused = false;
  status = step.kind === 'stop' ? 'dwell' : 'done';
  if (step.landmark) discover(step.landmark, true);
  note('tour_step'); startPan(); paint();
}
// A cut: fade the water over, move the diver, fade back. Reduced motion always travels this way.
function cutTo(then) { endSight(); controls()?.cancelTravel(); cut = then; cutTime = .24; fade.dataset.on = 'true'; }
function go(next, direct = false) {
  endSight(); guideLamp(false); starting = false; reveal = 0;
  legProgress = legBase = legLength = 0;
  wandering = false; controls()?.leash?.(null);
  controls()?.tether?.(null); controls()?.glance?.(null); index = next; resolve(STEPS[index]); status = 'travel'; paused = routeIssue = roaming = false; detours = 0;
  inputs = controls().nav.inputs; paint();
  here.fromArray(window.oceanDiagnostics.playerPosition);
  // The scenic line starts where the step before is, so a leg rejoined partway takes up the waypoints still ahead.
  scenicFrom = arrived === index - 1 && STEPS[index].via ? resolveAt(STEPS[index - 1]) : null;
  legVia = scenicFrom ? legOf(STEPS[index]) : [];
  sight = null; sights.length = 0; passed.clear(); cued.clear();
  if (instant() || direct) { cutTo(land); return; }
  if (!route(here.toArray(), STEPS[index])) { blockRoute(); return; }
  launch();
}
function resolveAt(step, subject = false) { const point = [0, 0, 0], seen = [0, 0, 0]; resolve(step, point, seen); return subject ? seen : point; }
function land() { const api = controls(); api.guide(true, true, true); api.place(goal, look); arrive(); }
function advance() { if (index < STEPS.length - 1) go(index + 1); }
// Jump and Back are explicit cuts. They still use the resolved, terrain-safe
// viewpoint. No mock arrival, auto-reading or collection on the way.
function jump(destination) {
  const api = controls();
  if (cut || !Number.isInteger(destination) || destination < 1 || destination >= STEPS.length
    || status === 'off' || status === 'starting' || api?.nav.suspended || api?.getMode() !== 'diver') return;
  go(destination, true);
}
function back() { if (index > 1) jump(index - 1); }
function quick() {
  if (status !== 'intro' || cut) return;
  stopsOnly = true;
  advance();
}
// The welcome is read where the dive levels out: nothing to swim to, only a look around.
function begin() {
  const api = controls(); index = 0; arrived = 0; status = 'intro'; paused = false; inputs = api.nav.inputs;
  roaming = starting = false; introFor = 0; start.fromArray(window.oceanDiagnostics.playerPosition);
  if (!instant()) rememberTutorial();
  // The welcome sheet follows the title card by REVEAL, counted from when the card went up during the descent.
  if (titled < 0) { titled = 0; splash('Guided dive', 'Welcome to the reef'); }
  endPrelude(); reveal = Math.max(.4, REVEAL - titled); titled = -1; note('tour_step');
  api.guide(true, true, true); api.tether?.(CEILING); drift(); startPan(); paint();
}
// The welcome drifts in toward the reef at an easy pace while the controls are tried. A visitor swimming about takes over,
// and the drift picks up again once they have let go for RESUME seconds.
function drift() {
  const api = controls(), step = STEPS[0]; if (!step.at || instant()) return;
  resolve(step); here.fromArray(window.oceanDiagnostics.playerPosition);
  leg.length = 0; leg.push(...planGuidedRoute(here.toArray(), goal, { floor: terrainHeightAt, clear, clearance: Math.max(1.5, api.settings?.floorClearance ?? 1.5) }));
  if (leg.length) { api.guide(true, true, true); api.travelPath(leg, null, DRIFT); course++; inputs = api.nav.inputs; }
}
function endPrelude() { prelude = -1; delete document.body.dataset.prelude; controls()?.frameDiver?.(false); }
function handOver() { note('tour_taken_over'); endSight(); controls()?.tether?.(null); controls()?.leash?.(null); wandering = false; status = 'free'; paused = false; cut = null; fade.dataset.on = 'false'; controls()?.guide(false); paint(); }
// Rejoin takes up the step the tour was on, through the scenic waypoints still ahead of wherever the visitor swam to. It used
// to take the nearest step left, which, with the ending beside the wreck, could skip the nautilus altogether.
function rejoin() {
  if (status !== 'free') return;
  note('tour_rejoined'); go(Math.min(Math.max(1, arrived + 1), STEPS.length - 1));
}
// how: why it ended, for the funnel (exit, explore, surface, swam_off, surfaced, failed, or stopped from elsewhere).
function stop(message, how = 'stopped') {
  if (status === 'off') return;
  note('tour_ended', { how });
  endSight(); const api = controls(); status = 'off'; paused = false; cut = null; fade.dataset.on = 'false'; reveal = 0; endPrelude(); roaming = starting = false;
  // Let go of the view too, so it does not stay on the last subject the tour showed.
  if (api) { api.guide(false); api.cancelTravel(); api.lookAt?.(null); api.tether?.(null); api.leash?.(null); }
  wandering = false; guideLamp(false);
  paint();
  if (message) say('Guided dive', message, HOLD_SIGNAL, 3200);
}
export function startTour() {
  const api = controls();
  if (!api || !window.oceanDiagnostics?.ready || status !== 'off' || document.body.dataset.roaming === 'true') return false;
  if (api.getMode() !== 'surface' && api.getMode() !== 'diver') return false;
  stopsOnly = false; routeIssue = false; detours = 0; legProgress = 0;
  tutorial = !tutorialAttempted();
  STEPS = phone.matches ? PHONE_STEPS : DESKTOP_STEPS;
  // From the surface the opening plays first; under water the tour starts where the diver is.
  // The ocean starts on what the dive will wait for now, not when the prelude ends 1.6 s from here (world.js expectDive).
  if (api.getMode() === 'surface') { prelude = 0; document.body.dataset.prelude = 'on'; api.expectDive?.(); }
  track('tour_started', { from: prelude === 0 ? 'surface' : 'underwater', tour_version: VERSION });
  status = 'starting'; index = 0; arrived = -1; waited = 0; paused = false; titled = -1; used.clear(); spottedAt.clear(); seen = null; cheer = null; cheerFor = 0; paint();
  return true;
}
export const tourStatus = () => status;
// Swimming and scenic time only. Reading at the welcome and the sites has no countdown or automatic advance: the
// visitor chooses Continue after reading as much as they want.
export const DIVE_IN = 4.2;
export function tourPlan() {
  const planSteps = status === 'off' ? (phone.matches ? PHONE_STEPS : DESKTOP_STEPS) : STEPS;
  let distance = 0, seconds = DIVE_IN; const point = [0, 0, 0], subject = [0, 0, 0]; let last = planSteps[0].at;
  for (const item of planSteps) {
    if (item.kind === 'intro') continue;
    resolve(item, point, subject);
    for (const next of [...(item.via || []).map(pointOf), point]) { const d = from.fromArray(last).distanceTo(to.fromArray(next)); distance += d; seconds += d / (item.speed ?? SPEED); last = [...next]; }
    // A fly-by slows the swim for its hold: the time it costs over swimming that stretch at the cruise.
    for (const sight of flyBys(item)) {
      seconds += (sight.hold ?? FLYBY) * (1 - (sight.slow ?? SLOW));
      if (sight.wait) seconds += WAIT * (1 - HUSH);
    }
    seconds += 1.4;
  }
  return { stops: STOPS.length, distance, seconds };
}

function update(dt, api, state, diving) {
  if (stopOnWay) holdStop(api);
  if (status === 'off') return;
  tourTime += dt;
  const mode = api.getMode();
  if (status === 'starting') {
    waited += dt;
    if (prelude >= 0) {
      const before = prelude; prelude += dt;
      if (before < PRELUDE_HOLD && prelude >= PRELUDE_HOLD) api.frameDiver?.(true);
      if (prelude >= PRELUDE_DIVE) { prelude = -1; waited = 0; if (!api.startDive({ capture: false, perspective: 'first' })) stop('The ocean is still getting ready. Try again in a moment.', 'failed'); }
      return;
    }
    // The title card goes up as the camera goes under, so the descent is not a wait with nothing to read.
    if (titled < 0 && state.submerged) { titled = 0; splash('Guided dive', 'Welcome to the reef'); }
    else if (titled >= 0) titled += dt;
    // Navigation started during the entry animation is overwritten by startDive.
    // Landmarks also move while models load: wait for their final viewpoints.
    if (diving && !api.getTransition() && (state.landmarksReady || state.landmarksSettled)) begin();
    else if (mode === 'surface' && waited > 8) stop(null, 'failed');
    return;
  }
  // Surfacing, by Space or the button, ends the tour without ceremony.
  if (!diving) { if (mode !== 'diver') stop(null, 'surfaced'); return; }
  notice(api);
  // Reading the archive or changing settings holds the tour where it is.
  if (api.nav.suspended || status === 'free') return;
  const nav = api.nav;
  // In the welcome the visitor may swim anywhere to try the controls and stays on the tour; only choosing a route leaves it. Swimming
  // off from the overview simply ends the tour; anywhere else it puts the tour on hold.
  if (nav.inputs !== inputs) {
    if (status === 'intro') { roaming = true; idle = 0; inputs = nav.inputs; }
    // At a site, or at the ending, the visitor may swim about it, within ROAM of it, and the tour waits: Read it and
    // Continue stay where they are (the owner's notes, round 12). Only on the way between sites does swimming take over.
    else if (status === 'dwell' || status === 'done') { inputs = nav.inputs; if (!wandering) { wandering = true; roamAround(); paint(); } }
    else { handOver(); return; }
  }
  if (status === 'intro') {
    introFor += dt;
    if (roaming) { idle = nav.manualInput ? 0 : idle + dt; if (idle > RESUME) { roaming = false; drift(); } }
    if (starting && (assetsIn(state) || introFor > ASSETS_WAIT)) { starting = false; advance(); return; }
  }
  if (cut) { cutTime -= dt; if (cutTime <= 0) { const then = cut; cut = null; then(); fade.dataset.on = 'false'; } return; }
  // At a stop the sheet folds while the site's own card is up, whenever that card came up (it may have been up already).
  if (status === 'dwell') { const onSite = window.oceanSiteCard?.shown === STEPS[index].landmark; if (onSite !== cardUp) { cardUp = onSite; paint(); } }
  if (reveal > 0) { reveal -= dt; if (reveal <= 0) paint(); }
  if (cheerFor > 0) { cheerFor -= dt; if (cheerFor <= 0) { cheer = null; paint(); } }
  if (status === 'travel') { const near = nearing(); if (near !== nearShown) { nearShown = near; paint(); } }
  if (status !== 'travel') { pan(dt); return; }
  // Pause the route itself, rather than only its caption.
  if (paused) return;
  legTime += dt;
  const distance = here.fromArray(state.playerPosition).distanceTo(to.fromArray(goal));
  if (distance < ARRIVE_RADIUS && (!nav.travelling || distance < .6)) { arrive(); return; }
  flyBy(dt, state.playerPosition);
  // A scenic route can initially swim away from its destination. Its remaining
  // path length, rather than straight-line distance, measures forward progress.
  const remaining = Number.isFinite(nav.travelRemaining) ? nav.travelRemaining : distance;
  // A route launched this frame (a detour, or the line through the bait ball) still reads the old route's remaining length
  // until the swim has run a frame on the new one: those readings are not progress, and a longer new route never beat them.
  if (settle > 0) { settle--; best = Infinity; stall = 0; }
  else if (remaining > 0 && !legLength) { legLength = remaining; }
  else if (remaining < best - .25) { best = remaining; stall = 0; } else stall += dt;
  if (legLength && remaining > 0) {
    legProgress = Math.max(legProgress, 1 - (1 - legBase) * remaining / legLength);
    showProgress();
  }
  if (legTime > 1 && (stall > 5 || !nav.travelling || nav.travelBlocked)) {
    if (detours++ < 2 && route(here.fromArray(state.playerPosition).toArray(), STEPS[index])) { launch(); paint(); }
    else blockRoute();
  }
}
onFrame(update);

card.addEventListener('click', event => {
  const button = event.target.closest('[data-tour]'), action = button?.dataset.tour;
  if (action === 'jump') jump(Number(button.dataset.chapter));
  else if (action === 'back') back();
  else if (action === 'quick') quick();
  else if (action === 'contact') window.oceanArchive?.open('about', 'contact');
  else if (action === 'pause') togglePause();
  else if (action === 'next') next();
  else if (action === 'read') read();
  else if (action === 'rejoin') rejoin();
  else if (action === 'surface') surface();
  else if (action === 'explore') stop('The reef is yours. Follow the lights to revisit a stop.', 'explore');
  else if (action === 'exit') stop('Tour ended. The reef is yours.', 'exit');
  else if (action === 'toggle') { open = card.dataset.sheet !== 'expanded'; paint(); }
  else if (action === 'tutorial' && status === 'intro') {
    tutorial = true; for (const id of PRIMER.keys) used.delete(id);
    cheer = null; cheerFor = 0; keysShown = ''; paint();
  }
  // The sheet's own toggles keep the focus where it is, for a keyboard; the actions hand it back to the scene.
  if (action && !['read', 'toggle', 'contact'].includes(action)) document.querySelector('#world')?.focus({ preventScroll: true });
});
// The card on a site coming up or going changes what the sheet needs to carry at a stop (cardUp: as last painted).
let cardUp = false, nearShown = null;
addEventListener('oceansitecard', () => { if (status === 'dwell' || status === 'travel' || status === 'done') paint(); });
// A phone turned on its side, or a window narrowed past the phone width, changes the copy the sheet carries.
compact.addEventListener?.('change', () => { if (status !== 'off') paint(); });
// Something to read here: a site's landmark at its stop, or the ending's own (the résumé on the descent line).
function readable() { const step = STEPS[index]; return (status === 'dwell' && Boolean(step.landmark)) || (status === 'done' && Boolean(step.site)) || Boolean(nearing()); }
// On the way in to a site, once within NEAR_READ m of it and with no caption up, it may be read already (the owner's notes,
// round 14: round the wreck, Read it at any time): the site's card comes up and the sheet offers Read it. Reading holds the
// swim where it is; closing the page lets it go on.
const NEAR_READ = 24;
function nearing() {
  const step = STEPS[index];
  if (status !== 'travel' || !step.landmark || paused || routeIssue || sight?.title) return null;
  const at = window.oceanDiagnostics?.playerPosition; if (!at) return null;
  return Math.hypot(at[0] - look[0], at[1] - look[1], at[2] - look[2]) < NEAR_READ ? step.landmark : null;
}
// On a phone the sheet stands in for the scene's own prompt, so it offers the same action.
function read() {
  const prompt = document.querySelector('#interact-prompt'), step = STEPS[index], site = step.landmark ?? step.site;
  if (prompt && !prompt.hidden) prompt.click();
  else if (window.oceanLandmarks?.openSite) window.oceanLandmarks.openSite(site, step.opens ?? site, window.oceanSiteCard?.entryFor?.(site) ?? null);
  else window.oceanArchive?.open?.(step.opens ?? site);
}
// The tour's own animals (user-creatures.js: the nurse shark, the whale shark) are in, and drawn, once the optional sets
// have settled: oceanDiagnostics.enriched says so (the loading work), as optionalModels did before it. userCreatures.ready
// alone is too early: the set is loaded, but not yet prepared for drawing.
const assetsIn = state => state.enriched === true || state.optionalModels === undefined || state.optionalModels === 'settled';
function next() {
  if (cut) return;
  // Start waits (ASSETS_WAIT at most) for the animals the tour shows, so none of them comes in late.
  if (status === 'intro' && !instant() && !assetsIn(window.oceanDiagnostics ?? {}) && introFor < ASSETS_WAIT) { starting = true; paint(); return; }
  if (status === 'intro' || status === 'dwell') { paused = false; advance(); }
  else if (status === 'travel') cutTo(land);
}
// Surface from the ending (its button, or N): the ascent home, and the safety stop held on the way up as it comes due, as on
// a real dive (Esc still skips it).
let stopOnWay = false;
function surface() { stop(null, 'surface'); stopOnWay = Boolean(controls()?.surface()); }
function holdStop(api) {
  if (api.getMode() === 'surface' || !api.nav.returnPhase) { stopOnWay = api.getMode() !== 'surface' && api.nav.mode === 'transition'; return; }
  if (api.nav.returnPhase === 'offer') { stopOnWay = false; window.oceanExpedition?.openStop?.(); }
}
function togglePause() {
  if (status !== 'travel' || cut) return;
  paused = !paused;
  if (paused) controls()?.cancelTravel();
  else {
    routeIssue = false; detours = 0; here.fromArray(window.oceanDiagnostics.playerPosition);
    if (!route(here.toArray(), STEPS[index])) { blockRoute(); return; }
    launch();
    if (!routeIssue) applySight(controls());
  }
  paint();
}
addEventListener('keydown', event => {
  if (status === 'off' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input,textarea,select,[contenteditable="true"]') || document.querySelector('dialog[open]')) return;
  if (event.code === 'KeyJ' && index > 1 && status !== 'free') { event.preventDefault(); back(); }
  else if (event.code === 'KeyG' && status === 'free') { event.preventDefault(); rejoin(); }
  else if (event.code === 'KeyN' && touring()) { event.preventDefault(); next(); }
  else if (event.code === 'KeyN' && status === 'done') { event.preventDefault(); surface(); }
  else if (event.code === 'KeyP' && status === 'travel') { event.preventDefault(); togglePause(); }
  // F at a site: its stop viewpoint can stand further off than the landmark's own reach (landmark-interactions.js), so
  // when that prompt is not up, the tour opens the site itself, as Read it does.
  else if (event.code === 'KeyF' && readable() && !document.querySelector('#interact-prompt:not([hidden])')) { event.preventDefault(); read(); }
});
// An animal a fly-by ahead is about to show (the whale shark, called in early so it is there): big-life.js leaves it to the
// tour, so the look-there marker does not point it out before the caption says to look.
const reserved = id => status === 'travel' && sights.some(item => item.look?.visitor === id) && sight?.look?.visitor !== id;
// What the turtle that swims ahead goes by (guided-turtle.js, through living-world.js), read every frame: the waypoints
// being swum and how many courses have been set, what the tour is doing, and what is being shown, or is shown next.
const lead = {
  path: leg, goal, look, get course() { return course; }, get status() { return status; }, get paused() { return paused || Boolean(cut); }, get index() { return index; },
  // Whether this leg ends at something to read, where the turtle goes on ahead and waits, and which side of it, if the step says (1 right, -1 left).
  get stop() { return index > 0; }, get waits() { return STEPS[index].waits ?? 0; },
  get showing() { return status === 'travel' ? sight ? subjectOf(sight.look) : Array.isArray(sights[0]?.look) ? sights[0].look : null : null; }
};
window.oceanTour = { lead, start: startTour, stop, rejoin, next, back, jump, quick, surface: () => { if (status === 'done') surface(); }, plan: tourPlan, reserved, get status() { return status; }, get STEPS() { return STEPS; }, STOPS, get tried() { return [...used]; },
  // The archive asks: At a glance carries the welcome only on the tour (SPEC D6), and a site opens the page its step names.
  get welcome() { return status === 'off' ? null : WELCOME; },
  opens(id) { const step = STEPS[index]; return status !== 'off' && step.landmark === id ? step.opens ?? null : null; },
  // The site that may be read on the way in to it (nearing), for its card (site-cards.js).
  get nearSite() { return nearing(); },
  // What the guide is showing now, for the arrow that points back to it when the visitor has looked away (big-life.js):
  // a fly-by's subject under its caption's name, or the site the tour waits at. Nothing while paused or on hold.
  get subject() {
    if (paused || cut) return null;
    if (status === 'travel' && sight?.title) { const point = subjectOf(sight.look); return point ? { point, label: sight.title } : null; }
    if (status === 'dwell') return { point: look, label: STEPS[index].place.split(' · ')[1] ?? STEPS[index].title };
    return null;
  } };
