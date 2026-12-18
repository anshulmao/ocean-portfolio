import * as THREE from './vendor/three.module.min.js';
import { MORAY_LENGTH, MORAY_EYE } from './moray-resident.js';
import { Mesher, tone, morayGeometry, morayStroke, moraySpots } from './living-world-shaders.js';

const ink = tone('#102034'), pearl = tone('#f4efda'), amber = tone('#ffc85a');
const slate = tone('#396384'), silver = tone('#99bed0');
const sides = [-1, 1];

function eyes(m, x, y, z, r, iris = amber) {
  for (const s of sides) {
    m.blob(s*x,y,z,r*.48,r,r,8,4,iris);
    m.blob(s*(x+r*.29),y,z,r*.27,r*.74,r*.74,8,4,ink);
    m.blob(s*(x+r*.52),y+r*.26,z+r*.16,r*.08,r*.13,r*.13,4,3,pearl);
  }
}

function sunfish() {
  const m = new Mesher();
  const back = tone('#4b6178'), flank = tone('#a3b6c1'), belly = tone('#e8ebe6'), fin = tone('#3d5268'), pale = tone('#c6d3d8');
  // A disc cut off behind the fins: under a third as thick as it is deep,
  // and still deep where the clavus joins. aRig.w marks skin for the blotches.
  m.sweep([[0,0,-.92],[0,0,-.78],[0,0,-.4],[0,0,.12],[0,.01,.6],[0,.01,.95],[0,0,1.14],[0,-.01,1.22]],
    [[.05,.7],[.13,.86],[.24,.98],[.29,1],[.27,.88],[.2,.67],[.12,.41],[.055,.17]],12,
    (x,y,z)=>y<-.4 ? belly : y>.46 || z<-.8 ? back : flank,[0,0,0,1],{shoulder:.78});
  for(const s of sides) {
    // Dorsal and anal fins are thick blades with broad roots, set far back.
    m.sweep([[0,s*.7,-.4],[0,s*1.2,-.5],[0,s*1.64,-.63],[0,s*1.93,-.76]],
      [[.075,.43],[.052,.3],[.03,.17],[.008,.04]],6,fin,null,{up:[0,0,1]});
    // Small rounded pectorals, the colour of the flank and held up and back.
    m.fan([[s*.262,-.06,.48],[s*.36,-.07,.34],[s*.43,.02,.22],[s*.46,.15,.17],[s*.44,.27,.2],[s*.37,.3,.31],[s*.3,.24,.42],[s*.268,.13,.5]],back);
    m.blob(s*.274,.05,.565,.012,.062,.034,6,4,ink);
  }
  // The clavus: a scalloped rudder from fin to fin, in place of a tail.
  const root=[],edge=[];
  for(let i=-6;i<=6;i++){
    root.push([0,i*.118,-.86]);
    edge.push([0,i*.124,-1.26+i*i*.0085+(i%2===0?.05:0)]);
  }
  m.ribbon(root,edge,(x,y,z,t,a)=>a ? pale : back);
  m.blob(0,-.015,1.2,.07,.068,.03,8,4,belly);
  m.blob(0,-.015,1.216,.044,.04,.02,8,4,ink);
  eyes(m,.18,.21,.9,.074,tone('#b7c1c4'));
  return m.build();
}

function thresher() {
  const m = new Mesher(), iris = tone('#34485a');
  m.sweep([[0,0,-1.55],[0,0,-1.18],[0,0,-.66],[0,0,.16],[0,0,.76],[0,0,1.15],[0,0,1.48]],
    [.055,.106,[.2,.245],[.32,.382],[.29,.33],[.208,.23],.023],12,
    (x,y)=>y<-.055 ? pearl : y<.042 ? silver : slate,null,{shoulder:.86});
  // First dorsal over the middle of the back, then the small second dorsal and anal fins.
  m.fan([[0,.3,.42],[0,.62,.12],[0,.85,-.12],[0,.8,-.2],[0,.5,-.16],[0,.3,-.3]],slate);
  m.fan([[0,.15,-.86],[0,.27,-1],[0,.2,-1.02],[0,.12,-1.04]],slate);
  m.fan([[0,-.11,-1],[0,-.23,-1.14],[0,-.17,-1.16],[0,-.09,-1.18]],silver);
  m.fan([[0,0,-1.44],[0,-.48,-1.96],[0,-.16,-1.77],[0,.09,-1.58]],slate);
  // The upper lobe is a strap, not a whip: it keeps its width to the notch
  // under the tip. Extra sections carry the travelling tail stroke.
  const edge=[], trail=[], spine=[], girth=[];
  for(let i=0;i<=16;i++){
    const u=i/16, z=-1.44-2.62*u, y=1.58*u+.32*Math.sin(Math.PI*u);
    const notch=1-.42*Math.exp(-(((u-.9)*26)**2));
    const width=(.05+.21*(1-u)**.4)*notch*(u>.97 ? .45 : 1);
    edge.push([0,y+.06*(1-u),z]); trail.push([0,y-width,z-.2*(1-u)]);
    spine.push([0,y+.02*(1-u),z]); girth.push([.052-.044*u,.06-.048*u]);
  }
  m.ribbon(edge,trail,(x,y,z,t,a)=>a ? silver : slate);
  m.sweep(spine,girth,5,slate);
  for(const s of sides) {
    m.fan([[s*.23,-.084,.66],[s*.78,-.2,.06],[s*1.13,-.25,-.36],[s*.62,-.18,-.18],[s*.24,-.12,.1]],slate);
    m.fan([[s*.12,-.11,-.55],[s*.4,-.22,-1],[s*.1,-.14,-.9]],slate);
    for(let j=0;j<5;j++) {
      const z=.68+j*.056, x=s*(.303-j*.011);
      m.sweep([[x*.94,.103,z],[x,0,z-.03],[x*.94,-.11,z]],[.005,.012,.004],5,ink);
    }
    m.sweep([[s*.18,-.105,1.16],[s*.12,-.13,1.24],[0,-.13,1.27]],[.005,.013,.01],5,ink);
  }
  eyes(m,.207,.049,1.14,.059,iris);
  return m.build();
}

