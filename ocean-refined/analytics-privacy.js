import {cleanJourney} from './journey-schema.js';
// Public deployment allowlist; previews and dev never initialize the live collector.
export const PRODUCTION_ANALYTICS_HOSTS = Object.freeze([
  'anshulramprasad-portfolio.vercel.app', 'anshul-portfolio-rho.vercel.app',
  'anshul-portfolio-anshulmaos-projects.vercel.app', 'anshul-portfolio-git-main-anshulmaos-projects.vercel.app',
]);
export const analyticsHostAllowed = hostname => PRODUCTION_ANALYTICS_HOSTS.includes(hostname);
export const EVENT_PROPERTIES = {
  '$pageview':['project_id','experience','campaign_source','campaign_medium','campaign_name'], '$pageleave':[],
  portfolio_section_opened:['section','project_id'], project_opened:['project_id','experience'],
  reading_section_reached:['section','project_id','progress'],
  reading_scroll_depth:['project_id','progress'],
  reading_cta_clicked:['action','project_id','target_project','section','target_section'],
  reading_performance:['ready_ms'], article_audio_clicked:[], article_audio_started:[],
  faq_question_submitted:[], faq_answer_completed:[], faq_answer_failed:[], faq_answer_cancelled:[],
  intake_failed:['route','reason','status'],
  project_link_clicked:['destination','project_id','experience','link_position'], resume_clicked:['action'], contact_clicked:['channel'],
  dive_started:[], dive_completed:[], feedback_started:['source'], feedback_submit_attempted:['source'], feedback_saved:['source'], feedback_submit_failed:['source'],
  reef_photo_taken:[], reef_photo_downloaded:[], reef_photo_zoomed:[], reef_photo_shared:[], dive_summary_opened:[], artifact_collected:['artifact_id'],
  // The profile card on the surface diver (diver-profile.js), and how it was reached.
  profile_opened:['input'],
  // The guided dive (guided-dive.js): a funnel by step, and how each tour ended.
  tour_started:['from','tour_version'], tour_step:['step','index','tour_version'], tour_taken_over:['step','index','tour_version'], tour_rejoined:['step','index','tour_version'],
  tour_ended:['step','index','how','tour_version'],
  // The wreck's card (site-cards.js): a project picked on it. The card back at the surface after a dive
  // (surface-ending.js): that it came up, and what was chosen on it.
  project_previewed:['project_id'], ending_shown:['sites','toured'], ending_action:['action','project_id'],
  // How the ocean ran (health-report.js): once each per visit, coarse values only (health-summary.js).
  world_ready:['quality','gpu_tier','gpu_family','viewport','ready_ms'], world_failed:['quality','gpu_tier','gpu_family','viewport','reason'],
  world_health:['quality','gpu_tier','gpu_family','viewport','frames','frame_mean_ms','frame_p95_ms','slow_frame_pct','long_tasks','dived','script_errors'],
  script_error:['file','line','reason'],
};
export function eventProperties(event, properties = {}) {
  if (event==='journey_step') return cleanJourney(properties);
  if (!Object.hasOwn(EVENT_PROPERTIES,event)) return null;
  return Object.fromEntries(EVENT_PROPERTIES[event].filter(key=>Object.hasOwn(properties,key))
    .map(key=>[key,properties[key]]).filter(([key,value])=>event.startsWith('feedback_')&&key==='source' ? ['reading','summary','safety_stop'].includes(value) : typeof value==='number' ? Number.isFinite(value) : typeof value==='string' && /^[a-z0-9_-]{1,60}$/i.test(value)));
}
export function safeURL(value) {
  try { const url = new URL(value); return ['https:','http:'].includes(url.protocol) ? url.origin + url.pathname : ''; }
  catch { return ''; }
}
export function sanitizeEvent(event) {
  if (!event) return null;
  // Keep SDK measurement fields, remove all URL queries, fragments, person updates,
  // campaign strings and initial attribution values which can contain personal data.
  const properties = {...event.properties};
  for (const key of Object.keys(properties)) {
    if (key === '$set' || key === '$set_once' || /initial_|utm_|gclid|fbclid|msclkid/i.test(key)) delete properties[key];
    else if (/url|referrer/i.test(key) && typeof properties[key] === 'string') properties[key] = safeURL(properties[key]);
  }
  return {...event, properties};
}

const CAMPAIGN_VALUES = {
  utm_source: ['linkedin', 'portfolio', 'github', 'email', 'application', 'resume'],
  utm_medium: ['portfolio', 'social', 'email', 'referral', 'application'],
  utm_campaign: ['rae-engage', 'portfolio', 'job-search'],
};
export function campaignProperties(search) {
  const params = new URLSearchParams(search);
  const names = {utm_source: 'campaign_source', utm_medium: 'campaign_medium', utm_campaign: 'campaign_name'};
  return Object.fromEntries(Object.entries(CAMPAIGN_VALUES).flatMap(([key, allowed]) => {
    const value = params.get(key)?.toLowerCase().trim().replace(/ +/g, '-');
    return allowed.includes(value) ? [[names[key], value]] : [];
  }));
}
