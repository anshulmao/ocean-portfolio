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
export function shoreLog(){
  return `<details class="shore-log"><summary>Island finds · ${recovered.size} / ${trail.length}</summary>
    <p>Aim at a beach marker on the surface. Progress stays in this tab.</p>
    <ol>${trail.map(item=>`<li><b>${recovered.has(item.name)?'✓ ':''}${item.name}</b> · ${islands[item.isle]}<br>${item.hint}</li>`).join('')}</ol></details>`;
}
