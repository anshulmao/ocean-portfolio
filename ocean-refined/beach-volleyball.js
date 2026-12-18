import * as T from './vendor/three.module.min.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
import {volleyballSite} from './reef-regions.js';
import {createVolleyGame,serveVolley,stepVolley} from './volleyball-game.js';

// One small court, with shared faceted geometry and no textures or network assets.
// The scenery is static when not playing; physics only runs after a deliberate opt-in.
export function createBeachVolleyball(parent,shore,ui,wake,onExit){
  const root=new T.Group();root.name='Palm beach volleyball';
  shore.updateWorldMatrix(true,false);
  root.position.set(volleyballSite.x,2.035,volleyballSite.z).applyMatrix4(shore.matrixWorld);
  root.rotation.y=shore.rotation.y;parent.add(root);
  const materials=new Map(),staticParts=new Map();
  const mat=color=>{if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.94,flatShading:true}));return materials.get(color);};
  const sphere=new T.SphereGeometry(1,10,7),box=new T.BoxGeometry(1,1,1);
  function mesh(group,geometry,color,x,y,z,sx,sy,sz){const m=new T.Mesh(geometry,mat(color));m.position.set(x,y,z);m.scale.set(sx,sy,sz);group.add(m);return m;}
  function fixed(geometry,color,x,y,z,sx,sy,sz){
    const g=geometry.clone();g.scale(sx,sy,sz);g.translate(x,y,z);
    if(!staticParts.has(color))staticParts.set(color,[]);staticParts.get(color).push(g);
  }
  // Sand-toned braided boundary tape and a properly tensioned mesh net.
  for(const z of [-4,4])fixed(box,'#f4e5ba',0,.035,z,18,.045,.065);
  for(const x of [-9,9])fixed(box,'#f4e5ba',x,.035,0,.065,.045,8);
  for(const z of [-4.45,4.45]){
    fixed(new T.CylinderGeometry(.075,.1,2.9,7),'#866943',0,1.43,z,1,1,1);
    fixed(sphere,'#eadfc2',0,2.9,z,.13,.13,.13);
  }
  for(let y=.8;y<=2.5;y+=.25)fixed(box,'#314d49',0,y,0,.026,.027,8.7);
  for(let z=-4.25;z<=4.3;z+=.32)fixed(box,'#314d49',0,1.65,z,.027,1.7,.027);
  fixed(box,'#fff3cd',0,2.5,0,.07,.13,8.8);
  // Two folded towels at the edge make this feel like a place, not an arena UI.
  fixed(box,'#bf6f41',-6,.045,5.2,1.35,.06,.7);
  fixed(box,'#62a0a0',6,.045,5.2,1.35,.06,.7);
  for(const [color,parts] of staticParts){root.add(new T.Mesh(mergeGeometries(parts),mat(color)));parts.forEach(g=>g.dispose());}
  function actor(monkey){
    const group=new T.Group();root.add(group);
    const fur=monkey?'#79563d':'#bd8c66',face=monkey?'#d1ae7f':fur;
    mesh(group,sphere,fur,0,1.1,0,.33,.48,.25);
    mesh(group,sphere,face,0,1.69,.025,.29,.31,.27);
    mesh(group,sphere,face,0,1.55,.23,.21,.15,.16);
    for(const x of [-.11,.11]){
      mesh(group,sphere,'#f6e7cc',x,1.75,.249,.074,.088,.033);
      mesh(group,sphere,'#1b2524',x,1.75,.277,.032,.04,.02);
      if(monkey){mesh(group,sphere,fur,x*3,1.72,0,.15,.18,.075);mesh(group,sphere,face,x*3,1.72,.055,.085,.11,.025);}
    }
    mesh(group,sphere,'#443c31',0,1.59,.365,.045,.035,.025);
    mesh(group,box,monkey?'#c18a4f':'#246f76',0,.75,0,.57,.28,.44);
    const arms=[],legs=[];
    for(const sign of [-1,1]){
      const arm=new T.Group();arm.position.set(sign*.3,1.34,0);group.add(arm);arms.push(arm);
      mesh(arm,sphere,fur,sign*.08,-.24,0,.12,.33,.12);
      mesh(arm,sphere,face,sign*.09,-.5,.01,.13,.13,.12);
      const leg=new T.Group();leg.position.set(sign*.18,.67,0);group.add(leg);legs.push(leg);
      mesh(leg,sphere,fur,0,-.24,0,.13,.29,.13);
      mesh(leg,sphere,face,0,-.56,.1,.14,.1,.23);
    }
    if(monkey){
      const curve=new T.CatmullRomCurve3([new T.Vector3(0,.8,-.22),new T.Vector3(.23,.6,-.65),new T.Vector3(.43,1,-.9),new T.Vector3(.35,1.35,-.7)]);
      mesh(group,new T.TubeGeometry(curve,14,.065,5,false),fur,0,0,0,1,1,1);
    }else mesh(group,sphere,'#333e36',0,1.91,-.025,.28,.13,.25);
    // Batch each rigid body and limb separately. Colours become vertex colours,
    // leaving only five animated meshes per character rather than one per detail.
    for(const part of [group,...arms,...legs]){
      const meshes=part.children.filter(n=>n.isMesh),pieces=[];
      for(const m of meshes){
        m.updateMatrix();const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();g.applyMatrix4(m.matrix);
        const colors=new Float32Array(g.attributes.position.count*3),color=m.material.color;
        for(let i=0;i<colors.length;i+=3){colors[i]=color.r;colors[i+1]=color.g;colors[i+2]=color.b;}
        g.setAttribute('color',new T.BufferAttribute(colors,3));pieces.push(g);part.remove(m);
      }
      if(pieces.length){part.add(new T.Mesh(mergeGeometries(pieces),new T.MeshStandardMaterial({vertexColors:true,roughness:.94,flatShading:true})));pieces.forEach(g=>g.dispose());}
    }
    return {group,arms,legs,previousX:0};
  }
  const player=actor(false),monkey=actor(true);
  const ball=new T.Group();root.add(ball);
  mesh(ball,new T.SphereGeometry(.23,16,10),'#f3e7bc',0,0,0,1,1,1);
  for(const angle of [0,Math.PI/3,Math.PI*2/3]){
    const seam=new T.Mesh(new T.TorusGeometry(.231,.013,4,28),mat('#c67b43'));seam.rotation.y=angle;ball.add(seam);
  }
  const shadowGeometry=new T.CircleGeometry(1,20),shadowMaterial=new T.MeshBasicMaterial({color:'#563d27',transparent:true,opacity:.2,depthWrite:false});
  const shadows=Array.from({length:3},()=>{const m=new T.Mesh(shadowGeometry,shadowMaterial);m.rotation.x=-Math.PI/2;m.position.y=.045;root.add(m);return m;});
  const panel=document.createElement('section');panel.id='beach-match';panel.hidden=true;panel.setAttribute('aria-label','Beach volleyball');
  panel.innerHTML=`<div class="volley-score"><span><small>YOU</small><b id="volley-you">0</b></span><div><small>PALM ISLAND</small><strong>Beach break</strong><small>First to 7 · Win by 2 · Cap 11</small></div><span><small>MONKEY</small><b id="volley-monkey">0</b></span></div>
    <div class="volley-tools"><button id="volley-exit">Leave court <kbd>Esc</kbd></button><button id="volley-pause" aria-pressed="false">Pause</button><button id="volley-restart">New match</button></div>
    <div class="volley-hint"><output id="volley-status" role="status"></output><p>Move under the ball to bump it. Jump to spike. Move left / right to aim short / deep.</p></div>
    <div class="volley-pad"><div><button data-volley-move="-1" aria-label="Move left">← <kbd>A</kbd></button><button data-volley-move="1" aria-label="Move right">→ <kbd>D</kbd></button></div><button id="volley-jump">Serve <kbd>Space</kbd></button></div>`;
  ui.append(panel);
  const $=s=>panel.querySelector(s),status=$('#volley-status'),jumpButton=$('#volley-jump');
  let game=createVolleyGame(),active=false,paused=false,move=0,jump=false,accumulator=0,lastPhase='',lastHit=-1,hitAt=-10;
  const held=new Set(),touches=new Map(),aim=new T.Vector3(),cam=new T.Vector3();
  function resetInput(){held.clear();touches.clear();move=0;jump=false;}
  function paint(){
    $('#volley-you').textContent=game.score[0];$('#volley-monkey').textContent=game.score[1];
    const state=[game.phase,game.score.join(),game.server,paused].join('|');
    if(state===lastPhase)return;lastPhase=state;
    status.textContent=paused?'Paused · Take your time':game.phase==='over'?(game.score[0]>game.score[1]?'You won! Nice hands.':'Monkey wins. One more?'):game.phase==='ready'?'A friendly beach rally. Ready when you are.':game.phase==='point'?(game.server===0?'Your point · Serve when ready':'Monkey’s point · Next serve coming'):game.rally?'Keep it up!':'Rally on';
    jumpButton.innerHTML=(game.phase==='over'?'Play again':game.phase==='play'?'Jump':'Serve')+' <kbd>Space</kbd>';
    jumpButton.disabled=paused||game.server===1&&game.phase==='point';
  }
  function action(){if(paused)return;if(game.phase==='over')restart();else if(game.phase!=='play')serveVolley(game);else jump=true;paint();wake();}
  function restart(){game=createVolleyGame();accumulator=0;lastHit=-1;hitAt=-10;resetInput();paused=false;$('#volley-pause').textContent='Pause';$('#volley-pause').setAttribute('aria-pressed','false');paint();wake();}
  function pause(value){paused=value;resetInput();$('#volley-pause').textContent=paused?'Resume':'Pause';$('#volley-pause').setAttribute('aria-pressed',String(paused));paint();wake();}
  function exit(){if(!active)return;active=false;panel.hidden=true;delete ui.dataset.volley;resetInput();game=createVolleyGame();draw(true);onExit();wake();}
  $('#volley-exit').onclick=exit;$('#volley-restart').onclick=restart;jumpButton.onclick=action;
  $('#volley-pause').onclick=()=>pause(!paused);
  panel.querySelectorAll('[data-volley-move]').forEach(button=>{
    button.onpointerdown=e=>{e.preventDefault();button.setPointerCapture(e.pointerId);touches.set(e.pointerId,Number(button.dataset.volleyMove));wake();};
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>touches.delete(e.pointerId);
  });
  const stop=()=>{if(active)pause(true);};addEventListener('blur',stop);document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  function draw(calm){
    const {player:p,monkey:m,ball:b}=game;
    for(const [index,[actor,state]] of [[player,p],[monkey,m]].entries()){
      const walking=active&&!paused&&game.phase==='play'&&Math.abs(actor.previousX-state.x)>.0001;actor.previousX=state.x;
      const stride=walking&&!calm?Math.sin(game.time*9+index)*.35:0;
      actor.group.position.set(state.x,state.y,0);actor.group.rotation.y=index?-.3:.3;
      for(let i=0;i<2;i++){
        actor.legs[i].rotation.x=(i?1:-1)*stride;
        actor.arms[i].rotation.z=(i?-1:1)*(state.y>.15?2.4:game.time-hitAt<.22&&game.lastTouch===index?1.5:.2);
        actor.arms[i].rotation.x=-Math.abs(stride)*.4;
      }
      shadows[index].position.x=state.x;shadows[index].scale.setScalar(.46+state.y*.09);
    }
    ball.position.set(b.x,b.y,0);if(!calm){ball.rotation.z=game.time*-2.8;ball.rotation.x=game.time*1.2;}
    shadows[2].position.x=b.x;shadows[2].scale.setScalar(.16+b.y*.035);
  }
  draw(true);
  root.updateMatrixWorld(true);
  const entry={item:{name:'Beach volleyball · Play a monkey',isle:0},point:new T.Vector3(0,0,5.6).applyMatrix4(root.matrixWorld)};
  return {entry,get active(){return active;},get state(){return {active,paused,...structuredClone(game)};},
    start(){active=true;panel.hidden=false;ui.dataset.volley='true';restart();jumpButton.focus({preventScroll:true});wake();},exit,
    key(e){
      if(!active)return false;
      if(e.code==='Tab'||e.code==='Enter'||e.ctrlKey||e.metaKey||e.altKey)return true;
      e.preventDefault();e.stopImmediatePropagation();
      const down=e.type==='keydown';
      if(['KeyA','ArrowLeft','KeyD','ArrowRight'].includes(e.code)){if(down)held.add(e.code);else held.delete(e.code);}
      if(down&&!e.repeat){if(e.code==='Escape')exit();if(e.code==='Space'||e.code==='KeyF')action();if(e.code==='KeyP')pause(!paused);}
      wake();return true;
    },
    update(camera,dt,calm){
      if(!active)return;
      // Freeze instead of catching up after switching tabs. Fixed 120 Hz keeps
      // collisions stable on slow devices as well as high-refresh monitors.
      accumulator+=paused?0:Math.min(.1,dt);
      move=(held.has('KeyD')||held.has('ArrowRight')?1:0)-(held.has('KeyA')||held.has('ArrowLeft')?1:0)+[...touches.values()].reduce((a,b)=>a+b,0);
      while(accumulator>=1/120){stepVolley(game,1/120,{move,jump});jump=false;accumulator-=1/120;}
      if(game.hit!==lastHit){lastHit=game.hit;hitAt=game.time;}
      draw(calm);paint();
      const distance=Math.max(15,8.9/(Math.tan(camera.fov*Math.PI/360)*Math.max(.35,camera.aspect)));
      aim.set(0,1.5,0).applyMatrix4(root.matrixWorld);cam.set(2.4,1.5+distance*.63,distance).applyMatrix4(root.matrixWorld);
      camera.position.copy(cam);camera.lookAt(aim);
    }
  };
}
