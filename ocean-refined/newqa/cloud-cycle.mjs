// PLAYWRIGHT_CHANNEL=chrome node ocean-refined/newqa/cloud-cycle.mjs http://127.0.0.1:4190/ocean.html
import assert from 'node:assert/strict';
import { launchBrowser } from '../../tools/browser.mjs';

const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:960,height:640}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true}));
  await page.goto(process.argv[2]||'http://127.0.0.1:4190/ocean-refined/');
  await page.waitForFunction(()=>window.oceanDiagnostics?.ready,null,{timeout:90000});
  const states=await page.evaluate(()=>{
    const controls=window.oceanControls, range=document.querySelector('#time-slider');
    controls.time.lock();controls.weather.set('clear');
    controls.step(6,.1);
    let u;
    controls.getScene().traverse(({material})=>{if(material?.uniforms?.uCloudShift)u=material.uniforms;});
    const frame=()=>({
      clouds:u.uCloudShift.value.toArray(),bank:u.uCloudClimate.value.toArray(),
      water:u.uSeaTime.value,position:u.uCloudOffset.value.toArray()
    });
    const seek=minutes=>{
      range.value=minutes;
      range.dispatchEvent(new Event('input',{bubbles:true}));
      controls.step(.05,.05);
      return frame();
    };
    const morning=seek(480),midday=seek(720),back=seek(480);
    document.querySelector('#dusk').click();
    controls.step(1,.1);
    const preset=frame();
    controls.step(6,.1);
    const locked=frame();
    controls.step(1,.1);
    return {morning,midday,back,preset,locked,later:frame()};
  });
  const {morning,midday,back,preset,locked,later}=states;
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  assert.ok(distance(midday.position,morning.position)>500,'Four hours should sweep clouds across the sky');
  assert.ok(distance(midday.bank,morning.bank)>.001,'The broad coverage field travels too');
  assert.ok(distance(midday.clouds.slice(2),morning.clouds.slice(2))>.001,'High cirrus advances');
  assert.ok(distance(midday.clouds.slice(0,2),morning.clouds.slice(0,2))>.01,'Cumulus advances');
  assert.ok(Math.abs(midday.water-morning.water)<.1,'The ocean did not fast-forward');
  assert.ok(distance(morning.clouds,back.clouds)<1e-6,'Reverse scrubbing retraces both cloud layers');
  assert.ok(distance(back.position,preset.position)>500,'Preset transition advances the sky');
  assert.ok(distance(locked.position,later.position)>1,'Locking the sun still permits wind');
  assert.deepEqual(errors,[]);
  console.log('Clouds: slider forward / reverse, preset, coverage, time lock, independent ocean clock');
} finally { await browser.close(); }
