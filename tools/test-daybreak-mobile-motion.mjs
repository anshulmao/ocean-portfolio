// Real rendered pixels in mobile WebKit, not just the motion clock. The
// production API and analytics are never used; all pages come from dist.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {devices, webkit} from 'playwright';
import {launchBrowser} from './browser.mjs';

const root=path.resolve(process.env.HERO_DIST||'dist');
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
  return sharp(image).extract({left:Math.round(width*.10),top:Math.round(height*.70),width:Math.round(width*.80),height:Math.round(height*.18)}).removeAlpha().raw().toBuffer({resolveWithObject:true});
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
// A matching body palette and computed scene opacity do NOT prove the
// browser has stopped displaying the old root View Transition snapshot.
// Also, inactive canvases retain is-playing/motionTime from an earlier visit.
// Wait for the actual theme lifecycle and one fresh frame at the current
// viewport, before measuring the live compositor against its poster.
async function waitCompositeReady(page,theme){
  const selector=canvasScene(theme);
  await page.waitForFunction(({theme,selector})=>{
    const canvas=document.querySelector(selector),night=document.querySelector('[data-scene=night]');
    const air=document.querySelector('[data-daybreak-air]'),toggle=document.querySelector('[data-daybreak-switch]');
    const sky=document.body.dataset.daybreakSky==='night'?'night':'day';
    return sky===theme && !document.documentElement.hasAttribute('data-theme-spill')
      && toggle?.getAttribute('aria-checked')===String(theme==='night') && !toggle.hasAttribute('aria-busy') && air?.hasAttribute('data-surface-running')
      && (night?Number(getComputedStyle(night).opacity)===(theme==='night'?1:0):theme==='day')
      && canvas?.parentElement.querySelector('img')?.complete && canvas.parentElement.querySelector('img').naturalWidth>0
      && (canvas.dataset.motionRenderer==='css'||(canvas.classList.contains('is-playing')&&['webgl','2d'].includes(canvas.dataset.motionRenderer)));
  },{theme,selector},{timeout:10000});
  const before=await page.locator(selector).getAttribute('data-motion-time');
  await page.waitForFunction(({selector,before})=>{
    const canvas=document.querySelector(selector),renderer=canvas?.dataset.motionRenderer;
    if(renderer==='css')return true;
    if(!canvas?.classList.contains('is-playing')||!['webgl','2d'].includes(renderer)
      ||canvas.dataset.motionTime===before||!Number.isFinite(Number(canvas.dataset.motionTime)))return false;
    if(renderer==='webgl'){
      const w=canvas.clientWidth,h=canvas.clientHeight;
      const density=Math.min(devicePixelRatio||1,1.24,Math.sqrt(880000/(w*h)));
      if(canvas.width!==Math.round(w*density)||canvas.height!==Math.round(h*density))return false;
    }
    return true;
  },{selector,before},{timeout:10000});
  // Yield a presentation opportunity after the newly fitted frame, rather
  // than relying on a fixed delay from the switch click.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function compositeState(page,theme){
  return page.evaluate(({theme,selector})=>{
    const canvas=document.querySelector(selector),night=document.querySelector('[data-scene=night]'),toggle=document.querySelector('[data-daybreak-switch]');
    return {theme,sky:document.body.dataset.daybreakSky==='night'?'night':'day',spill:document.documentElement.dataset.themeSpill||null,
      nightOpacity:night?Number(getComputedStyle(night).opacity):0,running:document.querySelector('[data-daybreak-air]')?.hasAttribute('data-surface-running'),
      frame:canvas?.dataset.motionTime||null,renderer:canvas?.dataset.motionRenderer,playing:canvas?.classList.contains('is-playing'),
      toggle:toggle?.getAttribute('aria-checked'),busy:toggle?.hasAttribute('aria-busy'),visible:!document.hidden,
      viewport:[innerWidth,innerHeight],canvas:[canvas?.width,canvas?.height],cssCanvas:[canvas?.clientWidth,canvas?.clientHeight],dpr:devicePixelRatio,poster:canvas?.parentElement.querySelector('img')?.currentSrc?.split('/').at(-1)};
  },{theme,selector:canvasScene(theme)});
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
    actual.canvas.width=canvas.width;actual.canvas.height=canvas.height;
    actual.drawImage(original,0,0);actual.drawImage(canvas,0,0);
    const gl=canvas.dataset.motionRenderer==='webgl'?canvas.getContext('webgl'):null;
    const skyPixel=new Uint8Array(4);
    if(gl)gl.readPixels(canvas.width>>1,Math.round(canvas.height*.77),1,1,gl.RGBA,gl.UNSIGNED_BYTE,skyPixel);
    const mae=(y,h)=>{
      const rect=[Math.round(canvas.width*.18),Math.round(canvas.height*y),Math.round(canvas.width*.65),Math.round(canvas.height*h)];
      const a=ctx.getImageData(...rect).data,b=actual.getImageData(...rect).data;
      let total=0;for(let i=0;i<a.length;i+=4)for(let c=0;c<3;c++)total+=Math.abs(a[i+c]-b[i+c]);
      return total/(a.length/4*3);
    };
    return {sky:mae(.25,.20),waterline:mae(.57,.11),skyAlpha:gl?skyPixel[3]:null,pixels:canvas.width*canvas.height};
  });
  // Sky/island aren't warped; the first part of the water stays in the same
  // region. The old density-rect failure sampled a second sky into this band.
  assert.ok(bands.sky<1&&bands.waterline<24,'single normalized sea horizon: '+JSON.stringify(bands));
  assert.ok(bands.skyAlpha===null||bands.skyAlpha===0,'WebGL must leave the original high-resolution skyline in place');
  assert.ok(bands.pixels<=885000,'bounded surface backing at phone density: '+JSON.stringify(bands));
  console.log(theme+' horizon',JSON.stringify(bands));
}
// Assert the actual compositor boundary, not merely a moving clock. A
// straight-alpha RGB value at the nearly-transparent edge can turn into a
// disproportionately bright stripe in Safari's accelerated compositing.
async function verifyCompositeSeam(page,theme,label){
  const canvas=page.locator(canvasScene(theme));
  const result=await canvas.evaluate(node=>{
    const renderer=node.dataset.motionRenderer;
    if(renderer==='css')return null;
    const img=node.parentElement.querySelector('img');
    const horizon=img.naturalHeight > img.naturalWidth ? .608 : .466;
    const gl=renderer==='webgl'?node.getContext('webgl'):null;
    const {width,height}=node;
    const screen=node.clientWidth/node.clientHeight,picture=img.naturalWidth/img.naturalHeight;
    const scaleY=gl?Math.min(1,picture/screen):1;
    const top=parseFloat(getComputedStyle(img).objectPosition.split(' ')[1])/100;
    const offset=(1-scaleY)*top;
    const rows=[-.006,.014,.025,.04,.06,.08,.105,.120].map(d=>{
      const y=Math.round(height*(horizon+d-offset)/scaleY);
      if(y<0||y>=height)return null;
      const sample=new Uint8Array(4);
      if(gl)gl.readPixels(width>>1,height-1-y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,sample);
      else sample.set(node.getContext('2d').getImageData(width>>1,y,1,1).data);
      return [...sample];
    }).filter(Boolean);
    const box=node.getBoundingClientRect();
    const actualScaleY=Math.min(1,picture/screen);
    const actualOffset=(1-actualScaleY)*top;
    const upper=box.top+box.height*(horizon+.007-actualOffset)/actualScaleY;
    const lower=box.top+box.height*(horizon+.030-actualOffset)/actualScaleY;
    return {renderer, premultiplied:gl?.getContextAttributes().premultipliedAlpha??true,rows,upper,lower};
  });
  if(!result)return;
  const alphas=result.rows.map(v=>v[3]);
  assert.ok(result.premultiplied && alphas[0]<=5 && alphas.at(-1)>=245
    && alphas.some(a=>a>30&&a<200) && alphas.every((a,i)=>i===0||a>=alphas[i-1]-2),JSON.stringify(result));
  if(result.renderer==='webgl')assert.ok(result.rows.every(([r,g,b,a])=>Math.max(r,g,b)<=a+1),
    'RGB must be premultiplied at the feather: '+JSON.stringify(result));
  // Compare real screenshot pixels with the exact same poster underlay.
  // Raising the existing poster for the reference keeps the active canvas
  // in the compositor; hiding a GPU layer can freeze its WebKit backing.
  // The upper part of the fade must not draw a bright full-width line.
  const before=await compositeState(page,theme);
  const rendered=await page.screenshot({scale:'css'});
  const renderedState=await compositeState(page,theme);
  let still,stillState;
  try{
    await canvas.evaluate(el=>el.parentElement.querySelector('img').style.zIndex='1');
    still=await page.screenshot({scale:'css'});
    stillState=await compositeState(page,theme);
  }finally{await canvas.evaluate(el=>el.parentElement.querySelector('img').style.zIndex='');}
  const {width,height}=await sharp(rendered).metadata();
  const top=Math.max(0,Math.ceil(result.upper)),bottom=Math.min(height,Math.floor(result.lower));
  if(bottom>top){
    const crop={left:Math.round(width*.10),width:Math.floor(width*.80),top,height:bottom-top};
    const [a,b]=await Promise.all([rendered,still].map(image=>sharp(image).extract(crop).removeAlpha().raw().toBuffer()));
    let maxRow=0,positiveRow=0;
    for(let y=0;y<crop.height;y++){
      let difference=0,bright=0;
      for(let i=y*crop.width*3;i<(y+1)*crop.width*3;i++){
        difference+=Math.abs(a[i]-b[i]);bright+=Math.max(0,a[i]-b[i]);
      }
      maxRow=Math.max(maxRow,difference/(crop.width*3));
      positiveRow=Math.max(positiveRow,bright/(crop.width*3));
    }
    const settled=[before,renderedState,stillState].every(state=>state.sky===theme&&state.spill===null&&state.running
      &&state.nightOpacity===(theme==='night'?1:0)&&state.viewport.join()===before.viewport.join()
      &&state.canvas.join()===before.canvas.join()&&state.poster===before.poster&&state.renderer===before.renderer);
    if(!settled||maxRow>=8||positiveRow>=5){
      const detail={label,maxRow,positiveRow,crop,feather:result,before,renderedState,stillState};
      if(shots){await fs.mkdir(shots,{recursive:true});await Promise.all([
        fs.writeFile(path.join(shots,label+'-composite.png'),rendered),
        fs.writeFile(path.join(shots,label+'-poster.png'),still),
        fs.writeFile(path.join(shots,label+'-diagnostic.json'),JSON.stringify(detail,null,2))
      ]);}
      assert.ok(settled,'composite capture must use the completed matching theme and viewport: '+JSON.stringify(detail));
      assert.ok(maxRow<8&&positiveRow<5,'shoreline must blend without a bright horizontal stripe: '+JSON.stringify(detail));
    }
    console.log(theme+' rendered seam',JSON.stringify({maxRow,positiveRow}));
  }
  console.log(theme+' seam feather',JSON.stringify(result));
}
async function verifyResizedSeam(){
  const f=await pageFor({viewport:{width:390,height:844}});
  const {page}=f;
  try{
    // The browser chrome changes the available mobile height while retaining portrait media.
    for(const viewport of [{width:390,height:664},{width:430,height:744},{width:844,height:390}]){
      await page.setViewportSize(viewport);
      await page.waitForFunction(()=>[...document.querySelectorAll('.shore-image')].every(img=>img.complete));
      await page.waitForTimeout(600);
      for(const theme of ['day','night']){
        if(theme==='night')await switchNight(page);
        else if(await page.locator('body').getAttribute('data-daybreak-sky')==='night'){
          await page.getByRole('switch').click();
          await page.waitForTimeout(650);
        }
        // Keep the old readiness checkpoint visible as a diagnostic. During a
        // native ripple the CSS opacity can already match while the old root
        // snapshot is still being shown and the previous canvas clock remains.
        await page.waitForFunction(theme=>{
          const scene=document.querySelector('[data-scene=night]');
          return scene?Number(getComputedStyle(scene).opacity)===(theme==='night'?1:0):theme==='day';
        },theme);
        await waitCanvas(page,theme);
        const early=await compositeState(page,theme);
        const label='seam-'+viewport.width+'x'+viewport.height+'-'+theme;
        let earlyImage;
        if(early.spill||!early.running||early.sky!==theme){
          earlyImage=await page.screenshot({scale:'css'});
          console.log(label+' old capture checkpoint still unsettled',JSON.stringify(early));
        }
        try{await waitCompositeReady(page,theme);}
        catch(error){
          const state=await compositeState(page,theme);
          console.error(label+' compositor failed to settle',JSON.stringify(state));
          if(shots){await fs.mkdir(shots,{recursive:true});await page.screenshot({path:path.join(shots,label+'-readiness-timeout.png'),scale:'css'});}
          throw error;
        }
        if(earlyImage){
          const settledImage=await page.screenshot({scale:'css'}),settled=await compositeState(page,theme);
          const {width,height}=await sharp(earlyImage).metadata();
          const crop={left:Math.round(width*.15),top:Math.round(height*.25),width:Math.floor(width*.7),height:Math.max(1,Math.floor(height*.10))};
          const bands=await Promise.all([earlyImage,settledImage].map(image=>sharp(image).extract(crop).removeAlpha().raw().toBuffer({resolveWithObject:true})));
          const comparison={early,settled,skyBand:difference(...bands)};
          console.log(label+' after compositor settles',JSON.stringify(comparison));
          if(shots){await fs.mkdir(shots,{recursive:true});await Promise.all([
            fs.writeFile(path.join(shots,label+'-before-settle.png'),earlyImage),
            fs.writeFile(path.join(shots,label+'-after-settle.png'),settledImage),
            fs.writeFile(path.join(shots,label+'-readiness.json'),JSON.stringify(comparison,null,2))
          ]);}
        }
        for(let phase=0;phase<3;phase++){
          const label='seam-'+viewport.width+'x'+viewport.height+'-'+theme+'-'+phase;
          await verifyCompositeSeam(page,theme,label);
          await capture(page,label);
          await page.waitForTimeout(420);
        }
      }
    }
  }finally{await close(f);}
}
async function close(f){assert.deepEqual(f.errors,[]);await f.context.close();}
// Check the static text bands in the same actual iPhone rendering used for the motion tests, including a short browser.
async function verifyHeroPlacement(){
  for(const viewport of [{width:320,height:568},{width:390,height:664},{width:430,height:932},{width:844,height:390},{width:1440,height:900}]){
    const f=await pageFor({viewport,reduce:true,desktop:viewport.width===1440});
    const {page}=f;
    try{
      for(const theme of ['day','night']){
        if(theme==='night')await switchNight(page);
        const p=await page.evaluate(()=>{
          const r=(name)=>document.querySelector(name).getBoundingClientRect();
          const hero=r('#top'),nav=r('.site-bar'),title=r('#daybreak-title'),actions=r('.shore-actions');
          const scroll=r('.shore-scroll');
          const buttons=[...document.querySelectorAll('.shore-actions a')];
          const linePositions=new Set();
          for(const node of document.querySelector('.daybreak-chromatic-face').childNodes){
            if(node.nodeType!==Node.TEXT_NODE)continue;
            const range=document.createRange();range.selectNodeContents(node);
            for(const row of range.getClientRects())if(row.width)linePositions.add(Math.round(row.top));
          }
          return {title:title.top,nav:nav.bottom,titleEnd:title.bottom,actionTop:actions.top,actionEnd:actions.bottom,
            scrollTop:scroll.top,scrollEnd:scroll.bottom,heroEnd:hero.bottom,lines:linePositions.size,
            center:(title.top+actions.bottom)/(2*innerHeight),spacing:parseFloat(getComputedStyle(document.querySelector('.shore-actions')).gap),
            labels:buttons.map(link=>link.textContent.trim()),targets:buttons.map(link=>link.getBoundingClientRect().height),
            hasFlag:!!buttons[1].querySelector('.dive-flag'),noArrows:!document.querySelector('.shore-actions svg,.shore-scroll svg'),
            contained:Math.max(title.right,actions.right,scroll.right,...buttons.map(link=>link.getBoundingClientRect().right))<=innerWidth+1};
        });
        assert.ok(p.title>=p.nav-1 && p.actionTop>=p.titleEnd-1 && p.actionTop-p.titleEnd<=32
          && p.scrollTop>=p.actionEnd && p.scrollEnd<=p.heroEnd && p.contained,JSON.stringify({viewport,theme,p}));
        if(viewport.width===390||viewport.width===430)assert.equal(p.lines,2,JSON.stringify({viewport,theme,p}));
        assert.ok(p.center>=.39&&p.center<=.67,JSON.stringify({viewport,theme,p}));
        assert.deepEqual(p.labels,['Explore projects','Dive the reef portfolio']);
        assert.ok(p.hasFlag&&p.noArrows&&p.spacing>=12&&p.targets.every(h=>h>=52),JSON.stringify(p));
        await capture(page,'hero-layout-'+viewport.width+'x'+viewport.height+'-'+theme);
      }
    }finally{await close(f);}
  }
}

