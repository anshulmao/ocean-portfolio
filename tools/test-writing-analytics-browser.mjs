import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {webkit, devices} from 'playwright';
import {launchBrowser} from './browser.mjs';
const root=resolve('dist'), canonical='https://anshulramprasad-portfolio.vercel.app', preview='https://preview-test.vercel.app';
const engine=process.env.WRITING_ANALYTICS_BROWSER||'chromium';
const browser=engine==='webkit'?await webkit.launch():await launchBrowser({args:['--no-sandbox']});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2'};
const sdk=`export default {init(token,config){window.__init++;const c={capture(event,properties){const value=config.before_send({event,properties:{...properties,$host:location.hostname,$current_url:location.href}});if(value){window.__events.push(value);const all=JSON.parse(sessionStorage.getItem("analytics-test-events")||"[]");all.push(value);sessionStorage.setItem("analytics-test-events",JSON.stringify(all));}},opt_in_capturing(){},opt_out_capturing(){}};config.loaded(c)}};`;
// All traffic is intercepted. The narration fixture is synthetic silent PCM with
// the article's declared duration, solely for real native playback events.
function silence(seconds){
 const rate=8000, frames=Math.round(seconds*rate), bytes=Buffer.alloc(44+frames*2);
 bytes.write('RIFF',0);bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);
 bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*2,28);
 bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(frames*2,40);return bytes;
}
const article=await readFile(resolve(root,'blog/rim-rush/index.html'),'utf8');
const audio=new Map([...article.matchAll(/data-src="([^"]+)"[^>]*data-duration="([0-9.]+)"/g)].map(([,url,duration])=>[url,silence(Number(duration))]));
assert.ok(audio.size>=1,'Published article should have narration');
async function setup(origin=canonical, privacy='on', delayed=false, reefArrivalFixture=false){
 const context=await browser.newContext({...(engine==='webkit'?devices['iPhone 15']:{}),viewport:{width:390,height:844},reducedMotion:'reduce'});
 let faqAttempts=0;let release;const gate=new Promise(r=>release=r);
 await context.addInitScript(p=>{window.__events=[];window.__init=0;if(p==='off')localStorage.setItem('ocean-analytics-consent-v1','no');if(p==='gpc')Object.defineProperty(navigator,'globalPrivacyControl',{value:true});if(p==='dnt')Object.defineProperty(navigator,'doNotTrack',{value:'1'});},privacy);
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  if(url.pathname==='/api/ask'&&route.request().method()==='POST'){
   if(++faqAttempts===1)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic temporary failure.'})});
   return route.fulfill({contentType:'application/x-ndjson',body:[{type:'delta',text:'Synthetic private answer.'},{type:'complete',id:'690fabcf-b70e-4378-9bc4-1c956bc00728',sources:[]}].map(e=>JSON.stringify(e)+'\n').join('')});
  }
  if(route.request().method()!=='GET')return route.abort();
  // This fixture isolates arrival instrumentation at the real reef URL; full
  // world loading/input is separately covered by the ocean smoke suites.
  if(reefArrivalFixture && url.pathname==='/ocean.html')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body><script type="module" src="/analytics.js"></script></body></html>'});
  if(url.pathname==='/services-config.js')return route.fulfill({contentType:'text/javascript',body:"export const services={posthogToken:'phc_mock',posthogHost:'https://collector.invalid',supabaseURL:'https://intake.invalid',supabaseKey:'mock'}"});
  if(url.pathname==='/vendor/posthog.js'){if(delayed) await gate;return route.fulfill({contentType:'text/javascript',body:sdk});}
  if(audio.has(url.pathname)){
   const wav=audio.get(url.pathname),range=/^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range??'');
   if(!range)return route.fulfill({contentType:'audio/wav',body:wav,headers:{'Accept-Ranges':'bytes'}});
   const start=Number(range[1]),end=range[2]?Math.min(Number(range[2]),wav.length-1):wav.length-1;
   return route.fulfill({status:206,contentType:'audio/wav',body:wav.subarray(start,end+1),headers:{'Content-Range':`bytes ${start}-${end}/${wav.length}`,'Accept-Ranges':'bytes'}});
  }
  let p=decodeURIComponent(url.pathname);if(p.endsWith('/'))p+='index.html';
  const file=resolve(root,'.'+p);if(!file.startsWith(root+sep))return route.abort();
  try{return route.fulfill({body:await readFile(file),contentType:types[extname(file)]||'application/octet-stream'});}catch{return route.abort();}
 });
 const page=await context.newPage();
 if(process.env.WRITING_ANALYTICS_DEBUG){page.on('pageerror',e=>console.log('PAGE ERROR',e.message));page.on('console',m=>console.log('CONSOLE',m.type(),m.text()));page.on('requestfailed',r=>console.log('REQUEST FAILED',r.url(),r.failure()));page.on('request',r=>{if(r.url().includes('analytics')||r.url().includes('posthog'))console.log('REQUEST',r.url());});}
 return {context,page,release};
}
const events=page=>page.evaluate(()=>window.__events);
const captured=async(page,name)=>page.waitForFunction(name=>window.__events.some(e=>e.event===name),name,{timeout:25000});
const view=async page=>{await captured(page,'$pageview');assert.equal((await events(page)).filter(x=>x.event==='$pageview').length,1);};
async function checkProjectCtas(){
 // OCE-04: project CTA markers must not turn internal navigation into an
 // outbound funnel event. Keep distinct contexts so once-per-journey events
 // cannot disguise a misclassified second click.
 for(const [project,name,target,action,stage] of [
   ['rim-rush','Read blog post','/blog/rim-rush/','open_article','article'],
   ['ocean-world','Dive in','/ocean.html#finds/ocean-world','open_ocean','ocean'],
 ]){
   const x=await setup(canonical,'on',false,true);
   try{
     await x.page.goto(canonical+'/projects/'+project+'/');await view(x.page);
     await x.page.getByRole('link',{name,exact:true}).click();await x.page.waitForURL(canonical+target);await view(x.page);
     await x.page.waitForFunction(stage=>window.__events.some(e=>e.properties.stage===stage&&e.properties.action==='entered'),stage);
     const records=await x.page.evaluate(()=>JSON.parse(sessionStorage.getItem('analytics-test-events')));
     const intent=records.filter(e=>e.event==='reading_cta_clicked'&&e.properties.project_id===project);
     assert.equal(intent.length,1,'one intent from the project CTA');
     assert.equal(intent[0].properties.action,action);
     const clicks=records.filter(e=>e.event==='journey_step'&&e.properties.stage===stage&&e.properties.action==='clicked');
     const arrivals=records.filter(e=>e.event==='journey_step'&&e.properties.stage===stage&&e.properties.action==='entered');
     assert.equal(clicks.length,1);assert.equal(arrivals.length,1);
     assert.equal(clicks[0].properties.journey_id,arrivals[0].properties.journey_id);
     assert.ok(clicks[0].properties.sequence<arrivals[0].properties.sequence);
     assert.ok(!records.some(e=>e.event==='project_link_clicked'||e.event==='journey_step'&&e.properties.stage==='project_link'),'internal CTA must not record an exit');
   }finally{await x.context.close();}
 }
 const external=await setup();
 try{
   await external.page.goto(canonical+'/projects/rim-rush/');await view(external.page);
   // Browser popup target is blocked by the setup route; only the click is
   // measured, never a visit to the linked game.
   await external.page.getByRole('link',{name:/Try Rim Rush/}).click();
   await captured(external.page,'project_link_clicked');
   const records=await events(external.page);
   const clicks=records.filter(e=>e.event==='project_link_clicked');
   assert.equal(clicks.length,1);assert.equal(clicks[0].properties.project_id,'rim-rush');
   assert.equal(clicks[0].properties.destination,'anshulmao_github_io');
   assert.equal(records.filter(e=>e.event==='reading_cta_clicked'&&e.properties.action==='project_link').length,1);
   assert.equal(records.filter(e=>e.event==='journey_step'&&e.properties.stage==='project_link'&&e.properties.action==='clicked').length,1);
 }finally{await external.context.close();}
 console.log(engine+': project → article/reef internal intent + arrival; one genuine outbound event');
}
try{
 if(process.argv.includes('--project-ctas'))await checkProjectCtas();
 else{
 const {context,page}=await setup();
 await page.goto(canonical+'/?utm_source=linkedin&utm_medium=social&utm_campaign=job-search&email=private-example@example.com');await view(page);
 await page.getByRole('link',{name:'About',exact:true}).first().click();
 await page.waitForFunction(()=>window.__events.some(e=>e.event==='reading_cta_clicked'&&e.properties.target_section==='about'));
 assert.ok((await events(page)).some(e=>e.properties.stage==='about'&&e.properties.action==='clicked'));
 assert.equal((await events(page)).filter(e=>e.event==='$pageview').length,1);
 await page.getByRole('link',{name:'Writing',exact:true}).first().click();await page.waitForURL(canonical+'/blog/');await view(page);
 await page.waitForFunction(()=>window.__events.some(e=>e.properties.stage==='writing'&&e.properties.action==='entered'));
 let all=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('analytics-test-events')));
 assert.ok(all.some(e=>e.event==='reading_cta_clicked'&&e.properties.action==='open_writing'));
 assert.ok(all.some(e=>e.properties.stage==='writing'&&e.properties.action==='clicked'));
 const feedback=page.locator('.daybreak-subpage-footer [data-feedback-entry]');
 await feedback.waitFor();assert.equal(await feedback.count(),1,'Writing has one shared footer feedback form');
 await feedback.click();await page.locator('dialog.portfolio-feedback[open]').waitFor();
 await page.getByRole('button',{name:'Close',exact:true}).click();
 assert.ok(!(await events(page)).some(e=>e.event.startsWith('feedback_')),'Writing feedback stays separate from analytics');
 await page.getByRole('switch',{name:'Night sky'}).click();await page.waitForFunction(()=>document.body.dataset.daybreakSky==='night');
 assert.equal((await events(page)).filter(e=>e.event==='$pageview').length,1,'Theme does not emit duplicate views');
 const id=(await events(page)).find(e=>e.properties.stage==='writing').properties.journey_id;
 await page.locator('.journal-post-link[href="/blog/rim-rush/"]').click();await page.waitForURL(canonical+'/blog/rim-rush/');await view(page);
 await page.waitForFunction(()=>window.__events.some(e=>e.properties.stage==='article'&&e.properties.action==='entered'));
 assert.equal((await events(page)).find(e=>e.properties.stage==='article'&&e.properties.action==='entered').properties.journey_id,id);
 all=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('analytics-test-events')));
 assert.ok(all.some(e=>e.event==='reading_cta_clicked'&&e.properties.action==='open_article'));
 assert.ok(all.some(e=>e.properties.stage==='article'&&e.properties.action==='clicked'));
 assert.equal(await page.getByRole('switch',{name:'Night sky'}).getAttribute('aria-checked'),'true');
 assert.ok(!(await events(page)).some(e=>e.event==='article_audio_started'),'No event before actual playback');
 await page.getByRole('button',{name:'Listen to this article'}).click();
 await page.getByRole('button',{name:'Pause article narration'}).waitFor({timeout:25000});
 await captured(page,'article_audio_started');
 let listens=(await events(page)).filter(e=>e.event==='article_audio_started');
 assert.equal(listens.length,1);assert.equal((await events(page)).filter(e=>e.event==='article_audio_clicked').length,1);assert.deepEqual(Object.keys(listens[0].properties).sort(),['$current_url','$host']);
 assert.equal(listens[0].properties.$current_url,canonical+'/blog/rim-rush/');
 await page.waitForFunction(()=>window.__events.some(e=>e.properties.stage==='article_audio'&&e.properties.action==='started'));
 await page.getByRole('button',{name:'Pause article narration'}).click();
 await page.getByRole('button',{name:'Play article narration'}).click();
 await page.getByRole('button',{name:'Pause article narration'}).waitFor({timeout:25000});
 listens=(await events(page)).filter(e=>e.event==='article_audio_started');assert.equal(listens.length,1,'Resume is not a new listen');assert.equal((await events(page)).filter(e=>e.event==='article_audio_clicked').length,1);
 assert.doesNotMatch(JSON.stringify(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('analytics-test-events')))),/private-example|voice|playbackRate|currentTime|audio\/rim-rush-/i);
 await page.getByRole('link',{name:'Back to portfolio'}).click();await page.waitForURL(canonical+'/');await view(page);
 await page.locator('.dv-find[href="/projects/rae/"]').click();await page.waitForURL(canonical+'/projects/rae/');await view(page);
 all=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('analytics-test-events')));
 assert.ok(all.some(e=>e.event==='reading_cta_clicked'&&e.properties.action==='open_project'&&e.properties.target_project==='rae'));
 assert.ok(all.some(e=>e.properties.stage==='case_rae'&&e.properties.action==='clicked'));
 assert.ok(all.some(e=>e.properties.stage==='case_rae'&&e.properties.action==='entered'));
 await page.getByRole('link',{name:'Back to portfolio'}).first().click();await page.waitForURL(canonical+'/');await view(page);
 const faq=page.locator('[data-faq-ai]');await faq.scrollIntoViewIfNeeded();
 await faq.getByRole('textbox',{name:'Question about Anshul'}).fill('Synthetic private question');
 await faq.getByRole('button',{name:'Send question'}).click();await faq.locator('.faq-ai-error').waitFor();
 await faq.getByRole('button',{name:'Retry question'}).click();await faq.getByRole('button',{name:'Copy response'}).waitFor();
 await captured(page,'faq_answer_completed');
 const faqEvents=(await events(page)).filter(e=>e.event.startsWith('faq_'));
 assert.equal(faqEvents.filter(e=>e.event==='faq_question_submitted').length,2);
 assert.equal(faqEvents.filter(e=>e.event==='faq_answer_failed').length,1);
 assert.equal(faqEvents.filter(e=>e.event==='faq_answer_completed').length,1);
 for(const e of faqEvents)assert.deepEqual(Object.keys(e.properties).sort(),['$current_url','$host']);
 assert.doesNotMatch(JSON.stringify(await events(page)),/Synthetic private question|Synthetic private answer|690fabcf/);
 for(const action of ['submitted','failed','completed'])assert.equal((await events(page)).filter(e=>e.properties.stage==='faq'&&e.properties.action===action).length,1);
 await page.getByRole('link',{name:'Bookshelf',exact:true}).first().click();await page.waitForURL(canonical+'/bookshelf/');await view(page);
 await page.waitForFunction(()=>window.__events.some(e=>e.properties.stage==='bookshelf'&&e.properties.action==='entered'));
 all=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('analytics-test-events')));
 assert.ok(all.some(e=>e.properties.stage==='bookshelf'&&e.properties.action==='clicked'));
 await context.close();
 console.log(engine+': home → Writing → article → real playback/pause/resume → home → project; shared journey, one pageview, dark theme, no PII');
 await checkProjectCtas();
 for(const privacy of ['gpc','dnt','off']){
   const x=await setup(canonical,privacy);
   await x.page.goto(canonical+'/blog/rim-rush/');await x.page.getByRole('button',{name:'Listen to this article'}).click();
   await x.page.getByRole('button',{name:'Pause article narration'}).waitFor({timeout:25000});
   assert.equal((await events(x.page)).length,0);assert.equal(await x.page.evaluate(()=>window.__init),0);
   assert.equal(await x.page.evaluate(()=>sessionStorage.getItem('ocean-journey-v1')),null);await x.context.close();
 }
 // Preview and utility pages do not initialize a collector. Consent controls still work.
 for(const [origin,path] of [[preview,'/blog/rim-rush/'],[preview,'/'],[canonical,'/blog/narration-credits/'],[canonical,'/privacy.html']]){
  const x=await setup(origin);await x.page.goto(origin+path);await x.page.waitForTimeout(1700);
  assert.equal(await x.page.evaluate(()=>window.__init),0);assert.equal((await events(x.page)).length,0);assert.equal(await x.page.evaluate(()=>sessionStorage.getItem('ocean-journey-v1')),null);
  if(path==='/privacy.html'){await x.page.locator('[data-analytics-toggle]').click();assert.equal(await x.page.evaluate(()=>localStorage.getItem('ocean-analytics-consent-v1')),'no');await x.page.goto(origin+'/blog/');await x.page.waitForTimeout(800);assert.equal(await x.page.evaluate(()=>window.__init),0);}
  await x.context.close();
 }
 // Rapid audio while the SDK is delayed must be queued, then emitted exactly once.
 const eager=await setup(canonical,'on',true);await eager.page.goto(canonical+'/blog/rim-rush/');await eager.page.getByRole('button',{name:'Listen to this article'}).click();
 await eager.page.getByRole('button',{name:'Pause article narration'}).waitFor({timeout:25000});assert.equal((await events(eager.page)).length,0);
 eager.release();await captured(eager.page,'article_audio_started');assert.equal((await events(eager.page)).filter(e=>e.event==='article_audio_started').length,1);await eager.context.close();
 console.log(engine+': off/GPC/DNT, preview exclusion, credits/privacy no capture, privacy toggle, and early play queue passed');
 }
}finally{await browser.close();}
