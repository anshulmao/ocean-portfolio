import * as THREE from './vendor/three.module.min.js';
import { backdropGLSL } from './water-column.js';

// Sea state, written only by weather.js. The CPU wave function below and the
// water shader (uSea, uSeaTime) read the same numbers, so the diver, bubbles
// and boats ride the surface that is drawn, calm or stormy.
export const sea = { gain: 1, chop: 1, swell: 0, shift: 0 };

// Shared analytic waves keep the water, diver and bubbles in the same world.
export function waveHeight(x, z, time) {
  const t = time + sea.shift;
  return sea.gain * (.22 * Math.sin(x * .38 + z * .2 + t * .65) + .13 * Math.sin(x * -.22 + z * .52 + t * .86))
    + sea.chop * (.065 * Math.sin(x * .9 + z * .68 + t * 1.1) + .035 * Math.sin(x * 1.72 - z * 1.36 + t * 1.3))
    + sea.swell * (.62 * Math.sin(x * .105 + z * .062 + t * .46) + .38 * Math.sin(x * -.071 + z * .151 + t * .58));
}

// Four tiling fbm fields baked once (r, g: cloud density and shading, b: cirrus,
// a: broad storm masses). One read replaces a four-octave fbm per pixel, which
// was the main cost of the surface view on an integrated GPU.
let noiseMap = null;
function noiseTexture(size = 512, cells = 32) {
  const data = new Uint8Array(size * size * 4), octaves = [4, 4, 4, 2];
  let seed = 9173;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  for (let channel = 0; channel < 4; channel++) {
    const field = new Float32Array(size * size);
    let weight = .5;
    for (let octave = 0; octave < octaves[channel]; octave++, weight *= .5) {
      const n = (channel === 3 ? cells / 4 : cells) << octave, lattice = new Float32Array(n * n);
      for (let i = 0; i < lattice.length; i++) lattice[i] = random();
      // The column terms are the same on every row: worked out once per octave (the same numbers, so the same texture).
      const left = new Int32Array(size), right = new Int32Array(size), blend = new Float64Array(size);
      for (let x = 0; x < size; x++) { const fx = x / size * n, ix = fx | 0; let ux = fx - ix; ux = ux * ux * (3 - 2 * ux); left[x] = ix; right[x] = (ix + 1) % n; blend[x] = ux; }
      for (let y = 0; y < size; y++) {
        const fy = y / size * n, iy = fy | 0, y1 = (iy + 1) % n, row = iy * n, next = y1 * n, o = y * size;
        let uy = fy - iy; uy = uy * uy * (3 - 2 * uy);
        for (let x = 0; x < size; x++) {
          const ix = left[x], x1 = right[x], ux = blend[x];
          const a = lattice[row + ix], b = lattice[row + x1], c = lattice[next + ix], d = lattice[next + x1];
          field[o + x] += weight * (a + (b - a) * ux + (c - a + (a - b - c + d) * ux) * uy);
        }
      }
    }
    // The two-octave channel is rescaled to the range of the others.
    const scale = channel === 3 ? 255 * .9375 / .75 : 255;
    for (let i = 0; i < field.length; i++) data[i * 4 + channel] = Math.min(255, field[i] * scale);
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}

// One octave of tiling value noise (32 cells): a read where the water and the
// sand hashed four lattice corners per pixel.
let valueMap = null;
export function valueTexture(size = 256, cells = 32) {
  if (valueMap) return valueMap;
  const data = new Uint8Array(size * size), lattice = new Float32Array(cells * cells);
  let seed = 4471;
  for (let i = 0; i < lattice.length; i++) lattice[i] = (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  for (let y = 0; y < size; y++) {
    const fy = y / size * cells, iy = fy | 0, y1 = (iy + 1) % cells;
    let uy = fy - iy; uy = uy * uy * (3 - 2 * uy);
    for (let x = 0; x < size; x++) {
      const fx = x / size * cells, ix = fx | 0, x1 = (ix + 1) % cells;
      let ux = fx - ix; ux = ux * ux * (3 - 2 * ux);
      const a = lattice[iy * cells + ix], b = lattice[iy * cells + x1], c = lattice[y1 * cells + ix], d = lattice[y1 * cells + x1];
      data[y * size + x] = Math.min(255, (a + (b - a) * ux + (c - a + (a - b - c + d) * ux) * uy) * 256);
    }
  }
  valueMap = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  valueMap.wrapS = valueMap.wrapT = THREE.RepeatWrapping;
  valueMap.magFilter = THREE.LinearFilter; valueMap.minFilter = THREE.LinearMipmapLinearFilter;
  valueMap.generateMipmaps = true; valueMap.needsUpdate = true;
  return valueMap;
}

// Distant cumulus grows vertically above a common condensation level.
// Bake the rounded lobes once in azimuth/elevation space. Store thickness,
// light on the crown and the side normal for the moving sun.
let cloudBank;
function cumulusBank(){
  const width=2048,height=160,scale=width/(2*Math.PI);
  const pixels=new Uint8Array(width*height*4);
  let seed=1509;
  const random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  function puff(cx,cy,r,aspect){
    const ry=r*aspect;
    for(let y=Math.max(1,Math.floor(cy-ry));y<=Math.min(height-1,cy+ry);y++){
      const v=(y-cy)/ry;
      for(let x=Math.floor(cx-r);x<=cx+r;x++){
        const u=(x-cx)/r,d=1-u*u-v*v;
        if(d<=0)continue;
        const index=4*(y*width+((x+width)%width));
        const z=Math.sqrt(d),density=Math.min(255,z*r*18);
        const shade=Math.min(255,66+83*v+58*z+Math.min(44,y*.57));
        const mix=Math.min(1,density/112);
        pixels[index]=Math.max(pixels[index],density);
        pixels[index+1]+=(shade-pixels[index+1])*mix;
        pixels[index+2]+=(127+u*126-pixels[index+2])*mix;
        pixels[index+3]=255;
      }
    }
  }
  for(const [bearing,top,span] of [[-.58,.115,.29],[-.28,.067,.17],[.048,.092,.24],[.41,.30,.47],[.76,.17,.39],
    [1.2,.26,.61],[1.78,.125,.35],[2.29,.32,.63],[2.83,.13,.36],[3.24,.23,.42],[3.86,.16,.52],[4.25,.34,.59],[5.06,.24,.71]]){
    const floor=.035+random()*.038;
    for(let j=0;j<26;j++){
      const u=random()-.5,r=span*(.05+random()*.155);
      const x=bearing+u*span,y=floor+Math.max(0,top-floor-r)*(1-4*u*u)*(.43+.57*random());
      puff(x*scale,y*scale,r*scale,.75+random()*.36);
      for(let k=0;k<6;k++){
        const a=random()*Math.PI;
        puff((x+r*.82*Math.cos(a))*scale,(y+r*.71*Math.sin(a))*scale,r*scale*(.14+.26*random()),.9);
      }
    }
  }
  const map=new THREE.DataTexture(pixels,width,height);
  map.wrapS=THREE.RepeatWrapping;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

// Worker and main-thread fallback share the exact same noise fields.
export function surfaceFields(){
  return [noiseTexture(),valueTexture(),cumulusBank()].map(t=>t.image.data);
}
export function installSurfaceFields([noise,values,bank]){
  function field(data,width,height,format=THREE.RGBAFormat){
    const map=new THREE.DataTexture(data,width,height,format);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
    map.generateMipmaps=true;map.needsUpdate=true;
    return map;
  }
  noiseMap=field(noise,512,512);
  valueMap=field(values,256,256,THREE.RedFormat);
  cloudBank=field(bank,2048,160);cloudBank.wrapT=THREE.ClampToEdgeWrapping;
}

// Every shader here reads these; they must exist before the first compile.
// Defaults describe clear weather, so a scene without weather.js is unchanged.
export function weatherUniforms(uniforms) {
  uniforms.uWeather ??= { value: new THREE.Vector4(0, .18, 0, 0) }; // rain, wind, storm, overcast
  uniforms.uSea ??= { value: new THREE.Vector4(1, 1, 0, 0) }; // swell gain, chop gain, storm swell (m), foam
  uniforms.uSeaTime ??= { value: 0 };
  uniforms.uSeaFocus ??= { value: new THREE.Vector2(0, -45) };
  uniforms.uWind ??= { value: new THREE.Vector2(-.885, -.466) };
  uniforms.uCloudDrift ??= { value: new THREE.Vector2() };
  uniforms.uCloudOffset ??= { value: new THREE.Vector2() }; // metres, read by the cumulus field
  // Cloud variety (see skyDetail). cloudVisit holds what each visit draws; weather.js turns it, with the drift, into
  // the uniforms below once a frame so the dome does not. uCumulus, uCirrus: the cumulus and cirrus fields' texture
  // coordinates from the ray's projection onto the cloud plane, as a 2x2 matrix (xy, zw: its columns); uCloudShift:
  // their offsets (xy, zw). Shape: mip bias of the cumulus field, cirrus amount, coverage bias. Climate: offset of the
  // coverage field.
  uniforms.cloudVisit ??= { value: { turn: 0, offset: new THREE.Vector2(), scale: .025, streak: 0, cirrusOffset: new THREE.Vector2() } };
  uniforms.uCumulus ??= { value: new THREE.Vector4(.06, 0, 0, .06) };
  uniforms.uCirrus ??= { value: new THREE.Vector4(.0072, 0, .0036, .138) };
  uniforms.uCloudShift ??= { value: new THREE.Vector4() };
  uniforms.uCloudShape ??= { value: new THREE.Vector4(0, 1, 0, 0) };
  uniforms.uCloudClimate ??= { value: new THREE.Vector2() };
  uniforms.uFlash ??= { value: new THREE.Vector4(0, .4, -1, 0) };
  uniforms.uDeckLow ??= { value: new THREE.Vector3(.6, .65, .68) };
  uniforms.uDeckHigh ??= { value: new THREE.Vector3(.52, .57, .62) };
  uniforms.uNoiseMap ??= { value: noiseMap ??= noiseTexture() };
  uniforms.uCloudBank ??= {value:cloudBank??=cumulusBank()};
  uniforms.uValueMap ??= { value: valueTexture() };
  uniforms.uSkyMap ??= { value: null }; uniforms.uSeaMirror ??= { value: null }; // baked by the sky system, see skyMapFragment
  return uniforms;
}

const noise = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
`;

export const waveGLSL = /* glsl */ `
float wave(vec2 p) {
  float t=uSeaTime;
  return uSea.x*(.22*sin(dot(p,vec2(.38,.2))+t*.65)+.13*sin(dot(p,vec2(-.22,.52))+t*.86))
    +uSea.y*(.065*sin(dot(p,vec2(.9,.68))+t*1.1)+.035*sin(dot(p,vec2(1.72,-1.36))+t*1.3))
    +uSea.z*(.62*sin(dot(p,vec2(.105,.062))+t*.46)+.38*sin(dot(p,vec2(-.071,.151))+t*.58));
}
vec3 waterNormal(vec2 p) {
  float t=uSeaTime;
  vec2 d=uSea.x*(vec2(.38,.2)*.22*cos(dot(p,vec2(.38,.2))+t*.65)
    +vec2(-.22,.52)*.13*cos(dot(p,vec2(-.22,.52))+t*.86))
    +uSea.y*(vec2(.9,.68)*.065*cos(dot(p,vec2(.9,.68))+t*1.1)
    +vec2(1.72,-1.36)*.035*cos(dot(p,vec2(1.72,-1.36))+t*1.3)
    +vec2(2.8,1.9)*.016*cos(dot(p,vec2(2.8,1.9))+t*1.45)
    +vec2(-4.1,3.7)*.012*cos(dot(p,vec2(-4.1,3.7))+t*1.6)
    +vec2(7.2,-2.2)*.005*cos(dot(p,vec2(7.2,-2.2))+t*1.8))
    +uSea.z*(vec2(.105,.062)*.62*cos(dot(p,vec2(.105,.062))+t*.46)
    +vec2(-.071,.151)*.38*cos(dot(p,vec2(-.071,.151))+t*.58));
  return normalize(vec3(-d.x,1.0,-d.y));
}
`;

// Noise reads use an explicit mip level: an implicit one inside a branch makes
// the compiler evaluate both sides, and the branches here exist to skip work.
// (Small uniform-only branches are flattened by the D3D compiler anyway: what
// must really be skipped is a separate program, see SKY_* and WATER_WEATHER.)
//
// The sky is split in two. skySmooth() is everything that varies slowly across
// it: gradient, twilight, overcast, the glow round sun and moon, the Milky Way.
// It is baked once a frame into uSkyMap, a small hemi-octahedral map stored as
// a square root, and the dome, the sea's reflection, the horizon haze and
// Snell's window read that map: one texture read where each evaluated the
// whole sky per pixel. skyDetail() adds what needs the pixel grid.
export const SKY_MAP = 256;
export const atmosphere = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform float uDive;
uniform float uDepth;
uniform vec3 uSun;
uniform vec3 uMoon;
uniform vec3 uMoonLight;
uniform float uMoonFraction;
uniform vec3 uMilkyWay;
uniform vec3 uGalacticAxis;
uniform vec2 uTwilight; // redness of the low sun and depth of the haze
uniform vec4 uComet;
uniform bool uMeteor;
uniform vec3 uTailAxis;
uniform vec3 uLookSun;
uniform float uSurfaceLight;
uniform vec4 uWeather;
uniform vec4 uSea;
uniform float uSeaTime;
uniform vec2 uSeaFocus;
uniform vec2 uWind;
uniform vec2 uCloudDrift;
uniform vec4 uCumulus;
uniform vec4 uCirrus;
uniform vec4 uCloudShift;
uniform vec4 uCloudShape;
uniform vec2 uCloudClimate;
uniform vec4 uFlash;
uniform vec3 uDeckLow;
uniform vec3 uDeckHigh;
uniform sampler2D uNoiseMap;
uniform sampler2D uCloudBank;
uniform sampler2D uValueMap;
uniform sampler2D uSkyMap;
${noise}
${backdropGLSL}
float valueNoise(vec2 p,float lod){return textureLod(uValueMap,p*.03125,lod).r;}
// The glow close round the sun: warm while it is low, a near-white blue once it is well up (on a deep blue sky a warm
// glow reads violet). skySmooth bakes it under the clouds and skyDetail puts back the share a cloud covers.
vec3 sunHalo(vec3 ray) {
  return mix(vec3(.65,.31,.076),vec3(.48,.56,.66),smoothstep(.12,.42,uSun.y))*pow(max(dot(ray,uSun),0.0),70.0)*(1.0-uNight)*(1.0-uWeather.w*.85);
}
float twilightStrength(){return smoothstep(-.21,-.045,uSun.y)*(1.-smoothstep(.04,.32,uSun.y));}
vec3 sunsetLight(){
  return mix(vec3(1.,.414,.084),vec3(1.,.124,.018),uTwilight.x);
}
vec3 skySmooth(vec3 ray) {
  float h=max(ray.y,0.0),over=uWeather.w,open=1.0-over;
  // A low sun keeps the soft cyan of morning and evening; once it is well up (about 7 to 25 degrees) the sky turns a
  // clear blue: light toward the horizon, a mid blue through the band the surface copy sits on (kept light enough for
  // its dark text), deep overhead. ACES flattens a pale sky to white, so these keep red low and let blue run past 1.
  float day=smoothstep(.12,.42,uSun.y);
  vec3 low=mix(vec3(.48,.70,.81),vec3(.055,.26,.48),pow(min(h*2.5,1.0),.55));
  vec3 high=mix(mix(vec3(.35,.71,1.08),vec3(.046,.306,1.19),smoothstep(0.,.26,h)),vec3(.008,.105,.48),smoothstep(.18,.76,h));
  vec3 color=mix(low,high,day);
  color+=vec3(.14,.085,.025)*pow(max(dot(ray,uSun),0.0),5.0)*(1.0-day*.7);
  vec3 midnight=mix(vec3(.015,.032,.058),vec3(.0018,.004,.009),smoothstep(0.,.62,h));
  midnight+=vec3(.011,.018,.019)*exp(-h*10.);
  color=mix(color,midnight,uNight);
  // Sunset light falls off quickly with elevation. Above the warm air
  // near the horizon, keep the same blue sky that led into the evening.
  float twilight=twilightStrength();
  float bearing=dot(normalize(vec3(ray.x,.03,ray.z)),normalize(vec3(uSun.x,.03,uSun.z)));
  float warmDirection=pow(max(bearing,0.),3.);
  float haze=uTwilight.y;
  float glow=exp(-h*mix(9.2,6.9,haze))*(.17+.83*warmDirection);
  vec3 sunset=mix(vec3(.26,.256,.185),vec3(.033,.10,.182),smoothstep(.02,.42,h));
  vec3 sunlight=sunsetLight();
  sunset=mix(sunset,sunlight*.62,min(1.,glow*1.9));
  sunset+=sunlight*glow*(.44+.21*haze);
  sunset+=vec3(.74,.345,.05)*exp(-h*22.)*warmDirection;
  sunset+=mix(vec3(1.,.59,.16),sunlight,.63)*pow(max(dot(ray,uSun),0.),55.)*.78;
  // Crepuscular rays fan out from the moving sun, fading before the zenith.
  vec3 tangent=ray-uSun*dot(ray,uSun);
  vec2 cone=vec2(dot(tangent,vec3(uSun.z,0.,-uSun.x)),tangent.y);
  float rayAngle=atan(abs(cone.y),cone.x+.00001);
  float beams=valueNoise(vec2(rayAngle*11.,uCloudDrift.x*.15),0.)-.5;
  sunset+=sunlight*.095*beams*warmDirection*smoothstep(.025,.14,h)*(1.-smoothstep(.16,.6,h));
  color=mix(color,sunset,twilight);
  // Overcast flattens the gradient into the weather's grey deck; lightning lifts it for a moment.
  color=mix(color,mix(uDeckLow,uDeckHigh,pow(min(h*3.0,1.0),.6)),over*.9);
  color+=vec3(.46,.54,.74)*uFlash.w*(.2+.8*pow(max(dot(ray,uFlash.xyz),0.0),3.0));
  color+=sunHalo(ray);
  color+=vec3(.11,.15,.22)*pow(max(dot(ray,uMoon),0.0),100.0)*uNight*uMoonFraction*open;
  // Work in the same rotating frame as the catalogue. Continuous coordinates
  // on the sphere keep the dust lanes joined across the azimuth seam.
  if(uNight>.22 && open>.02){
    float lat=dot(ray,uMilkyWay);
    vec2 disk=vec2(dot(ray,uGalacticAxis),dot(ray,cross(uMilkyWay,uGalacticAxis)));
    vec2 p=disk*(1.+lat);
    vec3 wisps=textureLod(uNoiseMap,p*.42,0.).rgb-.5;
    vec2 uv=p+.094*wisps.rg;
    float knots=valueNoise(uv*8.,0.)-.5;
    float grain=valueNoise(uv*28.,0.)-.5;
    float fold=lat+.098*wisps.r+.043*grain+.041*knots;
    float broad=exp(-fold*fold*28.);
    float lane=fold+.022*sin(disk.y*27.+wisps.g*6.)-.019;
    float ridge=exp(-abs(lane)*10.)*(1.-.98*exp(-lane*lane*1110.));
    float density=max(.02,.57+knots*.83+wisps.g*1.45+grain*.45);
    // Faint unresolved starlight. Let moonlight wash out the dust lanes.
    float moonlight=uMoonFraction*smoothstep(0.,.5,uMoon.y);
    float strength=smoothstep(.5,.96,uNight)*smoothstep(.025,.23,h)*(1.-smoothstep(.06,.7,over));
    vec3 dust=vec3(.019,.023,.028)*broad+vec3(.078,.08,.081)*ridge;
    color+=dust*density*strength*(1.-.62*moonlight);
  }
  return color;
}
vec2 skyUv(vec3 ray) {
  ray.y=max(ray.y,0.0);
  vec2 p=ray.xz/(abs(ray.x)+ray.y+abs(ray.z));
  return vec2(p.x+p.y,p.x-p.y)*${(.5 - .5 / SKY_MAP).toFixed(6)}+.5;
}
vec3 skyBase(vec3 ray) { vec3 c=textureLod(uSkyMap,skyUv(ray),0.0).rgb; return c*c*4.0; }
// The baked colour, and in w the cloud climate baked with it.
vec4 skyBaked(vec3 ray) { vec4 c=textureLod(uSkyMap,skyUv(ray),0.0); return vec4(c.rgb*c.rgb*4.0,c.a); }
vec3 skySun(vec3 color,vec3 ray) {
  float low=1.-smoothstep(.04,.22,uSun.y);
  vec3 sun=mix(vec3(3.8,2.5,1.05),vec3(7.4,5.2,1.71)*mix(vec3(1.,.55,.19),vec3(1.),smoothstep(-.005,.057,ray.y)),low);
  return mix(color,sun,smoothstep(.99974-.000045*low,.99984-.000045*low,dot(ray,uSun))*(1.-smoothstep(.12,.62,uWeather.w)));
}
// Where cumulus gathers on the sky just now, 0 (a few scattered puffs) to 1 (a bank): a broad field with its own slow
// drift (uCloudClimate) and a coverage that wanders over the visit (uCloudShape.z). It only varies over tens of degrees,
// so it is worked out in the bake and carried in the baked map's alpha: the dome reads it with the sky colour, free.
float cloudClimate(vec3 ray) {
  vec2 c=ray.xz/max(ray.y,.06)*.0192+uCloudClimate;
  float n=textureLod(uNoiseMap,c,0.0).a*.7+textureLod(uNoiseMap,c*2.3+vec2(.37,.61),0.0).r*.3;
  return smoothstep(.45,.70,n+uCloudShape.z);
}
vec3 cumulus(vec3 color,vec3 ray,float twilight,inout float transmission){
  if(ray.y>.46 || ray.y<=.0 || uWeather.w>.995)return color;
  float az=atan(-ray.x,ray.z)+uCloudDrift.x*.061;
  vec2 q=vec2(az,ray.y);
  vec3 roll=textureLod(uNoiseMap,vec2(sin(az),cos(az))*.69+ray.y*vec2(.52,-.71)+uCloudDrift*.014,0.).rgb-.47;
  vec2 warp=roll.rg*.064+(textureLod(uNoiseMap,ray.xy*3.2+uCloudDrift*.046,0.).gb-.47)*.018;
  vec3 bank=textureLod(uCloudBank,(q+warp)*vec2(.15915494,2.03718),0.).rgb;
  float face=dot(uSun.xz,vec2(-ray.z,ray.x));
  float shade=clamp(bank.g+.29*face*(bank.b-.5)+roll.b*.29-.095+.18*smoothstep(.06,.29,ray.y),0.,1.);
  float cover=smoothstep(.025,.08,ray.y+warp.y*.47)*smoothstep(.02,.95,bank.r);
  vec3 cloud=mix(vec3(.27,.43,.67),vec3(1.62,1.59,1.51),smoothstep(.19,.88,shade));
  float rim=smoothstep(.12,.8,shade+.18*(1.-cover));
  float facing=pow(max(dot(ray,uSun),0.),4.);
  vec3 evening=mix(vec3(.065,.076,.082),vec3(.214,.206,.185),rim);
  evening+=sunsetLight()*rim*rim*(.25+.82*facing);
  float silver=pow(max(dot(ray,uMoon),0.),9.)*uMoonFraction;
  vec3 nightCloud=mix(vec3(.004,.008,.014),vec3(.021,.033,.049),rim*rim);
  nightCloud+=vec3(.092,.124,.17)*silver*rim;
  cloud=mix(mix(cloud,nightCloud,uNight),evening,twilight);
  cover*=mix(.93,1.,uNight)*(1.-uWeather.w);
  transmission*=1.-cover;
  return mix(color,cloud,cover);
}
// The dome, star points and constellation guides sample exactly the same
// drifting clouds. The point shader only needs the remaining transmission.
vec3 skyClouds(vec3 color,vec3 ray,float climate,out float transmission) {
  float over=uWeather.w,open=1.0-over;
  float twilight=twilightStrength();
  transmission=1.;
  if(ray.y>.005) {
    vec2 base=ray.xz/max(ray.y,.035),p=base*2.4+uCloudDrift;
    float lod=max(0.0,log2(.031/(ray.y*ray.y))-.5),lift=smoothstep(.025,.13,ray.y);
    // Each visit turns, shifts and scales the cumulus field its own way; the wind still carries it (uCumulus, uCloudShift).
    vec4 field=textureLod(uNoiseMap,mat2(uCumulus)*base+uCloudShift.xy,max(0.0,lod+uCloudShape.x));
    // Where the climate is low only the highest tops of the field show, as small scattered cumulus; where it is high they
    // merge into larger, denser clouds with grey cores. Weather closes all of it into one deck.
    float threshold=mix(mix(.64,.47,climate),.16,over),soft=mix(mix(.08,.17,climate),.22,over);
    float cloud=smoothstep(threshold,threshold+soft,field.r)*lift*mix(mix(.30,.72,climate),.94,over);
    float shade=field.g*(1.0-.3*climate*smoothstep(threshold+.08,threshold+.28,field.r)*open);
    vec3 cloudColor=mix(vec3(.63,.77,.83),vec3(1.0,.96,.85),smoothstep(.40,.68,shade));
    cloudColor=mix(cloudColor,vec3(.003,.006,.01)+vec3(.022,.032,.05)*shade,uNight);
    cloudColor=mix(cloudColor,vec3(.082,.104,.127)+sunsetLight()*(.18+.54*max(dot(ray,uSun),0.))*shade*shade,twilight);
    cloudColor=mix(cloudColor,mix(uDeckLow*.80,uDeckHigh*1.10,smoothstep(.30,.66,shade)),over);
    float cover=cloud*mix(mix(.44,.94,uNight),1.,over);
    transmission*=1.-cover;
    color=mix(color,cloudColor,cover);
    color=cumulus(color,ray,twilight,transmission);
    if(uWeather.z>.01)color*=1.0-uWeather.z*.36*lift*smoothstep(.36,.62,textureLod(uNoiseMap,p*.0055+uCloudDrift*.004,max(0.0,lod-2.0)).a);
    // The sun's glow is baked beneath this layer; it shines through cloud, so the covered share is put back.
    color+=sunHalo(ray)*cover;
    // Thin high cirrus, distinct from the lower cumulus field; hidden above the deck. It is higher, so it moves slower
    // across the sky; its streaks lie along a direction of each visit's own, and it is thickest in the clear gaps.
    if(open>.01){
      float cirrus=pow(textureLod(uNoiseMap,mat2(uCirrus)*base+uCloudShift.zw,lod+1.2).b,4.0)*.38*uCloudShape.y*(1.0-.55*climate);
      cirrus*=smoothstep(.1,.5,ray.y)*open;
      transmission*=1.-cirrus;
      color=mix(color,mix(vec3(.96,.95,.89),vec3(.057,.063,.146),uNight),cirrus);
    }
  }
  return color;
}
float lunarDisk(float alignment) {
  return smoothstep(.999790,.999808,alignment);
}
float skyVisibility(vec3 ray) {
  float transmission;
  skyClouds(vec3(0.),ray,skyBaked(ray).a,transmission);
  return smoothstep(.12,.95,transmission)*(1.-lunarDisk(dot(ray,uMoon)));
}
vec3 skyDetail(vec3 color,vec3 ray,float climate) {
  float over=uWeather.w;
  color=skySun(color,ray);
  if(uNight>.001){
    // Most of the galaxy lives in the shared sky map. A little texture
    // breaks up the brightest parts of the dust without tinting the sky.
    float lat=dot(ray,uMilkyWay);
    if(abs(lat)<.4 && ray.y>.02 && over<.69){
      vec2 disk=vec2(dot(ray,uGalacticAxis),dot(ray,cross(uMilkyWay,uGalacticAxis)));
      float grain=textureLod(uNoiseMap,disk*(1.+lat)*3.8,0.).r-.5;
      float mist=exp(-lat*lat*33.)*smoothstep(.5,.95,uNight)*smoothstep(.02,.2,ray.y)*(1.-smoothstep(.06,.69,over));
      color*=1.+mist*.32*grain;
    }
    // The nucleus, narrow blue ion tail and curved fan of dust all sit
    // behind the moon and the clouds. Only shade rays close to the head.
    if(uComet.w>0. && dot(uComet.xyz,ray)>.87){
      vec2 p=vec2(dot(ray,uTailAxis),dot(ray,cross(uComet.xyz,uTailAxis)));
      float r=length(p),t=max(p.x,0.);
      float trail=smoothstep(-.002,.012,p.x)*(1.-smoothstep(.04,.43,t));
      float ion=exp(-abs(p.y)/(.0012+.017*t));
      float fan=exp(-abs(p.y-.24*t*t)/(.002+.066*t));
      vec3 tail=trail*(vec3(.12,.16,.21)*ion+vec3(.1,.095,.082)*fan)*exp(-t*10.);
      vec3 coma=vec3(.12,.16,.18)*exp(-r*174.)+vec3(1.31,1.35,1.29)*exp(-r*590.);
      if(uMeteor){
        float streak=exp(-abs(p.y)*810.)*smoothstep(-.002,.004,p.x)*(1.-smoothstep(.01,.19,t));
        color+=uComet.w*(vec3(.24,.26,.28)*streak+vec3(1.5,1.13,.74)*exp(-r*490.));
      }else color+=(tail+coma)*uComet.w;
    }
    float moon=dot(ray,uMoon);
    float moonDisk=lunarDisk(moon);
    color+=vec3(.15,.24,.38)*uNight*pow(uMoonFraction,1.35)*(1.-over)*pow(max(moon,0.),990.);
    if(moonDisk>0.){
      vec3 onDisk=(ray-uMoon*moon)/.020;
      vec3 lunarNormal=normalize(onDisk-uMoon*sqrt(max(0.,1.-dot(onDisk,onDisk))));
      float incidence=max(0.,dot(lunarNormal,uMoonLight));
      float lunarDay=smoothstep(0.,.045,incidence)*pow(incidence,.46);
      vec2 lunarUv=vec2(dot(lunarNormal,vec3(.62,.78,.14)),dot(lunarNormal,vec3(-.45,.19,.87)));
      vec2 maria=textureLod(uNoiseMap,lunarUv*.31+.5,0.).rg;
      float lunarTexture=.76+.22*smoothstep(.25,.71,maria.r)+.07*maria.g;
      // Faint earthshine sits over the sky gradient, so the unlit limb blends into the night.
      float earthshine=smoothstep(.025,.12,uMoonFraction)*(1.-smoothstep(.25,.7,uMoonFraction));
      vec3 lunarLight=vec3(.0006,.0011,.0018)*earthshine*(1.-lunarDay)+vec3(1.3,1.37,1.52)*lunarTexture*lunarDay;
      color+=lunarLight*moonDisk*uNight*(1.-smoothstep(.12,.62,over));
    }
  }
  float transmission;
  return skyClouds(color,ray,climate,transmission);
}
`;

export const skyVertex = /* glsl */ `
varying vec3 vRay;
// The sky sits at the far plane, behind the cloud cores and the most distant water.
void main(){vRay=position;gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.0)).xyww;}
`;
// Three programs for the dome: SKY_ABOVE (camera clear of the water) never
// evaluates the water backdrop, SKY_BELOW (fully submerged) nothing but it.
export const skyFragment = /* glsl */ `
${atmosphere}
varying vec3 vRay;
void main(){
  vec3 rd=normalize(vRay);
  #if defined(SKY_ABOVE)
  vec4 baked=skyBaked(rd);
  vec3 color=skyDetail(baked.rgb,rd,baked.a);
  #elif defined(SKY_BELOW)
  vec3 color=oceanBackdrop(rd,uLookSun,uSurfaceLight,uDepth);
  #else
  vec4 baked=skyBaked(rd);
  vec3 color=mix(skyDetail(baked.rgb,rd,baked.a),oceanBackdrop(rd,uLookSun,uSurfaceLight,uDepth),uDive);
  #endif
  gl_FragColor=vec4(color,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
// Bakes skySmooth() over the upper hemisphere; one texel per map texel centre. The second target is the same sky as the
// sea mirrors it: with the far cumulus laid over it, as soft as a moving surface leaves it, and the moon's wide glow.
export const skyMapVertex = /* glsl */ `void main(){gl_Position=vec4(position.xy,0.0,1.0);}`;
export const skyMapFragment = /* glsl */ `
layout(location=1) out highp vec4 mirrored;
${atmosphere}
vec3 seaMirror(vec3 sky,vec3 ray){
  float clear=1.-uWeather.w,sunset=twilightStrength();
  float cloud=textureLod(uCloudBank,vec2(atan(-ray.x,ray.z)*.15915494+uCloudDrift.x*.0097,min(.99,ray.y*2.03718)),2.8).r;
  vec3 lit=mix(mix(vec3(.97,1.05,1.17),vec3(.015,.025,.041),uNight),vec3(.12,.135,.15)+sunsetLight()*.24,sunset);
  sky=mix(sky,lit,cloud*clear*.37*smoothstep(.015,.07,ray.y))*mix(vec3(1.),vec3(.86,.86,.85),sunset*clear);
  return sky+vec3(.033,.039,.062)*uNight*pow(max(dot(ray,uMoon),0.),17.)*uMoonFraction*clear;
}
void main(){
  vec2 t=(gl_FragCoord.xy-.5)/${(SKY_MAP - 1).toFixed(1)}*2.0-1.0;
  vec2 p=vec2(t.x+t.y,t.x-t.y)*.5;
  vec3 ray=normalize(vec3(p.x,max(1.0-abs(p.x)-abs(p.y),0.0),p.y));
  vec3 sky=skySmooth(ray);
  gl_FragColor=vec4(sqrt(max(sky,0.0)*.25),cloudClimate(ray));
  mirrored=vec4(sqrt(max(seaMirror(sky,ray),0.0)*.25),1.0);
}
`;

export const waterVertex = /* glsl */ `
${atmosphere}
varying vec3 vWorld;
varying vec3 vHaze;
${waveGLSL}
void main(){
  // The fine centre of the grid follows the eye, so the swell is resolved wherever the diver surfaces.
  vec3 p=position;p.xz+=uSeaFocus+vec2(0.0,45.0);p.y=wave(p.xz);
  vWorld=(modelMatrix*vec4(p,1.0)).xyz;
  // Distance haze takes the horizon colour, which varies slowly: one read of the baked sky per vertex.
  vHaze=skyBase(normalize(vec3(vWorld.x-cameraPosition.x,.005,vWorld.z-cameraPosition.z)));
  gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.0);
}
`;
// The two faces of the surface share little more than its normal, so each is a program of its own: WATER_UNDER is the
// underside. WATER_WEATHER adds foam streaks and rain rings; calm water is a program without them.
export const waterFragment = /* glsl */ `
uniform sampler2D uSeaMirror;
${atmosphere}
${waveGLSL}
varying vec3 vWorld;
varying vec3 vHaze;
uniform vec2 uSwimmer;
// One expanding ring per cell, and only in some cells at a time: a raindrop for three hashes.
float rainRings(vec2 p,float t){
  vec2 cell=floor(p);float h=hash(cell);
  float beat=t*(.7+h*.6)+h*9.0,life=fract(beat);
  float d=length(fract(p)-.5-(vec2(hash(cell+3.1),hash(cell+7.7+floor(beat)))-.5)*.36);
  return smoothstep(.045,.0,abs(d-life*.28))*(1.0-life)*(1.0-life)*step(.35,fract(h*13.7+floor(beat)*.37));
}
void main(){
  vec3 normal=waterNormal(vWorld.xz);
  vec3 view=normalize(cameraPosition-vWorld);
  float distanceToEye=length(cameraPosition-vWorld);
  // Crosswind capillary waves ride the swell. Filter them out at grazing angles.
  vec2 windUv=vWorld.xz*vec2(.12,.21)+vec2(.043,-.023)*uSeaTime;
  vec2 crossUv=mat2(.8,.6,-.6,.8)*windUv*2.37-vec2(.16,.02)*uSeaTime;
  vec4 gust=texture2D(uNoiseMap,windUv);
  vec2 chop=gust.rg-.47+.54*(texture2D(uNoiseMap,crossUv).gb-.47);
  normal=normalize(normal+vec3(chop.x,0.,chop.y)*(.27+.16*uSea.y)*exp(-distanceToEye*.027));
  // As a pixel spans several wavelets, blend their slopes toward the mean.
  float spread=max(length(dFdx(vWorld.xz)),length(dFdy(vWorld.xz)));
  normal=normalize(mix(normal,vec3(0.,1.,0.),.88*smoothstep(.28,3.5,spread)));
  // Small wave trains spread from the surfacing diver. The same slope bends
  // the sky reflection and the broken flecks of foam along the crests.
  vec2 wake=vWorld.xz-uSwimmer;
  float radius=length(wake);
  float ring=0.;
  #ifndef WATER_UNDER
  if(radius<2.9){
    // Two small disturbances from the shoulders advect with the chop.
    // Vary the pace with breathing and let most of the arc break up.
    vec2 drift=wake+chop*.095+vec2(.06*sin(uTime*1.52),.08*cos(uTime*1.35));
    vec2 left=drift+vec2(.21,.045),right=drift-vec2(.21,.045);
    float a=length(left)*12.-uTime*4.1+.55*sin(uTime*1.3);
    float b=length(right)*14.1-uTime*4.74+chop.y;
    float strength=smoothstep(.12,.4,radius)*(1.-smoothstep(.41,2.52,radius))*(1.-uDive);
    vec2 slope=left*cos(a)/max(.14,length(left))+right*cos(b)/max(.14,length(right));
    normal=normalize(normal+vec3(slope.x,0.,slope.y)*strength*.062);
    ring=smoothstep(.88,1.87,sin(a)+sin(b))*strength*smoothstep(-.42,.3,chop.y+normal.x);
  }
  #endif
  float facing=clamp(abs(dot(view,normal)),0.,1.);
  float fresnel=.021+.979*pow(1.0-facing,5.0);
  float rain=uWeather.x,storm=uWeather.z,over=uWeather.w,foam=uSea.w;
  // Metres of surface under one pixel, for the mip level of noise mapped onto the water.
  float footprint=distanceToEye*distanceToEye*.001/max(abs(cameraPosition.y-vWorld.y),.6);
  vec3 color;
  #ifndef WATER_UNDER
    vec3 reflected=reflect(-view,normal);
    reflected.y=max(reflected.y,.002);
    reflected=normalize(reflected);
    vec3 base=mix(vec3(.002,.064,.119),vec3(.002,.011,.035),uNight);
    // Under cloud the sea loses its blue and turns slate.
    base=mix(base,mix(vec3(.018,.054,.078),vec3(.004,.014,.026),uNight),over*.88);
    // The swell's faces vary the colour as well as the light: some lift toward a lighter, greener blue.
    float undulation=.5+.5*sin(vWorld.x*.38+vWorld.z*.20+uSeaTime*.65);
    float swellTint=.5+.5*sin(vWorld.x*.071-vWorld.z*.053+uSeaTime*.09);
    base+=mix(mix(vec3(.0,.014,.030),vec3(.0,.030,.026),swellTint),vec3(.001,.004,.009),uNight)*undulation*(1.0-over*.6);
    // Sand shoals under the clear blue water. Patches deepen offshore
    // and lose their colour under rain and as the sun leaves the sky.
    float daySea=smoothstep(.025,.35,uSun.y)*(1.-over);
    float shoal=textureLod(uNoiseMap,vWorld.xz*.0019+chop*.003,0.).g;
    float shelf=smoothstep(2.,16.,distanceToEye)*(1.-smoothstep(27.,88.,distanceToEye+23.*(shoal-.5)));
    base+=vec3(.001,.245,.181)*daySea*(.17+.9*shelf)*(.34+shoal);
    vec3 sky=textureLod(uSeaMirror,skyUv(reflected),0.).rgb;sky*=sky*4.;
    // Only near-horizontal reflections look towards the palm shoreline.
    // Intersect the reflected direction with each island's shoreline.
    float south=cameraPosition.x+reflected.x*(48.-cameraPosition.z)/max(.1,reflected.z);
    float north=cameraPosition.x+reflected.x*(-198.-cameraPosition.z)/min(-.1,reflected.z);
    float coast=smoothstep(.17,.39,reflected.z)*smoothstep(32.,62.,-south)*(1.-smoothstep(162.,200.,-south))
      +smoothstep(.25,.43,-reflected.z)*smoothstep(0.,22.,north)*(1.-smoothstep(76.,110.,north));
    float island=coast*(1.-smoothstep(.038,.18,reflected.y+.052*chop.x));
    sky=mix(sky,vec3(.012,.097,.074),daySea*island*.91);
    float sunset=twilightStrength();
    base=mix(base,vec3(.012,.038,.057),.74*sunset*(1.-over));
    // Light through thin crests, strongest against the sun.
    float through=smoothstep(-.22,.38,vWorld.y)*(.25+.75*max(dot(-view,uSun),0.));
    base+=vec3(.002,.112,.084)*through*(1.-uNight)*(1.-over);
    base*=vec3(.68,.88,.85);
    color=mix(base,sky,fresnel*.74);
    color+=mix(vec3(.08,.28,.32),vec3(.02,.38,.40),uNight)*ring*(.23+.38*max(0.,chop.y));
    // A single rough-surface highlight; solar disk is not reflected twice.
    float alpha2=.00052+.0011*storm;
    float sunVisibility=smoothstep(-.025,.09,uSun.y)*(1.0-over)*(1.0-over);
    float moonVisibility=smoothstep(-.025,.09,uMoon.y)*uMoonFraction*(1.0-over)*(1.0-over);
    vec3 glint=vec3(0.0);
    // Only a light that is up, and not behind cloud, glints.
    if(sunVisibility>.001){
      float sunN=max(dot(normal,normalize(view+uSun)),0.0),sunD=sunN*sunN*(alpha2-1.0)+1.0;
      glint+=mix(vec3(1.0,.78,.48),vec3(1.43,.7,.28)+sunsetLight()*.54,sunset)*sunVisibility*alpha2/(3.14159*sunD*sunD);
    }
    if(moonVisibility>.001){
      float moonN=max(dot(normal,normalize(view+uMoon)),0.0),moonD=moonN*moonN*(alpha2-1.0)+1.0;
      glint+=vec3(.48,.66,.85)*moonVisibility*.16*alpha2/(3.14159*moonD*moonD);
    }
    color+=glint*.019*(.36+.64*fresnel);
    // Crest thresholds are relative to the tallest wave the current sea state can raise.
    float level=vWorld.y*.45/(uSea.x*.35+uSea.y*.1+uSea.z);
    // The chop's first read carries two more patterns: patches a metre long break up the crests, finer ones the froth.
    float crest=smoothstep(.22,.42,level)*(.3+.86*gust.a);
    color+=mix(vec3(.13,.23,.25),vec3(.025,.049,.067),uNight)*crest*.19;
    // After sunset the disturbed surface glows in broken ribbons. The
    // swimmer's wake and the swell excite the same patches of plankton.
    if(uNight>.02 && distanceToEye<38.){
      float grain=log2(max(footprint*4.0,1.0));
      float patchLight=valueNoise(vWorld.xz*1.6+chop.xy*.3+vec2(.09,-.07)*uSeaTime,grain);
      float sparks=smoothstep(.59,.85,valueNoise(vWorld.xz*15.+chop.xy+uSeaTime*.12,grain+1.));
      float agitation=crest*.46+ring*1.75+(.18+.28*ring)*exp(-radius*.82);
      color+=vec3(.008,.84,.74)*agitation*(.14+patchLight*patchLight+sparks)*uNight*(1.-smoothstep(14.,38.,distanceToEye));
    }
    // Fine broken froth only on the highest nearby wave crests; wind spreads it into whitecaps.
    float froth=smoothstep(.345-.19*foam,.43-.10*foam,level)*smoothstep(.54-.22*foam,.78+.1*foam,gust.b*1.73-.31);
    vec3 white=mix(vec3(.66,.80,.78),vec3(.10,.18,.24),uNight)*mix(1.0,.74,over);
    color=mix(color,white,froth*mix(.24,.7,foam)*exp(-distanceToEye*mix(.045,.011,foam)));
    #ifdef WATER_WEATHER
    if(foam>.01){
      // Foam streaks: noise stretched along the wind, drifting downwind.
      vec2 along=vec2(dot(vWorld.xz,vec2(-uWind.y,uWind.x)),dot(vWorld.xz,uWind)-uSeaTime*.7);
      float streak=textureLod(uNoiseMap,along*vec2(.034,.0042),log2(max(footprint*2.2,1.0))).g;
      color=mix(color,white,smoothstep(.56,.74,streak+level*.22)*foam*.42*exp(-distanceToEye*.008));
    }
    if(rain>.01&&distanceToEye<24.0){
      float rings=rainRings(vWorld.xz*6.5,uTime*2.2)+rainRings(vWorld.xz*4.1+3.7,uTime*1.8);
      color+=mix(vec3(.20,.25,.27),vec3(.03,.04,.06),uNight)*rings*rain*(1.0-smoothstep(5.0,24.0,distanceToEye));
    }
    #endif
    // Rain thickens the haze, so the far sea dissolves into the sky.
    float haze=1.0-exp(-distanceToEye*.007*(1.0+rain*2.0));
    color=mix(color,vHaze,haze*mix(mix(.52,.92,rain),1.0,smoothstep(550.0,850.0,distanceToEye)));
  #else
    float veil=1.0-exp(-distanceToEye*mix(.034,.05,uDepth));
    color=oceanBackdrop(-view,uLookSun,uSurfaceLight,uDepth);
    // Past the haze the surface is backdrop alone; nearer, it is drawn in full.
    if(veil<.995){
      // View the surface from below as broken, overlapping light sheets rather
      // than one continuous stripe. The calmer front face above is unchanged.
      vec2 surfaceUv=vWorld.xz+normal.xz*3.5;
      float broad=log2(max(footprint*.5,1.0));
      float warp=valueNoise(surfaceUv*.075+vec2(uTime*.018,-uTime*.013),broad);
      vec2 rippleA=vec2(surfaceUv.x*.42+surfaceUv.y*.19, surfaceUv.y*.28-surfaceUv.x*.11);
      vec2 rippleB=vec2(-surfaceUv.x*.17+surfaceUv.y*.38, surfaceUv.x*.12+surfaceUv.y*.16);
      float causticA=.5+.5*sin(rippleA.x+warp*2.1+uTime*.32)*sin(rippleA.y-warp*1.4-uTime*.22);
      float causticB=.5+.5*sin(rippleB.x-warp*1.7-uTime*.2)*sin(rippleB.y+warp*1.2+uTime*.27);
      float caustic=pow(clamp(causticA*.63+causticB*.37,0.0,1.0),3.1);
      float mottling=valueNoise(surfaceUv*.16+vec2(uTime*.012,uTime*.009),broad+1.0);
      float turbulence=textureLod(uNoiseMap,(surfaceUv*.55+vec2(uTime*.22,-uTime*.17))*.03125,log2(max(footprint*8.8,1.0))).r;
      // A storm sea churns across far more of its underside.
      float churn=smoothstep(.58-.13*storm,.76-.11*storm,turbulence+length(normal.xz)*.7);
      vec3 underside=mix(vec3(.008,.136,.268),vec3(.074,.46,.64),caustic*.72*(1.0-over*.5)+mottling*.13+fresnel*.16);
      underside+=vec3(.017,.042,.050)*pow(caustic,2.0)*(1.0-over*.7);
      // Snell's window shows the baked sky and the sun's disc; outside it nothing is transmitted.
      vec3 transmitted=refract(-view,-normal,1.333);
      if(dot(transmitted,transmitted)>=.01){
        transmitted=normalize(transmitted+vec3(0.,.0001,0.));
        underside=mix(underside,skySun(skyBase(transmitted),transmitted),.54*smoothstep(.01,.16,transmitted.y));
      }
      underside+=vec3(.18,.28,.30)*churn*.65;
      #ifdef WATER_WEATHER
      if(rain>.01){
        // Each drop dimples the skin of the water: a dark pit inside a bright ring.
        float rings=rainRings(vWorld.xz*1.7,uTime*1.4)+rainRings(vWorld.xz*1.05+5.3,uTime*1.1);
        underside=underside*(1.0-rings*rain*.3)+vec3(.12,.20,.23)*rings*rain;
      }
      #endif
      underside*=(.16+.84*smoothstep(0.0,.75,uSurfaceLight))*mix(1.0,.51,uDepth);
      color=mix(underside,color,veil);
    }
  #endif
  gl_FragColor=vec4(color,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const starsVertex = /* glsl */ `
${atmosphere}
uniform float uRatio;
uniform float uStarlightTime;
attribute float aSize;attribute float aSeed;attribute vec3 aColor;
varying float vAlpha;varying vec3 vColor;varying float vShine;
void main(){
  vec4 p=modelViewMatrix*vec4(position,1.0);gl_Position=(projectionMatrix*p).xyww;
  vec3 ray=normalize((modelMatrix*vec4(position,0.0)).xyz);
  float visible=smoothstep(.25,.87,uNight)*(1.-uDive)*smoothstep(.012,.15,ray.y)*(1.-smoothstep(.08,.55,uWeather.w));
  if(visible<=0.||p.z>=0.||any(greaterThan(abs(gl_Position.xy),vec2(1.04*gl_Position.w)))){
    gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
  }
  float time=uStarlightTime*(.85+.23*aSeed);
  float pulse=.5+.5*sin(time+aSeed*7.)*cos(time*.71+aSeed);
  vShine=smoothstep(2.,5.,aSize);
  gl_PointSize=max(2.,aSize*(2.06+.15*pulse)*uRatio);
  vAlpha=visible*skyVisibility(ray)*(.83+.33*pulse);
  vColor=mix(vec3(1.),aColor,.56)*mix(.45,1.43,smoothstep(.68,2.35,aSize));
}
`;
export const starsFragment = /* glsl */ `
varying float vAlpha;varying vec3 vColor;varying float vShine;
void main(){
  float d=length(gl_PointCoord-.5);
  float core=exp(-d*d*(28.+vShine*24.));
  float alpha=(core+(.08+.14*vShine)*exp(-d*d*14.))*(1.-smoothstep(.36,.5,d))*vAlpha;
  gl_FragColor=vec4(vColor,alpha);
}
`;

// Edge smoothing for GPUs where multisampling costs a fifth of the frame: the scene is drawn once without it and this
// pass blends along the edges it finds in the finished picture (four corner reads to find one, four along it). A pixel
// with no contrast around it is passed through untouched, so painted surfaces keep their grain.
export const smoothVertex = /* glsl */ `varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.0,1.0);}`;
export const smoothFragment = /* glsl */ `
uniform sampler2D tFrame;uniform vec2 uTexel;varying vec2 vUv;
void main(){
  vec3 m=textureLod(tFrame,vUv,0.0).rgb;
  const vec3 W=vec3(.299,.587,.114);
  float nw=dot(textureLod(tFrame,vUv+vec2(-uTexel.x,-uTexel.y),0.0).rgb,W),ne=dot(textureLod(tFrame,vUv+vec2(uTexel.x,-uTexel.y),0.0).rgb,W);
  float sw=dot(textureLod(tFrame,vUv+vec2(-uTexel.x,uTexel.y),0.0).rgb,W),se=dot(textureLod(tFrame,vUv+uTexel,0.0).rgb,W),lm=dot(m,W);
  float low=min(lm,min(min(nw,ne),min(sw,se))),high=max(lm,max(max(nw,ne),max(sw,se)));
  gl_FragColor=vec4(m,1.0);
  // Nine pixels in ten have no edge near them and stop here: the reads below are explicit-level, so the branch is a real one.
  if(high-low>=max(.035,high*.09)){
    vec2 dir=vec2((sw+se)-(nw+ne),(nw+sw)-(ne+se));
    float scale=1.0/(min(abs(dir.x),abs(dir.y))+max((nw+ne+sw+se)*.03125,.0078125));
    dir=clamp(dir*scale,-8.0,8.0)*uTexel;
    vec3 a=.5*(textureLod(tFrame,vUv-dir*.16666667,0.0).rgb+textureLod(tFrame,vUv+dir*.16666667,0.0).rgb);
    vec3 b=a*.5+.25*(textureLod(tFrame,vUv-dir*.5,0.0).rgb+textureLod(tFrame,vUv+dir*.5,0.0).rgb);
    float lb=dot(b,W);
    gl_FragColor.rgb=(lb<low||lb>high)?a:b;
  }
}
`;

export const beamVertex = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv=uv;
  #ifdef USE_INSTANCING
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
  #else
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
  #endif
}
`;
export const beamFragment = /* glsl */ `
uniform float uTime;uniform float uDive;uniform float uNight;uniform float uSurfaceLight;uniform vec4 uWeather;varying vec2 vUv;
void main(){
  // A light sheet seen edge-on used to collapse into a bright line.
  float edge=pow(max(0.,sin(vUv.x*3.14159)),2.)*(1.-smoothstep(.023,.17,fwidth(vUv.x)));
  // Streaks drift sideways so each shaft reads as many thin rays.
  float ray=vUv.x+.017*sin(vUv.x*17.+uTime*.28);
  float streak=.54+.29*sin(ray*23.+uTime*.35)*sin(ray*9.-uTime*.21)
    +.12*sin(ray*82.-uTime*.33)+.05*cos(ray*151.+uTime*.44);
  // Cloud diffuses the sun: shafts lose their rays first, then most of their strength.
  streak=mix(streak,.55,uWeather.w*.7);
  float fade=smoothstep(0.0,.12,1.0-vUv.y)*pow(vUv.y,1.32);
  float shimmer=.8+.2*sin(vUv.y*6.0-uTime*.5);
  gl_FragColor=vec4(.55,.82,1.,edge*streak*fade*shimmer*uDive*min(uSurfaceLight,1.2)*(1.0-uWeather.w*.6)*.26);
}
`;