async function verifyScrollCue(page) {
  const cue=page.getByRole('link',{name:'Scroll down to About',exact:true});
  assert.equal(await cue.textContent(),'Scroll down');
  assert.equal(await cue.evaluate(el=>getComputedStyle(el).animationDuration),'10s');
  const quietHit=await cue.evaluate(el=>{
    const animation=el.getAnimations()[0];
    animation.currentTime=5000;
    const box=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2));
  });
  assert.ok(quietHit,'the cue is a stable touch target even between pulses');
  // Keyboard focus reveals the cue even when its decorative cycle is hidden.
  await cue.focus();
  assert.equal(await cue.evaluate(el=>getComputedStyle(el).opacity),'1');
  // Capture the intermediate positions inside the page, independent of
  // screenshot/automation latency on software-rendered WebKit runners.
  await page.evaluate(()=>{
    const camera=document.querySelector('.daybreak-camera');
    window.sawCueDescent=false;
    window.cueCheck=new MutationObserver(()=>{
      const progress=Number(camera.dataset.cameraProgress);
      if(progress>.08&&progress<.95&&location.hash!=='#about')window.sawCueDescent=true;
    });
    window.cueCheck.observe(camera,{attributes:true,attributeFilter:['data-camera-progress']});
  });
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>location.hash==='#about'&&document.activeElement.id==='about');
  assert.equal(await page.locator('#about h2').evaluate(el=>getComputedStyle(el).textDecorationLine),'underline',
    'keyboard-guided arrival keeps visible focus at About');
  assert.ok(await page.evaluate(()=>{window.cueCheck.disconnect();return window.sawCueDescent;}),
    'cue shows the existing transition rather than jumping to About');
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  await page.waitForFunction(()=>Number(document.querySelector('.daybreak-camera').dataset.cameraProgress)===0);
  await cue.focus();
  await page.evaluate(()=>{
    window.stoppedCue=undefined;
    function stop(){
      if(scrollY<=18)return;
      removeEventListener('scroll',stop);
      dispatchEvent(new WheelEvent('wheel'));
      window.stoppedCue=scrollY;
    }
    addEventListener('scroll',stop,{passive:true});
  });
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>window.stoppedCue>18);
  await page.waitForTimeout(350);
  assert.ok(await page.evaluate(()=>Math.abs(scrollY-window.stoppedCue)<2),'intentional scroll input interrupts the cue without fighting the visitor');
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  await page.waitForFunction(()=>Number(document.querySelector('.daybreak-camera').dataset.cameraProgress)===0);
}

