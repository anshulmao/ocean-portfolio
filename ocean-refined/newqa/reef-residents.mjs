import assert from 'node:assert/strict';
import { Group } from '../vendor/three.module.min.js';
import { createReefResidents } from '../reef-residents.js';
import { seabedHeightAt } from '../reef.js';

for (const economy of [true, false]) {
  const root = new Group();
  const floor = (x,z) => seabedHeightAt(x,z,economy);
  const residents = createReefResidents(root, floor, floor);
  const den = residents.addMoray();
  den.position.set(20,-12,-44);
  residents.update(0);
  const initial = residents.sites();
  assert.equal(initial.filter(site => site.species === 'scorpionfish').length, 4);
  assert(initial.some(site => site.species === 'giant-moray' && site.position[0] === 20));
  root.traverse(node => {
    if (!node.isMesh) return;
    for (const attribute of Object.values(node.geometry.attributes)) {
      assert(attribute.array.every(Number.isFinite), node.name);
    }
  });
  for (let time = 1; time <= 125; time++) {
    residents.update(time);
    for (const [i, site] of residents.sites().entries()) {
      const [x,y,z] = site.position;
      assert(site.position.every(Number.isFinite));
      if (site.species === 'scorpionfish' || site.species === 'giant-moray') {
        assert.deepEqual(site.position, initial[i].position);
      } else {
        assert(y < 0 && y > floor(x,z), site.species);
        if (time === 5) assert(Math.hypot(x-initial[i].position[0],z-initial[i].position[2]) > 1);
      }
    }
  }
}
