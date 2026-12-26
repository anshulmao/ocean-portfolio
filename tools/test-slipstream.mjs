// Run against npm run dev, or pass the production build's /ocean.html URL.
// The real dive advances between inputs even on a slow software WebGL renderer.
import assert from 'node:assert/strict';
import { launchBrowser } from './browser.mjs';

const url = process.argv[2] || 'http://127.0.0.1:4190/ocean-refined/';
const browser = await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  for (const touch of [false,true]) {
    const label = touch ? 'touch' : 'keys';
    const page = await browser.newPage({
      viewport:touch ? {width:390,height:844} : {width:1280,height:800},
      isMobile:touch, hasTouch:touch, reducedMotion:'no-preference'
    });
    const errors = [];
    page.on('pageerror',e=>{console.error(e.message);errors.push(e.message);});
    page.on('console',e=>{if (e.type()==='error') {console.error(e.text());errors.push(e.text());}});
    // Hold the natural RAF clock so oceanControls.step can move this real scene deterministically.
    await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
    await page.goto(url);
    await page.waitForFunction(()=>window.oceanDiagnostics?.ready || window.oceanDiagnostics?.error,null,{polling:200,timeout:120000});
    assert.equal(await page.evaluate(()=>oceanDiagnostics.error),null);
    const step = seconds=>page.evaluate(t=>oceanControls.step(t,1/20),seconds);
    const phase = ()=>page.evaluate(()=>oceanDiagnostics.slipstream?.phase ?? 'idle');
    const count = ()=>page.evaluate(()=>oceanControls.getScene().children.filter(o=>o.name==='Slipstream').length);
    const capture = async name=>{
      if (process.env.SLIPSTREAM_CAPTURE) await page.screenshot({path:process.env.SLIPSTREAM_CAPTURE+label+'-'+name+'.png'});
    };
    assert.match(await page.locator('.key-reference').innerText(),/swim through the ring/i);
    assert.equal(await page.evaluate(()=>oceanControls.bloom()),false);
    await page.evaluate(async()=>{
      oceanControls.startDive({capture:false});
      oceanControls.world.finish();
      await oceanControls.world.whenEnriched;
    });
    await step(8);
    const button = page.locator(touch?'.touch-actions .bloom':'.dive-tools .bloom');
    // On touch the pulse waits in the tray, which closes again after each one.
    const pulse = async ()=>{
      if (!touch) return page.keyboard.press('b');
      await page.locator('.touch-more').tap();
      await button.tap();
      assert.equal(await button.isVisible(),false,'the tray closes after a pulse');
    };
    if (!touch) assert.ok(await button.isVisible());
    await pulse();
    await step(.85);
    await capture('ring');
    assert.equal(await phase(),'ring');
    assert.equal(await count(),1);
    assert.match(await page.locator('.expedition-notice').innerText(),/swim through/i);
    assert.equal(await page.evaluate(()=>oceanControls.bloom()),false,'cannot skip pulse cooldown');
    const session = touch && await page.context().newCDPSession(page);
    if (touch) {
      const box = await page.locator('.touch-stick').boundingBox();
      const x = box.x+box.width/2, y = box.y+box.height/2;
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-58}]});
    } else await page.keyboard.down('w');
    await step(2.2);
    assert.equal(await phase(),'manta');
    await step(1.9);
    assert.doesNotMatch(await page.locator('.expedition-notice').innerText(),/swim through/i);
    await capture('manta');
    if (touch) await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.keyboard.up('w');
    await step(1.45);
    await capture('glide');
    await pulse();
    await step(1.2);
    assert.equal(await phase(),'manta','another pulse does not interrupt the glide');
    assert.equal(await count(),1);
    assert.equal(await page.evaluate(()=>oceanDiveLog.current.blooms),2);
    await step(5);
    assert.equal(await count(),0);
    await pulse();
    assert.equal(await phase(),'ring');
    await step(7.5);
    assert.equal(await phase(),'idle','an untouched ring dissipates');
    await pulse();
    assert.equal(await phase(),'ring');
    await page.evaluate(()=>oceanControls.surface({instant:true}));
    assert.equal(await count(),0,'surfacing removes the effect');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(()=>oceanControls.startDive({capture:false}));
    await step(8);
    await pulse();
    await step(.3);
    assert.equal(await count(),0,'no ring when motion is reduced');
    assert.equal(await page.evaluate(()=>oceanDiagnostics.error),null);
    assert.deepEqual(errors,[]);
    console.log('PASS',label,'ring, crossing, pulse/repeat, expiry, ascent and reduced motion');
    await page.close();
  }
} finally { await browser.close(); }
