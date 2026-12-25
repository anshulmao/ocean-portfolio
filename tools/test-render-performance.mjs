import assert from 'node:assert/strict';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {seabedHeightAt, SEABED_LATTICE, terrainHeightAt} from '../ocean-refined/reef.js';
import {responseBytes,uploadPrefix} from '../ocean-refined/assets.js';
import {CollisionWorld} from '../ocean-refined/collisions.js';
import {fishNavigator} from '../ocean-refined/fish-navigation.js';
import {shoreTargets} from '../ocean-refined/shore-targets.js';
import {Box3,Vector3,Group,InstancedBufferAttribute,InstancedInterleavedBuffer,PerspectiveCamera} from '../ocean-refined/vendor/three.module.min.js';

test('Cached seabed samples preserve the exact uncached triangle across both grids', () => {
  const height=(x,z)=>terrainHeightAt(x,z)+.05*Math.sin(x*1.3+z*.22);
  for(const economy of [false,true]){
    const {fullX,fullZ,startX,startZ,innerZ}=SEABED_LATTICE[economy?'economy':'standard'];
    for(let j=-20;j<=innerZ;j+=2)for(let i=-48;i<=fullX;i+=3)for(const f of [.08,.50,.77]){
      const cx=250/fullX,cz=340/fullZ,x=(i+f)*cx-125,z=(j+f)*cz-215,fi=(x+125)/cx,fj=(z+215)/cz;
      let expected;
      if(fi<startX-(economy?34:46)||fi>=fullX-startX||fj<startZ-(economy?14:18)||fj>=startZ+innerZ)expected=terrainHeightAt(x,z);
      else{
        const ix=Math.floor(fi),iz=Math.floor(fj),u=fi-ix,v=fj-iz,x0=-125+ix*cx,z0=-215+iz*cz;
        const a=height(x0,z0),b=height(x0,z0+cz),c=height(x0+cx,z0+cz),d=height(x0+cx,z0);
        expected=u+v<=1?a+u*(d-a)+v*(b-a):c+(1-u)*(b-c)+(1-v)*(d-c);
      }
      assert.equal(seabedHeightAt(x,z,economy),expected);
    }
  }
});
test('Single collision index serves padded sightlines, contact and distant custom cells', () => {
  const world=new CollisionWorld({cellSize:1}),p=(x,y=0,z=0)=>new Vector3(x,y,z);
  world.addBox(new Box3(p(-2,-2,-2),p(2,2,2)));
  world.addBox(new Box3(p(1022,-2,-2),p(1026,2,2)));
  assert.equal(world.segmentClear(p(-5),p(5)),false);
  assert.equal(world.segmentClear(p(-5,2.15),p(5,2.15)),true);
  assert.equal(world.segmentClear(p(-5,2.15),p(5,2.15),.2),false);
  assert.equal(world.segmentClear(p(1018),p(1029)),false);
  const body=p(-4), velocity=p(5);
  world.move(body,p(4),{length:0},velocity);
  assert.ok(body.x< -2);
  const nearby={gaps:new Float32Array(4),normals:new Float32Array(12)};
  assert.ok(world.nearby(body,{length:0},1,nearby)>0);
});
test('Binary streaming supports fragmented gzip headers and host-decoded bodies', async () => {
  const plain=new TextEncoder().encode('the full-resolution reef, kept intact');
  const compressed=new Uint8Array(gzipSync(plain));
  const make=chunks=>new Response(new ReadableStream({start(c){for(const chunk of chunks)c.enqueue(chunk);c.close();}}));
  assert.deepEqual(new Uint8Array(await responseBytes(make([new Uint8Array(),compressed.slice(0,1),compressed.slice(1,2),compressed.slice(2)]),true)),plain);
  assert.deepEqual(new Uint8Array(await responseBytes(make([plain]),true)),plain);
  assert.deepEqual(new Uint8Array(await responseBytes(make([plain]))),plain);
});


