import * as THREE from './vendor/three.module.min.js';
import {closeSet,groundAt,openingShore,LEAVES_FAR,MAP} from './tropical-shore.js';
import {createIslandLife} from './island-life.js';
import {makeSailingState} from './lagoon-sailing.js';
import {waveHeight,sea} from './shaders.js';
import {islandScale,toWorld,turnToWorld} from './island-plan.js';
import {BARE,FOREST,WOOD,solidSet,tube} from './island-stone.js';
import {castingPalms,createIslandLook,createPlants,createShade,staticMesh} from './island-look.js';

const rgb=hex=>new THREE.Color(hex).toArray();
// Adds a Three.js geometry to a mesh of coloured solids; `both` shows it from behind as well.
function weld(set,geometry,color,look={},both=false){
  const p=geometry.attributes.position,n=geometry.attributes.normal,uv=geometry.attributes.uv,index=geometry.index?[...geometry.index.array]:[...Array(p.count).keys()];
  for(const side of both?[1,-1]:[1]){
    const first=set.count;
    for(let i=0;i<p.count;i++)set.vertex(p.getX(i),p.getY(i),p.getZ(i),n.getX(i)*side,n.getY(i)*side,n.getZ(i)*side,color,{u:uv?uv.getX(i):0,v:uv?uv.getY(i):0,...look});
    for(let i=0;i<index.length;i+=3)side>0?set.index.push(first+index[i],first+index[i+1],first+index[i+2]):set.index.push(first+index[i],first+index[i+2],first+index[i+1]);
  }
  geometry.dispose();
}
// A sawn board: the grain runs along its longest side.
function board(set,x,y,z,sx,sy,sz,color,{turn=0,tilt=0,look={}}={}){
  const g=new THREE.BoxGeometry(sx,sy,sz),p=g.attributes.position,uv=g.attributes.uv,n=g.attributes.normal,along=sx>=sy&&sx>=sz?0:sy>=sz?1:2,k=Math.abs(x*7.3+z*3.1+y)%1;
  for(let i=0;i<p.count;i++){
    const c=[p.getX(i),p.getY(i),p.getZ(i)],other=[0,1,2].filter(q=>q!==along&&Math.abs(n.getComponent(i,q))<.5)[0]??(along+1)%3;
    uv.setXY(i,c[along]*.55+k*5,c[other]*.9+k*3);
  }
  if(tilt)g.rotateZ(tilt);if(turn)g.rotateY(turn);
  weld(set,g.translate(x,y,z),color,{layer:WOOD,...look});
}

