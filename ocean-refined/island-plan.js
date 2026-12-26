import {seededRandom} from './assets.js';
import {shoreZ,shoreWidth,campDistance} from './reef-regions.js';
import {trail} from './island-journal.js';

// What grows and lies where on each island. The drawn plants, the stones, the shade on the sand and the walker's
// obstacles all come from this one list, so nobody is stopped by air or walks through a trunk.
// Positions are in the island's own coordinates (the sea is towards -z); sizes are real metres on both islands.
const cs=Math.cos(.23),sn=Math.sin(.23);
export const islandScale=cay=>cay?.64:1;
export function toWorld(cay,x,y,z){return cay?[-18-.64*(cs*x+sn*z),.68*y,-167+.64*(sn*x-cs*z)]:[x,y,z];}
export function turnToWorld(cay,dx,dz){return cay?[-cs*dx-sn*dz,sn*dx-cs*dz]:[dx,dz];}

// Lanes kept walkable: three sandy cuts up from the beach and the path along the crest.
export const cuts=[-65,-98,-146];
export const wander=(x,v)=>.62*Math.sin(v*17+x)+.34*Math.sin(v*41+x*2);
export function laneDistance(x,v,cay){
  const crest=Math.abs(v-.57)*shoreWidth(x,cay),cut=v>.24&&v<.6?Math.min(...cuts.map(c=>Math.abs(x-c))):99;
  return Math.min(crest,cut)*islandScale(cay);
}
// Trunks stand in families, thrown outwards from a shared foot and drawn towards the open light over the water.
// [x, v, height, heading of the lean in degrees from seaward, reach of the lean]; the last quarter is left out on phones.
const PALMS=[[
  [-49,.30,11,52,5],[-51.6,.27,15,25,3.4],[-54,.34,13,-35,3.2],[-58.5,.30,16.5,-22,3],[-61.3,.31,12.5,34,3.7],[-69.4,.29,14,-26,3.2],
  [-71.9,.34,18.5,15,2.2],[-82.2,.32,19.5,18,3.1],[-101.6,.28,13,-15,4.6],[-103.6,.34,19.5,22,3.2],[-106.4,.27,7.6,-10,6.4],[-111.6,.30,23,12,3.4],
  [-113.8,.35,15,-24,2.6],[-123.3,.30,18,20,4],[-125.8,.36,21,-10,2.4],[-127.6,.28,12,-30,4.8],[-139.8,.31,17,10,3.4],[-142.2,.28,11,40,4.4],
  [-149.6,.31,19,-20,3.4],[-157.6,.30,21,-14,4],[-163.4,.29,9.5,-40,5.2],[-160.2,.35,14,28,2.8],
  [-56.8,.27,8.5,10,4.6],[-74.6,.30,9.5,-5,4.4],[-84.4,.38,15,-32,2.4],[-107.8,.36,16,-42,2.8],[-117,.29,11,32,4.6],[-130.8,.33,15.5,36,2.6],[-151.9,.36,14,12,2.6],[-166.8,.36,16,-10,2.4],
],[
  [-55,.31,9,40,3.6],[-57.6,.28,12.5,10,3.2],[-60.2,.34,10,-30,2.4],[-86.8,.30,14.5,-12,3.2],[-89.8,.35,11,24,2.8],[-103,.31,13,18,3],
  [-106.2,.37,15.5,-14,2.2],[-109.6,.30,9,-36,4],[-120,.32,14.5,-10,3],[-123.4,.36,11,26,2.6],[-133,.33,13,14,2.8],[-136.6,.28,9.5,-28,3.8],
  [-140.8,.34,15,8,2.6],[-150.8,.31,12.6,-16,3.2],[-157.4,.29,9,-36,4],[-161.8,.34,12,10,3],
  [-69.2,.46,13,-8,2],[-93,.29,7.5,-6,4.8],[-113.4,.34,12,12,2.6],[-127.2,.30,8.4,-20,4.2],[-153.6,.36,15.4,20,2.4],
]];
// How far the trunk has already turned back up towards the light; shared with the vertex shader.
export const curl=seed=>.25+.6*(seed*7.13-Math.floor(seed*7.13));
export function trunkAt(palm,t){
  const c=curl(palm.seed),k=(1+c)*t-c*t*t;
  return [palm.dx*k,palm.h*t,palm.dz*k];
}
// Granite stands in families at the points: [x, metres inland of the sea edge, size].
const OUTCROPS=[
  [[-47,1.5,1.1],[-55.5,3,.7],[-112.5,.8,2.5],[-116.5,4,1.2],[-134,1.2,1.7],[-139.5,2.6,.9],[-167.5,2.2,2.9],[-172.5,5,1.6],[-119,31,1.7],[-103.6,33,1.2]],
  [[-49.5,1.4,1.2],[-108,.6,1.7],[-113.5,3.2,1.1],[-156.5,2,2.2],[-161,5.5,1.3],[-128.5,1.2,.8],[-90,25.5,1.1]],
];

