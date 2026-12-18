// Browser coverage for the personal landing page; no external analytics or customer data.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {launchBrowser} from './browser.mjs';
const root = path.resolve('dist');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{
  let file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
  if(file!==root&&!file.startsWith(root+path.sep))return res.writeHead(403).end();
  try{if((await fs.stat(file)).isDirectory())file=path.join(file,'index.html');res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(await fs.readFile(file));}catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await launchBrowser();
const captures=process.env.HOMEPAGE_CAPTURES;
if(captures)await fs.mkdir(captures,{recursive:true});
async function pageFor(options={}){
  const page=await browser.newPage(options);
  await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
  return page;
}
const styles=page=>page.locator('.dv-scene-night').evaluate(el=>{const s=getComputedStyle(el);return{animation:s.animationName,play:s.animationPlayState,opacity:Number(s.opacity)};});
try{
  for(const [width,height] of [[320,568],[390,844],[768,1024],[844,390],[1024,768],[1280,800],[1366,768],[1440,900],[1920,1080]]){
    const page=await pageFor({viewport:{width,height},reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base);await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.locator('h1').textContent(),'Hi, I’m Anshul.');
    assert.equal(await page.locator('.dv-monogram').count(),0);
    assert.equal(await page.locator('.dv-hero-portrait img').getAttribute('fetchpriority'),'high');
    assert.equal(await page.locator('.dv-hero-portrait img').getAttribute('loading'),'eager');
    await page.locator('.dv-hero-portrait img').evaluate(img=>img.decode());
    const geometry=await page.evaluate(()=>{
      const portrait=document.querySelector('.dv-hero-portrait').getBoundingClientRect(),title=document.querySelector('h1').getBoundingClientRect(),glass=document.querySelector('.dv-porthole-glass').getBoundingClientRect(),card=document.querySelector('.dv-porthole').getBoundingClientRect();
      const gauge=document.querySelector('.dv-gauge'),visible=getComputedStyle(gauge).display!=='none',g=gauge.getBoundingClientRect();
      return{overflow:document.documentElement.scrollWidth>innerWidth+1,portraitLoaded:document.querySelector('.dv-hero-portrait img').naturalWidth>0,titleRight:title.right,portraitLeft:portrait.left,glass:glass.width,card:card.width,gaugeVisible:visible,gaugeLeft:g.left,maxContentRight:Math.max(...[...document.querySelectorAll('.dv-hero,.dv-section,.dv-nav')].map(el=>el.getBoundingClientRect().right)),sections:[...document.querySelectorAll('.dv-section')].map(el=>el.id)};
    });
    assert.equal(geometry.overflow,false,`overflow at ${width}`);
    assert.ok(geometry.portraitLoaded);
    assert.ok(geometry.titleRight<=geometry.portraitLeft,`portrait overlays title at ${width}`);
    assert.ok(Math.abs(geometry.glass-geometry.card)<3,`ocean image doesn't fill card at ${width}`);
    assert.deepEqual(geometry.sections,['projects','about','experience','resume','contact']);
    if(geometry.gaugeVisible)assert.ok(geometry.gaugeLeft>=geometry.maxContentRight+8,`gauge invades content at ${width}: ${JSON.stringify(geometry)}`);
    if(width<1440)assert.equal(geometry.gaugeVisible,false,`gauge must not squeeze ${width}`);
    assert.equal(await page.getByRole('link',{name:'Enter the ocean',exact:true}).getAttribute('href'),'./ocean.html');
    assert.equal(await page.getByRole('link',{name:'Dive in',exact:true}).getAttribute('href'),'./ocean.html');
    assert.equal(await page.getByRole('link',{name:/quick dive|highlights|short dive/i}).count(),0);
    const requested=await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name));
    assert.ok(!requested.some(url=>/world\.js|three.*\.js|\.glb|creature-set/.test(url)),'static page must not download the world');
    assert.deepEqual(errors,[]);
    if(captures)await page.screenshot({path:path.join(captures,`homepage-${width}.png`)});
    // Sample the untouched project sections and each gauge label while scrolling.
    for(const id of ['projects','about','experience','resume','contact']){
      await page.locator(`#${id}`).scrollIntoViewIfNeeded();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${id} overflow ${width}`);
    }
    console.log(`PASS homepage ${width}×${height}: portrait, project order, links, no WebGL, gauge gutter`);
    await page.close();
  }
  for(const [os,saved,reduced] of [['reduce',null,true],['no-preference','reduced',true],['no-preference',null,false]]){
    const page=await pageFor({viewport:{width:1440,height:900},reducedMotion:os});
    if(saved)await page.addInitScript(v=>localStorage.setItem('ocean-motion',v),saved);
    await page.goto(base);await page.waitForFunction(()=>!document.querySelector('.dv-scene-toggle').hidden);
    const toggle=page.locator('.dv-scene-toggle');
    assert.equal((await styles(page)).animation,'none','day/night must not autoplay');
    await toggle.focus();await page.keyboard.press('Enter');
    assert.equal(await toggle.getAttribute('aria-pressed'),'true');
    if(reduced){assert.deepEqual(await styles(page),{animation:'none',play:'running',opacity:1});await page.keyboard.press('Space');assert.equal((await styles(page)).opacity,0);}
    else{
      assert.equal((await styles(page)).animation,'dv-day-night');
      await page.locator('#contact').scrollIntoViewIfNeeded();
      await page.waitForFunction(()=>document.querySelector('.dv-porthole').hasAttribute('data-offscreen'));
      assert.equal((await styles(page)).play,'paused');
      await toggle.scrollIntoViewIfNeeded();
      await page.waitForFunction(()=>!document.querySelector('.dv-porthole').hasAttribute('data-offscreen'));
      assert.equal((await styles(page)).play,'running');
      await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
      assert.equal((await styles(page)).play,'paused');
      await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.waitForFunction(()=>document.querySelector('.dv-scene-toggle').textContent==='Show night');
      assert.equal((await styles(page)).animation,'none');assert.equal(await toggle.textContent(),'Show night');
    }
    console.log(`PASS keyboard mini-ocean: OS ${os}, saved ${saved??'default'}, no forced movement`);await page.close();
  }
  const blocked=await pageFor({viewport:{width:320,height:568},reducedMotion:'reduce'});
  await blocked.addInitScript(()=>{Object.defineProperty(window,'localStorage',{get(){throw Error('storage blocked')}});});
  await blocked.goto(base);await blocked.locator('.dv-scene-toggle').click();assert.equal((await styles(blocked)).opacity,1);await blocked.close();
  console.log('PASS restricted storage keeps the preview usable');
}finally{await browser.close();server.close();}
