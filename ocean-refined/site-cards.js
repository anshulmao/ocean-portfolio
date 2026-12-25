import * as THREE from './vendor/three.module.min.js';
import { onFrame } from './journey.js';
import { LANDMARKS, RESUME_SITE } from './reef.js';
import { toDisplayDepth } from './depth-metrics.js';
import { PORTFOLIO_CONTENT, PORTFOLIO_MEDIA } from './portfolio-content.js';
import { track } from './analytics.js';

// A card on the site itself (the owner's notes, round 12), as the surface diver has its profile card over its head
// (diver-profile.js): a snapshot of the place, its name and depth, what is inside, and the actions. It is a card in the
// water, at one fixed spot over the site, always turned to face the view (round 15): look away and it is out of sight,
// look back and it is there again. It comes up when the site is pointed at (the cursor, or the crosshair while the mouse
// aims), when the diver comes within reach of it, or while the guided dive waits there, and stays LINGER seconds once
// none of those holds any more, then fades. It takes the place of the prompt at the bottom of the screen and the "Here"
// card for that site.
//   hover: how far round the site (m) counts as pointing at it; lift: how far over its middle the card stands (m), seen
//   from the side (see project: looking down on it, less).
const SITES = {
  about: { name: 'The Helmet', section: 'About', short: 'Anshul, AI PM and diver in KL.', note: 'I’m Anshul, an AI product manager and diver in Kuala Lumpur.', signal: '#7ff0cf', hover: 2, lift: 1.25 },
  experience: { name: 'The Nautilus', section: 'Experience', short: 'How I came to lead Rae.', note: 'From customer research to leading Rae at Twimbit.', signal: '#ffcf7a', hover: 2.4, lift: 2 },
  projects: { name: 'The Wreck', section: 'Projects', short: 'Rae, Sage and more.', note: 'Seven builds, from Rae to this reef.', signal: '#c9a2ff', hover: 8, lift: 3.6 },
  resume: { name: 'The Slate', section: 'Résumé', short: 'Read here or get the PDF.', note: 'Read my résumé here or take the PDF with you.', signal: '#f4e3b5', hover: 1, lift: .9 }
};
// How far its card reaches (round 15, the owner's notes): it comes up only within RANGE m of the site itself, measured to
// the site's own extent round its middle (x and z either way, then below and above, m; the wreck's runs from bow to
// stern, and from its keel to its rigging), and is gone again beyond it. While the guided dive waits at a site, or is
// coming in to it, its card stays up however far off the swim takes the diver (round 20, the owner's notes: the swim
// round the wreck goes wider than the range in places, and her card came and went).
const RANGE = 10;
const EXTENT = { about: [-1.5, 1.5, -1.5, 1.5, 2, 2], experience: [-2, 2, -2, 2, 2, 2.5], projects: [-6, 11, -11, 9, 5, 9], resume: [-.6, .6, -.6, .6, 1.2, 1.2] };
function within(id, point, player) {
  const [x0, x1, z0, z1, below, above] = EXTENT[id];
  const dx = Math.max(point[0] + x0 - player[0], 0, player[0] - point[0] - x1), dz = Math.max(point[2] + z0 - player[2], 0, player[2] - point[2] - z1);
  const dy = Math.max(point[1] - below - player[1], 0, player[1] - point[1] - above);
  return Math.hypot(dx, dy, dz) <= RANGE;
}
// SMALLEST, NEAR_SIZE: drawn at full size out to NEAR_SIZE m, smaller beyond, never below SMALLEST of it.
// FIT: how small it may be drawn to keep its place close under a site before it slides down to stay on screen.
// ABOVE: how far over the top of the screen (a share of its height) the anchor may be with the card still up.
// LOW: the share of lift the anchor keeps when the site is looked straight down on.
const LINGER = 8, REACH = 45, EDGE = 12, TAIL = 16, SMALLEST = .8, NEAR_SIZE = 16, FIT = .8, ABOVE = .35, LOW = .12;
// The wreck shows the work itself, not only where it is kept (the tour's peak: a visitor who never opens a page still
// sees what was built). Its card turns through the first WORK projects that have a picture, TURN seconds each: the
// picture, the project's name and its one line. A chip picks one and stops the turning; Open reads the one shown, and
// its page leads on to all of them. Reduced motion: no turning, the chips alone choose.
const WORK = PORTFOLIO_CONTENT.projects.entries.filter(entry => PORTFOLIO_MEDIA[entry.id]).slice(0, 4), TURN = 6;
let work = 0, workAt = 0, picked = false;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const fingers = () => touch() || screen.viewportWidth < 600;
const compact = matchMedia('(max-width:599px),(pointer:coarse) and (max-height:499px)');
const coarsePointer = matchMedia('(pointer: coarse)');
const touch = () => document.documentElement.dataset.input === 'touch' || (!document.documentElement.dataset.input && coarsePointer.matches);

