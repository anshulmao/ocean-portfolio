import * as THREE from './vendor/three.module.min.js';
import { onFrame, say } from './journey.js';
import { look, waterColumnGLSL } from './ocean-look.js';
import { sea, waveGLSL } from './shaders.js';
import { toDisplayDepth } from './depth-metrics.js';
import { PAGE, SECTIONS, listen, pageToSea, recall, remember, seaToPage, sectionAt } from './page-surface.js';

// The reading page is the surface of this sea. A diver who looks up sees it from underneath, lying on the swell, each
// section above its own site, and the light comes through where the visitor was last reading. From close under it they can
// come up through it, and the page opens there. The page itself shows the other side: the diver, under the words
// (under-page.js). What is written overhead is read out of the page (/), so the two never say different things.
//   REACH: how close under the page a diver can come up through it (m). FAR: past this depth the haze has closed over it.
const REACH = 11, FAR = 46, TOLD = 'portfolio-told';

const waterUniforms = /* glsl */ `uniform vec4 uSea; uniform float uSeaTime;
uniform float uLookLight; uniform float uLookDepth; uniform float uLookClarity; uniform vec3 uLookSun;
${waterColumnGLSL}
${waveGLSL}
varying vec3 vThrough; varying vec3 vHaze;`;
const pageVertex = /* glsl */ `${waterUniforms}
varying vec2 vPage; varying vec2 vBend; varying vec3 vWorld;
void main() {
  vPage = uv;
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 swell = waterNormal(p.xz);
  // Just under the surface that is drawn, and lower far off, where that surface is only roughly drawn.
  p.y = wave(p.xz) - .34 - distance(p.xz, cameraPosition.xz) * .012;
  vWorld = p; vBend = swell.xz;
  waterColumn(p, p - cameraPosition, vThrough, vHaze);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const pageFragment = /* glsl */ `
