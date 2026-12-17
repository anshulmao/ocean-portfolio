import * as T from './vendor/three.module.min.js';
import {islands} from './island-journal.js';
import {shoreZ} from './tropical-shore.js';

// A landing is a point on the scenery. Free cursors, keyboard focus,
// touch and the centre reticle can all point at the same spot.
export function shoreTargets(coast,open){
  const canvas=document.querySelector('#world');
  const projected=new T.Vector3();
  let aimed=null,armed=null;
  const targets=coast.shores.map((shore,index)=>{
    const pin=document.createElement('button');
    pin.className='landing';pin.type='button';pin.dataset.island=index;
    pin.innerHTML='<i></i><span>Visit '+islands[index]+' <b>↗</b></span>';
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
    return {pin,point,index,nearPoint};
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
  return {
    focus(i){targets[i].pin.focus({preventScroll:true});},
    update(camera,available){
      aimed=null;
      const locked=document.pointerLockElement===canvas;
      for(const {pin,point,index,nearPoint} of targets){
        projected.copy(camera.aspect<.8?nearPoint:point).project(camera);
        const x=innerWidth*(projected.x+1)/2,y=innerHeight*(1-projected.y)/2;
        const visible=available&&Math.abs(projected.z)<1&&x>10&&x<innerWidth-10&&y>12&&y<innerHeight-12;
        if(pin.hidden===visible)pin.hidden=!visible;
        if(!visible){delete pin.dataset.armed;continue;}
        if(locked&&Math.hypot(x-innerWidth*.5,y-innerHeight*.5)<34)aimed=index;
        const state=aimed===index?'aim':locked?'lock':'free';
        if(pin.dataset.mode!==state)pin.dataset.mode=state;
        const pos='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0)';
        if(pin.style.transform!==pos)pin.style.transform=pos;
        const shift=Math.min(0,innerWidth-x-104)+Math.max(0,104-x);
        pin.style.setProperty('--shift',Math.round(shift)+'px');
      }
    }
  };
}