function krait() {
  const m=new Mesher(), points=[], widths=[];
  for(let i=0;i<=72;i++){
    const u=i/72;
    points.push([0,0,1.5-3*u]);
    widths.push(u>.84 ? [.017,.095*Math.sin((1-u)*15)+.006] : .042+.028*Math.sin(u*3.7));
  }
  m.sweep(points,widths,6,(x,y,z,t)=>Math.round(t*72)%4<2 ? ink : silver);
  m.blob(0,0,1.52,.066,.057,.108,8,5,(x,y,z)=>z>1.565 || y<-.017 ? amber : ink);
  eyes(m,.055,.018,1.552,.014);
  return m.build();
}

function scorpionfish() {
  const m=new Mesher(), rust=tone('#b64632'), sand=tone('#efa26d'), wine=tone('#662639');
  const mottled=(x,y,z)=>Math.sin(38*z+16*x)+Math.cos(43*y+11*z)>.6 ? sand : y<-.06 ? wine : rust;
  // A broad armoured cheek tapering to a narrow tail, with an upturned
  // lower jaw. The fins still fan out beyond the head when seen from above.
  m.sweep([[0,0,-.38],[0,0,-.26],[0,.006,-.06],[0,0,.12],[0,-.01,.24],[0,-.038,.356],[0,-.069,.45]],
    [[.04,.054],[.075,.097],[.148,.18],[.197,.21],[.22,.195],[.188,.137],[.127,.044]],8,mottled,null,{shoulder:.68});
  m.sweep([[0,-.141,.27],[0,-.147,.385],[0,-.118,.487]],[[.153,.069],[.166,.056],[.125,.026]],8,
    (x,y)=>y>-.119?wine:sand,null,{shoulder:.76});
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
  eyes(m,.136,.102,.316,.038);
  return m.build();
}

function triggerfish() {
  const m=new Mesher();
  // The clown trigger's pinched mouth, high forehead and locking first
  // dorsal spine are visible even before its flank markings resolve.
  m.sweep([[0,0,-.425],[0,.002,-.321],[0,.004,-.169],[0,0,.047],[0,.002,.213],[0,-.028,.355],[0,-.064,.462]],
    [[.037,.055],[.058,.106],[.109,.209],[.144,.29],[.121,.228],[.072,.114],[.041,.033]],8,
    (x,y,z)=>z>.42 || (y>.16 && z<.12)?amber:ink,[0,0,0,1],{shoulder:.74});
  m.fan([[0,.22,.169],[0,.421,.112],[0,.233,.084]],amber);
  m.fan([[0,.083,-.387],[0,.027,-.472],[0,-.027,-.472],[0,-.08,-.387]],ink);
  for(const s of sides){
    m.fan([[0,0,-.383],[0,s*.16,-.61],[0,s*.065,-.575],[0,0,-.57]],(x,y,z)=>z<-.52 ? ink : amber);
    m.fan([[0,s*.2,.04],[0,s*.36,-.32],[0,s*.13,-.36]],silver);
    m.fan([[s*.128,.046,.18],[s*.26,0,-.067],[s*.14,-.061,.13]],amber);
  }
  eyes(m,.094,.135,.205,.029);
  return m.build();
}

