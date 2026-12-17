import * as T from './vendor/three.module.min.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
import {seededRandom} from './assets.js';

const ink='#142432',cream='#fff2c1',gold='#ffad21',tau=2*Math.PI;
// Build one coloured skin per species, including both profiles and fins.
function skin(kind){
  const pieces=[];
  function add(g,tint){
    const part=g.index?g.toNonIndexed():g,p=part.attributes.position;
    const colors=new Float32Array(p.count*3),c=new T.Color();
    for(let i=0;i<p.count;i++){
      c.set(typeof tint==='function'?tint(p.getX(i),p.getY(i),p.getZ(i)):tint);
      c.toArray(colors,i*3);
    }
    part.setAttribute('color',new T.BufferAttribute(colors,3));
    part.deleteAttribute('uv');part.computeVertexNormals();pieces.push(part);
  }
  const oval=(x,y,z,w,h,d,c)=>add(new T.SphereGeometry(1,12,8).scale(w,h,d).translate(x,y,z),c);
  const sail=(a,b,c,color)=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c],3));add(g,color);
  };
  const eyes=(x,y,z,r)=>{
    for(const sign of [-1,1]){
      oval(x,y,z*sign,r,r,r*.6,cream);
      oval(x+.1*r,y,(z+r*.44)*sign,r*.7,r*.67,r*.3,ink);
    }
  };
  if(kind==='Garden eel'){
    const spine=new T.CatmullRomCurve3([[0,-.35],[0,.35],[-.08,.8],[.01,1.12],[.21,1.23]].map(([x,y])=>new T.Vector3(x,y,0)));
    add(new T.TubeGeometry(spine,28,.047,7,false),(x,y,z)=>Math.sin(y*24+z*12)>.26?ink:'#ffe7a2');
    oval(.21,1.23,0,.093,.056,.052,'#efd089');eyes(.236,1.25,.045,.023);
  }else if(kind==='Cuttlefish'){
    oval(-.16,0,0,.65,.23,.32,(x,y,z)=>Math.sin(x*39+4*Math.sin(z*12))>.25&&y>.015?'#eed7a2':'#ad5935');
    oval(.39,-.03,0,.24,.19,.25,'#c47b50');eyes(.45,.042,.218,.085);
    for(const side of [-1,1]){
      for(let i=0;i<14;i++){
        const edge=t=>[-.81+1.17*t,.068*Math.sin(13*t),side*.46*Math.sin(Math.PI*t)**.55];
        sail([-.19,0,0],edge(i/14),edge((i+1)/14),'#f1ad68');
      }
      for(let k=0;k<4;k++){
        const z=side*(.04+k*.046);
        const curve=new T.QuadraticBezierCurve3(new T.Vector3(.46,-.06,z),new T.Vector3(.73,-.24,z*1.3),new T.Vector3(.98-.048*k,-.12+.05*k,z*.73));
        add(new T.TubeGeometry(curve,6,.031,5),k%2?'#d29564':'#ffe2b0');
      }
    }
  }else if(kind==='Longfin bannerfish'){
    oval(0,0,0,.46,.37,.123,(x,y)=>x<-.29?gold:Math.cos((x-.24*y)*15+.31)>.04?cream:ink);
    oval(.382,-.09,0,.15,.088,.063,ink);eyes(.31,.021,.088,.056);
    sail([-.33,0,0],[-.66,.19,0],[-.64,-.14,0],gold);
    sail([.18,.21,0],[-.17,.7,0],[-.17,.25,0],cream);
    sail([-.17,.7,0],[-.88,.87,0],[-.06,.54,0],cream);
    sail([.05,-.27,0],[-.22,-.52,0],[-.33,-.12,0],ink);
    for(const s of [-1,1])sail([.12,.04,.12*s],[-.15,-.04,.28*s],[.01,-.11,.14*s],gold);
  }else{
    oval(0,0,0,.53,.14,.114,(x,y)=>y>.01?'#244a79':'#639ec0');
    eyes(.36,.036,.087,.072);
    for(const s of [-1,1]){
      sail([-.37,0,0],[-.74,.235*s,0],[-.61,0,0],'#6197cb');
      for(let i=0;i<7;i++)oval(.26-i*.093,-.045,.107*s,.026,.02,.018,'#94fff9');
    }
    sail([.1,.10,0],[-.16,.29,0],[-.26,.08,0],'#397ba5');
  }
  return mergeGeometries(pieces);
}

export function* channelLife(root,floor,economy){
  const rand=seededRandom(19043),pose=new T.Object3D(),shoals=[],counts={};
  const clock={value:0},eye={value:new T.Vector3()};
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.51,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.uChannelTime=clock;
    shader.vertexShader='uniform float uChannelTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float beat=uChannelTime*5.8+instanceMatrix[3].x;
      transformed.z+=sin(beat+position.x*4.)*.105*smoothstep(.18,.8,-position.x);
      transformed.y+=.048*sin(beat+position.x*7.)*smoothstep(.25,.46,abs(position.z));
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=vec3(.12,.88,1.)*step(.78,vColor.b)*step(.85,vColor.g)*(1.-step(.65,vColor.r));
    `);
  };
  material.customProgramCacheKey=()=>'channel-fins';
  for(const [kind,count,sites] of [
    ['Garden eel',30,[[-68,34],[-111,29],[-163,22],[-24,44]]],
    ['Cuttlefish',5,[[-143,-51],[-149,-14],[-136,-88],[-162,-120],[-120,-36]]],
    ['Lanternfish',43,[[-40,-139],[11,-127],[-96,-134],[65,-146],[-123,-174],[-23,-158]]],
    ['Longfin bannerfish',17,[[31,-181],[57,-189],[-6,-181],[86,-168],[-71,-185],[-142,33]]]
  ]){
    const geo=skin(kind),eel=kind==='Garden eel',slow=kind==='Cuttlefish',deep=kind==='Lanternfish';
    const n=Math.ceil(count*(economy ? .61 : 1));
    counts[kind]=sites.length*n;
    for(const [x,z] of sites){
      const mesh=new T.InstancedMesh(geo,material,n),school=[];
      mesh.name=kind;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      const y=floor(x,z);
      for(let i=0;i<n;i++){
        const a=rand()*tau,r=rand()**.6*(deep?9:5);
        const px=x+r*Math.cos(a),pz=z+r*Math.sin(a),py=floor(px,pz);
        school.push({x:px,z:pz,y:py,phase:a,scale:(.68+rand()*.48)*(slow?1.48:1),lift:rand()*2,retreat:0});
      }
      root.add(mesh);shoals.push({mesh,school,x,y,z,eel,slow,deep});
    }
    yield;
  }
  return {counts,update(time,viewer,range = Infinity){
    clock.value=time;eye.value.copy(viewer);
    for(const {mesh,school,x,y,z,eel,slow,deep} of shoals){
      mesh.visible=eye.value.distanceToSquared(pose.position.set(x,y,z))<(range+12)**2;
      if(!mesh.visible)continue;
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
        pose.scale.setScalar(f.scale);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
      });
      mesh.instanceMatrix.needsUpdate=true;
    }
  }};
}
