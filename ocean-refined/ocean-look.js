import * as THREE from './vendor/three.module.min.js';
import { bloomUniforms, responseGLSL } from './bioluminescence.js';
import { waterColumnGLSL } from './water-column.js';
export { backdropGLSL, transmissionGLSL, waterColumnGLSL } from './water-column.js';

// One shared look for every lit surface in the ocean: soft directional shading,
// a cool rim, projected caustics and water that absorbs colour with distance
// before fading into the same backdrop the sky dome paints. Procedural and
// imported models pass through the same treatment, so they read as one world.
export const look = {
  uLookTime: { value: 0 },
  uLookNight: { value: 0 },
  uLookUnder: { value: 0 },
  uLookLight: { value: 1 },
  uLookDepth: { value: 0 },
  uLookBrightness: { value: 0 },
  // Water clarity (settings: waterClarity / 100): the haze is worked out over the distance divided by it, so 1.25 sees 25% further.
  uLookClarity: { value: 1 },
  uLookSun: { value: new THREE.Vector3(0, 1, 0) }
};

// Caustics are baked once into a small tiling texture. Two scrolling
// samples, combined with min(), read as moving light for two texture reads
// per pixel; the analytic version cost about 20 ms a frame on a laptop GPU.
// The second channel holds soft pools of light a metre across, so the same
// two reads also give the light that swells gather and spread.
// The daytime surface cannot show caustics. Generate these same pixels
// in the reef's build queue, not while both the main page and shore worker
// are trying to produce the first visible frame.
export function* prepareWaterLookIfNeeded(size = 256) {
  if(look.uLookCausticMap.value)return;
  const data = new Uint8Array(size * size * 2), TAU = Math.PI * 2, time = 1.7, pools = noiseCells(10, 517);
  for (let y = 0; y < size; y++) {
    if (y && y % 4 === 0) yield 2;
    for (let x = 0; x < size; x++) {
    const px = x / size * TAU - 250, py = y / size * TAU - 250;
    let ix = px, iy = py, c = 1;
    for (let n = 0; n < 3; n++) {
      const s = time * (1 - 3.5 / (n + 1));
      const nx = px + Math.cos(s - ix) + Math.sin(s + iy), ny = py + Math.sin(s - iy) + Math.cos(s + ix);
      ix = nx; iy = ny;
      c += 1 / Math.hypot(px / (Math.sin(ix + s) * 200), py / (Math.cos(iy + s) * 200));
    }
    c = 1.17 - Math.pow(c / 3, 1.4);
    data[(y * size + x) * 2] = Math.min(255, Math.sqrt(Math.pow(Math.abs(c), 8)) * 255);
    data[(y * size + x) * 2 + 1] = pools(x / size, y / size);
    }
  }
  look.uLookCausticMap.value=tiled(data, size, THREE.RGFormat);
}
look.uLookCausticMap = { value: null };

function tiled(data, size, format) {
  const texture = new THREE.DataTexture(data, size, size, format, THREE.UnsignedByteType);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}
function* noiseBytes(seed) { while (true) { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; yield seed >>> 24; } }
// A tile of cells x cells random values, blended between them: 0..255 at (u, v) in 0..1.
function noiseCells(cells, seed) {
  const bytes = noiseBytes(seed), lattice = Array.from({ length: cells * cells }, () => bytes.next().value);
  return (u, v) => {
    const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const a = j % cells * cells, b = (j + 1) % cells * cells, c = i % cells, d = (i + 1) % cells;
    return (lattice[a + c] * (1 - fx) + lattice[a + d] * fx) * (1 - fy) + (lattice[b + c] * (1 - fx) + lattice[b + d] * fx) * fy;
  };
}
// Tileable pigment in bind space stays attached to swimming and skinned meshes: soft patches a quarter of a metre
// across (r) and two-centimetre pores (g), in one read.
const PIGMENT_TILE = 5.5;
function pigmentTexture(size = 256) {
  const data = new Uint8Array(size * size * 2), pores = noiseBytes(91), patches = noiseCells(22, 3607);
  for (let i = 0; i < size * size; i++) {
    data[i * 2] = patches(i % size / size, Math.floor(i / size) / size);
    data[i * 2 + 1] = pores.next().value;
  }
  return tiled(data, size, THREE.RGFormat);
}
look.uLookPigment = { value: pigmentTexture() };
// The same grain at a scale of the reader's choosing: the cave's limestone and the seabed's maps.
look.uLookGrain = { value: tiled(Uint8Array.from({ length: 128 * 128 }, (bytes => () => bytes.next().value)(noiseBytes(91))), 128, THREE.RedFormat) };