const card = document.createElement('section');
card.className = 'site-card'; card.dataset.anchored = 'true'; card.dataset.show = 'false'; card.setAttribute('aria-live', 'polite'); card.inert = true;
card.innerHTML = `<button type="button" class="site-card-close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
  <figure class="site-card-shot"><img alt="" decoding="async" width="800" height="500"></figure>
  <div class="site-card-text"><p class="site-card-kicker"></p><h2 class="site-card-title"></h2><p class="site-card-note"></p>
    <div class="site-card-work" role="group" aria-label="Projects in the wreck" hidden>${WORK.map((entry, i) => `<button type="button" data-work="${i}">${entry.title}</button>`).join('')}<kbd title="Tab turns to the next project">Tab</kbd></div></div>
  <footer class="site-card-actions"><button type="button" data-site="read">Read more <kbd>F</kbd></button><button type="button" data-site="next">Next <kbd>N</kbd></button></footer>
  <i class="site-card-tail" aria-hidden="true"></i>`;
document.body.append(card);
const part = selector => card.querySelector(selector), image = part('img');

const pointer = { x: innerWidth / 2, y: innerHeight / 2, seen: false };
addEventListener('pointermove', event => { if (event.pointerType === 'mouse') { pointer.x = event.clientX; pointer.y = event.clientY; pointer.seen = true; } }, { passive: true });

