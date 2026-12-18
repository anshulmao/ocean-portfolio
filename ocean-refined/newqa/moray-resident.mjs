import assert from 'node:assert/strict';
import { Vector3, Raycaster, Group } from '../vendor/three.module.min.js';
import { createReefResidents } from '../reef-residents.js';
import { createHeroFormations } from '../hero-formations.js';
import { terrainHeightAt } from '../reef.js';
import { STEPS } from '../guided-script.js';
import { createMorayDenMotion, updateMorayDenMotion, MORAY_DEN_GEOMETRY, morayMouth } from '../moray-resident.js';

const mouth = { x: 4, y: -22, z: -18 };
const yaw = Math.PI / 2; // local +Z faces world +X
const state = createMorayDenMotion({ mouth, yaw });
const rest = updateMorayDenMotion(state, 0);
const headRest = rest.x + Math.sin(yaw) * MORAY_DEN_GEOMETRY.headFromWrapper;
assert.ok(Math.abs(headRest - (mouth.x - MORAY_DEN_GEOMETRY.retractedInset)) < 1e-9, 'resting head sits just inside the den mouth');
assert.ok(Math.abs(rest.z - mouth.z) < 1e-9, 'den position stays on its fixed axis');

// A diver in front brings the eel out gradually, without a sudden wrapper translation.
const diver = { x: mouth.x + 2, y: mouth.y, z: mouth.z };
let previous = rest;
for (let i = 0; i < 60; i++) {
  const pose = updateMorayDenMotion(state, 1 / 30, diver);
  assert.ok(pose.emergence >= previous.emergence && pose.emergence <= 1, 'approach emergence is monotone and bounded');
  assert.ok(Math.hypot(pose.x - previous.x, pose.y - previous.y, pose.z - previous.z) < 0.03, 'per-frame movement is eased');
  previous = pose;
}
assert.ok(previous.emergence > 0.6, 'close diver elicits emergence');
assert.ok(Math.abs(previous.x + MORAY_DEN_GEOMETRY.headFromWrapper - (mouth.x - MORAY_DEN_GEOMETRY.retractedInset + MORAY_DEN_GEOMETRY.emergeDistance * previous.emergence)) < 0.02, 'emerged head remains within the configured reach');

// Leaving the den front retracts smoothly and leaves the anchor fixed.
for (let i = 0; i < 360; i++) previous = updateMorayDenMotion(state, 1 / 30, null);
assert.ok(previous.emergence < 0.02, 'moray retracts when the diver is gone');
assert.deepEqual(state.mouth, mouth, 'motion never drifts the den anchor');

// Facing away from the den does not pull the moray into an unsupported path.
const away = createMorayDenMotion({ mouth, yaw: -Math.PI / 2 });
let pose;
for (let i = 0; i < 60; i++) pose = updateMorayDenMotion(away, 1 / 30, diver);
assert.equal(pose.emergence, 0);
assert.throws(() => createMorayDenMotion({ mouth, yaw, length: 0 }), TypeError);
const scaled = createMorayDenMotion({ mouth, yaw, scale: .5 }), output = {};
assert.equal(scaled.length, 6.95 * .5);
assert.equal(updateMorayDenMotion(scaled, 0, null, output), output, 'runtime can reuse its output pose');
assert.ok(Math.abs(output.x + MORAY_DEN_GEOMETRY.headFromWrapper * .5 - (mouth.x - MORAY_DEN_GEOMETRY.retractedInset * .5)) < 1e-9, 'wrapper and head offset scale together');
assert.throws(() => createMorayDenMotion({ mouth, yaw, scale: 0 }), TypeError);
console.log('Moray den motion passed: anchored, bounded, eased, and retracting.');

// Probe the actual rock triangles, not the collision proxy: at both detail levels the mouth is
// enclosed on five sides, while a guide approaching from the sixth can see the eye.
globalThis.document = { createElement: () => ({ getContext: () => ({
  createImageData: (w, h) => ({ data: new Uint8Array(w * h * 4) }), putImageData() {}
}) }) };
for (const economy of [true, false]) {
  const reef = createHeroFormations({ terrainHeightAt, economy });
  const dome = reef.sites.find(site => site.name === 'Brain coral dome');
  const anchor = new Vector3().copy(morayMouth(...dome.position));
  const ray = new Raycaster();
  function rockDistance(origin, direction) {
    ray.set(origin, direction.normalize());
    return ray.intersectObject(reef.root)[0]?.distance ?? Infinity;
  }
  for (const direction of [[-1,0,0], [0,-1,0], [0,1,0], [0,0,-1], [0,0,1]]) {
    const d = rockDistance(anchor, new Vector3(...direction));
    assert.ok(d > .5 && d < 1.6, `neck clearance and shelter in ${direction}: ${d}`);
  }
  assert.ok(rockDistance(anchor, new Vector3(1,0,0)) > 3, 'room to emerge');
  const residents = createReefResidents(new Group(), terrainHeightAt, terrainHeightAt);
  const wrapper = residents.addMoray(), geometry = wrapper.children[0].geometry;
  assert.ok(geometry.index.count / 3 <= 2000, 'fits the resident draw budget');
  const rig = geometry.attributes.aRig;
  assert.ok(Array.from({ length: rig.count }, (_, i) => rig.getZ(i)).includes(1), 'lower jaw is hinged');
  const waypoint = STEPS.find(s => s.key === 'about').via.find(s => s.key === 'brain-coral');
  const view = new Vector3(...waypoint.at);
  const den = createMorayDenMotion({ mouth: anchor, yaw });
  for (const duration of [0, 12]) {
    const pose = updateMorayDenMotion(den, duration, anchor.clone().add(new Vector3(2,0,0)));
    wrapper.position.copy(pose); wrapper.rotation.y = pose.yaw;
    const eye = new Vector3(...residents.sites().find(s => s.id === 'giant-moray').position);
    assert.ok(eye.x > anchor.x && eye.x < anchor.x + 2.2, 'eye sits just outside the shelter');
    assert.ok(rockDistance(view, eye.clone().sub(view)) > view.distanceTo(eye), 'stone does not obscure the eye');
  }
}
console.log('PASS: the moving moray and both dome meshes share a real, visible den.');
