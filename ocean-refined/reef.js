import {channelLife} from './channel-life.js';
import { X0,X1,Z0,Z1,shoreDistance, inCave, caveSection, caveExit } from './reef-regions.js';
import { outerReefSteps } from './outer-reef.js';
import * as THREE from './vendor/three.module.min.js';
import { seededRandom } from './assets.js';
import { collisionWorldSteps } from './collisions.js';
import { stylize, setLookGlows, nearLookGlow } from './ocean-look.js';
import { valueTexture } from './shaders.js';
import { DESCENT_LINE } from './return-route.js';

export const LANDMARKS = [
  { id: 'about', title: 'About', description: 'Shallow reef · 8 m', position: [-12, -8, -15] },
  // About is the diver's helmet, Experience the nautilus on the deep ledge, Projects the sunken trawler (landmark-builds.js).
  { id: 'experience', title: 'Experience', description: 'Deep ledge · 45 m', position: [-18, -45, -82] },
  { id: 'projects', title: 'Projects', description: 'Mid-depth wreck · 23 m', position: [18, -23, -39] }
];
// The résumé: a slate on the descent line, which hangs from its buoy just east of the wreck (return-route.js DESCENT_LINE),
// at safety-stop depth (world y -7.5 reads 5 m). Not one of the three sites of the journey, the map or the dive summary, so
// it is kept apart from LANDMARKS; landmark-interactions.js offers it like them.
export const RESUME_SITE = { id: 'resume', title: 'Résumé', description: 'Descent line · 5 m', position: [DESCENT_LINE.x, -7.5, DESCENT_LINE.z] };
// The coral nursery: a feature of the reef, not a portfolio site, on the level sand flat north of the About pad (the
// widest clear sand at nursery depth on this reef). The nurse shark sleeps beside it (user-creature-routes.js).
export const NURSERY_SITE = { x: -5, z: 4 };
// The limestone arch: on the deep sand east of the lantern garden, its passage running east to west (x), so from its east
// mouth the garden and the nautilus on its ledge (LANDMARKS experience) are seen through it.
export const ARCH = { x: 20, z: -83 };

// Horizontal coordinates are world coordinates; vertical limits are camera
// offsets from the normal swimming depth, shared with the exploration module.
export const WORLD_BOUNDS = { x: X1, xMin:X0, zMin: Z0, zMax: Z1, yMin: -56, yMax: 5 };

// Broad, gently blended shelves give each large landmark a grounded
// approach pad while the surrounding contours remain distinctly deeper.
const PADS = [
  { x: 0, z: 0, floor: -13, radiusX: 19, radiusZ: 22, flat: .60 },
  { x: -12, z: -15, floor: -11, radiusX: 15, radiusZ: 16, flat: .46 },
  { x: 18, z: -39, floor: -26, radiusX: 18, radiusZ: 22, flat: .55 },
  { x: -18, z: -82, floor: -48, radiusX: 15, radiusZ: 17, flat: .44 }
];

// Continuous relief across the whole archipelago. A small periodic noise table
// avoids random state and allocations in collision, school and chart sampling.
const strata=new Float32Array(256*256);
const rockSeed=seededRandom(98212);
for(let i=0;i<strata.length;i++)strata[i]=rockSeed()*2-1;
function relief(x,z){
  const i=Math.floor(x),j=Math.floor(z),a=i&255,b=(i+1)&255,c=(j&255)<<8,d=((j+1)&255)<<8;
  let u=x-i,v=z-j;
  u=u*u*(3-2*u);v=v*v*(3-2*v);
  return (1-v)*(strata[c+a]*(1-u)+strata[c+b]*u)+v*(strata[d+a]*(1-u)+strata[d+b]*u);
}
const bell=t=>Math.exp(-t*t);
export function terrainHeightAt(x,z){
  const {smoothstep:smooth,lerp}=THREE.MathUtils;
  // Bend depth contours around long spurs. Smaller gullies run obliquely
  // across that grain and break up the shelf instead of repeating terraces.
  const broad=relief(.014*x+.009*z,.014*z-.009*x);
  const spur=relief(.042*x-.013*z+1.3*broad,.031*z+.019*x);
  const grain=relief(.092*x+.063*z,.092*z-.063*x);
  const outer=smooth(x*x+.54*(z+39)**2,1300,9800);
  const warp=(4+13*outer)*broad+4*spur+2.2*Math.sin(.105*x+.037*z);
  const depth=-z+warp;
  const slope=12+19*smooth(depth,-22,49)+21*smooth(depth,38,106);
  const dunes=relief(.18*x-.11*z,.1*x+.16*z);
  const texture=grain*1.15+dunes*.46+spur*2.1;
  let height=-slope-4*smooth(depth,59,76)+texture+outer*(5*broad+2*spur);
  // A branching incised channel, widening into the lanternfish basin.
  const axis=x+38+24*Math.sin(z*.028+.7)+warp*.68;
  const basin=bell((depth-131)/30);
  height-=basin*(4+5*bell(axis/29));
  height+=smooth(depth,126,206)*(38+7*broad+5*spur);
  height+=5*smooth(z+warp,4,49);
  // Ribbon canyon: offset, discontinuous crests flank a sinuous sand run.
  const r=x+145+12*Math.sin(z*.052)+warp*.56;
  const canyon=smooth(-x+warp*.52,94,151)*(1-smooth(depth,77,172));
  const crest=(10+4*spur)*bell((r+15)/9)+(7+5*broad)*bell((r-10)/6);
  height=lerp(height,-24+texture+crest-7*bell(r/7)+12*smooth(z+warp,-42,26)
    -13*smooth(depth,41,115)+6*broad,canyon);
  // Submerged limestone fingers on the lagoon side, separated by sand chutes.
  const fingers=relief(x*.074+warp*.066,z*.023+x*.008);
  height+=smooth(-x,42,113)*bell((z+14+warp)/55)*(3+5*fingers);
  if(height> -7)height=-7+3.9*Math.tanh((height+7)/3.9)+smooth(height,-7,-3)*(.54*grain+.24*dunes);
  // The tour, nursery and arch share a calibrated depth profile. Ease
  // into it along a ragged watershed, leaving the flanks free to erode.
  const reach=Math.sqrt((x-4)**2+((z+40)*.74)**2)+4*spur+2*grain;
  if(reach<74){
    const descent = THREE.MathUtils.clamp((35 - z) / 140, 0, 1);
    const terraceA = THREE.MathUtils.smoothstep(-z+.45*warp, 32, 43) * 4.2;
    const terraceB = THREE.MathUtils.smoothstep(-z+.37*warp, 61, 74) * 5.3;
    const terraceC = THREE.MathUtils.smoothstep(-z+.38*warp, 87, 101) * 4.8;
    const shelf = -8.2 - descent * 45 - terraceA - terraceB - terraceC;
    // Broad, low-frequency contours keep the seabed rolling. The former
    // high-frequency positive pinnacles read as spikes at swim height.
    const ridge = Math.sin(x * .068 + z * .026) * .92
      + Math.cos(z * .061 - x * .019) * .63
      + Math.sin(x * .039 - z * .052) * .48;
    const gullies = Math.exp(-(((x - 8 * Math.sin(z * .028)) / 8.5) ** 2)) * 1.65
      + Math.exp(-(((x + 31) / 11) ** 2)) * .72;
    const ledge = Math.exp(-(((z + 66) / 9.5) ** 2)) * (1.1 + 1.15 * Math.cos(x * .072));
    height=lerp(shelf+ridge-gullies-ledge+.46*texture,height,smooth(reach,42,74));
  }
  // Keep only the actual footings level. Irregular aprons blend into the slope.
  for(const pad of PADS){
    const px=(x-pad.x)/pad.radiusX,pz=(z-pad.z)/pad.radiusZ;
    const rr=px*px+pz*pz;
    if(rr>6.25)continue;
    const radius=Math.sqrt(rr);
    // Extend each outcrop into a tapering spur along the local bedding.
    // Keep the footprint intact but break its rim with small drainage cuts.
    const along=pad.x===18 ? px : -px;
    const cross=pz+.32*along+.16*grain;
    const tongue=bell((cross+.26*spur)/.56)*smooth(along,-.25,.68);
    const runout=pad.floor> -20?0:smooth(pz,-.2,.65)*bell((px+.43*pz+.24*grain)/.69);
    const rim=1.06+.23*grain+.18*spur+.14*dunes+1.03*tongue+.86*runout;
    const apron=smooth(radius,pad.flat,Math.max(pad.flat+.32,Math.min(2.5,rim)));
    height=lerp(pad.floor,height,apron)+apron*(1-apron)*texture;
  }
  // A gully swept down the slope at (20, -72), where the stone arch stood until
  // it moved down onto the deep sand (ARCH): it lowers the slope by up to 3.2 m.
  // Local by construction: exactly zero 11 m either side of x = 20 and outside
  // -75 < z < -55, so the pads, landmarks, grottos and formations are untouched.
  if (z > -75 && z < -55) {
    const gx = Math.abs(x - 20);
    if (gx < 11) height -= 3.2 * (1 - THREE.MathUtils.smoothstep(gx, 5, 11)) * THREE.MathUtils.smoothstep(z, -75, -67) * (1 - THREE.MathUtils.smoothstep(z, -63, -55));
  }
  // Lower saddle at the cave entrances, merging with the surrounding ridge.
  if(x>52 && Math.abs(z+53)<48){
    const ripple=.48*grain+.36*dunes;
    const saddle=smooth(x+4*spur,56,78)*(1-smooth(Math.abs(z+53),26,48));
    height=lerp(height,-33+texture*.56,saddle);
    if(Math.abs(z+53)<37){
      const c=caveSection(z);
      const mouth=smooth(Math.abs(z+53),21,37);
      const bed=(1-smooth(Math.abs(x-c.x+mouth*warp*.4),c.width+1,c.width+7+mouth*6))*(1-mouth);
      const banks=THREE.MathUtils.smoothstep(Math.abs(x-c.x),1.8,c.width);
      // Two broken spurs meet the limestone partway up its flanks.
      // They run beyond both mouths, leaving the approach channel open.
      const dx=x-c.x,margin=Math.abs(dx)-c.width;
      const shoulder=margin+1.7*grain+2*spur;
      const shore=THREE.MathUtils.smoothstep(margin,-.35,4.2)*
        (1-THREE.MathUtils.smoothstep(shoulder,3,17+3*ripple))*
        (1-THREE.MathUtils.smoothstep(Math.abs(z+53+3*spur),13,33));
      const crest=8.3+2.3*spur+1.52*Math.sin(.19*z+.18*x)+1.42*Math.cos(.39*z-.12*x)+1.6*ripple;
      height=THREE.MathUtils.lerp(height,c.floor+banks*(.61+ripple)+ripple*.18,bed);
      height=THREE.MathUtils.lerp(height,Math.max(height,c.floor+crest),shore);
    }
  }
  if(z>0||z< -145){
    const d=shoreDistance(x,z);
    if(d<25)height=lerp(shoreDistance(x,z,true),height,smooth(d,0,24+spur));
  }
  return height;
}

// The seabed as it is drawn: a lattice of ~2 m cells (2.6 m in economy) over terrainHeightAt with a 5 cm ripple, two
// triangles a cell. Across a crease (a pad's rim, a terrace edge) the drawn sand runs up to 1.5 m off terrainHeightAt,
// so whatever stands on the sand or lies on it is placed on this. Inside the swim area only (the lattice there is
// uniform); outside it, terrainHeightAt.
// The seabed beyond the old plane (x +-125, z -215..125): a skirt of `cells` cells a side out to these limits.
export const SEABED_SKIRT = { standard: { cells: 6, x: 290, zMin: -420, zMax: 250 }, economy: { cells: 4, x: 290, zMin: -420, zMax: 250 } };
export const SEABED_LATTICE = { standard: { fullX: 128, fullZ: 172, startX: 0, startZ: 0, innerZ: 158 }, economy: { fullX: 96, fullZ: 128, startX: 0, startZ: 0, innerZ: 118 } };
const seabedVertex = (x, z) => terrainHeightAt(x, z) + .05 * Math.sin(x * 1.3 + z * .22);
// The drawn grid never moves. Sample each triangle's original Float64
// corners once, not again for every fish's nose, tail and body at 30–60 Hz.
// Store the four corners per cell so the addition/rounding order is identical
// to the original formula even at boundaries of the economy lattice.
function seabedSampler({ fullX, fullZ, startX, startZ, innerZ }, left, back) {
  const cx = 250 / fullX, cz = 340 / fullZ;
  const minX = startX - left, minZ = startZ - back, maxX = fullX - startX, maxZ = startZ + innerZ;
  const width = maxX - minX, cells = (maxZ - minZ) * width;
  let corners, ready;
  return (x,z) => {
    const fi = (x + 125) / cx, fj = (z + 215) / cz;
    if (!(fi >= minX && fi < maxX && fj >= minZ && fj < maxZ)) return terrainHeightAt(x, z);
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const cell = (j - minZ) * width + i - minX, k = cell * 4;
    if (!corners) { corners = new Float64Array(cells * 4); ready = new Uint8Array(cells); }
    if (!ready[cell]) {
      const x0 = -125 + i * cx, z0 = -215 + j * cz;
      corners[k] = seabedVertex(x0, z0);
      corners[k + 1] = seabedVertex(x0, z0 + cz);
      corners[k + 2] = seabedVertex(x0 + cx, z0);
      corners[k + 3] = seabedVertex(x0 + cx, z0 + cz);
      ready[cell] = 1;
    }
    const a = corners[k], b = corners[k + 1], d = corners[k + 2];
    if (u + v <= 1) return a + u * (d - a) + v * (b - a);
    const c = corners[k + 3];
    return c + (1 - u) * (b - c) + (1 - v) * (d - c);
  };
}
const standardSeabed = seabedSampler(SEABED_LATTICE.standard, 46, 18);
const economySeabed = seabedSampler(SEABED_LATTICE.economy, 34, 14);
export function seabedHeightAt(x, z, economy = false) {
  return (economy ? economySeabed : standardSeabed)(x,z);
}

