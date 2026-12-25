import {destination} from './collection.js';
import { regionAt } from './reef-regions.js';
import { onTick } from './ui-ticker.js';
import { DISPLAY_MAX_DEPTH } from './depth-metrics.js';
import { currentZone } from './journey.js';

// The calm dive HUD (design/ui-overhaul/depth.html, screen 02): one depth card bottom left and one
// "ahead" card bottom right, as hologram panels. It owns no instrument logic. It mirrors readings that
// dive-hud.js (console), journey.js (depth chapter, waypoint chip) and landmark-interactions.js
// (interact prompt) already keep current, five times a second, and writes a node only when its
// text would change. C (Instruments) shows the full console and depth scale instead; dive-calm.css
// decides which set is visible from body[data-computer-open].
const $ = selector => document.querySelector(selector);
const SITES = {
  'The Helmet': 'About · how I approach the work',
  'The Nautilus': 'Experience · three roles, 2023 to now',
  'The Wreck': 'Projects · seven builds across the AI product loop',
  'The Slate': 'Résumé · one page, to read or take with you'
};
const card = (className, label, html) => {
  const node = document.createElement('section');
  node.className = `calm-card holo holo-deep ${className}`; node.setAttribute('aria-label', label); node.innerHTML = html;
  document.body.append(node); return node;
};
const depthCard = card('calm-depth', 'Depth', '<p class="calm-depth-number"><span>0.0</span><small>m</small></p><p class="calm-depth-zone"><span></span><b></b></p><div class="calm-depth-gauge" aria-hidden="true"><i></i></div><p class="calm-depth-vitals"></p>');
const aheadCard = card('calm-ahead', 'Ahead', '<p class="calm-ahead-kicker"></p><h2 class="calm-ahead-title"></h2><p class="calm-ahead-note"></p><p class="calm-ahead-action"></p>');
aheadCard.setAttribute('aria-live', 'polite');

const source = {
  depth: $('#console-depth'), air: $('#air-value'), ndl: $('#console-ndl'), ndlLabel: $('#console-ndl-label'), ndlValue: $('#console-ndl-value'),
  waypoint: () => $('.waypoint')
};
const out = {
  depth: depthCard.querySelector('.calm-depth-number span'), zone: depthCard.querySelector('.calm-depth-zone span'), place: depthCard.querySelector('.calm-depth-zone b'),
  gauge: depthCard.querySelector('.calm-depth-gauge i'), vitals: depthCard.querySelector('.calm-depth-vitals'),
  kicker: aheadCard.querySelector('.calm-ahead-kicker'), title: aheadCard.querySelector('.calm-ahead-title'), note: aheadCard.querySelector('.calm-ahead-note'), action: aheadCard.querySelector('.calm-ahead-action')
};
const shown = new Map();
const write = (node, value) => { if (shown.get(node) !== value) { shown.set(node, value); node.textContent = value; } };
const set = (node, key, value) => { if (node.dataset[key] !== value) node.dataset[key] = value; };
// The first text node of a reading is its value; the unit sits beside it in a <small>.
const valueOf = node => (node?.firstChild?.nodeType === 3 ? node.firstChild.data : node?.textContent || '').trim();
let lastSite = '', lastSignal = '';

function paint() {
  if (document.body.dataset.submerged !== 'true') return;
  const depth = valueOf(source.depth) || '0.0';
  write(out.depth, depth);
  const metres = Number.parseFloat(depth) || 0, fill = Math.max(0, Math.min(1, metres / DISPLAY_MAX_DEPTH));
  const width = `${Math.round(fill * 1000) / 10}%`;
  if (out.gauge.style.width !== width) out.gauge.style.width = width;
  // The chapter comes from the journey layer itself: its title card is queued and may never have been drawn.
  const zone = currentZone();
  write(out.zone, zone.title);
  const pos=window.oceanDiagnostics?.playerPosition;
  const region=pos && regionAt(pos[0],pos[2]);
  write(out.place,` · ${region?.name||zone.place}`);
  // Air and the no-stop state. A stop or a low limit turns the line into an alert; colour never carries it alone.
  const mode = source.ndl?.dataset.mode || 'ndl', air = valueOf(source.air);
  const limit = `${source.ndlLabel?.textContent || 'NDL'} ${valueOf(source.ndlValue)}${source.ndlValue?.querySelector('small')?.textContent ? ' min' : ''}`.trim();
  write(out.vitals, `AIR ${air || '—'} BAR · ${limit}`);
  set(depthCard, 'alert', String(mode !== 'ndl' && mode !== 'done'));

  // Ahead: the waypoint names the nearest unfound light and its distance, and this card says where that is. It only
  // points the way. In reach of a site, that site's own card (site-cards.js), or the prompt when the card is not up,
  // carries the action, so nothing here says it a second time.
  const waypoint = source.waypoint(), pointing = waypoint?.dataset.show === 'true';
  if (pointing) {
    lastSite = waypoint.querySelector('span')?.textContent || lastSite;
    lastSignal = waypoint.style.getPropertyValue('--signal') || lastSignal;
  }
  if(window.oceanControls?.nav?.returning || (pos && !window.oceanTour?.active && destination(pos))){
    set(aheadCard,'show','false');return;
  }
  if(region && !window.oceanTour?.active && metres>6){
    const inventory=window.oceanExpedition?.inventory||[];
    const found=inventory.some(item=>item.area===region.name);
    if(found){set(aheadCard,'show','false');return;}
    set(aheadCard,'show','true');set(aheadCard,'near','false');
    write(out.kicker,'Outer reef');
    write(out.title,region.name);
    write(out.note,region.clue);
    write(out.action,'Light pulse reveals nearby gold');
    if(aheadCard.style.getPropertyValue('--signal')!==region.signal)aheadCard.style.setProperty('--signal',region.signal);
    return;
  }
  const visible = Boolean(lastSite && pointing);
  set(aheadCard, 'show', String(visible));
  if (!visible) return;
  write(out.kicker, `Ahead · ${waypoint.querySelector('b')?.textContent || ''}`);
  write(out.title, lastSite);
  write(out.note, SITES[lastSite] || '');
  write(out.action, 'Follow the light');
  set(aheadCard, 'near', 'false');
  if (lastSignal && aheadCard.style.getPropertyValue('--signal') !== lastSignal) aheadCard.style.setProperty('--signal', lastSignal);
}
onTick(paint, 5);