test('Packed render buffers publish only the last complete live prefix', () => {
  for (const attribute of [
    new InstancedBufferAttribute(new Float32Array(32),4),
    new InstancedInterleavedBuffer(new Float32Array(32),4)
  ]) {
    uploadPrefix(attribute,6);
    const used=attribute.updateRanges[0];
    assert.deepEqual(used,{start:0,count:24});
    uploadPrefix(attribute,2); // less to draw by the time this reaches GL
    assert.equal(attribute.updateRanges[0],used);
    assert.equal(used.count,8);
    attribute.clearUpdateRanges(); // the renderer consumed it
    uploadPrefix(attribute,7);
    assert.equal(attribute.updateRanges[0],used);
    assert.equal(used.count,28);
    uploadPrefix(attribute,8);
    assert.equal(attribute.updateRanges.length,0,'full capacity uses a full update');
    const version=attribute.version;
    uploadPrefix(attribute,0);
    assert.equal(attribute.version,version,'nothing drawn requires no upload');
  }
});

test('Steering rays reuse the unchanged origin without reducing obstacle probes', () => {
  let samples=0;
  const floor=(x,z)=>{samples++;return x>0&&x<4&&Math.abs(z)<3?-8:-30+.06*Math.sin(x+z*.1);};
  const navigator=fishNavigator(floor),state=navigator.create(-8,-28,0,Math.PI/2);
  for(let i=0;i<600;i++){
    navigator.step(state,{x:9,y:-28+Math.sin(i*.01),z:0},1/60,{speed:1.2+.2*Math.sin(i*.01),radius:.3,clearance:1});
    assert.ok(state.y-floor(state.x,state.z)>=1-1e-5,'does not enter the wall');
  }
  assert.ok(Math.abs(state.z)>3,'the course detours around the wall');
  assert.ok(samples<32000,`steering re-read the same origin too often: ${samples}`);
});

test('Hidden shoreline targets do not project and visible targets open on one tap', () => {
  let transforms=0,offsets=0;
  const pins=[],opened=[],canvas={},events={};
  const globals={
    addEventListener:(name,fn)=>{events[name]=fn;},
    document:{
      querySelector:()=>canvas,
      body:{append:pin=>pins.push(pin)},
      addEventListener:()=>{},
      createElement:()=>({dataset:{},setAttribute(){},style:{set transform(value){transforms++;},setProperty(){offsets++;}}})
    },
    innerWidth:1000,innerHeight:800,
  };
  const previous=Object.fromEntries(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  try{
    for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
    const ui=shoreTargets({shores:[new Group(),new Group()]},index=>opened.push(index));
    const camera=new PerspectiveCamera(47,1.25,.05,1800);
    camera.position.set(-78,3.4,50);camera.lookAt(-78,3.4,43);camera.updateMatrixWorld(true);
    ui.update(null,false); // no camera/DOM access before a surface
    ui.update(camera,true);
    assert.equal(pins[0].hidden,false);
    const first=[transforms,offsets];
    ui.update(camera,true);assert.deepEqual([transforms,offsets],first);
    Object.defineProperty(globalThis,'innerWidth',{value:1100,configurable:true});
    events.resize();ui.update(camera,true);
    assert.ok(transforms>first[0],'resize refreshes the positioning without a per-frame window read');
    // One tap steps ashore: there is no arming tap first, and so nothing left armed when the pins are put away.
    const tap={detail:1,pointerType:'touch'};
    assert.ok(ui.visible>0,'a pin in view is counted');
    pins[0].onclick(tap);assert.deepEqual(opened,[0]);assert.equal(pins[0].dataset.armed,undefined);
    ui.update(null,false);ui.update(null,false);
    assert.equal(pins[0].hidden,true);assert.equal(ui.visible,0);
    ui.update(camera,true);
    assert.equal(pins[0].hidden,false);
    pins[0].onclick(tap);assert.deepEqual(opened,[0,0]);
  }finally{
    for(const [k,d] of Object.entries(previous))if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];
  }
});
