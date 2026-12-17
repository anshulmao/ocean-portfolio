// PLAYWRIGHT_CHANNEL=chrome node ocean-refined/newqa/island-camp.mjs http://127.0.0.1:4190/ocean.html
import assert from 'node:assert/strict';
import {launchBrowser} from '../../tools/browser.mjs';

const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
  const tap=selector=>page.locator(selector).tap();
  const step=seconds=>page.evaluate(t=>window.oceanControls.step(t,1/15),seconds);
  const state=()=>page.evaluate(()=>window.oceanShore.state);
  const fit=async selector=>{
    const problems=await page.evaluate(selector=>{
      const controls=document.querySelectorAll(selector+' button,'+selector+' a');
      return Array.from(controls).filter(node=>{
        const b=node.getBoundingClientRect();
        if(!b.height)return false;
        const hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
        return b.width<44||b.height<44||b.left<0||b.top<0||b.right>innerWidth+.5||b.bottom>innerHeight+.5||!node.contains(hit);
      }).map(el=>el.id||el.textContent);
    },selector);
    assert.deepEqual(problems,[],selector+' controls fit at '+page.viewportSize().width+'px');
  };
  const snapshot=async (root,name,n)=>{
    await tap(root+' .coast-snap');
    await page.waitForFunction(n=>window.oceanShore.state.photos===n&&document.querySelector('.coast-photos img')?.naturalWidth>0,n);
    assert.equal(await page.innerText('#shore-stills-title'),name);
    await fit('#shore-stills');
    const [download]=await Promise.all([page.waitForEvent('download'),tap('.coast-photos a')]);
    assert.match(download.suggestedFilename(),/\.jpg$/);
    assert.equal(await download.failure(),null);
    await tap('.coast-done');
  };
  const camp=async index=>{
    await tap('#visit-shore');
    await tap('[data-visit="'+index+'"]');
    await step(1);
    assert.equal((await state()).here,index);
    await fit('#island-walk');
    await tap('#shore-camp');await step(12);
    assert.ok((await state()).camping);
    assert.ok(!(await state()).lit);
    await tap('#camp-fire');await tap('#camp-seat');await step(2);
    const s=await state();
    assert.ok(s.pitched&&s.seated&&s.lit);
    assert.equal(await page.evaluate(()=>window.oceanControls.startDive()),false);
    await fit('#island-walk');
  };
  await page.goto(process.argv[2]||'http://127.0.0.1:4190/ocean-refined/');
  await page.waitForFunction(()=>window.oceanDiagnostics?.ready&&window.oceanPlan,null,{timeout:90000});
  await step(1);
  await fit('#coast-tools');
  const gap=await page.evaluate(()=>document.querySelector('#coast-tools').getBoundingClientRect().top-
    document.querySelector('.mobile-surface-hints').getBoundingClientRect().bottom);
  assert.ok(gap>=0,'surface hint clear of the photo controls');
  await tap('#surface-choices');await tap('#surface-map');
  await page.waitForFunction(()=>document.querySelector('#dive-plan canvas')?.dataset.source);
  const source=await page.getAttribute('#dive-plan canvas','data-source');
  assert.match(source,/scene-terrain$/);
  await tap('.plan-close');await tap('#surface-choices');
  console.log('Phone planner:',source);
  await snapshot('#coast-tools','Open water',1);
  await camp(0);await snapshot('#island-walk','Palm Island',2);
  for(const [width,height] of [[320,568],[375,667],[844,390]]){
    await page.setViewportSize({width,height});await step(1);await fit('#island-walk');
    await tap('#camp-walk');await step(.5);await fit('#island-walk');
    await tap('#shore-camp');await step(2);assert.ok((await state()).camping);
  }
  await fit('#island-walk');await tap('#camp-walk');await step(1);
  assert.ok((await state()).pitched&&!(await state()).lit);
  await fit('#island-walk');
  await tap('#leave-shore');
  console.log('Phone: Palm Island, photo exports and return to camp passed');
  await camp(1);
  await page.setViewportSize({width:768,height:1024});await step(1);
  await fit('#island-walk');await tap('#camp-pack');await step(.5);
  assert.ok(!(await state()).pitched);
  await fit('#island-walk');
  await tap('#surface-swim');await step(12);
  assert.ok(!(await state()).land);
  await snapshot('#island-walk','Open water',3);
  await tap('#leave-shore');
  await page.setViewportSize({width:1024,height:768});await step(1);
  await fit('#coast-tools');await tap('#coast-tools .coast-roll');await fit('#shore-stills');
  await tap('.coast-photos [aria-label="Previous photo"]');
  assert.equal(await page.innerText('#shore-stills-title'),'Palm Island');
  await tap('.coast-done');
  await camp(0);await tap('#camp-pack');await step(.5);await fit('#island-walk');
  assert.deepEqual(errors,[]);
  console.log('Tablet: both orientations, swimming, album and pack up passed');
}finally{await browser.close();}
