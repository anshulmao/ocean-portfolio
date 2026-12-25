import assert from 'node:assert/strict';
import {closeSet,groundAt,openingShore} from '../tropical-shore.js';
import {islandScale,trunkAt} from '../island-plan.js';
import {boulders} from '../island-stone.js';
import {screwpines} from '../island-flora.js';
import {paintLeaves,paintSurfaces} from '../island-paint.js';
import {campDistance} from '../reef-regions.js';

// What grows and lies on the islands: rooted above the tide, clear of the camp, and solid exactly where it is drawn.
const HIGH_TIDE=.86,HEAD=1.8;
const triangles=set=>set.index.length/3;
for(const economy of [true,false]){
  const palm=openingShore(economy);
  for(const [isle,geometry] of [palm,palm.coast.cay].entries()){
    const {plan,obstacles}=geometry.userData,cay=Boolean(isle),scale=islandScale(cay),lift=cay?.68:1,where=' on island '+isle+(economy?', phone':', desktop');
    const ground=(x,z)=>groundAt(geometry,x,z)*lift,gap=(a,x,z)=>Math.hypot(a.x-x,a.z-z)*scale;
    assert.ok(plan.palms.length>15&&plan.shrubs.length>30&&plan.stones.length>20&&plan.logs.length>2&&plan.screwpines.length>2,'a grown island'+where);

    for(const plant of [...plan.palms,...plan.shrubs,...plan.screwpines]){
      assert.ok(ground(plant.x,plant.z)>HIGH_TIDE,'nothing takes root on wet sand at '+plant.x.toFixed(1)+where);
      assert.ok(Math.abs(plant.y*lift-ground(plant.x,plant.z))<.01,'rooted in the ground at '+plant.x.toFixed(1)+where);
      assert.ok(campDistance(plant.x,plant.z,cay)-(plant.r??0)>4,'the clearing stays clear'+where);
    }

    // Walking into anything drawn thicker than a branch stops you.
    const inside=(x,z,margin)=>obstacles.some(([cx,cz,r])=>(r-Math.hypot(cx-x,cz-z))*scale>margin);
    const trunks=plan.palms.map(p=>{
      const points=[];
      for(let t=0;t<=1;t+=.004){const [dx,dy,dz]=trunkAt(p,t),x=p.x+dx/scale,z=p.z+dz/scale;if(p.y*lift+dy-ground(x,z)>HEAD)break;points.push({x,z});}
      return points;
    });
    for(const points of trunks)for(const {x,z} of points)assert.ok(inside(x,z,.2),'a trunk is solid at '+x.toFixed(1)+where);
    for(const s of plan.stones)if(s.r>.3)assert.ok(inside(s.x,s.z,.2),'a stone is solid at '+s.x.toFixed(1)+where);
    for(const s of plan.shrubs)if(s.r>.7)assert.ok(inside(s.x,s.z,.3),'a bush is solid at '+s.x.toFixed(1)+where);
    for(const s of plan.screwpines)assert.ok(inside(s.x,s.z,.2),'a screw-pine is solid at '+s.x.toFixed(1)+where);
    // And nothing stops you where nothing is drawn.
    const drawn=[...trunks.flat().map(p=>({...p,r:.2})),...plan.stones.map(s=>({...s,r:Math.max(s.sx,s.sz)})),...plan.shrubs,...plan.screwpines.map(s=>({...s,r:.7*s.size}))];
    for(const [x,z,r] of obstacles)assert.ok(drawn.some(a=>gap(a,x,z)<.02+a.r&&r*scale<a.r+.5),'an obstacle with nothing in it at '+x.toFixed(1)+where);

    for(const log of plan.logs)for(const end of [-1,1]){
      const reach=end*log.length*.5/scale,x=log.x+Math.cos(log.yaw)*reach,z=log.z-Math.sin(log.yaw)*reach,off=log.y*lift+log.rise*end*log.length*.5-ground(x,z);
      assert.ok(Math.abs(off)<.12,'a log lies on the sand at both ends, '+off.toFixed(2)+' at '+log.x+where);
    }
    // Every find on the ground lies against something.
    for(const find of plan.finds)assert.ok([...plan.stones,...plan.logs].some(a=>gap(a,find.x,find.z)<.9),'a find on open sand at '+find.x+where);

    const near=closeSet(geometry,economy),far=triangles(geometry.coast.stones)+triangles(screwpines(plan)),close=triangles(near.stones)+triangles(near.debris)+triangles(near.undergrowth);
    assert.ok(far<(economy?8e3:9e3),'cheap from the water: '+far+where);assert.ok(close<(economy?42e3:120e3),'affordable on foot: '+close+where);
    for(const set of [near.stones,near.debris,near.undergrowth,geometry.coast.stones])for(const [array] of Object.values(set.attributes))assert.ok(array.every(Number.isFinite),'finite geometry'+where);
    assert.ok(near.debris.marks.length,'small things can be drawn a stretch at a time');
    assert.deepEqual(boulders(plan,1).index,boulders(plan,1).index,'the same stones every time');
  }
}
for(const paint of [()=>paintLeaves(64),()=>paintLeaves(64,true),()=>paintSurfaces(64)]){const a=paint();assert.deepEqual(a,paint(),'the same pixels every time');assert.ok(new Set(a).size>60,'a painted picture');}
console.log('Plants, stones, driftwood and obstacles agree on both islands in both qualities.');
process.exit(0);
