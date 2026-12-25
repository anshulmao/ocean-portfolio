// PLAYWRIGHT_CHANNEL=chrome node ocean-refined/newqa/island-walk.mjs http://127.0.0.1:4190/ocean.html
import assert from 'node:assert/strict';
import {launchBrowser} from '../../tools/browser.mjs';

const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  for(const touch of [false,true]){
    const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1280,height:800},hasTouch:touch,isMobile:touch});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,250));});
    await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
    const ready=()=>page.waitForFunction(()=>window.oceanDiagnostics?.ready,null,{timeout:90000});
    // The occasional tools sit behind More, which closes on a choice.
    const act=async selector=>{
      const press=target=>touch?page.tap(target,{timeout:5000}):page.click(target,{timeout:5000});
      if(await page.evaluate(s=>{const menu=document.querySelector('#shore-menu');return Boolean(menu?.hidden&&menu.querySelector(s));},selector))await press('#shore-more');
      return press(selector);
    };
    const step=t=>page.evaluate(seconds=>window.oceanControls.step(seconds,1/12),t);
    const state=()=>page.evaluate(()=>window.oceanShore.state);
    const track=async i=>{
      await act('#shore-log');
      await act('#island-list button:nth-of-type('+i+')');
      await step(52);
    };
    const take=async n=>{
      const action=await page.innerText('#shore-context strong');
      console.log(touch?'Touch':'Desktop',action,await page.innerText('#trail'));
      assert.match(action,/^Collect /);
      if(touch)await act('#shore-action');else await page.keyboard.press('f');
      assert.equal((await state()).finds,n);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    };
    await page.goto(process.argv[2]||'http://127.0.0.1:4190/ocean-refined/');
    await ready();await step(1);
    const landing='.landing[data-island="0"]';
    // At rest the islands carry no pins; Explore the surface brings them up with their names, and one click or one
    // tap on a pin steps ashore (no hover to find the label, no second tap to confirm).
    assert.ok(!await page.locator(landing).isVisible(),'no island pin on the hero');
    await act('#explore-toggle');await step(1);
    assert.equal((await page.innerText(landing+' span')).replace(/\s*F$/,''),'Step ashore · Palm Island');
    await act(landing);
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
    await track(1);await take(1);
    if(touch)await act('#gear');else await page.keyboard.press('g');
    assert.ok(!(await state()).wearing);
    await step(.2);if(touch)await act('#check-gear');else await page.keyboard.press('q');await act('#gear-check label:first-of-type');
    assert.equal(await page.innerText('#gear-check output'),'1 of 4');
    if(touch)await act('#gear-check button');else await page.keyboard.press('Escape');
    assert.ok(!(await state()).wearing,'Optional check does not equip the kit');
    if(touch)await act('#shore-jump');else await page.keyboard.press('Space');
    await step(.24);assert.ok((await state()).jumping,'Jump after using the HUD');
    await step(1);
    await act('#surface-swim');await step(12);
    assert.ok(!(await state()).land&&!(await state()).wearing);
    assert.equal(await page.innerText('#shore-context strong'),'Dive locked · Gear ashore');
    if(touch)await act('#shore-dive');else await page.keyboard.press('Shift');
    assert.match(await page.innerText('#shore-note'),/gear to dive/);
    if(!touch)await page.keyboard.press('f');
    await page.evaluate(()=>document.querySelector('#dive').click());
    assert.equal(await page.evaluate(()=>window.oceanControls.startDive()),false);
    assert.equal(await page.evaluate(()=>window.oceanControls.getMode()),'surface');
    if(touch)await act('#surface-swim');else await page.keyboard.press('t');await step(12);assert.ok((await state()).land);
    await track(3);await take(2);
    // Cross without a tank, then recover the kit from the original island.
    await track(5);
    assert.equal((await state()).here,1);
    assert.ok(!(await state()).wearing);
    await act('#gear');await step(52);
    assert.equal(await page.getAttribute('#gear','title'),'Put on gear');
    assert.equal((await state()).here,0);
    await act('#gear');assert.ok((await state()).wearing);
    const route=touch?[5]:[2,4,5,6,7];
    for(const [n,i] of route.entries()){await track(i);await take(n+3);}
    assert.equal((await state()).here,1);
    if(!touch){
      const before=await state();
      await page.keyboard.down('w');await step(.55);await page.keyboard.up('w');
      const after=await state();
      assert.ok(Math.hypot(before.x-after.x,before.z-after.z)>.3);
      await page.keyboard.press('Escape');
    }else{
      await act('#shore-log');await act('#swim-back');await step(36);
      assert.equal(await page.innerText('#shore-context strong'),'Dive here');
      await act('#shore-dive');await step(10);
      assert.equal(await page.evaluate(()=>window.oceanControls.getMode()),'diver');
    }
    await step(.5);assert.ok(!(await state()).active);
    await page.reload();await ready();
    assert.equal((await state()).finds,touch?3:7);
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser.close();}
