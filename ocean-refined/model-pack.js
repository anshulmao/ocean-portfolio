import * as THREE from './vendor/three.module.min.js';
import { fetchPack } from './pack.js';

// The creature and coral sets as the published build ships them, in two packs (pack.js; tools/pack-assets.mjs writes them):
// `reef`, everything a first dive shows, and `visitors`, the animals that only pass by. Corals and manifests are the files
// themselves. A creature is what GLTFLoader makes of its GLB, taken apart: the picture as lossless WebP, corners that
// several triangles share kept once, and positions, texture coordinates, weights and turns as sixteen-bit steps of their
// range. The build sets PACKS to the folder it wrote; in the source tree it is empty and the GLB files are read one by one.
const PACKS = '';
const packs = new Map();

/** The pack `name`, downloaded once however many ask; null in the source tree. */
export function modelPack(name) {
  if (!PACKS) return Promise.resolve(null);
  if (!packs.has(name)) { const pack = fetchPack(`${PACKS}${name}.bin`, { zipped: true }); packs.set(name, pack); pack.catch(() => packs.delete(name)); }
  return packs.get(name);
}
/** All that wanted a pack have read it: its bytes can go. */
export const closePack = name => { packs.delete(name); };

/** A model's picture, decoded off the main thread where the browser can (GLTFLoader's own choice of browsers). */
export async function decodePicture(bytes, type) {
  const blob = new Blob([bytes], { type }), agent = navigator.userAgent;
  const safari = /^((?!chrome|android).)*safari/i.test(agent) ? Number(agent.match(/Version\/(\d+)/)?.[1] ?? 17) : 17, firefox = Number(agent.match(/Firefox\/(\d+)/)?.[1] ?? 98);
  if (typeof createImageBitmap === 'function' && safari >= 17 && firefox >= 98) return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const address = URL.createObjectURL(blob);
  try { return await new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = address; }); }
  finally { URL.revokeObjectURL(address); }
}
export const packedSkin = (pack, id) => pack.bytes(pack.header.models[id].skin);

// Sixteen-bit numbers, stored as their differences: the low bytes of them all, then the high bytes. take(count, columns)
// adds up the next `count` rows, a column at a time, and hands them back row by row.
function steps(bytes) {
  const size = bytes.length / 2; let at = 0;
  return (count, columns) => {
    const rows = new Uint16Array(count * columns);
    for (let c = 0; c < columns; c++) for (let i = 0, value = 0; i < count; i++, at++) rows[i * columns + c] = value += bytes[at] | bytes[at + size] << 8;
    return rows;
  };
}

/** One creature of a pack as { scene, animations }: the tree, names, materials and clips GLTFLoader gives for its GLB. */
export async function packedModel(pack, id) {
  const model = pack.header.models[id]; if (!model) throw Error(`${id} is not in the pack`);
  const picture = decodePicture(packedSkin(pack, id), 'image/webp');
  const take = steps(pack.bytes(model.steps)), floats = new Float32Array(pack.bytes(model.floats).slice().buffer), joints = pack.bytes(model.joints), { corners, low, high } = model;
  const spread = (rows, columns, scale, offset) => Float32Array.from(rows, (value, i) => value / 65535 * scale[i % columns] + offset[i % columns]);
  const one = [1, 1, 1, 1], none = [0, 0, 0, 0], geometry = new THREE.BufferGeometry();
  const attribute = (name, data, size) => geometry.setAttribute(name, new THREE.BufferAttribute(data, size));
  attribute('position', spread(take(corners, 3), 3, high.map((value, i) => value - low[i]), low), 3);
  attribute('uv', spread(take(corners, 2), 2, one, none), 2);
  attribute('skinWeight', spread(take(corners, 4), 4, one, none), 4);
  // Joint numbers as floats: see floatSkinIndices (assets.js).
  attribute('skinIndex', Float32Array.from({ length: corners * 4 }, (_, i) => joints[(i & 3) * corners + (i >> 2)]), 4);
  geometry.setIndex(new THREE.BufferAttribute(take(model.triangles * 3, 1), 1));

  const texture = new THREE.Texture(await picture); texture.flipY = false; texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true;
  texture.wrapS = texture.wrapT = model.wrap; texture.name = model.texture;
  const material = new THREE.MeshStandardMaterial({ name: model.material.name, roughness: model.material.roughness, metalness: model.material.metalness, map: texture });
  const nodes = model.nodes.map(([kind, parent, name, position, quaternion, scale, userData]) => {
    const node = kind === 'mesh' ? new THREE.SkinnedMesh(geometry, material) : kind === 'bone' ? new THREE.Bone() : kind === 'group' ? new THREE.Group() : new THREE.Object3D();
    node.name = name; node.position.fromArray(position); node.quaternion.fromArray(quaternion); node.scale.fromArray(scale); node.userData = userData;
    return { node, parent };
  });
  for (const { node, parent } of nodes) if (parent >= 0) nodes[parent].node.add(node);
  const mesh = nodes.find(({ node }) => node.isSkinnedMesh).node, bones = model.bones.map(i => nodes[i].node);
  mesh.normalizeSkinWeights();
  mesh.bind(new THREE.Skeleton(bones, bones.map((_, i) => new THREE.Matrix4().fromArray(floats, i * 16))), new THREE.Matrix4());

  // A clip's keys are evenly spaced. Turns are steps from -1 to 1; the few moves are stored whole.
  let moved = bones.length * 16;
  const animations = model.clips.map(({ name, keys, seconds, tracks }) => {
    const times = Float32Array.from({ length: keys }, (_, i) => i / (keys - 1) * seconds);
    return new THREE.AnimationClip(name, -1, tracks.map(([at, path]) => {
      const target = `${nodes[at].node.name}.${path}`;
      if (path !== 'quaternion') return new THREE.VectorKeyframeTrack(target, times, floats.slice(moved, moved += keys * 3));
      return new THREE.QuaternionKeyframeTrack(target, times, Float32Array.from(new Int16Array(take(keys, 4).buffer), value => value / 32767));
    }));
  });
  return { scene: nodes[0].node, animations };
}