// Far ridges: folded green slopes with a wooded skyline. The opening view faces +Z, with the left skyline kept clear
// behind the introduction.
const ridges=[
  {x:-162,z:132,w:154,d:51,h:34,phase:1.4},{x:-199,z:268,w:244,d:96,h:93,phase:3.7},{x:-324,z:226,w:184,d:76,h:62,phase:2.1},
  {x:-211.4,z:-326.2,w:75,d:33,h:17,phase:.3},{x:-376.6,z:-547.4,w:96,d:46,h:25,phase:2.1},{x:239.4,z:-378,w:86,d:38,h:11,phase:3.5},{x:393.4,z:-593.6,w:105,d:49,h:23,phase:4.7}
];
function highlands(economy){
  const set=solidSet(),low=new THREE.Color('#2f5a3a'),high=new THREE.Color('#5f7f3e'),stone=new THREE.Color('#6d655a'),color=new THREE.Color();
  ridges.forEach((island,k)=>{
    const near=k<3,cols=near?(economy?52:86):(economy?22:32),rows=near?(economy?17:21):7,first=set.count;
    const at=(u,v)=>{
      const outline=Math.pow(Math.max(0,Math.sin(Math.PI*u)),.65),cross=Math.pow(Math.max(0,Math.sin(Math.PI*v)),1.25);
      const crest=.42+.33*Math.exp(-(((u-.35)/.13)**2))+.42*Math.exp(-(((u-.64)/.16)**2));
      // Spurs and gullies run down from the crest, sharp on top and washed smooth at the foot.
      const spur=Math.abs(Math.sin(u*31+v*4+island.phase*5+1.2*Math.sin(u*13)))*.5+Math.abs(Math.sin(u*73-v*9+island.phase))*.22;
      const y=island.h*outline*cross*crest*(1.06-.34*spur*Math.min(1,cross*1.6)+.1*Math.sin(u*17+island.phase*3)+.03*Math.sin(u*184+v*21))-.65;
      return [island.x+(u-.5)*island.w,y,island.z+(v-.5)*island.d*(.4+.6*Math.pow(Math.sin(Math.PI*u),.6))+Math.sin(u*16+island.phase)*1.5,spur];
    };
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const u=i/cols,v=j/rows,e=.006,p=at(u,v),a=at(Math.min(1,u+e),v),b=at(u,Math.min(1,v+e*3)),c=at(Math.max(0,u-e),v),d=at(u,Math.max(0,v-e*3));
      const t=[a[0]-c[0],a[1]-c[1],a[2]-c[2]],s=[b[0]-d[0],b[1]-d[1],b[2]-d[2]],n=[s[1]*t[2]-s[2]*t[1],s[2]*t[0]-s[0]*t[2],s[0]*t[1]-s[1]*t[0]],l=Math.hypot(...n)||1;
      color.copy(low).lerp(high,.2+.6*(1-p[3])+.15*Math.sin(u*52+v*7)).lerp(stone,THREE.MathUtils.smoothstep(p[1]/island.h,.55,1)*THREE.MathUtils.smoothstep(p[3],.35,.7)*.75);
      set.vertex(p[0],p[1],p[2],n[0]/l,n[1]/l,n[2]/l,color.toArray(),{layer:FOREST,shade:.72+.28*(1-p[3])});
      if(i&&j){const q=first+j*(cols+1)+i;set.quad(q-cols-2,q-1,q,q-cols-1);}
    }
  });
  return set.done();
}

