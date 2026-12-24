import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {launchBrowser} from './browser.mjs';
const origin='https://anshulramprasad-portfolio.vercel.app';
const root=path.resolve('dist');
const browser=await launchBrowser({headless:true,args:['--no-sandbox'],ignoreDefaultArgs:['--disable-back-forward-cache']});
const results=[];
async function setup({privacy,viewport={width:390,height:844},delay=false,failures=0}={}) {
 const context=await browser.newContext({viewport});let release;const gate=new Promise(r=>release=r),posts=[];
 await context.addInitScript(p=>{window.__events=[];if(p)sessionStorage.setItem('ocean-journey-v1',JSON.stringify({pending:[{private:'should-be-cleared'}]}));if(p==='gpc')Object.defineProperty(navigator,'globalPrivacyControl',{value:true});if(p==='dnt')Object.defineProperty(navigator,'doNotTrack',{value:'1'});if(p==='off')localStorage.setItem('ocean-analytics-consent-v1','no');},privacy);
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='intake.invalid' && route.request().method()==='OPTIONS') return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':'content-type,apikey'}});
  if(url.hostname==='intake.invalid') {posts.push(route.request().postDataJSON());if(failures-->0)return route.fulfill({status:503,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({error:'Synthetic failure'})});return route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({saved:true})});}
  if(url.origin!==origin)return route.abort();
  if(url.pathname==='/services-config.js')return route.fulfill({contentType:'text/javascript',body:"export const services={posthogToken:'phc_mock',posthogHost:'https://collector.invalid',supabaseURL:'https://intake.invalid',supabaseKey:'mock'}"});
  if(url.pathname==='/vendor/posthog.js') {if(delay)await gate;return route.fulfill({contentType:'text/javascript',body:`export default {init(token,config){window.__sdkConfig=config;const sdk={capture(event,properties){const value=config.before_send({event,properties:{...properties,$host:location.hostname}});if(value)window.__events.push(value);},opt_in_capturing(){},opt_out_capturing(){}};config.loaded(sdk);}}`});}
  let rel=decodeURIComponent(url.pathname);if(rel.endsWith('/'))rel+='index.html';
  const file=path.resolve(root,'.'+rel);if(!file.startsWith(root+'/'))return route.abort();
  try{const body=await fs.readFile(file);const ext=path.extname(file);const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.woff2':'font/woff2'};return route.fulfill({body,contentType:types[ext]||'application/octet-stream'});}catch{return route.abort();}
 });
 const page=await context.newPage();return {context,page,posts,release};
}
try {
 const x=await setup({delay:true});
 await x.page.goto(origin+'/profile.html?utm_source=linkedin&utm_medium=social&utm_campaign=job-search&email=secret@example.com');
 await x.page.waitForURL(origin+'/?utm_source=linkedin&utm_medium=social&utm_campaign=job-search&email=secret@example.com');
 await x.page.waitForSelector('[data-feedback-entry=reading]');
 await x.page.evaluate(async()=>{const {track}=await import('/analytics.js');for(let i=0;i<40;i++)track('reading_section_reached',{section:'projects',progress:100});track('resume_clicked',{action:'download'});track('contact_clicked',{channel:'email'});});
 x.release();await x.page.waitForFunction(()=>window.__events.some(e=>e.event==='journey_step'));
 let events=await x.page.evaluate(()=>window.__events.filter(e=>e.event==='journey_step').map(e=>e.properties));
 assert.deepEqual(events.map(e=>e.sequence),[1,2,3,4]);assert.ok(events.some(e=>e.stage==='resume'));assert.ok(events.some(e=>e.stage==='contact'));
 const legacy=await x.page.evaluate(()=>window.__events.map(e=>e.event));assert.ok(legacy.includes('resume_clicked')&&legacy.includes('contact_clicked'),'#73 early queue retains both intents');
 assert.ok(events.every(e=>e.campaign_source==='linkedin'&&!JSON.stringify(e).includes('secret')));
 await x.page.locator('#projects').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
 await x.page.waitForFunction(()=>window.__events.some(e=>e.properties.stage==='projects'&&e.properties.action==='viewed'),null,{timeout:8000});
 events=await x.page.evaluate(()=>window.__events.filter(e=>e.event==='journey_step').map(e=>e.properties));assert.ok(events.some(e=>e.stage==='projects'&&e.action==='viewed'));
 const jid=events[0].journey_id;
 await x.page.goto(origin+'/projects/rae/index.html#case-evidence');await x.page.waitForFunction(()=>window.__events.some(e=>e.event==='journey_step'));
 events=await x.page.evaluate(()=>window.__events.filter(e=>e.event==='journey_step').map(e=>e.properties));assert.equal(events[0].journey_id,jid);assert.equal(events[0].campaign_source,'linkedin');assert.ok(events.some(e=>e.stage==='case_rae'&&e.action==='entered'));
 await x.page.locator('[data-feedback-entry]').click();await x.page.screenshot({path:'/tmp/ocean-feedback-reading.png'});assert.equal(x.posts.length,0);await x.page.locator('.portfolio-feedback .csat-star').nth(3).click();for(let i=0;i<3;i++)await x.page.getByRole('button',{name:'Next',exact:true}).click();await x.page.locator('.portfolio-feedback textarea').fill('Synthetic private note');assert.equal(x.posts.length,0);await x.page.locator('.portfolio-feedback [type=submit]').click();await x.page.waitForFunction(()=>!document.querySelector('.portfolio-feedback .csat-success').hidden);
 assert.equal(x.posts.length,1);assert.equal(x.posts[0].depthMeters,0);assert.equal(x.posts[0].contact,null);assert.equal(x.posts[0].feedback,'Synthetic private note');
 const payloads=await x.page.evaluate(()=>JSON.stringify(window.__events));assert.ok(!payloads.includes('Synthetic private note'));assert.ok(payloads.includes('submitted'));
 await x.page.locator('.portfolio-feedback [data-close]').click();assert.equal(await x.page.evaluate(()=>document.activeElement.hasAttribute('data-feedback-entry')),true);
 results.push('390px built profile → real case page: attribution/ordering, independent startup queue, visible section, explicit-submit feedback, focus restore');await x.context.close();
 for(const privacy of ['gpc','dnt','off']){const y=await setup({privacy});await y.page.goto(origin+'/profile.html');await y.page.waitForTimeout(2200);assert.equal(await y.page.evaluate(()=>window.__events.length),0);assert.equal(await y.page.evaluate(()=>sessionStorage.getItem('ocean-journey-v1')),null);assert.equal(await y.page.locator('[data-feedback-entry]').count(),1);await y.context.close();results.push(privacy+': no events or journey storage; feedback still available');}
 const retry=await setup({viewport:{width:320,height:568},failures:2});await retry.page.goto(origin+'/projects/rae/');await retry.page.locator('[data-feedback-entry]').click();await retry.page.locator('.portfolio-feedback .csat-star').nth(2).click();for(let i=0;i<3;i++)await retry.page.getByRole('button',{name:'Next',exact:true}).click();await retry.page.locator('.portfolio-feedback textarea').fill('Synthetic retry');
 for(let i=0;i<2;i++){await retry.page.locator('.portfolio-feedback [type=submit]').click();await retry.page.locator('.portfolio-feedback [role=alert]').waitFor({state:'visible'});}
 assert.equal(retry.posts.length,2);assert.equal(retry.posts[0].id,retry.posts[1].id);assert.equal(await retry.page.locator('.portfolio-feedback textarea').inputValue(),'Synthetic retry');
 await retry.page.locator('.portfolio-feedback textarea').fill('Synthetic edited retry');await retry.page.locator('.portfolio-feedback [type=submit]').click();await retry.page.waitForFunction(()=>!document.querySelector('.portfolio-feedback .csat-success').hidden);assert.notEqual(retry.posts[1].id,retry.posts[2].id);
 assert.equal(await retry.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await retry.page.keyboard.press('Escape');assert.equal(await retry.page.locator('.portfolio-feedback').evaluate(e=>e.open),false);await retry.context.close();results.push('320px feedback: retry preserves ID/text, edited payload gets new ID, Escape closes, no horizontal overflow');
 const opt=await setup({delay:true});await opt.page.goto(origin+'/privacy.html');await opt.page.locator('[data-analytics-toggle]').click();opt.release();await opt.page.waitForTimeout(2000);assert.equal(await opt.page.evaluate(()=>sessionStorage.getItem('ocean-journey-v1')),null);assert.equal(await opt.page.evaluate(()=>window.__events.length),0);await opt.context.close();results.push('Opt-out before delayed SDK: pending events erased, not replayed');
 const restore=await setup();
 await restore.page.goto(origin+'/profile.html');
 await restore.page.waitForFunction(()=>window.__events.some(e=>e.properties.stage==='reading'));
 const saved=await restore.page.evaluate(()=>JSON.parse(sessionStorage.getItem('ocean-journey-v1')));
 await restore.page.locator('.dv-find[href="/projects/rae/"]').click();
 await restore.page.waitForFunction(()=>window.__events.some(e=>e.properties.stage==='case_rae'));
 const afterCase=await restore.page.evaluate(()=>JSON.parse(sessionStorage.getItem('ocean-journey-v1')));
 assert.equal(afterCase.id,saved.id);
 assert.ok(afterCase.sequence>saved.sequence);
 await restore.page.goBack();
 await restore.page.evaluate(async()=>{
   const {track}=await import('/analytics.js');
   track('resume_clicked',{action:'download'});
 });
 await restore.page.waitForFunction(()=>window.__events.some(e=>e.properties.stage==='resume' && e.properties.action==='clicked'));
 const resumed=await restore.page.evaluate(()=>window.__events.find(e=>e.properties.stage==='resume' && e.properties.action==='clicked').properties);
 assert.equal(resumed.journey_id,afterCase.id);
 assert.ok(resumed.sequence>afterCase.sequence,'Back must not reuse the profile’s stale sequence');
 await restore.context.close();results.push('Built profile → case → Back → résumé remains sequenced in the same tab');

 const tabs=await setup();
 await tabs.page.goto(origin+'/projects/reengage/');
 await tabs.page.waitForFunction(()=>window.__events.some(e=>e.event==='journey_step'));
 const second=await tabs.context.newPage();await second.goto(origin+'/privacy.html');
 await second.waitForSelector('[data-analytics-toggle]');
 await second.locator('[data-analytics-toggle]').click();
 await tabs.page.waitForFunction(()=>localStorage.getItem('ocean-analytics-consent-v1')==='no');
 assert.equal(await tabs.page.evaluate(()=>sessionStorage.getItem('ocean-journey-v1')),null);
 assert.equal(await tabs.page.evaluate(async()=>{
   const count=window.__events.length;
   const {track}=await import('/analytics.js');track('resume_clicked',{action:'download'});
   return window.__events.length-count;
 }),0);
 await tabs.context.close();results.push('Opting out in another tab clears this tab’s pending journey and stops capture');

 const home=await setup();await home.page.goto(origin+'/');await home.page.locator('[data-feedback-entry=reading]').waitFor();assert.equal(home.page.url(),origin+'/');await home.context.close();results.push('Editorial root remains reading with quiet optional feedback');
 for(const [width,height] of [[390,844],[1280,900]]) {
 const z=await setup({viewport:{width,height}});await z.page.goto(origin+'/ocean.html');await z.page.waitForFunction(()=>window.oceanDiveSummary?.open,{timeout:90000});
 await z.page.evaluate(()=>{dispatchEvent(new CustomEvent('oceandivelog',{detail:{number:1,started:Date.now(),ended:Date.now(),time:30,maxDepth:10,averageDepth:5,profile:[[0,0],[30,0]],track:[],sites:{},features:{},seen:{},responses:{},blooms:0,photos:[],keepsakes:[],found:[],safetyStop:false}}));window.oceanDiveSummary.open();});
 await z.page.locator('#dive-summary [data-feedback-entry=summary]').click();await z.page.screenshot({path:`/tmp/ocean-feedback-summary-${width}.png`});assert.equal(await z.page.locator('.portfolio-feedback').evaluate(d=>d.getBoundingClientRect().width<=innerWidth),true);assert.equal(z.posts.length,0);assert.equal(await z.page.locator('.portfolio-feedback').evaluate(e=>e.open),true);await z.page.locator('.portfolio-feedback [data-close]').click();assert.equal(await z.page.locator('#dive-summary').evaluate(e=>e.open),true);
 await z.page.evaluate(()=>{dispatchEvent(new CustomEvent('oceancheckpoint',{detail:{stage:'projects',coordinates:[1,2,3]}}));dispatchEvent(new CustomEvent('oceancheckpoint',{detail:{stage:'projects'}}));dispatchEvent(new CustomEvent('oceancheckpoint',{detail:{stage:'secret-person'}}));});
 await z.page.waitForFunction(()=>window.__events.some(e=>e.properties.stage==='site_projects'));
 events=await z.page.evaluate(()=>window.__events.filter(e=>e.event==='journey_step').map(e=>e.properties));assert.equal(events.filter(e=>e.stage==='site_projects').length,1);assert.ok(events.every(e=>!('coordinates'in e)));results.push(width+'px built ocean: full log feedback modal, existing log remains, allowlisted checkpoint once, no coordinates');await z.context.close();
 }
 console.log(JSON.stringify({passed:results},null,2));
} finally {await browser.close();}
