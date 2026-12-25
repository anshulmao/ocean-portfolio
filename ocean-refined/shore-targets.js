import * as T from './vendor/three.module.min.js';
import {islands} from './island-journal.js';
import {shoreZ} from './tropical-shore.js';

// A landing is a point on the scenery, shown while looking around at the surface as a pin with its name on it:
// one click, one tap, or Enter on the pin steps ashore. The pin nearest the middle of the view also answers F, for
// a visitor turning the view with the arrow keys.
export function shoreTargets(coast,open){
  const canvas=document.querySelector('#world');
  const projected=new T.Vector3();
  let aimed=null,shown=0,hadLandings=false,width=innerWidth,height=innerHeight;
  const measure=()=>{width=innerWidth;height=innerHeight;};
  addEventListener('resize',measure);
  globalThis.visualViewport?.addEventListener('resize',measure);
  const targets=coast.shores.map((shore,index)=>{
    const pin=document.createElement('button');
    pin.className='landing';pin.type='button';pin.dataset.island=index;
    pin.innerHTML='<i></i><span>Step ashore · '+islands[index]+'<kbd aria-hidden="true">F</kbd></span>';
    pin.hidden=true;document.body.append(pin);
    const point=shore.localToWorld(index?new T.Vector3(-65,3,shoreZ(-65,.21,true)):new T.Vector3(-78,3.4,43));
    const nearPoint=index?point:shore.localToWorld(new T.Vector3(-49,2.6,shoreZ(-49,.2)));
    pin.onclick=()=>go(index);
    return {pin,point,index,nearPoint,visible:false,mode:null,x:NaN,y:NaN,shift:NaN};
  });
  // Stepping ashore is what the coach line about the islands teaches (coach.js): done once, it is not said again.
  function go(index){globalThis.oceanCoach?.done('ashore');open(index);}
  addEventListener('keydown',e=>{
    if(aimed!==null&&!e.repeat&&e.code==='KeyF'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest?.('input,textarea,select,[contenteditable="true"]')){
      e.preventDefault();e.stopImmediatePropagation();go(aimed);
    }
  },true);
  function hide(target){
    if(!target.visible)return;
    target.visible=false;target.pin.hidden=true;shown--;
  }
  return {
    // How many pins are in view.
    get visible(){return shown;},
    // Back from an island: its pin if it is in view, else the control that brings the pins back.
    focus(i){const pin=targets[i]?.pin;(pin&&pin.getClientRects().length?pin:document.querySelector('#explore-toggle')||canvas).focus({preventScroll:true});},
    update(camera,available){
      aimed=null;
      // Underwater, in menus, on land and with the hero up no landing can be pointed at.
      // Hide the buttons once at the transition, not via DOM/projection work
      // on every frame.
      if(!available){
        if(hadLandings){
          for(const target of targets) hide(target);
          hadLandings=false;
        }
        return;
      }
      hadLandings=true;
      const portrait=camera.aspect<.8,reach=Math.min(width,height)*.28;
      let nearest=reach;
      for(const target of targets){
        const {pin,point,index,nearPoint}=target;
        projected.copy(portrait?nearPoint:point).project(camera);
        const x=width*(projected.x+1)/2,y=height*(1-projected.y)/2;
        const visible=Math.abs(projected.z)<1&&x>10&&x<width-10&&y>12&&y<height-12;
        if(!visible){hide(target);continue;}
        if(!target.visible){target.visible=true;pin.hidden=false;shown++;}
        const off=Math.hypot(x-width*.5,y-height*.5);
        if(off<nearest){nearest=off;aimed=index;}
        const px=Math.round(x),py=Math.round(y);
        if(target.x!==px||target.y!==py){target.x=px;target.y=py;pin.style.transform='translate3d('+px+'px,'+py+'px,0)';}
        const shift=Math.round(Math.min(0,width-x-124)+Math.max(0,124-x));
        if(target.shift!==shift){target.shift=shift;pin.style.setProperty('--shift',shift+'px');}
      }
      for(const target of targets){
        const state=target.visible&&aimed===target.index?'aim':'free';
        if(target.mode!==state){target.mode=state;target.pin.dataset.mode=state;}
      }
    }
  };
}
