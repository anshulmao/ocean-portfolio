import * as THREE from './vendor/three.module.min.js';
import { Mesher, tone, morayGeometry } from './living-world-shaders.js';

const ink = tone('#102034'), pearl = tone('#f4efda'), amber = tone('#ffc85a');
const slate = tone('#396384'), silver = tone('#99bed0');
const sides = [-1, 1];

function eyes(m, x, y, z, r) {
  for (const s of sides) {
    m.blob(s*x,y,z,r*.65,r,r,12,8,amber);
    m.blob(s*(x+r*.38),y,z,r*.42,r*.76,r*.76,10,7,ink);
    m.blob(s*(x+r*.75),y+r*.29,z+r*.17,r*.12,r*.18,r*.18,6,4,pearl);
  }
}

function sunfish() {
  const m = new Mesher();
  m.sweep([[0,0,-1.07],[0,0,-.82],[0,0,-.4],[0,0,.16],[0,0,.64],[0,0,.98],[0,0,1.2]],
    [[.06,.56],[.19,.78],[.32,.95],[.4,1],[.36,.84],[.23,.56],[.09,.16]],28,
    (x,y,z)=>y<-.36 ? pearl : y>.44 || z<-.9 ? slate : silver);
  for(const s of sides) {
    m.fan([[0,s*.72,-.45],[0,s*.69,.12],[0,s*1.72,-.55],[0,s*1.94,-.83],[0,s*1.8,-.89],[0,s*.66,-.78]],slate);
    m.fan([[s*.34,.14,.52],[s*.44,-.1,.44],[s*.76,-.28,-.04],[s*.63,.06,.12]],ink);
    m.sweep([[s*.33,.25,.6],[s*.36,.02,.57],[s*.34,-.21,.57]],[.012,.027,.01],6,ink);
    for(let i=0;i<6;i++) m.blob(s*.39,.09+.18*Math.sin(i*4),.33-i*.092,.014,.032,.039,7,5,pearl);
  }
  for(let i=-3;i<=3;i++) m.blob(0,i*.15,-1.04,.065,.108,.11,8,5,slate);
  m.blob(0,0,1.18,.093,.055,.042,10,6,ink);
  eyes(m,.228,.24,.93,.088);
  return m.build();
}

function thresher() {
  const m = new Mesher();
  m.sweep([[0,0,-1.55],[0,0,-1.18],[0,0,-.66],[0,0,.16],[0,0,.76],[0,0,1.15],[0,0,1.48]],
    [.055,.106,[.2,.245],[.32,.382],[.29,.33],[.208,.23],.023],22,
    (x,y)=>y<-.055 ? pearl : y<.042 ? silver : slate);
  m.fan([[0,.24,.38],[0,.84,-.19],[0,.51,-.15],[0,.24,-.34]],slate);
  m.fan([[0,0,-1.44],[0,-.48,-1.96],[0,-.16,-1.77],[0,.09,-1.58]],slate);
  // Narrow, swept upper lobe, with extra sections for the travelling tail stroke.
  const edge=[], trail=[];
  for(let i=0;i<=24;i++){
    const u=i/24, z=-1.44-2.62*u, y=1.58*u+.32*Math.sin(Math.PI*u);
    edge.push([0,y+.06*(1-u),z]); trail.push([0,y-(.13+.24*Math.sin(Math.PI*u))*(1-u),z-.22*(1-u)]);
  }
  m.ribbon(edge,trail,(x,y,z,t,a)=>a ? slate : silver);
  for(const s of sides) {
    m.fan([[s*.23,-.084,.66],[s*1.13,-.25,-.36],[s*.62,-.18,-.18],[s*.24,-.12,.1]],slate);
    m.fan([[s*.12,-.11,-.55],[s*.4,-.22,-1],[s*.1,-.14,-.9]],slate);
    for(let j=0;j<5;j++) {
      const z=.68+j*.056, x=s*(.303-j*.011);
      m.sweep([[x*.94,.103,z],[x,0,z-.03],[x*.94,-.11,z]],[.005,.012,.004],5,ink);
    }
    m.sweep([[s*.18,-.105,1.16],[s*.12,-.13,1.24],[0,-.13,1.27]],[.005,.013,.01],5,ink);
  }
  eyes(m,.21,.049,1.14,.074);
  return m.build();
}

