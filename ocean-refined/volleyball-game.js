// Small deterministic, fixed-step beach game. No DOM/rendering or random sources.
// A forgiving automatic bump rewards positioning; jumping unlocks a faster spike.
export function createVolleyGame(){
  return {player:{x:-4,y:0,vy:0},monkey:{x:4,y:0,vy:0,aim:4,think:0},ball:{x:-4,y:1.8,vx:0,vy:0},
    score:[0,0],phase:'ready',server:0,lastTouch:0,cooldown:0,time:0,wait:0,rally:0,hit:0,point:0};
}
export function serveVolley(s){
  if(s.phase==='over'||s.phase==='play')return false;
  const side=s.server===0?-1:1;
  s.ball={x:side*4,y:2.1,vx:-side*4.4,vy:7.4};
  s.player.x=-4;s.monkey.x=4;s.lastTouch=s.server;s.cooldown=.4;s.phase='play';s.rally=0;
  return true;
}
function point(s,winner){
  s.score[winner]++;s.server=winner;s.point++;s.wait=0;
  s.phase=(Math.max(...s.score)>=7&&Math.abs(s.score[0]-s.score[1])>=2)||Math.max(...s.score)>=11?'over':'point';
}
export function stepVolley(s,dt,{move=0,jump=false}={}){
  dt=Math.min(Math.max(dt,0),1/60);s.time+=dt;s.wait+=dt;s.cooldown=Math.max(0,s.cooldown-dt);
  if(s.phase==='over')return;
  const b=s.ball,p=s.player,m=s.monkey;
  p.x=Math.max(-8.3,Math.min(-.9,p.x+Math.max(-1,Math.min(1,move))*dt*5.8));
  if(jump&&p.y===0){p.vy=6.7;}
  // The opponent anticipates a landing, but moves slower and has a reach limit.
  // No teleporting, perfect tracking or invisible hits.
  const fall=(b.vy+Math.sqrt(Math.max(0,b.vy*b.vy+20*(b.y-1.6))))/10;
  const aim=Math.max(.95,Math.min(8.1,b.x+b.vx*Math.min(fall,1.2)));
  m.think-=dt;
  if(m.think<=0){m.aim=s.phase==='play'&&b.vx>0?aim:4;m.think=.28;}
  m.x+=Math.max(-dt*2.25,Math.min(dt*2.25,m.aim-m.x));
  if(s.phase==='play'&&b.x>0&&Math.abs(b.x-m.x)<1.1&&b.y>2.5&&b.y<3.6&&b.vy<0&&m.y===0)m.vy=5.2;
  for(const actor of [p,m]){actor.vy-=14*dt;actor.y=Math.max(0,actor.y+actor.vy*dt);if(actor.y===0)actor.vy=0;}
  if(s.phase!=='play'){
    b.x=s.server?m.x:p.x;b.y=(s.server?m.y:p.y)+1.8;b.vx=b.vy=0;
    if(s.server&&s.wait>1.8)serveVolley(s);
    return;
  }
  const oldX=b.x;b.vy-=10*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;
  if(oldX*b.x<=0&&b.y<2.65){b.x=Math.sign(oldX)*.25;b.vx=-b.vx*.48;s.cooldown=.07;}
  for(const [i,actor] of [p,m].entries()){
    if(s.cooldown||b.vy>1.2||Math.abs(b.x-actor.x)>(i===0?1.1:.82)||b.y<actor.y+.65||b.y>actor.y+2.05)continue;
    const spike=i===0&&actor.y>.35;
    const targetX=i===0?(move<-.1?1.5:move>.1?7.9:6.1):-5.0+Math.sin(s.rally*1.3)*1.9;
    b.vy=spike?4.4:8.2;
    // Set a ballistic arc to a position on the other half, not the net.
    const flight=(b.vy+Math.sqrt(b.vy*b.vy+20*Math.max(0,b.y-.3)))/10;
    b.vx=(targetX-b.x)/flight;
    s.lastTouch=i;s.cooldown=.34;s.rally++;s.hit++;break;
  }
  if(b.y<.23)point(s,b.x<0?1:0);
  else if(Math.abs(b.x)>9.2)point(s,1-s.lastTouch);
}
