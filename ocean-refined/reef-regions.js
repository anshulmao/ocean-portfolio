// Horizontal map coordinates in world metres. A plan view runs x across
// and z down, while the journal rotates this rectangle to put north up.
export const HALF=106;
export const X0=-202,X1=110,Z0=-244,Z1=88,WIDTH=X1-X0,LENGTH=Z1-Z0;
export const down=z=>(z-Z0)/LENGTH;
export const insideSea=(x,z)=>x>=X0&&x<=X1&&z>=Z0&&z<=Z1;
const smooth=(x,a,b)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const bell=t=>Math.exp(-t*t);
// The jetty anchors Palm's sheltered beach. North Cay hooks around a tidal inlet.
export const beach=(x,cay=false)=>cay
  ? 45+17*bell((x+108)/24)-13*bell((x+153)/17)+3*Math.sin(.19*x)+1.1*Math.sin(.47*x)
  : 49+3.6*Math.cos(x*.158)+2*Math.sin(x*.32)+.07*(x+90)
    -13*bell((x+133)/22)+8*bell((x+172)/15);
export const tipAt=x=>smooth(-x,31,61)*(1-smooth(-x,161,200));
export function shoreWidth(x,cay){
  // Grow the backshore, keeping the reef-facing edge and jetty aligned. The
  // cay has two broad lobes and a waist; Palm swells out behind the point.
  if(cay)return 23+34*bell((x+67)/28)+22*bell((x+152)/23)
    +9*bell((x+115)/12)+3*Math.sin(.15*x)+1.1*Math.sin(.38*x);
  const width=25+22*bell((x+116)/39)+13*bell((x+68)/20)+3*Math.sin(.12*x)
    +11*bell((x+137)/18)+6*bell((x+173)/13);
  return Math.min(width,92-beach(x));
}
export const shoreZ=(x,v,cay=false)=>beach(x,cay)+v*shoreWidth(x,cay);
// A level shelf above high tide, reserved for the camp. The cay is scaled
// down in world space; both sites need the same usable footprint in metres.
export function campClearing(cay){
  const x=cay?-76:-90;
  return {x,z:shoreZ(x,.26,cay),scale:cay ? .64 : 1};
}
export const volleyballSite={x:-121,z:shoreZ(-121,.27),width:18,depth:8};
export function courtDistance(x,z){return Math.hypot(Math.max(0,Math.abs(x-volleyballSite.x)-9.4),Math.max(0,Math.abs(z-volleyballSite.z)-4.4));}
export function islandClearance(x,z,cay){return cay?campDistance(x,z,cay):Math.min(campDistance(x,z,cay),courtDistance(x,z));}
const palmSite=campClearing(false),caySite=campClearing(true);
export function campDistance(x,z,cay){
  const site=cay?caySite:palmSite;
  return Math.hypot(x-site.x,z-site.z)*site.scale;
}
export function islandHeight(x,v,cay){
  const knoll=cay ? 1.3+6*bell((x+70)/18)+.9*Math.sin(x*.18+v*6)
    : 3+4*bell((x+123)/25)+1.7*Math.sin(x*.13)+1.1*Math.sin(x*.29+v*9)+.53*Math.sin(x*.52);
  const terraces=.81*Math.sin(.22*x+v*11)*smooth(v,.41,.59)*(1-smooth(v,.8,.95));
  const hill=-1.1+tipAt(x)*(3.38*smooth(v,0,.28)+knoll*smooth(v,.28,.65)+terraces)*(1-smooth(v,.72,1));
  const court=cay?hill:hill+(2.0-hill)*(1-smooth(courtDistance(x,shoreZ(x,v,cay)),0,2.6));
  if(Math.abs(x-(cay?caySite:palmSite).x)>11)return court;
  const d=campDistance(x,shoreZ(x,v,cay),cay);
  return court+(1.98-court)*(1-smooth(d,4.1,6.9));
}
const cs=Math.cos(.23),sn=Math.sin(.23);
// Sample the same profiles as the two walkable meshes in island coordinates.
export function shoreDistance(x,z,bed=false){
  const cay=z< -145;
  if(cay){
    const dx=x+18,dz=z+167;
    x=(-cs*dx+sn*dz)/.64;z=(-sn*dx-cs*dz)/.64;
  }else if(z<0)return 100;
  if(x< -230||x>0)return 100;
  const width=shoreWidth(x,cay),a=z-beach(x,cay);
  const dx=Math.max(-200-x,x+31),dz=Math.max(-a,a-width);
  const d=Math.hypot(Math.max(dx,0),Math.max(dz,0))+Math.min(0,Math.max(dx,dz));
  if(!bed)return d*(cay ? .64 : 1);
  if(d<=0)return (islandHeight(x,a/width,cay)-.23)*(cay ? .68 : 1);
  return -1.33*(cay ? .68 : 1)-.38*d;
}
export const crossingSites=[
  {name:'Palm Island',x:-68,z:34,radius:13,height:3,signal:'#f6db92',icon:'M7 55Q32 44 85 55M44 49Q29 19 58 15M29 32Q29 13 45 20Q59 5 73 25Q53 16 45 20',
   description:'A sandy lagoon leads up to the wooden jetty. Garden eels duck into their burrows as you swim past.',clue:'Surface here and aim at the jetty to walk ashore.'},
  {name:'Ribbon canyon',x:-143,z:-51,radius:24,height:6,signal:'#e28696',icon:'M12 50Q36 40 24 16M28 55Q46 29 42 8M54 56Q43 30 69 13M68 57Q76 36 85 33',
   description:'Scarlet sea whips grow along two folded ridges. The narrow sand channel runs between them.',clue:'Watch for striped cuttlefish hovering above the rocks.'},
  {name:'Lantern basin',x:-40,z:-139,radius:22,height:6,signal:'#8acbff',icon:'M12 48Q12 20 25 18Q41 19 38 51ZM50 52Q55 7 65 9Q81 8 80 52Z',
   description:'Blue lanternfish flash above a deep bowl lined with luminous sponges.',clue:'Follow the rising shelf toward North Cay.'},
  {name:'North Cay',x:31,z:-181,radius:16,height:4,signal:'#ffd4a2',icon:'M10 31Q32 11 57 33L76 18V46L57 33Q33 56 10 31ZM41 22Q45 10 68 6',
   description:'A chain of shallow coral tables shelters schools of longfin bannerfish about twenty metres off the cay.',clue:'Surface by the palms for the island trail.'}
];
export const across=x=>(x-X0)/WIDTH;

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
    description:'Follow the blue fans around two limestone bends. The tunnel dips into a sunlit chamber and rises again at the far end.',clue:'Look for the pearl below the skylight.',entry:[84,-32,-24],focus:[88,-33,-36]},
  {name:'Glass sponge garden',x:85,z:-90,radius:13,height:6,signal:'#dbbaff',icon:'M26 55L12 25Q23 16 34 24L31 55M45 55L36 12Q48 5 59 12L54 55M67 55L62 28Q76 20 84 29L74 55M12 25Q22 33 34 24M36 12Q49 21 59 12M62 28Q73 36 84 29',
    description:'Pale lattice sponges rise above a deep shelf where comb jellies drift.',clue:'A golden hourglass rests at the foot of the sponges.'},
  ...crossingSites
];

export function regionAt(x,z){
  if(z< -108||z>23||x< -109)return crossingSites.find(r=>Math.hypot(x-r.x,z-r.z)<r.radius+6)??null;
  return REGIONS.find(r=>Math.abs(x-r.x)<22 && Math.abs(z-r.z)<(r.name==='Cathedral cave'?30:r.radius+3));
}

// One longitudinal section for the cave floor, vault, creatures, solid
// walls and exit routes. Centre and radius are in horizontal map space.
export const CAVE_HALF=23;
export function caveSection(z){
  const t=Math.min(1,Math.max(-1,(z+53)/CAVE_HALF)),s=Math.sin(t*Math.PI);
  const x=84+7.4*s+.76*Math.sin(t*Math.PI*2);
  const floor=-37-7.2*Math.cos(t*Math.PI*.5)**2+1.05*Math.sin(t*Math.PI*2);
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
  route.push([84,-32,end],[84,-16,end]);
  return route;
}
