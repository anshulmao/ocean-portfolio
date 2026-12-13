// Horizontal map coordinates in world metres. A plan view runs x across
// and z down, while the journal rotates this rectangle to put north up.
export const HALF=106;
export const WIDTH=2*HALF;
export const across=x=>(x+HALF)/WIDTH;

export const REGIONS=[
  {name:'Turtle meadow',x:-84,z:7,radius:17,height:4,signal:'#beef8a',icon:'M21 55Q27 33 16 21Q33 32 30 55M37 55Q26 25 45 10Q35 33 47 55M54 55Q54 19 70 14Q58 36 63 55M68 55Q71 35 84 31L75 55',
    description:'Seagrass rolls across the shallows. Look for a green turtle grazing between the ribbons.',clue:'Look under the turtle’s path for a brass bell.'},
  {name:'Kelp forest',x:-85,z:-39,radius:16,height:15,signal:'#c9e17d',icon:'M25 55C4 30 45 33 24 12M47 55C69 32 27 27 49 6M70 55C49 38 85 29 72 14M47 32Q27 38 26 26M65 39Q80 45 86 32',
    description:'Tall amber fronds sway over a boulder field. Follow the fish between the stems.',clue:'A ship’s wheel lies in the clearing.'},
  {name:'Ember vents',x:-83,z:-82,radius:15,height:8,signal:'#ffb887',icon:'M14 55L27 49L31 31H39L42 46L48 20H56L61 48L66 35H73L80 55M32 25Q26 19 34 12M52 15Q59 10 50 5M69 29Q77 23 68 17',
    description:'Mineral chimneys rise from dark sand. Silver plumes trace the currents above them.',clue:'Find the lantern between the chimneys.'},
  {name:'Staghorn terrace',x:83,z:3,radius:18,height:5,signal:'#ff9e94',icon:'M46 55V16M46 39L24 30V17M46 47L67 39L75 18M29 32L16 37L10 26M46 32L60 23V11M67 39L81 34M46 24L36 17V9',
    description:'Pink staghorns and broad coral plates shelter small schools of reef fish.',clue:'Search the sandy channel for a little gold anchor.'},
  {name:'Cathedral cave',x:84,z:-53,radius:14,height:10,signal:'#8af2ff',icon:'M8 55L15 32L33 13L55 8L78 24L88 55H70Q66 25 48 28Q29 29 25 55ZM34 14L38 24L42 11M56 10L60 23L65 17',
    description:'Follow the blue fans around two limestone bends. The tunnel dips into a sunlit chamber and rises again at the far end.',clue:'Look for the pearl below the skylight.',entry:[84,-27.9,-24],focus:[88,-29,-36]},
  {name:'Glass sponge garden',x:85,z:-90,radius:13,height:6,signal:'#dbbaff',icon:'M26 55L12 25Q23 16 34 24L31 55M45 55L36 12Q48 5 59 12L54 55M67 55L62 28Q76 20 84 29L74 55M12 25Q22 33 34 24M36 12Q49 21 59 12M62 28Q73 36 84 29',
    description:'Pale lattice sponges rise above a deep shelf where comb jellies drift.',clue:'A golden hourglass rests at the foot of the sponges.'}
];

export function regionAt(x,z){
  if(Math.abs(x)<62)return null;
  return REGIONS.find(r=>Math.abs(x-r.x)<22 && Math.abs(z-r.z)<(r.name==='Cathedral cave'?30:r.radius+3));
}

// One longitudinal section for the cave floor, vault, creatures, solid
// walls and exit routes. Centre and radius are in horizontal map space.
export const CAVE_HALF=23;
export function caveSection(z){
  const t=Math.min(1,Math.max(-1,(z+53)/CAVE_HALF)),s=Math.sin(t*Math.PI);
  const x=84+7.4*s+.76*Math.sin(t*Math.PI*2);
  const floor=-33-7.2*Math.cos(t*Math.PI*.5)**2+1.05*Math.sin(t*Math.PI*2);
  const width=8.15-3.87*s*s+.45*Math.sin(t*11);
  const roof=10.4-2.6*s*s+4.75*Math.exp(-t*t*15);
  return {x,floor,width,roof};
}
export function inCave(x,y,z){
  if(Math.abs(z+53)>CAVE_HALF+1)return false;
  const c=caveSection(z);
  return Math.abs(x-c.x)<c.width+1 && y<c.floor+c.roof+.25;
}
export function caveExit(position){
  const sign=position.z>=-53?1:-1, route=[];
  for(let z=position.z;Math.abs(z+53)<CAVE_HALF+3;z+=sign*2.2){
    const c=caveSection(z);
    route.push([c.x,c.floor+Math.min(4.6,c.roof*.45),z]);
  }
  const end=-53+sign*(CAVE_HALF+5);
  route.push([84,-28,end],[84,-16,end]);
  return route;
}
