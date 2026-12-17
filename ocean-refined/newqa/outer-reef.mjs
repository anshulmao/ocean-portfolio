// PLAYWRIGHT_CHANNEL=chrome node ocean-refined/newqa/outer-reef.mjs http://127.0.0.1:4190/ocean.html
import assert from 'node:assert/strict';
import {launchBrowser} from '../../tools/browser.mjs';
import {caveSection,CAVE_HALF,REGIONS} from '../reef-regions.js';

const path=[];
for(let z=-53+CAVE_HALF;z>=-53-CAVE_HALF;z-=2){
  const {x,floor,roof}=caveSection(z);
  path.push([x,floor+Math.min(4.6,roof*.45),z]);
}
assert.ok(Math.max(...path.map(p=>p[0]))-Math.min(...path.map(p=>p[0]))>14);
assert.ok(Math.min(...path.map(p=>p[1]))<path[0][1]-6);

const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  const url=process.argv[2]||'http://127.0.0.1:4190/ocean-refined/';
  const page=await browser.newPage({viewport:{width:980,height:680}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
  await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
  await page.goto(url);
  await page.waitForFunction(()=>window.oceanDiagnostics?.ready,null,{timeout:90000});
  const start=await page.evaluate(async()=>{
    const c=oceanControls;
    c.step(1);
    const started=oceanPlan.startAt('Cathedral cave');
    c.world.finish();await c.world.whenEnriched;c.step(25,1/15);
    return {started,position:c.getPlayerPosition().toArray(),regions:oceanDiagnostics.habitats.regions};
  });
  console.log('Arrival',start);
  assert.equal(start.regions,REGIONS.length);
  assert.ok(start.started&&Math.hypot(...start.position.map((v,i)=>v-[84,-32,-24][i]))<2);
  for(const route of [path,[...path].reverse()]){
    const result=await page.evaluate(points=>{
      const c=oceanControls,p=c.getPlayerPosition().clone(),q=p.clone();
      const blocked=points.findIndex((pt,i)=>i&&!c.reef.userData.collisions.segmentClear(p.fromArray(points[i-1]),q.fromArray(pt),1));
      c.guide(true);
      const ok=c.travelPath(points,null,5);
      c.step(25,1/20);c.guide(false);
      return {blocked,ok,end:c.getPlayerPosition().toArray(),remaining:c.getPlayerPosition().distanceTo(p.fromArray(points.at(-1)))};
    },route);
    console.log('Crossing',result);
    assert.equal(result.blocked,-1);assert.ok(result.ok&&result.remaining<2);
  }
  await page.waitForFunction(()=>oceanExpedition.findsReady,null,{timeout:45000});
  const found=await page.evaluate(()=>{
    const c=oceanControls,e=oceanExpedition,failed=[];
    for(const {name,x,y,z} of e.locations){
      c.place([x,y+1,z+1],[x,y,z]);c.step(.6,1/20);
      if(!e.collect()||e.collect())failed.push(name);
    }
    return {failed,score:e.score,logged:oceanDiveLog.current.keepsakes.length,stored:JSON.parse(sessionStorage.getItem('reef-keepsakes'))?.length};
  });
  console.log('Keepsakes',found);
  assert.deepEqual(found,{failed:[],score:1100,logged:11,stored:11});
  const ascent=await page.evaluate(point=>{
    const c=oceanControls;
    c.place(point);c.step(.5);
    const ok=c.surface();
    c.step(65,1/15);
    return {ok,mode:c.getMode(),position:c.getPlayerPosition().toArray()};
  },path[6]);
  console.log('Bend to surface',ascent);
  assert.ok(ascent.ok&&ascent.mode==='surface');
  await page.evaluate(()=>oceanDiveSummary.open());
  await page.locator('.ds .reef-collection summary').filter({hasText:'View all finds'}).click();
  await page.locator('.ds .shore-log summary').click();
  assert.equal(await page.locator('.ds .shore-log li').count(),7);
  assert.equal(await page.locator('.ds .reef-collection li[data-earned="true"]').count(),11);
  await page.close();

  // Touching the deep link must leave settings and the finds list tappable.
  const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  phone.on('pageerror',e=>errors.push(e.message));
  await phone.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
  await phone.goto(url+'#cave');
  await phone.waitForFunction(()=>window.oceanDiagnostics?.ready,null,{timeout:90000});
  await phone.evaluate(()=>oceanControls.step(1));
  await phone.locator('.dive-prompt [data-go]').tap();
  await phone.evaluate(async()=>{
    const c=oceanControls;
    c.world.finish();await c.world.whenEnriched;c.step(22,1/15);
  });
  await phone.waitForFunction(()=>oceanExpedition.findsReady,null,{timeout:45000});
  assert.equal(await phone.evaluate(()=>document.pointerLockElement?.id||''),'');
  await phone.evaluate(()=>{
    const c=oceanControls,{x,y,z}=oceanExpedition.locations.find(f=>f.name==='Moon pearl');
    c.place([x,y+1,z+1],[x,y,z]);c.step(.7);
  });
  await phone.getByRole('button',{name:/Collect.*Moon pearl/i}).tap();
  await phone.locator('#menu-toggle').tap();
  await phone.locator('[data-quick="finds-settings"]').tap();
  await phone.getByText(/tap Collect\./).first().waitFor();
  const track=phone.locator('[data-track-find=lantern]').filter({visible:true}).first();
  await track.tap();
  assert.equal(await track.getAttribute('aria-pressed'),'true');
  await phone.reload();
  await phone.waitForFunction(()=>window.oceanExpedition?.inventory.length===1,null,{timeout:45000});
  assert.equal(await phone.evaluate(()=>oceanExpedition.inventory[0].name),'Moon pearl');
  console.log('Touch entry, collection, inventory and reload passed');
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
