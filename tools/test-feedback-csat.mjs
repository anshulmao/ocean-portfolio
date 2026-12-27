import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {devices, webkit} from 'playwright';
import {launchBrowser} from './browser.mjs';
import {createIntakeHandler} from '../supabase/functions/portfolio-intake/handler.js';

const root=path.resolve('dist');
const origin='https://anshulramprasad-portfolio.vercel.app';
const testPreview='https://preview-test.vercel.app';
const browser=process.env.FEEDBACK_WEBKIT ? await webkit.launch() : await launchBrowser();
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.json':'application/json'};
async function fixture(viewport, {preview=false,reduce=false}={}){
  const site=preview?testPreview:origin;
  const posts=[],saved=new Map(),writes=[];
  let failOnce=true;
  // Real handler + entirely local fake PostgREST; no production requests.
  const handler=createIntakeHandler({url:'https://db.invalid',secret:'fake-secret',publicKey:'mock',fetcher:async(url,init)=>{
    if(url.includes('/rpc/'))return Response.json(true);
    const record=JSON.parse(init.body);writes.push(record);
    if(failOnce){failOnce=false;return new Response(null,{status:503});}
    if(!saved.has(record.id))saved.set(record.id,record);
    return new Response(null,{status:201});
  }});
  const context=await browser.newContext({...viewport,reducedMotion:reduce?'reduce':'no-preference'});
  await context.addInitScript(()=>{window.__events=[];});
  await context.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='intake.invalid'){
      const req=route.request(),h={...req.headers(),origin:site};
      if(req.method()==='POST')posts.push(req.postDataJSON());
      const res=await handler(new Request(u.href,{method:req.method(),headers:h,...(req.method()==='POST'?{body:req.postData()}: {})}));
      return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
    }
    if(u.origin!==site)return route.abort();
    if(u.pathname==='/services-config.js')return route.fulfill({contentType:'text/javascript',body:"export const services={posthogToken:'phc_mock',posthogHost:'https://collector.invalid',supabaseURL:'https://intake.invalid',supabaseKey:'mock'}"});
    if(u.pathname==='/vendor/posthog.js')return route.fulfill({contentType:'text/javascript',body:`export default {init(token,config){const sdk={capture(event,properties){const value=config.before_send({event,properties:{...properties,$host:location.hostname}});if(value)window.__events.push(value);},opt_in_capturing(){},opt_out_capturing(){}};config.loaded(sdk);}}`});
    let rel=decodeURIComponent(u.pathname);if(rel.endsWith('/'))rel+='index.html';
    const file=path.resolve(root,'.'+rel);if(!file.startsWith(root+'/'))return route.abort();
    try{return route.fulfill({body:await fs.readFile(file),contentType:types[path.extname(file)]||'application/octet-stream'});}catch{return route.abort();}
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(site+'/');
  return {context,page,posts,saved,writes,errors};
}
const shotDir=process.env.FEEDBACK_SHOTS;
async function shot(page,name){if(shotDir){await fs.mkdir(shotDir,{recursive:true});await page.screenshot({path:path.join(shotDir,name+'.png')});}}
async function open(page) {
  const button=page.getByRole('button',{name:'Share feedback',exact:true});
  await button.click();
  const dialog=page.locator('dialog.portfolio-feedback[open]');
  await dialog.waitFor({state:'visible'});
  return {button,dialog,next:dialog.locator('.csat-next'),back:dialog.getByRole('button',{name:'Back',exact:true})};
}
async function assertStep(dialog,number) {
  assert.equal(await dialog.locator('.csat-counter').textContent(),`Step ${number} of 2`);
  assert.equal(await dialog.locator('.csat-panel:visible').count(),1);
}
try{
  for (const [name,options] of [
    ['small-phone',{viewport:{width:320,height:568},isMobile:true,hasTouch:true}],
    ['phone',devices['iPhone 15']],
    ['desktop',{viewport:{width:1440,height:900}}]
  ]){
    // WebKit uses real mobile contexts; Chromium also supports these profiles.
    const f=await fixture(options,{reduce:name==='small-phone'}),{page,posts,saved,errors}=f;
    const {button,dialog,next,back}=await open(page);
    assert.equal(await dialog.locator('input[name=rating]:checked').count(),0);
    await assertStep(dialog,1);
    assert.equal(await dialog.getByRole('button',{name:'Send feedback',exact:true}).count(),0);
    await shot(page,name+'-rating');
    if(name==='small-phone')assert.ok(await next.evaluate(n=>n.getBoundingClientRect().bottom<=n.closest('dialog').getBoundingClientRect().bottom),'Next should be visible on a 320px phone');
    await next.click();assert.match(await dialog.getByRole('alert').textContent(),/Choose a rating/);
    // Native radios remain keyboard navigable; focus, select, then increase.
    await dialog.getByRole('radio').nth(2).focus();await page.keyboard.press('Space');await page.keyboard.press('ArrowRight');
    assert.equal(await dialog.locator('input[name=rating]:checked').inputValue(),'4');
    await assertStep(dialog,1);
    const contact=dialog.getByRole('button',{name:'Want to get in touch',exact:true});
    await contact.focus();await page.keyboard.press('Enter');
    await assertStep(dialog,2);
    assert.equal(await dialog.evaluate(d=>document.activeElement===d.querySelector('[data-step="1"] h3')),true);
    assert.equal(posts.length,0);
    for(const field of ['input[name=name]','input[name=email]','textarea'])assert.equal(await dialog.locator(`[data-step="1"] ${field}:visible`).count(),1);
    await dialog.locator('input[name=name]').fill('Synthetic Visitor');
    await next.click();assert.match(await dialog.getByRole('alert').textContent(),/enter an email/);
    await dialog.locator('input[name=email]').fill('not-an-email');await next.click();assert.match(await dialog.getByRole('alert').textContent(),/valid email/);
    await dialog.locator('input[name=email]').fill('visitor@example.com');
    await dialog.locator('textarea').fill('Synthetic private note');
    await back.click();await assertStep(dialog,1);
    assert.equal(await dialog.locator('input[name=rating]:checked').inputValue(),'4');
    assert.equal(await contact.getAttribute('aria-pressed'),'true');
    await next.click();await assertStep(dialog,2);
    assert.equal(await dialog.locator('input[name=name]').inputValue(),'Synthetic Visitor');
    assert.equal(await dialog.locator('input[name=email]').inputValue(),'visitor@example.com');
    assert.equal(await dialog.locator('textarea').inputValue(),'Synthetic private note');
    await shot(page,name+'-details');
    assert.equal(posts.length,0);
    assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+2&&d.getBoundingClientRect().width<=innerWidth));
    if(name==='small-phone')assert.equal(await dialog.locator('[data-step="1"]').evaluate(e=>getComputedStyle(e).animationName),'none');
    await next.click();await dialog.getByRole('alert').waitFor({state:'visible'});
    assert.equal(posts.length,1);assert.equal(saved.size,0);assert.equal(await dialog.locator('textarea').inputValue(),'Synthetic private note');
    await next.click();await dialog.locator('.csat-success').waitFor({state:'visible'});
    assert.equal(posts.length,2);assert.equal(posts[0].id,posts[1].id);assert.equal(saved.size,1);
    const record=[...saved.values()][0];assert.equal(record.category,'contact');assert.equal(record.contact_name,'Synthetic Visitor');assert.equal(record.contact_email,'visitor@example.com');assert.equal(record.rating,4);
    await shot(page,name+'-success');
    await dialog.getByRole('button',{name:'Done',exact:true}).click();await dialog.waitFor({state:'hidden'});
    assert.ok(await button.evaluate(node=>document.activeElement===node));
    // Second entry: choose only stars and one chip; optional name/email/note can stay blank.
    const second=await open(page);assert.equal(await second.dialog.locator('input[name=rating]:checked').count(),0);
    // Either selection order works, including picking the reason first.
    await second.dialog.getByRole('button',{name:'Enjoyed it',exact:true}).click();await assertStep(second.dialog,1);
    await second.dialog.locator('.csat-star').nth(4).click();await assertStep(second.dialog,2);
    assert.equal(posts.length,2);
    await second.next.click();await second.dialog.locator('.csat-success').waitFor({state:'visible'});
    const anon=[...saved.values()][1];assert.equal(anon.contact_name,null);assert.equal(anon.contact_email,null);assert.equal(anon.category,'enjoyed');
    await second.dialog.getByRole('button',{name:'Done',exact:true}).click();
    await page.waitForFunction(()=>window.__events.some(e=>e.event==='feedback_saved'),{},{timeout:10000});
    const feedbackEvents=await page.evaluate(()=>window.__events.filter(e=>e.event.startsWith('feedback_')));
    assert.equal(feedbackEvents.filter(e=>e.event==='feedback_submit_attempted').length,3);
    assert.equal(feedbackEvents.filter(e=>e.event==='feedback_submit_failed').length,1);
    assert.equal(feedbackEvents.filter(e=>e.event==='feedback_saved').length,2);
    assert.ok(feedbackEvents.every(e=>Object.keys(e.properties).every(k=>k==='source'||k==='$host')));
    const events=JSON.stringify(await page.evaluate(()=>window.__events));for(const value of ['Synthetic Visitor','visitor@example.com','Synthetic private note','enjoyed','contact_name'])assert.ok(!events.includes(value));
    const dismissed=await open(page);await dismissed.dialog.locator('.csat-star').first().click();
    await assertStep(dismissed.dialog,1);await dismissed.next.click();await assertStep(dismissed.dialog,2);
    await page.keyboard.press('Escape');await dismissed.dialog.waitFor({state:'hidden'});assert.equal(posts.length,3);
    await page.goto(origin+'/profile.html');
    assert.equal(await page.locator('#file-rim-rush + #file-openclaw').count(),1);
    assert.equal(await page.getByRole('link',{name:/Try Rim Rush/}).count(),0);
    await Promise.all([page.waitForURL('**/projects/rim-rush/'),page.locator('#file-rim-rush a').click()]);
    const play=page.getByRole('link',{name:/Try Rim Rush/});
    assert.equal(await play.getAttribute('href'),'https://anshulmao.github.io/rim-rush/');
    assert.equal(await play.getAttribute('target'),'_blank');
    assert.deepEqual(errors,[]);
    await f.context.close();console.log(name+' CSAT: two-step auto-advance, keyboard, back, validation, no early send, retry identity, anonymous, no private analytics; Rim Rush hidden from home actions and playable in case');
  }
  const p=await fixture({viewport:{width:390,height:844}},{preview:true});
  const {dialog,next}=await open(p.page);await dialog.locator('.csat-star').last().click();
  await next.click();await assertStep(dialog,2);
  await dialog.locator('.csat-preview').waitFor({state:'visible'});
  await next.click();assert.match(await dialog.getByRole('alert').textContent(),/Nothing was sent/);assert.equal(p.posts.length,0);
  await p.context.close();console.log('Preview: explicit send is blocked locally; no production request.');
}finally{await browser.close();}
