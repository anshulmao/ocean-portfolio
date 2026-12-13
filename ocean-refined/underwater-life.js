import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { shareLater } from './assets.js';
import { moonJellies } from './moon-jellies.js';
import { silversides } from './silversides.js';

// Jellyfish share a small set of instanced parts (bells, oral arms, tentacles):
// adding a habitat does not add another material or draw call. The turtles,
// sea stars and urchins that used to be built here are models of the creature
// set now (creature-species.js), placed by user-creatures.js, so they count in
// the dive log.
export function createUnderwaterLife(options) { const steps = underwaterLifeSteps(options); let step; while (!(step = steps.next()).done); return step.value; }
// The same build, pausing (yielding) every few milliseconds of work so the page can do it between frames.
export function* underwaterLifeSteps({ economy = false, terrainHeightAt = () => -54 } = {}) {
  const root = new THREE.Group(); root.name = 'Jellyfish, silversides and sea pens';
  // Midwater drifters at the descent and along the route to the wreck.
  // World coordinates keep them in place when the visitor turns away.
  const drifters = [
    [-16,-9.32,-82.6,2.05], [-12.2,-11.7,-80,.87], [-9,-8.8,-78,1.1],
    [-23.4,-10.8,-77,1.34], [-26,-9.7,-73,.76], [-16,-13,-69,.94],
    [7,-12,-56,1.3], [9,-11,-52,.84], [11,-14,-54,1.1]
  ];
  const jellyCount = (economy ? 16 : 30) + drifters.length;
  const mat = (color, extras = {}) => new THREE.MeshStandardMaterial({ color, roughness: .72, ...extras });
  const part = new THREE.Object3D();
  const bounds = new THREE.Sphere();
  const floorAt = (x,z) => { const h = terrainHeightAt(x,z); return Number.isFinite(h) ? h : -54; };
  yield;
  const jellies = moonJellies(economy, jellyCount);
  const school = silversides(economy);
  root.add(jellies, school.mesh);

  const statics = [];

  // Sparse living sea pens on the deep shelf. Tiny crowns glow locally; the
  // surrounding water stays dark. Three spatial batches, no point lights.
  yield;
  const glowMaterial = mat('#83cfcf', { emissive: '#4cabae', emissiveIntensity: .6, roughness: .8 });
  const stem = new THREE.CylinderGeometry(.023, .048, .58, 5).translate(0, .29, 0);
  const crown = new THREE.SphereGeometry(.075, 5, 4).scale(1, 1.4, 1).translate(0, .62, 0);
  const seaPen = mergeGeometries([stem, crown], false), glowBands = new Map();
  for(let i=0;i<(economy?66:132);i++){
    const x=Math.sin(i*2.399)* (27 + i%6*7), z=-37-(i*.723)%86, y=floorAt(x,z);
    if(y>-28 || [[18,-39],[-18,-82],[20,-72],[20,-83],[-33,-73],[39,-91]].some(([px,pz])=>Math.hypot(x-px,z-pz)<7))continue;
    const band=Math.floor((z+130)/32), scale=.7+(i%5)*.2;
    part.position.set(x,y-.025,z);part.scale.set(scale,scale,scale);part.rotation.set(0,i*1.7,0);part.updateMatrix();
    if(!glowBands.has(band))glowBands.set(band,[]);glowBands.get(band).push(seaPen.clone().applyMatrix4(part.matrix));
    if(i%22===21)yield;
  }
  for(const pieces of glowBands.values()){
    yield;
    const mesh=shareLater(new THREE.Mesh(mergeGeometries(pieces,false),glowMaterial));mesh.name='Deep luminous sea pens';mesh.matrixAutoUpdate=false;mesh.geometry.computeBoundingSphere();root.add(mesh);statics.push(mesh);pieces.forEach(g=>g.dispose());
  }
  seaPen.dispose();stem.dispose();crown.dispose();

  const jellyHabitats = [
    {x:8,z:-20,lift:5.5},{x:-34,z:-39,lift:6.8},
    {x:37,z:-53,lift:7.8},{x:-9,z:-65,lift:9.5},
    {x:-37,z:-93,lift:11}
  ];
  // view: { frustum, eye, range }. far shortens the range for small animals.
  const seen = (view, x, y, z, radius, far) => {
    if (!view) return true;
    bounds.center.set(x, y, z); bounds.radius = radius;
    return view.eye.distanceTo(bounds.center) - radius < view.range * far && view.frustum.intersectsSphere(bounds);
  };
  let initialized = false;
  function update(dt, elapsed = 0, playerPosition = null, view = null) {
    // A paused scene still needs culling when the camera turns.
    if (initialized && !(dt > 0) && !view) return;
    const time = Number.isFinite(elapsed) ? Math.max(0,elapsed) : 0;
    for (const mesh of statics) {
      const sphere = mesh.geometry.boundingSphere;
      mesh.visible = !view || view.eye.distanceTo(sphere.center) - sphere.radius < view.range * .4;
    }
    // Animals in view are packed to the front of each mesh; the rest are
    // neither animated nor counted, so they cost no matrix or vertex work.
    if (playerPosition) school.swimmer.copy(playerPosition);
    let visible = 0;
    for (let i = 0; i < jellyCount; i++) {
      const habitat = jellyHabitats[i % jellyHabitats.length];
      const spread = 2.4 + Math.floor(i / jellyHabitats.length) * 1.1;
      const drift = drifters[i - (jellyCount - drifters.length)];
      const phase = drift ? jellyCount - i : i;
      const x = (drift?.[0] ?? habitat.x + Math.sin(i * 2.4) * spread) + Math.sin(time*.125+phase)*.46;
      const z = (drift?.[2] ?? habitat.z + Math.cos(i*2.4) * spread) + Math.cos(time*.096+phase)*.62;
      const size = drift?.[3] ?? .8 + (i%3)*.21;
      const floor = floorAt(x,z);
      const seed = drift ? (jellyCount - i) * 1.87 : i * 1.1;
      const beat = time * (1.63 + .18 * Math.sin(seed)) + seed;
      const home = drift?.[1] ?? floor + habitat.lift + Math.floor(i / jellyHabitats.length)*.8;
      const y = Math.min(-1.6, Math.max(floor + size*2.2, home + Math.sin(time*.38+seed)*.36 + .085*Math.cos(beat)));
      if (!seen(view, x, y - .6 * size, z, 2.1 * size, .65)) continue;
      part.position.set(x,y,z); part.scale.setScalar(size); part.rotation.set(0,0,0); part.updateMatrix();
      jellies.setMatrixAt(visible,part.matrix);
      jellies.instanceColor.setXYZ(visible++,seed,drift ? (size < 1 ? .78 : .04) : (i%3)*.4,0);
    }
    jellies.count = visible;
    jellies.visible = visible > 0;
    jellies.instanceMatrix.needsUpdate = jellies.instanceColor.needsUpdate = true;
    initialized = true;
  }
  update(0,0);
  return { root, update, counts: { jellyfish:jellyCount, silversides:school.mesh.geometry.instanceCount, drawCalls:2 + statics.length } };
}