function krait() {
  const m=new Mesher(), points=[], widths=[];
  for(let i=0;i<=144;i++){
    const u=i/144;
    points.push([0,0,1.5-3*u]);
    widths.push(u>.84 ? [.017,.095*Math.sin((1-u)*15)+.006] : .042+.028*Math.sin(u*3.7));
  }
  m.sweep(points,widths,10,(x,y,z,t)=>Math.round(t*144)%8<4 ? ink : silver);
  m.blob(0,0,1.52,.066,.057,.108,14,9,(x,y,z)=>z>1.565 || y<-.017 ? amber : ink);
  eyes(m,.055,.018,1.552,.014);
  return m.build();
}

function scorpionfish() {
  const m=new Mesher(), rust=tone('#b64632'), sand=tone('#efa26d'), wine=tone('#662639');
  const mottled=(x,y,z)=>Math.sin(38*z+16*x)+Math.cos(43*y+11*z)>.6 ? sand : y<-.06 ? wine : rust;
  m.blob(0,0,0,.17,.214,.42,32,18,mottled);
  m.blob(0,-.024,.239,.223,.21,.224,24,14,mottled);
  m.blob(0,-.085,.399,.169,.067,.092,16,8,wine);
  m.blob(0,-.122,.4,.17,.055,.1,16,8,sand);
  m.fan([[0,0,-.28],[0,.154,-.58],[0,-.143,-.58]],mottled);
  for(let i=0;i<12;i++){
    const z=.29-i*.052, y=.22+.123*Math.sin(i*.29);
    m.fan([[0,.055,z+.03],[0,y,z-.045],[0,.082,z-.11]],rust);
    m.sweep([[0,.09,z],[0,y+.03,z-.045]],[.016,.001],6,sand);
  }
  for(const s of sides) {
    for(let i=0;i<9;i++){
      const a=i*.25, b=a+.245;
      const ray=t=>[s*(.137+.34*Math.cos(t*.56)),-.14+.079*Math.cos(t*2),.14-.49*Math.sin(t*.77)];
      m.fan([[s*.117,-.06,.18],ray(a),ray(b)],i%2 ? rust : sand);
    }
    m.sweep([[s*.12,.106,.32],[s*.15,.21,.31],[s*.124,.253,.28]],[.043,.025,.005],7,rust);
  }
  eyes(m,.135,.11,.35,.051);
  return m.build();
}

function triggerfish() {
  const m=new Mesher();
  m.blob(0,0,0,.142,.31,.47,32,22,(x,y,z)=>z>.34 ? amber : y<-.04 && Math.cos(z*33)*Math.sin(y*39)>.1 ? pearl : ink);
  for(const s of sides){
    m.fan([[0,0,-.34],[0,s*.16,-.61],[0,0,-.53]],amber);
    m.fan([[0,s*.2,.04],[0,s*.36,-.32],[0,s*.13,-.36]],silver);
    m.fan([[s*.128,.046,.18],[s*.26,0,-.067],[s*.14,-.061,.13]],amber);
  }
  eyes(m,.102,.145,.232,.035);
  return m.build();
}

