// Run against a local source or built site, for example
// PLAYWRIGHT_CHANNEL=chrome node ocean-refined/newqa/wildlife.mjs http://127.0.0.1:4190/ocean-refined/
import assert from 'node:assert/strict';
import {launchBrowser} from '../../tools/browser.mjs';

const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  for(const phone of [false,true]){
    const page=await browser.newPage({
      viewport:phone?{width:390,height:844}:{width:1160,height:700},isMobile:phone,hasTouch:phone
    });
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
    // Step the simulation deterministically even on a software GPU.
    await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
    await page.goto(process.argv[2]||'http://127.0.0.1:4190/ocean-refined/');
    await page.waitForFunction(()=>window.oceanDiagnostics?.ready,null,{timeout:90000});
    assert.equal(await page.evaluate(()=>oceanControls.bloom()),false);
    await page.evaluate(async()=>{
      const c=oceanControls;
      c.time.lock(true);c.weather.set('clear');c.step(1);
      c.startDive({capture:false});c.world.finish();await c.world.whenEnriched;
      c.step(8,1/20);c.step(.5);
    });
    console.log(phone?'Touch':'Keyboard','dive ready');
    const initial=await page.evaluate(()=>oceanDiveLog.current.seen);
    assert.ok(initial.silversides,'fish at the entry');
    assert.ok(!initial['sea-nettle']&&!initial['comb-jelly'],'clear descent');
    await page.evaluate(()=>{
      const c=oceanControls;
      c.place([-79,-35,-72],[-79,-35,-79]);c.step(2);c.recull();c.render();
    });
    const button=page.locator(phone?'.touch-actions .bloom':'.dive-tools .bloom');
    if(phone)await page.locator('.touch-more').tap();
    assert.ok(await button.isVisible(),'bloom is available');
    if(phone)await button.tap();else await page.keyboard.press('b');
    assert.equal(await page.evaluate(()=>oceanControls.bloom()),false,'cooldown');
    await page.evaluate(()=>oceanControls.step(3,1/30));
    await page.evaluate(()=>{
      const c=oceanControls;
      // Aim at the western pair. The central third jelly only appears at full detail.
      c.place([-87.4,-45.6,-79],[-87.4,-45.6,-86.3]);c.step(3);c.recull();c.render();
    });
    const record=await page.evaluate(()=>oceanDiveLog.current);
    assert.equal(record.blooms,1);
    assert.ok(record.responses['sea-nettle']>0);
    assert.ok(record.seen['comb-jelly'] && record.seen.silversides);
    assert.equal(record.seen['sea-nettle'].place,'Ember vents');
    await page.evaluate(()=>oceanExpedition.takePhoto());
    await page.waitForFunction(()=>oceanDiveLog.photos.length===1);
    assert.ok(await page.evaluate(()=>oceanDiveLog.photos[0].species),'named wildlife photograph');
    await page.evaluate(()=>{
      const c=oceanControls;
      c.place([-12,-45,-73],[-13,-48,-79]);c.step(3);c.recull();c.render();
    });
    assert.ok(await page.evaluate(()=>oceanDiveLog.current.seen['sea-pen']),'deep garden');
    assert.equal(await page.evaluate(()=>oceanControls.bloom()),true,'recharged');
    await page.evaluate(()=>{
      const c=oceanControls;
      c.step(2);c.surface({instant:true});c.step(.3);
      oceanDiveSummary.open();
    });
    assert.ok(await page.locator('dialog.ds[open]').isVisible());
    console.log('Checking the field guide');
    await page.locator('.ds-grid [data-id="sea-nettle"]').click();
    assert.match(await page.locator('.ds-detail').innerText(),/responded to your light pulse/i);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await page.evaluate(async()=>{
      const images=[...document.querySelectorAll('.ds-grid img')];
      for(const img of images)img.loading='eager';
      await Promise.all(images.map(img=>img.decode()));
      return images.every(img=>img.naturalWidth>0);
    }));
    assert.deepEqual(errors,[]);
    console.log(phone?'Touch':'Keyboard','wildlife, photograph, cooldown and dive log passed');
    await page.close();
  }
} finally {await browser.close();}
