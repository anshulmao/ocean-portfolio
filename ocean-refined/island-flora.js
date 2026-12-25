import {seededRandom} from './assets.js';
import {shoreZ,shoreWidth,campDistance} from './reef-regions.js';
import {toWorld,islandScale,laneDistance,cuts} from './island-plan.js';
import {LEAF,BITS} from './island-paint.js';

// Plants. Palms and scrub are templates: a few hundred numbered vertices that the vertex shader bends into a different
// tree for every one it draws. Everything low is laid out leaf by leaf below, on the island's own ground.
export const FRONDS=27,NUTS=9;
// Trunk vertex: (turn, height 0-1). Frond vertex: (along 0-1, across -1..1). Nut vertex: a point on a unit ball.
// part = {0 trunk, 1 frond, 2 nut; rank 0 youngest to 1 oldest; its number; 0}. All levels share the same fronds.
export function palmTemplate(level){
  const [sides,rings,steps,across,nut]=[[11,16,9,2,[7,5]],[9,12,7,2,[5,3]],[7,8,6,1,[5,3]],[5,4,4,1,null]][level];
  const position=[],part=[],index=[],grid=(rows,cols,at,code)=>{
    const first=position.length/3;
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){position.push(...at(i/rows,j/cols));part.push(...code);if(i&&j){const k=first+i*(cols+1)+j;index.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);}}
  };
  grid(rings,sides,(i,j)=>[j,Math.pow(i,level===3?1:1.25),0],[0,0,0,0]);
  for(let f=0;f<FRONDS;f++)grid(steps,across*2,(i,j)=>[i,j*2-1,0],[1,f/(FRONDS-1),f,0]);
  if(nut)for(let n=0;n<NUTS;n++)grid(nut[1],nut[0],(i,j)=>{const a=j*6.2832,b=i*3.14159;return [Math.sin(b)*Math.cos(a),Math.cos(b),Math.sin(b)*Math.sin(a)];},[2,n/(NUTS-1),n,0]);
  return {position:new Float32Array(position),part:new Float32Array(part),index:new Uint16Array(index)};
}
// Scrub: leafy cards spread evenly over a dome in an order that stays even when only the first few are drawn, around a
// dark heart that stops the far side showing through. position = where on the dome, part = {corner x, corner y, number, bulge}.
export function shrubTemplate(cards,bulged){
  const position=[],part=[],index=[];
  for(let j=0,first=0;j<=2;j++)for(let i=0;i<=7;i++){
    const a=i/7*6.2832,b=[0,.62,1.5708][j],k=.74;
    position.push(Math.cos(a)*Math.cos(b)*k,Math.max(.0,Math.sin(b))*k-(j?0:.08),Math.sin(a)*Math.cos(b)*k);part.push(0,0,-1,0);
    if(i&&j){const q=first+j*8+i;index.push(q-9,q-8,q,q-9,q,q-1);}
  }
  for(let n=0;n<cards;n++){
    const a=n*2.39996,y=Math.pow((n*.75487767+.13)%1,.82),ring=Math.sqrt(1-y*y),r=.86+.15*((n*.56984+.4)%1),first=position.length/3;
    const corner=bulged?[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[0,0,1]]:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]];
    for(const [u,v,b] of corner){position.push(Math.cos(a)*ring*r,y*r,Math.sin(a)*ring*r);part.push(u,v,n,b);}
    if(bulged)for(let k=0;k<4;k++)index.push(first+k,first+(k+1)%4,first+4);
    else index.push(first,first+1,first+2,first,first+2,first+3);
  }
  return {position:new Float32Array(position),part:new Float32Array(part),index:new Uint16Array(index)};
}

