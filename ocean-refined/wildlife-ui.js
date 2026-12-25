import { onFrame } from './journey.js';
import { SPECIES, portraitURL } from './field-guide.js';
import { period } from './bioluminescence.js';

const buttons=[];
const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="1.5"/><path d="M8 8a5.7 5.7 0 0 0 0 8m8-8a5.7 5.7 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/></svg>';
const pulseLabel='Light pulse · Reveal finds and wildlife. In open water, swim through the ring.';
for(const touch of [true,false]){
  // On touch the pulse is the deck's large button and the finds wait in its tray (index.html, controls.css).
  const anchor=document.querySelector(touch?'.touch-keys [data-action="interact"]':'#dive-photo'),tray=touch&&document.querySelector('.touch-tray');
  if(!anchor)continue;
  const button=document.createElement('button');
  button.type='button';
  button.className=touch?'w-act bloom':'bloom';
  button.title=pulseLabel;
  button.setAttribute('aria-label',button.title);
  if(!touch)button.setAttribute('aria-keyshortcuts','B');
  button.innerHTML=icon+'<span>Light pulse</span>'+(touch?'':'<kbd>B</kbd>');
  button.addEventListener('click',()=>{
    if(window.oceanControls?.bloom())document.getElementById('world')?.focus({preventScroll:true});
  });
  const bag=document.createElement('button');
  bag.type='button';bag.className=touch?'w-btn finds-tool':'finds-tool';
  bag.title='Collectibles · Track a find or check your dive log';
  bag.setAttribute('aria-label','View collectibles and clues');
  if(!touch)bag.setAttribute('aria-keyshortcuts','I');
  bag.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l5-5h8l5 5-9 12zM3 9h18M8 9l4 12 4-12-4-5z"/></svg><span>Finds</span><b data-find-count>0/11</b>'+(touch?'':'<kbd>I</kbd>');
  bag.addEventListener('click',()=>window.oceanExpedition?.openInventory());
  if(tray){tray.prepend(bag);anchor.after(button);}else anchor.after(bag,button);
  buttons.push(button);
}
addEventListener('keydown',event=>{
  if(event.code!=='KeyB'||event.repeat||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
  if(event.target.closest?.('input,textarea,select,[contenteditable],dialog')||document.querySelector('dialog[open]'))return;
  if(document.body.matches('[data-menu="open"],[data-movement-panel="open"],[data-safety-stop="true"]'))return;
  if(window.oceanControls?.bloom())event.preventDefault();
});

// Only the latest encounter is shown. No stack of notices over the dive.
const note=document.createElement('div');
note.className='wildlife-note'; note.role='status'; note.hidden=true;
note.innerHTML='<img alt=""><div><small></small><strong></strong></div>';
document.body.append(note);
let previous=null, key='', until=0, progress=-1;
onFrame((dt,controls,state,diving)=>{
  const log=window.oceanDiveLog?.current;
  if(!diving||!log){note.hidden=true;previous=null;return;}
  if(previous!==log){previous=log;key='';until=0;progress=-1;}
  const step=state.paused?-1:Math.ceil(controls.bloomRemaining*10);
  if(progress!==step){
    for(const button of buttons){
      button.setAttribute('aria-disabled',String(step!==0));
      button.title=step<0?'Resume motion to use the light pulse':step?'Light pulse recharging':pulseLabel;
      button.setAttribute('aria-label',button.title);
      button.querySelector('span').textContent=step>0?'Pulse · '+Math.ceil(step/10)+'s':'Light pulse';
      button.style.setProperty('--charge',Math.max(0,1-step/(10*period))*100+'%');
    }
    progress=step;
  }
  const ids=Object.keys(log.seen);
  if(!ids.length)return;
  const latest=ids.reduce((a,b)=>Math.max(log.seen[b].t,log.responses[b]??-1)>=Math.max(log.seen[a].t,log.responses[a]??-1)?b:a);
  const reaction=log.responses[latest]!=null;
  const next=latest+'-'+reaction+'-'+ids.length;
  if(key!==next){
    key=next;until=log.time+4.8;
    note.querySelector('img').src=portraitURL(latest);
    note.querySelector('small').textContent=reaction?'Pulse response':'Logged · '+ids.length+' species';
    note.querySelector('strong').textContent=SPECIES.find(item=>item.id===latest).name;
  }
  note.hidden=log.time>until;
});