const at = new THREE.Vector3(), top = new THREE.Vector3(), middle = new THREE.Vector3(), view = new THREE.Vector3(), lift = new THREE.Vector3();
// The card's site, why it is up (tour, near, hover), when it last was, and a site closed by hand until it cools.
let shown = null, why = '', hotAt = -Infinity, clock = 0, closed = null, drawn = '', reading = false, litSite = null;
const positionOf = (controls, id) => {
  const placed = controls.models?.landmarks?.find(item => item.id === id);
  return placed?.position ?? (id === 'resume' ? RESUME_SITE.position : LANDMARKS.find(item => item.id === id)?.position);
};
// The site the guided dive is waiting at (a stop, or the ending's slate), if any.
function tourSite() {
  const tour = window.oceanTour, status = tour?.status;
  if (status === 'travel') return tour.nearSite ?? null;
  if (status !== 'dwell' && status !== 'done') return null;
  const step = tour.STEPS?.[window.oceanDiagnostics?.tour?.stop ?? -1];
  return step?.landmark ?? step?.site ?? null;
}
// The canvas and the window can differ when mobile browser bars move.
// Read their bounds only on size/viewport changes, not in the frame loop
// after other HUD widgets have written their styles and invalidated layout.
const canvas = document.querySelector('#world');
const screen = { left: 0, top: 0, width: innerWidth, height: innerHeight, viewportWidth: innerWidth, viewportHeight: innerHeight };
function measureScreen() {
  screen.viewportWidth = innerWidth; screen.viewportHeight = innerHeight;
  const r = canvas?.getBoundingClientRect();
  if (r?.width > 0 && r.height > 0) { screen.left = r.left; screen.top = r.top; screen.width = r.width; screen.height = r.height; }
  else { screen.left = screen.top = 0; screen.width = screen.viewportWidth; screen.height = screen.viewportHeight; }
}
if (canvas) new ResizeObserver(measureScreen).observe(canvas);
addEventListener('resize',measureScreen);
window.visualViewport?.addEventListener('resize',measureScreen);
window.visualViewport?.addEventListener('scroll',measureScreen,{passive:true});
measureScreen();
// Where a site's middle and the card's foot fall on the screen (px), or null when it is behind the camera or far off.
function project(camera, id, point) {
  at.fromArray(point); const distance = camera.position.distanceTo(at);
  view.copy(at).applyMatrix4(camera.matrixWorldInverse); if (view.z > -.5 || distance > REACH) return null;
  const { left, top: edge, width, height, viewportWidth, viewportHeight } = screen;
  middle.copy(at).project(camera);
  const scale = height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  // The card's anchor, over the site: only while it is in view (in front, and within the screen). Over it means over it
  // on the screen. Seen from the side that is lift m up; looked down on, a point that far up is near the eye and falls well
  // off the site on the screen (round 17, the owner's notes: looking down on the wreck, her card stood off to one side),
  // so the steeper the look down at it, the lower the anchor, down to LOW of lift straight down.
  const steep = Math.abs(at.y - camera.position.y) / Math.max(distance, 1e-3);
  top.copy(at).add(lift.set(0, SITES[id].lift * Math.max(LOW, 1 - steep * steep), 0)); const anchorDistance = camera.position.distanceTo(top); view.copy(top).applyMatrix4(camera.matrixWorldInverse);
  top.project(camera); const ax = left + (top.x * .5 + .5) * width, ay = edge + (-top.y * .5 + .5) * height;
  // A little over the top of the screen still counts (close under a big site, the wreck): the card stays on screen there.
  const anchor = view.z < -.5 && ax >= 0 && ax <= viewportWidth && ay >= -viewportHeight * ABOVE && ay <= viewportHeight ? { x: ax, y: ay, distance: anchorDistance } : null;
  return { x: left + (middle.x * .5 + .5) * width, y: edge + (-middle.y * .5 + .5) * height, anchor, radius: Math.max(28, SITES[id].hover * scale / distance), distance };
}
function fill(id, controls) {
  const site = SITES[id], point = positionOf(controls, id), depth = Math.round(toDisplayDepth(-(point?.[1] ?? 0)));
  card.style.setProperty('--signal', site.signal);
  const showcase = id === 'projects' && !compact.matches && WORK.length > 0;
  card.dataset.work = String(showcase); part('.site-card-work').hidden = !showcase;
  // The turning card is not read out each time it turns; a project picked by hand is.
  card.setAttribute('aria-live', showcase ? 'off' : 'polite');
  if (showcase) { siteLine = fingers() ? `${site.section} · ${depth} m` : `${site.name} · ${site.section} · ${depth} m`; workAt = clock; paintWork(); return; }
  image.src = `./assets/portfolio/sites/${id}.jpg`; image.alt = `${site.name}, on the reef`;
  // At a stop of the guided dive the card is the stop: which one it is, and what it has to say (guided-script.js).
  const tour = window.oceanTour, stops = tour?.status === 'dwell' && tourSite() === id ? tour.STEPS.filter(step => step.chapter) : [];
  const at = stops.findIndex(step => step.landmark === id), step = stops[at];
  part('.site-card-kicker').textContent = step ? `Stop ${at + 1} of ${stops.length} · ${step.chapter}` : `${site.section} · ${depth} m`;
  part('.site-card-title').textContent = step ? step.title : site.name;
  part('.site-card-note').textContent = step ? compact.matches ? step.short ?? step.line : step.line : compact.matches ? site.short ?? site.note : site.note;
  card.setAttribute('aria-label', `${site.name}. ${site.note}`);
}
// The project the wreck's card shows now. The next one's picture is fetched ahead, so the turn does not flash.
let siteLine = '';
function paintWork() {
  const entry = WORK[work], media = PORTFOLIO_MEDIA[entry.id];
  image.src = media.src; image.alt = media.alt;
  part('.site-card-kicker').textContent = siteLine;
  part('.site-card-title').textContent = entry.title;
  part('.site-card-note').textContent = entry.summary;
  card.setAttribute('aria-label', `${siteLine}. ${entry.title}: ${entry.summary} Project ${work + 1} of ${WORK.length}.`);
  for (const chip of card.querySelectorAll('[data-work]')) chip.setAttribute('aria-pressed', String(Number(chip.dataset.work) === work));
  if (!picked && !(window.oceanDiagnostics?.reducedMotion ?? still.matches)) new Image().src = PORTFOLIO_MEDIA[WORK[(work + 1) % WORK.length].id].src;
}
// keep: the card goes, but the page stays as it is with a card up (the prompt, the labels and the tour's sheet stay
// folded away). That is while the site is being read: the panel it opens comes up over the reef, and dropping the card's
// state then showed the interface it had put away for a moment, between the click and the panel.
function hide(keep = false) {
  if (card.dataset.show !== 'false') { card.dataset.show = 'false'; card.inert = true; }
  if (!keep && document.body.dataset.siteCard) { delete document.body.dataset.siteCard; dispatchEvent(new CustomEvent('oceansitecard', { detail: null })); }
}

