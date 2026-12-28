import {services} from './services-config.js';
import {eventProperties, sanitizeEvent, campaignProperties, analyticsHostAllowed} from './analytics-privacy.js';

import {captureReadingInteractions} from './reading-analytics.js';
import {createEarlyAnalytics} from './early-analytics.js';
import {mountJourney} from './journey-analytics.js';
import {mountFeedbackEntry} from './feedback-entry.js';
let journey = null, feedbackEntry = null;

const CONSENT_KEY = 'ocean-analytics-consent-v1';
// On by default; a visitor who turns it off in Settings stays off ('no' is remembered), and a browser that sends
// Do Not Track or Global Privacy Control is never tracked.
const signalOff = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
function savedConsent(fallback = true) {
  if (signalOff()) return false;
  try { return localStorage.getItem(CONSENT_KEY) !== 'no'; } catch { return fallback; }
}
let enabled = savedConsent(), client = null, loading = null;
const configured = analyticsHostAllowed(location.hostname) && /^phc_/.test(services.posthogToken) && /^https:\/\//.test(services.posthogHost);
const utility = document.body.classList.contains('daybreak-utility');
const writingPage = document.body.dataset.writingPage;
// The SDK arrives a few seconds after the page (see the end of this file). What a visitor does before then, a résumé
// opened straight away, a dive begun at once, is kept and sent after the page view instead of being lost.
const early = createEarlyAnalytics();
export function track(event, properties = {}) {
  feedbackEntry?.observe(event);
  if (!enabled || !configured || utility) return;
  journey?.observe(event, properties);
  const clean = eventProperties(event,properties);
  if (!clean) return;
  if (!client) { if (configured) early.add(event,clean); return; }
  try { client.capture(event,clean); } catch { /* Analytics never interrupts the portfolio. */ }
}
const isReading = document.body.classList.contains('reading-page');
const pageProject = location.pathname.match(/\/projects\/([a-z0-9-]+)\//)?.[1];
if (isReading) captureReadingInteractions(track, () => enabled, pageProject);
// Shared static footers offer the same private form. Writing and utility
// pages keep their previous analytics contract: feedback is submission-only
// there and does not create new analytics events.
if ((!writingPage && !utility) || document.querySelector('[data-daybreak-feedback-slot]')) {
  feedbackEntry=mountFeedbackEntry(writingPage || utility ? () => {} : track);
}
if (writingPage==='article') {
  let listened=false, clicked=false;
  document.addEventListener('click',event=>{
    if (!clicked && enabled && configured && event.isTrusted && event.target.closest?.('[data-narration-play]')) {
      clicked=true;
      track('article_audio_clicked');
    }
  },true);
  document.addEventListener('playing', event=>{
    if (event.isTrusted && event.target.matches?.('[data-narration-media]') && !listened && enabled && configured) {
      listened=true;
      track('article_audio_started');
    }
  },true); // Native media playing does not bubble.
}
journey=utility?{start(){},flush(){},reset(){},observe(){}}:mountJourney({
  allowed:()=>enabled && configured && (isReading || location.pathname==='/ocean.html') && location.hostname==='anshulramprasad-portfolio.vercel.app',
  campaign:campaignProperties(location.search),
  send:(event,properties)=>{if(!client || !enabled)return false;try{client.capture(event,eventProperties(event,properties));return true;}catch{return false;}},
});

function pageview() {
  const project = location.pathname.match(/\/projects\/([a-z0-9-]+)\//)?.[1];
  track('$pageview',{experience:document.body.classList.contains('reading-page')?'reading':'ocean',...(project?{project_id:project}:{}), ...campaignProperties(location.search)});
  if (project) track('project_opened',{project_id:project,experience:'reading'});
}
async function start() {
  if (!configured || !enabled || utility) return;
  if (client) { client.opt_in_capturing({captureEventName:false}); pageview(); journey.flush(); return; }
  if (loading) return loading;
  loading = (async()=> {
    const {default:posthog} = await import(new URL('./vendor/posthog.js',import.meta.url).href);
    if (!enabled) return;
    posthog.init(services.posthogToken, {
      api_host:services.posthogHost, autocapture:false, capture_pageview:false, capture_pageleave:true,
      disable_session_recording:true, disable_surveys:true, disable_external_dependency_loading:true,
      advanced_disable_flags:true, capture_performance:false, capture_exceptions:false, enable_heatmaps:false,
      person_profiles:'never', persistence:'localStorage', cross_subdomain_cookie:false, ip:false,
      before_send:event=>enabled?sanitizeEvent(event):null,
      loaded:sdk=> { client=sdk; if (enabled) { sdk.opt_in_capturing({captureEventName:false}); pageview(); for (const [event,properties] of early.drain()) track(event,properties); journey.flush(); } else { early.clear(); sdk.opt_out_capturing(); } },
    });
  })().catch(()=>{}).finally(()=>{loading=null;});
  return loading;
}
function paint() {
  document.querySelectorAll('[data-analytics-toggle]').forEach(button=> {
    button.hidden = !configured;
    button.textContent = enabled ? 'Analytics on · turn off' : 'Analytics off · enable';
    button.setAttribute('aria-pressed',String(enabled && configured));
    button.disabled = !configured || signalOff();
  });
}
function setConsent(next) {
  if (next === enabled) return;
  enabled = next;
  if (enabled) { journey.start(); void start(); }
  else { journey.reset(); early.clear(); client?.opt_out_capturing(); }
  paint();
}
const reconcileConsent = () => setConsent(savedConsent(enabled));
addEventListener('storage',event=>{ if (event.key === CONSENT_KEY || event.key === null) reconcileConsent(); });
// A suspended tab may never receive the storage event. Reconcile before the
// journey's bubble listeners restore or write anything.
addEventListener('pageshow',reconcileConsent,true);
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) reconcileConsent(); });
document.addEventListener('click',event=> {
  const toggle=event.target.closest?.('[data-analytics-toggle]');
  if (toggle) {
    if (toggle.disabled) return;
    const next = !enabled;
    try { localStorage.setItem(CONSENT_KEY,next?'yes':'no'); } catch {}
    setConsent(next);return;
  }
  const anchor=event.target.closest?.('a[href]');if (!anchor) return;
  const url=new URL(anchor.href,location.href);
  if (/\.pdf$/i.test(url.pathname)) track('resume_clicked',{action:anchor.hasAttribute('download')?'download':'open'});
  else if (url.protocol==='mailto:') track('contact_clicked',{channel:'email'});
  else if (isReading && url.origin!==location.origin && ['https:','http:'].includes(url.protocol) && anchor.hasAttribute('data-project-link')) track('project_link_clicked', {
    project_id: pageProject, experience: 'reading', link_position: anchor.dataset.projectLink === 'header' ? 'header' : 'links',
    destination: url.hostname.replaceAll('.','_'),
  });
  else if (/^(www\.)?linkedin\.com$/.test(url.hostname)) track('contact_clicked',{channel:'linkedin'});
  else if (url.origin!==location.origin && ['https:','http:'].includes(url.protocol)) track('project_link_clicked',{destination:url.hostname.replaceAll('.','_')});
});
let submerged = document.body.dataset.submerged === 'true';
new MutationObserver(()=> {
  const next = document.body.dataset.submerged === 'true';
  if (next !== submerged) { track(next?'dive_started':'dive_completed'); submerged=next; }
}).observe(document.body,{attributes:true,attributeFilter:['data-submerged']});
// The SDK waits for the page to finish loading and for an idle moment, so it never competes with the ocean's first build.
paint();
const idle = () => (window.requestIdleCallback ? requestIdleCallback(() => void start(), { timeout: 4000 }) : setTimeout(() => void start(), 1500));
if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
