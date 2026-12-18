// Built-site regression for first attempt, persisted returning visit, replay,
// keyboard controls, and the reduced-motion travel path. All data stays local.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launchBrowser} from './browser.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist'), out = path.join(root,'.taste-skill/guided-return');
await fs.mkdir(out,{recursive:true});
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.glb':'model/gltf-binary','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
const server = http.createServer(async (req,res) => {
  const pathname = decodeURIComponent(new URL(req.url,'http://local').pathname);
  let file = path.resolve(dist,'.'+pathname);
  if(!file.startsWith(dist+path.sep) && file!==dist) {res.writeHead(403).end();return;}
  try {if((await fs.stat(file)).isDirectory())file=path.join(file,'index.html');res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(await fs.readFile(file));}
  catch {res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base = `http://127.0.0.1:${server.address().port}/ocean.html`;
let browser;
try {
  browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
  for(const profile of [
    {name:'desktop',viewport:{width:1440,height:900},reducedMotion:'no-preference'},
    {name:'phone',viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'no-preference'},
    {name:'phone-reduced',viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'},
  ]) {
    const {name,...options}=profile,context=await browser.newContext(options),page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    // Keep the regression offline from third-party telemetry.
    await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin ? route.continue() : route.abort());
    // The same world loop runs at fixed steps where cloud software WebGL is slow.
    const step=async seconds=>page.evaluate(t=>window.oceanControls.step(t),seconds);
    const stage=async expected=>page.waitForFunction(want=>{
      if(window.oceanTour.status!==want)window.oceanControls.step(.24);
      return window.oceanTour.status===want;
    },expected,{timeout:60000});
    const press=async locator=>options.hasTouch ? locator.tap() : locator.click();
    const start=async()=>{
      await page.waitForFunction(()=>window.oceanDiagnostics?.ready && window.oceanTour,null,{timeout:60000});
      if(await page.locator('#surface-choices').isVisible())await press(page.locator('#surface-choices'));
      await press(page.getByRole('button',{name:/Guided Dive/}));
      await stage('intro');await step(4);
      await page.locator('.tour-card[data-show="true"]').waitFor({timeout:60000});
    };
    try {
      // Exercise the effective in-page choice in both motion modes.
      await page.goto(base + (profile.reducedMotion==='reduce' ? '?motion=reduced' : '?motion=full'));await start();
      const primer=page.locator(name==='desktop' ? '.tour-keys' : '.tour-teach');
      if(profile.reducedMotion==='reduce') {
        assert.equal(await page.evaluate(()=>localStorage.getItem('ocean-guided-controls-attempted-v1')),null,'a stops-only visit does not attempt the controls');
        assert.equal(await primer.isVisible(),false);
        assert.equal(await page.getByRole('button',{name:'Try the controls again'}).isVisible(),false);
        await press(page.getByRole('button',{name:'Start', exact:true}));
        await stage('dwell');
        assert.equal(await page.evaluate(()=>window.oceanDiagnostics.tour.sight),null);
        assert.deepEqual(errors,[]);
        console.log('PASS phone-reduced: no movement tutorial or fly-bys, no stale attempt');
        continue;
      }
      await primer.waitFor({state:'visible'});
      assert.equal(await page.evaluate(()=>localStorage.getItem('ocean-guided-controls-attempted-v1')),'1');
      await page.screenshot({path:path.join(out,`${name}-first.png`)});
      await page.reload();
      await page.waitForFunction(()=>window.oceanTour);
      assert.equal(await page.evaluate(()=>window.oceanTour.status),'off','a returning page never starts a tour itself');
      await start();
      assert.equal(await page.locator('.tour-title').textContent(),'Welcome back to the reef');
      assert.equal(await page.locator('.tour-keys').isVisible(),false);
      assert.equal(await page.locator('.tour-teach').isVisible(),false);
      await page.screenshot({path:path.join(out,`${name}-return.png`)});
      const replay=page.getByRole('button',{name:'Try the controls again'});
      if(!await replay.isVisible()) await press(page.locator('.tour-head'));
      await press(replay);
      await primer.waitFor({state:'visible'});
      if(name!=='desktop') {
        assert.match(await primer.textContent(),/Swim with the stick/i);
      } else {
        await page.keyboard.press('n');
        await stage('travel');
        await page.keyboard.press('p');
        assert.equal(await page.evaluate(()=>window.oceanDiagnostics.tour.paused),true);
        await page.keyboard.press('p');
        assert.equal(await page.evaluate(()=>window.oceanDiagnostics.tour.paused),false);
        await page.waitForFunction(()=>{
          if(window.oceanDiagnostics.tour.sight!=='scooter')window.oceanControls.step(.22);
          return window.oceanDiagnostics.tour.sight==='scooter';
        },null,{timeout:45000});
        await page.waitForFunction(()=>{
          const caption=document.querySelector('.tour-caption[data-show="true"]');
          return caption && Number(getComputedStyle(caption).opacity)>.95;
        },null,{timeout:12000});
        await page.screenshot({path:path.join(out,`${name}-caption.png`)});
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no page overflow');
      assert.deepEqual(errors,[]);
      console.log(`PASS ${name}: interrupted attempt, persisted reload, explicit start, replay, keyboard and motion`);
    } finally {await context.close();}
  }
} finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
