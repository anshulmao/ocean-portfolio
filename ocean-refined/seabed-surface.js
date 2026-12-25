import * as THREE from './vendor/three.module.min.js';
import { look, stylize } from './ocean-look.js';
import { valueTexture } from './shaders.js';

// The seabed's colour is settled by where it lies: tide marks, shoals, gravel banks, contact shade, rock strata, the
// cave's gloom and the vent field never change. They are drawn once from above, on the seabed's own lattice, into two
// maps. A pixel then works out only what needs its own grid or the clock: ripple lines, grains, pebbles, the seams of
// a rock face and the light. That is four texture reads for the bed where the same colour takes eleven.
//
//   bed    rgb: square root of the settled colour over BED_RANGE.  a: gravel
//   field  r: tide.  g: shoal.  b: phase of the ripple lines.  a: talus, the broad strata of a rock face
//   grit   a tile of fine grain. r: 32 cells a side (flecks of shell; the seams of a rock face, read wider),
//          g: 160 cells (sand grains), b: 256 (pores), a: 18 (patina)
const BED_RANGE = 1.5;
// The part of the lattice a diver can come near. The coarse skirt round it (see SEABED_SKIRT in reef.js) is only seen from
// afar, while a diver breaks the surface and the haze is thin: it is squeezed into a narrow border of the maps.
const FRAME = { x: -216, z: -254, width: 344, depth: 360 };
const GRIT_CELLS = 18;

const f = value => value.toFixed(4);
const colour = hex => { const c = new THREE.Color(hex); return `vec3(${f(c.r)}, ${f(c.g)}, ${f(c.b)})`; };

// A vertex's place in the maps. Worked out per vertex when the maps are drawn and when they are read, so both agree.
const seat = /* glsl */ `vec2 seat(vec2 at) {
  vec2 t = (at - vec2(${f(FRAME.x)}, ${f(FRAME.z)})) / vec2(${f(FRAME.width)}, ${f(FRAME.depth)}), inner = clamp(t, 0., 1.);
  return .03 + .94 * inner + .062 * (t - inner);
}`;

const mapVertex = /* glsl */ `
in vec3 position; in vec3 normal;
uniform highp int uMap;
out vec3 vAt; out vec3 vUp; out vec2 vTile;
${seat}
void main() {
  vAt = position; vUp = normal;
  vTile = uMap == 2 ? position.xy + .5 : seat(position.xz);
  gl_Position = vec4(vTile * 2.0 - 1.0, 0.0, 1.0);
}`;

