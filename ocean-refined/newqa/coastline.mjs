import assert from 'node:assert/strict';
import {terrainHeightAt} from '../reef.js';
import {groundAt,shoreZ,tropicalShore} from '../tropical-shore.js';
import {campClearing,campDistance,shoreDistance} from '../reef-regions.js';
import {trail} from '../island-journal.js';
import {campPlacement} from '../beach-camp.js';
import {berth,makeSailingState,sailablePoint,tickSailing} from '../lagoon-sailing.js';

// Check both triangulations against the chart in world coordinates. The jetty
// is a separate structure; the other finds must sit on dry land.
for(const economy of [true,false]){
  for(const isle of [0,1]){
    const geometry=tropicalShore(economy,isle);
    // Site geometry is in metres, independent of the island transform.
    const site=campClearing(isle);
    for(let dx=-2;dx<=2.5;dx+=.5)for(let dz=-2;dz<=1;dz+=.5){
      const height=groundAt(geometry,site.x+dx/site.scale,site.z+dz/site.scale);
      assert.ok(Math.abs(height-1.98)<.09,'level camp on island '+isle+' at '+dx+', '+dz+': '+height);
    }
    for(const [x,z,r] of geometry.userData.obstacles){
      assert.ok(campDistance(x,z,isle)-r*site.scale>3.9,'clear approach to the tent');
    }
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

const site={x:4,z:3,yaw:0};
assert.equal(campPlacement(site,()=>1.4,()=>null).valid,true);
assert.match(campPlacement(site,(_x,z)=>z>4 ? .32:1.5,()=>null).reason,/dry sand/);
assert.match(campPlacement(site,x=>x*.75,()=>null).reason,/flatter/);
assert.match(campPlacement(site,()=>1.4,(x,z)=>x>5&&z>3?'occupied path':null).reason,/path/);
assert.equal(campPlacement({...site,yaw:Math.PI*.5},()=>1.4,(x,z)=>x>5&&z>3?'occupied path':null).valid,false);
assert.ok(sailablePoint(berth.x,berth.z));
assert.ok(!sailablePoint(-72,42),'dock collides with sailing hull');
assert.ok(!sailablePoint(111,6),'sailboat stays in chart boundaries');
for(const hz of [15,30,60,120]){
  const boat=makeSailingState();boat.riding=true;
  for(let i=0;i<3*hz;i++)tickSailing(boat,1/hz,1,0);
  assert.ok(boat.x>-33&&boat.x<-29,'similar forward speed at '+hz+' Hz');
  assert.ok(boat.speed>10);
  for(let i=0;i<hz;i++)tickSailing(boat,1/hz,.7,.74);
  assert.ok(boat.yaw<1.1&&boat.z>43,'turning changes heading and track');
  const before={...boat};
  tickSailing(boat,1/hz,1,0,()=>false);
  assert.ok(boat.blocked&&boat.speed===0&&boat.x===before.x&&boat.z===before.z,'shoal blocks whole hull');
  boat.riding=false;
  tickSailing(boat,1/hz,1,1,()=>true);
  assert.equal(boat.x,before.x,'empty boat remains anchored');
}
console.log('Camp footprint and sailboat steering, collisions and timing passed.');
