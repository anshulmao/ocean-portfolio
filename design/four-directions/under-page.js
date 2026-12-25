// Somebody is swimming under this page: the visitor. While they read, their diver keeps under the part they are reading,
// going from side to side as the reef's own course does, and after a dive it is where they came up. The ocean shows the
// other side of the same thing (page-above.js): this page overhead, with the light coming through where they stopped.
// It is a picture behind the words. Without it, or without motion or storage, the page reads the same.
import { SECTIONS, courseAt, downAt, listen, pixelsAt, recall, remember } from './page-surface.js';

// FRAMES: the swim strip's kick cycle. BREATH: from one breath to the next (ms). LIVE: a sea that has moved within this
// long (ms) is open beside the page, and the diver goes where the visitor swims there.
const FRAMES = 8, BREATH = 4800, LIVE = 2500;
const sheet = document.createElement('style');
sheet.textContent = `
.daybreak-reading{isolation:isolate}
.under-page{position:absolute;top:0;height:100%;z-index:-1;overflow:clip;pointer-events:none;user-select:none}
.under-diver{position:absolute;left:0;top:0;width:var(--under);height:calc(var(--under)*2);margin:calc(var(--under)*-1) 0 0 calc(var(--under)*-.5);opacity:0;transition:opacity 1.1s ease;will-change:transform}
.under-diver[data-here]{opacity:.42}
.under-diver i{position:absolute;inset:0;background:url(${new URL('./daybreak-media/diver-above.webp', import.meta.url)}) 0 0/${FRAMES * 100}% 100%;filter:blur(.6px) saturate(.86);animation:under-hover 5.2s ease-in-out infinite alternate}
.under-bubble{position:absolute;width:var(--size);height:var(--size);margin:calc(var(--size)/-2);opacity:0;border-radius:50%;border:1.5px solid #2f7f8d;background:radial-gradient(circle at 34% 30%,#fff 0 13%,#fff0 26%),#bfe9ea42;animation:under-rise 2.5s var(--late) cubic-bezier(.3,.1,.5,1) both}
.under-bubble::after{content:"";position:absolute;inset:-3px;border-radius:50%;border:1.5px solid #3f93a0;opacity:0;animation:under-ring 1.2s calc(var(--late) + 2.36s) ease-out both}
[data-daybreak-sky="night"] .under-diver[data-here]{opacity:.5}
[data-daybreak-sky="night"] .under-diver i{filter:blur(.6px) brightness(1.42) saturate(.9)}
[data-daybreak-sky="night"] .under-bubble,[data-daybreak-sky="night"] .under-bubble::after{border-color:#a9dfe2}
@keyframes under-hover{to{translate:2px 5px;rotate:1.3deg}}
@keyframes under-rise{0%{opacity:0;transform:scale(.22)}16%{opacity:.5}90%{opacity:.62}100%{opacity:0;transform:translate(var(--to-x),var(--to-y)) scale(1.06)}}
@keyframes under-ring{0%{opacity:.6;transform:scale(.7)}100%{opacity:0;transform:scale(3.1)}}
@media(prefers-reduced-motion:reduce){.under-diver i{animation:none}.under-diver{transition-duration:.4s}}
@media print{.under-page{display:none}}`;

const still = matchMedia('(prefers-reduced-motion: reduce)');
const water = document.querySelector('.daybreak-reading');
const parts = SECTIONS.map(section => document.getElementById(section.id));

