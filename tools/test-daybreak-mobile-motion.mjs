// Real rendered pixels in mobile WebKit, not just the motion clock. The
// production API and analytics are never used; all pages come from dist.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {devices, webkit} from 'playwright';
import {launchBrowser} from './browser.mjs';

const root=path.resolve('dist');
const baseline=process.env.HERO_BASELINE_DIR;
const shots=process.env.HERO_SHOTS;
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
const server=http.createServer(async(req,res)=>{
  const file=path.resolve(root,'.'+new URL(req.url,'http://local').pathname);
  if(file!==root&&!file.startsWith(root+path.sep))return res.writeHead(403).end();
  try{
    const target=(await fs.stat(file)).isDirectory()?path.join(file,'index.html'):file;
    res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store'}).end(await fs.readFile(target));
  }catch{return res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
const mobile={...devices['iPhone 15'],viewport:{width:390,height:844},deviceScaleFactor:2};
const themeScene=theme=>'.shore-scene[data-scene="'+(theme==='day'?'dawn':'night')+'"]';
const canvasScene=theme=>themeScene(theme)+' canvas';
const results=[];

async function pageFor({pathName='/',mode='normal',reduce=false,desktop=false,viewport}={}){
  const context=await browser.newContext({...(!desktop?mobile:{viewport:{width:390,height:844}}),...(viewport?{viewport}:{}),reducedMotion:reduce?'reduce':'no-preference'});
  const errors=[];
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(mode==='no-startup'&&url.pathname.endsWith('/daybreak-surface.js'))return route.abort();
    if(baseline&&/\/daybreak(?:-surface\.js|\.css)$/.test(url.pathname)){
      const name=path.basename(url.pathname);
      return route.fulfill({contentType:types[path.extname(name)],body:await fs.readFile(path.join(baseline,'design/four-directions',name))});
    }
    return route.continue();
  });
  // Keep the WebGL picture readable after it has been shown, so the horizon check can look at it.
  await context.addInitScript(()=>{
    const getContext=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,options){
      return getContext.call(this,type,/webgl/i.test(type)?{...options,preserveDrawingBuffer:true}:options);
    };
  });
  // The last two break the 2D fallback, so they take WebGL away to reach it.
  if(['no-webgl','no-canvas','stalled-texture','black-backing'].includes(mode))await context.addInitScript(mode=>{
    const getContext=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return mode==='no-canvas'||/webgl/i.test(type)?null:getContext.call(this,type,...args);
    };
  },mode);
  if(mode==='stalled-texture')await context.addInitScript(()=>{
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(...args){
      if(this.canvas.matches('.shore-motion.is-playing'))return;
      return draw.apply(this,args);
    };
  });
  if(mode==='black-backing')await context.addInitScript(()=>{
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(...args){
      if(this.canvas.matches('.shore-motion')){
        this.fillStyle='#000';this.fillRect(0,0,this.canvas.width,this.canvas.height);return;
      }
      return draw.apply(this,args);
    };
  });
  if(mode==='decode-stalled')await context.addInitScript(()=>{
    const decode=HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode=function(){
      return this.classList.contains('shore-image')?new Promise(()=>{}):decode.call(this);
    };
  });
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+pathName);
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForFunction(()=>document.querySelector('[data-scene=dawn] img')?.complete&&document.querySelector('[data-scene=dawn] img').naturalWidth>0);
  return {page,context,errors};
}
async function capture(page,label){
  const image=await page.screenshot({scale:'css',animations:'allow'});
  if(shots){await fs.mkdir(shots,{recursive:true});await fs.writeFile(path.join(shots,label+'.png'),image);}
  const {width,height}=await sharp(image).metadata();
  // Only open water, below the headline and horizon; not UI, island or sky.
  return sharp(image).extract({left:Math.round(width*.10),top:Math.round(height*.73),width:Math.round(width*.80),height:Math.round(height*.23)}).removeAlpha().raw().toBuffer({resolveWithObject:true});
}
function difference(a,b){
  assert.equal(a.data.length,b.data.length);
  let sum=0,changed=0;
  for(let i=0;i<a.data.length;i+=3){
    let d=0;for(let c=0;c<3;c++)d+=Math.abs(a.data[i+c]-b.data[i+c]);
    sum+=d;if(d>15)changed++;
  }
  return {mean:sum/a.data.length,changed:changed/(a.data.length/3)};
}
async function visibleMotion(page,label,{expected=true}={}){
  const a=await capture(page,label+'-a');
  await page.waitForTimeout(900);
  const b=await capture(page,label+'-b');
  await page.waitForTimeout(900);
  const c=await capture(page,label+'-c');
  const pairs=[difference(a,b),difference(b,c),difference(a,c)];
  const best=pairs.sort((x,y)=>y.mean-x.mean)[0];
  console.log(label,JSON.stringify(best));
  results.push({label,...best});
  if(expected)assert.ok(best.mean>.7&&best.changed>.025,label+' must change actual visible water pixels: '+JSON.stringify(best));
  else assert.ok(best.mean<.25&&best.changed<.005,label+' must remain still: '+JSON.stringify(best));
}
async function waitCanvas(page,theme){
  await page.waitForFunction(selector=>{
    const canvas=document.querySelector(selector);
    return canvas?.dataset.motionRenderer==='css'||(canvas?.classList.contains('is-playing')&&['webgl','2d'].includes(canvas.dataset.motionRenderer)&&Number(canvas.dataset.motionTime)>.2);
  },canvasScene(theme),{timeout:10000});
}
async function switchNight(page){
  await page.getByRole('switch',{name:'Night sky'}).click();
  await page.waitForFunction(()=>document.body.dataset.daybreakSky==='night');
  await page.waitForTimeout(650);
}
async function verifySingleHorizon(page,theme){
  const canvas=page.locator(canvasScene(theme));
  if(await canvas.getAttribute('data-motion-renderer')==='css'){
    // An actual compositor may expose canvas but paint/read back an empty
    // frame. In that case the correctly aligned original image stays visible
    // and the independent light layer must still animate real screen pixels.
    const state=await canvas.evaluate(node=>({playing:node.classList.contains('is-playing'),poster:getComputedStyle(node.parentElement.querySelector('img')).visibility,opacity:getComputedStyle(node).opacity}));
    assert.deepEqual(state,{playing:false,poster:'visible',opacity:'0'},'never cover the poster with a failed canvas');
    console.log(theme+' horizon preserved by CSS fallback',JSON.stringify(state));
    return;
  }
  const bands=await canvas.evaluate(canvas=>{
    const original=document.createElement('canvas');original.width=canvas.width;original.height=canvas.height;
    // Cropped as the screen crops it (object-fit: cover); the 2D canvas already has the picture's own shape.
    const ctx=original.getContext('2d'),img=canvas.parentElement.querySelector('img');
    const [left,top]=getComputedStyle(canvas).objectPosition.split(' ').map(v=>parseFloat(v)/100);
    const scale=Math.max(canvas.width/img.naturalWidth,canvas.height/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    ctx.drawImage(img,(canvas.width-w)*left,(canvas.height-h)*top,w,h);
    const actual=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    actual.canvas.width=canvas.width;actual.canvas.height=canvas.height;actual.drawImage(canvas,0,0);
    const mae=(y,h)=>{
      const rect=[Math.round(canvas.width*.18),Math.round(canvas.height*y),Math.round(canvas.width*.65),Math.round(canvas.height*h)];
      const a=ctx.getImageData(...rect).data,b=actual.getImageData(...rect).data;
      let total=0;for(let i=0;i<a.length;i+=4)for(let c=0;c<3;c++)total+=Math.abs(a[i+c]-b[i+c]);
      return total/(a.length/4*3);
    };
    return {sky:mae(.25,.20),waterline:mae(.57,.11)};
  });
  // Sky/island aren't warped; the first part of the water stays in the same
  // region. The old density-rect failure sampled a second sky into this band.
  assert.ok(bands.sky<1&&bands.waterline<24,'single normalized sea horizon: '+JSON.stringify(bands));
  console.log(theme+' horizon',JSON.stringify(bands));
}
async function close(f){assert.deepEqual(f.errors,[]);await f.context.close();}
// Check the static text bands in the same actual iPhone rendering used for the motion tests, including a short browser.
async function verifyHeroPlacement(){
  for(const viewport of [{width:320,height:568},{width:390,height:664},{width:430,height:932},{width:844,height:390}]){
    const f=await pageFor({viewport,reduce:true});
    const {page}=f;
    try{
      for(const theme of ['day','night']){
        if(theme==='night')await switchNight(page);
        const p=await page.evaluate(()=>{
          const r=(name)=>document.querySelector(name).getBoundingClientRect();
          const hero=r('#top'),nav=r('.site-bar'),title=r('#daybreak-title'),actions=r('.shore-actions');
          const name=r('.shore-identity'),mission=r('.shore-mission');
          const waterY=hero.top+(matchMedia('(max-aspect-ratio: 3/4)').matches
            ? hero.height*.5+Math.max(hero.height,innerWidth*2.1)*.09 : hero.height*.48);
          return {title:title.top,nav:nav.bottom,titleEnd:title.bottom,actionTop:actions.top,actionEnd:actions.bottom,
            name:name.top,nameEnd:name.bottom,mission:mission.top,missionEnd:mission.bottom,waterY,heroEnd:hero.bottom,
            contained:Math.max(title.right,actions.right,mission.right)<=innerWidth+1};
        });
        assert.ok(p.title>=p.nav-1 && p.actionTop>=p.titleEnd-1 && p.actionTop-p.titleEnd<=32
          && p.name>=Math.max(p.waterY,p.actionEnd)-1 && p.mission>=p.nameEnd-1
          && p.missionEnd<=p.heroEnd && p.contained,JSON.stringify({viewport,theme,p}));
        await capture(page,'hero-layout-'+viewport.width+'x'+viewport.height+'-'+theme);
      }
    }finally{await close(f);}
  }
}

try{
  browser=process.env.HERO_BROWSER==='chromium'?await launchBrowser():await webkit.launch();
  if(baseline){
    const f=await pageFor({mode:'no-startup'});
    await visibleMotion(f.page,'baseline-script-blocked',{expected:false});
    await close(f);
    const normal=await pageFor();
    await waitCanvas(normal.page,'day');
    await visibleMotion(normal.page,'baseline-normal-day');
    await close(normal);
  }else{
    await verifyHeroPlacement();
    for(const pathName of ['/','/profile.html']){
      const f=await pageFor({pathName});const {page}=f;
      await waitCanvas(page,'day');await verifySingleHorizon(page,'day');
      assert.equal(await page.locator(themeScene('day')).evaluate(el=>getComputedStyle(el,'::after').animationName),'daybreak-water-glint');
      await visibleMotion(page,pathName==='/'?'root-day':'profile-day');
      await switchNight(page);await waitCanvas(page,'night');await verifySingleHorizon(page,'night');
      await visibleMotion(page,pathName==='/'?'root-night':'profile-night');
      await page.evaluate(()=>scrollTo(0,document.querySelector('#projects').offsetTop));
      await page.waitForSelector('[data-surface-paused]',{state:'attached'});
      const time=await page.locator(canvasScene('night')).getAttribute('data-motion-time');
      await page.waitForTimeout(500);
      assert.equal(await page.locator(canvasScene('night')).getAttribute('data-motion-time'),time);
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
      await page.waitForSelector('[data-surface-running]',{state:'attached'});
      await visibleMotion(page,pathName==='/'?'root-resumed':'profile-resumed');
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.waitForSelector('[data-surface-paused]',{state:'attached'});
      await page.waitForTimeout(700);
      assert.equal(await page.locator('.shore-motion.is-playing').count(),0);
      await visibleMotion(page,pathName==='/'?'root-reduced':'profile-reduced',{expected:false});
      await close(f);
    }
    // Every context first tries GL, then must switch to its single
    // normalized 2D canvas where that is not there.
    const gl=await pageFor({mode:'no-webgl',desktop:true});
    await waitCanvas(gl.page,'day');await verifySingleHorizon(gl.page,'day');
    await visibleMotion(gl.page,'no-webgl-day');await switchNight(gl.page);await waitCanvas(gl.page,'night');await verifySingleHorizon(gl.page,'night');await visibleMotion(gl.page,'no-webgl-night');await close(gl);
    for(const mode of ['no-canvas','stalled-texture','decode-stalled','black-backing']){
      const f=await pageFor({mode});
      await waitCanvas(f.page,'day');
      if(mode==='no-canvas'||mode==='black-backing')assert.equal(await f.page.locator(canvasScene('day')).getAttribute('data-motion-renderer'),'css');
      await verifySingleHorizon(f.page,'day');
      await visibleMotion(f.page,mode+'-day');
      await switchNight(f.page);
      await waitCanvas(f.page,'night');
      if(mode==='no-canvas'||mode==='black-backing')assert.equal(await f.page.locator(canvasScene('night')).getAttribute('data-motion-renderer'),'css');
      await verifySingleHorizon(f.page,'night');
      await visibleMotion(f.page,mode+'-night');
      await close(f);
    }
    // Simulate the JS asset arriving late/failing: CSS is already rendering
    // the actual poster. No tap, media element, rAF mock or dataset is needed.
    const noScript=await pageFor({mode:'no-startup'});
    assert.equal(await noScript.page.locator('[data-surface-running]').count(),0);
    await visibleMotion(noScript.page,'script-blocked-day');
    await close(noScript);
    const reduce=await pageFor({mode:'no-startup',reduce:true});
    await visibleMotion(reduce.page,'script-blocked-reduced',{expected:false});
    await close(reduce);
  }
  console.log('Mobile hero rendered-pixel scenarios passed:',results.length);
}finally{await browser?.close();server.close();}
