import * as T from './vendor/three.module.min.js';
import {surfaceFields,installSurfaceFields} from './shaders.js';
import { seededRandom } from './assets.js';

// Ground is sampled by the walker using the same triangulation as the beach.
import {beach,shoreZ,islandHeight,campDistance} from './reef-regions.js';
export {beach,shoreZ};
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
export function tropicalShore(economy,cay=false) {
  const rand=seededRandom(cay?41029:24087), tau=Math.PI*2;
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
    return [x,islandHeight(x,v,cay),shoreZ(x,v,cay)];
  }
  const cols=economy?113:157,rows=economy?23:29;
  for(let i=0;i<=cols;i++){
    const x=-200+169*i/cols;
    for(let j=0;j<=rows;j++){
      const v=j/rows,[,y,z]=terrain(x,v);
      const color=tint('#c69256').lerp(tint('#ffe5aa'),T.MathUtils.smoothstep(y,-.22,.83));
      color.lerp(tint('#526f32'),T.MathUtils.smoothstep(v,.21+.06*Math.sin(x*.4),.38));
      const clearing=campDistance(x,z,cay);
      color.lerp(tint('#f3d9a5'),1-T.MathUtils.smoothstep(clearing,3.8,5.9));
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
  const canopy=cay ? ['#173b32','#478345','#71a447','#356345','#41743b','#8b9f47','#254934']
    : ['#133b27','#437536','#7f9632','#285e2a','#517a2a','#859435','#1d5438'];
  for(let i=0;i<(economy?210:370);i++){
    const x=-52-rand()*132,v=.34+rand()*.5;
    const [,y,z]=terrain(x,v);
    const r=(.8+rand()*2.85)*(.53+v);
    const clear=Math.min(Math.abs(v-.57)*35,Math.abs(x+98),Math.abs(x+146),Math.abs(x+65))-2;
    if(clear<.1)continue;
    const w=Math.min(clear*.78,r,(campDistance(x,z,cay)-4.4)/(cay ? .64 : 1));
    if(w<.16)continue;
    if(w>.9)obstacles.push([x,z,w*.84]);
    const height=w*(.96+rand()*.78);
    cast(x,z,w+1.1,.83);
    clump(x,y+w*.18,z,w*.89,height*.88,w*.88,tint(canopy[i%canopy.length],.87));
    // Break up the triangular silhouette with crowns on the upper branches.
    if(w>1.5)clump(x+w*.4,y+height*.77,z+w*.22,w*.6,height*.45,w*.64,tint(canopy[(i+2)%7],.87));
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
      const z=beach(x,cay)+rand()*6-2;
      if(campDistance(x,z,cay)<4.3+r*1.4 || !cay&&Math.abs(x+78)<4.4&&z>40&&z<61)continue;
      clump(x,r*.3-.15,z,r*1.38,r,r*1.08,tint(j%2?'#988571':'#baac92'));
      if(r>.3&&campDistance(x,z,cay)>5+r*1.4)obstacles.push([x,z,r*1.08]);
    }
  }
  stone.dispose();
  function palm(x,v,h,lean){
    const [,y,z]=terrain(x,v),bend=rand()*2-1,spin=rand()*tau;
    // Keep a clear view out from the tent, and off the two trailheads.
    if(campDistance(x,z,cay)<5 || Math.abs(x+78)<1.8&&v<.26)return;
    kind=3;
    cast(x+lean-1.4,z-1,h*.37,.78);cast(x,z,1.7,.96);
    obstacles.push([x,z,.46]);
    const sides=economy?7:10;
    for(let k=0;k<=10;k++){
      const t=k/10,r=(.165+.15*(1-t)**3+.065*t**14+.009*Math.cos(k*4))*h/13;
      for(let j=0;j<sides;j++){
        const a=j*tau/sides;
        const bark=tint(k>8?'#6b7136':k%2?'#947054':'#a88563',1+.31*Math.sin(a));
        const o=vertex(x+lean*(2*t-t*t)+Math.cos(a)*r,y-.48+t*h,z+bend*t*t+Math.sin(a)*r,bark,t*t*.25);
        if(k){const next=o+(j===sides-1?1-sides:1);quad(o-sides,o,next,next-sides);}
      }
    }
    // A spine with paired, swept-back leaflets. Keep the gaps physical:
    // the low sun can shine through without alpha maps or added draw calls.
    kind=4;
    const nearBeach=v<.34,steps=nearBeach?(economy?8:12):6,n=nearBeach?(economy?13:17):9;
    const crowns=seededRandom(Math.floor((x+211)*941));
    for(let i=0;i<n;i++){
      const angle=spin+i*2.4,dx=Math.cos(angle),dz=Math.sin(angle),tier=i/n;
      const length=(.38+.09*crowns())*h*(1-.38*tier);
      const rise=.46+.68*tier,drop=1.04-.68*tier+crowns()*.11;
      const bow=(crowns()-.5)*length*.34;
      const hue=i===0?'#967639':['#2e651e','#628836','#7f9e3a','#417229'][i%4];
      const base=tint(hue,.76+.54*tier);
      function blade(t,across,down,light){
        const u=length*t,w=bow*t*t+across;
        return vertex(x+lean+dx*u-dz*w,y+h-.48+length*t*(rise-drop*t)-down,
          z+bend+dz*u+dx*w,base.clone().multiplyScalar(light),.25+t*t*.55);
      }
      let prev,edge;
      for(let j=0;j<=steps;j++){
        const t=j/steps,w=length*(1-t)*.015,lit=.77+.38*t;
        const a=blade(t,0,0,lit*1.34),b=blade(t,w,.22*w,lit);
        if(j){
          quad(prev,edge,b,a);
          for(const side of [-1,1]){
            const middle=t-.5/steps;
            const lengthAcross=length*(.105+.033*crowns())*Math.sin(middle*Math.PI)**.69;
            const sweep=.088*Math.sin(middle*Math.PI);
            const down=lengthAcross*(.47+.45*crowns());
            const corner=blade(middle+sweep-.33/steps,side*lengthAcross*.88,down*.7,lit*(side>0 ? .93 : .76));
            const tip=blade(middle+sweep+.42/steps,side*lengthAcross,down,lit*.87);
            quad(prev,corner,tip,a);
          }
        }
        prev=a;edge=b;
      }
    }
    if(nearBeach){
      kind=3;
      for(let n=0;n<3;n++){
        const a=spin+n*2.094;
        clump(x+lean+.24*Math.cos(a),y+h-.71-.10*n,z+bend+.24*Math.sin(a),.16,.22,.17,tint('#9c803f'));
      }
    }
  }
  for(const [x,h,lean] of [[-49,13,5.5],[-52,17,1.8],[-56,10,-3],[-66,16,-4],[-71,12,3],[-82,19,4],[-84,15,-2],[-96,18,-6],[-104,13,2],[-111,24,-4],[-125,18,5],[-127,14,-2],[-144,19,3],[-159,22,-4]]){
    palm(cay?-210-x:x,.21+.09*rand(),cay?h*.79:h,lean);
  }
  for(let n=0;n<(economy?11:22);n++)palm(-58-rand()*110,.37+rand()*.51,8+rand()*10,rand()*8-4);
  const geo=new T.BufferGeometry();
  // Creeping beach morning glory and upright pandan rosettes follow
  // distinct tide bands. Kept in the canopy batch, not a transparent layer.
  const flora=seededRandom(cay?4620:2769);
  function leaf(x,y,z,angle,length,width,rise,dip,palette){
    const c=Math.cos(angle),s=Math.sin(angle),color=tint(palette);
    let previous;
    for(let i=0;i<=4;i++){
      const u=i/4,w=width*(.024+.976*Math.sin(Math.PI*u)**.72);
      const px=x+c*length*u,pz=z+s*length*u,py=y+rise*u-dip*u*u;
      const set=[vertex(px-s*w,py-w*.25,pz+c*w,color.clone().multiplyScalar(.83),u*u*.16),
        vertex(px,py,pz,color.clone().multiplyScalar(1.13),u*u*.19),
        vertex(px+s*w,py-w*.2,pz-c*w,color,u*u*.16)];
      if(previous){quad(previous[0],previous[1],set[1],set[0]);quad(previous[1],previous[2],set[2],set[1]);}
      previous=set;
    }
  }
  for(let j=0;j<(economy?37:68);j++){
    const x=-46-flora()*133,v=j%3===0?.33+flora()*.18:.15+flora()*.1;
    const [,y,z]=terrain(x,v);
    const clear=campDistance(x,z,cay)>6.7&&Math.min(Math.abs(x+65),Math.abs(x+98),Math.abs(x+146))>2.5;
    if(!clear||y<.38||!cay&&Math.abs(x+78)<5&&z<57)continue;
    const base=flora()*tau;
    kind=4;
    if(j%3===0){
      for(let k=0;k<7;k++)leaf(x,y+.1,z,base+k*2.399,.62+flora()*.79,.065+flora()*.043,.84+flora()*.75,.35+flora()*.22,
        k%2?'#688e42':'#477047');
      // The bigger clump is a solid obstacle just as the nearby shrubs are.
      obstacles.push([x,z,.48]);
    }else{
      for(let k=0;k<5;k++){
        const a=base+k*2.399,l=.25+flora()*.45;
        leaf(x,y+.035,z,a,l,.08+flora()*.035,.27,.16,k%2?'#4e8442':'#6f9e4a');
      }
      if(j%4!==0)continue;
      kind=1;
      const petals=['#d086b6','#edacd3','#edbadb'];
      for(let k=0;k<5;k++){
        const a=base+k*tau/5,b=a+.43,d=a-.43,m=y+.17;
        const i=vertex(x,m,z,tint('#8d507c')),l=vertex(x+Math.cos(b)*.115,m+.04,z+Math.sin(b)*.115,tint(petals[k%3]));
        const mid=vertex(x+Math.cos(a)*.15,m+.07,z+Math.sin(a)*.15,tint(petals[(k+1)%3]));
        const r=vertex(x+Math.cos(d)*.115,m+.035,z+Math.sin(d)*.115,tint(petals[k%3]));
        quad(i,l,mid,r);
      }
    }
  }
  kind=4;
  // Split leaves along the margins of the ridge paths, in the existing draw.
  for(let j=0;j<(economy?72:152);j++){
    let x=-55-117*rand(),v=.57+(j%2?-1:1)*(.071+.05*rand());
    if(j%3===0){x=[-65,-98,-146][j%9/3]+(j%2?-1:1)*(2+rand());v=.31+.2*rand();}
    const [,y,z]=terrain(x,v),size=.38+.91*rand();
    if(campDistance(x,z,cay)<4.6)continue;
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

// Send the exact texture fields first: sky/water shader work can start
// on the main thread while the worker is still generating the shore mesh.
// They are the same at every detail level, so they do not wait to be told it.
if(globalThis.WorkerGlobalScope && self instanceof globalThis.WorkerGlobalScope){
  const fields=surfaceFields();
  self.postMessage({fields},fields.map(a=>a.buffer));
  self.onmessage=({data:economy})=>{
    const geo=tropicalShore(economy);
    const attributes=Object.entries(geo.attributes).map(([name,a])=>[name,a.array,a.itemSize]);
    const index=geo.index.array;
    self.postMessage({attributes,index,grid:geo.userData},
      [...attributes.map(a=>a[1].buffer),index.buffer]);
  };
}
export function prepareShore(economy){
  let receiveFields,receiveGeometry,worker,timer;
  const fields=new Promise(resolve=>{receiveFields=resolve;});
  const geometry=new Promise(resolve=>{receiveGeometry=resolve;});
  function finish(geo){
    clearTimeout(timer);worker?.terminate();receiveFields(false);receiveGeometry(geo);
  }
  try{
    // The published page starts the worker from its head (tools/bundle-ocean.mjs), before the scripts arrive, and keeps
    // what it has sent by now.
    const started=globalThis.oceanShoreWorker;
    if(started?.failed)throw Error('The shore worker did not start');
    worker=started?.worker??new Worker(new URL('./tropical-shore.js',import.meta.url),{type:'module'});
    timer=setTimeout(()=>finish(null),1800);
    worker.onerror=()=>finish(null);
    const receive=({data})=>{
      try{
        if(data.fields){
          installSurfaceFields(data.fields);receiveFields(true);return;
        }
        const geo=new T.BufferGeometry();
        for(const [name,array,size] of data.attributes)geo.setAttribute(name,new T.BufferAttribute(array,size));
        geo.setIndex(new T.BufferAttribute(data.index,1));geo.userData=data.grid;
        finish(geo);
      }catch{finish(null);}
    };
    worker.onmessage=receive;started?.sent.forEach(receive);
    worker.postMessage(economy);
  }catch{finish(null);}
  return {fields,geometry};
}