onFrame((dt, controls, state, diving) => {
  // Real seconds, not the scene's: a slow frame should not stretch how long the card stays.
  clock = performance.now() / 1000;
  const camera = controls?.getCamera?.();
  // Reading the site the card was up for (its Read it, the tour's, F): the controls are suspended under the panel.
  if (controls?.nav?.suspended && (reading || document.body.dataset.siteCard) && diving) {
    reading = true; hide(true); return;
  }
  reading = false;
  if (!diving || !camera || controls.getMode?.() !== 'diver' || controls.getTransition?.() || controls.nav?.suspended || document.body.dataset.clearUi === 'true') { hide(); shown = null; if (litSite) { litSite = null; controls?.setPieces?.focus?.(null); } return; }
  // Which sites are hot now: the tour's, the one in reach, and the one pointed at (the nearest, if several).
  const locked = Boolean(document.pointerLockElement) || !pointer.seen || touch(), px = locked ? screen.viewportWidth / 2 : pointer.x, py = locked ? screen.viewportHeight / 2 : pointer.y;
  const placed = {}, waiting = tourSite(), near = state?.nearbyLandmark ?? null;
  let pointed = null, pointedAt = Infinity;
  for (const id of Object.keys(SITES)) {
    const point = positionOf(controls, id); if (!point) continue;
    const spot = project(camera, id, point); placed[id] = spot; if (!spot) continue;
    const off = Math.hypot(px - spot.x, py - spot.y);
    if (off < spot.radius && spot.distance < pointedAt) { pointed = id; pointedAt = spot.distance; }
  }
  // While the tour leads (its welcome, and the swims between sites) its own captions speak: no cards then.
  // On the way in to a site, near it with no caption up, its card comes up for it (guided-dive.js nearing).
  const leading = ['starting', 'intro', 'travel'].includes(window.oceanTour?.status) && !(waiting && window.oceanTour?.status === 'travel');
  const hot = leading ? null : waiting && placed[waiting] ? waiting : near && placed[near] ? near : pointed;
  if (closed && closed !== hot) closed = null;
  if (hot && hot !== closed) { if (hot !== shown) { shown = hot; fill(hot, controls); } hotAt = clock; why = hot === waiting ? 'tour' : hot === near ? 'near' : 'hover'; }
  // The site lit on the bottom (set-pieces.js focus): the one pointed at, wherever it is, else the one whose card is up.
  const player = state?.playerPosition, close = shown && player && within(shown, positionOf(controls, shown), player);
  const lit = pointed && !leading ? pointed : shown && close && clock - hotAt <= LINGER && shown !== closed ? shown : null;
  if (lit !== litSite) { litSite = lit; controls.setPieces?.focus?.(lit); }
  const spot = shown && placed[shown];
  if (!shown || !spot || shown === closed || clock - hotAt > LINGER) { hide(); if (shown && clock - hotAt > LINGER) shown = null; return; }
  if (!close && waiting !== shown) { hide(); return; }
  // Where the card goes: one place, fixed in the water over the site (lift m above its middle), drawn facing the view
  // (the owner's notes, round 15: it used to choose between several places on screen, and jumped between them). Out of
  // view, it is not there; looked at again while it still lingers, it is back where it was.
  if (!spot.anchor) { hide(); return; }
  pinned = { id: shown, point: positionOf(controls, shown) };
  if (!controls.onDraw) place(camera);
  // Highlighted while it is pointed at, waited at or in reach; fading meanwhile once it is only lingering.
  const live = clock - hotAt < .3;
  const key = `${shown}|${why}|${live}|${waiting === shown}|${window.oceanTour?.status}|${touch()}|${compact.matches}`;
  if (key !== drawn) {
    if (card.dataset.work !== 'true') fill(shown, controls);
    drawn = key; card.dataset.hot = String(live); card.dataset.why = why;
    // Continue at a stop the tour waits at; at its ending, Surface (the owner's notes, round 14: with only Read it on the
    // résumé's card there was no way up from it once the résumé was closed).
    const status = window.oceanTour?.status, next = part('[data-site="next"]');
    const ending = shown === 'resume' && status === 'done';
    const readButton = part('[data-site="read"]');
    readButton.firstChild.textContent = ending ? 'Open résumé ' : shown === 'projects' && compact.matches ? 'See all seven ' : 'Read more ';
    next.hidden = waiting !== shown || (status !== 'dwell' && status !== 'done');
    next.dataset.act = status === 'done' ? 'surface' : 'next'; next.firstChild.textContent = status === 'done' ? 'Surface ' : 'Next ';
    for (const kbd of card.querySelectorAll('kbd')) kbd.hidden = touch();
  }
  if (card.dataset.show !== 'true') { card.dataset.show = 'true'; card.inert = false; place(camera); workAt = clock; }
  // The wreck's card turns to its next project, unless one was picked, the card is pointed at or motion is reduced.
  if (card.dataset.work === 'true' && shown === 'projects' && WORK.length > 1 && !picked && !(window.oceanDiagnostics?.reducedMotion ?? still.matches) && clock - workAt > TURN && !card.matches(':hover,:focus-within')) { work = (work + 1) % WORK.length; workAt = clock; paintWork(); }
  if (document.body.dataset.siteCard !== shown) { document.body.dataset.siteCard = shown; dispatchEvent(new CustomEvent('oceansitecard', { detail: shown })); }
  const fading = String(clock - hotAt > LINGER - 1.2);
  if (card.dataset.fading !== fading) card.dataset.fading = fading;
});

