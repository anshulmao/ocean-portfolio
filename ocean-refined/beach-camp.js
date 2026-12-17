import * as T from './vendor/three.module.min.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
import {campClearing} from './reef-regions.js';
import {groundAt} from './tropical-shore.js';
import {islands} from './island-journal.js';

// One pitched fly and a small fire ring. The geometry is assembled once,
// lazily, in metres even on North Cay (whose coast mesh is scaled down).
function furniture(){
  const pieces=[];
  function part(geometry,hex,x,y,z){
    const g=geometry.index?geometry.toNonIndexed():geometry;
    g.deleteAttribute('uv');
    g.translate(x,y,z);
    const rgb=new T.Color(hex),data=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<data.length;i+=3)rgb.toArray(data,i);
    g.setAttribute('color',new T.BufferAttribute(data,3));pieces.push(g);
  }
  function sheet(a,b,c,d,color){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(d?[...a,...b,...c,...a,...c,...d]:[...a,...b,...c],3));
    geometry.computeVertexNormals();part(geometry,color,0,0,0);
  }
  const rod=(a,b,r,color)=>{
    const start=new T.Vector3(...a),end=new T.Vector3(...b);
    const centre=start.clone().lerp(end,.5),dir=end.sub(start);
    const g=new T.CylinderGeometry(r,r,dir.length(),7);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize()));
    part(g,color,centre.x,centre.y,centre.z);
  };
  const x=1.36,z=-1.1,cream='#ffdf9f',trim='#194544',wood='#653a21';
  // Ridgeline tent with a stitched fly, folded door and a rolled sleeping mat.
  const apex=[x,1.55,z+1],back=[x,1.46,z-1.1];
  sheet([x-.99,.05,z-1.06],[x+.99,.05,z-1.06],back,null,wood);
  for(const side of [-1,1]){
    const edge=x+side*1.09;
    const ridge=[x+side*.52,.73,z+1.05],seam=[x+side*.52,.69,z-1.12];
    const front=[edge,.04,z+1.14],tail=[edge,.04,z-1.16];
    sheet(apex,ridge,seam,back,side<0?'#e79745':'#f6b450');
    sheet(ridge,front,tail,seam,side<0?'#bf6127':'#db7a31');
    sheet(apex,front,[x+side*.67,.05,z+.88],null,cream);
    rod(front,apex,.028,trim);rod(ridge,seam,.014,cream);
    rod(front,tail,.032,trim);
    for(const end of [1,-1]){
      const peg=[x+side*1.42,.03,z+end*1.38];
      rod(end>0?ridge:seam,peg,.009,cream);
      rod([peg[0],.0,peg[2]],[peg[0]+side*.04,.16,peg[2]],.026,wood);
    }
  }
  rod(apex,back,.032,trim);
  part(new T.BoxGeometry(2.12,.08,2.28),trim,x,.04,z);
  part(new T.BoxGeometry(.89,.08,1.9),'#5a9486',x,.12,z);
  rod([x-.46,.22,z-.45],[x+.46,.22,z-.45],.15,'#a6c7b5');
  // Coral stone hearth, three crossing logs and a seat with cut ends.
  for(let i=0;i<13;i++){
    const a=i*2*Math.PI/13;
    part(new T.DodecahedronGeometry(.137+.02*Math.cos(i*5)).scale(1,.68,1.22).rotateY(a),
      ['#776957','#877c69','#63564c'][i%3],-.54+Math.cos(a)*.53,.063,.38+Math.sin(a)*.53);
  }
  for(let i=0;i<3;i++){
    const a=i*2.1;
    rod([-.54+.42*Math.cos(a),.055,.38+.42*Math.sin(a)],[-.54-.13*Math.cos(a),.27,.38-.13*Math.sin(a)],.078,wood);
  }
  rod([-1.91,.15,-1.57],[-1.48,.15,.17],.185,'#7e5536');
  rod([-1.48,.15,.17],[-1.472,.15,.194],.15,'#e8b77a');
  const mesh=new T.Mesh(mergeGeometries(pieces),new T.MeshStandardMaterial({
    vertexColors:true,roughness:.9,side:T.DoubleSide
  }));
  pieces.forEach(g=>g.dispose());mesh.name='Canvas tent and stone hearth';
  return mesh;
}

