import * as T from './vendor/three.module.min.js';
import {Mesher,tone} from './living-world-shaders.js';
import {stylize} from './ocean-look.js';
import {seededRandom} from './assets.js';

const ink=tone('#142432'),cream=tone('#fff2c1'),gold=tone('#ffad21'),tau=2*Math.PI;
// One indexed skin per species. +X is forward here. The same eight-plane
// sections as the reef residents keep the gill plates and fins legible.
function skin(kind){
  const m=new Mesher(), sides=[-1,1];
  const body=(sections,paint,mark=0)=>m.sweep(
    sections.map(([x,y])=>[x,y,0]),sections.map(([,,w,h])=>[w,h]),8,paint,[mark,0,0,0],{shoulder:.8});
  const eyes=(x,y,z,r)=>{
    for(const sign of sides){
      m.blob(x,y,z*sign,r,r,r*.55,8,4,cream);
      m.blob(x+.1*r,y,(z+r*.4)*sign,r*.72,r*.68,r*.24,6,4,ink);
    }
  };
  if(kind==='Garden eel'){
    const spine=new T.CatmullRomCurve3([[0,-.35],[0,.35],[-.08,.8],[.01,1.12],[.21,1.23]].map(([x,y])=>new T.Vector3(x,y,0)));
    const points=spine.getPoints(18).map(p=>p.toArray());
    m.sweep(points,points.map(()=>.047),6,(x,y,z)=>Math.sin(y*24+z*12)>.26?ink:cream,null,{up:[0,0,1]});
    body([[.17,1.22,.045,.05],[.235,1.232,.052,.056],[.295,1.229,.028,.019]],tone('#efd089'));
    eyes(.239,1.25,.044,.017);
  }else if(kind==='Cuttlefish'){
    // Broad striped mantle, separate brow and a rippling fin skirt.
    body([[-.81,0,.025,.02],[-.66,.01,.21,.14],[-.38,.02,.31,.21],[-.07,.01,.32,.226],
      [.2,0,.29,.19],[.35,-.028,.2,.14]],tone('#ad5935'),1);
    body([[.23,-.03,.16,.13],[.4,-.025,.25,.18],[.54,-.02,.226,.154],[.62,-.05,.13,.11]],tone('#c47b50'));
    for(const side of sides){
      m.blob(.45,.045,.218*side,.087,.064,.04,8,4,cream);
      m.ribbon([.39,.42,.45,.48,.51].map((x,i)=>[x,i%2?.025:.064,.261*side]),
        [.39,.42,.45,.48,.51].map((x,i)=>[x,i%2?.009:.048,.261*side]),ink);
      const edge=Array.from({length:13},(_,i)=>[-.81+1.17*i/12,.068*Math.sin(13*i/12),side*.46*Math.sin(Math.PI*i/12)**.55]);
      m.fan([[-.19,0,0],...edge],tone('#f1ad68'));
      for(let k=0;k<4;k++){
        const z=side*(.04+k*.046);
        m.sweep([[.46,-.06,z],[.66,-.14,z*1.12],[.81-.03*k,-.17+.02*k,z],[.98-.048*k,-.12+.05*k,z*.73]],
          [.038,.034,.023,.005],4,k%2?tone('#d29564'):tone('#ffe2b0'));
      }
    }
  }else if(kind==='Longfin bannerfish'){
    // Deep, laterally compressed body, tapered snout and trailing dorsal pennant.
    body([[-.385,0,.032,.056],[-.3,.015,.064,.2],[-.14,.026,.105,.32],[.054,.025,.12,.355],
      [.25,.006,.096,.24],[.367,-.05,.063,.106],[.49,-.09,.028,.034]],cream,2);
    eyes(.302,.029,.079,.036);
    m.fan([[-.33,0,0],[-.62,.174,0],[-.655,.02,0],[-.62,-.14,0]],gold);
    m.fan([[.18,.21,0],[-.17,.7,0],[-.17,.25,0]],cream);
    m.fan([[-.17,.7,0],[-.88,.87,0],[-.06,.54,0]],cream);
    m.fan([[.05,-.27,0],[-.22,-.52,0],[-.33,-.12,0]],ink);
    for(const s of sides)m.fan([[.12,.04,.108*s],[-.15,-.04,.28*s],[.01,-.11,.14*s]],gold);
  }else{
    // Narrow tail peduncle, forked caudal fin, oversize deep-water eye.
    // Paint the photophores on the flanks, not as fourteen floating spheres.
    body([[-.47,0,.019,.028],[-.32,.006,.043,.06],[-.13,.009,.082,.098],[.1,.005,.108,.128],
      [.287,0,.115,.139],[.405,0,.093,.105],[.52,-.016,.026,.023]],
      (x,y)=>y>.01?tone('#244a79'):tone('#639ec0'),3);
    eyes(.36,.036,.088,.061);
    for(const s of sides)m.fan([[-.4,0,0],[-.73,.178*s,0],[-.61,0,0]],tone('#6197cb'));
    m.fan([[.1,.10,0],[-.16,.22,0],[-.26,.053,0]],tone('#397ba5'));
    m.fan([[-.27,.04,0],[-.363,.101,0],[-.36,.036,0]],tone('#397ba5'));
  }
  return m.build();
}

