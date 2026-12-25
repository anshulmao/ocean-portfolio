import { phoneLayout } from './mobile-surface.js';
// The diver at the surface is Anshul. Pointing at them (the cursor, or the crosshair while looking around) lights
// them up a little; a click or a tap opens a short profile card over their head. The light is two uniforms the diver's
// materials already have (ocean-look.js: the rim and the flat glow), so no shader is rebuilt for it.
import * as THREE from './vendor/three.module.min.js';
import { PORTFOLIO_CONTENT, PORTFOLIO_MEDIA } from './portfolio-content.js';
import { track } from './analytics.js';

// How much rim light and lift the highlight adds at full strength, and how fast it comes and goes (1/s).
const RIM_LIFT = 1.26, GLOW_LIFT = new THREE.Color(.13, .235, .25), EASE = 9;
// The hit box is the rig's own bounds, a little larger (in the rig's units, about a metre to the head) so the head and
// shoulders are easy to point at. Anything under the waterline (the diver's root sits at the wave height, world.js)
// does not count: that is water on screen.
const PAD = .1, BELOW_WATER = .08;
// The card keeps this far from the screen's edges and this far above the diver's head (px).
const EDGE = 12, LIFT = 18;
// A touch screen has no hover, so there the diver invites a tap: a ring pulses from the head every PULSE seconds and the
// rim light breathes with it, from INVITE_AFTER seconds into the surface until the card has been opened once (MET, kept).
const PULSE = 2.2, INVITE_AFTER = 1.5, MET = 'ocean-diver-met';
// The head and mask, in the rig's units, from the top of its bounds down (diver.js).
const HEAD = .5;
const touchInput = () => document.documentElement.dataset.input === 'touch' || (!document.documentElement.dataset.input && matchMedia('(pointer: coarse)').matches);