// One draw per animal. Local +Z points forward. All bends run from the original rest mesh.
const strokes = {
  // Both fins of a sunfish sweep to the same side together, tip after root.
  'ocean-sunfish': 'transformed.x += .45 * max(abs(position.y)-.9,0.) * sin(t*2.5-abs(position.y)*.6);',
  'thresher-shark': 'transformed.x += .19 * max(.65-position.z,0.) * sin(3.1*t+position.z*1.54);',
  'banded-sea-krait': 'transformed.x += (.21-.085*position.z)*sin(4.8*t+position.z*4.4);',
  'scorpionfish': 'transformed.y += .013*sin(t*2.2)*smoothstep(.12,.44,abs(position.x));',
  'clown-triggerfish': 'transformed.x += .09*sin(7.*t+position.z*6.)*smoothstep(.04,.55,-position.z);',
  'giant-moray': morayStroke('t')
};
const shapes = {'ocean-sunfish':sunfish,'thresher-shark':thresher,'banded-sea-krait':krait,scorpionfish,'clown-triggerfish':triggerfish,'giant-moray':morayGeometry};

export function createReefResidents(root, floor, cover) {
  const clock={value:0}, models=new Map(), residents=[];
  function add(id,scale) {
    if(!models.has(id)){
      const material=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,side:THREE.DoubleSide,roughness:.62});
      material.onBeforeCompile=shader=>{
        shader.uniforms.uStroke=clock;
        shader.vertexShader='uniform float uStroke; attribute vec4 aRig;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfloat t=uStroke; '+strokes[id]);
        if (id === 'giant-moray') {
          shader.vertexShader = 'varying vec4 vMoray;\n' + shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nvMoray = vec4(position, aRig.w);');
          shader.fragmentShader = 'varying vec4 vMoray;\n' + shader.fragmentShader.replace('#include <color_fragment>',
            '#include <color_fragment>\n' + moraySpots('vMoray.xyz', 'vMoray.w'));
        }
        if(id==='ocean-sunfish'){
          // Pale blotches on the flank and back, as on the rough skin of a real one.
          shader.vertexShader='varying vec3 vSkin;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nvSkin=vec3(position.zy,aRig.w);');
          shader.fragmentShader='varying vec3 vSkin;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            vec2 cell=vSkin.xy*vec2(2.6,3.1)+.35*sin(vSkin.yx*4.7);
            cell.x+=.5*floor(cell.y);
            float pick=fract(sin(dot(floor(cell),vec2(12.9898,78.233)))*43758.5453);
            vec2 centre=(fract(cell)-.5+.3*vec2(pick-.5,fract(pick*7.)-.5))*vec2(1.,1.+.6*fract(pick*13.));
            float blotch=step(.3,pick)*(1.-smoothstep(.08+.2*pick,.22+.2*pick,length(centre)));
            float where=vSkin.z*smoothstep(-.5,-.2,vSkin.y)*(1.-smoothstep(.72,.9,vSkin.y));
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.84,.86),.25*blotch*where);
          `);
        }
        if(id==='clown-triggerfish'){
          // Painted spots stay on the bending skin and cost no extra geometry.
          shader.vertexShader='varying vec3 vBelly;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nvBelly=vec3(position.zy,aRig.w);');
          shader.fragmentShader='varying vec3 vBelly;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            vec2 patchUV=vBelly.xy/vec2(.117,.092);
            patchUV.x+=.45*floor(patchUV.y);
            float dotRadius=length(fract(patchUV)-.5);
            float spots=vBelly.z*step(vBelly.y,-.012)*step(abs(vBelly.x),.317)*(1.-smoothstep(.29,.365,dotRadius));
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.89,.88,.78),spots);
            // Dark leopard spots across the yellow saddle and a pale bar over the snout.
            vec2 saddleUV=vBelly.xy/vec2(.052,.046);
            saddleUV.x+=.5*floor(saddleUV.y);
            float saddle=vBelly.z*step(.17,vBelly.y)*step(vBelly.x,.11)*(1.-smoothstep(.2,.3,length(fract(saddleUV)-.5)));
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.09,.14),saddle);
            float bar=vBelly.z*smoothstep(.29,.3,vBelly.x)*(1.-smoothstep(.325,.335,vBelly.x))*step(vBelly.y,.11);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.9,.78),bar);
          `);
        }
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
      const pivot=new THREE.Group(), eel=add('giant-moray',MORAY_LENGTH);
      pivot.add(eel); root.add(pivot);
      return pivot;
    },
    update(time){clock.value=time; for(const move of routes) move(time);},
    sites: () => residents.map(m => {
      const point = m.name === 'giant-moray'
        ? m.localToWorld(new THREE.Vector3(...MORAY_EYE)) : m.getWorldPosition(new THREE.Vector3());
      return { id: m.name, species: m.name, kind: 'animal', position: point.toArray(),
        length: m.geometry.boundingSphere.radius * m.scale.x * 2, seen: m.visible };
    })
  };
}