const mapFragment = /* glsl */ `
precision highp float; precision highp int;
uniform sampler2D uValue, uGrain, uContacts; uniform int uMap;
in vec3 vAt; in vec3 vUp; in vec2 vTile;
out vec4 map;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x), mix(hash(cell + vec2(0.0, 1.0)), hash(cell + 1.0), f.x), f.y);
}
float patina(vec2 uv) {
  vec2 at = uv * float(${GRIT_CELLS}) - .5, f = fract(at);
  ivec2 a = (ivec2(floor(at)) + ${GRIT_CELLS}) % ${GRIT_CELLS}, b = (a + 1) % ${GRIT_CELLS};
  return mix(mix(texelFetch(uGrain, a, 0).r, texelFetch(uGrain, ivec2(b.x, a.y), 0).r, f.x),
    mix(texelFetch(uGrain, ivec2(a.x, b.y), 0).r, texelFetch(uGrain, b, 0).r, f.x), f.y);
}
void main() {
  if (uMap == 2) {
    map = vec4(textureLod(uValue, vTile, 0.).r, textureLod(uValue, vTile * 5., 0.).r, textureLod(uGrain, vTile * 2., 0.).r, patina(vTile));
    return;
  }
  vec2 p = vAt.xz;
  // Two broad noise fields 13-18 m across and the soft ripples they bend.
  float broadMottle = noise(p * .075), rippleWarp = noise(p * .055 + 19.);
  float softRipples = sin(p.x * .31 + p.y * .23 + (rippleWarp - .5) * 2.) * sin(p.x * -.17 + p.y * .29 + broadMottle * 1.2);
  float mottle = broadMottle * 1.7;
  float fineMottle = texture(uValue, (p * .31 + mottle) * .03125).r;
  // Wave ripples settle into sheltered sand. Exposed banks carry shell
  // fragments and darker gravel, with soft transitions between patches.
  vec2 shoreUV = p * .0038;
  float tide = texture(uValue, shoreUV + vec2(.52, .31)).r;
  float shoal = texture(uValue, shoreUV * 2.7 + fineMottle * .012).r;
  vec3 slope = abs(normalize(vUp));
  float bank = 1. - smoothstep(.58, .968, slope.y);
  float talus = texture(uValue, vec2(mix(p.x, p.y, step(slope.z, slope.x)), vAt.y) * .009).r;
  if (uMap == 1) {
    map = vec4(tide, shoal, ((rippleWarp - .5) * 9. + broadMottle * 4. + fineMottle * 1.8 + 4.5) / 15., talus);
    return;
  }
  float occlusion = texture(uContacts, (p + vec2(120., 155.)) / 240.).r;
  float drift = smoothstep(.24, .72, .52 * tide + .48 * shoal);
  float outcrop = smoothstep(.18, .9, bank + .28 * (talus - .5));
  float gravel = mix(clamp(.74 * bank + .78 * smoothstep(.6, .88, shoal + .24 * (fineMottle - .5)), 0., 1.), .18, outcrop);
  // Sand on the shelf, a cooler slope, the abyss.
  vec3 sand = mix(mix(${colour('#f2dfba')}, ${colour('#aec7b9')}, smoothstep(16., 30., -vAt.y)), ${colour('#718da4')}, smoothstep(17., 46., -vAt.y));
  sand *= 1. - vec3(.72, .62, .53) * occlusion;
  sand *= mix(mix(vec3(1.07, 1., .89), vec3(.79, .91, 1.02), drift), vec3(.48, .61, .64) * 1.025, gravel);
  sand *= .9 + .24 * shoal + .17 * (tide - .5);
  vec3 mineral = mix(vec3(.095, .162, .161), vec3(.33, .29, .222), smoothstep(.27, .82, talus)) * .95;
  vec3 bed = mix(sand, mineral * (1. - .72 * occlusion), outcrop);
  // The limestone cave's shade, with the light that falls through its roof.
  vec2 cavern = p - vec2(84., -53.);
  float curve = clamp(cavern.y / 23., -1., 1.) * 3.14159265;
  float axis = cavern.x - 7.4 * sin(curve) - .76 * sin(2. * curve);
  float shadow = (1. - smoothstep(18., 25., abs(cavern.y))) * (1. - smoothstep(8., 12., abs(axis)));
  bed *= mix(vec3(1.), vec3(.092, .153, .195) + vec3(.48, .81, .89) * .75 * exp(-dot(cavern, cavern) * .067), shadow);
  float ventBed = 1. - smoothstep(12., 25., length(p - vec2(-83., -82.)));
  bed *= mix(vec3(1.), vec3(.23, .19, .25), ventBed);
  bed *= .90 + broadMottle * .13 + softRipples * .04 + fineMottle * .07;
  // Patches of warmer, pinker coral sand and of cooler grey-green silt, following the broad mottle.
  bed *= mix(vec3(1.), vec3(1.05, .97, .93), smoothstep(1., 1.45, mottle));
  bed *= mix(vec3(1.), vec3(.9, .97, .96), 1. - smoothstep(.15, .55, mottle));
  map = vec4(sqrt(clamp(bed / ${f(BED_RANGE)}, 0., 1.)), gravel);
}`;

const bedColour = /* glsl */ `#include <color_fragment>
vec4 bed = texture2D(uSandBed, vSandUV.xy), field = texture2D(uSandField, vSandUV.xy);
vec3 slopeN = abs(normalize(vNormal) * mat3(viewMatrix));
float bank = 1. - smoothstep(.58, .968, slopeN.y);
float gravel = bed.a, talus = field.a;
float phase = dot(vSandP.xz, vec2(4.7, 2.4)) + field.b * 15. - 4.5 + field.r * 8.;
float crossSea = dot(vSandP.xz, vec2(-2.6, 5.3)) + field.g * 4.8 + field.b * 7.8 - 2.8;
float ripple = mix(.048 * sin(crossSea), .069 * sin(phase) - .024 * cos(2. * phase), smoothstep(.24, .72, .52 * field.r + .48 * field.g));
ripple *= (1. - smoothstep(.62, 2.75, fwidth(phase))) * (1. - bank) * smoothstep(.32, .73, field.r);
vec4 grit = texture2D(uSandGrit, (vSandP.xz + (bank > .5 ? vec2(.63, -.81) * vSandP.y : vec2(0.))) * .21 + field.gr * vec2(.13, .12));
vec3 settled = vec3((1. + ripple + (grit.g - .5) * .13 * (1. - bank)) * (1. + (grit.r - .5) * gravel * (.17 + .416 / (1. - .4 * gravel))));
// A rock face shows its strata: thin dark seams and a crust, read along the face and not from above.
vec2 rock = texture2D(uSandGrit, vec2(mix(vSandP.x, vSandP.z, step(slopeN.z, slopeN.x)), vSandP.y) * .032 + .046 * talus).rb;
const vec3 slate = vec3(.095, .162, .161), rust = vec3(.33, .29, .222);
vec3 strata = mix(slate, rust, smoothstep(.27, .82, talus + .3 * (rock.r - .5))) / mix(slate, rust, smoothstep(.27, .82, talus));
strata *= (.51 + .58 * rock.r + .3 * rock.g - .22 * (1. - smoothstep(.025, .11, abs(rock.r - .44)))) / .95;
diffuseColor.rgb *= bed.rgb * bed.rgb * ${f(BED_RANGE)} * mix(settled, strata, smoothstep(.18, .9, bank + .28 * (talus - .5)));
diffuseColor.rgb *= 1. + .19 * (grit.a - .5) + .15 * (grit.b - .5);
// The light through the cave's roof moves with the swell above it.
diffuseColor.rgb *= 1. + vSandUV.z * sin(phase + uLookTime * 1.3);
// Grains: in about one cell in four of a 40 cm grid a dark pebble or a pale fleck of shell, faded out where a cell is
// smaller than a few pixels so it never shimmers.
vec2 grainP = vSandP.xz * 2.5, grainCell = floor(grainP);
float grainHash = fract(sin(dot(grainCell, vec2(41.31, 289.17))) * 15731.743);
vec2 grainAt = vec2(fract(grainHash * 7.31), fract(grainHash * 13.17)) - .5;
float grain = (1. - smoothstep(.07, .13 + grainHash * .1, length(fract(grainP) - .5 - grainAt * .5))) * step(.93 - .4 * gravel, grainHash) * (1. - bank);
grain *= 1. - smoothstep(.25, .6, fwidth(grainP.x) + fwidth(grainP.y));
diffuseColor.rgb *= 1. - grain * (grainHash > .9 ? -.14 : .2);`;

