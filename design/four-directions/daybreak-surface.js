// Only the Daybreak backdrop loops. The scroll reveals are still one-shot.
const shore = document.querySelector('.shore');
const skySwitch = document.querySelector('[data-daybreak-switch]');
const motionSwitch = document.querySelector('[data-daybreak-motion]');
if (shore && skySwitch && motionSwitch) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const night = document.querySelector('[data-daybreak-night]');
  const scenes = new Map();
  let active = 'dawn', desired = 'dawn', visible = false, userPaused = false, action = 0, request = 0;

  const systemAllowsMotion = () =>
    !reduced.matches && !connection?.saveData && 'IntersectionObserver' in window;
  const mayAnimate = () => systemAllowsMotion() && !userPaused && !document.hidden && visible;

  function register(node, name) {
    const film = node.querySelector('.shore-film');
    const poster = node.querySelector('.shore-image');
    const scene = { film, ready: poster.decode().catch(() => {}) };
    film.addEventListener('playing', () => {
      if (mayAnimate() && active === name) film.classList.add('is-playing');
    });
    film.addEventListener('error', () => film.classList.remove('is-playing'));
    scenes.set(name, scene);
    return scene;
  }

  function renderMotionControl() {
    motionSwitch.hidden = !systemAllowsMotion();
    motionSwitch.setAttribute('aria-pressed', String(userPaused));
  }

  register(shore.querySelector('[data-scene="dawn"]'), 'dawn');
  async function playback() {
    const allow = mayAnimate(), currentRequest = ++request;
    for (const [name, { film }] of scenes) {
      if (name !== active || !allow) film.pause();
      if (!systemAllowsMotion()) film.classList.remove('is-playing');
    }
    if (!allow) return;
    const { film, ready } = scenes.get(active);
    await ready;
    if (currentRequest !== request || !mayAnimate()) return;
    if (!film.querySelector('source')) {
      // Insert both formats only when the scene becomes playable. Let the browser pick the
      // codec (or fall back), instead of loading either clip for reduced motion or Save-Data.
      for (const [suffix, type] of [['.mp4', 'video/mp4'], ['.webm', 'video/webm']]) {
        const source = document.createElement('source');
        source.src = film.dataset.daybreakFilm.replace(/\.mp4$/, suffix);
        source.type = type;
        film.append(source);
      }
    }
    film.play().catch(() => {});
  }

  skySwitch.hidden = false;
  renderMotionControl();
  motionSwitch.addEventListener('click', () => {
    userPaused = !userPaused;
    renderMotionControl();
    void playback();
  });
  skySwitch.addEventListener('click', async () => {
    desired = desired === 'dawn' ? 'night' : 'dawn';
    const name = desired, ticket = ++action;
    skySwitch.setAttribute('aria-busy', 'true');
    if (name === 'night' && !scenes.has(name)) {
      const node = night.content.firstElementChild.cloneNode(true);
      shore.insertBefore(node, night);
      register(node, name);
    }
    await scenes.get(name).ready;
    if (ticket !== action) return;
    active = name;
    document.body.dataset.daybreakSky = name === 'night' ? 'night' : 'day';
    skySwitch.setAttribute('aria-checked', String(name === 'night'));
    skySwitch.removeAttribute('aria-busy');
    void playback();
  });
  if ('IntersectionObserver' in window) {
    // The control sits at the bottom; keep it meaningful when keyboard focus scrolls it
    // into view and only a small strip of the hero remains.
    const visibleRatio = .05;
    const surfaceObserver = new IntersectionObserver(([entry]) => {
      const next = entry.isIntersecting && entry.intersectionRatio >= visibleRatio;
      if (next === visible) return;
      visible = next;
      void playback();
    }, { threshold: [0, visibleRatio] });
    surfaceObserver.observe(shore);
    const reading = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.dataset.arrived = '';
        reading.unobserve(entry.target);
      }
    }, { threshold: .12 });
    for (const part of document.querySelectorAll('[data-drift]')) reading.observe(part);
  }
  function updateSystemMotion() {
    renderMotionControl();
    void playback();
  }
  reduced.addEventListener('change', updateSystemMotion);
  connection?.addEventListener('change', updateSystemMotion);
  document.addEventListener('visibilitychange', playback);
}
