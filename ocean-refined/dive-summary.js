import {paintMemory,stopGrowth} from './memory-reef.js';
import {collection} from './collection.js';
import { mountDiveSong } from './dive-song.js';
import {collectionLink,openCollection,catalogue} from './collection.js';
import { SITES, features } from './dive-log.js';
import { SPECIES, portraitURL } from './field-guide.js';
import { LANDMARKS } from './reef.js';
import { DISPLAY_MAX_DEPTH } from './depth-metrics.js';
import { paintDiveChart, chartUV, CHART } from './dive-chart.js';
import { ART } from './site-art.js';
import { openZoom, zoomOpen } from './photo-zoom.js';
import {siteFacts,logIcon} from './site-facts.js';
import { sendPhoto, wordCount, NOTE_WORDS } from './submissions.js';
import { track } from './analytics.js';

// The dive log page: once the diver is back at the surface a Dive log button beside Guided dive opens the last dive's
// log (the record comes from dive-log.js as `oceandivelog`), and Other dives at the top turns to the visit's other dives. The page shows the numbers and the depth profile, the reef chart
// with the swim drawn over it and the sites ticked off, the photos as postcards, and a field guide to the animals seen.
// Photos are in memory only; sharing one with Anshul, with a short note, is the only thing that leaves the device.
const $ = (selector, root = document) => root.querySelector(selector);
const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clock = t => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const two = n => String(n).padStart(2, '0');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const EXIT_MS = 250;
// The water behind a portrait, by where the animal lives.
const HABITAT = {
  open: 'radial-gradient(120% 90% at 50% -10%,#79d9ee 0,#1d84aa 38%,#0b4262 76%,#062a40)',
  reef: 'radial-gradient(70% 45% at 85% 105%,#ff9d8a40,#0000 70%),radial-gradient(60% 40% at 10% 110%,#c9a2ff33,#0000 70%),linear-gradient(#49bcd4,#147090 62%,#0b4560)',
  floor: 'linear-gradient(#3aa6c2 0,#176f8c 52%,#3f7a78 78%,#b3a47f 100%)'
};
const HINT = {
  open: 'Something lives out in the blue. Look away from the reef now and then.',
  reef: 'Something lives around the coral. Slow down near the formations.',
  floor: 'Something lives on the sea floor. Look down as you cross the sand.'
};
// Each site's depth as the planner gives it (dive-plan.js), with its values as a fallback.
const siteDepth = id => window.oceanPlan?.sites?.find(site => site.id === id)?.depth ?? { about: 9, experience: 47, projects: 21 }[id];

// The way in sits with the hero's calls to action, after Guided dive, and takes its style (surface.css .guided-button).
const button = document.createElement('button');
button.type = 'button'; button.className = 'guided-button ds-open'; button.hidden = true;
button.setAttribute('aria-haspopup', 'dialog'); button.setAttribute('aria-controls', 'dive-summary');
button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg><span>Dive log</span><small></small>';
const dialog = document.createElement('dialog');
dialog.className = 'ds'; dialog.id = 'dive-summary'; dialog.setAttribute('aria-labelledby', 'ds-title');
dialog.innerHTML = `<div class="ds-inner">
  <header class="ds-head ds-step" style="--i:0"><div><p class="holo-label ds-kicker"></p><h2 id="ds-title"></h2><p class="ds-sub"></p></div>
    <div class="ds-head-tools"><details class="ds-more" hidden><summary class="holo-chip">Other dives <span aria-hidden="true">▾</span></summary><ul class="ds-more-list" aria-label="Your dives this visit"></ul></details>
    <button type="button" class="holo-chip ds-close">Close log <kbd>Esc</kbd></button></div></header>
  <nav class="log-jumps" aria-label="Dive log sections">
    <button data-jump="ds-sites">${logIcon("Route")}Route</button>
    <button data-jump="ds-guide">${logIcon("Species")}Wildlife</button><button data-jump="ds-photos">${logIcon("Photos")}Photos</button>
  </nav>
  <section class="ds-stats ds-step" style="--i:1" aria-label="Dive numbers">
    <dl class="ds-tiles"></dl>
    <figure class="ds-panel ds-profile"><div class="ds-label"><span class="holo-label">Depth profile</span><span class="ds-average"></span></div>
      <svg viewBox="0 0 640 200" role="img"></svg>
      <figcaption><span><i style="--c:#7ff0cf"></i>Dive site</span><span><i style="--c:#eefdff"></i>Photo</span><span><i style="--c:#7ff0cf55"></i>Safety stop</span></figcaption></figure>
  </section>
  <section class="ds-panel ds-step ds-sites" style="--i:3" aria-labelledby="ds-sites-title">
    <div class="ds-label"><span class="holo-label" id="ds-sites-title">Where you went</span><span class="ds-sites-count"></span></div>
    <div class="map-layers" role="group" aria-label="Map layer">
      <button data-layer="sites">Sites</button><button data-layer="features">Features</button>
      <button data-layer="finds">Finds</button><button data-layer="photos">Photos</button><button data-layer="route">Route</button>
    </div>
    <div class="ds-sites-body">
      <div class="ds-map"><canvas width="840" height="744" aria-hidden="true"></canvas>
        <span class="ds-compass" aria-hidden="true"><b>N</b><i></i></span>
        <span class="ds-scale" aria-hidden="true" style="--w:${20 / CHART.width * 100}%"><i></i>20 m</span>
        <span class="ds-key" aria-hidden="true">${[0, 10, 20, 30, DISPLAY_MAX_DEPTH].map(d => `<i data-d="${d}"></i>`).join('')}<small>0</small><small>${DISPLAY_MAX_DEPTH} m</small></span></div>
      <div class="ds-sites-side">
        <p class="ds-sites-hint">Choose a marker or a name to see details.</p>
        <ul class="ds-checks" aria-label="Portfolio sites"></ul>
        <ul class="ds-features" aria-label="Reef features"></ul>
        <article class="ds-place" aria-live="polite"></article>
      </div>
    </div>
    <details class="ds-story"><summary>Timeline</summary>
      <div class="ds-timeline-toolbar"><p id="ds-timeline-hint">Swipe or scroll sideways. Pinch or use the buttons to zoom.</p>
        <div class="ds-timeline-zoom" role="group" aria-label="Timeline zoom">
          <button type="button" class="holo-chip" data-timeline-zoom="out" aria-label="Zoom out timeline" aria-controls="ds-timeline-track">−</button>
          <output class="ds-timeline-level" aria-label="Timeline zoom level">100%</output>
          <button type="button" class="holo-chip" data-timeline-zoom="in" aria-label="Zoom in timeline" aria-controls="ds-timeline-track">+</button>
        </div>
      </div>
      <div class="ds-line-wrap" data-scroll-x tabindex="0" role="group" aria-label="The dive, in order" aria-describedby="ds-timeline-hint"><div class="ds-line-content"><ol class="ds-line" id="ds-timeline-track"></ol></div></div>
    </details>
  </section>

  <section class="ds-panel ds-step ds-photos" style="--i:2" aria-labelledby="ds-photos-title" aria-roledescription="carousel">
      <div class="ds-label"><span class="holo-label" id="ds-photos-title">Postcards from the reef</span><span class="ds-count" aria-live="polite"></span></div>
      <div class="ds-cards" tabindex="0" aria-label="Your photos. Swipe or use the arrow keys; Enter opens the photo to zoom."></div>
      <div class="ds-carousel-bar"><div class="ds-dots"></div><div class="ds-arrows"><button type="button" class="holo-chip" data-step="-1" aria-label="Previous photo">←</button><button type="button" class="holo-chip" data-step="1" aria-label="Next photo">→</button></div></div>
      <div class="ds-photo-actions"><button type="button" class="holo-chip ds-zoom">View photo <span aria-hidden="true">⤢</span></button><button type="button" class="holo-chip ds-download">Download photo <span aria-hidden="true">↓</span></button><button type="button" class="holo-chip holo-chip--go ds-share-open" aria-expanded="false" aria-controls="ds-share">Send to Anshul <span aria-hidden="true">→</span></button></div>
      <form class="ds-share" id="ds-share" hidden>
        <label for="ds-note">Add a note <small>(optional, up to ${NOTE_WORDS} words)</small></label>
        <textarea id="ds-note" rows="3" maxlength="400" placeholder="A favourite moment from the dive…"></textarea>
        <div class="meta"><span>Send this photo and your note privately to Anshul. Other photos stay in this tab until you reload or close it.</span><output for="ds-note">0 / ${NOTE_WORDS}</output></div>
        <div class="row"><button type="submit" class="holo-chip holo-chip--go">Send photo</button><button type="button" class="holo-chip ds-share-cancel">Cancel</button></div>
      </form>
      <p class="ds-status" role="status"></p>
    </section>
  <section class="ds-panel ds-step ds-guide" style="--i:4" aria-labelledby="ds-guide-title">
    <div class="ds-label"><span class="holo-label" id="ds-guide-title">Wildlife guide</span><span class="ds-filter" role="group" aria-label="Show"></span></div>
    <article class="ds-detail" aria-live="polite"></article>
    <div class="ds-grid"></div>
  </section>
  <details class="memory-reef-panel"><summary class="holo-chip">Memory Reef</summary><section class="memory" aria-label="The Memory Reef"></section></details>
  <footer class="ds-foot ds-step" style="--i:5"><p></p><div></div></footer>
  <div class="ds-finds"></div>
</div>`;
document.body.append(dialog);
const paintSong = mountDiveSong(dialog, { sites: SITES, clock, depthAt });
const guidedButton = document.getElementById('guided-dive');
if (guidedButton) guidedButton.after(button); else (document.querySelector('.portfolio-actions') || document.body).append(button);

