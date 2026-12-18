import * as THREE from './vendor/three.module.min.js';
import { LANDMARKS, RESUME_SITE } from './reef.js';
import { FIELD_STATION, fieldStationOffTour } from './field-station.js';
import { icon } from './ui-icons.js';
import * as archive from './archive.js';
import { onTick, ui } from './ui-ticker.js';

const prompt = document.querySelector('#interact-prompt');
const panel = document.querySelector('#landmark-dialog');
const credits = document.querySelector('#credits-dialog');
const station = document.querySelector('#field-station-dialog');
const point = new THREE.Vector3(), ray = new THREE.Ray(), direction = new THREE.Vector3(), hit = new THREE.Vector3();
let eligible = null, opened = null, returnFocus = null, lifting = 0;
// The most the records wait for a landmark's reveal before they open (s): the helmet's bubbles, the trawler's lights,
// the nautilus's chambers and the slate's turn all run about a second (landmark-builds.js).
const REVEAL_WAIT = 1.6;
// Everything that can be opened where it stands: the three sites, and the résumé slate on the descent line.
const READABLE = [...LANDMARKS, RESUME_SITE, FIELD_STATION];

function clearSight(start, end, controls) {
  const world = controls.reef?.userData.collisions;
  if (!world) return true;
  if (world.segmentClear) return world.segmentClear(start, end, .05);
  direction.copy(end).sub(start); const distance = direction.length();
  ray.set(start, direction.normalize());
  for (const item of world.boxes || []) {
    const intersection = ray.intersectBox(item.box, hit);
    if (intersection && start.distanceTo(intersection) > .1 && start.distanceTo(intersection) < distance - .65) return false;
  }
  return true;
}

const archiveToggle = document.querySelector('#archive-toggle');
document.querySelector('#dive-computer-toggle > span')?.replaceChildren(icon('computer'));
archiveToggle.prepend(icon('resume'));

// Opens the records from a landmark (F), the HUD button, the surface link, a URL
// hash or window.oceanArchive. Reading is allowed at the surface as well as on a
// dive, and still works when the 3D scene never became available. A landmark or a
// link opens its own section; the button and the surface link have no target, so
// they open the at-a-glance view. Nothing here waits on a download before it opens.
function openArchive(id, fromWaypoint=false, entry=null, site=id) {
  const controls = window.oceanControls;
  if (controls?.getTransition() || controls?.getMode() === 'transition' || panel.open || credits.open || station.open || lifting) return false;
  if (!fromWaypoint) opened = null;
  returnFocus = document.activeElement;controls?.setInterfaceOpen(true);
  // The landmark plays its reveal first, and the records open once it has (the diver holds still meanwhile).
  const reveal = fromWaypoint ? controls?.models?.interact(site,true) : 0;
  if (typeof reveal === 'number' && reveal > 0) {
    prompt.hidden = true;
    lifting = setTimeout(() => { lifting = 0; showRecords(id, entry); }, Math.min(reveal, REVEAL_WAIT) * 1000);
    return true;
  }
  return showRecords(id, entry);
}
// Takes the mouse back for the view after the records close on a dive. False where that is not wanted: at the surface,
// on a touch screen, or with mouse capture switched off in Settings.
function aimAgain(controls) {
  const canvas = document.querySelector('#world');
  if (!controls || !canvas || controls.getMode() !== 'diver' || controls.getTransition() || document.documentElement.dataset.input === 'touch' || controls.settings?.pointerLock === false) return false;
  if (!controls.recapture?.()) return false;
  // Refused: back to the prompt that asks for a click, rather than a view that follows nothing.
  setTimeout(() => {
    if (document.pointerLockElement === canvas || panel.open || credits.open || station.open || controls.getMode() !== 'diver' || controls.nav?.suspended) return;
    controls.setInterfaceOpen(false); document.querySelector('#capture-hint')?.focus({ preventScroll: true });
  }, 450);
  return true;
}
function showRecords(id, entry) {
  prompt.hidden = true;panel.showModal();
  // Rendered after the dialog is laid out so the entry can be scrolled into place.
  archive.show(id, entry, {force:true});
  if (window.oceanDiagnostics) window.oceanDiagnostics.interaction = archive.current().section;
  panel.querySelector('.dialog-close').focus({preventScroll:true});
  return true;
}
archiveToggle.addEventListener('click', () => openArchive(archive.GLANCE));
function interact() {
  const controls = window.oceanControls;
  if (!controls || !eligible || controls.getMode() !== 'diver' || controls.getTransition() || panel.open || credits.open) return;
  if (eligible === FIELD_STATION) {
    if (ui.dialog || !fieldStationOffTour(window.oceanTour?.status)) return;
    returnFocus = document.activeElement;
    controls.setInterfaceOpen(true);
    controls.models?.interact(FIELD_STATION.id, true);
    prompt.hidden = true;
    station.showModal();
    station.querySelector('.dialog-close').focus({preventScroll:true});
    return;
  }
  opened = eligible;
  // On the guided dive a site can open another page of the records (the helmet opens At a glance).
  openArchive(window.oceanTour?.opens?.(opened.id) ?? opened.id,true,window.oceanSiteCard?.entryFor?.(opened.id) ?? null,opened.id);
}
// The expedition key handler runs in capture phase so it can prioritize a
// nearby portfolio site over an artifact. Keeping the same eligibility check
// here avoids depending on which key listener runs first.
window.oceanLandmarks = { interactNearby() { if (!eligible) return false; interact(); return panel.open || station.open || Boolean(lifting); },
  // A site opened from further off than its own prompt reaches (the guided dive's stops): its reveal plays as from close by.
  openSite(id, page=id, entry=null) { if (id===FIELD_STATION.id) return false; const site = READABLE.find(item => item.id === id); if (!site) return false; opened = site; if (openArchive(page, true, entry, id)) return true; opened = null; return false; } };

