// PLAYWRIGHT_CHANNEL=chrome node ocean-refined/newqa/island-walk.mjs http://127.0.0.1:4190/ocean.html
import assert from 'node:assert/strict';
import {launchBrowser} from '../../tools/browser.mjs';
import {islandHands} from './island-hands.mjs';

const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  for(const touch of [false,true]){
    const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1280,height:800},hasTouch:touch,isMobile:touch});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,250));});
    await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
    const ready=()=>page.waitForFunction(()=>window.oceanDiagnostics?.ready,null,{timeout:90000});
    const step=t=>page.evaluate(seconds=>window.oceanControls.step(seconds,1/12),t);
    const {state,things,press,near,lagoon,row,act}=islandHands(page,{touch,step});
    const take=async(name,n)=>{
      await near((await things()).finds.find(f=>f.name===name),2.2);
      console.log(touch?'Touch':'Desktop',name);
      await act('Pick up '+name);
      assert.equal((await state()).finds,n);
      assert.match(await page.innerText('#shore-note'),new RegExp('^'+name+' found\\.'));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    };
    const cross=async(name,isle)=>{
      // T opens the menu on this row, and nothing moves until it is chosen.
      if(touch)await row('Go to '+name);
      else{
        await page.keyboard.press('t');await step(.3);assert.equal((await state()).here,1-isle);
        await page.keyboard.press('Enter');
      }
      await page.waitForFunction(i=>window.oceanShore.state.here===i,isle,{timeout:5000});await step(1);
    };
    await page.goto(process.argv[2]||'http://127.0.0.1:4190/ocean-refined/');
    await ready();await step(1);
    const landing='.landing[data-island="0"]';
    if(touch)await press(landing);
    else{
      assert.ok(!await page.locator(landing+' .w-btn').isVisible());
      await page.hover(landing,{timeout:4500});
      assert.ok(await page.locator(landing+' .w-btn').isVisible());
    }
    await press(landing);
    await step(1);assert.ok((await state()).land);
    if(!touch){
      const height=()=>page.evaluate(()=>oceanControls.getCamera().position.y);
      const groundLevel=await height();
      await page.keyboard.down('Space');
      await step(.32);
      assert.ok(await height()>groundLevel+.45,'Space lifts the camera off the beach');
      await step(.85);
      await page.keyboard.down('Space');
      await step(.32);
      assert.ok(Math.abs(await height()-groundLevel)<.12,'holding Space does not jump again');
      await page.keyboard.up('Space');
    }
    await take('Sun shell',1);
    if(touch)await row('Take off your gear');else await page.keyboard.press('g');
    assert.ok(!(await state()).wearing);
    await step(.2);if(touch)await row('Equipment check');else await page.keyboard.press('q');
    await press('#gear-check li:first-child label');
    assert.equal(await page.innerText('#gear-check output'),'1 of 4');
    if(touch)await press('#gear-check button');else await page.keyboard.press('Escape');
    assert.ok(!(await state()).wearing,'Optional check does not equip the kit');
    if(touch)await press('#shore-jump');else await page.keyboard.press('Space');
    await step(.24);assert.ok((await state()).jumping,'Jump after using the HUD');
    await step(1);
    await lagoon();await step(12);
    assert.ok(!(await state()).land&&!(await state()).wearing);
    assert.equal((await state()).offer,null,'nothing to dive with');
    if(!touch){
      await page.keyboard.press('Shift');
      assert.match(await page.innerText('#shore-note'),/gear on to dive/);
      await page.keyboard.press('f');
    }
    await page.evaluate(()=>document.querySelector('#dive').click());
    assert.equal(await page.evaluate(()=>window.oceanControls.startDive()),false);
    assert.equal(await page.evaluate(()=>window.oceanControls.getMode()),'surface');
    await take('Sun dial',2);
    // Cross without a tank, then recover the kit from the original island.
    await cross('North Cay',1);
    assert.ok(!(await state()).wearing);
    await cross('Palm Island',0);
    await near((await things()).gear,2);
    await act('Put on your gear');assert.ok((await state()).wearing);
    const rest=touch?['Tide shell']:['Harbour bell','Message in a bottle','Tide shell','Star dial','Sea glass'];
    for(const [n,name] of rest.entries())await take(name,n+3);
    assert.equal((await state()).here,1);
    if(!touch){
      await page.waitForFunction(()=>Boolean(window.oceanControls.getScene().getObjectByName('Lanterns')),null,{timeout:10000});
      const before=await state();
      await page.keyboard.down('w');await step(.55);await page.keyboard.up('w');
      const after=await state();
      assert.ok(Math.hypot(before.x-after.x,before.z-after.z)>.3);
      await page.keyboard.press('Escape');
    }else{
      await lagoon();await act('Dive');await step(10);
      assert.equal(await page.evaluate(()=>window.oceanControls.getMode()),'diver');
    }
    await step(.5);assert.ok(!(await state()).active);
    await page.reload();await ready();
    assert.equal((await state()).finds,touch?3:7);
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser.close();}
