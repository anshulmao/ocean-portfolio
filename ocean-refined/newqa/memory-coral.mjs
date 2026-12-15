import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeDive,growFan,palette} from '../memory-coral.js';

function log(track,depth) {
  const time=2*(track.length+1);
  return {number:7,time,track,maxDepth:depth,profile:[[0,0],...track.map((_,i)=>[2*(i+1),depth]),[time,0]],
    photos:['private'],seen:{turtle:{t:1},wrasse:{t:2}}};
}

test('a compact reef record reproduces exactly the same fan without saving the log',()=>{
  const track=[[0,0],[1,4],[3,3],[-2,6]];
  const shape=encodeDive(log(track,18));
  assert.deepEqual(Object.keys(shape).sort(),['depth','distance','genes','number','seed','sightings']);
  assert.equal(shape.sightings,2);
  assert.equal(shape.genes.length,11);
  assert.deepEqual(growFan(JSON.parse(JSON.stringify(shape))),growFan(shape));
  const turn=encodeDive(log(track.map(([x,z])=>[-x,z]),18));
  assert.equal(shape.distance,turn.distance);
  assert.notDeepEqual(shape.genes,turn.genes);
  assert.notDeepEqual(growFan(shape).tips,growFan(turn).tips);
  assert.notDeepEqual(palette(shape),palette(encodeDive(log(track,30))));
});

test('track points beyond the depth profile still contribute to the fan', () => {
  const record = log([[0, 0], [3, 4], [6, 8]], 12);
  record.profile = [[0, 0], [2, 12], [record.time, 0]];
  const shape = encodeDive(record);
  assert.equal(shape.distance, 10);
  assert.ok(growFan(shape).tips.length > 0);
});

test('a four-second float and a long swim both grow from root to tip within the print',()=>{
  for(const track of [[[0,0]],Array.from({length:900},(_,i)=>[i%28,Math.sin(i/30)*12])]){
    const record=log(track,track.length===1?0:36);
    record.seen={};
    const {stems,tips}=growFan(encodeDive(record));
    assert.ok(tips.length>0);
    let previous=0;
    for(const {a,b} of stems){
      assert.ok(a.birth<=b.birth && b.birth>=previous && b.birth<=1);
      assert.ok(Math.abs(b.x)<=1.00001 && b.y>=0 && b.y<=1.24001 && Number.isFinite(b.z));
      previous=b.birth;
    }
  }
});