// One draw per animal. Local +Z points forward. All bends run from the original rest mesh.
const strokes = {
  'ocean-sunfish': 'transformed.x += .39 * max(abs(position.y)-.74,0.) * sin(t*2.5+position.y*.6);',
  'thresher-shark': 'transformed.x += .19 * max(.65-position.z,0.) * sin(3.1*t+position.z*1.54);',
  'banded-sea-krait': 'transformed.x += (.21-.085*position.z)*sin(4.8*t+position.z*4.4);',
  'scorpionfish': 'transformed.y += .013*sin(t*2.2)*smoothstep(.12,.44,abs(position.x));',
  'clown-triggerfish': 'transformed.x += .09*sin(7.*t+position.z*6.)*smoothstep(.04,.55,-position.z);',
  'giant-moray': 'transformed.y -= aRig.z*(.027+.023*sin(t*1.7)); transformed.x += .048*sin(t*1.4+position.z*5.)*smoothstep(-.2,.4,position.z);'
};
const shapes = {'ocean-sunfish':sunfish,'thresher-shark':thresher,'banded-sea-krait':krait,scorpionfish,'clown-triggerfish':triggerfish,'giant-moray':morayGeometry};

export function createReefResidents(root, floor, cover) {
  const clock={value:0}, models=new Map(), residents=[];
  function add(id,scale) {
    if(!models.has(id)){
      const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.62});
      material.onBeforeCompile=shader=>{
        shader.uniforms.uStroke=clock;
        shader.vertexShader='uniform float uStroke; attribute vec4 aRig;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfloat t=uStroke; '+strokes[id]);
      };
      material.customProgramCacheKey=()=>id;
      const geometry=shapes[id]();
      geometry.boundingSphere.radius*=1.25;
      models.set(id,new THREE.Mesh(geometry,material));
    }
    const mesh=models.get(id).clone();
    mesh.name=id; mesh.userData.creatureId=id; mesh.scale.setScalar(scale);
    root.add(mesh); residents.push(mesh);
    return mesh;
  }
  const routes=[];
  function orbit(id,scale,x,z,rx,rz,depth,rate,phase) {
    const mesh=add(id,scale);
    routes.push(time=>{
      const a=time*rate+phase, c=Math.cos(a), s=Math.sin(a);
      const px=x+rx*c, pz=z+rz*s;
      const bed=Math.max(floor(px,pz),cover(px,pz));
      mesh.position.set(px,Math.min(-2.7,Math.max(bed+3.5,depth+1.25*Math.sin(2*a))),pz);
      mesh.rotation.set(-.12*Math.cos(2*a),Math.atan2(-rx*s,rz*c),.13*Math.sin(a),'YXZ');
    });
  }
  // Each species occupies its own patch, including the full extent of each swim.
  orbit('ocean-sunfish',1.36,-42,-136,18,10,-12,.062,.6);
  orbit('ocean-sunfish',1,-18,-152,12,8,-16,.072,2);
  orbit('thresher-shark',1.26,39,-98,23,12,-15,.091,2.9);
  orbit('thresher-shark',1,48,-125,22,10,-18,.104,1);
  orbit('banded-sea-krait',1,-80,-34,8,5,-7,.16,.3);
  orbit('banded-sea-krait',.9,-91,-47,7,5,-10,.15,2);
  orbit('clown-triggerfish',1.3,77,1,7,4,-8,.19,2);
  orbit('clown-triggerfish',1.1,89,-7,6,4,-9,.21,.8);
  for(const [x,z,yaw] of [[-143,-51,.7],[-148,-59,-.45],[-138,-43,1.3],[-144,-69,2.4]]){
    const fish=add('scorpionfish',1.55);
    fish.position.set(x,floor(x,z)+.32,z);
    fish.rotation.set(Math.atan(floor(x,z-.5)-floor(x,z+.5)),yaw,Math.atan(floor(x+.5,z)-floor(x-.5,z)));
  }
  return {
    addMoray(){
      const pivot=new THREE.Group(), eel=add('giant-moray',5.7);
      eel.position.set(0,-.5,1.03);
      pivot.add(eel); root.add(pivot);
      return pivot;
    },
    update(time){clock.value=time; for(const move of routes) move(time);},
    sites:()=>residents.map(m=>({id:m.name,species:m.name,kind:'animal',position:m.getWorldPosition(new THREE.Vector3()).toArray(),length:m.geometry.boundingSphere.radius*m.scale.x*2,seen:m.visible}))
  };
}
