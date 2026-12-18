import * as T from './vendor/three.module.min.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
import {groundAt,shoreZ} from './tropical-shore.js';
import {createShoreKit} from './diver.js';
import {campDistance} from './reef-regions.js';
import {trail,recovered} from './island-journal.js';

const gold='#ffbc46',wood='#945331',aqua='#49d5be';
function assembly(draw,material){
  const pieces=[];
  const part=(geo,color,x,y,z,turn=0,tilt=0)=>{
    const g=geo.index?geo.toNonIndexed():geo;
    g.deleteAttribute('uv');
    const rgb=new T.Color(color),data=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<data.length;i+=3)rgb.toArray(data,i);
    g.setAttribute('color',new T.BufferAttribute(data,3));
    g.rotateZ(tilt).rotateY(turn).translate(x,y,z);pieces.push(g);
  };
  const box=(x,y,z,w,h,d,c,turn,tilt)=>part(new T.BoxGeometry(w,h,d),c,x,y,z,turn,tilt);
  const post=(x,y,z,r,h,c,tilt=0,r2=r)=>part(new T.CylinderGeometry(r,r2,h,12),c,x,y,z,0,tilt);
  draw(box,post,part);
  return new T.Mesh(mergeGeometries(pieces),material);
}
export function createIslandProps(root,shores,materials){
  const matte=new T.MeshStandardMaterial({vertexColors:true,roughness:.83,emissive:0x060805});
  const bright=new T.MeshStandardMaterial({vertexColors:true,emissive:0x94510a,roughness:.35,metalness:.38});
  const gear=createShoreKit(materials);gear.visible=false;root.add(gear);
  const items=trail.map(item=>{
    const shore=shores[item.isle],z=item.z??shoreZ(item.x,item.v,item.isle);
    const y=item.z?1.58:groundAt(shore.geometry,item.x,z);
    const point=shore.localToWorld(new T.Vector3(item.x,y,z));
    const obj=assembly((box,post,part)=>{
      if(item.kind===0){
        for(let i=-4;i<=4;i++)post(-Math.sin(i*.25)*.23,Math.cos(i*.25)*.23,0,.065,.46,i%2?gold:'#ffe7ac',i*.25,.02);
      }else if(item.kind===1){
        post(0,.2,0,.11,.32,gold,0,.24);
        post(0,.041,0,.25,.06,'#ffe6a4');
        part(new T.TorusGeometry(.06,.026,5,10),gold,0,.42,0);
      }else if(item.kind===2){
        part(new T.TorusGeometry(.27,.037,6,24),gold,0,.26,0);
        for(let i=0;i<4;i++)box(0,.26,0,.035,.44,.04,'#fff4c2',0,i*Math.PI/4);
      }else{
        post(0,.16,0,.115,.32,aqua);
        post(0,.38,0,.052,.16,aqua,0,.093);
        post(0,.48,0,.058,.068,wood);
        post(0,.17,0,.117,.1,'#fff1b9');
      }
    },bright);
    obj.visible=!recovered.has(item.name);
    obj.name=item.name;obj.position.copy(point);root.add(obj);
    return {item,point,obj};
  });
  for(const [index,shore] of shores.entries()){
    const localZ=(x,v)=>shoreZ(x,v,index);
    const landmark=assembly((box,post,part)=>{
      // A weathered trail sign, navigation cairn and a pair of
      // driftwood spars beside the trail to the lookout.
      const ground=(x,v)=>groundAt(shore.geometry,x,localZ(x,v));
      for(const x of [-65,-98,-146]){
        const y=ground(x,.285),z=localZ(x,.285);
        post(x,y+.79,z,.078,1.76,wood);
        box(x,y+1.47,z,1.53,.32,.11,'#21635b',0,.035);
        box(x,y+1.46,z-.07,.6,.046,.03,'#ffeac1');
        for(const side of [-1,1])box(x-.28,y+1.46+side*.056,z-.07,.23,.052,.034,'#ffeac1',0,-side*.46);
      }
      for(let k=0;k<5;k++)post(-100.6,ground(-100.6,.57)+k*.25,localZ(-100.6,.57),.81-k*.125,.31,k%2?'#7b7870':'#baa68a',.04*k);
      for(let k=0;k<3;k++)post(-68+k*.62,ground(-68+k*.62,.18)+.12,localZ(-68+k*.62,.18),.2,2.2,wood,1.51+k*.07,.11);
      for(let i=0;i<120;i++){
        const x=-52-i*.99,v=.23+.041*Math.cos(i*.8),z=localZ(x,v);
        if(campDistance(x,z,index)<3.9)continue;
        const r=.043+.063*(1+Math.cos(i*3.71));
        part(new T.DodecahedronGeometry(r).scale(1,.5,1.36),i%3?'#c9ad82':'#f9d593',x,ground(x,v),z,i*3.1,i*.1);
      }
    },matte);
    shore.add(landmark);
  }
  return {gear,items,animate(time,position){
    for(const {item,obj,point} of items){
      if(!obj.visible)continue;
      obj.position.y=point.y+.51+.09*Math.sin(time*2+item.x);
      obj.rotation.y=Math.atan2(position.x-point.x,position.z-point.z)+.36*Math.sin(time*1.7);
    }
  }};
}
