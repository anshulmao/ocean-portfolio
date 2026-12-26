import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {createDistantScenery} from '../distant-scenery.js';
import {createIslandProps} from '../island-props.js';
import {groundAt,shoreZ} from '../tropical-shore.js';
import {trail} from '../island-journal.js';

// The seven finds: a walker can get to each of them, they lie on the ground and stay where they lie.
const PICK_UP=2.8,STEP=.25,SHADE=5;
const materials=new Proxy({},{get:()=>new T.MeshStandardMaterial()});
assert.deepEqual(trail.map(item=>item.name),['Sun shell','Harbour bell','Sun dial','Message in a bottle','Tide shell','Star dial','Sea glass'],'saved finds keep their names');

for(const economy of [true,false]){
  const {shores,root}=createDistantScenery({economy}),{items,animate}=createIslandProps(new T.Group(),shores,materials);
  root.updateMatrixWorld(true);
  const onDeck=(x,z)=>Math.abs(x+70)<8.5&&Math.abs(z-42)<1.2||Math.abs(x+78)<2.75&&Math.abs(z-50)<9;

  // Spread out from the landing over dry ground and the jetty, round every obstacle the walker is pushed away from.
  shores.forEach((shore,isle)=>{
    const step=STEP/shore.scale.x,cols=Math.round(150/step),rows=Math.round(150/step),free=new Uint8Array(cols*rows),seen=new Uint8Array(cols*rows);
    const xAt=i=>-185+i*step,zAt=j=>j*step;
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)free[j*cols+i]=groundAt(shore.geometry,xAt(i),zAt(j))*shore.scale.y>.28||!isle&&onDeck(xAt(i),zAt(j))?1:0;
    for(const [x,z,r] of shore.geometry.userData.obstacles)
      for(let j=Math.max(0,Math.ceil((z-r)/step));j<=Math.min(rows-1,(z+r)/step);j++)for(let i=Math.max(0,Math.ceil((x-r+185)/step));i<=Math.min(cols-1,(x+r+185)/step);i++)
        if(Math.hypot(xAt(i)-x,zAt(j)-z)<r)free[j*cols+i]=0;
    const x0=isle?-84:-78,start=Math.round(shoreZ(x0,.21,isle)/step)*cols+Math.round((x0+185)/step),queue=[start];
    assert.ok(free[start],'landing on island '+isle+' is clear');seen[start]=1;
    for(let n=0;n<queue.length;n++)for(const d of [1,-1,cols,-cols]){const at=queue[n]+d;if(free[at]&&!seen[at]){seen[at]=1;queue.push(at);}}
    const nearest=(x,z)=>{let best=99;for(const at of queue)best=Math.min(best,Math.hypot(xAt(at%cols)-x,zAt(Math.floor(at/cols))-z));return best*shore.scale.x;};
    for(const {item,point} of items.filter(entry=>entry.item.isle===isle)){
      const local=shore.worldToLocal(point.clone());
      assert.ok(nearest(local.x,local.z)<PICK_UP-.6,item.name+' can be reached on foot');
    }
    for(const [x,v] of [[-60,.22],[-146,.22],[-65,.4],[-98,.4],[-146,.4],[-65,.57],[-98,.57],[-146,.57]])
      assert.ok(nearest(x,shoreZ(x,v,isle))<1,'the way to '+x+', '+v+' on island '+isle+' is open');
  });

  const eye=new T.Vector3(),corner=new T.Vector3(),still=items.map(()=>null);
  for(let time=0;time<12;time+=.31){
    eye.copy(items[Math.floor(time*3)%items.length].point).add({x:1.4,y:1.6,z:-1.1});animate(time,eye);
    items.forEach(({item,obj},i)=>{
      const now=[...obj.position.toArray(),...obj.quaternion.toArray()];still[i]??=now;
      const moved=Math.max(...now.map((q,k)=>Math.abs(q-still[i][k])));
      assert.ok(moved<(item.name==='Harbour bell'?.02:1e-9),item.name+' lies still, not bobbing or turning');
    });
  }
  for(const {item,point,obj} of items){
    const shore=shores[item.isle];obj.updateWorldMatrix(true,true);
    let low=1e9,high=-1e9,top=-1e9;
    obj.traverse(part=>{
      if(!part.isMesh)return;
      const {position,surf}=part.geometry.attributes;
      for(let i=0;i<position.count;i++){
        // The painted contact shade is not part of the thing.
        if(surf&&Math.round(surf.getX(i)*255)===SHADE)continue;
        corner.fromBufferAttribute(position,i).applyMatrix4(part.matrixWorld);top=Math.max(top,corner.y);
        const y=corner.y;shore.worldToLocal(corner);const above=y-groundAt(shore.geometry,corner.x,corner.z)*shore.scale.y;
        low=Math.min(low,above);high=Math.max(high,above);
      }
    });
    if(item.name==='Harbour bell'){
      assert.ok(top>3.5&&top<3.6,'the bell hangs from its arm, '+top);assert.ok(Math.hypot(point.x+76,point.z-46)<.6,'beside the hut post');
    }else{
      // The sundial stands on a slab; the slab stands on the ground.
      const slab=shore.geometry.userData.plan?.stones.find(stone=>stone.top&&Math.hypot(stone.x-item.x,stone.z-shoreZ(item.x,item.v,item.isle))<.2),rest=slab?slab.top:0;
      assert.ok(low-rest<.03&&low-rest>-.2,item.name+' touches what it lies on, '+(low-rest).toFixed(3));
      assert.ok(high-rest>.03,item.name+' shows above it, '+(high-rest).toFixed(3));
    }
  }

  const {look}=shores[0].userData,bell=items[1].obj,hung=bell.quaternion.toArray();
  look.calm=true;for(let time=0;time<4;time+=.31)animate(time,items[1].point);look.calm=false;
  assert.deepEqual(bell.quaternion.toArray(),hung,'the bell hangs still when motion is reduced');

  // Seen from afar a find is left out of the drawing, but it still counts as waiting to be found.
  const {uGlint}=look.shared,drawn=obj=>obj.layers.test(new T.Layers());
  animate(1,eye.set(900,2,900));
  assert.ok(items.every(({obj})=>obj.visible&&!drawn(obj)),'far finds are not drawn');assert.equal(uGlint.value.w,0,'no glint far away');
  const shell=items[0];let bright=0;
  for(let time=0;time<12;time+=.05){
    animate(time,eye.copy(shell.point).add({x:3,y:1.6,z:-3}));
    if(uGlint.value.w<.5)continue;
    bright++;assert.ok(Math.hypot(uGlint.value.x-shell.point.x,uGlint.value.y-shell.point.y,uGlint.value.z-shell.point.z)<.35,'the glint is on the shell');
  }
  assert.ok(drawn(shell.obj)&&bright>4&&bright<60,'the nearest find glints now and then');
  shell.obj.visible=false;
  for(let time=0;time<12;time+=.05){animate(time,eye.copy(shell.point).add({x:1,y:1.6,z:-1}));assert.equal(uGlint.value.w,0,'a collected find is dark');}
}
console.log('Seven finds reachable, grounded, still and lit in both qualities.');