try{
  browser=process.env.HERO_BROWSER==='chromium'?await launchBrowser():await webkit.launch();
  if(process.env.HERO_RESIZED_ONLY==='1'){
    await verifyResizedSeam();
  }else if(baseline){
    const f=await pageFor({mode:'no-startup'});
    await visibleMotion(f.page,'baseline-script-blocked',{expected:false});
    await close(f);
    const normal=await pageFor();
    await waitCanvas(normal.page,'day');
    await visibleMotion(normal.page,'baseline-normal-day');
    await close(normal);
  }else{
    await verifyHeroPlacement();
    await verifyResizedSeam();
    for(const pathName of ['/','/profile.html']){
      const f=await pageFor({pathName});const {page}=f;
      await waitCanvas(page,'day');await verifySingleHorizon(page,'day');
      const renderer=await page.locator(canvasScene('day')).getAttribute('data-motion-renderer');
      assert.equal(await page.locator(themeScene('day')).evaluate(el=>getComputedStyle(el,'::after').animationName),
        renderer==='css'?'daybreak-water-glint':'none','no glow overlay over a working wave renderer');
      assert.equal(await page.locator(themeScene('day')).evaluate(el=>getComputedStyle(el).animationName),'none',
        'the skyline itself must not slide back and forth');
      await visibleMotion(page,pathName==='/'?'root-day':'profile-day');
      if(pathName==='/')await verifyScrollCue(page);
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