export function* channelLife(root,floor,economy){
  const rand=seededRandom(19043),pose=new T.Object3D(),shoals=[],counts={},bounds=new T.Box3();
  const clock={value:0},eye={value:new T.Vector3()};
  const material=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.58,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.uChannelTime=clock;
    shader.vertexShader='uniform float uChannelTime; attribute vec4 aRig; varying vec4 vMark;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vMark=vec4(position,aRig.x);
      float beat=uChannelTime*5.8+instanceMatrix[3].x;
      transformed.z+=sin(beat+position.x*4.)*.105*smoothstep(.18,.8,-position.x);
      transformed.y+=.048*sin(beat+position.x*7.)*smoothstep(.25,.46,abs(position.z));
    `);
    shader.fragmentShader='varying vec4 vMark;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(vMark.w>.5 && vMark.w<1.5){
        float bars=sin(vMark.x*39.+4.*sin(vMark.z*12.));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.87,.66,.36),smoothstep(.09,.45,bars)*smoothstep(.01,.09,vMark.y));
      }else if(vMark.w>1.5 && vMark.w<2.5){
        float stripe=cos((vMark.x-.28*vMark.y)*15.+.31);
        diffuseColor.rgb=vMark.x<-.29?vec3(1.,.42,.015):mix(vec3(.008,.018,.032),diffuseColor.rgb,smoothstep(-.08,.08,stripe));
      }
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      if(vMark.w>2.5){
        vec2 flank=vec2((vMark.x-.26)/.093,vMark.y+.054-.12*vMark.x*vMark.x);
        float spots=length(vec2((fract(flank.x+.5)-.5)*.093,flank.y));
        totalEmissiveRadiance+=vec3(.22,.9,1.)*(1.-smoothstep(.009,.022,spots))*step(-6.4,flank.x)*step(flank.x,.4);
      }
    `);
  };
  material.customProgramCacheKey=()=>'channel-fins';
  // The root is a reef batch. Give fish their own look before the reef
  // traversal, or the coral/polyp fluorescence also lights their scales.
  stylize(material,{toon:.25,rim:.22,caustics:.45});
  for(const [kind,count,sites] of [
    ['Garden eel',30,[[-68,34],[-111,29],[-163,22],[-24,44]]],
    ['Cuttlefish',5,[[-143,-51],[-149,-14],[-136,-88],[-162,-120],[-120,-36]]],
    ['Lanternfish',43,[[-40,-139],[11,-127],[-96,-134],[65,-146],[-123,-174],[-23,-158]]],
    ['Longfin bannerfish',17,[[31,-181],[57,-189],[-6,-181],[86,-168],[-71,-185],[-142,33]]]
  ]){
    const geo=skin(kind),eel=kind==='Garden eel',slow=kind==='Cuttlefish',deep=kind==='Lanternfish';
    geo.computeBoundingSphere();
    // Pad by the maximum vertex displacement of the fin/body shader.
    const reach=geo.boundingSphere.center.length()+geo.boundingSphere.radius+.16;
    const n=Math.ceil(count*(economy ? .61 : 1));
    counts[kind]=sites.length*n;
    for(const [x,z] of sites){
      const mesh=new T.InstancedMesh(geo,material,n),school=[];
      mesh.name=kind;mesh.boundingSphere=new T.Sphere();mesh.visible=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      const y=floor(x,z);
      for(let i=0;i<n;i++){
        const a=rand()*tau,r=rand()**.6*(deep?9:5);
        const px=x+r*Math.cos(a),pz=z+r*Math.sin(a),py=floor(px,pz);
        school.push({x:px,z:pz,y:py,phase:a,scale:(.68+rand()*.48)*(slow?1.48:1),lift:rand()*2,retreat:0});
      }
      root.add(mesh);shoals.push({mesh,school,x,y,z,eel,slow,deep,reach:reach*Math.max(...school.map(f=>f.scale))});
    }
    yield;
  }
  return {counts,update(time,viewer,range = Infinity){
    clock.value=time;eye.value.copy(viewer);
    for(const {mesh,school,x,y,z,eel,slow,deep,reach} of shoals){
      mesh.visible=eye.value.distanceToSquared(pose.position.set(x,y,z))<(range+12)**2;
      if(!mesh.visible)continue;
      bounds.makeEmpty();
      school.forEach((f,i)=>{
        const a=time*(slow ? .24 : .47)+.36*f.phase,rx=slow?1.8:3.6,rz=slow?1.08:1.9;
        if(eel){
          const d=eye.value.distanceTo(pose.position.set(f.x,f.y,f.z));
          f.retreat+=(1-T.MathUtils.smoothstep(d,1.6,4.6)-f.retreat)*.13;
          pose.position.y-=f.retreat*f.scale*1.4;
          pose.rotation.set(0,f.phase,.1*Math.sin(time*1.3+f.phase));
        }else{
          const px=f.x+rx*Math.cos(a),pz=f.z+rz*Math.sin(a);
          const h=Math.min(-1,Math.max(floor(px,pz)+1,f.y+1.38+f.lift+.36*Math.sin(a*2)+(deep?2.8:0)));
          pose.position.set(px,h,pz);
          pose.rotation.set(.09*Math.cos(a),Math.atan2(-rz*Math.cos(a),-rx*Math.sin(a)),.1*Math.sin(2*a),'YXZ');
        }
        bounds.expandByPoint(pose.position);
        pose.scale.setScalar(f.scale);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
      });
      // Three can reject the batch only if its complete bounds are outside
      // the viewport; movement and the far haze distance are unchanged.
      bounds.getBoundingSphere(mesh.boundingSphere);
      mesh.boundingSphere.radius+=reach;
      mesh.instanceMatrix.needsUpdate=true;
    }
  }};
}
