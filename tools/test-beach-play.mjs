// Source or built-site real UI regression: node tools/test-beach-play.mjs URL
import assert from 'node:assert/strict';
import {launchBrowser} from './browser.mjs';
const browser=await launchBrowser({chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce',hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}));
 const step=t=>page.evaluate(t=>window.oceanControls.step(t,1/30),t);
 const state=()=>page.evaluate(()=>window.oceanShore.state);
 const fit=async selector=>{
  const bad=await page.locator(selector+' button').evaluateAll(nodes=>nodes.filter(n=>{const r=n.getBoundingClientRect();if(!r.height)return false;return r.width<44||r.height<44||r.left<0||r.right>innerWidth+.5||r.top<0||r.bottom>innerHeight+.5||!n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}).map(n=>n.id||n.textContent));
  assert.deepEqual(bad,[],`${selector} ${JSON.stringify(page.viewportSize())}`);
 };
 await page.goto(process.argv[2]||'http://127.0.0.1:4204/ocean-refined/');
 await page.waitForFunction(()=>window.oceanDiagnostics?.ready&&window.oceanShore,null,{timeout:90000});
 await page.click('#visit-shore');await page.click('[data-visit="0"]');await step(1);
 await page.keyboard.press('v');await step(24);
 assert.ok((await state()).volleyball.active);
 assert.ok(await page.locator('#beach-match').isVisible());
 const before=(await state()).volleyball;
 await page.keyboard.down('a');await step(.4);await page.keyboard.up('a');
 assert.ok((await state()).volleyball.player.x<before.player.x);
 await page.keyboard.press('Space');await step(2.5);
 assert.equal((await state()).volleyball.phase,'play');assert.ok((await state()).volleyball.hit>0,'monkey returns a real serve');
 await page.keyboard.press('Space');await step(.15);assert.ok((await state()).volleyball.player.y>0,'jump keyboard input');
 await page.click('#volley-pause');const freeze=(await state()).volleyball.ball;await step(3);assert.deepEqual((await state()).volleyball.ball,freeze);
 await page.click('#volley-pause');await step(15);assert.ok((await state()).volleyball.score.some(n=>n>0),'rally reaches a scored point');
 await page.click('#volley-restart');assert.deepEqual((await state()).volleyball.score,[0,0]);
 for(const [width,height] of [[1280,800],[768,1024],[390,844],[320,568],[844,390],[1024,768]]){
   await page.setViewportSize({width,height});await step(.1);await fit('#beach-match');
   if(process.env.ISLAND_CAPTURE)await page.screenshot({path:process.env.ISLAND_CAPTURE+'-volley-'+width+'.png'});
 }
 await page.setViewportSize({width:390,height:844});await step(.1);
 const touch=await page.context().newCDPSession(page),r=await page.locator('[data-volley-move="1"]').boundingBox();
 const x=(await state()).volleyball.player.x;
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x+20,y:r.y+20}]});await step(.5);
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 assert.ok((await state()).volleyball.player.x>x,'real touch hold moves player');
 await page.locator('#volley-jump').tap();await step(.1);assert.equal((await state()).volleyball.phase,'play');
 await page.locator('#volley-exit').tap();await step(.1);
 assert.ok(!(await state()).volleyball.active);await fit('#island-walk');
 await page.click('#shore-camp');await step(30);assert.ok((await state()).placing);
 for(let i=0;i<14;i++)await page.click('[data-nudge="0,-1"]');
 assert.ok(!(await state()).campValid);await page.click('#camp-auto');assert.ok((await state()).campValid);assert.ok(!(await state()).pitched,'auto-find previews, does not place');
 for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024],[1280,800]]){await page.setViewportSize({width,height});await step(.1);await fit('#island-walk');}
 const heading=(await state()).campHeading;
 await page.mouse.click(600,350);assert.notEqual((await state()).campHeading,heading);
 await page.mouse.click(600,350,{button:'right'});assert.equal((await state()).campHeading,heading);
 await page.keyboard.press('f');await step(.1);assert.ok((await state()).camping);
 await page.click('#camp-fire');await page.click('#camp-walk');await step(1);
 assert.ok((await state()).lit,'leaving interaction preserves lit state');
 assert.ok((await state()).fireVisible,'visible flame meshes survive leaving interaction');
 await page.keyboard.down('w');await step(1);await page.keyboard.up('w');
 await page.click('#shore-camp');await step(8);assert.ok((await state()).lit);
 if(process.env.ISLAND_CAPTURE)await page.screenshot({path:process.env.ISLAND_CAPTURE+'-camp.png'});
 await page.click('#leave-shore');await step(.1);
 await page.click('#visit-shore');await page.click('[data-visit="0"]');await step(.2);await page.click('#shore-camp');await step(16);
 assert.ok((await state()).lit,'returning from surface preserves lit fire');
 assert.ok((await state()).fireVisible,'flames rendered after surface return');
 await page.click('#camp-fire');assert.ok(!(await state()).lit,'explicit extinguish works');await page.click('#camp-fire');
 await page.click('#camp-pack');assert.ok(!(await state()).lit&&!(await state()).pitched,'packing clears state');
 assert.deepEqual(errors,[]);console.log('PASS: keyboard/touch gameplay, scoring/restart/pause/exit; six layouts; whole-footprint auto-find; mouse rotation; fire walk-away/surface-return/extinguish/pack');
}finally{await browser.close();}
