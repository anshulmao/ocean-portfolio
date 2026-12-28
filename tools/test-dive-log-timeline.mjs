// Browser regression of the actual dive-summary module + production ocean CSS.
// The local shell deliberately doesn't start WebGL; it opens the same log with
// deterministic synthetic records. No telemetry, audio or external network.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {devices,webkit} from 'playwright';
import {launchBrowser} from './browser.mjs';

const repo = process.env.TIMELINE_SOURCE || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(repo, 'ocean-refined');
const html = await readFile(path.join(source, 'index.html'), 'utf8');
// Reuse all stylesheet links in their production order; do not import the
// actual diving renderer or simulate the timeline implementation.
const styles = html.match(/<link\b[^>]*?\brel="stylesheet"[^>]*>/g) || [];
const fixture = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${styles.join('')}</head><body><div class="portfolio-actions"></div><script type="module" src="./dive-summary.js"></script></body></html>`;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.woff':'font/woff','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
const server=createServer(async(req,res)=>{
  const reqPath=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(reqPath==='/'){res.writeHead(200,{'Content-Type':'text/html'}).end(fixture);return;}
  if(reqPath==='/services-config.js'){res.writeHead(200,{'Content-Type':'text/javascript'}).end('export const services={};');return;}
  const file=path.resolve(source,'.'+reqPath);
  if(!file.startsWith(source+path.sep)){res.writeHead(403).end();return;}
  try {assert.ok((await stat(file)).isFile());res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(await readFile(file));}
  catch {res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}/`;
