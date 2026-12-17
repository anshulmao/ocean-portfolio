import * as T from './vendor/three.module.min.js';
import { seabedHeightAt } from './reef.js';
import { look, waterColumnGLSL } from './ocean-look.js';
import { bloomAt, bloomUniforms, responseGLSL } from './bioluminescence.js';

// Tapered branches with alternating polyp buds. One shared skeleton per
// growth habit, packed into two draws irrespective of colony count.
function skeleton(pen, low) {
  const vertices=[], buds=[], indices=[];
  function stem(a,b,w,r,light=0) {
    const n=buds.length, d=new T.Vector3().subVectors(b,a).normalize();
    const u=new T.Vector3(-d.y,d.x,0).normalize(), v=new T.Vector3().crossVectors(d,u);
    for (let k=0;k<3;k++) {
      const angle=k*2*Math.PI/3;
      const axis=u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle));
      vertices.push(...a.clone().addScaledVector(axis,w).toArray(),...b.clone().addScaledVector(axis,r).toArray());
      buds.push(0,light);
      const i=n+k*2,j=n+((k+1)%3)*2;
      indices.push(i,j,i+1,j,j+1,i+1);
    }
    if(light) {
      const tip=b.clone().addScaledVector(d,r*1.7);
      vertices.push(...tip.toArray()); buds.push(light);
      indices.push(n+1,n+3,n+6,n+3,n+5,n+6,n+5,n+1,n+6);
    }
  }
  const origin=new T.Vector3();
  if(pen) {
    const stalk=h=>new T.Vector3(.078*h*h,h,-.07*h*h);
    stem(origin,stalk(.3),.026,.037);
    stem(stalk(.3),stalk(1),.037,.008,.95);
    const leaves=low?12:20;
    for (let i=0;i<leaves*2;i++) {
      const t=i/(leaves*2), side=i%2?1:-1, a=stalk(.19+t*.78);
      const span=.052+.135*Math.pow(Math.sin(t*Math.PI),.64);
      const b=a.clone().add(new T.Vector3(side*span,.74*span,.036*Math.sin(i*1.35)));
      stem(a,b,.024,.012,1);
      for(let j=1;j<=(low?2:4);j++){
        const p=a.clone().lerp(b,j/5);
        stem(p,p.clone().add(new T.Vector3(side*.021,.043,.021*Math.sin(j*3.5))),.007,.011,.85);
      }
    }
  } else {
    function fork(a,angle,len,w,level,seed) {
      const b=a.clone().add(new T.Vector3(Math.sin(angle),Math.cos(angle),.24*Math.sin(seed)).multiplyScalar(len));
      if(level>=3){
        const curved=a.clone().lerp(b,.54);
        curved.x+=len*.086*Math.cos(seed);
        curved.z+=len*.073*Math.sin(seed*1.8);
        stem(a,curved,w,w*.87);
        stem(curved,b,w*.87,w*.72);
      }else stem(a,b,w,w*.72,level?0:1);
      if(!level)return;
      for(const sign of [-1,1]){
        const turn=angle*.79+sign*(.39+.18*Math.sin(seed*1.7+sign));
        fork(b,turn,len*(.72+.088*Math.cos(seed+sign)),w*.72,level-1,seed*1.35+sign);
      }
    }
    const base=new T.Vector3(0,.21,0);
    stem(origin,base,.067,.042);
    for(let i=-2;i<=2;i++)fork(base,i*.55,.33,.036,low?4:5,i+7);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('bud',new T.Float32BufferAttribute(buds,1));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

export function colonyMesh(pen,capacity,low=false) {
  const material=new T.ShaderMaterial({
    uniforms:{...look,...bloomUniforms},side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
    vertexShader: /* glsl */ `
      ${responseGLSL}
      uniform float uLookTime,uLookUnder,uLookClarity,uLookLight,uLookDepth;
      uniform vec3 uLookSun;
      ${waterColumnGLSL}
      attribute float bud;
      varying vec4 tint;
      void main(){
        vec3 root=instanceMatrix[3].xyz;
        float t=uLookTime, h=position.y;
        float phase=root.x*.83+root.z*.34+position.x*1.7;
        float wave=bloomAt(root,t);
        float touch=1.-smoothstep(.35,3.8,distance(root,uSwimmerPosition));
        vec3 p=position;
        p.z+=h*h*(.074*sin(t*1.23+phase)+.09*wave+.15*touch);
        vec3 world=(instanceMatrix*vec4(p,1.)).xyz;
        float d=distance(world,cameraPosition)/max(.25,uLookClarity);
        float light=.5+.5*sin(t*1.72+phase+h*3.);
        float shade=.77+.23*abs(dot(normal,normalize(vec3(.7,.6,.4))));
        vec3 body=instanceColor*(.26+.74*h)*shade*(.72+.28*uLookLight);
        vec3 tips=mix(instanceColor,vec3(1.,.98,.82),.54);
        vec3 color=mix(body,tips*(1.+.5*light),bud);
        color+=vec3(.16,.87,1.)*(wave+.54*touch)*(.32*h+bud);
        vec3 transmitted,haze;
        waterColumn(world,world-cameraPosition,transmitted,haze);
        tint=vec4(color*transmitted+haze,uLookUnder*(1.-smoothstep(24.,37.,d)));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        gl_FragColor=tint;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.InstancedMesh(skeleton(pen,low),material,capacity);
  mesh.frustumCulled=false;
  mesh.name=pen?'Feather sea pens':'Branching sea fans';
  mesh.setColorAt(0,new T.Color(1,.39,.21));
  return mesh;
}

export function* gardenSteps(root,low) {
  const pose=new T.Object3D(), sites=[], batches=[];
  let seed=39594;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const pen of [true,false]){
    const colonies=[];
    const palette=pen?[[.24,.91,.88],[1,.48,.22],[.68,.44,1]]:[[1,.23,.35],[1,.54,.16],[.76,.36,1],[.29,.77,.77]];
    const ledges=pen?[[89,-47],[79,-60],[-83,-87],[83,-92],[23,-34],[-13,-79],[9,-82],[-32,-65]]:[[94,-40],[90,-53],[84,6],[79,-3],[-5,-6],[6,-9],[-9,-15],[23,-38],[16,-34],[-21,-75],[6,-86]];
    for(let i=0;i<(low?46:79);i++){
      const [X,Z]=ledges[i] || [random()*102-51,14-random()*113];
      const y=seabedHeightAt(X,Z,low);
      if(!ledges[i] && (pen?y>-24:y<-36))continue;
      const color=new T.Color(...palette[i%palette.length]);
      for(let j=0;j<(pen?6:3);j++){
        const x=X+(random()-.5)*5,z=Z+(random()-.5)*4;
        const scale=pen ? .56+random()*.76 : .83+random()*1.65;
        const base=seabedHeightAt(x,z,low)-.064;
        pose.position.set(x,base,z);pose.rotation.set(0,random()*3.14,random()*.34-.17);
        pose.scale.setScalar(scale);pose.updateMatrix();
        const site={species:'sea-pen',position:[x,base+scale*.61,z],kind:'animal',length:scale,seen:false};
        if(pen)sites.push(site);
        colonies.push({site,color,matrix:pose.matrix.clone()});
      }
      if(i%5===0)yield;
    }
    const mesh=colonyMesh(pen,colonies.length,low);
    batches.push({mesh,colonies}); root.add(mesh); yield;
  }
  // Low-intensity halos hang on the glowing tips, behind any solid rock.
  const count=batches.reduce((n,b)=>n+b.colonies.length,0);
  const halo=new T.BufferGeometry();
  const points=new T.BufferAttribute(new Float32Array(count*3),3);
  const colors=new T.BufferAttribute(new Float32Array(count*3),3);
  halo.setAttribute('position',points);halo.setAttribute('color',colors);
  const lights=new T.Points(halo,new T.ShaderMaterial({
    uniforms:{...look,...bloomUniforms},transparent:true,depthWrite:false,vertexColors:true,blending:T.AdditiveBlending,
    vertexShader: /* glsl */ `
      ${responseGLSL}
      uniform float uLookTime,uLookUnder,uLookLight,uLookDepth;
      varying vec4 glow;
      void main(){
        float d=distance(cameraPosition,position);
        float flash=bloomAt(position,uLookTime);
        float twinkle=.68+.32*sin(position.x+position.z*2.4+uLookTime*1.61);
        float power=(.13+.12*uLookDepth+.15*(1.-uLookLight))*twinkle+.46*flash;
        glow=vec4(mix(color,vec3(.2,1.,.9),flash),power*uLookUnder*smoothstep(.45,2.5,d)*(1.-smoothstep(9.,31.,d)));
        gl_PointSize=clamp(890.*(1.+flash*.48)/max(d,1.),4.,128.);
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 glow;
      void main(){
        vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(glow.rgb,glow.a*exp(-dot(p,p)*19.));
      }`
  }));
  lights.name='Colony light';lights.frustumCulled=false;lights.renderOrder=2;root.add(lights);
  function update(t,view,seen){
    let lit=0;
    for(const {mesh,colonies} of batches){
      let n=0;
      for(const {site,matrix,color} of colonies){
        const [x,y,z]=site.position;
        site.seen=(!view||view.eye.distanceToSquared(pose.position.set(x,y,z))<37*37)&&seen(view,x,y,z,site.length*1.6,.65);
        if(!site.seen)continue;
        site.response=bloomAt(pose.position.setFromMatrixPosition(matrix),t);
        points.setXYZ(lit,x,y+.19*site.length,z);
        colors.setXYZ(lit++,color.r,color.g,color.b);
        mesh.setMatrixAt(n,matrix);mesh.setColorAt(n++,color);
      }
      mesh.count=n; mesh.visible=n>0;
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
    halo.setDrawRange(0,lit);lights.visible=lit>0;
    points.needsUpdate=colors.needsUpdate=true;
  }
  return {sites,update,count};
}