// Where the card stands on screen this frame: placed after the scene is drawn, with the camera it was drawn with
// (oceanControls.onDraw). Its anchor out of view, it is out of sight at once, not left at the edge.
let pinned = null, cardHeight = 0, cardWidth = 0, lastTransform = '';
function place(camera) {
  if (!pinned?.point || card.dataset.show !== 'true') return;
  const spot = project(camera, pinned.id, pinned.point), anchor = spot?.anchor;
  const out = String(!anchor);
  if (card.dataset.out !== out) card.dataset.out = out;
  if (!anchor) return;
  // Further off it is drawn smaller, as a thing in the water would be, down to SMALLEST of its size.
  // Close under the site, with too little room over it, it is drawn smaller still to stand where it is (down to FIT), and
  // only then slides down to stay on screen.
  // On a touch screen it is the small card already, and never drawn smaller: its keys stay a finger wide.
  const full = cardHeight || 300, room = (anchor.y - EDGE) / (full + TAIL), least = fingers() ? 1 : SMALLEST;
  const size = least >= 1 ? 1 : Math.max(FIT, Math.min(1, Math.max(least, NEAR_SIZE / anchor.distance), room));
  // Leave the phone's depth and menu row clear at a guided stop. Clamp the
  // projected card to its screen edge, keeping both actions within reach.
  const guidedPhone = compact.matches && why === 'tour';
  const y = Math.max(anchor.y, (guidedPhone ? 64 : EDGE) + (full + TAIL) * size);
  const side = cardWidth / 2 + EDGE;
  const x = guidedPhone ? Math.min(screen.viewportWidth - side, Math.max(side, anchor.x)) : anchor.x;
  const transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${size.toFixed(3)}) translate(-50%, calc(-100% - ${TAIL}px))`;
  if (transform !== lastTransform) card.style.transform = lastTransform = transform;
}
const hookDraw = () => { const controls = window.oceanControls; if (controls?.onDraw) controls.onDraw(place); else setTimeout(hookDraw, 250); };
hookDraw();
// Its height, read only when what is on it changes (not every frame).
new ResizeObserver(() => {
  cardHeight = card.offsetHeight; cardWidth = card.offsetWidth;
  // A project image can change the height between draws, even while paused.
  const camera = window.oceanControls?.getCamera?.();
  if (camera) place(camera);
}).observe(card);

// The compact wreck is a directory. Restore the selected project and its
// chips again if the viewport becomes wide without leaving the stop.
compact.addEventListener('change', () => {
  if (shown && window.oceanControls) fill(shown, window.oceanControls);
});

function read() {
  const id = shown; if (!id) return;
  reading = true;
  const entry = entryFor(id);
  if (window.oceanLandmarks?.openSite) window.oceanLandmarks.openSite(id, window.oceanTour?.opens?.(id) ?? id, entry);
  else window.oceanArchive?.open?.(id, entry);
}
// A project picked by hand (its chip, or Tab): the card stays on it, and stops turning.
function pick(index) {
  work = (index + WORK.length) % WORK.length; picked = true; workAt = clock; card.setAttribute('aria-live', 'polite'); paintWork();
  track('project_previewed', { project_id: WORK[work].id });
}
// Tab turns the wreck's card to its next project, Shift+Tab to the one before, while the view has the keyboard (the
// scene, or nothing, is focused: under water that is the usual case). With the focus on a chip, Tab moves along the
// chips as it does anywhere, and the chip it lands on is picked. Elsewhere on the page Tab is left alone.
addEventListener('keydown', event => {
  if (event.key !== 'Tab' || compact.matches || event.ctrlKey || event.metaKey || event.altKey || shown !== 'projects' || card.dataset.show !== 'true' || WORK.length < 2) return;
  if (document.querySelector('dialog[open]') || document.body.dataset.menu === 'open') return;
  const focus = document.activeElement;
  if (focus && focus !== document.body && focus.id !== 'world') return;
  event.preventDefault(); pick(work + (event.shiftKey ? -1 : 1));
});
card.addEventListener('focusin', event => { const chip = event.target.closest?.('button[data-work]'); if (chip && Number(chip.dataset.work) !== work) pick(Number(chip.dataset.work)); });
// The project the wreck's card is showing, for whatever opens the wreck while it is up (its own Open it, the tour's
// Read it, F): the page opens on that project, and leads on to the rest.
const entryFor = id => id === 'projects' && compact.matches ? 'all' : id === 'projects' && shown === 'projects' && WORK.length && (card.dataset.show === 'true' || reading) ? WORK[work].id : null;
card.addEventListener('click', event => {
  const action = event.target.closest('button[data-site],button[data-work],.site-card-close');
  if (!action) return;
  if (action.dataset.work) { pick(Number(action.dataset.work)); return; }
  if (action.classList.contains('site-card-close')) { closed = shown; hide(); }
  else if (action.dataset.site === 'read') read();
  else if (action.dataset.site === 'next') { if (action.dataset.act === 'surface') window.oceanTour?.surface?.(); else window.oceanTour?.next?.(); }
  document.querySelector('#world')?.focus({ preventScroll: true });
});
// F reads the site the card is on when it is up only because it is pointed at: in reach the site's own prompt
// (landmark-interactions.js) and at a tour stop the tour (guided-dive.js) already answer F.
addEventListener('keydown', event => {
  if (event.code !== 'KeyF' || event.repeat || card.dataset.show !== 'true' || why !== 'hover' || window.oceanDiagnostics?.nearbyLandmark || tourSite()) return;
  if (event.target.closest?.('input,textarea,select,[contenteditable="true"]') || document.querySelector('dialog[open]')) return;
  event.preventDefault(); read();
});
window.oceanSiteCard = { get shown() { return card.dataset.show === 'true' || reading ? shown : null; }, get why() { return why; }, entryFor, get work() { return WORK.map(entry => entry.id); } };