// Leaves with a fixed place: world position, normal with sway in w, texture place with its layer, tint with shade in alpha.
function leafSet(){
  const position=[],normal=[],place=[],tint=[],index=[];
  const set={
    // What is large enough to be seen from the water never fades with distance: a quarter added to its layer says so.
    lasting:0,
    get count(){return position.length/3;},get size(){return index.length;},index,
    vertex(x,y,z,nx,ny,nz,u,v,layer,[r,g,b]=[1,1,1],shade=1,sway=0){position.push(x,y,z);normal.push(nx,ny,nz,sway);place.push(u,v,layer+set.lasting);tint.push(r*.5,g*.5,b*.5,shade);return position.length/3-1;},
    quad(a,b,c,d){index.push(a,b,c,a,c,d);},
    done(extra={}){
      const signed=new Int8Array(normal.length);
      for(let i=0;i<normal.length;i+=4){const l=127/(Math.hypot(normal[i],normal[i+1],normal[i+2])||1);for(let k=0;k<3;k++)signed[i+k]=normal[i+k]*l;signed[i+3]=Math.min(1,normal[i+3])*127;}
      return {attributes:{position:[new Float32Array(position),3],leafNormal:[signed,4],place:[new Float32Array(place),3],tint:[Uint8Array.from(tint,x=>Math.max(0,Math.min(1,x))*255+.5),4]},
        index:position.length/3>65535?new Uint32Array(index):new Uint16Array(index),...extra};
    }
  };
  return set;
}
// A strap or blade that leaves its base at one slope and bows under its own weight.
function blade(set,[x,y,z],yaw,rise,drop,length,width,steps,box,layer,tint,sway=.5,shade=1){
  const c=Math.cos(yaw),s=Math.sin(yaw),[u0,v0,u1,v1]=box;let px=x,py=y,pz=z,last=null;
  for(let i=0;i<=steps;i++){
    const t=i/steps,a=rise-drop*t*t,dx=c*Math.cos(a),dy=Math.sin(a),dz=s*Math.cos(a),nx=-c*Math.sin(a),ny=Math.cos(a),nz=-s*Math.sin(a),u=u0+(u1-u0)*(.012+.976*t),k=shade*(.55+.45*Math.min(1,t*2.2));
    const row=[-1,1].map(e=>set.vertex(px-s*e*width*.5,py,pz+c*e*width*.5,nx-s*e*.35,ny,nz+c*e*.35,u,e<0?v0:v1,layer,tint,k,sway*t*t));
    if(last)set.quad(last[0],last[1],row[1],row[0]);
    last=row;px+=dx*length/steps;py+=dy*length/steps;pz+=dz*length/steps;
  }
}
// Screw-pine: a cone of prop roots, a forked grey trunk and, at the end of each fork, a spiral of long keeled straps.
export function screwpines(plan,set=leafSet()){
  const {cay}=plan;set.lasting=.25;
  function limb(from,to,r0,r1,sides,color,shade0=.7){
    const d=[to[0]-from[0],to[1]-from[1],to[2]-from[2]],l=Math.hypot(...d),a=Math.abs(d[1]/l)>.95?[1,0,0]:[0,1,0];
    let e=[d[1]*a[2]-d[2]*a[1],d[2]*a[0]-d[0]*a[2],d[0]*a[1]-d[1]*a[0]];const m=Math.hypot(...e);e=e.map(q=>q/m);
    const f=[(d[1]*e[2]-d[2]*e[1])/l,(d[2]*e[0]-d[0]*e[2])/l,(d[0]*e[1]-d[1]*e[0])/l],first=set.count;
    for(let i=0;i<=1;i++)for(let j=0;j<=sides;j++){
      const t=j/sides*6.2832,n=e.map((q,k)=>q*Math.cos(t)+f[k]*Math.sin(t)),r=i?r1:r0,p=i?to:from;
      set.vertex(p[0]+n[0]*r,p[1]+n[1]*r,p[2]+n[2]*r,...n,j/sides*.5,i*l*.9,LEAF.bark,color,i?1:shade0,0);
      if(i&&j){const k=first+i*(sides+1)+j;set.quad(k-sides-2,k-sides-1,k,k-1);}
    }
  }
  for(const plant of plan.screwpines){
    const rand=seededRandom(Math.floor(plant.seed*1e6)+5),[x,y,z]=toWorld(cay,plant.x,plant.y,plant.z),k=plant.size,wood=[.78,.74,.68],root=[.86,.78,.68];
    const neck=[x+(rand()-.5)*.3*k,y+1.15*k,z+(rand()-.5)*.3*k],fork=[neck[0]+(rand()-.5)*.6*k,y+(2+.4*rand())*k,neck[2]+(rand()-.5)*.6*k];
    limb([x,y-.1,z],neck,.1*k,.12*k,6,wood);limb(neck,fork,.12*k,.1*k,6,wood,1);
    for(let i=0;i<9;i++){const a=i*2.4+rand()*.5,r=(.5+.34*rand())*k,h=(.62+.6*rand())*k;limb([x+Math.cos(a)*r,y-.12,z+Math.sin(a)*r],[neck[0]+Math.cos(a)*.06*k,y+h,neck[2]+Math.sin(a)*.06*k],.04*k,.034*k,4,root,.5);}
    const heads=3;
    for(let h=0;h<heads;h++){
      const a=h/heads*6.283+rand(),reach=(.55+.4*rand())*k,top=[fork[0]+Math.cos(a)*reach,fork[1]+(.55+.6*rand())*k,fork[2]+Math.sin(a)*reach];
      limb(fork,top,.085*k,.065*k,5,wood,1);
      for(let i=0;i<22;i++){
        const f=i/22,yaw=a+i*2.2,old=i<3;
        blade(set,[top[0],top[1]-.1*k+.2*f*k,top[2]],yaw,old?-.5:.1+1.25*f,(old?.9:1.75)-.95*f,(1.35-.45*f)*k,.085*k,3,BITS.strap,LEAF.bits,old?[1.5,1.08,.6]:[.92+.3*rand(),1.04+.2*rand(),.86],.3,.62+.38*f);
      }
    }
  }
  return set.done();
}

