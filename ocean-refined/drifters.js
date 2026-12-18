import * as T from './vendor/three.module.min.js';
import { look, waterColumnGLSL } from './ocean-look.js';
import { bloomAt } from './bioluminescence.js';

const tau = 2 * Math.PI;

// Each patch has its own UVs and a part number. Fins share the mantle's
// edge but bend separately. All members of a shoal share one mesh.
function surface() {
  const vertices = [], uv = [], parts = [], indices = [];
  function patch(id, cols, rows, sample) {
    for (let j=0; j<=rows; j++) for (let i=0; i<=cols; i++) {
      const u = i/cols, v = j/rows, n = vertices.length/3;
      vertices.push(...sample(u,v)); uv.push(u,v); parts.push(id);
      if (i && j) indices.push(n-cols-2,n-1,n, n,n-cols-1,n-cols-2);
    }
  }
  function build() {
    const g = new T.BufferGeometry();
    for (const [key,array,size] of [['position',vertices,3],['uv',uv,2],['part',parts,1]])
      g.setAttribute(key,new T.Float32BufferAttribute(array,size));
    g.setIndex(indices); g.computeVertexNormals();
    return g;
  }
  return { patch, build };
}

function squidShape(low) {
  const { patch, build } = surface();
  const radius = u => .134 * Math.pow(Math.max(0,Math.sin(Math.PI*(.09+.91*u))),.57) * (1.19-.36*u);
  patch(0,low?6:9,low?6:8,(u,v) => [radius(u)*Math.cos(tau*v),radius(u)*.81*Math.sin(tau*v),u*.76-.12]);
  function oval(id,x,y,z,w,h,d) {
    patch(id,low?6:8,low?4:5,(u,v)=>[x+w*Math.cos(u*tau)*Math.sin(v*Math.PI),y+h*Math.cos(v*Math.PI),z+d*Math.sin(u*tau)*Math.sin(v*Math.PI)]);
  }
  oval(1,0,0,-.186,.123,.093,.119);
  for (const side of [-1,1]) {
    patch(2,low?9:12,2,(u,v)=>{
      const width = .148 * Math.pow(Math.sin(u*Math.PI),.74);
      return [side*(radius(u)*.84+v*width),.024*v*v,u*.76-.12];
    });
    oval(3,side*.096,.008,-.206,.061,.069,.067);
    oval(4,side*.144,.009,-.215,.023,.049,.05);
    oval(5,side*.159,.009,-.215,.013,.013,.045);
    oval(6,side*.162,.031,-.227,.008,.009,.009);
  }
  for (let i=0;i<10;i++) {
    const a = tau*i/10, long = i===2 || i===8;
    patch(7,low?5:8,4,(u,v)=>{
      const r = .021*(1-.86*u) + (long?.011*Math.exp(-(((u-.89)*16)**2)):0);
      const s = .061-.043*Math.sin(u*2.4)+.035*u*u;
      return [s*Math.cos(a)+r*Math.cos(v*tau),s*Math.sin(a)+r*Math.sin(v*tau)-.022*u,-.245-u*(long?.51:.29+.049*Math.cos(3*a))];
    });
  }
  return build();
}

function combShape(low) {
  const { patch, build } = surface();
  patch(8,low?16:24,low?8:12,(u,v)=>{
    const a = u*tau, h = v*Math.PI;
    const r = Math.sin(h)*(.31+.048*Math.cos(h)+.014*Math.cos(8*a));
    return [r*Math.cos(a), .47*Math.cos(h), r*Math.sin(a)];
  });
  // Two broad oral lobes fold inwards at their tips.
  for (const side of [-1,1]) patch(9,7,7,(u,v)=>{
    const angle = (u-.5)*2.64, r = (.16+.086*Math.sin(Math.PI*v))*(1-.39*v*v);
    return [side*(r*Math.cos(angle)+.04*v),-.19-v*(.46-.13*Math.cos(angle*2.4)),.27*Math.sin(angle)*(1-.6*v*v)];
  });
  return build();
}