// latest: the newest dive, which the button opens; record: the dive the page is showing.
let latest = null, record = null, photos = [], current = 0, selected = null, filter = 'dive', closing = 0;
const memoryPanel=$('.memory-reef-panel',dialog);
memoryPanel.addEventListener('toggle',()=>{
  if(memoryPanel.open&&record&&dialog.open)paintMemory($('.memory',memoryPanel),record);
  else stopGrowth();
});
// Sites found: those the journey has found this session, and any this dive reached.
const foundSites = () => new Set([...(window.oceanDiagnostics?.journey?.found || []), ...Object.keys(record.sites)]);

// --- The numbers and the depth profile -----------------------------------------------------------------------------
function paintStats() {
  const found = foundSites().size;
  const seen = Object.keys(record.seen).length, taken = photos.filter(photo => photo.dive === record.number).length;
  $('.ds-tiles', dialog).innerHTML = [
    ['Dive time', clock(record.time)], ['Max depth', `${record.maxDepth.toFixed(1)}<small> m</small>`], ['Sites', `${found}<small> / 3</small>`],
    ['Photos', taken], ['Species', `${seen}<small> / ${SPECIES.length}</small>`]
  ].map(([label, value]) => `<div><dt>${logIcon(label)}${label}</dt><dd>${value}</dd></div>`).join('') +
    `<div><dt>${logIcon("Safety stop")}Safety stop</dt><dd data-ok="${record.safetyStop}">${record.safetyStop ? 'Complete' : 'Not logged'}</dd></div>`;
  $('.ds-average', dialog).textContent = `average ${record.averageDepth.toFixed(1)} m`;
}
function depthAt(t) {
  const p = record.profile; let i = 0; while (i < p.length - 2 && p[i + 1][0] < t) i++;
  const [t0, d0] = p[i], [t1, d1] = p[i + 1] || p[i]; return t1 > t0 ? d0 + (d1 - d0) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : d0;
}
// The safety stop as flown: the last stretch held between 3 and 6.5 m before the final climb.
function stopBand() {
  if (!record.safetyStop) return null;
  const p = record.profile; let end = p.length - 1;
  while (end > 0 && p[end][1] < 2.5) end--;
  let start = end; while (start > 0 && p[start - 1][1] >= 2.5 && p[start - 1][1] <= 6.5) start--;
  return p[end][0] - p[start][0] >= 20 ? [p[start][0], p[end][0]] : null;
}
function paintProfile() {
  const svg = $('.ds-profile svg', dialog), span = Math.max(1, record.time), floor = Math.max(10, Math.ceil((record.maxDepth + 2) / 10) * 10);
  const X = t => 54 + t / span * 574, Y = d => 14 + d / floor * 160;
  const line = record.profile.map(([t, d], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)} ${Y(d).toFixed(1)}`).join('');
  const ticks = Array.from({ length: floor / 10 + 1 }, (_, i) => i * 10).map(d => `<line class="pf-axis" x1="54" x2="628" y1="${Y(d)}" y2="${Y(d)}"/><text class="pf-tick" x="46" y="${Y(d) + 3}" text-anchor="end">${d} m</text>`).join('');
  const times = [0, span / 3, span * 2 / 3, span].map((t, i) => `<text class="pf-tick" x="${X(t)}" y="194" text-anchor="${i === 0 ? 'start' : i === 3 ? 'end' : 'middle'}">${clock(t)}</text>`).join('');
  const band = stopBand();
  const stop = band ? `<rect class="pf-stop" x="${X(band[0])}" y="${Y(3)}" width="${X(band[1]) - X(band[0])}" height="${Y(6.5) - Y(3)}" rx="2"/><text class="pf-tick" x="${(X(band[0]) + X(band[1])) / 2}" y="${Y(3) - 5}" text-anchor="middle">Safety stop ${clock(band[1] - band[0])}</text>` : '';
  const sites = Object.entries(record.sites).map(([id, visit]) => {
    const x = X(visit.t), y = Y(visit.depth), alignLeft = x > 510;
    return `<g class="pf-mark"><circle cx="${x}" cy="${y}" r="5.5" fill="${SITES[id].signal}"/><text x="${x + (alignLeft ? -9 : 9)}" text-anchor="${alignLeft ? 'end' : 'start'}" y="${y + (y > 150 ? -9 : 16)}">${SITES[id].name}</text></g>`;
  }).join('');
  const cams = photos.filter(photo => photo.dive === record.number).map(photo => `<path class="pf-cam" d="M${X(photo.t)} ${Y(depthAt(photo.t)) - 13}l4 4-4 4-4-4z"/>`).join('');
  svg.innerHTML = `<defs><linearGradient id="ds-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8ff4ff" stop-opacity=".02"/><stop offset="1" stop-color="#8ff4ff" stop-opacity=".2"/></linearGradient></defs>
    ${ticks}${times}${stop}<path d="${line}L${X(span)} ${Y(0)}L${X(0)} ${Y(0)}Z" fill="url(#ds-fill)"/><path class="pf-line" d="${line}"/>
    <line class="pf-axis" x1="54" x2="628" y1="${Y(record.maxDepth)}" y2="${Y(record.maxDepth)}" stroke-dasharray="2 4"/><text class="pf-tick" x="626" y="${Y(record.maxDepth) - 4}" text-anchor="end">max ${record.maxDepth.toFixed(1)} m</text>${cams}${sites}`;
  paintSong(record, svg, X, Y);
  const visited = Object.keys(record.sites).map(id => SITES[id].name);
  svg.setAttribute('aria-label', `Depth over ${clock(record.time)}, down to ${record.maxDepth.toFixed(1)} metres${visited.length ? `, by way of ${visited.join(' and ')}` : ''}${band ? ', with a safety stop near 5 metres' : ''}.`);
}

// --- Sites ---------------------------------------------------------------------------------------------------------
function smooth(points) {
  let d = `M${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(2)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(2)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(2)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d;
}
// The reef chart under the swim: a dive-site chart of the swim area painted from the scene itself (dive-chart.js).
const at = (x, z) => { const { u, v } = chartUV(x, z); return [u * 100, v * 100]; };
// Where the diver was when a photo was taken: the track is sampled with the profile (one point a sample, after the
// profile's opening [0, 0]), so a photo's time finds its point.
function photoPoint(photo) {
  const p = record.profile; let i = 1; while (i < p.length - 1 && p[i][0] < photo.t) i++;
  return record.track[Math.min(record.track.length - 1, Math.max(0, i - 1))];
}
// Arrowheads along the swim, every `gap` metres of it, pointing the way it went (chart units: metres).
function arrows(points, gap = 22) {
  let out = '', run = gap * .6;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i], length = Math.hypot(x1 - x0, y1 - y0); if (!length) continue;
    while (run <= length) { const k = run / length, x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k, a = Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI; out += `<path class="ds-arrow" d="M-2 -2L2 0L-2 2z" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${a.toFixed(1)})"/>`; run += gap; }
    run -= length;
  }
  return out;
}
// What the chart and the chips point at: 'site:<id>' or 'feature:<name>'. The card under the chips tells the rest
// (progressive disclosure: the chart and chips stay short, the detail is one tap away).
let place = null;
const featureDone = name => Boolean(record.features[name]);
function paintSites() {
  const map = $('.ds-map', dialog), found = foundSites();
  paintDiveChart($('canvas', map));
  map.querySelectorAll('svg,.ds-pin,.ds-glyph,.ds-shot,.ds-treasure').forEach(node => node.remove());
  // The swim, in chart metres: a glowing line that brightens from the way in to the way out, arrows along it, and
  // In and Out at its ends.
  const track = record.track.map(([x, z]) => { const { u, v } = chartUV(x, z); return [u * CHART.width, v * CHART.height]; });
  if (track.length > 1) {
    const [sx, sy] = track[0], [ex, ey] = track[track.length - 1];
    map.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${CHART.width} ${CHART.height}" aria-hidden="true">
      <defs><linearGradient id="ds-swim" gradientUnits="userSpaceOnUse" x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}"><stop offset="0" stop-color="#7ff0cf"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>
      <path class="ds-track-glow" d="${smooth(track)}"/><path class="ds-track" d="${smooth(track)}"/>${arrows(track)}
      <g class="ds-end" transform="translate(${sx} ${sy})"><circle r="3"/><text x="5" y="2">In</text></g>
      <g class="ds-end" data-out transform="translate(${ex} ${ey})"><rect x="-3" y="-3" width="6" height="6" rx="1"/><text x="-5" y="2" text-anchor="end">Out</text></g></svg>`);
  }
  const list = features();
  // The reef features as their own line drawings, named on hover or when picked; lit once visited.
  for (const [name, x, z] of list) { const [u, v] = at(x, z); map.insertAdjacentHTML('beforeend', `<button type="button" class="ds-glyph" data-key="feature:${esc(name)}" data-done="${featureDone(name)}" style="left:${u}%;top:${v}%" aria-label="${esc(name)}${featureDone(name) ? ', visited' : ''}">${ART[name] || ''}<span>${esc(name)}</span></button>`); }
  LANDMARKS.forEach((landmark, index) => {
    const site = SITES[landmark.id], ticked = found.has(landmark.id), [u, v] = at(landmark.position[0], landmark.position[2]);
    map.insertAdjacentHTML('beforeend', `<button type="button" class="ds-pin" data-key="site:${landmark.id}" data-done="${ticked}" style="left:${u}%;top:${v}%;--signal:${site.signal}" aria-label="${esc(site.name)}${ticked ? ', found' : ''}">${ticked ? '✓' : index + 1}<span>${site.name}</span></button>`);
  });
  // Only reveal locations already collected. Use the final resting point when available.
  const expedition=window.oceanExpedition;
  const recovered=new Set((expedition?.inventory||[]).map(item=>item.name));
  for(const item of catalogue){
    if(!recovered.has(item.name) && !record.keepsakes?.some(find=>find.id===item.key))continue;
    const location=expedition?.locations?.find(f=>f.name===item.name)||item;
    const [u,v]=at(location.x,location.z);
    map.insertAdjacentHTML('beforeend',`<button class="ds-treasure" data-find="${item.key}" style="left:${u}%;top:${v}%" aria-label="View ${esc(item.name)}">◆</button>`);
  }
  // The photos of this dive, where they were taken: a tap brings that postcard up.
  photos.forEach((photo, index) => {
    if (photo.dive !== record.number || !record.track.length) return;
    const [x, z] = photoPoint(photo), [u, v] = at(x, z);
    map.insertAdjacentHTML('beforeend', `<button type="button" class="ds-shot" data-photo="${index}" style="left:${u}%;top:${v}%" aria-label="Photo: ${esc(photo.title)}: show the postcard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.4"/></svg></button>`);
  });
  // The chips: the three sites, then the features, each a name and a tick; everything else is in the card.
  // Outside the chart, a legend of tiles: the three sites as cards with their pin, depth and how they went, and the
  // features as a sheet of their own line drawings, lit once visited. Each opens the card.
  $('.ds-checks', dialog).innerHTML = LANDMARKS.map(({ id }, index) => {
    const visit = record.sites[id], done = found.has(id);
    return `<li data-done="${done}" style="--signal:${SITES[id].signal}"><button type="button" data-key="site:${id}"><i aria-hidden="true">${done ? '✓' : index + 1}</i><b>${SITES[id].name}</b><small>${visit ? clock(visit.t) : done ? 'Earlier dive' : 'Not yet'} · ${siteDepth(id)} m</small></button></li>`;
  }).join('');
  $('.ds-features', dialog).innerHTML = list.map(([name]) => `<li data-done="${featureDone(name)}"><button type="button" data-key="feature:${esc(name)}">${ART[name] || ''}<span>${esc(name)}</span></button></li>`).join('');
  // The dive in order: in, each site and feature as it was reached, each photo, and out. Sites and features open
  // their card; a photo brings its postcard up.
  // A passing wave can reach several species in the same second. Give
  // them one timeline marker and retain individual times in the guide.
  const reactions=new Map();
  for(const [id,t] of Object.entries(record.responses||{})){
    if(!reactions.has(t))reactions.set(t,[]);
    reactions.get(t).push(SPECIES.find(item=>item.id===id).name);
  }
  const story = [[0, 'In', 'entry'],
    ...(record.keepsakes||[]).map(item=>[item.t,`Found · ${item.name}`,'keepsake']),
    ...Object.entries(record.sites).map(([id, visit]) => [visit.t, SITES[id].name, 'site', `site:${id}`, SITES[id].signal]),
    ...Object.entries(record.features).map(([name, t]) => [t, name, 'feature', `feature:${name}`]),
    ...Array.from(reactions,([t,names])=>[t,`Light pulse · ${names.length===1?names[0]:names.length+' species'}`, 'response']),
    ...photos.map((photo, index) => photo.dive === record.number ? [photo.t, `Photo · ${photo.title}`, 'photo', null, null, index] : null).filter(Boolean),
    [record.time, 'Out', 'entry']].sort((a, b) => a[0] - b[0]);
  // Left to right along one line, each moment at its time; labels take turns above and below and step further out
  // when they would overlap (layoutStory, once the page has a width).
  const span = Math.max(1, record.time);
  $('.ds-line', dialog).innerHTML = story.map(([t, name, kind, key, signal, photo]) => {
    const label = key ? `<button type="button" data-key="${esc(key)}">${esc(name)}</button>` : photo !== undefined && photo !== null ? `<button type="button" data-photo="${photo}">${esc(name)}</button>` : `<span>${esc(name)}</span>`;
    return `<li data-kind="${kind}" style="--at:${(t / span * 100).toFixed(2)}%${signal ? `;--signal:${signal}` : ''}"><i aria-hidden="true"></i><div><time>${clock(t)}</time>${label}</div></li>`;
  }).join('') + `<li class="ds-line-axis" aria-hidden="true"></li>`;
  requestAnimationFrame(layoutStory);
  const featureCount = list.filter(([name]) => featureDone(name)).length;
  $('.ds-sites-count', dialog).textContent = `${found.size} of 3 sites · ${featureCount} of ${list.length} features`;
  // Open on the last site reached on this dive, else the first one still to find.
  const reached = Object.entries(record.sites).sort((a, b) => b[1].t - a[1].t)[0]?.[0];
  if (!place || !dialog.querySelector(`[data-key="${CSS.escape(place)}"]`)) place = `site:${reached || LANDMARKS.find(({ id }) => !found.has(id))?.id || LANDMARKS[0].id}`;
  paintPlace(place);
  setLayer(place.startsWith("feature:") ? "features" : "sites");
}
// The timeline uses real scrollable width, not a CSS transform: only the time axis
// stretches, never the labels. Zoom is centred on a time, not the left edge.
const story = $('.ds-story', dialog), storyWrap = $('.ds-line-wrap', story), storyContent = $('.ds-line-content', story), storyLine = $('.ds-line', story);
const zoomOut = $('[data-timeline-zoom="out"]', story), zoomIn = $('[data-timeline-zoom="in"]', story), zoomLevel = $('.ds-timeline-level', story);
const STORY_GUTTER = 12, STORY_DEFAULT_WIDTH = 620, STORY_MIN_ZOOM = 1, STORY_MAX_ZOOM = 8, STORY_ZOOM_STEP = 1.35;
let storyScale = 1, storyFit = 0, storyPinch = null, storyFrame = 0, storyPending = null, storyAnchorFrame = 0;
const storyClamp = (value, min, max) => Math.min(max, Math.max(min, value));
function storyTimeAt(x) {
  return storyClamp((storyWrap.scrollLeft + x - STORY_GUTTER) / Math.max(1, storyLine.clientWidth), 0, 1);
}
// Label offsets never change the time of their marker. Four alternating lanes
// cover ordinary dives. Extra lanes below the axis prevent dense events from
// covering one another without moving the time axis when changing zoom.
function layoutStory() {
  const width = storyLine.clientWidth; if (!width || !story.open) return;
  const items = [...storyLine.querySelectorAll('li:not(.ds-line-axis)')];
  const sizes = items.map(item => item.lastElementChild.offsetWidth);
  const ends = [-Infinity, -Infinity, -Infinity, -Infinity];
  let lowest = 1;
  items.forEach((item, index) => {
    const label = item.lastElementChild, w = sizes[index], x = parseFloat(item.style.getPropertyValue('--at')) / 100 * width;
    const left = storyClamp(x - w / 2, 0, Math.max(0, width - w));
    const order = index % 2 ? [1, 0, 3, 2] : [0, 1, 2, 3];
    let lane = [...order, ...ends.keys()].find(l => left >= ends[l]);
    if (lane === undefined) { lane = ends.length; ends.push(-Infinity); }
    ends[lane] = left + w + 8;
    const above = lane === 0 || lane === 2;
    const row = lane < 4 ? Math.floor(lane / 2) : lane - 2;
    item.dataset.lane = lane; item.dataset.laneSide = above ? 'above' : 'below';
    item.style.setProperty('--stem', `${16 + row * 52}px`);
    label.style.left = `${(left - x).toFixed(1)}px`;
    if (!above) lowest = Math.max(lowest, row);
  });
  storyLine.style.setProperty('--timeline-height', `${126 + 16 + lowest * 52 + 52}px`);
}
function setStoryScale(value, anchor, x) {
  if (!storyFit) return;
  storyScale = storyClamp(value, STORY_MIN_ZOOM, STORY_MAX_ZOOM);
  const width = Math.round(storyFit * storyScale);
  storyContent.style.setProperty('--timeline-width', `${width}px`);
  // Resolve the resized content before assigning scrollLeft. A compositor may
  // still expose the previous scroll extent during a touch event; reconcile
  // again on the next frame using the new measured width, only for this zoom.
  const align = () => {
    layoutStory();
    const actualWidth = storyLine.clientWidth, maxScroll = storyWrap.scrollWidth - storyWrap.clientWidth;
    storyWrap.scrollLeft = storyClamp(STORY_GUTTER + anchor * actualWidth - x, 0, Math.max(0, maxScroll));
  };
  cancelAnimationFrame(storyAnchorFrame);
  align();
  storyAnchorFrame = requestAnimationFrame(() => { storyAnchorFrame = 0; if (story.open) align(); });
  zoomLevel.value = `${Math.round(storyScale * 100)}%`;
  zoomOut.disabled = storyScale <= STORY_MIN_ZOOM + .001;
  zoomIn.disabled = storyScale >= STORY_MAX_ZOOM - .001;
}
function resizeStory() {
  const viewport = storyWrap.clientWidth;
  if (!story.open || !viewport) return;
  const fit = Math.max(1, viewport - 2 * STORY_GUTTER);
  if (fit === storyFit) { layoutStory(); return; }
  // On rotation/resize, preserve the time formerly at the viewport centre.
  const previous = storyFit;
  const anchor = previous ? storyTimeAt((previous + 2 * STORY_GUTTER) / 2) : 0;
  storyFit = fit;
  setStoryScale(previous ? storyScale : Math.max(1, STORY_DEFAULT_WIDTH / fit), anchor, previous ? viewport / 2 : STORY_GUTTER);
}
function resetStory() {
  cancelAnimationFrame(storyFrame); cancelAnimationFrame(storyAnchorFrame); storyFrame = 0; storyAnchorFrame = 0; storyPending = null; storyPinch = null;
  storyFit = 0; storyScale = 1; storyWrap.scrollLeft = 0;
  storyContent.style.removeProperty('--timeline-width');
}
function stepStory(direction) {
  const x = storyWrap.clientWidth / 2;
  setStoryScale(storyScale * (direction > 0 ? STORY_ZOOM_STEP : 1 / STORY_ZOOM_STEP), storyTimeAt(x), x);
}
zoomOut.addEventListener('click', () => stepStory(-1));
zoomIn.addEventListener('click', () => stepStory(1));
storyWrap.addEventListener('keydown', event => {
  if (event.target !== storyWrap || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === '+' || event.key === '=' || event.key === '-') {
    event.preventDefault(); stepStory(event.key === '-' ? -1 : 1);
  }
});
function storyFingers(event) {
  const touches = event.targetTouches;
  if (touches.length !== 2) return null;
  const [a, b] = [touches[0], touches[1]], rect = storyWrap.getBoundingClientRect();
  return {distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2 - rect.left};
}
// A single finger uses the browser's native horizontal or vertical scroll.
// Only a two-finger gesture that starts inside the timeline is intercepted.
storyWrap.addEventListener('touchstart', event => {
  const fingers = storyFingers(event);
  if (!fingers || !storyFit || fingers.distance < 4) return;
  if (storyFrame) { cancelAnimationFrame(storyFrame); storyFrame = 0; }
  storyPending = null;
  storyPinch = {distance: fingers.distance, scale: storyScale, anchor: storyTimeAt(fingers.x)};
  if (event.cancelable) event.preventDefault();
}, {passive: false});
storyWrap.addEventListener('touchmove', event => {
  const fingers = storyFingers(event);
  if (!storyPinch || !fingers) return;
  if (event.cancelable) event.preventDefault();
  storyPending = {scale: storyPinch.scale * fingers.distance / storyPinch.distance, anchor: storyPinch.anchor, x: fingers.x};
  if (!storyFrame) storyFrame = requestAnimationFrame(() => {
    storyFrame = 0;
    const next = storyPending; storyPending = null;
    if (next) setStoryScale(next.scale, next.anchor, next.x);
  });
}, {passive: false});
for (const name of ['touchend', 'touchcancel']) storyWrap.addEventListener(name, () => { storyPinch = null; }, {passive: true});
// Safari may emit a proprietary gesture event as well as touch events.
for (const name of ['gesturestart', 'gesturechange']) storyWrap.addEventListener(name, event => { if (storyPinch && event.cancelable) event.preventDefault(); }, {passive: false});
new ResizeObserver(resizeStory).observe(storyWrap);
document.fonts?.ready.then(layoutStory);
// Shift only colliding pins. A short leader preserves the precise chart location.
function layoutMarkers(){
  const map=$('.ds-map',dialog), w=map.clientWidth, h=map.clientHeight;
  if(!w)return;
  map.querySelector('.map-leaders')?.remove();
  const occupied=[], lines=[];
  for(const pin of map.querySelectorAll('button:not([hidden])')){
    const x=parseFloat(pin.style.left)*w/100, y=parseFloat(pin.style.top)*h/100;
    let px=x, py=y;
    for(let n=0;n<500;n++){
      const radius=4*Math.sqrt(n), angle=n*2.4;
      px=Math.max(15,Math.min(w-15,x+radius*Math.cos(angle)));
      py=Math.max(15,Math.min(h-15,y+radius*Math.sin(angle)));
      if(occupied.every(([a,b])=>Math.hypot(px-a,py-b)>=29))break;
    }
    occupied.push([px,py]);
    pin.style.marginLeft=(px-x)+'px'; pin.style.marginTop=(py-y)+'px';
    if(Math.hypot(px-x,py-y)>2)lines.push(`<path d="M${x} ${y}L${px} ${py}"/>`);
  }
  if(lines.length)map.insertAdjacentHTML('beforeend',`<svg class="map-leaders" aria-hidden="true">${lines.join('')}</svg>`);
}
new ResizeObserver(layoutMarkers).observe($('.ds-map',dialog));
function setLayer(layer) {
  const map=$('.ds-map',dialog);
  map.dataset.layer=layer;
  for(const chip of dialog.querySelectorAll('button[data-layer]')){
    chip.setAttribute('aria-pressed',String(chip.dataset.layer===layer));
    if(chip.dataset.layer==='photos') chip.disabled=!map.querySelector('.ds-shot');
  }
  for(const [selector,group] of [['.ds-pin','sites'],['.ds-glyph','features'],['.ds-shot','photos'],['.ds-treasure','finds']]){
    for(const marker of map.querySelectorAll(selector))marker.hidden=layer!==group;
  }
  layoutMarkers();
  $('.ds-checks',dialog).hidden=layer!=='sites';
  $('.ds-features',dialog).hidden=layer!=='features';
  $('.ds-place',dialog).hidden=!place?.startsWith(layer==='sites'?'site:':layer==='features'?'feature:':'none:');
  $('.ds-sites-hint',dialog).textContent=layer==='finds'
    ? (map.querySelector('.ds-treasure')?'Select a gold marker to view the find.':'Collected finds appear here. Open Collectibles below for clues.')
    : layer==='route'?'Follow the line from entry to exit.':layer==='photos'?'Choose a camera to open its photo.':'Select a marker or a name for details.';
}
story.addEventListener('toggle', resizeStory);
$('.log-jumps',dialog).addEventListener('click',event=>{
  const section=event.target.closest('[data-jump]')?.dataset.jump;
  if(!section)return;
  const target=$('.'+section,dialog);

  target.tabIndex=-1; target.focus({preventScroll:true});
  target.scrollIntoView({block:'start',behavior:reduced.matches?'auto':'smooth'});
});
function paintPlace(key) {
  place = key;
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)], card = $('.ds-place', dialog);
  for (const node of dialog.querySelectorAll('.ds-sites [data-key]')) node.setAttribute('aria-pressed', String(node.dataset.key === key));
  const site=kind==='site'?SITES[id]:null, visit=record.sites[id];
  const done=site?foundSites().has(id):featureDone(id);
  const status=visit ? 'Reached at '+clock(visit.t) : done?'Visited':'Not visited';
  card.style.setProperty('--signal',site?.signal||'#8ff4ff');
  card.dataset.done=String(done);
  card.innerHTML=`<div class="art">${ART[id]||''}</div><div><h3>${esc(site?.name||id)}</h3>
    <p class="ds-place-status">${site?siteDepth(id)+' m · ':''}${status}</p></div>${siteFacts(id)}`;
}
$('.ds-finds',dialog).addEventListener('click',()=>openCollection(record));
$('.ds-sites', dialog).addEventListener('click', event => {
  const action = event.target.closest('button'); if (!action) return;
  if(action.dataset.find){openCollection(record,action.dataset.find);return;}
  if(action.dataset.layer){
    const next=action.dataset.layer;
    const first=next==='sites'?'.ds-checks':next==='features'?'.ds-features':null;
    if(first&& !$(first+' [aria-pressed="true"]',dialog)){
      const choice=$(first+' [data-key]',dialog);
      if(choice)paintPlace(choice.dataset.key);
    }
    setLayer(next);return;
  }
  if (action.dataset.key) { paintPlace(action.dataset.key); setLayer(action.dataset.key.startsWith('site:')?'sites':'features'); return; }
  if (action.dataset.photo) { const section = $('.ds-photos', dialog); section.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'center' }); go(Number(action.dataset.photo)); return; }
});

// --- Postcards -----------------------------------------------------------------------------------------------------
function paintPhotos() {
  // This dive's photos in the order taken, then earlier dives', newest first.
  const all = window.oceanDiveLog?.photos || [];
  photos = [...all.filter(photo => photo.dive === record.number), ...all.filter(photo => photo.dive !== record.number).reverse()];
  const track = $('.ds-cards', dialog), section = $('.ds-photos', dialog);
  section.dataset.empty = String(!photos.length);
  for (const node of section.querySelectorAll('.ds-carousel-bar,.ds-photo-actions')) node.hidden = !photos.length;
  $('.ds-share', dialog).hidden = true; $('.ds-share-open', dialog).setAttribute('aria-expanded', 'false'); $('.ds-status', dialog).textContent = '';
  if (!photos.length) {
    track.removeAttribute('tabindex');
    track.innerHTML = '<p class="ds-empty"><span>No photos on this dive.<br>Next time, press <kbd>C</kbd> in first-person view or tap the camera underwater.</span></p>';
    $('.ds-count', dialog).textContent = ''; $('.ds-dots', dialog).innerHTML = '';
    return;
  }
  track.tabIndex = 0;
  track.innerHTML = photos.map((photo, i) => `<figure class="postcard" data-current="${i === 0}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${photos.length}: ${esc(photo.title)}">
    <img src="${photo.url}" alt="Your photo: ${esc(photo.title)}, ${photo.depth.toFixed(0)} metres down" loading="lazy" decoding="async"><span class="zoom-hint" aria-hidden="true">⤢ Zoom</span>${photo.shared ? '<span class="sent">Sent</span>' : ''}
    <figcaption><b>${esc(photo.title)}</b><small>${photo.species ? `${esc(photo.place)} · ` : ''}${photo.dive === record.number ? `${clock(photo.t)} into the dive` : `Dive ${two(photo.dive)} · ${clock(photo.t)} in`}</small><span class="stamp"><span>${photo.depth.toFixed(0)} m<br><small>depth</small></span></span></figcaption></figure>`).join('');
  $('.ds-dots', dialog).innerHTML = photos.map((photo, i) => `<button type="button" aria-label="Photo ${i + 1}" aria-current="${i === 0}"></button>`).join('');
  current = 0; settle(true);
}
function go(index) {
  const cards = $('.ds-cards', dialog).children; if (!cards.length) return;
  index = Math.max(0, Math.min(cards.length - 1, index));
  cards[index].scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
}
function settle(force = false) {
  const track = $('.ds-cards', dialog), cards = [...track.querySelectorAll('.postcard')]; if (!cards.length) return;
  const middle = track.scrollLeft + track.clientWidth / 2;
  let best = 0; cards.forEach((card, i) => { if (Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle) < Math.abs(cards[best].offsetLeft + cards[best].offsetWidth / 2 - middle)) best = i; });
  if (best === current && !force) return;
  if (best !== current) { $('.ds-share', dialog).hidden = true; $('.ds-share-open', dialog).setAttribute('aria-expanded', 'false'); }
  current = best;
  cards.forEach((card, i) => { card.dataset.current = String(i === best); });
  [...$('.ds-dots', dialog).children].forEach((dot, i) => dot.setAttribute('aria-current', String(i === best)));
  $('.ds-count', dialog).textContent = `${best + 1} / ${cards.length}`;
  const shared = photos[best]?.shared, open = $('.ds-share-open', dialog);
  open.disabled = Boolean(shared); open.innerHTML = shared ? 'Sent to Anshul ✓' : 'Send to Anshul <span aria-hidden="true">→</span>';
}
$('.ds-cards', dialog).addEventListener('scroll', () => requestAnimationFrame(() => settle()), { passive: true });
$('.ds-cards', dialog).addEventListener('keydown', event => {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  event.preventDefault(); go(current + (event.key === 'ArrowRight' ? 1 : -1));
});
$('.ds-dots', dialog).addEventListener('click', event => { const dot = event.target.closest('button'); if (dot) go([...dot.parentNode.children].indexOf(dot)); });
dialog.querySelectorAll('[data-step]').forEach(step => step.addEventListener('click', () => go(current + Number(step.dataset.step))));
// Zoom: the photo full size in its own viewer (photo-zoom.js), from the Zoom button, a click on the photo in the middle
// of the carousel (a click on one beside it brings it to the middle first), or Enter on the carousel.
function zoomCurrent(from) {
  const photo = photos[current]; if (!photo || zoomOpen()) return;
  openZoom(dialog, { blob: photo.full, src: photo.url, alt: `Your photo: ${photo.title}, ${photo.depth.toFixed(0)} metres down`, label: `${photo.title} · ${photo.depth.toFixed(0)} m · ${photo.dive === record.number ? `${clock(photo.t)} into the dive` : `Dive ${two(photo.dive)}`}` }, from);
  track('reef_photo_zoomed');
}
$('.ds-zoom', dialog).addEventListener('click', event => zoomCurrent(event.currentTarget));
$('.ds-cards', dialog).addEventListener('click', event => {
  const card = event.target.closest('.postcard'); if (!card) return;
  const index = [...card.parentNode.children].indexOf(card);
  if (index === current) zoomCurrent($('.ds-cards', dialog)); else go(index);
});
$('.ds-cards', dialog).addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); zoomCurrent(event.currentTarget); } });
$('.ds-download', dialog).addEventListener('click', () => {
  const photo = photos[current]; if (!photo) return;
  const url = URL.createObjectURL(photo.full), link = document.createElement('a');
  link.href = url; link.download = `reef-photo-dive-${two(photo.dive)}-${clock(photo.t).replace(':', 'm')}s.jpg`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  track('reef_photo_downloaded');
});

// Sharing: one photo and an optional note of up to NOTE_WORDS words.
const share = $('.ds-share', dialog), note = $('#ds-note', share), words = $('output', share), send = $('[type="submit"]', share), status = $('.ds-status', dialog), openShare = $('.ds-share-open', dialog);
function countWords() { const n = wordCount(note.value); words.textContent = `${n} / ${NOTE_WORDS}`; words.dataset.over = String(n > NOTE_WORDS); send.disabled = n > NOTE_WORDS; return n; }
note.addEventListener('input', countWords);
openShare.addEventListener('click', () => {
  share.hidden = !share.hidden; openShare.setAttribute('aria-expanded', String(!share.hidden)); status.textContent = '';
  if (!share.hidden) { countWords(); note.focus(); }
});
$('.ds-share-cancel', share).addEventListener('click', () => { share.hidden = true; openShare.setAttribute('aria-expanded', 'false'); openShare.focus(); });
share.addEventListener('submit', async event => {
  event.preventDefault();
  const photo = photos[current]; if (!photo || share.dataset.sending === 'true' || countWords() > NOTE_WORDS) return;
  // A retry of the same photo keeps its id, so the intake can tell it from a new one.
  photo.shareId ||= crypto.randomUUID();
  share.dataset.sending = 'true'; send.disabled = note.disabled = true; send.textContent = 'Sending photo…'; delete status.dataset.error; status.textContent = '';
  try {
    await sendPhoto(photo.share, note.value, photo.shareId);
    photo.shared = true; track('reef_photo_shared');
    status.textContent = `Photo sent privately to Anshul${note.value.trim() ? ', with your note' : ''}. Thank you.`;
    share.hidden = true; note.value = ''; openShare.setAttribute('aria-expanded', 'false');
    $('.ds-cards', dialog).children[current]?.insertAdjacentHTML('beforeend', '<span class="sent">Sent</span>');
    settle(true);
  } catch (failure) {
    status.dataset.error = 'true'; status.textContent = 'Could not send this photo. Try again; your note is still here.';
  } finally { delete share.dataset.sending; send.disabled = note.disabled = false; send.textContent = 'Send photo'; countWords(); }
});

// --- Field guide ---------------------------------------------------------------------------------------------------
const seenBefore = id => !record.seen[id] && Boolean(window.oceanDiveLog?.seenEver?.has(id));
function ordered() {
  const order = item => record.seen[item.id] ? record.seen[item.id].t : seenBefore(item.id) ? 1e6 : 2e6 - item.real;
  return [...SPECIES].sort((a, b) => order(a) - order(b));
}
function paintGuide() {
  const list = ordered(), here = list.filter(item => record.seen[item.id]).length, known = list.filter(item => record.seen[item.id] || seenBefore(item.id)).length;
  filter = here ? 'dive' : 'all';
  $('.ds-filter', dialog).innerHTML = [['dive', `This dive ${here}`], ['all', `All ${SPECIES.length}`], ['unseen', `Not yet ${SPECIES.length - known}`]]
    .map(([key, label]) => `<button type="button" class="holo-chip" data-filter="${key}" aria-pressed="${key === filter}">${label}</button>`).join('');
  $('.ds-grid', dialog).innerHTML = list.map(item => {
    const seen = record.seen[item.id], before = seenBefore(item.id), known = Boolean(seen) || before;
    const note = seen ? `${seen.depth.toFixed(0)} m · ${record.responses?.[item.id]!=null ? "Responded to pulse" : esc(seen.place)}` : before ? 'Seen on an earlier dive' : 'Not seen yet';
    return `<button type="button" class="species" data-id="${item.id}" data-seen="${known}" data-here="${Boolean(seen)}" aria-pressed="false" style="--habitat:${HABITAT[item.habitat]}">
      <span class="art"><img src="${portraitURL(item.id)}" alt="" loading="lazy" decoding="async">${seen?.fresh ? '<span class="new">NEW</span>' : ''}</span>
      <span class="name">${known ? esc(item.name) : '? ? ?'}<small>${note}</small></span></button>`;
  }).join('');
  applyFilter();
  showDetail((list.find(item => record.seen[item.id]) || list[0]).id, false);
}
function applyFilter() {
  for (const chip of dialog.querySelectorAll('[data-filter]')) chip.setAttribute('aria-pressed', String(chip.dataset.filter === filter));
  for (const card of $('.ds-grid', dialog).children) card.hidden = filter === 'dive' ? card.dataset.here !== 'true' : filter === 'unseen' ? card.dataset.seen === 'true' : false;
}
function showDetail(id, swap = true) {
  selected = id;
  const item = SPECIES.find(entry => entry.id === id), seen = record.seen[id], before = seenBefore(id), known = Boolean(seen) || before, detail = $('.ds-detail', dialog);
  detail.dataset.seen = String(known); detail.style.setProperty('--habitat', HABITAT[item.habitat]);
  const size=item.measure||`${item.real} m`;
  const response=record.responses?.[id];
  const facts = seen ? `<dl><div><dt>Where</dt><dd>${esc(seen.place)}</dd></div><div><dt>Depth</dt><dd>${seen.depth.toFixed(0)} m</dd></div><div><dt>Seen at</dt><dd>${clock(seen.t)}</dd></div><div><dt>Size</dt><dd>${size}</dd></div></dl>`
    : before ? `<dl><div><dt>Size</dt><dd>${size}</dd></div></dl>` : '';
  detail.innerHTML = `<div class="art"><img src="${portraitURL(id)}" alt="${known ? esc(item.name) : 'A silhouette of an animal not seen yet'}"></div><div class="copy">
    <p class="holo-label">${seen ? (seen.fresh ? 'New to your log' : 'Seen on this dive') : before ? 'Seen on an earlier dive' : 'Not seen yet'}</p>
    <h3>${known ? esc(item.name) : 'Still out there'}</h3><p class="sci">${known ? esc(item.scientific) : `${item.real >= 2 ? 'Something big' : 'Something small'}, ${item.habitat === 'floor' ? 'down on the sand' : item.habitat === 'open' ? 'out in the blue' : 'around the coral'}`}</p>
    ${facts}${seen && response!=null ? `<p class="holo-label bloom-note">Responded to your light pulse at ${clock(response)}</p>` : ''}<p class="fact">${known ? esc(item.fact) : HINT[item.habitat]}</p></div>`;
  detail.dataset.swap = 'false'; if (swap) { void detail.offsetWidth; detail.dataset.swap = 'true'; }
  for (const card of $('.ds-grid', dialog).children) card.setAttribute('aria-pressed', String(card.dataset.id === id));
}
$('.ds-grid', dialog).addEventListener('click', event => { const card = event.target.closest('.species'); if (card) showDetail(card.dataset.id); });
$('.ds-filter', dialog).addEventListener('click', event => {
  const chip = event.target.closest('[data-filter]'); if (!chip) return;
  filter = chip.dataset.filter; applyFilter();
  const first = [...$('.ds-grid', dialog).children].find(card => !card.hidden);
  if (first && $(`.species[data-id="${selected}"]`, dialog)?.hidden) showDetail(first.dataset.id);
});

// --- The page ------------------------------------------------------------------------------------------------------
function paintFoot() {
  // The next site to suggest is the shallowest one not found yet.
  const found = foundSites(), next = LANDMARKS.filter(item => !found.has(item.id)).sort((a, b) => siteDepth(a.id) - siteDepth(b.id))[0];
  const last = Object.entries(record.sites).sort((a, b) => b[1].t - a[1].t)[0]?.[0] || 'about';
  $('.ds-foot p', dialog).textContent = next ? `${SITES[next.id].name} is still down there at ${siteDepth(next.id)} m. Its light is waiting.` : 'All three sites found. The whole story is in the logbook.';
  $('.ds-foot div', dialog).innerHTML = `<button type="button" class="holo-chip" data-log="${last}">Open the logbook <span aria-hidden="true">→</span></button>` +
    (next ? `<button type="button" class="holo-chip holo-chip--go" data-dive="${next.id}">Dive to ${SITES[next.id].name} <span aria-hidden="true">→</span></button>` : '<button type="button" class="holo-chip holo-chip--go" data-plan>Choose a dive site <span aria-hidden="true">→</span></button>');
}
$('.ds-foot', dialog).addEventListener('click', event => {
  const action = event.target.closest('button'); if (!action) return;
  close(true);
  if (action.dataset.log) window.oceanArchive?.open(action.dataset.log);
  else if (action.dataset.dive) window.oceanPlan?.startAt(action.dataset.dive);
  else if ('plan' in action.dataset) window.oceanPlan?.open();
});
function paint() {
  const started = new Date(record.started), ended = new Date(record.ended || Date.now());
  const time = date => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  $('.ds-kicker', dialog).textContent = `Dive log · No. ${two(record.number)}`;
  $('#ds-title', dialog).textContent = 'Your dive';
  $('.ds-sub', dialog).textContent = `${started.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })} · ${time(started)} to ${time(ended)}`;
  $('.ds-finds',dialog).innerHTML=collectionLink();
  story.open = false; resetStory();
  memoryPanel.open=false;
  stopGrowth();
  $('.memory',memoryPanel).replaceChildren();
  paintMore(); paintPhotos(); paintStats(); paintProfile(); paintSites(); paintGuide(); paintFoot();
}
// Other dives: the visit's other dives, newest first, in a small list under the button.
function paintMore() {
  const all = window.oceanDiveLog?.dives || [], more = $('.ds-more', dialog);
  more.hidden = all.length < 2; more.open = false;
  $('.ds-more-list', more).innerHTML = [...all].reverse().map(dive => `<li><button type="button" data-number="${dive.number}" aria-current="${dive === record}">
    <b>Dive ${two(dive.number)}</b><span>${clock(dive.time)} · ${dive.maxDepth.toFixed(1)} m · ${Object.keys(dive.seen).length} species</span></button></li>`).join('');
}
$('.ds-more', dialog).addEventListener('click', event => {
  const pick = event.target.closest('[data-number]'); if (!pick) return;
  const dive = window.oceanDiveLog?.dives.find(item => item.number === Number(pick.dataset.number)); if (!dive) return;
  record = dive; paint(); dialog.scrollTop = 0; $('.ds-more summary', dialog).focus();
});

// open(): the newest dive; open(record): any dive of the visit (the logbook's Dive log page opens them).
function open(chosen) {
  const dive = chosen?.number ? chosen : latest;
  if (!dive || dialog.open || document.querySelector('dialog[open]')) return false;
  record = dive; paint();
  dialog.scrollTop = 0; delete dialog.dataset.closing;
  window.oceanControls?.setInterfaceOpen?.(true);
  dialog.showModal(); document.body.dataset.summary = 'true';
  button.dataset.seen = 'true'; button.setAttribute('aria-expanded', 'true'); $('small', button).textContent = clock(latest.time);
  track('dive_summary_opened');
  return true;
}
// Closing plays a short exit first; `now` skips it when another action follows at once.
function close(now = false) {
  if (!dialog.open) return;
  clearTimeout(closing);
  if (now || reduced.matches) { dialog.close(); return; }
  dialog.dataset.closing = 'true'; closing = setTimeout(() => dialog.close(), EXIT_MS);
}
dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
dialog.addEventListener('close', () => {
  stopGrowth();
  clearTimeout(closing); delete dialog.dataset.closing; delete document.body.dataset.summary;
  button.setAttribute('aria-expanded', 'false');
  window.oceanControls?.setInterfaceOpen?.(false);
  if (!button.hidden && !document.querySelector('dialog[open]') && !window.oceanDiagnostics?.submerged) button.focus({ preventScroll: true });
});
dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
$('.ds-close', dialog).addEventListener('click', () => close());
button.addEventListener('click', () => open());

addEventListener('oceandivelog', ({ detail }) => {
  latest = record = detail;
  const seen = Object.keys(detail.seen).length;
  $('small', button).textContent = 'New coral';
  button.setAttribute('aria-label', `Dive log: ${clock(detail.time)}, ${detail.maxDepth.toFixed(1)} metres, ${seen} species`);
  button.hidden = false; button.dataset.seen = 'false'; button.setAttribute('aria-expanded', 'false');
});
window.oceanDiveSummary = { open, close, get isOpen() { return dialog.open; }, get record() { return record; }, get latest() { return latest; } };
