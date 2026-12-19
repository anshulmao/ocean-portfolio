// Daybreak stays a static reading page: actual Ocean frames, but no live Ocean engine.
const shore = document.querySelector('.shore');
const skySwitch = document.querySelector('[data-daybreak-switch]');
if (shore && skySwitch) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const template = document.querySelector('[data-daybreak-night]');
  const th = document.body;
  const scenes = new Map();
  let active = 'dawn', desired = 'dawn', inView = false, action = 0;
  const mayAnimate = () => !still.matches && !document.hidden && inView && !navigator.connection?.saveData;
  function register(node, name) {
    const film = node.querySelector('.shore-film');
    const poster = node.querySelector('.shore-image');
    const scene = {film, ready:poster.decode().catch(() => {}), restart:true};
    film.addEventListener('playing', () => {
      if (mayAnimate() && active === name) film.classList.add('is-playing');
    });
    film.addEventListener('error', () => film.classList.remove('is-playing'));
    scenes.set(name, scene);
    return scene;
  }
  register(shore.querySelector('[data-scene="dawn"]'), 'dawn');
  async function playback() {
    for (const [name,{film}] of scenes) {
      if (name !== active || !mayAnimate()) film.pause();
      if (still.matches) film.classList.remove('is-playing');
    }
    if (!mayAnimate()) return;
    const name = active, scene = scenes.get(name), film = scene.film;
    await scene.ready;
    if (!mayAnimate() || name !== active) return;
    if (scene.restart) {
      scene.restart = false;
      if (film.readyState > 0) film.currentTime = 0;
      if (!film.getAttribute('src')) {
        const mp4 = film.canPlayType('video/mp4; codecs="avc1.64001F"');
        film.src = mp4 ? film.dataset.daybreakFilm : film.dataset.daybreakFilm.replace(/\.mp4$/, '.webm');
      }
    }
    if (!film.ended) film.play().catch(() => {});
  }
  skySwitch.hidden = false;
  skySwitch.addEventListener('click',async () => {
    desired = desired === 'dawn' ? 'night' : 'dawn';
    const name = desired, ticket = ++action;
    skySwitch.setAttribute('aria-busy','true');
    if (name === 'night' && !scenes.has(name)) {
      const node = template.content.firstElementChild.cloneNode(true);
      shore.insertBefore(node,template);
      register(node,name);
    }
    const scene = scenes.get(name);
    await scene.ready;
    if (ticket !== action) return;
    active = name;
    th.dataset.daybreakSky = name === 'night' ? 'night' : 'day';
    skySwitch.setAttribute('aria-checked',String(name === 'night'));
    skySwitch.removeAttribute('aria-busy');
    scene.restart = true;
    void playback();
  });
  if ('IntersectionObserver' in window) {
    const ho = new IntersectionObserver(([entry]) => {
      const next = entry.isIntersecting && entry.intersectionRatio >= .22;
      if (next === inView) return;
      inView = next;
      if (inView) scenes.get(active).restart = true;
      void playback();
    }, {threshold:[0,.22]});
    ho.observe(shore);
    const reading = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.dataset.arrived = '';
        reading.unobserve(entry.target);
      }
    },{threshold:.12});
    for (const part of document.querySelectorAll('[data-drift]')) reading.observe(part);
  }
  still.addEventListener('change',() => {
    if (!still.matches) scenes.get(active).restart = true;
    void playback();
  });
  document.addEventListener('visibilitychange',playback);
}
