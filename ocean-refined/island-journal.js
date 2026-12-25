// Shore finds share the reef's per-tab lifetime. The dive score still
// describes objects actually collected below water on that dive.
export const islands=['Palm Island','North Cay'];
export const trail=[
  {isle:0,x:-60,v:.20,name:'Sun shell',hint:'At the first pair of palms',kind:0},
  {isle:0,x:-78,z:44,name:'Harbour bell',hint:'On the thatched jetty',kind:1},
  {isle:0,x:-98,v:.57,name:'Sun dial',hint:'Up the sandy path to the lookout',kind:2},
  {isle:0,x:-146,v:.19,name:'Message in a bottle',hint:'On the far beach',kind:3},
  {isle:1,x:-65,v:.20,name:'Tide shell',hint:'By the driftwood on North Cay',kind:0},
  {isle:1,x:-98,v:.57,name:'Star dial',hint:'On the ridge above the cay',kind:2},
  {isle:1,x:-146,v:.19,name:'Sea glass',hint:'At the western end of the cay',kind:3}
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
    <p>Go ashore from the surface to look for them. Progress stays in this tab.</p>
    <ol>${trail.map(item=>`<li><b>${recovered.has(item.name)?'✓ ':''}${item.name}</b> · ${islands[item.isle]}<br>${item.hint}</li>`).join('')}</ol></details>`;
}
