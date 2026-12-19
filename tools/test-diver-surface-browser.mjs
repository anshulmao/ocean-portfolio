import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import sharp from 'sharp';
import {launchBrowser} from './browser.mjs';

const root=path.resolve('dist');
const output=path.resolve(process.env.DIVER_TEST_CAPTURE || '.ci-reports/diver-surface');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{
  const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root + path.sep))return res.writeHead(403).end();
  try{res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(await fs.readFile(file));}
  catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const host='http://127.0.0.1:'+server.address().port;
let browser;
try {
  browser=await launchBrowser({chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  await fs.mkdir(output,{recursive:true});
  const page=await browser.newPage({viewport:{width:1200,height:750},deviceScaleFactor:1});
  await page.route('**/*',r => r.request().url().startsWith(host)?r.continue():r.abort());
  const shaderErrors=[];
  page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))shaderErrors.push(m.text());});
  await page.goto(host+'/ocean.html');
  await page.waitForFunction(()=>window.oceanDiagnostics?.ready && window.oceanProfile,null,{timeout:95000});
  await page.evaluate(()=>{oceanControls.weather.set('clear');oceanControls.time.lock(true);});
  const result={};
  for (const mode of ['day','dawn','night']) {
    const sample=await page.evaluate(mode=>{
      const c=oceanControls;
      document.querySelector('#'+mode).click();
      c.tick(performance.now());c.step(5.25,.1);
      const root=c.viewer.layers().diver;
      let color;
      root.traverse(node=>{for(const m of [].concat(node.material||[]))color ??= m.userData.lookUniforms?.uLookCharacterFill?.value;});
      if(!color)throw Error('The diver has no local fill uniform');
      const normal=color.clone(), canvas=c.getRenderer().domElement;
      const take=()=>{c.render();return canvas.toDataURL('image/png').split(',')[1];};
      const on=take();
      color.setRGB(0,0,0);
      const off=take();
      color.copy(normal);c.render();
      return {on,off,fill:oceanDiagnostics.diverSurfaceFill,center:oceanProfile.screenPoint(.82),render:[canvas.width,canvas.height]};
    },mode);
    const image=Buffer.from(sample.on,'base64'), baseline=Buffer.from(sample.off,'base64');
    await Promise.all([[mode,image],[mode+'-no-fill',baseline]].map(([n,d])=>fs.writeFile(path.join(output,n+'.png'),d)));
    const [patched,unfilled]=await Promise.all([image,baseline].map(x=>sharp(x).removeAlpha().raw().toBuffer()));
    const [w,h]=sample.render;
    const [cx,cy]=[sample.center[0]*w/1200,sample.center[1]*h/750];
    let changed=0,outside=0,lift=0;
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=3){
      const delta=((patched[i]-unfilled[i])*.2126+(patched[i+1]-unfilled[i+1])*.7152+(patched[i+2]-unfilled[i+2])*.0722);
      if(Math.abs(delta)<4)continue;
      if(Math.abs(x-cx)>w*.15||Math.abs(y-cy)>h*.23)outside++;
      else {changed++;lift+=delta;}
    }
    assert.ok(changed > 80 && lift/changed > 4, mode+' actual diver pixels lifted');
    assert.ok(outside <= 10, mode+' does not lift surroundings');
    result[mode]={fill:sample.fill,characterPixels:changed,meanLumaLift:lift/changed,outsidePixels:outside};
  }
  assert.ok(result.dawn.fill>result.day.fill,'backlight receives the stronger face fill');
  // Clear the overlaid introduction like the existing free-look interaction test;
  // it can otherwise receive the pointer instead of the renderer canvas.
  await page.mouse.move(28,700); // Refresh the real activity clock before recapturing.
  await page.evaluate(()=>{
    oceanControls.settings.pointerLock=false;
    oceanControls.recapture();
    oceanControls.step(1,.05);
  });
  await page.waitForFunction(()=>document.body.dataset.exploring==='true');
  const before=await page.evaluate(() => {
    let rim=0;
    oceanControls.viewer.layers().diver.traverse(o=>{for(const m of [].concat(o.material||[]))rim=Math.max(rim,m.userData.lookUniforms?.uLookRim.value||0);});
    return rim;
  });
  for (const share of [.9,.84,.97,.76]) {
    const pos=await page.evaluate((a)=>oceanProfile.screenPoint(a),share);
    await page.mouse.move(...pos);
    if (await page.evaluate(()=>{
      oceanControls.step(.2,.04);
      return oceanProfile.diagnostics.hovered;
    })) break;
  }
  assert.ok(await page.evaluate(()=>oceanProfile.diagnostics.hovered), 'the real pointer hits the diver in night free look');
  await page.evaluate(()=>oceanControls.step(.75,.05));
  const after=await page.evaluate(()=>{
    let rim=0;
    oceanControls.viewer.layers().diver.traverse(o=>{for(const m of [].concat(o.material||[]))rim=Math.max(rim,m.userData.lookUniforms?.uLookRim.value||0);});
    return rim;
  });
  assert.ok(after>before+.6,'hover is brighter than the always-on fill');
  await page.screenshot({path:path.join(output,'night-hover.png')});
  assert.deepEqual(shaderErrors,[]);
  console.log(JSON.stringify({screens:result, hover:{before,after}, shaderErrors},null,2));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
