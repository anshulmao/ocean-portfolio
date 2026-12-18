import * as THREE from './vendor/three.module.min.js';
import { insideSea } from './reef-regions.js';

// A free-swim secret, not a new animal for the log. The same shoal of light
// makes a ring, gathers into a manta, then disperses back into the water.
// No follow camera: the plane and course stay where the diver cast the pulse.
const RANGE = 6.4, WAIT = 7, FLIGHT = 9;
const { clamp } = THREE.MathUtils;

function constellation(economy) {
  const count = economy ? 1700 : 3400;
  const xyz = new Float32Array(count * 3), ink = new Float32Array(count * 3);
  let seed = 471;
  function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }

  for (let i = 0; i < count; ++i) {
    const side = i % 2 ? 1 : -1, span = random(), t = random();
    const front = -.92 + 1.23 * span ** 1.65, back = .31 + .76 * (1 - span) ** 2.6;
    let x = side * 2.15 * span, z = THREE.MathUtils.lerp(front, back, t);
    let y = .24 * Math.sin(t * Math.PI) * (1 - span) ** 3;
    let brightness = .36 + .22 * random();
    switch (i % 21) {
      // Leading and trailing filaments. A second line traces each shoulder.
      case 0: case 1: case 2: case 3:
        z = front; y = 0; brightness = 1; break;
      case 4: case 5:
        z = back; y = 0; brightness = .85; break;
      case 6: case 7:
        z = front + .26 * (1 - span) + .18 * Math.sin(Math.PI * span);
        y = .13 * (1 - span); brightness = .8; break;
      case 8:
        x = side * (.32 + .045 * Math.sin(t * 5));
        z = -.76 - .69 * t; y = .15 * t ** 3; brightness = 1; break;
      case 9:
        x = 0; y = 0; z = .93 + t * 1.55; brightness = .95 - .35 * t; break;
      case 10:
        x = side * (.20 + .34 * t);
        z = -.40 + .15 * Math.floor(span * 5) - .08 * Math.sin(t * Math.PI);
        brightness = .96; break;
    }
    xyz.set([x,y,z], i * 3);
    ink.set([random()*2*Math.PI,random(),brightness], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(xyz,3));
  geometry.setAttribute('ink', new THREE.BufferAttribute(ink,3));
  return geometry;
}

// The shader poses the whole encounter in a single pass. Soft pinpoints,
// bright edges, a few larger hollow bubbles, no lights or full-screen overlays.
const vertexShader = /* glsl */ `
  attribute vec3 ink;
  uniform float age, flight, radius, lead, height, spanScale;
  varying vec3 tint;
  varying float energy, bubble;

  void main() {
    float phase = ink.x, seed = ink.y, power = ink.z;
    float t = max(flight, 0.);
    float gather = smoothstep(0., 1.65, t);
    float scatter = smoothstep(6.25, 9., t);
    float a = phase + age * (.1 + .09 * seed);
    vec2 radial = vec2(cos(a), sin(a));
    float strand = sin(3.*a - 1.5*age + 2.094*mod(float(gl_VertexID),3.));
    float dust = (seed - .5) * (.025 + .48 * (1.-power));
    float r = radius * (.65 + .35 * smoothstep(0.,.58,age)) + .058*strand + dust;
    vec3 ring = vec3(radial * r, .095 * cos(a * 2. + age) + dust);
    ring.y += .055 * sin(.9 * age);

    // A travelling flex starts at the shoulder and reaches each wingtip last.
    vec3 ray = position;
    float wing = abs(ray.x) / 2.15;
    ray.y += pow(wing,1.45)*(.23 + .84*sin(2.9*t - 2.45*wing - .8*ray.z));
    ray.x *= 1. - .13*wing*pow(abs(sin(2.9*t - 2.45*wing)),2.);
    if (ray.z > .93) ray.x += .13*(ray.z-.93)*sin(3.*t - ray.z*3.);
    float pitch = .73 + .14 * sin(1.6 * t);
    ray.yz = mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch))*ray.yz;
    float bank = .45 * sin(1.24*t + .2);
    ray.xy = mat2(cos(bank),sin(bank),-sin(bank),cos(bank))*ray.xy;
    ray = spanScale * (ray + vec3(1.09*sin(1.24*t),.42+.25*sin(1.52*t),0.));

    // Peel off the rim, race ahead of the diver, then resolve into a silhouette.
    float fold = smoothstep(.12 + .38 * seed, 1.5 + .25 * seed, t);
    vec3 p = mix(ring, ray, fold);
    p.xy += radial * (sin(fold*3.14159)*(.66+seed) + scatter*(1.+seed*3.));
    p.z -= lead + scatter * (4. + seed*4.);
    p.y += scatter * (1. + seed*1.5);
    vec4 view = modelViewMatrix * vec4(p,1.);
    gl_Position = projectionMatrix * view;
    float depth = -view.z;

    float shimmer = .72 + .28*cos(phase*2. + age*2.4);
    float edge = smoothstep(.72,.98,power);
    float beacon = pow(max(0.,dot(radial,vec2(cos(age*1.8),sin(age*1.8)))),12.);
    tint = mix(vec3(.08,.57,.98),vec3(.33,1.,.85),edge);
    tint = mix(tint,vec3(1.,.92,.63),mix(beacon,smoothstep(.77,1.,wing)*edge,gather));
    bubble = smoothstep(.935,.98,seed) * (1.-gather);
    float size = mix(.07,.125,power) + bubble*.105;
    gl_PointSize = clamp(size * projectionMatrix[1][1]*height*.5 / max(depth,1.5), 2., 26.);
    float fade = flight < 0. ? 1.-smoothstep(5.8,7.,age) : 1.-scatter;
    energy = smoothstep(0.,.4,age) * fade * smoothstep(.25,1.4,depth)
           * (1.-smoothstep(18.,32.,depth)) * shimmer * power
           * mix(.27+.3*beacon,.9,gather) * (1.+bubble);
  }
`;
const fragmentShader = /* glsl */ `
  varying vec3 tint;
  varying float energy, bubble;
  void main() {
    vec2 uv = 2. * gl_PointCoord - 1.;
    float r2 = dot(uv,uv);
    float glow = .9 * exp(-22.*r2) + .18 * exp(-4.*r2);
    float shell = .77 * exp(-52.*abs(r2-.36)) + .18*exp(-3.*r2);
    gl_FragColor = vec4(tint,energy * mix(glow,shell,bubble));
  }
`;