const causticGLSL = /* glsl */ `
uniform sampler2D uLookCausticMap; uniform sampler2D uLookPigment;
// x: the narrow caustic lines. y: how far the swells gather (+) or spread (-) the light here.
vec2 lookCaustic(vec2 uv, float t) {
  vec2 a = texture2D(uLookCausticMap, uv + vec2(t * .021, t * .013)).rg;
  vec2 b = texture2D(uLookCausticMap, uv * 1.31 + vec2(-t * .017, t * .019) + .37).rg;
  float focus = .55 * a.r + .45 * b.r;
  return vec2(focus * focus * 1.85 + a.r * b.r * 1.1, (a.g + b.g - 1.) * .34);
}
`;

// Local accent glows (bioluminescent polyps) are lit per vertex. Real point
// lights cost every lit pixel in the scene; these cost a few vertex operations,
// and only on the surfaces within their reach: with half a million triangles
// in view, the vertex stage is over half of the frame on an integrated GPU, and
// running four glows on every vertex of the reef was a fifth of that. A mesh
// asks for them by variant (see stylize): 'vertex' where it stands inside a
// glow's reach, 'flat' for one that moves and takes a single colour, summed
// where it is, from whoever moves it.
const GLOWS = 4;
const glowSources = [];
look.uLookGlowPos = { value: Array.from({ length: GLOWS }, () => new THREE.Vector4(0, 0, 0, 1)) };
look.uLookGlowColor = { value: Array.from({ length: GLOWS }, () => new THREE.Color(0, 0, 0)) };
/** sources: [{ x, y, z, color, intensity, distance }], matching a PointLight with decay 2. */
export function setLookGlows(sources = []) {
  glowSources.length = 0;
  for (let i = 0; i < GLOWS; i++) {
    const source = sources[i];
    look.uLookGlowPos.value[i].set(source?.x ?? 0, source?.y ?? 0, source?.z ?? 0, source?.distance ?? 1);
    look.uLookGlowColor.value[i].set(source?.color ?? '#000000').multiplyScalar(source ? source.intensity / Math.PI : 0);
    if (source) glowSources.push({ position: new THREE.Vector3(source.x, source.y, source.z), distance: source.distance, color: look.uLookGlowColor.value[i] });
  }
}
/** Does a sphere reach into any glow? */
export function nearLookGlow(center, radius = 0) {
  return glowSources.some(source => source.position.distanceTo(center) < source.distance + radius);
}
/** The glows' light at a point, on a surface half turned to them: what a 'flat' material is given. */
export function lookGlowAt(point, target) {
  target.setRGB(0, 0, 0);
  for (const source of glowSources) {
    const d2 = Math.max(source.position.distanceToSquared(point), .01), fall = d2 / (source.distance * source.distance), reach = Math.max(0, 1 - fall * fall);
    if (reach > 0) { const k = reach * reach / d2 * .5; target.r += source.color.r * k; target.g += source.color.g * k; target.b += source.color.b * k; }
  }
  return target;
}

const lookShared = glow => /* glsl */ `
uniform float uLookTime; uniform float uLookNight; uniform float uLookUnder; uniform float uLookLight; uniform float uLookDepth; uniform float uLookBrightness; uniform float uLookClarity; uniform vec3 uLookSun;
// Haze: rgb, and how wet the point is. Uv: the caustics' (xy) and the pigment's (zw).
varying vec4 vLookAbsorb; varying vec4 vLookHaze; varying vec4 vLookUv;${glow === 'vertex' ? ' varying vec3 vLookGlow;' : ''}`;

