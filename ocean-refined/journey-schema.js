// Public, finite measurement vocabulary. Never accept user text or position data here.
export const JOURNEY_VERSION = 1;
export const PROJECTS = ['rae','reengage','sage','wattmana','openclaw','ocean-world','rim-rush'];
export const STAGES = ['entry','reading','writing','article','article_audio','bookshelf','project_link','ocean','about','experience','projects','resume','contact',
  'dive','tour','tour_welcome','tour_about','tour_experience','tour_projects','tour_descent-line','tour_highlight-wreck',
  'site_about','site_experience','site_projects','summary','faq','feedback','photo','collection',
  ...PROJECTS.map(id=>`case_${id}`)];
export const ACTIONS = ['entered','viewed','engaged','clicked','started','completed','taken_over','skipped','opened','submitted','failed','cancelled'];
export const SOURCES = ['page','reading','ocean','summary','safety_stop'];
export const AGE_BUCKETS = ['under_10s','10_29s','30_59s','1_2m','2_5m','5m_plus'];
export function ageBucket(ms) { return AGE_BUCKETS[ms<10000?0:ms<30000?1:ms<60000?2:ms<120000?3:ms<300000?4:5]; }
export const CAMPAIGNS = {
  campaign_source:['linkedin','portfolio','github','email','application','resume'],
  campaign_medium:['portfolio','social','email','referral','application'],
  campaign_name:['rae-engage','portfolio','job-search'],
};
export function cleanJourney(value = {}) {
  if (value.schema_version!==JOURNEY_VERSION || !STAGES.includes(value.stage) || !ACTIONS.includes(value.action)
    || !/^[0-9a-f-]{36}$/.test(value.journey_id||'') || !Number.isInteger(value.sequence) || value.sequence<1 || value.sequence>128
    || !AGE_BUCKETS.includes(value.elapsed_bucket) || !SOURCES.includes(value.surface)) return null;
  const clean = Object.fromEntries(['schema_version','stage','action','journey_id','sequence','elapsed_bucket','surface'].map(k=>[k,value[k]]));
  for (const [key,allowed] of Object.entries(CAMPAIGNS)) if (allowed.includes(value[key])) clean[key]=value[key];
  if (['full','highlights'].includes(value.tour_variant)) clean.tour_variant=value.tour_variant;
  return clean;
}
