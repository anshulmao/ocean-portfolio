import {createJourney} from './journey-state.js';
import {PROJECTS} from './journey-schema.js';
// Hooks consume event names, never raw dive records, user text, coordinates or full URLs.
export function mountJourney({allowed, send, campaign}) {
  let storage;try{storage=sessionStorage;}catch{}
  const journal=createJourney({storage,allowed,send,campaign});
  const reading=document.body.classList.contains('reading-page');
  const project=location.pathname.match(/^\/projects\/([a-z0-9-]+)\/(?:index\.html)?$/)?.[1];
  const surface=reading?'reading':'ocean';
  const pageStage=PROJECTS.includes(project)?`case_${project}`:reading?'reading':'ocean';
  function start(){if(allowed()){journal.record('entry','entered');journal.record(pageStage,'entered',surface);}}
  if(!allowed())journal.clear();
  start();

  // Visibility, not scrolling past a section, is the denominator. Dwell is active-tab time, not proof of reading.
  const visible=new Map();
  if(reading && typeof IntersectionObserver!=='undefined'){
    const observer=new IntersectionObserver(entries=>{for(const e of entries){
      const id=e.target.dataset.readingSection;
      if(!['about','experience','projects','resume','contact'].includes(id))continue;
      const shown=e.isIntersecting && e.intersectionRect.height>=Math.min(160,e.boundingClientRect.height/2);
      const old=visible.get(id)||{ms:0};visible.set(id,{...old,shown});
    }},{threshold:[0,.05,.1,.25,.5,.75,1]});
    document.querySelectorAll('[data-reading-section]').forEach(el=>observer.observe(el));
  }
  let pageMs=0,last=performance.now(),lastActive=Date.now();
  addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){
    if(Date.now()-lastActive>=30*60*1000){pageMs=0;for(const v of visible.values())v.ms=0;}
    lastActive=Date.now();start();
  }});
  setInterval(()=>{
    const t=performance.now(),dt=Math.min(1100,t-last);last=t;
    if(document.visibilityState!=='visible'||!allowed()||document.querySelector('dialog[open]'))return;
    lastActive=Date.now();pageMs+=dt;if(pageMs>=10000)journal.record(pageStage,'engaged',surface);
    for(const [stage,v] of visible)if(v.shown){v.ms+=dt;if(v.ms>=2000)journal.record(stage,'viewed','reading');if(v.ms>=10000)journal.record(stage,'engaged','reading');}
  },1000);
  addEventListener('oceancheckpoint',e=>{const id=e.detail?.stage;if(['about','experience','projects'].includes(id))journal.record(`site_${id}`,'viewed','ocean');});
  function observe(event,p={}) {
    if(!allowed())return;
    if(event==='dive_started')journal.record('dive','started','ocean');
    if(event==='dive_completed')journal.record('dive','completed','ocean');
    const tour_variant=p.tour_version===13?'highlights':p.tour_version===12?'full':undefined;
    const tour=(stage,action)=>journal.record(stage,action,'ocean',{tour_variant});
    if(event==='tour_started')tour('tour','started');
    if(event==='tour_taken_over')tour('tour','taken_over');
    if(event==='tour_step')tour(`tour_${p.step}`,'viewed');
    if(event==='tour_ended') {
      if(['descent-line','highlight-wreck'].includes(p.step) && ['surface','explore'].includes(p.how))tour('tour','completed');
      else if(['exit','explore','surface'].includes(p.how))tour('tour','skipped');
    }
    if(event==='portfolio_section_opened'){
      journal.record(p.section,'opened','ocean');
      if(PROJECTS.includes(p.project_id))journal.record(`case_${p.project_id}`,'opened','ocean');
    }
    if(event==='project_previewed' && PROJECTS.includes(p.project_id))journal.record(`case_${p.project_id}`,'viewed','ocean');
    if(event==='dive_summary_opened')journal.record('summary','opened','summary');
    if(event==='resume_clicked')journal.record('resume','clicked',surface);
    if(event==='contact_clicked')journal.record('contact','clicked',surface);
    if(event==='feedback_started')journal.record('feedback','opened',p.source||'safety_stop');
    if(event==='feedback_saved')journal.record('feedback','submitted',p.source||'safety_stop');
    if(event==='reef_photo_taken')journal.record('photo','completed','ocean');
    if(event==='artifact_collected')journal.record('collection','completed','ocean');
  }
  return {observe,flush:journal.flush,reset(){journal.clear();pageMs=0;for(const v of visible.values())v.ms=0;},start};
}