function buildCamp(group){
  const tent=furniture();group.add(tent);
  // Local vertex colours, not an extra scene light: switching camp on/off
  // need not invalidate every lit shader on the reef.
  const fire=new T.Group();fire.name='Embers';fire.position.set(-.54,.12,.38);group.add(fire);
  const flameMaterial=color=>new T.MeshBasicMaterial({color,toneMapped:false,fog:false});
  const amber=flameMaterial('#ff8126'),gold=flameMaterial('#ffd257');
  const tongue=new T.ConeGeometry(.125,1,6).translate(0,.5,0);
  for(let i=0;i<7;i++){
    const f=new T.Mesh(tongue,i%2?gold:amber);
    f.position.set(i?.136*Math.sin(i*2.4):0,.015,i?.136*Math.cos(i*2.4):0);
    fire.add(f);
  }
  const disk=new T.CircleGeometry(1.74,24);
  const glow=new T.Mesh(disk,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 vUv; void main(){ float t=max(0.,1.-length(vUv-.5)*2.); gl_FragColor=vec4(1.,.42,.08,.7*t*t); }'
  }));
  glow.rotation.x=-Math.PI/2;glow.position.y=-.095;fire.add(glow);
  const motes=new T.BufferGeometry(),sparks=new Float32Array(12*3);
  motes.setAttribute('position',new T.BufferAttribute(sparks,3));
  const points=new T.Points(motes,new T.PointsMaterial({color:'#ffd881',size:.025,toneMapped:false}));
  points.frustumCulled=false;fire.add(points);
  return (time,lit,calm)=>{
    fire.visible=lit;
    tent.material.emissive.setRGB(lit ? .18 : .03,lit ? .054 : .013,.004);
    if(!lit)return;
    const t=calm?0:time;
    for(let i=0;i<7;i++){
      const f=fire.children[i],sway=Math.sin(6*t+i*3);
      f.scale.y=(i ? .4 : .55)+.1*Math.sin(8*t+i*4)+.04*sway;
      f.rotation.z=.19*sway-.08;f.rotation.x=.14*Math.cos(4*t+i*1.65);
    }
    const scale=1+.059*Math.sin(t*5.3);glow.scale.set(scale,scale,1);
    points.visible=!calm;
    if(calm)return;
    for(let i=0;i<sparks.length;i+=3){
      const u=(i*.415+t*(.54+.014*i))%1;
      sparks[i]=.11*Math.cos(i*4+u*7)+u*u*.14;
      sparks[i+1]=.17+.96*u;
      sparks[i+2]=.12*Math.sin(i*5+u*8);
    }
    motes.attributes.position.needsUpdate=true;
  };
}

export function createBeachCamp(parent,shore,index){
  const {x,z}=campClearing(index),site=new T.Group();
  site.name=islands[index]+' camp';
  site.position.copy(shore.localToWorld(new T.Vector3(x,groundAt(shore.geometry,x,z),z)));
  site.rotation.y=shore.rotation.y;parent.add(site);site.visible=false;
  const at=(dx,dz)=>site.localToWorld(new T.Vector3(dx,0,dz));
  const seat=at(0,3.92),tent=at(1.36,-1.1);
  let paint=null,lit=false;
  return {
    item:{name:islands[index]+' camp',isle:index},point:seat,tent,
    yaw:site.rotation.y+Math.PI,
    get pitched(){return site.visible;},get lit(){return lit;},
    pitch(){paint??=buildCamp(site);site.visible=true;},
    light(){if(site.visible)lit=!lit;},
    pack(){lit=false;site.visible=false;},
    tick(time,calm){if(site.visible)paint(time,lit,calm);}
  };
}
