import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3, ShaderLib } from '../vendor/three.module.min.js';
import { channelLife } from '../channel-life.js';
import { stylizeTree, look } from '../ocean-look.js';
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
    assert.equal(node.material.flatShading, true, node.name);
    assert.ok(node.geometry.index.count / 3 <= 2000, node.name+' resident triangle budget');
    for (const attribute of Object.values(node.geometry.attributes)) {
      assert(attribute.array.every(Number.isFinite), node.name);
    }
  });
  // Fish share the reef root but must not acquire fluorescent coral paint.
  const channel = new Group();
  const steps = channelLife(channel, floor, economy);
  let step; while (!(step = steps.next()).done);
  step.value.update(1, new Vector3(-70,-10,-39));
  stylizeTree(channel, {coral:true,glow:'near'});
  const geometryByKind = new Map(), world = new Matrix4(), origin = new Vector3();
  for (const mesh of channel.children) {
    assert.equal(mesh.material.flatShading, true, mesh.name);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite), mesh.name);
    assert.ok(mesh.geometry.index.count / 3 <= 600, mesh.name+' shoal triangle budget');
    if(mesh.visible)for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,world);
      origin.setFromMatrixPosition(world);
      const body=mesh.geometry.boundingSphere,shaderReach=(body.radius+body.center.length()+.16)*world.getMaxScaleOnAxis();
      assert.ok(mesh.boundingSphere.center.distanceTo(origin)+shaderReach<=mesh.boundingSphere.radius+1e-4,mesh.name+' preserves every fish and fin in its frustum bounds');
    }
    if (geometryByKind.has(mesh.name)) assert.equal(mesh.geometry, geometryByKind.get(mesh.name));
    else geometryByKind.set(mesh.name,mesh.geometry);
  }
  assert.equal(geometryByKind.size, 4);
  const shader = {...ShaderLib.standard, uniforms:{}};
  channel.children[0].material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uLookClarity, look.uLookClarity);
  assert.match(shader.vertexShader, /waterColumn\(lookWorld/);
  assert.doesNotMatch(shader.fragmentShader, /vReefBloom/);

  for (let time = 1; time <= 125; time++) {
    residents.update(time);
    const locations = residents.sites();
    for (const [i, site] of locations.entries()) {
      for (const other of locations.slice(i+1)) {
        if (site.species===other.species || [site,other].some(s=>s.species==='giant-moray')) continue;
        const [a,,b]=other.position;
        assert(Math.hypot(site.position[0]-a,site.position[2]-b)>35,site.species+' overlaps '+other.species);
      }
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