// Water colour changes slowly across a surface, so absorption, haze and the
// backdrop are evaluated per vertex and interpolated; the fragment stage only
// blends them. Near the eye, where triangles are large, the haze weight is ~0.
// (Lighting stays per pixel: measured per vertex, with both faces of a sheet
// lit and the lamp's cone, it added twice to the vertex stage what it took
// off the pixels.)
const vertexWorld = glow => /* glsl */ `#include <project_vertex>
vec4 lookWorldPosition = vec4(transformed, 1.0);
#ifdef USE_BATCHING
lookWorldPosition = batchingMatrix * lookWorldPosition;
#endif
#ifdef USE_INSTANCING
lookWorldPosition = instanceMatrix * lookWorldPosition;
#endif
vec3 lookWorld = (modelMatrix * lookWorldPosition).xyz;
vec3 lookRay = lookWorld - cameraPosition;
waterColumn(lookWorld, lookRay, vLookAbsorb.rgb, vLookHaze.rgb);
vLookAbsorb.w = exp(min(lookWorld.y, 0.0) * .04);
// The underwater look fades in across the surface.
vLookHaze.w = uLookUnder * (1.0 - smoothstep(-.2, .6, lookWorld.y));
vLookUv = vec4((lookWorld.xz - uLookSun.xz * (lookWorld.y / max(uLookSun.y, .35))) * .11, (position.xz + vec2(.63, -.81) * position.y) / ${PIGMENT_TILE.toFixed(2)});${glow === 'vertex' ? `
vec3 lookGlowN = inverseTransformDirection(transformedNormal, viewMatrix);
#ifdef DOUBLE_SIDED
// A two-sided sheet is lit on the side the eye sees, as a real light treats it.
if (dot(lookGlowN, lookRay) > 0.0) lookGlowN = -lookGlowN;
#endif
vLookGlow = vec3(0.0);
for (int i = 0; i < ${GLOWS}; i++) {
  vec3 lookTo = uLookGlowPos[i].xyz - lookWorld;
  float lookD2 = max(dot(lookTo, lookTo), .01), lookFall = lookD2 / (uLookGlowPos[i].w * uLookGlowPos[i].w);
  float lookFacing = dot(lookGlowN, lookTo) * inversesqrt(lookD2);
  float lookWindow = clamp(1.0 - lookFall * lookFall, 0.0, 1.0);
  vLookGlow += uLookGlowColor[i] * (lookWindow * lookWindow / lookD2 * max(lookFacing, 0.0));
}` : ''}`;