// An open-sided thatched landing, just outside the navigable reef.
function landing(){
  const set=solidSet(),grey=[.40,.345,.285],brown=[.33,.25,.18],straw=[.52,.40,.235],shift=(c,k)=>c.map(q=>q*k);
  let seed=1;const rand=()=>(seed=(seed*16807)%2147483647)/2147483647;
  board(set,-70,1.42,42,17,.22,.3,brown);board(set,-70,1.42,41.1,17,.22,.2,brown);board(set,-70,1.42,42.9,17,.22,.2,brown);
  for(const x of [-80.2,-78,-75.8])board(set,x,1.42,50,.24,.22,18,brown);
  // Hand-laid boards: none quite the length, colour or straightness of its neighbour.
  for(let i=0;i<35;i++)board(set,-78.21+i*.48,1.55,42+(rand()-.5)*.09,.445,.075,2.36+rand()*.1,shift(grey,.8+.42*rand()),{turn:(rand()-.5)*.022});
  for(let i=3;i<34;i++)board(set,-78+(rand()-.5)*.1,1.55,42+i*.49,5.46+rand()*.12,.075,.455,shift(grey,.8+.42*rand()),{turn:(rand()-.5)*.014});
  const pile=(x,z,r,low,high,color=brown)=>tube(set,[[x,low,z],[x+(rand()-.5)*.03,(low+high)*.5,z+(rand()-.5)*.03],[x+(rand()-.5)*.05,high,z+(rand()-.5)*.05]],[r*1.08,r,r*.94],8,shift(color,.88+.24*rand()),{wobble:.1,seed:x*17+z|0,grain:.5});
  for(let i=0;i<=6;i++)for(const edge of [-1,1]){
    const x=-62-i*2.6,z=42+edge;
    pile(x,z,.12,-1.4,2.75);
    if(edge===-1&&i%2===0){board(set,x,2.86,z,.2,.27,.2,rgb('#ffeacc'),{look:{layer:BARE,glow:1}});board(set,x,3.02,z,.28,.05,.28,brown);board(set,x,2.7,z,.26,.05,.26,brown);}
    // Rope hand-lines sag between the posts.
    if(i<6&&!(edge===-1&&i===0))for(const y of [2.42,1.98])tube(set,[0,.25,.5,.75,1].map(t=>[x-2.6*t,y-.13*Math.sin(Math.PI*t),z]),[.026,.026,.026,.026,.026],5,[.58,.49,.35],{cap:false,grain:3});
    if(!i)for(let k=0;k<4;k++)board(set,x+.3,.42+k*.25,42.94,.4,.069,.1,grey);
  }
  for(const x of [-80,-76])for(const z of [42,46])pile(x,z,.15,-1.4,4.72);
  // The arm the harbour bell hangs from.
  board(set,-76.27,3.55,46,.56,.075,.085,brown);tube(set,[[-76.12,3.16,46],[-76.36,3.51,46]],[.028,.024],6,brown);
  tube(set,[[-76.42,3.53,46],[-76.42,3.5,46.012]],[.006,.006],5,[.2,.17,.13],{layer:BARE,cap:false});
  for(const side of [-1,1]){
    const x=-78+side*3.2,z=44+side*2.95;
    board(set,-78,4.5,z,6.9,.17,.17,brown);board(set,x,4.5,44,.17,.17,6.4,brown);
    board(set,-78+side*1.8,3.92,42,.3,.5,.3,rgb('#ffeacc'),{look:{layer:BARE,glow:1}});board(set,-78+side*1.8,4.22,42,.4,.08,.4,brown);tube(set,[[-78+side*1.8,4.26,42],[-78+side*1.8,4.56,42]],[.015,.015],4,brown,{cap:false});
  }
  // Thatch: courses of palm leaf, each overlapping the one below, combed ends hanging free.
  const eave=[[-81.63,40.6],[-74.37,40.6],[-74.37,47.4],[-81.63,47.4]],top=[[-78.78,44],[-77.22,44],[-77.22,44],[-78.78,44]],courses=7;
  for(let side=0;side<4;side++){
    const a=eave[side],b=eave[(side+1)%4],c=top[side],d=top[(side+1)%4],long=Math.hypot(b[0]-a[0],b[1]-a[1]),parts=Math.round(long*4.2);
    const mid=[(a[0]+b[0])/2+78,(a[1]+b[1])/2-44],l=Math.hypot(...mid),n=[mid[0]/l*.68,.73,mid[1]/l*.68];
    const place=(s,t,out)=>{const x=a[0]+(b[0]-a[0])*s,z=a[1]+(b[1]-a[1])*s,X=c[0]+(d[0]-c[0])*s,Z=c[1]+(d[1]-c[1])*s;return [x+(X-x)*t+n[0]*out,4.42+3.12*t+n[1]*out,z+(Z-z)*t+n[2]*out];};
    for(let k=0;k<courses;k++){
      const low=k/courses-.055,high=(k+1)/courses+.03;let last=null;
      for(let i=0;i<=parts;i++){
        const s=i/parts,hang=(i%2?.05:-.012)+.03*rand(),tone=shift(straw,(.72+.36*rand())*(.86+.03*k));
        const row=[place(s,Math.min(1,high),.02),place(s,(low+high)/2,.085),place(s,low-hang,.10-.05*(i%2))].map((p,j)=>set.vertex(...p,n[0],n[1]-(j===2?.25:0),n[2],tone,{layer:WOOD,shade:[.55,1,.8][j],u:j*.4+k*.3,v:s*long*.8}));
        if(last){set.quad(last[0],row[0],row[1],last[1]);set.quad(last[1],row[1],row[2],last[2]);}
        last=row;
      }
    }
    const under=[place(0,-.02,-.02),place(1,-.02,-.02),place(1,1,-.05),place(0,1,-.05)].map((p,j)=>set.vertex(...p,-n[0],-n[1],-n[2],shift(straw,.5),{layer:WOOD,shade:j<2?.62:.3,u:j<2?0:2,v:j===1||j===2?long*.8:0}));
    set.quad(under[3],under[2],under[1],under[0]);
  }
  tube(set,[[-79.05,7.5,44],[-78,7.6,44],[-76.95,7.5,44]],[.16,.2,.16],7,shift(straw,.8),{wobble:.2,seed:4,grain:.8});
  return set.done();
}

