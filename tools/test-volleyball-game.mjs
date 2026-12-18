import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolleyGame,serveVolley,stepVolley} from '../ocean-refined/volleyball-game.js';
import {campPlacement,findCampSpot} from '../ocean-refined/beach-camp.js';
import {islandHeight,shoreZ,volleyballSite,courtDistance} from '../ocean-refined/reef-regions.js';

test('court is a finite flat shelf clear of the tide',()=>{
 assert.equal(courtDistance(volleyballSite.x,volleyballSite.z),0);
 for(let x=-128;x<=-114;x+=2)for(let v=.18;v<=.32;v+=.02){const z=shoreZ(x,v);if(courtDistance(x,z)===0)assert.equal(islandHeight(x,v,false),2);}
});
test('camp search uses whole-footprint eligibility and never confirms placement',()=>{
 const home={x:0,z:0,yaw:0};let attempts=0;
 const evaluate=c=>{attempts++;return campPlacement(c,()=>2,(x,z)=>Math.abs(x)<.8&&Math.abs(z)<.8?'Obstacle':'');};
 const found=findCampSpot(home,evaluate);assert.ok(found&&attempts>1);assert.ok(evaluate(found.candidate).valid);assert.deepEqual(home,{x:0,z:0,yaw:0});
 assert.equal(findCampSpot(home,()=>({valid:false})),null);
 assert.equal(campPlacement(home,()=>.2,()=>'' ).valid,false);
 assert.equal(campPlacement(home,(x)=>x>1?5:2,()=>'' ).valid,false);
});
test('idle waits for deliberate serve and a jump returns to the sand',()=>{
 const s=createVolleyGame();for(let i=0;i<400;i++)stepVolley(s,1/120);assert.equal(s.phase,'ready');assert.deepEqual(s.score,[0,0]);
 stepVolley(s,1/120,{jump:true});assert.ok(s.player.y>0);for(let i=0;i<200;i++)stepVolley(s,1/120);assert.equal(s.player.y,0);
 assert.ok(serveVolley(s));assert.equal(serveVolley(s),false);
});
test('net blocks low crossings and points go to the other side',()=>{
 const s=createVolleyGame();serveVolley(s);s.ball={x:-.01,y:1,vx:5,vy:0};stepVolley(s,1/120);assert.ok(s.ball.x<0&&s.ball.vx<0);
 s.ball={x:-7,y:.1,vx:0,vy:-2};stepVolley(s,1/120);assert.deepEqual(s.score,[0,1]);
 serveVolley(s);s.ball={x:7,y:.1,vx:0,vy:-2};stepVolley(s,1/120);assert.deepEqual(s.score,[1,1]);
 serveVolley(s);s.ball={x:9.5,y:4,vx:4,vy:0};s.lastTouch=0;stepVolley(s,1/120);assert.deepEqual(s.score,[1,2]);
});
test('positioning and jumping can win a real rally-driven match; scoring then stops',()=>{
 const s=createVolleyGame();serveVolley(s);
 for(let i=0;i<30000&&s.phase!=='over';i++){
  if(s.phase!=='play'&&s.wait>1)serveVolley(s);
  const b=s.ball,t=(b.vy+Math.sqrt(Math.max(0,b.vy*b.vy+20*(b.y-1.6))))/10;
  stepVolley(s,1/120,{move:b.x<0?Math.sign(b.x+b.vx*t-s.player.x):0,jump:b.x<0&&Math.abs(b.x-s.player.x)<1&&b.y<3.3&&b.vy<0});
  assert.ok(Object.values(s.ball).every(Number.isFinite));
 }
 assert.equal(s.phase,'over');assert.ok(s.score[0]>=7&&s.hit>10);
 const score=[...s.score];for(let i=0;i<1000;i++)stepVolley(s,1/120);assert.deepEqual(s.score,score);assert.equal(serveVolley(s),false);
});