// The shading frame is the view's own: world up is read out of the view matrix, where the look used to turn the
// normal and the view ray into world space for every pixel.
const fragmentShade = (matte, glow, coral, characterFill) => /* glsl */ `
float lookUp = dot(normal, viewMatrix[1].xyz);
float lookWet = vLookHaze.w;
float lookEdge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
${matte ? `float lookEdge2 = lookEdge * lookEdge;
outgoingLight += lookDirect * (${SHEEN} * (.04 + .96 * lookEdge2 * lookEdge2 * lookEdge));` : ''}
${glow ? `outgoingLight += diffuseColor.rgb * ${glow === 'vertex' ? 'vLookGlow' : 'uLookGlowFlat'};` : ''}
${characterFill ? `// A wide, slightly elevated camera-side softbox. Lift remains shaped by normals and material color.
float characterKey = clamp(dot(normal, normalize(vViewPosition + vec3(-.22, .34, 0.) * length(vViewPosition))), 0., 1.);
outgoingLight += mix(diffuseColor.rgb, sqrt(max(diffuseColor.rgb, vec3(0.))), .43) *
  uLookCharacterFill * (.20 + .80 * characterKey);` : ''}
float lookLuma = dot(outgoingLight, vec3(.2126, .7152, .0722));
float lookBand = lookLuma * 7.0;
float lookStepped = (floor(lookBand) + smoothstep(.28, .72, fract(lookBand))) / 7.0;
outgoingLight *= mix(1.0, lookStepped / max(lookLuma, .0001), uLookToon * .22);
outgoingLight += mix(vec3(.60,.80,.86), vec3(.30,.70,.84), lookWet) * (lookEdge * lookEdge * lookEdge) * uLookRim * .52
  * (.2 + .8 * min(uLookLight, 1.0)) * (.4 + .6 * clamp(lookUp * .5 + .5, 0.0, 1.0));
if (lookWet > .001) {
  // Neutral fill illuminates the material's own diffuse color. It does not
  // recolor the water, change gamma, exposure or distance absorption.
  outgoingLight += diffuseColor.rgb * uLookBrightness * .36 * lookWet;
  outgoingLight *= 1.0 + uLookBrightness * .20 * lookWet;
  // Scattered light from the water itself lifts shadows toward its blue, bluer still with depth.
  outgoingLight += diffuseColor.rgb * mix(vec3(.20, .31, .37), vec3(.16, .29, .43), uLookDepth) * (.59 + .41 * lookUp) * min(uLookLight, 1.0) * lookWet;
  // Filter direct light through swells before adding the narrow caustic lines.
  vec2 causticUV=vLookUv.xy;
  causticUV+=.044*vec2(sin(causticUV.y*3.7+uLookTime*.45),cos(causticUV.x*2.7-uLookTime*.29));
  vec2 lookSwell = lookCaustic(causticUV, uLookTime);
  outgoingLight *= 1. + lookSwell.y * lookWet * vLookAbsorb.w * min(uLookLight, 1.);
  float lookMask = smoothstep(-.12, .62, lookUp) * vLookAbsorb.w * min(uLookLight, 1.2) * uLookCaustic * lookWet;
  outgoingLight += (diffuseColor.rgb * .79 + .028) * vec3(.82,.98,1.) * lookSwell.x * lookMask * 1.78;
  ${coral ? `
  // Fluorescent pigments pick up blue light even in shadow. Neutral sand
  // and limestone share these batches, so gate emission on chroma.
  float warmth = smoothstep(.055,.41,diffuseColor.r - min(diffuseColor.b,diffuseColor.g));
  float mint = smoothstep(.07,.36,diffuseColor.g - diffuseColor.r);
  float violet = smoothstep(.08,.42,diffuseColor.b - diffuseColor.g);
  float tips = .18 + .50 * max(0., lookUp) + .68 * lookEdge * lookEdge;
  vec3 pigment = warmth * vec3(.91,.119,.074) + mint * vec3(.02,.6,.53) + violet * vec3(.34,.14,.95);
  float polyps = smoothstep(.51,.75,lookPigment.r);
  float pulse = .5+.5*sin(uLookTime*1.32 + vLookUv.x*4. + vLookUv.y*6.);
  float living = max(warmth,max(mint,violet));
  outgoingLight += living * (vec3(.13,1.,.89)*vReefBloom + pigment*polyps*(.3+.64*pulse)) * tips;
  outgoingLight += pigment * tips * (.42 + .33*uLookDepth + .19*(1.-uLookLight));
  ` : ''}
  outgoingLight = mix(outgoingLight, outgoingLight * vLookAbsorb.rgb + vLookHaze.rgb, lookWet);
}
#include <opaque_fragment>`;

