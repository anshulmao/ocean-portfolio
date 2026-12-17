import {logIcon} from './site-facts.js';
import {shoreLog} from './island-journal.js';
import {FINDS} from './reef-finds.js';
import {REGIONS,caveSection,inCave} from './reef-regions.js';

// One catalogue for the expedition, archive and end-of-dive log.
const local={
  compass:['Shallow shelf','Northwest of the helmet, watch for a turning needle.'],
  hat:['The wreck','Search the sand southwest of the wreck for a three-cornered hat.'],
  sextant:['Northern slope','Look for a brass arc between the giant clam and the kelp grove.'],
  medallion:['Southern slope','Go north of the soft coral spire for a spinning star.'],
  conch:['The deep ledge','Search the sand northeast of the nautilus.']
};
const art={
  compass:'M12 2a10 10 0 1 0 .01 0M16 6l-2 8-6 4 2-8zM10 10l4 4',
  hat:'M2 9Q8 12 10 4h4q2 8 8 5l-3 9H5zM5 15h14',
  sextant:'M12 3 3 18q9 6 18 0L12 3v15M6 14q6 4 12 0M5 8h14',
  medallion:'M10 5V2h4v3m-2 0a8.5 8.5 0 1 0 .01 0M12 8l1 4 4 1-4 1-1 4-1-4-4-1 4-1z',
  conch:'M4 15C-1 4 15-2 20 8q3 8-7 13l-3-5C4 7 17 4 16 12q-2 5-5 1',
  bell:'M4 17h16q-3-3-3-8C17 3 7 3 7 9q0 5-3 8M12 2v2m-2 15q2 4 4 0',
  wheel:'M12 5a7 7 0 1 0 .01 0M12 2v20M2 12h20M5 5l14 14M5 19 19 5',
  lantern:'M7 9h10l1 11H6zM5 9l7-5 7 5M8 7C6 0 18 0 16 7M12 17q-3-1 0-5 3 4 0 5',
  anchor:'M12 2a2 2 0 1 0 .01 0M12 6v15M7 9h10M3 14q9 13 18 0M3 18v-4h4m10 0h4v4',
  pearl:'M12 2Q2 6 4 14t8 8q10-4 8-12T12 2M12 7a5 5 0 1 0 .01 0M10 11l1-1',
  hourglass:'M5 3h14M5 21h14M7 3q0 7 5 9-5 2-5 9M17 3q0 7-5 9 5 2 5 9M9 7h6M9 18h6'
};
export const catalogue=FINDS.map(f=>{
  const region=REGIONS.find(r=>r.name===f.area);
  return {...f,area:f.area||local[f.key][0],hint:region?.clue||local[f.key][1]};
});
let tracked='';
try{tracked=sessionStorage.getItem('reef-target')||'';}catch{}
export function markFind(key){
  tracked=key;
  try{sessionStorage.setItem('reef-target',key);}catch{}
  for(const button of document.querySelectorAll('[data-track-find]')){
    const active=button.dataset.trackFind===key;
    button.setAttribute('aria-pressed',String(active));
    button.textContent=active?'Tracking ✓':'Track';
  }
}
document.addEventListener('click',e=>{
  const filter=e.target.closest?.('[data-find-filter]');
  if(filter){
    const panel=filter.closest('.reef-collection');
    for(const chip of panel.querySelectorAll('[data-find-filter]'))chip.setAttribute('aria-pressed',String(chip===filter));
    for(const row of panel.querySelectorAll('[data-earned]'))row.hidden=filter.dataset.findFilter!=='all'&&filter.dataset.findFilter!==row.dataset.earned;
    return;
  }
  const button=e.target.closest?.('[data-track-find]');
  if(button)markFind(tracked===button.dataset.trackFind?'':button.dataset.trackFind);
});
addEventListener('oceanfind',e=>{if(e.detail.id===tracked)markFind('');});

