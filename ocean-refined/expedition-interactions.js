import { toDisplayDepth } from './depth-metrics.js';
import * as THREE from './vendor/three.module.min.js';
import { onTick, ui } from './ui-ticker.js';
import { safetyRatingMarkup } from './safety-rating.js';
import { createSafetyStopClock, SAFETY_STOP_SECONDS, inSafetyStopRange } from './safety-stop-clock.js';
import {sendFeedback} from './submissions.js';
import {addPhoto, subjectInView} from './dive-log.js';
import {track} from './analytics.js';
import {REGIONS} from './reef-regions.js';
import {FINDS, createReefFindsInSteps} from './reef-finds.js';
import {seabedHeightAt} from './reef.js';

// Visitor submissions are explicit; photos stay in memory for the dive summary unless shared from there.
const stylesheet = document.createElement('link');
stylesheet.rel = 'stylesheet'; stylesheet.href = new URL('./expedition-interactions.css', import.meta.url).href;
document.head.append(stylesheet);
const ratingStylesheet = document.createElement('link');
ratingStylesheet.rel = 'stylesheet'; ratingStylesheet.href = new URL('./safety-rating.css', import.meta.url).href;
document.head.append(ratingStylesheet);
const dock = document.createElement('aside'); dock.className = 'expedition-tools'; dock.hidden = true;
dock.setAttribute('aria-label', 'Expedition tools');
dock.innerHTML = '<button type="button" data-stop hidden><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2v9m-4-4 4 4 4-4M7 16h18M16 30v-9m-4 4 4-4 4 4"/></svg><span><strong>Safety stop available</strong><small>Hold at 3–5 m · Press <kbd>F</kbd></small></span><output class="stop-offer-time">10s</output><span class="stop-offer-track" aria-hidden="true"><i></i></span></button><button type="button" data-photo hidden>Photo <kbd>C</kbd></button><button type="button" data-inventory hidden>Finds <span data-score>0</span></button>';
const notice = document.createElement('div'); notice.className = 'expedition-notice'; notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite');
// The artifact prompt is a button: on touch it is the only way to collect (there is no F key), and with a mouse a click does the same as F.
const prompt = document.createElement('button'); prompt.type = 'button'; prompt.className = 'artifact-prompt'; prompt.hidden = true;
const touchInput = () => document.documentElement.dataset.input === 'touch';
const dialog = document.createElement('dialog'); dialog.className = 'expedition-dialog'; dialog.setAttribute('aria-labelledby', 'expedition-title');
document.body.append(dock, notice, prompt, dialog);
const score = dock.querySelector('[data-score]'), photoButton = dock.querySelector('[data-photo]'), stopButton = dock.querySelector('[data-stop]');
const deckPhoto = document.querySelector('.touch-deck [data-photo]');
const offerFill = stopButton.querySelector('i'), offerTime = stopButton.querySelector('output');
let offerLeft=0, offerUsed=false, offerSecond=-1,returnOffer=false;
function offerAvailable() { return offerLeft>0&&!dialog.open&&!ui.dialog&&!ui.panel&&!window.oceanControls?.nav?.suspended&&(window.oceanControls?.nav.returnPhase==='offer'||(!window.oceanDiagnostics?.nearbyLandmark&&!nearest)); }
const point = new THREE.Vector3(), artifactPoint = new THREE.Vector3();
// Stable keys keep a reload in this tab from resetting a collecting trip.
let kept=[];
try { kept=JSON.parse(sessionStorage.getItem('reef-keepsakes')||'[]'); }catch{}
const origins=['Shallow shelf','The wreck','Northern slope','Southern slope','The deep ledge'];
const clues={
  compass:'Swim northwest of the helmet and watch for a turning needle.',
  hat:'Search the sand southwest of the wreck for a three-cornered hat.',
  sextant:'Look for a brass arc between the giant clam and the kelp grove.',
  medallion:'Follow the slope north of the soft coral spire for a spinning star.',
  conch:'Look below the nautilus on the sand to its northeast.'
};
const finds=FINDS.map((f,id)=>({...f,id,y:0,area:f.area||origins[id],collected:Array.isArray(kept)&&kept.includes(f.key)}));
let reefFinds = null, mesh = null, nearest = null, active = '', previousFocus = null, heldDepth = 0, noticeLeft = 0, elapsed = 0, photos = 0;
let lastScore = -1, lastPrompt = '', lastSubmerged = null;
let captureSequence = 0, previewTimer = 0;
const photoPreview = document.createElement('div');
photoPreview.className = 'photo-preview'; photoPreview.hidden = true;
photoPreview.setAttribute('aria-hidden', 'true');
photoPreview.innerHTML = '<img alt=""><span>Saved to your dive log</span>';
document.body.append(photoPreview);
function showPhotoPreview(photo, width, height) {
  clearTimeout(previewTimer);
  const image = photoPreview.querySelector('img');
  image.style.aspectRatio = `${width} / ${height}`;
  image.src = photo.url; photoPreview.hidden = false;
  // Named for the animal it is of, when there is one in the frame (dive-log.js subjectInView).
  photoPreview.querySelector('span').textContent = photo.species ? photo.title : 'Saved to your dive log';
  photoPreview.getAnimations().forEach(animation => animation.cancel());
  image.getAnimations().forEach(animation => animation.cancel());
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const rect = image.getBoundingClientRect();
    image.animate([
      {transform: `translate(${innerWidth / 2 - (rect.left + rect.width / 2)}px, ${innerHeight / 2 - (rect.top + rect.height / 2)}px) scale(${innerWidth / rect.width}, ${innerHeight / rect.height})`, filter: 'brightness(1.5)'},
      {transform: 'translate(0, 0) scale(1)', filter: 'brightness(1)', offset: 1}
    ], {duration: 550, easing: 'cubic-bezier(.2, 0, 0, 1)'});
  }
  previewTimer = setTimeout(() => { photoPreview.hidden = true; }, 2000);
}
const stopClock = createSafetyStopClock();
let countdown = null, countdownFill = null, countdownTime = null, completion = null, completionLeft = 0, lastSecond = -1;
function startStopClock() {
  stopClock.start(); lastSecond = -1; completionLeft = 0;
  countdown = dialog.querySelector('.safety-countdown');
  countdownFill = dialog.querySelector('.safety-countdown-fill');
  countdownTime = dialog.querySelector('.safety-countdown-time');
  completion = dialog.querySelector('.safety-complete');
  renderStopClock();
}
function renderStopClock() {
  if (!countdown) return;
  const seconds = Math.ceil(stopClock.remaining);
  if (seconds !== lastSecond) {
    lastSecond = seconds;
    countdownTime.textContent = stopClock.completed ? 'Complete' : `0:${String(seconds).padStart(2,'0')}`;
    countdown.setAttribute('aria-valuenow', String(SAFETY_STOP_SECONDS - seconds));
    countdown.setAttribute('aria-valuetext', stopClock.completed ? 'Safety stop complete' : `${seconds} seconds remaining`);
  }
  countdownFill.style.transform = `scaleX(${stopClock.progress})`;
}
function updateStopClock(dt) {
  if (active !== 'stop' || !dialog.open) return;
  if (completionLeft > 0) { completionLeft -= dt; if (completionLeft <= 0) {completion.hidden = true;if(window.oceanControls?.nav.returnPhase==='stop'){dialog.close();return;}} }
  if (stopClock.advance(dt)) {
    countdown.dataset.complete = 'true'; completion.hidden = false; completionLeft = 2.6;
    dialog.querySelector('.stop-hold').textContent = window.oceanControls?.nav.returnPhase==='stop'?'Stop complete. Continuing to the surface…':'Stop complete.';
    window.dispatchEvent(new CustomEvent('oceansafetystopcomplete'));
  }
  renderStopClock();
}
function say(message) { notice.textContent = message; noticeLeft = 3; }
function begin(title, contents, mode) {
  if (ui.dialog || ui.panel || dialog.open) return false;
  previousFocus = document.activeElement; active = mode;
  dialog.classList.toggle('safety-feedback', mode === 'stop');
  if (mode === 'stop') {
    document.body.dataset.safetyStop = 'true';
    window.oceanControls?.setSafetyStop?.(true);
  }
  window.oceanControls?.setInterfaceOpen(true);
  dialog.innerHTML = `<header><div><small>REEF FIELD NOTES</small><h2 id="expedition-title">${title}</h2></div><button type="button" data-close aria-label="Close dive notes">×</button></header>${contents}`;
  dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close());
  dialog.showModal(); dialog.querySelector('[data-close]').focus(); return true;
}
dialog.addEventListener('close',()=> {
  stopClock.cancel(); countdown = countdownFill = countdownTime = completion = null; completionLeft = 0;
  if (active === 'stop') window.oceanControls?.setSafetyStop?.(false);
  delete document.body.dataset.safetyStop;
  active = ''; window.oceanControls?.setInterfaceOpen(false);
  if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
});
function openStop() {
  const controls = window.oceanControls, state = window.oceanDiagnostics;
  if (dialog.open) { if (active === 'stop') dialog.close(); return; }
  const ascending = controls?.nav?.mode === 'transition' && controls.nav.transition;
  if (!state?.submerged || (!ascending && (controls?.getMode() !== 'diver' || controls?.getTransition()))) return;
  point.copy(controls.getPlayerPosition()); heldDepth = toDisplayDepth(-point.y);
  if (!inSafetyStopRange(heldDepth)) return;
  if (!begin('Safety stop', `<div class="safety-countdown" role="progressbar" aria-label="Safety stop" aria-valuemin="0" aria-valuemax="45" aria-valuenow="0"><div><span>SAFETY STOP</span><strong class="safety-countdown-time">0:45</strong></div><span class="safety-countdown-track"><i class="safety-countdown-fill"></i></span></div>
    <div class="safety-complete" role="status" hidden><span>Safety stop</span><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16"/><path d="m10 18 6 6 11-12"/></svg><span class="sr-only">complete</span></div>
    <p class="stop-hold"><span aria-hidden="true">⌛</span> 45 seconds to pause at ${heldDepth.toFixed(1)} m</p>
    <form id="reef-feedback"><p>Choose a rating to add feedback. Sending is optional.</p>${safetyRatingMarkup()}
    <section class="feedback-details" hidden aria-label="Feedback details">
    <div class="feedback-contact"><label>Name <small>optional</small><input name="name" autocomplete="name" maxlength="100"></label><label>Email address <small>optional</small><input name="email" type="email" autocomplete="email" maxlength="254"></label></div>
    <label>Feedback <small>optional</small><textarea name="feedback" maxlength="2000" rows="3" placeholder="What worked well? What could be clearer?"></textarea></label>
    <p>Your feedback goes to Anshul when you send it. Add your email if you’d like a reply.</p></section><p class="feedback-error" role="alert" hidden></p><div class="feedback-actions"><button type="submit" data-submit class="expedition-primary" hidden>Send feedback</button></div></form>`, 'stop')) return;
  track('feedback_started');
  const form = dialog.querySelector('form');
  offerLeft=0;offerUsed=true;stopButton.hidden=true;
  startStopClock();
  form.addEventListener('change', event => {
    if (event.target.name !== 'rating') return;
    const rating = Number(event.target.value);
    stopClock.pause();
    dialog.querySelector('.stop-hold').textContent = 'Safety stop paused while you share feedback.';
    dialog.querySelector('.feedback-details').hidden = false;
    dialog.querySelector('[type=submit]').hidden = false;
    dialog.querySelectorAll('.star-options label').forEach((label,index)=>label.classList.toggle('rated',index < rating));
  });
  let submissionId = crypto.randomUUID(), lastPayload = '';
  dialog.querySelector('form').addEventListener('submit', async event=> {
    event.preventDefault(); const form = event.currentTarget;
    if (form.dataset.sending === 'true' || !form.reportValidity()) return;
    const data = new FormData(form);
    const error = dialog.querySelector('.feedback-error');
    error.hidden = true;
    const name=String(data.get('name')||'').trim(), email=String(data.get('email')||'').trim();
    const payload = {rating:Number(data.get('rating')),feedback:String(data.get('feedback')||'').trim(),depthMeters:Number(heldDepth.toFixed(1)),contact:name||email?{name,email,consent:true}:null};
    const fingerprint=JSON.stringify(payload);
    if(lastPayload && lastPayload!==fingerprint)submissionId=crypto.randomUUID();
    lastPayload=fingerprint;const record={id:submissionId,...payload};
    const submit=form.querySelector('[type=submit]');
    const fields=[...form.querySelectorAll('input,textarea')];
    form.dataset.sending='true';submit.disabled=true;submit.textContent='Sending feedback…';fields.forEach(field=>field.disabled=true);
    try {
      await sendFeedback(record);
      track('feedback_saved',{rating:record.rating});say('Feedback sent to Anshul. Thank you.');
      if(form.isConnected)dialog.close();
    } catch (failure) {
      if(form.isConnected){error.textContent="Could not send feedback. Try again; your text is still here.";error.hidden=false;}
    } finally {
      delete form.dataset.sending;submit.disabled=false;submit.textContent='Send feedback';fields.forEach(field=>field.disabled=false);
    }
  });
}
function openInventory() {
  const collected = finds.filter(item=>item.collected);
  const missing=finds.filter(item=>!item.collected);
  const cards=[...collected,...missing].map(item=>{
    const region=REGIONS.find(r=>r.name===item.area);
    const hint=region?.clue||clues[item.key];
    return `<li data-found="${item.collected}"><span>${item.collected?'◆':'◇'}</span><b>${item.collected?item.name:item.area}</b><small>${item.collected?'+100':'Unfound'}</small><em>${item.collected?item.line:hint}</em></li>`;
  }).join('');
  begin('Your reef finds',`<p>${collected.length} of ${finds.length} keepsakes · ${collected.length*100} discovery points</p>
    <progress class="find-progress" value="${collected.length}" max="${finds.length}" aria-label="Keepsakes found"></progress>
    <p>${missing.length?'Send a light bloom to reveal nearby keepsakes. Swim close and '+(touchInput()?'tap Collect.':'press F.'):'Collection complete. You recovered every keepsake on the reef.'}</p>
    <ul class="artifact-list">${cards}</ul><p class="feedback-privacy">These virtual keepsakes stay in this tab. Leave the living reef undisturbed.</p>`,'inventory');
}
function collect() {
  if (!nearest || !mesh || dialog.open || ui.dialog || ui.panel) return false;
  if(nearest.collected||!reefFinds.take(nearest.id))return false;
  nearest.collected=true;
  try {sessionStorage.setItem('reef-keepsakes',JSON.stringify(finds.filter(f=>f.collected).map(f=>f.key)));}catch{}
  dispatchEvent(new CustomEvent('oceanfind',{detail:{id:nearest.key,name:nearest.name,area:nearest.area}}));
  track('artifact_collected',{artifact_id:nearest.id});
  const count = finds.filter(item=>item.collected).length;
  say(count === finds.length ? `${nearest.name} · all ${finds.length} found · +100 discovery points` : `${nearest.name} collected · ${count} of ${finds.length} · +100 discovery points`); nearest = null; prompt.hidden = true; return true;
}
function takePhoto() {
  const controls = window.oceanControls, state = window.oceanDiagnostics;
  if (!state?.submerged || state.cameraMode !== 'first' || controls?.getTransition() || ui.dialog || ui.panel) { say('Photos are available in first-person underwater. Press V to change view.'); return; }
  try {
    controls.render();
    // Read once in the same task as the draw; no preserveDrawingBuffer or per-frame GPU readback. The photo is kept in
    // memory for the dive summary (dive-log.js): the full frame for downloading, and a copy small enough to share.
    const canvas = controls.getRenderer().domElement, full = document.createElement('canvas');
    full.width = canvas.width; full.height = canvas.height; full.getContext('2d').drawImage(canvas, 0, 0);
    const ratio = Math.min(1, 1280 / canvas.width, 720 / canvas.height), share = document.createElement('canvas');
    share.width = Math.max(1, Math.round(canvas.width * ratio)); share.height = Math.max(1, Math.round(canvas.height * ratio));
    share.getContext('2d').drawImage(canvas, 0, 0, share.width, share.height);
    // The animal in the frame, read now: by the time the picture is encoded it may have swum on.
    const subject = subjectInView(controls);
    const sequence = ++captureSequence;
    say('Saving photo to your dive log…');
    Promise.all([blobOf(full, .92), blobOf(share, .8).then(blob => blob.size <= 1048576 ? blob : blobOf(share, .6))])
      .then(([large, small]) => {
        const photo = addPhoto(large, small, subject);
        photos++; track('reef_photo_taken');
        if (sequence === captureSequence) { showPhotoPreview(photo, canvas.width, canvas.height); say(subject ? `${subject.name}: photo saved to your dive log.` : 'Photo saved to your dive log.'); }
      }).catch(() => say('Could not save this photo to your dive log. Try taking it again.'));
  } catch { say('Could not take a photo. Wait for the reef to load, then try again.'); }
}
const blobOf = (canvas, quality) => new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('photo')), 'image/jpeg', quality));
let building = false;
function buildArtifacts(controls) {
  const terrain = controls.reef?.userData.terrainHeightAt;
  if (mesh || building || typeof terrain !== 'function') return;
  building = true;
  // They hover over the sand as it is drawn, which can lie above the terrain on a slope.
  const floor = (x,z) => Math.max(terrain(x,z), seabedHeightAt(x,z,false), seabedHeightAt(x,z,true));
  for (const item of finds) item.y = floor(item.x,item.z) + .5;
  // Built a find per task, away from a tap (whenQuiet), and kept hidden until their one shader has been compiled, so
  // neither the building nor the first draw holds up a frame the visitor is waiting on.
  const pause = () => new Promise(resolve => setTimeout(resolve, 30)).then(() => controls.whenQuiet?.());
  createReefFindsInSteps({floor}, pause).then(async built => {
    // Compiled before they join the scene (compileAsync takes the scene's lights only), then shown.
    const renderer = controls.getRenderer?.(), camera = controls.getCamera?.();
    await pause();
    if (renderer?.compileAsync && camera) try { await renderer.compileAsync(built.root, camera, controls.getScene()); } catch {}
    await pause();
    for(const item of finds)if(item.collected){
      built.take(item.id);built.items[item.id].taken=1;built.items[item.id].group.visible=false;
    }
    built.update(0, controls.getPlayerPosition(), Boolean(window.oceanDiagnostics?.submerged)); controls.getScene().add(built.root);
    reefFinds = built; mesh = built.root;
    for (const item of finds) item.y = built.items[item.id].y;
  });
}
onTick(dt=> {
  updateStopClock(dt);
  const controls = window.oceanControls, state = window.oceanDiagnostics;
  if (noticeLeft > 0) { noticeLeft -= dt; if (noticeLeft <= 0) notice.textContent = ''; }
  if (!controls || !state?.ready) return;
  if (!mesh && controls.reef) buildArtifacts(controls);
  const underwater = Boolean(state.submerged);
  if (underwater !== lastSubmerged) { lastSubmerged = underwater; dock.hidden = !underwater; }
  photoButton.disabled = state.cameraMode !== 'first' || Boolean(controls.getTransition());
  deckPhoto?.setAttribute('aria-disabled', String(photoButton.disabled));
  const reading = toDisplayDepth(-controls.getPlayerPosition().y);
  const returning=controls.nav.returnPhase;
  // The offer's hint follows the input in use: the button itself is the action on touch.
  const offerKey=`${returning==='offer'}|${touchInput()}`;
  if(returnOffer!==offerKey){returnOffer=offerKey;stopButton.querySelector('small').innerHTML=touchInput()?(returning==='offer'?'Hold at 3–5 m · tap to stop':'Hold at 3–5 m · tap to begin'):returning==='offer'?'Hold at 3–5 m · <kbd>F</kbd> to stop · <kbd>Esc</kbd> to surface':'Hold at 3–5 m · Press <kbd>F</kbd>';}
  // The guided dive passes through 3–5 m on purpose (the anchor and the shallows) and ends there: no offer to stop while it
  // leads or while its ending sheet is up, whose Surface brings the ascent's own offer (returning === 'offer'). Keep
  // exploring ends the tour, and the offer is back.
  const guiding=['intro','travel','dwell','done'].includes(window.oceanTour?.status);
  const inRange=underwater&&inSafetyStopRange(reading)&&(returning==='offer'||(!returning&&!guiding));
  // A small dead band avoids retriggering on idle bobbing, while a route that
  // passes above the stop zone can offer the invitation again on its final hold.
  if(!underwater||reading>5.2||reading<2.8){offerUsed=false;offerLeft=0;}
  if(returning==='offer'){offerUsed=true;offerLeft=controls.nav.safetyOfferRemaining;}
  else if(inRange&&!offerUsed){offerUsed=true;offerLeft=10;offerSecond=-1;}
  if(!inRange)offerLeft=0;
  const offerVisible=inRange&&offerAvailable();
  stopButton.hidden=!offerVisible;
  if(offerVisible){
    if(returning!=='offer')offerLeft=Math.max(0,offerLeft-dt);
    offerFill.style.transform=`scaleX(${offerLeft/10})`;
    const second=Math.ceil(offerLeft);if(second!==offerSecond){offerSecond=second;offerTime.textContent=`${second}s`;}
    if(!offerLeft)stopButton.hidden=true;
  }
  if (reefFinds) reefFinds.update(dt, controls.getPlayerPosition(), underwater);
  const count = finds.reduce((total,item)=>total+Number(item.collected),0);
  if (count !== lastScore) { lastScore = count; score.textContent = String(count); }
  elapsed += dt;
  if (elapsed < .2) return; elapsed = 0; nearest = null;
  if (underwater && controls.getMode() === 'diver' && !controls.getTransition() && !dialog.open && !ui.dialog && !ui.panel && !state.nearbyLandmark) {
    point.copy(controls.getPlayerPosition()); let best = 3.4*3.4;
    for (const item of finds) {
      if (item.collected) continue;
      const distance = (point.x-item.x)**2+(point.y-item.y)**2+(point.z-item.z)**2;
      if (distance >= best) continue;
      artifactPoint.set(item.x,item.y+.15,item.z);
      const collisions = controls.reef?.userData.collisions;
      if (collisions?.segmentClear && !collisions.segmentClear(point,artifactPoint,.02)) continue;
      best = distance; nearest = item;
    }
  }
  const text = nearest ? touchInput() ? `Collect · ${nearest.name}` : `F · Collect ${nearest.name}` : '';
  if (text !== lastPrompt) { lastPrompt = text; prompt.textContent = text; prompt.hidden = !text; }
}, 10);
dock.querySelector('[data-stop]').addEventListener('click',openStop);
prompt.addEventListener('click',collect);
dock.querySelector('[data-photo]').addEventListener('click',takePhoto);
// On touch there is no C: the deck's camera key takes the photo (index.html).
deckPhoto?.addEventListener('click',takePhoto);
dock.querySelector('[data-inventory]').addEventListener('click',openInventory);
addEventListener('keydown',event=> {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
  if(event.code==='Escape'&&window.oceanControls?.nav.returnPhase==='offer'&&!dialog.open&&!ui.dialog){event.preventDefault();event.stopImmediatePropagation();window.oceanControls.skipSafetyStop();offerLeft=0;stopButton.hidden=true;return;}
  if (event.code === 'KeyF' && offerAvailable() && inSafetyStopRange(toDisplayDepth(-window.oceanControls.getPlayerPosition().y))) { event.preventDefault(); event.stopImmediatePropagation(); openStop(); }
  else if(event.code==='KeyF'&&!dialog.open&&!ui.dialog&&window.oceanLandmarks?.interactNearby()){event.preventDefault();event.stopImmediatePropagation();}
  else if(event.code==='KeyI'&&!event.repeat&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.target.closest?.('input,textarea,select,[contenteditable]')&&window.oceanControls?.getMode()==='diver'){
    event.preventDefault();openInventory();
  }
  else if(event.target.closest?.('button'))return;
  else if (event.code === 'KeyC' && !dialog.open && !ui.dialog) { event.preventDefault(); takePhoto(); }
  else if (event.code === 'KeyF' && nearest && !dialog.open && !ui.dialog && !window.oceanDiagnostics?.nearbyLandmark) { event.preventDefault(); event.stopImmediatePropagation(); collect(); }
}, {capture:true});
window.oceanExpedition = {openStop,openInventory,takePhoto,collect,get offerRemaining(){return offerLeft;},get safetyStop(){return {remaining:stopClock.remaining,completed:stopClock.completed,active:stopClock.active,paused:stopClock.paused};},get findsReady(){return Boolean(mesh);},get inventory(){return finds.filter(item=>item.collected).map(({id,name,area})=>({id,name,area}));},get locations(){return finds.map(({id,name,x,y,z})=>({id,name,x,y,z}));},get score(){return finds.filter(item=>item.collected).length*100;},get photos(){return photos;},get holding(){return active === 'stop';}};
