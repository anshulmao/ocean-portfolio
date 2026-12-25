import {seededRandom} from './assets.js';
import {shoreZ} from './reef-regions.js';
import {toWorld,turnToWorld,islandScale,laneDistance} from './island-plan.js';

// Granite, driftwood and the small hard things along a beach, as one kind of mesh: world position, normal, a tint with
// contact shade in alpha, and a surface code {texture layer, gloss, lamp glow, metal}. No Three.js, so a worker can build it.
export const BARE=0,ROCK=1,WOOD=2,FOREST=3,GLASS=4,SHADE=5;
export function solidSet(){
  const position=[],normal=[],tint=[],surf=[],uv=[],index=[];
  return {
    get count(){return position.length/3;},get size(){return index.length;},index,position,normal,
    vertex(x,y,z,nx,ny,nz,[r,g,b],{shade=1,layer=BARE,gloss=0,glow=0,metal=0,u=0,v=0}={}){
      position.push(x,y,z);normal.push(nx,ny,nz);tint.push(r,g,b,shade);surf.push(layer/255,gloss,glow,metal);uv.push(u,v);
      return position.length/3-1;
    },
    quad(a,b,c,d){index.push(a,b,c,a,c,d);},
    done(extra={}){
      const byte=list=>Uint8Array.from(list,x=>Math.max(0,Math.min(1,x))*255+.5),signed=new Int8Array(normal.length/3*4);
      for(let i=0,k=0;i<normal.length;i+=3,k+=4){const l=127/(Math.hypot(normal[i],normal[i+1],normal[i+2])||1);signed[k]=normal[i]*l;signed[k+1]=normal[i+1]*l;signed[k+2]=normal[i+2]*l;}
      return {attributes:{position:[new Float32Array(position),3],normal:[signed,4],tint:[byte(tint),4],surf:[byte(surf),4],uv:[new Float32Array(uv),2]},
        index:position.length/3>65535?new Uint32Array(index):new Uint16Array(index),...extra};
    }
  };
}
export const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
function lattice(i,j,k,s){let h=Math.imul(i,374761393)^Math.imul(j,668265263)^Math.imul(k,1274126177)^Math.imul(s,69069);h=Math.imul(h^h>>>13,1274126177);return ((h^h>>>16)>>>0)/2147483648-1;}
export function noise(x,y,z,s){
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),f=x-i,g=y-j,h=z-k,u=f*f*(3-2*f),v=g*g*(3-2*g),w=h*h*(3-2*h);
  const l=(a,b,t)=>a+(b-a)*t;
  return l(l(l(lattice(i,j,k,s),lattice(i+1,j,k,s),u),l(lattice(i,j+1,k,s),lattice(i+1,j+1,k,s),u),v),
    l(l(lattice(i,j,k+1,s),lattice(i+1,j,k+1,s),u),l(lattice(i,j+1,k+1,s),lattice(i+1,j+1,k+1,s),u),v),w);
}
// An evenly divided ball: twenty faces, each cut into f squared.
const balls=new Map();
export function ball(f){
  if(balls.has(f))return balls.get(f);
  const p=(1+Math.sqrt(5))/2,corner=[[-1,p,0],[1,p,0],[-1,-p,0],[1,-p,0],[0,-1,p],[0,1,p],[0,-1,-p],[0,1,-p],[p,0,-1],[p,0,1],[-p,0,-1],[-p,0,1]];
  const face=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  const seen=new Map(),points=[],index=[];
  const point=(x,y,z)=>{const l=Math.hypot(x,y,z),key=Math.round(x/l*4096)+','+Math.round(y/l*4096)+','+Math.round(z/l*4096);if(!seen.has(key)){seen.set(key,points.length);points.push([x/l,y/l,z/l]);}return seen.get(key);};
  for(const [a,b,c] of face){
    const at=(i,j)=>{const k=f-i-j,A=corner[a],B=corner[b],C=corner[c];return point(A[0]*k+B[0]*i+C[0]*j,A[1]*k+B[1]*i+C[1]*j,A[2]*k+B[2]*i+C[2]*j);};
    for(let i=0;i<f;i++)for(let j=0;j<f-i;j++){index.push(at(i,j),at(i+1,j),at(i,j+1));if(i+j<f-1)index.push(at(i+1,j),at(i+1,j+1),at(i,j+1));}
  }
  const made={points,index};balls.set(f,made);return made;
}
const granite=[[.40,.355,.32],[.45,.385,.335],[.345,.325,.31],[.43,.39,.355]];

