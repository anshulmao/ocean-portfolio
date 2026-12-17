import assert from 'node:assert/strict';
import {terrainHeightAt} from '../reef.js';
import {groundAt,shoreZ,tropicalShore} from '../tropical-shore.js';
import {shoreDistance} from '../reef-regions.js';
import {trail} from '../island-journal.js';

// Check both triangulations against the chart in world coordinates. The jetty
// is a separate structure; the other finds must sit on dry land.
for(const economy of [true,false]){
  for(const isle of [0,1]){
    const geometry=tropicalShore(economy,isle);
    const points=trail.filter(item=>item.isle===isle&&item.v!==undefined);
    for(let x=-146;x<=-60;x++)points.push({x,v:.22},{x,v:.57});
    for(const {x,v} of points){
      const z=shoreZ(x,v,isle);
      const [wx,wz]=isle ? [-18-.64*(Math.cos(.23)*x+Math.sin(.23)*z),
        -167+.64*(Math.sin(.23)*x-Math.cos(.23)*z)] : [x,z];
      const label='island '+isle+' at '+x+', '+v;
      assert.ok(groundAt(geometry,x,z)>0,label+' trail flooded');
      assert.ok(shoreDistance(wx,wz)<0,label+' diver boundary');
      assert.ok(terrainHeightAt(wx,wz)>0,label+' missing from chart');
    }
    geometry.dispose();
  }
}
assert.ok(shoreZ(-108,0,true)-shoreZ(-108,0)>8,'North Cay inlet');
assert.ok(shoreZ(-153,0,true)<shoreZ(-153,0),'North Cay headland');
console.log('Both island trails, finds and shoreline projections passed.');
