import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createJourney,JOURNEY_KEY} from '../ocean-refined/journey-state.js';
import {cleanJourney} from '../ocean-refined/journey-schema.js';
import {eventProperties,campaignProperties,analyticsHostAllowed,PRODUCTION_ANALYTICS_HOSTS} from '../ocean-refined/analytics-privacy.js';
function fixture(){let t=100000,enabled=true,ready=false;const data=new Map(),sent=[];const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};const args={storage,now:()=>t,uuid:()=> '01234567-89ab-4def-8123-0123456789ab',allowed:()=>enabled,send:(e,p)=>{if(!ready)return false;sent.push([e,p]);return true;},campaign:campaignProperties('?utm_source=linkedin&utm_campaign=job-search&email=private')};return {storage,data,sent,args,make:()=>createJourney(args),setTime:v=>t=v,enable:v=>enabled=v,ready:()=>ready=true};}
test('ordered once-only stages survive navigation before SDK arrives without sharing the legacy queue',()=>{const f=fixture(),a=f.make();a.record('entry','entered');a.record('resume','clicked','reading');a.record('resume','clicked','reading');assert.equal(f.sent.length,0);const b=f.make();b.record('entry','entered');b.record('contact','clicked','reading');f.ready();b.flush();assert.deepEqual(f.sent.map(([,p])=>p.sequence),[1,2,3]);assert.deepEqual(f.sent.map(([,p])=>p.stage),['entry','resume','contact']);b.flush();assert.equal(f.sent.length,3);assert.equal(f.sent[2][1].campaign_source,'linkedin');});
test('privacy signal clears pending data; nothing replays when later enabled',()=>{const f=fixture(),j=f.make();j.record('entry','entered');f.enable(false);j.flush();assert.equal(f.data.has(JOURNEY_KEY),false);f.ready();f.enable(true);j.record('reading','entered');assert.equal(f.sent.length,1);assert.equal(f.sent[0][1].sequence,1);});
test('idle after 30 minutes starts a new sequence and no arbitrary values pass',()=>{const f=fixture();f.ready();const j=f.make();j.record('entry','entered');f.setTime(1900001);j.record('entry','entered');assert.deepEqual(f.sent.map(([,p])=>p.sequence),[1,1]);assert.equal(j.record('alice@example.com','viewed'),false);assert.equal(j.record('reading','arbitrary'),false);const clean=eventProperties('journey_step',{...f.sent[0][1],email:'secret',path:[[1,2]],feedback:'private',campaign_name:'alice'});assert.equal(clean.email,undefined);assert.equal(clean.path,undefined);assert.equal(clean.campaign_name,undefined);assert.equal(cleanJourney({...clean,stage:'secret'}),null);});
test('stored payload is sanitized again before sending, including added fields',()=>{const f=fixture(),j=f.make();j.record('entry','entered');const s=JSON.parse(f.storage.getItem(JOURNEY_KEY));s.pending[0].email='private';f.storage.setItem(JOURNEY_KEY,JSON.stringify(s));f.ready();f.make().flush();assert.equal(f.sent[0][1].email,undefined);});
test('first allowlisted campaign survives internal navigation; new arbitrary campaigns never replace it',()=>{const f=fixture();f.make().record('entry','entered');f.ready();const j=createJourney({...f.args,campaign:{campaign_source:'email',campaign_name:'secret-person'}});j.record('projects','viewed','reading');assert.equal(f.sent.at(-1)[1].campaign_source,'linkedin');assert.equal(f.sent.at(-1)[1].campaign_name,'job-search');});
test('invalid old storage is ignored and privacy-off creates no ID or storage',()=>{const f=fixture();f.data.set(JOURNEY_KEY,'{"id":"bad"}');f.enable(false);const j=f.make();assert.equal(j.record('entry','entered'),false);assert.equal(f.data.size,0);f.enable(true);f.ready();j.record('entry','entered');assert.equal(f.sent[0][1].sequence,1);});
test('a restored journal picks up another page’s sequence without replaying or replacing storage',()=>{
  const f=fixture(),profile=f.make();
  profile.record('entry','entered');profile.record('reading','entered','reading');
  profile.release();
  const casePage=f.make();casePage.record('case_rae','entered','reading');
  f.ready();profile.release();profile.record('resume','clicked','reading');
  assert.deepEqual(f.sent.map(([,p])=>[p.sequence,p.stage]),[[1,'entry'],[2,'reading'],[3,'case_rae'],[4,'resume']]);
});

test('Writing stages are finite and audio carries no custom visitor or playback fields',()=>{
 const f=fixture(),j=f.make();f.ready();
 for(const [stage,action] of [['writing','entered'],['article','entered'],['article_audio','started']])assert.equal(j.record(stage,action,'reading'),true);
 assert.equal(j.record('article_audio','started','reading'),false);
 assert.deepEqual(f.sent.map(([,p])=>p.stage),['writing','article','article_audio']);
 assert.deepEqual(eventProperties('article_audio_started',{voice:'male',rate:2,position:40,email:'private',article:'private'}),{});
});
test('only exact production aliases are measurement-eligible',()=>{
 assert.equal(PRODUCTION_ANALYTICS_HOSTS.length,4);
 for(const host of PRODUCTION_ANALYTICS_HOSTS)assert.equal(analyticsHostAllowed(host),true);
 for(const host of ['localhost','127.0.0.1','preview-test.vercel.app','anshul-portfolio-git-fix-anshulmaos-projects.vercel.app','anshulramprasad-portfolio.vercel.app.example.com'])assert.equal(analyticsHostAllowed(host),false);
});

test('FAQ and feedback availability funnel accepts only finite metadata, never submission contents',()=>{
 const f=fixture(),j=f.make();f.ready();
 for(const [stage,action,surface] of [['faq','submitted','reading'],['faq','failed','reading'],['faq','completed','reading'],['feedback','opened','reading'],['feedback','started','reading'],['feedback','failed','reading'],['feedback','submitted','reading']])assert.equal(j.record(stage,action,surface),true);
 assert.equal(j.record('feedback','submitted','reading'),false);
 for(const event of ['faq_question_submitted','faq_answer_completed','faq_answer_failed','faq_answer_cancelled','article_audio_clicked','article_audio_started'])assert.deepEqual(eventProperties(event,{question:'secret',answer:'private',voice:'m',speed:2}),{});
 for(const event of ['feedback_started','feedback_submit_attempted','feedback_submit_failed','feedback_saved'])assert.deepEqual(eventProperties(event,{source:'reading',rating:4,feedback:'secret',email:'private',category:'contact'}),{source:'reading'});
});