// A boulder is a rounded block: a squarish ball, sliced by a few old fractures whose edges have since worn round, with
// rain grooves down its flanks and a joint or two. It sits a third of the way into the ground.
function boulder(set,stone,f,cay){
  const {seed,sx,sy,sz,yaw,tip,r}=stone,rand=seededRandom(seed*7919+13),{points,index}=ball(f);
  const planes=Array.from({length:4+Math.floor(rand()*3)},()=>{const a=rand()*6.283,y=rand()*1.3-.45,l=Math.hypot(1,y);return [Math.cos(a)/l,y/l,Math.sin(a)/l,.7+.24*rand()];});
  const joints=Array.from({length:r>.55?2:1},()=>{const a=rand()*6.283,y=(rand()-.5)*.9,l=Math.hypot(1,y);return [Math.cos(a)/l,y/l,Math.sin(a)/l,(rand()-.5)*.9];});
  const square=2.35+rand()*.8,flutes=5+Math.floor(rand()*4),worn=r>.5?.05:.02,c=Math.cos(yaw),s=Math.sin(yaw),ct=Math.cos(tip),st=Math.sin(tip);
  const color=granite[seed%4],lift=.9+.2*rand(),first=set.count;
  const [ox,oy,oz]=toWorld(cay,stone.x,stone.y,stone.z),cy=oy+sy*(stone.sunk??(stone.big?.3:.36)),bury=oy-r*.22-.08;
  for(const [x,y,z] of points){
    let d=1/Math.pow(Math.abs(x)**square+Math.abs(y)**square+Math.abs(z)**square,1/square);
    for(const [a,b,e,h] of planes){const k=x*a+y*b+z*e;if(k>.12){const q=h/k,m=Math.max(0,.16-Math.abs(d-q))/.16;d=Math.min(d,q)-m*m*.04;}}
    d*=1+.085*noise(x*1.7,y*1.7,z*1.7,seed)+.05*noise(x*4.3,y*4.3,z*4.3,seed)+(f>4?.022*noise(x*9.7,y*9.7,z*9.7,seed):0);
    let hollow=0;
    if(f>2){
      const side=1-Math.abs(y)**1.6,groove=smooth(.25,.95,Math.sin(Math.atan2(z,x)*flutes+2.6*noise(x*1.4,y*.5,z*1.4,seed+9)))*side*smooth(-.35,.2,y);
      hollow+=groove*.55;d-=groove*worn;
      for(const [a,b,e,q] of joints){const k=(x*a+y*b+z*e-q+.09*noise(x*3,y*3,z*3,seed+4))/(f>4?.045:.075),g=Math.exp(-k*k);hollow+=g*.9;d-=g*worn*1.3;}
    }
    const px=x*d*sx,py=y*d*sy,pz=z*d*sz,ty=py*ct-px*st,tx=px*ct+py*st;let wy=cy+ty;
    // A slab is worn flat on top.
    if(stone.top)wy=Math.min(wy,oy+stone.top+.006*noise(tx*9,3,pz*9,seed));
    const shade=(.4+.6*smooth(-.1,.55*sy+.1,wy-oy))*(1-.5*Math.min(1,hollow))*(.86+.14*smooth(-.4,.5,y));
    const warm=1+.1*noise(x*2.3,y*2.3,z*2.3,seed+21);
    set.vertex(ox+tx*c+pz*s,wy,oz-tx*s+pz*c,0,0,0,[color[0]*lift*warm,color[1]*lift,color[2]*lift*(2-warm)],{shade,layer:ROCK});
  }
  for(let i=0;i<index.length;i+=3){
    const a=first+index[i],b=first+index[i+1],e=first+index[i+2],p=set.position,n=set.normal;
    if(p[a*3+1]<bury&&p[b*3+1]<bury&&p[e*3+1]<bury)continue;
    const ux=p[b*3]-p[a*3],uy=p[b*3+1]-p[a*3+1],uz=p[b*3+2]-p[a*3+2],vx=p[e*3]-p[a*3],vy=p[e*3+1]-p[a*3+1],vz=p[e*3+2]-p[a*3+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    for(const k of [a,b,e]){n[k*3]+=nx;n[k*3+1]+=ny;n[k*3+2]+=nz;}
    set.index.push(a,b,e);
  }
}
// A bent, tapering tube with closed ends, for logs, branches, coral, roots and rope.
export function tube(set,points,radii,sides,color,{layer=WOOD,wobble=0,seed=1,gloss=0,shade=()=>1,grain=1.1,cap=true}={}){
  const rows=points.length,first=set.count;let along=0;
  let fx=0,fy=1,fz=0;
  points.forEach((p,i)=>{
    const a=points[Math.max(0,i-1)],b=points[Math.min(rows-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])||1,tx=(b[0]-a[0])/l,ty=(b[1]-a[1])/l,tz=(b[2]-a[2])/l;
    if(!i&&Math.abs(ty)>.9){fx=1;fy=0;}
    const k=fx*tx+fy*ty+fz*tz;fx-=k*tx;fy-=k*ty;fz-=k*tz;const m=Math.hypot(fx,fy,fz)||1;fx/=m;fy/=m;fz/=m;
    const gx=ty*fz-tz*fy,gy=tz*fx-tx*fz,gz=tx*fy-ty*fx;
    if(i)along+=Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1],p[2]-points[i-1][2]);
    for(let j=0;j<=sides;j++){
      const t=j/sides*6.2832,c=Math.cos(t),s=Math.sin(t),nx=fx*c+gx*s,ny=fy*c+gy*s,nz=fz*c+gz*s;
      const r=radii[i]*(1+wobble*noise((j%sides)*1.7,i*1.3,3,seed)),tone=1+.16*noise((j%sides)*.9,i*.7,8,seed);
      set.vertex(p[0]+nx*r,p[1]+ny*r,p[2]+nz*r,nx,ny,nz,color.map(q=>q*tone),{layer,gloss,shade:shade(ny,p[1]+ny*r),u:along*grain,v:j/sides*Math.max(1,Math.round(radii[0]*7))*.5});
      if(i&&j){const k0=first+i*(sides+1)+j;set.quad(k0-sides-2,k0-sides-1,k0,k0-1);}
    }
  });
  if(cap)for(const end of [0,rows-1]){
    const p=points[end],q=points[end?rows-2:1],l=Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])||1,n=[(p[0]-q[0])/l,(p[1]-q[1])/l,(p[2]-q[2])/l],from=first+end*(sides+1);
    const look={layer,shade:.8,u:.3,v:.3},hub=set.vertex(p[0]+n[0]*radii[end]*.15,p[1]+n[1]*radii[end]*.15,p[2]+n[2]*radii[end]*.15,...n,color.map(c=>c*1.12),look);
    let last=-1;
    for(let j=0;j<=sides;j++){
      const k=(from+j)*3,v=set.vertex(set.position[k],set.position[k+1],set.position[k+2],...n,color,look);
      if(j){if(end)set.index.push(hub,last,v);else set.index.push(hub,v,last);}
      last=v;
    }
  }
}
const bleached=[.52,.465,.40];
export function driftwood(set,log,cay,detail=1){
  const rand=seededRandom(log.seed*104729+7),[ox,oy,oz]=toWorld(cay,log.x,log.y,log.z),[ax,az]=turnToWorld(cay,Math.cos(log.yaw),-Math.sin(log.yaw));
  const steps=detail?9:4,sides=detail?9:5,{length,girth}=log,points=[],radii=[];
  const at=(t,side,up)=>[ox+ax*length*(t-.5)-az*side,oy+up+log.rise*length*(t-.5),oz+az*length*(t-.5)+ax*side];
  for(let i=0;i<=steps;i++){
    const t=i/steps;
    points.push(at(t,.1*length*Math.sin(t*2.6+rand()*.12)*.5,girth*.62+.05*length*t*t*.5));
    radii.push(girth*(1.12-.5*t+.22*Math.exp(-t*9)));
  }
  const shade=ny=>.62+.38*smooth(-.75,.35,ny);
  tube(set,points,radii,sides,bleached,{wobble:.2,seed:log.seed,shade});
  if(detail)for(let k=0;k<3;k++){
    const t=.3+.22*k+.06*rand(),i=Math.round(t*steps),p=points[i],out=(k%2?1:-1)*(.6+.4*rand()),reach=girth*(1.7+2.6*rand());
    const tip=[p[0]-az*out*reach+ax*reach*.5,p[1]+reach*(.55+.4*rand()),p[2]+ax*out*reach+az*reach*.5];
    tube(set,[p,[(p[0]+tip[0])/2-ax*.02,(p[1]+tip[1])/2+.03,(p[2]+tip[2])/2],tip],[girth*.42,girth*.3,girth*.17],6,bleached,{wobble:.22,seed:log.seed+k,shade});
  }
}
// The standing stones and logs. Level 0 is the island from the water, 1 and 2 are for walking up to on a phone and a desktop.
export function boulders(plan,level){
  const set=solidSet(),grade=[[3,2,0],[4,2,1],[6,3,2]][level];
  for(const stone of plan.stones){
    // A find is looked at closely, and so are the stones it lies between.
    const f=stone.sunk!==undefined&&level?2+level*2:grade[stone.r>.95?0:stone.r>.3?1:2];
    if(f)boulder(set,stone,f,plan.cay);
  }
  for(const log of plan.logs)driftwood(set,log,plan.cay,level?1:0);
  return set.done();
}

