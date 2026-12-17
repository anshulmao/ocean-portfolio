import assert from 'node:assert/strict';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {seabedHeightAt, SEABED_LATTICE, terrainHeightAt} from '../ocean-refined/reef.js';
import {responseBytes} from '../ocean-refined/assets.js';
import {CollisionWorld} from '../ocean-refined/collisions.js';
import {Box3,Vector3} from '../ocean-refined/vendor/three.module.min.js';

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
