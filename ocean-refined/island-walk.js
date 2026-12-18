import {shoreTargets} from './shore-targets.js';
import {insideSea,shoreDistance,X0,X1,Z0,Z1} from './reef-regions.js';
import {settings} from './movement-settings.js';
import * as T from './vendor/three.module.min.js';
import {groundAt,shoreZ} from './tropical-shore.js';
import {waveHeight} from './shaders.js';
import {campPlacement,createBeachCamp} from './beach-camp.js';
import {berth,boatRange,tickSailing} from './lagoon-sailing.js';
import {createShoreCamera} from './shore-camera.js';
import {createIslandProps} from './island-props.js';
import {islands,trail,recover,recovered} from './island-journal.js';
import {shoreButton,shoreIcon,shoreKeys,shoreHelp,shoreStick} from './shore-controls.js';

const clamp=T.MathUtils.clamp;
const cue=detail=>dispatchEvent(new CustomEvent('islandcue',{detail}));
export function createIslandWalk({coast,materials,wake,onChange}){
  const ui=document.createElement('section');
  const landings=shoreTargets(coast,i=>open(window.oceanControls.getCamera(),i));
  ui.id='island-walk';ui.hidden=true;ui.tabIndex=-1;ui.setAttribute('aria-label','Island exploration');
  // One bar and one dock (island.css). The bar holds the way back, where you are and the tools; the dock holds the
  // action for where you stand and the travel keys. A mode (placing a camp, at camp, at the helm) takes the dock over
  // with the few keys that work there, in the same corner, instead of stacking a second panel above disabled keys.
  ui.innerHTML=`<div class="crosshair" aria-hidden="true"><i></i><b></b></div>
    <header class="shore-bar">
      ${shoreButton('leave-shore','back','Back','','aria-label="Back to the surface"')}
      <div id="trail" class="shore-place"><strong></strong><span></span></div>
      <div class="shore-utility-tools" role="group" aria-label="Shore tools">
        ${shoreButton('shore-log','journal','Journal','I','aria-expanded="false" aria-controls="island-list"')}
        ${shoreButton('check-gear','check','Check','Q','aria-label="Check gear" aria-haspopup="dialog"')}
        ${shoreButton('shore-help','help','Controls','?','aria-haspopup="dialog"')}
      </div>
      <output id="shore-note" role="status"></output>
    </header>
    ${shoreHelp}
    <dialog id="gear-check" class="shore-sheet" aria-labelledby="gear-title">
      <form method="dialog">
        <header class="shore-sheet-head"><div><p class="shore-eyebrow">Optional</p><h2 id="gear-title">Equipment check</h2></div><output class="shore-count" aria-label="Items checked">0 of 4</output></header>
        <label><input type="checkbox"> Cylinder and pressure gauge</label>
        <label><input type="checkbox"> Regulator and backup</label>
        <label><input type="checkbox"> Buoyancy vest and straps</label>
        <label><input type="checkbox"> Mask and fins</label>
        <button class="shore-done">Back to the beach</button>
      </form>
    </dialog>
    <div id="island-list" class="shore-sheet" hidden><p class="shore-eyebrow">Seven finds across two islands</p><h2>Island journal</h2><p class="shore-sheet-lede">Choose one to walk or swim there. Steer at any time to take over.</p></div>
    ${shoreStick}
    <footer class="shore-dock">
      <div class="shore-explore">
        <button type="button" id="shore-action" class="shore-primary" aria-keyshortcuts="F">${shoreIcon('interact')}<span id="shore-context"><strong></strong></span><kbd aria-hidden="true">F</kbd></button>
        <div class="shore-actions" role="group" aria-label="Travel and equipment">
          ${shoreButton('surface-swim','water','Cross','T','aria-label="Cross the shoreline"')}
          ${shoreButton('shore-jump','jump','Jump','Space')}
          ${shoreButton('shore-dive','dive','Dive','Shift')}
          ${shoreButton('gear','gear','Gear','G')}
          ${shoreButton('shore-camp','camp','Camp','B')}
          ${shoreButton('shore-boat','boat','Boat','R')}
        </div>
      </div>
      <div id="camp-placement" class="shore-mode" role="group" aria-label="Position your camp" hidden>
        <p class="shore-status"><span>Camp placement</span><output id="camp-fit" aria-live="polite"></output></p>
        <div class="shore-mode-keys camp-move">
          ${shoreButton('','left','Left','','data-nudge="-1,0" aria-label="Move camp left"')}
          ${shoreButton('','up','Up','','data-nudge="0,1" aria-label="Move camp forward"')}
          ${shoreButton('','down','Down','','data-nudge="0,-1" aria-label="Move camp backward"')}
          ${shoreButton('','right','Right','','data-nudge="1,0" aria-label="Move camp right"')}
          ${shoreButton('','turnLeft','Turn','Z','data-rotate="-1" aria-label="Rotate camp left"')}
          ${shoreButton('','turnRight','Turn','X','data-rotate="1" aria-label="Rotate camp right"')}
          ${shoreButton('camp-place','confirm','Place','F')}
          ${shoreButton('camp-cancel','close','Cancel','Esc')}
        </div>
      </div>
      <div id="shore-rest" class="shore-mode" role="group" aria-label="At camp" hidden>
        <p class="shore-status"><span>At camp</span><output>Tend the fire or take a seat</output></p>
        <div class="shore-mode-keys">
          ${shoreButton('camp-fire','fire','Fire','','aria-pressed="false"')}
          ${shoreButton('camp-seat','seat','Seat','','aria-pressed="false"')}
          ${shoreButton('camp-pack','pack','Pack up')}
          ${shoreButton('camp-walk','back','Leave','Esc','aria-label="Leave camp"')}
        </div>
      </div>
      <div id="sailing-panel" class="shore-mode" role="group" aria-label="Sailboat controls" hidden>
        <p class="shore-status"><span>At the helm</span><output id="sailing-speed" aria-live="off"></output><em id="sailing-hint"></em></p>
        <div class="shore-mode-keys">
          ${shoreButton('leave-boat','back','Step off','F')}
        </div>
      </div>
    </footer>`;
  document.body.append(ui);
  const el=id=>ui.querySelector(id),list=el('#island-list'),action=el('#shore-action'),kit=el('#gear'),journal=el('#shore-log');
  const check=el('#check-gear'),dialog=el('#gear-check'),swim=el('#surface-swim'),leap=el('#shore-jump');
  const help=el('#shore-controls-help'),helpButton=el('#shore-help'),diveButton=el('#shore-dive');
  const context=el('#shore-context strong'),ad=el('#shore-ad'),deck=el('footer'),explore=el('.shore-explore');
  const camp=el('#shore-camp'),rest=el('#shore-rest'),flame=el('#camp-fire'),seat=el('#camp-seat');
  const placement=el('#camp-placement'),place=el('#camp-place'),boatButton=el('#shore-boat'),sailing=el('#sailing-panel');
  const boat=coast.boat,dockPoint={point:new T.Vector3(-62.1,1.58,42.05),item:{name:'Sailboat mooring',isle:0}};
  let camps=null,camping=null,placing=null,seated=false,framing=false,enteredFromDock=false;
  const position=new T.Vector3(),local=new T.Vector3(),target=new T.Vector3();
  const keys=new Set(),stick={x:0,y:0},look={id:null};
  const props=new T.Group();props.name='Island trails';props.visible=false;coast.root.add(props);
  let active=false,propsReady,goal=null,wearing=true,land=false,ground=-2,here=0;
  let jumpY=null,jumpSpeed=0,gearPoint=null;
  let yaw=0,pitch=0,clock=0,noticeUntil=0,step=0,speed=0,near=null,point=null,eye=1.6;
  const write=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  const note=text=>{write(el('#shore-note'),text);noticeUntil=clock+4;};
  const distance=p=>Math.hypot(position.x-p.x,position.z-p.z);
  const reset=()=>{diveShift=null;keys.clear();stick.id=null;stick.x=stick.y=0;look.id=null;delete el('#shore-stick').dataset.held;el('#shore-stick i').style.transform='';};
  let deckState='',diveShift=null;
  const activeDepth=()=>!land&&canDive();
  const touching=()=>document.documentElement.dataset.input==='touch';
  let actionKind='';
  function syncDeck(){
    const dock=canBoard(),go=Boolean(goal),equipped=Boolean(atGear());
    const busy=placing?'placing':boat.riding?'sailing':camping?'camp':'';
    // What F (or a tap on the dock's top button) does where the visitor stands.
    const kind=go?'close':near?'interact':activeDepth()?wearing?'dive':'locked':point?'right':'journal';
    const caption=kind==='close'?'Stop route':kind==='interact'?'Collect '+near.item.name:kind==='dive'?'Dive here':
      kind==='locked'?'Dive locked · Gear ashore':kind==='right'?'Follow trail':'Open journal';
    const signature=[busy,go,dock,equipped,land,wearing,here,jumpY!==null,atBerth(),Boolean(camps?.[here]?.pitched),caption,goal===dockPoint,goal===camps?.[here],settings.keyboardMode,touching()].join('|');
    if(deckState===signature)return;
    deckState=signature;
    write(context,caption);
    if(actionKind!==kind){
      actionKind=kind;action.dataset.kind=kind;
      action.querySelector('svg').outerHTML=shoreIcon(kind==='locked'?'dive':kind);
    }
    write(ad,settings.keyboardMode==='turn'?'Turn (also the left and right arrows)':'Strafe (left and right arrows turn)');
    write(el('#sailing-hint'),touching()?'The stick sets speed and steers':'W/S speed · A/D steer');
    deck.dataset.mode=busy|| (land?'land':'water');
    // In a mode the explore keys have nothing to do, so the dock shows that mode's keys in their place.
    explore.hidden=Boolean(busy);
    action.disabled=Boolean(busy);
    diveButton.disabled=Boolean(busy)||land||jumpY!==null||!activeDepth();
    // A locked dive is still actionable so a visitor learns why it is blocked.
    diveButton.title=wearing?'Dive when clear of shore':'Dive locked: retrieve your gear first';
    leap.disabled=Boolean(busy)||!land||jumpY!==null;
    swim.disabled=Boolean(busy);swim.title=land?'Swim out into the lagoon':'Swim ashore';
    camp.disabled=Boolean(busy)||!land||jumpY!==null;
    camp.title=goal===camps?.[here]?'Stop walking':camps?.[here]?.pitched?'Return to camp':'Walk to a clearing and set up camp';
    const ashore=here===0&&atBerth()&&land;
    boatButton.disabled=Boolean(busy)||!(dock||ashore);
    boatButton.title=goal===dockPoint?'Stop walking':dock?'Board sailboat':ashore?'Walk to sailboat':'Move closer to the sailboat';
    kit.disabled=Boolean(busy)||wearing&&!land;
    kit.title=wearing?'Leave gear on the sand':equipped?'Put on gear':'Go to your gear';
    check.disabled=Boolean(busy)||!land||(!wearing&&!equipped);
    journal.disabled=Boolean(busy);
  }
  const cameraTools=createShoreCamera({
    visit:i=>open(window.oceanControls.getCamera(),i,true),prepare:reset,header:el('.shore-utility-tools'),
    location:()=>boat.riding?'Palm lagoon sailboat':!active||!land?'Open water':islands[here]
  });
  // Journal, Check, Photo, Photos, then help last, where a help key is looked for.
  el('.shore-utility-tools').append(helpButton);
  function close(){
    if(!active)return;
    if(document.pointerLockElement===ui)document.exitPointerLock();
    if(dialog.open)dialog.close();
    if(help.open)help.close();
    // Leave the tent standing for a return visit, never a burning fire.
    cancelPlacement();leaveCamp();leaveBoat(false);reset();active=false;land=false;wearing=true;speed=0;ui.hidden=true;list.hidden=true;journal.setAttribute('aria-expanded','false');props.visible=false;
    delete document.body.dataset.roaming;
    onChange(false);
    if(enteredFromDock)document.getElementById('visit-shore').focus({preventScroll:true});
    else landings.focus(startIsland);
    wake();
  }
  // On land follow the curved high-tide line, then the cut through the
  // trees. A straight chord between beaches can run through the lagoon.
  const route=[];
  function plan(entry){
    route.length=0;
    // Exit the ridge on the current island before plotting an ocean leg.
    if(land&&entry.item.isle!==here){
      const p=position.clone().applyMatrix4(inverses[here]);
      if(p.z>shoreZ(p.x,.34,here)){
        const x=[-65,-98,-146].sort((a,b)=>Math.abs(p.x-a)-Math.abs(p.x-b))[0];
        plan({item:{isle:here},point:new T.Vector3(x,0,shoreZ(x,.2,here)).applyMatrix4(coast.shores[here].matrixWorld)});
      }
    }

    if(entry.item.isle===-1)return;
    const i=entry.item.isle,shore=coast.shores[i];
    const to=entry.point.clone().applyMatrix4(inverses[i]);
    const from=position.clone().applyMatrix4(inverses[i]);
    const via=(x,v)=>route.push(new T.Vector3(x,0,shoreZ(x,v,i)).applyMatrix4(shore.matrixWorld));
    if(entry===dockPoint){
      if(from.z<44&&Math.abs(from.x+70)<9)return;
      if(land){
        if(from.z>shoreZ(from.x,.36,i)){
          const cut=[-65,-98,-146].sort((a,b)=>Math.abs(from.x-a)-Math.abs(from.x-b))[0];
          via(from.x,.57);via(cut,.57);via(cut,.22);from.x=cut;
        }
        const count=Math.max(1,Math.ceil(Math.abs(from.x+78)/1.65));
        for(let k=1;k<=count;k++)via(T.MathUtils.lerp(from.x,-78,k/count),.22);
      }
      route.push(new T.Vector3(-78,1.58,43.05));
      return;
    }
    if(land&&i===here){
      if(distance(entry.point)<4)return;
      if(!i&&from.z<shoreZ(from.x,.08)&&Math.abs(from.x+70)<12){
        from.x=-78;route.push(new T.Vector3(-78,0,42));via(-78,.22);
      }else if(from.z>shoreZ(from.x,.34,i)){
        const cut=[-65,-98,-146].sort((a,b)=>Math.abs(from.x-a)-Math.abs(from.x-b))[0];
        via(from.x,.57);
        for(let k=1;k<=Math.ceil(Math.abs(from.x-cut)/2);k++)via(T.MathUtils.lerp(from.x,cut,k/Math.ceil(Math.abs(from.x-cut)/2)),.57);
        from.x=cut;via(cut,.22);
      }
      const count=Math.ceil(Math.abs(from.x-to.x)/1.65);
      const centre=camps[i].point.clone().applyMatrix4(inverses[i]).x;
      for(let k=1;k<count;k++){
        const x=T.MathUtils.lerp(from.x,to.x,k/count),nearCamp=Math.abs(x-centre)*shore.scale.x<3.8;
        if(entry===camps[i]&&nearCamp)break;
        via(x,nearCamp&&camps[i].pitched ? .14 : .22);
      }
    }
    // Enter the clearing from behind the seat instead of walking through
    // the pitched tent. The two landings approach from opposite sides.
    if(entry===camps[i]){
      const side=Math.sign(from.x-to.x)||1;
      route.push(new T.Vector3(to.x+side*2.2/shore.scale.x,0,to.z).applyMatrix4(shore.matrixWorld));
    }else if(entry.item.z||to.z>shoreZ(to.x,.34,i))via(to.x,.22);
  }
  const returnPoint={point:new T.Vector3(-18,0,-90),item:{name:'Reef dive point',isle:-1}};
  function headTo(entry){
    goal=entry;
    if(entry.obj)point=entry;
    plan(goal);list.hidden=true;journal.setAttribute('aria-expanded','false');reset();wake();
  }
  function next(){
    return propsReady.items.find(e=>!recovered.has(e.item.name)&&e.item.isle===here)
      ||propsReady.items.find(e=>!recovered.has(e.item.name));
  }
  let startIsland=0;
  function open(camera,index,fromDock=false){
    if(active||window.oceanControls.getMode()!=='surface'||window.oceanControls.getTransition()||document.querySelector('dialog[open]'))return;
    enteredFromDock=fromDock;
    camps??=coast.shores.map((shore,i)=>createBeachCamp(props,shore,i));
    propsReady??=createIslandProps(props,coast.shores,materials);
    gearPoint=null;clearCheck();
    const start=index?-84:-78;
    position.copy(coast.shores[index].localToWorld(new T.Vector3(start,0,shoreZ(start,.21,index))));wearing=true;propsReady.gear.visible=false;
    active=true;land=false;ground=-2;eye=position.y;pitch=-.04;step=speed=0;jumpY=null;jumpSpeed=0;
    startIsland=here=index;
    props.visible=true;ui.hidden=false;document.body.dataset.roaming='true';onChange(true);
    point=propsReady.items.find(e=>e.item.isle===here);goal=null;
    yaw=Math.atan2(point.point.x-position.x,point.point.z-position.z);
    note('You arrived on the island. Explore with the controls.');
    deckState='';syncDeck();
    ui.focus({preventScroll:true});
  }
  el('#leave-shore').onclick=close;
  function releaseMouse(){
    if(document.pointerLockElement===ui)document.exitPointerLock();
    reset();ui.focus({preventScroll:true});
  }
  function leaveCamp(){
    if(!camping)return;
    if(camping.lit)camping.light();
    seated=framing=false;camping=null;rest.hidden=true;delete ui.dataset.camp;
    reset();syncDeck();wake();
  }
  function campLabels(){
    flame.title=camping.lit?'Douse fire':'Light fire';
    seat.title=seated?'Stand up':'Sit down';
    flame.setAttribute('aria-pressed',String(camping.lit));seat.setAttribute('aria-pressed',String(seated));
    ui.dataset.camp=seated?'seated':'standing';
  }
  function arrive(site){
    releaseMouse();
    position.x=site.point.x;position.z=site.point.z;
    if(!site.pitched){
      placing={site,candidate:site.home,result:null};
      placement.hidden=false;ui.dataset.placing='true';
      paintPlacement();syncDeck();wake();return;
    }
    openCamp(site);
  }
  function openCamp(site){
    camping=site;framing=true;rest.hidden=false;
    campLabels();syncDeck();note('Camp ready · Drag to look around');wake();
  }
  const evaluateLocal=new T.Vector3();
  function paintPlacement(){
    if(!placing)return;
    const {site,candidate}=placing,shore=coast.shores[here];
    const result=campPlacement(candidate,floor,(x,z)=>{
      evaluateLocal.set(x,0,z).applyMatrix4(inverses[here]);
      const sx=evaluateLocal.x,sz=evaluateLocal.z;
      if(sz<shoreZ(sx,.11,here)||Math.abs(z-42)<2.1&&x>-81&&x<-58&&!here)
        return 'Leave the beach path clear';
      if(sz>shoreZ(sx,.51,here)&&sz<shoreZ(sx,.63,here)
        ||sz>shoreZ(sx,.34,here)&&Math.min(Math.abs(sx+65),Math.abs(sx+98),Math.abs(sx+146))<1.8)
        return 'Leave the trail clear';
      if(shore.geometry.userData.obstacles.some(([px,pz,r])=>Math.hypot(px-sx,pz-sz)<r+.48/shore.scale.x))
        return 'Clear the plants and rocks';
      if(propsReady.items.some(e=>e.obj.visible&&Math.hypot(e.point.x-x,e.point.z-z)<1.75)
        ||gearPoint&&Math.hypot(gearPoint.point.x-x,gearPoint.point.z-z)<1.25)
        return 'Move away from the gear or trail finds';
      return '';
    });
    site.preview(candidate,result);placing.result=result;
    placement.dataset.valid=String(result.valid);
    write(el('#camp-fit'),result.reason);place.disabled=!result.valid;
  }
  function moveCamp(side,forward,angle=0){
    if(!placing)return;
    const {candidate,site}=placing,home=site.home;
    const ax=Math.sin(home.yaw+Math.PI),az=Math.cos(home.yaw+Math.PI);
    const x=candidate.x-side*az+forward*ax,z=candidate.z+side*ax+forward*az;
    candidate.x=clamp(x,home.x-12,home.x+12);candidate.z=clamp(z,home.z-10,home.z+10);
    candidate.yaw+=angle;
    paintPlacement();wake();
  }
  function cancelPlacement(){
    if(!placing)return;
    placing.site.cancel();placing=null;placement.hidden=true;delete ui.dataset.placing;
    reset();syncDeck();wake();
  }
  place.onclick=()=>{
    if(!placing?.result?.valid)return;
    const {site,candidate,result}=placing;
    site.place(candidate,result.height);
    placing=null;placement.hidden=true;delete ui.dataset.placing;reset();
    position.x=site.point.x;position.z=site.point.z;
    openCamp(site);
  };
  el('#camp-cancel').onclick=()=>{cancelPlacement();note('Camp placement cancelled.');};
  placement.querySelectorAll('[data-nudge]').forEach(button=>button.onclick=()=>moveCamp(...button.dataset.nudge.split(',').map(n=>Number(n)*.64)));
  placement.querySelectorAll('[data-rotate]').forEach(button=>button.onclick=()=>moveCamp(0,0,Number(button.dataset.rotate)*Math.PI/12));
  camp.onclick=()=>{
    if(!land||jumpY!==null||camping||placing||boat.riding)return;
    const site=camps[here];
    if(goal===site){goal=null;note('Walk cancelled.');return;}
    headTo(site);
    note('Walking to the beach clearing…');
  };

  // Where the helm camera stands and looks (metres behind the hull's centre, to windward and up; radians).
  const helmView=aspect=>{
    const wide=T.MathUtils.smoothstep(aspect,.6,1.5);
    return {back:T.MathUtils.lerp(13.5,12.5,wide),side:T.MathUtils.lerp(1.5,4,wide),height:T.MathUtils.lerp(5.2,4.2,wide),
      turn:T.MathUtils.lerp(-.03,0,wide),pitch:T.MathUtils.lerp(-.2,-.11,wide)};
  };
  const atBerth=()=>boatRange(boat,berth.x,berth.z)<1.1;
  const canBoard=()=>boatRange(boat,position.x,position.z)<(atBerth()?7.1:4.25);
  function board(){
    if(!active||boat.riding||!canBoard()||camping||placing||jumpY!==null)return;
    releaseMouse();goal=null;route.length=0;boat.riding=true;boat.blocked=false;boat.speed=0;
    ui.dataset.sailing='true';sailing.hidden=false;land=false;
    const view=helmView(window.oceanControls.getCamera().aspect);pitch=view.pitch;yaw=boat.yaw+view.turn;
    position.set(boat.x,0,boat.z);
    syncDeck();note(touching()?'Take the tiller · The stick sets speed and steers':'Take the tiller · W/S speed, A/D turns');wake();
  }
  function leaveBoat(announce=true){
    if(!boat.riding)return;
    sailing.hidden=true;delete ui.dataset.sailing;boat.riding=false;boat.speed=0;
    reset();ground=-2;
    if(atBerth()){
      position.copy(dockPoint.point);yaw=-Math.PI/2;land=true;
    }else{
      const dx=2.32*Math.cos(boat.yaw),dz=-2.32*Math.sin(boat.yaw);
      const right=floor(boat.x+dx,boat.z+dz),left=floor(boat.x-dx,boat.z-dz);
      // Step off on the water side, even with a shoal alongside.
      const side=right<=left?1:-1;
      position.set(clamp(boat.x+side*dx,X0,X1),0,clamp(boat.z+side*dz,Z0,Z1));land=false;
    }
    pitch=-.03;eye=land?3.17:1.21;
    if(announce)note(land?'Back on the dock.':'Back in the water.');
    syncDeck();wake();
  }
  boatButton.onclick=()=>{
    if(boat.riding||camping||placing)return;
    if(canBoard()){board();return;}
    if(atBerth()&&here===0){
      if(goal===dockPoint){goal=null;note('Walk cancelled.');}
      else{headTo(dockPoint);note('Walking to the lagoon jetty…');}
    }
  };
  const stepOff=el('#leave-boat');
  stepOff.onclick=()=>leaveBoat();
  // Commit a touch on release, not after the browser's compatibility-click
  // delay. Pointer capture from a just-ended tiller drag cannot swallow it.
  stepOff.onpointerup=e=>{
    if(e.pointerType!=='touch'||!e.isPrimary)return;
    const rect=stepOff.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)return;
    leaveBoat();
  };
  flame.onclick=()=>{
    if(!camping)return;
    camping.light();campLabels();
    note(camping.lit?'The fire goes out when you leave.':'Fire out.');
  };
  seat.onclick=()=>{if(!camping)return;seated=!seated;framing=true;campLabels();};
  el('#camp-pack').onclick=()=>{if(!camping)return;camping.pack();leaveCamp();note('Camp packed.');};
  el('#camp-walk').onclick=()=>{leaveCamp();note('Your tent stays here until you reload.');};

  // Aim for a real stretch of sand or open water, not a teleport to
  // Palm's jetty. Both islands use their own rotated, scaled shoreline.
  function crossing(i,out){
    const shore=coast.shores[i],from=position.clone().applyMatrix4(inverses[i]);
    let x=clamp(from.x,-164,-58);
    if(!i&&x>-83&&x< -60)x=x< -71?-85:-58;
    const z=out?shoreZ(x,0,i)-16/shore.scale.z:shoreZ(x,.25,i);
    const dest=new T.Vector3(x,0,z).applyMatrix4(shore.matrixWorld);
    return {point:dest,item:{name:out?'Surface swim':islands[i],isle:out?-1:i}};
  }
  swim.onclick=()=>{
    if(land)headTo(crossing(here,true));
    else headTo(coast.shores.map((_,i)=>crossing(i,false)).sort((a,b)=>distance(a.point)-distance(b.point))[0]);
  };
  function atGear(){
    return land&&gearPoint&&distance(gearPoint.point)<=2.8;
  }
  function clearCheck(){
    el('#gear-check form').reset();
    write(el('#gear-check output'),'0 of 4');
  }
  dialog.onchange=()=>write(el('#gear-check output'),dialog.querySelectorAll(':checked').length+' of 4');
  const openHelp=()=>{
    if(help.open||dialog.open||cameraTools.open)return;
    if(document.pointerLockElement===ui)document.exitPointerLock();
    reset();help.showModal();
  };
  helpButton.onclick=openHelp;
  check.onclick=()=>{
    if(!land||(!wearing&&!atGear())||dialog.open)return;
    if(document.pointerLockElement===ui)document.exitPointerLock();
    // Native dialog close restores the element focused at showModal().
    // Return directly to movement so Space won't reopen the check.
    goal=null;reset();ui.focus({preventScroll:true});dialog.showModal();
  };
  // Restore movement controls after a pointer click. Tab/Space can
  // still activate buttons when navigating with the keyboard.
  ui.addEventListener('click',e=>{
    if(active&&e.detail&&list.hidden&&!dialog.open&&!help.open&&!cameraTools.open&&e.target.closest('button'))ui.focus({preventScroll:true});
  });
  function toggleJournal(){
    if(document.pointerLockElement===ui)document.exitPointerLock();
    if(journal.disabled)return;
    reset();list.hidden=!list.hidden;journal.setAttribute('aria-expanded',String(!list.hidden));
    if(list.hidden)return;
    list.querySelectorAll('button,h3').forEach(node=>node.remove());
    let isle=-1;
    for(const entry of propsReady.items){
      const {item}=entry,found=recovered.has(item.name);
      if(item.isle!==isle){
        isle=item.isle;
        const finds=trail.filter(find=>find.isle===isle),heading=document.createElement('h3');
        heading.textContent=islands[isle]+' · '+finds.filter(find=>recovered.has(find.name)).length+' of '+finds.length;
        list.append(heading);
      }
      const button=document.createElement('button');
      button.type='button';button.className='journal-row';button.toggleAttribute('data-found',found);
      button.innerHTML='<b>'+item.name+'</b><span>'+item.hint+'</span><i>'+(found?'Found':Math.round(distance(entry.point))+' m')+'</i>';
      button.onclick=()=>headTo(entry);list.append(button);
    }
    list.append(swimBack);
  }
  journal.onclick=toggleJournal;
  const swimBack=document.createElement('button');
  swimBack.type='button';swimBack.id='swim-back';swimBack.className='shore-done';swimBack.textContent='Swim back to the dive point';
  swimBack.onclick=()=>headTo(returnPoint);
  function gear(){
    const bag=propsReady.gear;
    if(wearing){
      if(!land||jumpY!==null){note('Stand on the beach to leave your gear.');return;}
      let angle=yaw,best=Infinity;
      for(let k=0;k<12;k++){
        const a=yaw+k*Math.PI/6,dx=Math.sin(a),dz=Math.cos(a);
        const x=position.x+dx*2.25,z=position.z+dz*2.25,h=floor(x,z);
        if(h<.48||Math.abs(h-ground)>.98)continue;
        // Fit the base of the kit to the beach, including both fin tips.
        const side=floor(x-.5*dz,z+.5*dx)-floor(x+.5*dz,z-.5*dx);
        const slope=floor(x-.5*dx,z-.5*dz)-floor(x+.5*dx,z+.5*dz);
        const grade=Math.hypot(side,slope)+.1*(1-Math.cos(a-yaw));
        if(grade<best){
          best=grade;angle=a;bag.position.set(x,h+.025,z);
          bag.rotation.set(-Math.atan(slope),a+Math.PI,Math.atan(side),'YXZ');
        }
      }
      if(!Number.isFinite(best)){note('Move onto flatter sand to leave your gear.');return;}
      yaw=angle;clearCheck();
      gearPoint={point:bag.position,item:{name:'Dive kit',isle:here}};
      bag.visible=true;wearing=false;goal=null;pitch=Math.atan2(bag.position.y+.33-eye,2.25);
      note('Gear ashore. You can still swim on the surface.');
    }else if(!atGear()){
      headTo(gearPoint);return;
    }else{
      wearing=true;bag.visible=false;gearPoint=null;goal=null;point=next();note('Gear on · Swim out to dive');
    }
    cue('gear');
  }
  kit.onclick=gear;
  const canDive=()=>insideSea(position.x,position.z)&&shoreDistance(position.x,position.z)>10;
  function dive(){
    if(!active||dialog.open||cameraTools.open||help.open||camping||placing||boat.riding||!list.hidden)return false;
    if(!wearing){note('Surface swimming only. Retrieve your gear to dive.');return false;}
    if(land||jumpY!==null||!canDive()){note('Swim farther from shore to dive.');return false;}
    close();
    return window.oceanControls.startDive({at:position.toArray(),capture:false});
  }
  function jump(){
    if(!land||jumpY!==null)return;
    goal=null;jumpY=Math.max(ground+1.59,eye);jumpSpeed=4.25;wake();
  }
  leap.onclick=jump;
  diveButton.onclick=dive;
  function interact(){
    if(near&&!goal){
      recover(near.item);near.obj.visible=false;
      note(near.item.name+' collected · '+recovered.size+' / '+trail.length);
      goal=null;point=next();near=null;
    }else if(goal)goal=null;
    else if(!land&&canDive())dive();
    else if(point)headTo(point);
    else toggleJournal();
  }
  action.onclick=interact;
  function key(e){
    if(!active)return;
    const code=e.code,down=e.type==='keydown',first=down&&!e.repeat;
    const shift=code==='ShiftLeft'||code==='ShiftRight';
    // Commit a bare Shift on release. Opening help with ? or using Shift+Tab
    // must not start a dive on the initial modifier keydown.
    if((down&&!shift)||e.ctrlKey||e.metaKey||e.altKey)diveShift=null;
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(!down)keys.delete(e.code);
    // Native Tab, Enter and Escape still work inside help; only stop forwarding to game shortcuts.
    if(help.open){e.stopImmediatePropagation();return;}
    if(dialog.open||cameraTools.open)return;
    if(e.code==='Tab'||e.code==='Enter'||e.target.closest?.('input, textarea, select, [contenteditable]'))return;
    const take=()=>{e.preventDefault();e.stopImmediatePropagation();};
    if((e.key==='?'||code==='Slash'&&e.shiftKey)&&first){take();openHelp();return;}
    if(code===shoreKeys.photo||code==='KeyP'){
      if(!list.hidden)return;
      take();if(first)cameraTools.capture();return;
    }
    if(placing){
      if(code==='Space'&&e.target.closest?.('button'))return;
      if(code==='Escape'||code===shoreKeys.interact||code==='Space'){
        take();if(first)(code==='Escape'?el('#camp-cancel'):place).click();return;
      }
      let side=0,forward=0,angle=0;
      if(code==='KeyZ')angle=-Math.PI/12;
      if(code==='KeyX')angle=Math.PI/12;
      if(code==='ArrowLeft'||code==='KeyA')side=-.64;
      if(code==='ArrowRight'||code==='KeyD')side=.64;
      if(code==='ArrowUp'||code==='KeyW')forward=.64;
      if(code==='ArrowDown'||code==='KeyS')forward=-.64;
      if(side||forward||angle){take();if(down)moveCamp(side,forward,angle);}
      return;
    }
    if(code==='Semicolon'&&first){take();releaseMouse();return;}
    if(boat.riding){
      if(code==='Escape'||code===shoreKeys.interact){take();if(first)leaveBoat();return;}
      if(/^(Key[WASD]|Arrow)/.test(code)){take();if(down){keys.add(code);wake();}}
      return;
    }
    if(camping){
      if(code==='Escape'){take();if(first)leaveCamp();return;}
      if(code.startsWith('Arrow')){take();if(down){framing=false;keys.add(code);wake();}}
      return;
    }
    if(code==='Escape'){
      take();if(!first)return;
      if(document.pointerLockElement===ui)document.exitPointerLock();
      else if(!list.hidden)toggleJournal();else close();
      return;
    }
    if(code===shoreKeys.journal){take();if(first)toggleJournal();return;}
    if(!list.hidden)return;
    if(code==='Space'){
      const aiming=document.pointerLockElement===ui;
      if(!aiming&&e.target.closest?.('button, a[href]'))return;
      take();if(first)jump();return;
    }
    if(/^(Key[WASD]|Arrow)/.test(code)){
      take();if(down){goal=null;keys.add(code);wake();}return;
    }
    const target=code===shoreKeys.interact?action:code===shoreKeys.boat?boatButton:code===shoreKeys.check?check:code===shoreKeys.gear?kit:code===shoreKeys.cross?swim:code===shoreKeys.camp?camp:null;
    if(target){take();if(first)target.click();return;}
    if(shift){
      take();
      if(first)diveShift=code;
      else if(!down&&diveShift===code){diveShift=null;dive();}
    }
  }
  addEventListener('keydown',key,true);addEventListener('keyup',key,true);
  addEventListener('blur',reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
  ui.onpointerdown=e=>{
    if(dialog.open||cameraTools.open||help.open||!list.hidden||placing||e.target.closest('button, a, #shore-context'))return;
    if(document.pointerLockElement===ui){if(e.button===0)interact();return;}
    const pad=e.target.closest('#shore-stick');
    if(pad){
      const rect=pad.getBoundingClientRect();
      stick.id=e.pointerId;stick.left=rect.left+rect.width/2;stick.top=rect.top+rect.height/2;pad.dataset.held='true';goal=null;
    }else{
      Object.assign(look,{x:e.clientX,y:e.clientY,id:e.pointerId});
      if(!camping&&!boat.riding&&e.pointerType==='mouse'&&settings.pointerLock&&ui.requestPointerLock){
        try{ui.requestPointerLock()?.catch(()=>note('Drag to look'));}catch{note('Drag to look');}
      }
    }
    ui.setPointerCapture(e.pointerId);ui.onpointermove(e);
  };
  let skip=false;
  document.addEventListener('pointerlockchange',()=>{
    skip=true;ui.classList.toggle('aiming',document.pointerLockElement===ui);
  });
  function turn(dx,dy,gain){
    if(!dx&&!dy)return;
    goal=null;framing=false;yaw-=dx*gain;pitch=clamp(pitch-dy*gain*(settings.invertMouse?-1:1),-1.33,1.18);wake();
  }
  ui.onpointermove=e=>{
    if(document.pointerLockElement===ui){
      if(skip){skip=false;return;}
      turn(e.movementX,e.movementY,settings.mouseSensitivity);return;
    }
    if(e.pointerId===stick.id){
      const x=e.clientX-stick.left,y=e.clientY-stick.top,len=Math.hypot(x,y);
      const reach=34,travel=Math.min(1,len/reach),dead=Math.min(.9,Math.max(0,settings.stickDeadZone));
      const effort=travel<=dead?0:Math.pow((travel-dead)/(1-dead),1.5);
      stick.x=len?x/len*effort:0;stick.y=len?-y/len*effort:0;
      const unit=len?Math.min(len,29)/len:0;
      el('#shore-stick i').style.transform='translate('+x*unit+'px,'+y*unit+'px)';
    }else if(e.pointerId===look.id){
      const dx=e.clientX-look.x,dy=e.clientY-look.y;
      if(!dx&&!dy)return;
      turn(dx,dy,e.pointerType==='touch'?settings.touchSensitivity:settings.mouseSensitivity);look.x=e.clientX;look.y=e.clientY;
    }
    wake();
  };
  function finishPointer(e){
    if(e.pointerId===stick.id){stick.x=stick.y=0;stick.id=null;delete el('#shore-stick').dataset.held;el('#shore-stick i').style.transform='';}
    if(e.pointerId===look.id)look.id=null;
    if(ui.hasPointerCapture(e.pointerId))ui.releasePointerCapture(e.pointerId);
  }
  ui.onpointerup=ui.onpointercancel=ui.onlostpointercapture=finishPointer;
  const inverses=coast.shores.map(s=>{s.updateWorldMatrix(true,false);return s.matrixWorld.clone().invert();});
  function floor(x,z){
    const i=z>0?0:1,shore=coast.shores[i];
    local.set(x,0,z).applyMatrix4(inverses[i]);
    const h=groundAt(shore.geometry,local.x,local.z)*shore.scale.y;
    if(!i&&((Math.abs(x+70)<8.5&&Math.abs(z-42)<1.2)||(Math.abs(x+78)<2.75&&Math.abs(z-50)<9)))return Math.max(h,1.58);
    return h;
  }
  const pressed=code=>Number(keys.has(code));
  function update(camera,dt,time,calm){
    if(!active)return;
    clock+=dt;
    if(placing){
      const target=placing.site.tent,aim=Math.atan2(target.x-position.x,target.z-position.z);
      const easing=calm?1:1-Math.exp(-dt*5);
      yaw+=Math.atan2(Math.sin(aim-yaw),Math.cos(aim-yaw))*easing;
      pitch+=(-.29-pitch)*easing;
      camera.position.set(position.x,Math.max(floor(position.x,position.z)+1.65,.9),position.z);
      camera.rotation.set(pitch,yaw+Math.PI,0,'YXZ');
      return;
    }
    if(boat.riding){
      const throttle=pressed('KeyW')+pressed('ArrowUp')-pressed('KeyS')-pressed('ArrowDown')+stick.y;
      const rudder=pressed('KeyD')+pressed('ArrowRight')-pressed('KeyA')-pressed('ArrowLeft')+stick.x;
      const oldYaw=boat.yaw;
      tickSailing(boat,cameraTools.open||help.open?0:dt,throttle,rudder);
      yaw+=Math.atan2(Math.sin(boat.yaw-oldYaw),Math.cos(boat.yaw-oldYaw));
      position.set(boat.x-.76*Math.sin(boat.yaw),0,boat.z-.76*Math.cos(boat.yaw));
      // Chase from astern and a little to windward. The sails lie along the hull and belly to leeward, so from here
      // they are seen edge-on to one side of the view and the water ahead stays open. A narrow screen sits closer
      // behind the stern, where the same sails take a thinner strip.
      const sx=Math.sin(boat.yaw),cz=Math.cos(boat.yaw),chase=helmView(camera.aspect);
      camera.position.set(boat.x-sx*chase.back-cz*chase.side,chase.height+(calm?0:waveHeight(boat.x,boat.z,time)*.18),boat.z-cz*chase.back+sx*chase.side);
      camera.rotation.set(pitch,yaw+Math.PI,0,'YXZ');
      speed=Math.abs(boat.speed);
      write(el('#sailing-speed'),boat.blocked?'Shallows · Turn away':Math.round(speed*1.94)+' kn');
      if(clock>noticeUntil)write(el('#shore-note'),'');
      syncDeck();return;
    }
    if(!list.hidden||dialog.open||cameraTools.open||help.open)dt=0;
    let forward=pressed('KeyW')-pressed('KeyS')+stick.y;
    let side=camping?0:pressed('KeyD')-pressed('KeyA')+stick.x;
    const turnKeys=settings.keyboardMode==='turn';
    yaw+=dt*(settings.keyTurnSpeed*(pressed('ArrowLeft')-pressed('ArrowRight'))-(turnKeys?side*settings.turnSpeed:0));
    pitch=clamp(pitch+dt*settings.keyLookSpeed*(pressed('ArrowUp')-pressed('ArrowDown')),-1.33,1.18);
    if(turnKeys)side=0;
    const selected=goal||point;
    if(goal){
      while(route.length&&distance(route[0])<.86)route.shift();
      target.copy(route[0]||goal.point);
      const d=distance(target);
      // Get close enough to put the kit on even when it sits at the waterline.
      const campRoute=goal===camps[here];
      const mooring=goal===dockPoint;
      const stopDistance=campRoute||goal===gearPoint&&!land ? .2 : mooring ? .45 : 2.04;
      if(dt&&!route.length&&d<stopDistance){
        goal=null;
        if(campRoute){arrive(selected);return;}
        else if(mooring){board();return;}
        else if(!wearing&&!land)note('Surface swimming only. Retrieve your gear to dive.');
        else note('Arrived · '+selected.item.name);
      }
      const turn=Math.atan2(target.x-position.x,target.z-position.z)-yaw;
      yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*8));
      const aim=route.length?-.055:Math.atan2(target.y+.77-eye,d);
      pitch+=(clamp(aim,-.68,.38)-pitch)*(1-Math.exp(-dt*7));
      forward=goal&&Math.cos(turn)>.68?(route.length?1:Math.min(1,Math.max(campRoute||mooring ? .34 : 0,d*.29))):0;side=0;
    }
    if(camping&&framing&&dt){
      // Favour the hearth when portrait framing cannot fit the whole camp.
      const bias=T.MathUtils.smoothstep(camera.aspect,.45,1.12);
      const blend=calm?1:1-Math.exp(-dt*4.3);
      const delta=camping.yaw+T.MathUtils.lerp(.095,-.055,bias)-yaw;
      yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*blend;
      pitch+=((seated?-.14:-.27)-pitch)*blend;
    }
    const magnitude=Math.hypot(forward,side),pace=land?(wearing?3.5:5.3):goal?12:8;
    const move=dt*pace/Math.max(1,magnitude);
    let x=clamp(position.x+move*(forward*Math.sin(yaw)-side*Math.cos(yaw)),X0,X1);
    let z=clamp(position.z+move*(forward*Math.cos(yaw)+side*Math.sin(yaw)),Z0,Z1);
    if(!goal&&land&&magnitude){
      const shore=coast.shores[here];
      local.set(x,0,z).applyMatrix4(inverses[here]);
      for(const [cx,cz,r] of shore.geometry.userData.obstacles){
        const dx=local.x-cx,dz=local.z-cz,l2=dx*dx+dz*dz;
        if(l2>=r*r||l2===0)continue;
        const push=Math.min(.13,r-Math.sqrt(l2))/Math.sqrt(l2);
        local.x+=push*dx;local.z+=push*dz;
      }
      local.applyMatrix4(shore.matrixWorld);x=local.x;z=local.z;
      const site=camps[here];
      if(site.pitched){
        for(const [p,limit] of [[site.tent,1.55],[site.firePoint,.84]]){
          const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);
          if(d>0&&d<limit){x+=dx*(limit-d)/d;z+=dz*(limit-d)/d;}
        }
      }
    }
    const h=floor(x,z);
    speed=distance({x,z})/Math.max(.001,dt);position.set(x,h,z);ground=h;
    if(ground>0)here=position.z>0?0:1;
    if(land!==(ground>.28)){
      land=!land;cue('splash');
      if(land)note(islands[here]+(wearing?' · You can leave your gear on the sand':' · Gear on '+islands[gearPoint.item.isle]));
      else if(!wearing)note('Surface swimming only. Retrieve your gear to dive.');
    }
    step+=speed*dt;
    const wave=waveHeight(position.x,position.z,time);
    const lift=Math.max(ground+(seated ? .91 : 1.59),.79+wave*.66);
    eye+=(lift-eye)*(1-Math.exp(-dt*10));
    // Keep absolute eye height through take-off, including a jump off
    // the jetty. Falling terrain must not lift the camera or kill the arc.
    if(jumpY!==null&&dt>0){
      const gravity=12;
      jumpY+=jumpSpeed*dt-.5*gravity*dt*dt;
      jumpSpeed-=gravity*dt;
      if(jumpY<=lift){jumpY=null;eye=lift;}
    }
    camera.position.set(position.x,Math.max(jumpY??eye,wave+.39)+(calm||jumpY!==null?0:Math.min(speed*.012,.047)*Math.sin(step*3)),position.z);
    camera.rotation.set(pitch,yaw+Math.PI,0,'YXZ');
    propsReady.animate(time,position);
    for(const site of camps)site.tick(time,calm);
    near=propsReady.items.find(e=>e.obj.visible&&distance(e.point)<2.8);
    const range=selected?distance(selected.point):0;
    const turn=selected?Math.atan2(selected.point.x-position.x,selected.point.z-position.z)-yaw:0;
    const arrow=Math.cos(turn)>.94?'↑':Math.sin(turn)>0?'←':'→';
    write(el('#trail strong'),(land?islands[here]:'Open water')+(wearing?'':' · Gear ashore'));
    write(el('#trail span'),selected?arrow+' '+selected.item.name+' · '+Math.round(range)+' m':'All seven island finds collected');
    const journalTitle='Journal '+recovered.size+'/'+trail.length;
    if(journal.getAttribute('aria-label')!==journalTitle)journal.setAttribute('aria-label',journalTitle);
    syncDeck();
    if(clock>noticeUntil)write(el('#shore-note'),'');
  }
  return {landings,takePhoto:cameraTools.capture,get active(){return active;},get state(){return {active,land,wearing,speed,here,jumping:jumpY!==null,x:position.x,z:position.z,finds:recovered.size,camping:Boolean(camping),seated,pitched:Boolean(camps?.[here].pitched),lit:Boolean(camping?.lit),placing:Boolean(placing),campValid:Boolean(placing?.result?.valid),campHeading:placing?.candidate.yaw??camps?.[here].yaw,boat:{...boat},photos:cameraTools.count};},update,close,dive};
}