export function createDiverProfile({ diver, camera, canvas, glow, available, setInterfaceOpen, open: openSection, reducedMotion, wake, keepLooking, recapture, isExploring }) {
  const about = PORTFOLIO_CONTENT.about.entries.find(entry => entry.id === 'overview') || {};
  const portrait = PORTFOLIO_MEDIA.overview || {};
  const fullName = portrait.caption || about.name || 'Anshul';
  const links = about.links || [];

  const card = document.createElement('section');
  const bar = document.querySelector('.site-bar');
  card.id = 'diver-profile'; card.className = 'diver-profile w-card'; card.hidden = true; card.tabIndex = -1;
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'diver-profile-name');
  // Two pages (round 19, the owner's notes): About me, as ever, and Last dive, the dive log in small, which
  // surface-ending.js hands over when a dive ends (setDive). Until there has been a dive the card is the one page and
  // has no tabs. After one, Last dive is the page it opens on, and the tabs turn between the two, so the dive's card
  // and the profile are one card in one place over the diver, never two side by side.
  card.innerHTML = `<button type="button" class="w-btn w-round w-bare diver-profile-close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
  <div class="diver-profile-bar"><div class="diver-profile-tabs" role="tablist" aria-label="Pages" hidden><button type="button" role="tab" id="diver-profile-tab-dive" data-page="dive" aria-controls="diver-profile-page-dive">Last dive</button><button type="button" role="tab" id="diver-profile-tab-about" data-page="about" aria-controls="diver-profile-page-about">About me</button></div>
  <button type="button" class="diver-profile-theme" role="switch" aria-checked="false" aria-label="Dark mode"><span class="diver-profile-theme-track" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/></svg><svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg><i></i></span></button></div>
  <div class="diver-profile-page" id="diver-profile-page-dive" role="tabpanel" aria-labelledby="diver-profile-tab-dive" hidden></div>
  <div class="diver-profile-page" id="diver-profile-page-about" role="tabpanel" aria-labelledby="diver-profile-tab-about">
  <header class="diver-profile-head"><img alt="" width="72" height="72" decoding="async"><div><p class="diver-profile-kicker">Hi, I’m</p><h2 id="diver-profile-name"></h2><p class="diver-profile-role"></p><p class="diver-profile-base"></p></div></header>
  <p class="diver-profile-body"></p>
  <p class="diver-profile-note"></p>
  <footer class="diver-profile-actions"><button type="button" class="w-btn w-go diver-profile-more" data-section="profile">More about me</button><button type="button" class="w-btn diver-profile-resume" data-section="resume">Résumé</button><span class="diver-profile-links"></span></footer>
  </div>
  <i class="diver-profile-tail" aria-hidden="true"></i>`;
  const tabs = card.querySelector('.diver-profile-tabs'), pages = { dive: card.querySelector('#diver-profile-page-dive'), about: card.querySelector('#diver-profile-page-about') };
  let page = 'about', hasDive = false, inviteLastDive = false;
  function showPage(name) {
    page = name === 'dive' && hasDive ? 'dive' : 'about';
    for (const [id, node] of Object.entries(pages)) node.hidden = id !== page;
    for (const tab of tabs.querySelectorAll('[role="tab"]')) { const on = tab.dataset.page === page; tab.setAttribute('aria-selected', String(on)); tab.tabIndex = on ? 0 : -1; }
    card.setAttribute('aria-labelledby', page === 'dive' ? 'diver-profile-tab-dive' : 'diver-profile-name');
    card.dataset.page = page;
    if (shown) { place(); document.body.dataset.profilePage = page; }
  }
  // The dive's page: its content (a node), or null for none.
  function setDive(node) {
    hasDive = Boolean(node);
    inviteLastDive = hasDive && phoneLayout.matches;
    availableFor = 0;
    pages.dive.replaceChildren(...(node ? [node] : [])); tabs.hidden = !hasDive;
    showPage(hasDive ? 'dive' : 'about');
  }
  // Light or dark (round 21, the owner's notes): a small sliding switch on the card. A press anywhere on it turns it
  // over. The interface's palette follows the sky (tokens.css: pale by day, deep at night; world.js paintTheme), so
  // the switch asks for the day or the night sky through the scene's own preset buttons, and reads the theme back
  // from the page, whatever else changed it.
  const themeSwitch = card.querySelector('.diver-profile-theme'), root = document.documentElement;
  const paintThemeSwitch = () => themeSwitch.setAttribute('aria-checked', String(root.dataset.theme === 'night'));
  themeSwitch.addEventListener('click', () => { document.getElementById(root.dataset.theme === 'night' ? 'day' : 'night')?.click(); paintThemeSwitch(); wake(); });
  new MutationObserver(paintThemeSwitch).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  paintThemeSwitch();
  tabs.addEventListener('click', event => { const tab = event.target.closest('[role="tab"]'); if (tab) showPage(tab.dataset.page); });
  // Left and right turn the page, as on any set of tabs.
  tabs.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault(); showPage(page === 'dive' ? 'about' : 'dive'); tabs.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  });
  card.querySelector('h2').textContent = fullName;
  card.querySelector('.diver-profile-role').textContent = about.role || '';
  card.querySelector('.diver-profile-base').textContent = about.base || '';
  card.querySelector('.diver-profile-body').textContent = about.body?.[0] || about.summary || '';
  card.querySelector('.diver-profile-note').textContent = about.body?.[1] || '';
  const linkRow = card.querySelector('.diver-profile-links');
  for (const link of links) {
    const a = document.createElement('a');
    a.href = link.url; a.textContent = link.label;
    if (!link.url.startsWith('mailto:')) { a.target = '_blank'; a.rel = 'noopener'; }
    linkRow.append(a);
  }
  // A small label over the diver while they are pointed at, so the click has a promise.
  const hint = document.createElement('div');
  hint.className = 'diver-profile-hint'; hint.hidden = true; hint.setAttribute('aria-hidden', 'true');
  hint.textContent = 'Say hi to Anshul';
  const ping = document.createElement('div');
  ping.className = 'diver-profile-ping'; ping.hidden = true; ping.setAttribute('aria-hidden', 'true');
  ping.style.setProperty('--pulse', `${PULSE}s`);
  document.body.append(card, hint, ping);
  let met = false;
  try { met = localStorage.getItem(MET) === '1'; } catch {}

  // The materials whose rim and glow carry the highlight, with the rim each started with.
  const lit = new Map();
  const collect = material => { const own = material?.userData?.lookUniforms; if (own && !lit.has(own)) lit.set(own, own.uLookRim.value); };
  diver.root.traverse(node => { for (const material of [].concat(node.material || [])) collect(material); });
  for (const material of Object.values(diver.materials || {})) collect(material);

  // The rig's bounds in its own frame, measured once (in the bind pose: close enough to point at).
  const bounds = new THREE.Box3(), target = new THREE.Box3(), part = new THREE.Box3(), toLocal = new THREE.Matrix4(), relative = new THREE.Matrix4();
  function measure() {
    diver.root.updateMatrixWorld(true);
    toLocal.copy(diver.root.matrixWorld).invert();
    bounds.makeEmpty();
    diver.root.traverse(node => {
      if (!node.isMesh || !node.geometry) return;
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
      bounds.union(part.copy(node.geometry.boundingBox).applyMatrix4(relative.multiplyMatrices(toLocal, node.matrixWorld)));
    });
    target.copy(bounds).expandByScalar(PAD);
  }
  measure();

  const ray = new THREE.Ray(), hit = new THREE.Vector3(), head = new THREE.Vector3(), ndc = new THREE.Vector3();
  // Is the diver under this point of the screen (client pixels)?
  function over(x, y) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    ray.origin.setFromMatrixPosition(camera.matrixWorld);
    ray.direction.set((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1, .5).unproject(camera).sub(ray.origin).normalize();
    ray.applyMatrix4(toLocal.copy(diver.root.matrixWorld).invert());
    if (!ray.intersectBox(target, hit)) return false;
    return hit.applyMatrix4(diver.root.matrixWorld).y > diver.root.position.y - BELOW_WATER;
  }

  // DRIFT: how far (px) the diver may move on screen under the card before it is placed again while it follows.
  const FOLLOW = 8, STILL = 1.2, DRIFT = 14; let follow = 0, still = 0, placed = { x: 0, y: 0 };
  let clearCheck = 0, fromFreeLook = false, inviting = false, availableFor = 0, pointer = null, hovered = false, shown = false, amount = 0, lifted = false, time = 0, returnFocus = null;
  const locked = () => document.pointerLockElement === canvas;
  const centre = () => { const rect = canvas.getBoundingClientRect(); return [rect.left + rect.width / 2, rect.top + rect.height / 2]; };
  // The hit test runs in update(): with the ocean paused the frames stop, so a move or a leave asks for one.
  canvas.addEventListener('pointermove', event => { pointer = event.pointerType === 'mouse' && !locked() ? [event.clientX, event.clientY] : null; wake(); }, { passive: true });
  canvas.addEventListener('pointerleave', () => { pointer = null; wake(); }, { passive: true });
  // Ahead of exploration.js's own pointerdown on the canvas (which takes the mouse to look around, or starts a look drag
  // on touch): a press on the diver is kept from it, and the click that ends the press opens the card. Opening on the
  // press itself put the card under a finger whose click was still to come, and that click landed on the card.
  let press = null;
  document.addEventListener('pointerdown', event => {
    press = null;
    if (event.target !== canvas || !available() || event.button > 0) return;
    const [x, y] = locked() ? centre() : [event.clientX, event.clientY];
    if (!over(x, y)) return;
    event.stopPropagation(); event.preventDefault();
    press = { x: event.clientX, y: event.clientY, at: performance.now() };
  }, { capture: true });
  canvas.addEventListener('click', event => {
    const pressed = press; press = null;
    if (!pressed || performance.now() - pressed.at > 800) return;
    if (!locked() && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 14) return;
    open();
  });
  // A press anywhere else closes it; so does Escape.
  document.addEventListener('pointerdown', event => { if (shown && !card.contains(event.target) && event.target !== canvas) close(false); }, { capture: true });
  // A press on the ocean closes the card; one that came from the crosshair takes the mouse straight back (a press may).
  canvas.addEventListener('pointerdown', () => { if (shown) close(false, 'press'); });
  // Ahead of every other Escape (hud.js opens Settings on one, exploration.js asks for a recapture): this one only closes the card.
  addEventListener('keydown', event => { if (shown && event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); if (!event.repeat) close(); } }, { capture: true });
  card.querySelector('.diver-profile-close').addEventListener('click', () => close(true, 'press'));
  for (const button of card.querySelectorAll('[data-section]')) button.addEventListener('click', () => { close(false); openSection(button.dataset.section); });

  // which: the page to open on ('dive' or 'about'); left out, Last dive when there is one. A card already open turns
  // to the page asked for.
  function open(which) {
    if (shown) { if (which) showPage(which); return true; }
    if (!available()) return false;
    inviteLastDive = false;
    showPage(which ?? (hasDive ? 'dive' : 'about'));
    track('profile_opened', { input: touchInput() ? 'touch' : locked() ? 'crosshair' : 'mouse' });
    if (!met) { met = true; try { localStorage.setItem(MET, '1'); } catch {} }
    const img = card.querySelector('img');
    if (!img.getAttribute('src') && portrait.src) { img.src = portrait.src; img.alt = portrait.alt || ''; }
    returnFocus = document.activeElement;
    // Remember drag/touch free look as well as pointer lock before opening the card
    // suspends navigation. The hero stays hidden until a separate Escape leaves free look.
    fromFreeLook = locked() || Boolean(isExploring?.());
    shown = true; card.hidden = false; hint.hidden = true;
    document.body.dataset.profile = 'open'; document.body.dataset.profilePage = page;
    if (fromFreeLook) keepLooking?.(true);
    setInterfaceOpen(true);
    place(); placed = anchor(); follow = FOLLOW; still = 0;
    card.focus({ preventScroll: true });
    wake();
    return true;
  }
  // how: 'press' when a click or tap closed it, which may take the mouse again; Escape and the rest may not (a browser
  // grants no pointer lock on Escape), so they resume drag/keyboard look until the next click captures the mouse.
  function close(restore = true, how = 'key') {
    if (!shown) return;
    shown = false; card.hidden = true;
    delete document.body.dataset.profile; delete document.body.dataset.profilePage;
    setInterfaceOpen(false);
    if (fromFreeLook) {
      fromFreeLook = false;
      keepLooking?.(true);
      recapture?.({pointerLock: how === 'press'});
      if (how === 'press') restore = false;
    }
    if (restore && returnFocus?.isConnected && returnFocus !== document.body) returnFocus.focus({ preventScroll: true });
    else if (restore) canvas.focus({ preventScroll: true });
    returnFocus = null;
    wake();
  }

  // A point on the diver's centre line, on screen: by default just over the head; share 0 is the bottom of the rig.
  function anchor(share = 1) { return local(THREE.MathUtils.lerp(bounds.min.y, bounds.max.y, share)); }
  // The same at a height in the rig's own units.
  function local(y) {
    head.set((bounds.min.x + bounds.max.x) / 2, y, (bounds.min.z + bounds.max.z) / 2).applyMatrix4(diver.root.matrixWorld);
    ndc.copy(head).project(camera);
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + (ndc.x + 1) / 2 * rect.width, y: rect.top + (1 - ndc.y) / 2 * rect.height, behind: ndc.z > 1 };
  }
  function place() {
    // Keep the card below the section bar on short screens and let its content scroll.
    const ceiling = Math.max(EDGE, Math.ceil((bar?.getBoundingClientRect().bottom ?? 0) + 8));
    card.style.maxHeight = `${innerHeight - ceiling - EDGE}px`;
    const { x, y } = anchor(), width = card.offsetWidth, height = card.offsetHeight;
    const left = Math.min(Math.max(EDGE, x - width / 2), innerWidth - width - EDGE);
    const top = Math.min(Math.max(ceiling, y - LIFT - height), innerHeight - height - EDGE);
    card.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
    // The tail points at the head while the card sits above it, and hides when the card had to be pushed down onto it.
    card.style.setProperty('--tail', `${Math.round(Math.min(Math.max(x - left, 24), width - 24))}px`);
    card.dataset.tail = String(top + height <= y - 4);
  }

  function update(dt) {
    time += dt;
    const can = available();
    if (shown && !can) close(false);
    // The card opens over the diver's head and then stays put while the diver bobs under it. Opened as the view is
    // still coming round to the surface (after a dive it opens by itself, round 21: it stood in the middle of the
    // screen, where the diver had been a moment before), it keeps to the head until the diver has held still on
    // screen for STILL seconds, FOLLOW seconds at most, and stays put from then.
    if (shown && follow > 0) {
      follow -= dt;
      const now = anchor(), moved = Math.hypot(now.x - placed.x, now.y - placed.y);
      if (moved > DRIFT) { placed = now; still = 0; place(); } else if ((still += dt) > STILL) follow = 0;
    }
    let pointed = false;
    if (can && !shown) {
      if (locked()) pointed = over(...centre());
      else if (pointer) pointed = over(pointer[0], pointer[1]);
    }
    if (pointed !== hovered) {
      hovered = pointed;
      canvas.style.cursor = hovered && !locked() ? 'pointer' : '';
      hint.hidden = !(hovered || inviting);
      // Placed once as it appears, like the card: neither rides the swell with the diver.
      if (hovered) { const { x, y } = anchor(); hint.style.translate = `${Math.round(x)}px ${Math.round(y - 10)}px`; }
      if (diagnostics) diagnostics.hovered = hovered;
    }
    // The invitation, on a touch screen that has not met the diver yet: placed once as it appears, like the card.
    availableFor = can && !shown ? availableFor + dt : 0;
    const cue = inviteLastDive || (!hasDive && !met && touchInput());
    const invite = cue && availableFor > INVITE_AFTER && availableFor < INVITE_AFTER + 2 * PULSE;
    if (invite !== inviting) {
      inviting = invite; ping.hidden = !invite; ping.dataset.still = String(reducedMotion());
      hint.textContent = hasDive ? 'Your last dive' : invite ? 'Tap to say hi' : 'Say hi to Anshul';
      hint.hidden = !(invite || hovered);
    }
    // Unlike the card, the invitation rides with the head: it marks what to tap, and the surface view is still settling
    // (the diver drifts some 40 px down the screen) in the first seconds it shows.
    if (inviting) {
      const top = anchor(), middle = local(bounds.max.y - HEAD / 2), chin = local(bounds.max.y - HEAD), size = Math.max(56, Math.abs(chin.y - top.y) * 1.9);
      ping.style.translate = `${Math.round(middle.x)}px ${Math.round(middle.y)}px`; ping.style.setProperty('--size', `${Math.round(size)}px`);
      hint.style.translate = `${Math.round(top.x)}px ${Math.round(top.y - 10)}px`;
      // On a short screen the label can reach the hero's links: then the ring says it alone (checked a few times a second).
      if ((clearCheck -= dt) <= 0) {
        clearCheck = .3; hint.hidden = false;
        const label = hint.getBoundingClientRect();
        hint.hidden = [...document.querySelectorAll('.hero :is(a,button)')].some(el => { const r = el.getBoundingClientRect(); return r.width && label.left < r.right && label.right > r.left && label.top < r.bottom + 6 && label.bottom > r.top - 6; });
      }
    }
    const goal = hovered || shown ? 1 : 0;
    // Eased in a moving scene; at once in a paused one, whose frames stop before an ease could finish.
    if (amount !== goal) { amount = reducedMotion() ? goal : amount + (goal - amount) * (1 - Math.exp(-dt * EASE)); if (Math.abs(goal - amount) < .005) amount = goal; }
    // The glow is worked out afresh every frame (world.js: lookGlowAt), so the lift is added on top each time.
    // While inviting, the light swells with each ring (in step with the CSS animation's period) and fades between them.
    const swell = inviting && !reducedMotion() ? .55 * Math.sin(Math.PI * ((time % PULSE) / PULSE)) ** 2 : 0, lift = Math.max(amount, swell);
    if (lift > 0 || lifted) {
      const breathe = reducedMotion() ? 1 : .85 + .15 * Math.sin(time * 3.2);
      for (const [own, base] of lit) own.uLookRim.value = base + lift * RIM_LIFT * breathe;
      glow?.add(scratch.copy(GLOW_LIFT).multiplyScalar(lift));
      lifted = lift > 0;
    }
  }
  // The card stays where it opened while the diver bobs under it; only a new size of window moves it.
  addEventListener('resize', () => { if (shown) place(); });
  const scratch = new THREE.Color();
  const diagnostics = { hovered: false, get inviting() { return inviting; } };

  return {
    update, open, close, diagnostics, setDive, showPage,
    get isOpen() { return shown; }, get page() { return page; },
    // Where the diver is on screen (client pixels), for tests and for anyone pointing at them.
    screenPoint(share = .9) { const { x, y } = anchor(share); return [x, y]; },
  };
}
