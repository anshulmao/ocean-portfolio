import * as T from './vendor/three.module.min.js';
import {surfaceFields,installSurfaceFields} from './shaders.js';
import {beach,shoreZ,shoreWidth,islandHeight} from './reef-regions.js';
import {islandPlan,cuts,wander,islandScale} from './island-plan.js';
import {boulders,shoreDebris} from './island-stone.js';
import {screwpines,undergrowth} from './island-flora.js';
import {paintLeaves,paintSurfaces} from './island-paint.js';
export {beach,shoreZ};

// Ground is sampled by the walker using the same triangulation as the beach.
export function groundAt(geometry,x,z){
  const {cols,rows}=geometry.userData;
  if(x<=-200||x>=-31)return -2;
  const p=geometry.attributes.position,s=(x+200)*cols/169,i=Math.floor(s),t=s-i;
  const a=i*(rows+1),b=a+rows+1;
  const start=p.getZ(a)*(1-t)+p.getZ(b)*t;
  const end=p.getZ(a+rows)*(1-t)+p.getZ(b+rows)*t;
  if(z<start||z>=end)return -2;
  const j=Math.floor((z-start)*rows/(end-start)),left=a+j,right=b+j;
  const split=p.getZ(left)*(1-t)+p.getZ(right+1)*t;
  const base=p.getY(left)*(1-t)+p.getY(right+1)*t;
  const k=z>split?left:right;
  return base+(z-split)*(p.getY(k+1)-p.getY(k))/(p.getZ(k+1)-p.getZ(k));
}

