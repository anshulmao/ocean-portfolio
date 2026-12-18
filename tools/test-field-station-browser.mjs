import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {launchBrowser} from './browser.mjs';

const root=path.resolve('dist'), mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{
  const pathname = new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,'.'+decodeURIComponent(pathname.endsWith('/') ? pathname + 'index.html' : pathname));
  if(!file.startsWith(root+path.sep))return res.writeHead(404).end();
  try { const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(bytes); }
  catch { res.writeHead(404).end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try {
  for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
    const touch=viewport.width<1000, errors=[];
    const page=await browser.newPage({viewport, hasTouch:touch, isMobile:touch, reducedMotion:touch?'reduce':'no-preference'});
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin+'/ocean.html');
    await page.waitForFunction(()=>window.oceanDiagnostics?.ready,null,{timeout:90000});
    assert.equal(await page.locator('#field-station-dialog').evaluate(el=>el.open),false);
    assert.equal(await page.evaluate(()=>window.oceanLandmarks.openSite('field-station')),false,'the guide-style API must not open the Field Station');
    await page.evaluate(()=>window.oceanControls.startDive({capture:false}));
    await page.waitForFunction(()=>oceanDiagnostics?.landmarksReady&&oceanControls.getMode()==='diver'&&!oceanControls.getTransition(),null,{timeout:120000});
    const layout=await page.evaluate(()=>{
      const station=oceanControls.models.landmarks.find(item=>item.id==='field-station'), view=oceanControls.getScene().getObjectByName('Field Station');
      let drawCalls=0,triangles=0;
      view.traverse(mesh=>{if(mesh.isMesh){drawCalls++;triangles+=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3;}});
      return {position:station.position,approach:station.interactionPosition,drawCalls,triangles};
    });
    assert.equal(layout.drawCalls,4);
    assert.ok(layout.triangles<3500);
    // Place the QA diver just outside the interaction radius, then follow the real map control the remaining distance.
    await page.evaluate(({position,approach})=>oceanControls.place([approach[0]+7,approach[1]+2,approach[2]],position),layout);
    await page.locator('#map-expand').click();
    const marker=page.locator('#map-legend [data-destination="field-station"]');
    await marker.waitFor({state:'visible'});
    await marker.click();
    await page.waitForFunction(()=>oceanDiagnostics.nearbyLandmark==='field-station'&&!oceanControls.nav.travelling,null,{timeout:35000});
    const rovPosition=()=>page.evaluate(()=>oceanControls.getScene().getObjectByName('Field Station inspection ROV').position.toArray());
    if(!touch){
      const still=await rovPosition(); await page.waitForTimeout(500);
      assert.notDeepEqual(await rovPosition(),still,'the desktop ROV hovers in full motion');
      await page.evaluate(()=>document.querySelector('#motion').click());
      await page.waitForFunction(()=>oceanDiagnostics.reducedMotion);
    }
    const before=await rovPosition(); await page.waitForTimeout(450);
    assert.deepEqual(await rovPosition(),before,'reduced motion holds the inspection ROV still');
    const prompt=page.getByRole('button',{name:/Open Field Station/});
    if(touch) await prompt.tap();
    else await page.keyboard.press('f');
    const panel=page.getByRole('dialog',{name:'Field Station'});
    await panel.waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Close Field Station');
    assert.equal(await page.evaluate(()=>oceanControls.nav.suspended),true);
    const bounds=await panel.boundingBox();
    assert.ok(bounds.width<=viewport.width&&bounds.height<=viewport.height,'station sheet does not fit');
    await panel.getByText('Sage',{exact:true}).click();
    await panel.getByRole('link',{name:/Read the Sage note/}).waitFor();
    if(touch) await panel.getByRole('button',{name:'Close Field Station'}).tap(); else await page.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
    await page.waitForFunction(()=>!oceanControls.nav.suspended);
    await page.waitForFunction(()=>oceanDiagnostics.nearbyLandmark==='field-station');
    if(touch) await prompt.tap(); else await page.keyboard.press('f');
    await panel.getByRole('link',{name:/View all Field Notes/}).click();
    await page.getByRole('heading',{name:'Field Notes',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log(`PASS ${viewport.width}px: map approach, 4 batches / ${layout.triangles} triangles, static ROV, opt-in sheet, close, writing route`);
    await page.close();
  }
} finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