/**
 * The seabed's mesh. geometry: the sculpted lattice (positions and normals). contacts: the footprints of the reef's
 * grounded colonies (see sandContacts in reef.js); it is let go once the maps are drawn.
 */
export function createSeabed(geometry, contacts, { economy = false } = {}) {
  const target = (size, wrap) => {
    const map = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    map.texture.wrapS = map.texture.wrapT = wrap;
    return map;
  };
  const targets = [target(economy ? 1024 : 1536, THREE.ClampToEdgeWrapping), target(economy ? 512 : 768, THREE.ClampToEdgeWrapping), target(512, THREE.RepeatWrapping)];
  const material = new THREE.MeshStandardMaterial({ roughness: .93, metalness: 0 });
  material.onBeforeCompile = shader => {
    shader.uniforms.uSandBed = { value: targets[0].texture };
    shader.uniforms.uSandField = { value: targets[1].texture };
    shader.uniforms.uSandGrit = { value: targets[2].texture };
    shader.vertexShader = `varying vec3 vSandP; varying vec3 vSandUV;\n${seat}\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
vSandP = transformed;
float cavePool = exp(-dot(transformed.xz - vec2(84., -53.), transformed.xz - vec2(84., -53.)) * .067);
vSandUV = vec3(seat(transformed.xz), 1.25 * cavePool / (1. + 3.75 * cavePool));`);
    shader.fragmentShader = `varying vec3 vSandP; varying vec3 vSandUV; uniform sampler2D uSandBed, uSandField, uSandGrit;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', bedColour);
  };
  material.customProgramCacheKey = () => 'seabed-maps-v2';
  stylize(material, { toon: .14, rim: .05, caustics: 1.25, glow: true, grain: false });
  material.addEventListener('dispose', () => targets.forEach(map => map.dispose()));
  const sand = new THREE.Mesh(geometry, material);

  // Raw, so that the program compiled ahead with the rest of the reef is the one the maps are drawn with: any other
  // material's program also depends on the target it is drawn into.
  const mapMaterial = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    uniforms: { uMap: { value: 0 }, uValue: { value: valueTexture() }, uGrain: look.uLookGrain, uContacts: { value: contacts } },
    vertexShader: mapVertex, fragmentShader: mapFragment });
  const maps = new THREE.Mesh(geometry, mapMaterial), tile = new THREE.PlaneGeometry();
  maps.name = 'Seabed maps'; maps.visible = false; maps.frustumCulled = false; sand.add(maps);
  // Drawn ahead of the seabed's first draw, whenever that comes: the warm-up at the surface, or a dive that went first.
  sand.onBeforeRender = renderer => {
    sand.onBeforeRender = THREE.Object3D.prototype.onBeforeRender;
    sand.remove(maps); maps.visible = true;
    const before = renderer.getRenderTarget(), camera = new THREE.Camera();
    targets.forEach((map, index) => {
      mapMaterial.uniforms.uMap.value = index; maps.geometry = index === 2 ? tile : geometry;
      renderer.setRenderTarget(map); renderer.render(maps, camera);
    });
    renderer.setRenderTarget(before);
    mapMaterial.dispose(); tile.dispose(); contacts.dispose();
  };
  return sand;
}
