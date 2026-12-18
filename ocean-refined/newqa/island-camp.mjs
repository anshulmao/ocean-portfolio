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
  const rects=selector=>page.locator(selector).evaluateAll(nodes=>nodes.map(node=>{
    const r=node.getBoundingClientRect();
    return [node.id,node.querySelector('span')?.textContent,r.x,r.y,r.width,r.height];
  }));
  const deck=()=>rects('.shore-actions button');
  // The dock keeps its corner; a mode swaps the explore keys for its own instead of stacking a panel above them.
  const corner=()=>page.evaluate(()=>{
    const r=document.querySelector('.shore-dock').getBoundingClientRect();
    return [Math.round(innerWidth-r.right),Math.round(innerHeight-r.bottom)];
  });
  const dockKeys=()=>page.evaluate(()=>Array.from(document.querySelectorAll('.shore-dock button'))
    .filter(button=>button.getBoundingClientRect().height).map(button=>button.id||button.getAttribute('aria-label')));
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
    const start=await deck(),anchor=await corner();
    assert.deepEqual(await dockKeys(),['shore-action','surface-swim','shore-jump','shore-dive','gear','shore-camp','shore-boat']);
    const existed=(await state()).pitched;
    await tap('#shore-camp');await step(12);
    if(!existed){
      const initial=await state();
      assert.ok(initial.placing&&!initial.pitched,'walking to the clearing opens the preview, not a pitched camp');
      assert.ok(initial.campValid,await page.innerText('#camp-fit'));
      assert.deepEqual(await dockKeys(),['Move camp left','Move camp forward','Move camp backward','Move camp right',
        'Rotate camp left','Rotate camp right','camp-place','camp-cancel'],'placing shows only the placement keys');
      assert.deepEqual(await corner(),anchor,'the dock stays in its corner while placing');
      await fit('#island-walk');
      await tap('[data-rotate="1"]');await step(.3);
      assert.notEqual((await state()).campHeading,initial.campHeading);
      await tap('[data-rotate="-1"]');
      // Pushing the layout inland far enough must hit a placement limit.
      for(let i=0;i<14;i++)await tap('[data-nudge="0,-1"]');
      assert.ok(!(await state()).campValid,'whole camp footprint is checked');
      assert.ok(await page.locator('#camp-place').isDisabled());
      for(let i=0;i<14;i++)await tap('[data-nudge="0,1"]');
      assert.ok((await state()).campValid,await page.innerText('#camp-fit'));
      await tap('#camp-place');await step(.5);
    }
    assert.ok((await state()).camping);
    assert.deepEqual(await dockKeys(),['camp-fire','camp-seat','camp-pack','camp-walk'],'at camp shows only the camp keys');
    assert.deepEqual(await corner(),anchor,'the dock stays in its corner at camp');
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
  const surface=await rects('#coast-tools button');
  assert.ok(await page.locator('#coast-tools .coast-roll').isDisabled());
  await snapshot('#coast-tools','Open water',1);
  assert.deepEqual(await rects('#coast-tools button'),surface,'a first photo enables the album without moving the dock');
  await camp(0);await snapshot('#island-walk','Palm Island',2);
  for(const [width,height] of [[320,568],[375,667],[844,390]]){
    await page.setViewportSize({width,height});await step(1);await fit('#island-walk');
    await tap('#camp-walk');await step(.5);await fit('#island-walk');
    await tap('#shore-camp');await step(2);assert.ok((await state()).camping);
  }
  await fit('#island-walk');await tap('#camp-walk');await step(1);
  assert.ok((await state()).pitched&&!(await state()).lit);
  await fit('#island-walk');
  const shoreSlots=await deck();
  await tap('#shore-boat');await step(24);
  const docked=await state();
  assert.ok(docked.boat.riding, 'walk the pier and board '+JSON.stringify(docked));
  assert.deepEqual(await dockKeys(),['leave-boat'],'at the helm the dock holds the way off');
  await fit('#island-walk');
  assert.equal(await page.evaluate(()=>window.oceanControls.startDive()),false);
  const grip=await page.locator('#shore-stick').boundingBox();
  const x=grip.x+grip.width*.5,y=grip.y+grip.height*.5;
  const session=await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+17,y:y-41}]});
  await step(2.3);
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await session.detach();
  const sailing=await state();
  assert.ok(Math.hypot(sailing.boat.x-docked.boat.x,sailing.boat.z-docked.boat.z)>3,'throttle moves the hull');
  assert.ok(Math.abs(sailing.boat.yaw-docked.boat.yaw)>.3,'rudder turns the hull');
  await fit('#island-walk');await tap('#leave-boat');await step(.4);
  assert.ok(!(await state()).boat.riding&&!(await state()).land,'disembark into surface swim '+JSON.stringify(await state()));
  assert.deepEqual(await deck(),shoreSlots,'stepping off puts the explore keys back in their places');
  await tap('#shore-boat');await step(.4);
  assert.ok((await state()).boat.riding,'swimmer can board again');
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
  await tap('#shore-camp');await step(12);assert.ok((await state()).placing);
  await tap('#camp-cancel');await step(.5);assert.ok(!(await state()).placing&&!(await state()).pitched);
  assert.deepEqual(errors,[]);
  console.log('Tablet: both orientations, swimming, album and pack up passed');
}finally{await browser.close();}
