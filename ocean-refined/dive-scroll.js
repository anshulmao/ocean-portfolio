// Keep navigation in step with reading, including back/forward and the short final section.
const sections = [...document.querySelectorAll('main > .dv-section, .folio-index')];
const tabs = sections.map(section => document.querySelector(`:is(.dv-tabs,.folio-nav nav) a[href="#${section.id}"]`));
if (tabs.length) {
  let frame = 0;
  let current = -1;
  const update = () => {
    frame = 0;
    const end = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const line = Math.max(150, innerHeight * .35);
    const active = end ? tabs.length - 1 : sections.findLastIndex(section => section?.getBoundingClientRect().top <= line);
    if (active === current) return;
    tabs[current]?.removeAttribute('aria-current');
    tabs[active]?.setAttribute('aria-current', 'location');
    current = active;
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  for (const event of ['scroll', 'resize', 'pageshow']) addEventListener(event, schedule, {passive:true});
  document.fonts.ready.then(schedule);
  update();
}

// Keep the finite surface ambience static without JavaScript or after a visitor opts out.
// A hidden tab pauses the same pass; returning does not start a new loop.
const readingRoot = document.documentElement;
const setAmbient = () => {
  let reduce = false;
  try { reduce = localStorage.getItem('ocean-motion') === 'reduced'; } catch {}
  readingRoot.classList.toggle('dv-ambient-ready', !reduce);
};
const setAmbientVisibility = () => readingRoot.classList.toggle('dv-ambient-hidden', document.hidden);
setAmbientVisibility();
setAmbient();
document.addEventListener('visibilitychange', setAmbientVisibility);
addEventListener('storage', ({key}) => { if (!key || key === 'ocean-motion') setAmbient(); });
addEventListener('pageshow', setAmbient);