if (water && parts.every(Boolean)) {
  const layer = document.createElement('div'), diver = document.createElement('div'), body = document.createElement('i');
  layer.className = 'under-page'; layer.setAttribute('aria-hidden', 'true'); diver.className = 'under-diver';
  diver.append(body); layer.append(diver);
  let tops = [], covers = [], edge = 0, width = 0, height = 0, size = 0;
  // Where the diver is in the layer, which way it faces (0 is up the page), its speed (px a second) and how deep it has
  // gone to pass under something (0 to 1).
  const at = { x: 0, y: 0, facing: Math.PI, speed: 0, kick: 0, deep: 0, placed: false }, goal = { x: 0, y: 0 };
  let sea = null, frame = 0, last = 0, near = false, breath = 0, told = 0, telling = 0, resting = null;

  // What lies on the water: every line of words, every picture and card, as boxes in the layer.
  function survey() {
    const line = document.createRange(); covers = [];
    for (const node of water.querySelectorAll('h2,h3,p,small,img,.project,.dv-track')) {
      if (!node.matches('.project') && node.closest('.project')) continue;
      line.selectNodeContents(node);
      for (const box of node.matches('h2,h3,p,small') ? line.getClientRects() : [node.getBoundingClientRect()]) covers.push([box.left, box.top + scrollY - edge, box.right, box.bottom + scrollY - edge]);
    }
  }
  function measure() {
    const box = water.getBoundingClientRect();
    width = document.documentElement.clientWidth; height = box.height; edge = box.top + scrollY;
    size = Math.round(Math.min(86, Math.max(56, width * .062)));
    tops = parts.map(part => part.getBoundingClientRect().top + scrollY); tops[0] = 0; tops.push(document.documentElement.scrollHeight);
    layer.style.left = -box.left + 'px'; layer.style.width = width + 'px'; layer.style.setProperty('--under', size + 'px');
    survey();
  }
  const keepIn = (n, end) => Math.min(end, Math.max(size * .5, n));
  function covered(x, y, w, h) {
    let area = 0;
    for (const [left, top, right, bottom] of covers) area += Math.max(0, Math.min(x + w, right) - Math.max(x - w, left)) * Math.max(0, Math.min(y + h, bottom) - Math.max(y - h, top));
    return area / (w * h * 4);
  }
  // The course, or the clear water nearest to it: the diver swims beside the words where the page leaves room.
  function clear(course, y) {
    let best = course, least = covered(course, y, size * .4, size) - .04;
    for (let i = 0; i <= 24; i++) {
      const x = keepIn(width * i / 24, width - size * .5), cost = covered(x, y, size * .4, size) + Math.abs(x - course) / width * .5 - (Math.abs(x - goal.x) < width / 40 ? .08 : 0);
      if (cost < least) { least = cost; best = x; }
    }
    return best;
  }
  const live = () => sea && Date.now() - sea[3] < LIVE;
  function aim(y = scrollY + innerHeight * .6) {
    if (live()) y = pixelsAt(tops, sea[1]);
    goal.y = keepIn(y - edge, height - size);
    const course = keepIn((live() ? sea[0] : courseAt(downAt(tops, y))) * width, width - size * .5);
    goal.x = live() ? course : clear(course, goal.y);
  }
  // Under words the diver goes deeper, so it is smaller and fainter and they stay as easy to read.
  const wantsDeep = () => [-.62, 0, .62].some(n => covered(at.x + Math.sin(at.facing) * size * n, at.y - Math.cos(at.facing) * size * n, size * .3, size * .3) > .02) ? 1 : 0;
  function draw() {
    diver.style.transform = `translate3d(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px,0) rotate(${at.facing.toFixed(3)}rad) scale(${(1 - at.deep * .16).toFixed(3)})`;
    body.style.opacity = (1 - at.deep * .7).toFixed(3);
    body.style.backgroundPositionX = Math.floor(at.kick % FRAMES) / (FRAMES - 1) * 100 + '%';
  }
  function swim(now) {
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    const dx = goal.x - at.x, dy = goal.y - at.y, far = Math.hypot(dx, dy), close = far < size * .7;
    // It turns before it goes, as a swimmer does, so a change of course is an arc.
    const off = Math.atan2(dx, -dy) - at.facing, turn = Math.atan2(Math.sin(off), Math.cos(off));
    const wanted = close ? 0 : Math.min(620, 40 + far * .95) * Math.max(.18, Math.cos(turn));
    at.speed += (wanted - at.speed) * Math.min(1, dt * 1.9);
    if (!close) at.facing += Math.max(-2.7 * dt, Math.min(2.7 * dt, turn));
    at.x += Math.sin(at.facing) * at.speed * dt; at.y -= Math.cos(at.facing) * at.speed * dt;
    at.kick += dt * (3.4 + at.speed / 42);
    const deep = wantsDeep(); at.deep += (deep - at.deep) * Math.min(1, dt * 5);
    draw();
    frame = !close || at.speed > 5 || Math.abs(deep - at.deep) > .02 ? requestAnimationFrame(swim) : 0;
  }
  // A long jump down the page is not swum: the diver comes in from the edge of what is on screen.
  function arrive() {
    const up = goal.y < at.y ? 1 : -1, reach = innerHeight * .75 + size;
    if (at.placed && Math.abs(goal.y - at.y) < reach * 1.7) return;
    Object.assign(at, { x: goal.x, y: goal.y + up * reach, facing: up > 0 ? 0 : Math.PI, speed: 260, placed: true });
  }
  // With reduced motion nothing travels: the diver rests in each section and fades from one to the next.
  function rest() {
    const section = SECTIONS.findIndex((part, i) => scrollY + innerHeight * .6 < tops[i + 1]);
    if (section === resting || section < 1) return;
    resting = section; delete diver.dataset.here;
    setTimeout(() => {
      if (resting !== section) return;
      aim(tops[section] + Math.min(innerHeight * .5, (tops[section + 1] - tops[section]) * .5));
      Object.assign(at, goal, { facing: 2.7, speed: 0, placed: true }); at.deep = wantsDeep(); draw(); diver.dataset.here = '';
    }, 420);
  }
  function follow() {
    if (!near || document.hidden) return;
    if (still.matches) { rest(); return; }
    aim(); arrive(); diver.dataset.here = '';
    if (!frame) { last = performance.now(); frame = requestAnimationFrame(swim); }
    if (!breath) breathe(1400);
  }
  function bubbles(count, x, y, spread) {
    for (let i = 0; i < count; i++) {
      const bubble = document.createElement('b'); bubble.className = 'under-bubble';
      const put = { '--size': 6 + Math.random() * 13 + 'px', '--late': i * .11 + Math.random() * .1 + 's', '--to-x': (Math.random() - .5) * spread + 'px', '--to-y': -(.2 + Math.random()) * spread * .6 + 'px', left: x + 'px', top: y + 'px' };
      for (const [name, value] of Object.entries(put)) bubble.style.setProperty(name, value);
      layer.append(bubble); setTimeout(() => bubble.remove(), 6500);
    }
  }
  function breathe(wait = BREATH) {
    breath = setTimeout(() => {
      breath = 0;
      if (!near || document.hidden || still.matches) return;
      bubbles(5, at.x + Math.sin(at.facing) * size * .82, at.y - Math.cos(at.facing) * size * .82, 46);
      breathe();
    }, wait);
  }
  function tell() {
    telling = 0; told = performance.now();
    remember('reading', [downAt(tops, scrollY), downAt(tops, scrollY + innerHeight)]);
  }
  function read() {
    follow();
    if (!telling) telling = setTimeout(tell, Math.max(0, 260 - (performance.now() - told)));
  }

  document.head.append(sheet); measure(); water.prepend(layer);
  // Back from the sea: the diver is where the visitor came up, and their breath is still breaking there.
  const swam = recall('diving');
  if (swam && Date.now() - swam[3] < 15000) {
    Object.assign(at, { x: keepIn(swam[0] * width, width - size * .5), y: keepIn(pixelsAt(tops, swam[1]) - edge, height - size), facing: 0, placed: true });
    if (!still.matches) setTimeout(() => bubbles(16, at.x, at.y, 150), 500);
  }
  listen('diving', place => { sea = place; follow(); });
  new IntersectionObserver(([entry]) => { near = entry.isIntersecting; if (near) follow(); else { cancelAnimationFrame(frame); frame = 0; } }, { rootMargin: '80px' }).observe(water);
  new ResizeObserver(() => { measure(); resting = null; read(); }).observe(document.body);
  addEventListener('scroll', read, { passive: true });
  document.addEventListener('visibilitychange', follow);
}