// Fractions of the haze range at which a layer of the reef stops being drawn.
// Measured by comparing frames with and without it: bulky coral reads furthest,
// grass and polyps are lost in the haze well before the range itself. A layer
// takes the reach of its furthest-reading family.
const STOUT = .9, BULK = .8, LIGHT = .6, FINE = .55;
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(1, 0, 0);
const TAU = Math.PI * 2;

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: .66, ...options });
}

// Store transforms first, then bake the reef into static meshes. Each family
// joins a layer (one material), and the layers are split on a coarse grid of
// reef cells and merged vertex by vertex: a cell in view costs two to four
// draw calls however many families and colonies stand in it. Drawn as one
// instanced mesh per family per cell, the reef was more than half of the
// frame's draw calls, and draw calls, not triangles, bound the frame on a
// laptop CPU. The renderer skips the cells outside the view and cull() drops
// the ones the haze has already swallowed. A family may also name a lighter
// geometry: a cell is baked a second time with those and drawn that way past a
// sixth of the haze range (some 23 m beyond the cell), where a coral is a few
// dozen pixels behind a third of the haze. Collision data always comes from
// the full geometry of the unmerged list. (The swap used to wait for a third
// of the range, which left two thirds of the reef in view at full detail: with
// the frame bound by its vertices, that was the largest single cost.)
const CELL = 31, LOD = .16, BRIEF = .33;
// layer: { material, far, cell, name, sway, mapped, lod }, or null for a family that only collides.
// distant: the lighter geometry, or false for a family too small to draw at that
// range at all. sides: 2 bakes both faces of an open shape (a table coral seen
// from below) so it can share the single-sided material of the solid coral; 'up'
// keeps only the top of a carpet lying on the sand. brief: the lighter geometry
// is itself dropped past a third of the haze range (it is baked at the tail of
// the cell's index, so dropping it is a shorter draw range, not another mesh).
// While `quiet` is set, the layers take nothing: a colony in the arch's passage still makes every draw it always made (so
// every other colony stands exactly where it did) but plants nothing there.
let quiet = false;
function batch(root, geometry, layer, reef, distant = null, sides = 1, brief = false) {
  const entries = [];
  const dummy = new THREE.Object3D();
  return {
    entries,
    add(position, scale, rotation, color) {
      if (quiet) return;
      dummy.position.copy(position);
      dummy.scale.set(...scale);
      if (rotation?.isQuaternion) dummy.quaternion.copy(rotation);
      else dummy.rotation.set(...(rotation || [0, 0, 0]));
      dummy.updateMatrix();
      entries.push({ matrix: dummy.matrix.clone(), color });
    },
    finish(name, collisionKind) {
      if (!entries.length) { geometry.dispose(); distant?.dispose?.(); return; }
      // Collisions read one unsplit, never-drawn copy, so the proxies and
      // their order are the same whatever the cell size.
      if (collisionKind) {
        const source = new THREE.InstancedMesh(geometry, layer?.material ?? new THREE.MeshBasicMaterial(), entries.length);
        source.name = name; source.userData.collisionKind = collisionKind;
        entries.forEach((entry, i) => source.setMatrixAt(i, entry.matrix));
        reef.collisionSources.push(source);
      }
      if (layer) (layer.families ??= []).push({ name, geometry, distant, entries, sides, brief });
    }
  };
}