uniform sampler2D uPage; uniform sampler2D uCaustic; uniform float uSeaTime; uniform float uShown; uniform float uLookLight; uniform float uLookNight;
uniform vec2 uRead; uniform float uReading;
varying vec2 vPage; varying vec2 vBend; varying vec3 vWorld; varying vec3 vThrough; varying vec3 vHaze;
void main() {
  float a = texture2D(uCaustic, vWorld.xz * .036 + uSeaTime * vec2(.011, .007)).r;
  float b = texture2D(uCaustic, vWorld.xz * .051 - uSeaTime * vec2(.008, .010) + .4).r;
  // The swell bends what lies on it, and the small light on the water breaks its edges.
  vec4 print = texture2D(uPage, vPage + (vBend + vec2(a, b) * .16 - .04) * vec2(.0066, .0023));
  float down = 1.0 - vPage.y;
  float read = smoothstep(uRead.x - .012, uRead.x + .016, down) * (1.0 - smoothstep(uRead.y - .016, uRead.y + .012, down)) * uReading;
  float shimmer = min(a, b);
  float day = .16 + .84 * smoothstep(0.0, .75, uLookLight);
  vec3 lit = print.rgb * (.78 + shimmer * 1.1 + read * .5) * mix(day, 1.0, uLookNight * .62) + vec3(.20, .30, .27) * read * print.a * (.5 + shimmer);
  // Close overhead it thins, so nobody swims into a sheet.
  float alpha = clamp(print.a * (1.0 + read * .7) + read * .10, 0.0, .95) * uShown * smoothstep(.7, 3.4, vWorld.y - cameraPosition.y);
  gl_FragColor = vec4(lit * vThrough + vHaze, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// The light that comes down through the part being read: ribbons that turn to face the eye, all in one mesh.
const rayVertex = /* glsl */ `${waterUniforms}
uniform vec2 uRead; attribute vec4 aRay; varying vec2 vRay; varying float vLit;
void main() {
  float down = mix(uRead.x, uRead.y, .06 + aRay.y * .88);
  vec3 top = vec3(${PAGE.width.toFixed(1)} * (.5 - (.05 + aRay.x * .9)), -.3, ${PAGE.top.toFixed(1)} - ${PAGE.length.toFixed(1)} * down);
  vec3 fall = normalize(vec3(-uLookSun.x * .34, -1.0, -uLookSun.z * .34));
  vec3 p = top + fall * position.y * (17.0 + aRay.z * 15.0);
  p += normalize(cross(fall, p - cameraPosition)) * position.x * (.7 + aRay.w * 1.9) * (1.0 + position.y * .7);
  // Each comes and goes slowly. From inside one, or looking up along it, there is only brighter water.
  vec3 eye = p - cameraPosition;
  vLit = (.68 + .32 * sin(uSeaTime * (.21 + aRay.z * .23) + aRay.w * 40.0)) * smoothstep(3.0, 14.0, length(eye)) * (1.0 - smoothstep(.5, .92, abs(dot(normalize(eye), fall))));
  vRay = position.xy;
  waterColumn(p, p - cameraPosition, vThrough, vHaze);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const rayFragment = /* glsl */ `
uniform float uShown; uniform float uReading; uniform float uLookLight; uniform float uLookNight;
varying vec2 vRay; varying float vLit; varying vec3 vThrough;
void main() {
  float side = 1.0 - abs(vRay.x);
  float light = side * side * pow(1.0 - vRay.y, 1.5) * smoothstep(0.0, .24, vRay.y) * vLit;
  vec3 tint = mix(vec3(.86, 1.0, .90), vec3(.52, .74, .92), uLookNight) * mix(.34, .24, uLookNight);
  gl_FragColor = vec4(tint * vThrough * light * uShown * uReading, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let sheet = null, rays = null, uniforms = null, page = null, painted = null, asked = false;
const small = () => window.oceanDiagnostics?.quality === 'economy';

function build(scene) {
  uniforms = {
    uPage: { value: null }, uCaustic: look.uLookCausticMap, uSea: { value: new THREE.Vector4(1, 1, 0, 0) }, uSeaTime: { value: 0 },
    uShown: { value: 0 }, uRead: { value: new THREE.Vector2() }, uReading: { value: 0 },
    uLookLight: look.uLookLight, uLookDepth: look.uLookDepth, uLookClarity: look.uLookClarity, uLookSun: look.uLookSun, uLookNight: look.uLookNight
  };
  const flat = new THREE.PlaneGeometry(PAGE.width, PAGE.length, small() ? 16 : 30, small() ? 46 : 86);
  flat.rotateX(-Math.PI / 2); flat.rotateY(Math.PI);
  sheet = new THREE.Mesh(flat, new THREE.ShaderMaterial({ uniforms, vertexShader: pageVertex, fragmentShader: pageFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  sheet.name = 'The page, from below'; sheet.position.z = PAGE.top - PAGE.length / 2;
  const count = small() ? 9 : 16, one = [-1, 0, 1, 0, 1, 1, -1, 1], corners = [], each = [], index = [];
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) {
    const ray = [(i + random()) / count, random(), random(), random()];
    for (let c = 0; c < 4; c++) { corners.push(one[c * 2], one[c * 2 + 1], 0); each.push(...ray); }
    index.push(...[0, 1, 2, 0, 2, 3].map(n => n + i * 4));
  }
  const shafts = new THREE.BufferGeometry();
  shafts.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)); shafts.setAttribute('aRay', new THREE.Float32BufferAttribute(each, 4)); shafts.setIndex(index);
  rays = new THREE.Mesh(shafts, new THREE.ShaderMaterial({ uniforms, vertexShader: rayVertex, fragmentShader: rayFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  rays.name = 'The light through the page';
  for (const mesh of [sheet, rays]) { mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh); }
  // Everything else in the water that can be seen through is nearer the eye than the page is.
  sheet.renderOrder = -1;
}

const picture = src => new Promise(resolve => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src; });
// The smallest version of a picture that is wide enough.
function rendition(img, wanted) {
  const set = (img.getAttribute('srcset') || '').split(',').map(part => part.trim().split(/\s+/)).filter(part => part[1]).map(([src, w]) => [src, parseInt(w, 10)]).sort((a, b) => a[1] - b[1]);
  return (set.find(item => item[1] >= wanted) ?? set.at(-1) ?? [img.getAttribute('src')])[0];
}
const words = node => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function readPage() {
  const response = await fetch('/');
  const doc = new DOMParser().parseFromString(response.ok ? await response.text() : '', 'text/html');
  const heading = doc.querySelector('.daybreak-chromatic-face') ?? doc.querySelector('h1');
  if (!heading || !SECTIONS.every(section => doc.getElementById(section.id))) throw Error('The reading page is not here');
  const all = (query, pick) => [...doc.querySelectorAll(query)].map(pick);
  const read = {
    eyebrow: words(doc.querySelector('.shore-copy > p')), title: heading.innerHTML.split(/<br\s*\/?>/i).map(line => line.trim()),
    actions: all('.shore-actions a', words), about: all('#about p', words), face: doc.querySelector('#about img'),
    cards: all('#projects .project', item => ({ name: words(item.querySelector('strong')), line: words(item.querySelector('.dv-find-line')), art: item.querySelector('img') })),
    roles: all('.daybreak-roles li', item => ({ name: words(item.querySelector('h3')), line: words(item.querySelector('p')), when: words(item.querySelector('small')) })),
    contact: words(doc.querySelector('.daybreak-contact-summary p')), links: all('.daybreak-contact-link', link => words(link.querySelector('strong')))
  };
  const lean = navigator.connection?.saveData;
  await Promise.all([read, ...read.cards].map(async holder => { const key = holder === read ? 'face' : 'art'; holder[key] = holder[key] && !lean ? await picture(rendition(holder[key], 420)) : null; }));
  return read;
}

const INK = {
  day: { text: '#0a2832', soft: '#12404a', paper: 'rgba(226,246,240,.26)', card: 'rgba(238,250,244,.52)', line: 'rgba(12,48,56,.5)', panel: 'rgba(12,44,54,.78)', on: '#e9f7f3', pill: 'rgba(190,230,232,.18)' },
  night: { text: '#e9f7f4', soft: '#c2dcdb', paper: 'rgba(150,214,220,.09)', card: 'rgba(170,224,230,.16)', line: 'rgba(214,240,238,.45)', panel: 'rgba(120,190,205,.22)', on: '#effaf7', pill: 'rgba(220,245,245,.13)' }
};
// The page as it is laid out on a wide screen, 1440 across, drawn onto one texture.
function paint(night) {
  const canvas = document.createElement('canvas'), across = small() ? 768 : 1280, scale = across / 1440, ink = INK[night ? 'night' : 'day'];
  canvas.width = across; canvas.height = Math.round(across * PAGE.length / PAGE.width);
  const g = canvas.getContext('2d'), height = canvas.height / scale, font = getComputedStyle(document.documentElement).getPropertyValue('--ui-font') || 'sans-serif';
  const at = Object.fromEntries(SECTIONS.map(section => [section.id, section.from * height]));
  g.scale(scale, scale);
  const box = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const set = (px, weight) => { g.font = `${weight} ${px}px ${font}`; g.letterSpacing = `${px * (px > 40 ? -.045 : -.012)}px`; };
  const type = (text, x, y, px, weight = 520, fill = ink.text, align = 'left') => { set(px, weight); g.fillStyle = fill; g.textAlign = align; g.fillText(text, x, y); };
  const flow = (text, x, y, width, px, lead, fill, most = 9) => {
    set(px, 520);
    const lines = [''];
    for (const word of text.split(' ')) { const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word; if (g.measureText(next).width > width && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next; }
    lines.slice(0, most).forEach((line, i) => type(line + (i === most - 1 && lines.length > most ? '…' : ''), x, y + i * lead, px, 520, fill));
    return y + Math.min(lines.length, most) * lead;
  };
  const art = (img, x, y, w, h, r, top = 0) => {
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip();
    if (img) { const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k; g.globalAlpha = .7; g.drawImage(img, x + (w - iw) / 2, y + (h - ih) * top, iw, ih); }
    else { g.globalAlpha = .28; g.fillStyle = ink.line; g.fillRect(x, y, w, h); }
    g.restore();
  };
  const head = (id, name) => { type(name, 130, at[id] + 150, 96, 750); return at[id]; };
  // Paper, soft at its edges as wet paper is.
  g.save(); g.filter = 'blur(22px)'; box(34, 34, 1372, height - 68, 60, ink.paper); g.restore();

  type(page.eyebrow, 96, 170, 25, 600, ink.soft);
  page.title.forEach((line, i) => type(line, 90, 290 + i * 116, 118, 750));
  let x = 92;
  page.actions.forEach((label, i) => { set(25, 600); const w = g.measureText(label).width + 70; box(x, 452, w, 66, 33, i ? ink.card : ink.panel); type(label, x + 35, 493, 25, 600, i ? ink.text : ink.on); x += w + 18; });

  let y = head('about', 'About') + 236;
  for (const text of page.about) y = flow(text, 135, y, 610, 31, 45, ink.text) + 20;
  art(page.face, 846, at.about + 88, 440, 580, [220, 220, 18, 18], .2);

  y = head('projects', 'Projects');
  page.cards.forEach((card, i) => {
    const big = i < 2, w = big ? 573 : 277, h = big ? 428 : 306, column = big ? i : (i - 2) % 4, line = big ? 0 : 1 + Math.floor((i - 2) / 4);
    const cx = 135 + column * (w + (big ? 24 : 20.6)), cy = y + 200 + (line ? 450 + (line - 1) * 326 : 0);
    box(cx, cy, w, h, 18, ink.card); art(card.art, cx + 9, cy + 9, w - 18, big ? 300 : 168, 12);
    type(card.name, cx + 24, cy + (big ? 356 : 218), big ? 40 : 30, 720);
    flow(card.line, cx + 24, cy + (big ? 396 : 250), w - 44, big ? 25 : 20, big ? 30 : 25, ink.soft, 2);
  });

  y = head('experience', 'Experience');
  const water = g.createLinearGradient(0, y + 220, 0, y + 860);
  [['#6fd6ea', 0], ['#177f9d', .5], ['#0a2747', 1]].forEach(([colour, stop]) => water.addColorStop(stop, colour));
  box(135, y + 220, 104, 640, 30, water);
  page.roles.forEach((role, i) => {
    const ry = y + 262 + i * 216;
    type(role.name, 296, ry, 42, 720); type(role.when, 1305, ry, 24, 620, ink.soft, 'right'); flow(role.line, 296, ry + 48, 720, 28, 40, ink.text, 3);
  });

  y = at.contact;
  box(135, y + 34, 1170, 380, 26, ink.panel); type('Contact', 190, y + 170, 92, 750, ink.on); flow(page.contact, 194, y + 226, 430, 27, 38, ink.on, 3);
  page.links.forEach((name, i) => { box(742, y + 74 + i * 104, 506, 86, 43, ink.pill); type(name, 800, y + 127 + i * 104, 28, 680, ink.on); });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8; texture.minFilter = THREE.LinearMipmapLinearFilter;
  uniforms.uPage.value?.dispose(); uniforms.uPage.value = texture; painted = night;
}
const idle = work => (window.requestIdleCallback ?? setTimeout)(work, { timeout: 1500 });
async function lay(scene) {
  await document.fonts.load('700 40px Manrope');
  page = await readPage();
  build(scene); idle(() => paint(look.uLookNight.value > .5));
}

// The one thing to do here: come up through the page. It is marked where the visitor is looking, on the page itself.
const tag = document.createElement('button');
tag.type = 'button'; tag.className = 'w-tag'; tag.hidden = true; tag.style.cssText = 'position:fixed;z-index:var(--o-z-hud)';
tag.innerHTML = '<kbd class="w-key">R</kbd><span>Read</span><small></small>';
document.body.append(tag);
const label = tag.lastElementChild;
const ray = new THREE.Vector3(), spot = new THREE.Vector3(), steady = new THREE.Vector3();
let under = null, looked = 0, told = false, sent = 0, reading = recall('reading');
try { told = sessionStorage.getItem(TOLD) === '1'; } catch { /* Then it is said once a visit. */ }
listen('reading', place => { reading = place; });

// Where the view meets the page, or null when it does not, or from too far down.
function overhead(camera) {
  camera.getWorldDirection(ray);
  const rise = -camera.position.y; if (ray.y < .16 || rise < .6 || rise > REACH + 14) return null;
  spot.copy(camera.position).addScaledVector(ray, rise / ray.y);
  const [across, down] = seaToPage(spot.x, spot.z);
  return across > .02 && across < .98 && down > .01 && down < .99 && spot.distanceTo(camera.position) < 42 ? { across, down, close: rise < REACH } : null;
}
function comeUp() {
  if (!under) return;
  const [x, , z] = window.oceanDiagnostics.playerPosition, section = sectionAt(under.down);
  remember('diving', [Math.min(1, Math.max(0, seaToPage(x, z)[0])), under.down, 0]); sent = 9;
  const wash = document.createElement('div');
  wash.style.cssText = 'position:fixed;inset:0;z-index:var(--o-z-toast);background:var(--w-lift);opacity:0;transition:opacity .42s ease-in';
  document.body.append(wash); void wash.offsetWidth; wash.style.opacity = '1';
  // Coming back with the browser's Back finds the sea as it was, not behind the wash.
  addEventListener('pageshow', () => wash.remove(), { once: true });
  setTimeout(() => location.assign('/#' + section.id), 430);
}
tag.addEventListener('click', comeUp);
addEventListener('keydown', event => {
  if (event.code !== 'KeyR' || event.repeat || tag.hidden || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
  event.preventDefault(); comeUp();
});
function showTag(camera, dt) {
  const free = (window.oceanTour?.status ?? 'off') === 'off' && !document.querySelector('dialog[open]') && !document.body.dataset.menu && document.body.dataset.clearUi !== 'true' && document.body.dataset.safetyStop !== 'true';
  under = free ? overhead(camera) : null;
  if (!under) { looked = 0; if (!tag.hidden) tag.hidden = true; return; }
  looked += dt;
  if (!told && looked > .8) {
    told = true; try { sessionStorage.setItem(TOLD, '1'); } catch { /* Said again next time. */ }
    say('Overhead', reading ? 'The page you were reading. The light is where you stopped.' : 'The reading page, from underneath.');
  }
  // It is pinned to the page where it was put, and is put again once that place has left the view or its section.
  const name = sectionAt(under.down).name;
  ray.copy(steady).project(camera);
  if (!under.close || looked < .35) { tag.hidden = true; return; }
  if (tag.hidden || label.textContent !== name || ray.z > 1 || Math.abs(ray.x) > .72 || Math.abs(ray.y) > .72) {
    tag.firstElementChild.style.display = document.documentElement.dataset.input === 'touch' ? 'none' : '';
    tag.hidden = false; steady.copy(spot); ray.copy(steady).project(camera);
    if (label.textContent !== name) { label.textContent = name; tag.setAttribute('aria-label', `Come up and read ${name}`); }
  }
  tag.style.transform = `translate(${((ray.x * .5 + .5) * innerWidth).toFixed(1)}px,${((.5 - ray.y * .5) * innerHeight).toFixed(1)}px)`;
}

onFrame((dt, controls, state, diving, player) => {
  if (!diving) { if (sheet?.visible) { sheet.visible = rays.visible = false; uniforms.uShown.value = 0; } if (!tag.hidden) tag.hidden = true; return; }
  if (!asked) { asked = true; lay(controls.getScene()).catch(() => { /* No page to be found: the sea is as it was. */ }); }
  if (!uniforms?.uPage.value || !look.uLookCausticMap.value) return;
  const camera = controls.getCamera(), night = look.uLookNight.value;
  sheet.visible = camera.position.y > -FAR && camera.position.y < 0;
  // The page has a day and a night of its own; it is painted again when the hour has clearly turned.
  if (painted !== null && (painted ? night < .42 : night > .58)) { const next = !painted; painted = null; idle(() => paint(next)); }
  const easing = state.reducedMotion ? 1 : 1 - Math.exp(-dt * .9);
  uniforms.uShown.value += (1 - uniforms.uShown.value) * easing;
  uniforms.uSea.value.set(sea.gain, sea.chop, sea.swell, 0); uniforms.uSeaTime.value = look.uLookTime.value + sea.shift;
  if (reading) {
    const read = uniforms.uRead.value;
    if (!uniforms.uReading.value) read.set(reading[0], reading[1]);
    read.x += (reading[0] - read.x) * (1 - Math.exp(-dt * 2.4)); read.y += (reading[1] - read.y) * (1 - Math.exp(-dt * 2.4));
    uniforms.uReading.value += (1 - uniforms.uReading.value) * easing;
  }
  rays.visible = sheet.visible && uniforms.uReading.value > .01;
  showTag(camera, dt);
  if ((sent -= dt) <= 0) { sent = 1; const [across, down] = seaToPage(player.x, player.z); remember('diving', [Math.min(1, Math.max(0, across)), Math.min(1, Math.max(0, down)), toDisplayDepth(-player.y)]); }
});
window.oceanPage = { get sheet() { return sheet; }, get uniforms() { return uniforms; }, get under() { return under; }, comeUp, pageToSea };