export function createSlipstream(scene, economy) {
  const uniforms = {
    age:{value:0}, flight:{value:-1}, radius:{value:1}, lead:{value:0}, height:{value:1}, spanScale:{value:1}
  };
  const lights = new THREE.Points(constellation(economy),new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent:true, depthWrite:false,
    blending:THREE.AdditiveBlending, toneMapped:false
  }));
  lights.name = 'Slipstream';
  // Shader motion changes the bounds; this single effect is detached when idle.
  lights.frustumCulled = false;
  const normal = new THREE.Vector3(), last = new THREE.Vector3(), offset = new THREE.Vector3();
  const state = { phase:'idle' };
  const end = () => { lights.removeFromParent(); state.phase = 'idle'; };

  function cast(player, direction, reef, aspect) {
    if (state.phase === 'manta' || Math.abs(direction.y) > .56) return false;
    // Only offer a ring in clear water that the diver can actually swim to.
    offset.copy(player).addScaledVector(direction,RANGE);
    if (!insideSea(offset.x,offset.z) || offset.y > -4 || offset.y < -58 ||
        offset.y < reef.terrainHeightAt(offset.x,offset.z) + 2 ||
        !reef.collisions.segmentClear(player,offset,1.1)) return false;
    normal.copy(direction);
    last.copy(player);
    lights.position.copy(offset);
    lights.rotation.set(Math.asin(normal.y), Math.atan2(-normal.x,-normal.z), 0, 'YXZ');
    uniforms.age.value = uniforms.lead.value = 0;
    uniforms.flight.value = -1;
    uniforms.radius.value = clamp(aspect*1.8,1.02,1.34);
    if (!lights.parent) scene.add(lights);
    state.phase = 'ring';
    return true;
  }

  function update(dt, player, aspect, height) {
    if (state.phase === 'idle') return;
    if (last.distanceToSquared(player) > 9) return end(); // A relocation is not a swim.
    const age = uniforms.age.value += dt;
    uniforms.height.value = height;
    uniforms.spanScale.value = clamp(aspect*1.16,.53,1.1);
    const along = offset.subVectors(player,lights.position).dot(normal);
    if (state.phase === 'ring') {
      if (age >= WAIT) return end();
      // Segment-plane intersection catches a fast scooter crossing between frames.
      const before = offset.subVectors(last,lights.position).dot(normal);
      if (before < 0 && along >= 0) {
        offset.lerpVectors(last,player,-before/(along-before));
        if (offset.distanceTo(lights.position) <= uniforms.radius.value + .12) {
          uniforms.flight.value = 0;
          state.phase = 'manta';
        }
      }
    }
    if (state.phase === 'manta') {
      const t = uniforms.flight.value += dt;
      if (t >= FLIGHT) return end();
      // Keep pace when chased but don't snap back if the swimmer turns away.
      uniforms.lead.value = Math.max(uniforms.lead.value,along + 7.6*(1-Math.exp(-2.5*t)) + .36*t);
    }
    last.copy(player);
  }

  return { cast, update, end, state };
}