// Bake one layer of one cell: positions and normals in world space, the
// instance tint multiplied into the vertex colour, bytes where they suffice
// (plain floats when portable, for the viewer's export). The bytes come four
// to a vertex: Direct3D has no three-byte vertex format, and a browser
// drawing through it would convert every buffer on the CPU at first use.
// A generator: it yields every few thousand vertices, so a cell is baked over as many steps as it needs (see reefSteps).
const bakeNormal = new THREE.Matrix3(), bakeTint = new THREE.Color();
function* bakeCell(list, layer, lod, portable) {
  if (lod) list = list.filter(({ family }) => family.distant !== false).sort((a, b) => a.family.brief - b.family.brief);
  let vertices = 0, corners = 0;
  for (const { family } of list) {
    const geometry = lod && family.distant || family.geometry, count = geometry.getAttribute('position').count, faces = family.sides === 2 ? 2 : 1;
    vertices += count * faces; corners += (geometry.index ? geometry.index.count : count) * faces;
  }
  const width = portable ? 3 : 4;
  const position = new Float32Array(vertices * 3), normal = portable ? new Float32Array(vertices * 3) : new Int8Array(vertices * 4), color = portable ? new Float32Array(vertices * 3) : new Uint8Array(vertices * 4).fill(255);
  const unit = portable ? 1 : 127, full = portable ? 1 : 255, snap = portable ? value => value : Math.round;
  const uv = layer.mapped ? new Float32Array(vertices * 2) : null, sway = layer.sway ? new Float32Array(vertices * 4) : null;
  const index = vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  let v = 0, k = 0, steady = -1, paused = 0;
  for (const { family, entry } of list) {
    if (v - paused > 600) { paused = v; yield; }
    if (lod && family.brief && steady < 0) steady = k;
    const geometry = lod && family.distant || family.geometry, e = entry.matrix.elements, m = bakeNormal.getNormalMatrix(entry.matrix).elements;
    const p = geometry.getAttribute('position').array, n = geometry.getAttribute('normal').array, c = geometry.getAttribute('color')?.array, t = geometry.getAttribute('uv')?.array;
    const count = p.length / 3, phase = e[12] * .4 + e[14] * .19;
    bakeTint.set(entry.color || '#ffffff');
    for (let i = 0; i < count; i++) {
      const a = i * 3, o = (v + i) * 3, w = (v + i) * width, x = p[a], y = p[a + 1], z = p[a + 2];
      position[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; position[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; position[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = m[0] * n[a] + m[3] * n[a + 1] + m[6] * n[a + 2], ny = m[1] * n[a] + m[4] * n[a + 1] + m[7] * n[a + 2], nz = m[2] * n[a] + m[5] * n[a + 1] + m[8] * n[a + 2];
      const scale = unit / (Math.hypot(nx, ny, nz) || 1);
      normal[w] = snap(nx * scale); normal[w + 1] = snap(ny * scale); normal[w + 2] = snap(nz * scale);
      color[w] = snap(full * bakeTint.r * (c ? c[a] : 1)); color[w + 1] = snap(full * bakeTint.g * (c ? c[a + 1] : 1)); color[w + 2] = snap(full * bakeTint.b * (c ? c[a + 2] : 1));
      if (uv) { uv[(v + i) * 2] = t[i * 2]; uv[(v + i) * 2 + 1] = t[i * 2 + 1]; }
      // The sway of swayMaterial(), which bent the blade along its own x axis before it was placed.
      if (sway) { const s = (v + i) * 4, reach = y * .035; sway[s] = e[0] * reach; sway[s + 1] = e[1] * reach; sway[s + 2] = e[2] * reach; sway[s + 3] = phase + y * 2; }
    }
    const source = geometry.index?.array, corner = i => v + (source ? source[i] : i), total = source ? source.length : count;
    // A carpet shows whichever face looks up: wind it that way (its turn about the vertical never flips it).
    let lift = 0;
    if (family.sides === 'up') for (let i = 0; i < total; i += 3) {
      const a = corner(i) * 3, b = corner(i + 1) * 3, c = corner(i + 2) * 3;
      lift += (position[b + 2] - position[a + 2]) * (position[c] - position[a]) - (position[b] - position[a]) * (position[c + 2] - position[a + 2]);
    }
    const flip = lift < 0;
    if (flip) for (let i = v * width; i < (v + count) * width; i++) normal[i] = -normal[i];
    // The triangles a disc folds onto its own centre have no area: they are left out.
    const same = (a, b) => position[a * 3] === position[b * 3] && position[a * 3 + 1] === position[b * 3 + 1] && position[a * 3 + 2] === position[b * 3 + 2], first = k;
    for (let i = 0; i < total; i += 3) {
      const a = corner(i), b = corner(flip ? i + 2 : i + 1), c = corner(flip ? i + 1 : i + 2);
      if (same(a, b) || same(b, c) || same(a, c)) continue;
      index[k++] = a; index[k++] = b; index[k++] = c;
    }
    if (family.sides === 2) {
      // The back of the shape: the same vertices again, facing the other way.
      position.copyWithin((v + count) * 3, v * 3, (v + count) * 3); color.copyWithin((v + count) * width, v * width, (v + count) * width);
      for (let i = v * width; i < (v + count) * width; i++) normal[i + count * width] = -normal[i];
      for (let i = first, last = k; i < last; i += 3) { index[k++] = index[i] + count; index[k++] = index[i + 2] + count; index[k++] = index[i + 1] + count; }
      v += count;
    }
    v += count;
  }
  yield;
  const baked = new THREE.BufferGeometry();
  baked.setAttribute('position', new THREE.BufferAttribute(position, 3));
  baked.setAttribute('normal', new THREE.BufferAttribute(normal, width, !portable));
  baked.setAttribute('color', new THREE.BufferAttribute(color, width, !portable));
  if (uv) baked.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (sway) baked.setAttribute('aSway', new THREE.BufferAttribute(sway, 4));
  baked.setIndex(new THREE.BufferAttribute(k < index.length ? index.slice(0, k) : index, 1));
  baked.computeBoundingSphere();
  if (sway) baked.boundingSphere.radius += .3;
  // [corners without the brief families, all corners]
  baked.userData.corners = [steady < 0 ? k : steady, k];
  return baked;
}
function* bakeLayers(root, layers, reef, keepArrays) {
  // The page never reads these buffers again once the GPU has them; the orbit viewer exports them, so it keeps its copy.
  const release = function () { this.array = null; };
  for (const layer of layers) {
    const cells = new Map(), lighter = layer.families?.some(family => family.distant !== null);
    yield;
    for (const family of layer.families || []) for (const entry of family.entries) {
      const key = Math.floor(entry.matrix.elements[12] / layer.cell) * 1000 + Math.floor(entry.matrix.elements[14] / layer.cell);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push({ family, entry });
    }
    for (const list of cells.values()) {
      yield;
      const near = yield* bakeCell(list, layer, false, keepArrays);
      if (lighter) yield;
      const distant = lighter ? yield* bakeCell(list, layer, true, keepArrays) : null;
      if (distant) distant.boundingSphere.copy(near.boundingSphere);
      if (!keepArrays) for (const geometry of [near, distant]) if (geometry) { for (const attribute of Object.values(geometry.attributes)) attribute.onUploadCallback = release; geometry.index.onUploadCallback = release; }
      const mesh = new THREE.Mesh(near, layer.lit && nearLookGlow(near.boundingSphere.center, near.boundingSphere.radius) ? layer.lit : layer.material); mesh.name = layer.name;
      root.add(mesh); reef.cells.push({ mesh, far: layer.far, lod: layer.lod ?? LOD, near, distant, corners: distant ? distant.userData.corners : null });
    }
    // Triangles per family, near and distant: where the reef's vertex budget goes (read by the performance checks).
    const size = geometry => geometry ? (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3 : 0;
    for (const family of layer.families || []) {
      const faces = family.sides === 2 ? 2 : 1;
      (reef.families ??= {})[family.name] = { layer: layer.name, count: family.entries.length, near: size(family.geometry) * faces * family.entries.length, distant: family.distant === false ? 0 : size(family.distant || family.geometry) * faces * family.entries.length };
      family.geometry.dispose(); family.distant?.dispose?.();
    }
    layer.families = null;
  }
}

function segment(target, start, end, radius, color) {
  const direction = new THREE.Vector3().subVectors(end, start);
  target.add(new THREE.Vector3().addVectors(start, end).multiplyScalar(.5),
    [radius, direction.length(), radius], new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize()), color);
}

function plateGeometry(economy = false, carpet = false, low = false) {
  const positions = [], indices = [], colors = [];
  // A carpet is flattened to under 3 cm, so a single ring draws the same disc.
  const rings = carpet ? 1 : low ? 3 : 4, sides = carpet ? 10 : low ? 14 : economy ? 18 : 24;
  for (let r = 0; r <= rings; r++) {
    // A narrow growing rim catches light over the shadowed inner folds.
    const radius = !carpet && r === rings - 1 ? .94 : r / rings;
    for (let i = 0; i <= sides; i++) {
      const angle = i / sides * TAU;
      const ripple = 1 + .08 * Math.sin(angle * 7) + .042 * Math.cos(angle * 13);
      const shade = carpet ? 1 : r === rings ? 1 : .33 + .25 * radius + .11 * Math.sin(angle * 8) * radius;
      colors.push(shade, shade, shade);
      positions.push(Math.cos(angle) * radius * ripple,
        .15 * radius * radius + .025 * Math.sin(angle * 9) * radius ** 3,
        Math.sin(angle) * radius * ripple);
      if (r < rings && i < sides) {
        const a = r * (sides + 1) + i, b = a + sides + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function fanGeometry() {
  // A gently cupped half disc. The lattice itself is painted once into a
  // cut-out texture, so a fan costs a few dozen triangles instead of 1,500.
  const positions = [], uvs = [], indices = [], rings = 3, spokes = 8;
  for (let r = 0; r <= rings; r++) for (let i = 0; i <= spokes; i++) {
    const radius = r / rings, angle = -.5 * Math.PI + i / spokes * Math.PI;
    positions.push(Math.sin(angle) * radius, .16 + Math.cos(angle) * radius, .07 * Math.sin(angle * 3) * radius * radius);
    uvs.push(.5 + Math.sin(angle) * radius * .5, Math.cos(angle) * radius);
    if (r < rings && i < spokes) { const a = r * (spokes + 1) + i, b = a + spokes + 1; indices.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function fanTexture() {
  const size = 256, canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'); ctx.strokeStyle = '#fff'; ctx.lineCap = 'round';
  const at = (angle, radius) => [size / 2 + Math.sin(angle) * radius * size * .5, size - Math.cos(angle) * radius * size];
  const ribs = 19;
  for (let rib = 0; rib < ribs; rib++) {
    const angle = -1.45 + rib / (ribs - 1) * 2.9;
    ctx.beginPath(); ctx.moveTo(...at(angle * .2, 0));
    for (let step = 1; step <= 12; step++) { const t = step / 12; ctx.lineTo(...at(angle + Math.sin(t * 7 + rib) * .035, t * .97)); }
    ctx.lineWidth = 5.5; ctx.stroke();
    // Tapered branchlets split at alternating heights, breaking up the mesh of the fan.
    for (let j = 0; j < 6; j++) {
      const t = .24 + j * .108 + .035 * Math.sin(rib * 9 + j);
      const spread = (j % 2 ? .076 : -.081) * (1 + .24 * Math.cos(rib + j));
      ctx.beginPath();
      ctx.moveTo(...at(angle + Math.sin(t * 7 + rib) * .035, t));
      ctx.quadraticCurveTo(...at(angle + spread, t + .06), ...at(angle + spread * .78, t + .17));
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    // Each rib forks once toward its neighbour to fill the outer rim.
    ctx.beginPath(); ctx.moveTo(...at(angle, .5)); ctx.quadraticCurveTo(...at(angle + .07, .72), ...at(angle + .1, .95)); ctx.lineWidth = 4; ctx.stroke();
  }
  ctx.lineWidth = 3.2;
  for (let row = 1; row <= 9; row++) {
    const radius = row / 9.6;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) { const angle = -1.45 + i / 40 * 2.9, point = at(angle, radius + Math.sin(i * 1.7 + row) * .012); i ? ctx.lineTo(...point) : ctx.moveTo(...point); }
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

function bladeGeometry(steps = 4) {
  const positions = [], indices = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, width = .065 * (1 - t) + .008;
    const bend = .3 * t * t;
    positions.push(bend - width, t, .07 * Math.sin(t * Math.PI), bend + width, t, .07 * Math.sin(t * Math.PI));
    if (i < steps) { const a = i * 2; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function brainGeometry(economy, low = false) {
  const geometry = new THREE.SphereGeometry(1, low ? 12 : economy ? 14 : 18, low ? 7 : economy ? 8 : 11);
  const p = geometry.getAttribute('position'), colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const theta = Math.atan2(z, x), latitude = Math.asin(THREE.MathUtils.clamp(y, -1, 1));
    const ridge = Math.sin(theta * 11 + Math.sin(latitude * 5) * 2.8) * Math.cos(latitude * 9 + theta * .8);
    const radius = 1 + ridge * .075;
    p.setXYZ(i, x * radius, y * radius, z * radius);
    const shade = .68 + .32 * THREE.MathUtils.smoothstep(ridge, -.65, .4);
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals(); return geometry;
}

// Keep both lips in phase and darken the inside of the sponge.
function spongeSurface(profile, segments, lip) {
  const geometry = new THREE.LatheGeometry(profile, segments);
  const p = geometry.attributes.position, colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const flute = Math.sin(5 * a + y * .8);
    const r = 1 + .083 * Math.cos(3 * a - y) + .047 * flute;
    p.setXYZ(i, x * r + .09 * y * y, y * (1 + .067 * Math.sin(2 * a) + .036 * Math.cos(3 * a)), z * r);
    const inner = i % profile.length > lip;
    const shade = inner ? .16 + .66 * (y / profile[lip].y) ** 3 : .56 + .32 * y + .055 * flute;
    colors.push(shade, shade * .97, shade * .93);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const n = geometry.attributes.normal;
  for (let i = 0; i < profile.length; i++) {
    const j = i + segments * profile.length;
    const avg = new THREE.Vector3().fromBufferAttribute(n,i).add(new THREE.Vector3().fromBufferAttribute(n,j)).normalize();
    n.setXYZ(i,avg.x,avg.y,avg.z);
    n.setXYZ(j,avg.x,avg.y,avg.z);
  }
  return geometry;
}

function spongeGeometry(economy, low = false) {
  return spongeSurface([
    new THREE.Vector2(.18, 0), new THREE.Vector2(.29, .55),
    new THREE.Vector2(.34, 1), new THREE.Vector2(.23, 1.01),
    new THREE.Vector2(.18, .76), new THREE.Vector2(.12, .18)
  ], low ? 6 : economy ? 8 : 12, 3);
}

function barrelGeometry(economy, low = false) {
  // One continuous lathe profile forms a broad hollow barrel with a visible
  // rolled rim; the opening stays readable from the swimming camera.
  const profile = [
    new THREE.Vector2(.52, 0), new THREE.Vector2(.62, .08),
    new THREE.Vector2(.82, .3), new THREE.Vector2(.96, .78),
    new THREE.Vector2(.94, 1.12), new THREE.Vector2(.86, 1.2),
    new THREE.Vector2(.68, 1.18), new THREE.Vector2(.64, .98),
    new THREE.Vector2(.58, .53), new THREE.Vector2(.42, .16),
    new THREE.Vector2(.34, 0)
  ];
  return spongeSurface(profile, low ? 9 : economy ? 12 : 18, 6);
}

// Project the footprints of grounded reef colonies once, without a shadow pass per frame.
function sandContacts(batches, size) {
  const data = new Uint8Array(size * size);
  const scale = size / 240;
  for (const batch of batches) for (const { matrix } of batch.entries) {
    const e = matrix.elements, x = e[12], z = e[14];
    const radius = Math.hypot(e[0], e[2], e[8], e[10]) * 1.15;
    if (radius < .15 || e[13] - terrainHeightAt(x, z) > radius + .4) continue;
    const cx = (x + 120) * scale - .5, cy = (z + 155) * scale - .5;
    const r = Math.max(1.5, radius * scale);
    for (let j = Math.max(0, Math.ceil(cy - r)); j <= Math.min(size - 1, cy + r); j++) {
      for (let i = Math.max(0, Math.ceil(cx - r)); i <= Math.min(size - 1, cx + r); i++) {
        const falloff = Math.max(0, 1 - ((i - cx) ** 2 + (j - cy) ** 2) / (r * r));
        const k = j * size + i;
        data[k] = Math.max(data[k], 255 * falloff * falloff);
      }
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function boulderGeometry(economy, low = false) {
  const geometry = new THREE.IcosahedronGeometry(1, low || economy ? 1 : 2);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const ripple = 1 + .055 * Math.sin(x * 5.2 + z * 3.1) * Math.cos(y * 4.4 - z * 2.7);
    positions.setXYZ(i, x * ripple, y * ripple, z * ripple);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Faceted limestone: displacement is a function of position, so the separate
// triangles of the icosahedron stay joined while their faces catch the light.
function chiselledRock(detail) {
  const geometry = new THREE.IcosahedronGeometry(1, detail), p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const bump = 1 + .15 * Math.sin(x * 3.7 + y * 2.1) * Math.cos(z * 3.3 - y * 1.7) + .07 * Math.sin(z * 6.9 + x * 5.3) + .05 * Math.cos(y * 8.1 - x * 2.9);
    p.setXYZ(i, x * bump, y * bump, z * bump);
  }
  geometry.computeVertexNormals();
  // Keep chipped ridges while softening the facets. Pale mineral faces
  // catch light above a darker, algae-stained foot.
  const colors=[],n=geometry.getAttribute('normal'),normal=new THREE.Vector3(),radial=normal.clone();
  for(let i=0;i<p.count;i++){
    const {x,y,z}=radial.fromBufferAttribute(p,i).normalize();
    const crust=.5+.5*Math.sin(6*x+3*y)*Math.cos(5*z-8*y);
    const value=.64+.21*y+.37*crust;
    colors.push(value*(.88+.31*crust),value,value*(1.06-.26*crust));
    normal.fromBufferAttribute(n,i).lerp(radial,.61).normalize();
    n.setXYZ(i,normal.x,normal.y,normal.z);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return geometry;
}

// A weathered stone arch: an uneven half ring whose thickness swells at the
// feet and thins over the crown, replacing the former smooth torus.
function rockArchGeometry(economy) {
  const geometry = new THREE.TorusGeometry(1, .2, economy ? 6 : 7, economy ? 14 : 20, Math.PI).toNonIndexed(), p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), angle = Math.atan2(y, x), radial = Math.hypot(x, y);
    const swell = 1 + .55 * Math.pow(Math.abs(Math.cos(angle)), 3) + .28 * Math.sin(angle * 5.0 + 1.3) * Math.sin(angle * 2.0);
    const lump = .05 * Math.sin(angle * 11 + z * 9) + .04 * Math.cos(angle * 17 - z * 6);
    const r = 1 + (radial - 1) * swell + lump;
    p.setXYZ(i, Math.cos(angle) * r, Math.sin(angle) * r + .04 * Math.sin(angle * 7), z * swell + .06 * Math.sin(angle * 6.0));
  }
  geometry.computeVertexNormals();
  return geometry;
}

// aSway = (world-space reach of the vertex, phase), baked per vertex by bakeCell().
function swayMaterial(color, time) {
  const mat = material(color, { side: THREE.DoubleSide, vertexColors: true });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uReefTime = time;
    shader.vertexShader = `uniform float uReefTime;\nattribute vec4 aSway;\n${shader.vertexShader}`.replace('#include <begin_vertex>',
      `#include <begin_vertex>\ntransformed += aSway.xyz * sin(uReefTime * .65 + aSway.w);`);
  };
  mat.customProgramCacheKey = () => 'reef-gentle-sway-v2';
  return mat;
}

// The reef is built in steps: reefSteps() pauses (yields) every few milliseconds of work, so the page can build it
// between frames; createReef() runs the same steps straight through. Either way the reef is the same.
export function createReef(options) { const steps = reefSteps(options); let step; while (!(step = steps.next()).done); return step.value; }
export function* reefSteps({ economy = false } = {}) {
  const root = new THREE.Group(); root.name = 'Living reef garden';
  const random = seededRandom(371);
  const swayTime = { value: 0 };
  const surfaceLight={value:1};root.userData.surfaceLight=surfaceLight;
  const parts = { cells: [], collisionSources: [] };
  const coralPalette = ['#ff7752', '#f29358', '#e35a87', '#9a78cc', '#47cfbc', '#ffad62'];
  // Shared layers. Under the shared look these families shade alike (it lights
  // matte surfaces without a specular term, and the faceted rock carries its
  // face normals in its vertices), so one material per layer loses nothing.
  // Each layer has a twin material, `lit`, for the few cells within reach of the polyp glows (see ocean-look.js):
  // the rest of the reef does not run them. The twins take the look here, with the defaults the page gives the reef.
  yield;
  const fanMap = fanTexture(), polypMaterial = lit => stylize(material('#90e6d7', { emissive: '#54dbc3', emissiveIntensity: .25, roughness: .45, vertexColors: true }), { toon: 0, caustics: 0, glow: lit });
  const glowMats = [polypMaterial(false), polypMaterial(true)];
  const twin = make => ({ material: make(), lit: stylize(make(), { glow: true, coral: true }) });
  const layers = {
    solid: { name: 'Reef rock and coral', ...twin(() => material('#ffffff', { vertexColors: true })), far: STOUT, cell: CELL },
    // A table is an open sheet. A two-sided shader flips the normal on
    // the underside; baking reversed vertices submitted both faces twice.
    plates: { name: 'Reef table coral sheets', ...twin(() => material('#ffffff', { vertexColors: true, side: THREE.DoubleSide })), far: STOUT, cell: CELL },
    sway: { name: 'Reef grass, whips and tentacles', ...twin(() => swayMaterial('#ffffff', swayTime)), far: LIGHT, cell: CELL, sway: true },
    fans: { name: 'Lacy branching sea fans', ...twin(() => material('#ffffff', { vertexColors: true, side: THREE.DoubleSide, map: fanMap, alphaTest: .45 })), far: BULK, cell: CELL * 2, mapped: true },
    glow: { name: 'Bioluminescent reef polyps', material: glowMats[0], lit: glowMats[1], far: FINE, cell: CELL }
  };
  yield;
  const rocks = batch(root, chiselledRock(economy?1:2), layers.solid, parts);
  const branches = batch(root, new THREE.CylinderGeometry(.68, 1, 1, 5), layers.solid, parts, new THREE.CylinderGeometry(.68, 1, 1, 3));
  // Tips are a few centimetres across: five sides read the same as six, in the
  // lighter cell they are eight triangles each, and past a third of the haze
  // range, where one is under a pixel, they are left out. (The glowing polyps
  // keep theirs: four-sided, a polyp reads as a crystal and its glow shrinks
  // with it. Whips and tentacles keep four sides up close and only lose rings
  // along their length.)
  const tips = batch(root, new THREE.SphereGeometry(1, 5, 3), layers.solid, parts, new THREE.SphereGeometry(1, 4, 2), 1, true);
  const plates = batch(root, plateGeometry(economy), layers.plates, parts, plateGeometry(economy, false, true));
  const carpets = batch(root, plateGeometry(true,true), layers.solid, parts, null, 'up');
  // Rubble and shells strewn over the sand: a few centimetres to a hand across, no collision, dropped beyond the near cells.
  const rubble = batch(root, new THREE.OctahedronGeometry(1, 0), layers.solid, parts, false, 1, true);
  const fans = batch(root, fanGeometry(), layers.fans, parts);
  const colonyProxies = batch(root, new THREE.SphereGeometry(1, 8, 6), null, parts);
  const grass = batch(root, bladeGeometry(), layers.sway, parts, bladeGeometry(2));
  // Brain and barrel corals keep their grooves and rims up close; in a lighter cell they take a third fewer segments (their grooves are painted in the vertex colours too).
  yield;
  const brains = batch(root, brainGeometry(economy), layers.solid, parts, brainGeometry(economy, true));
  // Sponges and barrels are lathed cups, outer wall and inner wall both facing the eye: one side is the whole shape.
  const sponges = batch(root, spongeGeometry(economy), layers.solid, parts, spongeGeometry(economy, true));
  const whipCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(.12, .7, .04), new THREE.Vector3(-.16, 1.4, .08), new THREE.Vector3(.26, 2, 0)]);
  const whips = batch(root, new THREE.TubeGeometry(whipCurve, economy ? 7 : 8, .035, 4, false), layers.sway, parts, new THREE.TubeGeometry(whipCurve, 4, .035, 3, false));
  const glow = batch(root, new THREE.SphereGeometry(1, 5, 4), layers.glow, parts, new THREE.SphereGeometry(1, 5, 3));
  const tentacleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(.07, .24, 0),
    new THREE.Vector3(-.04, .48, .04), new THREE.Vector3(.10, .7, .07)
  ]);
  const tentacles = batch(root, new THREE.TubeGeometry(tentacleCurve, 5, .035, 4, false), layers.sway, parts, new THREE.TubeGeometry(tentacleCurve, 2, .035, 3, false));
  yield;
  const domes = batch(root, new THREE.SphereGeometry(1, 10, 6), layers.solid, parts, new THREE.SphereGeometry(1, 6, 4));
  const barrels = batch(root, barrelGeometry(economy), layers.solid, parts, barrelGeometry(economy, true));
  const boulders = batch(root, boulderGeometry(economy), layers.solid, parts, economy ? null : boulderGeometry(economy, true));
  const clusters = [
    [-8, -5, 1.05], [9, -9, 1.25], [-13, -14, 1.5], [16, -18, 1.5],
    [-5, -8, .9], [6, -8, 1.1], [8, -15, 1.35], [5, -20, 1.2],
    [-7, -23, 1.35], [10, -28, 1.4], [-17, -30, 1.6], [17, -35, 1.8],
    [-10, -40, 1.9], [7, -45, 1.7], [-21, -48, 2], [22, -52, 1.8],
    [-13, -61, 2.3], [12, -64, 2.4], [-28, -69, 2.7], [28, -76, 2.8],
    [-28, 2, 2], [26, 5, 2.1], [-35, -23, 2.2], [34, -35, 2.3],
    [-37, -49, 2.2], [39, -59, 2.7], [-16, 22, 1.8], [16, 23, 1.9],
    [-3, -78, 2.7], [23, -89, 2.5], [-34, -87, 2.8], [48, -16, 2.8],
    [-49, -15, 2.9], [48, -79, 3.3], [-48, -83, 3.2], [3, -103, 3.1]
  ];
  // The gully cut down the slope at (20, -72) (terrainHeightAt) is kept clear of reef from its foot to its lip.
  const gullyX = 20, gullyZ = -72, gullyExitZ = -59;
  // The arch stands on the deep sand below the gully, its passage running east to west: from its east mouth the lantern
  // garden and the nautilus on its ledge are framed in it (ARCH). Its passage, and the sight line through it to the foot of
  // the nautilus's ledge, are kept clear of reef.
  const { x: archX, z: archZ } = ARCH, archWest = -6, archEast = ARCH.x + 14;
  const grottoSites=[[-35,-30,4.5,3.5],[36,-48,5,5],[-33,-73,5.5,5.5],[39,-91,4.5,4],[7,18,4,3]];
  // Broad reef beds consist of overlapping small colonies. Keeping their
  // individual height restrained avoids turning the seabed into giant blobs.
  const coverageRandom = seededRandom(1482);
  for (let row = 0; row < 10; row++) {
    const z = 25 - row * 14;
    for (let column = 0; column < 9; column++) {
      if (economy && (row + column) % 4 === 0) continue;
      const x = -52 + column * 13 + (row % 2 ? 3 : -2);
      clusters.push([x + (coverageRandom() - .5) * 3,
        z + (coverageRandom() - .5) * 3, 1.25 + coverageRandom() * .8]);
    }
  }
  const routePoints = [[0, 0], [-12, -15], [18, -39], [-18, -82]];
  function routeDistance(x, z) {
    let closest = Infinity;
    for (let i = 1; i < routePoints.length; i++) {
      const [ax, az] = routePoints[i - 1], [bx, bz] = routePoints[i];
      const dx = bx - ax, dz = bz - az;
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      closest = Math.min(closest, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return closest;
  }
  let colonyCount = 0, groundCoverPatches = 0, meadowTufts = 0;

  // The colonies' rocks so far as ellipsoids, and the ground a coral grows from: the sand, or a rock where one stands.
  // (Set down on the sand alone, corals were left inside the rocks.)
  const stones = [], planted = [];
  // Keep individual shoots back from the descent line's anchor and the two
  // rock piers. Offsets, tilt and the search for footing can take them past
  // their parent colony's margin. Do this after the seeded draws.
  const clearOfSites = (x, z, r) => Math.hypot(x - DESCENT_LINE.x, z - DESCENT_LINE.z) > 1.8 + r
    && (Math.abs(x - archX) > 4.8 + r || Math.abs(Math.abs(z - archZ) - 5.8) > 1.6 + r);
  // A rock's top over x,z: where the vertical line meets its (turned and tilted) ellipsoid, a little inside it.
  const stoneTop = (stone, x, z) => {
    const a = new THREE.Vector3(x - stone.x, 0, z - stone.z).applyQuaternion(stone.inverse), b = new THREE.Vector3(0, 1, 0).applyQuaternion(stone.inverse);
    const r = [stone.rx * .9, stone.ry * .9, stone.rz * .9], qa = b.x * b.x / r[0] ** 2 + b.y * b.y / r[1] ** 2 + b.z * b.z / r[2] ** 2;
    const qb = 2 * (a.x * b.x / r[0] ** 2 + a.y * b.y / r[1] ** 2 + a.z * b.z / r[2] ** 2), qc = a.x * a.x / r[0] ** 2 + a.y * a.y / r[1] ** 2 + a.z * a.z / r[2] ** 2 - 1;
    const disc = qb * qb - 4 * qa * qc;
    return disc < 0 ? -Infinity : stone.y + (-qb + Math.sqrt(disc)) / (2 * qa);
  };
  const ground = (x, z) => {
    let top = seabedHeightAt(x, z, economy);
    for (const stone of stones) if (Math.abs(x - stone.x) < stone.reach && Math.abs(z - stone.z) < stone.reach) top = Math.max(top, stoneTop(stone, x, z));
    return top;
  };
  // Beside a rock, a coral moves out from it until its spread (reach) is clear of it (branches grew into rock flanks).
  const clearOfRocks = (x, z, reach) => {
    for (let step = 0; step < 8; step++) {
      const base = ground(x, z), rock = stones.find(stone => Math.abs(x - stone.x) < stone.reach + reach && Math.abs(z - stone.z) < stone.reach + reach && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([u, v]) => stoneTop(stone, x + u * reach, z + v * reach) > base + .3));
      if (!rock) break;
      const away = Math.hypot(x - rock.x, z - rock.z) || 1; x += (x - rock.x) / away * .5; z += (z - rock.z) / away * .5;
    }
    return { x, z };
  };
  const footing = (x, z) => {
    const steep = (px, pz) => Math.hypot(seabedHeightAt(px + .5, pz, economy) - seabedHeightAt(px - .5, pz, economy), seabedHeightAt(px, pz + .5, economy) - seabedHeightAt(px, pz - .5, economy)) > .8;
    if (!steep(x, z)) return { x, z };
    for (let d = .5; d <= 6; d += .5) for (let k = 0; k < 8; k++) { const px = x + Math.cos(k * Math.PI / 4) * d, pz = z + Math.sin(k * Math.PI / 4) * d; if (!steep(px, pz)) return { x: px, z: pz }; }
    return { x, z };
  };
  function staghorn(origin, scale, color) {
    const base = origin.clone();
    const crown = base.clone().add(new THREE.Vector3(.06, scale * .7, .03));
    segment(branches, base, crown, scale * .11, color);
    const arms = economy ? 4 : 5;
    for (let n = 0; n < arms; n++) {
      const angle = n / arms * TAU + random() * .25;
      const join = base.clone().lerp(crown, .32 + random() * .55);
      const end = join.clone().add(new THREE.Vector3(Math.cos(angle) * scale * (.4 + random() * .3), scale * (.35 + random() * .42), Math.sin(angle) * scale * (.4 + random() * .3)));
      segment(branches, join, end, scale * .061, color);
      const twigs = 2;
      for (let k = 0; k < twigs; k++) {
        const fork = join.clone().lerp(end, .42 + k * .19);
        const spread = angle + (k ? -.86 : .73) + .19 * Math.sin(n * 3);
        const tip = fork.clone().add(new THREE.Vector3(Math.cos(spread) * scale * .22, scale * (.23 + random() * .24), Math.sin(spread) * scale * .22));
        segment(branches, fork, tip, scale * .036, color);
        tips.add(tip, [scale * .033, scale * .06, scale * .033], null, '#f3d5bd');
      }
      tips.add(end, [scale * .05, scale * .07, scale * .05], null, '#eed8c3');
    }
  }

  function seaFan(origin, scale, color, angle = random() * Math.PI) {
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(.07, angle, -.12 + random() * .24));
    fans.add(origin, [scale, scale * 1.25, scale], rotation, color);
  }

  for (const [index, [cx, cz, size]] of clusters.entries()) {
    yield;
    quiet = false;
    if (Math.hypot(cx, cz) < 6 + size * 3.5 || routeDistance(cx, cz) < 3.2 + size * 3.5) continue;
    if (LANDMARKS.some(({ position: [x, , z] }) => Math.hypot(cx - x, cz - z) < 6 + size * 4.2)) continue;
    // Keep the entire arch corridor and ascent shaft free of rendered reef
    // and colony proxies. Measure to the horizontal route segment and include
    // the full opening width plus the colony's largest outcrop reach.
    const routeZ = THREE.MathUtils.clamp(cz, Math.min(gullyZ, gullyExitZ), Math.max(gullyZ, gullyExitZ));
    if (Math.hypot(cx - gullyX, cz - routeZ) < 6.5 + size * 3.5) continue;
    if(grottoSites.some(([x,z,radius,length])=>Math.abs(cx-x)<radius+size*2&&Math.abs(cz-z)<length+3+size*2))continue;
    // The arch's passage and the sight line through it to the nautilus's ledge stay clear, quietly (see `quiet`).
    quiet = Math.hypot(cx - THREE.MathUtils.clamp(cx, archWest, archEast), cz - archZ) < 6.5 + size * 3.5;
    if (!quiet) colonyCount++;
    const deep = terrainHeightAt(cx, cz) < -28;
    const floor = terrainHeightAt(cx, cz);
    // One hidden rounded-volume proxy per colony blocks its main body while
    // leaving individual branches and tips free of collision clutter.
    colonyProxies.add(new THREE.Vector3(cx, floor + size * .88, cz),
      [size * 1.3, size * .92, size * 1.3], [0, random() * TAU, 0]);
    const rockCount = economy ? 3 : 5;
    for (let r = 0; r < rockCount; r++) {
      const angle = random() * TAU, distance = random() * size * 1.9;
      const s = size * (.55 + random() * .85);
      let x = cx + Math.cos(angle) * distance, z = cz + Math.sin(angle) * distance;
      if(grottoSites.some(([ax,az,,length])=>Math.abs(x-ax)<3.5+s*2&&Math.abs(z-az)<length+2+s*2))continue;
      // (The same draws from random(), in the same order, as when they were written in the call.)
      let y = terrainHeightAt(x, z) + s * .24;
      const height = s * (.45 + random() * .25), rotation = [random() * .3, random() * TAU, random() * .3];
      const stone = { x, y, z, rx: s * 1.25, ry: height, rz: s, reach: s * 1.6, inverse: new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)).invert() };
      // Nor over a coral a neighbouring colony has already planted (it would be buried in the rock): the rock moves out
      // from that coral, up to 4 m, keeping its own height above the sand where it comes to rest.
      const buries = () => planted.find(p => Math.abs(p.x - stone.x) < stone.reach + p.reach && Math.abs(p.z - stone.z) < stone.reach + p.reach && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([u, v]) => stoneTop(stone, p.x + u * p.reach, p.z + v * p.reach) > p.y + .3));
      for (let step = 0, coral; step < 8 && (coral = buries()); step++) {
        const away = Math.hypot(stone.x - coral.x, stone.z - coral.z) || 1;
        stone.x += (stone.x - coral.x) / away * .5; stone.z += (stone.z - coral.z) / away * .5; stone.y = terrainHeightAt(stone.x, stone.z) + s * .24;
      }
      if (buries() || grottoSites.some(([ax,az,,length])=>Math.abs(stone.x-ax)<3.5+s*2&&Math.abs(stone.z-az)<length+2+s*2)) continue;
      x = stone.x; z = stone.z; y = stone.y;
      rocks.add(new THREE.Vector3(x, y, z), [s * 1.25, height, s], rotation, r % 3 ? '#7688a2' : '#99a9ba');
      stones.push(stone);
    }
    const plants = deep ? (economy ? 6 : 9) : (economy ? 8 : 12);
    for (let p = 0; p < plants; p++) {
      const a = p / plants * TAU + random() * .4;
      const radius = size * (.35 + random() * 1.8);
      let x = cx + Math.cos(a) * radius, z = cz + Math.sin(a) * radius;
      // Corals need a footing: one that falls on a face steeper than 40° (a pad's rim) moves to the nearest ground
      // that is not, within 6 m (the drop-off can extend past 4 m). No draw from random(), so nothing else moves.
      ({ x, z } = footing(x, z));
      // (The draws from random() in the order they always came.)
      const sink = random() * .1, plantScale = size * (.5 + random() * .55), reach = plantScale * .8;
      ({ x, z } = clearOfRocks(x, z, reach)); ({ x, z } = footing(x, z));
      // Rooted in the sand as drawn (or on a rock), a little into it (it used to stand 0.35-0.63 m up, so trunks, fans,
      // whips and sponges hung in the water).
      const origin = new THREE.Vector3(x, ground(x, z) - .06 - sink, z);
      planted.push({ x, y: origin.y, z, reach });
      const color = coralPalette[(index + p) % coralPalette.length];
      const type = (p + index) % 8;
      if (type === 0) staghorn(origin, plantScale, color);
      else if (type === 1) {
        for (let tier = 0; tier < 3; tier++) {
          // The tiers stand on stalks rising from the sand (the lowest a short one) rather than hanging over it.
          const point = origin.clone().add(new THREE.Vector3((tier - 1) * plantScale * .15, (.2 + tier * .23) * plantScale, 0));
          const diameter = plantScale * (.95 - tier * .18);
          plates.add(point, [diameter, plantScale * .55, diameter * .8], [.08, random() * TAU, -.12], color);
          segment(branches, origin, point.clone().add(new THREE.Vector3(0, .08, 0)), plantScale * .075, '#b2937f');
        }
      } else if (type === 2) {
        // A fan is a half disc standing on its diameter, as wide as it is tall, whose foot starts 0.16 of its size up:
        // set it down so that foot meets the sand, and on a slope reaches the lower side.
        // Its foot runs along its own facing (the angle, drawn here as seaFan would draw it): set down so the lower end
        // of the foot meets the ground, sand or rock.
        // Where the foot would straddle a drop (a rim), it moves to the nearest spot within 4 m where it does not.
        const size = plantScale * .88, angle = random() * Math.PI, ux = Math.cos(angle) * size * .9, uz = -Math.sin(angle) * size * .9;
        const drop = (px, pz) => Math.abs(ground(px + ux, pz + uz) - ground(px - ux, pz - uz));
        let fx = x, fz = z;
        for (let d = .5; d <= 4 && drop(fx, fz) > size * .35; d += .5) for (let k = 0; k < 8; k++) { const px = x + Math.cos(k * Math.PI / 4) * d, pz = z + Math.sin(k * Math.PI / 4) * d; if (drop(px, pz) <= size * .35) { fx = px; fz = pz; break; } }
        const foot = Math.min(ground(fx, fz) - .06, ground(fx + ux, fz + uz), ground(fx - ux, fz - uz)) - .04;
        seaFan(new THREE.Vector3(fx, foot - size * .16, fz), size, color, angle);
      }
      else if (type === 3) brains.add(origin.clone().add(new THREE.Vector3(0, plantScale * .32, 0)), [plantScale * .7, plantScale * .5, plantScale * .65], [0, random() * TAU, .05], index % 2 ? '#d0bc7c' : '#8ebba7');
      else if (type === 4) {
        // A paired barrel grouping gives the reef a distinct large-sponge
        // silhouette; a smaller tube sponge adds scale around its base.
        const angle = random() * TAU;
        const offset = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
        const barrelScale = plantScale * (.72 + random() * .18);
        const barrel = origin.clone().addScaledVector(offset, plantScale * .18);
        const scale = [barrelScale, plantScale * (1.02 + random() * .18), barrelScale];
        const rotation = [0, angle, (random() - .5) * .08];
        if (Math.hypot(barrel.x - RESUME_SITE.position[0], barrel.z - RESUME_SITE.position[2]) > barrelScale + 3) {
          barrels.add(barrel, scale, rotation, index % 2 ? '#c58b79' : '#d1a36f');
        }
        const tubePoint = origin.clone().add(new THREE.Vector3(
          -offset.z * plantScale * .42, plantScale * .04, offset.x * plantScale * .42
        ));
        ({ x: tubePoint.x, z: tubePoint.z } = clearOfRocks(tubePoint.x, tubePoint.z, plantScale * .2));
        tubePoint.y = ground(tubePoint.x, tubePoint.z) - .08;
        planted.push({ x: tubePoint.x, y: tubePoint.y, z: tubePoint.z, reach: plantScale * .15 });
        if (clearOfSites(tubePoint.x, tubePoint.z, plantScale * .25)) sponges.add(tubePoint, [plantScale * .25, plantScale * .68, plantScale * .25], [.05, angle + .8, 0], '#cb6678');
      } else if (type === 5) {
        for (let tube = 0; tube < (economy ? 3 : 5); tube++) {
          const angle = tube * 2.4, height = plantScale * (.75 + random() * .6);
          const point = origin.clone().add(new THREE.Vector3(Math.cos(angle) * plantScale * .35, 0, Math.sin(angle) * plantScale * .35));
          ({ x: point.x, z: point.z } = footing(point.x, point.z));
          ({ x: point.x, z: point.z } = clearOfRocks(point.x, point.z, plantScale * .4));
          // Each tube on the sand under it (not at the colony's middle), down to the lowest point under its rim.
          // (On a rock, its middle: the lowest sand beyond the rock's edge would sink it inside.)
          const rim = plantScale * .75, middle = ground(point.x, point.z);
          point.y = (middle > seabedHeightAt(point.x, point.z, economy) + .1 ? middle : Math.min(middle, ground(point.x + rim, point.z), ground(point.x - rim, point.z), ground(point.x, point.z + rim), ground(point.x, point.z - rim))) - .12;
          // A nearby drop must not sink the whole tube below the sand at its centre.
          point.y = Math.max(point.y, middle - height * .5);
          const lean = (random() - .5) * .2;
          if (!clearOfSites(point.x, point.z, rim)) continue;
          planted.push({ x: point.x, y: point.y, z: point.z, reach: plantScale * .3 });
          sponges.add(point, [plantScale * .72, height, plantScale * .72], [.06, angle, lean], index % 2 ? '#a98ad8' : '#ed865e');
          glow.add(point.clone().add(new THREE.Vector3(0, height * .99, 0)), [plantScale * .08, .035, plantScale * .08], null, null);
        }
      } else if (type === 6) {
        for (let whip = 0; whip < (economy ? 3 : 5); whip++) {
          const point = origin.clone().add(new THREE.Vector3((random() - .5) * plantScale, 0, (random() - .5) * plantScale));
          ({ x: point.x, z: point.z } = footing(point.x, point.z));
          point.y = ground(point.x, point.z) - .08;
          const height = plantScale * (.65 + random() * .55);
          whips.add(point, [plantScale * .75, height, plantScale * .75], [.08, whip * 1.8, (random() - .5) * .15], index % 2 ? '#ccabcb' : '#d7b48d');
          const tip = new THREE.Vector3(.26 * plantScale * .75, height * 2, 0).applyAxisAngle(UP, whip * 1.8).add(point);
          glow.add(tip, [.055, .10, .055], null, null);
        }
      } else {
        const mound = origin.clone().add(new THREE.Vector3(0, plantScale * .22, 0));
        boulders.add(mound,
          [plantScale * (.78 + random() * .18), plantScale * (.5 + random() * .14), plantScale * (.72 + random() * .2)],
          [random() * .12, random() * TAU, random() * .12], index % 2 ? '#c9ad77' : '#8fb3a2');
      }
    }
    // Low cushions, anemones and curved grass soften the rock edges.
    for (let a = 0; a < (economy || deep ? 1 : 2); a++) {
      const ox = cx + (random() - .5) * size * 3, oz = cz + (random() - .5) * size * 3;
      const origin = new THREE.Vector3(ox, seabedHeightAt(ox, oz, economy) + .2, oz);
      const s = size * (.28 + random() * .2);
      domes.add(origin, [s * 1.1, s * .55, s], null, '#bc9a82');
      const tentacleCount = economy ? 7 : 11;
      for (let t = 0; t < tentacleCount; t++) {
        const theta = t * 2.4, radius = Math.sqrt(t / tentacleCount) * s * .8;
        const point = origin.clone().add(new THREE.Vector3(Math.cos(theta) * radius, s * .24, Math.sin(theta) * radius));
        tentacles.add(point, [s * 1.25, s * (1 + random() * .7), s * 1.25], [0, theta, (random() - .5) * .35], a % 2 ? '#bfabcc' : '#a7c6a4');
      }
      for (let g = 0; g < (economy ? 6 : 11); g++) {
        const gx = cx + (random() - .5) * size * 5, gz = cz + (random() - .5) * size * 4;
        const point = new THREE.Vector3(gx, seabedHeightAt(gx, gz, economy) + .02, gz);
        const h = .6 + random() * size;
        const turn = [0, random() * TAU, (random() - .5) * .22];
        if (clearOfSites(gx, gz, .6)) grass.add(point, [1.3, h, 1.3], turn, g % 3 ? '#619e8e' : '#90b698');
      }
    }
  }

  // Connected meadows and encrusting plate carpets fill the spaces between
  // colonies without creating additional solid obstacles. Separate seeding
  // keeps this coverage stable when a coral family's detail level changes.
  quiet = false;
  const groundRandom = seededRandom(8293);
  const rubbleRandom = seededRandom(4421);
  const bankRandom = seededRandom(7717);
  // The limestone outcrops already laid, on a 4 m grid: rubble and bank growth keep out of them (dropped inside a rock
  // they are buried, and the audit says so).
  const rockGrid = new Map(), rockKey = (x, z) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  const indexRock = ({ matrix }) => {
    const e = matrix.elements, radius = 1.3 * Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10]));
    for (let x = Math.floor((e[12] - radius) / 4); x <= Math.floor((e[12] + radius) / 4); x++) for (let z = Math.floor((e[14] - radius) / 4); z <= Math.floor((e[14] + radius) / 4); z++) {
      const key = `${x},${z}`; let list = rockGrid.get(key); if (!list) rockGrid.set(key, list = []); list.push([e[12], e[14], radius]);
    }
  };
  rocks.entries.forEach(indexRock);
  const indexedRocks = rocks.entries.length;
  // (The grottos' side walls are laid later, below: their sites are kept clear as a whole.)
  const inRock = (x, z, pad = .2) => grottoSites.some(([gx, gz, radius, length]) => Math.abs(x - gx) < radius + 2 + pad && Math.abs(z - gz) < length + 1 + pad)
    || (rockGrid.get(rockKey(x, z)) || []).some(([rx, rz, r]) => (x - rx) ** 2 + (z - rz) ** 2 < (r + pad) ** 2);
  // Slope of the drawn sand over a metre, as the audit measures a footing: massive and branching corals keep off faces
  // steeper than 45 degrees.
  const footSlope = (x, z) => Math.hypot(seabedHeightAt(x + .5, z, economy) - seabedHeightAt(x - .5, z, economy), seabedHeightAt(x, z + .5, economy) - seabedHeightAt(x, z - .5, economy));
  const spacing = economy ? 4.8 : 3.5;
  for (let z = -101; z <= 29; z += spacing) {
    yield;
    for (let x = -57; x <= 57; x += spacing) {
      const gx = x + (groundRandom() - .5) * spacing * .75;
      const gz = z + (groundRandom() - .5) * spacing * .75;
      const gullyRouteZ = THREE.MathUtils.clamp(gz, gullyZ - 8, gullyExitZ + 3);
      if (Math.hypot(gx - gullyX, gz - gullyRouteZ) < 7.8) continue;
      if (Math.hypot(gx, gz) < 5 || routeDistance(gx, gz) < 2.8) continue;
      if (LANDMARKS.some(({ position: [lx, , lz] }) => Math.hypot(gx - lx, gz - lz) < 6)) continue;
      // The coral nursery's sand flat (its trees and tables stand from 4 m west to 7 m east of NURSERY_SITE, and the nurse
      // shark swims its circuit round them, user-creatures.js) is left bare. The
      // random draws still run, so the meadow everywhere else stays exactly where it was.
      // So is the arch's passage and the sight line through it.
      const bare = Math.hypot(gx - NURSERY_SITE.x - 1.6, gz - NURSERY_SITE.z - .6) < 12
        || Math.hypot(gx - THREE.MathUtils.clamp(gx, archWest + 6, archEast), gz - archZ) < 7.8;
      const lay = bare ? () => {} : (layer, ...args) => layer.add(...args);
      // Rubble on the open sand: a small spill of broken coral and stones, now and then a pale shell (their own random
      // numbers, so every meadow and carpet stays where it was).
      if (!bare && rubbleRandom() < (economy ? .28 : .4)) {
        const pieces = 3 + Math.floor(rubbleRandom() * (economy ? 3 : 5));
        for (let piece = 0; piece < pieces; piece++) {
          const angle = rubbleRandom() * TAU, radius = rubbleRandom() * 1.1, px = gx + Math.cos(angle) * radius, pz = gz + Math.sin(angle) * radius;
          const shell = rubbleRandom() < .18, size = shell ? .07 + rubbleRandom() * .06 : .06 + rubbleRandom() * .16;
          if (inRock(px, pz)) continue;
          rubble.add(new THREE.Vector3(px, seabedHeightAt(px, pz, economy) + size * (shell ? .15 : .3), pz),
            shell ? [size, size * .3, size * .8] : [size * (1 + rubbleRandom() * .6), size * (.45 + rubbleRandom() * .4), size],
            [(rubbleRandom() - .5) * .5, rubbleRandom() * TAU, (rubbleRandom() - .5) * .5],
            shell ? ['#f1e3d4', '#e9c9c0', '#f4ecdc'][piece % 3] : ['#a9a08c', '#8e968c', '#c2b49a', '#b39a92', '#9aa9a0'][Math.floor(rubbleRandom() * 5)]);
        }
      }
      // Banks: the pad rims, terrace faces and ridge flanks were bare sand (the meadow thins there and every colony
      // keeps to gentle ground). On ground steeper than about 1 in 3, encrusting coral sheets lie along the bank, a
      // plate coral juts out from it and a staghorn clump grows up from it (no collision: the bank is the obstacle).
      if (!bare) {
        const dx = (terrainHeightAt(gx + .8, gz) - terrainHeightAt(gx - .8, gz)) / 1.6, dz = (terrainHeightAt(gx, gz + .8) - terrainHeightAt(gx, gz - .8)) / 1.6, steep = Math.hypot(dx, dz);
        if (steep > .26 && bankRandom() < (economy ? .6 : .9)) {
          const bankNormal = new THREE.Vector3(-dx, 1, -dz).normalize(), onBank = new THREE.Quaternion().setFromUnitVectors(UP, bankNormal);
          const downhill = Math.atan2(-dx, -dz), bankTone = ['#a88f7c', '#8fa58e', '#b99a86', '#9a9cb0', '#bfa87c', '#a5806f'];
          for (let k = 0; k < (economy ? 2 : 3); k++) {
            const px = gx + (bankRandom() - .5) * 2.6, pz = gz + (bankRandom() - .5) * 2.4, w = .35 + bankRandom() * .45;
            carpets.add(new THREE.Vector3(px, seabedHeightAt(px, pz, economy) + .03, pz), [w, .3 + bankRandom() * .2, w * (.6 + bankRandom() * .4)],
              onBank.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, bankRandom() * TAU)), bankTone[Math.floor(bankRandom() * bankTone.length)]);
          }
          if (bankRandom() < .45) {
            // Now and then a brain coral head set into the bank (it collides, as the reef's other heads do).
            const r = .35 + bankRandom() * .4, px = gx + (bankRandom() - .5) * 1.6, pz = gz + (bankRandom() - .5) * 1.6;
            if (!inRock(px, pz, r) && footSlope(px, pz) < .85) {
              const turn = onBank.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, bankRandom() * TAU));
              const tone = bankRandom() < .5 ? '#d0bc7c' : '#8ebba7';
              if (clearOfSites(px, pz, r)) brains.add(new THREE.Vector3(px, seabedHeightAt(px, pz, economy) + r * .12, pz), [r, r * .7, r * .9], turn, tone);
            }
          }
          if (bankRandom() < .6) {
            // A plate shelf: level, its inner edge set into the bank, reaching out downhill.
            const r = .45 + bankRandom() * .55, px = gx + Math.sin(downhill) * r * .35, pz = gz + Math.cos(downhill) * r * .35;
            if (!inRock(px, pz, r) && footSlope(px, pz) < .85) plates.add(new THREE.Vector3(px, Math.max(seabedHeightAt(px, pz, economy), seabedHeightAt(gx, gz, economy) - .1) + .12, pz), [r, .22, r * .85], [0, bankRandom() * TAU, 0], ['#d9a066', '#e48d7a', '#e6c565', '#9fc1a2'][Math.floor(bankRandom() * 4)]);
          }
          if (bankRandom() < .5) {
            // Staghorn: a few branches leaning up and out from the bank, pale tips.
            const sx = gx + (bankRandom() - .5) * 1.2, sz = gz + (bankRandom() - .5) * 1.2, sy = seabedHeightAt(sx, sz, economy) - .04, tone = ['#c99a7e', '#b3a0c9', '#9fc0a8'][Math.floor(bankRandom() * 3)];
            const footed = !inRock(sx, sz, .5) && footSlope(sx, sz) < .85;
            for (let b = 0; footed && b < (economy ? 3 : 5); b++) {
              const len = .35 + bankRandom() * .45, lean = new THREE.Vector3(bankNormal.x * .6 + (bankRandom() - .5) * .5, 1, bankNormal.z * .6 + (bankRandom() - .5) * .5).normalize();
              const foot = new THREE.Vector3(sx, sy, sz), tip = foot.clone().addScaledVector(lean, len);
              segment(branches, foot, tip, .05, tone);
              tips.add(tip, [.04, .06, .04], null, '#f1e6dc');
            }
          }
        }
      }
      // Long, organic meadow bands connect shallow shelves and outer ledges.
      const meadow = Math.sin(gx * .10 + gz * .065) + Math.cos(gz * .11 - gx * .045);
      if (meadow < -.7 && groundRandom() < .62) continue;
      meadowTufts++;
      const blades = economy ? 4 : 6;
      for (let blade = 0; blade < blades; blade++) {
        const angle = blade * 2.399, radius = .18 + groundRandom() * .65;
        const bx = gx + Math.cos(angle) * radius, bz = gz + Math.sin(angle) * radius;
        lay(grass, new THREE.Vector3(bx, seabedHeightAt(bx, bz, economy) + .01, bz),
          [.9, .3 + groundRandom() * .7, .9], [0, angle, (groundRandom() - .5) * .3],
          blade % 3 ? '#5a9482' : '#8aaa8f');
      }
      if (groundRandom() > .45) continue;
      groundCoverPatches++;
      for (let lobe = 0; lobe < (economy ? 2 : 3); lobe++) {
        const px = gx + (groundRandom() - .5) * 1.6, pz = gz + (groundRandom() - .5) * 1.6;
        const width = .45 + groundRandom() * .65;
        lay(carpets, new THREE.Vector3(px, seabedHeightAt(px, pz, economy) + .04, pz),
          [width, .18, width * (.7 + groundRandom() * .3)], [0, groundRandom() * TAU, 0],
          ['#a59181', '#83a797', '#c49c86', '#b4aa7e'][groundCoverPatches % 4]);
      }
    }
  }
  // Low-detail reef shoulders continue outside the swimming boundary. They
  // share the existing baked layers/LOD and have no collision proxies.
  let outerReefPatches=0;
  const outerRandom=seededRandom(6173);
  const outerSites=[];
  for(const x of [-91,-75,75,91])for(let z=-108;z<=36;z+=18)outerSites.push([x+(outerRandom()-.5)*6,z+(outerRandom()-.5)*8]);
  for(const z of [-121,47])for(let x=-60;x<=60;x+=20)outerSites.push([x+(outerRandom()-.5)*8,z]);
  // A second, sparser ring further out, thinning as it goes (its own random numbers, so the first ring is as it was):
  // the reef does not stop at the swim boundary but fades into the haze in outcrops, as a real reef thins over the sand.
  const fadeRandom=seededRandom(9127);
  for(const [x0,step,keep] of [[106,22,.8],[121,26,.55]])for(const side of [-1,1])for(let z=-150;z<=70;z+=step)if(fadeRandom()<keep)outerSites.push([side*(x0+(fadeRandom()-.5)*8),z+(fadeRandom()-.5)*10]);
  for(const [z0,step,keep] of [[64,24,.8],[84,30,.55],[-140,24,.8],[-162,30,.55]])for(let x=-100;x<=100;x+=step)if(fadeRandom()<keep)outerSites.push([x+(fadeRandom()-.5)*10,z0+(fadeRandom()-.5)*8]);
  for(const [x,z] of outerSites){
    if(Math.abs(x)<112 && z>-111 && z<40)continue;
    yield;
    if(economy&&outerReefPatches%2){outerReefPatches++;continue;}
    const floor=terrainHeightAt(x,z),scale=1.2+outerRandom()*1.7;
    if(floor> -scale*1.6)continue;
    rocks.add(new THREE.Vector3(x,floor+scale*.38,z),[scale*1.7,scale*.8,scale*1.4],[0,outerRandom()*TAU,0],'#8aa69f');
    for(let i=0;i<3;i++){
      const px=x+(outerRandom()-.5)*scale*3,pz=z+(outerRandom()-.5)*scale*3;
      plates.add(new THREE.Vector3(px,terrainHeightAt(px,pz)+.22,pz),[scale*.65,.25,scale*.65],[0,outerRandom()*TAU,0],i%2?'#b49da2':'#7fb3a3');
    }
    seaFan(new THREE.Vector3(x+scale,terrainHeightAt(x+scale,z)-.06,z),scale*.6,'#af87a9');
    if(floor< -28)glow.add(new THREE.Vector3(x, floor+.45,z),[.13,.28,.13],null,'#92dfe6');
    outerReefPatches++;
  }
  const outer=yield* outerReefSteps({root,economy,floor:(x,z)=>seabedHeightAt(x,z,economy),
    rocks,plates,carpets,rubble,grass,glow,whips,staghorn,seaFan,brains,inRock});
  root.userData.habitatCounts = { colonies: colonyCount, meadowTufts, groundCoverPatches, outerReefPatches,...outer.counts };
  yield;

  // The shelf rolls into a deep basin well outside the swim boundary. Vertex
  // colors make sand, cliff faces and abyss readable without texture downloads.
  // The swimmable reef keeps the exact ~2 m lattice it was sculpted on, so its
  // creases catch the light as before. The basin beyond the boundary, four
  // fifths of the plane and always seen through haze, uses ~7 m cells.
  const { fullX, fullZ, startX, startZ, innerZ } = economy ? SEABED_LATTICE.economy : SEABED_LATTICE.standard;
  const west=economy?34:46,north=economy?14:18;
  const innerX=fullX+west,outerX=0,nearZ=5,farZ=0;
  const lattice = new THREE.PlaneGeometry(250, 340, fullX, fullZ).rotateX(-Math.PI / 2).translate(0, 0, -45), latticePoints = lattice.getAttribute('position');
  const latticeX = Array.from({ length: fullX + 1 }, (_, i) => latticePoints.getX(i)), latticeZ = Array.from({ length: fullZ + 1 }, (_, j) => latticePoints.getZ(j * (fullX + 1)));
  latticeX.unshift(...Array.from({length:west},(_,i)=>-125+(i-west)*250/fullX));
  latticeZ.unshift(...Array.from({length:north},(_,i)=>-215+(i-north)*340/fullZ));
  lattice.dispose();
  // Past the old 250 x 340 m plane a ring of still coarser cells (SEABED_SKIRT) carries the seabed on until it is far
  // beyond the haze: the plane used to end 63 m outside the swim area's east and west sides and 90 m north of it, well
  // inside the 100-145 m the water lets you see, so its straight edge and the empty blue under it showed.
  const skirt = SEABED_SKIRT[economy ? 'economy' : 'standard'];
  const columns = innerX + (outerX + skirt.cells) * 2 + 1, rows = innerZ + north + nearZ + farZ + skirt.cells * 2;
  const sandGeometry = new THREE.PlaneGeometry(250, 340, columns - 1, rows);
  sandGeometry.rotateX(-Math.PI / 2);
  sandGeometry.translate(0, 0, -45);
  const positions = sandGeometry.getAttribute('position'), sandColors = [], sandColor = new THREE.Color();
  // A row or column's coordinate: the skirt from its far edge to the old plane's edge, the old outer band, the exact
  // inner lattice, and the same again on the other side.
  const band = (index, before, inner, after, line, start, low, high) => {
    const s = skirt.cells, end = line.length - 1;
    if (index < s) return low + (line[0] - low) * index / s;
    index -= s;
    if (index < before) return line[0] + (line[start] - line[0]) * index / before;
    if (index <= before + inner) return line[start + index - before];
    index -= before + inner;
    if (index <= after) return line[start + inner] + (line[end] - line[start + inner]) * index / after;
    return line[end] + (high - line[end]) * (index - after) / s;
  };
  for (let i = 0; i < positions.count; i++) {
    positions.setX(i, band(i % columns, outerX, innerX, outerX, latticeX, startX, -skirt.x, skirt.x));
    positions.setZ(i, band(Math.floor(i / columns), farZ, innerZ+north, nearZ, latticeZ, startZ, skirt.zMin, skirt.zMax));
  }
  yield;
  const shelfColor = new THREE.Color('#f2dfba'), abyssColor = new THREE.Color('#718da4'), cliffColor = new THREE.Color('#aec7b9');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    if(i%4096===4095)yield;
    const height = terrainHeightAt(x, z);
    positions.setY(i, height + .05 * Math.sin(x * 1.3 + z * .22));
    const depth = THREE.MathUtils.smoothstep(-height, 17, 46);
    sandColor.copy(shelfColor).lerp(cliffColor, THREE.MathUtils.smoothstep(-height, 16, 30)).lerp(abyssColor, depth);
    sandColors.push(sandColor.r, sandColor.g, sandColor.b);
  }
  sandGeometry.setAttribute('color', new THREE.Float32BufferAttribute(sandColors, 3));
  yield;
  sandGeometry.computeVertexNormals();
  yield;
  const sandMaterial = material('#ffffff', { vertexColors: true, roughness: .93 });
  // The two broad noise fields span 13-18 m and the soft ripples 16 m, so they
  // are evaluated per vertex (vSandBroad: mottle, tone, phase of the ripple
  // lines); only the fine mottle (one read of the baked value noise) and the
  // ripple lines themselves are left per pixel.
  const sandNoiseGLSL = `
float sandHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float sandNoise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = sandHash(cell);
  float b = sandHash(cell + vec2(1.0, 0.0));
  float c = sandHash(cell + vec2(0.0, 1.0));
  float d = sandHash(cell + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;
  const contacts = sandContacts([rocks, sponges, plates, brains, barrels, boulders, domes, colonyProxies], economy ? 512 : 1024);
  sandMaterial.addEventListener('dispose', () => contacts.dispose());
  sandMaterial.onBeforeCompile = shader => {
    shader.uniforms.uSandContacts = { value: contacts };
    shader.vertexShader = `varying vec2 vSandP;varying vec3 vSandBroad;\n${shader.vertexShader}`
      .replace('#include <common>', `#include <common>${sandNoiseGLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vSandP = (modelMatrix * vec4(transformed, 1.0)).xz;
float broadMottle = sandNoise(vSandP * 0.075), rippleWarp = sandNoise(vSandP * 0.055 + vec2(19.0));
float softRipples = sin(vSandP.x * 0.31 + vSandP.y * 0.23 + (rippleWarp - 0.5) * 2.0) * sin(vSandP.x * -0.17 + vSandP.y * 0.29 + broadMottle * 1.2);
vSandBroad = vec3(broadMottle * 1.7, 0.90 + broadMottle * 0.13 + softRipples * 0.04, (rippleWarp - .5) * 9.0 + broadMottle * 4.0);`);
    shader.uniforms.uSandValue = { value: valueTexture() };
    shader.fragmentShader = `varying vec2 vSandP;varying vec3 vSandBroad;uniform sampler2D uSandValue, uSandContacts;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
vec2 contactUV = (vSandP + vec2(120.,155.)) / 240.;
float occlusion = texture2D(uSandContacts, contactUV).r;
diffuseColor.rgb *= 1. - vec3(.72,.62,.53) * occlusion;
float fineMottle = texture2D(uSandValue, (vSandP * 0.31 + vec2(vSandBroad.x)) * .03125).r;
// Wave ripples settle into sheltered sand. Exposed banks carry shell
// fragments and darker gravel, with soft transitions between patches.
vec2 shoreUV = vSandP*.0038;
float tide = texture2D(uSandValue,shoreUV+vec2(.52,.31)).r;
float shoal = texture2D(uSandValue,shoreUV*2.7+fineMottle*.012).r;
vec3 slopeN=abs(normalize(vNormal)*mat3(viewMatrix));
float bank = 1.-smoothstep(.58,.968,slopeN.y);
float drift = smoothstep(.24,.72,.52*tide+.48*shoal);
float phase = dot(vSandP,vec2(4.7,2.4))+vSandBroad.z+fineMottle*1.8+tide*8.;
float crossSea = dot(vSandP,vec2(-2.6,5.3))+shoal*4.8+vSandBroad.z*.52;
float ripple = mix(.048*sin(crossSea),.069*sin(phase)-.024*cos(2.*phase),drift);
ripple *= (1.-smoothstep(.62,2.75,fwidth(phase)))*(1.-bank)*smoothstep(.32,.73,tide);
float grains = texture2D(uSandValue, vSandP * .96).r;
float gravel = clamp(.74*bank+.78*smoothstep(.6,.88,shoal+.24*(fineMottle-.5)),0.,1.);
vec2 fleckUV=vSandP*.21+vec2(.13*shoal,.12*fineMottle);
float flecks=texture2D(uSandValue,fleckUV).r;
vec2 faceUV=vec2(mix(vSandP.x,vSandP.y,step(slopeN.z,slopeN.x)),vLookLocal.y);
float talus=texture2D(uSandValue,faceUV*.009).r;
float seams=texture2D(uSandValue,faceUV*.032+.046*talus).r;
float crust=texture2D(uLookGrain,faceUV*.086).r;
float outcrop=smoothstep(.18,.9,bank+.28*(talus-.5));
gravel=mix(gravel,.18,outcrop);
flecks=mix(flecks,.45*seams+.55*crust,outcrop);
vec3 bedTint=mix(vec3(1.07,1.,.89),vec3(.79,.91,1.02),drift);
diffuseColor.rgb*=mix(bedTint,vec3(.48,.61,.64)*(.67+flecks*.71),gravel);
diffuseColor.rgb*=.9+.24*shoal+.17*(tide-.5)+.17*(flecks-.5)*gravel;
vec3 mineral=mix(vec3(.095,.162,.161),vec3(.33,.29,.222),smoothstep(.27,.82,talus+.3*(seams-.5)));
mineral*=.51+.58*seams+.3*crust-.22*(1.-smoothstep(.025,.11,abs(seams-.44)));
diffuseColor.rgb=mix(diffuseColor.rgb,mineral*(1.-.72*occlusion),outcrop);
vec2 cavern = vSandP - vec2(84.,-53.);
float curve = clamp(cavern.y/23.,-1.,1.)*3.14159265;
float axis = cavern.x - 7.4*sin(curve) - .76*sin(2.*curve);
float shadow = (1.-smoothstep(18.,25.,abs(cavern.y)))*(1.-smoothstep(8.,12.,abs(axis)));
float poolLight = exp(-dot(cavern,cavern)*.067)*(.75+.25*sin(phase+uLookTime*1.3));
diffuseColor.rgb *= mix(vec3(1.),vec3(.092,.153,.195)+vec3(.48,.81,.89)*poolLight,shadow);
float ventBed = 1.-smoothstep(12.,25.,length(vSandP-vec2(-83.,-82.)));
diffuseColor.rgb *= mix(vec3(1.),vec3(.23,.19,.25),ventBed);
diffuseColor.rgb *= vSandBroad.y + fineMottle * .07 + ripple + (grains - .5) * .13*(1.-bank);
// Patches of warmer, pinker coral sand and of cooler grey-green silt, following the broad mottle.
diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, .97, .93), smoothstep(1.0, 1.45, vSandBroad.x));
diffuseColor.rgb *= mix(vec3(1.0), vec3(.9, .97, .96), 1.-smoothstep(.15, .55, vSandBroad.x));
// Grains: in about one cell in four of a 40 cm grid a dark pebble or a pale fleck of shell, faded out where a cell is
// smaller than a few pixels so it never shimmers.
vec2 grainP = vSandP * 2.5, grainCell = floor(grainP);
float grainHash = fract(sin(dot(grainCell, vec2(41.31, 289.17))) * 15731.743);
vec2 grainAt = vec2(fract(grainHash * 7.31), fract(grainHash * 13.17)) - .5;
float grain = (1.0 - smoothstep(.07, .13 + grainHash * .1, length(fract(grainP) - .5 - grainAt * .5))) * step(.93-.4*gravel, grainHash)*(1.-bank);
grain *= 1.0 - smoothstep(.25, .6, fwidth(grainP.x) + fwidth(grainP.y));
diffuseColor.rgb *= 1.0 - grain * (grainHash > .9 ? -.14 : .2);`);
  };
  sandMaterial.customProgramCacheKey = () => 'reef-sand-surface-light-v9';
  stylize(sandMaterial, { toon: .14, rim: .05, caustics: 1.25, glow: true });
  const sand = new THREE.Mesh(sandGeometry, sandMaterial);
  // Drawn after the coral standing on it, so its costlier shader skips the covered pixels.
  sand.name = 'Sculpted reef shelf and abyss drop-off'; sand.renderOrder = 10; root.add(sand);

  // A limestone arch on the deep sand: a swim-through 8.4 m wide between the columns, 10 m long and at least 8 m high,
  // its passage running east to west, so a diver at its east mouth sees the lantern garden and the nautilus framed in it.
  // The seabed falls away to the south here, so each column reaches down to the sand at its own foot. Its three proxies
  // stay separate so the central passage remains traversable.
  yield;
  const archFloor = terrainHeightAt(archX, archZ);
  const archTop = archFloor + 10.95, archRoofBottom = archFloor + 8.25;
  const rockGeometry = chiselledRock(2);
  const archMat = material('#8092aa', { roughness: .96, flatShading: true });
  const column = (name, side) => {
    const z = archZ + side * 5.8, foot = Math.min(archFloor, ...[-4.8, 0, 4.8].map(dx => terrainHeightAt(archX + dx, z))) - .8, top = archFloor + 10;
    return { name, x: archX, y: (foot + top) / 2, z, sx: 4.8, sy: (top - foot) / 2, sz: 1.6 };
  };
  const archPieces = [
    column('Arch north column', 1),
    column('Arch south column', -1),
    { name: 'Arch overhang roof', x: archX, y: archFloor + 9.6, z: archZ, sx: 5.0, sy: 1.25, sz: 7.6 }
  ];
  for (const piece of archPieces) {
    const mesh = new THREE.Mesh(rockGeometry, archMat);
    mesh.name = piece.name;
    mesh.position.set(piece.x, piece.y, piece.z);
    mesh.scale.set(piece.sx, piece.sy, piece.sz);
    root.add(mesh);
  }
  const grottoProxies=[];
  const archGeometry=rockArchGeometry(economy);
  const grottoRibs=new THREE.InstancedMesh(archGeometry,archMat,grottoSites.length*3);
  grottoRibs.name='Limestone grotto arches';root.add(grottoRibs);
  const ribPose=new THREE.Object3D();let ribIndex=0;
  for(const [x,z,radius,length] of grottoSites){
    const floor=terrainHeightAt(x,z);
    // Successive stone ribs make a genuinely open tunnel, with a clear front/back exit.
    for(let rib=0;rib<3;rib++){
      const pz=z+(rib-1)*length*.62;
      ribPose.position.set(x,floor+.45,pz);ribPose.scale.set(radius,radius*.88,1.7);ribPose.updateMatrix();grottoRibs.setMatrixAt(ribIndex++,ribPose.matrix);
      for(let segment=0;segment<12;segment++){
        const angle=(segment+.5)/12*Math.PI;
        const center=new THREE.Vector3(x+Math.cos(angle)*radius,floor+.45+Math.sin(angle)*radius*.88,pz);
        const half=new THREE.Vector3(radius*.19,radius*.19,.42);
        grottoProxies.push(new THREE.Box3(center.clone().sub(half),center.clone().add(half)));
      }
    }
    for(const sign of [-1,1]){
      const px=x+sign*radius,base=seabedHeightAt(px,z,economy);
      // On the uphill side the bank can already reach the rib.
      const top=floor+1;
      if(base>=top) continue;
      rocks.add(new THREE.Vector3(px,(base+top)*.5,z),[1.3,Math.max(.6,(top-base)*.5+.3),length],null,'#8092aa');
    }
    for(let n=0;n<12;n++){
      const a=n*2.4,px=x+Math.cos(a)*(radius+1.9),pz=z+Math.sin(a)*length;   // just outside the side walls (at +1.2 the fans stood in them)
      glow.add(new THREE.Vector3(px,terrainHeightAt(px,pz)+.35,pz),[.14,.23,.14],null,n%2?'#ba8fe8':'#81ded1');
      const fan=.6+n%3*.18;seaFan(new THREE.Vector3(px,seabedHeightAt(px,pz,economy)-.08-fan*.2,pz),fan,n%2?'#b187af':'#d39975');   // its foot on the sand (it stood 0.16 of its size up)
    }
  }
  root.userData.grottoCount=grottoSites.length;
  grottoRibs.computeBoundingSphere();
  const localLights = [
    { x: archX, y: archRoofBottom - .1, z: archZ, color: '#70d9c3', intensity: 7, distance: 15 },
    { x: -39, y: terrainHeightAt(-39, -86) + 5.2, z: -86, color: '#86bfe8', intensity: 5.5, distance: 16 },
    { x: 39, y: terrainHeightAt(39, -54) + 4.8, z: -54, color: '#8ce2bf', intensity: 5, distance: 14 },
    { x: -7, y: terrainHeightAt(-7, -100) + 5.5, z: -100, color: '#c1a5e8', intensity: 5.5, distance: 16 }
  ];
  // Accent glows are shaded per vertex by the shared look instead of four
  // PointLights, which every lit pixel in the scene had to evaluate.
  setLookGlows(localLights);
  for (const source of localLights) {
    const polyp = new THREE.Mesh(new THREE.SphereGeometry(.27, 8, 6),
      material(source.color, { emissive: source.color, emissiveIntensity: 1.35, roughness: .3 }));
    polyp.name = 'Bioluminescent polyp cluster';
    polyp.position.set(source.x, source.y, source.z);
    root.add(polyp);
  }
  // Collision proxies focus on substantial masses. Delicate branches, fans,
  // ribs and whips stay swimmable, avoiding thousands of tiny boxes.
  yield;
  // The outer shelves add the last outcrops after the shell beds have been scattered.
  for (let i = indexedRocks; i < rocks.entries.length; i++) indexRock(rocks.entries[i]);
  const exposedRubble = rubble.entries.filter(({ matrix }) => !inRock(matrix.elements[12], matrix.elements[14]));
  rubble.entries.length = 0;
  for (const entry of exposedRubble) rubble.entries.push(entry);
  rocks.finish('Limestone outcrops', 'solid'); branches.finish('Branching staghorn coral'); tips.finish('Pale growing coral tips');
  plates.finish('Layered table corals');carpets.finish('Encrusting coral carpets'); rubble.finish('Sand rubble and shells'); fans.finish('Lacy branching sea fans');
  grass.finish('Curved sea grass'); tentacles.finish('Anemone tentacles'); domes.finish('Anemone cushions', 'solid');
  brains.finish('Grooved brain coral', 'solid'); sponges.finish('Hollow tube sponges', 'solid'); barrels.finish('Barrel sponge coral', 'solid');
  boulders.finish('Boulder coral', 'solid'); whips.finish('Swaying sea whips'); glow.finish('Bioluminescent reef polyps');
  // The colony proxies were never drawn; they exist as collision data only.
  colonyProxies.finish('Hidden rounded coral colony collision volumes', 'solid');
  yield;
  root.userData.collisions = yield* collisionWorldSteps(root, undefined, parts.collisionSources);
  outer.collide(root.userData.collisions);
  yield* bakeLayers(root, Object.values(layers), parts, Boolean(globalThis.oceanViewer));
  yield;
  for(const box of grottoProxies)root.userData.collisions.addBox(box,{mesh:'Grotto rib',kind:'arch'});
  for (const piece of archPieces) {
    const half = new THREE.Vector3(piece.sx, piece.name.includes('roof') ? 1.35 : piece.sy, piece.sz);
    root.userData.collisions.addBox(new THREE.Box3(
      new THREE.Vector3(piece.x, piece.y, piece.z).sub(half),
      new THREE.Vector3(piece.x, piece.y, piece.z).add(half)
    ), { mesh: piece.name, kind: 'arch' });
  }
  root.userData.safeAscentRoute = position => {
    if (!position?.isVector3) return [];
    if(inCave(position.x,position.y,position.z))return caveExit(position).map(p=>new THREE.Vector3(...p));
    for(const [x,z,radius,length] of grottoSites){
      if(Math.abs(position.x-x)<radius+1&&Math.abs(position.z-z)<length+1&&position.y<terrainHeightAt(x,z)+radius+2){
        return [new THREE.Vector3(position.x,position.y,z+length+3),new THREE.Vector3(position.x,position.y+radius+3,z+length+3)];
      }
    }
    const dx = position.x - archX, dz = position.z - archZ;
    const underRoof = Math.abs(dz) < 7.9 && Math.abs(dx) < 5.5
      && position.y < archRoofBottom + .8 && position.y > archFloor - 1;
    if (!underRoof) return [];
    // Leave by the nearer mouth, where the water is open, then rise clear of the roof.
    const exitX = archX + (dx < 0 ? -9.5 : 9.5);
    return [
      new THREE.Vector3(exitX, Math.min(position.y, archRoofBottom - .9), position.z),
      new THREE.Vector3(exitX, archTop + 2.5, position.z)
    ];
  };
  root.userData.terrainHeightAt = terrainHeightAt;
  root.userData.bounds = WORLD_BOUNDS;
  // range: distance at which the haze has absorbed a surface (Infinity = show all).
  let visibility = Infinity;
  root.userData.cull = (eye, range = Infinity) => {
    visibility = range;
    for (const cell of parts.cells) {
      const mesh = cell.mesh, sphere = cell.near.boundingSphere, distance = eye.distanceTo(sphere.center) - sphere.radius;
      mesh.visible = distance < range;
      if (cell.distant) {
        const geometry = distance > range * cell.lod ? cell.distant : cell.near; if (mesh.geometry !== geometry) mesh.geometry = geometry;
        if (cell.corners[0] < cell.corners[1]) cell.distant.setDrawRange(0, cell.corners[distance > range * BRIEF ? 0 : 1]);
      }
    }
  };
  const visitors=yield* channelLife(root,(x,z)=>seabedHeightAt(x,z,economy),economy);
  root.userData.habitatCounts.channels=visitors.counts;
  root.userData.cellCount = parts.cells.length; root.userData.families = parts.families;
  // { mesh, near, distant }: the warm-up draws both geometries of a cell once before the first dive. Not enumerable:
  // cloning an object copies its userData through JSON, which would write every baked vertex out as text.
  Object.defineProperty(root.userData, 'cells', { value: parts.cells });
  // Nothing in the reef moves: compose each matrix once, not every frame.
  root.traverse(node => { if (node !== root) { node.updateMatrix(); node.matrixAutoUpdate = false; } });
  root.userData.update = (elapsed, night = 0, depth = 0, viewer) => {
    if(viewer)visitors.update(elapsed,viewer,visibility);
    swayTime.value = elapsed;
    glowMats[0].emissiveIntensity = glowMats[1].emissiveIntensity = .1 + depth * .4 + night * (1.8 + .22 * Math.sin(elapsed * .6));
  };
  return root;
}

function tailGeometry() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, -.33, .27, 0, -.24, 0, .018,
    0, 0, 0, -.24, 0, .018, -.33, -.27, 0
  ], 3));
  geometry.computeVertexNormals(); return geometry;
}

function fishBodyGeometry(type, economy) {
  const geometry = new THREE.SphereGeometry(1, economy ? 10 : 14, economy ? 6 : 8);
  const vertices = geometry.getAttribute('position');
  const dimensions = type === 'tang' ? [.48, .43, .125] : type === 'clown' ? [.59, .28, .17] : [.79, .16, .105];
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), taper = .78 + .22 * (1 - x * x);
    vertices.setXYZ(i, x * dimensions[0], vertices.getY(i) * dimensions[1] * taper, vertices.getZ(i) * dimensions[2] * taper);
  }
  geometry.computeVertexNormals(); return geometry;
}

function clownMaterial() {
  const mat = material('#ffffff', { roughness: .43 });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = `varying float vFishX;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFishX = position.x;');
    shader.fragmentShader = `varying float vFishX;\n${shader.fragmentShader}`.replace('#include <color_fragment>',
      `#include <color_fragment>\nfloat bandDistance = min(abs(vFishX-.34),min(abs(vFishX+.02),abs(vFishX+.37)));\nfloat bandEdge = 1.-smoothstep(.057,.072,bandDistance);\nfloat bandWhite = 1.-smoothstep(.033,.048,bandDistance);\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.20,.23),bandEdge);\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.95,.87),bandWhite);`);
  };
  mat.customProgramCacheKey = () => 'clownfish-white-bands-v1';
  return mat;
}

function roundedTailGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, -.055); shape.quadraticCurveTo(-.17, -.10, -.32, -.22);
  shape.quadraticCurveTo(-.43, 0, -.32, .22); shape.quadraticCurveTo(-.17, .10, 0, .055); shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape, 5); geometry.computeVertexNormals(); return geometry;
}

export function createMarineLife({ economy = false } = {}) {
  const root = new THREE.Group(); root.name = 'Schooling reef fish';
  const random = seededRandom(906);
  const count = economy ? 48 : 80;
  const familyCounts = economy ? { silver: 20, tang: 16, clown: 12 } : { silver: 34, tang: 24, clown: 22 };
  const families = {};
  for (const type of ['silver', 'tang', 'clown']) {
    const bodies = new THREE.InstancedMesh(fishBodyGeometry(type, economy), type === 'clown' ? clownMaterial() : material('#ffffff', { roughness: type === 'silver' ? .3 : .45, metalness: type === 'silver' ? .32 : .05 }), familyCounts[type]);
    const tails = new THREE.InstancedMesh(type === 'clown' ? roundedTailGeometry() : tailGeometry(), material('#ffffff', { side: THREE.DoubleSide, roughness: .48 }), familyCounts[type]);
    bodies.name = `${type} fish bodies`; tails.name = `${type} animated tails`;
    families[type] = { bodies, tails, cursor: 0 };
    root.add(bodies, tails);
  }
  const finGeometry = new THREE.BufferGeometry();
  finGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-.35, .23, 0, -.15, .58, 0, .22, .24, 0], 3));
  finGeometry.computeVertexNormals();
  const fins = new THREE.InstancedMesh(finGeometry, material('#ffffff', { side: THREE.DoubleSide }), count);
  const eyes = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 4), material('#142c33', { roughness: .25 }), count * 2);
  root.add(fins, eyes);
  for (const mesh of root.children) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Fish move continuously; this bounded swarm is cheap enough to draw whole.
    mesh.frustumCulled = false;
  }
  fins.name = 'Dorsal fins'; eyes.name = 'Fish eyes';
  const schools = [
    { center: new THREE.Vector3(-5, -7.4, -9), color: '#c4e0df', size: .74, type: 'silver', count: economy ? 10 : 18 },
    { center: new THREE.Vector3(7, -9, -19), color: '#75abd4', size: .86, type: 'tang', count: economy ? 8 : 12 },
    { center: new THREE.Vector3(-11, -10.2, -32), color: '#eea26c', size: .75, type: 'clown', count: economy ? 6 : 12 },
    { center: new THREE.Vector3(28, -31, -52), color: '#c5d7de', size: .83, type: 'silver', count: economy ? 10 : 16 },
    { center: new THREE.Vector3(-32, -39, -66), color: '#dec77b', size: .94, type: 'tang', count: economy ? 8 : 12 },
    { center: new THREE.Vector3(12, -48, -88), color: '#d69a88', size: .82, type: 'clown', count: economy ? 6 : 10 }
  ];
  const disturbances = schools.map(() => ({ scatterUntil: 0, cooldownUntil: 0, near: false, away: new THREE.Vector3(1, .12, 0) }));
  const fish = [];
  const color = new THREE.Color();
  for (let school = 0; school < schools.length; school++) {
    const group = schools[school];
    for (let member = 0; member < group.count; member++) {
    const i = fish.length, family = families[group.type], slot = family.cursor++;
    fish.push({
      position: group.center.clone().add(new THREE.Vector3((random() - .5) * 5, (random() - .5) * 1.4, (random() - .5) * 4)),
      velocity: new THREE.Vector3(1.1 + random() * .5, (random() - .5) * .12, (random() - .5) * .6),
      acceleration: new THREE.Vector3(), school, type: group.type, slot,
      size: group.size * (.75 + random() * .45), phase: random() * TAU
    });
    color.set(group.color).offsetHSL((random() - .5) * .018, 0, (random() - .5) * .08);
    family.bodies.setColorAt(slot, color);
    family.tails.setColorAt(slot, group.type === 'tang' ? new THREE.Color('#e5c779') : color);
    fins.setColorAt(i, color);
    }
  }
  const dummy = new THREE.Object3D(), quaternion = new THREE.Quaternion();
  const direction = new THREE.Vector3(), tailRotation = new THREE.Quaternion();
  const cohesion = new THREE.Vector3(), alignment = new THREE.Vector3(), separation = new THREE.Vector3();
  const offset = new THREE.Vector3(), target = new THREE.Vector3(), steering = new THREE.Vector3();
  const bounds = { x: [-54, 54], y: [-56, -5.2], z: [-98, 29] };

  function draw(elapsed) {
    fish.forEach((f, i) => {
      const family = families[f.type];
      direction.copy(f.velocity).normalize();
      quaternion.setFromUnitVectors(FORWARD, direction);
      dummy.position.copy(f.position); dummy.quaternion.copy(quaternion); dummy.scale.setScalar(f.size);
      dummy.updateMatrix(); family.bodies.setMatrixAt(f.slot, dummy.matrix);
      dummy.scale.set(f.size, f.size * (f.type === 'silver' ? .6 : f.type === 'clown' ? .8 : 1), f.size);
      dummy.updateMatrix(); fins.setMatrixAt(i, dummy.matrix);
      dummy.scale.setScalar(f.size);
      offset.set((f.type === 'silver' ? -.72 : f.type === 'tang' ? -.43 : -.53) * f.size, 0, 0).applyQuaternion(quaternion);
      dummy.position.copy(f.position).add(offset);
      tailRotation.setFromAxisAngle(UP, Math.sin(elapsed * (8 + f.size) + f.phase) * .48);
      dummy.quaternion.copy(quaternion).multiply(tailRotation); dummy.updateMatrix(); family.tails.setMatrixAt(f.slot, dummy.matrix);
      for (let side = 0; side < 2; side++) {
        offset.set((f.type === 'silver' ? .49 : .29) * f.size, .07 * f.size, (side ? 1 : -1) * (f.type === 'clown' ? .15 : .11) * f.size).applyQuaternion(quaternion);
        dummy.position.copy(f.position).add(offset); dummy.quaternion.copy(quaternion);
        dummy.scale.setScalar(.026 * f.size); dummy.updateMatrix(); eyes.setMatrixAt(i * 2 + side, dummy.matrix);
      }
    });
    for (const mesh of root.children) mesh.instanceMatrix.needsUpdate = true;
  }

  function update(dt, elapsed, cameraPosition) {
    const step = Math.min(Math.max(dt || 0, 0), .05);
    if (cameraPosition?.isVector3) schools.forEach((school, index) => {
      const disturbance = disturbances[index];
      const distanceSq = cameraPosition.distanceToSquared(school.center);
      if (distanceSq > 196) disturbance.near = false;
      if (distanceSq < 100 && !disturbance.near && elapsed >= disturbance.cooldownUntil) {
        disturbance.near = true;
        disturbance.away.subVectors(school.center, cameraPosition).setY(.12).normalize();
        disturbance.scatterUntil = elapsed + 2.4;
        disturbance.cooldownUntil = elapsed + 6.5;
      }
    });
    if (step) {
      // Compute forces from the previous frame before integrating any fish.
      fish.forEach(f => {
        cohesion.set(0, 0, 0); alignment.set(0, 0, 0); separation.set(0, 0, 0);
        let neighbors = 0;
        for (const other of fish) {
          if (other === f || other.school !== f.school) continue;
          offset.subVectors(f.position, other.position);
          const distanceSq = offset.lengthSq();
          if (distanceSq < 30.25) {
            cohesion.add(other.position); alignment.add(other.velocity); neighbors++;
            if (distanceSq < 1.35 && distanceSq > .0001) separation.addScaledVector(offset, 1 / distanceSq);
          }
        }
        f.acceleration.copy(separation).multiplyScalar(1.65);
        if (neighbors) {
          cohesion.multiplyScalar(1 / neighbors).sub(f.position);
          alignment.multiplyScalar(1 / neighbors).sub(f.velocity);
          f.acceleration.addScaledVector(cohesion, .18).addScaledVector(alignment, .72);
        }
        const school = schools[f.school], disturbance = disturbances[f.school];
        const phase = elapsed * .12 + f.school * 1.6;
        target.set(school.center.x + Math.sin(phase) * 5.5,
          school.center.y + Math.sin(phase * .7) * .55,
          school.center.z + Math.cos(phase) * 3.2);
        if (elapsed < disturbance.scatterUntil) {
          target.addScaledVector(disturbance.away, 12);
          target.y += 2.1;
        }
        steering.subVectors(target, f.position).multiplyScalar(elapsed < disturbance.scatterUntil ? .16 : .095);
        f.acceleration.add(steering);
        const floor = terrainHeightAt(f.position.x, f.position.z) + 2.8;
        if (f.position.y < floor) f.acceleration.y += (floor - f.position.y) * .8;
        for (const axis of ['x', 'y', 'z']) {
          const [min, max] = bounds[axis], p = f.position[axis], margin = axis === 'y' ? .8 : 3;
          if (p < min + margin) f.acceleration[axis] += (min + margin - p) * .85;
          if (p > max - margin) f.acceleration[axis] -= (p - max + margin) * .85;
        }
        if (cameraPosition?.isVector3) {
          offset.subVectors(f.position, cameraPosition);
          const distanceSq = offset.lengthSq();
          if (distanceSq < 5 && distanceSq > .001) f.acceleration.addScaledVector(offset, .7 / distanceSq);
        }
        f.acceleration.clampLength(0, 2.2);
      });
      fish.forEach(f => {
        f.velocity.addScaledVector(f.acceleration, step);
        const speed = f.velocity.length();
        if (speed < .65) {
          if (speed < .0001) f.velocity.set(1, 0, 0);
          f.velocity.setLength(.65);
        } else if (speed > 1.8) f.velocity.setLength(1.8);
        f.position.addScaledVector(f.velocity, step);
        const floor = terrainHeightAt(f.position.x, f.position.z) + 1.7;
        if (f.position.y < floor) { f.position.y = floor; f.velocity.y = Math.abs(f.velocity.y) * .5; }
        for (const axis of ['x', 'y', 'z']) {
          const [min, max] = bounds[axis];
          if (f.position[axis] < min || f.position[axis] > max) {
            f.position[axis] = THREE.MathUtils.clamp(f.position[axis], min, max);
            f.velocity[axis] *= -.5;
          }
        }
      });
    }
    draw(elapsed || 0);
  }
  update(0, 0);
  return { root, update, count };
}