export function drifterMesh(id, capacity, low=false) {
  const comb = id === 'comb-jelly';
  const material = new T.ShaderMaterial({
    defines:comb?{COMB_JELLY:1}:{},
    uniforms: look, transparent: comb, depthWrite: !comb, side:T.DoubleSide, forceSinglePass:true,
    blending:comb?T.AdditiveBlending:T.NormalBlending,
    vertexShader: /* glsl */ `
      uniform float uLookTime, uLookClarity, uLookDepth, uLookLight;
      uniform vec3 uLookSun;
      ${waterColumnGLSL}
      attribute float part;
      varying float kind;
      varying vec2 tex;
      varying vec4 light;
      varying vec3 transmitted, haze, view;
      void main() {
        vec3 p = position;
        kind=part; tex=uv;
        float t=uLookTime+instanceColor.x;
        float response=instanceColor.y;
        if(part==2.) p.y+=uv.y*(.037+.022*response)*sin(uv.x*10.-t*6.);
        if(part==7.) p.xy+=uv.x*uv.x*vec2(.037*sin(t*4.+position.z*11.),.03*cos(t*3.5+position.z*9.));
        if(part==9.) p.xz*=1.+.19*uv.y*sin(t*2.8+uv.x*4.);
        if(part==0.) p.xy*=1.+.042*sin(t*4.-uv.x*3.);
        vec3 world=(instanceMatrix*vec4(p,1.)).xyz;
        vec3 n=normalize(mat3(instanceMatrix)*normal);
        vec3 eye=cameraPosition-world;
        float range=length(eye)/max(.25,uLookClarity);
        view=eye;
        waterColumn(world,-eye,transmitted,haze);
        light=vec4(1.-abs(dot(normalize(eye),n)),n.y,response,1.-smoothstep(26.,42.,range));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uLookTime,uLookLight,uLookUnder;
      varying float kind;
      varying vec2 tex;
      varying vec4 light;
      varying vec3 transmitted, haze, view;
      void main(){
        float t=uLookTime, flash=light.z, edge=light.x*light.x;
        vec3 c; float alpha=1.;
        if(kind>7.5){
          float angle=tex.x*6.283185;
          float row=1.-smoothstep(.08,.24+min(.5,fwidth(angle)*3.),abs(sin(4.*angle)));
          float phase=tex.y*22.-t*3.;
          vec3 spectrum=.57+.43*cos(phase+vec3(0.,2.,4.));
          float combs=.6+.4*cos(tex.y*160.-t*8.);
          c=mix(vec3(.15,.64,.91),spectrum,.95*row);
          alpha=.046+.34*edge+row*combs*(.72+.72*flash)*smoothstep(.04,.2,tex.y)*(1.-smoothstep(.8,1.,tex.y));
          if(kind>8.5){ c=vec3(.63,.38,1.); alpha=.06+.12*edge+.18*smoothstep(.87,.98,tex.y); }
          c*=transmitted;
          alpha*=light.w*uLookUnder*(1.+flash*.6);
        } else {
          float band=.5+.5*sin(28.*tex.x-3.1*t+1.6*sin(6.283*tex.y));
          float freckles=smoothstep(.62,.96,sin(tex.x*128.)*cos(tex.y*81.68));
          vec3 pigment=mix(vec3(.76,.29,.16),vec3(.10,.68,.72),.28+.28*band+.43*flash);
          c=pigment*(.87+.13*band-.31*freckles)+.14;
          if(kind==1.||kind==7.) c=vec3(.79,.51,.36);
          if(kind==2.) c=mix(pigment,vec3(.47,1.,.92),.2+.73*smoothstep(.82,1.,tex.y));
          if(kind==3.) c=vec3(.78,.48,.19);
          if(kind==4.) c=vec3(.09,.87,.88);
          if(kind==5.) c=vec3(.012,.023,.052);
          if(kind==6.) c=vec3(1.);
          vec3 face=normalize(cross(dFdx(view),dFdy(view)));
          c*=.18+.44*uLookLight+.18*face.y;
          c+=vec3(.2,.68,.76)*edge*(.21+.42*flash);
          c=mix(c,c*transmitted+haze,uLookUnder);
        }
        gl_FragColor=vec4(c,alpha);
        #ifndef COMB_JELLY
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #endif
      }`
  });
  const mesh = new T.InstancedMesh(comb?combShape(low):squidShape(low),material,capacity);
  mesh.name = comb?'Comb jellies':'Bigfin reef squid';
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;
  if (comb) mesh.renderOrder=3;
  return mesh;
}