export function islandPlan(cay,economy,ground){
  const isle=cay?1:0,rand=seededRandom(cay?41029:24087),scale=islandScale(cay),lift=cay?.68:1;
  const obstacles=[],palms=[],shrubs=[],screwpines=[],stones=[],logs=[];
  const camp=(x,z)=>campDistance(x,z,cay);
  const stand=(x,v)=>{const z=shoreZ(x,v,cay);return {x,v,z,y:ground(x,z)};};
  const block=(x,z,r)=>{if(camp(x,z)-r>3.95)obstacles.push([x,z,r/scale]);};
  // Finds keep a clear approach from the sea side and nothing grows on top of them.
  const finds=trail.filter(item=>item.isle===isle&&item.v!==undefined).map(item=>({x:item.x,z:shoreZ(item.x,item.v,cay)}));
  const nearFind=(x,z)=>Math.min(99,...finds.map(f=>Math.hypot(f.x-x,f.z-z)*scale));
  const jetty=(x,z)=>!cay&&Math.abs(x+78)<5&&z<62;

  function palm(x,v,h,heading,reach){
    const at=stand(x,v),a=heading*Math.PI/180,seed=rand();
    const p={...at,h,seed,dx:Math.sin(a)*reach,dz:-Math.cos(a)*reach,dead:rand()<.7?.04+rand()*.09:0};
    palms.push(p);
    // A leaning trunk is solid for as long as it is below head height.
    for(let t=0,last=-1;t<=1;t+=.012){
      const [dx,dy,dz]=trunkAt(p,t),px=at.x+dx/scale,pz=at.z+dz/scale;
      if(dy+(at.y-ground(px,pz))*lift>2.05)break;
      if(t&&Math.hypot(dx,dz)-last<.3)continue;
      last=Math.hypot(dx,dz);block(px,pz,.46);
    }
  }
  const front=PALMS[isle],kept=economy?Math.ceil(front.length*.74):front.length;
  front.forEach(([x,v,h,heading,reach],i)=>{if(i<kept)palm(x,v,h,heading,reach);else rand();});
  for(let n=0,tries=0;n<(economy?8:16)&&tries<400;tries++){
    const x=-56-rand()*112,v=.4+rand()*.46,z=shoreZ(x,v,cay);
    if(ground(x,z)*lift<1.2||laneDistance(x,v,cay)<1.5||camp(x,z)<6||nearFind(x,z)<2.4||palms.some(p=>Math.hypot(p.x-x,p.z-z)*scale<3.4))continue;
    palm(x,v,(8.5+rand()*9)*(cay?.8:1),rand()*360,1+rand()*2.4);n++;
  }

  // What each find lies against: a slab for the sundial, a stone for the star dial to lean on, a few low ones by the others.
  // [metres along the shore, metres inland, half width, half height, half depth, height of a flat top]
  const by=(x,v,...pieces)=>pieces.forEach(([dx,dz,sx,sy,sz,top],k)=>{
    const px=x+dx/scale,pz=shoreZ(x,v,cay)+dz/scale,r=(sx+sz)/2;
    stones.push({x:px,z:pz,v:(pz-shoreZ(px,0,cay))/shoreWidth(px,cay),y:ground(px,pz),r,sx,sy,sz,yaw:top?.35:k*1.9+px,tip:top?0:.16,seed:9001+k*13+Math.round(-x),big:false,top,sunk:top?.3:.12});
    if(r>.3)block(px,pz,r+.16);
  });
  if(cay){
    by(-99.9,.604,[.1,.66,.62,.7,.42],[-.62,.4,.2,.16,.17]);by(-146,.176,[-.5,.24,.44,.3,.3],[.42,.36,.3,.24,.24],[.62,-.08,.13,.1,.11]);by(-64.6,.208,[.4,-.1,.17,.13,.13],[-.4,.14,.2,.15,.15],[-.22,-.2,.08,.06,.07]);
  }else{
    by(-96.7,.597,[0,0,.6,.44,.5,.38],[.84,.34,.34,.27,.28],[-.78,.5,.24,.18,.2]);by(-60,.198,[.5,.3,.46,.34,.32],[-.42,.24,.17,.13,.13],[.12,.42,.12,.09,.1]);by(-147.1,.211,[.62,.1,.26,.2,.2],[.4,.26,.14,.1,.11]);
  }

  // Stones: two or three settled boulders, then the smaller pieces they have shed around their feet.
  OUTCROPS[isle].forEach(([cx,inland,size],k)=>{
    const family=size>1.5?13:9,z0=shoreZ(cx,0,cay)+inland;
    for(let j=0;j<family;j++){
      const big=j===0||j===1&&size>1.5,mid=!big&&j<5;
      const r=size*(big?1-.32*j:mid?.3+.22*rand():.09+.11*rand()),a=rand()*6.283,d=j?size*(big?1.15:mid?.75+.75*rand():.8+1.5*rand()):0;
      const x=cx+Math.cos(a)*d/scale*1.25,z=z0+Math.sin(a)*d/scale*.8,y=ground(x,z),width=shoreWidth(x,cay),v=(z-shoreZ(x,0,cay))/width;
      if(camp(x,z)<4.4+r*1.3||jetty(x,z)||laneDistance(x,v,cay)<r*1.15+.95||nearFind(x,z)<r+1.15)continue;
      const wide=1.12+.42*rand(),deep=.86+.3*rand(),tall=(big?.86:.66)+.3*rand();
      const stone={x,z,v,y:y<-1.5?-1.35:y,r,sx:r*wide,sy:r*tall,sz:r*deep,yaw:rand()*6.283,tip:(rand()-.5)*.34,seed:1+k*31+j*7+isle*400,big};
      stones.push(stone);
      if(r>.3)block(x,z,r*(wide+deep)*.5*.97+.12);
    }
  });

  // Driftwood: one good log by each find that is said to lie beside it, and a few more along the last high tide.
  // The sea leaves a log along the slope, not across it; it lies on the ground at both ends.
  function drift(x,z,askew,length,girth,seed){
    const gx=ground(x+.6,z)-ground(x-.6,z),gz=ground(x,z+.6)-ground(x,z-.6),yaw=Math.atan2(gx,gz)+askew,reach=length*.5/scale,dx=Math.cos(yaw)*reach,dz=-Math.sin(yaw)*reach;
    logs.push({x,z,v:(z-shoreZ(x,0,cay))/shoreWidth(x,cay),y:(ground(x+dx,z+dz)+ground(x-dx,z-dz))/2,rise:(ground(x+dx,z+dz)-ground(x-dx,z-dz))*lift/length,yaw,length,girth,seed});
  }
  if(cay)drift(-63.4,shoreZ(-63.4,.225,cay),.1,3.6,.17,3);
  else{
    // The bottle has washed up right against its log.
    const x=-147.1,z=shoreZ(x,.211),gx=ground(x+.6,z)-ground(x-.6,z),gz=ground(x,z+.6)-ground(x,z-.6),l=Math.hypot(gx,gz);
    drift(x+(gx*.24-gz*.45)/l,z+(gz*.24+gx*.45)/l,0,3.1,.15,9);
  }
  for(const [x,v,yaw,length,girth] of cay?[[-117,.2,.2,2.2,.11],[-131.5,.215,-.5,1.7,.08]]:[[-68.4,.205,.24,2.6,.13],[-120.5,.2,-.35,1.9,.09],[-154,.215,.12,2.3,.12]])
    if(camp(x,shoreZ(x,v,cay))>5)drift(x,shoreZ(x,v,cay),yaw,length,girth,Math.round(-x));

  // Screw-pines stand on their stilts at the back of the beach.
  for(const [x,v,size] of cay?[[-117.4,.3,1],[-94.6,.42,.8],[-139.2,.45,.9],[-80.5,.46,1]]:[[-64+2.9,.4,.9],[-119.4,.33,1.05],[-133.8,.36,1.15],[-154.8,.4,.9],[-78.6,.42,.85],[-109.4,.42,.95]]){
    const at=stand(x,v);
    if(laneDistance(x,v,cay)<1.7||camp(x,at.z)<6)continue;
    screwpines.push({...at,size,seed:rand()});block(x,at.z,.62*size);
  }

  // Scrub: a salt-pruned hedge of naupaka along the top of the beach with gaps in it, taller sea grape behind.
  const crowded=(x,z,r,keep)=>shrubs.some(s=>Math.hypot(s.x-x,s.z-z)*scale<(s.r+r)*keep)||palms.some(p=>Math.hypot(p.x-x,p.z-z)*scale<r*.42+.35)
    ||stones.some(s=>s.r>.4&&Math.hypot(s.x-x,s.z-z)*scale<s.r+r*.5)||screwpines.some(s=>Math.hypot(s.x-x,s.z-z)*scale<r*.7+.7)||logs.some(s=>Math.hypot(s.x-x,s.z-z)*scale<r+.9);
  function shrub(x,v,r,h,kind,keep){
    const at=stand(x,v),room=laneDistance(x,v,cay)-1.05;
    r=Math.min(r,room,camp(x,at.z)-4.7,nearFind(x,at.z)-1.5);
    if(r<.5||at.y*lift<.9||crowded(x,at.z,r,keep))return false;
    const slope=(dx,dz)=>(ground(x+dx,at.z+dz)-ground(x-dx,at.z-dz))/.8;
    shrubs.push({...at,r,h:Math.min(h,r*1.5),kind,seed:rand(),tone:rand(),lie:turnToWorld(cay,slope(.4,0),slope(0,.4))});
    if(r>.62)block(x,at.z,r*.86);
    return true;
  }
  const hedge=x=>.335+.03*Math.sin(x*.21)+.022*Math.sin(x*.53+1.4),thick=x=>.5+.5*Math.sin(x*.17+(cay?2.1:.4))+.35*Math.sin(x*.41);
  for(let n=0;n<(economy?130:210);n++){
    const x=-46-rand()*128,gap=thick(x);
    if(rand()>.34+gap*.75)continue;
    shrub(x,hedge(x)+rand()*.06,.8+rand()*1.3,.8+rand()*1,0,.46);
  }
  // Behind it the wood closes up: the largest first, then whatever fits between them.
  for(let n=0,tries=economy?300:480;n<tries;n++){
    const x=-50-rand()*124,v=.41+rand()*.5,big=1-n/tries,tall=rand()*.5+big*.5;
    shrub(x,v,1.05+tall*2.1,1.2+tall*2.2,tall>.55+.2*Math.sin(x*.31+v*9)?1:0,.44);
  }
  return {cay,palms,shrubs,screwpines,stones,logs,obstacles,finds};
}
