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
import {shoreButton,shoreKeys,shoreHelp,shoreStick} from './shore-controls.js';

const clamp=T.MathUtils.clamp;
const cue=detail=>dispatchEvent(new CustomEvent('islandcue',{detail}));
export function createIslandWalk({coast,materials,wake,onChange}){
  const ui=document.createElement('section');
  const landings=shoreTargets(coast,i=>open(window.oceanControls.getCamera(),i));
  ui.id='island-walk';ui.hidden=true;ui.tabIndex=-1;ui.setAttribute('aria-label','Island exploration');
  ui.innerHTML=`<div class="crosshair" aria-hidden="true"><i></i><b></b></div>
    <header class="shore-utility">
      ${shoreButton('leave-shore','back','Back','','aria-label="Back to the surface"')}
      <div class="shore-utility-tools" role="group" aria-label="Shore tools">
        ${shoreButton('shore-help','help','Controls','?','aria-haspopup="dialog"')}
        ${shoreButton('check-gear','check','Check','Q','aria-label="Check gear" aria-haspopup="dialog"')}
        ${shoreButton('shore-log','journal','Journal','I','aria-expanded="false" aria-controls="island-list"')}
      </div>
    </header>
    ${shoreHelp}
    <dialog id="gear-check" aria-labelledby="gear-title">
      <form method="dialog">
        <h2 id="gear-title">Equipment check</h2>
        <p>Optional · <output>0 of 4</output> checked</p>
        <label><input type="checkbox"> Cylinder and pressure gauge</label>
        <label><input type="checkbox"> Regulator and backup</label>
        <label><input type="checkbox"> Buoyancy vest and straps</label>
        <label><input type="checkbox"> Mask and fins</label>
        <button>Back to the beach</button>
      </form>
    </dialog>
    <div id="island-list" hidden><h2>Island journal</h2><p>What you have found, and a hint for the rest.</p><ul></ul><button id="shore-hop" aria-keyshortcuts="T"></button></div>
    <output id="shore-note" role="status"></output>
    ${shoreStick}
    <div id="shore-rest" class="shore-mode-panel" role="group" aria-label="At camp" hidden>
      <p class="shore-mode-label">At camp</p>
      ${shoreButton('camp-fire','fire','Fire','','aria-pressed="false"')}
      ${shoreButton('camp-seat','seat','Seat','','aria-pressed="false"')}
      ${shoreButton('camp-pack','camp','Pack up')}
      ${shoreButton('camp-walk','back','Leave','Esc','aria-label="Leave camp"')}
    </div>
    <div id="camp-placement" class="shore-mode-panel" role="group" aria-label="Position your camp" hidden>
      <p class="shore-mode-label">Camp placement</p>
      <output id="camp-fit" aria-live="polite"></output>
      <div class="camp-confirm">
        <button data-rotate="-1" aria-label="Rotate camp left" aria-keyshortcuts="Z">↺</button><button data-rotate="1" aria-label="Rotate camp right" aria-keyshortcuts="X">↻</button>
        <button id="camp-place" aria-keyshortcuts="F">Place</button><button id="camp-cancel" aria-keyshortcuts="Escape">Cancel</button>
      </div>
    </div>
    <div id="sailing-panel" class="shore-mode-panel" role="group" aria-label="Sailboat controls" hidden>
      <p class="shore-mode-label">At the helm</p>
      <output id="sailing-speed" aria-live="off"></output>
      ${shoreButton('leave-boat','back','Step off','F')}
    </div>
    <footer>
      <p id="shore-context"><span>Field action</span><strong></strong></p>
      <div class="shore-actions" role="group" aria-label="Travel and equipment">
        ${shoreButton('shore-jump','jump','Jump','Space')}
        ${shoreButton('shore-dive','dive','Dive','Shift')}
        ${shoreButton('gear','gear','Gear','G')}
        ${shoreButton('shore-camp','camp','Camp','B')}
        ${shoreButton('shore-boat','boat','Boat','R')}
        ${shoreButton('shore-action','interact','Interact','F','aria-describedby="shore-context"')}
      </div>
    </footer>`;
  document.body.append(ui);
  const el=id=>ui.querySelector(id),list=el('#island-list'),action=el('#shore-action'),kit=el('#gear'),journal=el('#shore-log');
  const check=el('#check-gear'),dialog=el('#gear-check'),leap=el('#shore-jump');
  const help=el('#shore-controls-help'),helpButton=el('#shore-help'),diveButton=el('#shore-dive');
  const context=el('#shore-context strong'),ad=el('#shore-ad'),deck=el('footer');
  const camp=el('#shore-camp'),rest=el('#shore-rest'),flame=el('#camp-fire'),seat=el('#camp-seat');
  const placement=el('#camp-placement'),place=el('#camp-place'),boatButton=el('#shore-boat'),sailing=el('#sailing-panel');
  const boat=coast.boat,dockEnd=new T.Vector3(-62.1,1.58,42.05);
  let camps=null,camping=null,placing=null,seated=false,framing=false,enteredFromDock=false;
  const position=new T.Vector3(),local=new T.Vector3();
  const keys=new Set(),stick={x:0,y:0},look={id:null};
  const props=new T.Group();props.name='Island finds';props.visible=false;coast.root.add(props);
  let active=false,propsReady,wearing=true,land=false,ground=-2,here=0;
  let jumpY=null,jumpSpeed=0,gearPoint=null;
  let yaw=0,pitch=0,clock=0,noticeUntil=0,step=0,speed=0,near=null,eye=1.6;
  const write=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  const note=text=>{write(el('#shore-note'),text);noticeUntil=clock+4;};
  const distance=p=>Math.hypot(position.x-p.x,position.z-p.z);
  const reset=()=>{diveShift=null;keys.clear();stick.id=null;stick.x=stick.y=0;look.id=null;delete el('#shore-stick').dataset.held;el('#shore-stick i').style.transform='';};
  let deckState='',diveShift=null;
  const activeDepth=()=>!land&&canDive();
  function syncDeck(){
    const dock=canBoard(),equipped=Boolean(atGear()),offer=offered();
    const busy=placing?'placing':boat.riding?'sailing':camping?'camp':'';
    const caption=busy==='placing'?'Position the camp, then confirm':busy==='sailing'?'Steer with A/D or the stick':busy==='camp'?'Tend the fire or take a seat':
      offer?.label??(activeDepth()?'Your gear is ashore':'Look around');
    const signature=[busy,dock,equipped,land,wearing,here,jumpY!==null,Boolean(camps?.[here]?.pitched),caption,settings.keyboardMode].join('|');
    if(deckState===signature)return;
    deckState=signature;
    write(context,caption);
    write(ad,settings.keyboardMode==='turn'?'Turn (also the left and right arrows)':'Strafe (left and right arrows turn)');
    deck.dataset.mode=busy|| (land?'land':'water');
    action.disabled=Boolean(busy)||!offer;
    diveButton.disabled=Boolean(busy)||land||jumpY!==null||!activeDepth();
    // A locked dive is still actionable so a visitor learns why it is blocked.
    diveButton.title=wearing?'Dive when clear of shore':'Dive locked: retrieve your gear first';
    leap.disabled=Boolean(busy)||!land||jumpY!==null;
    camp.disabled=Boolean(busy)||!land||jumpY!==null;
    camp.title=camps?.[here]?.pitched?'Tend your camp':'Set up camp here';
    boatButton.disabled=Boolean(busy)||!dock;
    boatButton.title=dock?'Board sailboat':'Move closer to the sailboat';
    kit.disabled=Boolean(busy)||(wearing?!land:!equipped);
    kit.title=wearing?'Leave gear on the sand':'Put on gear';
    check.disabled=Boolean(busy)||!land||(!wearing&&!equipped);
    journal.disabled=Boolean(busy);
  }
  const cameraTools=createShoreCamera({
    visit:i=>open(window.oceanControls.getCamera(),i,true),prepare:reset,header:el('.shore-utility-tools'),
    location:()=>boat.riding?'Palm lagoon sailboat':!active||!land?'Open water':islands[here]
  });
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
  let startIsland=0,landed=false;
  // The landing on an island: above the tide by the jetty or the driftwood, looking along the beach.
  function arrive(index){
    const shore=coast.shores[index],x=index?-84:-78;
    position.copy(shore.localToWorld(new T.Vector3(x,0,shoreZ(x,.21,index))));
    local.set(-60,0,shoreZ(-60,.2,index)).applyMatrix4(shore.matrixWorld);
    yaw=Math.atan2(local.x-position.x,local.z-position.z);pitch=-.04;eye=position.y;
    here=index;land=false;ground=-2;step=speed=0;jumpY=null;jumpSpeed=0;reset();wake();
  }
  function open(camera,index,fromDock=false){
    if(active||window.oceanControls.getMode()!=='surface'||window.oceanControls.getTransition()||document.querySelector('dialog[open]'))return;
    enteredFromDock=fromDock;
    camps??=coast.shores.map((shore,i)=>createBeachCamp(props,shore,i));
    propsReady??=createIslandProps(props,coast.shores,materials);
    gearPoint=null;clearCheck();
    wearing=true;propsReady.gear.visible=false;active=true;startIsland=index;arrive(index);
    props.visible=true;ui.hidden=false;document.body.dataset.roaming='true';onChange(true);
    note(islands[index]+(landed?'':'. You can leave your gear on the sand.'));landed=true;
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
  function openCamp(site){
    camping=site;rest.hidden=false;
    campLabels();syncDeck();note('Camp ready · Drag to look around');wake();
  }
  const evaluateLocal=new T.Vector3();
  const fits=candidate=>campPlacement(candidate,floor,(x,z)=>{
    const shore=coast.shores[here];
    evaluateLocal.set(x,0,z).applyMatrix4(inverses[here]);
    const sx=evaluateLocal.x,sz=evaluateLocal.z;
    if(sz<shoreZ(sx,.11,here)||Math.abs(z-42)<2.1&&x>-81&&x<-58&&!here)
      return 'Leave the beach path clear';
    if(sz>shoreZ(sx,.51,here)&&sz<shoreZ(sx,.63,here)
      ||sz>shoreZ(sx,.34,here)&&Math.min(Math.abs(sx+65),Math.abs(sx+98),Math.abs(sx+146))<1.8)
      return 'Leave the path clear';
    if(shore.geometry.userData.obstacles.some(([px,pz,r])=>Math.hypot(px-sx,pz-sz)<r+.48/shore.scale.x))
      return 'Clear the plants and rocks';
    if(propsReady.items.some(e=>e.obj.visible&&Math.hypot(e.point.x-x,e.point.z-z)<1.75)
      ||gearPoint&&Math.hypot(gearPoint.point.x-x,gearPoint.point.z-z)<1.25)
      return 'Something is in the way';
    return '';
  });
  // The ghost stands where the visitor looks. Level ground above the tide is scarce, so near the shelf each island keeps
  // clear for a camp it settles onto that instead of asking for the exact step.
  function followCamp(dt,calm){
    const {site,turn,at}=placing,home=site.home;
    const reach=clamp(1.7/Math.tan(Math.max(.02,.12-pitch)),4,11),facing=yaw+Math.PI+turn;
    const x=position.x+Math.sin(yaw)*reach,z=position.z+Math.cos(yaw)*reach;
    if(placing.x!==x||placing.z!==z||placing.facing!==facing){
      Object.assign(placing,{x,z,facing,spot:{x,z,yaw:facing}});placing.result=fits(placing.spot);
      const away=Math.hypot(x-home.x,z-home.z);
      if(!placing.result.valid&&away<8)for(const [pull,angle] of [[1.5,facing],[0,facing],[0,home.yaw]]){
        const k=Math.min(1,pull/away),spot={x:home.x+(x-home.x)*k,z:home.z+(z-home.z)*k,yaw:angle},result=fits(spot);
        if(result.valid){Object.assign(placing,{spot,result});break;}
      }
      placement.dataset.valid=String(placing.result.valid);
      write(el('#camp-fit'),placing.result.reason);place.disabled=!placing.result.valid;
    }
    const {spot,result}=placing,ease=!at||calm?1:1-Math.exp(-dt*14);
    placing.at=at?{x:at.x+(spot.x-at.x)*ease,z:at.z+(spot.z-at.z)*ease,yaw:at.yaw+Math.atan2(Math.sin(spot.yaw-at.yaw),Math.cos(spot.yaw-at.yaw))*ease}:{...spot};
    site.preview(placing.at,result);
  }
  function startPlacement(site){
    releaseMouse();placing={site,turn:0,at:null,spot:null,result:null};
    placement.hidden=false;ui.dataset.placing='true';syncDeck();wake();
  }
  function turnCamp(steps){
    if(!placing)return;
    placing.turn+=steps*Math.PI/12;wake();
  }
  function cancelPlacement(){
    if(!placing)return;
    placing.site.cancel();placing=null;placement.hidden=true;delete ui.dataset.placing;
    reset();syncDeck();wake();
  }
  place.onclick=()=>{
    if(!placing?.result?.valid)return;
    const {site,spot,result}=placing;
    site.place(spot,result.height);
    placing=null;placement.hidden=true;delete ui.dataset.placing;reset();
    openCamp(site);
  };
  el('#camp-cancel').onclick=()=>{cancelPlacement();note('Camp placement cancelled.');};
  placement.querySelectorAll('[data-rotate]').forEach(button=>button.onclick=()=>turnCamp(Number(button.dataset.rotate)));
  camp.onclick=()=>{
    if(!land||jumpY!==null||camping||placing||boat.riding)return;
    const site=camps[here];
    if(!site.pitched)startPlacement(site);
    else if(distance(site.tent)<7)openCamp(site);
    else note('Your tent is still standing on '+islands[here]+'.');
  };

  const atBerth=()=>boatRange(boat,berth.x,berth.z)<1.1;
  const canBoard=()=>boatRange(boat,position.x,position.z)<(atBerth()?7.1:4.25);
  function board(){
    if(!active||boat.riding||!canBoard()||camping||placing||jumpY!==null)return;
    releaseMouse();boat.riding=true;boat.blocked=false;boat.speed=0;
    ui.dataset.sailing='true';sailing.hidden=false;land=false;pitch=-.14;yaw=boat.yaw-.255;
    position.set(boat.x,0,boat.z);
    syncDeck();note('Take the tiller · W/S speed, A/D turns');wake();
  }
  function leaveBoat(announce=true){
    if(!boat.riding)return;
    sailing.hidden=true;delete ui.dataset.sailing;boat.riding=false;boat.speed=0;
    reset();ground=-2;
    if(atBerth()){
      position.copy(dockEnd);yaw=-Math.PI/2;land=true;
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
    if(canBoard())board();
    else note(atBerth()?'The sailboat is moored at the Palm Island jetty.':'The sailboat is where you left it.');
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

  // Sets the visitor down on the other island's landing. Gear, tent and boat stay where they are. No single key does this:
  // T only opens the choice, which says that it takes them there.
  const hop=el('#shore-hop');
  hop.onclick=()=>{toggleJournal();arrive(1-here);note(islands[here]);};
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
    reset();ui.focus({preventScroll:true});dialog.showModal();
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
    list.querySelector('ul').innerHTML=trail.map(item=>'<li><b>'+(recovered.has(item.name)?'✓ ':'')+item.name+'</b><span>'+islands[item.isle]+' · '+item.hint+'</span></li>').join('');
    write(hop,'Take me to '+islands[1-here]);
  }
  journal.onclick=toggleJournal;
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
      bag.visible=true;wearing=false;pitch=Math.atan2(bag.position.y+.33-eye,2.25);
      note('Gear ashore. You can still swim on the surface.');
    }else if(!atGear()){
      note('Your gear is where you left it, on '+islands[gearPoint.item.isle]+'.');return;
    }else{
      wearing=true;bag.visible=false;gearPoint=null;note('Gear on. Swim out to dive.');
    }
    cue('gear');
  }
  kit.onclick=gear;
  const canDive=()=>insideSea(position.x,position.z)&&shoreDistance(position.x,position.z)>10;
  function dive(){
    if(!active||dialog.open||cameraTools.open||help.open||camping||placing||boat.riding||!list.hidden)return false;
    if(!wearing){note('Put your gear on to dive.');return false;}
    if(land||jumpY!==null||!canDive()){note('Swim a little farther out to dive.');return false;}
    close();
    return window.oceanControls.startDive({at:position.toArray(),capture:false});
  }
  function jump(){
    if(!land||jumpY!==null)return;
    jumpY=Math.max(ground+1.59,eye);jumpSpeed=4.25;wake();
  }
  leap.onclick=jump;
  diveButton.onclick=dive;
  // What can be done here and now, or nothing. Every way of acting runs exactly this.
  function offered(){
    if(boat.riding||camping||placing)return null;
    if(near)return {label:'Pick up '+near.item.name,run:pickUp};
    if(canBoard())return {label:'Board the sailboat',run:board};
    if(!wearing&&atGear())return {label:'Put on your gear',run:gear};
    if(!land&&wearing&&canDive())return {label:'Dive here',run:dive};
    return null;
  }
  function pickUp(){
    recover(near.item);near.obj.visible=false;
    note(near.item.name+' found. '+recovered.size+' of '+trail.length+'.');near=null;
  }
  function interact(){offered()?.run();}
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
      if(code==='KeyZ'||code==='KeyX'){take();if(down)turnCamp(code==='KeyZ'?-1:1);return;}
      // The visitor goes on walking and looking while the ghost follows; nothing else answers until it is down.
      if(!/^(Key[WASD]|Arrow)/.test(code)&&code!=='Semicolon'&&!shift)return;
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
      take();if(down){keys.add(code);wake();}return;
    }
    const target=code===shoreKeys.interact?action:code===shoreKeys.boat?boatButton:code===shoreKeys.check?check:code===shoreKeys.gear?kit:code===shoreKeys.camp?camp:null;
    if(code===shoreKeys.cross){take();if(first){toggleJournal();hop.focus({preventScroll:true});}return;}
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
      stick.id=e.pointerId;stick.left=rect.left+rect.width/2;stick.top=rect.top+rect.height/2;pad.dataset.held='true';
    }else{
      Object.assign(look,{x:e.clientX,y:e.clientY,id:e.pointerId});
      if(!camping&&!boat.riding&&e.pointerType==='mouse'&&settings.pointerLock&&ui.requestPointerLock){
        // A pointer about to be locked cannot be captured as well: that only happens when the lock is refused.
        const drag=()=>{note('Drag to look.');if(look.id===e.pointerId)ui.setPointerCapture(e.pointerId);};
        try{ui.requestPointerLock()?.catch(drag);}catch{drag();}
        return;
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
    framing=false;yaw-=dx*gain;pitch=clamp(pitch-dy*gain*(settings.invertMouse?-1:1),-1.33,1.18);wake();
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
    if(boat.riding){
      const throttle=pressed('KeyW')+pressed('ArrowUp')-pressed('KeyS')-pressed('ArrowDown')+stick.y;
      const rudder=pressed('KeyD')+pressed('ArrowRight')-pressed('KeyA')-pressed('ArrowLeft')+stick.x;
      const oldYaw=boat.yaw;
      tickSailing(boat,cameraTools.open||help.open?0:dt,throttle,rudder);
      yaw+=Math.atan2(Math.sin(boat.yaw-oldYaw),Math.cos(boat.yaw-oldYaw));
      position.set(boat.x-.76*Math.sin(boat.yaw),0,boat.z-.76*Math.cos(boat.yaw));
      // Offset the chase view off the starboard quarter so the mast and
      // mainsail never hide the boating lane or clip into the camera.
      const sx=Math.sin(boat.yaw),cz=Math.cos(boat.yaw);
      camera.position.set(boat.x-sx*7.7+cz*2.9,3.9+(calm?0:waveHeight(boat.x,boat.z,time)*.18),boat.z-cz*7.7-sx*2.9);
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
    if(camping&&framing&&dt){
      // Favour the hearth when portrait framing cannot fit the whole camp.
      const bias=T.MathUtils.smoothstep(camera.aspect,.45,1.12);
      const blend=calm?1:1-Math.exp(-dt*4.3);
      const delta=camping.yaw+T.MathUtils.lerp(.095,-.055,bias)-yaw;
      yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*blend;
      pitch+=((seated?-.14:-.27)-pitch)*blend;
    }
    const magnitude=Math.hypot(forward,side),pace=land?(wearing?3.5:5.3):8;
    const move=dt*pace/Math.max(1,magnitude);
    let x=clamp(position.x+move*(forward*Math.sin(yaw)-side*Math.cos(yaw)),X0,X1);
    let z=clamp(position.z+move*(forward*Math.cos(yaw)+side*Math.sin(yaw)),Z0,Z1);
    if(land&&magnitude){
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
      if(!land&&!wearing)note('Your gear is on '+islands[gearPoint.item.isle]+'. You can swim, but not dive.');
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
    if(placing)followCamp(dt,calm);
    for(const site of camps)site.tick(time,calm);
    near=propsReady.items.find(e=>e.obj.visible&&distance(e.point)<2.8);
    const journalTitle='Journal '+recovered.size+'/'+trail.length;
    if(journal.getAttribute('aria-label')!==journalTitle)journal.setAttribute('aria-label',journalTitle);
    syncDeck();
    if(clock>noticeUntil)write(el('#shore-note'),'');
  }
  return {landings,takePhoto:cameraTools.capture,get active(){return active;},get state(){return {active,land,wearing,speed,here,jumping:jumpY!==null,x:position.x,z:position.z,yaw,pitch,offer:offered()?.label??null,finds:recovered.size,camping:Boolean(camping),seated,pitched:Boolean(camps?.[here].pitched),lit:Boolean(camping?.lit),placing:Boolean(placing),campValid:Boolean(placing?.result?.valid),campHeading:placing?.facing??camps?.[here].yaw,boat:{...boat},photos:cameraTools.count};},
    // QA hook: stand somewhere without swimming or walking there.
    place(x,z,facing=yaw,tilt=pitch){reset();position.set(x,floor(x,z),z);yaw=facing;pitch=tilt;ground=position.y;land=ground>.28;here=z>0?0:1;eye=Math.max(ground+1.59,1.1);jumpY=null;wake();},
    update,close,dive};
}