export function driftingLife(low,root) {
  const pose = new T.Object3D(), sites = [];
  // Open lanes between the gardens leave room for a startled shoal to turn.
  const groups = [
    ['reef-squid',[[-22,-9.4,-79],[-6,-9,-34],[26,-16,-45],[-27,-27,-70],[13,-8,-15],[-82,-25,-33],[88,-10,4],[-74,-42,-95],[94,-35,-97]]],
    ['comb-jelly',[[-70,-27,-61],[-91,-22,-46],[12,-32,-80],[-43,-25,-48],[44,-23,-58],[57,-32,-91],[83,-39,-55],[85,-45,-94],[-85,-44,-86]]]
  ].map(([id,homes])=>{
    const squid = id==='reef-squid', count = squid ? (low?3:5) : (low?2:3);
    const mesh = drifterMesh(id,homes.length*count,low);
    root.add(mesh);
    const animals=homes.flatMap((home,h)=>Array.from({length:count},(_,i)=>{
      const site={species:id,kind:'animal',position:[0,0,0],length:squid?1.72:1.04,seen:false};
      sites.push(site);
      return {home,site,i,phase:h*3.7+i*2.4,scale:(squid?1.22:.94)*(1-.085*i)};
    }));
    return {squid,mesh,animals};
  });
  function update(t,player,view,seen) {
    for(const {squid,mesh,animals} of groups) {
      let n=0;
      for(const {home,site,i,phase,scale} of animals) {
        const p=pose.position.fromArray(home), a=t*.29+home[0]*.33-i*.24;
        if(squid) {
          p.x+=Math.sin(a)*3.8+i*.58;
          p.z+=Math.cos(a)*2.4+Math.sin(phase)*1.07;
          p.y+=Math.sin(a*2)*.46+Math.cos(phase)*.82;
          pose.rotation.set(-.14*Math.cos(a*2),Math.atan2(3.8*Math.cos(a),-2.4*Math.sin(a)),.23*Math.sin(a),'YXZ');
        } else {
          p.x+=Math.sin(phase)*2.45+.57*Math.cos(.34*t+phase);
          p.y+=Math.cos(phase*2)*1.9+.73*Math.sin(.43*t+phase);
          p.z+=i*1.47+Math.cos(phase)*1.1;
          pose.rotation.set(.23*Math.cos(phase),phase+t*.21,.34*Math.sin(.74*t+phase));
        }
        const flash=bloomAt(p,t);
        if(player) {
          const d=p.distanceTo(player), push=(1-T.MathUtils.smoothstep(d,.3,4))*(squid?2.5:1.1);
          if(d>.001) p.lerp(player,-push/d);
        }
        if(squid && flash>0)p.addScaledVector(direction.set(0,0,1).applyQuaternion(pose.quaternion),flash*.85);
        site.seen=seen(view,p.x,p.y,p.z,scale,.58);
        site.response=flash;
        if(!site.seen) continue;
        p.toArray(site.position);
        pose.scale.setScalar(scale); pose.updateMatrix();
        mesh.setMatrixAt(n,pose.matrix);
        mesh.instanceColor.setXYZ(n++,phase,flash,0);
      }
      mesh.count=n; mesh.visible=n>0;
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
  }
  const direction=new T.Vector3();
  return {update,sites};
}
