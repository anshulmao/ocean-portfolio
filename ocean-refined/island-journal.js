// Shore finds share the reef's per-tab lifetime. The dive score still
// describes objects actually collected below water on that dive.
export const islands=['Palm Island','North Cay'];
export const trail=[
  {isle:0,x:-60,v:.198,name:'Sun shell',hint:'On the tide line below the first pair of palms',kind:0},
  {isle:0,x:-76.42,z:46,name:'Harbour bell',hint:'On a post of the thatched jetty',kind:1},
  {isle:0,x:-96.7,v:.597,name:'Sun dial',hint:'On a flat stone at the top of the island',kind:2},
  {isle:0,x:-147.1,v:.211,name:'Message in a bottle',hint:'Against a log on the far beach',kind:3},
  {isle:1,x:-64.6,v:.208,name:'Tide shell',hint:'By the driftwood on North Cay',kind:0},
  {isle:1,x:-99.9,v:.604,name:'Star dial',hint:'Against a stone on the ridge above the cay',kind:2},
  {isle:1,x:-146,v:.176,name:'Sea glass',hint:'On wet sand at the western end of the cay',kind:3}
];
const saved='ocean-island-finds';
export const recovered=new Set();
try{
  const keys=JSON.parse(sessionStorage.getItem(saved)||'[]');
  for(const item of trail)if(keys.includes(item.name))recovered.add(item.name);
}catch{}
export function recover(item){
  if(recovered.has(item.name))return;
  recovered.add(item.name);
  try{sessionStorage.setItem(saved,JSON.stringify([...recovered]));}catch{}
  dispatchEvent(new CustomEvent('islandcue',{detail:'find'}));
}
// What the journal says. A thing not yet found is a guess and a hint, never a place to go.
export const numbers=['None','One','Two','Three','Four','Five','Six','Seven'];
export function progress(isle){
  const finds=trail.filter(f=>f.isle===isle),found=finds.filter(f=>recovered.has(f.name)).length,all=numbers[finds.length];
  if(!found)return all+' things to find';
  return (found===finds.length?'All':numbers[found]+' of')+' '+all.toLowerCase()+' found';
}
const guesses=['Something the tide left','Something that rings','Something that tells the time','Something that drifted in'];
// Keyed by the row's own words, so a find whose place is described anew keeps that description.
const hints={
  'On the tide line below the first pair of palms':'Low on the beach, by the first palms','On a post of the thatched jetty':'Out of the sun, over the water',
  'On a flat stone at the top of the island':'High ground, out of the shade','Against a log on the far beach':'The far beach, above the tide line',
  'By the driftwood on North Cay':'Among the driftwood','Against a stone on the ridge above the cay':'The top of the ridge, open to the sky',
  'On wet sand at the western end of the cay':'The western end, where the sand runs out'
};
export function entries(isle){
  return trail.filter(f=>f.isle===isle).map(({name,hint,kind})=>recovered.has(name)
    ?{kind,found:true,name,where:'Found '+hint[0].toLowerCase()+hint.slice(1)}
    :{kind,found:false,name:guesses[kind],where:hints[hint]??hint});
}
export function shoreLog(){
  return `<details class="shore-log"><summary>Island finds · ${recovered.size} of ${trail.length}</summary>
    <p>Go ashore from the surface to look for them. They are kept until you close this tab.</p>
    <ol>${islands.flatMap((island,isle)=>entries(isle).map(({found,name,where})=>`<li data-found="${found}"><b>${name}</b> · ${island}<br>${where}</li>`)).join('')}</ol></details>`;
}
