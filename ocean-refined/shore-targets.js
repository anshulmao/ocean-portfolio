import * as T from './vendor/three.module.min.js';
import {islands} from './island-journal.js';
import {shoreZ} from './tropical-shore.js';

// A landing is a point on the scenery. Free cursors, keyboard focus,
// touch and the centre reticle can all point at the same spot.
export function shoreTargets(coast,open){
  const canvas=document.querySelector('#world');
  const projected=new T.Vector3();
  let aimed=null,armed=null,hadLandings=false,width=innerWidth,height=innerHeight;
  const measure=()=>{width=innerWidth;height=innerHeight;};
  addEventListener('resize',measure);
  globalThis.visualViewport?.addEventListener('resize',measure);
  const targets=coast.shores.map((shore,index)=>{
    const pin=document.createElement('button');
    pin.className='landing';pin.type='button';pin.dataset.island=index;
    pin.innerHTML='<i></i><span class="w-btn"><b class="w-key">F</b>Visit '+islands[index]+'</span>';
    pin.setAttribute('aria-label','Visit '+islands[index]);
    pin.hidden=true;document.body.append(pin);
    const point=shore.localToWorld(index?new T.Vector3(-65,3,shoreZ(-65,.21,true)):new T.Vector3(-78,3.4,43));
    const nearPoint=index?point:shore.localToWorld(new T.Vector3(-49,2.6,shoreZ(-49,.2)));
    pin.onclick=e=>{
      if(e.detail&&e.pointerType==='touch'&&armed!==pin){
        armed=pin;pin.dataset.armed='true';return;
      }
      open(index);
    };
    return {pin,point,index,nearPoint,visible:false,mode:null,x:NaN,y:NaN,shift:NaN};
  });
  document.addEventListener('pointerdown',e=>{
    if(armed&&!armed.contains(e.target)){delete armed.dataset.armed;armed=null;}
    if(aimed!==null&&document.pointerLockElement===canvas&&e.button===0){
      e.preventDefault();e.stopImmediatePropagation();open(aimed);
    }
  },true);
  addEventListener('keydown',e=>{
    if(aimed!==null&&!e.repeat&&e.code==='KeyF'){
      e.preventDefault();e.stopImmediatePropagation();open(aimed);
    }
  },true);
  function hide(target){
    if(!target.visible)return;
    target.visible=false;target.pin.hidden=true;
    if(armed===target.pin){delete armed.dataset.armed;armed=null;}
  }
  return {
    focus(i){targets[i].pin.focus({preventScroll:true});},
    update(camera,available){
      aimed=null;
      // Underwater, in menus, and on land no landing can be pointed at.
      // Hide the buttons once at the transition, not via DOM/projection work
      // on every underwater frame. Do not keep a hidden two-tap arm alive.
      if(!available){
        if(hadLandings){
          for(const target of targets) hide(target);
          hadLandings=false;
        }
        return;
      }
      hadLandings=true;
      const locked=document.pointerLockElement===canvas,portrait=camera.aspect<.8;
      for(const target of targets){
        const {pin,point,index,nearPoint}=target;
        projected.copy(portrait?nearPoint:point).project(camera);
        const x=width*(projected.x+1)/2,y=height*(1-projected.y)/2;
        const visible=Math.abs(projected.z)<1&&x>10&&x<width-10&&y>12&&y<height-12;
        if(!visible){hide(target);continue;}
        if(!target.visible){target.visible=true;pin.hidden=false;}
        if(locked&&Math.hypot(x-width*.5,y-height*.5)<34)aimed=index;
        const state=aimed===index?'aim':locked?'lock':'free';
        if(target.mode!==state){target.mode=state;pin.dataset.mode=state;}
        const px=Math.round(x),py=Math.round(y);
        if(target.x!==px||target.y!==py){target.x=px;target.y=py;pin.style.transform='translate3d('+px+'px,'+py+'px,0)';}
        const shift=Math.round(Math.min(0,width-x-104)+Math.max(0,104-x));
        if(target.shift!==shift){target.shift=shift;pin.style.setProperty('--shift',shift+'px');}
      }
    }
  };
}
