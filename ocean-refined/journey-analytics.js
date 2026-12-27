import {createJourney} from './journey-state.js';
import {PROJECTS} from './journey-schema.js';
// Hooks consume event names, never raw dive records, user text, coordinates or full URLs.
export function mountJourney({allowed, send, campaign}) {
  let storage;try{storage=sessionStorage;}catch{}
  const journal=createJourney({storage,allowed,send,campaign});
  const reading=document.body.classList.contains('reading-page');
  const project=location.pathname.match(/^\/projects\/([a-z0-9-]+)\/(?:index\.html)?$/)?.[1];
  const surface=reading?'reading':'ocean';
  const writingPage=document.body.dataset.writingPage;
  const pageStage=writingPage==='index'?'writing':writingPage==='article'?'article':document.body.classList.contains('bookshelf-page')?'bookshelf':PROJECTS.includes(project)?`case_${project}`:reading?'reading':'ocean';
  function start(){if(allowed()){journal.record('entry','entered');journal.record(pageStage,'entered',surface);}}
  if(!allowed())journal.clear();
  start();
  addEventListener('pagehide',journal.release);
  addEventListener('pageshow',({persisted})=>{
    if(!persisted)return;
    journal.release();start();journal.flush();
  });

  // Check the exact pixel threshold, not an IntersectionObserver ratio bucket.
  // On long sections a ratio may not cross at the visible height we measure.
  const readingStages=['about','experience','projects','resume','contact'];
  const visible=reading ? [...document.querySelectorAll('[data-reading-section]')]
    .map(el=>({el,stage:el.dataset.readingSection,ms:0,shown:false}))
    .filter(({stage})=>readingStages.includes(stage)) : [];
  let pageMs=0,last=performance.now(),lastActive=Date.now();
  const resetVisibility=()=>{for(const v of visible)v.shown=false;};
  addEventListener('visibilitychange',()=>{
    resetVisibility();
    if(document.visibilityState!=='visible')return;
    if(Date.now()-lastActive>=30*60*1000){pageMs=0;for(const v of visible)v.ms=0;}
    lastActive=Date.now();start();
  });
  setInterval(()=>{
    const t=performance.now(),dt=Math.min(1100,t-last);last=t;
    if(document.visibilityState!=='visible'||!allowed()||document.querySelector('dialog[open]')){resetVisibility();return;}
    const viewport=window.innerHeight;
    for(const v of visible){
      const r=v.el.getBoundingClientRect();
      const shown=r.height>0 && Math.min(r.bottom,viewport)-Math.max(r.top,0)>=Math.min(160,r.height/2);
      if(shown&&v.shown)v.ms+=dt;
      v.shown=shown;
    }
    lastActive=Date.now();pageMs+=dt;if(pageMs>=10000)journal.record(pageStage,'engaged',surface);
    for(const {stage,ms,shown} of visible)if(shown){if(ms>=2000)journal.record(stage,'viewed','reading');if(ms>=10000)journal.record(stage,'engaged','reading');}
  },1000);
  addEventListener('oceancheckpoint',e=>{const id=e.detail?.stage;if(['about','experience','projects'].includes(id))journal.record(`site_${id}`,'viewed','ocean');});
  function observe(event,p={}) {
    if(!allowed())return;
    if(event==='article_audio_clicked' && writingPage==='article')journal.record('article_audio','clicked','reading');
    if(event==='article_audio_started' && writingPage==='article')journal.record('article_audio','started','reading');
    if(event==='reading_cta_clicked' && reading){
      const destinations={open_writing:'writing',open_article:'article',open_bookshelf:'bookshelf',open_ocean:'ocean',open_home:'reading',project_link:'project_link'};
      const target=p.action==='open_project'&&PROJECTS.includes(p.target_project)?`case_${p.target_project}`
        :p.action==='section_jump'&&readingStages.includes(p.target_section)?p.target_section:destinations[p.action];
      if(target)journal.record(target,'clicked','reading');
      // Existing contact/resume events already supply a once-only journey click;
      // do not duplicate them here. Feedback open/save remains explicit.
    }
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
    if(event==='project_link_clicked' && !reading && PROJECTS.includes(p.project_id))journal.record('project_link','clicked','ocean');
    if(event==='project_previewed' && PROJECTS.includes(p.project_id))journal.record(`case_${p.project_id}`,'viewed','ocean');
    if(event==='dive_summary_opened')journal.record('summary','opened','summary');
    if(event==='resume_clicked')journal.record('resume','clicked',surface);
    if(event==='contact_clicked')journal.record('contact','clicked',surface);
    if(event==='faq_question_submitted')journal.record('faq','submitted','reading');
    if(event==='faq_answer_completed')journal.record('faq','completed','reading');
    if(event==='faq_answer_failed')journal.record('faq','failed','reading');
    if(event==='faq_answer_cancelled')journal.record('faq','cancelled','reading');
    if(event==='feedback_started')journal.record('feedback','opened',p.source||'safety_stop');
    if(event==='feedback_submit_attempted')journal.record('feedback','started',p.source||'safety_stop');
    if(event==='feedback_submit_failed')journal.record('feedback','failed',p.source||'safety_stop');
    if(event==='feedback_saved')journal.record('feedback','submitted',p.source||'safety_stop');
    if(event==='reef_photo_taken')journal.record('photo','completed','ocean');
    if(event==='artifact_collected')journal.record('collection','completed','ocean');
  }
  return {observe,flush:journal.flush,reset(){journal.clear();pageMs=0;for(const v of visible){v.ms=0;v.shown=false;}},start};
}
