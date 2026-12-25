// The coach line: one line of help at a time, shown the first time it is useful and never again once the visitor has
// done what it teaches. The surface uses it now (look around, step ashore); an island and a dive can use the same line.
//
//   coach.show('look', 'Drag to look around')         puts the line up, unless 'look' is already learned; returns whether it is up
//   coach.show(id, text, {until, placement, within})  until: what retires it (see watch below); placement: 'bottom' (above
//                                                     the corner controls, the default) or 'top' (under the top bar);
//                                                     within: the element to stand in, for a layer that covers the page
//   coach.done('look')                                the visitor did it (or dismissed the line): retired for good
//   coach.hide()                                      put away without retiring it: the state it belongs to has ended
//
// One line is up at a time: a new one takes the place of the one before, which may come back later. What has been
// learned is kept in localStorage under one key, as the diver's greeting is under 'ocean-diver-met' (diver-profile.js).
// The line is a polite live region that is in the page before any text is written to it, so each line is read out once.
// Its looks are in coach.css; it moves only with the page's own arrivals, so reduced motion leaves it still.
const KEY = 'ocean-coach';
const page = typeof document !== 'undefined';
const learned = new Set();
try { for (const id of JSON.parse(localStorage.getItem(KEY) || '[]')) if (typeof id === 'string') learned.add(id); } catch { /* storage is off, or holds something this page did not write: nothing is learned yet */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...learned])); } catch { /* the line still retires for this visit */ } };

let root = null, line = null, current = null, release = null;
if (page) {
  root = document.createElement('div');
  root.id = 'coach'; root.className = 'coach'; root.dataset.empty = 'true';
  root.innerHTML = '<p class="coach-line" role="status" aria-live="polite"></p><button type="button" class="coach-close" aria-label="Dismiss this tip" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
  line = root.firstElementChild;
  root.lastElementChild.addEventListener('click', () => done(current));
  document.body.append(root);
}

// What retires a line by itself: the name of an event on window, a function that is handed the retiring call (and may
// return its own clean-up), or a promise. Left out, the caller says when with done(id).
function watch(id, until) {
  const retire = () => done(id);
  if (typeof until === 'string') { addEventListener(until, retire, { once: true }); return () => removeEventListener(until, retire); }
  if (typeof until === 'function') { const stop = until(retire); return typeof stop === 'function' ? stop : null; }
  if (typeof until?.then === 'function') { let live = true; until.then(() => { if (live) retire(); }, () => {}); return () => { live = false; }; }
  return null;
}

export function show(id, text, { until, placement = 'bottom', within } = {}) {
  if (!page || !id || !text || learned.has(id)) return false;
  if (current === id) { if (line.textContent !== text) line.textContent = text; return true; }
  hide();
  const home = within || document.body;
  if (root.parentNode !== home) home.append(root);
  current = id; root.dataset.coach = id; root.dataset.placement = placement === 'top' ? 'top' : 'bottom';
  delete root.dataset.empty; root.lastElementChild.hidden = false;
  line.textContent = text;
  const stop = watch(id, until);
  // A condition that was already met retired the line while it was being set up.
  if (current === id) release = stop; else stop?.();
  return current === id;
}
// Without an id, whichever line is up; with one, only that line.
export function hide(id) {
  if (!current || (id && id !== current)) return false;
  const stop = release; release = null; current = null;
  root.dataset.empty = 'true'; delete root.dataset.coach; root.lastElementChild.hidden = true; line.textContent = '';
  stop?.();
  return true;
}
// Returns whether this was the first time.
export function done(id) {
  if (!id) return false;
  const first = !learned.has(id);
  if (first) { learned.add(id); save(); }
  hide(id);
  return first;
}
export const coach = {
  show, hide, done,
  get current() { return current; },
  get text() { return current ? line.textContent : ''; },
  learned: id => learned.has(id),
  // For QA: forget everything, so each line can be seen again.
  reset() { hide(); learned.clear(); save(); },
};
if (typeof window !== 'undefined') window.oceanCoach = coach;
