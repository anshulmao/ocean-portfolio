import {stylize} from './ocean-look.js';
import * as T from './vendor/three.module.min.js';
import {terrainHeightAt} from './reef.js';
import {onFrame} from './journey.js';
import {encodeDive,growFan,palette,randomStream} from './memory-coral.js';

// At the sheltered edge of the palm lagoon, facing back toward deeper water.
const beds=[[-35,37,2.15],[-39.2,36,1.6],[-30.9,35.8,1.7]];
const key='memory-reef-v1';
let archive=[];
try{
  const saved=JSON.parse(sessionStorage.getItem(key));
  if(Array.isArray(saved))archive=saved.slice(0,3).filter(s=>
    s && Number.isInteger(s.sightings) && s.sightings>=0 && s.sightings<=128 && [s.seed,s.depth,s.distance,s.number,s.sightings].every(Number.isFinite) &&
    Array.isArray(s.genes)&&s.genes.length===11&&s.genes.every(pair=>
      Array.isArray(pair)&&pair.length===2&&pair.every(Number.isFinite)));
}catch{ /* Private tabs can decline storage. */ }

const reef=new T.Group();
reef.name='Memory Reef';
const material=stylize(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.77}),
  {coral:true,rim:.21,saturation:1.14,caustics:.55});
function release(){
  for(const part of reef.children)part.geometry.dispose();
  reef.clear();
  elapsed=0;
  reef.visible=false;
}
addEventListener('oceandivelog',({detail})=>{
  archive=[encodeDive(detail),...archive.filter(s=>s.number!==detail.number)].slice(0,3);
  try{sessionStorage.setItem(key,JSON.stringify(archive));}catch{ /* Keep the in-memory garden. */ }
  release();
});

export function memorySite(number=archive[0]?.number){
  const index=archive.findIndex(s=>s.number===number);
  if(index<0)return null;
  const [x,z,size]=beds[index], y=terrainHeightAt(x,z)+.43;
  const range=1+size*Math.max(1.91,2.21*innerHeight/innerWidth);
  return {id:'memory-reef',kind:'scenic',name:'Memory Reef · Dive '+number,
    focus:[x,y+size*.38,z],entry:[x,y+size*.97,z+range]};
}

// A single indexed mesh per colony. Faceted tubes and pale polyps share
// a buffer in growth order so revealing the fan costs one draw per frame.
const rockShape=new T.IcosahedronGeometry(1,0);
function build(shape,index){
  const {stems,tips}=growFan(shape),colors=palette(shape).map(c=>new T.Color(c));
  const [x,z,size]=beds[index],rand=randomStream(shape.seed);
  const positions=[],tints=[],indices=[],times=[];
  const vertex=(x,y,z,c,light)=>{
    positions.push(x,y,z);tints.push(c.r*light,c.g*light,c.b*light);
  };
  const stone=rockShape.attributes.position;
  function pebble(cx,cy,cz,r,c,squash){
    const first=positions.length/3;
    for(let i=0;i<stone.count;i++){
      const dx=stone.getX(i),dy=stone.getY(i),dz=stone.getZ(i);
      vertex(cx+r*dx,cy+r*dy*squash,cz+r*dz,c,.68+.32*dy+.12*dz);
      indices.push(first+i);
    }
  }
  const substrate=new T.Color('#637a72');
  pebble(0,-.187,0,.51,substrate,.56);
  for(let i=0;i<12;i++){
    const a=rand()*Math.PI*2,d=.31+rand()*.35;
    pebble(Math.cos(a)*d,-.22,Math.sin(a)*d,.13+rand()*.17,substrate,.78);
  }
  const base=indices.length;
  for(const {a,b,level} of stems){
    const start=positions.length/3,angle=Math.atan2(b.y-a.y,b.x-a.x);
    const dx=Math.sin(angle),dy=-Math.cos(angle);
    for(let j=0;j<4;j++){
      const u=Math.cos(j*Math.PI/2),v=Math.sin(j*Math.PI/2);
      for(const p of [a,b]){
        const r=(p===a?1.22:1.08)*b.r+.0009;
        vertex(p.x+u*r*dx,p.y+u*r*dy,p.z+v*r,colors[level+1],.68+.26*v+.14*u*dy);
      }
      const k=start+j*2,n=start+((j+1)%4)*2;
      indices.push(k,k+1,n,n,k+1,n+1);
    }
    times.push(b.birth);
  }
  const pearls=new T.Color('#fff1bf');
  for(let i=0;i<shape.sightings;i++){
    const p=tips[Math.floor((i+.5)/shape.sightings*tips.length)];
    pebble(p.x,p.y,p.z,.015,pearls,1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Sea fan · dive '+shape.number;
  mesh.position.set(x,terrainHeightAt(x,z)+.43,z);mesh.scale.setScalar(size);
  mesh.userData={base,times,cursor:0};
  return mesh;
}

let elapsed=0;
onFrame((dt,controls,state,diving,player)=>{
  if(!archive.length)return;
  if(!diving||Math.hypot(player.x-beds[0][0],player.z-beds[0][1])>36){
    if(reef.visible)for(const mesh of reef.children)mesh.userData.cursor=0;
    reef.visible=false;elapsed=0;return;
  }
  if(!reef.parent)controls.getScene().add(reef);
  if(reef.children.length<archive.length)reef.add(build(archive[reef.children.length],reef.children.length));
  reef.visible=true;
  if(Math.hypot(player.x-beds[0][0],player.z-beds[0][1])<18)elapsed+=dt;
  for(const [i,mesh] of reef.children.entries()){
    const data=mesh.userData;
    const growth=state.reducedMotion||i>0?1:Math.min(1,elapsed/6);
    while(data.cursor<data.times.length&&data.times[data.cursor]<=growth)data.cursor++;
    mesh.geometry.setDrawRange(0,growth===1?Infinity:data.base+24*data.cursor);
    mesh.rotation.z=state.reducedMotion?0:.019*Math.sin(elapsed*.93+i);
    mesh.rotation.y=i===0?0:i===1?.31:-.31;
  }
});
