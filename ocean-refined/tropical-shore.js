import * as T from './vendor/three.module.min.js';
import {surfaceFields,installSurfaceFields} from './shaders.js';
import { seededRandom } from './assets.js';

// Ground is sampled by the walker using the same triangulation as the beach.
import {beach} from './reef-regions.js';
export {beach};
const tipAt=x=>T.MathUtils.smoothstep(-x,31,61)*(1-T.MathUtils.smoothstep(-x,161,200));
export const shoreZ=(x,v)=>beach(x)+v*(26+11*tipAt(x));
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
export function tropicalShore(economy) {
  const rand=seededRandom(24087), tau=Math.PI*2;
  const positions=[],colors=[],indices=[],wind=[],obstacles=[],surface=[],shade=[];
  let kind=0;
  function vertex(x,y,z,tint,flex=0){
    const index=positions.length/3;
    positions.push(x,y,z);
    colors.push(tint.r,tint.g,tint.b);
    wind.push(flex);surface.push(kind);shade.push(0);
    return index;
  }
  function quad(a,b,c,d){indices.push(a,b,c,a,c,d);}
  const tint=(hex,f=1)=>new T.Color(hex).multiplyScalar(f);
  function terrain(x,v){
    const tip=tipAt(x);
    const knoll=4.6+1.9*Math.sin(x*.13)+1.1*Math.sin(x*.29+v*9)+.53*Math.sin(x*.52);
    const height=-1.1+tip*(3.38*T.MathUtils.smoothstep(v,0,.28)+knoll*T.MathUtils.smoothstep(v,.28,.65))*(1-T.MathUtils.smoothstep(v,.72,1));
    const z=shoreZ(x,v);
    return [x,height,z];
  }
  const cols=economy?105:151,rows=22;
  for(let i=0;i<=cols;i++){
    const x=-200+169*i/cols;
    for(let j=0;j<=rows;j++){
      const v=j/rows,[,y,z]=terrain(x,v);
      const color=tint('#c69256').lerp(tint('#ffe5aa'),T.MathUtils.smoothstep(y,-.22,.83));
      color.lerp(tint('#526f32'),T.MathUtils.smoothstep(v,.21+.06*Math.sin(x*.4),.38));
      const trail=Math.min(Math.abs(v-.57)*35,Math.abs(x+98),Math.abs(x+146),Math.abs(x+65));
      color.lerp(tint('#c3a260'),(1-T.MathUtils.smoothstep(trail,.6,2.4))*T.MathUtils.smoothstep(v,.23,.32));
      color.multiplyScalar(.94+.13*rand()-.25*T.MathUtils.smoothstep(v,.23,.34));
      const k=vertex(x,y,z,color);
      if(i&&j)quad(k-rows-2,k-rows-1,k,k-1);
    }
  }
  // Irregular crowns and wave-rounded granite share the same compact mesh.
  const stone=new T.IcosahedronGeometry(1,0),src=stone.getAttribute('position');
  function clump(x,y,z,w,h,d,color){
    const angle=rand()*tau,cs=Math.cos(angle),sn=Math.sin(angle);
    for(let i=0;i<src.count;i++){
      const u=src.getX(i),v=src.getY(i),a=src.getZ(i);
      const light=.79+.38*v+.17*u;
      indices.push(vertex(x+w*(u*cs+a*sn),y+h*(v+.17*u),z+d*(a*cs-u*sn),color.clone().multiplyScalar(light)));
    }
  }
  // Contact shadows and a broken pool of shade beneath each crown.
  // Only touch the small rectangle of terrain vertices below it.
  function cast(x,z,r,dark){
    const left=Math.max(0,Math.floor((x-r+200)*cols/169)),right=Math.min(cols,Math.ceil((x+r+200)*cols/169));
    for(let i=left;i<=right;i++)for(let j=0;j<=rows;j++){
      const n=i*(rows+1)+j,dx=positions[n*3]-x,dz=positions[n*3+2]-z;
      shade[n]=Math.max(shade[n],dark*Math.max(0,1-(dx*dx+dz*dz)/(r*r)));
    }
  }
  kind=1;
  const leaves=seededRandom(88456),sprigs=[];
  const canopy=['#143e2a','#457627','#699636','#285e2a','#397137','#678934','#214f2b'];
  for(let i=0;i<(economy?210:370);i++){
    const x=-52-rand()*132,v=.34+rand()*.5;
    const [,y,z]=terrain(x,v);
    const r=(.8+rand()*2.85)*(.53+v);
    const clear=Math.min(Math.abs(v-.57)*35,Math.abs(x+98),Math.abs(x+146),Math.abs(x+65))-2;
    if(clear<.1)continue;
    const w=Math.min(clear*.78,r);
    if(w>.9)obstacles.push([x,z,w*.84]);
    const height=w*(.88+rand()*.65);
    cast(x,z,w+1.1,.83);
    clump(x,y+w*.18,z,w*.89,height*.88,w*.88,tint(canopy[i%canopy.length],.73));
    // Sprigs break up the outline and catch side light at walking height.
    for(let j=0;j<(economy?8:17);j++){
      const a=j*2.399+i,v=leaves()*1.37-.48,s=Math.sqrt(1-v*v);
      const px=x+w*.76*s*Math.cos(a),pz=z+w*.76*s*Math.sin(a),py=y+w*.22+height*v*.77;
      const c=tint(canopy[(i+j)%7],.6+.52*(v+.5));
      for(let k=-1;k<=1;k++){
        const t=a+k*.88,dx=Math.cos(t),dz=Math.sin(t),r=(.16+leaves()*.34)*Math.min(1.65,w);
        const h=(leaves()-.26)*r,mid=py+.31*r+h*.63;
        const base=vertex(px,py,pz,c),l=vertex(px+dx*r*.57-dz*r*.29,mid,pz+dz*r*.57+dx*r*.29,c,.055);
        const tip=vertex(px+dx*r,py+h,pz+dz*r,c.clone().multiplyScalar(1.63),.092);
        const edge=vertex(px+dx*r*.57+dz*r*.29,mid-r*.09,pz+dz*r*.57-dx*r*.29,c,.055);
        sprigs.push(base,l,tip,base,tip,edge);
      }
    }
  }
  kind=2;
  for(const [cx,size] of [[-49,1.15],[-74,1.8],[-111,2.8],[-136,2.1],[-168,3.4]]){
    for(let j=0;j<13;j++){
      const x=cx+(rand()-.5)*size*6,r=size*(.18+rand()**2);
      clump(x,r*.3-.15,beach(x)+rand()*6-2,r*1.38,r,r*1.08,tint(j%2?'#988571':'#baac92'));
    }
  }
  stone.dispose();
  function palm(x,v,h,lean){
    const [,y,z]=terrain(x,v),bend=rand()*2-1,spin=rand()*tau;
    kind=3;
    cast(x+lean-1.4,z-1,h*.37,.78);cast(x,z,1.7,.96);
    obstacles.push([x,z,.46]);
    const sides=economy?7:11;
    for(let k=0;k<=10;k++){
      const t=k/10,r=(.18+.12*(1-t)**2)*h/13;
      for(let j=0;j<sides;j++){
        const a=j*tau/sides;
        const bark=tint(k%2?'#775334':'#93704b',1+.36*Math.sin(a));
        const o=vertex(x+lean*(2*t-t*t)+Math.cos(a)*r,y-.48+t*h,z+bend*t*t+Math.sin(a)*r,bark,t*t*.25);
        if(k){const next=o+(j===sides-1?1-sides:1);quad(o-sides,o,next,next-sides);}
      }
    }
    // Each frond has a central rib, folded pinnae and a drooping tip.
    kind=4;
    const steps=economy?8:15,n=economy?11:16;
    for(let i=0;i<n;i++){
      const a=spin+i*2.4,dx=Math.cos(a),dz=Math.sin(a),tier=i/n;
      const length=(.35+.13*rand())*h*(1-.32*tier);
      const rise=.34+.66*tier,drop=.95-.48*tier+rand()*.17;
      const base=tint(['#37621a','#62912d','#83aa38','#395e23'][i%4],.7+.55*tier);
      for(let j=0;j<=steps;j++){
        const t=j/steps,reach=length*t;
        const width=length*(.122+.034*Math.sin(j*4.5))*Math.sin(t*3.12)**.66;
        const mid=y+h-.5+length*(rise*t-drop*t*t);
        for(let k=-1;k<=1;k++){
          const px=x+lean+dx*reach-dz*width*k,pz=z+bend+dz*reach+dx*width*k;
          const o=vertex(px,mid-Math.abs(k)*width*.76,pz,base.clone().multiplyScalar((.63+.54*t)*(k===0?1.38:1)),.25+t*t*.6);
          if(k>-1&&j)quad(o-4,o-3,o,o-1);
        }
      }
    }
  }
  for(const [x,h,lean] of [[-49,13,5.5],[-52,17,1.8],[-56,10,-3],[-68,16,-4],[-70,12,3],[-85,22,6],[-87,15,-2],[-96,18,-6],[-104,13,2],[-111,24,-4],[-125,18,5],[-127,14,-2],[-144,19,3],[-159,22,-4]]){
    palm(x,.21+.09*rand(),h,lean);
  }
  for(let n=0;n<(economy?11:22);n++)palm(-58-rand()*110,.37+rand()*.51,8+rand()*10,rand()*8-4);
  const geo=new T.BufferGeometry();
  kind=4;
  // Split leaves along the margins of the ridge paths, in the existing draw.
  for(let j=0;j<(economy?72:152);j++){
    let x=-55-117*rand(),v=.57+(j%2?-1:1)*(.071+.05*rand());
    if(j%3===0){x=[-65,-98,-146][j%9/3]+(j%2?-1:1)*(2+rand());v=.31+.2*rand();}
    const [,y,z]=terrain(x,v),size=.38+.91*rand();
    for(let k=0;k<8;k++){
      const a=2.4*k+j,dx=Math.cos(a),dz=Math.sin(a),r=size*(.34+.65*rand());
      const c=tint(canopy[(j+k)%7],1.5),mid=y+size*(.37+.45*rand());
      const base=vertex(x,y-.2,z,c),left=vertex(x+dx*r*.5-dz*.14,mid,z+dz*r*.5+dx*.14,c,.07);
      const right=vertex(x+dx*r*.5+dz*.14,mid,z+dz*r*.5-dx*.14,c,.07);
      const tip=vertex(x+dx*r,mid+.23-r*.32,z+dz*r,c.multiplyScalar(1.52),.13);
      quad(base,left,tip,right);
    }
  }
  geo.userData={cols,rows,obstacles,baseCount:indices.length};
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('surfaceKind',new T.Float32BufferAttribute(surface,1));
  geo.setAttribute('canopyShade',new T.Float32BufferAttribute(shade,1));
  geo.setAttribute('flex',new T.Float32BufferAttribute(wind,1));
  geo.setIndex(indices.concat(sprigs));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// Generate the shore buffers and texture data in parallel with WebGL startup.
// Transfer ownership, so the render thread never copies the large arrays.
if(globalThis.WorkerGlobalScope && self instanceof globalThis.WorkerGlobalScope){
  self.onmessage=({data:economy})=>{
    const geo=tropicalShore(economy),fields=surfaceFields();
    const attributes=Object.entries(geo.attributes).map(([name,a])=>[name,a.array,a.itemSize]);
    const index=geo.index.array;
    self.postMessage({fields,attributes,index,grid:geo.userData},
      [...fields.map(a=>a.buffer),...attributes.map(a=>a[1].buffer),index.buffer]);
  };
}
export function prepareShore(economy){
  return new Promise(resolve=>{
    let worker,timer;
    function finish(geo){
      clearTimeout(timer);worker?.terminate();resolve(geo);
    }
    try{
      worker=new Worker(new URL('./tropical-shore.js',import.meta.url),{type:'module'});
      timer=setTimeout(()=>finish(null),1800);
      worker.onerror=()=>finish(null);
      worker.onmessage=({data})=>{
        const geo=new T.BufferGeometry();
        for(const [name,array,size] of data.attributes)geo.setAttribute(name,new T.BufferAttribute(array,size));
        geo.setIndex(new T.BufferAttribute(data.index,1));geo.userData=data.grid;
        installSurfaceFields(data.fields);
        finish(geo);
      };
      worker.postMessage(economy);
    }catch{finish(null);}
  });
}
