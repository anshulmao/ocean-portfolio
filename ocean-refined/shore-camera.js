import {shoreButton,shoreIcon} from './shore-controls.js';
import {islands,trail,recovered} from './island-journal.js';
import {shoreZ,tipAt} from './reef-regions.js';

// A separate, short roll for photographs taken before, between and after
// dives. They do not belong to a dive's time/depth profile or its share flow.
const rollLimit=12;
// What a visitor finds on each island, under its name in the picker.
const sights=['Jetty, sailboat and the lookout trail','Driftwood beach and the ridge'];

// The island's own coastline, from the same curve the shore is built on, fitted to its card.
function outline(index){
  const sides=[[],[]];let low=Infinity,high=-Infinity;
  for(let x=-193;x<=-38;x+=3){
    const taper=tipAt(x);
    for(const k of [0,1]){
      const z=shoreZ(x,.5+(k?1:-1)*.38*taper,index);
      low=Math.min(low,z);high=Math.max(high,z);sides[k].push((x+194)+','+z.toFixed(1));
    }
  }
  return '<svg viewBox="-2 '+(low-3).toFixed(1)+' 162 '+(high-low+6).toFixed(1)+'" aria-hidden="true"><path d="M'+[...sides[0],...sides[1].reverse()].join(' ')+'Z"/></svg>';
}

export function createShoreCamera({visit,prepare,location,header}){
  const dock=document.createElement('nav');
  dock.id='coast-tools';dock.setAttribute('aria-label','Explore the surface');
  dock.innerHTML=shoreButton('visit-shore','palm','Islands','','aria-haspopup="dialog"');
  const photoTools='<button class="coast-snap shore-key" type="button" title="Take a photo (C)" aria-label="Take a photo" aria-keyshortcuts="C" aria-haspopup="dialog">'+shoreIcon('photo')+'<span>Photo</span><kbd aria-hidden="true">C</kbd></button><button class="coast-roll shore-key" type="button" disabled aria-label="Open surface photos" aria-haspopup="dialog">'+shoreIcon('album')+'<span>Photos</span></button>';
  dock.insertAdjacentHTML('beforeend',photoTools);
  header.insertAdjacentHTML('beforeend',photoTools);
  const box=document.createElement('dialog');
  box.id='shore-stills';box.className='shore-sheet';box.setAttribute('aria-labelledby','shore-stills-title');
  box.innerHTML=`<header class="shore-sheet-head"><div><p class="shore-eyebrow"></p><h2 id="shore-stills-title"></h2></div><button class="coast-done shore-done" autofocus>Done</button></header>
    <div class="coast-visits">${islands.map((name,index)=>`<button data-visit="${index}">${outline(index)}<b>${name}</b><span class="coast-sights">${sights[index]}</span><span class="coast-finds"></span></button>`).join('')}
    <p>Walk the beach, set up camp or swim the lagoon. The sailboat waits at Palm Island’s jetty.</p></div>
    <div class="coast-photos" hidden><img alt=""><div><button class="shore-key" aria-label="Previous photo">${shoreIcon('left')}</button><output></output><button class="shore-key" aria-label="Next photo">${shoreIcon('right')}</button><a download>Save JPEG</a></div>
    <p>Last ${rollLimit} surface photos. Save any you want to keep before reloading.</p></div>
    <p class="coast-status" role="status"></p>`;
  document.body.append(dock,box);
  const title=box.querySelector('h2'),eyebrow=box.querySelector('.shore-eyebrow'),visits=box.querySelector('.coast-visits'),photos=box.querySelector('.coast-photos');
  const image=photos.querySelector('img'),save=photos.querySelector('a'),status=box.querySelector('.coast-status');
  const [prev,next]=photos.querySelectorAll('button'),roll=[];
  let current=0;
  function show(label,kicker='Surface'){
    if(document.pointerLockElement)document.exitPointerLock();
    prepare();title.textContent=label;eyebrow.textContent=kicker;
    visits.hidden=photos.hidden=true;status.textContent='';
    box.showModal();
  }
  box.querySelector('.coast-done').onclick=()=>box.close();
  dock.querySelector('#visit-shore').onclick=()=>{
    show('Visit an island','Above the reef');visits.hidden=false;
    visits.querySelectorAll('button').forEach((btn,i)=>{
      const finds=trail.filter(f=>f.isle===i);
      btn.querySelector('.coast-finds').textContent=finds.filter(f=>recovered.has(f.name)).length+' of '+finds.length+' finds';
    });
  };
  visits.querySelectorAll('button').forEach((btn,index)=>{
    btn.onclick=()=>{box.close();visit(index);};
  });
  function display(i){
    current=(i+roll.length)%roll.length;
    const item=roll[current];
    photos.hidden=false;
    title.textContent=item.location;eyebrow.textContent='Surface photos';
    image.alt='Photo at '+item.location;image.src=save.href=item.url;
    save.download=item.file;prev.disabled=next.disabled=roll.length===1;
    photos.querySelector('output').textContent=(current+1)+' / '+roll.length;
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
    show('Surface photos','Camera');status.textContent='Developing photo…';
    const fail=()=>{status.textContent='Couldn’t capture this frame. Close and try again.';};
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
        for(const root of [header,dock]){
          const button=root.querySelector('.coast-roll');
          button.disabled=false;button.dataset.count=roll.length;button.setAttribute('aria-label','Open surface photos ('+roll.length+')');
        }
        if(box.open&&visits.hidden){status.textContent='';display(roll.length-1);}
      },'image/jpeg',.92);
    }catch{fail();}
  }
  for(const root of [header,dock]){
    root.querySelector('.coast-snap').onclick=capture;
    root.querySelector('.coast-roll').onclick=()=>{if(roll.length){show('Surface photos','Camera');display(roll.length-1);}};
  }
  return {capture,get open(){return box.open;},get count(){return roll.length;}};
}
