import {insideSea,shoreDistance} from './reef-regions.js';
const {abs,atan2,cos,exp,hypot,min,max,sin,PI}=Math;
export const berth={x:-55.7,z:41.7,yaw:PI/2};
const lookAhead=[[0,0],[3.6,0],[-3.65,0],[1,1.18],[1,-1.18],[-1.75,1.14],[-1.75,-1.14]];
export function sailablePoint(x,z){
  // The dock walk and its two landing platforms remain solid to the hull.
  return insideSea(x,z)&&shoreDistance(x,z)>.65&&!(x>=-83&&x<=-61.5&&abs(z-42)<1.6)
    &&!(abs(x+78)<3.2&&abs(z-50)<9.3);
}
export function makeSailingState(){return {...berth,speed:0,riding:false,blocked:false};}
export function tickSailing(s,dt,throttle,rudder,clear=sailablePoint){
  if(!s.riding||!(dt>0))return s;
  const frame=min(.075,dt);
  const drive=max(-1,min(1,throttle)),steer=max(-1,min(1,rudder));
  const target=drive*(drive<0?3:11);
  s.speed+=(target-s.speed)*(1-exp(-frame*(drive?1.35:2.9)));
  if(abs(s.speed)<.015)s.speed=0;
  const next=s.yaw-frame*steer*(.74+min(abs(s.speed)*.05,.45))*(s.speed<-.15?-1:1);
  const sx=sin(next),cz=cos(next),dx=sx*s.speed*frame,dz=cz*s.speed*frame;
  const corner=(x,z)=>lookAhead.every(([f,b])=>clear(x+f*sx+b*cz,z+f*cz-b*sx));
  s.blocked=false;
  if(corner(s.x+dx,s.z+dz)){s.x+=dx;s.z+=dz;s.yaw=atan2(sx,cz);}
  else if(steer&&corner(s.x,s.z)){s.yaw=atan2(sx,cz);s.speed=0;}
  else{s.blocked=Boolean(steer||drive);s.speed=0;}
  return s;
}
export const boatRange=(s,x,z)=>hypot(x-s.x,z-s.z);

// The landing most nearly over the bow, and how far off it is; null when neither is ahead. From twenty metres out the
// distance goes by tens, so it can be read at a glance.
export function overTheBow(boat,places){
  let best=null,least=.72;
  places.forEach((place,index)=>{
    const turn=Math.atan2(place.x-boat.x,place.z-boat.z)-boat.yaw,off=Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)));
    if(off>=least)return;
    const range=boatRange(boat,place.x,place.z);
    least=off;best={index,metres:range<20?Math.round(range):Math.round(range/10)*10};
  });
  return best;
}
