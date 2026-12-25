import {shoreIcon} from './shore-controls.js';
import {islands,progress} from './island-journal.js';
import {shoreZ,tipAt} from './reef-regions.js';

// A separate, short roll for photographs taken before, between and after
// dives. They do not belong to a dive's time/depth profile or its share flow.
const rollLimit=12;
const there=['A jetty, a sailboat and a campsite','Driftwood, a ridge and a campsite'];

function outline(index){
  const sides=[[],[]];
  for(let x=-193;x<=-38;x+=3){
    const taper=tipAt(x);
    for(const k of [0,1])sides[k].push((x+194)+','+shoreZ(x,.5+(k?1:-1)*.38*taper,index).toFixed(1));
  }
  return '<svg viewBox="0 22 160 76" aria-hidden="true"><path d="M'+[...sides[0],...sides[1].reverse()].join(' ')+'Z"/></svg>';
}

export function createShoreCamera({visit,prepare,location}){
  const dock=document.createElement('nav');
  dock.id='coast-tools';dock.setAttribute('aria-label','At the surface');
  dock.innerHTML=`<button id="visit-shore" class="w-btn" type="button" aria-haspopup="dialog">${shoreIcon('palm')}Go ashore</button>
    <button class="coast-snap w-btn w-round" type="button" title="Take a photo (C)" aria-label="Take a photo" aria-keyshortcuts="C" aria-haspopup="dialog">${shoreIcon('photo')}</button>
    <button class="coast-roll w-btn w-round" type="button" hidden aria-haspopup="dialog">${shoreIcon('album')}</button>`;
  const box=document.createElement('dialog');
  box.id='shore-stills';box.className='w-card';box.setAttribute('aria-labelledby','shore-stills-title');
  box.innerHTML=`<header><h2 id="shore-stills-title"></h2><button class="coast-done w-btn w-round w-bare" type="button" aria-label="Close" autofocus>${shoreIcon('x')}</button></header>
    <ul class="coast-visits w-rows">${islands.map((name,index)=>`<li><button class="w-row" type="button" data-visit="${index}">${outline(index)}<span>${name}<small>${there[index]}</small><small class="coast-found"></small></span></button></li>`).join('')}</ul>
    <div class="coast-photos" hidden><img alt=""><div><button class="w-btn w-round w-bare" type="button" aria-label="Previous photo">${shoreIcon('back')}</button><output></output><button class="w-btn w-round w-bare" type="button" aria-label="Next photo">${shoreIcon('back')}</button><a class="w-btn w-go" download>Save</a></div>
    <p>The last ${rollLimit} photos are kept until you reload. Save the ones you want.</p></div>
    <p class="coast-status" role="status"></p>`;
  document.body.append(dock,box);
  const title=box.querySelector('h2'),visits=box.querySelector('.coast-visits'),photos=box.querySelector('.coast-photos');
  const image=photos.querySelector('img'),save=photos.querySelector('a'),status=box.querySelector('.coast-status');
  const [prev,next]=photos.querySelectorAll('button'),roll=[];
  let current=0;
  function show(label){
    if(document.pointerLockElement)document.exitPointerLock();
    prepare();title.textContent=label;
    visits.hidden=photos.hidden=true;status.textContent='';
    box.showModal();
  }
  box.querySelector('.coast-done').onclick=()=>box.close();
  dock.querySelector('#visit-shore').onclick=()=>{
    show('Go ashore');visits.hidden=false;
    visits.querySelectorAll('.coast-found').forEach((line,isle)=>{line.textContent=progress(isle);});
    visits.querySelector('button').focus();
  };
  visits.querySelectorAll('button').forEach((btn,index)=>{
    btn.onclick=()=>{box.close();visit(index);};
  });
  function display(i){
    current=(i+roll.length)%roll.length;
    const item=roll[current];
    photos.hidden=false;
    title.textContent=item.location;
    image.alt='Photo at '+item.location;image.src=save.href=item.url;
    save.download=item.file;prev.hidden=next.hidden=roll.length===1;
    photos.querySelector('output').textContent=roll.length===1?'':(current+1)+' of '+roll.length;
  }
  prev.onclick=()=>display(current-1);
  next.onclick=()=>display(current+1);
  box.addEventListener('keydown',event=>{
    if(!photos.hidden&&event.key==='ArrowLeft')display(current-1);
    if(!photos.hidden&&event.key==='ArrowRight')display(current+1);
    event.stopPropagation();
  });
  function capture(){
    const controls=window.oceanControls;
    if(!window.oceanDiagnostics?.ready||controls?.getMode()!=='surface'||controls.getTransition()||
       document.querySelector('dialog[open]')||document.body.dataset.prelude==='on')return;
    const where=location();
    show('Photos');status.textContent='Taking the photo…';
    const fail=()=>{status.textContent='That photo did not work. Close this and try again.';};
    try{
      // Draw and copy in the same task: no persistent GPU buffer, no HUD.
      controls.render();
      const frame=controls.getRenderer().domElement,copy=document.createElement('canvas');
      copy.width=frame.width;copy.height=frame.height;
      copy.getContext('2d').drawImage(frame,0,0);
      copy.toBlob(blob=>{
        if(!blob){fail();return;}
        const url=URL.createObjectURL(blob);
        roll.push({location:where,url,file:where.toLowerCase().replaceAll(' ','-')+'-'+Date.now()+'.jpg'});
        if(roll.length>rollLimit)URL.revokeObjectURL(roll.shift().url);
        const button=dock.querySelector('.coast-roll');
        button.hidden=false;button.title='Photos';button.setAttribute('aria-label','Photos ('+roll.length+')');
        if(box.open&&visits.hidden){status.textContent='';display(roll.length-1);}
      },'image/jpeg',.92);
    }catch{fail();}
  }
  const album=()=>{if(roll.length){show('Photos');display(roll.length-1);}};
  dock.querySelector('.coast-snap').onclick=capture;
  dock.querySelector('.coast-roll').onclick=album;
  return {capture,album,get open(){return box.open;},get count(){return roll.length;}};
}
