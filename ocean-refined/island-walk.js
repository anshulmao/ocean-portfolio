import {shoreTargets} from './shore-targets.js';
import {insideSea,shoreDistance,X0,X1,Z0,Z1} from './reef-regions.js';
import {settings} from './movement-settings.js';
import * as T from './vendor/three.module.min.js';
import {groundAt,shoreZ} from './tropical-shore.js';
import {waveHeight} from './shaders.js';
import {campPlacement,createBeachCamp} from './beach-camp.js';
import {berth,boatRange,tickSailing} from './lagoon-sailing.js';
import {createShoreCamera} from './shore-camera.js';
import {createCall,createGlint,reach} from './shore-glint.js';
import {createShoreHud} from './shore-hud.js';
import {createIslandProps} from './island-props.js';
import {islands,trail,recover,recovered} from './island-journal.js';
import {findIcons,shoreIcon,shoreKeys} from './shore-controls.js';

// On foot, in the water and at the helm. Only the visitor's own keys, stick or gamepad move them: everything else answers
// offer(), the one thing that can be done here and now, or does nothing.
const clamp=T.MathUtils.clamp;
const cue=detail=>dispatchEvent(new CustomEvent('islandcue',{detail}));
const swing=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
const numbers=['None','One','Two','Three','Four','Five','Six','Seven'];
export function createIslandWalk({coast,materials,wake,onChange}){
  const landings=shoreTargets(coast,i=>open(window.oceanControls.getCamera(),i));
  const hud=createShoreHud({act,back,jump,turnCamp,cancelCamp,rows,page}),{ui,el,note}=hud;
  const help=el('#shore-controls-help'),stickPad=el('#shore-stick'),knob=el('#shore-stick i');
  ui.insertAdjacentHTML('beforeend',`<dialog id="gear-check" class="w-card" aria-labelledby="gear-title"><form method="dialog">
    <header><h2 id="gear-title">Equipment check</h2><button class="w-btn w-round w-bare" aria-label="Close the equipment check">${shoreIcon('x')}</button></header>
    <p><output>0 of 4</output> checked. Nothing here is required.</p>
    <ul class="w-rows">${['Cylinder and pressure gauge','Regulator and backup','Buoyancy vest and straps','Mask and fins'].map(part=>`<li><label class="w-row"><input type="checkbox"><span>${part}</span></label></li>`).join('')}</ul>
  </form></dialog>`);
  const check=el('#gear-check');
  const boat=coast.boat,dockEnd=new T.Vector3(-62.1,1.58,42.05);
  const position=new T.Vector3(),local=new T.Vector3(),mark=new T.Vector3();
  const keys=new Set(),stick={id:null,x:0,y:0},look={id:null},still={active:false,x:0,y:0,lookX:0,lookY:0,scooter:false};
  const props=new T.Group();props.name='Island finds';props.visible=false;coast.root.add(props);
  const glint=createGlint(props);
  let active=false,propsReady,camps=null,wearing=true,land=false,ground=-2,here=0;
  let jumpY=null,jumpSpeed=0,gearPoint=null,placing=null,seated=false,gaze=null,ashore=null,ashoreAt=0;
  let yaw=0,pitch=0,clock=0,step=0,speed=0,eye=1.6,diveShift=null,leaf=0;
  let startIsland=0,enteredFromDock=false,greeted=false,helmed=false,sat=false,moving=false,wasAway=false,padBack=false,padRow=0;
  const inverses=coast.shores.map(s=>{s.updateWorldMatrix(true,false);return s.matrixWorld.clone().invert();});
  const distance=p=>Math.hypot(position.x-p.x,position.z-p.z);
  const touching=()=>document.documentElement.dataset.input==='touch';
  // Something else has the visitor's attention: a dialog, the settings, or the moment between two islands.
  const away=()=>moving||help.open||check.open||cameraTools.open||document.body.dataset.menu==='open';
  function reset(){
    diveShift=null;keys.clear();stick.id=look.id=null;stick.x=stick.y=0;knob.style.transform='';
  }
  function releaseMouse(){if(document.pointerLockElement===ui)document.exitPointerLock();}
  const cameraTools=createShoreCamera({
    visit:i=>open(window.oceanControls.getCamera(),i,true),prepare:reset,
    location:()=>boat.riding?'Palm lagoon sailboat':!active||!land?'Open water':islands[here]
  });

  function floor(x,z){
    const i=z>0?0:1,shore=coast.shores[i];
    local.set(x,0,z).applyMatrix4(inverses[i]);
    const h=groundAt(shore.geometry,local.x,local.z)*shore.scale.y;
    if(!i&&((Math.abs(x+70)<8.5&&Math.abs(z-42)<1.2)||(Math.abs(x+78)<2.75&&Math.abs(z-50)<9)))return Math.max(h,1.58);
    return h;
  }
  // A trunk, a bush or a rock at this place, with room round it.
  function solid(x,z,room=.48){
    const shore=coast.shores[z>0?0:1];
    local.set(x,0,z).applyMatrix4(inverses[z>0?0:1]);
    return shore.geometry.userData.obstacles.some(([px,pz,r])=>Math.hypot(px-local.x,pz-local.z)<r+room/shore.scale.x);
  }

  // Arriving and leaving.
  // The landing on an island: above the tide by the jetty or the driftwood, looking along the beach.
  function arrive(index){
    const shore=coast.shores[index],x=index?-84:-78;
    position.copy(shore.localToWorld(new T.Vector3(x,0,shoreZ(x,.21,index))));
    local.set(-60,0,shoreZ(-60,.2,index)).applyMatrix4(shore.matrixWorld);
    yaw=Math.atan2(local.x-position.x,local.z-position.z);pitch=-.04;eye=position.y;
    leaf=here=index;land=false;ground=-2;step=speed=0;jumpY=gaze=null;jumpSpeed=0;reset();wake();
  }
  function open(camera,index,fromDock=false){
    if(active||window.oceanControls.getMode()!=='surface'||window.oceanControls.getTransition()||document.querySelector('dialog[open]'))return;
    enteredFromDock=fromDock;
    camps??=coast.shores.map((shore,i)=>createBeachCamp(props,shore,i));
    propsReady??=createIslandProps(props,coast.shores,materials);
    gearPoint=null;clearCheck();
    wearing=true;propsReady.gear.visible=false;active=true;startIsland=index;arrive(index);
    props.visible=true;ui.hidden=false;document.body.dataset.roaming='true';onChange(true);
    note('',{name:islands[index]});
    if(!greeted){
      greeted=true;
      note(touching()?'You can leave your gear on the sand. It is in the menu.':'Walk with W A S D and look with the mouse. Your gear can come off here: press G, or find it in the menu.',{after:true,hold:7});
    }
    ui.focus({preventScroll:true});
  }
  function close(){
    if(!active)return;
    releaseMouse();hud.close(false);hud.quiet();
    for(const box of [check,help])if(box.open)box.close();
    // Leave the tent standing for a return visit, never a burning fire.
    endPlacement();stand();for(const site of camps)if(site.lit)site.light();
    leaveBoat();reset();active=false;land=false;wearing=true;speed=0;ui.hidden=true;props.visible=false;
    delete document.body.dataset.roaming;
    onChange(false);
    if(enteredFromDock)document.getElementById('visit-shore').focus({preventScroll:true});
    else landings.focus(startIsland);
    wake();
  }
  // Back takes one step out: a card, the camp being placed, the seat, the helm, and then the island.
  function back(){
    if(!active||moving)return;
    if(hud.close())return;
    if(placing){cancelCamp();return;}
    if(seated){stand();return;}
    if(boat.riding){leaveBoat();note(land?'Back on the jetty.':'The sailboat waits here.');return;}
    close();
  }
  // The other island's landing, chosen from a row that says it goes straight there. Gear, tent and boat stay where they are.
  function cross(){
    if(moving||boat.riding)return;
    endPlacement();stand();moving=true;reset();hud.quiet();
    hud.fade(()=>{
      moving=false;if(!active)return;
      arrive(1-here);
      note(gearPoint&&gearPoint.isle!==here?'Your gear is still on '+islands[gearPoint.isle]+'.':'',{name:islands[here]});
    });
  }

  // Camp.
  const evaluate=new T.Vector3();
  const fits=candidate=>campPlacement(candidate,floor,(x,z)=>{
    evaluate.set(x,0,z).applyMatrix4(inverses[here]);
    const sx=evaluate.x,sz=evaluate.z;
    if(sz<shoreZ(sx,.11,here)||Math.abs(z-42)<2.1&&x>-81&&x<-58&&!here)return 'Leave the beach path clear';
    if(sz>shoreZ(sx,.51,here)&&sz<shoreZ(sx,.63,here)
      ||sz>shoreZ(sx,.34,here)&&Math.min(Math.abs(sx+65),Math.abs(sx+98),Math.abs(sx+146))<1.8)return 'Leave the path clear';
    if(solid(x,z))return 'Too close to the plants and rocks';
    if(propsReady.items.some(e=>e.obj.visible&&Math.hypot(e.point.x-x,e.point.z-z)<1.75)
      ||gearPoint&&Math.hypot(gearPoint.x-x,gearPoint.z-z)<1.25)return 'Something is in the way';
    return '';
  });
  const facing=()=>yaw+Math.PI+(placing?.turn??0);
  function ahead(){
    const reach=clamp(1.7/Math.tan(Math.max(.02,.12-pitch)),4,11);
    return {x:position.x+Math.sin(yaw)*reach,z:position.z+Math.cos(yaw)*reach,yaw:facing()};
  }
  // Level ground above the tide is scarce, so near the shelf each island keeps clear for a camp the ghost settles onto it
  // instead of asking for the exact step.
  function settle(spot){
    const home=camps[here].home,gap=Math.hypot(spot.x-home.x,spot.z-home.z),result=fits(spot);
    if(!result.valid&&gap<8)for(const [pull,angle] of [[1.5,spot.yaw],[0,spot.yaw],[0,home.yaw]]){
      const k=Math.min(1,pull/gap),near={x:home.x+(spot.x-home.x)*k,z:home.z+(spot.z-home.z)*k,yaw:angle},fit=fits(near);
      if(fit.valid)return {spot:near,result:fit};
    }
    return {spot,result};
  }
  function roomForCamp(){
    const site=camps[here];
    if(!land||site.pitched||placing)return false;
    return distance(site.home)<18&&fits(site.home).valid||settle(ahead()).result.valid;
  }
  function setUpCamp(){
    if(placing)return;
    const site=camps[here];
    if(boat.riding||!land)note('Camp is set up on land.');
    else if(site.pitched)note('Your tent is still standing on '+islands[here]+'.');
    else if(!roomForCamp())note('No room for a camp here. Look for level sand above the beach.');
    else{stand();hud.quiet();placing={site,turn:0,x:NaN,at:null};wake();}
  }
  // The ghost stands where the visitor stands and looks.
  function followCamp(dt,calm){
    const want=ahead();
    if(placing.x!==want.x||placing.z!==want.z||placing.yaw!==want.yaw)Object.assign(placing,want,settle(want));
    const {spot,result,at}=placing,k=!at||calm?1:1-Math.exp(-dt*14);
    placing.at=at?{x:at.x+(spot.x-at.x)*k,z:at.z+(spot.z-at.z)*k,yaw:at.yaw+swing(at.yaw,spot.yaw)*k}:{...spot};
    placing.site.preview(placing.at,result);
  }
  function turnCamp(by){if(placing){placing.turn+=by*Math.PI/12;wake();}}
  function endPlacement(){if(placing){placing.site.cancel();placing=null;wake();}}
  function cancelCamp(){endPlacement();reset();ui.focus({preventScroll:true});}
  function placeCamp(){
    const {site,spot,result}=placing;
    site.place(spot,result.height);placing=null;cue('gear');note('Walk over to the seat, the fire or the tent.',{name:'Camp is up.'});wake();
  }
  function sit(){
    const {seat,firePoint}=camps[here];
    seated=true;reset();gaze={yaw:Math.atan2(firePoint.x-seat.x,firePoint.z-seat.z),pitch:-.17};
    if(!sat){sat=true;note(touching()?'Push the stick to stand up.':'Walk to stand up.');}
  }
  function stand(){if(seated){seated=false;gaze=null;wake();}}

  // Boat.
  const atBerth=()=>boatRange(boat,berth.x,berth.z)<1.1;
  const canBoard=()=>boatRange(boat,position.x,position.z)<7.1;
  function board(){
    if(boat.riding||!canBoard())return;
    releaseMouse();stand();jumpY=null;boat.riding=true;boat.blocked=false;boat.speed=0;ashore=null;ashoreAt=clock+1;
    land=false;pitch=-.14;yaw=boat.yaw-.255;reset();
    position.set(boat.x,0,boat.z);
    if(!helmed){helmed=true;note(touching()?'Push the stick up to sail, and to the sides to steer.':'W to sail, A and D to steer, S to slow down.',{hold:6});}
    wake();
  }
  // Dry, open sand within a stride of the hull, or the jetty at the berth.
  function footing(){
    if(atBerth())return {x:dockEnd.x,z:dockEnd.z,yaw:-Math.PI/2};
    for(let r=3;r<=8.5;r+=.5)for(let k=0;k<16;k++){
      const a=k*Math.PI/8,x=boat.x+r*Math.sin(a),z=boat.z+r*Math.cos(a),h=floor(x,z);
      if(h>.42&&h<1.5&&!solid(x,z))return {x,z,yaw:a};
    }
    return null;
  }
  function stepAshore(){
    if(!ashore)return;
    boat.riding=false;boat.speed=0;reset();
    position.set(ashore.x,floor(ashore.x,ashore.z),ashore.z);yaw=ashore.yaw;pitch=-.03;
    ground=position.y;land=true;here=position.z>0?0:1;eye=ground+1.59;wake();
  }
  function leaveBoat(){
    if(!boat.riding)return;
    if(atBerth()){ashore=footing();stepAshore();return;}
    boat.riding=false;boat.speed=0;reset();ground=-2;
    const dx=2.32*Math.cos(boat.yaw),dz=-2.32*Math.sin(boat.yaw);
    // Slip in on the water side, even with a shoal alongside.
    const side=floor(boat.x+dx,boat.z+dz)<=floor(boat.x-dx,boat.z-dz)?1:-1;
    position.set(clamp(boat.x+side*dx,X0,X1),0,clamp(boat.z+side*dz,Z0,Z1));land=false;pitch=-.03;eye=1.21;wake();
  }

  // Gear.
  const atGear=()=>land&&gearPoint&&distance(gearPoint)<=2.8;
  function clearCheck(){check.querySelector('form').reset();check.querySelector('output').textContent='0 of 4';}
  check.onchange=()=>{check.querySelector('output').textContent=check.querySelectorAll(':checked').length+' of 4';};
  function show(dialog){releaseMouse();reset();ui.focus({preventScroll:true});dialog.showModal();}
  function openCheck(){
    if(land&&(wearing||atGear()))show(check);
    else note(land?'Your gear is not here.':'Check your gear on the beach.');
  }
  function gear(){
    const bag=propsReady.gear;
    if(wearing){
      if(!land||jumpY!==null){note('Stand on the beach to take your gear off.');return;}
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
      if(!Number.isFinite(best)){note('Move onto flatter sand to take your gear off.');return;}
      clearCheck();stand();gaze={yaw:angle,pitch:Math.atan2(bag.position.y+.33-eye,2.25)};
      gearPoint={x:bag.position.x,y:bag.position.y+.62,z:bag.position.z,isle:here};
      bag.visible=true;wearing=false;
      note('Your gear is on the sand. You can swim without it, but not dive.');
    }else if(!atGear()){note('Your gear is where you left it, on '+islands[gearPoint.isle]+'.');return;}
    else{wearing=true;bag.visible=false;gearPoint=null;note('Gear on.');}
    cue('gear');
  }
  const canDive=()=>insideSea(position.x,position.z)&&shoreDistance(position.x,position.z)>10;
  function dive(){
    if(!active||away()||boat.riding||placing)return false;
    if(!wearing){note('Put your gear on to dive. It is on '+islands[gearPoint.isle]+'.');return false;}
    if(land||!canDive()){note('Swim a little farther out to dive.');return false;}
    close();
    return window.oceanControls.startDive({at:position.toArray(),capture:false});
  }
  function jump(){
    if(seated){stand();return;}
    if(!land||jumpY!==null||hud.card||away()||boat.riding)return;
    jumpY=Math.max(ground+1.59,eye);jumpSpeed=4.25;wake();
  }

  // Finds.
  const tops=new Map(),bounds=new T.Box3();
  // A find is marked just above its own shape, whatever model stands there.
  function crown({obj}){
    if(!tops.has(obj))tops.set(obj,bounds.setFromObject(obj).max.y-obj.position.y);
    return mark.set(obj.position.x,obj.position.y+tops.get(obj)+.06,obj.position.z);
  }
  function pickUp(find){
    recover(find.item);find.obj.visible=false;
    const left=trail.filter(f=>f.isle===here&&!recovered.has(f.name)).length;
    note('found. '+(left?numbers[left]+' left on '+islands[here]+'.':'That is everything on '+islands[here]+'.'),{name:find.item.name,icon:findIcons[find.item.kind],hold:5});
  }

  // Something not yet found glints when it is close, and two quiet notes answer each stretch closer, from the side it lies
  // on. Standing still and walking away are silent.
  const call=createCall();
  let nearby=null;
  function beckon(camera,time,calm){
    let d=reach;nearby=null;
    for(const e of propsReady.items){
      const far=e.obj.visible?distance(e.point):Infinity;
      if(far<d){d=far;nearby=e;}
    }
    if(!nearby)call(null);
    if(!nearby||hud.card){glint.hide();return;}
    const {point}=nearby,side=swing(yaw,Math.atan2(point.x-position.x,point.z-position.z)),heard=call(nearby,d,side,clock);
    glint.show(crown(nearby),camera,d,time,calm);
    if(!heard)return;
    cue(heard);
    if(heard.first)hud.say('Something glints '+heard.where+'.');
  }

  // What can be done here and now: a verb, the thing, the point it is marked at, and what runs. Or nothing.
  // The keys, a click, the thumb button and the gamepad all run exactly this, and it is never behind the visitor.
  function faces(p){
    const dx=p.x-position.x,dz=p.z-position.z,d=Math.hypot(dx,dz);
    return d<.9||(dx*Math.sin(yaw)+dz*Math.cos(yaw))/d>.17;
  }
  let held='';
  function atCamp(){
    const site=camps[here];
    if(!land||!site.pitched)return null;
    const things=[
      !seated&&{verb:'Sit',thing:'by the fire',name:'Seat',icon:'seat',point:site.seat,up:.42,run:sit},
      {verb:site.lit?'Put out':'Light',thing:'the fire',name:'Fire',icon:'fire',point:site.firePoint,up:site.lit ? .95 : .4,run(){site.light();cue('gear');}},
      {verb:'Pack up',thing:'the camp',name:'Tent',icon:'camp',point:site.tent,up:1.2,run(){stand();site.pack();note('Camp is packed away.');}}
    ].filter(Boolean);
    // Three things stand close together, so it is the one the visitor looks at. The current one gives way late, not at once.
    let best=null,least=1.1;
    for(const thing of things){
      const d=distance(thing.point);
      if(d>3.6)continue;
      const off=d<.6?.9:Math.abs(swing(yaw,Math.atan2(thing.point.x-position.x,thing.point.z-position.z)))-(thing.name===held ? .1 : 0);
      if(off<least){least=off;best=thing;}
    }
    if(best)best.at=mark.set(best.point.x,best.point.y+best.up,best.point.z);
    held=best?.name??'';
    return best;
  }
  function offer(){
    if(!active||hud.card||away())return null;
    if(placing){
      if(!placing.result?.valid)return null;
      const {x,y,z}=placing.site.tent;
      return {verb:'Place',thing:'the camp',name:'Camp',icon:'camp',at:mark.set(x,y+1.56,z),run:placeCamp};
    }
    if(boat.riding)return ashore?{verb:'Step ashore',icon:'palm',run:stepAshore}:null;
    if(!seated){
      const find=propsReady.items.find(e=>e.obj.visible&&distance(e.point)<2.8&&faces(e.point));
      if(find)return {verb:'Pick up',thing:find.item.name,icon:findIcons[find.item.kind],at:crown(find),run:()=>pickUp(find)};
      if(canBoard()&&faces(boat))return {verb:'Board',thing:'the sailboat',name:'Sailboat',icon:'boat',at:mark.set(boat.x,1.5,boat.z),run:board};
      if(atGear()&&faces(gearPoint))return {verb:'Put on',thing:'your gear',name:'Your gear',icon:'gear',at:mark.copy(gearPoint),run:gear};
    }
    const camp=atCamp();
    if(camp)return camp;
    if(!land&&wearing&&canDive())return {verb:'Dive',icon:'dive',run:dive};
    return null;
  }
  function act(){const o=offer();if(o){o.run();wake();}}

  // The menu lists only what applies here.
  function rows(){
    const dry=land&&!boat.riding&&!placing,shots=cameraTools.count;
    return [
      {id:'journal',icon:'journal',label:'Journal',key:'I',run:()=>openJournal()},
      {id:'photo',icon:'photo',label:'Take a photo',key:'C',run:cameraTools.capture},
      shots&&{id:'photos',icon:'album',label:'Photos',count:shots,run:cameraTools.album},
      dry&&roomForCamp()&&{id:'camp',icon:'camp',label:'Set up camp',key:'B',run:setUpCamp},
      dry&&wearing&&{id:'gear',icon:'gear',label:'Take off your gear',key:'G',run:gear},
      dry&&(wearing||atGear())&&{id:'check',icon:'check',label:'Equipment check',key:'Q',run:openCheck},
      !boat.riding&&{id:'cross',icon:'palm',label:'Go to '+islands[1-here],sub:'Takes you straight there',key:'T',run:cross},
      {id:'controls',icon:'help',label:'Controls',key:'?',run:()=>show(help)},
      {id:'settings',icon:'settings',label:'Settings',run(){releaseMouse();reset();window.oceanHud?.setMenu?.(true);}}
    ].filter(Boolean);
  }
  // The journal: what was found, and for the rest a hint in words. A place whose own words change keeps those.
  const hints={
    'At the first pair of palms':'Low on the beach, by the first palms','On the thatched jetty':'Out of the sun, over the water',
    'Up the sandy path to the lookout':'High ground, out of the shade','On the far beach':'The far beach, above the tide line',
    'By the driftwood on North Cay':'Among the driftwood','On the ridge above the cay':'The top of the ridge, open to the sky',
    'At the western end of the cay':'The western end, where the sand runs out'
  };
  const guesses=['Something the tide left','Something that rings','Something that tells the time','Something that drifted in'];
  const tally=isle=>{const finds=trail.filter(f=>f.isle===isle);return [finds,finds.filter(f=>recovered.has(f.name)).length];};
  function page(isle=leaf){
    leaf=isle;
    const [finds,found]=tally(isle),[others,seen]=tally(1-isle),all=numbers[finds.length].toLowerCase();
    return {
      title:islands[isle],
      lead:found===finds.length?'All '+all+' found.':(found?numbers[found]+' of '+all+' found. ':'')+'Walk the shore and look for what does not belong to the sand.',
      entries:finds.map(({name,hint,kind})=>recovered.has(name)
        ?{icon:findIcons[kind],found:true,name,where:'Found '+hint[0].toLowerCase()+hint.slice(1)}
        :{icon:findIcons[kind],found:false,name:guesses[kind],where:hints[hint]??hint}),
      other:{icon:'palm',label:islands[1-isle],sub:(seen?numbers[seen]:'None')+' of '+numbers[others.length].toLowerCase()+' found',stay:true,run:focus=>openJournal(1-isle,focus)}
    };
  }
  function openJournal(isle=here,focus=true){reset();hud.open('journal',{focus,isle});}
  function openMenu(row){reset();hud.open('menu',{focus:true,row:row??null});}

  // A gamepad: the swimming model polls it and hands its buttons over while the visitor is ashore.
  function press(name){
    if(!active||away())return;
    if(name==='menu'){if(!hud.close())openMenu();}
    else if(name==='interact'){if(hud.card)hud.choose();else act();}
    else if(name==='lamp')jump();
    else if(name==='camera'){hud.close();cameraTools.capture();}
    else if(name==='dive'&&!hud.card&&!land)dive();
  }
  function padMoves(pad,dt){
    if(pad.scooter&&!padBack)back();
    padBack=pad.scooter;
    if(!hud.card){padRow=0;return dt;}
    const row=Math.abs(pad.y)>.6?-Math.sign(pad.y):0;
    if(row&&row!==padRow)hud.nudge(row);
    padRow=row;return 0;
  }

  const walks=/^(Key[WASD]|Arrow)/;
  function key(e){
    if(!active)return;
    const code=e.code,down=e.type==='keydown',first=down&&!e.repeat;
    const shift=code==='ShiftLeft'||code==='ShiftRight';
    // A bare Shift dives when it is let go: ? and Shift+Tab begin with the same key.
    if((down&&!shift)||e.ctrlKey||e.metaKey||e.altKey)diveShift=null;
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(!down)keys.delete(code);
    // Native Tab, Enter and Escape still work inside the sheet; only stop forwarding to game shortcuts.
    if(help.open){e.stopImmediatePropagation();return;}
    if(away()||code==='Tab'||code==='Enter'||e.target.closest?.('input, textarea, select, [contenteditable]'))return;
    const take=()=>{e.preventDefault();e.stopImmediatePropagation();};
    if((e.key==='?'||code==='Slash'&&e.shiftKey)&&first){take();hud.close(false);show(help);return;}
    if(code==='Escape'){
      take();if(!first)return;
      if(document.pointerLockElement===ui&&!hud.card)releaseMouse();else back();
      return;
    }
    if(code===shoreKeys.menu||code===shoreKeys.journal){
      take();if(!first)return;
      const which=code===shoreKeys.menu?'menu':'journal';
      if(hud.card===which)hud.close();else if(which==='menu')openMenu();else openJournal();
      return;
    }
    // Up and down walk along the rows of an open card; stepping off with the letters puts it away.
    if(hud.card){
      if(code==='ArrowUp'||code==='ArrowDown'){take();if(down)hud.nudge(code==='ArrowUp'?-1:1);return;}
      if(!first||!/^Key/.test(code))return;
      hud.close();
    }
    if(code==='Semicolon'&&first){take();releaseMouse();return;}
    if(code==='Space'){
      if(document.pointerLockElement!==ui&&e.target.closest?.('button, a[href]'))return;
      take();if(first)jump();return;
    }
    if(walks.test(code)){take();if(down){keys.add(code);wake();}return;}
    if(shift){
      take();
      if(first)diveShift=code;
      else if(!down&&diveShift===code){diveShift=null;if(!land&&!boat.riding)dive();}
      return;
    }
    if(placing&&(code==='KeyZ'||code==='KeyX')){take();if(down)turnCamp(code==='KeyZ'?-1:1);return;}
    const run={
      [shoreKeys.interact]:act,[shoreKeys.photo]:cameraTools.capture,KeyP:cameraTools.capture,
      [shoreKeys.check]:openCheck,[shoreKeys.gear]:gear,[shoreKeys.camp]:setUpCamp,
      [shoreKeys.boat]:()=>{if(canBoard())board();else note(atBerth()?'The sailboat is moored at the end of the jetty on Palm Island.':'The sailboat is where you left it.');},
      // One letter never carries anyone off: it opens the row that says where it goes.
      [shoreKeys.cross]:()=>openMenu('cross')
    }[code];
    if(!run)return;
    take();if(!first)return;
    // At the helm and with a camp in hand, the other letters wait.
    if(boat.riding&&![act,cameraTools.capture].includes(run)){note('Leave the boat first.');return;}
    if(placing&&![act,cameraTools.capture].includes(run)){note('Place the camp first, or cancel it.');return;}
    if(seated&&run!==act&&run!==cameraTools.capture)stand();
    run();wake();
  }
  addEventListener('keydown',key,true);addEventListener('keyup',key,true);
  addEventListener('blur',reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});

  // Pointers: the stick, a look, or a press on the thing itself.
  const onThing=e=>hud.tagged&&Math.hypot(e.clientX-hud.pinned.x,e.clientY-hud.pinned.y)<56;
  ui.onpointerdown=e=>{
    if(away()||e.target.closest('button, a, .w-card, dialog'))return;
    if(hud.close(false)){ui.focus({preventScroll:true});return;}
    if(document.pointerLockElement===ui){if(e.button===0)act();return;}
    if(e.target.closest('#shore-stick')){
      const rect=stickPad.getBoundingClientRect();
      stick.id=e.pointerId;stick.left=rect.left+rect.width/2;stick.top=rect.top+rect.height/2;
    }else{
      Object.assign(look,{x:e.clientX,y:e.clientY,id:e.pointerId,tap:onThing(e)});
      if(!look.tap&&!seated&&!boat.riding&&e.pointerType==='mouse'&&settings.pointerLock&&ui.requestPointerLock){
        // A pointer about to be locked cannot be captured as well: that only happens when the lock is refused.
        const drag=()=>{if(look.id===e.pointerId)ui.setPointerCapture(e.pointerId);};
        try{ui.requestPointerLock()?.catch(drag);}catch{drag();}
        return;
      }
    }
    ui.setPointerCapture(e.pointerId);ui.onpointermove(e);
  };
  let skip=false;
  document.addEventListener('pointerlockchange',()=>{skip=true;});
  function turn(dx,dy,gain){
    if(!dx&&!dy)return;
    gaze=null;yaw-=dx*gain;pitch=clamp(pitch-dy*gain*(settings.invertMouse?-1:1),-1.33,1.18);wake();
  }
  ui.onpointermove=e=>{
    if(document.pointerLockElement===ui){
      if(skip){skip=false;return;}
      turn(e.movementX,e.movementY,settings.mouseSensitivity);return;
    }
    if(e.pointerId===stick.id){
      const x=e.clientX-stick.left,y=e.clientY-stick.top,len=Math.hypot(x,y);
      const reach=38,travel=Math.min(1,len/reach),dead=Math.min(.9,Math.max(0,settings.stickDeadZone));
      const effort=travel<=dead?0:Math.pow((travel-dead)/(1-dead),1.5);
      stick.x=len?x/len*effort:0;stick.y=len?-y/len*effort:0;
      const unit=len?Math.min(len,32)/len:0;
      knob.style.transform='translate('+x*unit+'px,'+y*unit+'px)';
    }else if(e.pointerId===look.id){
      const dx=e.clientX-look.x,dy=e.clientY-look.y;
      if(look.tap){if(Math.hypot(dx,dy)<9)return;look.tap=false;}
      if(!dx&&!dy)return;
      turn(dx,dy,e.pointerType==='touch'?settings.touchSensitivity:settings.mouseSensitivity);look.x=e.clientX;look.y=e.clientY;
    }
    wake();
  };
  function finishPointer(e){
    if(e.pointerId===stick.id){stick.x=stick.y=0;stick.id=null;knob.style.transform='';}
    if(e.pointerId===look.id){look.id=null;if(look.tap&&e.type==='pointerup')act();look.tap=false;}
    if(ui.hasPointerCapture(e.pointerId))ui.releasePointerCapture(e.pointerId);
  }
  ui.onpointerup=ui.onpointercancel=ui.onlostpointercapture=finishPointer;

  const pressed=code=>Number(keys.has(code));
  function sail(camera,dt,time,calm,pad){
    const throttle=pressed('KeyW')+pressed('ArrowUp')-pressed('KeyS')-pressed('ArrowDown')+stick.y+pad.y;
    const rudder=pressed('KeyD')+pressed('ArrowRight')-pressed('KeyA')-pressed('ArrowLeft')+stick.x+pad.x;
    const oldYaw=boat.yaw;
    tickSailing(boat,dt,throttle,rudder);
    yaw+=swing(oldYaw,boat.yaw);
    position.set(boat.x-.76*Math.sin(boat.yaw),0,boat.z-.76*Math.cos(boat.yaw));
    // Offset the chase view off the starboard quarter so the mast and
    // mainsail never hide the boating lane or clip into the camera.
    const sx=Math.sin(boat.yaw),cz=Math.cos(boat.yaw);
    camera.position.set(boat.x-sx*7.7+cz*2.9,3.9+(calm?0:waveHeight(boat.x,boat.z,time)*.18),boat.z-cz*7.7-sx*2.9);
    camera.rotation.set(pitch,yaw+Math.PI,0,'YXZ');
    speed=Math.abs(boat.speed);
    if(clock>=ashoreAt){ashoreAt=clock+.3;ashore=footing();}
    hud.reading({speed:(speed*1.94).toFixed(1),where:boat.blocked?'Shallows. Turn away':heading()});
  }
  // The island over the bow, and how far its landing is; open water when neither is.
  const harbour=[0,1].map(i=>{const x=i?-84:-78;return coast.shores[i].localToWorld(new T.Vector3(x,0,shoreZ(x,.12,i)));});
  function heading(){
    let name='Open water',least=.72;
    harbour.forEach((p,i)=>{
      const off=Math.abs(swing(boat.yaw,Math.atan2(p.x-boat.x,p.z-boat.z)));
      if(off<least){least=off;const d=boatRange(boat,p.x,p.z);name=islands[i]+', '+(d<20?Math.round(d):Math.round(d/10)*10)+' m';}
    });
    return name;
  }
  function walk(camera,dt,time,calm,pad){
    let forward=pressed('KeyW')-pressed('KeyS')+stick.y+pad.y;
    let side=pressed('KeyD')-pressed('KeyA')+stick.x+pad.x;
    if(seated&&dt&&(forward||side))stand();
    const turnKeys=settings.keyboardMode==='turn'&&!stick.x&&!pad.x,lookX=pressed('ArrowLeft')-pressed('ArrowRight'),lookY=pressed('ArrowUp')-pressed('ArrowDown');
    if(lookX||lookY||pad.lookX||pad.lookY)gaze=null;
    yaw+=dt*(settings.keyTurnSpeed*lookX-settings.gamepadLookSpeed*pad.lookX-(turnKeys?side*settings.turnSpeed:0));
    pitch=clamp(pitch+dt*(settings.keyLookSpeed*lookY+settings.gamepadLookSpeed*pad.lookY),-1.33,1.18);
    if(turnKeys)side=0;
    if(gaze&&dt){
      const blend=calm?1:1-Math.exp(-dt*4.3),turned=swing(yaw,gaze.yaw);
      yaw+=turned*blend;pitch+=(gaze.pitch-pitch)*blend;
      if(Math.abs(turned)<.004&&Math.abs(gaze.pitch-pitch)<.004)gaze=null;
    }
    let x=position.x,z=position.z;
    if(seated){
      const {seat}=camps[here],blend=calm?1:1-Math.exp(-dt*5);
      x+=(seat.x-x)*blend;z+=(seat.z-z)*blend;
    }else{
      const magnitude=Math.hypot(forward,side),pace=land?(wearing?3.5:5.3):8;
      const move=dt*pace/Math.max(1,magnitude);
      x=clamp(x+move*(forward*Math.sin(yaw)-side*Math.cos(yaw)),X0,X1);
      z=clamp(z+move*(forward*Math.cos(yaw)+side*Math.sin(yaw)),Z0,Z1);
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
    }
    const h=floor(x,z);
    speed=seated?0:distance({x,z})/Math.max(.001,dt);position.set(x,h,z);ground=h;
    if(ground>0)here=position.z>0?0:1;
    if(land!==(ground>.28)){
      land=!land;cue('splash');
      if(!land&&placing){endPlacement();note('Camp is set up on land.');}
      else if(!land&&!wearing)note('Your gear is on '+islands[gearPoint.isle]+'. You can swim without it, but not dive.');
    }
    step+=speed*dt;
    const wave=waveHeight(position.x,position.z,time);
    const lift=Math.max(ground+(seated?1.02:1.59),.79+wave*.66);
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
    if(placing)followCamp(dt,calm);
    hud.reading(null);
  }
  function update(camera,dt,time,calm){
    if(!active)return;
    clock+=dt;hud.tick(clock);
    const busy=away();
    // The settings menu closes onto a button that is not shown here, so the keyboard comes back to the beach.
    if(wasAway&&!busy&&!ui.contains(document.activeElement))ui.focus({preventScroll:true});
    wasAway=busy;
    const pad=window.oceanInput?.pad??still,live=padMoves(pad,busy?0:dt);
    (boat.riding?sail:walk)(camera,live,time,calm,live?pad:still);
    camera.updateMatrixWorld();
    propsReady.animate(time,position);
    for(const site of camps)site.tick(time,calm);
    beckon(camera,time,calm);
    hud.offer(offer(),camera);
    hud.placing(placing&&{text:placing.result?.reason??'',fits:Boolean(placing.result?.valid)});
    hud.back(placing?'Cancel the camp':seated?'Stand up':boat.riding?'Leave the boat':'Back to the surface');
    const hop=land&&!placing&&!seated;
    if(hud.leap.hidden===hop)hud.leap.hidden=!hop;
  }
  return {landings,takePhoto:cameraTools.capture,press,get active(){return active;},
    get state(){
      const o=offer();
      return {active,land,wearing,speed,here,jumping:jumpY!==null,x:position.x,z:position.z,yaw,pitch,offer:o?[o.verb,o.thing].filter(Boolean).join(' '):null,card:hud.card,
        finds:recovered.size,seated,pitched:Boolean(camps?.[here].pitched),lit:Boolean(camps?.[here].lit),nearby:nearby?.item.name??null,placing:Boolean(placing),campValid:Boolean(placing?.result?.valid),
        boat:{...boat},photos:cameraTools.count};
    },
    // QA hooks: where things stand, and standing somewhere without swimming or walking there.
    get things(){
      const at=p=>({x:p.x,z:p.z}),site=camps?.[here];
      return {finds:(propsReady?.items??[]).map(({item,point,obj})=>({name:item.name,isle:item.isle,found:!obj.visible,...at(point)})),boat:at(boat),gear:gearPoint&&at(gearPoint),
        clearing:site&&at(site.home),seat:site&&at(site.seat),fire:site&&at(site.firePoint),tent:site&&at(site.tent),landings:harbour.map(at)};
    },
    place(x,z,facing=yaw,tilt=pitch){stand();gaze=null;reset();position.set(x,floor(x,z),z);yaw=facing;pitch=tilt;ground=position.y;land=ground>.28;here=z>0?0:1;eye=Math.max(ground+1.59,1.1);jumpY=null;wake();},
    update,close,dive};
}
