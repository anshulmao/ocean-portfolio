// PLAYWRIGHT_CHANNEL=chrome node ocean-refined/newqa/sky-depth.mjs http://127.0.0.1:4190/ocean.html
import assert from 'node:assert/strict';
import {launchBrowser} from '../../tools/browser.mjs';

const browser=await launchBrowser({args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:960,height:640}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.addInitScript(()=>Object.defineProperty(document,'hidden',{get:()=>true}));
  await page.goto(process.argv[2]||'http://127.0.0.1:4190/ocean-refined/');
  await page.waitForFunction(()=>window.oceanDiagnostics?.ready,null,{timeout:90000});
  const result=await page.evaluate(()=>{
    const controls=window.oceanControls;
    controls.time.lock();controls.weather.set('clear');
    document.querySelector('#night').click();
    controls.step(9,.1);
    const sky=controls.getScene().getObjectByName('Moving celestial sphere');
    let stars;
    sky.traverse(object=>{if(object.isPoints)stars=object;});
    const uniforms=stars.material.uniforms,bank=uniforms.uCloudBank.value;
    const comet=uniforms.uComet.value.w;
    const camera=controls.getCamera(),target=camera.position.clone();
    camera.lookAt(target.add(target.clone().set(0,.24,1)));
    camera.updateMatrixWorld();
    // This strip is entirely within the cumulus layer. Compare the star
    // contribution with identical camera, time, geometry and weather.
    const gl=controls.getRenderer().getContext();
    const width=Math.floor(gl.drawingBufferWidth*.65),height=Math.floor(gl.drawingBufferHeight*.09);
    const image=enabled=>{
      stars.visible=enabled;controls.render();
      const data=new Uint8Array(width*height*4);
      gl.readPixels((gl.drawingBufferWidth-width)>>1,(gl.drawingBufferHeight-height)>>1,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
      return data;
    };
    const contribution=opacity=>{
      bank.image.data.fill(opacity);bank.needsUpdate=true;
      const off=image(false),on=image(true);
      let pixels=0;
      for(let i=0;i<off.length;i+=4)if(on[i+2]>off[i+2]+3)pixels++;
      return pixels;
    };
    const original=bank.image.data.slice();
    try{return {clear:contribution(0),opaque:contribution(255),comet};}
    finally{bank.image.data.set(original);bank.needsUpdate=true;stars.visible=true;}
  });
  console.log('Sky depth',result);
  assert.ok(result.clear>10,'Clear sky must contain visible stars');
  assert.equal(result.opaque,0,'Opaque clouds must hide the stars');
  assert.ok(result.comet>0,'First clear-night crossing');
  await page.emulateMedia({reducedMotion:'reduce'});
  const motion=await page.evaluate(()=>{
    const c=window.oceanControls;c.step(.2);
    const u=c.getScene().getObjectByName('Moving celestial sphere').children[0].material.uniforms;
    return [u.uStarlightTime.value,u.uComet.value.w];
  });
  assert.deepEqual(motion,[0,0]);
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