export function destination([x,y,z]){
  if(!tracked)return null;
  const item=catalogue.find(f=>f.key===tracked);
  if(!item)return null;
  // The pearl lies behind rock. Guide via the nearer mouth, then aim a
  // few metres ahead on the bend instead of pointing through limestone.
  if(item.key==='pearl'&&Math.hypot(x-84,z+53)>4){
    const inside=inCave(x,y,z);
    const sign=z>=-53?1:-1;
    const next=inside?-53+sign*Math.max(0,Math.abs(z+53)-5):-53+sign*23;
    const section=caveSection(next);
    return {x:section.x,z:next,y:section.floor+4,name:inside?'Cave passage':'Cave entrance'};
  }
  return window.oceanExpedition?.locations.find(f=>f.name===item.name);
}

export function collection(record,live=false){
  const inventory=window.oceanExpedition?.inventory||[];
  const found=new Set(inventory.map(f=>f.name));
  const here=new Set((record?.keepsakes||[]).map(f=>f.id));
  const count=found.size,total=catalogue.length;
  const items=[...catalogue].sort((a,b)=>Number(here.has(b.key))-Number(here.has(a.key))||Number(found.has(b.name))-Number(found.has(a.name)));
  const cards=items.map(f=>{
    const done=found.has(f.name),active=f.key===tracked;
    const action=done?'<small>'+(here.has(f.key)?'This dive · +100':'Found')+'</small>':
      `<button type="button" data-track-find="${f.key}" aria-label="Track ${f.name}" aria-pressed="${active}">${active?'Tracking ✓':'Track'}</button>`;
    return `<li data-find-id="${f.key}" data-earned="${done}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${art[f.key]}"/></svg>
      <div><b>${f.name}</b><span>${f.area}</span></div>${action}
      <p>${done?f.line:f.hint}</p></li>`;
  }).join('');
  const status=count===total?'Collection complete':here.size+' this dive';
  const intro=live?(document.documentElement.dataset.input==='touch'?'Tap Light pulse to reveal nearby gold. Swim close and tap Collect.':'Press B for a light pulse. Swim close and press F to collect.'):'Choose Track for a compass bearing on your next swim.';
  return `<section class="reef-collection" aria-label="Collectibles">
    <div class="find-title"><strong>Reef finds · ${count} / ${total}</strong><span>${count*100} pts</span></div>
    <progress class="find-progress" value="${count}" max="${total}" aria-label="Keepsakes found"></progress>
    <p>${status} · Saved in this tab</p>
    <details ${live?'open':''}><summary>View all finds and clues</summary>
      <p>${count===total?'Every keepsake recovered.':intro}</p>
      <div class="find-filters" role="group" aria-label="Filter finds">
        <button data-find-filter="all" aria-pressed="true">All ${total}</button>
        <button data-find-filter="false" aria-pressed="false" ${count===total?'disabled':''}>Missing ${total-count}</button>
        <button data-find-filter="true" aria-pressed="false" ${count?'':'disabled'}>Found ${count}</button>
      </div><ul>${cards}</ul>
    </details>${shoreLog()}</section>`;
}

export function collectionLink(){
  const count=window.oceanExpedition?.inventory?.length||0;
  return `<button type="button" class="collection-link" aria-haspopup="dialog">${logIcon('Collectibles')} Collectibles <small>${count} / ${catalogue.length}</small><span aria-hidden="true">→</span></button>`;
}

export function openCollection(record,key){
  const page=document.createElement('dialog');
  page.id='collectibles-page'; page.setAttribute('aria-labelledby','collectibles-title');
  page.innerHTML=`<header><h2 id="collectibles-title">Collectibles</h2><button type="button" autofocus>← Back to log</button></header>${collection(record)}`;
  const details=page.querySelector('details');
  details.querySelector('summary').remove();
  details.replaceWith(...details.childNodes);
  page.querySelector('header button').onclick=()=>page.close();
  page.addEventListener('close',()=>page.remove(),{once:true});
  document.body.append(page);page.showModal();
  const row=key&&page.querySelector(`[data-find-id="${CSS.escape(key)}"]`);
  if(row){row.tabIndex=-1;row.focus();row.scrollIntoView({block:'center'});}
}
