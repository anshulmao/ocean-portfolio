import * as THREE from './vendor/three.module.min.js';
import { look, waterColumnGLSL } from './ocean-look.js';
import { bloomAt, bloomUniforms, responseGLSL } from './bioluminescence.js';

// Open-water schools occupy the clear lanes above the reef. Each member
// follows a different arc of the same current, with a forked, beating tail.
// One draw for all schools, with only the clock and swimmer changing per frame.
export function silversides(economy) {
  const groups = [
    // centre, horizontal radius, initial heading, number of fish
    [-18,-11,-75, 10, -.98, 235],
    [-10,-17,-62, 13, 2.8, 122],
    [-19,-34,-85, 10, 1.7, 120],
    [17,-15,-40, 9, 1.1, 126],
    [2,-5,-11, 8, 3.4, 95],
    [-86,-21,-38,10,2.3,72],
    [84,-10,7,12,2.4,85],
    [-82,-8,9,11,2.5,67]
  ];
  const geometry = new THREE.InstancedBufferGeometry();
  // Cross sections taper toward the caudal peduncle. Keep a distinct
  // silver lateral line, swept dorsal and fork even on the smallest fish.
  const vertices=[],triangles=[];
  const rings=[[.52,0,0],[.43,.063,.045],[.27,.099,.071],[.08,.104,.075],[-.16,.072,.048],[-.36,.022,.016]];
  const sides=economy?4:8;
  rings.forEach(([x,h,w],i)=>{
    for(let j=0;j<sides;j++){
      const a=j*2*Math.PI/sides;
      vertices.push(x,h*Math.sin(a),w*Math.cos(a));
      if(!i)continue;
      const k=i*sides+j,next=i*sides+(j+1)%sides;
      triangles.push(k-sides,k,next,next,next-sides,k-sides);
    }
  });
  const fin=vertices.length/3;
  vertices.push(-.57,.126,0,-.46,0,0,-.57,-.126,0,-.36,.022,0,-.36,-.022,0,
    .08,.093,0,-.064,.155,0,-.11,.074,0,-.04,-.082,0,-.16,-.117,0,-.14,-.063,0);
  triangles.push(...[3,0,1,3,1,4,4,1,2,5,6,7,8,9,10].map(i=>i+fin));
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(triangles);
  let seed = 7534;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const centres = [], offsets = [];
  for (const [x,y,z,r,heading,count] of groups) {
    for (let i = 0; i < count * (economy ? .56 : 1); i++) {
      const trail = random() - .5;
      const spread = 1.6 * Math.sqrt(1 - 4 * trail * trail);
      centres.push(x,y,z,r);
      offsets.push(heading + trail * 1.56, spread * (random() - .5), spread * (random() - .5), random());
    }
  }
  geometry.instanceCount = centres.length / 4;
  geometry.setAttribute('school',new THREE.InstancedBufferAttribute(new Float32Array(centres),4));
  geometry.setAttribute('offsets',new THREE.InstancedBufferAttribute(new Float32Array(offsets),4));
  const swimmer = new THREE.Vector3();
  const material = new THREE.ShaderMaterial({
    uniforms: { ...look, ...bloomUniforms, uSwimmer: { value: swimmer } },
    side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
    vertexShader: /* glsl */ `
      ${responseGLSL}
      uniform float uLookTime, uLookClarity, uLookLight, uLookUnder, uLookDepth;
      uniform vec3 uLookSun;
      ${waterColumnGLSL}
      uniform vec3 uSwimmer;
      attribute vec4 school, offsets;
      varying vec4 vFish;
      varying vec3 transmitted,haze;
      varying vec2 flank;
      void main(){
        float t = uLookTime, seed = offsets.w * 6.283;
        float a = offsets.x + t * (1.42 / school.w) + .032 * sin(t * .94 + seed);
        float r = school.w + offsets.y + .23 * sin(seed + t);
        float curl = 3. * a + .51 * t + school.z;
        vec3 center = school.xyz + vec3(r*sin(a), offsets.z + .85*sin(curl), r*.44*cos(a));
        vec3 forward = normalize(vec3(cos(a), .36*cos(curl), -.44*sin(a)));
        vec3 away = center - uSwimmer;
        float flash=bloomAt(center,t);
        float flee = max(.47*flash,1. - smoothstep(.5, 4., length(away)));
        away /= max(.01,length(away));
        center += 2.4 * flee * away;
        forward = normalize(forward + away * 1.25 * flee);
        vec3 side = normalize(cross(forward,vec3(0.,1.,0.)));
        vec3 up = cross(side,forward);
        float beat = sin(19. * t + seed + position.x * 3.);
        vec3 p = center + (.32 + offsets.w*.22) * (position.x*forward + position.y*up +
          (position.z + beat * .18 * max(0.,-position.x)) * side);
        float d = distance(center,cameraPosition);
        float glint = pow(.5+.5*sin(9.*a+seed+2.1*t),6.);
        float light = flash*1.42 + (.64 + .36 * uLookLight) * (.86 + glint * 1.2);
        flank=position.xy;
        vec3 color=mix(vec3(.63,.85,.87),vec3(.04,.24,.32),smoothstep(-.07,.088,position.y));
        waterColumn(p,p-cameraPosition,transmitted,haze);
        vFish = vec4(color*light, uLookUnder * smoothstep(1.,3.,d));
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 vFish;
      varying vec3 transmitted,haze;
      varying vec2 flank;
      void main(){
        float aa=max(.002,fwidth(flank.y));
        float stripe=1.-smoothstep(.008,.014+aa,abs(flank.y-.005));
        float eye=1.-smoothstep(.014,.022+aa,distance(flank,vec2(.389,.028)));
        vec3 c=vFish.rgb+vec3(.31,.55,.6)*stripe;
        gl_FragColor=vec4(mix(c,vec3(.014,.045,.057),eye)*transmitted+haze,vFish.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = 'Silversides in the open water';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  // Sample individual swimmers on the half-second log tick, using the
  // same path as the vertex shader. A group's centre can be empty water.
  const p=new THREE.Vector3();
  function sites(t) {
    const visible=[];
    for(let k=0;k<centres.length;k+=4*6){
      const seed=offsets[k+3]*6.283;
      const a=offsets[k]+t*(1.42/centres[k+3])+.032*Math.sin(t*.94+seed);
      const r=centres[k+3]+offsets[k+1]+.23*Math.sin(seed+t);
      p.set(centres[k]+r*Math.sin(a),centres[k+1]+offsets[k+2]+.85*Math.sin(3*a+.51*t+centres[k+2]),centres[k+2]+r*.44*Math.cos(a));
      const d=p.distanceTo(swimmer);
      if(d>27) continue;
      const response=bloomAt(p,t);
      p.lerp(swimmer,-2.4*Math.max(.47*response,1-THREE.MathUtils.smoothstep(d,.5,4))/Math.max(.01,d));
      visible.push({species:'silversides',kind:'school',position:p.toArray(),length:.45,reach:19,seen:true,response});
    }
    return visible;
  }
  return { mesh, swimmer, sites };
}
