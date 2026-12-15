import * as THREE from './vendor/three.module.min.js';

// All effects share a world-space origin and the simulation clock. Turning or
// swimming away leaves the wave behind. The long decay keeps it a soft glow.
export const wave = { value: new THREE.Vector4(0, 0, 0, -100) };
export const period = 5;
export const wake = { value: new THREE.Vector3(0, 100, 0) };
export const responseGLSL = /* glsl */ `
uniform vec4 uBloomOrigin;
uniform vec3 uSwimmerPosition;
float bloomAt(vec3 p, float t) {
  float radius = distance(p, uBloomOrigin.xyz);
  float age = t - uBloomOrigin.w - radius * .125;
  return smoothstep(0.,.38,age) * (1.-smoothstep(.38,1.95,age)) * (1.-smoothstep(16.,23.,radius));
}
`;
export function bloomAt(p, time) {
  const { x, y, z, w } = wave.value;
  const r = Math.hypot(p.x - x, p.y - y, p.z - z);
  const age = time - w - r / 8;
  const smooth = THREE.MathUtils.smoothstep;
  return smooth(age,0,.38) * (1-smooth(age,.38,1.95)) * (1-smooth(r,16,23));
}
export function releaseBloom(player,time) {
  if (time - wave.value.w < period) return false;
  wave.value.set(player.x, player.y, player.z, time);
  return true;
}
export const bloomUniforms = { uBloomOrigin: wave, uSwimmerPosition: wake };