// Hull cross sections keep the bow pointed and the waterline narrow.
function shipHull(length,width,height){
  const shape=new THREE.Shape();
  shape.moveTo(-length*.5,0);shape.lineTo(-length*.36,-width*.5);shape.lineTo(length*.34,-width*.5);shape.lineTo(length*.5,0);
  shape.lineTo(length*.34,width*.5);shape.lineTo(-length*.36,width*.5);shape.closePath();
  return new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false,steps:1}).rotateX(-Math.PI/2).translate(0,-.3,0);
}
const box=(x,y,z,sx,sy,sz)=>new THREE.BoxGeometry(sx,sy,sz).translate(x,y,z);
const cylinder=(x,y,z,radius,height)=>new THREE.CylinderGeometry(radius,radius,height,6).translate(x,y,z);
const triangles=points=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.computeVertexNormals();return g;};
const paint={hull:rgb('#334b53'),cream:rgb('#e6e1cd'),metal:rgb('#586569'),cargo:rgb('#796b5e'),sail:rgb('#fff6e4'),trim:rgb('#ed522c'),teak:rgb('#744632')};
function sailboat(){
  const set=solidSet(),put=(parts,color,look={gloss:.12},both=false)=>parts.forEach(part=>weld(set,part,color,look,both));
  put([shipHull(9,2.3,.85),box(-1.08,.98,-.66,.79,.34,.06),box(-.08,.98,-.66,.86,.34,.06),box(.1,.22,0,7.88,.16,2.28)],paint.hull,{gloss:.3});
  put([box(-.3,.6,0,4.5,.25,1.65),box(.97,.7,0,1.78,.27,1.43),box(-2.93,.66,0,1.35,.12,1.25),box(2.64,.54,0,1.62,.19,.95),
    ...[-1,1].flatMap(s=>[box(-1.9,.71,s*.83,2.1,.19,.24),box(-.1,.68,s*.87,3.75,.09,.09)])],paint.cream);
  for(let i=-5;i<=5;i++)board(set,-2.48,.747,i*.068,1.96,.055,.059,paint.teak);
  put([box(-2.39,.93,0,1.18,.08,.12).rotateY(.1),box(-3.7,.48,0,.09,.9,.48)],paint.teak);
  put([cylinder(.4,4.8,0,.075,9),box(-1.8,1.4,0,4.4,.09,.09)],paint.metal,{gloss:.4});
  // Curved panels bow into the wind. Keep the jib, boom and rigging
  // separated so a strip of sky stays visible between the two sails.
  const canvas=[],stripe=[];
  for(const jib of [false,true]){
    const panel=(u,v)=>{const foot=jib?1.52:1.54,span=(jib?3.53:-4.21)*(1-v);return [(jib?.74:.25)+span*u,foot+v*(jib?6.42:7.57)+.18*u*(1-v),-.11-(1-v)*(.14*u+.91*Math.sin(u*Math.PI))];};
    for(let j=0;j<10;j++)for(let i=0;i<7;i++){
      const u=i/7,v=j/10,a=panel(u,v),b=panel(u+1/7,v),c=panel(u+1/7,v+.1),d=panel(u,v+.1);
      ((!j||!jib&&(j===6||j===7))?stripe:canvas).push(...a,...b,...c,...a,...c,...d);
    }
  }
  stripe.push(.4,9.38,0,-.92,9.05,0,.4,8.8,0);
  weld(set,triangles(canvas),paint.sail,{},true);weld(set,triangles(stripe),paint.trim,{},true);
  put([box(.04,.42,1.143,6.65,.08,.035),box(.04,.42,-1.143,6.65,.08,.035),box(-2.82,.8,.34,.58,.13,.16),box(-2.82,.8,-.34,.58,.13,.16)],paint.trim);
  return set.done();
}
function cargoShip(){
  const set=solidSet(),put=(parts,color)=>parts.forEach(part=>weld(set,part,color));
  put([shipHull(24,4.6,1.65)],paint.hull);
  put([box(-7.1,2.5,0,4.2,2.6,3.7),box(-7.4,4.1,0,3.3,.7,4),box(-7.8,5.4,0,.14,2,.14)],paint.cream);
  put([box(-5.1,4.2,0,.85,1.8,.85),box(-7.3,3.96,-2.02,2.8,.35,.05)],paint.metal);
  put([box(0,2,-.95,4.8,1.55,1.6),box(0,2,.95,4.8,1.55,1.6),box(5.2,2,-.95,4.8,1.55,1.6),box(5.2,2,.95,4.8,1.55,1.6)],paint.cargo);
  return set.done();
}