// A quiet way in for visitors who would rather read than dive (index.html: the hero's links).
document.getElementById('logbook-link')?.addEventListener('click', () => openArchive('projects'));

window.oceanArchive = {
  // open('log', 'product-manager'): section ids or their hash names; the entry is optional.
  // open() with no section, or 'glance' / 'records', shows the at-a-glance view.
  open(section=archive.GLANCE, entry=null) {
    const id = archive.resolveSection(section) || archive.GLANCE;
    if (panel.open) { archive.show(id, entry); if (window.oceanDiagnostics) window.oceanDiagnostics.interaction = id; return true; }
    return openArchive(id, false, entry);
  },
  close() { if (panel.open) panel.close(); },
  get isOpen() { return panel.open; },
  get current() { return panel.open ? archive.current() : null; },
  // Additions: turn pages across the whole records, list them, link to one, print the summary.
  step(direction=1) { return panel.open ? archive.step(direction < 0 ? -1 : 1) : false; },
  get stops() { return archive.stops(); },
  link(section, entry=null) { return section === undefined ? archive.linkFor() : archive.linkFor(archive.resolveSection(section) || archive.GLANCE, entry); },
  print() { if (panel.open) archive.print(); },
};
// #records, #profile, #log, #finds and #resume open a section once the page is ready; every entry has its
// own link (#profile/rules, #log/product-manager, #finds/sage). archive.js keeps the address in step while reading.
let pendingHash = null, hashDeadline = 0;
function readHash() { pendingHash = archive.parseHash(location.hash); hashDeadline = performance.now() + 15000; }
// Reading does not depend on WebGL or scene readiness. Try immediately; only a
// currently blocked dialog or camera transition needs a short, bounded retry.
let hashTimer = 0;
function openFromHash() {
  clearTimeout(hashTimer);
  if (!pendingHash) return;
  if (window.oceanArchive.open(pendingHash.id, pendingHash.entry)) { pendingHash = null; return; }
  const controls = window.oceanControls;
  const blocked = credits.open || controls?.getTransition() || controls?.getMode() === 'transition';
  if (blocked && performance.now() < hashDeadline) hashTimer = setTimeout(openFromHash, 200);
}
readHash(); openFromHash();
addEventListener('hashchange', () => { readHash(); openFromHash(); });