// Matte surfaces (coral, rock, sand, imported models) take the scene's lights as
// plain diffuse light. The physical model ran a full BRDF per light per pixel,
// about a quarter of the frame on an integrated GPU, and on a rough surface all
// it adds to the diffuse term is a sheen at grazing angles: that is kept as one
// Fresnel term over the summed direct light (see fragmentShade). Glossy
// materials keep the full model.
const fragmentMatte = /* glsl */ `
vec3 lookIrradiance = ambientLightColor, lookDirect = vec3(0.0);
#if NUM_HEMI_LIGHTS > 0
#pragma unroll_loop_start
for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
  lookIrradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], normal );
}
#pragma unroll_loop_end
#endif
#if NUM_DIR_LIGHTS > 0
#pragma unroll_loop_start
for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
  lookIrradiance += directionalLights[ i ].color * saturate( dot( normal, directionalLights[ i ].direction ) );
  lookDirect += directionalLights[ i ].color * saturate( dot( normal, directionalLights[ i ].direction ) * 4.0 );
}
#pragma unroll_loop_end
#endif
#if NUM_SPOT_LIGHTS > 0
IncidentLight lookBeam;
#pragma unroll_loop_start
for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
  // The dive lamp stays in the scene when it is off: taking it out would rebuild every program.
  if ( spotLights[ i ].color.g > 0.0 ) {
    getSpotLightInfo( spotLights[ i ], - vViewPosition, lookBeam );
    lookIrradiance += lookBeam.color * saturate( dot( normal, lookBeam.direction ) );
    lookDirect += lookBeam.color * saturate( dot( normal, lookBeam.direction ) * 4.0 );
  }
}
#pragma unroll_loop_end
#endif
#if NUM_POINT_LIGHTS > 0
IncidentLight lookPoint;
#pragma unroll_loop_start
for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
  getPointLightInfo( pointLights[ i ], - vViewPosition, lookPoint );
  lookIrradiance += lookPoint.color * saturate( dot( normal, lookPoint.direction ) );
  lookDirect += lookPoint.color * saturate( dot( normal, lookPoint.direction ) * 4.0 );
}
#pragma unroll_loop_end
#endif
reflectedLight.directDiffuse = lookIrradiance * diffuseColor.rgb * ( RECIPROCAL_PI * ( 1.0 - metalnessFactor ) );`;

// What the specular lobe of a rough surface came to at a grazing view, per unit of
// direct light: fitted against the physical model on the benchmark views, where
// the two now differ by under one grey level in 255 on average.
const SHEEN = '.07';

const fragmentTint = grain => /* glsl */ `#include <color_fragment>
diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.2126, .7152, .0722))), diffuseColor.rgb, uLookSaturation) * uLookTint;${grain ? `
vec2 lookPigment = texture2D(uLookPigment, vLookUv.zw).rg;
diffuseColor.rgb *= 1. + (.19 * (lookPigment.r - .5) + .15 * (lookPigment.g - .5)) * (1. - metalness);` : ''}`;

/**
 * Patch one MeshStandardMaterial. Existing onBeforeCompile hooks are kept.
 * toon: 0..1 strength of stepped shading. rim: edge light. caustics: 0..1.
 * tint/saturation harmonise imported textures with the reef palette.
 * glow: how the local glows reach it. false: not at all (most of the reef is out of their reach); 'vertex' (or true):
 * per vertex; 'flat': one colour for the whole surface, kept current in glowColor by the caller (see lookGlowAt).
 * grain: the pigment's patches and pores; false for a surface that brings its own (coral needs them for its polyps).
 */
