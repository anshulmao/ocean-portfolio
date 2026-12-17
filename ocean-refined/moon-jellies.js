import * as THREE from './vendor/three.module.min.js';
import { look, transmissionGLSL } from './ocean-look.js';

// A single instanced draw. Each strip carries its own coordinates so the
// bell, its oral arms and the thin outer filaments can pulse out of phase.
export function moonJellies(economy, capacity) {
  const points = [], uv = [], indices = [];
  function sheet(kind, count, columns, rows) {
    for (let strand = 0; strand < count; strand++) {
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
        const n = points.length / 3;
        points.push(kind, strand / count, strand);
        uv.push(i / columns, j / rows);
        if (i && j) indices.push(n - columns - 2, n - 1, n, n, n - columns - 1, n - columns - 2);
      }
    }
  }
  sheet(0, 1, 1, 1); // soft halo
  sheet(1, 1, economy ? 20 : 30, economy ? 6 : 8);
  sheet(2, 4, 2, economy ? 12 : 18);
  sheet(3, economy ? 12 : 20, 1, economy ? 10 : 15);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms: look, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */ `
      uniform float uLookTime, uLookClarity, uLookUnder, uLookDepth;
      ${transmissionGLSL}
      varying vec2 vUv;
      varying vec4 vLight;
      varying vec3 vTransmission;
      varying float vPart;
      const float tau = 6.2831853;
      void main(){
        vUv = uv;
        vPart = position.x;
        vec3 origin = instanceMatrix[3].xyz;
        float flash=instanceColor.b;
        float seed = instanceColor.r;
        float scale = instanceMatrix[0].x;
        float t = uLookTime * (1.63 + .18 * sin(seed)) + seed + flash * 1.6;
        float beat = sin(t);
        float v = uv.y;
        vec3 p;
        float rim = 0.;
        if(vPart < .5){
          p = vec3((uv - .5) * 3.4, 0.) * mat3(viewMatrix);
        }else if(vPart < 1.5){
          float a = uv.x * tau;
          float arc = v * 1.84;
          float lip = pow(v, 5.);
          float r = .54 * sin(arc) * (1. + .105 * sin(t - v * .8) + .044 * lip * cos(10. * a));
          float y = (.38 - .044 * beat) * cos(arc) + lip * (.041 * cos(a * 10.) + .03 * beat);
          p = vec3(cos(a)*r, y, sin(a)*r);
          vec3 N = normalize(vec3(p.x, y * 1.85, p.z));
          rim = 1. - abs(dot(N, normalize(cameraPosition - origin - p * scale)));
        }else{
          bool arm = vPart < 2.5;
          float a = position.y * tau + seed;
          float width = arm ? .082 : .0065;
          float len = arm ? .85 : 1.12 + .52 * sin(a * 7. + seed) + .31 * sin(a * 3.);
          float r = arm ? .096 : .46 * (1. + .105 * sin(t - .8));
          float lag = t - 4.1 * v;
          r += v * (.11 * sin(lag + a * 2.) + .05 * sin(11. * v + a));
          float h = arm ? .17 : -.05;
          p = vec3(cos(a) * r, h - len * v, sin(a) * r);
          p.xz += v * vec2(.18 * sin(lag + seed), .12 * cos(lag + 2.));
          float curl = 12. * v + a + .7 * sin(lag);
          vec3 across = arm ? vec3(cos(curl), .25 * sin(35. * v + a), sin(curl))
                            : vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
          p += across * (uv.x * 2. - 1.) * width * (1. - .78 * v * v);
        }
        float d = distance(cameraPosition,origin);
        float range = d / max(.25,uLookClarity);
        vTransmission = waterTransmission(d,origin.y,uLookClarity,uLookDepth).rgb;
        float fade = (1. - smoothstep(32.,46.,range)) * smoothstep(.45,1.65,d) * uLookUnder;
        vLight = vec4(rim, fade*(1.+.76*flash), beat, mix(instanceColor.g,.94,flash));
        gl_Position = projectionMatrix * viewMatrix * vec4(origin + p * scale, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 vLight;
      varying vec3 vTransmission;
      varying float vPart;
      // Widen fine markings with distance to avoid a strobing mesh.
      float line(float x,float w){
        float aa = max(.001,fwidth(x));
        return (1.-smoothstep(w,w+aa,abs(x))) * w/(w+.4*aa);
      }
      void main(){
        float v = vUv.y;
        vec3 ice = mix(vec3(.12,.90,1.),vec3(.55,.34,1.),vLight.w);
        vec3 warm = vec3(1.,.43,.22);
        vec3 color = ice;
        float alpha;
        if(vPart < .5){
          vec2 r = vUv - .5;
          alpha = .32 * exp(-dot(r,r)*23.);
        }else if(vPart < 1.5){
          float a = vUv.x * 6.2831853;
          float vein = line(sin(a*5. + .15*sin(v*7.)),.062) * smoothstep(.07,.34,v);
          float edge = line(v-.974,.012) + .4*line(v-.86-.034*cos(10.*a),.01);
          vec2 cell = vec2(vUv.x*40.,v*12.);
          float dots = (1.-smoothstep(.055,.16,length(fract(cell)-.5))) * (1.-smoothstep(.18,.8,fwidth(cell.x)));
          float petal = line(v - .26 - .13*cos(4.*a),.023);
          color = mix(ice,warm,petal*.78);
          alpha = .053 + .46*pow(max(vLight.x,0.),3.) + .47*vein + .65*edge + .65*petal + .48*dots*v;
        }else if(vPart < 2.5){
          color = mix(warm,ice,smoothstep(.26,.96,v));
          alpha = (.21 + .16 * abs(2.*vUv.x-1.)) * (1.-smoothstep(.35,1.,v));
        }else{
          alpha = .60 * (1.-.83*v);
        }
        gl_FragColor = vec4(color*vTransmission,alpha*vLight.y*(1.15+.12*vLight.z));
      }
    `
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'Pulsing sea nettles';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}