// A scalloped sand spit on the near side of the high island. The leading
// edge stays beyond the swim boundary, including at the lowest tide.
// Only the walkable ground is drawn from here; what stands on it is listed in userData.plan.
export function tropicalShore(economy,cay=false){
  cay=Boolean(cay);
  const cols=economy?113:157,rows=economy?23:29,count=(cols+1)*(rows+1);
  const position=new Float32Array(count*3),place=new Float32Array(count*2),index=new Uint16Array(cols*rows*6);
  for(let i=0,k=0,n=0;i<=cols;i++){
    const x=-200+169*i/cols;
    for(let j=0;j<=rows;j++,k++){
      const v=j/rows;
      position[k*3]=x;position[k*3+1]=islandHeight(x,v,cay);position[k*3+2]=shoreZ(x,v,cay);
      place[k*2]=i/cols;place[k*2+1]=v;
      if(i&&j){const a=k-rows-2;index[n++]=a;index[n++]=a+1;index[n++]=k;index[n++]=a;index[n++]=k;index[n++]=k-1;}
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(position,3));
  geo.setAttribute('uv',new T.BufferAttribute(place,2));
  geo.setIndex(new T.BufferAttribute(index,1));
  geo.computeVertexNormals();geo.computeBoundingSphere();
  geo.userData={cols,rows,obstacles:[],baseCount:index.length};
  const plan=islandPlan(cay,economy,(x,z)=>groundAt(geo,x,z));
  geo.userData.obstacles=plan.obstacles;geo.userData.plan=plan;
  return geo;
}

// What the plan does to the sand, painted over the whole island at about a third of a metre: r contact and canopy
// shade, g leaf litter, b green cover, a trodden path. Read by the ground shader.
const MAP=[512,128];
export function groundMap(plan,[w,h]=MAP){
  const {cay}=plan,scale=islandScale(cay),data=new Float32Array(w*h*4);
  const edge=new Float32Array(w),deep=new Float32Array(w);
  for(let i=0;i<w;i++){const x=-200+169*(i+.5)/w;edge[i]=shoreZ(x,0,cay);deep[i]=shoreWidth(x,cay);}
  // Every mark is a soft disc in metres; near its rim it thins out unevenly.
  function dab(x,z,r,channel,strength,core=.2,stretch=1){
    const rx=r/scale,i0=Math.max(0,Math.floor((x-rx+200)*w/169)),i1=Math.min(w-1,Math.ceil((x+rx+200)*w/169));
    for(let i=i0;i<=i1;i++){
      const dx=(-200+169*(i+.5)/w-x)*scale,j0=Math.max(0,Math.floor((z-rx-edge[i])/deep[i]*h)),j1=Math.min(h-1,Math.ceil((z+rx-edge[i])/deep[i]*h));
      for(let j=j0;j<=j1;j++){
        const dz=(edge[i]+(j+.5)/h*deep[i]-z)*scale*stretch,d=Math.hypot(dx,dz)/r;
        if(d>=1)continue;
        const t=Math.min(1,(1-d)/(1-core)),k=(j*w+i)*4+channel,a=strength*t*t*(3-2*t);
        data[k]+=(1-data[k])*a;
      }
    }
  }
  for(let i=0;i<w;i++){
    const x=-200+169*(i+.5)/w;
    for(let j=0;j<h;j++){
      const v=(j+.5)/h,k=(j*w+i)*4,broad=Math.sin(x*.19+v*7)+Math.sin(x*.43-v*11)*.6,back=T.MathUtils.smoothstep(v+broad*.018,.31,.47);
      data[k+1]=back*(.6-.12*broad);data[k+2]=back*(.56+.16*broad);
      if(v<=.24)continue;
      const at=x+wander(x,v),lane=Math.min(Math.abs(v-.57)*deep[i],v<.6?Math.min(Math.abs(at-cuts[0]),Math.abs(at-cuts[1]),Math.abs(at-cuts[2])):99)*scale;
      data[k+3]=1-T.MathUtils.smoothstep(lane+.16*broad,.35,1.25);
    }
  }
  for(const p of plan.palms){dab(p.x,p.z,.95,0,.62,.3);dab(p.x,p.z,3.4,1,.62,.1);dab(p.x+p.dx/scale,p.z+p.dz/scale,4.6,0,.2,0);}
  for(const s of plan.shrubs){dab(s.x,s.z,s.r*1.32,0,.8,.5);dab(s.x,s.z,s.r*1.75,1,.75,.35);dab(s.x,s.z,s.r*1.5,2,.3,.4);}
  for(const s of plan.screwpines)dab(s.x,s.z,1.7*s.size,0,.62,.2);
  for(const s of plan.stones)dab(s.x,s.z,(s.sx+s.sz)*.5*1.3+.1,0,.72,.62);
  for(const s of plan.logs)for(let t=-1;t<=1;t+=.25)dab(s.x+Math.cos(s.yaw)*s.length*.5*t/scale,s.z-Math.sin(s.yaw)*s.length*.5*t/scale,s.girth*2.6,0,.5,.3);
  const out=new Uint8Array(w*h*4);
  for(let k=0;k<out.length;k++)out[k]=Math.min(1,Math.max(0,data[k]))*255;
  // Feet keep most leaves and all growth off a path.
  for(let k=0;k<out.length;k+=4){const f=1-out[k+3]/255*.82;out[k+1]*=f;out[k+2]*=1-out[k+3]/255;}
  return out;
}

// The first view of both islands, which the page waits for: ground, a small map of it, the plan for the plants and the
// stones as they look from the water.
const MAP_FAR=[256,64],LEAVES_FAR=128;
function openingSet(economy){
  return [false,true].map(cay=>{
    const geo=tropicalShore(economy,cay),{plan}=geo.userData;
    return {geo,map:groundMap(plan,MAP_FAR),stones:boulders(plan,0)};
  });
}
const leafSet=plans=>({leaves:paintLeaves(LEAVES_FAR,true),size:LEAVES_FAR,pines:plans.map(plan=>screwpines(plan))});
// Everything on one island that only matters on foot.
export function closeSet(geo,economy){
  const {plan}=geo.userData,ground=(x,z)=>groundAt(geo,x,z);
  return {map:groundMap(plan),stones:boulders(plan,economy?1:2),debris:shoreDebris(plan,economy,ground),undergrowth:undergrowth(plan,economy,ground)};
}

const pack=geo=>({attributes:Object.entries(geo.attributes).map(([name,a])=>[name,a.array,a.itemSize]),index:geo.index.array,grid:geo.userData});
function unpack({attributes,index,grid}){
  const geo=new T.BufferGeometry();
  for(const [name,array,size] of attributes)geo.setAttribute(name,new T.BufferAttribute(array,size));
  geo.setIndex(new T.BufferAttribute(index,1));geo.userData=grid;geo.computeBoundingSphere();
  return geo;
}
const buffers=(value,found=[])=>{
  if(ArrayBuffer.isView(value))found.push(value.buffer);
  else if(value&&typeof value==='object')for(const item of Object.values(value))buffers(item,found);
  return found;
};
// Send the exact texture fields first: sky/water shader work can start
// on the main thread while the worker is still generating the shore mesh.
// They are the same at every detail level, so they do not wait to be told it.
// After the opening set the worker waits, idle, until someone heads for an island and the close-up set is wanted.
if(globalThis.WorkerGlobalScope&&self instanceof globalThis.WorkerGlobalScope&&self.name==='shore'){
  let economy=false,opening=null;
  const fields=surfaceFields();
  self.postMessage({fields},fields.map(a=>a.buffer));
  self.onmessage=({data})=>{
    if(!data?.leaves){
      economy=data;
      opening=openingSet(economy);
      const islands=opening.map(({geo,...set})=>({...pack(geo),...set}));
      // The walker's grid is copied out, not moved: the close-up set is laid on the same triangles later.
      self.postMessage({islands},islands.flatMap(({map,stones})=>buffers([map,stones])));
      const late=leafSet(opening.map(set=>set.geo.userData.plan));
      self.postMessage(late,buffers(late));
      return;
    }
    // The island being visited comes first, the other last.
    const send=isle=>{const near=closeSet(opening[isle].geo,economy);self.postMessage({isle,near},buffers(near));};
    send(data.isle);
    const surfaces=paintSurfaces(data.surfaces);self.postMessage({surfaces,size:data.surfaces},[surfaces.buffer]);
    const leaves=paintLeaves(data.leaves);self.postMessage({leaves,size:data.leaves},[leaves.buffer]);
    send(1-data.isle);
    self.close();
  };
}
// Resolves to the ground of Palm Island. Its `coast` holds the cay, the small maps, the far stones and two ways to talk
// on: `on` takes a listener for whatever is finished later, `ask` orders the close-up set.
export function prepareShore(economy){
  let receiveFields,receiveGeometry,worker,timer,listen=null;
  const early=[],fields=new Promise(resolve=>{receiveFields=resolve;});
  const geometry=new Promise(resolve=>{receiveGeometry=resolve;});
  function finish(geo){
    clearTimeout(timer);if(!geo)worker?.terminate();receiveFields(false);receiveGeometry(geo);
  }
  try{
    // The published page starts the worker from its head (tools/bundle-ocean.mjs), before the scripts arrive, and keeps
    // what it has sent by now.
    const started=globalThis.oceanShoreWorker;
    if(started?.failed)throw Error('The shore worker did not start');
    worker=started?.worker??new Worker(new URL('./tropical-shore.js',import.meta.url),{type:'module',name:'shore'});
    timer=setTimeout(()=>finish(null),1800);
    worker.onerror=()=>finish(null);
    const receive=({data})=>{
      if(!data.fields&&!data.islands){if(listen)listen(data);else early.push(data);return;}
      try{
        if(data.fields){
          installSurfaceFields(data.fields);receiveFields(true);return;
        }
        const [palm,cay]=data.islands.map(({map,stones,...set})=>Object.assign(unpack(set),{coast:{map,stones}}));
        Object.assign(palm.coast,{cay,ask:request=>worker.postMessage(request),on(listener){listen=listener;early.splice(0).forEach(listener);}});
        finish(palm);
      }catch{finish(null);}
    };
    worker.onmessage=receive;started?.sent.forEach(receive);
    worker.postMessage(economy);
  }catch{finish(null);}
  return {fields,geometry};
}
// Without the worker the same sets are built here, on the main thread, one piece at a time. The large textures are
// left out: they would hold the page still.
export function openingShore(economy){
  const grounds=openingSet(economy).map(({geo,...set})=>Object.assign(geo,{coast:set})),[palm,cay]=grounds;
  let listen;const later=make=>setTimeout(()=>listen(make()));
  Object.assign(palm.coast,{cay,on(listener){listen=listener;later(()=>leafSet(grounds.map(geo=>geo.userData.plan)));},ask({isle}){
    later(()=>({isle,near:closeSet(grounds[isle],economy)}));
    later(()=>({leaves:paintLeaves(LEAVES_FAR),size:LEAVES_FAR}));later(()=>({surfaces:paintSurfaces(LEAVES_FAR),size:LEAVES_FAR}));
    later(()=>({isle:1-isle,near:closeSet(grounds[1-isle],economy)}));
  }});
  return palm;
}