const engine=process.env.TIMELINE_BROWSER || 'chromium';
const widths=process.env.TIMELINE_WIDTH ? [Number(process.env.TIMELINE_WIDTH)] : [320,390,430,1440];
const out=process.env.TIMELINE_SHOTS; if(out) await mkdir(out,{recursive:true});
let browser;
async function settle(page){await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));}
async function geometry(page){return page.evaluate(()=>{
  const dialog=document.querySelector('#dive-summary');
  const wrap=document.querySelector('.ds-line-wrap'), line=wrap.querySelector('.ds-line');
  const w=wrap.getBoundingClientRect(),l=line.getBoundingClientRect();
  return {dialogScroll:dialog.scrollWidth,dialogWidth:dialog.clientWidth,dialogLeft:dialog.scrollLeft,documentScroll:document.documentElement.scrollWidth,documentWidth:document.documentElement.clientWidth,
    wrapWidth:wrap.clientWidth,wrapScroll:wrap.scrollWidth,scrollLeft:wrap.scrollLeft,trackWidth:l.width,
    centre:(w.left+w.width/2-l.left)/l.width,outerWidth:w.width,scale:visualViewport?.scale||1,
    overflowX:getComputedStyle(wrap).overflowX,overscroll:getComputedStyle(wrap).overscrollBehaviorX,
    markers:[...line.querySelectorAll('li:not(.ds-line-axis)')].map(el=>({time:el.querySelector('time').textContent,at:parseFloat(el.style.getPropertyValue('--at')),label:el.innerText,kind:el.dataset.kind,lane:el.dataset.lane,x:el.getBoundingClientRect().left-l.left,font:getComputedStyle(el.querySelector('time')).fontSize,labelLeft:el.lastElementChild.getBoundingClientRect().left-l.left,labelRight:el.lastElementChild.getBoundingClientRect().right-l.left}))};
});}
function contained(g){
  assert.ok(g.dialogScroll<=g.dialogWidth+1,'timeline must not make the dive log scroll horizontally');
  assert.ok(g.documentScroll<=g.documentWidth+1,'timeline must not widen the document');
  assert.equal(g.dialogLeft,0,'horizontal movement stays in the timeline');
  assert.ok(['auto','scroll'].includes(g.overflowX),'timeline owns its horizontal overflow');
}
function chronology(g,expected){
  const markers=g.markers;assert.equal(markers.length,expected.length,'all events represented');
  assert.deepEqual(markers.map(m=>m.time),expected,'event labels preserve chronological order');
  assert.equal(markers[0].at,0);assert.equal(markers.at(-1).at,100);
  for(let i=1;i<markers.length;i++)assert.ok(markers[i].at>=markers[i-1].at && markers[i].x>=markers[i-1].x-1,'marker order is chronological');
  for(const marker of markers)assert.ok(Math.abs(marker.x-marker.at/100*g.trackWidth)<3,'markers retain their normalized times');
  for(const lane of new Set(markers.map(m=>m.lane))){
    assert.ok(lane!==undefined,'labels are assigned a lane');const labels=markers.filter(m=>m.lane===lane).sort((a,b)=>a.labelLeft-b.labelLeft);
    for(let i=1;i<labels.length;i++)assert.ok(labels[i].labelLeft>=labels[i-1].labelRight-1,'dense labels never overlap within a lane');
  }
}
async function inspectTheme(page){
  const read=()=>page.evaluate(()=>{
    const dialog=document.querySelector('#dive-summary'),panel=dialog.querySelector('.ds-panel'),chip=dialog.querySelector('.map-layers [aria-pressed="true"]'),signal=dialog.querySelector('.ds-line [data-kind="site"]');
    return {background:getComputedStyle(dialog).backgroundColor,gradient:getComputedStyle(dialog).backgroundImage,
      card:getComputedStyle(panel).backgroundColor,text:getComputedStyle(dialog).color,pressed:getComputedStyle(chip).backgroundColor,
      signal:getComputedStyle(signal).getPropertyValue('--signal').trim()};
  });
  await page.evaluate(()=>document.documentElement.dataset.theme='day');await settle(page);const day=await read();
  await page.evaluate(()=>document.documentElement.dataset.theme='night');
  const tokens=await page.evaluate(()=>{
    const dialog=document.querySelector('#dive-summary');
    const expected=(name,property)=>{const probe=document.createElement('div');probe.style[property]=`var(${name})`;dialog.append(probe);const value=getComputedStyle(probe)[property];probe.remove();return value;};
    return {background:expected('--w-sheet','backgroundColor'),card:expected('--w-lift','backgroundColor'),text:expected('--w-ink','color'),pressed:expected('--w-go','backgroundColor')};
  });
  // Browser interpolates the background and text even under reduced motion;
  // wait for the actual final palette, never accept a partially painted frame.
  await page.waitForFunction(expected=>{
    const dialog=document.querySelector('#dive-summary'),panel=dialog.querySelector('.ds-panel'),chip=dialog.querySelector('.map-layers [aria-pressed="true"]');
    return getComputedStyle(dialog).backgroundColor===expected.background && getComputedStyle(panel).backgroundColor===expected.card &&
      getComputedStyle(dialog).color===expected.text && getComputedStyle(chip).backgroundColor===expected.pressed;
  },tokens,{timeout:10000}).catch(async error=>{throw new Error(`Night token settlement failed: ${JSON.stringify({actual:await read(),expected:tokens})}`,{cause:error});});
  const night=await read();await page.evaluate(()=>document.documentElement.dataset.theme='day');await settle(page);const restored=await read();
  assert.ok(day.gradient.includes('gradient'),'daytime original gradient remains');
  assert.equal(day.gradient,restored.gradient,'day gradient restored');
  assert.equal(day.signal,night.signal,'site marker signal survives theme switch');
  for(const [key,value] of Object.entries(tokens))assert.equal(night[key],value,`Night theme uses ${key} world token`);
  assert.equal(night.gradient,'none','surface night uses sailcloth rather than underwater gradient');
  assert.notEqual(night.background,day.background,'night palette visibly differs');
}
async function openDive(page){
  await page.goto(origin);await page.waitForFunction(()=>window.oceanDiveSummary);await page.evaluate(()=>{
    const time=180, started=Date.UTC(2026,0,2,12);
    const record={number:1,started,ended:started+time*1000,time,maxDepth:34,averageDepth:16,
      profile:[[0,0],[20,8],[55,15],[90,34],[140,5],[180,0]],track:[[0,8],[-8,-6],[-12,-14],[4,-20],[12,-35],[18,-38]],
      sites:{about:{t:14,depth:9},projects:{t:60,depth:21},experience:{t:95,depth:34}},
      features:{'Giant clam':80,'Brain coral dome':18,'Table coral tower':20,'Kelp grove':63,'The arch':64},
      seen:{anthias:{t:50,depth:9,place:'The Anchor',fresh:true}},responses:{anthias:20},blooms:1,keepsakes:[{t:21,id:'fixture',name:'Fixture shell'}],photos:[],safetyStop:true,found:3};
    window.oceanDiveLog={dives:[record],photos:[],seenEver:new Set(['anthias'])};
    dispatchEvent(new CustomEvent('oceandivelog',{detail:record}));
    if(!window.oceanDiveSummary.open(record))throw new Error('Dive summary did not open');
  });
  await page.locator('#dive-summary[open]').waitFor();await page.locator('.ds-story summary').click();
  await page.locator('.ds-line-wrap').waitFor();await page.evaluate(()=>document.fonts.ready);await settle(page);
}
async function zoom(page,direction){
  const button=page.locator(`[data-timeline-zoom="${direction}"]`);await button.click();await settle(page);
}
async function pinched(page){
  // Exercise the actual touch listeners. Some WebKit versions expose Touch
  // and TouchEvent but throw on construction; a touch-shaped synthetic Event
  // still exercises the same listener without calling the zoom implementation.
  const wrap=page.locator('.ds-line-wrap');await wrap.scrollIntoViewIfNeeded();
  const before=await geometry(page);
  const inputKind=await wrap.evaluate(el=>{
    const b=el.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2;
    const init=(distance)=>[-1,1].map((sign,i)=>({identifier:i+1,target:el,clientX:cx+sign*distance/2,clientY:cy,pageX:cx+sign*distance/2,pageY:cy}));
    let nativeConstructors=false;
    try {
      const touches=init(50).map(point=>new Touch(point));
      const event=new TouchEvent('touchstart',{touches,targetTouches:touches,changedTouches:touches,bubbles:true,cancelable:true});
      nativeConstructors=event.targetTouches.length===2;
    } catch { /* WebKit exposes constructors which can throw Illegal constructor. */ }
    const fire=(type,distance)=>{
      const points=init(distance),touches=nativeConstructors?points.map(point=>new Touch(point)):points;
      const active=type==='touchend'?[]:touches;
      const options={touches:active,targetTouches:active,changedTouches:touches,bubbles:true,cancelable:true};
      const event=nativeConstructors?new TouchEvent(type,options):new Event(type,options);
      if(!nativeConstructors)Object.defineProperties(event,{
        touches:{value:active},targetTouches:{value:active},changedTouches:{value:touches},
      });
      el.dispatchEvent(event);
    };
    fire('touchstart',50);fire('touchmove',100);fire('touchend',100);
    return nativeConstructors?'synthetic TouchEvents':'synthetic touch-shaped Events';
  });
  await settle(page);const after=await geometry(page);
  assert.ok(after.trackWidth>before.trackWidth+1,'pinch apart zooms only the timeline');
  assert.equal(after.scale,before.scale,'pinch does not zoom the browser viewport');
  contained(after);assert.ok(Math.abs(after.centre-before.centre)<.04,`pinch keeps time under its midpoint (before ${before.centre.toFixed(3)}; after ${after.centre.toFixed(3)}; scroll ${before.scrollLeft}→${after.scrollLeft}; widths ${before.trackWidth}→${after.trackWidth}; viewport ${after.wrapWidth})`);
  return `pass (${inputKind})`;
}
async function nativeDrag(page){
  // Chromium only: trusted touch input through CDP, not DOM event dispatch.
  const wrap=page.locator('.ds-line-wrap');await wrap.scrollIntoViewIfNeeded();
  const client=await page.context().newCDPSession(page);
  const rect=await wrap.boundingBox();const visibleTop=Math.max(rect.y,0),visibleBottom=Math.min(rect.y+rect.height,844);
  const x=rect.x+rect.width*.75, y=(visibleTop+visibleBottom)/2;
  const read=()=>page.evaluate(()=>({left:document.querySelector('.ds-line-wrap').scrollLeft,top:document.querySelector('#dive-summary').scrollTop}));
  const drag=async(dx,dy)=>{
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
    for(let i=1;i<=8;i++){
      await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/8,y:y+dy*i/8,id:1}]});
      await page.waitForTimeout(25);
    }
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(300);
  };
  try {
    await wrap.evaluate(el=>{el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;});await settle(page);
    const before=await read();await drag(-Math.min(100,rect.width*.5),0);const horizontal=await read();
    assert.ok(horizontal.left>before.left+12,`native horizontal drag pans timeline (${before.left}→${horizontal.left})`);
    assert.ok(Math.abs(horizontal.top-before.top)<3,'horizontal drag does not vertically scroll the log');
    await drag(0,-80);const vertical=await read();
    assert.ok(vertical.top>horizontal.top+12,`native vertical drag still scrolls log (${horizontal.top}→${vertical.top})`);
    assert.ok(Math.abs(vertical.left-horizontal.left)<3,'vertical drag does not pan timeline');
  }finally{await client.detach();}
}
const expected=['00:00','00:14','00:18','00:20','00:20','00:21','01:00','01:03','01:04','01:20','01:35','03:00'];
try{
  browser=engine==='webkit'?await webkit.launch():await launchBrowser();
  for(const width of widths){
    const mobile=width<500;
    const context=await browser.newContext({...(mobile&&engine==='webkit'?devices['iPhone 15']:{}),viewport:{width,height:844},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
    await context.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
    const page=await context.newPage(),errors=[];page.on('pageerror',err=>errors.push(err.message));page.setDefaultTimeout(30000);
    try {
      await openDive(page);const initial=await geometry(page);contained(initial);chronology(initial,expected);await inspectTheme(page);
      if(width===390)await page.evaluate(()=>document.documentElement.dataset.theme='night');
      if(mobile)assert.ok(initial.wrapScroll>initial.wrapWidth,'mobile timeline scrolls horizontally at its default scale');
      const plus=page.getByRole('button',{name:'Zoom in timeline'}),minus=page.getByRole('button',{name:'Zoom out timeline'});
      assert.ok(await plus.isVisible()&&await minus.isVisible(),'zoom controls visible');
      for(const control of [plus,minus]){const box=await control.boundingBox();assert.ok(box.width>=44&&box.height>=44,'zoom control meets 44px pointer target');}
      const level=page.locator('.ds-timeline-level');const scale=async()=>parseFloat(await level.evaluate(el=>el.value));
      assert.ok(Number.isFinite(await scale()),'visible zoom readout');
      // Establish an interior anchor, not a clamped starting/ending boundary.
      await page.locator('.ds-line-wrap').evaluate(el=>{el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;});await settle(page);
      const centered=await geometry(page);assert.ok(centered.centre>.30&&centered.centre<.70,'initial center is interior');
      const prior=await scale();await zoom(page,'in');const enlarged=await geometry(page);contained(enlarged);chronology(enlarged,expected);
      assert.ok(await scale()>prior&&enlarged.trackWidth>centered.trackWidth,'zoom in expands temporal spacing');
      assert.ok(Math.abs(enlarged.centre-centered.centre)<.035,'zoom in preserves time at viewport center');
      assert.deepEqual(enlarged.markers.map(m=>m.font),centered.markers.map(m=>m.font),'zoom increases spacing instead of distorting marker text');
      await zoom(page,'out');const shrunk=await geometry(page);assert.ok(shrunk.trackWidth<enlarged.trackWidth,'zoom out contracts temporal spacing');
      assert.ok(Math.abs(shrunk.centre-enlarged.centre)<.04,'zoom out preserves interior anchor');
      if(out)await page.locator('.ds-story').screenshot({path:path.join(out,`${engine}-${width}-timeline.png`),animations:'disabled'});
      for(let i=0;i<20&&!await plus.isDisabled();i++)await zoom(page,'in');
      assert.equal(await scale(),800,'bounded maximum zoom');const maximum=await geometry(page);contained(maximum);chronology(maximum,expected);
      const wrap=page.locator('.ds-line-wrap');await wrap.evaluate(el=>{el.scrollLeft=el.scrollWidth;});await settle(page);
      const end=await geometry(page);assert.ok(end.scrollLeft>0&&Math.abs(end.scrollLeft-(end.wrapScroll-end.wrapWidth))<=2,'can scroll to the end of the timeline');contained(end);
      await wrap.evaluate(el=>{el.scrollLeft=0;});await settle(page);assert.equal((await geometry(page)).scrollLeft,0,'can scroll back to the beginning');
      for(let i=0;i<20&&!await minus.isDisabled();i++)await zoom(page,'out');
      assert.equal(await scale(),100,'bounded minimum / fit zoom');contained(await geometry(page));
      await zoom(page,'in');await zoom(page,'in');await wrap.evaluate(el=>{el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;});await settle(page);
      let pinch='not mobile';if(mobile)pinch=await pinched(page);
      if(width===390&&engine==='chromium'&&process.env.TIMELINE_NATIVE_TOUCH==='1')await nativeDrag(page);
      // Verify an actual timeline marker still opens its detail and remains selectable after zoom.
      const marker=page.locator('.ds-line button[data-key="site:projects"]');await marker.click();
      assert.equal(await marker.getAttribute('aria-pressed'),'true');const detail=page.locator('.ds-place h3');assert.match(await detail.innerText(),/the wreck/i);
      await zoom(page,'in');assert.equal(await marker.getAttribute('aria-pressed'),'true','selection survives zoom');assert.match(await detail.innerText(),/the wreck/i);
      assert.deepEqual(errors,[],'no uncaught page errors');
      console.log(`PASS ${engine} ${width}px: chronology, containment, scroll endpoints, bounded zoom, anchor, marker selection; pinch: ${pinch}`);
    }finally{await context.close();}
  }
}finally{await browser?.close();await new Promise(done=>server.close(done));}