const bone=[.74,.68,.58];
// What the last high tide and the palms have dropped, sorted along the shore so that only the part around the visitor is drawn.
export function shoreDebris(plan,economy,ground){
  const {cay}=plan,set=solidSet(),rand=seededRandom(cay?6607:5501),scale=islandScale(cay),items=[],marks=[];
  const put=(x,z,draw)=>{const y=ground(x,z);if(y>-.6)items.push([x,()=>draw(toWorld(cay,x,y,z))]);};
  const clear=(x,z)=>!plan.stones.some(s=>s.r>.25&&Math.hypot(s.x-x,s.z-z)*scale<s.r*.9);
  function pebble([x,y,z],r,color,flat=.62,gloss=0){
    const {points,index}=ball(r>.05?2:1),first=set.count,seed=Math.floor(rand()*9999),yaw=rand()*6.283,c=Math.cos(yaw),s=Math.sin(yaw),long=1+.5*rand();
    for(const [a,b,e] of points){const d=r*(1+.2*noise(a*1.6,b*1.6,e*1.6,seed)),px=a*d*long,pz=e*d;set.vertex(x+px*c+pz*s,y+b*d*flat+r*flat*.42,z-px*s+pz*c,(a*c+e*s)/long,b/flat,-a*s/long+e*c,color,{shade:.5+.5*smooth(-.6,.5,b),layer:ROCK,gloss});}
    for(let i=0;i<index.length;i++)set.index.push(first+index[i]);
  }
  function rubble([x,y,z],size){
    const a=rand()*6.283,points=[];let px=x,pz=z,turn=a;
    for(let i=0;i<4;i++){points.push([px,y+size*(.12+.05*Math.sin(i*2)),pz]);turn+=(rand()-.5)*1.1;px+=Math.cos(turn)*size*.36;pz+=Math.sin(turn)*size*.36;}
    tube(set,points,[size*.13,size*.17,size*.12,size*.15],5,bone.map(c=>c*(.86+.2*rand())),{layer:ROCK,wobble:.3,seed:a*999|0,shade:ny=>.55+.45*smooth(-.7,.4,ny)});
  }
  function cockle([x,y,z],size){
    const a=rand()*6.283,color=[bone,[.78,.58,.46],[.62,.5,.42]][rand()*3|0],hub=set.vertex(x,y+size*.06,z,0,1,0,color.map(c=>c*.7),{gloss:.2}),rim=[];
    const top=[];
    for(let i=0;i<=6;i++){const t=a+(i/6-.5)*2.7,c=Math.cos(t),s=Math.sin(t);top.push(set.vertex(x+c*size*.55,y+size*.36,z+s*size*.55,c*.4,.9,s*.4,color,{gloss:.2}));rim.push(set.vertex(x+c*size,y,z+s*size,c,.45,s,color.map(q=>q*(i%2?1:.84)),{shade:.72,gloss:.2}));}
    for(let i=1;i<=6;i++){set.index.push(hub,top[i],top[i-1]);set.quad(top[i-1],top[i],rim[i],rim[i-1]);}
  }
  function coconut([x,y,z],husk){
    const {points,index}=ball(3),first=set.count,yaw=rand()*6.283,c=Math.cos(yaw),s=Math.sin(yaw),r=.115+.03*rand(),color=husk?[.36,.25,.15]:[.30,.27,.10];
    for(const [a,b,e] of points){const ridge=1+.07*Math.cos(3*Math.atan2(b,e)),px=a*r*1.32,py=b*r*ridge,pz=e*r*ridge;set.vertex(x+px*c+pz*s,y+py+r*.62,z-px*s+pz*c,a*c+e*s,b,-a*s+e*c,color.map(q=>q*(.8+.3*noise(a*3,b*3,e*3,7))),{shade:.45+.55*smooth(-.7,.3,b),layer:WOOD,u:a*.5,v:Math.atan2(b,e)*.3,gloss:husk?0:.12});}
    for(let i=0;i<index.length;i++)set.index.push(first+index[i]);
  }
  // The wrack line follows a height, not a distance, and gathers in the hollows of the shore.
  for(let n=0;n<(economy?300:560);n++){
    const x=-47-rand()*126,level=(cay?1.24:.86)+.1*Math.sin(x*.7)+.07*Math.sin(x*1.9);
    if(rand()>.35+.65*Math.sin(x*.33+1)**2)continue;
    let v=.1;while(v<.3&&ground(x,shoreZ(x,v,cay))<level)v+=.004;
    v+=(rand()-.5)*(rand()<.6?.012:.05);const z=shoreZ(x,v,cay),kind=rand(),size=rand();
    if(!clear(x,z))continue;
    if(kind<.36)put(x,z,at=>rubble(at,.05+.09*size*size));
    else if(kind<.6)put(x,z,at=>cockle(at,.02+.026*size));
    else put(x,z,at=>pebble(at,.014+.03*size*size,kind<.8?[.62,.55,.47]:[.36,.33,.31]));
  }
  for(const s of plan.stones)if(s.r>.5)for(let k=0;k<(economy?7:13);k++){
    const a=rand()*6.283,d=(s.r*(1.02+.75*rand()))/scale;
    put(s.x+Math.cos(a)*d*1.15,s.z+Math.sin(a)*d,at=>pebble(at,.03+.1*rand()**2,granite[k%4].map(c=>c*(.9+.25*rand()))));
  }
  for(const p of plan.palms)for(let k=0;k<2;k++){
    if(rand()<.5)continue;
    const a=rand()*6.283,d=.7+1.9*rand(),x=p.x+(Math.cos(a)*d+p.dx*.35)/scale,z=p.z+(Math.sin(a)*d+p.dz*.35)/scale,v=(z-shoreZ(x,0,cay))/(shoreZ(x,1,cay)-shoreZ(x,0,cay));
    if(laneDistance(x,v,cay)>.7&&clear(x,z))put(x,z,at=>coconut(at,rand()<.7));
  }
  items.sort((a,b)=>a[0]-b[0]);
  for(const [x,draw] of items){draw();marks.push(x,set.size);}
  return set.done({marks:new Float32Array(marks)});
}
