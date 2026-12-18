import {encodeDive,growFan} from './memory-coral.js';
import {memorySite} from './memory-bed.js';
import {illustration,savePrint,clock,variety} from './reef-press.js';
import {SPECIES} from './field-guide.js';
import {SITES} from './journey.js';

let stop=()=>{};
export function stopGrowth(){stop();}

export function paintMemory(root,record){
  stop();
  const shape=encodeDive(record),fan=growFan(shape);
  const marks=Object.entries(record.seen).map(([id,s])=>({
    t:s.t,name:SPECIES.find(item=>item.id===id)?.name||id,depth:s.depth,
    fraction:Math.min(1,s.t/record.time)
  })).sort((a,b)=>a.t-b.t);
  marks.forEach((m,i)=>{m.tip=fan.tips[Math.floor((i+.5)/marks.length*fan.tips.length)];});
  const moments=[
    {t:0,name:'Descent'},
    ...Object.entries(record.sites).map(([id,s])=>({t:s.t,name:SITES[id]?.name||id})),
    ...marks,
    ...(record.keepsakes||[]).map(k=>({t:k.t,name:k.name})),
    {t:record.profile.reduce((best,s)=>s[1]>best[1]?s:best)[0],name:'Deepest point · '+shape.depth.toFixed(1)+' m'},
    {t:record.time,name:'Back at the surface'}
  ].sort((a,b)=>a.t-b.t);
  root.innerHTML=`<div class="memory-plate">
    <div class="memory-art"><canvas width="1010" height="640" role="img"></canvas></div>
    <div class="memory-readout"><small></small><span></span></div>
    <div class="memory-time">
      <button type="button" class="holo-chip"></button>
      <input type="range" min="0" max="1000" step="1" aria-label="Replay your dive through the coral">
      <time></time>
    </div>
  </div>
  <div class="memory-story">
    <div class="holo-label">The Memory Reef</div>
    <h3></h3>
    <p class="memory-how"></p>
    <div class="memory-actions">
      <button type="button" class="holo-chip holo-chip--go memory-visit">Visit the reef <span aria-hidden="true">→</span></button>
      <button type="button" class="holo-chip memory-save">Save print <span aria-hidden="true">↓</span></button>
    </div>
    <p class="memory-note"></p>
  </div>`;
  const get=q=>root.querySelector(q);
  const canvas=get('canvas'),slider=get('input'),toggle=get('.memory-time button');
  const title=variety(shape);
  const destination=memorySite(record.number);
  get('h3').textContent=title;
  get('.memory-how').textContent='Your path grew this sea fan, from left to right. Turns bend the branches. Deeper stretches reach farther.'+
    (marks.length?' Select a pearl to revisit a sighting.':' Spot an animal on your next dive to add a pearl.');
  get('.memory-note').textContent=destination?'Your last three fans grow off Palm Island in this tab.':'This fan has left the lagoon. You can still save its print.';
  canvas.setAttribute('aria-label',title+' from dive '+shape.number+', '+shape.distance+' metres travelled, '+marks.length+' species');
  get('.memory-visit').hidden=!destination;
  get('.memory-visit').onclick=()=>window.oceanPlan.startAt(destination);
  get('.memory-save').onclick=()=>savePrint(record,shape,fan,marks);
  const draw=illustration(canvas,fan,shape,marks);
  for(const mark of marks){
    const pin=document.createElement('button');
    pin.className='memory-pearl';pin.type='button';
    pin.style.left=(50+44*mark.tip.x)+'%';
    pin.style.top=(93-44*canvas.width/canvas.height*mark.tip.y)+'%';
    pin.title=mark.name+' · '+clock(mark.t);
    pin.setAttribute('aria-label',pin.title);
    pin.onclick=()=>{
      display(mark.fraction,mark);stop();
      get('.memory-readout span').textContent=mark.name+' · '+mark.depth+' m';
    };
    get('.memory-art').append(pin);
    mark.pin=pin;
  }
  let frame=0,fraction=0,last=0;
  function display(value,selected){
    fraction=Math.min(1,value);
    draw(selected?1:fraction);
    const time=record.time*fraction;
    const event=selected||moments.findLast(m=>m.t<=time);
    for(const mark of marks){
      const hidden=!selected&&Math.max(mark.fraction,mark.tip.birth)>fraction;
      if(mark.pin.hidden!==hidden)mark.pin.hidden=hidden;
      mark.pin.classList.toggle('selected',selected===mark);
    }
    const stamp=clock(time);
    get('.memory-readout small').textContent=stamp;
    get('.memory-readout span').textContent=event.name;
    get('time').textContent=clock(record.time);
    slider.value=String(Math.round(1000*fraction));
    slider.setAttribute('aria-valuetext',stamp+' · '+event.name);
  }
  stop=()=>{cancelAnimationFrame(frame);frame=0;last=0;toggle.textContent=fraction>=1?'Replay':'Play';};
  function tick(now){
    if(!root.closest('dialog[open]')){stop();return;}
    const dt=last?Math.min(90,now-last):0;
    last=now;
    display(fraction+dt/6400);
    if(fraction>=1)stop();
    else frame=requestAnimationFrame(tick);
  }
  function play(){
    if(fraction>=1)display(0);
    toggle.textContent='Pause';
    frame=requestAnimationFrame(tick);
  }
  slider.oninput=()=>{display(Number(slider.value)/1000);stop();};
  toggle.onclick=()=>frame?stop():play();
  display(1);stop();
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!window.oceanDiagnostics?.reducedMotion)play();
}