function close(dialog) { if (dialog.open) dialog.close(); }
// HUD buttons are hidden while a dialog is open and take a frame or two to come
// back, so focus is retried briefly instead of being dropped on the body.
function restoreFocus(target, attempt=0) {
  if (!target?.isConnected || panel.open || credits.open || station.open) return;
  target.focus({preventScroll:true});
  if (document.activeElement !== target && attempt < 6 && [document.body, null].includes(document.activeElement)) setTimeout(() => restoreFocus(target, attempt + 1), 80);
}
for (const dialog of [panel, credits, station]) {
  dialog.querySelector('.dialog-close').addEventListener('click', () => close(dialog));
  dialog.addEventListener('close', () => {
    const controls = window.oceanControls;
    // A close event can arrive after the records were opened again; that newer session keeps its state.
    if (dialog === panel && panel.open) return;
    if (dialog === station && !station.open) {
      controls?.models?.interact(FIELD_STATION.id, false);
      if (!panel.open && !credits.open) controls?.setInterfaceOpen(false);
      if (!aimAgain(controls)) restoreFocus(returnFocus === prompt ? document.querySelector('#world') : returnFocus);
      return;
    }
    if (dialog === panel && opened) controls?.models?.interact(opened.id, false);
    if (dialog === panel) { opened = null; archive.leave(); }
    if (!panel.open && !credits.open) controls?.setInterfaceOpen(false);
    if (window.oceanDiagnostics && !panel.open) window.oceanDiagnostics.interaction = null;
    // On a dive the mouse goes straight back to aiming the view (round 20, the owner's notes: after Escape the cursor
    // stayed free, and the view no longer followed it). A browser gives the mouse back without a click only when the
    // page itself let it go, which is so when the view was being aimed as the page opened; when it refuses (the mouse
    // had been freed with Escape before), the Click to swim prompt is there as before.
    if (dialog === panel && !panel.open && !credits.open && aimAgain(controls)) return;
    // Return to interface mode. Capturing the mouse always needs a fresh click.
    restoreFocus(returnFocus?.isConnected && returnFocus !== document.querySelector('#world') ? returnFocus : document.querySelector('#capture-hint'));
  });
}
// The page's own way out (archive.js draws one at the end of every page).
panel.addEventListener('click', event => { if (event.target.closest?.('.dialog-return')) close(panel); });
prompt.addEventListener('click', interact);
addEventListener('keydown', event => {
  if (event.code !== 'KeyF' || event.repeat || event.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
  if (eligible) { event.preventDefault(); interact(); }
});

let creditsLoaded = false;
document.querySelector('#credits-toggle').addEventListener('click', async () => {
  returnFocus = document.activeElement;
  window.oceanControls?.setInterfaceOpen(true); credits.showModal();
  if (creditsLoaded) return;
  const container = document.querySelector('#model-credits');
  container.textContent = 'Loading creator credits…';
  try {
    const response = await fetch('./assets/models/manifest.json');
    if (!response.ok) throw new Error('Credits unavailable');
    const items = await response.json(); container.replaceChildren();
    // Every model in the ocean is now made in code for this site; the list stays for any attributed model added later.
    if (!items.length) container.textContent = 'Every model in this ocean is made in code for this site: no third-party models to credit.';
    for (const item of items) {
      const entry = document.createElement('p');
      const link = document.createElement('a'); link.href = item.metadata.source;
      link.target = '_blank'; link.rel = 'noopener'; link.textContent = item.metadata.title;
      const creator = document.createElement('span'); creator.textContent = item.metadata.author.replace(/\s*\(https?:\/\/[^)]+\)/, '');
      entry.append(link, creator);if(item.metadata.license){const license=document.createElement('small');license.textContent=item.metadata.license;entry.append(license);} container.append(entry);
    }
    creditsLoaded = true;
  } catch { container.textContent = 'Could not load model credits. Close this panel and open it to try again.'; }
});

// The proximity check runs eight times a second on the interface clock (ui-ticker.js). It reuses its
// vectors, and touches the page only when the prompt appears, disappears or names another landmark.
const player = new THREE.Vector3(), sight = new THREE.Vector3(), promptLabel = prompt.querySelector('span');
let prompted = null;
function setHidden(node, value) { if (node.hidden !== value) node.hidden = value; }
function update() {
  const controls = window.oceanControls, state = window.oceanDiagnostics;
  setHidden(archiveToggle, !state?.submerged || Boolean(controls?.getTransition()));
  eligible = null;
  if (!controls || !state?.ready || controls.getMode() !== 'diver' || controls.getTransition() || panel.open || credits.open || station.open || lifting || ui.panel) {
    setHidden(prompt, true); return;
  }
  if (state.playerPosition) player.fromArray(state.playerPosition); else player.copy(controls.getPlayerPosition());
  const placed = controls.models?.landmarks;
  let nearest = Infinity;
  for (let i = 0; i < READABLE.length; i++) {
    const item = READABLE[i];
    let modelLandmark = null;
    if (placed) for (let j = 0; j < placed.length; j++) if (placed[j].id === item.id) { modelLandmark = placed[j]; break; }
    if (item === FIELD_STATION && (!modelLandmark || !state.landmarksReady || !fieldStationOffTour(window.oceanTour?.status))) continue;
    const target = modelLandmark?.position || item.position;
    if (target?.isVector3) point.copy(target); else point.fromArray(target);
    const range = (modelLandmark?.maxRange || 6) + .6;
    const distance = player.distanceTo(point);
    if (distance > range || distance >= nearest) continue;
    const approach = modelLandmark?.interactionPosition;
    if (!clearSight(player, approach ? sight.fromArray(approach) : point, controls)) continue;
    eligible = item; nearest = distance;
  }
  setHidden(prompt, !eligible);
  // The words follow the input in use (<html data-input>, kept by touch-controls.js): a phone has no F key, so on
  // touch the prompt is the action itself, a button that says what it opens.
  const touch = document.documentElement.dataset.input === 'touch', key = eligible && `${eligible.id}|${touch}`;
  if (eligible && key !== prompted) {
    prompted = key;
    // The same words as the site's card (site-cards.js: Open it), which this stands in for when the card is not up.
    promptLabel.textContent = `Open ${eligible.title}`;
    prompt.setAttribute('aria-label', touch ? `Open ${eligible.title}` : `Open ${eligible.title}. Press F.`);
  }
  state.nearbyLandmark = eligible?.id || null;
}
onTick(update, 8);
