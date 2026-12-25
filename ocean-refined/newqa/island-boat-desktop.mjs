import assert from 'node:assert/strict';
import {launchBrowser} from '../../tools/browser.mjs';
import {islandHands} from './island-hands.mjs';
const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  const problems=[];
  page.on('pageerror',e=>problems.push(e.message));
  page.on('console',m=>{if(m.type()==='error')problems.push(m.text());});
  await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
  const step=t=>page.evaluate(t=>oceanControls.step(t,1/15),t);
  const {state,things,near,jetty,act}=islandHands(page,{touch:false,step});
  const key=s=>page.keyboard.press(s);
  const capture=name=>process.env.ISLAND_CAPTURE? page.screenshot({path:process.env.ISLAND_CAPTURE+'-'+name+'.png'}):null;
  await page.goto(process.argv[2]||'http://127.0.0.1:4190/ocean.html');
  await page.waitForFunction(()=>window.oceanDiagnostics?.ready&&window.oceanShore,null,{timeout:90000});
  await page.click('#visit-shore');await page.click('[data-visit="0"]');await step(1);
  assert.ok(await page.evaluate(()=>window.oceanDiagnostics.distantScenery.shoreWildlife.every(n=>n>=4)));
  await key('Shift+Slash');
  assert.ok(await page.locator('#shore-controls-help').isVisible());
  await key('Escape');assert.ok(!await page.locator('#shore-controls-help').isVisible());
  await key('c');
  await page.waitForFunction(()=>window.oceanShore.state.photos===1&&document.querySelector('.coast-photos img').naturalWidth>0);
  await key('Escape');assert.ok(!await page.locator('#shore-stills').isVisible());
  await key('i');assert.ok(await page.locator('#shore-journal').isVisible());
  await key('Escape');assert.ok(!await page.locator('#shore-journal').isVisible());
  await near((await things()).clearing,4.4);
  await key('b');await step(1);
  const initial=await state();
  assert.ok(initial.placing&&initial.campValid);
  await capture('placement');
  const {tent}=await things();
  await key('x');await step(.5);assert.notDeepEqual((await things()).tent,tent,'X turns the camp');
  await key('Escape');await step(.2);assert.ok(!(await state()).placing&&!(await state()).pitched);
  await key('b');await step(1);await act('Place the camp');
  assert.ok((await state()).pitched);
  await near((await things()).tent,2.6,3);await act('Pack up the camp');
  assert.ok(!(await state()).pitched);
  await jetty();await key('r');await step(1);
  const dock=await state();
  assert.ok(dock.boat.riding, JSON.stringify(dock));
  await capture('docked');
  await key('Escape');await step(.4);
  assert.ok((await state()).land&&!(await state()).boat.riding,'step off on dock when moored');
  await key('r');await step(.4);
  assert.ok((await state()).boat.riding);
  await page.keyboard.down('w');await step(2.2);
  const drive=(await state()).boat;
  assert.ok(drive.speed>8&&drive.x>dock.boat.x+8);
  await page.keyboard.down('d');await step(.9);
  await page.keyboard.up('d');await page.keyboard.up('w');
  assert.ok((await state()).boat.yaw<drive.yaw-.5);
  await key('Escape');await step(.4);
  assert.ok(!(await state()).land&&!(await state()).boat.riding);
  // Shift is a dive shortcut, but within Controls help Shift+Tab must remain keyboard navigation.
  for(let attempt=0;attempt<12&&(await state()).offer!=='Dive';attempt++){
    const direction=await page.evaluate(async()=>{
      const {insideSea,shoreDistance}=await import('./reef-regions.js');
      const {x,z}=window.oceanShore.state,yaw=window.oceanControls.getCamera().rotation.y-Math.PI;
      return Object.entries({w:[Math.sin(yaw),Math.cos(yaw)],s:[-Math.sin(yaw),-Math.cos(yaw)],
        a:[Math.cos(yaw),-Math.sin(yaw)],d:[-Math.cos(yaw),Math.sin(yaw)]})
        .map(([key,[dx,dz]])=>[key,insideSea(x+8*dx,z+8*dz)?shoreDistance(x+8*dx,z+8*dz):-Infinity])
        .sort((p,q)=>q[1]-p[1])[0][0];
    });
    await page.keyboard.down(direction);await step(1);await page.keyboard.up(direction);
  }
  assert.equal((await state()).offer,'Dive','fixture must reach diveable water: '+JSON.stringify(await state()));
  await key('Shift+Slash');assert.ok(await page.locator('#shore-controls-help').isVisible());
  await key('Shift+Tab');await step(.2);
  assert.ok((await state()).active&&!await page.evaluate(()=>document.body.dataset.submerged==='true'),'Shift+Tab must not dive while help is open');
  assert.ok(await page.locator('#shore-controls-help').isVisible());
  await key('Escape');assert.ok(!await page.locator('#shore-controls-help').isVisible());
  // Bare Shift still starts a dive; the chord guards do not disable the normal action.
  await key('Shift');
  await page.evaluate(async()=>{oceanControls.world.finish();await oceanControls.world.whenEnriched;});
  await step(8);
  await page.keyboard.down('w');await page.keyboard.down('e');await step(2.2);
  const scooter=await page.evaluate(()=>({...oceanDiagnostics.scooterModel}));
  await page.keyboard.up('e');await page.keyboard.up('w');
  assert.ok(scooter.visible&&scooter.progress>.72&&scooter.finiteTransforms);
  await capture('scooter');
  assert.equal(scooter.meshCount,4,'scooter polish adds no extra draw calls');
  assert.deepEqual(problems,[]);
  console.log('Desktop keyboard: wildlife batches, campsite rotate/cancel/place, dock, boat steering, disembark and new scooter passed.');
}finally{await browser.close();}
