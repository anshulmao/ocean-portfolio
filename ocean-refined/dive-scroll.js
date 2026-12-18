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


// An opt-in miniature of the existing ocean stills, never a second WebGL world.
// Full motion cycles only after Play; reduced motion offers an instant day/night switch.
const miniature = document.querySelector('.dv-porthole');
const miniatureButton = miniature?.querySelector('.dv-scene-toggle');
if (miniatureButton) {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const isReduced = () => preference.matches || !readingRoot.classList.contains('dv-ambient-ready');
  const resetPreview = () => {
    miniature.removeAttribute('data-playing');
    miniature.removeAttribute('data-night');
    miniatureButton.setAttribute('aria-pressed', 'false');
    miniatureButton.textContent = isReduced() ? 'Show night' : 'Play day / night';
  };
  miniatureButton.hidden = false;
  miniatureButton.addEventListener('click', () => {
    if (isReduced()) {
      const night = miniature.toggleAttribute('data-night');
      miniatureButton.textContent = night ? 'Show day' : 'Show night';
      miniatureButton.setAttribute('aria-pressed', String(night));
    } else {
      const playing = miniature.toggleAttribute('data-playing');
      miniatureButton.textContent = playing ? 'Stop preview' : 'Play day / night';
      miniatureButton.setAttribute('aria-pressed', String(playing));
    }
  });
  preference.addEventListener?.('change', resetPreview);
  addEventListener('storage', ({key}) => { if (!key || key === 'ocean-motion') resetPreview(); });
  addEventListener('pageshow', resetPreview);
  if ('IntersectionObserver' in window) new IntersectionObserver(([entry]) => miniature.toggleAttribute('data-offscreen', !entry.isIntersecting)).observe(miniature);
  resetPreview();
}
