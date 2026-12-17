import {SPECIES,portraitURL} from './field-guide.js';
import {SCENERY} from './site-art.js';

// Representative encounters from the resident routes, schools and drift lanes.
const habitats={
  about:'A shallow coral shelf around the old diving helmet.',
  experience:'A shell on the deep ledge, flanked by schools of reef fish.',
  projects:'A sunken trawler with fish sheltering around its deck and rigging.'
};
const wildlife={
  about:['green-turtle','powder-blue-tang','sergeant-major'],
  experience:['whitetip-reef-shark','anthias','chromis'],
  projects:['great-barracuda','yellow-tang','reef-squid'],
  'Table coral tower':['ribbon-eel','green-turtle'],
  'Brain coral dome':['giant-moray','broadclub-cuttlefish'],
  'Pillar coral cathedral':['green-turtle','anthias'],
  'Kelp grove':['comb-jelly','great-barracuda'],
  'Giant clam':['fusilier','anthias'],
  'Soft coral spire':['Bait ball','broadclub-cuttlefish','giant-trevally'],
  'Lantern garden':['comb-jelly','broadclub-cuttlefish'],
  'The arch':['thresher-shark','comb-jelly','anthias'],
  'Turtle meadow':['green-turtle'],
  'Kelp forest':['banded-sea-krait','reef-squid','comb-jelly'],
  'Ember vents':['comb-jelly','reef-squid'],
  'Staghorn terrace':['clown-triggerfish','reef-squid'],
  'Cathedral cave':['comb-jelly'],
  'Glass sponge garden':['comb-jelly','reef-squid'],
  'Palm Island':['garden-eel'],
  'Ribbon canyon':['scorpionfish','broadclub-cuttlefish'],
  'Lantern basin':['ocean-sunfish','Lanternfish'],
  'North Cay':['Longfin bannerfish']
};
export function siteFacts(id){
  const animals=(wildlife[id]||[]).map(key=>{
    const animal=SPECIES.find(s=>s.id===key);
    const art=animal ? `<img src="${portraitURL(key)}" alt="">` : logIcon('Species');
    return `<span>${art}${animal?.name||key}</span>`;
  });
  return `<div class="site-facts"><p>${habitats[id]||SCENERY[id]||''}</p>
    <strong>Look for</strong><div class="site-animals">${animals.join('')}</div></div>`;
}
const icons={
  'Dive time':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l4 2',
  'Max depth':'M3 5q2-2 5 0t5 0t5 0l3 1M12 9v12m-5-5 5 5 5-5',
  Sites:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  Photos:'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  Species:'M6 12q8-11 16 0-8 11-16 0L2 8v8l4-4M17 11v1',
  'Safety stop':'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6',
  Route:'M3 4l6-2 6 3 6-2v17l-6 2-6-3-6 2zM9 2v17M15 5v17',
  Collectibles:'M3 9l5-5h8l5 5-9 12zM3 9h18M8 9l4 12 4-12'
};
export function logIcon(name){
  return `<svg class="log-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
}
