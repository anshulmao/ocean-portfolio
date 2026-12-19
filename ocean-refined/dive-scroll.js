// Keep the reading site's depth gauge in sync when CSS scroll timelines are
// unavailable or the visitor has requested reduced motion.
const gauge = document.querySelector('.dv-gauge');
if (gauge) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const supportsScrollTimeline = CSS.supports('animation-timeline: scroll(root)');

  if (!supportsScrollTimeline || reducedMotion.matches) {
    document.documentElement.classList.add('dv-scroll-fallback');

    const readout = gauge.querySelector('.dv-gauge-value');
    const fill = gauge.querySelector('.dv-gauge-rail i');
    let frame = 0;

    const update = () => {
      frame = 0;
      const root = document.scrollingElement;
      const range = root.scrollHeight - root.clientHeight;
      const progress = range > 0 ? Math.min(1, Math.max(0, root.scrollTop / range)) : 0;
      readout.textContent = String(Math.round(progress * 40)).padStart(2, '0');
      fill.style.setProperty('--gauge-progress', progress);
      const darkness = progress < .3 ? progress / .3 * .85 : .85 + Math.min(1, (progress - .3) / .35) * .15;
      root.style.setProperty('--dive-darkness', darkness);
    };

    const scheduleUpdate = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    addEventListener('scroll', scheduleUpdate, {passive: true});
    addEventListener('resize', scheduleUpdate, {passive: true});
    reducedMotion.addEventListener?.('change', ({matches}) => {
      document.documentElement.classList.toggle('dv-scroll-fallback', matches || !supportsScrollTimeline);
      scheduleUpdate();
    });
    update();
  }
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

// Load the optional choreography after first paint. Keep native scrolling,
// anchors and the complete static layout when data or motion is constrained.
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let surfaceMotion;
let loadingMotion = false;
function motionAllowed() {
  return readingRoot.classList.contains('dv-ambient-ready') &&
    !motionPreference.matches && !navigator.connection?.saveData;
}

// Both vendored builds publish globals and require classic script semantics.
function loadClassic(file) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(file, import.meta.url);
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

async function syncSurfaceMotion() {
  if (!motionAllowed()) {
    surfaceMotion?.revert();
    surfaceMotion = null;
    return;
  }
  if (surfaceMotion || loadingMotion || !document.querySelector('.dv-hero')) return;
  loadingMotion = true;
  try {
    if (!window.gsap) await loadClassic('./vendor/gsap.min.js');
    if (!window.ScrollTrigger) await loadClassic('./vendor/ScrollTrigger.min.js');
    if (!motionAllowed()) return;
    const {gsap, ScrollTrigger} = window;
    gsap.registerPlugin(ScrollTrigger);
    surfaceMotion = gsap.context(() => {
      const horizon = gsap.timeline({
        defaults: {ease: 'none'},
        scrollTrigger: {trigger: '.dv-hero', start: 'top top', end: 'bottom top', scrub: true},
      });
      horizon.to('.dv-porthole-glass picture', {yPercent: 8, scale: 1.18}, 0)
        .to('.dv-moon', {y: () => innerHeight * .19}, 0)
        .to('.dv-wake', {opacity: 0}, 0);

      // The next pair rises over the upper edge of the previous pair.
      for (const card of document.querySelectorAll('.dv-find-item')) {
        gsap.to(card.querySelector('.dv-find'), {
          scale: .94, y: 84, transformOrigin: '50% top', ease: 'none',
          scrollTrigger: {trigger: card, start: 'top 8%', end: 'bottom top', scrub: true},
        });
      }
      for (const strap of document.querySelectorAll('.dv-head .dv-strap')) {
        gsap.from(strap.children, {
          opacity: .42, stagger: .09, ease: 'none',
          scrollTrigger: {trigger: strap, start: 'top 95%', end: 'top 72%', scrub: true},
        });
      }
    });
  } catch (error) {
    console.warn('Surface motion unavailable', error);
  } finally {
    loadingMotion = false;
  }
}

motionPreference.addEventListener('change', syncSurfaceMotion);
new MutationObserver(syncSurfaceMotion).observe(readingRoot, {attributes: true, attributeFilter: ['class']});
requestAnimationFrame(() => requestAnimationFrame(syncSurfaceMotion));
