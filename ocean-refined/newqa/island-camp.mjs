// PLAYWRIGHT_CHANNEL=chrome node ocean-refined/newqa/island-camp.mjs http://127.0.0.1:4190/ocean.html
import assert from 'node:assert/strict';
import {launchBrowser} from '../../tools/browser.mjs';
import {islandHands} from './island-hands.mjs';

const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
  const tap=selector=>page.locator(selector).tap();
  const step=seconds=>page.evaluate(t=>window.oceanControls.step(t,1/15),seconds);
  const {state,things,near,jetty,lagoon,row,act}=islandHands(page,{touch:true,step});
  const rects=selector=>page.locator(selector).evaluateAll(nodes=>nodes.map(node=>{
    const r=node.getBoundingClientRect();
    return [node.id,node.querySelector('span')?.textContent,r.x,r.y,r.width,r.height];
  }));
  // Back and Menu are always there, and always in the same place.
  const deck=()=>rects('#leave-shore,#shore-more');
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
    if(root==='#island-walk')await row('Take a photo');else await tap(root+' .coast-snap');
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
    const start=await deck();
    const existed=(await state()).pitched;
    if(!existed){
      const {clearing}=await things();
      await near(clearing,4.4);await row('Set up camp');await step(1);
      const initial=await state(),{tent}=await things();
      assert.ok(initial.placing&&!initial.pitched,'the row opens the preview, not a pitched camp');
      assert.ok(initial.campValid,await page.innerText('#camp-fit'));
      assert.deepEqual(await deck(),start,'camp placement keeps Back and Menu in place');
      await fit('#island-walk');
      await tap('#camp-turn');await step(.5);
      assert.notDeepEqual((await things()).tent,tent,'the camp turns');
      // Carrying the layout off the shelf must hit a placement limit, and then there is nothing to press.
      await page.evaluate(p=>window.oceanShore.place(p.x+14,p.z-10,1.6,-.1),clearing);await step(.5);
      assert.ok(!(await state()).campValid,'whole camp footprint is checked');
      assert.ok(!await page.locator('#shore-act').isVisible());
      await near(clearing,4.4);
      assert.ok((await state()).campValid,await page.innerText('#camp-fit'));
      await act('Place the camp');
    }
    assert.ok((await state()).pitched);
    assert.deepEqual(await deck(),start,'at camp Back and Menu stay in place');
    assert.ok(!(await state()).lit);
    await near((await things()).fire,2.6);await act('Light the fire');
    await near((await things()).seat,2.4,3.6);await act('Sit by the fire');await step(2);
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
  const surface=await rects('#visit-shore,#coast-tools .coast-snap');
  assert.ok(!await page.locator('#coast-tools .coast-roll').isVisible(),'no album before there is a photo');
  await snapshot('#coast-tools','Open water',1);
  assert.deepEqual(await rects('#visit-shore,#coast-tools .coast-snap'),surface,'the album joins the corner without moving it');
  assert.ok(await page.locator('#coast-tools .coast-roll').isVisible());
  await camp(0);await snapshot('#island-walk','Palm Island',2);
  for(const [width,height] of [[320,568],[375,667],[844,390]]){
    await page.setViewportSize({width,height});await step(1);await fit('#island-walk');
    await near((await things()).fire,2.6);await fit('#island-walk');
  }
  await act('Put out the fire');
  assert.ok((await state()).pitched&&!(await state()).lit);
  await fit('#island-walk');
  const shoreSlots=await deck();
  await jetty();await act('Board the sailboat');await step(1);
  const docked=await state();
  assert.ok(docked.boat.riding, 'board from the jetty '+JSON.stringify(docked));
  assert.deepEqual(await deck(),shoreSlots,'sailing leaves Back and Menu in place');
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
  await fit('#island-walk');await tap('#leave-shore');await step(.4);
  assert.ok(!(await state()).boat.riding&&!(await state()).land,'disembark into surface swim '+JSON.stringify(await state()));
  await near((await things()).boat,5,0);await act('Board the sailboat');
  assert.ok((await state()).boat.riding,'swimmer can board again');
  // Back steps out of the boat, and then off the island.
  await tap('#leave-shore');await step(.4);await tap('#leave-shore');
  assert.ok(!(await state()).active);
  console.log('Phone: Palm Island, photo exports and return to camp passed');
  await camp(1);
  await page.setViewportSize({width:768,height:1024});await step(1);
  await fit('#island-walk');await near((await things()).tent,2.6,3);await act('Pack up the camp');
  assert.ok(!(await state()).pitched);
  await fit('#island-walk');
  await lagoon();
  assert.ok(!(await state()).land);
  await snapshot('#island-walk','Open water',3);
  await tap('#leave-shore');
  await page.setViewportSize({width:1024,height:768});await step(1);
  await fit('#coast-tools');await tap('#coast-tools .coast-roll');await fit('#shore-stills');
  await tap('.coast-photos [aria-label="Previous photo"]');
  assert.equal(await page.innerText('#shore-stills-title'),'Palm Island');
  await tap('.coast-done');
  await camp(0);await near((await things()).tent,2.6,3);await act('Pack up the camp');await fit('#island-walk');
  await near((await things()).clearing,4.4);await row('Set up camp');await step(1);assert.ok((await state()).placing);
  await tap('#camp-cancel');await step(.5);assert.ok(!(await state()).placing&&!(await state()).pitched);
  assert.deepEqual(errors,[]);
  console.log('Tablet: both orientations, swimming, album and pack up passed');
}finally{await browser.close();}
