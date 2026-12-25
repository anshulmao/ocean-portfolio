// The reading page is the surface of the sea: it lies on the water over the reef. Both halves use this one measure, so a
// place on the page and the place under it in the water are the same place. No page and no scene here, only numbers.

// World metres. The page's top is towards the shallows (+z) and its bottom out over the deep end; read from above, its
// right-hand side is towards -x.
export const PAGE = { width: 44, length: 126, top: 16 };
// The sections in reading order, as fractions of the page's length. Each covers its own site: the helmet is under About,
// the wreck under Projects and the nautilus under Experience, and the water gets deeper in the order the page reads.
export const SECTIONS = [
  { id: 'top', name: 'the page', from: 0, to: 18 / 126 },
  { id: 'about', name: 'About', from: 18 / 126, to: 40 / 126 },
  { id: 'projects', name: 'Projects', from: 40 / 126, to: 78 / 126 },
  { id: 'experience', name: 'Experience', from: 78 / 126, to: 108 / 126 },
  { id: 'contact', name: 'Contact', from: 108 / 126, to: 1 }
];
const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const ease = t => t * t * (3 - 2 * t);

// across: 0 at the page's left edge, 1 at its right. down: 0 at its top, 1 at its bottom.
export const pageToSea = (across, down) => [PAGE.width * (.5 - across), PAGE.top - PAGE.length * down];
export const seaToPage = (x, z) => [.5 - x / PAGE.width, (PAGE.top - z) / PAGE.length];
export const sectionAt = down => SECTIONS.find(section => down < section.to) ?? SECTIONS.at(-1);

// The course down the page: over each site in turn (reef.js LANDMARKS), from the helmet to the wreck to the nautilus.
const COURSE = [[-12, -15], [18, -39], [-18, -82]].map(([x, z]) => seaToPage(x, z));
export function courseAt(down) {
  if (down <= COURSE[0][1]) return COURSE[0][0];
  for (let i = 1; i < COURSE.length; i++) {
    const [x0, y0] = COURSE[i - 1], [x1, y1] = COURSE[i];
    if (down <= y1) return x0 + (x1 - x0) * ease((down - y0) / (y1 - y0));
  }
  return COURSE.at(-1)[0];
}

// A laid-out page has its sections at other heights than the page on the sea: long on a phone, short on a desktop. tops
// holds where each section starts, in pixels, and last the page's end; between two of them the two pages run in step.
export function downAt(tops, y) {
  for (let i = 0; i < SECTIONS.length; i++) if (y < tops[i + 1] || i === SECTIONS.length - 1) {
    const { from, to } = SECTIONS[i], height = tops[i + 1] - tops[i];
    return from + (to - from) * (height > 0 ? clamp((y - tops[i]) / height) : 0);
  }
}
export function pixelsAt(tops, down) {
  const i = SECTIONS.indexOf(sectionAt(clamp(down))), { from, to } = SECTIONS[i];
  return tops[i] + (tops[i + 1] - tops[i]) * clamp((down - from) / (to - from));
}

// What one half knows of the other: the part of the page that was on screen (its top and bottom, as down) and where the
// diver was (across, down, depth in metres), each with the time. It stays on this device, and a browser that keeps
// nothing gets both halves as they are without it.
const KEYS = { reading: ['portfolio-reading', 3], diving: ['portfolio-diving', 4] };
export function parsePlace(kind, text) {
  try {
    const place = JSON.parse(text), size = KEYS[kind][1];
    return Array.isArray(place) && place.length === size && place.every(Number.isFinite) ? place : null;
  } catch { return null; }
}
export function recall(kind) { try { return parsePlace(kind, localStorage.getItem(KEYS[kind][0])); } catch { return null; } }
export function remember(kind, place) {
  try { localStorage.setItem(KEYS[kind][0], JSON.stringify([...place.map(n => Math.round(n * 1e4) / 1e4), Date.now()])); } catch { /* Kept nowhere, then. */ }
}
// With both halves open side by side, each hears the other move.
export function listen(kind, heard) {
  addEventListener('storage', event => { if (event.key === KEYS[kind][0]) { const place = parsePlace(kind, event.newValue); if (place) heard(place); } });
}
