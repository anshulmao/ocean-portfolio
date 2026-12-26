import * as T from './vendor/three.module.min.js';

// Paper lanterns, one for each thing found, let go from the beach when the last one is picked up. One draw call, no
// lights, and gone within a minute.
export const lanterns=7,life=48;
const {clamp,smoothstep}=T.MathUtils;

// Where lantern i is, t seconds after the first: how far ahead of the visitor and to the side it started, how far it has
// risen and drifted out to sea, and how large it is. With reduced motion they hang still where they would soon be.
export function flight(i,t,calm){
  const age=calm?8+i*.9:t-i*.6,rise=Math.max(0,age);
  return {
    ahead:5.4+(i*2.3%3.6),side:(i-(lanterns-1)/2)*1.15+Math.sin(i*2.4)*.35,
    up:.2+rise*.26+rise*rise*.016,out:rise*rise*.011,sway:calm?0:Math.sin(rise*.7+i*1.9)*.24*smoothstep(rise,0,3),
    tilt:calm?0:Math.sin(rise*.9+i*2.7)*.07,turn:i*1.3+(calm?0:rise*.16),
    size:clamp(calm?1:age/1.1,0,1)
  };
}
export const fade=(t,calm)=>(calm?smoothstep(t,0,1.4):1)*(1-smoothstep(t,life-7,life));

// Warm at the open foot, pale at the crown, with folds that catch a little more or less of the light inside.
function paper(){
  const profile=[[.15,0],[.2,.1],[.235,.29],[.215,.45],[.1,.55],[0,.57]].map(([r,y])=>new T.Vector2(r,y));
  const shape=new T.LatheGeometry(profile,9).toNonIndexed(),at=shape.attributes.position,colors=[];
  const foot=new T.Color('#ffe7a0'),body=new T.Color('#ffb45e'),crown=new T.Color('#f3c890'),c=new T.Color();
  for(let v=0;v<at.count;v++){
    const f=v-v%3,y=at.getY(v)/.57,fold=.93+.07*Math.cos(Math.atan2(at.getZ(f)+at.getZ(f+1),at.getX(f)+at.getX(f+1))*9);
    c.lerpColors(y<.4?foot:body,y<.4?body:crown,y<.4?y/.4:(y-.4)/.6).multiplyScalar(fold);
    colors.push(c.r,c.g,c.b);
  }
  shape.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  shape.deleteAttribute('normal');shape.deleteAttribute('uv');
  return shape;
}

// They start round the place the visitor looks at. `floor` gives the ground there and `sea` the way out over the water.
export function releaseLanterns(root,{x,z,yaw,floor,sea}){
  const material=new T.MeshBasicMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,toneMapped:false});
  const mesh=new T.InstancedMesh(paper(),material,lanterns),place=new T.Object3D();
  mesh.name='Lanterns';mesh.frustumCulled=false;root.add(mesh);
  const starts=Array.from({length:lanterns},(_,i)=>{
    const {ahead,side}=flight(i,0,false),px=x+Math.sin(yaw)*ahead-Math.cos(yaw)*side,pz=z+Math.cos(yaw)*ahead+Math.sin(yaw)*side;
    return [px,Math.max(0,floor(px,pz)),pz];
  });
  let t=0;
  function end(){root.remove(mesh);mesh.geometry.dispose();material.dispose();mesh.dispose();}
  // Returns false once they are gone.
  function tick(dt,calm){
    t+=dt;
    if(t>=life){end();return false;}
    starts.forEach(([px,py,pz],i)=>{
      const f=flight(i,t,calm);
      place.position.set(px+sea[0]*f.out+f.sway,py+f.up,pz+sea[1]*f.out);
      place.rotation.set(f.tilt,f.turn,f.tilt*.6);place.scale.setScalar(Math.max(.001,f.size)*1.15);
      place.updateMatrix();mesh.setMatrixAt(i,place.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;material.opacity=fade(t,calm);
    return true;
  }
  tick(0,false);
  return {tick,end};
}
