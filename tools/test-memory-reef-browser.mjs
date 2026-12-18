import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {launchBrowser} from './browser.mjs';

const root=path.resolve('dist'), mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{
  const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://local').pathname));
  if(!file.startsWith(root+path.sep))return res.writeHead(404).end();
  try { const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(bytes); }
  catch { res.writeHead(404).end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try{
  for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
    const page=await browser.newPage({viewport,reducedMotion:'reduce',acceptDownloads:true}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin+'/ocean.html');
    const ready=()=>page.waitForFunction(()=>window.oceanDiagnostics?.ready&&window.oceanDiveSummary?.open,null,{timeout:90000});
    await ready();
    await page.evaluate(()=>{
      const now=Date.now();
      for(let number=1;number<=4;number++){
        dispatchEvent(new CustomEvent('oceandivelog',{detail:{number,started:now-30000,ended:now,time:30,maxDepth:10,averageDepth:5,profile:[[0,0],[5,10],[10,7],[30,0]],track:[[1,2],[3,5],[8,9]],sites:{},features:{},seen:{},responses:{},blooms:0,photos:[],keepsakes:[],found:[],safetyStop:false}}));
      }
      if(!window.oceanDiveSummary.open())throw Error('could not open the summary');
    });
    assert.equal(await page.locator('.memory canvas').count(),0,'optional panel does not render prematurely');
    await page.locator('.memory-reef-panel > summary').click();
    await page.locator('.memory canvas').waitFor();
    assert.equal(await page.locator('.memory-time button').textContent(),'Replay','reduced motion does not auto-play');
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('.memory-save').click()]);
    assert.equal(download.suggestedFilename(),'memory-reef-dive-04.png');
    const history=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('memory-reef-v1')));
    assert.deepEqual(history.map(x=>x.number),[4,3,2]);
    assert.deepEqual(Object.keys(history[0]).sort(),['depth','distance','genes','number','seed','sightings']);
    await page.locator('.memory-visit').click();
    await page.waitForFunction(()=>window.oceanDiagnostics.diveTarget==='memory-reef');
    assert.equal(await page.locator('#dive-summary').evaluate(el=>el.open),false);
    await page.reload();await ready();
    assert.equal(await page.evaluate(()=>window.oceanPlan.open()),true);
    await page.getByRole('button',{name:/visit the memory reef/i}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS '+viewport.width+'px optional fan, print, bounded tab state, dive route and reload');
    await page.close();
  }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