// The coast seen from the reef: two islands that can be walked on, the ridges behind them and what passes by.
// All distances are world metres.
export function createDistantScenery({economy=false,skyMap,preparedBank}={}){
  const root=new THREE.Group();root.name='Distant islands and passing ships';
  const bank=preparedBank??openingShore(economy),{coast}=bank,plans=[bank,coast.cay].map(geometry=>geometry.userData.plan);
  const look=createIslandLook({skyMap,leaves:coast.leaves,leafSize:LEAVES_FAR});
  const add=(set,material,name,parent=root)=>{const mesh=staticMesh(set,material,name);parent.add(mesh);return mesh;};
  add(highlands(economy),look.solid,'Far ridges');
  const jetty=add(landing(),look.solid,'Lagoon jetty');

  const shores=[bank,coast.cay].map((geometry,isle)=>{
    const mesh=new THREE.Mesh(geometry,look.ground({data:geometry.coast.map,width:MAP[0],height:MAP[1]}));
    mesh.name=isle?'North cay':'Coconut palms and coral sand';mesh.userData.look=look;root.add(mesh);
    if(isle){mesh.scale.set(.64,.68,.64);mesh.rotation.y=Math.PI+.23;mesh.position.set(-18,0,-167);}
    return mesh;
  });
  root.updateMatrixWorld(true);
  // Plants are drawn in world coordinates and real metres on both islands.
  plans.forEach((plan,isle)=>{
    for(const p of plan.palms){
      const [lx,lz]=turnToWorld(plan.cay,p.dx,p.dz);
      Object.assign(p,{isle,place:{root:[...toWorld(plan.cay,p.x,p.y,p.z),p.h],form:[lx,lz,p.seed,p.dead]}});
    }
    for(const s of plan.shrubs)Object.assign(s,{isle,place:{root:[...toWorld(plan.cay,s.x,s.y,s.z),s.r],form:[s.h,s.kind,s.seed*.999+Math.floor(s.tone*16),1],lie:s.lie}});
  });
  const plants=createPlants(plans,look,economy);root.add(...plants.meshes);
  const isles=[bank,coast.cay].map((geometry,isle)=>{
    const {stones,pines}=geometry.coast,middle=shores[isle].localToWorld(new THREE.Vector3(-112,0,66));
    const set={middle,stones:add(stones,look.solid,'Weathered granite '+isle),pines:add(pines,look.still,'Screw-pines '+isle),near:null};
    const box=new THREE.Box3().setFromObject(shores[isle]);
    set.box=[box.min.x-6,box.min.z-8,box.max.x+6,box.max.z+4];
    set.trees=castingPalms(plans[isle],look);root.add(set.trees);
    set.casters=[set.stones,...isle?[]:[jetty],set.trees];
    return set;
  });
  const shade=createShade(look,economy),life=createIslandLife(root,shores,economy);

  const yacht=new THREE.Group();yacht.name='Palm lagoon sailboat';root.add(yacht);
  const boat=makeSailingState();add(sailboat(),look.solid,'Sailboat',yacht);
  const freighter=new THREE.Group();freighter.name='Far coastal freighter';root.add(freighter);
  add(cargoShip(),look.solid,'Freighter',freighter);freighter.rotation.y=.08;

  const counts={islands:ridges.length+2,ships:2,meshes:0,triangles:0,shoreWildlife:life.counts};
  root.traverse(object=>{if(object.isMesh){counts.meshes++;counts.triangles+=(object.geometry.index?.count??object.geometry.attributes.position.count)/3;}});

  // The close-up set (undergrowth, shells, finely cut stones, large textures) is made once, in the shore worker, when
  // someone comes near an island. Until it arrives the opening set stands in; without a worker it always does for textures.
  let asked=false,camera=null,here=-1,lastTime=0;
  function settle(near){
    near.forEach((set,isle)=>{
      const mine=isles[isle];
      mine.near=[add(set.stones,look.solid,'Granite and driftwood '+isle),add(set.debris,look.solid,'Shells and husks '+isle),add(set.undergrowth,look.still,'Undergrowth '+isle)];
      mine.marks=set.debris.marks;
      for(const mesh of mine.near){mesh.visible=false;mesh.updateMatrixWorld(true);}
    });
  }
  function closeUp(){
    asked=true;
    if(!coast.worker){settle(closeSet(plans,economy,shores.map(shore=>(x,z)=>groundAt(shore.geometry,x,z))));return;}
    coast.worker.onmessage=({data})=>{
      if(data.near)settle(data.near);
      if(data.surfaces)look.setSurfaces(data.surfaces,economy?256:512);
      if(data.leaves)look.setLeaves(data.leaves,512);
    };
    coast.worker.postMessage({close:true,leaves:512,surfaces:economy?256:512});
  }
  // Only a stretch of shore around the visitor carries its small things.
  const spot=new THREE.Vector3(),back=shores.map(shore=>shore.matrixWorld.clone().invert());
  function windowed(mesh,marks,reach,x){
    const from=i=>i?marks[i*2-1]:0,seek=limit=>{let a=0,b=marks.length/2;while(a<b){const m=a+b>>1;if(marks[m*2]<limit)a=m+1;else b=m;}return a;};
    const start=from(seek(x-reach)),end=from(seek(x+reach));
    mesh.geometry.setDrawRange(start,end-start);mesh.visible=end>start;
  }
  // The light and the camera are only known while a frame is being drawn; the shadow map is brought up to date then.
  shores.forEach((shore,isle)=>{shore.onBeforeRender=(renderer,scene,view)=>{
    if(look.shared.uCasting.value)return;
    camera=view;
    if(isle!==here)return;
    if(shade.stale(isle))shade.draw(renderer,scene,view,isle,isles[isle].box,isles[isle].casters);
  };});
  const light=new THREE.Vector3(),shown=[true,true];
  function update(elapsed,night,underwater,eye,calm=false){
    root.visible=underwater<.4;
    if(!root.visible)return;
    const dt=Math.min(.1,Math.max(0,elapsed-lastTime));lastTime=elapsed;look.update(elapsed,dt,night,calm);
    here=-1;
    if(eye)isles.forEach(({middle},isle)=>{
      // Distance from the island's long axis, not its middle: both are a hundred metres long and more.
      spot.copy(eye).applyMatrix4(back[isle]);const k=islandScale(isle),d=Math.hypot(Math.max(0,Math.abs(spot.x+112)-62),spot.z-66)*k;
      if(d<34)here=isle;
      if(d<62&&!asked)closeUp();
    });
    isles.forEach((set,isle)=>{
      const close=isle===here&&set.near;
      set.stones.visible=set.pines.visible=!close;set.trees.visible=isle===here&&shade.place!==isle;
      if(!set.near)return;
      for(const mesh of set.near)mesh.visible=close;
      if(close){spot.copy(eye).applyMatrix4(back[isle]);windowed(set.near[1],set.marks,(economy?17:24)/islandScale(isle),spot.x);}
    });
    const sun=root.parent?.children.find(node=>node.isDirectionalLight);
    if(sun){shade.aim(light.copy(sun.position).sub(sun.target.position),1);shade.fade(here);}
    camera?.updateMatrixWorld();
    plants.update(eye,camera,shown);
    life.update(elapsed,calm,here<0?null:eye);
    yacht.position.set(boat.x,0,boat.z);
    yacht.rotation.y=boat.yaw-Math.PI/2;
    // Very slow bounded crossings avoid jumps on long-running previews.
    freighter.position.set(132-Math.sin(elapsed*.0009)*36,0,-355);
    for(const ship of [yacht,freighter]){
      ship.position.y=waveHeight(ship.position.x,ship.position.z,elapsed)*.16;
      // A heavier sea rolls and pitches the hulls; rain haze (scene fog) hides them with the islands.
      const heave=1+(sea.gain-1)*9+sea.swell*14;
      ship.rotation.z=calm?0:Math.sin(elapsed*.31+ship.position.x)*(ship===yacht?.023:.003)*heave;
      ship.rotation.x=calm?0:Math.sin(elapsed*.19+ship.position.z)*.0016*(heave-1);
    }
  }
  update(0,0,0);
  root.updateMatrixWorld(true);
  root.traverse(node=>{if(node!==yacht&&node!==freighter)node.matrixAutoUpdate=false;});
  return {root,update,counts,shores,boat,look,shade};
}
