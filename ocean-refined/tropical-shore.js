import * as T from './vendor/three.module.min.js';
import { seededRandom } from './assets.js';

// A scalloped sand spit on the near side of the high island. The leading
// edge stays beyond the swim boundary, including at the lowest tide.
export function tropicalShore(economy) {
  const rand=seededRandom(24087), tau=Math.PI*2;
  const positions=[],colors=[],indices=[],wind=[];
  function vertex(x,y,z,tint,flex=0){
    const index=positions.length/3;
    positions.push(x,y,z);
    colors.push(tint.r,tint.g,tint.b);
    wind.push(flex);
    return index;
  }
  function quad(a,b,c,d){indices.push(a,b,c,a,c,d);}
  const tint=(hex,f=1)=>new T.Color(hex).multiplyScalar(f);
  const beach=(x)=>49+3.6*Math.cos(x*.158)+2*Math.sin(x*.32)+.07*(x+90);
  function terrain(x,v){
    const tip=T.MathUtils.smoothstep(-x,31,61)*(1-T.MathUtils.smoothstep(-x,161,200));
    const knoll=6+3.7*Math.sin(x*.13)+2.1*Math.sin(x*.32+v*11)+1.6*Math.sin(x*.68);
    const height=-1.1+tip*(3.75*T.MathUtils.smoothstep(v,0,.28)+knoll*T.MathUtils.smoothstep(v,.26,.88));
    const z=beach(x)+v*(26+11*tip);
    return [x,height,z];
  }
  const cols=economy?88:146,rows=14;
  for(let i=0;i<=cols;i++){
    const x=-200+169*i/cols;
    for(let j=0;j<=rows;j++){
      const v=j/rows,[,y,z]=terrain(x,v);
      const color=tint('#c69256').lerp(tint('#ffe5aa'),T.MathUtils.smoothstep(y,-.22,.83));
      color.lerp(tint('#526f32'),T.MathUtils.smoothstep(v,.21+.06*Math.sin(x*.4),.38));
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
  const canopy=['#143e2a','#457627','#699636','#285e2a','#397137','#678934','#214f2b'];
  for(let i=0;i<(economy?210:370);i++){
    const x=-52-rand()*132,v=.26+rand()*.72;
    const [,y,z]=terrain(x,v);
    const r=(.8+rand()*2.85)*(.53+v);
    clump(x,y+r*.28,z,r*1.13,r*(.8+rand()*.6),r,tint(canopy[i%canopy.length]));
  }
  for(const [cx,size] of [[-49,1.15],[-74,1.8],[-111,2.8],[-136,2.1],[-168,3.4]]){
    for(let j=0;j<13;j++){
      const x=cx+(rand()-.5)*size*6,r=size*(.18+rand()**2);
      clump(x,r*.3-.15,beach(x)+rand()*6-2,r*1.38,r,r*1.08,tint(j%2?'#988571':'#baac92'));
    }
  }
  stone.dispose();
  function palm(x,v,h,lean){
    const [,y,z]=terrain(x,v),bend=rand()*2-1,spin=rand()*tau;
    const sides=6;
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
    const steps=economy?6:10,n=economy?10:14;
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
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('flex',new T.Float32BufferAttribute(wind,1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
