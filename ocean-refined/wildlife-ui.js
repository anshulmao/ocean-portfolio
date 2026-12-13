import { onFrame } from './journey.js';
import { SPECIES, portraitURL } from './field-guide.js';
import { period } from './bioluminescence.js';

const buttons=[];
const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c0 6 3 9 9 9-6 0-9 3-9 9 0-6-3-9-9-9 6 0 9-3 9-9Z"/><path d="M19 2v5m-2.5-2.5h5M5 17v4m-2-2h4"/></svg>';
for(const touch of [true,false]){
  const anchor=document.querySelector(touch?'.touch-actions [data-photo]':'#dive-photo');
  if(!anchor)continue;
  const button=document.createElement('button');
  button.type='button';
  button.className=touch?'touch-key bloom':'bloom';
  button.title='Send a ripple of light through nearby wildlife';
  button.setAttribute('aria-label',button.title);
  if(!touch)button.setAttribute('aria-keyshortcuts','B');
  button.innerHTML=icon+'<span>Bloom</span>'+(touch?'':'<kbd>B</kbd>');
  button.addEventListener('click',()=>{
    if(window.oceanControls?.bloom())document.getElementById('world')?.focus({preventScroll:true});
  });
  anchor.after(button); buttons.push(button);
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
      button.setAttribute('aria-label',step<0?'Resume motion to use Bloom':step?'Bloom recharging':'Send a ripple of light through nearby wildlife');
      button.style.setProperty('--charge',Math.max(0,1-step/(10*period))*100+'%');
      button.title=step<0?'Resume motion to use Bloom':step?'Bloom recharging':'Send a ripple of light through nearby wildlife';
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
    note.querySelector('small').textContent=reaction?'Bloom response':'Logged · '+ids.length+' species';
    note.querySelector('strong').textContent=SPECIES.find(item=>item.id===latest).name;
  }
  note.hidden=log.time>until;
});