// Grass, creepers, ferns, seedlings, fallen fronds and loose leaves, and the screw-pines that stand among them.
export function undergrowth(plan,economy,ground){
  const {cay}=plan,set=leafSet(),rand=seededRandom(cay?9311:8117),scale=islandScale(cay),lift=cay?.68:1,items=[];
  const inside=(x,z,k)=>plan.shrubs.some(s=>Math.hypot(s.x-x,s.z-z)*scale<s.r*k)||plan.stones.some(s=>s.r>.2&&Math.hypot(s.x-x,s.z-z)*scale<s.r*1.05);
  const find=(x,z)=>Math.min(99,...plan.finds.map(f=>Math.hypot(f.x-x,f.z-z)*scale)),camp=(x,z)=>campDistance(x,z,cay);
  const grow=(x,v,draw)=>{const z=shoreZ(x,v,cay),y=ground(x,z);if(y*lift>.98)items.push(()=>draw(toWorld(cay,x,y,z),x,z));};
  // Height of the drawn ground at a world offset from a point in island coordinates.
  const cs=Math.cos(.23),sn=Math.sin(.23),under=(x,z,dx,dz)=>cay?ground(x+(-cs*dx+sn*dz)/.64,z+(-sn*dx-cs*dz)/.64)*.68:ground(x+dx,z+dz);
  function cross([x,y,z],size,wide,box,count,lean,tint,sway){
    const turn=rand()*3.14;
    for(let i=0;i<count;i++){
      const a=turn+i*3.1416/count,c=Math.cos(a),s=Math.sin(a),tilt=(rand()-.5)*lean,[u0,v0,u1,v1]=box,w=size*wide*.5,k=[];
      for(const [e,h] of [[-1,0],[1,0],[1,1],[-1,1]])k.push(set.vertex(x+c*w*e-s*tilt*h*size,y-.03+h*size,z+s*w*e+c*tilt*h*size,c*e*.3,1,s*e*.3,e<0?u0+.004:u1-.004,h?v0+.004:v1-.012,LEAF.bits,tint,h?1:.5,h*sway));
      set.quad(...k);
    }
  }
  const lush=()=>[.86+.3*rand(),.92+.22*rand(),.8+.25*rand()];
  for(let n=0;n<(economy?300:620);n++){
    // Half of the grass keeps to the edges of the paths and the camp, where light reaches the ground.
    let x=-48-rand()*126,v=.27+rand()*.6;
    if(n%3===0){x=cuts[n%9/3]+(rand()<.5?-1:1)*(1.7+rand()*1.6)/scale;v=.28+rand()*.27;}
    else if(n%3===1)v=.57+(rand()<.5?-1:1)*(1.5+1.5*rand())/scale/shoreWidth(x,cay);
    const z=shoreZ(x,v,cay);
    if(laneDistance(x,v,cay)<1.05||camp(x,z)<4.5||find(x,z)<.8||inside(x,z,.72))continue;
    const fern=v>.42&&rand()<.42,size=fern?.55+.5*rand():.3+.42*rand();
    if(fern)grow(x,v,at=>cross(at,size,1.05,BITS.fern,2,.5,lush(),.2));else grow(x,v,at=>cross(at,size,1,BITS.grass,economy?2:3,.35,lush(),.5));
  }
  // Morning glory runs down the sand from the scrub, draped over whatever the ground does.
  for(let n=0;n<(economy?34:62);n++){
    const x=-48-rand()*122,v=.2+rand()*.14,z=shoreZ(x,v,cay),size=(1.5+1.5*rand());
    if(Math.sin(x*.29+1.1)+Math.sin(x*.11)<-.2||laneDistance(x,v,cay)<1.5||camp(x,z)<5.6||find(x,z)<1.9||inside(x,z,.9)||!cay&&Math.abs(x+78)<5)continue;
    grow(x,v,([wx,wy,wz],lx,lz)=>{
      const a=rand()*6.283,c=Math.cos(a),s=Math.sin(a),first=set.count,tint=lush(),N=4;
      for(let i=0;i<=N;i++)for(let j=0;j<=N;j++){
        const u=i/N,w=j/N,dx=((u-.5)*c-(w-.5)*s)*size,dz=((u-.5)*s+(w-.5)*c)*size,rim=Math.max(Math.abs(u-.5),Math.abs(w-.5))*2,h=under(lx,lz,dx,dz);
        set.vertex(wx+dx,(h<-1?wy:h)+.03+.09*(1-rim*rim)+.05*Math.sin(i*5+j*3+n),wz+dz,dx*.12,1,dz*.12,u,w,LEAF.vine,tint,.82+.18*(1-rim),.03);
        if(i&&j){const k=first+i*(N+1)+j;set.quad(k-N-2,k-N-1,k,k-1);}
      }
    });
  }
  // Young coconuts: a shock of undivided blades from the husk.
  for(let n=0;n<(economy?12:22);n++){
    const x=-52-rand()*118,v=.3+rand()*.45,z=shoreZ(x,v,cay);
    if(laneDistance(x,v,cay)<1.25||camp(x,z)<5||find(x,z)<1.4||inside(x,z,.9))continue;
    grow(x,v,at=>{const size=.55+.75*rand(),turn=rand()*6,tint=[1.02+.2*rand(),1.06,.8];for(let i=0;i<6;i++)blade(set,at,turn+i*2.4,1.45-.16*i,.5+.16*i,size*(1-.05*i),size*.2,3,BITS.blade,LEAF.bits,tint,.5,.9);});
  }
  // Old fronds lie where they fell, midrib up, the leaflets flat to the sand.
  for(const p of plan.palms){
    if(rand()<(economy?.62:.45))continue;
    const a=rand()*6.283,d=1.1+1.9*rand(),x=p.x+Math.cos(a)*d/scale,z=p.z+Math.sin(a)*d/scale,v=(z-shoreZ(x,0,cay))/shoreWidth(x,cay);
    if(laneDistance(x,v,cay)<1.5||camp(x,z)<6.5||find(x,z)<2.6||inside(x,z,.5))continue;
    grow(x,v,([wx,wy,wz],lx,lz)=>{
      const yaw=rand()*6.283,c=Math.cos(yaw),s=Math.sin(yaw),length=2.6+1.2*rand(),N=7,first=set.count,tint=[1,.98+.1*rand(),1];
      for(let i=0;i<=N;i++)for(let j=0;j<=2;j++){
        const t=i/N,e=j-1,w=.56*Math.min(1,t*4)*(1-.62*Math.max(0,t-.4)/.6),bend=.35*Math.sin(t*2.2),dx=c*length*(t-.5)-s*(e*w+bend),dz=s*length*(t-.5)+c*(e*w+bend),h=under(lx,lz,dx,dz);
        set.vertex(wx+dx,(h<-1?wy:h)+(j===1?.11+.05*Math.sin(t*3):.025),wz+dz,-s*e*.4,1,c*e*.4,t,j===1?1:.76,LEAF.frond,tint,j===1?1:.85,0);
        if(i&&j){const k=first+i*3+j;set.quad(k-4,k-3,k,k-1);}
      }
    });
  }
  // Single dead leaves, curled so that they stand off the ground.
  for(const s of [...plan.shrubs,...plan.palms])for(let k=0;k<(economy?2:4);k++){
    const a=rand()*6.283,d=(s.r?s.r*(.95+.7*rand()):.5+2.6*rand())/scale,x=s.x+Math.cos(a)*d,z=s.z+Math.sin(a)*d,v=(z-shoreZ(x,0,cay))/shoreWidth(x,cay);
    if(rand()<.35||v>.93||find(x,z)<.5)continue;
    grow(x,v,([wx,wy,wz])=>{
      const yaw=rand()*6.283,c=Math.cos(yaw),s=Math.sin(yaw),size=.045+.04*rand(),cell=rand()*4|0,u=cell%2*.25,w=.5+(cell>>1)*.25,tint=[.6+.35*rand(),.58+.3*rand(),.6],q=[];
      for(const [e,f] of [[-1,-1],[1,-1],[1,1],[-1,1]])q.push(set.vertex(wx+(c*e-s*f)*size,wy+.014+.03*Math.abs(e+f)*rand(),wz+(s*e+c*f)*size,e*.25,1,f*.25,u+.125+e*.12,w+.125+f*.12,LEAF.bits,tint,.95,0));
      set.quad(...q);
    });
  }
  for(const draw of items)draw();
  return screwpines(plan,set);
}