export function stylize(material, { toon = .5, rim = .32, caustics = 1, tint = '#ffffff', saturation = 1, glow = false, glowColor = null, coral = false, characterFill = null, grain = true } = {}) {
  if (!material?.isMeshStandardMaterial || material.userData.oceanLook) return material;
  material.userData.oceanLook = true;
  // Under water the look paints its own haze and the scene fog is switched off (density 0), yet every pixel still
  // evaluated it. Only the orbit viewer, which looks at the reef from the air, needs it on these materials.
  if (!globalThis.oceanViewer) material.fog = false;
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
  const matte = !material.isMeshPhysicalMaterial && !material.envMap && !material.roughnessMap && !material.metalnessMap && material.roughness >= .5 && material.metalness <= .1;
  const glows = glow === true ? 'vertex' : glow === 'flat' && !glowColor ? false : glow || false;
  const own = { uLookToon: { value: toon }, uLookRim: { value: rim }, uLookCaustic: { value: caustics },
    uLookTint: { value: new THREE.Color(tint) }, uLookSaturation: { value: saturation } };
  if (glows === 'flat') own.uLookGlowFlat = { value: glowColor };
  if (characterFill) own.uLookCharacterFill = { value: characterFill };
  material.userData.lookUniforms = own;
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    Object.assign(shader.uniforms, look, own);
    if(coral)Object.assign(shader.uniforms,bloomUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${lookShared(glows)}
${coral ? responseGLSL + 'varying float vReefBloom;' : ''}
${glows === 'vertex' ? `uniform vec4 uLookGlowPos[${GLOWS}]; uniform vec3 uLookGlowColor[${GLOWS}];` : ''}
${waterColumnGLSL}`)
      .replace('#include <project_vertex>', vertexWorld(glows) + (coral ? `
        vReefBloom = bloomAt(lookWorld,uLookTime) + .37*(1.-smoothstep(.6,3.1,distance(uSwimmerPosition,lookWorld)));` : ''));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${lookShared(glows)}
${coral ? 'varying float vReefBloom;' : ''}
uniform float uLookToon; uniform float uLookRim; uniform float uLookCaustic; uniform vec3 uLookTint; uniform float uLookSaturation;${glows === 'flat' ? ' uniform vec3 uLookGlowFlat;' : ''}
${characterFill ? 'uniform vec3 uLookCharacterFill;' : ''}
${causticGLSL}`)
      .replace('#include <color_fragment>', fragmentTint(grain))
      .replace('#include <opaque_fragment>', fragmentShade(matte, glows, coral, characterFill));
    if (matte) shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_fragment>', fragmentMatte).replace('#include <lights_fragment_begin>', '')
      .replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '');
  };
  material.customProgramCacheKey = () => `${previousKey ? previousKey.call(material) : ''}|ocean-look-v15${coral ? 'c' : ''}${matte ? 'm' : 'g'}${glows ? glows[0] : ''}${characterFill ? 'f' : ''}${grain ? '' : 'p'}`;
  material.needsUpdate = true;
  return material;
}

const stylizedMeshes = (object, visit) => object?.traverse(node => {
  if (!node.isMesh && !node.isSkinnedMesh) return;
  for (const material of Array.isArray(node.material) ? node.material : [node.material]) if (material) visit(material, node);
});
// glow: 'near' gives the glows to the materials of the meshes standing within their reach, and to no others.
const sphere = new THREE.Sphere();
function glowChoice(object, options) {
  if (options.glow !== 'near') return () => options.glow;
  const lit = new Set();
  object?.updateWorldMatrix(true, true);
  stylizedMeshes(object, (material, node) => {
    if (lit.has(material) || node.isInstancedMesh || !node.geometry) return;
    if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
    sphere.copy(node.geometry.boundingSphere).applyMatrix4(node.matrixWorld);
    if (nearLookGlow(sphere.center, sphere.radius)) lit.add(material);
  });
  return material => lit.has(material) ? 'vertex' : false;
}

/** Apply the look to every standard material beneath an object. */
export function stylizeTree(object, options = {}) {
  const glow = glowChoice(object, options);
  stylizedMeshes(object, material => stylize(material, { ...options, glow: glow(material) }));
  return object;
}

/**
 * Preserve authored relief, occlusion and metal maps while tempering mirror finishes.
 */
export function stylizeImported(object, options = {}) {
  const glow = glowChoice(object, options);
  stylizedMeshes(object, material => {
    if (!material.isMeshStandardMaterial || material.userData.oceanLook) return;
    material.metalness = Math.min(material.metalness, .52);
    material.roughness = Math.max(material.roughness, .42);
    stylize(material, { toon: .6, rim: .36, saturation: 1.09, ...options, glow: glow(material) });
  });
  return object;
}
