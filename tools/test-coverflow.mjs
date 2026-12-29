import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {webkit,devices} from 'playwright';
import {launchBrowser} from './browser.mjs';
const root=path.resolve('dist'),shots=process.env.COVERFLOW_SHOTS;
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2','.svg':'image/svg+xml','.json':'application/json','.pdf':'application/pdf'};
const server=http.createServer(async(req,res)=>{
  if(req.method!=='GET'||req.url.startsWith('/api/'))return res.writeHead(403).end();
  const file=path.resolve(root,'.'+new URL(req.url,'http://local').pathname);
  if(file!==root&&!file.startsWith(root+path.sep))return res.writeHead(403).end();
  try{const target=(await fs.stat(file)).isDirectory()?path.join(file,'index.html'):file;res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream'}).end(await fs.readFile(target));}catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
const cases=[['rae','wide',5],['reengage','mixed',5],['wattmana','portrait',4],['sage','portrait',8],['ocean-world','wide',8],['rim-rush','wide',6]].filter(([id])=>!process.env.COVERFLOW_CASES||process.env.COVERFLOW_CASES.split(',').includes(id));
async function screenshot(page,label){
  const buffer=await page.locator('.case-gallery').screenshot({scale:'css',animations:'allow'});
  if(shots){await fs.mkdir(shots,{recursive:true});await fs.writeFile(path.join(shots,label+'.png'),buffer);}
  return buffer;
}
function waitIndex(page,index,n){return page.waitForFunction(([i,len])=>document.querySelector('.screen-controls output')?.textContent===`${i+1} / ${len}`,[index,n]);}
async function measure(page,num,kind){
  await page.waitForFunction(()=>{const t=document.querySelector('.screen-strip[data-coverflow]'),a=t?.querySelector('[data-coverflow-current="true"] img');if(!a)return false;const x=a.getBoundingClientRect(),y=t.getBoundingClientRect();return Math.abs(x.left+x.width/2-y.left-y.width/2)<2;},{},{timeout:5000}).catch(()=>{});
  const layout=await page.locator('.screen-strip').evaluate(track=>{
    const slides=[...track.querySelectorAll('[data-screen-slide]')];
    const active=slides.find(x=>x.dataset.coverflowCurrent==='true');
    const img=active.querySelector('img'),rect=img.getBoundingClientRect(),box=track.getBoundingClientRect();
    return {num:slides.length,unique:new Set(slides.map(s=>s.querySelector('.screen-view').href)).size,
      kind:track.dataset.coverflowKind, active:center(rect), track:center(box),width:rect.width,height:rect.height,
      ratio:Number(img.getAttribute('width'))/Number(img.getAttribute('height')),fit:getComputedStyle(img).objectFit,
      face:getComputedStyle(active).transform,side:slides.find(x=>x.dataset.coverflowOffset==='1'||x.dataset.coverflowOffset==='-1')?.style.getPropertyValue('--cf-angle'),
      hidden:slides.filter(s=>s.dataset.coverflowCurrent==='false').every(s=>s.querySelector('.screen-view').tabIndex===-1),
      caption:track.nextElementSibling.textContent.trim(),expected:active.querySelector('figcaption').textContent.trim(),
      overflow:document.documentElement.scrollWidth>innerWidth+1};
    function center(r){return r.left+r.width/2;}
  });
  assert.equal(layout.kind,kind);assert.equal(layout.num,num);assert.equal(layout.unique,num);
  assert.ok(Math.abs(layout.active-layout.track)<2,'active image is centered: '+JSON.stringify(layout));
  assert.ok(Math.abs(layout.width/layout.height-layout.ratio)<.035,'native image aspect ratio: '+JSON.stringify(layout));
  assert.equal(layout.fit,'contain');assert.ok(layout.side&&layout.side!=='0deg');
  assert.equal(layout.hidden,true);assert.equal(layout.caption,layout.expected);assert.equal(layout.overflow,false);
  const chrome=await page.locator('.case-gallery').evaluate(gallery=>{
    const t=gallery.querySelector('[data-coverflow]'),active=t.querySelector('[data-coverflow-current="true"]').getBoundingClientRect();
    const sides=[...t.querySelectorAll('[data-coverflow-offset="1"],[data-coverflow-offset="-1"]')].map(el=>({r:el.getBoundingClientRect(),offset:Number(el.dataset.coverflowOffset)}));
    const box=getComputedStyle(gallery),controls=getComputedStyle(gallery.querySelector('.screen-controls'));
    return {background:box.backgroundColor,border:box.borderTopWidth,shadow:box.boxShadow,clip:controls.clipPath,heading:getComputedStyle(gallery.querySelector('.screen-heading')).clipPath,
      zoom:gallery.querySelectorAll('.screen-zoom').length,track:t.clientWidth,active:active.width,
      gaps:sides.map(({r,offset})=>offset>0?r.left-active.right:active.left-r.right)};
  });
  assert.equal(chrome.background,'rgba(0, 0, 0, 0)');assert.equal(chrome.border,'0px');assert.equal(chrome.shadow,'none');
  assert.equal(chrome.clip,'none');assert.notEqual(chrome.heading,'none');assert.equal(chrome.zoom,0);
  assert.ok(chrome.gaps.every(g=>g>=3),'actual breathing gap: '+JSON.stringify(chrome));
  if(kind==='wide'&&chrome.track<600)assert.ok(chrome.active/chrome.track>=.84,'large front image');
  return layout;
}
async function newContext(options){
 const context=await browser.newContext(options);
 await context.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin&&route.request().method()==='GET'&&!u.pathname.startsWith('/api/')&&!/analytics|posthog|services-config/.test(u.pathname)?route.continue():route.abort();});
 return context;
}
async function tapSide(page,mobile){
 // WebKit rounds dispatched pointer coordinates, so don't target the first
 // fractional pixel on the edge of a perspective-transformed neighbour.
 await page.waitForTimeout(180);
 const result=await page.locator('.screen-strip').evaluate(track=>{
   const r=track.getBoundingClientRect(), hit=(x,y)=>document.elementFromPoint(x,y)?.closest('[data-coverflow-current="false"]');
   const groups=new Map();
   const narrow=r.width<600;
   for(let y=Math.max(8,Math.ceil(r.top+8));y<Math.min(r.bottom,innerHeight)-8;y+=8){
     for(let x=Math.max(2,Math.ceil(r.left+2));x<Math.min(r.right,innerWidth)-2;x+=narrow?2:5){
       const slide=hit(x,y);
       if(slide&&Math.abs(Number(slide.dataset.coverflowOffset))===1&&[[narrow?1:4,0],[-(narrow?1:4),0],[0,4],[0,-4]].every(([dx,dy])=>hit(x+dx,y+dy)===slide)){
         const index=[...track.children].indexOf(slide);
         if(!groups.has(index))groups.set(index,[]);
         groups.get(index).push({x,y,index});
       }
     }
   }
   return [...groups.values()].sort((a,b)=>b.length-a.length).map(points=>{
     const xs=points.map(p=>p.x),ys=points.map(p=>p.y),width=Math.max(...xs)-Math.min(...xs)+8,height=Math.max(...ys)-Math.min(...ys)+8;
     const midX=(Math.min(...xs)+Math.max(...xs))/2,midY=(Math.min(...ys)+Math.max(...ys))/2;
     points.sort((a,b)=>Math.hypot(a.x-midX,a.y-midY)-Math.hypot(b.x-midX,b.y-midY));
     return {point:points[0],width,height,count:points.length};
   })[0];
 });
 assert.ok(result&&result.width>=(mobile?8:20)&&result.height>=32&&result.count>=3,'visible neighbour has a stable real hit area: '+JSON.stringify(result));
 const point=result.point;
 if(mobile)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
 return point.index;
}
try{
 browser=process.env.COVERFLOW_BROWSER==='chromium'?await launchBrowser():await webkit.launch();
 const widths=(process.env.COVERFLOW_WIDTHS||'320,390,1440').split(',').map(Number);
 for(const width of widths){
   const mobile=width<600,context=await newContext(mobile?{...devices['iPhone 15'],viewport:{width,height:844},deviceScaleFactor:1,reducedMotion:'no-preference'}:{viewport:{width,height:900},reducedMotion:'no-preference'});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   assert.equal((await page.goto(origin+'/')).status(),200);
   for(const [id,kind,num] of cases){
     const href=await page.locator(`#projects a[href="/projects/${id}/"]`).first().getAttribute('href').catch(()=>`/projects/${id}/`);
     assert.equal((await page.goto(origin+href)).status(),200);
     const cta=await page.locator('.dv-case').evaluate(c=>{
       const h=c.querySelector('h1'),group=c.querySelector('.dv-project-links .dv-pills'),p=c.querySelector('.case-notes p');
       const links=[...c.querySelectorAll('.dv-pill')];
       return {heading:getComputedStyle(h).textAlign,body:getComputedStyle(p).textAlign,group:group&&getComputedStyle(group).justifyContent,
         linkHeading:c.querySelector('.dv-project-links h2')?.textContent??null,valid:links.every(x=>x.href&&!x.querySelector('path[d="M6 18 18 6M6 6h12v12"]')),
         sameRow:links.every(x=>Math.abs(x.getBoundingClientRect().top-links[0].getBoundingClientRect().top)<1),
         fit:links.every(x=>x.clientWidth>=44&&x.clientHeight>=44&&x.getBoundingClientRect().left>=0&&x.getBoundingClientRect().right<=innerWidth+1)};
     });
     assert.equal(cta.heading,'center');assert.equal(cta.body,'left');assert.equal(cta.group,'center');assert.equal(cta.linkHeading,null);assert.equal(cta.valid,true);assert.ok(cta.sameRow&&cta.fit,JSON.stringify(cta));
     const track=page.locator('.screen-strip[data-coverflow]');await track.waitFor();await track.scrollIntoViewIfNeeded();await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(450);
     await measure(page,num,kind);
     const buttons=page.locator('.screen-controls button');
     assert.equal(await buttons.count(),2);
     for(const button of await buttons.all()){
       const rect=await button.boundingBox();
       assert.ok(rect && rect.width>=44 && rect.height>=44,'visible 44px image control');
       assert.equal(await button.evaluate(el=>el.tabIndex),0);
     }
     await buttons.last().click();await waitIndex(page,1,num);
     await buttons.first().click();await waitIndex(page,0,num);
     await page.waitForTimeout(450);
     await track.scrollIntoViewIfNeeded();
     if(id==='sage'){
       assert.equal(await track.locator('[data-screen-slide] img[width="512"][height="936"]').count(),8);
       assert.equal(await track.locator('[data-screen-slide] figcaption').filter({hasText:'Live demo · sample data'}).count(),8);
       assert.ok((await track.locator('[data-screen-slide] .screen-view').first().getAttribute('href')).endsWith('/sage-home.png'));
       assert.ok((await track.locator('[data-screen-slide] .screen-view').last().getAttribute('href')).endsWith('/sage-onboarding-medications.jpg'));
     }
     const before=await screenshot(page,`${width}-${id}-day`);
     if(id==='rae'&&width>=1000&&shots){
       // Keep an actual viewport capture as well as the gallery crop so the
       // visible angled neighbours can be reviewed in both browser engines.
       await page.screenshot({path:path.join(shots,`${width}-${id}-viewport.png`),scale:'css'});
     }
     await track.press('ArrowLeft');await waitIndex(page,num-1,num);await page.waitForTimeout(450);await screenshot(page,`${width}-${id}-wrapped`);await measure(page,num,kind);
     await track.press('ArrowRight');await waitIndex(page,0,num);await page.waitForTimeout(450);
     await track.press('ArrowRight');await waitIndex(page,1,num);await page.waitForTimeout(450);await measure(page,num,kind);
     const after=await screenshot(page,`${width}-${id}-rotated`);
     // Actual screenshot pixels must change; no readout-only animation.
     const a=await sharp(before).resize(200,150).removeAlpha().raw().toBuffer(), b=await sharp(after).resize(200,150).removeAlpha().raw().toBuffer();
     let sum=0;for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i]);assert.ok(sum/a.length>1,'visible cards change');
     await track.scrollIntoViewIfNeeded();
     const selected=await tapSide(page,mobile);await waitIndex(page,selected,num);await page.waitForTimeout(450);
     assert.equal(await page.locator('.screen-lightbox[open]').count(),0,'side tap selects, not zooms');
     const active=track.locator('[data-coverflow-current="true"] .screen-view');
     const original=await active.evaluate(el=>el.href);await active.click();
     const dialog=page.locator('.screen-lightbox[open]');await dialog.waitFor();
     assert.equal(await dialog.getByRole('link',{name:'Open original'}).getAttribute('href'),original);
     await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
     assert.ok(await active.evaluate(el=>document.activeElement===el));
     if(id==='rae'||id==='wattmana'||id==='sage'){
       // Horizontal real browser pointer drag, with normal click suppression.
       await track.scrollIntoViewIfNeeded();const box=await track.boundingBox(),x=box.x+box.width*.68,y=box.y+Math.min(box.height*.45,150);
       const current=await track.locator('[data-coverflow-current="true"]').evaluate(el=>[...el.parentElement.children].indexOf(el));
       if(mobile&&process.env.COVERFLOW_BROWSER==='chromium'){
         // Dispatch actual emulated touchscreen input, including implicit
         // pointer capture and capture transfer from image to carousel.
         const cdp=await context.newCDPSession(page),tx=box.x+box.width*.5,ty=y;
         await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:tx,y:ty}]});
         for(let i=1;i<=10;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:tx-96*i/10,y:ty+2*i/10}]});await page.waitForTimeout(20);}
         await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
         console.log(width,id,'native emulated touchscreen center swipe');
       }else{
         await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-96,y+2,{steps:10});await page.mouse.up();
       }
       await waitIndex(page,(current+1)%num,num);
       assert.equal(await page.locator('.screen-lightbox[open]').count(),0,'drag does not zoom');
     }
     await page.getByRole('switch',{name:'Night sky'}).click();await page.waitForFunction(()=>document.body.dataset.daybreakSky==='night');await screenshot(page,`${width}-${id}-night`);
     await page.getByRole('switch',{name:'Night sky'}).click();
     await page.goto(origin+'/'); // return through canonical entry before the next case.
     console.log(width,id,kind,num,'native ratio/wrap/arrows/side tap/lightbox passed');
   }
   for(const [id,n] of [['openclaw',0]]){
     await page.goto(origin+`/projects/${id}/`);
     assert.equal(await page.locator('[data-screen-slide]').count(),n);assert.equal(await page.locator('[data-coverflow]').count(),0);
   }
   await page.goto(origin+'/projects/rae/');await page.locator('[data-coverflow]').waitFor();await page.emulateMedia({reducedMotion:'reduce'});
   assert.equal(await page.locator('[data-coverflow-current="true"]').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
   assert.deepEqual(errors,[]);await context.close();
 }
 // Desktop project cases may paint at most the central face and one adjacent
 // face on each side. This exercises both engines even when the interaction
 // run is scoped to mobile widths (Chromium's native-touch CI lane).
 for(const width of [1024,1440,1920]){
   const desktop=await newContext({viewport:{width,height:900},reducedMotion:'reduce'});
   try{
     const page=await desktop.newPage();
     for(const id of ['rae','sage','wattmana','ocean-world']){
       assert.equal((await page.goto(origin+'/projects/'+id+'/')).status(),200);
       const track=page.locator('.screen-strip[data-coverflow]');
       await track.waitFor();await track.scrollIntoViewIfNeeded();
       const checkVisible=async()=>{
         const view=await track.evaluate(track=>{
           const r=track.getBoundingClientRect(),slides=[...track.querySelectorAll('[data-coverflow-offset]')];
           const visible=slides.filter(slide=>{
             const style=getComputedStyle(slide),box=slide.getBoundingClientRect();
             return style.visibility!=='hidden'&&Number(style.opacity)>0.01&&
               Math.min(box.right,r.right)-Math.max(box.left,r.left)>0&&
               Math.min(box.bottom,r.bottom)-Math.max(box.top,r.top)>0;
           }).map(slide=>Number(slide.dataset.coverflowOffset)).sort((a,b)=>a-b);
           return {visible, count:slides.length, desktop:matchMedia('(min-width:701px) and (hover:hover) and (pointer:fine)').matches,
             outerHidden:slides.filter(slide=>Math.abs(Number(slide.dataset.coverflowOffset))>1).every(slide=>getComputedStyle(slide).visibility==='hidden')};
         });
         const detail=width+'px '+id+' '+JSON.stringify(view);
         assert.ok(view.desktop,detail);
         assert.deepEqual(view.visible,[-1,0,1],detail+' exactly three painted faces');
         assert.ok(view.outerHidden,detail+' no clipped outer-card slivers');
         return view.count;
       };
       const count=await checkVisible();
       await track.press('ArrowLeft');await waitIndex(page,count-1,count);await checkVisible();
       await track.press('ArrowRight');await waitIndex(page,0,count);await checkVisible();
       if(shots)await screenshot(page,width+'-'+id+'-three-desktop');
     }
   }finally{await desktop.close();}
 }
 const plain=await newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
 const page=await plain.newPage();await page.goto(origin+'/projects/rae/');
 assert.equal(await page.locator('[data-coverflow]').count(),0);assert.equal(await page.locator('[data-screen-slide] a.screen-view').count(),5);
 await page.goto(origin+'/projects/sage/');
 assert.equal(await page.locator('[data-coverflow]').count(),0);assert.equal(await page.locator('[data-screen-slide] a.screen-view').count(),8);await plain.close();
 console.log('Passed '+(widths.length*cases.length)+' responsive multi-image gallery cases, empty cases and no-JS/reduced-motion.');
}finally{await browser?.close();server.close();}
