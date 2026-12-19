/* A single 4.6s shot of this portfolio’s 3D world, with no live engine on the reading page. */
const film = document.querySelector('[data-daybreak-film]');
if (film && 'IntersectionObserver' in window && !navigator.connection?.saveData) {
  const shore = film.closest('.shore');
  const poster = shore.querySelector('.shore-image');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false;
  let posterReady = false;

  function update() {
    if (reduced.matches || !visible || document.hidden) {
      film.pause();
      if (reduced.matches) film.classList.remove('is-playing');
      return;
    }
    if (!posterReady || film.ended) return;
    if (!film.getAttribute('src')) {
      const canUseMP4 = film.canPlayType('video/mp4; codecs="avc1.64001F"');
      film.src = canUseMP4 ? film.dataset.daybreakFilm : film.dataset.daybreakFilm.replace(/\.mp4$/, '.webm');
    }
    // Safari or power-saving policies may decline autoplay. Keep the still in that case.
    film.play().catch(() => {});
  }

  poster.decode().then(() => {
    const idle = () => { posterReady = true; update(); };
    if ('requestIdleCallback' in window) requestIdleCallback(idle, { timeout: 700 });
    else setTimeout(idle, 0);
  }).catch(() => {});
  film.addEventListener('playing', () => {
    if (!reduced.matches) film.classList.add('is-playing');
  });
  film.addEventListener('error', () => film.classList.remove('is-playing'));
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= 0.25;
    update();
  }, { threshold: [0, 0.25] });
  observer.observe(shore);
  reduced.addEventListener('change', update);
  document.addEventListener('visibilitychange', update);
}
